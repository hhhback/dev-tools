"""Notion 에 쓰기 전 방어선.

조용히 틀린 데이터가 들어가는 것보다 하루 멈추는 편이 낫다.
한 번 겪었다 — 제목을 위치 기반으로 파싱해 269건 전부 같은 값이 들어갔는데
빈값이 아니어서 결측 검사를 그대로 통과했다. 3번 검사가 그걸 잡는다.
"""

from datetime import date, timedelta

REQUIRED = ["title", "endDate", "field"]
UNIQUE = ["title", "url"]

MIN_RATIO_OF_PREVIOUS = 0.5
MAX_MISSING_RATE = 0.10
MIN_UNIQUE_RATIO = 0.90
MAX_ODD_DATE_RATE = 0.10


def check(fetched, previous_active, today=None):
    """위반 목록을 낸다. 비어 있으면 통과다."""
    today = date.fromisoformat(today) if today else date.today()
    violations = []
    total = len(fetched)

    if total == 0:
        return ["수집 결과가 0건"]

    if previous_active and total < previous_active * MIN_RATIO_OF_PREVIOUS:
        violations.append(f"수집 급감: {total}건 (직전 활성 {previous_active}건)")

    for field in REQUIRED:
        missing = sum(1 for record in fetched if not record.get(field))
        if missing / total > MAX_MISSING_RATE:
            violations.append(f"필수 필드 결측: {field} {missing}/{total}")

    for field in UNIQUE:
        ratio = len({record.get(field) for record in fetched}) / total
        if ratio < MIN_UNIQUE_RATIO:
            violations.append(f"고유값 붕괴: {field} 고유율 {ratio:.0%}")

    floor, ceiling = today - timedelta(days=30), today + timedelta(days=365 * 3)
    odd = sum(
        1 for record in fetched
        if record.get("endDate") and not (floor.isoformat() <= record["endDate"] <= ceiling.isoformat())
    )
    if odd / total > MAX_ODD_DATE_RATE:
        violations.append(f"마감일 범위 이상: {odd}/{total}")

    return violations
