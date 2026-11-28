-- Phase 5: feedback, conversations, private notes and immutable report history.
-- This migration is additive and preserves existing report rows.

alter table public.feedback_reports add column if not exists original_severity text;
alter table public.feedback_reports add column if not exists priority text;
alter table public.feedback_reports add column if not exists reporting_user_id text;
alter table public.feedback_reports add column if not exists reporting_user_name text;
alter table public.feedback_reports add column if not exists reporting_user_role text;
alter table public.feedback_reports add column if not exists application_version text;
alter table public.feedback_reports add column if not exists device_metadata jsonb not null default '{}'::jsonb;
alter table public.feedback_reports add column if not exists error_code text;
alter table public.feedback_reports add column if not exists application_module text;
alter table public.feedback_reports add column if not exists resolved_at timestamptz;
alter table public.feedback_reports add column if not exists resolution_summary text;
alter table public.feedback_reports add column if not exists fixed_version text;
alter table public.feedback_reports add column if not exists workaround text;
alter table public.feedback_reports add column if not exists source_event_id uuid;

update public.feedback_reports
set original_severity = coalesce(original_severity, severity),
    priority = coalesce(priority, severity),
    updated_at = coalesce(updated_at, created_at, now())
where original_severity is null or priority is null;

alter table public.feedback_reports alter column original_severity set default 'MEDIUM';
alter table public.feedback_reports alter column priority set default 'MEDIUM';
alter table public.feedback_reports alter column original_severity set not null;
alter table public.feedback_reports alter column priority set not null;

alter table public.feedback_reports drop constraint if exists feedback_reports_status_check;
alter table public.feedback_reports drop constraint if exists feedback_reports_priority_check;
alter table public.feedback_reports drop constraint if exists feedback_reports_severity_check;
alter table public.feedback_reports add constraint feedback_reports_status_check check (status in ('NEW','OPEN','IN_PROGRESS','AWAITING_INFORMATION','RESOLVED','CLOSED','REOPENED'));
alter table public.feedback_reports add constraint feedback_reports_priority_check check (priority in ('CRITICAL','HIGH','MEDIUM','LOW'));
alter table public.feedback_reports add constraint feedback_reports_severity_check check (severity in ('CRITICAL','HIGH','MEDIUM','LOW'));
create unique index if not exists feedback_reports_source_event_idx on public.feedback_reports(source_event_id) where source_event_id is not null;
create index if not exists feedback_reports_category_priority_status_idx on public.feedback_reports(category, priority, status, submitted_at desc);
create index if not exists feedback_reports_installation_idx on public.feedback_reports(installation_id, submitted_at desc);

create table if not exists public.feedback_messages (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.feedback_reports(id) on delete cascade,
  author_type text not null check (author_type in ('CUSTOMER','DEVELOPER')),
  author_id text,
  author_name text,
  message text not null check (length(trim(message)) between 1 and 20000),
  created_at timestamptz not null default now()
);

