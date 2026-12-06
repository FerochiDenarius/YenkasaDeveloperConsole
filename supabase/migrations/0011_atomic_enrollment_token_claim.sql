alter table public.enrollment_tokens add column if not exists source_company_id text;

create or replace function public.claim_device_enrollment_token(
  p_token_hash text, p_application_id uuid, p_source_company_id text
) returns uuid
language sql security invoker set search_path = ''
as $$
  update public.enrollment_tokens
  set used_count = used_count + 1
  where token_hash = p_token_hash
    and application_id = p_application_id
    and revoked_at is null
    and expires_at > now()
    and used_count < max_uses
    and (source_company_id is null or source_company_id = p_source_company_id)
    and nullif(btrim(p_source_company_id), '') is not null
  returning id;
$$;
revoke all on function public.claim_device_enrollment_token(text, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_device_enrollment_token(text, uuid, text) to service_role;
