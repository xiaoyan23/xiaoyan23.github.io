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
  var hintMove = null;        /* 对局提示 / 复盘推荐着我们：{from,to} */
  var replay = null;          /* 棋谱回放状态：{rec, step, review} */
  var multi = null;           /* 多人对战进行中的赛事：{id,time,size,names,matches,cur,stage} */
  var lobbyNames = null;      /* 多人开局录名字草稿（6 个槽位） */
  var lobbyByes = [0, 1];     /* 6 人赛自定义轮空玩家索引（默认前两位） */
  function multiSizeVal(v) {
    var n = Number(v);
    return (n === 4 || n === 6) ? n : 3;
  }
  var multiRankTab = 'hall';  /* 多人排行页签：hall 名人堂总榜 / events 历届记录 */
  var puzzleFilter = 'all';   /* 残局筛选：all / todo / done / 入门 / 进阶 / 高手 / 大师 */
  var histFilter = 'all';     /* 最近对局筛选：all / ai / pvp / multi */
  var manualFlip = null;      /* 棋盘手动翻转覆盖：null 跟随设置 / true / false */
  var curFlip = false;        /* 当前绘制与点击使用的翻转状态 */
  var clock = null;           /* 对局计时状态：{G, r, b, last} */

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(n) { return Number(n).toLocaleString('zh-CN'); }
  function $(id) { return document.getElementById(id); }

  /* 1.5px 等线宽单色线性图标，替代界面装饰性 Emoji（游戏内容符号除外） */
  var ICON_SVG = {
    check: '<path d="M20 6 9 17l-5-5"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 7v5l3 2"/>',
    target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    trophy: '<path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a3 3 0 0 0 3 3"/><path d="M17 6h3v2a3 3 0 0 1-3 3"/>',
    settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
    editor: '<path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m14 6 4 4"/>',
    alert: '<path d="M10.3 3.6 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.6a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    skipBack: '<path d="M19 20 9 12l10-8v16Z"/><path d="M5 19V5"/>',
    skipForward: '<path d="m5 4 10 8-10 8V4Z"/><path d="M19 5v14"/>',
    prev: '<path d="m15 18-6-6 6-6"/>',
    next: '<path d="m9 18 6-6-6-6"/>',
    play: '<path d="m6 4 14 8-14 8V4Z"/>'
  };
  function ic(name) {
    var p = ICON_SVG[name];
    return p ? '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>' : '';
  }

  function rankLabel(rank) {
    var names = ['冠军', '亚军', '季军', '第四名', '第五名', '第六名'];
    return (rank >= 1 && rank <= 6) ? names[rank - 1] : ('第 ' + rank + ' 名');
  }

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
    if (h === 'history') return 'history';
    if (h === 'replay') return 'replay';
    if (h === 'puzzles') return 'puzzles';
    if (h === 'multi-rank') return 'multi-rank';
    if (h === 'multi') return 'multi';
    if (h === 'editor') return 'editor';
    if (h === 'stats') return 'stats';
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
      if (!G || !G.started) { nav(''); v = 'menu'; }
    }
    if (v !== 'game' && v !== 'replay') { stopLoop(); stopTimers(); }
    if (v !== 'game') stopTimers();
    if (v === 'menu') app.innerHTML = viewMenu();
    else if (v === 'settings') app.innerHTML = viewSettings();
    else if (v === 'about') app.innerHTML = viewAbout();
    else if (v === 'history') app.innerHTML = viewHistory();
    else if (v === 'replay') app.innerHTML = viewReplay();
    else if (v === 'puzzles') app.innerHTML = viewPuzzles();
    else if (v === 'multi-rank') app.innerHTML = viewMultiRank();
    else if (v === 'multi') app.innerHTML = viewMultiLobby();
    else if (v === 'editor') app.innerHTML = viewEditor();
    else if (v === 'stats') app.innerHTML = viewStats();
    else app.innerHTML = viewGame();
    afterRender(v);
  }

  function afterRender(v) {
    if (v === 'game' || v === 'replay') {
      var ml = $('moveList');
      if (ml) ml.scrollTop = ml.scrollHeight;
      var cv = $('board');
      if (cv && v === 'game') cv.addEventListener('click', onBoardClick);
      layoutBoard();
      startLoop();
      if (v === 'game') ensureTurn();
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
      '<button type="button" class="brand-home' + (homeBtn ? ' has-label' : '') + '" data-nav="" title="回到中国象棋首页" aria-label="回到中国象棋首页">' +
      '<span class="logo">棋</span>' + (homeBtn ? '<span class="home-label">首页</span>' : '') + '</button>' +
      '<div class="brand-text"><h1>' + title + '</h1><div class="sub">' + sub + '</div></div></div>' +
      '<div class="topbar-acts">' + (actsHTML || '') + '</div></header>';
  }

  var MODES = {
    ai: { name: '人机对战', desc: '挑战三档 AI（轻松 / 普通 / 老手），可执红先手、执黑后手或随机执子。' },
    pvp: { name: '双人对战', desc: '同一台设备热座对弈，红黑轮流走子，适合面对面切磋。' },
    multi: { name: '多人对战', desc: '3 人轮流、4 人随机淘汰或 6 人 2 人轮空淘汰，每人先设名字，赛后自动生成排行榜并记录。' }
  };
  function isLocalMode(G) { return !!G && (G.mode === 'pvp' || G.mode === 'multi'); }
  var DIFF_NAMES = { easy: '轻松', normal: '普通', hard: '老手', master: '大师' };
  var SIDE_NAMES = { r: '红方', b: '黑方' };
  var SPEED_NAMES = { fast: '快', normal: '中', slow: '慢' };

  /* 界面配色（6 套低饱和色系；实际色值在 css/style.css 的 html[data-theme=…] 里，这里只管名字与预览色块） */
  var THEMES = [
    ['cinnabar', '朱墨赤金', '#121013', '#dcb887', '#e05252'],
    ['celadon',  '青瓷雾蓝', '#10161a', '#b8c4c7', '#86a8b8'],
    ['moss',     '苔绿',     '#111610', '#bdbb9f', '#9aa87f'],
    ['clay',     '豆沙赤陶', '#151110', '#cba995', '#c09a86'],
    ['mauve',    '藕荷紫灰', '#131016', '#c3b3c9', '#ae9cb8'],
    ['slate',    '墨玉青灰', '#111518', '#babdb9', '#9fabb3']
  ];
  function applyTheme() {
    var id = App.S.theme || 'cinnabar';
    var ok = THEMES.some(function (t) { return t[0] === id; });
    try { document.documentElement.setAttribute('data-theme', ok ? id : 'cinnabar'); } catch (e) {}
  }
  function themeCards() {
    var cur = App.S.theme || 'cinnabar';
    return '<div class="theme-grid">' + THEMES.map(function (t) {
      var on = cur === t[0];
      return '<button type="button" class="theme-card' + (on ? ' on' : '') + '" data-seg="theme" data-val="' + t[0] + '">' +
        '<span class="sw" style="background:linear-gradient(90deg,' + t[2] + ' 0 33%,' + t[3] + ' 33% 67%,' + t[4] + ' 67% 100%)"></span>' +
        '<span class="tn">' + t[1] + '</span>' + (on ? '<span class="tk">' + ic('check') + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function cssv(name, fb) {
    try {
      var v = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fb;
    } catch (e) { return fb; }
  }

  /* ---------------- 残局挑战（12 个经典杀法；红先，将死黑方过关） ---------------- */
  var PUZZLES = [
    {
      id: 'p1', name: '双车错', level: '进阶', par: 2, goal: '两步内将死',
      desc: '双车分占两翼交替将军，把黑将一步步逼上绝路。',
      rows: ['....k....', '.........', 'R.......R', '.........', '.........', '.........', '.........', '.........', '.........', '...K.....']
    },
    {
      id: 'p2', name: '马后炮', level: '入门', par: 1, goal: '一步将死',
      desc: '马控将门、炮借马架，一记闷宫杀。',
      rows: ['....k....', '.........', '....N....', '..C......', '.........', '.........', '.........', '.........', '.........', '...K.....']
    },
    {
      id: 'p3', name: '重炮', level: '进阶', par: 1, goal: '一步将死',
      desc: '两门炮叠在同一条纵线上，前炮作架、后炮发威，中路绝杀。',
      rows: ['....k....', '.........', '..N...N..', 'C........', '....C....', '.........', '.........', '.........', '.........', '...K.....']
    },
    {
      id: 'p4', name: '铁门栓', level: '进阶', par: 1, goal: '一步将死',
      desc: '车杀底士、马护九宫，把黑将死死栓在宫里。',
      rows: ['R..aka...', '.........', '..N......', '.........', '.........', '.........', '.........', '.........', '.........', '...K.....']
    },
    {
      id: 'p5', name: '卧槽马', level: '高手', par: 4, goal: '四步内将死',
      desc: '先走一步等着（帅六平五），再运马控位、伺机跳马卧槽绝杀。',
      rows: ['...aka...', '........R', '.........', '....N....', '.........', '.........', '.........', '.........', '.........', '...K.....']
    },
    {
      id: 'p6', name: '二鬼拍门', level: '高手', par: 4, goal: '四步内将死',
      desc: '双兵深入九宫联手，配马控肋，逐步破门成杀。',
      rows: ['....k....', '.........', '...P.....', '....P.N..', '.........', '.........', '.........', '.........', '.........', '...K.....']
    },
    {
      id: 'p7', name: '双马饮泉', level: '高手', par: 2, goal: '两步内将死',
      desc: '双马交替跃槽、互相借力控位，把黑将的退路一一封死。',
      rows: ['.N...k...', '.........', '.........', '.........', '........N', '.........', '.........', '.........', '....K....', '.........']
    },
    {
      id: 'p8', name: '钓鱼马', level: '高手', par: 2, goal: '两步内将死',
      desc: '车控将门、马跃高钓，马封住黑将两侧退路后两步成杀。',
      rows: ['....k....', 'R........', '........N', '.........', '.........', '.........', '.........', '.........', '.........', '...K.....']
    },
    {
      id: 'p9', name: '天地炮', level: '大师', par: 2, goal: '两步内将死',
      desc: '炮沉底线、车镇下二路，天地呼应，借将力两步绝杀。',
      rows: ['........C', '.....k...', '.........', '.........', '.........', '.........', '.........', '.........', '.........', '.R..K....']
    },
    {
      id: 'p10', name: '夹车炮', level: '大师', par: 2, goal: '两步内将死',
      desc: '双车左右夹击、炮镇中路，封死九宫退路，两步成杀。',
      rows: ['.........', '.........', '...k.....', '.........', '......R..', '.C.......', '..R......', '.........', '.....K...', '.........']
    },
    {
      id: 'p11', name: '三子归边', level: '大师', par: 2, goal: '两步内将死',
      desc: '车马炮三子合围一侧，车控将门、马炮接应，两步绝杀。',
      rows: ['.........', '.........', '...k.....', '........N', '......R..', '.........', '.........', '.........', '........C', '.....K...']
    },
    {
      id: 'p12', name: '单车破双士', level: '大师', par: 3, goal: '三步内将死',
      desc: '单车巧胜双士：车占中路逼将，再借帅力逐个破士，三步成杀。',
      rows: ['...a.....', '.....a...', '....k....', '.........', '.........', '.........', '.........', '.........', '.....K...', '........R']
    },
    {
      id: 'p13', name: '挂角马', level: '高手', par: 2, goal: '两步内将死',
      desc: '马控九宫要点，车封锁黑将退路，两步内将死黑方。',
      rows: ['.....k...', '.........', '.....a...', '...N.....', '.........', '.........', '........R', '.........', '.....K...', '.........']
    },
    {
      id: 'p14', name: '双马连将', level: '高手', par: 2, goal: '两步内将死',
      desc: '双马交替跃出控位，车在中路策应，两步连将成杀。',
      rows: ['...k.....', '.........', '.........', '.........', '...N.N...', '.........', '....R....', '....K....', '.........', '.........']
    },
    {
      id: 'p15', name: '白脸将', level: '进阶', par: 2, goal: '两步内将死',
      desc: '帅镇中路、车炮分控两翼，借将力两步成杀。',
      rows: ['.....a...', '........R', '...k.....', '.........', '.........', '.........', '.......C.', '....K....', '.........', '.........']
    },
    {
      id: 'p16', name: '双炮锁宫', level: '高手', par: 2, goal: '两步内将死',
      desc: '双炮呼应锁住九宫，车控要道，两步绝杀。',
      rows: ['.........', '...C.k...', '........R', '.........', '.........', '.........', '.C.......', '...K.....', '.........', '.........']
    },
    {
      id: 'p17', name: '车马冷着', level: '大师', par: 2, goal: '两步内将死',
      desc: '车马炮三子归边，车马先手封宫，炮远程接应，两步成杀。',
      rows: ['..NR.....', '.....k...', '.........', '.........', '.........', '.........', '.......C.', '...K.....', '.........', '.........']
    },
    {
      id: 'p18', name: '车炮抽杀', level: '高手', par: 2, goal: '两步内将死',
      desc: '车炮在中路抽将，马控侧翼退路，两步成杀。',
      rows: ['.........', '....k....', '.........', '....C....', '.N.......', '........R', '.........', '.........', '...K.....', '.........']
    },
    {
      id: 'p19', name: '双炮夹击', level: '大师', par: 3, goal: '三步内将死',
      desc: '两炮沉在中路两侧，车控将门，三步夹击成杀。',
      rows: ['.........', '.........', '....k....', '....C.R..', '.........', '.........', '.C.......', '.........', '.....K...', '.........']
    },
    {
      id: 'p20', name: '双兵破门', level: '大师', par: 3, goal: '三步内将死',
      desc: '车兵协同逼近九宫，双兵锁肋，逐步破门三步成杀。',
      rows: ['.........', '.........', '.R.a.k...', '......P..', '........P', '.........', '.........', '.........', '.........', '...K.....']
    },
    {
      id: 'p21', name: '车马兵杀', level: '高手', par: 2, goal: '两步内将死',
      desc: '车马兵分布两侧，先手封锁宫门，两步合围成杀。',
      rows: ['.....a...', '.........', '.....k...', '.........', 'PN.......', '.........', '........R', '.........', '.........', '...K.....']
    },
    {
      id: 'p22', name: '车马兵巧胜', level: '大师', par: 3, goal: '三步内将死',
      desc: '车马兵三子联动，先逼将位再逐步收紧包围圈，三步成杀。',
      rows: ['.........', '........R', '...a.kN..', '.........', '.........', '.P.......', '.........', '.........', '.........', '...K.....']
    },
    {
      id: 'p23', name: '双车胁士', level: '大师', par: 3, goal: '三步内将死',
      desc: '双车分占中路与肋道，逼将破士，三步成杀。',
      rows: ['....ka...', '....a....', '.........', '....R....', '.........', '.....R...', '.........', '.........', '.........', '....K....']
    },
    {
      id: 'p24', name: '车炮巧胜', level: '大师', par: 3, goal: '三步内将死',
      desc: '车炮分占纵横要道，先封九宫再逐步收紧，三步巧胜。',
      rows: ['.........', '..C......', '....k....', '.........', '..C......', '......R..', '.........', '.....K...', '.........', '.........']
    }
  ];
  function rowsToBoard(rows) {
    var b = new Array(90);
    for (var i = 0; i < 90; i++) b[i] = null;
    for (var r = 0; r < 10; r++) {
      for (var c = 0; c < 9; c++) {
        var ch = rows[r].charAt(c);
        if (ch !== '.') b[r * 9 + c] = ch;
      }
    }
    return b;
  }
  function findPuzzle(id) {
    for (var i = 0; i < PUZZLES.length; i++) if (PUZZLES[i].id === id) return PUZZLES[i];
    return null;
  }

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
    }).join('') +
      '<div class="mode-card pz-entry" data-nav="puzzles">' +
      '<div class="mname">残局挑战</div>' +
      '<div class="mdesc">' + PUZZLES.length + ' 个经典杀法残局（双车错 / 马后炮 / 重炮 / … / 双马饮泉 / 单车破双士），红先破局，成功即过关。</div></div>';

    var st = App.stats;
    var donePz = PUZZLES.filter(function (p) { return App.puzzleDone[p.id] !== undefined; }).length;
    var stats = '<div class="stat-grid">' +
      stat(fmt(st.games), '对局总数') +
      stat(fmt(st.wins), 'AI 胜') +
      stat(fmt(st.losses), 'AI 负') +
      stat(fmt(st.draws), '和棋') +
      stat(fmt(st.pvp), '双人对局') +
      stat(fmt(st.multi || 0), '多人对局') +
      '</div>' +
      '<div class="row wrap mt">' +
      '<button class="btn" data-nav="history">' + ic('history') + '最近对局（' + App.games.length + '）</button>' +
      '<button class="btn" data-nav="puzzles">' + ic('target') + '残局挑战（' + donePz + '/' + PUZZLES.length + '）</button>' +
      '<button class="btn" data-nav="multi-rank">' + ic('trophy') + '多人排行（' + App.multiRecords.length + '）</button>' +
      '<button class="btn ghost" data-nav="stats">数据统计</button>' +
      '<button class="btn ghost" data-act="share-card-stats">成绩分享卡</button>' +
      '<span class="hint">对局结束自动存档，可逐手回放、复盘评价与复制棋谱</span></div>';

    var isPvp = S.mode === 'pvp';
    var isMulti = S.mode === 'multi';
    var sideHint = isPvp
      ? '双人对战双方轮流走子，此项不生效'
      : '人机模式下你执哪一方（红方先行）';
    var settingBody;
    if (isMulti) {
      var msz = multiSizeVal(S.multiSize);
      var isTeam = msz === 4 || msz === 6;
      var isDoubleOn = msz === 4 && S.multiDouble === true;
      settingBody = '<div class="form-grid">' +
        field('人数',
          '<div class="seg">' + seg('multiSize', [[3, '3 人 · 轮流对战'], [4, '4 人 · 随机淘汰'], [6, '6 人 · 2 人轮空淘汰']], msz) + '</div>',
          '3 人：1 打 2 → 2 打 3 → 1 打 3；4 人：随机抽签，半决赛 → 决赛；6 人：2 人轮空，其余 4 人首轮随机两两对阵') +
        (msz === 3 ? field('双循环',
          '<div class="seg">' + seg('multiLoop', [[1, '开启'], [0, '关闭']], S.multiLoop ? 1 : 0) + '</div>',
          '开启后随机选 1 队，与另外两队各加赛 1 场（交换黑白），共 5 场；按场次合计胜场计算排名') : '') +
        (msz === 4 ? field('双败赛制',
          '<div class="seg">' + seg('multiDouble', [[1, '开启双败'], [0, '单败淘汰']], S.multiDouble ? 1 : 0) + '</div>',
          '开启后：胜者组半决赛 → 败者组首轮 → 胜者组决赛 → 败者组决赛 → 总决赛') : '') +
        (msz === 4 ? field('总决赛重置赛',
          '<div class="seg">' + seg('multiReset', [[1, '开启'], [0, '关闭']], S.multiReset !== false ? 1 : 0) + '</div>',
          '仅双败生效：败者组冠军赢下首场总决赛，则追加「总决赛・重置赛」（双方交换黑白）；关闭则首场总决赛胜者即冠军') : '') +
        (isTeam ? field('决赛赛制',
          '<div class="seg">' + seg('multiFinal', [['bo1', '一场定胜负'], ['bo3', '三局两胜']], S.multiFinal) + '</div>',
          isDoubleOn ? '4 人双败时三局两胜仅用于总决赛 / 重置赛；每局交换红黑' : '4 / 6 人赛决赛生效；三局两胜先赢两局者夺冠，每局交换红黑') : '') +
        (isTeam && !isDoubleOn ? field('季军赛',
          '<div class="seg">' + seg('multiThird', [[1, '设季军赛'], [0, '不设']], S.multiThird ? 1 : 0) + '</div>',
          '可选：设季军赛由两位半决赛负者决出第 3、4 名；不设则两位半决赛负者并列季军') : '') +
        (msz === 6 ? field('5–6 名战',
          '<div class="seg">' + seg('multiFifth', [[1, '设 5–6 名战'], [0, '不设']], S.multiFifth ? 1 : 0) + '</div>',
          '可选：设 5–6 名战由首轮两位负者决出第 5、6 名；不设则并列第五名') : '') +
        '</div>' +
        '<div class="hint mt">点击开始后先填写每位玩家的名字；6 人赛可在名字旁勾选 2 位轮空玩家，其余 4 人随机抽签两两对阵。</div>';
    } else {
      settingBody = '<div class="form-grid">' +
        field('AI 难度',
          '<div class="seg">' + seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手'], ['master', '大师']], S.difficulty) + '</div>',
          '轻松爱乱走 · 普通两层搜索 · 老手四层搜索会算杀') +
        field('执子',
          '<div class="seg">' + seg('side', [['r', '执红先手'], ['b', '执黑后手'], ['random', '随机']], S.side, isPvp) + '</div>',
          sideHint) +
        '</div>';
    }
    settingBody += '<div class="mt">' + field('提示次数',
      '<div class="seg">' + seg('hintLimit', [[0, '不限'], [3, '3 次'], [5, '5 次'], [10, '10 次']], Number(S.hintLimit)) + '</div>',
      '每局可点「提示」看 AI 推荐着法；默认不限次数，开赛前可改为每局限 3 / 5 / 10 次') + '</div>';

    return topbar('中国象棋', '小严23 · 楚河汉界 · V0.4.1.1',
      '<button class="btn ghost" data-nav="settings">' + ic('settings') + '设置</button>' +
      '<button class="btn ghost" data-nav="about">' + ic('info') + '关于</button>', false) +
      '<div class="wrap narrow">' +
      '<div class="menu-hero"><div class="logo-big">車 馬 炮</div>' +
      '<h1>中国象棋</h1><div class="sub">楚河汉界 · 红黑对决 · 纯本地运行 · 不联网 · 数据只存浏览器</div></div>' +

      '<section class="panel"><h2>选择模式</h2>' +
      '<div class="mode-grid">' + modeCards + '</div>' +
      '<div class="row wrap mt" style="justify-content:center">' +
      '<button class="btn ghost" data-act="daily-puzzle">' + ic('calendar') + '今日残局</button>' +
      '<button class="btn ghost" data-nav="editor">' + ic('editor') + '自定义摆棋</button></div></section>' +

      '<section class="panel"><h2>开局设置 <span class="dim">（会记住为默认值）</span></h2>' +
      settingBody +
      '<div class="mt">' +
      resumeBtn() +
      '<button class="btn primary big" data-act="start-game">' + ic('play') + (isMulti ? '设置名字，开始对战' : '开始游戏') + '</button></div>' +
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
    if (G.puzzle) {
      return '<button class="btn good big" data-act="resume-game" style="margin-right:10px">' +
        ic('play') + '继续残局（' + G.puzzle.name + '）</button>';
    }
    if (G.mode === 'multi' && multi) {
      var m = multi.matches[multi.cur];
      return '<button class="btn good big" data-act="resume-game" style="margin-right:10px">' +
        ic('play') + '继续多人对战（' + m.short + ' · ' + esc(multi.names[m.red]) + ' vs ' + esc(multi.names[m.black]) + '）</button>';
    }
    var modeName = G.mode === 'pvp' ? '双人对战' : '人机对战';
    var round = Math.floor(G.history.length / 2) + 1;
    return '<button class="btn good big" data-act="resume-game" style="margin-right:10px">' +
      ic('play') + '继续对局（' + modeName + ' · 第 ' + round + ' 回合）</button>';
  }

  /* ---------------- 设置页 ---------------- */
  function viewSettings() {
    var S = App.S, st = App.stats;
    return topbar('设置', '所有选项即时保存到本机', '', true) +
      '<div class="wrap narrow">' +

      '<section class="panel"><h2>对局参数 <span class="dim">（开始菜单同款，改这里也一样）</span></h2>' +
      '<div class="form-grid">' +
      field('AI 难度',
        '<div class="seg">' + seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手'], ['master', '大师']], S.difficulty) + '</div>',
        '人机对战时 AI 的棋力') +
      field('执子',
        '<div class="seg">' + seg('side', [['r', '执红先手'], ['b', '执黑后手'], ['random', '随机']], S.side) + '</div>',
        '人机对战下你执哪一方；双人对战不生效') +
      field('AI 思考节奏',
        '<div class="seg">' + seg('aiSpeed', [['fast', '快'], ['normal', '中'], ['slow', '慢']], S.aiSpeed) + '</div>',
        'AI 落子前的停顿：快约 0.3 秒 / 中约 0.6 秒 / 慢约 1 秒') +
      field('提示次数',
        '<div class="seg">' + seg('hintLimit', [[0, '不限'], [3, '3 次'], [5, '5 次'], [10, '10 次']], Number(S.hintLimit)) + '</div>',
        '每局可点「提示」看 AI 推荐着法；默认不限次数，可改为每局限 3 / 5 / 10 次') +
      field('棋盘视角',
        '<div class="seg">' + seg('boardFlip', [['auto', '执黑自动翻转'], ['on', '始终翻转'], ['off', '不翻转']], S.boardFlip || 'auto') + '</div>',
        '人机执黑时自动从黑方视角看棋盘；对局与回放中还可随时点「翻转棋盘」手动切换') +
      '</div></section>' +

      '<section class="panel"><h2>界面配色 <span class="dim">（6 套低饱和色系 · 点选即时生效）</span></h2>' +
      themeCards() +
      '<div class="hint mt">界面底色、按钮、棋谱与棋盘木纹会整体换色；红黑棋子保持经典配色。选择会记在本机。</div>' +
      '</section>' +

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
      switchRow('mateWarn', '杀棋预警', '轮到你走棋时若对方下一步可直接绝杀，操作栏显示红色警告与威胁着法') +
      switchRow('longCheckRule', '长将 / 长捉判负', '开启后三次重复不再一律判和：循环内一方连续将军判长将负、连续捉子判长捉负（简化规则）；关闭时重复局面判和') +
      '</section>' +

      '<section class="panel"><h2>对局计时 <span class="dim">（可选 · 包干制）</span></h2>' +
      switchRow('clockOn', '启用对局计时', '轮到谁走棋谁的时间倒计时，单方时间用完即超时判负；残局挑战不计时，切出页面或弹窗时自动暂停') +
      '<div class="switch-row"><div><div class="sr-t">每方时限</div>' +
      '<div class="sr-d">5 / 10 / 15 分钟包干，超时判负；多人赛会记录每场用时</div></div>' +
      '<div class="seg">' + seg('clockMin', [[5, '5 分钟'], [10, '10 分钟'], [15, '15 分钟']], Number(S.clockMin)) + '</div></div>' +
      '</section>' +

      '<section class="panel"><h2>数据 <span class="dim">（仅存在本机浏览器）</span></h2>' +
      '<div class="stat-grid">' +
      stat(fmt(st.games), '对局总数') + stat(fmt(st.wins), 'AI 胜') +
      stat(fmt(st.losses), 'AI 负') + stat(fmt(st.draws), '和棋') +
      stat(fmt(st.pvp), '双人对局') + stat(fmt(st.multi || 0), '多人对局') +
      '</div>' +
      '<div class="row wrap mt">' +
      '<button class="btn" data-nav="stats">查看数据统计（趋势 / 分布 / 热力图）</button>' +
      '<button class="btn ghost" data-act="share-card-stats">成绩分享卡</button>' +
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
      v: 'V0.4.1.1', date: '2027-01-03', cur: true, items: [
        '新增棋盘视角设置（执黑自动翻转 / 始终翻转 / 不翻转）与对局、回放内「翻转棋盘」按钮；人机执黑默认自动从黑方视角看棋盘',
        '残局挑战扩至 24 关：新增挂角马、双马连将、白脸将、双炮锁宫、车马冷着、车炮抽杀、双炮夹击、双兵破门、车马兵杀、车马兵巧胜、双车胁士、车炮巧胜，每关均校验合法性与最小将杀步数；新增三星评价、上中下篇章节分组与下一关连续挑战',
        '残局页新增通关进度条与筛选（全部 / 未通关 / 已通关 / 入门 / 进阶 / 高手 / 大师）；最近对局新增模式筛选与单局删除',
        'AI 新增「大师」档（深度 5 + 开局库）与 7 条常见开局；对局中自动识别开局并显示名称',
        '复盘增强：新增形势曲线（红方视角）、关键失误一键跳转与当前手推荐变化（3 手）',
        '自定义残局工坊 2.0：支持残局名称、局面合法性与将死 / 困毙校验、我的残局管理，以及 CQ1: 分享码生成与导入',
        '棋谱与成绩分享：最近对局支持棋谱文本导出（txt）/ 复制 / 导入；单局、统计页与终局弹窗可生成 720×960 成绩分享卡图片',
        '新增独立「数据统计」页：胜率趋势、对局分布、平均 / 最短 / 最长步数、开局统计与棋盘热力图；手机端顶栏改为单行紧凑布局'
      ]
    },
    {
      v: 'V0.3.2.10', date: '2027-01-02', cur: false, items: [
        '界面按 de-ai-ui 规范做一轮去 AI 味优化：保留柔光玻璃与 6 套主题色，统一现代无衬线字体栈与全局 tabular-nums 等宽数字',
        '间距、圆角与描边按 8px 栅格收敛：面板 14px、弹窗 16px、按钮 10px、内卡片 12px、标签 6–8px；降低成功 / 认输按钮与杀棋预警的饱和度并收敛多余发光',
        '界面装饰 Emoji 与感叹号清理为 1.5px 单色线性 SVG 图标（设置 / 关于 / 今日残局 / 自定义摆棋 / 最近对局 / 残局挑战 / 多人排行 / 回放控制等），排行榜改用冠军 / 亚军 / 季军 / 第四名等文字名次',
        '补充按钮与卡片焦点可见样式、尊重 prefers-reduced-motion，并修正残局页提示次数说明为按开局设置（默认不限）'
      ]
    },
    {
      v: 'V0.3.2.9', date: '2027-01-01', cur: false, items: [
        '顶栏去除底部横线与阴影，改由向下延伸 14px 的渐变模糊层（blur 28px + saturate 165%）自然淡出，与背景画面几乎无缝过渡；标题增加深色文字阴影',
        '残局挑战由 6 关扩展至 12 关：新增双马饮泉、钓鱼马、天地炮、夹车炮、三子归边、单车破双士，每关均校验最小将杀步数；卧槽马、二鬼拍门同步修正为目标步数 4 步，入口关卡数与残局页副标题改为动态显示',
        '残局防守 AI 升级为专用 puzzle 难度：搜索深度 5、静态搜索 5 层、思考时限 2200ms，拦截与解杀更顽强',
        '顶栏通透玻璃按钮与 6 套配色保持原有适配，不支持 backdrop-filter 的浏览器回退为无底边硬线的深色渐隐顶栏'
      ]
    },
    {
      v: 'V0.3.2.7', date: '2027-01-01', cur: false, items: [
        '顶部栏柔光玻璃改为整块纵向渐变：越靠顶部越不透明、背景模糊越强，越靠底部越透明、模糊越轻，中间平滑过渡（顶部约 90% → 中部约 58% → 底部约 24% 不透明）',
        '背景模糊由 .topbar::before 承载（blur 24px + saturate 155%），并用 mask-image 让模糊自上而下由强变弱；父级 isolation: isolate 保证模糊层位于文字与按钮下方',
        '顶栏按钮（设置 / 关于 / 返回等）与左上角「棋」图标按钮单独适配通透玻璃：低透明度白色渐变底、白色高光描边、内高光、轻阴影与深色文字阴影，悬停略微提亮并强化边框高光',
        '6 套界面配色沿用主题变量自动适配渐变色调；不支持 backdrop-filter 的浏览器回退为不透明顶栏'
      ]
    },
    {
      v: 'V0.3.2.6', date: '2026-12-30', cur: false, items: [
        '新增「杀棋预警」：轮到你走棋时若对方下一步可直接绝杀，操作栏会显示红色警告与对方威胁着法；走子后若留给对方一步杀也会立即提示（设置页可关闭）',
        '新增「长将 / 长捉判负」可选开关（默认关闭）：开启后三次重复局面不再一律判和，循环内一方连续将军判长将负、连续捉子判长捉负，并显示具体判罚原因',
        '新增「每日残局」：按日期每天自动轮换一关经典残局，展示今日残局卡片与今日通关状态，完成会记录当天结果',
        '新增「自定义摆棋」：可自由摆放红黑棋子、选择先行方与对战模式（双人 / 人机执红 / 人机执黑），支持保存、载入、删除最多 12 个自定义局面',
        '修复终局判定过早：终局前重新校验王位并完整枚举合法应手（例如用士吃车后再被另一车将死时，不会跳过士吃车这一轮），仅在真正无合法着法时才判将死 / 困毙'
      ]
    },
    {
      v: 'V0.3.0.5', date: '2026-12-30', cur: false, items: [
        '左上角「棋」图标改为可点击按钮：任意页面点击图标即可直接回到中国象棋默认首页（不跳转项目合集目录），子页面图标旁附「首页」提示',
        '柔光玻璃样式扩展到更多界面：主要面板、对局操作栏、棋谱栏、棋盘外框、弹窗、首页模式卡、统计与记录卡片、残局 / 多人卡片统一改为半透明底 + 背景模糊 + 细高光描边',
        '6 套界面配色同步适配玻璃色调，保持深色半透明底与原有高对比文字，主题只调整色调与描边，不影响文字可读性；不支持毛玻璃的浏览器自动退回纯色'
      ]
    },
    {
      v: 'V0.3.0', date: '2026-12-30', cur: false, items: [
        '4 人多人对战新增「双败淘汰」可选赛制（默认关闭）：胜者组半决赛 2 场 → 败者组首轮 → 胜者组决赛 → 败者组决赛 → 总决赛；开启双败时不设季军赛，自动隐藏并强制关闭季军赛开关',
        '双败新增「总决赛重置赛」可选开关（默认开启）：败者组冠军赢下首场总决赛时，追加「总决赛・重置赛」并交换黑白；关闭时首场总决赛胜者即冠军；三局两胜仅用于总决赛 / 重置赛',
        '3 人多人对战新增「双循环」可选开关（默认关闭）：开赛随机选 1 队与另外两队各加赛 1 场并交换黑白，共 5 场；排名仍按积分 → 胜场，相互胜负改为按多场交手胜场合计比较',
        '4 人单败淘汰改为 type 驱动并对齐季军赛可选（关闭时两位半决赛负者并列第 3）；多人历届记录保存双败 / 重置赛 / 双循环 / 额外加赛与季军赛字段，标题标注赛制与重置赛开・关',
        '多人排行与名人堂自动累计新赛制每场胜负；排行榜完整排出双败淘汰 1–4 名（总决赛胜者冠军、败者组决赛负者季军、败者组首轮负者第四名）',
        '修复将军与终局判定：走子后对方若进入完全死棋（将死或困毙、无任何合法着法）立即自动判负并结束对局，且优先于 120 半回合无吃子 / 三次重复判和'
      ]
    },
    {
      v: 'V0.2.8', date: '2026-12-30', cur: false, items: [
        '多人对战新增「6 人 · 2 人轮空淘汰」赛制：开赛前在玩家名字旁点击「轮空」自定义 2 位轮空玩家（默认前两位），其余 4 人随机抽签两两打首轮；首轮两场胜者分别与两位轮空玩家打半决赛，胜者进决赛',
        '6 人赛可选「季军赛」与「5–6 名战」：设季军赛则两位半决赛负者决出第 3、4 名，设 5–6 名战则首轮两位负者决出第 5、6 名；不设则对应两位玩家并列名次',
        '4 人赛「季军赛」调整为可选（默认开启）：不设时两位半决赛负者并列季军（四强），设时完整排出第 3、4 名；4/6 人赛决赛均支持一场定胜负 / 三局两胜',
        '6 人赛完整记录到多人排行与名人堂：历届记录标注轮空玩家、每场对阵结果与用时，排行榜完整排出 1–6 名（或并列名次）'
      ]
    },
    {
      v: 'V0.2.6', date: '2026-12-30', cur: false, items: [
        '新增「多人对战」模式（独立于人机 / 双人）：3 人轮流对战（1 打 2 → 2 打 3 → 1 打 3，红黑轮换）；4 人随机抽签淘汰赛（半决赛 → 季军赛 → 决赛，和棋加赛）',
        '多人开局先录名字：进入多人模式后每人填写自己的名字，重名 / 空白会提示，全部填好才开始对战',
        '4 人赛新增季军赛：半决赛负者再打一场决出第 3 名，排行榜完整排出 1–4 名；决赛可选「一场定胜负 / 三局两胜」（三局两胜先赢两局夺冠、每局交换红黑）',
        '对局中显示当前对阵与轮到谁走棋；支持认输、求和、悔棋与本场重开（淘汰赛和棋自动安排换色加赛）',
        '赛后自动生成排行榜：3 人按积分（胜 2 平 1 负 0）→ 胜场 → 相互胜负排名；4 人为冠军 / 亚军 / 季军 / 第四名',
        '新增「多人排行」数据记录页：历届赛事名次、每场对阵结果、用时与时间保存在本机（最多 30 届），并新增「名人堂总榜」按名字累计夺冠、前二、参赛届数与胜率',
        '新增可选「对局计时」（设置页开启）：5 / 10 / 15 分钟包干，轮到谁走棋谁倒计时，超时判负；多人赛每场记录用时，残局挑战不计时',
        '走子提示默认不限次数：开局前可在「开局设置 / 设置页」的「提示次数」选择 不限（默认）/ 3 次 / 5 次 / 10 次，对局中按所选次数提示并在按钮上显示剩余次数',
        '多人对局也计入最近对局存档与多人场次；首页/设置页新增多人排行入口与多人场次统计'
      ]
    },
    {
      v: 'V0.1.9', date: '2026-12-30', items: [
        '顶部栏（设置 / 关于等按钮所在区域）改为柔光玻璃样式：半透明底色 + 背景模糊 + 顶部细高光与轻投影，滚动时内容从毛玻璃后透出',
        '顶部栏按钮改为半透明玻璃描边按钮，悬停提亮；6 套界面配色同步适配玻璃色调',
        '页面背景顶部加一层随主题色变化的柔和光晕；不支持毛玻璃的浏览器自动退回纯色顶栏'
      ]
    },
    {
      v: 'V0.1.8', date: '2026-12-29', items: [
        '界面配色扩展：设置页新增「界面配色」，6 套低饱和色系（朱墨赤金默认 / 青瓷雾蓝 / 苔绿 / 豆沙赤陶 / 藕荷紫灰 / 墨玉青灰），底色、按钮、棋谱与棋盘木纹整体换色',
        '对局存档与棋谱回放：对局结束自动存到本机（最近 20 局），首页「最近对局」可逐手回放（首手/上一手/下一手/末手、方向键、点着法跳转），并一键复制整局中文棋谱',
        '走子提示与复盘评价：对局中可点「提示」看 AI 推荐着法（每局 3 次，棋盘金色虚线圈标出）；终局后可进「复盘评价」，逐手标出制胜手 / 好棋 / 可行 / 疑问手 / 失误手 / 漏防 / 错失胜机，并给出推荐着法',
        '残局挑战：6 个经典杀法残局（双车错 / 马后炮 / 重炮 / 铁门栓 / 卧槽马 / 二鬼拍门），你执红、AI 执黑防守，将死黑方即过关，记录通关与步数',
        '修复首页「继续对局」在残局挑战中的文案显示'
      ]
    },
    {
      v: 'V0.1.5', date: '2026-12-07', items: [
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
      '<p class="muted">一个纯本地运行的中国象棋网页：楚河汉界、红黑对决，规则完整、AI 四档可选。' +
      '所有对局都在你的浏览器里进行——不联网、不上传、不依赖任何外部资源，数据只保存在本机浏览器的 localStorage 中。</p>' +
      '<div class="row wrap mt" style="gap:16px">' +
      '<span class="hint">版本 <b class="gold-t">V0.4.1.1</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：单机 · 纯本地存档</span>' +
      '</div></section>' +
      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +
      '<section class="panel"><h2>更新日志 <span class="dim">当前版本 V0.4.1.1（0.x 为公测阶段）</span></h2>' +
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

  function movesHTMLReplay(moves, step) {
    if (!moves.length) return '<div class="hint">还没有走子，红方先行。</div>';
    var rows = '';
    for (var i = 0; i < moves.length; i += 2) {
      var no = i / 2 + 1;
      var red = moves[i] ? (moves[i].n || '') : '';
      var black = (i + 1 < moves.length) ? (moves[i + 1].n || '') : '';
      var cur = (step > 0 && Math.ceil(step / 2) === no) ? ' cur' : '';
      rows += '<div class="mv-row' + cur + '"><span class="mv-no">' + no + '.</span>' +
        '<span class="mv-r">' + esc(red) + '</span>' +
        '<span class="mv-b">' + esc(black) + '</span></div>';
    }
    return rows;
  }

  function hintUnlimited(G) {
    return !G || G.hintLeft === undefined || G.hintLeft === null || G.hintLeft < 0;
  }
  function hintDisabled(G) {
    if (!G || G.over || thinking) return true;
    if (!hintUnlimited(G) && !(G.hintLeft > 0)) return true;
    if (G.mode === 'ai' && G.turn !== G.humanSide) return true;
    return false;
  }

  /* ---------------- 对局计时（可选的每方包干时间） ---------------- */
  function nowMs() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }
  function clockFullMs() {
    var m = Number(App.S.clockMin);
    if ([5, 10, 15].indexOf(m) < 0) m = 10;
    return m * 60000;
  }
  function fmtClock(ms) {
    ms = Math.max(0, ms || 0);
    var total = Math.ceil(ms / 1000);
    var m = Math.floor(total / 60), s = total % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function fmtDur(ms) {
    ms = Math.max(0, ms || 0);
    var total = Math.round(ms / 1000);
    var m = Math.floor(total / 60), s = total % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function clockEnsure() {
    var G = Engine.state();
    if (!App.S.clockOn || !G || !G.started || G.puzzle) { clock = null; return null; }
    if (!clock || clock.G !== G) {
      var ms = clockFullMs();
      clock = { G: G, r: ms, b: ms, last: nowMs() };
    }
    return clock;
  }
  function clockReset() { clock = null; }
  function updateClockDom() {
    var G = Engine.state();
    if (!G || !clock) return;
    var rEl = $('clockRVal'), bEl = $('clockBVal');
    if (rEl) rEl.textContent = fmtClock(clock.r);
    if (bEl) bEl.textContent = fmtClock(clock.b);
    var rB = $('clockRBox'), bB = $('clockBBox');
    if (rB) rB.className = 'clock-item' + (G.turn === 'r' && !G.over ? ' active' : '') + (clock.r <= 10000 ? ' low' : '');
    if (bB) bB.className = 'clock-item' + (G.turn === 'b' && !G.over ? ' active' : '') + (clock.b <= 10000 ? ' low' : '');
  }
  /* 返回 true 表示本次触发了超时终局（已重绘，调用方应停止当前帧循环） */
  function clockTick(nowArg) {
    var G = Engine.state();
    if (!App.S.clockOn || !G || G.puzzle || G.over || currentView() !== 'game') return false;
    var c = clockEnsure();
    if (!c || G.over) return false;
    var now = (typeof nowArg === 'number') ? nowArg : nowMs();
    if (modalOpen()) { c.last = now; return false; }
    var dt = now - c.last;
    if (dt <= 0) return false;
    if (dt > 1000) { c.last = now; return false; }   /* 切后台 / 暂停过久不扣时 */
    c.last = now;
    var side = G.turn;
    c[side] = Math.max(0, c[side] - dt);
    updateClockDom();
    if (c[side] <= 0) {
      Engine.timeout(G, side);
      sel = null; selTargets = []; hintMove = null;
      stopTimers();
      beep(200, 0.35, 'sawtooth', 0.06);
      render();
      endGame();
      return true;
    }
    return false;
  }

  var mateCache = {};
  function findMateInOne(pos, attacker) {
    if (!pos || pos.over) return null;
    var key = Engine.hashPos(pos) + '|' + attacker;
    if (mateCache[key] !== undefined) return mateCache[key];
    var moves = Engine.legalMoves(pos, attacker), found = null;
    for (var i = 0; i < moves.length; i++) {
      var mv = moves[i];
      var note = Engine.notation(pos, mv.from, mv.to);
      var u = Engine.make(pos, mv);
      var opp = Engine.enemy(attacker);
      var mate = Engine.kingAttacked(pos, opp) && Engine.legalMoves(pos, opp).length === 0;
      Engine.unmake(pos, mv, u);
      if (mate) { found = { from: mv.from, to: mv.to, note: note, notation: note }; break; }
    }
    if (Object.keys(mateCache).length > 300) mateCache = {};
    mateCache[key] = found;
    return found;
  }

  function historyNotations(G) {
    if (!G || G.puzzle || !G.history || !G.history.length) return [];
    var b = G.cfg && G.cfg.board;
    if (b) for (var i = 0; i < 90; i++) if (b[i] !== Engine.INITIAL[i]) return [];
    try {
      var p = Engine.replayAt(G.history, G.history.length);
      return p.history.map(function (h) { return h.notation; });
    } catch (e) { return []; }
  }

  function viewGame() {
    var G = Engine.state();
    var isPuzz = !!G.puzzle;
    var isPvp = G.mode === 'pvp';
    var isMulti = G.mode === 'multi';
    var isLocal = isPvp || isMulti;
    var mm = (isMulti && multi) ? multi.matches[multi.cur] : null;
    var redName = mm ? multi.names[mm.red] : sideName('r');
    var blackName = mm ? multi.names[mm.black] : sideName('b');
    function pname(side) {
      if (isMulti && mm) return side === 'r' ? redName : blackName;
      return sideName(side);
    }
    var modeName = isMulti ? '多人对战' : (isPvp ? '双人对战' : '人机对战');
    var sideDesc = isPvp ? '双人热座 · 双方轮流走子'
      : (isMulti ? '多人热座 · 按赛程轮流' : (G.humanSide === 'r' ? '你执红方（红先）' : '你执黑方'));
    var round = Math.floor(G.history.length / 2) + 1;
    var sub;
    if (isPuzz) sub = G.puzzle.name + ' · ' + G.puzzle.goal + ' · 参考 ' + G.puzzle.par + ' 步杀';
    else if (isMulti && mm) {
      var multiModeTag = multi.size === 3 ? (multi.loop ? '双循环' : '轮流对战')
        : (multi.size === 4 && multi.double ? '双败淘汰' : '随机淘汰');
      sub = '多人对战 · ' + multi.size + ' 人' + multiModeTag +
        (multi.size === 6 && multi.byes ? '（轮空 ' + esc(multi.names[multi.byes[0]]) + ' / ' + esc(multi.names[multi.byes[1]]) + '）' : '') +
        ' · ' + mm.label + ' · ' + esc(redName) + '（红） vs ' + esc(blackName) + '（黑）';
    } else sub = modeName + ' · ' + sideDesc +
        (isPvp ? '' : ' · AI ' + DIFF_NAMES[G.cfg.difficulty]) +
        ' · 第 ' + round + ' 回合';

    var acts = isPuzz
      ? '<button class="btn ghost" data-nav="puzzles">关卡列表</button>'
      : '<button class="btn ghost icon-btn" data-nav="settings" title="设置" aria-label="设置">' + ic('settings') + '</button>' +
        '<button class="btn ghost icon-btn" data-nav="about" title="关于" aria-label="关于">' + ic('info') + '</button>' +
        '<button class="btn ghost" data-nav="">回首页</button>';

    /* 状态行 */
    var status;
    if (G.over) {
      var winTxt = G.winner ? (isMulti ? esc(pname(G.winner)) + '（' + sideName(G.winner) + '）获胜' : sideName(G.winner) + '获胜') : '和棋';
      status = '对局结束 · ' + winTxt;
    } else if (thinking) {
      status = 'AI 思考中…';
    } else {
      status = '轮到 ' + (isMulti && mm ? '<b>' + esc(pname(G.turn)) + '</b>（' + sideName(G.turn) + '）' : sideName(G.turn)) + ' 走棋';
      if (Engine.isCheck(G.turn, G)) status += ' · <b class="red-t">将军</b>';
    }

    /* 操作按钮 */
    var hasHumanMove = false;
    for (var i = 0; i < G.history.length; i++) if (G.history[i].side === G.humanSide) hasHumanMove = true;
    var canUndo = !G.over && G.history.length > 0 && (isLocal || hasHumanMove);
    var hintLeft = G.hintLeft || 0;
    var hintUnlimitedNow = hintUnlimited(G);
    var hintBtn = '<button class="btn" data-act="hint"' + (hintDisabled(G) ? ' disabled' : '') + '>提示（' + (hintUnlimitedNow ? '不限' : hintLeft) + '）</button>';
    var clockHTML = '';
    if (App.S.clockOn && !isPuzz) {
      var ck = clockEnsure();
      var rMs = ck ? ck.r : clockFullMs();
      var bMs = ck ? ck.b : clockFullMs();
      clockHTML = '<div class="clock-bar" id="clockBar">' +
        '<span class="clock-item' + (G.turn === 'r' && !G.over ? ' active' : '') + (rMs <= 10000 ? ' low' : '') + '" id="clockRBox">红 <b id="clockRVal">' + fmtClock(rMs) + '</b></span>' +
        '<span class="clock-item' + (G.turn === 'b' && !G.over ? ' active' : '') + (bMs <= 10000 ? ' low' : '') + '" id="clockBBox">黑 <b id="clockBVal">' + fmtClock(bMs) + '</b></span>' +
        '</div>';
    }
    /* 杀棋预警：轮到我方走棋时，检查对方在当前局面上是否已有一步绝杀的威胁 */
    var mateWarnHTML = '';
    if (App.S.mateWarn && !G.over && !thinking && !isPuzz && !replay &&
        (isLocal || G.turn === G.humanSide)) {
      var mt = findMateInOne(G, Engine.enemy(G.turn));
      if (mt) {
        var attackerName = isMulti && mm ? esc(pname(Engine.enemy(G.turn))) : sideName(Engine.enemy(G.turn));
        mateWarnHTML = '<div class="mate-warn">' + ic('alert') + '杀棋预警：' + attackerName +
          ' 存在一步绝杀威胁（如「' + esc(mt.note) + '」），请先化解威胁或应将。</div>';
      }
    }
    var bar = '<div class="actionbar">' +
      '<div class="status-line">' + status + '</div>' +
      (function () {
        var op = AI.identifyOpening(historyNotations(G));
        return op ? '<div class="opening-tip">开局：<b>' + esc(op) + '</b></div>' : '';
      })() +
      mateWarnHTML +
      clockHTML +
      '<div class="act-btns">' +
      '<button class="btn" data-act="flip-board">翻转棋盘</button>' +
      hintBtn +
      '<button class="btn" data-act="undo"' + (canUndo ? '' : ' disabled') + '>悔棋</button>' +
      '<button class="btn" data-act="restart">' + (isPuzz ? '重来' : (isMulti ? '重开本场' : '重新开始')) + '</button>' +
      (isPuzz ? '' :
        '<button class="btn danger" data-act="resign"' + (G.over ? ' disabled' : '') + '>认输</button>' +
        '<button class="btn good" data-act="draw"' + (G.over ? ' disabled' : '') + '>求和</button>') +
      '</div></div>';

    var info;
    if (isPuzz) {
      info = '<div class="panel side-info">' +
        '<div>关卡：<b>' + G.puzzle.name + '</b> · ' + G.puzzle.level + '</div>' +
        '<div>目标：<b>红先，将死黑将</b>（参考 ' + G.puzzle.par + ' 步杀）</div>' +
        '<div>行棋：<b>' + sideName(G.turn) + '</b> · 已走 <b>' + G.history.length + '</b> 手</div>' +
        '<div>提示：<b>' + (hintUnlimitedNow ? '不限次数' : '剩余 ' + hintLeft + ' 次') + '</b></div>' +
        '<div class="mt">' + G.puzzle.desc + '</div>' +
        '</div>';
    } else if (isMulti && mm) {
      var gameModeTag = multi.size === 3 ? (multi.loop ? '双循环' : '轮流对战')
        : (multi.size === 4 && multi.double ? '双败淘汰' : '随机淘汰');
      info = '<div class="panel side-info">' +
        '<div>赛制：<b>多人对战 · ' + multi.size + ' 人' + gameModeTag + '</b></div>' +
        '<div>赛程：<b>' + mm.label + '</b> · 第 <b>' + (multi.cur + 1) + '</b> / ' + multi.matches.length + ' 场</div>' +
        '<div>本场：<b><span class="mv-r">' + esc(redName) + '</span>（红） vs <span class="mv-b">' + esc(blackName) + '</span>（黑）</b></div>' +
        '<div>行棋：<b>' + esc(pname(G.turn)) + '（' + sideName(G.turn) + '）</b> · 已走 <b>' + G.history.length + '</b> 手</div>' +
        '<div class="mt">' + (multi.size === 3
          ? (multi.loop
            ? '3 人双循环：原有 3 场 + 随机 1 队与另外两队各加赛 1 场（交换黑白），共 5 场；胜 2 分 / 平 1 分 / 负 0 分，按积分 → 胜场 → 相互交手胜场合计排榜。'
            : '3 人轮流对战：每场红黑轮换，胜 2 分 / 平 1 分 / 负 0 分；三场结束后按积分排榜。')
          : (multi.size === 4
            ? (multi.double
              ? '4 人双败淘汰：胜者组 → 败者组 → 总决赛（重置赛' + (multi.reset === false ? '关' : '开') + '）；淘汰赛和棋换色加赛，直到分出胜负。'
              : '4 人随机淘汰：半决赛 → 决赛（季军赛可选）；淘汰赛和棋需换色加赛，直到分出胜负。')
            : '6 人随机淘汰：2 位轮空直接进半决赛，其余 4 人首轮随机两两对阵；名次战可选，和棋换色加赛。')) + '</div>' +
        '</div>';
    } else {
      info = '<div class="panel side-info">' +
        '<div>模式：<b>' + modeName + '</b></div>' +
        (isPvp ? '' : '<div>难度：<b>' + DIFF_NAMES[G.cfg.difficulty] + '</b></div>') +
        '<div>执子：<b>' + (isPvp ? '红黑各一人' : SIDE_NAMES[G.humanSide] + '（你）') + '</b></div>' +
        '<div>行棋：<b>' + sideName(G.turn) + '</b> · 已走 <b>' + G.history.length + '</b> 手</div>' +
        '<div class="mt">提示：先点己方棋子，再点目标交叉点；被将军时必须应将。' +
        '点「提示」可看 AI 推荐着法（' + (hintUnlimitedNow ? '本局不限次数' : '本局剩余 ' + hintLeft + ' 次') +
        '，可在开局设置里调整）。人机模式悔棋会撤回两手回到你手上。</div>' +
        '</div>';
    }

    return topbar(isPuzz ? '残局挑战' : (isMulti ? '多人对战' : '中国象棋'), sub, acts, false) +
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

  /* ---------------- 棋谱存档 / 回放 / 复盘评价 ---------------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateText(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function recordModeText(rec) {
    if (rec.mode === 'pvp') return '双人对战';
    if (rec.mode === 'multi') {
      var mm = rec.multi || {};
      return '多人对战' + (mm.label ? ' · ' + mm.label : '') +
        (mm.redName ? ' · ' + mm.redName + '（红）vs ' + mm.blackName + '（黑）' : '');
    }
    return '人机对战 · ' + (DIFF_NAMES[rec.difficulty] || '普通');
  }
  function recordResultText(rec) {
    if (rec.winner === null || rec.winner === undefined) return '和棋';
    if (rec.mode === 'pvp') return sideName(rec.winner) + '获胜';
    if (rec.mode === 'multi') {
      var mm = rec.multi || {};
      var nm = rec.winner === 'r' ? (mm.redName || '红方') : (mm.blackName || '黑方');
      return nm + '（' + sideName(rec.winner) + '）获胜';
    }
    return rec.winner === rec.humanSide ? '你赢了（' + sideName(rec.winner) + '胜）' : '你输了（' + sideName(rec.winner) + '胜）';
  }
  function pgnText(rec) {
    var lines = ['中国象棋 · ' + recordModeText(rec), dateText(rec.time) + ' · ' + recordResultText(rec) +
      (rec.reason && REASON_TEXT[rec.reason] ? ' · ' + REASON_TEXT[rec.reason] : '')];
    var mv = rec.moves || [];
    for (var i = 0; i < mv.length; i += 2) {
      var s = (i / 2 + 1) + '. ' + (mv[i] ? mv[i].n : '') + (mv[i + 1] ? '  ' + mv[i + 1].n : '');
      lines.push(s);
    }
    return lines.join('\n');
  }
  function copyText(txt, okMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(txt);
        if (p && p.catch) p.catch(function () {});
        toast(okMsg);
      } else toast('当前环境不支持复制');
    } catch (e) { toast('复制失败：' + e.message); }
  }
  function copyPgnById(id) {
    var rec = null;
    for (var i = 0; i < App.games.length; i++) if (App.games[i].id === id) rec = App.games[i];
    if (!rec) { toast('找不到这局棋谱'); return; }
    copyText(pgnText(rec), '棋谱已复制到剪贴板');
  }

  /* 棋谱文本导出 / 导入（可读文本 + XYGAME JSON 行，支持整批往返） */
  function exportGamesText(list) {
    var lines = ['【中国象棋棋谱导出】', '共 ' + (list ? list.length : 0) + ' 局 · 由小严23中国象棋导出'];
    (list || []).forEach(function (rec, idx) {
      lines.push('');
      lines.push('第 ' + (idx + 1) + ' 局 · ' + recordModeText(rec) + ' · ' + dateText(rec.time) + ' · ' + recordResultText(rec));
      var mv = rec.moves || [];
      for (var i = 0; i < mv.length; i += 2) {
        lines.push((i / 2 + 1) + '. ' + (mv[i] ? mv[i].n : '') + (mv[i + 1] ? '  ' + mv[i + 1].n : ''));
      }
      lines.push('XYGAME:' + JSON.stringify(rec));
    });
    return lines.join('\n');
  }
  function normalizeImportedGame(raw, idx) {
    if (!raw || !Array.isArray(raw.moves) || !raw.moves.length) return null;
    var mv = [];
    for (var i = 0; i < raw.moves.length; i++) {
      var m = raw.moves[i];
      if (!m) return null;
      var f = Number(m.f), t = Number(m.t);
      if (!isFinite(f) || !isFinite(t) || f < 0 || f > 89 || t < 0 || t > 89 || f === t) return null;
      mv.push({ f: f, t: t, n: String(m.n || ''), s: m.s === 'b' ? 'b' : 'r' });
    }
    var mode = ['ai', 'pvp', 'multi'].indexOf(raw.mode) >= 0 ? raw.mode : 'ai';
    var winner = raw.winner === 'r' || raw.winner === 'b' ? raw.winner : null;
    var rec = {
      id: typeof raw.id === 'string' && raw.id ? raw.id : ('imp' + Date.now() + '_' + idx),
      time: Number(raw.time) || Date.now(), mode: mode,
      difficulty: ['easy', 'normal', 'hard', 'master'].indexOf(raw.difficulty) >= 0 ? raw.difficulty : 'normal',
      humanSide: raw.humanSide === 'b' ? 'b' : 'r',
      winner: winner, reason: raw.reason || null, moves: mv, imported: true
    };
    if (raw.multi && typeof raw.multi === 'object') {
      rec.multi = {
        size: Number(raw.multi.size) || 4,
        label: String(raw.multi.label || '导入对局').slice(0, 80),
        redName: String(raw.multi.redName || '红方').slice(0, 16),
        blackName: String(raw.multi.blackName || '黑方').slice(0, 16)
      };
    }
    return rec;
  }
  function parseGamesText(text) {
    var rawList = [];
    var lines = String(text || '').split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i].trim();
      if (ln.indexOf('XYGAME:') === 0) {
        try { rawList.push(JSON.parse(ln.slice(7))); } catch (e) {}
      }
    }
    if (!rawList.length) {
      var s = String(text || '').trim();
      var a = s.indexOf('{'), b = s.lastIndexOf('}');
      if (a >= 0 && b > a) {
        try {
          var obj = JSON.parse(s.slice(a, b + 1));
          if (obj && Array.isArray(obj.games)) rawList = obj.games;
          else if (Array.isArray(obj)) rawList = obj;
          else if (obj && Array.isArray(obj.moves)) rawList = [obj];
        } catch (e2) {}
      }
    }
    var out = [];
    rawList.forEach(function (r, idx) {
      var n = normalizeImportedGame(r, idx);
      if (n) out.push(n);
    });
    return out;
  }
  function downloadTextFile(filename, text) {
    try {
      var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
      return true;
    } catch (e) { return false; }
  }

  /* 成绩分享卡（Canvas 生成 PNG，本地绘制不上传） */
  function buildShareCard(rec) {
    try {
      var canvas = document.createElement('canvas');
      canvas.width = 720; canvas.height = 960;
      var ctx = canvas.getContext('2d');
      if (!ctx || typeof canvas.toDataURL !== 'function') return null;
      ctx.fillStyle = '#1b1612'; ctx.fillRect(0, 0, 720, 960);
      ctx.strokeStyle = '#b8893a'; ctx.lineWidth = 4; ctx.strokeRect(26, 26, 668, 908);
      ctx.strokeStyle = 'rgba(184,137,58,.35)'; ctx.lineWidth = 1; ctx.strokeRect(40, 40, 640, 880);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f1e6d0'; ctx.font = 'bold 54px "Noto Serif SC", "Songti SC", serif';
      ctx.fillText('中国象棋', 360, 140);
      ctx.fillStyle = '#b8893a'; ctx.font = '22px "Noto Sans SC", sans-serif';
      ctx.fillText('小严23 · 对局成绩分享卡', 360, 186);
      var big = rec ? recordResultText(rec) : '本地战绩';
      ctx.fillStyle = '#f1e6d0'; ctx.font = 'bold 44px "Noto Serif SC", "Songti SC", serif';
      ctx.fillText(big.length > 12 ? big.slice(0, 12) + '…' : big, 360, 330);
      ctx.font = '24px "Noto Sans SC", sans-serif'; ctx.fillStyle = '#c9bda8';
      var sub = rec ? recordModeText(rec) : ('共 ' + App.stats.games + ' 局 · 数据仅存本机');
      ctx.fillText(sub.length > 24 ? sub.slice(0, 24) + '…' : sub, 360, 392);
      if (rec) {
        ctx.fillText(dateText(rec.time) + ' · ' + rec.moves.length + ' 手' +
          (rec.reason && REASON_TEXT[rec.reason] ? ' · ' + REASON_TEXT[rec.reason] : ''), 360, 440);
      }
      ctx.strokeStyle = 'rgba(184,137,58,.45)'; ctx.beginPath(); ctx.moveTo(160, 500); ctx.lineTo(560, 500); ctx.stroke();
      var st = App.stats;
      var cards = [['总对局', st.games], ['AI 胜', st.wins], ['AI 负', st.losses], ['和棋', st.draws], ['双人', st.pvp], ['多人', st.multi || 0]];
      for (var i = 0; i < cards.length; i++) {
        var cx = 180 + (i % 3) * 180, cy = 590 + Math.floor(i / 3) * 130;
        ctx.fillStyle = '#f1e6d0'; ctx.font = 'bold 44px "Noto Sans SC", sans-serif';
        ctx.fillText(String(cards[i][1]), cx, cy);
        ctx.fillStyle = '#a99b84'; ctx.font = '20px "Noto Sans SC", sans-serif';
        ctx.fillText(cards[i][0], cx, cy + 34);
      }
      ctx.fillStyle = '#8d806d'; ctx.font = '18px "Noto Sans SC", sans-serif';
      ctx.fillText('楚河汉界 · 红黑对决 · 纯本地运行', 360, 886);
      return canvas.toDataURL('image/png');
    } catch (e) { return null; }
  }
  function openShareCard(rec) {
    var url = buildShareCard(rec);
    if (!url) { toast('当前环境不支持生成分享卡图片'); return; }
    var fname = 'chess-card-' + Date.now() + '.png';
    showModal('成绩分享卡', '<img class="share-card-img" src="' + url + '" alt="中国象棋成绩分享卡">', [
      { label: '保存图片', cls: 'primary', fn: function () {
        try {
          var a = document.createElement('a');
          a.href = url; a.download = fname;
          document.body.appendChild(a); a.click(); a.remove();
          toast('分享卡已开始下载');
        } catch (e) { toast('保存失败，可长按图片保存'); }
      } },
      { label: '关闭', cls: 'ghost', fn: function () {} }
    ]);
  }

  /* 数据统计：趋势、分布、平均步数、开局统计、棋盘热力图 */
  function computeStatsSummary() {
    var list = App.games.slice();
    var chrono = list.slice().reverse();
    var dist = { win: 0, loss: 0, draw: 0, pvp: 0, multi: 0 };
    var totalMoves = 0, minMoves = 0, maxMoves = 0;
    var openings = {};
    var heat = new Array(90).fill(0);
    var openingCnt = 0;
    chrono.forEach(function (rec) {
      var ln = rec.moves ? rec.moves.length : 0;
      totalMoves += ln;
      if (!minMoves || ln < minMoves) minMoves = ln;
      if (ln > maxMoves) maxMoves = ln;
      if (rec.mode === 'pvp') dist.pvp++;
      else if (rec.mode === 'multi') dist.multi++;
      else if (rec.winner === null || rec.winner === undefined) dist.draw++;
      else if (rec.winner === rec.humanSide) dist.win++;
      else dist.loss++;
      (rec.moves || []).forEach(function (m) {
        if (m.f >= 0 && m.f < 90) heat[m.f]++;
        if (m.t >= 0 && m.t < 90) heat[m.t]++;
      });
      if (rec.mode === 'ai' && rec.moves && rec.moves.length) {
        try {
          var p = Engine.replayAt(rec.moves, rec.moves.length);
          var notes = p.history.map(function (h) { return h.notation; });
          var op = AI.identifyOpening(notes);
          if (op) { openings[op] = (openings[op] || 0) + 1; openingCnt++; }
        } catch (e) {}
      }
    });
    var aiChrono = chrono.filter(function (r) { return r.mode === 'ai' && r.moves && r.moves.length; });
    var trend = [];
    var wins = 0;
    aiChrono.slice(-12).forEach(function (r, i) {
      if (r.winner === r.humanSide) wins++;
      trend.push(Math.round(wins / (i + 1) * 100));
    });
    var avgMoves = list.length ? Math.round(totalMoves / list.length * 10) / 10 : 0;
    var openList = Object.keys(openings).map(function (k) { return { name: k, count: openings[k] }; })
      .sort(function (a, b) { return b.count - a.count; });
    var heatMax = 1;
    heat.forEach(function (v) { if (v > heatMax) heatMax = v; });
    return {
      total: list.length, dist: dist, avgMoves: avgMoves, minMoves: minMoves, maxMoves: maxMoves,
      trend: trend, openList: openList, openingCnt: openingCnt, heat: heat, heatMax: heatMax
    };
  }
  function viewStats() {
    var sum = computeStatsSummary();
    var st = App.stats;
    var trendHTML;
    if (!sum.trend.length) {
      trendHTML = '<div class="hint">还没有人机对局存档，完成一局后这里会显示胜率趋势曲线。</div>';
    } else {
      var n = sum.trend.length;
      var pts = sum.trend.map(function (v, i) {
        var x = n > 1 ? i / (n - 1) * 100 : 50;
        var y = 36 - (v / 100) * 32 + 2;
        return x.toFixed(1) + ',' + Math.max(2, Math.min(36, y)).toFixed(1);
      }).join(' ');
      trendHTML = '<div class="st-trend-wrap"><div class="rv-curve-cap"><span>近 ' + n + ' 局人机</span>' +
        '<span>累计胜率 ' + sum.trend[n - 1] + '%</span><span>100%</span></div>' +
        '<svg class="rv-curve" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="胜率趋势">' +
        '<line x1="0" y1="20" x2="100" y2="20" class="rv-curve-zero"/>' +
        '<polyline points="' + pts + '" class="rv-curve-line"/></svg></div>';
    }
    var distTotal = sum.dist.win + sum.dist.loss + sum.dist.draw + sum.dist.pvp + sum.dist.multi;
    var distSegs = [
      ['win', 'AI 胜', sum.dist.win, 'dist-win'],
      ['loss', 'AI 负', sum.dist.loss, 'dist-loss'],
      ['draw', '和棋', sum.dist.draw, 'dist-draw'],
      ['pvp', '双人', sum.dist.pvp, 'dist-pvp'],
      ['multi', '多人', sum.dist.multi, 'dist-multi']
    ];
    var distHTML = distTotal ? '<div class="st-dist-bar">' + distSegs.map(function (s) {
      return s[2] ? '<span class="' + s[3] + '" style="width:' + (s[2] / distTotal * 100).toFixed(1) + '%" title="' + s[1] + ' ' + s[2] + '"></span>' : '';
    }).join('') + '</div><div class="st-legend">' + distSegs.map(function (s) {
      return '<span><i class="' + s[3] + '"></i>' + s[1] + ' ' + s[2] + '</span>';
    }).join('') + '</div>' : '<div class="hint">暂无对局分布数据。</div>';
    var openMax = sum.openList.length ? sum.openList[0].count : 1;
    var openHTML = sum.openList.length
      ? sum.openList.map(function (o) {
          return '<div class="st-open-row"><span class="st-open-name">' + esc(o.name) + '</span>' +
            '<span class="st-open-bar"><i style="width:' + (o.count / openMax * 100) + '%"></i></span>' +
            '<b>' + o.count + ' 局</b></div>';
        }).join('') + '<div class="hint mt">共识别 ' + sum.openingCnt + ' 局开局（基于最近对局存档）。</div>'
      : '<div class="hint">暂无可识别的开局记录；按常见开局（中炮对屏风马 / 飞相局 / 仙人指路等）自动统计。</div>';
    var heatHTML = '';
    for (var r = 0; r < 10; r++) {
      for (var c = 0; c < 9; c++) {
        var idx = r * 9 + c, cnt = sum.heat[idx];
        var o = cnt ? Math.min(0.85, 0.14 + cnt / sum.heatMax * 0.7) : 0;
        heatHTML += '<div class="heat-cell" title="第 ' + (r + 1) + ' 行第 ' + (c + 1) + ' 列 · ' + cnt + ' 次">' +
          '<i style="--o:' + o.toFixed(2) + '"></i><span>' + (cnt || '') + '</span></div>';
      }
    }
    return topbar('数据统计', '趋势 · 胜负分布 · 平均步数 · 开局统计 · 棋盘热力图',
        '<button class="btn ghost" data-act="share-card-stats">成绩分享卡</button>', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>总览</h2><div class="stat-grid">' +
      stat(fmt(st.games), '对局总数') + stat(fmt(st.wins), 'AI 胜') + stat(fmt(st.losses), 'AI 负') +
      stat(fmt(st.draws), '和棋') + stat(fmt(st.pvp), '双人对局') + stat(fmt(st.multi || 0), '多人对局') +
      '</div><div class="hint mt">数据仅保存在本机；趋势、开局与热力图基于最近 ' + App.games.length + ' 局存档计算。</div></section>' +
      '<section class="panel"><h2>胜率趋势 <span class="dim">（人机 · 近 12 局累计）</span></h2>' + trendHTML + '</section>' +
      '<section class="panel"><h2>对局分布</h2>' + distHTML + '</section>' +
      '<section class="panel"><h2>步数统计</h2><div class="stat-grid">' +
      stat(sum.avgMoves || '—', '平均手数') + stat(sum.minMoves || '—', '最短手数') + stat(sum.maxMoves || '—', '最长手数') +
      '</div></section>' +
      '<section class="panel"><h2>开局统计 <span class="dim">（自动识别常见开局）</span></h2>' + openHTML + '</section>' +
      '<section class="panel"><h2>棋盘热力图 <span class="dim">（落子起点 / 终点经过次数）</span></h2>' +
      '<div class="heat-grid">' + heatHTML + '</div>' +
      '<div class="heat-legend"><span>少</span><i class="heat-scale"></i><span>多</span></div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer></div>';
  }

  /* 逐手复盘评价：以静态评估比较「实际着法」与「最佳着法」，识别绝杀、失误与漏防 */
  var RV_LABEL_CLS = {
    '制胜手': 'rv-best', '好棋': 'rv-good', '可行': 'rv-ok',
    '疑问手': 'rv-warn', '失误手': 'rv-bad', '漏防': 'rv-bad', '错失胜机': 'rv-bad'
  };
  function reviewGame(moves) {
    var out = [];
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      var pos = Engine.replayAt(moves, i);
      var side = pos.turn;
      var legal = Engine.legalMoves(pos, side);
      var bestScore = -Infinity, bestFrom = -1, bestTo = -1, bestNote = '';
      var actualScore = null;
      for (var k = 0; k < legal.length; k++) {
        var mv = legal[k];
        var note = Engine.notation(pos, mv.from, mv.to);
        var u = Engine.make(pos, mv);
        var opp = Engine.enemy(side);
        var mate = Engine.kingAttacked(pos, opp) && Engine.legalMoves(pos, opp).length === 0;
        var sc = mate ? 100000 : -AI.evaluate(pos, opp);
        Engine.unmake(pos, mv, u);
        if (sc > bestScore) { bestScore = sc; bestFrom = mv.from; bestTo = mv.to; bestNote = note; }
        if (mv.from === m.f && mv.to === m.t) actualScore = sc;
      }
      if (actualScore === null) actualScore = -Infinity;
      /* 落子后对手的最优吃子收益 / 是否有一手杀 */
      var maxGain = 0, oppMate = false;
      var p2 = Engine.replayAt(moves, i + 1);
      var opp2 = p2.turn;
      var oms = Engine.legalMoves(p2, opp2);
      for (var q = 0; q < oms.length; q++) {
        var vic = p2.board[oms[q].to], att = p2.board[oms[q].from];
        if (vic) {
          var g = AI.VAL[Engine.typeOf(vic)] - AI.VAL[Engine.typeOf(att)];
          if (g > maxGain) maxGain = g;
        }
        var u2 = Engine.make(p2, oms[q]);
        if (Engine.kingAttacked(p2, side) && Engine.legalMoves(p2, side).length === 0) oppMate = true;
        Engine.unmake(p2, oms[q], u2);
        if (oppMate) break;
      }
      var loss = Math.max(0, bestScore - actualScore);
      var label;
      if (actualScore >= 99000) label = '制胜手';
      else if (bestScore >= 99000) label = '错失胜机';
      else if ((oppMate && loss >= 100) || (maxGain >= 200 && loss >= 100)) label = '漏防';
      else if (loss <= 25) label = '好棋';
      else if (loss <= 70) label = '可行';
      else if (loss <= 160) label = '疑问手';
      else label = '失误手';
      var best = null;
      if (bestFrom >= 0 && !(bestFrom === m.f && bestTo === m.t) && !(actualScore >= 99000)) {
        best = { from: bestFrom, to: bestTo, notation: bestNote };
      }
      var redScore = side === 'r' ? actualScore : -actualScore;
      if (redScore >= 99000) redScore = 1200;
      if (redScore <= -99000) redScore = -1200;
      redScore = Math.max(-1200, Math.min(1200, Math.round(redScore)));
      out.push({
        i: i, side: m.s, notation: m.n, label: label,
        loss: Math.round(loss), best: best, redScore: redScore
      });
    }
    return out;
  }

  function replayPos() {
    if (!replay) return null;
    var rec = replay.rec, total = rec.moves.length;
    var pos = Engine.replayAt(rec.moves, replay.step);
    if (replay.step >= total) {
      pos.over = true; pos.winner = rec.winner; pos.reason = rec.reason;
    }
    return pos;
  }
  function openReplay(rec) {
    if (!rec) return;
    replay = { rec: rec, step: 0, review: reviewGame(rec.moves) };
    hintMove = null;
    manualFlip = null;
    sel = null; selTargets = [];
    if (currentView() === 'replay') render(); else nav('replay');
  }
  function openReplayById(id) {
    var rec = null;
    for (var i = 0; i < App.games.length; i++) if (App.games[i].id === id) rec = App.games[i];
    if (!rec) { toast('找不到这局棋谱'); return; }
    openReplay(rec);
  }
  function setReplayStep(n) {
    if (!replay) return;
    var total = replay.rec.moves.length;
    n = Math.max(0, Math.min(total, n));
    replay.step = n;
    hintMove = null;
    if (n > 0 && replay.review && replay.review[n - 1] && replay.review[n - 1].best) {
      hintMove = { from: replay.review[n - 1].best.from, to: replay.review[n - 1].best.to };
    }
    beep(520, 0.04, 'triangle', 0.03);
    render();
  }

  function viewHistory() {
    var list = App.games;
    var filterRow = '';
    if (list.length) {
      var hFilters = [['all', '全部'], ['ai', '人机'], ['pvp', '双人'], ['multi', '多人']];
      filterRow = '<div class="seg filter-row">' + hFilters.map(function (f) {
        return '<button class="btn' + (histFilter === f[0] ? ' on' : '') + '" data-hf="' + f[0] + '">' + f[1] + '</button>';
      }).join('') + '</div>';
    }
    var filtered = list.filter(function (rec) {
      return histFilter === 'all' || rec.mode === histFilter;
    });
    var body;
    if (!list.length) {
      body = '<p class="muted">还没有存档对局。对局结束后会自动保存在本机（最多最近 20 局），支持逐手回放、复盘评价与复制棋谱。</p>' +
        '<div class="mt"><button class="btn primary" data-nav="">回首页开一局</button></div>';
    } else if (!filtered.length) {
      body = '<p class="muted">当前筛选下没有对局记录。</p>';
    } else {
      body = filtered.map(function (rec) {
        return '<div class="hist-card">' +
          '<div class="hist-top"><b>' + esc(recordResultText(rec)) + '</b>' +
          '<span class="hist-mode">' + esc(recordModeText(rec)) + '</span></div>' +
          '<div class="hist-meta">' + dateText(rec.time) + ' · ' + rec.moves.length + ' 手' +
          (rec.reason && REASON_TEXT[rec.reason] ? ' · ' + esc(REASON_TEXT[rec.reason]) : '') + '</div>' +
          '<div class="row wrap mt">' +
          '<button class="btn" data-act="open-replay" data-id="' + rec.id + '">回放 / 复盘</button>' +
          '<button class="btn ghost" data-act="copy-pgn" data-id="' + rec.id + '">复制棋谱</button>' +
          '<button class="btn ghost" data-act="share-card-rec" data-id="' + rec.id + '">成绩分享卡</button>' +
          '<button class="btn ghost" data-act="delete-game" data-id="' + rec.id + '">删除</button>' +
          '</div></div>';
      }).join('') +
        '<div class="row wrap mt"><button class="btn danger" data-act="clear-games">清空对局存档</button>' +
        '<span class="hint">最多保留最近 20 局，仅存在本机浏览器</span></div>';
    }
    var ioPanel = '<section class="panel"><h2>棋谱导入 / 导出 <span class="dim">（文本格式）</span></h2>' +
      '<div class="row wrap">' +
      '<button class="btn" data-act="export-games">导出全部棋谱（txt）</button>' +
      '<button class="btn ghost" data-act="copy-all-games">复制全部棋谱文本</button></div>' +
      '<textarea id="importGamesText" class="share-code import-area" placeholder="粘贴棋谱文本（含 XYGAME: 行或【中国象棋棋谱导出】）"></textarea>' +
      '<div class="row wrap mt"><button class="btn" data-act="import-games">导入棋谱</button>' +
      '<span class="hint">重复 id 会跳过；导入只追加到最近对局，不改写战绩计数</span></div></section>';
    return topbar('最近对局', '本地存档 · 回放 / 复盘 / 复制棋谱 / 导入导出', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>对局存档 <span class="dim">（共 ' + list.length + ' 局' +
      (histFilter !== 'all' ? ' · 当前筛选 ' + filtered.length + ' 局' : '') + '）</span></h2>' +
      filterRow + body + '</section>' +
      ioPanel +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer>' +
      '</div>';
  }

  function bestStaticMove(pos, side) {
    var legal = Engine.legalMoves(pos, side);
    var best = null, bestSc = -Infinity;
    for (var i = 0; i < legal.length; i++) {
      var mv = legal[i];
      var note = Engine.notation(pos, mv.from, mv.to);
      var u = Engine.make(pos, mv);
      var sc = AI.evaluate(pos, side);
      Engine.unmake(pos, mv, u);
      if (sc > bestSc) { bestSc = sc; best = { from: mv.from, to: mv.to, notation: note }; }
    }
    return best;
  }
  function buildVariation(moves, idx) {
    var e = replay && replay.review && replay.review[idx];
    if (!e) return [];
    var pos = Engine.replayAt(moves, idx);
    var side = pos.turn;
    var cur = e.best ? e.best : { from: moves[idx].f, to: moves[idx].t, notation: moves[idx].n };
    var line = [];
    for (var p = 0; p < 3; p++) {
      line.push(cur.notation);
      Engine.make(pos, cur);
      side = Engine.enemy(side);
      pos.turn = side;
      if (p === 2) break;
      var nxt = bestStaticMove(pos, side);
      if (!nxt) break;
      cur = nxt;
    }
    return line;
  }

  function viewReplay() {
    if (!replay) {
      return topbar('棋谱回放', '还没有选择要回放的棋谱', '', true) +
        '<div class="wrap narrow"><section class="panel"><p class="muted">请先从「最近对局」里选一局。</p>' +
        '<button class="btn primary" data-nav="history">去看最近对局</button></section></div>';
    }
    var rec = replay.rec, total = rec.moves.length, step = replay.step;
    var pos = replayPos();
    var status = step === 0 ? '开局局面 · 红方先行'
      : ('第 ' + step + ' / ' + total + ' 手 · ' + (step >= total ? '终局' : '轮到 ' + sideName(pos.turn) + '走棋'));
    var review = replay.review || [];
    var cnt = { best: 0, good: 0, ok: 0, warn: 0, bad: 0 };
    review.forEach(function (e) {
      if (e.label === '制胜手') cnt.best++;
      else if (e.label === '好棋') cnt.good++;
      else if (e.label === '可行') cnt.ok++;
      else if (e.label === '疑问手') cnt.warn++;
      else cnt.bad++;
    });
    var rvRows = review.map(function (e, idx) {
      var cur = (step === idx + 1) ? ' cur' : '';
      return '<button type="button" class="rv-row' + cur + '" data-act="rp-goto" data-i="' + idx + '">' +
        '<span class="rv-no">' + (idx + 1) + '.</span>' +
        '<span class="rv-side ' + (e.side === 'r' ? 'mv-r' : 'mv-b') + '">' + (e.side === 'r' ? '红' : '黑') + '</span>' +
        '<span class="rv-mv">' + esc(e.notation) + '</span>' +
        '<span class="rv-tag ' + (RV_LABEL_CLS[e.label] || 'rv-ok') + '">' + e.label + '</span>' +
        (e.best ? '<span class="rv-best-mv">推荐 ' + esc(e.best.notation) + '</span>' : '') +
        '</button>';
    }).join('');
    var bar = '<div class="actionbar">' +
      '<div class="status-line">' + status + '</div>' +
      '<div class="act-btns">' +
      '<button class="btn" data-act="flip-board">翻转棋盘</button>' +
      '<button class="btn" data-act="rp-first"' + (step <= 0 ? ' disabled' : '') + '>' + ic('skipBack') + '首手</button>' +
      '<button class="btn" data-act="rp-prev"' + (step <= 0 ? ' disabled' : '') + '>' + ic('prev') + '上一手</button>' +
      '<button class="btn" data-act="rp-next"' + (step >= total ? ' disabled' : '') + '>' + ic('next') + '下一手</button>' +
      '<button class="btn" data-act="rp-last"' + (step >= total ? ' disabled' : '') + '>' + ic('skipForward') + '末手</button>' +
      '</div></div>';
    var meta = '<div class="panel side-info">' +
      '<div>对局：<b>' + esc(recordResultText(rec)) + '</b> · ' + esc(recordModeText(rec)) + '</div>' +
      '<div>时间：<b>' + dateText(rec.time) + '</b> · ' + total + ' 手</div>' +
      (rec.reason && REASON_TEXT[rec.reason] ? '<div>终局：<b>' + esc(REASON_TEXT[rec.reason]) + '</b></div>' : '') +
      '</div>';
    /* 形势曲线（红优为正、黑优为负） */
    var curveVals = [0].concat(review.map(function (e) { return e.redScore || 0; }));
    var curvePts = curveVals.map(function (v, i) {
      var x = total > 0 ? i / total * 100 : 0;
      var y = 20 - Math.max(-1, Math.min(1, v / 1200)) * 17;
      return x.toFixed(1) + ',' + y.toFixed(1);
    });
    var dotX = total > 0 ? step / total * 100 : 0;
    var dotV = curveVals[Math.min(step, curveVals.length - 1)] || 0;
    var dotY = 20 - Math.max(-1, Math.min(1, dotV / 1200)) * 17;
    var curveHTML = '<div class="rv-curve-wrap">' +
      '<div class="rv-curve-cap"><span>红优</span><span>形势曲线（红方视角）</span><span>黑优</span></div>' +
      '<svg class="rv-curve" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="形势曲线">' +
      '<line x1="0" y1="20" x2="100" y2="20" class="rv-curve-zero"/>' +
      '<polygon points="' + curvePts.join(' ') + ' 100,20 0,20" class="rv-curve-area"/>' +
      '<polyline points="' + curvePts.join(' ') + '" class="rv-curve-line"/>' +
      '<circle cx="' + dotX.toFixed(1) + '" cy="' + dotY.toFixed(1) + '" r="2" class="rv-curve-dot"/>' +
      '</svg></div>';
    /* 关键失误跳转 */
    var mistakes = [];
    review.forEach(function (e, idx) {
      if (e.label === '失误手' || e.label === '漏防' || e.label === '错失胜机') mistakes.push({ e: e, idx: idx });
    });
    var mistakeHTML = '<div class="rv-mistakes"><span class="dim">关键失误：</span>' +
      (mistakes.length ? mistakes.map(function (x) {
        return '<button type="button" class="btn ghost rv-mistake" data-act="rp-goto" data-i="' + x.idx + '">第 ' +
          (x.idx + 1) + ' 手 ' + x.e.label + '</button>';
      }).join('') : '<span class="hint">这局没有明显关键失误</span>') + '</div>';
    /* 当前手推荐变化 */
    var variationHTML = '';
    if (step >= 1 && review[step - 1]) {
      var curEv = review[step - 1];
      var varLine = buildVariation(rec.moves, step - 1);
      variationHTML = '<div class="rv-variation"><b>' + (curEv.best ? '推荐变化' : '最佳变化') + '：</b>' +
        esc(varLine.join(' → ')) +
        (curEv.best ? '<span class="dim">（本手实际：' + esc(curEv.notation) + '）</span>' : '') + '</div>';
    }
    var rvPanel = '<div class="panel rv-panel">' +
      '<h2>复盘评价 <span class="dim">（制胜 ' + cnt.best + ' · 好棋 ' + cnt.good + ' · 可行 ' + cnt.ok + ' · 疑问 ' + cnt.warn + ' · 失误/漏防 ' + cnt.bad + '）</span></h2>' +
      curveHTML + mistakeHTML + variationHTML +
      '<div class="rv-list">' + (rvRows || '<div class="hint">这局没有可评价的着法。</div>') + '</div>' +
      '<div class="hint mt">点某一行或关键失误可跳到该手；棋盘上的金色虚线圈是 AI 推荐着法，红圈是实际落点。</div>' +
      '</div>';
    return topbar('棋谱回放', dateText(rec.time) + ' · ' + esc(recordModeText(rec)) + ' · ' + esc(recordResultText(rec)),
        '<button class="btn ghost" data-act="copy-pgn">复制棋谱</button>' +
        '<button class="btn ghost" data-nav="history">← 对局列表</button>', false) +
      '<div class="game-main">' +
      '<div class="table-col">' +
      '<div class="board-wrap" id="boardWrap"><canvas id="board"></canvas></div>' +
      bar +
      '</div>' +
      '<div class="side-col">' +
      meta +
      '<div class="logbox"><div class="lt">棋谱</div><div class="llist" id="moveList">' + movesHTMLReplay(rec.moves, step) + '</div></div>' +
      rvPanel +
      '</div></div>';
  }

  /* ---------------- 残局挑战 / 每日残局 / 自定义摆棋 ---------------- */
  function todayKey(d) {
    d = d || new Date();
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }
  function dailyPuzzle() {
    var now = new Date();
    var dayNum = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    var idx = ((dayNum % PUZZLES.length) + PUZZLES.length) % PUZZLES.length;
    return { p: PUZZLES[idx], dateKey: todayKey(now) };
  }
  function startDailyPuzzle() {
    var dp = dailyPuzzle();
    startPuzzle(dp.p.id, true);
  }
  function startPuzzle(id, daily) {
    var base = findPuzzle(id);
    if (!base) return;
    var p = Object.assign({}, base);
    if (daily) p.daily = true;
    sel = null; selTargets = []; hintMove = null; replay = null;
    stopTimers();
    Engine.newGame({
      mode: 'ai', difficulty: 'hard', humanSide: 'r',
      puzzle: p, board: rowsToBoard(p.rows), turn: 'r',
      hintLimit: Number(App.S.hintLimit) || 0
    });
    var Gp = Engine.state();
    if (Gp) { Gp.pzHints = 0; Gp.pzUndos = 0; }
    manualFlip = null;
    if (currentView() !== 'game') nav('game'); else render();
  }
  var editor = null;
  var ED_CHARS = { K: '帅', A: '仕', B: '相', N: '马', R: '车', C: '炮', P: '兵', k: '将', a: '士', b: '象', n: '马', r: '车', c: '炮', p: '卒' };
  function editorState() {
    if (!editor) editor = { board: Engine.INITIAL.slice(), turn: 'r', piece: 'R', mode: 'pvp', name: '', shareCode: '' };
    return editor;
  }
  function validatePosition(b, turn) {
    var fixed = new Array(90).fill(null);
    var allowed = 'KABNRCPkabnrcp';
    for (var i = 0; i < 90; i++) {
      var ch = b[i] || null;
      if (ch && allowed.indexOf(ch) < 0) return { ok: false, msg: '存在无法识别的棋子' };
      fixed[i] = ch;
    }
    var kr = -1, kb = -1, nr = 0, nb = 0;
    for (var j = 0; j < 90; j++) {
      if (fixed[j] === 'K') { nr++; kr = j; }
      else if (fixed[j] === 'k') { nb++; kb = j; }
    }
    if (nr !== 1 || nb !== 1) return { ok: false, msg: '双方必须各有且仅有一个将 / 帅' };
    function inPal(side, sq) { var r = Math.floor(sq / 9), c = sq % 9; return c >= 3 && c <= 5 && (side === 'r' ? (r >= 7 && r <= 9) : (r >= 0 && r <= 2)); }
    if (!inPal('r', kr) || !inPal('b', kb)) return { ok: false, msg: '将 / 帅必须放在各自九宫内' };
    if (kr % 9 === kb % 9) {
      var c0 = kr % 9, r1 = Math.min(Math.floor(kr / 9), Math.floor(kb / 9)), r2 = Math.max(Math.floor(kr / 9), Math.floor(kb / 9));
      var blocked = false;
      for (var rr = r1 + 1; rr < r2; rr++) if (fixed[rr * 9 + c0]) { blocked = true; break; }
      if (!blocked) return { ok: false, msg: '将帅不能照面，请放一枚棋子隔开或调整位置' };
    }
    var side = turn === 'b' ? 'b' : 'r';
    var tmp = {
      board: fixed.slice(), kings: { r: kr, b: kb }, turn: side,
      over: false, winner: null, reason: null, history: [], positions: [], lastMove: null, noCapture: 0
    };
    if (Engine.kingAttacked(tmp, Engine.enemy(side))) return { ok: false, msg: '非行棋方正在被将军，局面不合法' };
    if (Engine.legalMoves(tmp, side).length === 0) {
      return { ok: false, msg: Engine.kingAttacked(tmp, side) ? '该局面已是将死局面，请调整摆棋' : '走子方无合法着法（困毙），请调整摆棋' };
    }
    return { ok: true, msg: '局面合法，可以开始对局' };
  }
  var B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function b64EncodeAscii(str) {
    var out = '', i;
    for (i = 0; i < str.length; i += 3) {
      var c1 = str.charCodeAt(i) & 255, c2 = i + 1 < str.length ? str.charCodeAt(i + 1) & 255 : NaN, c3 = i + 2 < str.length ? str.charCodeAt(i + 2) & 255 : NaN;
      out += B64_CHARS.charAt(c1 >> 2);
      out += B64_CHARS.charAt(((c1 & 3) << 4) | (isNaN(c2) ? 0 : c2 >> 4));
      out += isNaN(c2) ? '=' : B64_CHARS.charAt(((c2 & 15) << 2) | (isNaN(c3) ? 0 : c3 >> 6));
      out += isNaN(c3) ? '=' : B64_CHARS.charAt(c3 & 63);
    }
    return out;
  }
  function b64DecodeAscii(str) {
    var clean = String(str || '').replace(/[^A-Za-z0-9+/=]/g, '');
    var out = '', i;
    for (i = 0; i < clean.length; i += 4) {
      var c1 = B64_CHARS.indexOf(clean.charAt(i));
      var c2 = B64_CHARS.indexOf(clean.charAt(i + 1));
      var c3 = clean.charAt(i + 2) === '=' ? -1 : B64_CHARS.indexOf(clean.charAt(i + 2));
      var c4 = clean.charAt(i + 3) === '=' ? -1 : B64_CHARS.indexOf(clean.charAt(i + 3));
      if (c1 < 0 || c2 < 0) return '';
      out += String.fromCharCode((c1 << 2) | (c2 >> 4));
      if (c3 >= 0) out += String.fromCharCode(((c2 & 15) << 4) | (c3 >> 2));
      if (c3 >= 0 && c4 >= 0) out += String.fromCharCode(((c3 & 3) << 6) | c4);
    }
    return out;
  }
  function encodeShare(rec) {
    try {
      var payload = {
        n: encodeURIComponent(rec.name || '自定义残局'),
        t: rec.turn === 'b' ? 'b' : 'r',
        b: rec.board.map(function (p) { return p || '.'; }).join(''),
        m: rec.mode || 'pvp'
      };
      return 'CQ1:' + b64EncodeAscii(JSON.stringify(payload));
    } catch (e) { return ''; }
  }
  function decodeShare(code) {
    code = (code || '').trim();
    if (code.indexOf('CQ1:') !== 0) return { ok: false, msg: '分享码格式不正确（应以 CQ1: 开头）' };
    try {
      var payload = JSON.parse(b64DecodeAscii(code.slice(4)));
      if (!payload || typeof payload.b !== 'string' || payload.b.length !== 90) return { ok: false, msg: '分享码内容不完整' };
      var allowed = '.KABNRCPkabnrcp';
      var board = [];
      for (var i = 0; i < 90; i++) {
        var ch = payload.b.charAt(i);
        if (allowed.indexOf(ch) < 0) return { ok: false, msg: '分享码包含非法棋子字符' };
        board.push(ch === '.' ? null : ch);
      }
      var turn = payload.t === 'b' ? 'b' : 'r';
      var name;
      try { name = decodeURIComponent(payload.n || '导入残局'); } catch (e2) { name = '导入残局'; }
      var v = validatePosition(board, turn);
      if (!v.ok) return { ok: false, msg: v.msg };
      return { ok: true, name: name.slice(0, 16), board: board, turn: turn, mode: ['pvp', 'ai-r', 'ai-b'].indexOf(payload.m) >= 0 ? payload.m : 'pvp' };
    } catch (e) { return { ok: false, msg: '分享码解析失败，请检查是否复制完整' }; }
  }
  function viewEditor() {
    var ed = editorState();
    var validation = validatePosition(ed.board, ed.turn);
    var shareCode = encodeShare({ name: ed.name, board: ed.board, turn: ed.turn, mode: ed.mode });
    var cells = '';
    for (var r = 0; r < 10; r++) {
      for (var c = 0; c < 9; c++) {
        var i = r * 9 + c, p = ed.board[i];
        var ch = p ? (ED_CHARS[p] || '') : '';
        cells += '<button type="button" class="ed-cell' + (p ? (p === p.toUpperCase() ? ' is-r' : ' is-b') : '') +
          '" data-act="ed-cell" data-i="' + i + '" aria-label="第' + (r + 1) + '行第' + (c + 1) + '列">' +
          '<span>' + ch + '</span></button>';
      }
    }
    var pal = [['K', '帅'], ['A', '仕'], ['B', '相'], ['N', '马'], ['R', '车'], ['C', '炮'], ['P', '兵'],
      ['k', '将'], ['a', '士'], ['b', '象'], ['n', '马'], ['r', '车'], ['c', '炮'], ['p', '卒'], ['', '擦除']];
    var palHTML = pal.map(function (x) {
      return '<button type="button" class="btn ed-pal' + (ed.piece === x[0] ? ' on' : '') +
        (x[0] && x[0] === x[0].toUpperCase() ? ' is-r' : '') +
        (x[0] && x[0] !== x[0].toUpperCase() ? ' is-b' : '') +
        '" data-act="ed-piece" data-val="' + x[0] + '">' + x[1] + '</button>';
    }).join('');
    var modes = [['pvp', '双人对战'], ['ai-r', '人机 · 你执红'], ['ai-b', '人机 · 你执黑']];
    var modeHTML = modes.map(function (x) {
      return '<button type="button" class="btn' + (ed.mode === x[0] ? ' on' : '') +
        '" data-act="ed-mode" data-val="' + x[0] + '">' + x[1] + '</button>';
    }).join('');
    var turnHTML = [['r', '红先'], ['b', '黑先']].map(function (x) {
      return '<button type="button" class="btn' + (ed.turn === x[0] ? ' on' : '') +
        '" data-act="ed-turn" data-val="' + x[0] + '">' + x[1] + '</button>';
    }).join('');
    var saves = App.customBoards.length
      ? App.customBoards.map(function (cb) {
          return '<div class="custom-row"><div class="custom-meta"><b>' + esc(cb.name || '自定义摆棋') + '</b>' +
            '<span class="dim"> · ' + (cb.turn === 'b' ? '黑先' : '红先') + ' · ' + esc(dateText(cb.time || Date.now())) + '</span></div>' +
            '<div class="row wrap"><button class="btn-mini" data-act="ed-load" data-id="' + cb.id + '">载入</button>' +
            '<button class="btn-mini" data-act="ed-share-saved" data-id="' + cb.id + '">复制分享码</button>' +
            '<button class="btn-mini" data-act="ed-del" data-id="' + cb.id + '">删除</button></div></div>';
        }).join('')
      : '<div class="hint">还没有保存的摆棋；摆好后点「保存摆棋」即可存到本机。</div>';
    return topbar('自定义摆棋 · 残局工坊', '自由摆子 · 合法性校验 · 我的残局 · 分享码', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>摆棋盘 <span class="dim">（先选棋子，再点棋盘落子；选「擦除」点棋子可移除）</span></h2>' +
      '<div class="ed-layout">' +
      '<div class="ed-board-wrap"><div class="ed-grid">' + cells + '</div></div>' +
      '<div class="ed-side">' +
      '<div class="ed-label">棋子</div><div class="ed-palette">' + palHTML + '</div>' +
      '<div class="ed-label mt">残局名称</div>' +
      '<input type="text" class="ed-name" maxlength="16" autocomplete="off" spellcheck="false" data-ed-name="1" placeholder="例如：双车错杀" value="' + esc(ed.name || '') + '">' +
      '<div class="ed-label mt">先行方</div><div class="seg">' + turnHTML + '</div>' +
      '<div class="ed-label mt">对战模式</div><div class="seg">' + modeHTML + '</div>' +
      '<div class="ed-valid ' + (validation.ok ? 'ok' : 'bad') + '">' + (validation.ok ? '校验通过：' : '校验未通过：') + esc(validation.msg) + '</div>' +
      '<div class="row wrap mt">' +
      '<button class="btn primary" data-act="ed-start">' + ic('play') + '开始对局</button>' +
      '<button class="btn" data-act="ed-save">保存摆棋</button>' +
      '<button class="btn ghost" data-act="ed-validate">校验局面</button>' +
      '<button class="btn ghost" data-act="ed-initial">初始局面</button>' +
      '<button class="btn ghost" data-act="ed-clear">清空</button>' +
      '</div>' +
      '<div class="hint mt">要求：双方各有且仅有一个将 / 帅，将 / 帅必须在各自九宫内且不能照面；非行棋方不能被将军；轮到走棋的一方必须有合法着法（将死 / 困毙局面不能开局）。</div>' +
      '</div></div></section>' +
      '<section class="panel"><h2>分享码 <span class="dim">（把当前残局发给别人导入）</span></h2>' +
      '<div class="share-row"><input type="text" class="share-code" id="edShareCode" readonly value="' + esc(shareCode) + '">' +
      '<button class="btn" data-act="ed-copy-share">复制分享码</button></div>' +
      '<div class="share-row mt"><input type="text" class="share-code" id="edShareIn" autocomplete="off" spellcheck="false" placeholder="粘贴 CQ1: 开头的分享码">' +
      '<button class="btn" data-act="ed-import">导入分享码</button></div></section>' +
      '<section class="panel"><h2>我的残局 <span class="dim">（已保存的摆棋 · 本机最多 12 个）</span></h2>' + saves + '</section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer></div>';
  }
  function startEditorGame() {
    manualFlip = null;
    var ed = editorState();
    var v = validatePosition(ed.board, ed.turn);
    if (!v.ok) { toast(v.msg); return; }
    var b = ed.board;
    var kr = -1, kb = -1;
    for (var i = 0; i < 90; i++) {
      if (b[i] === 'K') kr = i;
      else if (b[i] === 'k') kb = i;
    }
    var tmp = {
      board: b.slice(), kings: { r: kr, b: kb }, turn: ed.turn === 'b' ? 'b' : 'r',
      over: false, winner: null, reason: null, history: [], positions: [], lastMove: null, noCapture: 0
    };
    var m = ed.mode;
    Engine.newGame({
      mode: m === 'pvp' ? 'pvp' : 'ai',
      difficulty: App.S.difficulty,
      humanSide: m === 'ai-r' ? 'r' : (m === 'ai-b' ? 'b' : null),
      board: b.slice(), turn: tmp.turn,
      hintLimit: Number(App.S.hintLimit) || 0,
      longCheckRule: App.S.longCheckRule === true
    });
    sel = null; selTargets = []; hintMove = null; replay = null;
    stopTimers();
    if (currentView() !== 'game') nav('game'); else render();
  }
  function viewPuzzles() {
    var dp = dailyPuzzle();
    var dailySolved = App.daily && App.daily.date === dp.dateKey && App.daily.solved && App.daily.puzzleId === dp.p.id;
    var dailySteps = dailySolved ? App.daily.steps : 0;
    var dailyHTML = '<section class="panel daily-panel"><h2>今日残局 <span class="dim">' + dp.dateKey + ' · 每日自动轮换</span></h2>' +
      '<div class="daily-info"><b>' + dp.p.name + '</b> <span class="dim">· ' + dp.p.level + ' · ' + dp.p.goal + '（参考 ' + dp.p.par + ' 步杀）</span>' +
      '<div class="hint mt">' + dp.p.desc + '</div></div>' +
      '<div class="row wrap mt"><button class="btn primary" data-act="puzzle-start" data-id="' + dp.p.id + '" data-daily="1">' +
      (dailySolved ? '再挑战今日残局' : '开始今日残局') + '</button>' +
      (dailySolved ? '<span class="pz-badge">今日已通关' + (dailySteps ? ' · ' + dailySteps + ' 步' : '') + '</span>' : '') +
      '<button class="btn ghost" data-nav="editor">' + ic('editor') + '自定义摆棋</button></div></section>';
    var doneCount = PUZZLES.filter(function (p) { return App.puzzleDone[p.id] !== undefined; }).length;
    var totalStars = 0;
    PUZZLES.forEach(function (p) { if (App.puzzleDone[p.id] !== undefined) totalStars += (App.puzzleStars && App.puzzleStars[p.id]) || 1; });
    var pct = Math.round(doneCount / PUZZLES.length * 100);
    var pFilters = [['all', '全部'], ['todo', '未通关'], ['done', '已通关'],
      ['入门', '入门'], ['进阶', '进阶'], ['高手', '高手'], ['大师', '大师']];
    var pFilterRow = '<div class="seg filter-row">' + pFilters.map(function (f) {
      return '<button class="btn' + (puzzleFilter === f[0] ? ' on' : '') + '" data-pzf="' + f[0] + '">' + f[1] + '</button>';
    }).join('') + '</div>';
    var shown = PUZZLES.map(function (p, idx) { return { p: p, idx: idx }; }).filter(function (item) {
      var done = App.puzzleDone[item.p.id] !== undefined;
      if (puzzleFilter === 'todo') return !done;
      if (puzzleFilter === 'done') return done;
      if (puzzleFilter === '入门' || puzzleFilter === '进阶' || puzzleFilter === '高手' || puzzleFilter === '大师') {
        return item.p.level === puzzleFilter;
      }
      return true;
    });
    var lastChapter = '';
    var cards = shown.length ? shown.map(function (item) {
      var p = item.p, idx = item.idx;
      var done = App.puzzleDone[p.id] !== undefined;
      var best = done ? App.puzzleDone[p.id] : 0;
      var stars = (App.puzzleStars && App.puzzleStars[p.id]) || (done ? 1 : 0);
      var chapter = idx < 8 ? '上篇 · 经典杀法' : (idx < 16 ? '中篇 · 组合杀法' : '下篇 · 精妙杀法');
      var chapterHead = '';
      if (chapter !== lastChapter) {
        lastChapter = chapter;
        chapterHead = '<div class="pz-chapter">' + chapter + ' <span class="dim">（第 ' +
          (idx < 8 ? '1–8' : (idx < 16 ? '9–16' : '17–24')) + ' 关）</span></div>';
      }
      return chapterHead + '<div class="pz-card' + (done ? ' done' : '') + '">' +
        '<div class="pz-head"><span class="pz-no">第 ' + (idx + 1) + ' 关</span>' +
        '<span class="pz-name">' + p.name + '</span><span class="pz-level">' + p.level + '</span>' +
        (done ? '<span class="pz-badge">已通关' + (best ? ' · ' + best + ' 步' : '') +
          ' · <span class="pz-stars" aria-label="' + stars + ' 星">' + '★'.repeat(stars) + '</span></span>' : '') + '</div>' +
        '<div class="pz-desc">' + p.desc + '</div>' +
        '<div class="pz-meta">红先 · ' + p.goal + '（参考 ' + p.par + ' 步杀）</div>' +
        '<div class="mt"><button class="btn ' + (done ? '' : 'primary') + '" data-act="puzzle-start" data-id="' + p.id + '">' +
        (done ? '再挑战' : '开始挑战') + '</button></div></div>';
    }).join('') : '<p class="muted pz-empty">没有符合当前筛选条件的残局。</p>';
    var progressHTML = '<div class="pz-progress-wrap">' +
      '<div class="pz-progress"><div class="pz-progress-bar" style="width:' + pct + '%"></div></div>' +
      '<span class="pz-progress-val">' + doneCount + ' / ' + PUZZLES.length + '（' + pct + '%）· ★ ' + totalStars + ' / ' + (PUZZLES.length * 3) + '</span></div>';
    return topbar('残局挑战', '每日残局 · ' + PUZZLES.length + ' 个经典杀法 · 自定义摆棋', '', true) +
      '<div class="wrap narrow">' +
      dailyHTML +
      '<section class="panel"><h2>关卡 <span class="dim">（已通关 ' + doneCount + ' / ' + PUZZLES.length + '）</span></h2>' +
      '<p class="muted">每一关都是红方先行、以将死黑方为目标：你执红，AI 执黑防守。点「提示」可看推荐着法（次数按开局设置，默认不限），悔棋可撤回两步。</p>' +
      progressHTML + pFilterRow +
      '<div class="pz-grid">' + cards + '</div>' +
      (doneCount ? '<div class="row wrap mt"><button class="btn ghost" data-act="reset-puzzles">重置通关记录</button></div>' : '') +
      '</section><footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer></div>';
  }

  /* ---------------- 多人对战 ---------------- */
  function lobbyArr() {
    if (!lobbyNames) lobbyNames = ['', '', '', '', '', ''];
    while (lobbyNames.length < 6) lobbyNames.push('');
    return lobbyNames;
  }
  function lobbyByesValid() {
    var out = [];
    (lobbyByes || []).forEach(function (i) {
      if (i >= 0 && i < 6 && out.indexOf(i) < 0 && out.length < 2) out.push(i);
    });
    return out;
  }
  function toggleLobbyBye(idx) {
    if (!(idx >= 0 && idx < 6)) return;
    var cur = lobbyByesValid();
    var pos = cur.indexOf(idx);
    if (pos >= 0) cur.splice(pos, 1);
    else {
      if (cur.length >= 2) { toast('轮空只能选 2 人，请先取消一位'); beep(260, 0.08, 'square', 0.04); return; }
      cur.push(idx);
    }
    lobbyByes = cur;
    beep(600, 0.05, 'square', 0.03);
    render();
  }
  function lobbyPreviewHTML() {
    var size = multiSizeVal(App.S.multiSize);
    var names = lobbyArr();
    function nm(i) {
      var v = (names[i] || '').trim();
      return '<b>' + (v ? esc(v) : '玩家' + (i + 1)) + '</b>';
    }
    if (size === 3) {
      var loopOn = App.S.multiLoop === true;
      if (!loopOn) {
        return '<div class="multi-sched">' +
          '<div><span class="ms-no">第 1 场</span> ' + nm(0) + '（红） vs ' + nm(1) + '（黑）</div>' +
          '<div><span class="ms-no">第 2 场</span> ' + nm(1) + '（红） vs ' + nm(2) + '（黑）</div>' +
          '<div><span class="ms-no">第 3 场</span> ' + nm(2) + '（红） vs ' + nm(0) + '（黑）</div>' +
          '<div class="hint mt">共 3 场，每人各下两场且红黑各一次；胜 2 分 / 平 1 分 / 负 0 分，按积分排出 1–3 名。</div></div>';
      }
      return '<div class="multi-sched">' +
        '<div><span class="ms-no">第 1 场</span> ' + nm(0) + '（红） vs ' + nm(1) + '（黑）</div>' +
        '<div><span class="ms-no">第 2 场</span> ' + nm(1) + '（红） vs ' + nm(2) + '（黑）</div>' +
        '<div><span class="ms-no">第 3 场</span> ' + nm(2) + '（红） vs ' + nm(0) + '（黑）</div>' +
        '<div><span class="ms-no">第 4 场</span> 随机选 1 队，与另外两队分别加赛（交换黑白）</div>' +
        '<div><span class="ms-no">第 5 场</span> 该队再与另一队加赛（交换黑白），共 5 场</div>' +
        '<div class="hint mt">3 人双循环：开赛时随机选 1 队多赛 2 场；胜 2 分 / 平 1 分 / 负 0 分，按积分 → 胜场 → 相互交手胜场合计排出 1–3 名。</div></div>';
    }
    var isBo3 = App.S.multiFinal === 'bo3';
    if (size === 4) {
      var doubleOn4 = App.S.multiDouble === true;
      var resetOn4 = App.S.multiReset !== false;
      if (doubleOn4) {
        return '<div class="multi-sched">' +
          '<div><span class="ms-no">胜者组半决赛</span> 随机抽签，两两对战（' + nm(0) + ' / ' + nm(1) + ' / ' + nm(2) + ' / ' + nm(3) + '）</div>' +
          '<div><span class="ms-no">败者组首轮</span> 两场胜者组半决赛负者对决，负者第四名</div>' +
          '<div><span class="ms-no">胜者组决赛</span> 两场胜者组半决赛胜者对决</div>' +
          '<div><span class="ms-no">败者组决赛</span> 败者组首轮胜者 vs 胜者组决赛负者，负者季军</div>' +
          '<div><span class="ms-no">总决赛</span> 胜者组决赛胜者 vs 败者组决赛胜者（' + (isBo3 ? '三局两胜，先赢两局夺冠' : '一场定胜负') + '）</div>' +
          '<div><span class="ms-no">重置赛</span> ' + (resetOn4
            ? '开启：若败者组冠军赢下首场总决赛，追加「总决赛・重置赛」（双方交换黑白）'
            : '关闭：首场总决赛胜者即冠军，不设重置赛') + '</div>' +
          '<div class="hint mt">4 人双败淘汰不设季军赛；淘汰赛和棋则交换红黑加赛，直到分出胜负；三局两胜仅用于总决赛 / 重置赛。</div></div>';
      }
      var thirdOn4 = App.S.multiThird !== false;
      return '<div class="multi-sched">' +
        '<div><span class="ms-no">半决赛</span> 随机抽签，两两对战（' + nm(0) + ' / ' + nm(1) + ' / ' + nm(2) + ' / ' + nm(3) + '）</div>' +
        (thirdOn4
          ? '<div><span class="ms-no">季军赛</span> 半决赛两位负者对决，决出第 3、4 名</div>'
          : '<div><span class="ms-no">季军赛</span> 未设：两位半决赛负者并列季军（四强）</div>') +
        '<div><span class="ms-no">决赛</span> 半决赛两位胜者对决（' + (isBo3 ? '三局两胜，先赢两局夺冠' : '一场定胜负') + '）</div>' +
        '<div class="hint mt">淘汰赛和棋则交换红黑加赛，直到分出胜负；最终排出' + (thirdOn4 ? ' 1–4 名' : '冠军、亚军，其余两位并列季军') + '。</div></div>';
    }
    var byes = lobbyByesValid();
    var rem = [];
    for (var i = 0; i < 6; i++) if (byes.indexOf(i) < 0) rem.push(i);
    var byeTxt = byes.length
      ? byes.map(nm).join('、') + (byes.length === 2 ? '（直接进入半决赛）' : '') +
        (byes.length < 2 ? '（还需再选 ' + (2 - byes.length) + ' 位）' : '')
      : '<span class="hint">请点击名字右侧的「轮空」选择 2 位轮空玩家</span>';
    var thirdOn6 = App.S.multiThird !== false;
    var fifthOn6 = App.S.multiFifth !== false;
    return '<div class="multi-sched">' +
      '<div><span class="ms-no">轮空</span> ' + byeTxt + '</div>' +
      '<div><span class="ms-no">首轮</span> 其余 4 人随机抽签，两两对阵（' + (rem.length === 4 ? rem.map(nm).join(' / ') : '待选择轮空') + '）</div>' +
      '<div><span class="ms-no">半决赛</span> 首轮第 1 场胜者 vs 轮空①，首轮第 2 场胜者 vs 轮空②</div>' +
      (thirdOn6
        ? '<div><span class="ms-no">季军赛</span> 两位半决赛负者对决，决出第 3、4 名</div>'
        : '<div><span class="ms-no">季军赛</span> 未设：两位半决赛负者并列季军</div>') +
      (fifthOn6
        ? '<div><span class="ms-no">5–6 名战</span> 首轮两位负者对决，决出第 5、6 名</div>'
        : '<div><span class="ms-no">5–6 名战</span> 未设：首轮两位负者并列第五名</div>') +
      '<div><span class="ms-no">决赛</span> 两位半决赛胜者对决（' + (isBo3 ? '三局两胜，先赢两局夺冠' : '一场定胜负') + '）</div>' +
      '<div class="hint mt">6 人淘汰赛：2 位轮空玩家直接进半决赛，其余 4 人首轮随机两两对阵；每场和棋交换红黑加赛，直到分出胜负。</div></div>';
  }
  function refreshLobbyPreview() {
    var el = $('lobbyPreview');
    if (el) el.innerHTML = lobbyPreviewHTML();
  }
  function viewMultiLobby() {
    var size = multiSizeVal(App.S.multiSize);
    var names = lobbyArr();
    var byes = lobbyByesValid();
    var inputs = '';
    for (var i = 0; i < size; i++) {
      var isBye = size === 6 && byes.indexOf(i) >= 0;
      inputs += '<label class="name-field' + (isBye ? ' is-bye' : '') + '"><span class="nf-no">' + (i + 1) + '</span>' +
        '<input type="text" maxlength="10" autocomplete="off" spellcheck="false" data-lobby-name="' + i + '" value="' +
        esc(names[i] || '') + '" placeholder="玩家 ' + (i + 1) + ' 的名字" aria-label="玩家 ' + (i + 1) + ' 的名字">' +
        (size === 6 ? '<button type="button" class="bye-btn' + (isBye ? ' on' : '') + '" data-act="lobby-bye" data-idx="' + i + '">' +
          (isBye ? '轮空' + ic('check') : '轮空') + '</button>' : '') +
        '</label>';
    }
    var isDoubleOn = size === 4 && App.S.multiDouble === true;
    var resetOn = App.S.multiReset !== false;
    var loopOn = size === 3 && App.S.multiLoop === true;
    return topbar('多人对战', '先填好每位玩家的名字 · 再开始对战', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>选择人数</h2>' +
      '<div class="seg">' + seg('multiSize', [[3, '3 人 · 轮流对战'], [4, '4 人 · 随机淘汰'], [6, '6 人 · 2 人轮空淘汰']], size) + '</div>' +
      (size === 3
        ? '<div class="row wrap mt"><span class="hint">双循环</span><div class="seg">' +
          seg('multiLoop', [[1, '开启'], [0, '关闭']], App.S.multiLoop ? 1 : 0) + '</div>' +
          '<span class="hint">随机选 1 队与另两队各加赛 1 场（交换黑白），共 5 场</span></div>'
        : '') +
      (size === 4
        ? '<div class="row wrap mt"><span class="hint">双败赛制</span><div class="seg">' +
          seg('multiDouble', [[1, '开启双败'], [0, '单败淘汰']], App.S.multiDouble ? 1 : 0) + '</div>' +
          '<span class="hint">胜者组半决赛 → 败者组首轮 → 胜者组决赛 → 败者组决赛 → 总决赛</span></div>' +
          '<div class="row wrap mt"><span class="hint">总决赛重置赛</span><div class="seg">' +
          seg('multiReset', [[1, '开启'], [0, '关闭']], resetOn ? 1 : 0) + '</div>' +
          '<span class="hint">仅双败生效：败者组冠军赢下首场总决赛则加赛一场（交换黑白）</span></div>'
        : '') +
      (size >= 4
        ? '<div class="row wrap mt"><span class="hint">决赛赛制</span><div class="seg">' +
          seg('multiFinal', [['bo1', '一场定胜负'], ['bo3', '三局两胜']], App.S.multiFinal) + '</div>' +
          '<span class="hint">' + (isDoubleOn ? '三局两胜仅用于总决赛 / 重置赛，每局交换红黑' : '三局两胜先赢两局夺冠，每局交换红黑') + '</span></div>'
        : '') +
      (size >= 4 && !isDoubleOn
        ? '<div class="row wrap mt"><span class="hint">季军赛</span><div class="seg">' +
          seg('multiThird', [[1, '设季军赛'], [0, '不设']], App.S.multiThird ? 1 : 0) + '</div>' +
          '<span class="hint">可选：设则决出第 3、4 名，不设则两位半决赛负者并列季军</span></div>'
        : '') +
      (size === 6
        ? '<div class="row wrap mt"><span class="hint">5–6 名战</span><div class="seg">' +
          seg('multiFifth', [[1, '设 5–6 名战'], [0, '不设']], App.S.multiFifth ? 1 : 0) + '</div>' +
          '<span class="hint">可选：设则首轮两位负者决出第 5、6 名，不设则并列第五</span></div>'
        : '') +
      '<div class="hint mt">' + (size === 3
        ? (loopOn
          ? '3 人双循环：原有 3 场照旧，开赛随机选 1 队与另两队各加赛 1 场（交换黑白），共 5 场。'
          : '3 人轮流：1 打 2 → 2 打 3 → 1 打 3，每场红黑轮换。')
        : (size === 4
          ? (isDoubleOn
            ? '4 人双败：胜者组半决赛 → 败者组首轮 → 胜者组决赛 → 败者组决赛 → 总决赛；不设季军赛，和棋换色加赛。'
            : '4 人随机抽签：两两半决赛 → 决赛（季军赛可选）；淘汰赛和棋换色加赛。')
          : '6 人随机淘汰：在下方名字旁选择 2 位轮空玩家，其余 4 人随机两两对阵；胜者与轮空玩家半决赛，再胜进决赛。')) + '</div></section>' +
      '<section class="panel"><h2>玩家名字 <span class="dim">（每人填一个，不能重名' +
      (size === 6 ? '；点击「轮空」选择 2 位轮空玩家' : '') + '）</span></h2>' +
      '<div class="name-grid' + (size === 4 ? ' four' : (size === 6 ? ' six' : '')) + '">' + inputs + '</div>' +
      '<div class="multi-preview" id="lobbyPreview">' + lobbyPreviewHTML() + '</div>' +
      '<div class="row wrap mt">' +
      '<button class="btn primary big" data-act="multi-start">' + ic('play') + '开始对战</button>' +
      '<button class="btn ghost" data-nav="">返回首页</button>' +
      '</div>' +
      '<div class="hint mt">每场结束后提示下一场；全部结束后自动生成本届排行榜，并保存到「多人排行」记录。</div>' +
      '</section>' +
      '<footer class="foot"><a class="foot-link" href="#/multi-rank">' + ic('trophy') + '查看多人排行记录</a> · ' +
      '<a class="foot-link" href="#/">← 回到开始菜单</a></footer>' +
      '</div>';
  }

  function mkMultiMatch(type, label, short, a, b, red, black, kind) {
    return {
      type: type, kind: kind || type, label: label, short: short, a: a, b: b, red: red, black: black,
      winner: undefined, reason: '', moves: 0, gameId: '',
      elapsed: 0, startAt: 0, bo: 1, sw: {}, gameResults: []
    };
  }
  function buildMultiSession(names, byes) {
    var size = names.length;
    var s = {
      id: 'ms' + Date.now() + Math.floor(Math.random() * 1000),
      time: Date.now(), size: size, names: names.slice(), byes: null,
      matches: [], cur: 0, stage: 'running',
      finalBo: App.S.multiFinal === 'bo3' ? 3 : 1,
      thirdOn: (size === 4 || size === 6) && App.S.multiThird !== false,
      fifthOn: size === 6 && App.S.multiFifth !== false,
      double: size === 4 && App.S.multiDouble === true,
      reset: App.S.multiReset !== false,
      loop: size === 3 && App.S.multiLoop === true,
      extra: null
    };
    if (s.double) s.thirdOn = false;
    function shuffle(arr) {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    }
    if (size === 3) {
      var arr3 = [
        mkMultiMatch('r1', '第 1 场', '1 打 2', 0, 1, 0, 1),
        mkMultiMatch('r2', '第 2 场', '2 打 3', 1, 2, 1, 2),
        mkMultiMatch('r3', '第 3 场', '1 打 3', 0, 2, 2, 0)
      ];
      if (s.loop) {
        var e = Math.floor(Math.random() * 3);
        s.extra = e;
        var others = [];
        for (var oi = 0; oi < 3; oi++) if (oi !== e) others.push(oi);
        for (var ej = 0; ej < others.length; ej++) {
          var other = others[ej];
          var orig = null;
          for (var oi2 = 0; oi2 < 3; oi2++) {
            var om = arr3[oi2];
            if ((om.red === e && om.black === other) || (om.red === other && om.black === e)) { orig = om; break; }
          }
          if (!orig) continue;
          var red2 = orig.black, black2 = orig.red;
          var extraNo = arr3.length + 1;
          arr3.push(mkMultiMatch('r' + extraNo, '第 ' + extraNo + ' 场',
            (e + 1) + ' 打 ' + (other + 1) + ' · 双循环', red2, black2, red2, black2));
        }
      }
      s.matches = arr3;
    } else if (size === 4) {
      var order = shuffle([0, 1, 2, 3]);
      if (s.double) {
        var arrD = [
          mkMultiMatch('wb1', '胜者组半决赛 1', '胜者组半决赛 1', order[0], order[1], order[0], order[1]),
          mkMultiMatch('wb2', '胜者组半决赛 2', '胜者组半决赛 2', order[2], order[3], order[2], order[3]),
          mkMultiMatch('lb1', '败者组首轮', '败者组首轮', null, null, null, null),
          mkMultiMatch('wbf', '胜者组决赛', '胜者组决赛', null, null, null, null),
          mkMultiMatch('lbf', '败者组决赛', '败者组决赛', null, null, null, null),
          mkMultiMatch('gf', '总决赛', '总决赛', null, null, null, null)
        ];
        arrD[5].bo = s.finalBo;
        s.matches = arrD;
      } else {
        var arr4 = [
          mkMultiMatch('sf', '半决赛 1', '半决赛 1', order[0], order[1], order[0], order[1], 'sf1'),
          mkMultiMatch('sf', '半决赛 2', '半决赛 2', order[2], order[3], order[2], order[3], 'sf2')
        ];
        if (s.thirdOn) arr4.push(mkMultiMatch('third', '季军赛', '季军赛', null, null, null, null));
        var fm4 = mkMultiMatch('final', '决赛', '决赛', null, null, null, null);
        fm4.bo = s.finalBo;
        arr4.push(fm4);
        s.matches = arr4;
      }
    } else {
      var byeArr = (byes || []).slice();
      if (byeArr.length !== 2 || byeArr[0] === byeArr[1]) byeArr = [0, 1];
      s.byes = byeArr.slice();
      var rem = [];
      for (var r = 0; r < 6; r++) if (byeArr.indexOf(r) < 0) rem.push(r);
      shuffle(rem);
      var arr6 = [
        mkMultiMatch('qf1', '首轮 1', '首轮 1', rem[0], rem[1], rem[0], rem[1]),
        mkMultiMatch('qf2', '首轮 2', '首轮 2', rem[2], rem[3], rem[2], rem[3]),
        mkMultiMatch('sf1', '半决赛 1', '半决赛 1', null, null, null, null),
        mkMultiMatch('sf2', '半决赛 2', '半决赛 2', null, null, null, null)
      ];
      if (s.thirdOn) arr6.push(mkMultiMatch('third', '季军赛', '季军赛', null, null, null, null));
      if (s.fifthOn) arr6.push(mkMultiMatch('fifth', '5–6 名战', '5–6 名战', null, null, null, null));
      var fm6 = mkMultiMatch('final', '决赛', '决赛', null, null, null, null);
      fm6.bo = s.finalBo;
      arr6.push(fm6);
      s.matches = arr6;
    }
    return s;
  }

  function startMultiFromLobby() {
    var size = multiSizeVal(App.S.multiSize);
    var arr = lobbyArr();
    var names = [];
    for (var i = 0; i < size; i++) {
      var v = String(arr[i] || '').trim().replace(/\s+/g, ' ');
      if (!v) { toast('请先填写玩家 ' + (i + 1) + ' 的名字'); return; }
      if (v.length > 10) v = v.slice(0, 10);
      names.push(v);
    }
    for (var a = 0; a < names.length; a++) {
      for (var b = a + 1; b < names.length; b++) {
        if (names[a] === names[b]) { toast('玩家名字不能重复：' + names[a]); return; }
      }
    }
    var byes = null;
    if (size === 6) {
      byes = lobbyByesValid();
      if (byes.length !== 2) { toast('6 人赛请在名字旁选择 2 位轮空玩家'); return; }
    }
    multi = buildMultiSession(names, byes);
    lobbyNames = null;
    startCurrentMultiMatch(false);
  }

  function startCurrentMultiMatch(swapColors) {
    if (!multi) return;
    manualFlip = null;
    var m = multi.matches[multi.cur];
    if (!m || m.red === null || m.red === undefined || m.black === null || m.black === undefined) return;
    if (swapColors) { var t = m.red; m.red = m.black; m.black = t; }
    m.startAt = Date.now();
    Engine.newGame({
      mode: 'multi', difficulty: 'normal', humanSide: null,
      hintLimit: Number(App.S.hintLimit) || 0,
      longCheckRule: App.S.longCheckRule === true
    });
    sel = null; selTargets = [];
    hintMove = null; replay = null;
    stopTimers();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  function findMultiMatch(type) {
    if (!multi) return null;
    for (var i = 0; i < multi.matches.length; i++) {
      var m = multi.matches[i];
      if ((m.type || m.kind) === type || m.kind === type) return m;
    }
    return null;
  }
  function multiMatchesOfType(type) {
    if (!multi) return [];
    return multi.matches.filter(function (m) { return (m.type || m.kind) === type; });
  }
  function isMultiFinalType(type) {
    return type === 'final' || type === 'gf' || type === 'gf2';
  }
  function multiFinalMatch() {
    if (!multi || !multi.double) return findMultiMatch('final');
    return findMultiMatch('gf2') || findMultiMatch('gf');
  }
  function multiWinnerOf(m) {
    if (!m || m.winner === undefined || m.winner === null) return null;
    return m.winner;
  }
  function multiLoserOf(m) {
    if (!m || m.winner === undefined || m.winner === null) return null;
    if (m.winner !== m.a && m.winner !== m.b) return null;
    return m.winner === m.a ? m.b : m.a;
  }
  /* 根据已结束场次自动填充后续对阵（4 人单败/双败；6 人：首轮→半决赛→名次战/决赛） */
  function refreshMultiPlaceholders() {
    if (!multi) return;
    function fill(m, a, b, bo) {
      if (!m || m.red !== null && m.red !== undefined) return;
      if (a === null || a === undefined || b === null || b === undefined) return;
      m.a = a; m.b = b; m.red = a; m.black = b;
      if (bo) m.bo = bo;
      m.sw = {}; m.gameResults = []; m.winner = undefined;
      m.elapsed = 0; m.moves = 0; m.reason = ''; m.gameId = '';
    }
    if (multi.size === 4) {
      if (multi.double) {
        var wb1 = findMultiMatch('wb1'), wb2 = findMultiMatch('wb2');
        var lb1 = findMultiMatch('lb1'), wbf = findMultiMatch('wbf');
        var lbf = findMultiMatch('lbf'), gf = findMultiMatch('gf');
        fill(lb1, multiLoserOf(wb1), multiLoserOf(wb2));
        fill(wbf, multiWinnerOf(wb1), multiWinnerOf(wb2));
        fill(lbf, multiWinnerOf(lb1), multiLoserOf(wbf));
        fill(gf, multiWinnerOf(wbf), multiWinnerOf(lbf), multi.finalBo);
      } else {
        var sfs = multiMatchesOfType('sf');
        var sf1 = sfs[0] || null, sf2 = sfs[1] || null;
        fill(findMultiMatch('third'), multiLoserOf(sf1), multiLoserOf(sf2));
        fill(findMultiMatch('final'), multiWinnerOf(sf1), multiWinnerOf(sf2), multi.finalBo);
      }
    } else if (multi.size === 6) {
      var qf1 = findMultiMatch('qf1'), qf2 = findMultiMatch('qf2');
      var sf1b = findMultiMatch('sf1'), sf2b = findMultiMatch('sf2');
      var bye = multi.byes || [0, 1];
      fill(sf1b, multiWinnerOf(qf1), bye[0]);
      fill(sf2b, multiWinnerOf(qf2), bye[1]);
      fill(findMultiMatch('third'), multiLoserOf(sf1b), multiLoserOf(sf2b));
      fill(findMultiMatch('fifth'), multiLoserOf(qf1), multiLoserOf(qf2));
      fill(findMultiMatch('final'), multiWinnerOf(sf1b), multiWinnerOf(sf2b), multi.finalBo);
    }
  }
  /* 4 人双败：开启重置赛且败者组冠军赢下首场总决赛时，追加交换黑白的重置赛 */
  function appendDoubleResetIfNeeded(m) {
    if (!multi || !multi.double || !m || (m.type || m.kind) !== 'gf') return null;
    if (multi.reset === false) return null;
    if (m.winner === null || m.winner === undefined) return null;
    var lbf = findMultiMatch('lbf');
    var lbChamp = multiWinnerOf(lbf);
    if (lbChamp === null || m.winner !== lbChamp) return null;
    var existing = findMultiMatch('gf2');
    if (existing) return existing;
    var gm = mkMultiMatch('gf2', '总决赛・重置赛', '重置赛', m.a, m.b, m.black, m.red);
    gm.bo = multi.finalBo;
    multi.matches.push(gm);
    return gm;
  }

  function multiAdvanceAfterMatch(m, winTxt, reason) {
    if (!multi || !m) return;
    var names = multi.names;
    refreshMultiPlaceholders();
    appendDoubleResetIfNeeded(m);
    var lastOne = multi.cur >= multi.matches.length - 1;
    if (lastOne) { finishMultiSession(); return; }
    var nextIdx = multi.cur + 1;
    var next = multi.matches[nextIdx];
    var nextType = next.type || next.kind;
    var nextFmt = (isMultiFinalType(nextType) && next.bo === 3) ? '（三局两胜）' : '';
    var body = '<p class="muted">' + esc(m.label) + '：' + winTxt + (reason ? '（' + esc(reason) + '）' : '') +
      ' · 用时 ' + fmtDur(m.elapsed) + '</p>' +
      '<p class="muted">下一场 · ' + esc(next.label) + nextFmt + '：<b>' + esc(names[next.red]) + '</b>（红） vs <b>' +
      esc(names[next.black]) + '</b>（黑）</p>';
    if (m.winner !== null && m.winner !== undefined) winJingle(); else drawTone();
    showModal(ic('check') + ' ' + esc(m.label) + '结束', body, [
      { label: '进入下一场', cls: 'primary', fn: function () { multi.cur = nextIdx; startCurrentMultiMatch(false); } }
    ]);
  }

  function multiEndMatch(G, rec) {
    if (!multi) return;
    var m = multi.matches[multi.cur];
    if (!m) return;
    var names = multi.names;
    var gameElapsed = Math.max(0, Date.now() - (m.startAt || Date.now()));
    var winnerIdx = G.winner === 'r' ? m.red : (G.winner === 'b' ? m.black : null);
    var mType = m.type || m.kind;
    var isBo3Final = isMultiFinalType(mType) && m.bo === 3;

    /* 总决赛三局两胜：先赢两局者夺冠；每局交换红黑，和棋不记小分但计入局次 */
    if (isBo3Final) {
      m.elapsed = (m.elapsed || 0) + gameElapsed;
      m.moves = (m.moves || 0) + G.history.length;
      m.reason = G.reason;
      m.gameId = rec.id;
      m.gameResults = m.gameResults || [];
      m.sw = m.sw || {};
      m.gameResults.push({ winner: winnerIdx, moves: G.history.length, elapsed: gameElapsed, gameId: rec.id });
      if (winnerIdx !== null) m.sw[winnerIdx] = (m.sw[winnerIdx] || 0) + 1;
      var gno = m.gameResults.length;
      var scA = m.sw[m.a] || 0, scB = m.sw[m.b] || 0;
      if (scA < 2 && scB < 2) {
        var reasonD = REASON_TEXT[G.reason] || G.reason || '';
        var drawTxt = winnerIdx === null
          ? '双方和棋'
          : (esc(names[winnerIdx]) + '（' + (winnerIdx === m.red ? '红方' : '黑方') + '）获胜');
        var nextRed = m.black, nextBlack = m.red;
        if (winnerIdx !== null) winJingle(); else drawTone();
        showModal(esc(m.label) + ' · 第 ' + gno + ' 局结束',
          '<p class="muted">' + drawTxt + (reasonD ? '（' + esc(reasonD) + '）' : '') + ' · 用时 ' + fmtDur(gameElapsed) + '</p>' +
          '<p class="muted">三局两胜大比分：<b>' + esc(names[m.a]) + ' ' + scA + ' : ' + scB + ' ' + esc(names[m.b]) + '</b></p>' +
          '<p class="muted">下一局交换红黑：<b>' + esc(names[nextRed]) + '</b>（红） vs <b>' + esc(names[nextBlack]) + '</b>（黑）</p>', [
            { label: '开始下一局', cls: 'primary', fn: function () { startCurrentMultiMatch(true); } }
          ]);
        return;
      }
      m.winner = scA >= 2 ? m.a : m.b;
      multiAdvanceAfterMatch(m, esc(names[m.winner]) + ' 赢下三局两胜系列赛',
        '大比分 ' + Math.max(scA, scB) + ' : ' + Math.min(scA, scB));
      return;
    }

    /* 4/6 人淘汰赛（胜者组 / 败者组 / 首轮 / 半决赛 / 季军赛 / 5–6 名战 / 决赛）：和棋必须换色加赛，直到分出胜负 */
    if (G.winner === null && multi.size !== 3) {
      m.elapsed = (m.elapsed || 0) + gameElapsed;
      drawTone();
      showModal('和棋 · 需要加赛',
        '<p class="muted">' + esc(m.label) + '：' + esc(names[m.red]) + '（红） vs ' + esc(names[m.black]) +
        '（黑）和棋。淘汰赛必须分出胜负，将交换红黑再赛一场。</p>', [
          { label: '交换红黑，开始加赛', cls: 'primary', fn: function () { startCurrentMultiMatch(true); } }
        ]);
      return;
    }
    m.elapsed = (m.elapsed || 0) + gameElapsed;
    m.moves = (m.moves || 0) + G.history.length;
    m.reason = G.reason;
    m.gameId = rec.id;
    var winTxt = winnerIdx === null
      ? '双方和棋'
      : (esc(names[winnerIdx]) + '（' + (winnerIdx === m.red ? '红方' : '黑方') + '）获胜');
    var reason = REASON_TEXT[G.reason] || G.reason || '';
    m.winner = winnerIdx;

    /* 根据已结束场次自动生成后续对阵（含双败败者组 / 重置赛与 6 人首轮→半决赛→名次战→决赛） */
    multiAdvanceAfterMatch(m, winTxt, reason);
  }

  function buildMultiRanking() {
    var names = multi.names, rows = [], i, j, k;
    if (multi.size === 3) {
      for (i = 0; i < 3; i++) rows.push({ idx: i, name: names[i], played: 0, w: 0, d: 0, l: 0, pts: 0 });
      multi.matches.forEach(function (m) {
        if (m.winner === undefined || m.red === null) return;
        var r1 = rows[m.red], r2 = rows[m.black];
        r1.played++; r2.played++;
        if (m.winner === null) { r1.d++; r2.d++; r1.pts++; r2.pts++; }
        else {
          var wr = rows[m.winner];
          var lr = rows[m.winner === m.red ? m.black : m.red];
          wr.w++; wr.pts += 2; lr.l++;
        }
      });
      function h2h(a, b) {
        /* 双循环下两人可能多次交手：按双方交手胜场合计比较 */
        var aw = 0, bw = 0;
        for (var x = 0; x < multi.matches.length; x++) {
          var mm = multi.matches[x];
          if (mm.winner === undefined || mm.red === null) continue;
          var hasA = mm.red === a.idx || mm.black === a.idx;
          var hasB = mm.red === b.idx || mm.black === b.idx;
          if (hasA && hasB) {
            if (mm.winner === a.idx) aw++;
            else if (mm.winner === b.idx) bw++;
          }
        }
        if (aw > bw) return 1;
        if (bw > aw) return -1;
        return 0;
      }
      /* 先按 积分 → 胜场 分组；同组只有两人时看相互胜负，三人及以上同分同胜场按并列 */
      rows.sort(function (a, b) {
        if (a.pts !== b.pts) return b.pts - a.pts;
        if (a.w !== b.w) return b.w - a.w;
        return a.idx - b.idx;
      });
      var curIdx = 0;
      while (curIdx < rows.length) {
        var end = curIdx + 1;
        while (end < rows.length && rows[end].pts === rows[curIdx].pts && rows[end].w === rows[curIdx].w) end++;
        var gsz = end - curIdx;
        if (gsz === 2) {
          var h = h2h(rows[curIdx], rows[curIdx + 1]);
          if (h === 0) {
            rows[curIdx].rank = curIdx + 1;
            rows[curIdx + 1].rank = curIdx + 1;
          } else {
            if (h < 0) { var tmp = rows[curIdx]; rows[curIdx] = rows[curIdx + 1]; rows[curIdx + 1] = tmp; }
            rows[curIdx].rank = curIdx + 1;
            rows[curIdx + 1].rank = curIdx + 2;
          }
        } else {
          for (var gi = curIdx; gi < end; gi++) rows[gi].rank = curIdx + 1;
        }
        curIdx = end;
      }
    } else {
      var size = multi.size;
      var finalM = multiFinalMatch();
      var thirdM = findMultiMatch('third');
      var fifthM = findMultiMatch('fifth');
      var champ = finalM.winner;
      var runner = finalM.winner === finalM.a ? finalM.b : finalM.a;
      var wins = [], played = [];
      for (i = 0; i < size; i++) { wins[i] = 0; played[i] = 0; }
      multi.matches.forEach(function (m) {
        if (m.winner !== undefined && m.a !== null && m.b !== null && m.a !== undefined) {
          played[m.a]++; played[m.b]++;
          if (m.winner !== null) wins[m.winner]++;
        }
      });
      function prow(idx, rank, note) {
        return { idx: idx, name: names[idx], rank: rank, note: note || '', w: wins[idx], played: played[idx] || 0 };
      }
      rows = [prow(champ, 1, '冠军'), prow(runner, 2, '亚军')];
      if (size === 4 && multi.double) {
        rows.push(prow(multiLoserOf(findMultiMatch('lbf')), 3, '季军'));
        rows.push(prow(multiLoserOf(findMultiMatch('lb1')), 4, '第四名'));
      } else if (thirdM && thirdM.winner !== undefined && thirdM.winner !== null) {
        var third = thirdM.winner;
        var fourth = third === thirdM.a ? thirdM.b : thirdM.a;
        rows.push(prow(third, 3, '季军'));
        rows.push(prow(fourth, 4, '第四名'));
      } else {
        var sfs = multiMatchesOfType('sf');
        var l1 = multiLoserOf(sfs[0] || null);
        var l2 = multiLoserOf(sfs[1] || null);
        rows.push(prow(l1, 3, '四强'));
        rows.push(prow(l2, 3, '四强'));
      }
      if (size === 6) {
        if (fifthM && fifthM.winner !== undefined && fifthM.winner !== null) {
          var fifth = fifthM.winner;
          var sixth = fifth === fifthM.a ? fifthM.b : fifthM.a;
          rows.push(prow(fifth, 5, '第五名'));
          rows.push(prow(sixth, 6, '第六名'));
        } else {
          var q1 = multiLoserOf(findMultiMatch('qf1'));
          var q2 = multiLoserOf(findMultiMatch('qf2'));
          rows.push(prow(q1, 5, '并列第五'));
          rows.push(prow(q2, 5, '并列第五'));
        }
      }
      rows.sort(function (a, b) { return a.rank - b.rank; });
    }
    rows.forEach(function (r) {
      r.tie = rows.filter(function (o) { return o.rank === r.rank; }).length > 1;
    });
    return rows;
  }

  function rankingHTML(ranking, size) {
    return '<div class="rank-list">' + ranking.map(function (r) {
      var medal = rankLabel(r.rank);
      var detail;
      if (size === 3) {
        detail = (r.pts || 0) + ' 分 · ' + r.w + ' 胜 ' + r.d + ' 平 ' + r.l + ' 负' +
          ((r.w || r.d || r.l) ? '' : ' · 未赛');
      } else {
        var parts = [];
        if (r.rank <= 3 && r.note) parts.push(r.note);
        if (r.w) parts.push(r.w + ' 胜');
        detail = parts.join(' · ') || '—';
      }
      return '<div class="rank-row' + (r.rank === 1 ? ' top' : '') + '">' +
        '<span class="rank-no">' + (r.tie ? '<span class="tie-tag">并列</span>' : '') + '<span class="rk-medal">' + medal + '</span></span>' +
        '<span class="rank-name">' + esc(r.name) + '</span>' +
        '<span class="rank-detail">' + detail + '</span>' +
        '</div>';
    }).join('') + '</div>';
  }

  function finishMultiSession() {
    if (!multi) return;
    var ranking = buildMultiRanking();
    var byeNames = multi.size === 6 && multi.byes ? multi.byes.map(function (i) { return multi.names[i]; }) : null;
    var rec = {
      id: 'mr' + Date.now() + Math.floor(Math.random() * 1000),
      time: Date.now(), size: multi.size, names: multi.names.slice(), byes: byeNames,
      double: !!multi.double, reset: multi.reset !== false, loop: !!multi.loop,
      extra: multi.extra === undefined ? null : multi.extra,
      thirdOn: multi.thirdOn !== false, finalBo: multi.finalBo || 1,
      matches: multi.matches.map(function (m) {
        var ser = null;
        if (m.bo === 3 && m.sw) {
          ser = {
            bo: 3, aName: multi.names[m.a], bName: multi.names[m.b],
            aWin: m.sw[m.a] || 0, bWin: m.sw[m.b] || 0
          };
        }
        return {
          type: m.type || m.kind || '',
          kind: m.kind || m.type || '',
          label: m.label,
          redName: multi.names[m.red], blackName: multi.names[m.black],
          winnerName: m.winner === null ? '和棋' : multi.names[m.winner],
          draw: m.winner === null, reason: m.reason || '', moves: m.moves || 0,
          elapsed: m.elapsed || 0, gameId: m.gameId || '', series: ser
        };
      }),
      ranking: ranking.map(function (r) {
        return { rank: r.rank, name: r.name, note: r.note || '', tie: !!r.tie, pts: r.pts, w: r.w, d: r.d, l: r.l, played: r.played };
      })
    };
    App.addMultiRecord(rec);
    multi.stage = 'done';
    multi.recordId = rec.id;
    multi.ranking = ranking;
    winJingle();
    var bo3Txt = multi.finalBo === 3;
    var finalTxt = multi.double
      ? '总决赛' + (bo3Txt ? '三局两胜' : '一场定胜负')
      : ('决赛' + (bo3Txt ? '三局两胜' : '一场定胜负'));
    var fmtName;
    if (multi.size === 3) {
      fmtName = multi.loop ? '3 人双循环' : '3 人轮流对战';
    } else if (multi.size === 4) {
      fmtName = multi.double
        ? '4 人双败淘汰 · 重置赛' + (multi.reset === false ? '关' : '开') + ' · ' + finalTxt
        : '4 人随机淘汰 · ' + finalTxt;
    } else {
      fmtName = '6 人随机淘汰 · 轮空：' + (byeNames || []).map(esc).join('、') + ' · ' + finalTxt;
    }
    var ruleTxt;
    if (multi.size === 3) {
      ruleTxt = (multi.loop ? '双循环共 5 场：随机选 1 队与另外两队各加赛 1 场（交换黑白）；' : '') +
        '排名规则：积分（胜 2 / 平 1 / 负 0）→ 胜场 → 相互交手胜场合计；仍相同则并列。';
    } else if (multi.size === 4) {
      if (multi.double) {
        ruleTxt = '排名规则：总决赛（重置赛开时含重置赛）胜者冠军、负者亚军；败者组决赛负者季军、败者组首轮负者第四名；' +
          (multi.reset === false ? '未开重置赛，首场总决赛胜者即冠军；' : '开重置赛：败者组冠军赢下首场总决赛则追加交换黑白的重置赛；') +
          (bo3Txt ? '总决赛 / 重置赛三局两胜，先赢两局者夺冠。' : '总决赛 / 重置赛一场定胜负。');
      } else {
        ruleTxt = '排名规则：决赛胜者冠军、负者亚军；' +
          (multi.thirdOn ? '季军赛胜者季军、负者第四名' : '未设季军赛，两位半决赛负者并列季军（四强）') +
          (bo3Txt ? '；决赛三局两胜，先赢两局者夺冠。' : '。');
      }
    } else {
      ruleTxt = '排名规则：6 人赛 2 位轮空直接进半决赛，其余 4 人首轮随机两两对阵；决赛胜者冠军、负者亚军；' +
        (multi.thirdOn ? '季军赛胜者季军、负者第四名；' : '未设季军赛，两位半决赛负者并列季军；') +
        (multi.fifthOn ? '5–6 名战胜者第五名、负者第六名' : '未设 5–6 名战，两位首轮负者并列第五名') +
        (bo3Txt ? '；决赛三局两胜，先赢两局者夺冠。' : '。');
    }
    showModal(ic('trophy') + ' 本届排行榜',
      '<p class="muted">' + fmtName + ' · ' + dateText(rec.time) + '</p>' + rankingHTML(ranking, multi.size) +
      '<div class="hint mt">' + ruleTxt + '</div>', [
        { label: '查看多人排行记录', cls: 'primary', fn: function () { nav('multi-rank'); } },
        { label: '返回首页', cls: 'ghost', fn: function () { nav(''); } }
      ]);
  }

  function multiHallList() {
    var map = {};
    function ensure(name) {
      if (!map[name]) map[name] = { name: name, events: 0, titles: 0, podiums: 0, played: 0, w: 0, d: 0, l: 0, rate: 0 };
      return map[name];
    }
    App.multiRecords.forEach(function (rec) {
      (rec.ranking || []).forEach(function (r) {
        if (!r || !r.name) return;
        var a = ensure(r.name);
        a.events++;
        if (r.rank === 1) a.titles++;
        if (r.rank <= 2) a.podiums++;
      });
      (rec.matches || []).forEach(function (m) {
        if (!m.redName || !m.blackName) return;
        var rn = ensure(m.redName), bn = ensure(m.blackName);
        rn.played++; bn.played++;
        if (m.draw) { rn.d++; bn.d++; }
        else if (m.winnerName) {
          var wn = ensure(m.winnerName);
          wn.w++;
          var loser = m.winnerName === m.redName ? bn : rn;
          loser.l++;
        }
      });
    });
    var arr = Object.keys(map).map(function (k) { return map[k]; });
    arr.forEach(function (a) {
      a.rate = a.played ? Math.round(a.w * 100 / a.played) : 0;
    });
    arr.sort(function (a, b) {
      if (b.titles !== a.titles) return b.titles - a.titles;
      if (b.podiums !== a.podiums) return b.podiums - a.podiums;
      if (b.rate !== a.rate) return b.rate - a.rate;
      if (b.w !== a.w) return b.w - a.w;
      if (b.events !== a.events) return b.events - a.events;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    return arr;
  }

  function viewMultiRank() {
    var list = App.multiRecords;
    var body;
    if (!list.length) {
      body = '<p class="muted">还没有多人对战记录。在首页选择「多人对战」，填好名字打完一届后，这里会自动保存最终排行榜。</p>' +
        '<div class="mt"><button class="btn primary" data-nav="">回首页开一届</button></div>';
    } else {
      var hall = multiHallList();
      var tab = multiRankTab === 'events' ? 'events' : 'hall';
      var tabs = '<div class="seg rank-tabs">' +
        '<button class="btn' + (tab === 'hall' ? ' on' : '') + '" data-mtab="hall">' + ic('trophy') + '名人堂总榜（' + hall.length + '）</button>' +
        '<button class="btn' + (tab === 'events' ? ' on' : '') + '" data-mtab="events">' + ic('history') + '历届记录（' + list.length + '）</button>' +
        '</div>';
      var content;
      if (tab === 'hall') {
        content = hall.map(function (a, i) {
          var medal = rankLabel(i + 1);
          return '<div class="rank-row hall-row' + (i === 0 ? ' top' : '') + '">' +
            '<span class="rank-no"><span class="rk-medal">' + medal + '</span></span>' +
            '<span class="rank-name">' + esc(a.name) + '</span>' +
            '<span class="rank-detail">冠军 ' + a.titles + ' · 前二 ' + a.podiums + ' · 参赛 ' + a.events + ' 届 · ' +
            a.w + ' 胜 ' + a.d + ' 平 ' + a.l + ' 负 · 胜率 ' + a.rate + '%</span>' +
            '</div>';
        }).join('') +
          '<div class="hint mt">按夺冠次数 → 前二次数 → 胜率 → 胜场排序，统计自本机保存的历届多人对战记录。</div>';
      } else {
        content = list.map(function (rec, idx) {
          var matches = (rec.matches || []).map(function (m) {
            var extra = '';
            if (m.series) {
              extra += ' · 三局两胜 ' + esc(m.series.aName) + ' ' + m.series.aWin + ' : ' + m.series.bWin + ' ' + esc(m.series.bName);
            }
            if (m.elapsed) extra += ' · 用时 ' + fmtDur(m.elapsed);
            return '<div class="mr-match"><span class="mrm-tag">' + esc(m.label) + '</span>' +
              esc(m.redName) + '（红） vs ' + esc(m.blackName) + '（黑） → <b>' +
              (m.draw ? '和棋' : esc(m.winnerName) + ' 胜') + '</b>' + extra + '</div>';
          }).join('');
          var recModeTxt;
          if (rec.loop) recModeTxt = '双循环';
          else if (rec.double) recModeTxt = '双败淘汰 · 重置赛' + (rec.reset === false ? '关' : '开');
          else if (rec.size === 3) recModeTxt = '轮流对战';
          else recModeTxt = '随机淘汰' + (rec.size === 6 && rec.byes && rec.byes.length
            ? '（轮空：' + rec.byes.map(esc).join('、') + '）' : '');
          var recBo3 = rec.finalBo === 3 || (rec.matches || []).some(function (x) { return x.series && x.series.bo === 3; });
          if (rec.size >= 4 && recBo3) recModeTxt += ' · 总决赛三局两胜';
          return '<div class="multi-rec">' +
            '<div class="hist-top"><b>' + (idx === 0 ? '最新一届 · ' : '') +
            rec.size + ' 人' + recModeTxt + '</b>' +
            '<span class="hist-mode">' + dateText(rec.time) + '</span></div>' +
            rankingHTML(rec.ranking || [], rec.size) +
            (matches ? '<div class="mr-matches">' + matches + '</div>' : '') +
            '</div>';
        }).join('');
      }
      body = tabs + content +
        '<div class="row wrap mt"><button class="btn danger" data-act="clear-multi">清空多人排行记录</button>' +
        '<span class="hint">最多保留最近 30 届，仅存在本机浏览器；名人堂总榜按历届记录自动累计</span></div>';
    }
    return topbar('多人排行', '名人堂总榜 · 历届名次与每场结果', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>排行榜记录 <span class="dim">（共 ' + list.length + ' 届）</span></h2>' + body + '</section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer>' +
      '</div>';
  }

  /* ---------------- 棋盘布局与绘制 ---------------- */
  function viewFlipFor(G) {
    if (manualFlip !== null) return manualFlip;
    if (App.S.boardFlip === 'on') return true;
    if (App.S.boardFlip === 'off') return false;
    return currentView() === 'game' && !!G && G.mode === 'ai' && G.humanSide === 'b';
  }
  function cellPoint(i, M) {
    var r = Math.floor(i / 9), c = i % 9;
    if (curFlip) { r = 9 - r; c = 8 - c; }
    return { x: M.m + c * M.cell, y: M.m + r * M.cell };
  }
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
    g.addColorStop(0, cssv('--wood-hi', '#e8c697'));
    g.addColorStop(0.5, cssv('--wood-mid', '#dcb887'));
    g.addColorStop(1, cssv('--wood-lo', '#cfa671'));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, M.w, M.h);
    ctx.strokeStyle = cssv('--wood-grain', 'rgba(120,80,40,.10)');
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
    ctx.strokeStyle = cssv('--wood-line', '#6b4423');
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
    ctx.strokeStyle = cssv('--wood-star', '#7a4a22');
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
    ctx.fillStyle = cssv('--wood-river', '#7a4a22');
    ctx.font = 'bold ' + (M.cell * 0.5).toFixed(1) + 'px "KaiTi","STKaiti","楷体",serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var y = M.m + 4.5 * M.cell;
    ctx.fillText(curFlip ? '汉 界' : '楚 河', M.m + 2 * M.cell, y);
    ctx.fillText(curFlip ? '楚 河' : '汉 界', M.m + 6 * M.cell, y);
  }

  function drawCoords(ctx, M) {
    ctx.fillStyle = cssv('--wood-coord', '#8a6a44');
    ctx.font = (M.cell * 0.3).toFixed(1) + 'px "KaiTi","STKaiti","楷体",serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var c, x, topY = M.m - M.cell * 0.33, botY = M.m + 9 * M.cell + M.cell * 0.34;
    var redLabels = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
    for (c = 0; c < 9; c++) {
      x = M.m + (curFlip ? 8 - c : c) * M.cell;
      if (!curFlip) {
        ctx.fillText(String(c + 1), x, topY);          /* 黑方（上）：1~9 */
        ctx.fillText(redLabels[c], x, botY);           /* 红方（下）：九~一 */
      } else {
        ctx.fillText(redLabels[c], x, topY);           /* 翻转后红方在上 */
        ctx.fillText(String(c + 1), x, botY);          /* 黑方在下 */
      }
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
    var f = cellPoint(G.lastMove.from, M), t = cellPoint(G.lastMove.to, M);
    bracket(ctx, f.x, f.y, s, cssv('--mark-from', 'rgba(130,90,50,.8)'));
    bracket(ctx, t.x, t.y, s, cssv('--mark-to', 'rgba(200,40,30,.9)'));
  }

  function drawTargets(ctx, M, G) {
    if (sel === null || !App.S.showLegal) return;
    for (var k = 0; k < selTargets.length; k++) {
      var i = selTargets[k];
      if (G.board[i]) continue;   /* 吃子圈画在棋子之上 */
      var pt = cellPoint(i, M);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, M.cell * 0.12, 0, TAU);
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = cssv('--gold', '#e05252');
      ctx.fill();
      ctx.restore();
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
      var pt = cellPoint(i, M);
      drawPiece(ctx, M, p, pt.x, pt.y);
    }
  }

  function drawSelection(ctx, M, G) {
    if (sel === null || !G.board[sel]) return;
    var pt = cellPoint(sel, M);
    var x = pt.x, y = pt.y;
    var R = M.cell * 0.44;
    ctx.save();
    var sc = cssv('--gold', '#e05252');
    ctx.shadowColor = sc;
    ctx.shadowBlur = M.cell * 0.25;
    ctx.beginPath(); ctx.arc(x, y, R + 3, 0, TAU);
    ctx.strokeStyle = sc;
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
      var pt = cellPoint(i, M);
      ctx.beginPath(); ctx.arc(pt.x, pt.y, R + 4, 0, TAU);
      ctx.strokeStyle = 'rgba(200,40,30,.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  function drawCheck(ctx, M, G, now) {
    if (G.over || !Engine.isCheck(G.turn, G)) return;
    var sq = G.kings[G.turn];
    if (sq === undefined || sq < 0) return;
    var pt = cellPoint(sq, M);
    var x = pt.x, y = pt.y;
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

  function drawHint(ctx, M) {
    if (!hintMove) return;
    var p1 = cellPoint(hintMove.from, M), p2 = cellPoint(hintMove.to, M);
    var x1 = p1.x, y1 = p1.y, x2 = p2.x, y2 = p2.y;
    var R = M.cell * 0.44;
    var col = cssv('--gold', '#e05252');
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(2, M.cell * 0.055);
    if (ctx.setLineDash) ctx.setLineDash([M.cell * 0.13, M.cell * 0.1]);
    ctx.beginPath(); ctx.arc(x1, y1, R + 6, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(x2, y2, R + 6, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.restore();
  }

  function draw(now) {
    var cv = $('board');
    if (!cv || !metrics) return;
    var v = currentView();
    var G = (v === 'replay' && replay) ? replayPos() : Engine.state();
    if (!G) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var M = metrics;
    curFlip = viewFlipFor(G);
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
    if (v === 'game') { drawHint(ctx, M); drawCheck(ctx, M, G, now || 0); }
    else if (v === 'replay') {
      drawHint(ctx, M);
      if (!G.over) drawCheck(ctx, M, G, now || 0);
      else if (Engine.isCheck(G.turn, G)) drawCheck(ctx, M, Object.assign({}, G, { over: false }), now || 0);
    }
  }

  function loop() {
    rafId = null;
    var v = currentView();
    if (v !== 'game' && v !== 'replay') return;
    var now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (v === 'game' && clockTick(now)) return;   /* 超时终局时已重绘，避免重复调度 */
    draw(now);
    rafId = window.requestAnimationFrame(loop);
  }
  function startLoop() { if (!rafId) rafId = window.requestAnimationFrame(loop); }
  function stopLoop() { if (rafId) { window.cancelAnimationFrame(rafId); rafId = null; } }

  function onResize() {
    var v = currentView();
    if (v === 'game' || v === 'replay') layoutBoard();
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
    curFlip = viewFlipFor(G);
    var c = Math.round((x - M.m) / M.cell);
    var r = Math.round((y - M.m) / M.cell);
    if (r < 0 || r > 9 || c < 0 || c > 8) { clearSel(); return; }
    var px = M.m + c * M.cell, py = M.m + r * M.cell;
    if (Math.abs(x - px) > M.cell * 0.48 || Math.abs(y - py) > M.cell * 0.48) { clearSel(); return; }
    if (curFlip) { r = 9 - r; c = 8 - c; }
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

  function giveHint() {
    var G = Engine.state();
    if (!G || !G.started || currentView() !== 'game') return;
    if (hintDisabled(G)) { toast('现在不能使用提示'); return; }
    var mv = null;
    try { mv = AI.chooseMove(G, 'hard'); } catch (e) { mv = null; }
    if (!mv) { toast('暂时找不到推荐着法'); return; }
    var lms = Engine.legalMoves(G, G.turn);
    var ok = false;
    for (var i = 0; i < lms.length; i++) if (lms[i].from === mv.from && lms[i].to === mv.to) { ok = true; break; }
    if (!ok) { toast('暂时找不到推荐着法'); return; }
    var hintUnlimitedNow = hintUnlimited(G);
    if (!hintUnlimitedNow) G.hintLeft = Math.max(0, G.hintLeft - 1);
    if (G.puzzle) G.pzHints = (G.pzHints || 0) + 1;
    hintMove = { from: mv.from, to: mv.to };
    var note = Engine.notation(G, mv.from, mv.to);
    beep(760, 0.06, 'triangle', 0.04);
    toast('推荐：' + note + (hintUnlimitedNow ? '（不限次数）' : '（剩余 ' + G.hintLeft + ' 次）'));
    render();
  }

  function doMove(from, to) {
    var G = Engine.state();
    if (!G || G.over) return;
    var res = Engine.move(G, from, to);
    if (!res.ok) { toast('该走法不合法'); return; }
    sel = null; selTargets = [];
    hintMove = null;
    if (res.captured) beep(230, 0.1, 'square', 0.05);
    else beep(540, 0.06, 'triangle', 0.045);
    render();
    if (res.over) endGame();
    else if (res.check) { toast('将军'); soundCheck(); }
    else if (App.S.mateWarn && !G.puzzle && currentView() === 'game') {
      var G2 = Engine.state();
      if (G2 && !G2.over && (G2.mode === 'pvp' || G2.mode === 'multi')) {
        /* 热座：轮到对方时若对方有一步绝杀，立即提醒 */
      }
      if (G2 && !G2.over) {
        var mt2 = findMateInOne(G2, G2.turn);
        if (mt2 && (G2.mode !== 'ai' || G2.turn !== G2.humanSide)) {
          toast('杀棋预警：' + sideName(G2.turn) + ' 下一步可绝杀（' + mt2.note + '）');
        }
      }
    }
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
    try { mv = AI.chooseMove(G, G.puzzle ? 'puzzle' : G.cfg.difficulty); } catch (e) { mv = null; }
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
    longCheck: '长将判负 —— 循环内一方连续将军，判该方负（简化规则）',
    longChase: '长捉判负 —— 循环内一方连续捉子，判该方负（简化规则）',
    draw120: '连续 120 个半回合无吃子、无兵卒移动 —— 判和',
    agree: '双方同意和棋',
    timeout: '超时判负 —— 单方时限用完，判负'
  };

  function statLine() {
    var st = App.stats;
    return '<p class="hint mt">本地战绩：对局 ' + st.games + ' · AI 胜 ' + st.wins +
      ' · AI 负 ' + st.losses + ' · 和棋 ' + st.draws + ' · 双人 ' + st.pvp +
      (st.multi ? ' · 多人 ' + st.multi : '') + '</p>';
  }

  function endGame() {
    var G = Engine.state();
    if (!G || !G.over || G.recorded) return;
    G.recorded = true;
    if (G.puzzle) {
      var solved = G.winner === G.humanSide;
      var steps = Math.ceil(G.history.length / 2);
      var stars = 0;
      if (solved) {
        stars = puzzleStarsFor(G.puzzle, steps, G.pzHints || 0, G.pzUndos || 0);
        App.markPuzzle(G.puzzle.id, steps, stars);
        if (G.puzzle.daily) App.markDaily(todayKey(), G.puzzle.id, steps);
      }
      showPuzzleResult(solved, steps, stars);
      return;
    }
    var st = App.stats;
    st.games++;
    if (G.mode === 'pvp') st.pvp++;
    else if (G.mode === 'multi') st.multi = (st.multi || 0) + 1;
    else if (G.winner === null) st.draws++;
    else if (G.winner === G.humanSide) st.wins++;
    else st.losses++;
    App.saveStats();
    /* 自动存档：最近 20 局，供回放 / 复盘 / 复制棋谱 */
    var rec = {
      id: 'g' + Date.now() + Math.floor(Math.random() * 1000),
      time: Date.now(), mode: G.mode, difficulty: G.difficulty, humanSide: G.humanSide,
      winner: G.winner, reason: G.reason,
      moves: G.history.map(function (h) { return { f: h.from, t: h.to, n: h.notation, s: h.side }; })
    };
    if (G.mode === 'multi' && multi) {
      var cm = multi.matches[multi.cur];
      rec.multi = {
        size: multi.size,
        label: cm.label + (cm.bo === 3 ? ' 第 ' + (((cm.gameResults && cm.gameResults.length) || 0) + 1) + ' 局' : ''),
        redName: multi.names[cm.red], blackName: multi.names[cm.black]
      };
    }
    App.addGame(rec);
    G.savedId = rec.id;
    if (G.mode === 'multi' && multi) { multiEndMatch(G, rec); return; }
    showResult();
  }

  function puzzleStarsFor(p, steps, hints, undos) {
    if (steps <= p.par && hints === 0 && undos === 0) return 3;
    if (steps <= p.par && hints + undos <= 2) return 2;
    return 1;
  }
  function showPuzzleResult(solved, steps, stars) {
    var G = Engine.state();
    var p = G.puzzle;
    var idx = -1;
    for (var i = 0; i < PUZZLES.length; i++) if (PUZZLES[i].id === p.id) idx = i;
    var next = (idx >= 0 && idx + 1 < PUZZLES.length) ? PUZZLES[idx + 1] : null;
    var btns = [];
    if (solved) {
      winJingle();
      if (next) btns.push({ label: '下一关：' + next.name, cls: 'primary', fn: function () { startPuzzle(next.id); } });
      btns.push({ label: '再来一次', cls: next ? 'ghost' : 'primary', fn: restartGame });
      btns.push({ label: '返回关卡列表', cls: 'ghost', fn: function () { nav('puzzles'); } });
      stars = stars || 1;
      showModal(ic('trophy') + ' 过关', '<p class="muted">' + p.name + ' · ' + p.goal +
        '（参考 ' + p.par + ' 步杀）</p><p class="muted">你用了 ' + steps + ' 步完成' +
        (steps <= p.par ? '，达到参考步数。' : '。') + '</p>' +
        '<p class="pz-result-stars" aria-label="' + stars + ' 星">' + '★'.repeat(stars) +
        '<span class="dim">' + '☆'.repeat(3 - stars) + '</span></p>' +
        '<p class="hint">三星：不超过参考步数且不用提示、不悔棋；二星：不超过参考步数且提示 + 悔棋不超过 2 次。</p>', btns);
    } else {
      loseTone();
      var reason = REASON_TEXT[G.reason] || G.reason || '';
      btns.push({ label: '再来一次', cls: 'primary', fn: restartGame });
      btns.push({ label: '返回关卡列表', cls: 'ghost', fn: function () { nav('puzzles'); } });
      showModal(ic('alert') + ' 挑战失败', '<p class="muted">' + (reason ? '原因：' + esc(reason) : '未能将死黑方。') +
        '</p><p class="muted">可查看黑将退路与应手后再试。</p>', btns);
    }
  }

  function showResult() {
    var G = Engine.state();
    if (!G || !G.over) return;
    var reason = REASON_TEXT[G.reason] || G.reason || '对局结束';
    var title, body;
    if (G.winner) {
      var humanWin = G.mode === 'ai' && G.winner === G.humanSide;
      if (G.mode === 'pvp') title = ic('trophy') + ' ' + sideName(G.winner) + '获胜';
      else title = humanWin ? (ic('trophy') + ' 你赢了') : '你输了';
      body = '<p class="muted">终局原因：' + reason + '</p>' + statLine();
      if (G.mode === 'pvp' || humanWin) winJingle();
      else loseTone();
    } else {
      title = '和棋';
      body = '<p class="muted">终局原因：' + reason + '</p>' + statLine();
      drawTone();
    }
    var resBtns = [
      { label: '再来一局', cls: 'primary', fn: restartGame },
      { label: '复盘评价', cls: 'ghost', fn: function () { openReplayById(G.savedId); } }
    ];
    if (G.savedId) resBtns.push({ label: '成绩分享卡', cls: 'ghost', fn: function () {
      var rec = null;
      for (var i = 0; i < App.games.length; i++) if (App.games[i].id === G.savedId) rec = App.games[i];
      openShareCard(rec || App.games[0] || null);
    } });
    resBtns.push({ label: '回首页', cls: 'ghost', fn: function () { nav(''); } });
    showModal(title, body, resBtns);
  }

  /* ---------------- 对局动作 ---------------- */
  function startGame() {
    var S = App.S;
    if (S.mode === 'multi') {
      lobbyArr();
      if (currentView() !== 'multi') nav('multi');
      else render();
      return;
    }
    manualFlip = null;
    var side = S.side;
    if (side === 'random') side = Math.random() < 0.5 ? 'r' : 'b';
    Engine.newGame({
      mode: S.mode, difficulty: S.difficulty,
      humanSide: S.mode === 'pvp' ? null : side,
      hintLimit: Number(S.hintLimit) || 0,
      longCheckRule: S.longCheckRule === true
    });
    sel = null; selTargets = [];
    hintMove = null; replay = null;
    stopTimers();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  function restartGame() {
    var G = Engine.state();
    if (G && G.mode === 'multi' && multi && multi.stage === 'running') {
      startCurrentMultiMatch(false);
      return;
    }
    var cfg = (G && G.cfg) ? JSON.parse(JSON.stringify(G.cfg)) : null;
    if (!cfg) { startGame(); return; }
    Engine.newGame(cfg);
    sel = null; selTargets = [];
    hintMove = null;
    stopTimers();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  function doUndo() {
    var G = Engine.state();
    if (!G || G.over || !G.history.length) return;
    var popped = 0;
    if (isLocalMode(G)) {
      Engine.undo(G); popped++;
    } else {
      var hasHuman = false;
      for (var i = 0; i < G.history.length; i++) if (G.history[i].side === G.humanSide) hasHuman = true;
      if (!hasHuman) { toast('还没有可悔的棋'); return; }
      do {
        Engine.undo(G); popped++;
      } while (G.history.length && G.turn !== G.humanSide);
    }
    sel = null; selTargets = []; hintMove = null;
    if (G.puzzle) G.pzUndos = (G.pzUndos || 0) + popped;
    stopTimers();
    beep(400, 0.08, 'triangle', 0.04);
    toast(popped > 1 ? '已悔棋（撤回 ' + popped + ' 手）' : '已悔棋');
    render();
  }

  function confirmRestart() {
    var G = Engine.state();
    if (G && G.mode === 'multi') {
      if (G.history.length && !G.over) {
        showModal('重开本场', '<p class="muted">放弃当前这一场并重新开局？不影响本届其他场次，本局不计入战绩。</p>', [
          { label: '重开本场', cls: 'danger', fn: restartGame },
          { label: '继续对弈', cls: 'ghost', fn: function () {} }
        ]);
      } else restartGame();
      return;
    }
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
    var side = isLocalMode(G) ? G.turn : G.humanSide;
    var nm = sideName(side);
    if (G.mode === 'multi' && multi) {
      var mm = multi.matches[multi.cur];
      nm = esc(multi.names[side === 'r' ? mm.red : mm.black]) + '（' + sideName(side) + '）';
    }
    showModal('认输', '<p class="muted">' + nm + '确认认输？本局将判负并计入战绩。</p>', [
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
    if (isLocalMode(G)) {
      var other = G.turn === 'r' ? 'b' : 'r';
      var otherTxt = sideName(other);
      if (G.mode === 'multi' && multi) {
        var mm = multi.matches[multi.cur];
        otherTxt = esc(multi.names[other === 'r' ? mm.red : mm.black]) + '（' + sideName(other) + '）';
      }
      var noteTxt = G.mode === 'multi'
        ? ('多人对战需双方同意' + (multi && (multi.size === 6 || (multi.size === 4 && !multi.loop)) ? '；4/6 人淘汰赛和棋将换色加赛' : ''))
        : '双人对战需双方同意';
      showModal('求和', '<p class="muted">' + otherTxt + '是否同意和棋？（' + noteTxt + '）</p>', [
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
        toast('AI 拒绝和棋：当前占优，继续对局。');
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
      var segKey = segEl.getAttribute('data-seg');
      var segVal = segEl.getAttribute('data-val');
      if (segKey === 'multiSize') {
        segVal = multiSizeVal(segVal);
        if (segVal === 6) {
          var validByes = lobbyByesValid();
          lobbyByes = validByes.length === 2 ? validByes : [0, 1];
        }
      }
      else if (segKey === 'clockMin') {
        segVal = Number(segVal);
        if ([5, 10, 15].indexOf(segVal) < 0) segVal = 10;
      } else if (segKey === 'hintLimit') {
        segVal = Number(segVal);
        if ([0, 3, 5, 10].indexOf(segVal) < 0) segVal = 0;
      } else if (segKey === 'boardFlip') {
        if (['auto', 'on', 'off'].indexOf(segVal) < 0) segVal = 'auto';
        manualFlip = null;
      } else if (segKey === 'multiThird' || segKey === 'multiFifth' ||
        segKey === 'multiDouble' || segKey === 'multiReset' || segKey === 'multiLoop') {
        if (segKey === 'multiThird' && App.S.multiDouble === true && multiSizeVal(App.S.multiSize) === 4) {
          toast('双败赛制不设季军赛');
          return;
        }
        segVal = Number(segVal) ? true : false;
        if (segKey === 'multiDouble' && segVal === true) App.S.multiThird = false;
      }
      App.S[segKey] = segVal;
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

    var tabEl = e.target.closest('[data-mtab]');
    if (tabEl) {
      multiRankTab = tabEl.getAttribute('data-mtab') === 'events' ? 'events' : 'hall';
      beep(600, 0.05, 'square', 0.03);
      render();
      return;
    }

    var pzfEl = e.target.closest('[data-pzf]');
    if (pzfEl) {
      puzzleFilter = pzfEl.getAttribute('data-pzf') || 'all';
      beep(600, 0.05, 'square', 0.03);
      render();
      return;
    }

    var hfEl = e.target.closest('[data-hf]');
    if (hfEl) {
      histFilter = hfEl.getAttribute('data-hf') || 'all';
      beep(600, 0.05, 'square', 0.03);
      render();
      return;
    }

    var actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    switch (actEl.getAttribute('data-act')) {
      case 'start-game': startGame(); break;
      case 'multi-start': startMultiFromLobby(); break;
      case 'lobby-bye': toggleLobbyBye(Number(actEl.getAttribute('data-idx'))); break;
      case 'resume-game': nav('game'); break;
      case 'flip-board': {
        var Gf = currentView() === 'replay' && replay ? replayPos() : (Engine.state() || null);
        var curF = viewFlipFor(Gf);
        manualFlip = !curF;
        beep(600, 0.05, 'square', 0.03);
        render();
        break;
      }
      case 'undo': doUndo(); break;
      case 'restart': confirmRestart(); break;
      case 'resign': confirmResign(); break;
      case 'draw': askDraw(); break;
      case 'hint': giveHint(); break;
      case 'open-replay': openReplayById(actEl.getAttribute('data-id')); break;
      case 'clear-multi':
        showModal('清空多人排行记录', '<p class="muted">确定清空全部多人对战排行记录吗？此操作不可恢复。</p>', [
          { label: '清空', cls: 'danger', fn: function () { App.clearMultiRecords(); toast('多人排行记录已清空'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      case 'copy-pgn': {
        var cid = actEl.getAttribute('data-id');
        if (cid) copyPgnById(cid);
        else if (replay) copyText(pgnText(replay.rec), '棋谱已复制到剪贴板');
        break;
      }
      case 'clear-games':
        showModal('清空对局存档', '<p class="muted">确定清空全部本地对局存档吗？此操作不可恢复（战绩不受影响）。</p>', [
          { label: '清空', cls: 'danger', fn: function () { App.clearGames(); toast('对局存档已清空'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      case 'delete-game': {
        var gid = actEl.getAttribute('data-id');
        showModal('删除这局存档', '<p class="muted">确定删除这局对局存档吗？删除后无法恢复（战绩不受影响）。</p>', [
          { label: '删除', cls: 'danger', fn: function () {
            if (App.removeGame(gid)) {
              if (replay && replay.rec && replay.rec.id === gid) replay = null;
              toast('对局存档已删除');
              render();
            }
          } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      }
      case 'rp-first': setReplayStep(0); break;
      case 'rp-prev': if (replay) setReplayStep(replay.step - 1); break;
      case 'rp-next': if (replay) setReplayStep(replay.step + 1); break;
      case 'rp-last': if (replay) setReplayStep(replay.rec.moves.length); break;
      case 'rp-goto': setReplayStep(Number(actEl.getAttribute('data-i')) + 1); break;
      case 'puzzle-start': startPuzzle(actEl.getAttribute('data-id'), actEl.getAttribute('data-daily') === '1'); break;
      case 'daily-puzzle': startDailyPuzzle(); break;
      case 'ed-piece': editorState().piece = actEl.getAttribute('data-val') || ''; render(); break;
      case 'ed-cell': {
        var ed = editorState();
        var ei = Number(actEl.getAttribute('data-i'));
        if (ei >= 0 && ei < 90) ed.board[ei] = ed.piece || null;
        render();
        break;
      }
      case 'ed-turn': editorState().turn = actEl.getAttribute('data-val') === 'b' ? 'b' : 'r'; render(); break;
      case 'ed-mode': {
        var em = actEl.getAttribute('data-val');
        if (em === 'pvp' || em === 'ai-r' || em === 'ai-b') editorState().mode = em;
        render();
        break;
      }
      case 'ed-initial': editorState().board = Engine.INITIAL.slice(); render(); break;
      case 'ed-clear': editorState().board = new Array(90).fill(null); render(); break;
      case 'ed-start': startEditorGame(); break;
      case 'ed-validate': {
        var ved = editorState();
        var vr = validatePosition(ved.board, ved.turn);
        toast(vr.ok ? '校验通过：' + vr.msg : '校验未通过：' + vr.msg);
        break;
      }
      case 'ed-save': {
        var ced = editorState();
        var cv = validatePosition(ced.board, ced.turn);
        if (!cv.ok) { toast('无法保存：' + cv.msg); break; }
        var cname = (ced.name || '').trim() || ('自定义摆棋 ' + (App.customBoards.length + 1));
        cname = cname.slice(0, 16);
        if (App.addCustom({ name: cname, board: ced.board.slice(), turn: ced.turn, mode: ced.mode, time: Date.now() })) {
          toast('已保存摆棋：' + cname);
        } else toast('保存失败，请检查摆放');
        render();
        break;
      }
      case 'ed-copy-share': {
        var scEd = editorState();
        var code = encodeShare({ name: scEd.name, board: scEd.board, turn: scEd.turn, mode: scEd.mode });
        if (code) copyText(code, '分享码已复制到剪贴板'); else toast('生成分享码失败');
        break;
      }
      case 'ed-share-saved': {
        var sid = actEl.getAttribute('data-id'), scb = null;
        for (var si = 0; si < App.customBoards.length; si++) if (App.customBoards[si].id === sid) { scb = App.customBoards[si]; break; }
        if (scb) {
          var scode = encodeShare(scb);
          if (scode) copyText(scode, '分享码已复制到剪贴板'); else toast('生成分享码失败');
        }
        break;
      }
      case 'ed-import': {
        var inEl = document.getElementById('edShareIn');
        var raw = inEl ? inEl.value : '';
        var parsed = decodeShare(raw);
        if (!parsed.ok) { toast('导入失败：' + parsed.msg); break; }
        var ied = editorState();
        ied.board = parsed.board;
        ied.turn = parsed.turn;
        ied.mode = parsed.mode;
        ied.name = parsed.name;
        toast('已导入残局：' + parsed.name);
        render();
        break;
      }
      case 'ed-load': {
        var lid = actEl.getAttribute('data-id'), lcb = null;
        for (var li = 0; li < App.customBoards.length; li++) if (App.customBoards[li].id === lid) { lcb = App.customBoards[li]; break; }
        if (lcb) {
          var led = editorState();
          led.board = lcb.board.slice();
          led.turn = lcb.turn === 'b' ? 'b' : 'r';
          led.name = lcb.name || '';
          if (lcb.mode) led.mode = lcb.mode;
          toast('已载入：' + (lcb.name || '自定义摆棋'));
          render();
        }
        break;
      }
      case 'ed-del': {
        var did = actEl.getAttribute('data-id');
        if (did && App.removeCustom(did)) { toast('已删除摆棋'); render(); }
        break;
      }
      case 'reset-puzzles':
        showModal('重置通关记录', '<p class="muted">确定清空全部残局通关记录吗？</p>', [
          { label: '重置', cls: 'danger', fn: function () { App.resetPuzzles(); toast('通关记录已重置'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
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
      case 'export-games': {
        var expTxt = exportGamesText(App.games);
        var fn = 'chess-games-' + todayKey().replace(/-/g, '') + '.txt';
        if (downloadTextFile(fn, expTxt)) toast('已导出全部棋谱：' + fn);
        else copyText(expTxt, '下载不可用，已改为复制全部棋谱文本');
        break;
      }
      case 'copy-all-games':
        if (!App.games.length) { toast('还没有可导出的棋谱'); break; }
        copyText(exportGamesText(App.games), '全部棋谱文本已复制到剪贴板');
        break;
      case 'import-games': {
        var impEl = document.getElementById('importGamesText');
        var impList = parseGamesText(impEl ? impEl.value : '');
        if (!impList.length) { toast('没有解析到有效棋谱，请检查文本是否完整'); break; }
        var added = 0, skipped = 0;
        impList.forEach(function (rec) {
          var before = App.games.length;
          App.addGame(rec);
          if (App.games.length > before) added++; else skipped++;
        });
        toast('导入棋谱：新增 ' + added + ' 局' + (skipped ? '，跳过重复 ' + skipped + ' 局' : ''));
        render();
        break;
      }
      case 'share-card-rec': {
        var shId = actEl.getAttribute('data-id'), shRec = null;
        for (var shi = 0; shi < App.games.length; shi++) if (App.games[shi].id === shId) shRec = App.games[shi];
        if (shRec) openShareCard(shRec); else toast('找不到这局存档');
        break;
      }
      case 'share-card-stats':
        openShareCard(App.games.length ? App.games[0] : null);
        break;
    }
  }

  function handleKey(e) {
    if (modalOpen()) {
      if (e.key === 'Enter') {
        var primary = $('modalBtns').querySelector('button.primary') ||
                      $('modalBtns').querySelector('button.danger');
        if (primary) { primary.click(); e.preventDefault(); }
      }
      return;
    }
    if (currentView() === 'replay' && replay) {
      if (e.key === 'ArrowLeft') { setReplayStep(replay.step - 1); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { setReplayStep(replay.step + 1); e.preventDefault(); }
    }
  }

  /* 设置页滑杆等 data-set 控件：数值化 + 钳制 + 回显百分比 */
  function handleInput(e) {
    if (!e.target.closest) return;
    var nameEl = e.target.closest('[data-lobby-name]');
    if (nameEl) {
      var ni = Number(nameEl.getAttribute('data-lobby-name'));
      if (ni >= 0 && ni < 6) lobbyArr()[ni] = nameEl.value;
      refreshLobbyPreview();
      return;
    }
    var edNameEl = e.target.closest('[data-ed-name]');
    if (edNameEl) {
      editorState().name = edNameEl.value;
      return;
    }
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
    startGame: startGame, MODES: MODES,
    PUZZLES: PUZZLES, startPuzzle: startPuzzle, openReplayById: openReplayById,
    reviewGame: reviewGame, pgnText: pgnText,
    exportGamesText: exportGamesText, parseGamesText: parseGamesText,
    encodeShare: encodeShare, decodeShare: decodeShare, buildShareCard: buildShareCard,
    replayState: function () { return replay; },
    multiState: function () { return multi; },
    clockState: function () { return clock ? { left: { r: clock.r, b: clock.b } } : null; },
    clockTick: function (now) { return clockTick(now); }
  };
})();
