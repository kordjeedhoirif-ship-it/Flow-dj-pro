// Build only the byte ranges and tensor metadata for the pinned npm model.
// Neither weights nor user audio are shipped with the plan.
const fs=require('fs');
const {onnx:o}=require(process.cwd()+'/node_modules/onnxruntime-web/lib/onnxjs/ort-schema/protobuf/onnx.js');
const bytes=fs.readFileSync(process.argv[2]);
const m=o.ModelProto.decode(bytes),g=m.graph;
const cuts=[0,1131,1402,1705,1976,2279,2558,3092,3268];
const range=new Map();
let offset=23;
function read(){
 const start=offset,tag=bytes[offset++];let len=0,k=1;
 while(true){let v=bytes[offset++];len+=(v&127)*k;k*=128;if(v<128)break}
 offset+=len;return [start,offset-start,tag]
}
for(const n of g.node){const r=read();if(r[2]!==10)throw Error('node');range.set(n,r)}
if(read()[2]!==18)throw Error('name');
for(const w of g.initializer){const r=read();if(r[2]!==42)throw Error('weight');range.set(w,r)}
function value(name){
 const found=[...g.input,...g.output].find(x=>x.name===name);
 if(found)return found;
 const scalar=/^\/(Constant|Gather)/.test(name);
 const rank=scalar?0:/^\/(tencoder|tdecoder|channel_downsampler_t|crosstransformer|ReduceMean_3|Sqrt_1)/.test(name)?3:4;
 return {name,type:{tensorType:{elemType:scalar?7:1,shape:{dim:Array.from({length:rank},()=>({}))}}}};
}
const plan=[];
for(let j=1;j<cuts.length;j++){
 const nodes=g.node.slice(cuts[j-1],cuts[j]);
 const out=new Set(nodes.flatMap(n=>n.output)),used=new Set(nodes.flatMap(n=>n.input));
 const later=new Set([...g.node.slice(cuts[j]).flatMap(n=>n.input),...g.output.map(x=>x.name)]);
 const weights=g.initializer.filter(w=>used.has(w.name));for(const w of weights)used.delete(w.name);
 const inputs=[...used].filter(x=>x&&!out.has(x)),outputs=[...out].filter(x=>later.has(x));
 const chunks=[];
 function add(r){const last=chunks.at(-1);if(Array.isArray(last)&&last[0]+last[1]===r[0])last[1]+=r[1];else chunks.push(r.slice(0,2))}
 for(let i=0;i<nodes.length;i++){
   const n=nodes[i];
   if(nodes[i+1]?.opType!=='Softmax'){add(range.get(n));continue}
   const [q,k]=n.input,v=nodes[i+2].input[1],result=nodes[i+2].output[0];
   chunks.push({q,k,v,result});i+=2;
 }
 weights.forEach(w=>add(range.get(w)));
 const graph=o.GraphProto.encode({name:'flow'+j,input:inputs.map(value),output:outputs.map(value)}).finish();
 plan.push({chunks,tail:Array.from(graph),inputs,outputs});
}
const hashes=[];for(let i=0;i<bytes.length;i+=4194304)hashes.push(require("crypto").createHash("sha256").update(bytes.subarray(i,i+4194304)).digest("hex"));
fs.writeFileSync(process.argv[3],JSON.stringify({plan,hashes}));
