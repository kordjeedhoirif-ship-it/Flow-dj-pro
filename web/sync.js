// Look for a consistent lead/lag of local attacks. Never chase a single hit.
export function gridDrift(onsets,period,offset){
  if(!period||!onsets?.length)return null;
  const n=Math.ceil((onsets.length/125-offset)/period);
  if(n<=0)return null;
  const times=new Float64Array(n),strength=new Float64Array(n);
  const radius=Math.min(.09,.18*period);
  for(let i=0;i<n;i++){
    const t=offset+i*period;
    for(let j=Math.max(0,Math.floor(125*(t-radius)));j<Math.min(onsets.length,125*(t+radius));j++){
      const delta=(j+.5)/125-t;
      const weight=onsets[j]*(1-.45*(delta/radius)**2);
      if(weight>strength[i]){strength[i]=weight;times[i]=delta}
    }
  }
  const drift=new Float32Array(n);
  for(let i=0;i<n;i++){
    const hits=[];
    for(let j=Math.max(0,i-3);j<=Math.min(i+3,n-1);j++)if(strength[j]>.002)hits.push(times[j]);
    if(hits.length<4)continue;
    hits.sort((a,b)=>a-b);
    const median=hits[hits.length>>1];
    if(hits.filter(v=>Math.abs(v-median)<.022).length>=4)drift[i]=median;
  }
  return drift;
}
export function localOffset(deck,time){
  const map=deck.drift;
  if(!map?.length)return deck.offset;
  const x=Math.min(map.length-1,Math.max(0,(time-deck.offset)/deck.period));
  const k=Math.floor(x);
  return deck.offset+map[k]+(x-k)*((map[k+1]??map[k])-map[k]);
}
export function phaseError(d,t){
  const a=d.partner,p=d.position(t),q=a.position(t);
  const diff=(q-localOffset(a,q))/a.period-(p-localOffset(d,p))/d.period;
  return diff-Math.round(diff);
}
export function correction(d,t){
  const a=d.partner;
  if(!d.link||!a.period||!d.period)return null;
  const base=a.rate*d.period/a.period;
  if(!a.playing||!d.playing||a.loop&&a.beats<1||d.loop&&d.beats<1)return base;
  const beats=phaseError(d,t);
  const seconds=beats*d.period/base;
  if(Math.abs(seconds)<.006)return base;
  return base*(1+Math.min(.025,Math.max(-.025,seconds*.95)));
}
