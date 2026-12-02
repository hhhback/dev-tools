from __future__ import annotations

from pathlib import Path


def load_tier1_corpus(data_root: Path) -> str:
    """Load the stable Tier 1 corpus block in deterministic order."""

    knowledge_root = data_root / "knowledge"
    routines_root = knowledge_root / "routines"

    paths = [
        knowledge_root / "methodology.md",
        *sorted(routines_root.glob("*.md"), key=lambda path: path.name),
        knowledge_root / "chapter_summaries.md",
    ]

    parts: list[str] = []
    for path in paths:
        if not path.exists():
            raise FileNotFoundError(path)

        text = path.read_text(encoding="utf-8").strip()
        if text:
            parts.append(text)

    corpus = "\n\n".join(parts).strip()
    if not corpus:
        raise ValueError("Tier 1 corpus is empty.")

    return corpus

