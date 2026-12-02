"""자격 판정과 우선순위를 따로 낸다.

  판정   = 지원할 자격이 되는가          (사실 판단)
  우선순위 = 우리에게 얼마나 쓸모 있는가   (가치 판단)

처음엔 이 둘이 섞여 있었다. 관심분야 밖이라고 '조건부' 로 내렸는데, 그건 자격 판정이 아니다.
분야가 안 맞는다고 자격이 없어지지 않는다. 섞어 두면 "왜 이게 조건부지?" 를 매번 되짚어야 한다.

판정 5단계
  확인됨    상세 메타(업력·지역·연령) 요건을 충족하고 공고문 원문까지 확보했다
  조건부    원문에 사업자등록을 요구할 정황이 있다. 예비창업자에게는 확인이 필요하다
  확인필요  원문을 확보하지 못해 판정 자체가 불가능하다. 무엇이 부족한지 함께 적는다
  향후대상  지금은 안 되지만 창업 단계가 올라가면 대상이 된다
  해당없음  지역·연령·업력에서 명시적으로 배제된다

원문을 읽지 못한 공고에는 확인됨을 주지 않는다.
다만 확인됨은 **원문을 확보했다**는 뜻이지 **원문의 모든 요건과 대조했다**는 뜻이 아니다.
전면 대조는 LLM 판정 단계에서 붙는다.
"""

import json
import re
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROFILE_PATH = ROOT / "config" / "profile.json"
ATTACH_DIR = ROOT / "data" / "attachments"

STAGE_LADDER = ["예비창업자", "1년미만", "2년미만", "3년미만", "5년미만", "7년미만", "10년미만"]
GRADES = ["확인됨", "조건부", "확인필요", "향후대상", "해당없음"]

# K-Startup 지원분야를 사용자가 보는 범위로 옮긴다.
SCOPE = {
    "사업화": "사업비",
    "기술개발(R&D)": "사업비",
    "정책자금": "사업비",
    "융자ㆍ보증": "사업비",
    "시설ㆍ공간ㆍ보육": "공간",
    "판로ㆍ해외진출": "판로",
    "글로벌": "판로",
    "행사ㆍ네트워크": "네트워크",
    "멘토링ㆍ컨설팅ㆍ교육": "역량",
    "창업교육": "역량",
    "인력": "인력",
}

# 원문에 이게 있는데 예비창업 언급이 없으면 사업자등록을 요구할 가능성이 있다.
BUSINESS_PROOF = ["사업자등록증", "법인등기부", "사업자등록번호"]


def load_profile():
    return json.loads(PROFILE_PATH.read_text(encoding="utf-8"))


def split(value):
    return [part.strip() for part in (value or "").split(",") if part.strip()]


def attachment_text(key):
    path = ATTACH_DIR / f"{key.replace(':', '_')}.txt"
    return path.read_text(encoding="utf-8", errors="ignore") if path.exists() else ""


def age_ranges(value):
    """'만 20세 이상 ~ 만 39세 이하, 만 40세 이상' 을 구간 목록으로 바꾼다."""
    ranges = []
    for chunk in split(value):
        pair = re.search(r"만\s*(\d+)세\s*이상\s*~\s*만\s*(\d+)세\s*이하", chunk)
        if pair:
            ranges.append((int(pair.group(1)), int(pair.group(2))))
            continue
        over = re.search(r"만\s*(\d+)세\s*이상", chunk)
        if over:
            ranges.append((int(over.group(1)), 200))
            continue
        under = re.search(r"만\s*(\d+)세\s*미만", chunk)
        if under:
            ranges.append((0, int(under.group(1)) - 1))
    return ranges


def stage_verdict(business_age, stage):
    values = split(business_age)
    required = [value for value in values if value in STAGE_LADDER]
    if not required or "전체" in values:
        return "통과"
    if stage in required:
        return "통과"
    if stage not in STAGE_LADDER:
        return "불명"
    position = STAGE_LADDER.index(stage)
    if any(STAGE_LADDER.index(value) > position for value in required):
        return "향후"
    return "지나감"


def region_ok(region, wide):
    return not region or region == "전국" or region == wide


def age_ok(target_age, age):
    if not target_age or "전체" in target_age:
        return True
    ranges = age_ranges(target_age)
    return not ranges or any(low <= age <= high for low, high in ranges)


def scope_of(record):
    return SCOPE.get(record.get("field", ""), "기타")


def tags_of(record, profile, original=""):
    """우대 태그와 그 점수. 자격을 바꾸지 않고 우선순위만 올린다.

    위치가 '제목' 인 태그는 공고명에서만 찾는다. 원문 전체를 뒤지면
    '여성기업 가점' 같은 부수 문구나 식당 이름('맘스키친')까지 여성 전용 사업으로 잡힌다.
    """
    title = record.get("title", "")
    whole = " ".join([
        title, record.get("eligibility", ""), record.get("target", ""), original[:20000],
    ])
    found = {}
    for label, rule in profile["우대"].items():
        if rule["위치"] == "메타":
            continue
        field = title if rule["위치"] == "제목" else whole
        if any(word in field for word in rule["단어"]):
            found[label] = rule["점수"]
    need = registration_need(record.get("businessAge"))
    if need == "무관":
        found["사업자등록무관"] = profile["우대"]["사업자등록무관"]["점수"]
    elif need == "없어야 함":
        found["예비전용"] = profile["우대"]["예비전용"]["점수"]
    return found


