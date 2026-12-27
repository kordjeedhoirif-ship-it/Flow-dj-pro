const config={codec:'mp4a.40.2',sampleRate:44100,numberOfChannels:2,bitrate:256000,aac:{format:'adts'}};
const lead=8192,marker=2048;
async function encode(b,scale){
  let error;
  const packets=[];
  const enc=new AudioEncoder({output:c=>{
    const a=new Uint8Array(c.byteLength);c.copyTo(a);
    if(a[0]!==255||(a[1]&240)!==240)error=Error('ADTS');
    packets.push(a);
  },error:e=>error=e});
  try{
    enc.configure(config);
    const l=b.getChannelData(0),r=b.getChannelData(1);
    for(let i=0;i<lead+b.length+4096;i+=4096){
      const samples=new Float32Array(8192);
      for(let j=0;j<4096;j++){
        const t=i+j-lead;
        if(t>=0&&t<b.length){samples[2*j]=l[t]*scale;samples[2*j+1]=r[t]*scale}
        if(i+j===marker)samples[2*j]=samples[2*j+1]=.9;
      }
      const frame=new AudioData({format:'f32',numberOfChannels:2,sampleRate:44100,numberOfFrames:4096,timestamp:Math.round(i*1e6/44100),data:samples});
      try{enc.encode(frame)}finally{frame.close()}
      if(enc.encodeQueueSize>12)await new Promise(r=>setTimeout(r,10));
      if(error)throw error;
    }
    await enc.flush();if(error)throw error;
    return new Blob(packets,{type:'audio/aac'});
  }finally{if(enc.state!=='closed')enc.close()}
}
export async function decodeStem(blob,n,scale){
  const decoded=await new OfflineAudioContext(2,1,44100).decodeAudioData(await blob.arrayBuffer());
  const x=decoded.getChannelData(0);
  let peak=0;
  for(let i=1;i<Math.min(8000,x.length);i++)if(Math.abs(x[i])>Math.abs(x[peak]))peak=i;
  const start=peak+lead-marker;
  if(Math.abs(x[peak])<.1||start+n>decoded.length||decoded.numberOfChannels!==2)throw Error('Alignement AAC');
  const out=new AudioBuffer({numberOfChannels:2,length:n,sampleRate:44100});
  for(let k=0;k<2;k++){
    const a=out.getChannelData(k),src=decoded.getChannelData(k);
    for(let i=0;i<n;i++)a[i]=src[start+i]/scale;
  }
  return out;
}
export async function compact(parts){
  let peak=1;
  for(const b of parts)for(let k=0;k<2;k++){
    const x=b.getChannelData(k);
    for(let j=0;j<x.length;j++)peak=Math.max(peak,Math.abs(x[j]));
  }
  const scale=.9/peak,n=parts[0].length;
  const result={engine:'HTDemucs',estimated:false,scale,n};
  try{
    if(!(await AudioEncoder.isConfigSupported(config)).supported)throw Error();
    const packets=[];
    for(const b of parts){
      const blob=await encode(b,scale);
      const check=await decodeStem(blob,n,scale);
      for(let k=0;k<2;k++){
        const a=b.getChannelData(k),y=check.getChannelData(k);
        let err=0,power=0;
        for(let i=0;i<n;i+=7){err+=(a[i]-y[i])**2;power+=a[i]**2}
        if(!Number.isFinite(err)||err>.12*power+.00001)throw Error('Décalage AAC');
      }
      packets.push([blob]);
    }
    return {...result,format:'AAC 256',parts:packets};
  }catch{
    return {...result,format:'PCM 16',parts:parts.map(b=>[0,1].map(k=>{
      const a=b.getChannelData(k),pcm=new Int16Array(n);
      for(let j=0;j<n;j++)pcm[j]=Math.round(a[j]*scale*32767);
      return new Blob([pcm]);
    }))};
  }
}
