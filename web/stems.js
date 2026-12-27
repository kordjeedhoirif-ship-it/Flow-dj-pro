// Complementary mid-channel estimates. Side information stays in the residual.
export function split(left,right,hz){
  const n=left.length,parts=Array.from({length:3},()=>new Float32Array(n));
  const alpha=f=>1-Math.exp(-2*Math.PI*f/hz);
  const a=alpha(155),b=alpha(4300),fast=alpha(60),slow=alpha(3);
  let bass=0,mid=0,onset=0,bed=0,previous=0;
  for(let i=0;i<n;i++){
    const x=(left[i]+right[i])*.5;
    bass+=a*(x-bass);
    mid+=b*(x-mid);
    const energy=Math.abs(x-previous)+.12*Math.abs(x-bass);
    previous=x;
    onset+=fast*(energy-onset);
    bed+=slow*(energy-bed);
    const hit=Math.min(1,Math.max(0,(onset-bed*1.14)/(onset+.00001)*1.9));
    parts[0][i]=(mid-bass)*(1-hit);
    parts[1][i]=(x-bass)*hit;
    parts[2][i]=bass;
  }
  return parts;
}
if(typeof self!=='undefined'&&typeof document==='undefined'){
  let infer,model,initialized=false;
  self.onmessage=async({data:[left,right,hz,neural]})=>{
    try{
      let parts,engine='DSP';
      if(neural){
        const {separate}=await import('./neural.js');
        if(!initialized){
          initialized=true;
          try{
            const pkg=await import('./pkg/flow_dsp.js');
            const {memory}=await pkg.default();
            const {weights}=await import('./masks.js');
            model=new pkg.Separator(weights);
            const ptr=model.input_ptr();
            infer=features=>{
              new Float32Array(memory.buffer,ptr,features.length).set(features);
              const result=model.run();
              return new Float32Array(memory.buffer,result,features.length/2);
            };
          }catch{}
        }
        engine=neural==='balanced'?'Équilibré':infer?'Rust':'JS';
        parts=separate(left,right,hz,progress=>self.postMessage({progress,engine}),infer,neural==='balanced');
      }else parts=split(left,right,hz);
      self.postMessage({parts,engine},parts.map(p=>p.buffer));
    }catch{self.postMessage({error:true})}
  };
}
