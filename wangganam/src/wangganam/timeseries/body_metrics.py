from __future__ import annotations

import hashlib
import sqlite3
from collections.abc import Iterable

_REQUIRED_BODY_METRIC_COLUMNS = frozenset(
    {
        "id",
        "session_id",
        "request_id",
        "turn_id",
        "tool_call_id",
        "tool_effect_key",
        "metric",
        "value",
        "ts",
    }
)


def record_body_metric(
    conn: sqlite3.Connection,
    *,
    session_id: str,
    request_id: str,
    turn_id: str,
    tool_call_id: str,
    kind: str,
    value_kg_or_pct: float,
    raw_args: str,
    tool_effect_key: str | None = None,
) -> int:
    _require_columns(conn, "body_metrics", _REQUIRED_BODY_METRIC_COLUMNS)

    effect_key = tool_effect_key or _default_effect_key("record_body_metric", tool_call_id)

    cursor = conn.execute(
        """
        INSERT INTO body_metrics (
          session_id,
          request_id,
          turn_id,
          tool_call_id,
          tool_effect_key,
          metric,
          value
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(session_id, request_id, tool_effect_key) DO NOTHING
        """,
        (
            session_id,
            request_id,
            turn_id,
            tool_call_id,
            effect_key,
            kind,
            float(value_kg_or_pct),
        ),
    )

    if cursor.rowcount == 1:
        row_id = cursor.lastrowid
        if row_id is None:
            raise RuntimeError("body_metrics insert completed without a row id")
        return int(row_id)

    existing = conn.execute(
        """
        SELECT id
        FROM body_metrics
        WHERE session_id = ? AND request_id = ? AND tool_effect_key = ?
        """,
        (session_id, request_id, effect_key),
    ).fetchone()
    if existing is None:
        raise RuntimeError("body_metrics idempotent lookup failed after conflict")
    return int(existing["id"])


def _default_effect_key(tool_name: str, tool_call_id: str) -> str:
    material = f"{tool_name}:{tool_call_id}".encode()
    return hashlib.sha256(material).hexdigest()


def _require_columns(
    conn: sqlite3.Connection, table_name: str, required_columns: Iterable[str]
) -> None:
    found_columns = {
        str(row["name"])
        for row in conn.execute(f"PRAGMA table_info({table_name})").fetchall()
    }
    missing_columns = set(required_columns) - found_columns
    if missing_columns:
        missing = ", ".join(sorted(missing_columns))
        raise RuntimeError(f"{table_name} table is missing required columns: {missing}")


__all__ = ["record_body_metric"]
