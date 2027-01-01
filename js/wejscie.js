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
  <div class="pw"><label>Hasło<input name="h" type="password" autocomplete="current-password"></label><button type="button" aria-pressed="false">Pokaż</button></div><p class="err" role="alert">${esc(msg)}</p><button class="b p">Zaloguj się</button></form><p class="dim">Nie pamiętasz hasła? Poproś organistę o nowy link.</p>${Instalacja.mozna() ? '<button class="link" type="button" data-i="jak">Jak zainstalować aplikację</button>' : ''}`;
  $('[data-i=jak]')?.addEventListener('click', () => Instalacja.pokaz(v, login, true));
  const o = $('.pw button'), h = $('[name=h]'); o.onclick = () => { const s = h.type === 'password'; h.type = s ? 'text' : 'password'; o.textContent = s ? 'Ukryj' : 'Pokaż'; o.setAttribute('aria-pressed', s); };
  form(async f => {
    const email = f.e.value.trim(), password = f.h.value; if (!email || !password) return err('Wpisz e-mail i hasło.');
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return err(net(error) || 'E-mail albo hasło się nie zgadza.');
    await start();
  });
}

async function wyloguj(msg) { await sb.auth.signOut({ scope: 'local' }).catch(() => {}); login(msg); }

async function start() {
  const { data: { session } } = await sb.auth.getSession(); if (!session) return login();
  const { data: k, error } = await sb.from('konta').select('nazwa,rola,aktywne').eq('id', session.user.id).maybeSingle();
  if (error) { if (error.code === 'PGRST301' || /jwt/i.test(error.message)) return wyloguj('Sesja wygasła. Zaloguj się jeszcze raz.'); return brak(net(error) || 'Nie udało się połączyć z bazą.'); }
  if (!k?.aktywne) return wyloguj('To konto nie ma dostępu. Skontaktuj się z organistą.');
  const { data: m } = await sb.auth.mfa.listFactors(), { data: a } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  dom(k, m?.totp?.[0], a?.currentLevel === 'aal2', m?.all || []);
}

function brak(t) { v.innerHTML = `${LOGO}<h1>Nie mogę się połączyć</h1><p>${esc(t)}</p><button class="b p">Spróbuj ponownie</button>`; $('.b').onclick = start; }

function dom(k, kod, aal2, all) {
  const kasa = k.rola === 'organista' || k.rola === 'ekonom';
  v.innerHTML = `${LOGO}<h1>Szczęść Boże!</h1><p>Logowanie działa. ${ROLE[k.rola] ? `Twoja rola: <b>${esc(ROLE[k.rola])}</b>.` : ''}</p><p class="dim">Ekrany aplikacji pojawią się tutaj, gdy zostaną podłączone do bazy.</p>
  ${kasa ? `<div class="card"><h2>Kod do wypłat</h2>${kod ? `<p class="ok">${aal2 ? 'Kod przyjęty. Panel wypłat będzie otwarty.' : 'Telefon jest podłączony.'}</p>${aal2 ? '' : '<button class="b p" data-a="spr">Sprawdź kod</button>'}` : '<p>Pieniądze otworzy tylko kod z Twojego telefonu. Ustaw go teraz, zajmie to minutę.</p><button class="b p" data-a="ust">Ustaw kod</button>'}</div>` : ''}<button class="b" data-a="wyl">Wyloguj się</button>${Instalacja.mozna() ? '<button class="link" data-a="jak">Jak zainstalować aplikację</button>' : ''}`;
  v.onclick = e => { const a = e.target.dataset.a; if (a === 'wyl') wyloguj(); if (a === 'jak') Instalacja.pokaz(v, start, true); if (a === 'ust') ustaw(all); if (a === 'spr') sprawdz(kod.id); };
}

const pole = '<label>6 cyfr z aplikacji<input class="kod" name="k" inputmode="numeric" autocomplete="one-time-code" maxlength="7"></label><p class="err" role="alert"></p>';
/** Sprawdza kod; po poprawnym baza wpuszcza do działów z pieniędzmi. */
const potwierdz = id => form(async f => {
  const code = f.k.value.replace(/\D/g, ''); if (code.length !== 6) return err('Kod ma 6 cyfr.');
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: id, code });
  if (error) { f.k.value = ''; return err(net(error) || 'Kod się nie zgadza. Poczekaj na następny i wpisz go od razu.'); }
  await start();
});
function sprawdz(id) { v.onclick = null; v.innerHTML = `<h1>Podaj kod</h1><p class="dim">Otwórz na telefonie aplikację z kodami i przepisz kod dla OrganistaApp.</p><form novalidate>${pole}<button class="b p">Sprawdź</button><button type="button" class="b">Wróć</button></form>`; $('.b:not(.p)').onclick = start; potwierdz(id); }

async function ustaw(all) {
  v.onclick = null;
  for (const f of all.filter(f => f.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'telefon', issuer: 'OrganistaApp' });
  if (error) return brak(net(error) || 'Nie udało się przygotować kodu.');
  v.innerHTML = `<h1>Kod do wypłat</h1><ol><li>Zainstaluj na telefonie Google Authenticator albo inną aplikację z kodami.</li><li>Dotknij w niej plusa i zeskanuj ten obraz.</li><li>Wpisz niżej 6 cyfr, które się pokażą.</li></ol><img class="qr" alt="Kod QR do zeskanowania"><details><summary>Jesteś teraz na telefonie?</summary><p class="dim">Wybierz w aplikacji „Wpisz klucz konfiguracyjny” i przepisz:</p><div class="sek"></div></details><p class="dim">Tego obrazu i klucza nikomu nie pokazuj.</p><form novalidate>${pole}<button class="b p">Podłącz telefon</button><button type="button" class="b">Wróć</button></form>`;
  $('.qr').src = data.totp.qr_code; $('.sek').textContent = data.totp.secret; $('.b:not(.p)').onclick = start; potwierdz(data.id);
}

start().catch(() => brak('Spróbuj ponownie za chwilę.'));
})();
