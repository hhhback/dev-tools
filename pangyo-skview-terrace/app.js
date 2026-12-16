/* 판교 SK VIEW Terrace · 실거래 대시보드
   data.json 하나만 갱신하면 모든 지표·차트·표가 다시 계산됩니다. */

const PYEONG = 3.3058;

let DATA = null;
let M = null;                       // 파생 지표 모음
const state = { saleArea: 'all', tab: 'sale', tableArea: 'all', expanded: false };
const charts = {};

/* 정책·금융 기준 (data.json의 policy / rates 블록으로 덮어씀, 없으면 기본값) */
const POLICY_BASE = {
  as_of: '2026-12', region: '성남시 분당구', land_permit: '2026-12-31',
  ltv_general: 40, ltv_first: 70, ltv_multi: 0, first_movein_months: 6,
  threshold_hi: 150000, threshold_top: 250000,
  cap_le15: 60000, cap_gt15_le25: 40000, cap_gt25: 20000,
  stress_dsr: 3.0, dsr_limit: 40,
  appraisal_pct: 90, appraisal_range: [85, 95], defense_deduction: 4800,
  acq_tax_rate: 3.3, first_tax_deduction: 200, first_tax_max_price: 120000
};
const RATES_BASE = {
  as_of: '2026-12', base_rate: 3.25, cokix: 3.74, avg_new: 5.12,
  fixed5y_range: [4.34, 6.39], variable6m_range: [4.42, 6.51],
  presets: [4.5, 5.12, 5.5, 6.0]
};
let POLICY = POLICY_BASE, RATES = RATES_BASE;
const sim = { price: 138000, borrower: 'first', appraisal: true, rate: 5.12 };
let simRaf = 0;

/* 전세대출 기준 (2026-12 보증기관·한도·금리). data.json의 jeonse 블록으로 덮어씀 */
const JEONSE_BASE = {
  as_of: '2026-12', rate_avg: 4.7, rate_range: [4.0, 5.6], presets: [4.3, 4.7, 5.2],
  deposit_min: 60000, deposit_max: 100000, deposit_step: 500,
  deposit_presets: [
    { deposit: 70000, tag: 'HUG·HF 상한' },
    { deposit: 73500, tag: '최근 전세' },
    { deposit: 80000, tag: '84㎡ 중위' },
    { deposit: 85000, tag: '고층 신규' }
  ],
  ratio: 80,
  providers: {
    sgi: { short: 'SGI', label: '무주택 · SGI', cap: 50000, deposit_max: 100000, note: '최대 5억 · 10억↓' },
    hug: { short: 'HUG/HF', label: '무주택 · HUG/HF', cap: 40000, deposit_max: 70000, note: '최대 4억 · 7억↓만' },
    one: { short: '1주택', label: '1주택자', cap: 20000, deposit_max: 100000, note: '최대 2억' }
  }
};
let JEONSE = JEONSE_BASE;
const jeonse = { deposit: 80000, provider: 'sgi', rate: 4.7 };
let simMode = 'buy';
let jRaf = 0;

/* ---------------- helpers ---------------- */
function eok(v) {
  if (v === null || v === undefined || isNaN(v)) return '—';
  const neg = v < 0; v = Math.abs(v);
  const e = Math.floor(v / 10000), m = Math.round(v % 10000);
  let s;
  if (e === 0) s = `${m.toLocaleString()}만`;
  else if (m === 0) s = `${e}억`;
  else s = `${e}억 ${m.toLocaleString()}만`;
  return (neg ? '-' : '') + s;
}
function eokShort(v, digits) {
  if (v === null || v === undefined || isNaN(v)) return '—';
  const d = digits === undefined ? 2 : digits;
  const raw = (v / 10000).toFixed(d);
  // 소수부 꼬리 0만 지운다(정수 자리 0은 유지: 10억이 1억이 되지 않게)
  const s = d > 0 ? raw.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') : raw;
  return s + '억';
}
function pct(a, b) {
  if (!b) return '—';
  const p = ((a - b) / b) * 100;
  return (p >= 0 ? '+' : '') + p.toFixed(1) + '%';
}
function median(arr) {
  const a = arr.filter(v => typeof v === 'number' && !isNaN(v)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function qKey(d) { const [y, m] = d.split('-').map(Number); return `${y}Q${Math.ceil(m / 3)}`; }
function decYear(d) { const [y, m, dd] = d.split('-').map(Number); return y + (m - 1) / 12 + (dd - 1) / 365; }
function perPyeong(price, m2) { return Math.round(price / (m2 / PYEONG)); }
function monthAgo(dateStr, months) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setMonth(d.getMonth() - months);
  return d.toISOString().slice(0, 10);
}
function decToLabel(x) {
  const y = Math.floor(x + 1e-9);
  const mo = Math.min(12, Math.max(1, Math.round((x - y) * 12) + 1));
  return `${y} ${mo}월`;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function eok1(v) { return (v / 10000).toFixed(1) + '억'; }
function eok2(v) { return (v / 10000).toFixed(2).replace(/0$/, '') + '억'; }
function manWon(v) { return Math.round(v).toLocaleString() + '만'; }

/* 고정 간격 눈금: min/max 가 간격의 배수가 아니어도 깔끔한 값만 남깁니다 */
function fixedTicks(step, anchor) {
  const a = anchor || 0;
  return scale => {
    const out = [];
    let v = Math.ceil((scale.min - a) / step) * step + a;
    for (; v <= scale.max + step * 0.001; v += step) out.push({ value: Math.round(v * 1e6) / 1e6 });
    scale.ticks = out;
  };
}

/* ---------------- chart theme ---------------- */
const C = {
  em: '#34d399', cy: '#22d3ee', am: '#fbbf24', ro: '#fb7185', vi: '#a78bfa',
  ink: '#e8eef5', ink2: '#a3b1c2', ink3: '#6b7c8f',
  grid: 'rgba(255,255,255,.055)'
};

function chartDefaults() {
  if (! window.Chart) return;
  Chart.defaults.color = C.ink3;
  Chart.defaults.font.family = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic",-apple-system,sans-serif';
  Chart.defaults.font.size = 10.5;
  Chart.defaults.borderColor = C.grid;
  Chart.defaults.plugins.tooltip.backgroundColor = '#111823';
  Chart.defaults.plugins.tooltip.borderColor = 'rgba(255,255,255,.14)';
  Chart.defaults.plugins.tooltip.borderWidth = 1;
  Chart.defaults.plugins.tooltip.titleColor = C.ink;
  Chart.defaults.plugins.tooltip.bodyColor = C.ink2;
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.plugins.tooltip.titleFont = { size: 11, weight: '700' };
  Chart.defaults.plugins.tooltip.bodyFont = { size: 11 };
  Chart.defaults.plugins.tooltip.displayColors = false;
  Chart.defaults.plugins.legend.labels.boxWidth = 7;
  Chart.defaults.plugins.legend.labels.boxHeight = 7;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.color = C.ink3;
  Chart.defaults.plugins.legend.labels.font = { size: 10 };
  Chart.defaults.plugins.legend.labels.padding = 10;
}

/* 막대 끝 수치 라벨 */
const valueLabelPlugin = {
  id: 'valueLabel',
  afterDatasetsDraw(chart) {
    const ctx = chart.ctx;
    chart.data.datasets.forEach((ds, i) => {
      if (!ds.valueLabels) return;
      const meta = chart.getDatasetMeta(i);
      ctx.save();
      ctx.font = '700 10px ' + Chart.defaults.font.family;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      meta.data.forEach((el, idx) => {
        const txt = ds.valueLabels[idx];
        if (txt === undefined || txt === null) return;
        const p = el.getProps(['x', 'y'], true);
        ctx.fillStyle = ds.labelColor || C.ink2;
        ctx.fillText(txt, p.x + 6, p.y);
      });
      ctx.restore();
    });
  }
};

/* 지정점 텍스트 배지 */
const markerPlugin = {
  id: 'markerText',
  afterDatasetsDraw(chart) {
    const ctx = chart.ctx;
    chart.data.datasets.forEach((ds, i) => {
      if (!ds.markerText) return;
      const meta = chart.getDatasetMeta(i);
      ctx.save();
      ctx.font = '700 10px ' + Chart.defaults.font.family;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      meta.data.forEach((el, idx) => {
        const txt = ds.markerText[idx];
        if (!txt) return;
        const p = el.getProps(['x', 'y'], true);
        const w = ctx.measureText(txt).width + 12;
        const bx = p.x - w / 2 + (ds.markerDx || 0);
        const by = p.y + (ds.markerDy === undefined ? -28 : ds.markerDy);
        const bh = 17;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx, by, w, bh, 5); else ctx.rect(bx, by, w, bh);
        ctx.fillStyle = 'rgba(9,12,16,.88)';
        ctx.fill();
        ctx.strokeStyle = ds.markerColor || 'rgba(255,255,255,.22)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = ds.markerColor || C.ink;
        ctx.fillText(txt, bx + w / 2, by + bh / 2 + .5);
      });
      ctx.restore();
    });
  }
};

/* 카테고리 축 위 임의 좌표 마커 (막대 차트용) */
const pointMarkerPlugin = {
  id: 'pointMarkers',
  afterDatasetsDraw(chart) {
    const xs = chart.scales.x, ys = chart.scales.y;
    if (!xs || !ys) return;
    const ctx = chart.ctx;
    chart.data.datasets.forEach(ds => {
      if (!ds.markers) return;
      ds.markers.forEach(m => {
        const px = xs.getPixelForValue(m.value);
        const py = ys.getPixelForValue(m.row);
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fillStyle = m.color; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#0d1218'; ctx.stroke();
        if (m.label) {
          ctx.font = '700 10px ' + Chart.defaults.font.family;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const w = ctx.measureText(m.label).width + 12;
          const bx = px - w / 2, by = py - 28;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(bx, by, w, 17, 5); else ctx.rect(bx, by, w, 17);
          ctx.fillStyle = 'rgba(9,12,16,.9)'; ctx.fill();
          ctx.strokeStyle = m.color; ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = m.color;
          ctx.fillText(m.label, px, by + 9);
        }
        ctx.restore();
      });
    });
  }
};

function destroy(key) { if (charts[key]) { charts[key].destroy(); charts[key] = null; } }

/* 스택 막대 안쪽 수치 라벨 */
const stackLabelPlugin = {
  id: 'stackLabel',
  afterDatasetsDraw(chart) {
    const horiz = chart.options.indexAxis === 'y';
    const ctx = chart.ctx;
    chart.data.datasets.forEach((ds, i) => {
      if (!ds.inlineLabels) return;
      const meta = chart.getDatasetMeta(i);
      ctx.save();
      ctx.font = '700 10px ' + Chart.defaults.font.family;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      meta.data.forEach((el, idx) => {
        const txt = ds.inlineLabels[idx];
        if (!txt) return;
        const p = el.getProps(['x', 'y', 'base'], true);
        const span = horiz ? Math.abs(p.x - p.base) : Math.abs(p.y - p.base);
        if (span < ctx.measureText(txt).width + 10) return;
        ctx.fillStyle = Array.isArray(ds.inlineColor) ? (ds.inlineColor[idx] || '#06121a') : (ds.inlineColor || '#06121a');
        if (horiz) ctx.fillText(txt, (p.x + p.base) / 2, p.y);
        else ctx.fillText(txt, p.x, (p.y + p.base) / 2);
      });
      ctx.restore();
    });
  }
};

/* 선택된 가로 막대 행 하이라이트 밴드 */
const rowBandPlugin = {
  id: 'rowBand',
  beforeDatasetsDraw(chart) {
    const ds0 = chart.data.datasets[0];
    if (!ds0 || ds0.bandIndex === undefined || ds0.bandIndex < 0) return;
    const ys = chart.scales.y, area = chart.chartArea;
    if (!ys || !area) return;
    const n = chart.data.labels.length;
    const h = (Math.abs(ys.height) / n) * 0.82;
    const y = ys.getPixelForValue(ds0.bandIndex);
    const ctx = chart.ctx;
    ctx.save();
    if (ds0.bandStyle === 'edge') {
      // 선택 행 표시: 왼쪽 가장자리 액센트만 (데이터 막대와 헷갈리지 않게)
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(area.left - 7, y - h / 2, 3, h, 2); else ctx.rect(area.left - 7, y - h / 2, 3, h);
      ctx.fillStyle = 'rgba(52,211,153,.9)';
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.055)';
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(area.left, y - h / 2, area.right - area.left, h, 6); ctx.fill(); }
      else ctx.fillRect(area.left, y - h / 2, area.right - area.left, h);
    }
    ctx.restore();
  }
};

