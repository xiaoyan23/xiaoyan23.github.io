/* ============ 五子棋 · 界面层（视图 / 路由 / Canvas 棋盘） ============ */
var UI = (function () {
  'use strict';

  var app = null;
  var aiTimer = null;
  var hover = null;            /* 悬停点 {x,y} */
  var modalOkFn = null, modalCancelFn = null;
  var resizeTimer = null;

  /* 棋盘几何（setupCanvas 时计算，供命中检测使用） */
  var bSize = 400, bDpr = 1, bPad = 20, bCell = 26;

  var COLS = 'ABCDEFGHIJKLMNO';
  var N = 15;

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
    modalOkFn = null; modalCancelFn = null;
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
  function closeModal() {
    $('modalMask').hidden = true;
    modalOkFn = null; modalCancelFn = null;
  }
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
    applyTheme();
    var v = currentView();
    if (v === 'game') {
      var G = Engine.state();
      if (!G) { nav(''); v = 'menu'; }
    } else {
      stopAI();
      hover = null;
    }
    if (v === 'menu') app.innerHTML = viewMenu();
    else if (v === 'settings') app.innerHTML = viewSettings();
    else if (v === 'about') app.innerHTML = viewAbout();
    else app.innerHTML = viewGame();
    afterRender(v);
  }

  function afterRender(v) {
    if (v === 'game') {
      var ll = $('moveList');
      if (ll) ll.scrollTop = ll.scrollHeight;
      setupCanvas();
      draw();
      var G = Engine.state();
      if (G && G.phase === 'over') {
        if (!modalOpen()) endOfGame();     /* 手动跳回终局页时补弹结算 */
      } else {
        ensureAI();
      }
    }
  }

  /* ---------------- 顶栏 / 公共片段 ---------------- */
  function logoMark() {
    return '<span class="logo"><span class="stone mini b"></span><span class="stone mini w"></span></span>';
  }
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

  var DIFF_NAMES = { easy: '轻松', normal: '普通', hard: '老手' };

  /* 界面配色（6 套低饱和色系；实际色值在 css/style.css 的 html[data-theme=…] 里，这里只管名字与预览色块） */
  var THEMES = [
    ['amber',   '暖木琥珀', '#12161d', '#d7a061', '#e0a458'],
    ['celadon', '青瓷雾蓝', '#10161a', '#b4c2c6', '#86a8b8'],
    ['moss',    '苔绿',     '#111610', '#b4b396', '#9aa87f'],
    ['clay',    '豆沙赤陶', '#151110', '#c7a390', '#c09a86'],
    ['mauve',   '藕荷紫灰', '#131016', '#beaec5', '#ae9cb8'],
    ['slate',   '墨玉青灰', '#111518', '#b6b9b6', '#9fabb3']
  ];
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
        '<span class="tn">' + t[1] + '</span>' + (on ? '<span class="tk">✓</span>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function cssv(name, fb) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fb;
    } catch (e) { return fb; }
  }

  /* ---------------- 首页（开始菜单） ---------------- */
  function viewMenu() {
    var S = App.S;
    var modeDefs = [
      ['ai', '人机对战', '你执一方对战本地 AI：三档难度，可选执黑先手 / 执白后手 / 随机。'],
      ['pvp', '双人对战', '本地双人热座对弈：同一块屏幕轮流落子，清楚标示当前执子方。']
    ];
    var modeCards = modeDefs.map(function (m) {
      return '<div class="mode-card' + (S.mode === m[0] ? ' on' : '') + '" data-mode="' + m[0] + '">' +
        '<div class="mname">' + m[1] + '</div>' +
        '<div class="mdesc">' + m[2] + '</div></div>';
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

    return topbar('五子棋', '小严23 · 人机 / 双人 · V0.1.8',
      '<button class="btn ghost" data-nav="settings">⚙ 设置</button>' +
      '<button class="btn ghost" data-nav="about">ⓘ 关于</button>', false) +
      '<div class="wrap narrow">' +
      '<div class="menu-hero"><div class="logo-big">' +
      '<span class="stone big b"></span><span class="stone big w"></span></div>' +
      '<h1>五子棋</h1><div class="sub">纯本地运行 · 不联网 · 数据只存在你的浏览器里</div></div>' +

      '<section class="panel"><h2>选择模式</h2>' +
      '<div class="mode-grid">' + modeCards + '</div></section>' +

      '<section class="panel"><h2>开局设置 <span class="dim">（会记住为默认值）</span></h2>' +
      '<div class="form-grid">' +
      field('AI 难度',
        '<div class="seg">' + seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], S.difficulty) + '</div>',
        isPvp ? '双人对战没有 AI，此项暂不生效' : '轻松爱失误 · 普通会挡点 · 老手带搜索') +
      field('执子',
        '<div class="seg">' + seg('playerColor', [['black', '执黑先手'], ['white', '执白后手'], ['random', '随机']], S.playerColor, isPvp) + '</div>',
        isPvp ? '双人对战双方各执一色，无需选择（已置灰）' : '人机模式生效：黑先落子，白后落子') +
      '</div>' +
      '<div class="mt">' + resumeBtn() +
      '<button class="btn primary big" data-act="start-game">▶ 开始游戏</button></div>' +
      '</section>' +

      '<section class="panel"><h2>我的战绩 <span class="dim">（本地存档）</span></h2>' + stats + '</section>' +

      '<footer class="foot">数据仅保存在本机浏览器 localStorage，不会上传。' +
      ' · <a class="foot-link" href="#/about">关于与更新日志</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  function resumeBtn() {
    var G = Engine.state();
    if (!G || G.phase !== 'playing') return '';
    var modeName = G.mode === 'pvp' ? '双人对战' : ('人机 · ' + (DIFF_NAMES[G.difficulty] || '普通'));
    return '<button class="btn good big" data-act="resume-game" style="margin-right:10px">' +
      '▶ 继续对局（' + modeName + ' · 第 ' + (G.moves.length + 1) + ' 手）</button>';
  }

  /* ---------------- 关于页 ---------------- */
  var CHANGELOG = [
    {
      v: 'V0.1.8', date: '2026-12-29', cur: true, items: [
        '界面配色扩展：设置页新增「界面配色」，提供 6 套低饱和色系——暖木琥珀（默认）/ 青瓷雾蓝 / 苔绿 / 豆沙赤陶 / 藕荷紫灰 / 墨玉青灰',
        '换色不是只换按钮：主色、背景、面板、描边与棋盘底色、木纹、网格、坐标一起切换，整体协调不刺眼',
        '点选即时生效并记在本机；「恢复默认设置」会回到暖木琥珀；黑白棋子与胜负标记保持经典配色'
      ]
    },
    {
      v: 'V0.1.5', date: '2026-12-07', items: [
        '界面铺满优化：重调桌面与手机端棋盘默认尺寸（实测顶栏/状态行/操作栏占位），四周留白更少',
        '设置新增「棋盘大小」滑杆（40%–100%），每台设备可自定义棋盘占屏宽度，默认铺满',
        '手机端收紧：页边距与棋盘间距更紧凑，棋谱区高度随内容收缩，不再留大片空白'
      ]
    },
    {
      v: 'V0.1', date: '2026-12-07', items: [
        '首个版本：15×15 棋盘，人机对战（三档难度）与本地双人热座对战',
        '自由规则：四方向连成 ≥5 即胜（含长连），棋盘下满判和',
        'Canvas 木纹棋盘：网格、五个星位、可选坐标、立体渐变棋子、最后落子红点、获胜连线高亮、悬停落子预览',
        '对局功能：悔棋（人机两手 / 双人一手）、重新开始、认输确认、终局结算弹窗并记战绩',
        '棋谱落子列表：手数 + 方位坐标（列 A–O、行 1–15）',
        'AI：轻松（大随机爱漏防）/ 普通（连子模式打分必挡必胜）/ 老手（候选打分 + alpha-beta 深度 4 有界搜索）',
        '设置页：难度、执子、思考节奏、音效、坐标、落子标记、落子预览与战绩管理',
        '关于页：作者 ID 小严23、联系方式与本更新日志；所有数据仅存本机浏览器'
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

    return topbar('关于', '五子棋 · 更新日志', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>关于</h2>' +
      '<p class="muted">一个纯本地运行的五子棋网页：经典 15×15 棋盘，连成五子即胜。' +
      '可以单机挑战三档 AI，也可以和身边的朋友同屏双人对弈。' +
      '纯本地运行、不联网、数据只存浏览器——不上传任何数据。</p>' +
      '<div class="row wrap mt" style="gap:16px">' +
      '<span class="hint">版本 <b class="gold-t">V0.1.8</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：单机 / 同屏双人 · 纯本地存档</span>' +
      '</div></section>' +
      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +
      '<section class="panel"><h2>更新日志 <span class="dim">当前版本 V0.1.8（0.x 为公测阶段）</span></h2>' +
      '<div class="log">' + log + '</div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 设置页 ---------------- */
  function viewSettings() {
    var S = App.S, st = App.stats;
    var isPvp = S.mode === 'pvp';
    return topbar('设置', '所有选项即时保存到本机', '', true) +
      '<div class="wrap narrow">' +

      '<section class="panel"><h2>界面配色 <span class="dim">（6 套低饱和色系 · 点选即时生效）</span></h2>' +
      themeCards() +
      '<div class="hint mt">只改变界面主色与棋盘底色；黑白棋子、胜负标记不变。选择会记在本机，恢复默认设置会回到暖木琥珀。</div></section>' +

      '<section class="panel"><h2>开局默认参数 <span class="dim">（开始菜单同款，改这里也一样）</span></h2>' +
      '<div class="form-grid">' +
      field('AI 难度',
        '<div class="seg">' + seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], S.difficulty) + '</div>',
        isPvp ? '双人对战没有 AI，此项暂不生效' : '影响人机对战时 AI 的水平') +
      field('执子',
        '<div class="seg">' + seg('playerColor', [['black', '执黑先手'], ['white', '执白后手'], ['random', '随机']], S.playerColor, isPvp) + '</div>',
        isPvp ? '双人对战双方各执一色，无需选择（已置灰）' : '人机模式生效；随机在开局时决定') +
      field('默认模式', '<div class="seg">' + seg('mode', [['ai', '人机对战'], ['pvp', '双人对战']], S.mode) + '</div>',
        '打开开始菜单时预选的模式') +
      '</div></section>' +

      '<section class="panel"><h2>对局体验</h2>' +
      '<div class="switch-row"><div><div class="sr-t">棋盘大小</div>' +
      '<div class="sr-d">棋盘占屏幕的宽度：40 = 小盘 → 100 = 铺满（默认）</div></div>' +
      '<div class="row" style="flex:none;gap:8px">' +
      '<input type="range" min="40" max="100" step="5" value="' + S.boardWide + '" data-set="boardWide" style="width:150px;accent-color:var(--gold)">' +
      '<b id="v-boardWide" style="min-width:46px;text-align:right;font-family:var(--mono)">' + S.boardWide + '%</b></div></div>' +
      '<div class="switch-row"><div><div class="sr-t">AI 思考节奏</div>' +
      '<div class="sr-d">AI 落子前的停顿：快约 300ms / 中约 600ms / 慢约 1000ms</div></div>' +
      '<div class="seg">' + seg('aiSpeed', [['fast', '快'], ['normal', '中'], ['slow', '慢']], S.aiSpeed) + '</div></div>' +
      switchRow('sound', '音效', '落子提示音与胜利小旋律', S.sound) +
      switchRow('showCoords', '显示坐标', '棋盘边缘的 A–O 列与 1–15 行标注', S.showCoords) +
      switchRow('showLast', '最后落子标记', '最新一颗棋子中央的红点', S.showLast) +
      switchRow('showPreview', '落子预览', '轮到你时鼠标悬停显示半透明棋子', S.showPreview) +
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

      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 对局页 ---------------- */
  function coordLabel(m) { return COLS.charAt(m.x) + (m.y + 1); }

  function statusHTML(G) {
    var chips = [];
    if (G.mode === 'pvp') chips.push('双人对战');
    else chips.push('人机 · ' + (DIFF_NAMES[G.difficulty] || '普通'));
    chips.push('第 ' + (G.moves.length + 1) + ' 手');

    var turnTxt;
    if (G.phase === 'over') {
      turnTxt = G.overBy === 'draw' ? '棋盘已满 · 和棋'
        : G.overBy === 'resign' ? ((G.resigned === 1 ? '黑棋' : '白棋') + ' 认输')
        : ((G.winner === 1 ? '黑棋' : '白棋') + ' 五连胜出');
    } else if (G.mode === 'ai' && G.turn === G.aiColor) {
      turnTxt = '🤔 AI 思考中…（' + (G.aiColor === 1 ? '执黑' : '执白') + '）';
    } else if (G.mode === 'ai') {
      turnTxt = '轮到你落子（' + (G.playerColor === 1 ? '⚫ 执黑' : '⚪ 执白') + '）';
    } else {
      turnTxt = '轮到 ' + (G.turn === 1 ? '⚫ 玩家1（黑）' : '⚪ 玩家2（白）');
    }

    return '<div class="statusbar">' +
      chips.map(function (c) { return '<span class="chip">' + esc(c) + '</span>'; }).join('') +
      '<span class="chip turn">' + esc(turnTxt) + '</span></div>';
  }

  function viewGame() {
    var G = Engine.state();
    var S = App.S;

    var acts =
      '<button class="btn ghost" data-nav="settings">⚙</button>' +
      '<button class="btn ghost" data-nav="about">ⓘ</button>';

    var moves = G.moves.map(function (m, i) {
      var last = i === G.moves.length - 1;
      return '<div class="mv' + (last ? ' hl' : '') + '">' +
        '<span class="mvn">' + m.n + '.</span>' +
        '<span class="mvc ' + (m.color === 1 ? 'c-b' : 'c-w') + '">' + (m.color === 1 ? '黑' : '白') + '</span>' +
        '<span class="mvc-pos">' + coordLabel(m) + '</span></div>';
    }).join('');
    if (!moves) moves = '<div class="hint">还没有落子，黑棋先行。</div>';

    var canUndo = G.phase === 'playing' && G.moves.length > 0;
    var bar = '<div class="actionbar">' +
      '<div class="act-btns">' +
      '<button class="btn" data-act="undo"' + (canUndo ? '' : ' disabled') + '>悔棋</button>' +
      '<button class="btn" data-act="restart">重新开始</button>' +
      '<button class="btn danger" data-act="resign"' + (G.phase === 'playing' ? '' : ' disabled') + '>认输</button>' +
      '</div>' +
      '<div class="act-hint">' +
      (G.mode === 'pvp'
        ? '双人模式：悔棋撤回一手'
        : '人机模式：悔棋一次撤回两手（回到你的回合）') +
      ' · 棋盘 15×15，连成五子即胜</div></div>';

    return topbar('五子棋', (G.mode === 'pvp' ? '双人对战' : '人机 · ' + (DIFF_NAMES[G.difficulty] || '普通')) +
      ' · 手数 ' + G.moves.length, acts, true) +
      '<div class="game-main">' +
      '<div class="board-col">' +
      statusHTML(G) +
      '<div class="board-wrap" id="boardWrap"><canvas id="board"></canvas></div>' +
      bar +
      '</div>' +
      '<div class="side-col">' +
      '<div class="logbox"><div class="lt">棋谱（列 A–O · 行 1–15）</div>' +
      '<div class="llist" id="moveList">' + moves + '</div></div>' +
      '<div class="panel mini-panel"><h2>对局信息</h2>' +
      '<div class="info-rows">' +
      '<div class="irow"><span>模式</span><b>' + (G.mode === 'pvp' ? '双人对战' : '人机对战') + '</b></div>' +
      (G.mode === 'ai'
        ? '<div class="irow"><span>难度</span><b>' + (DIFF_NAMES[G.difficulty] || '普通') + '</b></div>' +
          '<div class="irow"><span>你执</span><b>' + (G.playerColor === 1 ? '⚫ 黑（先手）' : '⚪ 白（后手）') + '</b></div>'
        : '<div class="irow"><span>玩家1</span><b>⚫ 黑（先手）</b></div>' +
          '<div class="irow"><span>玩家2</span><b>⚪ 白（后手）</b></div>') +
      '<div class="irow"><span>已落子</span><b>' + G.moves.length + ' / 225</b></div>' +
      '</div></div>' +
      '</div>' +
      '</div>';
  }

  /* ---------------- Canvas 棋盘 ---------------- */
  function boardSize() {
    var wrap = $('boardWrap');
    var avail = wrap ? wrap.clientWidth : 400;
    if (!avail) avail = 400;
    var mobile = window.innerWidth <= 900;
    var wide = App.S.boardWide;
    if (!(wide >= 40 && wide <= 100)) wide = 100;
    /* 宽度上限：桌面不再卡 560，移动端用满棋盘容器宽度 */
    var maxW = mobile ? avail : Math.min(avail, 760);
    /* 高度上限：实测顶栏/状态行/操作栏的真实占位，比写死常量更准 */
    var tb = document.querySelector('.topbar');
    var sb = document.querySelector('.statusbar');
    var ab = document.querySelector('.actionbar');
    var used = (tb ? tb.offsetHeight : 56) + (sb ? sb.offsetHeight : 40) +
      (ab ? ab.offsetHeight : 70) + (mobile ? 34 : 46);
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
    bPad = size * (App.S.showCoords ? 0.058 : 0.036);
    bCell = (size - 2 * bPad) / (N - 1);

    if (!cv._bound) {
      cv._bound = true;
      cv.addEventListener('mousemove', onHover);
      cv.addEventListener('mouseleave', function () { hover = null; draw(); });
      cv.addEventListener('click', onClick);
      cv.addEventListener('touchstart', onTouch, { passive: false });
      cv.addEventListener('touchmove', onTouchMove, { passive: false });
      cv.addEventListener('touchend', onTouchEnd, { passive: false });
    }
  }

  function pointToCell(px, py) {
    var x = Math.round((px - bPad) / bCell);
    var y = Math.round((py - bPad) / bCell);
    if (x < 0 || x >= N || y < 0 || y >= N) return null;
    /* 距交点不超过半格才认 */
    var cx = bPad + x * bCell, cy = bPad + y * bCell;
    if (Math.abs(px - cx) > bCell * 0.5 || Math.abs(py - cy) > bCell * 0.5) return null;
    return { x: x, y: y };
  }

  function eventPoint(e, touch) {
    var cv = $('board');
    if (!cv) return null;
    var rect = cv.getBoundingClientRect();
    var src = touch || e;
    var px = (src.clientX !== undefined ? src.clientX : e.offsetX) - rect.left;
    var py = (src.clientY !== undefined ? src.clientY : e.offsetY) - rect.top;
    return pointToCell(px, py);
  }

  function canHumanPlay() {
    var G = Engine.state();
    if (!G || G.phase !== 'playing') return false;
    if (G.mode === 'ai') return G.turn === G.playerColor;
    return true;
  }

  function onHover(e) {
    var c = eventPoint(e);
    if (!c) { if (hover) { hover = null; draw(); } return; }
    var G = Engine.state();
    var ok = canHumanPlay() && G.board[c.y * N + c.x] === 0;
    var h = ok ? c : null;
    if ((h && !hover) || (!h && hover) || (h && hover && (h.x !== hover.x || h.y !== hover.y))) {
      hover = h;
      draw();
    }
  }

  function onClick(e) {
    var c = eventPoint(e);
    if (c) tryPlace(c.x, c.y);
  }

  function onTouch(e) {
    if (e.touches && e.touches.length) {
      var c = eventPoint(e, e.touches[0]);
      hover = (c && canHumanPlay()) ? c : null;
      draw();
    }
    e.preventDefault();
  }
  function onTouchMove(e) {
    if (e.touches && e.touches.length) {
      var c = eventPoint(e, e.touches[0]);
      var G = Engine.state();
      var ok = c && canHumanPlay() && G.board[c.y * N + c.x] === 0;
      hover = ok ? c : null;
      draw();
    }
    e.preventDefault();
  }
  function onTouchEnd(e) {
    e.preventDefault();
    var t = (e.changedTouches && e.changedTouches[0]) || null;
    var c = t ? eventPoint(e, t) : null;
    if (c) tryPlace(c.x, c.y);
  }

  function drawStone(ctx, cx, cy, r, color, alpha) {
    ctx.save();
    if (alpha !== undefined) ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = r * 0.5;
    ctx.shadowOffsetY = r * 0.2;
    var g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.15, cx, cy, r * 1.05);
    if (color === 1) {
      g.addColorStop(0, '#6d6d6d');
      g.addColorStop(0.45, '#2a2a2a');
      g.addColorStop(1, '#050505');
    } else {
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, '#f1f1f1');
      g.addColorStop(1, '#b3b3ba');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    var cv = $('board');
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var G = Engine.state();
    if (!G) return;
    var S = App.S;
    var size = bSize;

    ctx.setTransform(bDpr, 0, 0, bDpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    /* 木纹底（颜色跟随界面配色主题） */
    var wood = ctx.createLinearGradient(0, 0, size, size);
    wood.addColorStop(0, cssv('--wood-hi', '#e3b479'));
    wood.addColorStop(0.5, cssv('--wood', '#d7a061'));
    wood.addColorStop(1, cssv('--wood-lo', '#c98f52'));
    ctx.fillStyle = wood;
    ctx.fillRect(0, 0, size, size);
    /* 木纹纹理（固定参数，避免闪烁） */
    ctx.save();
    ctx.strokeStyle = cssv('--wood-grain', 'rgba(120,72,32,.10)');
    ctx.lineWidth = Math.max(1, size * 0.006);
    for (var gi = 0; gi < 7; gi++) {
      var gy = size * (0.08 + gi * 0.14);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.quadraticCurveTo(size * 0.5, gy + size * 0.035 * ((gi % 2) ? -1 : 1), size, gy);
      ctx.stroke();
    }
    ctx.restore();

    /* 外框 */
    ctx.strokeStyle = cssv('--wood-frame', 'rgba(92,54,22,.85)');
    ctx.lineWidth = Math.max(2, size * 0.012);
    ctx.strokeRect(size * 0.012, size * 0.012, size * 0.976, size * 0.976);

    /* 网格 */
    ctx.strokeStyle = cssv('--wood-line', 'rgba(74,44,18,.92)');
    ctx.lineWidth = Math.max(1, bCell * 0.055);
    ctx.beginPath();
    for (var i = 0; i < N; i++) {
      var p = bPad + i * bCell;
      ctx.moveTo(bPad, p); ctx.lineTo(bPad + (N - 1) * bCell, p);
      ctx.moveTo(p, bPad); ctx.lineTo(p, bPad + (N - 1) * bCell);
    }
    ctx.stroke();

    /* 星位 */
    var stars = [[3, 3], [11, 3], [3, 11], [11, 11], [7, 7]];
    ctx.fillStyle = cssv('--wood-star', 'rgba(70,42,16,.95)');
    for (var s = 0; s < stars.length; s++) {
      ctx.beginPath();
      ctx.arc(bPad + stars[s][0] * bCell, bPad + stars[s][1] * bCell, Math.max(2, bCell * 0.11), 0, Math.PI * 2);
      ctx.fill();
    }

    /* 坐标 */
    if (S.showCoords) {
      ctx.fillStyle = cssv('--wood-text', 'rgba(74,44,18,.95)');
      ctx.font = '600 ' + Math.max(9, Math.round(bCell * 0.42)) + 'px ui-monospace, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var cxi = 0; cxi < N; cxi++) {
        var px = bPad + cxi * bCell;
        ctx.fillText(COLS.charAt(cxi), px, bPad * 0.42);
        ctx.fillText(COLS.charAt(cxi), px, bPad + (N - 1) * bCell + bPad * 0.58);
      }
      for (var ryi = 0; ryi < N; ryi++) {
        var py = bPad + ryi * bCell;
        ctx.fillText(String(ryi + 1), bPad * 0.45, py);
        ctx.fillText(String(ryi + 1), bPad + (N - 1) * bCell + bPad * 0.55, py);
      }
    }

    /* 棋子 */
    var r = bCell * 0.44;
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        var v = G.board[y * N + x];
        if (!v) continue;
        drawStone(ctx, bPad + x * bCell, bPad + y * bCell, r, v, 1);
      }
    }

    /* 获胜连线 */
    if (G.phase === 'over' && G.winLine && G.winLine.length >= 2) {
      var a = G.winLine[0], z = G.winLine[G.winLine.length - 1];
      ctx.save();
      ctx.strokeStyle = 'rgba(224,72,48,.9)';
      ctx.lineWidth = Math.max(3, bCell * 0.16);
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(255,120,80,.8)';
      ctx.shadowBlur = bCell * 0.3;
      ctx.beginPath();
      ctx.moveTo(bPad + a.x * bCell, bPad + a.y * bCell);
      ctx.lineTo(bPad + z.x * bCell, bPad + z.y * bCell);
      ctx.stroke();
      ctx.restore();
    }

    /* 最后落子红点 */
    if (S.showLast && G.moves.length) {
      var lm = G.moves[G.moves.length - 1];
      ctx.fillStyle = '#e5484d';
      ctx.beginPath();
      ctx.arc(bPad + lm.x * bCell, bPad + lm.y * bCell, Math.max(2, bCell * 0.13), 0, Math.PI * 2);
      ctx.fill();
    }

    /* 悬停预览 */
    if (hover && canHumanPlay() && G.board[hover.y * N + hover.x] === 0 && S.showPreview) {
      drawStone(ctx, bPad + hover.x * bCell, bPad + hover.y * bCell, r, G.turn, 0.45);
    }
  }

  /* ---------------- 落子流程 ---------------- */
  function tryPlace(x, y) {
    var G = Engine.state();
    if (!G || G.phase !== 'playing') return;
    if (!canHumanPlay()) return;
    var res = Engine.play(x, y);
    if (!res) { toast('这里不能落子'); return; }
    hover = null;
    beep(600, 0.06, 'triangle', 0.045);
    afterMove();
  }

  function afterMove() {
    var G = Engine.state();
    render();
    if (G.phase === 'over') endOfGame();
    /* AI 调度由 afterRender → ensureAI 负责 */
  }

  function speedMs() {
    var s = App.S.aiSpeed;
    var base = s === 'fast' ? 300 : s === 'slow' ? 1000 : 600;
    return base + Math.random() * 200;
  }

  function stopAI() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
  }

  function ensureAI() {
    if (aiTimer) return;
    var G = Engine.state();
    if (!G || G.phase !== 'playing' || G.mode !== 'ai') return;
    if (G.turn !== G.aiColor) return;
    if (currentView() !== 'game') return;
    aiTimer = setTimeout(function () {
      aiTimer = null;
      var g = Engine.state();
      if (!g || g.phase !== 'playing' || g.mode !== 'ai' || g.turn !== g.aiColor) return;
      if (currentView() !== 'game') return;
      var mv = null;
      try { mv = AI.chooseMove(g, g.difficulty); } catch (e) { mv = null; }
      if (!mv) {
        /* 兜底：随便找个空点 */
        for (var i = 0; i < N * N && !mv; i++) {
          if (!g.board[i]) mv = { x: i % N, y: (i / N) | 0 };
        }
      }
      if (!mv) return;
      var res = Engine.play(mv.x, mv.y);
      if (!res) return;
      beep(460, 0.06, 'triangle', 0.04);
      afterMove();
    }, speedMs());
  }

  /* ---------------- 终局结算 ---------------- */
  function endOfGame() {
    var G = Engine.state();
    if (!G || G.phase !== 'over') return;

    if (!G.recorded) {
      G.recorded = true;
      App.recordGame(G);
      if (G.overBy === 'draw') beep(440, 0.18, 'triangle', 0.045);
      else if (G.mode === 'ai') {
        if (G.winner === G.playerColor) winJingle();
        else loseTone();
      } else winJingle();
    }
    if (modalOpen()) return;

    var title, body;
    if (G.overBy === 'draw') {
      title = '🤝 和棋';
    } else if (G.mode === 'ai') {
      title = G.winner === G.playerColor ? '🎉 你赢了！' : '😵 你输了';
    } else {
      title = G.winner === 1 ? '⚫ 黑棋获胜！' : '⚪ 白棋获胜！';
    }

    var reason = G.overBy === 'resign' ? '（认输结束）'
      : G.overBy === 'draw' ? '（棋盘下满，无人连成五子）'
      : '（连成五子）';
    body = '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">' +
      stat(G.moves.length, '总手数') +
      stat(G.mode === 'pvp' ? '双人' : (DIFF_NAMES[G.difficulty] || '普通'), '模式') +
      stat(G.overBy === 'draw' ? '和' : (G.winner === 1 ? '黑胜' : '白胜'), '结果') +
      '</div>' +
      '<p class="hint mt">' + reason +
      (G.mode === 'ai'
        ? (G.winner === G.playerColor ? '，本局战绩 +1 胜。' : (G.winner === 0 ? '，记一次和棋。' : '，记一次负。'))
        : '，双人对局已计入统计。') + '</p>';

    showModal(title, body, [
      { label: '再来一局', cls: 'primary', fn: restartGame },
      { label: '回首页', cls: 'ghost', fn: function () { nav(''); } }
    ]);
  }

  /* ---------------- 开局 / 重开 ---------------- */
  function startGame() {
    var S = App.S;
    stopAI();
    hover = null;
    Engine.newGame({ mode: S.mode, difficulty: S.difficulty, playerColor: S.playerColor });
    if (currentView() !== 'game') nav('game');
    else render();
  }

  function restartGame() {
    var G = Engine.state();
    stopAI();
    hover = null;
    Engine.newGame(G && G.cfg ? G.cfg : { mode: App.S.mode, difficulty: App.S.difficulty, playerColor: App.S.playerColor });
    if (currentView() !== 'game') nav('game');
    else render();
  }

  /* ---------------- 交互分发 ---------------- */
  function handleClick(e) {
    var navEl = e.target.closest('[data-nav]');
    if (navEl) { nav(navEl.getAttribute('data-nav')); return; }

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
    var act = actEl.getAttribute('data-act');

    switch (act) {
      case 'start-game': startGame(); break;
      case 'resume-game': nav('game'); break;
      case 'leave':
        stopAI();
        nav('');
        break;
      case 'undo': {
        stopAI();
        if (Engine.undo()) {
          hover = null;
          beep(360, 0.07, 'triangle', 0.04);
          render();
          toast('已悔棋');
        } else {
          toast('当前无法悔棋');
        }
        break;
      }
      case 'restart': {
        var G0 = Engine.state();
        if (G0 && G0.moves.length > 0 && G0.phase === 'playing') {
          showModal('重新开始', '<p class="muted">当前对局已落 ' + G0.moves.length +
            ' 手，确定放弃并重新开局吗？</p>', [
            { label: '重新开局', cls: 'primary', fn: restartGame },
            { label: '继续下', cls: 'ghost', fn: function () {} }
          ]);
        } else restartGame();
        break;
      }
      case 'resign': {
        var G1 = Engine.state();
        if (!G1 || G1.phase !== 'playing') break;
        var who = G1.mode === 'pvp'
          ? (G1.turn === 1 ? '玩家1（黑棋）' : '玩家2（白棋）')
          : '你';
        showModal('认输', '<p class="muted">' + who + ' 确定认输吗？本局将立即结束并记入战绩。</p>', [
          { label: '确认认输', cls: 'danger', fn: function () {
            stopAI();
            Engine.resign(G1.mode === 'pvp' ? G1.turn : G1.playerColor);
            hover = null;
            afterMove();
          } },
          { label: '再想想', cls: 'ghost', fn: function () {} }
        ]);
        break;
      }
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
    if (!G || G.phase !== 'playing') return;
    var k = e.key.toLowerCase();
    if (k === 'u') { /* 悔棋快捷键 */
      if (Engine.undo()) { hover = null; beep(360, 0.07, 'triangle', 0.04); render(); toast('已悔棋'); }
    }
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
