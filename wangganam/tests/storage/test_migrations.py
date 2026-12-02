from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from wangganam.chat.llm.trace import TraceContext, TraceLogger
from wangganam.storage.db import apply_migrations, connect


def test_apply_migrations_creates_all_tables_and_indexes() -> None:
    connection = sqlite3.connect(":memory:", isolation_level=None)
    connection.row_factory = sqlite3.Row

    apply_migrations(connection)

    object_names = {
        row["name"]
        for row in connection.execute(
            """
            SELECT name
            FROM sqlite_master
            WHERE type IN ('table', 'index', 'trigger')
            """
        ).fetchall()
    }

    assert {
        "schema_migrations",
        "sets",
        "body_metrics",
        "notes",
        "hierarchy",
        "chat_turns",
        "llm_trace",
        "raw_extractions",
        "knowledge_chapter",
        "knowledge_chapter_fts",
        "knowledge_chapter_ai",
        "knowledge_chapter_ad",
        "idx_raw_extractions_session_ts",
        "idx_chat_turns_session_state",
        "idx_llm_trace_session_turn_ts",
        "idx_llm_trace_request_kind_attempt",
    }.issubset(object_names)


def test_connect_enables_foreign_keys_wal_and_applies_migrations(tmp_path: Path) -> None:
    database_path = tmp_path / "wangganam.db"

    connection = connect(database_path, role="chat")
    try:
        assert connection.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        assert connection.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
        assert connection.execute("PRAGMA busy_timeout").fetchone()[0] == 5000
        assert (
            connection.execute(
                "SELECT COUNT(*) FROM schema_migrations WHERE name = '001_init.sql'"
            ).fetchone()[0]
            == 1
        )
    finally:
        connection.close()


def test_trace_unique_index_rejects_duplicate_attempts(tmp_path: Path) -> None:
    connection = connect(tmp_path / "trace.db", role="chat")
    try:
        payload = (
            "session-1",
            "turn-1",
            "request-1",
            "openai",
            "model-1",
            "chat",
            "chat_primary",
            1,
            0,
            0,
            0,
            None,
            1000,
            "ok",
            None,
        )
        connection.execute(
            """
            INSERT INTO llm_trace (
              session_id, turn_id, request_id, provider, model, role, call_kind, attempt,
              input_tokens, output_tokens, latency_ms, first_token_ms, timeout_ms, status, error
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            payload,
        )

        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                """
                INSERT INTO llm_trace (
                  session_id, turn_id, request_id, provider, model, role, call_kind, attempt,
                  input_tokens, output_tokens, latency_ms, first_token_ms, timeout_ms, status, error
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                payload,
            )
    finally:
        connection.close()


def test_trace_logger_allocates_monotonic_attempts_across_resume(tmp_path: Path) -> None:
    connection = connect(tmp_path / "logger.db", role="chat")
    logger = TraceLogger(connection)
    trace = TraceContext(
        session_id="session-1",
        turn_id="turn-1",
        request_id="request-1",
        provider="openai",
        model="model-1",
        role="chat",
        call_kind="chat_tool_followup",
    )
    try:
        first_attempt = logger.begin_attempt(trace, timeout_ms=1000)
        logger.finalize_attempt(first_attempt.row_id, status="error", latency_ms=10, error="boom")

        second_attempt = logger.begin_attempt(trace, timeout_ms=1000)
        logger.finalize_attempt(second_attempt.row_id, status="ok", latency_ms=20)

        assert int(first_attempt) == 1
        assert int(second_attempt) == 2
        attempts = [
            row["attempt"]
            for row in connection.execute(
                """
                SELECT attempt
                FROM llm_trace
                WHERE request_id = ? AND call_kind = ?
                ORDER BY attempt
                """,
                (trace.request_id, trace.call_kind),
            ).fetchall()
        ]
        assert attempts == [1, 2]
    finally:
        connection.close()
