/* 서울 호텔 웨딩 300명 비용 대시보드
   data.json 하나만 갱신하면 모든 지표·차트·표가 다시 계산됩니다. */

let DATA = null;
const charts = {};

const S = {
  hotel: 'lotteworld',
  guests: 300,
  tier: 'min',                 // min | mid | max
  opt: { drink: false, sdm: false, staging: false },
  gift: 0,                     // 인당 만원
  filter: 'all',
  sort: 'total',
  dir: 1
};

const REGION_LABEL = { gangnam: '강남·서초·송파', downtown: '여의도·용산·도심', mapo: '마포·공덕', gangseo: '강서·마곡', east: '광진', west: '구로·신도림' };
const TIER_LABEL = { min: '공시 최저', mid: '중간', max: '성수기 최고' };

/* ---------------- helpers ---------------- */
function won(v) {                      // 만원 단위 숫자 → 표시
  if (v === null || v === undefined || isNaN(v)) return '—';
  const n = Math.round(v * 10) / 10;
  if (Math.abs(n) >= 10000) {
    const eok = Math.floor(n / 10000), man = Math.round(n % 10000);
    return man === 0 ? `${eok}억` : `${eok}억 ${man.toLocaleString()}만`;
  }
  return `${n % 1 === 0 ? n.toLocaleString() : n.toFixed(1)}만`;
}
function wonShort(v) {                 // 축 눈금용
  if (v === null || v === undefined) return '';
  if (Math.abs(v) >= 10000) {
    const e = v / 10000;
    return `${e % 1 === 0 ? e : e.toFixed(1)}억`;
  }
  return v.toLocaleString();
}
function perWon(v) {                   // 인당 원 단위
  return `${Math.round(v).toLocaleString()}원`;
}
function hotelById(id) { return DATA.hotels.find(h => h.id === id); }
function cur() { return hotelById(S.hotel); }

function foodUnit(h) {
  const [a, b] = h.food;
  if (S.tier === 'mid') return (a + b) / 2;
  if (S.tier === 'max') return b;
  return a;
}
function billedGuests(h) { return Math.max(S.guests, h.guarantee_min); }

/* 음주류 1인 단가 — 식대에 포함된 업체는 0 */
function drinkPerPerson(h) {
  if (h.drink && h.drink.included) return 0;
  return (h.drink && h.drink.per_person) || DATA.sim.drink_default_per_person;
}
function drinkLabelText(h) {
  return h.drink && h.drink.included ? '식대 포함' : `1인 ${perWon(drinkPerPerson(h))}`;
}

function calc(h) {
  const billed = billedGuests(h);
  const unit = foodUnit(h);
  const food = billed * unit;                 // 만원
  const venue = h.venue[0];
  const decor = h.decor[0];
  const base = food + venue + decor;
  const drinkRate = S.opt.drink ? drinkPerPerson(h) : 0;
  const drink = billed * drinkRate / 10000;   // 원 → 만원
  const sdm = S.opt.sdm ? DATA.sim.sdm_cost : 0;
  const staging = S.opt.staging ? DATA.sim.staging_cost : 0;
  const extra = drink + sdm + staging;
  const total = base + extra;
  const gift = S.gift * S.guests;
  return { billed, unit, food, venue, decor, base, drink, sdm, staging, extra, total, gift, net: total - gift };
}

/* 300명 · 공시 최저 고정 계산 (비교 차트·표) */
function at300(h) {
  const billed = Math.max(300, h.guarantee_min);
  const food = billed * h.food[0];
  const venue = h.venue[0], decor = h.decor[0];
  return { billed, food, venue, decor, total: food + venue + decor };
}

/* ---------------- chart theme ---------------- */
const C = {
  em: '#34d399', cy: '#22d3ee', am: '#fbbf24', ro: '#fb7185', vi: '#a78bfa',
  ink: '#e8eef5', ink2: '#a3b1c2', ink3: '#6b7c8f',
  grid: 'rgba(255,255,255,.05)'
};

