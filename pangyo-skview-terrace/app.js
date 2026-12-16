/* 판교 SK VIEW Terrace 실거래가 대시보드
   data.json 만 갱신하면 모든 지표·차트·표가 다시 계산됩니다. */

const PYEONG = 3.3058;

let DATA = null;
let state = { saleArea: 'all', tableTab: 'sale', tableArea: 'all' };

/* ---------- helpers ---------- */
function eok(v) {
  if (v === null || v === undefined || isNaN(v)) return '-';
  const neg = v < 0;
  v = Math.abs(v);
  const 억 = Math.floor(v / 10000);
  const 만 = Math.round(v % 10000);
  let s;
  if (억 === 0) s = `${만.toLocaleString()}만`;
  else if (만 === 0) s = `${억}억`;
  else s = `${억}억 ${만.toLocaleString()}만`;
  return (neg ? '-' : '') + s;
}
function eokShort(v) {
  if (v === null || v === undefined || isNaN(v)) return '-';
  return (v / 10000).toFixed(2).replace(/\.?0+$/, '') + '억';
}
function pct(a, b) {
  if (!b) return '-';
  const p = ((a - b) / b) * 100;
  return (p >= 0 ? '+' : '') + p.toFixed(1) + '%';
}
function median(arr) {
  const a = arr.filter(v => typeof v === 'number' && !isNaN(v)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function qKey(dateStr) {
  const [y, m] = dateStr.split('-').map(Number);
  return `${y}Q${Math.ceil(m / 3)}`;
}
function decYear(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return y + (m - 1) / 12 + (d - 1) / 365;
}
function perPyeong(price, m2) { return Math.round(price / (m2 / PYEONG)); }
function fmtM2(v) {
  const s = v.toFixed(2);
  return s.endsWith('0') ? s.slice(0, -1) : s;
}
function monthAgo(dateStr, months) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setMonth(d.getMonth() - months);
  return d.toISOString().slice(0, 10);
}

/* ---------- KPI ---------- */
function buildKpi() {
  const sales = DATA.sales.slice().sort((a, b) => a.date.localeCompare(b.date));
  const s84 = sales.filter(s => s.area === 84);
  const latest = s84[s84.length - 1];
  const cutoff = monthAgo(DATA.meta.updated, 12);
  const y84 = s84.filter(s => s.date > cutoff);
  const y76 = sales.filter(s => s.area === 76 && s.date > cutoff);
  const hi = y84.reduce((a, b) => (a.price >= b.price ? a : b));
  const lo = y84.reduce((a, b) => (a.price <= b.price ? a : b));
  const med84 = median(y84.map(s => s.price));
  const first = s84[0];

  const rents = DATA.rents;
  const j84 = rents.filter(r => r.area === 84 && r.kind === '전세' && !r.renewed && r.date > cutoff);
  const jeonseMed = median(j84.map(r => r.deposit));
  const ratio = (jeonseMed / latest.price) * 100;
  const gap = latest.price - jeonseMed;
  const m = DATA.market;

  const cards = [
    { hero: true, label: '84㎡ 최근 실거래', value: eok(latest.price), meta: `${latest.date} · ${latest.floor}층 · 평당 ${perPyeong(latest.price, latest.m2).toLocaleString()}만` },
    { label: '최근 1년 최고 / 최저', value: `${eokShort(hi.price)} / ${eokShort(lo.price)}`, meta: `${hi.date} / ${lo.date} · 84㎡` },
    { label: '최근 1년 중위 (84㎡)', value: eok(med84), meta: `${y84.length}건 · 범위 ${eok(lo.price)}~${eok(hi.price)}` },
    { label: '3년 상승률', value: pct(latest.price, first.price), meta: `${first.date} ${eokShort(first.price)} → ${eokShort(latest.price)}`, delta: latest.price - first.price },
    { label: '전세 중위 (84㎡ 신규)', value: eok(jeonseMed), meta: `최근 12개월 ${j84.length}건 · 갱신 제외` },
    { label: '전세가율 / 갭', value: `${ratio.toFixed(1)}%`, meta: `갭 ${eok(gap)}`, },
    { label: '84㎡ 매물 호가', value: `${eokShort(m.listing_84_min)}~${eokShort(m.listing_84_max)}`, meta: `${m.listing_84_count}건 · 중간 ${eok(m.listing_84_median)} · ${m.as_of}` },
    { label: '76㎡ 최근 실거래', value: eok(y76.length ? y76[y76.length - 1].price : sales.filter(s => s.area === 76).slice(-1)[0].price), meta: (y76.length ? y76[y76.length - 1] : sales.filter(s => s.area === 76).slice(-1)[0]).date },
    { label: '매물 소화 기간', value: `${m.months_to_clear}개월`, meta: `분당 평균 ${m.bundang_avg_months_to_clear}개월 · 단지 ${m.listing_count_total}건` },
    { label: '세대수 / 준공', value: `${DATA.complex.household}세대`, meta: `${DATA.complex.buildings}개 동 · ${DATA.complex.approval.slice(0, 7)} 사용승인` }
  ];

  const grid = document.getElementById('kpi-grid');
  grid.innerHTML = cards.map(c => `
    <div class="kpi${c.hero ? ' hero' : ''}">
      <div class="label">${c.label}</div>
      <div class="value">${c.value}${c.delta ? `<span class="unit"> ${c.delta > 0 ? '▲' : '▼'}</span>` : ''}</div>
      <div class="meta">${c.meta}</div>
    </div>`).join('');
}

/* ---------- charts ---------- */
let chartSales, chartGap;
const GRID = 'rgba(20,24,31,.07)';
const TICK = '#7b8694';

function tickYear(v) {
  const y = Math.floor(v + 1e-9);
  const mo = Math.round((v - y) * 12) + 1;
  return `${String(y).slice(2)}.${String(Math.min(12, Math.max(1, mo))).padStart(2, '0')}`;
}

function buildSalesChart() {
  const area = state.saleArea;
  const all = DATA.sales.slice().sort((a, b) => a.date.localeCompare(b.date));
  const pick = a => area === 'all' || a.area === Number(area);

  const s84 = all.filter(s => s.area === 84 && pick(s)).map(s => ({ x: decYear(s.date), y: s.price, meta: s }));
  const s76 = all.filter(s => s.area === 76 && pick(s)).map(s => ({ x: decYear(s.date), y: s.price, meta: s }));

  // 분기 중위
  const groups = {};
  all.filter(pick).forEach(s => {
    const k = qKey(s.date);
    (groups[k] = groups[k] || []).push(s);
  });
  const qs = Object.keys(groups).sort();
  const qLine = [];
  qs.forEach(k => {
    const arr = groups[k];
    if (arr.length < 1) return;
    const y = median(arr.map(s => s.price));
    const mid = arr.slice().sort((a, b) => a.date.localeCompare(b.date))[Math.floor(arr.length / 2)];
    qLine.push({ x: decYear(mid.date), y: y, n: arr.length });
  });

  const datasets = [];
  if (area !== '76') datasets.push({
    type: 'scatter', label: '84㎡ 거래', data: s84,
    backgroundColor: 'rgba(192,57,43,.72)', borderColor: '#fff', borderWidth: 1, pointRadius: 5.5, pointHoverRadius: 7
  });
  if (area !== '84') datasets.push({
    type: 'scatter', label: '76㎡ 거래', data: s76,
    backgroundColor: 'rgba(31,111,235,.72)', borderColor: '#fff', borderWidth: 1, pointRadius: 5.5, pointHoverRadius: 7
  });
  datasets.push({
    type: 'line', label: `${area === 'all' ? '전체' : area + '㎡'} 분기 중위`, data: qLine,
    borderColor: '#0f5d4a', backgroundColor: '#0f5d4a', borderWidth: 2.2, tension: .25,
    pointRadius: 3, pointHoverRadius: 5, fill: false
  });

  const ctx = document.getElementById('chart-sales');
  if (chartSales) chartSales.destroy();
  chartSales = new Chart(ctx, {
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'nearest', intersect: true },
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 9, boxHeight: 9, usePointStyle: true, color: '#4a5462', font: { size: 11.5 } } },
        tooltip: {
          callbacks: {
            title: items => {
              const it = items[0];
              if (it.dataset.type === 'scatter') {
                const m = it.raw.meta;
                return `${m.date} · ${m.area}㎡(${m.m2}㎡) · ${m.floor}층`;
              }
              return `${decToLabel(it.raw.x)} 분기`;
            },
            label: it => {
              if (it.dataset.type === 'scatter') {
                const m = it.raw.meta;
                return `${eok(m.price)} (평당 ${perPyeong(m.price, m.m2).toLocaleString()}만)${m.type === '직거래' ? ' · 직거래' : ''}`;
              }
              return `중위 ${eok(it.raw.y)} (${it.raw.n}건)`;
            }
          }
        }
      },
      scales: {
        x: {
          type: 'linear', min: 2023.7, max: 2027.0,
          grid: { color: GRID }, ticks: { color: TICK, stepSize: 0.5, callback: v => tickYear(v), font: { size: 11 } },
          title: { display: false }
        },
        y: {
          grid: { color: GRID }, ticks: { color: TICK, callback: v => (v / 10000).toFixed(1) + '억', font: { size: 11 } },
          suggestedMin: 90000, suggestedMax: 155000
        }
      }
    }
  });
}

