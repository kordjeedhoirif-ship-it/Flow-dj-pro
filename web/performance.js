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
    const tap=c.createDelay(2),echo=c.createGain(),feedback=c.createGain();
    tap.delayTime.value=beat/2;feedback.gain.value=.52;
    d.lp.connect(tap);tap.connect(feedback);feedback.connect(tap);
    tap.connect(echo);echo.connect(d.fader);
    echo.gain.setValueAtTime(0,t);echo.gain.setTargetAtTime(.8,t+beat/2,.006);
    echo.gain.setTargetAtTime(0,t+beat*3,.08);
    const voice=d.voice;
    const end=c.createConstantSource();end.start();end.stop(t+beat/2);
    end.onended=()=>{
      if(d.voice===voice)d.stop();
      d.lp.disconnect(tap);
      const tail=c.createConstantSource();tail.start();tail.stop(c.currentTime+beat*4);
      tail.onended=()=>{tap.disconnect();feedback.disconnect();echo.disconnect()};
    };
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
