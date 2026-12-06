create function public.developer_installation_accounts(p_installation_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.is_active_developer(), false) then
    raise exception 'Developer authorization required' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'accountId', a.source_account_id, 'role', a.account_role,
    'registeredAt', a.first_registered_at
  ) order by a.first_registered_at desc)
  from (select * from public.installation_account_registrations
        where installation_id = p_installation_id
        order by first_registered_at desc limit 500) a), '[]'::jsonb);
end;
$$;
revoke all on function public.developer_installation_accounts(uuid) from public, anon, authenticated;
grant execute on function public.developer_installation_accounts(uuid) to authenticated;
