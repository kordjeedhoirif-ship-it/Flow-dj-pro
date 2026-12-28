// FLOWHT01: sample count, shared peak, then planar stereo mix, voice, drums, bass.
export const portableEngine='HTDemucs équilibré';
const prefix='FLOWHT01';
export function makePack(mix,parts){
  const n=mix.length,channels=[];
  if(n>360*44100||!n||mix.sampleRate!==44100)throw Error('Durée ou fréquence incompatible');
  let peak=1;
  for(const b of [mix,...parts.slice(0,3)]){
    if(b.length!==n||b.sampleRate!==44100)throw Error('Pistes non alignées');
    for(let k=0;k<2;k++){
      const x=b.getChannelData(Math.min(k,b.numberOfChannels-1));
      channels.push(x);
      for(let j=0;j<n;j++)peak=Math.max(peak,Math.abs(x[j]));
    }
  }
  if(channels.length!==8||!(peak<=16))throw Error('Signal invalide');
  const header=new DataView(new ArrayBuffer(16));
  header.setUint32(8,n,true);header.setFloat32(12,peak,true);
  const blobs=[prefix,header.buffer.slice(8)],pcm=new Int16Array(131072);
  for(const x of channels)for(let start=0;start<n;start+=pcm.length){
    const len=Math.min(n-start,pcm.length);
    for(let i=0;i<len;i++)pcm[i]=Math.round(x[start+i]*32767/peak);
    blobs.push(new Blob([pcm.subarray(0,len)]));
  }
  return new Blob(blobs,{type:'application/octet-stream'});
}
export async function inspectPack(file){
  const h=await file.slice(0,16).arrayBuffer(),v=new DataView(h);
  if(h.byteLength!==16||new TextDecoder().decode(h.slice(0,8))!==prefix)throw Error('Format Flow HTDemucs invalide');
  const n=v.getUint32(8,true),peak=v.getFloat32(12,true);
  if(!n||n>44100*360||!(peak>=1&&peak<=16)||file.size!==16+n*16)throw Error('Fichier incomplet ou incompatible');
  const pair=i=>[0,1].map(k=>file.slice(16+(i*2+k)*2*n,16+(i*2+k+1)*2*n));
  return {engine:portableEngine,estimated:true,format:'PCM 16',n,scale:1/peak,mix:pair(0),parts:[pair(1),pair(2),pair(3)]};
}
export async function readPCM(blob,out,scale,signal){
  if(blob.size!==out.length*2||!Number.isFinite(scale)||scale<=0)throw Error('PCM incorrect');
  for(let start=0;start<out.length;start+=262144){
    signal?.throwIfAborted();
    const pcm=new Int16Array(await blob.slice(start*2,(start+262144)*2).arrayBuffer());
    if(!pcm.length)throw Error('Lecture interrompue');
    for(let i=0;i<pcm.length;i++)out[start+i]=pcm[i]/(32767*scale);
  }
  signal?.throwIfAborted();
}
export async function readMix(data,signal){
  const mix=new AudioBuffer({numberOfChannels:2,length:data.n,sampleRate:44100});
  for(let ch=0;ch<2;ch++)await readPCM(data.mix[ch],mix.getChannelData(ch),data.scale,signal);
  return mix;
}
