-- Strumstrip v21 — applicata il 2026-12-01 (migrazioni v21_table_grants e v21_public_read_policies).
-- Emerse dalla prova di isolamento (supabase/tests/rls_isolation.sql):
-- 1) questo progetto NON concede privilegi di default sulle nuove tabelle: servono GRANT espliciti;
-- 2) i visitatori anonimi non possono eseguire strumstrip_is_admin(): le policy di lettura pubblica non devono chiamarla.

revoke all on public.site_settings, public.styles, public.originals, public.contact_messages, public.shop_orders, public.library_access,
  public.notifications, public.studio_projects, public.studio_project_versions, public.studio_assets, public.studio_pages, public.ai_requests
  from anon, authenticated;

grant select on public.site_settings, public.styles, public.originals to anon, authenticated;
grant insert, update, delete on public.site_settings, public.styles, public.originals to authenticated;
grant insert (name, email, subject, message, consent) on public.contact_messages to anon, authenticated;
grant select, update, delete on public.contact_messages to authenticated;
grant select, insert, update on public.shop_orders to authenticated;
grant select, insert, delete on public.library_access to authenticated;
grant select, insert, update, delete on public.notifications to authenticated;
grant select, insert, update, delete on public.studio_projects, public.studio_assets, public.studio_pages to authenticated;
grant select on public.studio_project_versions to authenticated;
grant select, insert on public.ai_requests to authenticated;
grant usage on sequence public.ai_requests_id_seq to authenticated;
revoke truncate, trigger, references on public.project_references from anon, authenticated;

drop policy if exists "originals public read" on public.originals;
create policy "originals public read" on public.originals for select to anon, authenticated using (published);
drop policy if exists "originals admin read" on public.originals;
create policy "originals admin read" on public.originals for select to authenticated using (public.strumstrip_is_admin());
drop policy if exists "originals admin write" on public.originals;
create policy "originals admin write" on public.originals for all to authenticated using (public.strumstrip_is_admin()) with check (public.strumstrip_is_admin());

drop policy if exists "styles public read" on public.styles;
create policy "styles public read" on public.styles for select to anon, authenticated using (active);
drop policy if exists "styles admin read" on public.styles;
create policy "styles admin read" on public.styles for select to authenticated using (public.strumstrip_is_admin());
drop policy if exists "styles admin write" on public.styles;
create policy "styles admin write" on public.styles for all to authenticated using (public.strumstrip_is_admin()) with check (public.strumstrip_is_admin());

drop policy if exists "site_settings admin write" on public.site_settings;
create policy "site_settings admin write" on public.site_settings for all to authenticated using (public.strumstrip_is_admin()) with check (public.strumstrip_is_admin());

drop policy if exists "contact anyone insert" on public.contact_messages;
create policy "contact anyone insert" on public.contact_messages for insert to anon, authenticated with check (handled = false);
drop policy if exists "contact admin read" on public.contact_messages;
create policy "contact admin read" on public.contact_messages for select to authenticated using (public.strumstrip_is_admin());
drop policy if exists "contact admin update" on public.contact_messages;
create policy "contact admin update" on public.contact_messages for update to authenticated using (public.strumstrip_is_admin());
drop policy if exists "contact admin delete" on public.contact_messages;
create policy "contact admin delete" on public.contact_messages for delete to authenticated using (public.strumstrip_is_admin());
