// Instalacja na telefonie i komputerze (kroki jak w Badminton App) oraz zachowanie jak w zwykłej aplikacji.
window.Instalacja = (() => {
'use strict';
const UA = navigator.userAgent, IOS = /iPhone|iPad|iPod/i.test(UA) || /Macintosh/i.test(UA) && navigator.maxTouchPoints > 1, ANDROID = /Android/i.test(UA);
const INAPP = /FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|Twitter|LinkedInApp|Snapchat|; wv\)/i.test(UA);
const sama = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const KEY = 'organistaapp-bez-instalacji'; let ev = null, jest = false, rys = null, bez = false; try { bez = sessionStorage.getItem(KEY) === '1'; } catch (_) {}
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const STRONA = svg('<rect x="4" y="4" width="16" height="9" rx="2.400"/><path d="M4 17h16M4 21h10"/>'), KROPKI = svg('<circle cx="12" cy="12" r="10"/><path d="M7.600 12h.01M12 12h.01M16.400 12h.01" stroke-width="2.800"/>'),
  DODAJ = svg('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.500v7M8.500 12h7"/>'), UDOST = svg('<path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'), EKRAN = svg('<path d="M12 4v8M9 9l3 3 3-3M15 5h5v11H4V5h5M9 20h6"/>');
const url = () => location.origin + location.pathname;
const chrome = () => `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url())};end`;
const otworz = () => `intent://${location.host}${location.pathname}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
const CO = [['tel', 'Android'], ['ios', 'iPhone, iPad'], ['pc', 'Windows'], ['mac', 'Mac, iMac']], MAC = /Macintosh/i.test(UA) && !IOS, moje = () => IOS ? 'ios' : ANDROID ? 'tel' : MAC ? 'mac' : 'pc', KOMP = !IOS && !ANDROID;
const lista = k => `<ol class="how">${k.map(t => `<li><span>${t}</span></li>`).join('')}</ol>`;
function kroki(co) {
  if (co === 'ios') return /CriOS|FxiOS|EdgiOS/i.test(UA)
    ? lista([`Dotknij ${UDOST} w pasku adresu`, `Przewiń w dół i wybierz ${DODAJ} <b>Do ekranu początkowego</b>`, 'Dotknij <b>Dodaj</b> w rogu', 'Otwórz <b>Organista</b> z ekranu telefonu'])
    : lista([`W Safari dotknij ${STRONA} po lewej stronie paska adresu albo ${KROPKI} po prawej`, `Wybierz ${UDOST} <b>Udostępnij</b>`, `Przewiń w dół i wybierz ${DODAJ} <b>Do ekranu początkowego</b>`, 'Dotknij <b>Dodaj</b> w rogu', 'Otwórz <b>Organista</b> z ekranu telefonu']);
  if (co === 'tel') return lista(['W Chrome dotknij <b>⋮</b> u góry', 'Wybierz <b>Zainstaluj aplikację</b> lub <b>Dodaj do ekranu głównego</b>', 'Potwierdź <b>Zainstaluj</b>', 'Otwórz <b>Organista</b> z ekranu telefonu']);
  const ff = /Firefox\//.test(UA), edge = /Edg\//.test(UA), obca = KOMP && ff ? `<p>Firefox może nie mieć tej funkcji. Otwórz ten adres w ${co === 'mac' ? 'Safari' : 'Edge'} albo w Chrome:</p><p class="sek">${url()}</p>` : '';
  const pasek = `Kliknij ${EKRAN} na końcu paska adresu. Nie ma jej? Kliknij <b>⋮</b>, potem <b>Przesyłaj, zapisuj i udostępniaj</b> i <b>Zainstaluj stronę jako aplikację</b>`;
  if (co === 'mac') { const a = `<h3>Safari</h3>${lista(['U góry ekranu, obok słowa Safari, kliknij <b>Plik</b>', 'Wybierz <b>Dodaj do Docka</b>', 'Kliknij <b>Dodaj</b>', 'Otwórz <b>OrganistaApp</b> z Docka, czyli paska ikon na dole ekranu'])}<p class="dim">Nie ma „Dodaj do Docka”? Ten Mac ma starszy system. Użyj Chrome.</p>`, b = `<h3>Google Chrome</h3>${lista([pasek, 'Potwierdź <b>Zainstaluj</b>', 'Otwieraj aplikację z Launchpada albo z Docka'])}`; return obca + (KOMP && /Chrome\//.test(UA) ? b + a : a + b); }
  const e = `<h3>Microsoft Edge</h3>${lista(['Kliknij <b>⋯</b> w prawym górnym rogu', 'Wybierz <b>Więcej narzędzi</b>, potem <b>Aplikacje</b>', 'Kliknij <b>Zainstaluj tę witrynę jako aplikację</b>', 'Zaznacz przypięcie do paska zadań, jeśli Edge zapyta'])}`;
  const c = `<h3>Google Chrome</h3>${lista([pasek, 'Potwierdź <b>Zainstaluj</b>', 'Otwieraj aplikację z pulpitu albo z menu Start'])}`;
  return obca + (edge || !KOMP ? e + c : c + e);
}
/** Ekran instalacji; dalej() prowadzi do logowania. */
function pokaz(v, dalej, zMenu) {
  rys = () => pokaz(v, dalej, zMenu); let co = v.dataset.co || moje();
  const wroc = `<button class="link" data-i="dalej">${zMenu ? 'Wróć' : KOMP ? 'Pomiń, zostanę w przeglądarce' : 'Nie da się zainstalować? Wejdź przez przeglądarkę'}</button>`, logo = '<img class="logo" src="icons/logo.svg" alt="">';
  v.innerHTML = INAPP && (IOS || ANDROID) ? `${logo}<h1>Otwórz w przeglądarce</h1><p>Tutaj nie da się zalogować ani zainstalować aplikacji.</p><a class="b p" href="${ANDROID ? chrome() : 'x-safari-' + url()}">${ANDROID ? 'Otwórz w Chrome' : 'Otwórz w Safari'}</a><p class="dim">Nie działa? Dotknij trzech kropek u góry i wybierz otwieranie w przeglądarce.</p><button class="b" data-i="kop">Skopiuj link</button>`
    : jest ? `${logo}<h1>${jest === 2 ? 'Aplikacja już tu jest' : 'Zainstalowano!'}</h1><p>${jest === 2 ? '' : KOMP ? 'Aplikacja otworzy się we własnym oknie. ' : 'Aplikacja zaraz się otworzy. '}Zaloguj się dopiero w niej. Od teraz otwieraj ją ${moje() === 'pc' ? 'z pulpitu albo z menu Start' : MAC ? 'z Docka albo z Launchpada' : 'z ekranu telefonu'}.</p>${ANDROID ? `<a class="b p" href="${otworz()}">Otwórz aplikację</a>` : ''}<p class="dim">Nie otwiera się? Poszukaj ikony <b>Organista</b>. Czasem pojawia się po kilkunastu sekundach.</p>${jest === 2 ? wroc : ''}`
    : `${logo}<h1>Najpierw zainstaluj aplikację</h1><p>OrganistaApp będzie mieć własną ikonę, otworzy się jednym dotknięciem i będzie mogła wysyłać powiadomienia.</p>${ev ? `<button class="b p" data-i="inst">Zainstaluj</button>` : ''}<div class="seg" role="group" aria-label="Urządzenie">${CO.map(([k, t]) => `<button data-i="co" data-k="${k}" aria-pressed="${k === co}">${t}</button>`).join('')}</div>${ev && co === moje() ? `<details><summary>Guzik nie działa? Zrób to ręcznie</summary>${kroki(co)}</details>` : kroki(co)}${wroc}`;
  v.onclick = async e => {
    const b = e.target.closest('[data-i]'); if (!b) return; const a = b.dataset.i;
    if (a === 'co') { v.dataset.co = b.dataset.k; rys(); }
    if (a === 'dalej') { rys = null; bez = true; v.onclick = null; try { sessionStorage.setItem(KEY, '1'); } catch (_) {} dalej(); }
    if (a === 'kop') { try { await navigator.clipboard.writeText(url()); b.textContent = 'Skopiowane'; } catch (_) { b.textContent = url(); } }
    if (a === 'inst' && ev) { const x = ev; ev = null; await x.prompt(); const r = await x.userChoice; if (r.outcome === 'accepted') jest = true; rys?.(); }
  };
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); ev = e; rys?.(); });
addEventListener('appinstalled', () => { ev = null; jest = true; rys?.(); if (ANDROID && !sama()) setTimeout(() => { location.href = otworz(); }, 1200); });
// Link otwarty w przeglądarce, choć aplikacja już jest na urządzeniu: prowadzimy do niej, a nie do drugiej instalacji.
navigator.getInstalledRelatedApps?.().then(l => { if (l.length && !sama() && !jest) { jest = 2; rys?.(); } }).catch(() => {});

// Jak w Badmintonie i Pompkach: bez powiększania, zawsze pionowo na telefonie. Zaznaczanie tekstu wyłącza arkusz stylów.
for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, e => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
if (IOS || ANDROID) try { screen.orientation.lock('portrait').catch(() => {}); } catch (_) {}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready).then(r => r.active?.postMessage('check')).catch(() => {});
return { pokaz, trzeba: () => !sama() && !bez, mozna: () => !sama() };
})();
