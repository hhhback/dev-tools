from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from types import ModuleType

import pytest

from wangganam.knowledge import retrieve_chapters
from wangganam.knowledge.retrieval import DEFAULT_SCORE_THRESHOLD
from wangganam.storage.db import connect

PROJECT_ROOT = Path(__file__).resolve().parents[2]
SEED_SCRIPT_PATH = PROJECT_ROOT / "scripts" / "seed_knowledge_index.py"
EXAMPLE_SUMMARIES_PATH = PROJECT_ROOT / "examples" / "knowledge.md"


def load_seed_module() -> ModuleType:
    spec = importlib.util.spec_from_file_location("seed_knowledge_index", SEED_SCRIPT_PATH)
    assert spec is not None
    assert spec.loader is not None

    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture()
def seeded_connection(tmp_path: Path):
    database_path = tmp_path / "retrieval.db"
    module = load_seed_module()
    assert module.main(["--db", str(database_path), "--summaries", str(EXAMPLE_SUMMARIES_PATH)]) == 0

    connection = connect(database_path, role="chat")
    try:
        yield connection
    finally:
        connection.close()


@pytest.mark.parametrize(
    ("query", "expected_chapters"),
    [
        ("광배근 운동", {"광배근"}),
        ("벤치 자세", {"가슴"}),
        ("스쿼트", {"대퇴사두근", "둔근"}),
        ("어깨 사이드 레이즈", {"어깨"}),
        ("햄스트링 운동", {"햄스트링"}),
    ],
)
def test_retrieve_chapters_matches_ac11_cases(
    seeded_connection,
    query: str,
    expected_chapters: set[str],
) -> None:
    hits = retrieve_chapters(
        seeded_connection,
        query,
        score_threshold=DEFAULT_SCORE_THRESHOLD,
    )

    assert hits
    assert hits[0].chapter in expected_chapters
    assert hits[0].score >= DEFAULT_SCORE_THRESHOLD


def test_retrieve_chapters_returns_empty_for_non_knowledge_query(seeded_connection) -> None:
    assert retrieve_chapters(
        seeded_connection,
        "오늘 컨디션 안 좋아",
        score_threshold=DEFAULT_SCORE_THRESHOLD,
    ) == []
