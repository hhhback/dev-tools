/* 다무통 제주 촬영 · 촬영 보조 메타데이터
   - 원문(data.js)은 그대로 두고, 촬영 현장용 파생 정보만 여기에 추가한다.
   - SHOOT_TAKES: 여러 테이크로 나눠 찍어야 하는 복합 컷의 세부 체크 (라벨은 원문 행동 문구에서 그대로 발췌)
   - SHOOT_SESSIONS: 추천 촬영 동선 (시간대 → 의상 → 장소/카메라 세팅 순, 컷 ID는 원문 그대로)
   - SHOOT_VOICE_ORDER: 후시녹음 대본 순서 (기획안 3의 1~14 → 기획안 10의 1~12, 10-9 누락) */

window.SHOOT_TAKES = {
  "10-4": [
    { id: "front", label: "정면 ON", minSec: 5 },
    { id: "macro", label: "동시 움직임 초근접", minSec: 5 },
    { id: "side", label: "측면", minSec: 5 },
    { id: "belly", label: "배 클로즈업", minSec: 5 }
  ],
  "10-5": [
    { id: "thigh", label: "허벅지 출렁" },
    { id: "belly", label: "배 출렁" },
    { id: "high", label: "위에서 찍은 컷 1번" }
  ],
  "3-6": [
    { id: "single", label: "왼쪽 · 단일 헤드 마사지건" },
    { id: "ten", label: "오른쪽 · 다무통 텐헤드 동시 마사지" }
  ],
  "3-10": [
    { id: "lcd", label: "LCD 3→6→9 리액션 커짐" },
    { id: "walk", label: "한 손 들고 침대로 걸어감(무선 전신샷)" },
    { id: "bed", label: "침대 누워 종아리 아래 받치고 휴식" }
  ]
};

window.SHOOT_SESSIONS = [
  {
    id: "stanford-am",
    label: "1/1(금) 오전 · 스탠포드",
    sub: "체크아웃 11:00 전 · 자연광",
    when: "1/1(금) 오전 · 11:00 전",
    color: "#34d399",
    groups: [
      { title: "침대 · 잠옷", ids: ["3-11②", "10-11"] },
      { title: "침대 · 홈웨어", ids: ["3-3"] },
      { title: "흰 침구·창가 · 제품 단독", ids: ["3-14 후반"] },
      { title: "거울 앞 · 레깅스", ids: ["10-7"] }
    ]
  },
  {
    id: "clubes-night",
    label: "1/1(금) 밤 · 클럽이에스",
    sub: "여유 있으면 밤에 먼저",
    when: "1/1(금) 밤",
    color: "#22d3ee",
    groups: [
      { title: "식탁 · 운동복", ids: ["3-1 식단"] },
      { title: "소파 · 홈웨어", ids: ["3-11①"] }
    ]
  },
  {
    id: "clubes-am",
    label: "1/2(토) 오전 · 클럽이에스",
    sub: "체크아웃 11:00 전",
    when: "1/2(토) 오전 · 11:00 전",
    color: "#a78bfa",
    groups: [
      { title: "식탁 → 소파 · 홈웨어", ids: ["3-11③", "10-10", "3-12", "3-14 전반", "10-8", "10-12"] },
      { title: "소파 · 반팔+고무줄 바지", ids: ["10-1", "10-2", "10-3"] },
      { title: "소파 → 침대 · 운동복", ids: ["3-1 운동", "3-2", "3-4", "3-5", "3-6", "3-7", "3-8", "3-9", "3-13", "10-4", "10-5", "10-6", "3-10"] }
    ]
  }
];

window.SHOOT_VOICE_ORDER = [
  "3-1 식단", "3-1 운동", "3-2", "3-3", "3-4", "3-5", "3-6", "3-7", "3-8", "3-9", "3-10",
  "3-11①", "3-11②", "3-11③", "3-12", "3-13", "3-14 전반", "3-14 후반",
  "10-1", "10-2", "10-3", "10-4", "10-5", "10-6", "10-7", "10-8", "10-10", "10-11", "10-12"
];

/* 9:16 구도 도식 — 컷별 type 분류 (round 3 피드백 반영: wide/medium/macro/high/split/cta/sequence)
   시퀀스 panels의 label은 원문 행동에서 그대로 발췌. editLayout 은 편집 결과물 지시(촬영 횟수 아님). */
