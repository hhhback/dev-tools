from __future__ import annotations

import hashlib
import json
import sqlite3
from datetime import UTC, datetime
from typing import Any, Literal, cast

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, ValidationError

from wangganam.chat.llm.provider import ChatMessage, ToolCall, ToolSpec
from wangganam.storage.canonical import canonicalize_exercise
from wangganam.timeseries.body_metrics import record_body_metric
from wangganam.timeseries.sets import record_set

MULTI_TOOL_LIMIT_MESSAGE = "한 번에 한 가지 운동만 기록해 주세요."


class RecordSetArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    exercise: str = Field(min_length=1, description="운동 이름")
    weight_kg: float = Field(
        gt=0,
        validation_alias=AliasChoices("weight_kg", "weight"),
        serialization_alias="weight_kg",
        description="중량(kg)",
    )
    reps: int = Field(gt=0, description="반복 횟수")
    sets: int = Field(gt=0, description="세트 수")
    rpe: float | None = Field(default=None, ge=0, le=10, description="RPE")
    notes: str | None = Field(default=None, max_length=500, description="메모")


class RecordBodyMetricArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    kind: Literal["weight_kg", "body_fat_pct", "skeletal_muscle_mass"] = Field(
        validation_alias=AliasChoices("kind", "metric"),
        serialization_alias="kind",
        description="기록 종류",
    )
    value_kg_or_pct: float = Field(
        gt=0,
        validation_alias=AliasChoices("value_kg_or_pct", "value"),
        serialization_alias="value_kg_or_pct",
        description="수치",
    )


class ToolMessageEntry(BaseModel):
    role: Literal["assistant", "tool"]
    tool_call_id: str
    name: str
    arguments_json: str
    result_text: str | None = None
    ts: str


class ToolMessagesEnvelope(BaseModel):
    schema_version: int = 1
    entries: list[ToolMessageEntry] = Field(default_factory=list)
    dropped_tool_calls: int = 0


class ToolResultMessage(BaseModel):
    role: Literal["tool"] = "tool"
    tool_call_id: str
    name: str
    result_text: str
    is_error: bool = False
    dropped_tool_calls: int = 0

    def to_chat_message(self) -> ChatMessage:
        return ChatMessage(role="tool", content=self.result_text, name=self.name)


TOOLS = [
    ToolSpec(
        name="record_set",
        description="운동 세트 기록을 저장합니다.",
        input_schema=RecordSetArgs.model_json_schema(by_alias=True),
    ),
    ToolSpec(
        name="record_body_metric",
        description="체중, 체지방률 같은 체성분 기록을 저장합니다.",
        input_schema=RecordBodyMetricArgs.model_json_schema(by_alias=True),
    ),
]


def dispatch_tool(
    call: ToolCall,
    *,
    conn: sqlite3.Connection,
    session_id: str,
    request_id: str,
    turn_id: str,
) -> ToolResultMessage:
    turn_row = _load_turn_row(
        conn,
        session_id=session_id,
        request_id=request_id,
        turn_id=turn_id,
    )
    if turn_row is None:
        raise LookupError("chat_turns row is required before dispatching tools")

    envelope = _load_tool_messages(turn_row["tool_messages"])
    existing_result = _find_result_entry(envelope, tool_call_id=call.id)
    if existing_result is not None:
        return ToolResultMessage(
            tool_call_id=existing_result.tool_call_id,
            name=existing_result.name,
            result_text=existing_result.result_text or "",
            dropped_tool_calls=envelope.dropped_tool_calls,
        )

    if envelope.entries:
        dropped_tool_calls = _record_dropped_tool_call(
            conn,
            session_id=session_id,
            request_id=request_id,
            turn_id=turn_id,
            envelope=envelope,
        )
        return ToolResultMessage(
            tool_call_id=call.id,
            name=call.name,
            result_text=(
                "추가 도구 호출은 W1에서 지원되지 않습니다. "
                f"{MULTI_TOOL_LIMIT_MESSAGE}"
            ),
            is_error=True,
            dropped_tool_calls=dropped_tool_calls,
        )

    payload_json, json_error = _parse_arguments_json(call.arguments_json)
    if json_error is not None:
        return ToolResultMessage(
            tool_call_id=call.id,
            name=call.name,
            result_text=json_error,
            is_error=True,
        )

    if call.name == "record_set":
        return _dispatch_record_set(
            call,
            payload_json,
            conn=conn,
            session_id=session_id,
            request_id=request_id,
            turn_id=turn_id,
        )
    if call.name == "record_body_metric":
        return _dispatch_record_body_metric(
            call,
            payload_json,
            conn=conn,
            session_id=session_id,
            request_id=request_id,
            turn_id=turn_id,
        )
    return ToolResultMessage(
        tool_call_id=call.id,
        name=call.name,
        result_text=f"지원하지 않는 도구입니다: {call.name}",
        is_error=True,
    )


