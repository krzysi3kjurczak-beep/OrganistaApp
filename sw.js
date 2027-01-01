// Pliki wejścia zapisane w telefonie: aplikacja otwiera się od razu, także przy słabym zasięgu. Danych z bazy tu nie ma.
const V = 2, CACHE = 'organistaapp-v' + V;
const ASSETS = ['./', './index.html', './css/wejscie.css', './js/config.js', './js/instalacja.js', './js/wejscie.js', './js/vendor/supabase.js', './manifest.json', './icons/logo.svg', './icons/icon-192.png', './fonts/figtree-latin-wght-normal.woff2', './fonts/figtree-latin-ext-wght-normal.woff2'];
const fill = () => caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))));
self.addEventListener('install', e => { e.waitUntil(fill()); self.skipWaiting(); });
// Pamięć jest wspólna dla całego adresu github.io: kasujemy wyłącznie własną, badmintona i Pompek nie ruszamy.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('organistaapp-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'check') e.waitUntil(caches.has(CACHE).then(h => h || fill()).catch(() => {})); });
// Najpierw świeża wersja z sieci; gdy nie przyjdzie w 2,5 s, ta z telefonu.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './index.html' : e.request;
  const net = fetch(e.request, { cache: 'no-cache' }).then(async r => { if (r.ok) await (await caches.open(CACHE)).put(key, r.clone()); return r; });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(Promise.race([net.catch(() => null), new Promise(ok => setTimeout(ok, 2500))]).then(async r => r || await caches.match(key) || net));
});
