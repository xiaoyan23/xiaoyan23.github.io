/* ============ 斗地主 · 界面层（视图 / 路由 / 牌桌 / 同屏交接过渡） ============ */
var UI = (function () {
  'use strict';

  var app = null;
  var aiTimer = null;
  var sel = [];                  /* 当前选中的手牌 id 列表 */
  var overShownTs = 0;           /* 已经弹过结算的局（按开局时间戳去重） */
  var nameErr = '';
  var toastTimer = null;
  var modalSticky = false;
  var actx = null;
  var hintCycle = { key: '', idx: -1, moves: [], note: null };
  var replayState = null;
  var pdkSel = [];
  var pdkOverTs = 0;
  var pdkAiTimer = null;
  var pdkHintIdx = -1;
  var ctrHl = '';                /* 记牌器点选高亮：当前高亮的点数 key */
  var peekTimer = null;          /* 长按看牌定时器 */
  var peekShown = false;
  var peekEl = null;
  var studioEdit = null;         /* 残局工坊编辑草稿 */
  var pdkRecordedTs = 0;         /* 跑得快结算已记入生涯的战绩时间戳 */
  var replayAnalysis = null;     /* 当前复盘的分析缓存 */

  var THEMES = [
    ['amber', '暖木琥珀', '#12161d', '#d7a061', '#e0a458'],
    ['celadon', '青瓷雾蓝', '#10161a', '#b4c2c6', '#86a8b8'],
    ['moss', '苔绿', '#111610', '#b4b396', '#9aa87f'],
    ['clay', '豆沙赤陶', '#151110', '#c7a390', '#c09a86'],
    ['mauve', '藕荷紫灰', '#131016', '#beaec5', '#ae9cb8'],
    ['slate', '墨玉青灰', '#111518', '#b6b9b6', '#9fabb3']
  ];
  var TING_HINT = {
    rank: '默认：开赛前随机翻一张牌，该点数的 4 张牌都是万能牌（可代替除大小王外任意牌，单出时只按自身牌面算）；点数癞子可开启 / 关闭硬软炸区分。',
    single: '开赛前随机翻一张牌作为听用牌，再放回牌堆正常发牌；拿到它的玩家可把它当万能牌用。',
    public: '开赛前随机抽中一张具体牌（含 3～2 的数字牌与人头牌，不含大小王）作为公共听用牌，不额外增加牌数；可代替除大小王外任意牌。可在下方选择「只有抽中这一张」或「同花色同点数都是听用牌」。',
    super: '在 54 张之外额外多 1 张超级万能牌混在牌堆里（总牌数 55 张，底牌变 4 张）：它既能当万能牌（可代替除大小王外任意牌），还能当作大王 / 小王，与单张王或双王一起组成王炸。',
    tiandi: '天地癞子：开局随机抽 1 个点数作为第一个癞子；叫地主结束、正式出牌前再抽 1 个不同点数作为第二个癞子（2 打 2 无叫地主阶段，开局一次抽好两个不同点数）；两个点数的牌都是万能牌，可开启 / 关闭硬软炸区分。'
  };
  var TING_SHORT = {
    rank: '听用牌 · 点数癞子',
    single: '听用牌 · 单张万能牌',
    public: '听用牌 · 公共听用牌',
    super: '听用牌 · 超级万能牌',
    tiandi: '听用牌 · 天地癞子'
  };
  var TING_HINT4 = {
    rank: '两副牌听用：随机翻一个点数，该点数的 8 张牌都是万能牌（可代替除大小王外任意牌，单出时只按自身牌面算）；可开启 / 关闭硬软炸区分。',
    single: '两副牌听用：随机翻 1 张牌作为听用牌，再放回牌堆正常发牌；拿到它的玩家可把它当万能牌用。',
    public: '两副牌听用：随机抽中一张具体牌（如 ♥7）作为公共听用牌，不额外增加牌数（仍是 108 张 / 每人 25 张 + 8 张底牌）。可选择只有抽中这一张，或两副牌中同花色同点数的 2 张都是听用牌；可代替除大小王外任意牌。',
    super: '两副牌听用：在 108 张之外额外多 1 张超级万能牌（底牌变 9 张，地主 34 张；2 打 2 则每人 27 张且超级牌必发到人、剩 1 张普通牌作废）；既可当万能牌，也固定当作大王，和真王组成双王 / 三王 / 天王炸。',
    tiandi: '两副牌天地癞子：开局随机抽 1 个点数为第一个癞子，叫分结束、正式出牌前再抽 1 个不同点数为第二个癞子（2 打 2 开局一次抽好两个不同点数）；每个点数的 8 张牌都是万能牌，可开启 / 关闭硬软炸区分。'
  };
  function tingHint(type, count) {
    return (count === 4 ? TING_HINT4 : TING_HINT)[type] || '';
  }
  function tingExtraHTML() {
    var S = App.S;
    if (S.rule !== 'ting') return '';
    var h = '';
    if (S.tingType === 'public') {
      h += field('公共听用牌子选项',
        '<div class="seg">' + seg('tingPublicMode', [['card', '抽中的具体 1 张'], ['same', '同花色同点数']], S.tingPublicMode || 'card') + '</div>',
        S.tingPublicMode === 'same'
          ? '抽中一张具体牌（如 ♥7）后，两副牌中所有同花色同点数的牌都是听用牌（4 人局 2 张；2/3 人一副牌仍 1 张）'
          : '默认：只有随机抽中的这一张具体牌是听用牌；4 人两副牌时另一张同花色同点数不算');
    }
    if (S.tingType === 'rank' || S.tingType === 'tiandi') {
      h += switchRow('tingSoftBomb', '启用硬 / 软炸区分',
        '默认开启：癞子参与的炸弹为软炸；4 张软炸无论点数都打不过 4 张硬炸（4 张原本真牌、不参与任何癞子），5 张软炸可以压过 4 张硬炸；关闭后不分软硬炸。纯癞子炸弹、重炸、王炸（含双王 / 三王 / 天王炸）等级不变',
        S.tingSoftBomb !== false);
      if (S.count !== 4) h += switchRow('tingFiveBomb', '启用 5 张及以上炸弹',
        '默认开启：点数癞子 / 天地癞子下，含癞子的 5 张及以上同点数牌可组成炸弹，例如 5 张软炸可以压过 4 张硬炸；关闭后 2 / 3 人局只允许 4 张炸弹（4 人两副牌原本支持 4～8 张炸弹）',
        S.tingFiveBomb !== false);
    }
    return h;
  }

  /* 线性图标（1.5px 等线宽，用于替代界面装饰性 Emoji） */
  var ICON_PATHS = {
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    puzzle: '<path d="M10 4a2 2 0 1 1 4 0h3v3a2 2 0 1 1 0 4v3h-3a2 2 0 1 0-4 0H7v-3a2 2 0 1 0 0-4V4h3z"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a3 3 0 0 0 3 5M17 6h3a3 3 0 0 1-3 5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    flag: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',
    chat: '<path d="M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14a4.5 4.5 0 0 0 8 0M9 9h.01M15 9h.01"/>',
    cards: '<rect x="4" y="5" width="11" height="15" rx="2"/><path d="M8 3h11v14"/>',
    check: '<path d="M5 12l5 5 10-11"/>',
    play: '<path d="M7 5l12 7-12 7V5z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    'arrow-left': '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
    pin: '<path d="M6 4h12v17l-6-4-6 4V4z"/>'
  };
  function ic(name) {
    var p = ICON_PATHS[name];
    return p ? '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>' : '';
  }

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

  /* 音效 */
  function beep(freq, dur, type, vol) {
    if (!App.S.sound) return;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      var t0 = actx.currentTime, v = vol || 0.045;
      g.gain.setValueAtTime(v, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (dur || 0.1));
      o.connect(g); g.connect(actx.destination);
      o.start(t0); o.stop(t0 + (dur || 0.1) + 0.03);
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
  function showModal(title, body, buttons, sticky) {
    $('modalTitle').innerHTML = title;
    $('modalBody').innerHTML = body;
    var wrap = $('modalBtns');
    wrap.innerHTML = '';
    modalSticky = !!sticky;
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
    if (replayState && replayState.timer) { clearInterval(replayState.timer); replayState.timer = null; }
    if ($('modalMask').hidden) return;
    $('modalMask').hidden = true;
    modalSticky = false;
  }
  function modalOpen() { return !$('modalMask').hidden; }

  /* ---------------- 路由 ---------------- */
  function currentView() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    if (h === 'settings') return 'settings';
    if (h === 'about') return 'about';
    if (h === 'names') return 'names';
    if (h === 'game') return 'game';
    if (h === 'net') return 'net';
    if (h === 'room') return 'room';
    if (h === 'endgame') return 'endgame';
    if (h === 'studio') return 'studio';
    if (h === 'career') return 'career';
    if (h === 'more') return 'more';
    if (h === 'pdk') return 'pdk';
    if (h === 'pdknet') return 'pdknet';
    if (h === 'pdkroom') return 'pdkroom';
    if (h === 'pdkplay') return 'pdkplay';
    return 'menu';
  }
  function nav(h) { location.hash = h; }

  /* ---------------- 配色 ---------------- */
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

  /* ---------------- 公共片段 ---------------- */
  function logoMark() {
    return '<span class="logo"><span class="lg-c lg-red">A</span><span class="lg-c">王</span></span>';
  }
  function topbar(title, sub, actsHTML, homeBtn) {
    return '<header class="topbar">' +
      '<div class="brand">' +
      '<button type="button" class="brand-home" data-act="logo-home" title="返回斗地主首页" aria-label="返回斗地主首页">' + logoMark() + '</button>' +
      (homeBtn ? '<button class="btn ghost brand-back" data-nav="">' + ic('arrow-left') + '首页</button>' : '') +
      '<div class="brand-txt"><h1>' + title + '</h1><div class="sub">' + sub + '</div></div></div>' +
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
      var off = disabled || o[2] === true;
      return '<button type="button" class="btn' + (String(cur) === String(o[0]) ? ' on' : '') + '"' +
        (off ? ' disabled' : '') +
        ' data-seg="' + key + '" data-val="' + o[0] + '">' + o[1] + '</button>';
    }).join('');
  }
  function switchRow(key, title, desc, on) {
    return '<div class="switch-row"><div><div class="sr-t">' + title + '</div>' +
      '<div class="sr-d">' + desc + '</div></div>' +
      '<div class="switch' + (on ? ' on' : '') + '" data-toggle="' + key + '"></div></div>';
  }
  var AI_NAMES = { easy: '轻松', normal: '普通', hard: '老手', master: '高手' };

  /* ---------------- 牌面渲染 ---------------- */
  function cardHTML(c, o) {
    o = o || {};
    var cls = 'card' + (o.sm ? ' sm' : '') + (o.sel ? ' sel' : '') + (o.hl ? ' hl' : '');
    var attr = o.noCid ? '' : ' data-cid="' + c.id + '"';
    if (c.ting) {
      return '<div class="' + cls + ' c-ting' + (o.wild ? ' wild' : '') + '"' + attr + '>' +
        '<span class="ct-star">★</span><span class="ct-txt">' + (c.sup ? '超级' : '听用') + '</span></div>';
    }
    if (c.r >= 16) {
      var big = c.r === 17;
      return '<div class="' + cls + (big ? ' c-jbig' : ' c-jsmall') + '"' + attr + '>' +
        '<span class="cr">' + (big ? '大' : '小') + '</span><span class="cr">王</span><span class="cs">★</span></div>';
    }
    var red = c.s === 1 || c.s === 3;
    var wild = o.wild || false;
    return '<div class="' + cls + (red ? ' red' : '') + (wild ? ' wild' : '') + '"' + attr + '>' +
      (wild ? '<span class="wild-star">★</span>' : '') +
      '<span class="cr">' + Engine.rankName(c.r) + '</span><span class="cs">' + Engine.SUIT[c.s] + '</span></div>';
  }
  function backCard(sm) { return '<div class="card back' + (sm ? ' sm' : '') + '"></div>'; }
  function cardsRow(cards, G) {
    var h = '';
    for (var i = 0; i < cards.length; i++) {
      h += cardHTML(cards[i], { sm: true, wild: Engine.isWild(G, cards[i]), noCid: true });
    }
    return '<div class="cards-row">' + h + '</div>';
  }

  /* ---------------- 对局视图助手 ---------------- */
  function viewingSeat(G) {
    if (G.mode === 'online') {
      if (G.online && G.online.spectator) return 0;
      var ms = (G.online && typeof G.online.mySeat === 'number') ? G.online.mySeat : 0;
      return Engine.viewSeatOfIdentity ? Engine.viewSeatOfIdentity(G, ms) : ms;
    }
    if (G.mode !== 'hotseat') {
      if (Engine.isArena && Engine.isArena(G)) return Engine.seatOfIdentity(G, 0);
      if (Engine.isMatch2v2 && Engine.isMatch2v2(G)) {
        var s0 = Engine.seatOfIdentity(G, 0);
        return s0 >= 0 ? s0 : Engine.viewSeatOfIdentity(G, 0);
      }
      return 0;
    }
    return (G.hs && G.hs.stage === 'look') ? G.hs.seat : -1;
  }
  function isSpectatorView(G) {
    if (G && G.mode === 'online' && G.online && G.online.spectator) return true;
    if (!G || !Engine.isMatch2v2 || !Engine.isMatch2v2(G)) return false;
    if (G.mode === 'online') {
      var ms = (G.online && typeof G.online.mySeat === 'number') ? G.online.mySeat : 0;
      return Engine.seatOfIdentity(G, ms) < 0;
    }
    if (G.mode === 'hotseat') return false;
    return Engine.seatOfIdentity(G, 0) < 0;
  }
  function humanSeatOf(G) {
    if (Engine.isArena && Engine.isArena(G)) return Engine.seatOfIdentity(G, 0);
    if (Engine.isMatch2v2 && Engine.isMatch2v2(G)) {
      var s = Engine.seatOfIdentity(G, 0);
      return s >= 0 ? s : 0;
    }
    return 0;
  }
  function actSeat(G) { return G.phase === 'bid' ? G.bid.turn : G.turn; }
  function seatIsTurn(G, seat) {
    if (G.phase === 'bid') return G.bid.turn === seat;
    if (G.phase === 'play') return G.turn === seat;
    return false;
  }
  function roleTag(G, seat) {
    if (Engine.isMatch2v2 && Engine.isMatch2v2(G)) {
      var team = Engine.teamOf(G, seat), col = Engine.teamColor(G, team), lab = Engine.teamLabel(G, team);
      var rr = G.landlord < 0 ? '' : (seat === G.landlord ? ' · 地主' : ' · 农民');
      return '<span class="role team-tag ' + col + '">' + lab + rr + '</span>';
    }
    if (G.count === 4 && G.fourMode === '2v2') {
      var v = viewingSeat(G);
      if (v < 0) v = 0;
      return (seat % 2) === (v % 2) ? '<span class="role ally">队友</span>' : '<span class="role foe">对手</span>';
    }
    if (G.landlord < 0) return '';
    return seat === G.landlord ? '<span class="role ll">地主</span>' : '<span class="role fm">农民</span>';
  }
  function seatHTML(G, seat, cls) {
    var isTurn = seatIsTurn(G, seat);
    var nm = G.names[seat] || ('玩家' + (seat + 1));
    var cnt = G.hands[seat].length;
    var sh = G.shown[seat];
    var act = '';
    if (sh && sh.kind === 'play') {
      act = '<div class="act-play">' + cardsRow(sh.cards, G) + '<div class="act-type">' + esc(Engine.playDesc(sh.interp)) + '</div></div>';
    } else if (sh && sh.kind === 'pass') {
      act = '<div class="pass-tag">不要</div>';
    }
    return '<div class="seat ' + cls + (isTurn ? ' turn' : '') + '" data-seat="' + seat + '">' +
      '<div class="seat-head">' +
        '<span class="avatar">' + esc(String(nm).slice(0, 1) || '?') + '</span>' +
        '<div class="seat-meta"><div class="seat-name">' + esc(nm) + '</div>' +
        '<div class="seat-tags">' + roleTag(G, seat) + '<span class="cnt" title="剩余手牌">' + backCard(true) + ' <b>' + cnt + '</b></span></div></div>' +
      '</div>' + (act ? '<div class="seat-act">' + act + '</div>' : '') +
      '</div>';
  }
  function matchBoardHTML(G, compact) {
    if (!G || !G.match || !G.match.on) return '';
    var m = G.match, h = '';
    if (m.format === '2v2') {
      var t0 = m.scores[0] || 0, t1 = m.scores[1] || 0;
      var lead = t0 === t1 ? '' : (t0 > t1 ? ' lead' : '');
      h = '<div class="match-board two' + (compact ? ' compact' : '') + '">' +
        '<div class="mb-head">' + (compact ? '当前积分' : '积分榜') + ' · 第 ' + m.round + ' / ' + m.total + ' 局' + (m.over ? ' · 已结束' : '') + '</div>' +
        '<div class="mb-teams">' +
          '<div class="mb-team red' + (t0 > t1 ? ' lead' : '') + '"><div class="mb-tl">' + Engine.teamLabel(G, 0) + '</div>' +
            '<div class="mb-ts">' + (t0 > 0 ? '+' : '') + t0 + '</div>' +
            '<div class="mb-mem">' + esc(m.players[0].name) + ' · ' + esc(m.players[2].name) + '</div></div>' +
          '<div class="mb-team blue' + (t1 > t0 ? ' lead' : '') + '"><div class="mb-tl">' + Engine.teamLabel(G, 1) + '</div>' +
            '<div class="mb-ts">' + (t1 > 0 ? '+' : '') + t1 + '</div>' +
            '<div class="mb-mem">' + esc(m.players[1].name) + ' · ' + esc(m.players[3].name) + '</div></div>' +
        '</div></div>';
      return h;
    }
    var order = m.players.map(function (p, i) { return { i: i, name: p.name, sc: m.scores[i] || 0, last: (m.lastDeltas && m.lastDeltas[i]) || 0 }; });
    order.sort(function (a, b) { return b.sc - a.sc || a.i - b.i; });
    h = '<div class="match-board' + (compact ? ' compact' : '') + '">' +
      '<div class="mb-head">' + (compact ? '当前积分' : '积分榜') + ' · 第 ' + m.round + ' / ' + m.total + ' 局' + (m.over ? ' · 已结束' : '') + ' · 标准 3 人个人赛</div>' +
      '<div class="mb-list">' + order.map(function (r, k) {
        return '<div class="mb-row' + (k === 0 ? ' lead' : '') + '"><span class="mb-rank">' + (k + 1) + '</span>' +
          '<span class="mb-name">' + esc(r.name) + '</span>' +
          '<span class="mb-last">' + (r.last ? ((r.last > 0 ? '+' : '') + r.last) : '—') + '</span>' +
          '<b class="mb-score ' + (r.sc >= 0 ? 'good-t' : 'red-t') + '">' + (r.sc > 0 ? '+' : '') + r.sc + '</b></div>';
      }).join('') + '</div></div>';
    return h;
  }
  function arenaBoardHTML(G, compact) {
    if (!G || !G.arena || !G.arena.on) return '';
    var a = G.arena, active = G.seatPlayer || [], bench = G.benchPlayer;
    var rows = (a.players || []).map(function (p, i) {
      var onField = active.indexOf(i) >= 0;
      var st = onField ? (G.landlord >= 0 && active[G.landlord] === i ? '场上 · 地主' : (G.landlord >= 0 ? '场上 · 农民' : '场上')) : '候场';
      return '<div class="mb-row arena-row' + (onField ? '' : ' bench') + '">' +
        '<span class="arena-st' + (onField ? ' on' : '') + '">' + st + '</span>' +
        '<span class="mb-name">' + esc(p.name) + '</span>' +
        '<span class="arena-stat" title="当前连胜">连 <b>' + (p.streak || 0) + '</b></span>' +
        '<span class="arena-stat" title="最高连胜">最高 <b>' + (p.bestStreak || 0) + '</b></span>' +
        '<span class="arena-stat" title="成功守擂次数">守擂 <b>' + (p.defends || 0) + '</b></span>' +
        '<span class="arena-stat" title="累计胜局">胜 <b>' + (p.wins || 0) + '</b></span></div>';
    }).join('');
    return '<div class="match-board arena-board' + (compact ? ' compact' : '') + '">' +
      '<div class="mb-head">' + ic('trophy') + '三人擂台赛 · 第 ' + (a.round || 1) + ' 局 · 3 人上场 + 1 人候场' + (a.roundDone ? ' · 本局已结束' : '') + '</div>' +
      '<div class="mb-list">' + rows + '</div>' +
      '<div class="arena-rule-tip">胜方留场守擂；败方下场、候场者补位（地主胜时剩余牌更少的农民留下继续挑战）。守擂 = 连胜身份再次获胜。</div></div>';
  }
  function infoHTML(G) {
    if (G.endgame) {
      var eg = G.endgame;
      return '<div class="dz-info"><div class="ting-banner std eg-banner"><span class="tb-t">残局挑战 · ' + esc(eg.name) + '</span>' +
        '<span class="tb-d">' + esc(eg.desc || '') + '</span></div>' +
        '<div class="dz-meta"><span class="chip">目标 ≤ ' + eg.par + ' 手</span><span class="chip">已出手 ' + (eg.plays || 0) + ' 手</span>' +
        '<span class="chip">2 人 · 残局</span><span class="chip">先出完手牌者胜</span></div></div>';
    }
    var tingHtml;
    if (G.rule === 'ting') {
      var wildN = G.count === 4 ? 8 : 4;
      if (G.tingType === 'tiandi') {
        var rs = (G.ting && G.ting.ranks) || [];
        var subT = ' 点数 ' + Engine.rankName(rs[0]) + (rs.length >= 2 ? (' + 点数 ' + Engine.rankName(rs[1]) + '（2 个点数 · 每个 ' + (G.count === 4 ? 8 : 4) + ' 张万能牌）') : '（第二个癞子在正式出牌前抽取）');
        if (!(G.opts && G.opts.softBomb === false)) subT += ' · 软硬炸已开';
        tingHtml = '<div class="ting-banner"><span class="tb-t">' + TING_SHORT.tiandi + '</span>' +
          (G.ting && G.ting.card ? cardHTML(G.ting.card, { sm: true, wild: true, noCid: true }) : '') +
          (rs.length >= 2 && G.ting.card2 ? cardHTML(G.ting.card2, { sm: true, wild: true, noCid: true }) : '') +
          '<span class="tb-d">' + esc(subT) + '</span></div>';
      } else if (G.tingType === 'public') {
        var subP = ' 公共听用牌 · ' + (G.ting.publicMode === 'same' ? '同花色同点数都是听用牌' : '只有抽中的这一张是听用牌') +
          (G.count === 4 ? (G.ting.publicMode === 'same' ? '（2 张）' : '（另一张同花色同点数不算）') : '');
        tingHtml = '<div class="ting-banner"><span class="tb-t">' + TING_SHORT.public + '</span>' +
          cardHTML(G.ting.card, { sm: true, wild: true, noCid: true }) +
          '<span class="tb-d">' + esc(subP) + '</span></div>';
      } else {
        var sub = G.tingType === 'rank' ? (' 点数 ' + Engine.rankName(G.ting.rank) + '（' + wildN + ' 张万能牌' + (G.opts && G.opts.softBomb === false ? '' : ' · 软硬炸已开') + '）')
          : (G.tingType === 'single' ? (' ' + Engine.cardLabel(G.ting.card) + '（1 张万能牌）')
            : (' 额外 1 张 · 牌面 ' + Engine.cardLabel(G.ting.card) + (G.count === 4 ? '（可当万能牌 / 固定当大王组成王炸）' : '（可当万能牌 / 可与大小王组成王炸）')));
        tingHtml = '<div class="ting-banner"><span class="tb-t">' + TING_SHORT[G.tingType] + '</span>' +
          cardHTML(G.ting.card, { sm: true, wild: true, noCid: true }) +
          '<span class="tb-d">' + esc(sub) + '</span></div>';
      }
    } else {
      tingHtml = '<div class="ting-banner std"><span class="tb-t">标准模式</span><span class="tb-d">无听用牌</span></div>';
    }
    var modeTxt = G.mode === 'hotseat' ? '同屏' : (G.mode === 'online' ? '联机' : '人机');
    var meta = '';
    if (G.match && G.match.on) {
      meta += '<span class="chip gold-chip">比赛 第 ' + G.match.round + '/' + G.match.total + ' 局</span>' +
        '<span class="chip">' + (G.match.format === '2v2' ? '2V2 搭档赛 · 你代表' + (G.match.side === 'blue' ? '蓝方' : '红方') : '标准 3 人个人赛') + '</span>';
    }
    if (Engine.isMatch2v2 && Engine.isMatch2v2(G)) {
      meta += '<span class="chip">叫分 ' + (G.bidScore || (G.bid.highest || '—')) + '</span>';
      if (G.phase !== 'bid' && G.phase !== 'over') meta += '<span class="chip">当前每份 ' + (G.bidScore || 0) + ' 分 · 已加 ' + Math.max(0, (G.mult || 1) - 1) + ' 份</span>';
      if (G.phase === 'over') meta += '<span class="chip">每份 ' + G.bidScore + ' 分 · 共 ' + G.mult + ' 份</span>';
    } else {
      meta += '<span class="chip">底分 ' + G.base + '</span><span class="chip">倍数 ×' + G.mult + '</span>';
    }
    if (Engine.isArena && Engine.isArena(G)) {
      meta += '<span class="chip gold-chip">擂台赛 第 ' + (G.arena.round || 1) + ' 局</span><span class="chip">4 人轮换 · 场上 3 人 + 候场 1 人</span>';
    }
    var m22i = !!(Engine.isMatch2v2 && Engine.isMatch2v2(G));
    meta += '<span class="chip">' + (m22i ? 4 : G.count) + ' 人 · ' + modeTxt + (m22i ? ' · 2V2（场上 3 人）' : (G.opts && G.opts.fourPlayer ? (G.fourMode === '2v2' ? ' · 2 打 2' : ' · 1 打 3') : '')) + '</span>';
    var op = G.opts || {};
    if (op.fourPlayer) {
      if (op.triple1) meta += '<span class="chip">三带一已开</span>';
      if (op.triple2 === false) meta += '<span class="chip off">未启用三带对</span>';
      if (op.four2) meta += '<span class="chip">四带二已开</span>';
      if (op.plane1) meta += '<span class="chip">飞机带单已开</span>';
      if (op.plane2 === false) meta += '<span class="chip off">未启用飞机带对</span>';
      if (op.joker2) meta += '<span class="chip">双王炸已开</span>';
      if (op.joker3) meta += '<span class="chip">三王炸已开</span>';
      if (!(G.fourMode === '2v2') && op.forceCall === false) meta += '<span class="chip off">必叫地主已关</span>';
    } else {
      if (op.triple2 === false) meta += '<span class="chip off">未启用三带对</span>';
      if (op.four2 === false) meta += '<span class="chip off">未启用四带二</span>';
      if (op.forceCall === false && !m22i) meta += '<span class="chip off">必叫地主已关</span>';
    }
    var arBoard = (Engine.isArena && Engine.isArena(G)) ? arenaBoardHTML(G, true) : '';
    return '<div class="dz-info">' + tingHtml + '<div class="dz-meta">' + meta + '</div>' + matchBoardHTML(G, true) + arBoard + '</div>';
  }
  function bottomHTML(G) {
    if (G.endgame) return '<div class="bottom-row eg-bottom"><span class="br-label">残局</span><span class="dim">无底牌 · 先出完手牌者胜</span></div>';
    if (G.count === 4 && G.fourMode === '2v2') return '<div class="bottom-row"><span class="br-label">2 打 2</span><span class="dim">无底牌 · 对家一队（0&2 vs 1&3）</span></div>';
    var hidden = G.landlord < 0;
    var h = '<div class="bottom-row"><span class="br-label">底牌</span><div class="br-cards">';
    for (var i = 0; i < G.bottom.length; i++) {
      if (hidden) h += backCard(true);
      else h += cardHTML(G.bottom[i], { sm: true, wild: Engine.isWild(G, G.bottom[i]), noCid: true });
    }
    h += '</div>';
    if (Engine.isMatch2v2 && Engine.isMatch2v2(G)) {
      var bidP = G.match.players[G.benchPlayer];
      var bs = Engine.viewSeatOfIdentity(G, G.benchPlayer);
      var bn = bs >= 0 ? G.names[bs] : '';
      h += '<span class="br-bench">观战：<b>' + esc(bidP.name) + '</b>（' + Engine.teamLabel(G, Engine.teamOfIdentity(G, G.benchPlayer)) + ' · ' +
        (G.landlord >= 0 ? '看地主 ' : '看队友 ') + esc(bn) + ' 的牌）</span>';
    }
    return h + '</div>';
  }
  function statusText(G) {
    if (G.phase === 'over') {
      if (G.endgame) return (G.winner === 0 ? '你赢了' : '电脑先出完手牌') + ' · 出手 ' + (G.endgame.plays || 0) + ' 手';
      if (Engine.isMatch2v2 && Engine.isMatch2v2(G)) {
        return ic('trophy') + Engine.teamLabel(G, G.winTeam) + '（' + esc(Engine.teamNames(G, G.winTeam)) + '）胜' +
          (G.spring ? ' · 春天 +' + G.bidScore : '') + (G.antiSpring ? ' · 反春 +' + G.bidScore : '') +
          ' · 每份 ' + G.bidScore + ' 分 × ' + G.mult + ' 份 = ' + (G.bidScore * G.mult) + ' 分';
      }
      if (G.count === 4 && G.fourMode === '2v2') return ic('trophy') + esc(Engine.teamNames(G, G.winTeam)) + ' 队胜' + (G.spring ? ' · 春天' : '') + ' · 倍数 ×' + G.mult;
      return (G.winSide === 'landlord' ? '地主胜' : '农民胜') + (G.spring ? ' · 春天' : '') + (G.antiSpring ? ' · 反春' : '') + ' · 倍数 ×' + G.mult;
    }
    if (G.phase === 'bid') {
      if (G.bid.phase === 'score') {
        var extra = (Engine.isMatch2v2 && Engine.isMatch2v2(G)) ? ' · 2V2 顺序 1→2→3 号位，最高分当地主' : '';
        return '叫分阶段 · 轮到 ' + esc(G.names[G.bid.turn]) + '（当前最高 ' + (G.bid.highest || 0) + ' 分' + extra + '）';
      }
      return (G.bid.phase === 'call' ? '叫地主' : '抢地主') + '阶段 · 轮到 ' + esc(G.names[G.bid.turn]);
    }
    var s = '轮到 ' + esc(G.names[G.turn]);
    if (G.last) s += ' 出牌 · 需压过 ' + esc(Engine.playDesc(G.last.interp)) + '（' + esc(G.names[G.last.seat]) + '）';
    else s += ' · 本轮首出（自由出牌）';
    return s;
  }
  /* 记牌器：按当前看牌视角统计「除当前手牌以外」场上还剩的牌（点数 3~2 / 小王 / 大王；听用额外牌单独一项） */
  /* ---------------- 记牌器：进阶筛选项与成炸概率估算 ---------------- */
  function lnFact(n) {
    var s = 0;
    for (var i = 2; i <= n; i++) s += Math.log(i);
    return s;
  }
  function lnC(n, k) {
    if (k < 0 || k > n) return -Infinity;
    return lnFact(n) - lnFact(k) - lnFact(n - k);
  }
  function hyperNo4(N, k, h) {
    /* 从 N 张未见牌里抽 h 张，某点数（k 张）一张不超过 3 张的概率 */
    if (h < 0) h = 0;
    if (h > N) h = N;
    var p = 0;
    for (var x = 0; x <= Math.min(3, k, h); x++) {
      if (h - x > N - k) continue;
      p += Math.exp(lnC(k, x) + lnC(N - k, h - x) - lnC(N, h));
    }
    return Math.max(0, Math.min(1, p));
  }
  function bombChancePct(ct, G) {
    if (!ct || !ct.items) return -1;
    var N = ct.total || 0, opp = Math.max(1, (G && G.count ? G.count : 3) - 1);
    if (N < 4 || opp < 1) return 0;
    var h = Math.max(1, Math.round(N / opp));
    var none = 1;
    for (var i = 0; i < ct.items.length; i++) {
      var it = ct.items[i];
      if (it.kind !== 'rank' || !it.r || it.r >= 16) continue;
      var k = it.count;
      if (k < 4) continue;
      var noOne = hyperNo4(N, k, h);
      var pRank = 1 - Math.pow(noOne, opp);
      none *= (1 - pRank);
    }
    return Math.round((1 - none) * 100);
  }
  function counterHTML(G) {
    if (App.S.showCounter === false) return '';
    var v = viewingSeat(G);
    var ct;
    if (G.mode === 'online') {
      /* 联机：只使用房主单独发给本人的记牌器数据（不含其他玩家手牌，客户端也拿不到别人的牌） */
      ct = (G.online && G.online.ctr) ? G.online.ctr : null;
      if (!ct) return '';
    } else {
      ct = Engine.counter(G, v >= 0 ? v : -1);
    }
    if (!ct) return '';
    var keyOnly = App.S.counterKeyOnly === true;
    var keySet = { r13: 1, r14: 1, r15: 1, jsmall: 1, jbig: 1, ting: 1 };
    var items = '';
    for (var i = 0; i < ct.items.length; i++) {
      var it = ct.items[i];
      if (keyOnly && !keySet[it.key]) continue;
      var cls = 'ctr-item' + (it.kind === 'joker' ? ' joker ' + it.key : '') + (it.kind === 'ting' ? ' ting' : '') + (it.count === 0 ? ' zero' : '') + (ctrHl === it.key ? ' hl' : '');
      items += '<div class="' + cls + '" data-ctr="' + it.key + '" title="点按高亮手牌中同点数的牌，再点取消">' +
        '<span class="ctr-r">' + esc(it.label) + '</span><span class="ctr-n">' + it.count + '</span></div>';
    }
    var sumTxt = ct.excluded >= 0 ? ('其他家还剩 <b>' + ct.total + '</b> 张') : ('场上还剩 <b>' + ct.total + '</b> 张');
    var tipTxt = ct.excluded >= 0 ? '不含当前手牌与已出牌' : '不含已打出的牌';
    var probTxt = '';
    if (App.S.counterProb !== false && G.phase !== 'over') {
      var pct = bombChancePct(ct, G);
      if (pct >= 0) probTxt = '<span class="ctr-prob" title="按剩余未见牌与各对手平均手牌估算，仅供参考">成炸概率 ≈ ' + pct + '%</span>';
    }
    return '<div class="dz-counter">' +
      '<div class="ctr-head"><span class="ctr-title">记牌器</span>' +
      '<span class="ctr-sum">' + sumTxt + '</span>' +
      '<span class="ctr-tip">' + tipTxt + '</span>' + probTxt +
      '<button type="button" class="btn ghost ctr-key-btn" data-act="ctr-key">' + (keyOnly ? '显示全部' : '只看关键牌') + '</button></div>' +
      '<div class="ctr-grid">' + items + '</div>' +
      (ctrHl ? '<div class="ctr-hl-tip">点按高亮的点数可取消高亮：' + esc(ctrHl === 'jbig' ? '大王' : (ctrHl === 'jsmall' ? '小王' : (ctrHl === 'ting' ? '超级' : ctrHl.replace(/^r/, '')))) + '</div>' : '') +
      '</div>';
  }
  /* 最近出牌 / 叫牌记录：可折叠，默认收起并显示最后一条 */
  function playHistHTML(G) {
    var lines = (G && G.log) || [];
    if (!lines.length) return '';
    var last = lines[lines.length - 1];
    var items = lines.slice(-12).reverse().map(function (t, i) {
      return '<div class="ph-row' + (i === 0 ? ' now' : '') + '">' + esc(t) + '</div>';
    }).join('');
    return '<details class="play-hist"><summary>最近出牌记录 <span class="ph-last">· ' + esc(last) + '</span></summary>' +
      '<div class="ph-list">' + items + '</div></details>';
  }
  function tableHTML(G) {
    var v = viewingSeat(G);
    var me = v >= 0 ? v : 0;   /* 同屏看牌时按当前视角排座位：只显示「其他玩家」，不重复出现正在看牌的人 */
    var mid = '<div class="center-col">' + bottomHTML(G) + '<div class="dz-status">' + statusText(G) + '</div></div>';
    if (Engine.isArena && Engine.isArena(G) && v < 0) {
      /* 擂台赛候场观战：三人同屏展示 */
      return '<div class="dz-table n4 arena-watch">' + seatHTML(G, 2, 'seat-top') + seatHTML(G, 0, 'seat-left') + mid + seatHTML(G, 1, 'seat-right') + '</div>';
    }
    if (G.count === 4) {
      var r4 = Engine.nextSeat(G, me), t4 = Engine.nextSeat(G, r4), l4 = Engine.nextSeat(G, t4);
      return '<div class="dz-table n4">' + seatHTML(G, t4, 'seat-top') + seatHTML(G, l4, 'seat-left') + mid + seatHTML(G, r4, 'seat-right') + '</div>';
    }
    if (G.count === 3) {
      var rightSeat = Engine.nextSeat(G, me), leftSeat = Engine.nextSeat(G, rightSeat);
      return '<div class="dz-table n3">' + seatHTML(G, leftSeat, 'seat-left') + mid + seatHTML(G, rightSeat, 'seat-right') + '</div>';
    }
    return '<div class="dz-table n2">' + seatHTML(G, Engine.nextSeat(G, me), 'seat-opp') + mid + '</div>';
  }
  /* 记牌器卡牌 key：与原记牌器项的 data-ctr 对齐 */
  function ctrKeyOfCard(G, c) {
    if (!c) return '';
    if (c.ting && c.sup) return 'ting';
    if (c.r === 17) return 'jbig';
    if (c.r === 16) return 'jsmall';
    return 'r' + c.r;
  }
  function onCtrClick(key) {
    if (!key) return;
    ctrHl = (ctrHl === key) ? '' : key;
    beep(540, 0.03, 'sine', 0.02);
    render();
  }
  /* 长按预览手牌 */
  function showCardPeek(c, G) {
    if (!c) return;
    if (!peekEl) {
      peekEl = document.createElement('div');
      peekEl.id = 'cardPeek';
      peekEl.className = 'card-peek';
      document.body.appendChild(peekEl);
    }
    var wild = G && Engine.isWild ? Engine.isWild(G, c) : false;
    peekEl.innerHTML = '<div class="peek-card">' + cardHTML(c, { noCid: true, wild: wild }) + '</div>' +
      '<div class="peek-tip">' + esc(Engine.cardLabel(c)) + (wild ? ' · 万能牌' : '') + '</div>';
    peekEl.classList.add('show');
  }
  function hideCardPeek() {
    if (peekTimer) { clearTimeout(peekTimer); peekTimer = null; }
    if (peekEl) peekEl.classList.remove('show');
    peekShown = false;
  }
  /* 手牌展示顺序：万能牌固定最左；按点数（从大到小）或按花色分组（同花色再按点数） */
  function handDisplayCards(G, cards) {
    var suitOrder = function (s) { return s === 0 ? 0 : (s === 1 ? 1 : (s === 2 ? 2 : (s === 3 ? 3 : 4))); };
    return cards.slice().sort(function (a, b) {
      var wa = Engine.isWild(G, a) ? 1 : 0, wb = Engine.isWild(G, b) ? 1 : 0;
      if (wa !== wb) return wb - wa;
      if (App.S.handSort === 'suit') {
        var sa = a.r >= 16 ? 4 : suitOrder(a.s), sb = b.r >= 16 ? 4 : suitOrder(b.s);
        if (sa !== sb) return sa - sb;
        return (b.r - a.r) || (b.s - a.s);
      }
      return (b.r - a.r) || (b.s - a.s);
    });
  }
  function handHTML(G, seat) {
    /* 万能牌（含听用牌 / 超级万能牌）统一排在手牌最左边；其余按设置「按点数 / 按花色」排序 */
    var cards = handDisplayCards(G, G.hands[seat]);
    var h = '';
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      h += cardHTML(c, { sel: sel.indexOf(c.id) >= 0, wild: Engine.isWild(G, c), hl: !!ctrHl && ctrKeyOfCard(G, c) === ctrHl });
    }
    var sz = App.S.cardSize || 'std';
    var hcls = 'hand' + (sz !== 'std' ? ' size-' + sz : '') + (cards.length > 15 ? ' many' : '') + (cards.length > 19 ? ' xmany' : '') +
      (cards.length > 24 ? ' xxmany' : '') + (cards.length > 30 ? ' xxxmany' : '');
    return '<div class="' + hcls + '">' + h + '</div>';
  }
  function specZoneHTML(G) {
    var open = !!(G.online && G.online.spectatorOpen);
    var h = '<div class="dz-me spec-zone"><div class="me-head"><div class="me-title">观战视角 <span class="dim">（只读 · 不参与操作）</span></div>' +
      '<div class="me-sub">' + (open ? '房主设置：明牌手牌' : '房主设置：仅看已出牌') + '</div></div>';
    if (open) {
      h += '<div class="spec-hands">';
      for (var s = 0; s < G.hands.length; s++) {
        var cards = G.hands[s] || [];
        var body = cards.length
          ? '<div class="cards-row">' + cards.map(function (c) { return cardHTML(c, { sm: true, wild: Engine.isWild(G, c), noCid: true }); }).join('') + '</div>'
          : '<span class="dim">已出完</span>';
        h += '<div class="spec-hand-row"><div class="sh-name">' + esc(G.names[s] || ('玩家' + (s + 1))) + ' <span class="dim">剩 ' + cards.length + ' 张</span></div>' + body + '</div>';
      }
      h += '</div>';
      if (G.landlord >= 0 && G.bottom && G.bottom.length && G.bottom[0] && G.bottom[0].r > 0) {
        h += '<div class="spec-bottom"><span class="dim">底牌</span> ' + cardsRow(G.bottom, G) + '</div>';
      }
    } else {
      h += '<div class="me-hidden">房主设置为「仅看已出牌」：未公开手牌已隐藏，牌桌上只显示叫地主、出牌与结算信息。</div>';
    }
    return h + '</div>';
  }
  function myZoneHTML(G) {
    var viewing = viewingSeat(G);
    if (G.mode === 'online' && G.online && G.online.spectator) return specZoneHTML(G);
    if (viewing < 0 && Engine.isArena && Engine.isArena(G)) {
      return '<div class="dz-me hidden"><div class="me-hidden">你本轮候场，正在观看电脑对战；可点下方按钮「跳过本局」快速结束本轮，下一局再由候场补位轮到你。</div></div>';
    }
    if (viewing < 0) {
      return '<div class="dz-me hidden"><div class="me-hidden">手牌已隐藏，请按屏幕上的提示交接设备</div></div>';
    }
    var nm = G.names[viewing];
    var isHot = G.mode === 'hotseat';
    var isSpec = isSpectatorView(G);
    var role = Engine.isMatch2v2 && Engine.isMatch2v2(G)
      ? (Engine.teamLabel(G, Engine.teamOf(G, viewing)) + (G.landlord < 0 ? '' : (viewing === G.landlord ? ' · 地主' : ' · 农民')) + (isSpec ? ' · 观战' : ''))
      : (G.count === 4 && G.fourMode === '2v2' ? '我方'
        : (G.landlord < 0 ? '' : (viewing === G.landlord ? '地主' : '农民')));
    var title = isSpec
      ? ('观战视角 · 队友 <b>' + esc(nm) + '</b> 的手牌 <span class="dim">（只读，由队友操作）</span>')
      : (isHot
        ? ('<b>' + esc(nm) + '</b> 的手牌 <span class="dim">（其他人请回避）</span>')
        : ('你的手牌 <span class="dim">（' + esc(nm) + '）</span>'));
    var meAct = '';
    var sh = G.shown[viewing];
    if (sh && sh.kind === 'play') meAct = '<div class="me-act">' + cardsRow(sh.cards, G) + '<span class="dim">' + esc(Engine.playDesc(sh.interp)) + '</span></div>';
    else if (sh && sh.kind === 'pass') meAct = '<div class="me-act"><span class="pass-tag">不要</span></div>';
    var sub = (role ? '<span class="role ' + (role === '地主' ? 'll' : 'fm') + '">' + role + '</span> ' : '') +
      '剩 ' + G.hands[viewing].length + ' 张' + (sel.length ? ' · <b class="gold-t">已选 ' + sel.length + ' 张</b>' : '');
    return '<div class="dz-me">' +
      '<div class="me-head"><div class="me-title">' + title + '</div><div class="me-sub">' + sub + '</div></div>' +
      meAct + handHTML(G, viewing) + '</div>';
  }
  function actionsHTML(G) {
    if (G.mode === 'online' && G.online && G.online.spectator) {
      return '<div class="dz-actions"><div class="act-hint">' + (G.phase === 'over' ? '本局结束 · 等待房主与玩家选择「继续」或「离开」' : '你正在观战（只读），不能操作') + '</div><div class="act-btns"></div></div>';
    }
    var v = viewingSeat(G);
    if (G.phase === 'over') {
      if (G.mode === 'online') {
        return '<div class="dz-actions"><div class="act-hint">本局结束 · 请在弹窗中选择「继续」或「离开」</div><div class="act-btns"></div></div>';
      }
      if (Engine.isArena && Engine.isArena(G)) {
        return '<div class="dz-actions"><div class="act-hint">擂台赛第 ' + (G.arena.round || 1) + ' 局结束</div><div class="act-btns">' +
          '<button class="btn primary" data-act="restart">继续下一局</button>' +
          '<button class="btn ghost" data-act="go-menu">结束并返回首页</button></div></div>';
      }
      if (G.match && G.match.on) {
        return '<div class="dz-actions"><div class="act-hint">' + (G.match.over ? '比赛结束 · 最终积分榜' : '第 ' + G.match.round + '/' + G.match.total + ' 局结束') + '</div><div class="act-btns">' +
          '<button class="btn primary" data-act="restart">' + (G.match.over ? '再来一场' : '继续下一局') + '</button>' +
          '<button class="btn ghost" data-act="go-menu">返回首页</button></div></div>';
      }
      return '<div class="dz-actions"><div class="act-hint">本局结束</div><div class="act-btns">' +
        '<button class="btn primary" data-act="restart">再来一局</button>' +
        '<button class="btn ghost" data-act="go-menu">返回首页</button></div></div>';
    }
    if (Engine.isArena && Engine.isArena(G) && G.mode === 'ai' && Engine.seatOfIdentity(G, 0) < 0) {
      return '<div class="dz-actions"><div class="act-hint">你本轮候场：电脑三人对战中 <span class="dim">（可点「跳过本局」直接看结果）</span></div><div class="act-btns"><button class="btn primary" data-act="arena-skip">跳过本局</button></div></div>';
    }
    if (isSpectatorView(G)) {
      return '<div class="dz-actions"><div class="act-hint">你本轮观战：正在看队友 <b>' + esc(G.names[v]) + '</b> 的手牌，不能操作，等待队友出牌</div><div class="act-btns"></div></div>';
    }
    var as = actSeat(G), isAI = G.mode === 'ai';
    if (v !== as) {
      var waitTxt = G.mode === 'hotseat' ? '等待交接…'
        : (isAI && as !== humanSeatOf(G) ? '电脑「' + esc(G.names[as]) + '」思考中…' : '等待 ' + esc(G.names[as]) + ' …');
      if (G.mode === 'online' && G.online && G.online.hostOffline) waitTxt = '房主暂时离线，等待重连…';
      return '<div class="dz-actions"><div class="act-hint">' + waitTxt + '</div><div class="act-btns"></div></div>';
    }
    if (G.phase === 'bid') {
      var who = isAI ? '你' : ('<b>' + esc(G.names[as]) + '</b>');
      if (G.bid.phase === 'score') {
        var legal = Engine.legalBids(G);
        var hi = G.bid.highest || 0;
        var m22b = Engine.isMatch2v2 && Engine.isMatch2v2(G);
        var fc4 = (!m22b && Engine.callForce) ? Engine.callForce(G, as) : '';
        var hint4 = '轮到 ' + who + ' 叫分（当前最高 ' + hi + ' 分，叫 3 分直接成为地主）';
        if (m22b) hint4 = '2V2 叫分 · 轮到 ' + who + '（1→2→3 号位顺序，当前最高 ' + hi + ' 分；最高分者当地主，叫 3 分直接结束）';
        if (fc4) hint4 += ' · 手牌含' + (fc4 === 'rocket' ? '天王炸' : '四个 2') + '，按规则必须叫分';
        var b4 = '';
        for (var sc = 1; sc <= 3; sc++) {
          if (legal.indexOf(String(sc)) >= 0) b4 += '<button class="btn primary" data-bid="' + sc + '">' + sc + ' 分</button>';
        }
        if (legal.indexOf('pass') >= 0) b4 += '<button class="btn ghost" data-bid="pass">不叫</button>';
        return '<div class="dz-actions"><div class="act-hint">' + hint4 + '</div><div class="act-btns">' + b4 + '</div></div>';
      }
      if (G.bid.phase === 'call') {
        var fc = Engine.callForce ? Engine.callForce(G, as) : '';
        var hint = fc
          ? '轮到 ' + who + ' 叫地主：手牌含' + (fc === 'rocket' ? '王炸' : '四个 2') + '，按「必叫地主」规则必须叫地主'
          : '轮到 ' + who + ' 叫地主（叫了之后其他人可抢）';
        return '<div class="dz-actions"><div class="act-hint">' + hint + '</div>' +
          '<div class="act-btns"><button class="btn primary" data-bid="call">叫地主</button>' +
          (fc ? '' : '<button class="btn ghost" data-bid="pass">不叫</button>') + '</div></div>';
      }
      return '<div class="dz-actions"><div class="act-hint">轮到 ' + who + ' 抢地主（抢一次倍数 ×2）</div>' +
        '<div class="act-btns"><button class="btn primary" data-bid="rob">抢地主</button><button class="btn ghost" data-bid="pass">不抢</button></div></div>';
    }
    var prev = G.last ? G.last.interp : null;
    var hint = prev ? '上家出「' + esc(Engine.playDesc(prev)) + '」，选牌压过它，或点「不要」' : '本轮首出：选好牌后点「出牌」';
    var chk = sel.length ? Engine.canPlay(G, as, sel) : null;
    var selInfo = '';
    if (sel.length) {
      if (chk && chk.ok) {
        var hasPairInt = chk.interps && chk.interps.some(function (it) { return it.tier === 0 && it.type === 'pair'; });
        var hasJBombInt = chk.interps && chk.interps.some(function (it) { return it.type === 'bomb' && it.joker === 2; });
        selInfo = hasPairInt && hasJBombInt
          ? ' · 已选「' + esc(Engine.playDesc(chk.interp)) + '」（可切换当对子 / 双王炸）'
          : ' · 已选「' + esc(Engine.playDesc(chk.interp)) + '」';
      } else selInfo = ' · <span class="red-t">' + esc(chk ? chk.err : '') + '</span>';
    }
    return '<div class="dz-actions"><div class="act-hint">' + hint + '<span class="sel-info">' + selInfo + '</span></div>' +
      hintNoteHTML(G, as) +
      '<div class="act-btns">' +
        '<button class="btn primary" data-act="play"' + (chk && chk.ok ? '' : ' disabled') + '>出牌</button>' +
        '<button class="btn ghost" data-act="hint">提示</button>' +
        (sel.length ? '<button class="btn ghost" data-act="clear-sel">清空</button>' : '') +
        '<button class="btn" data-act="pass"' + (prev ? '' : ' disabled') + '>不要</button>' +
      '</div></div>';
  }
  function handoffHTML(G) {
    if (!(G.mode === 'hotseat' && G.hs && G.hs.stage === 'handoff')) return '';
    var seat = G.hs.seat, nm = G.names[seat];
    var phaseTip = G.phase === 'bid' ? (G.bid.phase === 'score' ? '叫分阶段' : (G.bid.phase === 'call' ? '叫地主阶段' : '抢地主阶段')) : '出牌阶段';
    return '<div class="handoff" data-handoff="' + seat + '">' +
      '<div class="ho-top">' +
        '<div class="ho-label">下一轮的牌由</div>' +
        '<div class="ho-name">' + esc(nm) + '</div>' +
        '<div class="ho-sub">看牌 · ' + phaseTip + '</div>' +
        '<div class="ho-warn">请把设备交到 TA 手中，其他人先回避</div>' +
      '</div>' +
      '<div class="ho-mid">' + backCard() + backCard() + backCard() + '</div>' +
      '<div class="ho-bot">' +
        '<button class="btn primary big ho-btn" data-act="hs-ready">我已就位</button>' +
        '<div class="ho-tip">确认设备已在 <b>' + esc(nm) + '</b> 手中后再点</div>' +
      '</div>' +
    '</div>';
  }

  /* ---------------- 首页（开始菜单） ---------------- */
  function resumeBtn() {
    var G = Engine.state();
    if (!G || G.phase === 'over') return '';
    var kind = G.endgame ? ('残局挑战 · ' + esc(G.endgame.name)) : (G.mode === 'hotseat' ? '同屏作战' : '人机对战');
    return '<button class="btn good big" data-act="resume" style="margin-right:8px">' + ic('play') + '继续对局（' + kind + ' · ' + G.count + ' 人 · ' + esc(Engine.rulesLabel(G)) + '）</button>';
  }
  function viewMenu() {
    var S = App.S;
    var isHot = S.mode === 'hotseat';
    var isAi = S.mode === 'ai';
    var isTwo = S.count === 2;
    var isFour = S.count === 4;
    var is22 = isFour && S.fourMode === '2v2';
    var isTing = S.rule === 'ting';
    var modeDefs = [
      ['ai', '人机对战', '与本地 AI 对战：可选 2 人（1 打 1）、3 人（地主 vs 两位农民）或 4 人（1 打 3 叫分地主，或 2 打 2 对家组队），三档 AI 难度。'],
      ['hotseat', '同屏作战', '同一块屏幕轮流作战：先提交名字，发牌后不直接亮牌，由点到名字的人「我已就位」后单独看牌。']
    ];
    var modeCards = modeDefs.map(function (m) {
      return '<div class="mode-card' + (S.mode === m[0] ? ' on' : '') + '" data-mode="' + m[0] + '">' +
        '<div class="mname">' + m[1] + '</div><div class="mdesc">' + m[2] + '</div></div>';
    }).join('');
    var tingSub = isTing
      ? '<div class="ting-panel">' +
          field('听用牌规则 <span class="dim">（听用模式的二级选项）</span>',
            '<div class="seg">' + seg('tingType', [['rank', '点数癞子'], ['single', '单张万能牌'], ['public', '公共听用牌'], ['super', '超级万能牌'], ['tiandi', '天地癞子']], S.tingType) + '</div>',
            tingHint(S.tingType, S.count)) +
          tingExtraHTML() +
        '</div>'
      : '';
    var fourModeField = isFour
      ? field('四人玩法',
          '<div class="seg">' + seg('fourMode', [['1v3', '1 打 3'], ['2v2', '2 打 2']], S.fourMode) + '</div>',
          is22 ? '2 打 2：两副牌 108 张 · 每人 27 张无底牌 · 对家一队（0&2 vs 1&3）· 随机一队先手 · 支持标准与听用模式'
            : '1 打 3：两副牌 108 张 · 每人 25 张 + 8 张底牌 · 叫分 1/2/3 分定地主 · 支持标准与听用模式') : '';
    var twoField = isTwo
      ? field('二人局发牌规则',
          '<div class="seg">' + seg('twoRule', [['simple', '简化版（17+3）'], ['no34', '去 3 和 4']], S.twoRule) + '</div>',
          S.twoRule === 'no34'
            ? '去掉全部 3 和 4（剩 46 张）：每人 17 张 + 3 张底牌 + 9 张废牌作废；叫地主 / 抢地主照常'
            : '默认：54 张，每人 17 张 + 3 张底牌，其余 17 张作废；叫地主 / 抢地主照常，1 打 1') : '';
    var isArena = S.count === 3 && S.arenaOn === true;
    var isMatch = S.count === 3 && S.matchOn === true && !isArena;
    var isM22 = isMatch && S.matchFormat === '2v2';
    var rounds = Math.max(1, Math.min(99, Math.round(Number(S.matchRounds) || 10)));
    var roundPresets = [5, 10, 15, 20].map(function (n) {
      return '<button class="btn ' + (rounds === n ? 'primary' : 'ghost') + '" data-match-set="' + n + '">' + n + ' 局</button>';
    }).join('');
    var sideSeg = seg('matchSide', [['red', '红方'], ['blue', '蓝方']], isAi ? 'red' : S.matchSide, isAi);
    var matchFields = (S.count === 3)
      ? '<div class="match-opts">' +
          '<div class="match-box"><h3 class="ro-h">比赛模式 <span class="dim">（三人模式可选 · 默认不选）</span></h3>' +
          switchRow('matchOn', '启用比赛模式', '开启后按多局累计积分：标准 3 人个人赛（各自计分）或 2V2 红蓝搭档赛（按红蓝双方计分，农民不双倍）', S.matchOn === true) +
          (isMatch
            ? '<div class="match-panel">' +
                field('比赛赛制',
                  '<div class="seg">' + seg('matchFormat', [['3p', '标准 3 人斗地主（3 人）'], ['2v2', '2V2 搭档赛（红 / 蓝）']], S.matchFormat) + '</div>',
                  isM22
                    ? '2V2：4 名选手、红蓝各 2 人；每局抽签，一队 2 人坐 1、3 号位当农民，另一队 1 人坐 2 号位、1 人观战看队友牌；叫分顺序 1→2→3 号位，最高分当地主（若 1 或 3 号位叫到，队友下场观战、对方观战者顶上农民位）；支持标准与听用全部模式'
                    : '标准 3 人斗地主（只有 3 个人）：每局按正常叫地主 / 抢地主与结算各自计分，多局累计各自积分，结束时显示总积分榜') +
                (isM22
                  ? field('选择队伍方位',
                      '<div class="seg">' + sideSeg + '</div>',
                      isAi ? '人机对战自动为红方：你与 1 名电脑队友为红方，另外 2 名电脑为蓝方（每队 2 人，每局抽签分座位）' : '选择你（1 号玩家）所在队伍：红方或蓝方；同队 2 人固定搭档（玩家1 & 玩家3 一队，玩家2 & 玩家4 一队），每局抽签决定哪队坐 1、3 号位')
                  : '') +
                field('比赛局数',
                  '<div class="row wrap match-round-row">' + roundPresets +
                    '<span class="match-custom"><input type="number" min="1" max="99" step="1" data-match-rounds="1" value="' + rounds + '" aria-label="自定义比赛局数"> 局（自定义 1～99）</span>' +
                  '</div>',
                  '共进行 ' + rounds + ' 局；每局结束显示本局得分与当前积分，全部结束后弹出总积分榜') +
                (isM22 && isHot ? '<div class="hint">同屏 2V2 需要填写 4 位玩家名字，桌上每局 3 人上场、1 人观战（可看队友牌），叫到地主后按规则换位。</div>' : '') +
              '</div>' : '') +
          '</div>' +
        '</div>'
      : '';
    var arenaFields = (S.count === 3)
      ? '<div class="match-opts"><div class="match-box"><h3 class="ro-h">三人擂台赛 <span class="dim">（4 人轮换 · 默认不选）</span></h3>' +
        switchRow('arenaOn', '启用三人擂台赛', '人机为「你 + 3 个电脑」，同屏为 4 个名字；每局 3 人上场、1 人候场，胜方留场守擂、败方下场由候场补位。记录当前连胜、最高连胜与守擂次数（连胜身份再次获胜 = 守擂成功）', S.arenaOn === true) +
        (isArena ? '<div class="match-panel">' +
          '<div class="hint">轮换规则：农民胜（2 人赢）→ 地主下场、候场者补位；地主胜（1 人赢）→ 候场者补 1 个农民位，剩余手牌更少的农民留场、另一名农民下场候场。人机模式你输了下场候场，可点「跳过本局」让电脑打完再轮到你。</div>' +
          (isAi ? '<div class="hint mt">人机默认：你坐 1 号位，电脑 1、电脑 2 先上场，电脑 3 候场。</div>' : '<div class="hint mt">同屏需要填写 4 个名字，按隐藏过渡页提示轮流看牌；候场玩家本轮不操作。</div>') +
        '</div>' : '') +
        '</div></div>'
      : '';

    var st = App.stats;
    var aiTotal = (st.aiWins || 0) + (st.aiLosses || 0);
    var rate = aiTotal ? Math.round(st.aiWins / aiTotal * 100) + '%' : '—';
    var stats = '<div class="stat-grid">' +
      stat(fmt(st.games), '对局总数') +
      stat(fmt(st.aiWins), '人机胜', 'good-t') +
      stat(fmt(st.aiLosses), '人机负') +
      stat(fmt(st.hotGames || 0), '同屏对局') +
      stat('×' + (st.bestMult || 1), '最高倍数') +
      stat(rate, '人机胜率') +
      '</div>';

    return topbar('斗地主', '小严23',
      '<button class="btn ghost" data-nav="settings">' + ic('gear') + '我的设置</button>' +
      '<button class="btn ghost" data-nav="about">' + ic('info') + '关于</button>', false) +
      '<div class="wrap narrow">' +
      '<div class="menu-hero"><div class="logo-big">' + logoMark() + '</div>' +
      '<h1>斗地主</h1><div class="sub">单机数据只保存在本机 · 联机使用房间码与加密传输</div></div>' +

      '<section class="panel"><h2>选择模式</h2><div class="mode-grid two">' + modeCards + '</div></section>' +

      '<section class="panel conquest-entry"><h2>征战 <span class="dim">（其他玩法入口）</span></h2>' +
      '<div class="mode-grid"><div class="mode-card" data-nav="more" role="button" tabindex="0">' +
      '<div class="mname">更多模式</div><div class="mdesc">在这里提供更多的除斗地主以外的其他模式；目前开放：跑得快（三人 · AI 对战）。</div></div></div>' +
      '</section>' +

      '<section class="panel online-entry"><h2>联机对战 <span class="dim">（跨设备 · 房间码 + 手牌加密）</span></h2>' +
      '<p class="muted">和好友各用自己的设备，在同一个房间里对战：房主创建 6 位房间码，其他人在同一页面凭房间码加入。公共信令只转发密文，手牌只单独发给本人；支持断线重连、超时托管与一局后全员「继续 / 离开」。</p>' +
      '<button class="btn good big" data-nav="net">' + ic('globe') + '进入联机对战</button></section>' +

      '<section class="panel endgame-entry"><h2>残局挑战 <span class="dim">（内置残局 · 最少步数 · 通关评级与计时）</span></h2>' +
      '<p class="muted">6 个固定手牌的 2 人残局：你先出牌，用尽量少的出手次数先走完手牌即可通关；结算按出手次数与用时给出 1～3 星评级，并记录每关最佳成绩。</p>' +
      '<button class="btn good big" data-nav="endgame">' + ic('puzzle') + '进入残局挑战</button></section>' +

      '<section class="panel"><h2>开局设置 <span class="dim">（会记住为默认值，用于人机 / 同屏 / 新建联机房间）</span></h2>' +
      '<div class="form-grid">' +
        field('对战人数',
          '<div class="seg">' + seg('count', [[2, '2 人'], [3, '3 人'], [4, '4 人']], S.count) + '</div>',
          isTwo ? '2 人：一人地主对抗一人农民' : (isFour ? '4 人：两副牌 108 张 · 可切换 1 打 3（叫分地主）或 2 打 2（对家组队）' : '3 人：地主 1 打 2，两位农民是队友')) +
        fourModeField +
        field('规则模式',
          '<div class="seg">' + seg('rule', [['standard', '标准模式'], ['ting', '听用模式']], S.rule) + '</div>',
          isTing ? '开赛前随机抽取一张牌作为听用牌（下方二级选项选择听用牌规则）' : '标准斗地主牌型与大小，无万能牌') +
        twoField +
        arenaFields +
        matchFields +
        (isAi ? field('AI 难度',
          '<div class="seg">' + seg('aiLevel', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手'], ['master', '高手']], S.aiLevel) + '</div>',
          '轻松会随机失误 · 普通会算手数 · 老手更会顶炸弹 · 高手额外会记牌算牌、压制报单与搭档喂牌') : '') +
      '</div>' + tingSub + ruleOptsHTML() + presetBoxHTML() +
      '<div class="aux-opts"><h3 class="ro-h">辅助显示</h3>' +
        switchRow('showCounter', '显示记牌器', '牌桌下方显示记牌器：按当前看牌视角只统计「除自己手牌以外」的牌（其他家手牌 + 未亮底牌，已打出的不计）', S.showCounter !== false) +
      '</div>' +
      '<div class="mt">' + resumeBtn() +
      '<button class="btn primary big" data-act="start">' + ic('play') + (isHot ? '填写名字，开始发牌' : (isArena ? '开始擂台赛' : (isMatch ? '开始比赛' : '开始游戏'))) + '</button></div>' +
      (isHot ? '<div class="hint mt">同屏流程：提交名字 → 发牌（先不亮牌）→ 点到名字的人点「我已就位」后单独看牌 → 出完一手后进入隐藏过渡，屏幕上方提示下一位由谁看牌。</div>' : '') +
      '</section>' +

      '<section class="panel"><h2>我的战绩 <span class="dim">（本地存档）</span></h2>' + stats +
      '<div class="row wrap mt"><button class="btn ghost" data-nav="career">' + ic('trophy') + '生涯统计与成就（' + Object.keys(st.achievements || {}).length + '/' + App.ACHIEVEMENTS.length + '）</button></div></section>' +

      '<section class="panel"><h2>玩法与牌型说明</h2>' +
      '<details class="rules"><summary>展开查看：牌型大小 / 听用牌 / 同屏流程</summary>' + rulesHTML() + '</details></section>' +

      '<footer class="foot">数据仅保存在本机浏览器 localStorage，不会上传。' +
      ' · <a class="foot-link" href="#/about">关于与更新日志</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  function rulesHTML() {
    return '<div class="rules-body">' +
      '<h3>标准牌型</h3>' +
      '<p>单张 · 对子 · 三张 · 三带一 · 三带二 · 顺子（≥5 张连续单牌，最大到 A）· 连对（≥3 连对）· 飞机（连续三张，可不带 / 带单 / 带对）· 四带二 · 四带两对 · 炸弹（4 张同点数）· 王炸（大小王）。</p>' +
      '<p>同牌型且同张数才能比大小；炸弹可压任意普通牌型，王炸最大（听用模式下见下）。</p>' +
      '<h3>四人斗地主（1 打 3 · 两副牌）</h3>' +
      '<p>两副牌共 108 张：4 人各 25 张，底牌 8 张；叫分 1/2/3 分（后叫必须更高，叫 3 分直接当地主，四家都不叫重新发牌），地主拿底牌后 33 张，三个农民各 25 张。地主按 3 份、三个农民各 1 份结算，炸弹 / 春天 / 反春照常翻倍。</p>' +
      '<p>标准牌型默认：三带二、飞机带对允许；<b>三带一、四带二 / 四带两对、飞机带单默认关闭</b>。炸弹为 4～8 张同点数（张数越多越大）；四张王为最大天王炸，两张王默认只当对子。设置里的「四人规则选项」可额外开启三带一、四带二、飞机带单、双王炸弹、三王炸弹。四人 1 打 3 支持标准模式与全部听用模式（点数癞子 8 张、单张 1 张、公共听用牌不再额外加牌、超级万能牌额外 1 张且底牌 9 张、地主 34 张、天地癞子开局 + 出牌前各抽 1 个点数）。</p>' +
      '<p><b>双王 / 三王炸弹：</b>双王炸牌力在 4 张炸弹与 5 张炸弹之间，大小顺序为 双小王炸 &lt; 大小王炸 &lt; 双大王炸；三王炸压过任意 6 张炸弹、会被 7 张及以上炸弹压，大小顺序为 两小一大 &lt; 一小两大（听用超级万能牌凑成三张王时还可能出现「三大王」，排在 一小两大之上）。两张同点王在启用双王炸后，面对对子或首出时可以选择当最大对子或双王炸；跟非对子牌型时默认按王炸出。</p>' +
      '<h3>四人斗地主 · 2 打 2</h3>' +
      '<p>两副牌 108 张：4 人各 27 张、<b>没有底牌、没有地主、不叫分</b>，直接进入出牌；对家一队（0&2 一队，1&3 一队）。开局随机一队先手，再从该队随机一人首出。任意一人先出完手牌，其所在队获胜；赢队两人各 +stake、输队两人各 -stake（stake = 底分 × 倍数），对方一张牌都没出再算春天 ×2。2 打 2 同时支持标准模式与全部听用模式（超级万能牌模式仍组 109 张：每人先发 27 张并确保超级万能牌发到某位玩家手里，剩余 1 张普通牌作废）；沿用四人的 4~8 张炸弹、天王炸、双王 / 三王炸弹与规则开关（必叫分不适用）。</p>' +
      '<h3>比赛模式（三人模式可选 · 默认不选）</h3>' +
      '<p>在「开局设置 → 比赛模式」开启，可选择 5 / 10 / 15 / 20 局或自定义 1～99 局；每局结束显示本局得分与当前积分，全部结束后弹出总积分榜。</p>' +
      '<p><b>标准 3 人斗地主个人赛：</b>只有 3 名玩家，按正常叫地主 / 抢地主与结算（地主双倍、农民各 1 份，炸弹与春天照常翻倍）逐局累计各自积分，按总分排名。</p>' +
      '<p><b>2V2 红蓝搭档赛：</b>4 名玩家（红蓝各 2 人，同队固定搭档；人机对战自动为红方，同屏 / 联机可选边）。每局抽签决定哪队 2 人坐 1、3 号位当农民，另一队 1 人坐 2 号位、1 人观战（可看队友手牌）。叫分顺序为 1→2→3 号位，1 号位最先叫分（1/2/3 分或不叫，后叫必须更高，叫 3 分直接结束，三家都不叫重新发牌），最高分者当地主。若 1 或 3 号位叫到地主，其同队队友下场观战（看地主牌），对方原观战者顶上空出的农民位，保证两名农民始终同队。底分为叫分：地主赢则地主方 + 底分、农民方 - 底分；农民赢则反之，<b>农民不双倍</b>；每个炸弹 / 王炸、春天、反春各加 1 份底分（例如叫 3 分全程无炸为 ±3 分；1 个炸弹再加 3 分 = ±6 分），不按 ×2 翻倍。最终按红蓝双方累计积分结算。</p>' +
      '<h3>听用模式（万能牌）</h3>' +
      '<p>开赛前随机抽 1 张牌作为听用牌，听用牌可以代替<b>除大小王外</b>的任意一张牌；听用牌<b>单出时只按自身牌面算</b>，不能当万能牌单出，也不能当大小王凑王炸（<b>超级万能牌</b>除外，见下）。</p>' +
      '<ul>' +
      '<li><b>点数癞子（默认）</b>：三人为所选点数的 4 张牌，四人为两副牌该点数的 8 张牌，都是万能牌（癞子场）。可开启 / 关闭「硬软炸区分」（默认开启）：癞子参与的炸弹为软炸，4 张软炸无论点数都打不过 4 张硬炸（4 张原本真牌、不参与任何癞子），5 张软炸可以压过 4 张硬炸；关闭后不分软硬炸。另有「5 张及以上炸弹」开关（默认开启）：开启后含癞子的 5 张及以上同点数牌可组成炸弹，可压过 4 张硬炸；关闭后只允许 4 张炸弹。</li>' +
      '<li><b>单张万能牌</b>：随机翻一张牌再放回牌堆正常发牌，只有这一张是万能牌。</li>' +
      '<li><b>公共听用牌</b>：开赛前随机抽中 3～2 的数字牌或人头牌中的<b>一张具体牌</b>（不含大小王）作为公共听用牌，<b>不额外增加牌数</b>（不改变底牌数）。可选子选项：「只有抽中的具体 1 张是听用牌」（默认）或「同花色同点数的牌都是听用牌」（4 人两副牌时 2 张；2/3 人一副牌仍 1 张）。可代替除大小王外任意牌。</li>' +
      '<li><b>超级万能牌</b>：三人额外多 1 张（总牌数 55 张、底牌 4 张），可当作大王 / 小王，与单张王组成 2 张王炸、与大小王组成 3 张王炸；四人额外多 1 张（总牌数 109 张、底牌 9 张、地主 34 张；2 打 2 则每人 27 张且超级牌必发到人、剩 1 张普通牌作废），<b>固定当作大王</b>：配小王 = 大小王炸、配大王 = 双大王炸；配两张真王 = 三王炸（两小一大 / 一小两大 / 三大王）；配三张真王 = 四王天王炸。</li>' +
      '<li><b>天地癞子</b>：开局随机抽 1 个点数（3～2，不含王）作为第一个癞子；叫地主阶段结束、正式出牌前再抽 1 个<b>不同点数</b>作为第二个癞子（2 打 2 无叫地主，开局发牌后一次抽好两个不同点数）。两个点数的所有牌都是万能牌（3 人每个点数 4 张、4 人每个点数 8 张），同样可开启 / 关闭「硬软炸区分」与「5 张及以上炸弹」（均默认开启）。</li>' +
      '</ul>' +
      '<p>炸弹大小（四人 / 软硬炸开启）：<b>重炸 ＞ 纯癞子炸弹 ＞ 王炸（四王天王炸）＞ 三王炸 ＞ 7 张软炸 ＞ 6 张硬炸 ＞ 5 张硬炸 ＞ 5 张软炸 ＞ 双王炸 ＞ 4 张硬炸 ＞ 4 张软炸</b>；标准炸弹按张数为主、同张数再比点数：4 张软炸无论点数都打不过 4 张硬炸，5 张软炸可以打过 4 张硬炸。纯癞子炸弹、重炸、王炸（含双王 / 三王 / 天王炸）等级不变。重炸 = 万能牌与硬炸弹或王炸一起打出（5 张 / 3 张）。每出一个炸弹 / 王炸 / 重炸，倍数 ×2。</p>' +
      '<h3>记牌器</h3>' +
      '<p>牌桌下方实时显示<b>按当前看牌视角统计的牌</b>：按点数 3～2、小王、大王逐项列出剩余张数并显示合计。<b>只统计除当前手牌以外的牌</b>（其他玩家手牌 + 未翻开的底牌，已打出的牌不计）；二人局的作废牌、2 打 2 超级万能牌多出的 1 张废牌不计入；超级万能牌这类额外多出的牌单独列为「超级」一项，公共听用牌已改为普通牌不再单列。剩余 0 张的牌会变灰。记牌器可在开始菜单 / 我的设置 → 辅助显示 / 对局体验里关闭。</p>' +
      '<h3>滑动选牌与手牌顺序</h3>' +
      '<p><b>万能牌 / 听用牌 / 超级万能牌</b>始终排在手牌最左边（其余手牌从大到小）。<b>滑动选牌</b>：手机手指按住手牌横向划过、或电脑鼠标按住拖动，即可连续选中划过的牌；松手时如果划中的牌还不是完整牌型，会自动补成包含它们的最小可出牌型（最多补 2 张，如补成顺子、三带一、三带对等），一步选中；<b>如果按住的牌已经是选中状态，滑过的牌会被放下（取消选中）</b>；单击仍然是逐张点选。</p>' +
      '<h3>叫地主与结算</h3>' +
      '<p>依次叫地主（叫 / 不叫），有人叫后其余人可抢地主（抢一次倍数 ×2），最后叫或抢的人当地主并拿底牌，先出完手牌者一方获胜。春天（农民一张没出）或反春（地主只出了第一手）再 ×2。</p>' +
      '<h3>规则选项（所有模式通用 · 默认全部开启）</h3>' +
      '<ul>' +
      '<li><b>启用三带对（三带二）</b>：关闭后「三张 + 一对」不再算合法牌型，也不能用它压牌。</li>' +
      '<li><b>启用四带二</b>：关闭后「四张 + 两单」「四张 + 两对」不再算合法牌型（四张本身的炸弹不受影响）。</li>' +
      '<li><b>王炸或四个二必叫地主</b>：叫地主阶段，手里有<b>王炸</b>（大王 + 小王）或<b>四个 2</b> 的人必须叫地主，不能选「不叫」。听用模式下：万能牌（单张万能牌 / 公共听用牌 / 点数癞子 / 天地癞子 / 超级万能牌）都算作一张 2；<b>超级万能牌</b>还能算作一张王（超级万能牌 + 大王或小王 = 王炸）。四人局为「必叫分」开关（2 打 2 不适用）。</li>' +
      '<li><b>硬 / 软炸区分</b>（仅点数癞子 / 天地癞子显示）：默认开启；关闭后含癞子的炸弹按普通炸弹处理，不再区分软硬。</li>' +
      '<li><b>5 张及以上炸弹</b>（仅 2 / 3 人点数癞子 / 天地癞子显示）：默认开启；开启后含癞子的 5 张及以上同点数牌可作为炸弹，5 张软炸可压过 4 张硬炸；关闭后 2 / 3 人局只允许 4 张炸弹（4 人两副牌原本就支持 4～8 张炸弹）。</li>' +
      '</ul>' +
      '<h3>二人局</h3>' +
      '<p><b>简化版（默认）</b>：54 张，每人 17 张 + 3 张底牌，其余 17 张作废不发，1 打 1。<b>去 3 和 4</b>：去掉全部 3 和 4（剩 46 张），每人 17 张 + 3 张底牌 + 9 张废牌不作数。</p>' +
      '<h3>同屏作战流程</h3>' +
      '<ol><li>先提交每位玩家的名字。</li>' +
      '<li>发牌后屏幕不显示任何手牌（只显示牌背），进入隐藏过渡页：屏幕上方提示「下一轮的牌由 XX 看」，下方点「我已就位」。</li>' +
      '<li>就位后只亮出当前玩家的手牌，完成叫地主 / 出牌 / 不要；此时牌桌上的座位只显示另外两家（不会再重复出现正在看牌的人），记牌器也只统计除当前手牌以外的牌。</li>' +
      '<li>该玩家出完这一手后立刻回到隐藏过渡页：上方提示下一位由谁看牌，下方「我已就位」确认设备已交到对方手中。</li></ol>' +
      '<h3>提示升级（多候选循环）</h3>' +
      '<p>出牌阶段每点一次「提示」都会在所有可行牌型之间循环切换：第一下优先给出相对最优的牌型（能一手走完的排最前，跟牌时优先普通牌型，炸弹 / 王炸等排在后面），再点「提示」切换下一个候选。操作栏会显示「提示 1/N」、当前牌型名称以及这手牌消耗的关键牌（王炸 / 炸弹 / 大王 / 小王 / 2 / A / 万能牌）。手动选牌后会重新从最优候选开始。</p>' +
      '<h3>征战 · 更多模式（三人跑得快 AI）</h3>' +
      '<p>开始菜单「选择模式」下方的「征战 → 更多模式」用于收纳斗地主以外的玩法，目前开放三人跑得快 AI 对战（联机暂未开放）：无地主、三人各自为战，先出完手牌者获胜。首局黑桃 3 持有者先出且首手不限，之后默认上局赢家先出；牌库与牌型开关（16/15/17 张牌库、三带一 / 三带二 / 四带 X / 顺子 / 连对 / 三顺 / 飞机 / 3 张同点数炸弹逐个开启、有牌必出、放走包赔、炸弹与全关翻倍等）在跑得快设置页逐项配置，牌桌带记牌器、提示与规则说明。</p>' +
      '<h3>残局挑战</h3>' +
      '<p>开始菜单的「残局挑战」内置 6 个固定手牌的 2 人残局：你是 0 号位先出牌，电脑按关卡难度正常应对。用尽量少的出手次数先走完手牌即可通关；结算按出手次数与目标手数给出 1～3 星评级（≤ 目标手数 3 星，多 1 手 2 星，否则 1 星）并显示用时，每关最佳成绩保存在本机。失败可立即重试本关，通关后可进入下一关或复盘本局。</p>' +
      '<h3>对局复盘 / 回放</h3>' +
      '<p>每局结束后结算弹窗点「复盘回放」可逐步回看整局：用「上一手 / 下一手 / 自动播放」查看每一手叫地主、出牌、不要，观察每位玩家当时的手牌与剩余张数，并列出关键倍数变化（抢地主、炸弹、王炸、春天、反春）。联机对局在所有人看到结算弹窗后同样可以复盘（对局进行中不会下发或泄露手牌记录）。</p>' +
      '<h3>联机房间管理</h3>' +
      '<p>房间大厅里房主可以「移出」玩家（被移出的玩家回到联机入口，座位回收）或把「房主转让」给其他玩家（原房主变为普通玩家，新房主继承房间设置、积分与历史记录）。积分榜旁提供房主专属的「重置积分」（清零当前累计积分与最近积分榜，历史对局记录保留）。房间内显示历史对局记录：每局的胜负方、底分倍数、每位玩家的本局得分与时间。</p>' +
      '</div>';
  }

  /* ---------------- 同屏：提交名字 ---------------- */
  function viewNames() {
    var S = App.S;
    var isHotArena = S.count === 3 && S.arenaOn === true && S.matchOn !== true;
    var isHotM22 = S.count === 3 && S.matchOn === true && S.matchFormat === '2v2' && !isHotArena;
    var count = (isHotM22 || isHotArena) ? 4 : S.count;
    var slots = '';
    for (var i = 0; i < count; i++) {
      slots += '<div class="name-field"><span class="nf-no">' + (i + 1) + '</span>' +
        '<input type="text" maxlength="8" data-name="' + i + '" placeholder="玩家 ' + (i + 1) + '" value="' + esc(S.hotNames[i] || '') + '"></div>';
    }
    var rl = (S.rule === 'ting' ? '听用模式 · ' + Engine.TING_NAME[S.tingType] : '标准模式') +
      (count === 2 ? ' · ' + (S.twoRule === 'no34' ? '二人去 3 和 4' : '二人简化版') : '') +
      (S.count === 4 ? ' · 四人 ' + (S.fourMode === '2v2' ? '2 打 2（对家一队）' : '1 打 3（叫分地主）') : '') +
      (S.count === 3 && S.matchOn === true ? ' · 比赛 ' + (isHotM22 ? '2V2（红蓝各 2 人，每局 3 人上场 1 人观战）' : '标准 3 人个人赛') + ' · 共 ' + S.matchRounds + ' 局' : '') +
      (isHotArena ? ' · 三人擂台赛（4 人轮换，每局 3 人上场 1 人候场）' : '');
    var gridCls = count === 2 ? ' two' : (count >= 4 ? ' four' : '');
    return topbar('同屏作战', '提交名字 · 按名字交接设备', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>提交名字 <span class="dim">（' + count + ' 人同屏 · ' + rl + '）</span></h2>' +
      (isHotArena
        ? '<p class="muted">三人擂台赛：填写 4 个名字，每局 <b>3 人上场、1 人候场</b>；胜方留场守擂，败方下场由候场者补位（地主胜时剩余手牌更少的农民留场，另一名下场的农民候场）。每局记录连续胜场、最高连胜与守擂次数。</p>'
        : isHotM22
        ? '<p class="muted">2V2 搭档赛：<b>玩家 1 & 玩家 3 一队、玩家 2 & 玩家 4 一队</b>；你选择的是「' + (S.matchSide === 'blue' ? '蓝方' : '红方') + '」（玩家 1 所在队）。每局随机抽签决定哪队坐 1、3 号位，另一队 1 人坐 2 号位、1 人观战看队友牌；叫到地主后按规则换位。</p>'
        : '<p class="muted">每位玩家填自己的名字（不填则用「玩家 N」）。提交后立刻发牌：<b>发牌后屏幕不会直接亮牌</b>，而是进入隐藏过渡页，先由「点到名字的人」看牌。</p>') +
      '<div class="name-grid' + gridCls + '">' + slots + '</div>' +
      (nameErr ? '<div class="hint red-t mt">' + esc(nameErr) + '</div>' : '') +
      '<div class="row wrap mt">' +
      '<button class="btn primary big" data-act="start-hotseat">' + ic('play') + '提交名字，开始发牌</button>' +
      '<button class="btn ghost" data-nav="">' + ic('arrow-left') + '返回</button>' +
      '</div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a> · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 每日残局挑战 ---------------- */
  function localDateKey(d) {
    d = d || new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }
  function prevDateKey(dateStr) {
    var p = String(dateStr || '').split('-');
    if (p.length !== 3) return '';
    var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    dt.setDate(dt.getDate() - 1);
    return localDateKey(dt);
  }
  function buildEndgameAny(id) {
    var b = (typeof Endgames !== 'undefined') ? Endgames.build(id) : null;
    if (!b && typeof EndStudio !== 'undefined') { try { b = EndStudio.build(id); } catch (e) { b = null; } }
    return b;
  }
  function endgameDailyPool() {
    var defs = (typeof Endgames !== 'undefined') ? Endgames.all() : [];
    if (typeof EndStudio !== 'undefined') {
      try {
        EndStudio.dailyDefs().forEach(function (d) { defs.push({ id: d.id, name: d.name, desc: d.desc, par: d.par, ai: d.ai, custom: true }); });
      } catch (e) {}
    }
    return defs;
  }
  function dailyEndInfo() {
    var defs = endgameDailyPool();
    var date = localDateKey(new Date());
    var def = null;
    if (defs.length) {
      var h = 0;
      for (var i = 0; i < date.length; i++) h = (h * 31 + date.charCodeAt(i)) % 1000003;
      def = defs[h % defs.length];
    }
    var de = App.S.dailyEnd || (App.S.dailyEnd = { date: '', lastDate: '', lastClearDate: '', streak: 0, bestStreak: 0, lastStars: 0 });
    var done = de.lastDate === date;
    var y = prevDateKey(date);
    var alive = de.lastClearDate === date || de.lastClearDate === y;
    return { date: date, def: def, done: done, stars: done ? (de.lastStars || 0) : 0, streak: alive ? (de.streak || 0) : 0, bestStreak: de.bestStreak || 0 };
  }
  function updateDailyEnd(eg, won, stars) {
    if (!eg || !eg.daily) return;
    var de = App.S.dailyEnd || (App.S.dailyEnd = { date: '', lastDate: '', lastClearDate: '', streak: 0, bestStreak: 0, lastStars: 0 });
    var date = eg.dailyDate || localDateKey(new Date());
    if (!won) return;
    if (de.lastDate !== date) {
      var y = prevDateKey(date);
      de.streak = (de.lastClearDate === y) ? ((de.streak || 0) + 1) : 1;
      de.lastDate = date;
      de.lastClearDate = date;
      de.lastStars = stars || 0;
    } else {
      de.lastStars = Math.max(de.lastStars || 0, stars || 0);
    }
    de.bestStreak = Math.max(de.bestStreak || 0, de.streak || 0);
    App.saveSet();
  }

  /* ---------------- 残局挑战：关卡列表 ---------------- */
  function viewEndgame() {
    var defs = (typeof Endgames !== 'undefined') ? Endgames.all() : [];
    var rec = App.S.endRecords || {};
    var daily = dailyEndInfo();
    var dailyCard = '';
    if (daily.def) {
      var db = buildEndgameAny(daily.def.id);
      var dstars = '';
      for (var dsi = 0; dsi < 3; dsi++) dstars += '<span class="eg-star' + (dsi < daily.stars ? ' on' : '') + '">★</span>';
      dailyCard = '<div class="daily-eg">' +
        '<div class="de-head"><div class="de-title">' + ic('calendar') + '每日残局挑战 <span class="dim">· ' + daily.date + '</span></div>' +
        '<div class="de-streak">连续挑战 <b>' + daily.streak + '</b> 天 · 最高 <b>' + daily.bestStreak + '</b> 天</div></div>' +
        '<div class="de-name">' + esc(daily.def.name) + ' <span class="dim">· 目标 ≤ ' + daily.def.par + ' 手</span></div>' +
        '<div class="de-desc">' + esc(daily.def.desc) + '</div>' +
        (db ? '<div class="de-hands eg-hands">' + db.hands.map(function (h, si) {
          return '<div class="eg-hand"><span class="eg-who">' + (si === 0 ? '你' : '电脑') + '</span>' +
            h.map(function (c) { return cardHTML(c, { sm: true, noCid: true }); }).join('') + '</div>';
        }).join('') + '</div>' : '') +
        '<div class="de-foot"><span class="eg-best">今日成绩：<b>' + (daily.done ? (dstars + ' ' + daily.stars + ' 星') : '未通关') + '</b></span>' +
        '<button class="btn primary" data-act="start-eg" data-eg="' + daily.def.id + '" data-daily="' + daily.date + '">' + (daily.done ? '重试今日题目' : '开始今日挑战') + '</button></div></div>';
    }
    var cardsHtml = defs.map(function (d, i) {
      var b = (typeof Endgames !== 'undefined') ? Endgames.build(d.id) : null;
      var r = rec[d.id];
      var stars = r ? ('★'.repeat(r.stars) + '☆'.repeat(3 - r.stars)) : '未通关';
      var handsHtml = b ? b.hands.map(function (h, si) {
        return '<div class="eg-hand"><span class="eg-who">' + (si === 0 ? '你' : '电脑') + '</span>' +
          h.map(function (c) { return cardHTML(c, { sm: true, noCid: true }); }).join('') + '</div>';
      }).join('') : '';
      return '<div class="eg-card" data-eg="' + d.id + '">' +
        '<div class="eg-head"><div class="eg-name">第 ' + (i + 1) + ' 关 · ' + esc(d.name) + '</div>' +
        '<div class="eg-par">目标 ≤ ' + d.par + ' 手 · AI ' + (AI_NAMES[d.ai || 'normal'] || '普通') + '</div></div>' +
        '<div class="eg-desc">' + esc(d.desc) + '</div>' +
        '<div class="eg-hands">' + handsHtml + '</div>' +
        '<div class="eg-foot"><span class="eg-best">最佳：<b>' + stars + '</b>' + (r ? (' · ' + r.plays + ' 手 · ' + r.time + ' 秒') : '') + '</span>' +
        '<button class="btn primary" data-act="start-eg" data-eg="' + d.id + '">开始挑战</button></div>' +
        '</div>';
    }).join('');
    return topbar('残局挑战', '内置残局 · 最少步数 · 通关评级与计时', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>选择残局 <span class="dim">（2 人残局 · 你先出牌 · 先出完手牌者胜）</span></h2>' +
      '<p class="muted">每关手牌固定，电脑会按难度正常应对。目标是用尽量少的出手次数先走完手牌：出手次数 ≤ 目标手数得 3 星，多 1 手得 2 星，否则 1 星；结算同时显示用时。每关最佳成绩保存在本机。</p>' +
      dailyCard +
      '<div class="eg-list">' + cardsHtml + '</div>' +
      '<div class="row wrap mt"><button class="btn good" data-nav="studio">' + ic('puzzle') + '残局工坊（自定义残局）</button>' +
      '<button class="btn ghost" data-nav="">' + ic('arrow-left') + '返回首页</button></div></section>' +
      '<footer class="foot"><a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 对局页 ---------------- */
  function viewGame() {
    var G = Engine.state();
    if (!G) return '';
    if (G.mode === 'online') {
      var on = (typeof Online !== 'undefined') ? Online.state() : null;
      var roomTxt = on ? ('房间 ' + on.code + ' · ') : '联机 · ';
      var topOn = topbar('斗地主', roomTxt + G.count + ' 人 · ' + Engine.rulesLabel(G),
        '<button class="btn ghost" data-act="rules">' + ic('info') + '规则</button>' +
        '<button class="btn ghost" data-oact="' + (on && on.role === 'host' ? 'room-settings' : 'view-settings') + '">' + ic('gear') + '房间设置</button>' +
        '<button class="btn ghost" data-act="quit-game">' + ic('arrow-left') + (on && on.role === 'host' ? '解散房间' : '离开房间') + '</button>', false);
      var bar = (typeof Online !== 'undefined') ? Online.netBarHTML(G) : '';
      return topOn + bar + '<div class="dz-wrap">' + infoHTML(G) + tableHTML(G) + counterHTML(G) + playHistHTML(G) + myZoneHTML(G) + actionsHTML(G) + '</div>';
    }
    var isArGame = !!(Engine.isArena && Engine.isArena(G));
    var subTxt = G.endgame ? ('残局挑战 · ' + G.endgame.name + ' · 目标 ≤ ' + G.endgame.par + ' 手') : (isArGame
      ? (ic('trophy') + '擂台赛 · 第 ' + (G.arena.round || 1) + ' 局 · 3 人上场 + 1 人候场 · ' + Engine.rulesLabel(G))
      : ((Engine.isMatch2v2 && Engine.isMatch2v2(G) ? 4 : G.count) + ' 人 · ' + Engine.rulesLabel(G) + (G.match && G.match.on ? (' · 第 ' + G.match.round + '/' + G.match.total + ' 局') : '')));
    var top = topbar('斗地主', subTxt,
      '<button class="btn ghost" data-act="rules">' + ic('info') + '规则</button>' +
      '<button class="btn ghost" data-act="quit-game">' + ic('arrow-left') + '退出对局</button>', false);
    return top +
      '<div class="dz-wrap">' + infoHTML(G) + tableHTML(G) + counterHTML(G) + playHistHTML(G) + myZoneHTML(G) + actionsHTML(G) + '</div>' +
      handoffHTML(G);
  }

  /* ---------------- 征战 · 更多模式 · 跑得快（三人 AI） ---------------- */
  function viewMore() {
    return topbar('征战 · 更多模式', '小严23 · 除斗地主以外的其他玩法', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>更多模式 <span class="dim">（在这里提供更多的除斗地主以外的其他模式）</span></h2>' +
      '<p class="muted">这里收纳斗地主以外的其他牌类 / 休闲玩法。目前开放三人跑得快（AI 对战与三人联机），后续会继续加入更多模式。</p>' +
      '<div class="mode-grid">' +
        '<div class="mode-card on" data-nav="pdk" role="button" tabindex="0">' +
          '<div class="mname">跑得快 <span class="tag">三人 · AI / 联机</span></div>' +
          '<div class="mdesc">去掉大小王和部分 2 / A 的三人争先出完玩法：无地主、各自为战，支持 16 / 15 / 17 张三种牌库与大量规则开关（三带一 / 三带二 / 四带 X / 飞机 / 连对 / 三顺 / 3 张同点数炸弹 / 有牌必出 / 放走包赔等）；现已支持三人联机。</div>' +
        '</div>' +
      '</div>' +
      '<div class="row wrap mt"><button class="btn primary" data-nav="pdk">' + ic('play') + '进入跑得快</button>' +
      '<button class="btn good" data-nav="pdknet">' + ic('globe') + '三人联机</button>' +
      '<button class="btn ghost" data-nav="">' + ic('arrow-left') + '返回斗地主首页</button></div>' +
      '<div class="fhint">联机为房间码 + 手牌端到端加密，支持断线重连与超时托管。</div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到斗地主首页</a> · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }
  function pdkOpt() {
    if (!App.S.pdk) App.S.pdk = Pdk.normOpts({});
    return App.S.pdk;
  }
  function pdkSeg(k, opts, cur, disabled) {
    return opts.map(function (o) {
      var on = String(cur) === String(o[0]);
      return '<button type="button" class="btn' + (on ? ' on' : '') + '"' + (disabled ? ' disabled' : '') +
        ' data-pdk-seg="' + k + '" data-pdk-val="' + esc(String(o[0])) + '">' + o[1] + '</button>';
    }).join('');
  }
  function pdkSwitch(key, title, desc, on) {
    return '<div class="switch-row"><div><div class="sr-t">' + title + '</div><div class="sr-d">' + desc + '</div></div>' +
      '<div class="switch' + (on ? ' on' : '') + '" data-pdk-toggle="' + key + '"></div></div>';
  }
  function viewPdkMenu() {
    var O = pdkOpt();
    var db = Pdk.deckInfo(O.deck);
    var deckCounts = {};
    Pdk.buildDeck(O.deck).forEach(function (c) { deckCounts[c.r] = (deckCounts[c.r] || 0) + 1; });
    var tbRow = function (r) {
      return pdkSwitch('tb:' + r, '3 张 ' + Pdk.rankName(r) + ' 算炸弹', '当前牌库有 ' + (deckCounts[r] || 0) + ' 张' + Pdk.rankName(r) + '；开启后任意 3 张同点数可作炸弹（4 张炸弹仍更大）', !!O.tripleBomb[r]);
    };
    var tbMain = [13, 14].map(tbRow).join('');
    var otherTbRanks = Pdk.RANK_KEYS.filter(function (r) { return r !== 13 && r !== 14; });
    var tbOthersOn = otherTbRanks.filter(function (r) { return O.tripleBomb[r]; }).length;
    var tbOthers = otherTbRanks.map(tbRow).join('');
    var active = Pdk.state();
    if (!active || active.phase !== 'play') active = Pdk.loadActive();
    var resume = active && active.phase === 'play'
      ? '<button class="btn good big" data-pdk-act="resume" style="margin-right:8px">' + ic('play') + '继续跑得快（第 ' + active.handNo + ' 局 · 牌库 ' + active.deck + ' 张）</button>'
      : '';
    return topbar('跑得快', '三人 AI 对战 / 三人联机 · 无地主 · 先出完手牌者胜',
      '<button class="btn ghost" data-nav="pdknet">' + ic('globe') + '三人联机</button>' +
      '<button class="btn ghost" data-pdk-act="rules">' + ic('info') + '规则</button>' +
      '<button class="btn ghost" data-nav="more">' + ic('arrow-left') + '更多模式</button>', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>跑得快 <span class="dim">（征战 · 更多模式 · 三人 AI）</span></h2>' +
      '<p class="muted">三人各自为战，最先出完手牌者获胜。首局由持有黑桃 3 的玩家先出（首手不限），之后默认由上一局赢家先出；牌库、牌型和计分都可以在下方逐项定制。</p>' +
      '<div class="row wrap mt">' + resume + '<button class="btn primary big" data-pdk-act="start">' + ic('play') + '开始跑得快</button>' +
      '<button class="btn ghost" data-pdk-act="pdk-reset">恢复默认选项</button></div></section>' +

      '<section class="panel"><h2>牌库与对局设置</h2>' +
      '<div class="form-grid">' +
        field('牌库张数', '<div class="seg">' + pdkSeg('deck', [['16', '16 张经典（48 张）'], ['15', '15 张（45 张）'], ['17', '17 张扩展（51 张）']], O.deck) + '</div>', db.desc + '（实际牌库 ' + db.count + ' 张，每人 ' + (db.count / 3) + ' 张）') +
        field('AI 难度', '<div class="seg">' + pdkSeg('aiLevel', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], O.aiLevel) + '</div>', '影响电脑玩家的出牌策略') +
        field('底分', '<div class="seg">' + pdkSeg('base', [[1, '1 分'], [2, '2 分'], [5, '5 分']], O.base) + '</div>', '剩牌分数 = 剩余张数 × 底分 × 倍数') +
      '</div>' +
      pdkSwitch('everySpade3', '每局都是黑桃 3 先出', '默认关闭：首局黑桃 3 持有者先出（首手不限），之后由上一局赢家先出；开启后每局都由黑桃 3 持有者先出（首手不限）', !!O.everySpade3) +
      '<div class="match-box mt"><h3 class="ro-h">比赛模式 <span class="dim">（多局积分赛 · 默认不选）</span></h3>' +
      pdkSwitch('matchOn', '启用跑得快比赛模式', '开启后连续多局，按每局名次计分累计：第 1 名 +3 分、第 2 名 +2 分、第 3 名 +1 分；全局结束显示总积分榜', O.matchOn === true) +
      (O.matchOn ? '<div class="match-panel">' +
        '<div class="field"><label>比赛局数</label><div class="row wrap match-round-row">' +
          [5, 10, 15, 20].map(function (n) { var cur = Math.max(1, Math.min(99, Math.round(Number(O.matchRounds) || 10))); return '<button type="button" class="btn ' + (cur === n ? 'primary' : 'ghost') + '" data-pdk-match-set="' + n + '">' + n + ' 局</button>'; }).join('') +
          '<span class="match-custom"><input type="number" min="1" max="99" step="1" data-pdk-match-rounds="1" value="' + Math.max(1, Math.min(99, Math.round(Number(O.matchRounds) || 10))) + '" aria-label="自定义跑得快比赛局数"> 局（自定义 1～99）</span>' +
        '</div><div class="fhint">每局结束按名次累计积分，全部局数结束后弹出总积分榜并可选「再来一场（重置积分）」。单局分数仍正常结算，不影响比赛积分。</div></div>' +
      '</div>' : '') +
      '</div>' +
      '</section>' +

      '<section class="panel"><h2>牌型开关 <span class="dim">（可选项很多，按习惯逐项开启 / 关闭）</span></h2>' +
      '<h3 class="ro-h">三张与带牌</h3>' +
      pdkSwitch('triple1', '启用三带一', '三张 + 任意 1 张单牌；关闭后三带一不可出（最后一手放宽时仍可一次走完）', O.triple1 !== false) +
      pdkSwitch('triple2', '启用三带二', '三张 + 2 张带牌（默认不要求是一对，可用「三带二必须带对子」限制）；关闭后三带二不可出', O.triple2 !== false) +
      pdkSwitch('triple2MustPair', '三带二必须带对子', '开启后三带二只能带一对；关闭后可带一对或任意两张单牌', !!O.triple2MustPair) +
      pdkSwitch('bareTriple', '非最后一手也允许裸三张', '默认关闭：三张不带只在最后一手（且开启「最后一手放宽」）时可以一次走完', !!O.bareTriple) +
      pdkSwitch('lastLoose', '最后一手放宽', '默认开启：手上只剩最后一手牌时，允许三带一、裸三张、飞机不带翅膀一次净手', O.lastLoose !== false) +
      '<h3 class="ro-h">四带 X</h3>' +
      pdkSwitch('four1', '启用四带一', '四张同点数 + 1 张单牌（不算炸弹，不能获得炸弹翻倍）', !!O.four1) +
      pdkSwitch('four2', '启用四带二', '四张同点数 + 2 张牌（可两单或一对，不算炸弹）', O.four2 !== false) +
      pdkSwitch('four3', '启用四带三', '四张同点数 + 3 张牌（不算炸弹）', O.four3 !== false) +
      '<h3 class="ro-h">顺子 / 连对 / 三顺 / 飞机</h3>' +
      pdkSwitch('straight', '启用顺子', '5 张及以上连续单牌（3～A，不含 2 和王）', O.straight !== false) +
      '<div class="field"><label>顺子最少张数</label><div class="seg">' + pdkSeg('straightMin', [[5, '5 张起'], [6, '6 张起']], O.straightMin) + '</div></div>' +
      pdkSwitch('pairstraight', '启用连对', '连续对子，按最大一对比较大小', O.pairstraight !== false) +
      '<div class="field"><label>连对最少对数</label><div class="seg">' + pdkSeg('pairMin', [[2, '2 对起'], [3, '3 对起']], O.pairMin) + '</div></div>' +
      pdkSwitch('triplestraight', '启用三顺（连续三张可单独出）', '两个及以上连续三张，不需要带翅膀（例如 777888）', O.triplestraight !== false) +
      '<div class="field"><label>三顺 / 飞机最少连续组数</label><div class="seg">' + pdkSeg('tripleRunMin', [[2, '2 组起'], [3, '3 组起']], O.tripleRunMin) + '</div></div>' +
      pdkSwitch('plane1', '启用飞机带单', '连续三张 + 同数量单牌翅膀（翅膀牌比较不影响大小）', O.plane1 !== false) +
      pdkSwitch('plane2', '启用飞机带对', '连续三张 + 同数量对子翅膀（翅膀牌比较不影响大小）', O.plane2 !== false) +
      '<h3 class="ro-h">炸弹</h3>' +
      pdkSwitch('bomb4', '启用 4 张同点数炸弹', '4 张相同点数可压任意普通牌型；炸弹之间先看 3 张 / 4 张（4 张更大），同张数比点数', O.bomb4 !== false) +
      '<div class="fhint" style="margin:8px 0 4px">三张同点数炸弹（按点数单独开关；开启后 3 张同点数可当炸弹，4 张炸弹始终大于 3 张炸弹）：</div>' +
      '<div class="pdk-tb-grid pdk-tb-main">' + tbMain + '</div>' +
      '<details class="rules pdk-tb-more"><summary>其他点数的三张炸弹（3～Q、2）' + (tbOthersOn ? ' · 已开启 ' + tbOthersOn + ' 个' : '') + '</summary>' +
      '<div class="pdk-tb-grid">' + tbOthers + '</div></details>' +
      '</section>' +

      '<section class="panel"><h2>出牌与计分规则</h2>' +
      pdkSwitch('mustBeat', '有牌必出', '默认开启：上家出牌后，只要手里有能压过的牌（含炸弹）就必须出牌，不能选择「不要」', O.mustBeat !== false) +
      pdkSwitch('fangzou', '放走包赔', '默认开启：下家只剩 1 张（报单）时，你出单张若不是手中最大单牌，下家凭这张单牌走完则你包赔另一家的输分', O.fangzou !== false) +
      pdkSwitch('reportAlert', '报单提醒', '默认开启：任意玩家只剩 1 张牌时在座位上标出「报单」', O.reportAlert !== false) +
      pdkSwitch('bombDouble', '炸弹翻倍', '默认开启：每打出一个炸弹，本局最终得分全局 ×2（多个炸弹连续翻倍）', O.bombDouble !== false) +
      pdkSwitch('allOutDouble', '全关翻倍', '默认开启：输家整局一张牌都没出过，该输家输分 ×2', O.allOutDouble !== false) +
      pdkSwitch('oneCardFree', '剩 1 张不扣分', '默认关闭；开启后输家只剩 1 张时不计分', !!O.oneCardFree) +
      '<div class="fhint">结算规则：赢家赢得所有输家的「剩余张数 × 底分 × 倍数」；炸弹与全关分别翻倍；放走包赔时放走者额外承担另一家的输分。</div>' +
      '</section>' +

      '<section class="panel"><h2>玩法与牌型说明</h2><details class="rules"><summary>展开查看：跑得快规则与当前选项</summary>' + pdkRulesHTML() + '</details></section>' +
      '<footer class="foot"><a class="foot-link" href="#/more">← 返回更多模式</a> · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }
  function pdkRulesHTML() {
    var O = pdkOpt();
    var db = Pdk.deckInfo(O.deck);
    var tbs = Pdk.RANK_KEYS.filter(function (r) { return O.tripleBomb[r]; }).map(function (r) { return '3 张 ' + Pdk.rankName(r); });
    return '<div class="rules-body">' +
      '<h3>三人跑得快（各自为战）</h3>' +
      '<p>一副扑克去掉部分牌后的三人玩法：无地主、无队友，最先出完手中全部手牌者获胜。牌点从大到小为：2 ＞ A ＞ K ＞ Q ＞ J ＞ 10 ＞ 9 ＞ 8 ＞ 7 ＞ 6 ＞ 5 ＞ 4 ＞ 3（本模式牌库按下方选项可能包含大王）。</p>' +
      '<p><b>牌库</b>：' + esc(db.desc) + '；每人 ' + (db.count / 3) + ' 张。</p>' +
      '<p><b>先手</b>：首局由持有黑桃 3 的玩家先出，首手不限牌型；' + (O.everySpade3 ? '开启「每局黑桃 3 先出」后每局都如此。' : '之后每局由上一局赢家先出。') + '</p>' +
      '<p><b>出牌</b>：同牌型且同张数才能比较，点数大的压过；炸弹可压任意普通牌型。' + (O.mustBeat ? '当前「有牌必出」开启：能压必须压，不能过。' : '当前「有牌必出」关闭：可以选择不要。') + '</p>' +
      '<p><b>当前牌型开关</b>：三带一 ' + (O.triple1 ? '开' : '关') + '、三带二 ' + (O.triple2 ? '开' : '关') + (O.triple2MustPair ? '（必须带对子）' : '') + '、三带二带牌方式见设置；四带一 ' + (O.four1 ? '开' : '关') + '、四带二 ' + (O.four2 ? '开' : '关') + '、四带三 ' + (O.four3 ? '开' : '关') + '；顺子 ' + (O.straight ? ('开（' + O.straightMin + ' 张起，不含 2）') : '关') + '、连对 ' + (O.pairstraight ? ('开（' + O.pairMin + ' 对起）') : '关') + '、三顺 ' + (O.triplestraight ? '开' : '关') + '、飞机带单 ' + (O.plane1 ? '开' : '关') + '、飞机带对 ' + (O.plane2 ? '开' : '关') + '；4 张炸弹 ' + (O.bomb4 ? '开' : '关') + '；三张炸弹：' + (tbs.length ? esc(tbs.join('、')) : '无') + '。</p>' +
      '<p><b>结算</b>：每个输家按「剩余牌数 × 底分 ' + O.base + ' × 倍数」扣分，赢家拿走全部输分。' + (O.bombDouble ? '每个炸弹全局 ×2（当前倍数按 2^炸弹数计算）；' : '炸弹不翻倍；') + (O.allOutDouble ? '一张未出（全关）再 ×2；' : '全关不翻倍；') + (O.oneCardFree ? '剩 1 张不扣分；' : '') + '放走包赔 ' + (O.fangzou ? '开启：下家报单时你出单张不是手中最大单牌，下家凭此走完则由你包赔另一家输分。' : '关闭。') + '</p>' +
      '<p><b>比赛模式</b>：' + (O.matchOn ? ('当前已开启，共 ' + O.matchRounds + ' 局。每局按名次累计积分：第 1 名 +3、第 2 名 +2、第 3 名 +1；每局结束可点「继续下一局」，全部局数打完弹出总积分榜，可「再来一场（重置积分）」。') : '默认关闭；开启后连续多局，按每局名次累计积分（第 1 名 +3、第 2 名 +2、第 3 名 +1），结束显示总积分榜。') + '</p>' +
      '<p><b>操作</b>：点手牌选中，点「出牌」打出；「提示」会在合法出牌里循环切换；电脑会按当前规则自动跟牌 / 领出。</p>' +
      '<p><b>可选项提示</b>：如需限制为「只能三带二」，关闭「启用三带一」并保持「启用三带二」开启即可；「三带二必须带对子」可进一步要求所带两张为一对。</p>' +
      '</div>';
  }
  function pdkSeatHTML(G, seat, cls) {
    var isTurn = G.phase === 'play' && G.turn === seat;
    var nm = G.names[seat] || ('玩家' + (seat + 1));
    var cnt = G.hands[seat] ? G.hands[seat].length : 0;
    var sh = G.shown[seat];
    var act = '';
    if (sh && sh.kind === 'play') {
      act = '<div class="act-play">' + pdkCardsRow(sh.cards) + '<div class="act-type">' + esc(Pdk.playDesc(sh.interp)) + '</div></div>';
    } else if (sh && sh.kind === 'pass') {
      act = '<div class="pass-tag">不要</div>';
    }
    var report = (G.phase === 'play' && cnt === 1 && G.opts.reportAlert) ? '<span class="tag tg-bad">报单</span>' : '';
    return '<div class="seat ' + cls + (isTurn ? ' turn' : '') + '" data-seat="' + seat + '">' +
      '<div class="seat-head"><span class="avatar">' + esc(String(nm).slice(0, 1) || '?') + '</span>' +
      '<div class="seat-meta"><div class="seat-name">' + esc(nm) + (seat === 0 ? ' <span class="tag">你</span>' : '') + '</div>' +
      '<div class="seat-tags">' + report + '<span class="cnt" title="剩余手牌">' + backCard(true) + ' <b>' + cnt + '</b></span></div></div></div>' +
      (act ? '<div class="seat-act">' + act + '</div>' : '') + '</div>';
  }
  function pdkCardsRow(cards) {
    var h = '';
    (cards || []).forEach(function (c) { h += cardHTML(c, { sm: true, noCid: true }); });
    return '<div class="cards-row">' + h + '</div>';
  }
  function pdkInfoHTML(G) {
    var o = G.opts;
    var chips = '<span class="chip">牌库 ' + esc(G.deck) + ' 张（' + G.deckCount + ' 张牌）</span>' +
      '<span class="chip">底分 ' + o.base + '</span><span class="chip">倍数 ×' + (G.mult || 1) + '</span>' +
      '<span class="chip">炸弹 ' + (G.bombCount || 0) + ' 个</span>' +
      '<span class="chip">' + (o.mustBeat ? '有牌必出' : '可过牌') + '</span>' +
      '<span class="chip">' + (o.fangzou ? '放走包赔' : '无放走包赔') + '</span>' +
      (G.match && G.match.on ? '<span class="chip gold-t">' + ic('trophy') + '比赛 第 ' + G.match.round + ' / ' + G.match.total + ' 局</span>' : '');
    return '<div class="dz-info"><div class="ting-banner std"><span class="tb-t">跑得快 · 三人各自为战</span>' +
      '<span class="tb-d">' + esc(Pdk.deckInfo(FIXDECK(G)).desc) + ' · 首局黑桃 3 先出（首手不限）' + (o.everySpade3 ? '，之后每局黑桃 3 先出' : '，之后上局赢家先出') + '</span></div>' +
      '<div class="dz-meta">' + chips + '</div></div>';
  }
  function FIXDECK(G) { return G.opts.deck; }
  function pdkStatusText(G) {
    if (G.phase === 'over') {
      return (G.winner === 0 ? '你赢了' : esc(G.names[G.winner]) + ' 先出完手牌获胜') +
        ' · 倍数 ×' + G.mult + (G.foul ? ' · 放走包赔' : '');
    }
    var s = '轮到 ' + esc(G.names[G.turn]);
    if (G.last) s += ' 出牌 · 需压过 ' + esc(Pdk.playDesc(G.last.interp)) + '（' + esc(G.names[G.last.seat]) + '）';
    else s += ' · 本轮首出（自由出牌）';
    return s;
  }
  function pdkCounterHTML(G) {
    if (App.S.showCounter === false) return '';
    var ct = Pdk.counter(G, 0);
    if (!ct) return '';
    var items = '';
    ct.items.forEach(function (it) {
      items += '<div class="ctr-item' + (it.kind === 'joker' ? ' joker big' : '') + (it.count === 0 ? ' zero' : '') + (ctrHl === it.key ? ' hl' : '') + '" data-ctr="' + it.key + '">' +
        '<span class="ctr-r">' + esc(it.label) + '</span><span class="ctr-n">' + it.count + '</span></div>';
    });
    return '<div class="dz-counter"><div class="ctr-head"><span class="ctr-title">记牌器</span>' +
      '<span class="ctr-sum">其他家还剩 <b>' + ct.total + '</b> 张</span><span class="ctr-tip">不含当前手牌与已出牌</span></div>' +
      '<div class="ctr-grid">' + items + '</div>' +
      (ctrHl ? '<div class="ctr-hl-tip">再点一次取消高亮</div>' : '') + '</div>';
  }
  function pdkHandHTML(G) {
    var cards = Pdk.sortHand(G.hands[0] || []);
    if (App.S.handSort === 'suit') {
      cards = cards.slice().sort(function (a, b) {
        var sa = a.r >= 16 ? 4 : a.s, sb = b.r >= 16 ? 4 : b.s;
        if (sa !== sb) return sa - sb;
        return (b.r - a.r) || (b.s - a.s);
      });
    }
    var h = '';
    cards.forEach(function (c) {
      h += cardHTML(c, { sel: pdkSel.indexOf(c.id) >= 0, hl: !!ctrHl && ctrKeyOfCard(G, c) === ctrHl });
    });
    var sz = App.S.cardSize || 'std';
    var hcls = 'hand' + (sz !== 'std' ? ' size-' + sz : '') + (cards.length > 15 ? ' many' : '') + (cards.length > 19 ? ' xmany' : '') + (cards.length > 24 ? ' xxmany' : '') + (cards.length > 30 ? ' xxxmany' : '');
    return '<div class="' + hcls + '">' + h + '</div>';
  }
  function pdkPlayHistHTML(G) {
    var lines = (G && G.log) || [];
    if (!lines.length) return '';
    var last = lines[lines.length - 1];
    var items = lines.slice(-12).reverse().map(function (t, i) {
      return '<div class="ph-row' + (i === 0 ? ' now' : '') + '">' + esc(t) + '</div>';
    }).join('');
    return '<details class="play-hist"><summary>最近出牌记录 <span class="ph-last">· ' + esc(last) + '</span></summary>' +
      '<div class="ph-list">' + items + '</div></details>';
  }
  function pdkMyZoneHTML(G) {
    var sh = G.shown[0];
    var meAct = '';
    if (sh && sh.kind === 'play') meAct = '<div class="me-act">' + pdkCardsRow(sh.cards) + '<span class="dim">' + esc(Pdk.playDesc(sh.interp)) + '</span></div>';
    else if (sh && sh.kind === 'pass') meAct = '<div class="me-act"><span class="pass-tag">不要</span></div>';
    var sub = '剩 ' + G.hands[0].length + ' 张' + (pdkSel.length ? ' · <b class="gold-t">已选 ' + pdkSel.length + ' 张</b>' : '');
    return '<div class="dz-me"><div class="me-head"><div class="me-title">你的手牌 <span class="dim">（' + esc(G.names[0]) + '）</span></div>' +
      '<div class="me-sub">' + sub + '</div></div>' + meAct + pdkHandHTML(G) + '</div>';
  }
  function pdkActionsHTML(G) {
    if (G.phase === 'over') {
      return '<div class="dz-actions"><div class="act-hint">本局结束' + (G.match && G.match.on ? ' · 比赛 第 ' + G.match.round + '/' + G.match.total + ' 局' : '') + '</div><div class="act-btns">' +
        '<button class="btn primary" data-pdk-act="again">' + (G.match && G.match.on ? (G.match.over ? '再来一场（重置积分）' : '继续下一局') : '再来一局') + '</button>' +
        '<button class="btn ghost" data-nav="more">返回更多模式</button>' +
        '<button class="btn ghost" data-nav="">返回首页</button></div></div>';
    }
    if (G.turn !== 0) {
      return '<div class="dz-actions"><div class="act-hint">电脑「' + esc(G.names[G.turn]) + '」思考中…</div><div class="act-btns"></div></div>';
    }
    var prev = G.last ? G.last.interp : null;
    var chk = pdkSel.length ? Pdk.canPlay(G, 0, pdkSel.slice()) : null;
    var legal = Pdk.legalMoves(G, 0);
    var canPass = !!prev && !(G.opts.mustBeat && legal.length > 0);
    var selInfo = '';
    if (pdkSel.length) {
      if (chk && chk.ok) selInfo = ' · 已选「' + esc(Pdk.playDesc(chk.interp)) + '」';
      else selInfo = ' · <span class="red-t">' + esc(chk ? chk.err : '') + '</span>';
    }
    var hint = prev ? '上家出「' + esc(Pdk.playDesc(prev)) + '」，选牌压过它，或点「不要」' : '本轮首出：选好牌后点「出牌」';
    if (G.opts.reportAlert) {
      var nx = Pdk.nextSeat(G, 0);
      if (G.hands[nx].length === 1) hint += ' · 下家「' + esc(G.names[nx]) + '」报单，出单张请出最大牌' + (G.opts.fangzou ? '（否则放走包赔）' : '');
    }
    if (prev && G.opts.mustBeat && legal.length > 0) hint += ' · 有牌必出，不能过牌';
    return '<div class="dz-actions"><div class="act-hint">' + hint + '<span class="sel-info">' + selInfo + '</span></div>' +
      '<div class="act-btns">' +
        '<button class="btn primary" data-pdk-act="play"' + (chk && chk.ok ? '' : ' disabled') + '>出牌</button>' +
        '<button class="btn ghost" data-pdk-act="hint">提示</button>' +
        (pdkSel.length ? '<button class="btn ghost" data-pdk-act="clear">清空</button>' : '') +
        '<button class="btn" data-pdk-act="pass"' + (canPass ? '' : ' disabled') + '>不要</button>' +
      '</div></div>';
  }
  function viewPdkGame() {
    var G = (typeof Pdk !== 'undefined') ? Pdk.state() : null;
    if (!G) {
      if (typeof Pdk !== 'undefined') G = Pdk.loadActive();
      if (!G) return viewPdkMenu();
    }
    var top = topbar('跑得快', '三人 · ' + Pdk.rulesLabel(G),
      '<button class="btn ghost" data-pdk-act="rules">' + ic('info') + '规则</button>' +
      '<button class="btn ghost" data-pdk-act="pdk-exit">' + ic('arrow-left') + '退出对局</button>', true);
    var rightSeat = Pdk.nextSeat(G, 0), leftSeat = Pdk.nextSeat(G, rightSeat);
    var mid = '<div class="center-col"><div class="bottom-row"><span class="br-label">跑得快</span><span class="dim">先出完手牌者胜 · 无底牌</span></div>' +
      '<div class="dz-status">' + pdkStatusText(G) + '</div></div>';
    var table = '<div class="dz-table n3">' + pdkSeatHTML(G, leftSeat, 'seat-left') + mid + pdkSeatHTML(G, rightSeat, 'seat-right') + '</div>';
    return top + '<div class="dz-wrap">' + pdkInfoHTML(G) + table + pdkCounterHTML(G) + pdkPlayHistHTML(G) + pdkMyZoneHTML(G) + pdkActionsHTML(G) + '</div>';
  }
  function pdkStart(round, matchObj) {
    if (typeof Pdk === 'undefined') return;
    pdkSel = []; pdkHintIdx = -1; pdkOverTs = 0; ctrHl = '';
    if (pdkAiTimer) { clearTimeout(pdkAiTimer); pdkAiTimer = null; }
    closeModal();
    var O = pdkOpt();
    var opts = Object.assign({}, O, { round: round || 1 });
    if (O.matchOn === true) {
      var m = matchObj || { on: true, round: 1, total: Math.max(1, Math.min(99, Math.round(Number(O.matchRounds) || 10))), scores: [0, 0, 0], lastDeltas: [0, 0, 0], history: [], over: false, roundDone: false };
      opts.match = m;
      opts.round = m.round || round || 1;
    }
    Pdk.newGame(opts);
    if (currentView() !== 'pdk') nav('pdk');
    render();
  }
  function pdkMatchNext(G) {
    var m = JSON.parse(JSON.stringify(G.match));
    m.round = Math.min(m.total, (Number(m.round) || 1) + 1);
    m.roundDone = false; m.over = false;
    return m;
  }
  function pdkMatchFresh(G) {
    var m = JSON.parse(JSON.stringify(G.match));
    m.round = 1; m.roundDone = false; m.over = false; m.history = []; m.scores = [0, 0, 0]; m.lastDeltas = [0, 0, 0];
    delete m.lastRank;
    return m;
  }
  function pdkAgainFrom(G) {
    if (!G) { pdkStart(1); return; }
    if (G.match && G.match.on) {
      if (G.match.over) pdkStart(1, pdkMatchFresh(G));
      else pdkStart((G.match.round || 1) + 1, pdkMatchNext(G));
      return;
    }
    pdkStart(G.handNo + 1);
  }
  function pdkResume() {
    var G = Pdk.state() || Pdk.loadActive();
    if (!G) { pdkStart(1); return; }
    pdkSel = []; pdkHintIdx = -1; closeModal();
    if (currentView() !== 'pdk') nav('pdk');
    render();
  }
  function pdkToggleCard(id) {
    var G = Pdk.state();
    if (!G || G.phase !== 'play' || G.turn !== 0) return;
    var ix = pdkSel.indexOf(id);
    if (ix >= 0) pdkSel.splice(ix, 1); else pdkSel.push(id);
    pdkHintIdx = -1;
    beep(500, 0.035, 'sine', 0.02);
    render();
  }
  function pdkDoPlay() {
    var G = Pdk.state();
    if (!G || G.phase !== 'play' || G.turn !== 0) return;
    if (!pdkSel.length) { toast('请先选牌'); return; }
    var r = Pdk.play(G, 0, pdkSel.slice());
    if (!r.ok) { toast(r.err); beep(200, 0.12, 'sawtooth', 0.04); return; }
    pdkSel = []; pdkHintIdx = -1;
    beep(520, 0.06, 'triangle', 0.05);
    render();
  }
  function pdkDoPass() {
    var G = Pdk.state();
    if (!G || G.phase !== 'play' || G.turn !== 0) return;
    var r = Pdk.pass(G, 0);
    if (!r.ok) { toast(r.err); return; }
    pdkSel = []; pdkHintIdx = -1;
    beep(300, 0.06, 'triangle', 0.04);
    render();
  }
  function pdkDoHint() {
    var G = Pdk.state();
    if (!G || G.phase !== 'play' || G.turn !== 0) return;
    var moves = Pdk.legalMoves(G, 0);
    if (!moves.length) { toast(G.last ? '没有能压过上家的牌，只能点「不要」' : '暂无可提示牌型'); return; }
    pdkHintIdx = (pdkHintIdx + 1) % moves.length;
    var m = moves[pdkHintIdx];
    pdkSel = m.cards.map(function (c) { return c.id; });
    beep(560, 0.04, 'triangle', 0.035);
    render();
    toast('提示：' + Pdk.playDesc(m.interp));
  }
  function schedulePdkAI() {
    if (pdkAiTimer) { clearTimeout(pdkAiTimer); pdkAiTimer = null; }
    if (currentView() !== 'pdk' || typeof Pdk === 'undefined') return;
    var G = Pdk.state();
    if (!G || G.phase !== 'play' || G.turn === 0) return;
    var delay = { fast: 300, normal: 600, slow: 950 }[App.S.aiSpeed];
    if (delay === undefined) delay = 600;
    pdkAiTimer = setTimeout(function () {
      pdkAiTimer = null;
      var G2 = Pdk.state();
      if (!G2 || G2.phase !== 'play' || G2.turn === 0 || currentView() !== 'pdk') return;
      Pdk.aiAct(G2, G2.turn);
      render();
    }, delay);
  }
  function pdkAfterRender() {
    var G = (typeof Pdk !== 'undefined') ? Pdk.state() : null;
    if (!G) return;
    if (G.phase === 'over') {
      if (pdkOverTs !== G.ts) {
        pdkOverTs = G.ts;
        if (pdkRecordedTs !== G.ts) {
          pdkRecordedTs = G.ts;
          try { if (window.App && App.recordPdkGame) App.recordPdkGame(G); } catch (e) {}
        }
        playEndSound(G);
        showPdkResultModal(G);
      }
      return;
    }
    schedulePdkAI();
  }
  function pdkMatchBoardHTML(G, compact) {
    if (!G || !G.match || !G.match.on) return '';
    var m = G.match;
    var order = m.scores.map(function (sc, i) { return { i: i, name: G.names[i], sc: sc || 0, last: (m.lastDeltas && m.lastDeltas[i]) || 0 }; });
    order.sort(function (a, b) { return b.sc - a.sc || a.i - b.i; });
    return '<div class="match-board' + (compact ? ' compact' : '') + '">' +
      '<div class="mb-head">' + (compact ? '当前积分' : '比赛积分榜') + ' · 第 ' + m.round + ' / ' + m.total + ' 局' + (m.over ? ' · 已结束' : '') + ' · 名次分 3/2/1</div>' +
      '<div class="mb-list">' + order.map(function (r, k) {
        return '<div class="mb-row' + (k === 0 ? ' lead' : '') + '"><span class="mb-rank">' + (k + 1) + '</span>' +
          '<span class="mb-name">' + esc(r.name) + '</span>' +
          '<span class="mb-last">' + (r.last ? ('+' + r.last) : '—') + '</span>' +
          '<b class="mb-score good-t">' + r.sc + '</b></div>';
      }).join('') + '</div></div>';
  }
  function showPdkShareCard(G) {
    var d = { title: '跑得快 · 战绩卡', sub: '小严23 · 三人跑得快', result: G.winner === 0 ? '第 1 名' : (G.names[G.winner] + ' 第 1 名'), rows: [], foot: '底分 ' + G.opts.base + ' × 倍数 ' + G.mult + ' · 炸弹 ' + G.bombCount + ' 个', date: new Date().toLocaleDateString('zh-CN') };
    var dl = G.deltas || [];
    for (var i = 0; i < 3; i++) d.rows.push({ name: G.names[i], score: (G.hands[i].length ? ('剩 ' + G.hands[i].length + ' 张 · ') : '') + ((dl[i] > 0 ? '+' : '') + (dl[i] || 0) + ' 分') });
    if (G.match && G.match.on && G.match.over) {
      d.result += ' · 比赛总积分第 ' + (G.match.scores[0] >= G.match.scores[1] && G.match.scores[0] >= G.match.scores[2] ? '1' : '2/3') + ' 名';
      d.rows = G.names.map(function (n, ix) { return { name: n, score: (G.match.scores[ix] || 0) + ' 分' }; });
    }
    showShareCard(null, null, d);
  }
  function showPdkResultModal(G) {
    var deltas = G.deltas || [0, 0, 0];
    var isM = G.match && G.match.on;
    var title = isM
      ? (G.match.over ? ic('flag') + '跑得快比赛结束 · 最终积分榜' : ('跑得快比赛 · 第 ' + G.match.round + ' / ' + G.match.total + ' 局结束'))
      : (G.winner === 0 ? ic('trophy') + '跑得快 · 你赢了' : ('跑得快 · ' + esc(G.names[G.winner]) + ' 胜'));
    var rows = '';
    for (var i = 0; i < 3; i++) {
      var rem = G.hands[i].length;
      var d = deltas[i] || 0;
      rows += '<div class="res-row"><span>' + esc(G.names[i]) + (i === G.winner ? ' <span class="tag tg-good">胜</span>' : '') + '</span>' +
        '<span>剩 <b>' + rem + '</b> 张 · 得分 <b class="' + (d >= 0 ? 'good-t' : 'red-t') + '">' + (d > 0 ? '+' : '') + d + '</b></span></div>';
    }
    var foul = G.foul ? ('<div class="muted">放走包赔：' + esc(G.names[G.foul.seat]) + ' 放走下家报单，替 ' + esc(G.names[G.foul.other]) + ' 承担 ' + G.foul.pay + ' 分。</div>') : '';
    var logTail = (G.log || []).slice(-5).map(function (t) { return '<div class="res-log">· ' + esc(t) + '</div>'; }).join('');
    var btns = [];
    if (isM) {
      if (G.match.over) btns.push({ label: '再来一场（重置积分）', cls: 'primary', fn: function () { var cur = Pdk.state(); pdkStart(1, pdkMatchFresh(cur)); } });
      else btns.push({ label: '继续下一局（第 ' + (G.match.round + 1) + '/' + G.match.total + ' 局）', cls: 'primary', fn: function () { var cur = Pdk.state(); pdkStart((cur.match.round || 1) + 1, pdkMatchNext(cur)); } });
      btns.push({ label: '战绩分享卡', cls: '', fn: function () { showPdkShareCard(G); } });
      btns.push({ label: '返回更多模式', cls: '', fn: function () { Pdk.clear(); pdkSel = []; nav('more'); render(); } });
      btns.push({ label: '返回首页', cls: 'ghost', fn: function () { Pdk.clear(); pdkSel = []; nav(''); render(); } });
    } else {
      btns = [
        { label: '再来一局', cls: 'primary', fn: function () { pdkStart(G.handNo + 1); } },
        { label: '战绩分享卡', cls: '', fn: function () { showPdkShareCard(G); } },
        { label: '返回更多模式', cls: '', fn: function () { Pdk.clear(); pdkSel = []; nav('more'); render(); } },
        { label: '返回首页', cls: 'ghost', fn: function () { Pdk.clear(); pdkSel = []; nav(''); render(); } }
      ];
    }
    showModal(title,
      '<div class="res-row"><span>牌库 ' + esc(G.deck) + ' 张 · 底分 ' + G.opts.base + ' × 倍数 <b>' + G.mult + '</b> · 炸弹 ' + G.bombCount + ' 个</span></div>' +
      rows + foul + (isM ? pdkMatchBoardHTML(G, false) : '') + '<div class="res-log-box">' + logTail + '</div>', btns);
  }
  function onPdkSeg(key, val) {
    var O = pdkOpt();
    if (['base'].indexOf(key) >= 0) val = Number(val);
    if (key === 'deck') {
      if (['15', '16', '17'].indexOf(String(val)) < 0) return;
      val = String(val);
    }
    if (key === 'aiLevel' && ['easy', 'normal', 'hard'].indexOf(val) < 0) return;
    if (key === 'straightMin') val = Number(val) === 6 ? 6 : 5;
    if (key === 'pairMin') val = Number(val) === 3 ? 3 : 2;
    if (key === 'tripleRunMin') val = Number(val) === 3 ? 3 : 2;
    O[key] = val;
    App.saveSet();
    beep(560, 0.04, 'triangle', 0.035);
    render();
  }
  function onPdkToggle(key) {
    var O = pdkOpt();
    if (key.indexOf('tb:') === 0) {
      var r = Number(key.slice(3));
      if (!O.tripleBomb) O.tripleBomb = {};
      O.tripleBomb[r] = !O.tripleBomb[r];
    } else {
      O[key] = !(O[key] !== false);
    }
    App.saveSet();
    beep(560, 0.04, 'triangle', 0.035);
    render();
  }
  function onPdkAct(act) {
    if (act === 'start') { pdkStart(1); return; }
    if (act === 'again') { pdkAgainFrom(Pdk.state()); return; }
    if (act === 'resume') { pdkResume(); return; }
    if (act === 'rules') { showModal('跑得快规则', pdkRulesHTML(), [{ label: '知道了', cls: 'primary' }]); return; }
    if (act === 'pdk-reset') {
      showModal('恢复跑得快默认选项？', '<p class="muted">牌库、牌型开关、三张炸弹、出牌与计分选项都会回到默认初始值（不影响斗地主设置与战绩）。</p>',
        [{ label: '恢复默认', cls: 'primary', fn: function () { App.S.pdk = Pdk.normOpts({}); App.saveSet(); render(); toast('已恢复跑得快默认选项'); } }, { label: '取消', cls: 'ghost' }]);
      return;
    }
    if (act === 'pdk-exit') {
      var G2 = Pdk.state();
      if (G2 && G2.phase === 'play') {
        showModal('退出跑得快？', '<p class="muted">退出后当前这局进度会清空；个人选项会保留。</p>',
          [{ label: '退出并返回更多模式', cls: 'danger', fn: function () { if (pdkAiTimer) { clearTimeout(pdkAiTimer); pdkAiTimer = null; } Pdk.clear(); pdkSel = []; nav('more'); render(); } },
           { label: '继续对局', cls: 'ghost' }]);
      } else { Pdk.clear(); pdkSel = []; nav('more'); render(); }
      return;
    }
    if (act === 'play') { pdkDoPlay(); return; }
    if (act === 'pass') { pdkDoPass(); return; }
    if (act === 'hint') { pdkDoHint(); return; }
    if (act === 'clear') { pdkSel = []; pdkHintIdx = -1; render(); return; }
  }

  /* ---------------- 我的设置 ---------------- */
  function viewSettings() {
    var S = App.S, st = App.stats;
    var isTwo = S.count === 2, isFour = S.count === 4, is22 = isFour && S.fourMode === '2v2', isTing = S.rule === 'ting';
    var aiTotal = (st.aiWins || 0) + (st.aiLosses || 0);
    return topbar('我的设置', '所有选项即时保存到本机', '', true) +
      '<div class="wrap narrow">' +

      '<section class="panel"><h2>界面配色 <span class="dim">（6 套低饱和色系 · 点选即时生效）</span></h2>' +
      themeCards() +
      '<div class="hint mt">只改变界面主色与牌桌底色，扑克牌面黑白红不变。选择会记在本机，恢复默认设置会回到暖木琥珀。</div></section>' +

      '<section class="panel"><h2>默认开局参数 <span class="dim">（开始菜单同款，改这里也一样）</span></h2>' +
      '<div class="form-grid">' +
        field('默认模式', '<div class="seg">' + seg('mode', [['ai', '人机对战'], ['hotseat', '同屏作战']], S.mode) + '</div>', '打开开始菜单时预选的模式') +
        field('对战人数', '<div class="seg">' + seg('count', [[2, '2 人'], [3, '3 人'], [4, '4 人']], S.count) + '</div>', isTwo ? '2 人：一人地主对抗一人农民' : (isFour ? '4 人：两副牌 · 1 打 3 或 2 打 2' : '3 人：地主 1 打 2')) +
        (isFour ? field('四人玩法', '<div class="seg">' + seg('fourMode', [['1v3', '1 打 3'], ['2v2', '2 打 2']], S.fourMode) + '</div>', is22 ? '2 打 2：每人 27 张无底牌 · 对家一队 · 随机先手 · 支持标准与听用模式' : '1 打 3：叫分地主 · 25 张 + 8 张底牌') : '') +
        field('规则模式', '<div class="seg">' + seg('rule', [['standard', '标准模式'], ['ting', '听用模式']], S.rule) + '</div>', isTing ? '开赛前随机抽 1 张牌作为听用牌' : '标准斗地主牌型') +
        field('听用牌规则 <span class="dim">（听用模式二级选项）</span>',
          '<div class="seg">' + seg('tingType', [['rank', '点数癞子'], ['single', '单张万能牌'], ['public', '公共听用牌'], ['super', '超级万能牌'], ['tiandi', '天地癞子']], S.tingType, !isTing) + '</div>',
          isTing ? tingHint(S.tingType, S.count) : '先选「听用模式」才生效（已置灰）') +
        field('二人局发牌规则',
          '<div class="seg">' + seg('twoRule', [['simple', '简化版（17+3）'], ['no34', '去 3 和 4']], S.twoRule, !isTwo) + '</div>',
          isTwo ? (S.twoRule === 'no34' ? '去掉全部 3 和 4（剩 46 张）+ 9 张废牌' : '54 张，每人 17 张 + 3 张底牌，其余作废') : '仅 2 人局生效（已置灰）') +
        field('AI 难度', '<div class="seg">' + seg('aiLevel', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手'], ['master', '高手']], S.aiLevel) + '</div>', '影响人机对战时 AI 的水平；高手会记牌算牌与搭档配合') +
        field('AI 记牌与算牌', '<div class="seg">' + seg('aiCount', [[true, '开启'], [false, '关闭']], S.aiCount !== false) + '</div>', '关闭后老手 / 高手不再根据对手剩余张数调整策略，更接近普通水平') +
        field('提示强度', '<div class="seg">' + seg('hintLevel', [['normal', '标准'], ['strong', '进阶']], S.hintLevel || 'normal') + '</div>', '进阶提示会更倾向减少剩余手数并保留炸弹 / 大牌控制') +
      '</div>' + (isTing ? '<div class="ting-panel">' + tingExtraHTML() + '</div>' : '') + ruleOptsHTML() + presetBoxHTML() + '</section>' +

      '<section class="panel"><h2>对局体验</h2>' +
      '<div class="form-grid">' +
        field('手牌牌面大小',
          '<div class="seg">' + seg('cardSize', [['std', '标准'], ['big', '大'], ['xbig', '特大']], S.cardSize || 'std') + '</div>',
          '调整手牌宽度、高度与点数 / 花色字号，适合单手操作或长辈使用（不影响电脑出牌与记牌器）') +
        field('理牌排序',
          '<div class="seg">' + seg('handSort', [['rank', '按点数'], ['suit', '按花色']], S.handSort || 'rank') + '</div>',
          '按点数：从大到小排列；按花色：同花色归在一起再按点数排列。万能牌 / 听用牌始终排在手牌最左边') +
      '</div>' +
      switchRow('showCounter', '显示记牌器', '牌桌下方显示记牌器：按当前看牌视角只统计除自己手牌以外的牌（已打出的不计）；点记牌器某个点数可高亮手牌中的同点数牌', S.showCounter !== false) +
      switchRow('counterKeyOnly', '记牌器只看关键牌', '默认关闭；开启后只显示王、2、A、K 与超级万能牌，减少小点数干扰', S.counterKeyOnly === true) +
      switchRow('counterProb', '记牌器成炸概率估算', '按剩余未见牌与对手平均手牌估算「至少一家可能成炸」的概率，仅供参考', S.counterProb !== false) +
      switchRow('quickChat', '联机快捷短语与表情', '联机对局中显示「快捷短语 / 表情」按钮，观战队友也可以发送；关闭后隐藏按钮', S.quickChat !== false) +
      switchRow('sound', '音效', '叫地主 / 出牌 / 不要 提示音与胜负小旋律', S.sound) +
      '<div class="switch-row"><div><div class="sr-t">AI 思考节奏</div><div class="sr-d">电脑玩家出牌前的停顿：快约 0.3 秒 / 中约 0.6 秒 / 慢约 1 秒</div></div>' +
      '<div class="seg">' + seg('aiSpeed', [['fast', '快'], ['normal', '中'], ['slow', '慢']], S.aiSpeed) + '</div></div>' +
      '</section>' +

      '<section class="panel"><h2>数据 <span class="dim">（仅存在本机浏览器）</span></h2>' +
      '<div class="stat-grid">' +
      stat(fmt(st.games), '对局总数') + stat(fmt(st.aiWins), '人机胜') + stat(fmt(st.aiLosses), '人机负') +
      stat(fmt(st.hotGames || 0), '同屏对局') + stat('×' + (st.bestMult || 1), '最高倍数') +
      stat(aiTotal ? Math.round(st.aiWins / aiTotal * 100) + '%' : '—', '人机胜率') +
      '</div>' +
      '<div class="row wrap mt">' +
      '<button class="btn danger" data-act="clear-stats">清空战绩</button>' +
      '<button class="btn" data-act="reset-settings">恢复默认设置</button>' +
      '<button class="btn ghost" data-act="export-stats">导出战绩（复制）</button>' +
      '<button class="btn ghost" data-nav="career">' + ic('trophy') + '生涯统计与成就</button>' +
      '</div></section>' +

      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 生涯统计与成就 ---------------- */
  function viewCareer() {
    var st = App.stats || {};
    var modeNames = {
      ai2: '2 人斗地主', ai3: '3 人斗地主', four13: '4 人 1 打 3', four22: '4 人 2 打 2',
      match22: '2V2 比赛', match3p: '3 人比赛', arena: '三人擂台', hotseat: '同屏作战',
      online: '联机对战', endgame: '残局挑战', pdk: '跑得快'
    };
    var byMode = st.byMode || {};
    var modeRows = Object.keys(modeNames).map(function (k) {
      var b = byMode[k] || { games: 0, wins: 0 };
      if (!b.games) return '';
      var rate = b.games ? Math.round((b.wins || 0) / b.games * 100) + '%' : '—';
      return '<div class="career-mode-row"><span>' + modeNames[k] + '</span><b>' + b.games + ' 局</b><span class="dim">胜 ' + (b.wins || 0) + ' · ' + rate + '</span></div>';
    }).join('') || '<div class="hist-empty">还没有对局记录，先去打一局吧。</div>';
    var mh = st.multHist || {}, maxH = 1;
    Object.keys(mh).forEach(function (k) { maxH = Math.max(maxH, mh[k] || 0); });
    var buckets = ['1', '2', '3-4', '5-8', '9-16', '17+'];
    var multRows = buckets.map(function (k) {
      var n = mh[k] || 0;
      return '<div class="mh-row"><span class="mh-k">×' + k + '</span><span class="mh-bar"><i style="width:' + Math.round(n / maxH * 100) + '%"></i></span><span class="mh-n">' + n + '</span></div>';
    }).join('');
    var hist = (st.history || []).slice(-30);
    var trend = hist.length ? hist.map(function (h) {
      var cls = h.win ? 'win' : 'loss';
      return '<span class="trend-dot ' + cls + '" title="' + esc((modeNames[h.mode] || h.mode) + ' · ' + (h.win ? '胜' : '负')) + '"></span>';
    }).join('') : '<span class="dim">暂无记录</span>';
    var unlocked = st.achievements || {};
    var achHtml = App.ACHIEVEMENTS.map(function (a) {
      var ts = unlocked[a.id];
      var date = ts ? new Date(ts).toLocaleDateString('zh-CN') : '';
      return '<div class="ach-card' + (ts ? ' on' : '') + '"><div class="ach-t">' + esc(a.title) + '</div>' +
        '<div class="ach-d">' + esc(a.desc) + '</div>' +
        '<div class="ach-s">' + (ts ? ('已解锁 · ' + date) : '未解锁') + '</div></div>';
    }).join('');
    var totalPdk = st.pdkGames || 0;
    return topbar('生涯统计与成就', '本地记录 · 各模式场次 / 倍数分布 / 连胜趋势 / 成就', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>总览</h2>' +
      '<div class="stat-grid">' +
        stat(fmt((st.games || 0) + totalPdk), '总对局（含跑得快）') +
        stat(fmt(st.games || 0), '斗地主场次') +
        stat(fmt(totalPdk), '跑得快场次') +
        stat(fmt(st.maxStreak || 0), '最高连胜') +
        stat(fmt(st.streak || 0), '当前连胜') +
        stat(Object.keys(unlocked).length + '/' + App.ACHIEVEMENTS.length, '成就') +
      '</div></section>' +
      '<section class="panel"><h2>各模式战绩</h2><div class="career-mode-list">' + modeRows + '</div></section>' +
      '<section class="panel"><h2>倍数分布</h2><div class="mh-list">' + multRows + '</div>' +
      '<div class="fhint">按每局最终倍数归档（含春天 / 反春 / 炸弹等）；斗地主与跑得快共用统计。</div></section>' +
      '<section class="panel"><h2>最近胜负趋势 <span class="dim">（最近 ' + hist.length + ' 局 · 绿色胜 / 红色负）</span></h2>' +
      '<div class="trend-row">' + trend + '</div></section>' +
      '<section class="panel"><h2>成就 <span class="dim">（' + Object.keys(unlocked).length + ' / ' + App.ACHIEVEMENTS.length + '）</span></h2>' +
      '<div class="ach-grid">' + achHtml + '</div>' +
      '<div class="row wrap mt"><button class="btn ghost" data-nav="settings">返回设置</button><button class="btn ghost" data-nav="">返回首页</button></div></section>' +
      '<footer class="foot"><a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 关于 ---------------- */
  var CHANGELOG = [
    {
      v: 'Beta V1.2.9.2', date: '2027-01-03', cur: true, items: [
        '新增「残局工坊」：可自定义双方手牌、电脑难度、目标手数与是否加入每日残局池，支持保存、编辑、删除以及分享码导入导出',
        '复盘升级为逐手评分：对叫分、出牌与炸弹使用给出综合评分、分项评分和每手建议，支持导出文字复盘、下载 .txt 与 DZRP1. 分享码',
        '联机对战新增「观战席」：最多 2 位观众只读观战、不占玩家座位，房主可设置观战视角为「明牌手牌」或「仅看已出牌」，观众可发送快捷短语与表情，房主可移出观众',
        '新增「生涯统计与成就」：展示各模式战绩、连胜与最高连胜、倍数分布、最近对局趋势、残局三星、跑得快记录，以及 15 项可解锁成就',
        '联机房间管理增强：房主可在房间大厅交换已入座玩家的座位（积分随座位交换、双方需重新准备）；房主在大厅离开时自动把房主顺位转让给下一位玩家，也可选择直接解散房间',
        '新增跑得快三人联机：支持房间码与分享链接、改名、准备、牌库与比赛局数设置、断线重连、超时与离线 AI 托管、多局累计积分',
        '记牌器进阶：新增只看关键牌、成炸概率估算及对应开关',
        '单机 AI 增强：新增「高手」难度、AI 记牌与算牌开关、提示强度「标准 / 进阶」，并增强搭档配合与对手报单时的压制策略',
        '新增战绩分享卡：斗地主各模式、残局、擂台赛、比赛、跑得快结算均可生成战绩图片并下载',
        '玩法说明与界面细节同步补充，新增功能补充样式与回归测试'
      ]
    },
    {
      v: 'Beta V1.2.3.6', date: '2027-01-01', cur: false, items: [
        '残局挑战新增「每日残局挑战」：按日期每天固定一题，显示今日星级、连续挑战天数与最高连击；当天可重试刷新成绩',
        '记牌器支持点选高亮：点击任意记牌器点数会高亮手牌中同点数的牌，再点一次取消；记牌器下方新增「最近出牌记录」折叠列表（倒序显示最近 12 条）',
        '新增「规则预设方案」：可把当前规则模式、听用牌规则、二人发牌与牌型开关保存为最多 8 个方案并一键套用；联机房间设置中房主也可一键套用并同步全员，显示当前方案名',
        '手牌显示优化：牌面字号提供标准 / 大 / 特大三档；理牌排序可选按点数或按花色分组；支持长按手牌弹出放大预览看牌',
        '新增三人擂台赛（人机 / 同屏）：4 人轮换 3 人上场 1 人候场，胜方留场守擂、败方下场候场者补位，记录连胜、最高连胜、守擂次数与胜局；人机候场可点「跳过本局」',
        '跑得快新增「比赛模式」（默认关闭）：可选 5 / 10 / 15 / 20 局或自定义 1～99 局，每局按名次累计积分（第 1 名 +3、第 2 名 +2、第 3 名 +1），终局显示总积分榜并可再来一场重置积分',
        '联机对战新增快捷短语与表情：对局界面与房间内均可一键发送，房主校验后广播全员，带白名单与发送节流；可在「我的设置」关闭（关闭后隐藏按钮，其他玩家仍可发送）',
        '界面细节优化：统一现代无衬线字体与等宽数字，间距按 8px 栅格整理、收敛卡片与按钮圆角，清理界面装饰性 Emoji 与感叹号并改用 1.5px 单色线性图标，弱化多余描边与发光，补充键盘焦点样式',
        '版本号与目录徽标更新为 Beta V1.2.3.6'
      ]
    },
    {
      v: 'Beta V1.0.2.4', date: '2027-01-01', cur: false, items: [
        '三人模式新增可选「比赛模式」（默认关闭）：开启后可按多局累计积分，赛制可选「标准 3 人个人赛」或「2V2 红蓝搭档赛」',
        '标准 3 人个人赛：三人各自计分，每局结束显示本局得分与当前累计积分，全部局数结束后弹出个人总积分榜',
        '2V2 红蓝搭档赛：4 名选手红蓝各 2 人，每局抽签决定一队占 1、3 号位，另一队 1 人坐 2 号位、1 人观战看队友手牌；叫分顺序 1→2→3 号位，最高分当地主（1 或 3 号位叫到地主时队友下场观战、对方观战者顶上农民位）',
        '2V2 计分采用叫分加法：以叫分为底分，每个炸弹 / 王炸 / 春天 / 反春各加 1 份叫分，农民不双倍、不翻倍；按红蓝双方队伍计分，支持标准与听用全部模式',
        '比赛局数提供 5 / 10 / 15 / 20 局预设，也可自定义 1～99 局；单局结束可选择继续下一局并保留积分，终局显示最终积分榜与「再来一场（重置积分）」',
        '比赛模式适配人机对战、同屏作战与联机对战：联机房间由房主设置赛制、局数、红蓝方并同步全员，观战者只读观看队友手牌，继续下一局保留积分，玩家退出或房主结束时显示积分榜；进行中禁止修改比赛设置',
        '人机 2V2 固定玩家为红方并坐 1 号位，电脑队友不抢叫地主；观战位队伍标签、对局人数显示与比赛面板配色同步优化',
        '版本号与目录徽标更新为 Beta V1.0.2.4'
      ]
    },
    {
      v: 'Beta V1.0.1.3', date: '2027-01-01', cur: false, items: [
        '顶栏改版：整块顶栏作为纵向渐变柔光玻璃，越靠近顶部模糊越强越厚、越靠近底部越透越清楚；取消底边线与阴影硬边，并向页面顶部自然延伸无缝衔接',
        '顶栏「我的设置 / 关于」按钮改为更清晰突出的圆角玻璃胶囊，保持高对比文字与明确描边；手机端标题与按钮保持同一行，副标题超长自动省略不溢出',
        '跑得快「3 张同点数炸弹」选项精简：主面板只直接列出「3 张 K 算炸弹」与「3 张 A 算炸弹」，其余点数收进「其他点数的三张炸弹（3～Q、2）」折叠项',
        '版本号与目录徽标更新为 Beta V1.0.1.3'
      ]
    },
    {
      v: 'Beta V1.0.1.1', date: '2027-01-01', cur: false, items: [
        '新增「征战」板块与「更多模式」入口（开始菜单选择模式下方）：用于提供除斗地主以外的其他玩法，目前开放三人「跑得快」AI 对战（联机暂未开放）',
        '三人跑得快：无地主各自为战，先出完手牌者胜；首局黑桃 3 持有者先出（首手不限），之后默认上局赢家先出',
        '牌库提供 3 种可选：16 张经典（48 张）、15 张（45 张）、17 张扩展（51 张，在 16 张基础上加回 ♠A、♣2、大王）',
        '跑得快提供大量规则开关：三带一 / 三带二 / 三带二必须带对子 / 裸三张 / 最后一手放宽、四带一 / 二 / 三、顺子（5 或 6 张起，不含 2）、连对（2 或 3 对起）、三顺、飞机带单 / 带对、4 张炸弹、3 张同点数炸弹按点数逐个开关（如 3 张 J、3 张 K、3 张 A）',
        '跑得快出牌与计分：有牌必出、放走包赔（下家报单时出单张不是最大牌，下家凭此走完则由放走者承担另一家输分）、报单提醒、底分 1/2/5、炸弹全局翻倍、全关翻倍、剩 1 张不扣分',
        '跑得快牌桌支持选择 AI 难度（轻松 / 普通 / 老手）、提示循环、清空、不要、记牌器、对局保存恢复与再来一局；规则说明与当前选项可在设置页展开查看',
        '版本号与目录徽标更新为 Beta V1.0.1.1'
      ]
    },
    {
      v: 'Beta V1.0.0.7', date: '2026-12-31', cur: false, items: [
        '修复双人联机「集齐两人有时无法开始」：访客刷新 / 重连后，准备与心跳消息不再因旧连接编号被房主忽略；token 校验通过后自动更新连接并同步开局状态，房主端会立即刷新可开始状态',
        '点数癞子 / 天地癞子新增「启用 5 张及以上炸弹」开关（默认开启）：含癞子的 5 张及以上同点数牌可组成炸弹，5 张软炸可以压过 4 张硬炸（例如 3 张真牌 + 2 张癞子）；关闭后只允许 4 张炸弹，4 人两副牌的 4～8 张炸弹规则不变',
        '联机房间设置同步新增「启用 5 张及以上炸弹」选项，仅房主可修改并同步所有玩家对下一局生效',
        '规则说明、关于页与版本号更新为 Beta V1.0.0.7'
      ]
    },
    {
      v: 'Beta V1.0.0.0', date: '2026-12-31', cur: false, items: [
        '新增「天地癞子」听用牌规则：开局随机抽 1 个点数（3～2，不含王）作为第一个癞子，叫地主结束、正式出牌前再抽 1 个不同点数作为第二个癞子（2 打 2 开局一次抽好两个不同点数）；两个点数的所有牌都是万能牌',
        '听用牌「公共听用牌」重做：不再额外多 1 张牌，改为随机抽中 3～2 中一张具体牌（含数字牌与人头牌、不含王）作为公共听用牌；新增子选项「抽中的具体 1 张（默认）」或「同花色同点数都是听用牌」（4 人两副牌时 2 张）',
        '点数癞子 / 天地癞子新增「启用硬 / 软炸区分」开关（默认开启）：癞子参与的炸弹为软炸，4 张软炸无论点数都打不过 4 张硬炸（4 张真牌、不参与癞子），5 张软炸可以压过 4 张硬炸；关闭后不分软硬炸；纯癞子炸弹、重炸、王炸等级不变',
        '2 打 2 开放全部听用模式（点数癞子 / 单张万能牌 / 公共听用牌 / 超级万能牌 / 天地癞子）；超级万能牌模式仍组 109 张，4 人先各发 27 张并确保超级万能牌一定发到某位玩家手里，剩余 1 张普通牌作废',
        '所有癞子牌（点数 / 天地 / 公共 / 单张 / 超级）默认排在手牌最左边；记牌器按新规则同步（公共听用牌不再单列「听用」项，超级万能牌仍单列「超级」项）',
        '四人联机全开放：联机房间支持 2 / 3 / 4 人，4 人可选四人 1 打 3 或 2 打 2，标准与全部听用模式、四人规则开关（三带一 / 三带对 / 四带二 / 飞机带单 / 飞机带对 / 双王炸 / 三王炸 / 必叫分）、硬软炸与公共听用牌子选项都由房主设置并同步所有玩家；四人对局沿用联机积分制（1 打 3 地主 3 份 / 农民各 1 份；2 打 2 队伍 ±stake）、超时托管、断线重连、继续下一局与积分榜',
        '规则说明、关于页与版本号更新为 Beta V1.0.0.0'
      ]
    },
    {
      v: 'V0.6.5', date: '2026-12-30', cur: false, items: [
        '左上角「A 王」图标现在可点击：任意页面点它都会回到斗地主自己的默认首页（开始菜单），不会跳到小游戏合集目录；对局进行中会先确认是否退出，避免误触清空进度',
        '柔光玻璃样式扩展到更多界面：主面板、弹窗、模式卡片、配色卡、记牌器、手牌区、操作栏、牌桌座位条、联机房间 / 积分榜 / 复盘条目与提示条都换成半透明磨砂 + 顶部柔光高光，背景加入很淡的主题色柔光；文字区域保持高不透明度，6 套配色自动适配，旧浏览器自动回退为不透明底色'
      ]
    },
    {
      v: 'V0.6.4', date: '2026-12-30', cur: false, items: [
        '联机积分榜升级：房主可一键「重置积分」（当前累计积分与最近积分榜清零，历史对局记录保留）；房间内新增「历史对局记录」，记录每局时间、胜负方、底分倍数、是否春天/反春、每位玩家本局得分与累计积分',
        '联机房间管理（房主专属）：大厅可「移出」玩家（被移出者回到联机入口、座位与积分回收），也可把「房主」转让给其他玩家（双方角色、连接凭证、房间设置、积分和历史记录同步切换）',
        '手机端布局优化：手机横屏时牌桌与记牌器 / 手牌并排分栏、操作栏独占底部，牌桌更宽敞；手牌 16 张以上自动使用紧凑单行（可横向滚动、不再折成两行），滑动选牌手势保持可用',
        '新增「残局挑战」模式：开始菜单独立入口，内置 6 个固定手牌的 2 人残局关卡，目标用最少出手次数先走完手牌；结算给出 1～3 星评级与用时并保存每关最佳成绩，可失败重试 / 下一关',
        '新增「对局复盘 / 回放」：人机、同屏、残局与联机（结算后）均可在结算弹窗进入复盘，逐步回看每一手（叫地主 / 出牌 / 不要 / 自动播放），查看各家当时手牌、最终手牌与关键倍数变化',
        '提示升级：连续点「提示」可在多个可行牌型之间循环切换（首选相对最优，炸弹 / 王炸排在后面），并标注当前候选序号与这手牌消耗的关键牌（王炸 / 炸弹 / 大王 / 小王 / 2 / A / 万能牌）'
      ]
    },
    {
      v: 'V0.5.3', date: '2026-12-30', cur: false, items: [
        '底部操作栏调整：「出牌」固定在最左，「不要」固定在最右，「提示」与选中牌后才出现的「清空」居中排列',
        '滑动选牌支持反向取消：按住一张已选中的手牌横向划过，划过的牌会被放下（取消选中），不会重新智能补牌；从空选或未选中的牌开始滑仍是连续选中并按需智能补齐牌型',
        '联机房间新增「分享房间」：生成加入链接（?join=房间码），好友点开链接直接进入已创建的房间；分享弹窗提供系统分享与复制加入链接',
        '联机房间内支持改名：「我的名字」输入新名字并确认（房主 / 玩家都可改，房间大厅生效，对局中暂不可改），改名后所有玩家同步刷新',
        '联机对战新增积分制：每位玩家默认 0 分，每局按「底分 × 倍数」增减（3 人局地主输赢为农民的 2 倍，零和）；结算弹窗显示本局得分与累计积分；全员继续比赛沿用并累加积分；房主主动结束比赛或有玩家退出比赛时，所有相关玩家看到积分榜（含主动离开的玩家在自己页面上的积分榜）'
      ]
    },
    {
      v: 'V0.5.1', date: '2026-12-30', cur: false, items: [
        '新增「联机对战」模式（开始菜单独立入口）：创建房间生成 6 位房间码并复制分享，好友凭房间码 + 昵称加入，支持 2 人 / 3 人完整联机对局',
        '纯静态页 + 公共 MQTT 信令（wss://broker.emqx.io:8084/mqtt，主题 xy23dizhu/<房间码>/…）：房主浏览器运行权威判定，其他玩家只上送「叫地主 / 出牌 / 不要」意图，由房主校验后广播公共事件；传输层独立封装为 Net 模块，以后可整体替换服务器',
        '安全与隐私：消息体 AES-GCM 256 加密（密钥由房间码 / 座位 token 派生），公共服务器上只有密文；手牌只单独下发给本人，不广播；每个座位独立随机 token（本地保存用于刷新 / 断线重连），同一 token 新连接会替换旧连接；伪造 / 非法 / 过期指令一律忽略并回发权威状态；房间已满或已开局时拒绝新玩家',
        '断线重连：掉线或刷新后自动凭座位 token 回到原座位，并拉取完整状态快照（手牌、轮到谁、已出的牌、倍数、倒计时剩余）',
        '超时与托管（房主设置）：超时时长默认 30 秒可调（15/30/45/60 秒）；超时后可选 AI 托管代打（难度取房间设置）或自动过牌 / 自动不叫，两者都关则一直等待；玩家掉线后是否由 AI 接管也可开关',
        '房间设置由房主独占：人数（2/3）、标准 / 听用（含听用子类型）、二人规则、三带对、四带二、必叫地主、AI 难度、超时 AI / 自动过牌 / 超时时长 / 断线 AI；非房主只能查看；对局中修改只对下一局生效，并同步刷新所有玩家界面',
        '结算流程：所有玩家同时弹出「继续 / 离开」+ 各自状态 + 30 秒倒计时（到期未选视为离开，房主未选则解散）；全员继续则沿用当前全部设置、座位与凭证直接开下一局；有人离开则回收座位；房主点离开或解散 / 长时间失联时房间自动解散并通知所有人',
        '联机模式同样支持「记牌器」（按自己的视角统计其他家的牌）、滑动选牌与全部规则选项'
      ]
    },
    {
      v: 'V0.3.7', date: '2026-12-30', cur: false, items: [
        '万能牌排序：万能牌 / 听用牌 / 超级万能牌统一排在手牌最左边，其余手牌按点数从大到小',
        '同屏视角修正：同屏作战轮到谁看牌，牌桌上就只显示另外两家（不再重复出现正在看牌的人，底牌上方只留其他玩家）；记牌器同步按当前视角统计，只显示除当前手牌以外的牌（其他家手牌 + 未亮底牌）',
        '记牌器加开关：开始菜单「辅助显示」与 我的设置 → 对局体验 里可以开关记牌器（默认开启）',
        '滑动选牌：手机手指横向划过 / 电脑鼠标按住拖动，可连续选中划过的牌；松手时若还不是合法牌型，自动补成包含已划中牌的最小可出牌型（最多补 2 张，如顺子、三带一、三带对），一步选中；单击仍为逐张点选'
      ]
    },
    {
      v: 'V0.3.3', date: '2026-12-30', cur: false, items: [
        '新增「记牌器」：牌桌下方实时显示场上还剩的牌，按点数 3～2、小王、大王逐项列出剩余张数并显示合计（已打出的牌不计）；剩余 0 张的牌自动变灰；公共听用牌 / 超级万能牌单独列为「听用 / 超级」一项；二人局的作废牌不计入',
        '新增 3 个规则选项（所有模式通用，默认全部开启，可在开始菜单 / 我的设置里关闭）：① 启用三带对（三带二）；② 启用四带二（含四带两对）；③ 王炸或四个二必叫地主（万能牌都算一张 2，超级万能牌还可算一张王；满足时叫地主阶段不能选「不叫」，AI 同样遵守）',
        '玩法说明里补充记牌器与规则选项说明'
      ]
    },
    {
      v: 'V0.3.2', date: '2026-12-30', cur: false, items: [
        '听用模式新增二级选项「超级万能牌」：额外多 1 张超级万能牌混进牌堆（总牌数 55 张，底牌 4 张）；它既是万能牌（可代替除大小王外任意牌），还能当作大王 / 小王，与单张王组成 2 张王炸、与大小王组成 3 张王炸；AI 也会识别和打出这种王炸',
        '手机版牌桌重排放大：窄屏下两个对手座位并排占一行、底牌与状态整行显示在下方，底牌缩小不再挤占牌桌；座位名字、字数、状态文字与牌桌留白整体放大，牌桌一眼看清'
      ]
    },
    {
      v: 'V0.2.2', date: '2026-12-30', cur: false, items: [
        '新增「斗地主」小游戏（小游戏合集进入）：人机对战（2 人 / 3 人 · 三档 AI 难度）与同屏作战（2 人 / 3 人）',
        '标准斗地主模型：叫地主 / 抢地主（抢一次倍数 ×2）、底牌、顺子 / 连对 / 飞机 / 四带二 / 炸弹 / 王炸、炸弹翻倍、春天与反春结算',
        '同屏作战：先提交名字 → 发牌后不亮牌，进入隐藏过渡页（屏幕上方提示「下一轮的牌由谁看」、下方「我已就位」）→ 就位后只亮当前玩家手牌 → 叫地主 / 出牌 / 不要 → 出完一手立刻回到隐藏过渡，提示下一位由谁看牌',
        '规则模式可选「标准模式」与「听用模式」（开赛前随机抽 1 张牌作为听用牌）；听用模式下设二级选项：点数癞子（默认，该点数 4 张都是万能牌）/ 单张万能牌 / 公共听用牌（额外 1 张听用牌、底牌 4 张）',
        '听用牌规则：可代替除大小王外任意牌，单出只按自身牌面算；炸弹大小 重炸 ＞ 纯癞子炸弹 ＞ 王炸 ＞ 硬炸弹 ＞ 软炸弹',
        '二人局发牌规则可选：简化版（默认，每人 17 张 + 3 张底牌）与 去 3 和 4（另 9 张废牌）',
        '「我的设置」：6 套界面配色、默认开局参数（模式 / 人数 / 规则 / 听用牌 / 二人规则 / AI 难度）、音效、AI 思考节奏、战绩与数据管理',
        '「关于」：作者与联系方式、玩法牌型说明、更新日志',
        '顶栏为柔光玻璃样式（半透明 + 背景模糊 + 顶部柔光高光），玻璃里的按钮同为磨砂质感',
        '对局自动存档（刷新后可「继续对局」，同屏局恢复后统一回到隐藏过渡页，不泄露手牌）；出牌「提示」按钮；对局日志'
      ]
    }
  ];
  function viewAbout() {
    var log = CHANGELOG.map(function (e) {
      return '<div class="logentry' + (e.cur ? ' cur' : '') + '">' +
        '<div class="logver"><span class="ver">' + e.v + '</span>' + (e.cur ? '<span class="badge">当前</span>' : '') +
        '<span class="dim">' + e.date + '</span></div>' +
        '<ul>' + e.items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    }).join('');
    return topbar('关于', '斗地主 · 更新日志', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>关于</h2>' +
      '<p class="muted">一个斗地主网页：可以单机挑战三档 AI（2 人 / 3 人 / 4 人）、同屏轮流作战（2 人 / 3 人 / 4 人，同一块屏幕交接设备看牌），也可以和好友联机对战（2 人 / 3 人 / 4 人，含四人 1 打 3、2 打 2 与全部听用模式，房间码 + 加密信令，房主设备权威判定），还可以挑战内置残局关卡并回放每局复盘。' +
      '支持标准模式与听用模式（万能听用牌），二人局可选简化版或「去 3 和 4」；三人模式可选比赛模式（标准 3 人个人赛或 2V2 红蓝搭档赛，多局累计积分）与三人擂台赛（4 人轮换守擂）；四人支持 1 打 3（叫分地主，标准 / 全部听用模式）与 2 打 2 标准（对家一队、每人 27 张无底牌、随机先手）；残局含每日挑战与残局工坊，支持规则预设、牌面字号三档、按花色理牌、长按看牌、记牌器高亮 / 关键牌 / 成炸概率估算与最近出牌记录；复盘支持逐手评分与导出；联机支持快捷短语、表情、观战席与房间管理；新增生涯统计与 15 项成就、战绩分享卡；征战 · 跑得快支持多局积分比赛与三人联机。单机数据只存浏览器，联机手牌端到端加密、只发给本人。界面采用柔光玻璃风格，可切换 6 套低饱和配色。</p>' +
      '<div class="row wrap mt" style="gap:16px">' +
      '<span class="hint">版本 <b class="gold-t">Beta V1.2.9.2</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：单机 AI / 同屏作战 / 联机对战 / 残局挑战 / 征战 · 跑得快</span>' +
      '</div></section>' +
      '<section class="panel"><h2>玩法与牌型</h2><details class="rules"><summary>展开查看：牌型大小 / 听用牌 / 同屏流程</summary>' + rulesHTML() + '</details></section>' +
      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +
      '<section class="panel"><h2>更新日志</h2><div class="log">' + log + '</div></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }

  /* ---------------- 流程 ---------------- */
  function gameOpts(G) {
    var op = G.opts || {};
    var m = G.match ? JSON.parse(JSON.stringify(G.match)) : null;
    var ar = (G.arena && G.arena.on) ? JSON.parse(JSON.stringify(G.arena)) : null;
    var hsNames = null;
    if (G.mode === 'hotseat') {
      hsNames = (m && m.format === '2v2' && m.players) ? m.players.map(function (p) { return p.name; })
        : (ar && ar.players ? ar.players.map(function (p) { return p.name; }) : G.names.slice(0, G.count));
    }
    var opts = {
      mode: G.mode, count: G.count, fourMode: G.fourMode, rule: G.rule, tingType: G.tingType, twoRule: G.twoRule,
      aiLevel: G.aiLevel, names: hsNames, match: m, arena: ar,
      seatPlayerInit: G.seatPlayer ? G.seatPlayer.slice() : null, benchInit: G.benchPlayer,
      triple1: op.triple1, triple2: op.triple2, four2: op.four2,
      plane1: op.plane1, plane2: op.plane2, joker2: op.joker2, joker3: op.joker3,
      forceCall: op.forceCall, softBomb: op.softBomb, fiveBomb: op.fiveBomb,
      aiCount: G.aiCount !== false, hintLevel: G.hintLevel || 'normal',
      publicMode: (G.ting && G.ting.publicMode) || 'card'
    };
    return opts;
  }
  function nextMatchRoundOpts(G) {
    var m = JSON.parse(JSON.stringify(G.match));
    m.round = Math.min(m.total, (Number(m.round) || 1) + 1);
    m.roundDone = false; m.over = false;
    var names = m.players ? m.players.map(function (p) { return p.name; }) : null;
    var op = G.opts || {};
    return {
      mode: G.mode, count: 3, fourMode: '', rule: G.rule, tingType: G.tingType, twoRule: G.twoRule,
      aiLevel: G.aiLevel, names: names, match: m,
      triple1: op.triple1, triple2: op.triple2, four2: op.four2,
      plane1: op.plane1, plane2: op.plane2, joker2: op.joker2, joker3: op.joker3,
      forceCall: op.forceCall, softBomb: op.softBomb, fiveBomb: op.fiveBomb,
      aiCount: G.aiCount !== false, hintLevel: G.hintLevel || 'normal',
      publicMode: (G.ting && G.ting.publicMode) || 'card'
    };
  }
  function freshMatchOpts(G) {
    var m = JSON.parse(JSON.stringify(G.match));
    m.round = 1; m.roundDone = false; m.over = false; m.history = [];
    m.scores = m.scores.map(function () { return 0; });
    m.lastDeltas = m.lastDeltas.map(function () { return 0; });
    var names = m.players ? m.players.map(function (p) { return p.name; }) : null;
    var op = G.opts || {};
    return {
      mode: G.mode, count: 3, fourMode: '', rule: G.rule, tingType: G.tingType, twoRule: G.twoRule,
      aiLevel: G.aiLevel, names: names, match: m,
      triple1: op.triple1, triple2: op.triple2, four2: op.four2,
      plane1: op.plane1, plane2: op.plane2, joker2: op.joker2, joker3: op.joker3,
      forceCall: op.forceCall, softBomb: op.softBomb, fiveBomb: op.fiveBomb,
      aiCount: G.aiCount !== false, hintLevel: G.hintLevel || 'normal',
      publicMode: (G.ting && G.ting.publicMode) || 'card'
    };
  }
  function ruleOptsFromS() {
    var S = App.S;
    var extra = { softBomb: S.tingSoftBomb !== false, fiveBomb: S.tingFiveBomb !== false, publicMode: S.tingPublicMode === 'same' ? 'same' : 'card' };
    if (S.count === 4) {
      return Object.assign({
        triple1: S.opt4Triple1 === true,
        triple2: S.opt4Triple2 !== false,
        four2: S.opt4Four2 === true,
        plane1: S.opt4Plane1 === true,
        plane2: S.opt4Plane2 !== false,
        joker2: S.opt4Joker2 === true,
        joker3: S.opt4Joker3 === true,
        forceCall: S.optForceCall !== false
      }, extra);
    }
    return Object.assign({ triple2: S.optTriple2 !== false, four2: S.optFour2 !== false, forceCall: S.optForceCall !== false }, extra);
  }
  var PRESET_KEYS = ['rule', 'tingType', 'tingPublicMode', 'tingSoftBomb', 'tingFiveBomb', 'twoRule', 'optTriple2', 'optFour2', 'optForceCall', 'opt4Triple1', 'opt4Triple2', 'opt4Four2', 'opt4Plane1', 'opt4Plane2', 'opt4Joker2', 'opt4Joker3'];
  function presetCfgFromS() {
    var S = App.S, o = {};
    PRESET_KEYS.forEach(function (k) { if (S[k] !== undefined) o[k] = S[k]; });
    return o;
  }
  function presetSummaryText(cfg) {
    cfg = cfg || {};
    var p = [];
    p.push(cfg.rule === 'ting' ? ('听用 · ' + (Engine.TING_NAME[cfg.tingType] || '点数癞子')) : '标准模式');
    if (cfg.rule === 'ting' && (cfg.tingType === 'rank' || cfg.tingType === 'tiandi')) {
      p.push(cfg.tingSoftBomb === false ? '不分软硬炸' : '软硬炸开');
      p.push(cfg.tingFiveBomb === false ? '禁 5+ 炸' : '5+ 炸开');
    }
    if (cfg.twoRule === 'no34') p.push('二人去 3、4');
    if (cfg.rule !== 'ting' || cfg.tingType === 'rank' || cfg.tingType === 'tiandi') {
      if (cfg.optTriple2 === false) p.push('无三带对');
      if (cfg.optFour2 === false) p.push('无四带二');
      if (cfg.optForceCall === false) p.push('不必叫');
    }
    if (cfg.opt4Joker2) p.push('双王炸');
    if (cfg.opt4Joker3) p.push('三王炸');
    return p.join(' · ');
  }
  function presetBoxHTML() {
    var list = App.S.rulePresets || [];
    var chips = list.map(function (p, i) {
      return '<span class="preset-chip"><button type="button" class="btn preset-use" data-preset-apply="' + i + '" title="' + esc(presetSummaryText(p.cfg)) + '">' + esc(p.name) + '</button>' +
        '<button type="button" class="preset-del" data-preset-del="' + i + '" aria-label="删除方案">×</button></span>';
    }).join('');
    return '<div class="preset-box"><h3 class="ro-h">规则预设方案 <span class="dim">（保存常用规则组合，一键切换）</span></h3>' +
      '<div class="preset-row">' + (chips || '<span class="hint">还没有保存的方案：先调好规则选项，在旁边起个名字点保存。</span>') + '</div>' +
      '<div class="preset-save"><input type="text" id="presetName" maxlength="12" placeholder="方案名称，例如：天地癞子" value="">' +
      '<button type="button" class="btn" data-act="preset-save">保存当前规则为方案</button></div>' +
      '<div class="fhint">方案保存规则模式、听用牌规则、二人发牌与全部牌型开关（不含人数 / 模式 / 难度），只存在本机；最多 8 个，联机房间设置里房主也可以一键套用。</div></div>';
  }
  function savePresetFromUI() {
    var el = $('presetName');
    var nm = el ? String(el.value || '').replace(/[<>]/g, '').trim().slice(0, 12) : '';
    if (!nm) nm = '方案 ' + ((App.S.rulePresets || []).length + 1);
    var list = App.S.rulePresets || (App.S.rulePresets = []);
    var cfg = presetCfgFromS(), hit = -1;
    for (var i = 0; i < list.length; i++) if (list[i].name === nm) { hit = i; break; }
    var item = { name: nm, cfg: cfg };
    if (hit >= 0) list[hit] = item;
    else if (list.length >= 8) { toast('最多保存 8 个方案，请先删除旧方案'); return; }
    else list.push(item);
    App.saveSet();
    beep(560, 0.04, 'triangle', 0.035);
    render();
    toast((hit >= 0 ? '已更新规则方案：' : '已保存规则方案：') + nm + '（' + presetSummaryText(cfg) + '）');
  }
  function applyPresetLocal(i) {
    var p = (App.S.rulePresets || [])[i];
    if (!p) return;
    Object.keys(p.cfg || {}).forEach(function (k) { if (PRESET_KEYS.indexOf(k) >= 0) App.S[k] = p.cfg[k]; });
    App.saveSet();
    beep(560, 0.04, 'triangle', 0.035);
    render();
    toast('已套用规则方案：' + p.name);
  }
  function ruleOptsHTML() {
    var S = App.S;
    if (S.count === 4) {
      var is22 = S.fourMode === '2v2';
      return '<div class="rule-opts"><h3 class="ro-h">四人规则选项 <span class="dim">（' + (is22 ? '2 打 2 标准' : '默认按标准 1 打 3') + '，可额外开启扩展牌型）</span></h3>' +
        switchRow('opt4Triple1', '启用三带一', '默认关闭；开启后「三张 + 单张」可以出', S.opt4Triple1 === true) +
        switchRow('opt4Triple2', '启用三带对（三带二）', '标准默认开启；关闭后「三张 + 一对」不再算合法牌型', S.opt4Triple2 !== false) +
        switchRow('opt4Four2', '启用四带二', '默认关闭；开启后「四张 + 两单」「四张 + 两对」合法（四张本身仍是炸弹）', S.opt4Four2 === true) +
        switchRow('opt4Plane1', '启用飞机带单', '默认关闭；开启后连续三张可带同数量单牌', S.opt4Plane1 === true) +
        switchRow('opt4Plane2', '启用飞机带对', '标准默认开启；连续三张可带同数量对子', S.opt4Plane2 !== false) +
        switchRow('opt4Joker2', '启用双王炸弹', '默认关闭；任意 2 张王可当双王炸，大小：双小王 < 大小王 < 双大王，位于 4 炸和 5 炸之间', S.opt4Joker2 === true) +
        switchRow('opt4Joker3', '启用三王炸弹', '默认关闭；任意 3 张王可当三王炸（两小一大 < 一小两大），压过任意 6 炸、会被 7 炸压', S.opt4Joker3 === true) +
        (is22 ? '<div class="hint">2 打 2 没有叫分 / 地主，必叫分开关不适用。</div>' : switchRow('optForceCall', '王炸或四个二必叫分', '手里有四王或四个 2 时不能「不叫」，必须叫分', S.optForceCall !== false)) +
        '</div>';
    }
    return '<div class="rule-opts"><h3 class="ro-h">规则选项 <span class="dim">（所有模式通用 · 默认全部开启，可关闭）</span></h3>' +
      switchRow('optTriple2', '启用三带对（三带二）', '关闭后「三张 + 一对」不再算合法牌型', S.optTriple2 !== false) +
      switchRow('optFour2', '启用四带二', '关闭后「四张 + 两单」「四张 + 两对」不再算合法牌型', S.optFour2 !== false) +
      switchRow('optForceCall', '王炸或四个二必叫地主', '手里有王炸或四个 2 时必须叫地主、不能选「不叫」；万能牌（含单张万能牌 / 超级万能牌）都算一张 2，超级万能牌还能算一张王', S.optForceCall !== false) +
      '</div>';
  }
  function startGame(opts) {
    sel = []; overShownTs = 0; nameErr = ''; ctrHl = '';
    if (peekTimer) { clearTimeout(peekTimer); peekTimer = null; }
    hideCardPeek();
    closeModal();
    var G = Engine.newGame(opts);
    App.persistGame();
    if (currentView() !== 'game') nav('game');
    render();
  }
  function buildArenaFromS(S, mode, names) {
    if (!(S.count === 3 && S.arenaOn === true && S.matchOn !== true)) return null;
    var defs = mode === 'ai' ? ['你', '电脑1', '电脑2', '电脑3'] : ['玩家1', '玩家2', '玩家3', '玩家4'];
    var players = [];
    for (var i = 0; i < 4; i++) {
      var nm = names && names[i] ? String(names[i]).slice(0, 8) : defs[i];
      players.push({ id: i, name: nm, ai: mode === 'ai' && i !== 0, streak: 0, bestStreak: 0, defends: 0, wins: 0, rounds: 0 });
    }
    return { on: true, round: 1, players: players, seatPlayer: [0, 1, 2], bench: 3, history: [], roundDone: false };
  }
  function buildMatchFromS(S, mode, names) {
    if (!(S.count === 3 && S.matchOn === true)) return null;
    var fmt = S.matchFormat === '2v2' ? '2v2' : '3p';
    var total = Math.max(1, Math.min(99, Math.round(Number(S.matchRounds) || 10)));
    var side = mode === 'ai' ? 'red' : (S.matchSide === 'blue' ? 'blue' : 'red');
    var players = [], n = fmt === '2v2' ? 4 : 3, i;
    for (i = 0; i < n; i++) {
      var nm = names && names[i] ? names[i] : (mode === 'ai' ? (i === 0 ? '你' : (fmt === '2v2' && i === 2 ? '电脑队友' : '电脑' + i)) : '玩家' + (i + 1));
      players.push({ id: i, name: String(nm).slice(0, 8), team: fmt === '2v2' ? i % 2 : i, ai: mode === 'ai' && i !== 0 });
    }
    return { on: true, format: fmt, total: total, round: 1, side: side, players: players,
      scores: fmt === '2v2' ? [0, 0, 0, 0] : [0, 0, 0], lastDeltas: fmt === '2v2' ? [0, 0, 0, 0] : [0, 0, 0], history: [], over: false, roundDone: false };
  }
  function onStartClick() {
    var S = App.S;
    if (S.mode === 'hotseat') { nameErr = ''; nav('names'); return; }
    var names = null, match = buildMatchFromS(S, 'ai', null);
    if (match) {
      names = match.players.map(function (p) { return p.name; });
    }
    var arena = buildArenaFromS(S, 'ai', null);
    if (arena) {
      startGame(Object.assign({ mode: 'ai', count: 3, fourMode: '', rule: S.rule, tingType: S.tingType, twoRule: S.twoRule, aiLevel: S.aiLevel, aiCount: S.aiCount !== false, hintLevel: S.hintLevel || 'normal', arena: arena, seatPlayerInit: [0, 1, 2], benchInit: 3 }, ruleOptsFromS()));
      return;
    }
    startGame(Object.assign({ mode: 'ai', count: S.count, fourMode: S.fourMode, rule: S.rule, tingType: S.tingType, twoRule: S.twoRule, aiLevel: S.aiLevel, aiCount: S.aiCount !== false, hintLevel: S.hintLevel || 'normal', names: names, match: match }, ruleOptsFromS()));
  }
  function submitNames() {
    var S = App.S;
    var isHotM22 = S.count === 3 && S.matchOn === true && S.matchFormat === '2v2';
    var isHotArena = S.count === 3 && S.arenaOn === true && S.matchOn !== true;
    var count = (isHotM22 || isHotArena) ? 4 : S.count;
    var names = [];
    for (var i = 0; i < count; i++) {
      var nm = String(S.hotNames[i] || '').trim().slice(0, 8) || ('玩家' + (i + 1));
      names.push(nm);
      S.hotNames[i] = nm;
    }
    App.saveSet();
    if (isHotArena) {
      var arena = buildArenaFromS(S, 'hotseat', names);
      startGame(Object.assign({ mode: 'hotseat', count: 3, fourMode: '', rule: S.rule, tingType: S.tingType, twoRule: S.twoRule, aiCount: S.aiCount !== false, hintLevel: S.hintLevel || 'normal', arena: arena, seatPlayerInit: [0, 1, 2], benchInit: 3 }, ruleOptsFromS()));
      return;
    }
    var match = buildMatchFromS(S, 'hotseat', names);
    startGame(Object.assign({ mode: 'hotseat', count: S.count, fourMode: S.fourMode, rule: S.rule, tingType: S.tingType, twoRule: S.twoRule, aiCount: S.aiCount !== false, hintLevel: S.hintLevel || 'normal', names: names, match: match }, ruleOptsFromS()));
  }
  function startEndgame(id, dailyDate) {
    if (typeof Endgames === 'undefined') return;
    var def = Endgames.get(id);
    if (!def && typeof EndStudio !== 'undefined') def = EndStudio.get(id);
    if (!def) return;
    var b = buildEndgameAny(id);
    if (!b) return;
    sel = []; overShownTs = 0; nameErr = ''; resetHintCycle(); ctrHl = ''; replayAnalysis = null;
    closeModal();
    var G = Engine.newGame({ mode: 'ai', count: 2, rule: 'standard', twoRule: 'simple', aiLevel: def.ai || 'normal', aiCount: App.S.aiCount !== false, hintLevel: App.S.hintLevel || 'normal', names: ['你', '电脑'], triple2: true, four2: true, forceCall: true });
    G.hands = b.hands; G.bottom = []; G.bottomCount = 0; G.phase = 'play';
    G.bid = { phase: 'done', turn: 0, caller: 0, lastBidder: 0, robs: 0, passes: 0 };
    G.landlord = 0; G.turn = 0; G.last = null; G.passes = 0; G.shown = [null, null, null];
    G.mult = 1; G.base = 1; G.landPlays = 0; G.farmPlays = 0; G.log = [];
    G.winner = -1; G.winSide = ''; G.spring = false; G.antiSpring = false; G.delta = 0; G.hs = null;
    G.endgame = { id: def.id, name: def.name, desc: def.desc, par: def.par, ai: def.ai || 'normal', startedAt: Date.now(), plays: 0, custom: !!b.custom };
    if (dailyDate) { G.endgame.daily = true; G.endgame.dailyDate = dailyDate; }
    Engine.resetReplay(G);
    App.persistGame();
    nav('game');
    render();
  }

  /* ---------------- 残局工坊（自定义残局编辑器） ---------------- */
  function studioRankName(r) {
    return ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王' })[r] || String(r);
  }
  function studioBlank() {
    return { id: '', name: '', desc: '', par: 3, ai: 'normal', inDaily: false, counts: [{}, {}] };
  }
  function studioEnsure() { if (!studioEdit) studioEdit = studioBlank(); return studioEdit; }
  function studioLoadDef(d) {
    var c = [{}, {}];
    for (var p = 0; p < 2; p++) for (var i = 0; i < (d.hands[p] || []).length; i++) { var r = Number(d.hands[p][i]); c[p][r] = (c[p][r] || 0) + 1; }
    studioEdit = { id: d.id || '', name: d.name || '', desc: d.desc || '', par: d.par || 3, ai: d.ai || 'normal', inDaily: d.inDaily === true, counts: c };
  }
  function studioDraftDef() {
    var e = studioEnsure();
    var hands = [[], []];
    for (var p = 0; p < 2; p++) {
      for (var i = 0; i < EndStudio.RANKS.length; i++) {
        var r = EndStudio.RANKS[i], n = e.counts[p][r] || 0;
        for (var j = 0; j < n; j++) hands[p].push(r);
      }
      hands[p].sort(function (a, b) { return a - b; });
    }
    return { id: e.id || undefined, name: e.name, desc: e.desc, par: e.par, ai: e.ai, inDaily: e.inDaily === true, hands: hands };
  }
  function studioSyncInputs() {
    var e = studioEnsure();
    var n = $('stName'), d = $('stDesc'), p = $('stPar');
    if (n) e.name = n.value;
    if (d) e.desc = d.value;
    if (p) { var pv = parseInt(String(p.value || '').replace(/[^\d]/g, ''), 10); if (!isNaN(pv)) e.par = Math.max(1, Math.min(99, pv)); }
  }
  function studioUsed(rank) {
    var e = studioEnsure();
    return (e.counts[0][rank] || 0) + (e.counts[1][rank] || 0);
  }
  function studioCardFromRank(r, ix) {
    return { id: 90000 + ix, r: r, s: (r === 16 ? 4 : (r === 17 ? 5 : (ix % 4))) };
  }
  function viewStudio() {
    var e = studioEnsure();
    var saved = (typeof EndStudio !== 'undefined') ? EndStudio.all() : [];
    var rankRows = EndStudio.RANKS.slice().reverse().map(function (r) {
      var used = studioUsed(r), max = EndStudio.copiesOf(r), rem = max - used;
      var n0 = e.counts[0][r] || 0, n1 = e.counts[1][r] || 0;
      return '<div class="st-row">' +
        '<div class="st-rank">' + studioRankName(r) + '</div>' +
        '<div class="st-ctl"><button type="button" class="btn ghost st-btn" data-studio-act="dec0" data-r="' + r + '"' + (n0 <= 0 ? ' disabled' : '') + '>−</button>' +
        '<span class="st-n">' + n0 + '</span><button type="button" class="btn ghost st-btn" data-studio-act="add0" data-r="' + r + '"' + (rem <= 0 ? ' disabled' : '') + '>+</button></div>' +
        '<div class="st-rem">余 ' + rem + ' / ' + max + '</div>' +
        '<div class="st-ctl st-ctl1"><button type="button" class="btn ghost st-btn" data-studio-act="dec1" data-r="' + r + '"' + (n1 <= 0 ? ' disabled' : '') + '>−</button>' +
        '<span class="st-n">' + n1 + '</span><button type="button" class="btn ghost st-btn" data-studio-act="add1" data-r="' + r + '"' + (rem <= 0 ? ' disabled' : '') + '>+</button></div>' +
        '</div>';
    }).join('');
    var preview = '';
    for (var p = 0; p < 2; p++) {
      var arr = [], ix = 0;
      for (var i = EndStudio.RANKS.length - 1; i >= 0; i--) {
        var r = EndStudio.RANKS[i], n = e.counts[p][r] || 0;
        for (var j = 0; j < n; j++) arr.push(studioCardFromRank(r, ix++));
      }
      preview += '<div class="eg-hand"><span class="eg-who">' + (p === 0 ? '你' : '电脑') + '（' + arr.length + ' 张）</span>' +
        (arr.length ? arr.map(function (c) { return cardHTML(c, { sm: true, noCid: true }); }).join('') : '<span class="dim">还没有牌</span>') + '</div>';
    }
    var aiOpts = [['easy', '轻松'], ['normal', '普通'], ['hard', '老手'], ['master', '高手']].map(function (o) {
      return '<button type="button" class="btn' + (e.ai === o[0] ? ' on' : '') + '" data-studio-ai="' + o[0] + '">' + o[1] + '</button>';
    }).join('');
    var savedHtml = saved.length ? saved.map(function (d) {
      return '<div class="eg-card st-saved"><div class="eg-head"><div class="eg-name">' + esc(d.name) + (d.inDaily ? ' <span class="tag">每日池</span>' : '') + '</div>' +
        '<div class="eg-par">目标 ≤ ' + d.par + ' 手 · AI ' + (AI_NAMES[d.ai] || '普通') + ' · ' + d.hands[0].length + ' vs ' + d.hands[1].length + ' 张</div></div>' +
        '<div class="eg-desc">' + esc(d.desc || '') + '</div>' +
        '<div class="eg-foot"><span class="eg-best">保存在本机</span>' +
        '<span class="st-btns"><button class="btn primary" data-studio-act="use" data-id="' + d.id + '">开始挑战</button>' +
        '<button class="btn ghost" data-studio-act="edit" data-id="' + d.id + '">编辑</button>' +
        '<button class="btn ghost" data-studio-act="share" data-id="' + d.id + '">分享码</button>' +
        '<button class="btn danger" data-studio-act="del" data-id="' + d.id + '">删除</button></span></div></div>';
    }).join('') : '<div class="hist-empty">还没有保存的自定义残局。上方摆好双方手牌后点「保存残局」即可。</div>';
    return topbar('残局工坊', '自定义 2 人残局 · 保存到本机 · 分享码导入导出', '', true) +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>编辑残局</h2>' +
      '<div class="form-grid">' +
        field('残局名称', '<input id="stName" class="net-input" type="text" maxlength="12" data-studio-field="name" value="' + esc(e.name) + '" placeholder="例如：双王破局">', '最多 12 个字') +
        field('目标手数', '<input id="stPar" class="net-input" type="number" min="1" max="99" data-studio-field="par" value="' + (e.par || 3) + '">', '出手次数 ≤ 目标手数得 3 星，多 1 手 2 星，否则 1 星') +
        field('电脑难度', '<div class="seg">' + aiOpts + '</div>', '电脑按所选难度应对') +
      '</div>' +
      '<div class="field"><label>残局说明</label><input id="stDesc" class="net-input" type="text" maxlength="80" data-studio-field="desc" value="' + esc(e.desc) + '" placeholder="选填，最多 80 个字"></div>' +
      '<div class="switch-row"><div><div class="sr-t">加入每日残局挑战池</div><div class="sr-d">开启后这个残局会和内置残局一起按日期轮换出现在每日挑战中（默认关闭）</div></div>' +
      '<div class="switch' + (e.inDaily ? ' on' : '') + '" data-studio-daily="1"></div></div>' +
      '<div class="st-builder"><div class="st-col"><h3 class="ro-h">你的手牌（先出）</h3></div><div class="st-col"><h3 class="ro-h">电脑手牌</h3></div>' +
      '<div class="st-head st-rank">点数</div><div class="st-head">你的张数</div><div class="st-head">剩余</div><div class="st-head">电脑张数</div>' +
      rankRows + '</div>' +
      '<div class="de-hands eg-hands st-preview">' + preview + '</div>' +
      '<div class="row wrap mt"><button class="btn primary" data-studio-act="save">保存残局</button>' +
      '<button class="btn good" data-studio-act="use-draft">保存并开始挑战</button>' +
      '<button class="btn ghost" data-studio-act="clear">清空牌面</button>' +
      '<span class="dim self-center">每方 1～' + EndStudio.MAX_EACH + ' 张，双方合计不能超过点数可用张数</span></div>' +
      '</section>' +
      '<section class="panel"><h2>分享码 <span class="dim">（复制给好友，粘贴后导入）</span></h2>' +
      '<textarea id="studioCode" class="net-input st-code" rows="3" placeholder="粘贴好友发来的分享码（ES1. 开头）"></textarea>' +
      '<div class="row wrap mt"><button class="btn primary" data-studio-act="import">导入分享码</button>' +
      '<button class="btn ghost" data-studio-act="share-draft">生成当前牌面的分享码</button></div>' +
      '<div class="fhint">分享码包含名称、说明、目标手数、AI 难度与双方手牌点数；导入后保存到本机即可挑战。</div></section>' +
      '<section class="panel"><h2>我的自定义残局 <span class="dim">（保存在本机 · ' + saved.length + ' 个）</span></h2>' +
      '<div class="eg-list">' + savedHtml + '</div></section>' +
      '<div class="row wrap mt"><button class="btn ghost" data-nav="endgame">' + ic('arrow-left') + '返回残局挑战</button>' +
      '<button class="btn ghost" data-nav="">' + ic('arrow-left') + '返回首页</button></div>' +
      '<footer class="foot"><a class="foot-link" href="../games/">← 返回小游戏列表</a></footer></div>';
  }
  function onStudioAct(act, r, id) {
    var e = studioEnsure();
    studioSyncInputs();
    if (act === 'add0' || act === 'add1' || act === 'dec0' || act === 'dec1') {
      var p = act.slice(-1) === '0' ? 0 : 1;
      var rank = Number(r);
      if (act.indexOf('dec') === 0) {
        e.counts[p][rank] = Math.max(0, (e.counts[p][rank] || 0) - 1);
      } else {
        if (studioUsed(rank) >= EndStudio.copiesOf(rank)) { toast('该点数最多 ' + EndStudio.copiesOf(rank) + ' 张'); return; }
        if ((e.counts[p][rank] || 0) >= EndStudio.MAX_EACH) { toast('每方最多 ' + EndStudio.MAX_EACH + ' 张'); return; }
        var tot = 0; for (var k in e.counts[p]) tot += e.counts[p][k];
        if (tot >= EndStudio.MAX_EACH) { toast('每方最多 ' + EndStudio.MAX_EACH + ' 张'); return; }
        e.counts[p][rank] = (e.counts[p][rank] || 0) + 1;
      }
      render();
      return;
    }
    if (act === 'clear') { studioEdit = studioBlank(); render(); return; }
    if (act === 'save' || act === 'use' || act === 'use-draft') {
      var def = act === 'use' ? EndStudio.get(id) : studioDraftDef();
      if (act === 'use' && !def) { toast('残局不存在'); return; }
      var res = EndStudio.save(def);
      if (!res.ok) { toast(res.err); return; }
      studioLoadDef(res.def);
      if (act === 'save') { toast('已保存残局：' + res.def.name); render(); return; }
      startEndgame(res.def.id);
      return;
    }
    if (act === 'edit') {
      var d = EndStudio.get(id);
      if (!d) return;
      studioLoadDef(d); render();
      return;
    }
    if (act === 'del') {
      var dd = EndStudio.get(id);
      if (!dd) return;
      showModal('删除自定义残局？', '<p class="muted">将删除「' + esc(dd.name) + '」，不影响其他残局。</p>',
        [{ label: '删除', cls: 'danger', fn: function () { EndStudio.remove(id); if (studioEdit && studioEdit.id === id) studioEdit = studioBlank(); render(); toast('已删除残局'); } },
         { label: '取消', cls: 'ghost' }]);
      return;
    }
    if (act === 'share' || act === 'share-draft') {
      var sd = act === 'share' ? EndStudio.get(id) : EndStudio.save(studioDraftDef());
      if (sd && sd.ok && sd.def) sd = sd.def;
      if (!sd || sd.ok === false) { toast(sd && sd.err ? sd.err : '请先完善残局'); return; }
      var code = EndStudio.encode(sd);
      if (!code) { toast('生成分享码失败'); return; }
      var ta = $('studioCode'); if (ta) ta.value = code;
      showModal('残局分享码', '<p class="muted">把下面的分享码发给好友，对方在「残局工坊 → 导入分享码」粘贴即可：</p>' +
        '<textarea class="net-input st-code" id="studioShareOut" rows="4" readonly>' + esc(code) + '</textarea>',
        [{ label: '复制分享码', cls: 'primary', fn: function () {
          var el = $('studioShareOut');
          if (el) { el.select(); }
          try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code); else document.execCommand('copy'); toast('已复制分享码'); } catch (err) { toast('复制失败，请手动选中复制'); }
        } }, { label: '关闭', cls: 'ghost' }]);
      return;
    }
    if (act === 'import') {
      var inp = $('studioCode');
      var raw = inp ? inp.value : '';
      var rr = EndStudio.importCode(raw);
      if (!rr.ok) { toast(rr.err); return; }
      studioLoadDef(rr.def); toast('已导入残局：' + rr.def.name); render();
      return;
    }
  }

  function hsReady() {
    var G = Engine.state();
    if (!G || !Engine.hotseatReady(G)) return;
    sel = [];
    beep(660, 0.07, 'triangle', 0.05);
    render();
  }
  function doBid(action) {
    var G = Engine.state();
    if (!G || G.phase !== 'bid') return;
    resetHintCycle();
    if (G.mode === 'online') { if (typeof Online !== 'undefined') Online.action('bid', { act: action }); return; }
    var seat = G.bid.turn;
    if (viewingSeat(G) !== seat) return;
    var r = Engine.bid(G, seat, action);
    if (!r.ok) { toast(r.err); return; }
    beep(action === 'pass' ? 300 : 640, 0.08, 'triangle', 0.05);
    sel = [];
    if (r.redeal) {
      showModal(G.count === 4 ? '四家都不叫' : '三家都不叫',
        '<p class="muted">' + (G.count === 4 ? '四家都选择不叫' : '三家都选择不叫') + '，本局流局 —— 重新洗牌发牌，听用牌也重新抽取。</p>',
        [{ label: '重新发牌', cls: 'primary', fn: function () { var g = Engine.state(); startGame(gameOpts(g)); } }], true);
      return;
    }
    render();
  }
  /* ---------------- 提示升级：多候选循环 + 关键牌标注 ---------------- */
  function hintKey(G, seat) {
    return [G.ts, G.turn, G.passes, G.last ? (G.last.seat + ':' + G.last.cards.length + ':' + Engine.playDesc(G.last.interp)) : '', G.hands[seat] ? G.hands[seat].length : 0].join('|');
  }
  function resetHintCycle() {
    hintCycle.key = ''; hintCycle.idx = -1; hintCycle.moves = []; hintCycle.note = null;
  }
  function hintKeyCards(G, m) {
    var tags = [], seen = {};
    function add(t) { if (t && !seen[t]) { seen[t] = 1; tags.push(t); } }
    if (m.interp && m.interp.tier > 0) add(Engine.TYPE_NAME[m.interp.type] || '炸弹');
    for (var i = 0; i < m.cards.length; i++) {
      var c = m.cards[i];
      if (Engine.isWild(G, c)) add(c.sup ? '超级万能牌' : '万能牌');
      else if (c.r === 17) add('大王');
      else if (c.r === 16) add('小王');
      else if (c.r === 15) add('2');
      else if (c.r === 14) add('A');
    }
    var pr = { '王炸': 0, '重炸': 0, '纯癞子炸弹': 0, '硬炸弹': 0, '软炸弹': 0, '超级万能牌': 1, '万能牌': 2, '大王': 3, '小王': 4, '2': 5, 'A': 6 };
    tags.sort(function (a, b) { return (pr[a] === undefined ? 9 : pr[a]) - (pr[b] === undefined ? 9 : pr[b]); });
    return tags;
  }
  function hintNoteHTML(G, seat) {
    if (!hintCycle.note || hintCycle.key !== hintKey(G, seat)) return '';
    var n = hintCycle.note;
    var keys = n.keys && n.keys.length ? n.keys.join('、') : '无';
    return '<div class="hint-cycle" data-hint-cycle="1">提示 <b>' + (n.idx + 1) + '/' + n.total + '</b>：「' + esc(n.desc) + '」' +
      '消耗关键牌：<b>' + esc(keys) + '</b>' +
      (n.total > 1 ? '<span class="dim">（再点「提示」切换下一个可行牌型）</span>' : '') + '</div>';
  }

  function doPlay(pref) {
    var G = Engine.state();
    if (!G || G.phase !== 'play') return;
    if (G.mode === 'online') {
      if (!sel.length) { toast('请先点牌选中要出的牌'); return; }
      if (typeof Online !== 'undefined') Online.action('play', { ids: sel.slice() });
      return;
    }
    var seat = G.turn;
    if (viewingSeat(G) !== seat) return;
    if (!sel.length) { toast('请先点牌选中要出的牌'); return; }
    if (!pref) {
      var pre = Engine.canPlay(G, seat, sel.slice());
      if (pre.ok && pre.interps) {
        var hasPair = pre.interps.some(function (it) { return it.tier === 0 && it.type === 'pair'; });
        var hasBomb = pre.interps.some(function (it) { return it.type === 'bomb' && it.joker === 2; });
        if (hasPair && hasBomb) {
          var twoName = Engine.playDesc(pre.interps.filter(function (it) { return it.type === 'bomb' && it.joker === 2; })[0]);
          showModal('双王怎么出？',
            '<p class="muted">两张同点王（' + esc(Engine.playDesc(pre.interps.filter(function (it) { return it.tier === 0; })[0])) + ' / ' + esc(twoName) + '）既能当最大的对子，也能当双王炸，请选择这一手按哪种牌型出。</p>',
            [{ label: '当对子出', cls: 'ghost', fn: function () { doPlay('pair'); } },
             { label: '当王炸出', cls: 'primary', fn: function () { doPlay('bomb'); } },
             { label: '取消', cls: 'ghost' }]);
          return;
        }
      }
    }
    var r = Engine.play(G, seat, sel.slice(), pref);
    if (!r.ok) { toast(r.err); beep(200, 0.12, 'sawtooth', 0.04); return; }
    if (G.endgame && seat === 0) G.endgame.plays = (G.endgame.plays || 0) + 1;
    resetHintCycle();
    beep(520, 0.06, 'triangle', 0.05);
    sel = [];
    render();
  }
  function doPass() {
    var G = Engine.state();
    if (!G || G.phase !== 'play') return;
    resetHintCycle();
    if (G.mode === 'online') { if (typeof Online !== 'undefined') Online.action('pass', {}); return; }
    var seat = G.turn;
    if (viewingSeat(G) !== seat) return;
    var r = Engine.pass(G, seat);
    if (!r.ok) { toast(r.err); return; }
    beep(300, 0.06, 'triangle', 0.04);
    sel = [];
    render();
  }
  function doHint() {
    var G = Engine.state();
    if (!G || G.phase !== 'play') return;
    var seat = G.turn;
    if (viewingSeat(G) !== seat) return;
    var moves = [];
    try {
      if (typeof AI !== 'undefined' && AI.hintList) moves = AI.hintList(G, seat, App.S.hintLevel === 'strong');
    } catch (e) {}
    if (!moves || !moves.length) {
      var mh = AI.hint(G, seat);
      moves = mh ? [mh] : [];
    }
    if (!moves.length) {
      resetHintCycle();
      sel = []; render();
      toast(G.last ? '没有能管上的牌，建议点「不要」' : '没有可出的牌');
      return;
    }
    var key = hintKey(G, seat);
    if (hintCycle.key !== key || hintCycle.idx < 0) { hintCycle.key = key; hintCycle.idx = -1; }
    hintCycle.moves = moves;
    hintCycle.idx = (hintCycle.idx + 1) % moves.length;
    var m = moves[hintCycle.idx];
    sel = m.cards.map(function (c) { return c.id; });
    var keys = hintKeyCards(G, m);
    hintCycle.note = { idx: hintCycle.idx, total: moves.length, desc: Engine.playDesc(m.interp), keys: keys };
    beep(600, 0.035, 'sine', 0.02);
    render();
    toast('提示 ' + (hintCycle.idx + 1) + '/' + moves.length + '：' + Engine.playDesc(m.interp) + (keys.length ? (' · 关键牌：' + keys.join('、')) : ''));
  }
  function doRestart() {
    var G = Engine.state();
    closeModal();
    if (!G) { nav(''); return; }
    if (G.endgame) { startEndgame(G.endgame.id, G.endgame.daily ? G.endgame.dailyDate : ''); return; }
    if (Engine.isArena && Engine.isArena(G)) {
      var an = Engine.arenaNextOpts(G);
      if (an) startGame(an);
      return;
    }
    if (G.match && G.match.on) {
      startGame(G.match.over ? freshMatchOpts(G) : nextMatchRoundOpts(G));
      return;
    }
    startGame(gameOpts(G));
  }

  /* 擂台赛候场时：一键让电脑把本局快进打完 */
  function arenaSkip() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    var G = Engine.state();
    if (!G || !Engine.isArena || !Engine.isArena(G) || G.mode !== 'ai' || G.phase === 'over') return;
    var guard = 0, r;
    while (G.phase !== 'over' && guard++ < 1200) {
      if (G.phase === 'bid') {
        var bs = G.bid.turn, act = AI.chooseBid(G, bs);
        r = Engine.bid(G, bs, act);
        if (r && r.ok && r.redeal) { startGame(gameOpts(G)); return; }
        if (!r || !r.ok) break;
      } else if (G.phase === 'play') {
        var ps = G.turn, m = AI.choosePlay(G, ps);
        if (m) Engine.play(G, ps, m.cards.map(function (c) { return c.id; }));
        else Engine.pass(G, ps);
      } else break;
    }
    render();
  }
  /* ---------------- AI 自动走棋 ---------------- */
  function scheduleAI() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    var G = Engine.state();
    if (!G || G.mode !== 'ai' || G.phase === 'over') return;
    var seat = G.phase === 'bid' ? G.bid.turn : G.turn;
    if (seat === humanSeatOf(G)) return;
    var delay = { fast: 300, normal: 600, slow: 950 }[App.S.aiSpeed];
    if (delay === undefined) delay = 600;
    aiTimer = setTimeout(aiStep, delay);
  }
  function aiStep() {
    aiTimer = null;
    var G = Engine.state();
    if (!G || G.mode !== 'ai' || G.phase === 'over' || G.turn === undefined) return;
    var seat = G.phase === 'bid' ? G.bid.turn : G.turn;
    if (seat === humanSeatOf(G)) return;
    if (G.phase === 'bid') {
      var act = AI.chooseBid(G, seat);
      /* 人机 2V2：电脑队友不抢当地主，避免把玩家换下场观战 */
      if (Engine.isMatch2v2 && Engine.isMatch2v2(G) && G.mode === 'ai' && seat !== humanSeatOf(G) && Engine.sameTeam(G, seat, humanSeatOf(G)) && G.phase === 'bid' && G.bid.phase === 'score') act = 'pass';
      var r = Engine.bid(G, seat, act);
      if (r.ok && r.redeal) {
        showModal(G.count === 4 ? '四家都不叫' : '三家都不叫',
          '<p class="muted">' + (G.count === 4 ? '四家都选择不叫' : '三家都选择不叫') + '，本局流局 —— 重新洗牌发牌，听用牌也重新抽取。</p>',
          [{ label: '重新发牌', cls: 'primary', fn: function () { var g = Engine.state(); startGame(gameOpts(g)); } }], true);
        return;
      }
    } else {
      var m = AI.choosePlay(G, seat);
      if (m) Engine.play(G, seat, m.cards.map(function (c) { return c.id; }));
      else Engine.pass(G, seat);
    }
    render();
  }

  /* ---------------- 对局复盘 / 回放 ---------------- */
  function stopReplayTimer() {
    if (replayState && replayState.timer) { clearInterval(replayState.timer); replayState.timer = null; }
  }
  function openReplay(replay, onClose) {
    if (!replay || !replay.initial) { toast('本局暂无可回放的记录'); return; }
    stopReplayTimer();
    replayState = { replay: replay, idx: 0, onClose: onClose || null, timer: null, autoplay: false };
    try { replayAnalysis = (typeof Review !== 'undefined') ? Review.evaluate(replay) : null; } catch (e) { replayAnalysis = null; }
    renderReplayModal();
  }
  function renderReplayModal() {
    if (!replayState) return;
    var replay = replayState.replay, steps = replay.steps || [];
    var max = steps.length;
    if (replayState.idx > max) replayState.idx = max;
    if (replayState.idx < 0) replayState.idx = 0;
    var idx = replayState.idx;
    var snap = idx === 0 ? replay.initial : steps[idx - 1].snap;
    var step = idx > 0 ? steps[idx - 1] : null;
    var names = snap.names || [];
    var multChanges = '';
    for (var i = 0; i < steps.length; i++) {
      if (steps[i].multAfter !== steps[i].multBefore) {
        multChanges += '<div class="rp-mult-line">第 ' + (i + 1) + ' 手 · ' + esc(steps[i].text) + '：倍数 ×' + steps[i].multBefore + ' → <b>×' + steps[i].multAfter + '</b></div>';
      }
    }
    var handsHtml = '';
    for (var s = 0; s < snap.count; s++) {
      var cards = (snap.hands[s] || []).slice().sort(function (a, b) {
        var wa = Engine.isWild(snap, a) ? 1 : 0, wb = Engine.isWild(snap, b) ? 1 : 0;
        if (wa !== wb) return wb - wa;
        return (b.r - a.r) || (b.s - a.s);
      });
      var ch = '';
      for (var j = 0; j < cards.length; j++) ch += cardHTML(cards[j], { sm: true, wild: Engine.isWild(snap, cards[j]), noCid: true });
      if (!cards.length) ch = '<span class="rp-empty">（已出完）</span>';
      var is22r = snap.count === 4 && snap.fourMode === '2v2';
      var roleTxt = is22r ? ((s % 2) === 0 ? '<span class="role ally">我方</span>' : '<span class="role foe">对方</span>')
        : (snap.landlord === s ? '<span class="role ll">地主</span>' : '<span class="role fm">农民</span>');
      handsHtml += '<div class="rp-seat' + (is22r ? ((s % 2) === 0 ? ' ll' : '') : (snap.landlord === s ? ' ll' : '')) + '">' +
        '<div class="rp-seat-h">' + esc(names[s] || ('玩家' + (s + 1))) + ' ' + roleTxt + ' · 剩 ' + cards.length + ' 张</div>' +
        '<div class="rp-cards">' + ch + '</div></div>';
    }
    var bottomHtml = '';
    if (snap.bottom && snap.bottom.length) {
      var bh = '';
      for (var k = 0; k < snap.bottom.length; k++) bh += cardHTML(snap.bottom[k], { sm: true, wild: Engine.isWild(snap, snap.bottom[k]), noCid: true });
      bottomHtml = '<div class="rp-bottom"><span class="dim">底牌：</span>' + bh + '</div>';
    }
    var phaseTxt = idx === 0 ? '开局发牌' : esc(step.text || '');
    if (snap.phase === 'over') {
      if (snap.endgame) phaseTxt += ' · <b>' + (snap.winner === 0 ? '你通关了' : '电脑先出完') + '</b>';
      else if (snap.count === 4 && snap.fourMode === '2v2') phaseTxt += ' · <b>' + esc(Engine.teamNames(snap, snap.winTeam)) + ' 队胜' + (snap.spring ? ' · 春天' : '') + '</b>';
      else phaseTxt += ' · <b>' + (snap.winSide === 'landlord' ? '地主胜' : '农民胜') + (snap.spring ? ' · 春天' : '') + (snap.antiSpring ? ' · 反春' : '') + '</b>';
    }
    var an = replayAnalysis;
    if (!an && typeof Review !== 'undefined') { try { an = Review.evaluate(replay); } catch (e) { an = null; } }
    var curA = (an && idx > 0) ? an.steps[idx - 1] : null;
    var reviewHtml = '';
    if (an) {
      reviewHtml = '<div class="rp-review">' +
        '<div class="rp-score-row"><span>复盘评分 <b class="rp-score">' + an.score + '</b> / 100</span>' +
        '<span class="dim">出牌 ' + an.playScore + ' · 叫分 ' + an.bidScore + ' · 炸弹 ' + an.bombScore + '</span></div>' +
        '<div class="rp-summary dim">' + esc(an.summary) + '</div>' +
        (curA ? '<div class="rp-step-grade g-' + curA.grade + '"><b>' + curA.gradeText + '</b> · ' + esc(curA.comment || '') +
          (curA.advice ? '<div class="rp-advice">' + esc(curA.advice) + '</div>' : '') + '</div>' : '') +
        '</div>';
    }
    var body =
      '<div class="rp-wrap">' +
        '<div class="rp-meta"><span>第 <b>' + idx + '</b> / ' + max + ' 手</span>' +
          '<span>底分 ' + snap.base + ' · 倍数 <b>×' + snap.mult + '</b></span>' +
          '<span>当前：' + phaseTxt + '</span></div>' +
        reviewHtml +
        '<div class="rp-ctrl">' +
          '<button class="btn ghost" data-rp="prev"' + (idx <= 0 ? ' disabled' : '') + '>' + ic('arrow-left') + '上一手</button>' +
          '<button class="btn primary" data-rp="toggle">' + (replayState.autoplay ? ic('pause') + '暂停' : ic('play') + '自动播放') + '</button>' +
          '<button class="btn ghost" data-rp="next"' + (idx >= max ? ' disabled' : '') + '>下一手</button>' +
        '</div>' +
        (multChanges ? '<div class="rp-mults"><b>关键倍数变化：</b>' + multChanges + '</div>' : '') +
        bottomHtml +
        '<div class="rp-hands">' + handsHtml + '</div>' +
        '<div class="rp-export row wrap">' +
          '<button class="btn ghost" data-rp="export-text">复制复盘文字</button>' +
          '<button class="btn ghost" data-rp="export-file">导出复盘文件</button>' +
          '<button class="btn ghost" data-rp="export-code">复制复盘分享码</button>' +
        '</div>' +
        '<div class="rp-tip dim">复盘会显示每位玩家的手牌与已出牌情况；用「上一手 / 下一手 / 自动播放」逐步回看每一手。</div>' +
      '</div>';
    showModal(ic('cards') + '对局复盘', body, [{
      label: '关闭复盘', cls: 'primary', fn: function () {
        stopReplayTimer();
        var st = replayState; replayState = null;
        if (st && st.onClose) st.onClose();
      }
    }], true);
  }
  function copyPlainText(txt, okMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt);
      else {
        var ta = document.createElement('textarea');
        ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
      }
      toast(okMsg || '已复制');
    } catch (e) { toast('复制失败，请手动保存'); }
  }
  function downloadTextFile(filename, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1500);
      toast('已导出：' + filename);
    } catch (e) { toast('导出失败，可改用「复制复盘文字」'); }
  }
  function onReplayClick(el) {
    if (!replayState) return;
    var act = el.getAttribute('data-rp');
    var max = (replayState.replay.steps || []).length;
    if (act === 'export-text' || act === 'export-file' || act === 'export-code') {
      try {
        if (act === 'export-code') {
          var code = Review.shareCode(replayState.replay, replayAnalysis);
          if (!code) { toast('生成分享码失败'); return; }
          copyPlainText(code, '已复制精简复盘分享码（发给好友即可查看文字摘要）');
        } else {
          var txt = Review.exportText(replayState.replay, replayAnalysis);
          if (act === 'export-text') copyPlainText(txt, '已复制复盘文字记录');
          else downloadTextFile('dizhu-replay-' + Date.now() + '.txt', txt, 'text/plain;charset=utf-8');
        }
      } catch (e) { toast('导出失败'); }
      return;
    }
    if (act === 'prev') {
      stopReplayTimer(); replayState.autoplay = false;
      if (replayState.idx > 0) replayState.idx--;
      renderReplayModal();
    } else if (act === 'next') {
      stopReplayTimer(); replayState.autoplay = false;
      if (replayState.idx < max) replayState.idx++;
      renderReplayModal();
    } else if (act === 'toggle') {
      if (replayState.autoplay) {
        stopReplayTimer(); replayState.autoplay = false; renderReplayModal();
      } else {
        if (replayState.idx >= max) replayState.idx = 0;
        replayState.autoplay = true;
        renderReplayModal();
        if (replayState && replayState.idx < max) {
          replayState.timer = setInterval(function () {
            if (!replayState) return;
            var mx = (replayState.replay.steps || []).length;
            if (replayState.idx >= mx) { stopReplayTimer(); replayState.autoplay = false; renderReplayModal(); return; }
            replayState.idx++;
            renderReplayModal();
          }, 1100);
        } else if (replayState) { replayState.autoplay = false; renderReplayModal(); }
      }
    }
  }

  /* ---------------- 战绩分享卡 ---------------- */
  function shareCardData(G, board) {
    var d = { title: '斗地主 · 战绩分享', sub: '小严23 · 本地战绩卡', result: '', rows: [], foot: '', date: new Date().toLocaleDateString('zh-CN') };
    if (board) {
      d.title = board.title || '积分榜';
      d.result = board.reason || '';
      var rows = board.rows || [];
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        if (!r) continue;
        var nm = r.name || (r.cells && r.cells[0] && r.cells[0].text) || ('玩家' + (i + 1));
        var sc = r.score != null ? r.score : (r.cells && r.cells[r.cells.length - 1] && r.cells[r.cells.length - 1].text);
        d.rows.push({ name: String(nm), score: sc != null ? String(sc) : '' });
      }
      return d;
    }
    if (!G) return d;
    if (G.endgame) {
      d.title = '残局挑战 · 战绩卡';
      d.result = G.winner === 0 ? ('通关 · ' + (G.endgame.stars || 0) + ' 星') : '未通关';
      d.rows = [{ name: '关卡', score: G.endgame.name || '' }, { name: '出手 / 目标', score: (G.endgame.plays || 0) + ' / ' + (G.endgame.par || 0) + ' 手' }, { name: '用时', score: (G.endgame.elapsed || 0) + ' 秒' }];
      return d;
    }
    if (G.arena && G.arena.on) {
      d.title = '三人擂台赛 · 战绩卡';
      d.result = (G.winSide === 'landlord' ? '地主胜' : '农民胜') + ' · 第 ' + (G.arena.round || 1) + ' 局';
      var pls = G.arena.players || [];
      for (var a = 0; a < pls.length; a++) d.rows.push({ name: pls[a].name + (pls[a].seat === 0 ? '（你）' : ''), score: '胜 ' + (pls[a].wins || 0) + ' · 最高连胜 ' + (pls[a].bestStreak || 0) });
      return d;
    }
    if (G.match && G.match.on) {
      d.title = G.match.format === '2v2' ? '2V2 比赛 · 战绩卡' : '3 人比赛 · 战绩卡';
      d.result = G.match.over ? '最终积分榜' : ('第 ' + G.match.round + ' / ' + G.match.total + ' 局');
      var names = G.names || [], scs = G.match.scores || [];
      for (var m = 0; m < names.length; m++) d.rows.push({ name: names[m], score: (scs[m] || 0) + ' 分' });
      return d;
    }
    var nm0 = G.names || [];
    d.title = (G.mode === 'hotseat' ? '同屏对战' : (G.mode === 'online' ? '联机对战' : '人机对战')) + ' · 战绩卡';
    d.result = (G.count === 4 && G.fourMode === '2v2')
      ? (Engine.teamNames(G, G.winTeam) + ' 队胜')
      : ((G.winSide === 'landlord' ? '地主胜' : '农民胜') + ' · 底分 ' + (G.base || 1) + ' × 倍数 ' + (G.mult || 1));
    var dl = G.deltas || [];
    for (var n = 0; n < nm0.length; n++) {
      var dv = dl[n] !== undefined ? dl[n] : (n === 0 ? (G.delta || 0) : undefined);
      d.rows.push({ name: nm0[n] || ('玩家' + (n + 1)), score: dv !== undefined ? ((dv > 0 ? '+' : '') + dv + ' 分') : '' });
    }
    d.foot = ('倍数 ×' + (G.mult || 1)) + (G.spring ? ' · 春天' : '') + (G.antiSpring ? ' · 反春' : '');
    return d;
  }
  function showShareCard(G, board, dataOverride) {
    var d = dataOverride || shareCardData(G, board);
    var canvas = null, ctx = null, url = '';
    try {
      canvas = document.createElement('canvas');
      canvas.width = 720; canvas.height = 980;
      ctx = canvas.getContext && canvas.getContext('2d');
      if (ctx) {
        var grd = ctx.createLinearGradient(0, 0, 0, 980);
        grd.addColorStop(0, '#151b24'); grd.addColorStop(1, '#0d1117');
        ctx.fillStyle = grd; ctx.fillRect(0, 0, 720, 980);
        ctx.fillStyle = '#e0a458'; ctx.fillRect(0, 0, 720, 10);
        ctx.fillStyle = '#f0eadf';
        ctx.font = '700 42px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText(d.title, 56, 100);
        ctx.fillStyle = '#9aa4b2';
        ctx.font = '400 22px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText(d.sub, 56, 142);
        ctx.strokeStyle = 'rgba(224,164,88,.45)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(56, 176); ctx.lineTo(664, 176); ctx.stroke();
        ctx.fillStyle = '#e0a458';
        ctx.font = '600 30px "PingFang SC","Microsoft YaHei",sans-serif';
        var resLines = String(d.result || '').match(/.{1,20}/g) || [''];
        for (var li = 0; li < Math.min(3, resLines.length); li++) ctx.fillText(resLines[li], 56, 240 + li * 42);
        var y = 240 + Math.min(3, resLines.length) * 42 + 34;
        for (var i = 0; i < Math.min(10, d.rows.length); i++) {
          var r = d.rows[i];
          ctx.fillStyle = 'rgba(255,255,255,.045)';
          ctx.fillRect(56, y - 34, 608, 56);
          ctx.fillStyle = '#f0eadf';
          ctx.font = '500 25px "PingFang SC","Microsoft YaHei",sans-serif';
          ctx.fillText(String(r.name).slice(0, 18), 76, y + 3);
          ctx.fillStyle = '#e0a458';
          ctx.textAlign = 'right';
          ctx.fillText(String(r.score || '').slice(0, 16), 644, y + 3);
          ctx.textAlign = 'left';
          y += 68;
        }
        if (d.foot) { ctx.fillStyle = '#b6bdc8'; ctx.font = '400 22px "PingFang SC","Microsoft YaHei",sans-serif'; ctx.fillText(d.foot, 56, 884); }
        ctx.fillStyle = '#76808e'; ctx.font = '400 19px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillText('日期：' + d.date + ' · 小严23 斗地主', 56, 936);
        try { url = canvas.toDataURL('image/png'); } catch (e) { url = ''; }
      }
    } catch (e) { url = ''; }
    if (url) {
      showModal('战绩分享卡', '<div class="share-card-preview"><img class="share-card-img" src="' + url + '" alt="战绩分享卡"></div>' +
        '<div class="fhint">可长按或右键保存图片，也可以点下方按钮直接下载 PNG（不含账号等隐私信息）。</div>',
        [{ label: '下载 PNG', cls: 'primary', fn: function () {
          try { var a = document.createElement('a'); a.href = url; a.download = 'dizhu-card-' + Date.now() + '.png'; document.body.appendChild(a); a.click(); document.body.removeChild(a); toast('已下载战绩分享卡'); }
          catch (e) { toast('下载失败，可长按图片保存'); }
        } }, { label: '关闭', cls: 'ghost' }], true);
    } else {
      var txt = d.title + '\n' + d.result + '\n' + d.rows.map(function (r) { return r.name + '：' + r.score; }).join('\n') + (d.foot ? '\n' + d.foot : '') + '\n' + d.date;
      showModal('战绩分享卡（文字版）', '<p class="muted">当前环境不支持画布导出，已生成文字版战绩：</p><pre class="share-card-text">' + esc(txt) + '</pre>',
        [{ label: '复制文字', cls: 'primary', fn: function () { copyPlainText(txt, '已复制战绩卡文字'); } }, { label: '关闭', cls: 'ghost' }]);
    }
  }
  function shareCardBtn(G, board) {
    return { label: '战绩分享卡', cls: '', fn: function () { showShareCard(G, board); } };
  }

  /* ---------------- 结算 ---------------- */
  function playEndSound(G) {
    if (G.mode === 'ai') {
      var win0;
      if (Engine.isMatch2v2 && Engine.isMatch2v2(G)) win0 = (G.winTeam === 0);   /* 玩家 0 固定属于 team 0 */
      else win0 = (G.count === 4 && G.fourMode === '2v2') ? (G.winner % 2 === 0) : ((G.landlord === 0) === (G.winner === G.landlord));
      if (win0) winJingle(); else loseTone();
    } else winJingle();
  }
  function showResultModal(G) {
    if (G.endgame) {
      var eg = G.endgame, won = G.winner === 0;
      var stars = eg.stars || 0, si;
      var starHtml = '';
      for (si = 0; si < 3; si++) starHtml += '<span class="eg-star' + (si < stars ? ' on' : '') + '">★</span>';
      var title = won ? (eg.daily ? '每日残局挑战 · 通关' : '残局通关') : (eg.daily ? '每日残局挑战 · 未通关' : '残局失败');
      var dailyInfo = eg.daily ? dailyEndInfo() : null;
      var body = '<div class="res-row"><span>' + (eg.daily ? ('今日题目（' + esc(eg.dailyDate || '') + '）：') : '关卡：') + '<b>' + esc(eg.name) + '</b></span>' +
        (won ? '<span class="tag tg-good">通关</span>' : '<span class="tag tg-bad">未通关</span>') + '</div>' +
        '<div class="eg-result-stars">' + starHtml + '</div>' +
        '<div class="res-row"><span>出手 <b>' + (eg.plays || 0) + '</b> 手（目标 ≤ ' + eg.par + ' 手）· 用时 <b>' + (eg.elapsed || 0) + '</b> 秒</span></div>' +
        (eg.daily && dailyInfo ? '<div class="res-row"><span>每日挑战：连续 <b>' + dailyInfo.streak + '</b> 天 · 最高 <b>' + dailyInfo.bestStreak + '</b> 天</span></div>' : '') +
        (won ? '<div class="muted">评级：' + (stars === 3 ? '三星（≤ 目标手数）' : (stars === 2 ? '二星（多 1 手）' : '一星通关')) + '</div>'
          : '<div class="muted">电脑先出完了手牌，再试一次吧。</div>');
      var btns = [];
      var retryFn = function () { startEndgame(eg.id, eg.daily ? eg.dailyDate : ''); };
      if (won) {
        var nx = (typeof Endgames !== 'undefined') ? Endgames.nextOf(eg.id) : eg.id;
        if (!nx && typeof EndStudio !== 'undefined' && eg.custom) nx = EndStudio.nextOf(eg.id);
        if (!nx) nx = eg.id;
        if (!eg.daily) btns.push({ label: '下一关', cls: 'primary', fn: function () { startEndgame(nx); } });
        btns.push({ label: eg.daily ? '重试今日题目' : '重试本关', cls: eg.daily ? 'primary' : '', fn: retryFn });
      } else {
        btns.push({ label: eg.daily ? '重试今日题目' : '重试本关', cls: 'primary', fn: retryFn });
      }
      if (G.replay && G.replay.steps && G.replay.steps.length) {
        btns.push({ label: '复盘回放', cls: '', fn: function () { var cur = Engine.state(); openReplay(cur.replay, function () { showResultModal(Engine.state()); }); } });
      }
      btns.push(shareCardBtn(G));
      btns.push({ label: '返回残局列表', cls: 'ghost', fn: function () { Engine.clear(); App.clearGame(); nav('endgame'); render(); } });
      showModal(title, body, btns);
      return;
    }
    if (Engine.isArena && Engine.isArena(G)) {
      var aa = G.arena, llA = G.winSide === 'landlord';
      var titleA = (llA ? '地主胜' : '农民胜');
      var nextSp = (aa.nextSeatPlayer || G.seatPlayer || []).slice();
      var nextBn = aa.nextBench != null ? aa.nextBench : G.benchPlayer;
      var nextBenchName = (aa.players[nextBn] && aa.players[nextBn].name) || '';
      var humanNext = nextSp.indexOf(0) >= 0;
      var scoreTxtA = (G.deltas || []).map(function (d, i) {
        return esc(G.names[i] || ('玩家' + (i + 1))) + ' <b class="' + (d >= 0 ? 'good-t' : 'red-t') + '">' + (d > 0 ? '+' : '') + d + '</b>';
      }).join(' · ');
      var abtn = [];
      abtn.push({ label: humanNext ? ('继续下一局（第 ' + ((aa.round || 1) + 1) + ' 局）') : ('继续下一局（你候场 · 第 ' + ((aa.round || 1) + 1) + ' 局）'), cls: 'primary', fn: function () { startGame(Engine.arenaNextOpts(G)); } });
      if (G.replay && G.replay.steps && G.replay.steps.length) {
        abtn.push({ label: '复盘回放', cls: '', fn: function () { var cur = Engine.state(); openReplay(cur.replay, function () { showResultModal(Engine.state()); }); } });
      }
      abtn.push(shareCardBtn(G));
      abtn.push({ label: '结束擂台赛', cls: 'ghost', fn: function () { sel = []; Engine.clear(); App.clearGame(); nav(''); render(); } });
      showModal(ic('trophy') + '三人擂台赛 · 第 ' + (aa.round || 1) + ' 局结束 — ' + titleA,
        '<div class="res-row"><span>' + (llA ? '地主' : '农民') + '胜 · ' + esc(Engine.rulesLabel(G)) + '</span>' +
          '<span>底分 ' + G.base + ' × 倍数 <b>' + G.mult + '</b></span></div>' +
        (scoreTxtA ? '<div class="res-row">' + scoreTxtA + '</div>' : '') +
        arenaBoardHTML(G, false) +
        '<div class="muted">下一局候场：<b>' + esc(nextBenchName) + '</b>' + (humanNext ? '' : ' · 你本轮候场，下一局由电脑先打，可随时点「跳过本局」') + '</div>',
        abtn, true);
      return;
    }
    if (G.match && G.match.on) {
      var mm = G.match, m22 = mm.format === '2v2';
      var titleM, scoreLine, tagsM = '';
      if (m22) {
        titleM = ic('trophy') + Engine.teamLabel(G, G.winTeam) + '（' + Engine.teamNames(G, G.winTeam) + '）获胜';
        var td = G.teamDeltas || [0, 0];
        scoreLine = '<div class="res-row"><span>' + Engine.teamLabel(G, 0) + '（' + esc(Engine.teamNames(G, 0)) + '）<b class="' + (td[0] >= 0 ? 'good-t' : 'red-t') + '">' + (td[0] > 0 ? '+' : '') + td[0] + '</b></span> ' +
          '<span>' + Engine.teamLabel(G, 1) + '（' + esc(Engine.teamNames(G, 1)) + '）<b class="' + (td[1] >= 0 ? 'good-t' : 'red-t') + '">' + (td[1] > 0 ? '+' : '') + td[1] + '</b></span></div>';
        tagsM = (G.spring ? '<span class="tag tg-good">春天 +' + G.bidScore + ' 分</span>' : '') + (G.antiSpring ? '<span class="tag tg-good">反春 +' + G.bidScore + ' 分</span>' : '');
        scoreLine += '<div class="res-row"><span>叫分 <b>' + G.bidScore + '</b> 分 × <b>' + G.mult + '</b> 份 = <b>' + (G.bidScore * G.mult) + '</b> 分（农民不双倍；每个炸弹 / 春天 / 反春各加 1 份叫分）</span></div>';
      } else {
        var llm = G.winSide === 'landlord';
        titleM = llm ? '地主胜' : '农民胜';
        tagsM = (G.spring ? '<span class="tag tg-good">春天 ×2</span>' : '') + (G.antiSpring ? '<span class="tag tg-good">反春 ×2</span>' : '');
        scoreLine = '<div class="res-row">' + (G.deltas || []).map(function (d, i) {
          return esc(G.names[i] || ('玩家' + (i + 1))) + ' <b class="' + (d >= 0 ? 'good-t' : 'red-t') + '">' + (d > 0 ? '+' : '') + d + '</b>';
        }).join(' · ') + '</div>';
      }
      var logTailM = G.log.slice(-4).map(function (t) { return '<div class="res-log">· ' + esc(t) + '</div>'; }).join('');
      var mbtns = [];
      if (mm.over) {
        mbtns.push({ label: '再来一场（重置积分）', cls: 'primary', fn: function () { startGame(freshMatchOpts(G)); } });
      } else {
        mbtns.push({ label: '继续下一局（第 ' + (mm.round + 1) + '/' + mm.total + ' 局）', cls: 'primary', fn: function () { startGame(nextMatchRoundOpts(G)); } });
      }
      if (G.replay && G.replay.steps && G.replay.steps.length) {
        mbtns.push({ label: '复盘回放', cls: '', fn: function () { var cur = Engine.state(); openReplay(cur.replay, function () { showResultModal(Engine.state()); }); } });
      }
      mbtns.push(shareCardBtn(G));
      mbtns.push({ label: '返回首页', cls: 'ghost', fn: function () { closeModal(); nav(''); } });
      showModal((mm.over ? ic('flag') + '比赛结束 · 最终积分榜' : '第 ' + mm.round + ' / ' + mm.total + ' 局结束') + ' — ' + titleM,
        '<div class="res-row"><span>' + (m22 ? '2V2 红蓝搭档赛' : '标准 3 人个人赛') + ' · 第 <b>' + mm.round + ' / ' + mm.total + '</b> 局</span>' + tagsM + '</div>' +
        (m22
          ? '<div class="res-row"><span>叫分 <b>' + G.bidScore + '</b> × <b>' + G.mult + '</b> 份</span></div>'
          : '<div class="res-row"><span>底分 ' + G.base + ' × 倍数 <b>' + G.mult + '</b></span></div>') +
        scoreLine +
        matchBoardHTML(G, false) +
        '<div class="res-log-box">' + logTailM + '</div>',
        mbtns, true);
      return;
    }
    var is22 = G.count === 4 && G.fourMode === '2v2';
    var ll = G.winSide === 'landlord';
    var title = is22 ? (ic('trophy') + Engine.teamNames(G, G.winTeam) + ' 队胜') : (ll ? '地主胜' : '农民胜');
    var tags = (G.spring ? '<span class="tag tg-good">春天 ×2</span>' : '') + (G.antiSpring ? '<span class="tag tg-good">反春 ×2</span>' : '');
    var scoreTxt;
    if (G.count === 4 && G.deltas && G.deltas.length) {
      scoreTxt = G.deltas.map(function (d, i) {
        return esc(G.names[i] || ('玩家' + (i + 1))) + ' <b class="' + (d >= 0 ? 'good-t' : 'red-t') + '">' + (d > 0 ? '+' : '') + d + '</b>';
      }).join(' · ');
    } else {
      scoreTxt = G.mode === 'ai'
        ? '你的得分 <b class="' + (G.delta >= 0 ? 'good-t' : 'red-t') + '">' + (G.delta > 0 ? '+' : '') + G.delta + '</b>'
        : (G.landlord >= 0 ? '地主：<b>' + esc(G.names[G.landlord]) + '</b> · 胜者：<b>' + esc(G.names[G.winner]) + '</b>' : '');
    }
    var logTail = G.log.slice(-4).map(function (t) { return '<div class="res-log">· ' + esc(t) + '</div>'; }).join('');
    var rbtns = [{ label: '再来一局', cls: 'primary', fn: doRestart }];
    if (G.replay && G.replay.steps && G.replay.steps.length) {
      rbtns.push({ label: '复盘回放', cls: '', fn: function () { var cur = Engine.state(); openReplay(cur.replay, function () { showResultModal(Engine.state()); }); } });
    }
    rbtns.push(shareCardBtn(G));
    rbtns.push({ label: '返回首页', cls: 'ghost', fn: function () { nav(''); } });
    showModal(title,
      '<div class="res-row"><span>底分 ' + G.base + ' × 倍数 <b>' + G.mult + '</b></span>' + tags + '</div>' +
      (scoreTxt ? '<div class="res-row">' + scoreTxt + '</div>' : '') +
      '<div class="res-log-box">' + logTail + '</div>',
      rbtns);
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    if (!app) app = $('app');
    applyTheme();
    var v = currentView();
    var G = Engine.state();
    if (v === 'game' && !G) { v = 'menu'; }
    if (v !== 'game' && aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    if (v !== 'pdk' && pdkAiTimer) { clearTimeout(pdkAiTimer); pdkAiTimer = null; }
    if (v === 'menu') app.innerHTML = viewMenu();
    else if (v === 'names') app.innerHTML = viewNames();
    else if (v === 'settings') app.innerHTML = viewSettings();
    else if (v === 'about') app.innerHTML = viewAbout();
    else if (v === 'endgame') app.innerHTML = viewEndgame();
    else if (v === 'studio') app.innerHTML = viewStudio();
    else if (v === 'career') app.innerHTML = viewCareer();
    else if (v === 'more') app.innerHTML = viewMore();
    else if (v === 'pdk') app.innerHTML = viewPdkGame();
    else if (v === 'pdknet' || v === 'pdkroom' || v === 'pdkplay') app.innerHTML = (typeof PdkOnline !== 'undefined') ? PdkOnline.view(v) : '';
    else if (v === 'net') app.innerHTML = (typeof Online !== 'undefined') ? Online.viewNet() : '';
    else if (v === 'room') app.innerHTML = (typeof Online !== 'undefined') ? Online.viewRoom() : '';
    else app.innerHTML = viewGame();
    afterRender(v);
  }
  function afterRender(v) {
    if (v === 'pdk') { pdkAfterRender(); return; }
    if (v === 'pdknet' || v === 'pdkroom' || v === 'pdkplay') { if (typeof PdkOnline !== 'undefined' && PdkOnline.afterRender) PdkOnline.afterRender(v); return; }
    if (v !== 'game') return;
    var G = Engine.state();
    if (!G) return;
    if (G.mode === 'online') {
      if (typeof Online !== 'undefined') Online.afterRender(G);
      return;
    }
    if (G.mode === 'hotseat' && G.hs && G.hs.stage === 'handoff') { sel = []; resetHintCycle(); }
    if (G.phase === 'over') {
      App.persistGame();   /* 结束即清掉本地进行中存档 */
      if (overShownTs !== G.ts) {
        overShownTs = G.ts;
        if (G.endgame && G.endgame.startedAt) {
          var eg = G.endgame;
          eg.elapsed = Math.max(1, Math.round((Date.now() - eg.startedAt) / 1000));
          var egWon = G.winner === 0;
          eg.won = egWon;
          if (egWon) {
            var eStars = eg.plays <= eg.par ? 3 : (eg.plays <= eg.par + 1 ? 2 : 1);
            eg.stars = eStars;
            var recAll = App.S.endRecords || (App.S.endRecords = {});
            var oldRec = recAll[eg.id];
            if (!oldRec || eStars > oldRec.stars || (eStars === oldRec.stars && (eg.elapsed < oldRec.time || (eg.elapsed === oldRec.time && eg.plays < oldRec.plays)))) {
              recAll[eg.id] = { stars: eStars, time: eg.elapsed, plays: eg.plays };
              App.saveSet();
            }
          } else eg.stars = 0;
          updateDailyEnd(eg, egWon, eg.stars || 0);
        }
        App.recordGame(G);
        playEndSound(G);
        showResultModal(G);
      }
      return;
    }
    App.persistGame();
    scheduleAI();
  }

  /* ---------------- 事件 ---------------- */
  function toggleCard(id) {
    if (currentView() === 'pdk') { pdkToggleCard(id); return; }
    var G = Engine.state();
    if (!G || G.phase !== 'play') return;
    if (isSpectatorView(G) || viewingSeat(G) !== G.turn) return;
    var ix = sel.indexOf(id);
    if (ix >= 0) sel.splice(ix, 1); else sel.push(id);
    resetHintCycle();
    beep(500, 0.035, 'sine', 0.02);
    render();
  }

  /* ---------------- 滑动选牌（手机手指滑动 / 电脑鼠标拖动） ----------------
     按住一张手牌横向划过：按划过范围连续选中；松手时如果这个范围还不是合法牌型，
     会智能补成「包含已划中牌的最小可出牌型」（最多自动补 2 张，例如补成顺子 / 三带一 / 三带对），
     一步选中整手牌。如果按下的牌已经是选中状态，滑过的牌会被放下（取消选中），不会重新智能补牌。
     单击仍然是原来的逐张点选。 */
  var dragState = null;
  var suppressCardClick = false;
  var suppressTimer = null;

  function handCardEls() {
    return Array.prototype.slice.call(document.querySelectorAll('.dz-me .hand .card[data-cid]'));
  }
  function applyDragSel() {
    if (!dragState) return;
    var a = Math.min(dragState.anchor, dragState.cur), b = Math.max(dragState.anchor, dragState.cur);
    var rangeSet = {}, i;
    for (i = a; i <= b; i++) rangeSet[Number(dragState.els[i].getAttribute('data-cid'))] = 1;
    var out = [];
    if (dragState.mode === 'remove') {
      for (i = 0; i < dragState.initial.length; i++) if (!rangeSet[dragState.initial[i]]) out.push(dragState.initial[i]);
    } else {
      var have = {};
      for (i = 0; i < dragState.initial.length; i++) { out.push(dragState.initial[i]); have[dragState.initial[i]] = 1; }
      for (var cid in rangeSet) if (!have[cid]) out.push(Number(cid));
    }
    dragState.sel = out;
    var onSet = {};
    for (i = 0; i < out.length; i++) onSet[out[i]] = 1;
    for (i = 0; i < dragState.els.length; i++) {
      var id = Number(dragState.els[i].getAttribute('data-cid'));
      dragState.els[i].classList.toggle('sel', !!onSet[id]);
    }
  }
  function smartComplete(G, seat, ids) {
    if (!ids || !ids.length) return ids;
    var prev = G.last ? G.last.interp : null;
    if (Engine.canPlay(G, seat, ids).ok) return ids;
    try {
      if (typeof AI === 'undefined' || !AI.genMoves) return ids;
      var moves = AI.genMoves(G, seat, prev);
      var want = {}, i, j;
      for (i = 0; i < ids.length; i++) want[ids[i]] = 1;
      var best = null, bestExtra = 99, bestMain = 99;
      for (i = 0; i < moves.length; i++) {
        var m = moves[i], has = 0;
        for (j = 0; j < m.cards.length; j++) if (want[m.cards[j].id] !== undefined) has++;
        if (has !== ids.length) continue;          /* 必须完整包含划中的牌 */
        var extra = m.cards.length - ids.length;
        if (extra <= 0 || extra > 2) continue;      /* 只补 1~2 张，避免乱补 */
        if (extra < bestExtra || (extra === bestExtra && m.interp.main < bestMain)) {
          best = m; bestExtra = extra; bestMain = m.interp.main;
        }
      }
      if (best) return best.cards.map(function (c) { return c.id; });
    } catch (e) {}
    return ids;
  }
  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var t0 = e.target;
    var el0 = t0 && t0.closest ? t0.closest('.dz-me .hand .card[data-cid]') : null;
    if (currentView() === 'pdk') {
      /* 跑得快：长按手牌放大预览（不影响点选出牌） */
      if (!el0) return;
      var PG = (typeof Pdk !== 'undefined') ? Pdk.state() : null;
      if (!PG || !PG.hands || !PG.hands[0]) return;
      var pcid = Number(el0.getAttribute('data-cid'));
      if (peekTimer) clearTimeout(peekTimer);
      peekShown = false;
      peekTimer = setTimeout(function () {
        peekTimer = null;
        var PG2 = (typeof Pdk !== 'undefined') ? Pdk.state() : null;
        if (!PG2 || !PG2.hands || !PG2.hands[0]) return;
        var arr = PG2.hands[0];
        for (var i = 0; i < arr.length; i++) if (arr[i].id === pcid) { showCardPeek(arr[i], null); peekShown = true; break; }
      }, 420);
      return;
    }
    if (currentView() !== 'game') return;
    var t = t0;
    var el = el0;
    if (!el) return;
    var G = Engine.state();
    if (!G || G.phase !== 'play' || isSpectatorView(G) || viewingSeat(G) !== G.turn) return;
    var els = handCardEls();
    var idx = els.indexOf(el);
    if (idx < 0) return;
    suppressCardClick = false;
    var cid0 = Number(el.getAttribute('data-cid'));
    dragState = {
      pid: e.pointerId, els: els, anchor: idx, cur: idx,
      initial: sel.slice(), mode: sel.indexOf(cid0) >= 0 ? 'remove' : 'add',
      x: e.clientX || 0, y: e.clientY || 0, moved: false, sel: [cid0]
    };
    if (peekTimer) clearTimeout(peekTimer);
    peekShown = false;
    peekTimer = setTimeout(function () {
      peekTimer = null;
      if (!dragState || dragState.moved) return;
      var G2 = Engine.state();
      if (!G2) return;
      var vs = viewingSeat(G2);
      var arr = (vs >= 0 && G2.hands[vs]) || [];
      for (var i = 0; i < arr.length; i++) if (arr[i].id === cid0) { showCardPeek(arr[i], G2); peekShown = true; break; }
    }, 420);
  }
  function onPointerMove(e) {
    if (!dragState) return;
    if (e.pointerId !== dragState.pid) return;
    var dx = (e.clientX || 0) - dragState.x, dy = (e.clientY || 0) - dragState.y;
    if (!dragState.moved) {
      if (dx * dx + dy * dy < 49) return;   /* 7px 以内算点击 */
      dragState.moved = true;
      if (peekTimer) { clearTimeout(peekTimer); peekTimer = null; }
      if (peekShown || (peekEl && peekEl.classList.contains('show'))) hideCardPeek();
    }
    var cardEl = null;
    if (document.elementFromPoint) {
      var under = document.elementFromPoint(e.clientX, e.clientY);
      cardEl = under && under.closest ? under.closest('.dz-me .hand .card[data-cid]') : null;
    }
    if (cardEl) {
      var i = dragState.els.indexOf(cardEl);
      if (i >= 0) dragState.cur = i;
    } else if (dragState.els.length) {
      /* 滑出手牌区域：按横向位置夹到最左 / 最右一张 */
      var r0 = dragState.els[0].getBoundingClientRect(), r1 = dragState.els[dragState.els.length - 1].getBoundingClientRect();
      if (e.clientX <= r0.left) dragState.cur = 0;
      else if (e.clientX >= r1.right) dragState.cur = dragState.els.length - 1;
    }
    applyDragSel();
    if (e.cancelable) e.preventDefault();
  }
  function endDrag(e, cancelled) {
    var wasPeek = peekShown;
    if (peekTimer) { clearTimeout(peekTimer); peekTimer = null; }
    if (peekShown || (peekEl && peekEl.classList.contains('show'))) hideCardPeek();
    if (!dragState) return;
    if (e && e.pointerId !== undefined && e.pointerId !== dragState.pid) return;
    var d = dragState;
    dragState = null;
    if (cancelled) { render(); return; }
    if (!d.moved) {
      if (wasPeek) {
        suppressCardClick = true;
        if (suppressTimer) clearTimeout(suppressTimer);
        suppressTimer = setTimeout(function () { suppressCardClick = false; }, 350);
      }
      return;   /* 单击：交给 click 事件逐张点选 */
    }
    suppressCardClick = true;
    if (suppressTimer) clearTimeout(suppressTimer);
    suppressTimer = setTimeout(function () { suppressCardClick = false; }, 350);
    var G = Engine.state();
    if (!G) return;
    if (isSpectatorView(G) || viewingSeat(G) !== G.turn) { render(); return; }
    if (d.mode === 'remove') sel = d.sel;
    else sel = smartComplete(G, G.turn, d.sel);
    resetHintCycle();
    beep(d.mode === 'remove' ? 360 : 520, 0.04, 'sine', 0.02);
    render();
  }
  function onPointerUp(e) {
    if (!dragState) {
      var wasPeek = peekShown;
      if (peekTimer) { clearTimeout(peekTimer); peekTimer = null; }
      if (peekShown || (peekEl && peekEl.classList.contains('show'))) hideCardPeek();
      if (wasPeek) {
        suppressCardClick = true;
        if (suppressTimer) clearTimeout(suppressTimer);
        suppressTimer = setTimeout(function () { suppressCardClick = false; }, 350);
      }
      return;
    }
    endDrag(e, false);
  }
  function onPointerCancel(e) {
    if (!dragState) {
      if (peekTimer) { clearTimeout(peekTimer); peekTimer = null; }
      hideCardPeek();
      return;
    }
    endDrag(e, true);
  }

  function onSeg(el) {
    var S = App.S;
    var k = el.getAttribute('data-seg'), v = el.getAttribute('data-val');
    if (el.disabled) return;
    if (k === 'count') v = Number(v);
    if (k === 'aiCount') v = (v === 'true' || v === true);
    if (['mode', 'count', 'fourMode', 'rule', 'tingType', 'tingPublicMode', 'twoRule', 'aiLevel', 'aiSpeed', 'theme', 'matchFormat', 'matchSide', 'cardSize', 'handSort', 'aiCount', 'hintLevel'].indexOf(k) < 0) return;
    if (k === 'matchSide' && App.S.mode === 'ai') return;
    S[k] = v;
    App.saveSet();
    beep(560, 0.04, 'triangle', 0.035);
    render();
  }
  function toggleSwitch(key) {
    if (key === 'sound') App.S.sound = !App.S.sound;
    else if (key === 'showCounter') App.S.showCounter = (App.S.showCounter === false);
    else if (key === 'counterKeyOnly') App.S.counterKeyOnly = (App.S.counterKeyOnly !== true);
    else if (key === 'counterProb') App.S.counterProb = (App.S.counterProb === false);
    else if (key === 'aiCount') App.S.aiCount = (App.S.aiCount === false);
    else if (key === 'quickChat') App.S.quickChat = (App.S.quickChat === false);
    else if (key === 'matchOn') { App.S.matchOn = !(App.S.matchOn === true); if (App.S.matchOn) App.S.arenaOn = false; }
    else if (key === 'arenaOn') { App.S.arenaOn = !(App.S.arenaOn === true); if (App.S.arenaOn) App.S.matchOn = false; }
    else if (['optTriple2', 'optFour2', 'optForceCall', 'opt4Triple1', 'opt4Triple2', 'opt4Four2', 'opt4Plane1', 'opt4Plane2', 'opt4Joker2', 'opt4Joker3', 'tingSoftBomb', 'tingFiveBomb'].indexOf(key) >= 0) App.S[key] = (App.S[key] === false);
    App.saveSet();
    render();
  }
  function onInput(e) {
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-studio-field')) {
      var fld = t.getAttribute('data-studio-field');
      var se = studioEnsure();
      if (fld === 'name') se.name = String(t.value || '').slice(0, 12);
      else if (fld === 'desc') se.desc = String(t.value || '').slice(0, 80);
      else if (fld === 'par') { var spv = parseInt(String(t.value || '').replace(/[^\d]/g, ''), 10); if (!isNaN(spv)) se.par = Math.max(1, Math.min(99, spv)); }
      return;
    }
    if (typeof PdkOnline !== 'undefined' && PdkOnline.onInput && PdkOnline.onInput(e)) return;
    if (t && t.getAttribute && t.getAttribute('data-name') !== null) {
      var ix = Number(t.getAttribute('data-name'));
      if (ix >= 0 && ix < 4) { App.S.hotNames[ix] = String(t.value || '').slice(0, 8); App.saveSet(); }
    }
    if (t && t.getAttribute && t.getAttribute('data-match-rounds') !== null) {
      var v = parseInt(String(t.value || '').replace(/[^\d]/g, ''), 10);
      if (!isNaN(v)) { App.S.matchRounds = Math.max(1, Math.min(99, v)); App.saveSet(); }
    }
    if (t && t.getAttribute && t.getAttribute('data-pdk-match-rounds') !== null) {
      var pv = parseInt(String(t.value || '').replace(/[^\d]/g, ''), 10);
      if (!isNaN(pv)) { var O = pdkOpt(); O.matchRounds = Math.max(1, Math.min(99, pv)); App.saveSet(); }
    }
  }

  function onAct(act) {
    var G = Engine.state();
    var S = App.S;
    if (act === 'preset-save') { savePresetFromUI(); return; }
    if (act === 'ctr-key') { S.counterKeyOnly = !(S.counterKeyOnly === true); App.saveSet(); render(); return; }
    if (act === 'arena-skip') { arenaSkip(); return; }
    if (act === 'start') { onStartClick(); return; }
    if (act === 'resume') { sel = []; nav('game'); render(); return; }
    if (act === 'start-hotseat') { submitNames(); return; }
    if (act === 'hs-ready') { hsReady(); return; }
    if (act === 'play') { doPlay(); return; }
    if (act === 'pass') { doPass(); return; }
    if (act === 'hint') { doHint(); return; }
    if (act === 'clear-sel') { sel = []; resetHintCycle(); render(); return; }
    if (act === 'restart') { doRestart(); return; }
    if (act === 'go-menu') { closeModal(); nav(''); return; }
    if (act === 'rules') {
      showModal('玩法与牌型说明', rulesHTML(), [{ label: '知道了', cls: 'primary' }]);
      return;
    }
    if (act === 'logo-home') {
      var v = currentView();
      if (v === 'menu') return;
      if (v === 'pdknet' || v === 'pdkroom' || v === 'pdkplay') {
        if (typeof PdkOnline !== 'undefined' && PdkOnline.confirmLeave) { PdkOnline.confirmLeave(); return; }
      }
      var on = (typeof Online !== 'undefined') ? Online.state() : null;
      if ((v === 'net' || v === 'room') && on) { Online.confirmLeave(); return; }
      if (v === 'pdk' && typeof Pdk !== 'undefined') {
        var PG = Pdk.state();
        if (PG && PG.phase === 'play') {
          showModal('离开跑得快？', '<p class="muted">回首页后本局进度会保留，可在「征战 → 更多模式 → 跑得快」点「继续跑得快」恢复；也可以退出并清空本局。</p>',
            [{ label: '回首页（保留进度）', cls: 'primary', fn: function () { if (pdkAiTimer) { clearTimeout(pdkAiTimer); pdkAiTimer = null; } pdkSel = []; nav(''); render(); } },
             { label: '退出并清空本局', cls: 'danger', fn: function () { if (pdkAiTimer) { clearTimeout(pdkAiTimer); pdkAiTimer = null; } Pdk.clear(); pdkSel = []; nav(''); render(); } },
             { label: '继续对局', cls: 'ghost' }]);
          return;
        }
        if (pdkAiTimer) { clearTimeout(pdkAiTimer); pdkAiTimer = null; }
        Pdk.clear(); pdkSel = []; closeModal(); nav(''); render(); return;
      }
      if (v === 'game' && G) {
        if (G.mode === 'online') { if (typeof Online !== 'undefined') Online.confirmLeave(); return; }
        if (G.phase !== 'over') {
          showModal('退出对局？', '<p class="muted">返回首页会清空当前对局进度（人机 / 同屏都一样），确定回到斗地主首页吗？</p>',
            [{ label: '退出并回首页', cls: 'danger', fn: function () { sel = []; Engine.clear(); App.clearGame(); nav(''); render(); } },
             { label: '继续对局', cls: 'ghost' }]);
          return;
        }
        sel = []; Engine.clear(); App.clearGame(); nav(''); render(); return;
      }
      closeModal(); nav(''); return;
    }
    if (act === 'quit-game') {
      if (G && G.mode === 'online') { if (typeof Online !== 'undefined') Online.confirmLeave(); return; }
      if (!G || G.phase === 'over') { Engine.clear(); App.clearGame(); nav(''); return; }
      showModal('退出对局？', '<p class="muted">退出后本局进度会清空（人机 / 同屏都一样），确定回到首页吗？</p>',
        [{ label: '退出对局', cls: 'danger', fn: function () { sel = []; Engine.clear(); App.clearGame(); nav(''); render(); } },
         { label: '继续对局', cls: 'ghost' }]);
      return;
    }
    if (act === 'clear-stats') {
      showModal('清空战绩？', '<p class="muted">对局总数、胜负与最高倍数都会清零，且不可恢复。</p>',
        [{ label: '清空', cls: 'danger', fn: function () { App.clearStats(); render(); toast('战绩已清空'); } },
         { label: '取消', cls: 'ghost' }]);
      return;
    }
    if (act === 'reset-settings') {
      showModal('恢复默认设置？', '<p class="muted">配色、默认开局参数、音效、AI 节奏都会回到初始默认值（战绩不受影响）。</p>',
        [{ label: '恢复默认', cls: 'primary', fn: function () { App.resetSettings(); render(); toast('已恢复默认设置'); } },
         { label: '取消', cls: 'ghost' }]);
      return;
    }
    if (act === 'export-stats') {
      try {
        var txt = JSON.stringify({ stats: App.stats, settings: App.S }, null, 2);
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt);
        toast('已复制战绩与设置到剪贴板');
      } catch (e) { toast('复制失败，可截图保存'); }
      return;
    }
  }

  function onClick(e) {
    var t = e.target;
    if (t === $('modalMask')) { if (!modalSticky) closeModal(); return; }
    if (!t || !t.closest) return;
    var pApply = t.closest('[data-preset-apply]');
    if (pApply && !pApply.disabled) { applyPresetLocal(Number(pApply.getAttribute('data-preset-apply'))); return; }
    var pDel = t.closest('[data-preset-del]');
    if (pDel) {
      var di = Number(pDel.getAttribute('data-preset-del'));
      var dp = (App.S.rulePresets || [])[di];
      if (dp) showModal('删除规则方案？', '<p class="muted">将删除已保存的方案「' + esc(dp.name) + '」，不影响当前设置。</p>',
        [{ label: '删除', cls: 'danger', fn: function () { App.S.rulePresets.splice(di, 1); App.saveSet(); render(); toast('已删除方案：' + dp.name); } },
         { label: '取消', cls: 'ghost' }]);
      return;
    }
    var ctrEl = t.closest('[data-ctr]');
    if (ctrEl) { onCtrClick(ctrEl.getAttribute('data-ctr')); return; }
    var stEl = t.closest('[data-studio-act]');
    if (stEl) { if (!stEl.disabled) onStudioAct(stEl.getAttribute('data-studio-act'), stEl.getAttribute('data-r'), stEl.getAttribute('data-id')); return; }
    var stAi = t.closest('[data-studio-ai]');
    if (stAi) { studioSyncInputs(); studioEnsure().ai = stAi.getAttribute('data-studio-ai'); render(); return; }
    var stDaily = t.closest('[data-studio-daily]');
    if (stDaily) { studioSyncInputs(); var se = studioEnsure(); se.inDaily = !(se.inDaily === true); render(); return; }
    if (typeof PdkOnline !== 'undefined' && PdkOnline.onClick && PdkOnline.onClick(e)) return;
    var pmset = t.closest('[data-pdk-match-set]');
    if (pmset && !pmset.disabled) {
      var pnr = Number(pmset.getAttribute('data-pdk-match-set'));
      if (pnr >= 1 && pnr <= 99) { var pO = pdkOpt(); pO.matchRounds = pnr; App.saveSet(); beep(560, 0.04, 'triangle', 0.035); render(); return; }
    }
    var mset = t.closest('[data-match-set]');
    if (mset && !mset.disabled) {
      var nr = Number(mset.getAttribute('data-match-set'));
      if (nr >= 1 && nr <= 99) { App.S.matchRounds = nr; App.saveSet(); beep(560, 0.04, 'triangle', 0.035); render(); return; }
    }
    var rpEl = t.closest('[data-rp]');
    if (rpEl) { if (!rpEl.disabled) onReplayClick(rpEl); return; }
    var pel = t.closest('[data-pdk-act],[data-pdk-seg],[data-pdk-toggle]');
    if (pel) {
      if (pel.disabled) return;
      if (pel.hasAttribute('data-pdk-act')) { onPdkAct(pel.getAttribute('data-pdk-act')); return; }
      if (pel.hasAttribute('data-pdk-seg')) { onPdkSeg(pel.getAttribute('data-pdk-seg'), pel.getAttribute('data-pdk-val')); return; }
      if (pel.hasAttribute('data-pdk-toggle')) { onPdkToggle(pel.getAttribute('data-pdk-toggle')); return; }
    }
    var el = t.closest('[data-cid],[data-act],[data-nav],[data-bid],[data-seg],[data-mode],[data-toggle]');
    if (!el) return;
    if (el.hasAttribute('data-act')) {
      var act0 = el.getAttribute('data-act');
      if (act0 === 'start-eg') { startEndgame(el.getAttribute('data-eg'), el.getAttribute('data-daily') || ''); return; }
    }
    if (el.hasAttribute('data-cid')) {
      if (suppressCardClick) { suppressCardClick = false; return; }
      toggleCard(Number(el.getAttribute('data-cid'))); return;
    }
    if (el.disabled) return;
    if (el.hasAttribute('data-nav')) { closeModal(); nav(el.getAttribute('data-nav')); return; }
    if (el.hasAttribute('data-mode')) {
      App.S.mode = el.getAttribute('data-mode'); App.saveSet(); beep(560, 0.04, 'triangle', 0.035); render(); return;
    }
    if (el.hasAttribute('data-seg')) { onSeg(el); return; }
    if (el.hasAttribute('data-toggle')) { toggleSwitch(el.getAttribute('data-toggle')); return; }
    if (el.hasAttribute('data-bid')) { doBid(el.getAttribute('data-bid')); return; }
    if (el.hasAttribute('data-act')) { onAct(el.getAttribute('data-act')); return; }
  }

  function bind() {
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('contextmenu', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest('.hand .card')) e.preventDefault();
    });
  }

  return {
    bind: bind, render: render, toast: toast, closeModal: closeModal, modalOpen: modalOpen,
    showModal: showModal, resetSel: function () { sel = []; }, openReplay: openReplay, icon: ic,
    cardHTML: cardHTML, showShareCard: showShareCard, showPdkShareCard: showPdkShareCard, esc: esc
  };
})();