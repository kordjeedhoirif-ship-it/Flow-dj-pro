import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hallImpulse} from '../web/engine.js';
import {separate} from '../web/neural.js';
test('hall has predelay, stereo diffusion, comparable energy and falling tail',()=>{
  for(const sampleRate of [44100,48000]){
    const channels=[];
    hallImpulse({sampleRate,createBuffer:(n,size)=>({getChannelData:k=>channels[k]=new Float32Array(size)})});
    const [a,b]=channels;
    const power=(x,t=0,end=4)=>x.subarray(t*sampleRate,end*sampleRate).reduce((s,v)=>s+v*v,0);
    for(const x of channels){
      assert.equal(power(x,0,.02),0);
      assert.ok(Math.abs(power(x)-1)<.05);
      assert.ok(power(x,1,2)>10*power(x,2,3));
    }
    assert.ok(Math.abs(a.reduce((s,v,i)=>s+v*b[i],0))<.1);
  }
});
test('block context matches continuous stem analysis at a seam',()=>{
  const pos=262144,pcm=Float32Array.from({length:pos+8192},(_,i)=>Math.sin(i*.03)*Math.cos(i*.13));
  const all=separate(pcm,pcm,44100),slice=pcm.subarray(pos-32768);
  separate(slice,slice,44100).forEach((a,k)=>{
    for(let i=0;i<2048;i++)assert.ok(Math.abs(a[32768+i]-all[k][pos+i])<.0001);
  });
});
