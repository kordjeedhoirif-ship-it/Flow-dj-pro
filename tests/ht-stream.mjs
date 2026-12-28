import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {plan,hashes}=JSON.parse(readFileSync(new URL('../web/ht-plan.json',import.meta.url)));
test('HTDemucs stages keep the two branches and all ten attention layers',()=>{
 const values=new Set(['input','onnx::ReduceMean_1']);
 let count=0;
 assert.equal(hashes.length,Math.ceil(174263526/4194304));
 assert.ok(hashes.every(h=>/^[0-9a-f]{64}$/.test(h)));
 assert.equal(plan.length,8);
 for(const stage of plan){
   for(const name of stage.inputs)assert.ok(values.has(name),name);
   for(const name of stage.outputs)values.add(name);
   let size=0;
   for(const chunk of stage.chunks){
     if(Array.isArray(chunk)){
       const [start,n]=chunk;
       assert.ok(start>=0&&n>0&&start+n<=174263526);
       size+=n;
     }else{
       count++;
       for(const key of ['q','k','v','result'])assert.ok(chunk[key].startsWith('/crosstransformer/'));
     }
   }
   assert.ok(size<34*1024*1024);
 }
 assert.equal(count,10);
 assert.ok(values.has('output')&&values.has('5073'));
});