/* 15억 초과 한도 절벽 구분선 */
const cliffDividerPlugin = {
  id: 'cliffDivider',
  afterDatasetsDraw(chart) {
    const ds0 = chart.data.datasets[0];
    if (!ds0 || !ds0.cliffBetween) return;
    const ys = chart.scales.y, area = chart.chartArea;
    if (!ys || !area) return;
    const [a, b] = ds0.cliffBetween;
    const y = (ys.getPixelForValue(a) + ys.getPixelForValue(b)) / 2;
    const ctx = chart.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(251,113,133,.7)';
    ctx.moveTo(area.left, y);
    ctx.lineTo(area.right, y);
    ctx.stroke();
    ctx.restore();
  }
};

/* 세로 기준선 (가로 막대 차트용) */
const vLinePlugin = {
  id: 'vLines',
  beforeDatasetsDraw(chart) {
    const ds0 = chart.data.datasets[0];
    if (!ds0 || !ds0.vLines) return;
    const xs = chart.scales.x, area = chart.chartArea;
    if (!xs || !area) return;
    const ctx = chart.ctx;
    ds0.vLines.forEach(v => {
      const x = xs.getPixelForValue(v.value);
      if (x < area.left - .5 || x > area.right + .5) return;
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = v.color || 'rgba(251,113,133,.65)';
      ctx.moveTo(x, area.top);
      ctx.lineTo(x, area.bottom);
      ctx.stroke();
      if (v.label) {
        ctx.setLineDash([]);
        ctx.font = '700 9.5px ' + Chart.defaults.font.family;
        ctx.fillStyle = v.color || C.ro;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(v.label, x, area.top - 3);
      }
      ctx.restore();
    });
  }
};

/* 세로 스택 막대 상단 합계 라벨 */
const topTotalPlugin = {
  id: 'topTotal',
  afterDatasetsDraw(chart) {
    const dsLast = chart.data.datasets[chart.data.datasets.length - 1];
    if (!dsLast || !dsLast.topLabels) return;
    const meta = chart.getDatasetMeta(chart.data.datasets.length - 1);
    const ctx = chart.ctx;
    ctx.save();
    ctx.font = '700 10.5px ' + Chart.defaults.font.family;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = C.ink;
    dsLast.topLabels.forEach((t, i) => {
      const el = meta.data[i];
      if (!el || !t) return;
      const p = el.getProps(['x', 'y'], true);
      ctx.fillText(t, p.x, p.y - 5);
    });
    ctx.restore();
  }
};

/* ---------------- derive ---------------- */
function derive() {
  const sales = DATA.sales.slice().sort((a, b) => a.date.localeCompare(b.date));
  const s84 = sales.filter(s => s.area === 84);
  const latest = s84[s84.length - 1];
  const first = s84[0];
  const cutoff = monthAgo(DATA.meta.updated, 12);

  const y84 = s84.filter(s => s.date > cutoff);
  const y76 = sales.filter(s => s.area === 76 && s.date > cutoff);
  const med84y = median(y84.map(s => s.price));
  const hi = y84.reduce((a, b) => (a.price >= b.price ? a : b), y84[0]);
  const lo = y84.reduce((a, b) => (a.price <= b.price ? a : b), y84[0]);
  const peak = s84.reduce((a, b) => (a.price >= b.price ? a : b), s84[0]);

  const j84 = DATA.rents.filter(r => r.area === 84 && r.kind === '전세' && !r.renewed && r.date > cutoff);
  const jeonse = median(j84.map(r => r.deposit));
  const ratio = (jeonse / latest.price) * 100;
  const gap = latest.price - jeonse;

  const mk = DATA.market;
  const clearRatio = mk.months_to_clear / mk.bundang_avg_months_to_clear;

  const self = DATA.peers.find(p => p.name.includes('이 단지')) || DATA.peers[0];
  const apt = DATA.peers.find(p => p.name.includes('퍼스트힐')) || DATA.peers[1];

  // 층별 84㎡ 통계
  const floors = [1, 2, 3, 4].map(f => {
    const rows = s84.filter(s => s.floor === f);
    return { floor: f, n: rows.length, max: rows.length ? Math.max(...rows.map(r => r.price)) : null, med: median(rows.map(r => r.price)) };
  });

  // 분기별 매매·전세 중위 (전세는 전체 이력, 갱신 제외)
  const jAll84 = DATA.rents.filter(r => r.area === 84 && r.kind === '전세' && !r.renewed);
  const sQ = {}, jQ = {};
  s84.forEach(s => (sQ[qKey(s.date)] = sQ[qKey(s.date)] || []).push(s.price));
  jAll84.forEach(r => (jQ[qKey(r.date)] = jQ[qKey(r.date)] || []).push(r.deposit));
  const quarters = Array.from(new Set([...Object.keys(sQ), ...Object.keys(jQ)])).sort();

  const expireMatch = /(\d+)건/.exec(mk.leases_expiring_peak || '');

  M = {
    sales, s84, latest, first, cutoff, y84, y76, med84y, hi, lo, peak,
    j84, jeonse, ratio, gap, mk, clearRatio, self, apt, floors, sQ, jQ, quarters,
    expireCount: expireMatch ? Number(expireMatch[1]) : null
  };
}

/* ---------------- KPI ---------------- */
function kpiHTML() {
  const { latest, first, y84, hi, lo, jeonse, ratio, gap, mk, peak } = M;
  const pos1 = clamp(((latest.price - lo.price) / (hi.price - lo.price)) * 100, 4, 100);
  const posList = clamp(((latest.price - mk.listing_84_min) / (mk.listing_84_max - mk.listing_84_min)) * 100, 3, 100);
  const clearPos = clamp((mk.bundang_avg_months_to_clear / mk.months_to_clear) * 100, 4, 100);
  const gapPct = clamp(gap / latest.price * 100, 0, 100);

  const cards = [
    {
      hero: true,
      label: '84㎡ 실거래',
      value: eokShort(latest.price),
      badge: pct(latest.price, first.price),
      tone: 'em',
      note: `${latest.date.slice(5)} · ${latest.floor}층 · ${y84.length}건/1년`,
      mini: `<div class="mini"><i style="width:${pos1}%"></i><b class="mark" style="left:${pos1}%"></b></div>`
    },
    {
      label: '전세 중위 84㎡',
      value: eokShort(jeonse),
      badge: `전세가율 ${ratio.toFixed(0)}%`,
      tone: 'cy',
      note: `신규 ${M.j84.length}건/1년 · 갱신 제외`,
      mini: `<div class="mini"><i class="cy" style="width:${ratio.toFixed(0)}%"></i></div>`
    },
    {
      label: '갭 (매매−전세)',
      value: eokShort(gap),
      badge: `${gapPct.toFixed(0)}%`,
      tone: 'ro',
      note: `${eokShort(jeonse)} + ${eokShort(gap)}`,
      mini: `<div class="mini split"><i class="cy" style="width:${(100 - gapPct).toFixed(0)}%"></i><i class="ro" style="width:${gapPct.toFixed(0)}%"></i></div>`
    },
    {
      small: true,
      label: '84㎡ 매물 호가',
      value: `${eokShort(mk.listing_84_min)}~${eokShort(mk.listing_84_max)}`,
      badge: `${mk.listing_84_count}건`,
      tone: 'am',
      note: `중간 ${eokShort(mk.listing_84_median)} · ${mk.as_of.slice(5)}`,
      mini: `<div class="mini"><i class="am" style="width:${posList}%"></i><b class="mark" style="left:${posList}%"></b></div>`
    },
    {
      label: '매물 소화',
      value: `${mk.months_to_clear}개월`,
      badge: `분당 ${M.clearRatio.toFixed(1)}배`,
      tone: 'ro',
      note: `분당 평균 ${mk.bundang_avg_months_to_clear}개월`,
      mini: `<div class="mini"><i class="ro" style="width:100%"></i><b class="mark" style="left:${clearPos}%"></b></div>`
    }
  ];

  document.getElementById('kpi-grid').innerHTML = cards.map(c => `
    <div class="kpi${c.hero ? ' hero' : ''}">
      <div class="label">${c.label}</div>
      <div class="row">
        <div class="value${c.small ? ' sm' : ''}">${c.value}</div>
        <span class="badge ${c.tone}">${c.badge}</span>
      </div>
      ${c.mini}
      <div class="note" style="margin-top:7px">${c.note}</div>
    </div>`).join('');
}