def _dispatch_record_set(
    call: ToolCall,
    payload_json: dict[str, Any],
    *,
    conn: sqlite3.Connection,
    session_id: str,
    request_id: str,
    turn_id: str,
) -> ToolResultMessage:
    try:
        payload = RecordSetArgs.model_validate(payload_json)
    except ValidationError as exc:
        return ToolResultMessage(
            tool_call_id=call.id,
            name=call.name,
            result_text=_validation_error_message(exc),
            is_error=True,
        )

    normalized_payload = _normalized_payload_for_key(payload)
    raw_args = _stable_json(payload_json)
    tool_effect_key = _make_tool_effect_key(
        tool_name=call.name,
        normalized_payload=normalized_payload,
    )

    with conn:
        record_set(
            conn,
            session_id=session_id,
            request_id=request_id,
            turn_id=turn_id,
            tool_call_id=call.id,
            exercise=payload.exercise,
            weight=payload.weight_kg,
            reps=payload.reps,
            sets=payload.sets,
            raw_args=raw_args,
            tool_effect_key=tool_effect_key,
            rpe=payload.rpe,
            notes=payload.notes,
        )
        result_text = _render_record_set_result(payload)
        _persist_tool_journal(
            conn,
            session_id=session_id,
            request_id=request_id,
            turn_id=turn_id,
            call=call,
            raw_args=raw_args,
            result_text=result_text,
        )

    return ToolResultMessage(
        tool_call_id=call.id,
        name=call.name,
        result_text=result_text,
    )


def _dispatch_record_body_metric(
    call: ToolCall,
    payload_json: dict[str, Any],
    *,
    conn: sqlite3.Connection,
    session_id: str,
    request_id: str,
    turn_id: str,
) -> ToolResultMessage:
    try:
        payload = RecordBodyMetricArgs.model_validate(payload_json)
    except ValidationError as exc:
        return ToolResultMessage(
            tool_call_id=call.id,
            name=call.name,
            result_text=_validation_error_message(exc),
            is_error=True,
        )

    normalized_payload = _normalized_payload_for_key(payload)
    raw_args = _stable_json(payload_json)
    tool_effect_key = _make_tool_effect_key(
        tool_name=call.name,
        normalized_payload=normalized_payload,
    )

    with conn:
        record_body_metric(
            conn,
            session_id=session_id,
            request_id=request_id,
            turn_id=turn_id,
            tool_call_id=call.id,
            kind=payload.kind,
            value_kg_or_pct=payload.value_kg_or_pct,
            raw_args=raw_args,
            tool_effect_key=tool_effect_key,
        )
        result_text = _render_record_body_metric_result(payload)
        _persist_tool_journal(
            conn,
            session_id=session_id,
            request_id=request_id,
            turn_id=turn_id,
            call=call,
            raw_args=raw_args,
            result_text=result_text,
        )

    return ToolResultMessage(
        tool_call_id=call.id,
        name=call.name,
        result_text=result_text,
    )


def _persist_tool_journal(
    conn: sqlite3.Connection,
    *,
    session_id: str,
    request_id: str,
    turn_id: str,
    call: ToolCall,
    raw_args: str,
    result_text: str,
) -> None:
    current_row = _load_turn_row(
        conn,
        session_id=session_id,
        request_id=request_id,
        turn_id=turn_id,
    )
    if current_row is None:
        raise LookupError("chat_turns row disappeared during tool dispatch")

    envelope = _load_tool_messages(current_row["tool_messages"])
    timestamp = _now_iso()
    envelope.entries.append(
        ToolMessageEntry(
            role="assistant",
            tool_call_id=call.id,
            name=call.name,
            arguments_json=raw_args,
            result_text=None,
            ts=timestamp,
        )
    )
    envelope.entries.append(
        ToolMessageEntry(
            role="tool",
            tool_call_id=call.id,
            name=call.name,
            arguments_json=raw_args,
            result_text=result_text,
            ts=timestamp,
        )
    )

    cursor = conn.execute(
        """
        UPDATE chat_turns
        SET state = 'tools_ready',
            tool_messages = ?,
            updated_at = datetime('now')
        WHERE session_id = ? AND request_id = ? AND turn_id = ?
        """,
        (_dump_tool_messages(envelope), session_id, request_id, turn_id),
    )
    if cursor.rowcount != 1:
        raise LookupError("failed to update chat_turns tool journal")


