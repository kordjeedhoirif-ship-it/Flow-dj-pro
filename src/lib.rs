use wasm_bindgen::prelude::*;

const FPS: usize = 125;
const BLOCKS: usize = 32;
const STRIDE: usize = 2 + 2 * BLOCKS;
const BEAT_SCALE: f64 = 60.0 * FPS as f64;

#[wasm_bindgen]
pub fn cross_gain(x: f32, deck: u32) -> f32 {
    let a = x.clamp(0.0, 1.0) * std::f32::consts::FRAC_PI_2;
    if deck == 0 { a.cos() } else { a.sin() }
}

#[wasm_bindgen]
pub fn peaks(samples: &[f32], bins: usize) -> Vec<f32> {
    if bins == 0 || samples.is_empty() {
        return vec![];
    }
    (0..bins)
        .map(|i| {
            let start = i * samples.len() / bins;
            let end = ((i + 1) * samples.len() / bins).max(start + 1);
            samples[start..end].iter().fold(0.0_f32, |p, &s| p.max(s.abs()))
        })
        .collect()
}

/// Analyze successive 8 ms frames without keeping a second copy of the PCM.
/// Each frame is [peak, residual power, 32 interleaved stereo block means].
/// The caller passes the same five state values across chunk boundaries.
#[wasm_bindgen]
pub fn analyze_bands(frames: &[f32], state: &mut [f32]) -> Vec<f32> {
    if state.len() != 5 {
        return vec![];
    }
    let mut out = Vec::with_capacity(frames.len() / STRIDE * 5);
    let alpha = 1.0 - (-std::f32::consts::TAU * 180.0 / (FPS * BLOCKS) as f32).exp();
    for frame in frames.chunks_exact(STRIDE) {
        let mut low_power = 0.0;
        let mut power = 0.0;
        // Separate filters avoid phase cancellation on stereo material.
        for pair in frame[2..].chunks_exact(2) {
            for ch in 0..2 {
                state[ch] += alpha * (pair[ch] - state[ch]);
                low_power += state[ch] * state[ch];
                power += pair[ch] * pair[ch];
            }
        }
        let treble = (2.0 * frame[1]).sqrt();
        let bass = (low_power / BLOCKS as f32).sqrt();
        let energy = (power / BLOCKS as f32 + treble * treble).sqrt();
        let flux = (energy - state[2] * 1.06).max(0.0)
            + 1.5 * (bass - state[3] * 1.08).max(0.0)
            + 0.4 * (treble - state[4] * 1.06).max(0.0);
        // Remaining power below the decimated Nyquist limit, excluding bass.
        let middle = ((power - low_power).max(0.0) / BLOCKS as f32).sqrt();
        out.extend_from_slice(&[frame[0].min(1.0), bass.min(1.0), treble.min(1.0), flux, middle.min(1.0)]);
        state[2..].copy_from_slice(&[energy, bass, treble]);
    }
    out
}

/// Keep local attacks with a two-second moving threshold. Times are frame
/// centers, weights are compressed to keep quieter parts in the beat fit.
fn attacks(flux: &[f32]) -> Vec<(f64, f64)> {
    let mut events = Vec::new();
    let mut local: f64 = flux.iter().take(FPS).map(|&x| x as f64).sum();
    for (i, &v) in flux.iter().enumerate() {
        if i + FPS < flux.len() {
            local += flux[i + FPS] as f64;
        }
        if i > FPS {
            local -= flux[i - FPS - 1] as f64;
        }
        if (v as f64) < (local / FPS as f64).max(1e-5) {
            continue;
        }
        let range = i.saturating_sub(4)..(i + 5).min(flux.len());
        if !range.into_iter().any(|j| flux[j] > v || (j < i && flux[j] == v)) {
            events.push((i as f64 + 0.5, (v as f64).sqrt()));
        }
    }
    events
}

