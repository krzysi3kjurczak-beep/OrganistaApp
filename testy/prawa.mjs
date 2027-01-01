// Sprawdza prawa dostępu na czystej bazie: node testy/prawa.mjs
import {PGlite} from '@electric-sql/pglite';import fs from 'fs';
const db=new PGlite();
await db.exec(`create role anon nologin;create role authenticated nologin;create schema auth;create table auth.users(id uuid primary key);grant usage on schema auth to anon,authenticated;`);
await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
grant execute on all functions in schema auth to anon,authenticated;grant usage on schema public to anon,authenticated;`);
for(const f of ['001_fundament','002_wymiana'])await db.exec(fs.readFileSync(new URL('../supabase/'+f+'.sql',import.meta.url),'utf8'));
const U={organista:1,ekonom:2,gwardian:3,ojciec:4,obcy:5,wylaczony:6},id=k=>`00000000-0000-0000-0000-00000000000${U[k]}`;
for(const k in U)await db.query('insert into auth.users values($1)',[id(k)]);
for(const k of ['organista','ekonom','gwardian','ojciec'])await db.query('insert into public.konta(id,nazwa,rola) values($1,$2,$2)',[id(k),k]);
await db.query(`insert into public.konta(id,nazwa,rola,aktywne) values($1,'x','ekonom',false)`,[id('wylaczony')]);
let ok=0,zle=0;const spr=(n,w,o)=>{if(w===o)ok++;else{zle++;console.log('BŁĄD:',n,'jest',w,'powinno',o)}};
const jako=async(k,aal,sql,p=[])=>{await db.exec(`begin;set local role ${k==='anon'?'anon':'authenticated'};`);try{await db.query(`select set_config('request.jwt.claims',$1,true)`,[k==='anon'?'':JSON.stringify({sub:id(k),aal})]);const r=await db.query(sql,p);await db.exec('commit');return r.rows.length||r.affectedRows||0}catch(e){await db.exec('rollback');return'odmowa'}};
const P=(await db.query('select * from private.prawa')).rows,org=id('organista'),KTO=['organista','ekonom','gwardian','ojciec','obcy','wylaczony','anon'];
for(const p of P){const adr=p.dzial==='wiadomosci'||p.dzial==='powiadomienia'?id('ojciec'):null,wyg=p.dzial==='kontakty'?'2099-01-01':null;
 if(wyg)await db.exec(`update private.prawa set dzial=dzial`);
 await db.query(`insert into public.wpisy(dzial,id,autor,adresat,wygasa) values($1,'t',$2,$3,current_date+$4::int)`,[p.dzial,org,adr,wyg?30:null]);
 for(const k of KTO)for(const aal of ['aal1','aal2']){const rola=['obcy','wylaczony','anon'].includes(k)?null:k,ma=(l,autor)=>!!rola&&(!p.kod||aal==='aal2')&&(l.includes(rola)||l.includes('autor')&&autor===k||l.includes('adresat')&&k==='ojciec'&&!!adr);
  const c=await jako(k,aal,`select 1 from public.wpisy where dzial=$1 and id='t'`,[p.dzial]);spr(`${p.dzial} czyta ${k} ${aal}`,c===1,ma(p.czyta,'organista'));
  const z=await jako(k,aal,`update public.wpisy set dane='{"a":1}' where dzial=$1 and id='t' returning 1`,[p.dzial]);const w=ma(p.pisze,'organista')&&!(p.pisze.includes('adresat'));spr(`${p.dzial} zmienia ${k} ${aal}`,z===1,w&&ma(p.czyta,'organista'));
  const cel=p.dzial==='wiadomosci'?(k==='organista'?id('ojciec'):org):adr;
  const d=await jako(k,aal,`insert into public.wpisy(dzial,id,autor,adresat,wygasa) values($1,$2,$3,$4,current_date+$5::int)`,[p.dzial,'n'+k+aal,org,cel,wyg?30:null]);spr(`${p.dzial} dodaje ${k} ${aal}`,d!=='odmowa',ma(p.pisze,k));
 }}
// autor nie do podrobienia
const a=(await db.query(`select autor from public.wpisy where dzial='uwagi' and id='nojciecaal1'`)).rows[0].autor;spr('autor podstawiony przez bazę',a,id('ojciec'));
spr('cudzej uwagi nie zmieni',await jako('ekonom','aal2',`update public.wpisy set dane='{}' where dzial='uwagi' and id='nojciecaal1'`),0);
spr('cudzej wiadomości nie czyta',await jako('ekonom','aal2',`select 1 from public.wpisy where dzial='wiadomosci' and id='nojciecaal1'`),0);
spr('wiadomość Ojciec do Ojca',await jako('ojciec','aal1',`insert into public.wpisy(dzial,id,adresat) values('wiadomosci','oo',$1)`,[id('ekonom')]),'odmowa');
spr('działu nie przestawi',await (async()=>{await jako('ojciec','aal1',`update public.wpisy set dzial='granie' where dzial='uwagi' and id='nojciecaal1'`);return(await db.query(`select count(*)::int n from public.wpisy where id='nojciecaal1' and dzial='uwagi'`)).rows[0].n})(),1);
spr('własne powiadomienie usuwa',await jako('ojciec','aal1',`delete from public.wpisy where dzial='powiadomienia' and id='t'`),1);
spr('sam sobie roli nie zmieni',await jako('ojciec','aal1',`update public.konta set rola='ekonom' where id=$1`,[id('ojciec')]),'odmowa');
spr('konta nie założy',await jako('obcy','aal1',`insert into public.konta(id,nazwa,rola) values($1,'x','ekonom')`,[id('obcy')]),'odmowa');
spr('obcy nie widzi kont',await jako('obcy','aal2',`select 1 from public.konta`),0);
spr('gwardian zmienia nazwę Ojca',await jako('gwardian','aal1',`update public.konta set nazwa='y' where id=$1`,[id('ojciec')]),1);
spr('gwardian nie wyłącza kont',await jako('gwardian','aal1',`update public.konta set aktywne=false where id=$1`,[id('ojciec')]),'odmowa');
spr('praw nikt nie czyta',await jako('organista','aal2',`select 1 from private.prawa`),'odmowa');
await db.exec(`alter table public.wpisy disable trigger pilnuj;update public.wpisy set wygasa=current_date-1 where dzial='kontakty' and id='t';alter table public.wpisy enable trigger pilnuj;`);
spr('wygasły kontakt niewidoczny',await jako('organista','aal2',`select 1 from public.wpisy where dzial='kontakty' and id='t'`),0);
await jako('organista','aal1',`insert into public.wpisy(dzial,id) values('notatki','z')`);spr('wygasły kontakt usunięty',(await db.query(`select count(*)::int n from public.wpisy where dzial='kontakty' and id='t'`)).rows[0].n,0);
// zapis paczką: bez prawa nic nie przejdzie, reszta paczki się zapisuje
const rpc=async(k,aal,sql,p)=>{await db.exec('begin;set local role authenticated;');await db.query(`select set_config('request.jwt.claims',$1,true)`,[JSON.stringify({sub:id(k),aal})]);const r=(await db.query(sql,p)).rows[0];await db.exec('commit');return Object.values(r)[0]};
const Z=await rpc('ojciec','aal1','select public.zapisz($1::jsonb)',[JSON.stringify([{z:'granie',i:'hak',d:{a:1}},{z:'kasa_stawki',i:'hak',d:{}},{z:'uwagi',i:'ok1',d:{t:'x'}},{z:'powiadomienia',i:'p1',d:{t:'x'},a:org},{z:'uwagi',i:'t',d:null}])]);
spr('odrzucone z paczki',JSON.stringify(Z),JSON.stringify(['granie/hak','kasa_stawki/hak']));spr('cudzej uwagi nie skasował',(await db.query(`select count(*)::int n from public.wpisy where dzial='uwagi' and id='t'`)).rows[0].n,1);
const B=await rpc('ojciec','aal2','select public.pobierz()',[]);spr('Ojciec nie pobiera pieniędzy ani planów',B.w.filter(w=>/^kasa|^grane$|^zestawy$|ukryte|notatki|rozliczenia|zastepcy/.test(w[0])).length,0);spr('liczba wpisów zgodna',B.n,B.w.length);
spr('obcy pobiera zero',(await rpc('obcy','aal2','select public.pobierz()',[])).n,0);
console.log(`Sprawdzeń: ${ok+zle}, błędów: ${zle}`);process.exit(zle?1:0);
