from __future__ import annotations
import json
import urllib.error
import urllib.request
from typing import Any
from .exceptions import TelemetryPermanentError, TelemetryTransportError


class Transport:
    def __init__(self, base_url: str, timeout: float, headers: dict[str, str] | None = None):
        self.base_url = base_url.rstrip('/'); self.timeout = timeout; self.headers = headers or {}

    def post(self, path: str, payload: dict[str, Any], idempotency_key: str) -> dict[str, Any]:
        request = urllib.request.Request(f"{self.base_url}{path}", data=json.dumps(payload).encode(), method="POST", headers={"content-type": "application/json", "x-idempotency-key": idempotency_key, **self.headers})
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                return json.loads(response.read().decode() or "{}")
        except urllib.error.HTTPError as error:
            body = error.read().decode(errors="replace")[:500]
            message = body or f"HTTP {error.code}"
            if 400 <= error.code < 500 and error.code not in (408, 429):
                raise TelemetryPermanentError(message)
            raise TelemetryTransportError(message)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            raise TelemetryTransportError(str(error))
