import {colors as sectionColors} from './structure.js';
// Both the overview and the stacked view use the actual sample peaks.
export const pads=['#49caff','#b399ff','#ff7b99','#ffc65a','#68ebbd','#ff985b','#89a3ff','#d7ec6a'];
export const timecode=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');
export const span=(canvas,zoom)=>Math.min(14,Math.max(4,canvas.clientWidth/126))/zoom;
const styles=[
  ['#18569c','#218ce0','#22bdff','#91eaff','#e9fdff'],
  ['#a5312a','#e44a2e','#ff7948','#ffb46f','#fff2bc']
];
export function resize(c) {
  const scale=Math.min(2,window.devicePixelRatio||1);
  c.width=Math.floor(c.clientWidth*scale); c.height=Math.floor(c.clientHeight*scale);
  c.getContext('2d').setTransform(scale,0,0,scale,0,0);
}
// Bass is coral, mids turquoise, highs violet. Quantized ratios keep the
// number of canvas styles bounded without drawing an artificial spectrum.
const palette=Array.from({length:256},(_,j)=>{
  const bass=(j>>4)/15,high=(j&15)/15,mid=Math.max(0,1-bass-high);
  const a=255*bass+18*mid+144*high,b=82*bass+232*mid+85*high,c=78*bass+192*mid+255*high;
  const scale=245/Math.max(a,b,c,1);
  return 'rgb('+[a,b,c].map(v=>Math.round(v*scale)).join(',')+')';
});
export function bandColor(middle,lo,hi){
  // Compress relative gain disparities between sources, then emphasize the
  // dominant band. Keep the top of the spectrum visible on bass-heavy mixes.
  const bass=lo*lo,high=hi*hi*22,mid=middle*middle*3.4;
  const sum=bass+high+mid+1e-12;
  return palette[16*Math.round(15*bass/sum)+Math.round(15*high/sum)];
}
export function paint(canvas,d,p,zoom,grid,overview=false,rgb=false) {
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const g=canvas.getContext('2d'),colors=styles[d.i];
  g.clearRect(0,0,w,h);
  const mid=Math.round(h*.5),dur=d.duration,range=overview?dur:span(canvas,zoom)*d.rate;
  const start=overview?0:p-range/2,px=w/range,X=t=>(t-start)*px;
  g.fillStyle=colors[0]+'44';g.fillRect(0,mid,w,1);
  if(!dur)return;
  if(!overview){
    g.fillStyle=colors[0]+'12';g.fillRect(X(0),0,dur*px,h);
    if(grid&&d.period){
      const step=d.period;
      g.font='10px monospace';
      for(let j=Math.ceil((start-d.offset)/step);j*step+d.offset<start+range;j++){
        const t=d.offset+j*step;
        if(t<0||t>dur)continue;
        const x=Math.round(X(t));
        g.fillStyle=(j-(d.firstBeat||0))%4?'#b7caff25':'#eef4ff64';g.fillRect(x,0,1,h);
        const relative=j-(d.firstBeat||0);
        if(relative%d.phrase===0){
          g.fillStyle=colors[3];g.fillRect(x,0,2,h);
          g.fillText('P'+(relative/d.phrase+1),x+4,11);
        }else if(!(relative%4)){
          g.fillStyle='#babfcc';g.fillText(String(relative/4+1),x+4,11);
          g.fillRect(x,0,2,7);
        }
      }
    }
  }
  if(d.loop){
    const l=X(d.loop.start),r=X(d.loop.end);
    g.fillStyle='#d3fa572b';g.fillRect(l,0,r-l,h);
    g.fillStyle='#c9fd60';g.fillRect(l,0,2,h);g.fillRect(r,0,2,h);
  }
  if(d.wave){
    const {peaks,low,middle,high}=d.wave,scale=peaks.length/dur,dx=canvas.width>=2*w&&w<=720?.5:1;
    const stride=dx*scale/px;
    // The compressed view only changes on track, width or palette changes.
    // Avoid re-scanning the full title on every playback frame.
    const cache=overview?d.wave.summary:null;
    const match=cache&&cache.w===w&&cache.dx===dx&&cache.rgb===rgb;
    const summary=overview&&!match?{w,dx,rgb,bars:[]}:cache;
    for(let x=0;x<w;x+=dx){
      if(match){
        const [v,color]=summary.bars[Math.round(x/dx)];
        const top=Math.max(0,Math.min(.99,v*1.12))*(mid-1);
        g.fillStyle=rgb?color:x<p*px?colors[3]:colors[1];
        g.fillRect(x,mid-top,dx,2*top);continue;
      }
      const t=start+x/px;
      if(t<0||t>=dur)continue;
      const a=Math.floor(t*scale),b=Math.min(peaks.length,Math.max(a+1,Math.ceil((t+dx/px)*scale)));
      let v=0,lo=0,hi=0,md=0;
      for(let j=a;j<b;j++){
        v=Math.max(v,peaks[j]);lo=Math.max(lo,low[j]);hi=Math.max(hi,high[j]);md=Math.max(md,middle[j]);
      }
      if(stride<1){
        const k=Math.min(a+1,peaks.length-1),f=t*scale-a;
        v=peaks[a]+f*(peaks[k]-peaks[a]);
        lo=low[a]+f*(low[k]-low[a]);
        md=middle[a]+f*(middle[k]-middle[a]);
        hi=high[a]+f*(high[k]-high[a]);
      }
      const top=Math.max(0,Math.min(.99,v*1.12))*(mid-1);
      const xx=x,width=dx;
      const color=rgb?bandColor(md,lo,hi):null;
      if(overview)summary.bars.push([v,color]);
      if(rgb){
        g.fillStyle=color;g.fillRect(xx,mid-top,width,2*top);
        if(!overview){
          const core=Math.min(top,hi*h*.65+top*.24);
          g.fillStyle='#fffeff50';g.fillRect(xx,mid-core,width,core*2);
          if(v-peaks[Math.max(0,a-1)]>.18){
            g.fillStyle='#ffffffcf';g.fillRect(xx,mid-top,width,2*top);
          }
        }
      }else if(overview){
        g.fillStyle=x<p*px?colors[3]:colors[1];
        g.fillRect(xx,mid-top,width,top*2);
      }else{
        const bass=Math.min(top,lo*h*.55),shine=Math.min(top,hi*h*1.45);
        g.fillStyle=colors[1];g.fillRect(xx,mid-top,width,2*top);
        g.fillStyle=colors[2];g.fillRect(xx,mid-top*.77,width,1.54*top);
        g.fillStyle=colors[0];g.fillRect(xx,mid-bass,width,2*bass);
        g.fillStyle=colors[3];g.fillRect(xx,mid-shine,width,2*shine);
        const attack=Math.max(hi,v-peaks[Math.max(0,a-1)]);
        if(attack>.14){
          const tip=Math.min(top,1+attack*9);
          g.fillStyle=colors[4];g.fillRect(xx,mid-top,width,tip);g.fillRect(xx,mid+top-tip,width,tip);
        }
      }
    }
    if(overview&&!match)d.wave.summary=summary;
  }
  if(!overview){
    g.fillStyle='#03071342';g.fillRect(0,0,w/2,h);
    if(grid&&d.period){
      for(let j=Math.ceil((start-d.offset)/d.period);j*d.period+d.offset<start+range;j++){
        const t=d.offset+j*d.period;
        if(t<0||t>dur)continue;
        const x=Math.round(X(t)),major=(j-(d.firstBeat||0))%4===0;
        g.fillStyle=major?'#ffffff':'#ffffff98';
        g.fillRect(x,h-(major?9:5),major?2:1,major?9:5);
      }
    }
  }
  g.font='bold 10px sans-serif';
  let last=-100;
  for(const mark of d.markers||[]){
    const x=Math.round(X(mark.time));
    if(x<0||x>w)continue;
    g.fillStyle=sectionColors[mark.name];g.fillRect(x,0,2,h);
    if(overview)g.fillRect(x,0,5,4);
    else if(x>last+3){
      const size=g.measureText(mark.name).width+8;
      g.fillRect(x,h-14,size,14);g.fillStyle='#0a1018';g.fillText(mark.name,x+4,h-3);last=x+size;
    }
  }
  d.cues.forEach((v,j)=>{
    if(v==null)return;
    const x=Math.round(X(v));
    g.fillStyle=pads[j];g.fillRect(x,0,1.5,h);
    if(!overview){
      g.fillRect(x,0,14,13);g.fillStyle='#10131b';g.font='bold 10px sans-serif';g.fillText(String(j+1),x+4,10);
    }else g.fillRect(x,0,4,4);
  });
  if(overview){
    if(rgb){g.fillStyle='#05091480';g.fillRect(0,0,X(p),h)}
    g.fillStyle='#fff';g.fillRect(X(p),0,2,h);
    if(d.cue){g.fillStyle='#ffd16a';g.fillRect(X(d.cue),0,2,h)}
  }
}
