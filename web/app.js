import {makePack,inspectPack,readMix} from './portable.js';
import {compact} from './storage.js';
import {blend,matchMix} from './quality.js';
import {sections,colors} from './structure.js';
import {slipPosition,startRoll,releaseRoll,exitFX} from './performance.js';
import {crate,pinch} from './crate.js';
import {connect,demucs} from './demucs.js';
import {bank,pack,packBalanced,unpack,drawPart,cue,stopCue} from './studio.js';
import {readTags,phase} from './tags.js';
import {stemWav} from './export.js';
import { Mixer, clamp } from './engine.js';
import { analyze } from './analyze.js';
import { timecode, span, resize, paint, pads } from './display.js';

import {allKeys,compatible,transposed} from './key.js';
import {gridDrift,phaseError} from './sync.js';
import {capture,fire,halt} from './sampler.js';
import {midiLearn} from './midi.js';

function preference(key,fallback){
  try{return JSON.parse(localStorage.getItem('flow4:'+key))??fallback}catch{return fallback}
}
function persist(key,value){
  try{localStorage.setItem('flow4:'+key,JSON.stringify(value))}catch{}
}
let rgb=preference('rgb',true),smart=preference('smart',false),live=preference('live',false);
const $=(s,node=document)=>node.querySelector(s);
const $$=(s,node=document)=>Array.from(node.querySelectorAll(s));
const mix=new Mixer(), decks=mix.decks;
const modal=$('#modal'),body=$('#body'),toast=$('#toast');
const letters='AB', mobile=matchMedia('(max-width:629px), (max-width:760px) and (min-height:521px)');
const loops=[.25,.5,1,2,4,8,16,32];
const demos=[
  {id:'azul',title:'Mirage Azul',artist:'Flow · Afro House',bpm:120,offset:0},
  {id:'sol',title:'Soleil Rouge',artist:'Flow · Melodic House',bpm:124,offset:0}
];
const library=[...demos];
mix.stemMatch=preference('stemMatch',true);
mix.normalize=preference('normalize59',true);
mix.compression=preference('compression59',.75);
mix.curve=preference('curve','power');
const restored=crate('getAll').then(items=>{
  for(const item of items)if(!library.some(t=>t.id===item.id))library.push(item);
}).catch(()=>{});
async function remember(item){
  if(item.removed)return false;
  try{await crate('put',item);item.kept=true;return true}
  catch{notify('Espace insuffisant ou stockage indisponible.');return false}
}
const session=[];
let timer,zoom=1,grid=true,remaining=false,rec,recStart,dirty=true;
const icon=k=>'<svg class="icon" aria-hidden="true"><use href="#i-'+k+'"/></svg>';
function notify(msg) {
  clearTimeout(timer);
  toast.hidden=false;toast.textContent=msg;
  toast.classList.toggle('in',modal.open);
  (modal.open?modal:document.body).append(toast);
  timer=setTimeout(()=>toast.hidden=true,2600);
}
function panel(title,html,d){
  toast.hidden=true;
  $('h2',modal).textContent=title;
  body.innerHTML=html;body.className=d?.letter||'';
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
}
modal.onclick=e=>{
  if(e.target!==modal)return;
  const r=modal.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close();
};
modal.onclose=()=>{if(modal.open)return;toast.hidden=true;document.body.append(toast);body.replaceChildren()};
const uiFor=el=>decks[letters.indexOf(el.closest('[data-for]')?.dataset.for)];
const toggle=(el,on)=>{el.classList.toggle('on',on);el.setAttribute('aria-pressed',String(on))};
function save(d){
  if(!d.item)return;
  try{localStorage.setItem('flow3:'+d.item.id,JSON.stringify({firstBeat:d.firstBeat,phrase:d.phrase,cues:d.cues,cue:d.cue,bpm:d.bpm,offset:d.offset}))}catch{}
}
function restore(item){
  try{return JSON.parse(localStorage.getItem('flow3:'+item.id))}catch{return null}
}
const playingKey=d=>transposed(d.item?.key,d.rate,d.locked);
function updateKey(d){
  const key=playingKey(d),badge=$('.keyBadge',d.head);
  const label=key?key.code+' · '+key.name+(key.cents?' · '+(key.cents>0?'+':'')+key.cents+' cents':''):'Tonalité incertaine · régler';
  badge.textContent=key?.code||(d.analyzing?'…':'?');
  badge.title=label;badge.setAttribute('aria-label',label);
  badge.classList.toggle('match',compatible(key,playingKey(d.partner)));
}
function updateDrift(d){
  if(d.wave)d.markers=preference("sections:"+d.item.id,null)||sections(d.wave,d.bpm,d.offset);
  d.drift=gridDrift(d.wave?.onsets,d.period,d.offset);
}
function refresh(d){
  const {root,head}=d;
  $('.modes [data-action=sampler]',root).classList.toggle('activeSample',d.samples.some(x=>x?.voice));
  $('#samplePanic').hidden=!decks.some(x=>x.samples?.some(s=>s?.voice));
  updateKey(d);
  $('.wave.'+d.letter+' .waveTitle').textContent=d.item?.title||'Choisir un titre';
  $('.name strong',head).textContent=d.item?.title||'Charger un titre';
  $('.artist',head).textContent=d.loading?'Décodage…':d.analyzing?'Analyse…':d.item?.artist||'Fichier local';
  $('.bpm strong',head).textContent=d.bpm?(d.rate*d.bpm).toFixed(1):'—';
  const pct=(d.rate-1)*100;
  for(const el of $$('.percent span,[data-action=pitchEdit]',root)) el.textContent=(pct>=0?'+':'')+pct.toFixed(1)+'%';
  const speed=$('[data-control=tempo]',root);
  speed.min=Math.min(-.16,d.rate-1);speed.max=Math.max(.16,d.rate-1);
  speed.value=d.rate-1;
  toggle($('.sync',root),d.link);
  toggle($('[data-action=quant]',root),d.quant);
  for(const el of $$('[data-action=loop],[data-action=loopEdit]',root)){
    toggle(el,!!d.loop);$('span',el).textContent=d.beats;
  }
  for(const el of $$('[data-action=effects]',root))toggle(el,d.echo>0||d.reverb>0||!!d.filter);
  for(const el of $$('.modes button',root))el.classList.toggle('selected',el.dataset.action===d.mode);
  $('.modes select',root).value=d.mode;
  $('.bank',root).textContent=d.bank?'5–8':'1–4';
  const direct=d.mode==='fxpads'&&!d.fxAlt;
  const tab=$('[data-action=fxpads]',root);
  tab.textContent=d.mode==='fxpads'?(direct?'FX 1':'FX 2'):'FX';
  tab.title='Retoucher FX pour changer de banque';
  d.padEls.forEach((b,j)=>{
    const i=j;
    if(i>7)return;
    const slot=d.samples[i],sampler=d.mode==='sampler';
    const value=d.cues[i], hot=d.mode==='hot',stem=d.mode==='stems',fxMode=d.mode==='fxpads';
    b.dataset.index=i;
    b.classList.toggle('named',stem||fxMode||sampler);
    b.classList.toggle('sounding',sampler&&!!slot?.voice);
    b.style.setProperty('--amount',fxMode?Math.round((direct?(i===0?d.reverb:0):fxAmount(d,i))*100)+'%':'0%');
    b.classList.toggle('intensity',fxMode&&(direct?i===0:i!==7));
    b.style.setProperty('--pad',stem?pads[i%4]:hot||fxMode||sampler?pads[i]:'var(--c)');
    const on=sampler?!!slot:hot?value!=null:direct?(i===0?d.reverb>0:i<=3?!!d.roll&&d.beats===rolls[i]:i===4?!!d.exitEcho:false):fxMode?fxOn(d,i):stem?!!d.parts&&(i<4?(d.solo<0?d.enabled[i]:d.solo===i):d.solo===i-4):!!d.loop&&d.beats===loops[i];
    b.classList.toggle('set',on);
    const label=sampler?(slot?.label||'+ '+(i+1)):stem?names[i%4]:direct?livePads[i]:fxMode?fx[i]:hot?i+1:loops[i];
    const sub=sampler?(slot?.voice?'LECTURE':slot?.loop?'BOUCLE':slot?'PRÊT':'CAPTURE'):direct?(i===0?(on?Math.round(d.reverb*100)+'%':'OFF'):i<=3?'MAINTENIR':i<7?'SORTIE':''):fxMode&&i<7?(fxOn(d,i)?Math.round(fxAmount(d,i)*100)+'%':'OFF'):stem?(i>=4?'SOLO':!d.parts?'Musique':on?'ON':'OFF'):hot&&value!=null?timecode(value):'';
    const text=label+'|'+sub;
    if(b.dataset.text!==text){
      b.dataset.text=text;
      const title=document.createElement('span');title.textContent=label;
      b.replaceChildren(title);
      if(sub){const desc=document.createElement('small');desc.textContent=sub;b.append(desc)}
    }
    b.title=(hot?'Repère ':stem&&i>=4?'Solo ':'')+label+' · '+d.letter;
    b.setAttribute('aria-label',b.title);
    b.setAttribute('aria-pressed',String(on));
  });
  dirty=true;
}
function itemFrom(file){
  const id=[file.name,file.size,file.lastModified].join('|');
  let it=library.find(t=>t.id===id);
  if(!it){
    const base=file.name.replace(/\.[^.]*$/,''),parts=base.split(' - ');
    it={id,file,title:parts.at(-1),artist:parts.length>1?parts.slice(0,-1).join(' - '):'Fichier local'};
    library.push(it);
  }
  return it;
}
async function cachedAnalysis(item,buffer){
  if(!item.file)return analyze(buffer);
  const key='analysis510:'+item.id;
  const previous=await bank(key,'get').catch(()=>null);
  if(previous?.samples===buffer.length)return previous.wave;
  const wave=await analyze(buffer);
  if(item.kept)await bank(key,'put',{samples:buffer.length,wave}).catch(()=>{});
  return wave;
}
const balancedKey=id=>'balanced:'+id;
const touchApple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const autoHT=()=>!touchApple&&!preference('htRunning',false)&&preference('autoImport512',false);
async function savedParts(item){
  if(item.portable)return inspectPack(item.file);
  const balanced=()=>bank(balancedKey(item.id),'get');
  if(item.balanced){
    const data=await balanced();
    if(data)return data;
  }
  return await savedHT(item.id)||await bank(item.id,'get')||await balanced();
}
async function keepBalanced(item,parts){
  await retain(item);
  await bank(balancedKey(item.id),'put',packBalanced(parts));
  item.balanced=true;
  if(item.file)await remember(item);
}
const htKey=id=>'htdemucs:'+id;
async function savedHT(id){
  const cached=await bank(htKey(id),'get')||await bank(id,'get');
  if(cached?.engine==='HTDemucs Rust'&&cached.estimated&&cached.parts?.length===3)return cached;
  return cached?.engine==='HTDemucs'&&!cached.estimated&&cached.parts?.length===4?cached:null;
}
async function retain(item){
  if(item.file&&!item.kept&&!await remember(item))throw Error('Stockage indisponible');
}
async function clearPartial(id){
  const keys=await bank(null,'getAllKeys');
  for(const key of keys)if(key.startsWith('partial:'+id+':'))await bank(key,'delete');
}
async function keepHT(item,parts,replace=false){
  await retain(item);
  await bank(htKey(item.id),replace?'put':'add',await compact(parts));
  await clearPartial(item.id).catch(()=>{});
  item.ht=true;item.balanced=false;
  if(item.file)await remember(item);
}
async function importGroup(files){
  await restored;
  const items=[...new Set(Array.from(files,itemFrom))];
  const fresh=items.filter(t=>!t.kept&&!t.ht&&!t.portable);
  if(!items.length)return;
  navigator.storage?.persist?.().catch(()=>{});
  for(const item of items)if(!item.kept&&!await remember(item))return;
  const deck=decks.find(d=>d.buffer&&!d.loading);
  if(deck&&fresh.length&&autoHT()&&!decks.some(d=>d.playing||d.worker)){
    stemPanel(deck,fresh);
  }else{
    if(modal.open)showLibrary();
    notify('Titres conservés · touche un titre pour écouter.');
  }
}
async function restoreHT(d,item,buf,job){
  const data=await savedParts(item);
  if(!data)return false;
  if(item.portable)notify('Chargement des pistes HTDemucs…');
  const parts=await unpack(data,buf);
  if(d.job!==job||d.buffer!==buf)return true;
  if(data.engine==='HTDemucs')matchMix(parts,buf);
  d.parts=parts;d.estimated=!!data.estimated;d.root.dataset.separator=data.engine||'Local';
  if(d.playing)d.go(d.position(),true);
  if(data.engine==='HTDemucs'&&!item.ht){item.ht=true;if(item.kept)await remember(item)}
  refresh(d);notify('4 pistes restaurées');
  return true;
}
async function openStems(d){
  if(!d.buffer||d.restoring||d.worker)return;
  if(d.parts)return;
  const job=d.job;
  if(d.item.portable&&decks.some(x=>x!==d&&(x.restoring||x.worker)))return notify('Attends la fin du chargement sur l’autre platine.');
  d.restoring=true;
  try{
    if(await restoreHT(d,d.item,d.buffer,job))return;
    if(job===d.job)notify('Titre non préparé · Musique → Analyser les stems');
  }catch{if(job===d.job)notify('Restauration impossible. Le mix original reste disponible.')}
  finally{d.restoring=false}
}
async function load(d,item,autoplay=false,importing=false){
  if(d.playing){notify('Mets la platine '+d.letter+' en pause avant de changer de titre.');return}
  if(item.removed||d.loading||d.restoring)return;
  const job=++d.job;
  const audio=autoplay?mix.start().then(()=>true,()=>false):null;
  const firstImport=importing&&!item.kept;
  d.loading=true;
  refresh(d);
  try{
    let bytes,decoded;
    if(item.portable){
      if(d.parts){d.parts=null;delete d.root.dataset.separator}
      decoded=await readMix(await inspectPack(item.file));
      item.tags={};
    }else if(item.file){bytes=await item.file.arrayBuffer();item.tags=readTags(bytes);await restored;if(!item.kept)await remember(item)}
    else{
      const response=await fetch('./media/'+item.id+'.mp3');
      if(!response.ok)throw Error('demo');
      bytes=await response.arrayBuffer();
    }
    if(job!==d.job)return;
    const decoder=new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(2,1,44100);
    decoded??=await decoder.decodeAudioData(bytes);
    if(job!==d.job)return;
    if(d.playing){notify('Chargement annulé pour préserver la lecture.');return}
    const saved=restore(item);
    delete d.root.dataset.separator;d.roll=null;d.markers=[];d.load(decoded);d.firstBeat=saved?.firstBeat||0;d.phrase=saved?.phrase||16;
    d.item=item;d.mode='hot';d.bank=0;d.loading=false;d.analyzing=true;
    d.partner.link=false;
    const art=item.file?'radial-gradient(circle at 30% 25%,var(--c),#1a2636 65%,#0d1016)':'url(media/'+item.id+'.svg)';
    for(const el of [d.root,d.head])el.style.setProperty('--art',art);
    if(!item.file){
      d.bpm=item.bpm;d.offset=item.offset;
      d.cues=[0,8,16,24].map(v=>v*60/d.bpm).concat([null,null,null,null]);
      d.anchor=d.cues[1];
    }
    if(saved){
      if(saved.cues?.length===8)d.cues=saved.cues.map(t=>t==null||!Number.isFinite(t)||t>=d.duration?null:t);
      d.cue=clamp(+saved.cue||0,0,d.duration);
      if(saved.bpm>=35&&saved.bpm<=300){d.bpm=saved.bpm;d.offset=saved.offset||0;}
    }
    d.update();refresh(d);refresh(d.partner);
    if(audio&&await audio&&job===d.job&&!d.playing)d.go(0,true);
    $('#note').textContent=decks.some(x=>x.item?.file)?'Glisse sur un pad FX pour doser l’effet.':'Démo · Charge tes morceaux avec le bouton +';
    try{
      const data=await cachedAnalysis(item,decoded);
      if(job!==d.job)return;
      d.wave=data;d.balance();
      item.detectedKey=item.tags?.key||data.key;
      const custom=preference('key:'+item.id,null);
      item.key=allKeys.find(k=>k.code===custom)||item.detectedKey;
      if(item.tags?.bpm){
        data.bpm=item.tags.bpm;data.offset=phase(data.onsets,data.bpm);
      }
      if(!d.bpm&&data.bpm){
        d.bpm=+data.bpm.toFixed(2);d.offset=data.offset;
        d.update();
      }
      item.detected=d.bpm;if(item.kept)remember(item);d.update();updateDrift(d);refresh(d.partner);
      if(!d.bpm)notify('Tempo incertain sur '+d.letter+' · touche BPM pour le régler.');
    }catch{notify('Analyse indisponible. Tu peux lire le titre et saisir son tempo.')}
    if(job===d.job&&item.file){
      if(!item.kept)notify('Stockage indisponible · titre non conservé.');
      if(item.portable||!firstImport||item.ht||item.balanced||!autoHT())return;
      if(await bank(htKey(item.id),'count').catch(()=>1)||await bank(item.id,'count').catch(()=>1)||job!==d.job)return;
      if(decoded.duration>360)return notify('HTDemucs limité à 6 min · morceau conservé si le stockage le permet.');
      if(modal.open||decks.some(x=>x.playing||x.worker))return notify('HTDemucs en attente · ouvre Stems après la lecture.');
      stemPanel(d,null,true);
    }
  }catch{
    if(job===d.job)notify(item.file?'Fichier illisible. Essaie un MP3 ou un WAV plus court.':'Démo indisponible. Ajoute un morceau avec +.');
  }finally{if(job===d.job){d.loading=d.analyzing=false;refresh(d)}}
}
function setSpeed(d,rate){
  d.link=false;
  d.speed(rate);
  if(d.partner.link){
    const target=d.bpm*d.rate/d.partner.bpm;
    if(target>=.5&&target<=2)d.partner.speed(target);else d.partner.link=false;
  }
  refresh(d);refresh(d.partner);
}
function setBand(d,k,v) {
  const idx=['low','mid','high'].indexOf(k);
  if(idx>=0)d.eq[idx]=v;
  else d[k]=v;
  const field=$('.knob.'+d.letter+' [data-control="'+k+'"]');
  if(field){
    field.value=v;
    field.parentElement.style.setProperty('--angle',135*v/(v<0?-Number(field.min):Number(field.max))+'deg');
  }
  d.update();refresh(d);
}
function param(input){
  const d=uiFor(input),v=+input.value,k=input.dataset.control;
  if(k==='tempo')setSpeed(d,1+v);
  else if(['cross','master'].includes(k)){
    mix[k]=v;mix.apply();
    $$('[data-control='+k+']').forEach(x=>x.value=v);
    $('.master output').textContent=Math.round(100*mix.master)+'%';
  }else if(k==='vol'){
    d.vol=v;d.update();
    $$('[data-for='+d.letter+'] [data-control=vol]').forEach(x=>x.value=v);
  }else setBand(d,k,v);
  const label=input.closest('.sliderRow');
  if(label)$('output',label).textContent=format(k,v);
}
document.addEventListener('input',e=>{if(e.target.dataset.control)param(e.target)});
function drag(el,start,move,finish){
  let active=null;
  el.addEventListener('pointerdown',e=>{
    if(active!==null||e.button!==0)return;
    e.preventDefault();el.setPointerCapture(e.pointerId);
    active=e.pointerId;start(e);
  });
  el.addEventListener('pointermove',e=>{if(e.pointerId===active)move(e)});
  for(const ev of ['pointercancel','lostpointercapture','pointerup'])el.addEventListener(ev,e=>{
    if(e.pointerId!==active)return;
    active=null;finish?.(e);
  });
}
for(const input of $$('.knob input')){
  let from,y,x;
  drag(input,e=>{input.focus({preventScroll:true});from=+input.value;y=e.clientY;x=e.clientX},e=>{
    const v=(y-e.clientY+e.clientX-x)/135;
    input.value=from+v*(input.max-input.min);
    param(input);
    notify(input.getAttribute('aria-label')+'   '+format(input.dataset.control,+input.value));
  });
  input.ondblclick=()=>{input.value=0;param(input)};
}
for(const input of $$('input.vertical,[data-control=cross]')) input.ondblclick=()=>{
  input.value={vol:.86,cross:.5,tempo:0}[input.dataset.control];param(input);
};
function initDeck(d){
  const l=d.letter=letters[d.i];
  const root=d.root=$('.deck.'+l);
  const head=d.head=$('.track.'+l);
  d.padEls=$$('.pads button',root);
  d.over=$('canvas',head);d.waveform=$('.wave.'+l+' canvas');
  d.rotor=$('.rotor',root);d.clock=$('.timer',head);
  d.meter=$('.fader.'+l+' .meter i');d.mobileMeter=$('.channel .meter i',root);
  d.playEl=$('.play',root);
  d.file=$('input',head);
  const map=document.createElement('button');
  map.className='songMap';map.textContent='Plan';map.ariaLabel='Structure du titre '+l;
  map.onclick=()=>structurePanel(d);
  $('.name',head).append(map);
  d.samples=Array(8).fill(null);
  d.job=0;d.mode='hot';d.bank=0;
  d.file.onchange=()=>{
    if(d.file.files[0]){navigator.storage?.persist?.().catch(()=>{});load(d,itemFrom(d.file.files[0]),false,true)}
    d.file.value='';
  };
  for(const el of [head,root,d.waveform]){
    el.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'};
    el.ondrop=e=>{
      e.preventDefault();
      const items=Array.from(e.dataTransfer.files).map(itemFrom);
      if(items.length>1)importGroup(items.map(x=>x.file));else if(items[0])load(d,items[0],false,true);
    };
  }
  $('.modes select',root).onchange=e=>{d.mode=e.target.value;refresh(d)};
  d.padEls.forEach(b=>{
    let clear,long=false,y,initial,active,held=false;
    b.oncontextmenu=e=>e.preventDefault();
    b.onpointerdown=e=>{
      b.setPointerCapture(e.pointerId);long=false;
      active=e.pointerId;y=e.clientY;const i=+b.dataset.index;
      initial=fxAmount(d,d.fxAlt?i:3);
      if(d.mode==='fxpads'&&!d.fxAlt&&rolls[i]){
        long=true;held=startRoll(d,rolls[i]);
        if(!held)notify('Lance la lecture avec BPM, sans boucle active.');
        refresh(d);
      }
      if(d.mode==='sampler')clear=setTimeout(()=>{
        long=true;samplePanel(d,+b.dataset.index);
      },550);
      if(d.mode==='hot')clear=setTimeout(()=>{
        long=true;usePad(d,+b.dataset.index,true);
      },550);
    };
    b.onpointermove=e=>{
      if(e.pointerId!==active||d.mode!=='fxpads'||+b.dataset.index===7||!d.buffer)return;
      if(!d.fxAlt&&+b.dataset.index!==0)return;
      const delta=y-e.clientY;
      if(Math.abs(delta)<5&&!long)return;
      long=true;setFX(d,d.fxAlt?+b.dataset.index:3,clamp(initial+delta/110,0,1));
    };
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{
      if(e.pointerId!==active)return;
      clearTimeout(clear);active=null;
      if(held){held=false;releaseRoll(d);refresh(d)}
    };
    b.onclick=e=>{
      if(!long)usePad(d,+b.dataset.index,e.shiftKey);
      long=false;
    };
  });
  d.disc=$('.disc',root);
  d.disc.onkeydown=e=>{
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();d.go(d.position()+(e.key==='ArrowRight'?.2:-.2));dirty=true;
    }
  };
  pinch(d.waveform,()=>zoom,v=>{zoom=clamp(v,.44,5);dirty=true});
  for(const el of [d.disc,d.over,d.waveform]){
    let pos,angle,x,was,rect,last,heard,slip;
    const radians=e=>Math.atan2(e.clientY-rect.top-rect.height/2,e.clientX-rect.left-rect.width/2);
    function follow(e){
      if(!d.buffer||el.pinching)return;
      if(el===d.disc){
        let diff=radians(e)-angle;angle=radians(e);
        pos+=Math.atan2(Math.sin(diff),Math.cos(diff))*1.8/(2*Math.PI);
      }else if(el===d.over)pos=(e.clientX-rect.left)/rect.width*d.duration;
      else pos-=(e.clientX-x)*d.rate*span(el,zoom)/rect.width;
      x=e.clientX;
      pos=clamp(pos,0,d.duration);
      if(el===d.disc&&e.timeStamp-last>=10){
        d.scratch(heard,pos,(e.timeStamp-last)/1000);
        last=e.timeStamp;heard=pos;
      }
      d.go(pos,false);dirty=true;
    }
    drag(el,e=>{
      rect=el.getBoundingClientRect();angle=radians(e);x=e.clientX;
      was=d.playing;pos=d.position();last=e.timeStamp;heard=pos;
      if(el===d.disc&&d.buffer)mix.start().catch(()=>notify('Audio indisponible'));
      slip=was&&d.slip&&el===d.disc?[pos,d.now]:null;d.stop();follow(e);
    },follow,()=>{if(was){if(slip)pos=slipPosition(d,...slip);d.go(pos,!slip||pos>0)}refresh(d)});
  }
  refresh(d);
}
const names=['Voix','Drums','Basse','Instru'];
const rolls=[0,.25,.5,1];
const livePads=['Reverb','Roll ¼','Roll ½','Roll 1','Echo Out','Backspin','Vinyl Stop','Tout OFF'];
const fx=['Écho ¼','Écho ½','Écho 1','Réverb','Passe-bas','Passe-haut','Dub','Tout OFF'];
function fxOn(d,i){
  return i<3?!!d.echo&&d.echoTime===[.25,.5,1][i]:[d.reverb>0,d.filter<0,d.filter>0,!!d.echo&&d.echoTime===.75&&!!d.reverb&&d.filter<0,false][i-3];
}
function fxAmount(d,i){
  if(!fxOn(d,i))return 0;
  return i<3?d.echo:i===3?d.reverb:i===6?Math.min(1,d.echo/.78):Math.abs(d.filter);
}
function setFX(d,i,value){
  if(i<3){d.echoTime=[.25,.5,1][i];d.echo=value}
  else if(i===3)d.reverb=value;
  else if(i===4||i===5)d.filter=(i===4?-1:1)*value;
  else if(i===6){d.echoTime=.75;d.echo=.78*value;d.reverb=.51*value;d.filter=-.57*value}
  setBand(d,'filter',d.filter);
}
function pressFX(d,i){
  const on=fxOn(d,i);
  if(i===7){d.exitEcho?.cancel();d.vocalHall=false;d.send.fill(0);d.applyParts();d.echo=d.reverb=0;setBand(d,'filter',0);return}
  setFX(d,i,on?0:[.53,.53,.53,.68,.7,.66,.71][i]);
}
function stemPanel(d,initialQueue=null,automatic=false){
  const buf=d.buffer;
  if(!buf)return notify('Charge un morceau.');
  const ready=!!d.parts;
  panel('Stems · '+d.letter,
    (ready?'<p>Source · '+(d.item.portable?'HTDemucs équilibré':d.root.dataset.separator==='HTDemucs Rust'?'HTDemucs Rust · local':d.estimated?(d.root.dataset.separator==='Équilibré'?'Haute qualité équilibrée':'Estimation locale'):d.root.dataset.separator==='HTDemucs'?'HTDemucs':'Pistes séparées')+'</p>':'')+
    '<p>Voix, batterie, basse et autres instruments. Rangée du haut pour activer ou couper, rangée du bas pour écouter en solo.</p>'+
    '<div class="row"><button id="recover" hidden>Restaurer les stems</button><button id="forget" hidden>Oublier la copie</button></div>'+
    (ready?'<div class="row"><button id="storeParts">Sauvegarder sur cet appareil</button></div><h3>Mixage par piste</h3>'+names.map((name,i)=>'<canvas class="stemWave" data-part="'+i+'" aria-label="'+name+'"></canvas><label class="sliderRow"><span>'+name+'</span><input type="range" min="0" max="100" data-level="'+i+'" value="'+Math.round(d.levels[i]*100)+'"><output>'+Math.round(d.levels[i]*100)+'%</output></label><div class="stemKnobs">'+['tone','send'].map((k,j)=>'<label>'+(j?'Écho':'Filtre')+'<input type="range" min="0" max="100" value="'+Math.round(d[k][i]*100)+'" data-stemfx="'+k+'" data-part="'+i+'"></label>').join('')+'</div>').join('')+
    '<div class="row"><button id="resetParts">Réinitialiser</button><button id="resumeParts">Afficher les pads</button><button id="original">Mix original</button></div><h3>Exporter une piste WAV</h3><small>Gain commun aux quatre WAV pour éviter la saturation. Export avant effets.</small><div class="row">'+names.map((n,i)=>'<button data-wav="'+i+'">'+n+'</button>').join('')+'</div>':'')+
    '<section id="safeMode"><h3>Haute qualité équilibrée</h3><button id="rustHT" class="primary">HTDemucs · Sur cet iPhone</button><small id="htHint">Bêta · calcul local en 8 étapes par segment, 6 min maximum. Premier téléchargement ≈ 110 Mo. Garde cette page ouverte. Si Safari se ferme, retouche ce bouton pour reprendre. Usage personnel et recherche.</small><p id="rustStatus" role="log" aria-live="polite"></p><button id="openHT">Importer un fichier .flowht</button><small>Fichier préparé sur ordinateur, mix inclus. Charge un nouveau titre sans lancer le modèle sur le téléphone.</small><button id="balanced">Estimation équilibrée · rapide</button><small>Estimation locale sans HTDemucs. 6 min maximum. Des résidus restent possibles.</small><button id="previousStems" hidden>Charger la séparation précédente</button></section>'+
    '<details id="advanced"><summary>HTDemucs · mémoire élevée</summary>'+
    '<h3>Demucs Mobile · bêta</h3><p>4 pistes stéréo · 6 min maximum. Usage personnel et recherche uniquement. Premier téléchargement depuis npm ≈ 110 Mo avec le moteur. Le morceau reste sur cet appareil. Garde cette page ouverte, ferme la fenêtre pour annuler.</p>'+
    '<label><input id="hq" type="checkbox"> Renforcer le filtrage HTDemucs</label><p>Fondu sur 1 s et isolation stéréo des quatre pistes après la séparation.</p>'+
    '<label><input id="saveAI" type="checkbox"> Sauvegarder automatiquement les nouvelles séparations Demucs</label>'+
    '<button id="batchAI">Préparer plusieurs titres</button><input id="batchFiles" type="file" accept="audio/*" multiple hidden><small>La série sauvegarde chaque titre sur cet appareil sans remplacer les copies existantes. Charge ensuite le titre depuis la bibliothèque. Stockage par minute · AAC ≈ 8 Mo si compatible, sinon PCM 16 bits ≈ 42 Mo.</small>'+
    '<button id="mobileAI" class="primary">Préparer avec Demucs</button><p id="mobileProgress" role="log" aria-live="polite"></p>'+
    '<label><input id="autoMobile" type="checkbox"> HTDemucs au premier import · platines en pause</label><br><label><input id="ecoMobile" type="checkbox"> Économie de batterie · moteur léger</label>'+
    '</details><h3>Demucs · HTDemucs</h3><div id="demucsBox"><p>Sur ordinateur, lance la version locale pour séparer les quatre pistes avec Demucs.</p><a href="https://github.com/kordjeedhoirif-ship-it/Flow-dj-pro#demucs" target="_blank" rel="noopener">Installer sur ordinateur</a></div>'+
    '<button id="neural" class="primary" '+(buf.duration>360?'disabled':'')+'>Séparer avec IA</button><p id="progress" aria-live="polite"></p>'+
    '<h3>Estimation locale</h3><p>Filtrage du centre stéréo, des fréquences et des attaques. Les instruments peuvent se mélanger à la voix. Sans IA, jusqu’à 6 minutes.</p>'+
    '<button id="estimate" '+(buf.duration>360?'disabled':'')+'>Séparation rapide</button>'+
    '<h3>Importer les 4 pistes séparées</h3><p>Même départ et même durée que le titre chargé. Utilise des WAV alignés.</p>'+
    names.map(n=>'<label class="stemFile">'+n+'<input type="file" accept="audio/*"></label>').join('')+
    '<button id="combine">Charger les pistes</button><p role="status"></p>',d);
  const info=$('[role=status]',body);
  const direct=$('#rustHT');
  direct.textContent=touchApple?'HTDemucs · Sur cet appareil':'HTDemucs · Calcul local';
  direct.disabled=buf.duration>360;
  direct.onclick=()=>prepare(null,true);
  const balancedButton=$('#balanced');
  balancedButton.disabled=buf.duration>360;
  $('#neural').classList.remove('primary');
  $('#safeMode').append($('#neural'),$('#progress'));
  $('#neural').textContent='Analyser en mode léger';
  body.prepend($('#safeMode'));$('#safeMode').after(info);
  $('#mobileAI').before(document.createElement('br'));
  $('#mobileAI').classList.remove('primary');
  $('#mobileAI').textContent='HTDemucs · mémoire élevée';
  if(preference('htRunning',false))info.textContent='HTDemucs a été interrompu. Reprends avec le même bouton ou choisis l’estimation rapide.';

  const install=(parts,estimated)=>{
    if(buf!==d.buffer)return;
    d.parts=parts;d.estimated=estimated;d.solo=-1;d.enabled.fill(true);d.levels.fill(1);d.tone.fill(0);d.send.fill(0);d.vocalHall=false;
    if(d.playing)d.go(d.position(),true);
    d.mode=parts?'stems':'hot';refresh(d);
    if(info.isConnected)modal.close();
  };
  $('#openHT').onclick=()=>pickPack(d);
  const track=d.item,id=track.id,restoreButton=$('#recover'),forget=$('#forget');
  if(track.ht&&!track.balanced){
    direct.textContent='Charger HTDemucs · déjà analysé';
    balancedButton.hidden=true;
    balancedButton.nextElementSibling.textContent='Réutilise les pistes sauvegardées sans charger le modèle.';
  }
  if(track.portable){
    direct.hidden=true;$('#htHint').hidden=true;
    $('#advanced').hidden=true;
    for(let el=$('#advanced').nextElementSibling;el;el=el.nextElementSibling)el.hidden=true;
    for(const id of ['neural','estimate','combine','demucsBox','storeParts'])if($('#'+id))$('#'+id).hidden=true;
    balancedButton.textContent='Charger les pistes HTDemucs';
    $('#safeMode h3').textContent='HTDemucs équilibré · prêt';
    balancedButton.nextElementSibling.textContent='Les pistes sont déjà incluses dans ce titre.';
  }
  function stored(on){restoreButton.hidden=forget.hidden=!on}
  const previous=$('#previousStems');
  Promise.all([bank(id,'count'),bank(htKey(id),'count'),bank(balancedKey(id),'count')]).then(a=>{
    stored(!track.portable&&a.some(Boolean));
    previous.hidden=!(a[2]&&(a[0]||a[1]));
  }).catch(()=>{});
  forget.onclick=async()=>{
    if(!confirm('Supprimer toutes les copies locales des stems de ce titre, y compris HTDemucs ?'))return;
    try{await bank(htKey(id),'delete');await bank(balancedKey(id),'delete');track.balanced=false;previous.hidden=true;await bank(id,'delete');track.ht=false;track.light=false;balancedButton.hidden=false;direct.textContent='HTDemucs · Calcul local';balancedButton.textContent='Analyser sur cet appareil';balancedButton.nextElementSibling.textContent='Estimation locale sans HTDemucs.';if(track.kept)await remember(track);stored(false)}catch{notify('Suppression impossible')}
  };
  previous.onclick=()=>restoreSaved(true);
  restoreButton.onclick=()=>restoreSaved(false);
  async function restoreSaved(old){
    busy();
    try{
      const data=old?(await savedHT(id)||await bank(id,"get")):await savedParts(track),parts=await unpack(data,buf);
      if(info.isConnected&&modal.open){if(data.engine==='HTDemucs')matchMix(parts,buf);d.root.dataset.separator=data.engine||'';install(parts,data.estimated)}
    }catch{fail('Copie indisponible sur cet appareil.')}
  };
  if(ready){
    if(d.root.dataset.separator==='HTDemucs'&&!d.estimated){
      const send=document.createElement('button');
      send.textContent='Exporter HTDemucs pour iPhone';
      send.className='primary';$('#safeMode h3').after(send);
      send.onclick=()=>{
        try{
          const a=document.createElement('a');
          a.download=track.title+'.flowht';a.href=URL.createObjectURL(makePack(buf,d.parts));
          body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),120000);
        }catch{notify('Export impossible. Vérifie la durée et la mémoire.')}
      };
    }
    $('#storeParts').onclick=async e=>{
      const button=e.currentTarget;
      if(!forget.hidden&&!confirm('Remplacer la copie locale des stems ?'))return;
      button.disabled=true;
      try{await retain(track);if(d.root.dataset.separator==='HTDemucs Rust'){const data=packBalanced(d.parts.slice(0,3));data.engine='HTDemucs Rust';await bank(htKey(id),'put',data);track.ht=true;track.balanced=false;if(track.file)await remember(track)}else if(d.root.dataset.separator==='Équilibré')await keepBalanced(track,d.parts.slice(0,3));else if(d.root.dataset.separator==='HTDemucs'&&!d.estimated){await bank(htKey(id),'put',await compact(d.parts));track.ht=true;if(track.kept)await remember(track)}else await bank(id,'put',pack(d));stored(true);button.textContent='Sauvegarde terminée'}
      catch{notify('Stockage indisponible ou espace insuffisant.')}
      finally{button.disabled=false}
    };
    for(const [i,canvas] of $$('.stemWave',body).entries()){
      drawPart(canvas,d,i,pads[i]);
      canvas.onclick=e=>{d.go(d.duration*e.offsetX/canvas.clientWidth);refresh(d)};
    }
    for(const f of $$('[data-stemfx]',body))f.oninput=()=>{
      d[f.dataset.stemfx][+f.dataset.part]=f.value/100;d.applyParts();
    };
    for(const input of $$('[data-level]',body))input.oninput=()=>{
      d.levels[+input.dataset.level]=input.value/100;
      input.nextElementSibling.textContent=input.value+'%';d.applyParts();
    };
    const shortcuts=document.createElement('div');shortcuts.className='row';
    $('#resetParts').parentNode.before(shortcuts);
    for(const [i,name] of ['Écho voix','Couper basse','A cappella','Réverb voix'].entries()){
      const shortcut=document.createElement('button');shortcut.textContent=name;shortcuts.append(shortcut);shortcut.addEventListener('click',()=>{
        if(i===0)d.send[0]=d.send[0]?0:.63;
        if(i===1){d.solo=-1;d.enabled[2]=!d.enabled[2]}
        if(i===2)d.solo=d.solo===0?-1:0;
        if(i===3)d.vocalHall=!d.vocalHall;
        d.applyParts();refresh(d);stemPanel(d);
      });
    }
    $('#resetParts').onclick=()=>{d.levels.fill(1);d.tone.fill(0);d.send.fill(0);d.vocalHall=false;d.enabled.fill(true);d.solo=-1;d.applyParts();refresh(d);stemPanel(d)};
    for(const b of $$('[data-wav]',body))b.onclick=()=>{
      try{
        const i=+b.dataset.wav,a=document.createElement('a');
        a.href=URL.createObjectURL(stemWav(d,i));a.download=d.item.title+'-'+names[i]+'.wav';
        body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      }catch{notify('Export impossible. Vérifie la mémoire disponible.')}
    };
    $('#resumeParts').onclick=()=>modal.close();
    $('#original').onclick=()=>install(null,false);
  }
  const busy=()=>{info.textContent='Préparation…';$$('button',body).forEach(b=>b.disabled=true)};
  const fail=msg=>{
    if(!info.isConnected||d.buffer!==buf)return;
    info.textContent=msg;notify(msg);$$('button',body).forEach(b=>b.disabled=false);
    direct.disabled=mobile.disabled=buf.duration>360;
    balancedButton.disabled=$('#estimate').disabled=$('#neural').disabled=buf.duration>360;
    d.worker?.terminate();d.worker=null;
  };
  const mobile=$('#mobileAI'),progress=$('#mobileProgress');
  const auto=$('#autoMobile'),eco=$('#ecoMobile');
  auto.checked=autoHT();
  if(touchApple){auto.disabled=true;auto.parentElement.hidden=true;auto.parentElement.nextElementSibling.hidden=true}
  eco.checked=preference('ecoMobile',false);
  auto.onchange=()=>persist('autoImport512',auto.checked);
  eco.onchange=()=>persist('ecoMobile',eco.checked);
  mobile.disabled=buf.duration>360;
  const hq=$('#hq'),saveAI=$('#saveAI'),batch=$('#batchAI');
  for(const field of [hq,saveAI]){
    field.checked=preference(field.id+'513',field===saveAI);
    field.onchange=()=>persist(field.id+'513',field.checked);
  }
  batch.onclick=()=>$('#batchFiles').click();
  $('#batchFiles').onchange=e=>{
    const items=[...new Set(Array.from(e.target.files,itemFrom))];
    e.target.value='';
    if(items.length)prepare(items);
  };
  mobile.onclick=()=>prepare(null);
  if(automatic||initialQueue){
    $('#advanced').open=true;
    eco.checked=false;saveAI.checked=true;
    progress.textContent='Vérification des pistes enregistrées…';
    mobile.scrollIntoView({block:'center'});
    prepare(initialQueue);
  }
  async function prepare(queue,compactMode=false){
    if(decks.some(x=>x.playing||x.worker))return notify('Mets les platines en pause et termine les analyses en cours.');
    if(eco.checked){$('#advanced').open=true;return notify('Décoche Économie de batterie dans HTDemucs pour lancer le calcul.');}
    const high=!compactMode&&hq.checked,save=compactMode||saveAI.checked;
    if(preference('htRunning',false)&&!queue){
      if(automatic)return notify('HTDemucs interrompu. Relance manuellement ou utilise le mode léger.');
      if(!confirm('Une analyse a été interrompue. OK pour reprendre HTDemucs, Annuler pour rester en mode léger.'))return;
    }
    const log=compactMode?$('#rustStatus'):progress;
    (compactMode?direct:mobile).scrollIntoView({block:'center'});
    busy();info.textContent='';
    const status=msg=>{log.textContent=msg};
    status('Vérification des pistes…');
    let worker,segmentLabel='';
    function replaceWorker(path){
      worker?.terminate();
      worker=d.worker=new Worker(path,{type:'module'});
    }
    try{replaceWorker('./mobile-worker.js')}catch{return fail('Moteur indisponible sur cet appareil.')}
    let replace=false,stopped=false,rejectPending,timer;
    const stop=()=>{
      persist('htRunning',false);stopped=true;clearTimeout(timer);worker.terminate();
      if(worker===d.worker)d.worker=null;
      modal.removeEventListener('close',stop);
      rejectPending?.(Error('Annulé'));
    };
    modal.addEventListener('close',stop,{once:true});
    function ask(data,transfer=[]){
      return new Promise((ok,no)=>{
        if(stopped)return no(Error('Annulé'));
        rejectPending=no;
        const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>no(Error('Délai dépassé')),240000)};arm();
        worker.onerror=()=>no(Error('Moteur indisponible'));
        worker.onmessage=({data:r})=>{
          if(r.message){arm();return status(segmentLabel+r.message)}
          clearTimeout(timer);rejectPending=null;
          if(r.error)no(Error('Demucs indisponible'));else ok(r.parts);
        };
        worker.postMessage(data,transfer);
      });
    }
    let initialized=false,processed=0;
    async function split(source,label,key){
      const size=343980,overlap=compactMode?33075:high?44100:22050,start=performance.now();
      const prefix='partial:'+key+':'+source.length+':'+overlap+':';
      const keys=[];
      let pos=0;
      while(pos<source.length){
        const n=Math.min(size,source.length-pos);
        const checkpoint=prefix+pos;
        keys.push([checkpoint,pos]);
        if(await bank(checkpoint,'count')){
          status(label+' · reprise '+Math.round(100*(pos+n)/source.length)+' %');
          if(pos+n===source.length)break;
          pos+=n-overlap;continue;
        }
        if(stopped)throw Error();
        const channels=[0,source.numberOfChannels-1].map(k=>{
          const a=new Float32Array(n);source.copyFromChannel(a,k,pos);return a;
        });
        if(!pos)status(label+' · premier segment…');
        // Releasing the worker also releases its WebAssembly high-water allocation.
        if(compactMode&&processed>=3){
          replaceWorker('./mobile-worker.js');initialized=false;processed=0;
        }
        if(!initialized){
          await ask({init:true,compact:compactMode});initialized=true;
          status(label+' · séparation…');
        }
        if(compactMode)segmentLabel='Segment '+keys.length+' / '+Math.max(1,Math.ceil((source.length-overlap)/(size-overlap)))+' · ';
        const block=await ask({channels},channels.map(x=>x.buffer));
        if(compactMode){
          if(!(block.gain>0)||block.pcm.length!==3||block.pcm.flat().some(a=>a.length!==n))throw Error('Signal invalide');
        }else for(const pair of block)for(const a of pair)if(a.length!==n||!a.every(Number.isFinite))throw Error('Signal invalide');
        await bank(checkpoint,'put',block);processed++;
        const done=pos+n;
        if(done===source.length)break;
        pos=done-overlap;
        if(compactMode){status('Segment '+keys.length+' enregistré');continue}
        const eta=Math.ceil((performance.now()-start)/1000*(source.length-done)/pos);
        status(label+' · '+Math.floor(100*done/source.length)+' % · environ '+eta+' s restantes');
      }
      worker.terminate();initialized=false;
      if(high){
        status(label+' · isolation stéréo…');
        replaceWorker('./refine-worker.js');
      }
      if(!high)status(label+' · assemblage des pistes…');
      const parts=Array.from({length:compactMode?3:4},()=>new AudioBuffer({numberOfChannels:2,length:source.length,sampleRate:44100}));
      for(const [checkpoint,offset] of keys){
        if(stopped)throw Error();
        let block=await bank(checkpoint,'get');
        if(compactMode){
          const {pcm,gain}=block;
          block=pcm.map(pair=>pair.map(ch=>Float32Array.from(ch,x=>x/gain)));
        }
        if(high)block=await ask(block,[...new Set(block.flat().map(x=>x.buffer))]);
        block.forEach((pair,i)=>pair.forEach((a,k)=>{
          if(offset){
            const prev=new Float32Array(overlap);parts[i].copyFromChannel(prev,k,offset);
            blend(a,prev);
          }
          parts[i].copyToChannel(a,k,offset);
        }));
      }
      worker.terminate();
      if(!compactMode)matchMix(parts,source);
      return parts;
    }
    async function processItem(item,label){
      await retain(item);
      if(await savedHT(item.id))return 'déjà sauvegardé';
      if(stopped)throw Error();
      const source=decks.find(x=>x.item===item)?.buffer||await new OfflineAudioContext(2,1,44100).decodeAudioData(await item.file.arrayBuffer());
      if(source.duration>360)return 'plus de 6 min';
      const wave=await cachedAnalysis(item,source);
      item.detected=wave.bpm;item.detectedKey=wave.key;item.key??=wave.key;
      if(stopped)throw Error();
      replaceWorker('./mobile-worker.js');
      const parts=await split(source,label,item.id);
      if(stopped)throw Error();
      status(label+' · compression et vérification…');
      await keepHT(item,parts);
      if(item.id===id)stored(true);
      return 'sauvegardé';
    }
    try{
      if(queue){
        const todo=[];
        for(const item of queue){
          if(stopped)return;
          await retain(item);
          if(!await savedHT(item.id))todo.push(item);
          else if(!item.ht){item.ht=true;await remember(item)}
        }
        queue=todo;
        if(!queue.length){stop();showLibrary();notify('Tous les titres sont déjà prêts.');return}
      }else if(await savedHT(id)){
        if(stopped)return;
        if(compactMode){
          stop();busy();
          try{
            const data=await savedHT(id),parts=await unpack(data,buf);
            if(!info.isConnected||!modal.open||buf!==d.buffer)return;
            if(!data.estimated)matchMix(parts,buf);
            d.root.dataset.separator=data.engine;install(parts,data.estimated);
          }catch{fail('Restauration impossible.')}
          return;
        }
        replace=high&&!automatic&&confirm(save?'Recalculer en haute qualité et remplacer la copie après réussite ? Annuler restaure la copie.':'Recalculer sans enregistrer ? Annuler restaure la copie.');
        if(!replace){stop();restoreButton.disabled=false;restoreButton.onclick();return}
      }
      if(stopped)return;
      persist('htRunning',true);
      if(queue){
        const results=[];
        for(const [i,item] of queue.entries()){
          if(stopped||d.buffer!==buf)return;
          const label=(i+1)+'/'+queue.length+' · '+item.title;
          status(label);
          let outcome;
          try{outcome=await processItem(item,label)}
          catch(e){
            if(stopped)return;
            outcome=e.name==='QuotaExceededError'?'stockage plein':e.message||'échec';
            if(['QuotaExceededError','Error'].includes(e.name)){results.push(item.title+' · '+outcome);break}
          }
          results.push(item.title+' · '+outcome);
        }
        stop();fail('Traitement terminé · '+results.length+'/'+queue.length);
        status(results.join(' • '));progress.scrollIntoView({block:'center'});
        const back=document.createElement('button');back.textContent='Voir la bibliothèque';back.onclick=showLibrary;progress.after(back);return;
      }
      if(compactMode&&d.parts){d.parts=null;delete d.root.dataset.separator;refresh(d)}
      const result=await split(buf,'HTDemucs',id);
      if(compactMode){
        if(stopped||d.buffer!==buf)return;
        status('Sauvegarde des pistes…');
        let message='HTDemucs · 4 pistes sauvegardées';
        try{
          await retain(track);
          if(stopped)return;
          const data=packBalanced(result);data.engine='HTDemucs Rust';
          await bank(htKey(id),'add',data);
          track.ht=true;track.balanced=false;
          if(track.file)await remember(track);
          await clearPartial(id).catch(()=>{});
        }catch{message='HTDemucs prêt en mémoire · sauvegarde impossible'}
        if(stopped||d.buffer!==buf)return;
        stop();d.root.dataset.separator='HTDemucs Rust';install([...result,buf],true);notify(message);return;
      }
      let msg='HTDemucs · 4 pistes prêtes';
      if(save){
        try{
          if(!replace&&await savedHT(id))msg+=' · copie existante conservée';
          else if(!stopped){status('Compression et vérification…');await keepHT(track,result,replace);msg+=' · sauvegardées'}
        }catch{msg+=' · sauvegarde impossible'}
      }
      if(stopped||d.buffer!==buf)return;
      if(!save)await clearPartial(id).catch(()=>{});
      stop();d.root.dataset.separator='HTDemucs';install(result,false);notify(msg);
    }catch{
      if(stopped||d.buffer!==buf)return;
      stop();
      if(queue){status('Aucune estimation rapide lancée. Les titres terminés restent disponibles.');return fail('Série interrompue. Vérifie le réseau et le stockage.')}
      status('HTDemucs interrompu. Aucune estimation rapide lancée. Vérifie la connexion et la mémoire, puis réessaie.');
      fail('Séparation HTDemucs inachevée.');
    }finally{stop()}
  }
  const box=$('#demucsBox');
  connect().then(available=>{
    if(!available||!box.isConnected)return;
    box.innerHTML='<p>Calcul local sur CPU · 6 minutes maximum. Le premier lancement télécharge le modèle. Fermer cette fenêtre abandonne le résultat, le calcul peut continuer.</p><button id="demucs" class="primary">Séparer avec Demucs</button><p role="status"></p>';
    const go=$('#demucs');
    if(track.portable)return;
    $('#safeMode h3').after(go);
    go.textContent='Analyser avec HTDemucs · ordinateur';
    go.disabled=buf.duration>360;
    go.onclick=async()=>{
      if(buf.duration>360)return;
      busy();
      const controller=new AbortController();
      modal.addEventListener('close',()=>controller.abort(),{once:true});
      const start=Date.now(),tick=setInterval(()=>box.lastElementChild.textContent='Calcul en cours · '+Math.floor((Date.now()-start)/1000)+' s',1000);
      try{
        const parts=await demucs(buf,controller.signal);
        if(modal.open&&box.isConnected&&buf===d.buffer){
          matchMix(parts,buf);
          d.root.dataset.separator='HTDemucs';install(parts,false);stemPanel(d);
          notify('HTDemucs prêt · exporte le fichier pour ton iPhone.');
        }
      }catch(e){if(!controller.signal.aborted)fail(e.message)}
      finally{clearInterval(tick);box.lastElementChild.textContent=''}
    };
  });
  balancedButton.onclick=$('#estimate').onclick=$('#neural').onclick=e=>{
    if(track.portable){modal.close();d.mode='stems';refresh(d);return openStems(d)}
    const balanced=e.currentTarget===balancedButton;
    const neural=balanced?'balanced':e.currentTarget.id==='neural';
    if(balanced&&decks.some(x=>x.worker||x.playing||x.restoring))return notify('Mets les platines en pause et attends la fin des analyses.');
    if(balanced&&track.ht&&!track.balanced){
      notify('Chargement de la séparation HTDemucs existante.');
      return restoreSaved(false);
    }
    if(balanced&&track.balanced&&!confirm('Remplacer la séparation équilibrée après une nouvelle analyse ?'))return;
    if(balanced&&d.parts){d.parts=null;delete d.root.dataset.separator;refresh(d)}
    busy();
    try{
      const worker=d.worker=new Worker('./stems.js',{type:'module'});
      modal.addEventListener('close',()=>{
        if(d.worker===worker){worker.terminate();d.worker=null}
      },{once:true});
      worker.onerror=()=>fail('Analyse impossible sur cet appareil.');
      // Frame-aligned windows with context for the spectral estimator.
      const size=(balanced?128:256)*1024,margin=(balanced?16:32)*1024;
      const parts=Array.from({length:3},(_,i)=>new AudioBuffer({length:buf.length,numberOfChannels:balanced&&i===0?Math.min(2,buf.numberOfChannels):1,sampleRate:buf.sampleRate}));
      let pos=0,from,to,end;
      function next(){
        from=Math.max(0,pos-margin);end=Math.min(buf.length,pos+size);
        to=Math.min(buf.length,end+margin);
        const read=i=>{const x=new Float32Array(to-from);buf.copyFromChannel(x,i,from);return x};
        const l=read(0),r=read(buf.numberOfChannels-1);
        worker.postMessage([l,r,buf.sampleRate,neural],[l.buffer,r.buffer]);
      }
      worker.onmessage=async({data})=>{
        if(buf!==d.buffer||d.worker!==worker||!info.isConnected)return;
        if(data.error)return fail('Séparation impossible. Essaie le mode rapide.');
        if(data.progress!=null)return;
        try{
          data.parts.slice(0,parts[0].numberOfChannels===2?4:3).forEach((a,i)=>parts[i===3?0:i].copyToChannel(a.subarray(pos-from,end-from),i===3?1:0,pos));
          pos=end;
          $('#progress').textContent='Séparation · '+data.engine+' · '+Math.floor(100*pos/buf.length)+' %';
          if(pos<buf.length)return next();
          worker.terminate();
          if(balanced){
            let text='Équilibré · pistes sauvegardées';
            try{await keepBalanced(track,parts)}catch{text='Équilibré · sauvegarde impossible, pistes en mémoire'}
            if(d.worker!==worker||buf!==d.buffer||!info.isConnected||!modal.open)return;
            d.worker=null;d.root.dataset.separator=data.engine;
            install([...parts,buf],true);notify(text);return;
          }
          d.root.dataset.separator=data.engine;
          d.worker=null;
          let message='Mode léger · prêt';
          try{
            const entry={...pack({parts,estimated:true}),engine:data.engine};
            await retain(track);
            if(track.file&&!await bank(id,'count')){
              await bank(id,'add',entry);track.light=true;
              if(track.kept)await remember(track);
              message='Mode léger · pistes sauvegardées';
            }else if(track.file)message='Copie existante conservée · résultat en mémoire';
          }catch{message='Pistes en mémoire · sauvegarde impossible'}
          if(buf!==d.buffer||!info.isConnected)return;
          install([...parts,buf],true);notify(message);
        }catch{fail('Mémoire insuffisante. Essaie un titre plus court.')}
      };
      next();
    }catch{fail('Analyse indisponible.')}
  };
  $('#combine').onclick=async()=>{
    const files=$$('.stemFile input',body).map(b=>b.files[0]);
    if(files.some(f=>!f)){info.textContent='Choisis les quatre fichiers.';return}
    busy();
    try{
      const decoder=new OfflineAudioContext(2,1,buf.sampleRate),parts=[];
      for(const file of files){
        const b=await decoder.decodeAudioData(await file.arrayBuffer());
        if(!info.isConnected||d.buffer!==buf)return;
        if(Math.abs(b.duration-buf.duration)>.08)return fail('Durée incompatible · '+file.name);
        if(b.length===buf.length)parts.push(b);
        else{
          const aligned=decoder.createBuffer(b.numberOfChannels,buf.length,buf.sampleRate);
          for(let j=0;j<b.numberOfChannels;j++)aligned.copyToChannel(b.getChannelData(j).subarray(0,buf.length),j);
          parts.push(aligned);
        }
      }
      delete d.root.dataset.separator;install(parts,false);
    }catch{fail('Import impossible. Vérifie le format et la mémoire disponible.')}
  };
}

