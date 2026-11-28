insert into storage.buckets (id, name, public)
values ('feedback-attachments', 'feedback-attachments', false)
on conflict (id) do update set public = false;

create index if not exists feedback_reports_reporting_user_installation_idx
  on public.feedback_reports(reporting_user_id, installation_id, submitted_at desc);
