export const colors={Intro:'#64d6ff',Refrain:'#ffa4da',Break:'#ffe080',Drop:'#87f5ae'};
export function sections(w,bpm,offset=0){
  if(!w?.peaks?.length)return [];
  const first=w.peaks.findIndex(v=>v>.025);
  if(first<0)return [];
  const start=first/125,marks=[{time:start,name:'Intro'}];
  if(!bpm)return marks;
  const step=480/bpm,origin=offset+Math.max(0,Math.round((start-offset)*bpm/60))*60/bpm;
  const blocks=[];
  for(let t=origin;t+step*.8<w.peaks.length/125;t+=step){
    const from=Math.round(t*125),to=Math.min(w.peaks.length,Math.round((t+step)*125));
    function mean(a){let s=0;for(let i=from;i<to;i++)s+=a[i];return s/(to-from)}
    blocks.push({time:t,energy:mean(w.low)+mean(w.onsets)*1.6,mid:mean(w.middle),level:mean(w.peaks)});
  }
  const add=(i,name)=>marks.push({time:blocks[i].time,name});
  let valley=-1;
  for(let i=1;i<blocks.length;i++){
    const a=blocks[i-1].energy,b=blocks[i].energy;
    if(i+1<blocks.length&&valley<0&&a>.03&&b<a*.69){
      add(i,'Break');valley=i;
    }else if(valley>=0){
      if(b<blocks[valley].energy)valley=i;
      if(b>blocks[valley].energy*1.7&&b>a*1.19&&b>.06){add(i,'Drop');valley=-1}
    }else if(b>1.8*a&&b>.1)add(i,'Drop');
  }
  // Match changes in normalized spectral envelopes over 16 beats.
  const sig=w.signatures;
  if(sig?.length&&blocks.length>=8){
    const len=Math.max(8,Math.round(2*step/.256));
    const vectors=blocks.slice(0,-1).map(({time})=>{
      const a=sig.slice(Math.round(time/.256),Math.round(time/.256)+len);
      if(a.length<len)return null;
      const avg=new Float64Array(24);
      for(const row of a)for(let k=0;k<24;k++)avg[k]+=row[k]/len;
      const v=new Float32Array(len*24);
      let norm=0;
      for(let j=0;j<v.length;j++){v[j]=a[Math.floor(j/24)][j%24]-avg[j%24];norm+=v[j]**2}
      if(norm<.02)return null;
      const z=v.map(x=>x/Math.sqrt(norm));z.avg=avg;return z;
    });
    const limit=Math.max(...blocks.map(b=>b.mid))*.63;
    let best=.34,pair;
    for(let i=1;i<vectors.length;i++){
      const a=vectors[i];if(!a||blocks[i].mid<limit)continue;
      for(let j=i+5;j<Math.min(i+100,vectors.length);j++){
        const b=vectors[j];if(!b||blocks[j].mid<limit||blocks[j+1].mid<limit)continue;
        let dot=0;
        for(let k=0;k<a.length;k++)dot+=a[k]*b[k];
        const rise=n=>Math.min(.15,Math.max(0,blocks[n].mid/Math.max(.001,blocks[n-1].mid)-1));
        let dist=0;for(let k=0;k<24;k++)dist+=(a.avg[k]-b.avg[k])**2;
        const score=dot-.65*Math.sqrt(dist)+(.09*(i%2===0)+.09*(j%2===0))+.45*(rise(i)+rise(j));
        if(dot>.25&&score>best){best=score;pair=[i,j]}
      }
    }
    if(pair)for(const index of pair){
      let i=index;
      while(i>1&&i>index-3&&Math.abs(blocks[i-1].mid-blocks[i].mid)<.012)i--;
      add(i,'Refrain');
    }
  }
  return marks.sort((a,b)=>a.time-b.time);
}
