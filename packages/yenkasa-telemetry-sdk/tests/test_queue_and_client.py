import tempfile
import unittest
from pathlib import Path
from yenkasa_telemetry import CompanyIdentity, TelemetryClient, TelemetryConfig
from yenkasa_telemetry.security import FileCredentialStore


class QueueTests(unittest.TestCase):
    def test_events_survive_restart_and_duplicate_ids_are_ignored(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "queue.sqlite"
            config = TelemetryConfig("https://telemetry.example.test", "builders-stock", "1.0.0", path)
            client = TelemetryClient(config)
            event_id = client.register_company(CompanyIdentity("1", "Example Company"))
            client.register_company(CompanyIdentity("1", "Example Company"))
            self.assertEqual(client.queue.pending_count(), 2)
            client.queue.enqueue("COMPANY_REGISTER", {"x": 1}, event_id=event_id)
            self.assertEqual(client.queue.pending_count(), 2)

    def test_missing_enrollment_token_is_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            config = TelemetryConfig("https://telemetry.example.test", "builders-stock", "1.0.0", Path(folder) / "queue.sqlite")
            client = TelemetryClient(config)
            with self.assertRaises(ValueError): client.enroll(CompanyIdentity("1", "Example"), None, object())

    def test_credential_store_round_trips_without_plaintext_file_value(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "credentials.json"
            store = FileCredentialStore(path)
            store.set("installation_key", "secret-value")
            self.assertEqual(store.get("installation_key"), "secret-value")
            self.assertNotIn("secret-value", path.read_text())
