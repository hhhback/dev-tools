"""실행마다 커버리지를 남긴다.

방어선은 실패를 막고, 커버리지는 정상 실행의 빈틈을 드러낸다. 둘은 다른 일을 한다.
첨부 추출률이 80%에서 40%로 내려가도 매일 눈에 보이지 않으면 아무도 모른다.
"""

import json
from datetime import date
from pathlib import Path

PATH = Path(__file__).resolve().parent.parent / "data" / "coverage.json"
KEEP = 90


def record(section, payload, today=None):
    today = today or date.today().isoformat()
    runs = json.loads(PATH.read_text(encoding="utf-8")) if PATH.exists() else []
    entry = next((run for run in runs if run["date"] == today), None)
    if entry is None:
        entry = {"date": today}
        runs.append(entry)
    entry[section] = payload
    runs = sorted(runs, key=lambda run: run["date"])[-KEEP:]
    PATH.write_text(json.dumps(runs, ensure_ascii=False, indent=2), encoding="utf-8")
    return entry


def latest():
    runs = json.loads(PATH.read_text(encoding="utf-8")) if PATH.exists() else []
    return runs[-1] if runs else {}
