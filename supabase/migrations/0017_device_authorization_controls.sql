create or replace function public.developer_set_device_authorization(p_installation_id uuid, p_status text, p_reason text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_old text;
begin
  if not public.is_active_developer() then raise exception 'Developer authorization required' using errcode = '42501'; end if;
  if p_status is null or p_status not in ('ACTIVE','SUSPENDED','REVOKED') or nullif(btrim(p_reason),'') is null then raise exception 'Valid status and reason required'; end if;
  select activation_status into v_old from public.registered_installations where id = p_installation_id and archived_at is null for update;
  if not found then raise exception 'Installation not found'; end if;
  update public.registered_installations set activation_status = p_status where id = p_installation_id;
  insert into public.registration_events(event_id,event_type,installation_id,application_id,company_id,payload)
  select gen_random_uuid(),'DEVICE_AUTHORIZATION_CHANGED',id,application_id,company_id,
    jsonb_build_object('previous_status',v_old,'status',p_status,'reason',p_reason,'developer_user_id',auth.uid())
  from public.registered_installations where id = p_installation_id;
  return p_status;
end;
$$;
revoke all on function public.developer_set_device_authorization(uuid,text,text) from public, anon;
grant execute on function public.developer_set_device_authorization(uuid,text,text) to authenticated;
