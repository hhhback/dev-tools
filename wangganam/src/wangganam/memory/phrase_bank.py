from __future__ import annotations

from typing import Final

PHRASE_BANK: Final[dict[str, dict[str, str]]] = {
    "preferred_exercise": {
        "benchpress": "벤치프레스를 선호함",
        "backsquat": "백스쿼트를 선호함",
        "deadlift": "데드리프트를 선호함",
        "ohp": "오버헤드프레스를 선호함",
        "barbellrow": "바벨로우를 선호함",
    },
    "preferred_routine_split": {
        "nosplit": "무분할 루틴을 선호함",
        "2way": "2분할 루틴을 선호함",
        "3way": "3분할 루틴을 선호함",
        "advanced": "상급자 루틴을 선호함",
    },
    "schedule": {
        "mwf": "월수금 일정으로 운동함",
        "ttsa": "화목토 일정으로 운동함",
        "daily": "거의 매일 운동함",
    },
    "injury_site": {
        "knee": "무릎 부상 이력 있음",
        "lower_back": "허리 부상 이력 있음",
        "shoulder": "어깨 부상 이력 있음",
    },
    "goal": {
        "hypertrophy": "근비대를 목표로 함",
        "strength": "근력 향상을 목표로 함",
        "endurance": "근지구력 향상을 목표로 함",
    },
    "experience_level": {
        "beginner": "운동 경험은 초급 수준임",
        "intermediate": "운동 경험은 중급 수준임",
        "advanced": "운동 경험은 고급 수준임",
    },
    "equipment_access": {
        "home": "집 운동 장비를 사용함",
        "gym": "헬스장을 이용함",
        "both": "집과 헬스장을 모두 이용함",
    },
}


def context_render(label: str, code: str) -> str:
    return PHRASE_BANK[label][code]


__all__ = ["PHRASE_BANK", "context_render"]
