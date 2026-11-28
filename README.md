# Yenkasa Developer Console

Private Electron desktop console for Yenkasa developer feedback, diagnostics and installation monitoring.

## Phase 1 scope

- Supabase URL and publishable/anon key configuration before authentication.
- Main-process-only Supabase client and encrypted local configuration.
- Supabase email/password authentication with explicit `developer_profiles` authorization.
- Login UI matching the supplied Developer Console reference.
- Protected welcome shell after authorized sign-in.
- Foundation migration for developer profiles, applications and activity logs.

No customer operational database credentials are used by this application.

## Run locally

```bash
npm install
npm run dev
```

The application opens the login page. Select **Database Configuration** and enter the dedicated Developer Console Supabase project URL and publishable/anon key. The connection is tested before the encrypted configuration is saved.

## First developer account

1. Create the first user in the dedicated Supabase project under Authentication → Users.
2. Run `supabase/migrations/0001_developer_console_foundation.sql` in the Supabase SQL editor or through the approved migration workflow.
3. Insert the Auth user's UUID into `public.developer_profiles` from an administrator SQL session:

```sql
insert into public.developer_profiles(id, display_name)
values ('AUTH_USER_UUID', 'Developer');
```

The desktop application cannot create developer profiles and does not contain a service-role key.

## Security model

The renderer has context isolation, no Node integration and a restricted preload bridge. Supabase credentials and authentication calls remain in the Electron main process. The publishable key is encrypted with Electron's OS-backed `safeStorage`; passwords and session tokens are never logged or returned to the renderer beyond the minimum authenticated user identity.

## Build

```bash
npm run lint
npm run build
npm run dist:mac
npm run dist:win
```

## Cross-platform roadmap

Windows and macOS use Electron. Android and iOS are reserved for private developer use through Capacitor, reusing the React and TypeScript application without creating a second database or business-logic implementation. The architecture and direct APK/Xcode installation procedure are documented in [docs/CROSS_PLATFORM_ARCHITECTURE.md](docs/CROSS_PLATFORM_ARCHITECTURE.md).