function chartDefaults() {
  if (!window.Chart) return;
  Chart.defaults.color = C.ink3;
  Chart.defaults.font.family = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif';
  Chart.defaults.font.size = 11;
  Chart.defaults.borderColor = C.grid;
  Chart.defaults.plugins.legend.display = false;
  Chart.defaults.plugins.tooltip.backgroundColor = 'rgba(10,14,20,.94)';
  Chart.defaults.plugins.tooltip.borderColor = 'rgba(255,255,255,.12)';
  Chart.defaults.plugins.tooltip.borderWidth = 1;
  Chart.defaults.plugins.tooltip.titleColor = C.ink;
  Chart.defaults.plugins.tooltip.bodyColor = C.ink2;
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.plugins.tooltip.displayColors = true;
  Chart.defaults.plugins.tooltip.boxPadding = 4;
}

/* 기준선 (세로 점선) */
const refLines = {
  id: 'refLines',
  afterDatasetsDraw(chart, args, opts) {
    if (!opts || !opts.values || !opts.values.length) return;
    const { ctx, chartArea, scales } = chart;
    const x = scales.x;
    ctx.save();
    opts.values.forEach(v => {
      const px = x.getPixelForValue(v);
      if (px < chartArea.left - 1 || px > chartArea.right + 1) return;
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(232,238,245,.30)';
      ctx.moveTo(px, chartArea.top);
      ctx.lineTo(px, chartArea.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(163,177,194,.85)';
      ctx.font = '600 10px "Pretendard","Apple SD Gothic Neo",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(wonShort(v), px, chartArea.top - 5);
    });
    ctx.restore();
  }
};

/* 도넛 가운데 합계 */
const centerText = {
  id: 'centerText',
  afterDraw(chart, args, opts) {
    if (!opts || !opts.main) return;
    const { ctx, chartArea } = chart;
    const cx = (chartArea.left + chartArea.right) / 2;
    const cy = (chartArea.top + chartArea.bottom) / 2;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(163,177,194,.9)';
    ctx.font = '600 10px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText(opts.label || '', cx, cy - 8);
    ctx.fillStyle = C.ink;
    ctx.font = '700 17px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText(opts.main, cx, cy + 11);
    ctx.restore();
  }
};

/* ---------------- header / KPIs ---------------- */
function renderHead() {
  document.getElementById('chip-updated').textContent = DATA.meta.updated;
  document.getElementById('head-sub').textContent = DATA.meta.basis;
  document.getElementById('head-spec').textContent = 'VAT 포함 · 현재 선택 ' + cur().name;
  const a = document.getElementById('src-link');
  a.href = DATA.meta.source_primary;
  a.title = DATA.meta.source_primary_label;
}

function renderKPI() {
  const totals = DATA.hotels.map(h => at300(h).total);
  const min = Math.min(...totals), max = Math.max(...totals);
  const cheap = DATA.hotels.filter(h => at300(h).total <= 5000)
    .sort((a, b) => at300(a).total - at300(b).total);
  const minH = DATA.hotels.find(h => at300(h).total === min);
  const maxH = DATA.hotels.find(h => at300(h).total === max);

  const cards = [
    {
      label: '대상 호텔',
      value: `${DATA.hotels.length}곳`,
      note: '서울 · 하객 300명 수용 홀',
      mini: `<div class="mini"><i style="width:100%"></i></div>`
    },
    {
      label: '300명 최소 총액 범위',
      value: `${Math.round(min).toLocaleString()}만 ~ ${Math.round(max).toLocaleString()}만`,
      sm: true, hero: true,
      note: `${minH.short} ~ ${maxH.short}`,
      mini: `<div class="mini split"><i style="width:${(min / max) * 100}%;background:var(--em)"></i><i style="flex:1;background:rgba(52,211,153,.18)"></i></div>`
    },
    {
      label: '5천만 원 이하',
      value: `${cheap.length}곳`,
      note: `${won(at300(cheap[0]).total)} ~ ${won(at300(cheap[cheap.length - 1]).total)}`,
      mini: `<div class="mini"><i class="cy" style="width:${(cheap.length / DATA.hotels.length) * 100}%"></i></div>`
    },
    {
      label: '기준일',
      value: DATA.meta.updated,
      sm: true,
      note: '참가격 공시 · VAT 포함',
      mini: `<div class="mini"><i class="am" style="width:100%"></i></div>`
    }
  ];

  document.getElementById('kpi-grid').innerHTML = cards.map(c => `
    <div class="kpi${c.hero ? ' hero' : ''}">
      <div class="label">${c.label}</div>
      <div class="row"><div class="value${c.sm ? ' sm' : ''}">${c.value}</div></div>
      <div class="note">${c.note}</div>
      ${c.mini || ''}
    </div>`).join('');
}

/* ---------------- simulator ---------------- */
function buildSelect() {
  const sel = document.getElementById('sim-hotel');
  const groups = [
    ['gangnam', '강남·서초·송파'],
    ['downtown', '여의도·용산·도심'],
    ['mapo', '마포·공덕'],
    ['gangseo', '강서·마곡'],
    ['east', '광진'],
    ['west', '구로·신도림']
  ];
  sel.innerHTML = groups.map(([g, label]) => {
    const items = DATA.hotels.filter(h => h.region === g)
      .sort((a, b) => at300(a).total - at300(b).total)
      .map(h => `<option value="${h.id}">${h.short} · ${h.hall} · ${won(at300(h).total)}</option>`).join('');
    return `<optgroup label="${label}">${items}</optgroup>`;
  }).join('');
  sel.value = S.hotel;
  sel.addEventListener('change', () => { S.hotel = sel.value; updateAll(); });
}

function buildGuestPresets() {
  const box = document.getElementById('sim-guest-presets');
  box.innerHTML = DATA.sim.guests_presets.map(n =>
    `<button type="button" data-g="${n}" aria-pressed="${n === S.guests}">${n}명</button>`).join('');
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-g]');
    if (!b) return;
    S.guests = Number(b.dataset.g);
    document.getElementById('sim-guests').value = String(S.guests);
    updateAll();
  });
}

