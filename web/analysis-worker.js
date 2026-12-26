import {keyScanner} from './key.js';
// The fallback and the Rust implementation use the same frame and state layout.
const FPS = 125, BLOCKS = 32, STRIDE = 2 + 2 * BLOCKS;
const ALPHA = 1 - Math.exp(-2 * Math.PI * 180 / (FPS * BLOCKS));

function bands(input, state) {
  const out = new Float32Array(input.length / STRIDE * 5);
  let [l, r, prevEnergy, prevBass, prevTreble] = state;
  for (let i = 0, j = 0; i < input.length; i += STRIDE, j += 5) {
    let lowPower = 0, power = 0;
    for (let k = i + 2; k < i + STRIDE; k += 2) {
      const a = input[k], b = input[k + 1];
      l += ALPHA * (a - l);
      r += ALPHA * (b - r);
      lowPower += l * l + r * r;
      power += a * a + b * b;
    }
    const treble = Math.sqrt(2 * input[i + 1]);
    const bass = Math.sqrt(lowPower / BLOCKS);
    const energy = Math.sqrt(power / BLOCKS + treble * treble);
    out[j] = Math.min(input[i], 1);
    out[j + 1] = Math.min(bass, 1);
    out[j + 2] = Math.min(treble, 1);
    // Positive spectral flux with a small relative floor to ignore steady tones.
    out[j + 3] = Math.max(0, energy - prevEnergy * 1.06)
      + 1.5 * Math.max(0, bass - prevBass * 1.08)
      + 0.4 * Math.max(0, treble - prevTreble * 1.06);
    out[j+4]=Math.min(1,Math.sqrt(Math.max(0,power-lowPower)/BLOCKS));
    prevEnergy = energy;
    prevBass = bass;
    prevTreble = treble;
  }
  state.set([l, r, prevEnergy, prevBass, prevTreble]);
  return out;
}

