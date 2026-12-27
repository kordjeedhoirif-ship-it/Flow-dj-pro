// The app decodes at 44.1 kHz. K-weight each channel independently.
function channel(){
  let x1=0,x2=0,y1=0,y2=0,z1=0,z2=0;
  return x=>{
    const y=1.5308412300503476*x-2.650979995154729*x1+1.1690790799215869*x2+1.6636551132560204*y1-.7125954280732254*y2;
    const z=y-2*y1+y2+1.9891696736297957*z1-.9891990357870394*z2;
    x2=x1;x1=x;y2=y1;y1=y;z2=z1;z1=z;
    return z*z;
  };
}
const db=p=>-.691+10*Math.log10(Math.max(1e-14,p));
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
export function integrated(p){
  const blocks=[];
  for(let i=0;i<Math.max(1,p.length-3);i++){
    let sum=0;
    const n=Math.min(4,p.length-i);
    for(let k=0;k<n;k++)sum+=p[i+k];
    if(n&&db(sum/n)>-70)blocks.push(sum/n);
  }
  if(!blocks.length)return null;
  const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
  const gate=mean(blocks)*.1;
  return db(mean(blocks.filter(x=>x>=gate)));
}
export function profile(p){
  const level=integrated(p);
  const curve=new Float32Array(p.length);
  if(level==null)return {level,gain:1,curve};
  let env=0;
  for(let i=0;i<p.length;i++){
    let sum=0;
    const start=Math.max(0,i-5),end=Math.min(i+4,p.length);
    for(let j=start;j<end;j++)sum+=p[j];
    const delta=level-db(sum/(end-start));
    // Ease out below the musical bed so silence, fades and noise stay quiet.
    const wanted=clamp(delta*.66,-5,5)*clamp((22-delta)/10,0,1);
    env+=(wanted-env)*(i===0?1:wanted<env?.47:.12);
    curve[i]=env;
  }
  const gain=10**(clamp(-14-level,-18,10)/20);
  return {level,gain,curve};
}
export function correction(wave,amount,normalize){
  const {curve,power,level}=wave;
  const shifted=power.map((x,i)=>x*10**(curve[i]*amount/10));
  const offset=level==null?0:level-(integrated(shifted)??level);
  const base=normalize?wave.gain:1;
  return curve.map(x=>base*10**((offset+x*amount)/20));
}
export function meter44100(){
  const l=channel(),r=channel(),power=[];
  let sum=0,n=0;
  return {
    add(left,right,start,end){
      for(let i=start;i<end;i++){
        sum+=l(left[i]||0)+r(right[i]||0);
        if(++n===4410){power.push(sum/n);sum=n=0}
      }
    },
    finish(){
      if(n)power.push(sum/n);
      return {...profile(power),power:Float32Array.from(power)};
    }
  };
}
