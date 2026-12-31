/* 다무통 제주 촬영 콘티 · 29컷 — 화면 로직 (v2: 촬영/현황/준비 탭) */
(function () {
  "use strict";

  var D = window.SHOOT;
  var TOTAL = D.cuts.length;
  var VIEWS = ["shoot", "status", "prep"];
  var LS = {
    done: "damutong-jeju-shoot/v1/done",
    props: "damutong-jeju-shoot/v1/props",
    view: "damutong-jeju-shoot/v1/view"
  };

  var groupByKey = {}, outfitByKey = {}, zoneByKey = {}, cutById = {};
  D.groups.forEach(function (g) { groupByKey[g.key] = g; });
  D.outfits.forEach(function (o) { outfitByKey[o.key] = o; });
  D.zones.forEach(function (z) { zoneByKey[z.key] = z; });
  D.cuts.forEach(function (c) { cutById[c.id] = c; });

  /* 컷별 샘플 영상 매핑 (assets/clips/manifest.json 이 있으면 로드, 없으면 레퍼런스 이미지로 폴백) */
  var CLIPS = {};

  var state = {
    view: loadView(),
    place: "all",
    outfit: "all",
    status: "all",
    done: loadObj(LS.done),
    props: loadObj(LS.props)
  };

  var cellEls = {};   // cutId -> cell button
  var lastFocus = null;

  /* ---------- storage ---------- */
  function loadObj(key) {
    try {
      var v = JSON.parse(localStorage.getItem(key) || "{}");
      return v && typeof v === "object" ? v : {};
    } catch (e) { return {}; }
  }
  function saveObj(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }
  function loadView() {
    try {
      var v = localStorage.getItem(LS.view);
      return VIEWS.indexOf(v) >= 0 ? v : "shoot";
    } catch (e) { return "shoot"; }
  }

  /* ---------- utils ---------- */
  function $(id) { return document.getElementById(id); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function escAttr(s) { return esc(s).replace(/'/g, "&#39;"); }
  function hexA(hex, a) {
    var h = String(hex || "#34d399").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = Math.round(Math.max(0, Math.min(1, a)) * 255);
    return "#" + h + n.toString(16).padStart(2, "0");
  }
  function findCutEl(id) {
    var all = qsa(".cut");
    for (var i = 0; i < all.length; i++) { if (all[i].dataset.id === id) return all[i]; }
    return null;
  }
  function countBy(list, key) {
    var m = {};
    list.forEach(function (c) { m[c[key]] = (m[c[key]] || 0) + 1; });
    return m;
  }
  var placeCounts = countBy(D.cuts, "group");
  var outfitCounts = countBy(D.cuts, "outfit");

  /* ---------- notice ---------- */
  function renderNotice() {
    $("notice").innerHTML = '<span class="ico" aria-hidden="true">⚠️</span><span>' + esc(D.notice) + '</span>';
  }

  /* ---------- schedule ---------- */
  function renderSchedule() {
    $("sched").innerHTML = D.schedule.map(function (s) {
      return '<div class="sched-card" style="--c:' + s.color + ';--cdim:' + hexA(s.color, .14) + '">' +
        '<div class="sc-top"><span class="sc-step">' + esc(s.step) + '</span>' +
        '<span class="sc-when">' + esc(s.when) + '</span>' +
        '<span class="sc-until">' + esc(s.until) + '</span></div>' +
        '<div class="sc-mid"><span class="sc-where">' + esc(s.where) + '</span>' +
        '<span class="sc-count"><b>' + s.count + '</b>컷</span></div>' +
        '<div class="sc-note">' + esc(s.note) + '</div>' +
        '</div>';
    }).join("");
  }

  /* ---------- status view: progress tile (cell chart + outfit bars) ---------- */
  function renderProgressShell() {
    $("prog-tile").innerHTML =
      '<div class="tile-head">' +
        '<div class="t-title">촬영 진행률</div>' +
        '<span class="badge">칸 1개 = 1컷</span>' +
      '</div>' +
      '<div class="prog-top">' +
        '<div class="prog-num"><b id="done-count">0</b><span>/ ' + TOTAL + '컷</span></div>' +
        '<div class="prog-pct"><b id="done-pct">0%</b><span>완료</span></div>' +
      '</div>' +
      '<div class="prog-bar" id="prog-bar" role="progressbar" aria-label="전체 촬영 진행률" aria-valuemin="0" aria-valuemax="' + TOTAL + '" aria-valuenow="0">' +
        '<div id="prog-fill"></div><div class="prog-ticks"></div>' +
      '</div>' +
      '<div class="cellchart" id="cells-place"></div>' +
      '<div class="split">' +
        '<div class="split-block">' +
          '<div class="split-label"><span>의상별 완료</span><span class="hint">4벌 + 제품컷</span></div>' +
          '<div class="stack" id="bar-outfit"></div>' +
          '<div class="legend" id="legend-outfit"></div>' +
        '</div>' +
      '</div>' +
      '<p class="prog-note">장소 이름을 누르면 촬영 탭에서 그 구역만 보고, 칸을 누르면 그 컷으로 바로 이동해요.</p>';

    // place cell chart
    $("cells-place").innerHTML = D.groups.map(function (g) {
      var list = D.cuts.filter(function (c) { return c.group === g.key; });
      var cells = list.map(function (c) {
        return '<button class="cell" type="button" data-cid="' + escAttr(c.id) + '" aria-label="' + escAttr(c.id) + ' 컷으로 이동"></button>';
      }).join("");
      return '<div class="cellrow" style="--c:' + g.color + '">' +
        '<button class="cr-head" type="button" data-place="' + g.key + '">' +
          '<span class="cr-dot" aria-hidden="true"></span>' +
          '<span class="cr-name">' + esc(g.short) + '</span>' +
          '<span class="cr-num"><b data-cr="' + g.key + '">0</b>/' + list.length + '</span>' +
          '<span class="cr-left" data-crl="' + g.key + '">남은 ' + list.length + '</span>' +
        '</button>' +
        '<div class="cells" role="group" aria-label="' + escAttr(g.short) + ' 컷 진행">' + cells + '</div>' +
      '</div>';
    }).join("");
    qsa("#cells-place .cell").forEach(function (el) { cellEls[el.dataset.cid] = el; });

    // outfit stacked bar
    var items = D.outfits.map(function (o) {
      return { key: o.key, label: o.label, color: o.color, count: outfitCounts[o.key] || 0 };
    });
    var tot = items.reduce(function (a, b) { return a + b.count; }, 0) || 1;
    $("bar-outfit").innerHTML = items.map(function (it) {
      return '<div class="seg" data-seg="' + it.key + '" style="width:' + (it.count / tot * 100).toFixed(3) +
        '%;--c:' + it.color + ';--cdim:' + hexA(it.color, .22) + '"><div class="seg-fill"></div></div>';
    }).join("");
    $("legend-outfit").innerHTML = items.map(function (it) {
      return '<span class="lg" style="--c:' + it.color + '"><i></i><span>' + esc(it.label) + '</span> ' +
        '<b data-lg="' + it.key + '">0</b><span class="of">/' + it.count + '</span></span>';
    }).join("");
  }

  /* ---------- prep view: settings / props / zones ---------- */
  function renderSettings() {
    $("settings-tile").innerHTML =
      '<div class="tile-head"><div class="t-title">공통 촬영 세팅</div>' +
      '<span class="badge">' + D.settings.length + '가지</span></div>' +
      '<div class="badges">' + D.settings.map(function (s) {
        return '<span class="badge-i"><span class="ic" aria-hidden="true">' + s.icon + '</span>' + esc(s.label) + '</span>';
      }).join("") + '</div>';
  }

  var propKeys = ["home", "jeju", "clothes"];
  var propTotal = propKeys.reduce(function (a, k) { return a + D.props[k].items.length; }, 0);

  function renderProps() {
    var cols = propKeys.map(function (k) {
      var b = D.props[k];
      var items = b.items.map(function (text, i) {
        var pk = k + ":" + i;
        return '<label class="pitem"><input type="checkbox" data-pk="' + pk + '"' + (state.props[pk] ? " checked" : "") + '>' +
          '<span class="pbox" aria-hidden="true"></span><span class="ptext">' + esc(text) + '</span></label>';
      }).join("");
      return '<div class="pblock" data-block="' + k + '">' +
        '<div class="pblock-title"><span class="ic" aria-hidden="true">' + b.icon + '</span>' + esc(b.title) +
        '<span class="cnt" data-pcnt="' + k + '">0/' + b.items.length + '</span></div>' +
        '<div class="pitems">' + items + '</div></div>';
    }).join("");

    $("props-tile").innerHTML =
      '<div class="tile-head"><div class="t-title">소품 체크리스트</div>' +
      '<span class="badge" id="props-badge">0 / ' + propTotal + '</span></div>' +
      '<div class="prop-grid">' + cols + '</div>' +
      '<p class="prog-note">체크한 소품은 이 브라우저에 저장돼요.</p>';
  }

  function updatePropsUI() {
    var doneAll = 0;
    propKeys.forEach(function (k) {
      var items = D.props[k].items;
      var d = 0;
      for (var i = 0; i < items.length; i++) { if (state.props[k + ":" + i]) d++; }
      doneAll += d;
      var el = document.querySelector('[data-pcnt="' + k + '"]');
      if (el) {
        el.textContent = d + "/" + items.length;
        el.classList.toggle("full", d === items.length);
      }
    });
    var badge = $("props-badge");
    if (badge) {
      badge.textContent = doneAll + " / " + propTotal;
      badge.style.color = doneAll === propTotal ? "#052318" : "";
      badge.style.background = doneAll === propTotal ? "var(--em)" : "";
    }
  }

  function renderZones() {
    $("zones").innerHTML = D.zones.map(function (z) {
      var sub = z.cuts ? z.cuts.join(" · ") : (z.sub || "");
      return '<button class="zone' + (z.real ? " real" : "") + '" type="button" data-zone="' + z.key + '" aria-label="' + escAttr(z.title) + ' 크게 보기">' +
        '<span class="zone-img"><img src="' + (z.thumb || z.img) + '" alt="" loading="lazy" decoding="async">' +
        (z.real ? '<span class="real-tag">실제 객실</span>' : "") + '</span>' +
        '<span class="zone-title">' + esc(z.title) + '</span>' +
        '<span class="zone-sub">' + esc(sub) + '</span>' +
        '</button>';
    }).join("");
  }

  /* ---------- filters ---------- */
  function chipHTML(f, val, label, color, pressed) {
    return '<button class="chip" type="button" data-f="' + f + '" data-val="' + val + '" aria-pressed="' +
      (pressed ? "true" : "false") + '" style="--c:' + color + '">' + esc(label) +
      '<span class="n">0</span></button>';
  }

  function renderFilters() {
    var placeChips = [chipHTML("place", "all", "전체", "var(--em)", true)];
    D.groups.forEach(function (g) {
      placeChips.push(chipHTML("place", g.key, g.short, g.color, false));
    });
    $("f-place").innerHTML = placeChips.join("");

    var outfitChips = [chipHTML("outfit", "all", "전체", "var(--em)", true)];
    D.outfits.forEach(function (o) {
      outfitChips.push(chipHTML("outfit", o.key, o.label, o.color, false));
    });
    $("f-outfit").innerHTML = outfitChips.join("");

    $("f-status").innerHTML =
      '<button class="sbtn" type="button" data-f="status" data-val="all" aria-pressed="true">전체<span class="n" data-sc="all">' + TOTAL + '</span></button>' +
      '<button class="sbtn" type="button" data-f="status" data-val="todo" aria-pressed="false">남은 컷<span class="n" data-sc="todo">' + TOTAL + '</span></button>' +
      '<button class="sbtn" type="button" data-f="status" data-val="done" aria-pressed="false">완료<span class="n" data-sc="done">0</span></button>';
  }

  /* ---------- cut cards ---------- */
  function mediaFor(c) {
    var z = zoneByKey[c.zone] || {};
    var clip = CLIPS[c.id];
    return {
      thumb: (clip && clip.poster) ? clip.poster : (z.thumb || z.img || ""),
      hasClip: !!(clip && clip.video)
    };
  }

  function cardHTML(c) {
    var g = groupByKey[c.group];
    var oc = outfitByKey[c.outfit];
    var media = mediaFor(c);
    var act = esc(c.act).replace(/ → /g, ' <span class="ar">→</span> ');
    return '<article class="cut" data-id="' + escAttr(c.id) + '" data-group="' + c.group + '" data-outfit="' + c.outfit +
      '" style="--c:' + g.color + '">' +
      '<div class="cut-head">' +
        '<button class="cut-media" type="button" data-zone="' + c.zone + '" data-cut="' + escAttr(c.id) + '" aria-label="' + escAttr(c.id) + (media.hasClip ? " 샘플 영상 보기" : " 레퍼런스 이미지 크게 보기") + '">' +
          '<img src="' + media.thumb + '" alt="" loading="lazy" decoding="async" width="300" height="533">' +
          (media.hasClip ? '<span class="play-badge">▶ 샘플</span>' : "") +
        '</button>' +
        '<div class="cut-meta">' +
          '<div class="cut-top">' +
            '<span class="cut-id">' + esc(c.id) + '</span>' +
            '<span class="tag outfit" style="color:' + oc.color + ';background:' + hexA(oc.color, .12) + ';border-color:' + hexA(oc.color, .38) + '">' + esc(c.costume) + '</span>' +
          '</div>' +
          '<div class="cut-loc">📍 ' + esc(c.place) + '</div>' +
          '<div class="row"><span class="tag time">⏱ ' + esc(c.time) + '</span></div>' +
          '<div class="row"><span class="chip-frame">🎥 ' + esc(c.frame) + '</span></div>' +
        '</div>' +
      '</div>' +
      '<blockquote class="line">“' + esc(c.line) + '”</blockquote>' +
      '<p class="act">' + act + '</p>' +
      '<div class="props-line"><span class="pl-label">소품</span>' + esc(c.props) + '</div>' +
      (c.moved ? '<div class="moved-note">↺ 원래 시간대 ' + esc(c.timeRaw) + ' → ' + esc(c.time) + '로 변경</div>' : "") +
      '<button class="done-btn" type="button" aria-pressed="false" aria-label="' + escAttr(c.id) + ' 촬영 완료"><span class="done-ico" aria-hidden="true"></span><span class="done-txt">촬영 완료</span></button>' +
    '</article>';
  }

  function renderCards() {
    var groupsHTML = D.groups.map(function (g) {
      var list = D.cuts.filter(function (c) { return c.group === g.key; });
      return '<section class="group" data-g="' + g.key + '" style="--c:' + g.color + ';--cdim:' + hexA(g.color, .14) + '">' +
        '<div class="group-head">' +
          '<div class="gh-left"><span class="g-dot" aria-hidden="true"></span><div>' +
            '<div class="g-title">' + esc(g.label) + '<span class="g-badge">' + list.length + '컷</span></div>' +
            '<div class="g-when">' + esc(g.when) + ' · ' + esc(g.sub) + '</div>' +
          '</div></div>' +
          '<div class="g-prog"><span data-gcount>' + '0/' + list.length + '</span>' +
            '<div class="g-bar"><i></i></div></div>' +
        '</div>' +
        '<div class="cards">' + list.map(cardHTML).join("") + '</div>' +
      '</section>';
    }).join("");
    $("cuts").innerHTML = groupsHTML + '<div class="empty" id="empty" hidden>조건에 맞는 컷이 없어요.<br>필터를 바꿔보세요.</div>';

    qsa(".cut").forEach(function (card) {
      applyDoneCard(card, !!state.done[card.dataset.id]);
    });
  }

  function applyDoneCard(card, isDone) {
    if (!card) return;
    card.classList.toggle("done", isDone);
    var btn = card.querySelector(".done-btn");
    if (!btn) return;
    btn.setAttribute("aria-pressed", isDone ? "true" : "false");
    btn.setAttribute("aria-label", card.dataset.id + (isDone ? " 촬영 완료됨, 눌러서 해제" : " 촬영 완료"));
    var txt = btn.querySelector(".done-txt");
    if (txt) txt.textContent = isDone ? "완료됨 · 눌러서 해제" : "촬영 완료";
  }

  /* ---------- progress update ---------- */
  function updateProgress() {
    var doneCount = 0;
    D.cuts.forEach(function (c) { if (state.done[c.id]) doneCount++; });
    var pct = Math.round(doneCount / TOTAL * 100);

    $("done-count").textContent = doneCount;
    $("done-pct").textContent = pct + "%";
    $("prog-fill").style.width = (doneCount / TOTAL * 100) + "%";
    $("prog-bar").setAttribute("aria-valuenow", doneCount);

    $("mini-done").textContent = doneCount;
    $("mini-left").textContent = "남은 " + (TOTAL - doneCount) + "컷";
    $("mini-pct").textContent = pct + "%";
    $("mini-fill").style.width = (doneCount / TOTAL * 100) + "%";
    $("mini-bar").setAttribute("aria-valuenow", doneCount);
    $("tb-badge").textContent = doneCount + "/" + TOTAL;

    D.groups.forEach(function (g) {
      var list = D.cuts.filter(function (c) { return c.group === g.key; });
      var d = list.filter(function (c) { return !!state.done[c.id]; }).length;
      list.forEach(function (c) {
        var cell = cellEls[c.id];
        if (cell) {
          var on = !!state.done[c.id];
          cell.classList.toggle("on", on);
          cell.setAttribute("aria-label", c.id + (on ? " 완료, " : " 미완료, ") + "눌러서 해당 컷으로 이동");
        }
      });
      var cr = document.querySelector('[data-cr="' + g.key + '"]');
      if (cr) cr.textContent = d;
      var crl = document.querySelector('[data-crl="' + g.key + '"]');
      if (crl) crl.textContent = d === list.length ? "완료" : "남은 " + (list.length - d);
      var gEl = document.querySelector('.group[data-g="' + g.key + '"]');
      if (gEl) {
        var gc = gEl.querySelector("[data-gcount]");
        if (gc) gc.textContent = d + "/" + list.length;
        var bar = gEl.querySelector(".g-bar i");
        if (bar) bar.style.width = (list.length ? d / list.length * 100 : 0) + "%";
      }
    });

    D.outfits.forEach(function (o) {
      var list = D.cuts.filter(function (c) { return c.outfit === o.key; });
      var d = list.filter(function (c) { return !!state.done[c.id]; }).length;
      var seg = document.querySelector('[data-seg="' + o.key + '"] .seg-fill');
      if (seg) seg.style.width = (list.length ? d / list.length * 100 : 0) + "%";
      var lg = document.querySelector('[data-lg="' + o.key + '"]');
      if (lg) lg.textContent = d;
    });

    updateFacetCounts();
  }

  /* ---------- faceted filter counts ---------- */
  function passStatus(c, status) {
    var isDone = !!state.done[c.id];
    return status === "all" || (status === "todo" && !isDone) || (status === "done" && isDone);
  }

  function updateFacetCounts() {
    // place chips: count cuts matching outfit + status (ignoring place)
    var placeAll = D.cuts.filter(function (c) {
      return (state.outfit === "all" || c.outfit === state.outfit) && passStatus(c, state.status);
    }).length;
    setCount('place', 'all', placeAll);
    D.groups.forEach(function (g) {
      var n = D.cuts.filter(function (c) {
        return c.group === g.key && (state.outfit === "all" || c.outfit === state.outfit) && passStatus(c, state.status);
      }).length;
      setCount('place', g.key, n);
    });

    // outfit chips: count cuts matching place + status (ignoring outfit)
    var outfitAll = D.cuts.filter(function (c) {
      return (state.place === "all" || c.group === state.place) && passStatus(c, state.status);
    }).length;
    setCount('outfit', 'all', outfitAll);
    D.outfits.forEach(function (o) {
      var n = D.cuts.filter(function (c) {
        return c.outfit === o.key && (state.place === "all" || c.group === state.place) && passStatus(c, state.status);
      }).length;
      setCount('outfit', o.key, n);
    });

    // status buttons: count cuts matching place + outfit
    var base = D.cuts.filter(function (c) {
      return (state.place === "all" || c.group === state.place) && (state.outfit === "all" || c.outfit === state.outfit);
    });
    var doneBase = base.filter(function (c) { return !!state.done[c.id]; }).length;
    setStatusCount("all", base.length);
    setStatusCount("todo", base.length - doneBase);
    setStatusCount("done", doneBase);
  }

  function setCount(f, val, n) {
    var el = document.querySelector('.chip[data-f="' + f + '"][data-val="' + val + '"] .n');
    if (el) el.textContent = n;
  }
  function setStatusCount(k, n) {
    var el = document.querySelector('[data-sc="' + k + '"]');
    if (el) el.textContent = n;
  }

  /* ---------- filters ---------- */
  function applyFilters() {
    var visible = 0;
    qsa(".cut").forEach(function (card) {
      var c = cutById[card.dataset.id];
      if (!c) return;
      var isDone = !!state.done[c.id];
      var ok = (state.place === "all" || c.group === state.place) &&
               (state.outfit === "all" || c.outfit === state.outfit) &&
               (state.status === "all" || (state.status === "todo" && !isDone) || (state.status === "done" && isDone));
      card.hidden = !ok;
      if (ok) visible++;
    });
    qsa(".group").forEach(function (g) {
      var n = qsa(".cut", g).filter(function (c) { return !c.hidden; }).length;
      g.hidden = n === 0;
    });
    var empty = $("empty");
    if (empty) empty.hidden = visible !== 0;
  }

  function syncPressed() {
    qsa(".chip").forEach(function (b) {
      b.setAttribute("aria-pressed", state[b.dataset.f] === b.dataset.val ? "true" : "false");
    });
    qsa(".sbtn").forEach(function (b) {
      b.setAttribute("aria-pressed", state.status === b.dataset.val ? "true" : "false");
    });
  }

  /* ---------- tabs ---------- */
  function setView(v, skipScroll) {
    if (VIEWS.indexOf(v) < 0) v = "shoot";
    state.view = v;
    VIEWS.forEach(function (k) { $("view-" + k).hidden = (k !== v); });
    qsa(".tab").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.tab === v ? "true" : "false"); });
    try { localStorage.setItem(LS.view, v); } catch (e) {}
    if (!skipScroll) window.scrollTo(0, 0);
  }

  /* ---------- done toggle → next cut + undo ---------- */
  function toggleDone(card) {
    var id = card.dataset.id;
    if (!cutById[id]) return;
    var now = !state.done[id];
    if (now) state.done[id] = true; else delete state.done[id];
    var saved = saveObj(LS.done, state.done);
    applyDoneCard(card, now);
    if (now && navigator.vibrate) { try { navigator.vibrate(8); } catch (e) {} }
    updateProgress();
    applyFilters();

    if (!saved) {
      toast("저장 실패 — 이 브라우저에 기록되지 않았어요", { duration: 3200 });
      return;
    }
    if (!now) {
      toast(id + " 완료 해제", { duration: 1800 });
      return;
    }

    // 다음 미완료 컷 찾기 (현재 필터에서 보이는 카드 기준, DOM 순서)
    var vis = qsa(".cut").filter(function (el) { return !el.hidden; });
    var idx = vis.indexOf(card);
    var next = null;
    if (idx >= 0) {
      for (var i = idx + 1; i < vis.length; i++) { if (!state.done[vis[i].dataset.id]) { next = vis[i]; break; } }
      if (!next) for (var j = 0; j < idx; j++) { if (!state.done[vis[j].dataset.id]) { next = vis[j]; break; } }
    } else {
      for (var k = 0; k < vis.length; k++) { if (!state.done[vis[k].dataset.id]) { next = vis[k]; break; } }
    }
    if (next) {
      scrollFlash(next);
      toast(id + " 완료 · 다음 " + next.dataset.id, {
        actionLabel: "실행 취소",
        onAction: function () { undoDone(id); },
        duration: 5000
      });
    } else {
      toast(id + " 완료 · 이 필터에 남은 컷 없음", {
        actionLabel: "실행 취소",
        onAction: function () { undoDone(id); },
        duration: 5000
      });
    }
  }

  function undoDone(id) {
    delete state.done[id];
    saveObj(LS.done, state.done);
    var el = findCutEl(id);
    applyDoneCard(el, false);
    updateProgress();
    applyFilters();
    toast(id + " 완료를 되돌렸어요");
  }

  function scrollFlash(el) {
    try { el.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { el.scrollIntoView(); }
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
    setTimeout(function () { el.classList.remove("flash"); }, 1500);
  }

  function jumpToCut(id) {
    state.place = "all"; state.outfit = "all"; state.status = "all";
    syncPressed();
    applyFilters();
    setView("shoot");
    requestAnimationFrame(function () {
      var el = findCutEl(id);
      if (el) scrollFlash(el);
    });
  }

  /* ---------- lightbox (dialog) ---------- */
  function openLightbox(zoneKey, cutId) {
    var z = zoneByKey[zoneKey];
    if (!z) return;
    var clip = cutId ? CLIPS[cutId] : null;
    var img = $("lb-img"), vid = $("lb-video"), cap = $("lb-cap");
    lastFocus = document.activeElement;

    if (clip && clip.video) {
      img.hidden = true; img.removeAttribute("src");
      vid.hidden = false;
      if (vid.dataset.src !== clip.video) {
        vid.dataset.src = clip.video;
        if (clip.poster) vid.setAttribute("poster", clip.poster); else vid.removeAttribute("poster");
        vid.muted = true;
        vid.src = clip.video;
        vid.load();
      }
      var c = cutById[cutId];
      var sub = (c ? c.costume + " · " + c.place : "") + " · 4초 샘플 (탭해서 재생)";
      cap.innerHTML = "<span>" + esc(cutId) + " 샘플 영상</span><small>" + esc(sub) + "</small>";
      try { var pr = vid.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
    } else {
      vid.hidden = true;
      try { vid.pause(); } catch (e) {}
      img.hidden = false;
      img.src = z.img;
      img.alt = z.title + " 레퍼런스";
      var sub2 = z.sub || "";
      if (z.cuts) sub2 = (sub2 ? sub2 + " · " : "") + "컷 " + z.cuts.join(", ");
      if (z.real) sub2 += " · 실제 객실 사진";
      cap.innerHTML = "<span>" + esc(z.title) + "</span><small>" + esc(sub2) + "</small>";
    }
    if (!lbDialog.open) {
      if (typeof lbDialog.showModal === "function") lbDialog.showModal();
      else lbDialog.setAttribute("open", "");
    }
  }

  function closeLightbox() {
    if (lbDialog.open && typeof lbDialog.close === "function") lbDialog.close();
    else { lbDialog.removeAttribute("open"); cleanupLightbox(); }
  }

  function cleanupLightbox() {
    var vid = $("lb-video");
    try { vid.pause(); } catch (e) {}
    $("lb-img").removeAttribute("src");
    if (lastFocus && typeof lastFocus.focus === "function") { try { lastFocus.focus(); } catch (e) {} }
    lastFocus = null;
  }

  var lbDialog = null;

  /* ---------- copy checklist ---------- */
  function buildChecklist() {
    var doneCount = D.cuts.filter(function (c) { return !!state.done[c.id]; }).length;
    var out = [];
    out.push("다무통 텐헤드 마사지기 · 제주 촬영 콘티 " + TOTAL + "컷");
    out.push("진행: 완료 " + doneCount + "/" + TOTAL + "컷");
    out.push("");
    out.push("■ 촬영 일정");
    D.schedule.forEach(function (s) {
      out.push(s.step + " " + s.when + " (" + s.until + ") · " + s.where + " · " + s.count + "컷 — " + s.note);
    });
    out.push("※ " + D.notice);
    out.push("");
    out.push("■ 공통 촬영 세팅");
    out.push(D.settings.map(function (s) { return s.label; }).join(" · "));
    out.push("");
    out.push("■ 소품 체크리스트");
    propKeys.forEach(function (k) {
      var b = D.props[k];
      out.push("[" + b.title + "]");
      b.items.forEach(function (it, i) {
        out.push((state.props[k + ":" + i] ? "[x] " : "[ ] ") + it);
      });
    });
    out.push("");
    D.groups.forEach(function (g) {
      var list = D.cuts.filter(function (c) { return c.group === g.key; });
      out.push("■ " + g.label + " (" + list.length + "컷) — " + g.when);
      list.forEach(function (c) {
        out.push((state.done[c.id] ? "[x] " : "[ ] ") + c.id + "  (" + c.costume + " / " + c.time + ")");
        out.push("     장소·소품: " + c.place + ", " + c.props);
        out.push("     대사: \"" + c.line + "\"");
        out.push("     행동: " + c.act);
        out.push("     구도: " + c.frame);
        if (c.moved) out.push("     (원문 시간대: " + c.timeRaw + ")");
        out.push("");
      });
    });
    return out.join("\n").trim();
  }

  function copyText(text) {
    return new Promise(function (resolve) {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, function () { resolve(legacyCopy(text)); });
      } else {
        resolve(legacyCopy(text));
      }
    });
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  /* ---------- toast (with optional action) ---------- */
  var toastTimer = null, toastAction = null;
  function toast(msg, opts) {
    opts = opts || {};
    var t = $("toast"), m = $("toast-msg"), a = $("toast-act");
    m.textContent = msg;
    if (opts.actionLabel) {
      a.hidden = false;
      a.textContent = opts.actionLabel;
      toastAction = opts.onAction || null;
    } else {
      a.hidden = true;
      a.textContent = "";
      toastAction = null;
    }
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); toastAction = null; }, opts.duration || 2400);
  }

  /* ---------- video (prep) ---------- */
  function bindVideo() {
    var btn = $("video-play"), v = $("ref-video");
    if (!btn || !v) return;
    btn.addEventListener("click", function () {
      if (!v.getAttribute("src")) { v.src = v.dataset.src; v.load(); }
      btn.hidden = true;
      try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    });
  }

  /* ---------- events ---------- */
  function bind() {
    document.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;

      var chip = t.closest(".chip");
      if (chip) {
        state[chip.dataset.f] = chip.dataset.val;
        syncPressed();
        updateFacetCounts();
        applyFilters();
        return;
      }
      var sbtn = t.closest(".sbtn");
      if (sbtn) {
        state.status = sbtn.dataset.val;
        syncPressed();
        updateFacetCounts();
        applyFilters();
        return;
      }
      var tabBtn = t.closest(".tab");
      if (tabBtn) {
        setView(tabBtn.dataset.tab);
        return;
      }
      var cell = t.closest(".cell");
      if (cell) {
        jumpToCut(cell.dataset.cid);
        return;
      }
      var crHead = t.closest(".cr-head");
      if (crHead) {
        state.place = crHead.dataset.place;
        state.outfit = "all"; state.status = "all";
        syncPressed();
        applyFilters();
        setView("shoot");
        return;
      }
      var doneBtn = t.closest(".done-btn");
      if (doneBtn) {
        var card = doneBtn.closest(".cut");
        if (card) toggleDone(card);
        return;
      }
      var mediaBtn = t.closest(".cut-media");
      if (mediaBtn) {
        openLightbox(mediaBtn.dataset.zone, mediaBtn.dataset.cut);
        return;
      }
      var zoneBtn = t.closest(".zone");
      if (zoneBtn) {
        openLightbox(zoneBtn.dataset.zone, null);
        return;
      }
      if (t.id === "lb-close" || t === $("lb-inner") || t === lbDialog) {
        closeLightbox();
        return;
      }
      if (t.id === "reset-done") {
        if (window.confirm("촬영 완료 체크를 모두 지울까요?")) {
          state.done = {};
          var ok = saveObj(LS.done, state.done);
          qsa(".cut").forEach(function (card) { applyDoneCard(card, false); });
          updateProgress();
          applyFilters();
          toast(ok ? "완료 체크를 초기화했어요" : "초기화했지만 저장에는 실패했어요", { duration: 2400 });
        }
        return;
      }
      var copyBtn = t.closest(".js-copy");
      if (copyBtn) {
        copyText(buildChecklist()).then(function (ok) {
          toast(ok ? "29컷 체크리스트를 복사했어요" : "복사에 실패했어요 — 길게 눌러 선택해 주세요", { duration: 2400 });
        });
        return;
      }
      if (t.id === "toast-act") {
        if (toastAction) {
          var fn = toastAction;
          toastAction = null;
          $("toast").classList.remove("show");
          fn();
        }
        return;
      }
    });

    document.addEventListener("change", function (ev) {
      var t = ev.target;
      if (t && t.matches && t.matches("input[data-pk]")) {
        var key = t.dataset.pk;
        if (t.checked) state.props[key] = true; else delete state.props[key];
        var ok = saveObj(LS.props, state.props);
        updatePropsUI();
        if (!ok) toast("소품 체크 저장에 실패했어요", { duration: 2600 });
      }
    });

    if (lbDialog) {
      lbDialog.addEventListener("close", cleanupLightbox);
      lbDialog.addEventListener("cancel", function (ev) { ev.preventDefault(); closeLightbox(); });
    }
  }

  /* ---------- clips (assets/clips/clips.js → window.SHOOT_CLIPS) ---------- */
  function loadClips() {
    var j = window.SHOOT_CLIPS;
    if (!j) return;
    var m = j.clips || j;
    if (m && typeof m === "object") {
      Object.keys(m).forEach(function (id) {
        var v = m[id];
        if (v && typeof v === "object" && v.video) {
          CLIPS[id] = { video: v.video, poster: v.poster || "" };
        }
      });
    }
  }

  /* ---------- init ---------- */
  function init() {
    loadClips();
    lbDialog = $("lightbox");
    renderNotice();
    renderSchedule();
    renderProgressShell();
    renderSettings();
    renderProps();
    renderZones();
    renderFilters();
    renderCards();
    bind();
    bindVideo();
    updatePropsUI();
    updateProgress();
    syncPressed();
    applyFilters();
    setView(state.view, true);
  }

  init();
})();
