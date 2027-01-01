-- OrganistaApp: konta, prawa i jedna wspólna tabela wpisów. Bez danych osobowych, kwot i haseł.
-- Zasada: domyślnie nikt nie ma dostępu do niczego. Prawa nadaje wyłącznie tabela private.prawa.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

create table public.konta (
  id uuid primary key references auth.users(id) on delete cascade,
  nazwa text not null check (length(nazwa) between 1 and 80),
  rola text not null check (rola in ('organista','ekonom','gwardian','ojciec')),
  aktywne boolean not null default true,
  utworzone timestamptz not null default now()
);
create unique index jeden_organista on public.konta (rola) where rola = 'organista';

create function private.rola() returns text language sql stable security definer set search_path = '' as
$$ select k.rola from public.konta k where k.id = (select auth.uid()) and k.aktywne $$;
create function private.kod() returns boolean language sql stable set search_path = '' as
$$ select coalesce((select auth.jwt()->>'aal') = 'aal2', false) $$;

-- czyta/pisze: role, a także 'autor' (tylko własne) i 'adresat' (skierowane do mnie). kod = wymagany kod z telefonu
create table private.prawa (dzial text primary key, czyta text[] not null, pisze text[] not null, kod boolean not null default false);
insert into private.prawa (dzial, czyta, pisze, kod) values
 ('konfiguracja','{organista,ekonom,gwardian,ojciec}','{organista}',false),
 ('miejsca','{organista,ekonom,gwardian,ojciec}','{organista,gwardian}',false),
 ('granie','{organista,ekonom,gwardian,ojciec}','{organista}',false),
 ('granie_dodatki','{organista,ekonom,gwardian,ojciec}','{organista,ekonom,gwardian,ojciec}',false),
 ('granie_miejsca','{organista,ekonom,gwardian,ojciec}','{organista,gwardian}',false),
 ('granie_ukryte','{organista}','{organista}',false),
 ('grane','{organista,ekonom}','{organista}',false),
 ('kasa_stawki','{organista,ekonom}','{organista}',true),
 ('kasa_kwoty','{organista,ekonom}','{organista}',true),
 ('kasa_miesiace','{organista,ekonom}','{organista,ekonom}',true),
 ('kasa_zastepcy','{organista,ekonom}','{ekonom}',true),
 ('kasa_zaplaty','{organista,ekonom}','{ekonom}',true),
 ('kasa_prosby','{organista,ekonom}','{organista}',true),
 ('kasa_zarty','{organista,ekonom}','{organista,ekonom}',true),
 ('zastepcy','{organista,ekonom}','{organista}',false),
 ('zastepcy_kontakty','{organista}','{organista}',false),
 ('zestawy','{organista}','{organista}',false),
 ('notatki','{organista}','{organista}',false),
 ('piesni','{organista,ekonom,gwardian,ojciec}','{organista}',false),
 ('piesni_robocze','{organista}','{organista}',false),
 ('teksty_liturgiczne','{organista,ekonom,gwardian,ojciec}','{organista}',false),
 ('propozycje','{organista,ekonom,gwardian,ojciec}','{organista}',false),
 ('zestawy_ojcow','{ekonom,gwardian,ojciec}','{ekonom,gwardian,ojciec}',false),
 ('prosby','{organista,ekonom,gwardian,ojciec}','{autor}',false),
 ('zamowienia','{organista,ekonom,gwardian,ojciec}','{autor}',false),
 ('polecenia','{organista,ekonom,gwardian,ojciec}','{autor}',false),
 ('uwagi','{organista,ekonom,gwardian,ojciec}','{autor}',false),
 ('odpowiedzi','{organista,ekonom,gwardian,ojciec}','{organista}',false),
 ('kontakty','{organista,autor}','{organista,autor}',false),
 ('zmiany_mszy','{organista,gwardian}','{gwardian}',false),
 ('pytania','{organista,ekonom,gwardian,ojciec}','{organista}',false),
 ('decyzje','{organista,ekonom,gwardian,ojciec}','{organista,gwardian}',false),
 ('decyzje_ojcow','{organista,ekonom,gwardian,ojciec}','{organista,ekonom,gwardian,ojciec}',false),
 ('terminy','{organista,ekonom,gwardian,ojciec}','{organista,gwardian}',false),
 ('ogloszenia','{organista,ekonom,gwardian,ojciec}','{gwardian}',false),
 ('przeczytane','{organista,ekonom,gwardian,ojciec}','{autor}',false),
 ('urlopy','{organista,ekonom,gwardian,ojciec}','{organista}',false),
 ('urlopy_przyjete','{organista,ekonom,gwardian,ojciec}','{gwardian}',false),
 ('psalmy','{organista,ekonom,gwardian,ojciec}','{organista}',false),
 ('wiadomosci','{autor,adresat}','{autor}',false),
 ('powiadomienia','{adresat}','{autor}',false),
 ('ustawienia','{autor}','{autor}',false),
 ('urzadzenia','{autor}','{autor}',false);

