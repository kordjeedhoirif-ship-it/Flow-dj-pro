import {fft,N,windowing as win} from './spectrum.js';
// Smooth stereo-linked masks. Redistribute only weak bins, retaining phase.
export function refine(parts){
  const n=parts[0][0].length;
  const spectra=parts.map(()=>[0,1].map(()=>[new Float32Array(N),new Float32Array(N)]));
  const tail=parts.map(()=>[new Float32Array(N/2),new Float32Array(N/2)]);
  const history=parts.map(()=>new Float32Array(N/2+1));
  const p=new Float64Array(4),cut=new Float64Array(4);
  for(let start=-N/2;start<n;start+=N/2){
    spectra.forEach((pair,s)=>pair.forEach(([r,m],ch)=>{
      const x=parts[s][ch];m.fill(0);
      for(let j=0;j<N;j++)r[j]=(x[start+j]||0)*win[j];
      fft(r,m);
    }));
    for(let k=0;k<=N/2;k++){
      let total=1e-16;
      for(let s=0;s<4;s++){
        const [l,r]=spectra[s];
        total+=p[s]=l[0][k]**2+l[1][k]**2+r[0][k]**2+r[1][k]**2;
      }
      for(let s=0;s<4;s++){
        const share=p[s]/total;
        const target=.32*Math.max(0,1-share/.13)**2;
        const old=history[s][k];
        cut[s]=history[s][k]=target+(old-target)*(target>old?.65:.16);
      }
      for(let ch=0;ch<2;ch++)for(let q=0;q<2;q++){
        let residual=0;
        for(let s=0;s<4;s++)residual+=spectra[s][ch][q][k]*cut[s];
        for(let s=0;s<4;s++){
          const a=spectra[s][ch][q];
          a[k]=a[k]*(1-cut[s])+residual*p[s]/total;
          if(k&&k<N/2)a[N-k]=q?-a[k]:a[k];
        }
      }
    }
    spectra.forEach((pair,s)=>pair.forEach(([r,m],ch)=>{
      fft(r,m,true);
      const x=parts[s][ch],prev=tail[s][ch];
      for(let j=0;j<N/2;j++){
        if(start>=0&&start+j<n)x[start+j]=prev[j]+r[j]*win[j];
        prev[j]=r[j+N/2]*win[j+N/2];
      }
    }));
  }
}
export function blend(a,prev){
  for(let j=0;j<prev.length;j++){
    const w=.5-.5*Math.cos(Math.PI*j/(prev.length-1));
    a[j]=prev[j]+(a[j]-prev[j])*w;
  }
}

// Project reconstruction errors back onto their strongest sources.
// Preserve the original waveform whenever all four controls are open.
export function matchMix(parts,original){
  for(let k=0;k<2;k++){
    const [a,b,c,d]=parts.map(x=>x.getChannelData(k));
    const x=original.getChannelData(Math.min(k,original.numberOfChannels-1));
    let A=0,B=0,C=0,D=0;
    for(let i=0;i<x.length;i++){
      A+=.002*(a[i]*a[i]-A);B+=.002*(b[i]*b[i]-B);
      C+=.002*(c[i]*c[i]-C);D+=.002*(d[i]*d[i]-D);
      const e=(x[i]-a[i]-b[i]-c[i]-d[i])/(A+B+C+D+1e-12);
      a[i]+=A*e;b[i]+=B*e;c[i]+=C*e;
      d[i]=x[i]-a[i]-b[i]-c[i];
    }
  }
}
const energy=new WeakMap();
export function makeup(d){
  if(!d.parts||d.solo>=0||d.mix.stemMatch===false||d.enabled.every(Boolean)||!d.enabled.some(Boolean))return 1;
  let levels=energy.get(d.parts);
  if(!levels){
    levels=new Float64Array(16);
    for(let k=0;k<2;k++){
      const [a,b,c,r]=d.parts.map(x=>x.getChannelData(Math.min(k,x.numberOfChannels-1)));
      const v=new Float64Array(4);
      for(let i=0;i<a.length;i+=113){
        v[0]=a[i];v[1]=b[i];v[2]=c[i];v[3]=d.estimated?r[i]-a[i]-b[i]-c[i]:r[i];
        for(let j=0;j<4;j++)for(let l=0;l<4;l++)levels[j*4+l]+=v[j]*v[l];
      }
    }
    energy.set(d.parts,levels);
  }
  let full=0,active=0;
  for(let j=0;j<16;j++){
    full+=levels[j];
    if(d.enabled[j>>2]&&d.enabled[j%4])active+=levels[j];
  }
  return Math.min(1.41254,Math.max(1,Math.sqrt(Math.max(0,full)/(active+1e-12))));
}
