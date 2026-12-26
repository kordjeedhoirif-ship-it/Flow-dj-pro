// Fixed size transform shared by key analysis at 4 kHz and masks at 44.1 kHz.
export const N=2048;
export const windowing=Float32Array.from({length:N},(_,i)=>Math.sin(Math.PI*i/N));
const reverse=new Uint16Array(N),cos=new Float64Array(N/2),sin=new Float64Array(N/2);
for(let i=0;i<N;i++){
  reverse[i]=(reverse[i>>1]>>1)|((i&1)<<10);
  if(i<N/2){cos[i]=Math.cos(2*Math.PI*i/N);sin[i]=Math.sin(2*Math.PI*i/N)}
}
export function fft(re,im,inverse=false){
  for(let i=0;i<N;i++){
    const j=reverse[i];
    if(j<=i)continue;
    const r=re[i],q=im[i];re[i]=re[j];im[i]=im[j];re[j]=r;im[j]=q;
  }
  for(let half=1;half<N;half*=2){
    const step=N/(half*2);
    for(let start=0;start<N;start+=2*half){
      for(let j=start,k=0;j<start+half;j++,k+=step){
        const p=j+half,c=cos[k],s=inverse?sin[k]:-sin[k];
        const r=c*re[p]-s*im[p],q=c*im[p]+s*re[p];
        re[p]=re[j]-r;im[p]=im[j]-q;
        re[j]+=r;im[j]+=q;
      }
    }
  }
  if(inverse)for(let i=0;i<N;i++){re[i]/=N;im[i]/=N}
}
