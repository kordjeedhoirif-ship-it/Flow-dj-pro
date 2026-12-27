import {test} from 'node:test';
import assert from 'node:assert/strict';
import {refine,blend} from '../web/quality.js';
import {exportGain,stemWav} from '../web/export.js';
test('one shared gain protects all four WAVs including the residual',async()=>{
 const parts=[.75,.5,.25,-.5].map(x=>({numberOfChannels:1,length:1,sampleRate:44100,getChannelData:()=>[x]}));
 const d={parts,estimated:true};
 assert.equal(exportGain(d),.445);
 const v=new DataView(await stemWav(d,3).arrayBuffer());
 assert.equal(v.getInt16(44,true),Math.round(-.89*32768));
});
test('refinement preserves the stereo sum through incomplete windows',()=>{
 const parts=Array.from({length:4},(_,j)=>[0,1].map(k=>Float32Array.from({length:4567},(_,i)=>.1*Math.sin(i*.012*(j+1)+k))));
 const sum=()=>parts[0].map((x,k)=>x.map((_,n)=>parts.reduce((s,p)=>s+p[k][n],0)));
 const before=sum();refine(parts);
 sum().forEach((a,k)=>assert.ok(a.every((v,n)=>Math.abs(v-before[k][n])<1e-5)));
});
test('crossfade preserves both edges',()=>{
 const a=new Float32Array(100).fill(1);blend(a,new Float32Array(99));
 assert.equal(a[0],0);assert.equal(a[49],.5);assert.equal(a[98],1);assert.equal(a[99],1);
});
import {matchMix,makeup} from '../web/quality.js';
const stereo=n=>{const x=[0,1].map(()=>new Float32Array(4000).fill(n));return {numberOfChannels:2,getChannelData:k=>x[k]}};
test('level matching reconstructs original and respects solo, mute and bypass',()=>{
 const parts=[.1,.1,.1,.5].map(stereo);
 matchMix(parts,stereo(.9));
 for(let k=0;k<2;k++)assert.ok(Math.abs(parts.reduce((v,p)=>v+p.getChannelData(k)[300],0)-.9)<1e-6);
 const d={parts,enabled:[true,true,true,true],solo:-1,mix:{}};
 assert.equal(makeup(d),1);
 d.enabled[3]=false;assert.equal(makeup(d),1.41254);
 d.solo=2;assert.equal(makeup(d),1);
 d.solo=-1;d.mix.stemMatch=false;assert.equal(makeup(d),1);
 d.mix.stemMatch=true;d.enabled.fill(false);assert.equal(makeup(d),1);
});
test('linked masking reduces weak leakage on every stem',()=>{
 for(let weak=0;weak<4;weak++){
   const parts=Array.from({length:4},(_,j)=>[0,1].map(()=>Float32Array.from({length:8192},(_,i)=>(j===weak?.02:.24)*Math.sin(i*.14))));
   const power=()=>parts[weak][0].reduce((v,x)=>v+x*x,0);
   const before=power();refine(parts);assert.ok(power()<.7*before);
 }
});
import {separate} from '../web/neural.js';
test('balanced stereo vocals retain channel differences and overlap gain',()=>{
 const l=Float32Array.from({length:8777},(_,i)=>.3*Math.sin(i*.18)),r=l.map(x=>.84*x);
 const voice=f=>Float32Array.from({length:f.length/2},(_,i)=>i%4?0:1);
 const [left,drums,bass,right]=separate(l,r,44100,()=>{},voice,true);
 assert.ok(left.every(Number.isFinite)&&right.every(Number.isFinite));
 assert.ok(left.some((x,i)=>Math.abs(x-right[i])>.015));
 assert.ok(left.every((x,i)=>Math.abs(x-l[i])<.02));
 assert.ok(drums.every(x=>x===0)&&bass.every(x=>x===0));
});
test('stereo instrumental export subtracts the matching vocal channel',async()=>{
 const parts=[.15,0,0,.4].map(stereo);
 parts[0].getChannelData(1).fill(.25);
 for(const p of parts){p.length=4000;p.sampleRate=44100}
 const wav=new DataView(await stemWav({estimated:true,parts},3).arrayBuffer());
 assert.equal(wav.getInt16(44,true),8192);
 assert.equal(wav.getInt16(46,true),4915);
});
