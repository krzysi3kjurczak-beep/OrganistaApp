-- Rzeczy, których nie widzi żadna aplikacja, tylko funkcja na serwerze: kody zaproszeń (jako skróty), klucze powiadomień, zegar.
create table private.zaproszenia (
  skrot text primary key, nazwa text not null, rola text not null check (rola in ('ekonom','gwardian','ojciec')),
  email text not null default '', uid uuid references auth.users(id) on delete cascade, wygasa timestamptz not null default now() + interval '7 days');
create table private.tajne (nazwa text primary key, wartosc text not null);
create table private.proby (kiedy timestamptz not null default now());
create table private.zegar (jeden boolean primary key default true check (jeden), ostatnio timestamptz not null default now());
insert into private.zegar default values;
alter table private.zaproszenia enable row level security; alter table private.tajne enable row level security;
alter table private.proby enable row level security; alter table private.zegar enable row level security;
revoke all on private.zaproszenia, private.tajne, private.proby, private.zegar from public, anon, authenticated;
