from __future__ import annotations

import asyncio
import json
import logging
import sqlite3
import threading
import time
from collections.abc import AsyncIterator
from dataclasses import asdict
from pathlib import Path
from typing import Any, Final

from pydantic import BaseModel, Field, ValidationError
from tenacity import AsyncRetrying, retry_if_exception_type, stop_after_attempt, wait_fixed

from wangganam.chat.llm.provider import ChatChunk, ChatMessage, LLMProvider, TraceContext, Usage
from wangganam.chat.llm.trace import TraceContext as TraceRowContext
from wangganam.chat.llm.trace import TraceLogger
from wangganam.storage.db import connect, run_with_extract_retry

from .phrase_bank import context_render
from .sanitize import SanitizedFact, SanitizedProfile, sanitize_profile, sanitize_source_text

logger = logging.getLogger(__name__)
EXTRACT_CANCEL_POLL_SECONDS: Final = 0.05
RETRY_WAIT_SECONDS: Final = 0.0
RETRY_ATTEMPTS: Final = 2

EXTRACT_SYSTEM_PROMPT: Final = (
    """당신은 사용자의 운동 대화에서
개인화 프로필을 추출하는 분석기입니다.
반드시 JSON 객체만 출력하세요. 다른 설명, 코드블록, 마크다운은 금지합니다.

출력 스키마:
{
  "user_info": [{"label": str, "code": str, "source_text": str | null}],
  "explicit_preferences": [{"label": str, "code": str, "source_text": str | null}],
  "implicit_preferences": [{"label": str, "code": str, "source_text": str | null}]
}

규칙:
- label 은 다음 7개 중 하나만 사용하세요:
  - experience_level
  - equipment_access
  - goal
  - preferred_exercise
  - preferred_routine_split
  - schedule
  - injury_site
- axis 바인딩:
  - user_info: experience_level, equipment_access
  - explicit_preferences: goal, preferred_exercise, preferred_routine_split, schedule
  - implicit_preferences: injury_site
- 허용 code:
  - experience_level: beginner, intermediate, advanced
  - equipment_access: home, gym, both
  - goal: hypertrophy, strength, endurance
  - preferred_exercise: benchpress, backsquat, deadlift, ohp, barbellrow
  - preferred_routine_split: nosplit, 2way, 3way, advanced
  - schedule: mwf, ttsa, daily
  - injury_site: knee, lower_back, shoulder
- code 는 반드시 위 허용값만 사용하세요. 확실하지 않으면 해당 항목은 출력하지 마세요.
- source_text 는 짧은 근거 구절만 넣고, 근거가 없으면 null 로 두세요.
- 운동 무게, 횟수, 세트수, 체중 같은 숫자 정보는 추출하지 마세요.
"""
)


class ExtractionFact(BaseModel):
    label: str
    code: str
    source_text: str | None = None


class ExtractionPayload(BaseModel):
    user_info: list[ExtractionFact] = Field(default_factory=list)
    explicit_preferences: list[ExtractionFact] = Field(default_factory=list)
    implicit_preferences: list[ExtractionFact] = Field(default_factory=list)


class ExtractAttemptError(RuntimeError):
    """추출 재시도 대상 오류."""


async def run(
    *,
    conn: sqlite3.Connection,
    session_id: str,
    request_id: str,
    source_turn_id: str,
    user_message: str,
    assistant_text: str,
    provider: LLMProvider,
    trace_logger: TraceLogger,
    timeout: float = 30.0,
    cancel_event: threading.Event | None = None,
) -> None:
    if _row_exists(conn=conn, session_id=session_id, source_turn_id=source_turn_id):
        return

    _raise_if_cancelled(cancel_event)

    combined_text = _build_source_text(user_message=user_message, assistant_text=assistant_text)
    raw_payload = await _extract_payload(
        provider=provider,
        trace_logger=trace_logger,
        session_id=session_id,
        request_id=request_id,
        source_turn_id=source_turn_id,
        source_text=combined_text,
        timeout=timeout,
        cancel_event=cancel_event,
    )
    sanitized = sanitize_profile(
        raw_payload,
        session_id=session_id,
        source_turn_id=source_turn_id,
    )
    render = render_profile_context(sanitized)
    db_path = _resolve_db_path(conn)
    await asyncio.to_thread(
        persist_extraction,
        db_path,
        session_id,
        source_turn_id,
        combined_text,
        sanitized,
        render,
        cancel_event,
    )


def render_profile_context(profile: SanitizedProfile) -> str:
    parts = [
        context_render(fact.label, fact.code)
        for fact in (
            *profile.user_info,
            *profile.explicit_preferences,
            *profile.implicit_preferences,
        )
    ]
    return "\n".join(parts)


