# Registration protocol v1

## Enrollment

`POST /v1/enrollment` requires a developer-issued, time-limited enrollment token. The server validates the application scope, creates or retrieves the central company by the supplied stable source identity, registers the branch and installation, and returns a revocable installation credential. The token is never stored in the host application's database after enrollment.

## Telemetry

`POST /v1/telemetry` requires the installation credential and `X-Idempotency-Key: event_id`. The server validates company/application/installation scope, applies payload size limits, stores the event once, and returns `{ "accepted": true, "duplicate": false }`. Lost responses are safe to retry.

## Event types

`COMPANY_REGISTER`, `COMPANY_UPDATE`, `BRANCH_REGISTER`, `BRANCH_UPDATE`, `INSTALLATION_REGISTER`, `HEARTBEAT`, `FEEDBACK`, `ERROR`.

## Retry

The local SQLite outbox persists pending events across restarts. Retryable transport errors use exponential backoff with jitter; permanent 4xx validation errors remain recorded with a sanitized error for investigation. Registration events are not silently discarded by queue retention.
