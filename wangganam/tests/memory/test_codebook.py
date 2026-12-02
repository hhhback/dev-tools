from __future__ import annotations

from wangganam.memory.codebook import CODE_VALUES, LABEL_AXIS, is_codebook_hit


def test_label_axis_binding_matches_ac3() -> None:
    assert LABEL_AXIS == {
        "preferred_exercise": "explicit_preferences",
        "preferred_routine_split": "explicit_preferences",
        "schedule": "explicit_preferences",
        "injury_site": "implicit_preferences",
        "goal": "explicit_preferences",
        "experience_level": "user_info",
        "equipment_access": "user_info",
    }


def test_codebook_membership_gate() -> None:
    assert is_codebook_hit("preferred_exercise", "benchpress")
    assert is_codebook_hit("schedule", "mwf")
    assert not is_codebook_hit("preferred_exercise", "bench press")
    assert not is_codebook_hit("goal", "bulk_up")
    assert not is_codebook_hit("unknown", "anything")

    expected_labels = {
        "preferred_exercise",
        "preferred_routine_split",
        "schedule",
        "injury_site",
        "goal",
        "experience_level",
        "equipment_access",
    }
    assert set(CODE_VALUES) == expected_labels
