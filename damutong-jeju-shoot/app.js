/* 다무통 제주 촬영 콘티 · 29컷 — 화면 로직 (v3: 집중 모드 · 세부 테이크 · 추천 순서 · 대사/후시녹음) */
(function () {
  "use strict";

  var D = window.SHOOT;
  var TAKES = window.SHOOT_TAKES || {};
  var SESSIONS = window.SHOOT_SESSIONS || [];
  var VOICE_ORDER = window.SHOOT_VOICE_ORDER || [];
  var VO = window.SHOOT_VO || { plans: [], entries: [] };
  var FRAMES = window.SHOOT_FRAMES || {};
  var MIN_SEC = window.SHOOT_MIN_SEC || {};
  var PREP = window.SHOOT_PREP || [];
  var AFTER = window.SHOOT_AFTER || [];
  var DRIVE = D.drive || null;
  var TOTAL = D.cuts.length;
  var VIEWS = ["shoot", "status", "prep", "vo"];
  var LS = {
    done: "damutong-jeju-shoot/v1/done",
    props: "damutong-jeju-shoot/v1/props",
    view: "damutong-jeju-shoot/v1/view",
    session: "damutong-jeju-shoot/v2/session",
    takes: "damutong-jeju-shoot/v2/takes",
    voice: "damutong-jeju-shoot/v2/voice",
    prep: "damutong-jeju-shoot/v2/prep",
    vo: "damutong-jeju-shoot/v3/vo"
  };

  var groupByKey = {}, outfitByKey = {}, zoneByKey = {}, cutById = {};
  D.groups.forEach(function (g) { groupByKey[g.key] = g; });
  D.outfits.forEach(function (o) { outfitByKey[o.key] = o; });
  D.zones.forEach(function (z) { zoneByKey[z.key] = z; });
  D.cuts.forEach(function (c) { cutById[c.id] = c; });

  var CLIPS = {};

  /* ---------- storage helpers ---------- */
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
  function loadSession() {
    var s = loadObj(LS.session);
    return {
      order: s.order === "group" ? "group" : "queue",
      mode: s.mode === "focus" ? "focus" : "list",
      activeCutId: typeof s.activeCutId === "string" ? s.activeCutId : "",
      place: (s.place && (s.place === "all" || groupByKey[s.place])) ? s.place : "all",
      outfit: (s.outfit && (s.outfit === "all" || outfitByKey[s.outfit])) ? s.outfit : "all",
      status: (s.status === "todo" || s.status === "done") ? s.status : "all",
      sdSize: (typeof s.sdSize === "number" && s.sdSize >= 24 && s.sdSize <= 44) ? s.sdSize : 28
    };
  }
  function saveSession() { return saveObj(LS.session, session); }
  function loadVo() {
    var v = loadObj(LS.vo);
    return {
      plan: v.plan === "10" ? "10" : "3",
      mode: v.mode === "prompt" ? "prompt" : "script",
      scriptSize: (typeof v.scriptSize === "number" && v.scriptSize >= 18 && v.scriptSize <= 40) ? Math.round(v.scriptSize) : 22,
      promptSize: (typeof v.promptSize === "number" && v.promptSize >= 22 && v.promptSize <= 52) ? Math.round(v.promptSize) : 28,
      theme: v.theme === "light" ? "light" : "dark",
      done: (v.done && typeof v.done === "object") ? v.done : {},
      cur: typeof v.cur === "string" ? v.cur : ""
    };
  }

  var session = loadSession();
  var state = {
    view: loadView(),
    done: loadObj(LS.done),
    props: loadObj(LS.props),
    takes: loadObj(LS.takes),
    voice: loadObj(LS.voice),
    prep: loadObj(LS.prep),
    vo: loadVo()
  };

  var cellEls = {};
  var lastFocus = null;
  var lbDialog = null, sdDialog = null, sdCutId = null;
  var scrollMemo = { shoot: 0, status: 0, prep: 0, vo: 0 };
  var timerId = null, timerEnd = 0, timerSec = 0;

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

  function getSequence() {
    if (session.order === "queue" && SESSIONS.length) {
      var ids = [];
      SESSIONS.forEach(function (s) {
        s.groups.forEach(function (g) {
          g.ids.forEach(function (id) { if (cutById[id]) ids.push(id); });
        });
      });
      if (ids.length === TOTAL) return ids;
    }
    return D.cuts.map(function (c) { return c.id; });
  }
  function getVoiceOrder() {
    var ids = VOICE_ORDER.filter(function (id) { return !!cutById[id]; });
    return ids.length === TOTAL ? ids : D.cuts.map(function (c) { return c.id; });
  }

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

  /* ---------- status view: progress tile ---------- */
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

  /* ---------- prep view ---------- */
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
      if (el) { el.textContent = d + "/" + items.length; el.classList.toggle("full", d === items.length); }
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
    var placeChips = [chipHTML("place", "all", "전체", "var(--em)", session.place === "all")];
    D.groups.forEach(function (g) {
      placeChips.push(chipHTML("place", g.key, g.short, g.color, session.place === g.key));
    });
    $("f-place").innerHTML = placeChips.join("");

    var outfitChips = [chipHTML("outfit", "all", "전체", "var(--em)", session.outfit === "all")];
    D.outfits.forEach(function (o) {
      outfitChips.push(chipHTML("outfit", o.key, o.label, o.color, session.outfit === o.key));
    });
    $("f-outfit").innerHTML = outfitChips.join("");

    $("f-status").innerHTML =
      '<button class="sbtn" type="button" data-f="status" data-val="all" aria-pressed="true">전체<span class="n" data-sc="all">' + TOTAL + '</span></button>' +
      '<button class="sbtn" type="button" data-f="status" data-val="todo" aria-pressed="false">남은 컷<span class="n" data-sc="todo">' + TOTAL + '</span></button>' +
      '<button class="sbtn" type="button" data-f="status" data-val="done" aria-pressed="false">완료<span class="n" data-sc="done">0</span></button>';
  }

  function syncOrderUI() {
    qsa(".seg2-btn").forEach(function (b) {
      b.setAttribute("aria-pressed", b.dataset.order === session.order ? "true" : "false");
    });
  }

  /* ---------- takes ---------- */
  function syncTakeUI(cutId) {
    var list = TAKES[cutId];
    if (!list) return;
    var t = state.takes[cutId] || {};
    var d = 0;
    list.forEach(function (x) { if (t[x.id]) d++; });
    qsa(".takes").forEach(function (el) {
      if (el.dataset.cut !== cutId) return;
      var b = el.querySelector("[data-tk]");
      if (b) b.textContent = d + "/" + list.length;
      qsa("input[data-take-id]", el).forEach(function (inp) {
        inp.checked = !!t[inp.dataset.takeId];
      });
    });
    qsa("[data-sb]").forEach(function (el) {
      if (el.dataset.sb !== cutId) return;
      qsa("[data-sb-take]", el).forEach(function (p) {
        p.classList.toggle("on", !!t[p.dataset.sbTake]);
      });
    });
  }

  function takeState(cutId) {
    var list = TAKES[cutId];
    if (!list) return null;
    var t = state.takes[cutId] || {};
    var d = list.filter(function (x) { return !!t[x.id]; }).length;
    return { done: d, total: list.length };
  }

  /* ---------- prep checklist (장소별 촬영 전 준비) ---------- */
  var prepTotal = PREP.reduce(function (a, s) { return a + s.items.length; }, 0);

  function renderPrepSessions() {
    if (!PREP.length || !$("prep-tile")) return;
    var cols = PREP.map(function (s) {
      var items = s.items.map(function (text, i) {
        var pk = s.id + ":" + i;
        return '<label class="pitem"><input type="checkbox" data-prep="' + pk + '"' + (state.prep[pk] ? " checked" : "") + '>' +
          '<span class="pbox" aria-hidden="true"></span><span class="ptext">' + esc(text) + '</span></label>';
      }).join("");
      return '<div class="pblock" data-pblock="' + s.id + '">' +
        '<div class="pblock-title" style="--c:' + s.color + '"><span class="pdot" aria-hidden="true"></span>' + esc(s.label) +
        '<span class="cnt" data-pc="' + s.id + '">0/' + s.items.length + '</span></div>' +
        '<div class="pitems">' + items + '</div></div>';
    }).join("");
    $("prep-tile").innerHTML =
      '<div class="tile-head"><div class="t-title">촬영 전 준비 체크</div>' +
      '<span class="badge" id="prep-badge">0 / ' + prepTotal + '</span></div>' +
      '<div class="prop-grid prop-grid-2">' + cols + '</div>' +
      '<p class="prog-note">준비가 덜 돼도 촬영 완료는 막지 않아요. 체크는 이 브라우저에 저장됩니다.</p>';
  }

  function updatePrepUI() {
    var doneAll = 0;
    PREP.forEach(function (s) {
      var d = 0;
      for (var i = 0; i < s.items.length; i++) { if (state.prep[s.id + ":" + i]) d++; }
      doneAll += d;
      var el = document.querySelector('[data-pc="' + s.id + '"]');
      if (el) { el.textContent = d + "/" + s.items.length; el.classList.toggle("full", d === s.items.length); }
    });
    var b = $("prep-badge");
    if (b) {
      b.textContent = doneAll + " / " + prepTotal;
      b.style.color = doneAll === prepTotal ? "#052318" : "";
      b.style.background = doneAll === prepTotal ? "var(--em)" : "";
    }
  }

  function renderAfter() {
    if (!$("after-tile") || !AFTER.length) return;
    $("after-tile").innerHTML = '<div class="tile-head"><div class="t-title">촬영 후 업로드</div><span class="badge">공통 세팅</span></div>' +
      '<ul class="after-list">' + AFTER.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join("") + '</ul>';
  }

  /* ---------- focus-mode countdown timer ---------- */
  function stopTimer(clearDisplay) {
    if (timerId) { clearInterval(timerId); timerId = null; }
    if (clearDisplay) {
      var el = document.querySelector("#focus-card [data-tm]");
      if (el) { el.textContent = "—"; el.classList.remove("ok"); }
    }
  }

  function startTimer(sec) {
    stopTimer(true);
    timerSec = sec;
    timerEnd = Date.now() + sec * 1000;
    var el = document.querySelector("#focus-card [data-tm]");
    if (!el) return;
    el.classList.remove("ok");
    el.textContent = sec + "초";
    timerId = setInterval(function () {
      var disp = document.querySelector("#focus-card [data-tm]");
      if (!disp) { stopTimer(false); return; }
      var remain = timerEnd - Date.now();
      if (remain <= 0) {
        clearInterval(timerId); timerId = null;
        disp.textContent = "✓ " + timerSec + "초 충족";
        disp.classList.add("ok");
        if (navigator.vibrate) { try { navigator.vibrate([30, 60, 30]); } catch (e) {} }
        toast(timerSec + "초 타이머 완료 — 다음 촬영으로", { duration: 2200 });
        return;
      }
      disp.textContent = Math.ceil(remain / 1000) + "초";
    }, 100);
  }

  /* ---------- Google Drive upload (폴더 바로가기 · 파일명 복사) ---------- */
  function driveFor(id) {
    if (!DRIVE || !DRIVE.folders) return null;
    var fc = (DRIVE.files || {})[id];
    if (!fc) return null;
    var plan = String(id).indexOf("10-") === 0 ? "10" : "3";
    var folder = DRIVE.folders[plan];
    if (!folder || !folder.url) return null;
    return { url: folder.url, folder: folder.name, file: fc };
  }

  function driveRowHTML(c) {
    var d = driveFor(c.id);
    if (!d) return "";
    return '<div class="cut-drive">' +
      '<div class="cd-info"><span class="cd-folder">' + esc(d.folder) + ' 폴더</span><code class="cd-file">' + esc(d.file) + '</code></div>' +
      '<div class="cd-btns">' +
        '<a class="drv-btn" href="' + escAttr(d.url) + '" target="_blank" rel="noopener" aria-label="' + escAttr(c.id + " · 드라이브 " + d.folder + " 폴더 열기") + '"><span aria-hidden="true">📁</span> 드라이브 열기</a>' +
        '<button class="fn-btn" type="button" data-filename="' + escAttr(d.file) + '" aria-label="' + escAttr(d.file + " 파일명 복사") + '"><span aria-hidden="true">📋</span> 파일명 복사</button>' +
      '</div>' +
    '</div>';
  }

  function renderDrive() {
    if (!DRIVE) return;
    var folders = DRIVE.folders || {};
    var chip = $("drive-chip");
    if (chip && DRIVE.root && DRIVE.root.url) chip.href = DRIVE.root.url;
    var sd = $("sd-drive");
    if (sd && folders.voice && folders.voice.url) sd.href = folders.voice.url;
    var tile = $("drive-tile");
    if (!tile) return;
    var items = [];
    if (DRIVE.root && DRIVE.root.url) items.push({ cls: " root", name: "루트", sub: "전체", url: DRIVE.root.url });
    if (folders["3"] && folders["3"].url) items.push({ cls: "", name: folders["3"].name, sub: "3-1 ~ 3-14", url: folders["3"].url });
    if (folders["10"] && folders["10"].url) items.push({ cls: "", name: folders["10"].name, sub: "10-1 ~ 10-12", url: folders["10"].url });
    if (folders.voice && folders.voice.url) items.push({ cls: "", name: folders.voice.name, sub: "대사 녹음", url: folders.voice.url });
    tile.innerHTML =
      '<div class="tile-head"><div class="t-title"><span aria-hidden="true">📁</span> Google Drive 업로드</div><span class="badge">비공개</span></div>' +
      '<div class="drive-grid">' + items.map(function (it) {
        return '<a class="drv-card' + it.cls + '" href="' + escAttr(it.url) + '" target="_blank" rel="noopener" aria-label="' + escAttr(it.name + " 드라이브 폴더 열기") + '">' +
          '<span class="dc-name">' + esc(it.name) + '</span><span class="dc-sub">' + esc(it.sub) + '</span></a>';
      }).join("") + '</div>' +
      '<p class="drive-tip"><span class="tip-ico" aria-hidden="true">💡</span>' + esc(DRIVE.tip || "") + '</p>' +
      '<p class="drive-note">컷 카드의 <b>파일명 복사</b> 버튼으로 저장 이름을 그대로 복사해요 · 예: <span class="nw">3-11(2).mp4</span></p>';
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

  function minSecInfo(c) {
    var m = MIN_SEC[c.id];
    if (m) return { min: m.minSec, label: m.label };
    var t = TAKES[c.id];
    if (t && t.length && t[0].minSec) return { min: t[0].minSec, label: t[0].label };
    return null;
  }

  /* 9:16 구도 도식 SVG (viewBox 90x160) */
  function frameSVG(p) {
    var t = p.type || "medium";
    var Em = "#34d399", Sl = "#94a3b8", Am = "#fbbf24";
    var g = '<rect x="1" y="1" width="88" height="158" rx="10" fill="#0a1016" stroke="rgba(255,255,255,.14)"/>' +
      '<g stroke="rgba(255,255,255,.08)" stroke-width="1">' +
        '<line x1="30" y1="2" x2="30" y2="158"/><line x1="60" y1="2" x2="60" y2="158"/>' +
        '<line x1="2" y1="53.3" x2="88" y2="53.3"/><line x1="2" y1="106.7" x2="88" y2="106.7"/>' +
      '</g>';
    var shape = "";
    if (t === "wide") {
      shape = '<circle cx="45" cy="36" r="8" fill="none" stroke="' + Sl + '" stroke-width="2.4"/>' +
        '<rect x="33" y="48" width="24" height="62" rx="10" fill="none" stroke="' + Sl + '" stroke-width="2.4"/>' +
        '<line x1="39" y1="112" x2="39" y2="150" stroke="' + Sl + '" stroke-width="2.4" stroke-linecap="round"/>' +
        '<line x1="51" y1="112" x2="51" y2="150" stroke="' + Sl + '" stroke-width="2.4" stroke-linecap="round"/>' +
        '<rect x="35" y="92" width="20" height="9" rx="3" fill="' + Em + '"/>';
    } else if (t === "medium") {
      shape = '<circle cx="45" cy="56" r="11" fill="none" stroke="' + Sl + '" stroke-width="2.4"/>' +
        '<rect x="20" y="70" width="50" height="82" rx="16" fill="none" stroke="' + Sl + '" stroke-width="2.4"/>' +
        '<rect x="29" y="108" width="32" height="12" rx="4" fill="' + Em + '"/>';
    } else if (t === "macro") {
      shape = '<rect x="13" y="44" width="64" height="56" rx="14" fill="' + hexA(Em, .14) + '" stroke="' + Em + '" stroke-width="2.2"/>' +
        '<circle cx="28" cy="112" r="5" fill="' + Em + '"/><circle cx="41" cy="112" r="5" fill="' + Em + '"/><circle cx="54" cy="112" r="5" fill="' + Em + '"/><circle cx="66" cy="112" r="5" fill="' + Em + '"/>' +
        '<line x1="8" y1="52" x2="8" y2="60" stroke="' + Am + '" stroke-width="2"/><line x1="8" y1="84" x2="8" y2="92" stroke="' + Am + '" stroke-width="2"/>' +
        '<line x1="82" y1="52" x2="82" y2="60" stroke="' + Am + '" stroke-width="2"/><line x1="82" y1="84" x2="82" y2="92" stroke="' + Am + '" stroke-width="2"/>';
    } else if (t === "high") {
      shape = '<rect x="10" y="64" width="70" height="66" rx="8" fill="none" stroke="' + Sl + '" stroke-width="2.2"/>' +
        '<circle cx="34" cy="96" r="17" fill="' + hexA(Em, .16) + '" stroke="' + Em + '" stroke-width="2.2"/>' +
        '<rect x="58" y="80" width="14" height="20" rx="3" fill="none" stroke="' + Sl + '" stroke-width="2"/>';
    } else if (t === "cta") {
      shape = '<rect x="28" y="46" width="34" height="40" rx="9" fill="' + hexA(Em, .18) + '" stroke="' + Em + '" stroke-width="2.2"/>' +
        '<rect x="12" y="106" width="66" height="42" rx="8" fill="' + hexA(Am, .12) + '" stroke="' + Am + '" stroke-width="2" stroke-dasharray="5 4"/>' +
        '<path d="M45 100 L45 120 M38 113 L45 120 L52 113" fill="none" stroke="' + Am + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>';
    } else if (t === "splitHalf") {
      shape = '<circle cx="45" cy="60" r="10" fill="none" stroke="' + Sl + '" stroke-width="2.2"/>' +
        '<rect x="26" y="74" width="38" height="64" rx="12" fill="none" stroke="' + Sl + '" stroke-width="2.2"/>' +
        '<rect x="33" y="102" width="24" height="10" rx="3" fill="' + Em + '"/>';
    }
    return '<svg viewBox="0 0 90 160" aria-hidden="true" focusable="false">' + g + shape + '</svg>';
  }

  function renderStoryboard(c, big) {
    var f = FRAMES[c.id];
    if (!f) return "";
    var panels = f.panels || [{ type: f.type, label: f.label }];
    var t = state.takes[c.id] || {};
    var html = panels.map(function (p, i) {
      var on = p.takeId && t[p.takeId];
      return '<div class="sb-p' + (on ? " on" : "") + (f.type === "split" ? " half" : "") + '"' +
        (p.takeId ? ' data-sb-take="' + escAttr(p.takeId) + '"' : "") + '>' +
        '<div class="sb-svg">' + frameSVG(p) + '</div>' +
        '<span class="sb-l">' + (panels.length > 1 ? (i + 1) + ". " : "") + esc(p.label || "") + '</span></div>';
    }).join("");
    var note = f.editLayout === "quad" ? '<div class="sb-note">4분할은 편집용 배치 · 촬영은 1회</div>' : "";
    return '<div class="sb' + (big ? " big" : "") + '" data-sb="' + escAttr(c.id) + '">' + html + '</div>' + note;
  }

  function timerHTML(c) {
    var info = minSecInfo(c);
    if (!info) return "";
    var takes = TAKES[c.id];
    var curLabel = info.label || "";
    if (takes) {
      var t = state.takes[c.id] || {};
      var next = null;
      for (var i = 0; i < takes.length; i++) { if (!t[takes[i].id]) { next = takes[i]; break; } }
      curLabel = next ? next.label : "모든 테이크 체크됨";
    }
    var rec = info.min + 4;
    return '<div class="timer" data-timer>' +
      '<div class="timer-info"><b>최소 ' + info.min + '초+</b>' +
      '<span>' + (takes ? "테이크마다 · " : "") + '권장 전체 녹화 ' + rec + '초 (시작·끝 2초 여유 포함)</span>' +
      '<em>' + (takes ? "현재 테이크: " : "") + esc(curLabel) + '</em></div>' +
      '<div class="timer-ctl">' +
        '<button class="tm-btn" type="button" data-sec="' + info.min + '">' + info.min + '초</button>' +
        '<button class="tm-btn" type="button" data-sec="10">10초</button>' +
        '<span class="tm-disp" data-tm>—</span>' +
      '</div></div>';
  }

  function takesHTML(c) {
    var list = TAKES[c.id];
    if (!list || !list.length) return "";
    var rows = list.map(function (t) {
      return '<label class="take"><input type="checkbox" data-take="' + escAttr(c.id + ":" + t.id) + '" data-take-id="' + escAttr(t.id) + '">' +
        '<span class="pbox" aria-hidden="true"></span><span class="ttext">' + esc(t.label) + '</span>' +
        (t.minSec ? '<span class="tsec">' + t.minSec + '초+</span>' : "") + '</label>';
    }).join("");
    return '<div class="takes" data-cut="' + escAttr(c.id) + '">' +
      '<div class="takes-head"><span>세부 테이크</span><b data-tk>0/' + list.length + '</b></div>' + rows + '</div>';
  }

  function listCardHTML(c) {
    var g = groupByKey[c.group];
    var oc = outfitByKey[c.outfit];
    var media = mediaFor(c);
    var info = minSecInfo(c);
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
            '<button class="btn-script" type="button" data-script="' + escAttr(c.id) + '" aria-label="' + escAttr(c.id) + ' 대사 크게 보기 · 후시녹음"><span aria-hidden="true">🔍</span> 대사 크게</button>' +
          '</div>' +
          '<div class="cut-loc">📍 ' + esc(c.place) + '</div>' +
          '<div class="row"><span class="tag time">⏱ ' + esc(c.time) + '</span></div>' +
          '<div class="row"><span class="chip-frame">🎥 ' + esc(c.frame) + '</span>' +
            (info ? '<span class="tag minsec">⏱ 최소 ' + info.min + '초+</span>' : "") + '</div>' +
        '</div>' +
      '</div>' +
      '<blockquote class="line">“' + esc(c.line) + '”</blockquote>' +
      renderStoryboard(c, false) +
      '<p class="act">' + act + '</p>' +
      takesHTML(c) +
      '<div class="props-line"><span class="pl-label">소품</span>' + esc(c.props) + '</div>' +
      (c.moved ? '<div class="moved-note">↺ 원래 시간대 ' + esc(c.timeRaw) + ' → ' + esc(c.time) + '로 변경</div>' : "") +
      driveRowHTML(c) +
      '<button class="done-btn" type="button" aria-pressed="false" aria-label="' + escAttr(c.id) + ' 촬영 완료"><span class="done-ico" aria-hidden="true"></span><span class="done-txt">촬영 완료</span></button>' +
    '</article>';
  }

  function focusCardHTML(c) {
    var g = groupByKey[c.group];
    var oc = outfitByKey[c.outfit];
    var media = mediaFor(c);
    var info = minSecInfo(c);
    var act = esc(c.act).replace(/ → /g, ' <span class="ar">→</span> ');
    return '<article class="cut big" data-id="' + escAttr(c.id) + '" data-group="' + c.group + '" data-outfit="' + c.outfit +
      '" style="--c:' + g.color + '">' +
      '<div class="cut-top">' +
        '<span class="cut-id">' + esc(c.id) + '</span>' +
        '<span class="tag outfit" style="color:' + oc.color + ';background:' + hexA(oc.color, .12) + ';border-color:' + hexA(oc.color, .38) + '">' + esc(c.costume) + '</span>' +
        '<button class="btn-script" type="button" data-script="' + escAttr(c.id) + '" aria-label="' + escAttr(c.id) + ' 대사 크게 보기 · 후시녹음"><span aria-hidden="true">🔍</span> 대사 크게</button>' +
      '</div>' +
      '<blockquote class="line">“' + esc(c.line) + '”</blockquote>' +
      '<div class="sb-row">' +
        '<button class="cut-media" type="button" data-zone="' + c.zone + '" data-cut="' + escAttr(c.id) + '" aria-label="' + escAttr(c.id) + (media.hasClip ? " 샘플 영상 보기" : " 레퍼런스 이미지 크게 보기") + '">' +
          '<img src="' + media.thumb + '" alt="" loading="lazy" decoding="async" width="300" height="533">' +
          (media.hasClip ? '<span class="play-badge">▶ 샘플</span>' : "") +
        '</button>' +
        renderStoryboard(c, true) +
      '</div>' +
      '<div class="cut-loc">📍 ' + esc(c.place) + '</div>' +
      '<div class="row"><span class="tag time">⏱ ' + esc(c.time) + '</span><span class="chip-frame">🎥 ' + esc(c.frame) + '</span>' +
        (info ? '<span class="tag minsec">⏱ 최소 ' + info.min + '초+</span>' : "") + '</div>' +
      '<p class="act">' + act + '</p>' +
      timerHTML(c) +
      takesHTML(c) +
      '<div class="props-line"><span class="pl-label">소품</span>' + esc(c.props) + '</div>' +
      (c.moved ? '<div class="moved-note">↺ 원래 시간대 ' + esc(c.timeRaw) + ' → ' + esc(c.time) + '로 변경</div>' : "") +
      driveRowHTML(c) +
      '<button class="done-btn" type="button" aria-pressed="false" aria-label="' + escAttr(c.id) + ' 촬영 완료"><span class="done-ico" aria-hidden="true"></span><span class="done-txt">촬영 완료</span></button>' +
    '</article>';
  }

  function cardHTML(c, big) {
    return big ? focusCardHTML(c) : listCardHTML(c);
  }

  function renderCards() {
    var html = "";
    if (session.order === "queue" && SESSIONS.length) {
      html = SESSIONS.map(function (s) {
        var ids = [];
        s.groups.forEach(function (g) { g.ids.forEach(function (id) { if (cutById[id]) ids.push(id); }); });
        var blocks = s.groups.map(function (g, gi) {
          var cards = g.ids.map(function (id) { return cutById[id] ? cardHTML(cutById[id], false) : ""; }).join("");
          return '<div class="qblock" data-qblock>' +
            '<div class="qhead"><span class="qstep">' + (gi + 1) + '</span><span class="qtitle">' + esc(g.title) + '</span><span class="qcount">' + g.ids.length + '컷</span></div>' +
            '<div class="cards">' + cards + '</div></div>';
        }).join("");
        return '<section class="group qsession" data-ids="' + escAttr(ids.join("|")) + '" style="--c:' + s.color + ';--cdim:' + hexA(s.color, .14) + '">' +
          '<div class="group-head"><div class="gh-left"><span class="g-dot" aria-hidden="true"></span><div>' +
            '<div class="g-title">' + esc(s.label) + '<span class="g-badge">' + ids.length + '컷</span></div>' +
            '<div class="g-when">' + esc(s.sub) + '</div>' +
          '</div></div>' +
          '<div class="g-prog"><span data-gcount>0/' + ids.length + '</span><div class="g-bar"><i></i></div></div></div>' +
          blocks + '</section>';
      }).join("");
    } else {
      html = D.groups.map(function (g) {
        var list = D.cuts.filter(function (c) { return c.group === g.key; });
        var ids = list.map(function (c) { return c.id; });
        return '<section class="group" data-ids="' + escAttr(ids.join("|")) + '" style="--c:' + g.color + ';--cdim:' + hexA(g.color, .14) + '">' +
          '<div class="group-head">' +
            '<div class="gh-left"><span class="g-dot" aria-hidden="true"></span><div>' +
              '<div class="g-title">' + esc(g.label) + '<span class="g-badge">' + list.length + '컷</span></div>' +
              '<div class="g-when">' + esc(g.when) + ' · ' + esc(g.sub) + '</div>' +
            '</div></div>' +
            '<div class="g-prog"><span data-gcount>0/' + list.length + '</span><div class="g-bar"><i></i></div></div>' +
          '</div>' +
          '<div class="cards">' + list.map(function (c) { return cardHTML(c, false); }).join("") + '</div>' +
        '</section>';
      }).join("");
    }
    $("cuts").innerHTML = html + '<div class="empty" id="empty" hidden>조건에 맞는 컷이 없어요.<br>필터를 바꿔보세요.</div>';

    qsa("#cuts .cut").forEach(function (card) {
      applyDoneCard(card, !!state.done[card.dataset.id]);
      syncTakeUI(card.dataset.id);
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

  /* ---------- progress ---------- */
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
    });

    // group / session headers (order-independent: read data-ids)
    qsa(".group").forEach(function (gEl) {
      var ids = (gEl.dataset.ids || "").split("|").filter(Boolean);
      if (!ids.length) return;
      var d = ids.filter(function (id) { return !!state.done[id]; }).length;
      var gc = gEl.querySelector("[data-gcount]");
      if (gc) gc.textContent = d + "/" + ids.length;
      var bar = gEl.querySelector(".g-bar i");
      if (bar) bar.style.width = (d / ids.length * 100) + "%";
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

  /* ---------- faceted counts ---------- */
  function passStatus(c, status) {
    var isDone = !!state.done[c.id];
    return status === "all" || (status === "todo" && !isDone) || (status === "done" && isDone);
  }

  function updateFacetCounts() {
    var placeAll = D.cuts.filter(function (c) {
      return (session.outfit === "all" || c.outfit === session.outfit) && passStatus(c, session.status);
    }).length;
    setCount("place", "all", placeAll);
    D.groups.forEach(function (g) {
      var n = D.cuts.filter(function (c) {
        return c.group === g.key && (session.outfit === "all" || c.outfit === session.outfit) && passStatus(c, session.status);
      }).length;
      setCount("place", g.key, n);
    });

    var outfitAll = D.cuts.filter(function (c) {
      return (session.place === "all" || c.group === session.place) && passStatus(c, session.status);
    }).length;
    setCount("outfit", "all", outfitAll);
    D.outfits.forEach(function (o) {
      var n = D.cuts.filter(function (c) {
        return c.outfit === o.key && (session.place === "all" || c.group === session.place) && passStatus(c, session.status);
      }).length;
      setCount("outfit", o.key, n);
    });

    var base = D.cuts.filter(function (c) {
      return (session.place === "all" || c.group === session.place) && (session.outfit === "all" || c.outfit === session.outfit);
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

  function applyFilters() {
    var visible = 0;
    qsa("#cuts .cut").forEach(function (card) {
      var c = cutById[card.dataset.id];
      if (!c) return;
      var isDone = !!state.done[c.id];
      var ok = (session.place === "all" || c.group === session.place) &&
               (session.outfit === "all" || c.outfit === session.outfit) &&
               (session.status === "all" || (session.status === "todo" && !isDone) || (session.status === "done" && isDone));
      card.hidden = !ok;
      if (ok) visible++;
    });
    qsa(".qblock").forEach(function (b) {
      var n = qsa(".cut", b).filter(function (c) { return !c.hidden; }).length;
      b.hidden = n === 0;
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
      b.setAttribute("aria-pressed", session[b.dataset.f] === b.dataset.val ? "true" : "false");
    });
    qsa(".sbtn").forEach(function (b) {
      b.setAttribute("aria-pressed", session.status === b.dataset.val ? "true" : "false");
    });
  }

  /* ---------- tabs ---------- */
  function setView(v, skipScroll) {
    if (VIEWS.indexOf(v) < 0) v = "shoot";
    var prev = state.view;
    if (prev && prev !== v) scrollMemo[prev] = window.scrollY || 0;
    state.view = v;
    VIEWS.forEach(function (k) { $("view-" + k).hidden = (k !== v); });
    document.body.dataset.view = v;
    document.body.dataset.votheme = state.vo.theme;
    qsa(".tab").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.tab === v ? "true" : "false"); });
    try { localStorage.setItem(LS.view, v); } catch (e) {}
    if (v === "vo") renderVo();
    if (v !== "prep") {
      var rv = $("ref-video");
      if (rv && !rv.paused) { try { rv.pause(); } catch (e) {} }
    }
    if (!skipScroll) {
      var y = (prev !== v && scrollMemo[v]) ? scrollMemo[v] : 0;
      requestAnimationFrame(function () { window.scrollTo(0, y); });
    }
  }

  /* ---------- focus mode ---------- */
  function applyMode() {
    var focus = session.mode === "focus";
    $("view-shoot").dataset.mode = focus ? "focus" : "list";
    $("cuts").hidden = focus;
    $("shoot-filters").hidden = focus;
    $("f-place").hidden = focus;
    $("focus").hidden = !focus;
    if (focus) renderFocus();
    else $("focus-card").innerHTML = "";
  }

  function renderFocus() {
    stopTimer(false);
    var seq = getSequence();
    if (!session.activeCutId || seq.indexOf(session.activeCutId) < 0) {
      var firstPending = null;
      for (var i = 0; i < seq.length; i++) { if (!state.done[seq[i]]) { firstPending = seq[i]; break; } }
      session.activeCutId = firstPending || seq[0];
    }
    var c = cutById[session.activeCutId];
    if (!c) return;
    $("focus-card").innerHTML = cardHTML(c, true);
    var el = $("focus-card").querySelector(".cut");
    applyDoneCard(el, !!state.done[c.id]);
    syncTakeUI(c.id);
    $("fx-id").textContent = c.id;
    $("fx-pos").textContent = (seq.indexOf(c.id) + 1) + " / " + seq.length;
    updateProgress();
  }

  function enterFocus() {
    var vis = qsa("#cuts .cut").filter(function (el) { return !el.hidden; });
    var firstPending = null, firstAny = vis.length ? vis[0].dataset.id : null;
    for (var i = 0; i < vis.length; i++) { if (!state.done[vis[i].dataset.id]) { firstPending = vis[i].dataset.id; break; } }
    session.mode = "focus";
    if (firstPending || firstAny) session.activeCutId = firstPending || firstAny;
    saveSession();
    applyMode();
    window.scrollTo(0, 0);
  }

  function exitFocus() {
    session.mode = "list";
    saveSession();
    applyMode();
    var el = findCutEl(session.activeCutId);
    if (el && !el.hidden) scrollFlash(el);
    else window.scrollTo(0, 0);
  }

  function focusStep(dir) {
    var seq = getSequence();
    if (!seq.length) return;
    var idx = seq.indexOf(session.activeCutId);
    if (idx < 0) idx = 0;
    session.activeCutId = seq[(idx + dir + seq.length) % seq.length];
    saveSession();
    renderFocus();
    window.scrollTo(0, 0);
  }

  /* ---------- next pending helpers ---------- */
  function findPendingAfter(seqIds, currentId) {
    var idx = seqIds.indexOf(currentId);
    if (idx < 0) idx = -1;
    for (var i = 1; i <= seqIds.length; i++) {
      var id = seqIds[(idx + i + seqIds.length) % seqIds.length];
      if (id !== currentId && !state.done[id]) return id;
    }
    return null;
  }

  function findNextListPendingId(currentId) {
    if (session.status === "done") return null;
    var all = qsa("#cuts .cut");
    var idx = -1;
    for (var i = 0; i < all.length; i++) if (all[i].dataset.id === currentId) idx = i;
    var cand = [];
    for (var j = 0; j < all.length; j++) {
      var c = cutById[all[j].dataset.id];
      if (!c) continue;
      if (session.place !== "all" && c.group !== session.place) continue;
      if (session.outfit !== "all" && c.outfit !== session.outfit) continue;
      if (state.done[c.id]) continue;
      cand.push(j);
    }
    if (!cand.length) return null;
    for (var k = 0; k < cand.length; k++) if (cand[k] > idx) return all[cand[k]].dataset.id;
    return all[cand[0]].dataset.id;
  }

  /* ---------- done toggle ---------- */
  function toggleDone(card) {
    var id = card.dataset.id;
    if (!cutById[id]) return;
    var now = !state.done[id];
    stopTimer(true);

    if (now) {
      var ts = takeState(id);
      if (ts && ts.done < ts.total) {
        if (!window.confirm("세부 테이크 " + (ts.total - ts.done) + "개가 아직 체크되지 않았어요.\n" + id + " 컷을 완료로 표시할까요?")) return;
      }
    }

    if (now) state.done[id] = true; else delete state.done[id];
    var saved = saveObj(LS.done, state.done);
    if (now && navigator.vibrate) { try { navigator.vibrate(8); } catch (e) {} }

    if (session.mode === "focus") {
      if (now) {
        var seq = getSequence();
        var nextId = findPendingAfter(seq, id);
        if (nextId) { session.activeCutId = nextId; saveSession(); }
        renderFocus();
        toast(nextId ? id + " 완료 · 다음 " + nextId : id + " 완료 · 남은 컷 없음", {
          actionLabel: "실행 취소", onAction: function () { undoDone(id); }, duration: 5000
        });
      } else {
        applyDoneCard(card, false);
        updateProgress();
        toast(id + " 완료 해제", { duration: 1800 });
      }
      if (!saved) toast("저장 실패 — 이 브라우저에 기록되지 않았어요", { duration: 3200 });
      return;
    }

    // 목록 모드: 필터 적용 전에 다음 컷을 먼저 계산 (남은 컷 필터에서도 순서 유지)
    var nextListId = now ? findNextListPendingId(id) : null;
    applyDoneCard(card, now);
    updateProgress();
    applyFilters();
    if (!saved) { toast("저장 실패 — 이 브라우저에 기록되지 않았어요", { duration: 3200 }); return; }
    if (!now) { toast(id + " 완료 해제", { duration: 1800 }); return; }

    if (nextListId) {
      var el = findCutEl(nextListId);
      if (el && !el.hidden) scrollFlash(el);
      toast(id + " 완료 · 다음 " + nextListId, { actionLabel: "실행 취소", onAction: function () { undoDone(id); }, duration: 5000 });
    } else {
      toast(id + " 완료 · 이 필터에 남은 컷 없음", { actionLabel: "실행 취소", onAction: function () { undoDone(id); }, duration: 5000 });
    }
  }

  function undoDone(id) {
    delete state.done[id];
    var saved = saveObj(LS.done, state.done);
    if (session.mode === "focus") {
      session.activeCutId = id;
      saveSession();
      renderFocus();
    } else {
      var el = findCutEl(id);
      applyDoneCard(el, false);
      updateProgress();
      applyFilters();
      if (el && !el.hidden) scrollFlash(el);
    }
    toast(id + " 완료를 되돌렸어요" + (saved ? "" : " (저장 실패)"), { duration: 2200 });
  }

  function scrollFlash(el) {
    if (!el) return;
    try { el.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { el.scrollIntoView(); }
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
    setTimeout(function () { el.classList.remove("flash"); }, 1500);
  }

  function jumpToCut(id) {
    session.place = "all"; session.outfit = "all"; session.status = "all";
    session.mode = "list";
    if (!cutById[id]) return;
    session.activeCutId = id;
    saveSession();
    syncPressed();
    syncOrderUI();
    applyMode();
    applyFilters();
    setView("shoot");
    requestAnimationFrame(function () {
      var el = findCutEl(id);
      if (el) scrollFlash(el);
    });
  }

  /* ---------- lightbox (dialog) ---------- */
  var lbVideoCut = null;

  function showLbVideo(z, cutId, clip) {
    var img = $("lb-img"), vid = $("lb-video"), cap = $("lb-cap");
    img.hidden = true; img.removeAttribute("src");
    vid.hidden = false;
    lbVideoCut = cutId;
    vid.onerror = function () {
      if (lbVideoCut === cutId) showLbImage(z, cutId, "샘플 영상 로드 실패 — 레퍼런스 이미지로 대신 표시");
    };
    if (vid.dataset.src !== clip.video) {
      vid.dataset.src = clip.video;
      vid.src = clip.video;
      vid.setAttribute("poster", clip.poster || z.thumb || z.img || "");
      vid.load();
    }
    vid.muted = true;
    var c = cutById[cutId];
    var sub = (c ? c.costume + " · " + c.place : "") + " · 샘플 영상 (탭해서 재생)";
    cap.innerHTML = "<span>" + esc(cutId) + " 샘플 영상</span><small>" + esc(sub) + "</small>";
    try {
      var pr = vid.play();
      if (pr && pr.catch) pr.catch(function () { /* 자동재생이 막히면 컨트롤로 재생 */ });
    } catch (e) {}
  }

  function showLbImage(z, cutId, note) {
    var img = $("lb-img"), vid = $("lb-video"), cap = $("lb-cap");
    lbVideoCut = null;
    vid.hidden = true;
    try { vid.pause(); } catch (e) {}
    img.hidden = false;
    img.src = z.img;
    img.alt = z.title + " 레퍼런스";
    var sub2 = z.sub || "";
    if (z.cuts) sub2 = (sub2 ? sub2 + " · " : "") + "컷 " + z.cuts.join(", ");
    if (z.real) sub2 += " · 실제 객실 사진";
    if (note) sub2 = note + (sub2 ? " · " + sub2 : "");
    if (cutId) cap.innerHTML = "<span>" + esc(cutId) + " 레퍼런스</span><small>" + esc(sub2) + "</small>";
    else cap.innerHTML = "<span>" + esc(z.title) + "</span><small>" + esc(sub2) + "</small>";
  }

  function openLightbox(zoneKey, cutId) {
    var z = zoneByKey[zoneKey];
    if (!z) return;
    var clip = cutId ? CLIPS[cutId] : null;
    lastFocus = document.activeElement;
    if (clip && clip.video) showLbVideo(z, cutId, clip);
    else showLbImage(z, cutId, "");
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
    vid.onerror = null;
    vid.removeAttribute("src");
    vid.removeAttribute("poster");
    delete vid.dataset.src;
    try { vid.load(); } catch (e) {}
    $("lb-img").removeAttribute("src");
    lbVideoCut = null;
    if (lastFocus && typeof lastFocus.focus === "function") { try { lastFocus.focus(); } catch (e) {} }
    lastFocus = null;
  }

  /* ---------- script / 후시녹음 dialog ---------- */
  function getVoiceDoneCount() {
    var order = getVoiceOrder();
    var n = 0;
    order.forEach(function (id) { if (state.voice[id]) n++; });
    return n;
  }

  function renderScript() {
    var c = cutById[sdCutId];
    if (!c) return;
    $("sd-cut").textContent = c.id;
    $("sd-meta").textContent = c.costume + " · " + c.place + " · " + c.frame;
    $("sd-line").textContent = "“" + c.line + "”";
    $("sd-line").style.fontSize = session.sdSize + "px";
    $("sd-size-val").textContent = session.sdSize + "px";
    $("sd-takes").innerHTML = takesHTML(c);
    syncTakeUI(c.id);
    $("sd-voice").checked = !!state.voice[c.id];

    var order = getVoiceOrder();
    var idx = order.indexOf(c.id);
    $("sd-pos").textContent = (idx + 1) + " / " + order.length + " · 녹음 " + getVoiceDoneCount() + "/" + order.length;
    $("sd-prev").disabled = idx <= 0;
    $("sd-next").disabled = idx < 0 || idx >= order.length - 1;
  }

  function openScript(id) {
    if (!cutById[id]) return;
    sdCutId = id;
    renderScript();
    if (!sdDialog.open) {
      if (typeof sdDialog.showModal === "function") sdDialog.showModal();
      else sdDialog.setAttribute("open", "");
    }
  }
  function closeScript() {
    if (sdDialog.open && typeof sdDialog.close === "function") sdDialog.close();
    else sdDialog.removeAttribute("open");
  }
  function scriptStep(dir) {
    var order = getVoiceOrder();
    var idx = order.indexOf(sdCutId);
    var n = idx + dir;
    if (n < 0 || n >= order.length) return;
    sdCutId = order[n];
    renderScript();
  }
  function setScriptSize(delta) {
    var v = session.sdSize + delta;
    session.sdSize = Math.max(24, Math.min(44, v));
    saveSession();
    renderScript();
  }

  /* ---------- 후시녹음 탭 (PDF 원문 스크립트 · 프롬프터) ---------- */
  function voEntries(plan) {
    return VO.entries.filter(function (e) { return e.plan === plan; });
  }
  function voRecordable(plan) {
    return voEntries(plan).filter(function (e) { return !e.missing; });
  }
  function voDoneCount(plan) {
    var n = 0;
    voRecordable(plan).forEach(function (e) { if (state.vo.done[e.id]) n++; });
    return n;
  }
  function saveVo() { return saveObj(LS.vo, state.vo); }
  function voCurList() { return voRecordable(state.vo.plan); }
  function voCurIndex() {
    var list = voCurList();
    for (var i = 0; i < list.length; i++) if (list[i].id === state.vo.cur) return i;
    return -1;
  }
  function voEnsureCur() {
    var list = voCurList();
    if (voCurIndex() >= 0) return;
    var pick = null;
    for (var i = 0; i < list.length; i++) { if (!state.vo.done[list[i].id]) { pick = list[i]; break; } }
    state.vo.cur = pick ? pick.id : (list.length ? list[0].id : "");
  }
  function voFontSize() { return state.vo.mode === "prompt" ? state.vo.promptSize : state.vo.scriptSize; }

  function voScriptHTML() {
    return voEntries(state.vo.plan).map(function (e) {
      if (e.missing) {
        return '<article class="vo-card missing" data-vid="' + escAttr(e.id) + '">' +
          '<div class="vc-top"><span class="vc-no">' + esc(e.id) + '</span>' +
            '<span class="vc-ref">PDF 기획안 ' + esc(e.plan) + ' · ' + e.no + '번 (원본 누락)</span>' +
            '<span class="vc-miss-tag">MISSING</span></div>' +
          '<p class="vc-missing">원본 PDF 누락 (업체 확인 필요)</p>' +
          '<div class="vc-foot"><span class="vc-tip">PDF에 ' + e.no + '번 대본 행이 없어 읽을 대사가 없습니다. 업체에 대사 확인 후 녹음하세요.</span></div>' +
          '</article>';
      }
      var done = !!state.vo.done[e.id];
      return '<article class="vo-card' + (done ? ' done' : '') + '" data-vid="' + escAttr(e.id) + '">' +
        '<div class="vc-top">' +
          '<span class="vc-no">' + esc(e.id) + '</span>' +
          '<span class="vc-ref">PDF 기획안 ' + esc(e.plan) + ' · ' + e.no + '번 · p.' + esc(e.page) + '</span>' +
          '<label class="vc-check"><input type="checkbox" data-vdone="' + escAttr(e.id) + '"' + (done ? ' checked' : '') + '><span class="pbox" aria-hidden="true"></span><span class="vc-ctext">완료</span></label>' +
        '</div>' +
        '<p class="vc-line">' + esc(e.lines.join("\n")) + '</p>' +
        '<div class="vc-foot">' +
          '<span class="vc-cuts">컷 ' + esc(e.cuts.join(" · ")) + '</span>' +
          '<span class="vc-sec">약 ' + e.sec + '초</span>' +
          '<span class="vc-tip">' + esc(e.tip) + '</span>' +
        '</div>' +
        '<div class="vc-actions">' +
          '<button class="vc-copy" type="button" data-vocopy="' + escAttr(e.file) + '" aria-label="대사 파일명 ' + escAttr(e.file) + ' 복사"><span aria-hidden="true">📋</span> ' + esc(e.file) + '</button>' +
        '</div>' +
        '</article>';
    }).join("");
  }

  function renderVoPrompt() {
    var list = voCurList();
    if (!list.length) return;
    voEnsureCur();
    var idx = voCurIndex();
    if (idx < 0) idx = 0;
    var e = list[idx];
    var done = !!state.vo.done[e.id];
    $("vp-pos").textContent = (idx + 1) + " / " + list.length;
    $("vp-ref").textContent = "컷 " + e.cuts.join(" · ") + " · PDF " + e.plan + "-" + e.no + " (p." + e.page + ")";
    $("vp-sec").textContent = "약 " + e.sec + "초";
    $("vp-text").textContent = e.lines.join("\n");
    $("vp-tip").textContent = e.tip;
    $("vp-copy").textContent = "📋 " + e.file + " 복사";
    $("vp-done").setAttribute("aria-pressed", done ? "true" : "false");
    $("vp-done").textContent = done ? "✓ 완료됨" : "완료 체크";
    $("vp-prev").disabled = idx <= 0;
    $("vp-next").disabled = idx >= list.length - 1;
  }

  function renderVoProgress() {
    var plan = state.vo.plan;
    var total = voRecordable(plan).length;
    var done = voDoneCount(plan);
    $("vo-done").textContent = done;
    $("vo-total").textContent = total;
    var pct = total ? Math.round(done / total * 100) : 0;
    $("vo-fill").style.width = pct + "%";
    var pb = $("vo-progbar");
    pb.setAttribute("aria-valuemax", total);
    pb.setAttribute("aria-valuenow", done);
  }

  function renderVo() {
    var view = $("view-vo");
    if (!view) return;
    view.dataset.mode = state.vo.mode;
    view.dataset.theme = state.vo.theme;
    qsa("#vo-plans .seg2-btn").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.voplan === state.vo.plan ? "true" : "false"); });
    qsa("#vo-modes .seg2-btn").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.vomode === state.vo.mode ? "true" : "false"); });
    view.style.setProperty("--vo-script-fs", state.vo.scriptSize + "px");
    view.style.setProperty("--vo-prompt-fs", state.vo.promptSize + "px");
    $("vo-size-val").textContent = voFontSize() + "px";
    $("vo-theme").setAttribute("aria-pressed", state.vo.theme === "light" ? "true" : "false");
    $("vo-theme-ico").textContent = state.vo.theme === "light" ? "☀️" : "🌙";
    $("vo-theme-txt").textContent = state.vo.theme === "light" ? "라이트" : "다크";
    var driveUrl = VO.driveUrl || (DRIVE && DRIVE.folders && DRIVE.folders.voice && DRIVE.folders.voice.url);
    if (driveUrl) $("vo-drive").href = driveUrl;
    $("vo-script").hidden = state.vo.mode === "prompt";
    $("vo-prompt").hidden = state.vo.mode !== "prompt";
    renderVoProgress();
    if (state.vo.mode === "prompt") {
      renderVoPrompt();
    } else {
      $("vo-script").innerHTML = voScriptHTML();
    }
  }

  function setVoDone(id, on) {
    if (on) state.vo.done[id] = true; else delete state.vo.done[id];
    var ok = saveVo();
    qsa("#vo-script .vo-card").forEach(function (c) { if (c.dataset.vid === id) c.classList.toggle("done", !!on); });
    renderVoProgress();
    if (state.vo.mode === "prompt") renderVoPrompt();
    if (!ok) toast("후시녹음 체크 저장에 실패했어요", { duration: 2600 });
    return ok;
  }

  function voPromptStep(dir) {
    var list = voCurList();
    var idx = voCurIndex();
    if (idx < 0) idx = 0;
    var n = idx + dir;
    if (n < 0 || n >= list.length) return;
    state.vo.cur = list[n].id;
    saveVo();
    renderVoPrompt();
    window.scrollTo(0, 0);
  }

  function setVoMode(mode) {
    if (mode !== "script" && mode !== "prompt") return;
    state.vo.mode = mode;
    if (mode === "prompt") voEnsureCur();
    saveVo();
    renderVo();
    window.scrollTo(0, 0);
  }

  function setVoPlan(plan) {
    if (plan !== "3" && plan !== "10") return;
    state.vo.plan = plan;
    state.vo.cur = "";
    voEnsureCur();
    saveVo();
    renderVo();
    window.scrollTo(0, 0);
  }

  function voResize(delta) {
    if (state.vo.mode === "prompt") {
      state.vo.promptSize = Math.max(22, Math.min(52, state.vo.promptSize + delta));
    } else {
      state.vo.scriptSize = Math.max(18, Math.min(40, state.vo.scriptSize + delta));
    }
    saveVo();
    renderVo();
  }

  function voToggleTheme() {
    state.vo.theme = state.vo.theme === "light" ? "dark" : "light";
    document.body.dataset.votheme = state.vo.theme;
    saveVo();
    renderVo();
  }

  function voCopyFile(name) {
    if (!name) return;
    copyText(name).then(function (ok) {
      toast(ok ? "파일명 복사됨: " + name : "복사 실패 — " + name + " 직접 입력해 주세요", { duration: 2200 });
    });
  }

  /* ---------- copy checklist ---------- */
  function buildChecklist() {
    var doneCount = D.cuts.filter(function (c) { return !!state.done[c.id]; }).length;
    var out = [];
    out.push("다무통 텐헤드 마사지기 · 제주 촬영 콘티 " + TOTAL + "컷");
    out.push("진행: 완료 " + doneCount + "/" + TOTAL + "컷 · 후시녹음 " + getVoiceDoneCount() + "/" + TOTAL);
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
    if (PREP.length) {
      out.push("■ 촬영 전 준비 체크");
      PREP.forEach(function (s) {
        out.push("[" + s.label + " · " + s.when + "]");
        s.items.forEach(function (it, i) { out.push((state.prep[s.id + ":" + i] ? "[x] " : "[ ] ") + it); });
      });
      out.push("");
    }
    if (AFTER.length) {
      out.push("■ 촬영 후 업로드");
      AFTER.forEach(function (t) { out.push("- " + t); });
      out.push("");
    }
    D.groups.forEach(function (g) {
      var list = D.cuts.filter(function (c) { return c.group === g.key; });
      out.push("■ " + g.label + " (" + list.length + "컷) — " + g.when);
      list.forEach(function (c) {
        out.push((state.done[c.id] ? "[x] " : "[ ] ") + c.id + "  (" + c.costume + " / " + c.time + ")" + (state.voice[c.id] ? "  [후시녹음 완료]" : ""));
        out.push("     장소·소품: " + c.place + ", " + c.props);
        out.push("     대사: \"" + c.line + "\"");
        out.push("     행동: " + c.act);
        out.push("     구도: " + c.frame);
        if (TAKES[c.id]) {
          var tk = state.takes[c.id] || {};
          out.push("     세부 테이크: " + TAKES[c.id].map(function (x) { return (tk[x.id] ? "[x] " : "[ ] ") + x.label; }).join(" / "));
        }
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

  /* ---------- toast ---------- */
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

  /* ---------- prep video ---------- */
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
        session[chip.dataset.f] = chip.dataset.val;
        saveSession();
        syncPressed();
        updateFacetCounts();
        applyFilters();
        return;
      }
      var sbtn = t.closest(".sbtn");
      if (sbtn) {
        session.status = sbtn.dataset.val;
        saveSession();
        syncPressed();
        updateFacetCounts();
        applyFilters();
        return;
      }
      var orderBtn = t.closest(".seg2-btn[data-order]");
      if (orderBtn) {
        if (session.order !== orderBtn.dataset.order) {
          session.order = orderBtn.dataset.order;
          saveSession();
          syncOrderUI();
          var activeId = session.activeCutId;
          renderCards();
          updateProgress();
          applyFilters();
          if (session.mode === "focus") renderFocus();
          updateFacetCounts();
        }
        return;
      }
      if (t.id === "focus-on") { enterFocus(); return; }
      if (t.id === "focus-off") { exitFocus(); return; }
      if (t.id === "fx-prev") { focusStep(-1); return; }
      if (t.id === "fx-next") { focusStep(1); return; }

      var tabBtn = t.closest(".tab");
      if (tabBtn) { setView(tabBtn.dataset.tab); return; }

      var voPlanBtn = t.closest("[data-voplan]");
      if (voPlanBtn) { setVoPlan(voPlanBtn.dataset.voplan); return; }
      var voModeBtn = t.closest("[data-vomode]");
      if (voModeBtn) { setVoMode(voModeBtn.dataset.vomode); return; }
      if (t.closest("#vo-a-minus")) { voResize(-2); return; }
      if (t.closest("#vo-a-plus")) { voResize(2); return; }
      if (t.closest("#vo-theme")) { voToggleTheme(); return; }
      if (t.closest("#vp-prev")) { voPromptStep(-1); return; }
      if (t.closest("#vp-next")) { voPromptStep(1); return; }
      if (t.closest("#vp-done")) {
        var vcl = voCurList(), vci = voCurIndex();
        if (vci < 0) return;
        var vce = vcl[vci];
        if (state.vo.done[vce.id]) {
          setVoDone(vce.id, false);
          toast("완료 체크 해제: " + vce.id, { duration: 1600 });
        } else {
          setVoDone(vce.id, true);
          if (vci < vcl.length - 1) {
            state.vo.cur = vcl[vci + 1].id;
            saveVo();
            renderVoPrompt();
            window.scrollTo(0, 0);
            toast(vce.id + " 완료 · 다음 대사로", { duration: 1600 });
          } else {
            toast(vce.id + " 완료 · 마지막 대사예요", { duration: 2000 });
          }
        }
        return;
      }
      if (t.closest("#vp-copy")) {
        var vcl2 = voCurList(), vci2 = voCurIndex();
        if (vci2 >= 0) voCopyFile(vcl2[vci2].file);
        return;
      }
      var voCopyBtn = t.closest("[data-vocopy]");
      if (voCopyBtn) { voCopyFile(voCopyBtn.dataset.vocopy); return; }

      var cell = t.closest(".cell");
      if (cell) { jumpToCut(cell.dataset.cid); return; }
      var crHead = t.closest(".cr-head");
      if (crHead) {
        session.place = crHead.dataset.place;
        session.outfit = "all"; session.status = "all";
        session.mode = "list";
        saveSession();
        syncPressed();
        applyMode();
        applyFilters();
        setView("shoot");
        return;
      }

      var scriptBtn = t.closest(".btn-script");
      if (scriptBtn) { openScript(scriptBtn.dataset.script); return; }

      var fnBtn = t.closest(".fn-btn");
      if (fnBtn) {
        var fname = fnBtn.dataset.filename || "";
        if (!fname) return;
        copyText(fname).then(function (ok) {
          toast(ok ? "복사됨: " + fname : "복사 실패 — " + fname + " 직접 입력해 주세요", { duration: 2200 });
        });
        return;
      }

      var tmBtn = t.closest(".tm-btn");
      if (tmBtn) { startTimer(parseInt(tmBtn.dataset.sec, 10)); return; }

      var doneBtn = t.closest(".done-btn");
      if (doneBtn) {
        var card = doneBtn.closest(".cut");
        if (card) toggleDone(card);
        return;
      }
      var mediaBtn = t.closest(".cut-media");
      if (mediaBtn) { openLightbox(mediaBtn.dataset.zone, mediaBtn.dataset.cut); return; }
      var zoneBtn = t.closest(".zone");
      if (zoneBtn) { openLightbox(zoneBtn.dataset.zone, null); return; }

      if (t.id === "lb-close" || t === $("lb-inner") || t === lbDialog) { closeLightbox(); return; }
      if (t.id === "sd-close" || t === $("script-dialog")) { closeScript(); return; }
      if (t.id === "sd-minus") { setScriptSize(-4); return; }
      if (t.id === "sd-plus") { setScriptSize(4); return; }
      if (t.id === "sd-prev") { scriptStep(-1); return; }
      if (t.id === "sd-next") { scriptStep(1); return; }

      if (t.id === "export-btn") { exportBackup(); return; }
      if (t.id === "import-btn") { var fi = $("import-file"); if (fi) { fi.value = ""; fi.click(); } return; }
      if (t.id === "reset-done") {
        if (window.confirm("촬영 완료 체크를 모두 지울까요?\n(세부 테이크·소품·후시녹음 체크는 그대로 남습니다)")) {
          state.done = {};
          var ok = saveObj(LS.done, state.done);
          qsa(".cut").forEach(function (card) { applyDoneCard(card, false); });
          updateProgress();
          applyFilters();
          if (session.mode === "focus") renderFocus();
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
      if (!t || !t.matches) return;
      if (t.id === "import-file") { importBackupFile(t.files && t.files[0]); return; }
      if (t.matches("input[data-pk]")) {
        var key = t.dataset.pk;
        if (t.checked) state.props[key] = true; else delete state.props[key];
        var ok = saveObj(LS.props, state.props);
        updatePropsUI();
        if (!ok) toast("소품 체크 저장에 실패했어요", { duration: 2600 });
        return;
      }
      if (t.matches("input[data-prep]")) {
        var pkey = t.dataset.prep;
        if (t.checked) state.prep[pkey] = true; else delete state.prep[pkey];
        var okp = saveObj(LS.prep, state.prep);
        updatePrepUI();
        if (!okp) toast("준비 체크 저장에 실패했어요", { duration: 2600 });
        return;
      }
      if (t.matches("input[data-take]")) {
        var raw = t.dataset.take || "";
        var i = raw.lastIndexOf(":");
        var cid = raw.slice(0, i), tid = raw.slice(i + 1);
        if (!cutById[cid]) return;
        state.takes[cid] = state.takes[cid] || {};
        if (t.checked) state.takes[cid][tid] = true; else delete state.takes[cid][tid];
        if (Object.keys(state.takes[cid]).length === 0) delete state.takes[cid];
        var ok2 = saveObj(LS.takes, state.takes);
        syncTakeUI(cid);
        if (!ok2) toast("세부 테이크 저장에 실패했어요", { duration: 2600 });
        return;
      }
      if (t.matches("input[data-vdone]")) {
        setVoDone(t.dataset.vdone, t.checked);
        return;
      }
      if (t.id === "sd-voice") {
        if (t.checked) state.voice[sdCutId] = true; else delete state.voice[sdCutId];
        var ok3 = saveObj(LS.voice, state.voice);
        renderScript();
        if (!ok3) toast("후시녹음 체크 저장에 실패했어요", { duration: 2600 });
        return;
      }
    });

    document.addEventListener("keydown", function (ev) {
      if (state.view !== "vo" || state.vo.mode !== "prompt") return;
      if (sdDialog && sdDialog.open) return;
      if (ev.key === "ArrowLeft") { ev.preventDefault(); voPromptStep(-1); }
      else if (ev.key === "ArrowRight") { ev.preventDefault(); voPromptStep(1); }
    });

    if (lbDialog) {
      lbDialog.addEventListener("close", cleanupLightbox);
      lbDialog.addEventListener("cancel", function (ev) { ev.preventDefault(); closeLightbox(); });
    }
    if (sdDialog) {
      sdDialog.addEventListener("cancel", function (ev) { ev.preventDefault(); closeScript(); });
    }
  }

  /* ---------- backup export / import (v1·v2 localStorage 키) ---------- */
  var BACKUP_KEYS = [LS.done, LS.props, LS.view, LS.session, LS.takes, LS.voice, LS.prep, LS.vo];

  function storageAvailable() {
    try { localStorage.setItem("__djs_test", "1"); localStorage.removeItem("__djs_test"); return true; } catch (e) { return false; }
  }

  function exportBackup() {
    var data = {};
    BACKUP_KEYS.forEach(function (k) { try { var v = localStorage.getItem(k); if (v != null) data[k] = v; } catch (e) {} });
    var payload = { app: "damutong-jeju-shoot", version: 1, exportedAt: new Date().toISOString(), data: data };
    try {
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      var d = new Date();
      var stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
      a.href = url;
      a.download = "damutong-jeju-shoot-backup-" + stamp + ".json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast("백업 파일을 내보냈어요 (다운로드)", { duration: 2600 });
    } catch (e) {
      toast("백업 내보내기에 실패했어요", { duration: 2600 });
    }
  }

  function importBackupFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var obj = JSON.parse(String(reader.result || ""));
        var data = obj && obj.data;
        if (!data || typeof data !== "object") throw new Error("bad format");
        if (!window.confirm("백업을 불러오면 이 브라우저의 체크·설정이 백업 내용으로 바뀝니다.\n계속할까요?")) return;
        var n = 0;
        BACKUP_KEYS.forEach(function (k) {
          if (Object.prototype.hasOwnProperty.call(data, k) && typeof data[k] === "string") {
            try { localStorage.setItem(k, data[k]); n++; } catch (e) {}
          }
        });
        if (!n) throw new Error("no keys");
        toast("백업을 불러왔어요 — 새로고침합니다", { duration: 1400 });
        setTimeout(function () { location.reload(); }, 900);
      } catch (e) {
        toast("백업 파일을 읽지 못했어요 (형식 확인)", { duration: 3000 });
      }
    };
    reader.onerror = function () { toast("백업 파일을 읽지 못했어요", { duration: 2600 }); };
    reader.readAsText(file);
  }

  /* ---------- clips (assets/clips/clips.js → window.SHOOT_CLIPS) ---------- */
  function loadClips() {
    var j = window.SHOOT_CLIPS;
    if (!j) return;
    var m = j.clips || j;
    if (m && typeof m === "object") {
      Object.keys(m).forEach(function (id) {
        var v = m[id];
        if (v && typeof v === "object" && v.video && cutById[id]) {
          CLIPS[id] = { video: v.video, poster: v.poster || "" };
        }
      });
    }
  }

  /* ---------- init ---------- */
  function init() {
    loadClips();
    lbDialog = $("lightbox");
    sdDialog = $("script-dialog");
    renderNotice();
    renderDrive();
    renderSchedule();
    renderProgressShell();
    renderPrepSessions();
    renderSettings();
    renderProps();
    renderZones();
    renderAfter();
    renderFilters();
    renderCards();
    renderVo();
    bind();
    bindVideo();
    updatePropsUI();
    updatePrepUI();
    syncPressed();
    syncOrderUI();
    applyMode();
    updateProgress();
    applyFilters();
    setView(state.view, true);
    if (!storageAvailable()) {
      toast("이 브라우저에서는 기록 저장이 안 돼요 (시크릿 모드일 수 있어요)", { duration: 4200 });
    }
  }

  init();
})();
