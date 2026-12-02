create or replace function public.protect_installation_ownership()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.installation_key is distinct from old.installation_key
     or new.application_id is distinct from old.application_id
     or (
       new.company_id is distinct from old.company_id
       and new.company_id is not null
     )
  then
    raise exception 'Installation ownership cannot be reassigned'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_installation_ownership
on public.registered_installations;

create trigger protect_installation_ownership
before update on public.registered_installations
for each row
execute function public.protect_installation_ownership();