function usePad(d,i,erase=false){
  if(d.mode==='sampler'){
    const slot=d.samples[i];
    if(!slot||erase)return samplePanel(d,i);
    return fire(d,slot,refresh).catch(e=>notify(e.message));
  }
  if(!d.buffer)return notify('Charge un morceau.');
  if(d.mode==='hot'){
    if(erase){
      d.cues[i]=null;notify('Repère '+(i+1)+' effacé');
    }else if(d.cues[i]==null)d.cues[i]=d.beatAt(d.position());
    else d.go(d.cues[i]);
    save(d);
  }else if(d.mode==='fxpads'){
    if(d.fxAlt||i===7)return pressFX(d,i);
    if(!i)return pressFX(d,3);
    if(i<=3){
      if(!startRoll(d,rolls[i]))return notify('Lance la lecture avec BPM, sans boucle active.');
      const current=d.roll;
      setTimeout(()=>{if(d.roll===current){releaseRoll(d);refresh(d)}},60000/(d.bpm*d.rate));
    }else if(!exitFX(d,['echoOut','spin','brake'][i-4]))notify('Lance un titre avec BPM avant cet effet.');
    refresh(d);return;
  }
  else if(d.mode==='stems'){
    if(!d.parts)return openStems(d);
    if(i<4){d.solo=-1;d.enabled[i]=!d.enabled[i]}
    else d.solo=d.solo===i-4?-1:i-4;
    d.applyParts();
  }else if(!d.bpm)return tempoPanel(d);
  else if(!d.toggleLoop(loops[i],!!d.loop&&loops[i]!==d.beats))notify('Boucle trop longue pour ce morceau.');
  refresh(d);
}
function setLoop(d,n,resize=false){
  if(!d.bpm)return tempoPanel(d);
  if(resize&&!d.loop)d.beats=n;
  else if(!d.toggleLoop(n,resize))notify('Boucle trop longue pour ce morceau.');
  refresh(d);
}
function pickPack(preferred){
  const input=document.createElement('input');
  input.type='file';
  input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    try{
      await inspectPack(file);
      await restored;
      const d=preferred||decks.find(x=>!x.playing&&!x.restoring&&!x.worker&&!x.loading);
      if(!d||d.playing||d.restoring||d.worker||d.loading)return notify('Libère une platine avant cet import.');
      if(decks.some(x=>x.restoring||x.worker||x.loading))return notify('Attends la fin du chargement.');
      const item=itemFrom(file);
      item.portable=true;
      if(d.item===item&&d.parts){modal.close();d.mode='stems';refresh(d);return}
      if(item.kept===undefined)notify('Enregistrement du titre HTDemucs…');
      if(!item.kept)await remember(item);
      modal.close();
      await load(d,item);
      if(d.item!==item||d.playing||d.restoring)return;
      d.mode='stems';refresh(d);await openStems(d);
    }catch{notify('Fichier .flowht incomplet ou incompatible.')}
  };
  input.click();
}
function showLibrary(){
  panel('Bibliothèque','<button id="add" class="primary">'+icon('plus')+' Importer des fichiers</button><button id="packImport">HTDemucs équilibré · Importer .flowht</button><input id="files" type="file" accept="audio/*,.wav,.mp3,.m4a,.flac,.aiff" multiple hidden><input type="search" placeholder="Rechercher un morceau" aria-label="Recherche"><div id="list"></div><p>Les fichiers restent sur cet appareil. Les imports sont conservés dans ce navigateur. Touche un titre pour écouter. A et B chargent le titre en pause. × retire le titre de Flow DJ uniquement.</p><div id="recordings"></div>');
  $('#packImport').onclick=()=>pickPack();
  const search=$('input[type=search]',body);
  search.insertAdjacentHTML('afterend','<div class="row"><button id="scan">Analyser les titres</button><button class="primary" id="stemScan">Analyser les stems</button></div><small id="scanState"></small>');
  search.insertAdjacentHTML('beforebegin','<div class="row"><button id="folder">Dossier</button><input id="directory" type="file" webkitdirectory multiple hidden><button id="keep">Tout garder</button><button id="only">Épinglés</button></div><div class="row"><select id="sort" aria-label="Trier"><option value="">Ajout</option><option value="title">Titre</option><option value="bpm">BPM</option><option value="key">Tonalité</option></select><button id="stars">★ Favoris</button></div>');
  let only=false,stars=false;
  const sort=$('#sort');
  sort.onchange=()=>paintList();
  $('#folder').hidden=!('webkitdirectory' in $('#directory'));
  $('#folder').onclick=()=>$('#directory').click();
  $('#directory').onchange=e=>{
    importGroup(Array.from(e.target.files).filter(f=>f.type.startsWith('audio/')||/\.(mp3|wav|flac|m4a|aiff|ogg)$/i.test(f.name)));
    e.target.value='';paintList();
  };
  $('#keep').onclick=async e=>{
    const button=e.currentTarget;button.disabled=true;
    for(const t of library.filter(t=>t.file&&!t.kept)){
      if(!button.isConnected||!await remember(t))break;
    }
    button.disabled=false;if(button.isConnected)paintList();
  };
  $('#only').onclick=e=>{only=!only;e.currentTarget.classList.toggle('selected',only);paintList()};
  $('#stars').onclick=e=>{stars=!stars;e.currentTarget.classList.toggle('selected',stars);paintList()};
  restored.then(()=>{if(search.isConnected)paintList()});
  $('#stemScan').onclick=()=>{
    panel('Analyser les stems','<p>Choisis un titre. Choisis un titre puis HTDemucs pour le séparer ici, sans ordinateur.</p><div id="stemChoices"></div><button id="backMusic">Retour à Musique</button>');
    $('#backMusic').onclick=showLibrary;
    const choices=$('#stemChoices');
    const add=(name,action)=>{
      const b=document.createElement('button');b.textContent=name;b.style.cssText='display:block;width:100%;margin-bottom:9px;min-height:44px';
      b.onclick=action;choices.append(b);
    };
    for(const d of decks)if(d.buffer)add(d.letter+' · '+d.item.title+(d.parts?' · Mixer':''),()=>stemPanel(d));
    for(const t of library.filter(t=>t.file&&!decks.some(d=>d.item===t))){
      add(t.title+(t.portable?' · HTDemucs équilibré ✓':t.balanced?' · Équilibré ✓':t.ht?' · HTDemucs ✓':t.light?' · Léger ✓':''),async()=>{
        const d=decks.find(d=>!d.playing&&!d.worker&&!d.loading&&!d.restoring);
        if(!d)return notify('Libère une platine pour charger ce titre.');
        if(!confirm('Charger '+t.title+' sur la platine '+d.letter+' pour préparer les stems ?'))return;
        for(const el of choices.children)el.disabled=true;
        await load(d,t);
        if(!choices.isConnected||!modal.open)return;
        if(d.item===t)stemPanel(d);
        else showLibrary();
      });
    }
  };
  $('#scan').onclick=async e=>{
    const button=e.currentTarget,status=$('#scanState');button.disabled=true;
    const queue=library.filter(t=>t.file&&!t.portable&&!('detectedKey' in t));
    let failures=0;
    for(const [j,t] of queue.entries()){
      if(!button.isConnected)return;
      status.textContent='Analyse locale '+(j+1)+' / '+queue.length+' · '+t.title;
      try{
        const decoder=new OfflineAudioContext(2,1,44100);
        const bytes=await t.file.arrayBuffer();t.tags=readTags(bytes);
        const data=await cachedAnalysis(t,await decoder.decodeAudioData(bytes));
        t.detectedKey=t.tags.key||data.key;t.key=allKeys.find(k=>k.code===preference('key:'+t.id,null))||t.detectedKey;
        t.detected=restore(t)?.bpm||t.tags.bpm||+data.bpm.toFixed(2);if(t.kept)await remember(t);
      }catch{failures++}
      if(button.isConnected)paintList();
    }
    status.textContent=failures?failures+' fichier(s) illisible(s)':'Analyse terminée · ? indique une tonalité incertaine.';
    button.disabled=false;
  };
  function paintList(){
    const list=$('#list');
    list.replaceChildren();

    library.filter(t=>(!only||t.kept)&&(!stars||t.star)&&
      (t.title+' '+t.artist+' '+(t.key?.code||'')).toLowerCase().includes(search.value.toLowerCase())).sort((a,b)=>{
        if(sort.value==='title')return a.title.localeCompare(b.title);
        if(sort.value==='key')return (a.key?.code||'Z').localeCompare(b.key?.code||'Z','fr',{numeric:true});
        if(sort.value==='bpm')return (a.detected||a.bpm||999)-(b.detected||b.bpm||999);
        return 0;
      }).forEach(t=>{
      const row=document.createElement('div');row.className='trackItem';
      row.innerHTML='<div><strong></strong><small></small></div>';
      $('strong',row).textContent=t.title;
      $('small',row).textContent=(t.portable?'HTDemucs équilibré ✓ · ':t.balanced?'Équilibré ✓ · ':t.ht?'HTDemucs ✓ · ':t.light?'Léger ✓ · ':'')+t.artist+(t.detected||t.bpm?' · '+(t.detected||t.bpm)+' BPM':'')+(t.key?' · '+t.key.code+' '+t.key.name:'detectedKey' in t?' · ?':'');
      const title=row.firstElementChild;
      title.style.cssText='min-height:44px;cursor:pointer;display:flex;flex-direction:column;justify-content:center;line-height:20px';for(const el of title.children)el.style.minHeight='20px';title.tabIndex=0;title.setAttribute('role','button');title.setAttribute('aria-label','Écouter '+t.title);
      title.onclick=()=>{
        const d=decks.find(x=>x.item===t&&!x.loading)||decks.find(x=>!x.playing&&!x.loading);
        if(!d)return notify('Mets une platine en pause pour écouter ce titre.');
        modal.close();
        if(d.item===t){if(!d.playing)run('play',d).catch(()=>notify('Lecture indisponible.'));return}
        load(d,t,true);
      };
      title.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();title.click()}};
      if(t.file){
        const pin=document.createElement('button'),star=document.createElement('button');
        pin.textContent='×';pin.ariaLabel='Retirer la copie';pin.title='Retirer '+t.title+' de Flow DJ';pin.style.cssText='color:#ff8585;min-width:36px;font-size:20px';
        star.textContent=t.star?'★':'☆';star.ariaLabel='Favori';
        pin.onclick=async()=>{
          if(decks.some(d=>d.loading||d.worker||d.restoring))return notify('Attends la fin du chargement.');
          if(!confirm('Retirer « '+t.title+' » et ses stems de Flow DJ ? Le fichier original sur ton appareil reste intact.'))return;
          pin.disabled=true;t.removed=true;
          try{
            await crate('delete',t);
          }catch{t.removed=false;pin.disabled=false;return notify('Suppression impossible.')}
          t.kept=false;
          const index=library.indexOf(t);if(index>=0)library.splice(index,1);
          for(const d of decks)if(d.item===t){
            ++d.job;d.analyzing=false;d.stop();d.load(null);d.item=null;d.mode='hot';d.markers=[];
            delete d.root.dataset.separator;refresh(d);
          }
          if(search.isConnected)paintList();
          try{
            await clearPartial(t.id);
            for(const key of [t.id,htKey(t.id),balancedKey(t.id),'analysis510:'+t.id])await bank(key,'delete');
            for(const key of ['flow3:','flow4:sections:','flow4:key:'])localStorage.removeItem(key+t.id);
            notify('Retiré de Flow DJ · fichier original conservé.');
          }catch{notify('Titre retiré · vérifie les copies dans Stockage des stems.')}
        };
        star.onclick=async()=>{t.star=!t.star;if(t.kept)await remember(t);if(search.isConnected)paintList()};
        row.append(star,pin);
      }
      decks.forEach(d=>{
        const b=document.createElement('button');b.textContent=d.letter;b.className=d.letter;
        b.ariaLabel='Charger '+t.title+' sur '+d.letter;
        b.onclick=()=>{if(d.playing||d.loading)return notify('Mets la platine '+d.letter+' en pause ou attends la fin du chargement.');modal.close();load(d,t)};
        row.append(b);
      });
      list.append(row);
    });
    if(!list.children.length)list.textContent='Aucun résultat';
  }
  $('#add').onclick=()=>$('#files').click();
  $('#files').onchange=e=>{importGroup(Array.from(e.target.files));search.value='';e.target.value='';paintList()};
  search.oninput=paintList;
  paintList();
  session.forEach((s,i)=>{
    const b=document.createElement('button');b.textContent='Écouter le mix '+(i+1);
    b.onclick=()=>recordingPanel(s);$('#recordings').append(b);
  });
}
function format(k,v){
  if(k==='tempo')return (100*v).toFixed(1)+'%';
  if(k==='filter')return v===0?'OFF':(v<0?'LP ':'HP ')+Math.round(Math.abs(v)*100);
  if(['high','low','mid'].includes(k))return Math.round(v*10)/10+' dB';
  return Math.round(v*100)+'%';
}
function slider(d,k,label,v,min=0,max=1){
  return '<label class="sliderRow" data-for="'+d.letter+'"><span>'+label+'</span><input type="range" min="'+min+'" max="'+max+'" step=".001" value="'+v+'" data-control="'+k+'"><output>'+format(k,v)+'</output></label>';
}
function structurePanel(d){
  if(!d.wave)return notify('Attends la fin de l’analyse.');
  panel('Structure · '+d.letter,'<small>Estimations par répétition et énergie. Touche un repère pour y aller. Place le curseur avant d’ouvrir ce menu pour ajouter ou déplacer un repère.</small><div id="mapRows"></div><h3>Ajouter au curseur</h3><div class="row" id="mapAdd"></div><button id="autoMap">Retrouver la détection automatique</button>',d);
  function commit(){
    d.markers.sort((a,b)=>a.time-b.time);persist('sections:'+d.item.id,d.markers);dirty=true;structurePanel(d);
  }
  function button(parent,text,fn){
    const b=document.createElement('button');b.textContent=text;b.onclick=fn;parent.append(b);return b;
  }
  for(const m of d.markers){
    const row=document.createElement('div');row.className='row';$('#mapRows').append(row);
    button(row,timecode(m.time)+' '+m.name,()=>{d.go(m.time);refresh(d);modal.close()}).style.color=colors[m.name];
    button(row,'Au curseur',()=>{m.time=d.position();commit()});
    button(row,'×',()=>{d.markers=d.markers.filter(x=>x!==m);commit()}).ariaLabel='Retirer '+m.name;
  }
  for(const name of Object.keys(colors))button($('#mapAdd'),name,()=>{d.markers.push({name,time:d.position()});commit()});
  $('#autoMap').onclick=()=>{persist('sections:'+d.item.id,null);updateDrift(d);dirty=true;structurePanel(d)};
}
function effects(d){
  panel('Effets et boucles · '+d.letter,
    '<div class="row"><button id="slip">Slip Mode</button><button id="plan">Structure</button></div><h3>Reverb et Beat Roll</h3><div class="row"><button id="padVerb">Reverb</button>'+[.25,.5,1].map((n,i)=>'<button data-roll="'+n+'">'+['¼','½','1'][i]+'</button>').join('')+'</div><div class="row"><button id="echoOut">Echo Out</button><button id="spin">Backspin</button><button id="brake">Vinyl Stop</button></div><small>Les trois sorties arrêtent la lecture. Slip conserve la progression pendant le scratch.</small>'+
    slider(d,'filter','Filtre',d.filter,-1)+slider(d,'echo','Écho',d.echo)+
    '<div class="row">'+[.25,.5,1].map((t,i)=>'<button data-delay="'+t+'" class="'+(t===d.echoTime?'selected':'')+'">'+['¼','½','1'][i]+' temps</button>').join('')+'</div>'+
    slider(d,'reverb','Réverb.',d.reverb)+'<button id="fxreset">Couper les effets</button>'+
    '<h3>Boucle en temps</h3><div class="row"><button id="shorter">÷ 2</button><button id="enableLoop"></button><button id="longer">× 2</button></div><div class="row"><button id="q">Quantification</button><button id="switch">Égaliseur</button></div><small>La quantification rapproche les nouveaux repères et le début des boucles du temps le plus proche.</small>',d);
  $('#padVerb').classList.toggle('selected',d.reverb>0);
  $('#padVerb').onclick=()=>{pressFX(d,3);effects(d)};
  $('#plan').onclick=()=>structurePanel(d);
  $('#slip').classList.toggle('selected',!!d.slip);
  $('#slip').onclick=e=>{d.slip=!d.slip;e.currentTarget.classList.toggle('selected',d.slip)};
  for(const id of ['echoOut','spin','brake'])$('#'+id).onclick=()=>{
    if(!exitFX(d,id))return notify('Lance une piste avec BPM, à distance des extrémités.');
    modal.close();refresh(d);
  };
  for(const b of $$('[data-roll]',body)){
    let held=false;
    b.onpointerdown=e=>{
      if(!startRoll(d,+b.dataset.roll))return notify('Lance la lecture avec BPM, sans boucle active.');
      held=true;b.setPointerCapture(e.pointerId);b.classList.add('selected');refresh(d);
    };
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>{
      if(held){held=false;releaseRoll(d);b.classList.remove('selected');refresh(d)}
    };
  }
  const draw=()=>{
    $('#enableLoop').textContent=(d.loop?'Couper · ':'Activer · ')+d.beats;
    $('#enableLoop').classList.toggle('selected',!!d.loop);
    $('#q').classList.toggle('selected',d.quant);
  };
  draw();
  $('#fxreset').onclick=()=>{d.exitEcho?.cancel();for(const k of ['filter','echo','reverb'])setBand(d,k,0);effects(d)};
  $('#q').onclick=()=>{d.quant=!d.quant;draw();refresh(d)};
  $('#switch').onclick=()=>eqPanel(d);
  for(const [id,n] of [['shorter',.5],['longer',2],['enableLoop',1]])$('#'+id).onclick=()=>{
    setLoop(d,clamp(d.beats*n,.25,32),n!==1);
    if($('#enableLoop'))draw();
  };
  for(const b of $$('[data-delay]'))b.onclick=()=>{
    d.echoTime=+b.dataset.delay;d.update();refresh(d);
    $$('[data-delay]').forEach(x=>x.classList.toggle('selected',x===b));
  };
}
function eqPanel(d){
  panel('Mixer · '+d.letter,slider(d,'high','Aigus',d.eq[2],-24,12)+slider(d,'mid','Médiums',d.eq[1],-24,12)+slider(d,'low','Graves',d.eq[0],-24,12)+slider(d,'filter','Filtre',d.filter,-1)+slider(d,'vol','Volume',d.vol)+slider(d,'master','Master',mix.master)+
  '<div class="row"><button id="eqreset">Réinitialiser EQ</button><button id="showfx">Effets et boucles</button></div>',d);
  $('#eqreset').onclick=()=>{for(const k of ['low','mid','high','filter'])setBand(d,k,0);eqPanel(d)};
  $('#showfx').onclick=()=>effects(d);
}
function tempoPanel(d){
  if(!d.buffer)return notify('Charge un morceau.');
  const range=Math.max(.16,Math.abs(d.rate-1));
  panel('Tempo et grille · '+d.letter,slider(d,'tempo','Vitesse',d.rate-1,-range,range)+
    '<div class="row"><button id="keylock">Key Lock</button><button id="smart">Smart Sync</button><button id="setKey">Tonalité</button></div>'+
    '<div class="row"><button id="normal">Vitesse originale</button><button id="resetgrid">BPM détecté</button></div>'+
    '<h3>Tempo original du fichier</h3><div class="row"><input aria-label="BPM original" id="base" type="number" step=".01" min="35" max="300" value="'+(d.bpm||'')+'"><button id="tap">Tap BPM</button><button id="validate" class="primary">Appliquer</button></div>'+
    '<div class="row"><button id="regrid">Fixer un temps ici</button><button id="offsetminus">−10 ms</button><button id="offsetplus">+10 ms</button></div>'+
    '<div class="row"><button id="phraseStart">Début de phrase ici</button><select id="phrase" aria-label="Longueur de phrase">'+[8,16,32,64].map(n=>'<option value="'+n+'">'+n+' temps</option>').join('')+'</select></div>'+
    '<small id="phase"></small><p>Appuie au moins quatre fois sur Tap BPM en rythme, puis applique la valeur. Active Key Lock pour conserver la tonalité lorsque le tempo change. Des artefacts sont possibles aux vitesses extrêmes.</p>',d);
  bindSmart();$('#setKey').onclick=()=>keyPanel(d);
  const lock=$('#keylock');
  function showLock(){
    lock.classList.toggle('selected',!!d.locked);
    lock.textContent='Key Lock · '+(d.locked?'activé':'désactivé');
    lock.setAttribute('aria-pressed',String(!!d.locked));
    decks.forEach(updateKey);
    $('.bpm small',d.head).textContent=d.locked?'BPM ♪':'BPM';
  }
  showLock();
  lock.onclick=async()=>{
    lock.disabled=true;lock.textContent='Activation…';
    try{await d.toggleKey();showLock()}
    catch(err){console.error(err);notify('Key Lock indisponible. Vérifie ta connexion et ton navigateur.')}
    finally{lock.disabled=false}
  };
  const base=$('#base');
  const label=()=>$('#phase').textContent=(d.item.tags?.bpm?'ID3 · '+d.item.tags.bpm+' BPM / ':'')+'Décalage de grille · '+Math.round(d.offset*1000)+' ms';
  label();
  let taps=[];
  $('#tap').onclick=()=>{
    const t=performance.now();
    if(t-taps.at(-1)>2000)taps=[];
    taps.push(t);taps=taps.slice(-12);
    if(taps.length>1)base.value=(60000*(taps.length-1)/(t-taps[0])/d.rate).toFixed(2);
    $('#tap').textContent='Tap · '+taps.length;
  };
  $('#normal').onclick=()=>{setSpeed(d,1);tempoPanel(d)};
  function gridValue(bpm,offset){
    if(!(bpm>=35&&bpm<=300))return notify('Saisis un tempo entre 35 et 300 BPM.');
    if(d.loop)d.toggleLoop(d.beats);
    d.link=d.partner.link=false;
    d.bpm=+bpm.toFixed(2);d.offset=((offset%d.period)+d.period)%d.period;
    d.item.detected=d.bpm;updateDrift(d);d.update();save(d);refresh(d);refresh(d.partner);base.value=d.bpm;label();
    return true;
  }
  $('#validate').onclick=()=>{if(gridValue(+base.value,d.offset))modal.close()};
  $('#resetgrid').onclick=()=>gridValue(d.item.bpm||d.wave?.bpm||0,d.item.offset??d.wave?.offset??0);
  $('#phrase').value=d.phrase;
  $('#phrase').onchange=e=>{d.phrase=+e.target.value;save(d);dirty=true};
  $('#phraseStart').onclick=()=>{
    if(!d.period)return notify('Règle le BPM.');
    d.firstBeat=Math.round((d.position()-d.offset)/d.period);grid=true;save(d);dirty=true;modal.close();
  };
  $('#regrid').onclick=()=>gridValue(+base.value,d.position());
  $('#offsetminus').onclick=()=>gridValue(+base.value,d.offset-.01);
  $('#offsetplus').onclick=()=>gridValue(+base.value,d.offset+.01);
}
function keyPanel(d){
  if(!d.item)return notify('Charge un morceau.');
  const item=d.item,automatic=item.detectedKey;
  panel('Tonalité · '+d.letter,
    '<p id="keyInfo"></p><h3>Tonalité du morceau à sa vitesse d’origine</h3>'+
    '<select aria-label="Tonalité originale" id="keyChoice"><option value="">Détection automatique</option></select>'+
    '<div class="row"><button id="saveKey" class="primary">Appliquer</button><button id="goTempo">Tempo et Key Lock</button></div>'+
    '<p>Accords suggérés pour le mix · même code, nombre voisin avec la même lettre, ou même nombre avec l’autre lettre. Vérifie le résultat à l’oreille.</p>',d);
  const current=playingKey(d);
  $('#keyInfo').textContent=(item.tags?.key?'Tag ID3 · ':'Analyse · ')+(automatic?automatic.code+' '+automatic.name:'incertaine')+
    '  /  Lecture · '+(current?current.code+' '+current.name+(current.cents?' ('+current.cents+' cents)':''):'?');
  const sel=$('#keyChoice');
  for(const key of allKeys)sel.add(new Option(key.code+' · '+key.name,key.code));
  sel.value=preference('key:'+item.id,'')||'';
  $('#saveKey').onclick=()=>{
    persist('key:'+item.id,sel.value);
    item.key=allKeys.find(k=>k.code===sel.value)||item.detectedKey;
    decks.forEach(updateKey);modal.close();
  };
  $('#goTempo').onclick=()=>tempoPanel(d);
}
function samplePanel(d,i){
  const slot=d.samples[i];
  panel('Sampler · '+d.letter+' · Pad '+(i+1),
    '<p>Capture à partir de la tête de lecture, avant les effets. Les pistes coupées dans Stems sont exclues.</p>'+
    '<div class="row">'+[1,2,4,8].map(n=>'<button data-capture="'+n+'">'+n+' t</button>').join('')+'</div>'+
    '<div class="row"><button id="sampleFile">Importer un son</button><input id="clip" hidden type="file" accept="audio/*">'+
    '<button id="sampleLoop">Boucle</button></div>'+
    '<small>Extrait importé de 15 secondes maximum. Les samples restent disponibles sur cette platine pendant la session. Maintiens un pad pour le modifier.</small>'+
    (slot?'<div class="row"><button id="sampleClear">Vider ce pad</button><button id="sampleDone" class="primary">Valider</button></div>':'')+
    '<div class="row"><button id="sampleStop">Arrêter les samples de '+d.letter+'</button></div>',d);
  const loop=$('#sampleLoop'),file=$('#clip');
  loop.classList.toggle('selected',!!slot?.loop);
  loop.onclick=()=>loop.classList.toggle('selected');
  const saveSlot=next=>{
    halt(slot);
    if(next)next.loop=loop.classList.contains('selected');
    d.samples[i]=next;refresh(d);modal.close();
  };
  if(slot){
    $('#sampleClear').onclick=()=>saveSlot(null);
    $('#sampleDone').onclick=()=>saveSlot(slot);
  }
  $('#sampleStop').onclick=()=>{d.samples.forEach(halt);refresh(d);modal.close()};
  for(const b of $$('[data-capture]',body))b.onclick=()=>{
    try{saveSlot(capture(d,+b.dataset.capture))}catch(e){notify(e.message)}
  };
  $('#sampleFile').onclick=()=>file.click();
  file.onchange=async()=>{
    const f=file.files[0];file.value='';
    if(!f)return;
    if(f.size>16*1024*1024)return notify('Choisis un extrait de moins de 16 Mo.');
    try{
      const ctx=new OfflineAudioContext(2,1,44100);
      const buffer=await ctx.decodeAudioData(await f.arrayBuffer());
      if(!file.isConnected||!modal.open)return;
      if(buffer.duration>15.05)return notify('Choisis un son de 15 secondes maximum.');
      saveSlot({buffer,label:f.name.replace(/\.[^.]*$/,'').slice(0,12)});
    }catch{notify('Impossible de décoder cet extrait.')}
  };
}
function bindSmart(){
  const b=$('#smart');
  const draw=()=>{b.classList.toggle('selected',smart);b.setAttribute('aria-pressed',String(smart))};
  draw();
  b.onclick=()=>{
    smart=!smart;persist('smart',smart);draw();
    if(!smart)for(const d of decks)if(d.link&&d.partner.bpm&&d.bpm){
      d.speed(d.partner.rate*d.partner.bpm/d.bpm);refresh(d);
    }
    notify(smart?'Active SYNC sur la platine qui doit suivre.':'Suivi automatique désactivé');
  };
}
const wide=matchMedia('(min-width:761px) and (min-height:621px) and (orientation:landscape)');
function applyLive(){
  const on=live&&wide.matches;
  $('#board').classList.toggle('stage',on);
  $('.liveMode').setAttribute('aria-pressed',String(on));
  requestAnimationFrame(size);
}
function toggleLive(){live=!live;persist('live',live);applyLive()}
wide.addEventListener('change',applyLive);
const openMidi=midiLearn({panel,body,modal,notify,start:()=>mix.start(),invoke:async(target,v)=>{
  const [id,cmd]=target.split('-'),d=decks[letters.indexOf(id)];
  if(!cmd){const field=$('[data-control='+id+']');field.value=v;return param(field)}
  if(cmd.startsWith('pad'))return usePad(d,+cmd.slice(3));
  if(['play','cue','sync','loop','hot','fxpads','loops','sampler'].includes(cmd))return run(cmd,d);
  if(cmd==='tempo')return setSpeed(d,1+(v-.5)*.32);
  if(cmd==='vol'){const f=$('[data-control=vol]',d.root);f.value=v;return param(f)}
  if(['low','mid','high'].includes(cmd))return setBand(d,cmd,v<.5?(v-.5)*48:(v-.5)*24);
  setBand(d,cmd,cmd==='filter'?v*2-1:v);
}});