/* ---------------- ① 매매 추이 ---------------- */
function buildSales() {
  const area = state.saleArea;
  const pick = s => area === 'all' || s.area === Number(area);
  const all = M.sales.filter(pick);

  const pts84 = all.filter(s => s.area === 84).map(s => ({ x: decYear(s.date), y: s.price, meta: s }));
  const pts76 = all.filter(s => s.area === 76).map(s => ({ x: decYear(s.date), y: s.price, meta: s }));

  // 분기 중위
  const groups = {};
  all.forEach(s => (groups[qKey(s.date)] = groups[qKey(s.date)] || []).push(s));
  const line = Object.keys(groups).sort().map(k => {
    const rows = groups[k].slice().sort((a, b) => a.date.localeCompare(b.date));
    const mid = rows[Math.floor(rows.length / 2)];
    return { x: decYear(mid.date), y: median(rows.map(r => r.price)), n: rows.length, q: k };
  });

  const peak = all.reduce((a, b) => (a.price >= b.price ? a : b), all[0]);
  const latest = all.slice().sort((a, b) => a.date.localeCompare(b.date)).pop();

  const datasets = [];
  if (area !== '76') datasets.push({
    type: 'scatter', label: '84㎡ 거래', data: pts84,
    backgroundColor: 'rgba(52,211,153,.85)', borderColor: 'rgba(7,9,12,.9)', borderWidth: 1,
    pointRadius: 4, pointHoverRadius: 6
  });
  if (area !== '84') datasets.push({
    type: 'scatter', label: '76㎡ 거래', data: pts76,
    backgroundColor: 'rgba(34,211,238,.85)', borderColor: 'rgba(7,9,12,.9)', borderWidth: 1,
    pointRadius: 4, pointHoverRadius: 6
  });
  datasets.push({
    type: 'line', label: '분기 중위', data: line,
    borderColor: C.ink, backgroundColor: 'transparent', borderWidth: 1.6,
    tension: .3, pointRadius: 0, pointHoverRadius: 4, pointBackgroundColor: C.ink
  });
  datasets.push({
    type: 'scatter', label: `최근 ${eokShort(latest.price)}`,
    data: [{ x: decYear(latest.date), y: latest.price, meta: latest }],
    pointRadius: 5.5, pointHoverRadius: 7, pointStyle: 'circle',
    backgroundColor: C.em, borderColor: '#ffffff', borderWidth: 2,
    markerText: [`최근 ${eokShort(latest.price)}`], markerColor: C.em, markerDy: 12, markerDx: -36
  });
  if (peak.date !== latest.date) datasets.push({
    type: 'scatter', label: `최고 ${eokShort(peak.price)}`,
    data: [{ x: decYear(peak.date), y: peak.price, meta: peak }],
    pointRadius: 5.5, pointHoverRadius: 7, pointStyle: 'circle',
    backgroundColor: 'rgba(251,191,36,.25)', borderColor: C.am, borderWidth: 2,
    markerText: [`최고 ${eokShort(peak.price)}`], markerColor: C.am, markerDx: 12
  });

  const yMin = Math.floor((Math.min(...all.map(s => s.price)) - 8000) / 10000) * 10000;
  const yMax = Math.ceil((Math.max(...all.map(s => s.price)) + 5000) / 10000) * 10000;

  destroy('sales');
  charts.sales = new Chart(document.getElementById('chart-sales'), {
    data: { datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { top: 26, right: 6 } },
      interaction: { mode: 'nearest', intersect: true },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            boxWidth: 7, boxHeight: 7, padding: 9,
            filter: item => !/^(최근|최고) /.test(item.text)
          }
        },
        tooltip: {
          callbacks: {
            title: items => {
              const it = items[0];
              if (it.dataset.type === 'scatter' && it.raw.meta) {
                const m = it.raw.meta;
                return `${m.date} · ${m.area}㎡ · ${m.floor}층`;
              }
              return it.raw.q ? `${it.raw.q} 분기` : decToLabel(it.raw.x);
            },
            label: it => {
              if (it.dataset.type === 'scatter' && it.raw.meta) {
                const m = it.raw.meta;
                return `${eok(m.price)} · 평당 ${perPyeong(m.price, m.m2).toLocaleString()}만${m.type === '직거래' ? ' · 직거래' : ''}`;
              }
              return `중위 ${eok(it.raw.y)} (${it.raw.n}건)`;
            }
          }
        }
      },
      scales: {
        x: {
          type: 'linear', min: 2023.7, max: 2027.0,
          afterBuildTicks: fixedTicks(0.5, 2023.5),
          grid: { color: C.grid, drawTicks: false },
          border: { display: false },
          ticks: {
            color: C.ink3, font: { size: 9.5 }, padding: 4,
            callback: v => { const y = Math.floor(v + 1e-9); const mo = Math.round((v - y) * 12) + 1; return `${String(y).slice(2)}.${String(clamp(mo, 1, 12)).padStart(2, '0')}`; }
          }
        },
        y: {
          min: yMin, max: yMax,
          afterBuildTicks: fixedTicks(10000),
          grid: { color: C.grid, drawTicks: false },
          border: { display: false },
          ticks: { color: C.ink3, font: { size: 9.5 }, padding: 6, callback: v => (v / 10000).toFixed(0) + '억' }
        }
      }
    },
    plugins: [markerPlugin]
  });

  document.getElementById('sales-foot').textContent =
    `${area === 'all' ? '전체' : area + '㎡'} ${all.length}건 · 점=실거래, 선=분기 중위`;
}

/* ---------------- ② 매매·전세·갭 ---------------- */
function buildGap() {
  const quarters = M.quarters;
  const labels = quarters.map(k => k.slice(2).replace('Q', 'Q'));
  const saleMed = quarters.map(k => (M.sQ[k] ? median(M.sQ[k]) : null));
  const jeonseMed = quarters.map(k => (M.jQ[k] ? median(M.jQ[k]) : null));
  const gaps = quarters.map((k, i) => (saleMed[i] && jeonseMed[i] ? Math.round(saleMed[i] - jeonseMed[i]) : null));

  const vals = [...saleMed, ...jeonseMed].filter(v => v);
  const yMin = Math.floor((Math.min(...vals) - 8000) / 10000) * 10000;
  const yMax = Math.ceil((Math.max(...vals) + 6000) / 10000) * 10000;

  const YW = 42;   // y축 고정 폭 → 두 차트의 x축 정렬

  destroy('gap'); destroy('gapbar');

  charts.gap = new Chart(document.getElementById('chart-gap'), {
    data: {
      labels,
      datasets: [
        {
          type: 'line', label: '매매 중위', data: saleMed,
          borderColor: C.em, backgroundColor: C.em, borderWidth: 2,
          tension: .3, pointRadius: 2.5, pointHoverRadius: 5, spanGaps: true
        },
        {
          type: 'line', label: '전세 중위', data: jeonseMed,
          borderColor: C.cy, backgroundColor: 'rgba(34,211,238,.12)', borderWidth: 1.8,
          borderDash: [4, 3], tension: .3, pointRadius: 2.5, pointHoverRadius: 5,
          spanGaps: true, fill: false
        }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { top: 4, right: 6, left: 0 } },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => `${items[0].label} 분기`,
            label: it => `${it.dataset.label} ${it.raw === null ? '—' : eok(it.raw)}`,
            afterBody: items => {
              const i = items[0].dataIndex;
              return gaps[i] ? `갭 ${eok(gaps[i])}` : '';
            }
          }
        }
      },
      scales: {
        x: { display: false, grid: { display: false } },
        y: {
          min: yMin, max: yMax,
          afterFit: s => { s.width = YW; },
          afterBuildTicks: fixedTicks(10000),
          grid: { color: C.grid, drawTicks: false },
          border: { display: false },
          ticks: { color: C.ink3, font: { size: 9.5 }, padding: 4, callback: v => (v / 10000).toFixed(0) + '억' }
        }
      }
    }
  });

  charts.gapbar = new Chart(document.getElementById('chart-gapbar'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: '갭', data: gaps,
        backgroundColor: 'rgba(251,113,133,.42)',
        hoverBackgroundColor: 'rgba(251,113,133,.75)',
        borderColor: 'rgba(251,113,133,.55)', borderWidth: 1,
        borderRadius: 3, barPercentage: .62, categoryPercentage: .9
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { left: YW, right: 6 } },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { title: items => `${items[0].label} 갭`, label: it => (it.raw === null ? '—' : eok(it.raw)) } }
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { color: C.ink3, font: { size: 9 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8, padding: 2 }
        },
        y: { display: false, beginAtZero: true, max: Math.max(...gaps.filter(g => g)) * 1.15 }
      }
    }
  });
}

/* ---------------- ③ 호가 vs 실거래 레인지 ---------------- */
function buildRange() {
  const { latest, hi, lo, mk } = M;
  const labels = ['호가 84㎡', '실거래 84㎡'];
  const lo1 = Math.min(lo.price, hi.price) - 0;
  const minAxis = Math.floor(Math.min(mk.listing_84_min, lo1) / 10000) * 10000;
  const maxAxis = Math.ceil(mk.listing_84_max / 10000) * 10000;

  destroy('range');
  charts.range = new Chart(document.getElementById('chart-range'), {
    data: {
      labels,
      datasets: [
        {
          type: 'bar', label: '범위',
          data: [[mk.listing_84_min, mk.listing_84_max], [lo1, hi.price]],
          backgroundColor: ['rgba(251,191,36,.20)', 'rgba(52,211,153,.20)'],
          borderColor: [C.am, C.em], borderWidth: 1.2,
          borderRadius: 7, barThickness: 24,
          markers: [
            { value: mk.listing_84_median, row: 0, color: C.am, label: `호가 중간 ${eokShort(mk.listing_84_median)}` },
            { value: latest.price, row: 1, color: C.em, label: `최근 ${eokShort(latest.price)}` }
          ]
        }
      ]
    },
    options: {
      indexAxis: 'y',
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { top: 18, right: 10 } },
      interaction: { mode: 'nearest', intersect: true, axis: 'y' },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => items[0].label,
            label: it => `${eok(it.raw[0])} ~ ${eok(it.raw[1])}`
          }
        }
      },
      scales: {
        x: {
          min: minAxis, max: maxAxis,
          afterBuildTicks: fixedTicks(20000),
          grid: { color: C.grid, drawTicks: false },
          border: { display: false },
          ticks: { color: C.ink3, font: { size: 9.5 }, padding: 4, callback: v => eokShort(v) }
        },
        y: {
          grid: { display: false },
          border: { display: false },
          ticks: { color: C.ink2, font: { size: 10.5 }, padding: 2 }
        }
      }
    },
    plugins: [pointMarkerPlugin, markerPlugin]
  });

  const diff = mk.listing_84_median - latest.price;
  document.getElementById('gap-badge').textContent = `호가 +${eokShort(diff)}`;
  document.getElementById('range-foot').textContent = `호가 ${mk.listing_84_count}건 · 실거래 ${M.y84.length}건/1년`;
}

