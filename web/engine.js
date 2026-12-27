import {correction as volumeCurve} from './loudness.js';
import {routePart,adjust} from './studio.js';
import {correction,localOffset} from './sync.js';
import {Shifter} from './keylock.js';
// The audio clock drives transport. Repainting never schedules the next loop.
export const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const mod = (x, m) => ((x % m) + m) % m;
const smooth = (param, value, t, tau = .009) => {
  param.cancelScheduledValues(t);
  param.setTargetAtTime(value, t, tau);
};
function chain(...nodes) {
  for (let i=1;i<nodes.length;i++) nodes[i-1].connect(nodes[i]);
}
function meter(context) {
  const node=context.createAnalyser();
  node.fftSize=1024;
  const samples=new Float32Array(node.fftSize);
  let hold=0;
  return {node, read() {
    node.getFloatTimeDomainData(samples);
    let pk=0;
    for (const sample of samples) pk=Math.max(pk,Math.abs(sample));
    hold=Math.max(pk,hold*.87);
    return clamp((42+20*Math.log10(hold||1e-8))/42,0,1);
  }};
}

export class Mixer {
  constructor() {
    this.cross=.5;
    this.master=.8;
    this.decks=[0,1].map(i=>new Deck(this,i));
    this.crossGain=(x,i)=>i?Math.sin(x*Math.PI/2):Math.cos(x*Math.PI/2);
    this.runtime='Web Audio';
  }
  async rust() {
    try {
      const wasm=await import('./pkg/flow_dsp.js');
      await wasm.default();
      this.crossGain=wasm.cross_gain;
      this.runtime='Rust · WebAssembly';
      this.apply();
    } catch { this.runtime='Web Audio · secours JS'; }
  }
  start() {
    if (!this.ctx) {
      const Audio=window.AudioContext||window.webkitAudioContext;
      if (!Audio) throw new Error('Web Audio indisponible. Ouvre la page dans Safari ou Chrome.');
      const c=this.ctx=new Audio({latencyHint:'interactive'});
      this.output=c.createGain();
      this.protect=c.createDynamicsCompressor();
      Object.entries({threshold:-3,knee:3,ratio:18,attack:.002,release:.12}).forEach(([k,v])=>this.protect[k].value=v);
      this.level=meter(c);
      chain(this.output,this.protect,this.level.node,c.destination);
      for (const d of this.decks) d.connect(c,this.output);
      this.apply();
    }
    if (this.ctx.state!=='running') return this.ctx.resume();
    return Promise.resolve();
  }
  apply() {
    if (!this.ctx) return;
    const t=this.ctx.currentTime;
    smooth(this.output.gain,this.master,t);
    for(const d of this.decks) smooth(d.pan.gain,this.curve==="cut"?clamp((d.i?this.cross:1-this.cross)*12,0,1):clamp(this.crossGain(this.cross,d.i),0,1),t);
  }
  record(done,fail) {
    if(!window.MediaRecorder||!this.ctx.createMediaStreamDestination) throw new Error("Enregistrement indisponible dans ce navigateur.");
    const dest=this.ctx.createMediaStreamDestination(), chunks=[];
    const type=['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
    const rec=new MediaRecorder(dest.stream,type?{mimeType:type}:{});
    rec.ondataavailable=e=>{if(e.data.size) chunks.push(e.data)};
    rec.onerror=()=>fail("Erreur d’enregistrement.");
    rec.onstop=()=>{
      this.protect.disconnect(dest);
      dest.stream.getTracks().forEach(t=>t.stop());
      if (!chunks.length) return fail("Enregistrement vide.");
      const mime=rec.mimeType||chunks[0].type;
      done(new Blob(chunks,{type:mime}),mime.includes('mp4')?'m4a':mime.includes('ogg')?'ogg':'webm');
    };
    this.protect.connect(dest);
    try { rec.start(1000); } catch(e) { this.protect.disconnect(dest); throw e; }
    return rec;
  }
}

class Deck {
  constructor(mix,i) {
    this.mix=mix;
    this.i=i;
    this.vol=.86;
    this.eq=[0,0,0];
    this.filter=0;
    this.echo=0;
    this.reverb=0;
    this.echoTime=.5;
    this.quant=false;
    this.load(null);
  }
  load(buffer) {
    this.stop();
    this.exitEcho?.cancel();
    this.buffer=buffer;
    this.worker?.terminate();
    this.worker=null;
    this.parts=null;this.vocalHall=false;
    this.levels=[1,1,1,1];this.tone=[0,0,0,0];this.send=[0,0,0,0];
    this.enabled=[true,true,true,true];
    this.solo=-1;
    this.wave=null;
    this.cues=Array(8).fill(null);
    this.cue=0;
    this.anchor=0;
    this.bpm=0;
    this.offset=0;
    this.rate=1;
    this.loop=null;
    this.beats=4;
    this.link=false;
    this.slide=false;this.drift=null;
    this.update();
  }
  get duration(){return this.buffer?.duration||0}
  get playing(){return !!this.voice}
  get period(){return this.bpm?60/this.bpm:0}
  get now(){return this.mix.ctx?.currentTime||0}
  get partner(){return this.mix.decks[1-this.i]}
  connect(c,out) {
    const filter=(type,hz)=>{
      const f=c.createBiquadFilter(); f.type=type; f.frequency.value=hz; f.Q.value=.7;
      return f;
    };
    this.bands=[filter('lowshelf',230),filter('peaking',1200),filter('highshelf',4800)];
    this.hp=filter('highpass',15);
    this.lp=filter('lowpass',c.sampleRate/2);
    this.fader=c.createGain();
    this.level=meter(c);
    this.pan=c.createGain();
    this.dry=c.createGain();
    chain(...this.bands,this.hp,this.lp,this.dry,this.fader,this.level.node,this.pan,out);
    this.roomSend=c.createGain();this.roomSend.gain.value=0;
    const hall=c.createConvolver();
    hall.normalize=false;
    hall.buffer=hallImpulse(c);
    this.room=c.createGain();this.room.gain.value=.78;
    const floor=filter('highpass',165),ceiling=filter('lowpass',9600);
    floor.Q.value=ceiling.Q.value=-3;
    this.hallInput=floor;chain(this.lp,this.roomSend,floor,ceiling,hall,this.room,this.fader);
    this.delay=c.createDelay(2);
    const feedback=c.createGain();
    feedback.gain.value=.36;
    this.wet=c.createGain();
    this.wet.gain.value=0;
    chain(this.lp,this.delay,this.wet,this.fader);
    chain(this.delay,filter('lowpass',5400),feedback,this.delay);
    this.update();
  }
  update() {
    if(!this.fader)return;
    const c=this.mix.ctx,t=c.currentTime;
    this.bands.forEach((f,i)=>smooth(f.gain,this.eq[i],t));
    smooth(this.fader.gain,this.vol,t,.08);
    smooth(this.lp.frequency,Math.min(c.sampleRate/2,22000*Math.pow(125,Math.min(0,this.filter))),t);
    smooth(this.hp.frequency,15*Math.pow(250,Math.max(0,this.filter)),t);
    const seconds=clamp((this.period||.5)*this.echoTime/this.rate,.02,1.98);
    if(seconds!==this.lastTime) {
      smooth(this.delay.delayTime,seconds,t,.025);
      this.lastTime=seconds;
    }
    smooth(this.wet.gain,this.echo*.85,t);
    smooth(this.roomSend.gain,this.reverb,t,.035);
    if(!this.exitEcho)smooth(this.dry.gain,Math.cos(this.reverb*1.1),t,.035);
  }
  async toggleKey(){
    if(!this.locked){
      await this.mix.start();
      const c=this.mix.ctx;
      this.mix.module ||= (async()=>{
        try{
          await Promise.race([c.audioWorklet.addModule(new URL('./keylock.js',import.meta.url).href),new Promise((_,reject)=>setTimeout(()=>reject(Error('Worklet timeout')),1500))]);
          return true;
        }catch(error){
          console.warn('Key Lock fallback',error);
          return false;
        }
      })();
      this.nativeLock=await this.mix.module;
      if(!this.nativeLock&&!c.createScriptProcessor)throw Error('Key Lock indisponible');
    }
    this.locked=!this.locked;
    if(this.playing)this.go(this.position(),true);
  }
  partGain(i){
    const active=k=>this.levels[k]*Number(this.solo<0?this.enabled[k]:this.solo===k);
    // In estimate mode the fourth buffer is the original stereo master.
    // Subtract each estimate from it to reconstruct the residual.
    return this.estimated&&i<3?active(i)-active(3):active(i);
  }
  // Play a low-rate gain envelope on the audio clock, locked to the
  // same seek, loop boundaries and playback rate as the music.
  balance(initial=false){
    const v=this.voice;
    if(!v?.levelGain)return;
    const c=this.mix.ctx,t=initial?this.since:c.currentTime;
    const fade=initial?0:.09;
    if(v.control){
      const old=v.control;
      old.mix.gain.cancelScheduledValues(t);
      old.mix.gain.setValueAtTime(old.mix.gain.value,t);
      old.mix.gain.linearRampToValueAtTime(0,t+fade);
      old.src.stop(t+fade+.01);
    }
    const w=this.wave,amount=this.mix.compression||0;
    const gains=w?.power?volumeCurve(w,amount,this.mix.normalize):[this.mix.normalize?w?.gain??1:1];
    // 10 envelope samples per second stored in a standard-rate buffer.
    const src=c.createBufferSource(),mix=c.createGain();
    const b=c.createBuffer(1,gains.length+2,44100);
    b.copyToChannel(Float32Array.from(gains),0);
    b.getChannelData(0).fill(gains[gains.length-1]??1,gains.length);
    src.buffer=b;src.playbackRate.value=this.rate/4410;
    src.loop=true;
    src.loopStart=this.loop&&gains.length>1?this.loop.start/4410:gains.length/44100;
    src.loopEnd=this.loop&&gains.length>1?this.loop.end/4410:b.duration;
    mix.gain.setValueAtTime(initial?1:0,t);
    if(!initial)mix.gain.linearRampToValueAtTime(1,t+fade);
    src.connect(mix);mix.connect(v.levelGain.gain);
    src.onended=()=>{src.disconnect();mix.disconnect()};
    v.control={src,mix};
    src.start(t,gains.length>1?this.position(t)/4410:0);
  }
  applyParts(){
    this.voice?.channels?.forEach((ch,i)=>adjust(ch,this,i));
  }
  scratch(from,to,elapsed){
    const c=this.mix.ctx,buf=this.buffer;
    if(!c||!buf||Math.abs(to-from)<.0002)return;
    const hz=buf.sampleRate, speed=clamp(Math.abs(to-from)/elapsed,.15,4);
    const dir=to>from?1:-1,start=Math.floor(from*hz);
    const n=Math.min(Math.round(hz*speed*.045),dir>0?buf.length-start:start+1);
    if(n<8)return;
    const slice=c.createBuffer(Math.min(2,buf.numberOfChannels),n,hz);
    for(let ch=0;ch<slice.numberOfChannels;ch++){
      const dst=slice.getChannelData(ch);
      (this.parts||[buf]).forEach((part,k)=>{
        const src=part.getChannelData(Math.min(ch,part.numberOfChannels-1));
        const value=this.parts?this.partGain(k):1;
        for(let i=0;i<n;i++)dst[i]+=value*(src[start+i*dir]||0);
      });
    }
    const source=c.createBufferSource(), gain=c.createGain(),t=c.currentTime;
    source.buffer=slice;source.playbackRate.value=speed;
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(.58,t+Math.min(.004,n/hz/speed/2));
    gain.gain.linearRampToValueAtTime(0,t+n/hz/speed);
    chain(source,gain,this.bands[0]);
    source.onended=()=>{source.disconnect();gain.disconnect()};
    source.start(t);
  }
  position(t=this.now){
    let p=this.anchor;
    if(this.voice)p+=Math.max(0,t-this.since)*this.rate;
    if(this.loop&&p>=this.loop.end)p=this.loop.start+mod(p-this.loop.start,this.loop.end-this.loop.start);
    return clamp(p,0,this.duration);
  }
  stop(){
    if(!this.voice)return;
    const {src,gate,channels}=this.voice,t=this.now;
    this.anchor=this.position(t);
    this.voice=null;
    gate.gain.cancelScheduledValues(t);gate.gain.setTargetAtTime(0,t,.002);
    if(channels)channels.forEach(x=>x.node.stop(t+.012));else src.stop(t+.012);
  }
  go(p,play=this.playing) {
    if(!this.buffer||!Number.isFinite(p))return;
    this.stop();
    this.exitEcho?.cancel();
    const c=this.mix.ctx;
    this.anchor=clamp(p,0,Math.max(0,this.duration-.001));
    if(this.loop&&(this.anchor<this.loop.start||this.anchor>=this.loop.end))this.loop=null;
    if(!play||!c)return;
    const src=c.createBufferSource(),gate=c.createGain();
    src.buffer=this.parts?.[0]||this.buffer;src.playbackRate.value=this.rate;
    if(this.loop){
      src.loopStart=this.loop.start;
      src.loopEnd=this.loop.end;
      src.loop=true;
    }
    let input=src,channels;
    if(this.parts){
      input=c.createGain();
      channels=this.parts.map((part,i)=>{
        const node=i?c.createBufferSource():src;
        if(i)node.buffer=part;
        node.playbackRate.value=this.rate;
        node.loopStart=src.loopStart;node.loopEnd=src.loopEnd;node.loop=src.loop;
        const bus=c.createGain();node.connect(bus);
        return {node,bus,...routePart(c,bus,input,this,i)};
      });
      if(this.estimated){
        // Subtract dry predictions before the fourth channel's effects.
        const subtract=c.createGain();subtract.gain.value=-1;
        for(const ch of channels.slice(0,3))ch.node.connect(subtract);
        subtract.connect(channels[3].bus);
      }
    }
    const levelGain=c.createGain();levelGain.gain.value=0;
    let pitch;
    if(this.locked){
      if(this.nativeLock){
        pitch=new AudioWorkletNode(c,'flow-lock',{outputChannelCount:[2],parameterData:{speed:this.rate}});
      }else{
        const shift=new Shifter(c.sampleRate);
        pitch=c.createScriptProcessor(1024,2,2);
        pitch.onaudioprocess=e=>shift.render([0,1].map(i=>e.inputBuffer.getChannelData(i)),[0,1].map(i=>e.outputBuffer.getChannelData(i)),this.rate);
      }
      chain(input,pitch,gate,levelGain,this.bands[0]);
    }else chain(input,gate,levelGain,this.bands[0]);
    const voice=this.voice={src,gate,pitch,channels,levelGain};
    this.since=c.currentTime;
    this.balance(true);
    gate.gain.setValueAtTime(0,this.since);
    gate.gain.linearRampToValueAtTime(1,this.since+.003);
    src.onended=()=>{
      channels?.forEach(x=>{x.node.disconnect();x.bus.disconnect();x.gain.disconnect();x.verb?.disconnect();x.delay.disconnect()});
      voice.control?.src.stop();levelGain.disconnect();
      input.disconnect();pitch?.disconnect();gate.disconnect();
      if(this.voice?.src===src){this.voice=null;this.anchor=0;this.link=false;}
    };
    if(channels)channels.forEach(x=>x.node.start(this.since,this.anchor));else src.start(this.since,this.anchor);
  }
  speed(rate){
    const t=this.now;
    this.anchor=this.position(t);this.since=t;
    this.rate=clamp(rate,.5,2);
    this.voice?.control?.src.playbackRate.setValueAtTime(this.rate/4410,t);
    this.voice?.pitch?.parameters?.get("speed").setValueAtTime(this.rate,t);
    if(this.voice?.channels)this.voice.channels.forEach(x=>x.node.playbackRate.setValueAtTime(this.rate,t));
    else if(this.voice)this.voice.src.playbackRate.setValueAtTime(this.rate,t);
    this.update();
  }
  beatAt(p,force=false){
    return this.period&&(this.quant||force)?clamp(this.offset+Math.round((p-this.offset)/this.period)*this.period,0,this.duration):p;
  }
  aligned(p) {
    const ref=this.partner;
    if (!ref.playing||!this.period||!ref.period)return p;
    const now=ref.position();
    const phase=mod((now-localOffset(ref,now))/ref.period,1);
    const origin=localOffset(this,p),rel=(p-origin)/this.period;
    const q=origin+(Math.round(rel-phase)+phase)*this.period;
    if(this.loop)return this.loop.start+mod(q-this.loop.start,this.loop.end-this.loop.start);
    return clamp(q<0?q+this.period:q,0,this.duration);
  }
  follow(){
    const target=correction(this,this.now);
    if(target==null||Math.abs(this.rate-target)<.00015)return false;
    this.speed(target);
    return true;
  }
  sync(){
    if(!this.bpm||!this.partner.bpm)return false;
    const rate=this.partner.bpm*this.partner.rate/this.bpm;
    if(rate<.5||rate>2)return false;
    this.partner.link=false;this.link=true;
    this.speed(rate);
    if(this.playing&&this.partner.playing)this.go(this.aligned(this.position()));
    return true;
  }
  toggleLoop(n,resize=false){
    if(!this.period||!this.buffer)return false;
    const length=n*this.period,p=this.position();
    if(this.loop&&!resize){this.loop=null;this.go(p);return true;}
    if(length>this.duration)return false;
    const a=clamp(this.loop?.start??this.beatAt(p),0,this.duration-length);
    this.loop={start:a,end:a+length};
    this.beats=n;
    this.go(p<a||p>=a+length?a:p);
    return true;
  }
}

// Stereo early reflections and a diffuse field with shorter treble decay.
// Explicit unit energy keeps the return consistent across sample rates.
export function hallImpulse(c){
  const hz=c.sampleRate,ir=c.createBuffer(2,Math.ceil(hz*3.6),hz);
  let seed=87331;
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1);
  for(let k=0;k<2;k++){
    const a=ir.getChannelData(k);
    let lo=0,mid=0,power=0;
    const l=1-Math.exp(-2*Math.PI*850/hz),m=1-Math.exp(-2*Math.PI*4800/hz);
    for(let i=Math.ceil(hz*.037);i<a.length;i++){
      const t=i/hz-.037,x=noise();
      lo+=l*(x-lo);mid+=m*(x-mid);
      const field=lo*Math.exp(-2*t)+(mid-lo)*Math.exp(-2.6*t)+(x-mid)*Math.exp(-4.8*t);
      a[i]=field*(1-Math.exp(-60*t));power+=a[i]*a[i];
    }
    const scale=.94/Math.sqrt(power);
    for(let i=0;i<a.length;i++)a[i]*=scale;
    for(const [j,ms] of [23,31,38,47,56,69,83,98,116].entries()){
      const offset=(j%2?1:-1)*k*(2+j*.37);
      a[Math.round((ms+offset)*hz/1000)]+=(j%3===1?-1:1)*.19*Math.pow(.83,j);
    }
  }
  return ir;
}
