from __future__ import annotations

import logging
import unicodedata
from dataclasses import dataclass, field
from typing import Literal

from .codebook import LABEL_AXIS, MemoryAxis, is_codebook_hit

logger = logging.getLogger(__name__)
MAX_SOURCE_TEXT_LENGTH = 200
DropReason = Literal["axis_mismatch", "codebook_miss"]


@dataclass(frozen=True, slots=True)
class SanitizedFact:
    label: str
    code: str
    source_text: str | None = None


@dataclass(frozen=True, slots=True)
class SanitizedProfile:
    user_info: list[SanitizedFact] = field(default_factory=list)
    explicit_preferences: list[SanitizedFact] = field(default_factory=list)
    implicit_preferences: list[SanitizedFact] = field(default_factory=list)


def sanitize_profile(
    raw_extraction: dict[str, object],
    *,
    session_id: str,
    source_turn_id: str,
) -> SanitizedProfile:
    buckets: dict[MemoryAxis, list[SanitizedFact]] = {
        "user_info": [],
        "explicit_preferences": [],
        "implicit_preferences": [],
    }

    for axis in ("user_info", "explicit_preferences", "implicit_preferences"):
        raw_entries = raw_extraction.get(axis, [])
        if not isinstance(raw_entries, list):
            continue

        typed_axis = axis
        for entry in raw_entries:
            label, code, source_text = _coerce_entry(entry)
            expected_axis = LABEL_AXIS.get(label)
            if expected_axis is None or not is_codebook_hit(label, code):
                _log_drop(
                    reason="codebook_miss",
                    label=label,
                    code=code,
                    session_id=session_id,
                    source_turn_id=source_turn_id,
                )
                continue
            if expected_axis != typed_axis:
                _log_drop(
                    reason="axis_mismatch",
                    label=label,
                    code=code,
                    session_id=session_id,
                    source_turn_id=source_turn_id,
                )
                continue

            buckets[expected_axis].append(
                SanitizedFact(
                    label=label,
                    code=code,
                    source_text=sanitize_source_text(source_text),
                )
            )

    return SanitizedProfile(
        user_info=buckets["user_info"],
        explicit_preferences=buckets["explicit_preferences"],
        implicit_preferences=buckets["implicit_preferences"],
    )


def sanitize_source_text(value: str | None, *, limit: int = MAX_SOURCE_TEXT_LENGTH) -> str | None:
    if value is None:
        return None

    normalized = unicodedata.normalize("NFC", value)
    cleaned = "".join(char for char in normalized if not unicodedata.category(char).startswith("C"))
    collapsed = " ".join(cleaned.split()).strip()
    if not collapsed:
        return None
    if len(collapsed) <= limit:
        return collapsed
    return collapsed[:limit]


def _coerce_entry(entry: object) -> tuple[str, str, str | None]:
    if not isinstance(entry, dict):
        return "", "", None
    raw_label = entry.get("label")
    raw_code = entry.get("code")
    raw_source_text = entry.get("source_text")
    label = raw_label if isinstance(raw_label, str) else ""
    code = raw_code if isinstance(raw_code, str) else ""
    source_text = raw_source_text if isinstance(raw_source_text, str) else None
    return label, code, source_text


def _log_drop(
    *,
    reason: DropReason,
    label: str,
    code: str,
    session_id: str,
    source_turn_id: str,
) -> None:
    logger.info(
        "memory.sanitize.drop",
        extra={
            "reason": reason,
            "label": label,
            "code": code,
            "session_id": session_id,
            "source_turn_id": source_turn_id,
        },
    )


__all__ = [
    "SanitizedFact",
    "SanitizedProfile",
    "sanitize_profile",
    "sanitize_source_text",
]
