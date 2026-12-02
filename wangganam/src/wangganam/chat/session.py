from __future__ import annotations

import asyncio
import logging
import sqlite3
import threading
import time
import uuid
from collections.abc import AsyncIterator, Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, cast

from wangganam.chat.llm import make_provider
from wangganam.chat.llm.provider import (
    CacheHint,
    ChatChunk,
    ChatMessage,
    LLMProvider,
    ToolCall,
    ToolSpec,
    Usage,
)
from wangganam.chat.llm.provider import (
    TraceContext as ProviderTraceContext,
)
from wangganam.chat.llm.trace import TraceContext as TraceRowContext
from wangganam.chat.llm.trace import TraceLogger
from wangganam.chat.tools import TOOLS, ToolMessagesEnvelope, dispatch_tool
from wangganam.knowledge.retrieval import retrieve_chapters
from wangganam.memory import extract as memory_extract
from wangganam.storage.db import connect

TurnMode = Literal["new", "resume", "replay"]
TurnState = Literal["started", "tools_ready", "finished", "failed", "cancelled"]
SSEEventName = Literal["meta", "chunk", "finish", "error"]

DEFAULT_CHAT_TIMEOUT_SECONDS = 60.0
RETRY_FALLBACK_TIMEOUT_SECONDS = 30.0
HISTORY_HYDRATION_LIMIT = 5
TRACE_RETRY_BACKOFF_SECONDS = 1.0
MULTI_TOOL_NUDGE = (
    "추가 도구 호출은 W1에서 지원되지 않습니다. "
    "응답 마지막에 다음 안내를 그대로 한 줄로 포함하세요: "
    "'한 번에 한 가지 운동만 기록해 주세요.'"
)
SESSION_ROOT_NOTE = "현재 세션 메모: 아직 누적된 개인화 메모가 없습니다."
SYSTEM_RULES = "\n".join(
    [
        "너는 왕가남 코치다.",
        "- 모든 답변은 오직 한글로만 작성한다.",
        (
            "- 한자(漢字), 중국어, 일본어, 그 어떤 CJK 한자/가나 문자도 절대로 사용하지"
            " 않는다. 전문 용어도 한글로만 표기한다 (예: 筋肥大 ❌ → 근비대 ✅,"
            " 重量 ❌ → 중량 ✅, 體重 ❌ → 체중 ✅)."
        ),
        (
            "- 영어 약어는 필요한 경우만 허용한다 (예: RPE, 1RM, BMI)."
            " 그 외 영문 단어는 한글로 풀어 쓴다."
        ),
        "- 방법론 설명은 근거를 먼저 간결하게 정리하고, 바로 실천 방법으로 연결한다.",
        "- 도구 호출이 필요하면 한 번에 한 가지 기록만 처리한다.",
        "- 티어 1 코퍼스와 검색된 티어 2 챕터를 우선 근거로 사용한다.",
        (
            "- 운동 무게/횟수/세트수/체중 같은 수치 정보를 답변에 인용해야 할 때는 반드시"
            " `record_set` 또는 `record_body_metric` 도구의 결과를 근거로 사용하고,"
            " 코퍼스나 메모 본문에서 숫자를 직접 옮겨 적지 않는다."
        ),
    ]
)

logger = logging.getLogger(__name__)
_SHARED_EXTRACT_PROVIDER: LLMProvider | None = None


@dataclass(frozen=True, slots=True)
class TurnHandle:
    request_id: str
    turn_id: str
    mode: TurnMode


@dataclass(frozen=True, slots=True)
class SSEChunk:
    event: SSEEventName
    data: str | dict[str, object]


