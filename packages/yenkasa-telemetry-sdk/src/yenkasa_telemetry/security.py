from __future__ import annotations
import base64
import json
import os
from pathlib import Path
from typing import Optional


class CredentialStore:
    def get(self, key: str) -> Optional[str]: raise NotImplementedError
    def set(self, key: str, value: str) -> None: raise NotImplementedError
    def delete(self, key: str) -> None: raise NotImplementedError


class FileCredentialStore(CredentialStore):
    """Minimal fallback store; hosts should replace it with an OS keychain adapter."""
    def __init__(self, path: Path):
        self.path = path

    def _read(self) -> dict[str, str]:
        try: return json.loads(self.path.read_text())
        except (FileNotFoundError, ValueError): return {}

    def get(self, key: str) -> Optional[str]:
        value = self._read().get(key)
        if value is None: return None
        try: return base64.b64decode(value.encode()).decode()
        except Exception: return None

    def set(self, key: str, value: str) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        data = self._read(); data[key] = base64.b64encode(value.encode()).decode()
        self.path.write_text(json.dumps(data)); os.chmod(self.path, 0o600)

    def delete(self, key: str) -> None:
        data = self._read(); data.pop(key, None)
        self.path.write_text(json.dumps(data)); os.chmod(self.path, 0o600)