def persist_extraction(
    db_path: Path,
    session_id: str,
    source_turn_id: str,
    source_text: str,
    profile: SanitizedProfile,
    render: str,
    cancel_event: threading.Event | None = None,
) -> None:
    def operation() -> None:
        _raise_if_cancelled(cancel_event)
        connection = connect(db_path, role="extract")
        try:
            connection.execute("BEGIN IMMEDIATE")
            connection.execute(
                """
                INSERT INTO raw_extractions (
                  session_id,
                  source_turn_id,
                  source_text,
                  user_info,
                  explicit_preferences,
                  implicit_preferences,
                  context_render
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(session_id, source_turn_id) DO NOTHING
                """,
                (
                    session_id,
                    source_turn_id,
                    sanitize_source_text(source_text, limit=1000) or "",
                    json.dumps(_facts_to_payload(profile.user_info), ensure_ascii=False),
                    json.dumps(_facts_to_payload(profile.explicit_preferences), ensure_ascii=False),
                    json.dumps(_facts_to_payload(profile.implicit_preferences), ensure_ascii=False),
                    render,
                ),
            )
            connection.execute("COMMIT")
        except Exception:
            if connection.in_transaction:
                connection.execute("ROLLBACK")
            raise
        finally:
            connection.close()

    run_with_extract_retry(operation, cancel_event=cancel_event)


async def _extract_payload(
    *,
    provider: LLMProvider,
    trace_logger: TraceLogger,
    session_id: str,
    request_id: str,
    source_turn_id: str,
    source_text: str,
    timeout: float,
    cancel_event: threading.Event | None,
) -> dict[str, object]:
    timeout_budget = max(timeout, 0.001)
    attempt_timeouts = [timeout_budget, min(timeout_budget, 30.0)]
    payload: dict[str, object] | None = None

    async for attempt in AsyncRetrying(
        stop=stop_after_attempt(RETRY_ATTEMPTS),
        wait=wait_fixed(RETRY_WAIT_SECONDS),
        retry=retry_if_exception_type(ExtractAttemptError),
        reraise=True,
    ):
        with attempt:
            attempt_timeout = attempt_timeouts[min(attempt.retry_state.attempt_number - 1, 1)]
            try:
                payload = await _call_provider_once(
                    provider=provider,
                    trace_logger=trace_logger,
                    session_id=session_id,
                    request_id=request_id,
                    source_turn_id=source_turn_id,
                    source_text=source_text,
                    timeout=attempt_timeout,
                    cancel_event=cancel_event,
                )
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # pragma: no cover - exercised via retry loop tests
                raise ExtractAttemptError(str(exc)) from exc

    if payload is None:
        raise RuntimeError("extract payload is missing after retries")
    return payload