function buildGift() {
  const box = document.getElementById('sim-gift');
  box.innerHTML = DATA.sim.gift_presets.map(g =>
    `<button type="button" data-key="${g.v}" aria-pressed="${g.v === S.gift}">${g.label}</button>`).join('');
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-key]');
    if (!b) return;
    S.gift = Number(b.dataset.key);
    updateAll();
  });
}

function buildTier() {
  document.getElementById('sim-tier').addEventListener('click', e => {
    const b = e.target.closest('button[data-tier]');
    if (!b) return;
    S.tier = b.dataset.tier;
    updateAll();
  });
}

function buildOptions() {
  document.getElementById('sim-options').addEventListener('click', e => {
    const b = e.target.closest('button[data-opt]');
    if (!b) return;
    const k = b.dataset.opt;
    S.opt[k] = !S.opt[k];
    updateAll();
  });
}

function renderSimControls() {
  const h = cur();
  document.querySelectorAll('#sim-tier button').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.tier === S.tier)));
  document.querySelectorAll('#sim-guest-presets button').forEach(b =>
    b.setAttribute('aria-pressed', String(Number(b.dataset.g) === S.guests)));
  document.querySelectorAll('#sim-options button').forEach(b =>
    b.setAttribute('aria-pressed', String(!!S.opt[b.dataset.opt])));
  document.querySelectorAll('#sim-gift button').forEach(b =>
    b.setAttribute('aria-pressed', String(Number(b.dataset.key) === S.gift)));
  document.getElementById('sim-hotel').value = S.hotel;
  document.getElementById('sim-guests').value = String(S.guests);

  const billed = billedGuests(h);
  document.getElementById('sim-guest-val').textContent = `${S.guests}명`;
  document.getElementById('sim-guest-sub').textContent =
    S.guests < h.guarantee_min ? `보증 ${h.guarantee_min}명 적용` : `보증 ${h.guarantee_min}명 충족`;
  document.getElementById('guarantee-mark').textContent = `보증 ${h.guarantee_min}명`;
  document.getElementById('drink-label').textContent = drinkLabelText(h);
  document.getElementById('sim-basis').textContent = `VAT 포함 · ${TIER_LABEL[S.tier]}`;

  const over = h.capacity_max && S.guests > h.capacity_max;
  const hint = document.getElementById('sim-hotel-hint');
  hint.className = 'sim-hint' + (over ? ' warn' : '');
  hint.innerHTML = over
    ? `<b>${h.name}</b> ${h.hall} · 수용 ${h.capacity_max}명 초과 — 홀 변경이나 다른 업체가 필요합니다.`
    : `<b>${h.name}</b> ${h.hall} · ${h.district} ${h.grade}성 · 1인 식대 ${h.food[0]}만~${h.food[1]}만 · 정산 인원 <b>${billed}명</b>`;

  /* 선택한 호텔 웨딩홀 사진 · 네이버 지도 */
  const svImg = document.getElementById('sv-img');
  if (svImg) {
    const mapHref = h.naverMapUrl || ('https://map.naver.com/p/search/' + encodeURIComponent(h.name));
    if (svImg.getAttribute('src') !== h.image) svImg.src = h.image;
    svImg.alt = `${h.name} ${h.hall} 웨딩홀`;
    document.getElementById('sv-hall').textContent = h.hall;
    document.getElementById('sv-meta').textContent = `${h.name} · ${h.district} · ${h.grade}성`;
    const svMap = document.getElementById('sv-map');
    svMap.href = mapHref;
    svMap.setAttribute('aria-label', `${h.name} 네이버 지도 열기`);
    const svSrc = document.getElementById('sv-src');
    if (h.imageSource) { svSrc.href = h.imageSource; svSrc.hidden = false; }
    else { svSrc.hidden = true; }
  }
}

