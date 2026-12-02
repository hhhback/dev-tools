// app.js — L1 DOM + animation. Uses the global `Picker` from picker.js (classic script).
(() => {
  'use strict';

  const input = document.getElementById('names-input');
  const pickBtn = document.getElementById('pick-btn');
  const list = document.getElementById('names-list');
  const countEl = document.getElementById('count');
  const result = document.getElementById('result');
  const hint = document.getElementById('hint');

  let names = [];
  let itemEls = [];
  let rafId = null;
  let isRunning = false;
  let confettiLayer = null;
  let confettiTimer = null;

  const prefersReducedMotion =
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function cancelAnim() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  // Remove any confetti and its cleanup timer — called before each run so bursts never stack.
  function clearConfetti() {
    if (confettiTimer !== null) {
      clearTimeout(confettiTimer);
      confettiTimer = null;
    }
    if (confettiLayer) {
      confettiLayer.remove();
      confettiLayer = null;
    }
  }

  function burstConfetti() {
    clearConfetti();
    if (prefersReducedMotion) return; // reduced motion: skip the falling confetti
    const colors = ['#f59e0b', '#10b981', '#6366f1', '#ef4444', '#3b82f6', '#ec4899'];
    const layer = document.createElement('div');
    layer.className = 'confetti-layer';
    for (let i = 0; i < 90; i += 1) {
      const piece = document.createElement('span');
      piece.className = 'confetti';
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.setProperty('--dx', `${(Math.random() * 220 - 110).toFixed(0)}px`);
      piece.style.setProperty('--delay', `${(Math.random() * 0.25).toFixed(2)}s`);
      piece.style.setProperty('--spin', `${Math.floor(Math.random() * 720 - 360)}deg`);
      layer.appendChild(piece);
    }
    document.body.appendChild(layer);
    confettiLayer = layer;
    confettiTimer = setTimeout(clearConfetti, 2600);
  }

  // Rebuild the rendered list from the names array — the array is the single source
  // of truth. Names go in via textContent, never innerHTML.
  function renderList() {
    list.textContent = '';
    itemEls = names.map((name, i) => {
      const li = document.createElement('li');
      li.className = 'name-chip';
      li.textContent = name;
      li.dataset.index = String(i);
      list.appendChild(li);
      return li;
    });
  }

  function refresh() {
    names = Picker.parseNames(input.value);
    renderList();
    const { ok } = Picker.validateNames(names);
    countEl.textContent = `${names.length}명`;
    pickBtn.disabled = !ok || isRunning;
    if (!isRunning) {
      hint.textContent = ok
        ? '준비 완료! 추첨을 눌러주세요.'
        : '최소 2명 이상 입력하세요 (한 줄에 한 명).';
    }
  }

  function clearHighlight() {
    itemEls.forEach((el) =>
      el.classList.remove('is-active', 'is-tensing', 'is-winner'),
    );
  }

  function setHighlight(i, tense) {
    itemEls.forEach((el, idx) => {
      const active = idx === i;
      el.classList.toggle('is-active', active);
      el.classList.toggle('is-tensing', active && Boolean(tense));
    });
  }

  function declareWinner(index) {
    clearHighlight();
    const el = itemEls[index];
    if (el) el.classList.add('is-winner');
    result.textContent = `🎉 당첨: ${names[index]} 🎉`;
    result.classList.remove('show');
    void result.offsetWidth; // restart the pop animation from the start
    result.classList.add('show');
    hint.textContent = '다시 추첨할까요?';
    burstConfetti();
  }

  // A rolling highlight that loops, then decelerates (ease-out) onto the winner.
  function runSpotlight(winnerIndex) {
    const n = names.length;
    const minDelay = 24; // fast, energetic start
    const maxDelay = 150; // brief suspense at the end — much snappier than before

    // Keep the spin a roughly constant, snappy length (~16 ticks) regardless of how many
    // names there are, then nudge it so it lands exactly on the winner.
    let total = 16;
    total += (((winnerIndex - (total % n)) % n) + n) % n;
    if (total < n + 1) total += n;

    // Pre-compute cumulative tick times; delay grows with easeOutQuart — stays fast,
    // then decelerates hard for a dramatic finish.
    const times = [];
    let acc = 0;
    for (let i = 1; i <= total; i += 1) {
      const p = i / total;
      const ease = 1 - Math.pow(1 - p, 4);
      acc += minDelay + (maxDelay - minDelay) * ease;
      times.push(acc);
    }

    let tick = 0;
    let startTs = null;

    function frame(ts) {
      if (startTs === null) startTs = ts;
      const elapsed = ts - startTs;
      while (tick < total && elapsed >= times[tick]) {
        tick += 1;
        setHighlight(tick % n, total - tick <= 3); // last 3 ticks pulse with tension
      }
      if (tick < total) {
        rafId = requestAnimationFrame(frame);
      } else {
        rafId = null;
        finish(winnerIndex);
      }
    }

    setHighlight(0);
    rafId = requestAnimationFrame(frame);
  }

  function finish(winnerIndex) {
    isRunning = false;
    declareWinner(winnerIndex);
    pickBtn.disabled = false;
    input.disabled = false;
  }

  function pick() {
    if (isRunning) return;
    if (!Picker.validateNames(names).ok) return;

    cancelAnim(); // stop any previous run before starting a new one
    clearConfetti();
    clearHighlight();
    result.textContent = '';
    result.classList.remove('show');
    isRunning = true;
    pickBtn.disabled = true;
    input.disabled = true;
    hint.textContent = '🥁 두구두구두구…';

    const winnerIndex = Picker.pickIndex(names.length);

    if (prefersReducedMotion) {
      finish(winnerIndex); // honor reduced motion: reveal the winner directly
    } else {
      runSpotlight(winnerIndex);
    }
  }

  // Listeners attached once.
  input.addEventListener('input', refresh);
  pickBtn.addEventListener('click', pick);

  refresh();
})();
