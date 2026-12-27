import {test} from 'node:test';
import assert from 'node:assert/strict';
import {meter44100,correction,integrated,profile} from '../web/loudness.js';
test('K-weighted level offsets compensate source gain and ignore silence',()=>{
 const meter=meter44100(),silence=new Float32Array(44100);
 meter.add(silence,silence,0,silence.length);
 assert.equal(meter.finish().gain,1);
 const levels=[.08,.32].map(amp=>{
   const m=meter44100(),x=Float32Array.from(silence,(_,i)=>amp*Math.sin(i*.14));
   m.add(x,x,0,1234);m.add(x,x,1234,x.length);
   const w=m.finish();return w.gain*amp;
 });
 assert.ok(Math.abs(levels[0]-levels[1])<1e-5);
});
test('compression narrows sustained level changes while preserving integrated target and bypass',()=>{
 const power=Array.from({length:120},(_,i)=>i<60?.01:.16);
 const w={...profile(power),power},g=correction(w,.75,true);
 assert.ok(g[45]>g[105]*1.6);
 assert.ok(Math.abs(integrated(power.map((x,i)=>x*g[i]**2))+14)<.05);
 assert.ok(correction(w,0,false).every(x=>x===1));
});
