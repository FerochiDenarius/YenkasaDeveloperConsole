from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional


@dataclass(frozen=True)
class TelemetryConfig:
    api_base_url: str
    application_key: str
    application_version: str
    queue_path: Path
    enrollment_token: Optional[str] = None
    heartbeat_interval_seconds: int = 1800
    request_timeout_seconds: float = 30.0
    max_attempts: int = 8
    telemetry_enabled: bool = True
    retry_base_seconds: int = 15
    extra_headers: dict[str, str] = field(default_factory=dict)

    def normalized_url(self) -> str:
        return self.api_base_url.rstrip('/')
