self.onpush=e=>e.waitUntil(self.registration.showNotification('Casa nostra',{body:'Teniu coses pendents per avui.',icon:'./192.png',tag:'avui'}))
self.onnotificationclick=e=>{
 e.notification.close()
 e.waitUntil(clients.openWindow(new URL('./#inici',self.registration.scope).href))
}
self.onfetch=e=>{
 if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>new Response('Cal connexió per obrir Casa nostra.',{headers:{'Content-Type':'text/plain;charset=utf-8'}})))
}
