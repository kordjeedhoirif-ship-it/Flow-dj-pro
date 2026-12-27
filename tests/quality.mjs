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
