import {fft,N,windowing} from './spectrum.js';
const noteNames=['Do','Do♯','Ré','Mi♭','Mi','Fa','Fa♯','Sol','La♭','La','Si♭','Si'];
const wheel=[[8,3,10,5,12,7,2,9,4,11,6,1],[5,12,7,2,9,4,11,6,1,8,3,10]];
const profiles=[[6.3,1.9,3.2,2.1,4.7,3.9,2.2,5.3,2.3,3.6,2.1,2.9],
                [6.3,2.6,3.5,5.4,2.5,3.5,2.5,4.9,4,2.5,3.4,3.1]];
function normalize(a){
  const mean=a.reduce((s,v)=>s+v,0)/12;
  const length=Math.sqrt(a.reduce((s,v)=>s+(v-mean)**2,0));
  return a.map(x=>(x-mean)/(length||1));
}
const shapes=profiles.map(normalize);
function key(root,minor){
  return {root,minor,code:wheel[minor][root]+(minor?'A':'B'),
          name:noteNames[root]+(minor?' mineur':' majeur')};
}
export function transposed(original,rate=1,locked=false){
  if(!original)return null;
  const shift=locked?0:12*Math.log2(rate),nearest=Math.round(shift);
  return {...key((original.root+nearest+24)%12,original.minor),
          cents:Math.round((shift-nearest)*100)};
}
export function compatible(a,b){
  if(!a||!b||Math.abs((a.cents||0)-(b.cents||0))>30)return false;
  const delta=Math.abs(parseInt(a.code)-parseInt(b.code));
  return delta===0||a.minor===b.minor&&(delta===1||delta===11);
}
// Collect pitch-class evidence in streaming 4 kHz stereo blocks. Use local
// peaks, sub-bin interpolation and a per-window cap to limit loud transients.
export function keyScanner(){
  const signatures=[];
  const ring=[new Float32Array(N),new Float32Array(N)];
  const re=new Float32Array(N),im=new Float32Array(N),power=new Float64Array(720);
  const hist=new Float64Array(12),local=new Float64Array(12);
  let samples=0,count=0;
  function frame(){
    power.fill(0);local.fill(0);
    for(const channel of ring){
      for(let j=0;j<N;j++)re[j]=channel[(samples+j)%N]*windowing[j];
      im.fill(0);fft(re,im);
      for(let j=0;j<power.length;j++)power[j]+=re[j]*re[j]+im[j]*im[j];
    }
    const shape=new Float32Array(24);
    for(let i=64;i<704;i++)shape[Math.floor(24*Math.log(i/64)/Math.log(11))]+=Math.sqrt(power[i]);
    const norm=Math.hypot(...shape)||1;
    signatures.push(shape.map(v=>v/norm));
    let mass=0,total=0;
    for(let i=32;i<719;i++){
      const a=power[i-1],b=power[i],c=power[i+1];total+=b;
      if(b<.001||b<=a||b<c)continue;
      const floor=(power[Math.max(i-4,0)]+power[Math.min(719,i+4)]+power[Math.max(0,i-8)]+power[Math.min(719,i+8)])*.25;
      if(b<floor*4)continue;
      const delta=.5*(Math.log(a+1e-12)-Math.log(c+1e-12))/(Math.log(a+1e-12)+Math.log(c+1e-12)-2*Math.log(b+1e-12));
      const hz=(i+delta)*4000/N, note=69+12*Math.log2(hz/440);
      const n=Math.round(note),weight=Math.pow(b,.65)*(1-2*(note-n)**2)/(1+hz/780);
      local[n%12]+=weight;mass+=weight;
    }
    if(mass<.1||!total)return;
    const tonal=local.reduce((s,x)=>s+(x/mass)**2,0);
    if(tonal<.12)return;
    for(let i=0;i<12;i++)hist[i]+=local[i]/mass;
    count++;
  }
  return {
    add(data){
      for(let p=0;p<data.length;p+=66){
        for(let j=p+2;j<p+66;j+=2){
          ring[0][samples%N]=data[j];ring[1][samples%N]=data[j+1];
          if(++samples>=N&&samples%(N/2)===0)frame();
        }
      }
    },
    signatures,
    finish(){
      if(count<4||hist.filter(x=>x>count*.045).length<3)return null;
      const norm=normalize(hist);
      const scores=[];
      for(let minor=0;minor<2;minor++)for(let root=0;root<12;root++){
        const score=shapes[minor].reduce((s,w,j)=>s+w*norm[(j+root)%12],0);
        scores.push({root,minor,score});
      }
      scores.sort((a,b)=>b.score-a.score);
      const best=scores[0];
      if(best.score<.47||best.score-scores[1].score<.025)return null;
      return key(best.root,best.minor);
    }
  };
}
export const allKeys=Array.from({length:24},(_,j)=>key(j%12,Math.floor(j/12))).sort((a,b)=>
  parseInt(a.code)-parseInt(b.code)||b.minor-a.minor);