/* ---------------- ④ 인근 84㎡ ---------------- */
function shortName(n) {
  if (n.includes('이 단지')) return '이 단지';
  return n.replace('판교', '').replace('단지', '');
}

function buildPeers() {
  const rows = DATA.peers.slice().sort((a, b) => a.price - b.price);
  const isSelf = p => p.name.includes('이 단지');
  const xMin = Math.floor((Math.min(...rows.map(r => r.price)) - 4000) / 5000) * 5000;

  destroy('peers');
  charts.peers = new Chart(document.getElementById('chart-peers'), {
    type: 'bar',
    data: {
      labels: rows.map(r => shortName(r.name)),
      datasets: [{
        data: rows.map(r => r.price),
        backgroundColor: rows.map(r => (isSelf(r) ? 'rgba(52,211,153,.90)' : 'rgba(120,148,175,.30)')),
        hoverBackgroundColor: rows.map(r => (isSelf(r) ? 'rgba(52,211,153,1)' : 'rgba(120,148,175,.55)')),
        borderColor: rows.map(r => (isSelf(r) ? C.em : 'rgba(255,255,255,.10)')),
        borderWidth: 1, borderRadius: 5, barThickness: 18,
        valueLabels: rows.map(r => eokShort(r.price)),
        labelColor: C.ink2
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { top: 2, right: 44 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => rows[items[0].dataIndex].name,
            label: it => {
              const r = rows[it.dataIndex];
              return [`${eok(r.price)} · ${r.area}㎡`, `평당 ${r.per_pyeong.toLocaleString()}만 · ${r.household}세대`];
            }
          }
        }
      },
      scales: {
        x: {
          min: xMin, max: 160000,
          afterBuildTicks: fixedTicks(10000),
          grid: { color: C.grid, drawTicks: false },
          border: { display: false },
          ticks: { color: C.ink3, font: { size: 9 }, padding: 3, callback: v => eokShort(v), maxTicksLimit: 5 }
        },
        y: {
          grid: { display: false }, border: { display: false },
          ticks: { color: C.ink2, font: { size: 10 }, padding: 2 }
        }
      }
    },
    plugins: [valueLabelPlugin]
  });

  const self = M.self, apt = M.apt;
  document.getElementById('peer-badge').textContent = apt ? `A2 ${pct(self.price, apt.price)}` : '84㎡';
  document.getElementById('peer-badge').className = 'badge vi';
}

/* ---------------- ⑤-a 소화기간 ---------------- */
function buildClear() {
  const { mk, clearRatio } = M;
  destroy('clear');
  charts.clear = new Chart(document.getElementById('chart-clear'), {
    type: 'bar',
    data: {
      labels: ['분당 평균', '이 단지'],
      datasets: [{
        data: [mk.bundang_avg_months_to_clear, mk.months_to_clear],
        backgroundColor: ['rgba(120,148,175,.28)', 'rgba(251,113,133,.55)'],
        hoverBackgroundColor: ['rgba(120,148,175,.5)', 'rgba(251,113,133,.85)'],
        borderColor: ['rgba(255,255,255,.10)', 'rgba(251,113,133,.9)'], borderWidth: 1,
        borderRadius: 5, barThickness: 20,
        valueLabels: [`${mk.bundang_avg_months_to_clear}개월`, `${mk.months_to_clear}개월`],
        labelColor: C.ink2
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { right: 40 } },
      interaction: { mode: 'nearest', intersect: true },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: it => `${it.label} ${it.formattedValue}개월` } }
      },
      scales: {
        x: { display: false, beginAtZero: true, max: mk.months_to_clear * 1.25 },
        y: { grid: { display: false }, border: { display: false }, ticks: { color: C.ink2, font: { size: 10.5 } } }
      }
    },
    plugins: [valueLabelPlugin]
  });
  document.getElementById('clear-badge').textContent = `분당 ${clearRatio.toFixed(1)}배`;
  document.getElementById('clear-foot').textContent = `매물 ${mk.listing_count_total}건 · 최근 6개월 거래 속도 기준`;
}

/* ---------------- ⑤-b 층별 분포 ---------------- */
function buildFloor() {
  const rows = M.floors.filter(f => f.n > 0);
  const labels = rows.map(f => `${f.floor}층`);
  const colors = rows.map(f => (f.floor === 1 ? 'rgba(251,191,36,.85)' : 'rgba(52,211,153,.55)'));
  const borders = rows.map(f => (f.floor === 1 ? C.am : 'rgba(52,211,153,.9)'));

  destroy('floor');
  charts.floor = new Chart(document.getElementById('chart-floor'), {
    data: {
      labels,
      datasets: [{
        type: 'bar', label: '최고가', data: rows.map(f => f.max),
        backgroundColor: colors, borderColor: borders, borderWidth: 1,
        borderRadius: 5, barPercentage: .62, order: 2
      }, {
        type: 'line', label: '중위', data: rows.map(f => f.med),
        borderColor: 'rgba(232,238,245,.55)', borderWidth: 1.2, borderDash: [3, 3],
        pointRadius: 2.5, pointBackgroundColor: 'rgba(232,238,245,.8)', tension: .2, order: 1
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { top: 6 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: it => `${it.dataset.label} ${eok(it.raw)}`
          }
        }
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: C.ink2, font: { size: 10 } } },
        y: {
          min: 0, max: 160000,
          afterBuildTicks: fixedTicks(40000),
          grid: { color: C.grid, drawTicks: false }, border: { display: false },
          ticks: { color: C.ink3, font: { size: 9 }, padding: 3, callback: v => (v / 10000).toFixed(0) + '억' }
        }
      }
    }
  });

  const f1 = rows.find(f => f.floor === 1);
  if (f1 && f1.max) document.getElementById('floor-badge').textContent = `1층 ${eokShort(f1.max)}`;
}

/* ---------------- 정책·규제 스트립 ---------------- */
function buildPolicy() {
  const P = POLICY;
  const items = [
    { tone: 'ro', icon: 'flame', v: '투기과열 · 조정대상', s: `${P.region || '성남시 분당구'}` },
    { tone: 'cy', icon: 'home', v: `무주택 LTV ${P.ltv_general}%`, s: `2주택 이상 ${P.ltv_multi}%` },
    { tone: 'em', icon: 'key', v: `생애최초 ${P.ltv_first}% · 6억캡`, s: `${P.first_movein_months}개월 내 전입` },
    { tone: 'am', icon: 'bank', v: `15억↑ 한도 ${eokShort(P.cap_gt15_le25, 0)}`, s: `25억↑ ${eokShort(P.cap_gt25, 0)}` },
    { tone: 'vi', icon: 'gauge', v: `스트레스 DSR +${Number(P.stress_dsr).toFixed(1)}%p`, s: `DSR ${P.dsr_limit}% · 은행권` }
  ];
  const ar = P.appraisal_range || [85, 95];
  const chips = [
    `<b>토지거래허가</b> ~${P.land_permit || '2026-12-31'} · 별표 확인`,
    `<b>연립 감정가</b> ${ar[0]}~${ar[1]}%`,
    `<b>방공제</b> −${Number(P.defense_deduction).toLocaleString()}만`,
    `<b>취득세</b> ${P.acq_tax_rate}%`,
    `<b>5대은행 평균</b> ${Number(RATES.avg_new).toFixed(2)}%`
  ];
  document.getElementById('policy').innerHTML =
    `<div class="policy-grid">` + items.map(i => `
      <div class="pol ${i.tone}">
        <div class="ic">${ICON[i.icon]}</div>
        <div class="tx"><div class="v">${i.v}</div><div class="s">${i.s}</div></div>
      </div>`).join('') + `</div>` +
    `<div class="pol-chips">` + chips.map(c => `<span class="pchip">${c}</span>`).join('') + `</div>`;
  const basis = document.getElementById('sim-basis');
  if (basis) basis.textContent = `${P.as_of || '2026-12'} 기준`;
}

/* ---------------- 대출·자금·이자 시뮬레이터 ---------------- */
function loanCapFor(price) {
  if (price <= POLICY.threshold_hi) return POLICY.cap_le15;
  if (price <= POLICY.threshold_top) return POLICY.cap_gt15_le25;
  return POLICY.cap_gt25;
}

function simCalc(price, borrower, useAppraisal, ratePct) {
  const ltv = borrower === 'first' ? POLICY.ltv_first : POLICY.ltv_general;
  const collateral = Math.max(0, price * (useAppraisal ? POLICY.appraisal_pct / 100 : 1) - POLICY.defense_deduction);
  const ltvAmount = collateral * ltv / 100;
  const cap = loanCapFor(price);
  const loan = Math.max(0, Math.min(ltvAmount, cap));
  let tax = price * POLICY.acq_tax_rate / 100;
  if (borrower === 'first' && price <= POLICY.first_tax_max_price) tax -= POLICY.first_tax_deduction;
  tax = Math.round(Math.max(0, tax));
  const cash = Math.max(0, price - loan);
  const cashTotal = cash + tax;
  const n = 360;
  const r = ratePct / 100 / 12;
  const payment = loan > 0 && r > 0 ? loan * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1) : (loan > 0 ? loan / n : 0);
  const interest = loan * ratePct / 100 / 12;
  const principal = Math.max(0, payment - interest);
  return { ltv, collateral, ltvAmount, cap, capped: ltvAmount > cap + 1e-6, loan, tax, cash, cashTotal, payment, interest, principal, ratePct };
}

