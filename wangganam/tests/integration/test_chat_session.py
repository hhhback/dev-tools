from __future__ import annotations

import json
from collections.abc import Sequence
from pathlib import Path

import pytest

from wangganam.chat.llm.provider import (
    ChatChunk,
    ChatMessage,
    LLMProvider,
    ToolCall,
    ToolSpec,
    Usage,
)
from wangganam.chat.session import ChatSession, SSEChunk
from wangganam.storage.db import connect


class ScriptedProvider(LLMProvider):
    provider_name = "mock"
    model_name = "mock-model"
    role = "chat"

    def __init__(self, scripted_chunks: dict[str, list[list[ChatChunk]]]) -> None:
        self.scripted_chunks = {
            key: [list(chunks) for chunks in chunk_sets]
            for key, chunk_sets in scripted_chunks.items()
        }
        self.calls: list[tuple[str, list[ChatMessage]]] = []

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
        del tools, cache_hint, trace_ctx, timeout
        self.calls.append((call_kind, [message.model_copy(deep=True) for message in messages]))
        chunk_sets = self.scripted_chunks.get(call_kind)
        if not chunk_sets:
            raise AssertionError(f"unexpected provider call: {call_kind}")
        for chunk in chunk_sets.pop(0):
            yield chunk


@pytest.fixture()
def tier1_corpus(tmp_path: Path) -> str:
    _write_knowledge_fixture(tmp_path)
    return "\n\n".join(
        [
            "방법론 본문",
            "2분할 루틴",
            "3분할 루틴",
            "무분할 루틴",
            "상급자 루틴",
            "챕터 요약",
        ]
    )


@pytest.mark.asyncio
async def test_try_begin_turn_returns_new_and_resume(tmp_path: Path, tier1_corpus: str) -> None:
    provider = ScriptedProvider({})
    session = ChatSession(
        provider=provider,
        db_path=tmp_path / "chat.db",
        tier1_corpus=tier1_corpus,
        session_id="session-1",
    )

    fresh = await session.try_begin_turn("request-new")
    assert fresh is not None
    assert fresh.mode == "new"
    await session.release_turn(fresh.request_id, fresh.turn_id)

    connection = connect(tmp_path / "chat.db", role="chat")
    try:
        connection.execute(
            """
            INSERT INTO chat_turns (session_id, request_id, turn_id, user_message, state)
            VALUES (?, ?, ?, ?, 'tools_ready')
            """,
            ("session-1", "request-resume", "turn-existing", "재시도할 질문"),
        )
    finally:
        connection.close()

    resumed = await session.try_begin_turn("request-resume")
    assert resumed is not None
    assert resumed.mode == "resume"
    assert resumed.turn_id == "turn-existing"


@pytest.mark.asyncio
async def test_release_turn_checks_ownership(tmp_path: Path, tier1_corpus: str) -> None:
    provider = ScriptedProvider({})
    session = ChatSession(
        provider=provider,
        db_path=tmp_path / "chat.db",
        tier1_corpus=tier1_corpus,
        session_id="session-1",
    )

    handle = await session.try_begin_turn("request-1")
    assert handle is not None

    await session.release_turn("other-request", "other-turn")
    assert session.active_request_id == "request-1"
    assert session.active_turn_id == handle.turn_id

    await session.release_turn(handle.request_id, handle.turn_id)
    assert session.active_request_id is None
    assert session.active_turn_id is None


@pytest.mark.asyncio
async def test_send_streams_tool_turn_end_to_end(tmp_path: Path, tier1_corpus: str) -> None:
    provider = ScriptedProvider(
        {
            "chat_primary": [
                [
                    ChatChunk(
                        tool_calls=[
                            ToolCall(
                                id="tool-1",
                                name="record_set",
                                arguments_json=json.dumps(
                                    {"exercise": "벤치", "weight": 80, "reps": 8, "sets": 3},
                                    ensure_ascii=False,
                                ),
                            )
                        ]
                    ),
                    ChatChunk(finish=True, usage=Usage(input_tokens=10, output_tokens=5)),
                ]
            ],
            "chat_tool_followup": [
                [
                    ChatChunk(delta_text="세트 기록을 마쳤습니다."),
                    ChatChunk(finish=True, usage=Usage(input_tokens=8, output_tokens=6)),
                ]
            ],
        }
    )
    session = ChatSession(
        provider=provider,
        db_path=tmp_path / "chat.db",
        tier1_corpus=tier1_corpus,
        session_id="session-1",
    )

    handle = await session.try_begin_turn("request-1")
    assert handle is not None

    events = [
        chunk
        async for chunk in session.send(
            "오늘 벤치 80에 8개 3세트 했어",
            "request-1",
            turn_id=handle.turn_id,
            mode=handle.mode,
        )
    ]

    assert [event.event for event in events] == ["meta", "chunk", "finish"]
    assert _chunk_text(events[1]) == "세트 기록을 마쳤습니다."

    connection = connect(tmp_path / "chat.db", role="chat")
    try:
        logged_set = connection.execute(
            """
            SELECT exercise, weight_kg, reps, sets
            FROM sets
            WHERE session_id = 'session-1' AND request_id = 'request-1'
            """
        ).fetchone()
        turn_row = connection.execute(
            """
            SELECT state, assistant_text
            FROM chat_turns
            WHERE session_id = 'session-1' AND request_id = 'request-1'
            """
        ).fetchone()
        trace_rows = connection.execute(
            """
            SELECT call_kind, status
            FROM llm_trace
            WHERE session_id = 'session-1' AND request_id = 'request-1'
            ORDER BY call_kind
            """
        ).fetchall()
    finally:
        connection.close()

    assert logged_set is not None
    assert logged_set["exercise"] == "벤치프레스"
    assert logged_set["weight_kg"] == 80.0
    assert logged_set["reps"] == 8
    assert logged_set["sets"] == 3
    assert turn_row is not None
    assert turn_row["state"] == "finished"
    assert turn_row["assistant_text"] == "세트 기록을 마쳤습니다."
    assert [(row["call_kind"], row["status"]) for row in trace_rows] == [
        ("chat_primary", "ok"),
        ("chat_tool_followup", "ok"),
    ]


