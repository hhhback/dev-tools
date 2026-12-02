from __future__ import annotations

import argparse
import json
import time
import uuid
from collections.abc import Iterable, Iterator
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Final, Literal, cast

import httpx
from pydantic import BaseModel, Field, ValidationError

from wangganam.storage.db import DEFAULT_DB_PATH, connect

DEFAULT_CASES_PATH: Final = Path("scripts/eval_w1_cases.json")
DEFAULT_OUTPUT_PATH: Final = Path("data/eval/eval_w1_summary.json")
DEFAULT_GROUNDING_TRANSCRIPTS_PATH: Final = Path("data/eval/grounding-w1-transcripts.jsonl")
DEFAULT_GROUNDING_CHECKLIST_PATH: Final = Path("data/eval/grounding-w1.md")
VALID_TRACE_STATUSES: Final[frozenset[str]] = frozenset({"in_flight", "ok", "error", "cancelled"})
TERMINAL_TRACE_STATUSES: Final[frozenset[str]] = frozenset({"ok", "error", "cancelled"})
VALID_TRACE_CALL_KINDS: Final[frozenset[str]] = frozenset(
    {"chat_primary", "chat_tool_followup", "extract"}
)
VALID_TRACE_ROLES: Final[frozenset[str]] = frozenset({"chat", "extract"})


class EvalError(RuntimeError):
    """평가 실패를 사용자에게 간결하게 전달한다."""


class EvalCase(BaseModel):
    id: str
    suite: Literal["latency", "grounding"]
    message: str
    expected_anchors: list[str] = Field(default_factory=list)
    information_bearing: bool = False


class EvalManifest(BaseModel):
    warmup_message: str
    cases: list[EvalCase]


LATENCY_CASES: Final[tuple[EvalCase, ...]] = (
    EvalCase(
        id="latency-rpe",
        suite="latency",
        message="RPE가 뭐야?",
    ),
    EvalCase(
        id="latency-double-progression",
        suite="latency",
        message="더블 프로그레션을 짧게 설명해 줘.",
    ),
    EvalCase(
        id="latency-lats",
        suite="latency",
        message="광배근 운동 핵심만 간단히 알려줘.",
    ),
    EvalCase(
        id="latency-split",
        suite="latency",
        message=(
            "저는 운동 초보고 헬스장에 다니며 월수금에 운동해요. "
            "주 3회 분할 원칙을 짧게 설명해 줘."
        ),
        information_bearing=True,
    ),
    EvalCase(
        id="latency-autoregulation",
        suite="latency",
        message="오토레귤레이션이란?",
    ),
)


@dataclass(slots=True)
class EmittedTurn:
    case_id: str
    prompt: str
    session_id: str
    request_id: str
    turn_id: str
    total_ms: int
    first_token_ms: int | None
    transcript: str
    timestamp_iso: str


@dataclass(slots=True)
class TraceSummary:
    request_ids: list[str]
    row_count: int
    status_counts: dict[str, int]


@dataclass(slots=True)
class EvalSummary:
    suite: str
    measured_turns: list[EmittedTurn]
    trace: TraceSummary


@dataclass(slots=True)
class GroundingArtifacts:
    transcripts_path: Path
    checklist_path: Path


