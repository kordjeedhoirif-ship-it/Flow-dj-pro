import {makeup} from './quality.js';
import {decodeStem} from './storage.js';
export async function bank(id,op,value){
  const db=await new Promise((ok,no)=>{
    const req=indexedDB.open('flow-stems',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('tracks');
    req.onerror=()=>no(req.error);req.onsuccess=()=>ok(req.result);
  });
  try{
    return await new Promise((ok,no)=>{
      const tx=db.transaction('tracks',op==='add'||op==='put'||op==='delete'?'readwrite':'readonly');
      const s=tx.objectStore('tracks'),req=op==='put'||op==='add'?s[op](value,id):s[op](id);
      tx.oncomplete=()=>ok(req.result);tx.onabort=()=>no(tx.error);
    });
  }finally{db.close()}
}
export function pack(d){
  return {estimated:d.estimated,parts:d.parts.slice(0,d.estimated?3:4).map(b=>
    Array.from({length:b.numberOfChannels},(_,i)=>new Blob([b.getChannelData(i)])))};
}
export async function unpack(data,buf){
  const parts=[];
  for(const channels of data.parts){
    if(data.format&&data.n!==buf.length)throw Error('Durée différente');
    if(data.format==='AAC 256'){parts.push(await decodeStem(channels[0],buf.length,data.scale));continue}
    const part=new AudioBuffer({length:buf.length,numberOfChannels:channels.length,sampleRate:buf.sampleRate});
    for(const [j,blob] of channels.entries()){
      if(data.format==='PCM 16'){
        const pcm=new Int16Array(await blob.arrayBuffer()),out=part.getChannelData(j);
        if(pcm.length!==out.length)throw Error('Durée différente');
        for(let i=0;i<out.length;i++)out[i]=pcm[i]/(32767*data.scale);
        continue;
      }
      if(blob.size!==buf.length*4)throw Error('Longueur différente');
      part.copyToChannel(new Float32Array(await blob.arrayBuffer()),j);
    }
    parts.push(part);
  }
  if(data.estimated)parts.push(buf);
  return parts;
}
export function drawPart(canvas,d,k,color){
  const part=d.parts[k],samples=Array.from({length:part.numberOfChannels},(_,i)=>part.getChannelData(i));
  const minus=d.estimated&&k===3?samples.map((_,ch)=>d.parts.slice(0,3).map(p=>p.getChannelData(Math.min(ch,p.numberOfChannels-1)))):null;
  const w=canvas.width=800,h=canvas.height=64,ctx=canvas.getContext('2d');
  ctx.fillStyle=color;
  for(let x=0;x<w;x++){
    let max=0;
    const end=Math.floor((x+1)*part.length/w);
    for(let i=Math.floor(x*part.length/w);i<end;i+=Math.max(1,Math.floor(part.length/w/200))){
      for(let ch=0;ch<samples.length;ch++){
      const m=minus?minus[ch][0][i]+minus[ch][1][i]+minus[ch][2][i]:0;
      max=Math.max(max,Math.abs(samples[ch][i]-m));
      }
    }
    const size=Math.max(1,Math.sqrt(max)*h);
    ctx.fillRect(x,(h-size)/2,1,size);
  }
}
export function routePart(ctx,source,input,d,i){
  const gain=ctx.createGain(),filter=ctx.createBiquadFilter(),delay=ctx.createDelay(2),wet=ctx.createGain();
  filter.type='lowpass';filter.frequency.value=ctx.sampleRate/2;
  delay.delayTime.value=Math.min(1.95,(d.period||.5)/2/d.rate);
  wet.gain.value=0;
  source.connect(filter);filter.connect(gain);filter.connect(delay);delay.connect(wet);wet.connect(gain);gain.connect(input);
  const channel={gain,filter,wet,delay};
  if(i===0&&d.hallInput){channel.verb=ctx.createGain();gain.connect(channel.verb);channel.verb.connect(d.hallInput)}
  adjust(channel,d,i,true);
  return channel;
}
export function adjust(ch,d,i,initial=false){
  const set=(p,v)=>{if(initial)p.value=v;else p.setTargetAtTime(v,d.now,.022)};
  set(ch.gain.gain,makeup(d)*d.levels[i]*Number(d.solo<0?d.enabled[i]:d.solo===i));
  set(ch.filter.frequency,d.mix.ctx.sampleRate/2*Math.pow(.015,d.tone[i]));
  if(ch.verb)set(ch.verb.gain,d.vocalHall?.65:0);
  set(ch.wet.gain,d.send[i]*.85);
}
export function stopCue(mix){
  const cue=mix.cueBus;
  if(!cue)return;
  cue.deck.lp.disconnect(cue.gain);cue.gain.disconnect();
  cue.audio.pause();cue.audio.srcObject=null;
  cue.dest.stream.getTracks().forEach(t=>t.stop());mix.cueBus=null;
}
export async function cue(mix,deck,device){
  stopCue(mix);
  const audio=new Audio();
  await mix.start();
  await audio.setSinkId(device);
  const dest=mix.ctx.createMediaStreamDestination(),gain=mix.ctx.createGain();
  gain.gain.value=.35;deck.lp.connect(gain);gain.connect(dest);
  audio.srcObject=dest.stream;mix.cueBus={audio,deck,dest,gain};
  try{await audio.play()}catch(e){stopCue(mix);throw e}
}

// Store only the predicted channels. Reuse the original for the fourth pad.
export function packBalanced(parts){
  let peak=1;
  for(const b of parts)for(let k=0;k<b.numberOfChannels;k++){
    const x=b.getChannelData(k);
    for(let i=0;i<x.length;i++)peak=Math.max(peak,Math.abs(x[i]));
  }
  const scale=1/peak,n=parts[0].length;
  const pcm=new Int16Array(n);
  return {engine:'Équilibré',estimated:true,format:'PCM 16',scale,n,
    parts:parts.map(b=>Array.from({length:b.numberOfChannels},(_,k)=>{
      const x=b.getChannelData(k);
      for(let i=0;i<n;i++)pcm[i]=Math.round(x[i]*scale*32767);
      return new Blob([pcm]);
    }))};
}
