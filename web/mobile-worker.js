// The npm archive stays on the device. Only read the pinned model payload.
const url='https://registry.npmjs.org/demucs/-/demucs-1.0.0.tgz';
const status=message=>postMessage({message});
let model,separateTracks,rust;
async function init(compact){
  status('Chargement du moteur…');
  const ort=await import('./mobile/ort.wasm.bundle.min.mjs');
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths=new URL('./mobile/',location.href).href;
  const {ONNXHTDemucs}=await import('./mobile/onnx-htdemucs.js');
  ({separateTracks}=await import('./mobile/apply.js'));
  let cache,archive;
  try{cache=await caches.open('flow-model-v1');archive=await cache.match(url)}catch{}
  const saved=!!archive;
  if(!archive){
    status('Téléchargement de Demucs · 98 Mo…');
    archive=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});
    if(!archive.ok)throw Error('Téléchargement indisponible');
    if(cache&&compact){
      try{await cache.put(url,archive);archive=await cache.match(url)}
      catch{archive=null}
      if(!archive)archive=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});
    }else try{await cache?.put(url,archive.clone())}catch{}
  }
  status('Décompression et vérification…');
  const reader=archive.body.pipeThrough(new DecompressionStream('gzip')).getReader();
  if(compact){
    rust=await import('./pkg/flow_dsp.js');await rust.default();
    const {streamModel}=await import('./ht-stream.js');
    try{model=await streamModel(new ONNXHTDemucs(),ort,reader,status,rust)}
    catch(e){await cache?.delete(url);throw e}
    postMessage({ready:true,saved});return;
  }
  const bytes=new Uint8Array(174263526);
  let offset=-56320;
  while(offset<bytes.length){
    const {value,done}=await reader.read();
    if(done)break;
    if(offset+value.length>0)bytes.set(value.subarray(Math.max(0,-offset),bytes.length-offset),Math.max(0,offset));
    offset+=value.length;
  }
  await reader.cancel();
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(digest!=='da9e5101ee0804d04933974b59d8aae9c862e80e14f2f24e7c74cae76bdbe748'){
    await cache?.delete(url);throw Error('Modèle invalide');
  }
  status('Initialisation de HTDemucs…');
  model=await ONNXHTDemucs.init(bytes);
  postMessage({ready:true,saved});
}
onmessage=async({data})=>{
  try{
    if(data.init)return await init(data.compact);
    const tracks=await separateTracks(model,{channelData:data.channels,sampleRate:44100},undefined,0);
    const parts=['vocals','drums','bass','other'].map(k=>tracks[k].channelData);
    if(rust){
      let peak=1;
      for(const pair of parts.slice(0,3))for(const channel of pair)
        for(let i=0;i<channel.length;i++)peak=Math.max(peak,Math.abs(channel[i]));
      if(!Number.isFinite(peak)||peak>16)throw Error('Résultat invalide');
      const gain=32767/peak;
      const pcm=parts.slice(0,3).map(pair=>pair.map(ch=>rust.ht_quantize(ch,gain)));
      postMessage({parts:{pcm,gain}},pcm.flat().map(x=>x.buffer));return;
    }
    postMessage({parts},[...new Set(parts.flat().map(a=>a.buffer))]);
  }catch(e){postMessage({error:e.message||'Traitement impossible'})}
};