def instant_reject(record, profile, original):
    """공고 모니터링 문서의 '즉시 부적격 (읽지 않고 거름)'. (사유, 걸린 단어) 또는 None.

    제목과 신청대상에서만 찾는다. 원문 전체를 뒤지면 오탐이 쏟아진다 —
    'Startup Korea Special Visa' 가 본문에 열거된 여러 분야 중 '바이오' 하나로 부적격 처리됐다.
    '읽지 않고 거른다' 는 규칙이므로 애초에 읽는 범위가 좁아야 맞다.
    """
    haystack = f"{record.get('title', '')} {record.get('eligibility', '')}"
    for reason, words in profile["즉시부적격"].items():
        hit = next((word for word in words if word in haystack), None)
        if hit:
            return reason, hit
    return None


def registration_need(business_age):
    """트래커의 '사업자등록 요구' 축. 문서가 최고 가점으로 지목한 값이 '무관' 이다."""
    values = split(business_age)
    if not values or "전체" in values:
        return "무관"
    has_preliminary = "예비창업자" in values
    has_founded = any(value in STAGE_LADDER[1:] for value in values)
    if has_preliminary and has_founded:
        return "무관"
    if has_preliminary:
        return "없어야 함"
    if has_founded:
        return "필요"
    return "확인 필요"


def stars(grade, scope, tags):
    """트래커의 적합도 등급으로 옮긴다. 현금이 있느냐가 ★★ 와 ★ 를 가른다."""
    if grade == "해당없음":
        return "부적격"
    cash = scope == "사업비" or "현금지원" in tags
    if grade in ("확인필요", "향후대상"):
        return "★★" if cash else "★"
    if not cash:
        return "★"
    edge = {"예시지역A", "예시지역B", "사업자등록무관", "여성전용", "투자연계"} & set(tags)
    return "★★★" if edge else "★★"


def grade_of(record, profile, original):
    rejected = instant_reject(record, profile, original)
    if rejected:
        reason, hit = rejected
        return "해당없음", f"즉시부적격 · {reason}('{hit}')", ""

    if not region_ok(record.get("region"), profile["광역"]):
        return "해당없음", f"{record['region']} 한정", ""
    if not age_ok(record.get("targetAge"), profile["나이"]):
        return "해당없음", f"연령 요건 밖({record.get('targetAge')})", ""

    verdict = stage_verdict(record.get("businessAge"), profile["창업단계"])
    if verdict == "지나감":
        return "해당없음", f"업력 요건 밖({record.get('businessAge')})", ""
    if verdict == "향후":
        return "향후대상", f"창업 후 대상({record.get('businessAge')})", ""

    if record.get("attachmentStatus") != "추출됨":
        return "확인필요", "원문 미확보로 판정 불가", record.get("attachmentStatus") or "원문 미확인"

    if profile["창업단계"] == "예비창업자":
        wants_proof = any(word in original for word in BUSINESS_PROOF)
        mentions_preliminary = "예비창업" in original or "예비 창업" in original
        if wants_proof and not mentions_preliminary:
            return "조건부", "원문이 사업자등록 서류를 요구한다", "예비창업자 지원 가능 여부"

    return "확인됨", "업력·지역·연령 요건 충족, 공고문 원문 확보", ""


def priority(record, profile, grade, tags, scope, today=None):
    """시간·비용 효율 기준 점수. 높을수록 먼저 본다."""
    today = today or date.today().isoformat()
    points = profile["범위가중치"].get(scope, 0)

    points += {"확인됨": 15, "조건부": 8, "확인필요": 5}.get(grade, 0)
    points += sum(tags.values())

    end = record.get("endDate")
    if end and end >= today:
        remaining = (date.fromisoformat(end) - date.fromisoformat(today)).days
        points += 10 if remaining <= 14 else 5 if remaining <= 30 else 0

    haystack = f"{record.get('title', '')} {record.get('eligibility', '')}"
    points -= 15 * sum(1 for word in profile["감점키워드"] if word in haystack)
    return points


def chance(record, profile, grade, tags):
    """합격가능성. 자격이 되느냐가 아니라 붙을 만한가를 본다.

    핵심은 누구와 싸우느냐다. 사업자등록 '없어야 함' 이면 경쟁자가 전부 예비창업자지만,
    '무관' 이면 7년차 기창업기업과 같은 풀에서 겨룬다. 실적이 있는 쪽이 이긴다.
    """
    if grade in ("해당없음", "향후대상"):
        return "낮음"
    haystack = f"{record.get('title', '')} {record.get('eligibility', '')}"
    if any(word in haystack for word in profile["감점키워드"]):
        return "낮음"
    weights = profile["합격가능성"]["가중치"]
    score_ = sum(weights.get(tag, 0) for tag in tags)
    if record.get("attachmentStatus") == "추출됨":
        score_ += weights.get("원문확보", 0)
    bounds = profile["합격가능성"]["경계"]
    if score_ >= bounds["높음"]:
        return "높음"
    return "보통" if score_ >= bounds["보통"] else "낮음"


def evaluate(record, profile, today=None):
    original = attachment_text(record["key"])
    grade, reason, gap = grade_of(record, profile, original)
    scope = scope_of(record)
    tags = tags_of(record, profile, original)
    ordered = sorted(tags, key=lambda label: -tags[label])
    return {
        "grade": grade,
        "gradeReason": reason,
        "gradeGap": gap,
        "scope": scope,
        "tags": ordered,
        "priority": priority(record, profile, grade, tags, scope, today),
        "stars": stars(grade, scope, ordered),
        "registration": registration_need(record.get("businessAge")),
        "chance": chance(record, profile, grade, ordered),
    }


def prescreen(record, profile):
    """첨부를 내려받을 가치가 있는지. 지역·연령·업력에서 이미 걸리면 받지 않는다."""
    return (
        region_ok(record.get("region"), profile["광역"])
        and age_ok(record.get("targetAge"), profile["나이"])
        and stage_verdict(record.get("businessAge"), profile["창업단계"]) == "통과"
    )
