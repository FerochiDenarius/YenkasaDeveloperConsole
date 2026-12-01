from __future__ import annotations
import base64
import uuid
from typing import Any
from .configuration import TelemetryConfig
from .models import CompanyIdentity, BranchIdentity, InstallationIdentity, FeedbackEvent, FeedbackMessage, FeedbackAttachment, ErrorEvent, model_dict, utc_now
from .queue import EventQueue
from .security import CredentialStore, FileCredentialStore
from .transport import Transport
from .exceptions import TelemetryPermanentError


class TelemetryClient:
    def __init__(self, config: TelemetryConfig, credential_store: CredentialStore | None = None):
        self.config = config
        self.queue = EventQueue(config.queue_path)
        self.credentials = credential_store or FileCredentialStore(config.queue_path.with_name("credentials.json"))
        self.transport = Transport(config.normalized_url(), config.request_timeout_seconds, config.extra_headers)
        self.installation_key = self.credentials.get("installation_key")
        self.installation_id = self.credentials.get("installation_id")
        self._refresh_transport_auth()

    def _refresh_transport_auth(self) -> None:
        if self.installation_key:
            self.transport.headers["authorization"] = f"Bearer {self.installation_key}"

    def enroll(self, company: CompanyIdentity, branch: BranchIdentity | None, installation: InstallationIdentity) -> dict[str, Any]:
        if not self.config.enrollment_token: raise ValueError("enrollment_token is required for initial enrollment")
        payload = {"application_key": self.config.application_key, "application_version": self.config.application_version, "enrollment_token": self.config.enrollment_token, "company": model_dict(company), "branch": model_dict(branch) if branch else None, "installation": model_dict(installation)}
        result = self.transport.post("/v1/enrollment", payload, installation.installation_id)
        if result.get("installation_key"):
            self.credentials.set("installation_key", result["installation_key"])
            self.installation_key = result["installation_key"]
            self.installation_id = installation.installation_id
            self.credentials.set("installation_id", self.installation_id)
            self._refresh_transport_auth()
        return result

    def _queue(self, event_type: str, payload: dict[str, Any], event_id: str | None = None) -> str:
        installation_id = self.installation_id or payload.get("installation_id")
        if installation_id and not self.installation_id:
            self.installation_id = str(installation_id)
            self.credentials.set("installation_id", self.installation_id)
        return self.queue.enqueue(
            event_type,
            {
                "application_key": self.config.application_key,
                "application_version": self.config.application_version,
                "installation_id": installation_id,
                "payload": payload,
                "created_at": utc_now(),
            },
            event_id,
        )

    def register_company(self, company: CompanyIdentity) -> str: return self._queue("COMPANY_REGISTER", model_dict(company))
    def update_company(self, company: CompanyIdentity) -> str: return self._queue("COMPANY_UPDATE", model_dict(company))
    def register_branch(self, branch: BranchIdentity) -> str: return self._queue("BRANCH_REGISTER", model_dict(branch))
    def update_branch(self, branch: BranchIdentity) -> str: return self._queue("BRANCH_UPDATE", model_dict(branch))
    def register_installation(self, installation: InstallationIdentity) -> str: return self._queue("INSTALLATION_REGISTER", model_dict(installation))
    def send_heartbeat(self, installation: InstallationIdentity, health: str = "OK") -> str: return self._queue("HEARTBEAT", {**model_dict(installation), "health": health, "received_at": utc_now()})
    def submit_feedback(self, event: FeedbackEvent) -> str:
        source_event_id = event.source_event_id or str(uuid.uuid4())
        return self._queue("FEEDBACK", {**model_dict(event), "source_event_id": source_event_id}, source_event_id)
    def submit_bug_report(self, event: FeedbackEvent) -> str:
        source_event_id = event.source_event_id or str(uuid.uuid4())
        return self._queue("FEEDBACK", {**model_dict(event), "category": "BUG", "source_event_id": source_event_id}, source_event_id)
    def submit_feature_request(self, event: FeedbackEvent) -> str:
        source_event_id = event.source_event_id or str(uuid.uuid4())
        return self._queue("FEEDBACK", {**model_dict(event), "category": "FEATURE_REQUEST", "source_event_id": source_event_id}, source_event_id)
    def reply_to_feedback(self, message: FeedbackMessage) -> str: return self._queue("FEEDBACK_REPLY", model_dict(message), message.source_event_id)
    def acknowledge_response(self, message_id: str, recipient_id: str) -> str: return self._queue("FEEDBACK_ACKNOWLEDGE", {"message_id": message_id, "recipient_id": recipient_id})
    def upload_feedback_attachment(self, attachment: FeedbackAttachment) -> str:
        if attachment.content_type not in {"image/png", "image/jpeg", "image/webp"}:
            raise ValueError("Only PNG, JPEG and WebP attachments are supported")
        if not attachment.data or len(attachment.data) > 5 * 1024 * 1024:
            raise ValueError("Feedback attachments must be between 1 byte and 5 MB")
        return self._queue("FEEDBACK_ATTACHMENT", {"report_id": attachment.report_id, "file_name": attachment.file_name, "content_type": attachment.content_type, "data_base64": base64.b64encode(attachment.data).decode()})
    def fetch_feedback_responses(self, report_id: str) -> str:
        """Queue a response refresh marker for the host application's sync adapter."""
        return self._queue("FEEDBACK_SYNC", {"report_id": report_id})
    def fetch_feedback(self, reporting_user_id: str, report_id: str | None = None) -> dict[str, Any]:
        """Fetch only the authenticated user's feedback conversations for this installation."""
        if not self.installation_key:
            return {"reports": []}
        request_id = str(uuid.uuid4())
        return self.transport.post("/v1/feedback", {
            "event_id": request_id,
            "event_type": "FEEDBACK_SYNC",
            "payload": {"reporting_user_id": reporting_user_id, "report_id": report_id},
        }, request_id)
    def synchronize_feedback(self) -> int: return self.flush_pending_events()
    def report_error(self, event: ErrorEvent) -> str: return self._queue("ERROR", model_dict(event))
    def event_status(self, event_id: str) -> str | None: return self.queue.event_status(event_id)
    def pending_event_count(self) -> int: return self.queue.pending_count()
    def failed_event_count(self) -> int: return self.queue.failed_count()

    def flush_pending_events(self, limit: int = 25) -> int:
        if not self.config.telemetry_enabled or not self.installation_key: return 0
        sent = 0
        for event in self.queue.ready(limit):
            try:
                event_type = event["event_type"]
                endpoint = "/v1/feedback" if event_type.startswith("FEEDBACK") else "/v1/telemetry"
                self.transport.post(endpoint, {"event_id": event["event_id"], "event_type": event_type, "payload": event["payload"]}, event["event_id"])
                self.queue.mark_sent(event["event_id"]); sent += 1
            except TelemetryPermanentError as error:
                self.queue.mark_permanent(event["event_id"], event["attempts"], f"permanent: {error}")
            except Exception as error:
                self.queue.mark_retry(event["event_id"], event["attempts"], str(error))
        return sent
