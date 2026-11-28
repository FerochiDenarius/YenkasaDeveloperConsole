alter table public.developer_profiles
  add column if not exists username text;

update public.developer_profiles p
set username = lower(split_part(u.email, '@', 1))
from auth.users u
where u.id = p.id
  and nullif(trim(p.username), '') is null
  and nullif(trim(u.email), '') is not null;

create unique index if not exists developer_profiles_username_lower_idx
  on public.developer_profiles (lower(username))
  where username is not null and trim(username) <> '';

alter table public.developer_profiles
  add constraint developer_profiles_username_format
  check (username is null or username ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$');

