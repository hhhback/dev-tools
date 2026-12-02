from __future__ import annotations

import re
from dataclasses import dataclass
from sqlite3 import Connection
from typing import Final

TOKEN_RE = re.compile(r"[0-9A-Za-z가-힣]+")
QUERY_FILLER_TOKENS: Final[frozenset[str]] = frozenset({"운동", "자세", "루틴", "방법"})

# Calibrated against data/knowledge/chapter_summaries.md after negating SQLite's
# bm25() output. The 5 AC11 positives land around 2.2-7.8, while filler-only
# or weak incidental matches stay near zero, so 1.0 filters noise with margin.
DEFAULT_SCORE_THRESHOLD: Final[float] = 1.0

SEARCH_SQL: Final[str] = """
SELECT
  c.title AS chapter,
  c.content AS body,
  bm25(knowledge_chapter_fts) AS raw_score
FROM knowledge_chapter_fts
JOIN knowledge_chapter AS c
  ON c.id = knowledge_chapter_fts.rowid
WHERE knowledge_chapter_fts MATCH ?
ORDER BY raw_score ASC
LIMIT ?
"""


@dataclass(frozen=True)
class ChapterHit:
    chapter: str
    body: str
    score: float


def retrieve_chapters(
    conn: Connection,
    query: str,
    top_k: int = 1,
    score_threshold: float | None = None,
) -> list[ChapterHit]:
    """Return the most relevant knowledge chapters for a Korean query."""

    if top_k < 1:
        return []

    match_query = normalize_match_query(query)
    if not match_query:
        return []

    threshold = DEFAULT_SCORE_THRESHOLD if score_threshold is None else score_threshold
    rows = conn.execute(SEARCH_SQL, (match_query, top_k)).fetchall()

    hits: list[ChapterHit] = []
    for row in rows:
        chapter, body, raw_score = row
        score = -float(raw_score)
        if score < threshold:
            continue
        hits.append(ChapterHit(chapter=str(chapter), body=str(body), score=score))

    return hits


def normalize_match_query(query: str) -> str:
    # unicode61 already tokenizes Hangul word boundaries well enough for W1.
    # The extra normalization here mainly strips punctuation and drops a small
    # set of generic Korean filler terms so BM25 focuses on muscle/exercise words.
    tokens = [
        token
        for token in TOKEN_RE.findall(query)
        if len(token) > 1 and token not in QUERY_FILLER_TOKENS
    ]
    if not tokens:
        tokens = [token for token in TOKEN_RE.findall(query) if len(token) > 1]
    if not tokens:
        return ""

    return " OR ".join(f'"{token}"' for token in _dedupe(tokens))


def _dedupe(tokens: list[str]) -> list[str]:
    seen: set[str] = set()
    deduped: list[str] = []
    for token in tokens:
        if token in seen:
            continue
        seen.add(token)
        deduped.append(token)
    return deduped