fn coarse_bpm(events: &[(f64, f64)]) -> f64 {
    // Sparse autocorrelation at distances up to four beats at 65 BPM.
    let mut hist = [0.0; 480];
    for (i, &(t, w)) in events.iter().enumerate() {
        for &(later, weight) in &events[i + 1..] {
            let d = (later - t) as usize;
            if d >= hist.len() {
                break;
            }
            hist[d] += w * weight;
        }
    }
    let (mut best, mut bpm) = (0.0, 0.0);
    for tenth in 650..=1950 {
        let period = 10.0 * BEAT_SCALE / tenth as f64;
        let mut score = 0.0;
        for h in 1..=4 {
            let lag = period * h as f64;
            let center = lag.floor() as usize;
            for j in center - 3..=center + 4 {
                let d = (j as f64 - lag).abs();
                if d < 4.0 {
                    score += hist[j] * (1.0 - d * d / 16.0).powi(2) / h as f64;
                }
            }
        }
        // Break near-ties with the half-tempo in favor of the direct period.
        score *= 1.0 + tenth as f64 / 20000.0;
        if score > best {
            best = score;
            bpm = tenth as f64 / 10.0;
        }
    }
    bpm
}

/// Fold attacks onto a 64-bin beat circle and find the strongest phase.
/// Bound the fine search to 3000 sampled events even for extended mixes.
fn search_phase(events: &[(f64, f64)], coarse: f64, length: usize) -> (f64, f64) {
    let step = events.len().div_ceil(3000);
    let resolution = (BEAT_SCALE / (length as f64 * 64.0)).clamp(0.001, 0.02);
    let limit = (1.0 / resolution).ceil() as i32;
    let (mut strength, mut bpm, mut phase) = (0.0, coarse, 0.0);
    for delta in -limit..=limit {
        let candidate = coarse + delta as f64 * resolution;
        let mut bins = [0.0; 64];
        for &(time, weight) in events.iter().step_by(step) {
            let bin = (time * candidate * 64.0 / BEAT_SCALE).round() as usize;
            bins[bin % 64] += weight;
        }
        for j in 0..64 {
            let score = 3.0 * bins[j]
                + 2.0 * (bins[(j + 1) % 64] + bins[(j + 63) % 64])
                + bins[(j + 2) % 64] + bins[(j + 62) % 64];
            if score > strength {
                strength = score;
                bpm = candidate;
                phase = j as f64 / 64.0;
            }
        }
    }
    (BEAT_SCALE / bpm, phase)
}

/// Return [beats per minute, beat offset in seconds]. A zero pair means
/// there was insufficient support for a fixed grid.
#[wasm_bindgen]
pub fn fit_tempo(flux: &[f32]) -> Vec<f64> {
    let unknown = vec![0.0, 0.0];
    if flux.len() < 2 * FPS {
        return unknown;
    }
    let events = attacks(flux);
    if events.len() < 5 {
        return unknown;
    }
    let coarse = coarse_bpm(&events);
    if coarse == 0.0 {
        return unknown;
    }
    let (period, phase) = search_phase(&events, coarse, flux.len());
    // Regress attack time against the nearest beat index to remove
    // quantization bias in the phase and tempo estimates.
    let (mut total, mut matched) = (0.0, 0);
    let (mut sw, mut sx, mut sy, mut sxx, mut sxy) = (0.0, 0.0, 0.0, 0.0, 0.0);
    for &(time, w) in &events {
        total += w;
        let index = time / period - phase;
        let x = index.round();
        if (index - x).abs() > 0.07 {
            continue;
        }
        matched += 1;
        sw += w;
        sx += x * w;
        sy += time * w;
        sxx += x * x * w;
        sxy += x * time * w;
    }
    let confidence = (0.14 + 1.8 / (events.len() as f64).sqrt()).max(0.24);
    if matched < 5 || sw * sxx <= sx * sx {
        return unknown;
    }
    // A repeating phrase is independent evidence for a syncopated beat.
    if sw < total * confidence && ![2, 4, 8, 16].iter().any(|&beats| {
        let lag = (beats as f64 * period).round() as usize;
        if flux.len() < 2 * lag { return false; }
        let (mut ab, mut aa, mut bb) = (0.0_f64, 0.0_f64, 0.0_f64);
        for (&a, &b) in flux[lag..].iter().zip(flux) {
            let (a,b) = (a as f64,b as f64);
            ab += a*b;
            aa += a*a;
            bb += b*b;
        }
        ab > 0.60 * (aa*bb).sqrt()
    }) {
        return unknown;
    }
    let beat = (sw * sxy - sx * sy) / (sw * sxx - sx * sx);
    let offset = ((sy - beat * sx) / sw).rem_euclid(beat);
    vec![BEAT_SCALE / beat, offset / FPS as f64]
}