def _record_dropped_tool_call(
    conn: sqlite3.Connection,
    *,
    session_id: str,
    request_id: str,
    turn_id: str,
    envelope: ToolMessagesEnvelope,
) -> int:
    updated_envelope = ToolMessagesEnvelope.model_validate(envelope.model_dump())
    updated_envelope.dropped_tool_calls += 1

    with conn:
        cursor = conn.execute(
            """
            UPDATE chat_turns
            SET tool_messages = ?,
                updated_at = datetime('now')
            WHERE session_id = ? AND request_id = ? AND turn_id = ?
            """,
            (
                _dump_tool_messages(updated_envelope),
                session_id,
                request_id,
                turn_id,
            ),
        )
        if cursor.rowcount != 1:
            raise LookupError("failed to persist dropped_tool_calls")
    return updated_envelope.dropped_tool_calls


def _normalized_payload_for_key(
    payload: RecordSetArgs | RecordBodyMetricArgs,
) -> dict[str, str]:
    raw_payload = payload.model_dump(exclude_none=True, by_alias=True)
    normalized: dict[str, str] = {}
    for key, value in raw_payload.items():
        if key == "exercise":
            normalized[key] = canonicalize_exercise(str(value))
            continue
        if isinstance(value, float):
            normalized[key] = f"{float(value):.4f}"
            continue
        if isinstance(value, int):
            normalized[key] = str(int(value))
            continue
        normalized[key] = str(value)
    return normalized


def _make_tool_effect_key(*, tool_name: str, normalized_payload: dict[str, str]) -> str:
    material = json.dumps(
        [1, tool_name, normalized_payload],
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode()
    return hashlib.sha256(material).hexdigest()


def _render_record_set_result(payload: RecordSetArgs) -> str:
    canonical_exercise = canonicalize_exercise(payload.exercise)
    return (
        "세트를 기록했습니다: "
        f"{canonical_exercise} {format(payload.weight_kg, 'g')}kg "
        f"{payload.reps}회 {payload.sets}세트"
    )


def _render_record_body_metric_result(payload: RecordBodyMetricArgs) -> str:
    labels = {
        "weight_kg": "체중",
        "body_fat_pct": "체지방률",
        "skeletal_muscle_mass": "골격근량",
    }
    unit = "%" if payload.kind == "body_fat_pct" else "kg"
    return (
        "체성분을 기록했습니다: "
        f"{labels[payload.kind]} {format(payload.value_kg_or_pct, 'g')}{unit}"
    )


def _validation_error_message(exc: ValidationError) -> str:
    details = ", ".join(error["msg"] for error in exc.errors())
    return f"도구 인자 검증에 실패했습니다: {details}"


def _load_turn_row(
    conn: sqlite3.Connection,
    *,
    session_id: str,
    request_id: str,
    turn_id: str,
) -> sqlite3.Row | None:
    row = conn.execute(
        """
        SELECT session_id, request_id, turn_id, state, tool_messages
        FROM chat_turns
        WHERE session_id = ? AND request_id = ? AND turn_id = ?
        """,
        (session_id, request_id, turn_id),
    ).fetchone()
    return cast(sqlite3.Row | None, row)


def _load_tool_messages(raw_value: str) -> ToolMessagesEnvelope:
    return ToolMessagesEnvelope.model_validate_json(raw_value)


def _find_result_entry(
    envelope: ToolMessagesEnvelope, *, tool_call_id: str
) -> ToolMessageEntry | None:
    for entry in envelope.entries:
        if entry.role == "tool" and entry.tool_call_id == tool_call_id:
            return entry
    return None


def _parse_arguments_json(raw_value: str) -> tuple[dict[str, Any], str | None]:
    try:
        parsed = json.loads(raw_value)
    except json.JSONDecodeError:
        return {}, "도구 인자 JSON을 해석하지 못했습니다."
    if not isinstance(parsed, dict):
        return {}, "도구 인자 JSON은 객체 형태여야 합니다."
    return parsed, None


def _stable_json(value: dict[str, Any]) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def _dump_tool_messages(envelope: ToolMessagesEnvelope) -> str:
    return json.dumps(envelope.model_dump(mode="json"), ensure_ascii=False, separators=(",", ":"))


def _now_iso() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat()


__all__ = [
    "MULTI_TOOL_LIMIT_MESSAGE",
    "RecordBodyMetricArgs",
    "RecordSetArgs",
    "TOOLS",
    "ToolMessagesEnvelope",
    "ToolResultMessage",
    "dispatch_tool",
]
