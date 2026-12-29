/* ============ 贪吃蛇 · 界面层（视图 / 路由 / Canvas 棋盘） ============ */
var UI = (function () {
  'use strict';

  var app = null;
  var loopTimer = null;
  var resizeTimer = null;
  var bSize = 400, bDpr = 1;

  var SPEED_MS = { slow: 200, normal: 140, fast: 90 };
  var DIFF_NAMES = { easy: '轻松', normal: '普通', hard: '老手' };
  var SPEED_NAMES = { slow: '慢', normal: '中', fast: '快' };
  var OVER_NAMES = {
    wall: '撞到边界', self: '撞到自己', opponent: '撞到对方蛇身',
    head: '双蛇迎头相撞', full: '棋盘已填满', quit: '主动结束', resign: '主动认输'
  };

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(n) { return Number(n).toLocaleString('zh-CN'); }
  function $(id) { return document.getElementById(id); }

  var toastTimer = null;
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
  function winJingle() {
    beep(523, 0.1, 'triangle', 0.05);
    setTimeout(function () { beep(659, 0.1, 'triangle', 0.05); }, 90);
    setTimeout(function () { beep(784, 0.18, 'triangle', 0.05); }, 180);
  }
  function loseTone() {
    beep(392, 0.14, 'triangle', 0.045);
    setTimeout(function () { beep(311, 0.16, 'triangle', 0.045); }, 130);
    setTimeout(function () { beep(233, 0.24, 'triangle', 0.045); }, 270);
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
      if (!G) { nav(''); v = 'menu'; }
    } else {
      stopLoop();
    }
    if (v === 'menu') app.innerHTML = viewMenu();
    else if (v === 'settings') app.innerHTML = viewSettings();
    else if (v === 'about') app.innerHTML = viewAbout();
    else app.innerHTML = viewGame();
    afterRender(v);
  }

  function afterRender(v) {
    if (v !== 'game') return;
    setupCanvas();
    draw();
    var G = Engine.state();
    if (G && G.phase === 'playing') startLoop();
    else if (G && G.phase === 'over' && !modalOpen()) endOfGame();
  }

  /* ---------------- 顶栏 / 公共片段 ---------------- */
  function logoMark() { return '<span class="logo"><span class="snake-icon mini"></span></span>'; }
  function topbar(title, sub, actsHTML, homeBtn) {
    return '<header class="topbar">' +
      '<div class="brand">' +
      (homeBtn ? '<button class="btn ghost" data-nav="">← 首页</button>' : logoMark()) +
      '<div><h1>' + title + '</h1><div class="sub">' + sub + '</div></div></div>' +
      '<div class="topbar-acts">' + (actsHTML || '') + '</div></header>';
  }
  function stat(v, k, cls) {
    return '<div class="stat"><div class="v ' + (cls || '') + '">' + v + '</div><div class="k">' + k + '</div></div>';
  }
  function field(label, control, hint) {
    return '<div class="field"><label>' + label + '</label>' + control +
      (hint ? '<div class="fhint">' + hint + '</div>' : '') + '</div>';
  }
  function seg(key, opts, cur, disabled) {
    return opts.map(function (o) {
      return '<button class="btn' + (cur === o[0] ? ' on' : '') + '"' +
        (disabled ? ' disabled' : '') +
        ' data-seg="' + key + '" data-val="' + o[0] + '">' + o[1] + '</button>';
    }).join('');
  }
  function switchRow(key, title, desc, on) {
    return '<div class="switch-row"><div><div class="sr-t">' + title + '</div>' +
      '<div class="sr-d">' + desc + '</div></div>' +
      '<div class="switch' + (on ? ' on' : '') + '" data-toggle="' + key + '"></div></div>';
  }
  function rangeRow(key, min, max, step, val, label) {
    return '<div class="range-row">' +
      '<input type="range" min="' + min + '" max="' + max + '" step="' + step +
      '" value="' + val + '" data-set="' + key + '">' +
      '<b id="v-' + key + '">' + label + '</b></div>';
  }
  function statHTML() {
    var st = App.stats;
    return '<div class="stat-grid">' +
      stat(fmt(st.games), '对局总数') +
      stat(fmt(st.best || 0), '最高分', 'gold-t') +
      stat(fmt(st.wins || 0), 'AI 胜') +
      stat(fmt(st.losses || 0), 'AI 负') +
      stat(fmt(st.draws || 0), '平局') +
      '</div>';
  }
  function startFields(S) {
    return '<div class="form-grid">' +
      field('方格数量（' + S.grid + '×' + S.grid + '）',
        rangeRow('grid', 10, 30, 2, S.grid, S.grid + '×' + S.grid),
        '棋盘边长，10–30 格；格子越多地图越开阔') +
      field('苹果掉落概率（' + S.appleChance + '%）',
        rangeRow('appleChance', 0, 100, 5, S.appleChance, S.appleChance + '%'),
        '吃到苹果后额外再刷一个的概率；0% 为经典单苹果，同屏最多 5 个') +
      field('移动速度',
        '<div class="seg">' + seg('speed', [['slow', '慢'], ['normal', '中'], ['fast', '快']], S.speed) + '</div>',
        '节拍间隔：慢 200ms / 中 140ms / 快 90ms') +
      field('AI 难度',
        '<div class="seg">' + seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], S.difficulty, !S.aiBattle) + '</div>',
        S.aiBattle ? '双蛇抢食时生效：轻松会走神，老手会预判与自保' : '未开启 AI 对战，此项暂不生效') +
      '</div>';
  }

  /* ---------------- 首页（开始菜单） ---------------- */
  function viewMenu() {
    var S = App.S;
    var modeDefs = [
      ['0', '单人经典', '独自吃苹果、刷新最高分：撞墙或撞到自己即结束。'],
      ['1', 'AI 对战', '双蛇同场抢苹果：AI 会寻路抢食与躲避，撞到对方蛇身就出局。']
    ];
    var modeCards = modeDefs.map(function (m) {
      var on = (S.aiBattle ? '1' : '0') === m[0];
      return '<div class="mode-card' + (on ? ' on' : '') + '" data-ai="' + m[0] + '">' +
        '<div class="mname">' + m[1] + '</div>' +
        '<div class="mdesc">' + m[2] + '</div></div>';
    }).join('');

    return topbar('贪吃蛇', '小严23 · 单人 / AI 对战 · V0.1.0',
      '<button class="btn ghost" data-nav="settings">⚙ 设置</button>' +
      '<button class="btn ghost" data-nav="about">ⓘ 关于</button>', false) +
      '<div class="wrap narrow">' +
      '<div class="menu-hero"><div class="logo-big">' +
      '<span class="snake-icon big"></span></div>' +
      '<h1>贪吃蛇</h1><div class="sub">纯本地运行 · 不联网 · 数据只存在你的浏览器里</div></div>' +

      '<section class="panel"><h2>选择模式</h2>' +
      '<div class="mode-grid">' + modeCards + '</div></section>' +

      '<section class="panel"><h2>开局设置 <span class="dim">（会记住为默认值）</span></h2>' +
      startFields(S) +
      '<div class="mt">' + resumeBtn() +
      '<button class="btn primary big" data-act="start-game">▶ 开始游戏</button></div>' +
      '</section>' +

      '<section class="panel"><h2>我的战绩 <span class="dim">（本地存档）</span></h2>' + statHTML() + '</section>' +

      '<footer class="foot">数据仅保存在本机浏览器 localStorage，不会上传。' +
      ' · <a class="foot-link" href="#/about">关于与更新日志</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  function resumeBtn() {
    var G = Engine.state();
    if (!G || (G.phase !== 'playing' && G.phase !== 'paused')) return '';
    var modeName = G.cfg.aiBattle ? 'AI 对战' : '单人经典';
    return '<button class="btn good big" data-act="resume-game" style="margin-right:10px">' +
      '▶ 继续对局（' + modeName + ' · 得分 ' + (Engine.snakeById('player') ? Engine.snakeById('player').score : 0) + '）</button>';
  }

  /* ---------------- 关于页 ---------------- */
  var CHANGELOG = [
    {
      v: 'V0.1.0', date: '2026-12-29', cur: true, items: [
        '首个版本：方格地图贪吃蛇，方向键 / WASD 操控，手机端支持滑动与屏幕方向键',
        '进阶设置：方格数量 10×10–30×30、苹果掉落概率（吃到后额外掉落同屏苹果，最多 5 个）、移动速度三档',
        'AI 对战：可开启双蛇同场抢食，AI 按轻松 / 普通 / 老手三档寻路抢苹果、躲避障碍与预判对手',
        '完整界面：开始菜单、设置页、关于与更新日志，沿用小严23 小游戏统一深色 UI',
        '对局功能：暂停 / 继续、重新开始、结束本局、Canvas 棋盘绘制、事件记录与终局结算弹窗',
        '本地战绩：对局总数、最高分、AI 胜负与平局统计，支持导出与清空；数据只存浏览器'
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

    return topbar('关于', '贪吃蛇 · 更新日志', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>关于</h2>' +
      '<p class="muted">一个纯本地运行的贪吃蛇网页：经典吃苹果长大，加上方格数量、苹果掉落概率与双蛇 AI 抢食等进阶设置。' +
      '纯本地运行、不联网、数据只存浏览器——不上传任何数据。</p>' +
      '<div class="row wrap mt" style="gap:16px">' +
      '<span class="hint">版本 <b class="gold-t">V0.1.0</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：单机 / AI 对战 · 纯本地存档</span>' +
      '</div></section>' +
      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +
      '<section class="panel"><h2>更新日志 <span class="dim">当前版本 V0.1.0（0.x 为公测阶段）</span></h2>' +
      '<div class="log">' + log + '</div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 设置页 ---------------- */
  function viewSettings() {
    var S = App.S, st = App.stats;
    return topbar('设置', '所有选项即时保存到本机', '', true) +
      '<div class="wrap narrow">' +

      '<section class="panel"><h2>开局默认参数 <span class="dim">（开始菜单同款，改这里也一样）</span></h2>' +
      switchRow('aiBattle', 'AI 对战（双蛇抢食）', '开启后场上多一条 AI 蛇，与你同场抢苹果、互撞判负', S.aiBattle) +
      '<div class="mt">' + startFields(S) + '</div>' +
      '</section>' +

      '<section class="panel"><h2>对局体验</h2>' +
      '<div class="switch-row"><div><div class="sr-t">棋盘大小</div>' +
      '<div class="sr-d">棋盘占屏幕的宽度：40 = 小盘 → 100 = 铺满（默认）</div></div>' +
      '<div class="row" style="flex:none;gap:8px">' +
      '<input type="range" min="40" max="100" step="5" value="' + S.boardWide + '" data-set="boardWide" style="width:150px;accent-color:var(--gold)">' +
      '<b id="v-boardWide" style="min-width:46px;text-align:right;font-family:var(--mono)">' + S.boardWide + '%</b></div></div>' +
      switchRow('showGrid', '显示网格线', '棋盘上的方格辅助线', S.showGrid) +
      switchRow('sound', '音效', '吃到苹果提示音、碰撞与胜负小旋律', S.sound) +
      '</section>' +

      '<section class="panel"><h2>数据 <span class="dim">（仅存在本机浏览器）</span></h2>' +
      statHTML() +
      '<div class="row wrap mt">' +
      '<button class="btn danger" data-act="clear-stats">清空战绩</button>' +
      '<button class="btn" data-act="reset-settings">恢复默认设置</button>' +
      '<button class="btn ghost" data-act="export-stats">导出战绩（复制）</button>' +
      '</div></section>' +

      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 对局页 ---------------- */
  function statusHTML(G) {
    var chips = [
      G.cfg.aiBattle ? 'AI 对战 · ' + (DIFF_NAMES[G.cfg.difficulty] || '普通') : '单人经典',
      '方格 ' + G.cfg.grid + '×' + G.cfg.grid,
      '苹果概率 ' + G.cfg.appleChance + '%'
    ];
    var pl = Engine.snakeById('player');
    var ai = Engine.snakeById('ai');
    chips.push('得分 ' + (pl ? pl.score : 0) + ' · 长度 ' + (pl ? pl.body.length : 0));
    if (ai) chips.push('AI 得分 ' + ai.score);

    var turnTxt;
    if (G.phase === 'paused') turnTxt = '⏸ 已暂停';
    else if (G.phase === 'over') {
      turnTxt = G.cfg.aiBattle
        ? (G.winner === 'player' ? '🎉 你赢了' : G.winner === 'ai' ? '😵 AI 获胜' : '🤝 平局')
        : '本局结束 · ' + (OVER_NAMES[G.overBy] || '游戏结束');
    } else turnTxt = '进行中 · 方向键 / WASD 控制';

    return '<div class="statusbar" id="gameStatus">' +
      chips.map(function (c) { return '<span class="chip">' + esc(c) + '</span>'; }).join('') +
      '<span class="chip turn">' + esc(turnTxt) + '</span></div>';
  }

  function infoHTML(G) {
    var pl = Engine.snakeById('player');
    var ai = Engine.snakeById('ai');
    return '<div class="info-rows">' +
      '<div class="irow"><span>模式</span><b>' + (G.cfg.aiBattle ? 'AI 对战' : '单人经典') + '</b></div>' +
      (G.cfg.aiBattle ? '<div class="irow"><span>AI 难度</span><b>' + (DIFF_NAMES[G.cfg.difficulty] || '普通') + '</b></div>' : '') +
      '<div class="irow"><span>方格数量</span><b>' + G.cfg.grid + '×' + G.cfg.grid + '</b></div>' +
      '<div class="irow"><span>苹果掉落概率</span><b>' + G.cfg.appleChance + '%</b></div>' +
      '<div class="irow"><span>移动速度</span><b>' + (SPEED_NAMES[G.cfg.speed] || '中') + '</b></div>' +
      '<div class="irow"><span>你的得分 / 长度</span><b>' + (pl ? pl.score : 0) + ' / ' + (pl ? pl.body.length : 0) + '</b></div>' +
      (ai ? '<div class="irow"><span>AI 得分 / 长度</span><b>' + ai.score + ' / ' + ai.body.length + '</b></div>' : '') +
      '<div class="irow"><span>场上苹果</span><b>' + G.apples.length + ' / ' + Engine.MAX_APPLES + '</b></div>' +
      '</div>';
  }

  function eventsHTML(G) {
    if (!G.logs.length) return '<div class="hint">还没有事件。</div>';
    return G.logs.slice().reverse().map(function (e, i) {
      return '<div class="ev' + (i === 0 && e.hl ? ' hl' : '') + '">' +
        '<span class="evn">' + e.t + '.</span>' +
        '<span class="evt">' + esc(e.text) + '</span></div>';
    }).join('');
  }

  function viewGame() {
    var G = Engine.state();
    var acts =
      '<button class="btn ghost" data-nav="settings">⚙</button>' +
      '<button class="btn ghost" data-nav="about">ⓘ</button>';

    var bar = '<div class="actionbar">' +
      '<div class="act-btns">' +
      '<button class="btn primary" id="btnPause" data-act="pause">' + (G.phase === 'paused' ? '▶ 继续' : '⏸ 暂停') + '</button>' +
      '<button class="btn" data-act="restart">↻ 重新开始</button>' +
      '<button class="btn danger" data-act="quit"' + (G.phase === 'over' ? ' disabled' : '') + '>结束本局</button>' +
      '</div>' +
      '<div class="act-hint">方向键 / WASD 转向，空格暂停；手机滑动或按下方方向键。</div>' +
      '<div class="dpad">' +
      '<button class="btn up" data-dir="up">↑</button>' +
      '<button class="btn left" data-dir="left">←</button>' +
      '<button class="btn down" data-dir="down">↓</button>' +
      '<button class="btn right" data-dir="right">→</button>' +
      '</div></div>';

    return topbar('贪吃蛇', (G.cfg.aiBattle ? 'AI 对战' : '单人经典') + ' · ' +
      G.cfg.grid + '×' + G.cfg.grid, acts, true) +
      '<div class="game-main">' +
      '<div class="board-col">' +
      statusHTML(G) +
      '<div class="board-wrap" id="boardWrap"><canvas id="board"></canvas></div>' +
      bar +
      '</div>' +
      '<div class="side-col">' +
      '<div class="panel mini-panel"><h2>对局信息</h2><div id="hudInfo">' + infoHTML(G) + '</div></div>' +
      '<div class="logbox"><div class="lt">本局事件</div>' +
      '<div class="llist" id="eventLog">' + eventsHTML(G) + '</div></div>' +
      '</div>' +
      '</div>';
  }

  function refreshHUD(G) {
    var st = $('gameStatus'), inf = $('hudInfo'), ev = $('eventLog'), btn = $('btnPause');
    if (st) st.outerHTML = statusHTML(G);
    if (inf) inf.innerHTML = infoHTML(G);
    if (ev) ev.innerHTML = eventsHTML(G);
    if (btn) btn.textContent = G.phase === 'paused' ? '▶ 继续' : '⏸ 暂停';
  }

  /* ---------------- Canvas 棋盘 ---------------- */
  function boardSize() {
    var wrap = $('boardWrap');
    var avail = wrap ? wrap.clientWidth : 400;
    if (!avail) avail = 400;
    var mobile = window.innerWidth <= 900;
    var wide = App.S.boardWide;
    if (!(wide >= 40 && wide <= 100)) wide = 100;
    var maxW = mobile ? avail : Math.min(avail, 680);
    var tb = document.querySelector('.topbar');
    var sb = document.querySelector('.statusbar');
    var ab = document.querySelector('.actionbar');
    var used = (tb ? tb.offsetHeight : 56) + (sb ? sb.offsetHeight : 40) +
      (ab ? ab.offsetHeight : 96) + (mobile ? 34 : 46);
    var maxH = window.innerHeight - used;
    if (maxH < 220) maxH = 220;
    var size = Math.min(maxW, maxH) * (wide / 100);
    return Math.max(200, Math.floor(size));
  }

  function setupCanvas() {
    var cv = $('board');
    if (!cv) return;
    var size = boardSize();
    var dpr = window.devicePixelRatio || 1;
    cv.style.width = size + 'px';
    cv.style.height = size + 'px';
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);
    bSize = size; bDpr = dpr;
    if (!cv._bound) {
      cv._bound = true;
      var sx = 0, sy = 0;
      cv.addEventListener('touchstart', function (e) {
        if (e.touches && e.touches.length) {
          sx = e.touches[0].clientX; sy = e.touches[0].clientY;
        }
      }, { passive: true });
      cv.addEventListener('touchend', function (e) {
        var t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        var dx = t.clientX - sx, dy = t.clientY - sy;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
        e.preventDefault();
        if (Math.abs(dx) > Math.abs(dy)) setPlayerDir(dx > 0 ? 1 : -1, 0);
        else setPlayerDir(0, dy > 0 ? 1 : -1);
      }, { passive: false });
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawSnake(ctx, snake, cell) {
    var body = snake.body;
    var isAI = snake.id === 'ai';
    for (var i = body.length - 1; i >= 0; i--) {
      var p = body[i];
      if (p.x < 0 || p.y < 0) continue;
      var inset = cell * (i === 0 ? 0.06 : 0.10);
      var x = p.x * cell + inset, y = p.y * cell + inset;
      var w = cell - inset * 2;
      var rad = cell * (i === 0 ? 0.28 : 0.24);
      var grad = ctx.createLinearGradient(x, y, x + w, y + w);
      if (isAI) {
        grad.addColorStop(0, '#f5b662');
        grad.addColorStop(1, '#d97732');
      } else {
        grad.addColorStop(0, '#78e396');
        grad.addColorStop(1, '#34a853');
      }
      ctx.save();
      ctx.globalAlpha = i === body.length - 1 ? 0.78 : 1;
      ctx.fillStyle = grad;
      ctx.shadowColor = isAI ? 'rgba(217,119,50,.35)' : 'rgba(52,168,83,.35)';
      ctx.shadowBlur = cell * 0.18;
      roundRect(ctx, x, y, w, w, rad);
      ctx.fill();
      ctx.restore();
      if (i === 0) drawEyes(ctx, p, snake.dir || { x: 1, y: 0 }, cell);
    }
    /* 撞击点标记 */
    if (!snake.alive && snake.crash && snake.crash.x >= 0 && snake.crash.y >= 0 &&
        snake.crash.x < G_size() && snake.crash.y < G_size()) {
      var cx = snake.crash.x * cell, cy = snake.crash.y * cell;
      ctx.save();
      ctx.strokeStyle = 'rgba(229,83,75,.9)';
      ctx.lineWidth = Math.max(2, cell * 0.09);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + cell * 0.3, cy + cell * 0.3); ctx.lineTo(cx + cell * 0.7, cy + cell * 0.7);
      ctx.moveTo(cx + cell * 0.7, cy + cell * 0.3); ctx.lineTo(cx + cell * 0.3, cy + cell * 0.7);
      ctx.stroke();
      ctx.restore();
    }
  }

  function G_size() { var g = Engine.state(); return g ? g.cfg.grid : 20; }

  function drawEyes(ctx, p, dir, cell) {
    var cx = (p.x + 0.5) * cell, cy = (p.y + 0.5) * cell;
    var fwd = cell * 0.16, side = cell * 0.15, r = Math.max(1.5, cell * 0.075);
    var ex = cx + dir.x * fwd, ey = cy + dir.y * fwd;
    var ax = -dir.y, ay = dir.x;
    ctx.fillStyle = '#102016';
    [[ex + ax * side, ey + ay * side], [ex - ax * side, ey - ay * side]].forEach(function (e) {
      ctx.beginPath(); ctx.arc(e[0], e[1], r, 0, Math.PI * 2); ctx.fill();
    });
  }

  function drawApple(ctx, a, cell) {
    var cx = (a.x + 0.5) * cell, cy = (a.y + 0.55) * cell;
    var r = cell * 0.32;
    ctx.save();
    ctx.shadowColor = 'rgba(229,83,75,.55)';
    ctx.shadowBlur = cell * 0.28;
    var g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r * 1.1);
    g.addColorStop(0, '#ff8b7a');
    g.addColorStop(0.5, '#e5534b');
    g.addColorStop(1, '#a82824');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    /* 果柄与叶 */
    ctx.strokeStyle = '#7a4a24';
    ctx.lineWidth = Math.max(1, cell * 0.05);
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.85); ctx.lineTo(cx + cell * 0.05, cy - r * 1.3);
    ctx.stroke();
    ctx.fillStyle = '#6fd07a';
    ctx.beginPath();
    ctx.ellipse(cx + cell * 0.14, cy - r * 1.18, cell * 0.11, cell * 0.055, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function draw() {
    var cv = $('board');
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var G = Engine.state();
    if (!G) return;
    var size = bSize, N = G.cfg.grid, cell = size / N;

    ctx.setTransform(bDpr, 0, 0, bDpr, 0, 0);
    var bg = ctx.createLinearGradient(0, 0, size, size);
    bg.addColorStop(0, '#121e1c');
    bg.addColorStop(1, '#0d1518');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    if (App.S.showGrid) {
      ctx.strokeStyle = 'rgba(126,170,148,.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var i = 1; i < N; i++) {
        var p = Math.round(i * cell) + 0.5;
        ctx.moveTo(p, 0); ctx.lineTo(p, size);
        ctx.moveTo(0, p); ctx.lineTo(size, p);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(126,170,148,.24)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, size - 1.5, size - 1.5);

    G.apples.forEach(function (a) { drawApple(ctx, a, cell); });
    G.snakes.forEach(function (s) { drawSnake(ctx, s, cell); });

    if (G.phase === 'paused' || G.phase === 'over') {
      ctx.fillStyle = 'rgba(8,12,16,.45)';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#e6edf3';
      ctx.font = '700 ' + Math.max(16, Math.round(size * 0.055)) + 'px system-ui, "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(G.phase === 'paused' ? '已暂停' : '本局结束', size / 2, size / 2);
    }
  }

  /* ---------------- 游戏循环与操作 ---------------- */
  function stopLoop() {
    if (loopTimer) { clearInterval(loopTimer); loopTimer = null; }
  }
  function startLoop() {
    stopLoop();
    var G = Engine.state();
    if (!G || G.phase !== 'playing' || currentView() !== 'game') return;
    loopTimer = setInterval(tick, SPEED_MS[G.cfg.speed] || 140);
  }

  function tick() {
    var G = Engine.state();
    if (!G || G.phase !== 'playing' || currentView() !== 'game') { stopLoop(); return; }
    var aiS = Engine.snakeById('ai');
    if (aiS && aiS.alive) {
      var d = AI.chooseDir(G, aiS, G.cfg.difficulty);
      if (d) Engine.setDir('ai', d.x, d.y);
    }
    var ev = Engine.step();
    if (ev && ev.eaten) beep(700, 0.06, 'triangle', 0.045);
    if (ev && ev.deaths.length) beep(220, 0.2, 'sawtooth', 0.045);
    refreshHUD(G);
    draw();
    if (G.phase === 'over') {
      stopLoop();
      if (!modalOpen()) endOfGame();
    }
  }

  function setPlayerDir(dx, dy) {
    var G = Engine.state();
    if (!G || G.phase !== 'playing' || currentView() !== 'game') return;
    if (Engine.setDir('player', dx, dy)) beep(460, 0.03, 'square', 0.018);
  }

  function togglePause() {
    var G = Engine.state();
    if (!G || G.phase === 'over') return;
    if (G.phase === 'playing') { Engine.setPhase('paused'); stopLoop(); beep(330, 0.07, 'triangle', 0.04); }
    else { Engine.setPhase('playing'); startLoop(); beep(560, 0.07, 'triangle', 0.04); }
    render();
  }

  /* ---------------- 终局结算 ---------------- */
  function endOfGame() {
    var G = Engine.state();
    if (!G || G.phase !== 'over') return;
    if (!G.recorded) {
      G.recorded = true;
      App.recordGame(G);
      var pl = Engine.snakeById('player');
      var won = G.cfg.aiBattle && G.winner === 'player';
      if (won) winJingle(); else loseTone();
    }
    if (modalOpen()) return;
    var pl2 = Engine.snakeById('player');
    var ai2 = Engine.snakeById('ai');
    var title, body;
    if (G.cfg.aiBattle) {
      title = G.winner === 'player' ? '🎉 你赢了！'
        : G.winner === 'ai' ? '😵 AI 获胜' : '🤝 平局';
    } else title = '本局结束';

    body = '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">' +
      stat(pl2 ? pl2.score : 0, '你的得分', 'gold-t') +
      stat(pl2 ? pl2.body.length : 0, '最终长度') +
      (G.cfg.aiBattle ? stat(ai2 ? ai2.score : 0, 'AI 得分') : stat('单人', '模式')) +
      '</div>' +
      '<p class="hint mt">结束原因：' + esc(OVER_NAMES[G.overBy] || G.overBy) +
      (G.cfg.aiBattle ? (G.winner === 'player' ? '，本局记 1 胜。' : G.winner === 'ai' ? '，本局记 1 负。' : '，本局记 1 平。') : '，已更新最高分统计。') +
      '</p>';

    showModal(title, body, [
      { label: '再来一局', cls: 'primary', fn: restartGame },
      { label: '回首页', cls: 'ghost', fn: function () { nav(''); } }
    ]);
  }

  /* ---------------- 开局 / 重开 ---------------- */
  function startGame() {
    var S = App.S;
    stopLoop();
    Engine.newGame({
      grid: S.grid, appleChance: S.appleChance, aiBattle: S.aiBattle,
      difficulty: S.difficulty, speed: S.speed
    });
    if (currentView() !== 'game') nav('game');
    else render();
  }
  function restartGame() {
    var G = Engine.state();
    stopLoop();
    Engine.newGame(G && G.cfg ? G.cfg : App.S);
    if (currentView() !== 'game') nav('game');
    else render();
  }

  /* ---------------- 交互分发 ---------------- */
  function handleClick(e) {
    var navEl = e.target.closest('[data-nav]');
    if (navEl) { nav(navEl.getAttribute('data-nav')); return; }

    var aiEl = e.target.closest('[data-ai]');
    if (aiEl) {
      App.S.aiBattle = aiEl.getAttribute('data-ai') === '1';
      App.saveSet();
      beep(600, 0.05, 'square', 0.03);
      render();
      return;
    }

    var segEl = e.target.closest('[data-seg]');
    if (segEl) {
      if (segEl.disabled) return;
      var key = segEl.getAttribute('data-seg'), val = segEl.getAttribute('data-val');
      App.S[key] = val;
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

    var dirEl = e.target.closest('[data-dir]');
    if (dirEl) {
      var d = Engine.DIRS[dirEl.getAttribute('data-dir')];
      if (d) setPlayerDir(d.x, d.y);
      return;
    }

    var actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    switch (actEl.getAttribute('data-act')) {
      case 'start-game': startGame(); break;
      case 'resume-game': nav('game'); break;
      case 'pause': togglePause(); break;
      case 'restart': {
        var G0 = Engine.state();
        if (G0 && G0.phase === 'playing' && G0.tick > 0) {
          showModal('重新开始', '<p class="muted">当前对局正在进行，确定放弃并重新开局吗？</p>', [
            { label: '重新开局', cls: 'primary', fn: restartGame },
            { label: '继续玩', cls: 'ghost', fn: function () {} }
          ]);
        } else restartGame();
        break;
      }
      case 'quit': {
        var G1 = Engine.state();
        if (!G1 || G1.phase === 'over') break;
        showModal('结束本局', '<p class="muted">确定结束当前对局吗？' +
          (G1.cfg.aiBattle ? '本局将判 AI 获胜并计入战绩。' : '本局将计入战绩并结算最高分。') + '</p>', [
          { label: '确认结束', cls: 'danger', fn: function () {
            stopLoop();
            Engine.end('resign');
            render();
          } },
          { label: '继续玩', cls: 'ghost', fn: function () {} }
        ]);
        break;
      }
      case 'leave': stopLoop(); nav(''); break;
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
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt);
            toast('战绩 JSON 已复制到剪贴板');
          } else toast('复制失败：浏览器不支持剪贴板');
        } catch (err) { toast('复制失败：' + err.message); }
        break;
      }
    }
  }

  function handleInput(e) {
    if (!e.target.closest) return;
    var el = e.target.closest('[data-set]');
    if (!el) return;
    var key = el.getAttribute('data-set');
    var val = Number(el.value);
    if (isNaN(val)) return;
    if (key === 'grid') val = Math.max(10, Math.min(30, Math.round((val - 10) / 2) * 2 + 10));
    else if (key === 'appleChance') val = Math.max(0, Math.min(100, Math.round(val / 5) * 5));
    else if (key === 'boardWide') val = Math.max(40, Math.min(100, Math.round(val / 5) * 5));
    else val = Math.max(1, Math.round(val));
    App.S[key] = val;
    App.saveSet();
    var live = $('v-' + key);
    if (live) live.textContent = key === 'grid' ? (val + '×' + val) : key === 'boardWide' ? (val + '%') : (val + '%');
    /* 同步同页另一处标签（设置页 / 开始菜单的字段标题） */
    var labels = document.querySelectorAll('.field > label');
    for (var i = 0; i < labels.length; i++) {
      if (labels[i].textContent.indexOf(key === 'grid' ? '方格数量' : '苹果掉落概率') === 0) {
        labels[i].textContent = key === 'grid'
          ? '方格数量（' + val + '×' + val + '）'
          : '苹果掉落概率（' + val + '%）';
      }
    }
  }

  function handleKey(e) {
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (modalOpen()) {
      if (e.key === 'Enter') {
        var primary = $('modalBtns').querySelector('button.primary') ||
                      $('modalBtns').querySelector('button.danger');
        if (primary) { primary.click(); e.preventDefault(); }
      }
      return;
    }
    if (currentView() !== 'game') return;
    var G = Engine.state();
    if (!G || G.phase === 'over') return;
    var k = e.key.toLowerCase();
    var d = null;
    if (k === 'arrowup' || k === 'w') d = Engine.DIRS.up;
    else if (k === 'arrowdown' || k === 's') d = Engine.DIRS.down;
    else if (k === 'arrowleft' || k === 'a') d = Engine.DIRS.left;
    else if (k === 'arrowright' || k === 'd') d = Engine.DIRS.right;
    if (d) { e.preventDefault(); setPlayerDir(d.x, d.y); return; }
    if (k === ' ' || e.code === 'Space') { e.preventDefault(); togglePause(); }
  }

  function onResize() {
    if (currentView() !== 'game') return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = null;
      if (currentView() !== 'game') return;
      setupCanvas();
      draw();
    }, 120);
  }

  function bind() {
    document.addEventListener('click', handleClick);
    document.addEventListener('input', handleInput);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', onResize);
  }

  return {
    render: render, bind: bind, nav: nav, toast: toast,
    beep: beep, winJingle: winJingle,
    showModal: showModal, closeModal: closeModal, modalOpen: modalOpen,
    esc: esc, fmt: fmt
  };
})();
