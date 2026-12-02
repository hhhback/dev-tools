from __future__ import annotations

import asyncio
import json
import threading
import time
from collections.abc import Sequence
from pathlib import Path

import pytest

from wangganam.chat.llm.provider import ChatChunk, ChatMessage, LLMProvider, ToolSpec, Usage
from wangganam.chat.llm.trace import TraceLogger
from wangganam.memory import extract as extract_module
from wangganam.storage.db import connect


class ScriptedExtractProvider(LLMProvider):
    provider_name = "mock"
    model_name = "mock-extract-model"
    role = "extract"

    def __init__(
        self,
        *,
        payloads: list[str] | None = None,
        error: Exception | None = None,
        delay_seconds: float = 0.0,
        started: asyncio.Event | None = None,
    ) -> None:
        self.payloads = list(payloads or [])
        self.error = error
        self.delay_seconds = delay_seconds
        self.started = started
        self.calls = 0

    async def chat(
        self,
        messages: Sequence[ChatMessage],
        *,
        call_kind: str,
        tools: Sequence[ToolSpec] | None = None,
        cache_hint: object | None = None,
        trace_ctx: object | None = None,
        timeout: float = 60.0,
    ):
        del messages, call_kind, tools, cache_hint, trace_ctx, timeout
        self.calls += 1
        if self.started is not None:
            self.started.set()
        if self.delay_seconds:
            await asyncio.sleep(self.delay_seconds)
        if self.error is not None:
            raise self.error

        payload = self.payloads.pop(0)
        yield ChatChunk(delta_text=payload)
        yield ChatChunk(finish=True, usage=Usage(input_tokens=14, output_tokens=7))


@pytest.mark.asyncio
async def test_extract_run_writes_non_empty_profile_row(tmp_path: Path) -> None:
    db_path = tmp_path / "memory.db"
    connection = connect(db_path, role="extract")
    trace_logger = TraceLogger(connection)
    provider = ScriptedExtractProvider(
        payloads=[
            json.dumps(
                {
                    "user_info": [
                        {
                            "label": "experience_level",
                            "code": "beginner",
                            "source_text": "운동은 초보예요",
                        }
                    ],
                    "explicit_preferences": [
                        {
                            "label": "goal",
                            "code": "strength",
                            "source_text": "근력을 늘리고 싶어요",
                        }
                    ],
                    "implicit_preferences": [],
                },
                ensure_ascii=False,
            )
        ]
    )
    try:
        await extract_module.run(
            conn=connection,
            session_id="session-1",
            request_id="request-1",
            source_turn_id="turn-1",
            user_message="저는 초보고 근력을 키우고 싶어요.",
            assistant_text="근력 향상 기준으로 설명드릴게요.",
            provider=provider,
            trace_logger=trace_logger,
        )

        row = connection.execute(
            """
            SELECT user_info, explicit_preferences, implicit_preferences, context_render
            FROM raw_extractions
            WHERE session_id = ? AND source_turn_id = ?
            """,
            ("session-1", "turn-1"),
        ).fetchone()
        assert row is not None
        assert len(json.loads(str(row["user_info"]))) == 1
        assert len(json.loads(str(row["explicit_preferences"]))) == 1
        assert len(json.loads(str(row["implicit_preferences"]))) == 0
        assert "운동 경험은 초급 수준임" in str(row["context_render"])
        assert "근력 향상을 목표로 함" in str(row["context_render"])
    finally:
        connection.close()


@pytest.mark.asyncio
async def test_extract_run_records_error_trace_and_skips_raw_extractions(tmp_path: Path) -> None:
    db_path = tmp_path / "memory.db"
    connection = connect(db_path, role="extract")
    trace_logger = TraceLogger(connection)
    provider = ScriptedExtractProvider(error=RuntimeError("provider boom"))
    try:
        with pytest.raises(extract_module.ExtractAttemptError):
            await extract_module.run(
                conn=connection,
                session_id="session-1",
                request_id="request-1",
                source_turn_id="turn-1",
                user_message="초보예요",
                assistant_text="설명드릴게요.",
                provider=provider,
                trace_logger=trace_logger,
            )

        trace_rows = connection.execute(
            """
            SELECT status
            FROM llm_trace
            WHERE request_id = ?
            ORDER BY attempt
            """,
            ("request-1",),
        ).fetchall()
        extraction_count = connection.execute(
            """
            SELECT COUNT(*)
            FROM raw_extractions
            WHERE session_id = ? AND source_turn_id = ?
            """,
            ("session-1", "turn-1"),
        ).fetchone()[0]

        assert [row["status"] for row in trace_rows] == ["error", "error"]
        assert extraction_count == 0
    finally:
        connection.close()


