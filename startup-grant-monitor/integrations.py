"""공개 소스 예제의 외부 연결 경계."""

def collect():
    raise RuntimeError("공개본에서는 외부 공고 수집을 실행하지 않습니다.")

def sync_notion():
    raise RuntimeError("공개본에서는 Notion 쓰기를 실행하지 않습니다.")
