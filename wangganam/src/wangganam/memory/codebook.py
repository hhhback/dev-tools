from __future__ import annotations

from typing import Final, Literal

MemoryAxis = Literal["user_info", "explicit_preferences", "implicit_preferences"]

LABEL_AXIS: Final[dict[str, MemoryAxis]] = {
    "preferred_exercise": "explicit_preferences",
    "preferred_routine_split": "explicit_preferences",
    "schedule": "explicit_preferences",
    "injury_site": "implicit_preferences",
    "goal": "explicit_preferences",
    "experience_level": "user_info",
    "equipment_access": "user_info",
}

CODE_VALUES: Final[dict[str, set[str]]] = {
    "preferred_exercise": {"benchpress", "backsquat", "deadlift", "ohp", "barbellrow"},
    "preferred_routine_split": {"nosplit", "2way", "3way", "advanced"},
    "schedule": {"mwf", "ttsa", "daily"},
    "injury_site": {"knee", "lower_back", "shoulder"},
    "goal": {"hypertrophy", "strength", "endurance"},
    "experience_level": {"beginner", "intermediate", "advanced"},
    "equipment_access": {"home", "gym", "both"},
}


def is_codebook_hit(label: str, code: str) -> bool:
    return code in CODE_VALUES.get(label, set())


__all__ = ["CODE_VALUES", "LABEL_AXIS", "MemoryAxis", "is_codebook_hit"]