function renderSimKPI() {
  const h = cur();
  const c = calc(h);
  const rows = [
    {
      cls: 'cy', label: '웨딩홀 기본 견적', value: won(c.base),
      note: `식대 ${c.unit % 1 ? c.unit.toFixed(1) : c.unit}만 × ${c.billed}명 + 대관·장식`
    },
    {
      cls: 'em', label: '추가비용 포함 총예산', value: won(c.total),
      note: c.extra > 0 ? `추가 ${won(c.extra)} 포함` : '추가 비용 없음'
    },
    {
      cls: 'am', label: '예상 축의금', value: c.gift > 0 ? won(c.gift) : '—',
      note: c.gift > 0 ? `${S.guests}명 × ${S.gift}만` : '상쇄 없음'
    },
    {
      cls: 'ro', label: '예상 실부담액', value: won(c.net),
      note: c.gift > 0 ? `총예산의 ${Math.round((c.net / c.total) * 100)}%` : '총예산 그대로'
    }
  ];
  document.getElementById('sim-kpis').innerHTML = rows.map(r => `
    <div class="skpi ${r.cls}">
      <div class="label">${r.label}</div>
      <div class="row"><div class="value">${r.value}</div></div>
      <div class="note">${r.note}</div>
    </div>`).join('');

  document.getElementById('sim-foot').textContent =
    `총액 = 1인 식대 × max(하객, 보증) + 대관료 ${h.venue[0] ? won(h.venue[0]) : '없음'} + 기본 장식 ${h.decor[0] ? won(h.decor[0]) : '없음'}`
    + (S.opt.drink ? (h.drink && h.drink.included ? ' + 음주류 식대 포함' : ` + 음주류 ${perWon(drinkPerPerson(h))} × ${c.billed}명`) : '');
}