function simPresets() {
  const list = [
    { price: M.mk.listing_84_min, tag: '최저호가' },
    { price: M.latest.price, tag: '최근실거래' },
    { price: M.mk.listing_84_median, tag: '중간호가' },
    { price: 155000, tag: '15억초과' }
  ];
  const seen = new Set();
  return list.filter(p => { if (seen.has(p.price)) return false; seen.add(p.price); return true; });
}
function ratePresets() {
  const arr = (RATES.presets || []).slice();
  return arr.length ? arr : [4.5, RATES.avg_new, 5.5, 6.0];
}
function isAvgRate(r) { return Math.abs(r - RATES.avg_new) < 0.005; }
function rateLabel(r) { return Number(r).toFixed(1) + '%'; }
function simPriceSub(price) {
  const hit = simPresets().find(p => p.price === price);
  return hit ? hit.tag : '직접 설정';
}

function buildSimControls() {
  document.getElementById('sim-presets').innerHTML = simPresets().map(p =>
    `<button type="button" data-price="${p.price}"><b>${eok1(p.price)}</b><i>${p.tag}</i></button>`).join('');
  document.getElementById('sim-rates').innerHTML = ratePresets().map(r =>
    `<button type="button" data-rate="${r}">${rateLabel(r)}${isAvgRate(r) ? ' <i>5대은행 평균</i>' : ''}</button>`).join('');
  document.getElementById('sim-price').value = sim.price;
}

function initSim() {
  sim.price = clamp(Math.round(M.latest.price / 1000) * 1000, 120000, 180000);
  sim.borrower = 'first';
  sim.appraisal = true;
  sim.rate = RATES.avg_new || 5.12;
  buildSimControls();
  updateSim(false);
}

function renderSimKpis(c) {
  const capBadge = c.capped ? `한도 ${eokShort(c.cap, 0)} 캡` : `LTV ${c.ltv}%`;
  const note1 = c.capped
    ? `LTV ${eokShort(c.ltvAmount)} → 한도 적용`
    : `담보 ${eokShort(c.collateral)} × ${c.ltv}%`;
  const cards = [
    { tone: 'cy', label: '최대 대출 가능액', value: eok(c.loan), badge: capBadge, badgeTone: 'cy', note: note1 },
    { tone: 'am', label: '필요 현금 (취득세 포함)', value: eok(c.cashTotal), badge: `${Math.round(c.cashTotal / sim.price * 100)}%`, badgeTone: 'am', note: `자기자금 ${eokShort(c.cash)} · 세금 ${eokShort(c.tax)}` },
    { tone: 'em', label: '월 상환액 (원리금균등)', value: manWon(c.payment), badge: '30년', badgeTone: 'em', note: `연 ${sim.rate.toFixed(2)}% · 첫달 원금 ${manWon(c.principal)}` },
    { tone: 'ro', label: '초기 월 이자', value: manWon(c.interest), badge: `${c.payment > 0 ? Math.round(c.interest / c.payment * 100) : 0}%`, badgeTone: 'ro', note: `첫 달 이자 비중 · 대출 ${eokShort(c.loan)}` }
  ];
  document.getElementById('sim-kpis').innerHTML = cards.map(k => `
    <div class="skpi ${k.tone}">
      <div class="label">${k.label}</div>
      <div class="row"><div class="value">${k.value}</div><span class="badge ${k.badgeTone}">${k.badge}</span></div>
      <div class="note">${k.note}</div>
    </div>`).join('');
}

function buildSimFund(c) {
  const prices = simPresets().map(p => p.price);
  const rows = prices.map(p => simCalc(p, sim.borrower, sim.appraisal, sim.rate));
  const labels = prices.map(p => eok1(p));
  const loans = rows.map(r => Math.round(r.loan));
  const cashes = rows.map(r => Math.round(r.cash));
  const taxes = rows.map(r => Math.round(r.tax));
  const totals = rows.map((r, i) => loans[i] + cashes[i] + taxes[i]);
  const xMax = Math.max(20000, Math.ceil((Math.max(...totals) * 1.05) / 20000) * 20000);
  const selIdx = prices.findIndex(p => p === sim.price);
  let cliff = null;
  for (let i = 0; i < prices.length - 1; i++) {
    if (prices[i] <= POLICY.threshold_hi && prices[i + 1] > POLICY.threshold_hi) cliff = [i, i + 1];
  }
  const dsLoan = {
    label: '대출', data: loans,
    backgroundColor: 'rgba(34,211,238,.82)', hoverBackgroundColor: 'rgba(34,211,238,1)',
    borderColor: C.cy, borderWidth: 1, borderRadius: 4,
    inlineLabels: loans.map(v => eokShort(v)), inlineColor: '#04202a',
    bandIndex: selIdx, cliffBetween: cliff
  };
  const dsCash = {
    label: '자기자금', data: cashes,
    backgroundColor: 'rgba(251,191,36,.78)', hoverBackgroundColor: 'rgba(251,191,36,1)',
    borderColor: C.am, borderWidth: 1,
    inlineLabels: cashes.map(v => eokShort(v)), inlineColor: '#221604'
  };
  const dsTax = {
    label: '취득세', data: taxes,
    backgroundColor: 'rgba(251,113,133,.72)', hoverBackgroundColor: 'rgba(251,113,133,1)',
    borderColor: C.ro, borderWidth: 1
  };

  destroy('simFund');
  charts.simFund = new Chart(document.getElementById('chart-sim-fund'), {
    type: 'bar',
    data: { labels, datasets: [dsLoan, dsCash, dsTax] },
    options: {
      indexAxis: 'y',
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { top: 4, right: 10 } },
      interaction: { mode: 'index', intersect: false, axis: 'y' },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => `매수가 ${eok(prices[items[0].dataIndex])}`,
            label: it => `${it.dataset.label} ${eok(it.raw)}`,
            afterBody: items => {
              const i = items[0].dataIndex;
              return [`필요 현금 ${eok(cashes[i] + taxes[i])}`, rows[i].capped ? `한도 ${eokShort(rows[i].cap, 0)} 캡` : ''].filter(Boolean);
            }
          }
        }
      },
      scales: {
        x: {
          stacked: true, min: 0, max: xMax,
          afterBuildTicks: fixedTicks(40000),
          grid: { color: C.grid, drawTicks: false },
          border: { display: false },
          ticks: { color: C.ink3, font: { size: 9 }, padding: 3, callback: v => (v === 0 ? '0' : eokShort(v, 0)), maxTicksLimit: 6 }
        },
        y: {
          stacked: true, grid: { display: false }, border: { display: false },
          ticks: { color: C.ink2, font: { size: 10.5 }, padding: 2 }
        }
      }
    },
    plugins: [stackLabelPlugin, rowBandPlugin, cliffDividerPlugin]
  });
}

function buildSimRate(c) {
  const rates = ratePresets();
  const rows = rates.map(r => simCalc(sim.price, sim.borrower, sim.appraisal, r));
  const labels = rates.map(rateLabel);
  const principal = rows.map(r => Math.round(r.principal));
  const interest = rows.map(r => Math.round(r.interest));
  const totals = rows.map((r, i) => principal[i] + interest[i]);
  const maxPay = Math.max(...totals, 1);
  const step = maxPay >= 300 ? 100 : maxPay >= 140 ? 50 : 25;
  const yMax = Math.ceil((maxPay * 1.16) / step) * step;
  const sel = rates.findIndex(r => Math.abs(r - sim.rate) < 1e-6);
  const pick = (on, off) => rates.map((r, i) => (i === sel ? on : off));

  const dsPrincipal = {
    label: '월 원금', data: principal, stack: 'pay',
    backgroundColor: pick('rgba(52,211,153,.9)', 'rgba(52,211,153,.34)'),
    hoverBackgroundColor: 'rgba(52,211,153,1)',
    borderColor: pick(C.em, 'rgba(52,211,153,.35)'), borderWidth: 1, borderRadius: 4, barPercentage: .58
  };
  const dsInterest = {
    label: '초기 이자', data: interest, stack: 'pay',
    backgroundColor: pick('rgba(251,113,133,.88)', 'rgba(251,113,133,.32)'),
    hoverBackgroundColor: 'rgba(251,113,133,1)',
    borderColor: pick(C.ro, 'rgba(251,113,133,.35)'), borderWidth: 1, borderRadius: 4,
    topLabels: totals.map(v => manWon(v))
  };

  destroy('simRate');
  charts.simRate = new Chart(document.getElementById('chart-sim-rate'), {
    type: 'bar',
    data: { labels, datasets: [dsPrincipal, dsInterest] },
    options: {
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { top: 20, right: 6 } },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => `연 ${rates[items[0].dataIndex]}%${isAvgRate(rates[items[0].dataIndex]) ? ' (5대은행 평균)' : ''}`,
            label: it => `${it.dataset.label} ${manWon(it.raw)}`,
            afterBody: items => `월 상환액 ${manWon(totals[items[0].dataIndex])}`
          }
        }
      },
      scales: {
        x: {
          stacked: true, grid: { display: false }, border: { display: false },
          ticks: {
            color: rates.map((r, i) => (i === sel ? C.ink : C.ink3)),
            font: { size: 10.5, weight: '600' }, padding: 2
          }
        },
        y: {
          stacked: true, min: 0, max: yMax,
          afterBuildTicks: fixedTicks(step),
          grid: { color: C.grid, drawTicks: false }, border: { display: false },
          ticks: { color: C.ink3, font: { size: 9 }, padding: 3, callback: v => v + '만' }
        }
      }
    },
    plugins: [topTotalPlugin]
  });
}

function redrawSimCharts() {
  if (!window.Chart) return;
  const c = simCalc(sim.price, sim.borrower, sim.appraisal, sim.rate);
  buildSimFund(c);
  buildSimRate(c);
}

function updateSim(redraw) {
  document.getElementById('sim-price').value = sim.price;
  document.getElementById('sim-price-val').textContent = eok1(sim.price);
  document.getElementById('sim-price-sub').textContent = simPriceSub(sim.price);
  document.querySelectorAll('#sim-presets button').forEach(b =>
    b.setAttribute('aria-pressed', Number(b.dataset.price) === sim.price ? 'true' : 'false'));
  document.querySelectorAll('#sim-borrower button').forEach(b =>
    b.setAttribute('aria-pressed', b.dataset.b === sim.borrower ? 'true' : 'false'));
  document.getElementById('sim-appraisal').setAttribute('aria-pressed', sim.appraisal ? 'true' : 'false');
  document.querySelectorAll('#sim-rates button').forEach(b =>
    b.setAttribute('aria-pressed', Number(b.dataset.rate) === sim.rate ? 'true' : 'false'));

  const c = simCalc(sim.price, sim.borrower, sim.appraisal, sim.rate);
  renderSimKpis(c);
  document.getElementById('sim-fund-foot').textContent =
    `15억 초과 시 한도 ${eokShort(POLICY.cap_le15, 0)} → ${eokShort(POLICY.cap_gt15_le25, 0)} 절벽 · 취득세 ${POLICY.acq_tax_rate}%`;
  document.getElementById('sim-rate-foot').textContent =
    `30년 원리금균등 · 대출 ${eokShort(c.loan)} 기준`;
  if (redraw && window.Chart) redrawSimCharts();
}

