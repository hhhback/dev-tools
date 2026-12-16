/* 판교 SK VIEW Terrace · 실거래 대시보드
   data.json 하나만 갱신하면 모든 지표·차트·표가 다시 계산됩니다. */

const PYEONG = 3.3058;

let DATA = null;
let M = null;                       // 파생 지표 모음
const state = { saleArea: 'all', tab: 'sale', tableArea: 'all', expanded: false };
const charts = {};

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
  const s = (v / 10000).toFixed(d).replace(/\.?0+$/, '');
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
    markerText: [`최근 ${eokShort(latest.price)}`], markerColor: C.em, markerDy: 12, markerDx: -26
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

/* ---------------- ⑥ 체크포인트 ---------------- */
const ICON = {
  layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="M3 14l9 5 9-5"/></svg>',
  scale: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M5 8h14"/><path d="M7 8 4 15h6L7 8Z"/><path d="M17 8l-3 7h6l-3-7Z"/></svg>',
  train: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="13" rx="3"/><path d="M5 10h14M9 19l-2 2M15 19l2 2"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10 12 4l8 6v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9Z"/><path d="M9 20v-6h6v6"/></svg>',
  bank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10 12 4l9 6"/><path d="M5 10v9h14v-9"/><path d="M9 19v-5h6v5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6"/></svg>'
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
    { tone: 'risk', icon: 'bank', h: '기타주택 LTV 65%', d: '아파트 70% 대비 −5%p' },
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
  derive();
  renderMeta();
  kpiHTML();
  buildMatrix();
  buildSpec();
  renderTable();
  bind();

  if (window.Chart) {
    chartDefaults();
    buildSales();
    buildGap();
    buildRange();
    buildPeers();
    buildClear();
    buildFloor();
    // 가로 오버플로 방지: 차트 재계산
    window.addEventListener('resize', () => {
      Object.values(charts).forEach(c => c && c.resize());
    });
  }
}

boot();
