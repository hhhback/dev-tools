from __future__ import annotations

import asyncio
import json
from collections.abc import Sequence
from pathlib import Path

import pytest

from wangganam.chat import session as session_module
from wangganam.chat.llm.provider import ChatChunk, ChatMessage, LLMProvider, ToolSpec, Usage
from wangganam.chat.session import ChatSession
from wangganam.knowledge.retrieval import ChapterHit
from wangganam.storage.db import connect


class RecordingProvider(LLMProvider):
    provider_name = "mock"
    model_name = "mock-model"
    role = "chat"

    def __init__(self) -> None:
        self.calls: list[list[ChatMessage]] = []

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
        del call_kind, tools, cache_hint, trace_ctx, timeout
        self.calls.append([message.model_copy(deep=True) for message in messages])
        yield ChatChunk(delta_text="광배근은 당기는 패턴에서 팔꿈치 경로를 먼저 잡아야 합니다.")
        yield ChatChunk(finish=True, usage=Usage(input_tokens=11, output_tokens=9))


class BackgroundExtractProvider(LLMProvider):
    provider_name = "mock"
    model_name = "mock-memory-model"
    role = "extract"

    def __init__(self) -> None:
        self.started = asyncio.Event()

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
        self.started.set()
        yield ChatChunk(
            delta_text=json.dumps(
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
                            "label": "schedule",
                            "code": "mwf",
                            "source_text": "월수금에 운동해요",
                        }
                    ],
                    "implicit_preferences": [],
                },
                ensure_ascii=False,
            )
        )
        yield ChatChunk(finish=True, usage=Usage(input_tokens=12, output_tokens=9))


@pytest.mark.asyncio
async def test_primary_prompt_includes_tier1_and_tier2_context(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    data_root = tmp_path / "data"
    _write_knowledge_fixture(data_root)
    tier1_corpus = "\n\n".join(
        [
            "방법론 본문",
            "2분할 루틴",
            "3분할 루틴",
            "무분할 루틴",
            "상급자 루틴",
            "챕터 요약",
        ]
    )
    db_path = tmp_path / "chat.db"
    connection = connect(db_path, role="chat")
    connection.close()

    monkeypatch.setattr(
        session_module,
        "retrieve_chapters",
        lambda connection, query, top_k=1: [
            ChapterHit(chapter="광배근", body="광배근 챕터 본문", score=3.2)
        ],
    )

    provider = RecordingProvider()
    session = ChatSession(
        provider=provider,
        db_path=db_path,
        tier1_corpus=tier1_corpus,
        session_id="session-1",
    )
    handle = await session.try_begin_turn("request-1")
    assert handle is not None

    _ = [
        chunk
        async for chunk in session.send(
            "광배근 운동 알려줘",
            "request-1",
            turn_id=handle.turn_id,
            mode=handle.mode,
        )
    ]

    prompt_messages = provider.calls[0]
    assert prompt_messages[0].role == "system"
    assert "방법론 본문" in prompt_messages[0].content
    assert "도구 분류" in prompt_messages[0].content
    assert prompt_messages[1].role == "system"
    assert "광배근 챕터 본문" in prompt_messages[1].content
    assert prompt_messages[-1].role == "user"
    assert prompt_messages[-1].content == "광배근 운동 알려줘"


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


@pytest.mark.asyncio
async def test_successful_turn_spawns_background_extract_and_persists_profile(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    data_root = tmp_path / "data"
    _write_knowledge_fixture(data_root)
    db_path = tmp_path / "chat.db"
    connection = connect(db_path, role="chat")
    connection.close()

    monkeypatch.setattr(session_module, "retrieve_chapters", lambda connection, query, top_k=1: [])

    chat_provider = RecordingProvider()
    extract_provider = BackgroundExtractProvider()
    session = ChatSession(
        provider=chat_provider,
        extract_provider=extract_provider,
        db_path=db_path,
        tier1_corpus="방법론 본문",
        session_id="session-1",
    )
    handle = await session.try_begin_turn("request-1")
    assert handle is not None

    _ = [
        chunk
        async for chunk in session.send(
            "저는 초보고 월수금에 운동해요. 큰 원칙만 짧게 알려줘.",
            "request-1",
            turn_id=handle.turn_id,
            mode=handle.mode,
        )
    ]

    await asyncio.wait_for(extract_provider.started.wait(), timeout=1.0)
    row = await _wait_for_raw_extraction(
        db_path=db_path,
        session_id="session-1",
        source_turn_id=handle.turn_id,
        timeout_seconds=2.0,
    )

    total_entries = (
        len(json.loads(str(row["user_info"])))
        + len(json.loads(str(row["explicit_preferences"])))
        + len(json.loads(str(row["implicit_preferences"])))
    )
    assert total_entries > 0


async def _wait_for_raw_extraction(
    *,
    db_path: Path,
    session_id: str,
    source_turn_id: str,
    timeout_seconds: float,
):
    deadline = asyncio.get_running_loop().time() + timeout_seconds
    while True:
        connection = connect(db_path, role="chat")
        try:
            row = connection.execute(
                """
                SELECT user_info, explicit_preferences, implicit_preferences
                FROM raw_extractions
                WHERE session_id = ? AND source_turn_id = ?
                """,
                (session_id, source_turn_id),
            ).fetchone()
        finally:
            connection.close()
        if row is not None:
            return row
        if asyncio.get_running_loop().time() >= deadline:
            raise AssertionError("raw_extractions row did not appear before timeout")
        await asyncio.sleep(0.05)
