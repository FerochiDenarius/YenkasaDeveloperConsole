create table if not exists public.telemetry_rate_limits (
  rate_key text primary key,
  window_started_at timestamptz not null,
  request_count integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.telemetry_rate_limits enable row level security;

create or replace function public.consume_telemetry_rate_limit(
  p_key text,
  p_limit integer default 180,
  p_window_seconds integer default 60
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
begin
  insert into public.telemetry_rate_limits(rate_key, window_started_at, request_count)
  values (p_key, v_window, 1)
  on conflict (rate_key) do update
    set window_started_at = case when telemetry_rate_limits.window_started_at < v_window then v_window else telemetry_rate_limits.window_started_at end,
        request_count = case when telemetry_rate_limits.window_started_at < v_window then 1 else telemetry_rate_limits.request_count + 1 end,
        updated_at = now();
  select request_count into v_count from public.telemetry_rate_limits where rate_key = p_key;
  return v_count <= p_limit;
end;
$$;

revoke all on function public.consume_telemetry_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_telemetry_rate_limit(text, integer, integer) to service_role;

create index if not exists telemetry_rate_limits_updated_idx on public.telemetry_rate_limits(updated_at);
create index if not exists installation_heartbeat_history_received_idx on public.installation_heartbeat_history(received_at desc);