/// Compatibility entry point for callers passing raw mono PCM.
#[wasm_bindgen]
pub fn estimate_bpm(samples: &[f32], sample_rate: f32) -> f32 {
    if !sample_rate.is_finite() || sample_rate < FPS as f32 {
        return 0.0;
    }
    let mut flux = Vec::new();
    let mut previous = 0.0;
    let mut start = 0;
    while start < samples.len() {
        let next = ((flux.len() + 1) as f64 * sample_rate as f64 / FPS as f64) as usize;
        let end = next.min(samples.len());
        let sum: f32 = samples[start..end].iter().map(|x| x * x).sum();
        let energy = (sum / (end - start) as f32).sqrt();
        flux.push((energy - previous * 1.06).max(0.0));
        previous = energy;
        start = end;
    }
    fit_tempo(&flux)[0] as f32
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn equal_power_mix() {
        for n in 0..=10 {
            let x = n as f32 / 10.0;
            assert!((cross_gain(x, 0).powi(2) + cross_gain(x, 1).powi(2) - 1.0).abs() < 1e-6);
        }
    }

    #[test]
    fn peak_handles_sparse_and_empty_data() {
        assert_eq!(peaks(&[-0.5, 0.2, 0.8, 0.1], 2), vec![0.5, 0.8]);
        assert_eq!(peaks(&[-0.9], 3), vec![0.9; 3]);
        assert!(peaks(&[], 3).is_empty());
    }

    #[test]
    fn stereo_filter_state_survives_chunks() {
        let mut input = vec![0.0; STRIDE * 3];
        for row in input.chunks_exact_mut(STRIDE).take(2) {
            row[0] = 0.5;
            for pair in row[2..].chunks_exact_mut(2) {
                pair.copy_from_slice(&[0.5, -0.5]);
            }
        }
        input[STRIDE * 2] = 0.6;
        input[STRIDE * 2 + 1] = 0.18;
        let complete = analyze_bands(&input, &mut [0.0; 5]);
        let mut state = [0.0; 5];
        let mut split = analyze_bands(&input[..STRIDE], &mut state);
        split.extend(analyze_bands(&input[STRIDE..], &mut state));
        assert_eq!(complete, split);
        assert!(complete[6] > 0.7 && complete[7] == 0.0);
        assert!((complete[12] - 0.6).abs() < 1e-5);
    }

    #[test]
    fn insufficient_evidence_returns_zero() {
        assert_eq!(fit_tempo(&vec![0.0; 1500]), vec![0.0, 0.0]);
        assert_eq!(estimate_bpm(&[1.0; 24000], 8000.0), 0.0);
        assert_eq!(estimate_bpm(&[], f32::NAN), 0.0);
    }

    #[test]
    fn fits_clicks_and_phase_without_octave_errors() {
        for bpm in [72.0, 92.5, 120.0, 123.45, 158.0, 174.0, 190.0] {
            let mut flux = vec![0.0; FPS * 120];
            let mut t = 0.173;
            while t < 120.0 {
                flux[(t * FPS as f64) as usize] = 1.0;
                t += 60.0 / bpm;
            }
            let grid = fit_tempo(&flux);
            assert!((grid[0] - bpm).abs() < 0.05, "{bpm} -> {grid:?}");
            assert!((grid[1] - 0.173).abs() < 0.008, "{bpm} -> {grid:?}");
        }
    }

    #[test]
    fn raw_pcm_clicks_at_44100_hz() {
        let mut samples = vec![0.0; 44100 * 10];
        for x in samples.iter_mut().skip(1000).step_by(22050) {
            *x = -0.8;
        }
        assert!((estimate_bpm(&samples, 44100.0) - 120.0).abs() < 0.1);
    }
}

