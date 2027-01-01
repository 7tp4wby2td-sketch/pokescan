const cache='pokescan-v11';
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(['./','index.html','app.js?v=11','style.css','manifest.webmanifest','icon.png'])));
self.onfetch=e=>{
 const u=new URL(e.request.url);
 if(u.origin===location.origin&&u.href.startsWith(self.registration.scope)&&e.request.method==='GET')
 e.respondWith(fetch(e.request).catch(()=>caches.open(cache).then(c=>c.match(e.request))))
};


