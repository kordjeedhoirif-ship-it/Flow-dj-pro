// Node 22.7+ or 24, run with node --test tests/analysis.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../web/analyze.js';

function audio(rate, ...channels) {
  return {
    sampleRate: rate,
    numberOfChannels: channels.length,
    getChannelData: ch => channels[ch],
  };
}

test('retains the final sample and right-only peaks on an incomplete frame', async () => {
  const l = new Float32Array(44101), r = l.slice();
  l[1200] = NaN;
  r[1500] = Infinity;
  r[44099] = -0.75;
  l[44100] = 0.875;
  const result = await analyze(audio(44100, l, r));
  for (const array of [result.peaks, result.low, result.middle, result.high]) {
    assert.ok(array instanceof Float32Array);
    assert.equal(array.length, 126);
    assert.ok(array.every(x => x >= 0 && x <= 1));
  }
  assert.equal(result.peaks[124], 0.75);
  assert.equal(result.peaks[125], 0.875);
  assert.equal(result.bpm, 0);
});

test('separates slow and fast sample changes on opposite-polarity channels', async () => {
  const data = new Float32Array(48000);
  data.fill(0.5, 0, 24000);
  for (let i = 24000; i < data.length; i++) data[i] = i % 2 ? 0.5 : -0.5;
  const { low, high } = await analyze(audio(48000, data, data.map(x => -x)));
  assert.ok(low[25] > 0.6 && high[25] < 0.01);
  assert.ok(high[100] > 0.6 && low[100] < 0.01);
});

test('detects fractional tempo and phase across chunks at common PCM rates', async () => {
  for (const [bpm, rate, seconds] of [[74, 44100, 25], [123.45, 48000, 32], [165, 8000, 120]]) {
    const data = new Float32Array(rate * seconds);
    for (let t = 0.173; t < seconds; t += 60 / bpm) data[Math.round(t * rate)] = -0.8;
    const result = await analyze(audio(rate, data));
    assert.ok(Math.abs(result.bpm - bpm) < 0.05, String(result.bpm));
    assert.ok(Math.abs(result.offset - 0.173) < 0.008, String(result.offset));
    assert.ok(result.offset >= 0 && result.offset < 60 / result.bpm);
    assert.equal(result.peaks.length, seconds * 125);
    assert.ok(data.byteLength > 0);
  }
});

test('returns no grid for silence, an isolated transient, or uncorrelated noise', async () => {
  const data = new Float32Array(8000 * 20);
  assert.equal((await analyze(audio(8000, data))).bpm, 0);
  data[1234] = -1;
  assert.equal((await analyze(audio(8000, data))).bpm, 0);
  let seed = 123;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed / 2 ** 32 - 0.5;
  }
  assert.equal((await analyze(audio(8000, data))).bpm, 0);
});
import {gainFor} from '../web/crate.js';
test('gain stays bounded for silent, quiet and loud material',()=>{
  assert.equal(gainFor(0,0),1);
  assert.equal(gainFor(.02,.2),1.6);
  assert.ok(gainFor(.25,.95)<1);
  assert.ok(gainFor(.05,1)<=.94);
});
