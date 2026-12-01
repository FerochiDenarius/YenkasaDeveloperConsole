import io
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest.mock import patch

from yenkasa_telemetry import (
    BranchIdentity,
    CompanyIdentity,
    InstallationIdentity,
    TelemetryClient,
    TelemetryConfig,
)
from yenkasa_telemetry.exceptions import TelemetryPermanentError, TelemetryTransportError
from yenkasa_telemetry.security import FileCredentialStore
from yenkasa_telemetry.transport import Transport


class SdkRegressionTests(unittest.TestCase):
    def _config(self, folder: str, *, enabled: bool = True) -> TelemetryConfig:
        return TelemetryConfig(
            api_base_url="https://telemetry.example.test",
            application_key="yenkasa-test-app",
            application_version="1.0.0",
            queue_path=Path(folder) / "outbox.sqlite",
            enrollment_token="test-enrollment-token",
            telemetry_enabled=enabled,
        )

    def test_enrollment_keeps_branch_optional_and_persists_installation_identity(self):
        with tempfile.TemporaryDirectory() as folder:
            client = TelemetryClient(self._config(folder))
            calls = []

            class FakeTransport:
                headers = {}

                def post(self, path, payload, _request_id):
                    calls.append((path, payload))
                    return {"installation_key": "issued-installation-credential"}

            client.transport = FakeTransport()
            installation = InstallationIdentity(
                installation_id="stable-installation-id", platform="macos"
            )
            result = client.enroll(
                CompanyIdentity("company-1", "Example School"), None, installation
            )

            self.assertEqual(result["installation_key"], "issued-installation-credential")
            self.assertIsNone(calls[0][1]["branch"])
            self.assertEqual(client.installation_id, "stable-installation-id")
            restarted = TelemetryClient(self._config(folder))
            self.assertEqual(restarted.installation_key, "issued-installation-credential")
            self.assertEqual(restarted.installation_id, "stable-installation-id")

    def test_existing_credential_backfills_missing_installation_id(self):
        with tempfile.TemporaryDirectory() as folder:
            config = self._config(folder)
            credentials = FileCredentialStore(config.queue_path.with_name("credentials.json"))
            credentials.set("installation_key", "existing-installation-credential")
            client = TelemetryClient(config, credential_store=credentials)
            self.assertIsNone(client.installation_id)

            event_id = client.register_installation(
                InstallationIdentity(
                    installation_id="existing-local-installation-id", platform="windows"
                )
            )
            event = client.queue.ready()[0]

            self.assertEqual(event["event_id"], event_id)
            self.assertEqual(event["payload"]["installation_id"], "existing-local-installation-id")
            self.assertEqual(client.installation_id, "existing-local-installation-id")
            restarted = TelemetryClient(config)
            self.assertEqual(restarted.installation_key, "existing-installation-credential")
            self.assertEqual(restarted.installation_id, "existing-local-installation-id")

    def test_shared_branch_events_remain_associated_with_the_company(self):
        with tempfile.TemporaryDirectory() as folder:
            client = TelemetryClient(self._config(folder))
            event_id = client.register_branch(
                BranchIdentity("branch-1", "MAIN", "Main Campus")
            )
            event = client.queue.ready()[0]
            self.assertEqual(event["event_id"], event_id)
            self.assertEqual(event["payload"]["payload"]["source_branch_id"], "branch-1")

    def test_http_retryable_statuses_raise_transport_error(self):
        for status in (408, 429, 500, 503):
            error = urllib.error.HTTPError(
                "https://telemetry.example.test/v1/telemetry",
                status,
                "retryable",
                {},
                io.BytesIO(b"temporary service failure"),
            )
            with self.subTest(status=status), patch(
                "urllib.request.urlopen", side_effect=error
            ), self.assertRaises(TelemetryTransportError):
                Transport("https://telemetry.example.test", 2).post(
                    "/v1/telemetry", {"event_id": "event-1"}, "event-1"
                )

    def test_permanent_client_error_is_not_retried(self):
        error = urllib.error.HTTPError(
            "https://telemetry.example.test/v1/telemetry",
            400,
            "invalid payload",
            {},
            io.BytesIO(b"invalid payload"),
        )
        with patch("urllib.request.urlopen", side_effect=error), self.assertRaises(
            TelemetryPermanentError
        ):
            Transport("https://telemetry.example.test", 2).post(
                "/v1/telemetry", {"event_id": "event-1"}, "event-1"
            )

    def test_retryable_failure_keeps_event_in_the_local_outbox(self):
        with tempfile.TemporaryDirectory() as folder:
            config = self._config(folder)
            credentials = FileCredentialStore(config.queue_path.with_name("credentials.json"))
            credentials.set("installation_key", "valid-installation-credential")
            credentials.set("installation_id", "stable-installation-id")
            client = TelemetryClient(config, credential_store=credentials)
            event_id = client.register_company(CompanyIdentity("1", "Example"))

            class FailingTransport:
                headers = {}

                def post(self, *_args):
                    raise TelemetryTransportError("temporary outage")

            client.transport = FailingTransport()
            self.assertEqual(client.flush_pending_events(), 0)
            self.assertEqual(client.event_status(event_id), "RETRY")
            self.assertEqual(client.pending_event_count(), 1)
            self.assertEqual(client.failed_event_count(), 0)

    def test_permanent_failure_is_retained_and_counted_separately(self):
        with tempfile.TemporaryDirectory() as folder:
            config = self._config(folder)
            credentials = FileCredentialStore(config.queue_path.with_name("credentials.json"))
            credentials.set("installation_key", "valid-installation-credential")
            client = TelemetryClient(config, credential_store=credentials)
            event_id = client.register_company(CompanyIdentity("1", "Example"))

            class RejectingTransport:
                headers = {}

                def post(self, *_args):
                    raise TelemetryPermanentError("invalid payload")

            client.transport = RejectingTransport()
            self.assertEqual(client.flush_pending_events(), 0)
            self.assertEqual(client.event_status(event_id), "PERMANENT")
            self.assertEqual(client.pending_event_count(), 0)
            self.assertEqual(client.failed_event_count(), 1)


if __name__ == "__main__":
    unittest.main()
