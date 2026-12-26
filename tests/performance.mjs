import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyze} from '../web/analyze.js';
import {compatible,transposed,allKeys} from '../web/key.js';
import {separate,inferJS} from '../web/neural.js';
import {fft,N} from '../web/spectrum.js';
import {message} from '../web/midi.js';
import {gridDrift,correction,phaseError} from '../web/sync.js';
import {Mixer} from '../web/engine.js';
import {bandColor} from '../web/display.js';

test('half-overlap transform is reversible and class probabilities sum to one',()=>{
  const re=Float32Array.from({length:N},(_,i)=>Math.sin(i*.87)),im=new Float32Array(N);
  const a=re.slice();fft(re,im);fft(re,im,true);
  assert.ok(re.every((x,i)=>Math.abs(x-a[i])<1e-5));
  const mask=inferJS(Float32Array.from({length:8},(_,i)=>i/10));
  assert.equal(mask.length,4);assert.ok(Math.abs(mask.reduce((v,n)=>v+n)-1)<1e-5);
});
test('local separator handles silence, an incomplete frame and centered bass',()=>{
  const zero=new Float32Array(500);
  assert.ok(separate(zero,zero,44100).every(a=>a.every(x=>x===0)));
  const pcm=Float32Array.from({length:44101},(_,i)=>.3*Math.sin(2*Math.PI*66*i/44100));
  const parts=separate(pcm,pcm,44100);
  assert.ok(parts.every(a=>a.length===pcm.length&&a.every(Number.isFinite)));
  const power=parts.map(a=>a.reduce((s,v)=>s+v*v,0));
  assert.ok(power[2]>power[1]+power[0],power.join(','));
});
test('a steady isolated major or minor chord gives an appropriate Camelot code',async()=>{
  for(const [notes,code] of [[[60,64,67],'8B'],[[57,60,64],'8A']]){
    const pcm=Float32Array.from({length:32000},(_,i)=>notes.reduce((s,n,j)=>s+(.25-.04*j)*Math.sin(i*2*Math.PI*440*2**((n-69)/12)/8000),0));
    const {key}=await analyze({sampleRate:8000,numberOfChannels:1,getChannelData:()=>pcm});
    assert.equal(key?.code,code);
  }
  const input=new Float32Array(32000);
  assert.equal((await analyze({sampleRate:8000,numberOfChannels:1,getChannelData:()=>input})).key,null);
});
test('compatibility checks adjacent keys, relative keys and pitch changes',()=>{
  const get=code=>allKeys.find(k=>k.code===code);
  assert.equal(allKeys.length,24);
  assert.ok(compatible(get('12B'),get('1B')));
  assert.ok(compatible(get('8A'),get('8B')));
  assert.equal(compatible(get('8A'),get('9B')),false);
  assert.equal(transposed(get('8A'),2**(1/12)).code,'3A');
  assert.equal(transposed(get('8A'),2**(1/12),true).code,'8A');
  assert.equal(compatible(get('8A'),transposed(get('8A'),1.024)),false);
});
test('each spectral region has a distinct color',()=>{
  assert.equal(new Set([bandColor(0,1,0),bandColor(1,0,0),bandColor(0,0,1)]).size,3);
});
test('MIDI learn distinguishes CC, note-on, releases and channels',()=>{
  assert.equal(message([128,12,120]),null);
  assert.equal(message([144,12,0]),null);
  assert.equal(message([178,12,0]).value,0);
  assert.notEqual(message([144,12,30]).id,message([145,12,30]).id);
  assert.equal(message([240,1,2]),null);
});
test('phase follower handles local drift, ignores single outliers and bounds changes',()=>{
  const mix=new Mixer(),[a,b]=mix.decks;
  const flux=new Float32Array(1250);
  for(let i=0;i<20;i++)flux[Math.round(62.5*i+5)]=1;
  const drift=gridDrift(flux,.5,0);
  assert.ok(Math.abs(drift[5]-.045)<.008);
  flux.fill(0);flux[5]=1;
  assert.ok(gridDrift(flux,.5,0).every(x=>x===0));
  for(const d of [a,b]){d.load({duration:20});d.bpm=120;d.voice={};d.since=0}
  b.link=true;b.drift=drift;
  assert.ok(phaseError(b,2)>.05);
  assert.equal(correction(b,2),1.025);
  b.drift=null;b.anchor=.05;
  assert.equal(correction(b,2),.975);
  b.voice=null;assert.equal(correction(b,2),1);
  b.link=false;assert.equal(correction(b,2),null);
});
import {sections} from '../web/structure.js';
import {slipPosition} from '../web/performance.js';
test('silent sections stay empty and a rhythm return follows a break',()=>{
  const peaks=new Float32Array(4000),low=peaks.slice();
  const w={peaks,low,middle:peaks.slice(),onsets:peaks.slice()};
  assert.deepEqual(sections(w,120),[]);
  peaks.fill(.4);low.fill(.3);low.fill(.02,1000,2000);
  assert.deepEqual(sections(w,120).map(x=>[x.name,x.time]),[['Intro',0],['Break',8],['Drop',16]]);
});
test('slip follows the transport clock',()=>{
  assert.equal(slipPosition({duration:12,rate:1.5,now:5},2,3),5);
});