async def _call_provider_once(
    *,
    provider: LLMProvider,
    trace_logger: TraceLogger,
    session_id: str,
    request_id: str,
    source_turn_id: str,
    source_text: str,
    timeout: float,
    cancel_event: threading.Event | None,
) -> dict[str, object]:
    _raise_if_cancelled(cancel_event)

    started_at = time.perf_counter()
    usage = Usage()
    first_token_ms: int | None = None
    chunks: list[str] = []
    trace_row = TraceRowContext(
        session_id=session_id,
        turn_id=source_turn_id,
        request_id=request_id,
        provider=provider.provider_name,
        model=provider.model_name,
        role="extract",
        call_kind="extract",
    )
    reservation = trace_logger.begin_attempt(
        trace_row,
        timeout_ms=max(1, int(timeout * 1000)),
    )

    try:
        stream = provider.chat(
            [
                ChatMessage(role="system", content=EXTRACT_SYSTEM_PROMPT),
                ChatMessage(role="user", content=source_text),
            ],
            call_kind="extract",
            tools=None,
            cache_hint=None,
            trace_ctx=TraceContext(
                session_id=session_id,
                turn_id=source_turn_id,
                request_id=request_id,
            ),
            timeout=timeout,
        )
        async for chunk in _iterate_with_cancel(stream=stream, cancel_event=cancel_event):
            if chunk.usage is not None:
                usage = chunk.usage
            if chunk.delta_text:
                if first_token_ms is None:
                    first_token_ms = int((time.perf_counter() - started_at) * 1000)
                chunks.append(chunk.delta_text)

        parsed = ExtractionPayload.model_validate_json("".join(chunks))
        trace_logger.finalize_attempt(
            reservation.row_id,
            status="ok",
            latency_ms=int((time.perf_counter() - started_at) * 1000),
            input_tokens=usage.input_tokens,
            output_tokens=usage.output_tokens,
            first_token_ms=first_token_ms,
        )
        return parsed.model_dump(mode="json")
    except asyncio.CancelledError:
        trace_logger.finalize_attempt(
            reservation.row_id,
            status="cancelled",
            latency_ms=int((time.perf_counter() - started_at) * 1000),
            input_tokens=usage.input_tokens,
            output_tokens=usage.output_tokens,
            first_token_ms=first_token_ms,
            error="cancelled",
        )
        logger.info(
            "memory.extract.cancelled",
            extra={
                "session_id": session_id,
                "request_id": request_id,
                "source_turn_id": source_turn_id,
            },
        )
        raise
    except (ValidationError, json.JSONDecodeError, ValueError, RuntimeError) as exc:
        trace_logger.finalize_attempt(
            reservation.row_id,
            status="error",
            latency_ms=int((time.perf_counter() - started_at) * 1000),
            input_tokens=usage.input_tokens,
            output_tokens=usage.output_tokens,
            first_token_ms=first_token_ms,
            error=str(exc),
        )
        logger.warning(
            "memory.extract.error",
            extra={
                "session_id": session_id,
                "request_id": request_id,
                "source_turn_id": source_turn_id,
                "error_type": type(exc).__name__,
            },
        )
        raise
    except Exception as exc:
        trace_logger.finalize_attempt(
            reservation.row_id,
            status="error",
            latency_ms=int((time.perf_counter() - started_at) * 1000),
            input_tokens=usage.input_tokens,
            output_tokens=usage.output_tokens,
            first_token_ms=first_token_ms,
            error=str(exc),
        )
        logger.warning(
            "memory.extract.error",
            extra={
                "session_id": session_id,
                "request_id": request_id,
                "source_turn_id": source_turn_id,
                "error_type": type(exc).__name__,
            },
        )
        raise


async def _iterate_with_cancel(
    *,
    stream: Any,
    cancel_event: threading.Event | None,
) -> AsyncIterator[ChatChunk]:
    iterator = stream.__aiter__()
    while True:
        _raise_if_cancelled(cancel_event)
        next_chunk = asyncio.create_task(anext(iterator))
        cancel_waiter: asyncio.Task[None] | None = None
        try:
            if cancel_event is None:
                chunk = await next_chunk
            else:
                cancel_waiter = asyncio.create_task(_wait_for_cancel(cancel_event))
                done, pending = await asyncio.wait(
                    {next_chunk, cancel_waiter},
                    return_when=asyncio.FIRST_COMPLETED,
                )
                del pending
                if cancel_waiter in done:
                    next_chunk.cancel()
                    await asyncio.gather(next_chunk, return_exceptions=True)
                    raise asyncio.CancelledError("extract cancel_event set")
                chunk = next_chunk.result()
        except StopAsyncIteration:
            return
        finally:
            if cancel_waiter is not None:
                cancel_waiter.cancel()
                await asyncio.gather(cancel_waiter, return_exceptions=True)
        yield chunk


async def _wait_for_cancel(cancel_event: threading.Event) -> None:
    while not cancel_event.is_set():
        await asyncio.sleep(EXTRACT_CANCEL_POLL_SECONDS)


def _row_exists(*, conn: sqlite3.Connection, session_id: str, source_turn_id: str) -> bool:
    row = conn.execute(
        """
        SELECT 1
        FROM raw_extractions
        WHERE session_id = ? AND source_turn_id = ?
        """,
        (session_id, source_turn_id),
    ).fetchone()
    return row is not None


def _resolve_db_path(conn: sqlite3.Connection) -> Path:
    row = conn.execute("PRAGMA database_list").fetchone()
    if row is None:
        raise RuntimeError("database path is unavailable")
    filename = row["file"] if isinstance(row, sqlite3.Row) else row[2]
    if not filename:
        return Path(":memory:")
    return Path(str(filename))


def _build_source_text(*, user_message: str, assistant_text: str) -> str:
    return f"사용자: {user_message}\n코치: {assistant_text}"


def _facts_to_payload(facts: list[SanitizedFact]) -> list[dict[str, object]]:
    return [asdict(fact) for fact in facts]


def _raise_if_cancelled(cancel_event: threading.Event | None) -> None:
    if cancel_event is not None and cancel_event.is_set():
        raise asyncio.CancelledError("extract cancel_event set")


__all__ = [
    "EXTRACT_SYSTEM_PROMPT",
    "ExtractionPayload",
    "persist_extraction",
    "render_profile_context",
    "run",
]
