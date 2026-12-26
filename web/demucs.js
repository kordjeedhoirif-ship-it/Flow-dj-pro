const local=location.origin==='http://127.0.0.1:8765';
export async function connect(){
  if(!local)return false;
  try{return (await (await fetch('/api/demucs',{cache:'no-store'})).text())==='flow-htdemucs-v1'}
  catch{return false}
}
export async function demucs(buf,signal){
  if(!local||buf.sampleRate!==44100)throw Error('Serveur local requis à 44,1 kHz.');
  const payload=new Blob([buf.getChannelData(0),buf.getChannelData(buf.numberOfChannels-1)],{type:'application/octet-stream'});
  const response=await fetch('/api/demucs',{method:'POST',body:payload,signal});
  if(response.status===409)throw Error('Demucs termine une autre séparation.');
  if(!response.ok)throw Error('Échec Demucs. Consulte le terminal de Flow DJ.');
  const stream=response.body.getReader(),parts=[];
  const n=buf.length;
  let offset=0;
  for(;;){
    const {value,done}=await stream.read();
    if(done)break;
    let pos=0;
    while(pos<value.length){
      const chan=Math.floor(offset/(4*n)),start=offset%(4*n);
      if(chan>=8)throw Error('Réponse trop longue.');
      if(!(chan%2)&&!start)parts.push(new AudioBuffer({length:n,sampleRate:44100,numberOfChannels:2}));
      const dest=new Uint8Array(parts.at(-1).getChannelData(chan%2).buffer);
      const size=Math.min(value.length-pos,dest.length-start);
      dest.set(value.subarray(pos,pos+size),start);
      pos+=size;offset+=size;
    }
  }
  if(offset!==32*n)throw Error('Séparation incomplète.');
  return parts;
}
