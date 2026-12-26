export function slipPosition(d,p,t){
  const next=p+Math.max(0,d.now-t)*d.rate;
  return next>=d.duration?0:next;
}
export function startRoll(d,n){
  if(!d.playing||!d.period||d.loop||d.roll)return false;
  const state={p:d.position(),t:d.now,beats:d.beats};
  if(!d.toggleLoop(n))return false;
  d.roll=state;return true;
}
export function releaseRoll(d){
  const s=d.roll;if(!s)return;
  d.roll=null;d.loop=null;d.beats=s.beats;
  if(d.playing){
    const p=slipPosition(d,s.p,s.t);
    d.go(p,p>0);
  }
}
export function exitFX(d,type){
  if(!d.playing||!d.period)return false;
  const c=d.mix.ctx,t=c.currentTime,beat=d.period/d.rate,p=d.position();
  if(type==='echoOut'){
    if(d.exitEcho)return false;
    const interval=Math.min(1.9,beat), cut=t+interval;
    const send=c.createGain(),tap=c.createDelay(2),echo=c.createGain(),feedback=c.createGain();
    const hp=c.createBiquadFilter(),lp=c.createBiquadFilter();
    hp.type='highpass';hp.frequency.value=180;
    lp.type='lowpass';lp.frequency.value=4800;
    tap.delayTime.value=interval;feedback.gain.value=.64;
    send.gain.value=1;echo.gain.value=.9;
    d.lp.connect(send);send.connect(tap);tap.connect(hp);hp.connect(lp);
    lp.connect(feedback);feedback.connect(tap);lp.connect(echo);echo.connect(d.fader);
    const dry=d.dry.gain;
    dry.cancelScheduledValues(t);dry.setValueAtTime(dry.value,t);
    dry.linearRampToValueAtTime(0,cut);
    send.gain.setValueAtTime(1,t);send.gain.linearRampToValueAtTime(0,cut);
    const voice=d.voice,end=c.createConstantSource(),tail=c.createConstantSource();
    const state={cancel(){
      if(d.exitEcho!==state)return;
      d.exitEcho=null;
      end.onended=tail.onended=null;
      try{end.stop();tail.stop()}catch{}
      d.lp.disconnect(send);
      for(const n of [send,tap,hp,lp,feedback,echo,end,tail])n.disconnect();
      d.update();
    }};
    d.exitEcho=state;
    end.onended=()=>{if(d.exitEcho===state&&d.voice===voice)d.stop()};
    echo.gain.setValueAtTime(.9,t);
    echo.gain.setValueAtTime(.9,cut+interval*5);
    echo.gain.linearRampToValueAtTime(0,cut+interval*9);
    tail.onended=()=>state.cancel();
    end.start(t);end.stop(cut);tail.start(t);tail.stop(cut+interval*9+.02);
    return true;
  }
  const reverse=type==='spin',seconds=Math.min(2,beat*2);
  const hz=d.buffer.sampleRate,n=Math.min(Math.floor((reverse?p:d.duration-p)*hz),Math.ceil(seconds*hz*2.1));
  if(n<100)return false;
  const b=c.createBuffer(2,n,hz),first=Math.floor(hz*p);
  for(let k=0;k<2;k++){
    const dst=b.getChannelData(k);
    (d.parts||[d.buffer]).forEach((part,i)=>{
      const x=part.getChannelData(Math.min(part.numberOfChannels-1,k)),v=d.parts?d.partGain(i):1;
      for(let j=0;j<n;j++)dst[j]+=v*x[reverse?first-1-j:first+j];
    });
  }
  d.stop();
  const src=c.createBufferSource(),gate=c.createGain();
  src.buffer=b;src.connect(gate);gate.connect(d.bands[0]);
  const start=c.currentTime;
  src.playbackRate.setValueAtTime(reverse?3.5:d.rate,start);
  src.playbackRate.linearRampToValueAtTime(.01,start+seconds);
  gate.gain.setValueAtTime(.9,start);gate.gain.linearRampToValueAtTime(0,start+seconds);
  src.onended=()=>{src.disconnect();gate.disconnect()};
  src.start(start);src.stop(start+seconds);
  return true;
}
