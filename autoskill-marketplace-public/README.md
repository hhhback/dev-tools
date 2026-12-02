# Autoskill

반복 업무를 인터뷰하고 업무 진단서, 실행 규칙과 검증 절차로 옮기는 개인 제작 스킬 소스입니다.

## 설계 흐름

1. 반복 업무의 입력, 결과와 예외를 인터뷰합니다.
2. 확인한 내용을 진단서로 정리합니다.
3. 진단서를 작업용 스킬로 옮깁니다.
4. 서로 다른 가상 입력으로 결과를 비교합니다.

## 구성

| 경로 | 내용 |
|---|---|
| autoskill/skills/make-skill/ | 진행 단계 안내 |
| autoskill/skills/interview/ | 업무 인터뷰 |
| autoskill/skills/translate/ | 스킬 작성 규칙 |
| autoskill/skills/verify/ | 결과 검증 |
| autoskill/skills/fake-data/ | 가상 입력 작성 |
| autoskill/docs/ | 진단서 형식과 공통 규칙 |
| web/autoskill-interview.html | 정적 인터뷰 화면 시안 |

## 공개본의 실행 범위

이 레포는 스킬 문서와 정적 화면 시안입니다. 웹의 스크립트, AI·DB·다운로드 연결과 외부 CDN을 제거했습니다. 브라우저 인터뷰는 동작하지 않습니다.

스킬 문서를 별도 AI 도구에 설치해 사용하는 경우 해당 도구의 권한과 동작이 적용됩니다. 설치·자동 실행은 이 공개본의 검증 범위에 포함하지 않았습니다.

## 공개 범위

원래 설문의 집계 수치와 실제 업무 사례, 인증정보와 이전 Git 이력을 제외했습니다. 웹 시안은 콘텐츠 보안 정책으로 스크립트와 외부 요청을 제한합니다.

## 기술 검토 안내

[진단서 형식](autoskill/docs/chart-template.md)과 [공통 스킬 규칙](autoskill/docs/skill-rules.md)을 먼저 읽고 interview → translate → verify 순서로 확인할 수 있습니다.

현재 검증은 문서·메타데이터·상대 링크와 정적 화면의 연결 범위입니다. 실행 가능한 에이전트의 성공률이나 업무 시간 단축을 측정한 결과는 제공하지 않습니다.
