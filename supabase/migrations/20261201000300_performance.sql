-- Strumstrip v21 — applicata il 2026-12-01 (migrazione v21_performance) dopo il report prestazioni di Supabase.
-- Indici sulle chiavi esterne, policy v21 accorpate (una per ruolo/azione) con auth.uid()/is_admin() valutati
-- una volta per query, e notifiche: il cliente può solo segnarle come lette. Prova di isolamento ripetuta: invariata.
create index if not exists characters_comic_id_idx on public.characters(comic_id);
create index if not exists deliveries_order_id_idx on public.deliveries(order_id);
create index if not exists payments_order_id_idx on public.payments(order_id);
create index if not exists project_references_customer_id_idx on public.project_references(customer_id);
create index if not exists project_references_quote_id_idx on public.project_references(quote_id);
create index if not exists revisions_customer_id_idx on public.revisions(customer_id);
create index if not exists library_access_issue_idx on public.library_access(issue);
create index if not exists notifications_user_id_idx on public.notifications(user_id, created_at desc);
create index if not exists shop_orders_customer_id_idx on public.shop_orders(customer_id, created_at desc);
create index if not exists site_settings_updated_by_idx on public.site_settings(updated_by);
create index if not exists studio_assets_project_id_idx on public.studio_assets(project_id);
create index if not exists studio_pages_project_id_idx on public.studio_pages(project_id);
create index if not exists studio_projects_owner_id_idx on public.studio_projects(owner_id);

drop policy if exists "site_settings public read" on public.site_settings;
drop policy if exists "site_settings admin write" on public.site_settings;
drop policy if exists "site_settings read" on public.site_settings;
create policy "site_settings read" on public.site_settings for select to anon, authenticated using (true);
drop policy if exists "site_settings admin insert" on public.site_settings;
create policy "site_settings admin insert" on public.site_settings for insert to authenticated with check ((select public.strumstrip_is_admin()));
drop policy if exists "site_settings admin update" on public.site_settings;
create policy "site_settings admin update" on public.site_settings for update to authenticated using ((select public.strumstrip_is_admin())) with check ((select public.strumstrip_is_admin()));
drop policy if exists "site_settings admin delete" on public.site_settings;
create policy "site_settings admin delete" on public.site_settings for delete to authenticated using ((select public.strumstrip_is_admin()));

drop policy if exists "originals public read" on public.originals;
drop policy if exists "originals admin read" on public.originals;
drop policy if exists "originals admin write" on public.originals;
drop policy if exists "originals anon read" on public.originals;
create policy "originals anon read" on public.originals for select to anon using (published);
drop policy if exists "originals read" on public.originals;
create policy "originals read" on public.originals for select to authenticated using (published or (select public.strumstrip_is_admin()));
drop policy if exists "originals admin insert" on public.originals;
create policy "originals admin insert" on public.originals for insert to authenticated with check ((select public.strumstrip_is_admin()));
drop policy if exists "originals admin update" on public.originals;
create policy "originals admin update" on public.originals for update to authenticated using ((select public.strumstrip_is_admin())) with check ((select public.strumstrip_is_admin()));
drop policy if exists "originals admin delete" on public.originals;
create policy "originals admin delete" on public.originals for delete to authenticated using ((select public.strumstrip_is_admin()));

drop policy if exists "styles public read" on public.styles;
drop policy if exists "styles admin read" on public.styles;
drop policy if exists "styles admin write" on public.styles;
drop policy if exists "styles anon read" on public.styles;
create policy "styles anon read" on public.styles for select to anon using (active);
drop policy if exists "styles read" on public.styles;
create policy "styles read" on public.styles for select to authenticated using (active or (select public.strumstrip_is_admin()));
drop policy if exists "styles admin insert" on public.styles;
create policy "styles admin insert" on public.styles for insert to authenticated with check ((select public.strumstrip_is_admin()));
drop policy if exists "styles admin update" on public.styles;
create policy "styles admin update" on public.styles for update to authenticated using ((select public.strumstrip_is_admin())) with check ((select public.strumstrip_is_admin()));
drop policy if exists "styles admin delete" on public.styles;
create policy "styles admin delete" on public.styles for delete to authenticated using ((select public.strumstrip_is_admin()));

drop policy if exists "shop own read" on public.shop_orders;
drop policy if exists "shop read" on public.shop_orders;
create policy "shop read" on public.shop_orders for select to authenticated using (customer_id = (select auth.uid()) or (select public.strumstrip_is_admin()));
drop policy if exists "shop own insert" on public.shop_orders;
create policy "shop own insert" on public.shop_orders for insert to authenticated with check (customer_id = (select auth.uid()) and status = 'awaiting_payment' and payment_ref is null);
drop policy if exists "shop admin update" on public.shop_orders;
create policy "shop admin update" on public.shop_orders for update to authenticated using ((select public.strumstrip_is_admin())) with check ((select public.strumstrip_is_admin()));

drop policy if exists "library own read" on public.library_access;
drop policy if exists "library admin write" on public.library_access;
drop policy if exists "library read" on public.library_access;
create policy "library read" on public.library_access for select to authenticated using (customer_id = (select auth.uid()) or (select public.strumstrip_is_admin()));
drop policy if exists "library admin insert" on public.library_access;
create policy "library admin insert" on public.library_access for insert to authenticated with check ((select public.strumstrip_is_admin()));
drop policy if exists "library admin update" on public.library_access;
create policy "library admin update" on public.library_access for update to authenticated using ((select public.strumstrip_is_admin())) with check ((select public.strumstrip_is_admin()));
drop policy if exists "library admin delete" on public.library_access;
create policy "library admin delete" on public.library_access for delete to authenticated using ((select public.strumstrip_is_admin()));

drop policy if exists "notif own read" on public.notifications;
drop policy if exists "notif own mark" on public.notifications;
drop policy if exists "notif read" on public.notifications;
create policy "notif read" on public.notifications for select to authenticated using (user_id = (select auth.uid()) or (select public.strumstrip_is_admin()));
drop policy if exists "notif update" on public.notifications;
create policy "notif update" on public.notifications for update to authenticated using (user_id = (select auth.uid()) or (select public.strumstrip_is_admin())) with check (user_id = (select auth.uid()) or (select public.strumstrip_is_admin()));
drop policy if exists "notif admin insert" on public.notifications;
create policy "notif admin insert" on public.notifications for insert to authenticated with check ((select public.strumstrip_is_admin()));
drop policy if exists "notif admin delete" on public.notifications;
create policy "notif admin delete" on public.notifications for delete to authenticated using ((select public.strumstrip_is_admin()));
revoke update on public.notifications from authenticated;
grant update (read) on public.notifications to authenticated;
