from __future__ import annotations

import hashlib
import sqlite3
from collections.abc import Iterable

from wangganam.storage.canonical import canonicalize_exercise

_REQUIRED_SET_COLUMNS = frozenset(
    {
        "id",
        "session_id",
        "request_id",
        "turn_id",
        "tool_call_id",
        "tool_effect_key",
        "exercise",
        "weight_kg",
        "reps",
        "sets",
        "rpe",
        "notes",
        "ts",
    }
)


def record_set(
    conn: sqlite3.Connection,
    *,
    session_id: str,
    request_id: str,
    turn_id: str,
    tool_call_id: str,
    exercise: str,
    weight: float,
    reps: int,
    sets: int,
    raw_args: str,
    tool_effect_key: str | None = None,
    rpe: float | None = None,
    notes: str | None = None,
) -> int:
    _require_columns(conn, "sets", _REQUIRED_SET_COLUMNS)

    canonical_exercise = canonicalize_exercise(exercise)
    effect_key = tool_effect_key or _default_effect_key("record_set", tool_call_id)

    cursor = conn.execute(
        """
        INSERT INTO sets (
          session_id,
          request_id,
          turn_id,
          tool_call_id,
          tool_effect_key,
          exercise,
          weight_kg,
          reps,
          sets,
          rpe,
          notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(session_id, request_id, tool_effect_key) DO NOTHING
        """,
        (
            session_id,
            request_id,
            turn_id,
            tool_call_id,
            effect_key,
            canonical_exercise,
            float(weight),
            int(reps),
            int(sets),
            rpe,
            notes,
        ),
    )

    if cursor.rowcount == 1:
        row_id = cursor.lastrowid
        if row_id is None:
            raise RuntimeError("sets insert completed without a row id")
        return int(row_id)

    existing = conn.execute(
        """
        SELECT id
        FROM sets
        WHERE session_id = ? AND request_id = ? AND tool_effect_key = ?
        """,
        (session_id, request_id, effect_key),
    ).fetchone()
    if existing is None:
        raise RuntimeError("sets idempotent lookup failed after conflict")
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


__all__ = ["record_set"]
