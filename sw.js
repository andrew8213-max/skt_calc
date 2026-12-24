/* 부산담당 얼마GO!  V10부터 요금과 변경 내역은 index.html 하나로 배포합니다. */
"use strict";
const BASE = new URL(self.registration.scope);
const site = file => new URL(file, BASE).href;
const PREFIX = "busan-eolma-go::" + BASE.href + "::";
const CACHE = PREFIX + "html-v10";
const INDEX = site("index.html");
const ASSETS = ["manifest.json","manifest-v10.json","elma-go-180.png","elma-go-192.png","elma-go-512.png"].map(site);
const byPath = new Map(ASSETS.map(key => [new URL(key).pathname,key]));
const releaseRE = /<meta name="elma-release" content="\d{8}-(\d+)"/;
const savedBuild = response => Number(response?.headers.get("X-Elma-Build")) || 0;
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
async function read(key) {
  try {return await (await caches.open(CACHE)).match(key);}
  catch (_) {return undefined;}
}
function unavailable() {
  return new Response('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>부산담당 얼마GO!</title><main style="font:1rem/1.6 sans-serif;margin:12vh 7%"><h2>부산담당 얼마GO!</h2><p>저장된 버전이 없습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.</p><a href="./">다시 열기</a></main></html>',
    {status:503, headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
}
let writes=Promise.resolve();
// 다른 탭에서 뒤늦게 받은 이전 배포본이 최신 저장본을 덮지 않도록 순서대로 저장합니다.
function savePage(build,bytes,headers) {
  writes=writes.then(async()=>{
    const cache=await caches.open(CACHE);
    const saved=await cache.match(INDEX);
    if(savedBuild(saved)>=build)return;
    const meta=new Headers(headers);
    for(const field of ["Content-Length","Content-Encoding","Transfer-Encoding","Vary","Content-Range"])meta.delete(field);
    meta.set("Content-Type","text/html; charset=utf-8");
    meta.set("X-Elma-Build",String(build));
    await cache.put(INDEX,new Response(bytes,{headers:meta}));
    // 이전 버전의 오프라인 자료는 새 HTML이 온전히 저장된 뒤에만 정리합니다.
    const old=(await caches.keys()).filter(k=>k.startsWith(PREFIX)&&/^\d{8}-[1-9]$/.test(k.slice(PREFIX.length)));
    await Promise.all(old.map(k=>caches.delete(k)));
  }).catch(()=>{});
  return writes;
}
async function downloadPage(minimum=10) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),12000);
  try {
    const url=new URL(INDEX);
    url.searchParams.set("elma_live",String(Date.now()));
    const net=await fetch(url.href,{cache:"no-store",signal:controller.signal});
    if(net.status!==200 || (net.url&&new URL(net.url).origin!==BASE.origin)) throw Error("unavailable");
    const bytes=await net.arrayBuffer();
    const decoder=new TextDecoder();
    const head=decoder.decode(bytes.slice(0,1024));
    const build=Number(releaseRE.exec(head)?.[1]);
    const tail=decoder.decode(bytes.slice(-256)).trimEnd();
    if(!Number.isSafeInteger(build)||build<Math.max(minimum,10)||!head.includes('name="elma-format" content="busan-html-1"')||!tail.endsWith("<!-- elma-complete -->")) throw Error("incomplete");
    const saved=await read(INDEX);
    if(savedBuild(saved)>=build)return saved;
    await savePage(build,bytes,net.headers);
    const now=await read(INDEX);
    if(savedBuild(now)>=build)return now;
    // 저장 공간이 부족한 경우에도 온라인 버전은 정상 사용합니다.
    const headers=new Headers(net.headers);
    for(const key of ["Content-Encoding","Transfer-Encoding","Content-Length"])headers.delete(key);
    headers.set("Content-Type","text/html; charset=utf-8");
    return new Response(bytes,{headers});
  } finally {clearTimeout(timer);}
}
async function page(url) {
  const saved=await read(INDEX);
  const requested=Number(url.searchParams.get("elma_update"))||0;
  // 저장본이 있으면 즉시 실행합니다. 홈에서 HTML 첫 부분을 조회한 뒤 새 버전일 때만 전체를 받습니다.
  if(saved && savedBuild(saved)>=Math.max(requested,10))return saved;
  try{return await downloadPage(requested);}
  catch(_){return (await read(INDEX))||saved||unavailable();}
}
async function asset(key) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),5000);
  try{
    const res=await fetch(key,{cache:"no-store",signal:controller.signal});
    if(res.status!==200)throw Error("missing");
    if(key.endsWith(".json")){
      const m=await res.clone().json();
      if(m.name!=="부산담당 얼마GO!" || m.short_name!==m.name || m.id!=="./" || m.start_url!=="./")throw Error("manifest");
    }else if(!/image\/png/i.test(res.headers.get("Content-Type")||""))throw Error("icon");
    try{await (await caches.open(CACHE)).put(key,res.clone());}catch(_){}
    return res;
  }catch(_){return (await read(key))||new Response("",{status:503});}
  finally{clearTimeout(timer);}
}
self.addEventListener("fetch",event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=="GET"||url.origin!==BASE.origin)return;
  // 버전 확인에는 로컬 사본을 사용하지 않습니다. version.json은 V9 호환용입니다.
  if(url.searchParams.has("elma_probe")||req.headers.has("Range")||url.pathname===new URL(site("version.json")).pathname)return;
  if(url.pathname===BASE.pathname||url.pathname===new URL(INDEX).pathname){
    event.respondWith(page(url));return;
  }
  const key=byPath.get(url.pathname);
  if(key)event.respondWith(asset(key));
});
let warming=null;
self.addEventListener("message",event=>{
  if(event.data?.type!=="PRIME_CURRENT")return;
  const build=Number(/^\d{8}-(\d+)$/.exec(event.data.release)?.[1]);
  if(!Number.isSafeInteger(build)||build<10)return;
  if(!warming){
    warming=Promise.allSettled([...(ASSETS.map(async key=>{if(!await read(key))await asset(key);})),
      (async()=>{if(savedBuild(await read(INDEX))<build)await downloadPage(build);})()
    ]).finally(()=>{warming=null;});
  }
  event.waitUntil(warming);
});
