from __future__ import annotations

import sqlite3
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Final

DEFAULT_DB_PATH: Final = Path("data/wangganam.db")
FOREGROUND_BUSY_TIMEOUT_MS: Final = 5000
EXTRACT_BUSY_TIMEOUT_MS: Final = 250
EXTRACT_LOCK_RETRY_SLEEP_SECONDS: Final = 0.5
EXTRACT_LOCK_RETRY_BUDGET_SECONDS: Final = 8.0

class ExtractRetryCancelled(RuntimeError):
    """추출 작업이 취소 신호를 받아 중단되었음을 나타낸다."""


def connect(path: Path, *, role: str) -> sqlite3.Connection:
    if str(path) != ":memory:":
        path.parent.mkdir(parents=True, exist_ok=True)

    connection = sqlite3.connect(str(path), isolation_level=None)
    connection.row_factory = sqlite3.Row

    _configure_connection(connection, role=role)
    apply_migrations(connection)
    return connection


def get_connection(path: Path = DEFAULT_DB_PATH, *, role: str = "chat") -> sqlite3.Connection:
    return connect(path, role=role)


def apply_migrations(connection: sqlite3.Connection) -> None:
    migrations_dir = Path(__file__).with_name("migrations")
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          applied_at TEXT NOT NULL
        )
        """
    )

    applied = {
        row["name"]
        for row in connection.execute("SELECT name FROM schema_migrations ORDER BY name").fetchall()
    }

    for migration_path in sorted(migrations_dir.glob("*.sql")):
        if migration_path.name in applied:
            continue

        migration_sql = migration_path.read_text(encoding="utf-8")
        try:
            escaped_name = migration_path.name.replace("'", "''")
            connection.executescript(
                "\n".join(
                    (
                        "BEGIN IMMEDIATE;",
                        migration_sql,
                        (
                            "INSERT INTO schema_migrations(name, applied_at) "
                            f"VALUES ('{escaped_name}', datetime('now'));"
                        ),
                        "COMMIT;",
                    )
                )
            )
        except Exception:
            if connection.in_transaction:
                connection.execute("ROLLBACK")
            raise


def run_with_extract_retry[T](
    operation: Callable[[], T],
    *,
    cancel_event: threading.Event | None = None,
    monotonic: Callable[[], float] = time.monotonic,
    sleeper: Callable[[float], None] = time.sleep,
) -> T:
    started_at = monotonic()

    while True:
        _raise_if_cancelled(cancel_event)
        try:
            return operation()
        except sqlite3.OperationalError as exc:
            if "database is locked" not in str(exc).lower():
                raise

            elapsed = monotonic() - started_at
            remaining = EXTRACT_LOCK_RETRY_BUDGET_SECONDS - elapsed
            if remaining <= 0:
                raise

            _raise_if_cancelled(cancel_event)
            sleeper(min(EXTRACT_LOCK_RETRY_SLEEP_SECONDS, remaining))


def _configure_connection(connection: sqlite3.Connection, *, role: str) -> None:
    busy_timeout_ms = EXTRACT_BUSY_TIMEOUT_MS if role == "extract" else FOREGROUND_BUSY_TIMEOUT_MS
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA journal_mode = WAL")
    connection.execute("PRAGMA synchronous = NORMAL")
    connection.execute(f"PRAGMA busy_timeout = {busy_timeout_ms}")


def _raise_if_cancelled(cancel_event: threading.Event | None) -> None:
    if cancel_event is not None and cancel_event.is_set():
        raise ExtractRetryCancelled("추출 작업이 취소되었습니다.")
