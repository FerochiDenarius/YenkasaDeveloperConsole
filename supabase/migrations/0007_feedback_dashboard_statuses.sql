-- Keep the overview dashboard consistent with the Phase 5 report lifecycle.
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
      'openIssues', (select count(*) from feedback_reports r where r.status in ('NEW','OPEN','IN_PROGRESS','AWAITING_INFORMATION','REOPENED') and r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id)),
      'resolvedIssues', (select count(*) from feedback_reports r where r.status in ('RESOLVED','CLOSED') and r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id))
    ),
    'trends', coalesce((select jsonb_agg(jsonb_build_object('date', bucket_day::date, 'totalReports', total_reports, 'systemErrors', system_errors, 'userFeedback', user_feedback) order by bucket_day) from (select date_trunc('day', r.submitted_at) as bucket_day, count(*) as total_reports, count(*) filter (where r.category = 'SYSTEM_ERROR') as system_errors, count(*) filter (where r.category <> 'SYSTEM_ERROR') as user_feedback from feedback_reports r where r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id) group by 1) t), '[]'::jsonb),
    'distribution', coalesce((select jsonb_agg(jsonb_build_object('type', category, 'count', count, 'percentage', case when v_total = 0 then 0 else round(count::numeric * 100 / v_total, 1) end) order by count desc) from (select r.category, count(*) from feedback_reports r where r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id) group by r.category) d(category,count)), '[]'::jsonb),
    'recentReports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'reference', r.report_reference, 'title', r.title, 'applicationName', a.display_name, 'companyName', coalesce(c.company_name, 'Unknown company'), 'branchName', coalesce(b.branch_name, 'Unknown branch'), 'submittedAt', r.submitted_at, 'category', r.category, 'severity', coalesce(r.priority, r.severity), 'status', r.status) order by r.submitted_at desc) from feedback_reports r join applications a on a.id = r.application_id left join registered_companies c on c.id = r.company_id left join registered_branches b on b.id = r.branch_id where r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id) limit 8), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'applicationKey', a.application_key, 'displayName', a.display_name, 'latestVersion', (select av.version from application_versions av where av.application_id = a.id order by av.released_at desc nulls last, av.created_at desc limit 1), 'companies', (select count(*) from registered_companies c where c.application_id = a.id), 'installations', (select count(*) from registered_installations i where i.application_id = a.id), 'health', case when not exists(select 1 from feedback_reports r where r.application_id = a.id) then 'No Data' when exists(select 1 from feedback_reports r where r.application_id = a.id and r.category = 'SYSTEM_ERROR' and coalesce(r.priority, r.severity) = 'CRITICAL' and r.status in ('NEW','OPEN','IN_PROGRESS','AWAITING_INFORMATION','REOPENED')) then 'Critical' when exists(select 1 from feedback_reports r where r.application_id = a.id and r.category = 'SYSTEM_ERROR' and r.status in ('NEW','OPEN','IN_PROGRESS','AWAITING_INFORMATION','REOPENED')) then 'Warning' else 'Healthy' end) order by a.display_name) from applications a where a.is_active), '[]'::jsonb),
    'topCompanies', coalesce((select jsonb_agg(jsonb_build_object('id', tc.id, 'companyName', tc.company_name, 'totalReports', tc.total_reports, 'unresolvedReports', tc.unresolved_reports) order by tc.total_reports desc) from (select c.id, c.company_name, count(*) total_reports, count(*) filter (where r.status in ('NEW','OPEN','IN_PROGRESS','AWAITING_INFORMATION','REOPENED')) unresolved_reports from feedback_reports r join registered_companies c on c.id = r.company_id where r.submitted_at >= v_from and r.submitted_at < v_to and (v_app_id is null or r.application_id = v_app_id) group by c.id, c.company_name order by count(*) desc limit 5) tc), '[]'::jsonb)
  );
end;
$$;
grant execute on function public.developer_dashboard_data(text, text, date, date) to authenticated;
