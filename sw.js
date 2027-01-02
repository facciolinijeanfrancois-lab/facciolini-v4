// Facciolini Mobility - Service Worker v7.1
const CACHE_NAME = 'fm-v7-10';
const ASSETS = ['./', './index.html', './manifest.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if(e.request.method !== 'GET') return;
  /* Seuls les fichiers de l'appli sont mis en cache : les calculs d'itinéraire
     et la recherche d'adresses (sites externes) passent directement par le réseau */
  const u = new URL(e.request.url);
  /* Bibliothèque Firebase (version figée) : gardée en cache pour que l'app démarre aussi hors ligne */
  if(u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/')){
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      if(res && res.ok){ const clone = res.clone(); caches.open(CACHE_NAME).then(c => c.put(e.request, clone)); }
      return res;
    })));
    return;
  }
  if(u.origin !== self.location.origin) return;
  /* Réseau d'abord, mais sans attendre indéfiniment : si le réseau ne répond pas en 3 s
     (mauvaise couverture en voiture) et qu'une copie existe, on ouvre la copie tout de suite.
     La réponse du réseau, si elle finit par arriver, met quand même la copie à jour pour la prochaine fois. */
  /* Ouverture de l'app : on demande toujours la version à jour. Sinon, quand iOS recharge la page au retour
     dans l'app, il peut reprendre une ancienne version gardée dans son propre cache. */
  const demande = e.request.mode === 'navigate' ? fetch(e.request.url, {cache: 'no-cache', credentials: 'same-origin'}) : fetch(e.request);
  const reseau = demande.then(res => {
    if(res && res.ok){
      const clone = res.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(e.request, clone));
    }
    return res;
  });
  e.waitUntil(reseau.catch(() => {}));
  e.respondWith(new Promise(resolve => {
    let fini = false;
    const copie = () => caches.match(e.request);
    const minuterie = setTimeout(() => {
      copie().then(c => { if(c && !fini){ fini = true; resolve(c); } });
    }, 3000);
    reseau.then(res => {
      if(!fini){ fini = true; clearTimeout(minuterie); resolve(res); }
    }).catch(() => {
      clearTimeout(minuterie);
      copie().then(c => { if(!fini){ fini = true; resolve(c || Response.error()); } });
    });
  }));
});

// Notifications push
self.addEventListener('push', e => {
  const data = e.data ? e.data.json() : {};
  e.waitUntil(
    self.registration.showNotification(data.title || 'Facciolini Mobility', {
      body: data.body || '',
      icon: './icon-192.png',
      badge: './icon-96.png',
      tag: data.tag || 'fm-notif',
      data: data.url || '/',
      vibrate: [200, 100, 200]
    })
  );
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.openWindow(e.notification.data || '/'));
});

self.addEventListener('message', e => {
  if(e.data === 'skipWaiting') self.skipWaiting();
});

/* Note : la planification des rappels se fait cote application.
   Un Service Worker peut etre arrete a tout moment par le systeme,
   il ne peut donc pas tenir de minuteries fiables.
   Le rattrapage des rappels manques est assure par
   rattraperNotifsManquees() a chaque ouverture de l'application. */
