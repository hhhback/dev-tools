/* 다무통 텐헤드 마사지기 · 제주 촬영 콘티 29컷 (기획안 3 + 기획안 10)
   - 원문 대사·행동·의상·장소/소품·시간대는 촬영 가이드 원문 그대로.
   - 시간대는 2027-01-01 확정 일정(스탠포드 1/1 오전 · 클럽이에스 1/1 밤~1/2 오전)으로 갱신해 표시. */
window.SHOOT = {
  title: "다무통 제주 촬영 콘티 · 29컷",
  updated: "2027-01-01",

  /* 일정 */
  schedule: [
    {
      step: "①",
      when: "1/1(금) 오전",
      until: "11:00 체크아웃 전",
      where: "스탠포드 호텔 애월",
      count: 5,
      note: "침실 · 창가 · 거울 앞 (자연광)",
      color: "#34d399"
    },
    {
      step: "②",
      when: "1/1(금) 밤 ~ 1/2(토) 오전",
      until: "11:00 체크아웃 전",
      where: "클럽이에스 클래시 30평",
      count: 24,
      note: "식탁 · 거실 소파 (편한옷 11 + 운동복 13)",
      color: "#22d3ee"
    }
  ],

  /* PDF 원문 누락 안내 */
  notice: "기획안 10의 9번 컷 누락 · 마감일 0월 0일 미기재 → 업체 확인 필요",

  /* 장소 그룹 */
  groups: [
    { key: "stanford", short: "스탠포드", label: "스탠포드 호텔 애월", sub: "침실 · 창가 · 거울 앞", when: "1/1(금) 오전 · 11:00 전", color: "#34d399" },
    { key: "clubes-table", short: "클럽이에스 식탁·소파", label: "클럽이에스 30평 · 식탁 & 소파", sub: "편한옷 11컷", when: "1/1(금) 밤 ~ 1/2(토) 오전 · 11:00 전", color: "#22d3ee" },
    { key: "clubes-workout", short: "클럽이에스 운동복", label: "클럽이에스 30평 · 거실 소파", sub: "운동복 13컷", when: "1/1(금) 밤 ~ 1/2(토) 오전 · 11:00 전", color: "#a78bfa" }
  ],

  /* 의상 필터 (5분류) */
  outfits: [
    { key: "pajama", label: "잠옷", color: "#fbbf24" },
    { key: "homewear", label: "홈웨어", color: "#34d399" },
    { key: "active", label: "레깅스/운동복", color: "#22d3ee" },
    { key: "halfsleeve", label: "반팔+고무줄", color: "#fb7185" },
    { key: "product", label: "제품만", color: "#a78bfa" }
  ],

  /* 레퍼런스 존 (9:16 스토리보드 이미지) */
  zones: [
    { key: "stanford_room", title: "스탠포드 실제 객실", sub: "슈페리어 트윈 · 오크 벽 · 그레이 소파", img: "assets/stanford_room_ref.jpg", real: true },
    { key: "stanford_bed_pajama", title: "스탠포드 · 침대 (잠옷)", sub: "흰 침구 · 오크 벽 · 아침 창가광", img: "assets/ref/stanford_bed_pajama.jpg", thumb: "assets/thumbs/stanford_bed_pajama.jpg", cuts: ["3-11②", "10-11"] },
    { key: "stanford_bed_homewear", title: "스탠포드 · 침대 (홈웨어)", sub: "누워서 허벅지 마사지", img: "assets/ref/stanford_bed_homewear.jpg", thumb: "assets/thumbs/stanford_bed_homewear.jpg", cuts: ["3-3"] },
    { key: "stanford_window_product", title: "스탠포드 · 창가 제품컷", sub: "흰 침구 · 창가 자연광 단독", img: "assets/ref/stanford_window_product.jpg", thumb: "assets/thumbs/stanford_window_product.jpg", cuts: ["3-14 후반"] },
    { key: "stanford_leggings_fit", title: "스탠포드 · 거울 앞 (레깅스)", sub: "거울 전신 · 하체핏·허리 라인", img: "assets/ref/stanford_leggings_fit.jpg", thumb: "assets/thumbs/stanford_leggings_fit.jpg", cuts: ["10-7"] },
    { key: "clubes_dining_meal", title: "클럽이에스 · 식탁 (식단)", sub: "닭가슴살 · 샐러드", img: "assets/ref/clubes_dining_meal.jpg", thumb: "assets/thumbs/clubes_dining_meal.jpg", cuts: ["3-1 식단"] },
    { key: "clubes_dining_work", title: "클럽이에스 · 식탁 (노트북)", sub: "노트북 앞 · 어깨 위 제품", img: "assets/ref/clubes_dining_work.jpg", thumb: "assets/thumbs/clubes_dining_work.jpg", cuts: ["3-11③"] },
    { key: "clubes_dining_coins", title: "클럽이에스 · 식탁 (달력·동전)", sub: "달력 동그라미 · 100원 동전 4개", img: "assets/ref/clubes_dining_coins.jpg", thumb: "assets/thumbs/clubes_dining_coins.jpg", cuts: ["10-10"] },
    { key: "clubes_sofa_halfsleeve", title: "클럽이에스 · 소파 (반팔+고무줄)", sub: "휴대폰 보다 놀람 → 배 위 제품", img: "assets/ref/clubes_sofa_halfsleeve.jpg", thumb: "assets/thumbs/clubes_sofa_halfsleeve.jpg", cuts: ["10-1", "10-2", "10-3"] },
    { key: "clubes_sofa_casual", title: "클럽이에스 · 소파 (홈웨어)", sub: "소파 기대 · 허벅지 마사지", img: "assets/ref/clubes_sofa_casual.jpg", thumb: "assets/thumbs/clubes_sofa_casual.jpg", cuts: ["3-11①", "3-12", "3-14 전반", "10-8", "10-12"] },
    { key: "clubes_sofa_workout", title: "클럽이에스 · 소파 (운동복)", sub: "레깅스 · 허벅지 위 제품", img: "assets/ref/clubes_sofa_workout.jpg", thumb: "assets/thumbs/clubes_sofa_workout.jpg", cuts: ["3-1 운동", "3-2", "3-4", "3-5", "3-6", "3-7", "3-8", "3-9", "3-10", "3-13", "10-4", "10-5", "10-6"] }
  ],

  /* 공통 촬영 세팅 (원문 그대로) */
  settings: [
    { icon: "📱", label: "9:16 세로" },
    { icon: "📷", label: "후면 카메라" },
    { icon: "🎞️", label: "1080p+" },
    { icon: "🚫", label: "필터·줌 금지" },
    { icon: "🔒", label: "삼각대 고정" },
    { icon: "⏱️", label: "시작/끝 2초 여유" },
    { icon: "⏩", label: "실제 속도" },
    { icon: "🔇", label: "TV·음악 OFF" },
    { icon: "🏷️", label: "타사 로고 가림" },
    { icon: "💡", label: "밝은 곳" },
    { icon: "🎙️", label: "촬영·후시녹음 분리" },
    { icon: "🗣️", label: "대사는 대본 그대로 · 빠른 톤" },
    { icon: "🔤", label: "다무통 로고 노출" },
    { icon: "📁", label: "파일명 대본 번호 순 (1.mp4, 7(1).mp4)" },
    { icon: "☁️", label: "구글 서버 업로드" }
  ],

  /* 소품 체크리스트 */
  props: {
    home: {
      title: "집에서 챙김",
      icon: "🏠",
      items: [
        "다무통 본체 + 스트랩 (완충)",
        "충전선",
        "삼각대",
        "노트북",
        "괄사 (or 미니 폼롤러)",
        "단일 헤드 마사지건",
        "작은 원헤드 진동 마사지기 + 로고 가릴 테이프",
        "100원 동전 4개"
      ]
    },
    jeju: {
      title: "제주에서 구매",
      icon: "🛒",
      items: [
        "닭가슴살 · 샐러드 (편의점)",
        "달력 + 펜 (다이소/편의점)"
      ]
    },
    clothes: {
      title: "의상 4벌 (큰 로고 X)",
      icon: "👚",
      items: [
        "잠옷",
        "반팔티 + 고무줄 바지",
        "운동복 (레깅스/반바지 + 상의)",
        "편한 홈웨어"
      ]
    }
  },

  /* 29컷 — id, group, outfit, costume(원문), place, props, time(갱신 표시), timeRaw(원문), moved(시간 변경 여부), line(대사), act(행동), frame(구도 힌트), zone(레퍼런스) */
  cuts: [
    /* ────────── 1. 스탠포드 호텔 애월 (5컷) ────────── */
    {
      id: "3-11②", group: "stanford", outfit: "pajama", costume: "잠옷",
      place: "스탠포드 침대", props: "다무통 본체 · 삼각대 · 휴대폰",
      time: "1/1(금) 오전 · 11:00 전", timeRaw: "12/31 밤", moved: true,
      line: `자기 전 폰 볼 때는 종아리에,`,
      act: `침대에 기대 휴대폰 보면서 종아리 아래에 마사지기 대고 쉬기`,
      frame: "측면 · 어깨너머 미디엄", zone: "stanford_bed_pajama"
    },
    {
      id: "10-11", group: "stanford", outfit: "pajama", costume: "잠옷",
      place: "스탠포드 침대", props: "다무통 본체 · 삼각대",
      time: "1/1(금) 오전 · 11:00 전", timeRaw: "12/31 밤", moved: true,
      line: `다이어트에 이미 시간도 돈도 많이 쓰고 있다면 바디 관리 비용은 이제 아껴보세요.`,
      act: `침대에 풀썩 누워 배 위 전원 ON → 양손 머리 뒤 깍지 "아~ 편하다" 눈 감기 → 옆으로 고개 돌려 드라마 보며 웃음(손은 제품 잡지 않고 자유롭게)`,
      frame: "정면 풀샷 · 배 위 제품", zone: "stanford_bed_pajama"
    },
    {
      id: "3-3", group: "stanford", outfit: "homewear", costume: "편한 홈웨어",
      place: "스탠포드 침대", props: "다무통 본체 · 삼각대",
      time: "1/1(금) 오전 · 11:00 전", timeRaw: "1/1 아침 11시 전", moved: false,
      line: `그래서 저는 아예 누워서 해버려요ㅋㅋ`,
      act: `누워서 허벅지 마사지, 편안하고 시원한 표정`,
      frame: "침대 정면 미디엄 · 허벅지 위", zone: "stanford_bed_homewear"
    },
    {
      id: "10-7", group: "stanford", outfit: "active", costume: "레깅스",
      place: "스탠포드 밝은 벽·거울 앞", props: "삼각대",
      time: "1/1(금) 오전 · 11:00 전", timeRaw: "1/1 아침 11시 전", moved: false,
      line: `누워서 10분 했을 뿐인데 다음 날 몸이 한결 가벼운 느낌!`,
      act: `레깅스 하체핏·허리 라인 보여주는 컷`,
      frame: "거울 앞 전신 · 측면 라인", zone: "stanford_leggings_fit"
    },
    {
      id: "3-14 후반", group: "stanford", outfit: "product", costume: "없음(제품만)",
      place: "스탠포드 흰 침구·창가", props: "다무통 본체 · 삼각대",
      time: "1/1(금) 오전 · 11:00 전", timeRaw: "1/1 아침 11시 전", moved: false,
      line: `지금 아래 링크에서 할인가 확인해 보세요.`,
      act: `흰 침구·창가에 제품만 놓고 단독 뷰티컷`,
      frame: "제품 단독 클로즈업 · 자연광", zone: "stanford_window_product"
    },

    /* ────────── 2. 클럽이에스 30평 · 식탁 & 소파 (11컷) ────────── */
    {
      id: "3-1 식단", group: "clubes-table", outfit: "active", costume: "운동복",
      place: "클럽이에스 식탁", props: "닭가슴살 · 샐러드(제주 편의점) · 삼각대",
      time: "1/1(금) 밤 ~ 1/2(토) 아침", timeRaw: "1/1 밤 or 1/2 아침", moved: false,
      line: `살 한번 빼보겠다고 식단 챙기랴, 운동하랴...`,
      act: `닭가슴살·샐러드 식단 보여주기 (빠른 교차편집용)`,
      frame: "식탁 위 고각 · 접시 클로즈업", zone: "clubes_dining_meal"
    },
    {
      id: "3-11③", group: "clubes-table", outfit: "homewear", costume: "편한 홈웨어",
      place: "클럽이에스 식탁", props: "노트북 · 다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `일하다 뻐근할 땐 어깨까지!`,
      act: `노트북 앞에서 일하다 어깨에 마사지기 대고 풀기`,
      frame: "식탁 측면 미디엄 · 어깨 위", zone: "clubes_dining_work"
    },
    {
      id: "10-10", group: "clubes-table", outfit: "homewear", costume: "편한 홈웨어",
      place: "클럽이에스 식탁", props: "달력+펜(제주 다이소/편의점) · 100원 동전 4개 · 다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `한 번 구매해서 1년간 매일 사용하면 하루 약 400원대.`,
      act: `달력 오늘 날짜 동그라미(앞 날짜 연결) → 손바닥 위 100원 동전 4개 하나씩 올리기(제품 보이게) → 제품 옆 내려놓고 "이 정도면 괜찮지?" 고개 끄덕`,
      frame: "식탁 고각 · 손바닥 동전 클로즈업", zone: "clubes_dining_coins"
    },
    {
      id: "10-1", group: "clubes-table", outfit: "halfsleeve", costume: "반팔티+고무줄 바지",
      place: "클럽이에스 거실 소파", props: "휴대폰 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `뱃살 빼겠다고 다이어트에만 매달 몇십만 원씩 쓰시는 분들?`,
      act: `구부정 앉아 폰 보다 눈 커지며 놀람 → 고무줄 바지 위 접힌 뱃살 꼬집고 한숨 (최대한 많아 보이게)`,
      frame: "소파 측면 미디엄 · 배 꼬집기", zone: "clubes_sofa_halfsleeve"
    },
    {
      id: "10-2", group: "clubes-table", outfit: "halfsleeve", costume: "반팔티+고무줄 바지",
      place: "클럽이에스 거실 소파", props: "휴대폰 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `이제 집에서 누워서 관리하세요!`,
      act: `폰 소파에 툭 던지고 그대로 털썩 눕기`,
      frame: "소파 정면 미디엄 · 눕는 동작", zone: "clubes_sofa_halfsleeve"
    },
    {
      id: "10-3", group: "clubes-table", outfit: "halfsleeve", costume: "반팔티+고무줄 바지",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `바로 다무통 텐 헤드 마사지기!`,
      act: `제품 카메라 앞으로 들어 올린 뒤 → 옷 위 배 힘 빼고 올리기 (실제 속도)`,
      frame: "제품 정면 클로즈업 → 배 위", zone: "clubes_sofa_halfsleeve"
    },
    {
      id: "3-11①", group: "clubes-table", outfit: "homewear", costume: "편한 홈웨어",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 삼각대",
      time: "1/1(금) 밤 ~ 1/2(토) 아침", timeRaw: "1/1 밤 or 1/2 아침", moved: false,
      line: `밀린 드라마 볼 때는 허벅지에,`,
      act: `소파 기대 TV 보며 허벅지 마사지`,
      frame: "소파 측면 · TV 보는 시선", zone: "clubes_sofa_casual"
    },
    {
      id: "3-12", group: "clubes-table", outfit: "homewear", costume: "편한 홈웨어",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `따로 시간 낼 필요 없이 평소처럼 쉬면서 전신 마사지까지 할수있어요`,
      act: `등·어깨 마사지 받으며 시원한 표정 전신 컷 (4분할 노출용)`,
      frame: "전신 와이드 (4분할용)", zone: "clubes_sofa_casual"
    },
    {
      id: "3-14 전반", group: "clubes-table", outfit: "homewear", costume: "편한 홈웨어",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `지금 아래 링크에서 할인가 확인해 보세요.`,
      act: `제품 들고 아래 가리키는 모습`,
      frame: "미디엄 · 제품 + 아래 손짓", zone: "clubes_sofa_casual"
    },
    {
      id: "10-8", group: "clubes-table", outfit: "homewear", costume: "편한 홈웨어",
      place: "클럽이에스 거실 소파", props: "다무통 본체+스트랩 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `딥티슈 마사지로 뭉친 어깨랑 등까지 풀어주고요.`,
      act: `어깨·목 주무르며 아픈 표정 → 스트랩 당겨 어깨 툭 내려감 → LCD 3→6 올리기 → 소파 등받이와 등 사이 끼우고 녹아드는 표정`,
      frame: "측면 미디엄 · 등받이 사이 끼우기", zone: "clubes_sofa_casual"
    },
    {
      id: "10-12", group: "clubes-table", outfit: "homewear", costume: "편한 홈웨어",
      place: "클럽이에스 거실 소파", props: "다무통 본체(셀카 각도)",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `지금 비밀링크에서 최대 할인 확인해 보세요!`,
      act: `작동 중인 제품 카메라 앞 쑥 내밀기(헤드 10개 크게, 소리 들리게) → 내리고 "이건 꼭 써봐" 웃음 → 화면 아래 콕콕 5초+ (하단 비우기)`,
      frame: "셀카 앵글 근접 · 헤드 10개", zone: "clubes_sofa_casual"
    },

    /* ────────── 3. 클럽이에스 30평 · 거실 소파 운동복 (13컷) ────────── */
    {
      id: "3-1 운동", group: "clubes-workout", outfit: "active", costume: "운동복(레깅스/반바지+상의)",
      place: "클럽이에스 거실·소파", props: "삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `살 한번 빼보겠다고 식단 챙기랴, 운동하랴...`,
      act: `맨몸 스쿼트 → 지친 표정으로 소파에 쓰러지기`,
      frame: "정면 전신 · 스쿼트 → 소파", zone: "clubes_sofa_workout"
    },
    {
      id: "3-2", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 거실 소파", props: "괄사(or 미니 폼롤러) · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `안 그래도 힘든데 하체 마사지까지 언제 일일이 하고 있어요?`,
      act: `폼롤러/괄사 힘겹게 굴리다 팔 털며 지친 표정 → 옆으로 밀어내기`,
      frame: "소파 앞 미디엄 · 괄사 클로즈업", zone: "clubes_sofa_workout"
    },
    {
      id: "3-4", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `가만히 있는데 허벅지가 이렇게까지 움직이는 거 보이세요?`,
      act: `허벅지 살 출렁 초근접 → 측면 진동 샷 → 내려다보며 놀람 (작동음 강조)`,
      frame: "허벅지 초근접 → 측면", zone: "clubes_sofa_workout"
    },
    {
      id: "3-5", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `바로 다무통 텐헤드 마사지기인데요.`,
      act: `배 위 10헤드 초근접 → 카메라 천천히 빠지며 눈 감고 소파 푹 기대 "아... 시원하다"`,
      frame: "10헤드 초근접 → 풀백", zone: "clubes_sofa_workout"
    },
    {
      id: "3-6", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 거실 소파", props: "단일 헤드 마사지건 · 다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `기존 마사지건은 한 곳씩 옮겨가며 두드려야 하는데 / 얘는 무려 10개의 헤드가 동시에!`,
      act: `2분할 비교용 — 왼쪽 단일 헤드 마사지건 / 오른쪽 다무통 텐헤드 동시 마사지`,
      frame: "2분할 비교 (좌 마사지건 / 우 텐헤드)", zone: "clubes_sofa_workout"
    },
    {
      id: "3-7", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `뱃살 같은 넓은 부위도 한 번에 마사지해 줘요.`,
      act: `허벅지 바깥쪽·종아리로 옮겨가며 사용`,
      frame: "측면 미디엄 · 부위 이동", zone: "clubes_sofa_workout"
    },
    {
      id: "3-8", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 거실 소파", props: "작은 원헤드 진동 마사지기 + 로고 가릴 테이프 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `근데 편하게 관리한다고 마사지까지 약하면 아쉽잖아요?`,
      act: `작은 원헤드(로고 가림) 위 손바닥 → 거의 안 흔들림+'위잉' 약한 소리 → 시큰둥 갸웃`,
      frame: "손바닥 클로즈업 · 로고 가림 확인", zone: "clubes_sofa_workout"
    },
    {
      id: "3-9", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `1분에 무려 4,900번! 묵직하게 두드려주는데 와... 진짜 자극 장난 아니죠?`,
      act: `뒤집고 버튼 '딸깍' → 손바닥 통통 튕김·손가락 떨림 초근접(실제 속도, 타격음 크게) → "어?" 웃음 → 배 출렁임 연결`,
      frame: "손바닥 초근접 · 타격음 강조", zone: "clubes_sofa_workout"
    },
    {
      id: "3-10", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 소파→침대", props: "다무통 본체(완충, 선 없이) · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `9단계 강도 조절에 심지어 완전 무선!`,
      act: `LCD 3→6→9 리액션 커짐 → 한 손 들고 침대로 걸어감(무선 전신샷) → 침대 누워 종아리 아래 받치고 휴식`,
      frame: "LCD 클로즈업 → 무선 전신샷", zone: "clubes_sofa_workout"
    },
    {
      id: "3-13", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `다이어트에 이미 시간도 돈도 많이 쓰고 있다면 마사지만큼은 쉽고 편하게!`,
      act: `뱃살·허벅지에 대고 살 떨리는 모습 보여주기`,
      frame: "정면 미디엄 · 배·허벅지", zone: "clubes_sofa_workout"
    },
    {
      id: "10-4", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `헤드 10개가 동시에 1분에 무려 4,900번을 두들겨주니까`,
      act: `정면 ON → 동시 움직임 초근접 → 측면 → 배 클로즈업 (각 5초+, "오~" 표정)`,
      frame: "5초+ 롱테이크 · 정면→측면→배", zone: "clubes_sofa_workout"
    },
    {
      id: "10-5", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `이거 보세요, 허벅지며 뱃살이 탈탈 털린다니까요`,
      act: `허벅지 출렁 ↔ 배 출렁 빠른 교차 + 위에서 찍은 컷 1번 (실제 속도, 타격음 크게)`,
      frame: "교차편집 + 고각 1컷", zone: "clubes_sofa_workout"
    },
    {
      id: "10-6", group: "clubes-workout", outfit: "active", costume: "운동복",
      place: "클럽이에스 거실 소파", props: "다무통 본체 · 휴대폰 · 삼각대",
      time: "1/2(토) 오전 · 11:00 전", timeRaw: "1/2 아침 11시 전", moved: false,
      line: `50W 고출력 모터라 열 손가락으로 꾹꾹 주무르는 느낌인데 무선이라 누워서 휴대폰 보는 10분이면 끝!`,
      act: `앉아 양손 허벅지 주무르다 손목 털기 → 누워 허벅지 위 ON → 양손 폰 보며 웃는 전신샷 (클로즈업 X, 충전선 없게)`,
      frame: "멀리서 전신샷 · 무선 강조", zone: "clubes_sofa_workout"
    }
  ],

  /* Google Drive 업로드 폴더 — 본인 계정 전용 비공개(공개 링크 아님 · 권한 없는 사람은 열 수 없음)
     - 컷이 기획안 3이면 folders["3"], 기획안 10이면 folders["10"] 폴더를 연다. */
  drive: {
    root: { name: "다무통_제주촬영_20270101", url: "https://drive.google.com/drive/folders/1O8MN6pFcKdE-NkoBAoj05JhD6G6ga8UG" },
    folders: {
      "3": { name: "기획안3", url: "https://drive.google.com/drive/folders/1uuBwZSxbgO_RVGTVZ7Fq6z3oYK_FWP7T" },
      "10": { name: "기획안10", url: "https://drive.google.com/drive/folders/1B7L7IR9_ge49Srqum_6JWDLzC7vmTdss" },
      "voice": { name: "후시녹음", url: "https://drive.google.com/drive/folders/19ojYVskWviaMHi71eL4BT6zx4C_JTqOF" }
    },
    tip: "슬레이트 1초 넣고 원본 화질 그대로 올리면 내가 파일명 정리",
    /* 컷 ID → 목표 파일명. 원문 규칙 "대본 번호 순 · 다시 찍은 컷은 7(1), 7(2)" 그대로.
       번호를 공유하는 컷(3-1 식단/운동, 3-11 ①②③, 3-14 전반/후반)은 (1)(2)(3)을 붙인다. */
    files: {
      "3-1 식단": "3-1(1).mp4",
      "3-1 운동": "3-1(2).mp4",
      "3-2": "3-2.mp4",
      "3-3": "3-3.mp4",
      "3-4": "3-4.mp4",
      "3-5": "3-5.mp4",
      "3-6": "3-6.mp4",
      "3-7": "3-7.mp4",
      "3-8": "3-8.mp4",
      "3-9": "3-9.mp4",
      "3-10": "3-10.mp4",
      "3-11①": "3-11(1).mp4",
      "3-11②": "3-11(2).mp4",
      "3-11③": "3-11(3).mp4",
      "3-12": "3-12.mp4",
      "3-13": "3-13.mp4",
      "3-14 전반": "3-14(1).mp4",
      "3-14 후반": "3-14(2).mp4",
      "10-1": "10-1.mp4",
      "10-2": "10-2.mp4",
      "10-3": "10-3.mp4",
      "10-4": "10-4.mp4",
      "10-5": "10-5.mp4",
      "10-6": "10-6.mp4",
      "10-7": "10-7.mp4",
      "10-8": "10-8.mp4",
      "10-10": "10-10.mp4",
      "10-11": "10-11.mp4",
      "10-12": "10-12.mp4"
    }
  }
};
