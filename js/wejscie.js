// Wejście do aplikacji: logowanie i kod z telefonu. Nie ma tu rejestracji, konta zakłada wyłącznie organista.
(() => {
'use strict';
// Ten sam adres github.io mają też inne strony, więc sesja ma własną nazwę. Nikt nie otworzy tej strony w ramce.
if (top !== self) { document.body.textContent = ''; return; }
const sb = supabase.createClient(CFG.url, CFG.key, { auth: { storageKey: 'organistaapp-sesja', detectSessionInUrl: false } });
const v = document.getElementById('v'), $ = s => v.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LOGO = '<img class="logo" src="icons/logo.svg" alt="">';
const ROLE = { organista: 'Organista, administrator', ekonom: 'Ekonom', gwardian: 'Gwardian', ojciec: '' };
const err = t => { const e = $('.err'); if (e) e.textContent = t; };
const net = e => /fetch|network|load failed/i.test(e?.message || '') ? 'Brak połączenia z internetem. Spróbuj za chwilę.' : e?.status === 429 ? 'Za dużo prób. Odczekaj kilka minut.' : '';
/** Podpina formularz: blokuje guzik na czas pracy i pokazuje błąd. */
const form = fn => { const f = $('form'); f.addEventListener('submit', async e => { e.preventDefault(); const b = f.querySelector('.p'); b.disabled = true; err(''); try { await fn(f); } catch (x) { err(net(x) || 'Coś poszło nie tak. Spróbuj jeszcze raz.'); } b.disabled = false; }); };

function login(msg = '') {
  if (!msg && Instalacja.trzeba()) return Instalacja.pokaz(v, login);
  v.onclick = null;
  v.innerHTML = `${LOGO}<h1>OrganistaApp</h1><p class="dim">Zaloguj się, żeby wejść.</p><form novalidate><label>E-mail<input name="e" type="email" autocomplete="username" inputmode="email" autocapitalize="off"></label>
  <div class="pw"><label>Hasło<input name="h" type="password" autocomplete="current-password"></label><button type="button" aria-pressed="false">Pokaż</button></div><p class="err" role="alert">${esc(msg)}</p><button class="b p">Zaloguj się</button></form><p class="dim">Nie pamiętasz hasła? Poproś organistę o nowy kod.</p><button class="b" type="button" data-i="kod">Mam kod z zaproszenia</button>${Instalacja.mozna() ? '<button class="link" type="button" data-i="jak">Jak zainstalować aplikację</button>' : ''}`;
  $('[data-i=kod]').onclick = () => zKodem();
  $('[data-i=jak]')?.addEventListener('click', () => Instalacja.pokaz(v, login, true));
  const o = $('.pw button'), h = $('[name=h]'); o.onclick = () => { const s = h.type === 'password'; h.type = s ? 'text' : 'password'; o.textContent = s ? 'Ukryj' : 'Pokaż'; o.setAttribute('aria-pressed', s); };
  form(async f => {
    const email = f.e.value.trim(), password = f.h.value; if (!email || !password) return err('Wpisz e-mail i hasło.');
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return err(net(error) || 'E-mail albo hasło się nie zgadza.');
    await start();
  });
}

// --- pamięć urządzenia: dane do szybkiego startu i pracy bez internetu; znika przy wylogowaniu. Pieniędzy tu nie ma.
const db = () => new Promise((ok, zle) => { const r = indexedDB.open('organistaapp', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => ok(r.result); r.onerror = () => zle(r.error); });
const idb = async (tryb, fn) => { const d = await db(); try { return await new Promise((ok, zle) => { const t = d.transaction('p', tryb), r = fn(t.objectStore('p')); t.oncomplete = () => ok(r?.result); t.onerror = () => zle(t.error); }); } finally { d.close(); } };
const wez = k => idb('readonly', s => s.get(k)).catch(() => undefined), daj = (k, x) => idb('readwrite', s => s.put(x, k)).catch(() => {});
const czysc = async () => { await idb('readwrite', s => s.clear()).catch(() => {}); try { await caches.delete('organistaapp-nuty'); localStorage.removeItem(KK); } catch (_) {} };
const KK = 'organistaapp-kod', swiezy = () => { try { return Date.now() - localStorage.getItem(KK) < 30 * 864e5; } catch (_) { return false; } };

async function wyloguj(msg) { await wypisz(); await sb.auth.signOut({ scope: 'local' }).catch(() => {}); await czysc(); if (document.getElementById('v') !== v || window.OA) { if (msg) sessionStorage.setItem('organistaapp-msg', msg); location.reload(); return; } login(msg); }
/** Wylogowane urządzenie nie dostaje już powiadomień. */
async function wypisz() { try { const r = await navigator.serviceWorker?.getRegistration(), p = await r?.pushManager?.getSubscription(); if (p) { await sb.rpc('zapisz', { p: [{ z: 'urzadzenia', i: await skrot(p.endpoint), d: null }] }); await p.unsubscribe(); } } catch (_) {} }
const skrot = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].slice(0, 16).map(x => x.toString(16).padStart(2, '0')).join('');

// funkcję na serwerze otwiera jawny klucz strony, a kto pyta, sprawdza ona sama po „x-konto”
const naglowki = async () => { const { data: { session } } = await sb.auth.getSession(); return { Authorization: 'Bearer ' + CFG.anon, ...(session ? { 'x-konto': session.access_token } : {}) }; };
// --- zaproszenie: kod z SMS-a, potem własne hasło
const funkcja = async x => { const { data, error } = await sb.functions.invoke('organista', { body: x, headers: await naglowki() }); if (error) { const j = await error.context?.json?.().catch(() => null); throw Object.assign(Error(j?.blad || 'fetch'), { nasz: j?.blad }); } return data; };
function zKodem() {
  v.onclick = null; v.innerHTML = `${LOGO}<h1>Kod z zaproszenia</h1><p class="dim">Przepisz kod, który przysłał organista. Działa jeden raz.</p><form novalidate><label>Kod<input class="kod" name="k" autocomplete="off" autocapitalize="characters" maxlength="12" placeholder="XXXX-XXXX"></label><p class="err" role="alert"></p><button class="b p">Dalej</button><button type="button" class="b">Wróć</button></form>`;
  $('.b:not(.p)').onclick = () => login();
  form(async f => { try { const r = await funkcja({ co: 'sprawdz', kod: f.k.value }); noweHaslo(f.k.value, r); } catch (e) { err(e.nasz || 'Brak połączenia z internetem. Spróbuj za chwilę.'); } });
}
function noweHaslo(kod, r) {
  v.innerHTML = `${LOGO}<h1>${r.nowe ? 'Szczęść Boże!' : 'Nowe hasło'}</h1><p>${esc(r.nazwa)}, ustaw swoje hasło. Najlepiej trzy zwykłe słowa, co najmniej 12 znaków.</p><form novalidate><label>E-mail do logowania<input name="e" type="email" autocomplete="username" readonly></label><label>Hasło<input name="h" type="text" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label><label>Powtórz hasło<input name="h2" type="text" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label><p class="err" role="alert"></p><button class="b p">Zapisz i wejdź</button></form><p class="dim">Widzisz to, co piszesz. Telefon może zapamiętać hasło.</p>`;
  $('[name=e]').value = r.email;
  form(async f => {
    const h = f.h.value; if (h.length < 12) return err('Hasło musi mieć co najmniej 12 znaków.'); if (h !== f.h2.value) return err('Hasła się różnią.');
    let m; try { m = await funkcja({ co: 'przyjmij', kod, haslo: h }); } catch (e) { return err(e.nasz || 'Brak połączenia z internetem. Spróbuj za chwilę.'); }
    const { error } = await sb.auth.signInWithPassword({ email: m.email, password: h }); if (error) return login('Hasło zapisane. Zaloguj się.'); await start();
  });
}
// --- psalm z linku: bez konta, widać tylko ten jeden psalm
async function psalm() {
  const [d, i, tk] = location.hash.slice(3).split('.'); v.innerHTML = `<div class="laduj">${LOGO}</div>`; let p; try { p = await funkcja({ co: 'psalm', d, i, tk }); } catch (e) { v.innerHTML = `${LOGO}<h1>Psalm</h1><p>${esc(e.nasz || 'Brak połączenia z internetem. Spróbuj za chwilę.')}</p>`; return; }
  const o = p.op || {}, dt = new Date(d + 'T12:00').toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }), R = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'], blisko = (new Date(d + 'T12:00') - Date.now()) / 864e5 < 1.6;
  const rys = () => { v.innerHTML = `<p class="dim">${esc(dt)}${o.g ? ', godz. ' + esc(o.g) : ''}${o.m ? '<br>' + esc(o.m) : ''}</p><h1>${esc(p.n && p.n !== 'Psalm' ? p.s + ', ' + p.n.replace('Psalm ', '') : p.s)}</h1><p class="dim">${esc(o.f || '')}</p><div class="card psx">${p.x ? esc(p.x) : blisko ? `<a target="_blank" rel="noopener noreferrer" href="https://brewiarz.pl/${R[d.slice(5, 7) - 1]}_${d.slice(2, 4)}/${d.slice(8)}${d.slice(5, 7)}/czyt.php3?off=1#psalmresp">Otwórz tekst psalmu</a>` : 'Tekst psalmu pojawi się tu dzień wcześniej.'}</div>${p.st === 'zgoda' || p.st === 'odmowa' ? `<div class="card"><h2>${p.st === 'zgoda' ? 'Dziękujemy, ' + esc(p.who) + '!' : 'Dziękujemy za odpowiedź'}</h2><p>${p.st === 'zgoda' ? 'Organista już wie, że zaśpiewasz.' : 'Organista poszuka kogoś innego.'}</p></div><button class="b" data-q="zm">Zmień odpowiedź</button>` : `<form novalidate><label>Twoje imię<input name="w" autocomplete="given-name"></label><p class="err" role="alert"></p><button class="b p">Zaśpiewam</button><button type="button" class="b" data-q="nie">Tym razem nie mogę</button></form>`}`;
    const wy = async st => { try { Object.assign(p, await funkcja({ co: 'psalmodp', d, i, tk, st, who: $('[name=w]')?.value || '' })); rys(); } catch (e) { err(e.nasz || 'Brak połączenia z internetem.'); } };
    if ($('form')) form(() => wy('zgoda')); const n = $('[data-q=nie]'); if (n) n.onclick = () => wy('odmowa'); const z = $('[data-q=zm]'); if (z) z.onclick = () => { p.st = 'czeka'; rys(); }; }; rys();
}

