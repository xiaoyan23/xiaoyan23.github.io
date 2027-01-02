/* ============ 轮盘 · 界面层（视图 / 路由 / Canvas 轮盘与指针 / 抽取动画） ============ */
var UI = (function () {
  'use strict';

  var VERSION = 'V0.2.1.1';
  var FONT = '"Inter", "MiSans", "PingFang SC", "HarmonyOS Sans SC", "Noto Sans SC", system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif';
  var DEG = Math.PI / 180;

  var app = null;
  var rot = 0;                 /* 轮盘当前角度（度，顺时针为正，0 = 初始） */
  var anim = null;             /* 旋转动画 {from,to,t0,dur,hits,lastSector,lastTick} */
  var justPicked = [];         /* 上一轮抽中的选项 id（画金边高亮） */
  var justPickedMap = {};
  var csObj = { cv: null, ctx: null, side: 420, dpr: 1, R: 162 };
  var focusAdd = false;
  var resizeTimer = null;
  var toastTimer = null;
  var confettiTimer = null;
  var auto = null;             /* 自动连抽状态 { left, total, gapMs, ids, timer }，null = 未在连抽 */
  var lastOrder = [];          /* 最近一次「随机排顺序」的选项 id 顺序 */
  var lastAcc = null;          /* 摇一摇：上一次加速度采样 { x, y, z, t } */
  var lastShakeT = 0;          /* 摇一摇：上次触发时间（冷却） */

  var THEMES = [
    ['amber',   '暖木琥珀', '#12161d', '#d7a061', '#e0a458'],
    ['celadon', '青瓷雾蓝', '#10161a', '#b4c2c6', '#86a8b8'],
    ['moss',    '苔绿',     '#111610', '#b4b396', '#9aa87f'],
    ['clay',    '豆沙赤陶', '#151110', '#c7a390', '#c09a86'],
    ['mauve',   '藕荷紫灰', '#131016', '#beaec5', '#ae9cb8'],
    ['slate',   '墨玉青灰', '#111518', '#b6b9b6', '#9fabb3']
  ];

  var PALETTES = {
    vivid:   { name: '经典多彩', colors: ['#E2A457', '#5C8FDE', '#DD6E7E', '#48B3A6', '#A67FE0', '#E4C155', '#57A86C', '#EA8A50'] },
    cool:    { name: '冷色调',   colors: ['#4F86C6', '#5FA8D3', '#3F9BA6', '#6C7FD8', '#4C6FA8', '#62B6CB', '#547AA5', '#5E8C9E'] },
    warm:    { name: '暖色调',   colors: ['#D9822B', '#E0A458', '#C8553D', '#D96C47', '#B5651D', '#E4B363', '#CE6A6B', '#A85C3A'] },
    morandi: { name: '莫兰迪',   colors: ['#B7A99A', '#A3B1A1', '#C2A8A0', '#9EA8B4', '#C4B7A6', '#A9A29B', '#B0A8B9', '#9FB0AC'] },
    neon:    { name: '霓虹',     colors: ['#FF5F9E', '#3DE0D0', '#FFD23F', '#7C6CFF', '#FF7A45', '#39C5FF', '#B4FF39', '#FF4D6D'] },
    mono:    { name: '主题单色', colors: null }
  };
  var PALETTE_ORDER = ['vivid', 'cool', 'warm', 'morandi', 'neon', 'mono'];
  var SPEED_MS = { fast: 2600, normal: 3900, slow: 5400 };

  var raf = (window.requestAnimationFrame ? window.requestAnimationFrame.bind(window)
    : function (cb) { return setTimeout(function () { cb(Date.now()); }, 16); });
  var nowMs = (window.performance && window.performance.now) ? function () { return window.performance.now(); }
    : function () { return Date.now(); };

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(n) { return Number(n).toLocaleString('zh-CN'); }
  function $(id) { return document.getElementById(id); }

  /* 界面线性图标：1.5px 等线宽单色内联 SVG（Lucide 几何），替代界面层的装饰性符号 */
  var ICONS = {
    sliders: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    rotate: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    import: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
    mute: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    unlock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    shuffle: '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/>',
    layout: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
    stop: '<rect width="12" height="12" x="6" y="6" rx="2"/>'
  };
  function ic(name, cls) {
    return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  var actx = null;
  function beep(freq, dur, type, vol) {
    if (!App.S.sound) return;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      var t0 = actx.currentTime;
      var v = vol || 0.05;
      g.gain.setValueAtTime(v, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (dur || 0.12));
      o.connect(g); g.connect(actx.destination);
      o.start(t0); o.stop(t0 + (dur || 0.12) + 0.03);
    } catch (e) {}
  }
  function chime() {
    beep(523, 0.1, 'triangle', 0.045);
    setTimeout(function () { beep(659, 0.1, 'triangle', 0.045); }, 85);
    setTimeout(function () { beep(784, 0.2, 'triangle', 0.045); }, 170);
  }

  /* ---------------- 抽中庆祝：彩带 + 手机振动 ---------------- */
  function prefersReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function celebrate(hitCount) {
    /* 彩带（DOM 层叠在轮盘舞台上，不占画布；2 秒后自动清空） */
    try {
      var layer = $('confetti');
      if (layer && !prefersReducedMotion()) {
        layer.innerHTML = '';
        var colors = paletteColors();
        var count = 24 + Math.min(12, hitCount * 4);
        for (var i = 0; i < count; i++) {
          var s = document.createElement('i');
          s.className = 'cf';
          s.style.left = (6 + Math.random() * 88).toFixed(1) + '%';
          s.style.background = colors[i % colors.length];
          s.style.animationDelay = (Math.random() * 0.16).toFixed(2) + 's';
          s.style.animationDuration = (0.95 + Math.random() * 0.6).toFixed(2) + 's';
          s.style.setProperty('--dx', (Math.random() * 150 - 75).toFixed(0) + 'px');
          s.style.setProperty('--fall', (240 + Math.random() * 190).toFixed(0) + 'px');
          s.style.setProperty('--rot', (Math.random() * 720 - 360).toFixed(0) + 'deg');
          if (i % 3 === 0) s.style.borderRadius = '50%';
          layer.appendChild(s);
        }
        if (confettiTimer) clearTimeout(confettiTimer);
        confettiTimer = setTimeout(function () {
          var l = $('confetti');
          if (l) l.innerHTML = '';
        }, 2000);
      }
    } catch (e) {}
    /* 手机振动（仅安卓 WebView / 支持的手机浏览器生效；不支持时静默忽略） */
    try {
      if (App.S.vibrate && navigator.vibrate) {
        navigator.vibrate(hitCount > 1 ? [28, 45, 60] : [35, 35, 70]);
      }
    } catch (e2) {}
  }

  /* ---------------- 弹窗 ---------------- */
  function showModal(title, body, buttons) {
    $('modalTitle').innerHTML = title;
    $('modalBody').innerHTML = body;
    var wrap = $('modalBtns');
    wrap.innerHTML = '';
    (buttons || []).forEach(function (b) {
      var el = document.createElement('button');
      el.className = 'btn ' + (b.cls || 'ghost');
      el.textContent = b.label;
      el.addEventListener('click', function () {
        closeModal();
        if (b.fn) b.fn();
      });
      wrap.appendChild(el);
    });
    $('modalMask').hidden = false;
  }
  function closeModal() {
    var body = $('modalBody');
    if (body) body.onclick = null;
    $('modalMask').hidden = true;
  }
  function modalOpen() { return !$('modalMask').hidden; }

  /* ---------------- 主题 / 配色 ---------------- */
  function applyTheme() {
    var id = App.S.theme || 'amber';
    var ok = THEMES.some(function (t) { return t[0] === id; });
    document.documentElement.setAttribute('data-theme', ok ? id : 'amber');
  }
  function themeCards() {
    var cur = App.S.theme || 'amber';
    return '<div class="theme-grid">' + THEMES.map(function (t) {
      var on = cur === t[0];
      return '<button type="button" class="theme-card' + (on ? ' on' : '') + '" data-seg="theme" data-val="' + t[0] + '">' +
        '<span class="sw" style="background:linear-gradient(90deg,' + t[2] + ' 0 33%,' + t[3] + ' 33% 67%,' + t[4] + ' 67% 100%)"></span>' +
        '<span class="tn">' + t[1] + '</span>' + (on ? '<span class="tk">' + ic('check') + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function cssv(name, fb) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fb;
    } catch (e) { return fb; }
  }
  function paletteColors() {
    var p = PALETTES[App.S.palette] || PALETTES.vivid;
    if (p.colors) return p.colors;
    return [cssv('--gold', '#e0a458'), cssv('--gold-hi', '#efb978')];
  }
  function palettePreview(id) {
    if (id === 'mono' || !PALETTES[id] || !PALETTES[id].colors) {
      return 'linear-gradient(90deg,var(--gold) 0 50%,var(--gold-hi) 50% 100%)';
    }
    return 'linear-gradient(90deg,' + PALETTES[id].colors.slice(0, 4).join(',') + ')';
  }
  function paletteCards(wide) {
    var cur = App.S.palette;
    return '<div class="palette-row' + (wide ? ' wide' : '') + '">' + PALETTE_ORDER.map(function (id) {
      var on = cur === id;
      return '<button type="button" class="pal-btn' + (on ? ' on' : '') + '" data-seg="palette" data-val="' + id + '" title="' + PALETTES[id].name + '">' +
        '<span class="bar" style="background:' + palettePreview(id) + '"></span>' +
        '<span class="pn">' + PALETTES[id].name + '</span>' + (on ? '<span class="pk">' + ic('check') + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  }
  /* 扇区底色上的文字取深色还是浅色（按相对亮度决定） */
  function contrastText(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return '#14181f';
    var v = parseInt(m[1], 16);
    function lin(c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    var L = 0.2126 * lin((v >> 16) & 255) + 0.7152 * lin((v >> 8) & 255) + 0.0722 * lin(v & 255);
    return L > 0.19 ? '#14181f' : '#f4f7fb';
  }

  /* ---------------- 路由 / 渲染 ---------------- */
  function currentView() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    if (h === 'settings') return 'settings';
    if (h === 'about') return 'about';
    return 'wheel';
  }
  function nav(h) { location.hash = h; }

  function render() {
    if (!app) app = $('app');
    anim = null;                     /* 切页面 / 重绘时中止动画 */
    applyTheme();
    var v = currentView();
    if (auto && v !== 'wheel') cancelAuto();   /* 离开主界面时中止自动连抽 */
    if (v === 'settings') app.innerHTML = viewSettings();
    else if (v === 'about') app.innerHTML = viewAbout();
    else app.innerHTML = viewWheel();
    afterRender(v);
  }
  function afterRender(v) {
    if (v !== 'wheel') return;
    setupCanvas();
    draw();
    if (focusAdd) {
      focusAdd = false;
      var inp = $('itemInput');
      if (inp) { try { inp.focus(); } catch (e) {} }
    }
  }

  function topbar(title, sub, actsHTML, homeBtn) {
    /* 顶栏右侧末端统一带一键静音按钮（J）：音效开关即时切换，所有页面同步 */
    var soundOn = !!App.S.sound;
    var muteBtn = '<button class="btn sound-btn' + (soundOn ? '' : ' off') + '" data-act="toggle-sound" title="' +
      (soundOn ? '音效已开启，点一下静音' : '已静音，点一下恢复音效') + '" aria-label="' + (soundOn ? '关闭音效' : '开启音效') + '" aria-pressed="' + (soundOn ? 'false' : 'true') + '">' +
      ic(soundOn ? 'volume' : 'mute') + (soundOn ? '音效' : '静音') + '</button>';
    /* 左上角转盘图标在所有页面都可点击：回到本工具默认首页（#/ 轮盘主界面），不是项目合集目录 */
    return '<header class="topbar">' +
      '<div class="brand">' +
      '<button type="button" class="brand-home" data-nav="" title="回到轮盘首页" aria-label="回到轮盘首页（本工具默认页）"><span class="logo-wheel" aria-hidden="true"></span></button>' +
      (homeBtn ? '<button class="btn ghost" data-nav="">← 轮盘</button>' : '') +
      '<div><h1>' + title + '</h1><div class="sub">' + sub + '</div></div></div>' +
      '<div class="topbar-acts">' + (actsHTML || '') + muteBtn + '</div></header>';
  }
  function field(label, control, hint) {
    return '<div class="field"><label>' + label + '</label>' + control +
      (hint ? '<div class="fhint">' + hint + '</div>' : '') + '</div>';
  }
  function seg(key, opts, cur) {
    return opts.map(function (o) {
      return '<button class="btn' + (cur === o[0] ? ' on' : '') + '" data-seg="' + key + '" data-val="' + o[0] + '">' + o[1] + '</button>';
    }).join('');
  }
  function switchRow(key, title, desc, on) {
    return '<div class="switch-row"><div><div class="sr-t">' + title + '</div>' +
      '<div class="sr-d">' + desc + '</div></div>' +
      '<div class="switch' + (on ? ' on' : '') + '" data-toggle="' + key + '"></div></div>';
  }
  function stat(v, k) {
    return '<div class="stat"><div class="v">' + v + '</div><div class="k">' + k + '</div></div>';
  }
  /* 频次统计（D）：当前分组每个选项累计被抽中次数、占比与细条形图 */
  function freqBarsHTML() {
    var st = App.freqStats();
    if (!st.total) {
      return '<div class="hint" style="padding:6px 2px">还没有抽中记录。抽几轮后这里会出现每个选项的累计次数、占比和细条形图。</div>';
    }
    var maxHits = 0;
    st.rows.forEach(function (r) { if (r.hits > maxHits) maxHits = r.hits; });
    return '<div class="freq-list">' + st.rows.map(function (r) {
      var w = maxHits ? (r.hits / maxHits * 100) : 0;
      if (r.hits > 0 && w < 4) w = 4;
      return '<div class="freq-row' + (r.hits ? '' : ' zero') + '">' +
        '<span class="freq-name" title="' + esc(r.text) + '">' + esc(r.text) + '</span>' +
        '<span class="freq-bar"><i style="width:' + w.toFixed(1) + '%"></i></span>' +
        '<span class="freq-num">' + r.hits + ' 次</span>' +
        '<span class="freq-pct">' + r.pct.toFixed(1) + '%</span></div>';
    }).join('') + '</div>' +
      '<div class="hint mt">累计总次数 <b>' + st.total + '</b> 次（当前分组 ' + st.rows.length + ' 项）</div>';
  }

  /* ---------------- 主界面：轮盘 ---------------- */
  function viewWheel() {
    var S = App.S, items = App.items, n = items.length;
    var removeMode = S.drawMode === 'remove';
    var active = App.activeItems(), an = active.length;
    var picked = App.pickedCount(), limit = App.effectiveLimit();
    var done = App.isDone();
    var spinning = !!anim;
    var colors = paletteColors();
    var limitLabel = S.drawLimit > 0 ? ('抽满 ' + limit + ' 项') : '抽完为止';

    var mainBtn;
    if (spinning) mainBtn = '<button class="btn primary big" disabled>抽取中…</button>';
    else if (done) mainBtn = '<button class="btn good big" data-act="reset">' + ic('rotate') + '重新开始</button>';
    else mainBtn = '<button class="btn primary big" data-act="spin"' + ((removeMode ? an < 1 : n < App.ITEM_MIN) || n < App.ITEM_MIN ? ' disabled' : '') + '>开始抽取</button>';

    var resetBtn = (!done && !spinning)
      ? '<button class="btn" data-act="reset"' + (picked || App.rounds.length ? '' : ' disabled') + '>重置轮盘</button>' : '';

    /* 自动连抽（B）：进行中换成「停止连抽」按钮 */
    var autoBtn = auto
      ? '<button class="btn danger" data-act="auto-stop" title="停止自动连抽，已抽中的结果保留">' + ic('stop') + '停止连抽（剩 ' + auto.left + ' 轮）</button>'
      : '<button class="btn" data-act="auto-open"' + ((spinning || done || n < App.ITEM_MIN) ? ' disabled' : '') + ' title="按设定轮数自动连续转动，结束后汇总">' + ic('repeat') + '自动连抽</button>';
    /* 一键排顺序（C） */
    var orderBtn = '<button class="btn" data-act="order-all"' + ((spinning || n < App.ITEM_MIN) ? ' disabled' : '') + ' title="把当前全部可抽选项一次性随机排成 1 → N 的完整顺序">' + ic('shuffle') + '随机排顺序</button>';

    /* 结果栏 */
    var rounds = App.rounds;
    var resultHTML;
    if (rounds.length) {
      var last = rounds[rounds.length - 1];
      var chipsR = last.map(function (id) {
        var it = App.findItem(id);
        if (!it) return '';
        var ci = items.indexOf(it);
        return '<span class="rc"><span class="rc-dot" style="background:' + colors[(ci < 0 ? 0 : ci) % colors.length] + '"></span>' + esc(it.text) + '</span>';
      }).join('');
      resultHTML = '<div class="result-box"><div class="rb-title">最近一次抽中 · 第 ' + rounds.length + ' 轮</div><div class="result-chips">' + chipsR +
        (done ? '<span class="rc done-flag">' + (picked >= n ? '全部选项已抽完' : '已达设定数量 ' + limit + ' 项') + ' · 本轮结束</span>' : '') +
        '</div></div>';
    } else {
      resultHTML = '<div class="result-box"><div class="rb-title">抽取结果</div><div class="result-chips"><span class="hint">' +
        (n >= App.ITEM_MIN ? '还没有抽取记录。点「开始抽取」或直接点轮盘即可。' : '先在右侧添加至少 2 个选项，再开始抽取。') +
        '</span></div></div>';
    }

    /* 选项列表：抽中即移除模式下只列还在轮盘上的选项 */
    var listSrc = removeMode ? active : items;
    var listHTML = listSrc.length ? listSrc.map(function (it, i) {
      var col = colors[i % colors.length];
      var w = it.w || 1;
      return '<div class="item-row' + (it.picked ? ' picked' : '') + (it.locked ? ' locked' : '') + '">' +
        '<span class="dot" style="background:' + col + '"></span>' +
        '<span class="it-text" title="' + esc(it.text) + '">' + esc(it.text) + '</span>' +
        (it.picked ? '<span class="tag tg-gray">已抽中</span>' : '') +
        (it.locked ? '<span class="tag tg-gray">已锁定</span>' : '') +
        '<button class="lock-btn' + (it.locked ? ' on' : '') + '" data-act="toggle-lock" data-id="' + esc(it.id) + '" title="' +
        (it.locked ? '已锁定：不会被抽中，点一下解锁' : '锁定：保留在轮盘上但不参与抽取') + '" aria-label="' +
        (it.locked ? '解锁此选项' : '锁定此选项') + '" aria-pressed="' + (it.locked ? 'true' : 'false') + '">' + ic(it.locked ? 'lock' : 'unlock') + '</button>' +
        '<button class="w-btn' + (w > 1 ? ' up' : '') + '" data-act="cycle-weight" data-id="' + esc(it.id) + '" title="权重 ×' + w + '（点一下切到下一档 1–5）：权重越大扇区越宽、越容易被抽中">×' + w + '</button>' +
        '<button class="del" data-act="del-item" data-id="' + esc(it.id) + '" title="删除此选项">×</button></div>';
    }).join('') : '<div class="hint" style="padding:10px 2px">' +
      (removeMode && n ? '选项已全部抽中移除，点「重置轮盘 / 重新开始」可把它们放回轮盘。' : '还没有选项，在上方输入框添加；至少 ' + App.ITEM_MIN + ' 个才能开始抽取。') + '</div>';

    /* 选项分组下拉（场景库） */
    var curP = App.activePreset();
    var curPid = curP ? curP.id : '';
    var presetOpts = App.presets.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (p.id === curPid ? ' selected' : '') + '>' + esc(p.name) + '（' + p.items.length + ' 项）</option>';
    }).join('');

    /* 抽取记录（最新在上） */
    var roundsHTML = rounds.length ? rounds.map(function (rd, i) {
      var names = rd.map(function (id) { var it = App.findItem(id); return it ? esc(it.text) : ''; })
        .filter(Boolean).join('、');
      return '<div class="round-row"><span class="rn">第' + (i + 1) + '轮</span><span class="rnames">' + names + '</span></div>';
    }).reverse().join('') : '<div class="hint" style="padding:6px 2px">抽中的选项会依次记在这里。</div>';

    /* 快速设置：指针数 */
    var segNums = '';
    for (var k = 1; k <= WheelEngine.POINTER_MAX; k++) {
      segNums += '<button class="btn' + (S.pointers === k ? ' on' : '') + '" data-seg="pointers" data-val="' + k + '">' + k + '</button>';
    }

    return topbar('轮盘', '小严23 · 随机决定轮盘 · ' + VERSION,
      '<button class="btn" data-nav="settings">' + ic('sliders') + '设置</button><button class="btn" data-nav="about">' + ic('info') + '关于</button>') +
      '<div class="wrap">' +
      '<div class="wheel-main">' +
      '<div class="wheel-col">' +
      '<div class="statusbar">' +
      '<span class="chip turn">指针 × ' + S.pointers + '</span>' +
      '<span class="chip">已抽 ' + picked + ' / ' + n + '</span>' +
      '<span class="chip">上限：' + limitLabel + '</span>' +
      (removeMode ? '<span class="chip turn">抽中即移除 · 剩 ' + an + ' 项</span>' : '') +
      (App.hasWeights() ? '<span class="chip turn">含权重设置</span>' : '') +
      (S.pointers > 1 ? '<span class="chip">每轮同时最多抽 ' + S.pointers + ' 项</span>' : '') +
      (App.lockedCount() ? '<span class="chip">已锁定 ' + App.lockedCount() + ' 项（不参与抽取）</span>' : '') +
      '</div>' +
      '<div class="wheel-stage" id="wheelStage"><canvas id="wheel" aria-label="轮盘" role="img"></canvas><div id="confetti" class="confetti-layer" aria-hidden="true"></div></div>' +
      '<div class="actionbar"><div class="act-btns">' + mainBtn + resetBtn + autoBtn + orderBtn + '</div>' +
      '<div class="act-hint">' + (removeMode
        ? '点击轮盘或「开始抽取」转动；抽中的选项会从轮盘和列表里移除，剩下的扇区重新均分，可以继续转到抽满或抽完。'
        : '点击轮盘或「开始抽取」转动；抽中的选项会涂灰并记入右侧，继续转直到达到设定数量或全部抽完。') + '</div></div>' +
      resultHTML +
      '</div>' +

      '<aside class="side-col">' +
      '<section class="panel"><h2>选项 <span class="dim">（' + (removeMode ? '剩 ' + an + ' 项 / 共 ' + n + ' 项' : n + ' 项') + ' · 最多 ' + App.ITEM_MAX + ' 项）</span></h2>' +
      '<div class="preset-bar">' +
      '<select id="presetSel" data-change="preset" title="切换选项分组（场景库）" aria-label="选项分组">' + presetOpts + '</select>' +
      '<button class="btn mini-btn" data-act="preset-new" title="以当前选项新建一个分组并切换过去">' + ic('plus') + '分组</button>' +
      '<button class="btn mini-btn" data-act="preset-tpl" title="从内置模板（今天吃什么 / 周末去哪 / 惩罚清单 / 1–10 数字）新建分组">' + ic('layout') + '模板</button>' +
      '<button class="btn mini-btn" data-act="preset-rename" title="重命名当前分组">改名</button>' +
      '<button class="btn mini-btn" data-act="preset-del" title="删除当前分组">×</button>' +
      '</div>' +
      '<div class="add-box"><textarea id="itemInput" rows="2" maxlength="20000" spellcheck="false" placeholder="输入选项，回车添加；也可粘贴多行或「火锅、烧烤，日料 麻辣烫」这样混排的文字，点「全部导入」自动拆开并去重"></textarea>' +
      '<div class="add-btns">' +
      '<button class="btn primary" data-act="add-item">添加</button>' +
      '<button class="btn accent" data-act="import-items" title="把输入框里的文字自动按换行 / 逗号 / 顿号 / 分号 / 空格拆开，每段各作为一个选项一次导入，重复的自动跳过">' + ic('import') + '全部导入</button>' +
      '</div>' +
      '<div class="hint add-tip">智能拆分导入：换行、逗号（, ，）、顿号（、）、分号（; ；）、空格（含全角空格）混排都能直接粘贴——自动拆成一个个选项、空项跳过、重复的自动去重（只留一个）、每项最多 ' + App.TEXT_MAX + ' 字。选项右侧的「×1」是权重，点一下切到下一档（1–5），越大扇区越宽、越容易被抽中。</div>' +
      '</div>' +
      '<div class="item-list">' + listHTML + '</div>' +
      '<div class="row wrap item-tools">' +
      '<button class="btn mini-btn" data-act="bulk-edit">批量编辑</button>' +
      '<button class="btn mini-btn" data-act="shuffle">打乱顺序</button>' +
      '<button class="btn mini-btn" data-act="clear-items">清空选项</button>' +
      '</div></section>' +

      '<section class="panel"><h2>抽取记录 <span class="dim">（共 ' + rounds.length + ' 轮）</span></h2>' +
      roundsHTML +
      (rounds.length ? '<div class="row wrap mt"><button class="btn mini-btn" data-act="undo-round">' + ic('undo') + '撤销上一轮</button>' +
        '<button class="btn mini-btn" data-act="copy-results" title="把当前分组的全部抽取结果复制成文字">' + ic('copy') + '复制结果</button>' +
        '<button class="btn mini-btn" data-act="share-image" title="把当前分组和全部抽取记录生成一张竖版结果长图并保存为 PNG">' + ic('image') + '分享长图</button></div>' : '') +
      '</section>' +

      '<section class="panel"><h2>轮盘外观 <span class="dim">（即时生效）</span></h2>' +
      '<div class="qs-row"><span class="qs-k">指针数</span><div class="seg tight">' + segNums + '</div></div>' +
      '<div class="qs-row"><span class="qs-k">轮盘大小</span>' +
      '<input type="range" min="55" max="100" step="5" value="' + S.wheelSize + '" data-set="wheelSize">' +
      '<b id="v-wheelSize">' + S.wheelSize + '%</b></div>' +
      '<div class="qs-row"><span class="qs-k">轮盘配色</span>' + paletteCards(false) + '</div>' +
      '<div class="hint">界面配色、标签字号、旋转时长、抽取数量、音效等在「设置」里。</div>' +
      '</section>' +
      '</aside>' +
      '</div>' +
      '<footer class="foot"><a class="foot-link" href="../">← 返回工具列表</a> · 数据仅保存在本机浏览器</footer>' +
      '</div>';
  }

  /* ---------------- 设置页 ---------------- */
  function viewSettings() {
    var S = App.S, n = App.items.length, curP = App.activePreset();
    var segNums = '';
    for (var k = 1; k <= WheelEngine.POINTER_MAX; k++) {
      segNums += '<button class="btn' + (S.pointers === k ? ' on' : '') + '" data-seg="pointers" data-val="' + k + '">' + k + '</button>';
    }
    var limitOpts = '<option value="0"' + (S.drawLimit === 0 ? ' selected' : '') + '>抽完为止（一直抽到所有选项都抽过）</option>';
    for (var i = 1; i <= n; i++) {
      limitOpts += '<option value="' + i + '"' + (S.drawLimit === i ? ' selected' : '') + '>' + i + ' 项</option>';
    }

    return topbar('设置', '所有选项即时保存到本机', '', true) +
      '<div class="wrap narrow">' +

      '<section class="panel"><h2>界面配色 <span class="dim">（6 套低饱和色系 · 点选即时生效）</span></h2>' +
      themeCards() +
      '<div class="hint mt">改变背景、面板、文字、主色、顶栏玻璃与中心按钮；选择会记在本机，恢复默认设置会回到暖木琥珀。</div></section>' +

      '<section class="panel"><h2>轮盘外观 <span class="dim">（主界面右侧也能直接调指针数 / 大小 / 轮盘配色）</span></h2>' +
      '<div class="form-grid">' +
      field('指针数', '<div class="seg tight">' + segNums + '</div>',
        '默认 1 个（正上）；均匀分布在圆周上：2 = 正上 + 正下（一次同时抽 2 项）；4 = 上下左右。可选 1–6 个') +
      field('标签字号', '<div class="seg">' + seg('labelSize', [['small', '小'], ['mid', '标准'], ['large', '大']], S.labelSize) + '</div>',
        '扇区里选项文字的大小；选项很多时会自动缩小到放得下') +
      field('指针样式', '<div class="seg">' + seg('pointerStyle', [['triangle', '三角'], ['arrow', '箭头'], ['dot', '圆点'], ['needle', '细针']], S.pointerStyle) + '</div>',
        '三角形 / 箭头 / 圆点 / 细针 4 种，即时生效；默认三角形') +
      field('指针颜色', '<div class="seg">' + seg('pointerColor', [['theme', '主题色'], ['palette', '轮盘配色']], S.pointerColor) + '</div>',
        '跟随界面主题主色；或跟随轮盘配色按指针序号取色（多指针时每个指针颜色不同）') +
      '</div>' +
      '<div class="qs-row mt"><span class="qs-k">指针尺寸</span>' +
      '<input type="range" min="80" max="140" step="10" value="' + (S.pointerScale || 100) + '" data-set="pointerScale">' +
      '<b id="v-pointerScale">' + (S.pointerScale || 100) + '%</b>' +
      '<div class="fhint" style="flex-basis:100%">指针长度 / 大小：80% 小巧 → 140% 醒目（默认 100%）</div></div>' +
      '<div class="qs-row mt"><span class="qs-k">轮盘大小</span>' +
      '<input type="range" min="55" max="100" step="5" value="' + S.wheelSize + '" data-set="wheelSize">' +
      '<b id="v-wheelSize">' + S.wheelSize + '%</b>' +
      '<div class="fhint" style="flex-basis:100%">轮盘占舞台宽度的比例：55% 小巧 → 100% 铺满（默认）</div></div>' +
      '<div style="margin-top:10px"><div class="hint" style="margin-bottom:6px">轮盘配色（扇区颜色；选项多于 8 个时循环使用）</div>' + paletteCards(true) + '</div>' +
      '</section>' +

      '<section class="panel"><h2>抽取规则</h2>' +
      '<div class="form-grid">' +
      field('抽取数量', '<select data-change="drawLimit">' + limitOpts + '</select>',
        '累计抽满设定数量后本轮结束；「抽完为止」则一直能抽到所有选项都抽过') +
      field('旋转时长', '<div class="seg">' + seg('spinSpeed', [['fast', '快'], ['normal', '标准'], ['slow', '慢']], S.spinSpeed) + '</div>',
        '轮盘从开始转到停下的时长：约 2.6 / 3.9 / 5.4 秒') +
      '</div>' +
      '<div class="mt">' + field('抽中处理', '<div class="seg">' + seg('drawMode', [['gray', '涂灰保留'], ['remove', '抽中即移除']], S.drawMode) + '</div>',
        '涂灰保留：抽中的扇区涂灰留在轮盘上；抽中即移除：抽中的选项直接从轮盘和选项列表里拿掉，剩下的扇区重新均分，撤销上一轮会把它放回轮盘') + '</div>' +
      switchRow('sound', '音效', '指针拨动扇区的哒哒声与抽中提示音；顶栏右侧的「音效 / 静音」按钮也能一键切换', S.sound) +
      switchRow('vibrate', '抽中振动', '抽中时手机轻微振动；安卓 App / 支持振动的手机浏览器生效，电脑浏览器自动忽略', S.vibrate) +
      switchRow('shake', '摇一摇抽取', '手机 / 安卓 App 里晃动手机即可转动轮盘（主界面且未在转动时生效，1.5 秒冷却）；电脑浏览器自动忽略，苹果手机首次开启会请求运动传感器权限', S.shake) +
      '<div class="hint">连续抽取：抽中的选项会涂灰（或按「抽中处理」从轮盘移除），可以接着再按轮盘，直到抽满设定数量或全部抽完；每轮同时抽中的数量由指针数决定。抽中时轮盘上会撒彩带庆祝。<br>键盘快捷键（主界面，不在输入框里时）：空格 开始抽取 / 重新开始（连抽中为停止），R 重置轮盘，1–6 切换指针数，Esc 关闭弹窗。</div>' +
      '</section>' +

      '<section class="panel"><h2>数据 <span class="dim">（仅存在本机浏览器）</span></h2>' +
      '<div class="stat-grid">' +
      stat(fmt(n), '选项数') + stat(fmt(App.pickedCount()), '已抽中') + stat(fmt(App.rounds.length), '抽取轮数') +
      '</div>' +
      '<div class="hint mt">选项分组（场景库）：共 <b>' + App.presets.length + '</b> 组，当前「' + esc(curP ? curP.name : '') + '」；在主界面「选项」面板上方的下拉框切换 / 新建 / 改名 / 删除。</div>' +
      '<div class="row wrap mt">' +
      '<button class="btn" data-act="reset-round">清空抽取记录（重置涂灰）</button>' +
      '<button class="btn" data-act="reset-items">恢复默认选项</button>' +
      '<button class="btn" data-act="reset-settings">恢复默认设置</button>' +
      '</div></section>' +

      '<section class="panel"><h2>抽取频次 <span class="dim">（当前分组 · 累计被抽中次数与占比）</span></h2>' +
      freqBarsHTML() +
      '<div class="row wrap mt"><button class="btn mini-btn" data-act="reset-stats">清空频次统计</button></div>' +
      '<div class="hint mt">每次抽中都会累计次数（撤销上一轮会减回去；清空抽取记录不会清空这里）；占比 = 该选项累计次数 ÷ 当前分组累计总次数。细条形图按次数降序排列，数字使用等宽字体。</div></section>' +

      '<footer class="foot"><a class="foot-link" href="#/">← 回到轮盘</a>' +
      ' · <a class="foot-link" href="../">← 返回工具列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 关于页 ---------------- */
  var CHANGELOG = [
    {
      v: VERSION, date: '2027-01-03', cur: true, items: [
        '选项锁定禁抽：每个选项右侧新增锁形按钮，锁定后选项保留在轮盘和列表里（扇区压暗并叠半透明斜纹）但不会被抽中；状态条显示「已锁定 N 项（不参与抽取）」，抽取上限按未锁定项自动重算，再点一下即可解锁',
        '自动连抽：操作栏新增「自动连抽」，可选 2–20 轮与每轮间隔（0.5 / 1 / 2 秒），自动一轮接一轮地转，直到转满轮数、抽满上限或全部抽完；进行中按钮变为「停止连抽（剩 N 轮）」，可随时停止且已抽结果保留；切换到设置 / 关于页、修改选项或重置时自动中止',
        '一键随机排顺序：操作栏新增「随机排顺序」，把当前全部未锁定选项一次性随机排成 1 → N 的完整顺序并逐个揭晓，支持「再排一次」与「复制顺序」，适合抽签排座位、出场顺序',
        '抽取频次统计：设置页新增「抽取频次」面板，按选项列出当前分组累计被抽中次数、占比与细条形图（按次数降序、等宽数字）；撤销上一轮会把次数减回去，清空抽取记录不会清空它，「清空频次统计」可单独清零',
        '指针样式扩展：设置页「轮盘外观」新增指针样式（三角形 / 箭头 / 圆点 / 细针 4 种，默认三角形）、指针尺寸（80%–140%，默认 100%）与指针颜色（跟随界面主题色，或跟随轮盘配色按指针序号取色），全部即时生效',
        '内置分组模板：「选项」面板新增「模板」按钮，内置今天吃什么（16 项）、周末去哪（10 项）、惩罚清单（8 项）、1–10 数字（10 项）4 套模板，一点即新建分组并切换过去，同名自动加序号，现有分组不受影响',
        '结果长图分享：「抽取记录」面板新增「分享长图」，把分组名、日期和全部抽取记录画成一张竖版 PNG 长图并保存到本地（长文本自动换行，文件名如「轮盘结果-分组名-2027-01-03.png」）',
        '快捷键、摇一摇与一键静音：顶栏右侧新增「音效 / 静音」按钮，所有页面都能一键切换；主界面（不在输入框里时）空格 = 开始抽取 / 重新开始（自动连抽中为停止），R = 重置轮盘，1–6 = 切换指针数，Esc = 关闭弹窗；「设置 → 抽取规则」新增「摇一摇抽取」开关，手机 / 安卓 App 晃动即可转动（1.5 秒冷却，苹果手机首次开启会请求运动传感器权限）',
        '关于页的简介与玩法说明同步补充上述功能说明；界面配色、柔光玻璃、8px 栅格与 1.5px 线性图标风格保持不变'
      ]
    },
    {
      v: 'V0.1.10.9', date: '2027-01-02', items: [
        '字体与数字排版：界面字体栈改为 Inter / Plus Jakarta Sans / MiSans / PingFang SC / HarmonyOS Sans / Noto Sans SC 现代无衬线，全局启用等宽数字（tabular-nums），轮盘画布内的文字字体同步；统计块数字、轮盘大小百分比、权重档位「×1–×5」、抽取轮次等数字纵向对齐更整齐',
        '间距与圆角按 8px 栅格收敛：面板内边距 16px、面板间距 16px、面板圆角 14px，按钮 10px、弹窗 16px、统计块与主题卡 12px、标签徽章 6px；顶栏按钮保持圆角玻璃胶囊（999px）不变；页面上下留白与手机端边距同步收紧',
        '降噪：选项列表、抽取记录、快速设置行、开关行的虚线分隔改成极弱的白色细线（6% 不透明度）；成功 / 危险 / 已完成标记 / 更新日志徽章改用低饱和语义色，去掉刺眼的彩色硬边；说明性提示文字统一为次要灰色，不再与正文抢亮度',
        '界面图标去掉装饰性符号，改为统一的 1.5px 线宽单色内联图标：设置、关于、重新开始、全部导入、分组、撤销上一轮、复制结果以及主题 / 轮盘配色卡上的选中勾；关于页玩法说明与更新日志里引用这些符号的文字一并改为纯名称（功能与数据不变）',
        '可访问性与动效偏好：按钮、卡片、输入框、下拉框补上键盘聚焦时的描边（:focus-visible），输入框聚焦带主题色柔光环；系统开启「减少动态效果」时全局过渡与动画降到最短；柔光玻璃、6 套界面配色与 6 套轮盘配色保持不变'
      ]
    },
    {
      v: 'V0.1.10.8', date: '2027-01-01', items: [
        '顶栏去掉底部横线与阴影硬边：顶栏本身透明无边框、无阴影，背景和模糊全部交给 .topbar::before，并向下多延伸 16px 做柔化过渡，底部渐隐到完全透明，与页面背景无缝衔接、不再有“顶栏框”的边界感',
        '顶栏渐变与模糊重调：底色用随主题 --topbar 变化的 5 段柔和渐变（顶部约 80% → 中部 58% → 30% → 8% → 完全透明），模糊加强到 backdrop-filter: blur(28px) saturate(165%)，并用 mask-image 让模糊自上而下从 #000 衰减到透明（92% → 58% → 22% → 0）；不支持 backdrop-filter 时回退为深色渐隐、同样没有底边线',
        '顶栏按键（设置 / 关于 / ← 轮盘）与左上角图标改成圆角玻璃胶囊：全圆角 + 600 字重、白色渐变底、24% 白色高光描边、内高光与轻阴影、深色文字阴影，悬停提亮并加强主题色边框高光；文字和按钮确保在模糊层之上'
      ]
    },
    {
      v: 'V0.1.10.6', date: '2027-01-01', items: [
        '顶栏柔光玻璃改为整体纵向渐变：整个顶栏作为一块完整玻璃，越靠近顶部越不透明、背景模糊越强，越靠近底部越透明、模糊越轻，中间平滑过渡；底色随界面配色主题变化（顶部约 90% 不透明 → 中部约 58% → 底部约 24%）',
        '顶栏的模糊改由 .topbar::before 承载（backdrop-filter: blur(24px) saturate(155%)），并用 mask-image 让模糊自上而下由强变弱（#000 → 50% → 10%）；顶栏加 isolation: isolate 让模糊层位于文字和按钮下方；不支持 backdrop-filter 的浏览器仍回退为不透明顶栏',
        '顶栏里的按键（设置 / 关于 / ← 轮盘）与左上角图标按钮单独做更通透的玻璃适配：低透明度白色渐变底、白色高光描边、内高光和轻微阴影，按钮文字加一层深色文字阴影保证清晰可读；鼠标悬停时略微提亮并加强边框高光（跟随主题主色）'
      ]
    },
    {
      v: 'V0.1.10.5', date: '2026-12-30', items: [
        '智能拆分导入：「全部导入」不再只认换行——粘贴的一大段文字里混着换行、逗号（, ，）、顿号（、）、分号（; ；）、空格（含全角空格）都能自动拆开，每段各作为一个选项；单行里带这些分隔符时点「添加」或直接回车也会按同样规则拆分导入',
        '导入自动去重：与现有选项重名、或同一批里重复出现的，只保留第一个并跳过其余；提示里会写明「自动去重跳过 N 个重复」。空项照旧跳过、每项最多 24 字、最多 40 项上限不变；「批量编辑」仍按每行一个选项不拆分',
        '新增「抽中即移除」模式（设置 → 抽取规则 → 抽中处理）：默认仍是「涂灰保留」；切到「抽中即移除」后，抽中的选项直接从轮盘和右侧列表里拿掉，剩下的扇区按原有权重重新均分，可以继续按轮盘直到抽满设定数量或全部抽完',
        '抽中即移除模式下：状态条显示「抽中即移除 · 剩 X 项」，选项标题显示「剩 X 项 / 共 Y 项」，抽取记录与「复制结果」仍完整保留被抽走的选项；点「撤销上一轮」或「重置轮盘」会把选项放回轮盘，切回「涂灰保留」则已抽中的选项重新以涂灰显示'
      ]
    },
    {
      v: 'V0.1.8.5', date: '2026-12-30', items: [
        '左上角转盘图标（Logo）改为可点击：主界面、设置页、关于页点一下都回到本工具默认首页（轮盘主界面 #/），并自动滚回页面顶部；不会跳到项目合集目录。设置页 / 关于页仍保留「← 轮盘」按钮',
        '柔光玻璃扩展到全站主要界面：选项 / 抽取记录 / 轮盘外观面板、轮盘舞台、操作栏、状态条标签、统计块、界面配色卡与轮盘配色卡、输入框 / 下拉框 / 文本框都换成半透明玻璃底 + 背景模糊 + 顶部柔光高光 + 内高光描边',
        '页面背景新增随界面配色变化的低透明度环境柔光（左上 / 右上 / 底部三处柔光晕），让玻璃有可透的背景；所有玻璃底色保持 60% 左右的不透明度，正文与次要文字对比度不受影响',
        '兼容与性能：不支持背景模糊的旧浏览器（@supports not）自动退回不透明底色；手机端（≤900px）把面板模糊半径降一档（12px）以减轻渲染负担'
      ]
    },
    {
      v: 'V0.1.8', date: '2026-12-30', items: [
        '选项权重：每个选项右侧的「×1」点一下切到下一档（1–5 循环），权重越大扇区越宽、被抽中的机会也按权重放大（5 倍权重 ≈ 普通选项的 5 倍机会）；设了权重后状态条显示「含权重设置」',
        '多套选项分组（场景库）：选项面板上方新增分组下拉框，点「分组」按钮把当前选项复制成新分组（比如「今天吃什么」「周末去哪」「惩罚清单」），可改名、删除，下拉切换即换一整套选项与抽取记录；旧存档自动迁移成「默认分组」',
        '抽取结果一键复制：抽取记录面板新增「复制结果」，把当前分组的选项、每一轮抽中结果和汇总一键复制成文字，方便发群里或记录（剪贴板不可用时会弹出可手动复制的文本框）',
        '抽中庆祝动效 + 手机振动：抽中瞬间轮盘上撒彩带庆祝（约 2 秒自动消失），安卓 App / 支持振动的手机浏览器轻振一下；「设置 → 抽取规则」里新增「抽中振动」开关，系统开启「减少动态效果」时不放彩带',
        '柔光玻璃扩展到更多场景：除顶栏外，结果栏、底部提示气泡（toast）、弹窗和弹窗遮罩也改成半透明 + 背景模糊 + 柔光高光的玻璃质感，颜色跟随界面配色主题',
        '设置页「数据」显示分组数量'
      ]
    },
    {
      v: 'V0.1.6', date: '2026-12-30', items: [
        '默认指针数从 2 个改为 1 个（正上方一个指针，绝大多数场景够用；想要一次抽两项仍可在「轮盘外观 / 设置」里选 2–6 个）',
        '「选项」输入框改为多行输入，新增「全部导入」一键导入：粘贴一大段文字，每行一个名字，点一下就把每一行各作为一个选项全部加进列表',
        '多行不再只能点按钮：输入框里是多行文字时直接按回车或点「添加」也会按「每行一个选项」全部导入；Shift+Enter 可手动换行',
        '导入细节：空行自动跳过、每行去掉首尾空白并最多 24 字、追加在现有选项后面、超过 40 项上限时提示已导入多少个与多少个未导入',
        '界面配色、轮盘大小、配色、指针数、抽取规则、关于页 / 设置页与数据保存方式不变'
      ]
    },
    {
      v: 'V0.1.5', date: '2026-12-30', items: [
        '首个版本：新增「工具合集」二级入口下的轮盘，位置 toolbox/roulette/',
        '自定义设置：选项（增删 / 批量编辑 / 打乱 / 清空 / 恢复默认，2–40 项）、轮盘大小（55%–100%）、6 套轮盘配色、6 套界面配色、标签字号、旋转时长、抽取数量上限、音效',
        '指针与选中机制：指针数 1–6 均匀分布在圆周上；2 个指针时居于正上与正下，转一圈同时选中两项；停下时优先让每个指针都落在未抽中的选项上',
        '持续抽取：抽中的选项扇区涂灰、列表加删除线与「已抽中」标记并记入抽取记录；可继续按轮盘直到抽满设定数量或全部抽完，支持撤销上一轮与重新开始',
        '界面：顶栏采用柔光玻璃（半透明 + 背景模糊 + 柔光高光），深色面板风格与五子棋 / 中国象棋一致；设置页与关于页齐全，手机端自适应',
        '数据：选项、设置与抽取记录自动保存在本机浏览器，刷新后不丢'
      ]
    }
  ];

  function viewAbout() {
    var log = CHANGELOG.map(function (e) {
      return '<div class="logentry' + (e.cur ? ' cur' : '') + '">' +
        '<div class="logver"><span class="ver">' + e.v + '</span>' +
        (e.cur ? '<span class="badge">当前</span>' : '') +
        '<span class="dim">' + e.date + '</span></div>' +
        '<ul>' + e.items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
        '</div>';
    }).join('');

    return topbar('关于', '轮盘 · 更新日志', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>关于</h2>' +
      '<p class="muted">一个纯本地运行的轮盘小工具：写下你的选项（也可以一次粘贴一大段文字、点「全部导入」自动按换行 / 逗号 / 顿号 / 分号 / 空格拆开去重，每段自动变成一个选项），转动轮盘，交给随机来决定。' +
      '指针数、指针样式 / 尺寸 / 颜色、轮盘大小、轮盘配色、界面配色、标签字号、旋转时长和抽取数量都可以自己调；默认 1 个指针，也可以加到最多 6 个指针同时抽取；' +
      '每个选项还能单独设权重（1–5，权重越大扇区越宽、越容易被抽中）或一键锁定禁抽，选项可以存成多套分组随时切换，也能从内置模板一键新建分组；' +
      '抽中后可以「涂灰保留」也可以「抽中即移除」，都能继续抽直到达到设定数量或全部抽完；支持自动连抽、一键随机排顺序、抽取频次统计、结果一键复制或生成竖版长图、' +
      '键盘快捷键与手机摇一摇抽取；抽中时会撒彩带庆祝、手机端轻振一下，顶栏一键静音。' +
      '纯本地运行、不联网、数据只存浏览器——不上传任何数据。</p>' +
      '<div class="row wrap mt" style="gap:16px">' +
      '<span class="hint">版本 <b class="gold-t">' + VERSION + '</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：随机抽取工具 · 纯本地存档</span>' +
      '</div></section>' +

      '<section class="panel"><h2>玩法说明</h2>' +
      '<ul class="rule-list">' +
      '<li><b>一键全部导入（智能拆分）：</b>在「选项」输入框里粘贴文字后点「全部导入」，会自动按换行、逗号（, ，）、顿号（、）、分号（; ；）、空格（含全角空格）拆开，每段各作为一个选项一次加完；单行里带这些分隔符时点「添加」或直接回车也会按同样规则拆分导入。空项自动跳过、重复的自动去重（与现有选项重名或同一批里重复的只留第一个），每项最多 24 字，追加在现有选项后面，最多 40 项；Shift+Enter 可手动换行。「批量编辑」仍按每行一个选项、不拆分。</li>' +
      '<li><b>选项权重：</b>选项列表里每个选项右侧有「×1」，点一下依次切到 ×2、×3、×4、×5、再回到 ×1。权重越大，这个选项在轮盘上的扇区就越宽，抽中它的机会也按权重放大（例如其余 7 项都是 ×1，某一项设成 ×5，它被抽中的机会约是普通选项的 5 倍）。权重只影响抽中概率，不影响指针数与涂灰规则。</li>' +
      '<li><b>选项分组（场景库）：</b>「选项」面板最上方的下拉框可以切换不同分组（比如「今天吃什么」「周末去哪」）；点「分组」按钮把当前选项复制成一个新分组并切过去，之后各自增删改、各自保留抽取记录；「改名」重命名当前分组，「×」删除当前分组（至少保留 1 组，最多 12 组）。</li>' +
      '<li><b>指针：</b>默认 1 个（正上方），可选 1–6 个并均匀分布在圆周上；2 个指针时居于正上与正下，同一时刻各指一个选项，轮盘转一圈同时选中两项。</li>' +
      '<li><b>涂灰与连续抽取：</b>抽中的扇区会涂灰并描上金边，右侧「抽取记录」写明第几轮抽中了谁，选项列表标「已抽中」；接着再按轮盘就能继续抽，直到达到「抽取数量」上限或全部选项抽完。</li>' +
      '<li><b>抽中即移除：</b>在「设置 → 抽取规则 → 抽中处理」里可以选「涂灰保留」（默认）或「抽中即移除」。选后者时，抽中的选项直接从轮盘和右侧选项列表里拿掉，剩下的扇区按原有权重重新均分；状态条显示「抽中即移除 · 剩 X 项」，可以继续按轮盘直到抽满设定数量或全部抽完。抽取记录与「复制结果」仍完整保留被抽走的选项；点「撤销上一轮」或「重置轮盘」会把它们放回轮盘。</li>' +
      '<li><b>抽中庆祝：</b>抽中时轮盘上会撒彩带（约 2 秒后自动消失），手机 / 安卓 App 会轻振一下；电脑浏览器没有振动。可在「设置 → 抽取规则」里关闭音效或「抽中振动」，系统开启「减少动态效果」时不放彩带。</li>' +
      '<li><b>复制结果与分享长图：</b>有抽取记录后，「抽取记录」面板底部出现「复制结果」和「分享长图」：「复制结果」把当前分组的选项、每一轮抽中和汇总复制成文字（剪贴板不可用时会弹出文本框供手动复制）；「分享长图」把分组名、每一轮抽中项和日期画成一张竖版 PNG 长图并保存到本地（文件名如「轮盘结果-分组名-2027-01-03.png」）。</li>' +
      '<li><b>自动连抽：</b>操作栏「自动连抽」可选 2–20 轮和每轮间隔（0.5 / 1 / 2 秒），点「开始连抽」后自动一轮接一轮地转，直到转满轮数、抽满上限或全部抽完；进行中按钮变成「停止连抽（剩 N 轮）」，可随时停下，已抽中的结果保留；切到其他页面也会自动停止。</li>' +
      '<li><b>随机排顺序：</b>操作栏「随机排顺序」把当前全部未锁定的选项一次性洗成 1 → N 的完整顺序，在弹出的列表里逐个揭晓，可「再排一次」或「复制顺序」（适合抽签排座位、出场顺序）。</li>' +
      '<li><b>抽取频次：</b>「设置 → 抽取频次」按选项列出当前分组累计被抽中的次数、占比与细条形图（按次数降序）；撤销上一轮会把次数减回去，清空抽取记录不会清空它，「清空频次统计」可单独清零。</li>' +
      '<li><b>指针样式：</b>「设置 → 轮盘外观」可选三角形（默认）、箭头、圆点、细针 4 种指针样式，指针尺寸 80%–140%，指针颜色可选跟随界面主题色或跟随轮盘配色（多指针时按序号取不同颜色），全部即时生效。</li>' +
      '<li><b>选项锁定（禁抽）：</b>每个选项右侧的锁形按钮可锁定 / 解锁；锁定后选项保留在轮盘和列表里（扇区显示半透明斜纹）但不会被抽中，抽取上限按未锁定项自动重算，「已锁定 N 项」会显示在状态条上。</li>' +
      '<li><b>分组模板：</b>选项面板上方「模板」内置今天吃什么（16 项）、周末去哪（10 项）、惩罚清单（8 项）、1–10 数字（10 项）4 套模板，一键新建为分组并切换过去，现有分组不受影响（同名自动加序号）。</li>' +
      '<li><b>快捷键与摇一摇：</b>主界面（不在输入框里时）空格 = 开始抽取 / 重新开始（自动连抽中为停止），R = 重置轮盘，1–6 = 切换指针数，Esc = 关闭弹窗；手机 / 安卓 App 里可在「设置 → 抽取规则」开关「摇一摇抽取」，晃动手机即可转动（1.5 秒冷却）；顶栏右侧的「音效 / 静音」按钮一键切换音效。</li>' +
      '<li><b>名额不足时：</b>例如上限 3 项、2 个指针已抽 2 项，下一轮只会记 1 项，另一个指针不会多吞名额。</li>' +
      '<li><b>操作：</b>点轮盘任意位置或中央「开始」按钮都能转；「撤销上一轮」可回退最近一轮，「重置轮盘 / 重新开始」清空所有涂灰与记录；左上角的小转盘图标在任何页面点一下都回到本工具首页（轮盘主界面）。</li>' +
      '<li><b>自定义：</b>主界面右侧可即时调指针数、轮盘大小、轮盘配色、选项权重与分组；「设置」里还有界面配色、标签字号、指针样式 / 尺寸 / 颜色、旋转时长、抽取数量、抽中处理（涂灰保留 / 抽中即移除）、音效、抽中振动与摇一摇抽取，全部自动记在本机。</li>' +
      '</ul></section>' +

      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +

      '<section class="panel"><h2>更新日志 <span class="dim">当前版本 ' + VERSION + '（0.x 为公测阶段）</span></h2>' +
      '<div class="log">' + log + '</div></section>' +

      '<footer class="foot"><a class="foot-link" href="#/">← 回到轮盘</a>' +
      ' · <a class="foot-link" href="../">← 返回工具列表</a></footer>' +
      '</div>';
  }

  /* ---------------- Canvas：尺寸 / 绘制 ---------------- */
  function setupCanvas() {
    var cv = $('wheel');
    if (!cv) { csObj = { cv: null, ctx: null, side: 420, dpr: 1, R: 162 }; return; }
    var stage = $('wheelStage');
    var avail = stage ? stage.clientWidth : 0;
    if (!avail) avail = 460;                        /* 隐藏 / 无布局环境（测试）兜底 */
    var base = Math.min(avail - 8, 640);
    if (base < 180) base = 180;
    var side = Math.round(Math.max(180, base * (App.S.wheelSize || 100) / 100));
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.style.width = side + 'px';
    cv.style.height = side + 'px';
    cv.width = Math.round(side * dpr);
    cv.height = Math.round(side * dpr);
    var ctx = null;
    try { ctx = cv.getContext('2d'); } catch (e) { ctx = null; }
    csObj = { cv: cv, ctx: ctx, side: side, dpr: dpr, R: side * 0.385 };
    if (!cv._rouletteBound) {
      cv._rouletteBound = true;
      cv.addEventListener('click', onCanvasClick);
    }
  }

  function deg(d) { return d * DEG; }
  function measure(ctx, txt) {
    try { return ctx.measureText(txt).width || 0; } catch (e) { return String(txt).length * 7; }
  }
  function ellipsize(ctx, txt, maxW) {
    if (measure(ctx, txt) <= maxW) return txt;
    var lo = 0, hi = txt.length;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (measure(ctx, txt.slice(0, mid) + '…') <= maxW) lo = mid; else hi = mid - 1;
    }
    return lo > 0 ? txt.slice(0, lo) + '…' : '…';
  }
  function hubRadius(R, n) {
    var k = n > 24 ? 0.16 : (n > 12 ? 0.19 : 0.215);
    return Math.max(24, R * k);
  }

  function draw() {
    var cs = csObj, ctx = cs.ctx, cv = cs.cv;
    if (!ctx || !cv) return;
    var side = cs.side, dpr = cs.dpr, R = cs.R;
    var cx = side / 2, cy = side / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, side, side);

    var items = App.activeItems(), n = items.length;
    var P = App.S.pointers;
    var gold = cssv('--gold', '#e0a458'), goldHi = cssv('--gold-hi', '#efb978');
    var panel = cssv('--panel', '#151a21'), panel2 = cssv('--panel-2', '#1b212b');
    var dim = cssv('--dim', '#8b96a5'), line2 = cssv('--line-2', '#333b47');

    /* 底盘 + 柔光阴影 */
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = R * 0.16;
    ctx.shadowOffsetY = R * 0.04;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = panel2; ctx.fill();
    ctx.restore();

    if (!n) {
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.985, 0, Math.PI * 2);
      ctx.fillStyle = panel; ctx.fill();
      drawRim(ctx, cx, cy, R);
      ctx.fillStyle = dim; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '600 ' + Math.max(12, R * 0.085).toFixed(1) + 'px ' + FONT;
      ctx.fillText(App.items.length ? '已全部抽完' : '请先在右侧添加选项', cx, cy);
      drawPointers(ctx, cx, cy, R, P, gold, goldHi, paletteColors());
      return;
    }

    var gw = WheelEngine.geo(items.map(function (x) { return x.w || 1; }));
    var hubR = hubRadius(R, n);
    var colors = paletteColors();
    var pickedFill = cssv('--picked', '#363c45'), pickedInk = cssv('--picked-ink', '#8f9aa7');
    var rSector = R * 0.985;
    var i, it, a0, a1;

    /* 1. 扇区底色（按权重划分宽窄；已抽中：涂灰） */
    for (i = 0; i < n; i++) {
      it = items[i];
      a0 = deg(rot + gw.starts[i] - 90);
      a1 = deg(rot + gw.starts[i] + gw.spans[i] - 90);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, rSector, a0, a1); ctx.closePath();
      ctx.fillStyle = it.picked ? pickedFill : colors[i % colors.length];
      ctx.fill();
      if (!it.picked && !it.locked) {
        /* 轻微内暗外亮的立体感 */
        ctx.save(); ctx.clip();
        var g = ctx.createRadialGradient(cx, cy, hubR * 0.9, cx, cy, rSector);
        g.addColorStop(0, 'rgba(255,255,255,.12)');
        g.addColorStop(0.55, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(0,0,0,.12)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
        ctx.restore();
      } else if (!it.picked && it.locked) {
        /* 锁定禁抽（G）：扇区压暗并叠半透明斜纹（裁剪在扇区路径内） */
        ctx.save(); ctx.clip();
        ctx.fillStyle = 'rgba(15,18,24,.52)';
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
        var hStep = Math.max(7, R * 0.062);
        ctx.strokeStyle = 'rgba(255,255,255,.17)';
        ctx.lineWidth = Math.max(1.2, R * 0.013);
        for (var hx = cx - R * 2; hx < cx + R; hx += hStep) {
          ctx.beginPath(); ctx.moveTo(hx, cy - R); ctx.lineTo(hx + R * 2, cy + R); ctx.stroke();
        }
        ctx.restore();
      }
    }

    /* 2. 上一轮抽中的扇区：金色高亮描边 */
    if (justPicked.length) {
      var lw = Math.max(2, R * 0.016);
      for (i = 0; i < n; i++) {
        it = items[i];
        if (!it.picked || !justPickedMap[it.id]) continue;
        a0 = deg(rot + gw.starts[i] - 90);
        a1 = deg(rot + gw.starts[i] + gw.spans[i] - 90);
        if (a1 - a0 > 0.05) {
          ctx.beginPath(); ctx.arc(cx, cy, rSector - lw, a0 + 0.008, a1 - 0.008);
          ctx.strokeStyle = goldHi; ctx.lineWidth = lw; ctx.stroke();
        }
      }
    }

    /* 3. 扇区分隔线 */
    ctx.strokeStyle = 'rgba(14,17,22,.5)';
    ctx.lineWidth = Math.max(1, R * 0.006);
    for (i = 0; i < n; i++) {
      var sa = deg(rot + gw.starts[i] - 90);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(sa) * hubR, cy + Math.sin(sa) * hubR);
      ctx.lineTo(cx + Math.cos(sa) * rSector, cy + Math.sin(sa) * rSector);
      ctx.stroke();
    }

    /* 4. 扇区文字（沿半径方向，从外侧向圆心读；窄扇区自动缩小字号，极窄的省略） */
    var labelMult = { small: 0.86, mid: 1, large: 1.16 }[App.S.labelSize] || 1;
    var baseFont = Math.max(9, 14 * (R / 170)) * labelMult;
    for (i = 0; i < n; i++) {
      it = items[i];
      var span = gw.spans[i];
      if (span < 3) continue;                              /* 权重悬殊时极窄扇区放不下文字 */
      var fontPx = baseFont;
      if (span < 24) fontPx *= Math.max(0.45, span / 24);
      fontPx = Math.max(7, Math.min(26, fontPx));
      var mid = rot + gw.centers[i];
      var rad = deg(mid - 90);
      var tx = rSector - Math.max(10, R * 0.05);
      var maxW = tx - hubR - R * 0.055;
      if (maxW < 12) maxW = 12;
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(rad);
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      var fs = fontPx, txt = it.text;
      ctx.font = '700 ' + fs.toFixed(1) + 'px ' + FONT;
      var w = measure(ctx, txt);
      while (fs > 7.5 && w > maxW) {
        fs -= 0.5;
        ctx.font = '700 ' + fs.toFixed(1) + 'px ' + FONT;
        w = measure(ctx, txt);
      }
      if (w > maxW) txt = ellipsize(ctx, txt, maxW);
      ctx.fillStyle = (it.picked || it.locked) ? pickedInk : contrastText(colors[i % colors.length]);
      ctx.fillText(txt, tx, 0);
      ctx.restore();
    }

    /* 5. 外圈 + 中心按钮 + 指针 */
    drawRim(ctx, cx, cy, R);
    drawHub(ctx, cx, cy, R, hubR, gold, goldHi, dim);
    drawPointers(ctx, cx, cy, R, P, gold, goldHi, colors);

    /* 空转态不留残影：什么都不用做 */
    void line2;
  }

  function drawRim(ctx, cx, cy, R) {
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.992, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,.13)'; ctx.lineWidth = Math.max(1.5, R * 0.018); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.014, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = Math.max(1, R * 0.012); ctx.stroke();
  }

  function drawHub(ctx, cx, cy, R, hubR, gold, goldHi, dim) {
    var spinning = !!anim, done = App.isDone();
    var hg = ctx.createLinearGradient(0, cy - hubR, 0, cy + hubR);
    hg.addColorStop(0, cssv('--hub-1', '#29313d'));
    hg.addColorStop(1, cssv('--hub-2', '#171c24'));
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.5)';
    ctx.shadowBlur = R * 0.06; ctx.shadowOffsetY = R * 0.015;
    ctx.beginPath(); ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
    ctx.fillStyle = hg; ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
    ctx.strokeStyle = spinning ? goldHi : gold;
    ctx.lineWidth = Math.max(2, R * 0.014 + (spinning ? 1 : 0));
    ctx.stroke();

    var mainTxt = spinning ? '抽取中' : (done ? '重来' : '开始');
    var fs = hubR * (mainTxt.length > 2 ? 0.40 : 0.54);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = goldHi;
    ctx.font = '800 ' + fs.toFixed(1) + 'px ' + FONT;
    ctx.fillText(mainTxt, cx, cy + (hubR >= 40 && !spinning ? -hubR * 0.13 : 0));
    if (hubR >= 40 && !spinning) {
      ctx.fillStyle = dim;
      ctx.font = '500 ' + (hubR * 0.24).toFixed(1) + 'px ' + FONT;
      ctx.fillText(done ? '点击重置' : '点击抽取', cx, cy + hubR * 0.42);
    }
  }

  /* 指针（E）：4 种样式（三角 / 箭头 / 圆点 / 细针）+ 尺寸 80%–140% + 颜色（主题色 / 轮盘配色） */
  function drawPointers(ctx, cx, cy, R, P, gold, goldHi, colors) {
    var angs = WheelEngine.pointerAngles(P);
    var scale = (App.S.pointerScale || 100) / 100;
    var style = App.S.pointerStyle || 'triangle';
    var colMode = App.S.pointerColor || 'theme';
    var rIn = R * 0.905;
    var len = (R * (1.085 - 0.905)) * scale;
    var rOut = rIn + len;
    var w = Math.max(9, R * 0.082) * Math.min(1.25, Math.max(0.8, scale));
    var hx = rIn + len * 0.5;
    for (var k = 0; k < angs.length; k++) {
      var a = deg(angs[k] - 90);
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(a);
      var fill;
      if (colMode === 'palette' && colors && colors.length) {
        fill = colors[k % colors.length];
      } else {
        var pg = ctx.createLinearGradient(rIn, 0, rOut, 0);
        pg.addColorStop(0, goldHi); pg.addColorStop(1, gold);
        fill = pg;
      }
      ctx.beginPath();
      if (style === 'dot') {
        var dr = Math.max(8, w * 0.92);
        ctx.arc(hx, 0, dr, 0, Math.PI * 2);
      } else if (style === 'needle') {
        var nw = Math.max(3, w * 0.36);
        ctx.moveTo(rIn - R * 0.02, 0);
        ctx.lineTo(rIn + len * 0.35, -nw);
        ctx.lineTo(rOut, 0);
        ctx.lineTo(rIn + len * 0.35, nw);
        ctx.closePath();
      } else if (style === 'arrow') {
        ctx.moveTo(rIn, 0);
        ctx.lineTo(rOut, -w);
        ctx.lineTo(rOut - w * 0.92, 0);
        ctx.lineTo(rOut, w);
        ctx.closePath();
      } else {
        ctx.moveTo(rIn, 0); ctx.lineTo(rOut, -w); ctx.lineTo(rOut, w); ctx.closePath();
      }
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = R * 0.05; ctx.shadowOffsetY = R * 0.012;
      ctx.fillStyle = fill; ctx.fill();
      ctx.restore();
      ctx.lineWidth = Math.max(1, R * 0.008);
      ctx.strokeStyle = 'rgba(0,0,0,.5)';
      ctx.stroke();
      if (angs.length > 1 && (style === 'triangle' || style === 'arrow')) {
        /* 指针编号（1 起，正上为 1）：尾部小圆牌 */
        var bx = rOut - w * 0.58, br = Math.max(6.5, w * 0.5);
        ctx.beginPath(); ctx.arc(bx, 0, br, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(14,17,22,.92)'; ctx.fill();
        ctx.strokeStyle = goldHi; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = goldHi;
        ctx.font = '800 ' + (br * 1.25).toFixed(1) + 'px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(k + 1), bx, 0.5);
      }
      ctx.restore();
    }
  }

  /* ---------------- 抽取动画 ---------------- */
  function spinDur() {
    var ms = SPEED_MS[App.S.spinSpeed] || SPEED_MS.normal;
    var scale = (typeof window.__rouletteSpeedScale === 'number' && window.__rouletteSpeedScale > 0)
      ? window.__rouletteSpeedScale : 1;
    return Math.max(16, ms * scale);
  }
  function rebuildJustMap() {
    justPickedMap = {};
    justPicked.forEach(function (id) { justPickedMap[id] = 1; });
  }

  function startSpin() {
    if (anim) return false;
    if (App.items.length < App.ITEM_MIN) { toast('至少需要 ' + App.ITEM_MIN + ' 个选项'); return false; }
    if (App.isDone()) { toast('已抽满设定数量，点「重新开始」'); return false; }
    var items = App.activeItems(), n = items.length;
    if (!n) { toast('没有可抽的选项了'); return false; }
    var picked = items.map(function (it) { return !!it.picked || !!it.locked; });
    var weights = items.map(function (it) { return it.w || 1; });
    var quota = App.effectiveLimit() - App.pickedCount();
    var res = WheelEngine.chooseTarget({ picked: picked, pointers: App.S.pointers, maxPicks: quota, weights: weights, rng: Math.random });
    if (!res || !res.hits.length) { toast('没有可抽的选项了'); return false; }
    var dur = spinDur();
    var to = WheelEngine.spinTarget(rot, res.rot, Math.random, 5);
    anim = { from: rot, to: to, t0: nowMs(), dur: dur, hits: res.hits, lastSector: -1, lastTick: 0 };
    justPicked = []; rebuildJustMap();
    syncBusy(true);
    draw();
    raf(frame);
    return true;
  }

  function syncBusy(busy) {
    var cv = csObj.cv;
    if (cv) cv.classList.toggle('busy', !!busy);
    var btn = document.querySelector('[data-act="spin"]');
    if (btn) { btn.disabled = !!busy; btn.textContent = busy ? '抽取中…' : '开始抽取'; }
    var rb = document.querySelector('.act-btns [data-act="reset"]');
    if (rb) rb.disabled = !!busy;
  }

  function frame(now) {
    if (!anim) return;
    if (now === undefined) now = nowMs();
    var t = (now - anim.t0) / anim.dur;
    if (t < 0) t = 0;
    if (t > 1) t = 1;
    var e = 1 - Math.pow(1 - t, 4);
    rot = anim.from + (anim.to - anim.from) * e;
    tickSound();
    draw();
    if (t < 1) raf(frame);
    else finishSpin();
  }

  function tickSound() {
    if (!App.S.sound || !anim) return;
    var items = App.activeItems(), n = items.length;
    if (!n) return;
    var sec = WheelEngine.sectorAt(rot, items.map(function (it) { return it.w || 1; }), 0);
    if (anim.lastSector >= 0 && sec !== anim.lastSector) {
      var t = nowMs();
      if (t - anim.lastTick > 26) {
        anim.lastTick = t;
        beep(560 + Math.random() * 260, 0.028, 'triangle', 0.022);
      }
    }
    anim.lastSector = sec;
  }

  function finishSpin() {
    var hits = anim ? anim.hits.slice() : [];
    anim = null;
    rot = WheelEngine.norm360(rot);
    var items = App.activeItems();
    var ids = [];
    hits.forEach(function (i) { if (items[i] && !items[i].picked) ids.push(items[i].id); });
    var got = App.recordRound(ids);
    justPicked = got.slice();
    rebuildJustMap();
    if (got.length) chime(); else beep(330, 0.12, 'triangle', 0.03);
    render();
    if (got.length) {
      var names = got.map(function (id) { var it = App.findItem(id); return it ? it.text : ''; }).join('、');
      toast('抽中：' + names);
      celebrate(got.length);
    }
    /* 自动连抽（B）：记下本轮结果，接着排下一轮或汇总结束 */
    if (auto) {
      got.forEach(function (id) { auto.ids.push(id); });
      if (auto.left <= 0 || App.isDone()) finishAuto();
      else {
        var a = auto;
        a.timer = setTimeout(function () {
          if (auto !== a) return;
          a.timer = null;
          nextAuto();
        }, a.gapMs);
      }
    }
  }

  function cancelAnim() {
    if (!anim) return;
    anim = null;
    rot = WheelEngine.norm360(rot);
  }

  /* ---------------- 操作 ---------------- */
  function resetWheel(silence) {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (auto) cancelAuto();
    App.resetRound();
    justPicked = []; rebuildJustMap();
    render();
    if (!silence) toast('已重置：所有选项恢复可抽');
  }

  function undoLast() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (auto) cancelAuto();
    var rd = App.undoRound();
    if (!rd) { toast('还没有可撤销的抽取'); return; }
    justPicked = []; rebuildJustMap();
    render();
    toast('已撤销上一轮');
  }

  function doAdd() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (auto) cancelAuto();
    var inp = $('itemInput');
    if (!inp) return;
    var raw = inp.value;
    /* 输入了多条（换行，或单行里带逗号 / 顿号 / 分号 / 空格等分隔符）：自动按智能拆分全部导入 */
    if (App.smartSplit(raw).length > 1 || /\r?\n/.test(raw.trim())) { doImport(true); return; }
    var r = App.addItem(raw);
    if (r === 'empty') { toast('请输入选项内容'); return; }
    if (r === 'full') { toast('最多 ' + App.ITEM_MAX + ' 个选项'); return; }
    focusAdd = true;
    render();
  }

  /* 智能拆分全部导入：按换行 / 逗号 / 顿号 / 分号 / 空格拆开，去掉重复与空项，追加到现有选项后面 */
  function doImport(fromAddBtn) {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (auto) cancelAuto();
    var inp = $('itemInput');
    if (!inp) return;
    var raw = inp.value;
    if (!raw.trim()) { toast('请先输入或粘贴选项内容'); return; }
    var r = App.addItems(raw);
    if (r.added === 0 && r.overflow === 0) {
      if (r.dup > 0) toast('没有新增：' + r.dup + ' 个都与现有选项重复，已自动去重');
      else toast('没有可导入的有效选项');
      return;
    }
    if (r.added === 0 && r.overflow > 0) {
      toast('已达上限 ' + App.ITEM_MAX + ' 项，' + r.overflow + ' 个选项没有导入');
      return;
    }
    focusAdd = true;
    render();
    var dupNote = r.dup > 0 ? '；自动去重跳过 ' + r.dup + ' 个重复' : '';
    if (r.overflow > 0) {
      toast('已导入 ' + r.added + ' 个选项' + dupNote + '；已达上限 ' + App.ITEM_MAX + ' 项，另有 ' + r.overflow + ' 个未导入');
    } else {
      toast('已全部导入 ' + r.added + ' 个选项' + dupNote);
    }
  }

  function delItem(id) {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (auto) cancelAuto();
    var r = App.removeItem(id);
    if (r === 'min') { toast('至少保留 ' + App.ITEM_MIN + ' 个选项'); return; }
    if (r !== 'ok') return;
    justPicked = justPicked.filter(function (x) { return x !== id; });
    rebuildJustMap();
    render();
  }

  /* 点权重按钮：1 → 2 → 3 → 4 → 5 → 1，扇区随即变宽 / 变窄 */
  function cycleWeight(id) {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (auto) cancelAuto();
    var w = App.cycleWeight(id);
    if (w === null) return;
    render();
    var it = App.findItem(id);
    toast((it ? '「' + it.text + '」' : '') + '权重 ×' + w + (w > 1 ? '：扇区加宽，更容易被抽中' : '：恢复普通宽度'));
  }

  function openBulkEdit() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    var text = App.items.map(function (it) { return it.text; }).join('\n');
    showModal('批量编辑选项',
      '<textarea id="bulkText" spellcheck="false">' + esc(text) + '</textarea>' +      '<div class="hint mt">每行一个选项（最多 ' + App.ITEM_MAX + ' 项、每项最多 ' + App.TEXT_MAX + ' 字）。应用后会替换现有选项并清空抽取记录。</div>',
      [
        { label: '取消', cls: 'ghost' },
        { label: '应用', cls: 'primary', fn: applyBulk }
      ]);
  }
  function applyBulk() {
    var el = $('bulkText');
    if (!el) return;
    if (auto) cancelAuto();
    var count = App.bulkSet(el.value.split(/\r?\n/));
    if (!count) { toast('至少需要 ' + App.ITEM_MIN + ' 个有效选项'); return; }
    justPicked = []; rebuildJustMap();
    render();
    toast('已更新为 ' + count + ' 个选项');
  }

  /* ---------------- 抽取结果：生成文字 / 一键复制 ---------------- */
  function resultsText() {
    if (!App.rounds.length) return '';
    var p = App.activePreset();
    var lines = [];
    lines.push('【轮盘抽取结果】分组：' + (p ? p.name : '') + ' · ' + VERSION);
    lines.push('选项：' + App.items.map(function (it) {
      var w = it.w || 1;
      return it.text + (w > 1 ? '×' + w : '');
    }).join('、'));
    App.rounds.forEach(function (rd, i) {
      var names = rd.map(function (id) { var it = App.findItem(id); return it ? it.text : ''; }).filter(Boolean).join('、');
      lines.push('第' + (i + 1) + '轮：' + names);
    });
    lines.push('共 ' + App.rounds.length + ' 轮，抽中 ' + App.pickedCount() + ' 项');
    return lines.join('\n');
  }
  function copyResults() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    var text = resultsText();
    if (!text) { toast('还没有抽取结果'); return; }
    var roundsN = App.rounds.length;
    copyWithFallback(text, function () { toast('已复制抽取结果（共 ' + roundsN + ' 轮）'); }, '复制抽取结果');
  }
  /* 文字一键复制：优先 Clipboard API；不可用时先试 execCommand，再不行就弹文本框手动复制 */
  function copyWithFallback(text, ok, title) {
    function fallback() {
      var done = false;
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
        document.body.appendChild(ta);
        ta.select();
        if (document.execCommand) done = !!document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) { done = false; }
      if (done) { ok(); return; }
      showModal(title,
        '<p class="muted">当前环境不支持自动复制，长按或全选下面的文字手动复制：</p>' +
        '<textarea id="copyText" readonly spellcheck="false">' + esc(text) + '</textarea>',
        [{ label: '关闭', cls: 'primary' }]);
      var el = $('copyText');
      if (el) { try { el.focus(); el.select(); } catch (e2) {} }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(ok, fallback);
        return;
      }
    } catch (e) {}
    fallback();
  }

  /* ---------------- 结果长图分享（A）：把分组名与全部抽取记录画成竖版 PNG ---------------- */
  function ymd(d) {
    d = d || new Date();
    function p2(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }
  function wrapLinesByW(ctx, txt, maxW) {
    var out = [], cur = '';
    for (var i = 0; i < txt.length; i++) {
      var next = cur + txt.charAt(i);
      if (cur && measure(ctx, next) > maxW) { out.push(cur); cur = txt.charAt(i); }
      else cur = next;
    }
    if (cur) out.push(cur);
    return out.length ? out : [''];
  }
  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }
  function buildResultImage() {
    try {
      var cv = document.createElement('canvas');
      var ctx = cv.getContext('2d');
      if (!ctx) return null;
      if (!App.rounds.length) return null;
      var W = 1080, pad = 72;
      var p = App.activePreset();
      var pname = p ? p.name : '分组';
      var dateStr = ymd();
      var silver = '#8b96a5', ink = '#e6edf3', gold = '#d7a061';
      var fontBody = '400 36px ' + FONT, fontHead = '700 56px ' + FONT, fontSub = '400 30px ' + FONT;
      var maxW = W - pad * 2;

      ctx.font = fontBody;
      var blocks = [];
      App.rounds.forEach(function (rd, i) {
        var names = rd.map(function (id) { var it = App.findItem(id); return it ? it.text : ''; }).filter(Boolean).join('、');
        if (!names) names = '（空）';
        blocks.push({ n: i + 1, lines: wrapLinesByW(ctx, names, maxW) });
      });

      var y = 236;
      var layout = [];
      blocks.forEach(function (b) {
        var top = y;
        y += 62 + b.lines.length * 54 + 20;
        layout.push({ n: b.n, lines: b.lines, top: top });
      });
      var H = Math.max(640, y + 120);

      cv.width = W; cv.height = H;
      ctx = cv.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      /* 背景（与界面深色底一致） */
      ctx.fillStyle = '#0f1319';
      ctx.fillRect(0, 0, W, H);
      /* 顶部小转盘标 + 标题 */
      var colors = paletteColors();
      var mx = pad + 34, my = 104, mr = 32;
      for (var s = 0; s < 8; s++) {
        var a0 = (-90 + s * 45) * DEG, a1 = (-90 + (s + 1) * 45) * DEG;
        ctx.beginPath(); ctx.moveTo(mx, my); ctx.arc(mx, my, mr, a0, a1); ctx.closePath();
        ctx.fillStyle = colors[s % colors.length]; ctx.fill();
      }
      ctx.beginPath(); ctx.arc(mx, my, mr * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = '#171c24'; ctx.fill();
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = ink; ctx.font = fontHead;
      ctx.fillText('轮盘抽取结果', pad + 92, 118);
      ctx.fillStyle = silver; ctx.font = fontSub;
      ctx.fillText('分组：' + pname + '  ·  ' + dateStr, pad + 92, 164);
      /* 分隔线 */
      ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(pad, 204); ctx.lineTo(W - pad, 204); ctx.stroke();

      /* 每轮结果 */
      layout.forEach(function (b) {
        ctx.fillStyle = gold; ctx.font = '700 30px ' + FONT;
        ctx.fillText('第 ' + b.n + ' 轮', pad, b.top + 32);
        ctx.fillStyle = ink; ctx.font = fontBody;
        b.lines.forEach(function (ln, li) {
          ctx.fillText(ln, pad, b.top + 86 + li * 54);
        });
      });

      /* 页脚汇总 */
      ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(pad, H - 92); ctx.lineTo(W - pad, H - 92); ctx.stroke();
      ctx.fillStyle = silver; ctx.font = fontSub;
      ctx.fillText('共 ' + App.rounds.length + ' 轮 · 抽中 ' + App.pickedCount() + ' 项', pad, H - 44);
      ctx.textAlign = 'right';
      ctx.fillText('轮盘 · 小严23 · ' + VERSION, W - pad, H - 44);
      ctx.textAlign = 'left';
      return cv;
    } catch (e) { return null; }
  }
  function resultImageDataURL() {
    var cv = buildResultImage();
    if (!cv) return '';
    try { return cv.toDataURL('image/png') || ''; } catch (e) { return ''; }
  }
  function triggerDownload(url, name) {
    var a = document.createElement('a');
    a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a);
    try { a.click(); } catch (e) {}
    document.body.removeChild(a);
  }
  function shareResultImage() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (!App.rounds.length) { toast('还没有抽取记录'); return; }
    var cv = buildResultImage();
    if (!cv) { toast('当前环境不支持生成图片'); return; }
    var p = App.activePreset();
    var safeName = (p ? p.name : '分组').replace(/[\\/:*?"<>|\s]+/g, '') || '分组';
    var name = '轮盘结果-' + safeName + '-' + ymd() + '.png';
    /* 用同步 toDataURL 生成 PNG（各浏览器 / WebView 都支持，直接触发下载） */
    var url = '';
    try { url = cv.toDataURL('image/png') || ''; } catch (e) { url = ''; }
    if (!url || url === 'data:,') { toast('当前环境不支持生成图片'); return; }
    triggerDownload(url, name);
    toast('已生成结果长图：' + name);
  }

  /* ---------------- 自动连抽（B） ---------------- */
  function cancelAuto() {
    if (!auto) return;
    if (auto.timer) clearTimeout(auto.timer);
    auto = null;
  }
  function openAutoModal() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (auto) { toast('正在自动连抽中'); return; }
    if (App.items.length < App.ITEM_MIN) { toast('至少需要 ' + App.ITEM_MIN + ' 个选项'); return; }
    if (App.isDone()) { toast('已抽满设定数量，点「重新开始」'); return; }
    var nOpts = '';
    for (var i = 2; i <= 20; i++) nOpts += '<option value="' + i + '"' + (i === 5 ? ' selected' : '') + '>' + i + ' 轮</option>';
    showModal('自动连抽',
      '<p class="muted">按设定轮数自动连续转动：每轮结束后停一下接着转下一轮，直到转满轮数、抽满上限或全部抽完；中途可点「停止连抽」。</p>' +
      '<div class="form-grid">' +
      field('连抽轮数', '<select id="autoRounds">' + nOpts + '</select>', '可选 2–20 轮；实际轮数受「抽取数量」上限和剩余选项限制') +
      field('每轮间隔', '<select id="autoGap"><option value="500">0.5 秒</option><option value="1000" selected>1 秒</option><option value="2000">2 秒</option></select>', '上一轮停下后等多久再转下一轮') +
      '</div>',
      [
        { label: '取消', cls: 'ghost' },
        { label: '开始连抽', cls: 'primary', fn: function () {
          var rs = $('autoRounds'), gs = $('autoGap');
          startAuto(rs ? Number(rs.value) : 5, gs ? Number(gs.value) : 1000);
        } }
      ]);
  }
  function startAuto(rounds, gapMs) {
    if (anim) return false;
    rounds = Math.max(2, Math.min(20, Math.round(Number(rounds) || 5)));
    gapMs = Math.max(200, Math.round(Number(gapMs) || 1000));
    if (auto) cancelAuto();
    auto = { left: rounds, total: rounds, gapMs: gapMs, ids: [], timer: null };
    render();
    nextAuto();
    return true;
  }
  function nextAuto() {
    if (!auto) return;
    if (auto.left <= 0 || App.isDone()) { finishAuto(); return; }
    if (App.items.length < App.ITEM_MIN) { finishAuto(); return; }
    auto.left--;
    if (!startSpin()) finishAuto();
  }
  function stopAuto(silent) {
    if (!auto) return;
    var doneN = auto.ids.length, total = auto.total;
    cancelAuto();
    render();
    if (!silent) toast('已停止自动连抽（完成 ' + doneN + ' / ' + total + ' 轮）');
  }
  function finishAuto() {
    if (!auto) return;
    var doneN = auto.ids.length, total = auto.total;
    cancelAuto();
    render();
    if (doneN) toast('自动连抽完成：共 ' + doneN + ' 轮（设定 ' + total + ' 轮），抽中 ' + doneN + ' 项');
    else toast('自动连抽结束：没有可抽的选项');
  }

  /* ---------------- 一键随机排顺序（C） ---------------- */
  function orderText() {
    if (!lastOrder.length) return '';
    var p = App.activePreset();
    var lines = ['【轮盘随机顺序】分组：' + (p ? p.name : '') + ' · ' + VERSION];
    lastOrder.forEach(function (id, i) {
      var it = App.findItem(id);
      lines.push((i + 1) + '. ' + (it ? it.text : ''));
    });
    return lines.join('\n');
  }
  function copyOrder() {
    var text = orderText();
    if (!text) { toast('还没有排好的顺序'); return; }
    copyWithFallback(text, function () { toast('已复制随机顺序（共 ' + lastOrder.length + ' 项）'); }, '复制随机顺序');
  }
  function orderAll() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (App.items.length < App.ITEM_MIN) { toast('至少需要 ' + App.ITEM_MIN + ' 个选项'); return; }
    var ids = App.randomOrder();
    if (ids.length < App.ITEM_MIN) { toast('可抽的选项不足 ' + App.ITEM_MIN + ' 个（其余已锁定）'); return; }
    lastOrder = ids;
    var rows = ids.map(function (id, i) {
      var it = App.findItem(id);
      return '<div class="order-row" style="animation-delay:' + (i * 60) + 'ms"><span class="order-n">' + (i + 1) + '</span><span class="order-t">' + esc(it ? it.text : '') + '</span></div>';
    }).join('');
    showModal('随机排顺序',
      '<p class="muted">已把 ' + ids.length + ' 个可抽选项随机排成 1 → ' + ids.length + ' 的完整顺序（逐个揭晓）。</p>' +
      '<div class="order-list" id="orderList">' + rows + '</div>',
      [
        { label: '关闭', cls: 'ghost' },
        { label: '再排一次', cls: 'ghost', fn: orderAll },
        { label: '复制顺序', cls: 'primary', fn: copyOrder }
      ]);
  }

  /* ---------------- 选项锁定（G）：保留在轮盘与列表里但不参与抽取 ---------------- */
  function lockItem(id) {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (auto) cancelAuto();
    var locked = App.toggleLock(id);
    if (locked === null) return;
    var it = App.findItem(id);
    if (locked && it && it.picked) {
      /* 已抽中的项也可锁定：保留涂灰状态，只是不再参与抽取 */
    }
    render();
    toast((it ? '「' + it.text + '」' : '') + (locked ? '已锁定：不会被抽中' : '已解锁：重新参与抽取'));
  }

  /* ---------------- 抽取频次（D）：单独清零 ---------------- */
  function confirmResetStats() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    showModal('清空频次统计',
      '<p class="muted">确定把当前分组所有选项的累计被抽中次数清零吗？抽取记录与选项不受影响。</p>',
      [
        { label: '取消', cls: 'ghost' },
        { label: '清空', cls: 'danger', fn: function () {
          App.resetStats(); render(); toast('已清空频次统计');
        } }
      ]);
  }

  /* ---------------- 内置分组模板（H） ---------------- */
  function openTemplatePicker() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (App.presets.length >= App.PRESET_MAX) { toast('最多 ' + App.PRESET_MAX + ' 个分组'); return; }
    showModal('从模板新建分组',
      '<p class="muted">选择一套模板会新建一个分组并切换过去，现有分组不受影响；同名会自动加序号。</p>' +
      '<div class="tpl-list">' + App.TEMPLATES.map(function (t, i) {
        return '<button type="button" class="tpl-item" data-tpl="' + i + '"><b>' + esc(t.name) + ' · ' + t.items.length + ' 项</b>' +
          '<span>' + esc(t.items.slice(0, 6).join('、')) + (t.items.length > 6 ? '…' : '') + '</span></button>';
      }).join('') + '</div>',
      [{ label: '关闭', cls: 'ghost' }]);
    var body = $('modalBody');
    if (body) body.onclick = function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-tpl]') : null;
      if (!b) return;
      var t = App.TEMPLATES[Number(b.getAttribute('data-tpl'))];
      if (!t) return;
      var r = App.addPresetWithItems(t.name, t.items);
      if (r === 'full') { toast('最多 ' + App.PRESET_MAX + ' 个分组'); return; }
      if (r !== 'ok') { toast('模板内容为空'); return; }
      body.onclick = null;
      closeModal();
      if (auto) cancelAuto();
      justPicked = []; rebuildJustMap();
      render();
      var np = App.activePreset();
      toast('已按模板新建分组「' + (np ? np.name : t.name) + '」（' + App.items.length + ' 项）');
    };
  }

  /* ---------------- 抽取结果：生成文字 / 一键复制 ---------------- */
  function openPresetNew() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (App.presets.length >= App.PRESET_MAX) { toast('最多 ' + App.PRESET_MAX + ' 个分组'); return; }
    showModal('新建分组',
      '<p class="muted">把当前这 ' + App.items.length + ' 个选项复制成一个新分组（权重一起复制，抽取记录从零开始），之后可单独增删改，再用上方下拉框一键切换。</p>' +
      '<input id="presetName" type="text" maxlength="' + App.NAME_MAX + '" placeholder="分组名称，例如：今天吃什么" value="">',
      [
        { label: '取消', cls: 'ghost' },
        { label: '创建并切换', cls: 'primary', fn: function () {
          var el = $('presetName');
          var raw = el ? el.value : '';
          var name = raw && raw.trim() ? raw : ('分组' + (App.presets.length + 1));
          var r = App.addPreset(name, true);
          if (r === 'full') { toast('最多 ' + App.PRESET_MAX + ' 个分组'); return; }
          if (r !== 'ok') return;
          if (auto) cancelAuto();
          justPicked = []; rebuildJustMap();
          render();
          var p = App.activePreset();
          toast('已新建分组「' + (p ? p.name : name) + '」');
        } }
      ]);
  }
  function openPresetRename() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    var p = App.activePreset();
    if (!p) return;
    showModal('重命名分组',
      '<p class="muted">给当前分组起个好记的名字（最多 ' + App.NAME_MAX + ' 字）。</p>' +
      '<input id="presetName" type="text" maxlength="' + App.NAME_MAX + '" value="' + esc(p.name) + '">',
      [
        { label: '取消', cls: 'ghost' },
        { label: '保存', cls: 'primary', fn: function () {
          var el = $('presetName');
          var r = App.renamePreset(p.id, el ? el.value : '');
          if (r === 'empty') { toast('分组名称不能为空'); return; }
          render();
          toast('已重命名为「' + App.activePreset().name + '」');
        } }
      ]);
  }
  function openPresetDelete() {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (App.presets.length <= 1) { toast('至少保留 1 个分组'); return; }
    var p = App.activePreset();
    if (!p) return;
    showModal('删除分组',
      '<p class="muted">确定删除分组「<b>' + esc(p.name) + '</b>」吗？它的 ' + p.items.length + ' 个选项和抽取记录会一起删除，其他分组不受影响。</p>',
      [
        { label: '取消', cls: 'ghost' },
        { label: '删除', cls: 'danger', fn: function () {
          var r = App.deletePreset(p.id);
          if (r === 'min') { toast('至少保留 1 个分组'); return; }
          if (auto) cancelAuto();
          justPicked = []; rebuildJustMap();
          render();
          var np = App.activePreset();
          toast('已删除分组「' + p.name + '」，当前：' + (np ? np.name : ''));
        } }
      ]);
  }

  function setSetting(key, val) {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    var S = App.S;
    if (key === 'theme') S.theme = val;
    else if (key === 'palette') S.palette = val;
    else if (key === 'labelSize') S.labelSize = val;
    else if (key === 'spinSpeed') S.spinSpeed = val;
    else if (key === 'pointers') S.pointers = WheelEngine.clampInt(val, WheelEngine.POINTER_MIN, WheelEngine.POINTER_MAX);
    else if (key === 'wheelSize') S.wheelSize = Math.max(55, Math.min(100, Math.round(Number(val) || 100)));
    else if (key === 'pointerStyle') S.pointerStyle = ['triangle', 'arrow', 'dot', 'needle'].indexOf(val) >= 0 ? val : 'triangle';
    else if (key === 'pointerColor') S.pointerColor = val === 'palette' ? 'palette' : 'theme';
    else if (key === 'pointerScale') S.pointerScale = Math.max(80, Math.min(140, Math.round(Number(val) / 10) * 10 || 100));
    else if (key === 'drawLimit') S.drawLimit = Math.max(0, Math.min(App.items.length, Math.round(Number(val) || 0)));
    else if (key === 'drawMode') S.drawMode = val === 'remove' ? 'remove' : 'gray';
    else return;
    App.saveSet();
    if (key === 'theme') applyTheme();
    if (key === 'drawMode') { justPicked = []; rebuildJustMap(); }
    render();
    if (key === 'drawMode') toast(S.drawMode === 'remove' ? '抽中即移除：抽中的选项会从轮盘拿掉' : '涂灰保留：抽中的选项涂灰留在轮盘上');
  }

  function toggleSound() {
    App.S.sound = !App.S.sound;
    App.saveSet();
    render();
    toast(App.S.sound ? '音效已开启' : '音效已关闭（已静音）');
  }

  function toggleSetting(key) {
    if (anim) { toast('轮盘正在转动，请稍候'); return; }
    if (key === 'sound') {
      App.S.sound = !App.S.sound;
      App.saveSet();
      render();
      toast(App.S.sound ? '音效已开启' : '音效已关闭（已静音）');
      return;
    } else if (key === 'vibrate') { App.S.vibrate = !App.S.vibrate; }
    else if (key === 'shake') {
      App.S.shake = !App.S.shake;
      App.saveSet();
      lastAcc = null; lastShakeT = 0;
      /* 苹果手机需要用户手势里请求运动传感器权限 */
      if (App.S.shake && typeof window.DeviceMotionEvent !== 'undefined' && typeof window.DeviceMotionEvent.requestPermission === 'function') {
        try {
          window.DeviceMotionEvent.requestPermission().then(function (st) {
            if (st !== 'granted') { App.S.shake = false; App.saveSet(); render(); toast('未获得运动传感器权限，摇一摇未开启'); }
          }).catch(function () {});
        } catch (e) {}
      }
      render();
      toast(App.S.shake ? '已开启摇一摇抽取' : '已关闭摇一摇抽取');
      return;
    }
    else return;
    App.saveSet();
    render();
  }

  function onCanvasClick() {
    if (anim) return;
    if (auto) { toast('正在自动连抽，可点「停止连抽」'); return; }
    if (modalOpen()) return;
    if (App.isDone() && App.items.length >= App.ITEM_MIN) {
      resetWheel();
      return;
    }
    startSpin();
  }

  /* ---------------- 事件（委托） ---------------- */
  function onClick(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-nav],[data-act],[data-seg],[data-toggle]') : null;
    if (!t) return;
    if (t.hasAttribute('data-nav')) {
      var dest = t.getAttribute('data-nav');
      nav(dest);
      /* 回首页（含已在首页时再点图标）时把页面滚回顶部 */
      if (dest === '' || dest === '#/' || dest === '#') {
        try { document.documentElement.scrollTop = 0; if (document.body) document.body.scrollTop = 0; } catch (e) {}
      }
      return;
    }
    if (t.hasAttribute('data-seg')) { setSetting(t.getAttribute('data-seg'), t.getAttribute('data-val')); return; }
    if (t.hasAttribute('data-toggle')) { toggleSetting(t.getAttribute('data-toggle')); return; }
    var act = t.getAttribute('data-act');
    if (act === 'toggle-sound') { toggleSound(); return; }
    if (act === 'spin') {
      if (auto) { toast('正在自动连抽，可点「停止连抽」'); return; }
      startSpin(); return;
    }
    if (act === 'reset') { resetWheel(); return; }
    if (act === 'undo-round') { undoLast(); return; }
    if (act === 'add-item') { doAdd(); return; }
    if (act === 'import-items') { doImport(false); return; }
    if (act === 'del-item') { delItem(t.getAttribute('data-id')); return; }
    if (act === 'cycle-weight') { cycleWeight(t.getAttribute('data-id')); return; }
    if (act === 'toggle-lock') { lockItem(t.getAttribute('data-id')); return; }
    if (act === 'share-image') { shareResultImage(); return; }
    if (act === 'auto-open') { openAutoModal(); return; }
    if (act === 'auto-stop') { stopAuto(); return; }
    if (act === 'order-all') { orderAll(); return; }
    if (act === 'reset-stats') { confirmResetStats(); return; }
    if (act === 'preset-new') { openPresetNew(); return; }
    if (act === 'preset-tpl') { openTemplatePicker(); return; }
    if (act === 'preset-rename') { openPresetRename(); return; }
    if (act === 'preset-del') { openPresetDelete(); return; }
    if (act === 'copy-results') { copyResults(); return; }
    if (act === 'bulk-edit') { openBulkEdit(); return; }
    if (act === 'shuffle') {
      if (anim) { toast('轮盘正在转动，请稍候'); return; }
      if (auto) cancelAuto();
      App.shuffle(); render(); toast('已打乱选项顺序'); return;
    }
    if (act === 'clear-items') {
      if (anim) { toast('轮盘正在转动，请稍候'); return; }
      showModal('清空选项', '<p class="muted">确定清空全部选项吗？抽取记录也会一起清空。</p>', [
        { label: '取消', cls: 'ghost' },
        { label: '清空', cls: 'danger', fn: function () {
          cancelAuto();
          App.clearItems(); justPicked = []; rebuildJustMap(); render(); toast('已清空选项');
        } }
      ]);
      return;
    }
    if (act === 'reset-items') {
      if (anim) { toast('轮盘正在转动，请稍候'); return; }
      showModal('恢复默认选项', '<p class="muted">确定把选项恢复为默认的 8 项吗？现有选项和抽取记录会被替换。</p>', [
        { label: '取消', cls: 'ghost' },
        { label: '恢复默认', cls: 'primary', fn: function () {
          cancelAuto();
          App.resetItems(); justPicked = []; rebuildJustMap(); render(); toast('已恢复默认选项');
        } }
      ]);
      return;
    }
    if (act === 'reset-round') { resetWheel(); return; }
    if (act === 'reset-settings') {
      if (anim) { toast('轮盘正在转动，请稍候'); return; }
      showModal('恢复默认设置', '<p class="muted">确定把界面配色、轮盘外观与抽取规则恢复为默认值吗？选项与抽取记录不受影响。</p>', [
        { label: '取消', cls: 'ghost' },
        { label: '恢复默认', cls: 'primary', fn: function () {
          App.resetSettings(); lastAcc = null; lastShakeT = 0; applyTheme(); render(); toast('已恢复默认设置');
        } }
      ]);
      return;
    }
  }

  /* 滑块拖动：即时调轮盘大小 / 指针尺寸但不整页重绘（保住拖动焦点），松手后再整页同步 */
  function onInput(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var key = t.getAttribute('data-set');
    if (key === 'wheelSize') {
      if (anim) { t.value = App.S.wheelSize; return; }
      if (auto) cancelAuto();
      App.S.wheelSize = Math.max(55, Math.min(100, Math.round(Number(t.value) || 100)));
      var lb = $('v-wheelSize');
      if (lb) lb.textContent = App.S.wheelSize + '%';
      if (currentView() === 'wheel') { setupCanvas(); draw(); }
      return;
    }
    if (key === 'pointerScale') {
      if (anim) { t.value = App.S.pointerScale || 100; return; }
      App.S.pointerScale = Math.max(80, Math.min(140, Math.round(Number(t.value) / 10) * 10 || 100));
      var pl = $('v-pointerScale');
      if (pl) pl.textContent = App.S.pointerScale + '%';
      if (currentView() === 'wheel') draw();
      return;
    }
  }
  function onChange(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var ds = t.getAttribute('data-set');
    if (ds === 'wheelSize' || ds === 'pointerScale') { setSetting(ds, t.value); return; }
    var ch = t.getAttribute('data-change');
    if (ch === 'drawLimit') { setSetting('drawLimit', t.value); return; }
    if (ch === 'preset') {
      if (anim) { toast('轮盘正在转动，请稍候'); render(); return; }
      if (auto) cancelAuto();
      if (App.switchPreset(t.value)) {
        justPicked = []; rebuildJustMap();
        render();
        var p = App.activePreset();
        toast('已切换到分组「' + (p ? p.name : '') + '」');
      }
      return;
    }
  }
  function onKeydown(e) {
    if (e.key === 'Escape' && modalOpen()) { closeModal(); return; }
    if (e.key === 'Enter' && e.target && e.target.id === 'itemInput') {
      /* Shift+Enter 换行（方便自己分行输入）；Enter 直接添加 / 多行时全部导入 */
      if (e.shiftKey) return;
      e.preventDefault();
      doAdd();
    }
  }
  function isTypingTarget(t) {
    if (!t || !t.tagName) return false;
    var tag = t.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable === true;
  }
  /* 全局快捷键（J）：Esc 关弹窗；主界面（不在输入框里时）空格 开始/重置，R 重置，1–6 切指针数 */
  function onWinKeydown(e) {
    if (e.key === 'Escape') {
      if (modalOpen()) { closeModal(); if (e.preventDefault) e.preventDefault(); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e.target)) return;
    if (currentView() !== 'wheel' || modalOpen()) return;
    var k = e.key;
    if (k === ' ' || k === 'Spacebar' || e.code === 'Space') {
      var tgt = e.target;
      if (tgt && tgt.tagName && /^(button|a|summary)$/i.test(tgt.tagName)) return;   /* 聚焦按钮时空格保留原生点击 */
      if (e.preventDefault) e.preventDefault();
      if (anim) return;
      if (auto) { stopAuto(); return; }
      if (App.isDone() && App.items.length >= App.ITEM_MIN) resetWheel(); else startSpin();
      return;
    }
    if (k === 'r' || k === 'R') {
      if (e.preventDefault) e.preventDefault();
      if (anim) { toast('轮盘正在转动，请稍候'); return; }
      if (auto) cancelAuto();
      resetWheel();
      return;
    }
    if (/^[1-6]$/.test(k)) {
      if (e.preventDefault) e.preventDefault();
      if (anim) return;
      setSetting('pointers', Number(k));
      return;
    }
  }
  /* 摇一摇抽取（J）：手机 / 安卓 App 晃动触发；阈值 + 1.5 秒冷却，电脑浏览器无事件自动忽略 */
  function onMotion(e) {
    if (!App.S.shake) return;
    if (currentView() !== 'wheel' || modalOpen() || anim || auto) return;
    var a = (e && (e.accelerationIncludingGravity || e.acceleration)) || null;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    var now = Date.now();
    if (!lastAcc || now - lastAcc.t > 800) { lastAcc = { x: a.x, y: a.y, z: a.z, t: now }; return; }
    var dt = now - lastAcc.t;
    if (dt < 70) return;
    var delta = Math.abs(a.x - lastAcc.x) + Math.abs(a.y - lastAcc.y) + Math.abs(a.z - lastAcc.z);
    lastAcc = { x: a.x, y: a.y, z: a.z, t: now };
    if (delta > 18 && now - lastShakeT > 1500) {
      lastShakeT = now;
      if (App.isDone()) { toast('已抽满设定数量，摇一摇不再触发'); return; }
      if (App.items.length < App.ITEM_MIN) return;
      if (startSpin()) toast('检测到摇一摇，开始抽取');
    }
  }
  function onResize() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (currentView() === 'wheel' && !anim) { setupCanvas(); draw(); }
    }, 120);
  }

  function bind() {
    app = $('app');
    app.addEventListener('click', onClick);
    app.addEventListener('input', onInput);
    app.addEventListener('change', onChange);
    app.addEventListener('keydown', onKeydown);
    var mask = $('modalMask');
    if (mask) mask.addEventListener('click', function (e) { if (e.target === mask) closeModal(); });
    window.addEventListener('hashchange', render);
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onWinKeydown);
    window.addEventListener('devicemotion', onMotion);
  }

  function boot() {
    App.load();
    bind();
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  return {
    render: render, VERSION: VERSION,
    /* 测试用内部钩子（页面不依赖） */
    _state: function () { return { rot: rot, anim: !!anim, justPicked: justPicked.slice() }; },
    _auto: function () { return auto ? { left: auto.left, total: auto.total, ids: auto.ids.slice() } : null; },
    _order: function () { return lastOrder.slice(); },
    _resultDataURL: resultImageDataURL
  };
})();