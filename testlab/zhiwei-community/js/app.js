/* 知未社区 · 界面与交互（原生 JS，无依赖） */
(function () {
  var L = window.ZW_LIBRARY, A = window.ZW_ARCH, E = window.ZW_ENGINE, T = window.ZW_TEXT, AI = window.ZW_AI;
  var LEGACY_KEY = 'zw_community_save_v1';
  var IDX_KEY = 'zw_community_idx_v1';
  var SAVE_PREFIX = 'zw_community_save_v1::';
  var saveIdx = { active: null, slots: [] };
  var state = null;
  var modalKind = null;
  var ui = {
    view: 'desk',
    feedIdx: null,
    lineupFilter: 'all', lineupQ: '',
    libTab: 'models', libVol: 'all', libStatus: 'all', libQ: '',
    aiBusy: null, aiErr: '',
    worldDraft: null,
    packErr: ''
  };

  var $app = document.getElementById('app');
  var $modal = document.getElementById('modalRoot');
  var $toast = document.getElementById('toast');

  // ---------- 工具 ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }
  function stripMd(s) {
    return esc(s).replace(/\*\*/g, '').replace(/📌\s*/g, '')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu, '')
      .replace(/[ \t]{2,}/g, ' ');
  }
  var toastTimer = null;
  function toast(msg) {
    if (!$toast) return;
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $toast.classList.remove('show'); }, 2600);
  }
  function download(filename, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    } catch (e) { toast('导出失败：' + e.message); }
  }
  function copyText(text, okMsg) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast(okMsg || '已复制'); } catch (e) { toast('复制失败，请手动选择'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg || '已复制'); }, fallback);
    } else fallback();
  }
  function splitLevels(s) {
    return String(s || '').split(/[\/,，、|]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function splitLines(s) {
    return String(s || '').split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function fmtTime(ts) {
    try {
      var d = new Date(ts || Date.now());
      function p(n) { return (n < 10 ? '0' : '') + n; }
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    } catch (e) { return ''; }
  }
  function readFileText(file, cb) {
    try {
      var r = new FileReader();
      r.onload = function () { cb(String(r.result || '')); };
      r.onerror = function () { toast('读取文件失败'); };
      r.readAsText(file);
    } catch (e) { toast('读取文件失败：' + e.message); }
  }

  // ---------- 多存档 ----------
  function newId() { return 's' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }
  function readIdx() {
    var idx = null;
    try { idx = JSON.parse(localStorage.getItem(IDX_KEY) || 'null'); } catch (e) { idx = null; }
    if (!idx || typeof idx !== 'object' || !Array.isArray(idx.slots)) idx = { slots: [] };
    return idx;
  }
  function writeIdx() {
    try { localStorage.setItem(IDX_KEY, JSON.stringify(saveIdx)); } catch (e) { toast('存档索引写入失败：' + e.message); }
  }
  function readSlot(id) {
    try {
      var s = JSON.parse(localStorage.getItem(SAVE_PREFIX + id) || 'null');
      return (s && s.v === 1 && s.world && s.cal) ? s : null;
    } catch (e) { return null; }
  }
  function writeSlot(id, s) {
    try { localStorage.setItem(SAVE_PREFIX + id, JSON.stringify(s)); return true; }
    catch (e) { toast('存档写入失败：' + e.message); return false; }
  }
  function slotById(id) {
    for (var i = 0; i < saveIdx.slots.length; i++) if (saveIdx.slots[i].id === id) return saveIdx.slots[i];
    return null;
  }
  function normalizeState(s) {
    if (!s.world.rules) s.world.rules = [];
    if (!s.world.customChips) s.world.customChips = { self: [], buy: [] };
    if (!s.world.customChips.self) s.world.customChips.self = [];
    if (!s.world.customChips.buy) s.world.customChips.buy = [];
    if (s.world.rivalOn == null) s.world.rivalOn = true;
    if (s.world.rivalLevel == null) s.world.rivalLevel = 1;
    if (s.world.eventOn == null) s.world.eventOn = true;
    if (!s.mods || typeof s.mods !== 'object') s.mods = { rep: 0, heat: 0, nextSales: 1 };
    if (s.mods.rep == null) s.mods.rep = 0;
    if (s.mods.heat == null) s.mods.heat = 0;
    if (!(Number(s.mods.nextSales) > 0)) s.mods.nextSales = 1;
    if (!s.fans || typeof s.fans !== 'object') s.fans = { activity: 55 };
    if (s.fans.activity == null) s.fans.activity = 55;
    (s.models || []).forEach(function (m) {
      if (!(Number(m.launchPrice) > 0)) m.launchPrice = Number(m.price) || 0;
      if (!(Number(m.minPrice) > 0)) m.minPrice = Math.min(Number(m.price) || 0, Number(m.launchPrice) || 0);
      if (!m.launchScale) m.launchScale = 'online';
    });
    if (!Array.isArray(s.rivals)) s.rivals = [];
    if (s.rivalSeq == null) s.rivalSeq = s.rivals.length;
    if (!Array.isArray(s.rivalMoves)) s.rivalMoves = [];
    if (!Array.isArray(s.reports)) s.reports = [];
  }
  function migrateLegacy() {
    var raw = null;
    try { raw = localStorage.getItem(LEGACY_KEY); } catch (e) { }
    if (!raw) return;
    try {
      var s = JSON.parse(raw);
      if (s && s.v === 1 && s.world && s.cal) {
        var id = newId();
        writeSlot(id, s);
        saveIdx.slots.push({ id: id, name: (s.world.company || '知未') + ' 宇宙', updatedAt: s.updatedAt || Date.now() });
        saveIdx.active = id;
        writeIdx();
      }
      localStorage.removeItem(LEGACY_KEY);
    } catch (e) { /* 旧档损坏就不动 */ }
  }
  function loadAll() {
    saveIdx = readIdx();
    if (!saveIdx.slots.length) migrateLegacy();
    if (!saveIdx.slots.length) saveIdx.active = null;
    else if (saveIdx.active === undefined) saveIdx.active = saveIdx.slots[saveIdx.slots.length - 1].id;
    else if (saveIdx.active !== null && !slotById(saveIdx.active)) saveIdx.active = null;
    state = saveIdx.active ? readSlot(saveIdx.active) : null;
    if (state) { normalizeState(state); E.syncPack(state); }
  }
  function saveState() {
    if (!state || !saveIdx.active) return;
    state.updatedAt = Date.now();
    writeSlot(saveIdx.active, state);
    var sl = slotById(saveIdx.active);
    if (sl) sl.updatedAt = state.updatedAt;
    writeIdx();
  }
  function startNewSlot(world) {
    var cur = slotById(saveIdx.active);
    var id;
    if (cur && !readSlot(cur.id)) { id = cur.id; cur.name = world.company + ' 宇宙'; cur.updatedAt = Date.now(); }
    else { id = newId(); saveIdx.slots.push({ id: id, name: world.company + ' 宇宙', updatedAt: Date.now() }); }
    saveIdx.active = id;
    state = E.newState(world);
    normalizeState(state);
    E.syncPack(state);
    writeSlot(id, state);
    writeIdx();
    ui.feedIdx = null; ui.worldDraft = null;
  }
  function switchSlot(id) {
    if (saveIdx.active === id && state) return;
    if (state && saveIdx.active) saveState();
    var s = readSlot(id);
    if (!s) { toast('这个存档读不出来'); return; }
    saveIdx.active = id;
    state = s; normalizeState(state); E.syncPack(state);
    writeIdx();
    ui.feedIdx = null; ui.worldDraft = null; ui.aiErr = ''; ui.packErr = '';
    render();
  }
  function exportSlotFile(id) {
    var s = readSlot(id);
    if (!s) { toast('这个存档读不出来'); return; }
    var sl = slotById(id);
    var obj = { kind: 'zhiwei-save', v: 1, name: sl ? sl.name : (s.world.company + ' 宇宙'), exportedAt: new Date().toISOString(), state: s };
    download('知未社区-存档-' + (sl ? sl.name : '存档').replace(/[\\/:*?"<>|]/g, '_') + '.json', JSON.stringify(obj, null, 1), 'application/json;charset=utf-8');
    toast('已导出存档文件');
  }
  function importSaveText(text) {
    var obj = null;
    try { obj = JSON.parse(String(text || '').trim()); } catch (e) { return { ok: false, error: '不是有效的 JSON：' + e.message }; }
    var s = obj && obj.state ? obj.state : obj;
    if (!s || s.v !== 1 || !s.world || !s.cal || !Array.isArray(s.models)) return { ok: false, error: '不像知未社区的存档（缺少 world / cal / models）' };
    normalizeState(s);
    var id = newId();
    var name = String((obj && obj.name) || (s.world.company || '知未') + ' 宇宙').slice(0, 30);
    writeSlot(id, s);
    saveIdx.slots.push({ id: id, name: name, updatedAt: s.updatedAt || Date.now() });
    saveIdx.active = id;
    state = s; E.syncPack(state);
    writeIdx();
    ui.feedIdx = null; ui.worldDraft = null; ui.aiErr = ''; ui.packErr = '';
    return { ok: true, name: name };
  }

  // ---------- 路由 ----------
  function parseHash() {
    var h = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    var views = ['desk', 'feed', 'lineup', 'library', 'archive', 'config'];
    return views.indexOf(h) >= 0 ? h : 'desk';
  }
  function setNav(view) {
    var links = document.querySelectorAll('[data-view]');
    for (var i = 0; i < links.length; i++) links[i].classList.toggle('on', links[i].getAttribute('data-view') === view);
  }

  // ---------- 渲染入口 ----------
  function render() {
    var ae = document.activeElement, aid = ae && ae.id, apos = null;
    if (aid && ae.setSelectionRange) { try { apos = ae.selectionStart; } catch (e) { } }
    ui.view = parseHash();
    setNav(ui.view);
    var html = '';
    if (ui.view === 'desk') html = renderDesk();
    else if (ui.view === 'feed') html = renderFeed();
    else if (ui.view === 'lineup') html = renderLineup();
    else if (ui.view === 'library') html = renderLibrary();
    else if (ui.view === 'config') html = renderSettings();
    else html = renderArchive();
    $app.innerHTML = '<div class="view">' + html + '</div>';
    if (aid) {
      var el = document.getElementById(aid);
      if (el) { el.focus(); if (apos != null && el.setSelectionRange) { try { el.setSelectionRange(apos, apos); } catch (e) { } } }
    }
  }

  // ============================================================
  // 运营台
  // ============================================================
  function renderWelcome() {
    var lv = A.LEVELS.join(' / ');
    var hint = saveIdx.slots.length ? '<p class="welcome-saves">已有 ' + saveIdx.slots.length + ' 个存档（可在「设置 → 存档管理」切换，或直接在这里开一个新宇宙）。</p>' : '';
    return '' +
      '<div class="welcome-hero">' +
        '<h1>知未社区</h1>' +
        '<p>你扮演官方，经营一个「品牌 + 粉丝社区」的沙盒。<br>空宇宙从零开局：没有预载机型，先定下品牌名与起点，之后每周发布、预热、调价、停产清库，结算时生成一整期社区战报。</p>' +
      '</div>' +
      '<form class="panel" data-form="create">' +
        '<h2 class="sec-title">创世设置 <span class="sub">默认沿用知未 / 知值 / 知优 / 知竞 与等级体系，都可以改</span></h2>' +
        '<div class="form-grid">' +
          '<div class="field"><label>母品牌（默认 知未）</label><input class="input" name="b_main" value="知未" maxlength="8"></div>' +
          '<div class="field"><label>子品牌（默认 知值）</label><input class="input" name="b_sub" value="知值" maxlength="8"></div>' +
          '<div class="field"><label>国际品牌（默认 知优）</label><input class="input" name="b_intl" value="知优" maxlength="8"></div>' +
          '<div class="field"><label>性能品牌（默认 知竞）</label><input class="input" name="b_perf" value="知竞" maxlength="8"></div>' +
          '<div class="field"><label>起始时间</label><div class="field-row">' +
            '<select class="select" name="startY" aria-label="起始年">' + yearOptions(24) + '</select>' +
            '<select class="select" name="startM" aria-label="起始月">' + monthOptions(4) + '</select>' +
            '<select class="select" name="startW" aria-label="起始周">' + weekOptions(1) + '</select>' +
          '</div></div>' +
          '<div class="field"><label>芯片锚点（100% 对照）</label><div class="field-row">' +
            '<input class="input" name="anchorName" value="骁龙870" maxlength="16" aria-label="锚点芯片名">' +
            '<input class="input" name="anchorPct" type="number" value="100" min="1" step="1" style="max-width:78px" aria-label="锚点百分比">' +
          '</div></div>' +
          '<div class="field wide"><label>等级体系（从低到高，用 / 分隔）</label>' +
            '<textarea class="textarea" name="levels" rows="2">' + esc(lv) + '</textarea></div>' +
        '</div>' +
        '<p class="form-hint" style="margin-top:10px">每月 10 周；停产后进入清库，含停产周第 6 个周期结束时下架。口碑 / 热度 / 销量 / 排名只是读数，没有输赢；现实友商参考到 2027 年，可用数据包把终点往后推。创世后品牌、等级、规则等都能在「设置 → 自定义体系」继续改。</p>' +
        '<div class="form-foot"><button type="submit" class="btn primary big">开始这个宇宙</button></div>' +
      '</form>' + hint;
  }
  function yearOptions(sel) { var o = ''; for (var y = 18; y <= 35; y++) o += '<option value="' + y + '"' + (y === sel ? ' selected' : '') + '>' + y + '年</option>'; return o; }
  function monthOptions(sel) { var o = ''; for (var m = 1; m <= 12; m++) o += '<option value="' + m + '"' + (m === sel ? ' selected' : '') + '>' + m + '月</option>'; return o; }
  function weekOptions(sel) { var o = ''; for (var w = 1; w <= 10; w++) o += '<option value="' + w + '"' + (w === sel ? ' selected' : '') + '>' + '第' + w + '周</option>'; return o; }

  function actionIcon(kind) {
    var p = '';
    if (kind === 'launch') p = '<path d="M12 5v14M5 12h14"/>';
    else if (kind === 'preheat') p = '<path d="M4 11l12-6v14L4 13z"/><path d="M7 14v4.5"/>';
    else if (kind === 'pricecut') p = '<path d="M12 5v14M6.5 13.5L12 19l5.5-5.5"/>';
    else p = '<rect x="6" y="6" width="12" height="12" rx="2"/>';
    return '<span class="act-ico"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg></span>';
  }

  function describePending(a) {
    var d = a.data || {};
    if (a.type === 'launch') {
      var sc = E.LAUNCH_SCALE[d.launchScale] || E.LAUNCH_SCALE.online;
      return '起售 ¥' + d.price + ' ｜ ' + E.chipShort(d.chip) + (d.chipPct != null && d.chipPct !== '' ? ' ' + d.chipPct + '%' : '') + ' ｜ ' + (d.battery || 5500) + 'mAh ｜ ' + (d.screenSize || 6.7) + ' 寸 ' + (d.screenMat || 'OLED') + ' ' + (d.refresh || 120) + 'Hz ｜ ' + (d.mainMP || 50) + 'MP' + (d.tele && d.tele !== '无' ? ' + ' + d.tele : '') + ' ｜ ' + sc.name + '（首销 ×' + sc.mult + '）';
    }
    if (a.type === 'preheat') {
      return d.hype + ' ｜ ' + (d.teaser || '') + (d.unknown ? ' ｜ 未公布：' + d.unknown : '');
    }
    if (a.type === 'pricecut') {
      var m = state && state.models.filter(function (x) { return x.id === d.modelId; })[0];
      var now = m ? m.price : 0;
      var after = d.mode === 'percent' ? Math.max(1, Math.round(now * (1 - Number(d.value) / 100))) : Math.max(1, now - Math.round(Number(d.value)));
      return '现价 ¥' + now + ' → ¥' + after + (d.mode === 'percent' ? '（-' + d.value + '%）' : '（直降 ' + d.value + ' 元）');
    }
    if (a.type === 'discontinue') {
      var left = state ? E.calIdx(state.cal) + 5 : 0;
      return '本周记停产，' + E.calLabel(E.idxToCal(left)) + ' 清库到期下架（含本周共 6 周）';
    }
    if (a.type === 'promo') {
      var pm = d.modelId && state ? state.models.filter(function (x) { return x.id === d.modelId; })[0] : null;
      var tier = E.PROMO_TIERS[Number(d.power)] || E.PROMO_TIERS[1];
      return (pm ? '「' + pm.name + '」' : '全系在售机型') + ' ｜ ' + tier.name + '档：本周周销量 ×' + tier.mult + '，热度 +' + tier.heat + (tier.rep ? '，口碑 ' + tier.rep : '');
    }
    return '';
  }

  function rivalOn() { return !(state && state.world && state.world.rivalOn === false); }

  function renderRivalMoves() {
    if (!state || !rivalOn() || !state.rivalMoves.length) return '';
    var html = '<section class="panel rival-moves"><h2 class="sec-title">友商反制 · 待回应 <span class="sub">已影响上周销量；跟降会加入本周待结算</span></h2><div class="rm-list">';
    state.rivalMoves.forEach(function (mv, i) {
      var typeTxt = mv.type === 'cut' ? '降价' : mv.type === 'promo' ? '促销' : '新机';
      html += '<div class="rm-row"><div class="rm-main">' +
        '<div class="rm-text"><span class="rm-tag rm-' + mv.type + '">' + typeTxt + '</span>' + esc(mv.text) + '</div>' +
        '<div class="rm-sub">' + (mv.targetModelId ? ('同价位在售：' + esc(mv.targetName) + '（¥' + (state.models.filter(function (m) { return m.id === mv.targetModelId; })[0] || {}).price + '）') : '同价位暂无在售机型') + '</div></div>' +
        '<div class="rm-ops">' +
        (mv.targetModelId ? '<button class="btn sm" data-act="rival-respond" data-i="' + i + '">跟降 ' + mv.suggestedCut + '%</button>' : '<button class="btn sm" data-act="rival-respond" data-i="' + i + '">发新机回应</button>') +
        '<button class="btn sm" data-act="rival-dismiss" data-i="' + i + '">不回应</button>' +
        '</div></div>';
    });
    html += '</div></section>';
    return html;
  }

  function eventCardHtml(rep, idx) {
    if (!rep || !rep.event) return '';
    var ev = rep.event;
    var h = '<div class="ev-card"><div class="ev-head"><span class="ev-tag">' + esc(ev.tag || '行业') + '</span><span class="ev-title">' + esc(ev.title) + '</span></div><div class="ev-body">' + esc(ev.body) + '</div>';
    if (ev.chosen) {
      var ef = ev.chosen.effects || {};
      h += '<div class="ev-chosen">官方回应：<b>' + esc(ev.chosen.label) + '</b> —— ' + esc(ev.chosen.result) + '<div class="ev-eff">效果：下周销量 ×' + (ef.sales || 1) + ' ｜ 口碑 ' + (ef.rep >= 0 ? '+' : '') + (ef.rep || 0) + ' ｜ 热度 ' + (ef.heat >= 0 ? '+' : '') + (ef.heat || 0) + '</div></div>';
    } else {
      h += '<div class="ev-opts">';
      ev.options.forEach(function (o) {
        var e2 = o.effects || {};
        var tip = '销量 ×' + (e2.sales || 1) + ' · 口碑 ' + (e2.rep >= 0 ? '+' : '') + (e2.rep || 0) + ' · 热度 ' + (e2.heat >= 0 ? '+' : '') + (e2.heat || 0);
        h += '<button class="btn sm" data-act="event-choose" data-i="' + idx + '" data-opt="' + esc(o.id) + '" title="' + esc(tip) + '">' + esc(o.label) + '</button>';
      });
      h += '</div><div class="ev-hint">选择一项应对：效果写入存档（下周销量倍率下次结算生效，口碑 / 热度长期生效）；不回应视为观望。</div>';
    }
    return h + '</div>';
  }
  function renderEventCard() {
    if (!state || !state.reports.length) return '';
    var idx = state.reports.length - 1;
    var rep = state.reports[idx];
    if (!rep || !rep.event || rep.event.chosen) return '';
    return '<section class="panel event-panel"><h2 class="sec-title">行业事件 · 待回应 <span class="sub">' + esc(rep.label) + ' 发生</span></h2>' + eventCardHtml(rep, idx) + '</section>';
  }

  function renderDesk() {
    if (!state) return renderWelcome();
    var st = E.stats(state);
    var curLabel = E.calLabel(state.cal);
    var horizon = E.isHorizon(state.cal);
    var disc = state.models.filter(function (m) { return m.status === 'discontinued'; })
      .sort(function (a, b) { return a.clearIdx - b.clearIdx; });
    var curIdx = E.calIdx(state.cal);
    var rOn = rivalOn();

    var html = '<div class="desk-top">' +
      '<span class="desk-date">' + esc(curLabel) + '</span>' +
      '<span class="badge acc">第 ' + (state.round + 1) + ' 期待结算</span>' +
      '<span class="badge">本月还剩 ' + (E.WEEKS_PER_MONTH - state.cal.w) + ' 周</span>' +
      '<span class="spacer"></span>' +
      '<button class="btn sm" data-act="toggle-rival" title="点击切换友商反制开关">友商反制 · ' + (rOn ? '开 · ' + E.rivalLevel(state).name : '关') + '</button>' +
      '<button class="btn sm danger" data-act="reset">重置存档</button>' +
      '</div>';
    if (horizon) html += '<div class="notice">已到友商参考终点（' + esc(E.horizonLabel()) + '）：现实友商参考到这里用完，之后的友商动态只作泛化描述；可在「设置 → 数据包」导入新友商并把终点往后推。</div>';
    var seaNow = E.promoSeasonOf(state.cal);
    var seaNext = E.nextPromoSeason(state.cal);
    if (seaNow) html += '<div class="notice info season-notice">本周是「' + esc(seaNow.name) + '」：全系在售机型周销量 ×' + seaNow.mult + '，热度 +' + seaNow.heat + '，适合叠加促销冲量。</div>';
    else if (seaNext && seaNext.weeksLeft > 0 && seaNext.weeksLeft <= 6) html += '<div class="notice season-soon">距「' + esc(seaNext.name) + '」还有 ' + seaNext.weeksLeft + ' 周（' + esc(seaNext.label) + '）：全系周销量 ×1.15，可提前备货。</div>';
    html += renderEventCard();

    html += '<div class="stat-grid">' +
      '<div class="stat"><div class="num">' + st.onSale + '<small>款</small></div><div class="lbl">在售机型</div></div>' +
      '<div class="stat"><div class="num">' + st.totalWan + '<small>万台</small></div><div class="lbl">在售累计销量</div></div>' +
      '<div class="stat"><div class="num">' + st.rep + '</div><div class="lbl">口碑（读数）</div></div>' +
      '<div class="stat"><div class="num">' + st.heat + '</div><div class="lbl">热度（读数）</div></div>' +
      '</div>';

    // 本周官方动作
    html += '<section class="panel">' +
      '<h2 class="sec-title">本周官方动作 <span class="sub">待结算 ' + state.pending.length + ' 项</span></h2>';
    if (state.pending.length) {
      html += '<div class="act-list">';
      state.pending.forEach(function (a, i) {
        html += '<div class="act-row">' + actionIcon(a.type) +
          '<div class="act-main"><div class="act-title">' + esc(E.actionTitle(a, state)) + '</div><div class="act-sub">' + esc(describePending(a)) + '</div></div>' +
          '<button class="x-btn" data-act="remove-pending" data-idx="' + i + '" title="移除" aria-label="移除">×</button></div>';
      });
      html += '</div>';
    } else {
      html += '<p class="dim" style="font-size:13px;margin-bottom:12px">还没有动作。可以先加官方动作，也可以直接结算一个「空周」。</p>';
    }
    html += '<div class="action-bar">' +
      '<button class="btn" data-act="open-action" data-kind="launch">发布新机</button>' +
      '<button class="btn" data-act="open-action" data-kind="preheat">预热</button>' +
      '<button class="btn" data-act="open-action" data-kind="pricecut"' + (st.onSale ? '' : ' disabled') + '>降价 / 调价</button>' +
      '<button class="btn" data-act="open-action" data-kind="discontinue"' + (st.onSale ? '' : ' disabled') + '>停产清库</button>' +
      '<button class="btn" data-act="open-action" data-kind="promo"' + (st.onSale ? '' : ' disabled') + '>促销活动</button>' +
      '</div>' +
      '<div class="settle-bar">' +
        '<div class="hint">结算后：' + esc(curLabel) + ' 的战报写入「社区」，周期推进到 <b>' + esc(E.calLabel(E.nextCal(state.cal))) + '</b>。</div>' +
        '<button class="btn primary big" data-act="settle">结算并推进一周 →</button>' +
      '</div>' +
      '</section>';

    html += renderRivalMoves();

    // 本周销量排行
    html += '<section class="panel"><h2 class="sec-title">本周销量排行 <span class="sub">' + (st.top.length ? '按最近一周销量' : '暂无在售机型') + '</span></h2>';
    if (st.top.length) {
      html += '<div class="rank-list">';
      st.top.forEach(function (t, i) {
        html += '<div class="rank-row"><span class="rank-no">' + (i + 1) + '</span><span class="rank-name">' + esc(t.name) + '</span>' +
          '<span class="rank-val">+' + t.weekSales + ' 万/周</span><span class="rank-cum">累计 ' + t.cumulative + ' 万</span></div>';
      });
      html += '</div>';
    } else {
      html += '<div class="empty">产品线还是空的——先发布第一款机型吧。</div>';
    }
    html += '</section>';

    // 清库倒计时
    html += '<section class="panel"><h2 class="sec-title">清库倒计时 <span class="sub">停产后含本周共 6 个周期，到期自动下架</span></h2>';
    if (disc.length) {
      html += '<div class="kv">';
      disc.forEach(function (m) {
        var left = m.clearIdx - curIdx;
        html += '<div class="kv-row"><span class="k">' + esc(m.name) + '</span><span class="v dim">' + esc(m.clearLabel) + ' 到期（还剩 ' + left + ' 周）</span></div>';
      });
      html += '</div>';
    } else html += '<p class="dim" style="font-size:13px">当前没有清库中的机型。</p>';
    html += '</section>';

    // 预热 & 方向
    html += '<section class="panel"><h2 class="sec-title">预热区与下轮方向</h2>';
    if (state.preheats.length) {
      state.preheats.forEach(function (p) {
        html += '<div class="pre-card"><div class="pre-t">' + esc(p.name) + '<span class="badge pre">' + esc(p.hype) + '</span>' +
          (p.level ? '<span class="badge">' + esc(p.level) + '级</span>' : '') + '</div>' +
          '<div class="pre-s">' + esc(p.teaser) + '</div>' +
          (p.unknown.length ? '<div class="pre-s dim">未公布：' + esc(p.unknown.join('、')) + '</div>' : '') + '</div>';
      });
    } else {
      html += '<p class="dim" style="font-size:13px;margin-bottom:8px">预热区是空的。</p>';
    }
    var dirs = E.possibleDirections(state);
    if (dirs.length) {
      html += '<ul class="list-dash" style="margin-top:10px">';
      dirs.forEach(function (d) { html += '<li>' + esc(d) + '</li>'; });
      html += '</ul>';
    }
    html += '</section>';
    return html;
  }

  // ============================================================
  // 社区 · 战报
  // ============================================================
  function renderFeed() {
    if (!state || !state.reports.length) {
      return '<div class="panel"><div class="empty"><b>还没有战报。</b><br>去运营台添加本周的官方动作，点「结算并推进一周」，第一期社区战报就会出现在这里。<br><br><a class="btn primary" href="#/desk">去运营台 →</a></div></div>';
    }
    var len = state.reports.length;
    if (ui.feedIdx == null || ui.feedIdx < 0 || ui.feedIdx >= len) ui.feedIdx = len - 1;
    var rep = state.reports[ui.feedIdx];
    var opts = '';
    for (var i = len - 1; i >= 0; i--) {
      var r = state.reports[i];
      opts += '<option value="' + i + '"' + (i === ui.feedIdx ? ' selected' : '') + '>第 ' + r.round + ' 期 · ' + esc(r.label) + (r.ai ? ' · AI' : '') + '</option>';
    }
    var busy = ui.aiBusy === ui.feedIdx;
    var html = '<div class="feed-top">' +
      '<select class="select grow" id="feedSelect" aria-label="选择期数">' + opts + '</select>' +
      '<button class="btn sm" data-act="export-md">导出 .md</button>' +
      '<button class="btn sm" data-act="copy-md">复制全文</button>' +
      '<button class="btn sm' + (busy ? '' : ' primary') + '" data-act="ai-enhance"' + (busy ? ' disabled' : '') + '>' + (busy ? 'AI 增强中…' : (rep.ai ? 'AI 重新增强' : 'AI 增强本期')) + '</button>' +
      '</div>';
    if (ui.aiErr) html += '<div class="notice">AI 增强失败：' + esc(ui.aiErr) + ' ｜ 本期仍显示本地引擎文本（离线保底）。</div>';
    html += renderReport(rep, ui.feedIdx);
    return html;
  }

  function reviewItemsHtml(items, rvName, repIdx) {
    var list = items.map(function (it, i) { return { it: it, i: i }; });
    list.sort(function (a, b) { return ((b.it.fb && b.it.fb.pinned) ? 1 : 0) - ((a.it.fb && a.it.fb.pinned) ? 1 : 0) || a.i - b.i; });
    var h = '<ol class="rv-list">';
    list.forEach(function (pair) {
      var it = pair.it, i = pair.i;
      var cls = it.kind === '对比友商' ? 'cmp' : (it.kind === 'AI 补评' ? 'ai' : '');
      var label = it.kind === '对比友商' ? '对比友商' : (it.kind === 'AI 补评' ? 'AI 补评' : '体验');
      var fb = it.fb || {};
      var isAiItem = it.kind === 'AI 补评';
      h += '<li class="' + cls + '"><span class="rv-kind">' + label + '</span>' +
        '<span class="rv-handle">@' + esc(it.handle) + '</span>：' + esc(it.text);
      if (fb.pinned) h += ' <span class="badge acc">置顶</span>';
      if (repIdx != null && rvName && !isAiItem) {
        h += '<span class="rv-fb">' +
          '<button type="button" class="fb-btn' + (fb.read ? ' on' : '') + '" data-act="fb-read" data-rep="' + repIdx + '" data-rv="' + esc(rvName) + '" data-i="' + i + '">' + (fb.read ? '已阅' : '已阅') + '</button>' +
          '<button type="button" class="fb-btn' + (fb.pinned ? ' on' : '') + '" data-act="fb-pin" data-rep="' + repIdx + '" data-rv="' + esc(rvName) + '" data-i="' + i + '">' + (fb.pinned ? '取消置顶' : '置顶') + '</button>' +
          '<button type="button" class="fb-btn' + (fb.reply ? ' on' : '') + '" data-act="fb-reply" data-rep="' + repIdx + '" data-rv="' + esc(rvName) + '" data-i="' + i + '">' + (fb.reply ? '改回复' : '回复') + '</button>' +
          '</span>';
      }
      if (fb.reply) h += '<div class="rv-reply"><b>官方回复</b>：' + esc(fb.reply) + '</div>';
      h += '</li>';
    });
    return h + '</ol>';
  }

  // 评价互动统计
  function fbStats(rep) {
    var read = 0, pin = 0, reply = 0;
    (rep.reviews || []).forEach(function (rv) {
      (rv.items || []).forEach(function (it) {
        if (!it.fb) return;
        if (it.fb.read) read++;
        if (it.fb.pinned) pin++;
        if (it.fb.reply) reply++;
      });
    });
    return { read: read, pin: pin, reply: reply };
  }

  // 分块渲染（把每个 section 做成独立的 panel，更清爽）
  function renderReport(rep, repIdx) {
    var n = 0;
    function panel(title, body, more) {
      n++;
      var num = n < 10 ? '0' + n : '' + n;
      return '<section class="panel rp-sec"><h3 class="rp-h"><span class="k">' + num + '</span><span class="t">' + title + '</span>' + (more ? '<span class="more">' + more + '</span>' : '') + '</h3>' + body + '</section>';
    }
    var ai = rep.ai || null;
    var h = '<div class="rp-head"><span class="rp-no">第 ' + rep.round + ' 期</span><span class="rp-date">' + esc(rep.label) + '</span>' +
      '<span class="rp-tag">知未社区 · 运营战报 · ' + (ai ? '本地引擎 + AI 增强（' + esc(ai.model) + '）' : '本地引擎生成') + '</span></div>';
    if (ai) h += '<div class="notice info ai-banner">AI 增强：' + esc(ai.provider || 'AI') + ' · ' + esc(ai.model) + ' ｜ 失败或关闭时自动使用本地保底文本</div>';

    // 01 官方口径
    var b1 = '';
    if (rep.actions.length) {
      b1 += '<div class="kv">';
      rep.actions.forEach(function (a) {
        b1 += '<div class="kv-row"><span class="k">' + esc(a.title.split(' · ')[0]) + '</span><span class="v">' + esc(a.official) + '</span></div>';
      });
      b1 += '</div>';
    } else b1 += '<p class="dim" style="font-size:13px">本周官方没有新动作（空周结算）。</p>';
    h += panel('官方口径', b1);

    // 01.5 行业事件卡
    if (rep.event) h += panel('行业事件卡', eventCardHtml(rep, repIdx != null ? repIdx : (state && state.reports ? state.reports.indexOf(rep) : 0)), '待回应 / 已回应');

    // 02 新品评价区
    var b2 = '';
    if (rep.reviews.length) {
      var fbs = fbStats(rep);
      rep.reviews.forEach(function (rv) {
        var items = rv.items.slice();
        var extra = ai && ai.reviews && ai.reviews[rv.name];
        if (extra && extra.length) items = items.concat(extra.map(function (x) { return { kind: 'AI 补评', handle: x.handle, text: x.text }; }));
        b2 += '<div class="rv-card"><div class="rv-head"><strong>' + esc(rv.name) + '</strong>' +
          (rv.level ? '<span class="badge">' + esc(rv.level) + '级</span>' : '') +
          '<span class="price">' + esc(rv.priceText) + '</span><span class="badge acc" style="margin-left:auto">' + items.length + ' 条</span></div>' +
          reviewItemsHtml(items, rv.name, repIdx) + '</div>';
      });
      if (fbs.read || fbs.pin || fbs.reply) b2 += '<p class="fb-summary">本期互动：已阅 ' + fbs.read + ' 条 ｜ 置顶 ' + fbs.pin + ' 条 ｜ 回复 ' + fbs.reply + ' 条 ｜ 粉丝活跃度 ' + (rep.fansActivity != null ? rep.fansActivity : E.fansActivity(state)) + '/100</p>';
    } else b2 = '<p class="dim" style="font-size:13px">本周没有新机发布，评价区留白。</p>';
    h += panel('新品评价区', b2, rep.reviews.length ? '本地 24 条：18 条体验 + 6 条对比同价位友商' + (ai ? '，另有 AI 补评' : '') + ' ｜ 可已阅 / 置顶 / 回复' : '');

    // 03 粉丝反响
    var b3 = '';
    var reactions = (ai && ai.reactions && ai.reactions.length) ? ai.reactions : rep.reactions;
    reactions.forEach(function (g) {
      b3 += '<div class="grp-title">' + esc(g.title) + '</div><div class="kv">';
      g.items.forEach(function (it) {
        b3 += '<div class="kv-row"><span class="k" style="min-width:86px;color:var(--accent)">@' + esc(it.handle) + '</span><span class="v">' + esc(it.text) + '</span></div>';
      });
      b3 += '</div>';
    });
    h += panel('粉丝反响', b3, '官方回复后附粉丝反响 · 粉丝活跃度 ' + (rep.fansActivity != null ? rep.fansActivity : E.fansActivity(state)) + '/100');

    // 04 预热区
    var b4 = '';
    if (rep.preheatArea.length) {
      rep.preheatArea.forEach(function (p) {
        b4 += '<div class="pre-card"><div class="pre-t">' + esc(p.name) + '<span class="badge pre">' + esc(p.hype) + '</span>' +
          (p.level ? '<span class="badge">' + esc(p.level) + '级</span>' : '') + '</div>' +
          '<div class="pre-s">' + esc(p.teaser) + '</div>' +
          (p.announced && p.announced.length ? '<div class="pre-s dim">已公布：' + esc(p.announced.join('、')) + '</div>' : '') +
          (p.unknown && p.unknown.length ? '<div class="pre-s dim">未公布：' + esc(p.unknown.join('、')) + '</div>' : '') +
          '</div>';
      });
    } else b4 = '<p class="dim" style="font-size:13px">本周没有预热中的机型。</p>';
    h += panel('预热区', b4);

    // 05 市场反馈
    var b5 = '';
    if (rep.market.length) {
      b5 += '<ul class="list-dash">';
      rep.market.forEach(function (m) { b5 += '<li>' + esc(m.name) + '（' + esc(m.label) + ' 上市，现价 ¥' + m.price + '）</li>'; });
      b5 += '</ul>';
    } else b5 = '<p class="dim" style="font-size:13px">近 6 周期暂无上市机型。</p>';
    h += panel('市场反馈', b5, '只写近 6 周期内上市产品');

    // 06 友商动态 + 供应链
    var b6 = '<ul class="list-dash">';
    var rivalLines = (ai && ai.rivals && ai.rivals.length) ? ai.rivals : rep.rivals;
    rivalLines.forEach(function (x) { b6 += '<li>' + esc(x) + '</li>'; });
    rep.supply.forEach(function (x) { b6 += '<li>' + esc(x) + '</li>'; });
    b6 += '</ul>';
    h += panel('友商动态 + 供应链', b6);

    // 07 友商反制
    var b7r = '';
    if (rep.rivalOn === false) {
      b7r = '<p class="dim" style="font-size:13px">友商反制开关已关闭：本周不模拟友商动作与竞争压力（可在运营台或设置里打开）。</p>';
    } else if (rep.rivalMoves && rep.rivalMoves.length) {
      b7r = '<ul class="list-dash">';
      rep.rivalMoves.forEach(function (mv) {
        b7r += '<li>' + esc(mv.text) + (mv.targetName ? '（同价位在售：' + esc(mv.targetName) + '，可跟降 ' + mv.suggestedCut + '% 回应）' : '（同价位暂无在售机型）') + '</li>';
      });
      b7r += '</ul>';
    } else b7r = '<p class="dim" style="font-size:13px">本周友商没有明显动作。</p>';
    h += panel('友商反制', b7r, rep.rivalOn === false ? '开关已关闭' : '已计入本周销量');

    // 08 秘书评估
    var b7 = '<ul class="list-dash">';
    var secLines = (ai && ai.secretary && ai.secretary.length) ? ai.secretary : rep.secretary;
    secLines.forEach(function (x) { b7 += '<li>' + esc(x) + '</li>'; });
    b7 += '</ul>';
    h += panel('秘书评估', b7);

    // 09 下轮粉丝投稿
    var b8 = '';
    var subs = E.submissionsOf(rep);
    var subSrc = (rep.ai && rep.ai.submissions && rep.ai.submissions.length) ? 'AI 代写' : (rep.subsLocal && rep.subsLocal.items && rep.subsLocal.items.length ? '本地换一批' : '本地引擎');
    subs.forEach(function (s) {
      b8 += '<div class="sub-item"><div class="sub-q"><b>@' + esc(s.handle) + '</b>：' + esc(s.text) + '</div><ul class="check-list">';
      (s.checklist || []).forEach(function (c) { b8 += '<li>' + esc(c) + '</li>'; });
      b8 += '</ul></div>';
    });
    b8 += '<div class="row-btns" style="margin-top:8px"><button class="btn sm" data-act="subs-ai">' + (ui.aiBusy === 'subs' ? 'AI 代写中…' : 'AI 代写投稿') + '</button><button class="btn sm" data-act="subs-local">本地换一批</button></div>';
    if (ui.aiErr && ui.aiErr.indexOf('投稿') >= 0) b8 += '<div class="notice" style="margin-top:8px">' + esc(ui.aiErr) + '</div>';
    h += panel('下轮粉丝投稿', b8, '每轮新增，附核对清单 · 当前：' + subSrc);

    // 10 清库倒计时
    var b9 = '';
    if (rep.clearance.length) {
      b9 += '<ul class="list-dash">';
      rep.clearance.forEach(function (c) { b9 += '<li>' + esc(c.name) + '：' + esc(c.dueLabel) + ' 到期（还剩 ' + c.left + ' 周）</li>'; });
      b9 += '</ul>';
    } else b9 = '<p class="dim" style="font-size:13px">当前没有清库中的机型。</p>';
    h += panel('清库倒计时', b9);

    // 11 读数 & 日期
    var st = rep.stats;
    var b10 = '<div class="kv">' +
      '<div class="kv-row"><span class="k">读数</span><span class="v">在售 ' + st.onSale + ' 款 ｜ 预热 ' + st.preheat + ' 款 ｜ 累计 ' + st.totalWan + ' 万台 ｜ 口碑 ' + st.rep + ' ｜ 热度 ' + st.heat + ' ｜ 性价比排名 ' + (st.rank ? st.rank + '/' + st.rankTotal : '—') + ' ｜ 粉丝活跃度 ' + (rep.fansActivity != null ? rep.fansActivity : st.fansActivity || 55) + '/100</span></div>';
    if (st.top.length) {
      b10 += '<div class="kv-row"><span class="k">本周榜</span><span class="v">' + st.top.map(function (t, i) { return (i + 1) + '. ' + esc(t.name) + '（+' + t.weekSales + ' 万）'; }).join(' ｜ ') + '</span></div>';
    }
    b10 += '</div><div class="rp-datebar"><span>当前：<b>' + esc(rep.label) + '</b></span><span>下轮：<b>' + esc(rep.nextLabel) + '</b></span></div>';
    if (rep.directions && rep.directions.length) {
      b10 += '<ul class="list-dash" style="margin-top:8px">';
      rep.directions.forEach(function (d) { b10 += '<li>' + esc(d) + '</li>'; });
      b10 += '</ul>';
    }
    h += panel('读数与下轮方向', b10);
    return h;
  }

  // ============================================================
  // 产品线
  // ============================================================
  var STATUS_TXT = { on_sale: '在售', discontinued: '停产清库', removed: '已下架' };

  function renderLineup() {
    if (!state) return '<div class="panel"><div class="empty"><b>还没有存档。</b><br>先在运营台完成创世设置，或去「设置 → 存档管理」切换已有存档。<br><br><a class="btn primary" href="#/desk">去运营台 →</a></div></div>';
    var curIdx = E.calIdx(state.cal);
    var models = state.models.slice().sort(function (a, b) { return (b.releaseIdx || 0) - (a.releaseIdx || 0) || (b.id > a.id ? 1 : -1); });
    var q = ui.lineupQ.trim().toLowerCase();
    var f = ui.lineupFilter;
    var list = models.filter(function (m) {
      if (f !== 'all' && m.status !== f) return false;
      if (q) {
        var hay = (m.name + ' ' + m.brand + ' ' + m.series + ' ' + m.level + ' ' + m.chip).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var html = '<div class="panel">' +
      '<h2 class="sec-title">我的产品线 <span class="sub">在售 ' + E.stats(state).onSale + ' 款 · 预热 ' + state.preheats.length + ' 款</span></h2>' +
      '<div class="toolbar">' +
        '<input class="input search" id="lineupSearch" placeholder="搜索名称 / 系列 / 芯片" value="' + esc(ui.lineupQ) + '" autocomplete="off">' +
      '</div>' +
      '<div class="filter-bar">' +
        ['all', 'on_sale', 'discontinued', 'removed'].map(function (k) {
          var label = k === 'all' ? '全部' : STATUS_TXT[k];
          return '<button class="f-btn' + (f === k ? ' on' : '') + '" data-act="lineup-filter" data-f="' + k + '">' + label + '</button>';
        }).join('') +
      '</div>';

    if (state.preheats.length && f === 'all' && !q) {
      html += '<div class="lib-vol-title">预热中</div>';
      state.preheats.forEach(function (p) {
        html += '<div class="pre-card"><div class="pre-t">' + esc(p.name) + '<span class="badge pre">' + esc(p.hype) + '</span>' +
          (p.level ? '<span class="badge">' + esc(p.level) + '级</span>' : '') +
          (p.brand ? '<span class="tag">' + esc(p.brand) + '</span>' : '') + '</div>' +
          '<div class="pre-s">' + esc(p.teaser) + '</div>' +
          (p.announced.length ? '<div class="pre-s dim">已公布：' + esc(p.announced.join('、')) + '</div>' : '') +
          (p.unknown.length ? '<div class="pre-s dim">未公布：' + esc(p.unknown.join('、')) + '</div>' : '') + '</div>';
      });
    }

    if (!state.models.length) {
      html += '<div class="empty">产品线里还没有机型。<br>去运营台「发布新机」，或者在预热区先埋一款。</div></div>';
      return html;
    }
    if (!list.length) {
      html += '<div class="empty">没有符合条件的机型。</div></div>';
      return html;
    }
    html += '<div class="cards">';
    list.forEach(function (m) {
      var firstSale = m.status === 'on_sale' && m.releaseIdx != null && curIdx <= m.releaseIdx + 2;
      var badge = m.status === 'on_sale' ? '<span class="badge on">在售</span>' :
        m.status === 'discontinued' ? '<span class="badge disc">停产清库</span>' : '<span class="badge removed">已下架</span>';
      html += '<article class="m-card">' +
        '<div class="m-top"><div class="m-name">' + esc(m.name) + '</div>' + badge + '</div>' +
        '<div class="m-sub">' + esc(m.brand) + ' · ' + esc(m.series) + ' · ' + esc(m.level) + '级 · ' + (m.kind === 'tablet' ? '平板' : '手机') + ' · ' + esc(m.releaseLabel || '') + ' 上市</div>' +
        '<div class="m-price">¥' + m.price + ' 起' + (firstSale ? ' <span class="badge acc" style="margin-left:4px">首销</span>' : '') + '</div>' +
        '<div class="m-specs">' + esc(E.chipShort(m.chip)) + (m.chipPct != null ? ' ' + m.chipPct + '%' : '') + ' ｜ ' + m.battery + 'mAh / ' + m.chargeW + 'W' + (m.wirelessW ? ' / 无线 ' + m.wirelessW + 'W' : '') + '<br>' +
          m.screenSize + ' 寸 ' + esc(m.screenMat) + ' ' + esc(m.resolution) + ' ' + m.refresh + 'Hz ' + m.peakNit + 'nit ｜ ' + m.mainMP + 'MP' + (m.tele !== '无' ? ' + ' + esc(m.tele) : '') + '<br>' +
          esc(m.ip) + ' ｜ ' + m.weight + 'g ｜ ' + m.storageStart + 'GB 起步</div>' +
        (m.note ? '<div class="m-note">' + esc(m.note) + '</div>' : '') +
        '<div class="m-foot">' +
          (m.status === 'on_sale' ? '<span>累计 ' + (m.cumulative || 0) + ' 万台</span><span>周销 +' + (m.weekSales || 0) + ' 万</span>' :
            m.status === 'discontinued' ? '<span>累计 ' + (m.cumulative || 0) + ' 万台</span><span>' + esc(m.clearLabel || '') + ' 下架（' + (m.clearIdx - curIdx) + ' 周）</span>' :
              '<span>累计 ' + (m.cumulative || 0) + ' 万台</span><span>' + esc(m.removedLabel || '') + ' 下架</span>') +
          (m.status === 'on_sale' ? '<button class="btn sm" data-act="benchmark" data-id="' + m.id + '" style="margin-left:auto">竞品对标</button>' : '') +
        '</div></article>';
    });
    html += '</div></div>';
    return html;
  }

  // ============================================================
  // 资料库
  // ============================================================
  function mergedChips(kind) {
    var base = kind === 'self' ? E.allChipsSelf() : E.allChipsBuy();
    if (state && state.world && state.world.customChips && state.world.customChips[kind]) {
      var seen = {}, out = base.slice();
      base.forEach(function (c) { seen[c[0]] = 1; });
      state.world.customChips[kind].forEach(function (c) { if (!seen[c[0]]) { out.push(c); seen[c[0]] = 1; } });
      return out;
    }
    return base;
  }
  function renderLibrary() {
    var html = '<div class="panel">' +
      '<h2 class="sec-title">资料库 <span class="sub">《全系配置合并》· ' + esc(L.period) + ' · ' + L.allModels.length + ' 款参考机型（仅查阅，不进存档）</span></h2>' +
      '<p class="lib-summary">这是旧存档里「知未宇宙」的在售机型合并档案，作为参考字典与设定灵感放在这里；你的新宇宙从零开始，不受它影响。芯片锚点表会叠加数据包与存档里的自定义芯片。</p>' +
      '<div class="filter-bar">' +
        '<button class="f-btn' + (ui.libTab === 'models' ? ' on' : '') + '" data-act="lib-tab" data-t="models">机型（' + L.allModels.length + '）</button>' +
        '<button class="f-btn' + (ui.libTab === 'chips' ? ' on' : '') + '" data-act="lib-tab" data-t="chips">芯片锚点</button>' +
        '<button class="f-btn' + (ui.libTab === 'eco' ? ' on' : '') + '" data-act="lib-tab" data-t="eco">知联配件</button>' +
      '</div>';
    if (ui.libTab === 'models') html += renderLibModels();
    else if (ui.libTab === 'chips') html += renderLibChips();
    else html += renderLibEco();
    return html + '</div>';
  }

  function renderLibModels() {
    var vols = [{ id: 'all', name: '全部四卷' }];
    L.volumes.forEach(function (v) { vols.push({ id: v.id, name: v.title.split('·')[0].trim() + ' ' + (v.title.split('·')[1] || '').trim() }); });
    var html = '<div class="toolbar">' +
      '<select class="select" id="libVol" aria-label="卷">' + vols.map(function (v) { return '<option value="' + v.id + '"' + (ui.libVol === v.id ? ' selected' : '') + '>' + esc(v.name) + '</option>'; }).join('') + '</select>' +
      '<select class="select" id="libStatus" aria-label="状态">' + [['all', '全部状态'], ['on_sale', '在售'], ['discontinued', '停产清库']].map(function (s) { return '<option value="' + s[0] + '"' + (ui.libStatus === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select>' +
      '<input class="input search" id="libSearch" placeholder="搜索机型 / 系列 / 芯片" value="' + esc(ui.libQ) + '" autocomplete="off">' +
      '</div>';
    var q = ui.libQ.trim().toLowerCase();
    var list = L.allModels.filter(function (m) {
      if (ui.libVol !== 'all' && m.vol !== ui.libVol) return false;
      if (ui.libStatus !== 'all' && m.statusTag !== ui.libStatus) return false;
      if (q) {
        var hay = (m.name + ' ' + m.series + ' ' + m.chip + ' ' + m.brand + ' ' + m.level).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    if (!list.length) return html + '<div class="empty">没有符合条件的机型。</div>';
    var curKey = '';
    var groups = [];
    list.forEach(function (m) {
      var k = m.vol + '|' + m.series;
      if (k !== curKey) { curKey = k; groups.push({ title: m.brand + ' · ' + m.series, items: [] }); }
      groups[groups.length - 1].items.push(m);
    });
    html += '<p class="lib-summary" style="margin:2px 0 4px">当前显示 ' + list.length + ' 款。点任意机型展开原始配置行。</p>';
    groups.forEach(function (g) {
      html += '<div class="lib-vol-title">' + esc(g.title) + '（' + g.items.length + '）</div>';
      g.items.forEach(function (m) {
        var badge = m.statusTag === 'on_sale' ? '<span class="badge on">在售</span>' : m.statusTag === 'discontinued' ? '<span class="badge disc">停产清库</span>' : '<span class="badge">' + esc(m.status) + '</span>';
        html += '<details class="model"><summary>' +
          '<span class="mn">' + esc(m.name) + '</span>' +
          (m.level ? '<span class="tag">' + esc(m.level) + '级</span>' : '') +
          (m.chip ? '<span class="mc">' + esc(E.chipShort(m.chip)) + (m.chipPct != null ? ' ' + m.chipPct + '%' : '') + '</span>' : '') +
          (m.date ? '<span class="mc">' + esc(m.date) + '</span>' : '') +
          badge +
          '<span class="mp">' + (m.priceMin != null ? '¥' + m.priceMin + ' 起' : '—') + '</span>' +
          '</summary><div class="mbody">' +
          '<div class="rawline">' + stripMd(m.raw) + '</div>' +
          (m.priceRaw ? '<div class="notes">价格：' + esc(m.priceRaw) + '</div>' : '') +
          (m.salesRaw ? '<div class="notes">销量：' + esc(m.salesRaw) + '</div>' : '') +
          (m.notes.length ? '<div class="notes">官方注记：' + esc(m.notes.join(' ｜ ')) + '</div>' : '') +
          '</div></details>';
      });
    });
    return html;
  }

  function renderLibChips() {
    var anchor = L.anchorText ? stripMd(L.anchorText).replace(/^📐\s*唯一锚点[^：]*：?/, '') : '';
    var h = '';
    if (anchor) h += '<p class="lib-summary">唯一锚点：' + anchor + '</p>';
    if (L.levels) h += '<p class="lib-summary">等级阶梯：' + stripMd(L.levels) + '</p>';
    var self = mergedChips('self'), buy = mergedChips('buy');
    h += '<div class="lib-vol-title">知芯（自研）' + (self.length > A.CHIPS_SELF.length ? ' · 含自定义 ' + (self.length - A.CHIPS_SELF.length) + ' 个' : '') + '</div><div class="chip-grid">';
    self.forEach(function (c) { h += '<div class="chip-cell"><span>' + esc(c[0]) + '</span><b>' + c[1] + '%</b></div>'; });
    h += '</div><div class="lib-vol-title">外购芯片对照（常用锚点）' + (buy.length > A.CHIPS_BUY.length ? ' · 含自定义 ' + (buy.length - A.CHIPS_BUY.length) + ' 个' : '') + '</div><div class="chip-grid">';
    buy.forEach(function (c) { h += '<div class="chip-cell"><span>' + esc(c[0]) + '</span><b>' + c[1] + '%</b></div>'; });
    h += '</div>';
    if (L.chipsText) h += '<p class="lib-summary" style="margin-top:12px;font-size:12px">原档案：' + stripMd(L.chipsText) + '</p>';
    return h;
  }

  function renderLibEco() {
    var t = (L.ecoText || '').split('\n').filter(function (x) { return x.trim(); }).map(function (x) { return stripMd(x.replace(/^#+\s*/, '').replace(/^>\s*/, '')); }).join('\n');
    return '<div class="lib-vol-title">知联生态与配件（原档案）</div><div class="pre-text">' + (t || '（无）') + '</div>';
  }

  function sparkSvg(vals, opts) {
    var w = 220, h = 56, pad = 4;
    if (!vals.length) return '';
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max === min) max = min + 1;
    var n = vals.length;
    var pts = vals.map(function (v, i) {
      var x = n === 1 ? w / 2 : pad + (w - pad * 2) * i / (n - 1);
      var y = pad + (h - pad * 2) * (1 - (v - min) / (max - min));
      return Math.round(x * 10) / 10 + ',' + Math.round(y * 10) / 10;
    }).join(' ');
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="' + ((opts && opts.color) || '#e8c35a') + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="' + pts + '"/></svg>';
  }
  function renderCurves() {
    var reps = (state && state.reports) || [];
    var head = '<h2 class="sec-title">读数曲线 <span class="sub">每期读数 · SVG 折线（不引第三方库）· 排名按越靠前越高画</span></h2>';
    if (!state) return '<section class="panel">' + head + '<p class="dim" style="font-size:13px">先有存档与战报才会出现曲线。</p></section>';
    if (reps.length < 2) return '<section class="panel">' + head + '<p class="dim" style="font-size:13px">至少结算 2 期后才会有折线。</p></section>';
    var series = [
      { name: '累计销量', unit: '万台', color: '#e8c35a', vals: reps.map(function (r) { return Number(r.stats.totalWan) || 0; }), show: function (r) { return r.stats.totalWan; } },
      { name: '口碑', unit: '/100', color: '#6fc3a5', vals: reps.map(function (r) { return Number(r.stats.rep) || 0; }), show: function (r) { return r.stats.rep; } },
      { name: '热度', unit: '/100', color: '#e58e6b', vals: reps.map(function (r) { return Number(r.stats.heat) || 0; }), show: function (r) { return r.stats.heat; } },
      { name: '性价比排名', unit: '', color: '#8fa8e8', vals: reps.map(function (r) { return r.stats.rank ? (r.stats.rankTotal + 1 - r.stats.rank) : 0; }), show: function (r) { return r.stats.rank ? (r.stats.rank + '/' + r.stats.rankTotal) : '—'; } }
    ];
    var h = '<section class="panel">' + head + '<div class="curve-grid">';
    series.forEach(function (s) {
      var last = reps[reps.length - 1];
      h += '<div class="curve-card"><div class="curve-head"><span class="curve-name">' + s.name + '</span><span class="curve-val">' + esc(s.show(last)) + ' ' + s.unit + '</span></div>' +
        sparkSvg(s.vals, { color: s.color }) +
        '<div class="curve-foot"><span>' + esc(reps[0].label) + '</span><span>' + esc(last.label) + '</span></div></div>';
    });
    return h + '</div></section>';
  }
  function renderAwards() {
    if (!state) return '';
    var aw = E.awards(state);
    var head = '<h2 class="sec-title">年度 / 季度榜单与奖项 <span class="sub">自动汇总已上市机型</span></h2>';
    if (!aw.years.length) return '<section class="panel">' + head + '<p class="dim" style="font-size:13px">还没有上市机型，暂无榜单。</p></section>';
    var h = '<section class="panel">' + head + '<div class="award-grid">';
    aw.years.forEach(function (y) {
      h += '<div class="award-card"><div class="award-year">' + y.year + ' 年度 <span class="dim">共上市 ' + y.count + ' 款</span></div><div class="award-list">';
      if (y.bestSeller) h += '<div class="award-row"><span class="aw-tag">年度畅销机</span><b>' + esc(y.bestSeller.name) + '</b><span class="dim">累计 ' + y.bestSeller.value + ' 万台</span></div>';
      if (y.diver) h += '<div class="award-row"><span class="aw-tag">年度跳水王</span><b>' + esc(y.diver.name) + '</b><span class="dim">¥' + y.diver.launchPrice + ' → ¥' + y.diver.minPrice + '（降 ¥' + y.diver.cut + '）</span></div>';
      if (y.valueKing) h += '<div class="award-row"><span class="aw-tag">年度性价比王</span><b>' + esc(y.valueKing.name) + '</b><span class="dim">性价比系数 ' + y.valueKing.score + '</span></div>';
      if (y.topBrand) h += '<div class="award-row"><span class="aw-tag">年度机海品牌</span><b>' + esc(y.topBrand.name) + '</b><span class="dim">' + y.topBrand.count + ' 款</span></div>';
      h += '</div><div class="aw-rank"><div class="lib-vol-title" style="margin-top:8px">年度销量榜</div>' + y.ranking.map(function (r, i) { return '<div class="rank-row"><span class="rank-no">' + (i + 1) + '</span><span class="rank-name">' + esc(r.name) + '</span><span class="rank-cum">' + r.cumulative + ' 万台</span></div>'; }).join('') + '</div></div>';
    });
    h += '</div>';
    if (aw.quarters.length) {
      h += '<div class="lib-vol-title" style="margin-top:12px">季度销量榜</div><div class="quarter-list">';
      aw.quarters.slice(0, 8).forEach(function (q) {
        h += '<div class="quarter-row"><b>' + esc(q.quarter) + '</b><span>' + q.ranking.map(function (r, i) { return (i + 1) + '. ' + esc(r.name) + '（' + r.cumulative + ' 万）'; }).join(' ｜ ') + '</span></div>';
      });
      h += '</div>';
    }
    h += '<div class="row-btns" style="margin-top:10px"><button class="btn sm primary" data-act="export-awards">导出榜单与奖项（.md）</button></div></section>';
    return h;
  }

  // ============================================================
  // 档案
  // ============================================================
  function renderArchive() {
    E.syncPack(state);
    var kv = '';
    if (L.levels) kv += '<div class="kv-row"><span class="k">等级图</span><span class="v">' + stripMd(L.levels) + '</span></div>';
    if (L.phoneRank) kv += '<div class="kv-row"><span class="k">手机排名</span><span class="v">' + stripMd(L.phoneRank) + '</span></div>';
    if (L.tabletRank) kv += '<div class="kv-row"><span class="k">平板排名</span><span class="v">' + stripMd(L.tabletRank) + '</span></div>';
    if (L.commonPhone) kv += '<div class="kv-row"><span class="k">通用(手机)</span><span class="v">' + stripMd(L.commonPhone) + '</span></div>';
    if (L.commonTablet) kv += '<div class="kv-row"><span class="k">通用(平板)</span><span class="v">' + stripMd(L.commonTablet) + '</span></div>';
    if (L.clearance) kv += '<div class="kv-row"><span class="k">清库倒计时</span><span class="v">' + stripMd(L.clearance) + '</span></div>';

    var html = '<section class="panel"><h2 class="sec-title">档案 <span class="sub">等级图 · 永久规则 · 友商库</span></h2>' +
      '<div class="kv">' + kv + '</div></section>';

    html += renderCurves();
    html += renderAwards();

    var extras = E.getExtras();
    var customRules = (state && state.world && state.world.rules) ? state.world.rules : [];
    var totalRules = A.RULES.length + customRules.length + extras.rules.length;
    html += '<section class="panel"><h2 class="sec-title">永久规则 <span class="sub">' + totalRules + ' 条 · 归档 ' + A.RULES.length + (customRules.length ? ' + 自定义 ' + customRules.length : '') + (extras.rules.length ? ' + 数据包 ' + extras.rules.length : '') + ' · 作为写作口径参考</span></h2><div class="rules-list">';
    A.RULES.forEach(function (r, i) {
      var del = /^已删/.test(r);
      html += '<div class="rule' + (del ? ' deleted' : '') + '"><span class="no">' + (i + 1) + '</span><span class="tx">' + esc(r) + '</span></div>';
    });
    var no = A.RULES.length;
    customRules.forEach(function (r) { no++; html += '<div class="rule custom"><span class="no">' + no + '</span><span class="tx">' + esc(r) + '</span><span class="rule-tag">自定义</span></div>'; });
    extras.rules.forEach(function (r) { no++; html += '<div class="rule custom"><span class="no">' + no + '</span><span class="tx">' + esc(r) + '</span><span class="rule-tag">数据包</span></div>'; });
    html += '</div></section>';

    var comps = E.allComps();
    html += '<section class="panel"><h2 class="sec-title">友商库 <span class="sub">' + comps.length + ' 款机型（内置 ' + A.COMPETITORS.length + (extras.competitors.length ? ' + 数据包 ' + extras.competitors.length : '') + '）· 用于「对比友商」「友商动态」与「友商反制」</span></h2>' +
      '<div class="rival-scroll"><table class="rival-table"><thead><tr><th>机型</th><th>芯片</th><th class="r">锚点%</th><th class="r">起售价</th><th>定位</th></tr></thead><tbody>';
    comps.forEach(function (c) {
      html += '<tr><td>' + esc(c.name) + '</td><td>' + esc(c.chip) + '</td><td class="r">' + c.pct + '%</td><td class="r">¥' + c.price + '</td><td>' + esc(c.tag) + '</td></tr>';
    });
    html += '</tbody></table></div></section>';

    html += '<section class="panel"><h2 class="sec-title">关于</h2><p class="dim" style="font-size:13px">玩法、更新日志与联系方式见 <a href="about.html">关于页</a>；AI、数据包与存档在「设置」里管理。</p></section>';
    return html;
  }

  // ============================================================
  // 设置（存档 / 友商反制 / AI / 数据包 / 自定义体系）
  // ============================================================
  function draftFromWorld() {
    var w = state.world;
    return {
      company: w.company || '',
      brands: (w.brands || []).map(function (b) { return { id: b.id || '', name: b.name || '', role: b.role || '' }; }),
      levelsText: (w.levels || A.LEVELS).join(' / '),
      anchorName: w.anchorName || '骁龙870',
      anchorPct: w.anchorPct || 100,
      chipsSelf: ((w.customChips && w.customChips.self) || []).map(function (c) { return [c[0], c[1]]; }),
      chipsBuy: ((w.customChips && w.customChips.buy) || []).map(function (c) { return [c[0], c[1]]; }),
      rulesText: (w.rules || []).join('\n')
    };
  }
  function syncDraftFromDom() {
    var d = ui.worldDraft; if (!d) return;
    function val(sel) { var el = $app.querySelector(sel); return el ? el.value : null; }
    var v;
    v = val('[data-draft="company"]'); if (v != null) d.company = v;
    v = val('[data-draft="anchorName"]'); if (v != null) d.anchorName = v;
    v = val('[data-draft="anchorPct"]'); if (v != null) d.anchorPct = v;
    v = val('[data-draft="levels"]'); if (v != null) d.levelsText = v;
    v = val('[data-draft="rules"]'); if (v != null) d.rulesText = v;
    var bs = $app.querySelectorAll('[data-draft-brand]');
    for (var i = 0; i < bs.length; i++) {
      var bi = Number(bs[i].getAttribute('data-draft-brand')), bk = bs[i].getAttribute('data-k');
      if (d.brands[bi]) d.brands[bi][bk] = bs[i].value;
    }
  }

  function renderSettings() {
    var html = '';
    // ----- 1) 存档管理 -----
    html += '<section class="panel"><h2 class="sec-title">存档管理 <span class="sub">本地多存档 · 存在当前浏览器（localStorage）</span></h2>';
    html += '<div class="row-btns">' +
      '<button class="btn sm" data-act="new-save">新建空存档（去创世）</button>' +
      '<button class="btn sm" data-act="import-save-paste">粘贴 JSON 导入存档</button>' +
      '<label class="btn sm file-btn">导入存档文件<input type="file" id="saveFile" accept=".json,application/json" hidden></label>' +
      '</div>';
    if (!saveIdx.slots.length) html += '<p class="dim" style="font-size:13px;margin-top:10px">还没有存档。</p>';
    else {
      html += '<div class="save-list">';
      saveIdx.slots.forEach(function (sl) {
        var s = readSlot(sl.id);
        var meta = '';
        if (s) meta = '第 ' + (s.round + 1) + ' 期待结算 · 在售 ' + E.stats(s).onSale + ' 款 · ' + E.calLabel(s.cal) + ' · 更新于 ' + fmtTime(sl.updatedAt);
        else meta = '空槽位（尚未创世）· 更新于 ' + fmtTime(sl.updatedAt);
        var cur = saveIdx.active === sl.id && state;
        html += '<div class="save-row' + (cur ? ' on' : '') + '"><div class="save-main"><div class="save-name">' + esc(sl.name) + (cur ? ' <span class="badge acc">当前</span>' : '') + '</div><div class="save-meta">' + esc(meta) + '</div></div>' +
          '<div class="save-ops">' +
          (cur ? '' : '<button class="btn sm" data-act="slot-switch" data-id="' + sl.id + '">切换</button>') +
          '<button class="btn sm" data-act="slot-rename" data-id="' + sl.id + '">重命名</button>' +
          '<button class="btn sm" data-act="slot-export" data-id="' + sl.id + '">导出</button>' +
          '<button class="btn sm danger" data-act="slot-delete" data-id="' + sl.id + '">删除</button>' +
          '</div></div>';
      });
      html += '</div>';
    }
    html += '</section>';

    // ----- 2) 友商反制开关 -----
    if (state) {
      var on = rivalOn();
      var rivals = state.rivals || [];
      html += '<section class="panel"><h2 class="sec-title">友商反制与竞争压力 <span class="sub">开关 · 默认开</span></h2>' +
        '<div class="switch-row"><div class="switch-info"><div class="switch-t">' + (on ? '已开启' : '已关闭') + '</div>' +
        '<div class="switch-d">开启后：每周结算时友商按价位降价 / 促销 / 发新机；同价位性价比更强的友商会压低你的周销量（每个约 -9%，最多 -45%，弱于你的对手则 +4% 最多 +12%）；运营台会出现「友商反制 · 待回应」，可跟降或不理会。关闭后不模拟任何友商动作与压力，回到自由杀。</div></div>' +
        '<button type="button" class="switch' + (on ? ' on' : '') + '" data-act="toggle-rival" role="switch" aria-checked="' + on + '" aria-label="友商反制开关"><span class="knob"></span></button></div>' +
        '<div class="lv-row"><div class="lv-t">友商难度</div><div class="seg">' +
          E.RIVAL_LEVELS.map(function (l) { return '<button type="button" class="seg-btn' + (E.rivalLevel(state).id === l.id ? ' on' : '') + '" data-act="rival-level" data-lv="' + l.id + '">' + l.name + '</button>'; }).join('') +
        '</div><div class="lv-d">' + esc(E.rivalLevel(state).desc) + '：竞争压力 0.5x / 1x / 1.5x 按档缩放，友商降价 / 促销 / 发新机的频率也随档变化。</div></div>' +
        (rivals.length ? '<div class="rm-roster"><div class="lib-vol-title" style="margin-top:12px">当前友商阵容（' + rivals.length + ' 家，下次结算按此模拟）</div><div class="roster-list">' +
          rivals.slice(0, 24).map(function (r) { return '<span class="roster-item">' + esc(r.name) + ' <b>¥' + r.price + '</b> · ' + esc(r.chip || '') + ' ' + r.pct + '%' + (r.point ? ' · ' + esc(r.point) : '') + '</span>'; }).join('') +
          (rivals.length > 24 ? '<span class="roster-item dim">等 ' + rivals.length + ' 家</span>' : '') +
          '</div><button class="btn sm" style="margin-top:8px" data-act="rival-reset">重置友商阵容（下次结算按内置友商重选）</button></div>' : '<p class="dim" style="font-size:12.5px;margin-top:8px">还没有生成友商阵容：下次结算时按价位从友商库选出初始阵容。</p>') +
        '</section>';

      // ----- 2.5) 行业事件卡开关 -----
      var evOn = !(state.world && state.world.eventOn === false);
      html += '<section class="panel"><h2 class="sec-title">行业事件卡 <span class="sub">开关 · 默认开</span></h2>' +
        '<div class="switch-row"><div class="switch-info"><div class="switch-t">' + (evOn ? '已开启' : '已关闭') + '</div>' +
        '<div class="switch-d">开启后：每周结算有 15% 概率抽 1 张事件卡（16 张事件池：芯片涨价、缺货、拆机质疑、平台补贴、降价潮、粉丝见面会等），每张带 2~3 个应对选项；选项会改变下周销量倍率、口碑与热度并写入战报。本周有事件时，运营台会出现「行业事件 · 待回应」。关闭后不再触发事件卡。</div></div>' +
        '<button type="button" class="switch' + (evOn ? ' on' : '') + '" data-act="toggle-event" role="switch" aria-checked="' + evOn + '" aria-label="行业事件卡开关"><span class="knob"></span></button></div></section>';
    }

    // ----- 3) AI 增强 -----
    var cfg = AI.load();
    var statusTxt = cfg.enabled ? (cfg.key ? '已开启：使用 ' + esc(AI.presetName(cfg.preset)) + ' · ' + esc(cfg.model) : '已开启但还没填 Key：仍走本地引擎') : '未开启：全程本地引擎（离线可玩）';
    html += '<section class="panel"><h2 class="sec-title">AI 增强 <span class="sub">自带免费 Key · 可随时关闭 · 失败自动回退本地文本</span></h2>' +
      '<form data-form="ai-save">' +
      '<div class="switch-row"><div class="switch-info"><div class="switch-t">' + (cfg.enabled ? 'AI 增强已启用' : 'AI 增强未启用') + '</div><div class="switch-d">开启后，结算完会自动请求 AI 重写「秘书评估 / 友商动态 / 粉丝反响」，并给新机追加 4 条「AI 补评」；结果写入存档，可随时点「AI 重新增强」。关闭、超时、报错、跨域被拦、没填 Key 时都自动使用本地引擎文本，不填 Key 也能完整玩。</div></div>' +
      '<button type="button" class="switch' + (cfg.enabled ? ' on' : '') + '" data-act="toggle-ai" role="switch" aria-checked="' + cfg.enabled + '" aria-label="AI 增强开关"><span class="knob"></span></button></div>' +
      '<p class="ai-status">当前状态：' + statusTxt + '</p>' +
      '<div class="form-grid" style="margin-top:10px">' +
        '<div class="field wide"><label>服务商预设（都是 OpenAI 兼容接口，免费额度与可用模型服务商随时会变）</label><select class="select" id="aiPreset" name="preset">' +
          AI.PRESETS.map(function (p) { return '<option value="' + p.id + '"' + (cfg.preset === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') +
        '</select></div>' +
        '<div class="field wide"><label>接口地址（POST chat/completions）</label><input class="input" name="base" value="' + esc(cfg.base) + '" placeholder="https://…/chat/completions" autocomplete="off"></div>' +
        '<div class="field"><label>模型名</label><input class="input" name="model" value="' + esc(cfg.model) + '" placeholder="例：glm-4-flash" autocomplete="off"></div>' +
        '<div class="field"><label>API Key（只存在本机浏览器）</label><input class="input" name="key" type="password" value="' + esc(cfg.key) + '" placeholder="粘贴你的 Key" autocomplete="off"></div>' +
      '</div>' +
      '<p class="form-hint" style="margin-top:8px">扩展子功能（勾选后才会请求 AI，未勾选 / 失败均回退本地生成）：</p>' +
      '<div class="checks">' +
        '<label class="chk"><input type="checkbox" name="sub_names"' + (AI.subOn(cfg, 'names') ? ' checked' : '') + '> AI 一键起名（发布弹窗）</label>' +
        '<label class="chk"><input type="checkbox" name="sub_replies"' + (AI.subOn(cfg, 'replies') ? ' checked' : '') + '> AI 代写官方回复（评价回复弹窗）</label>' +
        '<label class="chk"><input type="checkbox" name="sub_submissions"' + (AI.subOn(cfg, 'submissions') ? ' checked' : '') + '> AI 代写粉丝投稿（战报投稿区）</label>' +
      '</div>' +
      '<p class="form-hint" style="margin-top:8px">Key 不会写入网页代码、不经过任何中间服务器，只由你的浏览器直接发给你选的服务商。公用电脑建议用完清空；若浏览器提示跨域（Failed to fetch），换一家预设或用「自定义」填可用地址即可。免费档通常有速率与次数限制。</p>' +
      '<div class="row-btns" style="margin-top:6px"><button type="submit" class="btn sm primary">保存 AI 设置</button><button type="button" class="btn sm" data-act="ai-test">测试连接</button></div>' +
      '</form></section>';

    // ----- 4) 数据包 -----
    var extras = E.getExtras();
    html += '<section class="panel"><h2 class="sec-title">数据包 <span class="sub">追加友商 / 芯片 / 规则，并把 2027 参考终点往后推</span></h2>';
    if (!state) html += '<p class="dim" style="font-size:13px">先到运营台创世或切换一个存档，才能给当前宇宙导入数据包。</p>';
    else {
      html += '<div class="kv">' +
        '<div class="kv-row"><span class="k">参考终点</span><span class="v"><b>' + esc(E.horizonLabel()) + '</b>' + (extras.horizonLabel ? '（已由数据包推进；内置参考到 2027年1月第1周）' : '（内置参考到 2027年1月第1周）') + '</span></div>' +
        '<div class="kv-row"><span class="k">当前数据包</span><span class="v">' + (extras.name ? esc(extras.name) + (extras.version ? ' · v' + esc(extras.version) : '') : '未导入') + '</span></div>' +
        '<div class="kv-row"><span class="k">已追加内容</span><span class="v">友商 ' + extras.competitors.length + ' 款 ｜ 外购芯片 ' + extras.chipsBuy.length + ' ｜ 知芯 ' + extras.chipsSelf.length + ' ｜ 规则 ' + extras.rules.length + ' 条' + (extras.competitors.length ? '（' + esc(extras.competitors.slice(0, 6).map(function (c) { return c.name; }).join('、')) + (extras.competitors.length > 6 ? ' 等' : '') + '）' : '') + '</span></div>' +
        '</div>';
      html += '<div class="row-btns" style="margin-top:10px">' +
        '<label class="btn sm primary file-btn">导入数据包文件（.json）<input type="file" id="packFile" accept=".json,application/json" hidden></label>' +
        '<button class="btn sm" data-act="pack-paste">粘贴 JSON 导入</button>' +
        '<button class="btn sm" data-act="pack-export">导出当前数据包模板</button>' +
        '<button class="btn sm danger" data-act="pack-clear"' + (state.world.pack ? '' : ' disabled') + '>清空数据包</button>' +
        '</div>' +
        '<div class="row-btns" style="margin-top:8px">' +
          A.PACKS.map(function (p) { return '<button class="btn sm" data-act="pack-preset" data-id="' + p.id + '">导入示例包 · ' + esc(p.label) + '</button>'; }).join('') +
          '<button class="btn sm" data-act="pack-export-world">把当前自定义体系导出为数据包</button>' +
        '</div>';
      if (ui.packErr) html += '<div class="notice" style="margin-top:10px">导入失败：' + esc(ui.packErr) + '</div>';
      html += '<p class="form-hint" style="margin-top:10px">数据包格式（zhiwei-community-pack/1）：competitors: [{name, price, chip, pct, tag}]，chipsBuy / chipsSelf: [[名称, 百分比]]，rules: ["规则文字"]，horizon: "28年1月第1周"（不能早于 2027年1月第1周）。导入按名称去重合并，不改当前存档已有的机型与战报。导出模板里带 examples 示例，照着改即可。</p>';
    }
    html += '</section>';

    // ----- 5) 自定义体系 -----
    html += '<section class="panel"><h2 class="sec-title">自定义体系 <span class="sub">品牌 / 等级 / 锚点 / 芯片 / 规则，默认沿用知未那套，都可增删改</span></h2>';
    if (!state) html += '<p class="dim" style="font-size:13px">先到运营台创世或切换一个存档，才能编辑当前宇宙的体系。</p>';
    else {
      if (!ui.worldDraft) ui.worldDraft = draftFromWorld();
      var d = ui.worldDraft;
      html += '<form data-form="world"><div class="form-grid">' +
        '<div class="field"><label>公司名</label><input class="input" data-draft="company" value="' + esc(d.company) + '" maxlength="12"></div>' +
        '<div class="field"><label>芯片锚点（100% 对照）</label><div class="field-row">' +
          '<input class="input" data-draft="anchorName" value="' + esc(d.anchorName) + '" maxlength="16" aria-label="锚点芯片名">' +
          '<input class="input" data-draft="anchorPct" type="number" min="1" step="1" value="' + esc(d.anchorPct) + '" style="max-width:88px" aria-label="锚点百分比">' +
        '</div></div>' +
        '<div class="field wide"><label>品牌（名称 + 定位；改名不影响已发布机型的归属文字）</label><div class="brand-rows">';
      d.brands.forEach(function (b, i) {
        html += '<div class="brand-row"><input class="input" data-draft-brand="' + i + '" data-k="name" value="' + esc(b.name) + '" maxlength="10" aria-label="品牌名 ' + (i + 1) + '">' +
          '<input class="input" data-draft-brand="' + i + '" data-k="role" value="' + esc(b.role) + '" maxlength="12" aria-label="定位 ' + (i + 1) + '">' +
          '<button type="button" class="btn sm danger" data-act="brand-del" data-i="' + i + '"' + (d.brands.length <= 1 ? ' disabled' : '') + ' aria-label="删除品牌">删</button></div>';
      });
      html += '</div><button type="button" class="btn sm" data-act="brand-add" style="margin-top:6px">+ 添加品牌</button></div>' +
        '<div class="field wide"><label>等级体系（从低到高，用 / 分隔）</label><textarea class="textarea" data-draft="levels" rows="2">' + esc(d.levelsText) + '</textarea></div>' +
        '<div class="field wide"><label>自定义知识芯片（知芯 · [名称, 百分比]）</label><div class="chips-edit">' +
          (d.chipsSelf.length ? d.chipsSelf.map(function (c, i) { return '<span class="chip-pill">' + esc(c[0]) + ' <b>' + c[1] + '%</b><button type="button" class="x-mini" data-act="chip-del" data-kind="self" data-i="' + i + '" aria-label="删除芯片">×</button></span>'; }).join('') : '<span class="dim" style="font-size:12.5px">暂无</span>') +
          '</div><button type="button" class="btn sm" data-act="chip-add" data-kind="self" style="margin-top:6px">+ 添加知芯</button></div>' +
        '<div class="field wide"><label>自定义外购芯片</label><div class="chips-edit">' +
          (d.chipsBuy.length ? d.chipsBuy.map(function (c, i) { return '<span class="chip-pill">' + esc(c[0]) + ' <b>' + c[1] + '%</b><button type="button" class="x-mini" data-act="chip-del" data-kind="buy" data-i="' + i + '" aria-label="删除芯片">×</button></span>'; }).join('') : '<span class="dim" style="font-size:12.5px">暂无</span>') +
          '</div><button type="button" class="btn sm" data-act="chip-add" data-kind="buy" style="margin-top:6px">+ 添加外购芯片</button></div>' +
        '<div class="field wide"><label>自定义规则（一行一条，追加到档案规则列表，同时发给 AI 作口径参考）</label><textarea class="textarea" data-draft="rules" rows="3" placeholder="例：每年 3 月固定开一次粉丝见面会">' + esc(d.rulesText) + '</textarea></div>' +
        '</div>' +
        '<div class="row-btns" style="margin-top:10px"><button type="submit" class="btn sm primary">保存体系</button><button type="button" class="btn sm" data-act="world-reset">还原未保存改动</button></div></form>';
    }
    html += '</section>';
    return html;
  }

  // ============================================================
  // 弹窗 / 表单
  // ============================================================
  function openModal(html, kind) {
    modalKind = kind || null;
    $modal.innerHTML = '<div class="modal-mask" data-mask="1"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
    document.body.style.overflow = 'hidden';
    var first = $modal.querySelector('input:not([type=hidden]), select, textarea');
    if (first) setTimeout(function () { try { first.focus(); } catch (e) { } }, 30);
  }
  function closeModal() {
    modalKind = null;
    $modal.innerHTML = '';
    document.body.style.overflow = '';
  }

  function modalHead(title) {
    return '<div class="modal-head"><h3>' + title + '</h3><button type="button" class="x-btn" data-act="modal-close" aria-label="关闭">×</button></div>';
  }
  function chipPresetOptions() {
    var o = '<option value="">— 从预设选（也可手填） —</option>';
    var self = mergedChips('self'), buy = mergedChips('buy');
    o += '<optgroup label="知芯（自研）">';
    self.forEach(function (c) { o += '<option value="' + esc(c[0]) + '|' + c[1] + '">' + esc(c[0]) + '（' + c[1] + '%）</option>'; });
    o += '</optgroup><optgroup label="外购芯片">';
    buy.forEach(function (c) { o += '<option value="' + esc(c[0]) + '|' + c[1] + '">' + esc(c[0]) + '（' + c[1] + '%）</option>'; });
    return o + '</optgroup>';
  }
  function brandOptions(sel) {
    return state.world.brands.map(function (b) { return '<option value="' + esc(b.name) + '"' + (b.name === sel ? ' selected' : '') + '>' + esc(b.name) + '（' + esc(b.role) + '）</option>'; }).join('');
  }
  function levelOptions(sel, withEmpty) {
    var o = withEmpty ? '<option value="">— 不指定 —</option>' : '';
    return o + state.world.levels.map(function (l) { return '<option value="' + esc(l) + '"' + (l === sel ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('');
  }

  function openActionModal(kind) {
    if (!state) return;
    var html = '';
    if (kind === 'launch') {
      html = modalHead('发布新机') +
        '<p class="form-hint">发布即上市：本周结算时计入首销（3 周内带「首销」），并生成 24 条本地评价（开启 AI 时再追加 AI 补评）。</p>' +
        '<form data-form="launch"><div class="form-grid">' +
          '<div class="field"><label>机型名称 <b>*</b> <button type="button" class="mini-link" data-act="ai-names">AI 起名</button></label><input class="input" name="name" maxlength="24" placeholder="例：知值Note 5 Pro" required><div class="sug-box" data-sugs></div></div>' +
          '<div class="field"><label>品牌 <b>*</b></label><select class="select" name="brand">' + brandOptions(state.world.brands[0].name) + '</select></div>' +
          '<div class="field"><label>系列</label><input class="input" name="series" maxlength="24" placeholder="例：知值Note 系列"></div>' +
          '<div class="field"><label>等级</label><select class="select" name="level">' + levelOptions('标准') + '</select></div>' +
          '<div class="field"><label>品类</label><select class="select" name="kind"><option value="phone">手机</option><option value="tablet">平板</option></select></div>' +
          '<div class="field"><label>发布会规模</label><select class="select" name="launchScale"><option value="online">线上发布（首销 ×1.0）</option><option value="live">直播发布（首销 ×1.12，热度 +3）</option><option value="offline">线下发布会（首销 ×1.25，热度 +6，口碑 +1）</option></select></div>' +
          '<div class="field"><label>芯片预设</label><select class="select" data-chip-preset>' + chipPresetOptions() + '</select></div>' +
          '<div class="field"><label>芯片名称</label><input class="input" name="chip" value="骁龙870" maxlength="30"></div>' +
          '<div class="field"><label>锚点 %（870＝100）</label><input class="input" name="chipPct" type="number" step="0.1" min="1" value="100"></div>' +
          '<div class="field"><label>起售价（元）<b>*</b></label><input class="input" name="price" type="number" min="1" step="1" placeholder="例：1799" required></div>' +
          '<div class="field"><label>起步存储</label><select class="select" name="storageStart"><option value="128">128GB</option><option value="256" selected>256GB</option><option value="512">512GB</option><option value="1024">1TB</option></select></div>' +
          '<details class="adv"><summary>更多参数（不填用默认值；会影响评价区的话题）</summary><div class="adv-body"><div class="form-grid">' +
            '<div class="field"><label>电池（mAh）</label><input class="input" name="battery" type="number" value="5500" min="500" step="50"></div>' +
            '<div class="field"><label>有线快充（W）</label><input class="input" name="chargeW" type="number" value="80" min="0" step="1"></div>' +
            '<div class="field"><label>无线充电（W，0=无）</label><input class="input" name="wirelessW" type="number" value="0" min="0" step="1"></div>' +
            '<div class="field"><label>屏幕尺寸（英寸）</label><input class="input" name="screenSize" type="number" value="6.7" min="4" max="16" step="0.01"></div>' +
            '<div class="field"><label>屏幕材质</label><select class="select" name="screenMat"><option value="OLED">OLED</option><option value="LCD">LCD</option></select></div>' +
            '<div class="field"><label>分辨率</label><select class="select" name="resolution"><option value="1K">1K</option><option value="1.5K" selected>1.5K</option><option value="2K">2K</option><option value="3K">3K</option><option value="4K">4K</option></select></div>' +
            '<div class="field"><label>刷新率（Hz）</label><input class="input" name="refresh" type="number" value="120" min="60" max="240" step="1"></div>' +
            '<div class="field"><label>峰值亮度（nit）</label><input class="input" name="peakNit" type="number" value="3000" min="300" step="100"></div>' +
            '<div class="field"><label>主摄像素（MP）</label><input class="input" name="mainMP" type="number" value="50" min="8" step="1"></div>' +
            '<div class="field"><label>长焦</label><select class="select" name="tele"><option value="无">无</option><option value="直立长焦">直立长焦</option><option value="潜望长焦">潜望长焦</option></select></div>' +
            '<div class="field"><label>防护等级</label><input class="input" name="ip" value="IP68" maxlength="10"></div>' +
            '<div class="field"><label>重量（g）</label><input class="input" name="weight" type="number" value="195" min="80" max="500" step="1"></div>' +
          '</div></div></details>' +
          '<div class="field wide"><label>备注（可选，会写进官方口径）</label><input class="input" name="note" maxlength="60" placeholder="例：全系主摄 OIS，首销赠保护壳"></div>' +
          '<div class="form-error wide" data-err style="grid-column:1/-1"></div>' +
        '</div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">加入本周待结算</button></div></form>';
    } else if (kind === 'preheat') {
      html = modalHead('预热') +
        '<p class="form-hint">预热机型会进入「预热区」，不会产生评价区；未公布项会被用来生成下轮粉丝投稿。</p>' +
        '<form data-form="preheat"><div class="form-grid">' +
          '<div class="field"><label>机型名称 <b>*</b></label><input class="input" name="name" maxlength="24" placeholder="例：知未X1" required></div>' +
          '<div class="field"><label>品牌</label><select class="select" name="brand"><option value="">— 暂不指定 —</option>' + brandOptions('') + '</select></div>' +
          '<div class="field"><label>系列</label><input class="input" name="series" maxlength="24" placeholder="例：知未X 系列"></div>' +
          '<div class="field"><label>等级</label><select class="select" name="level">' + levelOptions('', true) + '</select></div>' +
          '<div class="field"><label>预热档位</label><select class="select" name="hype"><option value="预热">预热</option><option value="超前预热">超前预热</option><option value="超超前预热">超超前预热</option></select></div>' +
          '<div class="field"><label>一句话卖点 <b>*</b></label><input class="input" name="teaser" maxlength="40" placeholder="例：新一代旗舰，影像大升级" required></div>' +
          '<div class="field wide"><label>已公布要点（逗号或顿号分隔）</label><input class="input" name="announced" maxlength="80" placeholder="例：芯片 知芯O4、屏幕 2K OLED"></div>' +
          '<div class="field wide"><label>尚未公布项（逗号或顿号分隔）</label><input class="input" name="unknown" maxlength="80" placeholder="例：售价、长焦规格、电池容量"></div>' +
          '<div class="form-error" data-err style="grid-column:1/-1"></div>' +
        '</div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">加入本周待结算</button></div></form>';
    } else if (kind === 'pricecut') {
      var onsale = state.models.filter(function (m) { return m.status === 'on_sale'; });
      html = modalHead('降价 / 调价') +
        '<form data-form="pricecut"><div class="form-grid">' +
          '<div class="field wide"><label>机型 <b>*</b></label><select class="select" name="modelId" required>' +
            onsale.map(function (m) { return '<option value="' + m.id + '">' + esc(m.name) + '（现价 ¥' + m.price + '）</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>方式</label><select class="select" name="mode"><option value="amount">直降（元）</option><option value="percent">百分比（%）</option></select></div>' +
          '<div class="field"><label>数值 <b>*</b></label><input class="input" name="value" type="number" min="0.1" step="0.1" placeholder="例：100 或 5" required></div>' +
          '<div class="form-error" data-err style="grid-column:1/-1"></div>' +
        '</div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">加入本周待结算</button></div></form>';
    } else if (kind === 'discontinue') {
      var onsale2 = state.models.filter(function (m) { return m.status === 'on_sale'; });
      var due = E.calLabel(E.idxToCal(E.calIdx(state.cal) + 5));
      html = modalHead('停产清库') +
        '<p class="form-hint">本周记为停产周，停止销量滚动；含本周在内第 6 个周期（' + esc(due) + '）清库到期自动下架。</p>' +
        '<form data-form="discontinue"><div class="form-grid">' +
          '<div class="field wide"><label>机型 <b>*</b></label><select class="select" name="modelId" required>' +
            onsale2.map(function (m) { return '<option value="' + m.id + '">' + esc(m.name) + '（¥' + m.price + ' 起，累计 ' + (m.cumulative || 0) + ' 万）</option>'; }).join('') + '</select></div>' +
          '<div class="form-error" data-err style="grid-column:1/-1"></div>' +
        '</div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn danger">确认停产，加入待结算</button></div></form>';
    } else if (kind === 'promo') {
      var onsale3 = state.models.filter(function (m) { return m.status === 'on_sale'; });
      var hasPromo = state.pending.some(function (a) { return a.type === 'promo'; });
      html = modalHead('促销活动') +
        '<p class="form-hint">促销是官方动作：本周结算时对全系或指定在售机型生效，同一周只能有一个促销。轻档适合日常冲量，重档拉销量但会伤一点口碑。</p>' +
        (hasPromo ? '<div class="notice">本周已经安排了一个促销活动，移除后可以重新安排。</div>' : '') +
        '<form data-form="promo"><div class="form-grid">' +
          '<div class="field wide"><label>适用范围</label><select class="select" name="modelId"><option value="">全系在售机型（' + onsale3.length + ' 款）</option>' +
            onsale3.map(function (m) { return '<option value="' + m.id + '">' + esc(m.name) + '（¥' + m.price + ' 起）</option>'; }).join('') + '</select></div>' +
          '<div class="field wide"><label>力度</label><select class="select" name="power">' +
            '<option value="1">轻 · 周销 ×1.08，热度 +2，口碑不变</option>' +
            '<option value="2" selected>中 · 周销 ×1.16，热度 +4，口碑 -1</option>' +
            '<option value="3">重 · 周销 ×1.24，热度 +6，口碑 -2</option>' +
          '</select></div>' +
          '<div class="form-error" data-err style="grid-column:1/-1"></div>' +
        '</div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">加入本周待结算</button></div></form>';
    }
    openModal(html, kind);
  }

  function openBenchmarkModal(modelId) {
    if (!state) return;
    var bm = E.benchmark(state, modelId);
    if (!bm) { toast('这款机型当前没有有效定价，无法对标'); return; }
    var html = modalHead('竞品对标 · ' + esc(bm.name)) +
      '<div class="bm-sum">本机：¥' + bm.price + ' 起 ｜ ' + esc(bm.chip) + ' ' + bm.chipPct + '% ｜ 每千元性能 ' + bm.power + ' ｜ 同档共 ' + bm.peers.length + ' 款友商 ｜ 性价比超过 <b>' + bm.percentile + '%</b> 的同档对手</div>' +
      '<div class="rival-scroll"><table class="rival-table bm-table"><thead><tr><th>机型</th><th>芯片</th><th class="r">锚点%</th><th class="r">起售价</th><th class="r">每千元性能</th><th>对比</th></tr></thead><tbody>' +
      '<tr class="bm-self"><td><b>' + esc(bm.name) + '</b>（本机）</td><td>' + esc(bm.chip) + '</td><td class="r">' + bm.chipPct + '</td><td class="r">¥' + bm.price + '</td><td class="r">' + bm.power + '</td><td>—</td></tr>' +
      bm.peers.map(function (p) {
        return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.chip) + '</td><td class="r">' + p.pct + '</td><td class="r">¥' + p.price + '</td><td class="r">' + p.power + '</td><td>' + esc(p.verdict) + '（' + (p.ratio >= 1 ? '×' + p.ratio : '×' + p.ratio) + '）</td></tr>';
      }).join('') +
      '</tbody></table></div>' +
      '<div class="bm-verdict bm-' + (bm.verdict === '合理' ? 'ok' : 'warn') + '"><b>结论：定价' + esc(bm.verdict) + '</b>（建议区间 ¥' + bm.low + '–' + bm.high + '，理想价 ¥' + bm.ideal + '）<br>' + esc(bm.advice) + '</div>' +
      '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">关闭</button></div>';
    openModal(html, 'benchmark');
  }

  function openReplyModal(repIdx, rvName, itemIdx) {
    var rep = state && state.reports ? state.reports[repIdx] : null;
    if (!rep) return;
    var rv = null;
    (rep.reviews || []).forEach(function (r) { if (r.name === rvName) rv = r; });
    if (!rv || !rv.items[itemIdx]) return;
    var it = rv.items[itemIdx], fb = it.fb || {};
    var html = modalHead('回复粉丝 @' + esc(it.handle)) +
      '<div class="reply-quote"><b>' + esc(rv.name) + '</b>：' + esc(it.text) + '</div>' +
      '<form data-form="fb-reply"><input type="hidden" name="rep" value="' + repIdx + '"><input type="hidden" name="rv" value="' + esc(rvName) + '"><input type="hidden" name="i" value="' + itemIdx + '">' +
      '<div class="field"><label>官方回复（最多 200 字，会显示在评价下方并写入导出战报）</label><textarea class="textarea" name="text" rows="3" maxlength="200" placeholder="真诚、具体，不编造未公布的信息">' + esc(fb.reply || '') + '</textarea></div>' +
      '<div class="row-btns" style="margin-top:6px"><button type="button" class="btn sm" data-act="reply-local">本地生成回复</button><button type="button" class="btn sm" data-act="reply-ai">AI 代写回复</button></div>' +
      '<div class="form-error" data-err></div>' +
      '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">发布回复</button></div></form>';
    openModal(html, 'fb-reply');
  }

  function confirmModal(title, msg, okText, onOk, danger) {
    openModal(modalHead(title) + '<p style="font-size:13.5px;color:#c5d0dc;line-height:1.8">' + msg + '</p>' +
      '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button>' +
      '<button type="button" class="btn ' + (danger ? 'danger' : 'primary') + '" data-act="confirm-ok">' + okText + '</button></div>', 'confirm');
    pendingConfirm = onOk;
  }
  var pendingConfirm = null;
  function doConfirm() { var fn = pendingConfirm; pendingConfirm = null; closeModal(); if (fn) fn(); }

  // ---------- 提交处理 ----------
  function fieldVal(form, name) {
    var el = form.elements[name];
    return el ? String(el.value).trim() : '';
  }
  function showFormError(form, msg) {
    var el = form.querySelector('[data-err]');
    if (el) el.textContent = msg || '';
  }

  function importPackText(text) {
    if (!state) { toast('先创世或切换一个存档'); return false; }
    var obj = null;
    try { obj = JSON.parse(String(text || '').trim()); } catch (e) { ui.packErr = '不是有效的 JSON：' + e.message; return { ok: false, errors: [ui.packErr] }; }
    var res = E.importPack(state, obj);
    if (!res.ok) { ui.packErr = (res.errors || ['导入失败']).join('；'); return res; }
    ui.packErr = '';
    saveState();
    return res;
  }

  function handleSubmit(e) {
    var form = e.target;
    if (!form || !form.dataset || !form.dataset.form) return;
    e.preventDefault();
    var kind = form.dataset.form;
    if (kind === 'create') {
      var b = [fieldVal(form, 'b_main') || '知未', fieldVal(form, 'b_sub') || '知值', fieldVal(form, 'b_intl') || '知优', fieldVal(form, 'b_perf') || '知竞'];
      var levels = splitLevels(fieldVal(form, 'levels'));
      if (levels.length < 2) levels = A.LEVELS.slice();
      var world = {
        company: b[0],
        brands: [
          { id: 'main', name: b[0], role: '母品牌' }, { id: 'sub', name: b[1], role: '子品牌' },
          { id: 'intl', name: b[2], role: '国际市场' }, { id: 'perf', name: b[3], role: '性能品牌' }
        ],
        levels: levels,
        anchorName: fieldVal(form, 'anchorName') || '骁龙870',
        anchorPct: Number(fieldVal(form, 'anchorPct')) || 100,
        start: { y: Number(fieldVal(form, 'startY')) || 24, m: Number(fieldVal(form, 'startM')) || 4, w: Number(fieldVal(form, 'startW')) || 1 },
        rulesOn: true, rivalOn: true, rules: [], customChips: { self: [], buy: [] }, pack: null
      };
      startNewSlot(world);
      toast('宇宙已创立：' + E.calLabel(state.cal));
      render();
      return;
    }
    // AI 设置（不依赖存档）
    if (kind === 'ai-save') {
      var cfg = AI.load();
      cfg.preset = fieldVal(form, 'preset') || cfg.preset;
      cfg.base = fieldVal(form, 'base');
      cfg.model = fieldVal(form, 'model');
      cfg.key = fieldVal(form, 'key');
      cfg.sub = {
        names: !!(form.elements.sub_names && form.elements.sub_names.checked),
        replies: !!(form.elements.sub_replies && form.elements.sub_replies.checked),
        submissions: !!(form.elements.sub_submissions && form.elements.sub_submissions.checked)
      };
      AI.save(cfg);
      toast('AI 设置已保存');
      render();
      return;
    }
    if (kind === 'import-save') {
      var r = importSaveText(fieldVal(form, 'json'));
      if (!r.ok) { showFormError(form, r.error); return; }
      closeModal(); toast('已导入存档：' + r.name); if (parseHash() !== 'desk') location.hash = '#/desk'; render();
      return;
    }
    if (kind === 'pack-paste') {
      var pr = importPackText(fieldVal(form, 'json'));
      if (!pr.ok) { showFormError(form, (pr.errors || ['导入失败']).join('；')); return; }
      closeModal();
      toast('数据包已导入：友商 +' + pr.added.competitors + '，规则 +' + pr.added.rules + (pr.added.horizon ? '，终点推进至 ' + pr.added.horizonLabel : ''));
      render();
      return;
    }
    if (!state) return;
    var res = null;
    if (kind === 'rename-slot') {
      var rid = fieldVal(form, 'id'), rname = fieldVal(form, 'name');
      if (!rname) { showFormError(form, '名称不能为空'); return; }
      var sl = slotById(rid);
      if (sl) { sl.name = rname.slice(0, 30); writeIdx(); }
      closeModal(); toast('已重命名'); render();
      return;
    }
    if (kind === 'chip-add') {
      syncDraftFromDom();
      var ck = fieldVal(form, 'kind'), cn = fieldVal(form, 'cname'), cp = Number(fieldVal(form, 'cpct'));
      if (!ui.worldDraft) ui.worldDraft = draftFromWorld();
      if (!cn) { showFormError(form, '请填写芯片名称'); return; }
      if (!(cp > 0)) { showFormError(form, '百分比必须大于 0'); return; }
      var list = ck === 'buy' ? ui.worldDraft.chipsBuy : ui.worldDraft.chipsSelf;
      var dup = list.filter(function (c) { return c[0] === cn; })[0];
      if (dup) dup[1] = cp; else list.push([cn, cp]);
      closeModal(); render();
      return;
    }
    if (kind === 'world') {
      syncDraftFromDom();
      var d = ui.worldDraft;
      if (!d) { render(); return; }
      var errs = [];
      var company = String(d.company || '').trim();
      if (!company) errs.push('公司名不能为空');
      var brands = [];
      (d.brands || []).forEach(function (b) {
        var nm = String(b.name || '').trim(), rl = String(b.role || '').trim() || '品牌';
        if (!nm) return;
        if (brands.some(function (x) { return x.name === nm; })) { errs.push('品牌名重复：' + nm); return; }
        brands.push({ id: b.id || ('b' + (brands.length + 1) + Date.now().toString(36)), name: nm, role: rl });
      });
      if (!brands.length) errs.push('至少保留一个品牌');
      var lvls = splitLevels(d.levelsText);
      if (lvls.length < 2) errs.push('等级体系至少要有 2 级（用 / 分隔）');
      var ap = Number(d.anchorPct);
      if (!(ap > 0)) errs.push('锚点百分比必须大于 0');
      if (errs.length) { toast(errs[0]); return; }
      state.world.company = company;
      state.world.brands = brands;
      state.world.levels = lvls;
      state.world.anchorName = String(d.anchorName || '').trim() || '骁龙870';
      state.world.anchorPct = ap;
      state.world.rules = splitLines(d.rulesText);
      state.world.customChips = {
        self: (d.chipsSelf || []).filter(function (c) { return c[0] && Number(c[1]) > 0; }).map(function (c) { return [String(c[0]), Number(c[1])]; }),
        buy: (d.chipsBuy || []).filter(function (c) { return c[0] && Number(c[1]) > 0; }).map(function (c) { return [String(c[0]), Number(c[1])]; })
      };
      E.syncPack(state);
      saveState();
      ui.worldDraft = null;
      toast('体系已保存');
      render();
      return;
    }
    if (kind === 'launch') {
      var data = {
        name: fieldVal(form, 'name'), brand: fieldVal(form, 'brand'), series: fieldVal(form, 'series'), level: fieldVal(form, 'level'),
        kind: fieldVal(form, 'kind'), chip: fieldVal(form, 'chip'), chipPct: fieldVal(form, 'chipPct') === '' ? null : Number(fieldVal(form, 'chipPct')),
        price: Number(fieldVal(form, 'price')), storageStart: Number(fieldVal(form, 'storageStart')),
        battery: Number(fieldVal(form, 'battery')), chargeW: Number(fieldVal(form, 'chargeW')), wirelessW: Number(fieldVal(form, 'wirelessW')),
        screenSize: Number(fieldVal(form, 'screenSize')), screenMat: fieldVal(form, 'screenMat'), resolution: fieldVal(form, 'resolution'),
        refresh: Number(fieldVal(form, 'refresh')), peakNit: Number(fieldVal(form, 'peakNit')), mainMP: Number(fieldVal(form, 'mainMP')),
        tele: fieldVal(form, 'tele'), ip: fieldVal(form, 'ip'), weight: Number(fieldVal(form, 'weight')), note: fieldVal(form, 'note'),
        launchScale: fieldVal(form, 'launchScale') || 'online'
      };
      res = E.addAction(state, { type: 'launch', data: data });
    } else if (kind === 'promo') {
      res = E.addAction(state, { type: 'promo', data: { modelId: fieldVal(form, 'modelId'), power: Number(fieldVal(form, 'power')) } });
    } else if (kind === 'fb-reply') {
      var fri = Number(fieldVal(form, 'rep')), frv = fieldVal(form, 'rv'), fit = Number(fieldVal(form, 'i')), ftext = fieldVal(form, 'text');
      var fr = E.applyFeedback(state, fri, frv, fit, 'reply', ftext);
      if (!fr.ok) { showFormError(form, fr.error || '回复失败'); return; }
      saveState(); closeModal(); toast('官方回复已发布，粉丝活跃度 ' + fr.activity + '/100');
      render();
      return;
    } else if (kind === 'preheat') {
      res = E.addAction(state, { type: 'preheat', data: {
        name: fieldVal(form, 'name'), brand: fieldVal(form, 'brand'), series: fieldVal(form, 'series'), level: fieldVal(form, 'level'),
        hype: fieldVal(form, 'hype'), teaser: fieldVal(form, 'teaser'), announced: fieldVal(form, 'announced'), unknown: fieldVal(form, 'unknown')
      } });
    } else if (kind === 'pricecut') {
      res = E.addAction(state, { type: 'pricecut', data: { modelId: fieldVal(form, 'modelId'), mode: fieldVal(form, 'mode'), value: Number(fieldVal(form, 'value')) } });
    } else if (kind === 'discontinue') {
      res = E.addAction(state, { type: 'discontinue', data: { modelId: fieldVal(form, 'modelId') } });
    }
    if (res && res.ok === false) { showFormError(form, res.error); return; }
    saveState();
    closeModal();
    toast('已加入本周待结算');
    render();
  }

  // ---------- 点击事件 ----------
  function handleClick(e) {
    var t = e.target.closest ? e.target.closest('[data-act], [data-mask]') : null;
    if (!t) return;
    if (t.getAttribute('data-mask') && t === e.target) { closeModal(); return; }
    var act = t.getAttribute('data-act');
    if (!act) return;
    if (act === 'modal-close') { closeModal(); return; }
    if (act === 'modal-mask' && e.target === t) { closeModal(); return; }
    if (act === 'confirm-ok') { doConfirm(); return; }
    if (act === 'open-action') { openActionModal(t.getAttribute('data-kind')); return; }
    if (act === 'remove-pending') {
      var i = Number(t.getAttribute('data-idx'));
      E.removeAction(state, i); saveState(); render(); return;
    }
    if (act === 'reset') {
      confirmModal('重置存档', '确定清空当前宇宙的存档吗？所有机型、预热、战报都会删除，无法恢复（其他存档槽不受影响）。', '清空存档', function () {
        if (saveIdx.active) { try { localStorage.removeItem(SAVE_PREFIX + saveIdx.active); } catch (err) { } }
        state = null; ui.feedIdx = null; ui.worldDraft = null; toast('存档已清空'); render();
      }, true);
      return;
    }
    if (act === 'settle') {
      if (!state.pending.length) {
        confirmModal('结算空周', '本周还没有添加任何官方动作。确定直接结算，并推进到下一周吗？', '结算并推进', doSettle, false);
      } else doSettle();
      return;
    }
    if (act === 'export-md') { exportCurrentReport(); return; }
    if (act === 'copy-md') { copyCurrentReport(); return; }
    if (act === 'feed-prev' || act === 'feed-next') {
      var len = state.reports.length;
      ui.feedIdx = E.clamp((ui.feedIdx == null ? len - 1 : ui.feedIdx) + (act === 'feed-prev' ? -1 : 1), 0, len - 1);
      render(); return;
    }
    if (act === 'lineup-filter') { ui.lineupFilter = t.getAttribute('data-f'); render(); return; }
    if (act === 'lib-tab') { ui.libTab = t.getAttribute('data-t'); render(); return; }
    if (act === 'goto-desk') { location.hash = '#/desk'; return; }

    // ---- 友商反制 ----
    if (act === 'toggle-rival') {
      if (!state) return;
      var was = rivalOn();
      state.world.rivalOn = !was;
      if (!was) {
        E.ensureRivals(state);
        toast('友商反制已开启：已生成 ' + state.rivals.length + ' 家友商，下次结算开始模拟');
      } else { state.rivalMoves = []; toast('友商反制已关闭：不再模拟友商动作与竞争压力'); }
      saveState(); render(); return;
    }
    if (act === 'rival-reset') {
      if (!state) return;
      state.rivals = []; state.rivalSeq = 0; state.rivalMoves = [];
      saveState(); toast('友商阵容已重置，下次结算重新生成'); render(); return;
    }
    if (act === 'rival-dismiss') {
      var di = Number(t.getAttribute('data-i'));
      if (state.rivalMoves[di]) state.rivalMoves.splice(di, 1);
      saveState(); render(); return;
    }
    if (act === 'rival-respond') {
      var ri = Number(t.getAttribute('data-i'));
      var mv = state.rivalMoves[ri];
      if (!mv) return;
      if (!mv.targetModelId) { openActionModal('launch'); return; }
      var rr = E.addAction(state, { type: 'pricecut', data: { modelId: mv.targetModelId, mode: 'percent', value: mv.suggestedCut } });
      if (rr && rr.ok === false) { toast(rr.error); return; }
      state.rivalMoves.splice(ri, 1);
      saveState(); toast('已加入待结算：' + mv.targetName + ' 跟降 ' + mv.suggestedCut + '%'); render(); return;
    }
    if (act === 'rival-level') {
      if (!state) return;
      var lvn = Number(t.getAttribute('data-lv'));
      state.world.rivalLevel = E.clamp(lvn, 0, 2);
      saveState();
      var lvObj = E.rivalLevel(state);
      toast('友商难度已切换：' + lvObj.name + '（' + lvObj.desc + '）');
      render(); return;
    }
    if (act === 'toggle-event') {
      if (!state) return;
      var evWas = !(state.world.eventOn === false);
      state.world.eventOn = !evWas;
      saveState();
      toast(state.world.eventOn ? '行业事件卡已开启：结算时 15% 概率触发' : '行业事件卡已关闭：不再触发事件卡');
      render(); return;
    }
    if (act === 'event-choose') {
      if (!state) return;
      var ei = Number(t.getAttribute('data-i')), optId = t.getAttribute('data-opt');
      var er = E.chooseEvent(state, ei, optId);
      if (!er.ok) { toast(er.error || '回应失败'); return; }
      saveState();
      var ef = er.chosen.effects || {};
      toast('已回应「' + er.chosen.label + '」：下周销量 ×' + (ef.sales || 1) + '，口碑 ' + (ef.rep >= 0 ? '+' : '') + (ef.rep || 0) + '，热度 ' + (ef.heat >= 0 ? '+' : '') + (ef.heat || 0));
      render(); return;
    }

    // ---- 竞品对标 ----
    if (act === 'benchmark') {
      if (!state) return;
      openBenchmarkModal(t.getAttribute('data-id'));
      return;
    }

    // ---- 评价互动 ----
    if (act === 'fb-read' || act === 'fb-pin') {
      if (!state) return;
      var fr2 = E.applyFeedback(state, Number(t.getAttribute('data-rep')), t.getAttribute('data-rv'), Number(t.getAttribute('data-i')), act === 'fb-read' ? 'read' : 'pin');
      if (!fr2.ok) { toast(fr2.error || '操作失败'); return; }
      saveState();
      toast((act === 'fb-read' ? (fr2.fb.read ? '已标记已阅' : '已取消已阅') : (fr2.fb.pinned ? '已置顶这条评价' : '已取消置顶')) + ' ｜ 粉丝活跃度 ' + fr2.activity + '/100');
      render(); return;
    }
    if (act === 'fb-reply') {
      if (!state) return;
      openReplyModal(Number(t.getAttribute('data-rep')), t.getAttribute('data-rv'), Number(t.getAttribute('data-i')));
      return;
    }
    if (act === 'reply-local' || act === 'reply-ai') {
      var rform = t.closest('form');
      if (!rform) return;
      var rrep = state.reports[Number(rform.elements.rep.value)] || {};
      var rrv = rform.elements.rv.value, ri2 = Number(rform.elements.i.value);
      var rvObj = null;
      (rrep.reviews || []).forEach(function (r) { if (r.name === rrv) rvObj = r; });
      var itObj = rvObj && rvObj.items[ri2];
      if (!itObj) { toast('找不到这条评价'); return; }
      var ta = rform.elements.text;
      if (act === 'reply-local') {
        ta.value = T.localReply(itObj.text, itObj.handle, rrv);
        ta.focus();
        toast('已用本地引擎生成回复，可继续修改');
        return;
      }
      if (ui.aiBusy === 'reply') return;
      ui.aiBusy = 'reply'; toast('AI 正在代写回复…');
      AI.genReply(AI.load(), { comment: itObj.text, handle: itObj.handle, modelName: rrv, price: (state.models.filter(function (m) { return m.name === rrv; })[0] || {}).price }).then(function (res) {
        ui.aiBusy = null;
        if (ta) { ta.value = res.text; ta.focus(); }
        toast(res.local ? ('AI 未就绪或已关闭，已用本地引擎生成' + (res.err ? '（' + res.err.slice(0, 24) + '）' : '')) : 'AI 已代写回复，可继续修改');
      });
      return;
    }

    // ---- AI 起名 / 投稿 ----
    if (act === 'ai-names') {
      var lform = t.closest('form');
      if (!lform) return;
      if (ui.aiBusy === 'names') return;
      var reqInfo = {
        brand: lform.elements.brand ? lform.elements.brand.value : '',
        series: lform.elements.series ? lform.elements.series.value : '',
        level: lform.elements.level ? lform.elements.level.value : '',
        kind: lform.elements.kind ? lform.elements.kind.value : 'phone',
        price: lform.elements.price ? Number(lform.elements.price.value) || 1999 : 1999
      };
      var box = lform.querySelector('[data-sugs]');
      if (box) box.innerHTML = '<span class="dim">起名中…</span>';
      if (ui.aiBusy === 'names') return;
      ui.aiBusy = 'names';
      AI.suggestNames(AI.load(), reqInfo).then(function (res) {
        ui.aiBusy = null;
        var box2 = lform.querySelector('[data-sugs]');
        if (box2) {
          box2.innerHTML = (res.items || []).map(function (nm) { return '<button type="button" class="sug-chip" data-act="pick-name" data-name="' + esc(nm) + '">' + esc(nm) + '</button>'; }).join('') +
            '<div class="sug-src">' + (res.local ? ('本地生成' + (res.err ? '（AI 不可用：' + esc(res.err.slice(0, 30)) + '）' : '')) : 'AI 生成（' + esc(AI.load().model) + '）') + '，点一下填入</div>';
        }
        toast(res.local ? '已用本地引擎起名' : 'AI 起名完成');
      });
      return;
    }
    if (act === 'pick-name') {
      var pform = t.closest('form');
      if (pform && pform.elements.name) {
        pform.elements.name.value = t.getAttribute('data-name') || '';
        pform.elements.name.focus();
      }
      return;
    }
    if (act === 'subs-local') {
      var repL = currentReport(); if (!repL) return;
      repL.subsVariant = (Number(repL.subsVariant) || 0) + 1;
      var items = T.localSubmissions(state, repL, repL.subsVariant);
      repL.subsLocal = { items: items, variant: repL.subsVariant };
      if (repL.ai && repL.ai.submissions) delete repL.ai.submissions;
      saveState(); toast('已用本地引擎换一批投稿'); render(); return;
    }
    if (act === 'subs-ai') {
      var repA = currentReport(); if (!repA) return;
      if (ui.aiBusy === 'subs') return;
      var cfgS = AI.load();
      if (!AI.subOn(cfgS, 'submissions') || !AI.isReady(cfgS)) {
        toast('AI 未开启或未勾选投稿子功能：已用本地引擎换一批');
        ui.aiBusy = null;
        var idxA = (ui.feedIdx == null || ui.feedIdx < 0) ? state.reports.length - 1 : ui.feedIdx;
        repA.subsVariant = (Number(repA.subsVariant) || 0) + 1;
        repA.subsLocal = { items: T.localSubmissions(state, repA, repA.subsVariant), variant: repA.subsVariant };
        if (repA.ai && repA.ai.submissions) delete repA.ai.submissions;
        saveState(); render();
        return;
      }
      ui.aiBusy = 'subs'; render();
      AI.genSubmissions(cfgS, state, repA, (Number(repA.subsVariant) || 0) + 1).then(function (res) {
        ui.aiBusy = null;
        if (res.local) {
          repA.subsVariant = (Number(repA.subsVariant) || 0) + 1;
          repA.subsLocal = { items: res.items || T.localSubmissions(state, repA, repA.subsVariant), variant: repA.subsVariant };
          if (repA.ai && repA.ai.submissions) delete repA.ai.submissions;
          ui.aiErr = '投稿 AI 失败已回退本地：' + (res.err || '');
          toast('AI 代写失败，已用本地引擎换一批');
        } else {
          repA.ai = repA.ai || {};
          repA.ai.submissions = res.items;
          delete repA.subsLocal;
          ui.aiErr = '';
          toast('AI 已代写 ' + res.items.length + ' 条下期投稿');
        }
        saveState(); render();
      });
      return;
    }

    // ---- 存档 ----
    if (act === 'new-save') {
      if (state) saveState();
      saveIdx.active = null; writeIdx();
      state = null; ui.feedIdx = null; ui.worldDraft = null; ui.aiErr = ''; ui.packErr = '';
      toast('已切到新建：在创世表单里开一个新宇宙');
      if (parseHash() !== 'desk') location.hash = '#/desk'; else render();
      return;
    }
    if (act === 'slot-switch') { switchSlot(t.getAttribute('data-id')); return; }
    if (act === 'slot-export') { exportSlotFile(t.getAttribute('data-id')); return; }
    if (act === 'slot-rename') {
      var sid = t.getAttribute('data-id'), sl = slotById(sid);
      if (!sl) return;
      openModal(modalHead('重命名存档') + '<form data-form="rename-slot"><input type="hidden" name="id" value="' + esc(sid) + '">' +
        '<div class="field"><label>存档名称</label><input class="input" name="name" value="' + esc(sl.name) + '" maxlength="30" required></div>' +
        '<div class="form-error" data-err></div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">保存</button></div></form>', 'rename-slot');
      return;
    }
    if (act === 'slot-delete') {
      var did = t.getAttribute('data-id'), dsl = slotById(did);
      if (!dsl) return;
      confirmModal('删除存档', '确定删除存档「' + esc(dsl.name) + '」吗？该存档的机型与战报会一起删除，无法恢复。', '删除存档', function () {
        try { localStorage.removeItem(SAVE_PREFIX + did); } catch (err) { }
        saveIdx.slots = saveIdx.slots.filter(function (x) { return x.id !== did; });
        if (saveIdx.active === did) {
          saveIdx.active = saveIdx.slots.length ? saveIdx.slots[saveIdx.slots.length - 1].id : null;
          state = saveIdx.active ? readSlot(saveIdx.active) : null;
          if (state) { normalizeState(state); E.syncPack(state); }
          ui.feedIdx = null; ui.worldDraft = null;
        }
        writeIdx(); toast('存档已删除'); render();
      }, true);
      return;
    }
    if (act === 'import-save-paste') {
      openModal(modalHead('粘贴 JSON 导入存档') + '<form data-form="import-save"><div class="field"><label>存档 JSON（导出的存档文件内容）</label>' +
        '<textarea class="textarea" name="json" rows="8" placeholder="把「导出」得到的 JSON 全文粘贴到这里" required></textarea></div>' +
        '<div class="form-error" data-err></div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">导入为新存档</button></div></form>', 'import-save');
      return;
    }

    // ---- AI ----
    if (act === 'toggle-ai') {
      var c = AI.load();
      c.enabled = !c.enabled;
      AI.save(c);
      toast(c.enabled ? (AI.isReady(c) ? 'AI 增强已开启' : 'AI 增强已开启：还需填 Key 才会联网，否则继续本地引擎') : 'AI 增强已关闭：全程本地引擎');
      render(); return;
    }
    if (act === 'ai-test') {
      var form = t.closest('form');
      var tc = AI.load();
      if (form) {
        tc.preset = form.elements.preset ? form.elements.preset.value : tc.preset;
        tc.base = form.elements.base ? form.elements.base.value.trim() : tc.base;
        tc.model = form.elements.model ? form.elements.model.value.trim() : tc.model;
        tc.key = form.elements.key ? form.elements.key.value.trim() : tc.key;
      }
      if (!tc.base || !tc.model || !tc.key) { toast('先填好接口地址、模型名和 Key 再测试'); return; }
      toast('正在测试连接…');
      AI.request(tc, [{ role: 'user', content: '请只回复四个字：连接正常' }]).then(function (c2) {
        toast('连接成功：' + String(c2).replace(/\s+/g, ' ').slice(0, 30));
      }).catch(function (err) {
        toast('连接失败：' + String((err && err.message) || err).slice(0, 46) + '（本地引擎不受影响）');
      });
      return;
    }
    if (act === 'ai-enhance') {
      runAIEnhance(ui.feedIdx == null ? (state.reports.length - 1) : ui.feedIdx);
      return;
    }

    // ---- 数据包 ----
    if (act === 'pack-paste') {
      if (!state) return;
      openModal(modalHead('粘贴 JSON 导入数据包') + '<form data-form="pack-paste"><div class="field"><label>数据包 JSON</label>' +
        '<textarea class="textarea" name="json" rows="8" placeholder=\'{"schema":"zhiwei-community-pack/1","name":"2028 新友商","horizon":"28年1月第1周","competitors":[{"name":"友商 A1","price":1999,"chip":"芯片","pct":150,"tag":"性能"}]}\' required></textarea></div>' +
        '<div class="form-error" data-err></div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">导入</button></div></form>', 'pack-paste');
      return;
    }
    if (act === 'pack-export') {
      if (!state) return;
      download('知未社区-数据包模板.json', JSON.stringify(E.packTemplate(state), null, 2), 'application/json;charset=utf-8');
      toast('已导出数据包模板');
      return;
    }
    if (act === 'pack-preset') {
      if (!state) return;
      var pid = t.getAttribute('data-id'), preset = null;
      (A.PACKS || []).forEach(function (p) { if (p.id === pid) preset = p; });
      if (!preset) return;
      var pres = E.importPack(state, JSON.parse(JSON.stringify(preset.pack)));
      if (!pres.ok) { ui.packErr = (pres.errors || ['导入失败']).join('；'); render(); return; }
      ui.packErr = '';
      saveState();
      toast('已导入示例包「' + preset.label + '」：友商 +' + pres.added.competitors + '，规则 +' + pres.added.rules + (pres.added.horizon ? '，终点推进至 ' + pres.added.horizonLabel : ''));
      render(); return;
    }
    if (act === 'pack-export-world') {
      if (!state) return;
      var wp = E.exportWorldPack(state);
      download('知未社区-自定义体系包.json', JSON.stringify(wp, null, 2), 'application/json;charset=utf-8');
      toast('已把当前自定义体系导出为数据包（可分享 / 重新导入）');
      return;
    }
    if (act === 'export-awards') {
      if (!state) return;
      download('知未社区-年度季度榜单.md', E.awardsToMarkdown(state), 'text/markdown;charset=utf-8');
      toast('已导出榜单与奖项');
      return;
    }
    if (act === 'pack-clear') {
      if (!state || !state.world.pack) return;
      confirmModal('清空数据包', '确定清空当前存档的数据包吗？追加的友商、芯片、规则会被移除，参考终点回到 2027年1月第1周（已生成的战报不变）。', '清空数据包', function () {
        E.clearPack(state); ui.packErr = ''; saveState(); toast('数据包已清空'); render();
      }, true);
      return;
    }

    // ---- 自定义体系 ----
    if (act === 'brand-add') {
      if (!state) return;
      syncDraftFromDom();
      if (!ui.worldDraft) ui.worldDraft = draftFromWorld();
      ui.worldDraft.brands.push({ id: 'b' + Date.now().toString(36), name: '', role: '自定义' });
      render(); return;
    }
    if (act === 'brand-del') {
      syncDraftFromDom();
      var bi = Number(t.getAttribute('data-i'));
      if (ui.worldDraft && ui.worldDraft.brands.length > 1) ui.worldDraft.brands.splice(bi, 1);
      render(); return;
    }
    if (act === 'chip-add') {
      var ckind = t.getAttribute('data-kind');
      openModal(modalHead(ckind === 'buy' ? '添加外购芯片' : '添加知芯') +
        '<form data-form="chip-add"><input type="hidden" name="kind" value="' + esc(ckind) + '">' +
        '<div class="form-grid"><div class="field"><label>芯片名称</label><input class="input" name="cname" maxlength="24" placeholder="例：知芯O5" required></div>' +
        '<div class="field"><label>锚点 %（骁龙870＝100）</label><input class="input" name="cpct" type="number" min="1" step="0.1" placeholder="例：450" required></div>' +
        '<div class="form-error" data-err style="grid-column:1/-1"></div></div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">添加（记得保存体系）</button></div></form>', 'chip-add');
      return;
    }
    if (act === 'chip-del') {
      syncDraftFromDom();
      var dkind = t.getAttribute('data-kind'), dci = Number(t.getAttribute('data-i'));
      if (ui.worldDraft) {
        var arr = dkind === 'buy' ? ui.worldDraft.chipsBuy : ui.worldDraft.chipsSelf;
        arr.splice(dci, 1);
      }
      render(); return;
    }
    if (act === 'world-reset') { ui.worldDraft = state ? draftFromWorld() : null; toast('已还原未保存的改动'); render(); return; }
  }

  function doSettle() {
    if (!state) return;
    var rep = E.settle(state);
    saveState();
    ui.feedIdx = state.reports.length - 1;
    ui.aiErr = '';
    toast('第 ' + rep.round + ' 期战报已生成');
    if (parseHash() === 'feed') render(); else location.hash = '#/feed';
    var cfg = AI.load();
    if (AI.isReady(cfg)) runAIEnhance(ui.feedIdx, true);
  }

  function runAIEnhance(idx, auto) {
    if (!state || !state.reports[idx]) return;
    var cfg = AI.load();
    if (!AI.isReady(cfg)) {
      if (!auto) toast('AI 未就绪：到「设置 → AI 增强」开启并填写 Key；当前继续用本地引擎');
      return;
    }
    var rep = state.reports[idx];
    ui.aiBusy = idx; ui.aiErr = ''; ui.view = 'feed'; setNav('feed'); render();
    AI.enhance(state, rep, cfg).then(function (res) {
      if (state && state.reports[idx] === rep) {
        rep.ai = { secretary: res.secretary, rivals: res.rivals, reviews: res.reviews, reactions: res.reactions, model: cfg.model, provider: res.provider, at: res.at };
        saveState();
      }
      ui.aiBusy = null;
      toast('AI 增强完成');
      render();
    }).catch(function (err) {
      ui.aiBusy = null;
      ui.aiErr = String((err && err.message) || err || '请求失败');
      toast('AI 增强失败，已回退本地文本');
      render();
    });
  }

  function currentReport() {
    if (!state || !state.reports.length) return null;
    var idx = ui.feedIdx;
    if (idx == null || idx < 0 || idx >= state.reports.length) idx = state.reports.length - 1;
    return state.reports[idx];
  }
  function exportCurrentReport() {
    var rep = currentReport(); if (!rep) return;
    var md = E.reportToMarkdown(state, rep);
    download('知未社区-第' + rep.round + '期-' + rep.label + '.md', md, 'text/markdown;charset=utf-8');
    toast('已导出 Markdown');
  }
  function copyCurrentReport() {
    var rep = currentReport(); if (!rep) return;
    copyText(E.reportToMarkdown(state, rep), '战报全文已复制到剪贴板');
  }

  // ---------- 输入 / 选择 / 键盘 ----------
  var searchTimer = null;
  function handleInput(e) {
    var el = e.target;
    if (!el) return;
    if (el.hasAttribute && el.hasAttribute('data-draft')) { syncDraftFromDom(); return; }
    if (el.hasAttribute && el.hasAttribute('data-draft-brand')) { syncDraftFromDom(); return; }
    if (!el.id) return;
    if (el.id === 'lineupSearch') {
      ui.lineupQ = el.value;
      clearTimeout(searchTimer); searchTimer = setTimeout(render, 160);
    } else if (el.id === 'libSearch') {
      ui.libQ = el.value;
      clearTimeout(searchTimer); searchTimer = setTimeout(render, 160);
    }
  }
  function handleChange(e) {
    var el = e.target;
    if (!el) return;
    if (el.id === 'feedSelect') { ui.feedIdx = Number(el.value); ui.aiErr = ''; render(); return; }
    if (el.id === 'libVol') { ui.libVol = el.value; render(); return; }
    if (el.id === 'libStatus') { ui.libStatus = el.value; render(); return; }
    if (el.id === 'aiPreset') {
      var p = AI.presetOf(el.value);
      var form = el.closest('form');
      if (form) { if (form.elements.base) form.elements.base.value = p.base; if (form.elements.model) form.elements.model.value = p.model; }
      return;
    }
    if (el.id === 'saveFile' && el.files && el.files[0]) {
      var f = el.files[0];
      readFileText(f, function (text) {
        var r = importSaveText(text);
        if (!r.ok) { toast('导入失败：' + r.error); return; }
        toast('已导入存档：' + r.name);
        if (parseHash() !== 'desk') location.hash = '#/desk'; else render();
      });
      el.value = '';
      return;
    }
    if (el.id === 'packFile' && el.files && el.files[0]) {
      var pf = el.files[0];
      readFileText(pf, function (text) {
        var r = importPackText(text);
        if (!r.ok) { toast('数据包导入失败：' + (r.errors ? r.errors[0] : '格式不对')); render(); return; }
        toast('数据包已导入：友商 +' + r.added.competitors + '，规则 +' + r.added.rules + (r.added.horizon ? '，终点推进至 ' + r.added.horizonLabel : ''));
        render();
      });
      el.value = '';
      return;
    }
    if (el.hasAttribute && el.hasAttribute('data-chip-preset')) {
      var v = el.value; if (!v) return;
      var parts = v.split('|');
      var form2 = el.closest('form');
      if (form2 && form2.elements.chip && form2.elements.chipPct) {
        form2.elements.chip.value = parts[0];
        form2.elements.chipPct.value = parts[1];
      }
    }
  }
  function handleKey(e) {
    if (e.key === 'Escape' && modalKind) closeModal();
  }

  // ---------- 启动 ----------
  function boot() {
    loadAll();
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });
    document.addEventListener('click', handleClick);
    document.addEventListener('submit', handleSubmit);
    document.addEventListener('input', handleInput);
    document.addEventListener('change', handleChange);
    document.addEventListener('keydown', handleKey);
    render();
  }
  // 测试钩子（自动化测试用，不影响正常使用）
  window.ZW_APP_TEST = {
    activeSlot: function () { return saveIdx.active; },
    slots: function () { return saveIdx.slots.slice(); },
    state: function () { return state; }
  };
  boot();
})();
