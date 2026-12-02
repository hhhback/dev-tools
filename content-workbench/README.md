# 콘텐츠 워크벤치

사진 기반 글쓰기, 자료 검토와 숏폼 편집을 위한 개인 프로젝트의 공개 소스 예제입니다. 글의 근거를 관리하는 구조와 영상의 컷·자막·음향 처리 코드를 담았습니다.

## 주요 구성

| 구성 | 내용 |
|---|---|
| 초안 작업실 | 사진 배치, 본문 편집과 HTML 내보내기 구조 |
| 리서치 작업실 | 자료 버전, 인용 근거와 발견 검토 구조 |
| 릴스 도구 | FFmpeg 컷 편집, 자막, 음향과 커버 처리 |

## 디렉터리

- dashboard/app/ — Next.js 화면과 비활성화된 API 진입점
- dashboard/components/ — 초안·리서치 화면 구성
- dashboard/lib/ — 자료 모델, 편집과 검증 로직
- reels/content_reels/ — Python 기반 영상 처리 코드
- reels/recipes/demo.json — 합성 영상용 편집 예제

## 공개본의 실행 범위

AI·클라우드·Codex 연결, 블로그 수집과 배포 설정은 제거했습니다. 공개본의 서버 API는 HTTP 503을 반환합니다. 데이터 조회·저장과 생성 흐름을 포함한 완성 앱 실행은 지원하지 않습니다.

영상 소스와 글꼴 파일은 포함하지 않았습니다. 외부 설치·글꼴 다운로드와 모션 실행기는 제거했습니다.

대시보드는 TypeScript·Next.js, 영상 처리 코드는 Python·Pillow·NumPy·FFmpeg를 사용합니다. 상세 의존성은 각 폴더의 패키지 명세에서 확인할 수 있습니다.

## 검증과 공개 범위

공개 전 API 요청 차단과 AI·클라우드·외부 프로세스 호출 차단을 확인했습니다. 개인 사진, 영상, 수집 원문, 인증 파일, DB와 기존 Git 이력은 포함하지 않았습니다.

## 기술 검토 안내

[인용과 버전 검증](dashboard/lib/domain.ts), [작업 예약·중복 처리](dashboard/lib/jobs.ts), [본문·사진 배치 검증](dashboard/lib/drafting/codex.ts)을 중심으로 읽을 수 있습니다.

공개본의 보안 차단 메시지에 맞춰 기존 캐시 테스트의 기대값을 보정했습니다. 클라우드 연결 함수는 실행 시 중단하며 반환형만 라이브러리 타입으로 선언해 정적 검사가 가능하도록 했습니다.

## 처리 구조

```mermaid
flowchart LR
  T[입력 자료] --> V[원문 버전과 해시]
  V --> Q[인용 범위 검증]
  Q --> F[발견 검토]
  B[본문과 사진 배치] --> H[HTML 내보내기 로직]
  D[서버 실행 진입점] --> X[공개본 HTTP 503]
```

## 실행 검증

2026-11-30 공개본에서 다음 항목을 확인했습니다.

| 항목 | 결과 |
|---|---|
| 기존 단위·통합 테스트 | 41개 통과 |
| TypeScript 정적 검사 | 통과 |
| Next.js 프로덕션 빌드 | 16.4.6, webpack 모드 통과 |
| npm 의존성 감사 | 알려진 취약점 0건 |
| 외부 연결 | API·AI·클라우드 실행 차단 유지 |

재확인 순서는 다음과 같습니다. 빌드가 Next.js 타입 파일을 생성합니다.

    cd dashboard
    npm ci --ignore-scripts
    npm test
    npm run build -- --webpack
    npm run typecheck

검토 중 발견한 Next.js 보안 권고에 따라 패치 버전을 반영했습니다. 빌드·단위 테스트 결과는 외부 AI 생성이나 실제 서비스 운영 검증을 의미하지 않습니다.

[Next.js 보안 권고](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h)