create table if not exists public.feedback_attachments (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.feedback_reports(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  content_type text not null check (content_type in ('image/png','image/jpeg','image/webp')),
  file_size integer not null check (file_size > 0 and file_size <= 5242880),
  uploaded_by text,
  created_at timestamptz not null default now()
);

create table if not exists public.feedback_status_history (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.feedback_reports(id) on delete cascade,
  actor_type text not null check (actor_type in ('CUSTOMER','DEVELOPER','SYSTEM')),
  actor_id text,
  previous_status text,
  new_status text not null,
  previous_priority text,
  new_priority text,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.feedback_developer_notes (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.feedback_reports(id) on delete cascade,
  developer_id uuid not null references public.developer_profiles(id) on delete restrict,
  note text not null check (length(trim(note)) between 1 and 20000),
  created_at timestamptz not null default now()
);

create table if not exists public.feedback_delivery_receipts (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.feedback_messages(id) on delete cascade,
  recipient_id text not null,
  delivered_at timestamptz,
  read_at timestamptz,
  unique(message_id, recipient_id)
);

create index if not exists feedback_messages_report_idx on public.feedback_messages(report_id, created_at);
create index if not exists feedback_attachments_report_idx on public.feedback_attachments(report_id, created_at);
create index if not exists feedback_status_history_report_idx on public.feedback_status_history(report_id, created_at desc);
create index if not exists feedback_notes_report_idx on public.feedback_developer_notes(report_id, created_at desc);

alter table public.feedback_messages enable row level security;
alter table public.feedback_attachments enable row level security;
alter table public.feedback_status_history enable row level security;
alter table public.feedback_developer_notes enable row level security;
alter table public.feedback_delivery_receipts enable row level security;

drop policy if exists feedback_messages_developer_read on public.feedback_messages;
create policy feedback_messages_developer_read on public.feedback_messages for select to authenticated using (public.is_active_developer());
drop policy if exists feedback_messages_developer_write on public.feedback_messages;
create policy feedback_messages_developer_write on public.feedback_messages for insert to authenticated with check (public.is_active_developer() and author_type = 'DEVELOPER' and author_id = auth.uid()::text);
drop policy if exists feedback_attachments_developer_read on public.feedback_attachments;
create policy feedback_attachments_developer_read on public.feedback_attachments for select to authenticated using (public.is_active_developer());
drop policy if exists feedback_history_developer_read on public.feedback_status_history;
create policy feedback_history_developer_read on public.feedback_status_history for select to authenticated using (public.is_active_developer());
drop policy if exists feedback_notes_developer_access on public.feedback_developer_notes;
create policy feedback_notes_developer_access on public.feedback_developer_notes for all to authenticated using (public.is_active_developer()) with check (public.is_active_developer() and developer_id = auth.uid());
drop policy if exists feedback_receipts_developer_access on public.feedback_delivery_receipts;
create policy feedback_receipts_developer_access on public.feedback_delivery_receipts for all to authenticated using (public.is_active_developer()) with check (public.is_active_developer());

create or replace function public.developer_feedback_page(
  p_search text default null,
  p_application_key text default null,
  p_company_id uuid default null,
  p_branch_id uuid default null,
  p_category text default null,
  p_priority text default null,
  p_status text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 25,
  p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path = public as $$
  with filtered as (
    select r.id, r.report_reference, r.title, coalesce(r.description, '') description,
      r.category, r.original_severity, r.priority, r.status, r.submitted_at,
      r.application_version, r.error_code, r.application_module,
      a.application_key, a.display_name application_name,
      c.id company_id, r.installation_id, coalesce(c.company_name, 'Unknown company') company_name,
      b.id branch_id, coalesce(b.branch_name, 'Unknown branch') branch_name
    from feedback_reports r
    join applications a on a.id = r.application_id
    left join registered_companies c on c.id = r.company_id
    left join registered_branches b on b.id = r.branch_id
    where public.is_active_developer()
      and (p_search is null or r.report_reference ilike '%' || p_search || '%' or r.title ilike '%' || p_search || '%' or coalesce(r.description,'') ilike '%' || p_search || '%' or coalesce(c.company_name,'') ilike '%' || p_search || '%' or coalesce(r.error_code,'') ilike '%' || p_search || '%')
      and (p_application_key is null or a.application_key = p_application_key)
      and (p_company_id is null or r.company_id = p_company_id)
      and (p_branch_id is null or r.branch_id = p_branch_id)
      and (p_category is null or r.category = p_category)
      and (p_priority is null or r.priority = p_priority)
      and (p_status is null or r.status = p_status)
      and (p_from is null or r.submitted_at >= p_from)
      and (p_to is null or r.submitted_at < p_to)
  ), counted as (select *, count(*) over()::int total_count from filtered), page as (
    select * from counted order by submitted_at desc limit greatest(p_limit, 1) offset greatest(p_offset, 0)
  )
  select jsonb_build_object(
    'total', coalesce((select max(total_count) from counted), 0),
    'rows', coalesce((select jsonb_agg(to_jsonb(page) - 'total_count' order by page.submitted_at desc) from page), '[]'::jsonb),
    'stats', jsonb_build_object(
      'total', (select count(*) from filtered),
      'new', (select count(*) from filtered where status = 'NEW'),
      'open', (select count(*) from filtered where status in ('NEW','OPEN','IN_PROGRESS','AWAITING_INFORMATION','REOPENED')),
      'inProgress', (select count(*) from filtered where status = 'IN_PROGRESS'),
      'resolved', (select count(*) from filtered where status in ('RESOLVED','CLOSED')),
      'critical', (select count(*) from filtered where priority = 'CRITICAL' and status not in ('RESOLVED','CLOSED'))
    )
  );
$$;
grant execute on function public.developer_feedback_page(text,text,uuid,uuid,text,text,text,timestamptz,timestamptz,integer,integer) to authenticated;

create or replace function public.developer_feedback_details(p_report_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'report', (select jsonb_build_object('id', r.id, 'reference', r.report_reference, 'title', r.title, 'description', r.description, 'category', r.category, 'originalSeverity', r.original_severity, 'priority', r.priority, 'status', r.status, 'submittedAt', r.submitted_at, 'installationId', r.installation_id, 'applicationVersion', r.application_version, 'errorCode', r.error_code, 'applicationModule', r.application_module, 'reportingUserId', r.reporting_user_id, 'reportingUserName', r.reporting_user_name, 'reportingUserRole', r.reporting_user_role, 'deviceMetadata', r.device_metadata, 'resolutionSummary', r.resolution_summary, 'fixedVersion', r.fixed_version, 'workaround', r.workaround, 'applicationName', a.display_name, 'applicationKey', a.application_key, 'companyName', coalesce(c.company_name, 'Unknown company'), 'branchName', coalesce(b.branch_name, 'Unknown branch')) from feedback_reports r join applications a on a.id = r.application_id left join registered_companies c on c.id = r.company_id left join registered_branches b on b.id = r.branch_id where public.is_active_developer() and r.id = p_report_id),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'authorType', m.author_type, 'authorId', m.author_id, 'authorName', m.author_name, 'message', m.message, 'createdAt', m.created_at) order by m.created_at) from feedback_messages m where m.report_id = p_report_id), '[]'::jsonb),
    'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'fileName', a.file_name, 'contentType', a.content_type, 'fileSize', a.file_size, 'storagePath', a.storage_path, 'createdAt', a.created_at) order by a.created_at) from feedback_attachments a where a.report_id = p_report_id), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'developerId', n.developer_id, 'note', n.note, 'createdAt', n.created_at) order by n.created_at desc) from feedback_developer_notes n where n.report_id = p_report_id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'actorType', h.actor_type, 'actorId', h.actor_id, 'previousStatus', h.previous_status, 'newStatus', h.new_status, 'previousPriority', h.previous_priority, 'newPriority', h.new_priority, 'reason', h.reason, 'createdAt', h.created_at) order by h.created_at desc) from feedback_status_history h where h.report_id = p_report_id), '[]'::jsonb)
  );
