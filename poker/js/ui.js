/* ============ 德州扑克 · 界面层 ============ */
var UI = (function () {
  'use strict';

  var app = null;
  var aiTimer = null, runoutTimer = null;
  var sliderVal = 0;
  var oddsTab = 'holdem';
  var lastBoardN = 0;
  var allinAt = 0;
  var lastPot = 0, lastBets = {};
  var autoTimer = null;
  var modalOkFn = null, modalCancelFn = null;

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(n) { return Number(n).toLocaleString('zh-CN'); }
  function $(id) { return document.getElementById(id); }

  /* 1.5px 单色线性图标（描边随 currentColor） */
  var ICONS = {
    cards: '<rect x="3" y="7" width="12" height="13" rx="2"/><path d="M8 4h11a2 2 0 0 1 2 2v11"/>',
    sliders: '<path d="M4 7h8"/><path d="M16 7h4"/><circle cx="14" cy="7" r="2"/><path d="M4 17h4"/><path d="M12 17h8"/><circle cx="10" cy="17" r="2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7.5v.01"/>',
    play: '<path d="M8 5.5v13l10-6.5z"/>',
    chart: '<path d="M4 20h16"/><path d="M7.5 17v-5"/><path d="M12 17V8"/><path d="M16.5 17V4.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>',
    scale: '<path d="M12 4v16"/><path d="M7 20h10"/><path d="M5 7h14"/><path d="M5 7l-2.5 5.5a3 3 0 0 0 5 0z"/><path d="M19 7l-2.5 5.5a3 3 0 0 0 5 0z"/>',
    x: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
    flag: '<path d="M6 21V4"/><path d="M6 5h11l-2 3.5L17 12H6"/>',
    flame: '<path d="M12 3c.8 2.6 4 4.2 4 8a4 4 0 0 1-8 0c0-1.5.6-2.6 1.5-3.6.5 1 1 1.4 1.5 1.6C11 7.4 11 5 12 3z"/><path d="M8 17a4 4 0 0 0 8 0"/>',
    crown: '<path d="M4 8l4 3 4-6 4 6 4-3-2 11H6z"/>',
    sparkle: '<path d="M11 4l1.5 4L17 9.5 12.5 11 11 15 9.5 11 5 9.5 9.5 8z"/><path d="M18 15l.7 1.8 1.8.7-1.8.7L18 20l-.7-1.8-1.8-.7 1.8-.7z"/>',
    diamond: '<path d="M12 3l5 6-5 12L7 9z"/><path d="M7 9h10"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    bolt: '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>',
    coins: '<circle cx="9" cy="9" r="6"/><path d="M15.5 8.5a6 6 0 1 1-6 8"/>',
    trend: '<path d="M4 17l6-6 4 4 6-8"/><path d="M16 7h4v4"/>',
    medal: '<circle cx="12" cy="15" r="5"/><path d="M9 3l3 5 3-5"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 5H5a3 3 0 0 0 3 4"/><path d="M16 5h3a3 3 0 0 1-3 4"/><path d="M12 13v4"/><path d="M8.5 20h7"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r=".5"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>'
  };
  function ico(name, cls) {
    var p = ICONS[name];
    if (!p) return '';
    return '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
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
  function winJingle() { beep(523, 0.1, 'triangle', 0.05); setTimeout(function () { beep(659, 0.1, 'triangle', 0.05); }, 90); setTimeout(function () { beep(784, 0.16, 'triangle', 0.05); }, 180); }

  /* ---------------- 弹窗 ---------------- */
  function showModal(title, body, buttons) {
    clearAuto(); /* 任何弹窗出现都先撤掉自动继续计时 */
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
    if (h === 'odds') return 'odds';
    if (h === 'stats') return 'stats';
    if (h === 'history') return 'history';
    if (h === 'game') return 'game';
    return 'menu';
  }
  function nav(h) { location.hash = h; }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function variantName(v) { return v === 'omaha' ? '奥马哈' : v === 'omaha5' ? '5 张奥马哈' : v === 'shortdeck' ? '短牌 6+' : v === 'six' ? '自研六张' : v === 'pineapple' ? '松果扑克' : ''; }
  function variantDesc(v) {
    if (v === 'shortdeck') return '短牌 6+：36 张牌（去掉 2–5），同花大于葫芦，A-6-7-8-9 为最小顺子；全员前注 + 按钮盲注';
    if (v === 'six') return '自研六张：2 张底牌 + 6 张公共牌（翻牌/转牌/河牌/第六街），8 种新牌型：同色、三对、长顺子、长同花、双三条、四条带一对、六张同花顺、六张皇家同花顺';
    if (v === 'pineapple') return '松果扑克：每人发 3 张底牌，翻前下注结束后弃掉 1 张、保留 2 张进入翻牌，之后按德州规则比牌；三张底牌带来更多起手选择';
    if (v === 'omaha5') return '5 张奥马哈：5 张底牌，必须用其中恰好 2 张 + 3 张公共牌';
    if (v === 'omaha') return '奥马哈：4 张底牌，必须用其中恰好 2 张 + 3 张公共牌';
    return '经典德州：2 张底牌 + 5 张公共牌，每条街各一轮下注';
  }
  function dailyRating(delta) {
    if (delta === null || delta === undefined) return { grade: '—', text: '尚未挑战' };
    if (delta >= 300) return { grade: 'S', text: '一手净赚 300+，神级读牌' };
    if (delta >= 150) return { grade: 'A', text: '大胜，节奏抓得很准' };
    if (delta >= 50) return { grade: 'B', text: '稳稳盈利' };
    if (delta > 0) return { grade: 'C', text: '小赚过关' };
    if (delta === 0) return { grade: '—', text: '打平，不算过关' };
    return { grade: '—', text: '本手亏损，再试一次' };
  }
  /* 新赛制/侧边局摘要（菜单与牌桌副标题用） */
  function ruleSummary(S) {
    var out = [];
    if (S.bombPot && S.mode === 'cash') out.push('炸弹底池 每' + S.bombEvery + '手×' + S.bombBB + 'BB');
    if (S.sideStraddle && S.mode === 'cash') out.push('UTG 跨注 2BB');
    if (S.side72 && S.mode === 'cash') out.push('7-2 赏金 ' + S.side72BB + 'BB');
    if (S.sideWinButton && S.mode === 'cash') out.push('赢家拿按钮');
    if (S.sideStandUp && S.mode === 'cash') out.push('Stand Up 惩罚');
    if (S.runTwice && S.mode === 'cash') out.push('全下发两次');
    if (S.capBB > 0 && S.mode === 'cash') out.push('封顶 ' + S.capBB + 'BB');
    if (S.shortTrack && S.mode === 'cash') out.push('超短码桌 5BB');
    if (S.jackpot && S.mode === 'cash') out.push('坏牌奖池 0.5BB');
    return out;
  }
  function modeShort(m) { return m === 'tour' ? '锦标赛' : m === 'sng' ? 'Sit & Go' : '现金桌'; }

  var THEMES = [
    { id: 'classic', name: '经典金绿', dots: ['#d9ab4e', '#11613e', '#6ea6d8', '#a48cc4'] },
    { id: 'ocean', name: '雾蓝深海', dots: ['#7ba9d9', '#1c536b', '#67b6ad', '#9a9fd4'] },
    { id: 'plum', name: '暮紫酒红', dots: ['#c08fc4', '#4c2d52', '#d47a8b', '#8fa7d4'] },
    { id: 'sand', name: '陶土橄榄', dots: ['#d2a066', '#3b5938', '#7ba7b8', '#b298b8'] },
    { id: 'celadon', name: '青瓷雾蓝', dots: ['#86a8b8', '#3d5a66', '#7fa8bd', '#9aa5d1'] },
    { id: 'moss', name: '苔绿', dots: ['#9aa87f', '#3f5238', '#83a695', '#b298b8'] },
    { id: 'clay', name: '豆沙赤陶', dots: ['#c09a86', '#5a3f36', '#a3a0bd', '#c08f96'] },
    { id: 'slate', name: '墨玉青灰', dots: ['#9fabb3', '#3b4a55', '#8aa5ba', '#a7a0b8'] }
  ];
  function applyTheme() {
    var t = App && App.S && App.S.theme;
    if (App.THEME_IDS.indexOf(t) < 0) t = 'classic';
    if (document.body.getAttribute('data-theme') !== t) document.body.setAttribute('data-theme', t);
  }
  function themeGrid(cur) {
    return '<div class="theme-grid">' + THEMES.map(function (t) {
      return '<button class="theme-btn' + (cur === t.id ? ' on' : '') +
        '" data-seg="theme" data-val="' + t.id + '"><span>' + t.name + '</span>' +
        '<span class="theme-dots">' + t.dots.map(function (c) {
          return '<i style="background:' + c + '"></i>';
        }).join('') + '</span></button>';
    }).join('') + '</div>';
  }

  function render() {
    applyTheme();
    if (!app) app = $('app');
    var v = currentView();
    if (v === 'game') {
      var G = Engine.state();
      if (!G || G.phase === 'idle' || G.phase === 'over') { nav(''); v = 'menu'; }
    }
    if (v === 'menu') app.innerHTML = viewMenu();
    else if (v === 'settings') app.innerHTML = viewSettings();
    else if (v === 'about') app.innerHTML = viewAbout();
    else if (v === 'odds') app.innerHTML = viewOdds();
    else if (v === 'stats') app.innerHTML = viewStats();
    else if (v === 'history') app.innerHTML = viewHistory();
    else app.innerHTML = viewGame();
    afterRender(v);
  }

  function afterRender(v) {
    if (v === 'game') {
      var ll = $('logList');
      if (ll) ll.scrollTop = ll.scrollHeight;
      updateEquity(true);
      var G = Engine.state();
      if (G) { animatePotAndBets(G); updateHeroHand(G); }
      lastBoardN = G ? G.board.length : 0;
      if (!G) return;
      if (G.phase === 'handover') {
        /* 弹窗丢失兜底（如自动继续计时被打断） */
        if ($('modalMask').hidden && G.result) showHandResult();
      } else if (G.phase === 'discard') {
        if ($('modalMask').hidden) showDiscardModal();
      } else if (G.phase === 'betting') {
        if (G.toAct < 0) scheduleRunout();
        else ensureTurn();
      }
    } else {
      stopTimers();
    }
  }

  function stopTimers() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    if (runoutTimer) { clearTimeout(runoutTimer); runoutTimer = null; }
  }

  /* ---------------- 顶栏 / 公共片段 ---------------- */
  function topbar(title, sub, actsHTML, homeBtn) {
    return '<header class="topbar">' +
      '<div class="brand">' +
      (homeBtn ? '<button class="btn ghost" data-nav="">← 首页</button>' : '<span class="logo">♠</span>') +
      '<div><h1>' + title + '</h1><div class="sub">' + sub + '</div></div></div>' +
      '<div class="topbar-acts">' + (actsHTML || '') + '</div></header>';
  }

  var MODES = {
    cash: { name: '现金桌', desc: '固定盲注随时开打，输完可回桌重来；筹码即现金，离桌结算盈亏。' },
    tour: { name: '锦标赛', desc: '统一买入、盲注上涨、逐一手淘汰，前三名瓜分奖池。' },
    sng: { name: 'Sit & Go', desc: '坐满即开的一局定胜负：6 人桌、涨盲更快，短平快。' }
  };

  /* ---------------- 首页（开始菜单） ---------------- */
  function viewMenu() {
    var S = App.S;
    var modeCards = Object.keys(MODES).map(function (k) {
      return '<div class="mode-card' + (S.mode === k ? ' on' : '') + '" data-mode="' + k + '">' +
        '<div class="mname">' + MODES[k].name + '</div>' +
        '<div class="mdesc">' + MODES[k].desc + '</div></div>';
    }).join('');

    var st = App.stats;
    var dl = App.dailyStatus();
    var dlRating = dl.best === null ? '—' : dailyRating(dl.best).grade;
    var dailyPanel = '<section class="panel"><h2>每日挑战 <span class="dim">（每天同一副牌，所有人一样）</span></h2>' +
      '<div class="daily-strip">' +
      '<span>日期 <b>' + dl.date + '</b></span>' +
      '<span>今日最佳 <b class="' + (dl.best !== null && dl.best > 0 ? 'good-t' : '') + '">' + (dl.best === null ? '—' : (dl.best > 0 ? '+' : '') + fmt(dl.best) + '（' + dlRating + '）') + '</b></span>' +
      '<span>今日次数 <b>' + dl.plays + '</b></span>' +
      '<span>连胜 <b class="' + (dl.streak > 0 ? 'gold-t' : '') + '">' + dl.streak + ' 天</b></span>' +
      '<span>最高连胜 <b>' + dl.bestStreak + ' 天</b></span>' +
      '</div>' +
      '<div class="row wrap"><button class="btn primary" data-act="start-daily">' + ico('clock') + (dl.plays > 0 ? '再挑战今日牌局' : '开始今日挑战') + '</button>' +
      '<span class="hint">固定 3 人单桌 1000 筹码（10/20），同一日期固定底牌与公共牌；一手定输赢，净盈利即过关</span></div>' +
      '</section>';

    var jackpotPanel = (S.jackpot || st.jackpot > 0)
      ? '<div class="jackpot-bar"><span>坏牌累积奖池：<b>' + fmt(st.jackpot || 0) + '</b></span>' +
        '<span>每手抽 0.5BB 入池，四条及以上被更高牌击败即全桌分池（' + (S.jackpot ? '已开启' : '已关闭，奖池保留') + '）</span></div>'
      : '';

    var stats = '<div class="stat-grid">' +
      stat(fmt(st.hands), '对局手数') +
      stat(fmt(st.wins), '赢下手数') +
      stat(fmt(st.tourneys), '锦标赛参加') +
      stat(fmt(st.titles), '冠军次数') +
      stat((st.profit >= 0 ? '+' : '') + fmt(st.profit), '累计盈亏', st.profit >= 0 ? 'good-t' : 'red-t') +
      '</div>' + jackpotPanel;

    var sngNote = S.mode === 'cash' ? '仅锦标赛 / Sit & Go 生效' : '本赛制生效';
    var extras = ruleSummary(S);

    return topbar('德州扑克', '小严23 · 单机 AI 对战 · ' + App.VERSION,
      '<button class="btn ghost" data-nav="odds">' + ico('cards') + '牌型概率</button>' +
      '<button class="btn ghost" data-nav="settings">' + ico('sliders') + '设置</button>' +
      '<button class="btn ghost" data-nav="about">' + ico('info') + '关于</button>', false) +
      '<div class="wrap narrow">' +
      '<div class="menu-hero"><div class="logo-big">♠ ♥ ♦ ♣</div>' +
      '<h1>德州扑克</h1><div class="sub">纯本地运行 · 不联网 · 数据只存在你的浏览器里</div></div>' +

      '<section class="panel"><h2>选择赛制</h2>' +
      '<div class="mode-grid">' + modeCards + '</div></section>' +

      dailyPanel +

      '<section class="panel"><h2>开局设置 <span class="dim">（会记住为默认值）</span></h2>' +
      '<div class="form-grid">' +
      field('玩法',
        '<div class="seg variant-seg">' + seg('variant', [['holdem', '德州扑克'], ['omaha', '奥马哈'], ['omaha5', '5 张奥马哈'], ['shortdeck', '短牌 6+'], ['six', '自研六张'], ['pineapple', '松果扑克']], S.variant) + '</div>',
        variantDesc(S.variant), 'span2') +
      field('同桌人数（含你）',
        '<input type="range" min="2" max="9" step="1" value="' + S.players + '" data-set="players" data-live="players">' +
        '<b id="v-players">' + S.players + '</b>',
        '本作为单机，AI 模拟多人同桌：2–9 人', true) +
      field('AI 难度',
        '<div class="seg">' + seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], S.difficulty) + '</div>',
        '轻松爱跟注 · 普通均衡 · 老手会算赔率加半诈唬', true) +
      field('参赛资金', '<input type="number" min="100" step="100" value="' + S.buyin + '" data-set="buyin">',
        '锦标赛 / Sit & Go 的买入，也是起始筹码') +
      field('默认资金', '<input type="number" min="100" step="100" value="' + S.stack + '" data-set="stack">',
        '现金桌的起始筹码（欢乐豆）') +
      field('起始盲注', '<div class="row"><input type="number" min="1" value="' + S.sb + '" data-set="sb">' +
        '<input type="number" min="1" value="' + S.bb + '" data-set="bb"></div>',
        '小盲 / 大盲，锦标赛从这里起步、之后自动上涨') +
      field('涨盲间隔', '<select data-set="levelHands">' +
        [5, 6, 8, 10, 15, 20].map(function (n) {
          return '<option value="' + n + '"' + (S.levelHands === n ? ' selected' : '') + '>每 ' + n + ' 手升一级</option>';
        }).join('') + '</select>',
        sngNote + (S.mode === 'sng' ? '（Sit & Go 固定每 6 手）' : '')) +
      field('玩家昵称', '<input type="text" maxlength="8" value="' + esc(S.heroName) + '" data-set="heroName">',
        '你在牌桌上的名字') +
      '</div>' +
      (extras.length ? '<div class="hint rule-sum">现金桌附加规则：' + esc(extras.join(' · ')) + '（可在设置页调整）</div>' : '') +
      '<div class="mt">' +
      (resumeBtn()) +
      '<button class="btn primary big" data-act="start-game">' + ico('play') + '开始游戏</button></div>' +
      '</section>' +

      '<section class="panel"><h2>我的战绩 <span class="dim">（本地存档）</span></h2>' + stats +
      '<div class="row wrap mt">' +
      '<a class="btn" href="#/stats">' + ico('chart') + '数据统计 · 成就</a>' +
      '<a class="btn" href="#/history">' + ico('clock') + '牌局历史</a>' +
      '</div></section>' +

      '<footer class="foot">数据仅保存在本机浏览器 localStorage，不会上传。' +
      '欢乐豆只是游戏道具，没有任何真实价值。 · <a class="foot-link" href="#/about">关于与更新日志</a></footer>' +
      '</div>';
  }

  function stat(v, k, cls) {
    return '<div class="stat"><div class="v ' + (cls || '') + '">' + v + '</div><div class="k">' + k + '</div></div>';
  }
  function resumeBtn() {
    var G = Engine.state();
    if (!G || (G.phase !== 'betting' && G.phase !== 'handover')) return '';
    var modeName = MODES[G.mode] ? MODES[G.mode].name : '现金桌';
    return '<button class="btn good big" data-act="resume-game" style="margin-right:8px">' +
      ico('play') + '继续牌局（' + modeName + ' · 第 ' + G.handNo + ' 手）</button>';
  }
  function field(label, control, hint, cls) {
    return '<div class="field' + (typeof cls === 'string' ? ' ' + cls : '') + '"><label>' + label + '</label>' + control +
      (hint ? '<div class="fhint">' + hint + '</div>' : '') + '</div>';
  }
  function seg(key, opts, cur) {
    return opts.map(function (o) {
      return '<button class="btn' + (cur === o[0] ? ' on' : '') + '" data-seg="' + key + '" data-val="' + o[0] + '">' + o[1] + '</button>';
    }).join('');
  }

  /* ---------------- 牌型概率页 ---------------- */
  function viewOdds() {
    var tbl = oddsTab === 'omaha5' ? Cards.PROBS_OMAHA5 : oddsTab === 'omaha' ? Cards.PROBS_OMAHA
      : oddsTab === 'shortdeck' ? Cards.PROBS_SHORTDECK
      : oddsTab === 'six' ? Cards.PROBS_SIX : Cards.PROBS;
    var rows = tbl.map(function (p, i) {
      return '<tr><td class="odds-rank">' + p.name + '</td>' +
        '<td class="n">' + (p.pct < 0.001 ? p.pct.toFixed(5) : p.pct.toFixed(4)).replace(/0+$/, '').replace(/\.$/, '') + '%</td>' +
        '<td class="n dim">' + p.per + '</td></tr>';
    }).join('');

    var starters = [
      ['强', 'AA · KK · QQ · AKs · AK · AQs', ''],
      ['中', 'JJ · TT · 99 · AJs · KQs · QJs · JTs', 'mid'],
      ['弱', '72o · 83o · 94o · 52o · J6o（能跑就跑）', 'weak']
    ].map(function (s) {
      return '<div class="st ' + s[2] + '"><b>' + s[1] + '</b><div class="hint">' + s[0] + '起手</div></div>';
    }).join('');

    var tabSeg = '<div class="seg">' +
      [['holdem', '德州（7 张）'], ['omaha', '奥马哈（4 张）'], ['omaha5', '5 张奥马哈'], ['shortdeck', '短牌 6+'], ['six', '自研六张（8 张）'], ['pineapple', '松果（3 选 2）']].map(function (o) {
        return '<button class="btn' + (oddsTab === o[0] ? ' on' : '') + '" data-oddsseg="' + o[0] + '">' + o[1] + '</button>';
      }).join('') + '</div>';

    var tabHint = oddsTab === 'shortdeck'
      ? '短牌 6+：36 张牌（去掉 2–5），按短牌规则排序——同花大于葫芦（同花约 2.1%、葫芦约 7.6%）；A-6-7-8-9 是最小顺子。数据由 400 万手模拟得出。'
      : oddsTab === 'six'
      ? '自研六张：2 张底牌 + 6 张公共牌（翻牌/转牌/河牌/第六街），按 8 张成手牌统计（2000 万手模拟）。牌力：六张皇家同花顺 > 六张同花顺 > 皇家同花顺 > 同花顺 > 四条带一对 > 双三条 > 四条 > 长同花 > 长顺子 > 葫芦 > 同花 > 三对 > 顺子 > 三条 > 同色 > 两对 > 一对 > 高牌；常规 10 种牌型的相对顺序不变。'
      : oddsTab === 'omaha5'
      ? '5 张奥马哈：5 张底牌取最佳 2 张 + 5 张公共牌取 3 张，共 100 种组合取最大（500 万手模拟）。成牌普遍比 4 张奥马哈更大，坚果牌也更容易被反超。'
      : oddsTab === 'pineapple'
      ? '松果扑克：翻前先发 3 张底牌，翻前下注结束后弃掉 1 张、保留 2 张进入翻牌，最终与德州一样用 2 张底牌 + 5 张公共牌取最佳 5 张。牌型分布接近德州（因可从 3 张里保留最强的 2 张，成牌率略高），下表为德州 7 张基准概率。'
      : oddsTab === 'omaha'
      ? '奥马哈：4 张底牌取最佳 2 张 + 5 张公共牌取 3 张，共 60 种组合取最大（500 万手模拟）。连牌、同花价值大增，成牌普遍更大。'
      : '按 7 张成手牌统计，含所有成牌可能；同花顺已单列（不含皇家同花顺）。数据由 2000 万手模拟得出，合计正好 100%。';
    var subTitle = oddsTab === 'shortdeck' ? '短牌 6+ 实测 · 400 万手蒙特卡洛'
      : oddsTab === 'six' ? '自研六张 8 张成手实测 · 2000 万手蒙特卡洛'
      : oddsTab === 'omaha5' ? '5 张奥马哈 2+3 实测 · 500 万手蒙特卡洛'
      : oddsTab === 'pineapple' ? '松果扑克 · 3 选 2 后按德州判定'
      : oddsTab === 'omaha' ? '奥马哈 2+3 实测 · 500 万手蒙特卡洛' : '7 张成手牌实测 · 2000 万手蒙特卡洛';

    return topbar('牌型概率', subTitle,
      '<button class="btn ghost" data-nav="settings">' + ico('sliders') + '设置</button>' +
      '<button class="btn ghost" data-nav="about">' + ico('info') + '关于</button>', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>各牌型出现概率 ' + tabSeg + '</h2>' +
      '<table class="odds-table"><thead><tr><th>牌型</th><th>概率</th><th>频率</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table>' +
      '<p class="hint mt">' + tabHint + '</p>' +
      '<p class="hint">想改「你实际拿到各牌型的概率」？设置页 → 牌型概率调节（默认关闭=真实概率）。</p>' +
      '</section>' +
      (oddsTab === 'holdem'
        ? '<section class="panel"><h2>起手牌速查</h2><div class="starters">' + starters + '</div>' +
          '<p class="hint mt">同花（s）比杂色（o）强一点；对子永远是好牌。位置越靠后，能玩的牌越宽。</p></section>'
        : oddsTab === 'shortdeck'
          ? '<section class="panel"><h2>短牌 6+ 要点</h2>' +
            '<p class="muted">① 36 张牌（去掉 2–5）后成牌概率大变：三条、两对、顺子、葫芦都常见，同花最稀罕；' +
            '② 牌力顺序：同花 > 葫芦，A-6-7-8-9 是最小顺子；' +
            '③ 桌上是「全员前注 + 按钮盲注」：按钮位翻前最后行动，短码推全下更常见，A/K 大牌与同花连张明显更强。</p></section>'
        : oddsTab === 'six'
          ? '<section class="panel"><h2>自研六张要点</h2>' +
            '<p class="muted">① 2 张底牌 + 6 张公共牌（翻牌 3 → 转牌 1 → 河牌 1 → 第六街 1），共 8 张成手牌取最佳；' +
            '② 8 种新牌型：同色（红 ♥♦ 或 黑 ♠♣ 同色 5/6 张，6 张压 5 张、同张数比点数）、三对（3 个对子）、长顺子（6 连号，A-2-3-4-5-6 最小）、长同花（6 张同花）、双三条（两个点数各 3 张）、四条带一对（四条 + 一对）、六张同花顺（6 连号同花，A 可最小）、六张皇家同花顺（9-T-J-Q-K-A 同花）；' +
            '③ 新牌型按 2000 万手实测概率排位：六张皇家同花顺 > 六张同花顺 > 皇家同花顺 > 同花顺 > 四条带一对 > 双三条 > 四条 > 长同花 > 长顺子 > 葫芦 > 同花 > 三对 > 顺子 > 三条 > 同色 > 两对 > 一对 > 高牌；常规 10 种相对顺序不变；' +
            '④ 多一条街意味着多一轮下注，听牌价值更高、成牌更大，注意控制底池与后手。</p></section>'
        : oddsTab === 'omaha5'
          ? '<section class="panel"><h2>5 张奥马哈要点</h2>' +
            '<p class="muted">① 必须用恰好 2 张底牌 + 3 张公共牌（5 张底牌里任选 2 张 × 10 种公共牌三张组合，共 100 种取最大）；' +
            '② 5 张底牌让成顺、成花和葫芦的概率远高于 4 张奥马哈——三条、小顺子、非坚果同花几乎都打不过；' +
            '③ 最稳的价值来自「坚果同花 + 坚果顺子」双保险与顶两对带 A 的重叠听牌，谨慎控制底池。</p></section>'
          : oddsTab === 'pineapple'
            ? '<section class="panel"><h2>松果扑克要点</h2>' +
              '<p class="muted">① 每人先发 3 张底牌，翻前下注结束后必须弃掉 1 张、保留 2 张再进翻牌（全下也照常弃牌）；' +
              '② 翻前成牌概率更高：三张底牌里常能凑出对子或同花连张，AI 会保留最强的两张；' +
              '③ 翻前下注结束后你会看到弹窗自行选择弃哪张，弃牌后按德州规则比牌，牌型顺序不变。</p></section>'
            : '<section class="panel"><h2>奥马哈要点</h2>' +
            '<p class="muted">① 必须用恰好 2 张底牌 + 3 张公共牌，4 张底牌不能全用也不能只用 1 张；' +
            '② 起手看连张与同花色，成顺成花的概率比德州高得多；' +
            '③ 但「第二好的牌」经常输很多——奥马哈更适合谨慎的底池控制。</p></section>') +
      '<section class="panel"><h2>实时胜率</h2>' +
      '<p class="muted">对局中打开「胜率」开关（牌桌右上角的「胜率」按钮），会用蒙特卡洛实时估算你当前手牌对阵剩余对手的胜率——这就是牌型概率在实战里的用法。</p></section>' +
      '<footer class="foot"><a class="foot-link" href="#/about">关于与更新日志</a></footer>' +
      '</div>';
  }

  /* ---------------- 关于页 ---------------- */
  var CHANGELOG = [
    {
      v: 'V0.3.4.4', date: '2027-01-03', cur: true, items: [
        '新增「松果扑克」玩法：每人发 3 张底牌，翻前下注结束后弹出选择框弃掉 1 张、保留 2 张进入翻牌（全下同样弃牌），AI 自动保留最强两张；牌型概率页新增松果分页与要点说明，数据统计同步记录',
        '新增「每日挑战」：按日期固定 3 人单桌 1000 筹码（10/20）的底牌与 5 张公共牌，同一日期所有人牌面一致；一手定输赢，净盈利 > 0 过关，按盈利评级并记录今日最佳、挑战次数、当前连胜与最高连胜',
        '新增「坏牌累积奖池（Bad Beat Jackpot）」：现金桌可选开关，每手从赢家奖金抽 0.5BB 入池；摊牌时四条及以上好牌被更高牌击败即触发全桌分池（输家 50%、赢家 25%、其余在场玩家共分 25%，自研六张按四条及以上牌型），奖池跨手跨会话保留并在首页、牌桌与结算显示',
        '界面与细节优化：菜单与设置的 6 项玩法选择器改为等宽整行网格（移动端 3 列），「联机数量」改为「同桌人数」，概率 / 统计 / 历史 / 结算表格分隔线与次要提示改用主题变量，自研六张皇家同花顺概率精度修正为 0.00055%（约每 181,818 手）'
      ]
    },
    {
      v: 'V0.3.1.3', date: '2027-01-02', items: [
        '新增「自研六张」玩法：2 张底牌 + 6 张公共牌（翻牌 / 转牌 / 河牌 / 第六街），8 张成手取最佳；新增同色（红或黑同色 5/6 张，6 张压 5 张）、三对、长顺子（6 连号，A-2-3-4-5-6 为最小）、长同花、双三条、四条带一对、六张同花顺（6 连号同花）、六张皇家同花顺（9-T-J-Q-K-A 同花）共 8 种新牌型，牌力表扩至 18 档并按 2000 万手实测概率排位，常规 10 种相对顺序不变',
        '自研六张全界面适配：牌桌 6 个公共牌位与「第六街」标签、结算与实时牌型判定、牌型概率页 18 行实测数据与要点说明、设置页概率只读 18 行，数据统计 / 牌局历史 / 成就同步支持',
        '新增「短牌 6+」玩法：36 张牌（去掉 2–5），同花大于葫芦，A-6-7-8-9 为最小顺子，全员前注 + 按钮盲注；牌型概率页新增 400 万手实测数据与要点说明',
        '新增「炸弹底池（Bomb Pot）」：现金桌每 N 手触发，全员先交 N 倍大盲前注并跳过翻前直接发翻牌，可与其他玩法叠加（短牌 6+ 除外）',
        '新增现金桌侧边局规则包：UTG 跨注 2BB（翻前最后行动）、7-2 不同花赏金、赢家拿按钮、Stand Up 惩罚局',
        '新增波动桌型：全下发两次（Run It Twice，全下或封顶时剩余公共牌发两遍，总底池分两半各按一个牌面结算）、封顶（Cap，单手每人最多投入 N 倍大盲）、超短码桌（5 倍大盲上桌）',
        '自研六张可与侧边局、全下发两次、封顶、超短码叠加（发两次时两个牌面各 6 张公共牌）；修复庄位未按顺序轮转的问题'
      ]
    },
    {
      v: 'V0.2.16.2', date: '2027-01-02', items: [
        '界面规范优化：统一现代无衬线字体栈与等宽数字，间距与圆角按 8px 栅格收敛，补充键盘焦点可见样式',
        '界面装饰 Emoji 全部替换为 1.5px 单色线性图标（顶栏、按钮、等待条、提示、手牌日志、结算标题、成就墙 13 项），提示文案去掉感叹号；牌面花色与牌桌标识保留',
        '视觉降噪：去除按钮、开关、主题项、底池、弹窗与成就卡的装饰性发光和彩色描边，菜单牌面标题改为单色金色，数据卡片数值统一为中性色',
        '数据统计盈亏柱状图精细化：4px 圆角柱、正值纯色、负值 45° 斜纹；总目录首页同步去彩色描边、统一字重与间距'
      ]
    },
    {
      v: 'V0.2.16.1', date: '2027-01-01', items: [
        '新增玩法「5 张奥马哈」：5 张底牌取恰好 2 张 + 5 张公共牌取 3 张（100 种组合取最大）；牌型概率页新增 5 张奥马哈实测数据（500 万手蒙特卡洛）与要点说明，自定义牌型概率同步支持',
        '新增「牌局历史」页面：保存最近 30 手牌的底牌、公共牌、底池与盈亏，点任意一行可打开完整行动复盘',
        '新增「数据统计」页面：入池率 VPIP、翻前加注率 PFR、翻后激进度 AF、摊牌率 WTSD、BB/100，最近 40 手盈亏柱状走势，按赛制 / 玩法分项统计',
        '新增「成就」墙 13 项（首胜、三连胜、皇家同花顺、同花顺、四条、多池通吃、全下制胜、巨池、翻倍离场、进圈、夺冠、百手牌、全能选手），解锁即时提示并记录日期',
        '新增对手 HUD：牌桌座位旁实时显示每位 AI 的入池率、翻前加注率（按本局行动累计），设置页可开关',
        '新增「锦标赛盲注结构」编辑器：逐级自定义小盲 / 大盲 / 前注，支持增加、删除级别，内置标准 / 快速 / 慢速三档预设与恢复标准；前注按结构逐级生效',
        '主题配色由 4 套扩到 8 套：新增青瓷雾蓝、苔绿、豆沙赤陶、墨玉青灰',
        '顶部栏对齐为整体纵向渐变柔光玻璃（顶部厚、底部透、无底边线），顶栏按钮统一为圆角玻璃胶囊，移动端标题单行省略不折字'
      ]
    },
    {
      v: 'V0.2.12', date: '2026-12-30', items: [
        '柔光玻璃适配：顶部栏改为半透明磨砂玻璃 + 底部柔光渐变线，随 4 套主题自动联动',
        '其他适配：面板、操作栏、日志栏、弹窗、座位标签、底池与提示条统一柔光玻璃质感，背景加入低饱和柔光光晕'
      ]
    },
    {
      v: 'V0.2.10', date: '2026-12-29', items: [
        '新增完整存档导出 / 导入：一键下载 JSON 存档、复制存档文本、选择文件或粘贴文本导入，覆盖全部自定义设置与本地战绩',
        '设置页「数据」补充胜率、锦标赛参加次数与最大赢池展示，方便核对存档内容'
      ]
    },
    {
      v: 'V0.2.9', date: '2026-12-29', items: [
        '新增「AI 失误率」：设置页可调 0–50%，0% 保持原有水平；调高后 AI 会按概率出现弱牌加注、好牌错弃、硬跟大注等失误',
        '实时牌型：牌桌中央实时显示你当前的成牌牌型（翻前高牌/对子，翻牌后按德州/奥马哈计算），顺子及以上高亮',
        '结算优化：列出所有在场未弃牌玩家的底牌与牌型，每人只出现一次，边池奖金合并到同一行',
        'AI 姓名：改为真实中文姓名随机组合（单姓/复姓 + 单/双字名，2–4 字），同桌不重名、每局不同'
      ]
    },
    {
      v: 'V0.2.5', date: '2026-12-29', items: [
        'UI 多主题：4 套低饱和配色（经典金绿 / 雾蓝深海 / 暮紫酒红 / 陶土橄榄），设置页即时切换并本地保存',
        '手牌复盘：每手结算可查看完整行动时间线、各街底池变化与全员底牌',
        'AI 性格化：对手随机分配紧凶 / 松凶 / 跟注站 / 诈唬党风格，座位徽章提示并影响跟注与诈唬策略',
        '牌桌反馈：分级行动音效、底池数字滚动、下注弹出与全下动效提示'
      ]
    },
    {
      v: 'V0.2', date: '2026-12-07', items: [
        '修复：翻牌后的下注轮被跳过、直接发完转牌/河牌的问题（街道切换定时器竞态），现在翻牌/转牌/河牌每条街都有完整下注轮',
        '新增玩法「奥马哈」：4 张底牌、必须用恰好 2 张 + 3 张公共牌；牌型概率页新增奥马哈实测数据（500 万手蒙特卡洛）',
        '设置新增「牌型概率调节」：每个牌型的目标占比可直接修改并影响你实际发到的牌（默认关闭 = 真实概率）',
        '新增「自动进入下一手」：结算弹窗 2.5 秒自动继续，鼠标移到弹窗上暂停，点「继续」随时手动进入',
        '流畅性：主角弃牌/全下后对局自动快进；公共牌发牌动画；结算弹窗丢失自动兜底重开',
        '防误触：全下需要二次确认；AI 收敛——牌力一般时不再无脑推全下（深码局面）'
      ]
    },
    {
      v: 'V0.1', date: '2026-12-07', items: [
        '首个版本：现金桌 / 锦标赛 / Sit & Go 三种赛制，2–9 人桌，AI 模拟「联机」同桌对战',
        '完整德州扑克规则：盲注与前注、最小加注、全下、边池（Side Pot）拆分与摊牌判牌',
        '开始菜单做全：联机数量、参赛资金、默认资金、起始盲注、涨盲间隔、AI 难度、玩家昵称',
        '牌型概率页：7 张成手牌各牌型实测概率（2000 万手蒙特卡洛）+ 起手牌速查',
        '实时胜率估算：对局中蒙特卡洛计算你当前手牌的胜率/平率/负率',
        '设置页：默认开局参数、对局节奏、音效、透视手牌、手牌日志开关、战绩管理',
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

    return topbar('关于', '德州扑克 · 更新日志', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>关于</h2>' +
      '<p class="muted">一个纯本地运行的单机德州扑克网页：小时候玩过的那种，长大后自己做一个过瘾。' +
      '所有对手都是本地 AI，不联网、不上传、不涉及任何真实货币——欢乐豆只是游戏道具。</p>' +
      '<div class="row wrap mt" style="gap:16px">' +
      '<span class="hint">版本 <b class="gold-t">' + App.VERSION + '</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：单机 · 纯本地存档</span>' +
      '</div></section>' +
      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +
      '<section class="panel"><h2>更新日志 <span class="dim">当前版本 ' + App.VERSION + '（0.x 为公测阶段）</span></h2>' +
      '<div class="log">' + log + '</div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer>' +
      '</div>';
  }

  /* ---------------- 设置页 ---------------- */
  function viewSettings() {
    var S = App.S, st = App.stats;
    return topbar('设置', '所有选项即时保存到本机', '', true) +
      '<div class="wrap narrow">' +

      '<section class="panel"><h2>主题配色 <span class="dim">（即时生效，自动保存）</span></h2>' +
      themeGrid(S.theme) +
      '<p class="hint mt">低饱和多色搭配；切换主题不影响牌局与本地存档。</p></section>' +

      '<section class="panel"><h2>开局默认参数 <span class="dim">（开始菜单同款，改这里也一样）</span></h2>' +
      '<div class="form-grid">' +
      field('玩法',
        '<div class="seg variant-seg">' + seg('variant', [['holdem', '德州扑克'], ['omaha', '奥马哈'], ['omaha5', '5 张奥马哈'], ['shortdeck', '短牌 6+'], ['six', '自研六张'], ['pineapple', '松果扑克']], S.variant) + '</div>',
        variantDesc(S.variant) + '；玩法选择与概率调节在设置页按当前玩法显示', 'span2') +
      field('同桌人数（含你）',
        '<input type="range" min="2" max="9" step="1" value="' + S.players + '" data-set="players" data-live="players">' +
        '<b id="v-players">' + S.players + '</b>',
        '2–9 人，AI 模拟同桌', true) +
      field('AI 难度',
        '<div class="seg">' + seg('difficulty', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], S.difficulty) + '</div>',
        '影响对手的跟注门槛与诈唬频率') +
      field('参赛资金', '<input type="number" min="100" step="100" value="' + S.buyin + '" data-set="buyin">',
        '锦标赛 / Sit & Go 买入') +
      field('默认资金', '<input type="number" min="100" step="100" value="' + S.stack + '" data-set="stack">',
        '现金桌起始筹码') +
      field('起始盲注', '<div class="row"><input type="number" min="1" value="' + S.sb + '" data-set="sb">' +
        '<input type="number" min="1" value="' + S.bb + '" data-set="bb"></div>', '小盲 / 大盲') +
      field('涨盲间隔', '<select data-set="levelHands">' +
        [5, 6, 8, 10, 15, 20].map(function (n) {
          return '<option value="' + n + '"' + (S.levelHands === n ? ' selected' : '') + '>每 ' + n + ' 手升一级</option>';
        }).join('') + '</select>', '锦标赛涨盲速度（Sit & Go 固定每 6 手）') +
      field('玩家昵称', '<input type="text" maxlength="8" value="' + esc(S.heroName) + '" data-set="heroName">',
        '牌桌上显示的名字') +
      field('默认赛制', '<div class="seg">' + seg('mode', [['cash', '现金桌'], ['tour', '锦标赛'], ['sng', 'Sit & Go']], S.mode) + '</div>',
        '打开开始菜单时预选的赛制') +
      '</div></section>' +

      '<section class="panel"><h2>锦标赛盲注结构 <span class="dim">（仅锦标赛 / Sit & Go 生效）</span></h2>' +
      switchRow('customStruct', '启用自定义盲注结构',
        '关闭（默认）= 标准 12 级盲注表，第 5 级起自动收 10% 大盲前注；开启后按下面每一级的设定逐级升盲', false, S.customStruct) +
      '<div class="row wrap mt">' +
      [['standard', '标准'], ['turbo', '快速'], ['slow', '慢速']].map(function (p) {
        return '<button class="btn' + (S.structName === p[0] ? ' on' : '') + '" data-act="struct-preset" data-val="' + p[0] + '">' + p[1] + '预设</button>';
      }).join('') +
      '<button class="btn" data-act="struct-add">添加一级</button>' +
      '<button class="btn ghost" data-act="struct-reset">恢复标准</button>' +
      '</div>' +
      '<div class="struct-table">' + structRows(S) + '</div>' +
      '<p class="hint mt">升级手数沿用上面的「涨盲间隔」；前注填 0 表示该级不收前注。' +
      (S.customStruct ? '' : '当前未启用自定义结构，下面仅作预设编辑预览。') + '</p></section>' +

      '<section class="panel"><h2>对局体验</h2>' +
      '<div class="switch-row"><div><div class="sr-t">对局节奏</div>' +
      '<div class="sr-d">对手思考与发牌的快慢</div></div>' +
      '<div class="seg">' + seg('aiSpeed', [['fast', '快'], ['normal', '中'], ['slow', '慢']], S.aiSpeed) + '</div></div>' +
      '<div class="switch-row"><div><div class="sr-t">AI 失误率 <b id="v-aiBlunder">' + S.aiBlunder + '</b>%</div>' +
      '<div class="sr-d">0% = 正常发挥；调高后 AI 偶尔拿弱牌加注、好牌错弃或硬跟大注</div></div>' +
      '<input type="range" min="0" max="50" step="1" value="' + S.aiBlunder + '" data-set="aiBlunder" style="width:140px"></div>' +
      switchRow('sound', '音效', '出牌、胜负的提示音', false, S.sound) +
      switchRow('autoNext', '自动进入下一手', '结算弹窗 2.5 秒后自动继续；鼠标移到弹窗上会暂停，点「继续」随时手动进入', false, S.autoNext) +
      switchRow('showEquity', '显示胜率（牌型概率）', '牌桌中央实时显示你当前手牌的蒙特卡洛胜率', false, S.showEquity) +
      switchRow('showHud', '对手 HUD', '座位旁实时显示每位 AI 的入池率（VPIP）与翻前加注率（PFR），按本局行动累计', false, S.showHud) +
      switchRow('peek', '透视 AI 手牌', '娱乐用：全程亮开对手底牌', false, S.peek) +
      switchRow('showLog', '手牌日志', '牌桌右侧的行动记录', false, S.showLog) +
      '</section>' +

      '<section class="panel"><h2>新赛制 · 新赛规 · 新赛场 <span class="dim">（仅现金桌生效）</span></h2>' +
      switchRow('bombPot', '炸弹底池（Bomb Pot）',
        '现金桌每 N 手触发：全员先交前注、无翻前下注，直接发翻牌开打；至少 2 人在场才触发', false, S.bombPot) +
      optRow('炸弹底池参数', '触发频率 / 每人前注额（以当前大盲为单位）',
        '<div class="seg">' + seg('bombEvery', [['3', '每 3 手'], ['5', '每 5 手'], ['10', '每 10 手']], String(S.bombEvery)) + '</div>' +
        '<div class="seg opt-gap">' + seg('bombBB', [['2', '2BB'], ['3', '3BB'], ['5', '5BB']], String(S.bombBB)) + '</div>') +

      '<div class="sr-sub">侧边局规则包</div>' +
      switchRow('sideStraddle', 'UTG 跨注（Straddle）', '枪口位强制下 2BB 跨注、翻前最后行动；至少 3 人时生效', false, S.sideStraddle) +
      switchRow('side72', '7-2 不同花赏金', '用 7-2o 赢下底池（含偷盲与摊牌），其余在场玩家每人付 N 倍大盲', false, S.side72) +
      optRow('7-2 赏金金额', '每位对手付给赢家的数额',
        '<div class="seg">' + seg('side72BB', [['1', '1BB'], ['2', '2BB'], ['3', '3BB'], ['5', '5BB']], String(S.side72BB)) + '</div>') +
      switchRow('sideWinButton', '赢家拿按钮（Win the Button）', '赢下底池的人下一手坐按钮位，不再按顺序轮转', false, S.sideWinButton) +
      switchRow('sideStandUp', 'Stand Up 惩罚局', '每人一枚标志，赢池交回；只剩最后一位持标者时他按每人 1BB 交罚金并重置', false, S.sideStandUp) +

      '<div class="sr-sub">波动与桌型</div>' +
      switchRow('runTwice', '全下发两次（Run It Twice）', '河牌前有人全下（或封顶）时，剩余公共牌发两遍，总底池分两半各按一个牌面结算', false, S.runTwice) +
      optRow('封顶额（Cap）', '单手每位玩家最多投入 N 倍大盲，投满即视为全下', 
        '<div class="seg">' + seg('capBB', [['0', '关闭'], ['30', '30BB'], ['50', '50BB'], ['100', '100BB']], String(S.capBB)) + '</div>') +
      switchRow('shortTrack', '超短码桌（Short Track）', '现金桌所有人固定带 5 倍大盲上桌（覆盖「默认资金」），赢来的筹码可以继续带到下一手', false, S.shortTrack) +
      switchRow('jackpot', '坏牌累积奖池（Bad Beat Jackpot）',
        '现金桌每手从赢家奖金抽 0.5BB 入池；摊牌时四条及以上的好牌被更高牌击败，触发全桌分池：输家 50%、赢家 25%、其余在场玩家共分 25%（自研六张按四条及以上牌型判定）；当前奖池 ' + fmt(st.jackpot || 0), false, S.jackpot) +
      '<p class="hint mt">以上附加规则仅现金桌生效，可与任意玩法叠加；短牌 6+ 与松果扑克不与炸弹底池同时触发。</p>' +
      '</section>' +

      '<section class="panel"><h2>牌型概率调节 <span class="dim">（改的是你实际发到的牌）</span></h2>' +
      '<div class="switch-row"><div><div class="sr-t">启用自定义概率</div>' +
      '<div class="sr-d">关闭（默认）= 按真实概率发牌；开启后按下面的占比向目标靠拢</div></div>' +
      '<div class="switch' + (S.customOn ? ' on' : '') + '" data-toggle="customOn"></div></div>' +
      '<div class="hint mt">当前玩法：' + (variantName(S.variant) || '德州') +
      '。数值是「你（主角）最终成牌」的目标占比，总和会自动归一化（例如只把「葫芦」改成 30，其余会等比缩小）；' +
      '对之后的发牌生效。基准值 = 实测真实概率。' + (S.variant === 'shortdeck' ? '短牌 6+ 暂只按真实概率发牌。' : S.variant === 'six' ? '自研六张暂只按真实概率发牌。' : S.variant === 'pineapple' ? '松果扑克暂只按真实概率发牌。' : '') + '</div>' +
      '<div class="prob-grid">' + probRows(S) + '</div>' +
      '<div class="row wrap mt">' +
      '<button class="btn" data-act="prob-reset">恢复真实概率</button>' +
      '<span class="hint">范围 0–80，可填小数</span>' +
      '</div></section>' +

      '<section class="panel"><h2>数据 <span class="dim">（仅存在本机浏览器）</span></h2>' +
      '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">' +
      stat(fmt(st.hands), '对局手数') + stat(fmt(st.wins), '赢下手数') +
      stat(App.winRate().toFixed(1) + '%', '胜率', 'gold-t') +
      stat(fmt(st.tourneys), '锦标赛参加') + stat(fmt(st.titles), '冠军次数') +
      stat((st.profit >= 0 ? '+' : '') + fmt(st.profit), '累计盈亏', st.profit >= 0 ? 'good-t' : 'red-t') +
      '</div>' +
      '<p class="hint mt">最大赢池：' + fmt(st.bestPot) + ' · 成就 ' + App.achCount() + '/' + App.ACH_DEFS.length +
      ' · 存档含全部自定义设置、本地战绩、牌局历史与成就</p>' +
      '<div class="row wrap mt">' +
      '<a class="btn" href="#/stats">' + ico('chart') + '数据统计 · 成就</a>' +
      '<a class="btn" href="#/history">' + ico('clock') + '牌局历史</a>' +
      '<button class="btn primary" data-act="export-save">导出存档（下载）</button>' +
      '<button class="btn" data-act="import-save">导入存档</button>' +
      '<button class="btn ghost" data-act="copy-save">复制存档文本</button>' +
      '<button class="btn danger" data-act="clear-stats">清空战绩</button>' +
      '<button class="btn ghost" data-act="reset-settings">恢复默认设置</button>' +
      '</div></section>' +

      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer>' +
      '</div>';
  }

  function switchRow(key, title, desc, showSeg, on) {
    /* showSeg=true 时只渲染标题行，控件由 seg 提供 */
    var ctrl = showSeg ? '' :
      '<div class="switch' + (on ? ' on' : '') + '" data-toggle="' + key + '"></div>';
    return '<div class="switch-row"><div><div class="sr-t">' + title + '</div>' +
      '<div class="sr-d">' + desc + '</div></div>' + ctrl + '</div>';
  }

  function optRow(title, desc, ctrlHTML) {
    return '<div class="switch-row"><div><div class="sr-t">' + title + '</div>' +
      '<div class="sr-d">' + desc + '</div></div><div class="opt-ctrl">' + ctrlHTML + '</div></div>';
  }

  function probRows(S) {
    if (S.variant === 'shortdeck') {
      return Cards.PROBS_SHORTDECK.map(function (p) {
        return '<div class="prob-row"><span class="pr-n">' + p.name + '</span>' +
          '<span class="hint">' + p.pct.toFixed(2) + '%（真实，不可调）</span></div>';
      }).join('');
    }
    if (S.variant === 'six') {
      return Cards.PROBS_SIX.map(function (p) {
        return '<div class="prob-row"><span class="pr-n">' + p.name + '</span>' +
          '<span class="hint">' + (p.pct < 0.001 ? p.pct.toFixed(5) : p.pct.toFixed(4)).replace(/0+$/, '').replace(/\.$/, '') + '%（真实，不可调）</span></div>';
      }).join('');
    }
    var parr = S.variant === 'omaha5' ? S.probOmaha5 : S.variant === 'omaha' ? S.probOmaha : S.probHoldem;
    return Cards.NAMES.map(function (nm, i) {
      return '<div class="prob-row"><span class="pr-n">' + nm + '</span>' +
        '<input type="number" min="0" max="80" step="0.01" value="' + parr[i] + '" data-probi="' + i + '">' +
        '<span class="pr-u">%</span></div>';
    }).join('');
  }

  /* 盲注结构编辑行：级别 | 小盲 | 大盲 | 前注 | 删除 */
  function structRows(S) {
    var list = S.structure || [];
    return '<div class="struct-head"><span>级别</span><span>小盲</span><span>大盲</span><span>前注</span><span></span></div>' +
      list.map(function (L, i) {
        return '<div class="struct-row">' +
          '<span class="st-lv">' + (i + 1) + '</span>' +
          '<input type="number" min="1" step="1" value="' + L.sb + '" data-struct="' + i + ':sb">' +
          '<input type="number" min="1" step="1" value="' + L.bb + '" data-struct="' + i + ':bb">' +
          '<input type="number" min="0" step="1" value="' + L.ante + '" data-struct="' + i + ':ante">' +
          '<button class="btn-mini" data-act="struct-del" data-idx="' + i + '" title="删除这一级">' + ico('x') + '</button>' +
          '</div>';
      }).join('');
  }

  /* ---------------- 数据统计页 ---------------- */
  function pct1(v) { return (v || 0).toFixed(1) + '%'; }
  function viewStats() {
    var st = App.stats;
    var af = App.afVal();
    var afTxt = !isFinite(af) ? '∞' : af.toFixed(2);
    var bb = App.bb100();
    var core = '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">' +
      stat(fmt(st.hands), '总手数') +
      stat(App.winRate().toFixed(1) + '%', '赢手率', 'gold-t') +
      stat((st.profit >= 0 ? '+' : '') + fmt(st.profit), '累计盈亏', st.profit >= 0 ? 'good-t' : 'red-t') +
      stat(pct1(App.vpipPct()), '入池率 VPIP') +
      stat(pct1(App.pfrPct()), '翻前加注率 PFR') +
      stat(afTxt, '翻后激进度 AF') +
      stat(pct1(App.wtsdPct()), '摊牌率 WTSD') +
      stat((bb >= 0 ? '+' : '') + bb.toFixed(1), 'BB/100', bb >= 0 ? 'good-t' : 'red-t') +
      stat(fmt(st.bestPot), '最大赢池') +
      '</div>' +
      '<p class="hint mt">VPIP＝翻前主动投钱入池的手数占比；PFR＝翻前加注占比；AF＝翻后（下注+加注）÷ 跟注；' +
      'WTSD＝看到翻牌后走到摊牌的占比；BB/100＝每 100 手净赢多少个大盲。样本越大越准（当前 ' + fmt(st.hands) + ' 手）。</p>';

    /* 最近 40 手盈亏柱状走势 */
    var rec = st.recent || [];
    var maxAbs = 1;
    rec.forEach(function (x) { if (Math.abs(x) > maxAbs) maxAbs = Math.abs(x); });
    var bars = rec.length ? rec.map(function (x, i) {
      var hgt = Math.max(6, Math.round(Math.abs(x) / maxAbs * 100));
      var no = st.hands - rec.length + i + 1;
      return '<i class="' + (x >= 0 ? 'up' : 'down') + '" style="height:' + hgt + '%" title="第 ' + no + ' 手 ' + (x >= 0 ? '+' : '') + fmt(x) + '"></i>';
    }).join('') : '';
    var chart = '<div class="bar-chart' + (rec.length ? '' : ' empty') + '">' +
      (bars || '<span class="hint">打几手牌后这里会出现最近 40 手的盈亏柱</span>') + '</div>';

    function brRow(name, o) {
      var wr = o.hands > 0 ? (o.wins / o.hands * 100).toFixed(1) + '%' : '—';
      return '<tr><td>' + name + '</td><td class="n">' + fmt(o.hands) + '</td><td class="n">' + fmt(o.wins) + '</td><td class="n">' + wr + '</td></tr>';
    }
    var tbl = '<table class="odds-table"><thead><tr><th>赛制 / 玩法</th><th>手数</th><th>赢手</th><th>赢手率</th></tr></thead><tbody>' +
      brRow('现金桌', st.byMode.cash) + brRow('锦标赛', st.byMode.tour) + brRow('Sit & Go', st.byMode.sng) +
      '<tr class="sep"><td colspan="4" class="dim">按玩法</td></tr>' +
      brRow('德州扑克', st.byVariant.holdem) + brRow('奥马哈（4 张）', st.byVariant.omaha) + brRow('5 张奥马哈', st.byVariant.omaha5) +
      brRow('短牌 6+', st.byVariant.shortdeck || { hands: 0, wins: 0 }) +
      brRow('自研六张', st.byVariant.six || { hands: 0, wins: 0 }) +
      brRow('松果扑克', st.byVariant.pineapple || { hands: 0, wins: 0 }) +
      '</tbody></table>';

    var achs = App.ACH_DEFS.map(function (d) {
      var iso = App.ach.got[d.id];
      return '<div class="ach-card' + (iso ? ' got' : '') + '">' +
        '<span class="ach-ic">' + ico(d.icon) + '</span>' +
        '<div class="ach-tx"><div class="ach-n">' + d.name + '</div><div class="ach-d">' + d.desc + '</div>' +
        '<div class="ach-s">' + (iso ? '已解锁 · ' + App.stampOf(iso) : '未解锁') + '</div></div></div>';
    }).join('');

    return topbar('数据统计', '本地战绩 · 成就 ' + App.achCount() + '/' + App.ACH_DEFS.length,
      '<button class="btn ghost" data-nav="history">' + ico('clock') + '历史</button>' +
      '<button class="btn ghost" data-nav="settings">' + ico('sliders') + '设置</button>', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>核心数据</h2>' + core + '</section>' +
      '<section class="panel"><h2>最近 ' + rec.length + ' 手盈亏走势 <span class="dim">（每根柱 = 1 手的筹码增减，绿盈红亏）</span></h2>' + chart + '</section>' +
      '<section class="panel"><h2>分项统计</h2>' + tbl + '</section>' +
      '<section class="panel"><h2>成就墙 <span class="dim">已解锁 ' + App.achCount() + ' / ' + App.ACH_DEFS.length + '</span></h2>' +
      '<div class="ach-grid">' + achs + '</div>' +
      '<div class="row wrap mt"><button class="btn ghost" data-act="ach-reset">重置成就</button></div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer></div>';
  }

  /* ---------------- 牌局历史页 ---------------- */
  function viewHistory() {
    var H = App.history;
    var rows = H.length ? H.map(function (h, i) {
      var vn = variantName(h.variant);
      var d = new Date(h.at);
      var time = isNaN(d.getTime()) ? '' : (pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()));
      var holes = (h.heroHole || []).map(function (c) { return cardHTML(c, 'small'); }).join('');
      var delta = h.heroDelta >= 0 ? '+' + fmt(h.heroDelta) : fmt(h.heroDelta);
      return '<button class="hist-row" data-act="hist-open" data-idx="' + i + '">' +
        '<span class="hist-time">' + time + '</span>' +
        '<span class="hist-cards">' + holes + '</span>' +
        '<span class="hist-info">' + modeShort(h.mode) + (vn ? ' · ' + vn : '') + ' · 第 ' + h.handNo + ' 手 · 底池 ' + fmt(h.pot) + '</span>' +
        '<span class="hist-delta ' + (h.heroDelta >= 0 ? 'good-t' : 'red-t') + '">' + delta + '</span></button>';
    }).join('') : '<p class="muted">还没有牌局记录。打一手牌后，这里会保存最近 30 手的底牌、公共牌、底池与盈亏，点开任意一行可看完整复盘。</p>';

    return topbar('牌局历史', '最近 ' + App.history.length + ' / 30 手 · 点一行看复盘',
      '<button class="btn ghost" data-nav="stats">' + ico('chart') + '数据</button>' +
      '<button class="btn ghost" data-nav="settings">' + ico('sliders') + '设置</button>', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>最近的手牌</h2><div class="hist-list">' + rows + '</div>' +
      (H.length ? '<div class="row wrap mt"><button class="btn danger" data-act="hist-clear">清空牌局历史</button></div>' : '') +
      '</section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a></footer></div>';
  }

  /* ---------------- 牌桌 ---------------- */
  function seatPos(i, n) {
    var a = (90 + i * 360 / n) * Math.PI / 180;
    return { x: 50 + 41 * Math.cos(a), y: 50 + 37 * Math.sin(a) };
  }

  function cardHTML(code, cls) {
    var red = Cards.isRed(code);
    return '<span class="pcard ' + (red ? 'red' : 'black') + ' ' + (cls || '') + '">' +
      Cards.rankLabel(Cards.rank(code)) + '<span class="suit">' + Cards.SYMS[Cards.suit(code)] + '</span></span>';
  }
  function backHTML(cls) { return '<span class="pcard back ' + (cls || '') + '"></span>'; }

  function seatHTML(p, G) {
    var n = G.players.length;
    var pos = seatPos(p.id, n);
    var cls = ['seat'];
    if (p.isHero) cls.push('hero');
    if (p.folded && !p.out) cls.push('folded');
    if (p.out) cls.push('out');
    if (p.allIn) cls.push('allin');
    if (G.phase === 'betting' && G.toAct === p.id) cls.push('turn');

    var showFace = p.isHero || App.S.peek ||
      (G.phase === 'handover' && G.result && G.result.showdown && !p.folded);
    var cards;
    if (p.out || !p.hole.length) cards = '';
    else if (showFace) cards = p.hole.map(function (c) { return cardHTML(c, ''); }).join('');
    else {
      cards = '';
      for (var bi = 0; bi < p.hole.length; bi++) cards += backHTML();
    }

    var tag;
    if (p.out) tag = '<span class="sname">' + esc(p.name) + '</span><span class="schips">' +
      (p.place ? '第 ' + p.place + ' 名' : '已离桌') + '</span>';
    else tag = '<span class="sname">' + esc(p.name) + '</span>' +
      '<span class="schips">' + fmt(p.chips) + '</span>';
    if (!p.isHero && p.style && !p.out) {
      tag = '<span class="sstyle ' + p.style.id + '" title="' + esc(p.style.desc) + '">' + p.style.name + '</span>' + tag;
    }
    if (!p.isHero && !p.out && App.S.showHud && p.hud && p.hud.hands >= 1) {
      var hd = p.hud;
      var vpP = Math.round(hd.vpip / hd.hands * 100), pfP = Math.round(hd.pfr / hd.hands * 100);
      tag += '<span class="shud" title="对手 HUD（本局 ' + hd.hands + ' 手）：入池率 VPIP ' + vpP + '% · 翻前加注率 PFR ' + pfP + '%' +
        (hd.sd ? ' · 摊牌 ' + hd.sd + ' 次' : '') + '">VPIP ' + vpP + ' · PFR ' + pfP + '</span>';
    }

    return '<div class="' + cls.join(' ') + '" data-pid="' + p.id + '" style="left:' + pos.x.toFixed(2) + '%;top:' + pos.y.toFixed(2) + '%">' +
      '<div class="seat-cards">' + cards + '</div>' +
      '<div class="seat-tag">' + tag + '</div>' +
      (p.committed > 0 ? '<div class="sbet">' + fmt(p.committed) + '</div>' : '') +
      (p.lastAction ? '<div class="sact">' + esc(p.lastAction) + '</div>' : '') +
      (G.dealer === p.id && !p.out ? '<div class="sbtn" title="庄家按钮">D</div>' : '') +
      '</div>';
  }

  function viewGame() {
    var G = Engine.state();
    var S = App.S;
    var isDaily = !!(G.cfg && G.cfg.daily);
    var modeName = isDaily ? '每日挑战' : (MODES[G.mode] ? MODES[G.mode].name : '现金桌');
    var sd = G.variant === 'shortdeck';
    var blinds = sd ? ('前注 ' + G.bb + ' · 按钮 ' + G.bb)
      : ((G.sb + '/' + G.bb) + (G.ante ? ' 前注' + G.ante : ''));
    var vnGame = variantName(G.variant);
    var rules = G.rules || {};
    var extras = [];
    if (isDaily) extras.push(G.cfg.daily.date || '');
    if (G.mode === 'cash' && !isDaily) {
      if (G.isBomb) extras.push('炸弹底池');
      if (rules.straddle && G.stratIdx >= 0) extras.push('跨注 2BB');
      if (rules.bounty72) extras.push('7-2 赏金');
      if (rules.winButton) extras.push('赢家拿按钮');
      if (rules.standUp) extras.push('Stand Up');
      if (rules.runTwice) extras.push('全下发两次');
      if (G.cap > 0) extras.push('封顶 ' + G.cap);
      if (rules.shortTrack) extras.push('超短码');
    }
    if (rules.jackpot && G.mode === 'cash') extras.push('坏牌奖池 ' + fmt(G.jackpotPool || 0));
    var sub = (isDaily ? '每日挑战' : modeName) + ' · 第 ' + G.handNo + ' 手 · ' + (G.isBomb ? '' : '盲注 ') + blinds +
      (vnGame && !isDaily ? ' · ' + vnGame : '') +
      (extras.length ? ' · ' + extras.join(' / ') : '') +
      (G.mode !== 'cash' && !isDaily ? ' · 级别 ' + (G.level + 1) : '') +
      ' · 难度 ' + ({ easy: '轻松', normal: '普通', hard: '老手' }[S.difficulty] || '普通');

    var acts =
      '<button class="btn-mini' + (S.showEquity ? ' on' : '') + '" data-act="toggle-equity" title="实时胜率">' + ico('scale') + '胜率</button>' +
      '<button class="btn ghost" data-nav="settings" title="设置" aria-label="设置">' + ico('sliders') + '</button>' +
      '<button class="btn ghost" data-nav="about" title="关于" aria-label="关于">' + ico('info') + '</button>' +
      (isDaily
        ? '<button class="btn ghost danger" data-act="daily-quit">退出挑战</button>'
        : '<button class="btn ghost danger" data-act="leave">离开牌桌</button>');

    /* 中央 */
    var boardNShow = G.variant === 'six' ? 6 : 5;
    var board = '';
    for (var i = 0; i < boardNShow; i++) {
      board += G.board[i] !== undefined
        ? cardHTML(G.board[i], i >= lastBoardN ? 'deal-in' : '')
        : '<span class="pcard empty"></span>';
    }
    var pot = Engine.totalPot();
    var streetTag = G.phase === 'discard' ? '松果弃牌' : (G.street ? (G.street === 'sixth' ? '第六街' : (Engine.STREET_NAMES[G.street] + '圈')) : '');
    if (G.phase === 'handover') streetTag = '本手结束';

    var center = '<div class="center-cards">' +
      '<div class="board' + (boardNShow === 6 ? ' six' : '') + '">' + board + '</div>' +
      '<div class="pot-line"><span class="pot-chip">底池 <span id="potVal">' + fmt(pot) + '</span></span>' +
      '<span class="street-tag">' + streetTag + '</span></div>' +
      '<div class="equity-line" id="eqLine"></div>' +
      '<div class="hand-line" id="handLine"></div>' +
      '</div>';

    var seats = G.players.map(function (p) { return seatHTML(p, G); }).join('');

    /* 操作栏 */
    var info = Engine.actionInfo();
    var bar;
    if (G.phase === 'handover') {
      bar = '<div class="actionbar waiting">本手结束，查看结算…</div>';
    } else if (G.phase === 'discard') {
      bar = '<div class="actionbar waiting">松果扑克：请选择要弃掉的底牌…</div>';
    } else if (info && info.isHero) {
      bar = heroBar(info);
    } else if (info) {
      bar = '<div class="actionbar waiting">等待 <b>&nbsp;' + esc(info.name) + '&nbsp;</b> 行动…</div>';
    } else {
      bar = '<div class="actionbar waiting">发牌中…</div>';
    }

    /* 日志 */
    var logBox = '';
    if (S.showLog) {
      var items = G.log.slice(-60).map(function (l) {
        return '<div class="' + l.c + '">' + esc(l.t) + '</div>';
      }).join('');
      logBox = '<div class="logbox"><div class="lt">手牌日志</div><div class="llist" id="logList">' + items + '</div></div>';
    }

    return topbar('德州扑克', sub, acts, true) +
      '<div class="game-main">' +
      '<div class="table-col">' +
      '<div class="table-area">' +
      '<div class="felt"></div>' + center + seats +
      '</div>' + bar +
      '</div>' +
      '<div class="side-col">' + logBox + '</div>' +
      '</div>';
  }

  function heroBar(info) {
    var callLabel = info.canCheck ? '过牌' : (info.rawToCall > info.stack ? '全下跟注 ' + fmt(info.stack) : '跟注 ' + fmt(info.toCall));
    var raiseBox = '';
    if (info.canRaise) {
      if (sliderVal < info.minTo || sliderVal > info.maxTo) sliderVal = info.maxTo;
      raiseBox = '<div class="raise-box">' +
        '<div class="rb-top"><span class="hint">加注到</span>' +
        '<input type="range" id="raiseSlider" min="' + info.minTo + '" max="' + info.maxTo + '" step="1" value="' + sliderVal + '">' +
        '<span class="rb-amt" id="raiseAmt">' + fmt(sliderVal) + '</span></div>' +
        '<div class="rb-quick">' +
        '<button class="btn-mini" data-act="qmin">最小</button>' +
        '<button class="btn-mini" data-act="qhalf">½池</button>' +
        '<button class="btn-mini" data-act="qthree">¾池</button>' +
        '<button class="btn-mini" data-act="qpot">底池</button>' +
        '<button class="btn-mini" data-act="qallin">全下</button>' +
        '<button class="btn primary" data-act="raise" style="margin-left:auto">加注<span class="key">R</span></button>' +
        '</div></div>';
    }
    return '<div class="actionbar">' +
      '<div class="act-btns">' +
      '<button class="btn danger" data-act="fold">弃牌<span class="key">F</span></button>' +
      '<button class="btn good" data-act="call">' + callLabel + '<span class="key">C</span></button>' +
      '</div>' + raiseBox + '</div>';
  }

  /* ---------------- 胜率估算（分块蒙特卡洛） ---------------- */
  var eq = { key: '', win: 0, tie: 0, lose: 0, iters: 0, target: 400, timer: null, running: false };

  function equityKey(G) {
    var hero = G.players[0];
    if (G.phase === 'idle' || G.phase === 'over') return '';
    if (hero.folded || hero.out || !hero.hole.length) return '';
    var opp = Engine.inHandPlayers().filter(function (p) { return !p.isHero; }).length;
    if (opp < 1) return '';
    if (G.phase !== 'betting' && G.phase !== 'handover') return '';
    return hero.hole.join(',') + '|' + G.board.join(',') + '|' + opp + '|' + G.phase;
  }

  function updateEquity(reset) {
    var el = $('eqLine');
    if (!el) return;
    var G = Engine.state();
    var show = App.S.showEquity && G;
    var key = show ? equityKey(G) : '';
    if (!key) { el.innerHTML = ''; eq.key = ''; return; }
    if (key !== eq.key) {
      eq = { key: key, win: 0, tie: 0, lose: 0, iters: 0, target: 400, timer: null, running: false };
    }
    renderEquity(el);
    if (eq.iters < eq.target && !eq.running) {
      eq.running = true;
      eq.timer = setTimeout(equityChunk, 10);
    }
  }

  function equityChunk() {
    eq.running = false;
    var G = Engine.state();
    if (!G || !eq.key) return;
    var hero = G.players[0];
    var opp = Engine.inHandPlayers().filter(function (p) { return !p.isHero; }).length;
    if (opp < 1) return;
    var r = Cards.equity(hero.hole, G.board, opp, 50, hero.hole.length, { short: G.variant === 'shortdeck', six: G.variant === 'six', pineapple: G.variant === 'pineapple' });
    eq.win += r.win * 50; eq.tie += r.tie * 50; eq.lose += r.lose * 50;
    eq.iters += 50;
    var el = $('eqLine');
    if (el) renderEquity(el);
    if (eq.iters < eq.target && $('eqLine')) {
      eq.running = true;
      eq.timer = setTimeout(equityChunk, 10);
    }
  }

  function renderEquity(el) {
    if (eq.iters < 50) { el.innerHTML = '胜率估算中…'; return; }
    var w = eq.win / eq.iters * 100, t = eq.tie / eq.iters * 100;
    el.innerHTML = '胜率 ' + w.toFixed(1) + '%<span class="bar"><i style="width:' + w.toFixed(1) + '%"></i></span>' +
      '平 ' + t.toFixed(1) + '% · 负 ' + (100 - w - t).toFixed(1) + '%' +
      (eq.iters < eq.target ? ' <span style="opacity:.6">（估算中）</span>' : '');
  }

  /* ---------------- 引擎事件 ---------------- */
  function speedMs() {
    var s = App.S.aiSpeed;
    var base = s === 'fast' ? 320 : s === 'slow' ? 1050 : 620;
    var G = Engine.state();
    var hero = G && G.players[0];
    /* 主角已弃牌/全下/出局时快进，少干等 */
    if (hero && (hero.folded || hero.allIn || hero.out)) base *= 0.55;
    return base + Math.random() * 180;
  }

  function onEngineEvent(e) {
    if (currentView() !== 'game') {
      if (e.type === 'game-over') handleGameOver(e.G.summary);
      return;
    }
    render();
    if (e.type === 'turn') ensureTurn();
    else if (e.type === 'runout') scheduleRunout();
    else if (e.type === 'discard') { if ($('modalMask').hidden) showDiscardModal(); }
    else if (e.type === 'street') { beep(700, 0.07, 'triangle', 0.03); updateEquity(true); }
    else if (e.type === 'hand-start') { beep(880, 0.06, 'square', 0.02); }
    else if (e.type === 'action') { playActionSound(e.data); }
    else if (e.type === 'level') { toast('升盲'); beep(980, 0.14, 'square', 0.04); }
    else if (e.type === 'hand-result') {
      var gotA = App.onHandResult(e.G) || [];
      showHandResult();
      notifyAch(gotA);
    }
    else if (e.type === 'game-over') handleGameOver(e.G.summary);
  }

  /* 新解锁成就提示 */
  function notifyAch(list) {
    if (!list || !list.length) return;
    var names = list.map(function (d) { return d.name; }).join('、');
    toast('解锁成就：' + names);
    beep(880, 0.1, 'triangle', 0.05);
    setTimeout(function () { beep(1175, 0.16, 'triangle', 0.05); }, 110);
  }

  function heroHandText(G) {
    var hero = G && G.players[0];
    if (!hero || hero.out || hero.folded || !hero.hole || hero.hole.length < 2) return '';
    var nb = G.board.length;
    var sd = G.variant === 'shortdeck';
    if (G.variant === 'omaha' || G.variant === 'omaha5') {
      return nb >= 3 ? Cards.describe(Cards.classifyOmaha(hero.hole, G.board)) : '';
    }
    if (G.variant === 'pineapple' && hero.hole.length > 2) {
      if (nb >= 3) return Cards.describe(Cards.classifyBestTwo(hero.hole, G.board));
      var h0 = hero.hole, pr = Cards.rank(h0[0]), same = false, hi = Cards.rank(h0[0]);
      for (var hi2 = 0; hi2 < h0.length; hi2++) {
        if (Cards.rank(h0[hi2]) > hi) hi = Cards.rank(h0[hi2]);
        for (var hj = hi2 + 1; hj < h0.length; hj++) {
          if (Cards.rank(h0[hi2]) === Cards.rank(h0[hj])) { pr = Cards.rank(h0[hi2]); same = true; }
        }
      }
      return same ? '一对 ' + Cards.rankLabel(pr) + '（3 张待弃 1）' : Cards.rankLabel(hi) + ' 高牌（3 张待弃 1）';
    }
    if (nb < 3) {
      var r1 = Cards.rank(hero.hole[0]), r2 = Cards.rank(hero.hole[1]);
      return r1 === r2 ? '一对 ' + Cards.rankLabel(r1) :
        Cards.rankLabel(Math.max(r1, r2)) + ' 高牌';
    }
    if (G.variant === 'six') return Cards.describe(Cards.classifySix(hero.hole.concat(G.board)));
    return Cards.describe(Cards.classify(hero.hole.concat(G.board), sd));
  }
  function updateHeroHand(G) {
    var el = $('handLine');
    if (!el) return;
    var txt = heroHandText(G);
    el.innerHTML = txt ? '当前牌型 <b>' + esc(txt) + '</b>' : '';
    el.classList.toggle('strong', !!txt && /顺子|同花|葫芦|四条|三条|两对|同色|三对/.test(txt));
  }

  function playActionSound(a) {
    if (!a) return;
    if (a.type === 'fold') beep(220, 0.09, 'sawtooth', 0.03);
    else if (a.type === 'check') beep(360, 0.05, 'sine', 0.025);
    else if (a.type === 'call') beep(440, 0.08, 'triangle', 0.035);
    else if (a.type === 'raise') {
      beep(620, 0.07, 'square', 0.03);
      setTimeout(function () { beep(780, 0.06, 'triangle', 0.025); }, 55);
    }
    if (a.allIn) { toast(a.name + ' 全下'); beep(520, 0.12, 'sawtooth', 0.035); }
  }

  function animatePotAndBets(G) {
    var pot = Engine.totalPot();
    var chip = document.querySelector('.pot-chip');
    var pv = $('potVal');
    if (pv) {
      if (lastPot === pot || typeof requestAnimationFrame !== 'function') pv.textContent = fmt(pot);
      else {
        var from = lastPot, to = pot, t0 = performance.now(), dur = 280;
        (function step(now) {
          if (!pv.isConnected) return;
          var k = Math.min(1, (now - t0) / dur);
          pv.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
          if (k < 1) requestAnimationFrame(step);
        })(t0);
      }
    }
    if (chip && lastPot > 0 && pot > lastPot) {
      chip.classList.remove('bump'); void chip.offsetWidth; chip.classList.add('bump');
    }
    lastPot = pot;
    G.players.forEach(function (p) {
      var seatEl = document.querySelector('.seat[data-pid="' + p.id + '"]');
      if (!seatEl) return;
      var betEl = seatEl.querySelector('.sbet');
      if (betEl && p.committed > (lastBets[p.id] || 0)) {
        betEl.classList.remove('bet-pop'); void betEl.offsetWidth; betEl.classList.add('bet-pop');
      }
      seatEl.classList.toggle('allin', !!p.allIn);
      lastBets[p.id] = p.committed;
    });
  }

  function ensureTurn() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    /* 有明确行动者时取消可能残留的续牌定时器（防止跳过本街下注） */
    if (runoutTimer) { clearTimeout(runoutTimer); runoutTimer = null; }
    var G = Engine.state();
    if (!G || G.phase !== 'betting') return;
    var info = Engine.actionInfo();
    if (!info || info.isHero) return;
    aiTimer = setTimeout(function () {
      aiTimer = null;
      var g2 = Engine.state();
      if (!g2 || g2.phase !== 'betting' || currentView() !== 'game') return;
      var i2 = Engine.actionInfo();
      if (!i2 || i2.isHero) return;
      Engine.aiAct();
    }, speedMs());
  }

  function scheduleRunout() {
    if (runoutTimer) { clearTimeout(runoutTimer); runoutTimer = null; }
    runoutTimer = setTimeout(function () {
      runoutTimer = null;
      var G = Engine.state();
      if (!G || G.phase !== 'betting' || currentView() !== 'game') return;
      if (G.toAct >= 0) return; /* 已有行动者 → 这一轮该下注，不是续牌 */
      Engine.runoutStep();
    }, speedMs() * 0.85);
  }

  /* 结算弹窗 */
  function showHandResult() {
    var G = Engine.state();
    var R = G && G.result;
    if (!R) return;
    if (!$('modalMask').hidden) return; /* 已在展示（渲染兜底先开过） */
    beep(R.pots.some(function (w) { return w.winners.some(function (x) { return x.id === 0; }); }) ? 700 : 300,
      0.14, 'triangle', 0.04);

    var omahaV = G.variant === 'omaha' || G.variant === 'omaha5';
    var sdV = G.variant === 'shortdeck';
    var sixV = G.variant === 'six';
    var pineV = G.variant === 'pineapple';
    function evCards(hole, bd) {
      if (!bd || bd.length < 3) return null;
      if (omahaV) return Cards.classifyOmaha(hole, bd);
      if (sixV) return Cards.classifySix(hole.concat(bd));
      if (pineV && hole && hole.length > 2) return Cards.classifyBestTwo(hole, bd);
      return Cards.classify(hole.concat(bd), sdV);
    }

    var body = '';
    if (R.runTwice && R.boards && R.boards.length === 2) {
      body += '<div class="res-boards">' +
        '<div class="res-board-row"><span class="hint">牌面 1</span>' + R.boards[0].map(function (c) { return cardHTML(c, 'small'); }).join('') + '</div>' +
        '<div class="res-board-row"><span class="hint">牌面 2</span>' + R.boards[1].map(function (c) { return cardHTML(c, 'small'); }).join('') + '</div>' +
        '</div><div class="hint res-note">全下发两次：总底池对半分，两个牌面各自结算（零头归牌面 1）</div>';
    } else if (R.board && R.board.length) {
      body += '<div class="row" style="gap:5px;margin-bottom:10px;flex-wrap:wrap">' +
        '<span class="hint">公共牌：</span>' +
        R.board.map(function (c) { return cardHTML(c, 'small'); }).join('') + '</div>';
    }
    var winAmt = {};
    (R.pots || []).forEach(function (pt) {
      var share = Math.floor(pt.amt / pt.winners.length);
      var rem = pt.amt - share * pt.winners.length;
      pt.winners.forEach(function (w, k) {
        winAmt[w.id] = (winAmt[w.id] || 0) + share + (k < rem ? 1 : 0);
      });
    });
    var shown = G.players.filter(function (p) {
      return !p.folded && !p.out && p.hole && p.hole.length;
    });
    body += '<div class="res-title">在场玩家摊牌</div>';
    shown.forEach(function (p) {
      var ev = evCards(p.hole, R.board);
      var desc = ev ? Cards.describe(ev) : '';
      if (R.runTwice && R.boards && R.boards.length === 2) {
        var e1 = evCards(p.hole, R.boards[0]), e2 = evCards(p.hole, R.boards[1]);
        desc = '牌面1 ' + (e1 ? Cards.describe(e1) : '—') + ' · 牌面2 ' + (e2 ? Cards.describe(e2) : '—');
      }
      var amt = winAmt[p.id] || 0;
      body += '<div class="res-line' + (amt ? ' winner' : '') + '">' +
        '<span class="who">' + esc(p.name) + (p.isHero ? '（你）' : '') + '</span>' +
        '<span class="cards">' + p.hole.map(function (c) { return cardHTML(c, 'small'); }).join('') + '</span>' +
        '<span class="hand-desc">' + (desc ? esc(desc) : '<span class="dim">—</span>') + '</span>' +
        '<span class="win-amt">' + (amt ? '+' + fmt(amt) : '—') + '</span></div>';
    });

    /* 附加规则结算提示 */
    var notes = [];
    if (R.isBomb) notes.push('炸弹底池：全员先交前注、跳过翻前直接发翻牌');
    if (R.side72) notes.push('7-2 赏金：' + R.side72.name + ' 用 7-2 不同花赢池，每位对手付 ' + R.side72.each + '，共收 ' + fmt(R.side72.amt));
    if (R.standUp) notes.push('Stand Up 罚金：' + R.standUp.name + ' 最后持标，按每人 1BB 共付 ' + fmt(R.standUp.amt));
    if (R.winBtn) notes.push('赢家拿按钮：' + R.winBtn.name + ' 下一手坐按钮位');
    if (R.jackpot) {
      if (R.jackpot.hit) {
        var jp = R.jackpot;
        var roleTxt = { loser: '输家', winner: '赢家', table: '同桌' };
        var shareTxt = (jp.shares || []).map(function (s) {
          return s.name + '（' + (roleTxt[s.role] || s.role) + '）+' + fmt(s.amt);
        }).join('、');
        notes.push('坏牌奖池触发！' + jp.loser.name + ' 的' + jp.loser.hand + '被 ' + jp.winner.name + ' 的' + jp.winner.hand +
          '击败，奖池 ' + fmt(jp.poolBefore + jp.contrib) + ' 全桌分配：' + shareTxt);
      } else {
        notes.push('坏牌奖池：本手抽 ' + fmt(R.jackpot.contrib) + ' 入池，当前奖池 ' + fmt(R.jackpot.poolAfter));
      }
    }
    if (notes.length) {
      body += '<div class="res-notes">' + notes.map(function (n) { return '<div class="res-note">' + esc(n) + '</div>'; }).join('') + '</div>';
    }

    var isDaily = !!(G.cfg && G.cfg.daily);
    var btns = isDaily
      ? [{ label: '结算挑战', cls: 'primary', fn: finishDailyChallenge }]
      : [
        { label: '复盘', cls: 'ghost', fn: function () { showHandReplay(G); } },
        { label: '继续', cls: 'primary', fn: function () { clearAuto(); Engine.nextHand(); } }
      ];
    showModal((isDaily ? '每日挑战 · ' : '') + '第 ' + R.handNo + ' 手' + (R.isBomb ? ' · 炸弹底池' : '') + ' · 底池 ' + fmt(R.pot), body, btns);
    armAutoNext();
  }

  /* 松果扑克：翻前下注结束后选择弃掉 1 张底牌 */
  function showDiscardModal() {
    var G = Engine.state();
    if (!G || G.phase !== 'discard' || modalOpen()) return;
    var hero = G.players[0];
    if (!hero || !hero.hole || hero.hole.length !== 3) return;
    var body = '<p class="muted">翻前下注结束：从 3 张底牌中弃掉 1 张，保留 2 张进入翻牌圈。</p>' +
      '<div class="discard-row">' + hero.hole.map(function (c) { return cardHTML(c, ''); }).join('') + '</div>' +
      '<p class="hint">选择的牌会永久弃掉，之后按德州规则（2 张底牌 + 5 张公共牌）比牌。</p>';
    var btns = hero.hole.map(function (c, i) {
      return {
        label: '弃掉 ' + Cards.label(c), cls: 'ghost',
        fn: (function (idx) { return function () { Engine.discardHero(idx); }; })(i)
      };
    });
    showModal('松果扑克 · 选择要弃掉的底牌', body, btns);
    beep(620, 0.07, 'triangle', 0.03);
  }

  /* 每日挑战：结算本手并记录今日最佳与连胜 */
  function finishDailyChallenge() {
    var G = Engine.state();
    var R = G && G.result;
    if (!R) return;
    var date = (G.cfg && G.cfg.daily && G.cfg.daily.date) || App.dateKeyOf(new Date());
    var delta = Number(R.heroDelta) || 0;
    var rec = App.recordDaily(date, delta);
    var st = rec.status;
    var rt = dailyRating(delta);
    Engine.abandon();
    var body = '<div class="daily-result-score ' + (delta > 0 ? 'gold-t' : (delta < 0 ? 'red-t' : '')) + '">' +
      (delta >= 0 ? '+' : '') + fmt(delta) + '</div>' +
      '<div class="daily-result-rating">评级 ' + rt.grade + ' · ' + rt.text + '</div>' +
      '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">' +
      stat(st.best === null ? '—' : (st.best > 0 ? '+' : '') + fmt(st.best), '今日最佳') +
      stat(st.plays + ' 次', '今日挑战次数') +
      stat(st.streak + ' 天', '当前连胜', st.streak > 0 ? 'gold-t' : '') +
      '</div>' +
      '<p class="hint mt">' + (rec.passedNow ? '今日已过关，连胜已记录。' : (delta > 0 ? '本手盈利，已计入今日次数。' : '净盈利（> 0）才算过关；同一日期牌面固定，可再试。')) + '</p>';
    showModal('每日挑战 · ' + date, body, [
      { label: '再打一次', cls: 'primary', fn: startDailyChallenge },
      { label: '回首页', cls: 'ghost', fn: function () { nav(''); } }
    ]);
  }

  /* ---------------- 手牌复盘 ---------------- */
  function showHandReplay(G, opts) {
    var R = G && G.result;
    if (!R || !R.replay) return;
    var rp = R.replay;
    var html = '<div class="replay-wrap">';
    if (rp.holes && rp.holes.length) {
      html += '<div class="replay-holes"><div class="hint">本手底牌</div>' +
        rp.holes.map(function (h) {
          return '<div class="replay-hole' + (h.folded ? ' folded' : '') + '">' +
            '<span class="rh-name">' + esc(h.name) +
            (h.style ? ' <i class="rh-style">' + esc(h.style) + '</i>' : '') + '</span>' +
            (h.hole && h.hole.length
              ? '<span class="rh-cards">' + h.hole.map(function (c) { return cardHTML(c, 'small'); }).join('') + '</span>'
              : '<span class="dim">—</span>') + '</div>';
        }).join('') + '</div>';
    }
    html += '<div class="replay-list">';
    var curStreet = '';
    (rp.timeline || []).forEach(function (a) {
      if (a.boardEvent) { html += '<div class="replay-street">' + esc(a.act) + '</div>'; return; }
      var stName = Engine.STREET_NAMES[a.street] || '';
      if (stName !== curStreet) { curStreet = stName; html += '<div class="replay-street">' + stName + '</div>'; }
      html += '<div class="replay-act' + (a.pid === 0 ? ' hero' : '') + '">' +
        '<span class="ra-n">' + esc(a.name) + '</span>' +
        '<span class="ra-a">' + esc(a.act) + '</span>' +
        '<span class="ra-p">池 ' + fmt(a.pot) + '</span></div>';
    });
    html += '</div></div>';
    if (opts && opts.fromHistory) {
      showModal('第 ' + R.handNo + ' 手 · 行动复盘（历史）', html, [
        { label: '关闭', cls: 'primary', fn: function () {} }
      ]);
      return;
    }
    showModal('第 ' + R.handNo + ' 手 · 行动复盘', html, [
      { label: '返回结算', cls: 'primary', fn: showHandResult },
      { label: '继续', cls: 'good', fn: function () { clearAuto(); Engine.nextHand(); } }
    ]);
  }

  /* ---------------- 自动进入下一手 ---------------- */
  function clearAuto() {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
  }
  function armAutoNext() {
    clearAuto();
    if (!App.S.autoNext) return;
    var G0 = Engine.state();
    if (G0 && G0.cfg && G0.cfg.daily) return; /* 每日挑战不自动继续，必须点结算挑战 */
    var waitMs = (G0 && G0.result && G0.result.jackpot && G0.result.jackpot.hit) ? 5000 : 2500;
    autoTimer = setTimeout(function () {
      autoTimer = null;
      var m = $('modalMask');
      if (!m || m.hidden || currentView() !== 'game') return;
      var G = Engine.state();
      if (!G || G.phase !== 'handover') return;
      closeModal();
      Engine.nextHand();
    }, waitMs);
  }

  function handleGameOver(summary) {
    if (!summary) return;
    stopTimers();
    var gotG = App.record(summary) || [];
    var body, title;
    if (summary.mode === 'cash') {
      title = summary.profit >= 0 ? '现金桌结算 · 盈利' : '现金桌结算 · 亏损';
      body = '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">' +
        stat(fmt(summary.stack), '起始筹码') +
        stat(fmt(summary.chips), '结束筹码') +
        stat((summary.profit >= 0 ? '+' : '') + fmt(summary.profit), '盈亏', summary.profit >= 0 ? 'good-t' : 'red-t') +
        '</div><p class="hint mt">共进行 ' + summary.hands + ' 手' + (summary.left ? '（提前离桌）' : '') + '。</p>';
    } else {
      title = summary.place === 1 ? '你赢得冠军' : '你获得第 ' + summary.place + ' 名';
      var rows = (summary.standings || []).map(function (s) {
        return '<tr' + (s.isHero ? ' style="color:var(--gold)"' : '') + '>' +
          '<td>' + s.place + '</td><td>' + esc(s.name) + '</td>' +
          '<td class="num">' + fmt(s.chips) + '</td></tr>';
      }).join('');
      body = '<table class="stand-table"><thead><tr><th>名次</th><th>选手</th><th class="num">筹码</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table>' +
        '<p class="mt">奖池 ' + fmt(summary.pool) + ' · 你的奖金 <b class="gold-t">' + fmt(summary.prize) + '</b>' +
        ' · 净盈亏 <b class="' + (summary.net >= 0 ? 'good-t' : 'red-t') + '">' +
        (summary.net >= 0 ? '+' : '') + fmt(summary.net) + '</b></p>' +
        '<p class="hint">（比赛因你出局/夺冠提前结束，仍在场的对手按筹码折算名次）</p>';
    }
    winJingle();
    showModal(title, body, [
      { label: '再来一局', cls: 'primary', fn: restartGame },
      { label: '回首页', cls: 'ghost', fn: function () { nav(''); } }
    ]);
    notifyAch(gotG);
  }

  function buildCfg() {
    var S = App.S;
    return {
      mode: S.mode, players: S.players, stack: S.stack, buyin: S.buyin,
      sb: S.sb, bb: S.bb,
      levelHands: S.mode === 'sng' ? 6 : S.levelHands,
      structure: S.customStruct ? JSON.parse(JSON.stringify(S.structure)) : null,
      difficulty: S.difficulty, heroName: S.heroName || '你', aiBlunder: S.aiBlunder,
      variant: S.variant,
      customProb: { on: !!S.customOn, holdem: S.probHoldem, omaha: S.probOmaha, omaha5: S.probOmaha5 },
      /* V0.2.16.2 新赛制 / 侧边局 / 波动桌型 */
      bombPot: S.bombPot, bombEvery: S.bombEvery, bombBB: S.bombBB,
      sideStraddle: S.sideStraddle, side72: S.side72, side72BB: S.side72BB,
      sideWinButton: S.sideWinButton, sideStandUp: S.sideStandUp,
      runTwice: S.runTwice, capBB: S.capBB, shortTrack: S.shortTrack,
      jackpot: S.jackpot, jackpotPool: Math.max(0, Math.round(Number(App.stats.jackpot) || 0))
    };
  }

  function startGame() {
    lastPot = 0; lastBets = {}; sliderVal = 0;
    Engine.newGame(buildCfg());
    Engine.startHand();
    if (currentView() !== 'game') nav('game');
    else render();
  }
  function restartGame() {
    lastPot = 0; lastBets = {}; sliderVal = 0;
    var G = Engine.state();
    if (G && G.cfg && G.cfg.daily) { startDailyChallenge(); return; }
    var cfg = G ? JSON.parse(JSON.stringify(G.cfg)) : buildCfg();
    cfg.jackpotPool = Math.max(0, Math.round(Number(App.stats.jackpot) || 0));
    Engine.newGame(cfg);
    Engine.startHand();
    nav('game');
    render();
  }
  /* 每日挑战：固定日期牌面，3 人单桌 1000 筹码一手定输赢 */
  function startDailyChallenge() {
    var S = App.S;
    var date = App.dateKeyOf(new Date());
    var deal = App.dailyDeal(date);
    lastPot = 0; lastBets = {}; sliderVal = 0;
    var cfg = {
      mode: 'cash', players: 3, stack: 1000, buyin: 1000, sb: 10, bb: 20, levelHands: 10,
      structure: null, difficulty: 'normal', heroName: S.heroName || '你', aiBlunder: 0,
      variant: 'holdem',
      customProb: { on: false, holdem: S.probHoldem, omaha: S.probOmaha, omaha5: S.probOmaha5 },
      daily: { date: date },
      bombPot: false, bombEvery: 5, bombBB: 2,
      sideStraddle: false, side72: false, side72BB: 2, sideWinButton: false, sideStandUp: false,
      runTwice: false, capBB: 0, shortTrack: false, jackpot: false, jackpotPool: 0
    };
    Engine.newGame(cfg);
    Engine.rigHand(deal.holes, deal.board);
    Engine.startHand();
    if (currentView() !== 'game') nav('game');
    else render();
  }

  /* ---------------- 交互 ---------------- */
  function quickRaise(kind) {
    var info = Engine.actionInfo();
    if (!info || !info.isHero || !info.canRaise) return;
    var pot = info.pot, target;
    if (kind === 'min') target = info.minTo;
    else if (kind === 'allin') target = info.maxTo;
    else {
      var frac = kind === 'half' ? 0.5 : kind === 'three' ? 0.75 : 1;
      var bet = Math.round(pot * frac);
      target = info.currentBet === 0 ? Math.max(bet, info.minTo) : info.currentBet + Math.max(bet, Engine.state().minRaise);
      if (target < info.minTo) target = info.minTo;
      if (target > info.maxTo) target = info.maxTo;
    }
    sliderVal = target;
    var sl = $('raiseSlider');
    if (sl) { sl.value = target; $('raiseAmt').textContent = fmt(target); }
  }

  function doRaise() {
    var info = Engine.actionInfo();
    if (!info || !info.isHero || !info.canRaise) return;
    var sl = $('raiseSlider');
    var v = sl ? Number(sl.value) : sliderVal;
    if (v < info.minTo) v = info.minTo;
    if (v > info.maxTo) v = info.maxTo;
    if (v >= info.maxTo) {
      /* 全下二次确认，防止滑杆误触 */
      if (Date.now() - allinAt > 2500) {
        allinAt = Date.now();
        toast('全下：再点一次「加注」确认');
        beep(300, 0.09, 'square', 0.03);
        return;
      }
      allinAt = 0;
    } else {
      allinAt = 0;
    }
    Engine.heroAct('raise', v);
  }

  function handleClick(e) {
    var navEl = e.target.closest('[data-nav]');
    if (navEl) { nav(navEl.getAttribute('data-nav')); return; }

    var odEl = e.target.closest('[data-oddsseg]');
    if (odEl) { oddsTab = odEl.getAttribute('data-oddsseg'); render(); return; }

    var segEl = e.target.closest('[data-seg]');
    if (segEl) {
      var key = segEl.getAttribute('data-seg'), val = segEl.getAttribute('data-val');
      var numKeys = { levelHands: 1, players: 1, bombEvery: 1, bombBB: 1, side72BB: 1, capBB: 1 };
      App.S[key] = numKeys[key] ? Number(val) : val;
      App.saveSet();
      beep(600, 0.05, 'square', 0.03);
      render();
      return;
    }

    var modeEl = e.target.closest('[data-mode]');
    if (modeEl) { App.S.mode = modeEl.getAttribute('data-mode'); App.saveSet(); render(); return; }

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
      case 'start-daily': startDailyChallenge(); break;
      case 'daily-quit': confirmDailyQuit(); break;
      case 'resume-game': nav('game'); break;
      case 'fold': Engine.heroAct('fold'); break;
      case 'call': {
        var cinfo = Engine.actionInfo();
        Engine.heroAct(cinfo && cinfo.canCheck ? 'check' : 'call');
        break;
      }
      case 'raise': doRaise(); break;
      case 'qmin': quickRaise('min'); break;
      case 'qhalf': quickRaise('half'); break;
      case 'qthree': quickRaise('three'); break;
      case 'qpot': quickRaise('pot'); break;
      case 'qallin': quickRaise('allin'); break;
      case 'toggle-equity':
        App.S.showEquity = !App.S.showEquity; App.saveSet(); render(); break;
      case 'leave':
        confirmLeave(); break;
      case 'prob-reset': {
        var arrKey = App.S.variant === 'omaha5' ? 'probOmaha5' : App.S.variant === 'omaha' ? 'probOmaha' : 'probHoldem';
        var base = App.S.variant === 'omaha5' ? Cards.PROBS_OMAHA5 : App.S.variant === 'omaha' ? Cards.PROBS_OMAHA : Cards.PROBS;
        var target = App.S[arrKey];
        for (var pi2 = 0; pi2 < 10 && pi2 < target.length; pi2++) target[pi2] = base[pi2].pct;
        App.saveSet();
        toast('已恢复真实概率');
        render();
        break;
      }
      case 'clear-stats':
        showModal('清空战绩', '<p class="muted">确定清空全部本地战绩统计吗？战绩、牌局历史与成就都会一并清空，此操作不可恢复。</p>', [
          { label: '清空', cls: 'danger', fn: function () { App.clearStats(); toast('战绩已清空'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      case 'ach-reset':
        showModal('重置成就', '<p class="muted">只清空已解锁的成就记录，战绩与牌局历史保留。</p>', [
          { label: '重置', cls: 'danger', fn: function () { App.clearAch(); toast('成就已重置'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      case 'hist-clear':
        showModal('清空牌局历史', '<p class="muted">确定清空最近 30 手的牌局历史吗？此操作不可恢复（不影响战绩与成就）。</p>', [
          { label: '清空', cls: 'danger', fn: function () { App.clearHistory(); toast('牌局历史已清空'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      case 'hist-open': {
        var hi = Number(actEl.getAttribute('data-idx'));
        var he = App.history[hi];
        if (he && he.result) showHandReplay({ result: he.result }, { fromHistory: true });
        break;
      }
      case 'struct-preset': {
        var pv = actEl.getAttribute('data-val');
        App.S.structure = Engine.structPreset(pv);
        App.S.structName = pv;
        App.saveSet();
        toast('已套用' + ({ standard: '标准', turbo: '快速', slow: '慢速' }[pv] || '') + '预设');
        render();
        break;
      }
      case 'struct-reset':
        App.S.structure = Engine.structPreset('standard');
        App.S.structName = 'standard';
        App.saveSet();
        render();
        break;
      case 'struct-add': {
        var arr = App.S.structure;
        if (arr.length >= 40) { toast('最多 40 级'); break; }
        var last = arr[arr.length - 1] || { sb: 10, bb: 20, ante: 0 };
        var nbb = Math.max(last.bb + 1, Math.round(last.bb * 2));
        arr.push({ sb: Math.max(last.bb, Math.round(nbb / 2)), bb: nbb, ante: Math.max(1, Math.round(nbb * 0.1)) });
        App.S.structName = 'custom';
        App.saveSet();
        render();
        break;
      }
      case 'struct-del': {
        var di = Number(actEl.getAttribute('data-idx'));
        if (App.S.structure.length <= 1) { toast('至少保留 1 级'); break; }
        App.S.structure.splice(di, 1);
        App.S.structName = 'custom';
        App.saveSet();
        render();
        break;
      }
      case 'reset-settings':
        showModal('恢复默认设置', '<p class="muted">将所有设置项恢复为出厂默认值（不影响战绩）。</p>', [
          { label: '恢复', cls: 'primary', fn: function () { App.resetSettings(); toast('已恢复默认设置'); render(); } },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      case 'export-save': {
        var txt = App.exportSave();
        var name = 'xy23poker-save-' + saveStamp() + '.json';
        try {
          var blob = new Blob([txt], { type: 'application/json;charset=utf-8' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url; a.download = name;
          document.body.appendChild(a); a.click(); document.body.removeChild(a);
          setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
          toast('存档已下载：' + name);
        } catch (err) { showSaveTextModal(txt); }
        break;
      }
      case 'copy-save': {
        var txt2 = App.exportSave();
        try {
          navigator.clipboard.writeText(txt2);
          toast('完整存档已复制到剪贴板');
        } catch (err) { showSaveTextModal(txt2); }
        break;
      }
      case 'import-save': {
        showModal('导入存档',
          '<p class="muted">选择存档文件，或直接粘贴存档 JSON 文本。导入将覆盖当前本机全部设置与战绩。</p>' +
          '<div class="field"><label>存档文件（.json）</label>' +
          '<input type="file" id="saveFile" accept=".json,application/json"></div>' +
          '<div class="field mt"><label>或粘贴存档文本</label>' +
          '<textarea id="saveText" rows="6" placeholder="粘贴导出的存档 JSON…"></textarea></div>', [
          { label: '确认导入', cls: 'primary', fn: doImportSave },
          { label: '取消', cls: 'ghost', fn: function () {} }
        ]);
        break;
      }
    }
  }

  function saveStamp() {
    var d = new Date();
    function pad(n) { return n < 10 ? '0' + n : '' + n; }
    return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
      '-' + pad(d.getHours()) + pad(d.getMinutes());
  }

  function showSaveTextModal(txt) {
    showModal('存档文本',
      '<p class="hint">自动下载不可用，请全选复制下面文本保存。</p>' +
      '<textarea id="saveOut" rows="10" readonly>' + esc(txt) + '</textarea>', [
      { label: '全选复制', cls: 'primary', fn: function () {
        var el = $('modalBody').querySelector('#saveOut');
        if (!el) return;
        try { el.select(); navigator.clipboard.writeText(el.value); toast('存档已复制到剪贴板'); }
        catch (e) { toast('请手动复制选中文本'); }
      } },
      { label: '关闭', cls: 'ghost', fn: function () {} }
    ]);
  }

  function doImportSave() {
    var body = $('modalBody');
    var textEl = body.querySelector('#saveText');
    var fileEl = body.querySelector('#saveFile');
    var txt = textEl ? textEl.value.trim() : '';
    var file = fileEl && fileEl.files && fileEl.files[0];
    function apply(raw) {
      var r = App.importSave(raw);
      if (!r.ok) { toast('导入失败：' + r.err); render(); return; }
      toast('存档导入成功（' + r.count + ' 项数据）');
      render();
    }
    if (file) {
      var reader = new FileReader();
      reader.onload = function () { apply(String(reader.result || '')); };
      reader.onerror = function () { toast('读取存档文件失败'); };
      reader.readAsText(file, 'utf-8');
    } else if (txt) apply(txt);
    else toast('请选择存档文件或粘贴存档文本');
  }

  function confirmDailyQuit() {
    showModal('退出今日挑战',
      '<p class="muted">退出后本手不会计入今日成绩，确定退出？</p>', [
      { label: '确认退出', cls: 'danger', fn: function () { Engine.abandon(); nav(''); } },
      { label: '继续挑战', cls: 'ghost', fn: function () {} }
    ]);
  }

  function confirmLeave() {
    var G = Engine.state();
    if (G && G.cfg && G.cfg.daily) { confirmDailyQuit(); return; }
    var isCash = G && G.mode === 'cash';
    showModal('离开牌桌',
      '<p class="muted">' + (isCash
        ? '结束当前现金桌并按你手上的筹码结算盈亏？'
        : '放弃这场比赛？买入的欢乐豆将损失（按名次结算奖金）。') + '</p>', [
      { label: '确认离开', cls: 'danger', fn: function () { Engine.leave(); } },
      { label: '继续玩', cls: 'ghost', fn: function () {} }
    ]);
  }

  function handleInput(e) {
    if (!e.target.closest) return;
    var stel = e.target.closest('[data-struct]');
    if (stel) {
      var sp = stel.getAttribute('data-struct').split(':');
      var si = Number(sp[0]), sfield = sp[1];
      var row = App.S.structure[si];
      if (!row) return;
      var sv = Math.max(0, Math.round(Number(stel.value) || 0));
      if (sfield === 'sb') { row.sb = Math.max(1, sv); if (row.bb < row.sb) row.bb = row.sb; }
      else if (sfield === 'bb') { row.bb = Math.max(1, sv); if (row.sb > row.bb) row.sb = row.bb; }
      else if (sfield === 'ante') row.ante = sv;
      App.S.structName = 'custom';
      App.saveSet();
      return;
    }
    var pel = e.target.closest('[data-probi]');
    if (pel) {
      var idx = Number(pel.getAttribute('data-probi'));
      var arrKey = App.S.variant === 'omaha5' ? 'probOmaha5' : App.S.variant === 'omaha' ? 'probOmaha' : 'probHoldem';
      var pv = Math.max(0, Math.min(80, Number(pel.value) || 0));
      if (App.S[arrKey] && idx >= 0 && idx < 10) {
        App.S[arrKey][idx] = pv;
        App.saveSet();
      }
      return;
    }
    var el = e.target.closest('[data-set]');
    if (!el) return;
    var key = el.getAttribute('data-set');
    var val = el.value;
    if (el.type === 'number' || el.type === 'range') {
      val = Number(val);
      if (isNaN(val)) return;
      if (key === 'players') val = Math.max(2, Math.min(9, Math.round(val)));
      else if (key === 'aiBlunder') val = Math.max(0, Math.min(50, Math.round(val)));
      else if (key === 'buyin' || key === 'stack') val = Math.max(100, Math.round(val));
      else val = Math.max(1, Math.round(val));
    }
    if (key === 'heroName') val = (val || '你').slice(0, 8);
    App.S[key] = val;
    App.saveSet();
    if (el.type === 'range') {
      var live = $('v-' + key);
      if (live) live.textContent = val;
    }
  }

  function handleChange(e) {
    var el = e.target.closest ? e.target.closest('[data-set]') : null;
    if (el && el.tagName === 'SELECT') render();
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
    var info = Engine.actionInfo();
    if (!info || !info.isHero) return;
    var k = e.key.toLowerCase();
    if (k === 'f') { Engine.heroAct('fold'); beep(220, 0.1, 'sawtooth', 0.03); }
    else if (k === 'c') { Engine.heroAct(info.canCheck ? 'check' : 'call'); beep(440, 0.08, 'triangle', 0.035); }
    else if (k === 'r') { doRaise(); }
    else if (k === 'a' && info.canRaise) { Engine.heroAct('raise', info.maxTo); }
  }

  function bind() {
    document.addEventListener('click', handleClick);
    document.addEventListener('input', handleInput);
    document.addEventListener('change', handleChange);
    document.addEventListener('keydown', handleKey);
    document.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'raiseSlider') {
        sliderVal = Number(e.target.value);
        var amt = $('raiseAmt');
        if (amt) amt.textContent = fmt(sliderVal);
      }
    });
    $('modalMask').addEventListener('click', function (e) { /* 仅按钮可关 */ });
    /* 结算弹窗：鼠标移上去暂停自动继续，移开恢复 */
    $('modalMask').addEventListener('mouseenter', clearAuto);
    $('modalMask').addEventListener('mouseleave', function () {
      var G = Engine.state();
      if (G && G.phase === 'handover' && !$('modalMask').hidden) armAutoNext();
    });
  }

  return {
    render: render, toast: toast, nav: nav, bind: bind, beep: beep, winJingle: winJingle,
    onEngineEvent: onEngineEvent, showModal: showModal, closeModal: closeModal,
    esc: esc, fmt: fmt, MODES: MODES, startGame: startGame
  };
})();