class ChatSession:
    def __init__(
        self,
        *,
        provider: LLMProvider,
        extract_provider: LLMProvider | None = None,
        db_path: Path,
        tier1_corpus: str,
        session_id: str,
        clock: Callable[[], float] | None = None,
    ) -> None:
        self.provider = provider
        self.extract_provider = extract_provider
        if self.extract_provider is None:
            self.extract_provider = _resolve_extract_provider(provider)
        self.db_path = db_path
        self.tier1_corpus = tier1_corpus
        self.session_id = session_id
        self.history: list[ChatMessage] = []
        self.turn_state_lock = asyncio.Lock()
        self.active_request_id: str | None = None
        self.active_turn_id: str | None = None
        self.bg_tasks: set[asyncio.Task[object]] = set()
        self._bg_cancel_events: dict[asyncio.Task[object], threading.Event] = {}
        self._clock = clock if clock is not None else time.monotonic
        self.last_touched_at = float(self._clock())

    def touch(self) -> None:
        self.last_touched_at = float(self._clock())

    async def try_begin_turn(
        self,
        request_id: str,
        *,
        turn_id: str | None = None,
    ) -> TurnHandle | None:
        async with self.turn_state_lock:
            if self.active_request_id is not None or self.active_turn_id is not None:
                return None

            existing_state: str | None = None
            existing_turn_id: str | None = None
            connection = connect(self.db_path, role="chat")
            try:
                row = connection.execute(
                    """
                    SELECT turn_id, state
                    FROM chat_turns
                    WHERE session_id = ? AND request_id = ?
                    """,
                    (self.session_id, request_id),
                ).fetchone()
            finally:
                connection.close()

            if row is not None:
                existing_state = str(row["state"])
                existing_turn_id = str(row["turn_id"])

            if existing_state is None:
                selected_turn_id = turn_id or uuid.uuid4().hex
                mode: TurnMode = "new"
            elif existing_state == "finished":
                selected_turn_id = existing_turn_id or turn_id or uuid.uuid4().hex
                mode = "replay"
            else:
                selected_turn_id = existing_turn_id or turn_id or uuid.uuid4().hex
                mode = "resume"

            self.active_request_id = request_id
            self.active_turn_id = selected_turn_id
            self.touch()
            return TurnHandle(request_id=request_id, turn_id=selected_turn_id, mode=mode)

    async def release_turn(self, request_id: str, turn_id: str) -> None:
        async with self.turn_state_lock:
            if (self.active_request_id, self.active_turn_id) != (request_id, turn_id):
                return
            self.active_request_id = None
            self.active_turn_id = None

    async def send(
        self,
        user_message: str,
        request_id: str,
        *,
        turn_id: str,
        mode: TurnMode,
        timeout: float = DEFAULT_CHAT_TIMEOUT_SECONDS,
    ) -> AsyncIterator[SSEChunk]:
        connection = connect(self.db_path, role="chat")
        trace_logger = TraceLogger(connection)
        streamed_parts: list[str] = []

        try:
            turn_row = self._prepare_turn_row(
                connection,
                request_id=request_id,
                turn_id=turn_id,
                user_message=user_message,
                mode=mode,
            )
            durable_user_message = str(turn_row["user_message"])
            durable_state = cast(TurnState, str(turn_row["state"]))

            if mode == "new":
                self.history.append(ChatMessage(role="user", content=durable_user_message))
            elif mode == "resume" and not self.history:
                self._hydrate_history(connection, request_id=request_id)

            yield SSEChunk(
                event="meta",
                data={
                    "session_id": self.session_id,
                    "request_id": request_id,
                    "turn_id": turn_id,
                },
            )

            if mode == "replay":
                assistant_text = str(turn_row["assistant_text"] or "")
                if assistant_text:
                    yield SSEChunk(event="chunk", data={"text": assistant_text})
                yield SSEChunk(event="finish", data={"done": True})
                return

            if mode == "resume" and durable_state == "tools_ready":
                async for event in self._stream_tool_followup(
                    connection,
                    trace_logger,
                    request_id=request_id,
                    turn_id=turn_id,
                    user_message=durable_user_message,
                    timeout=timeout,
                    streamed_parts=streamed_parts,
                ):
                    yield event
            else:
                primary_messages = self._build_primary_messages(connection, durable_user_message)
                primary_tool_calls: list[ToolCall] = []
                async for provider_chunk in self._stream_provider_call(
                    trace_logger,
                    messages=primary_messages,
                    request_id=request_id,
                    turn_id=turn_id,
                    call_kind="chat_primary",
                    tools=TOOLS,
                    timeout=timeout,
                ):
                    if provider_chunk.delta_text:
                        streamed_parts.append(provider_chunk.delta_text)
                        yield SSEChunk(event="chunk", data={"text": provider_chunk.delta_text})
                    if provider_chunk.tool_calls:
                        primary_tool_calls.extend(provider_chunk.tool_calls)

                if primary_tool_calls:
                    self._dispatch_tool_calls(
                        connection,
                        request_id=request_id,
                        turn_id=turn_id,
                        tool_calls=primary_tool_calls,
                    )
                    async for event in self._stream_tool_followup(
                        connection,
                        trace_logger,
                        request_id=request_id,
                        turn_id=turn_id,
                        user_message=durable_user_message,
                        timeout=timeout,
                        streamed_parts=streamed_parts,
                    ):
                        yield event

            assistant_text = "".join(streamed_parts)
            self._mark_finished(
                connection,
                request_id=request_id,
                turn_id=turn_id,
                assistant_text=assistant_text,
            )
            self._spawn_extract_task(
                request_id=request_id,
                source_turn_id=turn_id,
                user_message=durable_user_message,
                assistant_text=assistant_text,
            )
            if assistant_text:
                self.history.append(ChatMessage(role="assistant", content=assistant_text))
            yield SSEChunk(event="finish", data={"done": True})
        except asyncio.CancelledError as exc:
            self._mark_failed(
                connection,
                request_id=request_id,
                turn_id=turn_id,
                cancelled=True,
                error_text=str(exc) or "client disconnected",
            )
            raise
        except Exception as exc:
            surface_message = self._mark_failed(
                connection,
                request_id=request_id,
                turn_id=turn_id,
                cancelled=False,
                error_text=str(exc),
            )
            yield SSEChunk(event="error", data=surface_message)
            yield SSEChunk(event="finish", data={"done": True})
        finally:
            connection.close()
            await self.release_turn(request_id, turn_id)

    async def _stream_tool_followup(
        self,
        connection: sqlite3.Connection,
        trace_logger: TraceLogger,
        *,
        request_id: str,
        turn_id: str,
        user_message: str,
        timeout: float,
        streamed_parts: list[str],
    ) -> AsyncIterator[SSEChunk]:
        followup_messages = self._build_tool_followup_messages(
            connection,
            user_message=user_message,
            request_id=request_id,
        )
        async for provider_chunk in self._stream_provider_call(
            trace_logger,
            messages=followup_messages,
            request_id=request_id,
            turn_id=turn_id,
            call_kind="chat_tool_followup",
            tools=None,
            timeout=timeout,
        ):
            if provider_chunk.delta_text:
                streamed_parts.append(provider_chunk.delta_text)
                yield SSEChunk(event="chunk", data={"text": provider_chunk.delta_text})

    def _prepare_turn_row(
        self,
        connection: sqlite3.Connection,
        *,
        request_id: str,
        turn_id: str,
        user_message: str,
        mode: TurnMode,
    ) -> sqlite3.Row:
        if mode == "new":
            self._run_immediate(
                connection,
                lambda: connection.execute(
                    """
                    INSERT INTO chat_turns (
                      session_id,
                      request_id,
                      turn_id,
                      user_message,
                      state
                    ) VALUES (?, ?, ?, ?, 'started')
                    """,
                    (self.session_id, request_id, turn_id, user_message),
                ),
            )
            row = self._fetch_turn_row(connection, request_id=request_id, turn_id=turn_id)
            if row is None:
                raise LookupError("chat_turns row was not created")
            return row

        row = self._fetch_turn_row(connection, request_id=request_id, turn_id=turn_id)
        if row is None:
            raise LookupError("resumed turn row is missing")

        state = cast(TurnState, str(row["state"]))
        if mode == "replay":
            return row

        if state in {"failed", "cancelled"}:
            self._run_immediate(
                connection,
                lambda: connection.execute(
                    """
                    UPDATE chat_turns
                    SET state = 'started',
                        last_error = NULL,
                        updated_at = datetime('now')
                    WHERE session_id = ? AND request_id = ? AND turn_id = ?
                    """,
                    (self.session_id, request_id, turn_id),
                ),
            )
            row = self._fetch_turn_row(connection, request_id=request_id, turn_id=turn_id)
            if row is None:
                raise LookupError("chat_turns row disappeared during resume")
            return row

        self._run_immediate(
            connection,
            lambda: connection.execute(
                """
                UPDATE chat_turns
                SET updated_at = datetime('now')
                WHERE session_id = ? AND request_id = ? AND turn_id = ?
                """,
                (self.session_id, request_id, turn_id),
            ),
        )
        row = self._fetch_turn_row(connection, request_id=request_id, turn_id=turn_id)
        if row is None:
            raise LookupError("chat_turns row disappeared during refresh")
        return row

    def _mark_finished(
        self,
        connection: sqlite3.Connection,
        *,
        request_id: str,
        turn_id: str,
        assistant_text: str,
    ) -> None:
        self._run_immediate(
            connection,
            lambda: connection.execute(
                """
                UPDATE chat_turns
                SET state = 'finished',
                    assistant_text = ?,
                    last_error = NULL,
                    updated_at = datetime('now')
                WHERE session_id = ? AND request_id = ? AND turn_id = ?
                """,
                (assistant_text, self.session_id, request_id, turn_id),
            ),
        )

    def _spawn_extract_task(
        self,
        *,
        request_id: str,
        source_turn_id: str,
        user_message: str,
        assistant_text: str,
    ) -> None:
        extract_provider = self.extract_provider
        if extract_provider is None:
            return

        cancel_event = threading.Event()
        trace_connection = connect(self.db_path, role="extract")
        trace_logger = TraceLogger(trace_connection)

        async def runner() -> None:
            try:
                await memory_extract.run(
                    conn=trace_connection,
                    session_id=self.session_id,
                    request_id=request_id,
                    source_turn_id=source_turn_id,
                    user_message=user_message,
                    assistant_text=assistant_text,
                    provider=extract_provider,
                    trace_logger=trace_logger,
                    cancel_event=cancel_event,
                )
            except asyncio.CancelledError:
                cancel_event.set()
            except Exception:
                logger.exception(
                    "memory.extract.task_failed",
                    extra={
                        "session_id": self.session_id,
                        "request_id": request_id,
                        "source_turn_id": source_turn_id,
                    },
                )
            finally:
                trace_connection.close()

        task = asyncio.create_task(runner(), name=f"extract:{self.session_id}:{source_turn_id}")
        self.bg_tasks.add(task)
        self._bg_cancel_events[task] = cancel_event
        task.add_done_callback(self._cleanup_background_task)

    def pending_background_tasks(self) -> list[tuple[asyncio.Task[object], threading.Event]]:
        return [
            (task, cancel_event)
            for task, cancel_event in self._bg_cancel_events.items()
            if not task.done()
        ]

    def _cleanup_background_task(self, task: asyncio.Task[object]) -> None:
        self.bg_tasks.discard(task)
        self._bg_cancel_events.pop(task, None)

    def _mark_failed(
        self,
        connection: sqlite3.Connection,
        *,
        request_id: str,
        turn_id: str,
        cancelled: bool,
        error_text: str,
    ) -> str:
        row = self._fetch_turn_row(connection, request_id=request_id, turn_id=turn_id)
        if row is None:
            return "응답 생성 중 오류가 발생했습니다. 같은 request_id 로 다시 시도해 주세요."

        current_state = cast(TurnState, str(row["state"]))
        if current_state == "tools_ready":
            self._run_immediate(
                connection,
                lambda: connection.execute(
                    """
                    UPDATE chat_turns
                    SET last_error = ?,
                        updated_at = datetime('now')
                    WHERE session_id = ? AND request_id = ? AND turn_id = ?
                    """,
                    (error_text, self.session_id, request_id, turn_id),
                ),
            )
            return (
                "운동 기록은 이미 저장되었습니다. "
                "같은 request_id 로 다시 시도하면 안내만 다시 생성합니다."
            )

        next_state = "cancelled" if cancelled else "failed"
        self._run_immediate(
            connection,
            lambda: connection.execute(
                """
                UPDATE chat_turns
                SET state = ?,
                    last_error = ?,
                    updated_at = datetime('now')
                WHERE session_id = ? AND request_id = ? AND turn_id = ?
                """,
                (next_state, error_text, self.session_id, request_id, turn_id),
            ),
        )
        if cancelled:
            return "응답 생성이 중단되었습니다. 같은 request_id 로 다시 시도해 주세요."
        return "응답 생성 중 오류가 발생했습니다. 같은 request_id 로 다시 시도해 주세요."

    def _dispatch_tool_calls(
        self,
        connection: sqlite3.Connection,
        *,
        request_id: str,
        turn_id: str,
        tool_calls: Sequence[ToolCall],
    ) -> None:
        for index, tool_call in enumerate(tool_calls, start=1):
            if index > 1:
                dispatch_tool(
                    tool_call,
                    conn=connection,
                    session_id=self.session_id,
                    request_id=request_id,
                    turn_id=turn_id,
                )
                continue
            dispatch_tool(
                tool_call,
                conn=connection,
                session_id=self.session_id,
                request_id=request_id,
                turn_id=turn_id,
            )

    def _hydrate_history(self, connection: sqlite3.Connection, *, request_id: str) -> None:
        rows = connection.execute(
            """
            SELECT user_message, assistant_text
            FROM chat_turns
            WHERE session_id = ? AND state = 'finished'
            ORDER BY ts DESC, id DESC
            LIMIT ?
            """,
            (self.session_id, HISTORY_HYDRATION_LIMIT),
        ).fetchall()
        hydrated: list[ChatMessage] = []
        for row in reversed(rows):
            hydrated.append(ChatMessage(role="user", content=str(row["user_message"])))
            assistant_text = str(row["assistant_text"] or "")
            if assistant_text:
                hydrated.append(ChatMessage(role="assistant", content=assistant_text))

        resuming_row = connection.execute(
            """
            SELECT user_message
            FROM chat_turns
            WHERE session_id = ? AND request_id = ?
            """,
            (self.session_id, request_id),
        ).fetchone()
        if resuming_row is None:
            self.history = hydrated
            return

        hydrated.append(ChatMessage(role="user", content=str(resuming_row["user_message"])))
        self.history = hydrated

    def _build_primary_messages(
        self,
        connection: sqlite3.Connection,
        user_message: str,
    ) -> list[ChatMessage]:
        return [
            *self._build_system_messages(connection, user_message),
            *[message.model_copy(deep=True) for message in self.history],
        ]

    def _build_tool_followup_messages(
        self,
        connection: sqlite3.Connection,
        *,
        user_message: str,
        request_id: str,
    ) -> list[ChatMessage]:
        row = connection.execute(
            """
            SELECT tool_messages
            FROM chat_turns
            WHERE session_id = ? AND request_id = ?
            """,
            (self.session_id, request_id),
        ).fetchone()
        if row is None:
            raise LookupError("tool follow-up requested without a persisted turn row")

        envelope = ToolMessagesEnvelope.model_validate_json(str(row["tool_messages"]))
        messages = [
            *self._build_system_messages(connection, user_message),
            *[message.model_copy(deep=True) for message in self.history],
        ]
        for entry in envelope.entries:
            if entry.role == "assistant":
                messages.append(
                    ChatMessage(
                        role="assistant",
                        name=entry.name,
                        content=(
                            f"[tool_call_id={entry.tool_call_id}] "
                            f"{entry.name} {entry.arguments_json}"
                        ),
                    )
                )
                continue
            messages.append(
                ChatMessage(
                    role="tool",
                    name=entry.name,
                    content=entry.result_text or "",
                )
            )

        if envelope.dropped_tool_calls > 0:
            messages.append(
                ChatMessage(
                    role="system",
                    content=MULTI_TOOL_NUDGE,
                    cache_hint=CacheHint(kind="ephemeral"),
                )
            )
        return messages

    def _build_system_messages(
        self,
        connection: sqlite3.Connection,
        user_message: str,
    ) -> list[ChatMessage]:
        tool_lines = [
            f"- {tool.name}: {tool.description} / 입력 필드: "
            f"{', '.join(sorted(tool.input_schema.get('properties', {}).keys()))}"
            for tool in TOOLS
        ]
        stable_block = "\n\n".join(
            [
                SYSTEM_RULES,
                "도구 분류:\n" + "\n".join(tool_lines),
                SESSION_ROOT_NOTE,
                "티어 1 코퍼스:\n" + self.tier1_corpus,
            ]
        )

        chapter_hits = retrieve_chapters(connection, user_message, top_k=1)
        if chapter_hits:
            dynamic_block = (
                "티어 2 검색 챕터:\n"
                f"제목: {chapter_hits[0].chapter}\n"
                f"본문: {chapter_hits[0].body}"
            )
        else:
            dynamic_block = "티어 2 검색 챕터: 관련 항목 없음."

        return [
            ChatMessage(
                role="system",
                content=stable_block,
                cache_hint=CacheHint(kind="stable"),
            ),
            ChatMessage(
                role="system",
                content=dynamic_block,
                cache_hint=CacheHint(kind="ephemeral"),
            ),
        ]

    async def _stream_provider_call(
        self,
        trace_logger: TraceLogger,
        *,
        messages: Sequence[ChatMessage],
        request_id: str,
        turn_id: str,
        call_kind: Literal["chat_primary", "chat_tool_followup"],
        tools: Sequence[ToolSpec] | None,
        timeout: float,
    ) -> AsyncIterator[ChatChunk]:
        attempt_timeouts = [timeout, min(timeout, RETRY_FALLBACK_TIMEOUT_SECONDS)]
        provider_trace = wangganam_trace_context(
            session_id=self.session_id,
            request_id=request_id,
            turn_id=turn_id,
            provider=self.provider.provider_name,
            model=self.provider.model_name,
            role=self.provider.role,
            call_kind=call_kind,
        )

        for attempt_index, attempt_timeout in enumerate(attempt_timeouts, start=1):
            started_at = time.perf_counter()
            usage = Usage()
            first_token_ms: int | None = None
            emitted_output = False
            reservation = trace_logger.begin_attempt(
                provider_trace,
                timeout_ms=max(1, int(attempt_timeout * 1000)),
            )
            try:
                async for chunk in self.provider.chat(
                    messages,
                    call_kind=call_kind,
                    tools=tools,
                    cache_hint=None,
                    trace_ctx=provider_trace_to_provider_trace(
                        session_id=self.session_id,
                        request_id=request_id,
                        turn_id=turn_id,
                    ),
                    timeout=attempt_timeout,
                ):
                    if chunk.usage is not None:
                        usage = chunk.usage
                    if not emitted_output and (chunk.delta_text or chunk.tool_calls):
                        emitted_output = True
                        first_token_ms = int((time.perf_counter() - started_at) * 1000)
                    yield chunk

                trace_logger.finalize_attempt(
                    reservation.row_id,
                    status="ok",
                    latency_ms=int((time.perf_counter() - started_at) * 1000),
                    input_tokens=usage.input_tokens,
                    output_tokens=usage.output_tokens,
                    first_token_ms=first_token_ms,
                )
                return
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
                if emitted_output or attempt_index == len(attempt_timeouts):
                    raise
                await asyncio.sleep(TRACE_RETRY_BACKOFF_SECONDS * attempt_index)

    def _fetch_turn_row(
        self,
        connection: sqlite3.Connection,
        *,
        request_id: str,
        turn_id: str,
    ) -> sqlite3.Row | None:
        row = connection.execute(
            """
            SELECT
              session_id,
              request_id,
              turn_id,
              user_message,
              state,
              tool_messages,
              assistant_text
            FROM chat_turns
            WHERE session_id = ? AND request_id = ? AND turn_id = ?
            """,
            (self.session_id, request_id, turn_id),
        ).fetchone()
        return cast(sqlite3.Row | None, row)

    def _run_immediate(
        self,
        connection: sqlite3.Connection,
        operation: Callable[[], object],
    ) -> object:
        connection.execute("BEGIN IMMEDIATE")
        try:
            result = operation()
            connection.execute("COMMIT")
            return result
        except Exception:
            if connection.in_transaction:
                connection.execute("ROLLBACK")
            raise


def wangganam_trace_context(
    *,
    session_id: str,
    request_id: str,
    turn_id: str,
    provider: str,
    model: str,
    role: str,
    call_kind: Literal["chat_primary", "chat_tool_followup"],
) -> TraceRowContext:
    return TraceRowContext(
        session_id=session_id,
        turn_id=turn_id,
        request_id=request_id,
        provider=provider,
        model=model,
        role=cast(Literal["chat", "extract"], role),
        call_kind=call_kind,
    )


def provider_trace_to_provider_trace(
    *,
    session_id: str,
    request_id: str,
    turn_id: str,
) -> ProviderTraceContext:
    return ProviderTraceContext(
        session_id=session_id,
        turn_id=turn_id,
        request_id=request_id,
    )


def _resolve_extract_provider(provider: LLMProvider) -> LLMProvider | None:
    global _SHARED_EXTRACT_PROVIDER

    if provider.role == "extract":
        return provider
    if provider.provider_name not in {"openai", "anthropic"}:
        return None
    if _SHARED_EXTRACT_PROVIDER is None:
        _SHARED_EXTRACT_PROVIDER = make_provider("extract")
    return _SHARED_EXTRACT_PROVIDER
