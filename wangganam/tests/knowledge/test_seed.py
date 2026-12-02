from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from types import ModuleType

from wangganam.storage.db import connect

PROJECT_ROOT = Path(__file__).resolve().parents[2]
SEED_SCRIPT_PATH = PROJECT_ROOT / "scripts" / "seed_knowledge_index.py"


def load_seed_module() -> ModuleType:
    spec = importlib.util.spec_from_file_location("seed_knowledge_index", SEED_SCRIPT_PATH)
    assert spec is not None
    assert spec.loader is not None

    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_seed_knowledge_index_populates_both_tables_idempotently(tmp_path: Path) -> None:
    summaries_path = tmp_path / "chapter_summaries.md"
    summaries_path.write_text(_fixture_markdown(), encoding="utf-8")
    database_path = tmp_path / "knowledge.db"

    module = load_seed_module()

    assert module.main(["--db", str(database_path), "--summaries", str(summaries_path)]) == 0
    assert module.main(["--db", str(database_path), "--summaries", str(summaries_path)]) == 0

    connection = connect(database_path, role="chat")
    try:
        assert connection.execute("SELECT COUNT(*) FROM knowledge_chapter").fetchone()[0] == 14
        assert connection.execute("SELECT COUNT(*) FROM knowledge_chapter_fts").fetchone()[0] == 14
    finally:
        connection.close()


def _fixture_markdown() -> str:
    chapters = [
        "서론",
        "레버리지와 근육의 길이",
        "가슴",
        "어깨",
        "승모근",
        "광배근",
        "이두근",
        "삼두근",
        "전완근",
        "복근",
        "기립근",
        "대퇴사두근",
        "햄스트링",
        "둔근",
    ]

    lines = ["# 14개 챕터 요약", ""]
    for index, chapter in enumerate(chapters, start=1):
        lines.append(f"## {index}. {chapter}")
        lines.append(f"{chapter} 요약 본문")
        lines.append("")

    return "\n".join(lines).rstrip() + "\n"
