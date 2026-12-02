# 왕가남

운동을 대화로 기록하는 개인용 한국어 코칭 앱의 공개 소스 예제입니다. 운동 수치를 저장하는 SQLite 구조와 대화에서 정성 정보를 추출하는 메모리 처리를 담았습니다.

## 주요 구성

- 운동 이름, 무게, 횟수와 세트 기록
- 운동 수치와 정성 메모의 분리 저장
- SQLite 마이그레이션과 FTS5 문서 검색
- 대화 세션과 도구 호출 구조

## 소스 살펴보기

| 경로 | 내용 |
|---|---|
| src/wangganam/storage/ | DB 연결과 마이그레이션 |
| src/wangganam/timeseries/ | 운동 세트와 지표 |
| src/wangganam/memory/ | 대화 정보 추출과 정리 |
| src/wangganam/knowledge/ | 문서 검색 |
| src/wangganam/chat/ | 세션과 도구 호출 |
| examples/knowledge.md | 공개용으로 작성한 가상 연습 자료 |

## 공개본의 실행 범위

외부 AI 제공자, API 키 설정, 터널 실행기는 제거했습니다. 채팅 API는 HTTP 503을 반환하고 CLI는 종료 코드 2로 중단됩니다. 화면과 내부 모듈은 소스 검토용이며 완성된 코칭 서비스를 제공하지 않습니다.

Python 3.12 이상을 기준으로 작성했습니다. 의존성은 pyproject.toml에서 확인할 수 있습니다.

## 검증과 공개 범위

공개 전 Python 구문 검사, 알려진 인증정보 패턴 검사와 외부 제공자 생성 차단을 확인했습니다. 개인 운동 기록, 기존 DB, 원본 자료와 이전 Git 이력은 공개본에서 제외했습니다.

## 기술 검토 안내

[도구 호출 처리](src/wangganam/chat/tools.py), [세션 상태](src/wangganam/chat/session.py), [추출과 저장](src/wangganam/memory/extract.py)을 연결해 읽을 수 있습니다. 지식 검색은 SQLite FTS5 기반이며 벡터 검색기를 구현한 것으로 설명하지 않습니다.

2026-11-30 공개본에서 기존 테스트 37개의 통과를 확인했습니다.

    python -m pytest -q -p no:cacheprovider

테스트는 임시 DB와 모의 제공자를 사용합니다. 실제 외부 모델의 응답 품질이나 서비스 운영 성능을 검증한 결과로 사용하지 않습니다.

## 처리 구조

```mermaid
flowchart LR
  U[대화 입력] --> S[세션과 도구 호출]
  S --> T[운동 기록 테이블]
  S --> M[정성 정보 추출]
  M --> P[메모리 저장]
  S --> K[FTS5 지식 검색]
  A[외부 AI 연결] -. 공개본 비활성 .-> S
```
