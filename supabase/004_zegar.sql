-- Zegar przypomnień: co 10 minut baza budzi funkcję na serwerze hasłem, które zna tylko ona.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('organistaapp-zegar', '*/10 * * * *', $$ select net.http_post(
  url := 'https://yzojajwjxtxiqyhgdawx.supabase.co/functions/v1/organista',
  headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl6b2phandqeHR4aXF5aGdkYXd4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg3ODY0MDYsImV4cCI6MjExNDM2MjQwNn0.Fx4ukN_ieH7USTvST-44mar3HPWDQBoOXApytsGkSfg', 'x-zegar', (select wartosc from private.tajne where nazwa = 'zegar')),
  body := '{"co":"zegar"}'::jsonb) $$);
-- aplikacja używana raz w tygodniu nie uśpi darmowego projektu, bo zegar chodzi cały czas
