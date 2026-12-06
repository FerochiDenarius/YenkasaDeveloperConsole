-- Account registrations are installation-reported records, not independent identity proof.
create table public.installation_account_registrations (
  installation_id uuid not null references public.registered_installations(id) on delete cascade,
  source_account_id text not null check (length(source_account_id) between 1 and 128),
  account_role text not null check (length(account_role) between 1 and 80),
  first_registered_at timestamptz not null default now(),
  primary key (installation_id, source_account_id)
);
alter table public.installation_account_registrations enable row level security;
revoke all on public.installation_account_registrations from public, anon, authenticated;
grant select, insert on public.installation_account_registrations to service_role;
