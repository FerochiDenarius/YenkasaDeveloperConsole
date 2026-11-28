alter table public.registered_companies alter column application_id drop not null;
alter table public.registered_companies add column if not exists industry text;
alter table public.registered_companies add column if not exists country text;
alter table public.registered_companies add column if not exists contact_email text;

create table if not exists public.company_applications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.registered_companies(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete restrict,
  source_company_id text not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','ARCHIVED')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(application_id, source_company_id)
);

create table if not exists public.enrollment_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  application_id uuid not null references public.applications(id) on delete cascade,
  expires_at timestamptz not null,
  max_uses integer not null default 1 check (max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0),
  revoked_at timestamptz,
  created_by uuid references public.developer_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.registration_credentials (
  id uuid primary key default gen_random_uuid(),
  installation_id uuid not null references public.registered_installations(id) on delete cascade,
  credential_hash text not null unique,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create table if not exists public.installation_heartbeats (
  installation_id uuid primary key references public.registered_installations(id) on delete cascade,
  last_seen_at timestamptz not null,
  application_version text,
  platform text,
  health_status text,
  updated_at timestamptz not null default now()
);

create table if not exists public.registration_events (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique,
  event_type text not null,
  application_id uuid references public.applications(id) on delete set null,
  company_id uuid references public.registered_companies(id) on delete set null,
  branch_id uuid references public.registered_branches(id) on delete set null,
  installation_id uuid references public.registered_installations(id) on delete set null,
  source_company_id text,
  source_branch_id text,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);

create table if not exists public.telemetry_events (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique,
  event_type text not null,
  application_id uuid references public.applications(id) on delete set null,
  company_id uuid references public.registered_companies(id) on delete set null,
  branch_id uuid references public.registered_branches(id) on delete set null,
  installation_id uuid references public.registered_installations(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);

create index if not exists company_applications_company_idx on public.company_applications(company_id);
create index if not exists company_applications_application_idx on public.company_applications(application_id);
create index if not exists registration_credentials_installation_idx on public.registration_credentials(installation_id);
create index if not exists registration_events_company_received_idx on public.registration_events(company_id, received_at desc);
create index if not exists telemetry_events_installation_received_idx on public.telemetry_events(installation_id, received_at desc);

alter table public.company_applications enable row level security;
alter table public.enrollment_tokens enable row level security;
alter table public.registration_credentials enable row level security;
alter table public.installation_heartbeats enable row level security;
alter table public.registration_events enable row level security;
alter table public.telemetry_events enable row level security;

create policy company_applications_developer_read on public.company_applications for select to authenticated using (public.is_active_developer());
create policy installation_heartbeats_developer_read on public.installation_heartbeats for select to authenticated using (public.is_active_developer());
create policy registration_events_developer_read on public.registration_events for select to authenticated using (public.is_active_developer());
create policy telemetry_events_developer_read on public.telemetry_events for select to authenticated using (public.is_active_developer());

create or replace function public.developer_companies_page(p_search text default null, p_application_key text default null, p_status text default null, p_limit integer default 25, p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = public
as $$
  with selected_apps as (select id from applications where p_application_key is null or application_key = p_application_key),
  rows as (
    select c.id, c.company_name, c.company_key, c.created_at, c.updated_at,
      count(distinct b.id)::int as branches,
      count(distinct i.id)::int as installations,
      count(distinct r.id)::int as feedback,
      max(coalesce(h.last_seen_at, i.last_seen_at)) as last_seen_at,
      case when count(distinct i.id) = 0 then 'UNKNOWN' when max(coalesce(h.last_seen_at, i.last_seen_at)) >= now() - interval '24 hours' then 'RECENTLY_SEEN' when max(coalesce(h.last_seen_at, i.last_seen_at)) is null then 'UNKNOWN' else 'LAST_SEEN' end as connectivity_status,
      coalesce(jsonb_agg(distinct jsonb_build_object('applicationKey', a.application_key, 'displayName', a.display_name)) filter (where a.id is not null), '[]'::jsonb) as applications
    from registered_companies c
    left join company_applications ca on ca.company_id = c.id
    left join applications a on a.id = ca.application_id
    left join registered_branches b on b.company_id = c.id
    left join registered_installations i on i.company_id = c.id
    left join installation_heartbeats h on h.installation_id = i.id
    left join feedback_reports r on r.company_id = c.id
    where public.is_active_developer() and (p_search is null or c.company_name ilike '%' || p_search || '%' or c.company_key ilike '%' || p_search || '%') and (p_application_key is null or ca.application_id in (select id from selected_apps))
    group by c.id, c.company_name, c.company_key, c.created_at, c.updated_at
    having p_status is null or p_status = '' or case when count(distinct i.id) = 0 then 'UNKNOWN' when max(coalesce(h.last_seen_at, i.last_seen_at)) >= now() - interval '24 hours' then 'RECENTLY_SEEN' when max(coalesce(h.last_seen_at, i.last_seen_at)) is null then 'UNKNOWN' else 'LAST_SEEN' end = p_status
  ), counted as (select *, count(*) over()::int as total_count from rows), page as (select * from counted order by created_at desc limit p_limit offset p_offset)
  select jsonb_build_object('total', coalesce((select max(total_count) from counted),0), 'stats', jsonb_build_object('totalCompanies', (select count(*) from rows), 'activeCompanies', (select count(*) from rows where connectivity_status = 'RECENTLY_SEEN'), 'branches', coalesce((select sum(branches) from rows),0), 'installations', coalesce((select sum(installations) from rows),0)), 'rows', coalesce((select jsonb_agg(to_jsonb(page) - 'total_count' order by page.created_at desc) from page), '[]'::jsonb));
$$;

grant execute on function public.developer_companies_page(text, text, text, integer, integer) to authenticated;
