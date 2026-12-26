// Each slot owns a small copy. Changing the track never retains its full buffer.
export function capture(deck,beats){
  const buf=deck.buffer;
  if(!buf||!deck.period)throw Error('Règle d’abord le BPM de la piste.');
  const pos=deck.beatAt(deck.position()),hz=buf.sampleRate;
  const first=Math.round(pos*hz),length=Math.round(beats*deck.period*hz);
  if(first+length>buf.length)throw Error('Sélectionne un passage plus tôt dans le morceau.');
  const out=new AudioBuffer({sampleRate:hz,numberOfChannels:Math.min(2,buf.numberOfChannels),length});
  for(let c=0;c<out.numberOfChannels;c++){
    const channel=out.getChannelData(c);
    (deck.parts||[buf]).forEach((part,i)=>{
      const src=part.getChannelData(Math.min(part.numberOfChannels-1,c));
      const gain=deck.parts?deck.partGain(i):1;
      for(let j=0;j<length;j++)channel[j]+=gain*src[first+j];
    });
  }
  return {buffer:out,label:beats+' t',bpm:deck.bpm,loop:false};
}
export function halt(slot){
  const voice=slot?.voice;
  if(!voice)return;
  slot.voice=null;
  const t=voice.node.context.currentTime;
  voice.gain.gain.cancelScheduledValues(t);
  voice.gain.gain.setTargetAtTime(0,t,.003);
  voice.node.stop(t+.02);
}
export async function fire(deck,slot,refresh){
  if(slot.voice&&slot.loop){halt(slot);refresh(deck);return}
  await deck.mix.start();
  if(!deck.samples.includes(slot))return;
  halt(slot);
  const c=deck.mix.ctx,t=c.currentTime;
  const node=c.createBufferSource(),gain=c.createGain();
  node.buffer=slot.buffer;node.loop=slot.loop;
  const rate=slot.bpm&&deck.bpm?deck.rate*deck.bpm/slot.bpm:1;
  node.playbackRate.value=rate;
  gain.gain.setValueAtTime(0,t);
  gain.gain.linearRampToValueAtTime(.8,t+.003);
  if(!slot.loop){
    const end=t+slot.buffer.duration/rate;
    if(end-t>.012){
      gain.gain.setValueAtTime(.8,end-.008);
      gain.gain.linearRampToValueAtTime(0,end);
    }
  }
  node.connect(gain);gain.connect(deck.bands[0]);
  slot.voice={node,gain};
  node.onended=()=>{
    node.disconnect();gain.disconnect();
    if(slot.voice?.node===node){slot.voice=null;refresh(deck)}
  };
  node.start(t);refresh(deck);
}