@pytest.mark.asyncio
async def test_extract_run_is_idempotent_on_session_and_source_turn(tmp_path: Path) -> None:
    db_path = tmp_path / "memory.db"
    connection = connect(db_path, role="extract")
    trace_logger = TraceLogger(connection)
    provider = ScriptedExtractProvider(
        payloads=[
            json.dumps(
                {
                    "user_info": [
                        {
                            "label": "equipment_access",
                            "code": "gym",
                            "source_text": "헬스장 가요",
                        }
                    ],
                    "explicit_preferences": [],
                    "implicit_preferences": [],
                },
                ensure_ascii=False,
            )
        ]
    )
    try:
        await extract_module.run(
            conn=connection,
            session_id="session-1",
            request_id="request-1",
            source_turn_id="turn-1",
            user_message="헬스장 다녀요",
            assistant_text="좋습니다.",
            provider=provider,
            trace_logger=trace_logger,
        )
        await extract_module.run(
            conn=connection,
            session_id="session-1",
            request_id="request-1",
            source_turn_id="turn-1",
            user_message="헬스장 다녀요",
            assistant_text="좋습니다.",
            provider=provider,
            trace_logger=trace_logger,
        )

        row_count = connection.execute(
            """
            SELECT COUNT(*)
            FROM raw_extractions
            WHERE session_id = ? AND source_turn_id = ?
            """,
            ("session-1", "turn-1"),
        ).fetchone()[0]
        trace_count = connection.execute(
            """
            SELECT COUNT(*)
            FROM llm_trace
            WHERE request_id = ?
            """,
            ("request-1",),
        ).fetchone()[0]

        assert provider.calls == 1
        assert row_count == 1
        assert trace_count == 1
    finally:
        connection.close()


@pytest.mark.asyncio
async def test_extract_run_honors_external_cancel_event(tmp_path: Path) -> None:
    db_path = tmp_path / "memory.db"
    connection = connect(db_path, role="extract")
    trace_logger = TraceLogger(connection)
    started = asyncio.Event()
    provider = ScriptedExtractProvider(
        payloads=[
            json.dumps(
                {"user_info": [], "explicit_preferences": [], "implicit_preferences": []},
                ensure_ascii=False,
            )
        ],
        delay_seconds=10.0,
        started=started,
    )
    thread_cancel_event = threading.Event()
    try:
        task = asyncio.create_task(
            extract_module.run(
                conn=connection,
                session_id="session-1",
                request_id="request-1",
                source_turn_id="turn-1",
                user_message="초보예요",
                assistant_text="설명드릴게요.",
                provider=provider,
                trace_logger=trace_logger,
                cancel_event=thread_cancel_event,
            )
        )
        await asyncio.wait_for(started.wait(), timeout=1.0)
        started_at = time.perf_counter()
        thread_cancel_event.set()

        with pytest.raises(asyncio.CancelledError):
            await task

        assert time.perf_counter() - started_at < 1.0
        statuses = [
            row["status"]
            for row in connection.execute(
                """
                SELECT status
                FROM llm_trace
                WHERE request_id = ?
                ORDER BY attempt
                """,
                ("request-1",),
            ).fetchall()
        ]
        raw_count = connection.execute(
            """
            SELECT COUNT(*)
            FROM raw_extractions
            WHERE session_id = ? AND source_turn_id = ?
            """,
            ("session-1", "turn-1"),
        ).fetchone()[0]

        assert statuses == ["cancelled"]
        assert raw_count == 0
    finally:
        connection.close()
