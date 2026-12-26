import {allKeys} from './key.js';
export function readKey(value){
  const code=value.trim().toUpperCase();
  const camel=allKeys.find(k=>k.code===code);
  if(camel)return camel;
  const m=/^([A-G])([#♯b♭]?)(m|min|minor|maj|major)?$/i.exec(value.trim().replace(/ /g,''));
  if(!m)return null;
  const root=({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1].toUpperCase()]+12+
    (m[2]?/[#♯]/.test(m[2])?1:-1:0))%12;
  return allKeys.find(k=>k.root===root&&k.minor===Number(m[3]==='m'||/^min/i.test(m[3])));
}
export function readTags(bytes){
  const a=new Uint8Array(bytes),v=a[3],out={};
  if(a.length<10||a[0]!==73||a[1]!==68||a[2]!==51||![3,4].includes(v)||a[5]&128)return out;
  const size=(at,sync)=>a.subarray(at,at+4).reduce((s,n)=>s*(sync?128:256)+n,0);
  const end=Math.min(a.length,10+size(6,true),16777216);
  let p=10;
  if(a[5]&64)p+=size(p,v===4)+(v===3?4:0);
  while(p+10<=end){
    const type=String.fromCharCode(...a.subarray(p,p+4)),n=size(p+4,v===4),flags=a[p+9];
    p+=10;
    if(!n||p+n>end)break;
    if((type==='TBPM'||type==='TKEY')&&n<=128&&!flags){
      const enc=['latin1',a[p+1]===254?'utf-16be':'utf-16le','utf-16be','utf-8'][a[p]];
      if(enc){
        const val=new TextDecoder(enc).decode(a.subarray(p+1,p+n)).split('\0')[0].trim();
        if(type==='TKEY')out.key=readKey(val);
        else if(+val>=35&&+val<=300)out.bpm=+val;
      }
    }
    p+=n;
  }
  return out;
}
// Fold local attacks onto a tagged or estimated pulse to find its phase.
export function phase(flux,bpm){
  const bins=new Float64Array(64);
  for(let i=0;i<flux.length;i++)bins[Math.round((i+.5)*bpm*64/7500)%64]+=flux[i];
  const scores=bins.map((v,i)=>3*v+2*(bins[(i+1)%64]+bins[(i+63)%64])+bins[(i+2)%64]+bins[(i+62)%64]);
  return scores.indexOf(Math.max(...scores))*60/(64*bpm);
}
export function periodicTempo(flux){
  if(flux.length<1500)return 0;
  const mean=flux.reduce((s,x)=>s+x,0)/flux.length;
  const ac=new Float64Array(960);
  for(let k=36;k<ac.length;k++){
    let aa=0,bb=0,ab=0;
    for(let i=k;i<flux.length;i+=1){
      const a=flux[i]-mean,b=flux[i-k]-mean;ab+=a*b;aa+=a*a;bb+=b*b;
    }
    ac[k]=ab/Math.sqrt(aa*bb||1);
  }
  let best=0,bpm=0;
  for(let j=6800;j<=15500;j++){
    const t=750000/j;
    const at=n=>{const x=n*t,i=Math.floor(x);return ac[i]+(x-i)*(ac[i+1]-ac[i])};
    const score=.2*at(1)+.2*at(2)+.3*at(4)+.3*at(8);
    if(score>best){best=score;bpm=j/100}
  }
  return best>.20?bpm:0;
}
