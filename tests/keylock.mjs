import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Shifter} from '../web/keylock.js';
for(const rate of [.88,1,1.12]){
  test('pitch compensation at '+rate,()=>{
    const hz=48000,shifter=new Shifter(hz);
    const input=Float32Array.from({length:hz},(_,i)=>Math.sin(i*2*Math.PI*440*rate/hz));
    const out=new Float32Array(hz);
    shifter.render([input],[out],rate);
    let crossings=0;
    for(let i=hz/4;i<hz;i++)if(out[i-1]<0&&out[i]>=0)crossings++;
    assert.ok(Math.abs(crossings/.75-440)<4);
    assert.ok(out.every(v=>Number.isFinite(v)&&Math.abs(v)<=1));
  });
}