window.SHOOT_FRAMES = {
  "3-11②": { type: "medium", label: "측면·어깨너머" },
  "10-11": { type: "wide", label: "정면 침대 풀샷" },
  "3-3": { type: "medium", label: "침대 정면" },
  "10-7": { type: "wide", label: "거울 전신" },
  "3-14 후반": { type: "macro", label: "제품 단독" },

  "3-1 식단": { type: "high", label: "식탁 위 고각" },
  "3-11③": { type: "medium", label: "노트북·어깨 위" },
  "10-10": { type: "sequence", panels: [
    { type: "high", label: "달력 오늘 날짜 동그라미" },
    { type: "macro", label: "손바닥 위 100원 동전 4개" },
    { type: "macro", label: "제품 옆 내려놓기" }
  ] },
  "10-1": { type: "medium", label: "소파 측면·배 꼬집기" },
  "10-2": { type: "medium", label: "소파 정면·눕기" },
  "10-3": { type: "sequence", panels: [
    { type: "macro", label: "제품 들어 올리기" },
    { type: "medium", label: "옷 위 배 위에 올리기" }
  ] },
  "3-11①": { type: "medium", label: "소파·TV 시선" },
  "3-12": { type: "wide", label: "전신 (4분할 편집용)", editLayout: "quad" },
  "3-14 전반": { type: "cta", label: "제품 들고 아래 손짓" },
  "10-8": { type: "sequence", panels: [
    { type: "medium", label: "어깨·목 주무르기" },
    { type: "macro", label: "LCD 3→6 올리기" },
    { type: "medium", label: "등받이 사이 끼우기" }
  ] },
  "10-12": { type: "sequence", panels: [
    { type: "macro", label: "헤드 10개 쑥 내밀기" },
    { type: "medium", label: "내리고 웃음" },
    { type: "cta", label: "화면 아래 콕콕 5초+" }
  ] },

  "3-1 운동": { type: "wide", label: "전신 스쿼트→소파" },
  "3-2": { type: "sequence", panels: [
    { type: "medium", label: "괄사·폼롤러 굴리기" },
    { type: "macro", label: "괄사 근접·팔 털기" }
  ] },
  "3-4": { type: "sequence", panels: [
    { type: "macro", label: "허벅지 살 출렁 초근접" },
    { type: "medium", label: "측면 진동 샷" },
    { type: "medium", label: "내려다보며 놀람" }
  ] },
  "3-5": { type: "sequence", panels: [
    { type: "macro", label: "배 위 10헤드 초근접" },
    { type: "wide", label: "카메라 빠지며 소파 기대" }
  ] },
  "3-6": { type: "split", label: "2분할 비교 (좌 마사지건 / 우 텐헤드)", panels: [
    { type: "splitHalf", label: "왼쪽 · 단일 헤드 마사지건", takeId: "single" },
    { type: "splitHalf", label: "오른쪽 · 다무통 텐헤드", takeId: "ten" }
  ] },
  "3-7": { type: "medium", label: "측면·부위 이동" },
  "3-8": { type: "macro", label: "손바닥·로고 가림 확인" },
  "3-9": { type: "sequence", panels: [
    { type: "macro", label: "손바닥 초근접" },
    { type: "medium", label: "“어?” 웃음" },
    { type: "macro", label: "배 출렁임" }
  ] },
  "3-10": { type: "sequence", panels: [
    { type: "macro", label: "LCD 3→6→9 리액션" },
    { type: "wide", label: "무선 전신샷" },
    { type: "wide", label: "침대 누워 휴식" }
  ] },
  "3-13": { type: "medium", label: "정면·배와 허벅지" },
  "10-4": { type: "sequence", panels: [
    { type: "medium", label: "정면 ON", takeId: "front" },
    { type: "macro", label: "동시 움직임 초근접", takeId: "macro" },
    { type: "medium", label: "측면", takeId: "side" },
    { type: "macro", label: "배 클로즈업", takeId: "belly" }
  ] },
  "10-5": { type: "sequence", panels: [
    { type: "macro", label: "허벅지 출렁" },
    { type: "macro", label: "배 출렁" },
    { type: "high", label: "위에서 찍은 컷 1번" }
  ] },
  "10-6": { type: "wide", label: "멀리서 전신" }
};

/* 원문에 명시된 최소 촬영 시간(테이크 외) — 10-4는 SHOOT_TAKES의 minSec 사용 */
window.SHOOT_MIN_SEC = {
  "10-12": { label: "화면 아래 콕콕", minSec: 5 }
};

/* 장소(세션)별 촬영 시작 전 준비 체크 — v2/prep 에 저장 */
window.SHOOT_PREP = [
  {
    id: "stanford", label: "스탠포드 · 촬영 시작 전", when: "1/1(금) 오전", color: "#34d399",
    items: [
      "다무통 본체 · 완충 확인",
      "삼각대 · 휴대폰",
      "잠옷 · 편한 홈웨어 · 레깅스",
      "9:16 · 후면 카메라 · 1080p+",
      "자연광 · 배경 · 소음 확인",
      "레퍼런스 영상 확인"
    ]
  },
  {
    id: "clubes", label: "클럽이에스 · 촬영 시작 전", when: "1/1(금) 밤 ~ 1/2(토) 오전", color: "#a78bfa",
    items: [
      "다무통 본체 · 스트랩 · 충전선",
      "삼각대 · 노트북",
      "편한 홈웨어 · 반팔티+고무줄 · 운동복",
      "달력+펜 · 100원 동전 4개 · 닭가슴살·샐러드",
      "괄사 · 단일 헤드 마사지건 · 원헤드+테이프",
      "9:16 세팅 · TV·음악 OFF · 조명 확인",
      "레퍼런스 영상 확인"
    ]
  }
];

/* 촬영 후 업로드 안내 (원문 공통 세팅) */
window.SHOOT_AFTER = [
  "파일명은 대본 번호 순서대로 (예: 1.mp4, 7(1).mp4)",
  "촬영본 전체는 구글 서버에 업로드",
  "후시녹음은 촬영과 따로 진행"
];