/* ---------------- chart ② 하객 수별 ---------------- */
function renderGuestChart() {
  const h = cur();
  const xs = [];
  for (let g = DATA.sim.guests_min; g <= DATA.sim.guests_max; g += DATA.sim.guests_step) xs.push(g);
  const saved = S.guests;
  const baseLine = [], totalLine = [];
  xs.forEach(g => {
    S.guests = g;
    const c = calc(h);
    baseLine.push(Math.round(c.base));
    totalLine.push(Math.round(c.total));
  });
  S.guests = saved;

  const same = baseLine.every((v, i) => v === totalLine[i]);
  const data = {
    labels: xs,
    datasets: same
      ? [{ label: '총액', data: totalLine, borderColor: C.em, backgroundColor: 'rgba(52,211,153,.10)', fill: true, tension: .28, borderWidth: 2, pointRadius: ctx => (xs[ctx.dataIndex] === S.guests ? 4 : 0), pointBackgroundColor: C.em, pointHoverRadius: 5 }]
      : [
        { label: '기본 견적', data: baseLine, borderColor: C.ro, borderDash: [4, 3], backgroundColor: 'transparent', tension: .28, borderWidth: 1.5, pointRadius: 0, pointHoverRadius: 4 },
        { label: '총예산', data: totalLine, borderColor: C.em, backgroundColor: 'rgba(52,211,153,.10)', fill: true, tension: .28, borderWidth: 2, pointRadius: ctx => (xs[ctx.dataIndex] === S.guests ? 4 : 0), pointBackgroundColor: C.em, pointHoverRadius: 5 }
      ]
  };

  const cfg = {
    type: 'line',
    data,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 8, right: 6 } },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            maxTicksLimit: 6,
            callback: v => `${xs[v]}${xs[v] === S.guests ? ' ▲' : ''}`,
            color: ctx => (xs[ctx.tick.value] === S.guests ? C.em : C.ink3),
            font: ctx => ({ size: 10, weight: xs[ctx.tick.value] === S.guests ? '700' : '400' })
          }
        },
        y: {
          beginAtZero: false,
          grid: { color: C.grid },
          border: { display: false },
          ticks: { maxTicksLimit: 5, callback: v => wonShort(v) }
        }
      },
      plugins: {
        tooltip: {
          callbacks: {
            title: items => `${items[0].label}명`,
            label: it => `${it.dataset.label} ${won(it.parsed.y)}`
          }
        }
      }
    }
  };
  if (charts.guests) { charts.guests.destroy(); }
  charts.guests = new Chart(document.getElementById('chart-guests'), cfg);
  document.getElementById('guest-foot').textContent =
    `${h.short} · 보증 ${h.guarantee_min}명 · ${TIER_LABEL[S.tier]} 식대${same ? ' · 추가비용 없음' : ''}`;
}

/* ---------------- chart ③ 구성 도넛 ---------------- */
function renderMixChart() {
  const h = cur();
  const c = calc(h);
  const parts = [
    { label: '식대', v: c.food, color: C.cy },
    { label: '대관료', v: c.venue, color: C.em },
    { label: '기본 장식', v: c.decor, color: C.am },
    { label: '추가 비용', v: c.extra, color: C.vi }
  ].filter(p => p.v > 0);

  const cfg = {
    type: 'doughnut',
    data: {
      labels: parts.map(p => p.label),
      datasets: [{
        data: parts.map(p => Math.round(p.v)),
        backgroundColor: parts.map(p => p.color + 'e6'),
        borderColor: '#0d1218',
        borderWidth: 2,
        hoverOffset: 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      layout: { padding: 6 },
      plugins: {
        legend: {
          display: true,
          position: 'bottom',
          labels: { boxWidth: 7, boxHeight: 7, usePointStyle: true, pointStyle: 'circle', color: C.ink3, font: { size: 10.5 }, padding: 10 }
        },
        tooltip: {
          callbacks: { label: it => `${it.label} ${won(it.parsed)} (${Math.round((it.parsed / c.total) * 100)}%)` }
        },
        centerText: { label: '총예산', main: won(c.total) }
      }
    },
    plugins: [centerText]
  };
  if (charts.mix) { charts.mix.destroy(); }
  charts.mix = new Chart(document.getElementById('chart-mix'), cfg);
  document.getElementById('mix-foot').textContent =
    `실부담 ${won(c.net)} · 축의금 ${c.gift > 0 ? won(c.gift) : '없음'}`;
}

/* ---------------- chart ① 21개 호텔 비교 ---------------- */
function renderCompare() {
  const list = DATA.hotels.slice().sort((a, b) => at300(a).total - at300(b).total);
  const labels = list.map(h => h.short);
  const food = list.map(h => Math.round(at300(h).food));
  const venue = list.map(h => Math.round(at300(h).venue));
  const decor = list.map(h => Math.round(at300(h).decor));
  const isOn = i => list[i].id === S.hotel;
  const alpha = i => (isOn(i) ? 'f2' : '80');

  const cfg = {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: '식대', data: food, backgroundColor: list.map((h, i) => C.cy + alpha(i)), borderRadius: 0, stack: 's', barPercentage: .74 },
        { label: '대관료', data: venue, backgroundColor: list.map((h, i) => C.em + alpha(i)), stack: 's', barPercentage: .74 },
        { label: '기본 장식', data: decor, backgroundColor: list.map((h, i) => C.am + alpha(i)), borderRadius: { topRight: 4, bottomRight: 4 }, stack: 's', barPercentage: .74 }
      ]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 16, right: 12 } },
      scales: {
        x: {
          stacked: true,
          beginAtZero: true,
          grid: { color: C.grid },
          border: { display: false },
          ticks: { maxTicksLimit: 6, callback: v => wonShort(v) }
        },
        y: {
          stacked: true,
          grid: { display: false },
          border: { display: false },
          ticks: {
            font: ctx => ({ size: 11, weight: isOn(ctx.index) ? '700' : '400' }),
            color: ctx => (isOn(ctx.index) ? C.ink : C.ink2)
          }
        }
      },
      plugins: {
        tooltip: {
          callbacks: {
            title: items => `${list[items[0].dataIndex].name} · ${list[items[0].dataIndex].hall}`,
            label: it => `${it.dataset.label} ${won(it.parsed.x)}`,
            footer: items => {
              const h = list[items[0].dataIndex];
              return `300명 총액 ${won(at300(h).total)}`;
            }
          }
        },
        refLines: { values: DATA.sim.reference_lines }
      },
      onClick: (evt, el, chart) => {
        const pts = chart.getElementsAtEventForMode(evt, 'y', { intersect: false }, true);
        if (!pts.length) return;
        const i = pts[0].index;
        if (list[i] && list[i].id !== S.hotel) { S.hotel = list[i].id; updateAll(); }
      }
    },
    plugins: [refLines]
  };
  if (charts.compare) { charts.compare.destroy(); }
  charts.compare = new Chart(document.getElementById('chart-compare'), cfg);
  document.getElementById('compare-foot').textContent =
    `막대를 누르면 시뮬레이터 호텔이 바뀝니다 · 식대 × max(300, 보증인원) + 대관료 + 기본 장식 · 점선 ${DATA.sim.reference_lines.map(wonShort).join(' / ')}`;
}

