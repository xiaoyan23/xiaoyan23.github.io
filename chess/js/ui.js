/* ============ 中国象棋 · 界面层（路由 / 棋盘绘制 / 对局流程） ============ */
var UI = (function () {
  'use strict';

  var app = null;
  var aiTimer = null, rafId = null;
  var sel = null, selTargets = [];
  var thinking = false;
  var metrics = null;
  var toastTimer = null;
  var actx = null;
  var TAU = Math.PI * 2;

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(n) { return Number(n).toLocaleString('zh-CN'); }
  function $(id) { return document.getElementById(id); }

  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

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
  function soundCheck() {
    beep(920, 0.07, 'square', 0.05);
    setTimeout(function () { beep(700, 0.1, 'square', 0.045); }, 120);
  }
  function winJingle() {
    beep(523, 0.1, 'triangle', 0.05);
    setTimeout(function () { beep(659, 0.1, 'triangle', 0.05); }, 90);
    setTimeout(function () { beep(784, 0.16, 'triangle', 0.05); }, 180);
  }
  function loseTone() {
    beep(392, 0.16, 'triangle', 0.05);
    setTimeout(function () { beep(294, 0.26, 'triangle', 0.05); }, 160);
  }
  function drawTone() {
    beep(440, 0.12, 'sine', 0.04);
    setTimeout(function () { beep(440, 0.14, 'sine', 0.04); }, 150);
  }

  /* ---------------- 弹窗 ---------------- */
  function showModal(title, body, buttons) {
    $('modalTitle').innerHTML = title;
    $('modalBody').innerHTML = body;
    var wrap = $('modalBtns');
    wrap.innerHTML = '';
    buttons.forEach(function (b, i) {
      var el = document.createElement('button');
      el.className = 'btn ' + (b.cls || 'ghost');
      el.textContent = b.label;
      el.setAttribute('data-mi', i);
      el.addEventListener('click', function () {
        closeModal();
        if (b.fn) b.fn();
      });
      wrap.appendChild(el);
    });
    $('modalMask').hidden = false;
  }
  function closeModal() { $('modalMask').hidden = true; }
  function modalOpen() { return !$('modalMask').hidden; }

  /* ---------------- 路由 ---------------- */
  function currentView() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    if (h === 'settings') return 'settings';
    if (h === 'about') return 'about';
    if (h === 'game') return 'game';
    return 'menu';
  }
  function nav(h) { location.hash = h; }

  function render() {
    if (!app) app = $('app');
    var v = currentView();
    if (v === 'game') {
      var G = Engine.state();
      if (!G || !G.started) { nav(''); v = 'menu'; }
    }
    if (v !== 'game') { stopLoop(); stopTimers(); }
    if (v === 'menu') app.innerHTML = viewMenu();
    else if (v === 'settings') app.innerHTML = viewSettings();
    else if (v === 'about') app.innerHTML = viewAbout();
    else app.innerHTML = viewGame();
    afterRender(v);
  }

  function afterRender(v) {
    if (v === 'game') {
      var ml = $('moveList');
      if (ml) ml.scrollTop = ml.scrollHeight;
      var cv = $('board');
      if (cv) cv.addEventListener('click', onBoardClick);
      layoutBoard();
      startLoop();
      ensureTurn();
    }
  }

  function stopTimers() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    thinking = false;
  }

  /* ---------------- 顶栏 / 公共片段 ---------------- */
  function topbar(title, sub, actsHTML, homeBtn) {
    return '<header class="topbar">' +
      '<div class="brand">' +
      (homeBtn ? '<button class="btn ghost" data-nav="">← 首页</button>' : '<span class="logo">棋</span>') +
      '<div><h1>' + title + '</h1><div class="sub">' + sub + '</div></div></div>' +
      '<div class="topbar-acts">' + (actsHTML || '') + '</div></header>';
  }

  var MODES = {
    ai: { name: '人机对战', desc: '挑战三档 AI（轻松 / 普通 / 老手），可执红先手、执黑后手或随机执子。' },
    pvp: { name: '双人对战', desc: '同一台设备热座对弈，红黑轮流走子，适合面对面切磋。' }
  };
  var DIFF_NAMES = { easy: '轻松', normal: '普通', hard: '老手' };
  var SIDE_NAMES = { r: '红方', b: '黑方' };
  var SPEED_NAMES = { fast: '快', normal: '中', slow: '慢' };

  function sideName(s) { return s === 'b' ? '黑方' : '红方'; }

  function field(label, control, hint) {
    return '<div class="field"><label>' + label + '</label>' + control +
      (hint ? '<div class="fhint">' + hint + '</div>' : '') + '</div>';
  }
  function seg(key, opts, cur, disabled) {
    return opts.map(function (o) {
      return '<button class="btn' + (cur === o[0] ? ' on' : '') + '" data-seg="' + key +
        '" data-val="' + o[0] + '"' + (disabled ? ' disabled' : '') + '>' + o[1] + '</button>';
    }).join('');
  }
  function stat(v, k, cls) {
    return '<div class="stat"><div class="v ' + (cls || '') + '">' + v + '</div><div class="k">' + k + '</div></div>';
  }
  function switchRow(key, title, desc) {
    var on = App.S[key];
    return '<div class="switch-row"><div><div class="sr-t">' + title + '</div>' +
      '<div class="sr-d">' + desc + '</div></div>' +
      '<div class="switch' + (on ? ' on' : '') + '" data-toggle="' + key + '"></div></div>';
  }

  /* ---------------- 首页（开始菜单） ---------------- */
  function viewMenu() {
    var S = App.S;
    var modeCards = Object.keys(MODES).map(function (k) {
      return '<div class="mode-card' + (S.mode === k ? ' on' : '') + '" data-mode="' + k + '">' +
        '<div class="mname">' + MODES[k].name + '</div>' +
        '<div class="mdesc">' + MODES[k].desc + '</div></div>';
    }).join('');

    var st = App.stats;
    var stats = '<div class="stat-grid">' +
      stat(fmt(st.games), '对局总数') +
      stat(fmt(st.wins), 'AI 胜') +
      stat(fmt(st.losses), 'AI 负') +
      stat(fmt(st.draws), '和棋') +
      stat(fmt(st.pvp), '双人对局') +
      '</div>';

    var isPvp = S.mode === 'pvp';
    var sideHint = isPvp
      ? '双人对战双方轮流走子，此项不生效'
      : '人机模式下你执哪一方（红方先行）';

    return topbar('中国象棋', '小严23 · 楚河汉界 · V0.1.5',
      '<button class="btn ghost" data-nav="settings">⚙ 设置</button>' +
      '<button class="btn ghost" data-nav="about">ⓘ 关于</button>', false) +
      '<div class="wrap narrow">' +
      '<div class="menu-hero"><div class="logo-big">車 馬 炮</div>' +
      '<h1>中国象棋</h1><div class="sub">楚河汉界 · 红黑对决 · 纯本地运行 · 不联网 · 数据只存浏览器</div></div>' +

      '<section class="panel"><h2>选择模式</h2>' +
      '<div class="mode-grid">' + modeCards + '</div></section>' +

      '<section class="panel"><h2>开局设置 <span class="dim">（会记住为默认值）</span></h2>' +
      '<div class="form-grid">' +
      field('AI 难度',
        '<div class="seg">' + seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], S.difficulty) + '</div>',
        '轻松爱乱走 · 普通两层搜索 · 老手四层搜索会算杀') +
      field('执子',
        '<div class="seg">' + seg('side', [['r', '执红先手'], ['b', '执黑后手'], ['random', '随机']], S.side, isPvp) + '</div>',
        sideHint) +
      '</div>' +
      '<div class="mt">' +
      resumeBtn() +
      '<button class="btn primary big" data-act="start-game">▶ 开始游戏</button></div>' +
      '</section>' +

      '<section class="panel"><h2>我的战绩 <span class="dim">（本地存档）</span></h2>' + stats + '</section>' +

      '<footer class="foot">数据仅保存在本机浏览器 localStorage，不会上传。 · ' +
      '<a class="foot-link" href="#/about">关于与更新日志</a> · ' +
      '<a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  function resumeBtn() {
    var G = Engine.state();
    if (!G || !G.started || G.over) return '';
    var modeName = G.mode === 'pvp' ? '双人对战' : '人机对战';
    var round = Math.floor(G.history.length / 2) + 1;
    return '<button class="btn good big" data-act="resume-game" style="margin-right:10px">' +
      '▶ 继续对局（' + modeName + ' · 第 ' + round + ' 回合）</button>';
  }

  /* ---------------- 设置页 ---------------- */
  function viewSettings() {
    var S = App.S, st = App.stats;
    return topbar('设置', '所有选项即时保存到本机', '', true) +
      '<div class="wrap narrow">' +

      '<section class="panel"><h2>对局参数 <span class="dim">（开始菜单同款，改这里也一样）</span></h2>' +
      '<div class="form-grid">' +
      field('AI 难度',
        '<div class="seg">' + seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], S.difficulty) + '</div>',
        '人机对战时 AI 的棋力') +
      field('执子',
        '<div class="seg">' + seg('side', [['r', '执红先手'], ['b', '执黑后手'], ['random', '随机']], S.side) + '</div>',
        '人机对战下你执哪一方；双人对战不生效') +
      field('AI 思考节奏',
        '<div class="seg">' + seg('aiSpeed', [['fast', '快'], ['normal', '中'], ['slow', '慢']], S.aiSpeed) + '</div>',
        'AI 落子前的停顿：快约 0.3 秒 / 中约 0.6 秒 / 慢约 1 秒') +
      '</div></section>' +

      '<section class="panel"><h2>对局体验</h2>' +
      '<div class="switch-row"><div><div class="sr-t">棋盘大小</div>' +
      '<div class="sr-d">棋盘占屏幕的宽度：40 = 小盘 → 100 = 铺满（默认）</div></div>' +
      '<div class="row" style="flex:none;gap:8px">' +
      '<input type="range" min="40" max="100" step="5" value="' + S.boardWide + '" data-set="boardWide" style="width:150px;accent-color:var(--gold)">' +
      '<b id="v-boardWide" style="min-width:46px;text-align:right;font-family:var(--mono)">' + S.boardWide + '%</b></div></div>' +
      switchRow('sound', '音效', '落子、吃子、将军与胜负提示音') +
      switchRow('showLegal', '显示合法落点', '选中棋子后标出所有可走位置（空点圆点、吃子红圈）') +
      switchRow('showCoords', '显示坐标', '棋盘边缘显示纵线号：红方一~九、黑方 1~9（记谱用）') +
      switchRow('showLast', '最后落子标记', '标出上一手的起点与落点') +
      '</section>' +

      '<section class="panel"><h2>数据 <span class="dim">（仅存在本机浏览器）</span></h2>' +
      '<div class="stat-grid">' +
      stat(fmt(st.games), '对局总数') + stat(fmt(st.wins), 'AI 胜') +
      stat(fmt(st.losses), 'AI 负') + stat(fmt(st.draws), '和棋') +
      stat(fmt(st.pvp), '双人对局') +
      '</div>' +
      '<div class="row wrap mt">' +
      '<button class="btn danger" data-act="clear-stats">清空战绩</button>' +
      '<button class="btn" data-act="reset-settings">恢复默认设置</button>' +
      '<button class="btn ghost" data-act="export-stats">导出战绩（复制）</button>' +
      '</div></section>' +

      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer>' +
      '</div>';
  }

  /* ---------------- 关于页 ---------------- */
  var CHANGELOG = [
    {
      v: 'V0.1.5', date: '2026-12-07', cur: true, items: [
        '界面铺满优化：重调桌面与手机端棋盘默认尺寸（实测顶栏/操作栏占位），四周留白更少',
        '设置新增「棋盘大小」滑杆（40%–100%），每台设备可自定义棋盘占屏宽度，默认铺满',
        '手机端收紧：页边距、棋盘内衬与操作栏更紧凑，棋谱区高度随内容收缩，不再留大片空白'
      ]
    },
    {
      v: 'V0.1', date: '2026-12-07', items: [
        '首个版本：人机对战（三档 AI + 执红/执黑/随机）与双人热座两种模式',
        '完整象棋规则引擎：车马炮相仕帅兵逐子走法、蹩马腿、塞象眼、不过河、炮架、九宫限制',
        '将帅对脸（飞将）与自将过滤：任何走完后己方被攻击的着法均非法',
        '终局判定：将死 / 困毙（无子可动）判负，三次重复局面、120 半回合无吃子判和',
        '标准记谱（前/后、进退平、红汉字一~九 / 黑数字 1~9）与「第 N 回合」棋谱列表',
        '对局功能：悔棋、重新开始、认输、求和（双人征求同意 / 人机由 AI 评估局面决定）',
        'Canvas 木纹棋盘：选中高亮、合法落点、最后落子标记、被将军红圈脉冲、高清适配',
        '设置与战绩：AI 难度与节奏、音效、落点 / 坐标 / 标记开关，数据仅存本机浏览器'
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

    return topbar('关于', '中国象棋 · 更新日志', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>关于</h2>' +
      '<p class="muted">一个纯本地运行的中国象棋网页：楚河汉界、红黑对决，规则完整、AI 三档可选。' +
      '所有对局都在你的浏览器里进行——不联网、不上传、不依赖任何外部资源，数据只保存在本机浏览器的 localStorage 中。</p>' +
      '<div class="row wrap mt" style="gap:16px">' +
      '<span class="hint">版本 <b class="gold-t">V0.1.5</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：单机 · 纯本地存档</span>' +
      '</div></section>' +
      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +
      '<section class="panel"><h2>更新日志 <span class="dim">当前版本 V0.1.5（0.x 为公测阶段）</span></h2>' +
      '<div class="log">' + log + '</div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer>' +
      '</div>';
  }

  /* ---------------- 对局页 ---------------- */
  function movesHTML(G) {
    var h = G.history;
    if (!h.length) return '<div class="hint">还没有走子，红方先行。</div>';
    var rows = '';
    for (var i = 0; i < h.length; i += 2) {
      var no = i / 2 + 1;
      var red = h[i] ? h[i].notation : '';
      var black = (i + 1 < h.length) ? h[i + 1].notation : '';
      var cur = (i + 2 >= h.length) ? ' cur' : '';
      rows += '<div class="mv-row' + cur + '"><span class="mv-no">' + no + '.</span>' +
        '<span class="mv-r">' + esc(red) + '</span>' +
        '<span class="mv-b">' + esc(black) + '</span></div>';
    }
    return rows;
  }

  function viewGame() {
    var G = Engine.state();
    var isPvp = G.mode === 'pvp';
    var modeName = isPvp ? '双人对战' : '人机对战';
    var sideDesc = isPvp ? '双人热座 · 双方轮流走子'
      : (G.humanSide === 'r' ? '你执红方（红先）' : '你执黑方');
    var round = Math.floor(G.history.length / 2) + 1;
    var sub = modeName + ' · ' + sideDesc +
      (isPvp ? '' : ' · AI ' + DIFF_NAMES[G.cfg.difficulty]) +
      ' · 第 ' + round + ' 回合';

    var acts = '<button class="btn ghost" data-nav="settings">⚙</button>' +
      '<button class="btn ghost" data-nav="about">ⓘ</button>' +
      '<button class="btn ghost" data-nav="">回首页</button>';

    /* 状态行 */
    var status;
    if (G.over) {
      status = '对局结束 · ' + (G.winner ? sideName(G.winner) + '获胜' : '和棋');
    } else if (thinking) {
      status = '⏳ AI 思考中…';
    } else {
      status = '轮到 ' + sideName(G.turn) + ' 走棋';
      if (Engine.isCheck(G.turn, G)) status += ' · <b class="red-t">将军！</b>';
    }

    /* 操作按钮 */
    var hasHumanMove = false;
    for (var i = 0; i < G.history.length; i++) if (G.history[i].side === G.humanSide) hasHumanMove = true;
    var canUndo = !G.over && G.history.length > 0 && (isPvp || hasHumanMove);
    var bar = '<div class="actionbar">' +
      '<div class="status-line">' + status + '</div>' +
      '<div class="act-btns">' +
      '<button class="btn" data-act="undo"' + (canUndo ? '' : ' disabled') + '>悔棋</button>' +
      '<button class="btn" data-act="restart">重新开始</button>' +
      '<button class="btn danger" data-act="resign"' + (G.over ? ' disabled' : '') + '>认输</button>' +
      '<button class="btn good" data-act="draw"' + (G.over ? ' disabled' : '') + '>求和</button>' +
      '</div></div>';

    var info = '<div class="panel side-info">' +
      '<div>模式：<b>' + modeName + '</b></div>' +
      (isPvp ? '' : '<div>难度：<b>' + DIFF_NAMES[G.cfg.difficulty] + '</b></div>') +
      '<div>执子：<b>' + (isPvp ? '红黑各一人' : SIDE_NAMES[G.humanSide] + '（你）') + '</b></div>' +
      '<div>行棋：<b>' + sideName(G.turn) + '</b> · 已走 <b>' + G.history.length + '</b> 手</div>' +
      '<div class="mt">提示：先点己方棋子，再点目标交叉点；被将军时必须应将。' +
      '人机模式悔棋会撤回两手回到你手上。</div>' +
      '</div>';

    return topbar('中国象棋', sub, acts, false) +
      '<div class="game-main">' +
      '<div class="table-col">' +
      '<div class="board-wrap" id="boardWrap"><canvas id="board"></canvas></div>' +
      bar +
      '</div>' +
      '<div class="side-col">' +
      '<div class="logbox"><div class="lt">棋谱</div><div class="llist" id="moveList">' + movesHTML(G) + '</div></div>' +
      info +
      '</div></div>';
  }

  /* ---------------- 棋盘布局与绘制 ---------------- */
  function layoutBoard() {
    var wrap = $('boardWrap'), cv = $('board');
    if (!wrap || !cv) { metrics = null; return; }
    var cs = window.getComputedStyle(wrap);
    var inner = wrap.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    if (!(inner > 60)) inner = 320;
    var mobile = window.innerWidth <= 900;
    var maxW = mobile ? Math.min(window.innerWidth * 0.97, inner) : Math.min(inner, 700);
    var tb = document.querySelector('.topbar');
    var ab = document.querySelector('.actionbar');
    var tbH = tb ? tb.offsetHeight : 56;
    var abH = ab ? ab.offsetHeight : 64;
    var maxH = window.innerHeight - tbH - abH - 50;
    if (maxH < 260) maxH = 260;
    var cell = Math.min(maxW / 9.2, maxH / 10.2);
    var wide = App.S.boardWide;
    if (!(wide >= 40 && wide <= 100)) wide = 100;
    cell *= wide / 100;                       /* 设置里的「棋盘大小」滑杆 */
    if (cell < 16) cell = 16;
    var w = cell * 9.2, h = cell * 10.2;
    var dpr = window.devicePixelRatio || 1;
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    metrics = { cell: cell, m: cell * 0.6, w: w, h: h, dpr: dpr };
  }

  function line(ctx, x1, y1, x2, y2) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  function drawWood(ctx, M) {
    var g = ctx.createLinearGradient(0, 0, M.w, M.h);
    g.addColorStop(0, '#e8c697');
    g.addColorStop(0.5, '#dcb887');
    g.addColorStop(1, '#cfa671');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, M.w, M.h);
    ctx.strokeStyle = 'rgba(120,80,40,.10)';
    ctx.lineWidth = 1;
    for (var i = 0; i < 6; i++) {
      var y0 = M.h * (i + 1) / 7;
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.bezierCurveTo(M.w * 0.3, y0 - 6, M.w * 0.6, y0 + 6, M.w, y0 - 2);
      ctx.stroke();
    }
  }

  function drawGrid(ctx, M) {
    var m = M.m, cell = M.cell, r, c;
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 1;
    for (r = 0; r < 10; r++) line(ctx, m, m + r * cell, m + 8 * cell, m + r * cell);
    for (c = 0; c < 9; c++) line(ctx, m + c * cell, m, m + c * cell, m + 9 * cell);
    /* 九宫斜线 */
    line(ctx, m + 3 * cell, m, m + 5 * cell, m + 2 * cell);
    line(ctx, m + 5 * cell, m, m + 3 * cell, m + 2 * cell);
    line(ctx, m + 3 * cell, m + 7 * cell, m + 5 * cell, m + 9 * cell);
    line(ctx, m + 5 * cell, m + 7 * cell, m + 3 * cell, m + 9 * cell);
    /* 外框 */
    ctx.lineWidth = 2.4;
    ctx.strokeRect(m, m, 8 * cell, 9 * cell);
    ctx.lineWidth = 1;
  }

  /* 炮位 / 兵位十字星标记 */
  function drawStarAt(ctx, M, x, y) {
    var c = M.cell, l = c * 0.17, g = c * 0.12;
    var ci = Math.round((x - M.m) / c), ri = Math.round((y - M.m) / c);
    var xs = [], ys = [];
    if (ci > 0) xs.push(-1);
    if (ci < 8) xs.push(1);
    if (ri > 0) ys.push(-1);
    if (ri < 9) ys.push(1);
    ctx.strokeStyle = '#7a4a22';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    xs.forEach(function (dx) {
      ys.forEach(function (dy) {
        ctx.moveTo(x + dx * g, y + dy * (g + l));
        ctx.lineTo(x + dx * g, y + dy * g);
        ctx.lineTo(x + dx * (g + l), y + dy * g);
      });
    });
    ctx.stroke();
  }

  function drawStars(ctx, M) {
    var pts = [
      [2, 1], [2, 7], [7, 1], [7, 7],
      [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
      [6, 0], [6, 2], [6, 4], [6, 6], [6, 8]
    ];
    for (var i = 0; i < pts.length; i++) {
      drawStarAt(ctx, M, M.m + pts[i][1] * M.cell, M.m + pts[i][0] * M.cell);
    }
  }

  function drawRiver(ctx, M) {
    ctx.fillStyle = '#7a4a22';
    ctx.font = 'bold ' + (M.cell * 0.5).toFixed(1) + 'px "KaiTi","STKaiti","楷体",serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var y = M.m + 4.5 * M.cell;
    ctx.fillText('楚 河', M.m + 2 * M.cell, y);
    ctx.fillText('汉 界', M.m + 6 * M.cell, y);
  }

  function drawCoords(ctx, M) {
    ctx.fillStyle = '#8a6a44';
    ctx.font = (M.cell * 0.3).toFixed(1) + 'px "KaiTi","STKaiti","楷体",serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var c, x;
    /* 黑方（上方）：1~9，按黑方视角从右到左 = 列 0 → 1 */
    for (c = 0; c < 9; c++) {
      x = M.m + c * M.cell;
      ctx.fillText(String(c + 1), x, M.m - M.cell * 0.33);
    }
    /* 红方（下方）：一~九，按红方视角从右到左 = 列 8 → 一 */
    for (c = 0; c < 9; c++) {
      x = M.m + c * M.cell;
      ctx.fillText(['九', '八', '七', '六', '五', '四', '三', '二', '一'][c], x, M.m + 9 * M.cell + M.cell * 0.34);
    }
  }

  function bracket(ctx, x, y, s, color) {
    var g = s * 0.3;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, s * 0.14);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (d) {
      ctx.beginPath();
      ctx.moveTo(x + d[0] * g, y + d[1] * s);
      ctx.lineTo(x + d[0] * g, y + d[1] * g);
      ctx.lineTo(x + d[0] * s, y + d[1] * g);
      ctx.stroke();
    });
  }

  function drawLastMove(ctx, M, G) {
    if (!G.lastMove) return;
    var s = M.cell * 0.4;
    var f = G.lastMove.from, t = G.lastMove.to;
    bracket(ctx, M.m + (f % 9) * M.cell, M.m + Math.floor(f / 9) * M.cell, s, 'rgba(130,90,50,.8)');
    bracket(ctx, M.m + (t % 9) * M.cell, M.m + Math.floor(t / 9) * M.cell, s, 'rgba(200,40,30,.9)');
  }

  function drawTargets(ctx, M, G) {
    if (sel === null || !App.S.showLegal) return;
    for (var k = 0; k < selTargets.length; k++) {
      var i = selTargets[k];
      if (G.board[i]) continue;   /* 吃子圈画在棋子之上 */
      var x = M.m + (i % 9) * M.cell, y = M.m + Math.floor(i / 9) * M.cell;
      ctx.beginPath();
      ctx.arc(x, y, M.cell * 0.12, 0, TAU);
      ctx.fillStyle = 'rgba(178,52,44,.6)';
      ctx.fill();
    }
  }

  function drawPiece(ctx, M, p, x, y) {
    var R = M.cell * 0.44;
    var red = Engine.sideOf(p) === 'r';
    ctx.save();
    /* 影 */
    ctx.beginPath();
    ctx.ellipse(x, y + R * 0.14, R, R * 0.95, 0, 0, TAU);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fill();
    /* 子体 */
    var g = ctx.createRadialGradient(x - R * 0.3, y - R * 0.35, R * 0.1, x, y, R);
    g.addColorStop(0, '#fdf6e6');
    g.addColorStop(0.65, '#f0dcb2');
    g.addColorStop(1, '#dcc391');
    ctx.beginPath(); ctx.arc(x, y, R, 0, TAU);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(1.4, R * 0.08);
    ctx.strokeStyle = red ? '#b1281f' : '#26211d';
    ctx.stroke();
    /* 内圈 */
    ctx.beginPath(); ctx.arc(x, y, R * 0.82, 0, TAU);
    ctx.lineWidth = Math.max(1, R * 0.05);
    ctx.strokeStyle = red ? 'rgba(177,40,31,.75)' : 'rgba(38,33,29,.75)';
    ctx.stroke();
    /* 字 */
    ctx.fillStyle = red ? '#c0241c' : '#1d1815';
    ctx.font = 'bold ' + (R * 1.3).toFixed(1) + 'px "KaiTi","STKaiti","楷体",serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(Engine.LABELS[p], x, y + R * 0.05);
    ctx.restore();
  }

  function drawPieces(ctx, M, G) {
    for (var i = 0; i < 90; i++) {
      var p = G.board[i];
      if (!p) continue;
      drawPiece(ctx, M, p, M.m + (i % 9) * M.cell, M.m + Math.floor(i / 9) * M.cell);
    }
  }

  function drawSelection(ctx, M, G) {
    if (sel === null || !G.board[sel]) return;
    var x = M.m + (sel % 9) * M.cell, y = M.m + Math.floor(sel / 9) * M.cell;
    var R = M.cell * 0.44;
    ctx.save();
    ctx.shadowColor = 'rgba(224,82,82,.9)';
    ctx.shadowBlur = M.cell * 0.25;
    ctx.beginPath(); ctx.arc(x, y, R + 3, 0, TAU);
    ctx.strokeStyle = 'rgba(224,82,82,.95)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  function drawCaptureRings(ctx, M, G) {
    if (sel === null || !App.S.showLegal) return;
    var R = M.cell * 0.44;
    for (var k = 0; k < selTargets.length; k++) {
      var i = selTargets[k];
      if (!G.board[i]) continue;
      var x = M.m + (i % 9) * M.cell, y = M.m + Math.floor(i / 9) * M.cell;
      ctx.beginPath(); ctx.arc(x, y, R + 4, 0, TAU);
      ctx.strokeStyle = 'rgba(200,40,30,.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  function drawCheck(ctx, M, G, now) {
    if (G.over || !Engine.isCheck(G.turn, G)) return;
    var sq = G.kings[G.turn];
    if (sq === undefined || sq < 0) return;
    var x = M.m + (sq % 9) * M.cell, y = M.m + Math.floor(sq / 9) * M.cell;
    var R = M.cell * 0.44;
    var ph = (now % 900) / 900;
    var a = 0.35 + 0.45 * Math.sin(ph * TAU);
    ctx.beginPath(); ctx.arc(x, y, R + 5, 0, TAU);
    ctx.strokeStyle = 'rgba(220,40,30,' + a.toFixed(3) + ')';
    ctx.lineWidth = 3 + 1.5 * Math.sin(ph * TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(220,40,30,' + (a * 0.1).toFixed(3) + ')';
    ctx.fill();
  }

  function draw(now) {
    var cv = $('board');
    if (!cv || !metrics) return;
    var G = Engine.state();
    if (!G) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var M = metrics;
    ctx.setTransform(M.dpr, 0, 0, M.dpr, 0, 0);
    ctx.clearRect(0, 0, M.w, M.h);
    drawWood(ctx, M);
    drawGrid(ctx, M);
    drawStars(ctx, M);
    drawRiver(ctx, M);
    if (App.S.showCoords) drawCoords(ctx, M);
    if (App.S.showLast) drawLastMove(ctx, M, G);
    drawTargets(ctx, M, G);
    drawPieces(ctx, M, G);
    drawSelection(ctx, M, G);
    drawCaptureRings(ctx, M, G);
    drawCheck(ctx, M, G, now || 0);
  }

  function loop() {
    rafId = null;
    if (currentView() !== 'game') return;
    draw(typeof performance !== 'undefined' ? performance.now() : Date.now());
    rafId = window.requestAnimationFrame(loop);
  }
  function startLoop() { if (!rafId) rafId = window.requestAnimationFrame(loop); }
  function stopLoop() { if (rafId) { window.cancelAnimationFrame(rafId); rafId = null; } }

  function onResize() {
    if (currentView() === 'game') layoutBoard();
  }

  /* ---------------- 走子交互 ---------------- */
  function clearSel() {
    if (sel !== null) { sel = null; selTargets = []; render(); }
  }
  function select(i) {
    var G = Engine.state();
    if (!G) return;
    if (sel === i) { clearSel(); return; }
    sel = i;
    selTargets = [];
    /* 目标点始终计算（走子依赖）；是否画出由 showLegal 控制 */
    var ms = Engine.legalMoves(G, G.turn);
    for (var k = 0; k < ms.length; k++) if (ms[k].from === i) selTargets.push(ms[k].to);
    beep(700, 0.04, 'triangle', 0.03);
    render();
  }

  function onBoardClick(e) {
    var G = Engine.state();
    if (!G || G.over || thinking || !metrics) return;
    if (currentView() !== 'game') return;
    if (G.mode === 'ai' && G.turn !== G.humanSide) return;
    var x = e.offsetX, y = e.offsetY;
    if (typeof x !== 'number' || typeof y !== 'number') return;
    var M = metrics;
    var c = Math.round((x - M.m) / M.cell);
    var r = Math.round((y - M.m) / M.cell);
    if (r < 0 || r > 9 || c < 0 || c > 8) { clearSel(); return; }
    var px = M.m + c * M.cell, py = M.m + r * M.cell;
    if (Math.abs(x - px) > M.cell * 0.48 || Math.abs(y - py) > M.cell * 0.48) { clearSel(); return; }
    var i = r * 9 + c;
    var p = G.board[i];
    var side = G.turn;
    if (sel !== null) {
      if (selTargets.indexOf(i) >= 0) { doMove(sel, i); return; }
      if (p && Engine.sideOf(p) === side) { select(i); return; }
      clearSel();
      return;
    }
    if (p && Engine.sideOf(p) === side) select(i);
  }

  function doMove(from, to) {
    var G = Engine.state();
    if (!G || G.over) return;
    var res = Engine.move(G, from, to);
    if (!res.ok) { toast('该走法不合法'); return; }
    sel = null; selTargets = [];
    if (res.captured) beep(230, 0.1, 'square', 0.05);
    else beep(540, 0.06, 'triangle', 0.045);
    render();
    if (res.over) endGame();
    else if (res.check) { toast('将军！'); soundCheck(); }
  }

  /* ---------------- AI 调度 ---------------- */
  function aiDelay() {
    var base = App.S.aiSpeed === 'fast' ? 300 : App.S.aiSpeed === 'slow' ? 1000 : 600;
    return base + Math.random() * 200;
  }

  function ensureTurn() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    var G = Engine.state();
    var aiTurn = G && !G.over && G.mode === 'ai' && G.turn !== G.humanSide;
    if (!aiTurn || currentView() !== 'game') { thinking = false; return; }
    if (!thinking) { thinking = true; render(); return; }   /* 先渲染「思考中…」再排队 */
    aiTimer = setTimeout(runAI, aiDelay());
  }

  function runAI() {
    aiTimer = null;
    var G = Engine.state();
    if (!G || G.over || currentView() !== 'game') { thinking = false; return; }
    if (G.mode !== 'ai' || G.turn === G.humanSide) { thinking = false; render(); return; }
    var mv = null;
    try { mv = AI.chooseMove(G, G.cfg.difficulty); } catch (e) { mv = null; }
    var lms = Engine.legalMoves(G, G.turn);
    if (!lms.length) { thinking = false; render(); return; }
    var ok = false;
    if (mv) {
      for (var i = 0; i < lms.length; i++) {
        if (lms[i].from === mv.from && lms[i].to === mv.to) { ok = true; break; }
      }
    }
    if (!ok) mv = lms[Math.floor(Math.random() * lms.length)];
    thinking = false;
    doMove(mv.from, mv.to);
  }

  /* ---------------- 终局与统计 ---------------- */
  var REASON_TEXT = {
    checkmate: '将死 —— 被将军且无子可动，判负',
    stalemate: '困毙（无子可动）—— 未被将军但无子可动，判负',
    resign: '认输',
    repetition: '三次重复局面（含走棋方）—— 判和',
    draw120: '连续 120 个半回合无吃子、无兵卒移动 —— 判和',
    agree: '双方同意和棋'
  };

  function statLine() {
    var st = App.stats;
    return '<p class="hint mt">本地战绩：对局 ' + st.games + ' · AI 胜 ' + st.wins +
      ' · AI 负 ' + st.losses + ' · 和棋 ' + st.draws + ' · 双人 ' + st.pvp + '</p>';
  }

  function endGame() {
    var G = Engine.state();
    if (!G || !G.over || G.recorded) return;
    G.recorded = true;
    var st = App.stats;
    st.games++;
    if (G.mode === 'pvp') st.pvp++;
    else if (G.winner === null) st.draws++;
    else if (G.winner === G.humanSide) st.wins++;
    else st.losses++;
    App.saveStats();
    showResult();
  }

  function showResult() {
    var G = Engine.state();
    if (!G || !G.over) return;
    var reason = REASON_TEXT[G.reason] || G.reason || '对局结束';
    var title, body;
    if (G.winner) {
      var humanWin = G.mode === 'ai' && G.winner === G.humanSide;
      if (G.mode === 'pvp') title = '🏆 ' + sideName(G.winner) + '获胜！';
      else title = humanWin ? '🎉 你赢了！' : '💔 你输了';
      body = '<p class="muted">终局原因：' + reason + '</p>' + statLine();
      if (G.mode === 'pvp' || humanWin) winJingle();
      else loseTone();
    } else {
      title = '🤝 和棋';
      body = '<p class="muted">终局原因：' + reason + '</p>' + statLine();
      drawTone();
    }
    showModal(title, body, [
      { label: '再来一局', cls: 'primary', fn: restartGame },
      { label: '回首页', cls: 'ghost', fn: function () { nav(''); } }
    ]);
  }

  /* ---------------- 对局动作 ---------------- */
  function startGame() {
    var S = App.S;
    var side = S.side;
    if (side === 'random') side = Math.random() < 0.5 ? 'r' : 'b';
    Engine.newGame({
      mode: S.mode, difficulty: S.difficulty,
      humanSide: S.mode === 'pvp' ? null : side
    });
    sel = null; selTargets = [];
    stopTimers();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  function restartGame() {
    var G = Engine.state();
    var cfg = (G && G.cfg) ? JSON.parse(JSON.stringify(G.cfg)) : null;
    if (!cfg) { startGame(); return; }
    Engine.newGame(cfg);
    sel = null; selTargets = [];
    stopTimers();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  function doUndo() {
    var G = Engine.state();
    if (!G || G.over || !G.history.length) return;
    var popped = 0;
    if (G.mode === 'pvp') {
      Engine.undo(G); popped++;
    } else {
      var hasHuman = false;
      for (var i = 0; i < G.history.length; i++) if (G.history[i].side === G.humanSide) hasHuman = true;
      if (!hasHuman) { toast('还没有可悔的棋'); return; }
      do {
        Engine.undo(G); popped++;
      } while (G.history.length && G.turn !== G.humanSide);
    }
    sel = null; selTargets = [];
    stopTimers();
    beep(400, 0.08, 'triangle', 0.04);
    toast(popped > 1 ? '已悔棋（撤回 ' + popped + ' 手）' : '已悔棋');
    render();
  }

  function confirmRestart() {
    var G = Engine.state();
    if (G && G.history.length && !G.over) {
      showModal('重新开始', '<p class="muted">放弃当前对局并重新开一局？本局不计入战绩。</p>', [
        { label: '重新开始', cls: 'danger', fn: restartGame },
        { label: '继续对弈', cls: 'ghost', fn: function () {} }
      ]);
    } else {
      restartGame();
    }
  }

  function confirmResign() {
    var G = Engine.state();
    if (!G || G.over) return;
    var side = G.mode === 'pvp' ? G.turn : G.humanSide;
    showModal('认输', '<p class="muted">' + sideName(side) + '确认认输？本局将判负并计入战绩。</p>', [
      { label: '确认认输', cls: 'danger', fn: function () {
        Engine.resign(G, side);
        sel = null; selTargets = [];
        render();
        endGame();
      } },
      { label: '继续对弈', cls: 'ghost', fn: function () {} }
    ]);
  }

  function askDraw() {
    var G = Engine.state();
    if (!G || G.over) return;
    if (G.mode === 'pvp') {
      var other = G.turn === 'r' ? 'b' : 'r';
      showModal('求和', '<p class="muted">' + sideName(other) + '是否同意和棋？（双人对战需双方同意）</p>', [
        { label: '同意和棋', cls: 'primary', fn: function () {
          Engine.declareDraw(G, 'agree');
          sel = null; selTargets = [];
          render();
          endGame();
        } },
        { label: '拒绝，继续对弈', cls: 'ghost', fn: function () { toast('对方拒绝和棋，继续对弈'); } }
      ]);
    } else {
      /* 人机：AI 按局面评估决定是否同意 */
      var aiSide = Engine.enemy(G.humanSide);
      var score = AI.evaluate(G, aiSide);
      if (score < 200 || G.history.length > 150) {
        toast('AI 同意和棋');
        Engine.declareDraw(G, 'agree');
        sel = null; selTargets = [];
        render();
        endGame();
      } else {
        toast('AI 拒绝和棋：我方占优，继续下！');
        beep(300, 0.08, 'square', 0.03);
      }
    }
  }

  /* ---------------- 事件分发 ---------------- */
  function handleClick(e) {
    if (!e.target.closest) return;

    var navEl = e.target.closest('[data-nav]');
    if (navEl) { nav(navEl.getAttribute('data-nav')); return; }

    var segEl = e.target.closest('[data-seg]');
    if (segEl) {
      if (segEl.disabled) return;
      App.S[segEl.getAttribute('data-seg')] = segEl.getAttribute('data-val');
      App.saveSet();
      beep(600, 0.05, 'square', 0.03);
      render();
      return;
    }

    var modeEl = e.target.closest('[data-mode]');
    if (modeEl) {
      App.S.mode = modeEl.getAttribute('data-mode');
      App.saveSet();
      beep(600, 0.05, 'square', 0.03);
      render();
      return;
    }

    var togEl = e.target.closest('[data-toggle]');
    if (togEl) {
      var tk = togEl.getAttribute('data-toggle');
      App.S[tk] = !App.S[tk];
      App.saveSet();
      beep(600, 0.05, 'square', 0.03);
      render();
      return;
    }

    var actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    switch (actEl.getAttribute('data-act')) {
      case 'start-game': startGame(); break;
      case 'resume-game': nav('game'); break;
      case 'undo': doUndo(); break;
      case 'restart': confirmRestart(); break;
      case 'resign': confirmResign(); break;
      case 'draw': askDraw(); break;
      case 'clear-stats':
        showModal('清空战绩', '<p class="muted">确定清空全部本地战绩统计吗？此操作不可恢复。</p>', [
          { label: '清空', cls: 'danger', fn: function () { App.clearStats(); toast('战绩已清空'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      case 'reset-settings':
        showModal('恢复默认设置', '<p class="muted">将所有设置项恢复为出厂默认值（不影响战绩）。</p>', [
          { label: '恢复', cls: 'primary', fn: function () { App.resetSettings(); toast('已恢复默认设置'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      case 'export-stats': {
        var txt = JSON.stringify(App.stats, null, 2);
        try {
          navigator.clipboard.writeText(txt);
          toast('战绩 JSON 已复制到剪贴板');
        } catch (err) { toast('复制失败：' + err.message); }
        break;
      }
    }
  }

  function handleKey(e) {
    if (!modalOpen()) return;
    if (e.key === 'Enter') {
      var primary = $('modalBtns').querySelector('button.primary') ||
                    $('modalBtns').querySelector('button.danger');
      if (primary) { primary.click(); e.preventDefault(); }
    }
  }

  /* 设置页滑杆等 data-set 控件：数值化 + 钳制 + 回显百分比 */
  function handleInput(e) {
    if (!e.target.closest) return;
    var el = e.target.closest('[data-set]');
    if (!el) return;
    var key = el.getAttribute('data-set');
    var val = el.value;
    if (el.type === 'range' || el.type === 'number') {
      val = Number(val);
      if (isNaN(val)) return;
      if (key === 'boardWide') val = Math.max(40, Math.min(100, Math.round(val / 5) * 5));
      else val = Math.max(1, Math.round(val));
    }
    App.S[key] = val;
    App.saveSet();
    if (el.type === 'range') {
      var live = $('v-' + key);
      if (live) live.textContent = val + '%';
    }
  }

  function bind() {
    document.addEventListener('click', handleClick);
    document.addEventListener('input', handleInput);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', onResize);
  }

  return {
    render: render, bind: bind, toast: toast, nav: nav, beep: beep,
    showModal: showModal, closeModal: closeModal, esc: esc, fmt: fmt,
    startGame: startGame, MODES: MODES
  };
})();
