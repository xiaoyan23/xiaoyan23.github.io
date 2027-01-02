/* 手机时代 · 界面层 */
(function () {
  'use strict';
  var PE = window.PE;
  var D = PE.data, S = PE.sim;

  var st = null;
  var ui = {
    view: 'dash',
    pace: 7,
    draft: null,
    chat: [],
    busy: false,
    undo: [],
    compareId: '',
    delta: null,
    sel: { origin: 'small', diff: 'normal', style: 'geek', year: 2010, color: '#4aa3ff', trait: 'none', scenario: null, challenge: null }
  };
  var SAVE_KEY = 'phone_era_save_v1';
  var LLM_KEY = 'phone_era_llm_v1';
  var AI_KEY = 'phone_era_ai_v1';
  var LLM_BRIEF_KEY = 'phone_era_llmbrief_v1';
  var THEME_KEY = 'phone_era_theme_v1';   // 界面主题色：只存本机浏览器，不进存档（与 LLM/AI 配置一样跨局保留）
  var llm = { enabled: false, baseUrl: 'https://api.openai.com/v1', key: '', model: 'gpt-4o-mini' };
  // V3.4.0：AI 自动提醒 / LLM 自动简报（默认都开），只存 localStorage，不进存档
  var aiCfg = { remind: true, brief: true };
  var llmBrief = { list: [], picks: [], day: -999 };   // LLM 自动简报结果（内存）
  var llmBriefRec = { sig: '', day: -999 };            // 请求节流：同一局面 7 天内不重复
  var llmBriefBusy = false;                           // 请求进行中，防止并发
  var compMemo = {};                                   // 竞品价格基线，用来发现降价

  PE.app = { get state() { return st; }, ui: ui };

  /* ---------------- 小工具 ---------------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var m = S.fmtMoney;
  function un(v) {
    v = v || 0;
    if (v >= 1e8) return (v / 1e8).toFixed(2) + '亿';
    if (v >= 1e4) return (v / 1e4).toFixed(1) + '万';
    return Math.round(v) + '';
  }
  function comma(v) { return Math.round(v || 0).toLocaleString('zh-CN'); }
  function pct(v) { return (v * 100).toFixed(2) + '%'; }
  function dateShort() {
    var d = S.dateOf(st.day);
    return d.year + '.' + String(d.month).padStart(2, '0') + '.' + String(d.dom).padStart(2, '0');
  }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.hidden = true; }, 2600);
  }

  /* ---------------- V3.27.16：名人堂 / 传承 localStorage 与健壮工具 ---------------- */
  var HALL_KEY = 'phone_era_hall_v1';
  var LEGACY_KEY = 'phone_era_legacy_v1';

  function hallLoad() {
    var h = { runs: [], best: null, unlockedTemplates: [] };
    try {
      var raw = localStorage.getItem(HALL_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (Array.isArray(p.runs)) h.runs = p.runs;
          if (p.best && typeof p.best === 'object') h.best = p.best;
          if (Array.isArray(p.unlockedTemplates)) h.unlockedTemplates = p.unlockedTemplates;
        }
      }
    } catch (e) {}
    if (simHas('hallEnsure')) {
      try { var eh = S.hallEnsure(h); if (eh && typeof eh === 'object') h = eh; } catch (e2) {}
    }
    if (!Array.isArray(h.runs)) h.runs = [];
    if (!h.best || typeof h.best !== 'object') h.best = null;
    if (!Array.isArray(h.unlockedTemplates)) h.unlockedTemplates = [];
    return h;
  }
  function hallSave(h) {
    try { localStorage.setItem(HALL_KEY, JSON.stringify(h || { runs: [], best: null, unlockedTemplates: [] })); } catch (e) {}
  }
  function legacyLoad() {
    try {
      var raw = localStorage.getItem(LEGACY_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      return (o && typeof o === 'object') ? o : null;
    } catch (e) { return null; }
  }
  function legacySave(o) {
    try { localStorage.setItem(LEGACY_KEY, JSON.stringify(o || {})); } catch (e) {}
  }
  function legacyClear() {
    try { localStorage.removeItem(LEGACY_KEY); } catch (e) {}
  }
  function fnum(v, d) {
    var n = Number(v);
    if (!isFinite(n)) n = (d == null ? 0 : d);
    return n;
  }
  function clampN(v, lo, hi) {
    v = fnum(v, lo);
    return Math.max(lo, Math.min(hi, v));
  }
  function mdDate(day) {
    if (!simHas('dateString')) return '—';
    try {
      return String(S.dateString(day)).replace(/ 年 | 月 /g, '.').replace(' 日', '');
    } catch (e) { return '—'; }
  }
  function kpiHtml(k, v, s, cls) {
    return '<div class="kpi"><div class="k">' + esc(k) + '</div>' +
      '<div class="v ' + (cls || '') + '">' + v + '</div>' +
      (s != null && s !== '' ? '<div class="s">' + s + '</div>' : '') + '</div>';
  }
  // 并行开发期：sim 新接口尚未就绪时，UI 不抛错（返回 fallback）
  function simCall(name, args, fb) {
    if (!simHas(name)) return fb;
    try {
      var r = S[name].apply(S, args || []);
      return (r === undefined) ? fb : r;
    } catch (e) { return fb; }
  }
  function ensureSys(name) {
    if (!simHas(name)) return null;
    try { return S[name](st); } catch (e) { return null; }
  }
  // 统一处理写操作：成功保存/重绘/提示，失败只提示
  function doSim(name, args) {
    return simCall(name, args, null);
  }
  function afterSim(r, okMsg) {
    if (!r || r.ok === false) { toast((r && r.msg) || '操作失败'); return false; }
    save();
    renderAll();
    var msg = r.msg || okMsg || '';
    if (msg) toast(msg);
    return true;
  }
  function osDefOf(y) {
    var list = (D.OS_PROMISE || []);
    y = Number(y) || 0;
    for (var i = 0; i < list.length; i++) {
      if (Number(list[i].years) === y) return list[i];
    }
    return list[0] || { years: 0, name: '不承诺', cost: 0, rating: 0, perYear: 0, desc: '' };
  }
  function tierNameOf(lv) {
    var tiers = D.SERIES_TIERS || [
      { lv: 1, name: '入门' }, { lv: 2, name: '中端' }, { lv: 3, name: '中高端' },
      { lv: 4, name: '高端' }, { lv: 5, name: '旗舰' }
    ];
    var t = tiers.filter(function (x) { return Number(x.lv) === Number(lv); })[0];
    return t ? t.name : '';
  }
  function seriesPrefixOf(seriesId) {
    if (!seriesId || !simHas('seriesFind')) return '';
    try {
      var f = S.seriesFind(st, seriesId);
      if (f && f.ok && f.series && f.series.prefix) return f.series.prefix;
    } catch (e) {}
    return '';
  }
  function dimBarHtml(label, v) {
    var n = Math.round(clampN(v, 0, 100));
    return '<div class="hr-dim"><span class="hr-dim-lab">' + esc(label) + '</span>' +
      '<span class="bar-track"><i class="bar-fill" style="width:' + n + '%"></i></span>' +
      '<span class="hr-dim-val">' + n + '</span></div>';
  }

  /* ---------------- 界面主题色（默认蓝为原版配色，其余为低饱和色系；色值在 styles.css 的 html[data-theme]） ---------------- */
  var DEFAULT_THEME = 'blue';
  function themeList() {
    var list = (D.THEMES && D.THEMES.length) ? D.THEMES : [];
    if (!list.some(function (t) { return t.id === DEFAULT_THEME; })) {
      list = [{ id: DEFAULT_THEME, name: '默认蓝', bg: '#0f141d', accent: '#4ea1ff', accent2: '#8ecbff', desc: '原版配色（默认）' }].concat(list);
    }
    return list;
  }
  function readThemeId() {
    try {
      var v = localStorage.getItem(THEME_KEY);
      if (v && themeList().some(function (t) { return t.id === v; })) return v;
    } catch (e) {}
    return DEFAULT_THEME;
  }
  function applyTheme(id) {
    var want = id || readThemeId();
    var th = themeList().filter(function (t) { return t.id === want; })[0];
    if (!th) th = themeList().filter(function (t) { return t.id === DEFAULT_THEME; })[0];
    try { document.documentElement.setAttribute('data-theme', th.id); } catch (e) {}
    try {
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta && th.bg) meta.setAttribute('content', th.bg);
    } catch (e2) {}
    return th.id;
  }
  function themeCardsHtml() {
    var cur = readThemeId();
    return '<div class="theme-grid">' + themeList().map(function (t) {
      var on = cur === t.id;
      return '<button type="button" class="theme-card' + (on ? ' on' : '') + '" data-action="set-theme" data-v="' + esc(t.id) + '" title="' + esc(t.desc || t.name) + '">' +
        '<span class="sw" style="background:linear-gradient(90deg,' + esc(t.bg || '#0f141d') + ' 0 30%,' + esc(t.accent || '#4ea1ff') + ' 30% 72%,' + esc(t.accent2 || '#8ecbff') + ' 72% 100%)"></span>' +
        '<span class="tn">' + esc(t.name) + '</span>' + (on ? '<span class="tk">✓</span>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function themeAccentColor() {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v;
    } catch (e) {}
    return '#4ea1ff';
  }
  function cssVarColor(name, fb) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v;
    } catch (e) {}
    return fb;
  }
  /* 单色线性图标（1.5px stroke，自绘，无外部依赖）：用于侧栏导航与界面标题，替代几何字符 / Emoji 装饰 */
  var ICON_PATHS = {
    dash: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    designer: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    rd: '<path d="M9 3h6"/><path d="M10 3v6.2l-5 8.2A2 2 0 0 0 6.7 20.5h10.6A2 2 0 0 0 19 17.4l-5-8.2V3"/><path d="M7.5 15h9"/>',
    lineup: '<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>',
    market: '<path d="M4 10v10h16V10"/><path d="M3 10 5 4h14l2 6"/><path d="M9 20v-6h6v6"/>',
    brand: '<path d="M12 3 4 7v5c0 4.6 3.2 8.3 8 9 4.8-.7 8-4.4 8-9V7l-8-4Z"/><path d="m9 12 2 2 4-4"/>',
    reviews: '<path d="M21 12a8.5 8.5 0 0 1-8.5 8.5H4l1.8-3.2A8.5 8.5 0 1 1 21 12Z"/><path d="M8.5 11h7M8.5 14h4.5"/>',
    finance: '<path d="M3 7h18v12H3z"/><path d="M3 7V5h18v2"/><path d="M16 13h4"/>',
    supply: '<path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/>',
    community: '<path d="M20.5 8.8c0 5-8.5 10-8.5 10s-8.5-5-8.5-10a5 5 0 0 1 8.5-3.2A5 5 0 0 1 20.5 8.8Z"/>',
    team: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M16 5a3 3 0 0 1 0 6"/><path d="M17.5 14.6c2.1.6 3.5 2.4 3.5 5"/>',
    hall: '<path d="M8 3h8v6a4 4 0 0 1-8 0V3Z"/><path d="M8 5H4v1.5A3.5 3.5 0 0 0 7.5 10"/><path d="M16 5h4v1.5A3.5 3.5 0 0 1 16.5 10"/><path d="M12 13v4"/><path d="M8 20h8"/><path d="M10 17h4l1 3H9l1-3Z"/>',
    advisor: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>',
    expand: '<path d="M12 2.5 4.5 6.2v5.6L12 15.5l7.5-3.7V6.2L12 2.5Z"/><path d="M4.5 12.2 12 16l7.5-3.8"/><path d="M12 15.5v6"/><path d="M8 20.5h8"/>',
    about: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.5h.01"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2.9-1.2 1.8"/><path d="M12 16.5h.01"/>'
  };
  function ic(name, size) {
    var sz = size || 18;
    return '<svg class="ico-svg" width="' + sz + '" height="' + sz + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON_PATHS[name] || '') + '</svg>';
  }

  function openModal(html, opts) {
    var root = $('modalRoot');
    root.innerHTML = '<div class="modal-mask"><div class="modal">' + html + '</div></div>';
    if (opts && opts.onMount) opts.onMount(root.querySelector('.modal'));
  }
  function closeModal() { $('modalRoot').innerHTML = ''; }

  function shade(hex, f) {
    var c = hex.replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    var r = Math.round(parseInt(c.slice(0, 2), 16) * f);
    var g = Math.round(parseInt(c.slice(2, 4), 16) * f);
    var b = Math.round(parseInt(c.slice(4, 6), 16) * f);
    return 'rgb(' + Math.min(255, r) + ',' + Math.min(255, g) + ',' + Math.min(255, b) + ')';
  }

  /* ---------------- 手机图形 ---------------- */
  function phoneSVG(spec, color, w) {
    w = w || 150;
    var shp = S.get(D.SHAPES, spec.shp) || D.SHAPES[0];
    var form = S.get(D.FORMS, spec.form) || D.FORMS[0];
    var isTablet = form.id === 'tablet';
    var isFold = form.id === 'fold';
    var isFlip = form.id === 'flip';
    var id = 'g' + Math.random().toString(36).slice(2, 8);
    var bezel = 9;
    var chin = 14;
    if (shp.id === 'shp3' || shp.id === 'shp4') { bezel = 6; chin = 8; }
    if (shp.id === 'shp5' || shp.id === 'shp6') { bezel = 4; chin = 6; }
    if (shp.id === 'shp7' || shp.id === 'shp8') { bezel = 3; chin = 4; }

    var x = 14, y = 6, bw = 92, bh = 248, r = 13;
    if (isTablet) { x = 9; y = 28; bw = 102; bh = 204; r = 10; bezel = 6; chin = 8; }
    if (isFold) { x = 10; y = 6; bw = 100; bh = 248; r = 12; bezel = 5; chin = 6; }
    if (isFlip) { x = 14; y = 6; bw = 92; bh = 248; r = 13; }

    var sx = x + bezel, sy = y + bezel, sw = bw - bezel * 2, sh = bh - bezel - chin;

    var notch = '';
    if (!isTablet) {
      if (shp.id === 'shp5') notch = '<rect x="' + (x + bw / 2 - 18) + '" y="' + sy + '" width="36" height="7" rx="3.5" fill="#05070a"/>';
      if (shp.id === 'shp6') notch = '<ellipse cx="' + (x + bw / 2) + '" cy="' + (sy + 2) + '" rx="8" ry="5" fill="#05070a"/>';
      if (shp.id === 'shp7') notch = '<circle cx="' + (x + bw / 2) + '" cy="' + (sy + 7) + '" r="4" fill="#05070a"/>';
      if (shp.id === 'shp8') notch = '<rect x="' + (x + bw / 2 - 10) + '" y="' + sy + '" width="20" height="5" rx="2.5" fill="#05070a"/>';
    }

    var hinge = '';
    if (isFold) {
      hinge = '<rect x="' + (x + bw / 2 - 0.8) + '" y="' + sy + '" width="1.6" height="' + sh + '" fill="rgba(255,255,255,.10)"/>';
    }
    if (isFlip) {
      hinge = '<rect x="' + sx + '" y="' + (y + bh * 0.62) + '" width="' + sw + '" height="1.4" fill="rgba(255,255,255,.10)"/>';
    }

    return '<svg width="' + w + '" viewBox="0 0 120 260" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' +
      '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="' + shade(color, 1.35) + '"/>' +
      '<stop offset="55%" stop-color="' + color + '"/>' +
      '<stop offset="100%" stop-color="' + shade(color, 0.55) + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + 's" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#0b1a2e"/>' +
      '<stop offset="50%" stop-color="#14284a"/>' +
      '<stop offset="100%" stop-color="#241a3d"/>' +
      '</linearGradient>' +
      '</defs>' +
      '<rect x="' + (x - 2) + '" y="' + (y - 2) + '" width="' + (bw + 4) + '" height="' + (bh + 4) + '" rx="' + (r + 2) + '" fill="#05070a"/>' +
      '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + bh + '" rx="' + r + '" fill="url(#' + id + 'b)"/>' +
      '<rect x="' + (x + 1.5) + '" y="' + (y + 1.5) + '" width="' + (bw - 3) + '" height="' + (bh - 3) + '" rx="' + (r - 1.5) + '" fill="none" stroke="rgba(255,255,255,.16)"/>' +
      '<rect x="' + sx + '" y="' + sy + '" width="' + sw + '" height="' + sh + '" rx="4" fill="url(#' + id + 's)"/>' +
      hinge + notch +
      (isTablet ? '' : '<rect x="' + (x - 2) + '" y="' + (y + 62) + '" width="2" height="24" rx="1" fill="' + shade(color, 0.6) + '"/>' +
        '<rect x="' + (x - 2) + '" y="' + (y + 94) + '" width="2" height="34" rx="1" fill="' + shade(color, 0.6) + '"/>' +
        '<rect x="' + (x + bw) + '" y="' + (y + 78) + '" width="2" height="44" rx="1" fill="' + shade(color, 0.6) + '"/>') +
      '</svg>';
  }

  function colorFor(spec) {
    var yr = Math.max(2010, Math.min(2027, st ? st.year : 2010));
    var keys = Object.keys(D.COLORS).map(Number).sort(function (a, b) { return a - b; });
    var pick = keys[0];
    keys.forEach(function (k) { if (k <= yr) pick = k; });
    var list = D.COLORS[pick];
    var idx = (spec && spec.shp ? spec.shp.charCodeAt(spec.shp.length - 1) : 0) % list.length;
    return list[idx][1];
  }

  /* ---------------- 图表 ---------------- */
  function drawChart(cv, pts, color, opts) {
    if (!cv) return;
    opts = opts || {};
    var dpr = window.devicePixelRatio || 1;
    var W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = W * dpr; cv.height = H * dpr;
    }
    var c = cv.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    if (!pts.length) return;

    var padL = 6, padR = 6, padT = 10, padB = 18;
    var w = W - padL - padR, h = H - padT - padB;
    var max = -Infinity, min = Infinity;
    pts.forEach(function (p) { if (p.y > max) max = p.y; if (p.y < min) min = p.y; });
    if (max === min) { max = max + 1; min = min - 1; }
    if (opts.zero) min = 0;
    var span = max - min || 1;
    function X(i) { return padL + (w * i) / Math.max(1, pts.length - 1); }
    function Y(v) { return padT + h - ((v - min) / span) * h; }
    var hex6 = /^#[0-9a-fA-F]{6}$/.test(color);

    function render(hoverIdx) {
      c.clearRect(0, 0, W, H);
      // 横向网格（细虚线，弱化辅助线）
      c.strokeStyle = 'rgba(255,255,255,.045)';
      c.lineWidth = 1;
      if (c.setLineDash) c.setLineDash([2, 4]);
      for (var i = 0; i <= 4; i++) {
        var gy = padT + (h / 4) * i;
        c.beginPath(); c.moveTo(padL, gy); c.lineTo(padL + w, gy); c.stroke();
      }
      if (c.setLineDash) c.setLineDash([]);

      // 平滑曲线：相邻点中点做二次贝塞尔，避免折线锯齿
      function trace() {
        var n = pts.length;
        c.moveTo(X(0), Y(pts[0].y));
        if (n === 1) return;
        if (n === 2) { c.lineTo(X(1), Y(pts[1].y)); return; }
        for (var k = 1; k < n - 1; k++) {
          var mx = (X(k) + X(k + 1)) / 2, my = (Y(pts[k].y) + Y(pts[k + 1].y)) / 2;
          c.quadraticCurveTo(X(k), Y(pts[k].y), mx, my);
        }
        c.lineTo(X(n - 1), Y(pts[n - 1].y));
      }

      // 面积（收敛的淡渐变）
      var grad = c.createLinearGradient(0, padT, 0, padT + h);
      grad.addColorStop(0, hex6 ? color + '38' : color);
      grad.addColorStop(1, hex6 ? color + '00' : 'rgba(0,0,0,0)');
      c.beginPath();
      trace();
      c.lineTo(X(pts.length - 1), padT + h);
      c.lineTo(X(0), padT + h);
      c.closePath();
      c.fillStyle = grad;
      c.fill();

      // 线
      c.beginPath();
      trace();
      c.strokeStyle = color;
      c.lineWidth = 1.6;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.stroke();

      // 事件打点（发布 / 改款 / 促销 / 对手出手）：竖向虚线 + 顶部圆点
      if (opts.marks && opts.marks.length) {
        opts.marks.forEach(function (mk) {
          var mx = X(Math.max(0, Math.min(pts.length - 1, mk.i)));
          c.save();
          c.strokeStyle = mk.c; c.globalAlpha = 0.45; c.lineWidth = 1;
          if (c.setLineDash) c.setLineDash([3, 3]);
          c.beginPath(); c.moveTo(mx, padT); c.lineTo(mx, padT + h); c.stroke();
          c.restore();
          c.beginPath(); c.arc(mx, padT + 1, 2.4, 0, Math.PI * 2); c.fillStyle = mk.c; c.fill();
        });
      }

      // 末点：淡描环 + 实心点
      var lastX = X(pts.length - 1), lastY = Y(pts[pts.length - 1].y);
      c.beginPath();
      c.arc(lastX, lastY, 5.5, 0, Math.PI * 2);
      c.fillStyle = hex6 ? color + '26' : 'rgba(255,255,255,.10)';
      c.fill();
      c.beginPath();
      c.arc(lastX, lastY, 2.6, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();

      // 悬停准星与当前点
      if (hoverIdx >= 0 && pts[hoverIdx]) {
        var hx = X(hoverIdx), hy = Y(pts[hoverIdx].y);
        c.strokeStyle = 'rgba(255,255,255,.24)'; c.lineWidth = 1;
        if (c.setLineDash) c.setLineDash([2, 3]);
        c.beginPath(); c.moveTo(hx, padT); c.lineTo(hx, padT + h); c.stroke();
        if (c.setLineDash) c.setLineDash([]);
        c.beginPath(); c.arc(hx, hy, 5.5, 0, Math.PI * 2);
        c.fillStyle = hex6 ? color + '30' : 'rgba(255,255,255,.14)';
        c.fill();
        c.beginPath(); c.arc(hx, hy, 2.4, 0, Math.PI * 2);
        c.fillStyle = color;
        c.fill();
      }

      // 轴标
      c.fillStyle = '#748195';
      c.font = '10px "JetBrains Mono", ui-monospace, monospace';
      c.fillText(opts.fmt ? opts.fmt(max) : Math.round(max), padL, padT - 1);
      c.fillText(opts.fmt ? opts.fmt(min) : Math.round(min), padL, padT + h + 12);
    }
    render(-1);

    // 悬停 / 触控：细准星 + 极简浮窗
    var box = cv.parentNode, tip = null;
    if (box && box.classList && box.classList.contains('chart-box')) {
      tip = box.querySelector('.chart-tip');
      if (!tip) {
        tip = document.createElement('div');
        tip.className = 'chart-tip';
        tip.hidden = true;
        box.appendChild(tip);
      }
    }
    cv._hover = {
      move: function (ev) {
        var t = (ev.touches && ev.touches[0]) ? ev.touches[0] : ev;
        if (!t || t.clientX == null) return;
        var rect = cv.getBoundingClientRect ? cv.getBoundingClientRect() : null;
        if (!rect) return;
        var i = Math.round((t.clientX - rect.left - padL) / (w || 1) * (pts.length - 1));
        i = Math.max(0, Math.min(pts.length - 1, i));
        render(i);
        if (tip) {
          var pt = pts[i];
          var dstr = '';
          if (pt.d != null) dstr = (typeof S !== 'undefined' && typeof S.dateString === 'function') ? S.dateString(pt.d) : ('第 ' + (pt.d + 1) + ' 天');
          tip.innerHTML = (dstr ? '<span class="ct-d">' + esc(dstr) + '</span>' : '') + '<b>' + esc(opts.fmt ? opts.fmt(pt.y) : String(Math.round(pt.y))) + '</b>';
          tip.hidden = false;
          var flip = X(i) > W - 120;
          tip.classList.toggle('left', flip);
          tip.style.left = Math.round(X(i) + (flip ? -12 : 12)) + 'px';
          tip.style.top = Math.round(Math.max(20, Math.min(H - 20, Y(pt.y) - 24))) + 'px';
        }
      },
      leave: function () {
        render(-1);
        if (tip) tip.hidden = true;
      }
    };
    if (!cv._hoverBound) {
      cv._hoverBound = true;
      cv.addEventListener('mousemove', function (ev) { if (cv._hover) cv._hover.move(ev); });
      cv.addEventListener('mouseleave', function () { if (cv._hover) cv._hover.leave(); });
      cv.addEventListener('touchstart', function (ev) { if (cv._hover) cv._hover.move(ev); }, { passive: true });
      cv.addEventListener('touchmove', function (ev) { if (cv._hover) cv._hover.move(ev); }, { passive: true });
    }
  }

  /* ---------------- 顶栏 ---------------- */
  function renderTop() {
    var tb = $('topbar');
    if (!st) { tb.innerHTML = ''; return; }
    var d = S.dateOf(st.day);
    var share = st.regions[0].share || 0;
    var cashCls = st.cash < 0 ? 'bad' : (st.cash > st.credit ? '' : 'warn');
    tb.innerHTML =
      '<div class="brand-mark">' +
        '<div class="brand-logo">' + esc(st.brandName.slice(0, 1)) + '</div>' +
        '<div><div class="brand-name">' + esc(st.brandName) + '</div>' +
        '<div class="brand-sub">' + esc(st.origin.name) + ' · ' + esc(st.difficulty.name) + '</div></div>' +
      '</div>' +
      '<div class="stat"><div class="k">日期</div><div class="v">' + dateShort() + '</div></div>' +
      '<div class="stat"><div class="k">现金</div><div class="v ' + cashCls + '">' + m(st.cash) + '</div></div>' +
      '<div class="stat"><div class="k">品牌值</div><div class="v">' + st.brand.toFixed(1) + '</div></div>' +
      '<div class="stat"><div class="k">中国份额</div><div class="v">' + pct(share) + '</div></div>' +
      '<div class="spacer"></div>' +
      '<div class="pace-wrap">' +
        '<span class="hint">每回合</span>' +
        '<select class="pace-select" id="paceSel">' +
          [1, 2, 3, 4, 5, 6, 7, 15, 30].map(function (n) {
            return '<option value="' + n + '"' + (ui.pace === n ? ' selected' : '') + '>' + n + ' 天</option>';
          }).join('') +
        '</select>' +
        '<button class="btn primary advance-btn" data-action="advance">推进 ' + ui.pace + ' 天</button>' +
      '</div>';
  }

  /* ---------------- 侧栏 ---------------- */
  var RAIL = [
    { id: 'dash', ico: 'dash', name: '概览' },
    { id: 'designer', ico: 'designer', name: '立项' },
    { id: 'rd', ico: 'rd', name: '研发' },
    { id: 'lineup', ico: 'lineup', name: '机型' },
    { id: 'market', ico: 'market', name: '市场' },
    { id: 'brand', ico: 'brand', name: '品牌' },
    { id: 'reviews', ico: 'reviews', name: '口碑' },
    { id: 'finance', ico: 'finance', name: '财务' },
    { id: 'supply', ico: 'supply', name: '供应链' },
    { id: 'community', ico: 'community', name: '社区' },
    { id: 'team', ico: 'team', name: '团队' },
    { id: 'expand', ico: 'expand', name: '拓展' },
    { id: 'hall', ico: 'hall', name: '名人堂' },
    { id: 'advisor', ico: 'advisor', name: '顾问' },
    { id: 'settings', ico: 'settings', name: '设置' },
    { id: 'about', ico: 'about', name: '关于' },
    { id: 'help', ico: 'help', name: '玩法' }
  ];
  function renderRail() {
    $('rail').innerHTML = RAIL.map(function (r) {
      return '<button class="rail-item' + (ui.view === r.id ? ' active' : '') + '" data-action="go" data-view="' + r.id + '">' +
        '<span class="ico">' + ic(r.ico, 18) + '</span><span>' + r.name + '</span></button>';
    }).join('');
  }

  /* ---------------- 主动提醒 ---------------- */
  function activeAlerts() {
    var out = [];
    var active = st.products.filter(function (p) { return p.active && !p.discontinued; });
    var stockout = active.filter(function (p) { return p.stockoutDays > 2; })
      .sort(function (a, b) { return b.stockoutDays - a.stockoutDays; })[0];
    if (stockout) {
      out.push({ tone: 'bad', w: 100, text: '「' + stockout.name + '」连续缺货 ' + stockout.stockoutDays + ' 天，正在漏单', action: 'capacity', label: '扩产 2000 台/天' });
    }
    var overstock = active.filter(function (p) { return p.lastSales > 0 && p.stock / p.lastSales > 45; })[0];
    if (overstock) {
      out.push({ tone: 'warn', w: 70, text: '「' + overstock.name + '」库存压了 ' + Math.round(overstock.stock / overstock.lastSales) + ' 天', action: 'pricecut', label: '全系降价 300' });
    }
    var burn = S.fixedOpex(st) + st.marketing.daily;
    if (st.cash > 0 && burn > 0 && st.cash / burn < 90) {
      out.push({ tone: 'bad', w: 90, text: '现金只够 ' + Math.round(st.cash / burn) + ' 天', action: 'loan', label: '去贷款' });
    }
    if ((st.rd || []).length === 0 && st.year >= 2016 && st.cash > 5e8) {
      out.push({ tone: '', w: 40, text: '研发中心空着，对手可没闲着', action: 'rd', label: '去研发' });
    }
    out.sort(function (a, b) { return b.w - a.w; });
    return out.slice(0, 2);
  }

  function execAlert(kind) {
    if (kind === 'capacity') {
      if (!S.buyCapacity(st, 2000)) return '现金不足';
    } else if (kind === 'pricecut') {
      st.products.forEach(function (p) {
        if (p.active && !p.discontinued) S.applyPrice(st, p, Math.max(199, p.price - 300));
      });
    } else if (kind === 'loan') { askLoan(); return 'modal'; }
    else if (kind === 'rd') { ui.view = 'rd'; renderAll(); return 'nav'; }
    else if (kind === 'designer') { ui.view = 'designer'; if (!ui.draft) makeDraft(); renderAll(); return 'nav'; }
    else if (kind === 'lineup') { ui.view = 'lineup'; renderAll(); return 'nav'; }
    else return 'unknown';
    save();
    renderAll();
    return 'done';
  }

  function renderAlerts() {
    var list = activeAlerts();
    if (!list.length) return '';
    return '<div style="display:grid;gap:8px;margin-bottom:16px">' + list.map(function (a) {
      return '<div class="alert ' + a.tone + '"><span>' + esc(a.text) + '</span>' +
        '<button class="btn small" data-action="alert-act" data-kind="' + a.action + '">' + a.label + '</button></div>';
    }).join('') + '</div>';
  }

  /* ---------------- 概览 ---------------- */
  function viewDash() {
    if (st.finished) return viewFinish();
    if (st.gameOver) return viewGameOver();
    var active = st.products.filter(function (p) { return p.active && !p.discontinued; });
    var share = st.regions[0].share || 0;
    var h = st.history.slice(-180);
    var sales = h.map(function (x) { return { y: x.sales }; });
    var cash = h.map(function (x) { return { y: x.cash }; });

    var kpiIpo = st.ipo ?
      '<div class="kpi"><div class="k">总市值</div><div class="v">' + m(st.ipo.marketCap) + '</div>' +
      '<div class="s">股价 ¥' + st.ipo.price.toFixed(2) + ' · ' + esc(st.ipo.exchangeName) + '</div></div>' : '';

    var kpis =
      '<div class="kpis' + (st.ipo ? ' kpis-5' : '') + '">' +
        '<div class="kpi"><div class="k">现金</div><div class="v">' + m(st.cash) + '</div><div class="s">授信额度 ' + m(st.credit) + '</div></div>' +
        '<div class="kpi"><div class="k">品牌值</div><div class="v">' + st.brand.toFixed(1) + '</div><div class="s">' + brandWord(st.brand) + '</div></div>' +
        '<div class="kpi"><div class="k">中国份额</div><div class="v">' + pct(share) + '</div><div class="s">在售 ' + active.length + ' 款</div></div>' +
        '<div class="kpi"><div class="k">累计销量</div><div class="v">' + un(st.stats.units) + '</div><div class="s">累计营收 ' + m(st.stats.revenue) + '</div></div>' +
        kpiIpo +
      '</div>';

    var chartPanel =
      (function () {
        var METRICS = [['sales', '销量', '台 / 天'], ['cash', '现金', '元'], ['brand', '品牌值', '分'], ['share', '中国份额', '%'], ['cover', '库存周转', '可售天数']];
        var cm = ui.chartMetric || 'sales';
        var curM = METRICS.filter(function (m) { return m[0] === cm; })[0] || METRICS[0];
        return '<div class="panel" id="chartPanel">' +
          '<div class="panel-title"><span class="t">经营曲线</span><span class="hint">近 180 天 · ' + curM[2] + '</span></div>' +
          '<div class="row wrap chart-tabs" style="gap:6px;margin-bottom:8px">' +
            METRICS.map(function (m) {
              return '<button class="btn small' + (m[0] === cm ? ' primary' : '') + '" data-action="chart-metric" data-m="' + m[0] + '">' + m[1] + '</button>';
            }).join('') +
          '</div>' +
          '<div class="chart-box"><canvas id="chartSales"></canvas></div>' +
          '<div class="chart-marks" id="chartMarks"></div>' +
        '</div>';
      })();

    var list = active.length
      ? active.map(productCard).join('')
      : '<div class="hint" style="padding:18px 0">还没有在售机型。去「立项」设计第一款手机。</div>';

    var side =
      '<div class="panel">' +
        '<div class="panel-title"><span class="t">在售机型</span><span class="hint">' + active.length + ' 款</span></div>' +
        '<div class="grid" style="gap:12px">' + list + '</div>' +
      '</div>' +
      '<div class="panel">' +
        '<div class="panel-title"><span class="t">运营</span></div>' +
        '<div class="stat-list">' +
          statLine('产能', comma(st.capacity) + ' 台/天', '') +
          statLine('产能利用率', st.capacity > 0 ? Math.min(100, Math.round((S.forecastProduction(st) || 0) / st.capacity * 100)) + '%' : '—', '') +
          statLine('营销预算', m(st.marketing.daily) + ' / 天', '') +
          statLine('渠道结算', Math.round(S.channelRate(st) * 100) + '%', '') +
          statLine('负债', m(st.debt || 0) + ' / 授信 ' + m(S.loanLimit(st)), (st.debt || 0) > S.loanLimit(st) * 0.7 ? 'warn' : '') +
          (st.ipo ? statLine('总市值', m(st.ipo.marketCap), '') : '') +
        '</div>' +
        '<div class="divider"></div>' +
        '<div class="row wrap" style="gap:8px;margin-top:10px">' +
          '<button class="btn small" data-action="capacity">调整产能</button>' +
          '<button class="btn small" data-action="marketing">调整营销</button>' +
          '<button class="btn small" data-action="loan">贷款 / 还款</button>' +
        '</div>' +
        '<div class="row wrap" style="gap:8px;margin-top:8px">' +
          '<button class="btn small ' + (st.autoProduction !== false ? 'good' : '') + '" data-action="toggle-auto" data-key="autoProduction">自动生产 ' + (st.autoProduction !== false ? '开' : '关') + '</button>' +
          '<button class="btn small ' + (st.autoPrice ? 'good' : '') + '" data-action="toggle-auto" data-key="autoPrice">自动定价 ' + (st.autoPrice ? '开' : '关') + '</button>' +
          '<button class="btn small ' + (st.autoCapacity !== false ? 'good' : '') + '" data-action="toggle-auto" data-key="autoCapacity">自动扩产 ' + (st.autoCapacity !== false ? '开' : '关') + '</button>' +
        '</div>' +
      '</div>' +
      ecoPanel() +
      monthBriefPanel() +
      '<div class="panel">' +
        '<div class="panel-title"><span class="t">动态</span></div>' +
        '<div class="news">' + newsList(8) + '</div>' +
        '<div class="hint" style="margin-top:8px">' + esc(D.HINTS[(st.day + 3) % D.HINTS.length]) + '</div>' +
      '</div>';

    return renderAlerts() + goalPanelHTML() + startModePanel() + kpis +
      '<div class="grid g-dash">' +
        '<div class="grid" style="gap:16px">' + rivalPendingPanel() + assistantPanel() + chartPanel + '</div>' +
        '<div class="grid" style="gap:16px">' + side + '</div>' +
      '</div>';
  }

  /* 经营月报简报（新增）：每 30 天自动生成，最新一期摘要 + 查看/导出 */
  function monthBriefPanel() {
    var reps = st.monthReports || [];
    var r = reps[0];
    if (!r) {
      return '<div class="panel" id="monthBrief"><div class="panel-title"><span class="t">经营月报</span><span class="hint">每 30 天自动生成</span></div>' +
        '<div class="hint">推进到下一个月度结算后，这里会出现第一份月报（月销量、净利、份额、库存周转、产能缺口与缺货丢单）。</div></div>';
    }
    var pf = r.profit >= 0 ? '+' : '';
    var coverCls = (r.cover != null && r.targetCover != null && r.cover > r.targetCover * 2.2) ? 'warn' : '';
    return '<div class="panel" id="monthBrief"><div class="panel-title"><span class="t">经营月报</span><span class="hint">' + esc(r.label) + ' · 已存 ' + reps.length + ' 期</span></div>' +
      '<div class="stat-list">' +
        statLine('月销量', un(r.units) + ' 台', '') +
        statLine('月营收', m(r.revenue), '') +
        (r.services > 0 ? statLine('服务收入', m(r.services), 'good') : '') +
        statLine('月净利', '<span class="' + (r.profit >= 0 ? 'good' : 'bad') + '">' + pf + m(r.profit) + '</span>', '') +
        statLine('份额 / 品牌', r.share + '% · ' + r.brand, '') +
        statLine('期末库存', comma(r.stock) + ' 台' + (r.cover != null ? '（可售 ' + r.cover + ' 天' : '') + (r.targetCover != null ? '，目标 ' + r.targetCover + ' 天）' : ''), coverCls) +
        (r.capShortDays > 0 ? statLine('产能缺口', r.capShortDays + ' 天排产超产能，丢单 ' + comma(r.lost || 0) + ' 台', 'warn') : '') +
      '</div>' +
      '<div class="row wrap" style="gap:8px;margin-top:10px">' +
        '<button class="btn small" data-action="month-report" data-i="0">查看月报</button>' +
        '<button class="btn small" data-action="month-report-png" data-i="0">导出图片</button>' +
      '</div></div>';
  }

  /* 概览页：待应对的对手动作提示条（未开启活的对手时返回空串） */
  function rivalPendingPanel() {
    if (!S.rivalResponseActive || !S.rivalResponseActive(st)) return '';
    var acts = S.rivalResponseList(st);
    if (!acts.length) return '';
    var a = acts[0];
    return '<div class="panel rival-banner" id="rivalBanner">' +
      '<div class="panel-title"><span class="t">对手动作待应对</span><span class="hint">' + acts.length + ' 条 · 60 天内有效</span></div>' +
      '<div style="margin-bottom:8px">' + esc(a.text) + '</div>' +
      '<button class="btn small good" data-action="go" data-view="market">去「市场 → 行业情报」应对</button>' +
    '</div>';
  }

  /* 年度目标面板（V3.6.0）：未选时三选一，选了显示进度，跨年由 sim 结算 */
  function goalPanelHTML() {
    if (!st || st.finished || st.gameOver) return '';
    if ((!st.yearGoals || st.yearGoals.year !== st.year) && st.year <= D.END_YEAR) S.rollYearGoals(st);
    var yg = st.yearGoals;
    if (!yg) return '';
    function valTxt(g, v) {
      if (g.fmt === 'cash') return m(v);
      if (g.fmt === 'num') return un(Math.round(v)) + ' 台';
      return String(Math.round(v));
    }
    var lg = st.lastGoal;
    var lastHtml = lg ? '<div class="hint" style="margin-top:8px">' + (lg.ok ? '<span class="goal-done">✓</span>' : '<span class="goal-fail">✗</span>') +
      ' 上一次目标「' + esc(lg.name) + '」' + (lg.ok ? '已达成，奖励到手' : '未达成') + '</div>' : '';
    if (!yg.picked) {
      return '<div class="panel" id="goalPanel"><div class="panel-title"><span class="t">' + yg.year + ' 年度目标</span>' +
        '<span class="hint">三选一，年底自动结算，达成拿奖励（选了还能换）</span></div>' +
        '<div class="grid g-3" style="gap:10px">' + yg.options.map(function (o) {
          return '<div class="panel goal-card" style="padding:10px;margin:0">' +
            '<div style="font-weight:600">' + esc(o.name) + '</div>' +
            '<div class="hint">' + esc(o.desc) + '</div>' +
            '<div class="goal-reward">奖励：' + (o.rewardCash ? m(o.rewardCash) : '') +
              (o.rewardBrand ? (o.rewardCash ? ' · ' : '') + '品牌 +' + o.rewardBrand : '') + '</div>' +
            '<button class="btn small primary" data-action="goal-pick" data-id="' + o.id + '">选择</button></div>';
        }).join('') + '</div>' + lastHtml + '</div>';
    }
    var g = yg.picked;
    var cur = S.goalCur(st, g);
    var pctv = g.target > 0 ? Math.max(0, Math.min(100, Math.round(cur / g.target * 100))) : 0;
    return '<div class="panel" id="goalPanel"><div class="panel-title"><span class="t">' + yg.year + ' 年度目标 · ' + esc(g.name) + '</span>' +
      '<span class="hint">年底自动结算，随时可以换目标</span></div>' +
      '<div class="hint" style="margin-bottom:4px">' + esc(g.desc) + '</div>' +
      '<div class="stat-line"><span class="lab">进度</span><span class="val ' + (cur >= g.target ? 'good' : '') + '">' +
        valTxt(g, cur) + ' / ' + valTxt(g, g.target) + '</span></div>' +
      '<div class="goal-progress"><i style="width:' + pctv + '%"></i></div>' +
      '<div class="hint" style="margin-top:6px">奖励：' + (g.rewardCash ? m(g.rewardCash) : '') +
        (g.rewardBrand ? (g.rewardCash ? ' · ' : '') + '品牌 +' + g.rewardBrand : '') + '</div>' +
      '<div class="row" style="margin-top:8px"><button class="btn small ghost" data-action="goal-unpick">换目标</button></div>' +
      lastHtml + '</div>';
  }

  function brandWord(v) {
    if (v < 10) return '无人知晓';
    if (v < 25) return '小有名气';
    if (v < 45) return '区域品牌';
    if (v < 65) return '全国知名';
    if (v < 85) return '一线品牌';
    return '行业标杆';
  }

  function statLine(lab, val, cls) {
    return '<div class="stat-line"><span class="lab">' + lab + '</span><span class="val ' + (cls || '') + '">' + val + '</span></div>';
  }

  function simHas(name) { return typeof S[name] === 'function'; }

  /* V3.17.12：时代剧本 / 挑战开局目标面板 */
  function startModePanel() {
    if (!st || !simHas('startModeInfo')) return '';
    var list = [];
    try { list = S.startModeInfo(st) || []; } catch (e) { list = []; }
    if (!list.length) return '';
    var html = list.map(function (it) {
      var valTxt;
      if (it.fmt === 'num') valTxt = un(it.cur) + ' / ' + un(it.target) + ' 台';
      else if (it.fmt === 'cash') valTxt = m(it.cur) + ' / ' + m(it.target);
      else if (it.fmt === 'pct') valTxt = (it.cur * 100).toFixed(2) + '% / ' + (it.target * 100).toFixed(2) + '%';
      else valTxt = Math.round(it.cur) + ' / ' + Math.round(it.target);
      var barPct = it.target > 0 ? Math.max(0, Math.min(100, it.cur / it.target * 100)) : (it.done ? 100 : 0);
      var stateTxt;
      if (it.done) stateTxt = '<span class="good">✓ 已完成，奖励已发放</span>';
      else if (it.failed) stateTxt = '<span class="bad">✗ 超时未达成</span>';
      else stateTxt = '还剩 ' + it.daysLeft + ' 天';
      var reward = (it.rewardCash || it.rewardBrand)
        ? '<div class="goal-reward" style="margin-top:6px">奖励：' +
          (it.rewardCash ? m(it.rewardCash) : '') +
          (it.rewardBrand ? (it.rewardCash ? ' · ' : '') + '品牌 +' + it.rewardBrand : '') + '</div>'
        : '';
      return '<div class="panel start-mode-panel">' +
        '<div class="panel-title"><span class="t">' +
          (it.kind === 'scenario' ? '时代剧本 · ' : '挑战开局 · ') + esc(it.name) +
        '</span><span class="hint">' + stateTxt + '</span></div>' +
        '<div class="hint" style="margin-bottom:4px">' + esc(it.desc || '') + '</div>' +
        '<div class="hint">目标：' + esc(it.goalDesc || '') + '</div>' +
        '<div class="stat-line" style="margin-top:6px"><span class="lab">进度</span>' +
          '<span class="val ' + (it.done ? 'good' : (it.failed ? 'bad' : '')) + '">' + valTxt + '</span></div>' +
        '<div class="goal-progress"><i style="width:' + barPct + '%"></i></div>' + reward +
      '</div>';
    }).join('');
    return '<div id="startModePanel" style="display:grid;gap:16px;margin-bottom:16px">' + html + '</div>';
  }

  /* V3.17.12：智能经营助手与减负操作 */
  function assistantPanel() {
    if (!st || !simHas('assistantPlan')) return '';
    var plan = [];
    try { plan = S.assistantPlan(st) || []; } catch (e) { plan = []; }
    var body;
    if (!plan.length) {
      body = '<div class="hint">当前经营状况良好，没有需要处理的事项。</div>';
    } else {
      body = plan.map(function (it) {
        var tone = it.tone ? ' ' + it.tone : '';
        var btn = it.nav
          ? '<button class="btn small" data-action="go" data-view="' + esc(it.nav) + '">' + esc(it.label) + '</button>'
          : '<button class="btn small primary" data-action="assist-run" data-id="' + esc(it.id) + '">' + esc(it.label) + '</button>';
        return '<div class="advice' + tone + '"><div class="advice-row"><div class="advice-main">' +
          '<h5>' + esc(it.title) + '</h5><p>' + esc(it.detail) + '</p></div>' +
          '<div class="advice-act">' + btn + '</div></div></div>';
      }).join('');
    }
    var execN = 0;
    plan.forEach(function (it) { if (!it.nav) execN++; });
    var batch = '<div class="divider"></div>' +
      '<div class="row wrap" style="gap:8px;margin-top:10px">' +
        (execN ? '<button class="btn small good" data-action="assist-all">一键执行建议（' + execN + '）</button>' : '') +
        '<button class="btn small" data-action="batch-price" data-pct="-0.05">全系降价 5%</button>' +
        '<button class="btn small" data-action="batch-price" data-pct="0.05">全系提价 5%</button>' +
        '<button class="btn small" data-action="batch-stockdays">优化库存天数</button>' +
        '<button class="btn small" data-action="batch-prune">清理低效机型</button>' +
      '</div>';
    return '<div class="panel" id="assistantPanel"><div class="panel-title">' +
      '<span class="t">智能经营助手</span><span class="hint">一键执行建议 · 减负操作</span></div>' +
      body + batch + '</div>';
  }

  /* V3.17.12：生态服务收入 */
  function ecoPanel() {
    if (!st || !simHas('ecoUpgradeInfo')) return '';
    var info = { ok: false, msg: '生态服务数据尚未就绪', next: null, lv: 0 };
    try { info = S.ecoUpgradeInfo(st) || info; } catch (e) {}
    var eco = st.eco || {};
    var lv = eco.level || 0;
    var lvName = (D.ECO && D.ECO.levels && D.ECO.levels[lv] && D.ECO.levels[lv].name) || '';
    var arpu = 0;
    if (simHas('ecoArpu')) { try { arpu = S.ecoArpu(st) || 0; } catch (e) {} }
    var lines = [];
    if (simHas('ecoLines')) { try { lines = S.ecoLines(st) || []; } catch (e) {} }
    var tags = lines.length ? '<div class="eco-tags">' + lines.map(function (l) {
      return '<span class="tag">' + esc(l.name) + ' ' + (Math.round((l.share || 0) * 100)) + '% · ' + m(l.revenue || 0) + '</span>';
    }).join('') + '</div>' : '';
    var upgrade;
    if (info.next) {
      var nx = info.next;
      upgrade = '<div class="row wrap" style="gap:8px;margin-top:10px;align-items:center">' +
        '<button class="btn small primary" data-action="eco-upgrade"' + (info.ok ? '' : ' disabled') + '>' +
          '升级到 Lv.' + nx.lv + '「' + esc(nx.name) + '」（' + m(nx.cost) + '）</button>' +
        (info.ok ? '' : '<span class="hint">' + esc(info.msg || '') + '</span>') +
      '</div>';
    } else {
      upgrade = '<div class="hint" style="margin-top:8px">' + esc(info.msg || '生态服务已满级') + '</div>';
    }
    return '<div class="panel" id="ecoPanel"><div class="panel-title">' +
      '<span class="t">生态服务</span><span class="hint">Lv.' + lv + ' ' + esc(lvName) + '</span></div>' +
      '<div class="stat-list">' +
        statLine('活跃设备', un(eco.devices || 0) + ' 台', '') +
        statLine('日均 ARPU', '¥' + arpu.toFixed(2) + ' / 台', '') +
        statLine('服务日收入', m(eco.dayRevenue || 0), '') +
        statLine('累计服务收入', m(eco.totalRevenue || 0), 'good') +
      '</div>' + tags + upgrade + '</div>';
  }

  function productCard(p) {
    var eraMax = S.eraMaxRaw(st.year);
    var specN = p.rawScore / eraMax;
    var margin = netUnitPrice(p) - p.unitCost;
    var ratingCls = p.rating >= 80 ? 'good' : p.rating >= 68 ? '' : 'bad';
    var stockDays = p.lastSales > 0 ? Math.round(p.stock / Math.max(1, p.lastSales)) : 0;
    // V3.11.7：按需求 EMA 算可售天数，库存告急给「仅够 X 天」提示
    var coverDays = (p.lastWant || p.lastSales) > 0 ? Math.round(p.stock / Math.max(1, p.lastWant || p.lastSales)) : 0;
    return '<div class="product">' +
      '<div class="product-top">' +
        '<div><div class="product-name">' + esc(p.name) + '</div>' +
        '<div class="hint">' + esc(p.specName) + '</div></div>' +
        '<div class="right"><div class="product-price">¥' + comma(p.price) + '</div>' +
        '<div class="hint">毛利 ¥' + comma(margin) + '</div></div>' +
      '</div>' +
      '<div class="bars">' +
        bar('性能', specN, Math.round(specN * 100)) +
        bar('设计', p.designN, Math.round(p.designN * 100)) +
        bar('口碑', p.rating / 100, Math.round(p.rating)) +
      '</div>' +
      '<div class="row wrap" style="gap:6px">' +
        (p.signature ? p.signature.map(function (t) { return '<span class="tag good">' + esc(t) + '</span>'; }).join('') : '') +
        '<span class="tag ' + (ratingCls === 'good' ? 'good' : ratingCls === 'bad' ? 'bad' : '') + '">口碑 ' + Math.round(p.rating) + '</span>' +
        '<span class="tag">日销 ' + comma(p.lastSales || 0) + '</span>' +
        '<span class="tag">库存 ' + comma(p.stock) + '</span>' +
        (stockDays > 40 ? '<span class="tag warn">库存偏高</span>' : '') +
        (p.stockoutDays <= 2 && coverDays >= 1 && coverDays <= 5 ? '<span class="tag warn">仅够 ' + coverDays + ' 天</span>' : '') +
        (p.stockoutDays > 2 ? '<span class="tag bad">缺货</span>' : '') +
      '</div>' +
      (function () {
        var chk = S.lifeCheck ? S.lifeCheck(st, p) : null;
        if (!chk) return '';
        return '<div class="life-tip ' + (chk.level || 'warn') + '"><span>' + esc(chk.text) + '</span>' +
          '<button class="btn small' + (chk.level === 'bad' ? ' danger' : ' good') + '" data-action="' + chk.act + '" data-id="' + p.id + '">' +
          (chk.act === 'promo' ? '去促销' : chk.act === 'refit' ? '去改款' : '去停产') + '</button></div>';
      })() +
      '<div class="row" style="gap:6px;margin-top:2px">' +
        '<button class="btn small" data-action="price" data-id="' + p.id + '">调价</button>' +
        '<button class="btn small danger" data-action="kill" data-id="' + p.id + '">停产</button>' +
      '</div>' +
    '</div>';
  }

  function bar(lab, v, num) {
    v = Math.max(0, Math.min(1, v || 0));
    return '<div class="bar-row"><span>' + lab + '</span><span class="bar"><i style="width:' + (v * 100) + '%"></i></span><span class="n">' + num + '</span></div>';
  }

  function newsList(n) {
    return st.news.slice(0, n).map(function (x) {
      return '<div class="news-item ' + (x.type || '') + '"><span class="news-day">' + S.dateString(x.day).replace(/ 年 | 月 /g, '.').replace(' 日', '') + '</span>' + esc(x.text) + '</div>';
    }).join('') || '<div class="hint">暂无</div>';
  }

  /* ---------------- 立项 ---------------- */
  function defaultSpec() {
    var y = st.year;
    var last = st.products[st.products.length - 1];
    if (last && last.spec) {
      var ok = true;
      Object.keys(last.spec).forEach(function (k) {
        if (k === 'features') return;
        var list = SPEC_LISTS[k];
        if (!list) return;
        var c = S.get(list, last.spec[k]);
        if (!c || c.year > y) ok = false;
      });
      if (ok) return JSON.parse(JSON.stringify(last.spec));
    }
    var soc = pickMid(S.available(D.SOCS, y));
    var ram = pickMid(S.available(D.RAMS, y));
    var sto = pickMid(S.available(D.STORAGES, y));
    var scr = pickMid(S.available(D.SCREENS, y));
    var cam = pickMid(S.available(D.CAMERAS, y));
    var bat = pickMid(S.available(D.BATTERIES, y));
    var mat = pickMid(S.available(D.MATERIALS, y));
    var shp = S.available(D.SHAPES, y)[0];
    var cut2 = S.available(D.CUTOUTS, y).slice(-1)[0];
    return {
      ram: ram.id, sto: sto.id,
      soc: soc.id,
      scr: scr.id, cam: cam.id, cutout: cut2 ? cut2.id : 'none',
      bat: bat.id, mat: mat.id, shp: shp.id,
      lenses: [], lightness: 'std', features: [], sellpoints: []
    };
  }

  var SPEC_LISTS = { soc: D.SOCS, ram: D.RAMS, sto: D.STORAGES, scr: D.SCREENS, cam: D.CAMERAS, bat: D.BATTERIES, mat: D.MATERIALS, shp: D.SHAPES, cutout: D.CUTOUTS };

  function pickMid(list) { return list[Math.floor((list.length - 1) * 0.5)] || list[0]; }

  /* 自动命名：代数 = 当前年份 − 起始年份 + 1，用数字表示（如「知未 3」，同年多款同名，V3.6.0） */
  function autoModelName() {
    var gen = st.year - S.startYear(st) + 1;
    if (!(gen >= 1)) gen = 1;
    return st.brandName + ' ' + Math.floor(gen);
  }

  function makeDraft() {
    var spec = defaultSpec();
    if (!spec.color && st.color) spec.color = st.color;
    if (!spec.sellpoints) spec.sellpoints = [];
    var stat = S.phoneStats(spec, st.year, S.modifiers(st, 'main'));
    var rec = stat ? Math.round((stat.bom * 1.55 + 260) / 100) * 100 - 1 : 1999;
    var list = S.buildSkus(st, spec, rec, true);
    var firstSeries = null;
    if (simHas('seriesList')) {
      try {
        var sl0 = S.seriesList(st, 'main');
        if (sl0 && sl0.length) firstSeries = sl0[0].id;
      } catch (e) {}
    }
    ui.draft = {
      spec: spec, name: autoModelName(),
      price: Math.min.apply(null, list.map(function (s) { return s.price; })),
      extras: { warranty: 1, care: false, accessories: [], osYears: 0 },
      seriesId: firstSeries,
      buzz: 0.5, brandId: 'main', skus: list
    };
    clearUndo();
    ui.compareId = '';
    ui.delta = null;
  }

  /* ---------------- 撤销 / 变更差值（V3.3.0） ---------------- */
  var inputSnap = null;

  function cloneDraft() { return JSON.parse(JSON.stringify(ui.draft)); }

  // 把「改动前」的草稿压进撤销栈，最多保留 30 步
  function pushUndo(snap) {
    if (!snap && inputSnap) { snap = inputSnap; inputSnap = null; }
    if (!snap) { if (!ui.draft) return; snap = cloneDraft(); }
    if (!ui.undo) ui.undo = [];
    ui.undo.push(snap);
    if (ui.undo.length > 30) ui.undo.shift();
  }

  // 输入框：第一次 input 时抓快照，change（失焦/回车）时才压栈，避免每敲一个字符压一栈
  function beginInputSnap() { if (ui.draft && !inputSnap) inputSnap = cloneDraft(); }
  function endInputSnap() {
    if (!inputSnap) return false;
    var s = inputSnap;
    inputSnap = null;
    pushUndo(s);
    return true;
  }
  function clearUndo() { ui.undo = []; inputSnap = null; }

  function draftStat(d) {
    d = d || ui.draft;
    if (!d || !st) return null;
    try { return S.phoneStats(d.spec, st.year, S.modifiers(st, d.brandId || 'main'), st); }
    catch (e) { return null; }
  }

  function signedTxt(d, dec, pre, suf) {
    var v = Math.abs(d);
    return (d > 0 ? '+' : '−') + (pre || '') + (dec ? v.toFixed(dec) : String(Math.round(v))) + (suf || '');
  }

  // a=改动前 b=改动后，只挑有变化的项
  function statDiffParts(a, b) {
    if (!a || !b) return [];
    var parts = [];
    function add(lab, av, bv, dec, pre, suf, higherBetter) {
      var d = bv - av;
      d = dec ? Math.round(d * 10) / 10 : Math.round(d);
      if (!d) return;
      var better = higherBetter ? d > 0 : d < 0;
      parts.push({ lab: lab, txt: signedTxt(d, dec, pre, suf), cls: better ? 'good' : 'bad' });
    }
    add('性能', Math.round(a.specN * 100), Math.round(b.specN * 100), 0, '', '', true);
    add('设计', Math.round(a.designN * 100), Math.round(b.designN * 100), 0, '', '', true);
    add('特性', Math.round(a.featN * 100), Math.round(b.featN * 100), 0, '', '', true);
    add('成本', a.bom, b.bom, 0, '¥', '', false);
    add('厚度', a.thickness, b.thickness, 1, '', 'mm', false);
    add('重量', a.weight, b.weight, 0, '', 'g', false);
    return parts;
  }

  function applyDelta(label, before) {
    if (!ui.draft) return;
    var parts = statDiffParts(before, draftStat(ui.draft));
    ui.delta = { label: label, parts: parts };
    if (parts.length) {
      toast(label + '：' + parts.map(function (p) { return p.lab + ' ' + p.txt; }).join(' · '));
    } else {
      toast('配置已更新（数值无变化）');
    }
  }

  function deltaBarHTML() {
    var d = ui.delta;
    var body = !d ? '<span class="d-delta-part">尚无改动</span>'
      : (d.parts.length
        ? d.parts.map(function (p) { return '<span class="d-delta-part ' + p.cls + '">' + esc(p.lab + ' ' + p.txt) + '</span>'; })
          .join('<span class="d-delta-sep">·</span>')
        : '<span class="d-delta-part">配置已更新（数值无变化）</span>');
    var lab = d ? '<span class="d-delta-label">' + esc(d.label) + '</span>' : '';
    return '<span class="d-delta-title">最近改动</span>' + lab + body;
  }

  function pickLabel(g) {
    var grp = GROUPS.filter(function (x) { return x.k === g; })[0];
    if (grp) return grp.name + '变更';
    if (g === 'form') return '产品品类变更';
    if (g === 'lightness') return '结构变更';
    return '配置变更';
  }

  // 改起售价 → 以最低价版本为锚点，其余版本按同差价平移
  function syncPriceToSkus(np) {
    var d = ui.draft;
    if (!d || !d.skus || !d.skus.length) return;
    var cur = Math.min.apply(null, d.skus.map(function (s) { return s.price; }));
    var delta = np - cur;
    if (!delta) return;
    d.skus.forEach(function (s) { s.price = Math.max(199, Math.round(s.price + delta)); });
    var minS = d.skus.reduce(function (a, b) { return a.price <= b.price ? a : b; });
    var fix = np - minS.price;
    if (fix) minS.price += fix;
    var inputs = document.querySelectorAll('.sku-price');
    for (var i = 0; i < inputs.length; i++) {
      if (d.skus[i]) inputs[i].value = d.skus[i].price;
    }
  }

  // 改版本价格 / 增删版本之后，把起售价同步回最低那一版
  function syncPriceFromSkus() {
    var d = ui.draft;
    if (!d || !d.skus || !d.skus.length) return;
    d.price = Math.min.apply(null, d.skus.map(function (s) { return s.price; }));
    var el = $('dPrice');
    if (el) el.value = d.price;
  }

  function startDraft() {
    makeDraft();
    ui.view = 'designer';
    renderAll();
  }

  function fmtMeta(group, c) {
    if (group === 'soc') return '性能 ' + c.perf + ' · 成本 ¥' + c.cost;
    if (group === 'ram') return c.gb + 'GB · ¥' + c.cost;
    if (group === 'sto') return c.name + ' · ¥' + c.cost;
    if (group === 'combo') return '内存 ' + c.ramGb + 'GB · 存储 ' + c.stoGb + 'GB · ¥' + c.cost;
    if (group === 'scr') return c.res + ' · ' + (c.hz || 60) + 'Hz · ' + (c.nits || 400) + 'nit · ¥' + c.cost;
    if (group === 'cam') return '影像 ' + c.score + (c.ois === false ? '' : ' · OIS') + (c.sensor > 1 ? ' · 大底' : '') + ' · ¥' + c.cost;
    if (group === 'bat') return c.mah + 'mAh · ' + (c.watt || 10) + 'W · ¥' + c.cost;
    if (group === 'mat') return '设计 +' + c.design + ' · ¥' + c.cost;
    if (group === 'cutout') return '设计 +' + c.design + (c.cost ? ' · ¥' + c.cost : ' · 免费');
    if (group === 'shp') return '设计 +' + c.design;
    return '';
  }

  var GROUPS = [
    { k: 'soc', name: '处理器', list: 'SOCS' },
    { k: 'ram', name: '运行内存', list: 'RAMS' },
    { k: 'sto', name: '存储', list: 'STORAGES' },
    { k: 'scr', name: '屏幕', list: 'SCREENS' },
    { k: 'cutout', name: '屏幕形态', list: 'CUTOUTS' },
    { k: 'cam', name: '相机', list: 'CAMERAS' },
    { k: 'bat', name: '电池', list: 'BATTERIES' },
    { k: 'mat', name: '材质', list: 'MATERIALS' },
    { k: 'shp', name: '外观', list: 'SHAPES' }
  ];

  function screenPool(formId) {
    var list = S.partsOf(st, 'screen', D.SCREENS, st.year);
    if (formId === 'tablet') return list.filter(function (c) { return c.inch >= 7.5; });
    if (formId === 'fold') return list.filter(function (c) { return c.inch >= 7.0; });
    return list.filter(function (c) { return c.inch < 7.5; });
  }

  /* 卖点定位（V3.5.0）：最多 3 个，超选自动踢掉最早选的 */
  function sellpointSectionHTML(stat) {
    var d = ui.draft;
    var sel = (d.spec && d.spec.sellpoints) || [];
    var parts = S.sellParts(st, d.spec, stat) || [];
    function pctOf(id) {
      for (var i = 0; i < parts.length; i++) if (parts[i].id === id) return '+' + parts[i].pct + '%';
      return '';
    }
    var opts = D.SELLPOINTS.map(function (sp) {
      var on = sel.indexOf(sp.id) >= 0;
      var meta = on ? '需求 ' + pctOf(sp.id) : sp.desc;
      return '<button class="opt sell-opt' + (on ? ' selected' : '') + '" data-action="sellpoint" data-id="' + sp.id + '">' +
        '<span class="o-name">' + esc(sp.name) + '</span>' +
        '<span class="o-meta">' + esc(meta) + '</span></button>';
    }).join('');
    return '<div class="spec-group sell-group"><h4>卖点定位 <span class="hint">最多 3 个，超选会踢掉最早选的</span></h4>' +
      '<div class="opt-list sell-list">' + opts + '</div>' +
      '<span class="hint">按对应维度给需求加成：单项 +3%~6%，合计上限 +15%</span></div>';
  }

  /* 机身配色（V3.5.0）：预设色板 + 自定义取色，写入 spec.color */
  function colorSectionHTML(spec) {
    var cur = spec.color || colorFor(spec);
    var sw = D.PHONE_COLORS.map(function (c) {
      return '<button class="swatch' + (String(c).toLowerCase() === String(cur).toLowerCase() ? ' on' : '') +
        '" data-action="pick-color" data-id="' + c + '" style="background:' + c + '" title="' + c + '"></button>';
    }).join('');
    return '<div class="spec-group color-group"><h4>机身配色 <span class="hint">写进机型存档，改款继承</span></h4>' +
      '<div class="swatches color-swatches">' + sw + '</div>' +
      '<div class="color-custom"><input type="color" id="dColor" value="' + esc(cur) + '">' +
      '<span class="hint">自定义色值，选完即生效</span></div></div>';
  }

  function viewDesigner() {
    if (!ui.draft) makeDraft();
    var d = ui.draft;
    if (!d.skus || !d.skus.length) d.skus = S.buildSkus(st, d.spec, d.price || 1999, true);
    if (!d.extras) d.extras = { warranty: 1, care: false, accessories: [] };
    if (!d.extras.accessories) d.extras.accessories = [];
    if (d.extras.osYears === undefined) d.extras.osYears = 0;   // V3.27.16 系统更新承诺
    if (d.spec && !d.spec.lenses) d.spec.lenses = [];
    if (d.spec && !d.spec.lightness) d.spec.lightness = 'std';
    if (d.spec && !d.spec.cutout) d.spec.cutout = 'none';
    if (d.spec && !d.spec.features) d.spec.features = [];
    if (d.spec && !d.spec.sellpoints) d.spec.sellpoints = [];
    var spec = d.spec;
    if (!spec.form) spec.form = 'bar';
    if (!spec.tune) spec.tune = 'std';
    if (!d.brandId) d.brandId = 'main';

    // V3.27.16 系列：确保属于当前归属品牌；无效则回退该品牌第一个系列
    if (simHas('seriesEnsure')) { try { S.seriesEnsure(st); } catch (eSe) {} }
    var dSeriesList = simCall('seriesList', [st, d.brandId], []);
    if (!Array.isArray(dSeriesList)) dSeriesList = [];
    if (d.seriesId) {
      var seriesValid = false;
      if (simHas('seriesFind')) {
        try {
          var sf0 = S.seriesFind(st, d.seriesId);
          seriesValid = !!(sf0 && sf0.ok && (sf0.brandId == null || sf0.brandId === d.brandId));
        } catch (eSf) { seriesValid = false; }
      } else {
        seriesValid = dSeriesList.some(function (s) { return s.id === d.seriesId; });
      }
      if (!seriesValid) d.seriesId = dSeriesList.length ? dSeriesList[0].id : null;
    } else if (dSeriesList.length) {
      d.seriesId = dSeriesList[0].id;
    }
    var pool = screenPool(spec.form);
    if (pool.length && !pool.some(function (c) { return c.id === spec.scr; })) spec.scr = pool[0].id;

    var stat = S.phoneStats(spec, st.year, S.modifiers(st, d.brandId), st);
    if (!stat) return '<div class="panel">参数不完整</div>';

    var formOpts = S.available(D.FORMS, st.year).map(function (f) {
      return '<button class="opt' + (spec.form === f.id ? ' selected' : '') + '" data-action="pick" data-group="form" data-id="' + f.id + '">' +
        '<span class="o-name">' + esc(f.name) + '</span>' +
        '<span class="o-meta">成本 ×' + f.bom.toFixed(2) + ' · 需求 ' + Math.round(f.demand * 100) + '%</span></button>';
    }).join('');

    var brandList = [{ id: 'main', name: st.brandName + '（主品牌）' }].concat((st.subBrands || []).map(function (sb) {
      return { id: sb.id, name: sb.name };
    }));
    var brandOpts = brandList.map(function (b) {
      return '<button class="opt' + (d.brandId === b.id ? ' selected' : '') + '" data-action="pick-brand" data-id="' + b.id + '">' +
        '<span class="o-name">' + esc(b.name) + '</span>' +
        '<span class="o-meta">品牌值 ' + S.brandValue(st, b.id).toFixed(0) + '</span></button>';
    }).join('');

    var seriesPickHtml = dSeriesList.map(function (s) {
      var on = d.seriesId === s.id;
      return '<button type="button" class="btn small series-pick' + (on ? ' primary on' : '') +
        '" data-action="pick-series" data-id="' + esc(s.id) + '">' +
        esc(s.name) + ' · Lv.' + Number(s.tier || 3) + '</button>';
    }).join('');

    function optListHtml(groupKey, list, metaFn) {
      return list.map(function (c) {
        var sel = groupKey === 'lens' ? (spec.lenses || []).indexOf(c.id) >= 0
          : groupKey === 'feat' ? spec.features.indexOf(c.id) >= 0
            : spec[groupKey] === c.id;
        var act = groupKey === 'lens' ? 'lens' : groupKey === 'feat' ? 'feat' : 'pick';
        return '<button class="opt' + (sel ? ' selected' : '') + '" data-action="' + act + '" data-group="' + groupKey + '" data-id="' + c.id + '">' +
          '<span class="o-name">' + (c.custom ? '★ ' : '') + esc(c.name) + '</span>' +
          '<span class="o-meta">' + esc(metaFn(c)) + '</span></button>';
      }).join('');
    }

    function groupList(g) {
      if (g.k === 'scr') return pool;
      if (g.k === 'cam') return S.partsOf(st, 'camera', D.CAMERAS, st.year);
      if (g.k === 'bat') return S.partsOf(st, 'battery', D.BATTERIES, st.year);
      if (g.k === 'soc') return S.partsOf(st, 'soc', D.SOCS, st.year);
      if (g.k === 'ram') return S.partsOf(st, 'ram', D.RAMS, st.year);
      if (g.k === 'sto') return S.partsOf(st, 'sto', D.STORAGES, st.year);
      return S.available(D[g.list], st.year);
    }

    /* 三级菜单：分组内按档位筛选（全部 / 旗舰 / 主流 / 入门） */
    var TIER_KEYS = { soc: 'perf', ram: 'score', sto: 'score', scr: 'score', cam: 'score', bat: 'mah', mat: 'cost' };
    function applyTier(k, list) {
      var key = TIER_KEYS[k];
      var t = (ui.partTier || {})[k];
      if (!key || !t || t === 'all' || list.length < 6) return list;
      var selId = ui.draft && ui.draft.spec ? ui.draft.spec[k] : null;
      var sorted = list.slice().sort(function (a, b) { return (b[key] || 0) - (a[key] || 0); });
      var n = sorted.length, topN = Math.ceil(n / 3), midN = Math.ceil(n * 2 / 3);
      var keep = {};
      sorted.forEach(function (c, i) { keep[c.id] = i < topN ? 'top' : (i < midN ? 'mid' : 'low'); });
      return list.filter(function (c) { return keep[c.id] === t || c.id === selId; });
    }
    function tierChips(k, list) {
      if (!TIER_KEYS[k] || list.length < 6) return '';
      var cur = (ui.partTier || {})[k] || 'all';
      var labs = { all: '全部', top: '旗舰', mid: '主流', low: '入门' };
      return '<span class="tier-chips">' + ['all', 'top', 'mid', 'low'].map(function (t) {
        return '<button class="btn small' + (t === cur ? ' primary' : ' ghost') + '" data-action="part-tier" data-group="' + k +
          '" data-tier="' + t + '">' + labs[t] + '</button>';
      }).join('') + '</span>';
    }

    var sec = {};
    GROUPS.forEach(function (g) {
      var full = groupList(g);
      var list = applyTier(g.k, full);
      sec[g.k] = '<div class="spec-group"><h4>' + g.name + '<span class="hint">' + list.length + '/' + full.length + ' 项可选</span></h4>' +
        tierChips(g.k, full) +
        '<div class="opt-list">' + optListHtml(g.k, list, function (c) { return fmtMeta(g.k, c); }) + '</div></div>';
    });

    var lensList = S.available(D.LENSES, st.year);
    sec.lens = lensList.length ? '<div class="spec-group"><h4>副摄 <span class="hint">可多选，更厚更重</span></h4>' +
      '<div class="opt-list">' + optListHtml('lens', lensList, function (l) {
        return '影像 +' + Math.round(l.score * 100) + '% · 厚 +' + l.thick + 'mm · +' + l.weight + 'g';
      }) + '</div></div>' : '';

    sec.light = '<div class="spec-group"><h4>结构 <span class="hint">想轻薄就得加钱</span></h4>' +
      '<div class="opt-list">' + D.LIGHTNESS.map(function (l) {
        var sel = (spec.lightness || 'std') === l.id;
        return '<button class="opt' + (sel ? ' selected' : '') + '" data-action="pick" data-group="lightness" data-id="' + l.id + '">' +
          '<span class="o-name">' + esc(l.name) + '</span>' +
          '<span class="o-meta">成本 ×' + l.costK.toFixed(2) + ' · ' + (l.weight ? l.weight + 'g / ' + l.thick + 'mm' : '标准') + '</span></button>';
      }).join('') + '</div></div>';

    // 整机调校（V3.9.0 自定义）：性能 ↔ 省电的性格取向
    var TUNES = [
      { id: 'perf', name: '性能调校', meta: '性能 +6% · 成本 +2% · 高负载发热' },
      { id: 'std', name: '均衡（默认）', meta: '原厂平衡，不出错' },
      { id: 'eco', name: '省电调校', meta: '性能 −6% · 发热更少、口碑更稳' }
    ];
    sec.tune = '<div class="spec-group"><h4>整机调校 <span class="hint">给这台机器自己的性格</span></h4>' +
      '<div class="opt-list">' + TUNES.map(function (t) {
        var sel = (spec.tune || 'std') === t.id;
        return '<button class="opt' + (sel ? ' selected' : '') + '" data-action="pick" data-group="tune" data-id="' + t.id + '">' +
          '<span class="o-name">' + esc(t.name) + '</span>' +
          '<span class="o-meta">' + esc(t.meta) + '</span></button>';
      }).join('') + '</div></div>';

    sec.feat = '<div class="spec-group"><h4>特性<span class="hint">' + spec.features.length + ' 项已选</span></h4>' +
      '<div class="opt-list">' + optListHtml('feat', S.partsOf(st, 'feature', D.FEATURES, st.year), function (f) {
        return '¥' + f.cost + ' · 加分 ' + f.wow;
      }) + '</div></div>';

    var TABS = [
      { id: 'core', name: '核心', secs: ['soc', 'ram', 'sto'] },
      { id: 'display', name: '显示', secs: ['scr', 'cutout', 'shp', 'mat'] },
      { id: 'camera', name: '影像', secs: ['cam', 'lens'] },
      { id: 'body', name: '整机', secs: ['bat', 'light', 'tune'] },
      { id: 'feat', name: '特性', secs: ['feat'] }
    ];
    if (!ui.designTab) ui.designTab = 'core';
    if (!ui.designSub) ui.designSub = {};
    var activeTab = TABS.filter(function (t) { return t.id === ui.designTab; })[0] || TABS[0];
    var tabBar = TABS.map(function (t) {
      return '<button class="btn small ' + (ui.designTab === t.id ? 'primary' : '') + '" data-action="design-tab" data-id="' + t.id + '">' + t.name + '</button>';
    }).join('');
    // 二级菜单：页签内的分段（处理器 / 内存 / 存储 …）
    var SEC_NAMES = {
      soc: '处理器', ram: '运行内存', sto: '存储', scr: '屏幕', cutout: '屏幕形态',
      shp: '外观', mat: '材质', cam: '相机', lens: '副摄', bat: '电池', light: '结构',
      tune: '调校', feat: '特性'
    };
    var subKey = activeTab.secs.indexOf(ui.designSub[activeTab.id]) >= 0 ? ui.designSub[activeTab.id] : activeTab.secs[0];
    ui.designSub[activeTab.id] = subKey;
    var subBar = activeTab.secs.length > 1
      ? '<div class="row wrap" style="gap:6px;margin-bottom:10px">' + activeTab.secs.map(function (k) {
        return '<button class="btn small' + (k === subKey ? ' primary' : '') + '" data-action="design-sub" data-id="' + k + '">' +
          (SEC_NAMES[k] || k) + '</button>';
      }).join('') + '</div>'
      : '';
    var bodySecs = sec[subKey] || '';

    var color = spec.color || colorFor(spec);   // 自定义配色优先（V3.5.0），老存档没选色时按年份兜底

    return '<div class="designer">' +
      '<div>' +
        (d.editId ? '<div class="panel" style="border-color:#5a4520;background:#1d1710;margin-bottom:12px">' +
          '<div class="hint" style="color:var(--warn)">正在改款：「' + esc((st.products.filter(function (x) { return x.id === d.editId; })[0] || {}).name || '') +
          '」。确认后会按新配置重新起算成本，改款费用约为新机研发的 45%。</div>' +
          '<div class="row" style="margin-top:8px"><button class="btn small ghost" data-action="cancel-refit">取消改款</button>' +
          '<span class="hint">取消后回到机型管理，原机型不受影响</span></div></div>' : '') +
        '<div class="row wrap" style="gap:8px;margin-bottom:12px">' +
          '<button class="btn small" data-action="undo"' + (ui.undo && ui.undo.length ? '' : ' disabled') + '>↩ 撤销</button>' +
          '<button class="btn small" data-action="auto-spec">自动配置一套</button>' +
          '<button class="btn small good" data-action="ai-optimize">AI 优化配置</button>' +
          '<button class="btn small" data-action="clone-last">沿用上一代</button>' +
          (function () {
            var opts = st.products.filter(function (p) { return !p.discontinued; }).map(function (p) {
              return '<option value="' + p.id + '">' + esc(p.name) + '</option>';
            }).join('');
            return opts ? '<select id="dImport" class="pace-select"><option value="">导入已发布机型…</option>' + opts + '</select>' : '';
          })() +
          (st.year >= 2014
            ? '<button class="btn small good" data-action="gen-part" data-kind="screen">AI 研发屏幕</button>' +
              '<button class="btn small good" data-action="gen-part" data-kind="camera">AI 研发影像</button>' +
              '<button class="btn small good" data-action="gen-part" data-kind="battery">AI 研发电池</button>'
            : '') +
        '</div>' +
        (st.year >= 2014 ? '<div class="hint" style="margin:-6px 0 10px">AI 研发每次 3500 万，产出的配件会永久进入可用列表（带 ★）。</div>' : '') +
        '<div class="panel">' +
          '<div class="row wrap" style="gap:6px;margin-bottom:12px">' + tabBar + '</div>' +
          subBar +
          (ui.designTab === 'core'
            ? '<div class="spec-group"><h4>产品品类<span class="hint">决定成本结构与市场容量</span></h4>' +
              '<div class="opt-list">' + formOpts + '</div></div>' +
              (brandList.length > 1
                ? '<div class="spec-group"><h4>归属品牌<span class="hint">子品牌有独立的品牌值与受众</span></h4><div class="opt-list">' + brandOpts + '</div></div>'
                : '')
            : '') +
          bodySecs +
          sellpointSectionHTML(stat) +
          colorSectionHTML(spec) +
          researchLinkHTML(stat) +
        '</div>' +
      '</div>' +
      '<div class="designer-side">' +
        '<div class="panel">' +
          '<div class="phone-stage">' + phoneSVG(spec, color, 112) + '</div>' +
          '<div id="dDelta" class="d-delta">' + deltaBarHTML() + '</div>' +
          '<div id="dStats" style="margin-top:14px">' + designerStats(stat) + '</div>' +
          '<div class="divider" style="margin:12px 0"></div>' +
          '<div id="dEstimate">' + designerEstimate(stat) + '</div>' +
          '<div class="divider" style="margin:12px 0"></div>' +
          '<div id="dSim">' + designerSim(stat) + '</div>' +
        '</div>' +
        '<div class="panel">' +
          '<div class="panel-title"><span class="t">价格模拟器</span><span class="hint">日销（蓝）· 日毛利（绿）</span></div>' +
          '<div class="chart-box"><canvas id="priceChart"></canvas></div>' +
          '<div class="hint">点击曲线任意位置即可把起售价定在那里，白色虚线是当前价。改配置或改价会自动重算。</div>' +
        '</div>' +
        comparePanelHTML() +
        '<div class="panel">' +
          '<div class="field" id="dSeries" style="margin-top:2px">' +
            '<span class="field-label">产品系列 <em>决定命名前缀与系列资产加成</em></span>' +
            '<div class="row wrap" style="gap:6px">' +
              (seriesPickHtml || '<span class="hint">暂无可用系列，可在「品牌 → 产品系列管理」中添加</span>') +
            '</div>' +
            '<span class="hint">等级与价位段在「品牌 → 产品系列管理」调整；除数字系列/标准系列外自动给机型名加系列前缀；系列资产来自历代销量。</span>' +
          '</div>' +
          '<label class="field" style="margin-top:10px"><span class="field-label">机型名称</span>' +
            '<input id="dName" type="text" maxlength="18" value="' + esc(d.name) + '"></label>' +
          '<label class="field" style="margin-top:10px"><span class="field-label">起售价（元）<em>即版本里最低的那一档</em></span>' +            '<input id="dPrice" type="number" min="199" step="100" value="' + d.price + '"></label>' +
          '<div class="row" style="margin-top:-4px;gap:8px"><button class="btn small good" data-action="ai-price">AI 定价建议</button>' +
          '<span class="hint">按成本、品牌和当年行情估</span></div>' +
          '<div class="spec-group" style="margin-top:12px"><h4>版本 <span class="hint">最多 5 个，各自定价</span></h4>' +
            '<div id="skuEditor">' + skuEditorHTML() + '</div>' +
            '<div class="row wrap" style="gap:6px;margin-top:8px">' +
              '<button class="btn small" data-action="add-sku">+ 添加版本</button>' +
              '<button class="btn small" data-action="auto-skus">自动生成三档</button>' +
            '</div>' +
          '</div>' +
          '<label class="field" style="margin-top:10px"><span class="field-label">发布会投入 <em>影响首发热度</em></span>' +
            '<input id="dBuzz" type="range" min="0" max="1" step="0.05" value="' + d.buzz + '">' +
            '<span class="hint" id="dBuzzTxt">' + buzzWord(d.buzz) + '</span></label>' +
          '<div class="field" style="margin-top:6px"><span class="field-label">包装与售后 <em>加成本换口碑</em></span>' +
            '<div class="row wrap" style="gap:6px">' +
              [1, 2, 3].map(function (y) {
                var on = (d.extras.warranty || 1) === y;
                return '<button class="btn small ' + (on ? 'primary' : '') + '" data-action="extras-warranty" data-n="' + y + '">保修 ' + y + ' 年</button>';
              }).join('') +
              '<button class="btn small ' + (d.extras.care ? 'primary' : '') + '" data-action="extras-care">碎屏险</button>' +
            '</div>' +
            '<span class="hint" style="margin-top:4px">每加一年保修 +¥45 成本 · 碎屏险 +¥60</span>' +
            '<div class="row wrap" style="gap:6px;margin-top:6px">' +
              D.ACCESSORIES.map(function (ac) {
                var accOn = (d.extras.accessories || []).indexOf(ac.id) >= 0;
                return '<button class="btn small acc-item' + (accOn ? ' primary' : '') + '" data-action="extra-acc" data-id="' +
                  ac.id + '" title="' + esc(ac.desc) + '">' + (accOn ? '✓ ' : '') + esc(ac.name) + '</button>';
              }).join('') +
            '</div>' +
            '<span class="hint acc-hint" style="margin-top:4px">配件包（单台收入按销量每天结算）：' +
              D.ACCESSORIES.map(function (ac) {
                return esc(ac.name) + ' 成本 +¥' + ac.cost + ' · 单台 +¥' + ac.income + ' · 口碑 +' + ac.rating;
              }).join('；') + '</span>' +
            (function () {
              var os = osDefOf(d.extras.osYears);
              return '<div class="field" id="dOsPromise" style="margin-top:10px">' +
                '<span class="field-label">系统更新承诺 <em>每年维护费换口碑与留存，超期停更伤老用户</em></span>' +
                '<div class="row wrap" style="gap:6px">' +
                  [0, 2, 3, 5].map(function (y) {
                    var on = Number(d.extras.osYears || 0) === y;
                    var nm = y === 0 ? '不承诺' : y + ' 年更新';
                    return '<button type="button" class="btn small' + (on ? ' primary' : '') +
                      '" data-action="extras-os" data-n="' + y + '">' + nm + '</button>';
                  }).join('') +
                '</div>' +
                '<span class="hint os-hint" style="margin-top:4px">单台成本 +¥' + fnum(os.cost) +
                  ' · 发布口碑 +' + fnum(os.rating).toFixed(1) +
                  ' · 每年维护 ¥' + fnum(os.perYear) + '/台（按在用设备计）· 改款可继承</span>' +
              '</div>';
            })() +
          '</div>' +
          '<button class="btn primary big" style="width:100%;margin-top:14px" data-action="launch">' + (d.editId ? '确认改款' : '发布这款手机') + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function buzzWord(v) {
    if (v < 0.2) return '几乎零宣传（省钱）';
    if (v < 0.45) return '常规发布会';
    if (v < 0.7) return '大型发布会';
    if (v < 0.9) return '全网刷屏级';
    return '烧钱级营销';
  }

  /* 分项成本明细（V3.9.0 参数透明化）：零件成本怎么组成的 */
  function costBreakdownHTML(stat) {
    var d = ui.draft;
    if (!d || !stat) return '';
    var spec = d.spec;
    var cut = S.get(D.CUTOUTS, spec.cutout || 'none') || { cost: 0 };
    var memCost = stat.combo ? stat.combo.cost : ((stat.ram && stat.ram.cost || 0) + (stat.sto && stat.sto.cost || 0));
    var lensCost = (stat.lenses || []).reduce(function (a, l) { return a + l.costK; }, 0);
    var camCost = stat.cam.cost * (1 + lensCost);
    var featCost = (stat.feats || []).reduce(function (a, f) { return a + f.cost; }, 0);
    var rows = [
      ['处理器', stat.soc.cost],
      ['内存 + 存储', memCost],
      ['屏幕', stat.scr.cost],
      ['影像（含副摄）', Math.round(camCost)],
      ['电池', stat.bat.cost],
      ['材质 + 开孔', stat.mat.cost + (cut.cost || 0)],
      ['特性', featCost]
    ];
    var sum = rows.reduce(function (a, r) { return a + r[1]; }, 0) || 1;
    var max = Math.max.apply(null, rows.map(function (r) { return r[1]; })) || 1;
    return '<div class="divider" style="margin:10px 0"></div>' +
      '<div class="panel-title" style="margin:0 0 6px"><span class="hint">成本构成 · 占零件成本</span></div>' +
      rows.map(function (r) {
        return '<div class="stat-line"><span class="lab">' + r[0] + '</span>' +
          '<span class="val">¥' + comma(r[1]) + ' · ' + Math.round(r[1] / sum * 100) + '%</span></div>' +
          '<div class="bar" style="height:4px;margin:-4px 0 7px"><i style="width:' + Math.round(r[1] / max * 100) + '%"></i></div>';
      }).join('') +
      '<div class="hint">结构 ×' + (stat.lightness ? stat.lightness.costK.toFixed(2) : '1.00') +
      ' · 品类 ×' + stat.form.bom.toFixed(2) + ' → 总物料 ¥' + comma(stat.bom) + '</div>';
  }

  function designerStats(stat) {
    return '<div class="stat-list">' +
      statLine('品类', stat.form.name + '（市场容量 ' + Math.round(stat.formDemand * 100) + '%）', stat.formDemand < 0.2 ? 'warn' : '') +
      statLine('物料成本', '¥' + comma(stat.bom), '') +
      statLine('尺寸', stat.thickness + ' mm · ' + stat.weight + ' g', stat.thickness > 9.5 || stat.weight > 240 ? 'warn' : 'good') +
      statLine('影像', stat.camName, '') +
      statLine('性能综合分', Math.round(stat.specN * 100) + ' / 100', stat.specN > 0.85 ? 'good' : '') +
      statLine('设计分', Math.round(stat.designN * 100), stat.designN > 0.7 ? 'good' : '') +
      statLine('特性分', Math.round(stat.featN * 100), '') +
      (stat.tuneNote ? '<div class="hint" style="color:var(--good);margin-top:4px">' + esc(stat.tuneNote) + '</div>' : '') +
      (stat.flawNotes.length ? '<div class="divider"></div><div class="hint" style="color:var(--warn)">短板：' + esc(stat.flawNotes.join('；')) + '</div>' : '') +
      costBreakdownHTML(stat) +
    '</div>';
  }

  /* ---------------- 研究联动（V3.9.0） ----------------
   * 立项页直接看研发进度，并把「更强的自研件」一键装上 */
  function fitPlan() {
    var plan = [];
    if (!ui.draft || !st) return plan;
    var spec = ui.draft.spec;
    var fieldOf = { soc: 'soc', screen: 'scr', camera: 'cam', battery: 'bat', ram: 'ram', sto: 'sto' };
    var listOf = { soc: D.SOCS, screen: D.SCREENS, camera: D.CAMERAS, battery: D.BATTERIES, ram: D.RAMS, sto: D.STORAGES };
    function val(kind, p) {
      if (!p) return -1;
      if (kind === 'soc') return p.perf || 0;
      if (kind === 'battery') return p.mah || 0;
      if (kind === 'ram' || kind === 'sto') return p.gb || 0;
      return p.score || p.wow || 0;                 // screen / camera / feature
    }
    Object.keys(st.customParts || {}).forEach(function (kind) {
      var list = (st.customParts[kind] || []).filter(function (p) { return p.year <= st.year; });
      if (!list.length) return;
      if (kind === 'feature') {
        list.forEach(function (p) {
          if ((spec.features || []).indexOf(p.id) < 0) plan.push({ kind: 'feature', id: p.id });
        });
        return;
      }
      var field = fieldOf[kind];
      if (!field) return;
      if (spec.combo && (field === 'ram' || field === 'sto')) return;   // 老存档的组合内存不拆（V3.10.0 守卫）
      var best = list.slice().sort(function (a, b) { return val(kind, b) - val(kind, a); })[0];
      if (spec[field] === best.id) return;
      if (kind === 'screen') {
        var pool = screenPool(spec.form);
        if (pool.length && !pool.some(function (c) { return c.id === best.id; })) return;   // 尺寸不符当前品类
      }
      if (val(kind, best) > val(kind, S.get(listOf[kind], spec[field]))) {
        plan.push({ kind: kind, field: field, id: best.id, name: best.name });
      }
    });
    return plan;
  }

  function applyBestCustom() {
    if (!ui.draft) return;
    var plan = fitPlan();
    if (!plan.length) { toast('没有比你在用更强的自研件'); return; }
    pushUndo(cloneDraft());
    plan.forEach(function (f) {
      if (f.field) ui.draft.spec[f.field] = f.id;
      else if ((ui.draft.spec.features || []).indexOf(f.id) < 0) ui.draft.spec.features.push(f.id);
    });
    renderAll();
    toast('已装上 ' + plan.length + ' 个自研件：' + plan.slice(0, 3).map(function (f) { return f.name || '特性'; }).join('、'));
  }

  function researchLinkHTML(stat) {
    if (!st) return '';
    var running = st.rd || [];
    var fastest = -1;
    running.forEach(function (p) { if (fastest < 0 || p.left < fastest) fastest = p.left; });
    var customN = 0;
    Object.keys(st.customParts || {}).forEach(function (k) { customN += (st.customParts[k] || []).length; });
    var plan = fitPlan();
    var short = stat && stat.flawNotes && stat.flawNotes.length ? stat.flawNotes[0] : '无明显短板';
    return '<div class="spec-group" id="dResearch" style="margin-top:6px"><h4>研究联动 <span class="hint">研发成果一键装机</span></h4>' +
      '<div class="stat-list">' +
        statLine('在研项目', running.length ? running.length + ' 项 · 最快 ' + fastest + ' 天出结果' : '暂无（去研发中心开新项目）', running.length ? '' : 'warn') +
        statLine('自研零件', customN + ' 件' + (plan.length ? ' · ' + plan.length + ' 处可升级' : ''), plan.length ? 'good' : '') +
        statLine('当前短板', short, stat && stat.flawNotes && stat.flawNotes.length ? 'warn' : 'good') +
      '</div>' +
      '<div class="row wrap" style="gap:6px;margin-top:8px">' +
        '<button class="btn small good" data-action="fit-custom"' + (plan.length ? '' : ' disabled') + '>把自研成果装上（' + plan.length + '）</button>' +
        '<button class="btn small" data-action="go" data-view="rd">去研发中心</button>' +
      '</div></div>';
  }

  /* 机型详情（V3.10.0）：销量曲线 + 生命周期数据 */
  function showProductDetail(pid) {
    if (!st) return;
    var p = st.products.filter(function (x) { return x.id === pid; })[0];
    if (!p) return;
    var log = p.salesLog || [];
    var peak = log.length ? Math.max.apply(null, log) : 0;
    var recent = log.slice(-30);
    var avg30 = recent.length ? recent.reduce(function (a, b) { return a + b; }, 0) / recent.length : 0;
    var days = Math.max(0, st.day - (p.launchDay || 0));
    var margin = netUnitPrice(p) - (p.unitCost || 0);
    var accNames = (p.accIds || []).map(function (aid) {
      var a = D.ACCESSORIES.filter(function (x) { return x.id === aid; })[0];
      return a ? a.name : aid;
    });
    var html = '<h3>' + esc(p.name) + '</h3>' +
      '<p class="hint">' + esc(p.specName) + ' · ' + (p.discontinued ? '已停产' : p.active ? '在售' : '停产') +
      (p.promo ? ' · 促销中' : '') + '</p>' +
      (function () {
        var lc = S.lifeCheck ? S.lifeCheck(st, p) : null;
        if (!lc) return '';
        return '<div class="life-tip ' + (lc.level || 'warn') + '"><span>' + esc(lc.text) + '</span>' +
          '<button class="btn small' + (lc.level === 'bad' ? ' danger' : ' good') + '" data-action="' + lc.act + '" data-id="' + p.id + '">' +
          (lc.act === 'promo' ? '去促销' : lc.act === 'refit' ? '去改款' : '去停产') + '</button></div>';
      })() +
      '<div class="stat-list">' +
        statLine('上市天数', days + ' 天', '') +
        statLine('累计销量', un(p.sold || 0) + ' 台', '') +
        statLine('峰值日销', comma(peak) + ' 台', '') +
        statLine('近 30 天日均', comma(Math.round(avg30)) + ' 台', avg30 >= peak * 0.5 ? 'good' : 'warn') +
        statLine('当前日销 / 库存', comma(p.lastSales || 0) + ' 台 · ' + comma(p.stock || 0) + ' 台', '') +
        statLine('单台毛利', '¥' + comma(Math.round(margin)), margin > 0 ? 'good' : 'bad') +
        statLine('口碑 / 改款', Math.round(p.rating) + ' 分 · 改款 ' + (p.refitCount || 0) + ' 次', '') +
        statLine('售后', '保修 ' + (p.warranty || 1) + ' 年' + (p.care ? ' + 碎屏险' : '') + (accNames.length ? ' · ' + accNames.join(' + ') : ''), '') +
      '</div>' +
      (function () {
        // SKU 档位面板（新增）：库存 / 日销 / 可售天数 / 需求占比 / 昨日排产占比
        if (!p.skus || !p.skus.length) return '';
        var needSum = 0;
        p.skus.forEach(function (s) { needSum += (s.lastWant || 0); });
        var rows = p.skus.map(function (s, idx) {
          var w = Math.max(s.lastWant || 0, s.lastSales || 0);
          var cov = w > 1 ? Math.round((s.stock || 0) / w * 10) / 10 : null;
          var needPct = needSum > 1 ? (s.lastWant || 0) / needSum * 100 : 100 / p.skus.length;
          var prodPct = (typeof s.lastProdPct === 'number') ? s.lastProdPct : null;
          var gap = prodPct !== null ? prodPct - needPct : 0;
          var tips = '';
          if (prodPct !== null && needPct >= 5) {
            if (gap < -12) tips += '<span class="tag warn">建议多排产</span>';
            else if (gap > 12) tips += '<span class="tag">建议少排产</span>';
          }
          if (cov !== null && cov < 2 && w > 1) tips += '<span class="tag bad">库存告急</span>';
          var margin = (s.price || 0) * S.channelRate(st) - (s.unitCost || 0);
          return '<div class="sku-line">' +
            '<div class="sku-name"><b>' + esc(s.alias || s.tag || ('档位 ' + (idx + 1))) + '</b>' +
              '<span class="hint">¥' + comma(s.price) + ' · 单台成本 ¥' + comma(s.unitCost || 0) + ' · 毛利 ¥' + comma(Math.round(margin)) + '</span></div>' +
            '<div class="sku-nums">' +
              '<span>库存 <b>' + comma(Math.round(s.stock || 0)) + '</b></span>' +
              '<span>日销 <b>' + comma(Math.round(s.lastSales || 0)) + '</b></span>' +
              '<span>可售 <b>' + (cov === null ? '—' : cov + ' 天') + '</b></span>' +
              '<span>需求 <b>' + Math.round(needPct) + '%</b></span>' +
              '<span>排产 <b>' + (prodPct === null ? '—' : Math.round(prodPct) + '%') + '</b></span>' +
              tips +
            '</div></div>';
        }).join('');
        return '<div class="panel-title" style="margin:12px 0 6px"><span class="hint">SKU 档位面板（库存 / 销量 / 配比）</span></div>' +
          '<div class="sku-tbl">' + rows + '</div>' +
          '<div class="hint" style="margin-top:4px">排产按各档需求占比分配（每档保底 6%）；「需求」为近期需求 EMA 占比，「排产」为昨日实际分配。</div>';
      })() +
      (log.length > 1
        ? '<div class="panel-title" style="margin:12px 0 6px"><span class="hint">日销曲线（最近 ' + log.length + ' 天）</span></div>' +
          '<div class="chart-box" style="height:140px"><canvas id="pDetailChart"></canvas></div>'
        : '<div class="hint" style="margin-top:10px">销量数据还没攒够（推进一天后出现曲线）。</div>') +
      '<div class="modal-options"><button class="btn primary" data-action="close">关闭</button></div>';
    openModal(html);
    if (log.length > 1) {
      requestAnimationFrame(function () {
        drawChart($('pDetailChart'), log.map(function (y) { return { y: y }; }), themeAccentColor(),
          { zero: true, fmt: function (v) { return un(v); } });
      });
    }
  }

  function designerEstimate(stat) {
    var d = ui.draft;
    var price = Number(d.price) || 0;
    var est = S.estimate(st, d.spec, price, d.buzz, d.brandId);
    if (!est) return '';
    var unitCost = Math.round(stat.bom * st.difficulty.cost * st.origin.supply);
    var net = price * S.channelRate(st);
    var margin = net - unitCost;
    var rd = S.launchCost(st, d.spec, d.brandId) + d.buzz * 3e7;
    var payback = est.unitsPerDay > 0 && margin > 0 ? Math.round(rd / (est.unitsPerDay * margin)) : -1;
    var cls = margin > 0 ? (margin > unitCost * 0.35 ? 'good' : '') : 'bad';

    var sb = S.subBrand(st, d.brandId);
    var capPrice = sb && sb.priceCap ? sb.priceCap * S.refPrice(st.year) : 0;
    var over = capPrice > 0 && price > capPrice ? (price - capPrice) / capPrice : 0;
    var overMsg = '';
    if (over > 0) {
      overMsg = '<div class="hint" style="color:var(--warn);margin-top:6px">超出「' + esc(sb.name) + '」定位价位上限 ¥' +
        comma(capPrice) + ' 约 ' + Math.round(over * 100) + '%，能卖，但销量和口碑会打折。</div>';
    }
    var ovMsg = '';
    if (sb && sb.overseas && !st.regions.some(function (r) { return r.entered && r.id !== 'cn'; })) {
      ovMsg = '<div class="hint" style="color:var(--bad);margin-top:6px">这是海外子品牌，只在海外销售。你还没进入任何海外市场。</div>';
    }

    var sellParts = S.sellParts(st, d.spec, stat) || [];
    var sellTrend = sellParts.length
      ? '<div class="hint sell-trend" style="margin-top:6px">预期倾向：' +
        esc(sellParts.map(function (x) { return x.name + ' +' + x.pct + '%'; }).join(' · ')) +
        '<span class="hint">（合计 +' + sellParts.reduce(function (a, x) { return a + x.pct; }, 0) + '%，上限 15%）</span></div>'
      : '<div class="hint sell-trend" style="margin-top:6px">预期倾向：未设置卖点</div>';

    return '<div class="stat-list">' +
      statLine('单台毛利', '¥' + comma(margin), cls) +
      statLine('成本占售价', price > 0 ? Math.round(unitCost / price * 100) + '%' : '—', unitCost / price > 0.65 ? 'warn' : '') +
      statLine('预计日销', comma(est.unitsPerDay), '') +
      sellTrend +
      statLine('研发+发布投入', m(rd), '') +
      statLine('回本周期', payback > 0 ? '约 ' + payback + ' 天' : '——', payback > 0 && payback < 90 ? 'good' : '') +
      '<div class="hint" style="margin-top:6px">同价位段对手 ' + bandPeerCount(price) + ' 款</div>' +
      overMsg + ovMsg +
    '</div>';
  }

  function bandPeerCount(price) {
    var b = S.bandOf(price, st.year);
    var n = 0;
    st.competitors.forEach(function (c) {
      if (!c.active) return;
      c.phones.forEach(function (cp) { if (S.bandOf(cp.price, st.year).id === b.id) n++; });
    });
    return n;
  }

  /* ---------------- 参数对比（当前草稿 vs 对照机型） ---------------- */
  function cmpDiffTxt(av, bv, dec, pre, suf, mode) {
    var d = av - bv;
    d = dec ? Math.round(d * 10) / 10 : Math.round(d);
    if (!d) return { txt: '0', cls: 'cmp-flat' };
    var cls = 'cmp-flat';
    if (mode === 'up') cls = d > 0 ? 'cmp-good' : 'cmp-bad';
    else if (mode === 'down') cls = d < 0 ? 'cmp-good' : 'cmp-bad';
    return { txt: signedTxt(d, dec, pre, suf), cls: cls };
  }

  function cmpRow(lab, aTxt, bTxt, d) {
    return '<tr><td class="cmp-lab">' + esc(lab) + '</td>' +
      '<td class="num">' + aTxt + '</td>' +
      '<td class="num">' + bTxt + '</td>' +
      '<td class="num ' + d.cls + '">' + d.txt + '</td></tr>';
  }

  function compareBodyHTML() {
    var d = ui.draft;
    if (!d) return '<div class="hint">当前没有草稿</div>';
    if (!ui.compareId) return '<div class="hint">选择机型后，这里会逐项对比草稿与它的参数</div>';
    var p = st.products.filter(function (x) { return x.id === ui.compareId; })[0];
    if (!p) return '<div class="hint">对照机型已不存在</div>';
    var a = draftStat(d);
    var b = null;
    try { b = S.phoneStats(p.spec, st.year, S.modifiers(st, p.brandId || 'main'), st); } catch (e) { b = null; }
    if (!a || !b) return '<div class="hint">参数不完整，暂时无法对比</div>';

    var perfA = Math.round(a.specN * 100), perfB = Math.round(b.specN * 100);
    var desA = Math.round(a.designN * 100), desB = Math.round(b.designN * 100);
    var fA = Math.round(a.featN * 100), fB = Math.round(b.featN * 100);
    var pA = Number(d.price) || 0, pB = Number(p.price) || 0;

    return '<table class="tbl cmp-tbl">' +
      '<thead><tr><th>项目</th><th class="num">当前草稿</th><th class="num">' + esc(p.name) + '</th><th class="num">差值</th></tr></thead>' +
      '<tbody>' +
        cmpRow('起售价', '¥' + comma(pA), '¥' + comma(pB), cmpDiffTxt(pA, pB, 0, '¥', '', 'flat')) +
        cmpRow('物料成本', '¥' + comma(a.bom), '¥' + comma(b.bom), cmpDiffTxt(a.bom, b.bom, 0, '¥', '', 'down')) +
        cmpRow('性能综合分', String(perfA), String(perfB), cmpDiffTxt(perfA, perfB, 0, '', '', 'up')) +
        cmpRow('设计分', String(desA), String(desB), cmpDiffTxt(desA, desB, 0, '', '', 'up')) +
        cmpRow('特性分', String(fA), String(fB), cmpDiffTxt(fA, fB, 0, '', '', 'up')) +
        cmpRow('厚度', a.thickness.toFixed(1) + 'mm', b.thickness.toFixed(1) + 'mm', cmpDiffTxt(a.thickness, b.thickness, 1, '', 'mm', 'down')) +
        cmpRow('重量', a.weight + 'g', b.weight + 'g', cmpDiffTxt(a.weight, b.weight, 0, '', 'g', 'down')) +
        cmpRow('影像', esc(a.camName), esc(b.camName), { txt: '—', cls: 'cmp-flat' }) +
      '</tbody></table>' +
      '<div class="hint" style="margin-top:6px">绿=比对照更好，橙=更差；价格不分好坏，只看差值。</div>';
  }

  function comparePanelHTML() {
    var list = st.products.filter(function (p) { return !p.discontinued; });
    if (ui.compareId && !list.some(function (p) { return p.id === ui.compareId; })) ui.compareId = '';
    var opts = '<option value=""' + (ui.compareId ? '' : ' selected') + '>不对比</option>' +
      list.map(function (p) {
        return '<option value="' + p.id + '"' + (ui.compareId === p.id ? ' selected' : '') + '>' +
          esc(p.name) + ' · ¥' + comma(p.price) + '</option>';
      }).join('');
    return '<div class="panel">' +
      '<div class="field-label">参数对比 <em>当前草稿 vs 已发布机型</em></div>' +
      '<select id="dCompare" class="pace-select" style="width:100%;margin-top:6px">' + opts + '</select>' +
      '<div id="dCompareBody" style="margin-top:8px">' + compareBodyHTML() + '</div>' +
    '</div>';
  }

  function refreshCompare() {
    var b = $('dCompareBody');
    if (b) b.innerHTML = compareBodyHTML();
  }

  /* 版本显示名：别名优先，留空回退自动 tag（V3.5.0） */
  function skuLabel(s) {
    if (s && s.alias && String(s.alias).trim()) return String(s.alias).trim();
    return (s && s.tag) || '版本';
  }

  function skuEditorHTML() {
    var d = ui.draft;
    if (!d || !d.skus) return '';
    var rams = S.partsOf(st, 'ram', D.RAMS, st.year);
    var stos = S.partsOf(st, 'sto', D.STORAGES, st.year);
    return d.skus.map(function (s, i) {
      var ro = rams.map(function (r) { return '<option value="' + r.id + '"' + (r.id === s.ram ? ' selected' : '') + '>' + esc(r.name) + '</option>'; }).join('');
      var so = stos.map(function (r) { return '<option value="' + r.id + '"' + (r.id === s.sto ? ' selected' : '') + '>' + esc(r.name) + '</option>'; }).join('');
      return '<div class="sku-row">' +
        '<select class="sku-ram" data-i="' + i + '">' + ro + '</select>' +
        '<select class="sku-sto" data-i="' + i + '">' + so + '</select>' +
        '<input class="sku-price" data-i="' + i + '" type="number" step="50" min="199" value="' + s.price + '">' +
        (d.skus.length > 1 ? '<button class="sku-del" data-action="del-sku" data-i="' + i + '">×</button>' : '<span></span>') +
        '<input class="sku-alias" data-i="' + i + '" type="text" maxlength="8" placeholder="版本别名（留空用 ' + esc(s.tag || '版本') + '）" value="' + esc(s.alias || '') + '">' +
        '</div>';
    }).join('');
  }

  function skuPreview() {
    var d = ui.draft;
    if (!d) return '';
    var price = Number(d.price) || 0;
    var stat = S.phoneStats(d.spec, st.year, S.modifiers(st, d.brandId), st);
    if (!stat) return '';
    var list = S.buildSkus(st, d.spec, price, d.multi);
    return list.map(function (s) {
      var ram = S.get(D.RAMS, s.ram), sto = S.get(D.STORAGES, s.sto);
      var c = S.skuCost(st, stat, s);
      return '<div class="stat-line"><span class="lab">' + esc(skuLabel(s)) + ' · ' + (ram ? ram.name : '') + ' + ' + (sto ? sto.name : '') +
        '</span><span class="val">¥' + comma(s.price) + ' <span class="hint" style="font-size:11px">成本 ¥' + comma(c) + '</span></span></div>';
    }).join('');
  }

  /* ---------------- 上市模拟（V3.8.0） ----------------
   * 段内竞争力（胜率估计）+ 90 天销量/毛利模拟 + 上一款对比 + 设计诊断 */
  function designerSim(stat) {
    var d = ui.draft;
    if (!d || !stat) return '';
    var spec = d.spec;
    var price = Number(d.price) || 0;
    var band = S.bandOf(price, st.year);
    var eraMax = S.eraMaxRaw(st.year);
    var peers = [];
    st.competitors.forEach(function (c) {
      if (!c.active) return;
      c.phones.forEach(function (cp) {
        if (S.bandOf(cp.price, st.year).id === band.id) peers.push(cp);
      });
    });
    var avgSpec = 0, avgPrice = 0;
    peers.forEach(function (p) {
      avgSpec += Math.max(0, Math.min(1.2, p.rawScore / eraMax));
      avgPrice += p.price;
    });
    if (peers.length) { avgSpec /= peers.length; avgPrice /= peers.length; }

    // 90 天模拟：首月带上市冲刺（×1.15），之后按稳态日销
    var est = S.estimate(st, spec, price, d.buzz, d.brandId);
    var u = est ? est.unitsPerDay : 0;
    var m1 = u * 30 * 1.15;
    var t90 = m1 + u * 60;
    var net = price * S.channelRate(st);
    var unitCost = Math.round(stat.bom * st.difficulty.cost * st.origin.supply);
    var rev90 = t90 * net;
    var profit90 = t90 * (net - unitCost);

    // 上一款对比
    var prev = st.products.slice().sort(function (a, b) { return (b.launchDay || 0) - (a.launchDay || 0); })[0];

    // 段内胜率（逻辑斯蒂）：性能 + 设计 - 价格位置
    var winP = -1, specGap = 0, priceGap = 0;
    if (peers.length) {
      specGap = Math.round((stat.specN - avgSpec) * 100);
      priceGap = Math.round((price - avgPrice) / Math.max(1, avgPrice) * 100);
      var myU = stat.specN + stat.designN * 0.4 - price / Math.max(1, avgPrice) * 0.6;
      var avgU = avgSpec + 0.55 * 0.4 - 0.6;
      winP = Math.round(1 / (1 + Math.exp(-(myU - avgU) * 3)) * 100);
    }

    var html = '<div class="stat-list">';
    html += statLine('价位段', band.name + (peers.length ? ' · 段内 ' + peers.length + ' 款对手' : ' · 段内暂无对手'), '');
    if (peers.length) {
      html += statLine('段内胜率（估）', winP + '%', winP >= 60 ? 'good' : winP >= 40 ? '' : 'warn');
      html += statLine('性能 vs 段均', (specGap >= 0 ? '+' : '') + specGap, specGap >= 0 ? 'good' : 'warn');
      html += statLine('价格 vs 段均', (priceGap >= 0 ? '+' : '') + priceGap + '%（段均 ¥' + comma(avgPrice) + '）', priceGap <= 0 ? 'good' : 'warn');
    }
    html += '</div><div class="stat-list" style="margin-top:8px">';
    html += statLine('预计日销', comma(Math.round(u)) + ' 台', '');
    html += statLine('首月（含上市冲刺）', un(Math.round(m1)) + ' 台', '');
    html += statLine('90 天累计', un(Math.round(t90)) + ' 台 · 营收 ' + m(rev90), '');
    html += statLine('90 天毛利', m(profit90), profit90 > 0 ? 'good' : 'bad');
    if (prev) {
      var vsPrev = (prev.sold || 0) > 0 ? Math.round((t90 / Math.max(1, prev.sold) - 1) * 100) : null;
      html += statLine('对比上一款「' + esc(prev.name) + '」',
        '累计 ' + un(prev.sold || 0) + ' 台' + (vsPrev !== null ? ' · 本款 90 天 ' + (vsPrev >= 0 ? '+' : '') + vsPrev + '%' : ''),
        vsPrev !== null && vsPrev >= 0 ? 'good' : '');
    }
    html += '</div>';

    // 设计诊断
    var tips = [];
    if (peers.length) {
      if (priceGap > 8 && specGap <= 0) tips.push(['bad', '价格比段均高 ' + priceGap + '%，性能却没跟上——性价比失衡，首发会很难卖']);
      else if (priceGap < -8 && specGap > 5) tips.push(['good', '定价比段均低 ' + Math.abs(priceGap) + '% 而性能高 ' + specGap + '%——性价比碾压，可以再往上探 5% 试水']);
      if (winP >= 0 && winP < 40) tips.push(['warn', '段内胜率只有 ' + winP + '%：换更强的芯片/影像，或把价格拉到段均以下']);
    }
    var bat = S.get(D.BATTERIES, spec.bat);
    var batMax = 0;
    D.BATTERIES.forEach(function (b) { if (b.year <= st.year && b.mah > batMax) batMax = b.mah; });
    if (bat && batMax && bat.mah < batMax * 0.6) {
      tips.push(['warn', '电池 ' + bat.mah + 'mAh 只有当年最大的 ' + Math.round(bat.mah / batMax * 100) + '%——续航是差评重灾区']);
    }
    if (stat.designN < 0.55) tips.push(['warn', '设计分只有 ' + Math.round(stat.designN * 100) + '，同价位外观党会犹豫']);
    if (stat.featN < 0.3) tips.push(['', '特性分偏低——同价位对手功能更多，建议补 2~3 个特性']);
    if (d.buzz < 0.3) tips.push(['', '发布会投入过低（' + buzzWord(d.buzz) + '），首发热度吃亏']);
    if (!tips.length) tips.push(['good', '没有明显短板，配置与定价在段内站得住']);
    html += '<div class="divider" style="margin:10px 0"></div>' +
      '<div class="panel-title" style="margin:0 0 6px"><span class="hint">设计诊断</span></div>' +
      tips.slice(0, 3).map(function (t) {
        var col = t[0] ? ';color:var(--' + (t[0] === 'bad' ? 'bad' : t[0] === 'good' ? 'good' : 'warn') + ')' : '';
        return '<div class="hint" style="margin-bottom:4px' + col + '">· ' + esc(t[1]) + '</div>';
      }).join('');
    return html;
  }

  /* 价格模拟器数据（V3.8.0）：0.7×~1.4× 当前价区间上取 25 点，算日销与日毛利 */
  function priceCurve() {
    var d = ui.draft;
    if (!d || !st) return [];
    var stat = S.phoneStats(d.spec, st.year, S.modifiers(st, d.brandId || 'main'), st);
    if (!stat) return [];
    var price = Number(d.price) || 1999;
    var lo = Math.max(199, Math.round(price * 0.7 / 100) * 100);
    var hi = Math.round(price * 1.4 / 100) * 100;
    if (hi <= lo) hi = lo + 500;
    var unitCost = stat.bom * st.difficulty.cost * st.origin.supply;
    var net = S.channelRate(st);
    var pts = [];
    var N = 24;
    for (var i = 0; i <= N; i++) {
      var p = Math.round(lo + (hi - lo) * i / N);
      var est = S.estimate(st, d.spec, p, d.buzz, d.brandId);
      var uu = est ? est.unitsPerDay : 0;
      pts.push({ price: p, u: uu, profit: uu * (p * net - unitCost) });
    }
    return pts;
  }

  function drawPriceChart() {
    var cv = $('priceChart');
    if (!cv || ui.view !== 'designer' || !ui.draft) return;
    var pts = priceCurve();
    cv._pts = pts;
    if (!pts.length) return;
    // 点击曲线定价（进撤销栈）：先挂处理器，画图无尺寸时也能响应
    cv.onclick = function (ev) {
      if (!ui.draft) return;
      var rect = cv.getBoundingClientRect();
      var x = ev.clientX - rect.left;
      var w2 = Math.max(1, (cv.clientWidth || 0) - 12);
      var idx = Math.round((x - 6) / w2 * (pts.length - 1));
      idx = Math.max(0, Math.min(pts.length - 1, idx));
      var np = pts[idx].price;
      if (np === Number(ui.draft.price)) return;
      pushUndo(cloneDraft());
      syncPriceToSkus(np);
      ui.draft.price = np;
      renderAll();
      toast('定价 ¥' + comma(np) + '（预计日销 ' + comma(Math.round(pts[idx].u)) + ' 台）');
    };
    var W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    var dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = W * dpr; cv.height = H * dpr;
    }
    var c = cv.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    var padL = 6, padR = 6, padT = 12, padB = 20;
    var w = W - padL - padR, h = H - padT - padB;
    var maxU = 0, minPf = 0, maxPf = 0;
    pts.forEach(function (p) {
      if (p.u > maxU) maxU = p.u;
      if (p.profit < minPf) minPf = p.profit;
      if (p.profit > maxPf) maxPf = p.profit;
    });
    if (maxU <= 0) maxU = 1;
    if (maxPf - minPf < 1) maxPf = minPf + 1;
    var nPts = pts.length;
    function X(i) { return padL + w * (nPts <= 1 ? 0 : i / (nPts - 1)); }
    var accC = themeAccentColor();
    var goodC = cssVarColor('--good', '#3ddc97');
    var ysU = pts.map(function (p) { return padT + h * (1 - p.u / maxU); });
    var ysP = pts.map(function (p) { return padT + h * (1 - (p.profit - minPf) / (maxPf - minPf)); });
    var price = Number(ui.draft.price) || 0;
    var bestI = 0, bestD = Infinity;
    pts.forEach(function (p, i) {
      var dd = Math.abs(p.price - price);
      if (dd < bestD) { bestD = dd; bestI = i; }
    });

    function render(hoverIdx) {
      c.clearRect(0, 0, W, H);
      // 毛利零线
      if (minPf < 0) {
        var zy = padT + h * (1 - maxPf / (maxPf - minPf));
        c.strokeStyle = 'rgba(255,255,255,.18)';
        if (c.setLineDash) c.setLineDash([4, 4]);
        c.lineWidth = 1;
        c.beginPath(); c.moveTo(padL, zy); c.lineTo(padL + w, zy); c.stroke();
        if (c.setLineDash) c.setLineDash([]);
      }
      function smoothSeries(ys) {
        c.beginPath();
        var n = ys.length;
        c.moveTo(X(0), ys[0]);
        if (n === 1) return;
        if (n === 2) { c.lineTo(X(1), ys[1]); return; }
        for (var k = 1; k < n - 1; k++) {
          var mx = (X(k) + X(k + 1)) / 2, my = (ys[k] + ys[k + 1]) / 2;
          c.quadraticCurveTo(X(k), ys[k], mx, my);
        }
        c.lineTo(X(n - 1), ys[n - 1]);
      }
      c.lineJoin = 'round'; c.lineCap = 'round';
      // 日销（主题强调色，实线）
      c.strokeStyle = accC; c.lineWidth = 1.8;
      smoothSeries(ysU); c.stroke();
      // 日毛利（状态绿，虚线区分）
      c.strokeStyle = goodC; c.lineWidth = 1.8;
      if (c.setLineDash) c.setLineDash([4, 3]);
      smoothSeries(ysP); c.stroke();
      if (c.setLineDash) c.setLineDash([]);
      // 当前价虚线
      c.strokeStyle = 'rgba(255,255,255,.55)';
      if (c.setLineDash) c.setLineDash([3, 3]);
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(X(bestI), padT); c.lineTo(X(bestI), padT + h); c.stroke();
      if (c.setLineDash) c.setLineDash([]);
      // 悬停准星 + 两条曲线上的点
      if (hoverIdx >= 0 && pts[hoverIdx]) {
        var hx = X(hoverIdx);
        c.strokeStyle = 'rgba(255,255,255,.26)'; c.lineWidth = 1;
        if (c.setLineDash) c.setLineDash([2, 3]);
        c.beginPath(); c.moveTo(hx, padT); c.lineTo(hx, padT + h); c.stroke();
        if (c.setLineDash) c.setLineDash([]);
        c.beginPath(); c.arc(hx, ysU[hoverIdx], 2.8, 0, Math.PI * 2); c.fillStyle = accC; c.fill();
        c.beginPath(); c.arc(hx, ysP[hoverIdx], 2.8, 0, Math.PI * 2); c.fillStyle = goodC; c.fill();
      }
      // 轴标
      c.fillStyle = '#748195'; c.font = '10px "JetBrains Mono", ui-monospace, monospace';
      c.fillText('¥' + comma(pts[0].price), padL, H - 6);
      c.fillText('¥' + comma(pts[nPts - 1].price), Math.max(padL, padL + w - 46), H - 6);
    }
    render(-1);

    // 悬停 / 触控：价格、预计日销与日毛利
    var box = cv.parentNode, tip = null;
    if (box && box.classList && box.classList.contains('chart-box')) {
      tip = box.querySelector('.chart-tip');
      if (!tip) {
        tip = document.createElement('div');
        tip.className = 'chart-tip';
        tip.hidden = true;
        box.appendChild(tip);
      }
    }
    cv._hp = {
      move: function (ev) {
        var t = (ev.touches && ev.touches[0]) ? ev.touches[0] : ev;
        if (!t || t.clientX == null) return;
        var rect = cv.getBoundingClientRect ? cv.getBoundingClientRect() : null;
        if (!rect) return;
        var i = Math.round((t.clientX - rect.left - padL) / (w || 1) * (nPts - 1));
        i = Math.max(0, Math.min(nPts - 1, i));
        render(i);
        if (tip) {
          var pt = pts[i];
          tip.innerHTML = '<span class="ct-d">定价 ¥' + esc(comma(pt.price)) + '</span><b>日销 ' + esc(comma(Math.round(pt.u))) + ' 台</b><span class="ct-d">日毛利 ¥' + esc(comma(Math.round(pt.profit))) + '</span>';
          tip.hidden = false;
          var flip = X(i) > W - 130;
          tip.classList.toggle('left', flip);
          tip.style.left = Math.round(X(i) + (flip ? -12 : 12)) + 'px';
          tip.style.top = Math.round(Math.max(28, Math.min(H - 28, ysU[i]))) + 'px';
        }
      },
      leave: function () {
        render(-1);
        if (tip) tip.hidden = true;
      }
    };
    if (!cv._pBound) {
      cv._pBound = true;
      cv.addEventListener('mousemove', function (ev) { if (cv._hp) cv._hp.move(ev); });
      cv.addEventListener('mouseleave', function () { if (cv._hp) cv._hp.leave(); });
      cv.addEventListener('touchstart', function (ev) { if (cv._hp) cv._hp.move(ev); }, { passive: true });
      cv.addEventListener('touchmove', function (ev) { if (cv._hp) cv._hp.move(ev); }, { passive: true });
    }
  }

  function updateDesignerNumbers() {
    if (!ui.draft) return;
    var stat = S.phoneStats(ui.draft.spec, st.year, S.modifiers(st, ui.draft.brandId), st);
    if (!stat) return;
    var a = $('dStats'), b = $('dEstimate');
    if (a) a.innerHTML = designerStats(stat);
    if (b) b.innerHTML = designerEstimate(stat);
    var ds = $('dSim');
    if (ds) ds.innerHTML = designerSim(stat);
    if (ui.view === 'designer') drawPriceChart();
    var dd = $('dDelta');
    if (dd) dd.innerHTML = deltaBarHTML();
    refreshCompare();
    var s = $('dSkus');
    if (s) s.innerHTML = skuPreview();
    var t = $('dBuzzTxt');
    if (t) t.textContent = buzzWord(ui.draft.buzz);
  }

  function dot(id) {
    var c = { cn: '#e05a5a', in: '#e0a24a', sea: '#3ddc97', eu: '#4ea1ff' }[id] || '#8b98aa';
    return '<span class="rdot" style="background:' + c + '"></span>';
  }

  /* ---------------- 市场 ---------------- */
  function viewMarket() {
    var eraMax = S.eraMaxRaw(st.year);
    var regions = st.regions.map(function (r) {
      var def = D.REGIONS.filter(function (x) { return x.id === r.id; })[0];
      var units = S.marketUnits(def, st.year);
      if (r.entered) {
        return '<div class="region in"><div class="r-head"><span class="r-name">' + dot(r.id) + def.name + '</span>' +
          '<span class="tag good">已进入</span></div>' +
          '<div class="r-sub">' + def.base + '</div>' +
          '<div class="stat-list">' + statLine('年市场规模', un(units) + ' 台', '') +
          statLine('本地份额', pct(r.share || 0), '') +
          statLine('渠道爬坡', Math.round((r.ramp || 1) * 100) + '%', '') + '</div></div>';
      }
      var can = st.cash >= def.entryCost;
      return '<div class="region"><div class="r-head"><span class="r-name">' + dot(r.id) + def.name + '</span>' +
        '<span class="tag">未进入</span></div>' +
        '<div class="r-sub">' + def.base + '</div>' +
        '<div class="stat-list">' + statLine('年市场规模', un(units) + ' 台', '') +
        statLine('进入成本', m(def.entryCost), can ? '' : 'bad') + '</div>' +
        '<button class="btn small" ' + (can ? '' : 'disabled') + ' data-action="enter" data-id="' + r.id + '">进入市场</button></div>';
    }).join('');

    var rows = [];
    st.competitors.forEach(function (c) {
      if (!c.active) return;
      var top = c.phones.slice().sort(function (a, b) { return b.rawScore - a.rawScore; })[0];
      rows.push({
        me: false,
        name: c.name, country: c.country, tier: c.tier, aware: c.aware,
        phone: top ? top.name : '—',
        price: top ? top.price : 0,
        spec: top ? top.rawScore / eraMax : 0,
        n: c.phones.length,
        score: c.tier * 0.65 + c.aware * 0.35
      });
    });
    var myActive = st.products.filter(function (p) { return p.active && !p.discontinued; });
    var myTop = myActive.slice().sort(function (a, b) { return (b.lastSales || 0) - (a.lastSales || 0); })[0];
    rows.push({
      me: true, name: st.brandName, country: '你',
      tier: st.brand / 100, aware: st.brand / 100,
      phone: myTop ? myTop.name : '—', price: myTop ? myTop.price : 0,
      spec: myTop ? myTop.rawScore / eraMax : 0, n: myActive.length,
      score: (st.brand / 100) * 0.8 + Math.min(0.2, (st.regions[0].share || 0) * 4)
    });
    rows.sort(function (a, b) { return b.score - a.score; });

    var table = '<table class="tbl"><thead><tr><th>#</th><th>厂商</th><th>地区</th><th>主力机型</th><th class="num">价格</th><th class="num">实力</th><th class="num">在售</th></tr></thead><tbody>' +
      rows.map(function (r, i) {
        return '<tr class="' + (r.me ? 'me' : '') + '"><td class="num muted">' + (i + 1) + '</td>' +
          '<td>' + (r.me ? '<b>' + esc(r.name) + '（你）</b>' : esc(r.name)) + '</td>' +
          '<td class="muted">' + esc(r.country) + '</td><td>' + esc(r.phone) + '</td>' +
          '<td class="num">¥' + comma(r.price) + '</td>' +
          '<td class="num">' + Math.round(r.tier * 100) + '</td>' +
          '<td class="num">' + r.n + '</td></tr>';
      }).join('') + '</tbody></table>';

    var rankList = rows.map(function (r, i) {
      var cls = r.me ? 'good' : '';
      return '<div class="stat-line"><span class="lab">' + (i + 1) + '. ' +
        esc(r.name) + (r.me ? '（你）' : '') + '</span>' +
        '<span class="val ' + cls + '">' + Math.round(r.score * 100) + '</span></div>';
    }).join('');

    var bands = S.bands(st.year).map(function (b) {
      return '<div class="stat-line"><span class="lab">' + b.name + '（< ¥' + (b.max === Infinity ? '∞' : comma(b.max)) + '）</span>' +
        '<span class="val">' + Math.round(b.share * 100) + '%</span></div>';
    }).join('');

    var myRank = rows.findIndex(function (r) { return r.me; }) + 1;

    return '<div class="grid" style="gap:16px">' +
      promoPanelHtml() +
      rivalSandboxHtml() +
      '<div class="panel"><div class="panel-title"><span class="t">渠道策略</span><span class="hint">影响首发热度、单台成本和固定开支</span></div>' +
        '<div class="grid g-3">' + D.CHANNELS.map(function (c) {
          var on = (st.channel || 'online') === c.id;
          return '<button class="card' + (on ? ' selected' : '') + '" data-action="channel" data-id="' + c.id + '">' +
            '<div class="card-title">' + esc(c.name) + '</div>' +
            '<div class="card-desc">' + esc(c.desc) + '</div>' +
            '<div class="hint" style="margin-top:6px">热度 ×' + c.buzzMult + ' · 成本 ×' + c.costMult +
            (c.opex ? ' · 开支 +' + (c.opex / 1e4) + '万/天' : '') + '</div></button>';
        }).join('') + '</div></div>' +
      '<div class="panel"><div class="panel-title"><span class="t">地区市场</span><span class="hint">进入新市场需要一次性投入，之后 4 个月爬坡</span></div>' +
        '<div class="grid g-3">' + regions + '</div></div>' +
      '<div class="panel"><div class="panel-title"><span class="t">市场份额结构</span><span class="hint">' + st.year + ' 年</span></div>' + bands + '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">市场排名</span><span class="hint">你目前第 ' + myRank + ' 名</span></div>' + table + '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">公司排名</span><span class="hint">综合品牌力与市场存在感</span></div>' + rankList + '</div>' +
      intelPanel() +
    '</div>';
  }

  /* 行业情报（V3.7.0 活的对手）：对手人格、威胁度、下次发布与「正在针对你」 */
  function intelPanel() {
    var cpOn = st.aiRivals && st.rivalCounterplay !== false;   // V3.8.0 开关：关掉就不显示性格与针对
    var rows = st.competitors.filter(function (c) { return c.active; }).map(function (c) {
      var mind = cpOn ? (c.mind || null) : null;
      var threat = Math.round((c.tier * 0.65 + c.aware * 0.35) * 100);
      var inDays = Math.max(0, c.nextRelease - st.day);
      var targeting = cpOn && c.lastCounter && st.day - c.lastCounter <= 60;
      return '<div style="margin-bottom:10px">' +
        '<div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">' +
          '<b>' + esc(c.name) + '</b>' +
          (mind ? '<span class="tag' + (mind.aggr >= 0.45 ? ' warn' : '') + '">' + esc(mind.name) + '</span>' : '') +
          (targeting ? '<span class="tag bad">正在针对你</span>' : '') +
          '<span class="hint">威胁 ' + threat + ' · 新机约 ' + inDays + ' 天</span>' +
        '</div>' +
        '<div class="hint">' + esc(mind ? mind.desc : '对手按自己的节奏经营，没有针对动作') +
          (c.lastCounter && cpOn ? '（上次出手：' + (st.day - c.lastCounter) + ' 天前）' : '') + '</div>' +
      '</div>';
    }).join('');
    // 最近友商消息（V3.11.7）
    var rlog = (st.rivalNewsLog || []).slice(0, 6);
    var rnews = rlog.length ? '<div class="divider" style="margin:12px 0 10px"></div>' +
      '<div class="panel-title" style="margin:0 0 8px"><span class="t" style="font-size:13px">最近友商消息</span>' +
      '<span class="hint">频率可在设置页「玩法配置」调整</span></div>' +
      '<div>' + rlog.map(function (x) {
        return '<div class="news-item ' + (x.kind || x.k || '') + '"><span class="news-day">' + S.dateString(x.day).replace(/ 年 | 月 /g, '.').replace(' 日', '') + '</span>' + esc(x.text) + '</div>';
      }).join('') + '</div>' : '';
    // 对手动作应对卡（新增）：仅在「活的对手」开启时出现
    var resp = '';
    if (cpOn && S.rivalResponseActive && S.rivalResponseActive(st)) {
      var acts = S.rivalResponseList(st).slice(0, 3);
      if (acts.length) {
        var rc = D.RIVAL_RESPONSE || { prCost: 8e6, prDays: 30, prMult: 1.06, promoRate: 0.92, promoDays: 30, windowDays: 60 };
        resp = '<div class="rival-acts" id="rivalActs"><div class="panel-title" style="margin:0 0 8px"><span class="t" style="font-size:13px">对手动作 · 待应对</span>' +
          '<span class="hint">' + acts.length + ' 条 · ' + rc.windowDays + ' 天内有效</span></div>' +
          acts.map(function (a) {
            var info = S.rivalResponseInfo(st, a);
            var rp = info.rp, mine = info.mine;
            var lines = '';
            if (rp) lines += '<div class="rc-vs">对手：<b>' + esc(rp.name) + '</b> ¥' + comma(rp.price) + ' · 口碑 ' + Math.round(rp.rating || 60) + (info.bandName ? ' · ' + esc(info.bandName) + '价位' : '') + '</div>';
            if (mine) {
              lines += '<div class="rc-vs">你的' + (info.sameBand ? '同价位机型' : '在售主力（没有同价位机型）') + '：<b>' + esc(mine.name) + '</b> ¥' + comma(mine.price) + ' · 口碑 ' + Math.round(mine.rating || 0) +
                (rp ? '（价差 ' + (mine.price <= rp.price ? '低' : '高') + ' ¥' + comma(Math.abs(mine.price - rp.price)) + '）' : '') + '</div>';
            } else {
              lines += '<div class="rc-vs hint">你现在没有在售机型可以直接应对，只能投公关或忽略。</div>';
            }
            var boost = S.promoBoost(rc.promoRate);
            var marginNow = mine ? mine.price * S.channelRate(st) - (mine.unitCost || 0) : 0;
            var promoPrice = mine ? Math.max(199, Math.round(mine.price * rc.promoRate)) : 0;
            var marginAfter = mine ? promoPrice * S.channelRate(st) - (mine.unitCost || 0) : 0;
            var promoDisabled = !mine || !!mine.promo;
            var promoHint = !mine ? '没有在售机型' : mine.promo ? '「' + mine.name + '」已在促销中' :
              '「' + mine.name + '」降到 ¥' + comma(promoPrice) + '（9.2 折）' + rc.promoDays + ' 天，预计需求 ×' + boost.toFixed(2) + '，单台毛利 ¥' + comma(Math.round(marginNow)) + ' → ¥' + comma(Math.round(marginAfter));
            var prOn = (st.flags.prPush || 0) > 0;
            var prDisabled = prOn || st.cash < rc.prCost;
            var prHint = prOn ? '公关投放生效中（还剩 ' + st.flags.prPush + ' 天）' :
              '花 ' + m(rc.prCost) + '，' + rc.prDays + ' 天全系需求 +' + Math.round((rc.prMult - 1) * 100) + '%、品牌 +0.5' + (st.cash < rc.prCost ? '（现金不足）' : '');
            return '<div class="rival-card" data-act="' + esc(a.id) + '">' +
              '<div class="rc-head"><span class="tag bad">第 ' + a.day + ' 天</span><b>' + esc(a.text) + '</b></div>' +
              lines +
              '<div class="rc-hint">跟价：' + esc(promoHint) + '<br>公关：' + esc(prHint) + '</div>' +
              '<div class="row wrap" style="gap:6px;margin-top:8px">' +
                '<button class="btn small good" data-action="rival-defend" data-id="' + esc(a.id) + '" data-kind="promo"' + (promoDisabled ? ' disabled' : '') + '>跟价促销 9.2 折</button>' +
                '<button class="btn small" data-action="rival-defend" data-id="' + esc(a.id) + '" data-kind="pr"' + (prDisabled ? ' disabled' : '') + '>公关投放 ' + m(rc.prCost) + '</button>' +
                '<button class="btn small ghost" data-action="rival-defend" data-id="' + esc(a.id) + '" data-kind="dismiss">忽略</button>' +
              '</div>' +
            '</div>';
          }).join('') + '</div><div class="divider" style="margin:12px 0 10px"></div>';
      }
    }
    return '<div class="panel" id="intelPanel"><div class="panel-title"><span class="t">行业情报</span>' +
      '<span class="hint">' + (cpOn ? '对手的性格与动向 · 每 30 天更新' : '对手反制已关闭 · 只显示基本动向') + '</span></div>' +
      resp + (rows || '<div class="hint">暂无活跃对手。</div>') + rnews + '</div>';
  }

  /* ---------------- 研发 ---------------- */
  function techTreePanel() {
    if (!st || !simHas('techNodeState')) return '';
    if (simHas('techEnsure')) { try { S.techEnsure(st); } catch (e) {} }
    var tech = st.tech || { pts: 0, total: 0, unlocked: [] };
    var branches = D.TECH_BRANCHES || [];
    var html = branches.map(function (b) {
      var nodes = (D.TECH_TREE || []).filter(function (n) { return n.branch === b.id; });
      var doneN = 0;
      var inner = nodes.map(function (n) {
        var ns;
        try { ns = S.techNodeState(st, n); }
        catch (e) { ns = { unlocked: false, can: false, reason: '技术树尚未就绪' }; }
        if (ns.unlocked) doneN++;
        var foot;
        if (ns.unlocked) {
          foot = '<span class="tag good">✓ 已点亮</span>';
        } else if (ns.can) {
          foot = '<button class="btn small primary" data-action="tech-unlock" data-id="' + n.id + '">点亮 ' + n.cost + ' 点</button>';
        } else {
          foot = '<button class="btn small" disabled>点亮 ' + n.cost + ' 点</button>' +
            (ns.reason ? '<span class="hint">' + esc(ns.reason) + '</span>' : '');
        }
        return '<div class="tech-node' + (ns.unlocked ? ' done' : '') + '">' +
          '<div class="tech-head"><b>' + esc(n.name) + '</b>' +
            '<span class="tag">第 ' + n.tier + ' 层 · ' + n.year + ' 年</span></div>' +
          '<div class="hint">' + esc(n.desc || '') + '</div>' +
          '<div class="tech-foot">' + foot + '</div>' +
        '</div>';
      }).join('');
      return '<div class="region tech-branch"><div class="r-head">' +
        '<span class="r-name" style="color:' + (b.color || 'var(--accent)') + '">' + esc(b.name) + '</span>' +
        '<span class="tag">' + doneN + '/' + nodes.length + '</span></div>' + inner + '</div>';
    }).join('');
    return '<div class="panel" id="techTreePanel"><div class="panel-title"><span class="t">自研技术树</span>' +
      '<span class="hint">技术点 ' + (tech.pts || 0) + ' · 累计 ' + (tech.total || 0) + '（突破性研发成功 +3~5、失败 +1）</span></div>' +
      '<div class="grid g-2" style="gap:10px">' + html + '</div></div>';
  }

  function viewResearch() {
    var running = st.rd || [];
    // V3.17.12：实际研发花费 = 基础价 × 档位倍率 × 挑战（技术封锁）× 技术树研发成本折扣
    var rdCostMul = (st.rdCostMult || 1) * (1 + (simHas('techBonus') ? (S.techBonus(st, 'rdCost') || 0) : 0));
    var kinds = D.RD_KINDS.map(function (k) {
      var tiers = D.RD_TIERS.map(function (t) {
        var cost = Math.round(k.base * t.mult * rdCostMul);
        var can = st.cash >= cost;
        return '<button class="btn small" ' + (can ? '' : 'disabled') +
          ' data-action="research" data-kind="' + k.id + '" data-tier="' + t.id + '">' +
          t.name + ' ' + m(cost) + ' · ' + t.days + '天</button>';
      }).join('');
      return '<div class="region">' +
        '<div class="r-head"><span class="r-name">' + esc(k.name) + '</span><span class="tag">' + m(k.base) + ' 起</span></div>' +
        '<div class="r-sub">' + esc(k.desc) + '</div>' +
        '<div class="row wrap" style="gap:6px;margin-top:8px">' + tiers + '</div></div>';
    }).join('');

    var prog = running.length ? running.map(function (p) {
      var pct = Math.round((1 - p.left / p.total) * 100);
      return '<div class="product" style="margin-bottom:10px"><div class="product-top"><div class="product-name">' + esc(p.name) + '</div>' +
        '<div class="right"><div class="product-price">' + pct + '%</div><div class="hint">还剩 ' + p.left + ' 天</div></div></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div></div>';
    }).join('') : '<div class="hint">没有进行中的项目。</div>';

    var got = [];
    Object.keys(st.customParts || {}).forEach(function (k) {
      (st.customParts[k] || []).forEach(function (p) { if (p.breakthrough) got.push(p); });
    });
    var gotHtml = got.length ? got.map(function (p) {
      return '<div class="stat-line"><span class="lab">' + esc(p.name) + '</span><span class="val">' + p.year + ' 年</span></div>';
    }).join('') : '<div class="hint">还没有突破性成果。研发成功后会出现在这里，并进入立项的可选列表（带 ★）。</div>';

    return '<div class="grid" style="gap:16px">' +
      techTreePanel() +
      '<div class="panel"><div class="panel-title"><span class="t">研发中心</span><span class="hint">投入越大，越可能做出超越当代的零件</span></div>' +
        '<div class="grid g-3">' + kinds + '</div></div>' +
      '<div class="panel"><div class="panel-title"><span class="t">进行中</span><span class="hint">' + running.length + ' 个项目</span></div>' + prog + '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">突破性成果</span><span class="hint">可让综合分突破 100</span></div>' + gotHtml + '</div>' +
      patentPanel() +
    '</div>';
  }

  /* 专利战面板（V3.7.0）：突破性研发攒专利，够厚就能起诉竞品收钱 */
  function patentPanel() {
    var n = st.patents || 0;
    var def = S.patentDefense(st);
    var rows = st.competitors.filter(function (c) { return c.active; }).map(function (c) {
      var cd = (st.patentCd || {})[c.id] || 0;
      var cooling = cd > st.day;
      var winP = Math.round(Math.max(0.10, Math.min(0.90, 0.30 + (n - def) * 0.02)) * 100);
      var can = n >= 5 && !cooling && st.cash >= 3e7;
      return '<div class="stat-line"><span class="lab">' + esc(c.name) +
        ' <span class="hint">壁垒 ' + def + ' · 预估胜率 ' + winP + '%</span></span>' +
        '<span class="val">' + (cooling ? '<span class="hint">审理中 ' + (cd - st.day) + ' 天</span>' :
          '<button class="btn small" ' + (can ? '' : 'disabled') +
          ' data-action="sue" data-id="' + c.id + '">起诉 3000 万</button>') + '</span></div>';
    }).join('');
    return '<div class="panel" id="patentPanel"><div class="panel-title"><span class="t">专利战</span>' +
      '<span class="hint">突破性研发顺便攒专利</span></div>' +
      '<div class="stat-list">' +
      statLine('你的专利池', n + ' 件', n >= 5 ? 'good' : 'warn') +
      statLine('竞品专利壁垒', def + ' 件（随年份变厚）', '') +
      statLine('起诉成本', '3000 万 / 案 · 冷却 240 天', '') +
      '</div>' +
      (n < 5 ? '<div class="hint" style="margin-top:6px">专利不足 5 件不能起诉——先做突破性研发攒专利。</div>' : '') +
      (rows ? '<div class="divider" style="margin:10px 0"></div>' + rows : '') +
      '<div class="hint" style="margin-top:6px">胜率 10%~90%，随专利差扩大；胜诉获赔并削弱对方，败诉共花 4000 万。被大厂起诉时，专利够厚可在事件里「反诉」。</div></div>';
  }

  /* ---------------- 机型 ---------------- */
  var lineupFilter = 'all';
  var lineupSort = 'date';

  function catOf(p) {
    if (p.form === 'tablet') return 'tablet';
    if (p.form === 'fold') return 'foldbig';
    if (p.form === 'flip') return 'foldsmall';
    if (p.form === 'wide') return 'foldwide';
    var inch = (p.specs && p.specs.scr) ? p.specs.scr.inch : 6;
    return inch >= 6.5 ? 'big' : 'small';
  }
  function catName(c) {
    return { tablet: '平板', foldbig: '大折叠', foldsmall: '小折叠', foldwide: '阔折叠', big: '大直板', small: '小直板' }[c] || '手机';
  }

  function viewLineup() {
    var all = st.products.filter(function (p) { return !p.discontinued; });
    var list = all.filter(function (p) {
      if (lineupFilter === 'all') return true;
      if (lineupFilter === 'phone') return catOf(p) !== 'tablet';
      return catOf(p) === lineupFilter;
    });
    list.sort(function (a, b) {
      if (lineupSort === 'name') return String(a.name).localeCompare(String(b.name), 'zh');
      if (lineupSort === 'price') return b.price - a.price;
      if (lineupSort === 'sales') return (b.lastSales || 0) - (a.lastSales || 0);
      return b.launchDay - a.launchDay;
    });

    var totalDaily = all.reduce(function (a, p) { return a + (p.lastSales || 0); }, 0);
    var totalStock = all.reduce(function (a, p) { return a + (p.stock || 0); }, 0);

    var tabs = [
      ['all', '全部'], ['phone', '手机'], ['tablet', '平板'],
      ['foldbig', '大折叠'], ['foldsmall', '小折叠'], ['foldwide', '阔折叠'],
      ['big', '大直板'], ['small', '小直板']
    ].map(function (t) {
      return '<button class="btn small ' + (lineupFilter === t[0] ? 'primary' : '') + '" data-action="lineup-filter" data-id="' + t[0] + '">' + t[1] + '</button>';
    }).join('');

    var sorts = [['date', '发布时间'], ['name', '名称'], ['price', '价格'], ['sales', '日销']].map(function (s) {
      return '<option value="' + s[0] + '"' + (lineupSort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>';
    }).join('');

    var rows = list.map(function (p) {
      var margin = netUnitPrice(p) - p.unitCost;
      var cat = catOf(p);
      var brand = p.brandId === 'main' ? st.brandName : S.brandLabel(st, p.brandId);
      var promoLeft = p.promo ? Math.max(0, p.promo.untilDay - st.day) : 0;   // 促销倒计时（V3.5.0）
      var accNames = (p.accIds || []).map(function (aid) {
        var a = D.ACCESSORIES.filter(function (x) { return x.id === aid; })[0];
        return a ? a.name : aid;
      });
      return '<tr class="' + (p.brandId !== 'main' ? 'me' : '') + '">' +
        '<td><div style="font-weight:600">' +
            (p.spec && p.spec.color ? '<span class="sku-color-dot" style="background:' + p.spec.color + '"></span>' : '') +
            esc(p.name) +
            (p.promo ? ' <span class="tag warn promo-tag">促销 剩 ' + promoLeft + ' 天</span>' : '') + '</div>' +
          '<div class="hint" style="font-size:11px">' + esc(p.specName) + '</div>' +
          '<div class="hint" style="font-size:11px">' + esc(brand) + ' · ' + catName(cat) +
            (p.skus && p.skus.length > 1 ? ' · ' + p.skus.length + ' 个版本' : '') +
            (accNames.length ? ' · 配件：' + esc(accNames.join(' + ')) : '') + '</div></td>' +
        '<td class="num">¥' + comma(p.price) +
          (p.promo ? '<div class="hint promo-left" style="font-size:10px">促销价 · ' +
            Math.round(p.promo.rate * 10) + ' 折</div>' : '') +
          (p.skus && p.skus.length > 1 ? '<div class="hint" style="font-size:10px">起</div>' : '') + '</td>' +
        '<td class="num">' + comma(p.lastSales || 0) + '</td>' +
        '<td class="num">' + comma(p.stock || 0) + '</td>' +
        '<td class="num" style="white-space:nowrap">' + (p.thickness || 0) + 'mm · ' + (p.weight || 0) + 'g</td>' +
        '<td class="num">' + Math.round(p.rating) + '</td>' +
        '<td class="num ' + (margin < 0 ? 'bad' : '') + '">' + (margin < 0 ? '-' : '') + '¥' + comma(Math.abs(margin)) + '</td>' +
        '<td class="num">×' + (p.prodShare === undefined ? 1 : p.prodShare) + '</td>' +
        '<td class="right" style="white-space:nowrap">' +
          '<button class="btn small" data-action="detail" data-id="' + p.id + '">详情</button> ' +
          '<button class="btn small" data-action="price" data-id="' + p.id + '">调价</button> ' +
          '<button class="btn small" data-action="prod" data-id="' + p.id + '">产量</button> ' +
          '<button class="btn small good" data-action="stockpile" data-id="' + p.id + '">备货</button> ' +
          (p.promo
            ? '<button class="btn small warn promo-cancel-btn" data-action="promo-cancel" data-id="' + p.id + '">取消促销</button> '
            : '<button class="btn small promo-btn" data-action="promo" data-id="' + p.id + '">促销</button> ') +
          '<button class="btn small" data-action="refit" data-id="' + p.id + '">改配置</button> ' +
          '<button class="btn small danger" data-action="kill" data-id="' + p.id + '">停产</button>' +
        '</td></tr>';
    }).join('');

    return '<div class="grid" style="gap:16px">' +
      '<div class="panel">' +
        '<div class="panel-title"><span class="t">机型管理</span><span class="hint">在售 ' + all.length + ' 款 · 日销 ' + comma(totalDaily) + ' · 库存 ' + comma(totalStock) + '</span></div>' +
        '<div class="row wrap" style="gap:8px;margin-bottom:12px">' + tabs +
          '<span class="spacer" style="flex:1"></span>' +
          '<select id="lineupSort" class="pace-select">' + sorts + '</select>' +
        '</div>' +
        (list.length
          ? '<table class="tbl"><thead><tr><th>机型</th><th class="num">价格</th><th class="num">日销</th><th class="num">库存</th><th class="num">尺寸</th><th class="num">口碑</th><th class="num">单台毛利</th><th class="num">产量</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>'
          : '<div class="hint" style="padding:16px 0">这个分类下没有在售机型。</div>') +
      '</div>' +
    '</div>';
  }

  /* ---------------- 关于（V3.10.4：游戏内「关于」与首页右上角「关于」共用同一份内容） ---------------- */
  function aboutHTML() {
    var log = D.CHANGELOG.map(function (c, i) {
      return '<div style="border-left:2px solid ' + (i === 0 ? 'var(--accent)' : 'var(--line-2)') + ';padding:2px 0 2px 12px;margin-bottom:16px">' +
        '<div class="row" style="gap:8px;align-items:baseline"><b>' + c.v + '</b>' +
        '<span class="hint" style="font-family:var(--mono)">' + c.date + ' ' + c.time + '</span></div>' +
        '<ul style="margin:6px 0 0;padding-left:18px;color:var(--dim);font-size:12.5px;line-height:1.8">' +
        c.items.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') +
        '</ul></div>';
    }).join('');

    return '<div class="grid g-2 about-page" style="align-items:start">' +
      '<div class="about-col">' +
        '<div class="panel"><div class="panel-title"><span class="t">关于</span><span class="hint">' + D.VERSION + '</span></div>' +
          '<p class="muted">《手机时代》是一款关于亚洲手机行业的单机模拟经营游戏。从 2010 年的一间办公室开始，设计、定价、量产、铺渠道，每一步都会被真实的市场模型检验。</p>' +
          '<div class="stat-list" style="margin-top:12px">' +
            statLine('版本', D.VERSION, 'good') +
            statLine('作者', D.AUTHOR, '') +
            statLine('当前存档种子', st ? String(st.seed) : '—', '') +
          '</div>' +
          '<div class="divider" style="margin:14px 0"></div>' +
          '<p class="muted">全网账号：<b>xy / 小严23</b></p>' +
          '<p class="hint">游戏内所有厂商与事件均为游戏化演绎，不是市场预测。</p>' +
        '</div>' +
        '<div class="panel"><div class="panel-title"><span class="t">联系我</span><span class="hint">B 站 · 小严23</span></div>' +
          '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
        '</div>' +
      '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">更新日志</span><span class="hint">最新在上</span></div>' + log + '</div>' +
    '</div>';
  }
  function viewAbout() { return aboutHTML(); }

  /* 首页右上角「关于」：全屏玻璃浮层，内容直接复用 aboutHTML() */
  function openHomeAbout() {
    var ov = $('aboutScreen'), v = $('aboutView');
    if (!ov || !v) return;
    v.innerHTML = aboutHTML();
    ov.hidden = false;
    ov.scrollTop = 0;
    document.body.classList.add('about-open');
  }
  function closeHomeAbout() {
    var ov = $('aboutScreen');
    if (!ov || ov.hidden) return;
    ov.hidden = true;
    document.body.classList.remove('about-open');
  }

  /* ---------------- 品牌 ---------------- */
  function ipoPanel() {
    if (!st || !simHas('ipoCheck')) return '';
    if (st.ipo) {
      var p = st.ipo;
      var annRev = simHas('annualRevenue') ? S.annualRevenue(st) : 0;
      var peTxt = annRev > 0 ? (p.marketCap / annRev).toFixed(1) + 'x（市值/年营收）' : '—';
      var lockLeft = Math.max(0, (p.lockUntil || 0) - st.day);
      var cd = D.IPO_CFG ? D.IPO_CFG.seasonedCd : 180;
      var seasonedWait = cd - (st.day - (p.seasonedDay || -999));
      var seasonBtn;
      if (seasonedWait <= 0) {
        seasonBtn = '<button class="btn small primary" data-action="ipo-seasoned">定向增发（预计募资约 ' + m(p.marketCap * 0.1) + '）</button>';
      } else {
        seasonBtn = '<button class="btn small" disabled>定向增发冷却中（还需 ' + Math.ceil(seasonedWait) + ' 天）</button>';
      }
      return '<div class="panel" id="ipoPanel"><div class="panel-title"><span class="t">资本市场 · IPO 与市值</span>' +
        '<span class="hint">' + esc(p.exchangeName) + ' · ' + esc(p.code || '') + '</span></div>' +
        '<div class="stat-list">' +
          statLine('发行价 / 现价', '¥' + p.offerPrice.toFixed(2) + ' / ¥' + p.price.toFixed(2), p.price >= p.offerPrice ? 'good' : 'bad') +
          statLine('总市值', m(p.marketCap), 'good') +
          statLine('发行募资净额', m(p.net || 0) + '（费用 ' + m(p.fee || 0) + '）', '') +
          statLine('市值 / 年营收', peTxt, '') +
          statLine('发行后总股本', (p.shares / 1e8).toFixed(2) + ' 亿股', '') +
          statLine('锁定期剩余', lockLeft + ' 天', lockLeft > 0 ? 'warn' : '') +
        '</div>' +
        '<div class="chart-box" style="margin-top:12px"><canvas id="ipoChart"></canvas></div>' +
        '<div class="row wrap" style="gap:8px;margin-top:10px">' + seasonBtn +
          '<span class="hint" style="align-self:center">增发后股本扩大约 10%，股价短期承压；每 ' + cd + ' 天最多一次。</span></div>' +
      '</div>';
    }

    var val = simHas('valuation') ? S.valuation(st) : 0;
    var exCards = (D.IPOS || []).map(function (ex) {
      var chk = S.ipoCheck(st, ex.id) || { ok: false, msg: '' };
      var est = null;
      if (simHas('ipoEstimate')) { try { est = S.ipoEstimate(st, ex.id); } catch (e) { est = null; } }
      var estRows = est ? (
        statLine('预估发行价', '¥' + est.offerPrice.toFixed(2) + ' / 股', '') +
        statLine('预估募资净额', m(est.net), 'good') +
        statLine('发行后总市值', m(est.marketCap), '')
      ) : '';
      return '<div class="region">' +
        '<div class="r-head"><span class="r-name">' + esc(ex.name) + '</span>' +
          '<span class="tag">PE ' + ex.pe + 'x</span></div>' +
        '<div class="r-sub">' + esc(ex.desc || '') + '</div>' +
        '<div class="stat-list" style="margin-top:8px">' +
          statLine('年营收门槛', m(ex.revMin), '') +
          statLine('品牌值门槛', String(ex.brandMin), '') +
          statLine('最早上市年份', String(ex.minYear) + ' 年', '') +
          estRows +
          statLine('发行费率', (ex.feeRate * 100).toFixed(0) + '%', '') +
        '</div>' +
        '<div class="row wrap" style="gap:8px;margin-top:10px;align-items:center">' +
          '<button class="btn small primary" data-action="ipo-list" data-id="' + ex.id + '"' + (chk.ok ? '' : ' disabled') + '>在' + esc(ex.name) + '上市</button>' +
          (chk.ok ? '' : '<span class="hint">' + esc(chk.msg || '暂不满足上市条件') + '</span>') +
        '</div>' +
      '</div>';
    }).join('');

    return '<div class="panel" id="ipoPanel"><div class="panel-title"><span class="t">资本市场 · IPO 与市值</span>' +
      '<span class="hint">当前估值 ' + m(val) + '</span></div>' +
      '<div class="hint" style="margin-bottom:10px">达到营收、品牌与年份门槛后可选择交易所上市；发行募资净额到账，上市后股价按季度业绩、行业波动与市场情绪变化，并可定向增发。</div>' +
      '<div class="grid g-3" style="gap:10px">' + exCards + '</div>' +
    '</div>';
  }

  function viewBrand() {
    var subs = st.subBrands || [];
    var all = st.products.filter(function (p) { return p.active && !p.discontinued; });
    function countOf(id) { return all.filter(function (p) { return (p.brandId || 'main') === id; }).length; }

    var main = '<div class="product" style="border-color:var(--line-2)">' +
      '<div class="product-top"><div>' +
        '<div class="product-name">' + esc(st.brandName) + ' <span class="tag">主品牌</span></div>' +
        '<div class="hint">' + esc(st.style ? st.style.name : '') + ' · 在售 ' + countOf('main') + ' 款</div>' +
      '</div><div class="right"><div class="product-price">' + st.brand.toFixed(0) + '</div><div class="hint">品牌值</div></div></div>' +
      '<div class="bars">' + bar('认知', st.brand / 100, Math.round(st.brand)) + '</div>' +
      (st.style ? '<div class="hint">' + esc(st.style.desc) + '</div>' : '') +
    '</div>';

    var subCards = subs.map(function (sb) {
      var tpl = D.SUBBRANDS.filter(function (t) { return t.id === sb.tplId; })[0] || { desc: '' };
      var indepLv = sb.indep || 0;
      var indepTags = '<span class="tag good">独立化 Lv.' + indepLv + '</span>' +
        (sb.spunOff ? '<span class="tag good">已分拆融资</span>' : '');
      var indepBlock = '';
      if (indepLv < 4) {
        var def = (D.SUB_INDEP || [])[indepLv];
        var canUp = simHas('canUpgradeIndep') ? S.canUpgradeIndep(st, sb.id) : { ok: false, msg: '独立化尚未开放' };
        if (def) {
          indepBlock = '<div class="indep-box">' +
            '<div class="hint">' + esc(def.desc || '') + '</div>' +
            '<div class="row wrap" style="gap:8px;margin-top:6px;align-items:center">' +
              '<button class="btn small' + (canUp.ok ? ' primary' : '') + '" data-action="up-indep" data-id="' + sb.id + '"' + (canUp.ok ? '' : ' disabled') + '>' +
                '独立化 Lv.' + def.lv + '「' + esc(def.name) + '」（' + m(def.cost) + '）</button>' +
              (canUp.ok ? '' : '<span class="hint">' + esc(canUp.msg || '') + '</span>') +
            '</div></div>';
        }
      } else if (!sb.spunOff) {
        var fin = simHas('subBrandFinance') ? S.subBrandFinance(st, sb.id) : { revAnnual: 0, valuation: 0 };
        var canSpin = simHas('canSpinOff') ? S.canSpinOff(st, sb.id) : { ok: false, msg: '分拆尚未开放' };
        indepBlock = '<div class="indep-box">' +
          '<div class="hint">独立化已满级，可分拆独立融资：估算年化营收 ' + m(fin.revAnnual || 0) +
            '，分拆估值约 <b>' + m(fin.valuation || 0) + '</b>（仍纳入合并报表）。</div>' +
          '<div class="row wrap" style="gap:8px;margin-top:6px;align-items:center">' +
            '<button class="btn small primary" data-action="spin-sub" data-id="' + sb.id + '"' + (canSpin.ok ? '' : ' disabled') + '>' +
              '分拆独立融资（估值 ' + m(fin.valuation || 0) + '）</button>' +
            (canSpin.ok ? '' : '<span class="hint">' + esc(canSpin.msg || '') + '</span>') +
          '</div></div>';
      } else {
        indepBlock = '<div class="indep-box"><div class="hint">已完成分拆独立融资，一次性回笼 <b>' + m(sb.spunOffCash || 0) + '</b>，仍纳入合并报表。</div></div>';
      }
      return '<div class="product" style="border-color:#2a4a3a">' +
        '<div class="product-top"><div>' +
          '<div class="product-name">' + esc(sb.name) + ' <span class="tag good">子品牌</span></div>' +
          '<div class="hint">' + esc(tpl.desc || '') + '</div>' +
        '</div><div class="right"><div class="product-price">' + sb.brand.toFixed(0) + '</div><div class="hint">品牌值</div></div></div>' +
        '<div class="bars">' + bar('认知', sb.brand / 100, Math.round(sb.brand)) + '</div>' +
        '<div class="row wrap" style="gap:6px"><span class="tag">在售 ' + countOf(sb.id) + ' 款</span>' +
        (sb.overseas ? '<span class="tag warn">只做海外</span>' : '') +
        indepTags +
        '<span class="tag">价位上限 ¥' + comma(S.refPrice(st.year) * sb.priceCap) + '</span></div>' +
        '<div class="row wrap" style="gap:6px;margin-top:6px">' +
        '<span class="tag good">研发 Lv.' + (sb.rdLevel || 0) + '</span>' +
        '<button class="btn small" data-action="up-sub" data-id="' + sb.id + '">升级研发（' + m(1.2e8 * ((sb.rdLevel || 0) + 1)) + '）</button>' +
        '</div>' +
        indepBlock +
      '</div>';
    }).join('');

    var tplCards = D.SUBBRANDS.map(function (t) {
      var chk = S.canCreateSubBrand(st, t.id);
      return '<div class="region">' +
        '<div class="r-head"><span class="r-name">' + esc(t.name) + '</span><span class="tag">' + m(t.cost) + '</span></div>' +
        '<div class="r-sub">' + esc(t.desc) + '</div>' +
        '<div class="stat-list">' + statLine('品牌起点', t.brandStart, '') + statLine('增长倍率', '×' + t.growth.toFixed(2), '') +
        statLine('价位上限', '¥' + comma(S.refPrice(st.year) * t.priceCap), '') +
        (t.overseas ? statLine('销售范围', '仅海外', 'warn') : '') + '</div>' +
        '<button class="btn small" ' + (chk.ok ? '' : 'disabled') + ' data-action="create-sub" data-tpl="' + t.id + '">创建子品牌</button>' +
        (chk.ok ? '' : '<div class="hint">' + esc(chk.msg) + '</div>') +
      '</div>';
    }).join('');

    return '<div class="grid" style="gap:16px">' +
      ipoPanel() +
      '<div class="panel"><div class="panel-title"><span class="t">主品牌</span><span class="hint">' + esc(st.style ? st.style.name : '') + '</span></div>' + main + '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">子品牌</span><span class="hint">' + subs.length + ' / 3</span></div>' +
        (subs.length ? '<div class="grid g-3">' + subCards + '</div>' : '<div class="hint" style="padding:10px 0">还没有子品牌。子品牌有独立的品牌值，可以用更低的定位去打性价比市场，不会拉低主品牌调性。</div>') +
      '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">创建子品牌</span><span class="hint">需要主品牌值达标，并支付一次性费用</span></div>' +
        '<div class="grid g-3">' + tplCards + '</div>' +
        '<div class="hint" style="margin-top:10px">创建后可在上方卡片推进「独立化 Lv.1–4」，让子品牌逐步脱离主品牌调性、渠道与品牌体系。</div>' +
      '</div>' +
      tradeinPanelHtml() +
      seriesPanelHtml() +
    '</div>';
  }

  /* ---------------- 体验与评论 ---------------- */
  var RV_GOOD = [
    '用了两周，续航比想象中好，一天一充够了',
    '这个价位能买到这样的屏幕，值',
    '拍照直出很讨喜，随手拍都好看',
    '系统挺干净，没有乱七八糟的广告',
    '手感不错，重量控制得住',
    '给家里老人买的，说很好用',
    '信号比我上一台强不少',
    '屏幕看着舒服，晚上不刺眼',
    '充电很快，二十分钟就一半了',
    '这个价格买到旗舰芯片，真香'
  ];
  var RV_MID = [
    '整体还行，就是有点重',
    '性能没问题，发热控制一般',
    '外观好看，但系统有些小 bug',
    '信号偶尔会掉，希望后续更新修复',
    '性价比可以，就是充电速度一般',
    '拍照白天不错，晚上一般',
    '音量偏小，外放一般',
    '系统更新之后好了一些'
  ];
  var RV_BAD = [
    '发热严重，玩一会就烫手',
    '用了一个月就卡了，失望',
    '屏幕有绿边，售后推来推去',
    '电池掉得太快，一天两充',
    '系统广告太多，体验差',
    '更新之后更卡了，劝退',
    '拍照偏色严重，不如上一代',
    '信号差到打电话都断'
  ];

  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function productComments(p) {
    var h = hashStr(String(p.id || p.name));
    var r = Math.max(0, Math.min(100, p.rating || 60));
    // 好评率随评分走：60 分约 27%，75 分约 54%，90 分约 81%
    var goodPct = Math.max(4, Math.min(95, (r - 45) * 1.8));
    var badPct = Math.max(2, Math.min(55, (100 - r) * 0.9));
    var n = 5;
    var goodN = Math.round(n * goodPct / 100);
    var badN = Math.round(n * badPct / 100);
    var midN = Math.max(0, n - goodN - badN);
    var kinds = [];
    for (var g = 0; g < goodN; g++) kinds.push('good');
    for (var m = 0; m < midN; m++) kinds.push('mid');
    for (var b = 0; b < badN; b++) kinds.push('bad');
    var out = kinds.map(function (kind, i) {
      var seed = (h + i * 977 + (kind === 'good' ? 11 : kind === 'bad' ? 29 : 47)) % 100000;
      var pool = kind === 'good' ? RV_GOOD : kind === 'bad' ? RV_BAD : RV_MID;
      return { kind: kind, text: pool[seed % pool.length] };
    });
    if (p.flawNotes && p.flawNotes.length && r < 74) {
      var bi = -1;
      out.forEach(function (c, i) { if (c.kind === 'bad') bi = i; });
      if (bi >= 0) out[bi] = { kind: 'bad', text: p.flawNotes[0] + '，这点比较劝退' };
    }
    return out;
  }

  function viewReviews() {
    var active = st.products.filter(function (p) { return p.active && !p.discontinued; })
      .sort(function (a, b) { return b.launchDay - a.launchDay; });
    if (!active.length) {
      return '<div class="panel"><div class="panel-title"><span class="t">体验与评论</span></div>' +
        '<div class="hint" style="padding:20px 0">还没有在售机型，也就没人评价你。先发布一款。</div></div>';
    }
    var avg = active.reduce(function (a, p) { return a + p.rating; }, 0) / active.length;
    var good = Math.round(avg * 0.86);
    var bad = Math.max(2, Math.round((100 - avg) * 0.55));
    var mid = Math.max(0, 100 - good - bad);

    var cards = active.map(function (p) {
      var cm = productComments(p);
      var stars = (p.rating / 20).toFixed(1);
      return '<div class="product" style="margin-bottom:12px">' +
        '<div class="product-top"><div><div class="product-name">' + esc(p.name) + '</div>' +
        '<div class="hint">' + esc(p.specName) + '</div></div>' +
        '<div class="right"><div class="product-price">' + stars + ' 星</div>' +
        '<div class="hint">' + Math.round(p.rating) + ' 分 · 媒体 ' + (p.mediaScore || 0).toFixed(1) + '</div></div></div>' +
        '<div class="grid" style="gap:6px;margin-top:8px">' + cm.map(function (c) {
          var cls = c.kind === 'good' ? 'good' : c.kind === 'bad' ? 'bad' : 'warn';
          return '<div class="row" style="gap:8px;align-items:flex-start">' +
            '<span class="tag ' + cls + '">' + (c.kind === 'good' ? '好评' : c.kind === 'bad' ? '差评' : '中评') + '</span>' +
            '<span class="hint" style="flex:1">' + esc(c.text) + '</span></div>';
        }).join('') + '</div></div>';
    }).join('');

    var media = active.slice(0, 3).map(function (p) {
      return '<div class="stat-line"><span class="lab">' + esc(p.name) + '</span><span class="val">' +
        (p.mediaScore || 0).toFixed(1) + ' / 10</span></div>';
    }).join('');

    return '<div class="grid" style="gap:16px">' +
      '<div class="kpis">' +
        '<div class="kpi"><div class="k">综合满意度</div><div class="v">' + Math.round(avg) + '%</div><div class="s">' + (avg >= 85 ? '口碑很好' : avg >= 70 ? '中规中矩' : '需要重视') + '</div></div>' +
        '<div class="kpi"><div class="k">好评</div><div class="v">' + good + '%</div><div class="s">来自 ' + active.length + ' 款在售</div></div>' +
        '<div class="kpi"><div class="k">中评</div><div class="v">' + mid + '%</div><div class="s">可争取</div></div>' +
        '<div class="kpi"><div class="k">差评</div><div class="v">' + bad + '%</div><div class="s">' + (bad > 15 ? '会把新用户吓跑' : '可控') + '</div></div>' +
      '</div>' +
      '<div class="grid g-2" style="align-items:start">' +
        '<div class="panel"><div class="panel-title"><span class="t">用户评价</span><span class="hint">按发布时间排</span></div>' + cards + '</div>' +
        '<div class="panel"><div class="panel-title"><span class="t">媒体评分</span><span class="hint">最近发布的机型</span></div>' + media +
          '<div class="divider" style="margin:12px 0"></div>' +
          '<div class="hint">媒体分在发布那一刻定下来，之后不会变；用户评分会随口碑和降价浮动。</div></div>' +
        '<div class="panel" style="grid-column:1 / -1"><div class="panel-title"><span class="t">谁在买</span><span class="hint">按机型定位估算，不是精确数据</span></div>' +
          active.slice(0, 3).map(function (p) {
            var age = p.price > 4000 ? '25–35 岁 · 一线城市' : p.price > 2000 ? '18–30 岁 · 学生与白领' : '35 岁以上 · 三四线';
            var focus = (p.specs && p.specs.camScore > 88) ? '最在意影像' : p.price < 1500 ? '最在意价格' : '最在意流畅度';
            var tone = p.rating >= 82 ? 'good' : p.rating >= 70 ? 'warn' : 'bad';
            return '<div class="stat-line"><span class="lab">' + esc(p.name) + '</span>' +
              '<span class="val">' + age + ' · ' + focus + ' · <span class="tag ' + tone + '">' + Math.round(p.rating) + ' 分</span></span></div>';
          }).join('') +
          '<div class="divider" style="margin:12px 0"></div>' +
          '<div class="hint">口碑来自三处：机器本身的短板（发热、续航、重量）、定价是否厚道、以及售后是否省心。降价能短期拉分，但压不住差评里提到的硬伤。</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* ---------------- 顾问 ---------------- */
  function bandSnapshot(price) {
    var eraMax = S.eraMaxRaw(st.year);
    var band = S.bandOf(price, st.year);
    var peers = [];
    st.competitors.forEach(function (c) {
      if (!c.active) return;
      c.phones.forEach(function (cp) {
        if (S.bandOf(cp.price, st.year).id !== band.id) return;
        peers.push({ name: c.name + ' ' + cp.name, price: cp.price, spec: cp.rawScore / eraMax, brand: c.aware, rating: cp.rating });
      });
    });
    var avgPrice = peers.length ? peers.reduce(function (a, p) { return a + p.price; }, 0) / peers.length : 0;
    var avgSpec = peers.length ? peers.reduce(function (a, p) { return a + p.spec; }, 0) / peers.length : 0;
    peers.sort(function (a, b) { return b.spec - a.spec; });
    return { band: band, peers: peers, avgPrice: avgPrice, avgSpec: avgSpec };
  }

  function netUnitPrice(p) {
    // 渠道结算比例：线上直营几乎不打折，线下要给经销商让利，全渠道居中
    var cid = st.channel;
    if (typeof cid === 'object' && cid) cid = cid.id;
    var rate = cid === 'offline' ? 0.80 : cid === 'omni' ? 0.88 : 0.96;
    return p.price * rate;
  }

  function buildAdvice() {
    var out = [];
    var active = st.products.filter(function (p) { return p.active && !p.discontinued; });
    var eraMax = S.eraMaxRaw(st.year);
    var dailySales = active.reduce(function (a, p) { return a + (p.lastSales || 0); }, 0);
    var bands = S.bands(st.year);

    function add(w, tone, t, b) { out.push({ w: w, tone: tone, t: t, b: b }); }

    if (!active.length) {
      add(120, 'warn', '先立项，别空转',
        '账上 ' + m(st.cash) + '，固定开支一天 ' + m(S.fixedOpex(st)) + '。' + st.year + ' 年入门机在 ¥' + comma(bands[0].max) +
        ' 以内，中高端到 ¥' + comma(bands[2].max) + '。先做一台能打的，再谈其他。');
      return out;
    }

    active.forEach(function (p) {
      var snap = bandSnapshot(p.price);
      var specN = p.rawScore / eraMax;
      var net = netUnitPrice(p);
      var margin = net - p.unitCost;
      var marginPct = net > 0 ? margin / net : 0;
      var med = snap.avgPrice;
      var gap = med > 0 ? (p.price - med) / med : 0;
      var cheaperStronger = snap.peers.filter(function (x) { return x.price < p.price * 0.98 && x.spec > specN; }).length;
      var myBrand = S.brandValue(st, p.brandId);

      if (margin < 0) {
        add(96, 'bad', '「' + p.name + '」每卖一台亏 ¥' + comma(-margin),
          '售价 ¥' + comma(p.price) + '，物料 ¥' + comma(p.unitCost) + '，扣掉渠道后到手 ¥' + comma(Math.round(net)) +
          '。卖得越多亏得越多，先调价或者直接停产。');
      } else if (marginPct < 0.08) {
        add(62, 'warn', '「' + p.name + '」毛利只有 ' + Math.round(marginPct * 100) + '%',
          '一台赚 ¥' + comma(margin) + '，扣掉营销和固定开支基本白干。要么提价，要么换更便宜的物料。');
      }

      if (gap > 0.12) {
        add(76, 'warn', '「' + p.name + '」比同价位均价高 ' + Math.round(gap * 100) + '%',
          '这个价位段均价 ¥' + comma(med) + '，你卖 ¥' + comma(p.price) + '。品牌值 ' + Math.round(myBrand) +
          ' 撑不起这个溢价——要么降价，要么把卖点做窄。');
      } else if (cheaperStronger >= 2) {
        add(72, 'warn', '有 ' + cheaperStronger + ' 款比「' + p.name + '」更便宜还更强',
          '同段均价 ¥' + comma(med) + '，你的性能分 ' + Math.round(specN * 100) + '、价格 ¥' + comma(p.price) + '。这个位置很难受。');
      } else if (cheaperStronger === 0) {
        add(38, 'good', '「' + p.name + '」在同价位站得住',
          '性能分 ' + Math.round(specN * 100) + '，同段均价 ¥' + comma(med) + '。剩下的就是声量和产能。');
      }

      if (p.overPrice > 0) {
        var sb = S.subBrand(st, p.brandId);
        add(66, 'warn', '「' + p.name + '」卖超了品牌定位',
          '「' + (sb ? sb.name : '') + '」的价格带在 ¥' + comma(S.refPrice(st.year) * (sb ? sb.priceCap : 1)) +
          ' 以内，你卖到 ¥' + comma(p.price) + '。能卖，但消费者会觉得「你凭什么」，销量和口碑都在打折。');
      }

      if (p.stockoutDays > 2) {
        add(92, 'bad', '「' + p.name + '」连续缺货 ' + p.stockoutDays + ' 天',
          '大概漏了 ' + un(p.lostSales || 0) + ' 台。产能 ' + comma(st.capacity) + ' 台/天，预测需求 ' + comma(S.forecastProduction(st)) +
          ' 台/天。扩产按 1500 元/(台·天) 算，到货还要等。');
      } else if (p.lastSales > 0 && p.stock / p.lastSales > 45) {
        add(56, 'warn', '「' + p.name + '」库存压了 ' + Math.round(p.stock / p.lastSales) + ' 天',
          '仓里 ' + un(p.stock) + ' 台，按现在日销要卖一个半月。压货的资金成本比你想的贵，考虑降一批价清掉。');
      }
    });

    var interest = (st.debt || 0) * (st.debtRate || 0.11) / 365;
    var burn = S.fixedOpex(st) + st.marketing.daily + interest;
    var runway = burn > 0 ? Math.round(st.cash / burn) : 999;
    if (st.cash < 0) {
      add(110, 'bad', '现金已经为负', '账上 ' + m(st.cash) + '，靠授信和贷款撑着。先看哪款机在亏钱，该停就停。');
    } else if (runway < 90) {
      add(86, 'warn', '现金只够 ' + runway + ' 天',
        '每天净支出 ' + m(burn) + '。要么把毛利做正，要么去贷款，年化 ' + Math.round((st.debtRate || 0.11) * 100) + '%。');
    }
    if ((st.debt || 0) > S.loanLimit(st) * 0.7) {
      add(58, 'warn', '负债已经用掉授信的 ' + Math.round(st.debt / S.loanLimit(st) * 100) + '%',
        '欠 ' + m(st.debt) + '，一年利息大约 ' + m(st.debt * (st.debtRate || 0.11)) + '。再借的空间不多了。');
    }

    if (st.brand < 25 && st.marketing.daily < 2e5 && dailySales > 0) {
      add(48, 'warn', '品牌值只有 ' + Math.round(st.brand),
        '日销 ' + comma(dailySales) + ' 台在跑，但很多人根本不认识你。每天 20 万以上的持续投放才会明显改变认知。');
    }

    var old = active.filter(function (p) { return p.age > 240; }).sort(function (a, b) { return b.age - a.age; })[0];
    if (old) {
      add(44, '', '「' + old.name + '」已经上市 ' + old.age + ' 天',
        '热度基本走完了。要么降价续命，要么准备换代——同价位的新机每三个月就换一批。');
    }

    // 价位段覆盖
    if (active.length) {
      var bd = S.bands(st.year);
      var covered = {};
      active.forEach(function (p) { covered[S.bandOf(p.price, st.year).id] = true; });
      var missing = bd.filter(function (b) { return !covered[b.id]; });
      if (missing.length) {
        add(64, '', '还有 ' + missing.length + ' 个价位段是空的',
          '你现在覆盖了 ' + (bd.length - missing.length) + '/' + bd.length + ' 个价位段，' +
          missing.map(function (b) { return b.name; }).join('、') +
          ' 没有产品，等于把这块市场白让给对手。');
      }
    }

    var ovSubs = (st.subBrands || []).filter(function (s) { return s.overseas; });
    if (ovSubs.length && !st.regions.some(function (r) { return r.entered && r.id !== 'cn'; })) {
      add(82, 'bad', '海外子品牌没有市场可卖',
        '「' + ovSubs[0].name + '」的机型不在国内卖，但你还没进任何海外市场。去「市场」页开一个。');
    }

    if (st.year >= 2011 && st.regions.filter(function (r) { return r.entered; }).length === 1 && st.cash > 6e8) {
      add(34, '', '可以琢磨出海了', '国内太挤，印度和东南亚还在长。注意那边的价格敏感度大约是中国的 1.5 倍。');
    }

    if (!out.length) add(10, 'good', '暂时没有窟窿', '盯着竞品的新品节奏，别让主力机型老得太快。');

    out.sort(function (a, b) { return b.w - a.w; });
    return out;
  }

  function overallEval() {
    var active = st.products.filter(function (p) { return p.active && !p.discontinued; });
    var eraMax = S.eraMaxRaw(st.year) || 1;
    var avgSpec = active.length ? active.reduce(function (a, p) { return a + (p.rawScore || 0) / eraMax; }, 0) / active.length : 0;
    var avgRating = active.length ? active.reduce(function (a, p) { return a + (p.rating || 0); }, 0) / active.length : 50;
    var prodScore = Math.min(100, avgSpec * 55 + avgRating * 0.35);
    var brandScore = Math.max(0, Math.min(100, st.brand));
    var entered = st.regions.filter(function (r) { return r.entered; }).length;
    var chanScore = Math.min(100, entered / st.regions.length * 70 + Math.min(30, (st.regions[0].share || 0) * 600));
    var burn = S.fixedOpex(st) + st.marketing.daily;
    var runway = burn > 0 ? st.cash / burn : 999;
    var finScore = Math.min(100, Math.min(60, runway / 6) + Math.min(40, st.cash / 3e8));
    var total = Math.round(prodScore * 0.3 + brandScore * 0.3 + chanScore * 0.2 + finScore * 0.2);
    var grade = total >= 85 ? 'S' : total >= 72 ? 'A' : total >= 58 ? 'B' : total >= 42 ? 'C' : 'D';
    return {
      total: total, grade: grade,
      dims: [['产品力', Math.round(prodScore)], ['品牌', Math.round(brandScore)],
        ['渠道', Math.round(chanScore)], ['财务', Math.round(finScore)]]
    };
  }

  /* ================= AI 规则评估引擎（V3.4.0） =================
   * 每回合只做小规模纯数值遍历：现金 / 库存产能 / 品牌 / 价位段 /
   * 研发 / 地区 / 子品牌价位 / 竞品动作 / 贷款利息 九维评分 + 排序建议。 */

  function activeProds() {
    return st.products.filter(function (p) { return p.active && !p.discontinued; });
  }

  /* 现金：优先用最近 30 天真实现金变化算日均净流出 */
  function cashMetrics() {
    var interest = (st.debt || 0) * (st.debtRate || 0.11) / 365;
    var fixed = S.fixedOpex(st) + st.marketing.daily + interest;
    var h = st.history || [];
    var trend = 0;
    if (h.length >= 8) {
      var span = Math.min(30, h.length - 1);
      trend = (h[h.length - 1].cash - h[h.length - 1 - span].cash) / span;
    }
    var netOut = trend < 0 ? Math.max(fixed, -trend) : fixed;
    var runway = 999;
    if (st.cash <= 0) runway = 0;
    else if (trend > 0) runway = 999;
    else if (netOut > 0) runway = Math.floor(st.cash / netOut);
    return { interest: interest, fixed: fixed, trend: trend, netOut: netOut, runway: runway };
  }

  /* 竞品压力：同价位新机 + 降价（价格基线存 compMemo，跨调用复用） */
  function compPressure() {
    var live = activeProds();
    var year = st.year;
    var myBand = {}, myPrice = [];
    live.forEach(function (p) {
      myBand[S.bandOf(p.price, year).id] = 1;
      myPrice.push(p.price);
    });
    var fresh = [], drops = [];
    st.competitors.forEach(function (c) {
      if (!c.active) return;
      c.phones.forEach(function (cp) {
        var prev = compMemo[cp.id];
        if (prev !== undefined && cp.price < prev - 1) {
          drops.push(c.name + ' ' + cp.name + ' 降 ' + Math.round((1 - cp.price / prev) * 100) + '%');
        }
        compMemo[cp.id] = cp.price;
        if (myBand[S.bandOf(cp.price, year).id] && st.day - cp.launchDay <= 60) {
          for (var i = 0; i < myPrice.length; i++) {
            if (myPrice[i] > 0 && Math.abs(cp.price - myPrice[i]) / myPrice[i] < 0.3) {
              fresh.push(c.name + ' ' + cp.name + ' ¥' + comma(cp.price));
              break;
            }
          }
        }
      });
    });
    if (Object.keys(compMemo).length > 400) compMemo = {};
    return { fresh: fresh, drops: drops };
  }

  function evalDims() {
    var live = activeProds();
    var dims = [];
    var cm = cashMetrics();
    function push(k, score, note) {
      dims.push({ k: k, score: Math.max(0, Math.min(100, Math.round(score))), note: note });
    }

    // 1 现金安全度
    if (st.cash <= 0) push('现金安全', 0, '账上 ' + m(st.cash) + '，靠授信撑着');
    else if (cm.trend > 0) push('现金安全', 100, '现金流转正，日均 +' + m(cm.trend));
    else push('现金安全', cm.runway / 1.2, '净流出 ' + m(cm.netOut) + '/天，够 ' + cm.runway + ' 天');

    // 2 库存 / 产能
    var soN = 0, worstOver = 0;
    live.forEach(function (p) {
      if (p.stockoutDays > 2) soN++;
      if (p.lastSales > 0) worstOver = Math.max(worstOver, p.stock / p.lastSales);
    });
    var util = st.capacity > 0 ? S.forecastProduction(st) / st.capacity : 0;
    push('库存产能', 100 - soN * 25 - (worstOver > 45 ? 15 : 0) - (util > 0.95 ? 15 : 0),
      '利用率 ' + Math.round(util * 100) + '%，缺货 ' + soN + ' 款，积压最深 ' + Math.round(worstOver) + ' 天');

    // 3 品牌趋势
    var h = st.history || [];
    var bOld = h.length >= 60 ? h[h.length - 60].brand : st.brand;
    var dB = st.brand - bOld;
    push('品牌趋势', st.brand + (dB < -2 ? -20 : dB > 2 ? 10 : 0),
      '品牌 ' + st.brand.toFixed(1) + '（近 60 天 ' + (dB >= 0 ? '+' : '') + dB.toFixed(1) + '），日投放 ' + m(st.marketing.daily));

    // 4 产品线价位段
    var bands = S.bands(st.year), cov = {}, miss = [];
    live.forEach(function (p) { cov[S.bandOf(p.price, st.year).id] = 1; });
    bands.forEach(function (b) { if (!cov[b.id]) miss.push(b.name); });
    push('价位段', live.length ? (bands.length - miss.length) / bands.length * 100 : 0,
      live.length ? '覆盖 ' + (bands.length - miss.length) + '/' + bands.length + ' 段' +
        (miss.length ? '，缺 ' + miss.join('、') : '，全段都有人守') : '还没有在售机型');

    // 5 研发进度与待定型
    var rd = st.rd || [];
    if (st.pendingResearch) {
      var part = (st.customParts[st.pendingResearch.kind] || []).filter(function (x) { return x.id === st.pendingResearch.id; })[0];
      push('研发进度', 100, '「' + (part ? part.name : '自研零件') + '」已完成待定型');
    } else if (rd.length) {
      var minLeft = rd[0].left;
      rd.forEach(function (r) { minLeft = Math.min(minLeft, r.left); });
      push('研发进度', 100 - minLeft / 1.2, rd.length + ' 项在研，最快 ' + minLeft + ' 天出结果');
    } else {
      push('研发进度', 0, '研发中心空着（账上 ' + m(st.cash) + ' 可立项）');
    }

    // 6 地区市场机会
    var entered = st.regions.filter(function (r) { return r.entered; }).length;
    var opp = null;
    st.regions.forEach(function (r) {
      if (r.entered || opp) return;
      var def = D.REGIONS.filter(function (x) { return x.id === r.id; })[0];
      if (def && st.year >= def.unlock && st.cash > def.entryCost * 1.5) opp = def;
    });
    push('地区机会', entered / st.regions.length * 100,
      '已进 ' + entered + '/' + st.regions.length + ' 个市场' + (opp ? '，' + opp.name + '可进（入场 ' + m(opp.entryCost) + '）' : ''));

    // 7 子品牌价位违规
    var overP = live.filter(function (p) { return p.overPrice > 0; });
    push('子品牌价位', 100 - overP.length * 30,
      overP.length ? overP.length + ' 款超定位，「' + overP[0].name + '」高 ' + Math.round(overP[0].overPrice * 100) + '%'
        : '都在品牌价位带内');

    // 8 竞品动作
    var cp = compPressure();
    var nAct = cp.fresh.length + cp.drops.length;
    push('竞品压力', 100 - cp.fresh.length * 18 - cp.drops.length * 22,
      nAct ? '近 60 天同段新机 ' + cp.fresh.length + ' 款、降价 ' + cp.drops.length + ' 款' : '对手近 60 天没动作');

    // 9 贷款利息压力
    var debt = st.debt || 0, limit = S.loanLimit(st);
    if (!debt) push('贷款利息', 100, '没有负债');
    else {
      var yearly = debt * (st.debtRate || 0.11);
      push('贷款利息', 100 - (limit > 0 ? debt / limit * 60 : 0) - Math.min(30, yearly / Math.max(1, cm.fixed) * 30),
        '欠 ' + m(debt) + '，年息 ' + m(yearly) + '（占授信 ' + Math.round(debt / limit * 100) + '%）');
    }
    return dims;
  }

  /* 排序建议：最有价值的排第一，每条带「为什么 + 怎么做 + 预计花多少/赚多少」 */
  function ruleBrief() {
    var live = activeProds();
    var dims = evalDims();
    var picks = [];
    function add(w, tone, t, b, est, kind) { picks.push({ w: w, tone: tone, t: t, b: b, est: est || '', act: kind || null }); }
    var cm = cashMetrics();
    var eraMax = S.eraMaxRaw(st.year) || 1;
    var bands = S.bands(st.year);
    var daily = 0;
    live.forEach(function (p) { daily += p.lastSales || 0; });

    // 毛利为负
    live.forEach(function (p) {
      var net = netUnitPrice(p);
      var margin = net - p.unitCost;
      if (margin < 0) {
        add(97, 'bad', '「' + p.name + '」每卖一台亏 ¥' + comma(-margin),
          '售价 ¥' + comma(p.price) + '，物料 ¥' + comma(p.unitCost) + '，渠道到手 ¥' + comma(Math.round(net)) + '。',
          '日销 ' + comma(p.lastSales || 0) + ' 台 ≈ 每天倒亏 ' + m(-margin * (p.lastSales || 0)), 'lineup');
      }
    });

    // 断货缺货
    var worst = null;
    live.forEach(function (p) {
      if (p.stockoutDays > 2 && (!worst || p.stockoutDays > worst.stockoutDays)) worst = p;
    });
    if (worst) {
      var fc = S.forecastProduction(st);
      var utilN = st.capacity > 0 ? Math.round(fc / st.capacity * 100) : 0;
      var mW = netUnitPrice(worst) - worst.unitCost;
      add(95, 'bad', '「' + worst.name + '」缺货 ' + worst.stockoutDays + ' 天，已漏 ' + un(worst.lostSales || 0) + ' 台',
        '产能 ' + comma(st.capacity) + ' 台/天，预测需求 ' + comma(fc) + ' 台/天（利用率 ' + utilN + '%）。',
        '扩产 2000 台/天要 ¥300 万，漏掉的每台毛利 ¥' + comma(Math.round(mW)) +
        '，累计约 ' + m(Math.max(0, mW) * (worst.lostSales || 0)), 'capacity');
    }

    // 现金
    if (st.cash <= 0) {
      add(96, 'bad', '现金为负 ' + m(st.cash),
        '日均固定支出 ' + m(cm.fixed) + '，每天利息 ' + m(cm.interest) + '。先停亏损机型或去贷款。',
        '授信还能借 ' + m(S.loanAvailable(st)), 'loan');
    } else if (cm.runway < 90) {
      add(93, 'bad', '现金只够 ' + cm.runway + ' 天',
        '按最近 30 天净流出 ' + m(cm.netOut) + '/天（固定支出 ' + m(cm.fixed) + '/天）估算。',
        '还能借 ' + m(S.loanAvailable(st)) + '，年化 ' + Math.round((st.debtRate || 0.11) * 100) + '%', 'loan');
    }

    // 研发完成可定型
    if (st.pendingResearch) {
      var pr = st.pendingResearch;
      var pp = (st.customParts[pr.kind] || []).filter(function (x) { return x.id === pr.id; })[0];
      add(90, 'good', '自研「' + (pp ? pp.name : '零件') + '」完成，等你定型',
        '性能取向属性 +22%/成本 +32%，均衡保持原样，成本取向属性 -14%/成本 -28%。',
        '定型本身不花钱，装上新机才影响 BOM', 'rd');
    }

    // 子品牌超价
    var over = null;
    live.forEach(function (p) {
      if (p.overPrice > 0 && (!over || p.overPrice > over.overPrice)) over = p;
    });
    if (over) {
      var sb = S.subBrand(st, over.brandId);
      var capP = sb ? S.refPrice(st.year) * sb.priceCap : 0;
      add(82, 'warn', '「' + over.name + '」超子品牌价位 ' + Math.round(over.overPrice * 100) + '%',
        '「' + (sb ? sb.name : '子品牌') + '」价格带在 ¥' + comma(capP) + ' 以内，你现在卖 ¥' + comma(over.price) + '。',
        '超价按 1.35 倍直接扣需求分，降回带内需 -¥' + comma(Math.round(Math.max(0, over.price - capP))), 'lineup');
    }

    // 海外市场
    var ovSub = (st.subBrands || []).filter(function (s) { return s.overseas; })[0];
    var enteredNonCn = st.regions.some(function (r) { return r.entered && r.id !== 'cn'; });
    if (ovSub && !enteredNonCn) {
      add(88, 'bad', '海外子品牌「' + ovSub.name + '」没有市场可卖',
        '它只做海外，但你一个海外市场都没进，白养一个牌子。',
        '印度入场 ¥2.8 亿、东南亚 ¥1.9 亿，账上 ' + m(st.cash), 'market');
    } else {
      var opp = null;
      st.regions.forEach(function (r) {
        if (r.entered || opp) return;
        var def = D.REGIONS.filter(function (x) { return x.id === r.id; })[0];
        if (def && st.year >= def.unlock && st.cash > def.entryCost * 1.5) opp = def;
      });
      if (opp) {
        add(60, '', '「' + opp.name + '」市场可以进了',
          '入场一次性 ' + m(opp.entryCost) + '，占账上 ' + Math.round(opp.entryCost / Math.max(1, st.cash) * 100) + '%；' +
          st.year + ' 年约 ' + Math.round(S.marketUnits(opp, st.year) / 1e6) + ' 百万台，价格敏感度 ' + opp.priceSens + ' 倍。',
          '进场后约 4 个月铺渠道', 'market');
      }
    }

    // 竞品动作
    var cp2 = compPressure();
    if (cp2.fresh.length || cp2.drops.length) {
      add(70, 'warn', '同价位 60 天内 ' + cp2.fresh.length + ' 款新机、' + cp2.drops.length + ' 款降价',
        cp2.fresh.concat(cp2.drops).slice(0, 3).join('；'),
        '针对性降 ¥300：每台少赚 ¥300，日销 ' + comma(daily) + ' 台约少赚 ' + m(300 * daily) + '/天', 'lineup');
    }

    // 库存积压
    var od = null;
    live.forEach(function (p) {
      if (p.lastSales > 0) {
        var d = p.stock / p.lastSales;
        if (d > 45 && (!od || d > od.d)) od = { p: p, d: d };
      }
    });
    if (od) {
      add(66, 'warn', '「' + od.p.name + '」库存压了 ' + Math.round(od.d) + ' 天',
        '仓里 ' + un(od.p.stock) + ' 台，日销 ' + comma(od.p.lastSales) + ' 台。',
        '压货资金约 ' + m(od.p.stock * od.p.unitCost) + '，降价 300 能加速清掉', 'pricecut');
    }

    // 价位段空缺
    var cov2 = {}, miss2 = [];
    live.forEach(function (p) { cov2[S.bandOf(p.price, st.year).id] = 1; });
    bands.forEach(function (b) { if (!cov2[b.id]) miss2.push(b); });
    if (miss2.length && live.length) {
      var shareMiss = 0;
      miss2.forEach(function (b) { shareMiss += b.share; });
      var estLaunch = 0;
      try { estLaunch = S.launchCost(st, S.autoSpec(st.year, 0.7), 'main'); } catch (e) { estLaunch = 0; }
      add(64, '', '缺 ' + miss2.length + ' 个价位段：' + miss2.map(function (b) { return b.name; }).join('、'),
        '这几个段合计占市场 ' + Math.round(shareMiss * 100) + '%，你一款产品都没有。',
        estLaunch > 0 ? '首发一台约需 ' + m(estLaunch) + '（研发 + 发布会）' : '', 'designer');
    }

    // 品牌投放
    if (st.brand < 25 && st.marketing.daily < 2e5 && daily > 0) {
      add(52, 'warn', '品牌值只有 ' + Math.round(st.brand) + '，日销 ' + comma(daily) + ' 台却没多少人认识你',
        '现在每天投 ' + m(st.marketing.daily) + '，投放低于 20 万几乎看不出变化。',
        '每天 20 万 × 30 天 = 600 万', 'marketing');
    }

    // 提前还款
    var debt2 = st.debt || 0;
    if (debt2 > 0 && st.cash > debt2 * 2.5 + 3e8) {
      var yearly2 = debt2 * (st.debtRate || 0.11);
      add(58, '', '闲钱 ' + m(st.cash) + '，可以还清 ' + m(debt2) + ' 的贷款',
        '年化 ' + Math.round((st.debtRate || 0.11) * 100) + '%，已占授信 ' + Math.round(debt2 / S.loanLimit(st) * 100) + '%。',
        '还清每年省 ' + m(yearly2) + '（每天省 ' + m(yearly2 / 365) + '）', 'repay');
    }

    // 研发空转
    if (!(st.rd || []).length && !st.pendingResearch && st.cash > 5e8) {
      add(50, '', '研发中心空着，账上 ' + m(st.cash),
        '对手每年都在换代，你一件自研零件都没有。',
        '小试一档 ¥' + m(D.RD_KINDS[0].base) + ' 起（120 天）', 'rd');
    }

    // 恒定数字兜底：保证简报永远排出三条带数字的建议
    var ov = overallEval();
    add(6, '', '基本盘：综合 ' + ov.total + ' 分（' + ov.grade + '）·现金 ' + m(st.cash) + '·品牌 ' + st.brand.toFixed(1),
      '产品力 ' + ov.dims[0][1] + ' / 品牌 ' + ov.dims[1][1] + ' / 渠道 ' + ov.dims[2][1] + ' / 财务 ' + ov.dims[3][1] + '。', '', null);
    var sumSpec = 0;
    live.forEach(function (p) { sumSpec += p.rawScore || 0; });
    add(5, '', '产品线：在售 ' + live.length + ' 款，覆盖 ' + (bands.length - miss2.length) + '/' + bands.length +
      ' 段，日销 ' + comma(daily) + ' 台',
      '平均性能分 ' + (live.length ? Math.round(sumSpec / live.length / eraMax * 100) : 0) + '（当年满分 100）。', '', null);
    var partsN = 0;
    Object.keys(st.customParts || {}).forEach(function (k) { partsN += (st.customParts[k] || []).length; });
    add(4, '', '研发与地区：在研 ' + (st.rd || []).length + ' 项 · 自研零件 ' + partsN + ' 件 · 已进 ' +
      st.regions.filter(function (r) { return r.entered; }).length + '/' + st.regions.length + ' 个市场',
      '授信可用 ' + m(S.loanAvailable(st)) + '，年化 ' + Math.round((st.debtRate || 0.11) * 100) + '%。', '', null);

    picks.sort(function (a, b) { return b.w - a.w; });
    return { dims: dims, picks: picks, top: picks.slice(0, 3) };
  }

  function briefActLabel(kind) {
    return {
      capacity: '扩产 2000', pricecut: '降价 300', loan: '去贷款', rd: '去研发',
      designer: '去立项', lineup: '去调价', market: '去市场', marketing: '调营销', repay: '还清贷款'
    }[kind] || '去处理';
  }

  /* 顾问页顶部的「AI 本周简报」卡片 */
  function renderBriefCard() {
    var rb = ruleBrief();
    var dimHtml = rb.dims.map(function (d) {
      return '<div class="stat-line"><span class="lab">' + d.k +
        ' <span class="hint">' + esc(d.note) + '</span></span>' +
        '<span class="val ' + (d.score >= 70 ? 'good' : d.score >= 40 ? 'warn' : 'bad') + '">' + d.score + '</span></div>';
    }).join('');
    var picksHtml = rb.top.map(function (p, i) {
      return '<div class="advice ' + p.tone + '"><h5>' + (i + 1) + '. ' + esc(p.t) + '</h5><p>' + esc(p.b) + '</p>' +
        (p.est ? '<p class="hint" style="margin-top:4px">预计：' + esc(p.est) + '</p>' : '') +
        (p.act ? '<div class="row" style="margin-top:8px"><button class="btn small" data-action="alert-act" data-kind="' +
          p.act + '">' + briefActLabel(p.act) + '</button></div>'
          : '<div class="row" style="margin-top:8px"><span class="hint">暂无一键操作，先按上面的数字判断</span></div>') +
        '</div>';
    }).join('');
    var llmHtml = '';
    if (llmBrief.day >= 0 && st.day - llmBrief.day <= 90 && llmBrief.list.length) {
      llmHtml = '<div class="divider" style="margin:10px 0"></div>' +
        '<div class="panel-title" style="margin:0 0 6px"><span class="hint">大模型自动简报 · 第 ' + llmBrief.day + ' 天</span></div>' +
        '<ul style="margin:0 0 0 16px;padding:0;font-size:12.5px;line-height:1.8;color:var(--dim)">' +
        llmBrief.list.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>';
    }
    var notices = (st.aiNotices || []).slice(0, 4).map(function (n) {
      return '<div class="stat-line" style="margin-bottom:6px"><span class="lab">第 ' + n.day + ' 天 · ' + esc(n.text) + '</span>' +
        '<span class="val">' + (n.view ? '<button class="btn small" data-action="go" data-view="' + n.view + '">去看</button>' : '') +
        '</span></div>';
    }).join('');
    var dirLine = '';
    if (st.director) dirLine += '<div class="hint" style="margin-bottom:6px">' + esc(S.directorNote(st)) + '</div>';
    if (st.stance) dirLine += '<div class="hint" style="margin-bottom:6px">当前战略：<b style="color:var(--accent-2)">' +
      esc(st.stance.name) + '</b> — ' + esc(st.stance.summary) + '</div>';
    return '<div class="panel" id="aiBriefCard" style="margin-bottom:16px">' +
      '<div class="panel-title"><span class="t">AI 本周简报</span><span class="hint">规则引擎 · ' + rb.dims.length +
        ' 维评分 · 第 ' + st.day + ' 天</span></div>' +
      dirLine +
      '<div class="grid g-2" style="margin-bottom:10px">' + dimHtml + '</div>' +
      '<div class="divider" style="margin:6px 0 10px"></div>' +
      '<div class="panel-title" style="margin:0 0 6px"><span class="hint">按价值排序的三件事</span></div>' +
      picksHtml + llmHtml +
      (notices ? '<div class="divider" style="margin:10px 0"></div>' +
        '<div class="panel-title" style="margin:0 0 6px"><span class="hint">自动提醒记录（30 天内同条件不重复）</span></div>' + notices : '') +
      '</div>';
  }

  /* 自动提醒候选：按价值排序，推进时最多取 2 条 */
  function reminderCandidates() {
    var out = [];
    var live = activeProds();
    var cm = cashMetrics();
    function push(w, key, text, o) {
      out.push({ w: w, key: key, text: text, view: (o && o.view) || '', act: (o && o.act) || '' });
    }
    if (st.cash > 0 && cm.runway < 60 && cm.runway < 999) {
      push(99, 'cash', '现金按当前净流出只够 ' + cm.runway + ' 天（日均 ' + m(cm.netOut) + '）', { view: 'dash' });
    }
    var so = null;
    live.forEach(function (p) {
      if (p.stockoutDays > 2 && (!so || p.stockoutDays > so.stockoutDays)) so = p;
    });
    if (so) push(95, 'stock:' + so.id, '「' + so.name + '」缺货 ' + so.stockoutDays + ' 天，产能跟不上', { act: 'capacity' });
    // V3.11.7：库存告急 / 产能缺口
    var lowSt = null;
    live.forEach(function (p) {
      var w = Math.max(p.lastWant || 0, p.lastSales || 0);
      if (w <= 1) return;
      var cov = (p.stock || 0) / w;
      if (cov < 5 && (!lowSt || cov < lowSt.cov)) lowSt = { p: p, cov: cov };
    });
    if (lowSt) push(93, 'lowstock:' + lowSt.p.id, '「' + lowSt.p.name + '」库存只够 ' + (Math.round(lowSt.cov * 10) / 10) + ' 天，注意补货或扩产', { act: 'capacity' });
    if (st.capShort > 1) {
      push(94, 'capshort', '排产超过产能 ' + comma(st.capShort) + ' 台/天，库存会被慢慢吃光' +
        (st.autoCapacity === false ? '（自动扩产已关）' : '（现金不够自动扩产）'), { view: 'dash' });
    }
    if (st.pendingResearch) {
      var pr = st.pendingResearch;
      var pp = (st.customParts[pr.kind] || []).filter(function (x) { return x.id === pr.id; })[0];
      push(92, 'rd-ready', '自研「' + (pp ? pp.name : '零件') + '」完成，去定型', { view: 'rd' });
    }
    // 对手刚出手（V3.7.0 活的对手）
    if (st.rivalAlert && st.day - st.rivalAlert.day <= 30) {
      push(88, 'rival:' + st.rivalAlert.day, st.rivalAlert.text, { view: 'market' });
    }
    // 对手动作待应对（新增）：只在「活的对手」开启时提醒
    if (S.rivalResponseActive && S.rivalResponseActive(st)) {
      var raList = S.rivalResponseList(st);
      if (raList.length) {
        var ra0 = raList[0];
        push(89, 'rivalact:' + ra0.id, '对手出手：' + ra0.text + '（还有 ' + raList.length + ' 条待应对）', { view: 'market' });
      }
    }
    if (st.cash > 0 && cm.runway < 40 && (st.debt || 0) > 0) {
      push(90, 'interest', '贷款利息每天 ' + m(cm.interest) + '，现金却只够 ' + cm.runway + ' 天', { act: 'loan' });
    }
    var ovSub = (st.subBrands || []).filter(function (s) { return s.overseas; })[0];
    if (ovSub && !st.regions.some(function (r) { return r.entered && r.id !== 'cn'; })) {
      push(86, 'overseas', '海外子品牌「' + ovSub.name + '」还没有市场可卖', { view: 'market' });
    }
    var over = null;
    live.forEach(function (p) {
      if (p.overPrice > 0 && (!over || p.overPrice > over.overPrice)) over = p;
    });
    if (over) push(84, 'sub:' + over.id, '「' + over.name + '」超子品牌价位 ' + Math.round(over.overPrice * 100) + '%', { view: 'lineup' });
    var cp = compPressure();
    if (cp.fresh.length || cp.drops.length) {
      push(76, 'comp', '同价位 60 天内 ' + cp.fresh.length + ' 款新机、' + cp.drops.length + ' 款降价', { view: 'market' });
    }
    var od = null;
    live.forEach(function (p) {
      if (p.lastSales > 0) {
        var d = p.stock / p.lastSales;
        if (d > 45 && (!od || d > od.d)) od = { p: p, d: d };
      }
    });
    if (od) push(72, 'over:' + od.p.id, '「' + od.p.name + '」库存压了 ' + Math.round(od.d) + ' 天', { act: 'pricecut' });
    var debt = st.debt || 0;
    if (debt > 0 && st.cash > debt * 2.5 + 3e8) {
      push(66, 'repay', '闲钱 ' + m(st.cash) + '，还清贷款每年省 ' + m(debt * (st.debtRate || 0.11)), { act: 'repay' });
    }
    // 自研 / AI 配件可用但没上机
    var usedIds = {};
    live.forEach(function (p) {
      Object.keys(p.spec || {}).forEach(function (k) {
        var v = p.spec[k];
        if (typeof v === 'string') usedIds[v] = 1;
        else if (Object.prototype.toString.call(v) === '[object Array]') {
          v.forEach(function (x) { if (typeof x === 'string') usedIds[x] = 1; });
        }
      });
    });
    var unused = null;
    Object.keys(st.customParts || {}).forEach(function (k) {
      (st.customParts[k] || []).forEach(function (part) {
        if (!unused && !usedIds[part.id]) unused = part;
      });
    });
    if (unused) push(64, 'part:' + unused.id, '自研零件「' + unused.name + '」还没装上任何机型', { view: 'designer' });
    // 海外市场已可进入但没进
    st.regions.forEach(function (r) {
      if (r.entered) return;
      var def = D.REGIONS.filter(function (x) { return x.id === r.id; })[0];
      if (def && st.year >= def.unlock && st.cash > def.entryCost * 1.5) {
        push(58, 'enter:' + r.id, def.name + '市场可进（入场 ' + m(def.entryCost) + '）', { view: 'market' });
      }
    });
    if (!(st.rd || []).length && !st.pendingResearch && st.cash > 5e8) {
      push(56, 'rd-idle', '研发中心空着，账上 ' + m(st.cash), { view: 'rd' });
    }
    out.sort(function (a, b) { return b.w - a.w; });
    return out;
  }
  ui.reminders = reminderCandidates;   // 供测试 / 调试读取当前提醒候选

  /* 推进后的自动提醒：每次最多 2 条，同条件 30 天内不重复，返回要 toast 的文案 */
  function aiAdvanceChecks() {
    if (!aiCfg.remind) return null;
    if (!st.aiRemind) st.aiRemind = {};
    var cands = reminderCandidates();
    var pushed = [];
    for (var i = 0; i < cands.length && pushed.length < 2; i++) {
      var c = cands[i];
      var last = st.aiRemind[c.key];
      if (typeof last === 'number' && st.day - last < 30) continue;
      st.aiRemind[c.key] = st.day;
      pushed.push(c);
    }
    if (!pushed.length) return null;
    if (!st.aiNotices) st.aiNotices = [];
    pushed.forEach(function (c) {
      st.aiNotices.unshift({ day: st.day, text: c.text, view: c.view, act: c.act });
    });
    if (st.aiNotices.length > 6) st.aiNotices.length = 6;
    return pushed[0].text;
  }

  /* ================= LLM 自动简报（填了 Key 才生效） ================= */

  /* 解析模型返回的严格 JSON；任何异常都回退 null，绝不抛错 */
  function parseBrief(txt) {
    if (typeof txt !== 'string') return null;
    var a = txt.indexOf('{'), b = txt.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    var o = null;
    try { o = JSON.parse(txt.slice(a, b + 1)); } catch (e) { return null; }
    if (!o || typeof o !== 'object') return null;
    var list = o.brief;
    if (typeof list === 'string') list = [list];
    if (!Array.isArray(list)) return null;
    list = list.filter(function (x) { return typeof x === 'string' && x.trim(); })
      .map(function (x) { return x.trim().slice(0, 80); }).slice(0, 3);
    if (!list.length) return null;
    var picks = Array.isArray(o.picks) ? o.picks.filter(function (p) {
      return p && typeof p === 'object' && (typeof p.why === 'string' || typeof p.act === 'string');
    }).slice(0, 3) : [];
    return { brief: list, picks: picks };
  }

  /* 结构化局面数据：只在 LLM 自动简报开启时构造，体积极小 */
  function situationData() {
    var live = activeProds();
    return {
      date: S.dateString(st.day), year: st.year,
      cash: Math.round(st.cash), debt: Math.round(st.debt || 0),
      debtRate: st.debtRate || 0.11,
      brand: Math.round(st.brand * 10) / 10,
      share: Math.round((st.regions[0].share || 0) * 10000) / 100,
      capacity: st.capacity, demand: S.forecastProduction(st),
      products: live.map(function (p) {
        return {
          name: p.name, price: p.price, stock: p.stock,
          stockDays: p.lastSales > 0 ? Math.round(p.stock / p.lastSales) : 999,
          sales: p.lastSales, stockout: p.stockoutDays,
          rating: Math.round(p.rating), over: Math.round((p.overPrice || 0) * 100)
        };
      }),
      rd: (st.rd || []).map(function (r) { return r.name + '(' + r.left + '天)'; }),
      rdDone: !!st.pendingResearch,
      regions: st.regions.map(function (r) { return r.id + (r.entered ? ':已进' : ':未进'); }),
      bands: (function () {
        var b = S.bands(st.year), cov = {};
        live.forEach(function (p) { cov[S.bandOf(p.price, st.year).id] = 1; });
        return b.map(function (x) { return x.name + (cov[x.id] ? '✓' : '✗'); }).join(',');
      })()
    };
  }

  /* 每次推进最多请求一次，同一局面 7 天内不重复；失败静默回退规则简报 */
  function maybeLlmBrief() {
    if (!aiCfg.brief || !llm.enabled || !llm.key) return;
    if (st.gameOver || st.finished) return;
    var gap = llmBriefRec && typeof llmBriefRec.day === 'number' ? st.day - llmBriefRec.day : -999;
    if (gap <= 7) return;                       // 7 天内不重复请求（每 7 天最多一次）
    if (llmBriefBusy) return;                   // 上一次还没回来，不并发
    var data;
    try { data = situationData(); } catch (e) { return; }
    var sig = '';
    try { sig = JSON.stringify(data); } catch (e) { return; }
    llmBriefRec = { day: st.day, sig: sig };
    llmBriefBusy = true;
    try { localStorage.setItem(LLM_BRIEF_KEY, JSON.stringify(llmBriefRec)); } catch (e) {}

    var sys = '你是手机模拟经营游戏的 AI 简报员。先在心里逐项评估（现金、库存产能、品牌、价位段、研发、地区、竞品、负债），再输出结论。' +
      '只输出 JSON，不要代码块、不要解释。格式：{"brief":["一句话提醒","一句话提醒","一句话提醒"],"picks":[{"why":"为什么","act":"怎么补救"}]}。' +
      'brief 最多 3 条、每条不超过 30 字、必须带具体数字；picks 最多 3 条。局面数据：' + JSON.stringify(data);
    fetch(llm.baseUrl.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + llm.key },
      body: JSON.stringify({
        model: llm.model,
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: '给本回合的简报' }
        ],
        temperature: 0.4
      })
    }).then(function (r) { return r.json(); }).then(function (j) {
      llmBriefBusy = false;
      var txt = j && j.choices && j.choices[0] && j.choices[0].message ? j.choices[0].message.content : '';
      var p = parseBrief(txt);
      if (!p) return; // 解析失败：静默回退规则简报
      llmBrief = { list: p.brief, picks: p.picks, day: st.day };
      if (ui.view === 'advisor') renderAll();
    }).catch(function () { llmBriefBusy = false; /* 静默回退规则简报，不打扰推进、不弹错误 */ });
  }

  /* 快捷问题的「具体回答」：全部按当前局面数字现算 */
  function quickAnswer(q) {
    var rb = ruleBrief();
    var top = rb.top;
    function topLines() {
      return top.map(function (p, i) {
        return (i + 1) + '. ' + p.t + '（预计：' + (p.est || '先看数字再动手') + '）';
      }).join('\n');
    }
    if (/降价|定价|价格|毛利|贵/.test(q)) {
      var bySales = activeProds().slice().sort(function (a, b) { return (b.lastSales || 0) - (a.lastSales || 0); });
      var p = bySales[0];
      if (!p) return '还没有在售机型，先去「立项」发一台，再谈价格。';
      var snap = bandSnapshot(p.price);
      var gap = snap.avgPrice > 0 ? Math.round((p.price - snap.avgPrice) / snap.avgPrice * 100) : 0;
      var net = netUnitPrice(p), margin = net - p.unitCost;
      var mpct = net > 0 ? Math.round(margin / net * 100) : 0;
      var od = p.lastSales > 0 ? Math.round(p.stock / p.lastSales) : 0;
      var lines = '主力「' + p.name + '」¥' + comma(p.price) + '，同段均价 ¥' + comma(snap.avgPrice) +
        '（你' + (gap >= 0 ? '高' : '低') + ' ' + Math.abs(gap) + '%）。' +
        '渠道到手 ¥' + comma(Math.round(net)) + '，单台毛利 ¥' + comma(Math.round(margin)) + '（' + mpct + '%）。' +
        '库存 ' + od + ' 天，口碑 ' + Math.round(p.rating) + '，日销 ' + comma(p.lastSales) + ' 台。';
      if (margin < 0) lines += '\n毛利为负，先提价或停产——现在降 ¥300 只会亏得更快。';
      else if (p.stockoutDays > 2) lines += '\n正在缺货 ' + p.stockoutDays + ' 天，别降，去扩产。';
      else if (od > 45) lines += '\n库存 ' + od + ' 天压着钱，降 ¥300 约少赚 ' + m(300 * (p.lastSales || 0)) +
        '/天换周转，降完毛利还剩 ¥' + comma(Math.round(margin - 300)) + '。';
      else if (gap > 12) lines += '\n比均价高 ' + gap + '%，先降到均价 85%（约 ¥' + comma(Math.round(snap.avgPrice * 0.85)) + '）试两周。';
      else lines += '\n位置正常，除非连续两周跑输预期，否则别动价。';
      return lines + '\n\n' + topLines();
    }
    if (/扩产|产能|工厂|缺货|库存/.test(q)) {
      var live2 = activeProds();
      var fc = S.forecastProduction(st);
      var util = st.capacity > 0 ? Math.round(fc / st.capacity * 100) : 0;
      var soN = 0, lost = 0, worstD = 0, odN = 0;
      live2.forEach(function (x) {
        if (x.stockoutDays > 2) { soN++; lost += x.lostSales || 0; worstD = Math.max(worstD, x.stockoutDays); }
        if (x.lastSales > 0 && x.stock / x.lastSales > 45) odN++;
      });
      return '产能 ' + comma(st.capacity) + ' 台/天，预测需求 ' + comma(fc) + ' 台/天，利用率 ' + util + '%。\n' +
        '缺货 ' + soN + ' 款（最深 ' + worstD + ' 天，累计漏 ' + un(lost) + ' 台），积压 ' + odN + ' 款。\n' +
        '经验法则：连续一周缺货就扩，库存超 45 天就停。扩产 2000 台/天要 ¥300 万，约一周到货。\n\n' + topLines();
    }
    if (/贷款|借钱|融资|负债|资金|还款/.test(q)) {
      var cm = cashMetrics();
      var debt = st.debt || 0, rate = st.debtRate || 0.11;
      return '授信 ' + m(S.loanLimit(st)) + '，已用 ' + m(debt) + '，可借 ' + m(S.loanAvailable(st)) +
        '，年化 ' + Math.round(rate * 100) + '%（每天利息 ' + m(debt * rate / 365) + '）。\n' +
        '账上 ' + m(st.cash) + '，按净流出 ' + m(cm.netOut) + '/天能撑 ' +
        (cm.trend > 0 ? '很久（现金流转正）' : cm.runway + ' 天') + '。\n' +
        (debt > 0 ? '还清贷款每年省 ' + m(debt * rate) + '；现金超过负债 2.5 倍再还不迟。\n'
          : '现在没有负债，授信占用 0%。\n') +
        '建议只在能换来产能或研发时借，别拿来填经营窟窿。\n\n' + topLines();
    }
    if (/研发|技术|自研|芯片/.test(q)) {
      var rd = st.rd || [];
      var minL = -1;
      rd.forEach(function (r) { if (minL < 0 || r.left < minL) minL = r.left; });
      var partsN = 0;
      Object.keys(st.customParts || {}).forEach(function (k) { partsN += (st.customParts[k] || []).length; });
      return '研发中心：在研 ' + rd.length + ' 项' + (rd.length ? '（最快 ' + minL + ' 天出结果）' : '') +
        '，已产出 ' + partsN + ' 件自研零件' + (st.pendingResearch ? '，其中 1 件等你定型' : '') + '。\n' +
        '档位：小试 120 天 ¥' + m(D.RD_KINDS[0].base) + ' 起、重投 90 天 ×2.6、豪赌 60 天 ×6、闪电战 30 天 ×11，成功率 55%–95%。\n' +
        '优先级：内存 > 处理器 > 影像，对综合分拉动最直接。\n\n' + topLines();
    }
    if (/做什么|下一步|先做|建议|方向|规划/.test(q)) {
      return '按当前局面最该做的三件事（按价值排序）：\n' +
        top.map(function (p, i) {
          return (i + 1) + '. ' + p.t + '\n   ' + p.b + (p.est ? '\n   预计：' + p.est : '');
        }).join('\n') +
        '\n\n' + rb.dims.length + ' 维评分：' + rb.dims.map(function (d) { return d.k + ' ' + d.score; }).join(' · ') +
        '\n（满分 100，低于 60 的维度就是当前的短板）';
    }
    if (/90 天|推演|预测|走势|未来/.test(q)) return aiProject();
    if (/竞品|对手|竞争/.test(q)) {
      var cp = compPressure();
      var live3 = activeProds();
      var lines2 = [];
      if (cp.fresh.length) lines2.push('60 天内同价位段有新机：' + cp.fresh.join('、') + '。');
      if (cp.drops.length) lines2.push('检测到降价：' + cp.drops.join('、') + '。');
      if (!cp.fresh.length && !cp.drops.length) lines2.push('最近没有检测到同价位新机或降价（基线建立后才报降价）。');
      var lines3 = live3.length
        ? '你的在售 ' + live3.length + ' 款，最主力「' + live3.slice().sort(function (a, b) { return (b.lastSales || 0) - (a.lastSales || 0); })[0].name + '」。'
        : '你还没有在售机型，先发一台再谈竞争。';
      return lines2.join('\n') + '\n' + lines3 + '\n应对：同段被抢就先看毛利——毛利厚就跟进配置，毛利薄就守价格体系别乱动。\n\n' + topLines();
    }
    if (/年度目标|目标/.test(q)) {
      var yg = st.yearGoals;
      if (!yg) return '现在没有进行中的年度目标（跨年后会自动发新目标）。';
      if (!yg.picked) {
        return yg.year + ' 年度目标还没选，去概览页顶部三选一：\n' +
          yg.options.map(function (o, i) { return (i + 1) + '. ' + o.name + '——' + o.desc + '（奖励 ' + (o.rewardCash ? m(o.rewardCash) : '') + (o.rewardBrand ? ' 品牌 +' + o.rewardBrand : '') + '）'; }).join('\n') +
          '\n建议选最容易顺手完成的：发新机、投研发这类本来就该做的事。';
      }
      var g = yg.picked, cur = S.goalCur(st, g);
      return '已选「' + g.name + '」：' + g.desc + '\n当前进度 ' + Math.round(cur) + ' / ' + g.target +
        '（' + Math.min(100, Math.round(cur / g.target * 100)) + '%），年底自动结算。\n奖励：' +
        (g.rewardCash ? m(g.rewardCash) : '') + (g.rewardBrand ? ' 品牌 +' + g.rewardBrand : '');
    }
    return localAnswer(q);
  }

  /* AI 推演：按当前局面外推未来 90 天（纯规则计算，不联网，V3.6.0） */
  function aiProject() {
    var prods = activeProds();
    var u = 0, rev = 0, cogs = 0;
    prods.forEach(function (p) {
      var s = p.lastSales || 0;
      u += s;
      rev += s * netUnitPrice(p);
      cogs += s * (p.unitCost || 0);
    });
    var opex = S.fixedOpex(st);
    var dailyNet = rev - cogs - opex;
    var cash90 = st.cash + dailyNet * 90;
    var lines = [];
    lines.push('90 天测算：销量约 ' + un(Math.round(u * 90)) + ' 台，营收 ' + m(rev * 90) +
      '，扣除物料与开支后净现金变化 ' + (dailyNet >= 0 ? '+' : '') + m(dailyNet * 90) + '。');
    lines.push('期末现金约 ' + m(cash90) + '（现在 ' + m(st.cash) + '，日均净 ' + (dailyNet >= 0 ? '+' : '−') + m(Math.abs(dailyNet)) + '）。');
    var risks = [];
    if (cash90 < 0) risks.push('照此走势 90 天后现金转负，先增收或砍开支');
    var soN = 0;
    prods.forEach(function (p) { if (p.stockoutDays > 2) soN++; });
    if (soN) risks.push(soN + ' 款机型在缺货，越拖少卖越多');
    if (st.brand < 40) risks.push('品牌值 ' + Math.round(st.brand) + ' 偏低，新机首发转化打折');
    if ((st.debt || 0) > st.cash * 0.6 && st.debt > 0) risks.push('负债 ' + m(st.debt) + ' 接近现金存量，利息压力大');
    if (!prods.length) risks.push('没有在售机型，90 天现金只会净流出');
    lines.push(risks.length ? '风险点：' + risks.join('；') + '。' : '风险点：按当前走势 90 天内没有致命风险。');
    var rb = ruleBrief();
    if (rb.top && rb.top[0]) lines.push('推演结论：先做「' + rb.top[0].t + '」——' + rb.top[0].b);
    return lines.join('\n');
  }

  /* ---------------- 战略推演卡（V3.7.0） ----------------
   * 本地规则引擎三方案（保守/稳健/激进），有大模型 Key 时再让模型按局面重写。 */
  function strategyScenarios() {
    var cm = cashMetrics();
    var rb = ruleBrief();
    var live = activeProds();
    var soN = 0, odN = 0;
    live.forEach(function (p) {
      if (p.stockoutDays > 2) soN++;
      if (p.lastSales > 0 && p.stock / p.lastSales > 45) odN++;
    });
    var moves = rb.top.slice(0, 3).map(function (p) { return p.t + (p.est ? '（' + p.est + '）' : ''); });
    while (moves.length < 3) moves.push('守住现有价格体系，别乱动');
    var aggrOK = st.cash > 2e8 || S.loanAvailable(st) > 5e8;
    return [
      { name: '保守 · 收缩过冬', summary: '砍库存、保现金，等更好的窗口。',
        moves: [
          odN ? '先清掉 ' + odN + ' 款积压机型（降 300 元换周转）' : '维持价格体系，不主动降价',
          '现金安全垫留 ' + m(Math.max(2e8, cm.netOut * 60)) + ' 以上',
          '暂缓新研发与扩产，把钱花在刀刃上'
        ],
        risk: '增长停滞，品牌与份额可能被对手反超' },
      { name: '稳健 · 按简报执行', summary: '跟着九维评分补短板，一步一个脚印。',
        moves: moves,
        risk: '节奏平缓，遇到对手价格战时反应偏慢' },
      { name: '激进 · 借钱扩张', summary: '扩产 + 发新机 + 重投研发，抢窗口期。',
        moves: [
          soN ? '缺货 ' + soN + ' 款：立刻扩产 8000 台/天' : '扩产 8000 台/天，为新机铺路',
          '本季度内发一款新机卡位（立项 → 发布）',
          aggrOK ? '研发直接上「豪赌 / 闪电战」抢突破件' : '现金不足 2 亿，先借授信再扩张'
        ],
        risk: '现金消耗加快，日均净流出 ' + m(Math.max(0, cm.netOut)) + '，撑不住就回撤' }
    ];
  }

  function parseScenarios(txt) {
    if (!txt) return null;
    var s = String(txt).replace(/```json/gi, '').replace(/```/g, '').trim();
    var i = s.indexOf('{'), j = s.lastIndexOf('}');
    if (i < 0 || j <= i) return null;
    try {
      var o = JSON.parse(s.slice(i, j + 1));
      if (!o || !Array.isArray(o.scenarios)) return null;
      var out = o.scenarios.slice(0, 3).map(function (x) {
        if (!x || typeof x.name !== 'string') return null;
        return {
          name: x.name.slice(0, 20),
          summary: String(x.summary || '').slice(0, 60),
          moves: (Array.isArray(x.moves) ? x.moves : []).slice(0, 3).map(function (m2) { return String(m2).slice(0, 60); }),
          risk: String(x.risk || '').slice(0, 60)
        };
      }).filter(Boolean);
      return out.length ? out : null;
    } catch (e) { return null; }
  }

  function renderStrategyModal(sc, fromLlm) {
    var html = '<h3>战略推演 · 未来 90 天</h3>' +
      '<p class="hint">' + (fromLlm ? '由大模型按当前局面生成' : '本地规则引擎即时生成') + '，三选一作为行动纲领（会显示在简报卡上）。</p>' +
      '<div class="grid g-3" style="gap:10px">' + sc.map(function (s, idx) {
        return '<div class="panel goal-card" style="padding:10px;margin:0">' +
          '<div style="font-weight:600">' + esc(s.name) + '</div>' +
          '<div class="hint">' + esc(s.summary) + '</div>' +
          '<ul style="margin:6px 0 0 16px;padding:0;font-size:12px;line-height:1.7;color:var(--dim)">' +
          (s.moves || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
          '<div class="hint" style="margin-top:6px;color:var(--warn)">风险：' + esc(s.risk || '—') + '</div>' +
          '<button class="btn small primary" data-action="strategy-pick" data-i="' + idx + '">采纳</button></div>';
      }).join('') + '</div>' +
      '<div class="modal-options"><button class="btn ghost" data-action="close">关闭</button></div>';
    openModal(html);
    ui._scen = sc;
  }

  function openStrategy() {
    var sc = strategyScenarios();
    renderStrategyModal(sc, false);
    if (llm.enabled && llm.key) llmStrategy();
  }

  function llmStrategy() {
    var data;
    try { data = situationData(); } catch (e) { return; }
    var sys = '你是手机模拟经营游戏的战略顾问。先在心里评估局面（现金、库存产能、品牌、价位段、研发、地区、竞品、负债），再给出 3 个可选战略。' +
      '只输出 JSON，不要代码块、不要解释。格式：{"scenarios":[{"name":"≤10字方案名","summary":"≤30字一句话","moves":["动作1","动作2","动作3"],"risk":"≤30字风险"}]}。' +
      '三个方案要有明显差异：一个保守、一个稳健、一个激进。局面数据：' + JSON.stringify(data);
    fetch(llm.baseUrl.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + llm.key },
      body: JSON.stringify({
        model: llm.model,
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: '给本局面的三套战略' }
        ],
        temperature: 0.6
      })
    }).then(function (r) { return r.json(); }).then(function (j) {
      var txt = j && j.choices && j.choices[0] && j.choices[0].message ? j.choices[0].message.content : '';
      var sc = parseScenarios(txt);
      // 用户已关弹窗就不打扰；解析失败静默保留规则版
      if (sc && $('modalRoot').innerHTML) renderStrategyModal(sc, true);
    }).catch(function () { /* 静默回退规则版 */ });
  }

  PE.app.ai = {
    cfg: aiCfg, parseBrief: parseBrief, ruleBrief: ruleBrief, evalDims: evalDims,
    quickAnswer: quickAnswer, reminders: reminderCandidates, situation: situationData,
    parseScenarios: parseScenarios, strategy: strategyScenarios,
    getBrief: function () { return llmBrief; }
  };
  PE.app.designer = { priceCurve: priceCurve, sim: designerSim };

  function viewAdvisor() {
    var seen = {};
    var list = buildAdvice().filter(function (a) {
      if (seen[a.t]) return false;
      seen[a.t] = 1;
      return true;
    });
    var top = list.slice(0, 3);
    var rest = list.slice(3);

    function adviceAction(a) {
      var t = a.t || '';
      if (/缺货/.test(t)) return { kind: 'capacity', label: '扩产 2000' };
      if (/库存/.test(t)) return { kind: 'pricecut', label: '降价 300' };
      if (/现金|资金|撑不住/.test(t)) return { kind: 'loan', label: '去贷款' };
      if (/研发/.test(t)) return { kind: 'rd', label: '去研发' };
      if (/价位段|产品线|空白/.test(t)) return { kind: 'designer', label: '去立项' };
      if (/价格|定价|贵/.test(t)) return { kind: 'lineup', label: '去调价' };
      return null;
    }

    var topHtml = top.map(function (a, i) {
      var act = adviceAction(a);
      return '<div class="advice ' + a.tone + '"><h5>' + (i + 1) + '. ' + esc(a.t) + '</h5><p>' + esc(a.b) + '</p>' +
        (act ? '<div class="row" style="margin-top:8px"><button class="btn small" data-action="alert-act" data-kind="' + act.kind + '">' + act.label + '</button></div>' : '') +
        '</div>';
    }).join('');
    var restHtml = rest.map(function (a) {
      var act = adviceAction(a);
      return '<div class="advice ' + a.tone + '"><h5>' + esc(a.t) + '</h5><p>' + esc(a.b) + '</p>' +
        (act ? '<div class="row" style="margin-top:8px"><button class="btn small" data-action="alert-act" data-kind="' + act.kind + '">' + act.label + '</button></div>' : '') +
        '</div>';
    }).join('');

    var chat = ui.chat.map(function (c) {
      return '<div class="bubble ' + (c.role === 'me' ? 'me' : 'ai') + '">' + esc(c.text) + '</div>';
    }).join('');

    var fc = S.forecast(st);
    var fcBar = '';
    if (fc) {
      var gotN = 0;
      Object.keys(st.customParts || {}).forEach(function (k) {
        (st.customParts[k] || []).forEach(function (p) { if (p.breakthrough) gotN++; });
      });
      fcBar = '<div class="panel" style="margin-bottom:16px">' +
        '<div class="panel-title"><span class="t">未来 30 天预测</span><span class="hint">按最近 60 天走势外推</span></div>' +
        '<div class="kpis" style="margin-bottom:0">' +
          '<div class="kpi"><div class="k">预计销量</div><div class="v">' + un(fc.units) + '</div><div class="s">趋势 ' + (fc.trend >= 0 ? '+' : '') + Math.round(fc.trend * 100) + '%</div></div>' +
          '<div class="kpi"><div class="k">预计现金</div><div class="v">' + m(fc.cash) + '</div><div class="s">日均 ' + m(fc.burn) + '</div></div>' +
          '<div class="kpi"><div class="k">当前日均销量</div><div class="v">' + comma(fc.daily) + '</div><div class="s">最近 30 天</div></div>' +
          '<div class="kpi"><div class="k">研发中 / 成果</div><div class="v">' + (st.rd || []).length + ' / ' + gotN + '</div><div class="s">突破性零件</div></div>' +
        '</div></div>';
    }
    var ev = overallEval();
    var evBar = '<div class="panel" style="margin-bottom:16px">' +
      '<div class="panel-title"><span class="t">总体评估</span><span class="hint">产品力 / 品牌 / 渠道 / 财务</span></div>' +
      '<div class="row" style="align-items:center;gap:18px;margin-bottom:12px">' +
        '<div style="font-size:38px;font-weight:800;line-height:1;color:var(--accent)">' + ev.grade + '</div>' +
        '<div><div class="hint">综合评分</div><div style="font-size:20px;font-weight:600">' + ev.total + ' <span class="hint">/ 100</span></div></div>' +
      '</div>' +
      '<div class="grid g-2">' + ev.dims.map(function (d) {
        return '<div class="stat-line"><span class="lab">' + d[0] + '</span><span class="val">' + d[1] + '</span></div>';
      }).join('') + '</div></div>';

    return renderBriefCard() + evBar + fcBar + '<div class="grid g-2" style="align-items:start">' +
      '<div class="panel"><div class="panel-title"><span class="t">本周三件事</span><span class="hint">按紧急程度排序，共 ' + list.length + ' 条</span></div>' +
        '<div class="row" style="margin-bottom:10px"><button class="btn small" data-action="gen-event">让顾问编一个突发事件</button>' +
        '<button class="btn small good" data-action="ai-event">让大模型编一个</button>' +
        '<button class="btn small primary" data-action="ai-fix">AI 一键处置</button>' +
        '<button class="btn small" data-action="ai-project">AI 推演未来 90 天</button>' +
        '<button class="btn small good" data-action="strategy">战略推演（三选一）</button>' +
        '<span class="hint">基于当前规模生成，选项会真实影响经营</span></div>' +
        topHtml +
        (rest.length ? '<div class="divider" style="margin:12px 0"></div><div class="panel-title" style="margin:0 0 8px"><span class="hint">其它值得看一眼的</span></div>' + restHtml : '') +
      '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">问顾问</span><span class="hint">' + (llm.enabled ? '已接入大模型' : '本地规则模式') + '</span></div>' +
        '<div class="chat-log" id="chatLog">' + (chat || '<div class="hint">可以问：下一步该做什么？要不要降价？现在扩产合适吗？</div>') + '</div>' +
        '<div class="row wrap" style="gap:6px;margin-top:8px">' +
          ['下一步该做什么？', '要不要降价？', '现在扩产合适吗？', '要不要贷款？', '研发值得投吗？', '未来 90 天会怎样？', '竞品在干什么？', '年度目标怎么选？'].map(function (q) {
            return '<button class="btn small" data-action="ask" data-q="' + esc(q) + '">' + esc(q) + '</button>';
          }).join('') +
        '</div>' +
        '<div class="chat-input"><input id="chatInput" placeholder="输入问题…"><button class="btn primary" data-action="send">发送</button></div>' +
      '</div>' +
    '</div>';
  }

  function localAnswer(q) {
    var adv = buildAdvice();
    function top3() {
      return adv.slice(0, 3).map(function (a, i) { return (i + 1) + '. ' + a.t + '：' + a.b; }).join('\n');
    }
    if (/贷款|借钱|融资|负债|资金/.test(q)) {
      return '授信上限 ' + m(S.loanLimit(st)) + '，已用 ' + m(st.debt || 0) + '，还能借 ' + m(S.loanAvailable(st)) + '。\n' +
        '年化 ' + Math.round((st.debtRate || 0.11) * 100) + '%，按天计息、随时可还。借 1 亿一年利息约 ' + m(1e8 * (st.debtRate || 0.11)) + '。\n' +
        '建议只在能换来产能或研发的时候借，别拿来填经营窟窿。';
    }
    if (/价|降价|定价/.test(q)) {
      var p = st.products.filter(function (x) { return x.active && !x.discontinued; })[0];
      if (p) {
        var snap = bandSnapshot(p.price);
        var gap = snap.avgPrice > 0 ? Math.round((p.price - snap.avgPrice) / snap.avgPrice * 100) : 0;
        return '「' + p.name + '」现在卖 ¥' + comma(p.price) + '，同价位段均价 ¥' + comma(snap.avgPrice) +
          '，你' + (gap >= 0 ? '高' : '低') + ' ' + Math.abs(gap) + '%。\n' +
          '如果连续两周低于预期，先降到均价的 85% 试两周；如果已经在缺货，就别降，去加产能。\n\n' + top3();
      }
    }
    if (/产能|扩产|工厂/.test(q)) {
      var util = st.capacity > 0 ? Math.round(S.forecastProduction(st) / st.capacity * 100) : 0;
      return '产能 ' + comma(st.capacity) + ' 台/天，当前预测需求 ' + comma(S.forecastProduction(st)) + ' 台/天，利用率 ' + util + '%。\n' +
        '判断标准：连续一周缺货就该扩，库存超过 45 天就该停。扩产单价约 1500 元/(台·天)。';
    }
    if (/营销|广告|投放/.test(q)) {
      return '营销现在每天 ' + m(st.marketing.daily) + '。边际递减很明显：\n' +
        '日投 20 万以下几乎看不出变化，50 万开始有感受，200 万以上是旗舰打法。\n\n' + top3();
    }
    if (/对手|竞品|竞争/.test(q)) {
      var top = null;
      st.competitors.forEach(function (c) {
        if (!c.active) return;
        c.phones.forEach(function (cp) {
          if (!top || cp.rawScore > top.rawScore) top = { name: c.name + ' ' + cp.name, price: cp.price, spec: cp.rawScore / S.eraMaxRaw(st.year) };
        });
      });
      return (top ? '目前市场上最强的一台是 ' + top.name + '，¥' + comma(top.price) + '，综合分 ' + Math.round(top.spec * 100) + '。\n\n' : '') + top3();
    }
    if (/研发|自研/.test(q)) {
      var running = (st.rd || []).length;
      var gotN2 = 0;
      Object.keys(st.customParts || {}).forEach(function (k) { (st.customParts[k] || []).forEach(function (p) { if (p.breakthrough) gotN2++; }); });
      return '研发中心：进行中 ' + running + ' 个项目，已有 ' + gotN2 + ' 件突破性零件。\n' +
        '小试 120 天、重投 90 天、豪赌 60 天，投入越大成功率越高（55%–95%）。\n' +
        '优先级建议：内存 > 处理器 > 影像，因为内存对综合分的拉动最直接。\n\n' + top3();
    }
    if (/机型|产品线|还要出|再出|出新/.test(q)) {
      var bd2 = S.bands(st.year);
      var active2 = st.products.filter(function (p) { return p.active && !p.discontinued; });
      var cov = {};
      active2.forEach(function (p) { cov[S.bandOf(p.price, st.year).id] = true; });
      var miss = bd2.filter(function (b) { return !cov[b.id]; });
      var lines = '你现在有 ' + active2.length + ' 款在售，覆盖 ' + (bd2.length - miss.length) + '/' + bd2.length + ' 个价位段。\n';
      if (miss.length) {
        lines += '空着的是：' + miss.map(function (b) {
          return b.name + '（' + (b.max === Infinity ? '¥' + comma(S.refPrice(st.year) * 0.7) + ' 以上' : '<¥' + comma(b.max)) + '）';
        }).join('、') + '。\n';
        lines += '建议先补「' + miss[0].name + '」，这个段位的容量是 ' + Math.round(miss[0].share * 100) + '%，一款能打的机器就能站住。\n';
      } else {
        lines += '五个价位段都有人守，接下来该考虑的是换代节奏而不是铺货。\n';
      }
      lines += '同类相食要小心：同价位两款机同时卖，销量会分掉，但覆盖面更宽。\n\n' + top3();
      return lines;
    }
    if (/对手|竞品|竞争/.test(q)) {
      var mine = st.products.filter(function (p) { return p.active && !p.discontinued; })
        .sort(function (a, b) { return (b.lastSales || 0) - (a.lastSales || 0); })[0];
      var lines2 = '';
      if (mine) {
        var bandId = S.bandOf(mine.price, st.year).id;
        var rivals = st.competitors.filter(function (c) {
          return c.active && c.phones.some(function (cp) { return S.bandOf(cp.price, st.year).id === bandId; });
        }).slice(0, 3);
        lines2 = '你的主力「' + mine.name + '」在 ' + S.bandOf(mine.price, st.year).name + ' 档（¥' + comma(mine.price) + '）。\n';
        lines2 += rivals.length
          ? '同档对手：' + rivals.map(function (c) { return c.name + '（品牌 ' + Math.round(c.aware * 100) + '）'; }).join('、') + '。\n'
          : '这个档位暂时没有强势对手，是机会窗口。\n';
        var strongest = st.competitors.filter(function (c) { return c.active; })
          .sort(function (a, b) { return b.tier - a.tier; })[0];
        if (strongest) lines2 += '整体最强的还是 ' + strongest.name + '，实力 ' + Math.round(strongest.tier * 100) + '。\n';
      }
      return lines2 + '\n' + top3();
    }
    if (/子品牌|海外/.test(q)) {
      var subs = st.subBrands || [];
      if (!subs.length) return '还没有子品牌。主品牌值 ' + Math.round(st.brand) + '，开性价比子品牌需要 28，海外子品牌需要 38。';
      return subs.map(function (s) {
        return '「' + s.name + '」品牌值 ' + s.brand.toFixed(0) + '，价位上限 ¥' + comma(S.refPrice(st.year) * s.priceCap) + (s.overseas ? '（只做海外）' : '');
      }).join('\n') + '\n\n' + top3();
    }
    return top3();
  }

  function aiEvent() {
    if (!llm.enabled || !llm.key) { toast('需要先在「设置」里打开大模型并填 Key'); return; }
    if (st.pendingEvent) { showEvent(); return; }
    var ctx = '你在为手机模拟经营游戏生成一个随机事件。当前：' + st.year + ' 年，品牌值 ' + Math.round(st.brand) +
      '，现金 ' + m(st.cash) + '，在售 ' + st.products.filter(function (p) { return p.active; }).length + ' 款。';
    var sys = ctx + '\n只输出 JSON，不要任何解释或代码块。格式：' +
      '{"title":"标题(20字内)","text":"事件描述(120字内)","options":[{"label":"选项(15字内)","effect":{"cash":-10000000,"brand":-2}}]}。' +
      'effect 可用字段：cash(元,可负)、brand(点,可负)、demandHit(天数)、costUp(天数)、costDown(天数)、hype(0~0.4)、priceCut(元)。' +
      '给 2-3 个选项，金额在几千万级别，符合手机行业的真实处境。';

    ui.chat.push({ role: 'ai', text: '正在让大模型构思一个事件…' });
    renderAll();

    fetch(llm.baseUrl.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + llm.key },
      body: JSON.stringify({
        model: llm.model,
        messages: [{ role: 'system', content: sys }, { role: 'user', content: '给一个事件' }],
        temperature: 1.0
      })
    }).then(function (r) { return r.json(); }).then(function (j) {
      var txt = j.choices && j.choices[0] && j.choices[0].message ? j.choices[0].message.content : '';
      var a = txt.indexOf('{'), b = txt.lastIndexOf('}');
      var obj = null;
      if (a >= 0 && b > a) { try { obj = JSON.parse(txt.slice(a, b + 1)); } catch (e) { obj = null; } }
      ui.chat.pop();
      if (!obj || !S.setCustomEvent(st, obj)) {
        toast('大模型返回格式不对，改用内置事件');
        S.genEvent(st);
      }
      save(); renderAll(); showEvent();
    }).catch(function (err) {
      ui.chat.pop();
      toast('调用失败，改用内置事件');
      S.genEvent(st);
      save(); renderAll(); showEvent();
      console.warn(err);
    });
  }

  function sendChat() {
    var input = $('chatInput');
    if (!input) return;
    var q = input.value.trim();
    if (!q) return;
    input.value = '';
    ui.chat.push({ role: 'me', text: q });
    renderAll();

    if (!llm.enabled || !llm.key) {
      ui.chat.push({ role: 'ai', text: localAnswer(q) });
      renderAll();
      scrollChat();
      return;
    }
    ui.chat.push({ role: 'ai', text: '……' });
    renderAll();
    scrollChat();

    var ctx = '你现在是一款手机模拟经营游戏的顾问。先在心里按维度评估一遍（现金跑道、库存与产能、品牌、价位段覆盖、研发进度、地区机会、竞品动作、负债利息），再回答。' +
      '回答用简体中文，200 字以内，至少给出两个带具体数字的判断，不要空话。局面数据（JSON）：' +
      JSON.stringify(situationData());

    fetch(llm.baseUrl.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + llm.key },
      body: JSON.stringify({
        model: llm.model,
        messages: [
          { role: 'system', content: ctx },
          { role: 'user', content: q }
        ],
        temperature: 0.8
      })
    }).then(function (r) { return r.json(); }).then(function (j) {
      var txt = j.choices && j.choices[0] && j.choices[0].message ? j.choices[0].message.content : '接口返回异常：' + JSON.stringify(j).slice(0, 120);
      ui.chat[ui.chat.length - 1].text = txt;
      renderAll();
      scrollChat();
    }).catch(function (err) {
      ui.chat[ui.chat.length - 1].text = '调用失败：' + err.message + '\n（双击 html 打开时浏览器可能拦截跨域请求，可以用 python -m http.server 起个本地服务再试）';
      renderAll();
      scrollChat();
    });
  }

  function scrollChat() {
    var el = $('chatLog');
    if (el) el.scrollTop = el.scrollHeight;
  }

  /* ---------------- 设置 / 帮助 ---------------- */
  /* ---------------- 战绩卡（V3.5.0） ----------------
   * canvas 画一张品牌战绩图，toDataURL 后触发下载。jsdom 的 canvas 是桩时降级为不抛错。 */
  function makeScorecard() {
    if (!st) return null;
    try {
      var cv = document.createElement('canvas');
      cv.width = 680; cv.height = 400;
      var c = cv.getContext && cv.getContext('2d');
      if (!c) { toast('战绩卡生成失败：当前环境不支持画布'); return null; }
      c.fillStyle = '#0b1220'; c.fillRect(0, 0, 680, 400);
      c.fillStyle = themeAccentColor(); c.fillRect(0, 0, 680, 6);
      c.fillStyle = '#e6edf5'; c.font = 'bold 30px sans-serif';
      c.fillText(st.brandName + ' · 战绩卡', 36, 64);
      c.fillStyle = '#8b98aa'; c.font = '15px sans-serif';
      c.fillText(D.VERSION + ' · ' + S.dateString(st.day) + ' · ' + (st.difficulty ? st.difficulty.name : ''), 36, 92);
      var rows = [
        ['年份', st.year + ' 年'],
        ['现金', m(st.cash)],
        ['品牌值', st.brand.toFixed(1)],
        ['累计销量', un(st.stats.units) + ' 台'],
        ['发布机型', st.stats.launched + ' 款'],
        ['达成成就', (st.milestones || []).length + ' / ' + D.MILESTONES.length]
      ];
      var y = 148;
      rows.forEach(function (r) {
        c.fillStyle = '#8b98aa'; c.font = '16px sans-serif'; c.fillText(r[0], 40, y);
        c.fillStyle = '#e6edf5'; c.font = 'bold 24px sans-serif'; c.fillText(String(r[1]), 220, y);
        y += 40;
      });
      c.fillStyle = themeAccentColor(); c.fillRect(36, 372, 608, 2);
      var url = cv.toDataURL('image/png');
      ui.lastCard = url || '';
      if (!url || String(url).indexOf('data:image') !== 0) {
        toast('战绩卡生成失败：当前环境不支持画布导出');
        return null;
      }
      var a = document.createElement('a');
      a.href = url;
      a.download = '战绩卡-' + st.brandName + '-' + st.year + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast('战绩卡已生成，开始下载');
      return url;
    } catch (e) {
      toast('战绩卡生成失败：' + (e && e.message));
      return null;
    }
  }

  /* 经营月报：弹窗查看（新增） */
  function showMonthReport(i) {
    if (!st) return;
    var reps = st.monthReports || [];
    var r = reps[i] || reps[0];
    if (!r) { toast('还没有月报，推进到下一个月度结算后再看'); return; }
    var pf = r.profit >= 0 ? '+' : '';
    var rows = [
      ['月销量', un(r.units) + ' 台'],
      ['月营收 / 月成本', m(r.revenue) + ' / ' + m(r.cost)],
      (r.services > 0 ? ['服务收入', m(r.services)] : null),
      ['月净利', '<span class="' + (r.profit >= 0 ? 'good' : 'bad') + '">' + pf + m(r.profit) + '</span>'],
      ['期末现金', m(r.cash)],
      ['品牌值 / 中国份额', r.brand + ' · ' + r.share + '%'],
      ['期末库存', comma(r.stock) + ' 台' + (r.cover != null ? ' · 可售 ' + r.cover + ' 天' : '') + (r.targetCover != null ? '（目标 ' + r.targetCover + ' 天）' : '')],
      ['产能 / 缺口天数', comma(r.capacity) + ' 台/天 · ' + (r.capShortDays || 0) + ' 天'],
      ['缺货丢单 / 缺货天数', comma(r.lost || 0) + ' 台 · ' + (r.stockoutDays || 0) + ' 天']
    ];
    var top = (r.top || []).map(function (t) { return esc(t.name) + '（日销 ' + comma(t.sales) + ' · 库存 ' + comma(t.stock) + '）'; }).join('；');
    var list = reps.slice(0, 12).map(function (x, k) {
      return '<button class="btn small' + (k === i ? ' primary' : '') + '" data-action="month-report" data-i="' + k + '">' + esc(x.label) + ' · ' + un(x.units) + '台</button>';
    }).join('');
    openModal('<h3>经营月报 · ' + esc(r.label) + '</h3>' +
      '<div class="stat-list" style="margin-top:10px">' + rows.filter(Boolean).map(function (x) { return statLine(x[0], x[1], ''); }).join('') + '</div>' +
      (top ? '<div class="hint" style="margin-top:8px">当月热销：' + top + '</div>' : '') +
      (reps.length > 1 ? '<div class="panel-title" style="margin:12px 0 6px"><span class="hint">历史月报（共 ' + reps.length + ' 期）</span></div>' +
        '<div class="row wrap" style="gap:6px">' + list + '</div>' : '') +
      '<div class="modal-options" style="grid-template-columns:1fr 1fr">' +
        '<button class="btn good" data-action="month-report-png" data-i="' + (reps.indexOf(r) < 0 ? 0 : reps.indexOf(r)) + '">导出图片</button>' +
        '<button class="btn primary" data-action="close">关闭</button>' +
      '</div>');
  }

  /* 经营月报：导出 PNG（仿战绩卡） */
  function makeMonthReportCard(i) {
    if (!st) return null;
    var reps = st.monthReports || [];
    var r = reps[i] || reps[0];
    if (!r) { toast('还没有月报可导出'); return null; }
    try {
      var cv = document.createElement('canvas');
      cv.width = 680; cv.height = 560;
      var c = cv.getContext && cv.getContext('2d');
      if (!c) { toast('月报图片生成失败：当前环境不支持画布'); return null; }
      c.fillStyle = '#0b1220'; c.fillRect(0, 0, 680, 560);
      c.fillStyle = themeAccentColor(); c.fillRect(0, 0, 680, 6);
      c.fillStyle = '#e6edf5'; c.font = 'bold 28px sans-serif';
      c.fillText(st.brandName + ' · 经营月报', 36, 60);
      c.fillStyle = '#8b98aa'; c.font = '15px sans-serif';
      c.fillText(r.label + ' · ' + D.VERSION + ' · ' + (st.difficulty ? st.difficulty.name : ''), 36, 88);
      var rows = [
        ['月销量', un(r.units) + ' 台'],
        ['月营收 / 月净利', m(r.revenue) + ' / ' + (r.profit >= 0 ? '+' : '') + m(r.profit)],
        (r.services > 0 ? ['服务收入', m(r.services)] : null),
        ['期末现金', m(r.cash)],
        ['品牌 / 中国份额', r.brand + ' / ' + r.share + '%'],
        ['期末库存', comma(r.stock) + ' 台' + (r.cover != null ? '（可售 ' + r.cover + ' 天）' : '')],
        ['产能缺口 / 缺货', (r.capShortDays || 0) + ' 天 / ' + (r.stockoutDays || 0) + ' 天'],
        ['缺货丢单', comma(r.lost || 0) + ' 台']
      ];
      var y = 144;
      rows.filter(Boolean).forEach(function (x) {
        c.fillStyle = '#8b98aa'; c.font = '16px sans-serif'; c.fillText(x[0], 40, y);
        c.fillStyle = '#e6edf5'; c.font = 'bold 22px sans-serif'; c.fillText(String(x[1]), 260, y);
        y += 46;
      });
      c.fillStyle = themeAccentColor(); c.fillRect(36, 520, 608, 2);
      var url = cv.toDataURL('image/png');
      ui.lastMonthCard = url || '';
      if (!url || String(url).indexOf('data:image') !== 0) {
        toast('月报图片生成失败：当前环境不支持画布导出');
        return null;
      }
      var a = document.createElement('a');
      var lab = String(r.label || '').replace(/ 年 /g, '-').replace(/ 月 /g, '-').replace(/ 日.*$/, '').replace(/[^0-9A-Za-z\-]/g, '');
      a.href = url;
      a.download = '月报-' + st.brandName + '-' + (lab || r.day) + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast('月报图片已生成，开始下载');
      return url;
    } catch (e) {
      toast('月报图片生成失败：' + (e && e.message));
      return null;
    }
  }

  function viewSettings() {
    return '<div class="grid g-2" style="align-items:start">' +
      '<div class="panel"><div class="panel-title"><span class="t">存档</span></div>' +
        '<div class="row wrap" style="gap:8px">' +
          '<button class="btn" data-action="save">立即保存</button>' +
          '<button class="btn" data-action="export">导出文件</button>' +
          '<button class="btn" data-action="import">导入文件</button>' +
          '<button class="btn" data-action="save-code">生成存档码</button>' +
          '<button class="btn" data-action="import-code-open">从存档码导入</button>' +
          '<button class="btn good" data-action="scorecard">生成战绩卡</button>' +
          '<button class="btn danger" data-action="newgame">新开一局</button>' +
        '</div>' +
        '<p class="hint" style="margin-top:12px">存档保存在浏览器 localStorage，每天推进时自动保存。换设备用「存档码」复制粘贴，或导出 JSON 文件。</p>' +
      '</div>' +
      // 界面主题色（默认蓝保持原版配色）：只改界面强调色 / 背景光晕 / 玻璃底色，不进存档
      '<div class="panel" id="settingsTheme"><div class="panel-title"><span class="t">界面主题色</span><span class="hint">随时可切 · 自动记住 · 默认蓝为原版配色</span></div>' +
        '<p class="hint" style="margin:0 0 10px">只改界面强调色、背景光晕与柔光玻璃底色，不改机身配色，不影响数值和存档。</p>' +
        themeCardsHtml() +
      '</div>' +
      // 玩法配置（V3.11.7）：自动生产 / 自动扩产 / 自动定价 / 需求波动 / 友商消息
      '<div class="panel" id="settingsPlay"><div class="panel-title"><span class="t">玩法配置</span><span class="hint">随时可改 · 自动保存</span></div>' +
        (function () {
          var dmId = st.demandMode || 'normal';
          var dmDef = (D.DEMAND_MODES || []).filter(function (x) { return x.id === dmId; })[0] || { desc: '' };
          var rnId = st.rivalNews || 'std';
          var rnDef = (D.RIVAL_NEWS_MODES || []).filter(function (x) { return x.id === rnId; })[0] || { desc: '' };
          var lastRival = (st.rivalNewsLog || [])[0];
          var autoOn = st.autoProduction !== false;
          var capOn = st.autoCapacity !== false;
          var rivalAutoReady = !!(st.aiRivals && st.rivalCounterplay !== false);
          return '' +
            '<div class="setting-row"><div><b>自动生产</b><span class="hint">按各机型「库存策略天数」自动排产：库存低了加速补，库存高了放慢生产主动消化。</span></div>' +
              '<button class="btn small' + (autoOn ? ' good' : '') + '" data-action="toggle-auto" data-key="autoProduction">' + (autoOn ? '开' : '关') + '</button></div>' +
            '<div class="setting-row"><div><b>自动扩产</b><span class="hint">自动生产时排产超过产能，按缺口自动买产能：每 100 台/天 花 ¥15 万，3 天最多买一次；现金买完仍留一半且不少于 ¥2000 万。' +
              (autoOn ? '' : '<b style="color:var(--warn)">（自动生产关着，此项不生效）</b>') + '</span></div>' +
              '<button class="btn small' + (capOn ? ' good' : '') + '" data-action="toggle-auto" data-key="autoCapacity"' + (autoOn ? '' : ' disabled') + '>' + (capOn ? '开' : '关') + '</button></div>' +
            '<div class="setting-row"><div><b>自动定价</b><span class="hint">每 7 天按库存与竞品自动微调售价。</span></div>' +
              '<button class="btn small' + (st.autoPrice ? ' good' : '') + '" data-action="toggle-auto" data-key="autoPrice">' + (st.autoPrice ? '开' : '关') + '</button></div>' +
            '<div class="setting-row"><div><b>自动应对对手动作</b><span class="hint">开启后，新出现的对手应对卡会按规则自动处理：价格战有同价位机型可跟就自动 9.2 折跟价促销，否则现金充足时投公关、不充足则忽略。（默认关）' +
              (rivalAutoReady ? '' : '<b style="color:var(--warn)">（需先开启「竞品 AI 策略」和「活的对手」才生效）</b>') + '</span></div>' +
              '<button class="btn small' + (st.autoRival ? ' good' : '') + '" data-action="toggle-auto" data-key="autoRival"' + (rivalAutoReady ? '' : ' disabled') + '>' + (st.autoRival ? '开' : '关') + '</button></div>' +
            '<div class="setting-row"><div><b>需求波动</b><span class="hint">' + esc(dmDef.desc) + '</span></div>' +
              '<div class="row" style="gap:6px">' + (D.DEMAND_MODES || []).map(function (x) {
                return '<button class="btn small' + (x.id === dmId ? ' primary' : '') + '" data-action="set-demand" data-v="' + x.id + '">' + esc(x.name) + '</button>';
              }).join('') + '</div></div>' +
            '<div class="setting-row"><div><b>友商消息</b><span class="hint">' + esc(rnDef.desc) + ' · 在「市场 → 行业情报」查看' +
              (lastRival ? '<br>最近一条：' + esc(lastRival.text) : '') + '</span></div>' +
              '<div class="row" style="gap:6px">' + (D.RIVAL_NEWS_MODES || []).map(function (x) {
                return '<button class="btn small' + (x.id === rnId ? ' primary' : '') + '" data-action="set-rivalnews" data-v="' + x.id + '">' + esc(x.name) + '</button>';
              }).join('') + '</div></div>' +
            (function () {
              var evId = st.eventMode || 'std';
              var evDef = (D.EVENT_MODES || []).filter(function (x) { return x.id === evId; })[0] || { desc: '' };
              var sckId = st.shockMode || 'std';
              var sckDef = (D.SHOCK_MODES || []).filter(function (x) { return x.id === sckId; })[0] || { desc: '' };
              var agId = st.rivalAggr || 'std';
              var agDef = (D.RIVAL_AGGR_MODES || []).filter(function (x) { return x.id === agId; })[0] || { desc: '', name: '' };
              var cpReady = st.aiRivals && st.rivalCounterplay !== false;
              return '' +
                '<div class="setting-row"><div><b>随机事件频率</b><span class="hint">' + esc(evDef.desc) + '</span></div>' +
                  '<div class="row" style="gap:6px">' + (D.EVENT_MODES || []).map(function (x) {
                    return '<button class="btn small' + (x.id === evId ? ' primary' : '') + '" data-action="set-eventmode" data-v="' + x.id + '">' + esc(x.name) + '</button>';
                  }).join('') + '</div></div>' +
                '<div class="setting-row"><div><b>市场波动频率</b><span class="hint">' + esc(sckDef.desc) + '</span></div>' +
                  '<div class="row" style="gap:6px">' + (D.SHOCK_MODES || []).map(function (x) {
                    return '<button class="btn small' + (x.id === sckId ? ' primary' : '') + '" data-action="set-shockmode" data-v="' + x.id + '">' + esc(x.name) + '</button>';
                  }).join('') + '</div></div>' +
                '<div class="setting-row"><div><b>对手攻势强度</b><span class="hint">' + esc(agDef.desc || '') +
                  (cpReady ? '' : '<b style="color:var(--warn)">（需先开启「竞品 AI 策略」和「活的对手」才生效）</b>') +
                  '</span></div>' +
                  '<div class="row" style="gap:6px">' + (D.RIVAL_AGGR_MODES || []).map(function (x) {
                    return '<button class="btn small' + (x.id === agId ? ' primary' : '') + '" data-action="set-rivalaggr" data-v="' + x.id + '"' + (cpReady ? '' : ' disabled') + '>' + esc(x.name) + '</button>';
                  }).join('') + '</div></div>';
            })() +
            '<p class="hint" style="margin-top:2px">当前产能上限 <b>' + comma(st.capacity) + '</b> 台/天' + (st.capShort > 1 ? ' · <b style="color:var(--warn)">排产超出 ' + comma(st.capShort) + ' 台/天</b>' : '') + '，可在仪表盘「调整产能」里手动追加。</p>';
        })() +
      '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">对手策略</span><span class="hint">开局后也能随时改</span></div>' +
        '<label class="row" style="gap:10px;align-items:flex-start;cursor:pointer;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--panel-2)">' +
          '<input type="checkbox" id="counterOn"' + (st.rivalCounterplay === false ? '' : ' checked') +
          (st.aiRivals ? '' : ' disabled') + ' style="margin-top:3px">' +
          '<span><b>对手反制（活的对手）</b><span class="hint" style="display:block">竞品按性格针对你：发动价格战、发对标机、提前发布、技术发布会等，并会在「行业情报」生成「对手动作应对卡」（跟价促销 / 公关投放 / 忽略）。关掉后对手只按自己的节奏发新机，应对卡、对手攻势强度也一并停用，适合「平行宇宙」安静经营。' +
          (st.aiRivals ? '' : '<b style="color:var(--warn)">（竞品 AI 策略为关，此项不生效）</b>') + '</span></span>' +
        '</label>' +
        '<div class="stat-list" style="margin-top:10px">' +
          statLine('竞品 AI 策略（开局选项）', st.aiRivals ? '开' : '关', st.aiRivals ? '' : 'warn') +
          statLine('对手反制', st.rivalCounterplay === false ? '关' : '开', st.rivalCounterplay === false ? 'warn' : 'good') +
        '</div>' +
      '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">成就</span><span class="hint">' +
        (st.milestones || []).length + ' / ' + D.MILESTONES.length + ' 已达成</span></div>' +
        D.MILESTONES.map(function (mm) {
          var done = (st.milestones || []).indexOf(mm.id) >= 0;
          return '<div class="stat-line ach-row"><span class="lab">' + (done ? '✓ ' : '○ ') + esc(mm.name) +
            ' <span class="hint">' + esc(mm.desc) + '</span></span>' +
            '<span class="val ' + (done ? 'good' : '') + '">' + (done ? '已达成' : '未达成') + '</span></div>';
        }).join('') +
      '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">天降馅饼</span><span class="hint">按当前估值直接补现金</span></div>' +
        '<p class="hint">不换难度、不影响成就，就是有人愿意给你钱。玩崩了可以从这里续上。</p>' +
        '<div class="stat-list">' +
          statLine('当前估值', m(S.valuation(st)), '') +
          statLine('已领次数', (st.mannaUsed || 0) + ' 次', '') +
        '</div>' +
        '<div class="row wrap" style="gap:8px;margin-top:10px">' +
          '<button class="btn" data-action="manna" data-pct="0.05">补 5%</button>' +
          '<button class="btn" data-action="manna" data-pct="0.1">补 10%</button>' +
          '<button class="btn" data-action="manna" data-pct="0.25">补 25%</button>' +
        '</div>' +
      '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">版本存档</span><span class="hint">最近 6 个，发布/改款前自动记录</span></div>' +
        '<div class="row" style="margin-bottom:10px"><button class="btn small" data-action="snapshot">立即存档</button></div>' +
        (function () {
          var list = loadSnaps();
          if (!list.length) return '<div class="hint">还没有存档。发布第一款手机时会自动记录。</div>';
          return list.map(function (s, i) {
            return '<div class="stat-line" style="margin-bottom:6px"><span class="lab">' + esc(s.date) + ' · ' + esc(s.label) +
              '</span><span class="val"><button class="btn small" data-action="restore" data-i="' + i + '">回档</button></span></div>';
          }).join('');
        })() +
      '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">挑战码</span><span class="hint">同种子对战</span></div>' +
        '<p class="hint">把链接发给朋友，他打开后是同一个市场（同样的随机数、难度、出身、调性）。各玩各的，最后比品牌值和累计销量。</p>' +
        '<div class="stat-list">' + statLine('当前种子', String(st.seed), '') + '</div>' +
        '<button class="btn" style="margin-top:10px" data-action="challenge-code">生成挑战码</button>' +
      '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">AI 顾问</span></div>' +
        '<div class="stat-list">' + statLine('当前模式', llm.enabled ? '大模型' : '本地规则', '') + '</div>' +
        '<label class="row" style="gap:10px;align-items:flex-start;cursor:pointer;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--panel-2);margin-top:10px">' +
          '<input type="checkbox" id="aiRemindOn"' + (aiCfg.remind ? ' checked' : '') + ' style="margin-top:3px">' +
          '<span><b>AI 自动提醒</b><span class="hint" style="display:block">推进时按条件提示：现金断供、缺货、研发待定型、竞品新机/降价、海外可进、子品牌超价、利息吃紧与提前还款。每次最多 2 条，同条件 30 天内不重复。</span></span>' +
        '</label>' +
        '<label class="row" style="gap:10px;align-items:flex-start;cursor:pointer;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--panel-2);margin-top:8px">' +
          '<input type="checkbox" id="aiBriefOn"' + (aiCfg.brief ? ' checked' : '') + ' style="margin-top:3px">' +
          '<span><b>AI 自动简报（LLM）</b><span class="hint" style="display:block">开启大模型并填 Key 后，每次推进自动要一段 3 条以内的简报，显示在顾问页顶部；失败静默回退规则简报，同一局面 7 天内不重复请求。</span></span>' +
        '</label>' +
        '<label class="field" style="margin-top:10px"><span class="field-label">开关</span>' +
          '<select id="llmOn"><option value="0"' + (!llm.enabled ? ' selected' : '') + '>关闭（本地规则）</option>' +
          '<option value="1"' + (llm.enabled ? ' selected' : '') + '>开启（OpenAI 兼容接口）</option></select></label>' +
        '<label class="field" style="margin-top:10px"><span class="field-label">Base URL</span><input id="llmUrl" type="text" value="' + esc(llm.baseUrl) + '"></label>' +
        '<label class="field" style="margin-top:10px"><span class="field-label">API Key</span><input id="llmKey" type="password" value="' + esc(llm.key) + '"></label>' +
        '<label class="field" style="margin-top:10px"><span class="field-label">模型</span><input id="llmModel" type="text" value="' + esc(llm.model) + '"></label>' +
        '<button class="btn" style="margin-top:10px" data-action="save-llm">保存</button>' +
        '<p class="hint" style="margin-top:10px">Key 只存在本机浏览器。双击打开 html 时，浏览器可能因为跨域拦截请求；需要真实调用可以用本地服务器打开。</p>' +
      '</div>' +
    '</div>';
  }

  function viewHelp() {
    var hi = st ? (st.day % D.HINTS.length) : 0;
    var tips = [];
    for (var ti = 0; ti < 3; ti++) tips.push(D.HINTS[(hi + ti) % D.HINTS.length]);
    return '<div class="panel" style="max-width:820px"><div class="panel-title"><span class="t">怎么玩</span></div>' +
      '<p class="muted">你是一家 2010 年成立的手机公司。目标：活到 2027 年，并且让品牌站上第一梯队。</p>' +
      '<div class="stat-list" style="margin-top:12px;gap:12px">' +
        '<div><b>1. 立项</b><div class="hint">先选品类（直板 / 平板 / 游戏机 / 折叠），再选芯片、屏幕、相机、电池、材质和特性。右边实时算成本、厚度、重量和预估日销。价格定得越低于同价位对手，首发越容易起量。</div></div>' +
        '<div><b>2. 推进</b><div class="hint">每回合推进 N 天（1–7 天、15 天、30 天）。每天都会按真实需求模型结算销量、现金流和口碑。断货、舆情、价格战会打断快进，市场波动只会出现在新闻里。</div></div>' +
        '<div><b>3. 产能</b><div class="hint">销量上限由产能决定。缺货会漏单，库存积压会压现金。看「日销」和「库存」两个数就够了。</div></div>' +
        '<div><b>4. 口碑</b><div class="hint">口碑由「同价位性价比 + 品牌 + 短板」决定。发热、内存小、电池小都会扣分。口碑会反过来影响品牌值。</div></div>' +
        '<div><b>5. 品牌与子品牌</b><div class="hint">主品牌决定你的调性。想打低价市场又不想拉低主品牌，可以开子品牌——它有独立的品牌值和受众，但一样要花钱养。</div></div>' +
        '<div><b>6. 生存</b><div class="hint">现金跌破授信会触发资金危机。接受注资、裁员收缩都能活下来，但都有代价。</div></div>' +
      '</div>' +
      '<p class="hint" style="margin-top:16px">快捷键：空格推进一回合，Esc 关闭弹窗。</p>' +
      '<div class="divider" style="margin:14px 0"></div>' +
      '<div class="panel-title" style="margin:0 0 8px"><span class="hint">小贴士（每天轮换）</span></div>' +
      tips.map(function (t) { return '<div class="hint" style="margin-bottom:4px">· ' + esc(t) + '</div>'; }).join('') +
    '</div>';
  }

  function viewGameOver() {
    var g = st.gameOver;
    return '<div class="over-screen"><div>' +
      '<h2>公司清算</h2>' +
      '<p class="muted">' + esc(g.reason) + '</p>' +
      '<div class="panel" style="display:inline-block;text-align:left;margin-top:16px">' +
        statLine('经营天数', comma(st.day) + ' 天', '') +
        statLine('累计销量', un(st.stats.units) + ' 台', '') +
        statLine('累计营收', m(st.stats.revenue), '') +
        statLine('发布机型', st.stats.launched + ' 款', '') +
        statLine('最高月销', un(st.stats.bestMonth) + ' 台', '') +
      '</div>' +
      '<div style="margin-top:20px"><button class="btn primary" data-action="newgame">重新开始</button></div>' +
    '</div></div>';
  }

  function viewFinish() {
    var grade = st.brand >= 85 ? 'S' : st.brand >= 70 ? 'A' : st.brand >= 55 ? 'B' : st.brand >= 35 ? 'C' : 'D';
    var word = {
      S: '你成了这个行业绕不开的名字。发布会还没开，热搜已经预定。',
      A: '一线品牌，稳坐牌桌。别人出牌之前，会先看你的动作。',
      B: '活得不错。有稳定的用户群，也有被替代的风险。',
      C: '还在牌桌上，但桌子越来越挤。',
      D: '坚持到了最后一天，虽然规模不大，但至少没倒下。'
    }[grade];

    // V3.27.16：首次进入结算页自动收录名人堂（st.hallSaved 幂等；不在此触发 renderAll）
    if (!st.hallSaved && !st.sandboxCustom && simHas('hallArchive') && simHas('hallRecord')) {
      try {
        var arch0 = S.hallArchive(st);
        var hall0 = hallLoad();
        S.hallRecord(hall0, arch0);
        hallSave(hall0);
        st.hallSaved = true;
        save();
      } catch (eHall) { /* 收录失败不阻断结算，下次进入再试 */ }
    }

    var archiveHtml = '<div class="panel" id="finArchive"><div class="hint">品牌档案生成中……</div></div>';
    try {
      if (simHas('hallArchive')) {
        var arch = S.hallArchive(st);
        if (arch) archiveHtml = finArchiveHtml(arch);
      }
    } catch (eArch) {}
    var carryHtml = '';
    try { carryHtml = hallCarryHtml(); } catch (eCarry) {}

    return '<div class="over-screen"><div>' +
      '<div class="start-kicker">2027 · 收官</div>' +
      '<h2>品牌评级 ' + grade + '</h2>' +
      '<p class="muted">' + esc(word) + '</p>' +
      '<div class="panel" style="display:inline-block;text-align:left;margin-top:18px;min-width:360px">' +
        statLine('经营天数', comma(st.day) + ' 天', '') +
        statLine('最终品牌值', st.brand.toFixed(1), 'good') +
        statLine('累计销量', un(st.stats.units) + ' 台', '') +
        statLine('累计营收', m(st.stats.revenue), '') +
        statLine('发布机型', st.stats.launched + ' 款', '') +
        statLine('最高中国份额', pct(st.stats.bestShare), '') +
        statLine('最高单月销量', un(st.stats.bestMonth) + ' 台', '') +
        statLine('达成成就', st.milestones.length + ' / ' + D.MILESTONES.length, '') +
      '</div>' +
      '<div class="finish-extra">' + archiveHtml + carryHtml + '</div>' +
      '<div style="margin-top:20px"><button class="btn primary" data-action="newgame">再来一局</button></div>' +
    '</div></div>';
  }

  function finArchiveHtml(a) {
    var gradeCls = { S: 'good', A: 'good', B: '', C: 'warn', D: 'bad' }[a.grade] || '';
    var dims = a.dims || {};
    return '<div class="panel" id="finArchive">' +
      '<div class="panel-title"><span class="t">品牌档案 · 四维评分</span>' +
        '<span class="hint">综合 ' + Math.round(fnum(a.total)) + ' 分 · 评级 ' +
        '<b class="tag ' + gradeCls + '">' + esc(a.grade || 'D') + '</b></span></div>' +
      '<div class="hr-dims" style="margin:6px 0 12px">' +
        dimBarHtml('市场份额', dims.share) +
        dimBarHtml('盈利能力', dims.profit) +
        dimBarHtml('创新能力', dims.innovation) +
        dimBarHtml('用户口碑', dims.rating) +
      '</div>' +
      '<div class="stat-list">' +
        statLine('累计销量', un(a.units)) +
        statLine('累计营收', m(a.revenue)) +
        statLine('累计利润', m(a.profit), fnum(a.profit) >= 0 ? 'good' : 'bad') +
        statLine('最高份额', pct(fnum(a.bestShare))) +
        statLine('发布机型', fnum(a.launched) + ' 款') +
      '</div></div>';
  }

  function hallTemplateOptions(h) {
    var tpls = [];
    if (simHas('hallUnlockedTemplates')) {
      try { tpls = S.hallUnlockedTemplates(h) || []; } catch (e) { tpls = []; }
    }
    if (!tpls.length) {
      var ids = h.unlockedTemplates || [];
      tpls = (D.START_TEMPLATES || []).filter(function (t) { return ids.indexOf(t.id) >= 0; });
    }
    return tpls;
  }

  function hallCarryHtml() {
    var h = hallLoad();
    var techN = 0;
    if (simHas('hallTechCarry')) {
      try { techN = Math.floor(fnum(S.hallTechCarry(st))); } catch (e) {}
    }
    var legs = D.LEGACIES || [];
    var legHtml = '<label class="legacy-opt"><input type="radio" name="hallLegacy" value="" checked>' +
      '<span><b>不带走品牌遗产</b><span class="hint">只保留名人堂档案，不附加开局加成</span></span></label>';
    legs.forEach(function (lg) {
      legHtml += '<label class="legacy-opt"><input type="radio" name="hallLegacy" value="' + esc(lg.id) + '">' +
        '<span><b>' + esc(lg.name) + '</b><span class="hint">' + esc(lg.desc || '') + '</span></span></label>';
    });
    var tpls = hallTemplateOptions(h);
    var tplOpts = '<option value="">不使用开局模板</option>' + tpls.map(function (t) {
      return '<option value="' + esc(t.id) + '">' + esc(t.name) + '（' + esc(t.need || '') + '）</option>';
    }).join('');
    return '<div class="panel" id="hallCarry">' +
      '<div class="panel-title"><span class="t">传承选择</span>' +
      '<span class="hint">结算后可带走 25% 技术点（上限 20）、一项品牌遗产与已解锁开局模板</span></div>' +
      '<label class="legacy-opt"><input type="checkbox" id="hallTechCarry" ' + (techN <= 0 ? 'disabled' : '') + '>' +
        '<span><b>技术传承：带走 25% 技术点（+' + techN + ' 点，上限 20）</b>' +
        (techN <= 0 ? '<span class="hint">当前没有可传承的技术点</span>' : '') + '</span></label>' +
      '<div class="field-label" style="margin:12px 0 6px">品牌遗产（单选）</div>' +
      '<div class="legacy-list">' + legHtml + '</div>' +
      '<div class="field" style="margin-top:12px"><span class="field-label">开局模板</span>' +
        '<select id="hallTemplate" class="pace-select">' + tplOpts + '</select>' +
        '<span class="hint">模板由名人堂历史最佳成绩解锁；不满足解锁条件时不可选。</span></div>' +
      '<div class="sub-actions" style="margin-top:12px">' +
        '<button type="button" class="btn primary" data-action="hall-restart">带着传承开启下一局</button>' +
        '<span class="hint">将进入新局确认；未选择传承时与普通重开一致。</span>' +
      '</div></div>';
  }

  /* ---------------- V3.27.16 财务 / 供应链 / 社区 / 团队 / 名人堂 视图 ---------------- */
  function finTable(rows) {
    return '<table class="fin-table"><thead><tr><th>项目</th><th class="num">金额</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var val = (r.value == null || !isFinite(Number(r.value))) ? '—' : m(Number(r.value));
        return '<tr class="' + (r.rowCls || '') + '"><td class="' + (r.sub ? 'fin-sub' : '') + '">' +
          esc(r.label) + '</td><td class="num ' + (r.cls || '') + '">' + val + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function viewFinance() {
    ensureSys('finEnsure');
    var fm = simCall('finMetrics', [st], null);
    if (!fm) {
      fm = {
        cash: st.cash, debt: st.debt || 0, fixedDaily: 0, avgGross: null,
        breakevenUnits: null, avgDailySales: 0, breakevenOk: null,
        burnRate: 0, runwayDays: 9999, forecast: [], forecast90: st.cash,
        warn: null, warnText: '', quarters: []
      };
    }
    var warnHtml = fm.warn
      ? '<div id="finWarn" class="alert ' + fm.warn + '"><span>' + esc(fm.warnText || '') + '</span></div>'
      : '<div id="finWarn" hidden></div>';

    var beTxt = (fm.breakevenUnits == null || !isFinite(fm.breakevenUnits))
      ? '无法估算（单台毛利为负）' : comma(fm.breakevenUnits) + ' 台/天';
    var beCls = fm.breakevenOk == null ? '' : (fm.breakevenOk ? 'good' : 'bad');
    var runwayTxt = (!isFinite(fm.runwayDays) || fm.runwayDays >= 9999) ? '安全' : Math.round(fm.runwayDays) + ' 天';
    var burnPos = fnum(fm.burnRate) >= 0;
    var kpis = '<div class="kpis" id="finSummary">' +
      kpiHtml('账上现金', m(fm.cash), '负债 ' + m(fm.debt || 0)) +
      kpiHtml('盈亏平衡销量', beTxt, '当前日均 ' + comma(fm.avgDailySales) + ' 台', beCls) +
      kpiHtml('近 30 天净现金流', (burnPos ? '+' : '') + m(fm.burnRate) + '/天',
        burnPos ? '现金在增加' : '处于烧钱阶段', burnPos ? 'good' : 'bad') +
      kpiHtml('现金安全垫', runwayTxt, fnum(fm.runwayDays) < 0 ? '现金已为负' : '按近 30 天烧钱速度') +
      kpiHtml('90 天预测现金', m(fm.forecast90),
        fm.warn === 'bad' ? '预警：预测现金可能转负' : (fm.warn === 'warn' ? '安全垫偏薄' : '线性外推'),
        fm.warn === 'bad' ? 'bad' : (fm.warn === 'warn' ? 'warn' : 'good')) +
      '</div>';

    var chart = '<div class="panel"><div class="panel-title"><span class="t">90 天现金预测</span>' +
      '<span class="hint">按近 30 天日均净现金流线性外推</span></div>' +
      '<div class="chart-box"><canvas id="finChart"></canvas></div>' +
      '<div class="hint">预测不包含未来融资、借款、大促预算、备料与并购等一次性收支。</div></div>';

    var qs = (fm.quarters || []).slice(0, 4);
    var tables = '<div id="finTables">';
    if (!qs.length) {
      tables += '<div class="panel"><div class="hint">首份季报将在下一个季度开始时自动生成（每季末自动出表）。</div></div>';
    }
    qs.forEach(function (q) {
      tables += '<div class="panel fin-q"><div class="panel-title"><span class="t">' +
        esc(q.label || ('第 ' + (q.q || '?') + ' 季度')) + '</span>' +
        '<span class="hint">截至 ' + mdDate(q.endDay) + ' · 经营 ' + comma(q.days) + ' 天</span></div>' +
        '<div class="fin-grid">' +
          '<div><div class="fin-sub-title">利润表</div>' + finTable([
            { label: '营业收入', value: q.revenue },
            { label: '其中：手机收入', value: q.phoneRev, sub: true },
            { label: '配件与服务收入', value: fnum(q.accRev) + fnum(q.svcRev), sub: true },
            { label: '营业成本（BOM）', value: q.bom },
            { label: '营销费用', value: q.marketing },
            { label: '经营费用（含地区固定开支）', value: q.opex },
            { label: '薪资', value: q.salary },
            { label: '其他费用（更新维护/以旧换新/减值/促销等）', value: q.extra },
            { label: '利息支出', value: q.interest },
            { label: '净利润', value: q.profit, rowCls: 'fin-total', cls: fnum(q.profit) >= 0 ? 'good' : 'bad' }
          ]) + '</div>' +
          '<div><div class="fin-sub-title">资产负债表</div>' + finTable([
            { label: '现金及等价物', value: q.cashEnd },
            { label: '存货', value: q.assets && q.assets.inventory },
            { label: '固定资产', value: q.assets && q.assets.fixed },
            { label: '总资产', value: q.assets && q.assets.total, rowCls: 'fin-total' },
            { label: '负债（借款）', value: q.liab && q.liab.debt },
            { label: '所有者权益', value: q.equity, rowCls: 'fin-total' }
          ]) + '</div>' +
          '<div><div class="fin-sub-title">现金流量表</div>' + finTable([
            { label: '经营活动现金流', value: q.op },
            { label: '投资活动现金流（研发/产能）', value: q.inv },
            { label: '筹资活动现金流（借款/融资/备料等）', value: q.fin },
            { label: '现金净变动', value: q.net, rowCls: 'fin-total' },
            { label: '期末现金', value: q.cashEnd }
          ]) + '</div>' +
        '</div></div>';
    });
    tables += '</div>';
    return '<div class="grid" style="gap:14px">' + warnHtml + kpis + chart + tables + '</div>';
  }

  function drawFinChart() {
    var cv = $('finChart');
    if (!cv) return;
    var fm = simCall('finMetrics', [st], null);
    if (!fm || !Array.isArray(fm.forecast) || fm.forecast.length < 2) return;
    var pts = fm.forecast.map(function (p) { return { d: p.d, y: fnum(p.y) }; });
    drawChart(cv, pts, themeAccentColor(), { zero: false, fmt: function (v) { return m(v); } });
  }

  function viewSupply() {
    ensureSys('supplyEnsure');
    var cfg = D.SUPPLY || {};
    var idx = simCall('supplyIndex', [st], null) || { mult: 1, pct: 0, forecast30: 0, saving: 0 };
    var parts = cfg.parts || [];
    var sup = st.supply || {};
    var stock = sup.stock || {}, stockCost = sup.stockCost || {}, contracts = sup.contracts || {}, dual = sup.dual || {};
    var lot = fnum(cfg.stockLot, 10000);
    var maxStock = fnum(cfg.stockMax, 300000);
    var contractDays = fnum(cfg.contractDays, 180);
    var premium = fnum(cfg.contractPremium, 0.015);
    var phaseTxt = { low: '低价', mid: '正常', high: '高价' };

    var cards = parts.map(function (p) {
      var id = p.id;
      var cyc = simCall('supplyCycle', [st, id], null);
      var eff = simCall('supplyEffMult', [st, id], 1);
      var fc = simCall('supplyForecast', [st, id, 30], null);
      var phase = (cyc && cyc.phase) || 'mid';
      var trend = (cyc && cyc.trend) || 'flat';
      var qty = fnum(stock[id]);
      var avg = fnum(stockCost[id], 1);
      var con = contracts[id];
      var isDual = !!dual[id];
      var unit = fnum(p.unit);
      var est1 = Math.round(lot * unit * fnum(eff, 1));
      var est5 = Math.round(lot * 5 * unit * fnum(eff, 1));

      var contractHtml = (con && fnum(con.daysLeft) > 0)
        ? '<span class="tag good">锁价 ×' + fnum(con.lockMult).toFixed(2) + ' · 剩余 ' + Math.ceil(fnum(con.daysLeft)) + ' 天</span>'
        : '<button type="button" class="btn small" data-action="sup-contract" data-id="' + esc(id) + '">锁价长约 ' +
          contractDays + ' 天（升水 ' + (premium * 100).toFixed(1) + '%）</button>';
      var dualHtml = isDual
        ? '<span class="tag good">已认证双供应商（波动 -40%）</span>'
        : '<button type="button" class="btn small" data-action="sup-dual" data-id="' + esc(id) + '">认证双供应商（' +
          m(fnum(p.dualCost)) + '）</button>';

      return '<div class="panel sup-card" data-part="' + esc(id) + '">' +
        '<div class="panel-title"><span class="t">' + esc(p.name) + '</span>' +
          '<span class="hint">' + esc(p.desc || '') + '</span></div>' +
        '<div class="supply-price">' +
          '<b>×' + fnum(eff, 1).toFixed(2) + '</b>' +
          (cyc ? '<span class="hint">当前 ' + (fnum(cyc.pct) > 0 ? '+' : '') + fnum(cyc.pct) + '%</span>' : '') +
          '<span class="tag ' + phase + '">' + (phaseTxt[phase] || '正常') + '</span>' +
          (trend === 'up' ? '<span class="tag warn">↑ 上涨</span>' : trend === 'down' ? '<span class="tag good">↓ 下跌</span>' : '') +
          (fc ? '<span class="hint">30 天预测 ×' + (1 + fnum(fc.pct) / 100).toFixed(2) + '</span>' : '') +
        '</div>' +
        '<div class="stat-list" style="margin:8px 0">' +
          statLine('库存', comma(qty) + ' 台份（上限 ' + comma(maxStock) + '）') +
          statLine('库存成本均价', '×' + avg.toFixed(2)) +
        '</div>' +
        '<div class="sub-actions">' + contractHtml + dualHtml +
          '<button type="button" class="btn small" data-action="sup-stock" data-id="' + esc(id) + '" data-n="' + lot + '">备料 ' +
            comma(lot) + ' 台份（约 ' + m(est1) + '）</button>' +
          '<button type="button" class="btn small" data-action="sup-stock" data-id="' + esc(id) + '" data-n="' + (lot * 5) + '">备料 ' +
            comma(lot * 5) + ' 台份（约 ' + m(est5) + '）</button>' +
        '</div></div>';
    }).join('');

    var summary = '<div class="kpis" id="supSummary">' +
      kpiHtml('综合 BOM 指数', '×' + fnum(idx.mult, 1).toFixed(3), '按各物料权重加权') +
      kpiHtml('30 天预测', '×' + (1 + fnum(idx.forecast30) / 100).toFixed(3),
        '价格变动 ' + (fnum(idx.forecast30) > 0 ? '+' : '') + fnum(idx.forecast30) + '%') +
      kpiHtml('累计物料降本', m(fnum(idx.saving)), fnum(idx.saving) >= 0 ? '备料/锁价/双供应/团队共同效果' : '物料成本高于预期',
        fnum(idx.saving) >= 0 ? 'good' : 'bad') +
      '</div>';

    return '<div class="grid" style="gap:14px">' + summary +
      '<div class="sup-grid" id="supParts">' + cards + '</div>' +
      '<div class="panel"><div class="hint">周期价格由确定性模型驱动；锁价长约在有效期内锁定采购系数，双供应商与供应链专家可压低波动或成本。提前备料按加权均价结转 BOM，采购付款不直接进当期利润表。</div></div>' +
      '</div>';
  }

  function viewCommunity() {
    ensureSys('communityEnsure');
    var CFG = D.COMMUNITY || {};
    var cs = simCall('communityStats', [st], null);
    if (!cs) {
      cs = {
        level: 0, name: '未建社区', members: 0, membersCap: 0, loyalty: 0, loyaltyCap: 0,
        betaUsers: 0, betaBonus: 0, vote: null, voteDaysLeft: 0, voteCooldownLeft: 0,
        fansDayLeft: 0, brandGrowth: 0, demandMult: 1, ecoBonus: 0, ratingBonus: 0, buzzBonus: 0
      };
    }
    var sent = cs.sentiment || simCall('communitySentiment', [st], { score: 62, risk: 'low', msg: '' });
    var sentCls = sent.risk === 'bad' ? 'bad' : (sent.risk === 'warn' ? 'warn' : 'good');

    var summary = '<div class="kpis" id="comSummary">' +
      kpiHtml('社区等级', esc(cs.name || ('Lv.' + fnum(cs.level))),
        '成员 ' + comma(cs.members) + ' / ' + comma(cs.membersCap)) +
      kpiHtml('用户忠诚度', Math.round(fnum(cs.loyalty)) + ' / ' + Math.round(fnum(cs.loyaltyCap)),
        '影响复购、需求与生态留存') +
      kpiHtml('内测用户', comma(cs.betaUsers), '下次发布口碑加成 +' + fnum(cs.betaBonus).toFixed(1)) +
      kpiHtml('综合需求加成', '×' + fnum(cs.demandMult, 1).toFixed(2),
        '品牌成长 +' + (fnum(cs.brandGrowth) * 100).toFixed(1) + '% · 生态 +' + (fnum(cs.ecoBonus) * 100).toFixed(1) + '%') +
      kpiHtml('新机口碑/热度', '+' + fnum(cs.ratingBonus).toFixed(1) + ' / +' + fnum(cs.buzzBonus).toFixed(2),
        '投票与内测在发布时结算') +
      '</div>';

    var sentiment = '<div class="panel" id="comSentiment"><div class="panel-title"><span class="t">社区情绪</span>' +
      '<span class="tag ' + sentCls + '">' + (sent.risk === 'bad' ? '舆情危机' : sent.risk === 'warn' ? '预警' : '平稳') +
      ' · ' + Math.round(fnum(sent.score, 62)) + '</span></div>' +
      '<div class="hint">' + esc(sent.msg || '') + '</div></div>';

    var bi = simCall('communityBuildInfo', [st], null);
    var next = bi && bi.next;
    var buildDisabled = !next || (bi && bi.ok === false);
    var buildBtn = '<button type="button" class="btn small primary" data-action="com-build"' +
      (buildDisabled ? ' disabled title="' + esc((bi && bi.msg) || '已达最高等级') + '"' : '') + '>' +
      (next ? '升级社区：' + esc(next.name) + '（' + m(fnum(next.cost)) + '）' : '社区已满级') + '</button>';
    var buildReason = (bi && bi.ok === false) ? '<span class="hint">' + esc(bi.msg) + '</span>' : '';

    var betaCost = fnum(CFG.betaCost, 3e6), betaCount = fnum(CFG.betaCount, 500), betaMax = fnum(CFG.betaMax, 2000);
    var betaBlocked = fnum(cs.betaUsers) >= betaMax || st.cash < betaCost;
    var betaTitle = fnum(cs.betaUsers) >= betaMax ? '内测名额已满' : '现金不足';
    var betaBtn = '<button type="button" class="btn small" data-action="com-beta"' +
      (betaBlocked ? ' disabled title="' + betaTitle + '"' : '') + '>招募内测用户 ' +
      comma(betaCount) + ' 人（' + m(betaCost) + '）</button>';

    var votes = D.COMMUNITY_VOTES || [];
    var voteHtml = votes.map(function (v) {
      var blocked = !!cs.vote || fnum(cs.voteCooldownLeft) > 0 || fnum(cs.level) < 1;
      var title = cs.vote ? '已有进行中的投票'
        : (fnum(cs.voteCooldownLeft) > 0 ? '投票冷却中（还需 ' + Math.ceil(fnum(cs.voteCooldownLeft)) + ' 天）' : '需先建立官方社区');
      return '<button type="button" class="btn small" data-action="com-vote" data-id="' + esc(v.id) + '"' +
        (blocked ? ' disabled title="' + esc(title) + '"' : '') + '>' + esc(v.name) + '</button>';
    }).join('');
    var voteStatus = cs.vote
      ? '进行中：' + esc(cs.vote.name || '') + '（剩 ' + Math.ceil(fnum(cs.voteDaysLeft)) + ' 天）'
      : (fnum(cs.voteCooldownLeft) > 0 ? '投票冷却中，还需 ' + Math.ceil(fnum(cs.voteCooldownLeft)) + ' 天' : '暂无进行中的投票');

    var fansCost = fnum(CFG.fansDayCost, 1.5e7);
    var fansBlocked = fnum(cs.level) < 1 || fnum(cs.fansDayLeft) > 0 || st.cash < fansCost;
    var fansTitle = fnum(cs.level) < 1 ? '需先建立官方社区'
      : (fnum(cs.fansDayLeft) > 0 ? '粉丝节冷却中（还需 ' + Math.ceil(fnum(cs.fansDayLeft)) + ' 天）' : '现金不足');
    var fansBtn = '<button type="button" class="btn small" data-action="com-fansday"' +
      (fansBlocked ? ' disabled title="' + esc(fansTitle) + '"' : '') + '>举办粉丝节（' + m(fansCost) + '）</button>';

    return '<div class="grid" style="gap:14px">' + summary + sentiment +
      '<div class="panel"><div class="panel-title"><span class="t">社区运营</span>' +
        '<span class="hint">等级、忠诚度、功能投票与粉丝节共同影响需求、口碑、品牌成长与生态留存</span></div>' +
        '<div class="com-actions">' +
          '<div class="action-row">' + buildBtn + buildReason + '</div>' +
          '<div class="action-row">' + betaBtn + '</div>' +
          '<div class="action-row"><span class="hint">功能投票：</span>' + voteHtml + '</div>' +
          '<div class="hint">' + voteStatus + '</div>' +
          '<div class="action-row">' + fansBtn +
            '<span class="hint">' + (fnum(cs.fansDayLeft) > 0
              ? '粉丝节冷却剩余 ' + Math.ceil(fnum(cs.fansDayLeft)) + ' 天'
              : '粉丝节可提升品牌、忠诚与短期需求') + '</span></div>' +
        '</div></div></div>';
  }

  function fallbackTeamInfo() {
    var cfg = D.TEAM || {};
    var t = st.team || {};
    var skill = t.skill || {};
    var stars = t.stars || [];
    var defEng = 3, defDesign = 2, defSupply = 1;
    var roles = (cfg.roles || []).map(function (r) {
      var fallbackCount = r.id === 'eng' ? defEng : r.id === 'design' ? defDesign : defSupply;
      var count = fnum(t[r.id], fallbackCount);
      var sk = fnum(skill[r.id], 1);
      var star = false;
      for (var i = 0; i < stars.length; i++) {
        if (stars[i] && stars[i].id === 'star_' + r.id) { star = true; break; }
      }
      return {
        id: r.id, name: r.name, desc: r.desc, count: count, skill: sk,
        maxSkill: fnum(cfg.maxSkill, 5),
        eff: count * (1 + (sk - 1) * 0.15) + (star ? 0.5 : 0),
        salary: r.salary, hireCost: r.hireCost,
        trainCost: fnum(cfg.trainBaseCost, 4e5) * sk,
        trainMaxed: sk >= fnum(cfg.maxSkill, 5), star: star, starName: r.starName
      };
    });
    return {
      eff: { eng: defEng, design: defDesign, supply: defSupply },
      speed: 1, success: 0, designBonus: 0, supplyMult: 1,
      salaryDaily: 0, salaryMonth: 0, stars: stars, retainDaysLeft: 0,
      roles: roles, teamMax: fnum(cfg.teamMax, 30)
    };
  }

  function viewTeam() {
    ensureSys('teamEnsure');
    var ti = simCall('teamInfo', [st], null) || fallbackTeamInfo();
    var salaryMonth = fnum(ti.salaryMonth, fnum(ti.salaryDaily) * 30);
    var summary = '<div class="kpis" id="teamSummary">' +
      kpiHtml('月度薪资', m(salaryMonth), '日均 ' + m(ti.salaryDaily)) +
      kpiHtml('研发速度', '×' + fnum(ti.speed, 1).toFixed(2), '影响在研项目推进') +
      kpiHtml('研发成功率', (fnum(ti.success) >= 0 ? '+' : '') + (fnum(ti.success) * 100).toFixed(1) + '%', '叠加到研发成功率') +
      kpiHtml('设计口碑加成', '+' + fnum(ti.designBonus).toFixed(1), '发布时计入口碑') +
      kpiHtml('供应链成本', '-' + ((1 - fnum(ti.supplyMult, 1)) * 100).toFixed(1) + '%', '计入 BOM 成本系数') +
      kpiHtml('留人保护', fnum(ti.retainDaysLeft) > 0 ? Math.ceil(fnum(ti.retainDaysLeft)) + ' 天' : '未开启', '股权激励后 180 天不被挖角') +
      '</div>';

    var cards = (ti.roles || []).map(function (r) {
      var hireMaxed = fnum(r.count) >= fnum(ti.teamMax, 30);
      var trainDisabled = !!r.trainMaxed;
      var hireTitle = hireMaxed ? '该岗位已满编' : '招聘 1 名' + r.name;
      var trainTitle = r.trainMaxed ? '已培养到满级' : ('培养费用 ' + m(r.trainCost));
      return '<div class="panel team-card"><div class="tc-head"><b>' + esc(r.name) + '</b>' +
        '<span class="tag">' + Math.round(fnum(r.count)) + ' 人 · Lv.' + Math.round(fnum(r.skill)) +
        '/' + Math.round(fnum(r.maxSkill, 5)) + '</span></div>' +
        '<div class="hint">' + esc(r.desc || '') + '</div>' +
        '<div class="stat-list" style="margin:8px 0">' +
          statLine('实际效能', fnum(r.eff).toFixed(2) + (r.star ? ' · 含骨干加成' : '')) +
          statLine('单人月薪', m(r.salary)) +
          (r.star ? statLine('骨干', esc(r.starName || '已成长')) : '') +
        '</div>' +
        '<div class="sub-actions">' +
          '<button type="button" class="btn small" data-action="team-hire" data-role="' + esc(r.id) + '"' +
            (hireMaxed ? ' disabled title="' + hireTitle + '"' : ' title="' + esc(hireTitle) + '"') +
          '>招聘 1 人（' + m(r.hireCost) + '）</button>' +
          '<button type="button" class="btn small" data-action="team-train" data-role="' + esc(r.id) + '"' +
            (trainDisabled ? ' disabled title="' + trainTitle + '"' : ' title="' + esc(trainTitle) + '"') +
          '>' + (trainDisabled ? '已满级' : '培养（' + m(r.trainCost) + '）') + '</button>' +
        '</div></div>';
    }).join('');

    var stars = ti.stars || [];
    var starHtml = stars.length
      ? '<div class="team-stars">' + stars.map(function (s) {
          return '<span class="tag good">★ ' + esc(s.name || '骨干') + '（' + esc(s.role || '') + '）</span>';
        }).join('') + '</div>'
      : '<div class="hint">暂无骨干；岗位培养到 Lv.3 后会成长出首席骨干。</div>';
    var retainCost = fnum(D.TEAM && D.TEAM.retainCost, 2e7);

    return '<div class="grid" style="gap:14px">' + summary +
      '<div class="team-grid" id="teamRoles">' + cards + '</div>' +
      '<div class="panel"><div class="panel-title"><span class="t">骨干与留人</span>' +
        '<span class="hint">友商每 90 天可能挖角一名骨干；股权激励可保护 180 天</span></div>' +
        starHtml +
        '<div class="sub-actions" style="margin-top:10px">' +
          '<button type="button" class="btn small primary" data-action="team-retain">股权激励 · 留人 180 天（' + m(retainCost) + '）</button>' +
          (fnum(ti.retainDaysLeft) > 0 ? '<span class="tag good">保护中 · 剩 ' + Math.ceil(fnum(ti.retainDaysLeft)) + ' 天</span>' : '') +
        '</div></div></div>';
  }

  function viewHall() {
    var h = hallLoad();
    var runs = h.runs || [];
    var best = h.best || null;
    var gradeCls = { S: 'good', A: 'good', B: '', C: 'warn', D: 'bad' };
    var runHtml = runs.length ? runs.map(function (r) {
      var isBest = best && fnum(r.total) === fnum(best.total) &&
        r.day === best.day && String(r.brandName || '') === String(best.brandName || '');
      var dims = r.dims || {};
      return '<div class="hall-run' + (isBest ? ' best' : '') + '">' +
        '<div class="hr-head"><b>' + esc(r.brandName || '未知品牌') + '</b>' +
          '<span class="hint">' + esc(r.date || mdDate(r.day)) + ' · ' + fnum(r.year) + ' 年</span>' +
          (isBest ? '<span class="tag good">最佳档案</span>' : '') +
          '<span class="tag ' + (gradeCls[r.grade] || '') + '">' + esc(r.grade || 'D') + ' · ' + Math.round(fnum(r.total)) + ' 分</span></div>' +
        '<div class="hr-dims">' +
          dimBarHtml('份额', dims.share) + dimBarHtml('利润', dims.profit) +
          dimBarHtml('创新', dims.innovation) + dimBarHtml('口碑', dims.rating) +
        '</div>' +
        '<div class="hr-meta hint"><span>销量 ' + un(r.units) + '</span><span>营收 ' + m(r.revenue) +
          '</span><span>利润 ' + m(r.profit) + '</span><span>发布 ' + fnum(r.launched) + ' 款</span></div>' +
      '</div>';
    }).join('') : '<div class="hint">还没有品牌档案：先打完一局到 2027 年。</div>';

    var unlocked = h.unlockedTemplates || [];
    var allTpls = D.START_TEMPLATES || [];
    var tplCards = allTpls.length ? allTpls.map(function (t) {
      var ok = unlocked.indexOf(t.id) >= 0;
      return '<div class="tpl-card' + (ok ? '' : ' locked') + '">' +
        '<div class="pc-head"><b>' + esc(t.name) + '</b>' +
        '<span class="tag ' + (ok ? 'good' : '') + '">' + (ok ? '已解锁' : '未解锁') + '</span></div>' +
        '<div class="hint">' + esc(t.desc || '') + '</div>' +
        '<div class="pc-budget">解锁条件：' + esc(t.need || '') + '</div></div>';
    }).join('') : '<div class="hint">暂无开局模板配置。</div>';

    return '<div class="grid" style="gap:14px">' +
      '<div class="panel" id="hallPanel"><div class="panel-title"><span class="t">名人堂 · 品牌档案</span>' +
        '<span class="hint">最近 ' + runs.length + ' 局；最佳成绩会用于解锁开局模板</span></div>' +
        '<div class="hall-list">' + runHtml + '</div></div>' +
      '<div class="panel" id="hallTemplates"><div class="panel-title"><span class="t">开局模板</span>' +
        '<span class="hint">模板按历史最佳评级与指标解锁，新局传承时可选择</span></div>' +
        '<div class="template-grid">' + tplCards + '</div></div>' +
      '<div class="panel"><div class="hint">传承规则：通关结算时可带走 25% 技术点（上限 20）、一项品牌遗产，以及已解锁的开局模板；传承选择保存在本机浏览器，不进入存档。</div></div>' +
      '</div>';
  }

  /* ---------------- V3.27.16 品牌页：以旧换新 + 产品系列 ---------------- */
  function tradeinPanelHtml() {
    ensureSys('tradeinEnsure');
    var tr = st.tradein || { on: false, totalUnits: 0, recycled: 0 };
    var rr = simCall('brandResaleRate', [st], null);
    var tm = simCall('tradeinMult', [st], null);
    var stats = st.stats || {};
    var on = !!tr.on;
    return '<div class="panel" id="tradeinPanel"><div class="panel-title"><span class="t">以旧换新与保值率</span>' +
      '<span class="hint">保值率始终影响新机销量；开启以旧换新后再叠加复购与回收设备</span></div>' +
      '<div class="stat-list">' +
        statLine('品牌保值率', rr == null ? '—' : (fnum(rr) * 100).toFixed(1) + '%') +
        statLine('当前销量系数', tm == null ? '—' : '×' + fnum(tm, 1).toFixed(3)) +
        statLine('累计以旧换新', comma(stats.tradeinUnits != null ? stats.tradeinUnits : tr.totalUnits) + ' 台') +
        statLine('回收设备', comma(tr.recycled) + ' 台（计入生态活跃设备）') +
      '</div>' +
      '<div class="sub-actions" style="margin-top:10px">' +
        '<button type="button" class="btn small' + (on ? ' primary' : '') + '" data-action="tradein-toggle">' +
          (on ? '关闭以旧换新' : '开启以旧换新') + '</button>' +
        '<span class="hint">更新承诺、口碑、品牌值与减少降价次数都会提高保值率。</span>' +
      '</div></div>';
  }

  function seriesBlockHtml(brandId, title) {
    ensureSys('seriesEnsure');
    var list = simCall('seriesList', [st, brandId], []);
    if (!Array.isArray(list)) list = [];
    var products = st.products || [];
    var tierOpts = [1, 2, 3, 4, 5].map(function (lv) {
      return '<option value="' + lv + '">' + lv + ' · ' + esc(tierNameOf(lv)) + '</option>';
    }).join('');

    var rows = list.map(function (s) {
      var mods = simCall('seriesMods', [st, s.id], null);
      var priceTxt = '';
      if (mods && isFinite(Number(mods.priceLo)) && isFinite(Number(mods.priceHi))) {
        priceTxt = '价位段 ¥' + comma(mods.priceLo) + '–¥' + comma(mods.priceHi);
      }
      var bonusTxt = mods
        ? '设计 +' + fnum(mods.designAdd).toFixed(2) + ' · 口碑 +' + fnum(mods.ratingAdd).toFixed(2) +
          ' · 销量 ×' + fnum(mods.sellBias, 1).toFixed(3)
        : '';
      var count = 0;
      for (var i = 0; i < products.length; i++) {
        var p = products[i];
        if ((p.brandId || 'main') === brandId && p.seriesId === s.id) count++;
      }
      var tierBtns = [1, 2, 3, 4, 5].map(function (lv) {
        var on = Number(s.tier || 3) === lv;
        return '<button type="button" class="btn small' + (on ? ' primary' : '') +
          '" data-action="series-tier" data-id="' + esc(s.id) + '" data-tier="' + lv + '" title="Lv.' + lv + ' ' +
          esc(tierNameOf(lv)) + '">Lv.' + lv + ' ' + esc(tierNameOf(lv)) + '</button>';
      }).join('');
      return '<div class="series-row">' +
        '<div class="sr-main"><b>' + esc(s.name) + '</b> ' +
          (s.builtin ? '<span class="tag">内置</span>' : '<span class="tag good">自定义</span>') +
          '<span class="hint">' + (s.prefix ? '前缀「' + esc(s.prefix) + '」' : '无前缀') +
            ' · 资产 ' + Math.round(fnum(s.asset)) + '/100 · ' + fnum(s.gens) + ' 代机型 · 关联 ' + count + ' 款</span>' +
          '<div class="sr-mods hint">' + priceTxt + (priceTxt && bonusTxt ? ' · ' : '') + bonusTxt + '</div>' +
        '</div>' +
        '<div class="sr-tiers">' + tierBtns + '</div></div>';
    }).join('');

    return '<div class="series-block" data-brand="' + esc(brandId) + '">' +
      '<div class="panel-title" style="margin-bottom:8px"><span class="t">' + esc(title) + '</span>' +
        '<span class="hint">独立命名与等级，每个品牌最多 8 个系列</span></div>' +
      '<div class="series-rows">' + (rows || '<div class="hint">暂无系列。</div>') + '</div>' +
      '<div class="series-add">' +
        '<input id="seriesName_' + esc(brandId) + '" type="text" maxlength="10" placeholder="新系列名称（如 游戏系列）">' +
        '<select id="seriesTier_' + esc(brandId) + '" class="pace-select">' + tierOpts + '</select>' +
        '<button type="button" class="btn small" data-action="series-add" data-brand="' + esc(brandId) + '">＋ 添加系列</button>' +
      '</div></div>';
  }

  function seriesPanelHtml() {
    var blocks = [seriesBlockHtml('main', st.brandName + ' · 主品牌系列')];
    (st.subBrands || []).forEach(function (sb) {
      blocks.push(seriesBlockHtml(sb.id, sb.name + ' · 子品牌独立系列'));
    });
    return '<div class="panel" id="seriesPanel"><div class="panel-title"><span class="t">产品系列管理</span>' +
      '<span class="hint">系列前缀自动加入新机命名；等级决定价位段、资产加成与销量系数</span></div>' +
      blocks.join('') + '</div>';
  }

  /* ---------------- V3.27.16 市场页：促销日历 + 友商沙盘 ---------------- */
  function promoPanelHtml() {
    ensureSys('promoEnsure');
    var cal = simCall('promoCalendar', [st], null);
    var evs = D.PROMO_EVENTS || [];
    if (!Array.isArray(cal) || !cal.length) {
      cal = evs.map(function (ev) {
        return {
          id: ev.id, name: ev.name, desc: ev.desc, year: st.year,
          startDay: null, endDay: null, daysToStart: null, status: 'upcoming',
          demandMult: ev.demandMult, prepDays: ev.prepDays, recBudget: ev.recBudget,
          prepared: false, budget: 0, canPrep: false, daysLeft: 0
        };
      });
    }
    var budgets = [[8e6, '800 万'], [15e6, '1500 万'], [3e7, '3000 万']];
    var cards = cal.map(function (it) {
      var stCls = it.status === 'active' ? 'good' : (it.status === 'prep' ? 'warn' : '');
      var stTxt = it.status === 'active' ? '进行中' : (it.status === 'prep' ? '备战期' : '未开始');
      var dateTxt = (isFinite(Number(it.startDay)) && isFinite(Number(it.endDay)))
        ? mdDate(it.startDay) + ' – ' + mdDate(it.endDay) : '日期待计算';
      var btns = '';
      if (it.prepared) {
        btns = '<div class="action-row"><span class="tag good">已备战 · 预算 ' + m(fnum(it.budget)) + '</span>' +
          budgets.map(function (b) {
            return '<button type="button" class="btn small" disabled>备战 ¥' + b[1] + '</button>';
          }).join('') + '</div>';
      } else if (it.canPrep) {
        btns = '<div class="action-row">' + budgets.map(function (b) {
          return '<button type="button" class="btn small" data-action="promo-prep" data-id="' + esc(it.id) +
            '" data-budget="' + b[0] + '">备战 ¥' + b[1] + '</button>';
        }).join('') + '</div>';
      } else {
        var reason = '本届大促暂不可备战';
        if (it.status === 'active') reason = '大促进行中，已来不及备战';
        else if (fnum(it.daysToStart) > fnum(it.prepDays)) {
          reason = '距开始还有 ' + Math.ceil(fnum(it.daysToStart)) + ' 天；进入备战窗口（前 ' +
            fnum(it.prepDays) + ' 天）后可提前备货';
        } else if (fnum(it.daysLeft) > 0) reason = '大促进行中，剩余 ' + Math.ceil(fnum(it.daysLeft)) + ' 天';
        btns = '<div class="hint">' + reason + '</div>';
      }
      return '<div class="promo-card" data-event="' + esc(it.id) + '">' +
        '<div class="pc-head"><b>' + esc(it.name) + '</b><span class="tag ' + stCls + '">' + stTxt + '</span></div>' +
        '<div class="hint">' + dateTxt + ' · 需求 ×' + fnum(it.demandMult, 1).toFixed(2) +
          ' · 备战窗口 ' + fnum(it.prepDays) + ' 天</div>' +
        '<div class="hint">' + esc(it.desc || '') + '</div>' +
        '<div class="pc-budget">推荐预算 ' + m(fnum(it.recBudget)) +
          (it.daysToStart != null ? ' · 距开始 ' + Math.max(0, Math.ceil(fnum(it.daysToStart))) + ' 天' : '') +
        '</div>' + btns + '</div>';
    }).join('');

    return '<div class="panel" id="promoPanel"><div class="panel-title"><span class="t">促销日历与大促战役</span>' +
      '<span class="hint">备战预算在开始前支付、活动期间按天摊销；大促需求提升，友商同步降价</span></div>' +
      '<div class="promo-grid">' + cards + '</div></div>';
  }

  function rivalSandboxHtml() {
    ensureSys('rivalsEnsure');
    var cfg = D.RIVAL_SANDBOX || {};
    var comps = st.competitors || [];
    var cards = comps.map(function (c) {
      var fin = c.fin || {};
      var acquired = !!fin.acquired;
      var dead = !!(fin.dead || fin.alive === false);
      var notEntered = c.entryYear && Number(c.entryYear) > Number(st.year);
      var stateTxt = '健康', cls = 'good';
      if (acquired) { stateTxt = '已收购'; cls = 'good'; }
      else if (dead) { stateTxt = '已退出'; cls = 'bad'; }
      else if (notEntered) { stateTxt = '未进入'; cls = ''; }
      else if (fnum(fin.health, 65) <= fnum(cfg.distressAt, 40)) { stateTxt = '困境'; cls = 'warn'; }

      var ai = simCall('rivalAcquireInfo', [st, c.id], null);
      var acqCost = (ai && isFinite(Number(ai.cost))) ? Number(ai.cost) : fnum(cfg.acquireMinCost, 5e8);
      var acqDisabled = !ai || ai.ok === false || acquired || dead;
      var acqTitle = acqDisabled
        ? ((ai && ai.msg) || (acquired ? '该友商已被收购' : dead ? '该友商已退出市场' : '暂不可收购'))
        : '预计收购花费 ' + m(acqCost);
      var poachCost = fnum(cfg.poachCost, 8e7);
      var cdDays = fnum(cfg.poachCooldownDays, 180);
      var poachLeft = fin.poachDay != null ? cdDays - (st.day - fnum(fin.poachDay)) : 0;
      var poachDisabled = acquired || dead || poachLeft > 0;
      var poachTitle = acquired ? '该友商已被收购'
        : dead ? '该友商已退出市场'
        : (poachLeft > 0 ? '挖角冷却中（还需 ' + Math.ceil(poachLeft) + ' 天）' : '挖走一支核心团队');
      var health = clampN(fin.health == null ? 65 : fin.health, 0, 100);

      return '<div class="rival-card" data-rival="' + esc(c.id) + '">' +
        '<div class="rc-head"><b>' + esc(c.name) + '</b><span class="tag ' + cls + '">' + stateTxt + '</span>' +
          '<span class="hint">份额 ' + pct(fnum(fin.share)) + '</span></div>' +
        '<div class="rival-metrics">' +
          '<div class="rival-metric"><span class="rm-k">现金</span><span class="rm-v">' + (fnum(fin.cash) / 1e8).toFixed(1) + ' 亿</span></div>' +
          '<div class="rival-metric"><span class="rm-k">月营收</span><span class="rm-v">' + m(fin.revenue || 0) + '</span></div>' +
          '<div class="rival-metric"><span class="rm-k">月利润</span><span class="rm-v ' + (fnum(fin.profit) >= 0 ? 'good' : 'bad') + '">' + m(fin.profit || 0) + '</span></div>' +
          '<div class="rival-metric"><span class="rm-k">健康度</span><span class="rm-v">' + Math.round(health) + '</span></div>' +
        '</div>' +
        '<div class="rival-health"><span class="bar-track"><i class="bar-fill" style="width:' + health + '%"></i></span></div>' +
        '<div class="rival-actions">' +
          '<button type="button" class="btn small" data-action="rival-acquire" data-id="' + esc(c.id) + '"' +
            (acqDisabled ? ' disabled' : '') + ' title="' + esc(acqTitle) + '">收购（' + m(acqCost) + '）</button>' +
          '<button type="button" class="btn small" data-action="rival-poach" data-id="' + esc(c.id) + '"' +
            (poachDisabled ? ' disabled' : '') + ' title="' + esc(poachTitle) + '">挖角团队（' + m(poachCost) + '）</button>' +
        '</div>' +
        (acqDisabled && ai && ai.msg ? '<div class="hint" style="margin-top:6px">' + esc(ai.msg) + '</div>' : '') +
      '</div>';
    }).join('');

    return '<div class="panel" id="rivalSandbox"><div class="panel-title"><span class="t">友商经营沙盘与并购</span>' +
      '<span class="hint">友商按现金、利润、份额与健康度经营；亏损会掉队、破产，健康度较低时可收购或挖角团队</span></div>' +
      '<div class="rival-grid">' + (cards || '<div class="hint">暂无友商数据。</div>') + '</div></div>';
  }

  /* ---------------- 渲染 ---------------- */
  function renderAll() {
    if (ui.view !== 'designer') ui.delta = null;
    renderTop();
    renderRail();
    var v = $('view');
    var html = '';
    try {
      if (ui.view === 'dash') html = viewDash();
      else if (ui.view === 'designer') html = viewDesigner();
      else if (ui.view === 'rd') html = viewResearch();
      else if (ui.view === 'lineup') html = viewLineup();
      else if (ui.view === 'market') html = viewMarket();
      else if (ui.view === 'brand') html = viewBrand();
      else if (ui.view === 'reviews') html = viewReviews();
      else if (ui.view === 'finance') html = viewFinance();
      else if (ui.view === 'supply') html = viewSupply();
      else if (ui.view === 'community') html = viewCommunity();
      else if (ui.view === 'team') html = viewTeam();
      else if (ui.view === 'expand') html = viewExpand();
      else if (ui.view === 'hall') html = viewHall();
      else if (ui.view === 'advisor') html = viewAdvisor();
      else if (ui.view === 'settings') html = viewSettings();
      else if (ui.view === 'about') html = viewAbout();
      else if (ui.view === 'help') html = viewHelp();
    } catch (e) {
      html = '<div class="panel">渲染出错：' + esc(e.message) + '</div>';
      console.error(e);
    }
    v.innerHTML = html;
    renderTicker();
    requestAnimationFrame(drawCharts);
  }

  function drawIpoChart() {
    if (!st || !st.ipo || !st.ipo.history || st.ipo.history.length < 2) return;
    var cv = $('ipoChart');
    if (!cv) return;
    drawChart(cv, st.ipo.history.map(function (x) { return { d: x.d, y: x.p }; }), cssVarColor('--good', '#3ddc97'), {
      zero: false,
      fmt: function (v) { return '¥' + v.toFixed(2); }
    });
  }

  function drawCharts() {
    if (ui.view === 'finance') { drawFinChart(); return; }   // V3.27.16 财务预测
    if (ui.view === 'designer') { drawPriceChart(); return; }   // V3.8.0 价格模拟器
    if (ui.view === 'brand') { drawIpoChart(); return; }
    if (ui.view !== 'dash' || !st) return;
    var cm = ui.chartMetric || 'sales';
    var h = st.history.slice(-180);
    var pts = [], color = themeAccentColor(), zero = false;
    var fmt = function (v) { return Math.round(v) + ''; };
    if (cm === 'cash') {
      pts = h.map(function (x) { return { d: x.d, y: x.cash }; });
      color = '#3ddc97'; fmt = function (v) { return m(v); };
    } else if (cm === 'brand') {
      pts = h.map(function (x) { return { d: x.d, y: x.brand }; });
      color = '#e8c37a'; fmt = function (v) { return (Math.round(v * 10) / 10) + ''; };
    } else if (cm === 'share') {
      pts = h.map(function (x) { return { d: x.d, y: x.share }; });
      color = cssVarColor('--accent-2', '#8ecbff'); zero = true; fmt = function (v) { return (Math.round(v * 10) / 10) + '%'; };
    } else if (cm === 'cover') {
      // 库存周转 = 期末总库存 / 当日销量（可售天数），老记录没有 stock 字段会自动跳过
      pts = h.filter(function (x) { return typeof x.stock === 'number'; }).map(function (x) {
        return { d: x.d, y: Math.min(180, x.stock / Math.max(1, x.sales)) };
      });
      color = '#ffb454'; zero = true; fmt = function (v) { return Math.round(v) + ' 天'; };
    } else {
      pts = h.map(function (x) { return { d: x.d, y: x.sales }; });
      zero = true;
    }
    // 事件打点：优先 state.marks；老存档没有 marks 时按机型上市日补「发布」点
    var marks = (st.marks || []).slice();
    if (!marks.length && st.products && st.products.length) {
      st.products.forEach(function (p) { if (p.launchDay !== undefined) marks.push({ day: p.launchDay, k: 'launch', label: '发布「' + p.name + '」' }); });
    }
    var MK = { launch: { c: '#3ddc97', t: '发布' }, refit: { c: '#8ecbff', t: '改款' }, promo: { c: '#ffb454', t: '促销' }, rival: { c: '#ff5d5d', t: '对手' } };
    var pmarks = [];
    if (pts.length > 1) {
      var d0 = pts[0].d, d1 = pts[pts.length - 1].d, spanD = Math.max(1, d1 - d0);
      marks.forEach(function (mk) {
        if (mk.day < d0 || mk.day > d1) return;
        var i = Math.round((mk.day - d0) / spanD * (pts.length - 1));
        var def = MK[mk.k] || { c: '#8ecbff', t: '' };
        pmarks.push({ i: i, c: def.c, t: def.t, label: mk.label, day: mk.day });
      });
    }
    drawChart($('chartSales'), pts, color, { zero: zero, fmt: fmt, marks: pmarks });
    var elM = $('chartMarks');
    if (elM) {
      if (!pts.length) {
        elM.innerHTML = '<span class="hint">' + (cm === 'cover' ? '库存周转数据从本次更新后开始记录，推进几天再看。' : '还没有曲线数据。') + '</span>';
      } else {
        var lastM = pmarks.slice(-6);
        elM.innerHTML = '<span class="hint">事件：</span>' +
          Object.keys(MK).map(function (k) { return '<span class="mlegend"><i style="background:' + MK[k].c + '"></i>' + MK[k].t + '</span>'; }).join('') +
          (lastM.length
            ? '<span class="hint" style="margin-left:6px">最近：' + lastM.map(function (x) { return '<b>' + esc(S.dateString(x.day)) + '</b> ' + esc(x.label); }).join(' · ') + '</span>'
            : '<span class="hint" style="margin-left:6px">窗口内暂无打点事件</span>');
      }
    }
  }

  function renderTicker() {
    if (!st) return;
    var items = st.news.slice(0, 3).map(function (x) { return '<span><b>' + S.dateString(x.day) + '</b> ' + esc(x.text) + '</span>'; });
    $('ticker').innerHTML = items.join('') || '<span class="hint">…</span>';
  }

  /* ---------------- 推进 ---------------- */
  function showResearchModal() {
    var pr = st.pendingResearch;
    if (!pr) return;
    var part = (st.customParts[pr.kind] || []).filter(function (p) { return p.id === pr.id; })[0];
    if (!part) { st.pendingResearch = null; return; }
    var spec = [];
    if (part.perf) spec.push('性能 ' + part.perf);
    if (part.score) spec.push('评分 ' + part.score);
    if (part.mah) spec.push(part.mah + 'mAh');
    if (part.wow) spec.push('特性加分 ' + part.wow);
    if (part.gb) spec.push(part.gb + 'GB');
    openModal('<h3>自研成果定型</h3>' +
      '<p><b>' + esc(part.name) + '</b>（' + part.year + ' 年）<br>' +
      '<span class="hint">' + esc(spec.join(' · ')) + ' · 成本 ¥' + (part.cost || 0) + '</span></p>' +
      '<p class="hint">这是你的独门零件，定型后改不了。三条路线：</p>' +
      '<div class="modal-options" style="grid-template-columns:1fr 1fr 1fr">' +
        '<button class="btn small" data-action="rd-tune" data-mode="perf">性能取向<br><span class="hint">属性 +22%<br>成本 +32%</span></button>' +
        '<button class="btn small primary" data-action="rd-tune" data-mode="std">均衡<br><span class="hint">保持原样</span></button>' +
        '<button class="btn small" data-action="rd-tune" data-mode="cost">成本取向<br><span class="hint">属性 -14%<br>成本 -28%</span></button>' +
      '</div>');
  }

  function advance() {
    if (ui.busy || !st) return;
    if (st.pendingEvent) { showEvent(); return; }
    ui.busy = true;
    var unitsBefore = st.stats.units;
    var cashBefore = st.cash;
    var res = S.advance(st, ui.pace);
    ui.busy = false;
    // 结局画面只在概览页渲染：无论当前在哪个页面，出结局都切回概览
    if (st.gameOver || st.finished) ui.view = 'dash';
    // V3.4.0：推进后的自动提醒 + LLM 自动简报（都在存档之前写状态，避免额外序列化）
    var aiMsg = null;
    if (!st.gameOver && !st.finished && !st.pendingEvent && !st.pendingResearch) {
      aiMsg = aiAdvanceChecks();
      maybeLlmBrief();
    }
    save();
    renderAll();
    if (st.gameOver) return;
    if (st.finished) return;
    if (st.pendingEvent) { showEvent(); return; }
    if (st.pendingResearch) { showResearchModal(); return; }
    var dUnits = st.stats.units - unitsBefore;
    var dCash = st.cash - cashBefore;
    toast('推进 ' + res.days + ' 天：卖出 ' + un(dUnits) + ' 台 · 现金 ' + (dCash >= 0 ? '+' : '') + m(dCash));
    if (aiMsg) toast('AI 提醒：' + aiMsg);
  }

  function showEvent() {
    var pe = st.pendingEvent;
    if (!pe) return;
    var html = '<h3>' + esc(pe.title) + '</h3><p>' + esc(pe.text) + '</p><div class="modal-options">' +
      pe.options.map(function (o, i) {
        return '<button class="btn" data-action="resolve" data-idx="' + i + '">' + esc(o.label) + '</button>';
      }).join('') + '</div>';
    openModal(html);
  }

  function resolveEvent(idx) {
    var msg = S.resolveEvent(st, idx);
    closeModal();
    if (st.gameOver || st.finished) ui.view = 'dash';
    save();
    renderAll();
    if (msg) toast(msg);
    if (st.gameOver) setTimeout(function () { toast('公司倒闭了。'); }, 300);
  }

  /* ---------------- 操作 ---------------- */
  function handleAction(a, el) {
    var id = el.dataset.id;
    if (a.indexOf('xp-') === 0) { xpAction(a, el); return; }
    if (a === 'go') { ui.view = el.dataset.view; renderAll(); return; }
    if (a === 'advance') { advance(); return; }
    if (a === 'undo') {
      if (!ui.draft || !ui.undo || !ui.undo.length) return;
      ui.draft = ui.undo.pop();
      ui.delta = null;
      inputSnap = null;
      renderAll();
      toast('已撤销');
      return;
    }
    if (a === 'pick') {
      var g = el.dataset.group;
      if (!ui.draft) return;
      pushUndo();
      var beforePick = draftStat();
      ui.draft.spec[g] = el.dataset.id;
      if (g === 'form') {
        var pool = screenPool(el.dataset.id);
        if (pool.length && !pool.some(function (c) { return c.id === ui.draft.spec.scr; })) {
          ui.draft.spec.scr = pool[pool.length - 1].id;
        }
      }
      if ((g === 'ram' || g === 'sto') && ui.draft.skus && ui.draft.skus[0]) {
        ui.draft.skus[0][g] = el.dataset.id;
      }
      if (g === 'lightness') ui.draft.spec.lightness = el.dataset.id;
      applyDelta(pickLabel(g), beforePick);
      renderAll();
      return;
    }
    if (a === 'channel') {
      if (!st || !el.dataset.id) return;
      if (D.CHANNELS.filter(function (x) { return x.id === el.dataset.id; })[0].year > st.year) { toast('还没到开放的年份'); return; }
      if (!S.setChannel(st, el.dataset.id)) return;
      save();
      renderAll();
      toast('渠道切换为「' + S.channel(st).name + '」');
      return;
    }
    if (a === 'ai-price') {
      if (!ui.draft) return;
      var stt = S.phoneStats(ui.draft.spec, st.year, S.modifiers(st, ui.draft.brandId), st);
      if (!stt) { toast('参数不完整'); return; }
      var costU = stt.bom * st.difficulty.cost * st.origin.supply + 60;
      var brandK = 1 + Math.max(-0.25, Math.min(0.6, (st.brand - 45) / 160));
      var refP = S.refPrice(st.year);
      var sug = costU * (1.42 + brandK * 0.35);
      sug = Math.max(refP * 0.55, Math.min(refP * 1.9, sug));
      sug = Math.round(sug / 100) * 100 - 1;
      pushUndo();
      syncPriceToSkus(sug);
      ui.draft.price = sug;
      renderAll();
      toast('建议定价 ¥' + comma(sug) + '（成本 ¥' + comma(Math.round(costU)) + '，品牌系数 ' + brandK.toFixed(2) + '）');
      return;
    }
    if (a === 'extras-warranty') {
      if (!ui.draft) return;
      pushUndo();
      ui.draft.extras.warranty = Number(el.dataset.n);
      renderAll();
      return;
    }
    if (a === 'extras-care') {
      if (!ui.draft) return;
      pushUndo();
      ui.draft.extras.care = !ui.draft.extras.care;
      renderAll();
      return;
    }
    if (a === 'extras-os') {
      if (!ui.draft) return;
      if (!ui.draft.extras) ui.draft.extras = { warranty: 1, care: false, accessories: [] };
      pushUndo();
      ui.draft.extras.osYears = Number(el.dataset.n) || 0;
      save();
      renderAll();
      return;
    }
    if (a === 'pick-color') {                      // 自定义配色（V3.5.0）
      if (!ui.draft || !el.dataset.id) return;
      pushUndo();
      ui.draft.spec.color = el.dataset.id;
      renderAll();
      return;
    }
    if (a === 'sellpoint') {                       // 卖点定位多选（V3.5.0）
      if (!ui.draft) return;
      pushUndo();
      var spArr = ui.draft.spec.sellpoints || (ui.draft.spec.sellpoints = []);
      var spId = el.dataset.id;
      var spIx = spArr.indexOf(spId);
      if (spIx >= 0) spArr.splice(spIx, 1);
      else {
        spArr.push(spId);
        if (spArr.length > 3) { spArr.shift(); toast('卖点最多 3 个，已踢掉最早选的那个'); }
      }
      renderAll();
      return;
    }
    if (a === 'extra-acc') {                       // 配件包勾选（V3.5.0）
      if (!ui.draft) return;
      if (!ui.draft.extras.accessories) ui.draft.extras.accessories = [];
      pushUndo();
      var accArr = ui.draft.extras.accessories;
      var accIx = accArr.indexOf(el.dataset.id);
      if (accIx >= 0) accArr.splice(accIx, 1); else accArr.push(el.dataset.id);
      renderAll();
      return;
    }
    if (a === 'promo') { askPromo(id); return; }
    if (a === 'promo-set') {
      var promoRes = S.startPromo(st, el.dataset.id, Number(el.dataset.days), Number(el.dataset.rate));
      closeModal();
      if (!promoRes.ok) { toast(promoRes.msg); return; }
      save(); renderAll(); toast(promoRes.msg);
      return;
    }
    if (a === 'promo-cancel') {
      var cancelRes = S.cancelPromo(st, id);
      if (!cancelRes.ok) { toast(cancelRes.msg); return; }
      save(); renderAll(); closeModal(); toast(cancelRes.msg);
      return;
    }
    if (a === 'scorecard') { makeScorecard(); return; }
    if (a === 'design-tab') { ui.designTab = el.dataset.id; renderAll(); return; }
    if (a === 'fit-custom') { applyBestCustom(); return; }
    if (a === 'detail') { showProductDetail(id); return; }
    if (a === 'design-sub') { if (!ui.designSub) ui.designSub = {}; ui.designSub[ui.designTab] = el.dataset.id; renderAll(); return; }
    if (a === 'part-tier') {
      if (!ui.partTier) ui.partTier = {};
      ui.partTier[el.dataset.group] = el.dataset.tier;
      renderAll();
      return;
    }
    if (a === 'lens') {
      if (!ui.draft) return;
      pushUndo();
      var beforeLens = draftStat();
      var arr2 = ui.draft.spec.lenses || (ui.draft.spec.lenses = []);
      var li = arr2.indexOf(el.dataset.id);
      if (li >= 0) arr2.splice(li, 1); else arr2.push(el.dataset.id);
      applyDelta('副摄变更', beforeLens);
      renderAll();
      return;
    }
    if (a === 'add-sku') {
      if (!ui.draft || !ui.draft.skus) return;
      if (ui.draft.skus.length >= 5) { toast('最多 5 个版本'); return; }
      pushUndo();
      var last = ui.draft.skus[ui.draft.skus.length - 1];
      var stos = S.available(D.STORAGES, st.year);
      var si = -1;
      for (var q = 0; q < stos.length; q++) if (stos[q].id === last.sto) si = q;
      var nextSto = stos[Math.min(stos.length - 1, Math.max(0, si + 1))].id;
      ui.draft.skus.push({ ram: last.ram, sto: nextSto, price: Math.round(last.price * 1.15 / 50) * 50 - 1, tag: '自定义' });
      syncPriceFromSkus();
      renderAll();
      return;
    }
    if (a === 'del-sku') {
      if (!ui.draft || !ui.draft.skus || ui.draft.skus.length <= 1) return;
      pushUndo();
      ui.draft.skus.splice(Number(el.dataset.i), 1);
      syncPriceFromSkus();
      renderAll();
      return;
    }
    if (a === 'auto-skus') {
      if (!ui.draft) return;
      pushUndo();
      ui.draft.skus = S.buildSkus(st, ui.draft.spec, Number(ui.draft.price) || 0, true);
      syncPriceFromSkus();
      renderAll();
      return;
    }
    if (a === 'pick-brand') {
      if (!ui.draft) return;
      var nameElB = $('dName');
      if (nameElB) ui.draft.name = nameElB.value;
      var beforeBrand = draftStat();
      var oldSeriesId = ui.draft.seriesId;
      var oldPrefix = seriesPrefixOf(oldSeriesId);
      pushUndo();
      ui.draft.brandId = el.dataset.id;
      var newList = simCall('seriesList', [st, ui.draft.brandId], []);
      if (!Array.isArray(newList)) newList = [];
      var firstId = newList.length ? newList[0].id : null;
      if (oldPrefix && ui.draft.name && ui.draft.name.indexOf(oldPrefix) === 0) {
        ui.draft.name = ui.draft.name.slice(oldPrefix.length);
      }
      ui.draft.seriesId = firstId;
      if (firstId && simHas('seriesProductName')) {
        try { ui.draft.name = S.seriesProductName(st, firstId, ui.draft.name); } catch (eName) {}
      }
      var nameInputB = $('dName');
      if (nameInputB) nameInputB.value = ui.draft.name;
      applyDelta('品牌变更', beforeBrand);
      renderAll();
      return;
    }
    if (a === 'pick-series') {
      if (!ui.draft) return;
      var nameElS = $('dName');
      if (nameElS) ui.draft.name = nameElS.value;
      var prevPrefix = seriesPrefixOf(ui.draft.seriesId);
      pushUndo();
      if (prevPrefix && ui.draft.name && ui.draft.name.indexOf(prevPrefix) === 0) {
        ui.draft.name = ui.draft.name.slice(prevPrefix.length);
      }
      ui.draft.seriesId = el.dataset.id;
      if (simHas('seriesProductName')) {
        try { ui.draft.name = S.seriesProductName(st, ui.draft.seriesId, ui.draft.name); } catch (eSn) {}
      }
      var nameInputS = $('dName');
      if (nameInputS) nameInputS.value = ui.draft.name;
      save();
      renderAll();
      return;
    }
    if (a === 'feat') {
      if (!ui.draft) return;
      pushUndo();
      var beforeFeat = draftStat();
      var arr = ui.draft.spec.features;
      var i = arr.indexOf(id);
      if (i >= 0) arr.splice(i, 1); else arr.push(id);
      applyDelta('特性变更', beforeFeat);
      renderAll();
      return;
    }
    if (a === 'auto-spec') {
      if (!ui.draft) return;
      pushUndo();
      var beforeAuto = draftStat();
      var keepForm = ui.draft.spec.form || 'bar';
      var keepColor = ui.draft.spec.color;                       // 换配置不丢配色与卖点（V3.5.0）
      var keepSell = ui.draft.spec.sellpoints || [];
      ui.draft.spec = S.autoSpec(st.year, 0.76);
      ui.draft.spec.form = keepForm;
      if (keepColor) ui.draft.spec.color = keepColor;
      ui.draft.spec.sellpoints = keepSell;
      var pool2 = screenPool(keepForm);
      if (pool2.length && !pool2.some(function (c) { return c.id === ui.draft.spec.scr; })) {
        ui.draft.spec.scr = pool2[pool2.length - 1].id;
      }
      applyDelta('自动配置', beforeAuto);
      renderAll();
      return;
    }
    if (a === 'ai-optimize') {
      if (!ui.draft) return;
      var price = Number(ui.draft.price) || 1999;
      var opt = S.optimizeSpec(st, ui.draft.spec, price, ui.draft.brandId);
      if (!opt) { toast('优化失败'); return; }
      pushUndo();
      var beforeOpt = draftStat();
      ui.draft.spec = opt;
      if (ui.draft.skus && ui.draft.skus[0]) {
        ui.draft.skus[0].ram = opt.ram;
        ui.draft.skus[0].sto = opt.sto;
      }
      applyDelta('AI 优化', beforeOpt);
      renderAll();
      return;
    }
    if (a === 'clone-last') {
      var last = st.products[st.products.length - 1];
      if (!last) { toast('还没有上一代产品'); return; }
      var bad = Object.keys(last.spec).some(function (k) {
        var list = SPEC_LISTS[k];
        if (!list) return false;                       // form/color/tune/sellpoints/lenses 等非零件字段跳过
        var c = S.get(list, last.spec[k]);
        return !c || c.year > st.year;
      });
      if (bad) { toast('上一代的部分元件已经停产，不能照搬'); return; }
      if (!ui.draft) return;
      pushUndo();
      var beforeClone = draftStat();
      ui.draft.spec = JSON.parse(JSON.stringify(last.spec));
      applyDelta('沿用上一代', beforeClone);
      renderAll();
      return;
    }
    if (a === 'create-sub') {
      var tpl = D.SUBBRANDS.filter(function (t) { return t.id === el.dataset.tpl; })[0];
      if (!tpl) return;
      openModal('<h3>创建子品牌</h3><p>' + esc(tpl.desc) + '<br>一次性投入 <b>' + m(tpl.cost) + '</b>。</p>' +
        '<label class="field"><span class="field-label">子品牌名称</span><input id="subName" maxlength="12" value="' + esc(tpl.name) + '"></label>' +
        '<div class="modal-options"><button class="btn primary" data-action="create-sub-confirm" data-tpl="' + tpl.id + '">确认创建</button>' +
        '<button class="btn ghost" data-action="close">取消</button></div>');
      return;
    }
    if (a === 'up-sub') {
      var ur = S.upgradeSubBrand(st, el.dataset.id);
      if (!ur.ok) { toast(ur.msg); return; }
      save(); renderAll(); toast('研发升级完成');
      return;
    }
    /* V3.17.12：IPO / 增发 / 子品牌独立化 / 技术树 / 助手与批量操作 */
    if (a === 'ipo-list') {
      if (!simHas('ipoCheck') || !simHas('ipoEstimate')) { toast('IPO 功能尚未就绪'); return; }
      var ex0 = (D.IPOS || []).filter(function (x) { return x.id === id; })[0];
      if (!ex0) return;
      var chk0 = S.ipoCheck(st, ex0.id);
      if (!chk0.ok) { toast(chk0.msg || '暂不满足上市条件'); return; }
      var est0 = S.ipoEstimate(st, ex0.id);
      openModal('<h3>在' + esc(ex0.name) + '上市</h3>' +
        '<p>预估发行价 <b>¥' + est0.offerPrice.toFixed(2) + '</b>/股；募资净额约 <b>' + m(est0.net) +
        '</b>；发行后总市值约 <b>' + m(est0.marketCap) + '</b>。</p>' +
        '<p class="hint">发行费用约 ' + m(est0.fee || 0) + '（费率 ' + (ex0.feeRate * 100).toFixed(0) +
        '%）。上市后股价随季度业绩、行业波动与市场情绪变化，控股股东有锁定期。</p>' +
        '<div class="modal-options"><button class="btn primary" data-action="ipo-confirm" data-id="' + ex0.id + '">确认上市</button>' +
        '<button class="btn ghost" data-action="close">取消</button></div>');
      return;
    }
    if (a === 'ipo-seasoned') {
      if (!simHas('ipoSeasoned')) { toast('增发功能尚未就绪'); return; }
      var isr = S.ipoSeasoned(st);
      toast(isr.msg || (isr.ok ? '增发完成' : '暂时无法增发'));
      if (isr.ok) { save(); renderAll(); }
      return;
    }
    if (a === 'up-indep') {
      if (!simHas('upgradeIndep')) { toast('独立化功能尚未就绪'); return; }
      var uir = S.upgradeIndep(st, id);
      if (!uir.ok) { toast(uir.msg); return; }
      save(); renderAll(); toast(uir.msg || '独立化已升级');
      return;
    }
    if (a === 'tech-unlock') {
      if (!simHas('techUnlock')) { toast('技术树尚未就绪'); return; }
      var tur = S.techUnlock(st, id);
      if (!tur.ok) { toast(tur.msg); return; }
      save(); renderAll(); toast(tur.msg || '已点亮');
      return;
    }
    if (a === 'spin-sub') {
      if (!simHas('spinOffSubBrand') || !simHas('subBrandFinance')) { toast('分拆功能尚未就绪'); return; }
      var sbs = st.subBrands || [];
      var sb0 = sbs.filter(function (x) { return x.id === id; })[0];
      if (!sb0) { toast('没有这个子品牌'); return; }
      var canSpin0 = simHas('canSpinOff') ? S.canSpinOff(st, id) : { ok: true };
      if (!canSpin0.ok) { toast(canSpin0.msg); return; }
      var fin0 = S.subBrandFinance(st, id) || { valuation: 0, revAnnual: 0 };
      openModal('<h3>分拆「' + esc(sb0.name) + '」独立融资</h3>' +
        '<p>按当前年化营收与品牌估值，预计可一次性回笼 <b>' + m(fin0.valuation || 0) +
        '</b>（年化营收约 ' + m(fin0.revAnnual || 0) + '）。</p>' +
        '<p class="hint">分拆后仍纳入合并报表，子品牌将获得独立的增长与融资加成，且每个子品牌只能分拆一次。</p>' +
        '<div class="modal-options"><button class="btn primary" data-action="spin-sub-confirm" data-id="' + id + '">确认分拆</button>' +
        '<button class="btn ghost" data-action="close">取消</button></div>');
      return;
    }
    if (a === 'assist-run') {
      if (!simHas('assistantApply')) { toast('助手功能尚未就绪'); return; }
      var ar = S.assistantApply(st, el.dataset.id);
      if (ar && ar.nav) { ui.view = ar.nav; renderAll(); return; }
      if (ar && ar.msg) toast(ar.msg);
      if (ar && ar.ok) { save(); renderAll(); }
      return;
    }
    if (a === 'assist-all') {
      if (!simHas('assistantApplyAll')) { toast('助手功能尚未就绪'); return; }
      var aa = S.assistantApplyAll(st) || { count: 0, msgs: [] };
      save(); renderAll();
      toast(aa.count ? ('已执行 ' + aa.count + ' 项建议：' + (aa.msgs || []).slice(0, 2).join('；')) : '没有可直接执行的建议');
      return;
    }
    if (a === 'batch-price') {
      if (!simHas('batchPrice')) { toast('批量调价尚未就绪'); return; }
      var bp = S.batchPrice(st, Number(el.dataset.pct)) || { count: 0 };
      save(); renderAll();
      toast(bp.count ? ('已调整 ' + bp.count + ' 款机型价格') : '没有在售机型');
      return;
    }
    if (a === 'batch-stockdays') {
      if (!simHas('batchStockDays')) { toast('批量库存策略尚未就绪'); return; }
      var bs = S.batchStockDays(st) || { changed: 0, msg: '' };
      save(); renderAll();
      toast(bs.msg || ('已调整 ' + (bs.changed || 0) + ' 款机型的库存天数'));
      return;
    }
    if (a === 'batch-prune') {
      openModal('<h3>清理低效机型</h3>' +
        '<p>将停产长期亏损或销量低迷的在售机型；若所有在售机型都低效，会保留销量最高的一款，避免清空产品线。</p>' +
        '<div class="modal-options"><button class="btn danger" data-action="batch-prune-confirm">确认清理</button>' +
        '<button class="btn ghost" data-action="close">取消</button></div>');
      return;
    }
    if (a === 'eco-upgrade') {
      if (!simHas('ecoUpgrade')) { toast('生态升级尚未就绪'); return; }
      var eur = S.ecoUpgrade(st);
      toast(eur.msg || (eur.ok ? '生态服务已升级' : '暂时无法升级'));
      if (eur.ok) { save(); renderAll(); }
      return;
    }
    if (a === 'set-theme') {
      var th = themeList().filter(function (x) { return x.id === el.dataset.v; })[0];
      if (!th) return;
      try { localStorage.setItem(THEME_KEY, th.id); } catch (e) {}
      applyTheme(th.id);
      renderAll();
      toast('界面主题色：' + th.name + (th.desc ? '（' + th.desc + '）' : ''));
      return;
    }
    if (a === 'toggle-auto') {
      var key = el.dataset.key;
      st[key] = key === 'autoPrice' ? !st[key] : (st[key] === false);
      save(); renderAll();
      var autoNames = { autoProduction: '自动生产', autoPrice: '自动定价', autoCapacity: '自动扩产', autoRival: '自动应对对手动作' };
      toast((autoNames[key] || key) + '：' + (st[key] ? '开' : '关'));
      return;
    }
    if (a === 'set-demand') {
      var dm = (D.DEMAND_MODES || []).filter(function (x) { return x.id === el.dataset.v; })[0];
      if (!dm) return;
      st.demandMode = dm.id;
      save(); renderAll();
      toast('需求波动：' + dm.name + '（' + dm.desc + '）');
      return;
    }
    if (a === 'set-rivalnews') {
      var rm = (D.RIVAL_NEWS_MODES || []).filter(function (x) { return x.id === el.dataset.v; })[0];
      if (!rm) return;
      st.rivalNews = rm.id;
      save(); renderAll();
      toast('友商消息：' + rm.name + (rm.days ? '（约 ' + rm.days + ' 天一条）' : '（关闭）'));
      return;
    }
    if (a === 'set-eventmode') {
      var em = (D.EVENT_MODES || []).filter(function (x) { return x.id === el.dataset.v; })[0];
      if (!em) return;
      st.eventMode = em.id;
      save(); renderAll();
      toast('随机事件频率：' + em.name + '（' + em.desc + '）');
      return;
    }
    if (a === 'set-shockmode') {
      var sm = (D.SHOCK_MODES || []).filter(function (x) { return x.id === el.dataset.v; })[0];
      if (!sm) return;
      st.shockMode = sm.id;
      save(); renderAll();
      toast('市场波动频率：' + sm.name + '（' + sm.desc + '）');
      return;
    }
    if (a === 'set-rivalaggr') {
      if (!(st.aiRivals && st.rivalCounterplay !== false)) { toast('需先开启「竞品 AI 策略」和「活的对手」'); return; }
      var am = (D.RIVAL_AGGR_MODES || []).filter(function (x) { return x.id === el.dataset.v; })[0];
      if (!am) return;
      st.rivalAggr = am.id;
      save(); renderAll();
      toast('对手攻势强度：' + am.name + '（' + (am.desc || '') + '）');
      return;
    }
    if (a === 'chart-metric') {
      var mm = el.dataset.m || 'sales';
      if (['sales', 'cash', 'brand', 'share', 'cover'].indexOf(mm) < 0) return;
      ui.chartMetric = mm;
      renderAll();
      return;
    }
    if (a === 'rival-defend') {
      var rd = S.rivalDefend(st, el.dataset.id || id, el.dataset.kind || 'dismiss');
      if (!rd || !rd.ok) { if (rd && rd.msg) toast(rd.msg); return; }
      save(); renderAll();
      toast(rd.msg);
      return;
    }
    if (a === 'month-report') { showMonthReport(Number(el.dataset.i) || 0); return; }
    if (a === 'month-report-png') { makeMonthReportCard(Number(el.dataset.i) || 0); return; }
    if (a === 'launch') { doLaunch(); return; }
    if (a === 'price') { askPrice(id); return; }
    if (a === 'stockdays-custom') {
      var sdv = Number(($('stockDaysVal') && $('stockDaysVal').value) || 0);
      if (!sdv) { toast('天数不对'); return; }
      sdv = Math.max(3, Math.min(90, Math.round(sdv)));
      var spc = st.products.filter(function (x) { return x.id === id; })[0];
      if (spc) {
        spc.stockDays = sdv;
        save(); renderAll(); closeModal();
        toast('库存策略：备 ' + sdv + ' 天');
      }
      return;
    }
    if (a === 'stockdays') {
      var sp = st.products.filter(function (x) { return x.id === id; })[0];
      if (sp) {
        sp.stockDays = Number(el.dataset.n);
        save(); renderAll(); closeModal();
        toast('库存策略：备 ' + sp.stockDays + ' 天');
      }
      return;
    }
    if (a === 'stockpile') { askStockpile(id); return; }
    if (a === 'stockpile-do') { doStockpile(id, Number(el.dataset.n)); return; }
    if (a === 'stockpile-custom') {
      var sv = Number(($('stockVal') && $('stockVal').value) || 0);
      if (!sv || sv < 1) { toast('数量不对'); return; }
      doStockpile(id, sv);
      return;
    }
    if (a === 'prod') { askProd(id); return; }
    if (a === 'cancel-refit') {
      ui.draft = null;
      ui.view = 'lineup';
      renderAll();
      toast('已取消改款');
      return;
    }
    if (a === 'refit') { startRefit(id); return; }
    if (a === 'gen-part') { doGenPart(el.dataset.kind); return; }
    if (a === 'lineup-filter') { lineupFilter = el.dataset.id; renderAll(); return; }
    if (a === 'prod-custom') {
      var pv = Number(($('prodVal') && $('prodVal').value) || 1);
      doSetProd(el.dataset.id, Math.max(0, Math.min(3, pv)));
      return;
    }
    if (a === 'prod-cap') {
      var amt = Number(el.dataset.n) || 2000;
      if (!S.buyCapacity(st, amt)) { toast('现金不足，扩产失败'); return; }
      save(); renderAll(); closeModal();
      toast('产能 +' + comma(amt) + ' 台/天，现在 ' + comma(st.capacity));
      return;
    }
    if (a === 'prod-set') { doSetProd(el.dataset.id, Number(el.dataset.val)); return; }
    if (a === 'kill') { askKill(id); return; }
    if (a === 'capacity') { askCapacity(); return; }
    if (a === 'loan') { askLoan(); return; }
    if (a === 'manna') { doManna(Number(el.dataset.pct)); return; }
    if (a === 'challenge-code') { showChallenge(); return; }
    if (a === 'marketing') { askMarketing(); return; }
    if (a === 'enter') { doEnter(id); return; }
    if (a === 'ask') {
      var qq = el.dataset.q || '';
      // 快捷问题：有大模型走模型，否则直接给基于当前局面数字的具体回答
      if (llm.enabled && llm.key) {
        var inp = $('chatInput');
        if (!inp) return;
        inp.value = qq;
        sendChat();
        return;
      }
      ui.chat.push({ role: 'me', text: qq });
      ui.chat.push({ role: 'ai', text: quickAnswer(qq) });
      renderAll();
      scrollChat();
      return;
    }
    if (a === 'goal-pick') {
      if (!st.yearGoals || st.finished || st.gameOver) return;
      var go = st.yearGoals.options.filter(function (o) { return o.id === el.dataset.id; })[0];
      if (!go) return;
      st.yearGoals.picked = go;
      save(); renderAll();
      toast('已选择年度目标「' + go.name + '」，年底自动结算');
      return;
    }
    if (a === 'goal-unpick') {
      if (!st.yearGoals) return;
      st.yearGoals.picked = null;
      save(); renderAll();
      return;
    }
    if (a === 'send') { sendChat(); return; }
    if (a === 'ai-project') {
      ui.chat.push({ role: 'me', text: '推演未来 90 天' });
      ui.chat.push({ role: 'ai', text: aiProject() });
      renderAll();
      scrollChat();
      return;
    }
    if (a === 'strategy') { openStrategy(); return; }
    if (a === 'strategy-pick') {
      var sc2 = (ui._scen || [])[Number(el.dataset.i)];
      if (!sc2 || !st) return;
      st.stance = { name: sc2.name, summary: sc2.summary, moves: sc2.moves || [], day: st.day };
      closeModal();
      save();
      renderAll();
      toast('已采纳战略「' + sc2.name + '」，显示在简报卡上');
      return;
    }
    if (a === 'sue') {
      if (!st) return;
      var sueRes = S.sueRival(st, el.dataset.id);
      if (!sueRes.ok) { toast(sueRes.msg); return; }
      save();
      renderAll();
      toast(sueRes.msg);
      return;
    }
    if (a === 'gen-event') {
      if (st.pendingEvent) { showEvent(); return; }
      S.genEvent(st);
      save();
      renderAll();
      showEvent();
      return;
    }
    if (a === 'ai-event') { aiEvent(); return; }
    if (a === 'rd-tune') {
      var part2 = S.tuneResearch(st, el.dataset.mode);
      closeModal();
      save();
      renderAll();
      toast(part2 ? '「' + part2.name + '」已定型' : '定型失败');
      return;
    }
    if (a === 'ai-fix') {
      var al = activeAlerts();
      if (!al.length) { toast('当前没有火烧眉毛的事'); return; }
      var res = execAlert(al[0].action);
      if (res === 'done') toast('AI 已处置：' + al[0].label);
      else if (res === '现金不足') toast('现金不足，扩产失败');
      return;
    }
    if (a === 'alert-act') {
      var kind = el.dataset.kind;
      if (kind === 'capacity') {
        if (!S.buyCapacity(st, 2000)) { toast('现金不足'); return; }
        toast('已扩产 2000 台/天');
      } else if (kind === 'pricecut') {
        st.products.forEach(function (p) {
          if (p.active && !p.discontinued) S.applyPrice(st, p, Math.max(199, p.price - 300));
        });
        toast('全系降价 300');
      } else if (kind === 'loan') { askLoan(); return; }
      else if (kind === 'rd') { ui.view = 'rd'; renderAll(); return; }
      else if (kind === 'designer') { ui.view = 'designer'; if (!ui.draft) makeDraft(); renderAll(); return; }
      else if (kind === 'lineup') { ui.view = 'lineup'; renderAll(); return; }
      else if (kind === 'market') { ui.view = 'market'; renderAll(); return; }
      else if (kind === 'marketing') { askMarketing(); return; }
      else if (kind === 'repay') {
        var r3 = S.repay(st, st.debt || 0);
        if (!r3.ok) { toast(r3.msg || '没有可还的钱'); return; }
        toast('还款 ' + m(r3.amount) + '，负债 ' + m(st.debt));
      }
      save(); renderAll();
      return;
    }
    if (a === 'research') {
      var rr = S.startResearch(st, el.dataset.kind, el.dataset.tier);
      if (!rr.ok) { toast(rr.msg); return; }
      save();
      renderAll();
      toast('立项：' + rr.project.name + '，' + rr.project.total + ' 天后见');
      return;
    }
    if (a === 'snapshot') { takeSnapshot('手动存档'); renderAll(); toast('已记录一个存档'); return; }
    if (a === 'restore') {
      var idx = Number(el.dataset.i);
      var sn = loadSnaps()[idx];
      if (!sn) return;
      openModal('<h3>回档</h3><p>回到 ' + esc(sn.date) + '「' + esc(sn.label) + '」？当前进度会被覆盖。</p>' +
        '<div class="modal-options"><button class="btn danger" data-action="restore-confirm" data-i="' + idx + '">确定回档</button>' +
        '<button class="btn ghost" data-action="close">取消</button></div>');
      return;
    }
    if (a === 'restore-confirm') { closeModal(); restoreSnap(Number(el.dataset.i)); return; }
    if (a === 'save') { save(); toast('已保存'); return; }
    if (a === 'save-code') { openSaveCode(); return; }
    if (a === 'import-code-open') { openImportCode(); return; }
    if (a === 'export') { exportSave(); return; }
    if (a === 'import') { importSave(); return; }
    /* ---------------- V3.27.16 财务/供应链/社区/团队/品牌/市场/传承 actions ---------------- */
    if (a === 'tradein-toggle') {
      var trOn = st.tradein && st.tradein.on;
      var rTr = doSim('tradeInToggle', [st, !trOn]);
      afterSim(rTr);
      return;
    }
    if (a === 'series-tier') {
      var rTier = doSim('setSeriesTier', [st, el.dataset.id, Number(el.dataset.tier)]);
      afterSim(rTier);
      return;
    }
    if (a === 'series-add') {
      var sBrand = el.dataset.brand || 'main';
      var nameInput = $('seriesName_' + sBrand);
      var tierInput = $('seriesTier_' + sBrand);
      var sName = nameInput ? nameInput.value : '';
      var sTier = tierInput ? Number(tierInput.value) : 3;
      var rAdd = doSim('addSeries', [st, sBrand, sName, sTier]);
      afterSim(rAdd);
      return;
    }
    if (a === 'promo-prep') {
      var rPromo = doSim('promoPrep', [st, el.dataset.id, Number(el.dataset.budget)]);
      afterSim(rPromo);
      return;
    }
    if (a === 'rival-acquire') {
      var rAcq = doSim('acquireRival', [st, el.dataset.id]);
      afterSim(rAcq);
      return;
    }
    if (a === 'rival-poach') {
      var rPoach = doSim('poachRivalTeam', [st, el.dataset.id]);
      afterSim(rPoach);
      return;
    }
    if (a === 'sup-contract') {
      var rCon = doSim('signSupplyContract', [st, el.dataset.id]);
      afterSim(rCon);
      return;
    }
    if (a === 'sup-dual') {
      var rDual = doSim('enableDualSupply', [st, el.dataset.id]);
      afterSim(rDual);
      return;
    }
    if (a === 'sup-stock') {
      var rStock = doSim('buySupplyStock', [st, el.dataset.id, Number(el.dataset.n)]);
      afterSim(rStock);
      return;
    }
    if (a === 'com-build') {
      var rBuild = doSim('communityBuild', [st]);
      afterSim(rBuild);
      return;
    }
    if (a === 'com-beta') {
      var rBeta = doSim('recruitBeta', [st]);
      afterSim(rBeta);
      return;
    }
    if (a === 'com-vote') {
      var rVote = doSim('runFeatureVote', [st, el.dataset.id]);
      afterSim(rVote);
      return;
    }
    if (a === 'com-fansday') {
      var rFans = doSim('holdFansDay', [st]);
      afterSim(rFans);
      return;
    }
    if (a === 'team-hire') {
      var rHire = doSim('teamHire', [st, el.dataset.role]);
      afterSim(rHire);
      return;
    }
    if (a === 'team-train') {
      var rTrain = doSim('teamTrain', [st, el.dataset.role]);
      afterSim(rTrain);
      return;
    }
    if (a === 'team-retain') {
      var rRetain = doSim('teamRetain', [st]);
      afterSim(rRetain);
      return;
    }
    if (a === 'hall-restart') {
      var techEl = $('hallTechCarry');
      var legacyRadio = document.querySelector('input[name="hallLegacy"]:checked');
      var tplEl = $('hallTemplate');
      legacySave({
        techCarry: !!(techEl && techEl.checked),
        legacyId: legacyRadio ? (legacyRadio.value || null) : null,
        templateId: tplEl ? (tplEl.value || null) : null,
        day: st.day
      });
      confirmNewGame();
      return;
    }
    if (a === 'newgame') { confirmNewGame(); return; }
    if (a === 'save-llm') { saveLLM(); return; }
    if (a === 'resolve') { resolveEvent(Number(el.dataset.idx)); return; }
    if (a === 'random-brand') {
      $('inputBrand').value = D.BRAND_SUGGEST[Math.floor(Math.random() * D.BRAND_SUGGEST.length)];
      return;
    }
  }

  // 机型名被清空时兜底：改款沿用原名，新机按当年代数自动命名
  function draftName() {
    var d = ui.draft;
    if (!d) return '';
    if (d.name && String(d.name).trim()) return d.name;
    var origP = d.editId ? st.products.filter(function (x) { return x.id === d.editId; })[0] : null;
    d.name = origP && origP.name ? origP.name : autoModelName();
    return d.name;
  }

  function doLaunch() {
    var d = ui.draft;
    if (!d) return;
    draftName();
    var rd = S.launchCost(st, d.spec, d.brandId) + d.buzz * 3e7;
    if (d.editId) {
      var p = st.products.filter(function (x) { return x.id === d.editId; })[0];
      var cost = Math.round(S.launchCost(st, d.spec, p ? p.brandId : 'main') * 0.45);
      openModal('<h3>确认改款</h3>' +
        '<p>把「' + esc(p ? p.name : '') + '」的配置换成新方案，定价 ¥' + comma(d.price) + '。<br>' +
        '改款研发费用 <b>' + m(cost) + '</b>，账上 ' + m(st.cash) + '。</p>' +
        '<div class="modal-options">' +
          '<button class="btn primary" data-action="launch-confirm">确认改款</button>' +
          '<button class="btn ghost" data-action="close">再想想</button>' +
        '</div>');
      return;
    }
    var html = '<h3>确认发布</h3>' +
      '<p>「' + esc(d.name) + '」定价 ¥' + comma(d.price) + '，归属 <b>' + esc(S.brandLabel(st, d.brandId)) + '</b>。<br>' +
      '研发与发布会合计需要 <b>' + m(rd) + '</b>，你现在账上有 ' + m(st.cash) + '。</p>' +
      '<div class="modal-options">' +
        '<button class="btn primary" data-action="launch-confirm">确认发布</button>' +
        '<button class="btn ghost" data-action="close">再想想</button>' +
      '</div>';
    openModal(html);
  }

  function launchConfirm() {
    var d = ui.draft;
    draftName();
    takeSnapshot(d.editId ? '改款前 · ' + d.name : '发布前 · ' + d.name);
    if (d.editId) {
      var refitExtras = d.extras || { warranty: 1, care: false, accessories: [], osYears: 0 };
      if (refitExtras.osYears === undefined) refitExtras.osYears = 0;
      var r2 = S.refit(st, d.editId, {
        spec: d.spec, price: Number(d.price), name: d.name,
        seriesId: d.seriesId || null,
        extras: refitExtras
      });
      closeModal();
      if (!r2.ok) { toast(r2.msg); return; }
      save();
      ui.view = 'lineup';
      ui.draft = null;
      clearUndo();
      ui.compareId = '';
      ui.delta = null;
      renderAll();
      toast('改款完成，花了 ' + m(r2.cost));
      return;
    }
    var launchExtras = d.extras || { warranty: 1, care: false, accessories: [], osYears: 0 };
    if (launchExtras.osYears === undefined) launchExtras.osYears = 0;
    var r = S.launch(st, {
      spec: d.spec, price: Number(d.price), name: d.name, buzz: d.buzz,
      brandId: d.brandId, skus: d.skus, seriesId: d.seriesId || null,
      extras: launchExtras
    });
    closeModal();
    if (!r.ok) { toast(r.msg); return; }
    save();
    ui.view = 'dash';
    ui.draft = null;
    clearUndo();
    ui.compareId = '';
    ui.delta = null;
    renderAll();
    toast('发布成功，媒体评分 ' + r.score.toFixed(1));
  }

  function askPrice(pid) {
    var p = st.products.filter(function (x) { return x.id === pid; })[0];
    if (!p) return;
    var rows = (p.skus && p.skus.length
      ? p.skus.map(function (s) {
        var ram = S.get(D.RAMS, s.ram), sto = S.get(D.STORAGES, s.sto);
        return '<label class="field" style="margin-top:8px"><span class="field-label">' + esc(skuLabel(s)) + ' · ' +
          (ram ? ram.name : '') + ' + ' + (sto ? sto.name : '') + '</span>' +
          '<input class="skuPrice" data-sku="' + s.id + '" type="number" value="' + s.price + '" step="50" min="199"></label>';
      }).join('')
      : '<label class="field"><span class="field-label">新价格</span><input id="newPrice" type="number" value="' + p.price + '" step="50"></label>');

    openModal('<h3>调整价格</h3><p>' + (p.skus && p.skus.length > 1 ? '每个内存版本独立定价。' : '当前 ¥' + comma(p.price) + '。') +
      '降价会激怒老用户，但能救销量。</p>' + rows +
      '<div class="modal-options"><button class="btn primary" data-action="price-confirm" data-id="' + pid + '">确定</button>' +
      '<button class="btn ghost" data-action="close">取消</button></div>');
  }

  /* 限时促销弹窗（V3.5.0）：3 档时长 × 3 档折扣 */
  function askPromo(pid) {
    var p = st.products.filter(function (x) { return x.id === pid; })[0];
    if (!p) return;
    if (p.promo) { toast('「' + p.name + '」已经在促销中了，同机型同时只能有一个'); return; }
    var days = [7, 14, 30];
    var rates = [[0.95, '95 折'], [0.9, '9 折'], [0.85, '85 折']];
    var grid = rates.map(function (r) {
      return days.map(function (dd) {
        return '<button class="btn small promo-opt" data-action="promo-set" data-id="' + pid +
          '" data-days="' + dd + '" data-rate="' + r[0] + '">' + dd + ' 天 · ' + r[1] +
          '<br><span class="hint">销量 ×' + S.promoBoost(r[0]).toFixed(2) + '</span></button>';
      }).join('');
    }).join('');
    openModal('<h3>限时促销</h3>' +
      '<p>「' + esc(p.name) + '」当前 ¥' + comma(p.price) + '。促销期间按折扣价销售，销量还有一小截加成；' +
      '到期自动回弹原价并在新闻里记一条。同机型同时只能有一个促销，可随时提前取消。</p>' +
      '<div class="modal-options promo-grid" style="grid-template-columns:repeat(3,1fr)">' + grid + '</div>' +
      '<div class="modal-options"><button class="btn ghost" data-action="close">关闭</button></div>');
  }

  function askProd(pid) {
    var p = st.products.filter(function (x) { return x.id === pid; })[0];
    if (!p) return;
    var cur = p.prodShare === undefined ? 1 : p.prodShare;
    var planQty = Math.round(p.lastPlanned || 0);
    var realQty = Math.round(p.lastProduced || 0);
    var shortBy = planQty > realQty + 1;
    var wantRef = Math.max(p.lastWant || 0, p.lastSales || 0);
    var coverTxt = p.stock > 0 && wantRef > 1 ? (Math.round(p.stock / wantRef * 10) / 10) + ' 天' : (p.stock > 0 ? '—' : '0 天');
    var tgtDays = p.stockDays === undefined ? 18 : p.stockDays;
    var opts = [0, 0.5, 1, 1.5, 2, 3].map(function (v) {
      return '<button class="btn small' + (Math.abs(cur - v) < 0.01 ? ' primary' : '') + '" data-action="prod-set" data-id="' + pid + '" data-val="' + v + '">' +
        (v === 0 ? '暂停生产' : '×' + v) + '</button>';
    }).join('');
    openModal('<h3>产量权重</h3>' +
      '<p>总产能是 ' + comma(st.capacity) + ' 台/天。自动生产时每条产线按「缺多少补多少」的计划量排产，再按这个权重在机型间分配；各档配置（SKU）按最近 30 天的需求占比分配产量。「' + esc(p.name) + '」当前权重 ×' + cur + '。</p>' +
      '<div class="stat-list" style="margin-bottom:10px">' +
        '<div class="stat-line"><span class="lab">昨日计划</span><span class="val">' + comma(planQty) + ' 台</span></div>' +
        '<div class="stat-line"><span class="lab">昨日实际</span><span class="val ' + (shortBy ? 'warn' : '') + '">' + comma(realQty) + ' 台</span></div>' +
        '<div class="stat-line"><span class="lab">库存可售</span><span class="val ' + (p.stock > 0 && wantRef > 1 && p.stock / wantRef < 5 ? 'warn' : '') + '">' + coverTxt + ' · 库存 ' + comma(p.stock || 0) + ' 台</span></div>' +
        '<div class="stat-line"><span class="lab">目标库存</span><span class="val">备 ' + tgtDays + ' 天</span></div>' +
        (shortBy ? '<div class="hint">产能不够，计划和实际对不上。权重只是「想要多少」，总产能才是硬上限——下面点「加产能」、在设置页打开「自动扩产」，或者关掉低效机型。</div>' : '') +
      '</div>' +
      '<div class="row" style="gap:8px;margin-bottom:10px"><button class="btn small good" data-action="prod-cap" data-id="' + pid + '" data-n="2000">加产能 +2000 台/天</button>' +
      '<button class="btn small" data-action="prod-cap" data-id="' + pid + '" data-n="8000">+8000 台/天</button></div>' +
      '<div class="modal-options" style="grid-template-columns:1fr 1fr">' + opts + '</div>' +
      '<div class="divider" style="margin:10px 0"></div>' +
      '<div class="field-label">库存策略 <em>目标库存天数：库存少了加速补，库存多了主动放慢消化</em></div>' +
      '<div class="modal-options" style="grid-template-columns:1fr 1fr">' +
      [['保守 10 天', '10'], ['标准 18 天', '18'], ['充足 30 天', '30'], ['压货 50 天', '50']].map(function (x) {
        var on = (p.stockDays === undefined ? 18 : p.stockDays) === Number(x[1]);
        return '<button class="btn small ' + (on ? 'primary' : '') + '" data-action="stockdays" data-id="' + pid + '" data-n="' + x[1] + '">' + x[0] + '</button>';
      }).join('') +
      '</div>' +
      '<label class="field" style="margin-top:10px"><span class="field-label">自定义库存天数（3–90）</span>' +
      '<input id="stockDaysVal" type="number" min="3" max="90" step="1" value="' + (p.stockDays === undefined ? 18 : p.stockDays) + '"></label>' +
      '<div class="modal-options" style="grid-template-columns:1fr 1fr">' +
      '<button class="btn small primary" data-action="stockdays-custom" data-id="' + pid + '">应用天数</button>' +
      '<button class="btn small ghost" data-action="close">关闭</button></div>' +
      '<label class="field" style="margin-top:10px"><span class="field-label">自定义权重（0–3，可填小数）</span>' +
      '<input id="prodVal" type="number" min="0" max="3" step="0.1" value="' + cur + '"></label>' +
      '<div class="modal-options" style="grid-template-columns:1fr 1fr">' +
      '<button class="btn primary" data-action="prod-custom" data-id="' + pid + '">应用自定义</button>' +
      '<button class="btn ghost" data-action="close">关闭</button></div>');
  }

  function askStockpile(pid) {
    var p = st.products.filter(function (x) { return x.id === pid; })[0];
    if (!p) return;
    var uc = p.unitCost || 0;
    var opts = [1000, 5000, 20000, 50000].map(function (n) {
      return '<button class="btn small" data-action="stockpile-do" data-id="' + pid + '" data-n="' + n + '">' +
        n.toLocaleString() + ' 台 · ' + m(n * uc) + '</button>';
    }).join('');
    openModal('<h3>提前备货</h3>' +
      '<p>「' + esc(p.name) + '」单台成本 ¥' + comma(uc) + '，库存 ' + comma(p.stock || 0) + ' 台。' +
      '备货是一次性现金投入，货会立刻进仓，之后不用等产线。</p>' +
      '<div class="modal-options" style="grid-template-columns:1fr 1fr">' + opts + '</div>' +
      '<label class="field" style="margin-top:10px"><span class="field-label">自定义数量</span>' +
      '<input id="stockVal" type="number" min="100" step="100" value="5000"></label>' +
      '<div class="modal-options" style="grid-template-columns:1fr 1fr">' +
      '<button class="btn primary" data-action="stockpile-custom" data-id="' + pid + '">应用</button>' +
      '<button class="btn ghost" data-action="close">取消</button></div>');
  }

  function doStockpile(pid, n) {
    var r = S.stockpile(st, pid, n);
    closeModal();
    if (!r.ok) { toast(r.msg); return; }
    save();
    renderAll();
    toast('已备货 ' + r.units.toLocaleString() + ' 台，花费 ' + m(r.cost));
  }

  function doSetProd(pid, v) {
    S.setProdShare(st, pid, v);
    closeModal();
    save();
    renderAll();
    toast('产量权重已设为 ×' + v);
  }
  function startRefit(pid) {
    var p = st.products.filter(function (x) { return x.id === pid; })[0];
    if (!p) return;
    var spec = JSON.parse(JSON.stringify(p.spec || {}));
    if (!spec.lenses) spec.lenses = [];
    if (!spec.lightness) spec.lightness = 'std';
    if (!spec.cutout) spec.cutout = 'none';
    if (!spec.features) spec.features = [];
    var skus = (p.skus || []).map(function (s) {
      return { ram: s.ram, sto: s.sto, price: s.price, tag: s.tag, alias: s.alias || '', unitCost: s.unitCost };
    });
    if (!skus.length) skus = S.buildSkus(st, spec, p.price || 1999, true);
    ui.draft = {
      spec: spec,
      name: p.name,
      price: p.price,
      buzz: 0.3,
      brandId: p.brandId || 'main',
      seriesId: p.seriesId || null,
      skus: skus,
      extras: {
        warranty: p.warranty || 1, care: !!p.care, accessories: (p.accIds || []).slice(),
        osYears: (p.osYears != null ? p.osYears : 0)
      },
      editId: pid
    };
    clearUndo();
    ui.compareId = pid;
    ui.delta = null;
    ui.view = 'designer';
    renderAll();
  }

  function doGenPart(kind) {
    var r = S.generatePart(st, kind);
    if (!r.ok) { toast(r.msg); return; }
    save();
    renderAll();
    toast('研发出「' + r.part.name + '」，已进入可用列表');
  }

  function askKill(pid) {
    var p = st.products.filter(function (x) { return x.id === pid; })[0];
    if (!p) return;
    openModal('<h3>停产</h3><p>停产「' + esc(p.name) + '」后，剩余库存会按成本处理。确定吗？</p>' +
      '<div class="modal-options"><button class="btn danger" data-action="kill-confirm" data-id="' + pid + '">停产</button>' +
      '<button class="btn ghost" data-action="close">取消</button></div>');
  }

  function askCapacity() {
    var cost = 1500;
    openModal('<h3>调整产能</h3><p>当前 ' + comma(st.capacity) + ' 台/天。每增加 1 台/天的产能需要 ¥' + comma(cost) + '，一周内到货。</p>' +
      '<label class="field"><span class="field-label">增加多少台/天</span><input id="capAdd" type="number" value="1000" step="500" min="100"></label>' +
      '<div class="modal-options"><button class="btn primary" data-action="cap-confirm">扩产</button>' +
      '<button class="btn ghost" data-action="close">取消</button></div>');
  }

  function askLoan() {
    var avail = S.loanAvailable(st);
    var limit = S.loanLimit(st);
    openModal('<h3>银行贷款</h3>' +
      '<p>年化利率 <b>' + Math.round((st.debtRate || 0.11) * 100) + '%</b>，按天计息、随时可还。' +
      '<br>当前负债 ' + m(st.debt || 0) + '，授信上限 ' + m(limit) + '，还能借 <b>' + m(avail) + '</b>。</p>' +
      '<label class="field"><span class="field-label">借入金额（万元）</span>' +
      '<input id="loanAmt" type="number" step="100" min="100" value="' + Math.round(Math.min(avail, 1e8) / 1e4) + '"></label>' +
      '<div class="modal-options">' +
      '<button class="btn primary" data-action="loan-borrow">借入</button>' +
      ((st.debt || 0) > 0 ? '<button class="btn" data-action="loan-repay">还清全部负债（' + m(st.debt) + '）</button>' : '') +
      '<button class="btn ghost" data-action="close">取消</button></div>');
  }

  function doManna(pct) {
    var gain = S.manna(st, pct);
    save();
    renderAll();
    toast('天降馅饼：+' + m(gain) + '，账上 ' + m(st.cash));
  }

  function showChallenge() {
    var q = 'seed=' + st.seed +
      '&diff=' + (st.difficulty && st.difficulty.id || 'normal') +
      '&origin=' + (st.origin && st.origin.id || 'small') +
      '&style=' + (st.style ? st.style.id : 'geek') +
      '&capital=' + ((st.startCapital || st.cash) / 1e8).toFixed(1) +
      '&brand=' + encodeURIComponent(st.brandName);
    var url = location.href.split('?')[0] + '?' + q;
    openModal('<h3>挑战码</h3><p>把这串链接发给朋友，他打开后会从完全相同的市场开局（同样的随机数、同样的难度和出身）。' +
      '两个人各玩各的，最后比品牌值和累计销量。</p>' +
      '<textarea id="codeOut" readonly style="width:100%;height:96px;background:var(--panel-3);border:1px solid var(--line-2);border-radius:8px;padding:8px;font-family:var(--mono);font-size:11px;color:var(--dim)">' + esc(url) + '</textarea>' +
      '<div class="modal-options"><button class="btn primary" data-action="copy-code">复制链接</button>' +
      '<button class="btn ghost" data-action="close">关闭</button></div>');
  }

  function askMarketing() {
    openModal('<h3>营销预算</h3><p>当前每天 ' + m(st.marketing.daily) + '。<br>持续投放会提升品牌认知和首发热度，但边际递减。</p>' +
      '<label class="field"><span class="field-label">每天投入（万元）</span><input id="mktVal" type="number" value="' + Math.round(st.marketing.daily / 1e4) + '" step="5" min="0"></label>' +
      '<div class="modal-options"><button class="btn primary" data-action="mkt-confirm">确定</button>' +
      '<button class="btn ghost" data-action="close">取消</button></div>');
  }

  function doEnter(rid) {
    var def = D.REGIONS.filter(function (x) { return x.id === rid; })[0];
    openModal('<h3>进入' + def.name + '市场</h3><p>一次性投入 ' + m(def.entryCost) + '，之后需要约 4 个月把渠道铺开。<br>' + esc(def.base) + '</p>' +
      '<div class="modal-options"><button class="btn primary" data-action="enter-confirm" data-id="' + rid + '">确认进入</button>' +
      '<button class="btn ghost" data-action="close">取消</button></div>');
  }

  function confirmNewGame() {
    openModal('<h3>新开一局</h3><p>当前进度会被覆盖。确定吗？</p>' +
      '<div class="modal-options"><button class="btn danger" data-action="newgame-confirm">确定</button>' +
      '<button class="btn ghost" data-action="close">取消</button></div>');
  }

  /* ---------------- 版本快照（回档） ---------------- */
  var SNAP_KEY = 'phone_era_snaps_v1';

  function loadSnaps() {
    try { return JSON.parse(localStorage.getItem(SNAP_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveSnaps(list) {
    try { localStorage.setItem(SNAP_KEY, JSON.stringify(list)); } catch (e) { console.warn('快照保存失败', e); }
  }
  function takeSnapshot(label) {
    if (!st) return;
    try {
      var clone = JSON.parse(JSON.stringify(st));
      clone.history = (clone.history || []).slice(-200);
      clone.news = (clone.news || []).slice(0, 20);
      var list = loadSnaps();
      list.unshift({
        t: Date.now(),
        date: S.dateString(st.day),
        label: label || '自动存档',
        brand: Math.round(st.brand),
        cash: st.cash,
        data: clone
      });
      if (list.length > 6) list.length = 6;
      saveSnaps(list);
    } catch (e) { console.warn('快照失败', e); }
  }
  function restoreSnap(i) {
    var list = loadSnaps();
    var snap = list[i];
    if (!snap) return;
    st = snap.data;
    normalizeSave();
    save();
    renderAll();
    toast('已回档到 ' + snap.date + '（' + snap.label + '）');
  }

  /* ---------------- 存档 ---------------- */
  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(st));
    } catch (e) { console.warn('保存失败', e); }
  }
  function loadSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.products) return null;
      return s;
    } catch (e) { return null; }
  }
  function exportSave() {
    var blob = new Blob([JSON.stringify(st, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'phone-era-' + st.brandName + '-' + st.year + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }
  function importSave() {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.onchange = function () {
      var f = inp.files[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        try {
          var s = JSON.parse(fr.result);
          if (!s.products || !s.competitors) throw new Error('不是有效的存档');
          st = s;
          save();
          renderAll();
          toast('存档已导入');
        } catch (e) { toast('导入失败：' + e.message); }
      };
      fr.readAsText(f);
    };
    inp.click();
  }
  function saveLLM() {
    llm.enabled = $('llmOn').value === '1';
    llm.baseUrl = $('llmUrl').value.trim() || 'https://api.openai.com/v1';
    llm.key = $('llmKey').value.trim();
    llm.model = $('llmModel').value.trim() || 'gpt-4o-mini';
    try { localStorage.setItem(LLM_KEY, JSON.stringify(llm)); } catch (e) {}
    toast('已保存');
    renderAll();
  }

  function b64encode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }
  function b64decode(b) {
    var bin = atob(b);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function saveCode() {
    var clone = JSON.parse(JSON.stringify(st));
    clone.history = (clone.history || []).slice(-240);
    clone.news = (clone.news || []).slice(0, 12);
    return b64encode(JSON.stringify(clone));
  }
  function openSaveCode() {
    var code = saveCode();
    openModal('<h3>存档码</h3><p>复制下面这段文本，发到手机上粘贴到「从存档码导入」即可继续这一局。' +
      '<br><span class="hint">长度 ' + Math.round(code.length / 1024) + ' KB，越到后期越长。</span></p>' +
      '<textarea id="codeOut" readonly style="width:100%;height:120px;background:var(--panel-3);border:1px solid var(--line-2);border-radius:8px;padding:8px;font-family:var(--mono);font-size:11px;color:var(--dim)">' + esc(code) + '</textarea>' +
      '<div class="modal-options"><button class="btn primary" data-action="copy-code">复制</button>' +
      '<button class="btn ghost" data-action="close">关闭</button></div>');
  }
  function openImportCode() {
    openModal('<h3>从存档码导入</h3><p>把之前复制的存档码粘贴到下面。</p>' +
      '<textarea id="codeIn" style="width:100%;height:120px;background:var(--panel-3);border:1px solid var(--line-2);border-radius:8px;padding:8px;font-family:var(--mono);font-size:11px"></textarea>' +
      '<div class="modal-options"><button class="btn primary" data-action="import-code">导入</button>' +
      '<button class="btn ghost" data-action="close">取消</button></div>');
  }

  /* ---------------- 事件绑定 ---------------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var a = el.dataset.action;
    if (a === 'open-about') { openHomeAbout(); return; }
    if (a === 'about-back') { closeHomeAbout(); return; }
    if (a === 'launch-confirm') { launchConfirm(); return; }
    if (a === 'copy-code') {
      var ta = $('codeOut');
      if (ta) {
        ta.select();
        try { document.execCommand('copy'); toast('已复制'); }
        catch (e) { toast('请手动全选复制'); }
      }
      return;
    }
    if (a === 'import-code') {
      var raw = ($('codeIn') && $('codeIn').value || '').trim();
      if (!raw) { toast('没有内容'); return; }
      try {
        var obj = JSON.parse(b64decode(raw));
        if (!obj.products || !obj.competitors) throw new Error('不是有效的存档');
        st = obj;
        normalizeSave();
        save(); closeModal(); renderAll(); toast('存档已导入');
      } catch (e) {
        toast('导入失败：' + e.message);
      }
      return;
    }
    if (a === 'close') { closeModal(); return; }
    if (a === 'price-confirm') {
      var pid = el.dataset.id;
      var skuInputs = Array.prototype.slice.call(document.querySelectorAll('.skuPrice'));
      if (skuInputs.length) {
        var changed = 0;
        skuInputs.forEach(function (inp) {
          var v = Number(inp.value);
          if (v && v >= 99) { S.setSkuPrice(st, pid, inp.dataset.sku, v); changed++; }
        });
        if (!changed) { toast('价格太低'); return; }
      } else {
        var v2 = Number($('newPrice').value);
        if (!v2 || v2 < 99) { toast('价格太低'); return; }
        S.setPrice(st, pid, v2);
      }
      closeModal(); save(); renderAll();
      return;
    }
    if (a === 'kill-confirm') {
      S.discontinue(st, el.dataset.id);
      closeModal(); save(); renderAll();
      return;
    }
    if (a === 'cap-confirm') {
      var add = Number($('capAdd').value);
      if (!add || add < 100) { toast('至少 100 台/天'); return; }
      if (!S.buyCapacity(st, add)) { toast('现金不足'); return; }
      closeModal(); save(); renderAll(); toast('产能已增加');
      return;
    }
    if (a === 'mkt-confirm') {
      var mv = Number($('mktVal').value) * 1e4;
      if (!isFinite(mv) || mv < 0) { toast('数值不对'); return; }
      st.marketing.daily = mv;
      closeModal(); save(); renderAll();
      return;
    }
    if (a === 'enter-confirm') {
      var ok = S.enterRegion(st, el.dataset.id);
      closeModal();
      if (!ok) { toast('现金不足'); return; }
      save(); renderAll(); toast('已进入新市场');
      return;
    }
    if (a === 'loan-borrow') {
      var amt = Number(($('loanAmt') && $('loanAmt').value) || 0) * 1e4;
      var r = S.borrow(st, amt);
      closeModal();
      if (!r.ok) { toast(r.msg); return; }
      save(); renderAll(); toast('到账 ' + m(r.amount) + '，负债 ' + m(st.debt));
      return;
    }
    if (a === 'loan-repay') {
      var r2 = S.repay(st, st.debt);
      closeModal();
      if (!r2.ok) { toast(r2.msg); return; }
      save(); renderAll(); toast('还款 ' + m(r2.amount));
      return;
    }
    if (a === 'create-sub-confirm') {
      var nm = ($('subName') && $('subName').value.trim()) || '';
      var r = S.createSubBrand(st, el.dataset.tpl, nm);
      closeModal();
      if (!r.ok) { toast(r.msg); return; }
      save(); renderAll(); toast('子品牌「' + r.sub.name + '」已成立');
      return;
    }
    if (a === 'ipo-confirm') {
      if (typeof S.doIPO !== 'function') { closeModal(); toast('IPO 功能尚未就绪'); return; }
      var ir = S.doIPO(st, el.dataset.id);
      closeModal();
      toast(ir.msg || (ir.ok ? '上市完成' : '无法上市'));
      save(); renderAll();
      return;
    }
    if (a === 'spin-sub-confirm') {
      if (typeof S.spinOffSubBrand !== 'function') { closeModal(); toast('分拆功能尚未就绪'); return; }
      var sr2 = S.spinOffSubBrand(st, el.dataset.id);
      closeModal();
      toast(sr2.msg || (sr2.ok ? '分拆完成' : '无法分拆'));
      if (sr2.ok) { save(); renderAll(); }
      return;
    }
    if (a === 'batch-prune-confirm') {
      if (typeof S.batchPrune !== 'function') { closeModal(); toast('批量清理尚未就绪'); return; }
      var bpr = S.batchPrune(st);
      closeModal();
      save(); renderAll();
      toast(bpr.msg || (bpr.count ? ('已清理 ' + bpr.count + ' 款低效机型') : '没有需要清理的机型'));
      return;
    }
    if (a === 'newgame-confirm') {
      localStorage.removeItem(SAVE_KEY);
      location.reload();
      return;
    }
    handleAction(a, el);
  });

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'dName' && ui.draft) ui.draft.name = t.value;
    if (t.id === 'dPrice' && ui.draft) {
      beginInputSnap();
      var np = Number(t.value) || 0;
      ui.draft.price = np;
      syncPriceToSkus(np);
      updateDesignerNumbers();
    }
    if (t.id === 'dBuzz' && ui.draft) { beginInputSnap(); ui.draft.buzz = Number(t.value); updateDesignerNumbers(); }
    if (t.classList && t.classList.contains('sku-price') && ui.draft && ui.draft.skus) {
      beginInputSnap();
      var si2 = Number(t.dataset.i);
      if (ui.draft.skus[si2]) {
        ui.draft.skus[si2].price = Number(t.value);
        // 起售价永远等于所有版本里的最低价，改哪一档都重新算
        syncPriceFromSkus();
        updateDesignerNumbers();
      }
    }
    if (t.classList && t.classList.contains('sku-alias') && ui.draft && ui.draft.skus) {
      beginInputSnap();
      var sai = Number(t.dataset.i);
      if (ui.draft.skus[sai]) ui.draft.skus[sai].alias = String(t.value || '').slice(0, 8);
    }
    if (t.id === 'dColor' && ui.draft && ui.draft.spec) {
      beginInputSnap();
      ui.draft.spec.color = t.value;
      var stageEl = document.querySelector('.phone-stage');
      if (stageEl) stageEl.innerHTML = phoneSVG(ui.draft.spec, t.value, 112);   // 拖动时即时预览
    }
    if (t.id === 'paceSel') { ui.pace = Number(t.value); renderTop(); }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'aiRemindOn') {
      aiCfg.remind = !!t.checked;
      try { localStorage.setItem(AI_KEY, JSON.stringify(aiCfg)); } catch (err) {}
      toast('AI 自动提醒：' + (aiCfg.remind ? '开' : '关'));
      return;
    }
    if (t.id === 'aiBriefOn') {
      aiCfg.brief = !!t.checked;
      try { localStorage.setItem(AI_KEY, JSON.stringify(aiCfg)); } catch (err) {}
      toast('AI 自动简报：' + (aiCfg.brief ? '开' : '关') + (aiCfg.brief && (!llm.enabled || !llm.key) ? '（需先开大模型并填 Key）' : ''));
      return;
    }
    if (t.id === 'dCompare') {
      ui.compareId = t.value || '';
      refreshCompare();
      return;
    }
    if (t.id === 'dImport' && t.value && ui.draft) {
      var src = st.products.filter(function (x) { return x.id === t.value; })[0];
      if (src && src.spec) {
        pushUndo();
        var beforeImport = draftStat();
        ui.draft.spec = JSON.parse(JSON.stringify(src.spec));
        ui.draft.skus = (src.skus || []).map(function (s) {
          return { ram: s.ram, sto: s.sto, price: s.price, tag: s.tag, alias: s.alias || '', unitCost: s.unitCost };
        });
        if (!ui.draft.skus.length) {
          ui.draft.skus = S.buildSkus(st, ui.draft.spec, src.price || 1999, true);
        }
        ui.draft.name = autoModelName();
        syncPriceFromSkus();
        applyDelta('导入机型', beforeImport);
        renderAll();
      }
      return;
    }
    // 价格类输入：失焦/回车时才把「改动前」压进撤销栈
    if (t.id === 'dPrice' || t.id === 'dBuzz' ||
        (t.classList && (t.classList.contains('sku-price') || t.classList.contains('sku-alias')))) {
      if (endInputSnap()) renderAll();
    }
    if (t.id === 'dColor') {           // 自定义配色定稿（V3.5.0）
      if (ui.draft && ui.draft.spec && t.value) ui.draft.spec.color = t.value;
      endInputSnap();
      renderAll();
      return;
    }
    if (t.id === 'paceSel') { ui.pace = Number(t.value); renderTop(); }
    if (t.id === 'lineupSort') { lineupSort = e.target.value; renderAll(); }
    if (t.id === 'counterOn' && st) {
      st.rivalCounterplay = !!t.checked;
      save();
      renderAll();
      toast(t.checked ? '对手反制已开启：竞品会针对你出手' : '对手反制已关闭：竞品只按自己的节奏发新机');
      return;
    }
    if (t.classList && ui.draft && ui.draft.skus) {
      var i = Number(t.dataset.i);
      if (t.classList.contains('sku-ram') && ui.draft.skus[i]) {
        if (ui.draft.skus[i].ram !== t.value) { pushUndo(); ui.draft.skus[i].ram = t.value; updateDesignerNumbers(); }
      }
      if (t.classList.contains('sku-sto') && ui.draft.skus[i]) {
        if (ui.draft.skus[i].sto !== t.value) { pushUndo(); ui.draft.skus[i].sto = t.value; updateDesignerNumbers(); }
      }
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.id === 'chatInput') { sendChat(); }
    if (e.key === 'Escape') {                               // Esc 关闭弹窗（V3.10.0）；首页「关于」浮层同理（V3.10.4）
      var as = $('aboutScreen');
      if (as && !as.hidden) { closeHomeAbout(); return; }
      var mr = $('modalRoot');
      if (mr && mr.innerHTML) { closeModal(); return; }
    }
    if (e.key === ' ' && !/input|textarea|select/i.test(e.target.tagName) && !$('modalRoot').innerHTML && st && !st.pendingEvent) {
      e.preventDefault(); advance();
    }
  });

  /* ---------------- 开局 ---------------- */
  function capitalFor(originId, year) {
    var o = D.ORIGINS.filter(function (x) { return x.id === originId; })[0] || D.ORIGINS[1];
    var k = 1 + Math.max(0, year - 2010) * 0.55;
    return (o.capital * k) / 1e8;
  }

  function renderStart() {
    $('styleCards').innerHTML = D.STYLES.map(function (s) {
      return '<button class="card' + (ui.sel.style === s.id ? ' selected' : '') + '" data-style="' + s.id + '">' +
        '<div class="card-title"><span class="rdot" style="background:' + s.color + '"></span>' + esc(s.name) + '</div>' +
        '<div class="card-desc">' + esc(s.desc) + '</div></button>';
    }).join('');
    $('yearCards').innerHTML = [2010, 2013, 2016, 2019, 2022].map(function (y) {
      var tips = { 2010: '从功能机尾巴开始', 2013: '移动互联网爆发', 2016: '国产崛起', 2019: '多摄与快充', 2022: '5G 与高端化' };
      return '<button class="card' + (ui.sel.year === y ? ' selected' : '') + '" data-year="' + y + '">' +
        '<div class="card-title">' + y + ' 年</div>' +
        '<div class="card-desc">' + tips[y] + '</div></button>';
    }).join('');
    $('originCards').innerHTML = D.ORIGINS.map(function (o) {
      return '<button class="card' + (ui.sel.origin === o.id ? ' selected' : '') + '" data-origin="' + o.id + '">' +
        '<div class="card-title">' + esc(o.name) + ' · ' + (o.capital / 1e8).toFixed(1) + ' 亿</div>' +
        '<div class="card-desc">' + esc(o.desc) + '</div></button>';
    }).join('');
    $('diffCards').innerHTML = D.DIFFICULTIES.map(function (d) {
      return '<button class="card' + (ui.sel.diff === d.id ? ' selected' : '') + '" data-diff="' + d.id + '">' +
        '<div class="card-title">' + esc(d.name) + '</div>' +
        '<div class="card-desc">' + esc(d.desc) + '</div></button>';
    }).join('');

    // V3.17.12 进阶开局：时代剧本 / 挑战开局（默认关闭，关闭时清空选择）
    var advEl = $('inputAdvanced');
    var advOn = !!(advEl && advEl.checked);
    var advBox = $('advancedStart');
    if (advBox) advBox.hidden = !advOn;
    if (advOn) {
      var scCards = $('scenarioCards');
      if (scCards) {
        scCards.innerHTML = (D.SCENARIOS || []).map(function (s) {
          return '<button class="card' + (ui.sel.scenario === s.id ? ' selected' : '') + '" data-scenario="' + s.id + '">' +
            '<div class="card-title">' + esc(s.name) + '</div>' +
            '<div class="card-desc">' + s.year + ' 年起 · ' + esc(s.desc) + ' · 目标：' + esc(s.goal.desc) + '</div></button>';
        }).join('');
      }
      var chCards = $('challengeCards');
      if (chCards) {
        chCards.innerHTML = (D.CHALLENGES || []).map(function (c) {
          return '<button class="card' + (ui.sel.challenge === c.id ? ' selected' : '') + '" data-challenge="' + c.id + '">' +
            '<div class="card-title">' + esc(c.name) + '</div>' +
            '<div class="card-desc">' + esc(c.desc) + ' · 目标：' + esc(c.goal.desc) + '</div></button>';
        }).join('');
      }
    }

    document.querySelectorAll('[data-scenario]').forEach(function (el) {
      el.addEventListener('click', function () {
        var sid = el.dataset.scenario;
        if (ui.sel.scenario === sid) {
          ui.sel.scenario = null;
        } else {
          ui.sel.scenario = sid;
          var scDef = (D.SCENARIOS || []).filter(function (x) { return x.id === sid; })[0];
          if (scDef) {
            ui.sel.year = scDef.year;
            var capIn = $('inputCapital');
            if (capIn) capIn.value = capitalFor(ui.sel.origin, ui.sel.year).toFixed(1);
          }
        }
        renderStart();
      });
    });
    document.querySelectorAll('[data-challenge]').forEach(function (el) {
      el.addEventListener('click', function () {
        var cid = el.dataset.challenge;
        ui.sel.challenge = (ui.sel.challenge === cid) ? null : cid;
        renderStart();
      });
    });

    document.querySelectorAll('[data-style]').forEach(function (el) {
      el.addEventListener('click', function () { ui.sel.style = el.dataset.style; renderStart(); });
    });
    document.querySelectorAll('[data-year]').forEach(function (el) {
      el.addEventListener('click', function () {
        ui.sel.year = Number(el.dataset.year);
        // V3.17.12：手动选的年份与已选时代剧本不一致时，自动取消剧本选择，避免界面与实际开局年份打架
        if (ui.sel.scenario) {
          var scCur = (D.SCENARIOS || []).filter(function (x) { return x.id === ui.sel.scenario; })[0];
          if (scCur && scCur.year !== ui.sel.year) ui.sel.scenario = null;
        }
        $('inputCapital').value = capitalFor(ui.sel.origin, ui.sel.year).toFixed(1);
        renderStart();
      });
    });
    document.querySelectorAll('[data-origin]').forEach(function (el) {
      el.addEventListener('click', function () {
        ui.sel.origin = el.dataset.origin;
        $('inputCapital').value = capitalFor(ui.sel.origin, ui.sel.year).toFixed(1);
        renderStart();
      });
    });
    document.querySelectorAll('[data-diff]').forEach(function (el) {
      el.addEventListener('click', function () { ui.sel.diff = el.dataset.diff; renderStart(); });
    });
    var bs = $('btnStart');
    if (bs) bs.textContent = '开始 ' + ui.sel.year + ' 年';

    var tc = $('traitCards');
    if (tc) {
      tc.innerHTML = D.TRAITS.map(function (t) {
        return '<button class="card' + (ui.sel.trait === t.id ? ' selected' : '') + '" data-trait="' + t.id + '">' +
          '<div class="card-title">' + esc(t.name) + '</div>' +
          '<div class="card-desc">' + esc(t.desc) + '</div></button>';
      }).join('');
      tc.querySelectorAll('[data-trait]').forEach(function (el) {
        el.addEventListener('click', function () { ui.sel.trait = el.dataset.trait; renderStart(); });
      });
    }

    // 品牌主色（开局机身默认色）：7 → 11 色，默认色仍是原版蓝 #4aa3ff 并排在第一位
    var COLORS = ['#4aa3ff', '#5fd39a', '#ff8f5c', '#c58cff', '#ff5d7a', '#e8c15a', '#8b95a5', '#6fd6e0', '#b0e07a', '#9a8cff', '#ffb38a'];
    var cc = $('colorCards');
    if (cc) {
      cc.innerHTML = COLORS.map(function (c) {
        return '<div class="swatch' + (ui.sel.color === c ? ' on' : '') + '" style="background:' + c + '" data-color="' + c + '"></div>';
      }).join('');
      cc.querySelectorAll('[data-color]').forEach(function (el) {
        el.addEventListener('click', function () { ui.sel.color = el.dataset.color; renderStart(); });
      });
    }
  }

  // 首页开关联动（V3.9.0）：关「竞品 AI 策略」→ 自动关闭并禁用「对手反制」，再开则恢复原选择
  (function () {
    var ai = $('inputAI'), ct = $('inputCounter');
    if (!ai || !ct || ai._linked) return;
    ai._linked = true;
    function sync() {
      if (ai.checked) { ct.disabled = false; ct.checked = ct._prev !== false; }
      else { ct._prev = ct.checked; ct.checked = false; ct.disabled = true; }
    }
    ai.addEventListener('change', sync);
    sync();
  })();

  // V3.17.12：进阶开局开关；关闭时清空剧本/挑战选择并收起二级菜单
  (function () {
    var adv = $('inputAdvanced');
    if (!adv || adv._linked) return;
    adv._linked = true;
    adv.addEventListener('change', function () {
      if (!adv.checked) {
        ui.sel.scenario = null;
        ui.sel.challenge = null;
      }
      renderStart();
    });
  })();

  // 拓展：自定义沙盒参数开关
  (function () {
    var sb = $('inputSandbox'), panel = $('sandboxPanel');
    if (!sb || sb._linked) return;
    sb._linked = true;
    sb.addEventListener('change', function () { if (panel) panel.hidden = !sb.checked; });
  })();

  function beginNewGame() {
    var name = ($('inputBrand').value || '').trim() || '知未';
    var cap = Number($('inputCapital').value) * 1e8;
    if (!isFinite(cap) || cap < 2e7) cap = 8e7;
    var advOn = $('inputAdvanced') && $('inputAdvanced').checked;
    var scenario = (advOn && ui.sel.scenario) ? ui.sel.scenario : null;
    var challenge = (advOn && ui.sel.challenge) ? ui.sel.challenge : null;
    var legacy = legacyLoad();
    var newGameOpts = {
      brandName: name, difficulty: ui.sel.diff, origin: ui.sel.origin,
      style: ui.sel.style, startYear: ui.sel.year, startCapital: cap,
      scenario: scenario, challenge: challenge,
      aiRivals: $('inputAI') ? $('inputAI').checked : true,
      rivalCounterplay: $('inputCounter') ? $('inputCounter').checked : true
    };
    // V3.27.16 名人堂传承：仅在新内核支持 applyLegacy 时带入
    if (legacy && simHas('applyLegacy')) newGameOpts.legacy = legacy;
    var sbOn = $('inputSandbox') && $('inputSandbox').checked;
    if (sbOn) {
      newGameOpts.sandbox = {
        on: true,
        rivalAggr: $('sbRival') ? $('sbRival').value : 'std',
        eventMode: $('sbEvent') ? $('sbEvent').value : 'std',
        shockMode: $('sbShock') ? $('sbShock').value : 'std',
        demandMode: $('sbDemand') ? $('sbDemand').value : 'normal',
        rdSpeed: $('sbRd') ? Number($('sbRd').value) : 1,
        growth: $('sbGrowth') ? Number($('sbGrowth').value) : 1
      };
    }
    st = S.newGame(newGameOpts);
    st.color = ui.sel.color || '#4aa3ff';
    st.slogan = ($('inputSlogan') && $('inputSlogan').value.trim()) || '';
    st.trait = ui.sel.trait || 'none';
    save();
    $('startScreen').hidden = true;
    $('app').hidden = false;
    ui.view = 'dash';
    renderAll();
    startDraft();
    if (legacy && simHas('applyLegacy')) {
      legacyClear();
      var applied = st.legacy && st.legacy.applied;
      if (applied && applied.length) toast('传承已生效：' + applied.join('；'));
    }
  }

  /* ---------------- 演示模式 ---------------- */
  function demo() {
    var qs = location.search || '';
    if (qs.indexOf('demo') < 0) return false;
    var vm = qs.match(/view=([a-z]+)/);
    var view = vm ? vm[1] : 'dash';
    st = S.newGame({ brandName: '曜石', difficulty: 'easy', origin: 'small', seed: 20240711 });
    var plans = [
      { day: 0, tier: 0.82, price: 1599, name: '曜石 一号' },
      { day: 210, tier: 0.86, price: 1999, name: '曜石 二号' }
    ];
    plans.forEach(function (p) {
      var guard = 0;
      while (st.day < p.day && guard++ < 400) {
        S.advance(st, 1);
        if (st.pendingEvent) S.resolveEvent(st, 0);
      }
      S.launch(st, { spec: S.autoSpec(st.year, p.tier), price: p.price, name: p.name, buzz: 0.62, multi: true });
    });
    for (var i = 0; i < 300; i++) {
      S.advance(st, 1);
      if (st.pendingEvent) S.resolveEvent(st, 0);
    }
    st.brand = Math.max(st.brand, 34);
    st.marketing.daily = 4.5e5;
    st.capacity = 9000;
    if (S.canCreateSubBrand(st, 'value').ok) {
      var sb = S.createSubBrand(st, 'value', '知未青春');
      if (sb.ok) {
        S.launch(st, { spec: S.autoSpec(st.year, 0.45), price: 899, name: '青春版 S1', buzz: 0.35, brandId: sb.sub.id });
      }
    }
    for (var k = 0; k < 40; k++) {
      S.advance(st, 1);
      if (st.pendingEvent) S.resolveEvent(st, 0);
    }
    ui.view = view;
    $('startScreen').hidden = true;
    $('app').hidden = false;
    renderAll();
    return true;
  }

  function normalizeSave() {
    if (!st.style) st.style = D.STYLES[0];
    if (!st.subBrands) st.subBrands = [];
    if (!st.flags) st.flags = {};
    if (st.shock === undefined) st.shock = null;
    if (st.finished === undefined) st.finished = false;
    if (st.mktEffect === undefined) st.mktEffect = 0;
    if (!st.customParts) st.customParts = { screen: [], camera: [], battery: [], soc: [], ram: [], sto: [], feature: [] };
    ['screen', 'camera', 'battery', 'soc', 'ram', 'sto', 'feature'].forEach(function (k) {
      if (!st.customParts[k]) st.customParts[k] = [];
    });
    if (!st.rd) st.rd = [];
    if (!st.aiRemind) st.aiRemind = {};
    if (!st.aiNotices) st.aiNotices = [];
    if (st.debt === undefined) st.debt = 0;
    if (!st.debtRate) st.debtRate = 0.11;
    if (st.startCapital === undefined) st.startCapital = st.cash;
    // V3.11.7 玩法配置（旧存档补默认值）
    if (st.autoCapacity === undefined) st.autoCapacity = true;
    if (!st.demandMode) st.demandMode = 'normal';
    if (!st.rivalNews) st.rivalNews = 'std';
    if (!st.rivalNewsLog) st.rivalNewsLog = [];
    if (st.capShort === undefined) st.capShort = 0;
    // 本轮新增：对手动作应对卡 / 经营月报 / 曲线打点 / 新增玩法配置（旧存档补默认）
    if (!st.rivalActions) st.rivalActions = [];
    if (!st.rivalAggr) st.rivalAggr = 'std';
    if (!st.eventMode) st.eventMode = 'std';
    if (!st.shockMode) st.shockMode = 'std';
    if (!st.marks) st.marks = [];
    if (!st.monthReports) st.monthReports = [];
    if (st.monthAcc) {
      if (st.monthAcc.profit === undefined) st.monthAcc.profit = 0;
      if (st.monthAcc.lost === undefined) st.monthAcc.lost = 0;
      if (st.monthAcc.capShortDays === undefined) st.monthAcc.capShortDays = 0;
      if (st.monthAcc.stockoutDays === undefined) st.monthAcc.stockoutDays = 0;
    }
    /* V3.17.12：IPO / 生态 / 技术树 / 自动应对 / 开场模式 / 子品牌独立化旧存档兼容 */
    if (st.ipo === undefined) st.ipo = null;
    if (!st.eco) {
      st.eco = {
        devices: Math.round(((st.stats && st.stats.units) || 0) * 0.35),
        level: 0, dayRevenue: 0, monthRevenue: 0, totalRevenue: 0
      };
    } else {
      if (st.eco.devices === undefined) st.eco.devices = 0;
      if (st.eco.level === undefined) st.eco.level = 0;
      if (st.eco.dayRevenue === undefined) st.eco.dayRevenue = 0;
      if (st.eco.monthRevenue === undefined) st.eco.monthRevenue = 0;
      if (st.eco.totalRevenue === undefined) st.eco.totalRevenue = 0;
    }
    if (!st.tech) {
      var tp0 = 0;
      Object.keys(st.customParts || {}).forEach(function (k) {
        (st.customParts[k] || []).forEach(function (p) { if (p.breakthrough) tp0++; });
      });
      tp0 *= 4;
      st.tech = { pts: tp0, total: tp0, unlocked: [] };
    } else {
      if (!st.tech.unlocked) st.tech.unlocked = [];
      if (st.tech.pts === undefined) st.tech.pts = 0;
      if (st.tech.total === undefined) st.tech.total = st.tech.pts;
    }
    if (st.autoRival === undefined) st.autoRival = false;
    if (st.scenarioId === undefined) st.scenarioId = null;
    if (st.challengeId === undefined) st.challengeId = null;
    if (st.scenario === undefined) st.scenario = null;
    if (st.challenge === undefined) st.challenge = null;
    if (st.growthMult === undefined) st.growthMult = 1;
    if (st.rdCostMult === undefined) st.rdCostMult = 1;
    if (st.successAdd === undefined) st.successAdd = 0;
    (st.subBrands || []).forEach(function (sb) {
      if (sb.indep === undefined) sb.indep = 0;
      if (sb.spunOff === undefined) sb.spunOff = false;
      if (sb.revCum === undefined) sb.revCum = 0;
      if (sb.unitsCum === undefined) sb.unitsCum = 0;
    });
    if (st.stats) {
      if (st.stats.services === undefined) st.stats.services = 0;
      if (st.stats.ipoRaise === undefined) st.stats.ipoRaise = 0;
      if (st.stats.spinCash === undefined) st.stats.spinCash = 0;
    }
    if (st.monthAcc && st.monthAcc.services === undefined) st.monthAcc.services = 0;

    /* V3.27.16：财务/供应链/社区/团队/系列/以旧换新/友商/促销/名人堂旧存档兼容 */
    if (st.hallSaved === undefined) st.hallSaved = false;
    if (!st.supply) st.supply = { stock: {}, stockCost: {}, contracts: {}, dual: {}, saving: 0, lastCycleDay: 0 };
    if (!st.fin) st.fin = { quarters: [], acc: { revenue: 0, phoneRev: 0, accRev: 0, svcRev: 0, bom: 0, marketing: 0, opex: 0, salary: 0, extra: 0, interest: 0, rd: 0, capex: 0, prodCost: 0, invBuy: 0, debtBorrow: 0, debtRepay: 0, equityIn: 0, invEnd: 0, fixedEnd: 0 }, lastQuarterDay: 0 };
    if (!st.fin.acc) {
      st.fin.acc = { revenue: 0, phoneRev: 0, accRev: 0, svcRev: 0, bom: 0, marketing: 0, opex: 0, salary: 0, extra: 0, interest: 0, rd: 0, capex: 0, prodCost: 0, invBuy: 0, debtBorrow: 0, debtRepay: 0, equityIn: 0, invEnd: 0, fixedEnd: 0 };
    }
    if (!st.community) st.community = { level: 0, members: 0, loyalty: 0, betaUsers: 0, vote: null, voteCooldownDay: -9999, fansDayDay: -9999, sentiment: null };
    if (!st.team) st.team = { eng: 3, design: 2, supply: 1, skill: { eng: 1, design: 1, supply: 1 }, stars: [], retainUntil: 0, lastPoachDay: -9999 };
    if (!st.tradein) st.tradein = { on: false, totalUnits: 0, recycled: 0 };
    // 系列数据由 S.seriesEnsure 幂等初始化（主品牌为扁平数组、子品牌挂在 sb.series），这里不预设结构
    if (!Array.isArray(st.promoCalendar)) st.promoCalendar = [];
    if (!Array.isArray(st.promoEvents)) st.promoEvents = [];
    if (!st.rivalSandbox) st.rivalSandbox = { lastAcquireDay: -9999 };
    (st.products || []).forEach(function (p) {
      if (p.osYears === undefined) p.osYears = 0;
      if (p.osUntilDay === undefined) p.osUntilDay = 0;
      if (p.osExpired === undefined) p.osExpired = false;
      if (p.seriesId === undefined) p.seriesId = null;
    });
    if (st.stats) {
      ['supplySaving', 'osMaint', 'osExpired', 'tradeinSubsidy', 'tradeinUnits',
       'writeDown', 'promoSpend', 'promoCost', 'acquired', 'rivalsDead', 'poached',
       'financeInterest', 'financeRd', 'financeCapex'].forEach(function (k) {
        if (st.stats[k] === undefined) st.stats[k] = 0;
      });
    }
    // 各业务系统 ensure：新内核提供时补齐周期/事件/派生字段；旧内核缺接口时静默跳过
    ['supplyEnsure', 'finEnsure', 'communityEnsure', 'teamEnsure', 'tradeinEnsure',
     'seriesEnsure', 'promoEnsure', 'rivalsEnsure', 'expandEnsure'].forEach(function (fn) {
      if (typeof S[fn] === 'function') {
        try { S[fn](st); } catch (e) {}
      }
    });
  }

  /* ---------------- 挑战码开局 ---------------- */
  function startFromParams() {
    var p = new URLSearchParams(location.search);
    var seed = p.get('seed');
    if (!seed) return false;
    st = S.newGame({
      brandName: p.get('brand') || '知未',
      difficulty: p.get('diff') || 'normal',
      origin: p.get('origin') || 'small',
      style: p.get('style') || 'geek',
      seed: Number(seed) >>> 0
    });
    var cap = Number(p.get('capital'));
    if (isFinite(cap) && cap >= 0.2) {
      st.cash = cap * 1e8;
      st.startCapital = st.cash;
      st.stats.peakCash = st.cash;
    }
    normalizeSave();
    save();
    $('startScreen').hidden = true;
    $('app').hidden = false;
    ui.view = 'dash';
    renderAll();
    startDraft();
    return true;
  }

  /* ---------------- 拓展版块（运营商 / 门店 / 自研SoC / 联名 / 控价 / 翻新 / 股东回报 / 大事记 / 沙盒） ---------------- */
  function viewExpand() {
    ensureSys('expandEnsure');
    if (!st.expand) { ensureSys('expandEnsure'); }
    if (!st.expand) st.expand = { carrier: { contract: null, done: 0, breach: 0 }, stores: { flagship: 0, standard: 0, town: 0 }, soc: { status: 'idle', gen: 0 }, cobrand: { camera: null, audio: null }, priceCtrl: 'balanced', refurb: { on: false, level: 1, totalUnits: 0, totalProfit: 0 }, sh: { guidance: 'steady', lastQuarter: null, dividends: 0, buybacks: 0, evals: [] }, timeline: [] };
    var cfg = D.EXPAND || {};
    var ex = st.expand;
    var prods = (st.products || []).filter(function (p) { return p && p.price > 0 && !p.dead && p.status !== 'dead'; });
    var prodOpts = prods.map(function (p) {
      return '<option value="' + esc(p.id) + '">' + esc(p.name) + '（¥' + comma(Math.round(p.price)) + '）</option>';
    }).join('');

    /* 1. 运营商合约机与集采 */
    var carrierBody = '';
    var ct = ex.carrier && ex.carrier.contract;
    if (ct) {
      carrierBody = '<div class="stat-list" style="margin:8px 0">' +
        statLine('进行中合约', ct.planName + ' · ' + ct.pname) +
        statLine('合约价 / 原价折扣', '¥' + comma(Math.round(ct.price)) + '（' + (ct.discount * 10).toFixed(1) + ' 折）') +
        statLine('剩余待交付', comma(Math.ceil(ct.remain)) + ' / ' + comma(ct.units) + ' 台') +
        statLine('剩余天数', Math.max(0, ct.daysLeft) + ' 天（每日配额约 ' + comma(Math.ceil(ct.remain / Math.max(1, ct.daysLeft))) + ' 台）') +
        '</div>' +
        '<div class="hint">每日从该机型库存按配额交付；欠交超过 10% 按合约价 ' + Math.round(((cfg.CARRIER && cfg.CARRIER.breachMult) || 0.35) * 100) + '% 计违约金并扣品牌，务必留足库存与产能。</div>';
    } else {
      var planHtml = (cfg.CARRIER && cfg.CARRIER.plans || []).map(function (pl) {
        var locked = st.year < (pl.reqYear || 2010) || (st.brand || 0) < pl.reqBrand || !prods.length;
        var req = [];
        if (pl.reqYear) req.push(pl.reqYear + ' 年起');
        req.push('品牌 ≥ ' + pl.reqBrand);
        return '<div class="panel" style="margin-top:8px">' +
          '<div class="panel-title"><span class="t">' + esc(pl.name) + '</span><span class="tag">' + (pl.discount * 10).toFixed(1) + ' 折 · ' + comma(pl.units) + ' 台 / ' + pl.days + ' 天</span></div>' +
          '<div class="hint">' + esc(pl.desc || '') + '（要求：' + esc(req.join('，')) + '）</div>' +
          '<div class="sub-actions"><button type="button" class="btn small' + (locked ? '' : ' primary') + '" data-action="xp-carrier" data-id="' + esc(pl.id) + '"' + (locked ? ' disabled' : '') + '>签署合约</button></div></div>';
      }).join('');
      carrierBody = '<div class="hint">承接运营商包销合约：以折扣价换取确定出货量，每日按配额交付，可直接消化库存。</div>' +
        (prods.length
          ? '<div class="row" style="gap:8px;margin-top:8px"><span class="hint">定制机型</span><select id="xpCarrierProd">' + prodOpts + '</select></div>'
          : '<div class="hint" style="margin-top:8px">暂无可承接的已发布机型，请先发布一款手机。</div>') +
        planHtml;
    }
    var carrierPanel = '<div class="panel" id="xpCarrier"><div class="panel-title"><span class="t">运营商合约机与集采</span><span class="hint">累计交付 ' + comma(ex.carrier.done || 0) + ' 台 · 累计违约金 ' + m(ex.carrier.breach || 0) + '</span></div>' + carrierBody + '</div>';

    /* 2. 门店与售后网络 */
    var storeRows = (cfg.STORES && cfg.STORES.tiers || []).map(function (t) {
      var n = Number(ex.stores[t.id]) || 0;
      var canOpen = n < t.cap && (st.cash || 0) >= t.cost;
      return '<div style="padding:8px 0;border-bottom:1px solid var(--line)">' +
        '<div class="row" style="justify-content:space-between"><b>' + esc(t.name) + '</b><span class="tag' + (n > 0 ? ' good' : '') + '">' + n + ' / ' + t.cap + ' 家</span></div>' +
        '<div class="hint">开店 ' + m(t.cost) + ' · 日租 ' + m(t.rentDaily) + ' · 全系需求 +' + (t.demandPct * 100).toFixed(2) + '%/店 · 品牌 +' + t.brandDaily + '/天</div>' +
        '<div class="sub-actions">' +
          '<button type="button" class="btn small' + (canOpen ? ' primary' : '') + '" data-action="xp-store-open" data-id="' + esc(t.id) + '"' + (canOpen ? '' : ' disabled') + '>开设 1 家</button>' +
          '<button type="button" class="btn small" data-action="xp-store-close" data-id="' + esc(t.id) + '"' + (n > 0 ? '' : ' disabled') + '>关闭 1 家</button>' +
        '</div></div>';
    }).join('');
    var totalStores = 0;
    (cfg.STORES && cfg.STORES.tiers || []).forEach(function (t) { totalStores += Number(ex.stores[t.id]) || 0; });
    var storePanel = '<div class="panel" id="xpStores"><div class="panel-title"><span class="t">门店与售后网络</span><span class="hint">目前 ' + totalStores + ' 家门店 · 全系需求上限 +' + Math.round(((cfg.STORES && cfg.STORES.demandCap) || 0.28) * 100) + '%</span></div>' + storeRows + '</div>';

    /* 3. 自研 SoC 流片 */
    var socCfg = cfg.SOC || {};
    var soc = ex.soc;
    var socCost = S.expandSocCost ? S.expandSocCost(st) : (socCfg.cost || 1.5e8);
    var socStatus = soc.status === 'running'
      ? '<span class="tag warn">流片中 · 剩余 ' + Math.max(0, soc.doneDay - st.day) + ' 天</span>'
      : soc.status === 'done'
        ? '<span class="tag good">已量产 ' + soc.gen + ' 代</span>'
        : '<span class="tag">待投片</span>';
    var socCan = soc.status !== 'running' && st.year >= (socCfg.minYear || 2014) && soc.gen < (socCfg.maxGen || 3) && st.day >= (soc.nextDay || 0);
    var socHint = '';
    if (st.year < (socCfg.minYear || 2014)) socHint = '到 ' + (socCfg.minYear || 2014) + ' 年才开放自研 SoC 投片。';
    else if (soc.status === 'running') socHint = '流片验证通常需要 ' + (socCfg.days || 150) + ' 天，成功后所有新机性能 +' + Math.round((socCfg.perfGain || 0.10) * 100) + '%、BOM -' + Math.round((socCfg.bomCut || 0.05) * 100) + '%。';
    else if (soc.gen >= (socCfg.maxGen || 3)) socHint = '自研 SoC 已迭代到最高代数。';
    else if (st.day < (soc.nextDay || 0)) socHint = '上次流片失败，冷却中，还需 ' + (soc.nextDay - st.day) + ' 天可重新投片。';
    else if ((st.cash || 0) < socCost) socHint = '现金不足，投片需要 ' + m(socCost) + '。';
    else socHint = '投片费用 ' + m(socCost) + '，' + (socCfg.days || 150) + ' 天后验证；良率约 ' + Math.round(((socCfg.yieldBase || 0.72) + Math.min(0.15, (st.brand || 0) / 250)) * 100) + '%，失败可等 ' + (socCfg.failPenaltyDays || 45) + ' 天后重试。';
    var socPanel = '<div class="panel" id="xpSoc"><div class="panel-title"><span class="t">自研 SoC 流片</span>' + socStatus + '</div>' +
      '<div class="hint">' + esc(socHint) + '</div>' +
      (soc.gen > 0 ? '<div class="hint" style="margin-top:6px">当前累计加成：后续新机性能 +' + Math.round((socCfg.perfGain || 0.10) * 100 * soc.gen) + '%，BOM -' + ((1 - Math.pow(1 - (socCfg.bomCut || 0.05), soc.gen)) * 100).toFixed(1) + '%。</div>' : '') +
      '<div class="sub-actions"><button type="button" class="btn small' + (socCan ? ' primary' : '') + '" data-action="xp-soc-start"' + (socCan ? '' : ' disabled') + '>投片第 ' + (soc.gen + 1) + ' 代（' + m(socCost) + '）</button></div></div>';

    /* 4. 影像或音频联名 */
    var cbRows = (cfg.COBRAND && cfg.COBRAND.items || []).map(function (it) {
      var until = ex.cobrand[it.id];
      var active = until && st.day < until;
      var can = !active && (st.cash || 0) >= it.cost;
      return '<div style="padding:8px 0;border-bottom:1px solid var(--line)">' +
        '<div class="row" style="justify-content:space-between"><b>' + esc(it.name) + '</b>' + (active ? '<span class="tag good">生效中 · 剩余 ' + (until - st.day) + ' 天</span>' : '<span class="tag">未签约</span>') + '</div>' +
        '<div class="hint">签约 ' + m(it.cost) + ' / ' + it.days + ' 天：影像 +' + Math.round((it.camBoost || 0) * 100) + '%、设计 +' + (it.designAdd || 0) + '、全系需求 +' + ((it.demandPct || 0) * 100).toFixed(1) + '%、品牌 +' + it.brandDaily + '/天</div>' +
        '<div class="sub-actions"><button type="button" class="btn small' + (can ? ' primary' : '') + '" data-action="xp-cobrand" data-id="' + esc(it.id) + '"' + (can ? '' : ' disabled') + '>' + (active ? '合约期内' : '签约（' + m(it.cost) + '）') + '</button></div></div>';
    }).join('');
    var cobrandPanel = '<div class="panel" id="xpCobrand"><div class="panel-title"><span class="t">影像与音频联名</span><span class="hint">限时提升机型影像、设计与品牌热度</span></div>' + cbRows + '</div>';

    /* 5. 渠道控价 */
    var pcModes = (cfg.PRICE_CTRL && cfg.PRICE_CTRL.modes || []).map(function (mdef) {
      var on = ex.priceCtrl === mdef.id;
      return '<button type="button" class="btn small' + (on ? ' primary' : '') + '" data-action="xp-pricectrl" data-id="' + esc(mdef.id) + '">' + esc(mdef.name) + '</button>';
    }).join('');
    var pcDesc = ((cfg.PRICE_CTRL && cfg.PRICE_CTRL.modes || []).filter(function (x) { return x.id === ex.priceCtrl; })[0] || {}).desc || '';
    var pricePanel = '<div class="panel" id="xpPrice"><div class="panel-title"><span class="t">渠道控价与治理窜货</span><span class="hint">当前：' + esc(pcDesc) + '</span></div>' +
      '<div class="sub-actions">' + pcModes + '</div></div>';

    /* 6. 二手回收翻新与拆件 */
    var rf = ex.refurb;
    var rfCfg = cfg.REFURB || {};
    var rfRate = (rfCfg.rates && rfCfg.rates[rf.level || 1]) || 0.35;
    var upCost = rfCfg.upCosts && rfCfg.upCosts[rf.level];
    var rfUpCan = (rf.level || 1) < (rfCfg.maxLevel || 3) && (st.cash || 0) >= (upCost || 0);
    var refurbPanel = '<div class="panel" id="xpRefurb"><div class="panel-title"><span class="t">二手回收翻新与拆件</span>' +
      '<span class="tag' + (rf.on ? ' good' : '') + '">' + (rf.on ? '运行中 · Lv.' + rf.level : '未开启') + '</span></div>' +
      '<div class="stat-list" style="margin:8px 0">' +
        statLine('回收加工比例', (rfRate * 100).toFixed(0) + '%（来自以旧换新日回收量）') +
        statLine('累计翻新拆件', comma(rf.totalUnits || 0) + ' 台') +
        statLine('累计加工利润', m(rf.totalProfit || 0)) +
      '</div>' +
      '<div class="sub-actions">' +
        '<button type="button" class="btn small' + (rf.on ? '' : ' primary') + '" data-action="xp-refurb-toggle" data-id="' + (rf.on ? 'off' : 'on') + '">' + (rf.on ? '暂停翻新业务' : '开启翻新业务') + '</button>' +
        (rf.level < (rfCfg.maxLevel || 3)
          ? '<button type="button" class="btn small' + (rfUpCan ? ' primary' : '') + '" data-action="xp-refurb-up"' + (rfUpCan ? '' : ' disabled') + '>升级产线 Lv.' + (rf.level + 1) + '（' + m(upCost || 0) + '）</button>'
          : '<span class="tag good">产线已满级</span>') +
      '</div>' +
      '<div class="hint" style="margin-top:6px">开启后从每日以旧换新回收的旧机中取一部分翻新拆件出售，回收越多收益越高；会轻微分流新机需求。</div></div>';

    /* 7. 上市后股东回报与业绩指引 */
    var shPanel = '';
    if (!st.ipo) {
      shPanel = '<div class="panel" id="xpShareholder"><div class="panel-title"><span class="t">上市后股东回报与业绩指引</span><span class="tag">未上市</span></div>' +
        '<div class="hint">完成 IPO 上市后开放：季度业绩指引、现金分红与股份回购。</div></div>';
    } else {
      var shCfg = cfg.SHAREHOLDER || {};
      var gBtns = (shCfg.guidances || []).map(function (g) {
        var on = ex.sh.guidance === g.id;
        return '<button type="button" class="btn small' + (on ? ' primary' : '') + '" data-action="xp-sh-guidance" data-id="' + esc(g.id) + '">' + esc(g.name) + '</button>';
      }).join('');
      var gDesc = ((shCfg.guidances || []).filter(function (g) { return g.id === ex.sh.guidance; })[0] || {}).desc || '';
      var evalHtml = (ex.sh.evals || []).slice(0, 4).map(function (ev) {
        return '<div class="row" style="justify-content:space-between"><span class="hint">' + esc(ev.date) + '</span><span class="tag ' + (ev.beat ? 'good' : 'bad') + '">环比 ' + (ev.g >= 0 ? '+' : '') + (ev.g * 100).toFixed(1) + '% · ' + (ev.beat ? '达标' : '未达标') + '</span></div>';
      }).join('');
      shPanel = '<div class="panel" id="xpShareholder"><div class="panel-title"><span class="t">上市后股东回报与业绩指引</span><span class="hint">累计分红 ' + m(ex.sh.dividends || 0) + ' · 累计回购 ' + m(ex.sh.buybacks || 0) + '</span></div>' +
        '<div class="hint">每季度末按最近 90 天营收环比与指引目标对照：达标股价 +5%、情绪回升；未达标 -6%。当前指引：' + esc(gDesc) + '</div>' +
        '<div class="sub-actions">' + gBtns + '</div>' +
        '<div class="sub-actions">' +
          '<button type="button" class="btn small primary" data-action="xp-sh-dividend">现金分红（最多 ' + m(Math.min((st.cash || 0) * (shCfg.dividendCashPct || 0.10), (st.ipo.marketCap || 0) * (shCfg.dividendCapPct || 0.02))) + '）</button>' +
          '<button type="button" class="btn small primary" data-action="xp-sh-buyback">股份回购（最多 ' + m(Math.min((st.cash || 0) * (shCfg.buybackCashPct || 0.08), shCfg.buybackMax || 5e8)) + '）</button>' +
        '</div>' +
        (evalHtml ? '<div class="stat-list" style="margin-top:8px">' + evalHtml + '</div>' : '') +
      '</div>';
    }

    /* 8. 大事记与战报 */
    var tlRows = (ex.timeline || []).slice(-12).reverse().map(function (ev) {
      return '<div class="row" style="justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--line)">' +
        '<span class="hint">' + esc(ev.date || '') + '</span>' +
        '<span class="tag ' + (ev.k === 'good' ? 'good' : ev.k === 'bad' ? 'bad' : '') + '">' + esc(ev.text) + '</span></div>';
    }).join('') || '<div class="hint">暂无大事记，使用拓展系统后会自动记录关键节点。</div>';
    var timelinePanel = '<div class="panel" id="xpTimeline"><div class="panel-title"><span class="t">大事记与战报长图</span>' +
      '<span class="hint">已记录 ' + ((ex.timeline || []).length) + ' 条</span></div>' +
      '<div style="margin-top:6px">' + tlRows + '</div>' +
      '<div class="sub-actions">' +
        '<button type="button" class="btn small primary" data-action="xp-report">查看经营战报</button>' +
        '<button type="button" class="btn small" data-action="xp-report-export">导出战报长图</button>' +
      '</div></div>';

    /* 9. 沙盒状态 */
    var sandboxPanel = '<div class="panel" id="xpSandbox"><div class="panel-title"><span class="t">自定义沙盒参数</span>' +
      (st.sandboxCustom ? '<span class="tag warn">本局为沙盒局</span>' : '<span class="tag">标准局</span>') + '</div>' +
      (st.sandboxCustom
        ? '<div class="hint">本局开局启用了自定义参数：对手 ' + esc(st.rivalAggr || 'std') + ' / 事件 ' + esc(st.eventMode || 'std') + ' / 波动 ' + esc(st.shockMode || 'std') + ' / 需求 ' + esc(st.demandMode || 'normal') + ' / 研发×' + esc(st.sandboxCfg ? st.sandboxCfg.rdSpeed : 1) + ' / 成长×' + esc(st.sandboxCfg ? st.sandboxCfg.growth : 1) + '。成绩不进入标准名人堂。</div>'
        : '<div class="hint">在开局首页「自定义沙盒参数」开启后，可调整对手强度、事件频率、市场波动、需求波动、研发速度与成长倍率；沙盒局带标记且不进入标准名人堂。</div>') +
      '</div>';

    var kpis = '<div class="kpis">' +
      kpiHtml('集采累计交付', comma(ex.carrier.done || 0) + ' 台', '违约金 ' + m(ex.carrier.breach || 0)) +
      kpiHtml('门店总数', totalStores + ' 家', '需求与品牌双加成') +
      kpiHtml('自研 SoC', (ex.soc.gen || 0) + ' 代', ex.soc.status === 'running' ? '流片中' : ex.soc.status === 'done' ? '量产中' : '待投片') +
      kpiHtml('翻新累计利润', m(rf.totalProfit || 0), rf.on ? '运行中 Lv.' + rf.level : '未开启') +
      kpiHtml('拓展累计净利', m((st.stats && st.stats.expandProfit) || 0), '运营商 / 翻新等') +
      '</div>';

    return '<div class="grid" style="gap:14px">' + kpis +
      '<div class="sup-grid" style="grid-template-columns:repeat(auto-fit,minmax(340px,1fr))">' +
      carrierPanel + storePanel + socPanel + cobrandPanel + pricePanel + refurbPanel + shPanel + timelinePanel + sandboxPanel +
      '</div>' +
      '<div class="panel"><div class="hint">拓展系统与既有经营共用同一套每日结算：营收、租金、违约金与翻新利润都进入财务中心利润表（拓展收入计入手机营收，拓展成本计入其他支出）。</div></div></div>';
  }

  function xpAction(a, el) {
    if (!st) return;
    var id = el.dataset.id;
    var r = null;
    if (a === 'xp-carrier') {
      if (el.disabled) return;
      var sel = $('xpCarrierProd');
      r = S.expandCarrierSign(st, id, sel ? sel.value : '');
    } else if (a === 'xp-store-open') {
      r = S.expandStoreChange(st, id, 1);
    } else if (a === 'xp-store-close') {
      r = S.expandStoreChange(st, id, -1);
    } else if (a === 'xp-soc-start') {
      if (el.disabled) return;
      r = S.expandSocStart(st);
    } else if (a === 'xp-cobrand') {
      if (el.disabled) return;
      r = S.expandCobrandSign(st, id);
    } else if (a === 'xp-pricectrl') {
      r = S.expandSetPriceCtrl(st, id);
    } else if (a === 'xp-refurb-toggle') {
      r = S.expandRefurbToggle(st, id === 'on');
    } else if (a === 'xp-refurb-up') {
      if (el.disabled) return;
      r = S.expandRefurbUp(st);
    } else if (a === 'xp-sh-guidance') {
      r = S.expandSetGuidance(st, id);
    } else if (a === 'xp-sh-dividend') {
      r = S.expandDividend(st);
    } else if (a === 'xp-sh-buyback') {
      r = S.expandBuyback(st);
    } else if (a === 'xp-report') {
      var rd = S.expandReportData(st);
      var tl = (rd.timeline || []).map(function (ev) {
        return '<div class="row" style="justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--line)"><span class="hint">' + esc(ev.date) + '</span><span>' + esc(ev.text) + '</span></div>';
      }).join('') || '<div class="hint">暂无大事记</div>';
      openModal(
        '<div class="panel-title"><span class="t">经营战报 · ' + esc(rd.brandName) + '</span><span class="tag">' + esc(rd.grade) + ' 级 · ' + esc(rd.date) + '</span></div>' +
        '<div class="stat-list" style="margin:10px 0">' +
          statLine('综合评级', rd.grade + '（' + rd.total + ' 分）' + (rd.custom ? ' · 沙盒局' : '')) +
          statLine('品牌值', String(rd.brand)) +
          statLine('现金', m(rd.cash)) +
          statLine('累计销量', comma(rd.units) + ' 台') +
          statLine('累计营收', m(rd.revenue)) +
          statLine('累计净利', m(rd.profit)) +
          statLine('发布机型', rd.launched + ' 款') +
          statLine('拓展净利', m(rd.expandProfit)) +
        '</div>' +
        '<div class="panel-title" style="margin-top:10px"><span class="t">大事记</span></div>' + tl +
        '<div class="sub-actions"><button type="button" class="btn small primary" data-action="xp-report-export">导出战报长图</button>' +
        '<button type="button" class="btn small" data-action="close">关闭</button></div>'
      );
      return;
    } else if (a === 'xp-report-export') {
      xpExportReport();
      return;
    }
    if (r) {
      if (r.ok) { save(); renderAll(); toast(r.msg || '已完成'); }
      else toast(r.msg || '操作失败');
    }
  }

  function xpExportReport() {
    try {
      var rd = S.expandReportData(st);
      var W = 820, H = 1180;
      var cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      var g = cv.getContext && cv.getContext('2d');
      if (!g) { toast('当前环境不支持画布导出'); return; }
      g.fillStyle = '#0b1018'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#4aa3ff'; g.fillRect(0, 0, W, 10);
      g.fillStyle = '#e8eef8'; g.font = '600 34px sans-serif';
      g.fillText(rd.brandName + ' · 经营战报', 48, 78);
      g.fillStyle = '#93a1b4'; g.font = '16px sans-serif';
      g.fillText(rd.date + ' · 第 ' + rd.day + ' 天' + (rd.custom ? ' · 沙盒局' : ''), 48, 110);
      g.fillStyle = '#e8eef8'; g.font = '600 24px sans-serif';
      g.fillText('综合评级 ' + rd.grade + '（' + rd.total + ' 分）', 48, 164);
      var rows = [
        ['品牌值', String(rd.brand)],
        ['现金', m(rd.cash)],
        ['累计销量', comma(rd.units) + ' 台'],
        ['累计营收', m(rd.revenue)],
        ['累计净利', m(rd.profit)],
        ['发布机型', rd.launched + ' 款'],
        ['拓展净利', m(rd.expandProfit)]
      ];
      g.font = '18px sans-serif';
      rows.forEach(function (row, i) {
        var y = 216 + i * 40;
        g.fillStyle = '#93a1b4'; g.fillText(row[0], 48, y);
        g.fillStyle = '#e8eef8'; g.fillText(row[1], 300, y);
        g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(48, y + 14, W - 96, 1);
      });
      g.fillStyle = '#e8eef8'; g.font = '600 22px sans-serif';
      g.fillText('大事记', 48, 556);
      g.font = '16px sans-serif';
      var tl = (rd.timeline || []).slice(0, 12);
      if (!tl.length) { g.fillStyle = '#93a1b4'; g.fillText('暂无大事记', 48, 596); }
      tl.forEach(function (ev, i) {
        var y = 596 + i * 42;
        g.fillStyle = '#748195'; g.fillText(ev.date || '', 48, y);
        g.fillStyle = ev.k === 'good' ? '#3ddc97' : ev.k === 'bad' ? '#ff5d5d' : '#e8eef8';
        var txt = String(ev.text || '').slice(0, 34);
        g.fillText(txt, 190, y);
        g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(48, y + 14, W - 96, 1);
      });
      g.fillStyle = '#748195'; g.font = '14px sans-serif';
      g.fillText('手机时代 · 经营战报', 48, H - 32);
      var url = cv.toDataURL('image/png');
      var a = document.createElement('a');
      a.href = url;
      a.download = '战报_' + rd.brandName + '_' + String(rd.date).replace(/[^0-9]/g, '') + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast('战报长图已生成');
    } catch (e) {
      toast('导出失败：' + e.message);
    }
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    applyTheme();
    if (demo()) return;
    if (startFromParams()) return;
    if ((location.protocol === 'http:' || location.protocol === 'https:') && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
    try {
      var savedLLM = localStorage.getItem(LLM_KEY);
      if (savedLLM) llm = Object.assign(llm, JSON.parse(savedLLM));
    } catch (e) {}
    try {
      var savedAI = localStorage.getItem(AI_KEY);
      if (savedAI) aiCfg = Object.assign(aiCfg, JSON.parse(savedAI));
    } catch (e) {}
    try {
      var savedBrief = localStorage.getItem(LLM_BRIEF_KEY);
      if (savedBrief) llmBriefRec = Object.assign(llmBriefRec, JSON.parse(savedBrief));
    } catch (e) {}
    PE.app.ai.cfg = aiCfg;

    var s = loadSave();
    if (s) {
      st = s;
      normalizeSave();
      $('startScreen').hidden = true;
      $('app').hidden = false;
      renderAll();
      return;
    }

    if (!$('inputBrand').value) $('inputBrand').value = '知未';
    $('inputCapital').value = capitalFor(ui.sel.origin, ui.sel.year).toFixed(1);
    renderStart();
    $('btnStart').addEventListener('click', beginNewGame);
  }

  window.addEventListener('resize', function () {
    clearTimeout(window._rz);
    window._rz = setTimeout(drawCharts, 120);
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
