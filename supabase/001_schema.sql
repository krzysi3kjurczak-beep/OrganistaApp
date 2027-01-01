-- OrganistaApp: tabele i zabezpieczenia. Brak tu danych osobowych, kwot i haseł.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from public, anon;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  role text not null check (role in ('organista','wyplaty','ojciec')),
  simple_start boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index one_organist on public.profiles (role) where role = 'organista';

-- rola zalogowanej osoby; brak profilu albo konto wyłączone = brak dostępu
create function private.role() returns text language sql stable security definer set search_path = '' as
$$ select p.role from public.profiles p where p.id = (select auth.uid()) and p.active $$;
create function private.is_member() returns boolean language sql stable set search_path = '' as
$$ select private.role() is not null $$;
create function private.is_org() returns boolean language sql stable set search_path = '' as
$$ select coalesce(private.role() = 'organista', false) $$;
-- pieniądze: tylko organista i Ojciec od wypłat, i tylko po podaniu kodu (aal2)
create function private.can_money() returns boolean language sql stable set search_path = '' as
$$ select coalesce(private.role() in ('organista','wyplaty') and (select auth.jwt()->>'aal') = 'aal2', false) $$;

create table public.templates (
  id bigint generated always as identity primary key,
  name text not null, start_time time not null, end_time time not null,
  kind text not null default 'msza', archived boolean not null default false
);
create table public.substitutes (
  id bigint generated always as identity primary key,
  name text not null, contact text not null default '', note text not null default ''
);
create table public.shifts (
  id bigint generated always as identity primary key,
  day date not null, start_time time not null, end_time time not null,
  title text not null, template_id bigint references public.templates(id) on delete set null,
  substitute_name text, celebrant text, note text not null default '',
  request_id bigint, created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index on public.shifts (day);
create table public.requests (
  id bigint generated always as identity primary key,
  created_by uuid not null default auth.uid() references public.profiles(id),
  kind text not null, day date not null, start_time time not null, end_time time,
  place text not null default '', celebrant text, note text not null default '',
  status text not null default 'nowa' check (status in ('nowa','zagram','zastepstwo','nie_moge','odwolana')),
  reason text, substitute_name text, answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.requests (created_by);
alter table public.shifts add foreign key (request_id) references public.requests(id) on delete set null;
create index on public.shifts (request_id);
create index on public.shifts (template_id);

create table public.songs (
  id bigint generated always as identity primary key,
  number text unique, title text not null, section text not null default '',
  own boolean not null default false, original_text text, source text,
  created_at timestamptz not null default now()
);
create table public.song_edits (song_id bigint primary key references public.songs(id) on delete cascade,
  body text not null, updated_at timestamptz not null default now());
create table public.repertoire (
  id bigint generated always as identity primary key,
  day date not null, shift_id bigint references public.shifts(id) on delete cascade,
  part text not null, song_id bigint references public.songs(id) on delete set null,
  title text not null, number text, pos int not null default 0, shared boolean not null default false
);
create index on public.repertoire (day); create index on public.repertoire (shift_id); create index on public.repertoire (song_id);
create table public.song_proposals (
  id bigint generated always as identity primary key,
  created_by uuid not null default auth.uid() references public.profiles(id),
  day date not null, shift_id bigint references public.shifts(id) on delete set null,
  song_id bigint references public.songs(id) on delete set null, title text not null,
  link text check (link is null or link ~ '^https://'), note text not null default '',
  status text not null default 'nowa' check (status in ('nowa','zagram','nie_tym_razem')),
  reason text, created_at timestamptz not null default now()
);
create index on public.song_proposals (created_by); create index on public.song_proposals (shift_id); create index on public.song_proposals (song_id);

-- PIENIĄDZE: osobne tabele
create table public.pay_rates (
  id bigint generated always as identity primary key,
  template_id bigint unique references public.templates(id) on delete cascade,
  hourly numeric(8,2) check (hourly >= 0), flat numeric(8,2) check (flat >= 0),
  paid_minutes int check (paid_minutes > 0)
);
create table public.shift_pay (
  shift_id bigint primary key references public.shifts(id) on delete cascade,
  paid_minutes int not null default 0 check (paid_minutes >= 0),
  amount numeric(10,2) not null check (amount >= 0)
);
create table public.payouts (
  month date primary key check (extract(day from month) = 1),
  amount numeric(10,2) not null check (amount >= 0), report jsonb not null default '{}',
  status text not null default 'wyslana' check (status in ('wyslana','pytanie','kompletna','zaplacona')),
  sent_at timestamptz not null default now(), paid_at timestamptz
);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null, view text, read_at timestamptz, created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);
create table public.user_settings (user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  data jsonb not null default '{}');

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select,insert,update,delete on public.%I to authenticated', t);
  end loop;
end $$;
alter table public.profiles no force row level security;

-- PROFILE: każdy uprawniony widzi listę, zmienia tylko organista; kont nie da się założyć samemu
create policy s on public.profiles for select to authenticated using ((select private.is_member()));
create policy u on public.profiles for update to authenticated using ((select private.is_org())) with check ((select private.is_org()));
revoke insert, delete on public.profiles from authenticated;
revoke update on public.profiles from authenticated;
grant update (name, simple_start, active, role) on public.profiles to authenticated;
create function private.keep_organist() returns trigger language plpgsql set search_path = '' as $$
begin if old.role='organista' and (new.role<>'organista' or not new.active) then raise exception 'Nie można wyłączyć organisty'; end if; return new; end $$;
create trigger keep_organist before update on public.profiles for each row execute function private.keep_organist();

-- wspólne do czytania, zmienia organista
do $$ declare t text; begin
  foreach t in array array['templates','shifts','songs','song_edits'] loop
    execute format('create policy s on public.%I for select to authenticated using ((select private.is_member()))', t);
    execute format('create policy i on public.%I for insert to authenticated with check ((select private.is_org()))', t);
    execute format('create policy u on public.%I for update to authenticated using ((select private.is_org())) with check ((select private.is_org()))', t);
    execute format('create policy d on public.%I for delete to authenticated using ((select private.is_org()))', t);
  end loop;
end $$;
create policy o on public.substitutes for all to authenticated using ((select private.is_org())) with check ((select private.is_org()));

create policy s on public.repertoire for select to authenticated using ((select private.is_org()) or (shared and (select private.is_member())));
create policy i on public.repertoire for insert to authenticated with check ((select private.is_org()));
create policy u on public.repertoire for update to authenticated using ((select private.is_org())) with check ((select private.is_org()));
create policy d on public.repertoire for delete to authenticated using ((select private.is_org()));

-- prośby i propozycje: Ojciec dodaje swoje, odpowiada tylko organista
create policy s on public.requests for select to authenticated using ((select private.is_member()));
create policy i on public.requests for insert to authenticated with check ((select private.is_member()) and created_by=(select auth.uid()) and status='nowa' and reason is null and substitute_name is null and answered_at is null);
create policy u on public.requests for update to authenticated using ((select private.is_org())) with check ((select private.is_org()));
create policy c on public.requests for update to authenticated using ((select private.is_member()) and created_by=(select auth.uid()) and status<>'odwolana') with check (created_by=(select auth.uid()) and status='odwolana');
create policy s on public.song_proposals for select to authenticated using ((select private.is_org()) or ((select private.is_member()) and created_by=(select auth.uid())));
create policy i on public.song_proposals for insert to authenticated with check ((select private.is_member()) and created_by=(select auth.uid()) and status='nowa' and reason is null);
create policy u on public.song_proposals for update to authenticated using ((select private.is_org())) with check ((select private.is_org()));
create policy d on public.song_proposals for delete to authenticated using ((select private.is_member()) and created_by=(select auth.uid()) and status='nowa');

-- PIENIĄDZE
create policy s on public.pay_rates for select to authenticated using ((select private.can_money()) and (select private.is_org()));
create policy w on public.pay_rates for all to authenticated using ((select private.can_money()) and (select private.is_org())) with check ((select private.can_money()) and (select private.is_org()));
create policy w on public.shift_pay for all to authenticated using ((select private.can_money()) and (select private.is_org())) with check ((select private.can_money()) and (select private.is_org()));
create policy s on public.payouts for select to authenticated using ((select private.can_money()));
create policy i on public.payouts for insert to authenticated with check ((select private.can_money()) and (select private.is_org()));
create policy u on public.payouts for update to authenticated using ((select private.can_money())) with check ((select private.can_money()));
create policy d on public.payouts for delete to authenticated using ((select private.can_money()) and (select private.is_org()) and status<>'zaplacona');
create function private.guard_payout() returns trigger language plpgsql set search_path = '' as $$
begin
  if not private.is_org() and (new.amount, new.report, new.month, new.sent_at) is distinct from (old.amount, old.report, old.month, old.sent_at)
  then raise exception 'Kwotę zmienia tylko organista'; end if;
  if old.status='zaplacona' and (new.amount, new.report) is distinct from (old.amount, old.report)
  then raise exception 'Miesiąc jest już zapłacony'; end if;
  return new; end $$;
create trigger guard_payout before update on public.payouts for each row execute function private.guard_payout();

create policy s on public.notifications for select to authenticated using ((select private.is_member()) and user_id=(select auth.uid()));
create policy u on public.notifications for update to authenticated using ((select private.is_member()) and user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy d on public.notifications for delete to authenticated using ((select private.is_member()) and user_id=(select auth.uid()));
revoke insert, update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy o on public.user_settings for all to authenticated using ((select private.is_member()) and user_id=(select auth.uid())) with check ((select private.is_member()) and user_id=(select auth.uid()));

-- POWIADOMIENIA tworzy baza; nigdy nie zawierają kwot
create function private.notify() returns trigger language plpgsql security definer set search_path = '' as $$
declare me text := (select name from public.profiles where id = auth.uid());
begin
  if tg_table_name='requests' then
    if tg_op='INSERT' then
      insert into public.notifications(user_id,body,view) select id, me||' prosi o organistę: '||new.kind||', '||to_char(new.day,'DD.MM')||' '||to_char(new.start_time,'HH24:MI'),'prosby' from public.profiles where role='organista' and active and id<>new.created_by;
    elsif new.status is distinct from old.status then
      if new.status='odwolana' then
        insert into public.notifications(user_id,body,view) select id, me||' odwołał prośbę: '||new.kind||', '||to_char(new.day,'DD.MM'),'prosby' from public.profiles where role='organista' and active and id<>auth.uid();
      else
        insert into public.notifications(user_id,body,view) select id, new.kind||', '||to_char(new.day,'DD.MM')||': '||case new.status when 'zagram' then 'organista zagra' when 'zastepstwo' then 'zagra zastępca '||coalesce(new.substitute_name,'') else 'organista nie może. '||coalesce(new.reason,'') end,'prosby'
        from public.profiles where active and role<>'organista' and (id=new.created_by or new.status='zastepstwo');
      end if;
    end if;
  elsif tg_table_name='song_proposals' then
    if tg_op='INSERT' then
      insert into public.notifications(user_id,body,view) select id, me||' proponuje pieśń na '||to_char(new.day,'DD.MM')||': '||new.title,'prosby' from public.profiles where role='organista' and active and id<>new.created_by;
    elsif new.status is distinct from old.status then
      insert into public.notifications(user_id,body,view) values (new.created_by, new.title||' ('||to_char(new.day,'DD.MM')||'): '||case new.status when 'zagram' then 'organista zagra' else 'nie tym razem. '||coalesce(new.reason,'') end,'propozycje');
    end if;
  elsif tg_table_name='shifts' then
    if new.substitute_name is not null and new.request_id is null and (tg_op='INSERT' or new.substitute_name is distinct from old.substitute_name) then
      insert into public.notifications(user_id,body,view) select id,'Zastępstwo '||to_char(new.day,'DD.MM')||' '||to_char(new.start_time,'HH24:MI')||': zagra '||new.substitute_name,'kalendarz' from public.profiles where active and role<>'organista';
    end if;
  elsif tg_table_name='payouts' then
    if tg_op='INSERT' then
      insert into public.notifications(user_id,body,view) select id,'Jest nowe podsumowanie miesiąca','wyplaty' from public.profiles where active and role='wyplaty';
    elsif new.status is distinct from old.status then
      insert into public.notifications(user_id,body,view) select id, case new.status when 'pytanie' then 'Ojciec pyta: czy to już wszystko?' when 'kompletna' then 'Organista potwierdza: to już wszystko' when 'zaplacona' then 'Miesiąc oznaczony jako zapłacony' else 'Podsumowanie miesiąca zmienione' end,'wyplaty'
      from public.profiles where active and role in ('organista','wyplaty') and id<>auth.uid();
    end if;
  end if;
  return new; end $$;
do $$ declare t text; begin foreach t in array array['requests','song_proposals','shifts','payouts'] loop
  execute format('create trigger notify after insert or update on public.%I for each row execute function private.notify()', t); end loop; end $$;

-- Ojciec wybiera, kto odprawia: tylko to jedno pole
create function private.set_celebrant_impl(p_shift bigint, p_name text) returns void language plpgsql security definer set search_path = '' as $$
begin if private.role() is null then raise exception 'Brak dostępu'; end if;
  update public.shifts set celebrant = nullif(left(trim(p_name),80),'') where id = p_shift; end $$;
create function public.set_celebrant(p_shift bigint, p_name text) returns void language sql set search_path = '' as
$$ select private.set_celebrant_impl(p_shift, p_name) $$;
revoke execute on all functions in schema private from public, anon;
grant execute on function private.role(), private.is_member(), private.is_org(), private.can_money(), private.set_celebrant_impl(bigint,text) to authenticated;
revoke execute on function public.set_celebrant(bigint,text) from public, anon;
grant execute on function public.set_celebrant(bigint,text) to authenticated;
