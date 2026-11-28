# Developer authentication deployment

The desktop application stores the Supabase project URL and publishable key. It does not contain a database password or service-role key.

Before signing in, apply the migrations in `supabase/migrations` in order, then deploy the `developer-login` Edge Function. The current project must contain `public.developer_profiles`; otherwise the application reports that the Developer Console database is not initialized.

Using the Supabase CLI from this project:

```bash
supabase login
supabase link --project-ref <project-ref>
supabase db push
supabase functions deploy developer-login --no-verify-jwt
```

The Edge Function uses the server-side `SUPABASE_SERVICE_ROLE_KEY` supplied by Supabase. Never place that key, a PostgreSQL password or a connection string in the desktop application.

After the migration is applied, set the username for the developer profile in the Supabase SQL Editor. Replace the user ID with the approved developer's Auth user ID:

```sql
update public.developer_profiles
set username = 'denarius'
where id = '<approved-developer-user-id>';
```

The username is case-insensitive. The login endpoint returns the same generic credentials message for an unknown username or an incorrect password.