async function storagePanel(){
  panel('Stockage des stems','<p id="space">Calcul…</p><p>Supprimer les stems conserve le morceau original. Sa prochaine préparation nécessitera un nouveau calcul.</p><div id="storedTracks"></div>');
  const list=$('#storedTracks'),space=$('#space');
  const mb=n=>(n/1e6).toFixed(1)+' Mo';
  try{
    const keys=await bank(null,'getAllKeys'),seen=new Set();
    let total=0;
    for(const key of keys){
      if(!list.isConnected)return;
      if(key.startsWith('analysis510:'))continue;
      if(key.startsWith('partial:')){
        const id=key.slice(8).split(':').slice(0,-3).join(':');
        if(!seen.has(id)){
          seen.add(id);
          const btn=document.createElement('button');
          btn.textContent='Effacer la reprise · '+(library.find(t=>t.id===id)?.title||id.split('|')[0]);
          btn.onclick=async()=>{if(confirm('Effacer les segments temporaires de ce titre ?')){await clearPartial(id);storagePanel()}};
          list.append(btn);
        }
        continue;
      }
      const data=await bank(key,'get');
      if(!data?.parts)continue;
      const id=key.replace(/^(htdemucs|balanced):/,''),item=library.find(t=>t.id===id);
      const size=data.parts.flat().reduce((s,b)=>s+b.size,0);
      total+=size;
      const row=document.createElement('p'),remove=document.createElement('button');
      const name=item?.title||id.split('|')[0];
      row.textContent=name+' · '+(data.engine||'Local')+' · '+(data.format||'PCM 32')+' · '+mb(size)+' ';
      remove.textContent='Supprimer';
      remove.onclick=async()=>{
        if(!confirm('Supprimer ces stems pour '+name+' ?'))return;
        try{
          await bank(key,'delete');
          if(item){if(key===balancedKey(id))item.balanced=false;item.ht=!!await savedHT(id);if(item.kept)await remember(item)}
          if(list.isConnected)storagePanel();
        }catch{notify('Suppression impossible')}
      };
      row.append(remove);list.append(row);
      if(!data.format&&data.engine==='HTDemucs'&&!data.estimated&&data.parts.every(a=>a.length===2)){
        const convert=document.createElement('button');convert.textContent='Compresser';
        convert.onclick=async()=>{
          if(decks.some(d=>d.playing||d.worker))return notify('Mets les platines en pause.');
          if(!confirm('Remplacer cette copie par une version compressée ? Le fichier original reste intact.'))return;
          convert.disabled=remove.disabled=true;convert.textContent='Compression…';
          try{
            const raw=await bank(key,'get');
            const parts=await unpack(raw,{length:raw.parts[0][0].size/4,sampleRate:44100});
            const small=await compact(parts);
            if(!list.isConnected)return;
            await bank(key,'put',small);storagePanel();
          }catch{convert.disabled=remove.disabled=false;convert.textContent='Réessayer';notify('Compression impossible · copie conservée')}
        };
        row.append(convert);
      }
    }
    const estimate=await navigator.storage?.estimate?.().catch(()=>null);
    space.textContent='Stems · '+mb(total)+(estimate?.quota?' · Disponible estimé pour ce site · '+mb(Math.max(0,estimate.quota-estimate.usage)):'');
    if(!list.children.length)list.textContent='Aucun stem enregistré.';
  }catch{space.textContent='Stockage inaccessible'}
}

