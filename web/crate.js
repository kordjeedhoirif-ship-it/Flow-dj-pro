let db;
function open(){
  return db??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('flow-library',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('music',{keyPath:'id'});
    req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
  });
}
export async function crate(op,item){
  const database=await open();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction('music',op==='getAll'?'readonly':'readwrite');
    const store=tx.objectStore('music');
    const req=op==='getAll'?store.getAll():op==='delete'?store.delete(item.id):store.put({...item,kept:true});
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error);
  });
}
export function gainFor(energy,peak){
  if(energy<.001||!peak)return 1;
  return Math.max(.25,Math.min(1.6,.14/energy,.94/peak));
}
export function pinch(canvas,read,write){
  let base=0,start=1;
  const distance=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
  canvas.addEventListener('touchstart',e=>{
    if(e.touches.length!==2)return;
    base=distance(e.touches);start=read();canvas.pinching=true;e.preventDefault();
  },{passive:false});
  canvas.addEventListener('touchmove',e=>{
    if(base&&e.touches.length===2){e.preventDefault();write(start*distance(e.touches)/base)}
  },{passive:false});
  const end=e=>{if(!e.touches.length){base=0;canvas.pinching=false}};
  canvas.addEventListener('touchend',end);canvas.addEventListener('touchcancel',end);
}
