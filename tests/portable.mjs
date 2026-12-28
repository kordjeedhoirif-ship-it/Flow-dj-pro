import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makePack,inspectPack,readMix} from '../web/portable.js';
import {unpack} from '../web/studio.js';
globalThis.AudioBuffer=class {
  constructor({length,numberOfChannels}){
    this.sampleRate=44100;this.length=length;this.numberOfChannels=numberOfChannels;
    this.a=Array.from({length:numberOfChannels},()=>new Float32Array(length));
  }
  getChannelData(i){return this.a[i]}
};
const channel=v=>{
  const b=new AudioBuffer({length:262161,numberOfChannels:2});
  b.a[0].fill(v);b.a[1].fill(-v);return b;
};
test('HTDemucs portable preserves stereo, loud peaks, final block and mix',async()=>{
  const data=await inspectPack(makePack(channel(.6),[channel(1.2),channel(-.5),channel(.1)]));
  const mix=await readMix(data),parts=await unpack(data,mix);
  assert.equal(parts[3],mix);
  for(const k of [0,1])for(const i of [0,262144,262160]){
    const [v,d,b,x]=parts.map(p=>p.a[k][i]);
    const sign=k?-1:1;
    assert.ok(Math.abs(v-1.2*sign)<.00003);
    assert.ok(Math.abs(x-v-d-b+.2*sign)<.0001);
  }
  const controller=new AbortController();controller.abort();
  await assert.rejects(readMix(data,controller.signal),{name:'AbortError'});
  await assert.rejects(unpack(data,mix,controller.signal),{name:'AbortError'});
});
test('reject incorrect or truncated packs before audio allocation',async()=>{
  await assert.rejects(inspectPack(new Blob(['bad'])));
  const file=makePack(channel(1),[channel(1),channel(0),channel(0)]);
  await assert.rejects(inspectPack(file.slice(0,-1)));
});