$$;
grant execute on function public.developer_feedback_details(uuid) to authenticated;

create or replace function public.developer_feedback_update(p_report_id uuid, p_status text default null, p_priority text default null, p_resolution_summary text default null, p_fixed_version text default null, p_workaround text default null, p_reason text default null)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare v_report feedback_reports%rowtype;
begin
  if not public.is_active_developer() then raise exception 'developer authorization required'; end if;
  select * into v_report from feedback_reports where id = p_report_id for update;
  if not found then raise exception 'report not found'; end if;
  update feedback_reports set status = coalesce(nullif(p_status,''), status), priority = coalesce(nullif(p_priority,''), priority), resolution_summary = coalesce(p_resolution_summary, resolution_summary), fixed_version = coalesce(p_fixed_version, fixed_version), workaround = coalesce(p_workaround, workaround), resolved_at = case when coalesce(nullif(p_status,''), status) in ('RESOLVED','CLOSED') then coalesce(resolved_at, now()) else null end, updated_at = now() where id = p_report_id;
  insert into feedback_status_history(report_id, actor_type, actor_id, previous_status, new_status, previous_priority, new_priority, reason) values (p_report_id, 'DEVELOPER', auth.uid()::text, v_report.status, coalesce(nullif(p_status,''), v_report.status), v_report.priority, coalesce(nullif(p_priority,''), v_report.priority), p_reason);
  return (select row_to_json(r)::jsonb from feedback_reports r where r.id = p_report_id);
end;
$$;
grant execute on function public.developer_feedback_update(uuid,text,text,text,text,text,text) to authenticated;

create or replace function public.developer_feedback_add_note(p_report_id uuid, p_note text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_active_developer() then raise exception 'developer authorization required'; end if;
  insert into feedback_developer_notes(report_id, developer_id, note) values (p_report_id, auth.uid(), trim(p_note)) returning id into v_id;
  return v_id;
end;
$$;
grant execute on function public.developer_feedback_add_note(uuid,text) to authenticated;

create or replace function public.developer_feedback_add_message(p_report_id uuid, p_message text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid; v_name text;
begin
  if not public.is_active_developer() then raise exception 'developer authorization required'; end if;
  select display_name into v_name from developer_profiles where id = auth.uid();
  insert into feedback_messages(report_id, author_type, author_id, author_name, message) values (p_report_id, 'DEVELOPER', auth.uid()::text, v_name, trim(p_message)) returning id into v_id;
  return v_id;
end;
$$;
grant execute on function public.developer_feedback_add_message(uuid,text) to authenticated;
