/* ============ 贪吃蛇 · 界面层（视图 / 路由 / Canvas / 回放） ============ */
var UI = (function () {
  'use strict';

  var app = null;
  var loopTimer = null;
  var replayTimer = null;
  var resizeTimer = null;
  var bSize = 400, bDpr = 1;
  var REPLAY = null, replayIdx = 0, replaySpeed = 1;

  var SPEED_MS = { slow: 200, normal: 140, fast: 90 };
  var DIFF_NAMES = { easy: '轻松', normal: '普通', hard: '老手' };
  var AI_STYLE_NAMES = { rush: '激进抢食', safe: '稳健保命', follow: '跟随捡漏' };
  var SPEED_NAMES = { slow: '慢', normal: '中', fast: '快' };
  var OVER_NAMES = {
    wall: '撞到边界', obstacle: '撞到障碍', self: '撞到自己', opponent: '撞到对方蛇身',
    head: '双蛇迎头相撞', full: '棋盘已填满', timeout: '时间到', clear: '全部通关',
    quit: '主动结束', resign: '主动认输'
  };
  var SWIPE_PX = { low: 30, normal: 20, high: 12 };
  var VERSION = 'V0.3.0';

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(n) { return Number(n).toLocaleString('zh-CN'); }
  function $(id) { return document.getElementById(id); }
  function cssVar(name) {
    try { return getComputedStyle(document.body).getPropertyValue(name).trim(); } catch (e) { return ''; }
  }

  /* 1.5px 单色线性图标（内联 SVG，de-ai-ui：界面不依赖装饰性 Emoji） */
  var ICON_PATHS = {
    award: '<circle cx="12" cy="8" r="5"/><path d="M8.6 12.6 7 21l5-2.6L17 21l-1.6-8.4"/>',
    settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
    play: '<path d="M7 4.5v15l12-7.5z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    rotate: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-4.5-4.5L9 19"/>',
    skipBack: '<path d="M5 5v14"/><path d="M19 5 9 12l10 7z"/>',
    skipFwd: '<path d="M19 5v14"/><path d="M5 5l10 7L5 19z"/>',
    chevLeft: '<path d="m14 6-6 6 6 6"/>',
    chevRight: '<path d="m10 6 6 6-6 6"/>',
    chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16l4-5 3 3 5-7"/>',
    star: '<path d="m12 3.2 2.7 5.5 6 .9-4.35 4.25 1.03 6L12 17l-5.38 2.85 1.03-6L3.3 9.6l6-.9z"/>'
  };
  function ic(name, cls) {
    return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICON_PATHS[name] || '') + '</svg>';
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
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
    if (!App.S.soundEnd) return;
    beep(523, 0.1, 'triangle', 0.05);
    setTimeout(function () { beep(659, 0.1, 'triangle', 0.05); }, 90);
    setTimeout(function () { beep(784, 0.18, 'triangle', 0.05); }, 180);
  }
  function loseTone() {
    if (!App.S.soundEnd) return;
    beep(392, 0.14, 'triangle', 0.045);
    setTimeout(function () { beep(311, 0.16, 'triangle', 0.045); }, 130);
    setTimeout(function () { beep(233, 0.24, 'triangle', 0.045); }, 270);
  }
  /* 手机轻震动反馈（可选开关；不支持的环境静默跳过） */
  function buzz(ms) {
    if (!App.S.vibrate) return;
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
  }

  /* ---------------- 弹窗 ---------------- */
  function showModal(title, body, buttons) {
    $('modalTitle').innerHTML = title;
    $('modalBody').innerHTML = body;
    var wrap = $('modalBtns');
    wrap.innerHTML = '';
    buttons.forEach(function (b) {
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
  function closeModal() { $('modalMask').hidden = true; }
  function modalOpen() { return !$('modalMask').hidden; }

  /* ---------------- 路由 ---------------- */
  function currentView() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    if (h === 'settings') return 'settings';
    if (h === 'about') return 'about';
    if (h === 'challenge') return 'challenge';
    if (h === 'achievements') return 'achievements';
    if (h === 'stats') return 'stats';
    if (h === 'replay') return 'replay';
    if (h === 'game') return 'game';
    return 'menu';
  }
  function nav(h) { location.hash = h; }

  function render() {
    if (!app) app = $('app');
    var v = currentView();
    App.applyTheme();
    if (v !== 'game' && modalOpen()) closeModal();
    if (v === 'game') {
      var G = Engine.state();
      if (!G) { nav(''); v = 'menu'; }
    } else {
      stopLoop();
    }
    if (v !== 'replay') stopReplay();
    if (v === 'menu') app.innerHTML = viewMenu();
    else if (v === 'challenge') app.innerHTML = viewChallenge();
    else if (v === 'settings') app.innerHTML = viewSettings();
    else if (v === 'about') app.innerHTML = viewAbout();
    else if (v === 'achievements') app.innerHTML = viewAchievements();
    else if (v === 'stats') app.innerHTML = viewStats();
    else if (v === 'replay') app.innerHTML = viewReplay();
    else app.innerHTML = viewGame();
    afterRender(v);
  }

  function afterRender(v) {
    if (v === 'game') {
      setupCanvas();
      draw();
      var G = Engine.state();
      if (G && G.phase === 'playing') startLoop();
      else if (G && G.phase === 'levelup' && !modalOpen()) levelUpModal();
      else if (G && G.phase === 'over' && !modalOpen()) endOfGame();
    } else if (v === 'replay') {
      setupCanvas();
      drawReplay();
    }
  }

  /* ---------------- 顶栏 / 公共片段 ---------------- */
  function logoMark() { return '<span class="logo"><span class="snake-icon mini"></span></span>'; }
  /* 左上角图标 + 标题整体是可点的首页入口（回贪吃蛇自己的模式菜单页 #，不是合集目录） */
  function topbar(title, sub, actsHTML, homeBtn) {
    return '<header class="topbar">' +
      '<div class="brand">' +
      '<a class="brand-home" href="#" data-nav="" title="回到贪吃蛇首页" aria-label="回到贪吃蛇首页">' +
      logoMark() + '<span class="brand-txt"><h1>' + title + '</h1><div class="sub">' + sub + '</div></span>' +
      '</a></div>' +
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
    return '<div class="seg">' + opts.map(function (o) {
      return '<button class="btn' + (String(cur) === String(o[0]) ? ' on' : '') + '"' +
        (disabled ? ' disabled' : '') +
        ' data-seg="' + key + '" data-val="' + o[0] + '">' + o[1] + '</button>';
    }).join('') + '</div>';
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
    var st = App.stats, ap = App.achProgress();
    return '<div class="stat-grid">' +
      stat(fmt(st.games), '对局总数') +
      stat(fmt(st.best || 0), '最高分', 'gold-t') +
      stat(fmt(st.wins || 0), 'AI 胜') +
      stat(fmt(st.losses || 0), 'AI 负') +
      stat(ap.got + '/' + ap.total, '成就') +
      '</div>' +
      '<div class="hint mt">双人对局 <b>' + fmt(st.pvp || 0) + '</b> 次 · 闯关最高关 <b>' +
      fmt(st.challengeBestLevel || 0) + '</b> · 最高连击 <b>×' + fmt(st.maxCombo || 1) +
      '</b> · 最长蛇身 <b>' + fmt(st.maxLen || 0) + '</b> 格 · 累计吃苹果 <b>' + fmt(st.apples || 0) +
      '</b> 个 · 累计道具 <b>' + fmt(st.itemsTotal || 0) + '</b> 个 · 每日挑战 <b>' +
      fmt(st.dailyPlays || 0) + '</b> 次</div>';
  }
  function leaderboardHTML(all) {
    var groups = App.boardGroups();
    if (!groups.length) return '<div class="lb-empty">暂无上榜成绩，完成一局后会自动记录。</div>';
    if (!all) groups = groups.slice(0, 3);
    return groups.map(function (g) {
      var rows = (all ? g.rows : g.rows.slice(0, 3)).map(function (r, i) {
        return '<div class="lb-row"><span class="rk">' + (i + 1) + '.</span>' +
          '<span class="sc">' + fmt(r.score) + ' 分</span>' +
          (r.level ? '<span class="hint">第 ' + r.level + ' 关</span>' : '') +
          '<span class="dt">' + esc(r.date || '') + '</span></div>';
      }).join('');
      return '<div class="board-group"><div class="bg-title"><b>' + esc(g.label) + '</b></div>' + rows + '</div>';
    }).join('');
  }
  function swatches(key, opts, cur) {
    return '<div class="swatch-grid">' + opts.map(function (o) {
      var bg = o.lo ? ('linear-gradient(135deg,' + o.hi + ',' + o.lo + ')')
        : ('linear-gradient(135deg,' + o.light + ',' + o.dark + ')');
      return '<div class="swatch' + (cur === o.id ? ' on' : '') +
        '" data-swatch="' + key + '" data-val="' + o.id + '">' +
        '<span class="dot" style="background:' + bg + '"></span>' + esc(o.name) + '</div>';
    }).join('') + '</div>';
  }
  function terrainField(S) {
    return field('障碍地形',
      seg('terrain', [['none', '空旷'], ['corners', '四角'], ['cross', '十字'], ['ring', '环形'], ['maze', '迷宫'], ['corridor', '走廊'], ['custom', '自定义']], S.terrain),
      '四角 / 十字 / 环形 / 迷宫 / 走廊为预设障碍；自定义可在设置页逐格摆放');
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
        seg('speed', [['slow', '慢'], ['normal', '中'], ['fast', '快']], S.speed),
        '节拍间隔：慢 200ms / 中 140ms / 快 90ms') +
      field('AI 难度',
        seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], S.difficulty, S.mode !== 'ai'),
        S.mode === 'ai' ? '双蛇抢食时生效：轻松会走神，老手会预判与自保' : '仅 AI 对战模式生效') +
      field('AI 风格',
        seg('aiStyle', [['rush', '激进抢食'], ['safe', '稳健保命'], ['follow', '跟随捡漏']], S.aiStyle, S.mode !== 'ai'),
        S.mode === 'ai' ? '激进：更敢抢靠近对手的苹果；稳健：远离蛇头与边界；跟随：贴着对手尾后捡漏' : '仅 AI 对战模式生效') +
      terrainField(S) +
      '</div>';
  }
  function extraSwitches(S) {
    return switchRow('items', '道具苹果', '额外苹果有小概率变成金苹果（+30 分）、冰苹果（冻住对手 6 步）、霜冻苹果（冻住对手 3 步并击碎 1 层护盾）、双倍苹果（10 秒内得分 ×2）、缩身苹果（减尾）、护盾苹果（挡一次撞击）、沙漏苹果（对手减速）、磁铁苹果（吸近苹果）', S.items) +
      switchRow('wrapWall', '边界穿行', '开启后从一侧出界会从对侧穿回，取消撞墙判负', S.wrapWall) +
      switchRow('combo', '连击倍率', '6 秒内连续吃苹果累加 ×1→×2→×3 得分倍率，超时或结束归零', S.combo);
  }
  function terrainEditorHTML(S) {
    var N = S.grid, set = Object.create(null);
    S.customObstacles.forEach(function (p) { if (p.x < N && p.y < N) set[p.x + ',' + p.y] = true; });
    var cells = '';
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        cells += '<div class="tc' + (set[x + ',' + y] ? ' stone' : '') +
          '" data-obs="' + x + ',' + y + '" title="' + (x + 1) + ',' + (y + 1) + '"></div>';
      }
    }
    return '<div class="field mt"><label>自定义障碍编辑（当前 ' + N + '×' + N + '）</label>' +
      '<div class="terrain-editor" style="grid-template-columns:repeat(' + N + ',1fr)">' + cells + '</div>' +
      '<div class="fhint">点击格子摆放/移除石块；已记录 ' + S.customObstacles.length +
      ' 格，切换方格数量时超出范围的石块会自动裁去。出生点处石块开局会自动清除。</div>' +
      '<div class="row wrap mt"><button class="btn btn-mini" data-act="obs-clear">清空石块</button>' +
      '<button class="btn btn-mini" data-act="obs-random">随机撒 10 格</button></div></div>';
  }

  /* ---------------- 首页（开始菜单） ---------------- */
  function viewMenu() {
    var S = App.S;
    var modeDefs = [
      ['solo', '单人经典', '独自吃苹果、刷新最高分：撞墙或撞到自己即结束。', ''],
      ['ai', 'AI 对战', '双蛇同场抢苹果：AI 寻路抢食与躲避，撞到对方蛇身出局。', '双蛇'],
      ['pvp', '双人热座', '同屏两人抢食：玩家1 方向键、玩家2 WASD，互撞判负。', '同屏'],
      ['challenge', '闯关挑战', '限定时间与目标分，场地随得分收缩，过关自动提速，共 20 关评星。', '二级设置'],
      ['sprint', '60 秒冲刺', '限时 60 秒尽量吃苹果，倒计时结束结算，单独记录最高分。', '限时']
    ];
    var modeCards = modeDefs.map(function (m) {
      var on = S.mode === m[0];
      return '<div class="mode-card' + (on ? ' on' : '') + '" data-mode="' + m[0] + '">' +
        '<div class="mname">' + m[1] + (m[3] ? '<span class="mtag">' + m[3] + '</span>' : '') + '</div>' +
        '<div class="mdesc">' + m[2] + '</div></div>';
    }).join('');

    var pc = App.colorById(S.playerColor);
    var oc = App.resolveColors().opponentColor;
    var ap = App.achProgress();
    var dcfg = App.dailyConfig();
    var dbest = App.dailyBest();
    var dhist = Array.isArray(App.stats.dailyHistory) ? App.stats.dailyHistory : [];
    var dhistHTML = dhist.length
      ? dhist.map(function (h) {
          return '<span class="dh-item"><b>' + esc(String(h.date || '').slice(5)) + '</b> ' +
            fmt(h.score || 0) + ' 分' + (h.plays > 1 ? ' <span class="dim">×' + h.plays + '</span>' : '') + '</span>';
        }).join('')
      : '<span class="dim">还没有记录，完成一次今日挑战就会出现在这里</span>';

    return topbar('贪吃蛇', '小严23 · 单人 / AI / 双人 / 闯关 / 冲刺 / 每日 · ' + VERSION,
      '<button class="btn ghost" data-nav="achievements">' + ic('award') + '成就</button>' +
      '<button class="btn ghost" data-nav="settings">' + ic('settings') + '设置</button>' +
      '<button class="btn ghost" data-nav="about">' + ic('info') + '关于</button>', false) +
      '<div class="wrap narrow">' +
      '<div class="menu-hero"><div class="logo-big"><span class="snake-icon big"></span></div>' +
      '<h1>贪吃蛇</h1><div class="sub">纯本地运行 · 不联网 · 数据只存在你的浏览器里</div></div>' +

      '<section class="panel"><h2>选择模式</h2><div class="mode-grid">' + modeCards + '</div>' +
      '<div class="daily-row">' +
      '<div class="daily-info"><div class="dname">' + ic('calendar') + '每日挑战 <span class="mtag">每日一图</span></div>' +
      '<div class="ddesc">今日：' + esc(App.dailyDesc(dcfg)) +
      (dbest ? ' · 今日最佳 <b>' + fmt(dbest) + '</b> 分' : '') +
      '<br>每天 0 点换一张新图（固定种子，苹果与道具序列一致），可重复挑战，不计入最高分榜</div>' +
      '<div class="daily-hist">最近 7 天：' + dhistHTML + '</div></div>' +
      '<button class="btn good" data-act="start-daily">' + ic('play') + '开始今日挑战</button>' +
      '</div></section>' +

      '<section class="panel"><h2>开局设置 <span class="dim">（会记住为默认值）</span></h2>' +
      startFields(S) +
      '<div class="mt" style="border-top:1px dashed #242b35;padding-top:6px">' + extraSwitches(S) + '</div>' +
      '<div class="hint mt">你的蛇色：<b style="color:' + pc.light + '">' + pc.name + '</b>' +
      ' · 对手蛇色：<b style="color:' + oc.light + '">' + oc.name + '</b>' +
      ' · 成就 <b>' + ap.got + '/' + ap.total + '</b>' +
      ' <a class="foot-link" href="#/settings">去设置换色 →</a></div>' +
      '<div class="mt">' + resumeBtn() +
      (REPLAY && REPLAY.frames && REPLAY.frames.length > 1
        ? '<button class="btn" data-nav="replay" style="margin-right:10px">' + ic('play') + '回放上一局</button>' : '') +
      (S.mode === 'challenge'
        ? '<button class="btn primary big" data-act="go-challenge">' + ic('play') + '进入闯关设置</button>'
        : '<button class="btn primary big" data-act="start-game">' + ic('play') + '开始游戏</button>') +
      '</div></section>' +

      '<section class="panel"><h2>我的战绩 <span class="dim">（本地存档）</span></h2>' + statHTML() +
      '<div class="row wrap mt"><button class="btn" data-nav="stats">' + ic('chart') + '详细战绩与曲线 →</button></div></section>' +

      '<section class="panel"><h2>本地最高分榜 <span class="dim">（按模式与开局参数分组 · 每组前 5）</span></h2>' +
      leaderboardHTML(false) + '</section>' +

      '<footer class="foot">数据仅保存在本机浏览器 localStorage，不会上传。' +
      ' · <a class="foot-link" href="#/achievements">成就徽章</a>' +
      ' · <a class="foot-link" href="#/about">关于与更新日志</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  function resumeBtn() {
    var G = Engine.state();
    if (!G || (G.phase !== 'playing' && G.phase !== 'paused')) return '';
    return '<button class="btn good big" data-act="resume-game" style="margin-right:10px">' +
      ic('play') + '继续对局（' + App.modeName(G.cfg.mode) + ' · ' + fmt(App.currentScore(G)) + ' 分）</button>';
  }

  /* ---------------- 闯关二级设置页 ---------------- */
  function viewChallenge() {
    var S = App.S;
    return topbar('闯关设置', '贪吃蛇 · 挑战参数', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>闯关规则 <span class="dim">（第 N 关目标 = 起始目标 × N）</span></h2>' +
      '<div class="form-grid">' +
      field('起始目标分（' + S.challengeTarget + ' 分）',
        rangeRow('challengeTarget', 20, 200, 10, S.challengeTarget, S.challengeTarget + ' 分'),
        '第 1 关要达到的分数；每过一关目标分累加，并自动提速一档') +
      field('缩小速度（每 ' + S.challengeShrinkEvery + ' 分缩边）',
        seg('challengeShrinkEvery', [[20, '快·20'], [30, '中·30'], [40, '慢·40'], [50, '缓·50']], S.challengeShrinkEvery),
        '数值越小，游玩时场地收缩越频繁') +
      field('每次缩小方块（四周各收 ' + S.challengeShrinkStep + ' 格）',
        seg('challengeShrinkStep', [[1, '1 格'], [2, '2 格'], [3, '3 格']], S.challengeShrinkStep),
        '四周同时内缩，场地最低保留 6×6；被缩掉的蛇身会被裁去') +
      field('每关时限',
        seg('challengeTime', [[0, '不限时'], [30, '30秒'], [45, '45秒'], [60, '60秒'], [90, '90秒']], S.challengeTime),
        '超时未达目标即挑战失败') +
      '</div>' +
      '<p class="hint mt">示例：起始目标 ' + S.challengeTarget + ' 分、每 ' + S.challengeShrinkEvery +
      ' 分四周各收 ' + S.challengeShrinkStep + ' 格' +
      (S.challengeTime ? '、限时 ' + S.challengeTime + ' 秒' : '、不限时') +
      '。过关后场地重置并进入下一关，速度逐级提高。</p></section>' +

      '<section class="panel"><h2>本局地图与苹果</h2>' +
      '<div class="form-grid">' +
      field('起始方格数量（' + S.grid + '×' + S.grid + '）',
        rangeRow('grid', 10, 30, 2, S.grid, S.grid + '×' + S.grid), '进入每一关时的初始棋盘大小') +
      field('苹果掉落概率（' + S.appleChance + '%）',
        rangeRow('appleChance', 0, 100, 5, S.appleChance, S.appleChance + '%'), '吃到后额外再刷苹果的概率，也影响道具出现') +
      terrainField(S) +
      '</div>' +
      '<div class="mt">' + extraSwitches(S) + '</div></section>' +

      '<div class="row wrap">' +
      '<button class="btn primary big" data-act="start-challenge">' + ic('play') + '开始闯关</button>' +
      '<button class="btn big" data-nav="">← 返回开始菜单</button>' +
      '</div>' +
      '<footer class="foot">闯关成绩按「模式 + 方格 + 苹果概率」计入本地最高分榜，并记录最高关卡。</footer>' +
      '</div>';
  }

  /* ---------------- 成就页 ---------------- */
  function viewAchievements() {
    var ap = App.achProgress();
    var cards = App.achievements().map(function (a) {
      return '<div class="ach-item' + (a.unlocked ? ' got' : '') + '">' +
        '<div class="medal">' + ic('star') + '</div>' +
        '<div><div class="an">' + esc(a.name) + (a.date ? ' <span class="hint">' + esc(a.date) + '</span>' : '') + '</div>' +
        '<div class="ad">' + esc(a.desc) + '</div></div></div>';
    }).join('');
    return topbar('成就徽章', '贪吃蛇 · 已解锁 ' + ap.got + ' / ' + ap.total, '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>解锁进度 <span class="dim">' + ap.got + ' / ' + ap.total + '</span></h2>' +
      '<div class="ach-grid">' + cards + '</div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer></div>';
  }

  /* ---------------- 详细战绩页 ---------------- */
  function statsChartSVG() {
    var recent = Array.isArray(App.stats.recent) ? App.stats.recent.slice(0, 10) : [];
    if (!recent.length) {
      return '<div class="lb-empty">暂无对局记录，完成一局后这里会出现最近 10 局的得分曲线。</div>';
    }
    var list = recent.slice().reverse();   /* 旧 → 新 */
    var W = 640, H = 190, padL = 38, padR = 16, padT = 16, padB = 30;
    var maxV = 10;
    list.forEach(function (r) { maxV = Math.max(maxV, r.score || 0); });
    maxV = Math.ceil(maxV / 10) * 10;
    var iw = W - padL - padR, ih = H - padT - padB;
    function px(i) { return list.length === 1 ? padL + iw / 2 : padL + iw * i / (list.length - 1); }
    function py(v) { return padT + ih - (Math.max(0, v) / maxV) * ih; }
    var grid = '';
    for (var g = 0; g <= 2; g++) {
      var gv = Math.round(maxV * g / 2), gy = py(gv);
      grid += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" class="sc-grid"/>' +
        '<text x="' + (padL - 6) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" class="sc-axis">' + gv + '</text>';
    }
    var pts = list.map(function (r, i) { return px(i).toFixed(1) + ',' + py(r.score || 0).toFixed(1); }).join(' ');
    var dots = list.map(function (r, i) {
      var label = App.modeName(r.mode) + ' ' + (r.score || 0) + ' 分';
      return '<circle cx="' + px(i).toFixed(1) + '" cy="' + py(r.score || 0).toFixed(1) + '" r="4" class="sc-dot"><title>' +
        esc(label + ' ' + (r.date || '')) + '</title></circle>';
    }).join('');
    var labels = list.map(function (r, i) {
      if (list.length > 5 && i % 2 === 1 && i !== list.length - 1) return '';
      return '<text x="' + px(i).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" class="sc-axis">' +
        esc((r.date || '').slice(5)) + '</text>';
    }).join('');
    return '<svg class="stats-chart" id="statsChart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="最近 10 局得分曲线">' +
      grid + '<polyline points="' + pts + '" class="sc-line"/>' + dots + labels + '</svg>';
  }
  function viewStats() {
    var st = App.stats, ap = App.achProgress();
    var plays = st.modePlays || {}, bests = st.modeBest || {};
    var aiTotal = (st.wins || 0) + (st.losses || 0) + (st.draws || 0);
    var aiRate = aiTotal ? Math.round((st.wins || 0) / aiTotal * 100) : 0;
    var rows = [
      ['solo', '单人经典', plays.solo || 0, bests.solo || 0, '—'],
      ['ai', 'AI 对战', plays.ai || 0, bests.ai || 0, aiTotal ? '胜率 ' + aiRate + '%（' + (st.wins || 0) + ' 胜 ' + (st.losses || 0) + ' 负 ' + (st.draws || 0) + ' 平）' : '—'],
      ['pvp', '双人热座', plays.pvp || 0, bests.pvp || 0, (st.pvpWins || 0) + ' 次有胜者'],
      ['challenge', '闯关挑战', plays.challenge || 0, st.challengeBestScore || 0, '最高第 ' + (st.challengeBestLevel || 0) + ' 关 · 单局 ' + (st.challengeStars || 0) + ' 星'],
      ['daily', '每日挑战', st.dailyPlays || 0, st.dailyBest || 0, '今日最佳 ' + fmt(App.dailyBest()) + ' 分'],
      ['sprint', '60 秒冲刺', plays.sprint || 0, st.sprintBest || 0, '最佳 ' + fmt(st.sprintBest || 0) + ' 分']
    ];
    var table = '<table class="stats-table"><thead><tr><th>模式</th><th>局数</th><th>最高分</th><th>备注</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td>' + r[1] + '</td><td>' + fmt(r[2]) + '</td><td>' + fmt(r[3]) + '</td><td class="dim">' + esc(r[4]) + '</td></tr>';
      }).join('') + '</tbody></table>';
    var recentRows = (Array.isArray(st.recent) ? st.recent : []).slice(0, 10).map(function (r, i) {
      return '<div class="lb-row"><span class="rk">' + (i + 1) + '.</span>' +
        '<span>' + esc(App.modeName(r.mode)) + '</span>' +
        '<span class="sc">' + fmt(r.score || 0) + ' 分</span>' +
        '<span class="dt">' + esc(r.date || '') + (r.won ? ' · 胜' : '') + '</span></div>';
    }).join('');
    return topbar('详细战绩', '贪吃蛇 · 本地数据统计', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>最近 10 局得分曲线</h2>' + statsChartSVG() + '</section>' +
      '<section class="panel"><h2>各模式统计</h2>' + table + '</section>' +
      '<section class="panel"><h2>成就进度 <span class="dim">' + ap.got + ' / ' + ap.total + '</span></h2>' +
      '<div class="progress"><span style="width:' + Math.round(ap.got / ap.total * 100) + '%"></span></div>' +
      '<div class="hint mt">已解锁 ' + ap.got + ' 项，还剩 ' + (ap.total - ap.got) + ' 项。</div>' +
      '<div class="row mt"><button class="btn" data-nav="achievements">查看成就墙 →</button></div></section>' +
      '<section class="panel"><h2>最近 10 局记录</h2>' +
      (recentRows || '<div class="lb-empty">暂无对局记录。</div>') + '</section>' +
      '<section class="panel"><h2>数据管理</h2>' +
      '<div class="row wrap"><button class="btn" data-act="export-stats">导出战绩（复制）</button>' +
      '<button class="btn danger" data-act="clear-stats">清空战绩</button>' +
      '<button class="btn ghost" data-nav="">← 回到开始菜单</button></div>' +
      '<div class="hint mt">清空战绩会重置对局统计、各模式最高分与每日挑战历史（不影响最高分榜与成就徽章）。</div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer></div>';
  }

  /* ---------------- 关于页 ---------------- */
  var CHANGELOG = [
    {
      v: VERSION, date: '2027-01-03', cur: true, items: [
        '新增「60 秒冲刺」模式：60 秒倒计时内冲分，到点结算，成绩单独记入战绩与最高分榜；新增 3 项成就（冲刺百分、十关突破、全部通关）',
        'AI 对战新增风格选择：激进抢食 / 稳健保命 / 跟随捡漏，与轻松 / 普通 / 老手难度独立组合，状态栏与对局信息同步显示当前风格',
        '闯关挑战扩展为 20 关制：第 11–20 关追加 10 套专属障碍布局，每关按剩余时间与溢出分评 1–3 星；通过第 20 关判定全部通关，过关弹窗与结算显示星级',
        '新增两种道具苹果：双倍苹果（10 秒内得分 ×2，与连击相乘）、霜冻苹果（冻住对手 3 步并击碎 1 层护盾）',
        '每日挑战新增最近 7 天记录（日期 / 最高分 / 次数），展示在首页每日挑战入口下方，不做排行榜与打卡',
        '新增独立「详细战绩」页：最近 10 局得分曲线、各模式局数 / 最高分 / 备注统计、成就进度条与最近 10 局记录，支持导出与清空战绩',
        '回放页增强：倍速新增 4×，新增「终局前 10 拍」快捷按钮，支持键盘空格播放 / 暂停、方向键单步、Home / End 首尾',
        '手机端手感：设置新增虚拟方向键大小与位置（左 / 中 / 右）、滑动灵敏度（低 / 中 / 高）、触屏轻震动开关；竖屏对局提示横屏，方向键与棋盘防误触',
        '声音与按键：音效拆分为总开关、吃苹果、连击、终局四个独立开关；单人模式支持按键映射与「保留 WASD 备用」开关（双人热座固定为玩家1 方向键、玩家2 WASD）'
      ]
    },
    {
      v: 'V0.2.6.3', date: '2027-01-02', items: [
        '界面细节按去 AI 味规范收敛：顶栏、操作栏与回放按钮改用 1.5px 单色线性图标，成就墙星标同样改为线性图标；清除界面文案里的装饰性 Emoji 与感叹号',
        '字体栈换成现代无衬线并开启抗锯齿，分数、时长、帧数等数字统一等宽数字；间距与圆角对齐 8px 栅格与统一圆角阶梯',
        '弱化次级按钮与彩色描边：绿色 / 红色按钮改为低饱和中性底，模式标签与成就卡去掉彩色外框，首页 Logo 去掉发光投影'
      ]
    },
    {
      v: 'V0.2.6.2', date: '2027-01-01', items: [
        '顶栏改为纵向渐变柔光玻璃：越靠顶部越不透明、背景模糊越强，越往下越透越清晰；去掉底边横线、彩色底线与底部投影，玻璃层向下多延伸一段并渐隐，与页面画面无缝过渡',
        '顶栏按钮改为圆角玻璃胶囊；手机端标题单行省略、与右侧按钮保持同一行'
      ]
    },
    {
      v: 'V0.2.6', date: '2026-12-30', items: [
        '顶栏左上角图标与标题改为可点击：任意页面点它回到贪吃蛇自己的模式菜单页（不会跳到合集目录）；对局中点击后可在菜单用「继续对局」接着玩',
        '新增「每日挑战」：按日期生成固定种子，每天一套不同的网格 / 速度 / 地形 / 道具 / 穿墙组合与同一苹果序列，当天可无限次重打，只记录今日最佳分',
        '回放页升级：终局帧在棋盘上高亮致命格并标出原因标签，状态栏与回放信息写明结束原因；回放页新增「战报图」按钮，可将当前录像终局生成 PNG 战报'
      ]
    },
    {
      v: 'V0.2.4', date: '2026-12-30', items: [
        '平滑移动与转向预输入：蛇身在格间连续插值滑动，方向键最多缓存 2 步转向，减少按早了被吞导致的误撞；触屏滑动可在一次按住内连续转向',
        '新道具苹果：护盾（抵挡一次致命撞击，原地停一拍）、沙漏（对手减速 6 拍，单人/闯关时全场节奏放慢 4 秒）、磁铁（6 步内把蛇头两格内的苹果吸近一格）',
        '新地形：随机迷宫（隔 5 格成墙、每段墙随机开门洞）与蛇形走廊（隔 4 格横墙、左右交替缺口）',
        '终局结算新增「战报图」：Canvas 生成 PNG 战报（模式 / 参数 / 得分 / 长度 / 棋盘缩略图），支持保存与复制',
        '新增 2 项成就：护盾挡灾、迷宫行者；苹果出生与吞吃加入缩放与扩散反馈，切到后台自动暂停'
      ]
    },
    {
      v: 'V0.2.2', date: '2026-12-30', items: [
        '柔光玻璃适配：顶部栏改为半透明磨砂玻璃 + 底部柔光渐变线，4 套界面主题各自配同色系玻璃底色与描边',
        '玻璃化扩展：面板、对局操作栏、侧栏日志、回放条、弹窗、提示条、状态标签、开始菜单模式卡与成就徽章统一柔光玻璃质感',
        '背景加入三处低饱和柔光光晕并随主题换色；不支持背景模糊的旧浏览器自动退回不透明底色'
      ]
    },
    {
      v: 'V0.1.8.1', date: '2026-12-29', items: [
        '修复开局设置中「方格数量」与「苹果掉落概率」滑杆标题串改的问题，两个滑杆的数值与预览各自独立'
      ]
    },
    {
      v: 'V0.1.8', date: '2026-12-29', items: [
        '新增成就徽章系统：12 项本地成就、实时解锁提示与独立进度页',
        '新增连击倍率：6 秒内连续吃苹果递增 ×1→×2→×3 得分倍率，高倍率蛇身发光与音效升级',
        '新增障碍地形：空旷 / 四角石柱 / 十字通道 / 环形走廊预设，以及可保存的自定义石块编辑器，AI 寻路同步避让',
        '新增本局回放：逐帧记录棋盘状态，终局后可播放/暂停、单步、倍速查看，支持录像 JSON 导出与导入',
        '优化碰撞与刷新：障碍碰撞独立判定，回放帧上限 600 帧，成就与战绩统一本地持久化'
      ]
    },
    {
      v: 'V0.1.5', date: '2026-12-29', items: [
        'UI 美化：新增 4 套低饱和配色主题（琥珀暖木 / 松石青 / 暮云紫 / 雾霭蓝），按钮、棋盘与场景光晕同步换色',
        '蛇身自定义：玩家蛇与对手/玩家2 蛇可在 6 种低饱和颜色中自由挑选，对手支持自动对比色',
        '新增本地双人热座：玩家1 方向键、玩家2 WASD，同屏抢苹果与互撞判负',
        '新增闯关挑战与二级设置菜单：起始目标分、缩小速度（每多少分缩边）、每次缩小方块、每关时限，过关自动提速',
        '新增道具苹果：金苹果 +30 分、冰苹果冻结对手 6 步、缩身苹果减去蛇尾，可在设置中关闭',
        '新增边界穿行开关：开启后出界从对侧穿回，AI 同步适配穿行寻路',
        '新增本地最高分榜：按模式与开局参数分组保留每组前 5 名与日期，支持单独清空'
      ]
    },
    {
      v: 'V0.1.0', date: '2026-12-29', items: [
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
      '<p class="muted">一个纯本地运行的贪吃蛇网页：经典吃苹果长大，加上方格数量、苹果掉落概率、道具苹果、' +
      '双蛇 AI / 双人热座、60 秒冲刺、20 关评星闯关、障碍地形、连击倍率、成就、详细战绩与回放等进阶玩法。' +
      '纯本地运行、不联网、数据只存浏览器——不上传任何数据。</p>' +
      '<div class="row wrap mt" style="gap:16px">' +
      '<span class="hint">版本 <b class="gold-t">' + VERSION + '</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：单机 / AI / 双人 / 闯关 · 纯本地存档</span>' +
      '</div></section>' +
      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +
      '<section class="panel"><h2>更新日志 <span class="dim">当前版本 ' + VERSION + '（0.x 为公测阶段）</span></h2>' +
      '<div class="log">' + log + '</div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 设置页 ---------------- */
  function viewSettings() {
    var S = App.S;
    var colorOpts = [{ id: 'auto', name: '自动对比' }].concat(App.PALETTE);
    var ap = App.achProgress();
    return topbar('设置', '所有选项即时保存到本机', '', true) +
      '<div class="wrap narrow">' +

      '<section class="panel"><h2>配色与蛇身颜色</h2>' +
      '<div class="field"><label>界面主题（低饱和）</label>' +
      swatches('theme', App.THEMES, S.theme) +
      '<div class="fhint">只改变本页配色与棋盘底色，不影响其他小游戏</div></div>' +
      '<div class="field mt"><label>你的蛇色</label>' + swatches('playerColor', App.PALETTE, S.playerColor) + '</div>' +
      '<div class="field mt"><label>对手 / 玩家2 蛇色</label>' +
      swatches('opponentColor', colorOpts, S.opponentColor) +
      '<div class="fhint">「自动对比」会挑一条与你蛇色区分明显的颜色</div></div>' +
      '</section>' +

      '<section class="panel"><h2>开局默认参数 <span class="dim">（开始菜单同款，改这里也一样）</span></h2>' +
      field('默认模式',
        seg('mode', [['solo', '单人经典'], ['ai', 'AI 对战'], ['pvp', '双人热座'], ['challenge', '闯关挑战']], S.mode),
        '打开开始菜单时预选的模式；闯关模式另有二级设置') +
      '<div class="mt">' + startFields(S) + '</div>' +
      (S.terrain === 'custom' ? terrainEditorHTML(S) : '') +
      '<div class="mt" style="border-top:1px dashed #242b35;padding-top:6px">' + extraSwitches(S) + '</div>' +
      '</section>' +

      '<section class="panel"><h2>对局体验</h2>' +
      '<div class="switch-row"><div><div class="sr-t">棋盘大小</div>' +
      '<div class="sr-d">棋盘占屏幕的宽度：40 = 小盘 → 100 = 铺满（默认）</div></div>' +
      '<div class="row" style="flex:none;gap:8px">' +
      '<input type="range" min="40" max="100" step="5" value="' + S.boardWide + '" data-set="boardWide" style="width:150px;accent-color:var(--gold)">' +
      '<b id="v-boardWide" style="min-width:46px;text-align:right;font-family:var(--mono)">' + S.boardWide + '%</b></div></div>' +
      switchRow('showGrid', '显示网格线', '棋盘上的方格辅助线', S.showGrid) +
      switchRow('sound', '音效总开关', '关闭后以下所有提示音都不播放', S.sound) +
      switchRow('soundEat', '吃苹果音效', '吃到苹果与转向时的短提示音', S.soundEat) +
      switchRow('soundCombo', '连击音效', '连击 ×2 及以上时改用更高音调', S.soundCombo) +
      switchRow('soundEnd', '终局音效', '碰撞、胜负结算时的小旋律', S.soundEnd) +
      '</section>' +

      '<section class="panel"><h2>手机端与触控</h2>' +
      field('虚拟方向键大小', seg('dpadSize', [['small', '小'], ['normal', '中'], ['large', '大']], S.dpadSize), '只影响手机端显示的方向键尺寸') +
      '<div class="mt">' + field('虚拟方向键位置', seg('dpadPos', [['left', '靠左'], ['center', '居中'], ['right', '靠右']], S.dpadPos), '按拇指习惯选择左 / 中 / 右') + '</div>' +
      '<div class="mt">' + field('滑动灵敏度', seg('swipeSens', [['low', '低（要滑更长）'], ['normal', '中'], ['high', '高（轻滑就转）']], S.swipeSens), '在棋盘上滑动转向所需的最小距离') + '</div>' +
      switchRow('vibrate', '触屏轻震动', '吃到苹果、撞墙或终局时轻微震动（需设备支持）', S.vibrate) +
      '<div class="hint mt">竖屏时对局页会提示横屏游玩；方向键与棋盘均使用 touch-action 防止误触页面缩放。</div>' +
      '</section>' +

      '<section class="panel"><h2>按键映射 <span class="dim">（单人 / AI / 闯关 / 每日 / 冲刺）</span></h2>' +
      '<div class="form-grid keymap-grid">' +
      ['up', 'down', 'left', 'right'].map(function (dir) {
        var names = { up: '上', down: '下', left: '左', right: '右' };
        var toks = [['arrowup', '↑ 方向键'], ['arrowdown', '↓ 方向键'], ['arrowleft', '← 方向键'], ['arrowright', '→ 方向键'],
          ['w', 'W'], ['a', 'A'], ['s', 'S'], ['d', 'D']];
        return '<div class="field"><label>' + names[dir] + '方向键</label>' +
          '<select data-keymap="' + dir + '">' + toks.map(function (t) {
            return '<option value="' + t[0] + '"' + (S.keymap[dir] === t[0] ? ' selected' : '') + '>' + t[1] + '</option>';
          }).join('') + '</select></div>';
      }).join('') + '</div>' +
      switchRow('wasdExtra', '保留 WASD 备用', '开启后即使自定义映射用方向键，W / A / S / D 仍可作为备用方向键', S.wasdExtra) +
      '<div class="hint mt">双人热座固定为玩家1 方向键、玩家2 WASD，不受这里的自定义影响；空格 / P / Esc 始终为暂停键。</div>' +
      '</section>' +

      '<section class="panel"><h2>成就徽章 <span class="dim">已解锁 ' + ap.got + ' / ' + ap.total + '</span></h2>' +
      '<p class="hint">达成条件后即时解锁并提示，详情页展示全部徽章与解锁日期。</p>' +
      '<div class="row mt"><button class="btn" data-nav="achievements">查看成就墙 →</button></div></section>' +

      '<section class="panel"><h2>本地最高分榜 <span class="dim">（按模式与参数分组 · 每组前 5）</span></h2>' +
      leaderboardHTML(true) +
      '<div class="row wrap mt"><button class="btn danger" data-act="clear-board">清空榜单</button></div>' +
      '</section>' +

      '<section class="panel"><h2>数据 <span class="dim">（仅存在本机浏览器）</span></h2>' +
      statHTML() +
      '<div class="row wrap mt">' +
      '<button class="btn danger" data-act="clear-stats">清空战绩</button>' +
      '<button class="btn" data-act="reset-settings">恢复默认设置</button>' +
      '<button class="btn ghost" data-act="export-stats">导出战绩（复制）</button>' +
      '<button class="btn" data-nav="stats">详细战绩 →</button>' +
      '</div></section>' +

      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 对局页 ---------------- */
  function statusHTML(G) {
    var b = Engine.bounds(G);
    var side = b.hi - b.lo + 1;
    var chips = [App.modeName(G.cfg.mode)];
    if (G.cfg.mode === 'ai') {
      chips.push('AI · ' + (DIFF_NAMES[G.cfg.difficulty] || '普通'));
      chips.push('风格 · ' + (AI_STYLE_NAMES[G.cfg.aiStyle] || AI_STYLE_NAMES.safe));
    }
    chips.push('方格 ' + side + '×' + side);
    chips.push('苹果概率 ' + G.cfg.appleChance + '%');
    if (G.cfg.terrain !== 'none') chips.push('地形 · ' + (App.TERRAIN_NAMES[G.cfg.terrain] || '自定义'));
    if (G.cfg.items) chips.push('道具苹果');
    if (G.cfg.wrapWall) chips.push('穿墙');
    if (G.cfg.combo) chips.push('连击');
    var pl = Engine.snakeById('player');
    var opp = Engine.snakeById('ai') || Engine.snakeById('player2');
    chips.push('得分 ' + (G.cfg.mode === 'challenge' ? G.totalScore : (pl ? pl.score : 0)) +
      ' · 长度 ' + (pl ? pl.body.length : 0));
    if (opp) chips.push(opp.name + ' ' + opp.score + ' 分');
    if (G.cfg.mode === 'challenge') {
      chips.push('第 ' + G.level + '/' + Engine.MAX_LEVEL + ' 关 ' + G.levelScore + '/' + G.levelTarget);
      var sec = Engine.remainingSec();
      if (sec !== null) chips.push('剩余 ' + sec + ' 秒');
      var ts = Engine.totalStars(G);
      if (ts > 0 || (G.stars && G.stars.length)) chips.push('已获 ' + ts + ' 星');
    } else if (G.cfg.mode === 'sprint') {
      var ssec = Engine.remainingSec();
      chips.push('冲刺 60 秒' + (ssec !== null ? ' · 剩余 ' + ssec + ' 秒' : ''));
    }

    var turnTxt;
    if (G.phase === 'paused') turnTxt = '已暂停';
    else if (G.phase === 'levelup') turnTxt = '过关';
    else if (G.phase === 'over') {
      turnTxt = G.cfg.mode === 'ai'
        ? (G.winner === 'player' ? '你赢了' : G.winner === 'ai' ? 'AI 获胜' : '平局')
        : G.cfg.mode === 'pvp'
          ? (G.winner === 'player1' ? '玩家1 获胜' : G.winner === 'player2' ? '玩家2 获胜' : '平局')
          : (OVER_NAMES[G.overBy] || '本局结束');
    } else if (G.cfg.combo && pl && pl.multiplier > 1) {
      turnTxt = '连击 ×' + pl.multiplier + '（' + Engine.comboLeftSec(pl) + 's）';
    } else turnTxt = '进行中 · ' + (G.cfg.mode === 'pvp' ? '方向键 / WASD' : '方向键 / WASD 控制');

    return '<div class="statusbar" id="gameStatus">' +
      chips.map(function (c) { return '<span class="chip">' + esc(c) + '</span>'; }).join('') +
      '<span class="chip turn">' + esc(turnTxt) + '</span></div>';
  }

  function infoHTML(G) {
    var pl = Engine.snakeById('player');
    var opp = Engine.snakeById('ai') || Engine.snakeById('player2');
    var b = Engine.bounds(G);
    var side = b.hi - b.lo + 1;
    var sec = Engine.remainingSec();
    return '<div class="info-rows">' +
      '<div class="irow"><span>模式</span><b>' + App.modeName(G.cfg.mode) + '</b></div>' +
      (G.cfg.mode === 'ai' ? '<div class="irow"><span>AI 难度</span><b>' + (DIFF_NAMES[G.cfg.difficulty] || '普通') + '</b></div>' +
        '<div class="irow"><span>AI 风格</span><b>' + (AI_STYLE_NAMES[G.cfg.aiStyle] || AI_STYLE_NAMES.safe) + '</b></div>' : '') +
      '<div class="irow"><span>可玩区域</span><b>' + side + '×' + side + '</b></div>' +
      '<div class="irow"><span>地形 / 障碍</span><b>' + (App.TERRAIN_NAMES[G.cfg.terrain] || '自定义') + ' / ' + G.obstacles.length + '</b></div>' +
      '<div class="irow"><span>苹果概率</span><b>' + G.cfg.appleChance + '%</b></div>' +
      '<div class="irow"><span>道具 / 穿墙 / 连击</span><b>' +
      (G.cfg.items ? '开' : '关') + ' / ' + (G.cfg.wrapWall ? '开' : '关') + ' / ' + (G.cfg.combo ? '开' : '关') + '</b></div>' +
      '<div class="irow"><span>你的颜色</span><b>' + esc(G.cfg.playerColor.name || '') + '</b></div>' +
      (opp ? '<div class="irow"><span>' + opp.name + ' 颜色</span><b>' + esc(opp.color.name || '') + '</b></div>' : '') +
      '<div class="irow"><span>移动速度</span><b>' + (SPEED_NAMES[G.cfg.speed] || '中') + '</b></div>' +
      '<div class="irow"><span>你的得分 / 长度</span><b>' + (G.cfg.mode === 'challenge' ? G.totalScore : (pl ? pl.score : 0)) +
      ' / ' + (pl ? pl.body.length : 0) + '</b></div>' +
      '<div class="irow"><span>当前连击</span><b>×' + (pl ? pl.multiplier : 1) +
      (pl && pl.combo > 0 ? '（' + Engine.comboLeftSec(pl) + 's）' : '') + '</b></div>' +
      (function () {
        if (!pl) return '';
        var tags = [];
        if (pl.shield > 0) tags.push('护盾 ×' + pl.shield);
        if (pl.magnet > 0) tags.push('磁力 ' + pl.magnet + ' 步');
        if (pl.slow > 0) tags.push('减速 ' + pl.slow + ' 拍');
        if (pl.doubleUntil && Date.now() < pl.doubleUntil) tags.push('双倍 ' + Math.ceil((pl.doubleUntil - Date.now()) / 1000) + 's');
        if (G.slowUntil && Date.now() < G.slowUntil) tags.push('慢节奏 ' + Math.ceil((G.slowUntil - Date.now()) / 1000) + 's');
        return tags.length ? '<div class="irow"><span>道具状态</span><b>' + tags.join(' · ') + '</b></div>' : '';
      })() +
      (opp ? '<div class="irow"><span>' + opp.name + ' 得分 / 长度</span><b>' + opp.score + ' / ' + opp.body.length + '</b></div>' : '') +
      (G.cfg.mode === 'challenge'
        ? '<div class="irow"><span>关卡 / 目标</span><b>' + G.level + ' / ' + Engine.MAX_LEVEL + ' · ' + G.levelScore + '/' + G.levelTarget + '</b></div>' +
          (sec !== null ? '<div class="irow"><span>剩余时间</span><b>' + sec + ' 秒</b></div>' : '') +
          '<div class="irow"><span>已获星星</span><b>' + Engine.totalStars(G) + ' / ' + (Engine.MAX_LEVEL * 3) + '</b></div>'
        : G.cfg.mode === 'sprint'
          ? '<div class="irow"><span>剩余时间</span><b>' + (sec !== null ? sec + ' 秒' : '—') + '</b></div>'
          : '') +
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
      '<button class="btn ghost" data-nav="achievements" title="成就" aria-label="成就">' + ic('award') + '</button>' +
      '<button class="btn ghost" data-nav="settings" title="设置" aria-label="设置">' + ic('settings') + '</button>' +
      '<button class="btn ghost" data-nav="about" title="关于" aria-label="关于">' + ic('info') + '</button>';
    var hint = G.cfg.mode === 'pvp'
      ? '玩家1：方向键 · 玩家2：WASD · 空格 / P 暂停（双人热座建议用键盘）'
      : '方向键 / WASD 转向（可提前按，最多缓存 2 步），空格 / P / Esc 暂停；手机滑动或按下方方向键。' +
        (G.cfg.combo ? ' 6 秒内连吃可叠 ×3 倍率。' : '');

    var dcls = 'dpad sz-' + (App.S.dpadSize || 'normal') + ' pos-' + (App.S.dpadPos || 'center');
    var bar = '<div class="actionbar">' +
      '<div class="act-btns">' +
      '<button class="btn primary" id="btnPause" data-act="pause"' + (G.phase === 'over' || G.phase === 'levelup' ? ' disabled' : '') + '>' +
      (G.phase === 'paused' ? ic('play') + '继续' : ic('pause') + '暂停') + '</button>' +
      '<button class="btn" data-act="restart">' + ic('rotate') + '重新开始</button>' +
      '<button class="btn danger" data-act="quit"' + (G.phase === 'over' || G.phase === 'levelup' ? ' disabled' : '') + '>结束本局</button>' +
      '</div>' +
      '<div class="act-hint">' + hint + '<div class="rotate-hint">竖屏棋盘偏小，横屏游玩视野更宽。</div></div>' +
      '<div class="' + dcls + '">' +
      '<button class="btn up" data-dir="up">↑</button>' +
      '<button class="btn left" data-dir="left">←</button>' +
      '<button class="btn down" data-dir="down">↓</button>' +
      '<button class="btn right" data-dir="right">→</button>' +
      '</div></div>';

    return topbar('贪吃蛇', App.modeName(G.cfg.mode) + ' · ' + G.cfg.grid + '×' + G.cfg.grid, acts, true) +
      '<div class="game-main">' +
      '<div class="board-col">' + statusHTML(G) +
      '<div class="board-wrap" id="boardWrap"><canvas id="board"></canvas></div>' + bar + '</div>' +
      '<div class="side-col">' +
      '<div class="panel mini-panel"><h2>对局信息</h2><div id="hudInfo">' + infoHTML(G) + '</div></div>' +
      '<div class="logbox"><div class="lt">本局事件</div>' +
      '<div class="llist" id="eventLog">' + eventsHTML(G) + '</div></div>' +
      '</div></div>';
  }

  function refreshHUD(G) {
    var st = $('gameStatus'), inf = $('hudInfo'), ev = $('eventLog'), btn = $('btnPause');
    if (st) st.outerHTML = statusHTML(G);
    if (inf) inf.innerHTML = infoHTML(G);
    if (ev) ev.innerHTML = eventsHTML(G);
    if (btn) btn.innerHTML = G.phase === 'paused' ? ic('play') + '继续' : ic('pause') + '暂停';
  }

  /* ---------------- 本局回放页 ---------------- */
  function viewReplay() {
    var frames = REPLAY && REPLAY.frames ? REPLAY.frames : [];
    if (!frames.length) {
      return topbar('本局回放', '暂无录像', '', true) +
        '<div class="wrap narrow"><section class="panel"><p class="muted">暂无可回放的录像，先完成一局或导入录像 JSON。</p>' +
        '<div class="row wrap"><button class="btn" data-act="replay-import">导入录像 JSON</button>' +
        '<button class="btn" data-nav="">← 回到开始菜单</button></div></section></div>';
    }
    if (replayIdx >= frames.length) replayIdx = frames.length - 1;
    var f = frames[replayIdx];
    var cfg = REPLAY.cfg || {};
    return topbar('本局回放', App.modeName(cfg.mode) + ' · ' + (cfg.grid || 20) + '×' + (cfg.grid || 20), '', true) +
      '<div class="game-main">' +
      '<div class="board-col">' +
      '<div class="statusbar" id="replayStatus">' + replayStatusHTML(f) + '</div>' +
      '<div class="board-wrap" id="boardWrap"><canvas id="board"></canvas></div>' +
      '<div class="replay-bar">' +
      '<div class="rb-row">' +
      '<button class="btn btn-mini" data-replay-act="first">' + ic('skipBack') + '开头</button>' +
      '<button class="btn btn-mini" data-replay-act="prev">' + ic('chevLeft') + '上一帧</button>' +
      '<button class="btn primary" id="btnReplayPlay" data-replay-act="play">' + (replayTimer ? ic('pause') + '暂停' : ic('play') + '播放') + '</button>' +
      '<button class="btn btn-mini" data-replay-act="next">下一帧' + ic('chevRight') + '</button>' +
      '<button class="btn btn-mini" data-replay-act="last">结尾' + ic('skipFwd') + '</button>' +
      '<button class="btn btn-mini" data-replay-act="tail10">终局前 10 拍</button>' +
      seg('replaySpeed', [[0.5, '0.5×'], [1, '1×'], [2, '2×'], [4, '4×']], replaySpeed) +
      '</div>' +
      '<div class="rb-row">' +
      '<input type="range" min="0" max="' + (frames.length - 1) + '" step="1" value="' + replayIdx + '" data-replay-seek>' +
      '<span class="rb-info" id="replayInfo">第 ' + (replayIdx + 1) + ' / ' + frames.length + ' 帧</span>' +
      '</div></div></div>' +
      '<div class="side-col">' +
      '<div class="panel mini-panel"><h2>回放信息</h2><div id="replayHud">' + replayInfoHTML(f, cfg) + '</div></div>' +
      '<div class="panel mini-panel"><h2>录像管理</h2>' +
      '<div class="row wrap"><button class="btn btn-mini" data-act="replay-share">' + ic('image') + '战报图</button>' +
      '<button class="btn btn-mini" data-act="replay-export">导出录像 JSON</button>' +
      '<button class="btn btn-mini" data-act="replay-import">导入录像 JSON</button></div>' +
      '<div class="hint mt">录像仅保留在当前页面会话中，刷新后需重新导出导入。终局帧会在棋盘上高亮致命格并标明原因。支持拖动进度条定位，键盘：空格 播放 / 暂停，← → 单步，Home / End 首尾。</div></div>' +
      '</div></div>' +
      '<div class="wrap narrow" style="padding-top:0"><div class="row wrap">' +
      '<button class="btn" data-nav="">← 回到开始菜单</button></div></div>';
  }
  function replayStatusHTML(f) {
    var b = { lo: f.margin || 0, hi: (Engine.normalizeCfg(REPLAY.cfg).grid) - 1 - (f.margin || 0) };
    var side = b.hi - b.lo + 1;
    var chips = ['回放模式', '第 ' + f.tick + ' 拍', '可玩 ' + side + '×' + side, '得分 ' + f.score];
    if (f.level) chips.push('第 ' + f.level + ' 关');
    var turn = '<span class="chip turn">' + esc(f.phase === 'over' ? '本局结束' : f.phase === 'levelup' ? '过关' : '进行中') + '</span>';
    if (f.phase === 'over') turn += '<span class="chip turn over">' +
      esc(OVER_NAMES[f.overBy] || '本局结束') + '</span>';
    return chips.map(function (c) { return '<span class="chip">' + esc(c) + '</span>'; }).join('') + turn;
  }
  function replayInfoHTML(f, cfg) {
    var pl = f.snakes[0];
    return '<div class="info-rows">' +
      '<div class="irow"><span>模式</span><b>' + App.modeName(cfg.mode) + '</b></div>' +
      '<div class="irow"><span>方格数量</span><b>' + (cfg.grid || 20) + '×' + (cfg.grid || 20) + '</b></div>' +
      '<div class="irow"><span>地形</span><b>' + (App.TERRAIN_NAMES[cfg.terrain] || '自定义') + '</b></div>' +
      '<div class="irow"><span>当前得分</span><b>' + f.score + '</b></div>' +
      (f.phase === 'over'
        ? '<div class="irow"><span>结束原因</span><b style="color:#ffb4a8">' + esc(OVER_NAMES[f.overBy] || '本局结束') + '</b></div>'
        : '') +
      '<div class="irow"><span>你的长度</span><b>' + (pl ? pl.body.length : 0) + '</b></div>' +
      '<div class="irow"><span>连击倍率</span><b>×' + (pl ? pl.multiplier || 1 : 1) + '</b></div>' +
      '<div class="irow"><span>场上苹果</span><b>' + f.apples.length + '</b></div>' +
      '<div class="irow"><span>录像帧数</span><b>' + REPLAY.frames.length + '</b></div>' +
      '</div>';
  }
  function refreshReplayHUD() {
    var frames = REPLAY && REPLAY.frames ? REPLAY.frames : [];
    if (!frames.length) return;
    var f = frames[replayIdx];
    var st = $('replayStatus'), inf = $('replayHud'), rinfo = $('replayInfo'), btn = $('btnReplayPlay'), slider = $('[data-replay-seek]');
    if (st) st.innerHTML = replayStatusHTML(f);
    if (inf) inf.innerHTML = replayInfoHTML(f, REPLAY.cfg || {});
    if (rinfo) rinfo.textContent = '第 ' + (replayIdx + 1) + ' / ' + frames.length + ' 帧';
    if (btn) btn.innerHTML = replayTimer ? ic('pause') + '暂停' : ic('play') + '播放';
    if (slider) slider.value = String(replayIdx);
    drawReplay();
  }
  /* 回放统一操作（按钮与键盘共用） */
  function replayAct(act) {
    var maxIdx = REPLAY && REPLAY.frames ? REPLAY.frames.length - 1 : 0;
    switch (act) {
      case 'play': if (replayTimer) { stopReplay(); refreshReplayHUD(); } else startReplay(); break;
      case 'first': stopReplay(); replayIdx = 0; refreshReplayHUD(); break;
      case 'last': stopReplay(); replayIdx = maxIdx; refreshReplayHUD(); break;
      case 'tail10': stopReplay(); replayIdx = Math.max(0, maxIdx - 10); refreshReplayHUD(); break;
      case 'prev': stopReplay(); replayIdx = Math.max(0, replayIdx - 1); refreshReplayHUD(); break;
      case 'next': stopReplay(); replayIdx = Math.min(maxIdx, replayIdx + 1); refreshReplayHUD(); break;
    }
  }
  function stopReplay() {
    if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
  }
  function startReplay() {
    stopReplay();
    if (!REPLAY || !REPLAY.frames || REPLAY.frames.length < 2) return;
    if (replayIdx >= REPLAY.frames.length - 1) replayIdx = 0;
    replayTimer = setInterval(function () {
      if (!REPLAY || currentView() !== 'replay') { stopReplay(); return; }
      if (replayIdx >= REPLAY.frames.length - 1) { stopReplay(); refreshReplayHUD(); return; }
      replayIdx++;
      refreshReplayHUD();
    }, Math.round(320 / replaySpeed));
    refreshReplayHUD();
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
    var ab = document.querySelector('.actionbar, .replay-bar');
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
        if (e.touches && e.touches.length) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }
      }, { passive: true });
      /* 滑动中途即可转向，并在触发后重新定锚：一次按住可以连续转两次弯 */
      cv.addEventListener('touchmove', function (e) {
        if (!e.touches || !e.touches.length) return;
        var t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return;
        e.preventDefault();
        if (Math.abs(dx) > Math.abs(dy)) setSnakeDir('player', dx > 0 ? 1 : -1, 0);
        else setSnakeDir('player', 0, dy > 0 ? 1 : -1);
        sx = t.clientX; sy = t.clientY;
      }, { passive: false });
      cv.addEventListener('touchend', function (e) {
        var t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        var dx = t.clientX - sx, dy = t.clientY - sy;
        var th = SWIPE_PX[App.S.swipeSens] || SWIPE_PX.normal;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < th) return;
        e.preventDefault();
        if (Math.abs(dx) > Math.abs(dy)) setSnakeDir('player', dx > 0 ? 1 : -1, 0);
        else setSnakeDir('player', 0, dy > 0 ? 1 : -1);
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

  function drawObstacle(ctx, o, cell) {
    var x = o.x * cell + cell * 0.06, y = o.y * cell + cell * 0.06;
    var w = cell * 0.88;
    var g = ctx.createLinearGradient(x, y, x + w, y + w);
    g.addColorStop(0, '#8b97a6');
    g.addColorStop(1, '#4e5966');
    ctx.save();
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(0,0,0,.4)';
    ctx.shadowBlur = cell * 0.14;
    roundRect(ctx, x, y, w, w, cell * 0.18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.14)';
    ctx.lineWidth = 1;
    roundRect(ctx, x + 1, y + 1, w - 2, w - 2, cell * 0.16);
    ctx.stroke();
    ctx.restore();
  }

  function interpPos(cur, prev, alpha) {
    if (!prev || alpha >= 1) return cur;
    var dx = cur.x - prev.x, dy = cur.y - prev.y;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) return cur;   /* 穿墙 / 瞬移不插值 */
    return { x: prev.x + dx * alpha, y: prev.y + dy * alpha };
  }

  function drawSnake(ctx, snake, cell, N, prevSnake, alpha) {
    var body = snake.body;
    var light = (snake.color && snake.color.light) || '#78e396';
    var dark = (snake.color && snake.color.dark) || '#34a853';
    var mult = snake.multiplier || 1;
    if (alpha === undefined) alpha = 1;
    var prevBody = (prevSnake && prevSnake.alive && snake.alive && prevSnake.body && prevSnake.body.length) ? prevSnake.body : null;
    for (var i = body.length - 1; i >= 0; i--) {
      var raw = body[i];
      if (raw.x < 0 || raw.y < 0 || raw.x >= N || raw.y >= N) continue;
      var p = raw;
      if (prevBody) p = interpPos(raw, prevBody[i] || prevBody[prevBody.length - 1], alpha);
      var inset = cell * (i === 0 ? 0.06 : 0.10);
      var x = p.x * cell + inset, y = p.y * cell + inset;
      var w = cell - inset * 2;
      var grad = ctx.createLinearGradient(x, y, x + w, y + w);
      grad.addColorStop(0, mult >= 3 ? '#fff4d0' : light);
      grad.addColorStop(0.28, light);
      grad.addColorStop(1, dark);
      ctx.save();
      ctx.globalAlpha = i === body.length - 1 ? 0.78 : 1;
      ctx.fillStyle = grad;
      ctx.shadowColor = mult >= 2 ? (cssVar('--gold') || '#e0a458') : dark;
      ctx.shadowBlur = cell * (mult >= 2 ? 0.42 : 0.18);
      roundRect(ctx, x, y, w, w, cell * (i === 0 ? 0.28 : 0.24));
      ctx.fill();
      ctx.restore();
      if (i === 0) {
        if (mult >= 2) {
          ctx.save();
          ctx.strokeStyle = cssVar('--gold') || '#e0a458';
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = Math.max(1.5, cell * 0.06);
          roundRect(ctx, x - 1, y - 1, w + 2, w + 2, cell * 0.3);
          ctx.stroke();
          ctx.restore();
        }
        drawEyes(ctx, p, snake.dir || { x: 1, y: 0 }, cell);
        if (snake.shield > 0) {
          var hx = (p.x + 0.5) * cell, hy = (p.y + 0.5) * cell;
          ctx.save();
          ctx.strokeStyle = 'rgba(126,222,255,.95)';
          ctx.lineWidth = Math.max(1.5, cell * 0.07);
          ctx.shadowColor = 'rgba(126,222,255,.8)';
          ctx.shadowBlur = cell * 0.35;
          ctx.beginPath(); ctx.arc(hx, hy, cell * 0.56, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
          if (snake.shield > 1) {
            ctx.save();
            ctx.fillStyle = '#dff7ff';
            ctx.font = '700 ' + Math.max(9, Math.round(cell * 0.34)) + 'px system-ui, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText('×' + snake.shield, hx + cell * 0.42, hy - cell * 0.42);
            ctx.restore();
          }
        }
        if (snake.magnet > 0) {
          var mgx = (p.x + 0.5) * cell, mgy = (p.y + 0.5) * cell;
          var pulse = 0.5 + 0.5 * Math.sin(Date.now() / 160);
          ctx.save();
          ctx.strokeStyle = 'rgba(255,150,150,' + (0.26 + 0.22 * pulse).toFixed(2) + ')';
          ctx.lineWidth = Math.max(1, cell * 0.05);
          if (ctx.setLineDash) ctx.setLineDash([cell * 0.22, cell * 0.2]);
          ctx.beginPath(); ctx.arc(mgx, mgy, cell * (2.0 + 0.08 * pulse), 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
        if (snake.slow > 0) {
          ctx.save();
          ctx.font = Math.max(9, Math.round(cell * 0.4)) + 'px system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('⏳', (p.x + 0.14) * cell, (p.y + 0.12) * cell);
          ctx.restore();
        }
        if (snake.frozen > 0) {
          ctx.save();
          ctx.fillStyle = 'rgba(130,210,245,.55)';
          roundRect(ctx, x, y, w, w, cell * 0.28); ctx.fill();
          ctx.fillStyle = '#eaf8ff';
          ctx.font = '700 ' + Math.round(cell * 0.45) + 'px system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('❄', (p.x + 0.5) * cell, (p.y + 0.5) * cell);
          ctx.restore();
        }
      }
    }
    /* 终局：高亮致命格 + ✕ + 原因小标签；撞墙/出界则在边缘画红条并圈出蛇头 */
    if (!snake.alive && snake.crash) {
      var ccx = snake.crash.x, ccy = snake.crash.y;
      var cpulse = 0.5 + 0.5 * Math.sin(Date.now() / 170);
      var shortMap = { wall: '撞墙', obstacle: '撞障碍', self: '撞自己', opponent: '撞对方', head: '双蛇对撞' };
      var clabel = shortMap[snake.crashBy] || '';
      var ltx, lty;
      if (ccx >= 0 && ccy >= 0 && ccx < N && ccy < N) {
        var cpad = Math.max(1, cell * 0.03), crad = Math.max(3, cell * 0.18);
        ctx.save();
        ctx.fillStyle = 'rgba(229,83,75,' + (0.18 + 0.18 * cpulse).toFixed(2) + ')';
        roundRect(ctx, ccx * cell + cpad, ccy * cell + cpad, cell - cpad * 2, cell - cpad * 2, crad);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,120,110,' + (0.78 + 0.22 * cpulse).toFixed(2) + ')';
        ctx.lineWidth = Math.max(1.5, cell * 0.085);
        ctx.lineCap = 'round';
        roundRect(ctx, ccx * cell + cpad, ccy * cell + cpad, cell - cpad * 2, cell - cpad * 2, crad);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ccx * cell + cell * 0.3, ccy * cell + cell * 0.3); ctx.lineTo(ccx * cell + cell * 0.7, ccy * cell + cell * 0.7);
        ctx.moveTo(ccx * cell + cell * 0.7, ccy * cell + cell * 0.3); ctx.lineTo(ccx * cell + cell * 0.3, ccy * cell + cell * 0.7);
        ctx.stroke();
        ctx.restore();
        ltx = ccx; lty = ccy;
      } else if (snake.body && snake.body[0]) {
        var chx = snake.body[0].x, chy = snake.body[0].y;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,120,110,' + (0.78 + 0.22 * cpulse).toFixed(2) + ')';
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(2.5, cell * 0.16);
        ctx.beginPath();
        if (ccx < 0) { ctx.moveTo(2, (chy + 0.15) * cell); ctx.lineTo(2, (chy + 0.85) * cell); }
        else if (ccx >= N) { ctx.moveTo(N * cell - 2, (chy + 0.15) * cell); ctx.lineTo(N * cell - 2, (chy + 0.85) * cell); }
        else if (ccy < 0) { ctx.moveTo((chx + 0.15) * cell, 2); ctx.lineTo((chx + 0.85) * cell, 2); }
        else { ctx.moveTo((chx + 0.15) * cell, N * cell - 2); ctx.lineTo((chx + 0.85) * cell, N * cell - 2); }
        ctx.stroke();
        ctx.lineWidth = Math.max(1.6, cell * 0.08);
        ctx.beginPath(); ctx.arc((chx + 0.5) * cell, (chy + 0.5) * cell, cell * 0.56, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        ltx = chx; lty = chy;
      }
      if (clabel && ltx !== undefined) {
        ctx.save();
        ctx.font = '700 ' + Math.max(10, Math.round(cell * 0.44)) + 'px system-ui, "Microsoft YaHei", sans-serif';
        var ctw = ctx.measureText(clabel).width + 12, cth = Math.max(16, cell * 0.62);
        var cbx = (ltx + 0.5) * cell - ctw / 2, cby = lty * cell - cth - 4;
        if (cby < 2) cby = (lty + 1) * cell + 4;
        cbx = Math.max(2, Math.min(N * cell - ctw - 2, cbx));
        ctx.fillStyle = 'rgba(190,52,46,.92)';
        roundRect(ctx, cbx, cby, ctw, cth, cth / 2); ctx.fill();
        ctx.fillStyle = '#fff3f1';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(clabel, cbx + ctw / 2, cby + cth / 2 + 0.5);
        ctx.restore();
      }
    }
  }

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

  function drawApple(ctx, a, cell, scale) {
    var k = (scale === undefined || scale === null) ? 1 : scale;
    var cx = (a.x + 0.5) * cell, cy = (a.y + 0.55) * cell;
    var r = cell * 0.32 * k;
    var kind = a.kind || 'normal';
    var c0 = '#ff8b7a', c1 = '#e5534b', c2 = '#a82824', glow = 'rgba(229,83,75,.55)';
    if (kind === 'gold') { c0 = '#ffe49c'; c1 = '#e0ae4e'; c2 = '#a87824'; glow = 'rgba(224,174,78,.65)'; }
    else if (kind === 'ice') { c0 = '#d4f4ff'; c1 = '#74c6e8'; c2 = '#3b86ad'; glow = 'rgba(116,198,232,.6)'; }
    else if (kind === 'shrink') { c0 = '#e0c4f5'; c1 = '#a982d0'; c2 = '#6d4e96'; glow = 'rgba(169,130,208,.6)'; }
    else if (kind === 'shield') { c0 = '#e2f8ff'; c1 = '#5cc4ec'; c2 = '#2b7fa8'; glow = 'rgba(92,196,236,.65)'; }
    else if (kind === 'slow') { c0 = '#dcffec'; c1 = '#4fc08d'; c2 = '#24785a'; glow = 'rgba(79,192,141,.65)'; }
    else if (kind === 'magnet') { c0 = '#ffe1d8'; c1 = '#e8846c'; c2 = '#a04430'; glow = 'rgba(232,132,108,.65)'; }
    else if (kind === 'double') { c0 = '#fff3c4'; c1 = '#f2c14e'; c2 = '#b07a1e'; glow = 'rgba(242,193,78,.7)'; }
    else if (kind === 'freeze') { c0 = '#e6fbff'; c1 = '#8fd8f2'; c2 = '#3d7ea3'; glow = 'rgba(143,216,242,.65)'; }
    ctx.save();
    ctx.shadowColor = glow;
    ctx.shadowBlur = cell * 0.3;
    var g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r * 1.1);
    g.addColorStop(0, c0); g.addColorStop(0.5, c1); g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (kind === 'normal') {
      ctx.strokeStyle = '#7a4a24';
      ctx.lineWidth = Math.max(1, cell * 0.05);
      ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.85); ctx.lineTo(cx + cell * 0.05, cy - r * 1.3); ctx.stroke();
      ctx.fillStyle = '#6fd07a';
      ctx.beginPath();
      ctx.ellipse(cx + cell * 0.14, cy - r * 1.18, cell * 0.11, cell * 0.055, -0.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.font = '700 ' + Math.max(9, Math.round(cell * 0.42)) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(kind === 'gold' ? '★' : kind === 'ice' ? '❄' : kind === 'shrink' ? '−' :
        kind === 'shield' ? '🛡' : kind === 'slow' ? '⏳' : kind === 'magnet' ? '🧲' :
        kind === 'double' ? '×2' : '✳', cx, cy + cell * 0.02);
      ctx.restore();
    }
  }

  function easeBack(t) {
    var c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function drawSnapshot(snap, N, alpha, prevSnap, fx) {
    var cv = $('board');
    if (!cv || !cv.getContext || !snap) return;
    if (alpha === undefined || alpha === null) alpha = 1;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var size = bSize, cell = size / N;
    var b = { lo: snap.margin || 0, hi: N - 1 - (snap.margin || 0) };

    ctx.setTransform(bDpr, 0, 0, bDpr, 0, 0);
    var bg = ctx.createLinearGradient(0, 0, size, size);
    bg.addColorStop(0, cssVar('--board-a') || '#121e1c');
    bg.addColorStop(1, cssVar('--board-b') || '#0d1518');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    if (App.S.showGrid) {
      ctx.strokeStyle = cssVar('--grid-line') || 'rgba(126,170,148,.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var i = 1; i < N; i++) {
        var p = Math.round(i * cell) + 0.5;
        ctx.moveTo(p, 0); ctx.lineTo(p, size);
        ctx.moveTo(0, p); ctx.lineTo(size, p);
      }
      ctx.stroke();
    }

    if (b.lo > 0) {
      ctx.fillStyle = 'rgba(6,9,13,.62)';
      var inner = (b.hi - b.lo + 1) * cell, off = b.lo * cell;
      ctx.fillRect(0, 0, size, off);
      ctx.fillRect(0, off + inner, size, size - off - inner);
      ctx.fillRect(0, off, off, inner);
      ctx.fillRect(off + inner, off, size - off - inner, inner);
      ctx.save();
      ctx.strokeStyle = cssVar('--gold') || '#e0a458';
      ctx.globalAlpha = 0.7; ctx.lineWidth = 2;
      ctx.strokeRect(off + 1, off + 1, inner - 2, inner - 2);
      ctx.restore();
    }

    ctx.strokeStyle = cssVar('--board-edge') || 'rgba(126,170,148,.24)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, size - 1.5, size - 1.5);

    (snap.obstacles || []).forEach(function (o) { drawObstacle(ctx, o, cell); });
    (snap.apples || []).forEach(function (a) {
      var sc = 1;
      if (fx && fx.appleBirth) {
        var bt = fx.appleBirth[a.x + ',' + a.y];
        if (bt) {
          var age = fx.now - bt;
          if (age >= 0 && age < 170) sc = 0.4 + 0.6 * easeBack(age / 170);
        }
      }
      drawApple(ctx, a, cell, sc);
    });
    var prevMap = Object.create(null);
    var canInterp = !!(prevSnap && prevSnap.phase === 'playing' && snap.phase === 'playing' &&
      snap.tick === prevSnap.tick + 1 && prevSnap.snakes);
    if (canInterp) prevSnap.snakes.forEach(function (s) { prevMap[s.id] = s; });
    (snap.snakes || []).forEach(function (s) {
      drawSnake(ctx, s, cell, N, canInterp ? prevMap[s.id] : null, canInterp ? alpha : 1);
    });

    if (snap.phase === 'paused' || snap.phase === 'over' || snap.phase === 'levelup') {
      ctx.fillStyle = 'rgba(8,12,16,.45)';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#e6edf3';
      ctx.font = '700 ' + Math.max(16, Math.round(size * 0.055)) + 'px system-ui, "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(snap.phase === 'paused' ? '已暂停' : snap.phase === 'levelup' ? '过关' : '本局结束', size / 2, size / 2);
    }
  }

  function draw() {
    var G = Engine.state();
    if (!G) return;
    curSnap = Engine.snapshot();
    prevSnap = null;
    drawSnapshot(curSnap, G.cfg.grid, 1, null, null);
    drawFx(G.cfg.grid);
  }
  function drawReplay() {
    if (!REPLAY || !REPLAY.frames || !REPLAY.frames.length) return;
    var N = Engine.normalizeCfg(REPLAY.cfg).grid;
    drawSnapshot(REPLAY.frames[replayIdx], N);
  }

  /* 实时渲染：记录苹果出生时间做弹出动画，并画吃掉苹果的扩散圈 */
  function drawLive(alpha) {
    var G = Engine.state();
    if (!G) return;
    if (!curSnap) curSnap = Engine.snapshot();
    var now = nowMs(), aliveKeys = Object.create(null);
    (curSnap.apples || []).forEach(function (a) {
      var k = a.x + ',' + a.y;
      aliveKeys[k] = true;
      if (!appleBirth[k]) appleBirth[k] = now;
    });
    Object.keys(appleBirth).forEach(function (k) { if (!aliveKeys[k]) delete appleBirth[k]; });
    if (eatBursts.length) eatBursts = eatBursts.filter(function (b) { return now - b.t < 320; });
    drawSnapshot(curSnap, G.cfg.grid, alpha, prevSnap, { appleBirth: appleBirth, now: now });
    drawFx(G.cfg.grid);
  }
  function drawFx(N) {
    if (!eatBursts.length) return;
    var cv = $('board');
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var cell = bSize / N, now = nowMs();
    ctx.setTransform(bDpr, 0, 0, bDpr, 0, 0);
    eatBursts.forEach(function (b) {
      var t = (now - b.t) / 300;
      if (t < 0 || t >= 1) return;
      var cx = (b.x + 0.5) * cell, cy = (b.y + 0.5) * cell;
      var col = b.kind === 'gold' ? '255,228,156' : b.kind === 'ice' ? '132,206,240'
        : b.kind === 'shrink' ? '176,150,212' : b.kind === 'shield' ? '126,222,255'
        : b.kind === 'slow' ? '110,214,164' : b.kind === 'magnet' ? '244,150,124'
        : b.kind === 'double' ? '242,193,78' : b.kind === 'freeze' ? '160,225,250' : '255,150,130';
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = 'rgba(' + col + ',.9)';
      ctx.lineWidth = Math.max(1.5, cell * (0.12 - 0.06 * t));
      ctx.beginPath();
      ctx.arc(cx, cy, cell * (0.28 + 0.5 * t), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });
  }

  /* ---------------- 游戏循环与操作（rAF 平滑插值 + 转向预输入） ---------------- */
  var rafId = null, loopOn = false, lastStepAt = 0, stepMsCur = 140;
  var curSnap = null, prevSnap = null;
  var appleBirth = Object.create(null), eatBursts = [];
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function stepInterval(G) {
    var base = SPEED_MS[G.cfg.speed] || 140;
    if (G.slowUntil && Date.now() < G.slowUntil) base = Math.round(base * 1.65);
    return base;
  }
  function stopLoop() {
    loopOn = false;
    if (rafId) { if (window.cancelAnimationFrame) cancelAnimationFrame(rafId); rafId = null; }
    if (loopTimer) { clearInterval(loopTimer); loopTimer = null; }
  }
  function startLoop() {
    stopLoop();
    var G = Engine.state();
    if (!G || G.phase !== 'playing' || currentView() !== 'game') return;
    curSnap = Engine.snapshot();
    prevSnap = null;
    appleBirth = Object.create(null);
    eatBursts = [];
    lastStepAt = nowMs();
    stepMsCur = stepInterval(G);
    loopOn = true;
    if (window.requestAnimationFrame) rafId = requestAnimationFrame(frame);
    else loopTimer = setInterval(function () {
      if (!loopOn) return;
      var ok = doStep();
      drawLive(1);
      if (!ok) stopLoop();
    }, stepMsCur);
  }
  function frame(ts) {
    if (!loopOn) return;
    var G = Engine.state();
    if (!G || G.phase !== 'playing' || currentView() !== 'game') { stopLoop(); return; }
    if (typeof ts !== 'number') ts = nowMs();
    stepMsCur = stepInterval(G);
    var guard = 0;
    while (guard < 2 && ts - lastStepAt >= stepMsCur) {
      lastStepAt += stepMsCur;
      guard++;
      var ok = doStep();
      var G2 = Engine.state();
      if (!ok || !G2 || G2.phase !== 'playing') { drawLive(1); return; }
      stepMsCur = stepInterval(G2);
    }
    if (ts - lastStepAt > stepMsCur) lastStepAt = ts;   /* 切后台回来不追拍 */
    var alpha = Math.max(0, Math.min(1, (ts - lastStepAt) / stepMsCur));
    drawLive(alpha);
    rafId = requestAnimationFrame(frame);
  }
  function doStep() {
    var G = Engine.state();
    if (!G || G.phase !== 'playing' || currentView() !== 'game') { stopLoop(); return false; }
    var aiS = Engine.snakeById('ai');
    if (aiS && aiS.alive) {
      var d = AI.chooseDir(G, aiS, G.cfg.difficulty, G.cfg.aiStyle);
      if (d) Engine.setDir('ai', d.x, d.y);
    }
    var before = curSnap || Engine.snapshot();
    var ev = Engine.step();
    prevSnap = before;
    curSnap = Engine.snapshot();
    /* 被吃掉的苹果留下扩散圈 */
    if (ev && ev.eaten && before.apples) {
      var left = Object.create(null);
      curSnap.apples.forEach(function (a) { left[a.x + ',' + a.y] = true; });
      before.apples.forEach(function (a) {
        if (!left[a.x + ',' + a.y]) eatBursts.push({ x: a.x, y: a.y, kind: a.kind || 'normal', t: nowMs() });
      });
    }
    var comboNow = !!(G.cfg.combo && Engine.snakeById('player') && Engine.snakeById('player').multiplier >= 2);
    if (ev && ev.eaten) {
      if (ev.item) { if (App.S.soundEat) beep(880, 0.09, 'triangle', 0.05); }
      else if (comboNow) { if (App.S.soundCombo) beep(820, 0.06, 'triangle', 0.045); else if (App.S.soundEat) beep(700, 0.06, 'triangle', 0.045); }
      else if (App.S.soundEat) beep(700, 0.06, 'triangle', 0.045);
      if (comboNow && App.S.soundCombo) setTimeout(function () { beep(980, 0.05, 'triangle', 0.03); }, 55);
      buzz(10);
    }
    if (ev && ev.deaths && ev.deaths.length) { if (App.S.soundEnd) beep(220, 0.2, 'sawtooth', 0.045); buzz(35); }
    var unlocked = App.checkAchievements(G);
    if (unlocked.length) toast('解锁成就：' + unlocked.map(function (a) { return a.name; }).join('、'));
    refreshHUD(G);
    if (G.phase === 'levelup') { stopLoop(); winJingle(); if (!modalOpen()) levelUpModal(); return false; }
    if (G.phase === 'over') { stopLoop(); if (!modalOpen()) endOfGame(); return false; }
    return true;
  }

  function setSnakeDir(id, dx, dy) {
    var G = Engine.state();
    if (!G || G.phase !== 'playing' || currentView() !== 'game') return;
    if (Engine.setDir(id, dx, dy)) beep(460, 0.03, 'square', 0.018);
  }

  function togglePause() {
    var G = Engine.state();
    if (!G || G.phase === 'over' || G.phase === 'levelup') return;
    if (G.phase === 'playing') { Engine.setPhase('paused'); stopLoop(); beep(330, 0.07, 'triangle', 0.04); }
    else { Engine.setPhase('playing'); startLoop(); beep(560, 0.07, 'triangle', 0.04); }
    render();
  }

  /* ---------------- 过关 / 终局结算 ---------------- */
  function levelUpModal() {
    var G = Engine.state();
    if (!G || G.phase !== 'levelup' || modalOpen()) return;
    var lastStar = G.stars && G.stars.length ? G.stars[G.stars.length - 1].stars : Engine.evalLevelStars(G);
    var starsHTML = '<div class="stars-row" id="levelStars" data-stars="' + lastStar + '">' +
      [1, 2, 3].map(function (n) { return ic('star', n <= lastStar ? 'lit' : 'dim'); }).join('') +
      '<span class="hint">本关评价 ' + lastStar + ' / 3 星</span></div>';
    var body = '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">' +
      stat('第 ' + G.level + ' 关', '已通过') +
      stat(fmt(App.currentScore(G)), '累计得分', 'gold-t') +
      stat(fmt(G.levelTarget + G.cfg.challenge.target), '下关目标') +
      '</div>' + starsHTML +
      '<p class="hint mt">下一关将重置场地与蛇身' +
      (G.cfg.challenge.timeLimit ? '，限时 ' + G.cfg.challenge.timeLimit + ' 秒' : '') +
      '；速度提升一档' + (G.level + 1 >= 11 ? '，并启用第 ' + (G.level + 1) + ' 关专属障碍布局' : '') +
      '。' + (G.level + 1 >= Engine.MAX_LEVEL ? '通过第 ' + Engine.MAX_LEVEL + ' 关即全部通关。' : '') + '</p>';
    showModal('过关', body, [
      { label: '进入下一关', cls: 'primary', fn: function () { Engine.nextLevel(); render(); } },
      { label: '结束挑战', cls: 'ghost', fn: function () { Engine.end('resign'); render(); } }
    ]);
  }

  function endOfGame() {
    var G = Engine.state();
    if (!G || G.phase !== 'over') return;
    var unlocked = [];
    if (!G.recorded) {
      G.recorded = true;
      App.recordGame(G);
      unlocked = App.checkAchievements(G);
      REPLAY = Engine.replayData();
      replayIdx = Math.max(0, (REPLAY.frames.length || 1) - 1);
      var won = (G.cfg.mode === 'ai' && G.winner === 'player') ||
        (G.cfg.mode === 'pvp' && !!G.winner) || (G.cfg.mode === 'challenge' && G.overBy !== 'resign') ||
        (G.cfg.mode === 'sprint' && G.overBy !== 'resign') ||
        ((G.cfg.mode === 'solo' || G.cfg.mode === 'daily') && G.overBy !== 'resign');
      if (won) winJingle(); else loseTone();
    }
    if (modalOpen()) return;
    var pl = Engine.snakeById('player');
    var opp = Engine.snakeById('ai') || Engine.snakeById('player2');
    var title, body;
    if (G.cfg.mode === 'ai') {
      title = G.winner === 'player' ? '你赢了' : G.winner === 'ai' ? 'AI 获胜' : '平局';
    } else if (G.cfg.mode === 'pvp') {
      title = G.winner === 'player1' ? '玩家1 获胜' : G.winner === 'player2' ? '玩家2 获胜' : '平局';
    } else if (G.cfg.mode === 'challenge') {
      title = G.overBy === 'clear' ? '全部通关 · ' + Engine.MAX_LEVEL + ' 关达成'
        : '挑战结束 · 到达第 ' + G.level + ' 关';
    } else if (G.cfg.mode === 'daily') {
      title = '今日挑战 · ' + fmt(App.currentScore(G)) + ' 分';
    } else if (G.cfg.mode === 'sprint') {
      title = '冲刺结束 · ' + fmt(App.currentScore(G)) + ' 分';
    } else title = '本局结束';

    var mid = G.cfg.mode === 'challenge'
      ? stat('第 ' + G.level + ' 关', '到达关卡')
      : G.cfg.mode === 'daily' ? stat(fmt(App.dailyBest()), '今日最佳', 'gold-t')
        : G.cfg.mode === 'sprint' ? stat(fmt(App.stats.sprintBest || 0), '冲刺最佳', 'gold-t')
        : opp ? stat(opp.score, opp.name + ' 得分') : stat('单人', '模式');
    body = '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">' +
      stat(fmt(App.currentScore(G)), G.cfg.mode === 'challenge' ? '累计得分' : '你的得分', 'gold-t') +
      stat(pl ? pl.body.length : 0, '最终长度') + mid + '</div>' +
      '<p class="hint mt">结束原因：' + esc(OVER_NAMES[G.overBy] || G.overBy) +
      (G.cfg.mode === 'daily'
        ? '，成绩已记入「今日最佳」；今日挑战可重复开打（同一张图、同一苹果序列）。</p>'
        : G.cfg.mode === 'sprint'
          ? '，成绩已记入 60 秒冲刺战绩与对应最高分榜。</p>'
          : G.cfg.mode === 'challenge'
            ? '，本局通过 ' + (G.stars ? G.stars.length : 0) + ' 关、获得 ' + Engine.totalStars(G) + ' 星（满分 ' + (Engine.MAX_LEVEL * 3) + ' 星）。</p>'
            : '，成绩已记入本地战绩与最高分榜。</p>') +
      (unlocked.length ? '<p class="hint">新解锁成就：' +
        unlocked.map(function (a) { return esc(a.name); }).join('、') + '</p>' : '');

    showModal(title, body, [
      { label: '再来一局', cls: 'primary', fn: restartGame },
      { label: '战报图', cls: 'good', fn: shareCardModal },
      { label: '观看回放', cls: 'good', fn: function () { nav('replay'); } },
      { label: '回首页', cls: 'ghost', fn: function () { nav(''); } }
    ]);
  }

  /* ---------------- 本局战报图（Canvas → PNG，可保存 / 复制） ---------------- */
  var shareDataUrl = null, shareFileName = '';
  function tint(hex, a) {
    var h = String(hex || '').trim();
    if (h[0] === '#') {
      h = h.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      var n = parseInt(h, 16);
      if (!isNaN(n)) return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
    }
    return 'rgba(255,255,255,' + a + ')';
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function liveShareSrc() {
    var G = Engine.state();
    if (!G || G.phase !== 'over') return null;
    return { cfg: G.cfg, snap: Engine.snapshot(), score: App.currentScore(G), overBy: G.overBy, level: G.level, tick: G.tick };
  }
  function replayShareSrc() {
    if (!REPLAY || !REPLAY.frames || !REPLAY.frames.length) return null;
    var cfg = Engine.normalizeCfg(REPLAY.cfg);
    var f = REPLAY.frames[REPLAY.frames.length - 1];
    return {
      cfg: cfg, snap: f, score: typeof f.score === 'number' ? f.score : 0,
      overBy: f.overBy || null, level: f.level || 1, tick: f.tick || 0
    };
  }
  function buildShareCard(src) {
    if (!src || !src.cfg || !src.snap) return null;
    var cfg = src.cfg, snap = src.snap, score = src.score || 0, overBy = src.overBy || null;
    var level = src.level || 1, tick = src.tick || 0;
    var cv = document.createElement('canvas');
    cv.width = 720; cv.height = 1000;
    var ctx = cv.getContext && cv.getContext('2d');
    if (!ctx) return null;
    var W = 720;
    var gold = cssVar('--gold') || '#e0a458';
    var goldHi = cssVar('--gold-hi') || '#efb978';
    var goldDeep = cssVar('--gold-deep') || '#6b5424';
    var text = cssVar('--text') || '#e6edf3';
    var dim = cssVar('--dim') || '#8b96a5';
    var bg0 = cssVar('--board-a') || '#121e1c';
    var bg1 = cssVar('--bg') || '#0e1116';
    var light = (cfg.playerColor && cfg.playerColor.light) || '#78e396';
    var pl = (snap.snakes && snap.snakes[0]) || null;
    var opp = null;
    (snap.snakes || []).forEach(function (s) { if (s.id === 'ai' || s.id === 'player2') opp = s; });

    /* 背景 + 三处柔光光晕 */
    var bg = ctx.createLinearGradient(0, 0, W, 1000);
    bg.addColorStop(0, bg0); bg.addColorStop(1, bg1);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, 1000);
    function blob(x, y, r, color) {
      var rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, color); rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    blob(110, 60, 340, tint(gold, 0.16));
    blob(640, 240, 300, tint(light, 0.12));
    blob(360, 990, 380, tint('#6fa3d9', 0.10));

    /* 顶部：标志 + 标题 + 日期 */
    var lx = 48, ly = 44, ls = 62;
    var lgd = ctx.createLinearGradient(lx, ly, lx + ls, ly + ls);
    lgd.addColorStop(0, goldHi); lgd.addColorStop(0.65, gold); lgd.addColorStop(1, goldDeep);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
    ctx.fillStyle = lgd; roundRect(ctx, lx, ly, ls, ls, 15); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#102016';
    ctx.beginPath(); ctx.arc(lx + ls * 0.66, ly + ls * 0.35, ls * 0.085, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(lx + ls * 0.31, ly + ls * 0.35, ls * 0.085, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = text; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = '700 34px system-ui, "Microsoft YaHei", sans-serif';
    ctx.fillText('贪吃蛇 · 本局战报', lx + ls + 18, ly + 30);
    ctx.fillStyle = dim; ctx.font = '18px system-ui, "Microsoft YaHei", sans-serif';
    ctx.fillText(todayStr() + ' · ' + VERSION + ' · 小严23', lx + ls + 18, ly + 56);

    /* 模式胶囊 + 参数行 */
    var modeTxt = App.modeName(cfg.mode);
    ctx.font = '700 19px system-ui, "Microsoft YaHei", sans-serif';
    var pw = ctx.measureText(modeTxt).width + 34;
    ctx.save();
    ctx.fillStyle = tint(gold, 0.16);
    ctx.strokeStyle = tint(gold, 0.55); ctx.lineWidth = 1.5;
    roundRect(ctx, 48, 134, pw, 36, 18);
    ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = goldHi;
    ctx.fillText(modeTxt, 65, 158);

    var params = [cfg.grid + '×' + cfg.grid + ' 方格', '速度 ' + (SPEED_NAMES[cfg.speed] || '中')];
    if (cfg.difficulty && cfg.mode === 'ai') params.push('AI ' + (DIFF_NAMES[cfg.difficulty] || '普通'));
    params.push('地形 ' + (App.TERRAIN_NAMES[cfg.terrain] || '自定义'));
    params.push('道具' + (cfg.items ? '开' : '关'));
    if (cfg.wrapWall) params.push('穿墙');
    if (cfg.combo) params.push('连击');
    ctx.fillStyle = dim; ctx.font = '17px system-ui, "Microsoft YaHei", sans-serif';
    ctx.fillText(params.join(' · '), 48, 200);

    /* 得分主区 */
    ctx.font = '17px system-ui, "Microsoft YaHei", sans-serif';
    ctx.fillStyle = dim;
    ctx.fillText(cfg.mode === 'challenge' ? '累计得分' : '本局得分', 48, 244);
    var sgrad = ctx.createLinearGradient(48, 270, 48, 348);
    sgrad.addColorStop(0, goldHi); sgrad.addColorStop(1, gold);
    ctx.fillStyle = sgrad;
    ctx.font = '800 104px system-ui, "Microsoft YaHei", sans-serif';
    ctx.fillText(fmt(score), 48, 344);

    /* 右侧摘要 */
    ctx.textAlign = 'right';
    ctx.fillStyle = dim; ctx.font = '17px system-ui, "Microsoft YaHei", sans-serif';
    var rlabel, rval;
    if (cfg.mode === 'challenge') { rlabel = '到达关卡'; rval = '第 ' + level + ' 关'; }
    else if (opp) { rlabel = opp.name + ' 得分'; rval = opp.score + ' 分'; }
    else { rlabel = '结束原因'; rval = OVER_NAMES[overBy] || '本局结束'; }
    ctx.fillText(rlabel, 672, 296);
    ctx.fillStyle = text; ctx.font = '700 30px system-ui, "Microsoft YaHei", sans-serif';
    ctx.fillText(rval, 672, 336);
    ctx.fillStyle = dim; ctx.font = '16px system-ui, "Microsoft YaHei", sans-serif';
    var third;
    if (rlabel === '结束原因') {
      third = '蛇色 · ' + ((cfg.playerColor && cfg.playerColor.name) || '自定义');
    } else third = '结束原因：' + (OVER_NAMES[overBy] || overBy || '本局结束');
    ctx.fillText(third, 672, 372);

    /* 四格数据卡 */
    var stats = [
      [String(pl && pl.body ? pl.body.length : 0), '最终长度'],
      [String(pl ? pl.apples || 0 : 0), '吃到苹果'],
      ['×' + (pl ? pl.multiplier || 1 : 1), '最高连击'],
      [cfg.mode === 'challenge' ? String(level) : String(tick), cfg.mode === 'challenge' ? '到达关卡' : '移动步数']
    ];
    var gap = 14, cw = (W - 96 - gap * 3) / 4, cy = 398, chh = 92;
    stats.forEach(function (st, i) {
      var x = 48 + i * (cw + gap);
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,.055)';
      ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 1;
      roundRect(ctx, x, cy, cw, chh, 14); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.fillStyle = text; ctx.font = '800 30px system-ui, "Microsoft YaHei", sans-serif';
      ctx.fillText(st[0], x + cw / 2, cy + 44);
      ctx.fillStyle = dim; ctx.font = '15px system-ui, "Microsoft YaHei", sans-serif';
      ctx.fillText(st[1], x + cw / 2, cy + 72);
    });

    /* 棋盘缩略图 */
    var N = cfg.grid;
    var bsz = 420, bx = (W - bsz) / 2, by = 516;
    ctx.save();
    roundRect(ctx, bx, by, bsz, bsz, 20); ctx.clip();
    var bgg = ctx.createLinearGradient(bx, by, bx + bsz, by + bsz);
    bgg.addColorStop(0, cssVar('--board-a') || '#121e1c');
    bgg.addColorStop(1, cssVar('--board-b') || '#0d1518');
    ctx.fillStyle = bgg; ctx.fillRect(bx, by, bsz, bsz);
    ctx.translate(bx, by);
    var cell = bsz / N;
    if (App.S.showGrid) {
      ctx.strokeStyle = cssVar('--grid-line') || 'rgba(126,170,148,.12)';
      ctx.lineWidth = 1; ctx.beginPath();
      for (var gi = 1; gi < N; gi++) {
        var gp = Math.round(gi * cell) + 0.5;
        ctx.moveTo(gp, 0); ctx.lineTo(gp, bsz);
        ctx.moveTo(0, gp); ctx.lineTo(bsz, gp);
      }
      ctx.stroke();
    }
    (snap.obstacles || []).forEach(function (o) { drawObstacle(ctx, o, cell); });
    (snap.apples || []).forEach(function (a) { drawApple(ctx, a, cell, 1); });
    (snap.snakes || []).forEach(function (s) { drawSnake(ctx, s, cell, N, null, 1); });
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = tint(gold, 0.45); ctx.lineWidth = 2;
    roundRect(ctx, bx + 1, by + 1, bsz - 2, bsz - 2, 19); ctx.stroke();
    ctx.restore();

    /* 页脚 */
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = dim; ctx.font = '17px system-ui, "Microsoft YaHei", sans-serif';
    ctx.fillText('小严23 · 贪吃蛇 ' + VERSION + ' · https://xiaoyan23.github.io/snake/', W / 2, 976);
    return cv;
  }
  function shareCardModal(src) {
    if (!src || !src.cfg) src = liveShareSrc();
    if (!src) return;
    var cv = null;
    try { cv = buildShareCard(src); } catch (e) { cv = null; }
    if (!cv) { toast('当前环境不支持生成战报图'); return; }
    try { shareDataUrl = cv.toDataURL('image/png'); } catch (e) { shareDataUrl = null; }
    if (!shareDataUrl) { toast('战报图生成失败，请重试'); return; }
    var d = new Date();
    shareFileName = '贪吃蛇-战报-' + todayStr() + '-' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2) + '.png';
    showModal('本局战报', '<p class="hint">长按图片可保存，也可以点下方按钮保存或直接复制到剪贴板。</p>' +
      '<div class="share-wrap"><img class="share-img" id="shareImg" alt="贪吃蛇战报" src="' + shareDataUrl + '"></div>', [
      { label: '保存 PNG', cls: 'primary', fn: saveShareImage },
      { label: '复制图片', cls: 'good', fn: copyShareImage },
      { label: '关闭', cls: 'ghost', fn: function () {} }
    ]);
  }
  function saveShareImage() {
    if (!shareDataUrl) return;
    try {
      var a = document.createElement('a');
      a.href = shareDataUrl;
      a.download = shareFileName || 'snake-report.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast('已开始下载战报图');
    } catch (e) { toast('保存失败：' + e.message); }
  }
  function copyShareImage() {
    if (!shareDataUrl) return;
    try {
      if (!navigator.clipboard || !window.ClipboardItem) { toast('当前浏览器不支持复制图片，请点「保存 PNG」'); return; }
      var parts = shareDataUrl.split(','), bin = atob(parts[1]), len = bin.length, buf = new Uint8Array(len);
      for (var i = 0; i < len; i++) buf[i] = bin.charCodeAt(i);
      var blob = new Blob([buf], { type: 'image/png' });
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(function () {
        toast('战报图已复制到剪贴板');
      }, function () { toast('复制失败，请点「保存 PNG」'); });
    } catch (e) { toast('复制失败，请点「保存 PNG」'); }
  }

  /* ---------------- 开局 / 重开 ---------------- */
  function gameCfgFromSettings() {
    var S = App.S, c = App.resolveColors();
    return {
      mode: S.mode, grid: S.grid, appleChance: S.appleChance,
      difficulty: S.difficulty, aiStyle: S.aiStyle, speed: S.speed, wrapWall: S.wrapWall,
      items: S.items, combo: S.combo, terrain: S.terrain,
      customObstacles: S.customObstacles,
      playerColor: c.playerColor, opponentColor: c.opponentColor,
      challenge: {
        target: S.challengeTarget, shrinkEvery: S.challengeShrinkEvery,
        shrinkStep: S.challengeShrinkStep, timeLimit: S.challengeTime
      }
    };
  }
  function startGame() {
    stopLoop();
    if (modalOpen()) closeModal();
    Engine.newGame(gameCfgFromSettings());
    if (currentView() !== 'game') nav('game');
    else render();
  }
  function startDaily() {
    stopLoop();
    if (modalOpen()) closeModal();
    Engine.newGame(App.dailyConfig());
    if (currentView() !== 'game') nav('game');
    else render();
  }
  function restartGame() {
    var G = Engine.state();
    stopLoop();
    if (modalOpen()) closeModal();
    Engine.newGame(G && G.cfg ? G.cfg : gameCfgFromSettings());
    if (currentView() !== 'game') nav('game');
    else render();
  }

  /* ---------------- 交互分发 ---------------- */
  function handleClick(e) {
    var navEl = e.target.closest('[data-nav]');
    if (navEl) { if (navEl.tagName === 'A') e.preventDefault(); nav(navEl.getAttribute('data-nav')); return; }

    var modeEl = e.target.closest('[data-mode]');
    if (modeEl) {
      var m = modeEl.getAttribute('data-mode');
      if (m === 'challenge') { nav('challenge'); return; }
      App.S.mode = m; App.saveSet();
      beep(600, 0.05, 'square', 0.03);
      render();
      return;
    }

    var swEl = e.target.closest('[data-swatch]');
    if (swEl) {
      var sk = swEl.getAttribute('data-swatch'), sv = swEl.getAttribute('data-val');
      App.S[sk] = sv;
      if (sk === 'theme') App.applyTheme();
      App.saveSet();
      beep(600, 0.05, 'square', 0.03);
      render();
      return;
    }

    var obsEl = e.target.closest('[data-obs]');
    if (obsEl) {
      var parts = obsEl.getAttribute('data-obs').split(',');
      var ox = Number(parts[0]), oy = Number(parts[1]);
      var list = App.S.customObstacles;
      var idx = -1;
      for (var i = 0; i < list.length; i++) if (list[i].x === ox && list[i].y === oy) { idx = i; break; }
      if (idx >= 0) list.splice(idx, 1); else list.push({ x: ox, y: oy });
      App.saveSet();
      beep(520, 0.03, 'square', 0.02);
      render();
      return;
    }

    var segEl = e.target.closest('[data-seg]');
    if (segEl) {
      if (segEl.disabled) return;
      var key = segEl.getAttribute('data-seg'), val = segEl.getAttribute('data-val');
      if (key === 'replaySpeed') {
        replaySpeed = Number(val);
        var segWrap = segEl.closest('.seg');
        if (segWrap) Array.prototype.forEach.call(segWrap.querySelectorAll('[data-seg="replaySpeed"]'), function (b) {
          b.classList.toggle('on', b === segEl);
        });
        if (replayTimer) startReplay(); else refreshReplayHUD();
        return;
      }
      App.S[key] = ['challengeShrinkEvery', 'challengeShrinkStep', 'challengeTime'].indexOf(key) >= 0 ? Number(val) : val;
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
      if (d) setSnakeDir('player', d.x, d.y);
      return;
    }

    var rpEl = e.target.closest('[data-replay-act]');
    if (rpEl) {
      replayAct(rpEl.getAttribute('data-replay-act'));
      return;
    }

    var actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    switch (actEl.getAttribute('data-act')) {
      case 'start-game': startGame(); break;
      case 'start-daily': startDaily(); break;
      case 'go-challenge':
      case 'start-challenge':
        App.S.mode = 'challenge'; App.saveSet();
        if (actEl.getAttribute('data-act') === 'go-challenge') nav('challenge');
        else startGame();
        break;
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
        if (!G1 || G1.phase === 'over' || G1.phase === 'levelup') break;
        showModal('结束本局', '<p class="muted">确定结束当前对局吗？本局将计入战绩与最高分榜，并生成本局回放。</p>', [
          { label: '确认结束', cls: 'danger', fn: function () {
            stopLoop();
            Engine.end('resign');
            render();
          } },
          { label: '继续玩', cls: 'ghost', fn: function () {} }
        ]);
        break;
      }
      case 'obs-clear': App.S.customObstacles = []; App.saveSet(); render(); toast('已清空自定义石块'); break;
      case 'obs-random': {
        var N = App.S.grid, arr = [], tries = 0;
        while (arr.length < 10 && tries < 200) {
          tries++;
          var rx = Math.floor(Math.random() * N), ry = Math.floor(Math.random() * N);
          var dup = false;
          for (var j = 0; j < arr.length; j++) if (arr[j].x === rx && arr[j].y === ry) { dup = true; break; }
          if (!dup) arr.push({ x: rx, y: ry });
        }
        App.S.customObstacles = arr; App.saveSet(); render(); toast('已随机生成 10 格石块');
        break;
      }
      case 'replay-share': {
        var rsrc = replayShareSrc();
        if (!rsrc) { toast('暂无可生成战报的录像'); break; }
        shareCardModal(rsrc);
        break;
      }
      case 'replay-export': {
        if (!REPLAY) { toast('暂无录像可导出'); break; }
        var rtxt = JSON.stringify(REPLAY);
        showModal('导出录像 JSON', '<p class="hint">复制下方 JSON 保存，之后可通过「导入录像 JSON」还原回放。</p>' +
          '<textarea id="replayText" style="width:100%;height:150px;background:#10141a;color:var(--text);border:1px solid var(--line-2);border-radius:8px;padding:8px;font-family:var(--mono);font-size:11px">' +
          esc(rtxt) + '</textarea>', [
          { label: '全选复制', cls: 'primary', fn: function () {
            var ta = $('replayText');
            try {
              if (ta) { ta.select(); if (navigator.clipboard) navigator.clipboard.writeText(ta.value); }
              toast('录像 JSON 已复制');
            } catch (err) { toast('复制失败，请手动选中'); }
          } },
          { label: '关闭', cls: 'ghost', fn: function () {} }
        ]);
        break;
      }
      case 'replay-import':
        showModal('导入录像 JSON', '<p class="hint">粘贴由本游戏导出的录像 JSON。</p>' +
          '<textarea id="replayText" placeholder="在此粘贴录像 JSON" style="width:100%;height:150px;background:#10141a;color:var(--text);border:1px solid var(--line-2);border-radius:8px;padding:8px;font-family:var(--mono);font-size:11px"></textarea>', [
          { label: '载入回放', cls: 'primary', fn: function () {
            var ta = $('replayText');
            if (!ta) return;
            try {
              var data = JSON.parse(ta.value);
              if (!data || !Array.isArray(data.frames) || !data.frames.length) throw new Error('帧数据为空');
              REPLAY = { cfg: Engine.normalizeCfg(data.cfg), frames: data.frames, logs: data.logs || [] };
              replayIdx = 0; stopReplay();
              if (currentView() !== 'replay') nav('replay'); else render();
              toast('录像载入成功，共 ' + REPLAY.frames.length + ' 帧');
            } catch (err) { toast('导入失败：' + err.message); }
          } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      case 'leave': stopLoop(); nav(''); break;
      case 'clear-board':
        showModal('清空最高分榜', '<p class="muted">确定清空全部本地排行榜记录吗？此操作不可恢复。</p>', [
          { label: '清空', cls: 'danger', fn: function () { App.clearBoard(); toast('榜单已清空'); render(); } },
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
        showModal('恢复默认设置', '<p class="muted">将所有设置项恢复为出厂默认值（不影响战绩与榜单）。</p>', [
          { label: '恢复', cls: 'primary', fn: function () { App.resetSettings(); toast('已恢复默认设置'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      case 'export-stats': {
        var txt = JSON.stringify({ stats: App.stats, leaderboard: App.boardGroups(), achievements: App.achievements() }, null, 2);
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt);
            toast('战绩与榜单 JSON 已复制到剪贴板');
          } else toast('复制失败：浏览器不支持剪贴板');
        } catch (err) { toast('复制失败：' + err.message); }
        break;
      }
    }
  }

  function handleInput(e) {
    if (!e.target.closest) return;
    if (e.target.hasAttribute('data-replay-seek')) {
      replayIdx = Number(e.target.value) || 0;
      refreshReplayHUD();
      return;
    }
    var el = e.target.closest('[data-set]');
    if (!el) return;
    var key = el.getAttribute('data-set');
    var val = Number(el.value);
    if (isNaN(val)) return;
    if (key === 'grid') {
      val = Math.max(10, Math.min(30, Math.round((val - 10) / 2) * 2 + 10));
      App.S.customObstacles = App.S.customObstacles.filter(function (p) { return p.x < val && p.y < val; });
    }
    else if (key === 'appleChance' || key === 'boardWide') val = Math.max(key === 'appleChance' ? 0 : 40, Math.min(100, Math.round(val / 5) * 5));
    else if (key === 'challengeTarget') val = Math.max(20, Math.min(200, Math.round(val / 10) * 10));
    else val = Math.max(1, Math.round(val));
    App.S[key] = val;
    App.saveSet();
    var live = $('v-' + key);
    if (live) live.textContent = key === 'grid' ? (val + '×' + val)
      : key === 'challengeTarget' ? (val + ' 分') : (val + '%');
    /* 仅更新当前滑杆所属字段的标题，避免串改其他独立设置 */
    var fieldEl = el.closest('.field');
    var lbl = fieldEl ? fieldEl.querySelector('label') : null;
    if (lbl) {
      var base = lbl.textContent.split('（')[0];
      if (key === 'grid') lbl.textContent = base + '（' + val + '×' + val + '）';
      else if (key === 'appleChance') lbl.textContent = base + '（' + val + '%）';
      else if (key === 'challengeTarget') lbl.textContent = base + '（' + val + ' 分）';
    }
  }

  function handleChange(e) {
    var el = e.target;
    if (!el || !el.getAttribute) return;
    var mk = el.getAttribute('data-keymap');
    if (mk) {
      var tok = String(el.value || '').toLowerCase();
      if (App.KEY_TOKENS.indexOf(tok) < 0) return;
      App.S.keymap = App.S.keymap || {};
      App.S.keymap[mk] = tok;
      App.saveSet();
      beep(600, 0.05, 'square', 0.03);
      toast('已把「' + ({ up: '上', down: '下', left: '左', right: '右' }[mk] || mk) + '」映射为 ' + keyTokenName(tok));
    }
  }
  function keyTokenName(tok) {
    return { arrowup: '↑ 方向键', arrowdown: '↓ 方向键', arrowleft: '← 方向键', arrowright: '→ 方向键' }[tok] || String(tok).toUpperCase();
  }

  function handleKey(e) {
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (modalOpen()) {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
      if (e.key === 'Enter') {
        var primary = $('modalBtns').querySelector('button.primary') ||
                      $('modalBtns').querySelector('button.danger');
        if (primary) { primary.click(); e.preventDefault(); }
      }
      return;
    }
    if (currentView() === 'replay') {
      if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); replayAct('play'); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); replayAct('prev'); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); replayAct('next'); }
      else if (e.key === 'Home') { e.preventDefault(); replayAct('first'); }
      else if (e.key === 'End') { e.preventDefault(); replayAct('last'); }
      return;
    }
    if (currentView() !== 'game') return;
    var G = Engine.state();
    if (!G || G.phase === 'over' || G.phase === 'levelup') return;
    var k = e.key.toLowerCase();
    if (k === ' ' || e.code === 'Space' || k === 'p' || e.key === 'Escape') { e.preventDefault(); togglePause(); return; }
    var dirName = null, id = 'player';
    if (G.cfg.mode === 'pvp') {
      /* 双人热座固定：玩家1 方向键、玩家2 WASD */
      if (k === 'arrowup') dirName = 'up';
      else if (k === 'arrowdown') dirName = 'down';
      else if (k === 'arrowleft') dirName = 'left';
      else if (k === 'arrowright') dirName = 'right';
      else if (k === 'w' || k === 's' || k === 'a' || k === 'd') {
        id = 'player2';
        dirName = k === 'w' ? 'up' : k === 's' ? 'down' : k === 'a' ? 'left' : 'right';
      }
    } else {
      var map = Object.create(null);
      var km = App.S.keymap || {};
      ['up', 'down', 'left', 'right'].forEach(function (dir) { if (km[dir]) map[km[dir]] = dir; });
      if (App.S.wasdExtra) {
        if (!map.w) map.w = 'up';
        if (!map.s) map.s = 'down';
        if (!map.a) map.a = 'left';
        if (!map.d) map.d = 'right';
      }
      dirName = map[k] || null;
    }
    if (dirName) {
      e.preventDefault();
      var d = Engine.DIRS[dirName];
      if (d) setSnakeDir(id, d.x, d.y);
    }
  }

  function onResize() {
    var v = currentView();
    if (v !== 'game' && v !== 'replay') return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = null;
      var cur = currentView();
      if (cur !== 'game' && cur !== 'replay') return;
      setupCanvas();
      if (cur === 'game') draw(); else drawReplay();
    }, 120);
  }

  function bind() {
    document.addEventListener('click', handleClick);
    document.addEventListener('input', handleInput);
    document.addEventListener('change', handleChange);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', onResize);
    /* 切到后台自动暂停，回来不会已经撞死 */
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) return;
      if (currentView() !== 'game') return;
      var G = Engine.state();
      if (G && G.phase === 'playing') togglePause();
    });
  }

  return {
    render: render, bind: bind, nav: nav, toast: toast,
    beep: beep, winJingle: winJingle,
    showModal: showModal, closeModal: closeModal, modalOpen: modalOpen,
    esc: esc, fmt: fmt
  };
})();
