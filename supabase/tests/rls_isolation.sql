-- Strumstrip — prova di isolamento dei dati (RLS + permessi), sicura in produzione.
-- Esegui in Supabase → SQL Editor. Crea due clienti fittizi e dati di prova DENTRO una transazione,
-- verifica cosa vede/scrive ciascun ruolo e termina con un errore volontario che ANNULLA tutto:
-- nessun dato resta nel database. Il risultato è nel messaggio d'errore "RISULTATI".
-- Esito atteso (1/12/2026): B vede 0 dati di A, ogni scrittura di B su A "bloccato", A vede 1 di ogni suo dato
-- (albi: 1), ANON vede solo impostazioni/originals/stili e può solo inviare un contatto non gestito.
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  qa uuid; oa uuid; n int; r text := ''; ok boolean;
begin
  insert into auth.users(id, aud, role, email, created_at, updated_at) values
    (a, 'authenticated', 'authenticated', 'rls-test-a@example.invalid', now(), now()),
    (b, 'authenticated', 'authenticated', 'rls-test-b@example.invalid', now(), now());
  insert into public.profiles(id, full_name) values (a, 'Test A'), (b, 'Test B') on conflict (id) do nothing;
  insert into public.quotes(customer_id, title, package, pages, price, status, project_brief) values (a, 'TEST A', 'STORY', 10, 50, 'pending', '{"x":1}') returning id into qa;
  insert into public.orders(customer_id, title, package, pages, completed_pages, price, status, project_brief, source_quote_id) values (a, 'TEST A', 'STORY', 10, 0, 50, 'brief', '{}', qa) returning id into oa;
  insert into public.revisions(order_id, customer_id, page_number, request, status) values (oa, a, 1, 'test', 'open');
  insert into public.project_references(customer_id, quote_id, category, file_path) values (a, qa, 'other', a||'/'||qa||'/01.jpg');
  insert into storage.objects(bucket_id, name, owner) values ('strumstrip-references', a||'/'||qa||'/01.jpg', a);
  insert into public.shop_orders(customer_id, items, total) values (a, '[{"issue":6,"edition":"digital","qty":1}]', 0);
  insert into public.library_access(customer_id, issue) values (a, 6);
  insert into storage.objects(bucket_id, name) values ('library', '6/page-001.webp'), ('library', '7/page-001.webp');
  insert into public.notifications(user_id, title) values (a, 'TEST');
  insert into public.contact_messages(name, email, message, consent) values ('X', 'x@example.invalid', 'messaggio test', true);
  insert into public.studio_projects(title) values ('TEST');

  -- Cliente B
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', b::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.quotes where customer_id = a;            r := r || 'B vede: preventivi A=' || n;
  select count(*) into n from public.orders where customer_id = a;            r := r || ' ordini A=' || n;
  select count(*) into n from public.revisions where order_id = oa;           r := r || ' revisioni A=' || n;
  select count(*) into n from public.profiles where id = a;                   r := r || ' profilo A=' || n;
  select count(*) into n from public.project_references where customer_id=a;  r := r || ' foto-record A=' || n;
  select count(*) into n from storage.objects where bucket_id='strumstrip-references' and name like a||'/%'; r := r || ' file foto A=' || n;
  select count(*) into n from public.shop_orders where customer_id = a;       r := r || ' shop A=' || n;
  select count(*) into n from public.library_access where customer_id = a;   r := r || ' biblioteca A=' || n;
  select count(*) into n from storage.objects where bucket_id='library';      r := r || ' file albi=' || n;
  select count(*) into n from public.notifications where user_id = a;        r := r || ' notifiche A=' || n;
  select count(*) into n from public.contact_messages;                        r := r || ' messaggi=' || n;
  select count(*) into n from public.studio_projects;                         r := r || ' progetti=' || n;
  select count(*) into n from public.payments;                                r := r || ' pagamenti=' || n;
  begin insert into public.quotes(customer_id, title, package, pages, price, status, project_brief) values (a, 'hack', 'STORY', 10, 1, 'pending', '{}'); r := r || E'\nB scrive: preventivo per A=PERMESSO!'; exception when others then r := r || E'\nB scrive: preventivo per A=bloccato'; end;
  update public.orders set status='delivered' where id = oa; get diagnostics n = row_count; r := r || ' ordine A modificati=' || n;
  update public.profiles set full_name='hack' where id = a; get diagnostics n = row_count; r := r || ' profilo A modificati=' || n;
  begin insert into public.library_access(customer_id, issue) values (b, 7); r := r || ' auto-regalo albo=PERMESSO!'; exception when others then r := r || ' auto-regalo albo=bloccato'; end;
  begin insert into public.shop_orders(customer_id, items, total, status) values (b, '[{"issue":6,"edition":"digital","qty":1}]', 0, 'paid'); r := r || ' ordine gia pagato=PERMESSO!'; exception when others then r := r || ' ordine gia pagato=bloccato'; end;
  begin insert into public.notifications(user_id, title) values (a, 'spam'); r := r || ' notifica ad A=PERMESSO!'; exception when others then r := r || ' notifica ad A=bloccato'; end;
  update public.site_settings set value='{}' where key='pricing'; get diagnostics n = row_count; r := r || ' prezzi modificati=' || n;
  begin insert into public.originals(issue, title) values (999, 'hack'); r := r || ' nuovo Original=PERMESSO!'; exception when others then r := r || ' nuovo Original=bloccato'; end;
  begin insert into storage.objects(bucket_id, name) values ('strumstrip-references', a||'/x/hack.jpg'); r := r || ' upload in cartella A=PERMESSO!'; exception when others then r := r || ' upload in cartella A=bloccato'; end;
  begin insert into public.studio_projects(title) values ('hack'); r := r || ' progetto studio=PERMESSO!'; exception when others then r := r || ' progetto studio=bloccato'; end;
  select public.strumstrip_is_admin() into ok; r := r || ' admin=' || ok;
  begin perform public.strumstrip_admin_stats(); r := r || ' statistiche=PERMESSO!'; exception when others then r := r || ' statistiche=bloccato'; end;
  execute 'reset role';

  -- Cliente A
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.quotes where customer_id = a;   r := r || E'\nA vede i propri: preventivi=' || n;
  select count(*) into n from public.orders where customer_id = a;   r := r || ' ordini=' || n;
  select count(*) into n from public.revisions;                      r := r || ' revisioni=' || n;
  select count(*) into n from public.project_references;             r := r || ' foto-record=' || n;
  select count(*) into n from storage.objects where bucket_id='strumstrip-references'; r := r || ' file foto=' || n;
  select count(*) into n from public.shop_orders;                    r := r || ' shop=' || n;
  select count(*) into n from public.library_access;                 r := r || ' biblioteca=' || n;
  select count(*) into n from storage.objects where bucket_id='library'; r := r || ' file albi=' || n || '(atteso 1)';
  select count(*) into n from public.notifications;                  r := r || ' notifiche=' || n;
  update public.notifications set read=true where user_id=a; get diagnostics n = row_count; r := r || ' segna letta=' || n;
  update public.profiles set full_name='Test A2' where id = a; get diagnostics n = row_count; r := r || ' aggiorna profilo=' || n;
  begin insert into public.shop_orders(customer_id, items, total) values (a, '[{"issue":6,"edition":"digital","qty":1}]', 0); r := r || ' ordine shop=ok'; exception when others then r := r || ' ordine shop=BLOCCATO! ' || sqlerrm; end;
  select count(*) into n from public.originals; r := r || ' originals=' || n;
  execute 'reset role';

  -- Visitatore anonimo
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
  select count(*) into n from public.site_settings;     r := r || E'\nANON: impostazioni=' || n;
  select count(*) into n from public.originals;         r := r || ' originals=' || n;
  select count(*) into n from public.styles;            r := r || ' stili=' || n;
  begin select count(*) into n from public.quotes; r := r || ' preventivi=' || n; exception when others then r := r || ' preventivi=negato'; end;
  begin select count(*) into n from public.profiles; r := r || ' profili=' || n; exception when others then r := r || ' profili=negato'; end;
  begin select count(*) into n from public.contact_messages; r := r || ' messaggi=' || n; exception when others then r := r || ' messaggi=negato'; end;
  begin select count(*) into n from public.shop_orders; r := r || ' shop=' || n; exception when others then r := r || ' shop=negato'; end;
  begin insert into public.contact_messages(name, email, message, consent) values ('Anon', 'a@example.invalid', 'ciao ciao', true); r := r || ' invia contatto=ok'; exception when others then r := r || ' invia contatto=BLOCCATO! ' || sqlerrm; end;
  begin insert into public.contact_messages(name, email, message, consent, handled) values ('Anon', 'a@example.invalid', 'ciao ciao', true, true); r := r || ' contatto gia gestito=PERMESSO!'; exception when others then r := r || ' contatto gia gestito=bloccato'; end;
  begin insert into public.quotes(customer_id, title, package, pages, price, status, project_brief) values (a, 'hack', 'STORY', 10, 1, 'pending', '{}'); r := r || ' preventivo=PERMESSO!'; exception when others then r := r || ' preventivo=bloccato'; end;
  execute 'reset role';

  raise exception E'RISULTATI (transazione annullata)\n%', r;
end $$;
