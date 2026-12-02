alter table public.enrollment_tokens add column if not exists label text;
alter table public.enrollment_tokens add column if not exists scope_company_id uuid references public.registered_companies(id) on delete cascade;
alter table public.enrollment_tokens add column if not exists scope_source_company_id text;
alter table public.enrollment_tokens add column if not exists last_used_at timestamptz;

create or replace function public.developer_create_enrollment_token(
  p_application_key text,
  p_expires_at timestamptz,
  p_max_uses integer default 1,
  p_label text default null,
  p_scope_company_id uuid default null,
  p_scope_source_company_id text default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_app public.applications%rowtype;
  v_raw text;
  v_row public.enrollment_tokens%rowtype;
begin
  if not public.is_active_developer() then raise exception 'developer access required'; end if;
  if p_expires_at <= now() or p_expires_at > now() + interval '30 days' then raise exception 'expiration must be within 30 days'; end if;
  if p_max_uses < 1 or p_max_uses > 100 then raise exception 'max uses must be between 1 and 100'; end if;
  select * into v_app from public.applications where application_key = p_application_key and is_active = true;
  if not found then raise exception 'active application not found'; end if;
  if p_scope_company_id is not null and not exists(select 1 from public.registered_companies where id = p_scope_company_id) then raise exception 'company scope not found'; end if;
  v_raw := 'yenr_' || encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.enrollment_tokens(token_hash, application_id, expires_at, max_uses, created_by, label, scope_company_id, scope_source_company_id)
  values(encode(extensions.digest(v_raw, 'sha256'), 'hex'), v_app.id, p_expires_at, p_max_uses, auth.uid(), nullif(trim(p_label),''), p_scope_company_id, nullif(trim(p_scope_source_company_id),''))
  returning * into v_row;
  return jsonb_build_object('id',v_row.id,'token',v_raw,'applicationKey',v_app.application_key,'expiresAt',v_row.expires_at,'maxUses',v_row.max_uses,'label',v_row.label,'scopeCompanyId',v_row.scope_company_id,'scopeSourceCompanyId',v_row.scope_source_company_id);
end $$;

create or replace function public.developer_enrollment_tokens()
returns jsonb language sql stable security definer set search_path = public
as $$
 select case when public.is_active_developer() then coalesce(jsonb_agg(jsonb_build_object(
   'id',t.id,'label',t.label,'applicationKey',a.application_key,'expiresAt',t.expires_at,
   'maxUses',t.max_uses,'usedCount',t.used_count,'revokedAt',t.revoked_at,'createdAt',t.created_at,
   'lastUsedAt',t.last_used_at,'scopeCompanyId',t.scope_company_id,'scopeSourceCompanyId',t.scope_source_company_id,
   'status',case when t.revoked_at is not null then 'REVOKED' when t.expires_at <= now() then 'EXPIRED' when t.used_count >= t.max_uses then 'CONSUMED' else 'ACTIVE' end
 ) order by t.created_at desc),'[]'::jsonb) else '[]'::jsonb end
 from public.enrollment_tokens t join public.applications a on a.id=t.application_id
$$;

create or replace function public.developer_revoke_enrollment_token(p_token_id uuid)
returns void language plpgsql security definer set search_path = public
as $$ begin
 if not public.is_active_developer() then raise exception 'developer access required'; end if;
 update public.enrollment_tokens set revoked_at=coalesce(revoked_at,now()) where id=p_token_id;
 if not found then raise exception 'token not found'; end if;
end $$;

create or replace function public.consume_enrollment_token(p_token_hash text,p_application_id uuid,p_source_company_id text)
returns uuid language plpgsql security definer set search_path = public
as $$ declare v_id uuid; begin
 update public.enrollment_tokens set used_count=used_count+1,last_used_at=now()
 where token_hash=p_token_hash and application_id=p_application_id and revoked_at is null and expires_at>now() and used_count<max_uses
 and (scope_source_company_id is null or scope_source_company_id=p_source_company_id)
 and (scope_company_id is null or scope_company_id in (select company_id from public.company_applications where application_id=p_application_id and source_company_id=p_source_company_id))
 returning id into v_id;
 return v_id;
end $$;

revoke all on function public.consume_enrollment_token(text,uuid,text) from public, anon, authenticated;
grant execute on function public.developer_create_enrollment_token(text,timestamptz,integer,text,uuid,text) to authenticated;
grant execute on function public.developer_enrollment_tokens() to authenticated;
grant execute on function public.developer_revoke_enrollment_token(uuid) to authenticated;