/* ---------------- table ---------------- */
const COLS = [
  { key: 'name', label: '호텔 · 홀 · 주의', sortable: false },
  { key: 'food', label: '1인 식대', sortable: true, num: false },
  { key: 'guarantee', label: '보증인원', sortable: true },
  { key: 'venue', label: '대관+장식', sortable: true },
  { key: 'total', label: '300명 총액', sortable: true },
  { key: 'tags', label: '구간', sortable: false },
  { key: 'map', label: '네이버 지도', sortable: false }
];

function filtered() {
  let list = DATA.hotels.slice();
  const f = S.filter;
  if (REGION_LABEL[f]) list = list.filter(h => h.region === f);
  else if (f === 'fav') list = list.filter(h => h.fav);
  else if (f === 'under50') list = list.filter(h => at300(h).total <= 5000);
  else if (f === 'five') list = list.filter(h => h.grade === 5);
  const key = S.sort;
  list.sort((a, b) => {
    let va, vb;
    if (key === 'food') { va = a.food[0]; vb = b.food[0]; }
    else if (key === 'guarantee') { va = a.guarantee_min; vb = b.guarantee_min; }
    else if (key === 'venue') { va = a.venue[0] + a.decor[0]; vb = b.venue[0] + b.decor[0]; }
    else { va = at300(a).total; vb = at300(b).total; }
    return (va - vb) * S.dir;
  });
  return list;
}

function renderFilter() {
  const box = document.getElementById('hotel-filter');
  box.innerHTML = DATA.regions.map(r =>
    `<button type="button" data-f="${r.id}" aria-pressed="${r.id === S.filter}">${r.label}</button>`).join('');
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-f]');
    if (!b) return;
    S.filter = b.dataset.f;
    renderFilter(); renderTable();
  });
}

