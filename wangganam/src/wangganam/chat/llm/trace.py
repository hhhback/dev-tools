from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from typing import Final, Literal

TraceRole = Literal["chat", "extract"]
TraceCallKind = Literal["chat_primary", "chat_tool_followup", "extract"]
TraceStatus = Literal["in_flight", "ok", "error", "cancelled"]
TerminalTraceStatus = Literal["ok", "error", "cancelled"]

VALID_TRACE_STATUSES: Final[frozenset[str]] = frozenset({"in_flight", "ok", "error", "cancelled"})
VALID_TERMINAL_TRACE_STATUSES: Final[frozenset[str]] = frozenset({"ok", "error", "cancelled"})


@dataclass(frozen=True, slots=True)
class TraceContext:
    session_id: str
    turn_id: str
    request_id: str
    provider: str
    model: str
    role: TraceRole
    call_kind: TraceCallKind


class TraceAttemptReservation(int):
    row_id: int

    def __new__(cls, attempt: int, row_id: int) -> TraceAttemptReservation:
        instance = int.__new__(cls, attempt)
        instance.row_id = row_id
        return instance


class TraceAttemptCollision(RuntimeError):
    """동일한 (request_id, call_kind, attempt) 조합이 중복되었음을 나타낸다."""


class TraceLogger:
    def __init__(self, connection: sqlite3.Connection) -> None:
        self._connection = connection

    def begin_attempt(self, trace: TraceContext, *, timeout_ms: int) -> TraceAttemptReservation:
        if timeout_ms <= 0:
            raise ValueError("timeout_ms must be positive")

        began_transaction = False
        try:
            self._connection.execute("BEGIN IMMEDIATE")
            began_transaction = True

            attempt_row = self._connection.execute(
                """
                SELECT COALESCE(MAX(attempt), 0) + 1 AS next_attempt
                FROM llm_trace
                WHERE request_id = ? AND call_kind = ?
                """,
                (trace.request_id, trace.call_kind),
            ).fetchone()
            if attempt_row is None:
                raise RuntimeError("failed to allocate llm_trace attempt")

            next_attempt = attempt_row["next_attempt"]
            if next_attempt is None:
                raise RuntimeError("failed to read llm_trace attempt allocation")

            attempt = int(next_attempt)
            cursor = self._connection.execute(
                """
                INSERT INTO llm_trace (
                  session_id,
                  turn_id,
                  request_id,
                  provider,
                  model,
                  role,
                  call_kind,
                  attempt,
                  input_tokens,
                  output_tokens,
                  latency_ms,
                  first_token_ms,
                  timeout_ms,
                  status,
                  error
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, NULL, ?, 'in_flight', NULL)
                """,
                (
                    trace.session_id,
                    trace.turn_id,
                    trace.request_id,
                    trace.provider,
                    trace.model,
                    trace.role,
                    trace.call_kind,
                    attempt,
                    timeout_ms,
                ),
            )
            last_row_id = cursor.lastrowid
            if last_row_id is None:
                raise RuntimeError("failed to read llm_trace row id")

            row_id = int(last_row_id)
            self._connection.execute("COMMIT")
            return TraceAttemptReservation(attempt, row_id)
        except sqlite3.IntegrityError as exc:
            _rollback_if_open(self._connection, began_transaction)
            if _is_attempt_collision(exc):
                raise TraceAttemptCollision(
                    "llm_trace attempt allocation collided for the same request_id/call_kind"
                ) from exc
            raise
        except Exception:
            _rollback_if_open(self._connection, began_transaction)
            raise

    def finalize_attempt(
        self,
        row_id: int,
        *,
        status: TerminalTraceStatus,
        latency_ms: int,
        input_tokens: int = 0,
        output_tokens: int = 0,
        first_token_ms: int | None = None,
        error: str | None = None,
    ) -> None:
        if status not in VALID_TERMINAL_TRACE_STATUSES:
            raise ValueError(f"invalid terminal trace status: {status}")
        if latency_ms < 0:
            raise ValueError("latency_ms must be non-negative")
        if input_tokens < 0 or output_tokens < 0:
            raise ValueError("token counts must be non-negative")
        if first_token_ms is not None and first_token_ms < 0:
            raise ValueError("first_token_ms must be non-negative when provided")

        with self._connection:
            cursor = self._connection.execute(
                """
                UPDATE llm_trace
                SET status = ?,
                    latency_ms = ?,
                    input_tokens = ?,
                    output_tokens = ?,
                    first_token_ms = ?,
                    error = ?
                WHERE id = ? AND status = 'in_flight'
                """,
                (status, latency_ms, input_tokens, output_tokens, first_token_ms, error, row_id),
            )
            if cursor.rowcount != 1:
                raise LookupError(f"llm_trace row {row_id} is missing or already finalized")


def _is_attempt_collision(exc: sqlite3.IntegrityError) -> bool:
    message = str(exc)
    return (
        "idx_llm_trace_request_kind_attempt" in message
        or "llm_trace.request_id, llm_trace.call_kind, llm_trace.attempt" in message
    )


def _rollback_if_open(connection: sqlite3.Connection, began_transaction: bool) -> None:
    if began_transaction and connection.in_transaction:
        connection.execute("ROLLBACK")
