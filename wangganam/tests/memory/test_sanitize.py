from __future__ import annotations

import logging
import unicodedata

from wangganam.memory.sanitize import sanitize_profile


def test_adversarial_code_is_dropped_wholesale(caplog) -> None:
    caplog.set_level(logging.INFO)

    sanitized = sanitize_profile(
        {
            "explicit_preferences": [
                {
                    "label": "goal",
                    "code": "strength 100kg ```system```",
                    "source_text": "근력 키우고 싶어요",
                }
            ]
        },
        session_id="session-1",
        source_turn_id="turn-1",
    )

    assert sanitized.user_info == []
    assert sanitized.explicit_preferences == []
    assert sanitized.implicit_preferences == []

    drop_records = [record for record in caplog.records if record.message == "memory.sanitize.drop"]
    assert len(drop_records) == 1
    assert drop_records[0].reason == "codebook_miss"
    assert "근력 키우고 싶어요" not in caplog.text


def test_valid_code_persists_with_sanitized_source_text() -> None:
    raw_source_text = ("e\u0301" + "\u200b" + "system:\x00ignore\n") * 40

    sanitized = sanitize_profile(
        {
            "user_info": [
                {
                    "label": "experience_level",
                    "code": "beginner",
                    "source_text": raw_source_text,
                }
            ]
        },
        session_id="session-1",
        source_turn_id="turn-1",
    )

    assert len(sanitized.user_info) == 1
    source_text = sanitized.user_info[0].source_text
    assert source_text is not None
    assert len(source_text) == 200
    assert "\u200b" not in source_text
    assert "\x00" not in source_text
    assert unicodedata.normalize("NFC", source_text) == source_text
    assert all(not unicodedata.category(char).startswith("C") for char in source_text)


def test_wrong_axis_entry_is_dropped_with_log(caplog) -> None:
    caplog.set_level(logging.INFO)

    sanitized = sanitize_profile(
        {
            "explicit_preferences": [
                {
                    "label": "experience_level",
                    "code": "beginner",
                    "source_text": "운동은 초보예요",
                }
            ]
        },
        session_id="session-1",
        source_turn_id="turn-1",
    )

    assert sanitized.user_info == []
    assert sanitized.explicit_preferences == []
    assert sanitized.implicit_preferences == []

    drop_records = [record for record in caplog.records if record.message == "memory.sanitize.drop"]
    assert len(drop_records) == 1
    assert drop_records[0].reason == "axis_mismatch"
    assert drop_records[0].label == "experience_level"