function renderTable() {
  const list = filtered();
  const maxTotal = Math.max(...DATA.hotels.map(h => at300(h).total));
  const thead = document.querySelector('#hotel-table thead');
  thead.innerHTML = `<tr>${COLS.map(c => {
    if (!c.sortable) return `<th class="${c.key === 'map' ? 'num' : ''}">${c.label}</th>`;
    const on = S.sort === c.key;
    return `<th class="sortable" data-key="${c.key}">${c.label}${on ? `<span class="sarr">${S.dir > 0 ? '▲' : '▼'}</span>` : ''}</th>`;
  }).join('')}</tr>`;

  const tbody = document.querySelector('#hotel-table tbody');
  tbody.innerHTML = list.map(h => {
    const t = at300(h);
    const on = h.id === S.hotel;
    const mapUrl = h.naverMapUrl || ('https://map.naver.com/p/search/' + encodeURIComponent(h.name));
    const imgUrl = h.image ? encodeURI(h.image) : '';
    return `<tr data-id="${h.id}" class="${on ? 'on' : ''}">
      <td>
        <div class="hrow">
          <button type="button" class="hthumb" data-zoom="1" aria-label="${h.name} ${h.hall} 웨딩홀 사진 크게 보기" title="사진 크게 보기">
            <img src="${imgUrl}" alt="${h.name} ${h.hall} 웨딩홀" loading="lazy" decoding="async" width="68" height="46">
          </button>
          <div class="hmain">
            <div class="hn"><span class="nm">${h.fav ? '<span class="favstar" title="관심 후보">★</span> ' : ''}${h.name}</span><span class="dt">${h.district}</span></div>
            <div class="hl">${h.hall}<span class="g">${h.grade}성 · ${REGION_LABEL[h.region]}</span></div>
          </div>
        </div>
      </td>
      <td>${h.food[0]}만~${h.food[1]}만</td>
      <td>${h.capacity_max && h.capacity_max !== h.guarantee_min ? `${h.guarantee_min}~${h.capacity_max}명` : `${h.guarantee_min}명`}</td>
      <td>${won(h.venue[0] + h.decor[0])}</td>
      <td>
        <div class="cellbar">
          <div class="mini"><i style="width:${(t.total / maxTotal) * 100}%"></i></div>
          <span class="v">${won(t.total)}</span>
        </div>
      </td>
      <td><div class="tg">${h.tags.map(x => `<span class="tag ${tagCls(x)}">${x}</span>`).join('')}</div></td>
      <td><a class="mapb" href="${mapUrl}" target="_blank" rel="noopener noreferrer" data-map="1" aria-label="${h.name} 네이버 지도 열기">네이버 지도 <span aria-hidden="true">↗</span></a></td>
    </tr>`;
  }).join('');

  document.getElementById('hotel-count').textContent = `${list.length}곳 / ${DATA.hotels.length}곳`;
  document.getElementById('table-sort-badge').textContent =
    `${({ total: '300명 총액', food: '1인 식대', guarantee: '보증인원', venue: '대관+장식' })[S.sort]}순`;

  tbody.onclick = e => {
    if (e.target.closest('[data-map]')) return;
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    const id = tr.dataset.id;
    if (S.hotel !== id) { S.hotel = id; updateAll(); }
    if (e.target.closest('[data-zoom]')) openPhoto(id);
  };
  thead.onclick = e => {
    const th = e.target.closest('th.sortable');
    if (!th) return;
    const k = th.dataset.key;
    if (S.sort === k) S.dir *= -1; else { S.sort = k; S.dir = 1; }
    renderTable();
  };
}

function tagCls(t) {
  if (/위약|공제|환불|불가/.test(t)) return 'ro';
  if (/포함/.test(t)) return 'em';
  if (/별도|인상|선택|0\(/.test(t)) return 'am';
  if (/가성비|단독|문턱|7천|8,800/.test(t)) return 'em';
  return 'mute';
}

/* ---------------- cautions + footer ---------------- */
function renderCautions() {
  const box = document.getElementById('caution-list');
  const icon = { em: 'M4 8.5l3 3 5-6', am: 'M6 2v8M2 6h8', ro: 'M2 2l8 8M10 2l-8 8' };
  box.innerHTML = `<div class="mrow m5">${DATA.cautions.map(c => `
    <div class="check ${c.k === 'ro' ? 'risk hi' : c.k === 'am' ? 'risk' : ''}">
      <div class="ic"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icon[c.k] || icon.em}"/></svg></div>
      <div class="tx"><div class="h">${c.h}</div><div class="d">${c.d}</div></div>
    </div>`).join('')}</div>`;
  document.getElementById('caution-badge').textContent = `${DATA.cautions.length}가지`;
}

