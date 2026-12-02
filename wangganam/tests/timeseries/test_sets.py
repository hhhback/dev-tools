from __future__ import annotations

from pathlib import Path

from wangganam.storage.db import connect
from wangganam.timeseries.sets import record_set


def test_record_set_inserts_expected_row(tmp_path: Path) -> None:
    conn = connect(tmp_path / "sets.db", role="chat")
    try:
        row_id = record_set(
            conn,
            session_id="session-1",
            request_id="request-1",
            turn_id="turn-1",
            tool_call_id="tool-1",
            exercise="벤치프레스",
            weight=80.0,
            reps=8,
            sets=3,
            raw_args='{"exercise":"벤치프레스","weight":80,"reps":8,"sets":3}',
        )

        row = conn.execute(
            """
            SELECT
              id,
              session_id,
              request_id,
              turn_id,
              tool_call_id,
              exercise,
              weight_kg,
              reps,
              sets
            FROM sets
            WHERE id = ?
            """,
            (row_id,),
        ).fetchone()
    finally:
        conn.close()

    assert row is not None
    assert row["id"] == row_id
    assert row["session_id"] == "session-1"
    assert row["request_id"] == "request-1"
    assert row["turn_id"] == "turn-1"
    assert row["tool_call_id"] == "tool-1"
    assert row["exercise"] == "벤치프레스"
    assert row["weight_kg"] == 80.0
    assert row["reps"] == 8
    assert row["sets"] == 3


def test_record_set_is_idempotent_for_duplicate_tool_call_id(tmp_path: Path) -> None:
    conn = connect(tmp_path / "sets-idempotent.db", role="chat")
    try:
        first_row_id = record_set(
            conn,
            session_id="session-1",
            request_id="request-1",
            turn_id="turn-1",
            tool_call_id="tool-1",
            exercise="벤치프레스",
            weight=80.0,
            reps=8,
            sets=3,
            raw_args='{"exercise":"벤치프레스","weight":80,"reps":8,"sets":3}',
        )
        second_row_id = record_set(
            conn,
            session_id="session-1",
            request_id="request-1",
            turn_id="turn-1",
            tool_call_id="tool-1",
            exercise="벤치프레스",
            weight=80.0,
            reps=8,
            sets=3,
            raw_args='{"exercise":"벤치프레스","weight":80,"reps":8,"sets":3}',
        )
        total_rows = conn.execute("SELECT COUNT(*) FROM sets").fetchone()[0]
    finally:
        conn.close()

    assert first_row_id == second_row_id
    assert total_rows == 1


def test_record_set_normalizes_exercise_alias_to_korean_canonical_name(tmp_path: Path) -> None:
    conn = connect(tmp_path / "sets-canonical.db", role="chat")
    try:
        row_id = record_set(
            conn,
            session_id="session-1",
            request_id="request-1",
            turn_id="turn-1",
            tool_call_id="tool-1",
            exercise="벤치",
            weight=80.0,
            reps=8,
            sets=3,
            raw_args='{"exercise":"벤치","weight":80,"reps":8,"sets":3}',
        )
        row = conn.execute("SELECT exercise FROM sets WHERE id = ?", (row_id,)).fetchone()
    finally:
        conn.close()

    assert row is not None
    assert row["exercise"] == "벤치프레스"
