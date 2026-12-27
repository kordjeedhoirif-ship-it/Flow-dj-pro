import {fft,N,windowing} from './spectrum.js';
import {weights} from './masks.js';
const half=N/2;
const balance=(a,b)=>(a-b)/(a+b+1e-8);
const frequency=Float32Array.from({length:half+1},(_,k)=>Math.log2(1+k)/5-1);

// Reference path for static checkouts without wasm-pack.
export function inferJS(features,w=weights){
  const out=new Float32Array(features.length/2);
  const a=new Float32Array(16),b=new Float32Array(12);
  for(let p=0;p<features.length;p+=8){
    let idx=0;
    for(let j=0;j<16;j++){
      let v=w[idx+8];
      for(let k=0;k<8;k++)v+=features[p+k]*w[idx++];
      idx++;a[j]=Math.max(v,0);
    }
    for(let j=0;j<12;j++){
      let v=w[idx+16];
      for(let k=0;k<16;k++)v+=a[k]*w[idx++];
      idx++;b[j]=Math.max(v,0);
    }
    let max=-Infinity,sum=0;
    for(let j=0;j<4;j++){
      let v=w[idx+12];
      for(let k=0;k<12;k++)v+=b[k]*w[idx++];
      idx++;out[p/2+j]=v;max=Math.max(max,v);
    }
    for(let j=p/2;j<p/2+4;j++)sum+=out[j]=Math.exp((out[j]-max)*.75);
    for(let j=p/2;j<p/2+4;j++)out[j]/=sum;
  }
  return out;
}

// Square-root Hann analysis/synthesis, 50% overlap. Three mono stems plus
// a stereo residual reconstructed by the audio graph at playback.
export function separate(left,right,hz,progress=()=>{},infer=inferJS){
  if(hz!==44100||left.length!==right.length)throw Error('PCM stéréo 44,1 kHz requis');
  const output=Array.from({length:3},()=>new Float32Array(left.length));
  const [mr,mi,sr,si,re,im,mag,prev,bed]=Array.from({length:9},()=>new Float32Array(N));
  const features=new Float32Array(8*(half+1)),last=new Float32Array(4*(half+1));
  let old=0,frame=0;
  for(let start=-half;start<left.length;start+=half,frame++){
    mi.fill(0);si.fill(0);
    for(let i=0;i<N;i++){
      const index=start+i,l=left[index]||0,r=right[index]||0;
      mr[i]=(l+r)*.5*windowing[i];sr[i]=(l-r)*.5*windowing[i];
    }
    fft(mr,mi);fft(sr,si);
    let sum=0;
    for(let k=0;k<=half;k++)sum+=mag[k]=Math.sqrt(mr[k]**2+mi[k]**2);
    const change=balance(sum,old);
    for(let k=0;k<=half;k++){
      const a=mag[k],side=Math.sqrt(sr[k]**2+si[k]**2);
      const near=(mag[Math.max(0,k-3)]+mag[Math.min(half,k+3)]+mag[Math.max(0,k-6)]+mag[Math.min(half,k+6)])*.25;
      let j=k*8;
      features[j++]=frequency[k];features[j++]=balance(a,4*side);
      features[j++]=balance(a,.5*(prev[k]+bed[k]));features[j++]=balance(a,near);
      features[j++]=change;features[j++]=balance(a,sum/(half+1));
      features[j++]=balance(a,mag[Math.min(half,2*k)]);features[j]=balance(a,mag[k>>1]);
      prev[k]=a;bed[k]+=.24*(a-bed[k]);
    }
    old=sum;
    const masks=infer(features,weights);
    if(masks.length!==last.length)throw Error('Dimensions du modèle incorrectes');
    // Reduce off-centre leakage into vocals and keep sharp attacks in drums.
    // Re-normalize all four probabilities before overlap-add.
    for(let k=0;k<=half;k++){
      const j=k*4,f=k*hz/N;
      const side=Math.hypot(sr[k],si[k]);
      const center=mag[k]/(mag[k]+side+1e-8);
      const attack=Math.max(0,features[k*8+2])*Math.max(0,change);
      masks[j]*=(.34+.82*center)*Math.min(1,f/125)*(1-.55*attack);
      masks[j+1]*=1+1.4*attack;
      masks[j+2]*=Math.min(1.12,245/(f+1));
      masks[j+3]+=.12*(1-center)+.001;
      for(let i=j;i<j+4;i++)masks[i]*=.72+.28*masks[i];
      const total=masks[j]+masks[j+1]+masks[j+2]+masks[j+3];
      for(let i=0;i<4;i++)masks[j+i]/=total;
    }
    for(let c=0;c<3;c++){
      for(let k=0;k<=half;k++){
        const j=k*4+c;
        const current=.6*masks[j]+.2*(masks[k?j-4:j]+masks[k<half?j+4:j]);
        const ratio=last[j]=frame ? .72*current+.28*last[j] : current;
        re[k]=mr[k]*ratio;im[k]=mi[k]*ratio;
        if(k>0&&k<half){re[N-k]=re[k];im[N-k]=-im[k]}
      }
      fft(re,im,true);
      for(let i=Math.max(0,-start);i<Math.min(N,left.length-start);i++){
        output[c][start+i]+=re[i]*windowing[i];
      }
    }
    if(frame%16===0)progress(Math.round(100*Math.max(0,start)/left.length));
  }
  return output;
}
