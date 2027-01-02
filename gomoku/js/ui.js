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
  var replayTimer = null;      /* 回放自动播放定时器 */
  var replaySpeed = 1;         /* 回放速度：0.5 | 1 | 2 */
  var replayPlaying = false;   /* 回放是否正在自动播放 */
  var lastRecordId = null;     /* 最近一局存入历史棋谱的 id */
  var workshopDraft = null;    /* 残局工坊编辑草稿 {name, turn, brush, stones:{key:color}} */

  /* 多人对战 / 对局计时状态 */
  var multi = null;            /* 进行中或刚结束的一届多人赛 {id,time,size,names,matches,cur,stage,finalBo} */
  var lobbyNames = null;       /* 多人报名页名字草稿 */
  var lobbyByes = [];          /* 6 人赛：报名页选中的 2 支轮空队（玩家序号） */
  var multiRankTab = 'hall';   /* 多人排行页标签：hall 名人堂总榜 | events 历届记录 */
  var clock = null;            /* 对局计时 {G, b, w, last, started} */
  var clockTimer = null;       /* 计时刷新定时器 */
  var MULTI_SESS_KEY = 'xy23gomoku.multi.session.v1';   /* 进行中的多人赛（刷新后可继续） */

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
  /* 单色线性图标（1.5px 线宽，随文字颜色）；统一替代界面装饰性 Emoji */
  function ico(name) {
    var paths = {
      settings: '<path d="M3 4h5M11 4h2M3 8h1M7 8h6M3 12h5M11 12h2"/><circle cx="9.5" cy="4" r="1.5"/><circle cx="5.5" cy="8" r="1.5"/><circle cx="9.5" cy="12" r="1.5"/>',
      info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.2v4M8 4.9h.01"/>',
      play: '<path d="M4.6 3.2 12 8l-7.4 4.8V3.2Z"/>',
      trophy: '<path d="M5 2.5h6v3.2a3 3 0 0 1-6 0V2.5Z"/><path d="M5 4H3v1.1a2 2 0 0 0 2 2M11 4h2v1.1a2 2 0 0 1-2 2M8 8.7v2.7M5.6 13.5h4.8"/>',
      bulb: '<path d="M6 11.1a4.2 4.2 0 1 1 4 0v1.4H6v-1.4Z"/><path d="M6.6 14.2h2.8"/>',
      link: '<path d="M6.8 9.2a3 3 0 0 0 4.2 0l1.4-1.4a3 3 0 0 0-4.2-4.2L7.3 4.5"/><path d="M9.2 6.8a3 3 0 0 0-4.2 0L3.6 8.2a3 3 0 0 0 4.2 4.2l.9-.9"/>',
      qr: '<rect x="2.5" y="2.5" width="4" height="4" rx=".5"/><rect x="9.5" y="2.5" width="4" height="4" rx=".5"/><rect x="2.5" y="9.5" width="4" height="4" rx=".5"/><path d="M9.5 9.5h1.5v1.5H9.5zM12 12h1.5v1.5H12zM9.5 12v1.5h1.5M12 9.5v1.5"/>',
      copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.2"/><path d="M3.5 10.5H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h6.5a1 1 0 0 1 1 1v.5"/>',
      replay: '<path d="M3 8a5 5 0 1 0 1.6-3.7L3 6"/><path d="M3 2.8V6h3.2"/><path d="M8 5v3l2 1.2"/>',
      award: '<circle cx="8" cy="6" r="3.2"/><path d="M5.7 8.7 5 14l3-1.7 3 1.7-.7-5.3"/>',
      history: '<path d="M3 8a5 5 0 1 0 1.6-3.7L3 6"/><path d="M3 2.8V6h3.2M8 5v3l2 1.2"/>',
      check: '<path d="m3.2 8.4 3.1 3.1 6.5-6.8"/>'
    };
    return '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true">' + (paths[name] || '') + '</svg>';
  }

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
    if (h === 'multi') return 'multi';
    if (h === 'multi-rank') return 'multi-rank';
    if (h === 'workshop') return 'workshop';
    if (/^replay\//.test(h)) return 'replay';
    if (/^share\//.test(h)) return 'replay';
    return 'menu';
  }
  function nav(h) { location.hash = h; }

  function render() {
    if (!app) app = $('app');
    multiLoad();
    applyTheme();
    var v = currentView();
    if (v === 'game') {
      var G = Engine.state();
      if (!G) { nav(''); v = 'menu'; }
    } else {
      stopAI();
      stopClock();
      hover = null;
    }
    if (v !== 'replay') stopReplayPlayback();
    if (v === 'menu') app.innerHTML = viewMenu();
    else if (v === 'settings') app.innerHTML = viewSettings();
    else if (v === 'about') app.innerHTML = viewAbout();
    else if (v === 'multi') app.innerHTML = viewMultiLobby();
    else if (v === 'multi-rank') app.innerHTML = viewMultiRank();
    else if (v === 'workshop') app.innerHTML = viewWorkshop();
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
        stopClock();
        if (!modalOpen()) endOfGame();     /* 手动跳回终局页时补弹结算 */
      } else {
        ensureAI();
        startClock();
      }
    } else {
      stopClock();
      if (v === 'replay') drawReplay();
    }
  }

  /* ---------------- 顶栏 / 公共片段 ---------------- */
  function logoMark() {
    /* 左上角棋子图标：点击回到五子棋项目自己的首页（#/），不是合集页 ../games/ */
    return '<button type="button" class="logo-btn" data-nav="" title="回到五子棋首页" aria-label="回到五子棋首页">' +
      '<span class="logo"><span class="stone mini b"></span><span class="stone mini w"></span></span></button>';
  }
  function topbar(title, sub, actsHTML, homeBtn) {
    return '<header class="topbar">' +
      '<div class="brand">' +
      logoMark() +
      (homeBtn ? '<button class="btn ghost" data-nav="">← 首页</button>' : '') +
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
      var on = cur === o[0];
      return '<button type="button" class="btn' + (on ? ' on' : '') + '"' +
        (disabled ? ' disabled' : '') + ' aria-pressed="' + (on ? 'true' : 'false') + '"' +
        ' data-seg="' + key + '" data-val="' + o[0] + '">' + o[1] + '</button>';
    }).join('');
  }
  function switchRow(key, title, desc, on) {
    return '<div class="switch-row"><div><div class="sr-t">' + title + '</div>' +
      '<div class="sr-d">' + desc + '</div></div>' +
      '<button type="button" class="switch' + (on ? ' on' : '') + '" role="switch" aria-label="' + title + '"' +
      ' aria-checked="' + (on ? 'true' : 'false') + '" data-toggle="' + key + '"></button></div>';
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
      return '<button type="button" class="theme-card' + (on ? ' on' : '') + '" data-seg="theme" data-val="' + t[0] + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="sw" style="background:linear-gradient(90deg,' + t[2] + ' 0 33%,' + t[3] + ' 33% 67%,' + t[4] + ' 67% 100%)"></span>' +
        '<span class="tn">' + t[1] + '</span>' + (on ? '<span class="tk">' + ico('check') + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function cssv(name, fb) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fb;
    } catch (e) { return fb; }
  }

  /* 统计详情：AI 难度 / 先后手 / 连胜 / 最近趋势 */
  function statsDetailHTML(st) {
    st = st || {};
    var ad = st.aiDiff || {};
    var col = st.color || {};
    var streak = st.streak || { win: 0, best: 0 };
    var recent = Array.isArray(st.recent) ? st.recent : [];
    function rate(w, g) { return g > 0 ? Math.round(w / g * 100) + '%' : '—'; }
    var diffCards = [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']].map(function (d) {
      var b = ad[d[0]] || { g: 0, w: 0, d: 0 };
      return '<div class="stat"><div class="v">' + rate(b.w || 0, b.g || 0) + '</div>' +
        '<div class="k">' + d[1] + ' · ' + fmt(b.g || 0) + ' 局 ' + fmt(b.w || 0) + ' 胜 ' + fmt(b.d || 0) + ' 和</div></div>';
    }).join('');
    var colorCards = [['black', '执黑'], ['white', '执白']].map(function (c) {
      var b = col[c[0]] || { g: 0, w: 0 };
      return '<div class="stat"><div class="v">' + rate(b.w || 0, b.g || 0) + '</div>' +
        '<div class="k">' + c[1] + ' · ' + fmt(b.g || 0) + ' 局 ' + fmt(b.w || 0) + ' 胜</div></div>';
    }).join('');
    var bars = recent.slice(-14).map(function (x, i) {
      var cls = x === 'w' ? 'w' : (x === 'l' ? 'l' : 'd');
      var label = x === 'w' ? '胜' : (x === 'l' ? '负' : '和');
      return '<span class="trend-dot ' + cls + '" title="第 ' + (i + 1) + ' 局 · ' + label + '" aria-label="' + label + '"></span>';
    }).join('');
    return '<div class="stats-detail">' +
      '<h3 class="pz-sub">AI 难度胜率</h3><div class="stat-grid stat-grid-3">' + diffCards + '</div>' +
      '<h3 class="pz-sub">人机先后手胜率</h3><div class="stat-grid stat-grid-2">' + colorCards + '</div>' +
      '<h3 class="pz-sub">连胜与最近趋势</h3>' +
      '<div class="streak-row"><span>当前连胜 <b>' + fmt(streak.win || 0) + '</b> 局</span>' +
      '<span>最佳连胜 <b>' + fmt(streak.best || 0) + '</b> 局</span>' +
      '<span>每日挑战连续 <b>' + fmt((App.daily && App.daily.streak) || 0) + '</b> 天</span></div>' +
      (bars ? '<div class="trend-bars" aria-label="最近人机对局趋势">' + bars + '</div>' : '<div class="hint">还没有人机对局趋势数据。</div>') +
      '</div>';
  }

  /* 纯本地 Canvas 生成 PNG 战绩卡并下载 */
  function drawStatsCard() {
    try {
      var st = App.stats || {};
      var cv = document.createElement('canvas');
      cv.width = 720; cv.height = 920;
      var ctx = cv.getContext && cv.getContext('2d');
      if (!ctx) { toast('当前环境不支持导出图片'); return; }
      var bg = cssv('--bg', '#0e1116'), panel = cssv('--panel', '#151a21');
      var text = cssv('--text', '#e6edf3'), dim = cssv('--dim', '#8b96a5');
      var gold = cssv('--gold', '#e0a458'), line = cssv('--line', '#262c35');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, 720, 920);
      var g = ctx.createLinearGradient(0, 0, 720, 920);
      g.addColorStop(0, 'rgba(255,255,255,0.04)');
      g.addColorStop(0.5, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 720, 920);
      ctx.fillStyle = gold; ctx.fillRect(52, 54, 56, 4);
      ctx.fillStyle = text; ctx.font = '600 34px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('五子棋 · 战绩卡', 52, 112);
      ctx.fillStyle = dim; ctx.font = '16px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('小严23 · 纯本地战绩统计', 52, 144);
      var aiTotal = (st.wins || 0) + (st.losses || 0) + (st.draws || 0);
      var wr = aiTotal ? Math.round((st.wins || 0) / aiTotal * 100) : 0;
      ctx.fillStyle = panel; ctx.strokeStyle = line; ctx.lineWidth = 1;
      roundRect(ctx, 52, 180, 616, 176, 18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = gold; ctx.font = '600 64px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText(aiTotal ? (wr + '%') : '—', 82, 278);
      ctx.fillStyle = text; ctx.font = '18px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('人机胜率', 84, 314);
      ctx.fillStyle = dim; ctx.font = '16px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('总对局 ' + fmt(st.games || 0) + ' · AI 胜 ' + fmt(st.wins || 0) + ' · 负 ' + fmt(st.losses || 0) + ' · 和 ' + fmt(st.draws || 0), 270, 252);
      ctx.fillText('双人 ' + fmt(st.pvp || 0) + ' 局 · 多人 ' + fmt(st.multi || 0) + ' 局 · 最佳连胜 ' + fmt((st.streak && st.streak.best) || 0) + ' 局', 270, 286);

      var ad = st.aiDiff || {};
      var col = st.color || {};
      ctx.fillStyle = text; ctx.font = '600 20px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('AI 难度', 52, 410);
      ctx.fillText('先后手', 384, 410);
      var diffs = [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']];
      diffs.forEach(function (d, i) {
        var b = ad[d[0]] || { g: 0, w: 0, d: 0 };
        var y = 450 + i * 58;
        ctx.fillStyle = panel; ctx.strokeStyle = line; roundRect(ctx, 52, y - 30, 300, 46, 12); ctx.fill(); ctx.stroke();
        ctx.fillStyle = text; ctx.font = '16px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText(d[1], 70, y);
        ctx.fillStyle = dim; ctx.font = '14px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText(fmt(b.g || 0) + ' 局 · ' + fmt(b.w || 0) + ' 胜', 142, y);
        ctx.fillStyle = gold; ctx.font = '16px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText((b.g ? Math.round(b.w / b.g * 100) + '%' : '—'), 280, y);
      });
      [['black', '执黑'], ['white', '执白']].forEach(function (c, i) {
        var b = col[c[0]] || { g: 0, w: 0 };
        var y = 450 + i * 58;
        ctx.fillStyle = panel; ctx.strokeStyle = line; roundRect(ctx, 384, y - 30, 284, 46, 12); ctx.fill(); ctx.stroke();
        ctx.fillStyle = text; ctx.font = '16px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText(c[1], 402, y);
        ctx.fillStyle = dim; ctx.font = '14px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText(fmt(b.g || 0) + ' 局 · ' + fmt(b.w || 0) + ' 胜', 470, y);
        ctx.fillStyle = gold; ctx.font = '16px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText((b.g ? Math.round(b.w / b.g * 100) + '%' : '—'), 608, y);
      });

      ctx.fillStyle = text; ctx.font = '600 20px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('最近趋势', 52, 678);
      var recent = (Array.isArray(st.recent) ? st.recent : []).slice(-14);
      if (recent.length) {
        recent.forEach(function (x, i) {
          var bx = 60 + i * 42;
          var hgt = x === 'w' ? 46 : (x === 'l' ? 28 : 18);
          ctx.fillStyle = x === 'w' ? gold : (x === 'l' ? '#8b96a5' : '#5a6470');
          roundRect(ctx, bx, 760 - hgt, 24, hgt, 6); ctx.fill();
          ctx.fillStyle = dim; ctx.font = '13px "PingFang SC","Microsoft YaHei",sans-serif';
          ctx.fillText(x === 'w' ? '胜' : (x === 'l' ? '负' : '和'), bx + 4, 786);
        });
      } else {
        ctx.fillStyle = dim; ctx.font = '16px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText('还没有人机对局记录', 60, 748);
      }
      ctx.fillStyle = line; ctx.fillRect(52, 830, 616, 1);
      var now = new Date();
      ctx.fillStyle = dim; ctx.font = '14px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('生成于 ' + now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate()) + ' · 数据仅保存在本机浏览器', 52, 866);
      var url = cv.toDataURL('image/png');
      var a = document.createElement('a');
      a.href = url;
      a.download = 'gomoku-stats-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast('战绩卡 PNG 已生成');
    } catch (e) {
      toast('生成失败：' + (e && e.message ? e.message : '当前环境不支持'));
    }
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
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
    var m = /^daily-(\d{4}-\d{2}-\d{2})$/.exec(String(id || ''));
    if (m) {
      var info = dailyPuzzleInfo(m[1]);
      return {
        id: 'daily-' + m[1], name: info.name, level: '每日', desc: info.base.desc,
        difficulty: info.base.difficulty, turn: info.base.turn, stones: info.base.stones, daily: true
      };
    }
    if (App.findCustomPuzzle) return App.findCustomPuzzle(id);
    return null;
  }
  function dailyPuzzleInfo(key) {
    key = key || App.todayKey();
    var h = 0;
    for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 997;
    var base = PUZZLES[h % PUZZLES.length];
    return { id: 'daily-' + key, date: key, name: '每日残局 · ' + base.name, base: base };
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
      var tag = 'ok', best = null, loss = 0;
      var score = function (c) { return AI.pointScore(b, c.x, c.y, mover) + 0.9 * AI.pointScore(b, c.x, c.y, opp); };
      if (winPts.length) {
        if (has(winPts, m)) tag = 'win';
        else { tag = 'misswin'; best = winPts[0]; }
      } else if (oppWinPts.length && !has(oppWinPts, m)) {
        tag = 'missdef'; best = oppWinPts[0];
      } else {
        var bestS = -Infinity, bc = m;
        for (var k = 0; k < cands.length; k++) { var s = score(cands[k]); if (s > bestS) { bestS = s; bc = cands[k]; } }
        loss = bestS - score(m);
        if ((bc.x === m.x && bc.y === m.y) || loss <= 600) tag = 'good';
        else if (loss <= 3000) tag = 'ok';
        else if (loss <= 15000) tag = 'doubt';
        else tag = 'bad';
        if (tag === 'doubt' || tag === 'bad') best = { x: bc.x, y: bc.y };
      }
      var quality;
      if (tag === 'win') quality = 100;
      else if (tag === 'misswin') quality = 22;
      else if (tag === 'missdef') quality = 12;
      else if (tag === 'good') quality = Math.max(86, 100 - Math.max(0, loss) / 100);
      else if (tag === 'ok') quality = Math.max(66, 86 - Math.max(0, loss - 600) / 200);
      else if (tag === 'doubt') quality = Math.max(38, 65 - Math.max(0, loss - 3000) / 100);
      else quality = Math.max(8, 35 - Math.max(0, loss - 15000) / 500);
      b[m.y * N + m.x] = mover;
      var winrate;
      if (tag === 'win') winrate = mover === 1 ? 100 : 0;
      else {
        var ev = (typeof AI.evaluate === 'function') ? AI.evaluate(b, 1) : 0;
        winrate = Math.round(Math.max(5, Math.min(95, 50 + 50 * Math.tanh(ev / 12000))));
      }
      out.push({ tag: tag, best: best, quality: Math.round(quality), winrate: winrate });
    }
    return out;
  }

  /* ---------------- 首页（开始菜单） ---------------- */
  function viewMenu() {
    var S = App.S;
    var modeDefs = [
      ['ai', '人机对战', '你执一方对战本地 AI：三档难度，可选执黑先手 / 执白后手 / 随机。'],
      ['pvp', '双人对战', '本地双人热座对弈：同一块屏幕轮流落子，清楚标示当前执子方。'],
      ['multi', '多人对战', '3 人轮流对战 / 4、6、8 人淘汰赛（含季军赛、决赛可三局两胜）：先给每位玩家填名字，赛后生成排行榜并累计名人堂总榜。']
    ];
    var modeCards = modeDefs.map(function (m) {
      var on = S.mode === m[0];
      return '<button type="button" class="mode-card' + (on ? ' on' : '') + '" data-mode="' + m[0] + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="mname">' + m[1] + '</span>' +
        '<span class="mdesc">' + m[2] + '</span></button>';
    }).join('');

    var st = App.stats;
    var stats = '<div class="stat-grid">' +
      stat(fmt(st.games), '对局总数') +
      stat(fmt(st.wins), 'AI 胜') +
      stat(fmt(st.losses), 'AI 负') +
      stat(fmt(st.draws), '和棋') +
      stat(fmt(st.pvp), '双人对局') +
      stat(fmt(st.multi || 0), '多人对局') +
      '</div>';

    var isPvp = S.mode === 'pvp';
    var isMulti = S.mode === 'multi';
    var isAi = S.mode === 'ai';
    var mSize = multiSizeNow();
    var mIsElim = (mSize === 4 || mSize === 6 || mSize === 8);

    return topbar('五子棋', '小严23 · 人机 / 双人 / 多人 · V0.4.1.1',
      '<button class="btn ghost" data-nav="settings">' + ico('settings') + '设置</button>' +
      '<button class="btn ghost" data-nav="about">' + ico('info') + '关于</button>', false) +
      '<div class="wrap narrow">' +
      '<div class="menu-hero"><div class="logo-big">' +
      '<span class="stone big b"></span><span class="stone big w"></span></div>' +
      '<h1>五子棋</h1><div class="sub">纯本地运行 · 不联网 · 数据只存在你的浏览器里</div></div>' +

      '<section class="panel"><h2>选择模式</h2>' +
      '<div class="mode-grid">' + modeCards + '</div></section>' +

      '<section class="panel"><h2>开局设置 <span class="dim">（会记住为默认值）</span></h2>' +
      (isMulti
        ? '<div class="form-grid">' +
          field('参与人数',
            '<div class="seg">' + seg('multiSize', [[3, '3 人 · 轮流对战'], [4, '4 人 · 随机淘汰'], [6, '6 人 · 轮空淘汰'], [8, '8 人 · 淘汰赛']], mSize) + '</div>',
            mSize === 3 ? '3 人轮流：1 打 2 → 2 打 3 → 1 打 3，每人各执黑先手一次'
              : (mSize === 4 ? '4 人随机抽签：两两半决赛 → 季军赛 → 决赛'
                : (mSize === 8 ? '8 人单败淘汰：四分之一决赛 4 场 → 半决赛 2 场 → 季军赛 → 决赛'
                  : '6 人轮空淘汰：报名时自定义 2 支轮空队，其余 4 队随机打首轮'))) +
          field('淘汰赛决赛赛制',
            '<div class="seg">' + seg('multiFinal', [['bo1', '一场定胜负'], ['bo3', '三局两胜']], S.multiFinal, !mIsElim) + '</div>',
            mIsElim ? '三局两胜先赢两局夺冠，每局交换黑白' : '仅 4 / 6 / 8 人淘汰赛生效（已置灰）') +
          field('提示次数',
            '<div class="seg">' + seg('hintLimit', [['-1', '无限制'], ['3', '3 次'], ['5', '5 次'], ['10', '10 次']], String(S.hintLimit)) + '</div>',
            '对局中「提示」每局可用次数，默认无限制，开赛前可自选') +
          '</div>' +
          '<div class="hint mt">点击下方按钮进入报名页：按人数填写每位玩家的名字后开始对战。</div>'
        : '<div class="form-grid">' +
          field('AI 难度',
            '<div class="seg">' + seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], S.difficulty) + '</div>',
            !isAi ? (isPvp ? '双人对战没有 AI，此项暂不生效' : '此项暂不生效') : '轻松爱失误 · 普通会挡点 · 老手带搜索') +
          field('执子',
            '<div class="seg">' + seg('playerColor', [['black', '执黑先手'], ['white', '执白后手'], ['random', '随机']], S.playerColor, !isAi || Number(S.handicap) > 0) + '</div>',
            !isAi ? (isPvp ? '双人对战双方各执一色，无需选择（已置灰）' : '此项已置灰') : (Number(S.handicap) > 0 ? '选了让子：你固定执黑（已置灰），AI 执白' : '人机模式生效：黑先落子，白后落子')) +
          field('让子（人机）',
            '<div class="seg">' + seg('handicap', [['0', '无'], ['2', '让二子'], ['3', '让三子']], String(S.handicap), !isAi) + '</div>',
            !isAi ? (isPvp ? '双人对战没有让子（已置灰）' : '此项已置灰') : 'AI 让你 2 或 3 颗黑子（天元 + 对角星位预置），你执黑、AI 执白先行') +
          field('提示次数',
            '<div class="seg">' + seg('hintLimit', [['-1', '无限制'], ['3', '3 次'], ['5', '5 次'], ['10', '10 次']], String(S.hintLimit)) + '</div>',
            '对局中「提示」每局可用次数，默认无限制，开赛前可自选') +
          '</div>') +
      '<div class="mt">' + resumeBtn() +
      '<button class="btn primary big" data-act="start-game">' + ico('play') + (isMulti ? '设置名字，开始对战' : '开始游戏') + '</button></div>' +
      '</section>' +

      dailyPanel() +
      puzzlePanel() +

      '<section class="panel"><h2>我的战绩 <span class="dim">（本地存档）</span></h2>' + stats +
      '<div class="row wrap mt"><button class="btn" data-nav="multi-rank">' + ico('trophy') + '多人排行（' + (App.multiRecords ? App.multiRecords.length : 0) + '）</button></div></section>' +

      recentPanel() +

      '<footer class="foot">数据仅保存在本机浏览器 localStorage，不会上传。' +
      ' · <a class="foot-link" href="#/about">关于与更新日志</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  function resumeBtn() {
    var G = Engine.state();
    if (!G || G.phase !== 'playing') return '';
    if (G.mode === 'multi' && multi && multi.stage === 'running') {
      var m = multi.matches[multi.cur];
      var nm = m ? (esc(multi.names[m.a]) + ' vs ' + esc(multi.names[m.b])) : '继续';
      return '<button class="btn good big" data-act="resume-game" style="margin-right:8px">' +
        ico('play') + '继续多人对战（' + esc(m ? m.label : '') + ' · ' + nm + '）</button>';
    }
    var modeName = G.puzzle ? ('残局 · ' + G.puzzle.name) : (G.mode === 'pvp' ? '双人对战' : (G.mode === 'multi' ? '多人对战' : ('人机 · ' + (DIFF_NAMES[G.difficulty] || '普通'))));
    return '<button class="btn good big" data-act="resume-game" style="margin-right:8px">' +
      ico('play') + '继续对局（' + esc(modeName) + ' · 第 ' + (G.moves.length + 1) + ' 手）</button>';
  }

  /* 每日残局挑战入口 */
  function dailyPanel() {
    var info = dailyPuzzleInfo();
    var done = App.isDailyDone(info.date);
    var dl = App.daily || { streak: 0, best: 0, total: 0 };
    return '<section class="panel daily-panel"><h2>每日残局挑战 <span class="dim">（每天 0 点自动轮换一道）</span></h2>' +
      '<div class="daily-card">' +
      '<div class="daily-info"><b>' + esc(info.name) + '</b>' +
      '<span class="chip' + (done ? ' turn' : '') + '">' + (done ? '今日已完成' : '今日未完成') + '</span>' +
      '<div class="hint">' + esc(info.base.desc) + '</div>' +
      '<div class="hint">连续挑战 ' + fmt(dl.streak || 0) + ' 天 · 最佳 ' + fmt(dl.best || 0) + ' 天 · 累计完成 ' + fmt(dl.total || 0) + ' 次</div></div>' +
      '<button class="btn ' + (done ? '' : 'primary') + '" data-act="start-daily">' + (done ? '再练一次' : '开始今日挑战') + '</button>' +
      '</div></section>';
  }

  /* 残局练习入口 */
  function puzzlePanel() {
    var cards = PUZZLES.map(function (p) {
      return '<div class="puzzle-card">' +
        '<div class="pz-head"><b>' + esc(p.name) + '</b><span class="chip">' + esc(p.level) + '</span></div>' +
        '<div class="pz-desc">' + esc(p.desc) + '</div>' +
        '<button class="btn" data-act="start-puzzle" data-id="' + p.id + '">开始练习</button></div>';
    }).join('');
    var customs = (App.customPuzzles || []).map(function (p) {
      return '<div class="puzzle-card custom">' +
        '<div class="pz-head"><b>' + esc(p.name) + '</b><span class="chip">自定义</span></div>' +
        '<div class="pz-desc">残局工坊 · ' + esc(p.desc) + ' · ' + p.stones.length + ' 颗预置子</div>' +
        '<div class="row wrap" style="gap:8px">' +
        '<button class="btn" data-act="start-puzzle" data-id="' + esc(p.id) + '">开始练习</button>' +
        '<button class="btn ghost" data-act="del-custom-puzzle" data-id="' + esc(p.id) + '">删除</button></div></div>';
    }).join('');
    return '<section class="panel"><h2>残局练习 <span class="dim">（3 个经典残局 · 你执黑先行）</span></h2>' +
      '<div class="puzzle-grid">' + cards + '</div>' +
      (customs ? '<h3 class="pz-sub">我的残局</h3><div class="puzzle-grid">' + customs + '</div>' : '') +
      '<div class="row wrap mt"><button class="btn" data-nav="workshop">进入残局工坊</button>' +
      '<span class="hint" style="align-self:center">自己摆放黑白子，保存为本地残局反复练习</span></div>' +
      '<div class="hint mt">从预置局面直接开始，对面是普通难度 AI；练手不计入战绩，但会存进最近棋谱可复盘。</div></section>';
  }

  /* ---------------- 残局工坊（本地自定义残局） ---------------- */
  function workshopInit() {
    if (!workshopDraft) workshopDraft = { name: '', turn: 1, brush: 1, stones: {} };
    return workshopDraft;
  }
  function viewWorkshop() {
    var d = workshopInit();
    var cells = '';
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        var key = y * 15 + x, c = d.stones[key] || 0;
        cells += '<button type="button" class="ws-cell" data-act="ws-cell" data-x="' + x + '" data-y="' + y + '"' +
          ' aria-label="' + coordLabel({ x: x, y: y }) + (c === 1 ? ' 黑子' : (c === 2 ? ' 白子' : ' 空')) + '">' +
          (c ? '<span class="ws-stone ' + (c === 1 ? 'b' : 'w') + '"></span>' : '') + '</button>';
      }
    }
    var count = Object.keys(d.stones).length;
    var list = (App.customPuzzles || []).map(function (p) {
      return '<div class="hist-row">' +
        '<div class="hist-info"><b>' + esc(p.name) + '</b><span class="dim">' + esc(p.desc) + ' · ' + p.stones.length + ' 颗预置子</span></div>' +
        '<div class="hist-actions"><button class="btn" data-act="start-puzzle" data-id="' + esc(p.id) + '">开始练习</button>' +
        '<button class="btn ghost" data-act="del-custom-puzzle" data-id="' + esc(p.id) + '">删除</button></div></div>';
    }).join('');
    return topbar('残局工坊', '自己摆放黑白子 · 保存为本地残局', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>摆放棋子</h2>' +
      '<div class="field"><label>残局名称</label>' +
      '<input type="text" maxlength="20" data-ws-name value="' + esc(d.name) + '" placeholder="例如：双三杀"></div>' +
      '<div class="form-grid mt">' +
      field('先手', '<div class="seg">' +
        '<button type="button" class="btn' + (d.turn === 1 ? ' on' : '') + '" aria-pressed="' + (d.turn === 1 ? 'true' : 'false') + '" data-act="ws-turn" data-val="1">黑先</button>' +
        '<button type="button" class="btn' + (d.turn === 2 ? ' on' : '') + '" aria-pressed="' + (d.turn === 2 ? 'true' : 'false') + '" data-act="ws-turn" data-val="2">白先</button>' +
        '</div>', '决定进入练习后轮流落子的先后顺序') +
      field('画笔', '<div class="seg">' +
        '<button type="button" class="btn' + (d.brush === 1 ? ' on' : '') + '" aria-pressed="' + (d.brush === 1 ? 'true' : 'false') + '" data-act="ws-brush" data-val="1">黑子</button>' +
        '<button type="button" class="btn' + (d.brush === 2 ? ' on' : '') + '" aria-pressed="' + (d.brush === 2 ? 'true' : 'false') + '" data-act="ws-brush" data-val="2">白子</button>' +
        '<button type="button" class="btn' + (d.brush === 0 ? ' on' : '') + '" aria-pressed="' + (d.brush === 0 ? 'true' : 'false') + '" data-act="ws-brush" data-val="0">橡皮</button>' +
        '</div>', '点棋盘格子按当前画笔落子或擦除') +
      '</div>' +
      '<div class="ws-board" role="group" aria-label="残局编辑器棋盘">' + cells + '</div>' +
      '<div class="hint">当前已摆放 <b>' + count + '</b> 颗棋子 · 点击格子落子，橡皮擦除；至少摆 1 颗才能保存。</div>' +
      '<div class="row wrap mt">' +
      '<button class="btn primary" data-act="ws-save">保存残局</button>' +
      '<button class="btn ghost" data-act="ws-clear">清空棋盘</button>' +
      '<button class="btn ghost" data-nav="">返回首页</button>' +
      '</div></section>' +
      '<section class="panel"><h2>我的残局 <span class="dim">（本机保存 ' + (App.customPuzzles || []).length + ' 个）</span></h2>' +
      (list || '<div class="hint">还没有保存的残局。摆好棋子并命名保存，会出现在首页残局练习里。</div>') +
      '</section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer>' +
      '</div>';
  }

  /* 最近棋谱（回放 + 失误手复盘 + 收藏 / 删除 / 导入导出） */
  function recentPanel() {
    var H = App.history || [];
    var rows = H.map(function (g) {
      var res = g.overBy === 'draw' ? '和棋' : ((g.winner === 1 ? '⚫ 黑胜' : '⚪ 白胜') + (g.overBy === 'resign' ? '（认输）' : (g.overBy === 'timeout' ? '（超时）' : '')));
      var kind = g.puzzle ? '残局' : (g.mode === 'pvp' ? '双人对战' : (g.mode === 'multi' ? '多人对战' : ('人机 · ' + (DIFF_NAMES[g.difficulty] || '普通'))));
      var d = new Date(g.ts);
      var tm = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
      return '<div class="hist-row' + (g.fav ? ' fav' : '') + '">' +
        '<div class="hist-info"><b>' + res + (g.fav ? ' <span class="chip fav-chip">已收藏</span>' : '') + '</b>' +
        '<span class="dim">' + kind + ' · ' + g.moves.length + ' 手 · ' + tm + '</span></div>' +
        '<div class="hist-actions">' +
        '<button class="btn" data-nav="replay/' + g.id + '">回放 / 复盘</button>' +
        '<button class="btn ghost" data-act="hist-fav" data-id="' + g.id + '" aria-pressed="' + (g.fav ? 'true' : 'false') + '">' + (g.fav ? '已收藏' : '收藏') + '</button>' +
        '<button class="btn ghost" data-act="hist-del" data-id="' + g.id + '">删除</button>' +
        '</div></div>';
    }).join('');
    return '<section class="panel"><h2>最近棋谱 <span class="dim">（本机保存 ' + H.length + ' 局 · 收藏不会被新棋谱挤掉）</span></h2>' +
      '<div class="row wrap hist-tools">' +
      '<button class="btn ghost" data-act="hist-export">导出 JSON</button>' +
      '<button class="btn ghost" data-act="hist-import-pick">导入棋谱</button>' +
      '<input type="file" id="histImportFile" class="hidden-file" accept=".json,.txt,application/json,text/plain" aria-label="选择棋谱文件">' +
      '<span class="hint" style="align-self:center">支持导出的 JSON 或文本棋谱（着法坐标，如 H8 I9 …）</span>' +
      '</div>' +
      (rows || '<div class="hint">还没有完成的对局。下完一局后，可在这里回放并查看 AI 标出的失误手。</div>') +
      '</section>';
  }

  /* ---------------- 关于页 ---------------- */
  var CHANGELOG = [
    {
      v: 'V0.4.1.1', date: '2027-01-03', cur: true, items: [
        '新增每日残局挑战：每天一个经典残局，记录连续完成天数与累计通过次数',
        '新增残局工坊：自由摆放黑白棋子、命名保存为本地残局，可反复练习或删除',
        '回放页升级：自动播放与 0.5× / 1× / 2× 倍速，综合评分、胜率曲线、一键跳到关键失误，并支持导出文本棋谱',
        '对局计时新增每步限时：可选每步 10 / 20 / 30 秒，最后 5 秒读秒，超时判负',
        '多人对战新增 8 人单败淘汰：四分之一决赛 4 场 → 半决赛 → 季军赛 → 决赛，支持决赛三局两胜，并记录每场用时',
        '多人报名新增常用玩家、上届名单与一键复赛，6 人赛保留上届轮空选择',
        '最近棋谱支持收藏（不被新棋谱挤掉）、删除、导入与导出（JSON / 文本棋谱）',
        '战绩统计增强：AI 难度胜率、人机先后手胜率、连胜与近期趋势，并可生成 PNG 战绩卡',
        '交互与无障碍优化：模式卡与开关改为真实按钮并带选中状态，补全读屏标注，支持 U / H / Esc 与回放方向键快捷键，适配减弱动效'
      ]
    },
    {
      v: 'V0.3.1.9', date: '2027-01-02', items: [
        '界面图标统一为 1.5px 单色线性 SVG 图标，清理结果标题与界面文案中的装饰性 Emoji 和感叹号',
        '字体栈改为现代无衬线字体，统计、计时、棋谱、排行榜等数字统一使用等宽数字',
        '按 8px 栅格梳理面板、按钮、卡片间距与圆角层级，弱化彩色描边，保留 6 套主题与柔光玻璃',
        '移动端对局操作按钮改为两列排布，长文案不再挤压；公开页面文案保持简洁'
      ]
    },
    {
      v: 'V0.3.1.8', date: '2027-01-01', items: [
        '顶栏进一步去边界化：取消底部横线与投影，柔光玻璃层向下多延伸约 14px 做渐隐过渡',
        '背景透明度与背景模糊继续自上而下衰减到零，顶栏底部与页面背景 / 对局画面几乎无缝融合',
        '渐变与按键适配仍自动跟随 6 套界面配色主题；不支持背景模糊的旧浏览器保留不透明顶栏回退'
      ]
    },
    {
      v: 'V0.3.1.6', date: '2027-01-01', items: [
        '顶栏柔光玻璃升级为纵向渐变玻璃：顶部更实、模糊更强，向下逐渐更透明、模糊更轻，整条顶栏作为整体自然过渡',
        '顶栏按钮单独适配：设置 / 关于 / 返回首页与左上角图标按钮采用更明显的通透玻璃底、柔光高光描边与轻微文字阴影，文字保持清晰可读',
        '渐变与按钮适配自动跟随 6 套界面配色主题；不支持背景模糊的旧浏览器仍回退为不透明顶栏'
      ]
    },
    {
      v: 'V0.3.1.5', date: '2026-12-30', items: [
        '棋谱回放页新增「复制分享链接」与「分享二维码」：任何一局棋谱（人机 / 双人 / 多人 / 残局 / 让子局）都能一键分享',
        '分享链接为纯前端生成：棋谱内容压缩编码在链接 #/share/… 里，不经过服务器、不上传数据；好友打开链接即可直接逐步回放、查看每手评价，不会写入对方的「最近棋谱」记录',
        '分享二维码由本页纯本地生成（SVG，不联网、不调用外部接口），颜色对比高、带静区白底，手机相机或微信「扫一扫」即可打开同一局棋谱',
        '编码采用紧凑二进制：每手只占 1 字节并按首手自动还原黑白，最多支持 225 手满盘；同时保留让子 / 残局预置子、胜负与结束方式；链接过长或损坏时给出友好提示'
      ]
    },
    {
      v: 'V0.3.0.5', date: '2026-12-30', items: [
        '左上角棋子图标现在可点击：所有页面顶栏都显示该图标，点一下直接回到五子棋自己的首页（#/），不会跳到小游戏合集目录；原来的「← 首页」按钮保留',
        '柔光玻璃样式扩展到更多界面：首页与各页面面板、对局操作栏、棋谱栏、对局信息、结算与选择弹窗、提示气泡（toast）',
        '小卡片同步改为半透明磨砂质感：模式选择卡、配色卡、统计块、残局卡、多人记录与排行榜行、报名预览、名字输入框、状态标签、计时条等',
        '页面背景加入随 6 套界面配色变化的低饱和柔光渐变，滚动时内容在半透明面板下模糊透出，文字保持高对比、不影响阅读',
        '玻璃底色、描边与柔光高光全部跟随 6 套界面配色；不支持背景模糊的旧浏览器自动退回原来的不透明面板，保证可读'
      ]
    },
    {
      v: 'V0.3.0', date: '2026-12-30', items: [
        '多人对战 · 4 人赛新增「双败赛制」开关（默认关）：开启后所有队伍两败才淘汰，一败掉入败者组——赛程为胜者组半决赛 2 场 → 败者组首轮（两场胜者组半决赛负者，负者两败淘汰第 4 名）→ 胜者组决赛 → 败者组决赛（败者组首轮胜者 vs 胜者组决赛负者，负者第 3 名）→ 总决赛（胜者组冠军 vs 败者组冠军）',
        '4 人双败可选「总决赛重置赛」（默认开）：败者组冠军赢下首场总决赛后双方各 1 败，再加赛一场决胜；关闭则首场总决赛胜者直接夺冠。开启双败后「季军赛」自动隐藏且无法打开，季军 / 第四名由双败淘汰自然产生',
        '4 人双败下「决赛赛制（一场定胜负 / 三局两胜）」仅用于总决赛（含可能的重置赛，每场均按所选赛制、每局交换黑白）；胜者组决赛等仍一场定胜负',
        '多人对战 · 3 人赛新增「双循环」开关（默认关）：开启后开赛随机选 1 支队伍，与另外两队各交战两次（交换黑白），共 5 场；积分（胜 2 / 平 1 / 负 0）→ 胜场 → 相互胜负（两回合合计）排序',
        '4 人单败赛新增可选的「季军赛」开关（默认开，关闭则半决赛两位负者并列第 3 名）；历届记录标题同步标注双败 / 双循环'
      ]
    },
    {
      v: 'V0.2.8', date: '2026-12-30', items: [
        '「提示」改为默认无使用限制：对局中可反复使用、不扣次数；开赛前（首页开局设置 / 设置页默认参数 / 多人报名页）可选提示次数：无限制（默认）/ 3 次 / 5 次 / 10 次，用完按钮置灰',
        '多人对战新增「6 人 · 轮空淘汰」：报名时填好 6 位玩家名字后，可自定义点选 2 支轮空队，其余 4 支队伍随机抽签两两打首轮',
        '6 人赛程：首轮 2 位胜者随机分别对阵 2 支轮空队打半决赛 → 半决赛 2 位胜者进决赛（决赛可选一场定胜负 / 三局两胜，每局交换黑白）；淘汰赛和棋换色加赛',
        '6 人赛可选「季军战」（半决赛负者决第 3 / 4 名）与「5~6 名战」（首轮负者决第 5 / 6 名），开关在报名页选择；关闭时对应名次并列（并列第 3 / 并列第 5），排行榜与名人堂同步支持',
        '6 人赛排行榜完整记录冠军、亚军、季军、第四名、第五名、第六名（或并列名次），历届记录与名人堂总榜同样累计每位玩家数据'
      ]
    },
    {
      v: 'V0.2.6', date: '2026-12-30', items: [
        '新增「多人对战」模式（独立于人机 / 双人）：可选 3 人轮流对战或 4 人随机淘汰赛，开局先为每位玩家填写名字（不可重名）',
        '3 人轮流对战：第 1 场 1 打 2 → 第 2 场 2 打 3 → 第 3 场 1 打 3，每人各执黑先手一次；胜 2 分 / 和 1 分 / 负 0 分，同分看胜场与相互胜负，排出 1–3 名',
        '4 人随机淘汰赛：抽签两两半决赛 → 半决赛负者打季军赛 → 胜者打决赛，完整排出冠军 / 亚军 / 季军 / 第四名；淘汰赛和棋换色加赛，决赛可选「一场定胜负 / 三局两胜」（每局交换黑白）',
        '赛后自动生成本届排行榜并保存到「多人排行」（最多保留最近 30 届，仅存本机）；进行中的多人赛刷新后可继续',
        '多人排行页：可在「名人堂总榜」与「历届记录」之间切换 —— 总榜按玩家名字累计夺冠次数、前二次数、参赛届数、胜场与胜率；历届记录展示每届名次、每场结果与用时',
        '新增可选「对局计时」（设置页 → 对局计时）：每方 5 / 10 / 15 分钟包干，超时判负；人机 / 双人 / 多人通用，多人赛同时记录每场用时',
        '首页战绩与设置数据面板新增「多人对局」统计'
      ]
    },
    {
      v: 'V0.1.9', date: '2026-12-30', items: [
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
        '提示功能：对局中「提示」按钮让 AI 给出推荐落点（棋盘上金色虚线圈出），每局 3 次',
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
      '可以单机挑战三档 AI，也可以和身边的朋友同屏双人对弈，或 3 / 4 人轮流、淘汰对战。' +
      '纯本地运行、不联网、数据只存浏览器——不上传任何数据。</p>' +
      '<div class="row wrap mt" style="gap:16px">' +
      '<span class="hint">版本 <b class="gold-t">V0.4.1.1</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：单机 / 同屏双人 / 多人对战 · 纯本地存档</span>' +
      '</div></section>' +
      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +
      '<section class="panel"><h2>更新日志 <span class="dim">当前版本 V0.4.1.1（0.x 为公测阶段）</span></h2>' +
      '<div class="log">' + log + '</div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 设置页 ---------------- */
  function viewSettings() {
    var S = App.S, st = App.stats;
    var isPvp = S.mode === 'pvp';
    var isAi = S.mode === 'ai';
    var mSize = multiSizeNow();
    var mIsElim = (mSize === 4 || mSize === 6 || mSize === 8);
    return topbar('设置', '所有选项即时保存到本机', '', true) +
      '<div class="wrap narrow">' +

      '<section class="panel"><h2>界面配色 <span class="dim">（6 套低饱和色系 · 点选即时生效）</span></h2>' +
      themeCards() +
      '<div class="hint mt">只改变界面主色与棋盘底色；黑白棋子、胜负标记不变。选择会记在本机，恢复默认设置会回到暖木琥珀。</div></section>' +

      '<section class="panel"><h2>开局默认参数 <span class="dim">（开始菜单同款，改这里也一样）</span></h2>' +
      '<div class="form-grid">' +
      field('AI 难度',
        '<div class="seg">' + seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], S.difficulty) + '</div>',
        !isAi ? '非人机模式没有 AI，此项暂不生效' : '影响人机对战时 AI 的水平') +
      field('执子',
        '<div class="seg">' + seg('playerColor', [['black', '执黑先手'], ['white', '执白后手'], ['random', '随机']], S.playerColor, !isAi || Number(S.handicap) > 0) + '</div>',
        !isAi ? '仅人机模式生效（已置灰）' : (Number(S.handicap) > 0 ? '选了让子：你固定执黑（已置灰）' : '人机模式生效；随机在开局时决定')) +
      field('让子（人机）',
        '<div class="seg">' + seg('handicap', [['0', '无'], ['2', '让二子'], ['3', '让三子']], String(S.handicap), !isAi) + '</div>',
        !isAi ? '仅人机模式生效（已置灰）' : '让二子 = 天元 + (D4)；让三子再加 (L12)；AI 执白先行') +
      field('默认模式', '<div class="seg">' + seg('mode', [['ai', '人机对战'], ['pvp', '双人对战'], ['multi', '多人对战']], S.mode) + '</div>',
        '打开开始菜单时预选的模式') +
      field('多人人数',
        '<div class="seg">' + seg('multiSize', [[3, '3 人 · 轮流'], [4, '4 人 · 淘汰'], [6, '6 人 · 轮空'], [8, '8 人 · 淘汰']], mSize) + '</div>',
        '多人对战参与人数：3 人轮流 / 4 人随机淘汰 / 6 人轮空淘汰 / 8 人单败淘汰') +
      field('淘汰赛决赛赛制',
        '<div class="seg">' + seg('multiFinal', [['bo1', '一场定胜负'], ['bo3', '三局两胜']], S.multiFinal, !mIsElim) + '</div>',
        mIsElim ? '三局两胜先赢两局夺冠，每局交换黑白' : '仅 4 / 6 / 8 人淘汰赛生效（已置灰）') +
      field('提示次数',
        '<div class="seg">' + seg('hintLimit', [['-1', '无限制'], ['3', '3 次'], ['5', '5 次'], ['10', '10 次']], String(S.hintLimit)) + '</div>',
        '对局中「提示」每局可用次数，默认无限制') +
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

      '<section class="panel"><h2>对局计时 <span class="dim">（可选 · 包干制 / 每步限时）</span></h2>' +
      switchRow('clockOn', '启用对局计时', '人机 / 双人 / 多人对战都生效：超时判负（残局练习不计时）', S.clockOn) +
      '<div class="form-grid mt">' +
      field('计时方式',
        '<div class="seg">' + seg('clockMode', [['total', '包干制'], ['move', '每步限时']], S.clockMode) + '</div>',
        S.clockOn ? (S.clockMode === 'move' ? '每步限时：每手重新计时，读秒结束超时判负' : '包干制：每方总时限用完即超时判负') : '先打开上面的「启用对局计时」') +
      (S.clockMode === 'move'
        ? field('每步时限',
          '<div class="seg">' + seg('moveSec', [[10, '10 秒'], [20, '20 秒'], [30, '30 秒']], Number(S.moveSec)) + '</div>',
          '当前：每步 ' + Number(S.moveSec) + ' 秒，最后 5 秒读秒') +
          field('提示', '<div class="hint">走一手后自动切到对方并重新开始计时；读秒结束即超时判负。</div>', '')
        : field('每方时限',
          '<div class="seg">' + seg('clockMin', [[5, '5 分钟'], [10, '10 分钟'], [15, '15 分钟']], Number(S.clockMin)) + '</div>',
          S.clockOn ? '当前：每方 ' + Number(S.clockMin) + ' 分钟包干，超时判负' : '先打开上面的「启用对局计时」')) +
      '</div>' +
      '<div class="hint mt">计时从开局起对当前行棋方走秒；打开弹窗或切到后台时暂停扣时，回来继续。</div>' +
      '</section>' +

      '<section class="panel"><h2>数据 <span class="dim">（仅存在本机浏览器）</span></h2>' +
      '<div class="stat-grid">' +
      stat(fmt(st.games), '对局总数') + stat(fmt(st.wins), 'AI 胜') +
      stat(fmt(st.losses), 'AI 负') + stat(fmt(st.draws), '和棋') +
      stat(fmt(st.pvp), '双人对局') + stat(fmt(st.multi || 0), '多人对局') +
      '</div>' +
      statsDetailHTML(st) +
      '<div class="row wrap mt">' +
      '<button class="btn danger" data-act="clear-stats">清空战绩</button>' +
      '<button class="btn" data-act="reset-settings">恢复默认设置</button>' +
      '<button class="btn ghost" data-act="export-stats">导出战绩（复制）</button>' +
      '<button class="btn" data-act="stats-card">生成战绩卡（PNG）</button>' +
      '</div></section>' +

      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 对局计时（包干制） ---------------- */
  function nowMs() { return Date.now(); }
  function fmtClock(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(s / 60);
    s = s % 60;
    return pad2(m) + ':' + pad2(s);
  }
  function fmtDur(ms) {
    var s = Math.max(0, Math.round((ms || 0) / 1000));
    var m = Math.floor(s / 60);
    s = s % 60;
    return m > 0 ? (m + ' 分 ' + pad2(s) + ' 秒') : (s + ' 秒');
  }
  function dateText(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function clockFullMs() {
    if (App.S.clockMode === 'move') {
      var s = Number(App.S.moveSec);
      if ([10, 20, 30].indexOf(s) < 0) s = 20;
      return s * 1000;
    }
    var m = Number(App.S.clockMin);
    if ([5, 10, 15].indexOf(m) < 0) m = 10;
    return m * 60000;
  }
  function clockLowMs() { return App.S.clockMode === 'move' ? 5000 : 30000; }
  function clockEnsure() {
    var G = Engine.state();
    if (!App.S.clockOn || !G || G.puzzle || G.phase !== 'playing') { clock = null; return null; }
    var moveMode = App.S.clockMode === 'move';
    if (clock && clock.G === G) {
      if (clock.mode !== App.S.clockMode) {
        clock.mode = App.S.clockMode; clock.b = clockFullMs(); clock.w = clockFullMs();
        clock.turn = G.turn; clock.last = nowMs();
      } else if (moveMode && clock.turn !== G.turn) {
        /* 每步限时：轮到新的一方时重置本步读秒 */
        clock.turn = G.turn; clock.b = clockFullMs(); clock.w = clockFullMs(); clock.last = nowMs();
      }
      return clock;
    }
    clock = { G: G, b: clockFullMs(), w: clockFullMs(), last: nowMs(), turn: G.turn, mode: App.S.clockMode };
    return clock;
  }
  function updateClockDom() {
    var c = clock;
    if (!c) return;
    var eb = $('clockB'), ew = $('clockW'), bv = $('clockBVal'), wv = $('clockWVal');
    if (!eb || !ew || !bv || !wv) return;
    var G = c.G;
    bv.textContent = fmtClock(c.b);
    wv.textContent = fmtClock(c.w);
    eb.classList.toggle('active', G.phase === 'playing' && G.turn === 1);
    ew.classList.toggle('active', G.phase === 'playing' && G.turn === 2);
    var low = clockLowMs();
    eb.classList.toggle('low', c.b <= low && G.turn === 1);
    ew.classList.toggle('low', c.w <= low && G.turn === 2);
    var tag = $('clockModeTag');
    if (tag) {
      tag.textContent = App.S.clockMode === 'move'
        ? ('每步 ' + Number(App.S.moveSec) + ' 秒' + ((G.turn === 1 ? c.b : c.w) <= 5000 ? ' · 读秒' : ''))
        : ('包干 ' + Number(App.S.clockMin) + ' 分钟');
    }
  }
  function stopClock() {
    if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
  }
  function startClock() {
    stopClock();
    var G = Engine.state();
    if (!App.S.clockOn || !G || G.puzzle || G.phase !== 'playing' || currentView() !== 'game') return;
    if (!clockEnsure()) return;
    clock.last = nowMs();
    updateClockDom();
    clockTimer = setInterval(function () { clockTick(nowMs()); }, 200);
  }
  /* 每 200ms 刷新一次：扣当前行棋方时间，归零即超时判负 */
  function clockTick(nowArg) {
    var c = clock;
    if (!c) return false;
    var G = Engine.state();
    if (!G || c.G !== G) { clock = null; return false; }
    if (currentView() !== 'game' || G.phase !== 'playing') { updateClockDom(); return false; }
    var now = nowArg || nowMs();
    var dt = now - c.last;
    c.last = now;
    if (dt < 0) dt = 0;
    /* 弹窗打开或切到后台太久（>1 秒）时暂停扣时 */
    if (dt > 1000 || modalOpen()) { updateClockDom(); return false; }
    if (G.turn === 1) c.b -= dt; else c.w -= dt;
    if ((G.turn === 1 ? c.b : c.w) <= 0) {
      var side = G.turn;
      if (side === 1) c.b = 0; else c.w = 0;
      Engine.timeout(side);
      updateClockDom();
      beep(200, 0.3, 'square', 0.06);
      hover = null;
      afterMove();
      return true;
    }
    updateClockDom();
    return false;
  }

  function multiSizeNow() {
    var n = Number(App.S.multiSize);
    return (n === 8 || n === 6 || n === 4) ? n : 3;
  }

  /* ---------------- 多人对战（3 人轮流 / 4 人 / 6 人淘汰） ---------------- */
  /* 进行中的多人赛存本机，刷新 / 重开后能接着打；结束后清掉 */
  function multiSave() {
    try {
      if (multi && multi.stage === 'running') localStorage.setItem(MULTI_SESS_KEY, JSON.stringify(multi));
      else localStorage.removeItem(MULTI_SESS_KEY);
    } catch (e) {}
  }
  function multiLoad() {
    if (multi) return multi;
    try {
      var s = JSON.parse(localStorage.getItem(MULTI_SESS_KEY) || 'null');
      if (s && s.stage === 'running' && Array.isArray(s.matches) && Array.isArray(s.names)) multi = s;
    } catch (e) {}
    return multi;
  }
  function multiMatch() {
    if (!multi || !multi.matches) return null;
    return multi.matches[multi.cur] || null;
  }
  function multiNameOf(G, color) {
    if (multi && multi.names) {
      var m = multiMatch();
      if (m) {
        var idx = color === 1 ? m.a : m.b;
        if (idx !== null && idx !== undefined && multi.names[idx]) return multi.names[idx];
      }
    }
    return color === 1 ? '黑棋' : '白棋';
  }

  function lobbyArr() {
    var size = multiSizeNow();
    if (!lobbyNames) lobbyNames = ['', '', '', '', '', '', '', ''];
    while (lobbyNames.length < size) lobbyNames.push('');
    return lobbyNames;
  }
  function lobbyByeList(size) {
    var out = [];
    (lobbyByes || []).forEach(function (x) {
      if (x >= 0 && x < size && out.indexOf(x) < 0) out.push(x);
    });
    return out.length > 2 ? out.slice(0, 2) : out;
  }
  function lobbyPreviewHTML() {
    var size = multiSizeNow();
    var names = lobbyArr();
    function nm(i) {
      var v = (names[i] || '').trim();
      return '<b>' + (v ? esc(v) : '玩家' + (i + 1)) + '</b>';
    }
    if (size === 3) {
      var base3 = '<div class="multi-sched">' +
        '<div><span class="ms-no">第 1 场</span> ' + nm(0) + '（⚫ 黑先手） vs ' + nm(1) + '（⚪ 白后手）</div>' +
        '<div><span class="ms-no">第 2 场</span> ' + nm(1) + '（⚫ 黑先手） vs ' + nm(2) + '（⚪ 白后手）</div>' +
        '<div><span class="ms-no">第 3 场</span> ' + nm(2) + '（⚫ 黑先手） vs ' + nm(0) + '（⚪ 白后手）</div>';
      if (!App.S.multiLoop) {
        return base3 + '<div class="hint mt">共 3 场，每人各下两场且黑白各先手一次；胜 2 分 / 和 1 分 / 负 0 分，按积分排出 1–3 名。</div></div>';
      }
      return base3 +
        '<div><span class="ms-no">双循环</span> 开赛时随机选 1 支队伍，与另外两队各再战一场（交换黑白）</div>' +
        '<div class="hint mt">共 5 场（基础 3 场 + 加赛 2 场），被随机选中的队伍下 4 场、另两队各下 3 场；胜 2 分 / 和 1 分 / 负 0 分，同分依次看胜场与相互胜负（两回合合计），仍相同则并列。</div></div>';
    }
    var isBo3 = App.S.multiFinal === 'bo3';
    if (size === 8) {
      return '<div class="multi-sched">' +
        '<div><span class="ms-no">四分之一决赛</span> 8 队随机抽签，两两对阵（4 场，胜者进半决赛）</div>' +
        '<div><span class="ms-no">半决赛</span> 四分之一决赛 4 位胜者两两对阵（2 场，胜者进决赛）</div>' +
        (App.S.multiThird
          ? '<div><span class="ms-no">季军赛</span> 半决赛两位负者对决，决出第 3、4 名</div>'
          : '<div><span class="ms-no">季军赛</span> 不进行（半决赛两位负者并列第 3 名）</div>') +
        '<div><span class="ms-no">决赛</span> 半决赛两位胜者对决（' + (isBo3 ? '三局两胜，先赢两局夺冠' : '一场定胜负') + '）</div>' +
        '<div class="hint mt">淘汰赛和棋则交换黑白加赛，直到分出胜负；四分之一决赛负者并列第 5 名。</div></div>';
    }
    if (size === 6) {
      var chosen = lobbyByeList(6);
      var rest = [];
      for (var i = 0; i < 6; i++) if (chosen.indexOf(i) < 0) rest.push(i);
      var byeLine = chosen.length === 2
        ? chosen.map(nm).join('、') + '（跳过首轮，直接进半决赛）'
        : '请先点选 2 支轮空队（已选 ' + chosen.length + ' / 2）';
      var restLine = chosen.length === 2
        ? rest.map(nm).join(' / ') + ' 随机抽签，两两对阵'
        : '其余 4 支队伍 随机抽签，两两对阵';
      return '<div class="multi-sched">' +
        '<div><span class="ms-no">轮空</span> ' + byeLine + '</div>' +
        '<div><span class="ms-no">首轮</span> ' + restLine + '（2 场，胜者进半决赛）</div>' +
        '<div><span class="ms-no">半决赛</span> 首轮 2 位胜者 分别 对阵 2 支轮空队（随机配对），胜者进决赛</div>' +
        (App.S.multiThird
          ? '<div><span class="ms-no">季军战</span> 半决赛两位负者对决，决出第 3、4 名</div>'
          : '<div><span class="ms-no">季军战</span> 不进行（半决赛两位负者并列第 3 名）</div>') +
        (App.S.multiFifth
          ? '<div><span class="ms-no">5~6 名战</span> 首轮两位负者对决，决出第 5、6 名</div>'
          : '<div><span class="ms-no">5~6 名战</span> 不进行（首轮两位负者并列第 5 名）</div>') +
        '<div><span class="ms-no">决赛</span> 半决赛两位胜者对决（' + (isBo3 ? '三局两胜，先赢两局夺冠' : '一场定胜负') + '）</div>' +
        '<div class="hint mt">淘汰赛和棋则交换黑白加赛，直到分出胜负。</div></div>';
    }
    if (App.S.multiDouble) {
      return '<div class="multi-sched">' +
        '<div><span class="ms-no">胜者组半决赛</span> 4 队随机抽签两两对阵（2 场，负者掉入败者组）</div>' +
        '<div><span class="ms-no">败者组首轮</span> 两场胜者组半决赛的负者对决，负者两败淘汰（第 4 名）</div>' +
        '<div><span class="ms-no">胜者组决赛</span> 两场胜者组半决赛的胜者对决（一场定胜负），胜者直通总决赛</div>' +
        '<div><span class="ms-no">败者组决赛</span> 败者组首轮胜者 vs 胜者组决赛负者，负者两败淘汰（第 3 名）</div>' +
        '<div><span class="ms-no">总决赛</span> 胜者组冠军 vs 败者组冠军（' + (isBo3 ? '三局两胜，先赢两局夺冠' : '一场定胜负') + '）</div>' +
        (App.S.multiReset
          ? '<div><span class="ms-no">重置赛</span> 若败者组冠军赢下首场总决赛，双方各 1 败，再加赛一场' + (isBo3 ? '三局两胜' : '') + '决胜（交换黑白）</div>'
          : '<div><span class="ms-no">重置赛</span> 不进行（首场总决赛胜者直接夺冠）</div>') +
        '<div><span class="ms-no">季军赛</span> 双败赛制下隐藏、不进行（败者组决赛负者第 3 名，败者组首轮负者第 4 名）</div>' +
        '<div class="hint mt">所有队伍两败才淘汰，一败仅掉入败者组；淘汰赛和棋则交换黑白加赛，直到分出胜负。</div></div>';
    }
    return '<div class="multi-sched">' +
      '<div><span class="ms-no">半决赛</span> 随机抽签，两两对战（' + nm(0) + ' / ' + nm(1) + ' / ' + nm(2) + ' / ' + nm(3) + '）</div>' +
      (App.S.multiThird
        ? '<div><span class="ms-no">季军赛</span> 半决赛两位负者对决，决出第 3、4 名</div>'
        : '<div><span class="ms-no">季军赛</span> 不进行（半决赛两位负者并列第 3 名）</div>') +
      '<div><span class="ms-no">决赛</span> 半决赛两位胜者对决（' + (isBo3 ? '三局两胜，先赢两局夺冠' : '一场定胜负') + '）</div>' +
      '<div class="hint mt">淘汰赛和棋则交换黑白加赛，直到分出胜负；' +
      (App.S.multiThird ? '最终完整排出冠军、亚军、季军、第四名。' : '最终排出冠军、亚军，两位半决赛负者并列第 3 名。') + '</div></div>';
  }
  function refreshLobbyPreview() {
    var el = $('lobbyPreview');
    if (el) el.innerHTML = lobbyPreviewHTML();
  }
  function viewMultiLobby() {
    var size = multiSizeNow();
    var names = lobbyArr();
    var inputs = '';
    for (var i = 0; i < size; i++) {
      inputs += '<label class="name-field"><span class="nf-no">' + (i + 1) + '</span>' +
        '<input type="text" maxlength="10" autocomplete="off" spellcheck="false" data-lobby-name="' + i + '" value="' +
        esc(names[i] || '') + '" placeholder="玩家 ' + (i + 1) + ' 的名字" aria-label="玩家 ' + (i + 1) + ' 的名字"></label>';
    }
    var byeHTML = '';
    if (size === 6) {
      var chosen = lobbyByeList(6);
      var bbtns = '';
      for (var k = 0; k < 6; k++) {
        var bnm = (names[k] || '').trim() || ('玩家 ' + (k + 1));
        bbtns += '<button type="button" class="btn bye-btn' + (chosen.indexOf(k) >= 0 ? ' on' : '') +
          '" data-act="lobby-bye" data-idx="' + k + '" aria-pressed="' + (chosen.indexOf(k) >= 0 ? 'true' : 'false') + '">' + esc(bnm) + '</button>';
      }
      byeHTML = '<div class="bye-pick"><div class="bye-title">选择 2 支轮空队 <span class="dim">（点选 / 取消；其余 4 队随机抽签打首轮）</span></div>' +
        '<div class="bye-grid" id="byeGrid">' + bbtns + '</div>' +
        '<div class="hint mt" id="byeHint">已选 ' + chosen.length + ' / 2' +
        (chosen.length ? '：' + chosen.map(function (x) { return esc((names[x] || '').trim() || ('玩家 ' + (x + 1))); }).join('、') : '') + '</div></div>';
    }
    var recent = App.recentPlayers || [];
    var lastN = (App.lastMulti && App.lastMulti.names) || [];
    var recentHTML = '';
    if (recent.length || lastN.length) {
      recentHTML = '<div class="recent-players mt">' +
        (recent.length ? '<div class="hint">常用玩家（点击填入第一个空位）</div><div class="recent-chips">' +
          recent.map(function (nm) {
            return '<button type="button" class="btn ghost chip-btn" data-act="lobby-fill-name" data-name="' + esc(nm) + '">' + esc(nm) + '</button>';
          }).join('') + '</div>' : '') +
        (lastN.length ? '<div class="row wrap mt"><span class="hint">上届名单：' + esc(lastN.join('、')) + '</span>' +
          '<button class="btn ghost" data-act="lobby-use-last">填入上届名单</button>' +
          '<button class="btn" data-act="lobby-rematch">一键复赛</button></div>' : '') +
        '</div>';
    }
    return topbar('多人对战', '先填好每位玩家的名字 · 再开始对战', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>选择人数</h2>' +
      '<div class="seg">' + seg('multiSize', [[3, '3 人 · 轮流对战'], [4, '4 人 · 随机淘汰'], [6, '6 人 · 轮空淘汰'], [8, '8 人 · 淘汰赛']], size) + '</div>' +
      ((size === 4 || size === 6 || size === 8)
        ? '<div class="row wrap mt"><span class="hint">' + (size === 4 && App.S.multiDouble ? '总决赛赛制' : '决赛赛制') + '</span><div class="seg">' +
          seg('multiFinal', [['bo1', '一场定胜负'], ['bo3', '三局两胜']], App.S.multiFinal) + '</div>' +
          '<span class="hint">' + (size === 4 && App.S.multiDouble
            ? '三局两胜仅用于总决赛（含重置赛），胜者组决赛等仍一场定胜负'
            : '三局两胜先赢两局夺冠，每局交换黑白') + '</span></div>'
        : '') +
      (size === 3
        ? '<div class="mt">' + switchRow('multiLoop', '双循环', '开赛随机选 1 支队伍，与另外两队各交战两次（交换黑白），共 5 场', App.S.multiLoop) + '</div>'
        : '') +
      (size === 4
        ? '<div class="mt">' +
          switchRow('multiDouble', '双败赛制', '开启后所有队伍两败才淘汰：一败掉入败者组，两败才出局', App.S.multiDouble) +
          (App.S.multiDouble
            ? switchRow('multiReset', '总决赛重置赛', '败者组冠军赢下首场总决赛后双方各 1 败，再加赛一场决胜（关闭则首场胜者直接夺冠）', App.S.multiReset) +
              '<div class="hint mt">双败赛制下「季军赛」已隐藏且无法开启：败者组决赛负者为第 3 名，败者组首轮负者为第 4 名。</div>'
            : switchRow('multiThird', '季军赛', '半决赛两位负者再打一场，决出第 3 / 4 名（关闭则并列第 3 名）', App.S.multiThird)) +
          '</div>'
        : '') +
      (size === 6
        ? '<div class="mt">' +
          switchRow('multiThird', '季军战', '半决赛两位负者再打一场，决出第 3 / 4 名（关闭则并列第 3 名）', App.S.multiThird) +
          switchRow('multiFifth', '5~6 名战', '首轮两位负者再打一场，决出第 5 / 6 名（关闭则并列第 5 名）', App.S.multiFifth) +
          '</div>'
        : '') +
      (size === 8
        ? '<div class="mt">' +
          switchRow('multiThird', '季军赛', '半决赛两位负者再打一场，决出第 3 / 4 名（关闭则并列第 3 名）', App.S.multiThird) +
          '</div>'
        : '') +
      '<div class="hint mt">' + (size === 3
        ? (App.S.multiLoop
          ? '3 人轮流 + 双循环：基础 3 场每人各执黑一次，再加赛 2 场（随机 1 队与另两队各再战一场），共 5 场。'
          : '3 人轮流：1 打 2 → 2 打 3 → 1 打 3，每场黑白轮换先手。')
        : (size === 4
          ? (App.S.multiDouble
            ? '4 人双败淘汰：胜者组半决赛 2 场 → 败者组首轮 → 胜者组决赛 → 败者组决赛 → 总决赛；两败才淘汰。'
            : '4 人随机抽签：两两半决赛 → ' + (App.S.multiThird ? '季军赛 → ' : '') + '决赛；淘汰赛和棋换色加赛。')
          : (size === 8
            ? '8 人单败淘汰：四分之一决赛 4 场 → 半决赛 2 场 → ' + (App.S.multiThird ? '季军赛 → ' : '') + '决赛；可选决赛三局两胜，和棋换色加赛。'
            : '6 人轮空淘汰：自定义 2 支轮空队，其余 4 队随机打首轮 → 胜者与轮空队打半决赛 → 决赛；可选季军战与 5~6 名战。'))) + '</div></section>' +
      '<section class="panel"><h2>玩家名字 <span class="dim">（每人填一个，不能重名）</span></h2>' +
      '<div class="name-grid' + (size === 4 ? ' four' : (size === 8 ? ' eight' : '')) + '">' + inputs + '</div>' +
      recentHTML +
      byeHTML +
      '<div class="multi-preview" id="lobbyPreview">' + lobbyPreviewHTML() + '</div>' +
      '<div class="row wrap mt">' +
      '<button class="btn primary big" data-act="multi-start">' + ico('play') + '开始对战</button>' +
      '<button class="btn ghost" data-nav="">返回首页</button>' +
      '</div>' +
      '<div class="hint mt">每场结束后提示下一场；全部结束后自动生成本届排行榜，并保存到「多人排行」记录。</div>' +
      '</section>' +
      '<footer class="foot"><a class="foot-link" href="#/multi-rank">查看多人排行记录</a> · ' +
      '<a class="foot-link" href="#/">← 回到开始菜单</a></footer>' +
      '</div>';
  }

  function buildMultiSession(names, byes) {
    var size = names.length;
    var s = {
      id: 'ms' + Date.now() + Math.floor(Math.random() * 1000),
      time: Date.now(), size: size, names: names.slice(), matches: [], cur: 0, stage: 'running',
      finalBo: App.S.multiFinal === 'bo3' ? 3 : 1,
      byes: null,
      double: size === 4 && !!App.S.multiDouble,
      reset: size === 4 && !!App.S.multiDouble && !!App.S.multiReset,
      loop: size === 3 && !!App.S.multiLoop,
      extra: null,
      /* 双败赛制下季军战隐藏且强制关闭 */
      thirdOn: (size === 4 && !!App.S.multiDouble) ? false : !!App.S.multiThird,
      fifthOn: !!App.S.multiFifth
    };
    /* a = 本场执黑（先手）的玩家序号，b = 执白（后手）；type 供 6 人赛对阵填充与排名使用 */
    function mk(label, a, b, bo, type) {
      return {
        label: label, a: a, b: b, type: type || '',
        winner: undefined, loser: undefined, draw: false, played: false, reason: '', moves: 0,
        elapsed: 0, startAt: 0, bo: bo || 1, series: null, gameResults: []
      };
    }
    function shuffle(arr) {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    }
    if (size === 3) {
      s.matches = [
        mk('第 1 场', 0, 1),
        mk('第 2 场', 1, 2),
        mk('第 3 场', 2, 0)
      ];
      if (s.loop) {
        /* 双循环：随机选 1 队，与另外两队各再战一场（交换黑白） */
        var extra = Math.floor(Math.random() * 3);
        s.extra = extra;
        for (var e = 0; e < 3; e++) {
          if (e === extra) continue;
          var firstBlack = (e === (extra + 1) % 3) ? extra : e;
          s.matches.push(mk('加赛 ' + (s.matches.length - 2), firstBlack === extra ? e : extra, firstBlack));
        }
      }
    } else if (size === 4) {
      var order = shuffle([0, 1, 2, 3]);
      if (s.double) {
        /* 4 人双败：胜者组半决赛 2 场 → 败者组首轮 → 胜者组决赛 → 败者组决赛 → 总决赛（重置赛按需追加） */
        s.matches = [
          mk('胜者组半决赛 1', order[0], order[1], 1, 'wb1'),
          mk('胜者组半决赛 2', order[2], order[3], 1, 'wb2'),
          mk('败者组首轮', null, null, 1, 'lb1'),
          mk('胜者组决赛', null, null, 1, 'wbf'),
          mk('败者组决赛', null, null, 1, 'lbf'),
          mk('总决赛', null, null, s.finalBo, 'gf')
        ];
      } else {
        s.matches = [
          mk('半决赛 1', order[0], order[1], 1, 'sf'),
          mk('半决赛 2', order[2], order[3], 1, 'sf')
        ];
        if (App.S.multiThird) s.matches.push(mk('季军赛', null, null, 1, 'third'));
        s.matches.push(mk('决赛', null, null, s.finalBo, 'final'));
      }
    } else if (size === 8) {
      /* 8 人单败淘汰：8 队随机抽签打四分之一决赛 4 场 → 半决赛 2 场 → 可选季军赛 → 决赛（可选三局两胜） */
      var order8 = shuffle([0, 1, 2, 3, 4, 5, 6, 7]);
      s.matches = [
        mk('四分之一决赛 1', order8[0], order8[1], 1, 'qf'),
        mk('四分之一决赛 2', order8[2], order8[3], 1, 'qf'),
        mk('四分之一决赛 3', order8[4], order8[5], 1, 'qf'),
        mk('四分之一决赛 4', order8[6], order8[7], 1, 'qf'),
        mk('半决赛 1', null, null, 1, 'sf'),
        mk('半决赛 2', null, null, 1, 'sf')
      ];
      if (App.S.multiThird) s.matches.push(mk('季军赛', null, null, 1, 'third'));
      s.matches.push(mk('决赛', null, null, s.finalBo, 'final'));
    } else {
      /* 6 人轮空淘汰：自定义 2 支轮空队；其余 4 队随机两两打首轮；首轮胜者随机对阵 2 支轮空队打半决赛 */
      var byeArr = shuffle((byes || []).slice(0, 2));
      var rest = [];
      for (var k = 0; k < 6; k++) if (byeArr.indexOf(k) < 0) rest.push(k);
      shuffle(rest);
      s.byes = [byeArr[0], byeArr[1]];
      s.matches = [
        mk('首轮 1', rest[0], rest[1], 1, 'r1'),
        mk('首轮 2', rest[2], rest[3], 1, 'r1'),
        mk('半决赛 1', null, byeArr[0], 1, 'sf'),
        mk('半决赛 2', null, byeArr[1], 1, 'sf')
      ];
      if (App.S.multiFifth) s.matches.push(mk('5~6 名战', null, null, 1, 'fifth'));
      if (App.S.multiThird) s.matches.push(mk('季军战', null, null, 1, 'third'));
      s.matches.push(mk('决赛', null, null, s.finalBo, 'final'));
    }
    return s;
  }

  function startMultiFromLobby() {
    var size = multiSizeNow();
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
      byes = lobbyByeList(6);
      if (byes.length !== 2) { toast('请先选择 2 支轮空队（其余 4 队随机抽签打首轮）'); return; }
    }
    multi = buildMultiSession(names, byes);
    App.rememberMulti(names, byes || []);
    lobbyNames = null;
    lobbyByes = [];
    startCurrentMultiMatch(false, true);
  }

  /* swap: 交换本场黑白（bo3 下一局 / 4 人淘汰赛加赛换色）；fresh: 重开本场（清零本场累计） */
  function startCurrentMultiMatch(swap, fresh) {
    if (!multi) return;
    var m = multi.matches[multi.cur];
    if (!m || m.a === null || m.a === undefined || m.b === null || m.b === undefined) return;
    if (swap) { var t = m.a; m.a = m.b; m.b = t; }
    if (fresh) {
      m.elapsed = 0; m.moves = 0; m.gameResults = []; m.winner = undefined; m.loser = undefined;
      m.draw = false; m.reason = ''; m.series = null; m.played = false;
    }
    m.startAt = Date.now();
    stopAI();
    hover = null;
    hintPoint = null;
    clock = null;
    Engine.newGame({ mode: 'multi', difficulty: 'normal', playerColor: 'black', hintLimit: App.S.hintLimit });
    multiSave();
    App.persistGame();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  function multiEndMatch(G) {
    if (!multi) return;
    var m = multi.matches[multi.cur];
    if (!m) return;
    var names = multi.names;
    var gameElapsed = Math.max(0, Date.now() - (m.startAt || Date.now()));
    var isDraw = G.winner === 0 || G.overBy === 'draw';
    var winnerIdx = isDraw ? -1 : (G.winner === 1 ? m.a : m.b);
    var reason = G.overBy === 'timeout' ? '超时判负'
      : G.overBy === 'resign' ? '认输'
      : G.overBy === 'draw' ? '棋盘下满和棋' : '连成五子';
    var isBo3Final = ((multi.size === 4 || multi.size === 6 || multi.size === 8) && m.bo === 3);

    m.elapsed = (m.elapsed || 0) + gameElapsed;
    m.moves = (m.moves || 0) + G.moves.length;
    m.reason = reason;

    /* 三局两胜（4 / 6 / 8 人赛的决赛 / 双败总决赛与重置赛）：先赢两局者赢下该轮；每局交换黑白；和棋不计大比分但计为已进行的局 */
    if (isBo3Final) {
      m.gameResults = m.gameResults || [];
      m.gameResults.push({ winner: winnerIdx, moves: G.moves.length, elapsed: gameElapsed, gameId: lastRecordId || '' });
      var wA = 0, wB = 0;
      m.gameResults.forEach(function (r) { if (r.winner === m.a) wA++; else if (r.winner === m.b) wB++; });
      var gno = m.gameResults.length;
      if (wA < 2 && wB < 2) {
        var resTxt = winnerIdx < 0 ? '本局和棋'
          : (esc(names[winnerIdx]) + '（' + (winnerIdx === m.a ? '⚫ 黑' : '⚪ 白') + '）获胜');
        if (winnerIdx >= 0) winJingle(); else drawTone();
        showModal(esc(m.label) + ' · 第 ' + gno + ' 局结束',
          '<p class="muted">' + resTxt + '（' + esc(reason) + ' · ' + G.moves.length + ' 手 · 本局用时 ' + fmtDur(gameElapsed) + '）</p>' +
          '<p class="muted">三局两胜大比分：<b>' + esc(names[m.a]) + ' ' + wA + ' : ' + wB + ' ' + esc(names[m.b]) + '</b></p>' +
          '<p class="muted">下一局交换黑白：<b>' + esc(names[m.b]) + '</b>（⚫ 先手） vs <b>' + esc(names[m.a]) + '</b>（⚪ 后手）</p>', [
            { label: '开始第 ' + (gno + 1) + ' 局', cls: 'primary', fn: function () { startCurrentMultiMatch(true, false); } }
          ]);
        multiSave();
        return;
      }
      m.winner = wA >= 2 ? m.a : m.b;
      m.loser = m.winner === m.a ? m.b : m.a;
      m.series = { aName: names[m.a], bName: names[m.b], aWin: wA, bWin: wB };
      m.played = true;
      m.draw = false;
      winJingle();
    } else {
      /* 淘汰赛（4 人 / 6 人 / 8 人，含胜者组 / 败者组 / 季军赛 / 5~6 名战）：和棋必须换色加赛，直到分出胜负 */
      if (isDraw && (multi.size === 4 || multi.size === 6 || multi.size === 8)) {
        drawTone();
        showModal('和棋 · 需要加赛',
          '<p class="muted">' + esc(m.label) + '：' + esc(names[m.a]) + '（⚫ 黑） vs ' + esc(names[m.b]) +
          '（⚪ 白）和棋。淘汰赛必须分出胜负，将交换黑白再赛一场。</p>', [
            { label: '交换黑白，开始加赛', cls: 'primary', fn: function () { startCurrentMultiMatch(true, false); } }
          ]);
        multiSave();
        return;
      }
      m.winner = winnerIdx;
      m.loser = isDraw ? -1 : (winnerIdx === m.a ? m.b : m.a);
      m.draw = isDraw;
      m.played = true;
    }

    var byType = function (tp) { return multi.matches.filter(function (x) { return x.type === tp; }); };

    /* 4 人双败：按胜负关系逐轮填充后续对阵；败者组冠军赢下首场总决赛时按开关决定是否加赛重置赛 */
    if (multi.size === 4 && multi.double) {
      var wb1 = byType('wb1')[0], wb2 = byType('wb2')[0], lb1 = byType('lb1')[0];
      var wbF = byType('wbf')[0], lbF = byType('lbf')[0], gf = byType('gf')[0];
      var slotEmpty = function (x) { return x && (x.a === null || x.a === undefined); };
      if (wb1 && wb2 && wb1.played && wb2.played) {
        if (slotEmpty(lb1)) { lb1.a = wb1.loser; lb1.b = wb2.loser; }
        if (slotEmpty(wbF)) { wbF.a = wb1.winner; wbF.b = wb2.winner; }
      }
      if (lb1 && wbF && lb1.played && wbF.played) {
        if (slotEmpty(lbF)) { lbF.a = lb1.winner; lbF.b = wbF.loser; }
      }
      if (lbF && wbF && lbF.played && wbF.played) {
        if (slotEmpty(gf)) { gf.a = wbF.winner; gf.b = lbF.winner; gf.bo = multi.finalBo; }
      }
      if (gf && gf.played && lbF && lbF.winner === gf.winner && multi.reset && !byType('gf2').length) {
        multi.matches.push({
          label: '总决赛 · 重置赛', a: gf.b, b: gf.a, type: 'gf2',
          winner: undefined, loser: undefined, draw: false, played: false, reason: '', moves: 0,
          elapsed: 0, startAt: 0, bo: multi.finalBo, series: null, gameResults: []
        });
      }
    } else if (multi.size === 4) {
      /* 4 人单败：两场半决赛打完后，生成季军赛（负者，可选）与决赛（胜者）对阵 */
      var sfs4 = byType('sf');
      if (sfs4.length === 2 && sfs4[0].played && sfs4[1].played) {
        var th4 = byType('third')[0], fin4 = byType('final')[0];
        if (th4 && !th4.played && (th4.a === null || th4.a === undefined)) { th4.a = sfs4[0].loser; th4.b = sfs4[1].loser; }
        if (fin4 && (fin4.a === null || fin4.a === undefined)) { fin4.a = sfs4[0].winner; fin4.b = sfs4[1].winner; fin4.bo = multi.finalBo; }
      }
    }

    /* 8 人单败淘汰：四分之一决赛 4 场打完后，4 位胜者填进半决赛；两场半决赛打完后，胜者进决赛、负者进季军赛 */
    if (multi.size === 8) {
      var qfs = byType('qf');
      if (qfs.length === 4 && qfs[0].played && qfs[1].played && qfs[2].played && qfs[3].played) {
        var sfs8 = byType('sf');
        if (sfs8[0] && sfs8[1] && (sfs8[0].a === null || sfs8[0].a === undefined)) {
          sfs8[0].a = qfs[0].winner; sfs8[0].b = qfs[1].winner;
          sfs8[1].a = qfs[2].winner; sfs8[1].b = qfs[3].winner;
        }
      }
      var sfs8b = byType('sf');
      if (sfs8b.length === 2 && sfs8b[0].played && sfs8b[1].played) {
        var fin8 = byType('final')[0], th8 = byType('third')[0];
        if (fin8 && (fin8.a === null || fin8.a === undefined)) { fin8.a = sfs8b[0].winner; fin8.b = sfs8b[1].winner; fin8.bo = multi.finalBo; }
        if (th8 && (th8.a === null || th8.a === undefined)) { th8.a = sfs8b[0].loser; th8.b = sfs8b[1].loser; }
      }
    }

    /* 6 人轮空淘汰：首轮两场打完后，首轮胜者分别对轮空队，首轮负者进 5~6 名战；两场半决赛打完后，胜者进决赛、负者进季军战 */
    if (multi.size === 6) {
      var r1s = byType('r1');
      if (r1s.length === 2 && r1s[0].played && r1s[1].played) {
        var sfs = byType('sf');
        if (sfs[0] && sfs[1] && (sfs[0].a === null || sfs[0].a === undefined)) {
          sfs[0].a = r1s[0].winner; sfs[0].b = multi.byes[0];
          sfs[1].a = r1s[1].winner; sfs[1].b = multi.byes[1];
        }
        var fif = byType('fifth')[0];
        if (fif && (fif.a === null || fif.a === undefined)) { fif.a = r1s[0].loser; fif.b = r1s[1].loser; }
      }
      var sfs2 = byType('sf');
      if (sfs2.length === 2 && sfs2[0].played && sfs2[1].played) {
        var fin = byType('final')[0], th = byType('third')[0];
        if (fin && (fin.a === null || fin.a === undefined)) { fin.a = sfs2[0].winner; fin.b = sfs2[1].winner; fin.bo = multi.finalBo; }
        if (th && (th.a === null || th.a === undefined)) { th.a = sfs2[0].loser; th.b = sfs2[1].loser; }
      }
    }

    var nextIdx = -1;
    for (var i = multi.cur + 1; i < multi.matches.length; i++) {
      if (!multi.matches[i].played) { nextIdx = i; break; }
    }
    if (nextIdx < 0) {
      winJingle();
      multiSave();
      finishMultiSession();
      return;
    }

    var nextM = multi.matches[nextIdx];
    var winTxt = isDraw ? '双方和棋'
      : (esc(names[m.winner !== undefined ? m.winner : winnerIdx]) + '（' + ((m.winner !== undefined ? m.winner : winnerIdx) === m.a ? '⚫ 黑' : '⚪ 白') + '）获胜');
    if (isBo3Final && m.series) winTxt = '<b>' + esc(names[m.winner]) + '</b> 三局两胜（' + m.series.aWin + ' : ' + m.series.bWin + '）获胜';
    var nextFmt = nextM.bo === 3 ? '（三局两胜）' : '';
    var body = '<p class="muted">' + esc(m.label) + '：' + winTxt + '（' + esc(isBo3Final && m.series ? '三局两胜' : reason) + ' · ' + m.moves + ' 手 · 本场用时 ' +
      fmtDur(m.elapsed) + '）</p>' +
      '<p class="muted">下一场 · ' + esc(nextM.label) + nextFmt + '：<b>' + esc(names[nextM.a]) + '</b>（⚫ 黑先手） vs <b>' +
      esc(names[nextM.b]) + '</b>（⚪ 白后手）</p>';
    if (!isBo3Final) { if (winnerIdx >= 0) winJingle(); else drawTone(); }
    showModal(esc(m.label) + '结束', body, [
      { label: '进入下一场', cls: 'primary', fn: function () { multi.cur = nextIdx; multiSave(); startCurrentMultiMatch(false, false); } }
    ]);
    multiSave();
  }

  function buildMultiRanking() {
    var names = multi.names, rows = [], i;
    if (multi.size === 3) {
      for (i = 0; i < 3; i++) rows.push({ idx: i, name: names[i], played: 0, w: 0, d: 0, l: 0, pts: 0 });
      multi.matches.forEach(function (m) {
        if (!m.played) return;
        var r1 = rows[m.a], r2 = rows[m.b];
        r1.played++; r2.played++;
        if (m.winner === -1 || m.draw) { r1.d++; r2.d++; r1.pts++; r2.pts++; }
        else {
          var wr = rows[m.winner];
          var lr = rows[m.winner === m.a ? m.b : m.a];
          wr.w++; wr.pts += 2; lr.l++;
        }
      });
      /* 相互胜负：两人之间打过多场（3 人双循环加赛）时按所有交手合计 */
      function h2h(a, b) {
        var score = 0;
        for (var x = 0; x < multi.matches.length; x++) {
          var mm = multi.matches[x];
          if (!mm.played) continue;
          var hasA = mm.a === a.idx || mm.b === a.idx;
          var hasB = mm.a === b.idx || mm.b === b.idx;
          if (hasA && hasB) {
            if (mm.winner === a.idx) score++;
            else if (mm.winner === b.idx) score--;
          }
        }
        return score > 0 ? 1 : (score < 0 ? -1 : 0);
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
    } else if (multi.size === 4) {
      var byTypeR4 = function (tp) { return multi.matches.filter(function (x) { return x.type === tp; }); };
      var wins4 = [0, 0, 0, 0], played4 = [0, 0, 0, 0];
      multi.matches.forEach(function (m) {
        if (!m.played) return;
        if (m.a !== null && m.a !== undefined && m.b !== null && m.b !== undefined) { played4[m.a]++; played4[m.b]++; }
        if (m.winner !== undefined && m.winner >= 0) wins4[m.winner]++;
      });
      var row4 = function (idx, rank, note) {
        return { idx: idx, name: names[idx], rank: rank, note: note, w: wins4[idx] || 0, played: played4[idx] || 0 };
      };
      if (multi.double) {
        /* 4 人双败：最后一场总决赛（有重置赛则以重置赛为准）定冠亚；败者组决赛负者季军（两败）、败者组首轮负者第四名（两败） */
        var gfM = byTypeR4('gf')[0], gf2M = byTypeR4('gf2')[0], lbfM = byTypeR4('lbf')[0], lb1M = byTypeR4('lb1')[0];
        var lastF = (gf2M && gf2M.played) ? gf2M : gfM;
        rows = [
          row4(lastF.winner, 1, '冠军'),
          row4(lastF.loser, 2, '亚军'),
          row4(lbfM.loser, 3, '季军'),
          row4(lb1M.loser, 4, '第四名')
        ];
      } else {
        var finM = byTypeR4('final')[0], thM = byTypeR4('third')[0], sfsM = byTypeR4('sf');
        rows = [row4(finM.winner, 1, '冠军'), row4(finM.loser, 2, '亚军')];
        if (thM && thM.played) {
          rows.push(row4(thM.winner, 3, '季军'));
          rows.push(row4(thM.loser, 4, '第四名'));
        } else {
          rows.push(row4(sfsM[0].loser, 3, '并列第 3 名'));
          rows.push(row4(sfsM[1].loser, 3, '并列第 3 名'));
        }
      }
    } else if (multi.size === 8) {
      /* 8 人单败淘汰：决赛定冠亚；季军赛定 3/4 名（关闭则并列第 3）；四分之一决赛负者并列第 5 名 */
      var byTypeR8 = function (tp) { return multi.matches.filter(function (x) { return x.type === tp; }); };
      var finM8 = byTypeR8('final')[0], thM8 = byTypeR8('third')[0];
      var sfs8R = byTypeR8('sf'), qfs8R = byTypeR8('qf');
      var wins8 = {}, played8 = {};
      multi.matches.forEach(function (m) {
        if (!m.played) return;
        if (m.a !== null && m.a !== undefined) played8[m.a] = (played8[m.a] || 0) + 1;
        if (m.b !== null && m.b !== undefined) played8[m.b] = (played8[m.b] || 0) + 1;
        if (m.winner !== undefined && m.winner >= 0) wins8[m.winner] = (wins8[m.winner] || 0) + 1;
      });
      var row8 = function (idx, rank, note) {
        return { idx: idx, name: names[idx], rank: rank, note: note, w: wins8[idx] || 0, played: played8[idx] || 0 };
      };
      rows.push(row8(finM8.winner, 1, '冠军'));
      rows.push(row8(finM8.loser, 2, '亚军'));
      if (thM8 && thM8.played) {
        rows.push(row8(thM8.winner, 3, '季军'));
        rows.push(row8(thM8.loser, 4, '第四名'));
      } else {
        rows.push(row8(sfs8R[0].loser, 3, '并列第 3 名'));
        rows.push(row8(sfs8R[1].loser, 3, '并列第 3 名'));
      }
      qfs8R.forEach(function (q) {
        rows.push(row8(q.loser, 5, '并列第 5 名'));
      });
    } else {
      /* 6 人轮空淘汰：决赛定冠亚；季军战定 3/4 名（关闭则并列第 3）；5~6 名战定 5/6 名（关闭则并列第 5） */
      var byTypeR = function (tp) { return multi.matches.filter(function (x) { return x.type === tp; }); };
      var finM6 = byTypeR('final')[0], thM6 = byTypeR('third')[0], fifM6 = byTypeR('fifth')[0];
      var sfs6 = byTypeR('sf'), r1s6 = byTypeR('r1');
      var wins6 = {}, played6 = {};
      multi.matches.forEach(function (m) {
        if (!m.played) return;
        played6[m.a] = (played6[m.a] || 0) + 1;
        played6[m.b] = (played6[m.b] || 0) + 1;
        if (m.winner !== undefined && m.winner >= 0) wins6[m.winner] = (wins6[m.winner] || 0) + 1;
      });
      var row6 = function (idx, rank, note) {
        return { idx: idx, name: names[idx], rank: rank, note: note, w: wins6[idx] || 0, played: played6[idx] || 0 };
      };
      rows.push(row6(finM6.winner, 1, '冠军'));
      rows.push(row6(finM6.loser, 2, '亚军'));
      if (thM6 && thM6.played) {
        rows.push(row6(thM6.winner, 3, '季军'));
        rows.push(row6(thM6.loser, 4, '第四名'));
      } else {
        rows.push(row6(sfs6[0].loser, 3, '并列第 3 名'));
        rows.push(row6(sfs6[1].loser, 3, '并列第 3 名'));
      }
      if (fifM6 && fifM6.played) {
        rows.push(row6(fifM6.winner, 5, '第五名'));
        rows.push(row6(fifM6.loser, 6, '第六名'));
      } else {
        rows.push(row6(r1s6[0].loser, 5, '并列第 5 名'));
        rows.push(row6(r1s6[1].loser, 5, '并列第 5 名'));
      }
    }
    rows.forEach(function (r) {
      r.tie = rows.filter(function (o) { return o.rank === r.rank; }).length > 1;
    });
    return rows;
  }

  function rankingHTML(ranking, size) {
    return '<div class="rank-list">' + ranking.map(function (r) {
      var medal = (r.rank === 4 ? '第四名' : (r.rank === 5 ? '第五名' : (r.rank === 6 ? '第六名' : ('第 ' + r.rank + ' 名'))));
      var detail;
      if (size === 3) {
        detail = (r.pts || 0) + ' 分 · ' + (r.w || 0) + ' 胜 ' + (r.d || 0) + ' 平 ' + (r.l || 0) + ' 负' +
          ((r.w || r.d || r.l) ? '' : ' · 未赛');
      } else if (size === 6) {
        var parts6 = [];
        if (r.note) parts6.push(r.note);
        if (r.w) parts6.push(r.w + ' 胜');
        detail = parts6.join(' · ') || '—';
      } else {
        var parts = [];
        if (r.note) parts.push(r.note);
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
    var rec = {
      id: 'mr' + Date.now() + Math.floor(Math.random() * 1000),
      time: Date.now(), size: multi.size, finalBo: multi.finalBo, names: multi.names.slice(),
      thirdOn: !!multi.thirdOn, fifthOn: !!multi.fifthOn,
      double: !!multi.double, reset: !!multi.reset, loop: !!multi.loop, extra: multi.extra,
      matches: multi.matches.map(function (m) {
        return {
          label: m.label,
          aName: multi.names[m.a], bName: multi.names[m.b],
          winnerName: (m.winner === -1 || m.winner === undefined || m.draw) ? '和棋' : multi.names[m.winner],
          draw: m.winner === -1 || !!m.draw, reason: m.reason || '', moves: m.moves || 0,
          elapsed: m.elapsed || 0, series: m.series || null, bo: m.bo || 1
        };
      }),
      ranking: ranking.map(function (r) {
        return { rank: r.rank, name: r.name, note: r.note || '', tie: !!r.tie, pts: r.pts || 0, w: r.w || 0, d: r.d || 0, l: r.l || 0, played: r.played || 0 };
      })
    };
    App.addMultiRecord(rec);
    multi.stage = 'done';
    multi.recordId = rec.id;
    multi.ranking = ranking;
    multiSave();
    winJingle();
    var fmtName = multi.size === 3 ? ('3 人轮流对战' + (multi.loop ? ' · 双循环' : ''))
      : (multi.size === 4
        ? (multi.double
          ? ('4 人双败淘汰 · 总决赛' + (multi.finalBo === 3 ? '三局两胜' : '一场定胜负') + ' · 重置赛' + (multi.reset ? '开' : '关'))
          : ('4 人随机淘汰' + (multi.thirdOn ? '' : '（无季军赛）') + ' · 决赛' + (multi.finalBo === 3 ? '三局两胜' : '一场定胜负')))
        : (multi.size === 8
          ? ('8 人单败淘汰' + (multi.thirdOn ? '' : '（无季军赛）') + ' · 决赛' + (multi.finalBo === 3 ? '三局两胜' : '一场定胜负'))
          : ('6 人轮空淘汰 · 季军战' + (multi.thirdOn ? '开' : '关') + ' / 5~6 名战' + (multi.fifthOn ? '开' : '关') + ' · 决赛' + (multi.finalBo === 3 ? '三局两胜' : '一场定胜负'))));
    var ruleTxt = multi.size === 3
      ? ('排名规则：积分（胜 2 / 平 1 / 负 0）→ 胜场 → 相互胜负' + (multi.loop ? '（两回合合计）' : '') + '；仍相同则并列。')
      : (multi.size === 4
        ? (multi.double
          ? ('排名规则：所有队伍两败才淘汰。总决赛胜者冠军、负者亚军' +
            (multi.reset ? '（败者组冠军赢下首场则加赛重置赛决胜）' : '（首场总决赛胜者直接夺冠，不加重置赛）') +
            '；败者组决赛负者季军、败者组首轮负者第四名；三局两胜仅用于总决赛（含重置赛）。')
          : (multi.thirdOn
            ? '排名规则：决赛胜者冠军、负者亚军；季军赛胜者季军、负者第四名；三局两胜先赢两局者夺冠。'
            : '排名规则：决赛胜者冠军、负者亚军；未开季军赛，半决赛两位负者并列第 3 名；三局两胜先赢两局者夺冠。'))
        : (multi.size === 8
          ? (multi.thirdOn
            ? '排名规则：决赛胜者冠军、负者亚军；季军赛胜者季军、负者第四名；四分之一决赛负者并列第 5 名；三局两胜先赢两局者夺冠。'
            : '排名规则：决赛胜者冠军、负者亚军；未开季军赛，半决赛两位负者并列第 3 名；四分之一决赛负者并列第 5 名；三局两胜先赢两局者夺冠。')
          : '排名规则：决赛胜者冠军、负者亚军；季军战胜者季军、负者第四名（未开季军战则并列第 3）；5~6 名战胜者第五名、负者第六名（未开则并列第 5）；三局两胜先赢两局者夺冠。'));
    showModal('本届排行榜',
      '<p class="muted">' + fmtName + ' · ' + dateText(rec.time) + '</p>' + rankingHTML(ranking, multi.size) +
      '<div class="hint mt">' + ruleTxt + ' 本届记录已保存到「多人排行」。</div>', [
        { label: '查看多人排行记录', cls: 'primary', fn: function () { nav('multi-rank'); } },
        { label: '复盘终局', cls: 'ghost', fn: function () { if (lastRecordId) nav('replay/' + lastRecordId); } },
        { label: '返回首页', cls: 'ghost', fn: function () { nav(''); } }
      ]);
  }

  function multiHallList() {
    var map = {};
    function ensure(name) {
      if (!map[name]) map[name] = { name: name, events: 0, titles: 0, podiums: 0, played: 0, w: 0, d: 0, l: 0, rate: 0 };
      return map[name];
    }
    (App.multiRecords || []).forEach(function (rec) {
      var seen = {};
      (rec.ranking || []).forEach(function (r) {
        if (!r || !r.name) return;
        var a = ensure(r.name);
        a.events++;
        seen[r.name] = 1;
        if (r.rank === 1) a.titles++;
        if (r.rank <= 2) a.podiums++;
      });
      (rec.names || []).forEach(function (nm) {
        if (nm && !seen[nm]) { ensure(nm).events++; seen[nm] = 1; }
      });
      (rec.matches || []).forEach(function (m) {
        if (!m.aName || !m.bName) return;
        var an = ensure(m.aName), bn = ensure(m.bName);
        an.played++; bn.played++;
        if (m.draw || !m.winnerName || m.winnerName === '和棋') { an.d++; bn.d++; }
        else if (m.winnerName === m.aName) { an.w++; bn.l++; }
        else if (m.winnerName === m.bName) { bn.w++; an.l++; }
        else { an.d++; bn.d++; }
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
    var list = App.multiRecords || [];
    var body;
    if (!list.length) {
      body = '<p class="muted">还没有多人对战记录。在首页选择「多人对战」，填好名字打完一届后，这里会自动保存最终排行榜。</p>' +
        '<div class="mt"><button class="btn primary" data-nav="">回首页开一届</button></div>';
    } else {
      var hall = multiHallList();
      var tab = multiRankTab === 'events' ? 'events' : 'hall';
      var tabs = '<div class="seg rank-tabs">' +
        '<button type="button" class="btn' + (tab === 'hall' ? ' on' : '') + '" data-mtab="hall" aria-pressed="' + (tab === 'hall' ? 'true' : 'false') + '">' + ico('award') + '名人堂总榜（' + hall.length + '）</button>' +
        '<button type="button" class="btn' + (tab === 'events' ? ' on' : '') + '" data-mtab="events" aria-pressed="' + (tab === 'events' ? 'true' : 'false') + '">' + ico('history') + '历届记录（' + list.length + '）</button>' +
        '</div>';
      var content;
      if (tab === 'hall') {
        content = hall.map(function (a, i) {
          var medal = '第 ' + (i + 1) + ' 名';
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
            if (m.moves) extra += ' · ' + m.moves + ' 手';
            if (m.elapsed) extra += ' · 用时 ' + fmtDur(m.elapsed);
            return '<div class="mr-match"><span class="mrm-tag">' + esc(m.label) + '</span>' +
              esc(m.aName) + '（⚫） vs ' + esc(m.bName) + '（⚪） → <b>' +
              (m.draw ? '和棋' : esc(m.winnerName) + ' 胜') + '</b>' + extra + '</div>';
          }).join('');
          var modeLabel = rec.size === 3
              ? ('3 人轮流对战' + (rec.loop ? ' · 双循环' : ''))
              : (rec.size === 4 ? ('4 人' + (rec.double ? '双败淘汰' : '随机淘汰'))
                : (rec.size === 8 ? ('8 人单败淘汰' + (rec.thirdOn === false ? '（无季军赛）' : '')) : '6 人轮空淘汰'));
            return '<div class="multi-rec">' +
            '<div class="hist-top"><b>' + (idx === 0 ? '最新一届 · ' : '') +
            modeLabel + (rec.size >= 4 && rec.finalBo === 3 ? (rec.double ? ' · 总决赛三局两胜' : ' · 决赛三局两胜') : '') +
            (rec.double ? (' · 重置赛' + (rec.reset ? '开' : '关')) : '') + '</b>' +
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

  /* ---------------- 对局页 ---------------- */
  function coordLabel(m) { return COLS.charAt(m.x) + (m.y + 1); }

  function statusHTML(G) {
    var chips = [];
    var isMulti = G.mode === 'multi';
    if (G.puzzle) chips.push('残局 · ' + G.puzzle.name);
    else if (G.mode === 'pvp') chips.push('双人对战');
    else if (isMulti) {
      chips.push('多人对战 · ' + (multi && multi.size === 8 ? ('8 人单败淘汰' + (multi.thirdOn ? '' : ' · 无季军赛'))
        : (multi && multi.size === 6 ? '6 人轮空淘汰'
          : (multi && multi.size === 4 ? (multi.double ? '4 人双败淘汰' : '4 人淘汰') : ('3 人轮流' + (multi && multi.loop ? ' · 双循环' : ''))))));
      var mm = multiMatch();
      if (mm) chips.push(mm.label);
    } else chips.push('人机 · ' + (DIFF_NAMES[G.difficulty] || '普通'));
    if (G.handicap) chips.push('让' + (G.handicap === 2 ? '二' : '三') + '子');
    chips.push('第 ' + (G.moves.length + 1) + ' 手');

    var turnTxt;
    if (G.phase === 'over') {
      if (G.overBy === 'draw') turnTxt = '棋盘已满 · 和棋';
      else if (G.overBy === 'resign') turnTxt = (isMulti ? (multiNameOf(G, G.resigned) + ' ') : (G.resigned === 1 ? '黑棋' : '白棋')) + '认输';
      else if (G.overBy === 'timeout') turnTxt = (isMulti ? (multiNameOf(G, G.timeoutBy) + ' ') : (G.timeoutBy === 1 ? '黑棋' : '白棋')) + '超时判负';
      else turnTxt = (isMulti ? (multiNameOf(G, G.winner) + ' ') : (G.winner === 1 ? '黑棋' : '白棋')) + '五连胜出';
    } else if (G.mode === 'ai' && G.turn === G.aiColor) {
      turnTxt = 'AI 思考中…（' + (G.aiColor === 1 ? '执黑' : '执白') + '）';
    } else if (G.mode === 'ai') {
      turnTxt = '轮到你落子（' + (G.playerColor === 1 ? '⚫ 执黑' : '⚪ 执白') + '）';
    } else if (isMulti && multi) {
      turnTxt = '轮到 ' + (G.turn === 1 ? '⚫ ' + multiNameOf(G, 1) + '（黑）' : '⚪ ' + multiNameOf(G, 2) + '（白）');
    } else {
      turnTxt = '轮到 ' + (G.turn === 1 ? '⚫ 玩家1（黑）' : '⚪ 玩家2（白）');
    }

    return '<div class="statusbar">' +
      chips.map(function (c) { return '<span class="chip">' + esc(c) + '</span>'; }).join('') +
      '<span class="chip turn">' + esc(turnTxt) + '</span></div>';
  }

  /* 对局计时条（设置里开启「对局计时」且非残局时显示；支持包干制与每步限时） */
  function clockHTML(G, ck) {
    if (!App.S.clockOn || G.puzzle || G.phase !== 'playing' || !ck) return '';
    var bName = G.mode === 'multi' && multi ? (' · ' + esc(multiNameOf(G, 1))) : ' · 黑棋';
    var wName = G.mode === 'multi' && multi ? (' · ' + esc(multiNameOf(G, 2))) : ' · 白棋';
    var modeTxt = App.S.clockMode === 'move'
      ? ('每步 ' + Number(App.S.moveSec) + ' 秒' + ((G.turn === 1 ? ck.b : ck.w) <= 5000 ? ' · 读秒' : ''))
      : ('包干 ' + Number(App.S.clockMin) + ' 分钟');
    return '<div class="clock-bar" id="clockBar">' +
      '<span class="clock-item' + (G.turn === 1 ? ' active' : '') + '" id="clockB">⚫ ' + bName + ' <b id="clockBVal">' + fmtClock(ck.b) + '</b></span>' +
      '<span class="clock-item' + (G.turn === 2 ? ' active' : '') + '" id="clockW">⚪ ' + wName + ' <b id="clockWVal">' + fmtClock(ck.w) + '</b></span>' +
      '<span class="clock-mode-tag" id="clockModeTag">' + modeTxt + '</span>' +
      '</div>';
  }

  function viewGame() {
    var G = Engine.state();
    var S = App.S;

    var acts =
      '<button class="btn ghost" data-nav="settings" aria-label="设置" title="设置">' + ico('settings') + '</button>' +
      '<button class="btn ghost" data-nav="about" aria-label="关于" title="关于">' + ico('info') + '</button>';

    var moves = G.moves.map(function (m, i) {
      var last = i === G.moves.length - 1;
      return '<div class="mv' + (last ? ' hl' : '') + '">' +
        '<span class="mvn">' + m.n + '.</span>' +
        '<span class="mvc ' + (m.color === 1 ? 'c-b' : 'c-w') + '">' + (m.color === 1 ? '黑' : '白') + '</span>' +
        '<span class="mvc-pos">' + coordLabel(m) + '</span></div>';
    }).join('');
    if (!moves) moves = '<div class="hint">' + (G.preset && G.preset.length ? '已按让子 / 残局摆好预置棋子，本局从这里开始。' : '还没有落子，黑棋先行。') + '</div>';

    var isMulti = G.mode === 'multi' && !!multi;
    var mm = isMulti ? multiMatch() : null;
    var clockCk = (App.S.clockOn && G.phase === 'playing' && !G.puzzle) ? clockEnsure() : null;
    var canUndo = G.phase === 'playing' && G.moves.length > 0;
    var hintLeft = typeof G.hintLeft === 'number' ? G.hintLeft : Engine.HINT_TOTAL;
    var hintUnlimited = hintLeft < 0;
    var canHint = G.phase === 'playing' && canHumanPlay() && (hintUnlimited || hintLeft > 0);
    var bar = '<div class="actionbar">' +
      '<div class="act-btns">' +
      '<button class="btn" data-act="undo"' + (canUndo ? '' : ' disabled') + '>悔棋</button>' +
      '<button class="btn" data-act="hint"' + (canHint ? '' : ' disabled') + '>' + ico('bulb') + '提示' + (hintUnlimited ? '（不限）' : (hintLeft > 0 ? '（' + hintLeft + '）' : '')) + '</button>' +
      '<button class="btn" data-act="restart">' + (isMulti ? '重开本场' : '重新开始') + '</button>' +
      '<button class="btn danger" data-act="resign"' + (G.phase === 'playing' ? '' : ' disabled') + '>认输</button>' +
      '</div>' +
      '<div class="act-hint">' +
      (G.mode === 'pvp' || G.mode === 'multi'
        ? (G.mode === 'multi' ? '多人模式：悔棋撤回一手、提示按当前行棋方推荐' : '双人模式：悔棋撤回一手')
        : '人机模式：悔棋一次撤回两手（回到你的回合）') +
      ' · 快捷键 U 悔棋 / H 提示 · 棋盘 15×15，连成五子即胜</div></div>';

    var subTxt;
    if (isMulti) subTxt = '多人对战 · ' + (multi.size === 8 ? ('8 人单败淘汰' + (multi.thirdOn ? '' : ' · 无季军赛'))
      : (multi.size === 6 ? '6 人轮空淘汰'
        : (multi.size === 4 ? (multi.double ? '4 人双败淘汰' : '4 人淘汰') : ('3 人轮流' + (multi.loop ? ' · 双循环' : ''))))) +
      (mm ? ' · ' + mm.label : '') + ' · 手数 ' + G.moves.length;
    else subTxt = (G.mode === 'pvp' ? '双人对战' : '人机 · ' + (DIFF_NAMES[G.difficulty] || '普通')) + ' · 手数 ' + G.moves.length;

    var infoRows;
    if (isMulti) {
      var stM = multi.size === 8
        ? ('8 人单败淘汰' + (multi.thirdOn ? '' : ' · 无季军赛') + ' · 决赛' + (multi.finalBo === 3 ? '三局两胜' : '一场定胜负'))
        : (multi.size === 4
          ? (multi.double
            ? ('4 人双败淘汰 · 总决赛' + (multi.finalBo === 3 ? '三局两胜' : '一场定胜负') + (multi.reset ? ' · 重置赛开' : ' · 重置赛关'))
            : ('4 人随机淘汰' + (multi.thirdOn ? '' : ' · 无季军赛') + (multi.finalBo === 3 ? ' · 决赛三局两胜' : ' · 决赛一场定胜负')))
          : (multi.size === 6
            ? ('6 人轮空淘汰 · 决赛' + (multi.finalBo === 3 ? '三局两胜' : '一场定胜负'))
            : ('3 人轮流对战' + (multi.loop ? ' · 双循环' : ''))));
      infoRows =
        '<div class="irow"><span>模式</span><b>' + stM + '</b></div>' +
        '<div class="irow"><span>赛程</span><b>第 ' + (multi.cur + 1) + ' / ' + multi.matches.length + ' 场' + (mm ? ' · ' + esc(mm.label) : '') + '</b></div>' +
        (mm ? '<div class="irow"><span>本场对阵</span><b>⚫ ' + esc(multi.names[mm.a]) + ' vs ⚪ ' + esc(multi.names[mm.b]) + '</b></div>' : '') +
        (G.phase === 'playing' ? '<div class="irow"><span>当前行棋</span><b>' + (G.turn === 1 ? '⚫ ' : '⚪ ') + esc(multiNameOf(G, G.turn)) + '</b></div>' : '');
    } else {
      infoRows =
        '<div class="irow"><span>模式</span><b>' + (G.puzzle ? ('残局练习') : (G.mode === 'pvp' ? '双人对战' : '人机对战')) + '</b></div>' +
        (G.puzzle ? '<div class="irow"><span>残局</span><b>' + esc(G.puzzle.name) + '</b></div>' : '') +
        (G.handicap ? '<div class="irow"><span>让子</span><b>让' + (G.handicap === 2 ? '二' : '三') + '子（预置黑子，AI 先走）</b></div>' : '') +
        (G.mode === 'ai'
          ? '<div class="irow"><span>难度</span><b>' + (DIFF_NAMES[G.difficulty] || '普通') + '</b></div>' +
            '<div class="irow"><span>你执</span><b>' + (G.playerColor === 1 ? '⚫ 黑' : '⚪ 白') + ((G.handicap || G.puzzle) ? '' : (G.playerColor === 1 ? '（先手）' : '（后手）')) + '</b></div>'
          : '<div class="irow"><span>玩家1</span><b>⚫ 黑（先手）</b></div>' +
            '<div class="irow"><span>玩家2</span><b>⚪ 白（后手）</b></div>');
    }

    return topbar('五子棋', subTxt, acts, true) +
      '<div class="game-main">' +
      '<div class="board-col">' +
      statusHTML(G) +
      clockHTML(G, clockCk) +
      '<div class="board-wrap" id="boardWrap"><canvas id="board" role="img" aria-label="五子棋棋盘，15×15 路"></canvas></div>' +
      bar +
      '</div>' +
      '<div class="side-col">' +
      '<div class="logbox"><div class="lt">棋谱（列 A–O · 行 1–15）</div>' +
      '<div class="llist" id="moveList">' + moves + '</div></div>' +
      '<div class="panel mini-panel"><h2>对局信息</h2>' +
      '<div class="info-rows">' +
      infoRows +
      '<div class="irow"><span>已落子</span><b>' + (G.moves.length + (G.preset ? G.preset.length : 0)) + ' / 225</b></div>' +
      '<div class="irow"><span>提示</span><b>' + (hintUnlimited ? '无限制' : ('剩 ' + hintLeft + ' 次')) + '</b></div>' +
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
    var dailyRes = null;
    if (G.puzzle && /^daily-\d{4}-\d{2}-\d{2}$/.test(String(G.puzzle.id || '')) && G.winner === G.playerColor) {
      var dm = /^daily-(\d{4}-\d{2}-\d{2})$/.exec(String(G.puzzle.id));
      if (dm) dailyRes = App.completeDaily(dm[1]);
    }
    /* 棋谱入历史（供回放 / 复盘）；多人赛附带场次与玩家信息 */
    var multiMeta = null;
    if (G.mode === 'multi' && multi && multi.matches && multi.matches[multi.cur]) {
      var cm = multi.matches[multi.cur];
      multiMeta = {
        size: multi.size,
        label: cm.label + (cm.bo === 3 ? ' 第 ' + (((cm.gameResults && cm.gameResults.length) || 0) + 1) + ' 局' : ''),
        aName: multi.names[cm.a], bName: multi.names[cm.b]
      };
    }
    if (!G.historySaved) {
      G.historySaved = true;
      lastRecordId = App.pushHistory(G, multiMeta);
      App.persistGame();
    }
    /* 多人对战：走入多人赛程结算（决赛三局两胜 / 和棋加赛 / 下一场 / 本届排行榜） */
    if (G.mode === 'multi' && multi && multi.stage === 'running') {
      if (!G.multiReported) { G.multiReported = true; multiEndMatch(G); }
      return;
    }
    if (modalOpen()) return;

    var title, body;
    if (G.overBy === 'draw') {
      title = '和棋';
    } else if (G.puzzle) {
      title = G.winner === G.playerColor ? '残局通过' : '残局失败';
    } else if (G.mode === 'ai') {
      title = G.winner === G.playerColor ? '你赢了' : '你输了';
    } else {
      title = G.winner === 1 ? '⚫ 黑棋获胜' : '⚪ 白棋获胜';
    }

    var reason = G.overBy === 'resign' ? '（认输结束）'
      : G.overBy === 'timeout' ? '（超时判负：单方时限用完）'
      : G.overBy === 'draw' ? '（棋盘下满，无人连成五子）'
      : '（连成五子）';
    body = '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">' +
      stat(G.moves.length, '总手数') +
      stat(G.puzzle ? ('残局·' + G.puzzle.name) : (G.mode === 'pvp' ? '双人' : (G.mode === 'multi' ? '多人' : (DIFF_NAMES[G.difficulty] || '普通'))), '模式') +
      stat(G.overBy === 'draw' ? '和' : (G.winner === 1 ? '黑胜' : '白胜'), '结果') +
      '</div>' +
      '<p class="hint mt">' + reason +
      (G.puzzle
        ? '，残局练习不计入战绩；可点「复盘」看 AI 对每一手的评价。' +
          (dailyRes ? ' 每日挑战已完成：连续 ' + dailyRes.streak + ' 天，累计 ' + dailyRes.total + ' 次。' : '')
        : (G.mode === 'ai'
          ? (G.winner === G.playerColor ? '，本局战绩 +1 胜。' : (G.winner === 0 ? '，记一次和棋。' : '，记一次负。'))
          : (G.mode === 'multi' ? '，多人对局已计入统计。' : '，双人对局已计入统计。'))) + '</p>';

    showModal(title, body, [
      { label: G.puzzle ? '再试一次' : '再来一局', cls: 'primary', fn: restartGame },
      { label: '复盘', cls: 'ghost', fn: function () { if (lastRecordId) nav('replay/' + lastRecordId); } },
      { label: '回首页', cls: 'ghost', fn: function () { nav(''); } }
    ]);
  }

  /* ---------------- 开局 / 重开 ---------------- */
  function startGame() {
    var S = App.S;
    if (S.mode === 'multi') {
      lobbyNames = null;
      lobbyByes = [];
      if (currentView() !== 'multi') nav('multi');
      else render();
      return;
    }
    var hc = (S.mode === 'ai' && (Number(S.handicap) === 2 || Number(S.handicap) === 3)) ? Number(S.handicap) : 0;
    stopAI();
    hover = null;
    hintPoint = null;
    clock = null;
    Engine.newGame({ mode: S.mode, difficulty: S.difficulty, playerColor: S.playerColor, handicap: hc, hintLimit: S.hintLimit });
    App.persistGame();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  function restartGame() {
    var G = Engine.state();
    if (G && G.mode === 'multi') {
      if (multi && multi.stage === 'running') { startCurrentMultiMatch(false, true); return; }
      toast('本届多人对战已结束，回首页重新开赛');
      nav('');
      return;
    }
    stopAI();
    hover = null;
    hintPoint = null;
    clock = null;
    Engine.newGame(G && G.cfg ? G.cfg : { mode: App.S.mode, difficulty: App.S.difficulty, playerColor: App.S.playerColor, hintLimit: App.S.hintLimit });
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
    clock = null;
    Engine.newGame({ mode: 'ai', difficulty: p.difficulty || 'normal', playerColor: 'black', puzzle: p, hintLimit: App.S.hintLimit });
    App.persistGame();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  /* ---------------- 棋谱回放 / 复盘 ---------------- */
  /* ---------------- 棋谱分享（V0.3.1.5：链接 + 纯本地二维码） ---------------- */
  function b64uEncode(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64uDecode(str) {
    str = String(str).replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    var bin = atob(str);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  /* 紧凑二进制：9 字节头 + 预置子(每颗 2 字节：坐标/颜色) + 每手 1 字节坐标(0..224)；黑白按首手交替还原 */
  function encodeShare(g) {
    g = g || {};
    var ms = g.moves || [], pre = g.preset || [];
    var modeN = g.mode === 'pvp' ? 1 : (g.mode === 'multi' ? 2 : 0);
    var diffN = g.difficulty === 'easy' ? 0 : (g.difficulty === 'hard' ? 2 : 1);
    var overN = g.overBy === 'draw' ? 1 : (g.overBy === 'resign' ? 2 : (g.overBy === 'timeout' ? 3 : 0));
    var firstC = ms.length && ms[0].c === 2 ? 2 : 1;
    var n = Math.min(225, ms.length), preN = Math.min(5, pre.length);
    var pzN = 0;
    if (g.puzzle) {
      var pm = /^p(\d+)$/.exec(String(g.puzzle));
      pzN = pm ? (Number(pm[1]) % 256) : 0;
    }
    var bytes = [1,
      ((modeN & 3) | ((diffN & 3) << 2) | ((overN & 3) << 4) | ((firstC === 2 ? 1 : 0) << 6)) & 255,
      (g.winner === 1 || g.winner === 2) ? g.winner : 0,
      (g.resigned === 1 || g.resigned === 2) ? g.resigned : 0,
      (g.timeoutBy === 1 || g.timeoutBy === 2) ? g.timeoutBy : 0,
      (g.playerColor === 1 || g.playerColor === 2) ? g.playerColor : 0,
      n, preN, pzN];
    for (var i = 0; i < preN; i++) {
      var p = pre[i];
      bytes.push(((p.y | 0) * 15 + (p.x | 0)) & 255);
      bytes.push(p.c === 2 ? 2 : 1);
    }
    for (var j = 0; j < n; j++) {
      bytes.push(((ms[j].y | 0) * 15 + (ms[j].x | 0)) & 255);
    }
    return b64uEncode(bytes);
  }
  function decodeShare(payload) {
    try {
      var b = b64uDecode(payload);
      if (!b || b.length < 9 || b[0] !== 1) return null;
      var flags = b[1];
      var modeN = flags & 3, diffN = (flags >> 2) & 3, overN = (flags >> 4) & 3, firstWhite = (flags >> 6) & 1;
      var mode = modeN === 1 ? 'pvp' : (modeN === 2 ? 'multi' : 'ai');
      var diff = diffN === 0 ? 'easy' : (diffN === 2 ? 'hard' : 'normal');
      var over = overN === 1 ? 'draw' : (overN === 2 ? 'resign' : (overN === 3 ? 'timeout' : 'win'));
      var moveN = b[6], preN = b[7], pzN = b[8];
      if (moveN > 225 || preN > 5 || 9 + preN * 2 + moveN !== b.length) return null;
      var pos = 9, preset = [], moves = [];
      for (var i = 0; i < preN; i++) {
        var pc = b[pos++], pcol = b[pos++];
        var px = pc % 15, py = Math.floor(pc / 15);
        if (pc >= 225 || (pcol !== 1 && pcol !== 2)) return null;
        preset.push({ x: px, y: py, c: pcol });
      }
      var firstC = firstWhite ? 2 : 1;
      for (var j = 0; j < moveN; j++) {
        var mc = b[pos++];
        if (mc >= 225) return null;
        moves.push({ x: mc % 15, y: Math.floor(mc / 15), c: (j % 2 === 0) ? firstC : 3 - firstC });
      }
      return {
        id: 'share:' + payload, ts: Date.now(), shared: true,
        mode: mode, difficulty: diff, playerColor: b[5] === 1 || b[5] === 2 ? b[5] : 0,
        winner: b[2] === 1 || b[2] === 2 ? b[2] : 0, overBy: over,
        resigned: b[3] === 1 || b[3] === 2 ? b[3] : 0,
        timeoutBy: b[4] === 1 || b[4] === 2 ? b[4] : 0,
        puzzle: pzN ? ('p' + pzN) : '', preset: preset, moves: moves
      };
    } catch (e) { return null; }
  }
  function shareLinkOf(g) {
    return location.href.split('#')[0] + '#/share/' + encodeShare(g);
  }
  function copyText(txt, okMsg) {
    if (!txt) return;
    function done() { toast(okMsg || '分享链接已复制'); }
    function fail() {
      var inp = $('shareLinkInput') || $('histExportText') || $('replayTextArea');
      if (inp && inp.select) { try { inp.select(); } catch (e) {} }
      toast('复制失败，请手动复制内容');
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(done, fail);
        return;
      }
    } catch (e) {}
    var ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
    document.body.appendChild(ta);
    var ok = false;
    try { ta.select(); ok = !!(document.execCommand && document.execCommand('copy')); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ok) done(); else fail();
  }
  function downloadTextFile(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
      toast('已开始下载 ' + name);
      return true;
    } catch (e) {
      toast('当前环境不支持直接下载，请用复制');
      return false;
    }
  }
  function openShareQR(g) {
    var link = shareLinkOf(g);
    var svg = '';
    try { svg = qrSvgHTML(link); } catch (e) { svg = ''; }
    var box = svg
      ? '<div class="share-qr" id="shareQRBox">' + svg + '</div>' +
        '<div class="hint" style="text-align:center">用手机相机或微信「扫一扫」打开同一局棋谱</div>'
      : '<div class="hint">链接较长，二维码生成失败；请直接复制下方链接分享。</div>';
    showModal('分享棋谱二维码',
      '<p class="muted">纯本地生成，不联网、不上传；对方打开链接即可逐步回放这局棋谱（不会写入对方的最近棋谱）。</p>' +
      box +
      '<input type="text" id="shareLinkInput" class="share-link" readonly value="' + esc(link) + '" aria-label="棋谱分享链接">' +
      '<div class="hint mt">链接较长时可点选中输入框手动复制。</div>', [
        { label: '复制链接', cls: 'primary', fn: function () { copyText(link); } },
        { label: '关闭', cls: 'ghost' }
      ]);
  }

  /* ---- 纯本地二维码生成（Byte 模式 · 纠错等级 M · 版本 1–20 自动，固定掩码 0；不依赖网络/外部库） ---- */
  var QR_TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346, 404, 466, 532, 581, 655, 733, 815, 901, 991, 1085];
  var QR_ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
  var QR_BLK = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
  function qrGfMul(a, b) {
    var r = 0;
    for (var i = 7; i >= 0; i--) {
      r = (r << 1) ^ ((r >>> 7) * 0x11D);
      if (((b >>> i) & 1) !== 0) r ^= a;
    }
    return r & 255;
  }
  function qrRsGen(n) {
    var poly = [1], root = 1;
    for (var i = 0; i < n; i++) {
      var next = [];
      for (var z = 0; z <= poly.length; z++) next.push(0);
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= qrGfMul(poly[j], root);
      }
      poly = next;
      root = qrGfMul(root, 2);
    }
    return poly.slice(1);
  }
  function qrRsRem(data, gen) {
    var n = gen.length, r = new Array(n);
    for (var z = 0; z < n; z++) r[z] = 0;
    for (var k = 0; k < data.length; k++) {
      var factor = data[k] ^ r[0];
      for (var i = 0; i < n - 1; i++) r[i] = r[i + 1];
      r[n - 1] = 0;
      for (var j = 0; j < n; j++) r[j] ^= qrGfMul(gen[j], factor);
    }
    return r;
  }
  function qrAlignPos(ver) {
    if (ver === 1) return [];
    var num = Math.floor(ver / 7) + 2;
    var step = Math.ceil((ver * 4 + 4) / (num * 2 - 2)) * 2;
    var res = [6];
    for (var pos = ver * 4 + 10; res.length < num; pos -= step) res.splice(1, 0, pos);
    return res;
  }
  function qrEncode(text) {
    text = String(text || '');
    var bytes = [];
    for (var ci = 0; ci < text.length; ci++) {
      var code = text.charCodeAt(ci);
      if (code < 0x80) bytes.push(code);
      else if (code < 0x800) bytes.push(0xC0 | (code >> 6), 0x80 | (code & 63));
      else bytes.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    }
    var ver = 0, dataCW = 0, ecc = 0, blocks = 0;
    for (var v = 1; v <= 20; v++) {
      var dcw = QR_TOTAL[v] - QR_ECC[v] * QR_BLK[v];
      var ccBits = v < 10 ? 8 : 16;
      if (4 + ccBits + bytes.length * 8 <= dcw * 8) { ver = v; dataCW = dcw; ecc = QR_ECC[v]; blocks = QR_BLK[v]; break; }
    }
    if (!ver) return null;
    var bits = [];
    function pushBits(val, len) { for (var b = len - 1; b >= 0; b--) bits.push((val >>> b) & 1); }
    pushBits(4, 4);
    pushBits(bytes.length, ver < 10 ? 8 : 16);
    for (var bi = 0; bi < bytes.length; bi++) pushBits(bytes[bi], 8);
    var capBits = dataCW * 8;
    var term = Math.min(4, capBits - bits.length);
    for (var t = 0; t < term; t++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var cw = [];
    for (var b0 = 0; b0 < bits.length; b0 += 8) {
      var bv = 0;
      for (var b1 = 0; b1 < 8; b1++) bv = (bv << 1) | bits[b0 + b1];
      cw.push(bv);
    }
    var pi = 0;
    while (cw.length < dataCW) { cw.push(pi % 2 === 0 ? 0xEC : 0x11); pi++; }

    var shortLen = Math.floor(dataCW / blocks), numLong = dataCW % blocks;
    var gen = qrRsGen(ecc), datBlocks = [], ecBlocks = [], off = 0;
    for (var b2 = 0; b2 < blocks; b2++) {
      var len = shortLen + (b2 >= blocks - numLong ? 1 : 0);
      var blk = cw.slice(off, off + len); off += len;
      datBlocks.push(blk);
      ecBlocks.push(qrRsRem(blk, gen));
    }
    var all = [], maxLen = shortLen + (numLong ? 1 : 0);
    for (var i2 = 0; i2 < maxLen; i2++) {
      for (var b3 = 0; b3 < blocks; b3++) if (i2 < datBlocks[b3].length) all.push(datBlocks[b3][i2]);
    }
    for (var j2 = 0; j2 < ecc; j2++) {
      for (var b4 = 0; b4 < blocks; b4++) all.push(ecBlocks[b4][j2]);
    }
    if (all.length !== QR_TOTAL[ver]) return null;

    var size = ver * 4 + 17;
    var mod = [], fn = [];
    for (var y0 = 0; y0 < size; y0++) {
      var rowM = new Uint8Array(size), rowF = new Uint8Array(size);
      mod.push(rowM); fn.push(rowF);
    }
    function setFn(x, y, dark) {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      mod[y][x] = dark ? 1 : 0; fn[y][x] = 1;
    }
    /* 定位图案（三个角）+ 分隔符 */
    var finders = [[3, 3], [size - 4, 3], [3, size - 4]];
    for (var f = 0; f < 3; f++) {
      var fcx = finders[f][0], fcy = finders[f][1];
      for (var fy = -4; fy <= 4; fy++) {
        for (var fx = -4; fx <= 4; fx++) {
          var fd = Math.max(Math.abs(fx), Math.abs(fy));
          setFn(fcx + fx, fcy + fy, fd !== 2 && fd <= 3);
        }
      }
    }
    /* 时序图案 */
    for (var ti = 8; ti < size - 8; ti++) { setFn(ti, 6, ti % 2 === 0); setFn(6, ti, ti % 2 === 0); }
    /* 校正图案 */
    var apos = qrAlignPos(ver);
    for (var ay = 0; ay < apos.length; ay++) {
      for (var ax = 0; ax < apos.length; ax++) {
        var acx = apos[ax], acy = apos[ay];
        if ((acx === 6 && acy === 6) || (acx === 6 && acy === size - 7) || (acx === size - 7 && acy === 6)) continue;
        for (var dy = -2; dy <= 2; dy++) {
          for (var dx = -2; dx <= 2; dx++) setFn(acx + dx, acy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
    /* 格式信息（纠错等级 M=0，掩码固定 0）：先占位标记功能区 */
    function drawFormat(mask) {
      var data = (0 << 3) | (mask & 7), rem = data;
      for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var fbits = ((data << 10) | rem) ^ 0x5412;
      for (var i1 = 0; i1 <= 5; i1++) setFn(8, i1, (fbits >>> i1) & 1);
      setFn(8, 7, (fbits >>> 6) & 1);
      setFn(8, 8, (fbits >>> 7) & 1);
      setFn(7, 8, (fbits >>> 8) & 1);
      for (var i3 = 9; i3 < 15; i3++) setFn(14 - i3, 8, (fbits >>> i3) & 1);
      for (var i4 = 0; i4 < 8; i4++) setFn(size - 1 - i4, 8, (fbits >>> i4) & 1);
      for (var i5 = 8; i5 < 15; i5++) setFn(8, size - 15 + i5, (fbits >>> i5) & 1);
      setFn(8, size - 8, 1);
    }
    drawFormat(0);
    /* 版本信息（版本 7 及以上） */
    if (ver >= 7) {
      var vrem = ver;
      for (var vi = 0; vi < 12; vi++) vrem = (vrem << 1) ^ ((vrem >>> 11) * 0x1F25);
      var vbits = (ver << 12) | vrem;
      for (var vb = 0; vb < 18; vb++) {
        var bit = (vbits >>> vb) & 1;
        var va = size - 11 + (vb % 3), vby = Math.floor(vb / 3);
        setFn(va, vby, bit);
        setFn(vby, va, bit);
      }
    }
    /* 数据码字按之字形填入非功能区 */
    var bitIdx = 0, totalBits = all.length * 8;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var jj = 0; jj < 2; jj++) {
          var mx = right - jj;
          var upward = ((right + 1) & 2) === 0;
          var my = upward ? size - 1 - vert : vert;
          if (!fn[my][mx]) {
            var dark = 0;
            if (bitIdx < totalBits) dark = (all[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            mod[my][mx] = dark;
            bitIdx++;
          }
        }
      }
    }
    /* 应用掩码 0：(x+y)%2===0 的模块取反（仅非功能区） */
    for (var my2 = 0; my2 < size; my2++) {
      for (var mx2 = 0; mx2 < size; mx2++) {
        if (!fn[my2][mx2] && ((mx2 + my2) % 2 === 0)) mod[my2][mx2] ^= 1;
      }
    }
    return { size: size, modules: mod };
  }
  function qrSvgHTML(text) {
    var q = qrEncode(text);
    if (!q) return '';
    var d = '';
    for (var y = 0; y < q.size; y++) {
      for (var x = 0; x < q.size; x++) {
        if (q.modules[y][x]) d += 'M' + x + ',' + y + 'h1v1h-1z';
      }
    }
    var n = q.size + 8;
    return '<svg class="qr-svg" xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ' + n + ' ' + n +
      '" width="220" height="220" role="img" aria-label="棋谱分享二维码" shape-rendering="crispEdges">' +
      '<rect x="-4" y="-4" width="' + n + '" height="' + n + '" fill="#ffffff"/>' +
      '<path d="' + d + '" fill="#000000"/></svg>';
  }

  function stopReplayPlayback() {
    if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
    replayPlaying = false;
  }
  function scheduleReplayTimer() {
    if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
    replayTimer = setInterval(function () {
      if (!replay || currentView() !== 'replay') { stopReplayPlayback(); return; }
      var total = replay.game.moves.length;
      if (replay.idx >= total) { stopReplayPlayback(); render(); return; }
      replay.idx++;
      render();
    }, Math.round(900 / replaySpeed));
  }
  function toggleReplayPlay() {
    if (!replay) return;
    if (replayPlaying) {
      stopReplayPlayback();
      render();
      return;
    }
    if (replay.idx >= replay.game.moves.length) replay.idx = 0;
    replayPlaying = true;
    scheduleReplayTimer();
    render();
  }
  function winrateSvg(r, k) {
    var total = r.game.moves.length, an = r.analysis || [];
    if (!total || an.length < total) return '';
    var W = 300, H = 80, PX = 8, PY = 8;
    var pts = an.map(function (a, i) {
      var x = total > 1 ? PX + (i / (total - 1)) * (W - 2 * PX) : W / 2;
      var y = H - PY - (Math.max(0, Math.min(100, a.winrate || 0)) / 100) * (H - 2 * PY);
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    var cx = W / 2, cy = H / 2;
    if (k > 0) {
      var a0 = an[k - 1] || { winrate: 50 };
      cx = total > 1 ? PX + ((k - 1) / (total - 1)) * (W - 2 * PX) : W / 2;
      cy = H - PY - (Math.max(0, Math.min(100, a0.winrate || 0)) / 100) * (H - 2 * PY);
    }
    return '<div class="wr-box">' +
      '<div class="wr-head"><span>黑棋胜率曲线</span><span class="dim">' + (k > 0 && an[k - 1] ? '第 ' + k + ' 手 · 黑胜率 ' + an[k - 1].winrate + '%' : '共 ' + total + ' 手') + '</span></div>' +
      '<svg class="wr-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="黑棋胜率曲线">' +
      '<line x1="' + PX + '" y1="' + (H / 2) + '" x2="' + (W - PX) + '" y2="' + (H / 2) + '" class="wr-mid"/>' +
      '<polyline points="' + pts + '" class="wr-line"/>' +
      (k > 0 ? '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="3.2" class="wr-dot"/>' : '') +
      '</svg></div>';
  }

  function resolveReplay() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    var sm = /^share\/(.+)$/.exec(h);
    if (sm) {
      var payload = '';
      try { payload = decodeURIComponent(sm[1]); } catch (e) { return null; }
      if (replay && replay.shareToken === payload) return replay;
      var sg = decodeShare(payload);
      if (!sg) return null;
      stopReplayPlayback();
      replay = { game: sg, idx: sg.moves.length, analysis: analyzeGame(sg), shareToken: payload, shared: true };
      return replay;
    }
    var m = /^replay\/(.+)$/.exec(h);
    var id = m ? decodeURIComponent(m[1]) : '';
    if (!id) return null;
    if (replay && replay.game && replay.game.id === id) return replay;
    var g = App.findHistory(id);
    if (!g) return null;
    stopReplayPlayback();
    replay = { game: g, idx: g.moves.length, analysis: analyzeGame(g) };
    return replay;
  }

  function viewReplay() {
    var r = resolveReplay();
    if (!r) {
      stopReplayPlayback();
      var isShareErr = (location.hash || '').indexOf('#/share/') === 0 || (location.hash || '').indexOf('#share/') === 0;
      return topbar('棋谱回放', isShareErr ? '分享链接无效' : '未找到这局棋谱', '', true) +
        '<div class="wrap narrow"><section class="panel"><h2>' + (isShareErr ? '分享链接无效' : '棋谱不存在') + '</h2>' +
        '<p class="hint">' + (isShareErr ? '链接可能被截断、改动了字符，或来自旧版本；请让对方重新复制完整链接。' : ('可能已被新的棋谱挤掉（只保留最近 ' + 20 + ' 局）。')) + '</p>' +
        '<button class="btn primary" data-nav="">← 回首页</button></section></div>';
    }
    var g = r.game, total = g.moves.length, k = Math.max(0, Math.min(total, r.idx));
    var mv = k > 0 ? g.moves[k - 1] : null;
    var an = k > 0 && r.analysis ? r.analysis[k - 1] : null;
    var res = g.overBy === 'draw' ? '和棋' : ((g.winner === 1 ? '⚫ 黑胜' : '⚪ 白胜') + (g.overBy === 'resign' ? '（认输）' : (g.overBy === 'timeout' ? '（超时）' : '')));
    var kind = g.puzzle ? '残局' : (g.mode === 'pvp' ? '双人对战' : (g.mode === 'multi' ? '多人对战' : ('人机 · ' + (DIFF_NAMES[g.difficulty] || '普通'))));

    var doubtN = 0, badN = 0, ratingSum = 0, keyMoves = [];
    (r.analysis || []).forEach(function (a, i) {
      if (a.tag === 'doubt') doubtN++;
      else if (a.tag === 'bad' || a.tag === 'misswin' || a.tag === 'missdef') badN++;
      if (typeof a.quality === 'number') ratingSum += a.quality;
      if (a.tag === 'bad' || a.tag === 'misswin' || a.tag === 'missdef') keyMoves.push(i + 1);
    });
    var rating = total && r.analysis && r.analysis.length ? Math.round(ratingSum / r.analysis.length) : null;

    var curHTML;
    if (!mv) {
      curHTML = '<div class="rv-analysis"><span class="dim">开局前 · 第 0 / ' + total + ' 手</span></div>';
    } else {
      var ti = TAGS[an && an.tag] || TAGS.ok;
      var showBest = an && an.best && (an.tag === 'bad' || an.tag === 'doubt' || an.tag === 'misswin' || an.tag === 'missdef');
      curHTML = '<div class="rv-analysis">' +
        '<span class="tag ' + ti[1] + '">' + ti[0] + '</span>' +
        '<span>第 ' + k + ' / ' + total + ' 手 · ' + (mv.c === 1 ? '黑' : '白') + ' ' + coordLabel(mv) + '</span>' +
        (an && typeof an.winrate === 'number' ? '<span class="dim">黑胜率 ' + an.winrate + '%</span>' : '') +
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
      '<button class="btn" data-act="replay-first"' + (k <= 0 ? ' disabled' : '') + '>开局</button>' +
      '<button class="btn" data-act="replay-prev"' + (k <= 0 ? ' disabled' : '') + '>上一步</button>' +
      '<button class="btn" data-act="replay-next"' + (k >= total ? ' disabled' : '') + '>下一步</button>' +
      '<button class="btn" data-act="replay-last"' + (k >= total ? ' disabled' : '') + '>终局</button>' +
      '</div>' +
      '<div class="rv-auto">' +
      '<button class="btn ' + (replayPlaying ? '' : 'primary') + '" data-act="replay-play"' + (total ? '' : ' disabled') + '>' + (replayPlaying ? '暂停' : '自动播放') + '</button>' +
      '<span class="hint">速度</span>' +
      '<div class="seg">' +
      [0.5, 1, 2].map(function (sp) {
        return '<button type="button" class="btn' + (replaySpeed === sp ? ' on' : '') + '" aria-pressed="' + (replaySpeed === sp ? 'true' : 'false') + '" data-act="replay-speed" data-speed="' + sp + '">' + sp + '×</button>';
      }).join('') +
      '</div>' +
      '<span class="hint">' + (replayPlaying ? '播放中 · 空格键暂停' : '支持 0.5× / 1× / 2× 速度') + '</span>' +
      '</div>' +
      '<div class="hint">键盘 ← / → 逐手切换，Home / End 跳到开局 / 终局，空格键播放 / 暂停</div>' +
      winrateSvg(r, k) +
      '<div class="rv-summary">' +
      '<div class="rv-score"><span class="dim">复盘评分</span><b>' + (rating === null ? '—' : rating) + '</b><span class="dim">/ 100</span></div>' +
      '<button class="btn ghost" data-act="replay-key"' + (keyMoves.length ? '' : ' disabled') + '>跳到关键失误' + (keyMoves.length ? '（' + keyMoves.length + '）' : '') + '</button>' +
      '</div>' +
      curHTML +
      '<div class="row wrap mt" style="gap:8px">' +
      '<button class="btn ghost" data-nav="">← 首页</button>' +
      '<button class="btn" data-act="share-copy">' + ico('link') + '复制分享链接</button>' +
      '<button class="btn" data-act="share-qr">' + ico('qr') + '分享二维码</button>' +
      '<button class="btn ghost" data-act="replay-text">导出文本棋谱</button>' +
      '</div>' +
      (g.shared ? '<div class="hint mt">来自分享的棋谱 · 可直接查看与转发，不会写入你的「最近棋谱」。</div>' : '') +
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
    if (navEl) { stopReplayPlayback(); nav(navEl.getAttribute('data-nav')); return; }

    var segEl = e.target.closest('[data-seg]');
    if (segEl) {
      if (segEl.disabled) return;
      var key = segEl.getAttribute('data-seg'), val = segEl.getAttribute('data-val');
      if (key === 'handicap') {
        val = Number(val) || 0;
        App.S.handicap = val;
        if (val > 0 && App.S.mode === 'ai') App.S.playerColor = 'black';   /* 让子固定执黑 */
      } else if (key === 'multiSize') {
        var ms = Number(val);
        App.S.multiSize = (ms === 8 || ms === 6 || ms === 4) ? ms : 3;
        lobbyNames = null;
        lobbyByes = [];
      } else if (key === 'clockMin') {
        App.S.clockMin = ([5, 10, 15].indexOf(Number(val)) >= 0) ? Number(val) : 10;
        clock = null;
      } else if (key === 'clockMode') {
        App.S.clockMode = val === 'move' ? 'move' : 'total';
        clock = null;
      } else if (key === 'moveSec') {
        App.S.moveSec = ([10, 20, 30].indexOf(Number(val)) >= 0) ? Number(val) : 20;
        clock = null;
      } else if (key === 'hintLimit') {
        App.S.hintLimit = ([-1, 3, 5, 10].indexOf(Number(val)) >= 0) ? Number(val) : -1;
      } else {
        App.S[key] = val;
      }
      App.saveSet();
      beep(600, 0.05, 'square', 0.03);
      render();
      return;
    }

    var mtabEl = e.target.closest('[data-mtab]');
    if (mtabEl) {
      multiRankTab = mtabEl.getAttribute('data-mtab') === 'events' ? 'events' : 'hall';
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
      /* 4 人双败赛制下季军赛隐藏且无法打开 */
      if (tk === 'multiThird' && multiSizeNow() === 4 && App.S.multiDouble) { toast('双败赛制下季军赛已隐藏，无法开启'); return; }
      App.S[tk] = !App.S[tk];
      if (tk === 'clockOn') clock = null;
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
      case 'multi-start': startMultiFromLobby(); break;
      case 'lobby-bye': {
        var bi = Number(actEl.getAttribute('data-idx'));
        if (!(bi >= 0 && bi < 6)) break;
        var curByes = lobbyByeList(6);
        var at = curByes.indexOf(bi);
        if (at >= 0) curByes.splice(at, 1);
        else if (curByes.length >= 2) { toast('只能选择 2 支轮空队，请先取消已选的一支'); break; }
        else curByes.push(bi);
        lobbyByes = curByes;
        beep(600, 0.05, 'square', 0.03);
        render();
        break;
      }
      case 'clear-multi':
        showModal('清空多人排行记录', '<p class="muted">确定清空全部历届多人对战排行榜记录吗？名人堂总榜也会一起清空，此操作不可恢复。</p>', [
          { label: '清空', cls: 'danger', fn: function () { App.clearMultiRecords(); multiRankTab = 'hall'; toast('多人排行记录已清空'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      case 'resume-game': clock = null; nav('game'); break;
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
        var hUnlim = typeof Gh.hintLeft !== 'number' || Gh.hintLeft < 0;
        if (!hUnlim && (Gh.hintLeft || 0) <= 0) { toast('本局提示次数已用完（可在开赛前设置提示次数）'); break; }
        var hm = null;
        try { hm = AI.chooseMove(Gh, 'hard'); } catch (err) { hm = null; }
        if (!hm || Gh.board[hm.y * N + hm.x] !== 0) { toast('暂时给不出推荐点'); break; }
        if (!hUnlim) Gh.hintLeft = (Gh.hintLeft || 0) - 1;
        hintPoint = { x: hm.x, y: hm.y };
        App.persistGame();
        beep(720, 0.06, 'sine', 0.035);
        toast('推荐落点：' + coordLabel(hm) + '（' + (hUnlim ? '无限制' : ('剩余 ' + Gh.hintLeft + ' 次')) + '，金色虚线圈）');
        render();
        break;
      }
      case 'start-puzzle':
        startPuzzle(actEl.getAttribute('data-id'));
        break;
      case 'start-daily':
        startPuzzle('daily-' + App.todayKey());
        break;
      case 'del-custom-puzzle': {
        var dpId = actEl.getAttribute('data-id');
        showModal('删除自定义残局', '<p class="muted">确定删除这个本地自定义残局吗？</p>', [
          { label: '删除', cls: 'danger', fn: function () { App.deleteCustomPuzzle(dpId); toast('残局已删除'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      }
      case 'ws-turn': {
        var wt = Number(actEl.getAttribute('data-val'));
        workshopInit().turn = wt === 2 ? 2 : 1;
        render();
        break;
      }
      case 'ws-brush': {
        var wb = Number(actEl.getAttribute('data-val'));
        workshopInit().brush = (wb === 1 || wb === 2) ? wb : 0;
        render();
        break;
      }
      case 'ws-cell': {
        var wd = workshopInit();
        var wx = Number(actEl.getAttribute('data-x')), wy = Number(actEl.getAttribute('data-y'));
        if (!(wx >= 0 && wx < N && wy >= 0 && wy < N)) break;
        var wkey = wy * 15 + wx;
        if (wd.brush === 0) delete wd.stones[wkey];
        else wd.stones[wkey] = wd.brush;
        render();
        break;
      }
      case 'ws-clear':
        workshopInit().stones = {};
        toast('棋盘已清空');
        render();
        break;
      case 'ws-save': {
        var wsd = workshopInit();
        var wname = String(wsd.name || '').trim();
        var wstones = Object.keys(wsd.stones).map(function (k) {
          return { x: Number(k) % 15, y: Math.floor(Number(k) / 15), c: wsd.stones[k] };
        });
        if (!wstones.length) { toast('至少摆放 1 颗棋子才能保存'); break; }
        if (!wname) { toast('请先填写残局名称'); break; }
        var saved = App.addCustomPuzzle({ name: wname, turn: wsd.turn, stones: wstones });
        if (!saved) { toast('保存失败：残局内容无效'); break; }
        workshopDraft = null;
        toast('残局已保存：' + saved.name);
        render();
        break;
      }
      case 'lobby-fill-name': {
        var fnm = actEl.getAttribute('data-name') || '';
        var arrF = lobbyArr(), slot = -1;
        for (var fi = 0; fi < multiSizeNow(); fi++) {
          if (!String(arrF[fi] || '').trim()) { slot = fi; break; }
        }
        if (slot < 0) { toast('名单已填满，可修改输入框或清空后再点'); break; }
        arrF[slot] = fnm;
        beep(600, 0.05, 'square', 0.03);
        render();
        break;
      }
      case 'lobby-use-last': {
        var lastUse = (App.lastMulti && App.lastMulti.names) || [];
        if (lastUse.length !== multiSizeNow()) {
          toast('上届是 ' + (lastUse.length || '未知') + ' 人，请先把人数切到 ' + lastUse.length + ' 人');
          break;
        }
        lobbyNames = lastUse.slice();
        if (multiSizeNow() === 6 && App.lastMulti.byes && App.lastMulti.byes.length === 2) lobbyByes = App.lastMulti.byes.slice();
        toast('已填入上届名单');
        render();
        break;
      }
      case 'lobby-rematch': {
        var lastRm = (App.lastMulti && App.lastMulti.names) || [];
        if (lastRm.length !== multiSizeNow()) {
          toast('上届是 ' + (lastRm.length || '未知') + ' 人，请先把人数切到 ' + lastRm.length + ' 人');
          break;
        }
        lobbyNames = lastRm.slice();
        if (multiSizeNow() === 6) {
          var lby = (App.lastMulti && App.lastMulti.byes) || [];
          lobbyByes = (lby.length === 2) ? lby.slice() : [];
          if (lobbyByes.length !== 2) { toast('已填入上届名单，请先选择 2 支轮空队'); render(); break; }
        } else {
          lobbyByes = [];
        }
        startMultiFromLobby();
        break;
      }
      case 'hist-fav': {
        var fid = actEl.getAttribute('data-id');
        var favNow = App.toggleFav(fid);
        toast(favNow ? '已收藏，不会被新棋谱挤掉' : '已取消收藏');
        render();
        break;
      }
      case 'hist-del': {
        var did = actEl.getAttribute('data-id');
        showModal('删除棋谱', '<p class="muted">确定删除这条本地棋谱吗？删除后不可恢复。</p>', [
          { label: '删除', cls: 'danger', fn: function () { App.deleteHistory(did); toast('棋谱已删除'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      }
      case 'hist-export': {
        var expJson = App.exportHistory();
        showModal('导出棋谱 JSON',
          '<p class="muted">共 ' + App.history.length + ' 局本地棋谱（含收藏与预置子），可复制或下载保存。</p>' +
          '<textarea id="histExportText" class="share-link hist-export-box" rows="8" readonly aria-label="导出棋谱 JSON">' + esc(expJson) + '</textarea>', [
            { label: '复制全部', cls: 'primary', fn: function () { copyText(expJson, '棋谱 JSON 已复制'); } },
            { label: '下载 .json', cls: '', fn: function () { downloadTextFile('gomoku-history-' + App.todayKey() + '.json', expJson, 'application/json;charset=utf-8'); } },
            { label: '关闭', cls: 'ghost', fn: function () {} }
          ]);
        break;
      }
      case 'hist-import-pick': {
        var fiEl = $('histImportFile');
        if (fiEl && fiEl.click) fiEl.click();
        break;
      }
      case 'replay-play':
        toggleReplayPlay();
        break;
      case 'replay-speed': {
        var sp = Number(actEl.getAttribute('data-speed'));
        replaySpeed = (sp === 0.5 || sp === 2) ? sp : 1;
        if (replayPlaying) scheduleReplayTimer();
        render();
        break;
      }
      case 'replay-key': {
        if (!replay || !replay.analysis) break;
        var keys = [];
        replay.analysis.forEach(function (a, i) {
          if (a.tag === 'bad' || a.tag === 'misswin' || a.tag === 'missdef') keys.push(i + 1);
        });
        if (!keys.length) replay.analysis.forEach(function (a, i) { if (a.tag === 'doubt') keys.push(i + 1); });
        if (!keys.length) { toast('这局没有明显关键失误'); break; }
        var nk = keys[0];
        for (var ki = 0; ki < keys.length; ki++) { if (keys[ki] > replay.idx) { nk = keys[ki]; break; } }
        stopReplayPlayback();
        replay.idx = nk;
        toast('已跳到关键失误：第 ' + nk + ' 手');
        render();
        break;
      }
      case 'replay-text': {
        var rtx = resolveReplay();
        if (rtx && rtx.game) {
          var tx = App.exportHistoryText(rtx.game);
          showModal('文本棋谱',
            '<p class="muted">可复制或保存为纯文本；导入时支持同样的坐标格式。</p>' +
            '<textarea id="replayTextArea" class="share-link hist-export-box" rows="8" readonly aria-label="文本棋谱">' + esc(tx) + '</textarea>', [
              { label: '复制文本', cls: 'primary', fn: function () { copyText(tx, '文本棋谱已复制'); } },
              { label: '下载 .txt', cls: '', fn: function () { downloadTextFile('gomoku-record-' + App.todayKey() + '.txt', tx, 'text/plain;charset=utf-8'); } },
              { label: '关闭', cls: 'ghost', fn: function () {} }
            ]);
        }
        break;
      }
      case 'share-copy': {
        var rsc = resolveReplay();
        if (rsc && rsc.game) copyText(shareLinkOf(rsc.game));
        break;
      }
      case 'share-qr': {
        var rsq = resolveReplay();
        if (rsq && rsq.game) openShareQR(rsq.game);
        break;
      }
      case 'replay-first':
        stopReplayPlayback();
        if (replay) { replay.idx = 0; render(); }
        break;
      case 'replay-prev':
        stopReplayPlayback();
        if (replay && replay.idx > 0) { replay.idx--; render(); }
        break;
      case 'replay-next':
        stopReplayPlayback();
        if (replay && replay.idx < replay.game.moves.length) { replay.idx++; render(); }
        break;
      case 'replay-last':
        stopReplayPlayback();
        if (replay) { replay.idx = replay.game.moves.length; render(); }
        break;
      case 'replay-goto': {
        stopReplayPlayback();
        if (replay) {
          var gi = Number(actEl.getAttribute('data-idx'));
          if (gi >= 0 && gi <= replay.game.moves.length) { replay.idx = gi; render(); }
        }
        break;
      }
      case 'restart': {
        var G0 = Engine.state();
        if (!G0 || G0.phase !== 'playing' || G0.moves.length === 0) {
          if (G0 && G0.phase === 'over' && G0.mode === 'multi' && !(multi && multi.stage === 'running')) {
            toast('本届多人对战已结束，回首页重新开赛');
            nav('');
          } else restartGame();
          break;
        }
        if (G0.mode === 'multi') {
          showModal('重开本场', '<p class="muted">放弃当前这一场并重新开局？不影响本届其他场次，本局不计入战绩。</p>', [
            { label: '重开本场', cls: 'danger', fn: restartGame },
            { label: '继续对弈', cls: 'ghost', fn: function () {} }
          ]);
        } else {
          showModal('重新开始', '<p class="muted">当前对局已落 ' + G0.moves.length +
            ' 手，确定放弃并重新开局吗？</p>', [
            { label: '重新开局', cls: 'primary', fn: restartGame },
            { label: '继续下', cls: 'ghost', fn: function () {} }
          ]);
        }
        break;
      }
      case 'resign': {
        var G1 = Engine.state();
        if (!G1 || G1.phase !== 'playing') break;
        var who;
        if (G1.mode === 'multi') who = esc(multiNameOf(G1, G1.turn)) + '（' + (G1.turn === 1 ? '⚫ 黑棋' : '⚪ 白棋') + '）';
        else if (G1.mode === 'pvp') who = (G1.turn === 1 ? '玩家1（黑棋）' : '玩家2（白棋）');
        else who = '你';
        showModal('认输', '<p class="muted">' + who + ' 确定认输吗？本局将立即结束并记入战绩。</p>', [
          { label: '确认认输', cls: 'danger', fn: function () {
            stopAI();
            Engine.resign(G1.mode === 'ai' ? G1.playerColor : G1.turn);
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
      case 'stats-card':
        drawStatsCard();
        break;
    }
  }

  function handleInput(e) {
    if (!e.target.closest) return;
    var wsN = e.target.closest('[data-ws-name]');
    if (wsN) {
      workshopInit().name = wsN.value;
      return;
    }
    var lb = e.target.closest('[data-lobby-name]');
    if (lb) {
      var li = Number(lb.getAttribute('data-lobby-name'));
      var arr = lobbyArr();
      if (li >= 0 && li < arr.length) arr[li] = lb.value;
      refreshLobbyPreview();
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

  function handleChange(e) {
    if (!e.target || e.target.id !== 'histImportFile') return;
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      var res = App.importHistory(String(fr.result || ''));
      if (res.ok) {
        toast('导入完成：新增 ' + res.added + ' 局' + (res.skipped ? ('，跳过 ' + res.skipped + ' 局') : ''));
        if (res.added) render();
      } else {
        toast('导入失败：' + (res.error || '格式无效'));
      }
    };
    fr.onerror = function () { toast('读取文件失败'); };
    try { fr.readAsText(f); } catch (err) { toast('读取文件失败'); }
    e.target.value = '';
  }

  function handleKey(e) {
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (modalOpen()) {
      if (e.key === 'Enter') {
        var primary = $('modalBtns').querySelector('button.primary') ||
                      $('modalBtns').querySelector('button.danger');
        if (primary) { primary.click(); e.preventDefault(); }
      } else if (e.key === 'Escape') {
        var cancel = $('modalBtns').querySelector('button.ghost');
        if (cancel) cancel.click(); else closeModal();
        e.preventDefault();
      }
      return;
    }
    if (currentView() === 'replay') {
      if (!replay) { stopReplayPlayback(); return; }
      if (e.key === ' ') {
        toggleReplayPlay();
        e.preventDefault();
      } else if (e.key === 'ArrowLeft') {
        stopReplayPlayback();
        if (replay.idx > 0) { replay.idx--; render(); }
        e.preventDefault();
      } else if (e.key === 'ArrowRight') {
        stopReplayPlayback();
        if (replay.idx < replay.game.moves.length) { replay.idx++; render(); }
        e.preventDefault();
      } else if (e.key === 'Home') {
        stopReplayPlayback();
        replay.idx = 0; render(); e.preventDefault();
      } else if (e.key === 'End') {
        stopReplayPlayback();
        replay.idx = replay.game.moves.length; render(); e.preventDefault();
      }
      return;
    }
    if (currentView() !== 'game') return;
    var G = Engine.state();
    if (!G || G.phase !== 'playing') return;
    var k = e.key.toLowerCase();
    if (k === 'u') { /* 悔棋快捷键 */
      if (Engine.undo()) { hover = null; hintPoint = null; App.persistGame(); beep(360, 0.07, 'triangle', 0.04); render(); toast('已悔棋'); }
    } else if (k === 'h') { /* 提示快捷键 */
      var hb = document.querySelector('[data-act="hint"]');
      if (hb && !hb.disabled) { hb.click(); e.preventDefault(); }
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
    document.addEventListener('change', handleChange);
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