create table public.wpisy (
  dzial text not null references private.prawa(dzial),
  id text not null check (length(id) between 1 and 120),
  dane jsonb not null default '{}' check (jsonb_typeof(dane) = 'object' and length(dane::text) < 200000),
  autor uuid not null references public.konta(id) on delete cascade,
  adresat uuid references public.konta(id) on delete cascade,
  wygasa date,
  zmieniono timestamptz not null default now(),
  primary key (dzial, id)
);
create index wpisy_autor on public.wpisy (autor);
create index wpisy_adresat on public.wpisy (adresat) where adresat is not null;
create index wpisy_zmieniono on public.wpisy (zmieniono);
create index wpisy_wygasa on public.wpisy (wygasa) where wygasa is not null;

create function private.moze(p_dzial text, p_autor uuid, p_adresat uuid, p_pisze boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (not p.kod or private.kod()) and (
      r.rola = any(l.kto) or ('autor' = any(l.kto) and p_autor = (select auth.uid())) or ('adresat' = any(l.kto) and p_adresat = (select auth.uid())))
    from private.prawa p, lateral (select case when p_pisze then p.pisze else p.czyta end as kto) l, (select private.rola() as rola) r
    where p.dzial = p_dzial and r.rola is not null), false) $$;

-- autora i działu nie da się podrobić ani zmienić
create function private.pilnuj() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    if tg_op = 'INSERT' then new.autor := (select auth.uid());
    else new.autor := old.autor; new.dzial := old.dzial; new.id := old.id; new.adresat := old.adresat; end if;
  end if;
  new.zmieniono := now();
  if new.dzial = 'kontakty' and (new.wygasa is null or new.wygasa > current_date + 800) then raise exception 'Kontakt musi mieć datę usunięcia'; end if;
  if new.dzial in ('wiadomosci','powiadomienia') and new.adresat is null then raise exception 'Brak adresata'; end if;
  return new;
end $$;
create trigger pilnuj before insert or update on public.wpisy for each row execute function private.pilnuj();

-- wiadomości tylko między organistą a Ojcem
create function private.rozmowa() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.dzial = 'wiadomosci' and not exists (select 1 from public.konta a, public.konta b
     where a.id = new.autor and b.id = new.adresat and b.aktywne and (a.rola = 'organista') <> (b.rola = 'organista'))
  then raise exception 'Wiadomość może iść tylko między organistą a Ojcem'; end if;
  return null;
end $$;
create trigger rozmowa after insert on public.wpisy for each row execute function private.rozmowa();

create function private.sprzataj() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from public.wpisy where wygasa < current_date; return null; end $$;
create trigger sprzataj after insert on public.wpisy for each statement execute function private.sprzataj();

alter table public.konta enable row level security;
alter table public.wpisy enable row level security;
alter table private.prawa enable row level security;
revoke all on public.konta, public.wpisy from anon, authenticated;
revoke all on private.prawa from public, anon, authenticated;
grant select on public.konta to authenticated;
grant update (nazwa, aktywne) on public.konta to authenticated;
grant select, insert, update, delete on public.wpisy to authenticated;

create policy czyta on public.konta for select to authenticated using ((select private.rola()) is not null);
create policy zmienia on public.konta for update to authenticated
  using ((select private.rola()) = 'organista' or ((select private.rola()) = 'gwardian' and rola <> 'organista'))
  with check ((select private.rola()) = 'organista' or ((select private.rola()) = 'gwardian' and rola <> 'organista'));
create function private.pilnuj_kont() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.rola = 'organista' and not new.aktywne then raise exception 'Nie można wyłączyć organisty'; end if;
  if new.aktywne is distinct from old.aktywne and (select auth.uid()) is not null and private.rola() <> 'organista' then raise exception 'Konta włącza i wyłącza tylko organista'; end if;
  return new;
end $$;
create trigger pilnuj_kont before update on public.konta for each row execute function private.pilnuj_kont();

create policy czyta on public.wpisy for select to authenticated
  using ((wygasa is null or wygasa >= current_date) and private.moze(dzial, autor, adresat, false));
create policy dodaje on public.wpisy for insert to authenticated with check (private.moze(dzial, autor, adresat, true));
create policy zmienia on public.wpisy for update to authenticated
  using (private.moze(dzial, autor, adresat, true)) with check (private.moze(dzial, autor, adresat, true));
create policy usuwa on public.wpisy for delete to authenticated
  using (private.moze(dzial, autor, adresat, true) or (dzial = 'powiadomienia' and adresat = (select auth.uid())));

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.rola(), private.kod(), private.moze(text,uuid,uuid,boolean) to authenticated;