/* ---------------- 전세대출 시뮬레이터 ---------------- */
function jeonseCalc(deposit, provider, ratePct) {
  const p = JEONSE.providers[provider] || JEONSE.providers.sgi;
  const ratio = JEONSE.ratio || 80;
  const allowed = deposit <= (p.deposit_max || 0) + 1e-6;
  const byRatio = deposit * ratio / 100;
  const loan = allowed ? Math.min(byRatio, p.cap) : 0;
  const cash = Math.max(0, deposit - loan);
  const interest = loan * ratePct / 100 / 12;        // 만기일시상환: 매달 이자만
  return { deposit, provider, p, ratio, allowed, byRatio, loan, cash, interest, ratePct, capped: allowed && byRatio > p.cap + 1e-6 };
}

/* 매수 기준선: 84㎡ 최근 실거래 · 생애최초 · 감정가 90% · 5대은행 평균금리 */
function buyBaseline() {
  return simCalc(M.latest.price, 'first', true, RATES.avg_new);
}

function jDepositPresets() {
  const seen = new Set();
  return (JEONSE.deposit_presets || []).filter(p => {
    if (!p || seen.has(p.deposit)) return false;
    seen.add(p.deposit);
    return true;
  });
}
function jRatePresets() {
  const arr = (JEONSE.presets || []).slice();
  return arr.length ? arr : [4.3, JEONSE.rate_avg, 5.2];
}
function jIsAvg(r) { return Math.abs(r - JEONSE.rate_avg) < 0.005; }
function jDepositSub(v) {
  const hit = jDepositPresets().find(p => p.deposit === v);
  return hit ? hit.tag : '직접 설정';
}

function buildJeonseControls() {
  document.getElementById('j-presets').innerHTML = jDepositPresets().map(p =>
    `<button type="button" data-deposit="${p.deposit}"><b>${eok2(p.deposit)}</b><i>${p.tag}</i></button>`).join('');
  document.getElementById('j-providers').innerHTML = Object.keys(JEONSE.providers).map(k => {
    const p = JEONSE.providers[k];
    return `<button type="button" data-p="${k}">${p.label} <i>${p.note}</i></button>`;
  }).join('');
  document.getElementById('j-rates').innerHTML = jRatePresets().map(r =>
    `<button type="button" data-rate="${r}">${Number(r).toFixed(1)}%${jIsAvg(r) ? ' <i>시중 평균</i>' : ''}</button>`).join('');
  const sl = document.getElementById('j-deposit');
  sl.min = JEONSE.deposit_min || 60000;
  sl.max = JEONSE.deposit_max || 100000;
  sl.step = JEONSE.deposit_step || 500;
}

function initJeonse() {
  const presets = jDepositPresets();
  const mid = presets.find(p => p.deposit === 80000) || presets[Math.floor(presets.length / 2)];
  jeonse.deposit = mid ? mid.deposit : 80000;
  jeonse.provider = 'sgi';
  jeonse.rate = JEONSE.rate_avg || 4.7;
  buildJeonseControls();
  updateJeonse(false);
}

function renderJeonseKpis(j) {
  const buy = buyBaseline();
  const save = buy.cashTotal - j.cash;
  const p = j.p;
  const saveCard = { tone: 'ro', label: '매수 대비 현금 여유', value: eok(save), badge: '생애최초 대비', badgeTone: 'ro', note: `매수 ${eokShort(buy.cashTotal)} − 전세 ${eokShort(j.cash)}` };
  const cards = j.allowed ? [
    { tone: 'cy', label: '최대 전세대출', value: eok(j.loan), badge: j.capped ? `한도 ${eokShort(p.cap, 0)} 캡` : `보증금 ${j.ratio}%`, badgeTone: 'cy', note: j.capped ? `보증금 ${j.ratio}% = ${eokShort(j.byRatio)}` : `${p.short} · 보증금 ${j.ratio}%` },
    { tone: 'am', label: '필요 현금 (보증금−대출)', value: eok(j.cash), badge: `${Math.round(j.cash / j.deposit * 100)}%`, badgeTone: 'am', note: `${eokShort(j.deposit)} − 대출 ${eokShort(j.loan)}` },
    { tone: 'em', label: '월 이자 (만기일시)', value: manWon(j.interest), badge: `${Number(j.ratePct).toFixed(1)}%`, badgeTone: 'em', note: `원금 없음 · 대출 ${eokShort(j.loan)}` },
    saveCard
  ] : [
    { tone: 'ro', label: '최대 전세대출', value: '취급 불가', badge: `${eokShort(p.deposit_max, 0)} 초과`, badgeTone: 'ro', note: `${p.short} 상한 · SGI로 전환` },
    { tone: 'am', label: '필요 현금 (보증금−대출)', value: eok(j.deposit), badge: '100%', badgeTone: 'am', note: `대출 불가 → 보증금 전액` },
    { tone: 'em', label: '월 이자 (만기일시)', value: '—', badge: '대출 0', badgeTone: 'em', note: '보증 없음 · 이자 없음' },
    saveCard
  ];
  document.getElementById('j-kpis').innerHTML = cards.map(k => `
    <div class="skpi ${k.tone}">
      <div class="label">${k.label}</div>
      <div class="row"><div class="value">${k.value}</div><span class="badge ${k.badgeTone}">${k.badge}</span></div>
      <div class="note">${k.note}</div>
    </div>`).join('');
}

function buildJeonseFund(j) {
  const deposits = jDepositPresets().map(p => p.deposit);
  const rows = deposits.map(d => jeonseCalc(d, jeonse.provider, jeonse.rate));
  const labels = deposits.map(eok2);
  const loans = rows.map(r => Math.round(r.loan));
  const cashes = rows.map(r => Math.round(r.cash));
  const blocked = rows.map(r => !r.allowed);
  const xMax = Math.max(20000, Math.ceil((Math.max(...deposits) * 1.04) / 20000) * 20000);
  const selIdx = deposits.findIndex(d => d === jeonse.deposit);

  const dsLoan = {
    label: '전세대출', data: loans,
    backgroundColor: 'rgba(34,211,238,.82)', hoverBackgroundColor: 'rgba(34,211,238,1)',
    borderColor: C.cy, borderWidth: 1, borderRadius: 4,
    inlineLabels: loans.map((v, i) => (blocked[i] || !v ? '' : eokShort(v))),
    inlineColor: '#04202a',
    bandIndex: selIdx, bandStyle: 'edge'
  };
  const dsCash = {
    label: '필요 현금', data: cashes,
    backgroundColor: cashes.map((v, i) => (blocked[i] ? 'rgba(163,177,194,.34)' : 'rgba(251,191,36,.78)')),
    hoverBackgroundColor: cashes.map((v, i) => (blocked[i] ? 'rgba(163,177,194,.52)' : 'rgba(251,191,36,1)')),
    borderColor: cashes.map((v, i) => (blocked[i] ? 'rgba(163,177,194,.45)' : C.am)),
    borderWidth: 1,
    inlineLabels: cashes.map((v, i) => (blocked[i] ? '취급 불가' : eokShort(v))),
    inlineColor: cashes.map((v, i) => (blocked[i] ? C.ink2 : '#221604'))
  };
  const limit = j.p.deposit_max;
  if (limit && limit < xMax) {
    dsLoan.vLines = [{ value: limit, color: 'rgba(251,113,133,.7)', label: `${eokShort(limit, 0)} 상한` }];
  }

  destroy('jFund');
  charts.jFund = new Chart(document.getElementById('chart-j-fund'), {
    type: 'bar',
    data: { labels, datasets: [dsLoan, dsCash] },
    options: {
      indexAxis: 'y',
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { top: 13, right: 36 } },
      interaction: { mode: 'index', intersect: false, axis: 'y' },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => `보증금 ${eok(deposits[items[0].dataIndex])}`,
            label: it => `${it.dataset.label} ${eok(it.raw)}`,
            afterBody: items => {
              const i = items[0].dataIndex;
              const r = rows[i];
              if (!r.allowed) return ['취급 불가 — 보증기관 한도 초과'];
              return [`이자 ${manWon(r.interest)}/월`, r.capped ? `한도 ${eokShort(r.p.cap, 0)} 캡` : ''].filter(Boolean);
            }
          }
        }
      },
      scales: {
        x: {
          stacked: true, min: 0, max: xMax,
          afterBuildTicks: fixedTicks(20000),
          grid: { color: C.grid, drawTicks: false },
          border: { display: false },
          ticks: { color: C.ink3, font: { size: 9 }, padding: 3, callback: v => (v === 0 ? '0' : eokShort(v, 0)), maxTicksLimit: 6 }
        },
        y: {
          stacked: true, grid: { display: false }, border: { display: false },
          ticks: { color: C.ink2, font: { size: 10.5 }, padding: 2 }
        }
      }
    },
    plugins: [stackLabelPlugin, rowBandPlugin, vLinePlugin]
  });
}