const ladowanie = () => { v.onclick = null; v.innerHTML = `<div class="laduj">${LOGO}</div>`; };
async function start() {
  const { data: { session } } = await sb.auth.getSession(); if (!session) { let m = ''; try { m = sessionStorage.getItem('organistaapp-msg') || ''; sessionStorage.removeItem('organistaapp-msg'); } catch (_) {} return login(m); }
  ladowanie(); const uid = session.user.id, pam = await wez('dane:' + uid);
  const swieze = (async () => {
    const { data, error } = await sb.from('konta').select('id,nazwa,rola,aktywne,utworzone'); if (error) throw error;
    const k = data.find(x => x.id === uid); if (!k?.aktywne) { await wyloguj('To konto nie ma dostępu. Skontaktuj się z organistą.'); return null; }
    const { data: a } = await sb.auth.mfa.getAuthenticatorAssuranceLevel(), { data: m } = await sb.auth.mfa.listFactors();
    const p = { konta: data, kod: m?.totp?.[0]?.id || null, aal2: a?.currentLevel === 'aal2', all: m?.all || [] }; await daj('profil:' + uid, { ...p, all: [] }); return p;
  })();
  let p = pam && await wez('profil:' + uid);
  if (p) swieze.catch(() => {}); // start z pamięci, sprawdzenie konta idzie w tle
  else try { p = await swieze; } catch (e) { return brak(net(e) || 'Nie udało się połączyć z bazą.'); }
  if (!p) return;
  const k = p.konta.find(x => x.id === uid);
  if (k.rola === 'ekonom' && !p.kod && !sessionStorage.getItem('organistaapp-kod-potem')) return ustaw(p.all || [], true);
  try { await uruchom(uid, k, p, pam); } catch (e) { console.error(e); brak(net(e) || 'Nie udało się otworzyć aplikacji.'); }
}

