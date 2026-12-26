const controls=['cross','master','filter','vol','tempo','echo','reverb','low','mid','high'];
const setting='flow4.midi';
export function message(bytes){
  if(!bytes||bytes.length<3)return null;
  const [status,id,value]=bytes,type=status&240;
  if(type!==176&&type!==144||type===144&&!value)return null;
  return {id:(type===176?'CC':'Note')+' '+id+' · ch '+(1+(status&15)),value,cc:type===176};
}
export function midiLearn({panel,body,modal,notify,invoke,start}){
  let access,armed=null,bindings={},connected=false;
  try{bindings=JSON.parse(localStorage.getItem(setting))||{}}catch{}
  const persist=()=>{try{localStorage.setItem(setting,JSON.stringify(bindings))}catch{}};
  const targets=[['cross','Crossfader'],['master','Master']];
  for(const letter of ['A','B']){
    for(const [cmd,name] of Object.entries({play:'Lecture',cue:'Cue',sync:'Sync',loop:'Boucle',
        vol:'Volume',tempo:'Tempo',filter:'Filtre',echo:'Écho',reverb:'Réverb',low:'Graves',mid:'Médiums',high:'Aigus',
        hot:'Hot Cues',fxpads:'FX',loops:'Loops',sampler:'Sampler'})){
      targets.push([letter+'-'+cmd,letter+' · '+name]);
    }
    for(let i=0;i<8;i++)targets.push([letter+'-pad'+i,letter+' · Pad '+(i+1)]);
  }
  function incoming(event){
    const msg=message(event.data);
    if(!msg||!connected)return;
    const id=JSON.stringify([event.target.manufacturer,event.target.name,msg.id]);
    if(armed&&modal.open&&body.querySelector('#learn')){
      if(controls.includes(armed.split('-').at(-1))&&!msg.cc)return notify('Utilise un potentiomètre MIDI CC.');
      for(const key in bindings)if(bindings[key]===armed)delete bindings[key];
      bindings[id]=armed;armed=null;persist();render();return;
    }
    const target=bindings[id];
    if(!targets.some(([cmd])=>cmd===target))return;
    const continuous=controls.includes(target.split('-').at(-1));
    if(!continuous&&msg.cc&&msg.value<64)return;
    if(modal.open&&body.querySelector('#learn'))return;
    invoke(target,msg.value/127).catch(e=>notify(e.message));
  }
  function connect(){
    for(const port of access.inputs.values())port.onmidimessage=connected?incoming:null;
    if(body.querySelector('#learn'))render();
  }
  function render(){
    const selected=body.querySelector('#target')?.value;
    panel('Contrôleur MIDI','<p id="devices"></p><div class="row"><button id="enable"></button></div>'+
      '<h3>Associer une commande</h3><select id="target" aria-label="Commande DJ"></select>'+
      '<div class="row"><button id="learn" class="primary"></button></div><div id="maps"></div>'+
      '<small>Notes et contrôleurs CC absolus. Les associations restent dans ce navigateur. Aucune commande n’est envoyée au matériel.</small>');
    const $=s=>body.querySelector(s);
    $('#devices').textContent=!navigator.requestMIDIAccess?'Accès MIDI indisponible dans ce navigateur.':
      connected?Array.from(access.inputs.values(),p=>p.name).join(' · ')||'Branche un contrôleur MIDI.':'Branche ton contrôleur puis active le MIDI.';
    const enable=$('#enable');
    enable.disabled=!navigator.requestMIDIAccess;
    enable.textContent=connected?'Désactiver le MIDI':'Activer le MIDI';
    enable.onclick=async()=>{
      armed=null;
      if(connected){connected=false;access.onstatechange=null;connect();return}
      enable.disabled=true;
      try{
        const audio=start();
        const results=await Promise.all([audio,navigator.requestMIDIAccess({sysex:false})]);
        access=results[1];connected=true;access.onstatechange=connect;connect();
      }catch{notify('MIDI indisponible. Vérifie les autorisations du navigateur.');enable.disabled=false}
    };
    const sel=$('#target');
    for(const [id,name] of targets)sel.add(new Option(name,id));
    if(selected)sel.value=selected;
    sel.disabled=!!armed;
    $('#learn').textContent=armed?'En attente du geste · Annuler':'Associer puis bouger la commande';
    $('#learn').disabled=!connected||!access.inputs.size;
    $('#learn').onclick=()=>{armed=armed?null:sel.value;render()};
    for(const [id,cmd] of Object.entries(bindings)){
      const target=targets.find(t=>t[0]===cmd);if(!target)continue;
      const row=document.createElement('div'),b=document.createElement('button');
      row.className='row';row.textContent=target[1]+' · '+JSON.parse(id)[2];
      b.textContent='Retirer';b.onclick=()=>{delete bindings[id];persist();render()};
      row.append(b);$('#maps').append(row);
    }
  }
  modal.addEventListener('close',()=>{armed=null});
  return ()=>{armed=null;render()};
}