function decToLabel(x) {
  const y = Math.floor(x + 1e-9);
  const mo = Math.round((x - y) * 12) + 1;
  return `${y} ${Math.min(12, Math.max(1, mo))}월`;
}

function buildGapChart() {
  const s84 = DATA.sales.filter(s => s.area === 84);
  const j84 = DATA.rents.filter(r => r.area === 84 && r.kind === '전세' && !r.renewed);

  const sQ = {};
  s84.forEach(s => (sQ[qKey(s.date)] = sQ[qKey(s.date)] || []).push(s.price));
  const jQ = {};
  j84.forEach(r => (jQ[qKey(r.date)] = jQ[qKey(r.date)] || []).push(r.deposit));

  const allQ = Array.from(new Set([...Object.keys(sQ), ...Object.keys(jQ)])).sort();
  const labels = allQ.map(k => { const [y, q] = k.split('Q'); return `${y.slice(2)}Q${q}`; });
  const saleMed = allQ.map(k => (sQ[k] ? median(sQ[k]) : null));
  const jeonseMed = allQ.map(k => (jQ[k] && jQ[k].length >= 1 ? median(jQ[k]) : null));
  const gap = allQ.map((k, i) => (saleMed[i] && jeonseMed[i] ? Math.round(saleMed[i] - jeonseMed[i]) : null));

  const ctx = document.getElementById('chart-gap');
  if (chartGap) chartGap.destroy();
  chartGap = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { type: 'bar', label: '갭', data: gap, backgroundColor: 'rgba(138,109,59,.22)', borderColor: 'rgba(138,109,59,.5)', borderWidth: 1, yAxisID: 'y', order: 3, barPercentage: .6 },
        { type: 'line', label: '매매 중위 (84㎡)', data: saleMed, borderColor: '#c0392b', backgroundColor: '#c0392b', borderWidth: 2.4, tension: .25, pointRadius: 3, spanGaps: true, yAxisID: 'y', order: 1 },
        { type: 'line', label: '전세 중위 (84㎡ 신규)', data: jeonseMed, borderColor: '#8a6d3b', backgroundColor: '#8a6d3b', borderWidth: 2.2, borderDash: [5, 4], tension: .25, pointRadius: 3, spanGaps: true, yAxisID: 'y', order: 2 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, color: '#4a5462', font: { size: 11.5 } } },
        tooltip: {
          callbacks: {
            label: it => `${it.dataset.label}: ${it.raw === null ? '-' : eok(it.raw)}`
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: TICK, font: { size: 11 }, maxRotation: 0, autoSkipPadding: 8 } },
        y: {
          beginAtZero: true, grid: { color: GRID },
          ticks: { color: TICK, callback: v => (v / 10000).toFixed(0) + '억', font: { size: 11 } },
          suggestedMax: 160000
        }
      }
    }
  });
}