function prefs(){
  panel('Réglages',slider(decks[0],'master','Master',mix.master)+
    '<div class="row"><button id="grid">Grille rythmique</button><button id="remain">Temps restant</button></div>'+
    '<div class="row"><button id="center">Centrer le crossfader</button><button id="guide">Guide rapide</button></div>'+
    '<div class="row"><button id="rgb">Ondes RGB</button><button id="smart">Smart Sync</button></div>'+
    '<div class="row"><button id="midi">Contrôleur MIDI</button><button id="live">Mode Live</button></div>'+
    '<small>RGB · graves en rouge, médiums en turquoise, aigus en violet. Smart Sync ajuste progressivement la platine liée avec SYNC.</small>'+
    '<div class="row"><button id="headphones">Préécoute casque</button></div>'+
    '<div class="row"><button id="cut">Crossfader scratch</button></div>'+
    '<button id="stemMatch">Compensation des stems · +3 dB max</button>'+
    '<button id="manageStorage" >Stockage des stems</button>'+
    '<h3>Volume des morceaux</h3><button id="gainAuto">Normalisation · −14 LUFS</button>'+
    '<p id="measured"></p><label class="sliderRow"><span>Compression</span><input id="levelAmount" type="range" min="0" max="100" step="5" value="'+Math.round(mix.compression*100)+'"><output></output></label>'+
    '<small>La normalisation équilibre les titres après analyse. La compression rapproche les passages faibles et forts en préservant les silences. 0 % la désactive. Les faders restent manuels.</small>'+
    '<p>Flow DJ Pro · 5.17.0<br>'+mix.runtime+' · '+(mix.ctx?mix.ctx.sampleRate+' Hz':'Audio en attente')+'</p>'+
    '<small>Analyse A / B · '+decks.map(d=>d.wave?.engine||'—').join(' / ')+'</small>');
  $('#manageStorage').onclick=storagePanel;
  const match=$('#stemMatch');
  const updateMatch=()=>{toggle(match,mix.stemMatch);match.classList.toggle('selected',mix.stemMatch)};updateMatch();
  match.onclick=()=>{mix.stemMatch=!mix.stemMatch;persist('stemMatch',mix.stemMatch);updateMatch();decks.forEach(d=>d.applyParts())};
  const amount=$('#levelAmount'),auto=$('#gainAuto');
  function levels(){
    auto.classList.toggle('selected',mix.normalize);
    auto.setAttribute('aria-pressed',String(mix.normalize));
    auto.textContent='Normalisation · '+(mix.normalize?'−14 LUFS ✓':'OFF');
    amount.nextElementSibling.textContent=amount.value+' %';
    $('#measured').textContent=decks.map(d=>d.letter+' · '+(d.wave?.level!=null?d.wave.level.toFixed(1)+' LUFS'+(mix.normalize?' ('+(20*Math.log10(d.wave.gain)).toFixed(1)+' dB)':''):'—')).join('  /  ');
  }
  levels();
  $('#cut').classList.toggle('selected',mix.curve==='cut');
  auto.onclick=()=>{mix.normalize=!mix.normalize;persist('normalize59',mix.normalize);levels();decks.forEach(d=>d.balance())};
  amount.oninput=levels;
  amount.onchange=()=>{mix.compression=+amount.value/100;persist('compression59',mix.compression);levels();decks.forEach(d=>d.balance())};
  $('#cut').onclick=e=>{mix.curve=mix.curve==='cut'?'power':'cut';persist('curve',mix.curve);e.currentTarget.classList.toggle('selected',mix.curve==='cut');mix.apply()};
  $('#center').onclick=()=>{const el=$('[data-control=cross]');el.value=.5;param(el);notify('Crossfader centré')};
  $('#grid').classList.toggle('selected',grid);$('#remain').classList.toggle('selected',remaining);
  $('#grid').onclick=()=>{grid=!grid;dirty=true;$('#grid').classList.toggle('selected',grid)};
  $('#remain').onclick=()=>{remaining=!remaining;dirty=true;$('#remain').classList.toggle('selected',remaining)};
  $('#guide').onclick=guide;
  bindSmart();
  $('#midi').onclick=openMidi;
  $('#headphones').onclick=async()=>{
    panel('Préécoute casque','<p>Choisis une sortie distincte du master. Lance la platine à écouter et place le crossfader du côté opposé. La préécoute est prise avant le volume de voie.</p><select id="devicesOut" aria-label="Sortie casque"></select><div class="row"><button id="listenA">Écouter A</button><button id="listenB">Écouter B</button><button id="stopListen">Arrêter</button></div><small id="cueState"></small>');
    const sel=$('#devicesOut'),status=$('#cueState');
    $('#stopListen').onclick=()=>{stopCue(mix);status.textContent='Préécoute arrêtée'};
    if(mix.cueBus)status.textContent='Écoute · '+mix.cueBus.deck.letter;
    const buttons=[$('#listenA'),$('#listenB')];
    buttons.forEach(b=>b.disabled=true);
    try{
      if(!HTMLMediaElement.prototype.setSinkId)throw Error();
      const media=navigator.mediaDevices;
      const outputs=(await media.enumerateDevices()).filter(x=>x.kind==='audiooutput'&&x.deviceId&&x.deviceId!=='default');
      for(const device of outputs)sel.add(new Option(device.label||'Sortie '+(sel.length+1),device.deviceId));
      if(media.selectAudioOutput)sel.add(new Option('Choisir une autre sortie…','choose'));
      if(!sel.length)throw Error();
      buttons.forEach((b,i)=>{
        b.disabled=false;
        b.onclick=async()=>{
          try{
            const device=sel.value==='choose'?(await media.selectAudioOutput()).deviceId:sel.value;
            if(!device||device==='default')throw Error();
            await cue(mix,decks[i],device);status.textContent='Écoute · '+letters[i];
          }catch{status.textContent='Sortie casque indisponible.'}
        };
      });
    }catch{status.textContent='Aucune sortie distincte accessible dans ce navigateur.'}
  };
  $('#live').disabled=!wide.matches;
  $('#live').classList.toggle('selected',live&&wide.matches);
  $('#live').onclick=()=>{toggleLive();modal.close()};
  $('#rgb').classList.toggle('selected',rgb);
  $('#rgb').onclick=()=>{rgb=!rgb;persist('rgb',rgb);dirty=true;$('#rgb').classList.toggle('selected',rgb)};
}
function guide(){
  panel('Prendre les platines','<p><b>Premier mix.</b> Lance A, puis touche SYNC sur B et lance B. Glisse le crossfader de A vers B. Les démos sont en pause au neuvième temps pour laisser de la musique de chaque côté du repère central.</p>'+
    '<p><b>Ta musique.</b> Appuie sur la pochette ou glisse un fichier sur une platine en pause. La bibliothèque accepte plusieurs fichiers à la fois.</p>'+
    '<p><b>Repères.</b> Tourne le disque pour scratcher dans les deux sens. Glisse la forme d’onde pour te déplacer en silence. À l’arrêt, CUE mémorise la position. Pendant la lecture, CUE y ramène la piste en pause. Touche un pad vide pour placer un Hot Cue et maintiens-le pour l’effacer.</p>'+
    '<p><b>Tempo.</b> Appuie sur le BPM pour ajuster la grille. SYNC adapte le tempo et cale la phase si l’autre piste joue. Il faut parfois corriger le calage à l’oreille. Le bouton Q active la quantification.</p>'+
    '<p><b>Effets.</b> Touche FX dans les pads pour activer ou couper un effet. Touche Stems pour séparer ou importer les pistes, puis de nouveau pour revenir au mix original. Le bouton FX du menu ouvre le filtre, l’écho et la réverbération. Sur ordinateur, glisse les boutons rotatifs verticalement et double-clique pour les réinitialiser.</p>'+
    '<p><b>Sampler.</b> Choisis un pad vide et capture un passage à la tête de lecture ou importe un extrait. Maintiens un pad rempli pour le modifier.</p>'+
    '<p><b>FX.</b> Glisse verticalement sur un pad pour doser l’effet. Tout OFF coupe les effets de la platine.</p>'+
    '<p><b>Accords.</b> Le code près du titre indique la tonalité estimée en lecture. Touche-le pour la corriger. Dans Musique, les filtres Accord A et B comparent cette tonalité aux titres analysés à vitesse normale.</p>'+
    '<p><b>Enregistrement.</b> Appuie sur REC pour commencer puis à nouveau pour terminer. Sauvegarde le fichier avant de quitter la page.</p>'+
    '<small>Clavier · A et L pour la lecture, S et K pour les repères, espace pour lancer ou arrêter les deux pistes.</small>');
}
function recordingPanel(track){
  panel('Ton mix','<audio controls></audio><p>'+track.name+'</p><div class="row"><a class="primary">Télécharger le mix</a></div><small>Les enregistrements restent dans la bibliothèque jusqu’à la fermeture ou l’actualisation de la page.</small>');
  const a=$('a',body);a.href=$('audio',body).src=track.url;a.download=track.name;
  if(navigator.canShare?.({files:[track.file]})){
    const b=document.createElement('button');b.textContent='Partager';
    b.onclick=()=>navigator.share({files:[track.file]}).catch(()=>{});
    a.parentElement.append(b);
  }
}
async function record(){
  const b=$('.record');
  if(rec?.state==='recording'){rec.stop();b.disabled=true;return}
  b.disabled=true;
  const reset=()=>{
    b.classList.remove('busy');b.disabled=false;rec=null;$('time',b).textContent='00:00';
    b.setAttribute('aria-label','Enregistrer le mix');
  };
  try{
    await mix.start();
    rec=mix.record((blob,ext)=>{
      reset();
      const name='Flow-mix-'+new Date().toISOString().slice(0,19).replaceAll(':','-')+'.'+ext;
      const track={name,url:URL.createObjectURL(blob),file:new File([blob],name,{type:blob.type})};
      session.push(track);recordingPanel(track);
    },msg=>{reset();notify(msg)});
    recStart=performance.now();b.disabled=false;b.classList.add('busy');b.setAttribute('aria-label','Arrêter et écouter le mix');
  }catch(e){reset();notify(e.message)}
}
async function run(action,d){
  switch(action){
    case 'decks':modal.close();return;
    case 'library':return showLibrary();
    case 'load':return d.playing?notify('Mets la platine en pause pour changer de morceau.'):d.file.click();
    case 'record':return record();
    case 'close':return modal.close();
    case 'settings':return prefs();
    case 'help':return guide();
    case 'zoomIn':case 'zoomOut':
      zoom=clamp(zoom*(action==='zoomIn'?1.5:1/1.5),.44,5);dirty=true;
      return notify('Zoom × '+zoom.toFixed(1));
    case 'expand':
      try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
      catch{notify('Plein écran indisponible.')}
      return;
    case 'bpm':case 'pitchEdit':return tempoPanel(d);
    case 'effects':case 'loopEdit':return effects(d);
    case 'eq':return eqPanel(d);
    case 'stems':{
      const manage=!d.parts;
      d.mode='stems';refresh(d);
      if(manage&&!d.worker)return openStems(d);
      return;
    }
    case 'key':return keyPanel(d);
    case 'live':return toggleLive();
    case 'fxpads':d.fxAlt=d.mode==='fxpads'&&!d.fxAlt;d.mode=action;break;
    case 'hot':case 'sampler':case 'loops':d.mode=action;break;
    case 'bank':d.bank=d.bank?0:4;break;
    case 'slower':case 'faster':return setSpeed(d,d.rate+(action==='slower'?-.001:.001));
    case 'pitchReset':return setSpeed(d,1);
    case 'play':
      if(!d.buffer)return notify('Charge un morceau sur '+d.letter+'.');
      if(d.loading)return notify('Chargement en cours…');
      if(d.playing)d.stop();
      else{
        await mix.start();
        d.go(d.link?d.aligned(d.position()):d.position(),true);
      }
      break;
    case 'cue':
      if(!d.buffer)return;
      if(d.playing)d.go(d.cue,false);
      else{d.cue=d.beatAt(d.position());save(d);notify('CUE '+d.letter+' · '+timecode(d.cue))}
      break;
    case 'sync':
      if(d.link){if(smart&&d.partner.bpm)d.speed(d.partner.rate*d.partner.bpm/d.bpm);d.link=false;notify('SYNC désactivé · tempo conservé')}
      else if(!d.sync())notify('Vérifie les deux BPM et leur écart avant de synchroniser.');
      else{refresh(d.partner);notify(d.letter+' calée sur '+d.partner.letter+' · '+(d.bpm*d.rate).toFixed(1)+' BPM')}
      break;
    case 'loop':return setLoop(d,d.beats);
    case 'half':case 'double':return setLoop(d,clamp(d.beats*(action==='half'?.5:2),.25,32),true);
    case 'quant':d.quant=!d.quant;notify(d.quant?'Quantification activée':'Quantification désactivée');break;
    default:return;
  }
  refresh(d);
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-action]');
  if(b)run(b.dataset.action,uiFor(b)).catch(error=>notify(error.message));

});
document.addEventListener('keydown',async e=>{
  if(modal.open||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,select,textarea'))return;
  const keys={KeyA:['play',0],KeyL:['play',1],KeyS:['cue',0],KeyK:['cue',1]};
  if(keys[e.code]){
    const [op,i]=keys[e.code];e.preventDefault();await run(op,decks[i]);
  }else if(e.code==='Space'&&!e.target.matches('button')){
    e.preventDefault();
    const on=decks.some(d=>d.playing);
    await mix.start();
    for(const d of decks)if(d.buffer&&d.playing===on)await run('play',d);
  }
});
function size(){
  for(const el of $$('input.vertical'))el.style.setProperty('--width',el.parentElement.clientHeight+'px');
  $$('#board canvas').forEach(resize);
  decks.forEach(refresh);
  // Resizing clears canvas pixels. Paint within the same resize callback
  // so WebKit never presents a blank waveform during orientation changes.
  draw();
}
function draw(){
  for(const d of decks){
    if(d.lastExit!==!!d.exitEcho){d.lastExit=!!d.exitEcho;refresh(d)}
    const changed=d.wasPlaying!==d.playing;
    if(changed){
      d.wasPlaying=d.playing;
      d.playEl.classList.toggle('on',d.playing);
      d.playEl.setAttribute('aria-label',(d.playing?'Pause':'Lecture')+' platine '+d.letter);
      toggle($('.sync',d.root),d.link);
    }
    if(d.level){
      const db=Math.round(100-100*d.level.read());
      if(db!==d.lastLevel){d.meter.style.height=db+'%';d.mobileMeter.style.height=db+'%';d.lastLevel=db}
    }
    if(!(dirty||d.playing||changed))continue;
    const p=d.position(),t=remaining?d.duration-p:p;
    d.clock.textContent=(remaining?'−':'')+timecode(t)+'.'+Math.floor(t*10)%10;
    d.rotor.style.transform='rotate('+(p*200)+'deg)';
    d.disc.setAttribute('aria-valuenow',Math.round(p/(d.duration||1)*100));
    paint(d.over,d,p,zoom,grid,true,rgb);paint(d.waveform,d,p,zoom,grid,false,rgb);
  }
  dirty=false;
  if(rec)$('.record time').textContent=timecode((performance.now()-recStart)/1000);
}
let nextCheck=0;
function render(time=0){
  if(time>nextCheck){
    nextCheck=time+120;
    const [a,b]=decks;
    if(smart)for(const d of decks)if(d.follow()){
      refresh(d);updateKey(d.partner);
    }
    const meter=$('#phaseMeter');
    meter.hidden=!(a.playing&&b.playing&&a.period&&b.period);
    if(!meter.hidden){
      const delta=phaseError(b,b.now);
      meter.style.setProperty('--pos',50+delta*96+'%');
      meter.classList.toggle('aligned',Math.abs(delta)<.035);
      $('output',meter).textContent=(delta>0?'+':'')+Math.round(delta*a.period/a.rate*1000)+' ms';
    }
  }
  draw();
  requestAnimationFrame(render);
}
let selected=0;
function selectDeck(i){
  selected=i;
  decks.forEach((d,j)=>d.root.classList.toggle('focus',j===i));
  $$('.padbar [data-deck]').forEach((b,j)=>b.classList.toggle('selected',j===i));
  $('.dock').className='dock '+letters[i];
  $('.padbar').className='padbar '+letters[i];
}
const bar=document.createElement('div');
bar.className='padbar';
bar.innerHTML='<strong>PADS</strong><button data-deck="0">DECK 1</button><button data-deck="1">DECK 2</button><button aria-label="Effacer un repère" id="erase">'+icon('trash')+'</button>';
$('.console').append(bar);
bar.querySelectorAll('[data-deck]').forEach(b=>b.onclick=()=>selectDeck(+b.dataset.deck));
$('#samplePanic').onclick=()=>{
  decks.forEach(d=>{d.samples.forEach(halt);refresh(d)});
};
$('#erase').onclick=()=>{
  const d=decks[selected];
  panel('Effacer un Hot Cue · '+(selected+1),'<div class="row">'+d.cues.map((t,i)=>'<button '+(t==null?'disabled':'')+' data-index="'+i+'">'+(i+1)+'</button>').join('')+'</div>',d);
  $$('button',body).forEach(b=>b.onclick=()=>{d.mode='hot';usePad(d,+b.dataset.index,true);modal.close()});
};
const dock=document.createElement('div');
dock.className='dock';
dock.innerHTML=['Pads','Mixeur','Tempo','FX','Musique'].map((t,i)=>'<button>'+icon(['grid','mixer','tempo','fx','music'][i])+t+'</button>').join('');
$('#board').append(dock);
$$('button',dock).forEach((b,i)=>b.onclick=()=>[d=>{d.mode='hot';refresh(d)},eqPanel,tempoPanel,d=>{if(d.mode==='fxpads')effects(d);else run('fxpads',d)},showLibrary][i](decks[selected]));
for(const d of decks){
  const w=$('.wave.'+letters[d.i]);
  $('b',w).textContent=d.i+1;
  w.insertAdjacentHTML('afterbegin','<span class="waveTitle"></span>');
}
$('.actions').insertAdjacentHTML('afterbegin','<button class="quickAdd" aria-label="Ajouter un morceau">'+icon('plus')+'</button>');
$('.quickAdd').onclick=()=>run('load',decks[selected]);
decks.forEach(initDeck);
applyLive();
selectDeck(0);
if(!document.fullscreenEnabled)$('.expand').hidden=true;
new ResizeObserver(size).observe($('#board'));
mobile.addEventListener('change',size);
size();render();
$('#state').textContent='Audio local';
mix.rust().then(()=>$('#state').textContent=mix.runtime);
decks.forEach((d,i)=>load(d,demos[i]));
if('serviceWorker' in navigator&&window.isSecureContext){
  navigator.serviceWorker.register('./sw.js').then(reg=>{
    const notice=()=>notify('Mise à jour prête. Ferme les onglets Flow DJ et rouvre l’application.');
    if(reg.waiting)notice();
    reg.addEventListener('updatefound',()=>{
      const worker=reg.installing;
      worker?.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)notice()});
    });
  }).catch(()=>{});
}
