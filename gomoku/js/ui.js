/* ============ 五子棋 · 界面层（视图 / 路由 / Canvas 棋盘） ============ */
var UI = (function () {
  'use strict';

  var app = null;
  var aiTimer = null;
  var hover = null;            /* 悬停点 {x,y} */
  var modalOkFn = null, modalCancelFn = null;
  var resizeTimer = null;
  var hintPoint = null;        /* 提示推荐点 {x,y} */
  var replay = null;           /* 棋谱回放状态 {game, idx, analysis} */
  var lastRecordId = null;     /* 最近一局存入历史棋谱的 id */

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
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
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
    if (/^replay\//.test(h)) return 'replay';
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
    else if (v === 'replay') { stopAI(); hover = null; hintPoint = null; app.innerHTML = viewReplay(); }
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
    } else if (v === 'replay') {
      drawReplay();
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

  /* ---------------- 残局练习（经典局面；玩家执黑先行） ---------------- */
  var PUZZLES = [
    {
      id: 'p1', name: '冲四成五', level: '入门',
      desc: '黑棋四连被白封住一头——另一端就是胜着，一手直接连五。',
      difficulty: 'normal', turn: 1,
      stones: [{ x: 6, y: 7, c: 1 }, { x: 7, y: 7, c: 1 }, { x: 8, y: 7, c: 1 }, { x: 9, y: 7, c: 1 }, { x: 5, y: 7, c: 2 }]
    },
    {
      id: 'p2', name: '双活三', level: '进阶',
      desc: '找一子同时形成两个「活三」的点：白棋只能堵一边，另一边下一手成五。',
      difficulty: 'normal', turn: 1,
      stones: [{ x: 5, y: 7, c: 1 }, { x: 6, y: 7, c: 1 }, { x: 7, y: 5, c: 1 }, { x: 7, y: 6, c: 1 },
        { x: 11, y: 11, c: 2 }, { x: 12, y: 4, c: 2 }, { x: 4, y: 12, c: 2 }, { x: 10, y: 3, c: 2 }]
    },
    {
      id: 'p3', name: '四三杀', level: '进阶',
      desc: '找一子同时做成「四」和「三」的点：白棋顾此失彼，挡四就漏三，挡三就漏四。',
      difficulty: 'normal', turn: 1,
      stones: [{ x: 5, y: 8, c: 1 }, { x: 6, y: 8, c: 1 }, { x: 7, y: 8, c: 1 }, { x: 8, y: 6, c: 1 }, { x: 8, y: 7, c: 1 },
        { x: 11, y: 5, c: 2 }, { x: 4, y: 4, c: 2 }, { x: 12, y: 11, c: 2 }, { x: 10, y: 12, c: 2 }]
    }
  ];
  function findPuzzle(id) {
    for (var i = 0; i < PUZZLES.length; i++) if (PUZZLES[i].id === id) return PUZZLES[i];
    return null;
  }

  /* ---------------- 复盘：失误手标注（AI 启发式逐手评价） ---------------- */
  var TAGS = {
    good: ['好棋', 'tg-good'],
    ok: ['可行', 'tg-ok'],
    doubt: ['疑问手', 'tg-doubt'],
    bad: ['失误手', 'tg-bad'],
    win: ['制胜手', 'tg-good'],
    misswin: ['错失胜机', 'tg-bad'],
    missdef: ['漏防', 'tg-bad']
  };
  function analyzeGame(g) {
    var b = Engine.emptyBoard();
    (g.preset || []).forEach(function (p) { b[p.y * N + p.x] = p.c; });
    var out = [];
    function fiveAt(board, c, color) {
      var b2 = board.slice();
      b2[c.y * N + c.x] = color;
      return !!Engine.checkWin(b2, c.x, c.y, color);
    }
    for (var i = 0; i < g.moves.length; i++) {
      var m = g.moves[i], mover = m.c, opp = 3 - mover;
      var cands = AI.genCandidates(b, 1);
      var has = function (arr, c) { return arr.some(function (p) { return p.x === c.x && p.y === c.y; }); };
      var winPts = [], oppWinPts = [];
      for (var j = 0; j < cands.length; j++) {
        if (fiveAt(b, cands[j], mover)) winPts.push(cands[j]);
        if (fiveAt(b, cands[j], opp)) oppWinPts.push(cands[j]);
      }
      var tag = 'ok', best = null;
      var score = function (c) { return AI.pointScore(b, c.x, c.y, mover) + 0.9 * AI.pointScore(b, c.x, c.y, opp); };
      if (winPts.length) {
        if (has(winPts, m)) tag = 'win';
        else { tag = 'misswin'; best = winPts[0]; }
      } else if (oppWinPts.length && !has(oppWinPts, m)) {
        tag = 'missdef'; best = oppWinPts[0];
      } else {
        var bestS = -Infinity, bc = m;
        for (var k = 0; k < cands.length; k++) { var s = score(cands[k]); if (s > bestS) { bestS = s; bc = cands[k]; } }
        var loss = bestS - score(m);
        if ((bc.x === m.x && bc.y === m.y) || loss <= 600) tag = 'good';
        else if (loss <= 3000) tag = 'ok';
        else if (loss <= 15000) tag = 'doubt';
        else tag = 'bad';
        if (tag === 'doubt' || tag === 'bad') best = { x: bc.x, y: bc.y };
      }
      out.push({ tag: tag, best: best });
      b[m.y * N + m.x] = mover;
    }
    return out;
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

    return topbar('五子棋', '小严23 · 人机 / 双人 · V0.1.9',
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
        '<div class="seg">' + seg('playerColor', [['black', '执黑先手'], ['white', '执白后手'], ['random', '随机']], S.playerColor, isPvp || Number(S.handicap) > 0) + '</div>',
        isPvp ? '双人对战双方各执一色，无需选择（已置灰）' : (Number(S.handicap) > 0 ? '选了让子：你固定执黑（已置灰），AI 执白' : '人机模式生效：黑先落子，白后落子')) +
      field('让子（人机）',
        '<div class="seg">' + seg('handicap', [['0', '无'], ['2', '让二子'], ['3', '让三子']], String(S.handicap), isPvp) + '</div>',
        isPvp ? '双人对战没有让子（已置灰）' : 'AI 让你 2 或 3 颗黑子（天元 + 对角星位预置），你执黑、AI 执白先行') +
      '</div>' +
      '<div class="mt">' + resumeBtn() +
      '<button class="btn primary big" data-act="start-game">▶ 开始游戏</button></div>' +
      '</section>' +

      puzzlePanel() +

      '<section class="panel"><h2>我的战绩 <span class="dim">（本地存档）</span></h2>' + stats + '</section>' +

      recentPanel() +

      '<footer class="foot">数据仅保存在本机浏览器 localStorage，不会上传。' +
      ' · <a class="foot-link" href="#/about">关于与更新日志</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  function resumeBtn() {
    var G = Engine.state();
    if (!G || G.phase !== 'playing') return '';
    var modeName = G.puzzle ? ('残局 · ' + G.puzzle.name) : (G.mode === 'pvp' ? '双人对战' : ('人机 · ' + (DIFF_NAMES[G.difficulty] || '普通')));
    return '<button class="btn good big" data-act="resume-game" style="margin-right:10px">' +
      '▶ 继续对局（' + esc(modeName) + ' · 第 ' + (G.moves.length + 1) + ' 手）</button>';
  }

  /* 残局练习入口 */
  function puzzlePanel() {
    var cards = PUZZLES.map(function (p) {
      return '<div class="puzzle-card">' +
        '<div class="pz-head"><b>' + esc(p.name) + '</b><span class="chip">' + esc(p.level) + '</span></div>' +
        '<div class="pz-desc">' + esc(p.desc) + '</div>' +
        '<button class="btn" data-act="start-puzzle" data-id="' + p.id + '">开始练习</button></div>';
    }).join('');
    return '<section class="panel"><h2>残局练习 <span class="dim">（3 个经典残局 · 你执黑先行）</span></h2>' +
      '<div class="puzzle-grid">' + cards + '</div>' +
      '<div class="hint mt">从预置局面直接开始，对面是普通难度 AI；练手不计入战绩，但会存进最近棋谱可复盘。</div></section>';
  }

  /* 最近棋谱（回放 + 失误手复盘） */
  function recentPanel() {
    var H = App.history || [];
    if (!H.length) {
      return '<section class="panel"><h2>最近棋谱</h2>' +
        '<div class="hint">还没有完成的对局。下完一局后，可在这里回放并查看 AI 标出的失误手。</div></section>';
    }
    var rows = H.slice(0, 5).map(function (g) {
      var res = g.overBy === 'draw' ? '和棋' : ((g.winner === 1 ? '⚫ 黑胜' : '⚪ 白胜') + (g.overBy === 'resign' ? '（认输）' : ''));
      var kind = g.puzzle ? '残局' : (g.mode === 'pvp' ? '双人对战' : ('人机 · ' + (DIFF_NAMES[g.difficulty] || '普通')));
      var d = new Date(g.ts);
      var tm = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
      return '<div class="hist-row">' +
        '<div class="hist-info"><b>' + res + '</b>' +
        '<span class="dim">' + kind + ' · ' + g.moves.length + ' 手 · ' + tm + '</span></div>' +
        '<button class="btn" data-nav="replay/' + g.id + '">回放 / 复盘</button></div>';
    }).join('');
    return '<section class="panel"><h2>最近棋谱 <span class="dim">（本机保存最近 ' + H.length + ' 局 · 点开可逐步回看与复盘）</span></h2>' + rows + '</section>';
  }

  /* ---------------- 关于页 ---------------- */
  var CHANGELOG = [
    {
      v: 'V0.1.9', date: '2026-12-30', cur: true, items: [
        '顶栏换成「柔光玻璃」样式：半透明底色 + 背景模糊（backdrop-filter）+ 顶部柔光高光与细描边，页面滚动时内容从玻璃下模糊透出',
        '玻璃里的「设置 / 关于 / 首页」等按钮也改为半透明磨砂质感，悬停时点亮描边',
        '6 套界面配色各自带同色系的玻璃底色与描边，换配色时顶栏一起协调变化',
        '不支持的旧浏览器自动退回不透明顶栏，保证文字可读'
      ]
    },
    {
      v: 'V0.1.8', date: '2026-12-29', items: [
        '界面配色扩展：设置页新增「界面配色」，提供 6 套低饱和色系——暖木琥珀（默认）/ 青瓷雾蓝 / 苔绿 / 豆沙赤陶 / 藕荷紫灰 / 墨玉青灰',
        '换色不是只换按钮：主色、背景、面板、描边与棋盘底色、木纹、网格、坐标一起切换，整体协调不刺眼',
        '点选即时生效并记在本机；「恢复默认设置」会回到暖木琥珀；黑白棋子与胜负标记保持经典配色',
        '对局存档：进行中的对局自动存本机，刷新或重开浏览器后首页可「继续对局」（残局、让子局同样支持）',
        '最近棋谱：每局结束后存进「最近棋谱」（最多 20 局），可逐手回放：开局 / 上一步 / 下一步 / 终局',
        '复盘标注：AI 逐手评价棋谱，标出失误手 / 疑问手 / 漏防 / 错失胜机并给出 AI 推荐落点',
        '提示功能：对局中「💡 提示」按钮让 AI 给出推荐落点（棋盘上金色虚线圈出），每局 3 次',
        '让子开局：人机可设「让二子 / 让三子」，你执黑、天元 + 对角星位预置黑子，AI 执白先行',
        '残局练习：3 个经典残局（冲四成五 / 双活三 / 四三杀），从预置局面开始练手，可复盘'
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
      '<span class="hint">版本 <b class="gold-t">V0.1.9</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：单机 / 同屏双人 · 纯本地存档</span>' +
      '</div></section>' +
      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +
      '<section class="panel"><h2>更新日志 <span class="dim">当前版本 V0.1.9（0.x 为公测阶段）</span></h2>' +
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
        '<div class="seg">' + seg('playerColor', [['black', '执黑先手'], ['white', '执白后手'], ['random', '随机']], S.playerColor, isPvp || Number(S.handicap) > 0) + '</div>',
        isPvp ? '双人对战双方各执一色，无需选择（已置灰）' : (Number(S.handicap) > 0 ? '选了让子：你固定执黑（已置灰）' : '人机模式生效；随机在开局时决定')) +
      field('让子（人机）',
        '<div class="seg">' + seg('handicap', [['0', '无'], ['2', '让二子'], ['3', '让三子']], String(S.handicap), isPvp) + '</div>',
        isPvp ? '双人对战没有让子（已置灰）' : '让二子 = 天元 + (D4)；让三子再加 (L12)；AI 执白先行') +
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
    if (G.puzzle) chips.push('残局 · ' + G.puzzle.name);
    else if (G.mode === 'pvp') chips.push('双人对战');
    else chips.push('人机 · ' + (DIFF_NAMES[G.difficulty] || '普通'));
    if (G.handicap) chips.push('让' + (G.handicap === 2 ? '二' : '三') + '子');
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
    if (!moves) moves = '<div class="hint">' + (G.preset && G.preset.length ? '已按让子 / 残局摆好预置棋子，本局从这里开始。' : '还没有落子，黑棋先行。') + '</div>';

    var canUndo = G.phase === 'playing' && G.moves.length > 0;
    var hintLeft = typeof G.hintLeft === 'number' ? G.hintLeft : Engine.HINT_TOTAL;
    var canHint = G.phase === 'playing' && canHumanPlay() && hintLeft > 0;
    var bar = '<div class="actionbar">' +
      '<div class="act-btns">' +
      '<button class="btn" data-act="undo"' + (canUndo ? '' : ' disabled') + '>悔棋</button>' +
      '<button class="btn" data-act="hint"' + (canHint ? '' : ' disabled') + '>💡 提示' + (hintLeft > 0 ? '（' + hintLeft + '）' : '') + '</button>' +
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
      '<div class="irow"><span>模式</span><b>' + (G.puzzle ? ('残局练习') : (G.mode === 'pvp' ? '双人对战' : '人机对战')) + '</b></div>' +
      (G.puzzle ? '<div class="irow"><span>残局</span><b>' + esc(G.puzzle.name) + '</b></div>' : '') +
      (G.handicap ? '<div class="irow"><span>让子</span><b>让' + (G.handicap === 2 ? '二' : '三') + '子（预置黑子，AI 先走）</b></div>' : '') +
      (G.mode === 'ai'
        ? '<div class="irow"><span>难度</span><b>' + (DIFF_NAMES[G.difficulty] || '普通') + '</b></div>' +
          '<div class="irow"><span>你执</span><b>' + (G.playerColor === 1 ? '⚫ 黑' : '⚪ 白') + ((G.handicap || G.puzzle) ? '' : (G.playerColor === 1 ? '（先手）' : '（后手）')) + '</b></div>'
        : '<div class="irow"><span>玩家1</span><b>⚫ 黑（先手）</b></div>' +
          '<div class="irow"><span>玩家2</span><b>⚪ 白（后手）</b></div>') +
      '<div class="irow"><span>已落子</span><b>' + (G.moves.length + (G.preset ? G.preset.length : 0)) + ' / 225</b></div>' +
      '<div class="irow"><span>提示</span><b>剩 ' + hintLeft + ' 次</b></div>' +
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

  /* 画一整块棋盘（棋盘页与棋谱回放共用）：board=225 数组，winLine=获胜连线或 null，lastMv=最后落子或 null */
  function paintBoard(ctx, size, pad, cell, board, winLine, lastMv) {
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
    ctx.lineWidth = Math.max(1, cell * 0.055);
    ctx.beginPath();
    for (var i = 0; i < N; i++) {
      var p = pad + i * cell;
      ctx.moveTo(pad, p); ctx.lineTo(pad + (N - 1) * cell, p);
      ctx.moveTo(p, pad); ctx.lineTo(p, pad + (N - 1) * cell);
    }
    ctx.stroke();

    /* 星位 */
    var stars = [[3, 3], [11, 3], [3, 11], [11, 11], [7, 7]];
    ctx.fillStyle = cssv('--wood-star', 'rgba(70,42,16,.95)');
    for (var s = 0; s < stars.length; s++) {
      ctx.beginPath();
      ctx.arc(pad + stars[s][0] * cell, pad + stars[s][1] * cell, Math.max(2, cell * 0.11), 0, Math.PI * 2);
      ctx.fill();
    }

    /* 坐标 */
    if (App.S.showCoords) {
      ctx.fillStyle = cssv('--wood-text', 'rgba(74,44,18,.95)');
      ctx.font = '600 ' + Math.max(9, Math.round(cell * 0.42)) + 'px ui-monospace, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var cxi = 0; cxi < N; cxi++) {
        var px = pad + cxi * cell;
        ctx.fillText(COLS.charAt(cxi), px, pad * 0.42);
        ctx.fillText(COLS.charAt(cxi), px, pad + (N - 1) * cell + pad * 0.58);
      }
      for (var ryi = 0; ryi < N; ryi++) {
        var py = pad + ryi * cell;
        ctx.fillText(String(ryi + 1), pad * 0.45, py);
        ctx.fillText(String(ryi + 1), pad + (N - 1) * cell + pad * 0.55, py);
      }
    }

    /* 棋子 */
    var r = cell * 0.44;
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        var v = board[y * N + x];
        if (!v) continue;
        drawStone(ctx, pad + x * cell, pad + y * cell, r, v, 1);
      }
    }

    /* 获胜连线 */
    if (winLine && winLine.length >= 2) {
      var a = winLine[0], z = winLine[winLine.length - 1];
      ctx.save();
      ctx.strokeStyle = 'rgba(224,72,48,.9)';
      ctx.lineWidth = Math.max(3, cell * 0.16);
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(255,120,80,.8)';
      ctx.shadowBlur = cell * 0.3;
      ctx.beginPath();
      ctx.moveTo(pad + a.x * cell, pad + a.y * cell);
      ctx.lineTo(pad + z.x * cell, pad + z.y * cell);
      ctx.stroke();
      ctx.restore();
    }

    /* 最后落子红点 */
    if (App.S.showLast && lastMv) {
      ctx.fillStyle = '#e5484d';
      ctx.beginPath();
      ctx.arc(pad + lastMv.x * cell, pad + lastMv.y * cell, Math.max(2, cell * 0.13), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 推荐点标记：金色虚线圈 + 中心点 */
  function drawHint(ctx, cx, cy, r) {
    ctx.save();
    var col = cssv('--gold-hi', '#efb978');
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(2, r * 0.2);
    ctx.setLineDash([r * 0.55, r * 0.4]);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, r * 0.24), 0, Math.PI * 2);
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

    ctx.setTransform(bDpr, 0, 0, bDpr, 0, 0);
    var lastMv = G.moves.length ? G.moves[G.moves.length - 1] : null;
    paintBoard(ctx, bSize, bPad, bCell, G.board, (G.phase === 'over' ? G.winLine : null), lastMv);

    /* 提示推荐点 */
    if (hintPoint && G.phase === 'playing') {
      drawHint(ctx, bPad + hintPoint.x * bCell, bPad + hintPoint.y * bCell, bCell * 0.44);
    }

    /* 悬停预览 */
    if (hover && canHumanPlay() && G.board[hover.y * N + hover.x] === 0 && S.showPreview) {
      drawStone(ctx, bPad + hover.x * bCell, bPad + hover.y * bCell, bCell * 0.44, G.turn, 0.45);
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
    hintPoint = null;
    beep(600, 0.06, 'triangle', 0.045);
    afterMove();
  }

  function afterMove() {
    var G = Engine.state();
    App.persistGame();          /* 进行中存档 / 结束后清除 */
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
      hintPoint = null;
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
      if (!G.puzzle) App.recordGame(G);
      if (G.overBy === 'draw') beep(440, 0.18, 'triangle', 0.045);
      else if (G.mode === 'ai') {
        if (G.winner === G.playerColor) winJingle();
        else loseTone();
      } else winJingle();
    }
    /* 棋谱入历史（供回放 / 复盘） */
    if (!G.historySaved) {
      G.historySaved = true;
      lastRecordId = App.pushHistory(G);
      App.persistGame();
    }
    if (modalOpen()) return;

    var title, body;
    if (G.overBy === 'draw') {
      title = '🤝 和棋';
    } else if (G.puzzle) {
      title = G.winner === G.playerColor ? '🎉 残局通过！' : '😵 残局失败';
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
      stat(G.puzzle ? ('残局·' + G.puzzle.name) : (G.mode === 'pvp' ? '双人' : (DIFF_NAMES[G.difficulty] || '普通')), '模式') +
      stat(G.overBy === 'draw' ? '和' : (G.winner === 1 ? '黑胜' : '白胜'), '结果') +
      '</div>' +
      '<p class="hint mt">' + reason +
      (G.puzzle
        ? '，残局练习不计入战绩；可点「复盘」看 AI 对每一手的评价。'
        : (G.mode === 'ai'
          ? (G.winner === G.playerColor ? '，本局战绩 +1 胜。' : (G.winner === 0 ? '，记一次和棋。' : '，记一次负。'))
          : '，双人对局已计入统计。')) + '</p>';

    showModal(title, body, [
      { label: G.puzzle ? '再试一次' : '再来一局', cls: 'primary', fn: restartGame },
      { label: '🔍 复盘', cls: 'ghost', fn: function () { if (lastRecordId) nav('replay/' + lastRecordId); } },
      { label: '回首页', cls: 'ghost', fn: function () { nav(''); } }
    ]);
  }

  /* ---------------- 开局 / 重开 ---------------- */
  function startGame() {
    var S = App.S;
    var hc = (S.mode === 'ai' && (Number(S.handicap) === 2 || Number(S.handicap) === 3)) ? Number(S.handicap) : 0;
    stopAI();
    hover = null;
    hintPoint = null;
    Engine.newGame({ mode: S.mode, difficulty: S.difficulty, playerColor: S.playerColor, handicap: hc });
    App.persistGame();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  function restartGame() {
    var G = Engine.state();
    stopAI();
    hover = null;
    hintPoint = null;
    Engine.newGame(G && G.cfg ? G.cfg : { mode: App.S.mode, difficulty: App.S.difficulty, playerColor: App.S.playerColor });
    App.persistGame();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  /* 残局练习：从预置局面开局（玩家执黑） */
  function startPuzzle(id) {
    var p = findPuzzle(id);
    if (!p) return;
    stopAI();
    hover = null;
    hintPoint = null;
    Engine.newGame({ mode: 'ai', difficulty: p.difficulty || 'normal', playerColor: 'black', puzzle: p });
    App.persistGame();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  /* ---------------- 棋谱回放 / 复盘 ---------------- */
  function resolveReplay() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    var m = /^replay\/(.+)$/.exec(h);
    var id = m ? decodeURIComponent(m[1]) : '';
    if (!id) return null;
    if (replay && replay.game && replay.game.id === id) return replay;
    var g = App.findHistory(id);
    if (!g) return null;
    replay = { game: g, idx: g.moves.length, analysis: analyzeGame(g) };
    return replay;
  }

  function viewReplay() {
    var r = resolveReplay();
    if (!r) {
      return topbar('棋谱回放', '未找到这局棋谱', '', true) +
        '<div class="wrap narrow"><section class="panel"><h2>棋谱不存在</h2>' +
        '<p class="hint">可能已被新的棋谱挤掉（只保留最近 ' + 20 + ' 局）。</p>' +
        '<button class="btn primary" data-nav="">← 回首页</button></section></div>';
    }
    var g = r.game, total = g.moves.length, k = Math.max(0, Math.min(total, r.idx));
    var mv = k > 0 ? g.moves[k - 1] : null;
    var an = k > 0 && r.analysis ? r.analysis[k - 1] : null;
    var res = g.overBy === 'draw' ? '和棋' : ((g.winner === 1 ? '⚫ 黑胜' : '⚪ 白胜') + (g.overBy === 'resign' ? '（认输）' : ''));
    var kind = g.puzzle ? '残局' : (g.mode === 'pvp' ? '双人对战' : ('人机 · ' + (DIFF_NAMES[g.difficulty] || '普通')));

    var doubtN = 0, badN = 0;
    (r.analysis || []).forEach(function (a) {
      if (a.tag === 'doubt') doubtN++;
      else if (a.tag === 'bad' || a.tag === 'misswin' || a.tag === 'missdef') badN++;
    });

    var curHTML;
    if (!mv) {
      curHTML = '<div class="rv-analysis"><span class="dim">开局前 · 第 0 / ' + total + ' 手</span></div>';
    } else {
      var ti = TAGS[an && an.tag] || TAGS.ok;
      var showBest = an && an.best && (an.tag === 'bad' || an.tag === 'doubt' || an.tag === 'misswin' || an.tag === 'missdef');
      curHTML = '<div class="rv-analysis">' +
        '<span class="tag ' + ti[1] + '">' + ti[0] + '</span>' +
        '<span>第 ' + k + ' / ' + total + ' 手 · ' + (mv.c === 1 ? '黑' : '白') + ' ' + coordLabel(mv) + '</span>' +
        (showBest ? '<span class="dim">AI 推荐：<b class="gold-t">' + coordLabel(an.best) + '</b>（盘中虚线圈）</span>' : '') +
        '</div>';
    }

    var list = g.moves.map(function (m, i) {
      var a = r.analysis ? r.analysis[i] : null;
      var ti = a ? TAGS[a.tag] : null;
      var showTag = ti && a.tag !== 'good' && a.tag !== 'ok';
      return '<div class="mv rv-mv' + (i + 1 === k ? ' hl' : '') + '" data-act="replay-goto" data-idx="' + (i + 1) + '">' +
        '<span class="mvn">' + (i + 1) + '.</span>' +
        '<span class="mvc ' + (m.c === 1 ? 'c-b' : 'c-w') + '">' + (m.c === 1 ? '黑' : '白') + '</span>' +
        '<span class="mvc-pos">' + coordLabel(m) + '</span>' +
        (showTag ? '<span class="tag ' + ti[1] + '">' + ti[0] + '</span>' : '') +
        '</div>';
    }).join('') || '<div class="hint">这局没有落子记录。</div>';

    return topbar('棋谱回放', esc(kind + ' · ' + res + ' · ' + total + ' 手'), '', true) +
      '<div class="wrap narrow">' +
      '<div class="rv-layout">' +
      '<div class="rv-board-col">' +
      '<div class="rv-wrap" id="replayWrap"><canvas id="replayBoard"></canvas></div>' +
      '<div class="rv-controls">' +
      '<button class="btn" data-act="replay-first"' + (k <= 0 ? ' disabled' : '') + '>⏮ 开局</button>' +
      '<button class="btn" data-act="replay-prev"' + (k <= 0 ? ' disabled' : '') + '>◀ 上一步</button>' +
      '<button class="btn" data-act="replay-next"' + (k >= total ? ' disabled' : '') + '>下一步 ▶</button>' +
      '<button class="btn" data-act="replay-last"' + (k >= total ? ' disabled' : '') + '>终局 ⏭</button>' +
      '</div>' +
      curHTML +
      '<div class="row wrap mt" style="gap:8px">' +
      '<button class="btn ghost" data-nav="">← 首页</button>' +
      '</div>' +
      '</div>' +
      '<div class="rv-side">' +
      '<div class="logbox"><div class="lt">逐手评价（AI 复盘：失误 ' + badN + ' · 疑问 ' + doubtN + '）</div>' +
      '<div class="llist" id="replayList">' + list + '</div></div>' +
      '<div class="hint mt">点任意一手可跳到那一步；金色虚线圈是 AI 在当时更推荐的落点。</div>' +
      '</div>' +
      '</div></div>';
  }

  function drawReplay() {
    var r = replay;
    if (!r) return;
    var cv = $('replayBoard'), wrap = $('replayWrap');
    if (!cv || !cv.getContext || !wrap) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var availW = wrap.clientWidth || 420;
    var size = Math.max(240, Math.min(availW, 600));
    var dpr = window.devicePixelRatio || 1;
    cv.style.width = size + 'px';
    cv.style.height = size + 'px';
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);
    var pad = size * (App.S.showCoords ? 0.058 : 0.036);
    var cell = (size - 2 * pad) / (N - 1);

    var g = r.game, total = g.moves.length, k = Math.max(0, Math.min(total, r.idx));
    var b = Engine.emptyBoard();
    (g.preset || []).forEach(function (p) { b[p.y * N + p.x] = p.c; });
    for (var i = 0; i < k; i++) { b[g.moves[i].y * N + g.moves[i].x] = g.moves[i].c; }
    var last = k > 0 ? g.moves[k - 1] : null;
    var wl = null;
    if (k === total && g.overBy === 'win' && last) wl = Engine.checkWin(b, last.x, last.y, last.c);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintBoard(ctx, size, pad, cell, b, wl, last);

    /* 该手若是失误 / 疑问手，把 AI 当时推荐的落点也圈出来 */
    var an = k > 0 && r.analysis ? r.analysis[k - 1] : null;
    if (an && an.best && (an.tag === 'bad' || an.tag === 'doubt' || an.tag === 'misswin' || an.tag === 'missdef')) {
      if (b[an.best.y * N + an.best.x] === 0) {
        drawHint(ctx, pad + an.best.x * cell, pad + an.best.y * cell, cell * 0.44);
      }
    }
    var cur = $('replayList') ? $('replayList').querySelector('.mv.hl') : null;
    if (cur && cur.scrollIntoView) { try { cur.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
  }

  /* ---------------- 交互分发 ---------------- */
  function handleClick(e) {
    var navEl = e.target.closest('[data-nav]');
    if (navEl) { nav(navEl.getAttribute('data-nav')); return; }

    var segEl = e.target.closest('[data-seg]');
    if (segEl) {
      if (segEl.disabled) return;
      var key = segEl.getAttribute('data-seg'), val = segEl.getAttribute('data-val');
      if (key === 'handicap') {
        val = Number(val) || 0;
        App.S.handicap = val;
        if (val > 0 && App.S.mode === 'ai') App.S.playerColor = 'black';   /* 让子固定执黑 */
      } else {
        App.S[key] = val;
      }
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
          hintPoint = null;
          App.persistGame();
          beep(360, 0.07, 'triangle', 0.04);
          render();
          toast('已悔棋');
        } else {
          toast('当前无法悔棋');
        }
        break;
      }
      case 'hint': {
        var Gh = Engine.state();
        if (!Gh || Gh.phase !== 'playing') break;
        if (!canHumanPlay()) { toast('等 AI 落子后再用提示'); break; }
        if ((Gh.hintLeft || 0) <= 0) { toast('本局提示已用完（每局 3 次）'); break; }
        var hm = null;
        try { hm = AI.chooseMove(Gh, 'hard'); } catch (err) { hm = null; }
        if (!hm || Gh.board[hm.y * N + hm.x] !== 0) { toast('暂时给不出推荐点'); break; }
        Gh.hintLeft = (Gh.hintLeft || 0) - 1;
        hintPoint = { x: hm.x, y: hm.y };
        App.persistGame();
        beep(720, 0.06, 'sine', 0.035);
        toast('推荐落点：' + coordLabel(hm) + '（剩余 ' + Gh.hintLeft + ' 次，金色虚线圈）');
        render();
        break;
      }
      case 'start-puzzle':
        startPuzzle(actEl.getAttribute('data-id'));
        break;
      case 'replay-first':
        if (replay) { replay.idx = 0; render(); }
        break;
      case 'replay-prev':
        if (replay && replay.idx > 0) { replay.idx--; render(); }
        break;
      case 'replay-next':
        if (replay && replay.idx < replay.game.moves.length) { replay.idx++; render(); }
        break;
      case 'replay-last':
        if (replay) { replay.idx = replay.game.moves.length; render(); }
        break;
      case 'replay-goto': {
        if (replay) {
          var gi = Number(actEl.getAttribute('data-idx'));
          if (gi >= 0 && gi <= replay.game.moves.length) { replay.idx = gi; render(); }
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
      if (Engine.undo()) { hover = null; hintPoint = null; App.persistGame(); beep(360, 0.07, 'triangle', 0.04); render(); toast('已悔棋'); }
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