/* ---------- tables ---------- */
function renderTable() {
  const head = document.querySelector('#deal-table thead');
  const body = document.querySelector('#deal-table tbody');
  const area = state.tableArea;
  const keep = r => area === 'all' || r.area === Number(area);
  let rows = [], htmlHead = '', count = 0;

  if (state.tableTab === 'sale') {
    htmlHead = `<tr><th>계약일</th><th class="num">전용면적</th><th class="num">층</th><th class="num">거래금액</th><th class="num">평당가</th><th>구분</th></tr>`;
    rows = DATA.sales.filter(keep).slice().sort((a, b) => b.date.localeCompare(a.date));
    count = rows.length;
    body.innerHTML = rows.map(r => `
      <tr class="${r.date >= '2026-09-01' ? 'new' : ''}">
        <td>${r.date}</td>
        <td class="num">${r.area}㎡ <span style="color:var(--ink-3)">(${fmtM2(r.m2)}㎡)</span></td>
        <td class="num">${r.floor}</td>
        <td class="num"><b>${eok(r.price)}</b></td>
        <td class="num">${perPyeong(r.price, r.m2).toLocaleString()}만</td>
        <td>${r.type === '직거래' ? '<span class="tag">직거래</span>' : '<span class="tag">중개</span>'}</td>
      </tr>`).join('');
  } else {
    htmlHead = `<tr><th>계약일</th><th class="num">전용면적</th><th class="num">층</th><th>유형</th><th class="num">보증금</th><th class="num">월세</th></tr>`;
    rows = DATA.rents.filter(keep).slice().sort((a, b) => b.date.localeCompare(a.date));
    count = rows.length;
    body.innerHTML = rows.map(r => `
      <tr>
        <td>${r.date}</td>
        <td class="num">${r.area}㎡ <span style="color:var(--ink-3)">(${fmtM2(r.m2)}㎡)</span></td>
        <td class="num">${r.floor}</td>
        <td><span class="tag ${r.kind === '전세' ? 'jeonse' : 'wolse'}">${r.kind}</span>${r.renewed ? ' <span class="tag renew">갱신</span>' : ''}</td>
        <td class="num"><b>${eok(r.deposit)}</b></td>
        <td class="num">${r.monthly ? r.monthly.toLocaleString() + '만' : '-'}</td>
      </tr>`).join('');
  }
  head.innerHTML = htmlHead;
  document.getElementById('deal-count').textContent =
    `${state.tableTab === 'sale' ? '매매' : '전월세'} ${count}건 · 최신순${state.tableArea !== 'all' ? ' · ' + state.tableArea + '㎡' : ''}`;
}

