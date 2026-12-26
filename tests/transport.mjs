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
