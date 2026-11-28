create table if not exists public.registered_companies (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete restrict,
  company_key text not null,
  company_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(application_id, company_key)
);

create table if not exists public.registered_branches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.registered_companies(id) on delete cascade,
  branch_key text not null,
  branch_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(company_id, branch_key)
);

create table if not exists public.registered_installations (
  id uuid primary key default gen_random_uuid(),
  installation_key text not null unique,
  application_id uuid not null references public.applications(id) on delete restrict,
  company_id uuid references public.registered_companies(id) on delete set null,
  branch_id uuid references public.registered_branches(id) on delete set null,
  platform text not null check (platform in ('windows', 'macos', 'android', 'ios')),
  version text,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.application_versions (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  version text not null,
  is_latest boolean not null default false,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  unique(application_id, version)
);

create table if not exists public.feedback_reports (
  id uuid primary key default gen_random_uuid(),
  report_reference text not null unique,
  application_id uuid not null references public.applications(id) on delete restrict,
  company_id uuid references public.registered_companies(id) on delete set null,
  branch_id uuid references public.registered_branches(id) on delete set null,
  category text not null check (category in ('BUG', 'FEATURE_REQUEST', 'GENERAL_FEEDBACK', 'SYSTEM_ERROR', 'PERFORMANCE')),
  title text not null,
  description text,
  severity text not null default 'MEDIUM' check (severity in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  status text not null default 'OPEN' check (status in ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED')),
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.developer_notifications (
  id uuid primary key default gen_random_uuid(),
  developer_id uuid references public.developer_profiles(id) on delete cascade,
  application_id uuid references public.applications(id) on delete cascade,
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists registered_companies_application_idx on public.registered_companies(application_id);
create index if not exists registered_branches_company_idx on public.registered_branches(company_id);
create index if not exists registered_installations_application_idx on public.registered_installations(application_id);
create index if not exists registered_installations_company_idx on public.registered_installations(company_id);
create index if not exists feedback_reports_application_submitted_idx on public.feedback_reports(application_id, submitted_at desc);
create index if not exists feedback_reports_company_submitted_idx on public.feedback_reports(company_id, submitted_at desc);
create index if not exists feedback_reports_status_idx on public.feedback_reports(status);

alter table public.registered_companies enable row level security;
alter table public.registered_branches enable row level security;
alter table public.registered_installations enable row level security;
alter table public.application_versions enable row level security;
alter table public.feedback_reports enable row level security;
alter table public.developer_notifications enable row level security;

create or replace function public.is_active_developer()
returns boolean language sql stable security invoker set search_path = public
as $$ select exists(select 1 from public.developer_profiles where id = auth.uid() and is_active); $$;

drop policy if exists registered_companies_developer_read on public.registered_companies;
create policy registered_companies_developer_read on public.registered_companies for select to authenticated using (public.is_active_developer());
drop policy if exists registered_branches_developer_read on public.registered_branches;
create policy registered_branches_developer_read on public.registered_branches for select to authenticated using (public.is_active_developer());
drop policy if exists registered_installations_developer_read on public.registered_installations;
create policy registered_installations_developer_read on public.registered_installations for select to authenticated using (public.is_active_developer());
drop policy if exists application_versions_developer_read on public.application_versions;
create policy application_versions_developer_read on public.application_versions for select to authenticated using (public.is_active_developer());
drop policy if exists feedback_reports_developer_read on public.feedback_reports;
create policy feedback_reports_developer_read on public.feedback_reports for select to authenticated using (public.is_active_developer());
drop policy if exists developer_notifications_self_read on public.developer_notifications;
create policy developer_notifications_self_read on public.developer_notifications for select to authenticated using (developer_id = auth.uid() or public.is_active_developer());

create or replace function public.developer_dashboard_data(p_application_key text default null, p_range text default '30d', p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security invoker set search_path = public
as $$
declare
  v_from timestamptz := coalesce(p_from::timestamptz, case p_range when 'today' then date_trunc('day', now()) when '7d' then now() - interval '7 days' when '30d' then now() - interval '30 days' when '90d' then now() - interval '90 days' else '1900-01-01'::timestamptz end);
  v_to timestamptz := coalesce((p_to + 1)::timestamptz, now());
  v_app_id uuid;
  v_total bigint;
begin
  if not public.is_active_developer() then raise exception 'developer authorization required'; end if;
  if p_application_key is not null then select id into v_app_id from applications where application_key = p_application_key; end if;
  select count(*) into v_total from feedback_reports r where r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id);
  return jsonb_build_object(
    'summary', jsonb_build_object(
      'registeredCompanies', (select count(*) from registered_companies c where v_app_id is null or c.application_id = v_app_id),
      'installations', (select count(*) from registered_installations i where v_app_id is null or i.application_id = v_app_id),
      'totalFeedback', v_total,
      'systemErrors', (select count(*) from feedback_reports r where r.category = 'SYSTEM_ERROR' and r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id)),
      'openIssues', (select count(*) from feedback_reports r where r.status in ('OPEN','IN_PROGRESS') and r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id)),
      'resolvedIssues', (select count(*) from feedback_reports r where r.status in ('RESOLVED','CLOSED') and r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id))
    ),
    'trends', coalesce((select jsonb_agg(jsonb_build_object('date', bucket_day::date, 'totalReports', total_reports, 'systemErrors', system_errors, 'userFeedback', user_feedback) order by bucket_day) from (select date_trunc('day', r.submitted_at) as bucket_day, count(*) as total_reports, count(*) filter (where r.category = 'SYSTEM_ERROR') as system_errors, count(*) filter (where r.category <> 'SYSTEM_ERROR') as user_feedback from feedback_reports r where r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id) group by 1) t), '[]'::jsonb),
    'distribution', coalesce((select jsonb_agg(jsonb_build_object('type', category, 'count', count, 'percentage', case when v_total = 0 then 0 else round(count::numeric * 100 / v_total, 1) end) order by count desc) from (select r.category, count(*) from feedback_reports r where r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id) group by r.category) d(category,count)), '[]'::jsonb),
    'recentReports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'reference', r.report_reference, 'title', r.title, 'applicationName', a.display_name, 'companyName', coalesce(c.company_name, 'Unknown company'), 'branchName', coalesce(b.branch_name, 'Unknown branch'), 'submittedAt', r.submitted_at, 'category', r.category, 'severity', r.severity, 'status', r.status) order by r.submitted_at desc) from feedback_reports r join applications a on a.id = r.application_id left join registered_companies c on c.id = r.company_id left join registered_branches b on b.id = r.branch_id where r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id) limit 8), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'applicationKey', a.application_key, 'displayName', a.display_name, 'latestVersion', (select av.version from application_versions av where av.application_id = a.id order by av.released_at desc nulls last, av.created_at desc limit 1), 'companies', (select count(*) from registered_companies c where c.application_id = a.id), 'installations', (select count(*) from registered_installations i where i.application_id = a.id), 'health', case when not exists(select 1 from feedback_reports r where r.application_id = a.id) then 'No Data' when exists(select 1 from feedback_reports r where r.application_id = a.id and r.category = 'SYSTEM_ERROR' and r.severity = 'CRITICAL' and r.status in ('OPEN','IN_PROGRESS')) then 'Critical' when exists(select 1 from feedback_reports r where r.application_id = a.id and r.category = 'SYSTEM_ERROR' and r.status in ('OPEN','IN_PROGRESS')) then 'Warning' else 'Healthy' end) order by a.display_name) from applications a where a.is_active), '[]'::jsonb),
    'topCompanies', coalesce((select jsonb_agg(jsonb_build_object('id', tc.id, 'companyName', tc.company_name, 'totalReports', tc.total_reports, 'unresolvedReports', tc.unresolved_reports) order by tc.total_reports desc) from (select c.id, c.company_name, count(*) total_reports, count(*) filter (where r.status in ('OPEN','IN_PROGRESS')) unresolved_reports from feedback_reports r join registered_companies c on c.id = r.company_id where r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id) group by c.id, c.company_name order by count(*) desc limit 5) tc), '[]'::jsonb)
  );
end;
$$;

grant execute on function public.developer_dashboard_data(text, text, date, date) to authenticated;
