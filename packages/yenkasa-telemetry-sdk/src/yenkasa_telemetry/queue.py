from __future__ import annotations
import json
import random
import sqlite3
import time
import uuid
from pathlib import Path
from typing import Any


class EventQueue:
    def __init__(self, path: Path, max_events: int = 10000):
        self.path = path
        self.max_events = max_events
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as db:
            db.execute("""create table if not exists telemetry_outbox (
                event_id text primary key, event_type text not null, payload text not null,
                status text not null default 'PENDING', attempts integer not null default 0,
                next_retry_at real not null default 0, last_error text, created_at text not null
            )""")
            db.execute("create index if not exists telemetry_outbox_ready_idx on telemetry_outbox(status, next_retry_at)")

    def _connect(self): return sqlite3.connect(self.path)

    def enqueue(self, event_type: str, payload: dict[str, Any], event_id: str | None = None) -> str:
        event_id = event_id or str(uuid.uuid4())
        with self._connect() as db:
            db.execute("insert or ignore into telemetry_outbox(event_id,event_type,payload,created_at) values(?,?,?,datetime('now'))", (event_id, event_type, json.dumps(payload)))
            db.execute("delete from telemetry_outbox where event_id in (select event_id from telemetry_outbox where status='SENT' order by created_at asc limit max(0, (select count(*) from telemetry_outbox)-?))", (self.max_events,))
        return event_id

    def ready(self, limit: int = 25) -> list[dict[str, Any]]:
        with self._connect() as db:
            rows = db.execute("select event_id,event_type,payload,attempts from telemetry_outbox where status in ('PENDING','RETRY') and next_retry_at <= ? order by created_at, rowid limit ?", (time.time(), limit)).fetchall()
        return [{"event_id": r[0], "event_type": r[1], "payload": json.loads(r[2]), "attempts": r[3]} for r in rows]

    def mark_sent(self, event_id: str) -> None:
        with self._connect() as db: db.execute("update telemetry_outbox set status='SENT', last_error=null where event_id=?", (event_id,))

    def mark_retry(self, event_id: str, attempts: int, error: str) -> None:
        delay = min(3600, 15 * (2 ** min(attempts, 8))) + random.uniform(0, 5)
        with self._connect() as db: db.execute("update telemetry_outbox set status='RETRY', attempts=?, next_retry_at=?, last_error=? where event_id=?", (attempts + 1, time.time() + delay, error[:500], event_id))

    def mark_permanent(self, event_id: str, attempts: int, error: str) -> None:
        with self._connect() as db: db.execute("update telemetry_outbox set status='PERMANENT', attempts=?, last_error=? where event_id=?", (attempts + 1, error[:500], event_id))

    def pending_count(self) -> int:
        with self._connect() as db:
            return int(
                db.execute(
                    "SELECT COUNT(*) FROM telemetry_outbox WHERE status IN ('PENDING','RETRY')"
                ).fetchone()[0]
            )

    def failed_count(self) -> int:
        with self._connect() as db:
            return int(
                db.execute("SELECT COUNT(*) FROM telemetry_outbox WHERE status='PERMANENT'")
                .fetchone()[0]
            )

    def event_status(self, event_id: str) -> str | None:
        """Return the durable delivery state for one locally queued event."""
        with self._connect() as db:
            row = db.execute(
                "select status from telemetry_outbox where event_id=?",
                (event_id,),
            ).fetchone()
        return str(row[0]) if row else None
