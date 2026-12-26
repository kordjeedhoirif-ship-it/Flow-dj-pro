import { Mixer, clamp } from './engine.js';
import { analyze } from './analyze.js';
import { timecode, span, resize, paint, pads } from './display.js';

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
  try{localStorage.setItem('flow3:'+d.item.id,JSON.stringify({cues:d.cues,cue:d.cue,bpm:d.bpm,offset:d.offset}))}catch{}
}
function restore(item){
  try{return JSON.parse(localStorage.getItem('flow3:'+item.id))}catch{return null}
}
function refresh(d){
  const {root,head}=d;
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
  d.padEls.forEach((b,j)=>{
    const i=j;
    if(i>7)return;
    const value=d.cues[i], hot=d.mode==='hot',stem=d.mode==='stems',fxMode=d.mode==='fxpads';
    b.dataset.index=i;
    b.classList.toggle('named',stem||fxMode);
    b.style.setProperty('--pad',stem?pads[i%4]:hot||fxMode?pads[i]:'var(--c)');
    const on=hot?value!=null:fxMode?fxOn(d,i):stem?!!d.parts&&(i<4?(d.solo<0?d.enabled[i]:d.solo===i):d.solo===i-4):!!d.loop&&d.beats===loops[i];
    b.classList.toggle('set',on);
    const label=stem?names[i%4]:fxMode?fx[i]:hot?i+1:loops[i];
    const sub=stem?(i>=4?'SOLO':!d.parts?'Charger':on?'ON':'OFF'):hot&&value!=null?timecode(value):'';
    b.innerHTML='<span>'+label+'</span>'+(sub?'<small>'+sub+'</small>':'');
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
async function load(d,item){
  if(d.playing){notify('Mets la platine '+d.letter+' en pause avant de changer de titre.');return}
  const job=++d.job;
  d.loading=true;
  refresh(d);
  try{
    let bytes;
    if(item.file)bytes=await item.file.arrayBuffer();
    else{
      const response=await fetch('./media/'+item.id+'.mp3');
      if(!response.ok)throw Error('demo');
      bytes=await response.arrayBuffer();
    }
    if(job!==d.job)return;
    const decoder=new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(2,1,44100);
    const decoded=await decoder.decodeAudioData(bytes);
    if(job!==d.job)return;
    if(d.playing){notify('Chargement annulé pour préserver la lecture.');return}
    const saved=restore(item);
    d.load(decoded);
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
    $('#note').textContent=decks.some(x=>x.item?.file)?'Maintiens un pad pour effacer son repère.':'Démo · Charge tes morceaux avec le bouton +';
    try{
      const data=await analyze(decoded);
      if(job!==d.job)return;
      d.wave=data;
      if(!d.bpm&&data.bpm){
        d.bpm=+data.bpm.toFixed(2);d.offset=data.offset;
        d.update();
      }
      item.detected=d.bpm;
      if(!d.bpm)notify('Tempo incertain sur '+d.letter+' · touche BPM pour le régler.');
    }catch{notify('Analyse indisponible. Tu peux lire le titre et saisir son tempo.')}
  }catch{
    if(job===d.job)notify(item.file?'Fichier illisible. Essaie un MP3 ou un WAV plus court.':'Démo indisponible. Ajoute un morceau avec +.');
  }finally{if(job===d.job){d.loading=d.analyzing=false;refresh(d)}}
}
function setSpeed(d,rate){
  d.link=false;
  d.speed(rate);
  if(d.partner.link&&!d.partner.sync())d.partner.link=false;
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
  d.job=0;d.mode='hot';d.bank=0;
  d.file.onchange=()=>{
    if(d.file.files[0])load(d,itemFrom(d.file.files[0]));
    d.file.value='';
  };
  for(const el of [head,root,d.waveform]){
    el.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'};
    el.ondrop=e=>{
      e.preventDefault();
      const items=Array.from(e.dataTransfer.files).map(itemFrom);
      if(items[0])load(d,items[0]);
    };
  }
  $('.modes select',root).onchange=e=>{d.mode=e.target.value;refresh(d)};
  d.padEls.forEach(b=>{
    let clear,long=false;
    b.oncontextmenu=e=>e.preventDefault();
    b.onpointerdown=e=>{
      b.setPointerCapture(e.pointerId);long=false;
      if(d.mode==='hot')clear=setTimeout(()=>{
        long=true;usePad(d,+b.dataset.index,true);
      },550);
    };
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>clearTimeout(clear);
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
  for(const el of [d.disc,d.over,d.waveform]){
    let pos,angle,x,was,rect,last,heard;
    const radians=e=>Math.atan2(e.clientY-rect.top-rect.height/2,e.clientX-rect.left-rect.width/2);
    function follow(e){
      if(!d.buffer)return;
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
      d.stop();follow(e);
    },follow,()=>{if(was)d.go(pos,true);refresh(d)});
  }
  refresh(d);
}
const names=['Voix','Drums','Basse','Instru'];
const fx=['Écho ¼','Écho ½','Écho 1','Réverb','Passe-bas','Passe-haut','Dub','Tout OFF'];
function fxOn(d,i){
  return i<3?!!d.echo&&d.echoTime===[.25,.5,1][i]:[d.reverb>0,d.filter<0,d.filter>0,!!d.echo&&!!d.reverb&&d.filter<0,false][i-3];
}
function pressFX(d,i){
  const on=fxOn(d,i);
  if(i<3){d.echoTime=[.25,.5,1][i];d.echo=on?0:.53}
  if(i===3)d.reverb=on?0:.48;
  if(i===4||i===5)d.filter=on?0:i===4?-.7:.66;
  if(i===6&&!on){d.echoTime=.75;d.echo=.55;d.reverb=.36;d.filter=-.4}
  if(i===7||i===6&&on)d.echo=d.reverb=d.filter=0;
  setBand(d,'filter',d.filter);
}
function stemPanel(d){
  const buf=d.buffer;
  if(!buf)return notify('Charge un morceau.');
  const ready=!!d.parts;
  panel('Stems · '+d.letter,
    '<p>Voix, batterie, basse et autres instruments. Rangée du haut pour activer ou couper, rangée du bas pour écouter en solo.</p>'+
    (ready?'<div class="row"><button id="resumeParts">Afficher les pads</button><button id="original">Mix original</button></div>':'')+
    '<h3>Estimation locale</h3><p>Filtrage du centre stéréo, des fréquences et des attaques. Les instruments peuvent se mélanger à la voix. Sans IA, jusqu’à 6 minutes.</p>'+
    '<button id="estimate" '+(buf.duration>360?'disabled':'')+'>Séparer ce titre</button>'+
    '<h3>Importer les 4 pistes séparées</h3><p>Même départ et même durée que le titre chargé. Utilise des WAV alignés.</p>'+
    names.map(n=>'<label class="stemFile">'+n+'<input type="file" accept="audio/*"></label>').join('')+
    '<button id="combine">Charger les pistes</button><p role="status"></p>',d);
  const info=$('[role=status]',body);
  const install=(parts,estimated)=>{
    if(buf!==d.buffer)return;
    d.parts=parts;d.estimated=estimated;d.solo=-1;d.enabled.fill(true);
    if(d.playing)d.go(d.position(),true);
    d.mode=parts?'stems':'hot';refresh(d);
    if(info.isConnected)modal.close();
  };
  if(ready){
    $('#resumeParts').onclick=()=>modal.close();
    $('#original').onclick=()=>install(null,false);
  }
  const busy=()=>{info.textContent='Préparation…';$$('button',body).forEach(b=>b.disabled=true)};
  const fail=msg=>{info.textContent=msg;$$('button',body).forEach(b=>b.disabled=false);d.worker?.terminate();d.worker=null};
  $('#estimate').onclick=()=>{
    busy();
    try{
      const worker=d.worker=new Worker('./stems.js',{type:'module'});
      modal.addEventListener('close',()=>{
        if(d.worker===worker){worker.terminate();d.worker=null}
      },{once:true});
      worker.onerror=()=>fail('Analyse impossible sur cet appareil.');
      worker.onmessage=({data})=>{
        if(buf!==d.buffer)return;
        worker.terminate();d.worker=null;
        try{
          const parts=data.map(a=>{
            const b=new AudioBuffer({length:a.length,numberOfChannels:1,sampleRate:buf.sampleRate});
            b.copyToChannel(a,0);return b;
          });
          install([...parts,buf],true);
        }catch{fail('Mémoire insuffisante. Essaie un titre plus court.')}
      };
      const l=buf.getChannelData(0).slice(),r=buf.getChannelData(buf.numberOfChannels-1).slice();
      worker.postMessage([l,r,buf.sampleRate],[l.buffer,r.buffer]);
    }catch{fail('Analyse indisponible.')}
  };
  $('#combine').onclick=async()=>{
    const files=$$('input',body).map(b=>b.files[0]);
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
      install(parts,false);
    }catch{fail('Import impossible. Vérifie le format et la mémoire disponible.')}
  };
}

function usePad(d,i,erase=false){
  if(!d.buffer)return notify('Charge un morceau.');
  if(d.mode==='hot'){
    if(erase){
      d.cues[i]=null;notify('Repère '+(i+1)+' effacé');
    }else if(d.cues[i]==null)d.cues[i]=d.beatAt(d.position());
    else d.go(d.cues[i]);
    save(d);
  }else if(d.mode==='fxpads')return pressFX(d,i);
  else if(d.mode==='stems'){
    if(!d.parts)return stemPanel(d);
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
function showLibrary(){
  panel('Bibliothèque','<button id="add" class="primary">'+icon('plus')+' Importer des fichiers</button><input id="files" type="file" accept="audio/*,.wav,.mp3,.m4a,.flac,.aiff" multiple hidden><input type="search" placeholder="Rechercher un morceau" aria-label="Recherche"><div id="list"></div><p>Les fichiers restent sur cet appareil. La liste est conservée pendant la session. Les repères sont mémorisés pour la prochaine importation.</p><div id="recordings"></div>');
  const search=$('input[type=search]',body);
  function paintList(){
    const list=$('#list');
    list.replaceChildren();
    library.filter(t=>(t.title+' '+t.artist).toLowerCase().includes(search.value.toLowerCase())).forEach(t=>{
      const row=document.createElement('div');row.className='trackItem';
      row.innerHTML='<div><strong></strong><small></small></div>';
      $('strong',row).textContent=t.title;
      $('small',row).textContent=t.artist+(t.detected||t.bpm?' · '+(t.detected||t.bpm)+' BPM':'');
      decks.forEach(d=>{
        const b=document.createElement('button');b.textContent=d.letter;b.className=d.letter;
        b.ariaLabel='Charger '+t.title+' sur '+d.letter;
        b.onclick=()=>{modal.close();load(d,t)};
        row.append(b);
      });
      list.append(row);
    });
    if(!list.children.length)list.textContent='Aucun résultat';
  }
  $('#add').onclick=()=>$('#files').click();
  $('#files').onchange=e=>{Array.from(e.target.files).forEach(itemFrom);search.value='';e.target.value='';paintList()};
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
function effects(d){
  panel('Effets et boucles · '+d.letter,
    slider(d,'filter','Filtre',d.filter,-1)+slider(d,'echo','Écho',d.echo)+
    '<div class="row">'+[.25,.5,1].map((t,i)=>'<button data-delay="'+t+'" class="'+(t===d.echoTime?'selected':'')+'">'+['¼','½','1'][i]+' temps</button>').join('')+'</div>'+
    slider(d,'reverb','Réverb.',d.reverb)+'<button id="fxreset">Couper les effets</button>'+
    '<h3>Boucle en temps</h3><div class="row"><button id="shorter">÷ 2</button><button id="enableLoop"></button><button id="longer">× 2</button></div><div class="row"><button id="q">Quantification</button><button id="switch">Égaliseur</button></div><small>La quantification rapproche les nouveaux repères et le début des boucles du temps le plus proche.</small>',d);
  const draw=()=>{
    $('#enableLoop').textContent=(d.loop?'Couper · ':'Activer · ')+d.beats;
    $('#enableLoop').classList.toggle('selected',!!d.loop);
    $('#q').classList.toggle('selected',d.quant);
  };
  draw();
  $('#fxreset').onclick=()=>{for(const k of ['filter','echo','reverb'])setBand(d,k,0);effects(d)};
  $('#q').onclick=()=>{d.quant=!d.quant;draw();refresh(d)};
  $('#switch').onclick=()=>eqPanel(d);
  for(const [id,n] of [['shorter',.5],['longer',2],['enableLoop',1]])$('#'+id).onclick=()=>{
    setLoop(d,clamp(d.beats*n,.25,32),n!==1);
    if($('#enableLoop'))draw();
  };
  for(const b of $$('[data-delay]'))b.onclick=()=>{
    d.echoTime=+b.dataset.delay;d.update();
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
    '<div class="row"><button id="keylock">Key Lock</button></div>'+
    '<div class="row"><button id="normal">Vitesse originale</button><button id="resetgrid">BPM détecté</button></div>'+
    '<h3>Tempo original du fichier</h3><div class="row"><input aria-label="BPM original" id="base" type="number" step=".01" min="35" max="300" value="'+(d.bpm||'')+'"><button id="tap">Tap BPM</button><button id="validate" class="primary">Appliquer</button></div>'+
    '<div class="row"><button id="regrid">Fixer un temps ici</button><button id="offsetminus">−10 ms</button><button id="offsetplus">+10 ms</button></div>'+
    '<small id="phase"></small><p>Appuie au moins quatre fois sur Tap BPM en rythme, puis applique la valeur. Active Key Lock pour conserver la tonalité lorsque le tempo change. Des artefacts sont possibles aux vitesses extrêmes.</p>',d);
  const lock=$('#keylock');
  function showLock(){
    lock.classList.toggle('selected',!!d.locked);
    lock.textContent='Key Lock · '+(d.locked?'activé':'désactivé');
    lock.setAttribute('aria-pressed',String(!!d.locked));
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
  const label=()=>$('#phase').textContent='Décalage de grille · '+Math.round(d.offset*1000)+' ms';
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
    d.item.detected=d.bpm;d.update();save(d);refresh(d);refresh(d.partner);base.value=d.bpm;label();
    return true;
  }
  $('#validate').onclick=()=>{if(gridValue(+base.value,d.offset))modal.close()};
  $('#resetgrid').onclick=()=>gridValue(d.item.bpm||d.wave?.bpm||0,d.item.offset??d.wave?.offset??0);
  $('#regrid').onclick=()=>gridValue(+base.value,d.position());
  $('#offsetminus').onclick=()=>gridValue(+base.value,d.offset-.01);
  $('#offsetplus').onclick=()=>gridValue(+base.value,d.offset+.01);
}
function prefs(){
  panel('Réglages',slider(decks[0],'master','Master',mix.master)+
    '<div class="row"><button id="grid">Grille rythmique</button><button id="remain">Temps restant</button></div>'+
    '<div class="row"><button id="center">Centrer le crossfader</button><button id="guide">Guide rapide</button></div>'+
    '<p>Flow DJ Pro · 3.1<br>'+mix.runtime+' · '+(mix.ctx?mix.ctx.sampleRate+' Hz':'Audio en attente')+'</p>'+
    '<small>Analyse A / B · '+decks.map(d=>d.wave?.engine||'—').join(' / ')+'</small>');
  $('#center').onclick=()=>{const el=$('[data-control=cross]');el.value=.5;param(el);notify('Crossfader centré')};
  $('#grid').classList.toggle('selected',grid);$('#remain').classList.toggle('selected',remaining);
  $('#grid').onclick=()=>{grid=!grid;dirty=true;$('#grid').classList.toggle('selected',grid)};
  $('#remain').onclick=()=>{remaining=!remaining;dirty=true;$('#remain').classList.toggle('selected',remaining)};
  $('#guide').onclick=guide;
}
function guide(){
  panel('Prendre les platines','<p><b>Premier mix.</b> Lance A, puis touche SYNC sur B et lance B. Glisse le crossfader de A vers B. Les démos sont en pause au neuvième temps pour laisser de la musique de chaque côté du repère central.</p>'+
    '<p><b>Ta musique.</b> Appuie sur la pochette ou glisse un fichier sur une platine en pause. La bibliothèque accepte plusieurs fichiers à la fois.</p>'+
    '<p><b>Repères.</b> Tourne le disque pour scratcher dans les deux sens. Glisse la forme d’onde pour te déplacer en silence. À l’arrêt, CUE mémorise la position. Pendant la lecture, CUE y ramène la piste en pause. Touche un pad vide pour placer un Hot Cue et maintiens-le pour l’effacer.</p>'+
    '<p><b>Tempo.</b> Appuie sur le BPM pour ajuster la grille. SYNC adapte le tempo et cale la phase si l’autre piste joue. Il faut parfois corriger le calage à l’oreille. Le bouton Q active la quantification.</p>'+
    '<p><b>Effets.</b> Touche FX dans les pads pour activer ou couper un effet. Touche Stems pour séparer ou importer les pistes, puis de nouveau pour revenir au mix original. Le bouton FX du menu ouvre le filtre, l’écho et la réverbération. Sur ordinateur, glisse les boutons rotatifs verticalement et double-clique pour les réinitialiser.</p>'+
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
      const manage=d.mode==='stems'||!d.parts;
      d.mode='stems';refresh(d);
      if(manage&&!d.worker)stemPanel(d);
      return;
    }
    case 'hot':case 'fxpads':case 'loops':d.mode=action;break;
    case 'bank':d.bank=d.bank?0:4;break;
    case 'slower':case 'faster':return setSpeed(d,d.rate+(action==='slower'?-.001:.001));
    case 'pitchReset':return setSpeed(d,1);
    case 'play':
      if(!d.buffer)return notify('Charge un morceau sur '+d.letter+'.');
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
      if(d.link){d.link=false;notify('SYNC désactivé · tempo conservé')}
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
  $$('canvas').forEach(resize);
  decks.forEach(refresh);
  // Resizing clears canvas pixels. Paint within the same resize callback
  // so WebKit never presents a blank waveform during orientation changes.
  draw();
}
function draw(){
  for(const d of decks){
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
    paint(d.over,d,p,zoom,grid,true);paint(d.waveform,d,p,zoom,grid);
  }
  dirty=false;
  if(rec)$('.record time').textContent=timecode((performance.now()-recStart)/1000);
}
function render(){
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
$('#erase').onclick=()=>{
  const d=decks[selected];
  panel('Effacer un Hot Cue · '+(selected+1),'<div class="row">'+d.cues.map((t,i)=>'<button '+(t==null?'disabled':'')+' data-index="'+i+'">'+(i+1)+'</button>').join('')+'</div>',d);
  $$('button',body).forEach(b=>b.onclick=()=>{d.mode='hot';usePad(d,+b.dataset.index,true);modal.close()});
};
const dock=document.createElement('div');
dock.className='dock';
dock.innerHTML=['Pads','Mixeur','Tempo','FX','Musique'].map((t,i)=>'<button>'+icon(['grid','mixer','tempo','fx','music'][i])+t+'</button>').join('');
$('#board').append(dock);
$$('button',dock).forEach((b,i)=>b.onclick=()=>[d=>{d.mode='hot';refresh(d)},eqPanel,tempoPanel,effects,showLibrary][i](decks[selected]));
for(const d of decks){
  const w=$('.wave.'+letters[d.i]);
  $('b',w).textContent=d.i+1;
  w.insertAdjacentHTML('afterbegin','<span class="waveTitle"></span>');
}
$('.actions').insertAdjacentHTML('afterbegin','<button class="quickAdd" aria-label="Ajouter un morceau">'+icon('plus')+'</button>');
$('.quickAdd').onclick=()=>run('load',decks[selected]);
decks.forEach(initDeck);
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
