-- Sports in Paradise: Supabase setup for the admin panel.
-- Run once in the Supabase SQL editor, then fill in src/app/core/backend/supabase.ts.
-- Admin users are created in Authentication → Users; every signed-in user is an admin.

-- ---------------------------------------------------------------- content ---
-- One row, id 'live': the admin panel's saved changes (only what differs from
-- the defaults in the code).
create table if not exists public.site_content (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.site_content enable row level security;

create policy "Anyone can read the site content"
  on public.site_content for select using (true);

create policy "Admins can write the site content"
  on public.site_content for all to authenticated using (true) with check (true);

-- -------------------------------------------------------------- analytics ---
-- One row per event. No personal data: a random per-tab visit id, the page,
-- where the visit came from, the kind of device, the time zone, and for the
-- heatmap where on the page a click landed (as a share of that section).
create table if not exists public.analytics_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  type text not null check (type in ('page_view', 'enquire_click', 'whatsapp_click', 'email_click', 'enquiry_submit', 'scroll_depth', 'page_time', 'click')),
  session text not null check (char_length(session) <= 40),
  path text not null check (char_length(path) <= 200),
  source text check (char_length(source) <= 80),
  device text check (device in ('mobile', 'tablet', 'desktop')),
  -- the visitor's time zone, a rough location without an IP address
  tz text check (char_length(tz) <= 60),
  data jsonb
);

create index if not exists analytics_events_at on public.analytics_events (at);

alter table public.analytics_events enable row level security;

create policy "Visitors can record events"
  on public.analytics_events for insert to anon, authenticated with check (true);

create policy "Admins can read events"
  on public.analytics_events for select to authenticated using (true);

-- ----------------------------------------------------------------- photos ---
-- A public bucket for photos uploaded in the admin panel.
insert into storage.buckets (id, name, public)
values ('site-photos', 'site-photos', true)
on conflict (id) do nothing;

create policy "Admins can upload photos"
  on storage.objects for insert to authenticated with check (bucket_id = 'site-photos');