function brak(t) { v.onclick = null; v.innerHTML = `${LOGO}<h1>Nie mogę się połączyć</h1><p>${esc(t)}</p><button class="b p">Spróbuj ponownie</button>`; $('.b').onclick = () => location.reload(); }

// --- ekrany aplikacji są w publicznym repozytorium zaszyfrowane; klucz baza daje dopiero zalogowanym
async function klucz() {
  let k = await wez('klucz'); if (k) return k;
  const { data, error } = await sb.from('wpisy').select('dane').eq('dzial', 'konfiguracja').eq('id', 'klucz').maybeSingle(); if (error) throw error; if (!data) throw Error('brak klucza');
  k = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(data.dane.k), c => c.charCodeAt(0)), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']); await daj('klucz', k); return k;
}
async function paczka() {
  const b = new Uint8Array(await (await fetch('app.bin')).arrayBuffer()), kl = await crypto.subtle.decrypt('RSA-OAEP', await klucz(), b.subarray(0, 256));
  const t = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(256, 268) }, await crypto.subtle.importKey('raw', kl, 'AES-GCM', false, ['decrypt']), b.subarray(268));
  return new Response(new Blob([t]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

const WERSJA = 3; // podbij, gdy zmieni się treść śpiewnika
async function uruchom(uid, k, p, pam) {
  const a = await paczka(), rpc = async (f, x) => { const { data, error } = await sb.rpc(f, x); if (error) { if (/jwt|PGRST30/i.test((error.code || '') + error.message)) { const { data: s } = await sb.auth.refreshSession(); if (!s.session) await wyloguj('Sesja wygasła. Zaloguj się jeszcze raz.'); } throw Error(error.message); } return data; };
  const nuty = sb.storage.from('nuty');
  window.OA = {
    uid, rola: k.rola, konta: p.konta, dane: pam, kasa: p.aal2 && swiezy(), maKod: !!p.kod, baza: location.origin + location.pathname, adres: location.origin + location.pathname, rpc,
    schowaj: x => daj('dane:' + uid, x), wyloguj: () => wyloguj(), ustawKod: () => { sessionStorage.setItem('organistaapp-ustaw', '1'); location.reload(); },
    async kod(code) { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: p.kod, code }); if (error) return net(error) || 'Kod się nie zgadza. Poczekaj na następny'; try { localStorage.setItem(KK, Date.now()); } catch (_) {} this.kasa = true; await daj('profil:' + uid, { ...p, aal2: true, all: [] }); return ''; },
    async konto(id, x) { const { error } = await sb.from('konta').update(x).eq('id', id); return error ? 'Nie udało się zapisać' : ''; },
    async funkcja(x) { try { const { data, error } = await sb.functions.invoke('organista', { body: x, headers: await naglowki() }); if (error) { const j = await error.context?.json?.().catch(() => null); return { blad: j?.blad || 'Nie udało się. Sprawdź internet.' }; } return data; } catch (_) { return { blad: 'Nie udało się. Sprawdź internet.' }; } },
    async plik(s) { const u = location.origin + '/organistaapp-nuty/' + s, c = await caches.open('organistaapp-nuty'), h = await c.match(u); if (h) return URL.createObjectURL(await h.blob()); const { data, error } = await nuty.download(s); if (error) throw error; await c.put(u, new Response(data)); return URL.createObjectURL(data); },
    async ksiega(n, k) { const u = location.origin + '/organistaapp-ksiega/' + WERSJA + '/' + n, c = await caches.open('organistaapp-ksiega').catch(() => null), h = await c?.match(u); let b; if (h) b = new Uint8Array(await h.arrayBuffer()); else { const r = await fetch('ksiega/' + n + '.bin'); if (!r.ok) throw Error('brak'); b = new Uint8Array(await r.arrayBuffer()); c?.put(u, new Response(b)).catch(() => {}); }
      this._kk ||= await crypto.subtle.importKey('raw', Uint8Array.from(atob(k), x => x.charCodeAt(0)), 'AES-GCM', false, ['decrypt']); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, this._kk, b.subarray(12))); },
    async wgraj(s, b) { const { error } = await nuty.upload(s, b, { contentType: b.type, cacheControl: '31536000' }); if (error) throw Error(error.message); try { await (await caches.open('organistaapp-nuty')).put(location.origin + '/organistaapp-nuty/' + s, new Response(b)); } catch (_) {} },
    usunPlik: s => nuty.remove([s]).then(() => caches.open('organistaapp-nuty')).then(c => c.delete(location.origin + '/organistaapp-nuty/' + s)).catch(() => {}),
    push: { async stan() { if (!('PushManager' in window) || !('Notification' in window)) return 'brak'; if (Notification.permission === 'denied') return 'nie'; const r = await navigator.serviceWorker.ready, s = await r.pushManager.getSubscription(); return s && Notification.permission === 'granted' ? 'tak' : 'pytaj'; },
      async wlacz() { if (!('PushManager' in window)) return 'brak'; const z = await Notification.requestPermission(); if (z !== 'granted') return 'nie'; const r = await navigator.serviceWorker.ready; let s = await r.pushManager.getSubscription(); s ||= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: CFG.push }); await rpc('zapisz', { p: [{ z: 'urzadzenia', i: await skrot(s.endpoint), d: { s: s.toJSON(), ua: navigator.userAgent.slice(0, 120) } }] }); return 'tak'; } },
    gotowe() { document.getElementById('css-wejscie')?.remove(); document.getElementById('turn')?.remove(); },
    blad(e) { document.body.className = ''; document.body.innerHTML = '<main id="v" style="padding:30px;font:500 17px Figtree,sans-serif"></main>'; document.getElementById('v').innerHTML = `<h1>Nie udało się otworzyć</h1><p>${esc(net(e) || e?.message || '')}</p><button id="jesz" style="min-height:52px;padding:0 22px;margin-top:18px;border:0;border-radius:14px;background:#2f6df0;color:#fff;font:600 17px Figtree">Spróbuj ponownie</button>`; document.getElementById('jesz').onclick = () => location.reload(); }
  };
  const st = document.createElement('style'); st.textContent = a.css; document.head.append(st);
  const b = document.createElement('div'); b.innerHTML = a.html; v.remove(); document.body.prepend(...b.childNodes);
  const u = URL.createObjectURL(new Blob([a.js], { type: 'text/javascript' })), s = document.createElement('script'); s.src = u; s.onload = () => URL.revokeObjectURL(u); document.body.append(s);
}

