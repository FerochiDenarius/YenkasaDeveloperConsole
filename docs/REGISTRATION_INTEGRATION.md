# Registration integration contract

The central registration API is implemented as the `registration-api` Supabase Edge Function. It is the only component allowed to use `SUPABASE_SERVICE_ROLE_KEY`; that secret stays in the Supabase function environment and is never shipped to desktop, mobile or SDK clients.

## Enrollment flow

1. A developer creates a short-lived, application-scoped enrollment token and stores only its SHA-256 hash in `enrollment_tokens`.
2. A new or existing customer installation calls `POST /functions/v1/registration-api/v1/enrollment` with its application key, source company ID, optional source branch ID and stable installation UUID.
3. The function creates or retrieves central UUID records and returns an installation-scoped credential.
4. The host SDK stores that credential using its host credential adapter and queues subsequent events locally.

The enrollment token is removed from the stored audit payload. Installation credentials are stored only as hashes in the central database. Customer applications never send database credentials or business records.

## Telemetry flow

The SDK sends `POST /functions/v1/registration-api/v1/telemetry` with `Authorization: Bearer <installation credential>` and `X-Idempotency-Key: <event UUID>`. The function validates the credential and installation scope, writes the event once, updates the latest heartbeat, and creates feedback/error records only for permitted event types.

The current host applications use local integer company IDs and UUID branch IDs. Integrations must carry those source identifiers alongside the returned central UUIDs; company names are not identity keys.

## Deployment checklist

- Apply migrations 0001, 0002 and 0003 to the dedicated Developer Database.
- Configure `SUPABASE_SERVICE_ROLE_KEY` only as an Edge Function secret.
- Deploy `supabase/functions/registration-api`.
- Create a one-use, time-limited token hash for an isolated test application.
- Run SDK enrollment and duplicate-event tests against the deployed function before integrating customer applications.
