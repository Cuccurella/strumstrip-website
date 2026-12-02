-- =====================================================================
-- Strumstrip Platform 21 — migrazione additiva
-- Esegui in Supabase → SQL Editor (progetto tgihxngsxcxnqlkhtvri).
-- Applicata al progetto il 2026-12-01 tramite connettore Supabase (migrazioni platform_v21,
-- seed_catalog_v21, v21_revoke_trigger_functions). Questo file è identico a quanto applicato.
-- NON modifica le tabelle esistenti (profiles, quotes, orders, comics,
-- characters, panels, revisions, deliveries, payments): aggiunge solo
-- nuove tabelle, policy RLS, bucket di storage e funzioni di supporto.
-- Idempotente: può essere rieseguita.
-- Prerequisito: esiste public.strumstrip_is_admin() → boolean (già usata dal sito).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- helper: updated_at ----------
create or replace function public.ss_touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;

-- =====================================================================
-- 1. Impostazioni e contenuti del sito (prezzi, testi home, FAQ…)
-- =====================================================================
create table if not exists public.site_settings (
  key text primary key check (key ~ '^[a-z0-9_.-]{2,64}$'),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
drop trigger if exists site_settings_touch on public.site_settings;
create trigger site_settings_touch before update on public.site_settings for each row execute function public.ss_touch();
alter table public.site_settings enable row level security;
drop policy if exists "site_settings public read" on public.site_settings;
create policy "site_settings public read" on public.site_settings for select using (true);
drop policy if exists "site_settings admin write" on public.site_settings;
create policy "site_settings admin write" on public.site_settings for all
  using (public.strumstrip_is_admin()) with check (public.strumstrip_is_admin());

insert into public.site_settings(key, value) values
('pricing', '{
  "currency":"EUR",
  "base":{"code":"STORY","pages":10,"price":50},
  "packages":[
    {"code":"SNAP","pages":1,"price":9.9,"label_it":"Una vignetta","label_en":"Single panel"},
    {"code":"MINI","pages":4,"price":19.9,"label_it":"Mini storia","label_en":"Mini story"},
    {"code":"STORY","pages":10,"price":50,"label_it":"Il fumetto Strumstrip","label_en":"The Strumstrip comic","featured":true},
    {"code":"CINEMA","pages":20,"price":89.9,"label_it":"Edizione cinema","label_en":"Cinema edition"},
    {"code":"LEGACY","pages":30,"price":129.9,"label_it":"Graphic novel","label_en":"Graphic novel"}
  ],
  "extras":[
    {"id":"pages","label_it":"Pagina aggiuntiva","label_en":"Extra page","price":5,"unit":true,"max":30},
    {"id":"people","label_it":"Personaggio aggiuntivo","label_en":"Extra character","price":3,"unit":true,"max":30},
    {"id":"cover","label_it":"Copertina premium","label_en":"Premium cover","price":5,"unit":false},
    {"id":"poster","label_it":"Poster personalizzato","label_en":"Custom poster","price":9.9,"unit":false},
    {"id":"revision","label_it":"Revisione aggiuntiva","label_en":"Extra revision","price":5,"unit":true,"max":10},
    {"id":"trailer","label_it":"Trailer animato","label_en":"Animated trailer","price":19.9,"unit":false,"from":true},
    {"id":"rush","label_it":"Consegna prioritaria (+30%)","label_en":"Priority delivery (+30%)","percent":30,"unit":false}
  ],
  "print_on_quote":true,
  "notes_it":"Prezzo di riferimento: 50 € per un fumetto di 10 pagine. Stampa e spedizione su preventivo.",
  "notes_en":"Reference price: €50 for a 10-page comic. Printing and shipping quoted separately."
}'::jsonb),
('payments', '{"enabled":false,"provider":null,"notice_it":"Pagamento online non ancora attivo: lo studio conferma il preventivo e invia le istruzioni.","notice_en":"Online payment not active yet: the studio confirms the quote and sends instructions."}'::jsonb)
on conflict (key) do nothing;

-- =====================================================================
-- 2. Stili grafici (catalogo pubblico, gestibile da admin)
-- =====================================================================
create table if not exists public.styles (
  id text primary key check (id ~ '^[a-z0-9-]{2,48}$'),
  name text not null,
  name_en text,
  description text,
  description_en text,
  image_url text,
  sort int not null default 100,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
drop trigger if exists styles_touch on public.styles;
create trigger styles_touch before update on public.styles for each row execute function public.ss_touch();
alter table public.styles enable row level security;
drop policy if exists "styles public read" on public.styles;
create policy "styles public read" on public.styles for select using (active or public.strumstrip_is_admin());
drop policy if exists "styles admin write" on public.styles;
create policy "styles admin write" on public.styles for all using (public.strumstrip_is_admin()) with check (public.strumstrip_is_admin());

-- =====================================================================
-- 3. Strumstrip Originals (catalogo editoriale)
-- =====================================================================
create table if not exists public.originals (
  issue int primary key check (issue between 1 and 999),
  title text not null,
  title_en text,
  synopsis text,
  synopsis_en text,
  logline text,
  genre text,
  style text,
  universe text,
  characters jsonb not null default '[]'::jsonb,
  tags text[] not null default '{}',
  cover_url text,
  graphic jsonb not null default '{}'::jsonb,       -- palette e forma per la Graphic Collection
  editions jsonb not null default '[]'::jsonb,       -- [{id,label,price_cents,collection}]
  preview_pages text[] not null default '{}',       -- URL pagine anteprima pubblica
  library_pages text[] not null default '{}',       -- percorsi in storage privato (albo completo)
  status text not null default 'in_sviluppo' check (status in ('in_sviluppo','anteprima','disponibile','archiviato')),
  published boolean not null default true,
  sort int not null default 100,
  updated_at timestamptz not null default now()
);
drop trigger if exists originals_touch on public.originals;
create trigger originals_touch before update on public.originals for each row execute function public.ss_touch();
alter table public.originals enable row level security;
drop policy if exists "originals public read" on public.originals;
create policy "originals public read" on public.originals for select using (published or public.strumstrip_is_admin());
drop policy if exists "originals admin write" on public.originals;
create policy "originals admin write" on public.originals for all using (public.strumstrip_is_admin()) with check (public.strumstrip_is_admin());

-- =====================================================================
-- 4. Messaggi dal modulo contatti
-- =====================================================================
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  subject text check (char_length(subject) <= 200),
  message text not null check (char_length(message) between 5 and 5000),
  consent boolean not null check (consent),
  handled boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.contact_messages enable row level security;
drop policy if exists "contact anyone insert" on public.contact_messages;
create policy "contact anyone insert" on public.contact_messages for insert with check (handled = false);
drop policy if exists "contact admin read" on public.contact_messages;
create policy "contact admin read" on public.contact_messages for select using (public.strumstrip_is_admin());
drop policy if exists "contact admin update" on public.contact_messages;
create policy "contact admin update" on public.contact_messages for update using (public.strumstrip_is_admin());
drop policy if exists "contact admin delete" on public.contact_messages;
create policy "contact admin delete" on public.contact_messages for delete using (public.strumstrip_is_admin());

-- =====================================================================
-- 5. Shop: ordini prodotti (pagamento predisposto, non attivo)
-- =====================================================================
create table if not exists public.shop_orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 50),
  total numeric(10,2) not null check (total >= 0),
  status text not null default 'awaiting_payment' check (status in ('awaiting_payment','paid','fulfilled','cancelled')),
  payment_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists shop_orders_touch on public.shop_orders;
create trigger shop_orders_touch before update on public.shop_orders for each row execute function public.ss_touch();
-- Prezzi ricalcolati lato server dal catalogo: il totale inviato dal browser non è mai affidabile
create or replace function public.ss_shop_price() returns trigger language plpgsql security definer set search_path = public as $$
declare it jsonb; ed jsonb; tot numeric := 0; fixed jsonb := '[]'::jsonb; q int;
begin
  for it in select * from jsonb_array_elements(new.items) loop
    q := greatest(1, least(20, coalesce((it->>'qty')::int, 1)));
    select e into ed from public.originals o, jsonb_array_elements(o.editions) e
      where o.issue = (it->>'issue')::int and o.published and e->>'id' = it->>'edition' limit 1;
    if ed is null then raise exception 'Edizione non valida: % / %', it->>'issue', it->>'edition'; end if;
    fixed := fixed || jsonb_build_object('issue', (it->>'issue')::int, 'title', (select title from public.originals where issue = (it->>'issue')::int),
      'edition', ed->>'id', 'edition_label', ed->>'label', 'collection', ed->>'collection', 'qty', q, 'unit_price', round((ed->>'price_cents')::numeric / 100, 2));
    tot := tot + q * (ed->>'price_cents')::numeric / 100;
  end loop;
  new.items := fixed; new.total := round(tot, 2);
  return new;
end $$;
drop trigger if exists shop_orders_price on public.shop_orders;
create trigger shop_orders_price before insert on public.shop_orders for each row execute function public.ss_shop_price();
alter table public.shop_orders enable row level security;
drop policy if exists "shop own read" on public.shop_orders;
create policy "shop own read" on public.shop_orders for select using (customer_id = auth.uid() or public.strumstrip_is_admin());
drop policy if exists "shop own insert" on public.shop_orders;
create policy "shop own insert" on public.shop_orders for insert with check (customer_id = auth.uid() and status = 'awaiting_payment' and payment_ref is null);
drop policy if exists "shop admin update" on public.shop_orders;
create policy "shop admin update" on public.shop_orders for update using (public.strumstrip_is_admin());

-- =====================================================================
-- 6. Digital Library: accessi ai titoli
-- =====================================================================
create table if not exists public.library_access (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  issue int not null references public.originals(issue) on delete cascade,
  source text not null default 'manual' check (source in ('manual','purchase','gift','promo')),
  granted_at timestamptz not null default now(),
  unique (customer_id, issue)
);
alter table public.library_access enable row level security;
drop policy if exists "library own read" on public.library_access;
create policy "library own read" on public.library_access for select using (customer_id = auth.uid() or public.strumstrip_is_admin());
drop policy if exists "library admin write" on public.library_access;
create policy "library admin write" on public.library_access for all using (public.strumstrip_is_admin()) with check (public.strumstrip_is_admin());

-- =====================================================================
-- 7. Notifiche
-- =====================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,  -- null = notifica per lo staff
  title text not null check (char_length(title) <= 200),
  body text check (char_length(body) <= 2000),
  link text check (link is null or link ~ '^[a-z0-9_./?=&#-]+$'),
  read boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
drop policy if exists "notif own read" on public.notifications;
create policy "notif own read" on public.notifications for select using (user_id = auth.uid() or public.strumstrip_is_admin());
drop policy if exists "notif own mark" on public.notifications;
create policy "notif own mark" on public.notifications for update using (user_id = auth.uid() or public.strumstrip_is_admin());
drop policy if exists "notif admin insert" on public.notifications;
create policy "notif admin insert" on public.notifications for insert with check (public.strumstrip_is_admin());
drop policy if exists "notif admin delete" on public.notifications;
create policy "notif admin delete" on public.notifications for delete using (public.strumstrip_is_admin());

-- =====================================================================
-- 8. Studio Folio: progetti, versioni (backup), asset
-- =====================================================================
create table if not exists public.studio_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid default auth.uid() references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  kind text not null default 'custom' check (kind in ('custom','original','internal')),
  order_id uuid,          -- collegamento facoltativo a public.orders.id
  issue int,              -- collegamento facoltativo a public.originals.issue
  status text not null default 'concept',
  data jsonb not null default '{}'::jsonb,
  version int not null default 1,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists studio_projects_updated on public.studio_projects(updated_at desc);
alter table public.studio_projects enable row level security;
drop policy if exists "studio admin all" on public.studio_projects;
create policy "studio admin all" on public.studio_projects for all using (public.strumstrip_is_admin()) with check (public.strumstrip_is_admin());

create table if not exists public.studio_project_versions (
  id bigserial primary key,
  project_id uuid not null references public.studio_projects(id) on delete cascade,
  version int not null,
  data jsonb not null,
  saved_at timestamptz not null default now(),
  saved_by uuid default auth.uid()
);
create index if not exists spv_project on public.studio_project_versions(project_id, version desc);
alter table public.studio_project_versions enable row level security;
drop policy if exists "spv admin" on public.studio_project_versions;
create policy "spv admin" on public.studio_project_versions for all using (public.strumstrip_is_admin()) with check (public.strumstrip_is_admin());

-- Versionamento automatico: ogni salvataggio conserva la versione precedente (max 40 per progetto)
create or replace function public.ss_version_project() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.data is distinct from old.data then
    insert into public.studio_project_versions(project_id, version, data) values (old.id, old.version, old.data);
    new.version := old.version + 1;
    delete from public.studio_project_versions
      where project_id = old.id and id not in (
        select id from public.studio_project_versions where project_id = old.id order by version desc limit 40);
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists studio_projects_version on public.studio_projects;
create trigger studio_projects_version before update on public.studio_projects for each row execute function public.ss_version_project();

create table if not exists public.studio_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.studio_projects(id) on delete set null,
  name text not null,
  category text not null default 'reference',
  tags text[] not null default '{}',
  storage_path text,     -- in bucket studio-assets
  public_url text,       -- per asset statici del sito
  width int, height int,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.studio_assets enable row level security;
drop policy if exists "assets admin" on public.studio_assets;
create policy "assets admin" on public.studio_assets for all using (public.strumstrip_is_admin()) with check (public.strumstrip_is_admin());

-- Pagine del Creative Studio (documenti canvas)
create table if not exists public.studio_pages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.studio_projects(id) on delete cascade,
  title text not null default 'Tavola',
  page_number int,
  format text not null default 'A4',
  canvas jsonb not null default '{}'::jsonb,
  thumbnail text,        -- data URL ridotto (≤ 200 KB)
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
drop trigger if exists studio_pages_touch on public.studio_pages;
create trigger studio_pages_touch before update on public.studio_pages for each row execute function public.ss_touch();
alter table public.studio_pages enable row level security;
drop policy if exists "pages admin" on public.studio_pages;
create policy "pages admin" on public.studio_pages for all using (public.strumstrip_is_admin()) with check (public.strumstrip_is_admin());

-- Registro utilizzo AI (costi e audit)
create table if not exists public.ai_requests (
  id bigserial primary key,
  user_id uuid,
  project_id uuid,
  task text,
  model text,
  input_tokens int,
  output_tokens int,
  created_at timestamptz not null default now()
);
alter table public.ai_requests enable row level security;
drop policy if exists "ai admin read" on public.ai_requests;
create policy "ai admin read" on public.ai_requests for select using (public.strumstrip_is_admin());
drop policy if exists "ai admin insert" on public.ai_requests;
create policy "ai admin insert" on public.ai_requests for insert with check (public.strumstrip_is_admin());

-- =====================================================================
-- 9. Storage
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('public-media',     'public-media',     true,  10485760, array['image/jpeg','image/png','image/webp','image/svg+xml']),
  ('studio-assets',    'studio-assets',    false, 26214400, array['image/jpeg','image/png','image/webp','image/svg+xml','application/pdf','application/json']),
  ('library',          'library',          false, 15728640, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

-- library: pagine complete degli albi, cartella = numero d'uscita (es. library/6/page-001.webp).
-- Lettura consentita solo a chi ha un accesso in library_access per quell'uscita; scrittura solo admin.
drop policy if exists "library entitled read" on storage.objects;
create policy "library entitled read" on storage.objects for select to authenticated
  using (bucket_id = 'library' and (public.strumstrip_is_admin() or exists (
    select 1 from public.library_access la
    where la.customer_id = auth.uid() and la.issue::text = (storage.foldername(name))[1])));
drop policy if exists "library admin write" on storage.objects;
create policy "library admin write" on storage.objects for insert to authenticated with check (bucket_id = 'library' and public.strumstrip_is_admin());
drop policy if exists "library admin update" on storage.objects;
create policy "library admin update" on storage.objects for update to authenticated using (bucket_id = 'library' and public.strumstrip_is_admin());
drop policy if exists "library admin delete" on storage.objects;
create policy "library admin delete" on storage.objects for delete to authenticated using (bucket_id = 'library' and public.strumstrip_is_admin());

-- public-media: lettura pubblica, scrittura solo admin
drop policy if exists "public-media read" on storage.objects;
create policy "public-media read" on storage.objects for select using (bucket_id = 'public-media');
drop policy if exists "public-media admin write" on storage.objects;
create policy "public-media admin write" on storage.objects for insert with check (bucket_id = 'public-media' and public.strumstrip_is_admin());
drop policy if exists "public-media admin update" on storage.objects;
create policy "public-media admin update" on storage.objects for update using (bucket_id = 'public-media' and public.strumstrip_is_admin());
drop policy if exists "public-media admin delete" on storage.objects;
create policy "public-media admin delete" on storage.objects for delete using (bucket_id = 'public-media' and public.strumstrip_is_admin());

-- Foto di riferimento dei clienti: si usa il sistema già esistente nel progetto
-- (bucket strumstrip-references + tabella project_references, policy v21_reference_*), non duplicato qui.

-- studio-assets: solo staff
drop policy if exists "studio-assets admin" on storage.objects;
create policy "studio-assets admin" on storage.objects for all to authenticated
  using (bucket_id = 'studio-assets' and public.strumstrip_is_admin())
  with check (bucket_id = 'studio-assets' and public.strumstrip_is_admin());

-- =====================================================================
-- 9b. Profili: il cliente può creare e aggiornare solo il proprio profilo (nome)
-- =====================================================================
drop policy if exists "v21_own_profile_insert" on public.profiles;
create policy "v21_own_profile_insert" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
drop policy if exists "v21_own_profile_update" on public.profiles;
create policy "v21_own_profile_update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- =====================================================================
-- 10. Statistiche admin (una sola chiamata)
-- =====================================================================
create or replace function public.strumstrip_admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.strumstrip_is_admin() then raise exception 'forbidden'; end if;
  select jsonb_build_object(
    'quotes_pending', (select count(*) from quotes where status = 'pending'),
    'quotes_total',   (select count(*) from quotes),
    'orders_open',    (select count(*) from orders where status <> 'delivered'),
    'orders_total',   (select count(*) from orders),
    'orders_value',   (select coalesce(sum(price),0) from orders),
    'customers',      (select count(*) from profiles),
    'messages_new',   (select count(*) from contact_messages where not handled),
    'shop_awaiting',  (select count(*) from shop_orders where status = 'awaiting_payment'),
    'projects',       (select count(*) from studio_projects where not archived)
  ) into r;
  return r;
end $$;
revoke execute on function public.strumstrip_admin_stats() from public, anon;
grant execute on function public.strumstrip_admin_stats() to authenticated;

-- Le funzioni dei trigger non devono essere richiamabili via API
revoke execute on function public.ss_shop_price() from public, anon, authenticated;
revoke execute on function public.ss_version_project() from public, anon, authenticated;
revoke execute on function public.ss_touch() from public, anon, authenticated;

-- =====================================================================
-- 11. Verifica RLS delle tabelle esistenti (sola lettura: esegui e controlla
--     che rowsecurity = true per tutte le tabelle elencate)
-- =====================================================================
-- select tablename, rowsecurity from pg_tables where schemaname = 'public'
--   and tablename in ('profiles','quotes','orders','comics','characters','panels','revisions','deliveries','payments')
--   order by 1;
-- select tablename, policyname, cmd, qual from pg_policies where schemaname = 'public' order by 1, 2;
