create extension if not exists pgcrypto;

create table if not exists public.developer_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  application_key text not null unique,
  display_name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.developer_activity_logs (
  id uuid primary key default gen_random_uuid(),
  developer_id uuid not null references public.developer_profiles(id) on delete restrict,
  event_type text not null,
  application_key text references public.applications(application_key) on update cascade,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists developer_activity_logs_developer_created_idx on public.developer_activity_logs(developer_id, created_at desc);
create index if not exists developer_activity_logs_application_created_idx on public.developer_activity_logs(application_key, created_at desc);

insert into public.applications(application_key, display_name, description)
values
  ('yenkasa-builders-stock', 'YenkasaBuildersStock', 'Building materials inventory and branch operations'),
  ('yenkasa-business-suite', 'YenkasaBusinessSuite', 'Industry-specific business and manufacturing operations')
on conflict (application_key) do update set display_name = excluded.display_name, description = excluded.description, updated_at = now();

alter table public.developer_profiles enable row level security;
alter table public.applications enable row level security;
alter table public.developer_activity_logs enable row level security;

drop policy if exists developer_profiles_self_read on public.developer_profiles;
create policy developer_profiles_self_read on public.developer_profiles for select to authenticated using (id = auth.uid());

drop policy if exists applications_authorized_read on public.applications;
create policy applications_authorized_read on public.applications for select to authenticated using (exists (select 1 from public.developer_profiles p where p.id = auth.uid() and p.is_active));

drop policy if exists activity_logs_authorized_read on public.developer_activity_logs;
create policy activity_logs_authorized_read on public.developer_activity_logs for select to authenticated using (exists (select 1 from public.developer_profiles p where p.id = auth.uid() and p.is_active));

drop policy if exists activity_logs_self_insert on public.developer_activity_logs;
create policy activity_logs_self_insert on public.developer_activity_logs for insert to authenticated with check (developer_id = auth.uid() and exists (select 1 from public.developer_profiles p where p.id = auth.uid() and p.is_active));