function buildJeonseRate(j) {
  const rates = jRatePresets();
  const buy = buyBaseline();
  const rows = rates.map(r => jeonseCalc(jeonse.deposit, jeonse.provider, r));
  const labels = rates.map(r => Number(r).toFixed(1) + '%');
  const interest = rows.map(r => Math.round(r.interest));
  const principal = rows.map(() => 0);
  labels.push('매수');
  interest.push(Math.round(buy.interest));
  principal.push(Math.round(buy.principal));
  const totals = interest.map((v, i) => v + principal[i]);
  const sel = rates.findIndex(r => Math.abs(r - jeonse.rate) < 1e-6);
  const nRent = rates.length;
  const maxPay = Math.max(...totals, 1);
  const step = maxPay >= 300 ? 100 : maxPay >= 140 ? 50 : 25;
  const yMax = Math.ceil((maxPay * 1.16) / step) * step;

  const intColors = totals.map((v, i) => {
    if (i === nRent) return 'rgba(251,113,133,.9)';
    if (i === sel) return 'rgba(251,113,133,.88)';
    return 'rgba(251,113,133,.28)';
  });
  const dsInt = {
    label: '이자', data: interest, stack: 'pay',
    backgroundColor: intColors,
    hoverBackgroundColor: 'rgba(251,113,133,1)',
    borderColor: intColors, borderWidth: 1, borderRadius: 4, barPercentage: .58,
    topLabels: totals.map((v, i) => ((i === nRent || i === sel) && v > 0 ? manWon(v) : ''))
  };
  const dsPri = {
    label: '원금', data: principal, stack: 'pay',
    backgroundColor: 'rgba(52,211,153,.85)',
    hoverBackgroundColor: 'rgba(52,211,153,1)',
    borderColor: C.em, borderWidth: 1, borderRadius: 4, barPercentage: .58
  };

  destroy('jRate');
  charts.jRate = new Chart(document.getElementById('chart-j-rate'), {
    type: 'bar',
    data: { labels, datasets: [dsPri, dsInt] },
    options: {
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { top: 20, right: 6 } },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        title: j.allowed ? { display: false } : {
          display: true, align: 'center', text: `${j.p.short} 보증금 ${eokShort(j.p.deposit_max, 0)} 초과 — 전세대출 없음`,
          color: '#fda4af', font: { size: 11, weight: '700' }, padding: { top: 0, bottom: 4 }
        },
        tooltip: {
          callbacks: {
            title: items => {
              const i = items[0].dataIndex;
              return i === nRent ? `매수 ${eok1(M.latest.price)} · 생애최초` : `전세 연 ${Number(rates[i]).toFixed(1)}%`;
            },
            label: it => `${it.dataset.label} ${manWon(it.raw)}`,
            afterBody: items => {
              const i = items[0].dataIndex;
              if (i === nRent) return `월 원리금 ${manWon(totals[i])} · 30년 원리금균등`;
              return rows[i].allowed ? `이자만 ${manWon(totals[i])} · 만기일시` : '취급 불가 (보증 한도 초과)';
            }
          }
        }
      },
      scales: {
        x: {
          stacked: true, grid: { display: false }, border: { display: false },
          ticks: {
            color: labels.map((v, i) => (i === nRent || i === sel ? C.ink : C.ink3)),
            font: { size: 10.5, weight: '600' }, padding: 2
          }
        },
        y: {
          stacked: true, min: 0, max: yMax,
          afterBuildTicks: fixedTicks(step),
          grid: { color: C.grid, drawTicks: false }, border: { display: false },
          ticks: { color: C.ink3, font: { size: 9 }, padding: 3, callback: v => v + '만' }
        }
      }
    },
    plugins: [topTotalPlugin]
  });
}

function redrawJeonseCharts() {
  if (!window.Chart) return;
  const j = jeonseCalc(jeonse.deposit, jeonse.provider, jeonse.rate);
  buildJeonseFund(j);
  buildJeonseRate(j);
}

function updateJeonse(redraw) {
  document.getElementById('j-deposit').value = jeonse.deposit;
  document.getElementById('j-deposit-val').textContent = eok2(jeonse.deposit);
  document.getElementById('j-deposit-sub').textContent = jDepositSub(jeonse.deposit);
  document.querySelectorAll('#j-presets button').forEach(b =>
    b.setAttribute('aria-pressed', Number(b.dataset.deposit) === jeonse.deposit ? 'true' : 'false'));
  document.querySelectorAll('#j-providers button').forEach(b =>
    b.setAttribute('aria-pressed', b.dataset.p === jeonse.provider ? 'true' : 'false'));
  document.querySelectorAll('#j-rates button').forEach(b =>
    b.setAttribute('aria-pressed', Number(b.dataset.rate) === jeonse.rate ? 'true' : 'false'));

  const j = jeonseCalc(jeonse.deposit, jeonse.provider, jeonse.rate);
  renderJeonseKpis(j);

  const footFund = document.getElementById('j-fund-foot');
  if (j.p.short === 'SGI') footFund.textContent = `SGI · 보증금 ${j.ratio}% 이내 최대 ${eokShort(j.p.cap, 0)} · 7억 초과 전세는 사실상 SGI만`;
  else if (j.p.short === 'HUG/HF') footFund.textContent = `HUG/HF · 수도권 보증금 ${eokShort(j.p.deposit_max, 0)} 이하만 · 최대 ${eokShort(j.p.cap, 0)}(청년·신혼 4.5억)`;
  else footFund.textContent = `1주택자 · 보증 3사 공통 ${eokShort(j.p.cap, 0)} 캡 · 이자는 DSR에 반영`;

  document.getElementById('j-rate-foot').textContent = j.allowed
    ? `만기일시(매달 이자만) · 시중은행 평균 ${Number(JEONSE.rate_avg).toFixed(1)}%(${JEONSE.rate_range ? JEONSE.rate_range.map(v => Number(v).toFixed(1)).join('~') : '4.0~5.6'}%)`
    : `취급 불가 → SGI 전환 시 월 ${manWon(jeonseCalc(jeonse.deposit, 'sgi', jeonse.rate).interest)}`;

  renderCompare();
  if (redraw && simMode === 'rent' && window.Chart) redrawJeonseCharts();
}

function renderCompare() {
  const el = document.getElementById('sim-cmp');
  if (!el || !M) return;
  const buy = buyBaseline();
  const j = jeonseCalc(jeonse.deposit, jeonse.provider, jeonse.rate);
  const save = buy.cashTotal - j.cash;
  const rentSub = j.allowed
    ? `${eok2(jeonse.deposit)} · ${j.p.short} ${eokShort(j.loan)}`
    : `${eok2(jeonse.deposit)} · ${j.p.short} 불가`;
  el.innerHTML = `
    <div class="cmp-row buy">
      <span class="tag">매수</span>
      <span class="sub">${eok2(M.latest.price)} · 생애최초 · 감정가 90%</span>
      <span class="kv">현금 <b>${eokShort(buy.cashTotal)}</b></span>
      <span class="kv">월 <b>${manWon(buy.payment)}</b><em>원금 ${manWon(buy.principal)}+이자 ${manWon(buy.interest)}</em></span>
      <span class="flag ro">무주택 상실</span>
    </div>
    <div class="cmp-row rent">
      <span class="tag">전세</span>
      <span class="sub">${rentSub}</span>
      <span class="kv">현금 <b>${eokShort(j.cash)}</b></span>
      <span class="kv">월 <b>${j.allowed ? manWon(j.interest) : '—'}</b><em>${j.allowed ? '이자만 · 만기일시' : '취급 불가'}</em></span>
      <span class="kv">현금 여유 <b style="color:#6ee7b7">${save >= 0 ? '+' : '−'}${eokShort(Math.abs(save))}</b></span>
      <span class="flag em">청약자격 유지</span>
    </div>`;
  const foot = document.getElementById('sim-cmp-foot');
  if (foot) foot.textContent = `매수 기준선 = ${eok2(M.latest.price)} · 생애최초 ${POLICY.ltv_first}%·${eokShort(POLICY.cap_le15, 0)}캡 · 감정가 ${POLICY.appraisal_pct}% · 연 ${Number(RATES.avg_new).toFixed(2)}% · 30년 원리금균등`;
}

function setSimMode(mode) {
  simMode = mode;
  document.querySelectorAll('#sim-mode button').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  const buyPanel = document.getElementById('sim-buy');
  const rentPanel = document.getElementById('sim-rent');
  if (buyPanel) buyPanel.hidden = mode !== 'buy';
  if (rentPanel) rentPanel.hidden = mode !== 'rent';
  if (!window.Chart) return;
  if (mode === 'rent') redrawJeonseCharts();
  else redrawSimCharts();
}

/* ---------------- ⑥ 체크포인트 ---------------- */
const ICON = {
  layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="M3 14l9 5 9-5"/></svg>',
  scale: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M5 8h14"/><path d="M7 8 4 15h6L7 8Z"/><path d="M17 8l-3 7h6l-3-7Z"/></svg>',
  train: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="13" rx="3"/><path d="M5 10h14M9 19l-2 2M15 19l2 2"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10 12 4l8 6v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9Z"/><path d="M9 20v-6h6v6"/></svg>',
  bank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10 12 4l9 6"/><path d="M5 10v9h14v-9"/><path d="M9 19v-5h6v5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6"/></svg>',
  flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c1.2 3 5 4.6 5 9a5 5 0 0 1-10 0c0-2 .9-3.5 2-4.5 0 1.4.5 2.5 1.4 3 .6-2.2 0-4.5 1.6-7.5Z"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="3.5"/><path d="M10.8 12.2 19 4M16 7l2.2 2.2M13.5 9.5l1.6 1.6"/></svg>',
  gauge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 17a8 8 0 1 1 15 0"/><path d="M12 14l3.6-4.6"/><circle cx="12" cy="14" r="1.2"/></svg>'
};

function buildMatrix() {
  const { mk, self, apt, peak } = M;
  const far = DATA.complex.far;
  const aptDiff = apt ? ((self.price - apt.price) / apt.price) * 100 : null;

  const items = [
    { tone: 'good', icon: 'layers', h: '저층 테라스', d: `용적률 ${far} · 4층 16동` },
    { tone: 'good', icon: 'scale', h: `대장동 아파트 ${aptDiff === null ? '' : (aptDiff >= 0 ? '+' : '−') + Math.abs(aptDiff).toFixed(1) + '%'}`, d: apt ? `A2 ${eokShort(apt.price)} 대비` : '84㎡ 비교' },
    { tone: 'good', icon: 'train', h: '경기남부광역철도', d: '공청회안 반영 · 역 미정' },
    { tone: 'risk', icon: 'home', h: '연립주택', d: '매수 시 무주택 상실' },
    { tone: 'risk', icon: 'bank', h: `주담대 LTV ${POLICY.ltv_general}%`, d: `생애최초 ${POLICY.ltv_first}% · 2주택 0%` },
    { tone: 'risk hi', icon: 'clock', h: `소화 ${mk.months_to_clear}개월`, d: `분당 평균 ${M.clearRatio.toFixed(1)}배` },
    { tone: 'risk', icon: 'doc', h: `전세 만기 ${M.expireCount || 12}건`, d: '2027.09~11 집중' },
    { tone: 'risk hi', icon: 'doc', h: '토지거래허가', d: '별표 지번 확인 필요' }
  ];

  const card = i => `
    <div class="check ${i.tone === 'good' ? '' : i.tone}">
      <div class="ic">${ICON[i.icon]}</div>
      <div class="tx"><div class="h">${i.h}</div><div class="d">${i.d}</div></div>
    </div>`;

  const good = items.filter(i => i.tone === 'good');
  const risk = items.filter(i => i.tone !== 'good');

  document.getElementById('matrix').innerHTML =
    `<div class="mrow m3">${good.map(card).join('')}</div>` +
    `<div class="mrow m5">${risk.map(card).join('')}</div>`;
}