function renderPeers() {
  const tb = document.querySelector('#peer-table tbody');
  tb.innerHTML = DATA.peers.map(p => `
    <tr${p.name.includes('이 단지') ? ' style="background:#f6fbf9"' : ''}>
      <td><b>${p.name}</b></td>
      <td>${p.type}</td>
      <td class="num">${p.household.toLocaleString()}</td>
      <td>${p.area}㎡</td>
      <td class="num">${eok(p.price)}</td>
      <td class="num">${p.per_pyeong.toLocaleString()}만</td>
      <td>${p.date}</td>
      <td class="num">${p.floor}</td>
    </tr>`).join('');
}

function renderMeta() {
  document.getElementById('chip-updated').textContent = DATA.meta.updated;
  document.getElementById('chip-info').textContent =
    `${DATA.complex.household}세대 · ${DATA.complex.buildings}개 동 · ${DATA.complex.approval.slice(0, 7)} 준공`;
  document.getElementById('page-addr').textContent = `${DATA.meta.address} · ${DATA.meta.jibun}`;
  document.getElementById('naver-link').href = DATA.meta.naver_map;

  document.getElementById('source-list').innerHTML = DATA.meta.verified_sources.map(s => `<li>${s}</li>`).join('');
  document.getElementById('foot-notes').innerHTML = DATA.meta.notes.map(n => `<div>· ${n}</div>`).join('');
}

/* ---------- events ---------- */
function bind() {
  document.querySelectorAll('#area-filter button').forEach(b => {
    b.addEventListener('click', () => {
      state.saleArea = b.dataset.area;
      document.querySelectorAll('#area-filter button').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      buildSalesChart();
    });
  });
  document.querySelectorAll('#deal-area-filter button').forEach(b => {
    b.addEventListener('click', () => {
      state.tableArea = b.dataset.area;
      document.querySelectorAll('#deal-area-filter button').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      renderTable();
    });
  });
  document.querySelectorAll('#deal-tabs button').forEach(b => {
    b.addEventListener('click', () => {
      state.tableTab = b.dataset.tab;
      document.querySelectorAll('#deal-tabs button').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      renderTable();
    });
  });
}

/* ---------- boot ---------- */
async function boot() {
  try {
    const res = await fetch('data.json', { cache: 'no-store' });
    DATA = await res.json();
  } catch (e) {
    document.querySelector('.wrap').insertAdjacentHTML('afterbegin',
      '<div class="card" style="border-color:#c0392b;color:#a5271a">data.json 을 불러오지 못했습니다. 로컬에서 열었다면 간단한 서버(예: python3 -m http.server)로 열어 주세요.</div>');
    return;
  }
  renderMeta();
  buildKpi();
  buildSalesChart();
  buildGapChart();
  renderTable();
  renderPeers();
  bind();
}

boot();