function tempo(flux) {
  if (flux.length < 2 * FPS) return [0, 0];
  const events = [];
  let total = 0;
  // Retain distinct attacks above the local mean, including in quieter sections.
  let local = 0;
  for (let i = 0; i < Math.min(FPS, flux.length); i++) local += flux[i];
  for (let i = 0; i < flux.length; i++) {
    if (i + FPS < flux.length) local += flux[i + FPS];
    if (i > FPS) local -= flux[i - FPS - 1];
    if (flux[i] < Math.max(1e-5, local / FPS)) continue;
    let peak = true;
    for (let j = Math.max(i - 4, 0); j <= Math.min(i + 4, flux.length - 1); j++) {
      if (flux[j] > flux[i] || (j < i && flux[j] === flux[i])) peak = false;
    }
    if (peak) {
      const weight = Math.sqrt(flux[i]);
      events.push({ time: i + 0.5, weight });
      total += weight;
    }
  }
  if (events.length < 5) return [0, 0];

  // Sparse autocorrelation. Look for repetitions at one to four beats to
  // distinguish a consistent rhythm from a single common subdivision.
  const hist = new Float64Array(480);
  for (let i = 0; i < events.length; i++) {
    for (let j = i + 1; j < events.length; j++) {
      const d = events[j].time - events[i].time;
      if (d >= hist.length) break;
      hist[d] += events[i].weight * events[j].weight;
    }
  }
  let best = 0, coarse = 0;
  for (let tenth = 650; tenth <= 1950; tenth++) {
    const period = 600 * FPS / tenth;
    let score = 0;
    for (let h = 1; h <= 4; h++) {
      const lag = period * h;
      for (let j = Math.floor(lag) - 3; j <= Math.floor(lag) + 4; j++) {
        const d = Math.abs(j - lag);
        if (d < 4) score += hist[j] * (1 - d * d / 16) ** 2 / h;
      }
    }
    // When every pulse also supports the half-tempo, prefer the direct period.
    score *= 1 + tenth / 20000;
    if (score > best) {
      best = score;
      coarse = tenth / 10;
    }
  }
  if (!best) return [0, 0];

  // Refine against the full timeline by folding attacks onto a candidate beat.
  // Limit the search cost on long recordings via evenly spaced event samples.
  const step = Math.max(1, Math.ceil(events.length / 3000));
  const resolution = Math.max(0.001, Math.min(0.02, 60 * FPS / (flux.length * 64)));
  const bins = new Float64Array(64);
  let strength = 0, bpm = 0, phase = 0;
  for (let delta = -Math.ceil(1 / resolution); delta <= Math.ceil(1 / resolution); delta++) {
    const candidate = coarse + delta * resolution;
    bins.fill(0);
    for (let j = 0; j < events.length; j += step) {
      const e = events[j];
      bins[Math.round(e.time * candidate * 64 / (60 * FPS)) & 63] += e.weight;
    }
    for (let j = 0; j < 64; j++) {
      const score = 3 * bins[j] + 2 * (bins[(j + 1) & 63] + bins[(j + 63) & 63])
        + bins[(j + 2) & 63] + bins[(j + 62) & 63];
      if (score > strength) {
        strength = score;
        bpm = candidate;
        phase = j / 64;
      }
    }
  }

  // Weighted straight-line fit over matched beat indices removes quantization
  // bias from the frame rate and from the phase search.
  const period = 60 * FPS / bpm;
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, matched = 0;
  for (const { time, weight } of events) {
    const x = Math.round(time / period - phase);
    if (Math.abs(time / period - phase - x) > 0.07) continue;
    matched++;
    sw += weight;
    sx += x * weight;
    sy += time * weight;
    sxx += x * x * weight;
    sxy += x * time * weight;
  }
  const confidence = Math.max(0.24, 0.14 + 1.8 / Math.sqrt(events.length));
  if (matched < 5 || sw * sxx <= sx * sx) return [0, 0];
  // Dense syncopation can dilute the fraction of peaks on a beat. Accept it
  // only when the onset envelope repeats strongly over a longer phrase.
  if (sw < total * confidence) {
    const repeats = [2, 4, 8, 16].some(beats => {
      const lag = Math.round(beats * period);
      if (flux.length < lag * 2) return false;
      let ab = 0, aa = 0, bb = 0;
      for (let j = lag; j < flux.length; j++) {
        const a = flux[j], b = flux[j - lag];
        ab += a*b; aa += a*a; bb += b*b;
      }
      return ab > .60 * Math.sqrt(aa * bb);
    });
    if (!repeats) return [0, 0];
  }
  const beat = (sw * sxy - sx * sy) / (sw * sxx - sx * sx);
  const offset = ((sy - beat * sx) / sw % beat + beat) % beat;
  return [60 * FPS / beat, offset / FPS];
}

export async function createAnalyzer() {
  let dsp;
  try {
    const pkg = await import('./pkg/flow_dsp.js');
    await pkg.default();
    if (pkg.analyze_bands && pkg.fit_tempo) dsp = pkg;
  } catch {
    // A static checkout also works without the generated WASM package.
  }
  const state = new Float32Array(5);
  const tonal=keyScanner();
  return (op, data) => {
    if (op === 'bands') tonal.add(data);
    if (op === 'bands') return dsp ? dsp.analyze_bands(data, state) : bands(data, state);
    const [bpm, offset] = dsp ? dsp.fit_tempo(data) : tempo(data);
    return { bpm, offset, signatures:tonal.signatures,key:tonal.finish(), engine: dsp ? 'Rust' : 'JS' };
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const analyzer = createAnalyzer();
  self.onmessage = async ({ data: { op, data } }) => {
    try {
      const run = await analyzer;
      const result = run(op, data);
      self.postMessage(result, result.buffer ? [result.buffer] : []);
    } catch (error) {
      // Surface a worker error to the caller, which can re-run locally.
      setTimeout(() => { throw error; }, 0);
    }
  };
}