/* ---------------- 스펙 · 접근성 ---------------- */
function buildSpec() {
  const c = DATA.complex;
  const specs = [
    ['세대', `${c.household}`],
    ['동·층', `${c.buildings}동 · 4층`],
    ['용적률', c.far],
    ['건폐율', c.bcr],
    ['주차', '1.42대/세대'],
    ['관리비', `${(c.mgmt_fee_monthly_avg / 10000).toFixed(1)}만`]
  ];
  document.getElementById('spec-grid').innerHTML = specs.map(([k, v]) =>
    `<div class="spec"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('');

  const maxMin = Math.max(...DATA.transit.map(t => t.minutes));
  document.getElementById('transit-list').innerHTML = DATA.transit.map(t => {
    const name = t.to.replace(/\(.*?\)/, '').trim() + (t.mode.includes('자가용') ? ' · 차' : ' · 버스');
    const w = clamp((t.minutes / (maxMin * 1.15)) * 100, 8, 100);
    return `<div class="tr">
      <span class="t" title="${t.to} · ${t.mode}">${name}</span>
      <span class="bar"><i style="width:${w}%"></i></span>
      <span class="n">${t.minutes}분</span>
    </div>`;
  }).join('');
}

/* ---------------- 테이블 ---------------- */
const PAGE = 10;

function renderTable() {
  const head = document.querySelector('#deal-table thead');
  const body = document.querySelector('#deal-table tbody');
  const more = document.getElementById('deal-more');
  const area = state.tableArea;
  const keep = r => area === 'all' || r.area === Number(area);
  let rows = [];
  let htmlHead = '';

  if (state.tab === 'sale') {
    htmlHead = `<tr><th>계약일</th><th class="num">전용</th><th class="num">층</th><th class="num">거래가</th><th class="num">평당</th><th>1년 범위</th><th>구분</th></tr>`;
    rows = M.sales.filter(keep).slice().sort((a, b) => b.date.localeCompare(a.date));
    body.innerHTML = visible(rows).map(r => `
      <tr>
        <td>${r.date}</td>
        <td class="num">${r.area}㎡ <span class="m2">${r.m2.toFixed(1)}</span></td>
        <td class="num">${r.floor}</td>
        <td class="num"><b>${eok(r.price)}</b></td>
        <td class="num">${perPyeong(r.price, r.m2).toLocaleString()}만</td>
        <td>${rangeCell(r.price, M.lo.price, M.hi.price)}</td>
        <td><span class="tag">${r.type === '직거래' ? '직거래' : '중개'}</span></td>
      </tr>`).join('');
  } else {
    const jl = Math.min(...M.j84.map(r => r.deposit), 80000);
    const jh = Math.max(...M.j84.map(r => r.deposit), 90000);
    htmlHead = `<tr><th>계약일</th><th class="num">전용</th><th class="num">층</th><th>유형</th><th class="num">보증금</th><th>1년 전세 범위</th><th class="num">월세</th></tr>`;
    rows = DATA.rents.filter(keep).slice().sort((a, b) => b.date.localeCompare(a.date));
    body.innerHTML = visible(rows).map(r => `
      <tr>
        <td>${r.date}</td>
        <td class="num">${r.area}㎡ <span class="m2">${r.m2.toFixed(1)}</span></td>
        <td class="num">${r.floor}</td>
        <td><span class="tag ${r.kind === '전세' ? 'jeonse' : 'wolse'}">${r.kind}</span>${r.renewed ? ' <span class="tag renew">갱신</span>' : ''}</td>
        <td class="num"><b>${eok(r.deposit)}</b></td>
        <td>${r.kind === '전세' ? rangeCell(r.deposit, jl, jh) : ''}</td>
        <td class="num">${r.monthly ? r.monthly + '만' : '—'}</td>
      </tr>`).join('');
  }
  head.innerHTML = htmlHead;

  const shown = Math.min(rows.length, state.expanded ? rows.length : PAGE);
  document.getElementById('deal-count').textContent =
    `${state.tab === 'sale' ? '매매' : '전월세'} ${rows.length}건 · ${shown}건 표시`;

  if (rows.length > PAGE) {
    more.hidden = false;
    more.textContent = state.expanded ? '접기' : `전체 보기 (${rows.length}건)`;
  } else {
    more.hidden = true;
  }
}

function visible(rows) { return state.expanded ? rows : rows.slice(0, PAGE); }

function rangeCell(v, lo, hi) {
  if (!lo || !hi || hi <= lo) return '';
  const p = clamp(((v - lo) / (hi - lo)) * 100, 2, 100);
  return `<div class="cellbar" title="1년 범위 ${eok(lo)} ~ ${eok(hi)}"><span class="mini"><i style="width:${p}%"></i><b class="mark" style="left:${p}%"></b></span></div>`;
}

/* ---------------- 메타 ---------------- */
function renderMeta() {
  const c = DATA.complex;
  document.getElementById('chip-updated').textContent = DATA.meta.updated;
  document.getElementById('head-sub').textContent = `${DATA.meta.address.replace('경기 ', '')}`;
  document.getElementById('head-spec').textContent = `${c.household}세대 · ${c.buildings}동 4층 · ${c.approval.slice(0, 4)}.${c.approval.slice(5, 7)} 준공`;
  document.getElementById('naver-link').href = DATA.meta.naver_map;
  document.getElementById('source-list').innerHTML = DATA.meta.verified_sources.map(s => `<li>${s}</li>`).join('');
  document.getElementById('foot-notes').innerHTML = DATA.meta.notes.map(n => `<div>· ${n}</div>`).join('');
}

/* ---------------- 이벤트 ---------------- */
function bind() {
  document.querySelectorAll('#area-filter button').forEach(b => b.addEventListener('click', () => {
    state.saleArea = b.dataset.area;
    document.querySelectorAll('#area-filter button').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    if (window.Chart) buildSales();
  }));

  document.querySelectorAll('#deal-area-filter button').forEach(b => b.addEventListener('click', () => {
    state.tableArea = b.dataset.area;
    state.expanded = false;
    document.querySelectorAll('#deal-area-filter button').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    renderTable();
  }));

  document.querySelectorAll('#deal-tabs button').forEach(b => b.addEventListener('click', () => {
    state.tab = b.dataset.tab;
    state.expanded = false;
    document.querySelectorAll('#deal-tabs button').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    renderTable();
  }));

  document.getElementById('deal-more').addEventListener('click', () => {
    state.expanded = !state.expanded;
    renderTable();
  });

  // 대출 시뮬레이터
  document.getElementById('sim-price').addEventListener('input', e => {
    sim.price = Number(e.target.value);
    updateSim(false);
    if (simRaf) cancelAnimationFrame(simRaf);
    simRaf = requestAnimationFrame(() => { simRaf = 0; redrawSimCharts(); });
  });
  document.getElementById('sim-presets').addEventListener('click', e => {
    const b = e.target.closest('button[data-price]');
    if (!b) return;
    sim.price = Number(b.dataset.price);
    updateSim(true);
  });
  document.getElementById('sim-borrower').addEventListener('click', e => {
    const b = e.target.closest('button[data-b]');
    if (!b) return;
    sim.borrower = b.dataset.b;
    updateSim(true);
  });
  document.getElementById('sim-appraisal').addEventListener('click', () => {
    sim.appraisal = !sim.appraisal;
    updateSim(true);
  });
  document.getElementById('sim-rates').addEventListener('click', e => {
    const b = e.target.closest('button[data-rate]');
    if (!b) return;
    sim.rate = Number(b.dataset.rate);
    updateSim(true);
  });

  // 전세대출 시뮬레이터
  document.getElementById('sim-mode').addEventListener('click', e => {
    const b = e.target.closest('button[data-mode]');
    if (!b || b.dataset.mode === simMode) return;
    setSimMode(b.dataset.mode);
  });
  document.getElementById('j-deposit').addEventListener('input', e => {
    jeonse.deposit = Number(e.target.value);
    updateJeonse(false);
    if (jRaf) cancelAnimationFrame(jRaf);
    jRaf = requestAnimationFrame(() => { jRaf = 0; if (simMode === 'rent') redrawJeonseCharts(); });
  });
  document.getElementById('j-presets').addEventListener('click', e => {
    const b = e.target.closest('button[data-deposit]');
    if (!b) return;
    jeonse.deposit = Number(b.dataset.deposit);
    updateJeonse(true);
  });
  document.getElementById('j-providers').addEventListener('click', e => {
    const b = e.target.closest('button[data-p]');
    if (!b) return;
    jeonse.provider = b.dataset.p;
    updateJeonse(true);
  });
  document.getElementById('j-rates').addEventListener('click', e => {
    const b = e.target.closest('button[data-rate]');
    if (!b) return;
    jeonse.rate = Number(b.dataset.rate);
    updateJeonse(true);
  });
}

/* ---------------- boot ---------------- */
async function boot() {
  try {
    const res = await fetch('data.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    DATA = await res.json();
  } catch (e) {
    document.querySelector('main').insertAdjacentHTML('afterbegin',
      '<div class="tile" style="border-color:rgba(251,113,133,.4);color:#fda4af">data.json 을 불러오지 못했습니다. 로컬에서 열었다면 간단한 서버로 열어 주세요.</div>');
    return;
  }
  POLICY = Object.assign({}, POLICY_BASE, DATA.policy || {});
  RATES = Object.assign({}, RATES_BASE, DATA.rates || {});
  JEONSE = Object.assign({}, JEONSE_BASE, DATA.jeonse || {});
  JEONSE.providers = Object.assign({}, JEONSE_BASE.providers, (DATA.jeonse && DATA.jeonse.providers) || {});
  derive();
  renderMeta();
  kpiHTML();
  buildPolicy();
  buildMatrix();
  buildSpec();
  renderTable();
  bind();
  initSim();
  initJeonse();

  if (window.Chart) {
    chartDefaults();
    buildSales();
    buildGap();
    buildRange();
    buildPeers();
    buildClear();
    buildFloor();
    redrawSimCharts();
    // 가로 오버플로 방지: 차트 재계산
    window.addEventListener('resize', () => {
      Object.values(charts).forEach(c => c && c.resize());
    });
  }
}

boot();
