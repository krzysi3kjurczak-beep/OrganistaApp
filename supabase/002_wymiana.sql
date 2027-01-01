-- Wymiana danych z aplikacją: jedno małe zapytanie o zmiany i jeden zapis całej paczki. Prawa dalej pilnuje RLS.
insert into private.prawa (dzial, czyta, pisze, kod) values
 ('rozliczenia','{organista,ekonom}','{organista,ekonom}',false) on conflict do nothing;

-- zmiany od podanej chwili i liczba widocznych wpisów (po niej aplikacja poznaje, że coś usunięto)
create function public.pobierz(p_od timestamptz default null, p_kasa boolean default false) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('t', now(), 'k', (select jsonb_agg(jsonb_build_object('id',k.id,'nazwa',k.nazwa,'rola',k.rola,'aktywne',k.aktywne,'utworzone',k.utworzone)) from public.konta k), 'n', (select count(*) from public.wpisy),
    'w', coalesce((select jsonb_agg(jsonb_build_array(w.dzial, w.id, w.dane, w.autor, w.adresat)) from public.wpisy w
      where p_od is null or w.zmieniono >= p_od - interval '10 seconds' or (p_kasa and w.dzial like 'kasa%')), '[]')) $$;
create function public.klucze() returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(w.dzial || '/' || w.id), '[]') from public.wpisy w $$;

-- p: [{z: dział, i: id, d: dane albo null (usuń), a: adresat, w: wygasa}]; zwraca klucze, na które nie ma zgody
create function public.zapisz(p jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare x jsonb; zle jsonb := '[]';
begin
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 3000 then raise exception 'Za duża paczka'; end if;
  for x in select * from jsonb_array_elements(p) loop
    begin
      if jsonb_typeof(x->'d') = 'null' then
        delete from public.wpisy where dzial = x->>'z' and id = x->>'i';
      else
        update public.wpisy set dane = x->'d', wygasa = (x->>'w')::date where dzial = x->>'z' and id = x->>'i';
        if not found then insert into public.wpisy (dzial, id, dane, autor, adresat, wygasa)
          values (x->>'z', x->>'i', x->'d', (select auth.uid()), (x->>'a')::uuid, (x->>'w')::date); end if;
      end if;
    exception when others then zle := zle || jsonb_build_array((x->>'z') || '/' || (x->>'i'));
    end;
  end loop;
  return zle;
end $$;
revoke execute on function public.pobierz(timestamptz,boolean), public.klucze(), public.zapisz(jsonb) from public, anon;
grant execute on function public.pobierz(timestamptz,boolean), public.klucze(), public.zapisz(jsonb) to authenticated;

-- Szybciej: działy, które w całości wolno czytać, baza ustala raz na zapytanie, a nie przy każdym wpisie.
create function private.dzialy(p_pisze boolean) returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.dzial), '{}') from private.prawa p, (select private.rola() as rola) r
  where r.rola is not null and (not p.kod or private.kod()) and r.rola = any(case when p_pisze then p.pisze else p.czyta end) $$;
revoke execute on function private.dzialy(boolean) from public, anon;
grant execute on function private.dzialy(boolean) to authenticated;
drop policy czyta on public.wpisy;
create policy czyta on public.wpisy for select to authenticated using ((wygasa is null or wygasa >= current_date)
  and (dzial = any((select private.dzialy(false))::text[]) or ((autor = (select auth.uid()) or adresat = (select auth.uid())) and private.moze(dzial, autor, adresat, false))));

-- Nuty: zamknięty magazyn. Czytają uprawnieni, dodaje i usuwa tylko organista. Najwyżej 3 MB na plik.
do $$ begin if exists (select 1 from pg_namespace where nspname = 'storage') then
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('nuty','nuty',false,3145728,'{image/webp,image/jpeg,image/png}') on conflict (id) do nothing;
  create policy nuty_czyta on storage.objects for select to authenticated using (bucket_id = 'nuty' and (select private.rola()) is not null);
  create policy nuty_dodaje on storage.objects for insert to authenticated with check (bucket_id = 'nuty' and (select private.rola()) = 'organista');
  create policy nuty_usuwa on storage.objects for delete to authenticated using (bucket_id = 'nuty' and (select private.rola()) = 'organista');
end if; end $$;
