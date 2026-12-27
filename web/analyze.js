import {meter44100} from './loudness.js';
import {gainFor} from './crate.js';
import {periodicTempo,phase} from './tags.js';
// One 8 ms row contains the true stereo peak, residual power and 32 stereo
// averages at 4 kHz. Keep only a few seconds of this intermediate form.
const FPS = 125, BLOCKS = 32, STRIDE = 2 + 2 * BLOCKS;
const CHUNK = 375;

function reduce(left, right, rate, start, count) {
  const packed = new Float32Array(count * STRIDE);
  let sample = Math.floor(start * rate / FPS);
  for (let frame = start; frame < start + count; frame++) {
    const row = (frame - start) * STRIDE;
    const first = sample;
    let peak = 0, power = 0, smoothPower = 0;
    for (let k = 0; k < BLOCKS; k++) {
      // Absolute boundaries keep non-integer ratios (e.g. 44.1 kHz) in sync.
      const end = Math.min(left.length, Math.floor((frame * BLOCKS + k + 1) * rate / (FPS * BLOCKS)));
      const size = end - sample;
      let l = 0, r = 0;
      for (; sample < end; sample++) {
        const a = Number.isFinite(left[sample]) ? left[sample] : 0;
        const b = Number.isFinite(right[sample]) ? right[sample] : 0;
        peak = Math.max(peak, Math.abs(a), Math.abs(b));
        power += a * a + b * b;
        l += a;
        r += b;
      }
      if (size) {
        smoothPower += (l * l + r * r) / size;
        packed[row + 2 + k * 2] = l / size;
        packed[row + 3 + k * 2] = r / size;
      }
    }
    packed[row] = peak;
    packed[row + 1] = Math.max(0, power - smoothPower) / (2 * Math.max(1, sample - first));
  }
  return packed;
}

async function scan(buffer, process) {
  const rate = buffer.sampleRate;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const n = Math.ceil(left.length * FPS / rate);
  const peaks = new Float32Array(n), low = new Float32Array(n), high = new Float32Array(n);
  const onsets = new Float32Array(n), middle = new Float32Array(n);
  const loud=rate===44100?meter44100():null;
  let power=0,peak=0;
  for (let i = 0; i < n; i += CHUNK) {
    const size = Math.min(n - i, CHUNK);
    loud?.add(left,right,Math.floor(i*rate/FPS),Math.min(left.length,Math.floor((i+size)*rate/FPS)));
    const rows = await process('bands', reduce(left, right, rate, i, size));
    for (let j = 0; j < size; j++) {
      peaks[i + j] = rows[5 * j];
      low[i + j] = rows[5 * j + 1];
      high[i + j] = rows[5 * j + 2];
      onsets[i + j] = rows[5 * j + 3];
      middle[i+j] = rows[5*j+4];
      power+=low[i+j]**2+middle[i+j]**2+high[i+j]**2;
      peak=Math.max(peak,peaks[i+j]);
    }
  }
  let { signatures, bpm, offset, key, engine } = await process('tempo', onsets.slice());
  if(!bpm&&(bpm=periodicTempo(onsets)))offset=phase(onsets,bpm);
  return { signatures, gain:gainFor(Math.sqrt(power/(2*n)),peak), ...loud?.finish(), bpm, offset, key, onsets, peaks, low, middle, high, engine };
}

export async function analyze(buffer) {
  if (typeof Worker !== 'undefined') {
    let worker;
    try {
      worker = new Worker(new URL('./analysis-worker.js', import.meta.url), { type: 'module' });
      // One in-flight chunk bounds queue size even on slow devices. Only
      // transfer our scratch arrays, never the AudioBuffer's playback data.
      return await scan(buffer, (op, data) => new Promise((resolve, reject) => {
        worker.onmessage = event => resolve(event.data);
        worker.onerror = worker.onmessageerror = reject;
        worker.postMessage({ op, data }, [data.buffer]);
      }));
    } catch {
      // Module workers can be unavailable or blocked by the site's CSP.
    } finally {
      worker?.terminate();
    }
  }
  const { createAnalyzer } = await import('./analysis-worker.js');
  const run = await createAnalyzer();
  return scan(buffer, async (op, data) => {
    await new Promise(resolve => setTimeout(resolve, 0));
    return run(op, data);
  });
}