@pytest.mark.asyncio
async def test_resume_hydrates_history_when_memory_is_empty(
    tmp_path: Path,
    tier1_corpus: str,
) -> None:
    provider = ScriptedProvider(
        {
            "chat_tool_followup": [
                [
                    ChatChunk(delta_text="이어서 마무리 답변을 생성합니다."),
                    ChatChunk(finish=True, usage=Usage(input_tokens=12, output_tokens=7)),
                ]
            ]
        }
    )
    db_path = tmp_path / "chat.db"
    connection = connect(db_path, role="chat")
    try:
        for index in range(1, 7):
            connection.execute(
                """
                INSERT INTO chat_turns (
                  session_id, request_id, turn_id, user_message, state, assistant_text
                ) VALUES (?, ?, ?, ?, 'finished', ?)
                """,
                (
                    "session-1",
                    f"finished-{index}",
                    f"turn-finished-{index}",
                    f"이전 질문 {index}",
                    f"이전 답변 {index}",
                ),
            )
        connection.execute(
            """
            INSERT INTO chat_turns (
              session_id, request_id, turn_id, user_message, state, tool_messages
            ) VALUES (?, ?, ?, ?, 'tools_ready', ?)
            """,
            (
                "session-1",
                "resume-request",
                "resume-turn",
                "재개할 질문",
                json.dumps(
                    {
                        "schema_version": 1,
                        "entries": [
                            {
                                "role": "assistant",
                                "tool_call_id": "tool-1",
                                "name": "record_set",
                                "arguments_json": "{\"exercise\":\"벤치\"}",
                                "result_text": None,
                                "ts": "2026-01-01T00:00:00+00:00",
                            },
                            {
                                "role": "tool",
                                "tool_call_id": "tool-1",
                                "name": "record_set",
                                "arguments_json": "{\"exercise\":\"벤치\"}",
                                "result_text": "세트를 기록했습니다.",
                                "ts": "2026-01-01T00:00:01+00:00",
                            },
                        ],
                        "dropped_tool_calls": 0,
                    },
                    ensure_ascii=False,
                ),
            ),
        )
    finally:
        connection.close()

    session = ChatSession(
        provider=provider,
        db_path=db_path,
        tier1_corpus=tier1_corpus,
        session_id="session-1",
    )
    handle = await session.try_begin_turn("resume-request")
    assert handle is not None
    assert handle.mode == "resume"

    events = [
        chunk
        async for chunk in session.send(
            "다른 메시지여도 무시되어야 함",
            "resume-request",
            turn_id=handle.turn_id,
            mode=handle.mode,
        )
    ]

    assert _chunk_text(events[1]) == "이어서 마무리 답변을 생성합니다."
    followup_messages = provider.calls[0][1]
    followup_contents = [message.content for message in followup_messages]
    assert "이전 질문 1" not in followup_contents
    assert "이전 질문 2" in followup_contents
    assert "이전 답변 6" in followup_contents
    assert "재개할 질문" in followup_contents
    assert any("record_set" in content for content in followup_contents)


@pytest.mark.asyncio
async def test_replay_branch_returns_stored_assistant_text(
    tmp_path: Path,
    tier1_corpus: str,
) -> None:
    provider = ScriptedProvider({})
    db_path = tmp_path / "chat.db"
    connection = connect(db_path, role="chat")
    try:
        connection.execute(
            """
            INSERT INTO chat_turns (
              session_id, request_id, turn_id, user_message, state, assistant_text
            ) VALUES (?, ?, ?, ?, 'finished', ?)
            """,
            ("session-1", "request-1", "turn-1", "질문", "저장된 응답"),
        )
    finally:
        connection.close()

    session = ChatSession(
        provider=provider,
        db_path=db_path,
        tier1_corpus=tier1_corpus,
        session_id="session-1",
    )
    handle = await session.try_begin_turn("request-1")
    assert handle is not None
    assert handle.mode == "replay"

    events = [
        chunk
        async for chunk in session.send(
            "질문",
            "request-1",
            turn_id=handle.turn_id,
            mode=handle.mode,
        )
    ]

    assert [event.event for event in events] == ["meta", "chunk", "finish"]
    assert _chunk_text(events[1]) == "저장된 응답"
    assert provider.calls == []


def _write_knowledge_fixture(root: Path) -> None:
    files = {
        root / "knowledge" / "methodology.md": "방법론 본문",
        root / "knowledge" / "routines" / "2분할.md": "2분할 루틴",
        root / "knowledge" / "routines" / "3분할.md": "3분할 루틴",
        root / "knowledge" / "routines" / "무분할.md": "무분할 루틴",
        root / "knowledge" / "routines" / "상급자.md": "상급자 루틴",
        root / "knowledge" / "chapter_summaries.md": "챕터 요약",
    }
    for path, content in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")


def _chunk_text(chunk: SSEChunk) -> str:
    assert isinstance(chunk.data, dict)
    value = chunk.data.get("text")
    assert isinstance(value, str)
    return value
