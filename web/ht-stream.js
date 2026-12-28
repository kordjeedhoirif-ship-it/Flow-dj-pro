function varint(x){const b=[];while(x>127){b.push((x&127)|128);x>>>=7}return [...b,x]}
// Verify 4 MiB at a time instead of buffering the model and a full digest copy.
async function weights(reader,hashes){
 const pieces=[],size=4194304,total=174263526;
 let skip=56320,offset=0,bytes=new Uint8Array(size);
 try{
   while(offset<total){
     const {value,done}=await reader.read();
     if(done)throw Error('Modèle incomplet');
     let i=Math.min(skip,value.length);skip-=i;
     while(i<value.length&&offset<total){
       const pos=offset%size,n=Math.min(size-pos,value.length-i,total-offset);
       bytes.set(value.subarray(i,i+n),pos);offset+=n;i+=n;
       if(offset%size===0||offset===total){
         const chunk=bytes.subarray(0,pos+n);
         const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',chunk)),v=>v.toString(16).padStart(2,'0')).join('');
         if(hashes[pieces.length]!==digest)throw Error('Modèle invalide');
         pieces.push(new Blob([chunk]));
       }
     }
   }
 }finally{await reader.cancel()}
 return new Blob(pieces);
}
export async function streamModel(model,ort,reader,status,rust){
 const {plan:stages,hashes}=await (await fetch('./ht-plan.json')).json();
 const blob=await weights(reader,hashes);
 const tiled=({q,k,v,result})=>rust.ht_attention(q,k,v,result);
 for(const s of stages){
   const chunks=s.chunks.map(c=>Array.isArray(c)?blob.slice(c[0],c[0]+c[1]):tiled(c));
   const graph=new Blob([...chunks,new Uint8Array(s.tail)]);
   s.file=new Blob([new Uint8Array([8,8,58,...varint(graph.size)]),graph,new Uint8Array([66,2,16,17])]);
 }
 model.forward=async(mix,mag)=>{
   const tensors=new Map([['input',new ort.Tensor('float32',mix.data,mix.shape)],['onnx::ReduceMean_1',new ort.Tensor('float32',mag.data,mag.shape)]]);
   for(const [i,s] of stages.entries()){
     status('HTDemucs · étape '+(i+1)+' / '+stages.length);
     const session=await ort.InferenceSession.create(new Uint8Array(await s.file.arrayBuffer()),{executionProviders:['wasm'],enableCpuMemArena:false,enableMemPattern:false,graphOptimizationLevel:'basic',extra:{session:{disable_prepacking:'1'}}});
     try{
       const out=await session.run(Object.fromEntries(s.inputs.map(k=>[k,tensors.get(k)])));
       for(const k of s.inputs)if(!stages.slice(i+1).some(l=>l.inputs.includes(k))){tensors.get(k).dispose();tensors.delete(k)}
       for(const k of s.outputs)tensors.set(k,out[k]);
     }finally{await session.release()}
   }
   const result=k=>({data:tensors.get(k).data,shape:tensors.get(k).dims});
   return {outX:result('output'),outXt:result('5073')};
 };
 return model;
}
