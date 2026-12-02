from __future__ import annotations

import json
import sqlite3
from pathlib import Path

from wangganam.chat.llm.provider import ToolCall
from wangganam.chat.tools import MULTI_TOOL_LIMIT_MESSAGE, dispatch_tool
from wangganam.storage.db import connect


def test_dispatch_tool_persists_set_and_journals_tool_messages(tmp_path: Path) -> None:
    conn = connect(tmp_path / "tool-dispatch.db", role="chat")
    try:
        _insert_chat_turn(conn, user_message="오늘 벤치 80에 8개 3세트 했어")

        result = dispatch_tool(
            ToolCall(
                id="call-1",
                name="record_set",
                arguments_json=json.dumps(
                    {"exercise": "벤치", "weight": 80, "reps": 8, "sets": 3},
                    ensure_ascii=False,
                ),
            ),
            conn=conn,
            session_id="session-1",
            request_id="request-1",
            turn_id="turn-1",
        )

        logged_set = conn.execute(
            """
            SELECT exercise, weight_kg, reps, sets
            FROM sets
            WHERE session_id = 'session-1' AND request_id = 'request-1'
            """
        ).fetchone()
        turn_row = conn.execute(
            """
            SELECT state, tool_messages
            FROM chat_turns
            WHERE session_id = 'session-1' AND request_id = 'request-1' AND turn_id = 'turn-1'
            """
        ).fetchone()
    finally:
        conn.close()

    assert not result.is_error
    assert logged_set is not None
    assert logged_set["exercise"] == "벤치프레스"
    assert logged_set["weight_kg"] == 80.0
    assert logged_set["reps"] == 8
    assert logged_set["sets"] == 3

    assert turn_row is not None
    assert turn_row["state"] == "tools_ready"
    journal = json.loads(turn_row["tool_messages"])
    assert journal["dropped_tool_calls"] == 0
    assert len(journal["entries"]) == 2
    assert journal["entries"][0]["role"] == "assistant"
    assert journal["entries"][0]["tool_call_id"] == "call-1"
    assert journal["entries"][0]["name"] == "record_set"
    assert json.loads(journal["entries"][0]["arguments_json"]) == {
        "exercise": "벤치",
        "weight": 80,
        "reps": 8,
        "sets": 3,
    }
    assert journal["entries"][0]["result_text"] is None
    assert journal["entries"][1]["role"] == "tool"
    assert journal["entries"][1]["tool_call_id"] == "call-1"
    assert journal["entries"][1]["name"] == "record_set"
    assert journal["entries"][1]["result_text"] == result.result_text


def test_dispatch_tool_drops_second_tool_call_and_counts_it(tmp_path: Path) -> None:
    conn = connect(tmp_path / "tool-batch.db", role="chat")
    try:
        _insert_chat_turn(conn, user_message="오늘 벤치랑 스쿼트 했어")

        first_result = dispatch_tool(
            ToolCall(
                id="call-1",
                name="record_set",
                arguments_json=json.dumps(
                    {"exercise": "벤치", "weight": 80, "reps": 8, "sets": 3},
                    ensure_ascii=False,
                ),
            ),
            conn=conn,
            session_id="session-1",
            request_id="request-1",
            turn_id="turn-1",
        )
        second_result = dispatch_tool(
            ToolCall(
                id="call-2",
                name="record_set",
                arguments_json=json.dumps(
                    {"exercise": "백스쿼트", "weight": 100, "reps": 5, "sets": 3},
                    ensure_ascii=False,
                ),
            ),
            conn=conn,
            session_id="session-1",
            request_id="request-1",
            turn_id="turn-1",
        )

        set_count = conn.execute("SELECT COUNT(*) FROM sets").fetchone()[0]
        turn_row = conn.execute(
            """
            SELECT tool_messages
            FROM chat_turns
            WHERE session_id = 'session-1' AND request_id = 'request-1' AND turn_id = 'turn-1'
            """
        ).fetchone()
    finally:
        conn.close()

    assert not first_result.is_error
    assert second_result.is_error
    assert second_result.dropped_tool_calls == 1
    assert MULTI_TOOL_LIMIT_MESSAGE in second_result.result_text
    assert set_count == 1

    assert turn_row is not None
    journal = json.loads(turn_row["tool_messages"])
    assert journal["dropped_tool_calls"] == 1
    assert len(journal["entries"]) == 2
    assert {entry["tool_call_id"] for entry in journal["entries"]} == {"call-1"}


def test_dispatch_tool_returns_validation_error_without_db_write(tmp_path: Path) -> None:
    conn = connect(tmp_path / "tool-validation.db", role="chat")
    try:
        _insert_chat_turn(conn, user_message="오늘 벤치 했어")

        result = dispatch_tool(
            ToolCall(
                id="call-1",
                name="record_set",
                arguments_json=json.dumps(
                    {"exercise": "벤치", "weight": -10, "reps": 8, "sets": 3},
                    ensure_ascii=False,
                ),
            ),
            conn=conn,
            session_id="session-1",
            request_id="request-1",
            turn_id="turn-1",
        )

        set_count = conn.execute("SELECT COUNT(*) FROM sets").fetchone()[0]
        turn_row = conn.execute(
            """
            SELECT state, tool_messages
            FROM chat_turns
            WHERE session_id = 'session-1' AND request_id = 'request-1' AND turn_id = 'turn-1'
            """
        ).fetchone()
    finally:
        conn.close()

    assert result.is_error
    assert "도구 인자 검증에 실패했습니다" in result.result_text
    assert set_count == 0
    assert turn_row is not None
    assert turn_row["state"] == "started"
    assert json.loads(turn_row["tool_messages"]) == {
        "schema_version": 1,
        "entries": [],
        "dropped_tool_calls": 0,
    }


def _insert_chat_turn(conn: sqlite3.Connection, *, user_message: str) -> None:
    conn.execute(
        """
        INSERT INTO chat_turns (
          session_id,
          request_id,
          turn_id,
          user_message,
          state
        ) VALUES (?, ?, ?, ?, 'started')
        """,
        ("session-1", "request-1", "turn-1", user_message),
    )