const pole = '<label>6 cyfr z aplikacji<input class="kod" name="k" inputmode="numeric" autocomplete="one-time-code" maxlength="7"></label><p class="err" role="alert"></p>';
/** Sprawdza kod; po poprawnym baza wpuszcza do działów z pieniędzmi. */
const potwierdz = id => form(async f => {
  const code = f.k.value.replace(/\D/g, ''); if (code.length !== 6) return err('Kod ma 6 cyfr.');
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: id, code });
  if (error) { f.k.value = ''; return err(net(error) || 'Kod się nie zgadza. Poczekaj na następny i wpisz go od razu.'); }
  try { localStorage.setItem(KK, Date.now()); } catch (_) {} await idb('readwrite', s => s.delete('profil:' + uidN)).catch(() => {});
  await start();
});
let uidN = '';
async function ustaw(all, pierwszy) {
  v.onclick = null; uidN = (await sb.auth.getSession()).data.session.user.id; if (!pierwszy) all = (await sb.auth.mfa.listFactors()).data?.all || [];
  for (const f of all.filter(f => f.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'telefon', issuer: 'OrganistaApp' });
  if (error) return brak(net(error) || 'Nie udało się przygotować kodu.');
  v.innerHTML = `<h1>Kod do wypłat</h1><ol><li>Zainstaluj na telefonie Google Authenticator albo inną aplikację z kodami.</li><li>Dotknij w niej plusa i zeskanuj ten obraz.</li><li>Wpisz niżej 6 cyfr, które się pokażą.</li></ol><img class="qr" alt="Kod QR do zeskanowania"><details><summary>Jesteś teraz na telefonie?</summary><p class="dim">Wybierz w aplikacji „Wpisz klucz konfiguracyjny” i przepisz:</p><div class="sek"></div></details><p class="dim">Tego obrazu i klucza nikomu nie pokazuj.</p><form novalidate>${pole}<button class="b p">Podłącz telefon</button><button type="button" class="b">${pierwszy ? 'Zrobię to później' : 'Wróć'}</button></form>`;
  $('.qr').src = data.totp.qr_code; $('.sek').textContent = data.totp.secret; $('.b:not(.p)').onclick = () => { sessionStorage.setItem('organistaapp-kod-potem', '1'); start(); }; potwierdz(data.id);
}

(location.hash.startsWith('#p=') ? psalm() : sessionStorage.getItem('organistaapp-ustaw') ? (sessionStorage.removeItem('organistaapp-ustaw'), ustaw([])) : start()).catch(e => { console.error(e); brak('Spróbuj ponownie za chwilę.'); });
})();
