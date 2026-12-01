# YenkasaTelemetrySDK

Reusable offline-first registration and telemetry SDK for Yenkasa applications.

## Protocol

The SDK sends versioned JSON to a central registration API. Customer applications never connect to the Developer Database directly and never receive a Supabase service-role key.

| Endpoint | Purpose |
|---|---|
| `POST /v1/enrollment` | Validate a time-limited enrollment token and issue installation-scoped credentials |
| `POST /v1/telemetry` | Idempotently process company, branch, installation, heartbeat, feedback and error events |

Every event includes `event_id`, `event_type`, `application_key`, `application_version`, `installation_id` and a sanitized payload. The server uses `event_id` as the idempotency key.

## Usage

```python
from pathlib import Path
from yenkasa_telemetry import TelemetryClient, TelemetryConfig, CompanyIdentity

client = TelemetryClient(TelemetryConfig(
    api_base_url="https://your-registration-api.example/v1",
    application_key="yenkasa-builders-stock",
    application_version="0.1.0",
    queue_path=Path("data/telemetry.sqlite"),
    enrollment_token="time-limited-token",
))
client.register_company(CompanyIdentity(source_company_id="1", company_name="Example Supplies"))
client.flush_pending_events()
```

The default file credential store is a restricted-permission fallback for development. Production host applications should provide an OS keychain adapter. Registration and telemetry are asynchronous and never block local business operations.

## Device information helper

`detect_device_information()` is a reusable, shell-free helper for desktop host applications. It returns read-only local activation metadata and a generated installation UUID. Hosts should persist the installation UUID in their own application-data store so it survives restarts, updates and network changes. `DeviceInformation.telemetry_record()` intentionally excludes MAC addresses and local IP addresses; those values remain local unless a separately authorized operational requirement exists.

## Host identity mapping

The current BuildersStock and BusinessSuite applications use integer local company IDs and UUID branch IDs. The SDK therefore carries `source_company_id` and `source_branch_id` separately from the optional central UUIDs. A central UUID is returned after enrollment/registration and must be persisted by the host application; company names are never used as identity keys.

## Validation

```bash
PYTHONPATH=src python -m unittest discover -s tests -v
```

## Privacy

Do not send sales, inventory, payments, database connection strings, passwords, tokens, payment details, screenshots or unredacted stack traces. Only registration metadata, authorized feedback and sanitized diagnostics are supported.
