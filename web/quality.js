import {fft,N,windowing as win} from './spectrum.js';
// Conservative spectral transfer. Keep the sum of all stems unchanged.
export function refine(parts){
  const n=parts[0][0].length;
  const spectra=parts.map(()=>[new Float32Array(N),new Float32Array(N)]);
  const power=new Float32Array(4);
  for(let ch=0;ch<2;ch++){
    const out=parts.map(()=>new Float32Array(n));
    for(let start=-N/2;start<n;start+=N/2){
      spectra.forEach(([r,m],s)=>{
        const x=parts[s][ch];m.fill(0);
        for(let i=0;i<N;i++)r[i]=(x[start+i]||0)*win[i];
        fft(r,m);
      });
      for(let k=0;k<N;k++){
        let total=1e-14;
        for(let s=0;s<4;s++){
          const [r,m]=spectra[s];total+=power[s]=r[k]**2+m[k]**2;
        }
        const bleed=.28*Math.max(0,1-4*power[0]/total);
        const low=Math.min(k,N-k)*44100/N<180;
        const weak=power[1]<power[2]?1:2,strong=3-weak;
        const cross=low?.2*Math.max(0,1-8*power[weak]/(power[strong]+1e-14)):0;
        for(let q=0;q<2;q++){
          const v=spectra[0][q][k]*bleed;
          spectra[0][q][k]-=v;
          for(let s=1;s<4;s++)spectra[s][q][k]+=v*power[s]/(total-power[0]);
          const leak=cross*spectra[weak][q][k];
          spectra[weak][q][k]-=leak;spectra[strong][q][k]+=leak;
        }
      }
      spectra.forEach(([r,m],s)=>{
        fft(r,m,true);
        for(let j=Math.max(0,-start);j<Math.min(n-start,N);j++)out[s][start+j]+=r[j]*win[j];
      });
    }
    parts.forEach((p,i)=>p[ch]=out[i]);
  }
}
export function blend(a,prev){
  for(let j=0;j<prev.length;j++){
    const w=.5-.5*Math.cos(Math.PI*j/(prev.length-1));
    a[j]=prev[j]+(a[j]-prev[j])*w;
  }
}
