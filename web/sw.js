// Cache only the app shell and bundled tracks. Never intercept user blobs.
const cacheName='flow-dj-pro-v5.17.0';
const shell=['./','./index.html','./style.css','./engine.js','./quality.js','./refine-worker.js','./loudness.js','./stems.js','./keylock.js','./display.js','./app.js','./ht-stream.js','./ht-plan.json','./structure.js','./performance.js','./crate.js','./demucs.js','./studio.js','./portable.js','./storage.js','./tags.js','./export.js','./spectrum.js','./masks.js','./key.js','./neural.js','./midi.js','./sampler.js','./sync.js','./analysis-worker.js','./analyze.js','./icon.svg','./icon-192.png','./icon-512.png','./app.webmanifest','./media/azul.svg','./media/sol.svg','./media/azul.mp3','./media/sol.mp3'];
const rust=['./pkg/flow_dsp.js','./pkg/flow_dsp_bg.wasm'];
const url=p=>new URL(p,self.registration.scope).href;
const urls=new Set([...shell,...rust].map(url));
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(shell.map(p=>new Request(url(p),{cache:'reload'})));
  try{await cache.addAll(rust.map(p=>new Request(url(p),{cache:'reload'})))}catch{}
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const names=await caches.keys();
  for(const name of names)if(name.startsWith('flow-dj-pro-v')&&name!==cacheName)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  if(e.request.method==='GET'&&(e.request.url.startsWith(url('./mobile/'))||e.request.url===url('./mobile-worker.js'))){
    e.respondWith((async()=>{
      const c=await caches.open(cacheName),hit=await c.match(e.request);
      if(hit)return hit;
      const r=await fetch(e.request);
      if(r.ok)try{await c.put(e.request,r.clone())}catch{}
      return r;
    })());return;
  }
  if(e.request.method!=='GET'||!urls.has(e.request.url))return;
  e.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    return await cache.match(e.request)||fetch(e.request);
  })());
});
