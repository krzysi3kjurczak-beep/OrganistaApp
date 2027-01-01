// Jedyna funkcja na serwerze: zaproszenia, psalm z linku, wysyłka powiadomień i zegar przypomnień.
import { createClient } from 'npm:@supabase/supabase-js@2';
import postgres from 'npm:postgres@3';
import webpush from 'npm:web-push@3';
const env = (k: string) => Deno.env.get(k) ?? '';
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default, { auth: { persistSession: false } });
const sql = postgres(env('SUPABASE_DB_URL'), { prepare: false, max: 2, idle_timeout: 20 });
const H = { 'access-control-allow-origin': 'https://krzysi3kjurczak-beep.github.io', 'access-control-allow-headers': 'authorization,x-konto,apikey,content-type,x-client-info,x-supabase-api-version', 'content-type': 'application/json', 'cache-control': 'no-store' };
const odp = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: H });
class Blad extends Error { constructor(m: string, public s = 400) { super(m); } }
const skrot = async (t: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
const ZN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', losuj = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map(x => ZN[x % 32]).join('');
const tekst = (x: unknown, n: number) => String(x ?? '').trim().slice(0, n);

async function kto(req: Request) {
  const { data } = await admin.auth.getUser(req.headers.get('x-konto') ?? ''); if (!data.user) throw new Blad('Zaloguj się jeszcze raz', 401);
  const [k] = await sql`select id, nazwa, rola from public.konta where id = ${data.user.id} and aktywne`; if (!k) throw new Blad('Brak dostępu', 403); return k;
}
/** Zgadywanie kodów: najwyżej 20 złych prób na godzinę w całej aplikacji. */
async function proby(zla = false) { if (zla) await sql`insert into private.proby default values`; await sql`delete from private.proby where kiedy < now() - interval '1 hour'`; const [{ n }] = await sql`select count(*)::int n from private.proby`; if (!zla && n >= 20) throw new Blad('Za dużo prób. Odczekaj godzinę.', 429); }
async function zKodu(kod: unknown) {
  await proby(); const k = tekst(kod, 20).toUpperCase().replace(/[^A-Z0-9]/g, ''), s = await skrot(k);
  const [z] = await sql`select * from private.zaproszenia where skrot = ${s} and wygasa > now()`; if (!z) { await proby(true); throw new Blad('Ten kod się nie zgadza albo wygasł. Poproś organistę o nowy.'); } return z;
}

// --- powiadomienia
let klucze: { pub: string; priv: string } | null = null;
async function vapid() { if (!klucze) { const t = await sql`select nazwa, wartosc from private.tajne where nazwa in ('vapid_pub','vapid_priv')`; const m = Object.fromEntries(t.map(x => [x.nazwa, x.wartosc])); if (!m.vapid_priv) return false; klucze = { pub: m.vapid_pub, priv: m.vapid_priv }; webpush.setVapidDetails('https://krzysi3kjurczak-beep.github.io/OrganistaApp/', klucze.pub, klucze.priv); } return true; }
const NR: Record<string, number> = { organista: 0, ekonom: 1, gwardian: 2, ojciec: 3 };
const dzis = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short' }).format(d).split(' ');
async function wyslij(uid: string, t: string, k: string, x: Record<string, unknown> = {}) {
  if (!await vapid()) return; const [o] = await sql`select k.rola, (select dane from public.wpisy where dzial = 'ustawienia' and id = k.id::text) as u from public.konta k where k.id = ${uid} and k.aktywne`; if (!o) return;
  const r = NR[o.rola], u = o.u ?? {}; if (u.np?.[r] === 0 || u.nt?.[r + k] === 0) return;
  if (r === 0) { const d = dzis()[0]; const ur = await sql`select 1 from public.wpisy where dzial = 'urlopy' and dane->>'a' <= ${d} and dane->>'b' >= ${d} limit 1`; if (ur.length) return; }
  const S = await sql`select id, dane from public.wpisy where dzial = 'urzadzenia' and autor = ${uid}`;
  await Promise.all(S.map(async s => { try { await webpush.sendNotification(s.dane.s, JSON.stringify({ t, ...x }), { TTL: 86400, urgency: 'high' }); } catch (e) { const c = (e as { statusCode?: number }).statusCode; if (c === 404 || c === 410) await sql`delete from public.wpisy where dzial = 'urzadzenia' and id = ${s.id}`; else console.error('push', c); } }));
}
const organista = async () => (await sql`select id from public.konta where rola = 'organista' and aktywne`)[0]?.id as string;
async function wpis(autor: string, adresat: string, t: string, k: string, x: Record<string, unknown>) { await sql`insert into public.wpisy (dzial, id, dane, autor, adresat, wygasa) values ('powiadomienia', ${'s' + Date.now() + losuj(4)}, ${sql.json({ t, k, at: Date.now(), ...x } as never)}, ${autor}, ${adresat}, current_date + 60)`; await wyslij(adresat, t, k, x); }

/** Co 10 minut: przypomnienia dla organisty. */
async function zegar() {
  const [{ ostatnio }] = await sql`select ostatnio from private.zegar`; const teraz = new Date(); await sql`update private.zegar set ostatnio = ${teraz}`;
  const org = await organista(); if (!org) return; const [d, h] = dzis(teraz), [d0, h0] = dzis(new Date(Math.max(+new Date(ostatnio), +teraz - 36e5))), min = (x: string) => +x.slice(0, 2) * 60 + +x.slice(3), A = d0 === d ? min(h0) : -1, B = min(h), minelo = (m: number) => m > A && m <= B;
  const E = await sql`select g.id, g.dane from public.wpisy g where g.dzial in ('granie','granie_ukryte') and g.dane->>'d' = ${d} and not (g.dane ? 'sub') and not exists (select 1 from public.wpisy r where r.dzial = 'grane' and r.id = g.id and (r.dane ? 'g' or g.dzial = 'granie_ukryte'))`;
  for (const { dane: e } of E) { const st = e.a === '18:01' ? 1140 : min(e.a); if (minelo(st + (e.m ?? 60))) await wyslij(org, `${e.t}, ${e.a === '18:01' ? 'po mszy' : e.a.replace(/^0/, '')}: zagrane?`, 'z', { go: 'dzis', dy: d }); }
  const [u] = await sql`select dane from public.wpisy where dzial = 'ustawienia' and id = ${org}`; if (minelo(min(u?.dane?.dz ?? '21:00')) && E.length) await wyslij(org, `Podsumowanie dnia: ${E.length === 1 ? 'jeden wpis czeka' : E.length + ' wpisy czekają'} na potwierdzenie`, 'd', { go: 'dzis', dy: d });
  // zmiana tomu lekcjonarza: listę wylicza aplikacja organisty
  const [lek] = await sql`select dane from public.wpisy where dzial = 'notatki' and id = 'mklek'`; for (const x of lek?.dane?.v ?? []) if (x.d === d && minelo(x.m)) await wpis(org, org, x.t, 'x', { go: 'dzis', dy: d });
  if (minelo(540)) for (const { dane: t } of await sql`select dane from public.wpisy where dzial = 'terminy'`) { const n = Math.round((+new Date(t.a) - +new Date(d)) / 864e5); if (n === 14 || n === 2) await wyslij(org, `${t.n}: za ${n} dni`, 't', { go: 'kal' }); }
  if (minelo(600) && dzis(new Date(+teraz + 864e5))[0].endsWith('-01')) await wyslij(org, 'Koniec miesiąca: sprawdź wypłatę i zaplanuj następny miesiąc', 'k', { go: 'dzis' });
}

const CO: Record<string, (x: Record<string, unknown>, req: Request) => Promise<unknown>> = {
  async utworz(x, req) {
    const o = await kto(req); if (o.rola !== 'organista') throw new Blad('Zaprasza tylko organista', 403);
    const nazwa = tekst(x.nazwa, 80), uid = x.uid ? tekst(x.uid, 40) : null; let rola = tekst(x.rola, 20), email = tekst(x.email, 200).toLowerCase(); if (!nazwa) throw new Blad('Brak imienia');
    if (uid) { const [k] = await sql`select rola from public.konta where id = ${uid}`; if (!k || k.rola === 'organista') throw new Blad('Nie ma takiego konta'); rola = k.rola; email = (await sql`select email from auth.users where id = ${uid}`)[0].email; }
    else { if (!/^\S+@\S+\.\S+$/.test(email)) throw new Blad('Wpisz poprawny e-mail'); if ((await sql`select 1 from auth.users where email = ${email}`).length) throw new Blad('Ten e-mail ma już konto'); if (rola !== 'ojciec' && (await sql`select 1 from public.konta where rola = ${rola}`).length) throw new Blad('Ta funkcja ma już konto'); }
    const k = losuj(8); await sql`delete from private.zaproszenia where nazwa = ${nazwa} or wygasa < now()`; await sql`insert into private.zaproszenia (skrot, nazwa, rola, email, uid) values (${await skrot(k)}, ${nazwa}, ${rola}, ${email}, ${uid})`;
    return { kod: k.slice(0, 4) + '-' + k.slice(4) };
  },
  async cofnij(x, req) { if ((await kto(req)).rola !== 'organista') throw new Blad('Brak dostępu', 403); await sql`delete from private.zaproszenia where nazwa = ${tekst(x.nazwa, 80)}`; return { ok: true }; },
  async sprawdz(x) { const z = await zKodu(x.kod); return { nazwa: z.nazwa, email: z.email, nowe: !z.uid }; },
  async przyjmij(x) {
    const z = await zKodu(x.kod), password = String(x.haslo ?? ''); if (password.length < 12 || password.length > 200) throw new Blad('Hasło musi mieć co najmniej 12 znaków');
    const [u] = await sql`delete from private.zaproszenia where skrot = ${z.skrot} returning skrot`; if (!u) throw new Blad('Ten kod został już użyty');
    const wroc = () => sql`insert into private.zaproszenia ${sql(z as never)}`;
    if (z.uid) { const { error } = await admin.auth.admin.updateUserById(z.uid, { password }); if (error) { await wroc(); throw new Blad('To hasło jest za słabe. Wybierz inne.'); } return { email: z.email }; }
    const { data, error } = await admin.auth.admin.createUser({ email: z.email, password, email_confirm: true }); if (error || !data.user) { await wroc(); throw new Blad(/password/i.test(error?.message ?? '') ? 'To hasło jest za słabe. Wybierz inne.' : 'Nie udało się założyć konta'); }
    try { await sql`insert into public.konta (id, nazwa, rola) values (${data.user.id}, ${z.nazwa}, ${z.rola})`; } catch (e) { await admin.auth.admin.deleteUser(data.user.id); await wroc(); throw e; }
    const org = await organista(); if (org) await wpis(data.user.id, org, `${z.nazwa} założył konto`, 'g', { go: 'set' }); return { email: z.email };
  },
  async push(x, req) { const k = await kto(req), ids = (Array.isArray(x.ids) ? x.ids : []).slice(0, 20).map(i => tekst(i, 120)); if (!ids.length) return { ok: true }; for (const w of await sql`select dane, adresat from public.wpisy where dzial = 'powiadomienia' and autor = ${k.id} and id = any(${ids}) and zmieniono > now() - interval '5 minutes'`) await wyslij(w.adresat, w.dane.t, w.dane.k ?? 'g', { go: w.dane.go, rf: w.dane.rf, dy: w.dane.dy }); return { ok: true }; },
  async psalm(x) { const { p, d } = await psalm(x); return { d, s: p.s, n: p.n, x: p.x, st: p.st, who: p.who, op: p.op }; },
  async psalmodp(x) {
    const { p, d, v, i } = await psalm(x), st = x.st === 'zgoda' ? 'zgoda' : 'odmowa', who = tekst(x.who, 60); if (st === 'zgoda' && !who) throw new Blad('Wpisz swoje imię'); v[i] = { ...p, st, who };
    await sql`update public.wpisy set dane = ${sql.json({ v } as never)} where dzial = 'psalmy' and id = ${d}`; const org = await organista(), dd = `${+d.slice(8)}.${d.slice(5, 7)}`;
    await wpis(org, org, st === 'zgoda' ? `${who} zaśpiewa: ${p.s}, ${dd}` : `${who || 'Osoba z linku'} nie może zaśpiewać: ${p.s}, ${dd}`, 'l', { go: 'dzis', dy: d }); return { st, who };
  },
  async zegar(_x, req) { const [t] = await sql`select wartosc from private.tajne where nazwa = 'zegar'`; if (!t || req.headers.get('x-zegar') !== t.wartosc) throw new Blad('Brak dostępu', 403); await zegar(); return { ok: true }; },
};
async function psalm(x: Record<string, unknown>) {
  await proby(); const d = tekst(x.d, 10), i = Number(x.i), tk = tekst(x.tk, 40), [w] = await sql`select dane from public.wpisy where dzial = 'psalmy' and id = ${d}`, v = w?.dane?.v, p = v?.[i];
  if (!p?.tk || tk.length < 16 || p.tk !== tk) { await proby(true); throw new Blad('Ten link nie działa. Poproś organistę o nowy.'); } if (d < dzis()[0]) throw new Blad('Ten dzień już minął.'); return { p, d, v, i };
}
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: H });
  try { const x = await req.json(), f = Object.hasOwn(CO, x.co) ? CO[x.co] : null; if (!f) throw new Blad('Nie znam takiego polecenia'); return odp(await f(x, req)); }
  catch (e) { if (e instanceof Blad) return odp({ blad: e.message }, e.s); console.error(e); return odp({ blad: 'Coś poszło nie tak. Spróbuj za chwilę.' }, 500); }
});