// Tiny spectral mask classifier. Each neuron stores its input weights followed
// by its bias. Batching one spectrum per call avoids a JS/Wasm call per bin.
#[inline(always)]
fn layer<const N: usize>(input: &[f32], weights: &[f32], relu: bool) -> [f32; N] {
    let mut result = [0.0; N];
    for (out, row) in result.iter_mut().zip(weights.chunks_exact(input.len() + 1)) {
        let v = input.iter().zip(row).fold(row[input.len()], |acc, (a, b)| acc + a * b);
        *out = if relu { v.max(0.0) } else { v };
    }
    result
}

#[wasm_bindgen]
pub fn infer_masks(features: &[f32], weights: &[f32]) -> Vec<f32> {
    if weights.len() != 400 || features.len() % 8 != 0 {
        return vec![];
    }
    let mut out = Vec::with_capacity(features.len() / 2);
    fill_masks(features, weights, &mut out);
    out
}

fn fill_masks(features: &[f32], weights: &[f32], out: &mut Vec<f32>) {
    for row in features.chunks_exact(8) {
        let h1 = layer::<16>(row, &weights[..144], true);
        let h2 = layer::<12>(&h1, &weights[144..348], true);
        let logits = layer::<4>(&h2, &weights[348..], false);
        let max = logits.iter().copied().fold(f32::NEG_INFINITY, f32::max);
        let p = logits.map(|v| ((v - max) * 0.75).exp());
        let sum: f32 = p.iter().sum();
        out.extend(p.map(|v| v / sum));
    }
}

// Keep parameters and frame buffers in WASM across audio windows.
#[wasm_bindgen]
pub struct Separator {
    weights: Vec<f32>,
    input: Vec<f32>,
    output: Vec<f32>,
}

#[wasm_bindgen]
impl Separator {
    #[wasm_bindgen(constructor)]
    pub fn new(weights: &[f32]) -> Separator {
        Separator { weights: weights.to_vec(), input: vec![0.; 1025 * 8], output: Vec::with_capacity(1025 * 4) }
    }
    pub fn input_ptr(&mut self) -> *mut f32 { self.input.as_mut_ptr() }
    pub fn run(&mut self) -> *const f32 {
        assert_eq!(self.weights.len(), 400);
        self.output.clear();
        fill_masks(&self.input, &self.weights, &mut self.output);
        self.output.as_ptr()
    }
}

#[test]
fn reused_buffers_match_reference() {
    let weights = [0.02; 400];
    let mut model = Separator::new(&weights);
    for value in [0.0, 0.1] {
        model.input.fill(value);
        model.run();
        assert_eq!(model.output, infer_masks(&model.input, &weights));
    }
}

#[test]
fn masks_are_normalized_and_reject_bad_shapes() {
    let mut weights = [0.0; 400];
    weights[360] = 4.0;
    let mask = infer_masks(&[0.0; 16], &weights);
    assert_eq!(mask.len(), 8);
    assert!(mask[0] > 0.8);
    assert!((mask.iter().sum::<f32>() - 2.0).abs() < 1e-5);
    assert!(infer_masks(&[1.0; 7], &weights).is_empty());
    assert!(infer_masks(&[0.0; 8], &[]).is_empty());
}

// Emit a bounded attention graph for the pinned HTDemucs ONNX model.
// Split queries only: every row still sees all keys and all values.
mod attention;