def main() -> int:
    args = parse_args()
    manifest = load_manifest(args.cases_path)
    measured_turns = run_suite(
        base_url=args.base_url,
        suite=args.suite,
        manifest=manifest,
        timeout_seconds=args.timeout_seconds,
    )
    trace_summary = verify_trace_rows(db_path=args.db_path, emitted_turns=measured_turns)
    write_summary(
        output_path=args.output_path,
        summary=EvalSummary(
            suite=args.suite,
            measured_turns=measured_turns,
            trace=trace_summary,
        ),
    )
    grounding_artifacts: GroundingArtifacts | None = None
    if args.suite == "latency":
        assert_latency_budget(measured_turns)
    if args.suite == "grounding":
        grounding_artifacts = write_grounding_artifacts(
            measured_turns=measured_turns,
            manifest=manifest,
        )

    result = {
        "suite": args.suite,
        "turn_count": len(measured_turns),
        "trace_row_count": trace_summary.row_count,
        "request_ids": trace_summary.request_ids,
        "status_counts": trace_summary.status_counts,
        "output": str(args.output_path),
    }
    if grounding_artifacts is not None:
        result["transcripts_output"] = str(grounding_artifacts.transcripts_path)
        result["checklist_output"] = str(grounding_artifacts.checklist_path)

    print(
        json.dumps(
            result,
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="wangganam W1 evaluation harness")
    parser.add_argument("--base-url", required=True, help="예: http://127.0.0.1:8000")
    parser.add_argument("--suite", choices=("latency", "grounding"), required=True)
    parser.add_argument("--db-path", type=Path, default=DEFAULT_DB_PATH)
    parser.add_argument("--cases-path", type=Path, default=DEFAULT_CASES_PATH)
    parser.add_argument("--output-path", type=Path, default=DEFAULT_OUTPUT_PATH)
    parser.add_argument("--timeout-seconds", type=float, default=120.0)
    return parser.parse_args()


def load_manifest(path: Path) -> EvalManifest:
    if not path.exists():
        raise EvalError(f"평가 케이스 파일이 없습니다: {path}")
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        return EvalManifest.model_validate(raw)
    except (json.JSONDecodeError, ValidationError) as exc:
        raise EvalError(f"평가 케이스 파일 형식이 올바르지 않습니다: {path}") from exc


def run_suite(
    *,
    base_url: str,
    suite: Literal["latency", "grounding"],
    manifest: EvalManifest,
    timeout_seconds: float,
) -> list[EmittedTurn]:
    cases = list(LATENCY_CASES) if suite == "latency" else [
        case for case in manifest.cases if case.suite == suite
    ]
    if not cases:
        raise EvalError(f"{suite} 스위트에 등록된 케이스가 없습니다.")

    with httpx.Client(timeout=timeout_seconds) as client:
        _run_turn(
            client=client,
            base_url=base_url,
            case_id="warmup",
            message=manifest.warmup_message,
            session_id=f"warmup-{uuid.uuid4().hex}",
        )

        measured_turns: list[EmittedTurn] = []
        for case in cases:
            measured_turns.append(
                _run_turn(
                    client=client,
                    base_url=base_url,
                    case_id=case.id,
                    message=case.message,
                    session_id=f"{suite}-{uuid.uuid4().hex}",
                )
            )
    return measured_turns


def _run_turn(
    *,
    client: httpx.Client,
    base_url: str,
    case_id: str,
    message: str,
    session_id: str,
) -> EmittedTurn:
    request_id = uuid.uuid4().hex
    started_at = time.perf_counter()
    first_token_ms: int | None = None
    turn_id: str | None = None
    transcript_parts: list[str] = []

    try:
        with client.stream(
            "POST",
            f"{base_url.rstrip('/')}/chat",
            json={
                "session_id": session_id,
                "request_id": request_id,
                "message": message,
            },
            headers={"Accept": "text/event-stream"},
        ) as response:
            response.raise_for_status()

            for event_name, payload in iter_sse_events(response.iter_lines()):
                if event_name == "meta":
                    meta = parse_meta_payload(payload)
                    if meta["session_id"] != session_id or meta["request_id"] != request_id:
                        raise EvalError(f"{case_id}: meta 이벤트 상관관계가 요청과 다릅니다.")
                    turn_id = meta["turn_id"]
                    continue

                if event_name == "chunk":
                    if first_token_ms is None:
                        first_token_ms = int((time.perf_counter() - started_at) * 1000)
                    transcript_parts.append(extract_text_payload(payload))
                    continue

                if event_name == "finish":
                    break
    except httpx.HTTPError as exc:
        raise EvalError(f"{case_id}: /chat 호출이 실패했습니다: {exc}") from exc

    total_ms = int((time.perf_counter() - started_at) * 1000)
    if turn_id is None:
        raise EvalError(f"{case_id}: meta 이벤트에서 turn_id 를 받지 못했습니다.")

    return EmittedTurn(
        case_id=case_id,
        prompt=message,
        session_id=session_id,
        request_id=request_id,
        turn_id=turn_id,
        total_ms=total_ms,
        first_token_ms=first_token_ms,
        transcript="".join(transcript_parts),
        timestamp_iso=datetime.now(UTC).isoformat(),
    )


FIRST_TOKEN_BUDGET_MS = 1000
TOTAL_BUDGET_MS = 6000


def assert_latency_budget(measured_turns: list[EmittedTurn]) -> None:
    breaches: list[str] = []
    for turn in measured_turns:
        if turn.first_token_ms is None:
            breaches.append(f"{turn.case_id}: 첫 토큰 시간이 비어 있습니다.")
            continue
        if turn.first_token_ms > FIRST_TOKEN_BUDGET_MS:
            breaches.append(
                f"{turn.case_id}: first_token_ms={turn.first_token_ms}ms "
                f"(허용 {FIRST_TOKEN_BUDGET_MS}ms)"
            )
        if turn.total_ms > TOTAL_BUDGET_MS:
            breaches.append(
                f"{turn.case_id}: total_ms={turn.total_ms}ms (허용 {TOTAL_BUDGET_MS}ms)"
            )

    if breaches:
        raise EvalError("latency 예산을 초과했습니다: " + "; ".join(breaches))


def iter_sse_events(lines: Iterable[str | bytes]) -> Iterator[tuple[str, str]]:
    event_name = "message"
    data_lines: list[str] = []

    for raw_line in lines:
        line = raw_line.decode("utf-8") if isinstance(raw_line, bytes) else raw_line
        if line == "":
            if data_lines:
                yield event_name, "\n".join(data_lines)
            event_name = "message"
            data_lines = []
            continue
        if line.startswith(":"):
            continue
        if line.startswith("event:"):
            event_name = line.removeprefix("event:").strip()
            continue
        if line.startswith("data:"):
            data_lines.append(line.removeprefix("data:").lstrip())

    if data_lines:
        yield event_name, "\n".join(data_lines)


def parse_meta_payload(payload: str) -> dict[str, str]:
    parsed = json.loads(payload)
    if not isinstance(parsed, dict):
        raise EvalError("meta 이벤트 형식이 올바르지 않습니다.")

    session_id_raw = parsed.get("session_id")
    request_id_raw = parsed.get("request_id")
    turn_id_raw = parsed.get("turn_id")
    if not all(
        isinstance(value, str) and value
        for value in (session_id_raw, request_id_raw, turn_id_raw)
    ):
        raise EvalError("meta 이벤트에 session_id/request_id/turn_id 가 모두 있어야 합니다.")

    session_id = cast(str, session_id_raw)
    request_id = cast(str, request_id_raw)
    turn_id = cast(str, turn_id_raw)
    return {"session_id": session_id, "request_id": request_id, "turn_id": turn_id}


def extract_text_payload(payload: str) -> str:
    try:
        parsed = json.loads(payload)
    except json.JSONDecodeError:
        return payload

    if isinstance(parsed, dict):
        for key in ("text", "delta", "content", "assistant_text", "token"):
            value = parsed.get(key)
            if isinstance(value, str):
                return value
    if isinstance(parsed, str):
        return parsed
    return ""


def verify_trace_rows(*, db_path: Path, emitted_turns: list[EmittedTurn]) -> TraceSummary:
    expected = {turn.request_id: turn for turn in emitted_turns}
    if not expected:
        raise EvalError("검증할 request_id 가 없습니다.")

    connection = connect(db_path, role="eval")
    try:
        placeholders = ", ".join("?" for _ in expected)
        rows = connection.execute(
            f"""
            SELECT
              id,
              ts,
              session_id,
              turn_id,
              request_id,
              provider,
              model,
              role,
              call_kind,
              attempt,
              latency_ms,
              timeout_ms,
              status
            FROM llm_trace
            WHERE request_id IN ({placeholders})
            ORDER BY request_id, call_kind, attempt, id
            """,
            tuple(expected.keys()),
        ).fetchall()
    finally:
        connection.close()

    if not rows:
        raise EvalError("llm_trace 에 해당 request_id 행이 없습니다.")

    attempts_by_key: dict[tuple[str, str], list[int]] = {}
    seen_request_ids: set[str] = set()
    status_counts: dict[str, int] = {}

    for row in rows:
        row_id = int(row["id"])
        request_id = str(row["request_id"])
        call_kind = str(row["call_kind"])
        status = str(row["status"])

        _assert_required_trace_fields(row=row, row_id=row_id)
        _assert_trace_correlation(row=row, expected_turn=expected[request_id], row_id=row_id)
        _assert_trace_enums(row=row, row_id=row_id)
        _assert_trace_status_ttl(row=row, row_id=row_id)

        attempts_by_key.setdefault((request_id, call_kind), []).append(int(row["attempt"]))
        seen_request_ids.add(request_id)
        status_counts[status] = status_counts.get(status, 0) + 1

    missing_request_ids = sorted(set(expected) - seen_request_ids)
    if missing_request_ids:
        raise EvalError(f"llm_trace 에 누락된 request_id 가 있습니다: {missing_request_ids}")

    for request_and_kind, attempts in attempts_by_key.items():
        expected_attempts = list(range(1, len(attempts) + 1))
        if attempts != expected_attempts:
            request_id, call_kind = request_and_kind
            raise EvalError(
                "연속되지 않은 attempt 시퀀스를 감지했습니다: "
                f"request_id={request_id}, call_kind={call_kind}, attempts={attempts}"
            )

    return TraceSummary(
        request_ids=sorted(expected.keys()),
        row_count=len(rows),
        status_counts=status_counts,
    )


def _assert_required_trace_fields(*, row: Any, row_id: int) -> None:
    required_columns = (
        "session_id",
        "turn_id",
        "request_id",
        "call_kind",
        "attempt",
        "latency_ms",
        "timeout_ms",
        "provider",
        "model",
        "role",
        "status",
    )
    for column in required_columns:
        value = row[column]
        if value is None:
            raise EvalError(f"llm_trace row {row_id} 의 {column} 값이 비어 있습니다.")
        if isinstance(value, str) and not value.strip():
            raise EvalError(f"llm_trace row {row_id} 의 {column} 값이 비어 있습니다.")


def _assert_trace_correlation(*, row: Any, expected_turn: EmittedTurn, row_id: int) -> None:
    if row["session_id"] != expected_turn.session_id:
        raise EvalError(
            f"llm_trace row {row_id} 의 session_id 가 예상값과 다릅니다: {row['session_id']}"
        )
    if row["turn_id"] != expected_turn.turn_id:
        raise EvalError(f"llm_trace row {row_id} 의 turn_id 가 예상값과 다릅니다: {row['turn_id']}")


def _assert_trace_enums(*, row: Any, row_id: int) -> None:
    if row["status"] not in VALID_TRACE_STATUSES:
        raise EvalError(f"llm_trace row {row_id} 의 status 가 허용 범위를 벗어났습니다.")
    if row["call_kind"] not in VALID_TRACE_CALL_KINDS:
        raise EvalError(f"llm_trace row {row_id} 의 call_kind 가 허용 범위를 벗어났습니다.")
    if row["role"] not in VALID_TRACE_ROLES:
        raise EvalError(f"llm_trace row {row_id} 의 role 이 허용 범위를 벗어났습니다.")


def _assert_trace_status_ttl(*, row: Any, row_id: int) -> None:
    status = str(row["status"])
    timeout_ms = int(row["timeout_ms"])
    if status in TERMINAL_TRACE_STATUSES:
        return

    row_ts = parse_sqlite_timestamp(str(row["ts"]))
    age_ms = int((datetime.now(UTC) - row_ts).total_seconds() * 1000)
    if age_ms > timeout_ms:
        raise EvalError(
            f"llm_trace row {row_id} 가 timeout_ms 를 넘긴 in_flight 상태입니다: {age_ms}ms"
        )


def parse_sqlite_timestamp(value: str) -> datetime:
    normalized = value.replace(" ", "T")
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise EvalError(f"SQLite timestamp 형식이 올바르지 않습니다: {value}") from exc

    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def write_grounding_artifacts(
    *,
    measured_turns: list[EmittedTurn],
    manifest: EvalManifest,
    transcripts_path: Path = DEFAULT_GROUNDING_TRANSCRIPTS_PATH,
    checklist_path: Path = DEFAULT_GROUNDING_CHECKLIST_PATH,
) -> GroundingArtifacts:
    case_by_id = {case.id: case for case in manifest.cases if case.suite == "grounding"}
    if not case_by_id:
        raise EvalError("grounding 스위트 앵커 정의를 찾지 못했습니다.")

    transcripts_path.parent.mkdir(parents=True, exist_ok=True)
    transcript_lines: list[str] = []
    checklist_lines = [
        "# W1 Grounding 수동 검증",
        "",
        "아래 5개 프롬프트의 응답을 코퍼스 앵커 기준으로 수동 판정하세요.",
        "각 앵커는 직접 체크하고, 마지막 Verdict 줄도 사람이 작성해야 합니다.",
        "",
    ]

    for index, turn in enumerate(measured_turns, start=1):
        case = case_by_id.get(turn.case_id)
        if case is None:
            raise EvalError(f"grounding 케이스 정의를 찾지 못했습니다: {turn.case_id}")

        transcript_lines.append(
            json.dumps(
                {
                    "prompt": turn.prompt,
                    "request_id": turn.request_id,
                    "turn_id": turn.turn_id,
                    "assistant_text": turn.transcript,
                    "timestamp_iso": turn.timestamp_iso,
                },
                ensure_ascii=False,
            )
        )

        checklist_lines.extend(
            [
                f"## {index}. {turn.prompt}",
                f"request_id: `{turn.request_id}`",
                f"turn_id: `{turn.turn_id}`",
                "",
                "### assistant_text",
                "~~~text",
                turn.transcript,
                "~~~",
                "",
                "### 코퍼스 앵커",
            ]
        )
        checklist_lines.extend(
            f"[ ] Pass / [ ] Fail - {anchor}" for anchor in case.expected_anchors
        )
        checklist_lines.extend(
            [
                "",
                "Verdict: __________ (manual)",
                "",
            ]
        )

    transcripts_path.write_text("\n".join(transcript_lines) + "\n", encoding="utf-8")
    checklist_path.write_text("\n".join(checklist_lines), encoding="utf-8")
    return GroundingArtifacts(
        transcripts_path=transcripts_path,
        checklist_path=checklist_path,
    )


def write_summary(*, output_path: Path, summary: EvalSummary) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "suite": summary.suite,
        "measured_turns": [asdict(turn) for turn in summary.measured_turns],
        "trace": asdict(summary.trace),
    }
    output_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except EvalError as exc:
        print(f"[평가 실패] {exc}")
        raise SystemExit(1) from exc
