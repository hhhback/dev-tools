from __future__ import annotations

import unicodedata


def normalize_exercise_alias(value: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def _clean_display_name(value: str) -> str:
    return " ".join(unicodedata.normalize("NFC", value).strip().split())


_CANONICAL_GROUPS: dict[str, tuple[str, ...]] = {
    "벤치프레스": ("벤치프레스", "벤치", "평벤", "bench", "bench press", "benchpress"),
    "백스쿼트": ("백스쿼트", "스쿼트", "squat", "backsquat", "back squat"),
    "데드리프트": ("데드리프트", "데드", "deadlift", "dead lift"),
    "오버헤드프레스": (
        "오버헤드프레스",
        "오버헤드 프레스",
        "ohp",
        "overhead press",
        "밀리터리",
        "밀프",
    ),
    "바벨로우": ("바벨로우", "바벨로윙", "barbell row", "barbellrow", "row"),
}

EXERCISE_CANONICAL: dict[str, str] = {
    normalize_exercise_alias(alias): canonical
    for canonical, aliases in _CANONICAL_GROUPS.items()
    for alias in aliases
}


def canonicalize_exercise(value: str) -> str:
    alias = normalize_exercise_alias(value)
    return EXERCISE_CANONICAL.get(alias, _clean_display_name(value))


__all__ = ["EXERCISE_CANONICAL", "canonicalize_exercise", "normalize_exercise_alias"]
