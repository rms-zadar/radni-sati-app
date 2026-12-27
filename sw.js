/* Obavijesti i otvaranje bez interneta za iPhone i preglednike. APK ovo ne koristi. */
const SPREMISTE='radni-sati';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
// Uvijek prvo mreža, pa nova verzija nikad ne kasni. Spremljena kopija služi samo kad nema veze.
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin||/\.(apk|txt)$/.test(u.pathname))return;
  u.search='';u.hash='';
  e.respondWith((async()=>{
    const c=await caches.open(SPREMISTE);
    try{const r=await fetch(e.request,{cache:'no-cache'});if(r.ok)await c.put(u.href,r.clone());return r}
    catch(x){const r=await c.match(u.href);if(r)return r;throw x}
  })());
});
self.addEventListener('push',e=>{
  let p={};try{p=e.data.json()}catch(x){}
  e.waitUntil(self.registration.showNotification(p.naslov||'Radni sati',{body:p.tekst||'',icon:'ikona-192.png',badge:'ikona-192.png',tag:'o'+(p.id||''),data:{cilj:p.cilj||''}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();const cilj=e.notification.data&&e.notification.data.cilj||'';
  e.waitUntil((async()=>{
    const l=await self.clients.matchAll({type:'window',includeUncontrolled:true}),w=l.find(x=>x.url.startsWith(self.registration.scope));
    if(w){w.postMessage({cilj});return w.focus()}
    return self.clients.openWindow('./#cilj='+encodeURIComponent(cilj));
  })());
});