function renderFooter() {
  const m = DATA.meta;
  document.getElementById('source-list').innerHTML = [
    `<li><a href="${m.source_primary}" target="_blank" rel="noopener">${m.source_primary_label}</a></li>`,
    `<li><a href="${m.source_raw}" target="_blank" rel="noopener">${m.source_raw_label}</a></li>`,
    `<li>호텔별 상세: 각 행의 출처 링크 — ${DATA.hotels.map(h => `<a href="${h.source}" target="_blank" rel="noopener">${h.short}</a>`).join(' · ')}</li>`,
    `<li>웨딩홀 사진 출처: ${DATA.hotels.map(h => `<a href="${h.imageSource}" target="_blank" rel="noopener">${h.short}</a>`).join(' · ')}</li>`,
    `<li>계산기: <a href="${m.source_calc}" target="_blank" rel="noopener">웨딩페어데이 결혼식 비용 계산기</a></li>`
  ].join('');
  document.getElementById('foot-notes').innerHTML =
    m.notes.map(n => `<div>· ${n}</div>`).join('') +
    `<div>· 참고: ${DATA.reference.map(r => `${r.name} ${r.hall} ${r.total300 ? won(r.total300) : r.note}`).join(' · ')}</div>`;
}

/* ---------------- 웨딩홀 사진 모달 ---------------- */
function openPhoto(id) {
  const h = hotelById(id);
  if (!h) return;
  const dlg = document.getElementById('photo-modal');
  const img = document.getElementById('pm-img');
  img.src = h.image ? encodeURI(h.image) : '';
  img.alt = `${h.name} ${h.hall} 웨딩홀 사진`;
  document.getElementById('pm-title').textContent = `${h.name} · ${h.hall}`;
  document.getElementById('pm-meta').textContent =
    `${h.district} · ${h.grade}성 · ${REGION_LABEL[h.region]} · 300명 기준 ${won(at300(h).total)}`;
  document.getElementById('pm-map').href = h.naverMapUrl || ('https://map.naver.com/p/search/' + encodeURIComponent(h.name));
  const s = document.getElementById('pm-src');
  if (h.imageSource) { s.href = h.imageSource; s.hidden = false; } else { s.hidden = true; }
  if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); }
  else dlg.setAttribute('open', '');
}

function bindPhotoEvents() {
  const btn = document.getElementById('sv-photo-btn');
  if (btn) btn.addEventListener('click', () => openPhoto(S.hotel));
  const dlg = document.getElementById('photo-modal');
  if (!dlg) return;
  const close = document.getElementById('pm-close');
  if (close) close.addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
}

/* ---------------- update ---------------- */
function updateAll() {
  renderHead();
  renderSimControls();
  renderSimKPI();
  renderGuestChart();
  renderMixChart();
  renderCompare();
  renderTable();
}

/* ---------------- init ---------------- */
async function init() {
  chartDefaults();
  const res = await fetch('data.json', { cache: 'no-store' });
  DATA = await res.json();
  S.hotel = DATA.sim.default_hotel || DATA.hotels[0].id;
  S.guests = DATA.sim.default_guests || 300;

  const guestsInput = document.getElementById('sim-guests');
  guestsInput.min = DATA.sim.guests_min;
  guestsInput.max = DATA.sim.guests_max;
  guestsInput.step = DATA.sim.guests_step;
  guestsInput.value = String(S.guests);
  guestsInput.addEventListener('input', () => {
    S.guests = Number(guestsInput.value);
    updateAll();
  });

  buildSelect();
  buildGuestPresets();
  buildGift();
  buildTier();
  buildOptions();
  renderKPI();
  renderFilter();
  renderCautions();
  renderFooter();
  bindPhotoEvents();
  updateAll();
}

init();
