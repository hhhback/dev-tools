from __future__ import annotations

import argparse
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from sqlite3 import Connection
from typing import Final, Protocol

PROJECT_ROOT = Path(__file__).resolve().parents[1]
SRC_ROOT = PROJECT_ROOT / "src"

DEFAULT_DB_PATH: Final = PROJECT_ROOT / "data" / "wangganam.db"
DEFAULT_SUMMARIES_PATH: Final = PROJECT_ROOT / "examples" / "knowledge.md"
EXPECTED_CHAPTER_COUNT: Final = 14
CHAPTER_HEADING_RE = re.compile(r"^##\s+(?P<number>\d+)\.\s+(?P<title>.+)$", re.MULTILINE)
TOKEN_RE = re.compile(r"[0-9A-Za-z가-힣]+")
GENERIC_KEYWORDS: Final[frozenset[str]] = frozenset({"운동", "자세", "루틴", "방법"})
CHAPTER_KEYWORD_ALIASES: Final[dict[str, tuple[str, ...]]] = {
    "가슴": ("벤치", "벤치프레스", "체스트", "플라이"),
    "어깨": ("숄더", "사이드", "레터럴", "레이즈", "사레레"),
    "승모근": ("승모", "슈러그", "로우"),
    "광배근": ("광배", "랫풀다운", "풀다운", "풀업"),
    "이두근": ("이두", "컬", "바이셉"),
    "삼두근": ("삼두", "푸시다운", "익스텐션", "JM프레스"),
    "전완근": ("전완", "리스트컬", "리스트익스텐션"),
    "복근": ("복직근", "복사근", "크런치", "싯업"),
    "기립근": ("기립", "백익스텐션", "굿모닝", "데드리프트"),
    "대퇴사두근": ("대퇴사두", "스쿼트", "레그익스텐션"),
    "햄스트링": ("레그컬", "힙힌지", "루마니안", "데드리프트"),
    "둔근": ("힙쓰러스트", "런지", "스플릿스쿼트", "어브덕션"),
}
TRIMMABLE_MUSCLE_SUFFIXES: Final[dict[str, str]] = {
    "승모근": "승모",
    "광배근": "광배",
    "이두근": "이두",
    "삼두근": "삼두",
    "전완근": "전완",
    "기립근": "기립",
    "대퇴사두근": "대퇴사두",
}


@dataclass(frozen=True)
class SeedChapter:
    id: int
    chapter_no: int
    title: str
    content: str
    keywords: str
    summary: str


def parse_chapter_summaries(markdown: str) -> list[SeedChapter]:
    matches = list(CHAPTER_HEADING_RE.finditer(markdown))
    if len(matches) != EXPECTED_CHAPTER_COUNT:
        raise ValueError(f"Expected {EXPECTED_CHAPTER_COUNT} chapter blocks, found {len(matches)}.")

    chapters: list[SeedChapter] = []
    for index, match in enumerate(matches):
        chapter_no = int(match.group("number"))
        title = match.group("title").strip()
        start = match.end()
        end = matches[index + 1].start() if index + 1 < len(matches) else len(markdown)
        body = markdown[start:end].strip()
        if not body:
            raise ValueError(f"Chapter {chapter_no} ({title}) has no body text.")

        chapters.append(
            SeedChapter(
                id=chapter_no,
                chapter_no=chapter_no,
                title=title,
                content=body,
                keywords=derive_keywords(title, body),
                summary=body,
            )
        )

    return chapters


def derive_keywords(title: str, body: str) -> str:
    tokens = [title]
    trimmed_title = TRIMMABLE_MUSCLE_SUFFIXES.get(title)
    if trimmed_title is not None:
        tokens.append(trimmed_title)
    tokens.extend(CHAPTER_KEYWORD_ALIASES.get(title, ()))

    # FTS5 unicode61 handles Hangul as whole tokens but does not stem Korean,
    # so early-body terms provide a small retrieval boost for common exercise names.
    for token in TOKEN_RE.findall("\n".join(body.splitlines()[:8])):
        if len(token) <= 1 or token in GENERIC_KEYWORDS:
            continue
        tokens.append(token)

    return " ".join(_dedupe(tokens))


def validate_schema(connection: Connection) -> None:
    chapter_columns = {
        row[1] for row in connection.execute("PRAGMA table_info('knowledge_chapter')").fetchall()
    }
    expected_chapter_columns = {"id", "chapter_no", "title", "content", "keywords", "summary"}
    if chapter_columns != expected_chapter_columns:
        raise RuntimeError(
            "knowledge_chapter schema mismatch. "
            f"Expected {sorted(expected_chapter_columns)}, found {sorted(chapter_columns)}."
        )

    fts_columns = {
        row[1]
        for row in connection.execute(
            "PRAGMA table_info('knowledge_chapter_fts')"
        ).fetchall()
    }
    expected_fts_columns = {"title", "content", "keywords", "summary"}
    if not expected_fts_columns.issubset(fts_columns):
        raise RuntimeError(
            "knowledge_chapter_fts schema mismatch. "
            f"Expected at least {sorted(expected_fts_columns)}, found {sorted(fts_columns)}."
        )


def seed_index(connection: Connection, chapters: list[SeedChapter]) -> None:
    validate_schema(connection)
    try:
        connection.execute("BEGIN IMMEDIATE")
        connection.execute("DELETE FROM knowledge_chapter")
        connection.executemany(
            """
            INSERT INTO knowledge_chapter (id, chapter_no, title, content, keywords, summary)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    chapter.id,
                    chapter.chapter_no,
                    chapter.title,
                    chapter.content,
                    chapter.keywords,
                    chapter.summary,
                )
                for chapter in chapters
            ],
        )
        connection.execute(
            "INSERT INTO knowledge_chapter_fts(knowledge_chapter_fts) VALUES ('rebuild')"
        )
        connection.execute("COMMIT")
    except Exception:
        if connection.in_transaction:
            connection.execute("ROLLBACK")
        raise


def load_chapters(path: Path) -> list[SeedChapter]:
    return parse_chapter_summaries(path.read_text(encoding="utf-8"))


class ConnectFn(Protocol):
    def __call__(self, path: Path, *, role: str) -> Connection: ...


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Seed the Tier 2 knowledge FTS index.")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite DB path")
    parser.add_argument(
        "--summaries",
        type=Path,
        default=DEFAULT_SUMMARIES_PATH,
        help="Path to a Markdown file with 14 numbered sections",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    chapters = load_chapters(args.summaries)
    connect = _load_connect()

    connection = connect(args.db, role="chat")
    try:
        seed_index(connection, chapters)
    finally:
        connection.close()

    print(f"Seeded {len(chapters)} chapters into {args.db}")
    return 0


def _dedupe(values: list[str]) -> list[str]:
    seen: set[str] = set()
    deduped: list[str] = []
    for value in values:
        normalized = value.strip()
        if not normalized or normalized in seen:
            continue
        seen.add(normalized)
        deduped.append(normalized)
    return deduped


def _load_connect() -> ConnectFn:
    if str(SRC_ROOT) not in sys.path:
        sys.path.insert(0, str(SRC_ROOT))

    from wangganam.storage.db import connect

    return connect


if __name__ == "__main__":
    raise SystemExit(main())
