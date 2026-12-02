"""스냅샷 저장과 diff.

스냅샷은 지금까지 본 모든 공고를 담는다. 목록에서 사라져도 지우지 않고 상태만 바꾼다.
diff 는 직전 스냅샷 파일과 이번 수집 결과를 비교해 낸다. git 은 이력 보관용이다.
"""

import hashlib
import json
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT_PATH = ROOT / "data" / "snapshot.json"
PROFILE_PATH = ROOT / "config" / "profile.json"

# 내용 변경 판단에 쓰는 필드. 조회수처럼 매일 바뀌는 값은 넣지 않는다.
TRACKED = [
    "title", "field", "region", "organizer", "target", "targetAge",
    "businessAge", "period", "startDate", "endDate", "eligibility", "support",
]


def profile_hash():
    """프로필이 바뀌면 판정을 승계하지 않는다. 주석(_로 시작) 은 해시에서 뺀다."""
    profile = json.loads(PROFILE_PATH.read_text(encoding="utf-8"))
    material = {key: value for key, value in profile.items() if not key.startswith("_")}
    payload = json.dumps(material, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(payload.encode()).hexdigest()[:16]


def content_hash(record):
    payload = json.dumps([record.get(field, "") for field in TRACKED], ensure_ascii=False)
    return hashlib.sha256(payload.encode()).hexdigest()[:16]


def load():
    if not SNAPSHOT_PATH.exists():
        return {"profileHash": None, "runAt": None, "records": {}}
    return json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))


def save(snapshot):
    SNAPSHOT_PATH.write_text(
        json.dumps(snapshot, ensure_ascii=False, indent=2, sort_keys=True), encoding="utf-8"
    )


def lifecycle(record, today):
    """목록에서 사라진 공고의 상태를 정한다. 삭제는 하지 않는다."""
    end = record.get("endDate")
    if end and end < today:
        return "마감"
    return "소실"


def merge(previous, fetched, today=None):
    """직전 스냅샷과 이번 수집을 합쳐 새 스냅샷과 diff 를 낸다."""
    today = today or date.today().isoformat()
    previous_records = previous.get("records", {})
    profile_changed = previous.get("profileHash") != profile_hash()

    records, diff = {}, {"신규": [], "변경": [], "승계": [], "마감": [], "소실": []}

    for record in fetched:
        key = record["key"]
        before = previous_records.get(key)
        entry = dict(record)
        entry["contentHash"] = content_hash(record)
        entry["status"] = "모집중"
        entry["lastSeen"] = today

        if before is None:
            entry["firstSeen"] = today
            diff["신규"].append(key)
        else:
            entry["firstSeen"] = before.get("firstSeen", today)
            # 사람이 만지지 않는 파생값은 승계한다. 첨부 추출 결과가 여기 해당한다.
            for carried in ("attachmentText", "attachmentStatus", "attachmentTried"):
                if carried in before:
                    entry[carried] = before[carried]
            if before.get("contentHash") != entry["contentHash"]:
                diff["변경"].append(key)
            else:
                diff["승계"].append(key)
        records[key] = entry

    for key, before in previous_records.items():
        if key in records:
            continue
        entry = dict(before)
        if before.get("status") == "모집중":
            entry["status"] = lifecycle(before, today)
            diff[entry["status"]].append(key)
        records[key] = entry

    snapshot = {
        "profileHash": profile_hash(),
        "profileChanged": profile_changed,
        "runAt": today,
        "records": records,
    }
    return snapshot, diff
