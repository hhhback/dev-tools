from __future__ import annotations

import importlib.util
import itertools
import json
import sys
from pathlib import Path
from types import ModuleType

import httpx
import pytest

from wangganam.storage.db import connect

PROJECT_ROOT = Path(__file__).resolve().parents[2]
EVAL_SCRIPT_PATH = PROJECT_ROOT / "scripts" / "eval_w1.py"
CASES_PATH = PROJECT_ROOT / "scripts" / "eval_w1_cases.json"


def load_eval_module() -> ModuleType:
    spec = importlib.util.spec_from_file_location("eval_w1_script", EVAL_SCRIPT_PATH)
    assert spec is not None
    assert spec.loader is not None

    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_grounding_suite_writes_transcripts_and_checklist(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    module = load_eval_module()
    manifest = module.load_manifest(CASES_PATH)
    grounding_cases = [case for case in manifest.cases if case.suite == "grounding"]
    response_by_prompt = {
        case.message: f"{case.id} 응답 첫 줄\n{case.id} 응답 둘째 줄"
        for case in grounding_cases
    }
    response_by_prompt[manifest.warmup_message] = "준비되었습니다."
    db_path = tmp_path / "eval.db"
    turn_counter = itertools.count(1)

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/chat"
        payload = json.loads(request.content.decode("utf-8"))
        session_id = str(payload["session_id"])
        request_id = str(payload["request_id"])
        prompt = str(payload["message"])
        assistant_text = response_by_prompt[prompt]
        turn_id = f"turn-{next(turn_counter)}"
        _insert_trace_row(
            db_path=db_path,
            session_id=session_id,
            request_id=request_id,
            turn_id=turn_id,
        )

        body = "\n".join(
            [
                "event: meta",
                (
                    "data: "
                    + json.dumps(
                        {
                            "session_id": session_id,
                            "request_id": request_id,
                            "turn_id": turn_id,
                        },
                        ensure_ascii=False,
                    )
                ),
                "",
                "event: chunk",
                (
                    "data: "
                    + json.dumps(
                        {"text": assistant_text},
                        ensure_ascii=False,
                    )
                ),
                "",
                "event: finish",
                "data: {}",
                "",
            ]
        )
        return httpx.Response(
            200,
            headers={"content-type": "text/event-stream"},
            content=body.encode("utf-8"),
        )

    transport = httpx.MockTransport(handler)
    real_client = httpx.Client

    def client_factory(*args: object, **kwargs: object) -> httpx.Client:
        del args
        timeout = kwargs.get("timeout", 120.0)
        return real_client(transport=transport, timeout=timeout)

    monkeypatch.setattr(module.httpx, "Client", client_factory)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "eval_w1.py",
            "--base-url",
            "http://testserver",
            "--suite",
            "grounding",
            "--cases-path",
            str(CASES_PATH),
            "--db-path",
            str(db_path),
        ],
    )

    assert module.main() == 0

    transcripts_path = tmp_path / "data" / "eval" / "grounding-w1-transcripts.jsonl"
    checklist_path = tmp_path / "data" / "eval" / "grounding-w1.md"

    transcript_rows = [
        json.loads(line)
        for line in transcripts_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    assert len(transcript_rows) == 5
    assert {row["prompt"] for row in transcript_rows} == {case.message for case in grounding_cases}
    for row in transcript_rows:
        assert row["assistant_text"] == response_by_prompt[row["prompt"]]
        assert row["request_id"]
        assert row["turn_id"]
        assert row["timestamp_iso"]

    checklist = checklist_path.read_text(encoding="utf-8")
    assert checklist.count("Verdict: __________ (manual)") == 5
    assert checklist.count("[ ] Pass / [ ] Fail") == sum(
        len(case.expected_anchors) for case in grounding_cases
    )
    for case in grounding_cases:
        assert case.message in checklist
        assert response_by_prompt[case.message] in checklist
        for anchor in case.expected_anchors:
            assert anchor in checklist


def _insert_trace_row(*, db_path: Path, session_id: str, request_id: str, turn_id: str) -> None:
    connection = connect(db_path, role="chat")
    try:
        connection.execute(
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
              status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                session_id,
                turn_id,
                request_id,
                "mock",
                "mock-model",
                "chat",
                "chat_primary",
                1,
                0,
                0,
                12,
                4,
                1000,
                "ok",
            ),
        )
    finally:
        connection.close()
