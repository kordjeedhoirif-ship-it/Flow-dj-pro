// Export an isolated dry stem, including the stereo residual when estimated.
export function stemWav(d,index){
  const gain=exportGain(d),b=d.parts[index],n=b.length,c=Math.min(2,b.numberOfChannels);
  const bytes=n*c*2,raw=new ArrayBuffer(44+bytes),v=new DataView(raw);
  function tag(p,s){for(let j=0;j<s.length;j++)v.setUint8(p+j,s.charCodeAt(j))}
  const u=(p,x)=>v.setUint32(p,x,true),w=(p,x)=>v.setUint16(p,x,true);
  tag(0,'RIFF');u(4,36+bytes);tag(8,'WAVEfmt ');u(16,16);w(20,1);w(22,c);
  u(24,b.sampleRate);u(28,b.sampleRate*c*2);w(32,c*2);w(34,16);tag(36,'data');u(40,bytes);
  const predicted=d.estimated&&index===3?d.parts.slice(0,3):null;
  for(let k=0;k<c;k++){
    const sub=predicted?.map(a=>a.getChannelData(Math.min(k,a.numberOfChannels-1)));
    const x=b.getChannelData(k);
    for(let i=0;i<n;i++){
      const s=sub?x[i]-sub[0][i]-sub[1][i]-sub[2][i]:x[i];
      v.setInt16(44+2*(i*c+k),Math.max(-32768,Math.min(32767,Math.round(s*gain*32768))),true);
    }
  }
  return new Blob([raw],{type:'audio/wav'});
}

const gains=new WeakMap();
export function exportGain(d){
  if(gains.has(d.parts))return gains.get(d.parts);
  let peak=0;
  d.parts.forEach((b,j)=>{
    const predicted=d.estimated&&j===3?d.parts.slice(0,3):null;
    for(let k=0;k<b.numberOfChannels;k++){
      const sub=predicted?.map(a=>a.getChannelData(Math.min(k,a.numberOfChannels-1)));
      const a=b.getChannelData(k);
      for(let i=0;i<a.length;i++)peak=Math.max(peak,Math.abs(sub?a[i]-sub[0][i]-sub[1][i]-sub[2][i]:a[i]));
    }
  });
  const g=Math.min(1,.89/peak);
  gains.set(d.parts,g);return g;
}
