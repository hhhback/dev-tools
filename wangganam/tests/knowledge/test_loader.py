from __future__ import annotations

import re
from pathlib import Path

from wangganam.knowledge import load_tier1_corpus


def write_fixture(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


def test_load_tier1_corpus_returns_non_empty_korean_text(tmp_path: Path) -> None:
    write_fixture(tmp_path / "knowledge" / "methodology.md", "방법론 본문")
    write_fixture(tmp_path / "knowledge" / "routines" / "무분할.md", "무분할 루틴")
    write_fixture(tmp_path / "knowledge" / "routines" / "2분할.md", "2분할 루틴")
    write_fixture(tmp_path / "knowledge" / "routines" / "3분할.md", "3분할 루틴")
    write_fixture(tmp_path / "knowledge" / "routines" / "상급자.md", "상급자 루틴")
    write_fixture(tmp_path / "knowledge" / "chapter_summaries.md", "챕터 요약")

    corpus = load_tier1_corpus(tmp_path)

    assert corpus
    assert re.search(r"[가-힣]", corpus)


def test_load_tier1_corpus_uses_deterministic_order(tmp_path: Path) -> None:
    write_fixture(tmp_path / "knowledge" / "methodology.md", "방법론")
    write_fixture(tmp_path / "knowledge" / "routines" / "상급자.md", "상급자")
    write_fixture(tmp_path / "knowledge" / "routines" / "무분할.md", "무분할")
    write_fixture(tmp_path / "knowledge" / "routines" / "3분할.md", "3분할")
    write_fixture(tmp_path / "knowledge" / "routines" / "2분할.md", "2분할")
    write_fixture(tmp_path / "knowledge" / "chapter_summaries.md", "챕터")

    corpus = load_tier1_corpus(tmp_path)

    assert corpus == "\n\n".join(["방법론", "2분할", "3분할", "무분할", "상급자", "챕터"])
