const cacheName='skt_calc_public_1';
const base=self.registration.scope;
const assets=['./','./app.webmanifest','./180.png','./192.png','./512.png'].map(p=>new URL(p,base).href);
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(cacheName);
 await c.addAll(assets.map(url=>new Request(url,{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('skt_calc_public_')&&key!==cacheName)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const url=new URL(e.request.url);url.search='';
 const key=url.href===base+'index.html'?base:url.href;
 if(!assets.includes(key))return;
 e.respondWith((async()=>{
 const c=await caches.open(cacheName);
 try{
 const r=await fetch(e.request,{cache:'no-cache'});
 if(r.ok&&!r.redirected)await c.put(key,r.clone()).catch(()=>{});
 if(r.status<500)return r;
 }catch{}
 return (await c.match(key))||Response.error();
 })());
});
