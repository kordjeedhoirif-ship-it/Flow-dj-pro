import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Mixer} from '../web/engine.js';
function setup(){
  const m=new Mixer();
  const [a,b]=m.decks;
  for(const d of m.decks)d.load({duration:12});
  a.bpm=120;b.bpm=124;
  return {a,b,m};
}
test('follower adjusts real playback speed and aligns phase',()=>{
  const {a,b,m}=setup();
  a.offset=.1;b.offset=.04;a.go(3.21);b.go(5);
  assert.ok(b.sync());
  assert.equal(b.rate,120/124);
  a.voice={};a.since=0;m.ctx={currentTime:1};
  const aligned=b.aligned(b.position());
  assert.ok(Math.abs((aligned-b.offset)/b.period%1-(a.position()-a.offset)/a.period%1)<1e-8);
});
test('transport wraps from the audio clock independently of display frames',()=>{
  const {a,m}=setup();
  a.go(2);a.toggleLoop(4);
  a.voice={};a.since=0;m.ctx={currentTime:51.25};
  assert.equal(a.position(),3.25);
});
test('changing pitch anchors the track before modifying speed',()=>{
  const {a,m}=setup();
  let active=1;
  a.voice={src:{playbackRate:{setValueAtTime(value){active=value}}}};
  a.since=0;m.ctx={currentTime:2};
  a.speed(1.2);
  assert.equal(a.position(),2);
  assert.equal(active,1.2);
  m.ctx.currentTime=5;
  assert.equal(a.position(),5.6);
});
test('unavailable BPM, impossible loops and tracks reset safely',()=>{
  const {a,b}=setup();
  assert.equal(a.toggleLoop(32),false);
  a.quant=true;a.go(2.23);a.toggleLoop(4);
  assert.equal(a.loop.start,2);
  a.go(6);assert.equal(a.loop,null);
  a.load(null);
  assert.equal(a.position(),0);
  assert.equal(b.sync(),false);
  assert.equal(a.toggleLoop(1),false);
});
import {split} from '../web/stems.js';
test('estimated channels recombine to original stereo and isolate independently',()=>{
  const {a}=setup();
  const l=Float32Array.from({length:1000},(_,i)=>Math.sin(i*.1)),r=l.slice().reverse();
  const parts=split(l,r,44100);
  a.estimated=true;
  const sample=(x,j)=>[...parts.map(p=>p[j]),x[j]].reduce((v,z,k)=>v+z*a.partGain(k),0);
  for(const x of [l,r])for(let j=0;j<x.length;j++){
    a.solo=-1;
    assert.equal(sample(x,j),x[j]);
    let sum=0;
    for(a.solo=0;a.solo<4;a.solo++)sum+=sample(x,j);
    assert.ok(Math.abs(sum-x[j])<1e-6);
  }
  a.estimated=false;a.solo=-1;a.enabled[0]=false;
  assert.deepEqual([0,1,2,3].map(k=>a.partGain(k)),[0,1,1,1]);
});
import {readTags,readKey,periodicTempo} from '../web/tags.js';
import {stemWav} from '../web/export.js';
test('ID3 text frames and fallback pulse',()=>{
  const frame=(id,s)=>Buffer.concat([Buffer.from(id),Buffer.from([0,0,0,s.length+1,0,0,3]),Buffer.from(s)]);
  const frames=Buffer.concat([frame('TBPM','97.000'),frame('TKEY','Em')]);
  const tags=readTags(Buffer.concat([Buffer.from([73,68,51,4,0,0,0,0,0,frames.length]),frames]));
  assert.equal(tags.bpm,97);assert.equal(tags.key.code,'9A');assert.equal(readKey('Gm').code,'6A');
  const hits=new Float32Array(4000);
  for(let i=0;i<4000;i+=75)hits[i]=1;
  assert.ok(Math.abs(periodicTempo(hits)-100)<.1);
});
test('estimated stem volume and exported residual',async()=>{
  const {a}=setup();
  a.parts=[.25,.125,.125,.75].map(x=>({length:1,numberOfChannels:1,sampleRate:44100,getChannelData:()=>[x]}));
  a.estimated=true;a.levels[0]=.5;
  assert.equal(a.partGain(0),-.5);
  const wav=new DataView(await stemWav(a,3).arrayBuffer());
  assert.equal(wav.getInt16(44,true),8192);
});
