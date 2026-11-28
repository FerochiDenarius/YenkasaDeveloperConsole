alter table public.registered_installations add column if not exists device_hostname text;
alter table public.registered_installations add column if not exists operating_system text;
alter table public.registered_installations add column if not exists operating_system_version text;
alter table public.registered_installations add column if not exists system_architecture text;
alter table public.registered_installations add column if not exists activation_status text not null default 'UNKNOWN';
alter table public.registered_installations add column if not exists last_metadata_at timestamptz;
alter table public.registered_installations add column if not exists archived_at timestamptz;
alter table public.feedback_reports add column if not exists installation_id uuid references public.registered_installations(id) on delete set null;

create table if not exists public.installation_heartbeat_history (
  id uuid primary key default gen_random_uuid(),
  installation_id uuid not null references public.registered_installations(id) on delete cascade,
  received_at timestamptz not null default now(),
  application_version text,
  platform text,
  health_status text,
  created_at timestamptz not null default now()
);
create index if not exists installation_heartbeat_history_installation_idx on public.installation_heartbeat_history(installation_id, received_at desc);
alter table public.installation_heartbeat_history enable row level security;
drop policy if exists installation_heartbeat_history_developer_read on public.installation_heartbeat_history;
create policy installation_heartbeat_history_developer_read on public.installation_heartbeat_history for select to authenticated using (public.is_active_developer());

create or replace function public.developer_installations_page(
  p_search text default null,
  p_application_key text default null,
  p_company_id uuid default null,
  p_branch_id uuid default null,
  p_platform text default null,
  p_version text default null,
  p_connectivity text default null,
  p_update_status text default null,
  p_limit integer default 25,
  p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path = public as $$
  with base as (
    select i.id, i.installation_key installation_id, coalesce(i.device_hostname, 'Not Available') hostname,
      i.company_id, coalesce(c.company_name, 'Unknown company') company_name,
      i.branch_id, coalesce(b.branch_name, 'Unknown branch') branch_name,
      a.application_key, a.display_name application_name, coalesce(i.platform, 'unknown') platform,
      coalesce(i.operating_system_version, 'Not Available') operating_system_version,
      coalesce(i.system_architecture, 'Not Available') architecture,
      coalesce(i.version, 'Unknown') version, i.created_at, i.created_at first_registered_at,
      coalesce(h.last_seen_at, i.last_seen_at) last_communication_at,
      coalesce(i.activation_status, 'UNKNOWN') activation_status,
      case when coalesce(h.last_seen_at, i.last_seen_at) is null then 'UNKNOWN'
        when coalesce(h.last_seen_at, i.last_seen_at) >= now() - interval '60 minutes' then 'RECENTLY_SEEN'
        else 'NOT_RECENTLY_SEEN' end connectivity_status,
      case when v.version is null or i.version is null then 'UNKNOWN'
        when string_to_array(regexp_replace(i.version, '[^0-9.]', '', 'g'), '.')::int[] >= string_to_array(regexp_replace(v.version, '[^0-9.]', '', 'g'), '.')::int[] then 'CURRENT'
        else 'OUTDATED' end update_status
    from registered_installations i
    join applications a on a.id = i.application_id
    left join registered_companies c on c.id = i.company_id
    left join registered_branches b on b.id = i.branch_id
    left join installation_heartbeats h on h.installation_id = i.id
    left join lateral (select av.version from application_versions av where av.application_id = i.application_id order by av.is_latest desc, av.released_at desc nulls last, av.created_at desc limit 1) v on true
    where public.is_active_developer() and i.archived_at is null
      and (p_application_key is null or a.application_key = p_application_key)
      and (p_company_id is null or i.company_id = p_company_id)
      and (p_branch_id is null or i.branch_id = p_branch_id)
      and (p_platform is null or i.platform = p_platform)
      and (p_version is null or i.version = p_version)
      and (p_search is null or i.installation_key ilike '%' || p_search || '%' or i.device_hostname ilike '%' || p_search || '%' or c.company_name ilike '%' || p_search || '%' or b.branch_name ilike '%' || p_search || '%' or a.display_name ilike '%' || p_search || '%')
  ), filtered as (
    select * from base where (p_connectivity is null or connectivity_status = p_connectivity) and (p_update_status is null or update_status = p_update_status)
  ), counted as (select *, count(*) over()::int total_count from filtered), page as (select * from counted order by last_communication_at desc nulls last, created_at desc limit greatest(p_limit, 1) offset greatest(p_offset, 0))
  select jsonb_build_object(
    'total', coalesce((select max(total_count) from counted), 0),
    'stats', jsonb_build_object('total', count(*)::int, 'recentlyConnected', count(*) filter (where connectivity_status = 'RECENTLY_SEEN')::int, 'notRecentlySeen', count(*) filter (where connectivity_status = 'NOT_RECENTLY_SEEN')::int, 'windows', count(*) filter (where platform = 'windows')::int, 'macos', count(*) filter (where platform = 'macos')::int, 'outdated', count(*) filter (where update_status = 'OUTDATED')::int),
    'rows', coalesce((select jsonb_agg(to_jsonb(page) - 'total_count' order by page.last_communication_at desc nulls last, page.created_at desc) from page), '[]'::jsonb)
  ) from filtered;
$$;
grant execute on function public.developer_installations_page(text, text, uuid, uuid, text, text, text, text, integer, integer) to authenticated;

create or replace function public.developer_installation_details(p_installation_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  with installation as (
    select i.id, i.installation_key installation_id, coalesce(i.device_hostname, 'Not Available') hostname, i.company_id, coalesce(c.company_name, 'Unknown company') company_name, i.branch_id, coalesce(b.branch_name, 'Unknown branch') branch_name, a.application_key, a.display_name application_name, coalesce(i.platform, 'unknown') platform, coalesce(i.operating_system_version, 'Not Available') operating_system_version, coalesce(i.system_architecture, 'Not Available') architecture, coalesce(i.version, 'Unknown') version, i.created_at, i.created_at first_registered_at, coalesce(h.last_seen_at, i.last_seen_at) last_communication_at, coalesce(i.activation_status, 'UNKNOWN') activation_status,
      case when coalesce(h.last_seen_at, i.last_seen_at) is null then 'UNKNOWN' when coalesce(h.last_seen_at, i.last_seen_at) >= now() - interval '60 minutes' then 'RECENTLY_SEEN' else 'NOT_RECENTLY_SEEN' end connectivity_status, 'UNKNOWN' update_status
    from registered_installations i join applications a on a.id = i.application_id left join registered_companies c on c.id = i.company_id left join registered_branches b on b.id = i.branch_id left join installation_heartbeats h on h.installation_id = i.id where public.is_active_developer() and i.id = p_installation_id
  )
  select jsonb_build_object('installation', (select to_jsonb(installation) from installation), 'heartbeats', coalesce((select jsonb_agg(jsonb_build_object('receivedAt', received_at, 'version', application_version, 'platform', platform, 'health', health_status) order by received_at desc) from installation_heartbeat_history where installation_id = p_installation_id limit 30), '[]'::jsonb), 'activity', coalesce((select jsonb_agg(jsonb_build_object('type', event_type, 'receivedAt', received_at, 'detail', coalesce(payload->>'event_type', event_type)) order by received_at desc) from registration_events where installation_id = p_installation_id limit 30), '[]'::jsonb), 'feedbackCount', (select count(*) from feedback_reports where installation_id = p_installation_id), 'errorCount', (select count(*) from feedback_reports where installation_id = p_installation_id and category = 'SYSTEM_ERROR'));
$$;
grant execute on function public.developer_installation_details(uuid) to authenticated;
