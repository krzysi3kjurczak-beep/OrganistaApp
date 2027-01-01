// Pliki wejścia zapisane w telefonie: aplikacja otwiera się od razu, także przy słabym zasięgu. Danych z bazy tu nie ma.
const V = 20, CACHE = 'organistaapp-v' + V;
const ASSETS = ['./', './index.html', './app.bin', './css/czcionka.css', './css/wejscie.css', './js/config.js', './js/instalacja.js', './js/wejscie.js', './js/vendor/supabase.js', './manifest.json', './icons/logo.svg', './icons/icon-192.png', './fonts/figtree-latin-wght-normal.woff2', './fonts/figtree-latin-ext-wght-normal.woff2'];
const fill = () => caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))));
self.addEventListener('install', e => { e.waitUntil(fill()); self.skipWaiting(); });
// Pamięć jest wspólna dla całego adresu github.io: kasujemy wyłącznie własną, badmintona i Pompek nie ruszamy.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('organistaapp-v') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'check') e.waitUntil(caches.has(CACHE).then(h => h || fill()).catch(() => {})); });
// Najpierw świeża wersja z sieci; gdy nie przyjdzie w 2,5 s, ta z telefonu.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || /\/(ksiega|ocr)\//.test(u.pathname)) return;
  const key = e.request.mode === 'navigate' ? './index.html' : e.request;
  const net = fetch(e.request, { cache: 'no-cache' }).then(async r => { if (r.ok) await (await caches.open(CACHE)).put(key, r.clone()); return r; });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(Promise.race([net.catch(() => null), new Promise(ok => setTimeout(ok, 2500))]).then(async r => r || await caches.match(key) || net));
});
self.addEventListener('push', e => { let d = {}; try { d = e.data.json(); } catch (_) {} e.waitUntil(self.registration.showNotification('OrganistaApp', { body: d.t || 'Nowa wiadomość', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: d, lang: 'pl' }).then(() => self.clients.matchAll({ type: 'window' })).then(l => l.forEach(c => c.postMessage({ nowe: 1 })))); });
self.addEventListener('notificationclick', e => { e.notification.close(); const d = e.notification.data || {}; e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const c = l.find(x => x.url.startsWith(self.registration.scope)); if (c) { c.postMessage({ idz: d }); return c.focus(); } return self.clients.openWindow('./#n=' + encodeURIComponent(JSON.stringify({ go: d.go, rf: d.rf, dy: d.dy }))); })); });
