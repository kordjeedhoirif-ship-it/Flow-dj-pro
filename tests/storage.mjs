import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compact} from '../web/storage.js';
import {unpack} from '../web/studio.js';
test('PCM fallback halves storage, preserves over-range peaks and stereo timing',async()=>{
 globalThis.AudioBuffer=class {
  constructor({numberOfChannels,length}){this.length=length;this.channels=Array.from({length:numberOfChannels},()=>new Float32Array(length))}
  getChannelData(i){return this.channels[i]}
 };
 const parts=Array.from({length:4},(_,j)=>{
   const a=new AudioBuffer({length:44100,numberOfChannels:2});
   a.getChannelData(0)[j+100]=1.39;a.getChannelData(1)[j+200]=-.41;return a;
 });
 const data=await compact(parts);
 assert.equal(data.format,'PCM 16');
 assert.equal(data.parts.flat().reduce((s,b)=>s+b.size,0),705600);
 const result=await unpack(data,parts[0]);
 result.forEach((b,j)=>{
   assert.ok(Math.abs(b.getChannelData(0)[j+100]-1.39)<.00004);
   assert.ok(Math.abs(b.getChannelData(1)[j+200]+.41)<.00004);
 });
 await assert.rejects(unpack(data,{length:44101}));
});
