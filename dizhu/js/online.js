/* ============ 斗地主 · 联机对战（房主权威 + 公共信令加密传输） ============
   页面纯静态；传输走 Net（MQTT over WSS，公共 broker 只看到密文）。
   房主（座位 0）的浏览器运行权威 Engine 逻辑；其他玩家只发送意图（叫地主 / 出牌 / 过），
   房主用 Engine 校验后广播公共状态，并把各自手牌 + 记牌器单独发到各自座位主题（按座位 token 加密）。
   入口：开始菜单「联机对战」→ #net；房间大厅 #room；对局复用 #game（mode = 'online'）。 */
var Online = (function () {
  'use strict';

  var LS_SESSION = 'xy23dizhu.net.session.v1';
  var LS_HOST = 'xy23dizhu.net.host.v1';
  var OVER_SEC = 30;              /* 结算后「继续 / 离开」选择倒计时（秒），到时未选择视为离开 */
  var HEARTBEAT_MS = 3000;
  var OFFLINE_MS = 9500;
  var HOST_OFFLINE_MS = 9000;
  var HOST_GONE_MS = 45000;
  var TIMEOUT_CHOICES = [15, 30, 45, 60];

  var R = null;                   /* 当前联机会话运行时 */
  var inited = false;
  var uiTimer = null;
  var overModalOpen = false;
  var overSig = '';
  var settingsModalOpen = false;
  var lastBanner = '';
  var netNotice = '';             /* 联机入口页的提示（如加入被拒绝的原因），重新发起时清空 */
  var pubChain = Promise.resolve();   /* 广播串行队列：保证同一房间的广播按调用顺序发出，不因加密异步而乱序 */
  var boardInfo = null;           /* 最近一次积分榜（房主结束比赛 / 有玩家退出比赛时展示） */
  var inviteCode = '';            /* 分享链接带来的房间码（?join=123456） */
  var QUICK_PHRASES = [
    '快点吧，等得花儿都谢了', '打得漂亮', '队友顶住，别急', '不要走，决战到天亮',
    '稳住，我们能赢', '你这牌出得有点东西', '哈哈哈', '辛苦啦，再来一局', '抱歉，刚才手滑了', '好牌'
  ];
  var QUICK_EMOJIS = ['😀', '😂', '🤔', '👍', '👏', '😅', '😎', '😭', '🔥', '🎉', '🙏', '🐶'];
  var CHAT_MAX = 40;
  var CHAT_GAP_MS = 450;
  function chatAllowed() { return !(window.App && App.S && App.S.quickChat === false); }
  function cleanChatText(s) { return String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, CHAT_MAX); }
  function oic(name) { return (typeof UI !== 'undefined' && UI.icon) ? UI.icon(name) : ''; }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function now() { return Date.now(); }
  function $(id) { return document.getElementById(id); }
  function cleanName(s) {
    s = String(s || '').replace(/[<>]/g, '').trim().slice(0, 8);
    return s;
  }
  function toast(m) { try { UI.toast(m); } catch (e) {} }

  /* ---------------- 积分与积分榜 ---------------- */
  /* 单局某座位的积分变化：底分 × 倍数；3 人局地主输赢为农民的 2 倍，2 人局 1 倍；零和 */
  function roundDelta(G, seat) {
    if (!G) return 0;
    if (Array.isArray(G.playerDeltas) && G.playerDeltas[seat] != null) return Number(G.playerDeltas[seat]) || 0;
    if (Array.isArray(G.deltas) && G.deltas[seat] != null) return Number(G.deltas[seat]) || 0;
    var stake = (G.base || 1) * (G.mult || 1);
    if (G.count === 4 && G.fourMode === '2v2') {
      var wt = G.winTeam >= 0 ? G.winTeam : (G.winner % 2);
      return (seat % 2) === wt ? stake : -stake;
    }
    if (G.count === 4) {
      var llw4 = G.winSide === 'landlord', isLL4 = seat === G.landlord;
      return isLL4 ? (llw4 ? stake * 3 : -stake * 3) : (llw4 ? -stake : stake);
    }
    var llWin = G.winSide === 'landlord';
    var isLL = seat === G.landlord;
    if (G.count === 2) return (isLL === llWin) ? stake : -stake;
    return isLL ? (llWin ? stake * 2 : -stake * 2) : (llWin ? -stake : stake);
  }
  function roundDeltas(G) {
    var a = [], n = G ? ((G.match && G.match.on && G.match.format === '2v2') ? G.match.players.length : G.count) : 0;
    for (var i = 0; i < n; i++) a.push(roundDelta(G, i));
    return a;
  }
  function makeBoard(names, scores, reason, title, match) {
    var rows = [], i;
    if (match && match.on && match.format === '2v2') {
      var lab0 = match.side === 'blue' ? '蓝方' : '红方';
      var lab1 = match.side === 'blue' ? '红方' : '蓝方';
      var sc0 = (scores && scores[0] !== 0 && scores[0] != null) ? scores[0] : ((scores && scores[2]) || 0);
      var sc1 = (scores && scores[1] !== 0 && scores[1] != null) ? scores[1] : ((scores && scores[3]) || 0);
      var n0 = (match.players && match.players[0] && match.players[0].name) || names[0] || '玩家1';
      var n1 = (match.players && match.players[1] && match.players[1].name) || names[1] || '玩家2';
      var n2 = (match.players && match.players[2] && match.players[2].name) || names[2] || '玩家3';
      var n3 = (match.players && match.players[3] && match.players[3].name) || names[3] || '玩家4';
      rows.push({ seat: 0, name: lab0 + '（' + n0 + ' & ' + n2 + '）', score: Number(sc0) || 0 });
      rows.push({ seat: 1, name: lab1 + '（' + n1 + ' & ' + n3 + '）', score: Number(sc1) || 0 });
      rows.sort(function (a, b) { return b.score - a.score || a.seat - b.seat; });
      for (i = 0; i < rows.length; i++) rows[i].rank = i + 1;
      return { title: title || '积分榜', reason: reason || '', rows: rows, at: now(), team: true };
    }
    for (i = 0; i < names.length; i++) {
      if (!names[i]) continue;
      rows.push({ seat: i, name: names[i], score: Number(scores && scores[i]) || 0 });
    }
    rows.sort(function (a, b) { return b.score - a.score || a.seat - b.seat; });
    for (i = 0; i < rows.length; i++) rows[i].rank = i + 1;
    return { title: title || '积分榜', reason: reason || '', rows: rows, at: now() };
  }
  function boardHTML(board) {
    if (!board || !board.rows || !board.rows.length) return '';
    var rows = board.rows.map(function (r, i) {
      var txt = r.score > 0 ? ('+' + r.score) : String(r.score);
      var cls = r.score > 0 ? 'plus' : (r.score < 0 ? 'minus' : '');
      return '<div class="bd-row' + (R && r.seat === R.mySeat ? ' me' : '') + '">' +
        '<span class="bd-rank">' + (i + 1) + '</span>' +
        '<span class="bd-name">' + esc(r.name) + '</span>' +
        '<span class="bd-score ' + cls + '">' + txt + '</span></div>';
    }).join('');
    return '<div class="board-box">' +
      (board.title ? '<div class="bd-title">' + esc(board.title) + '</div>' : '') +
      (board.reason ? '<div class="fhint">' + esc(board.reason) + '</div>' : '') +
      '<div class="bd-list">' + rows + '</div></div>';
  }
  function showBoardModal(board, title) {
    if (!board) return;
    var body = boardHTML(board) + '<div class="fhint">按累计积分从高到低排列；正数为赢分，负数为输分，默认从 0 分开始累计。</div>';
    try { UI.showModal(title || board.title || '积分榜', body, [{ label: '知道了', cls: 'primary' }], true); } catch (e) {}
  }
  function hostNames() {
    var a = [];
    for (var i = 0; i < 4; i++) a.push(R && R.seats[i] && R.seats[i].token ? (R.seats[i].name || ('玩家' + (i + 1))) : '');
    return a;
  }
  function hostMatchForBoard() {
    var G = null; try { G = Engine.state(); } catch (e) {}
    if (G && G.match && G.match.on) return G.match;
    if (R && R.pendingMatch && R.pendingMatch.on) return R.pendingMatch;
    if (R && R.config && R.config.matchOn && R.config.matchFormat === '2v2') return { on: true, format: '2v2', side: R.config.matchSide };
    return null;
  }
  function guestMatchForBoard() {
    var G = null; try { G = Engine.state(); } catch (e) {}
    if (G && G.match && G.match.on) return G.match;
    if (G && G.pubG && G.pubG.match && G.pubG.match.on) return G.pubG.match;
    if (R && R.pubG && R.pubG.match && R.pubG.match.on) return R.pubG.match;
    return null;
  }
  function hostMakeBoard(reason, title) {
    return makeBoard(hostNames(), (R && R.scores) || [0, 0, 0, 0], reason, title, hostMatchForBoard());
  }
  function guestNames() {
    var a = [];
    for (var i = 0; i < 4; i++) {
      var s = R && R.seats && R.seats[i];
      var occ = s && (s.occupied !== undefined ? s.occupied : !!s.token);
      a.push(occ ? (s.name || ('玩家' + (i + 1))) : '');
    }
    return a;
  }
  function guestMakeBoard(reason, title) {
    return makeBoard(guestNames(), (R && R.scores) || [0, 0, 0, 0], reason, title, guestMatchForBoard());
  }
  function roomScoresHTML() {
    if (!R || !R.config) return '';
    var names = R.role === 'host' ? hostNames() : guestNames();
    var m = R.role === 'host' ? hostMatchForBoard() : guestMatchForBoard();
    var b = makeBoard(names, R.scores || [0, 0, 0, 0], '', '', m);
    if (!b.rows.length) return '<div class="fhint">暂无玩家积分</div>';
    return boardHTML(b) + '<div class="fhint">' + (b.team
      ? '比赛 2V2：按红蓝双方累计积分；底分为叫分，每个炸弹 / 春天 / 反春各加 1 份叫分（农民不双倍，不 ×2 翻倍）。'
      : '每局按「底分 × 倍数」增减：2/3 人局按地主农民倍数结算；四人 1 打 3 地主 3 份、农民各 1 份；四人 2 打 2 赢队各 +stake、输队各 -stake；选择「继续」会沿用并累加当前积分。') + '</div>';
  }
  function fmtClock(ts) {
    try {
      var d = new Date(ts || now());
      function p(n) { return n < 10 ? '0' + n : String(n); }
      return p(d.getHours()) + ':' + p(d.getMinutes());
    } catch (e) { return ''; }
  }
  function historyHTML() {
    var list = (R && Array.isArray(R.history)) ? R.history.slice(-30).reverse() : [];
    if (!list.length) return '<div class="hist-empty">还没有历史对局记录；每打完一局会在这里记下胜负、倍数和每位玩家的得分。</div>';
    var h = '';
    for (var i = 0; i < list.length; i++) {
      var r = list[i] || {};
      var winTxt = r.winLabel || (r.winSide === 'landlord' ? '地主胜' : (r.winSide === 'farmer' ? '农民胜' : (r.winSide === 'team' ? ((Number(r.winTeam) === 0 ? '甲队' : '乙队') + '胜') : '对局结束')));
      var tags = (r.spring ? ' · 春天' : '') + (r.antiSpring ? ' · 反春' : '') + (r.format === '2v2' ? ' · 2V2 比赛' : '');
      var names = r.names || [];
      var deltas = r.deltas || [];
      var scores = r.scores || [];
      var parts = [];
      if (r.format === '2v2' && names.length >= 4) {
        var side0 = (R.config && R.config.matchSide) === 'blue' ? '蓝方' : '红方';
        var side1 = side0 === '红方' ? '蓝方' : '红方';
        var d0 = Number(deltas[0]) || 0, d1 = Number(deltas[1]) || 0;
        parts.push(side0 + '（' + esc(names[0]) + ' & ' + esc(names[2]) + '）<b class="' + (d0 > 0 ? 'pos' : (d0 < 0 ? 'neg' : '')) + '">' + (d0 > 0 ? '+' : '') + d0 + '</b>');
        parts.push(side1 + '（' + esc(names[1]) + ' & ' + esc(names[3]) + '）<b class="' + (d1 > 0 ? 'pos' : (d1 < 0 ? 'neg' : '')) + '">' + (d1 > 0 ? '+' : '') + d1 + '</b>');
      } else for (var s = 0; s < names.length; s++) {
        var d = Number(deltas[s]) || 0;
        var dTxt = d > 0 ? ('+' + d) : String(d);
        parts.push(esc(names[s] || ('玩家' + (s + 1))) + ' <b class="' + (d > 0 ? 'pos' : (d < 0 ? 'neg' : '')) + '">' + dTxt + '</b>' +
          '（累计 ' + (Number(scores[s]) || 0) + '）');
      }
      h += '<div class="hist-row"><div class="hist-top"><span>' + winTxt + ' · ' + (r.format === '2v2' ? ('叫分 ' + (r.bidScore || r.base || 1) + ' × ' + (r.mult || 1) + ' 份（每份 ' + (r.bidScore || r.base || 1) + ' 分）') : ('底分 ' + (r.base || 1) + ' × 倍数 ' + (r.mult || 1))) + tags + '</span>' +
        '<span class="dim">' + fmtClock(r.at || r.ts) + '</span></div>' +
        '<div class="hist-detail">' + parts.join(' · ') + '</div></div>';
    }
    return '<div class="hist-list">' + h + '</div>';
  }
  function nav(h) { location.hash = h; }
  function curView() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    if (h === 'settings') return 'settings';
    if (h === 'about') return 'about';
    if (h === 'names') return 'names';
    if (h === 'game') return 'game';
    if (h === 'net') return 'net';
    if (h === 'room') return 'room';
    return 'menu';
  }

  /* ---------------- 房间配置 ---------------- */
  function defaultConfig() {
    var S = (window.App && App.S) || {};
    var mOn = Number(S.count) === 3 && S.matchOn === true;
    var mFmt = S.matchFormat === '2v2' ? '2v2' : '3p';
    return {
      count: mOn ? (mFmt === '2v2' ? 4 : 3) : (Number(S.count) === 4 ? 4 : (Number(S.count) === 2 ? 2 : 3)),
      matchOn: mOn,
      matchFormat: mFmt,
      matchRounds: Math.max(1, Math.min(99, Math.round(Number(S.matchRounds) || 10))),
      matchSide: S.matchSide === 'blue' ? 'blue' : 'red',
      fourMode: S.fourMode === '2v2' ? '2v2' : '1v3',
      rule: S.rule === 'ting' ? 'ting' : 'standard',
      tingType: ['rank', 'single', 'public', 'super', 'tiandi'].indexOf(S.tingType) >= 0 ? S.tingType : 'rank',
      publicMode: S.tingPublicMode === 'same' ? 'same' : 'card',
      softBomb: S.tingSoftBomb !== false,
      fiveBomb: S.tingFiveBomb !== false,
      twoRule: S.twoRule === 'no34' ? 'no34' : 'simple',
      aiLevel: ['easy', 'normal', 'hard'].indexOf(S.aiLevel) >= 0 ? S.aiLevel : 'normal',
      optTriple2: S.optTriple2 !== false,
      optFour2: S.optFour2 !== false,
      optForceCall: S.optForceCall !== false,
      opt4Triple1: S.opt4Triple1 === true,
      opt4Triple2: S.opt4Triple2 !== false,
      opt4Four2: S.opt4Four2 === true,
      opt4Plane1: S.opt4Plane1 === true,
      opt4Plane2: S.opt4Plane2 !== false,
      opt4Joker2: S.opt4Joker2 === true,
      opt4Joker3: S.opt4Joker3 === true,
      timeoutSec: 30,
      timeoutAI: true,
      timeoutAutoPass: false,
      offlineAI: true,
      specView: 'open',
      presetName: ''
    };
  }
  function sanitizeConfig(c) {
    c = c || {};
    var o = {};
    o.matchOn = c.matchOn === true;
    o.matchFormat = c.matchFormat === '2v2' ? '2v2' : '3p';
    o.matchRounds = Math.max(1, Math.min(99, Math.round(Number(c.matchRounds) || 10)));
    o.matchSide = c.matchSide === 'blue' ? 'blue' : 'red';
    o.count = o.matchOn ? (o.matchFormat === '2v2' ? 4 : 3) : (Number(c.count) === 4 ? 4 : (Number(c.count) === 2 ? 2 : 3));
    o.fourMode = c.fourMode === '2v2' ? '2v2' : '1v3';
    o.rule = c.rule === 'ting' ? 'ting' : 'standard';
    o.tingType = ['rank', 'single', 'public', 'super', 'tiandi'].indexOf(c.tingType) >= 0 ? c.tingType : 'rank';
    o.publicMode = c.publicMode === 'same' ? 'same' : 'card';
    o.softBomb = c.softBomb !== false;
    o.fiveBomb = c.fiveBomb !== false;
    o.twoRule = c.twoRule === 'no34' ? 'no34' : 'simple';
    o.aiLevel = ['easy', 'normal', 'hard'].indexOf(c.aiLevel) >= 0 ? c.aiLevel : 'normal';
    o.optTriple2 = c.optTriple2 !== false;
    o.optFour2 = c.optFour2 !== false;
    o.optForceCall = c.optForceCall !== false;
    o.opt4Triple1 = c.opt4Triple1 === true;
    o.opt4Triple2 = c.opt4Triple2 !== false;
    o.opt4Four2 = c.opt4Four2 === true;
    o.opt4Plane1 = c.opt4Plane1 === true;
    o.opt4Plane2 = c.opt4Plane2 !== false;
    o.opt4Joker2 = c.opt4Joker2 === true;
    o.opt4Joker3 = c.opt4Joker3 === true;
    o.timeoutSec = TIMEOUT_CHOICES.indexOf(Number(c.timeoutSec)) >= 0 ? Number(c.timeoutSec) : 30;
    o.timeoutAI = c.timeoutAI !== false;
    o.timeoutAutoPass = c.timeoutAutoPass === true;
    o.offlineAI = c.offlineAI !== false;
    o.specView = c.specView === 'played' ? 'played' : 'open';
    o.presetName = String(c.presetName || '').replace(/[<>]/g, '').trim().slice(0, 12);
    return o;
  }
  function buildOnlineMatch(cfg, names, prev) {
    if (!cfg || !cfg.matchOn) return null;
    var fmt = cfg.matchFormat === '2v2' ? '2v2' : '3p';
    var n = fmt === '2v2' ? 4 : 3;
    var m = prev ? clone(prev) : { on: true, format: fmt, total: cfg.matchRounds, round: 1, side: cfg.matchSide === 'blue' ? 'blue' : 'red',
      players: [], scores: fmt === '2v2' ? [0, 0, 0, 0] : [0, 0, 0], lastDeltas: fmt === '2v2' ? [0, 0, 0, 0] : [0, 0, 0], history: [], over: false, roundDone: false };
    m.on = true; m.format = fmt; m.total = Math.max(1, Math.min(99, Number(cfg.matchRounds) || 10));
    m.side = cfg.matchSide === 'blue' ? 'blue' : 'red';
    if (!m.players || m.players.length !== n) m.players = [];
    for (var i = 0; i < n; i++) {
      var old = m.players[i] || {};
      var nm = names && names[i] ? names[i] : (old.name || ('玩家' + (i + 1)));
      m.players[i] = { id: i, name: String(nm).slice(0, 8), team: fmt === '2v2' ? i % 2 : i, ai: false };
    }
    if (!Array.isArray(m.scores) || m.scores.length !== n) m.scores = new Array(n).fill(0);
    if (!Array.isArray(m.lastDeltas) || m.lastDeltas.length !== n) m.lastDeltas = new Array(n).fill(0);
    if (!Array.isArray(m.history)) m.history = [];
    return m;
  }
  function configToOpts(cfg, names, match) {
    var isM22 = cfg.matchOn && cfg.matchFormat === '2v2';
    var four = cfg.count === 4 && !cfg.matchOn;
    return {
      mode: 'online', count: isM22 ? 3 : (cfg.matchOn ? 3 : cfg.count), fourMode: isM22 ? '' : cfg.fourMode, rule: cfg.rule, tingType: cfg.tingType,
      publicMode: cfg.publicMode, softBomb: cfg.softBomb, fiveBomb: cfg.fiveBomb, twoRule: cfg.twoRule,
      aiLevel: cfg.aiLevel, aiCount: true, hintLevel: 'normal', names: names, match: match || null,
      triple1: four ? cfg.opt4Triple1 : true,
      triple2: four ? cfg.opt4Triple2 : cfg.optTriple2 !== false,
      four2: four ? cfg.opt4Four2 : cfg.optFour2 !== false,
      plane1: four ? cfg.opt4Plane1 : true,
      plane2: four ? cfg.opt4Plane2 : true,
      joker2: four ? cfg.opt4Joker2 : false,
      joker3: four ? cfg.opt4Joker3 : false,
      forceCall: cfg.optForceCall !== false
    };
  }

  /* ---------------- 本地存储 ---------------- */
  function saveGuestSession() {
    if (!R || R.role !== 'guest') return;
    try {
      var o = { v: 1, code: R.code, seat: R.mySeat, token: R.token, name: R.name };
      if (R.spec) { o.spec = true; o.specId = R.specId; }
      localStorage.setItem(LS_SESSION, JSON.stringify(o));
    } catch (e) {}
  }
  function clearGuestSession() { try { localStorage.removeItem(LS_SESSION); } catch (e) {} }
  function saveHost() {
    if (!R || R.role !== 'host') return;
    try {
      localStorage.setItem(LS_HOST, JSON.stringify({
        v: 1, code: R.code, token: R.token, name: R.name, seats: R.seats, config: R.config, specs: R.specs || [],
        G: R.G ? Engine.snapshot() : null, overState: R.overState || null, seq: R.seq || 0,
        deadlineAt: R.deadlineAt || 0, offlineActAt: R.offlineActAt || 0,
        scores: R.scores || [0, 0, 0, 0], scoredTs: R.scoredTs || 0, lastBoard: R.lastBoard || null,
        history: (R.history || []).slice(-50)
      }));
    } catch (e) {}
  }
  function clearHostSave() { try { localStorage.removeItem(LS_HOST); } catch (e) {} }

  /* ---------------- 主题与发送 ---------------- */
  function pubMsg(obj) {
    if (!R || !R.code || !R.roomKey) return Promise.resolve(false);
    var m = Object.assign({ code: R.code, from: R.connId }, obj);
    var key = R.roomKey, code = R.code;
    var p = pubChain.then(function () {
      return Net.encrypt(key, m).then(function (enc) {
        if (R && R.code === code) return Net.publish(Net.pubTopic(code), enc);
        return false;
      });
    }).catch(function () { return false; });
    pubChain = p;
    return p;
  }
  function seatKeyFor(seat) {
    if (!R || !R.seats || !R.seats[seat] || !R.seats[seat].token) return null;
    if (R.seatKeys && R.seatKeys[seat]) return Promise.resolve(R.seatKeys[seat]);
    return Net.deriveSeatKey(R.code, R.seats[seat].token).then(function (k) {
      if (R && R.seatKeys) R.seatKeys[seat] = k;
      return k;
    });
  }
  function sendSeat(seat, obj) {
    if (!R) return;
    var token = (R.role === 'host') ? (R.seats[seat] && R.seats[seat].token) : (seat === R.mySeat ? R.token : '');
    if (!token) return;
    var code = R.code;
    var payload = clone(Object.assign({ code: code, seat: seat }, obj));
    var kp = Net.deriveSeatKey(code, token);
    kp.then(function (k) { return Net.encrypt(k, payload); }).then(function (enc) {
      if (R && R.code === code) Net.publish(Net.seatTopic(code, seat), enc);
    }).catch(function () {});
  }

  function specById(id) {
    if (!R || !Array.isArray(R.specs)) return null;
    for (var i = 0; i < R.specs.length; i++) if (R.specs[i] && R.specs[i].id === id) return R.specs[i];
    return null;
  }
  function specsPub() {
    if (!R || !Array.isArray(R.specs)) return [];
    return R.specs.map(function (s) { return { id: s.id, name: s.name || '观众', online: !!s.online }; });
  }
  function sendSpecMsg(spec, obj) {
    if (!R || !spec || !spec.token) return;
    var code = R.code, id = spec.id, tok = spec.token;
    var payload = clone(Object.assign({ code: code, seat: id, t: 'priv' }, obj));
    Net.deriveSeatKey(code, tok).then(function (k) { return Net.encrypt(k, payload); }).then(function (enc) {
      if (R && R.code === code) Net.publish(Net.seatTopic(code, id), enc);
    }).catch(function () {});
  }
  function sendSpecPriv(spec) {
    if (!R || !spec || !R.G) return;
    var open = !R.config || R.config.specView !== 'played';
    var remain = R.deadlineAt ? Math.max(0, R.deadlineAt - now()) : 0;
    sendSpecMsg(spec, {
      t: 'priv', ts: R.G.ts, seq: R.seq || 0, specOpen: open,
      hands: open ? clone(R.G.hands) : null, bottom: open ? clone(R.G.bottom || []) : null,
      deadlineRemain: remain, over: overPub(),
      scores: (R.scores || [0, 0, 0, 0]).slice(), history: (R.history || []).slice(-30)
    });
  }
  function sendSpecPrivAll() {
    if (!R || R.role !== 'host' || !Array.isArray(R.specs)) return;
    for (var i = 0; i < R.specs.length; i++) if (R.specs[i] && R.specs[i].token) sendSpecPriv(R.specs[i]);
  }

  /* ---------------- 订阅与连接 ---------------- */
  function subscribeAll() {
    if (!R || !R.code) return;
    Net.subscribe(Net.pubTopic(R.code));
    for (var s = 0; s < 4; s++) Net.subscribe(Net.seatTopic(R.code, s));
    Net.subscribe(Net.seatTopic(R.code, 'x0'));
    Net.subscribe(Net.seatTopic(R.code, 'x1'));
  }
  function ensureNet() {
    if (Net.connected()) return Promise.resolve(true);
    /* 公共信令偶发超时：自动重试最多 3 次，避免一次抖动就让建房 / 加入 / 重连失败 */
    var attempt = function (n) {
      return Net.connect().then(function () { subscribeAll(); return true; }).catch(function (e) {
        if (n < 2) {
          return new Promise(function (res) { setTimeout(res, 500); }).then(function () { return attempt(n + 1); });
        }
        throw e;
      });
    };
    return attempt(0);
  }

  /* ---------------- 进入 / 离开 ---------------- */
  function goNet(msg) {
    R = null;
    try { UI.closeModal(); } catch (e) {}
    overModalOpen = false; settingsModalOpen = false; overSig = '';
    nav('net');
    try { UI.render(); } catch (e) {}
    if (msg) toast(msg);
  }
  function dissolveLocal(reason) {
    if (!R) return;
    var wasGuest = R.role === 'guest';
    clearGuestSession(); clearHostSave();
    stopTimers();
    try { Net.close(); Net._clearTopics(); } catch (e) {}
    var G = null; try { G = Engine.state(); } catch (e) {}
    if (G && G.mode === 'online') { try { Engine.clear(); } catch (e) {} }
    R = null;
    void wasGuest;
    try { UI.closeModal(); } catch (e) {}
    overModalOpen = false; settingsModalOpen = false; overSig = '';
    nav('net'); try { UI.render(); } catch (e) {}
    if (reason) toast(reason);
  }
  function kickLocal(reason) {
    clearGuestSession();
    stopTimers();
    try { Net.close(); Net._clearTopics(); } catch (e) {}
    var G = null; try { G = Engine.state(); } catch (e) {}
    if (G && G.mode === 'online') { try { Engine.clear(); } catch (e) {} }
    R = null;
    try { UI.closeModal(); } catch (e) {}
    overModalOpen = false; settingsModalOpen = false; overSig = '';
    nav('net'); try { UI.render(); } catch (e) {}
    toast(reason || '已断开连接');
  }

  /* ---------------- 定时器 ---------------- */
  function stopTimers() {
    if (R) {
      if (R.hbTimer) clearInterval(R.hbTimer);
      if (R.hostTick) clearInterval(R.hostTick);
      if (R.hostHb) clearInterval(R.hostHb);
      if (R.watchTimer) clearInterval(R.watchTimer);
      if (R.joinTimer) clearInterval(R.joinTimer);
      if (R.reauthTimer) clearTimeout(R.reauthTimer);
      R.hbTimer = R.hostTick = R.hostHb = R.watchTimer = R.joinTimer = null;
    }
    if (uiTimer) { clearInterval(uiTimer); uiTimer = null; }
  }
  function startUiTimer() {
    if (uiTimer) return;
    uiTimer = setInterval(tickUi, 500);
  }

  /* ================= 房主（权威端） ================= */
  function emptySeat(seat) { return { seat: seat, name: '', token: '', connId: '', ready: false, online: false, lastSeen: 0 }; }
  function occupiedCount() {
    if (!R || !R.seats) return 0;
    var n = 0;
    for (var i = 0; i < 4; i++) if (R.seats[i] && R.seats[i].token) n++;
    return n;
  }
  function seatsPub() {
    return R.seats.map(function (s) {
      return { seat: s.seat, name: s.name || '', ready: !!s.ready, online: !!s.online, occupied: !!s.token };
    });
  }
  function hostCanStart() {
    if (!R || R.role !== 'host') return false;
    if (R.G && R.G.phase !== 'over') return false;
    if (occupiedCount() !== R.config.count) return false;
    for (var i = 1; i < R.config.count; i++) if (!R.seats[i].token || !R.seats[i].ready) return false;
    return true;
  }
  function broadcastLobby() {
    if (!R || R.role !== 'host') return;
    pubMsg({ t: 'lobby', seats: seatsPub(), specs: specsPub(), config: R.config, hostSeat: 0, started: false, scores: (R.scores || [0, 0, 0, 0]).slice(), board: R.lastBoard || null, history: (R.history || []).slice(-30), chat: (R.chat || []).slice(-20) });
  }
  function buildPubG() {
    var g = R.G;
    if (!g) return null;
    return clone({
      v: g.v, ts: g.ts, mode: 'online', count: g.count, fourMode: g.fourMode, startTeam: g.startTeam, startSeat: g.startSeat,
      names: g.names, aiLevel: g.aiLevel,
      rule: g.rule, tingType: g.tingType, twoRule: g.twoRule, ting: g.ting, opts: g.opts,
      match: g.match || null, seatPlayer: g.seatPlayer || null, benchPlayer: g.benchPlayer != null ? g.benchPlayer : -1,
      handCnt: g.hands.map(function (h) { return h.length; }),
      bottom: g.landlord >= 0 ? g.bottom : [], bottomCount: g.bottomCount,
      phase: g.phase, bid: g.bid, landlord: g.landlord, turn: g.turn, last: g.last, passes: g.passes,
      shown: g.shown, mult: g.mult, base: g.base, bidScore: g.bidScore || 0, bonusCount: g.bonusCount || 0,
      teamDeltas: g.teamDeltas || [], playerDeltas: g.playerDeltas || [], log: g.log.slice(-30),
      teamPlays: g.teamPlays || [0, 0],
      winner: g.winner, winSide: g.winSide, winTeam: g.winTeam, spring: g.spring, antiSpring: g.antiSpring,
      delta: g.delta, deltas: g.deltas || [], replay: null
    });
  }
  function overPub() {
    if (!R.overState) return null;
    return {
      ts: R.overState.ts, rev: R.overState.rev || 0, sec: OVER_SEC,
      remain: Math.max(0, R.overState.deadlineAt - now()),
      choices: R.overState.choices.slice(0, R.config.count)
    };
  }
  function sendPrivTo(seat) {
    if (!R || !R.G || !R.seats[seat] || !R.seats[seat].token) return;
    var remain = R.deadlineAt ? Math.max(0, R.deadlineAt - now()) : 0;
    var vs = seat;
    try { if (Engine.viewSeatOfIdentity) vs = Engine.viewSeatOfIdentity(R.G, seat); } catch (e) {}
    if (vs == null || vs < 0) vs = seat;
    sendSeat(seat, {
      t: 'priv', ts: R.G.ts, seq: R.seq || 0,
      hand: clone((R.G.hands[vs] || []).slice()), ctr: Engine.counter(R.G, vs),
      spectator: (R.G.match && R.G.match.on && R.G.match.format === '2v2' && Engine.seatOfIdentity(R.G, seat) < 0) || false,
      deadlineRemain: remain, over: overPub(), scores: (R.scores || [0, 0, 0, 0]).slice(), history: (R.history || []).slice(-30)
    });
  }
  function broadcastGame(evt) {
    if (!R || R.role !== 'host' || !R.G) return;
    var remain = R.deadlineAt ? Math.max(0, R.deadlineAt - now()) : 0;
    /* 复盘数据体积较大：只在结算 / 重连 / 重新上线时附带一次，普通广播不再重复携带，避免占满公共信令 */
    var withReplay = R.G.phase === 'over' && R.G.replay && (evt === 'over' || evt === 'reauth' || evt === 'presence');
    pubMsg({
      t: 'pub', evt: evt || 'state', seq: R.seq || 0, g: buildPubG(), deadlineRemain: remain,
      replay: withReplay ? R.G.replay : null,
      over: overPub(), seats: seatsPub(), specs: specsPub(), config: R.config, hostSeat: 0, started: true,
      scores: (R.scores || [0, 0, 0, 0]).slice(), history: (R.history || []).slice(-30),
      chat: (R.chat || []).slice(-20)
    });
    for (var i = 1; i < R.config.count; i++) if (R.seats[i].token) sendPrivTo(i);
    sendSpecPrivAll();
    /* 房主自己的视图也带上在线信息（含自己的记牌器 / 超时倒计时） */
    var hvs = 0; try { if (Engine.viewSeatOfIdentity) hvs = Engine.viewSeatOfIdentity(R.G, 0); } catch (e) {}
    if (hvs == null || hvs < 0) hvs = 0;
    R.G.online = { mySeat: 0, ctr: Engine.counter(R.G, hvs), deadlineAt: R.deadlineAt || 0, seq: R.seq || 0 };
  }
  function broadcastConfig() {
    if (!R || R.role !== 'host') return;
    pubMsg({ t: 'config', config: R.config, seats: seatsPub(), specs: specsPub(), hostSeat: 0, started: !!R.G, scores: (R.scores || [0, 0, 0, 0]).slice(), board: R.lastBoard || null, history: (R.history || []).slice(-30), chat: (R.chat || []).slice(-20) });
  }
  function hostPublishJoined(reqId, seat) {
    pubMsg({ t: 'joined', reqId: reqId, seat: seat, name: R.seats[seat].name });
  }
  function hostCreate(name) {
    var code = Net.genCode();
    var token = Net.genToken();
    var seats = [emptySeat(0), emptySeat(1), emptySeat(2), emptySeat(3)];
    seats[0] = { seat: 0, name: name || '房主', token: token, connId: 'h', ready: true, online: true, lastSeen: now() };
    R = {
      role: 'host', code: code, mySeat: 0, token: token, name: seats[0].name, connId: Net.genConnId(),
      seats: seats, seatKeys: {}, config: defaultConfig(), G: null, overState: null,
      seq: 0, deadlineAt: 0, offlineActAt: 0, netOnline: true, pending: null, error: '',
      roomKey: null, lastHostSeen: 0, hostOffline: false, specs: [],
      scores: [0, 0, 0, 0], scoredTs: 0, lastBoard: null, history: []
    };
    R.seats[0].connId = R.connId;
    return Net.deriveRoomKey(code).then(function (k) {
      R.roomKey = k;
      return ensureNet();
    }).then(function () {
      subscribeAll();
      startHostTimers();
      saveHost();
      broadcastLobby();
      nav('room'); try { UI.render(); } catch (e) {}
    });
  }
  function startHostTimers() {
    if (!R || R.role !== 'host') return;
    if (R.hbTimer) clearInterval(R.hbTimer);
    if (R.hostTick) clearInterval(R.hostTick);
    if (R.hostHb) clearInterval(R.hostHb);
    R.hostHb = setInterval(function () {
      if (!R || R.role !== 'host' || !Net.connected()) return;
      pubMsg({ t: 'hping', ts: now() });
    }, 2000);
    R.hostTick = setInterval(hostTick, 300);
    startUiTimer();
  }
  var presenceTick = 0;
  function hostTick() {
    if (!R || R.role !== 'host') return;
    var t = now();
    /* 断线检测：9.5 秒没收到心跳视为离线 */
    if (++presenceTick % 4 === 0) {
      var changed = false;
      for (var i = 1; i < 4; i++) {
        var s = R.seats[i];
        if (s && s.token && s.online && t - s.lastSeen > OFFLINE_MS) {
          s.online = false; changed = true;
          if (R.G && (R.G.phase === 'bid' || R.G.phase === 'play') && R.config.offlineAI) {
            var actor = R.G.phase === 'bid' ? R.G.bid.turn : R.G.turn;
            var actorId = (R.G.match && R.G.match.on && Engine.identityOfSeat) ? Engine.identityOfSeat(R.G, actor) : actor;
            if (actorId === i && !R.offlineActAt) R.offlineActAt = t + 900;
          }
        }
      }
      if (changed) { saveHost(); if (R.G) { broadcastGame('presence'); try { UI.render(); } catch (e) {} } else { broadcastLobby(); try { UI.render(); } catch (e) {} } }
      /* 观战席掉线检测 */
      var spChanged = false;
      if (Array.isArray(R.specs)) {
        for (var xi = 0; xi < R.specs.length; xi++) {
          var sp = R.specs[xi];
          if (sp && sp.online && t - sp.lastSeen > OFFLINE_MS) { sp.online = false; spChanged = true; }
        }
      }
      if (spChanged) { saveHost(); if (R.G) broadcastGame('presence'); else broadcastLobby(); try { UI.render(); } catch (e) {} }
    }
    /* 结算选择倒计时 */
    if (R.overState) {
      if (t >= R.overState.deadlineAt) hostOverTimeout();
      return;
    }
    if (!R.G || (R.G.phase !== 'bid' && R.G.phase !== 'play')) return;
    var actorSeat = R.G.phase === 'bid' ? R.G.bid.turn : R.G.turn;
    var actorId = (R.G.match && R.G.match.on && Engine.identityOfSeat) ? Engine.identityOfSeat(R.G, actorSeat) : actorSeat;
    var seatObj = R.seats[actorId];
    /* 掉线 AI 托管 */
    if (actorId !== 0 && seatObj && !seatObj.online && R.config.offlineAI) {
      if (!R.offlineActAt) R.offlineActAt = t + 900;
      if (t >= R.offlineActAt) {
        R.offlineActAt = 0;
        hostAiAct(actorSeat, '离线，由 AI 托管代打');
        return;
      }
    } else if (R.offlineActAt) { R.offlineActAt = 0; }
    /* 超时处理 */
    if (R.deadlineAt && t >= R.deadlineAt) {
      if (R.config.timeoutAI) hostAiAct(actorSeat, '超时，由 AI 托管代打');
      else if (R.config.timeoutAutoPass) hostAutoPass(actorSeat);
      else R.deadlineAt = 0;
    }
  }
  function pushLog(txt) {
    if (!R || !R.G) return;
    R.G.log.push(txt);
    if (R.G.log.length > 200) R.G.log.shift();
  }
  function computeDeadline() {
    if (!R || !R.config) return 0;
    if (!R.config.timeoutAI && !R.config.timeoutAutoPass) return 0;
    return now() + R.config.timeoutSec * 1000;
  }
  function hostNewGame(reason, keepMatchRound) {
    var names = [];
    for (var i = 0; i < R.config.count; i++) names.push((R.seats[i] && R.seats[i].name) || ('玩家' + (i + 1)));
    var match = null;
    if (R.config.matchOn) {
      if (keepMatchRound && R.G && R.G.match && R.G.match.on) match = clone(R.G.match);
      else if (R.pendingMatch && R.pendingMatch.on) { match = clone(R.pendingMatch); R.pendingMatch = null; }
      else match = buildOnlineMatch(R.config, names, null);
    }
    var g = Engine.newGame(configToOpts(R.config, names, match));
    R.G = g; R.seq = 0; R.overState = null; R.offlineActAt = 0;
    if (g.match && g.match.on) {
      R.scores = [0, 0, 0, 0];
      for (var mi = 0; mi < g.match.scores.length && mi < 4; mi++) R.scores[mi] = Number(g.match.scores[mi]) || 0;
    }
    R.deadlineAt = computeDeadline();
    if (reason) pushLog(reason);
  }
  function hostStartGame() {
    if (!hostCanStart()) return;
    R.G = null;
    R.overState = null;
    R.lastBoard = null;
    if (R.config.matchOn && !(R.pendingMatch && R.pendingMatch.on)) { R.scores = [0, 0, 0, 0]; R.scoredTs = 0; }
    hostNewGame('');
    saveHost();
    try { UI.closeModal(); } catch (e) {}
    overModalOpen = false; overSig = ''; settingsModalOpen = false;
    broadcastGame('start');
    nav('game'); try { UI.render(); } catch (e) {}
  }
  function hostAfterChange(evt) {
    if (!R || !R.G) return;
    if (R.G.match && R.G.match.on) {
      R.scores = [0, 0, 0, 0];
      for (var mi = 0; mi < R.G.match.scores.length && mi < 4; mi++) R.scores[mi] = Number(R.G.match.scores[mi]) || 0;
    }
    var hvs = 0; try { if (Engine.viewSeatOfIdentity) hvs = Engine.viewSeatOfIdentity(R.G, 0); } catch (e) {}
    if (hvs == null || hvs < 0) hvs = 0;
    R.G.online = { mySeat: 0, ctr: Engine.counter(R.G, hvs), deadlineAt: 0, seq: R.seq || 0 };
    if (R.G.phase === 'over') { hostEnterOver(); return; }
    R.seq = (R.seq || 0) + 1;
    R.deadlineAt = computeDeadline();
    R.offlineActAt = 0;
    saveHost();
    broadcastGame(evt || 'state');
    try { UI.render(); } catch (e) {}
  }
  function hostEnterOver() {
    R.deadlineAt = 0; R.offlineActAt = 0;
    if (!R.scores) R.scores = [0, 0, 0, 0];
    if (R.G && R.scoredTs !== R.G.ts) {
      var deltas = roundDeltas(R.G);
      var mmOver = (R.G.match && R.G.match.on) ? R.G.match : null;
      if (mmOver) {
        R.scores = [0, 0, 0, 0];
        for (var ms = 0; ms < mmOver.scores.length && ms < 4; ms++) R.scores[ms] = Number(mmOver.scores[ms]) || 0;
        R.scoredTs = R.G.ts;
        if (!Array.isArray(R.history)) R.history = [];
        var hNames = mmOver.players.map(function (p) { return p.name; });
        R.history.push({
          ts: R.G.ts, at: now(), count: mmOver.players.length, format: mmOver.format, teams: mmOver.players.map(function (p) { return p.team; }),
          base: R.G.base || 1, mult: R.G.mult || 1, bidScore: R.G.bidScore || 0, landlord: R.G.landlord,
          winSide: R.G.winSide, winTeam: R.G.winTeam,
          winLabel: mmOver.format === '2v2'
            ? (Engine.teamLabel(R.G, R.G.winTeam) + '（' + Engine.teamNames(R.G, R.G.winTeam) + '）胜')
            : (R.G.winSide === 'landlord' ? '地主胜' : '农民胜'),
          spring: !!R.G.spring, antiSpring: !!R.G.antiSpring,
          names: hNames, deltas: (R.G.playerDeltas || deltas).slice(), scores: R.scores.slice(0, mmOver.players.length),
          round: mmOver.round, total: mmOver.total, over: !!mmOver.over
        });
      } else {
        for (var si = 0; si < R.config.count; si++) R.scores[si] = (R.scores[si] || 0) + roundDelta(R.G, si);
        R.scoredTs = R.G.ts;
        if (!Array.isArray(R.history)) R.history = [];
        R.history.push({
          ts: R.G.ts, at: now(), count: R.config.count, fourMode: R.config.fourMode,
          base: R.G.base || 1, mult: R.G.mult || 1, landlord: R.G.landlord,
          winSide: R.G.winSide, winTeam: R.G.winTeam, winLabel: R.G.winSide === 'team' ? (Engine.teamNames(R.G, R.G.winTeam) + ' 队胜') : (R.G.winSide === 'landlord' ? '地主胜' : '农民胜'),
          spring: !!R.G.spring, antiSpring: !!R.G.antiSpring,
          names: R.G.names.slice(0, R.config.count), deltas: deltas,
          scores: R.scores.slice(0, R.config.count)
        });
      }
      if (R.history.length > 50) R.history = R.history.slice(-50);
    }
    R.overState = { ts: R.G.ts, rev: 0, choices: [null, null, null, null], deadlineAt: now() + OVER_SEC * 1000 };
    saveHost();
    broadcastGame('over');
    try { UI.render(); } catch (e) {}
  }
  function hostAiAct(seat, reason) {
    if (!R || !R.G) return;
    var G = R.G;
    if (G.phase === 'bid') {
      var act = AI.chooseBid(G, seat);
      var r = Engine.bid(G, seat, act);
      if (!r.ok) { r = Engine.bid(G, seat, Engine.legalBids(G)[0]); }
      if (r.ok && r.redeal) {
        R.deadlineAt = 0;
        hostNewGame('都不叫，流局 —— 自动重新发牌', true);
        R.seq = 0; saveHost();
        broadcastGame('redeal');
        try { UI.render(); } catch (e) {}
        return;
      }
    } else {
      var m = AI.choosePlay(G, seat);
      if (m) Engine.play(G, seat, m.cards.map(function (c) { return c.id; }));
      else if (!Engine.pass(G, seat).ok) {
        var h = AI.hint(G, seat);
        if (h) Engine.play(G, seat, h.cards.map(function (c) { return c.id; }));
      }
    }
    pushLog(G.names[seat] + ' ' + reason);
    try { UI.resetSel(); } catch (e) {}
    hostAfterChange('ai');
  }
  function hostAutoPass(seat) {
    if (!R || !R.G) return;
    var G = R.G;
    if (G.phase === 'bid') {
      var legal = Engine.legalBids(G);
      var act = legal.indexOf('pass') >= 0 ? 'pass' : legal[0];
      var r = Engine.bid(G, seat, act);
      if (r.ok && r.redeal) {
        R.deadlineAt = 0;
        var whoPass = G.names[seat] || ('玩家' + (seat + 1));
        hostNewGame('都不叫，流局 —— 自动重新发牌', true);
        pushLog(whoPass + ' 超时，自动过牌');
        R.seq = 0; saveHost();
        broadcastGame('redeal');
        try { UI.render(); } catch (e) {}
        return;
      }
    } else {
      var pr = Engine.pass(G, seat);
      if (!pr.ok) {
        /* 本轮首出不能过：改由 AI 出最小一手 */
        var m = AI.choosePlay(G, seat);
        if (m) Engine.play(G, seat, m.cards.map(function (c) { return c.id; }));
      }
    }
    pushLog(G.names[seat] + ' 超时，自动过牌');
    try { UI.resetSel(); } catch (e) {}
    hostAfterChange('timeout');
  }
  function hostDissolve(reason) {
    if (!R || R.role !== 'host' || R.dissolving) return;
    R.dissolving = true;
    var board = null;
    try { board = hostMakeBoard(reason || '房主结束了比赛', '积分榜 · 房主结束了比赛'); } catch (e) {}
    if (board) { R.lastBoard = board; boardInfo = board; }
    var p0 = board ? pubMsg({ t: 'final', board: board, reason: reason || '' }) : Promise.resolve(false);
    var p = pubMsg({ t: 'dissolve', reason: reason || '房主解散了房间' });
    var finish = function () {
      if (!R || !R.dissolving) return;
      R.dissolving = false;
      clearHostSave();
      stopTimers();
      try { Net.close(); Net._clearTopics(); } catch (e) {}
      var G = null; try { G = Engine.state(); } catch (e) {}
      if (G && G.mode === 'online') { try { Engine.clear(); } catch (e) {} }
      R = null;
      try { UI.closeModal(); } catch (e) {}
      overModalOpen = false; settingsModalOpen = false; overSig = '';
      nav('net'); try { UI.render(); } catch (e) {}
      toast(reason || '房间已解散');
    };
    /* 先等「积分榜 + 解散」通知真正发出去，再断开自己的连接 */
    Promise.all([Promise.resolve(p0), Promise.resolve(p)]).then(function () { setTimeout(finish, 120); }, function () { setTimeout(finish, 120); });
    setTimeout(function () { if (R && R.dissolving) finish(); }, 800);
  }
  function hostRename(name) {
    if (!R || R.role !== 'host') return;
    if (R.G || R.overState) { toast('对局进行中暂不能改名，回到房间大厅后可改'); return; }
    var nm = cleanName(name);
    if (!nm) { toast('名字不能为空（最多 8 个字）'); return; }
    R.name = nm;
    if (R.seats[0]) R.seats[0].name = nm;
    if (window.App && App.S) { App.S.onlineName = nm; try { App.saveSet(); } catch (e) {} }
    saveHost();
    broadcastLobby();
    try { UI.render(); } catch (e) {}
    toast('已改名为：' + nm);
  }
  function hostHandleRename(msg) {
    if (!R || R.role !== 'host') return;
    var seat = Number(msg.seat);
    if (!(seat >= 1 && seat < 4)) return;
    var s = R.seats[seat];
    if (!s || !s.token || s.token !== String(msg.token || '') || s.connId !== String(msg.connId || '')) return;
    if (R.G || R.overState) return;   /* 只允许在房间大厅改名 */
    var nm = cleanName(msg.name);
    if (!nm) return;
    s.name = nm;
    saveHost();
    broadcastLobby();
    try { UI.render(); } catch (e) {}
  }

  /* ---- 房主房间管理：重置积分 / 移出玩家 / 转让房主 ---- */
  function hostResetScores() {
    if (!R || R.role !== 'host') return;
    if (R.G || R.overState) { toast('对局进行中暂不能重置积分，请等本局结束回到房间后操作'); return; }
    R.scores = [0, 0, 0, 0];
    R.scoredTs = 0;
    R.lastBoard = null;
    boardInfo = null;
    saveHost();
    broadcastLobby();
    try { UI.render(); } catch (e) {}
    toast('累计积分已重置为 0（历史对局记录保留）');
  }
  function hostKickSeat(seat) {
    if (!R || R.role !== 'host') return;
    seat = Number(seat);
    if (!(seat >= 1 && seat < 4)) return;
    if (R.G || R.overState) { toast('对局进行中暂不能移出玩家，请等本局结束回到房间后操作'); return; }
    var s = R.seats[seat];
    if (!s || !s.token) return;
    var nm = s.name || ('玩家' + (seat + 1));
    sendSeat(seat, { t: 'kicked', reason: '你已被房主移出房间' });
    R.seats[seat] = emptySeat(seat);
    if (R.scores) R.scores[seat] = 0;
    saveHost();
    broadcastLobby();
    try { UI.render(); } catch (e) {}
    toast('已移出玩家：' + nm);
  }
  function hostKickSpec(id) {
    if (!R || R.role !== 'host') return;
    var sp = specById(id);
    if (!sp) return;
    sendSpecMsg(sp, { t: 'kicked', reason: '你已被房主移出观战席' });
    R.specs = R.specs.filter(function (x) { return x.id !== id; });
    saveHost();
    if (R.G || R.overState) broadcastGame('presence'); else broadcastLobby();
    try { UI.render(); } catch (e) {}
    toast('已移出观众：' + (sp.name || '观众'));
  }
  function hostSwapSeats(a, b) {
    if (!R || R.role !== 'host') return;
    a = Number(a); b = Number(b);
    if (!(a >= 1 && a < 4) || !(b >= 1 && b < 4) || a === b) return;
    if (R.G || R.overState) { toast('对局进行中暂不能交换座位，请等本局结束回到房间后操作'); return; }
    if (!R.seats[a] || !R.seats[a].token || !R.seats[b] || !R.seats[b].token) { toast('只能交换两位已入座玩家的座位'); return; }
    var sa = R.seats[a], sb = R.seats[b];
    var tmp = sa; R.seats[a] = sb; R.seats[b] = tmp;
    R.seats[a].seat = a; R.seats[b].seat = b;
    R.seats[a].ready = false; R.seats[b].ready = false;
    if (R.scores) { var st = R.scores[a]; R.scores[a] = R.scores[b]; R.scores[b] = st; }
    saveHost();
    broadcastLobby();
    try { UI.render(); } catch (e) {}
    toast('已交换座位 ' + (a + 1) + ' 与座位 ' + (b + 1) + '，两位玩家需要重新准备');
  }
  function hostTransfer(seat, leaveAfter) {
    if (!R || R.role !== 'host') return;
    seat = Number(seat);
    if (!(seat >= 1 && seat < 4)) return;
    if (R.G || R.overState) { toast('对局进行中暂不能转让房主，请等本局结束回到房间后操作'); return; }
    var oldT = R.seats[seat];
    if (!oldT || !oldT.token) return;
    var old0 = R.seats[0];
    var oldCfg = clone(R.config);
    var oldName0 = old0.name || R.name || '房主';
    var oldCode = R.code, oldRoomKey = R.roomKey;
    var guestConnId = old0.connId || R.connId;
    var oldHistory = (R.history || []).slice(-50);
    var oldBoard = R.lastBoard || null;
    var newSeats = [];
    for (var i = 0; i < 4; i++) newSeats.push(R.seats[i] ? Object.assign({}, R.seats[i]) : emptySeat(i));
    /* 交换 0 号位与目标座位：新房主(原玩家)占 0 号位，原房主落到目标座位 */
    newSeats[0] = {
      seat: 0, name: oldT.name || ('玩家' + (seat + 1)), token: oldT.token, connId: oldT.connId || ('g' + seat),
      ready: true, online: true, lastSeen: now()
    };
    newSeats[seat] = {
      seat: seat, name: oldName0, token: old0.token, connId: guestConnId,
      ready: true, online: true, lastSeen: now()
    };
    var newScores = (R.scores || [0, 0, 0, 0]).slice();
    while (newScores.length < 4) newScores.push(0);
    var tmp = newScores[0]; newScores[0] = newScores[seat] || 0; newScores[seat] = tmp || 0;
    /* 先把完整房主状态通过目标座位的加密主题发给新房主 */
    sendSeat(seat, {
      t: 'becomeHost', code: oldCode, name: newSeats[0].name, hostToken: newSeats[0].token,
      seats: newSeats, specs: (R.specs || []).slice(), config: oldCfg, scores: newScores.slice(0, 4), history: oldHistory, lastBoard: oldBoard,
      guestSeat: seat, guestConnId: guestConnId, oldLeave: !!leaveAfter
    });
    /* 旧房主切换为普通玩家（原 0 号位凭证/token 落到目标座位） */
    var oldHostToken = old0.token;
    var pubSeats = newSeats.map(function (x) {
      return { seat: x.seat, name: x.name || '', ready: !!x.ready, online: !!x.online, occupied: !!x.token };
    });
    stopTimers();
    clearHostSave();
    try { localStorage.setItem(LS_SESSION, JSON.stringify({ v: 1, code: oldCode, seat: seat, token: oldHostToken, name: oldName0 })); } catch (e) {}
    R = {
      role: 'guest', code: oldCode, mySeat: seat, token: oldHostToken, name: oldName0, connId: guestConnId,
      seats: pubSeats, config: sanitizeConfig(oldCfg), specs: [], G: null, overState: null, over: null, seq: 0,      roomKey: oldRoomKey, seatKey: null, priv: null, pubG: null, pubDeadlineAt: 0,
      netOnline: true, error: '', pending: null, reauthing: false,
      lastHostSeen: now(), hostOffline: false, lastTs: 0, lastHandSig: '',
      scores: newScores.slice(0, 4), lastBoard: oldBoard, history: oldHistory
    };
    subscribeAll();
    startGuestTimers();
    overModalOpen = false; settingsModalOpen = false; overSig = '';
    try { UI.closeModal(); } catch (e) {}
    nav('room');
    try { UI.render(); } catch (e) {}
    pubMsg({ t: 'reauth', seat: seat, token: oldHostToken, name: oldName0, connId: guestConnId });
    if (leaveAfter) {
      clearGuestSession(); stopTimers();
      try { Net.close(); Net._clearTopics(); } catch (e) {}
      R = null;
      try { UI.closeModal(); } catch (e) {}
      overModalOpen = false; settingsModalOpen = false; overSig = '';
      nav('net'); try { UI.render(); } catch (e) {}
      toast('已把房主转让给 ' + newSeats[0].name + ' 并离开房间');
      return;
    }
    toast('已把房主转让给 ' + newSeats[0].name + '，你成为普通玩家');
  }
  function guestBecomeHost(msg) {
    if (!R || R.role !== 'guest') return;
    if (!msg || !msg.seats || !msg.seats[0]) return;
    if (String(msg.hostToken || '') !== R.token || String(msg.seats[0].token || '') !== R.token) return;
    if (msg.code && R.code && msg.code !== R.code) return;
    var code = R.code, roomKey = R.roomKey, connId = R.connId;
    var seats = clone(msg.seats);
    if (!Array.isArray(seats) || seats.length < 3) return;
    while (seats.length < 4) seats.push(emptySeat(seats.length));
    stopTimers();
    clearGuestSession();
    try { localStorage.removeItem(LS_HOST); } catch (e) {}
    var nm = cleanName(msg.name) || seats[0].name || '房主';
    R = {
      role: 'host', code: code, mySeat: 0, token: seats[0].token, name: nm, connId: connId,
      seatKeys: {}, config: sanitizeConfig(msg.config), G: null, overState: null,
      seq: 0, deadlineAt: 0, offlineActAt: 0, netOnline: true, pending: null, error: '',
      roomKey: roomKey || null, lastHostSeen: 0, hostOffline: false, specs: Array.isArray(msg.specs) ? msg.specs.slice() : [],
      scores: Array.isArray(msg.scores) ? msg.scores.slice(0, 4) : [0, 0, 0, 0],
      history: Array.isArray(msg.history) ? msg.history.slice(-50) : [],
      lastBoard: msg.lastBoard || null, scoredTs: 0, dissolving: false
    };
    R.seats[0].connId = R.connId; R.seats[0].online = true; R.seats[0].ready = true; R.seats[0].seat = 0; R.seats[0].name = nm;
    if (msg.oldLeave && msg.guestSeat != null) {
      var ols = Number(msg.guestSeat);
      if (ols >= 1 && ols < 4) {
        R.seats[ols] = emptySeat(ols);
        if (Array.isArray(R.scores)) R.scores[ols] = 0;
      }
    }
    saveHost();
    subscribeAll();
    startHostTimers();
    broadcastLobby();
    overModalOpen = false; settingsModalOpen = false; overSig = '';
    try { UI.closeModal(); } catch (e) {}
    nav('room');
    try { UI.render(); } catch (e) {}
    toast('你已成为新房主');
  }

  /* ---- 房主：处理加入 / 重连 / 指令 / 选择 ---- */
  function hostHandleJoin(msg) {
    if (!R || R.role !== 'host') return;
    var reqId = msg.reqId;
    var name = cleanName(msg.name);
    var tok = String(msg.token || '');
    var connId = String(msg.connId || '');
    if (!tok || !connId) return;
    if (msg.spec) { hostHandleSpecJoin(msg); return; }
    /* 同一 token 再次 join：按重连处理 */
    for (var k = 0; k < 4; k++) if (R.seats[k].token && R.seats[k].token === tok) {
      if (R.seats[k].connId === connId) {
        /* 同一连接重发 join（没收到应答）：只补发 joined，不重复占座 */
        hostPublishJoined(reqId, k);
        broadcastLobby();
        return;
      }
      hostAttach(k, connId, msg.name); return;
    }
    var busy = (R.G && R.G.phase !== 'over') || R.overState;
    if (busy) { pubMsg({ t: 'reject', reqId: reqId, reason: '对局已开始，暂时不能加入' }); return; }
    if (occupiedCount() >= R.config.count) { pubMsg({ t: 'reject', reqId: reqId, reason: '房间已满（' + R.config.count + ' 人）' }); return; }
    var seat = -1;
    for (var i = 1; i < Math.min(4, R.config.count); i++) if (!R.seats[i].token) { seat = i; break; }
    if (seat < 0) { pubMsg({ t: 'reject', reqId: reqId, reason: '房间已满' }); return; }
    R.seats[seat] = { seat: seat, name: name || ('玩家' + (seat + 1)), token: tok, connId: connId, ready: false, online: true, lastSeen: now() };
    if (!R.scores) R.scores = [0, 0, 0, 0];
    R.scores[seat] = 0;   /* 新入座玩家默认 0 分 */
    saveHost();
    hostPublishJoined(reqId, seat);
    broadcastLobby();
    try { UI.render(); } catch (e) {}
  }
  function hostHandleSpecJoin(msg) {
    if (!R || R.role !== 'host') return;
    if (!Array.isArray(R.specs)) R.specs = [];
    var reqId = msg.reqId, name = cleanName(msg.name) || '观众', tok = String(msg.token || ''), connId = String(msg.connId || '');
    var sp = null, i;
    for (i = 0; i < R.specs.length; i++) if (R.specs[i] && R.specs[i].token === tok) { sp = R.specs[i]; break; }
    if (sp) {
      if (sp.connId !== connId) { sp.connId = connId; sp.online = true; sp.lastSeen = now(); if (name && !sp.name) sp.name = name; }
      pubMsg({ t: 'joined', reqId: reqId, seat: -1, spec: true, specId: sp.id, name: sp.name });
      if (R.G || R.overState) { broadcastGame('reauth'); sendSpecPriv(sp); } else broadcastLobby();
      return;
    }
    if (R.specs.length >= 2) { pubMsg({ t: 'reject', reqId: reqId, reason: '观战席已满（最多 2 位观众）' }); return; }
    var id = 'x0';
    for (i = 0; i < 2; i++) { var cand = 'x' + i; if (!specById(cand)) { id = cand; break; } }
    sp = { id: id, name: name, token: tok, connId: connId, online: true, lastSeen: now() };
    R.specs.push(sp);
    saveHost();
    pubMsg({ t: 'joined', reqId: reqId, seat: -1, spec: true, specId: id, name: sp.name });
    if (R.G || R.overState) { broadcastGame('spectator'); sendSpecPriv(sp); } else broadcastLobby();
    try { UI.render(); } catch (e) {}
  }
  function hostAttach(seat, connId, name) {
    var s = R.seats[seat];
    if (!s || !s.token) return;
    if (s.connId && s.connId !== connId) sendSeat(seat, { t: 'replaced', connId: connId });
    s.connId = connId;
    s.online = true; s.lastSeen = now();
    if (name && !s.name) s.name = cleanName(name) || s.name;
    saveHost();
    if (R.G || R.overState) broadcastGame('reauth');
    else broadcastLobby();
    try { UI.render(); } catch (e) {}
  }
  function hostHandleReauth(msg) {
    if (!R || R.role !== 'host') return;
    if (msg.spec) {
      var sp = specById(String(msg.specId || ''));
      if (!sp || sp.token !== String(msg.token || '')) { pubMsg({ t: 'reauthFail', seat: -1, reason: '观战席位已失效' }); return; }
      sp.connId = String(msg.connId || '');
      sp.online = true; sp.lastSeen = now();
      if (R.G || R.overState) { broadcastGame('reauth'); sendSpecPriv(sp); } else broadcastLobby();
      return;
    }
    var seat = Number(msg.seat);
    if (!(seat >= 0 && seat < 4)) { pubMsg({ t: 'reauthFail', seat: msg.seat, reason: '座位无效' }); return; }
    var s = R.seats[seat];
    if (!s || !s.token || s.token !== String(msg.token || '')) {
      pubMsg({ t: 'reauthFail', seat: seat, reason: '座位已失效' });
      return;
    }
    hostAttach(seat, String(msg.connId || ''), msg.name);
  }
  function hostHandlePing(msg) {
    if (!R || R.role !== 'host') return;
    if (msg.spec) {
      var sp = specById(String(msg.specId || ''));
      if (!sp || sp.token !== String(msg.token || '')) return;
      var scid = String(msg.connId || '');
      if (scid && sp.connId !== scid) { sp.connId = scid; sp.online = true; sp.lastSeen = now(); if (R.G || R.overState) { broadcastGame('presence'); sendSpecPriv(sp); } else broadcastLobby(); return; }
      sp.lastSeen = now();
      if (!sp.online) {
        sp.online = true;
        if (R.G || R.overState) { broadcastGame('presence'); sendSpecPriv(sp); } else broadcastLobby();
        try { UI.render(); } catch (e) {}
      }
      return;
    }
    var seat = Number(msg.seat);
    if (!(seat >= 1 && seat < 4)) return;
    var s = R.seats[seat];
    if (!s || !s.token || s.token !== String(msg.token || '')) return;
    /* 重连/刷新后新连接的消息可能早于 reauth 到达：token 校验通过即接管新连接，避免准备/心跳被忽略 */
    var cid = String(msg.connId || '');
    if (cid && s.connId !== cid) hostAttach(seat, cid, msg.name);
    s.lastSeen = now();
    if (!s.online) {
      s.online = true;
      saveHost();
      if (R.G || R.overState) broadcastGame('presence'); else broadcastLobby();
      try { UI.render(); } catch (e) {}
    }
  }
  function sendAuthoritative(seat) {
    if (!R) return;
    if (R.G || R.overState) {
      broadcastGame('auth');
      if (seat === 0) { try { UI.render(); } catch (e) {} }
      else sendPrivTo(seat);
    } else {
      broadcastLobby();
    }
  }
  function hostHandleIntent(seat, msg) {
    if (!R || R.role !== 'host') return;
    var s = R.seats[seat];
    if (!s || !s.token) return;
    if (String(msg.token || '') !== s.token) return;           /* token 不对：直接忽略 */
    if (String(msg.connId || '') !== s.connId) return;          /* 旧连接：忽略 */
    if (!R.G || (R.G.phase !== 'bid' && R.G.phase !== 'play')) { sendAuthoritative(seat); return; }
    if (Number(msg.baseSeq) !== Number(R.seq || 0)) { sendAuthoritative(seat); return; }   /* 过期/重复指令 */
    var G = R.G, r = null;
    var actSeat = seat;
    if (G.match && G.match.on && G.match.format === '2v2') {
      actSeat = Engine.seatOfIdentity(G, seat);
      if (actSeat < 0) { sendAuthoritative(seat); return; }   /* 观战位只读，不能操作 */
    }
    if (msg.kind === 'bid') {
      if (G.phase !== 'bid' || actSeat !== G.bid.turn) { sendAuthoritative(seat); return; }
      r = Engine.bid(G, actSeat, String(msg.act || ''));
    } else if (msg.kind === 'play') {
      if (G.phase !== 'play' || actSeat !== G.turn) { sendAuthoritative(seat); return; }
      r = Engine.play(G, actSeat, Array.isArray(msg.ids) ? msg.ids.map(Number) : []);
    } else if (msg.kind === 'pass') {
      if (G.phase !== 'play' || actSeat !== G.turn) { sendAuthoritative(seat); return; }
      r = Engine.pass(G, actSeat);
    } else { sendAuthoritative(seat); return; }
    if (!r || !r.ok) { sendAuthoritative(seat); return; }       /* 非法指令：忽略并回发权威状态 */
    try { UI.resetSel(); } catch (e) {}
    if (r.redeal) {
      R.deadlineAt = 0;
      hostNewGame('都不叫，流局 —— 自动重新发牌', true);
      R.seq = 0; saveHost();
      broadcastGame('redeal');
      try { UI.render(); } catch (e) {}
      return;
    }
    hostAfterChange(msg.kind);
  }
  function hostHandleChoice(msg) {
    if (!R || R.role !== 'host' || !R.overState) return;
    var seat = Number(msg.seat);
    if (!(seat >= 0 && seat < R.config.count)) return;
    if (seat === 0) return;   /* 房主自己的选择走本地 */
    var s = R.seats[seat];
    if (!s || !s.token || s.token !== String(msg.token || '') || s.connId !== String(msg.connId || '')) return;
    if (R.overState.choices[seat] !== null) { broadcastGame('overchoice'); return; }
    hostApplyChoice(seat, msg.choice === 'continue' ? 'continue' : 'leave');
  }
  function hostHandleLeaveMsg(msg) {
    if (!R || R.role !== 'host') return;
    if (msg.spec) {
      var sp = specById(String(msg.specId || ''));
      if (!sp || sp.token !== String(msg.token || '') || sp.connId !== String(msg.connId || '')) return;
      R.specs = (R.specs || []).filter(function (x) { return x.id !== sp.id; });
      saveHost();
      if (R.G || R.overState) broadcastGame('presence'); else broadcastLobby();
      try { UI.render(); } catch (e) {}
      return;
    }
    var seat = Number(msg.seat);
    if (!(seat >= 1 && seat < 4)) return;
    var s = R.seats[seat];
    if (!s || !s.token || s.token !== String(msg.token || '') || s.connId !== String(msg.connId || '')) return;
    if (R.G && R.G.phase !== 'over') return;   /* 对局中不能直接离开，只能断线 */
    R.seats[seat] = emptySeat(seat);
    if (R.scores) R.scores[seat] = 0;
    saveHost();
    if (R.overState) { R.overState.choices[seat] = null; }
    broadcastLobby();
    try { UI.render(); } catch (e) {}
  }
  function hostApplyChoice(seat, ch) {
    if (!R || !R.overState) return;
    R.overState.choices[seat] = ch;
    R.overState.rev = (R.overState.rev || 0) + 1;
    if (ch === 'leave') {
      if (seat === 0) { hostDissolve('房主结束了比赛，房间已解散'); return; }
      var names = hostNames();
      var nm = names[seat] || ('玩家' + (seat + 1));
      var board = hostMakeBoard('玩家「' + nm + '」离开了比赛', '积分榜 · 玩家退出');
      R.lastBoard = board;
      boardInfo = board;
      R.seats[seat] = emptySeat(seat);
      if (R.scores) R.scores[seat] = 0;
      R.G = null; R.overState = null; R.seq = 0; R.deadlineAt = 0; R.offlineActAt = 0;
      try { Engine.clear(); } catch (e) {}
      saveHost();
      try { UI.closeModal(); } catch (e) {}
      overModalOpen = false; overSig = '';
      broadcastLobby();
      pubMsg({ t: 'board', board: board });
      nav('room'); try { UI.render(); } catch (e) {}
      showBoardModal(board, board.title);
      return;
    }
    var allC = true;
    for (var i = 0; i < R.config.count; i++) if (R.overState.choices[i] !== 'continue') { allC = false; break; }
    if (allC) {
      if (R.G && R.G.match && R.G.match.on) {
        if (R.G.match.over) { R.pendingMatch = null; R.scores = [0, 0, 0, 0]; R.scoredTs = 0; }
        else {
          var nmNext = clone(R.G.match);
          nmNext.round = Math.min(nmNext.total, (Number(nmNext.round) || 1) + 1);
          nmNext.roundDone = false; nmNext.over = false;
          R.pendingMatch = nmNext;
        }
      }
      hostStartGame();
      return;
    }
    saveHost();
    broadcastGame('overchoice');
    try { UI.render(); } catch (e) {}
  }
  function hostOverTimeout() {
    if (!R || !R.overState) return;
    var removed = [], i;
    for (i = 0; i < R.config.count; i++) {
      if (R.seats[i] && R.seats[i].token && R.overState.choices[i] === null) {
        if (i === 0) { hostDissolve('房主未选择，房间自动解散'); return; }
        removed.push(i);
      }
    }
    if (removed.length) {
      var board = hostMakeBoard('有玩家超时未选择，视为离开比赛', '积分榜 · 玩家退出');
      R.lastBoard = board;
      boardInfo = board;
      for (i = 0; i < removed.length; i++) {
        R.seats[removed[i]] = emptySeat(removed[i]);
        if (R.scores) R.scores[removed[i]] = 0;
      }
      R.G = null; R.overState = null; R.seq = 0; R.deadlineAt = 0;
      try { Engine.clear(); } catch (e) {}
      saveHost();
      try { UI.closeModal(); } catch (e) {}
      overModalOpen = false; overSig = '';
      broadcastLobby();
      pubMsg({ t: 'board', board: board });
      nav('room'); try { UI.render(); } catch (e) {}
      showBoardModal(board, board.title);
    }
  }
  function hostChangeConfig(key, val) {
    if (!R || R.role !== 'host') return;
    var cfg = R.config;
    if ((R.G || R.overState) && ['matchOn', 'matchFormat', 'matchRounds', 'matchSide'].indexOf(key) >= 0) {
      toast(R.G && R.G.phase === 'over' ? '本局已结束，等待结算选择完成后再修改比赛设置' : '比赛进行中不能修改比赛设置，请等本场结束后再改');
      return;
    }
    if (key === 'matchOn') {
      var on = val === true;
      var occ = occupiedCount();
      if (on) {
        cfg.matchOn = true;
        if (occ >= 4) { cfg.matchFormat = '2v2'; cfg.count = 4; }
        else { cfg.matchFormat = '3p'; cfg.count = 3; }
      } else {
        cfg.matchOn = false;
        cfg.count = occ >= 4 ? 4 : 3;
      }
    } else if (key === 'matchFormat') {
      var fmt = val === '2v2' ? '2v2' : '3p';
      var occF = occupiedCount();
      if (fmt === '3p' && occF > 3) { toast('当前已有 ' + occF + ' 人入座；标准 3 人个人赛只能 3 人，请先移出多出的玩家再切换'); return; }
      cfg.matchFormat = fmt;
      cfg.count = fmt === '2v2' ? 4 : 3;
    } else if (key === 'matchRounds') {
      var nr = Math.round(Number(val));
      if (!isNaN(nr)) cfg.matchRounds = Math.max(1, Math.min(99, nr));
    } else if (key === 'matchSide') {
      cfg.matchSide = val === 'blue' ? 'blue' : 'red';
    } else if (key === 'count') {
      if (cfg.matchOn) return;   /* 比赛模式人数由赛制固定：3 人个人赛 / 2V2 为 4 人房 */
      var n = Number(val) === 4 ? 4 : (Number(val) === 2 ? 2 : 3);
      var occ = occupiedCount();
      if (n < occ) { toast('当前已有 ' + occ + ' 人入座，人数不能小于入座人数'); return; }
      var far = -1;
      for (var ci = n; ci < 4; ci++) if (R.seats[ci] && R.seats[ci].token) { far = ci; break; }
      if (far >= 0) { toast('座位 ' + (far + 1) + ' 还有玩家，请先移出或等其离开后再改为 ' + n + ' 人'); return; }
      cfg.count = n;
    } else if (key === 'fourMode') cfg.fourMode = val === '2v2' ? '2v2' : '1v3';
    else if (key === 'rule') cfg.rule = val === 'ting' ? 'ting' : 'standard';
    else if (key === 'tingType') { if (['rank', 'single', 'public', 'super', 'tiandi'].indexOf(val) >= 0) cfg.tingType = val; }
    else if (key === 'publicMode') cfg.publicMode = val === 'same' ? 'same' : 'card';
    else if (key === 'softBomb') cfg.softBomb = val !== false;
    else if (key === 'fiveBomb') cfg.fiveBomb = val !== false;
    else if (key === 'twoRule') cfg.twoRule = val === 'no34' ? 'no34' : 'simple';
    else if (key === 'aiLevel') { if (['easy', 'normal', 'hard'].indexOf(val) >= 0) cfg.aiLevel = val; }
    else if (key === 'timeoutSec') { if (TIMEOUT_CHOICES.indexOf(Number(val)) >= 0) cfg.timeoutSec = Number(val); }
    else if (key === 'optTriple2') cfg.optTriple2 = val !== false;
    else if (key === 'optFour2') cfg.optFour2 = val !== false;
    else if (key === 'optForceCall') cfg.optForceCall = val !== false;
    else if (key === 'opt4Triple1') cfg.opt4Triple1 = val !== false;
    else if (key === 'opt4Triple2') cfg.opt4Triple2 = val !== false;
    else if (key === 'opt4Four2') cfg.opt4Four2 = val !== false;
    else if (key === 'opt4Plane1') cfg.opt4Plane1 = val !== false;
    else if (key === 'opt4Plane2') cfg.opt4Plane2 = val !== false;
    else if (key === 'opt4Joker2') cfg.opt4Joker2 = val !== false;
    else if (key === 'opt4Joker3') cfg.opt4Joker3 = val !== false;
    else if (key === 'timeoutAI') cfg.timeoutAI = val !== false;
    else if (key === 'timeoutAutoPass') cfg.timeoutAutoPass = val !== false;
    else if (key === 'offlineAI') cfg.offlineAI = val !== false;
    else if (key === 'specView') cfg.specView = val === 'played' ? 'played' : 'open';
    cfg.presetName = '';   /* 手动调整规则后不再标记为某个预设方案 */
    saveHost();
    if (R.G || R.overState) { broadcastConfig(); if (key === 'specView') sendSpecPrivAll(); } else broadcastLobby();
    try { UI.render(); } catch (e) {}
    if (settingsModalOpen) renderSettingsModal();
  }
  var PRESET_CFG_MAP = {
    rule: 'rule', tingType: 'tingType', tingPublicMode: 'publicMode', tingSoftBomb: 'softBomb', tingFiveBomb: 'fiveBomb',
    twoRule: 'twoRule', optTriple2: 'optTriple2', optFour2: 'optFour2', optForceCall: 'optForceCall',
    opt4Triple1: 'opt4Triple1', opt4Triple2: 'opt4Triple2', opt4Four2: 'opt4Four2', opt4Plane1: 'opt4Plane1',
    opt4Plane2: 'opt4Plane2', opt4Joker2: 'opt4Joker2', opt4Joker3: 'opt4Joker3'
  };
  function hostApplyPreset(index) {
    if (!R || R.role !== 'host') return;
    var p = (window.App && App.S && App.S.rulePresets || [])[Number(index)];
    if (!p || !p.cfg) { toast('没有找到这个规则方案'); return; }
    var cfg = R.config;
    Object.keys(PRESET_CFG_MAP).forEach(function (sk) {
      if (p.cfg[sk] === undefined) return;
      var ck = PRESET_CFG_MAP[sk], val = p.cfg[sk];
      if (ck === 'rule') cfg.rule = val === 'ting' ? 'ting' : 'standard';
      else if (ck === 'tingType') { if (['rank', 'single', 'public', 'super', 'tiandi'].indexOf(val) >= 0) cfg.tingType = val; }
      else if (ck === 'publicMode') cfg.publicMode = val === 'same' ? 'same' : 'card';
      else if (ck === 'twoRule') cfg.twoRule = val === 'no34' ? 'no34' : 'simple';
      else cfg[ck] = val !== false;
    });
    cfg.presetName = String(p.name || '').slice(0, 12);
    saveHost();
    if (R.G || R.overState) broadcastConfig(); else broadcastLobby();
    beepSafe();
    try { UI.render(); } catch (e) {}
    if (settingsModalOpen) renderSettingsModal();
    toast('已套用规则方案：' + cfg.presetName + '（已同步所有玩家）');
  }
  function beepSafe() { try { if (typeof beep === 'function') beep(560, 0.04, 'triangle', 0.035); } catch (e) {} }

  /* ================= 访客 ================= */
  function startGuestJoin(name, code, isReauth, spec) {
    R = {
      role: 'guest', code: code, mySeat: -1, token: Net.genToken(), name: name, connId: Net.genConnId(),
      seats: null, config: null, G: null, overState: null, over: null, seq: 0,
      roomKey: null, seatKey: null, priv: null, pubG: null, pubDeadlineAt: 0, specs: [],
      netOnline: true, error: '', pending: null, reauthing: !!isReauth, spec: !!spec, specId: '',
      lastHostSeen: now(), hostOffline: false, lastTs: 0, lastHandSig: '',
      scores: [0, 0, 0, 0], lastBoard: null, history: []
    };
    return Net.deriveRoomKey(code).then(function (k) {
      R.roomKey = k;
      return ensureNet();
    }).then(function () {
      subscribeAll();
      startGuestTimers();
      if (isReauth) {
        /* 用于刷新恢复：已有 token / seat */
        sendGuestReauth();
      } else {
        R.pending = { reqId: Net.genConnId(), name: name, spec: !!R.spec };
        var sendJoin = function () {
          if (R && R.pending && R.pending.reqId) pubMsg({ t: 'join', reqId: R.pending.reqId, name: name, token: R.token, connId: R.connId, spec: !!R.spec });
        };
        sendJoin();
        /* 公共信令可能丢包：未收到应答前每 1.8 秒重发一次 join（房主按 token 去重，不会重复占座） */
        if (R.joinTimer) clearInterval(R.joinTimer);
        R.joinTimer = setInterval(sendJoin, 1800);
        setTimeout(function () {
          if (R && R.pending && R.pending.reqId) {
            R.pending = null; R.error = '加入房间超时：请检查房间码，或确认房主在线';
            stopTimers();
            try { Net.close(); Net._clearTopics(); } catch (e) {}
            try { UI.render(); } catch (e) {}
          }
        }, 15000);
      }
    });
  }
  function startGuestJoinFlow() {
    return startGuestJoin(R.name, R.code, false, !!R.spec);
  }
  function sendGuestReauth() {
    if (!R || R.role !== 'guest') return;
    if (R.reauthTimer) clearTimeout(R.reauthTimer);
    var rmsg = { t: 'reauth', seat: R.mySeat, token: R.token, name: R.name, connId: R.connId };
    if (R.spec) { rmsg.spec = true; rmsg.specId = R.specId; }
    pubMsg(rmsg);
    R.reauthTimer = setTimeout(function () {
      if (R && R.role === 'guest' && R.reauthing) {
        clearGuestSession();
        var code = R.code, seat = R.mySeat;
        R.reauthing = false; R.error = '未能回到原房间（可能已解散或座位失效）';
        stopTimers();
        try { Net.close(); Net._clearTopics(); } catch (e) {}
        R = null;
        void code; void seat;
        nav('net'); try { UI.render(); } catch (e) {}
      }
    }, 8000);
  }
  function startGuestTimers() {
    if (!R || R.role !== 'guest') return;
    if (R.hbTimer) clearInterval(R.hbTimer);
    if (R.watchTimer) clearInterval(R.watchTimer);
    R.hbTimer = setInterval(function () {
      if (!R || R.role !== 'guest' || !Net.connected() || (R.mySeat < 0 && !R.spec)) return;
      if (R.spec) pubMsg({ t: 'ping', spec: true, specId: R.specId, token: R.token, connId: R.connId });
      else pubMsg({ t: 'ping', seat: R.mySeat, token: R.token, connId: R.connId });
    }, HEARTBEAT_MS);
    R.watchTimer = setInterval(guestWatch, 1000);
    startUiTimer();
  }
  function guestWatch() {
    if (!R || R.role !== 'guest' || (R.mySeat < 0 && !R.spec)) return;
    if (!Net.connected()) return;
    var t = now();
    var off = t - R.lastHostSeen > HOST_OFFLINE_MS;
    if (off !== !!R.hostOffline) { R.hostOffline = off; updateBanner(); }
    if (t - R.lastHostSeen > HOST_GONE_MS) {
      dissolveLocal('房主长时间离线，房间已解散');
    }
  }
  function guestApplyLobby(msg) {
    if (!R || R.role !== 'guest') return;
    if (R.reauthing) { R.reauthing = false; if (R.reauthTimer) { clearTimeout(R.reauthTimer); R.reauthTimer = null; } }
    R.seats = msg.seats; R.config = sanitizeConfig(msg.config);
    if (Array.isArray(msg.specs)) R.specs = msg.specs;
    R.scores = Array.isArray(msg.scores) ? msg.scores.slice(0, 4) : [0, 0, 0, 0];
    R.lastBoard = msg.board || null;
    if (Array.isArray(msg.history)) R.history = msg.history.slice(-30);
    if (Array.isArray(msg.chat)) R.chat = msg.chat.slice(-30);
    R.pubG = null; R.priv = null; R.overState = null; R.over = null;
    R.G = null;
    if (R.mySeat >= 0 && R.seats && R.seats[R.mySeat] && R.seats[R.mySeat].name) {
      var nmNow = R.seats[R.mySeat].name;
      if (nmNow !== R.name) { R.name = nmNow; saveGuestSession(); }
    }
    var g = null; try { g = Engine.state(); } catch (e) {}
    if (g && g.mode === 'online') { try { Engine.clear(); } catch (e) {} }
    try { UI.closeModal(); } catch (e) {}
    overModalOpen = false; overSig = '';
    if (curView() !== 'room') nav('room');
    try { UI.render(); } catch (e) {}
  }
  function guestApplyPub(msg) {
    if (!R || R.role !== 'guest') return;
    if (R.reauthing) { R.reauthing = false; if (R.reauthTimer) { clearTimeout(R.reauthTimer); R.reauthTimer = null; } }
    R.lastHostSeen = now();
    if (R.hostOffline) { R.hostOffline = false; updateBanner(); }
    R.pubG = msg.g; R.seq = msg.seq || 0;
    if (msg.replay && msg.g && msg.replay.ts === msg.g.ts) R.replay = msg.replay;
    else if (!R.replay || !msg.g || R.replay.ts !== msg.g.ts) R.replay = null;
    R.seats = msg.seats; R.config = sanitizeConfig(msg.config);
    if (Array.isArray(msg.specs)) R.specs = msg.specs;
    if (Array.isArray(msg.scores)) R.scores = msg.scores.slice(0, 4);
    if (Array.isArray(msg.history)) R.history = msg.history.slice(-30);
    if (Array.isArray(msg.chat)) R.chat = msg.chat.slice(-30);
    R.pubDeadlineAt = msg.deadlineRemain ? now() + msg.deadlineRemain : 0;
    if (msg.over) {
      var prevOver = R.over;
      var nextOver = { ts: msg.over.ts, rev: msg.over.rev || 0, sec: msg.over.sec, choices: msg.over.choices.slice(), deadlineAt: now() + msg.over.remain };
      var sameTs = prevOver && prevOver.ts === nextOver.ts;
      var prevRev = sameTs ? (prevOver.rev || 0) : -1;
      if (sameTs && nextOver.rev < prevRev) {
        /* 迟到的旧结算广播（rev 更小）：丢弃，保留更新的选择状态 */
      } else if (sameTs && nextOver.rev === prevRev) {
        /* 同一版本：保留本地尚未被房主确认的乐观选择，避免按钮闪回 */
        if (!R.spec && prevOver.local && nextOver.choices[R.mySeat] !== prevOver.local) {
          nextOver.choices[R.mySeat] = prevOver.local;
          nextOver.local = prevOver.local;
        }
        R.over = nextOver;
      } else {
        R.over = nextOver;
        if (!R.spec && prevOver && prevOver.local === 'continue' && nextOver.choices[R.mySeat] === 'continue') R._choiceAcked = true;
      }
    } else R.over = null;
    var newTs = R.pubG.ts !== R.lastTs;
    if (newTs) {
      R.lastTs = R.pubG.ts;
      try { UI.resetSel(); } catch (e) {}
      if (overModalOpen) { try { UI.closeModal(); } catch (e) {} overModalOpen = false; overSig = ''; }
    }
    rebuildGv();
    if (curView() !== 'game') nav('game');
    try { UI.render(); } catch (e) {}
  }
  function rebuildGv() {
    if (!R || R.role !== 'guest' || !R.pubG) return;
    var p = R.pubG, pv = R.priv;
    var mySeat = R.mySeat;
    var placeholders = function (n) { var a = []; for (var i = 0; i < n; i++) a.push({ id: -1 - i, r: 0, s: 0 }); return a; };
    if (R.spec) {
      var useSp = pv && pv.ts === p.ts;
      var open = !!(useSp && pv.specOpen && Array.isArray(pv.hands));
      var SG = clone(p);
      SG.hands = [];
      for (var ss = 0; ss < p.count; ss++) SG.hands.push(open && pv.hands[ss] ? clone(pv.hands[ss]) : placeholders(p.handCnt[ss] || 0));
      SG.bottom = (open && p.landlord >= 0 && Array.isArray(pv.bottom) && pv.bottom.length) ? clone(pv.bottom)
        : ((p.bottom && p.bottom.length) ? clone(p.bottom) : placeholders(p.bottomCount || 0));
      SG.hs = null;
      SG.mode = 'online';
      SG.replay = (p.phase === 'over' && R.replay && R.replay.ts === p.ts) ? clone(R.replay) : null;
      SG.online = {
        mySeat: -1, spectator: true, spectatorOpen: open, ctr: null, seq: R.seq,
        deadlineAt: R.pubDeadlineAt || 0, hostOffline: !!R.hostOffline, netOnline: R.netOnline !== false
      };
      Engine.restore(SG);
      return;
    }
    var usePv = pv && pv.ts === p.ts;
    var hand = usePv ? (pv.hand || []).slice() : [];
    var G = clone(p);
    G.hands = [];
    var vs = mySeat;
    if (G.match && G.match.on && G.match.format === '2v2' && G.seatPlayer && Engine.viewSeatOfIdentity) {
      var vv = Engine.viewSeatOfIdentity(G, mySeat);
      if (vv != null && vv >= 0) vs = vv;
    }
    for (var s = 0; s < p.count; s++) G.hands.push(s === vs ? hand : placeholders(p.handCnt[s] || 0));
    G.bottom = (p.bottom && p.bottom.length) ? p.bottom.slice() : placeholders(p.bottomCount || 0);
    G.hs = null;
    G.mode = 'online';
    G.replay = (p.phase === 'over' && R.replay && R.replay.ts === p.ts) ? clone(R.replay) : null;
    G.online = {
      mySeat: mySeat, ctr: usePv ? pv.ctr : null, seq: R.seq,
      deadlineAt: R.pubDeadlineAt || 0,
      hostOffline: !!R.hostOffline, netOnline: R.netOnline !== false
    };
    Engine.restore(G);
    /* 手牌变化时清空本地选牌 */
    var sig = hand.map(function (c) { return c.id; }).join(',');
    if (R.lastHandSig !== sig) { R.lastHandSig = sig; try { UI.resetSel(); } catch (e) {} }
  }
  function guestSendIntent(kind, payload) {
    if (!R || R.role !== 'guest' || R.spec) return;
    if (!Net.connected()) { toast('网络重连中，请稍候…'); return; }
    var G = null; try { G = Engine.state(); } catch (e) {}
    if (!G || G.mode !== 'online' || G.phase === 'over') return;
    var actor = G.phase === 'bid' ? G.bid.turn : G.turn;
    var myAct = R.mySeat;
    if (G.match && G.match.on && G.match.format === '2v2' && Engine.seatOfIdentity) {
      myAct = Engine.seatOfIdentity(G, R.mySeat);
      if (myAct < 0) return;   /* 观战位只能看队友牌，不能操作 */
    }
    if (actor !== myAct) return;
    sendSeat(R.mySeat, {
      t: 'intent', token: R.token, connId: R.connId, kind: kind,
      act: payload && payload.act, ids: payload && payload.ids, baseSeq: R.seq || 0
    });
  }
  function guestChoice(ch) {
    if (!R || R.role !== 'guest' || R.spec) return;
    if (!Net.connected()) { toast('网络重连中，请稍候…'); return; }
    if (R.over) { R.over.choices[R.mySeat] = ch; if (ch === 'continue') { R.over.local = ch; R._choiceAcked = false; R._lastChoiceAt = now(); } }
    if (ch === 'leave') {
      try { boardInfo = guestMakeBoard('你离开了比赛', '积分榜 · 你已离开比赛'); } catch (e) {}
      var pLv = pubMsg({ t: 'choice', seat: R.mySeat, token: R.token, connId: R.connId, choice: 'leave' });
      var finishLeave = function () {
        if (R && R.role === 'guest') {
          clearGuestSession(); stopTimers();
          try { Net.close(); Net._clearTopics(); } catch (e) {}
          var G0 = null; try { G0 = Engine.state(); } catch (e) {}
          if (G0 && G0.mode === 'online') { try { Engine.clear(); } catch (e) {} }
          R = null;
          try { UI.closeModal(); } catch (e) {}
          overModalOpen = false; overSig = '';
          nav('net'); try { UI.render(); } catch (e) {}
          toast('已离开房间');
        }
      };
      Promise.resolve(pLv).then(function () { setTimeout(finishLeave, 80); }, function () { setTimeout(finishLeave, 80); });
      setTimeout(finishLeave, 700);
      return;
    }
    pubMsg({ t: 'choice', seat: R.mySeat, token: R.token, connId: R.connId, choice: 'continue' });
    renderOverModal(true);
  }
  function guestLeaveLobby() {
    if (!R || R.role !== 'guest') return;
    var lmsg = { t: 'leave', seat: R.mySeat, token: R.token, connId: R.connId };
    if (R.spec) { lmsg.spec = true; lmsg.specId = R.specId; }
    var p = pubMsg(lmsg);
    var finish = function () {
      if (!R || R.role !== 'guest') return;
      clearGuestSession(); stopTimers();
      try { Net.close(); Net._clearTopics(); } catch (e) {}
      R = null;
      try { UI.closeModal(); } catch (e) {}
      nav('net'); try { UI.render(); } catch (e) {}
      toast('已离开房间');
    };
    Promise.resolve(p).then(function () { setTimeout(finish, 80); }, function () { setTimeout(finish, 80); });
    setTimeout(finish, 700);
  }
  function guestReady(flag) {
    if (!R || R.role !== 'guest' || R.mySeat < 0) return;
    pubMsg({ t: 'ready', seat: R.mySeat, token: R.token, connId: R.connId, ready: !!flag });
  }
  function guestRename(name) {
    if (!R || R.role !== 'guest') return;
    if (R.spec) { toast('观战席暂不支持改名，入场昵称就是你的观众名'); return; }
    if (R.G || R.over) { toast('对局进行中暂不能改名，回到房间大厅后可改'); return; }
    var nm = cleanName(name);
    if (!nm) { toast('名字不能为空（最多 8 个字）'); return; }
    pubMsg({ t: 'rename', seat: R.mySeat, token: R.token, connId: R.connId, name: nm });
    toast('正在改名…');
  }

  /* ---- 快捷短语 / 表情（房主校验后广播，带节流与白名单） ---- */
  function pushChat(item) {
    if (!R || !item) return;
    if (!Array.isArray(R.chat)) R.chat = [];
    R.chat.push({ id: item.id || (now() + '-' + Math.floor(Math.random() * 1e6)), seat: Number(item.seat) || 0, name: String(item.name || '').slice(0, 8), kind: item.kind === 'emoji' ? 'emoji' : 'phrase', text: String(item.text || '').slice(0, CHAT_MAX), ts: Number(item.ts) || now() });
    if (R.chat.length > 30) R.chat = R.chat.slice(-30);
  }
  function sendChat(kind, text) {
    if (!R) return;
    if (!chatAllowed()) { toast('已关闭快捷短语与表情（可在「我的设置」中重新开启）'); return; }
    var k = kind === 'emoji' ? 'emoji' : 'phrase';
    var tx = cleanChatText(text);
    if (k === 'emoji' && QUICK_EMOJIS.indexOf(tx) < 0) return;
    if (k === 'phrase' && QUICK_PHRASES.indexOf(tx) < 0) return;
    var t = now();
    if (R._chatLast && t - R._chatLast < CHAT_GAP_MS) { toast('发送太快了，稍等一下'); return; }
    R._chatLast = t;
    if (R.role === 'host') {
      var nm0 = (R.seats && R.seats[0] && R.seats[0].name) || R.name || '房主';
      var item = { id: String(t) + '-0', seat: 0, name: nm0, kind: k, text: tx, ts: t };
      pushChat(item);
      pubMsg({ t: 'chatmsg', msg: item });
      try { UI.closeModal(); UI.render(); } catch (e) {}
    } else if (R.role === 'guest' && (R.mySeat >= 0 || R.spec)) {
      if (R.spec) pubMsg({ t: 'chat', spec: true, specId: R.specId, token: R.token, connId: R.connId, kind: k, text: tx });
      else pubMsg({ t: 'chat', seat: R.mySeat, token: R.token, connId: R.connId, kind: k, text: tx });
    }
  }
  function hostHandleChat(msg) {
    if (!R || R.role !== 'host') return;
    if (msg.spec) {
      var sp = specById(String(msg.specId || ''));
      if (!sp || sp.token !== String(msg.token || '')) return;
      if (msg.connId && sp.connId && sp.connId !== String(msg.connId || '')) return;
      var k0 = msg.kind === 'emoji' ? 'emoji' : 'phrase';
      var tx0 = cleanChatText(msg.text);
      if (k0 === 'emoji' && QUICK_EMOJIS.indexOf(tx0) < 0) return;
      if (k0 === 'phrase' && QUICK_PHRASES.indexOf(tx0) < 0) return;
      var t0 = now();
      if (!R._chatLastBySeat) R._chatLastBySeat = {};
      var key0 = 'spec:' + sp.id;
      if (R._chatLastBySeat[key0] && t0 - R._chatLastBySeat[key0] < CHAT_GAP_MS) return;
      R._chatLastBySeat[key0] = t0;
      var it0 = { id: String(t0) + '-x', seat: -1, name: sp.name || '观众', kind: k0, text: tx0, ts: t0 };
      pushChat(it0);
      pubMsg({ t: 'chatmsg', msg: it0 });
      try { if (curView() === 'room' || curView() === 'game') UI.render(); } catch (e) {}
      return;
    }
    var seat = Number(msg.seat);
    if (!(seat >= 1 && seat < 4)) return;
    var s = R.seats[seat];
    if (!s || !s.token || s.token !== String(msg.token || '')) return;
    if (msg.connId && s.connId && s.connId !== String(msg.connId || '')) return;
    var k = msg.kind === 'emoji' ? 'emoji' : 'phrase';
    var tx = cleanChatText(msg.text);
    if (k === 'emoji' && QUICK_EMOJIS.indexOf(tx) < 0) return;
    if (k === 'phrase' && QUICK_PHRASES.indexOf(tx) < 0) return;
    var t = now();
    if (!R._chatLastBySeat) R._chatLastBySeat = {};
    if (R._chatLastBySeat[seat] && t - R._chatLastBySeat[seat] < CHAT_GAP_MS) return;
    R._chatLastBySeat[seat] = t;
    var item = { id: String(t) + '-' + seat, seat: seat, name: s.name || ('玩家' + (seat + 1)), kind: k, text: tx, ts: t };
    pushChat(item);
    pubMsg({ t: 'chatmsg', msg: item });
    try { if (curView() === 'room' || curView() === 'game') UI.render(); } catch (e) {}
  }
  function chatLogHTML(limit) {
    var list = (R && Array.isArray(R.chat)) ? R.chat.slice(-(limit || 6)) : [];
    if (!list.length) return '<div class="net-chat-empty">还没有快捷消息，点下方按钮发一条吧</div>';
    return '<div class="net-chat-log">' + list.map(function (m) {
      return '<div class="nc-row' + (m.seat === (R && R.mySeat) ? ' me' : '') + (m.kind === 'emoji' ? ' emoji' : '') + '">' +
        '<span class="nc-who">' + esc(m.name || ('玩家' + ((Number(m.seat) || 0) + 1))) + '</span>' +
        '<span class="nc-text">' + esc(m.text) + '</span></div>';
    }).join('') + '</div>';
  }
  function chatBarHTML(compact) {
    if (!R) return '';
    if (!chatAllowed()) return '';
    return '<div class="net-chat-bar' + (compact ? ' compact' : '') + '">' + chatLogHTML(compact ? 3 : 8) +
      '<div class="nc-btns"><button class="btn ghost" data-oact="quick-chat">' + oic('chat') + '快捷短语</button>' +
      '<button class="btn ghost" data-oact="quick-emoji">' + oic('smile') + '表情</button></div></div>';
  }

  /* ---- 房主收到 ready（走 pub） ---- */
  function hostHandleReady(msg) {
    if (!R || R.role !== 'host') return;
    var seat = Number(msg.seat);
    if (!(seat >= 1 && seat < 4)) return;
    var s = R.seats[seat];
    if (!s || !s.token || s.token !== String(msg.token || '')) return;
    var rcid = String(msg.connId || '');
    if (rcid && s.connId !== rcid) hostAttach(seat, rcid, msg.name);
    if (R.G || R.overState) return;
    s.ready = !!msg.ready;
    saveHost();
    broadcastLobby();
    try { UI.render(); } catch (e) {}
  }

  /* ================= 消息入口 ================= */
  function handleRaw(topic, payload) {
    if (!R || !R.code) {
      /* 没有会话时忽略一切消息 */
      return;
    }
    var pub = Net.pubTopic(R.code);
    if (topic === pub) {
      if (!R.roomKey) return;
      Net.decrypt(R.roomKey, payload).then(function (msg) {
        if (!msg || !R || msg.code !== R.code) return;
        if (msg.from && msg.from === R.connId && msg.t !== 'join') {
          /* 自己发出的消息（MQTT 回显）：除客人的 join 等不回显处理外，其余忽略 */
          return;
        }
        handlePub(msg);
      });
      return;
    }
    if (R.role === 'guest' && R.spec && R.specId && topic === Net.seatTopic(R.code, R.specId)) {
      Net.deriveSeatKey(R.code, R.token).then(function (k) { return Net.decrypt(k, payload); }).then(function (msg) {
        if (!msg || !R || msg.seat !== R.specId) return;
        handlePriv(msg);
      });
      return;
    }
    if (topic === Net.seatTopic(R.code, R.mySeat)) {
      var token = R.role === 'host' ? (R.seats[R.mySeat] && R.seats[R.mySeat].token) : R.token;
      if (!token) return;
      Net.deriveSeatKey(R.code, token).then(function (k) { return Net.decrypt(k, payload); }).then(function (msg) {
        if (!msg || !R || msg.seat !== R.mySeat) return;
        handlePriv(msg);
      });
      return;
    }
    if (R.role === 'host') {
      for (var s = 0; s < R.config.count; s++) {
        if (topic === Net.seatTopic(R.code, s)) {
          var tok = R.seats[s] && R.seats[s].token;
          if (!tok) return;
          (function (seat) {
            Net.deriveSeatKey(R.code, tok).then(function (k) { return Net.decrypt(k, payload); }).then(function (msg) {
              if (!msg || !R) return;
              if (msg.t === 'intent') hostHandleIntent(seat, msg);
            });
          })(s);
          return;
        }
      }
    }
  }
  function handlePub(msg) {
    if (!R) return;
    if (R.role === 'host') {
      if (msg.t === 'join') hostHandleJoin(msg);
      else if (msg.t === 'reauth') hostHandleReauth(msg);
      else if (msg.t === 'ping') hostHandlePing(msg);
      else if (msg.t === 'ready') hostHandleReady(msg);
      else if (msg.t === 'choice') hostHandleChoice(msg);
      else if (msg.t === 'leave') hostHandleLeaveMsg(msg);
      else if (msg.t === 'rename') hostHandleRename(msg);
      else if (msg.t === 'chat') hostHandleChat(msg);
      return;
    }
    /* guest */
    if (msg.t === 'joined') {
      if (R.pending && msg.reqId === R.pending.reqId) {
        R.mySeat = Number(msg.seat); R.pending = null;
        if (msg.spec) { R.spec = true; R.specId = String(msg.specId || ''); }
        inviteCode = '';
        if (R.joinTimer) { clearInterval(R.joinTimer); R.joinTimer = null; }
        if (msg.name) R.name = msg.name;
        if (window.App && App.S) { App.S.onlineName = R.name; try { App.saveSet(); } catch (e) {} }
        saveGuestSession();
        if (curView() !== 'room') nav('room');
        try { UI.render(); } catch (e) {}
        if (R.spec) pubMsg({ t: 'ping', spec: true, specId: R.specId, token: R.token, connId: R.connId });
        else pubMsg({ t: 'ping', seat: R.mySeat, token: R.token, connId: R.connId });
      }
      return;
    }
    if (msg.t === 'reject') {
      if (R.pending && msg.reqId === R.pending.reqId) {
        var why = msg.reason || '加入失败';
        R.pending = null; R.error = why;
        netNotice = why;
        if (R.joinTimer) { clearInterval(R.joinTimer); R.joinTimer = null; }
        stopTimers();
        try { Net.close(); Net._clearTopics(); } catch (e) {}
        var keepMsg = why;
        R = null;
        try { UI.render(); } catch (e) {}
        toast(keepMsg);
      }
      return;
    }
    if (msg.t === 'lobby') { guestApplyLobby(msg); return; }
    if (msg.t === 'pub') { guestApplyPub(msg); return; }
    if (msg.t === 'chatmsg') {
      var cm = msg.msg;
      if (cm && R) {
        if (!Array.isArray(R.chat)) R.chat = [];
        var dup = R.chat.some(function (x) { return String(x.id) === String(cm.id); });
        if (!dup) { pushChat(cm); if (curView() === 'room' || curView() === 'game') { try { UI.render(); } catch (e) {} } }
      }
      return;
    }
    if (msg.t === 'config') {
      if (msg.config) R.config = sanitizeConfig(msg.config);
      if (msg.seats) R.seats = msg.seats;
      if (Array.isArray(msg.scores)) R.scores = msg.scores.slice(0, 4);
      if (msg.board !== undefined) R.lastBoard = msg.board || null;
      if (Array.isArray(msg.history)) R.history = msg.history.slice(-30);
      if (Array.isArray(msg.chat)) R.chat = msg.chat.slice(-30);
      if (settingsModalOpen) renderSettingsModal();
      if (curView() === 'room') { try { UI.render(); } catch (e) {} }
      return;
    }
    if (msg.t === 'final') {
      boardInfo = msg.board || boardInfo;
      if (R && msg.board) R.lastBoard = msg.board;
      return;
    }
    if (msg.t === 'board') {
      boardInfo = msg.board || boardInfo;
      if (R) {
        R.lastBoard = msg.board || R.lastBoard;
        if (curView() === 'room') { try { UI.render(); } catch (e) {} }
        showBoardModal(msg.board, msg.board && msg.board.title);
      }
      return;
    }
    if (msg.t === 'hping') {
      R.lastHostSeen = now();
      if (R.hostOffline) { R.hostOffline = false; updateBanner(); }
      return;
    }
    if (msg.t === 'dissolve') { dissolveLocal(msg.reason || '房主解散了房间'); return; }
    if (msg.t === 'replaced') {
      if (msg.connId && R && msg.connId !== R.connId) kickLocal('你的座位已在其他设备重新连接');
      return;
    }
    if (msg.t === 'reauthFail') {
      if ((R.spec && msg.seat < 0) || (!R.spec && Number(msg.seat) === R.mySeat)) kickLocal('无法回到原座位（' + (msg.reason || '座位已失效') + '）');
      return;
    }
  }
  function handlePriv(msg) {
    if (!R || R.role !== 'guest') return;
    if (msg.t === 'replaced') {
      if (msg.connId && msg.connId !== R.connId) kickLocal('你的座位已在其他设备重新连接');
      return;
    }
    if (msg.t === 'kicked') {
      kickLocal(msg.reason || '你已被房主移出房间');
      return;
    }
    if (msg.t === 'becomeHost') {
      guestBecomeHost(msg);
      return;
    }
    if (msg.t === 'priv') {
      R.priv = msg;
      if (Array.isArray(msg.scores)) R.scores = msg.scores.slice(0, 4);
      if (Array.isArray(msg.history)) R.history = msg.history.slice(-30);
      if (R.pubG && msg.ts === R.pubG.ts) {
        rebuildGv();
        if (curView() === 'game') { try { UI.render(); } catch (e) {} }
      }
      return;
    }
  }
  function onNetStatus(st) {
    if (!R) return;
    R.netOnline = (st === 'online');
    if (st === 'online') {
      subscribeAll();
      R.lastHostSeen = now();
      if (R.role === 'guest' && (R.mySeat >= 0 || R.spec)) {
        /* mqtt 自动重连成功：重新上报存在（断线期间的广播房主会在收到心跳后补发） */
        if (R.spec) pubMsg({ t: 'ping', spec: true, specId: R.specId, token: R.token, connId: R.connId });
        else pubMsg({ t: 'ping', seat: R.mySeat, token: R.token, connId: R.connId });
      } else if (R.role === 'host') {
        if (R.G || R.overState) broadcastGame('presence'); else broadcastLobby();
      }
    }
    updateBanner();
  }

  /* ================= 视图：入口 / 房间 / 对局附加条 / 结算弹窗 ================= */
  function header(title, sub, actsHTML, back) {
    return '<header class="topbar"><div class="brand">' +
      (back ? '<button class="btn ghost" data-nav="">← 首页</button>' : '') +
      '<div><h1>' + title + '</h1><div class="sub">' + sub + '</div></div></div>' +
      '<div class="topbar-acts">' + (actsHTML || '') + '</div></header>';
  }
  function netMsgText() {
    if (!R) return '';
    if (R.error) return R.error;
    return '';
  }
  function viewNet() {
    var nm = (R && R.name) || (window.App && App.S && App.S.onlineName) || '';
    var busy = !!(R && (R.pending || R.reauthing));
    var status = '';
    if (R && R.reauthing) status = '正在凭本地凭证回到房间…';
    else if (R && R.pending) status = '正在连接信令服务器并加入房间…';
    else if (R && R.error) status = R.error;
    else if (!R && netNotice) status = netNotice;
    return header('联机对战', '房间码 + 公共信令（EMQX）· 手牌端到端加密', '<button class="btn ghost" data-nav="settings">' + oic('gear') + '我的设置</button>', true) +
      '<div class="wrap narrow">' +
      (boardInfo ? '<section class="panel board-panel"><h2>' + oic('trophy') + '积分榜 <span class="dim">（' + esc(boardInfo.reason || boardInfo.title || '') + '）</span></h2>' + boardHTML(boardInfo) + '</section>' : '') +
      '<section class="panel"><h2>你的昵称</h2>' +
      '<input class="net-input" type="text" maxlength="8" data-oname placeholder="最多 8 个字，房间内可见" value="' + esc(nm) + '">' +
      '<div class="fhint">昵称只在房间内可见，不收集其他信息；进入房间后还可以在房间里改名。</div></section>' +
      '<section class="panel"><h2>创建房间 <span class="dim">（你成为房主 · 房间号 6 位）</span></h2>' +
      '<p class="muted">点「创建房间」后自动成为房主：你的手机会负责整局的权威判定（发牌、校验叫地主 / 出牌、超时与托管）。创建后房间内有「分享房间」按钮，好友点开分享链接可直接进入房间。</p>' +
      '<button class="btn good big" data-oact="create"' + (busy ? ' disabled' : '') + '>' + oic('play') + '创建房间</button></section>' +
      '<section class="panel"><h2>加入房间</h2>' +
      '<div class="row wrap"><input class="net-input code" type="tel" inputmode="numeric" maxlength="6" data-ocode placeholder="输入 6 位房间码" value="' + esc(R && R.code && !R.reauthing ? R.code : (inviteCode || '')) + '">' +
      '<button class="btn primary big" data-oact="join"' + (busy ? ' disabled' : '') + '>加入房间</button></div>' +
      (inviteCode && !R && !netNotice ? '<div class="fhint">已从分享链接填入房间号 ' + esc(inviteCode) + '；如果没有自动进入，点「加入房间」重试。</div>' : '') + '</section>' +
      (status ? '<div class="net-status">' + esc(status) + '</div>' : '') +
      '<section class="panel"><h2>联机说明</h2>' +
      '<ul class="net-tips">' +
      '<li>信令服务器只转发<b>加密后的密文</b>（AES-GCM 256，密钥由房间码 / 座位 token 派生），公共 broker 上看不到明文手牌。</li>' +
      '<li>手牌只单独发给本人；其他玩家只看到公共事件（谁叫地主、出了什么牌、过牌、结算）。</li>' +
      '<li>掉线或刷新页面后，会自动凭本地保存的座位 token 回到原座位并拉取完整状态。</li>' +
      '<li>房主离开、主动解散或长时间失联时房间自动解散。</li>' +
      '</ul></section>' +
      '<section class="panel"><h2>观战加入 <span class="dim">（只读 · 最多 2 位观众）</span></h2>' +
      '<p class="muted">输入房间码以观众身份进入：不能出牌，只看牌桌；房主可在房间设置里选择观众能看到明牌手牌，还是只看已打出的牌。观战席不占玩家座位。</p>' +
      '<button class="btn ghost big" data-oact="join-spec"' + (busy ? ' disabled' : '') + '>' + oic('smile') + '观战加入</button></section>' +
      '<footer class="foot"><a class="foot-link" href="#/">← 回到开始菜单</a> · <a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }
  function configSummaryHTML(cfg) {
    var rl = cfg.rule === 'ting' ? ('听用模式 · ' + (Engine.TING_NAME[cfg.tingType] || cfg.tingType)) : '标准模式';
    if (cfg.rule === 'ting') {
      if (cfg.tingType === 'public') rl += '（' + (cfg.publicMode === 'same' ? '同花色同点数' : '抽中的具体 1 张') + '）';
      if (cfg.tingType === 'rank' || cfg.tingType === 'tiandi') rl += '（硬软炸：' + (cfg.softBomb !== false ? '开' : '关') + ' · 5 张及以上炸弹：' + (cfg.fiveBomb !== false ? '开' : '关') + '）';
    }
    var ap = { easy: '轻松', normal: '普通', hard: '老手' }[cfg.aiLevel] || cfg.aiLevel;
    var opts = [];
    var isM = !!cfg.matchOn;
    var isM22 = isM && cfg.matchFormat === '2v2';
    var isFourReal = cfg.count === 4 && !isM;
    if (isM) {
      opts.push(isM22 ? ('比赛 2V2 搭档赛 · ' + cfg.matchRounds + ' 局 · 房主' + (cfg.matchSide === 'blue' ? '蓝方' : '红方')) : ('比赛 标准 3 人个人赛 · ' + cfg.matchRounds + ' 局'));
      if (isM22) opts.push('红蓝各 2 人 · 每局抽签 1/3 号位与 2 号位+观战 · 叫分 1→2→3 号位 · 按红蓝计分不双倍不翻倍');
    }
    if (isFourReal) {
      opts.push('四人 ' + (cfg.fourMode === '2v2' ? '2 打 2' : '1 打 3'));
      opts.push('三带一：' + (cfg.opt4Triple1 ? '开' : '关'));
      opts.push('三带对：' + (cfg.opt4Triple2 !== false ? '开' : '关'));
      opts.push('四带二：' + (cfg.opt4Four2 ? '开' : '关'));
      opts.push('飞机带单：' + (cfg.opt4Plane1 ? '开' : '关'));
      opts.push('飞机带对：' + (cfg.opt4Plane2 !== false ? '开' : '关'));
      opts.push('双王炸：' + (cfg.opt4Joker2 ? '开' : '关'));
      opts.push('三王炸：' + (cfg.opt4Joker3 ? '开' : '关'));
      if (cfg.fourMode !== '2v2') opts.push('必叫分：' + (cfg.optForceCall !== false ? '开' : '关'));
    } else {
      opts.push(cfg.optTriple2 ? '三带对：开' : '三带对：关');
      opts.push(cfg.optFour2 ? '四带二：开' : '四带二：关');
      if (!isM22) opts.push(cfg.optForceCall ? '必叫地主：开' : '必叫地主：关');
    }
    var to = [];
    to.push('超时时长：' + cfg.timeoutSec + ' 秒');
    to.push('超时 AI 托管：' + (cfg.timeoutAI ? '开' : '关'));
    to.push('超时自动过牌：' + (cfg.timeoutAutoPass ? '开' : '关'));
    to.push('断线 AI 托管：' + (cfg.offlineAI ? '开' : '关'));
    to.push('观战视角：' + (cfg.specView === 'played' ? '仅看已出牌' : '明牌手牌'));
    return '<div class="cfg-sum">' +
      '<div><span class="dim">人数</span> ' + (isM ? (isM22 ? '4 人（2V2 红蓝各 2 人）' : '3 人（个人赛）') : (cfg.count + ' 人' + (cfg.count === 4 ? (' · ' + (cfg.fourMode === '2v2' ? '2 打 2' : '1 打 3')) : ''))) + ' · <span class="dim">规则</span> ' + rl + (cfg.count === 2 ? (' · ' + (cfg.twoRule === 'no34' ? '二人去 3 和 4' : '二人简化版')) : '') + '</div>' +
      '<div><span class="dim">AI 难度</span> ' + ap + '（用于超时 / 掉线托管）</div>' +
      '<div class="cfg-tags">' + opts.map(function (x) { return '<span class="chip">' + x + '</span>'; }).join('') + '</div>' +
      '<div class="cfg-tags">' + to.map(function (x) { return '<span class="chip">' + x + '</span>'; }).join('') + '</div>' +
      (cfg.presetName ? '<div class="cfg-tags"><span class="chip gold-t">' + oic('pin') + '规则方案：' + esc(cfg.presetName) + '</span></div>' : '') +
      '<div class="fhint">' + (cfg.timeoutAI && cfg.timeoutAutoPass ? '超时 AI 托管与自动过牌同时开启时，优先由 AI 托管代打。' : (!cfg.timeoutAI && !cfg.timeoutAutoPass ? '超时两个开关都关闭：超时不会自动操作，会一直等待当前玩家。' : '')) + '</div>' +
      '</div>';
  }
  function nseg(key, opts, cur, disabled) {
    return opts.map(function (o) {
      return '<button type="button" class="btn' + (String(cur) === String(o[0]) ? ' on' : '') + '"' + (disabled ? ' disabled' : '') +
        ' data-rseg="' + key + '" data-rval="' + o[0] + '">' + o[1] + '</button>';
    }).join('');
  }
  function nfield(label, ctrl, hint) {
    return '<div class="field"><label>' + label + '</label>' + ctrl + (hint ? '<div class="fhint">' + hint + '</div>' : '') + '</div>';
  }
  function nswitch(key, title, desc, on) {
    return '<div class="switch-row"><div><div class="sr-t">' + title + '</div><div class="sr-d">' + desc + '</div></div>' +
      '<div class="switch' + (on ? ' on' : '') + '" data-rtoggle="' + key + '"></div></div>';
  }
  function roomSettingsHTML(editable) {
    if (!R || !R.config) return '';
    var cfg = R.config;
    if (!editable) return configSummaryHTML(cfg);
    var isM = cfg.matchOn === true, isM22 = isM && cfg.matchFormat === '2v2';
    var isTing = cfg.rule === 'ting', isTwo = cfg.count === 2 && !isM, isFour = cfg.count === 4 && !isM, is22 = isFour && cfg.fourMode === '2v2';
    var matchPanel = '';
    if (isM) {
      matchPanel = '<div class="match-opts"><div class="rule-opts"><h3 class="ro-h">比赛模式 <span class="dim">（三人模式可选 · 联机）</span></h3>' +
        nswitch('matchOn', '启用比赛模式', '2V2 为 4 人房（红蓝各 2 人），标准 3 人个人赛为 3 人房', true) +
        '<div class="match-panel">' +
        nfield('比赛赛制', '<div class="seg">' + nseg('matchFormat', [['3p', '标准 3 人个人赛（3 人）'], ['2v2', '2V2 搭档赛（红 / 蓝）']], cfg.matchFormat) + '</div>',
          isM22 ? '4 人房 · 红蓝各 2 人（1&3 号座位一队、2&4 号座位一队）；每局抽签：一队 2 人坐 1、3 号位当农民，另一队 1 人坐 2 号位、1 人观战看队友牌；叫分顺序 1→2→3 号位，最高分当地主；若 1 或 3 号位叫到地主，队友下场观战、对方观战者顶上农民位；按红蓝双方计分，叫分为底分，每个炸弹 / 春天 / 反春各加 1 份叫分（农民不双倍、不 ×2 翻倍）'
            : '3 人房 · 标准 3 人斗地主个人赛：正常叫地主 / 抢地主，按地主双倍结算每人各自累计积分，共 ' + cfg.matchRounds + ' 局') +
        (isM22 ? nfield('选择队伍方位（房主所在队）', '<div class="seg">' + nseg('matchSide', [['red', '红方'], ['blue', '蓝方']], cfg.matchSide) + '</div>', '房主选择自己所在队伍的红 / 蓝颜色；座位 1&3 一队、2&4 一队，每局抽签决定哪队坐 1、3 号位；所有玩家按红蓝双方累计积分') : '') +
        nfield('比赛局数', '<div class="row wrap match-round-row">' + nseg('matchRounds', [[5, '5 局'], [10, '10 局'], [15, '15 局'], [20, '20 局']], cfg.matchRounds) +
          '<span class="match-custom"><input type="number" min="1" max="99" step="1" data-rmatch-rounds="1" value="' + cfg.matchRounds + '" aria-label="自定义比赛局数"> 局（自定义 1～99）</span></div>',
          '共进行 ' + cfg.matchRounds + ' 局；每局结束房主全员选择继续后沿用当前积分进入下一局，全部结束后显示总积分榜（继续则重置积分开始新比赛）') +
        '</div></div></div>';
    } else if (cfg.count === 3) {
      matchPanel = '<div class="match-opts"><div class="rule-opts"><h3 class="ro-h">比赛模式</h3>' +
        nswitch('matchOn', '启用比赛模式', '三人模式可选（默认不选）：开启后可选标准 3 人个人赛（5/10/15/20 或自定义局数），或 2V2 红蓝搭档赛（联机自动改为 4 人房，红蓝各 2 人）', false) +
        '</div></div>';
    }
    var ruleSw = '';
    if (isFour) {
      ruleSw = nswitch('opt4Triple1', '启用三带一', '默认关闭；开启后「三张 + 单张」可以出', cfg.opt4Triple1) +
        nswitch('opt4Triple2', '启用三带对（三带二）', '标准默认开启；关闭后「三张 + 一对」不再算合法牌型', cfg.opt4Triple2 !== false) +
        nswitch('opt4Four2', '启用四带二', '默认关闭；开启后「四张 + 两单」「四张 + 两对」合法', cfg.opt4Four2) +
        nswitch('opt4Plane1', '启用飞机带单', '默认关闭；开启后连续三张可带同数量单牌', cfg.opt4Plane1) +
        nswitch('opt4Plane2', '启用飞机带对', '标准默认开启；连续三张可带同数量对子', cfg.opt4Plane2 !== false) +
        nswitch('opt4Joker2', '启用双王炸弹', '默认关闭；任意 2 张王可当双王炸：双小王 < 大小王 < 双大王，4 硬炸 < 双王炸 < 5 软炸', cfg.opt4Joker2) +
        nswitch('opt4Joker3', '启用三王炸弹', '默认关闭；任意 3 张王可当三王炸（两小一大 < 一小两大 < 三大王），压过 6 炸、被 7 炸压', cfg.opt4Joker3) +
        (is22 ? '<div class="fhint">2 打 2 没有叫分 / 地主，必叫分开关不适用。</div>' : nswitch('optForceCall', '王炸或四个二必叫分', '手里有四王或四个 2 时不能「不叫」，必须叫分', cfg.optForceCall !== false));
    } else {
      ruleSw = nswitch('optTriple2', '启用三带对（三带二）', '关闭后「三张 + 一对」不再算合法牌型', cfg.optTriple2) +
        nswitch('optFour2', '启用四带二', '关闭后「四张 + 两单」「四张 + 两对」不再算合法牌型', cfg.optFour2) +
        (isM22 ? '<div class="fhint">2V2 叫分制不启用「必叫地主 / 必叫分」开关：叫分阶段可以直接选择不叫。</div>' : nswitch('optForceCall', '王炸或四个二必叫地主', '手里有王炸或四个 2 时必须叫地主、不能选「不叫」（万能牌算一张 2；超级万能牌还能算一张王）', cfg.optForceCall));
    }
    var presetHtml = '';
    var preList = (window.App && App.S && App.S.rulePresets) || [];
    if (preList.length) {
      presetHtml = '<div class="preset-box net-preset-box"><h3 class="ro-h">规则预设方案 <span class="dim">（房主一键套用本机保存的方案，同步给所有玩家）</span></h3>' +
        (cfg.presetName ? '<div class="cfg-tags"><span class="chip gold-t">当前方案：' + esc(cfg.presetName) + '</span></div>' : '') +
        '<div class="preset-row">' + preList.map(function (p, i) {
          return '<button type="button" class="btn preset-use" data-opreset="' + i + '" title="套用规则方案">' + esc(p.name) + '</button>';
        }).join('') + '</div>' +
        '<div class="fhint">点击方案会一次性套用规则模式、听用牌规则、二人发牌与牌型开关（不含人数 / 模式 / 难度 / 超时）；手动再改任意规则后方案标记会清除。方案保存在房主本机。</div></div>';
    }
    return '<div class="room-cfg">' +
      presetHtml +
      matchPanel +
      '<div class="form-grid">' +
      (isM
        ? '<div class="fhint">比赛模式人数固定：' + (isM22 ? '2V2 搭档赛为 4 人房（红蓝各 2 人）' : '标准 3 人个人赛为 3 人房') + '，关闭比赛模式后可自由修改人数。</div>'
        : nfield('对战人数', '<div class="seg">' + nseg('count', [[2, '2 人'], [3, '3 人'], [4, '4 人']], cfg.count) + '</div>', '房主决定；对局中修改只对下一局生效' + (cfg.count === 4 ? '；四人为两副牌' : ''))) +
      (isFour ? nfield('四人玩法', '<div class="seg">' + nseg('fourMode', [['1v3', '1 打 3'], ['2v2', '2 打 2']], cfg.fourMode) + '</div>', is22 ? '2 打 2：每人 27 张无底牌 · 对家一队 · 随机先手' : '1 打 3：每人 25 张 + 8 张底牌 · 叫分 1/2/3 定地主') : '') +
      nfield('规则模式', '<div class="seg">' + nseg('rule', [['standard', '标准模式'], ['ting', '听用模式']], cfg.rule) + '</div>', isTing ? '听用模式：二级规则见下' : '标准斗地主牌型与大小') +
      nfield('听用牌规则', '<div class="seg">' + nseg('tingType', [['rank', '点数癞子'], ['single', '单张万能牌'], ['public', '公共听用牌'], ['super', '超级万能牌'], ['tiandi', '天地癞子']], cfg.tingType, !isTing) + '</div>', isTing ? '' : '仅听用模式生效（已置灰）') +
      (isTing && cfg.tingType === 'public' ? nfield('公共听用牌子选项', '<div class="seg">' + nseg('publicMode', [['card', '抽中的具体 1 张'], ['same', '同花色同点数']], cfg.publicMode) + '</div>', cfg.publicMode === 'same' ? '两副牌同花色同点数的牌都是听用牌（4 人局 2 张）' : '只有随机抽中的具体 1 张是听用牌（4 人局另一张同花色同点数不算）') : '') +
      (isTing && (cfg.tingType === 'rank' || cfg.tingType === 'tiandi') ? nswitch('softBomb', '启用硬 / 软炸区分', '默认开启：癞子参与的炸弹为软炸；4 张软炸打不过 4 张硬炸，5 张软炸可以压过 4 张硬炸；关闭后不分软硬炸（纯癞子 / 重炸 / 王炸等级不变）', cfg.softBomb !== false) + (!isFour ? nswitch('fiveBomb', '启用 5 张及以上炸弹', '默认开启：含癞子的 5 张及以上同点数牌可作为炸弹（如 5 张软炸压过 4 张硬炸）；关闭后 2 / 3 人局只允许 4 张炸弹', cfg.fiveBomb !== false) : '') : '') +
      (isTwo ? nfield('二人局发牌规则', '<div class="seg">' + nseg('twoRule', [['simple', '简化版'], ['no34', '去 3 和 4']], cfg.twoRule) + '</div>', '') : '') +
      nfield('AI 难度 <span class="dim">（超时 / 掉线托管时使用）</span>', '<div class="seg">' + nseg('aiLevel', [['easy', '轻松'], ['normal', '普通'], ['hard', '老手']], cfg.aiLevel) + '</div>', '') +
      '</div>' +
      '<div class="rule-opts"><h3 class="ro-h">规则选项 <span class="dim">（房主决定 · 对局中修改下一局生效）</span></h3>' +
      ruleSw +
      '</div>' +
      '<div class="aux-opts"><h3 class="ro-h">超时与托管 <span class="dim">（房主决定 · 对局中修改下一局生效）</span></h3>' +
      nfield('观战视角 <span class="dim">（观战席最多 2 人，只读）</span>', '<div class="seg">' + nseg('specView', [['open', '明牌手牌'], ['played', '仅看已出牌']], cfg.specView) + '</div>', '明牌手牌：观众能看到所有玩家的手牌与底牌；仅看已出牌：观众只看牌桌公开信息与已打出的牌，看不到未公开手牌') +
      nfield('超时时长', '<div class="seg">' + nseg('timeoutSec', TIMEOUT_CHOICES.map(function (n) { return [n, n + ' 秒']; }), cfg.timeoutSec) + '</div>', '轮到某位玩家却迟迟不操作时的等待时间（默认 30 秒）') +
      nswitch('timeoutAI', '超时 AI 托管代打', '超时后由 AI（按上面设置的难度）替该玩家操作', cfg.timeoutAI) +
      nswitch('timeoutAutoPass', '超时自动过牌', '超时后自动「不要」交给下家（叫地主阶段自动不叫 / 不抢；本轮首出不能过时改由 AI 出牌）', cfg.timeoutAutoPass) +
      nswitch('offlineAI', '断线 AI 托管', '玩家掉线后是否由 AI 接管；关闭后该玩家操作时会一直等待（超时开关仍按上面生效）', cfg.offlineAI) +
      '<div class="fhint">超时 AI 托管与自动过牌同时开启时，优先由 AI 托管代打；两个都关闭时，超时不会自动操作，会一直等待当前玩家。</div>' +
      '</div>' +
      '</div>';
  }
  function viewRoom() {
    if (!R || R.role !== 'host' && R.role !== 'guest') return viewNet();
    if (R.role === 'guest' && !R.seats) {
      return header('联机房间', '房间 ' + esc(R.code), '<button class="btn ghost" data-nav="">← 首页</button>', false) +
        '<div class="wrap narrow"><section class="panel"><h2>正在进入房间…</h2><p class="muted">房间号 ' + esc(R.code) + '，正在同步房间信息…</p></section></div>';
    }
    var cfg = R.config, seats = R.seats, isHost = R.role === 'host';
    var occ = 0, readyCnt = 0, i;
    for (i = 0; i < cfg.count; i++) {
      var sj = seats[i] || {};
      if (sj.occupied !== undefined ? sj.occupied : !!sj.token) { occ++; if (sj.ready) readyCnt++; }
    }
    var seatCards = '';
    for (i = 0; i < cfg.count; i++) {
      var s = seats[i] || {};
      var occupied = isHost ? !!s.token : s.occupied !== false;
      var isMe = i === R.mySeat;
      var tags = '';
      if (i === 0) tags += '<span class="role ll">房主</span>';
      if (isMe) tags += '<span class="tag">你</span>';
      if (occupied) {
        if (i === 0) tags += '<span class="tag tg-good">已就绪</span>';
        else tags += (s.ready ? '<span class="tag tg-good">已准备</span>' : '<span class="tag">未准备</span>');
        if (s.online === false) tags += '<span class="tag tg-off">离线</span>';
      }
      var ctrl = '';
      if (!occupied) ctrl = '<div class="seat-empty">空位 · 等待玩家加入</div>';
      else {
        ctrl = '<div class="rs-tags">' + tags + '</div>';
        if (!isHost && isMe) ctrl += '<button class="btn ' + (s.ready ? '' : 'primary') + '" data-oact="toggle-ready">' + (s.ready ? '取消准备' : '准备') + '</button>';
        if (isHost && i > 0) {
          var busyRoom = !!(R.G || R.overState);
          ctrl += '<div class="rs-admin">' +
            '<button class="btn ghost" data-oact="swap-seat" data-seat="' + i + '"' + (busyRoom ? ' disabled' : '') + '>交换座位</button>' +
            '<button class="btn ghost" data-oact="kick-seat" data-seat="' + i + '"' + (busyRoom ? ' disabled' : '') + '>移出</button>' +
            '<button class="btn ghost" data-oact="transfer-host" data-seat="' + i + '"' + (busyRoom ? ' disabled' : '') + '>转让房主</button></div>';
        }
      }
      seatCards += '<div class="rs-card' + (isMe ? ' me' : '') + '">' +
        '<div class="rs-head"><span class="rs-no">座位 ' + (i + 1) + '</span>' +
        '<span class="rs-name">' + (occupied ? esc(s.name || ('玩家' + (i + 1))) : '—') + '</span></div>' + ctrl + '</div>';
    }
    var canStart = isHost && occupied_ready(cfg, seats);
    var statusLine;
    if (R.spec) {
      statusLine = '你正在观战（观战席，只读）：不占玩家座位，不能准备或出牌；房主开始对局后自动进入观战画面' +
        (cfg.specView === 'played' ? '（当前设置：仅看已出牌）' : '（当前设置：明牌手牌）');
    } else if (isHost) {
      if (occ < cfg.count) statusLine = '等待玩家加入：' + occ + ' / ' + cfg.count + ' 人（把房间码发给好友）';
      else if (!canStart) statusLine = '人齐了，等待所有玩家点击「准备」…';
      else statusLine = '所有人都已准备，可以开始对局';
    } else {
      if (occ < cfg.count) statusLine = '等待其他玩家加入：' + occ + ' / ' + cfg.count + ' 人';
      else if (seats[R.mySeat] && !seats[R.mySeat].ready) statusLine = '请点击「准备」，人齐并全部准备后由房主开始';
      else statusLine = '已准备，等待房主开始对局…';
    }
    var actions = isHost
      ? '<div class="row wrap mt"><button class="btn primary big" data-oact="start-room"' + (canStart ? '' : ' disabled') + '>' + oic('play') + '开始对局</button>' +
        '<button class="btn good" data-oact="share-room">分享房间</button>' +
        '<button class="btn ghost" data-oact="copy-code">复制房间码</button>' +
        '<button class="btn danger" data-oact="room-leave">解散房间</button></div>'
      : (R.spec
        ? '<div class="row wrap mt"><button class="btn ghost" data-oact="copy-code">复制房间码</button><button class="btn danger" data-oact="room-leave">离开观战</button></div>'
        : '<div class="row wrap mt"><button class="btn good" data-oact="share-room">分享房间</button>' +
          '<button class="btn ghost" data-oact="copy-code">复制房间码</button>' +
          '<button class="btn danger" data-oact="room-leave">离开房间</button></div>');
    return header('联机房间', (isHost ? '你是房主 · ' : '') + '房间号 ' + R.code,
      '<button class="btn ghost" data-oact="share-room">分享房间</button>' +
      '<button class="btn ghost" data-oact="copy-code">复制房间码</button>' +
      '<button class="btn ghost" data-oact="room-leave">' + (isHost ? '解散房间' : '离开房间') + '</button>', false) +
      '<div class="wrap narrow">' +
      '<div id="netBanner" class="net-banner">' + bannerText() + '</div>' +
      '<section class="panel room-code-panel"><h2>房间号</h2>' +
      '<div class="room-code">' + esc(R.code) + '</div>' +
      '<p class="muted">点「分享房间」可把加入链接发给好友：对方点开链接会直接进入这个房间（进入后可在下方改名字）。也可以把 6 位房间码发给好友手动加入。</p></section>' +
      (R.spec ? '<div class="fhint" style="margin:8px 0">你以观战席进入，使用的是入场昵称；想改观众名请离开后重新观战加入。</div>' :
      '<section class="panel"><h2>我的名字 <span class="dim">（房间内可见 · 最多 8 个字）</span></h2>' +
      '<div class="row wrap"><input class="net-input" type="text" maxlength="8" data-rname placeholder="输入新名字" value="' + esc(R.name || '') + '">' +
      '<button class="btn primary" data-oact="rename-me">改名</button></div>' +
      '<div class="fhint">房间大厅内（含结算后回到房间时）可随时改名；对局进行中暂不能改名。</div></section>') +
      '<section class="panel"><h2>快捷互动 <span class="dim">（快捷短语 / 表情 · 房主校验后全员可见）</span></h2>' +
      (chatAllowed() ? chatBarHTML(false) : '<div class="fhint">你已在「我的设置」关闭快捷短语与表情，重新开启后这里会显示按钮（其他玩家仍可发送）。</div>') +
      '</section>' +
      '<section class="panel"><h2>玩家座位 <span class="dim">（' + cfg.count + ' 人局）</span></h2>' +
      '<div class="rs-grid' + (cfg.count === 2 ? ' two' : (cfg.count === 4 ? ' four' : '')) + '">' + seatCards + '</div>' +
      '<div class="hint mt">' + esc(statusLine) + '</div>' + actions + '</section>' +
      '<section class="panel"><h2>观战席 <span class="dim">（最多 2 人 · 只读 · 不占座位）</span></h2>' +
      (function () {
        var sps = (R && Array.isArray(R.specs)) ? R.specs : [];
        if (!sps.length) return '<div class="fhint">暂无观众。其他人在联机入口输入房间码点「观战加入」即可观看。</div>';
        return '<div class="spec-list">' + sps.map(function (sp) {
          return '<div class="spec-row"><span class="role">观众</span> <b>' + esc(sp.name || '观众') + '</b>' +
            (sp.online === false ? ' <span class="tag tg-off">离线</span>' : ' <span class="tag tg-good">在线</span>') +
            (isHost ? ' <button class="btn ghost" data-oact="kick-spec" data-spec="' + esc(sp.id) + '">移出观战</button>' : '') + '</div>';
        }).join('') + '</div>';
      })() + '</section>' +
      '<section class="panel"><h2>' + oic('trophy') + '积分榜 <span class="dim">（累计积分 · 默认 0 分，继续比赛时沿用）</span></h2>' +
      roomScoresHTML() +
      (isHost ? '<div class="score-actions"><button class="btn danger" data-oact="reset-scores"' + ((R.G || R.overState) ? ' disabled' : '') + '>重置积分</button></div>' +
        '<div class="fhint">重置后当前累计积分与最近积分榜清零，历史对局记录保留；仅房主可操作。</div>' : '') +
      '</section>' +
      '<section class="panel"><h2>历史对局记录 <span class="dim">（最近 30 局 · 房主重置积分不会删除）</span></h2>' +
      historyHTML() + '</section>' +
      '<section class="panel"><h2>房间设置 <span class="dim">' + (isHost ? '（房主拥有唯一决定权，修改后所有玩家同步刷新）' : '（仅房主可修改，你只能查看）') + '</span></h2>' +
      roomSettingsHTML(isHost) + '</section>' +
      '<footer class="foot"><a class="foot-link" href="../games/">← 返回小游戏列表</a></footer>' +
      '</div>';
  }
  function occupied_ready(cfg, seats) {
    var n = 0;
    for (var i = 0; i < cfg.count; i++) {
      var s = seats[i];
      var occupied = s && (s.occupied !== undefined ? s.occupied : !!s.token);
      if (!occupied) return false;
      n++;
      if (i > 0 && !s.ready) return false;
    }
    return n === cfg.count;
  }
  function bannerText() {
    if (!R) return '';
    var parts = [];
    if (R.netOnline === false) parts.push('网络断开，正在重连信令服务器…');
    if (R.role === 'guest' && R.hostOffline) parts.push('房主暂时离线，等待房主重连…');
    if (R.role === 'guest' && !R.hostOffline && R.lastHostSeen && Net.connected()) {
      var ago = Math.round((now() - R.lastHostSeen) / 1000);
      if (ago >= 4) parts.push('（房主心跳：' + ago + ' 秒前）');
    }
    if (!parts.length) return '';
    return parts.join(' ');
  }
  function netBarHTML(G) {
    if (!G || G.mode !== 'online' || !R) return '';
    if (R.role === 'guest' && R.spec) {
      var openSpec = !!(G.online && G.online.spectatorOpen);
      var s2 = '房间 <b>' + esc(R.code) + '</b> · 观战席（' + esc(R.name || '观众') + ' · ' + (openSpec ? '明牌视角' : '仅看已出牌') + '）';
      if (G.phase === 'over') s2 += ' · 本局结束';
      else {
        var ac = G.phase === 'bid' ? G.bid.turn : G.turn;
        s2 += ' · 等待 ' + esc(G.names[ac] || '') + ' 行动…';
      }
      return '<div class="net-bar spec"><div class="net-bar-main">' + s2 + '</div>' +
        '<div id="netBanner" class="net-banner-inline">' + esc(bannerText()) + '</div></div>' + chatBarHTML(true);
    }
    var seat = R.mySeat;
    var role = seat === 0 ? '房主' : '玩家';
    var bench = false, myAct = seat;
    if (G.match && G.match.on && G.match.format === '2v2') {
      var sN = Engine.seatOfIdentity(G, seat);
      if (sN < 0) bench = true; else myAct = sN;
    }
    var myNm = (G.match && G.match.on && G.match.players && G.match.players[seat]) ? G.match.players[seat].name : (G.names[seat] || '');
    var s = '房间 <b>' + esc(R.code) + '</b> · ' + role + '（座位 ' + (seat + 1) + ' · ' + esc(myNm) + (G.match && G.match.on && G.match.players ? ' · ' + Engine.teamLabel(G, G.match.players[seat].team) : '') + '）';
    if (R.scores && R.scores[seat] != null) s += ' · 积分 <b>' + R.scores[seat] + '</b>';
    if (G.phase === 'over') s += ' · 本局结束';
    else {
      var actor = G.phase === 'bid' ? G.bid.turn : G.turn;
      var viewS = Engine.viewSeatOfIdentity ? Engine.viewSeatOfIdentity(G, seat) : myAct;
      s += ' · ' + (bench ? ('观战看队友 ' + esc(G.names[viewS] || '') + ' 的牌') : (actor === myAct ? '轮到你了' : ('等待 ' + esc(G.names[actor] || '') + '…')));
      s += ' <span id="netCd" class="net-cd"></span>';
    }
    return '<div class="net-bar"><div class="net-bar-main">' + s + '</div>' +
      '<div id="netBanner" class="net-banner-inline">' + esc(bannerText()) + '</div></div>' + chatBarHTML(true);
  }
  function updateBanner() {
    var b = bannerText();
    var el = $('netBanner') || $('netBannerInline');
    if (el) el.textContent = b;
    var el2 = document.querySelector('.net-banner-inline');
    if (el2) el2.textContent = b;
    lastBanner = b;
  }

  /* ---- 结算弹窗（继续 / 离开 + 全员选择状态 + 倒计时） ---- */
  function currentOverInfo(G) {
    if (!G || G.mode !== 'online' || G.phase !== 'over' || R.spec) return null;
    if (R.role === 'host') {
      if (!R.overState) return null;
      return { choices: R.overState.choices.slice(0, R.config.count), remain: Math.max(0, R.overState.deadlineAt - now()), sec: OVER_SEC };
    }
    if (!R.over) return null;
    return { choices: R.over.choices.slice(0, R.config.count), remain: Math.max(0, R.over.deadlineAt - now()), sec: R.over.sec || OVER_SEC };
  }
  function overSigOf(G, info) {
    return [G.ts, (info.choices || []).join(','), R.mySeat, (R.scores || []).join(',')].join('|');
  }
  function renderOverModal(force) {
    if (!force && replayOpenNow()) return;   /* 正在看复盘时不要用结算弹窗覆盖它 */
    var G = null; try { G = Engine.state(); } catch (e) {}
    var info = currentOverInfo(G);
    if (!G || !info) return;
    var sig = overSigOf(G, info);
    if (!force && overModalOpen && sig === overSig) return;
    overSig = sig;
    overModalOpen = true;
    var mm = (G.match && G.match.on) ? G.match : null;
    var m22 = !!(mm && mm.format === '2v2');
    var ll = G.winSide === 'landlord';
    var title = m22
      ? (oic('trophy') + Engine.teamLabel(G, G.winTeam) + '（' + Engine.teamNames(G, G.winTeam) + '）获胜')
      : (ll ? '地主胜' : '农民胜');
    if (mm && mm.over) title = oic('flag') + '比赛结束 · 第 ' + mm.total + ' 局结束 — ' + title;
    else if (mm) title = '第 ' + mm.round + ' / ' + mm.total + ' 局结束 — ' + title;
    var tags = m22
      ? ((G.spring ? '<span class="tag tg-good">春天 +' + G.bidScore + ' 分</span>' : '') + (G.antiSpring ? '<span class="tag tg-good">反春 +' + G.bidScore + ' 分</span>' : ''))
      : ((G.spring ? '<span class="tag tg-good">春天 ×2</span>' : '') + (G.antiSpring ? '<span class="tag tg-good">反春 ×2</span>' : ''));
    var logTail = G.log.slice(-4).map(function (t) { return '<div class="res-log">· ' + esc(t) + '</div>'; }).join('');
    var rows = '';
    var deltas = roundDeltas(G);
    var rowCount = mm ? mm.players.length : G.count;
    var teamLine = '';
    if (m22) {
      var tmScores = Engine.teamLabel(G, 0) + ' <b>' + ((R.scores && R.scores[0] > 0 ? '+' : '') + ((R.scores && R.scores[0]) || 0)) + '</b>' +
        ' · ' + Engine.teamLabel(G, 1) + ' <b>' + ((R.scores && R.scores[1] > 0 ? '+' : '') + ((R.scores && R.scores[1]) || 0)) + '</b>';
    }
    for (var i = 0; i < rowCount; i++) {
      var ch = info.choices[i];
      var nm = mm ? (mm.players[i] ? mm.players[i].name : ('玩家' + (i + 1))) : (G.names[i] || ('玩家' + (i + 1)));
      var st = ch === 'continue' ? ('<span class="tag tg-good">' + (mm && mm.over ? '已选再来一场' : '已选继续') + '</span>') : (ch === 'leave' ? '<span class="tag tg-off">已选离开</span>' : '<span class="tag">等待选择…</span>');
      var d = deltas[i] || 0;
      var dTxt = d > 0 ? ('+' + d) : String(d);
      var total = (R.scores && R.scores[i] != null) ? R.scores[i] : 0;
      var teamTag = (mm && m22 && mm.players[i]) ? ('[' + Engine.teamLabel(G, mm.players[i].team) + '] ') : '';
      rows += '<div class="ov-row' + (i === R.mySeat ? ' me' : '') + '"><span class="ov-name">' + teamTag + esc(nm) + (i === R.mySeat ? '（你）' : '') + (i === 0 ? ' · 房主' : '') +
        '<span class="ov-score">本局 ' + dTxt + ' · ' + (m22 ? '队伍累计 ' : '累计 ') + total + ' 分</span></span>' + st + '</div>';
    }
    var my = info.choices[R.mySeat];
    var btns = '';
    if (my === null || my === undefined) {
      var contLabel = (mm && mm.over) ? '再来一场（重置积分）' : (mm ? '继续（进入下一局）' : '继续（再来一局）');
      btns = '<div class="ov-btns"><button class="btn primary big" data-oact="over-continue">' + contLabel + '</button>' +
        '<button class="btn danger" data-oact="over-leave">离开</button></div>';
    } else if (my === 'continue') {
      btns = '<div class="ov-wait">' + (mm && mm.over ? '你已选择再来一场，等待其他玩家选择…' : '你已选择继续，等待其他玩家选择…') + '</div>';
    }
    var headLine = m22
      ? ('<div class="res-row"><span>叫分 <b>' + G.bidScore + '</b> 分 × <b>' + G.mult + '</b> 份 = <b>' + (G.bidScore * G.mult) + '</b> 分</span>' + tags + '</div>' +
         '<div class="res-row"><span>每份 ' + G.bidScore + ' 分（炸弹 / 春天 / 反春各 +1 份；农民不双倍、不 ×2）</span></div>')
      : ('<div class="res-row"><span>' + (mm ? ('比赛第 ' + mm.round + ' / ' + mm.total + ' 局 · ') : '') + '底分 ' + G.base + ' × 倍数 <b>' + G.mult + '</b></span>' + tags + '</div>');
    var body = headLine +
      '<div class="res-log-box">' + logTail + '</div>' +
      (teamLine ? '<div class="res-row"><span>总积分：' + teamLine + '</span></div>' : '') +
      '<div class="ov-list">' + rows + '</div>' +
      '<div class="ov-cd">距离自动处理还剩 <b id="overCd">' + Math.ceil(info.remain / 1000) + '</b> 秒：倒计时结束后未选择的玩家视为「离开」（房主未选择则房间自动解散）</div>' +
      '<div class="fhint">' + (mm
        ? (mm.over
          ? '全部 ' + mm.total + ' 局比赛已结束，上面即最终积分榜。全员点「再来一场」将清零积分开始一场新比赛；任何人离开或房主离开时会展示积分榜。'
          : '全员点「继续」后沿用当前积分进入第 ' + Math.min(mm.total, mm.round + 1) + ' / ' + mm.total + ' 局（2V2 每局重新抽签分座位）；任何人离开或房主结束会展示当前积分榜。')
        : '全员点「继续」后，房间沿用当前全部设置自动开始下一局（座位、凭证和当前积分保留并继续累加）；任何人点「离开」则该玩家离开房间、座位回收并展示积分榜，房主点「离开」则结束比赛、房间解散并展示积分榜。') + '</div>' +
      ((G.replay && G.replay.steps && G.replay.steps.length) ? '<div class="ov-btns"><button class="btn ghost" data-oact="over-replay">' + oic('cards') + '复盘回放</button></div>' : '') +
      btns;
    try { UI.showModal(title, body, [], true); } catch (e) {}
  }
  function tickUi() {
    if (!R) return;
    var G = null; try { G = Engine.state(); } catch (e) {}
    if (G && G.mode === 'online' && G.phase !== 'over') {
      var el = $('netCd');
      if (el) {
        var dl = R.role === 'host' ? (R.deadlineAt || 0) : (R.pubDeadlineAt || 0);
        if (dl) {
          var left = Math.max(0, Math.ceil((dl - now()) / 1000));
          el.textContent = '超时倒计时 ' + left + 's';
        } else el.textContent = '（未开启超时自动处理）';
      }
    }
    var info = currentOverInfo(G);
    if (info && overModalOpen) {
      if (replayOpenNow()) return;
      var sig = overSigOf(G, info);
      if (sig !== overSig) { renderOverModal(true); return; }
      var cd = $('overCd');
      if (cd) cd.textContent = String(Math.max(0, Math.ceil(info.remain / 1000)));
    }
    /* 结算「继续」选择在公共信令偶发延迟 / 丢失时自动重发，直到房主确认广播回来 */
    if (R.role === 'guest' && !R.spec && R.over && R.over.local === 'continue' && !R._choiceAcked && Net.connected() && now() - (R._lastChoiceAt || 0) > 1200) {
      R._lastChoiceAt = now();
      pubMsg({ t: 'choice', seat: R.mySeat, token: R.token, connId: R.connId, choice: 'continue' });
    }
    if (R.netOnline === false || R.hostOffline) updateBanner();
  }
  function replayOpenNow() {
    try {
      var m = document.getElementById('modalMask');
      return !!(m && !m.hidden && document.querySelector('.rp-wrap'));
    } catch (e) { return false; }
  }
  function afterRender(G) {
    if (!G || G.mode !== 'online') return;
    if (R && R.spec) { updateBanner(); return; }
    if (R && R.role === 'host') {
      G.online = { mySeat: 0, ctr: Engine.counter(G, 0), deadlineAt: R.deadlineAt || 0, seq: R.seq || 0 };
    }
    if (G.phase === 'over') {
      renderOverModal(false);
    } else if (overModalOpen) {
      try { UI.closeModal(); } catch (e) {}
      overModalOpen = false; overSig = '';
    }
    updateBanner();
    try { if (R) tickUi(); } catch (e) {}
  }

  /* ================= 对外动作（UI 调用 / data-oact） ================= */
  function action(kind, payload) {
    if (!R) return;
    if (R.role === 'host') {
      hostHandleIntent(0, {
        kind: kind, act: payload && payload.act, ids: payload && payload.ids,
        token: R.seats[0].token, connId: R.connId, baseSeq: R.seq || 0
      });
    } else guestSendIntent(kind, payload);
  }
  function confirmLeave() {
    if (!R) return;
    var G = null; try { G = Engine.state(); } catch (e) {}
    var isHost = R.role === 'host';
    var inGame = G && G.mode === 'online' && G.phase !== 'over';
    if (isHost) {
      var nextSeat = -1;
      for (var ls = 1; ls < R.config.count; ls++) if (R.seats[ls] && R.seats[ls].token) { nextSeat = ls; break; }
      if (nextSeat >= 0 && !inGame) {
        var nextNm = R.seats[nextSeat].name || ('玩家' + (nextSeat + 1));
        var msgT = '房间内还有其他玩家：离开时会自动把房主顺位转让给 <b>' + esc(nextNm) + '</b>（座位 ' + (nextSeat + 1) + '），房间不会解散；也可以直接解散房间。';
        var btnsT = [
          { label: '转让房主并离开', cls: 'primary', fn: function () { hostTransfer(nextSeat, true); } },
          { label: '解散房间', cls: 'danger', fn: function () { hostDissolve('房主解散了房间'); } },
          { label: '继续对局', cls: 'ghost' }
        ];
        try { UI.showModal('离开房间？', '<p class="muted">' + msgT + '</p>', btnsT, true); } catch (e) {}
        return;
      }
      var msg = inGame ? '解散房间后对局立即结束，所有玩家都会收到通知并查看本场积分榜，然后返回联机入口。' : '解散后所有玩家会被移出房间，并展示本场累计积分榜。';
      var btns = [
        { label: inGame ? '解散并退出' : '解散房间', cls: 'danger', fn: function () { hostDissolve('房主解散了房间'); } },
        { label: '继续对局', cls: 'ghost' }
      ];
      try { UI.showModal('解散房间？', '<p class="muted">' + esc(msg) + '</p>', btns, true); } catch (e) {}
      return;
    }
    var msg2 = inGame ? '对局进行中暂时不能主动离开：可以直接关闭页面（断线后由房主按「断线 AI 托管」设置处理）。' : '离开后当前座位会被回收。';
    var btns2 = [];
    if (!inGame) btns2.push({ label: '离开房间', cls: 'danger', fn: function () { guestLeaveLobby(); } });
    btns2.push({ label: '留在房间', cls: 'ghost' });
    try { UI.showModal(inGame ? '对局进行中' : '离开房间？', '<p class="muted">' + esc(msg2) + '</p>', btns2, true); } catch (e) {}
  }
  function onOverChoice(ch) {
    if (!R) return;
    if (R.role === 'host') {
      if (!R.overState || R.overState.choices[0] !== null) return;
      hostApplyChoice(0, ch);
    } else guestChoice(ch);
  }
  function renderSettingsModal() {
    if (!R) return;
    var isHost = R.role === 'host';
    var okHint = (R.role === 'host');
    var html = roomSettingsHTML(okHint) + '<div class="row wrap mt"><button class="btn ghost" data-oact="close-settings">关闭</button></div>';
    if (!isHost) html = '<div class="fhint" style="margin-bottom:8px">仅房主可修改房间设置，你只能查看；房主修改后这里会同步刷新。</div>' + html;
    try { UI.showModal('房间设置', html + (isHost ? '' : ''), [], true); } catch (e) {}
    settingsModalOpen = true;
    void isHost;
  }

  /* ---------------- 分享房间 / 邀请链接 ---------------- */
  function inviteUrl() {
    var base = location.href.split('#')[0].split('?')[0];
    return base + '?join=' + encodeURIComponent(R ? R.code : '');
  }
  function copyPlain(txt, okMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(txt).then(function () { toast(okMsg); return true; }, function () { fallbackCopy(txt, okMsg); return false; });
      }
    } catch (e) {}
    fallbackCopy(txt, okMsg);
    return Promise.resolve(false);
  }
  function fallbackCopy(txt, okMsg) {
    try {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(ta);
      toast(ok ? okMsg : ('请手动复制链接：' + txt));
    } catch (e) { toast('请手动复制链接：' + txt); }
  }
  function shareModalHTML() {
    var url = inviteUrl();
    var canSys = !!(navigator.share);
    return '<p class="muted">把下面的加入链接发给好友：对方点开链接后会直接进入这个房间；进入后可以在房间里改名字。</p>' +
      '<input class="net-input share-link" type="text" readonly value="' + esc(url) + '" data-share-url>' +
      '<div class="row wrap mt">' +
      (canSys ? '<button class="btn primary" data-oact="share-system">系统分享</button>' : '') +
      '<button class="btn primary" data-oact="copy-invite">复制加入链接</button>' +
      '<button class="btn ghost" data-oact="close-share">关闭</button></div>' +
      '<div class="fhint">链接格式：本页面地址 + ?join=' + esc(R ? R.code : '') + '（只包含房间码，不含昵称等其他信息）。</div>';
  }
  function openShareModal() {
    if (!R) return;
    try { UI.showModal('分享房间 ' + R.code, shareModalHTML(), [], true); } catch (e) {}
  }
  function doSystemShare() {
    if (!R) return;
    var url = inviteUrl();
    var payload = { title: '斗地主联机对战 · 房间 ' + R.code, text: '点开直接进入我的斗地主房间（房间号 ' + R.code + '）', url: url };
    if (navigator.share) {
      try { navigator.share(payload).catch(function () {}); } catch (e) {}
      return;
    }
    copyPlain(url, '已复制加入链接：好友点开可直接进入房间');
  }
  function openQuickModal(kind) {
    if (!R) return;
    if (!chatAllowed()) { toast('已关闭快捷短语与表情（可在「我的设置」中重新开启）'); return; }
    var isEmoji = kind === 'emoji';
    var body = isEmoji
      ? '<div class="qc-grid emoji">' + QUICK_EMOJIS.map(function (e) {
          return '<button type="button" class="btn qc-emoji" data-oact="send-quick" data-kind="emoji" data-text="' + esc(e) + '">' + e + '</button>';
        }).join('') + '</div><div class="fhint">点表情立即发送给房间内所有玩家（房主校验后广播）。</div>'
      : '<div class="qc-list">' + QUICK_PHRASES.map(function (t) {
          return '<button type="button" class="btn qc-phrase" data-oact="send-quick" data-kind="phrase" data-text="' + esc(t) + '">' + esc(t) + '</button>';
        }).join('') + '</div><div class="fhint">点短语立即发送；短时间连发会节流（约 0.45 秒一条）。</div>';
    try { UI.showModal(isEmoji ? (oic('smile') + '发送表情') : (oic('chat') + '快捷短语'), body + '<div class="row wrap mt"><button class="btn ghost" data-oact="close-quick">关闭</button></div>', [], true); } catch (e) {}
  }
  function onShareClick() {
    if (!R) return;
    openShareModal();
  }

  function onOact(act, el) {
    function cleanupPrev() {
      if (!R) return;
      stopTimers();
      try { Net.close(); Net._clearTopics(); } catch (e) {}
      R = null;
    }
    if (act === 'create') {
      if (R && (R.pending || R.reauthing)) return;
      netNotice = '';
      boardInfo = null;
      inviteCode = '';
      cleanupPrev();
      var nameInput = document.querySelector('[data-oname]');
      var nm = cleanName(nameInput ? nameInput.value : (App.S.onlineName || '')) || '房主';
      App.S.onlineName = nm; try { App.saveSet(); } catch (e) {}
      if (R) { R.name = nm; }
      /* 先进入临时状态（连接中） */
      R = { role: 'host', code: '', mySeat: 0, token: '', name: nm, connId: Net.genConnId(), seats: null, config: defaultConfig(), G: null, overState: null, seq: 0, deadlineAt: 0, offlineActAt: 0, netOnline: true, pending: { reqId: 'create' }, error: '', roomKey: null, hostOffline: false, lastHostSeen: 0, scores: [0, 0, 0, 0], scoredTs: 0, lastBoard: null, history: [] };
      nav('net'); UI.render();
      hostCreate(nm).catch(function (e) {
        var msg = (e && e.message) || '创建房间失败（请检查网络）';
        if (R) { R = null; }
        nav('net'); try { UI.render(); } catch (e2) {}
        toast(msg);
      });
      return;
    }
    if (act === 'join' || act === 'join-spec') {
      if (R && (R.pending || R.reauthing)) return;
      var isSpecJoin = act === 'join-spec';
      netNotice = '';
      boardInfo = null;
      inviteCode = '';
      cleanupPrev();
      var nameEl = document.querySelector('[data-oname]');
      var codeEl = document.querySelector('[data-ocode]');
      var nm2 = cleanName(nameEl ? nameEl.value : (App.S.onlineName || '')) || (isSpecJoin ? '观众' : '玩家');
      var code = String(codeEl ? codeEl.value : '').replace(/\D/g, '').slice(0, 6);
      if (!/^\d{6}$/.test(code)) { toast('请输入 6 位数字房间码'); return; }
      App.S.onlineName = nm2; try { App.saveSet(); } catch (e) {}
      R = { role: 'guest', code: code, mySeat: -1, token: Net.genToken(), name: nm2, connId: Net.genConnId(), seats: null, config: null, specs: [], G: null, overState: null, over: null, seq: 0, roomKey: null, seatKey: null, priv: null, pubG: null, pubDeadlineAt: 0, netOnline: true, error: '', pending: { reqId: Net.genConnId(), name: nm2, spec: isSpecJoin }, reauthing: false, spec: isSpecJoin, specId: '', lastHostSeen: now(), hostOffline: false, lastTs: 0, lastHandSig: '', scores: [0, 0, 0, 0], lastBoard: null, history: [] };
      nav('net'); UI.render();
      startGuestJoinFlow().catch(function (e) {
        var msg = (e && e.message) || '加入房间失败（请检查网络）';
        if (R) { R.pending = null; R.error = msg; }
        try { UI.render(); } catch (e2) {}
        toast(msg);
      });
      return;
    }
    if (!R) return;
    if (act === 'copy-code') {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(R.code);
        toast('已复制房间码：' + R.code);
      } catch (e) { toast('房间码：' + R.code); }
      return;
    }
    if (act === 'quick-chat') { openQuickModal('phrase'); return; }
    if (act === 'quick-emoji') { openQuickModal('emoji'); return; }
    if (act === 'close-quick') { try { UI.closeModal(); } catch (e) {} return; }
    if (act === 'send-quick') {
      var qk = el && el.getAttribute ? el.getAttribute('data-kind') : 'phrase';
      var qt = el && el.getAttribute ? el.getAttribute('data-text') : '';
      try { UI.closeModal(); } catch (e) {}
      sendChat(qk, qt);
      try { UI.render(); } catch (e) {}
      return;
    }
    if (act === 'toggle-ready') {
      if (R.role === 'guest' && R.seats && R.seats[R.mySeat]) {
        guestReady(!R.seats[R.mySeat].ready);
      }
      return;
    }
    if (act === 'start-room') {
      if (R.role === 'host') {
        if (!hostCanStart()) {
          var occNow = occupiedCount(), missReady = false;
          for (var si = 1; si < R.config.count; si++) if (R.seats[si] && R.seats[si].token && !R.seats[si].ready) missReady = true;
          toast(occNow < R.config.count ? '还缺玩家：当前 ' + occNow + ' / ' + R.config.count + ' 人' : (missReady ? '还有玩家未点「准备」' : '当前不能开始对局'));
          return;
        }
        hostStartGame();
      }
      return;
    }
    if (act === 'room-leave') { confirmLeave(); return; }
    if (act === 'share-room') { onShareClick(); return; }
    if (act === 'copy-invite') { copyPlain(inviteUrl(), '已复制加入链接：好友点开可直接进入房间'); return; }
    if (act === 'share-system') { doSystemShare(); return; }
    if (act === 'close-share') { try { UI.closeModal(); } catch (e) {} return; }
    if (act === 'rename-me') {
      var rn = document.querySelector('[data-rname]');
      if (R.role === 'host') hostRename(rn ? rn.value : ''); else guestRename(rn ? rn.value : '');
      return;
    }
    if (act === 'room-settings' || act === 'view-settings') { renderSettingsModal(); return; }
    if (act === 'close-settings') { settingsModalOpen = false; try { UI.closeModal(); } catch (e) {} return; }
    if (act === 'over-continue') { onOverChoice('continue'); return; }
    if (act === 'over-leave') { onOverChoice('leave'); return; }
    if (act === 'over-replay') {
      var gr = null; try { gr = Engine.state(); } catch (e) {}
      if (gr && gr.replay && gr.replay.steps && gr.replay.steps.length) {
        try {
          UI.openReplay(gr.replay, function () {
            overModalOpen = false; overSig = '';
            try { renderOverModal(true); } catch (e) {}
          });
        } catch (e) {}
      } else toast('本局暂无可回放的记录');
      return;
    }
    if (act === 'reset-scores') {
      if (R.role !== 'host') return;
      if (R.G || R.overState) { toast('对局进行中暂不能重置积分'); return; }
      try {
        UI.showModal('重置积分？',
          '<p class="muted">会把当前所有玩家的累计积分清零，并清掉「最近积分榜」；历史对局记录会保留，不会删除。</p>',
          [{ label: '重置积分', cls: 'danger', fn: function () { hostResetScores(); } }, { label: '取消', cls: 'ghost' }], true);
      } catch (e) {}
      return;
    }
    if (act === 'swap-seat') {
      if (R.role !== 'host') return;
      var ss = Number(el && el.getAttribute('data-seat'));
      if (!(ss >= 1 && ss < 4) || !R.seats[ss] || !R.seats[ss].token) return;
      if (R.G || R.overState) { toast('对局进行中暂不能交换座位'); return; }
      var others = [];
      for (var qi = 1; qi < R.config.count; qi++) if (qi !== ss && R.seats[qi] && R.seats[qi].token) others.push(qi);
      if (!others.length) { toast('没有其他已入座玩家可以交换'); return; }
      var bodyS = '<p class="muted">把 <b>' + esc(R.seats[ss].name || ('玩家' + (ss + 1))) + '</b>（座位 ' + (ss + 1) + '）与哪位玩家交换座位？交换后双方需要重新准备，积分随座位一起交换。</p><div class="row wrap mt">' +
        others.map(function (oi) {
          return '<button type="button" class="btn ghost" data-oact="swap-seat-to" data-a="' + ss + '" data-b="' + oi + '">座位 ' + (oi + 1) + ' · ' + esc(R.seats[oi].name || ('玩家' + (oi + 1))) + '</button>';
        }).join('') + '</div><div class="row wrap mt"><button type="button" class="btn ghost" data-oact="close-swap">取消</button></div>';
      try { UI.showModal('交换座位', bodyS, [], true); } catch (e) {}
      return;
    }
    if (act === 'swap-seat-to') {
      if (R.role !== 'host') return;
      var saS = Number(el && el.getAttribute('data-a')), sbS = Number(el && el.getAttribute('data-b'));
      try { UI.closeModal(); } catch (e) {}
      hostSwapSeats(saS, sbS);
      return;
    }
    if (act === 'close-swap') { try { UI.closeModal(); } catch (e) {} return; }
    if (act === 'kick-spec') {
      if (R.role !== 'host') return;
      var kid = el && el.getAttribute ? el.getAttribute('data-spec') : '';
      var ksp = specById(kid);
      if (!ksp) return;
      try {
        UI.showModal('移出观众？', '<p class="muted">把观众 <b>' + esc(ksp.name || '观众') + '</b> 移出观战席？对方会立即回到联机入口。</p>',
          [{ label: '移出观战', cls: 'danger', fn: function () { hostKickSpec(kid); } }, { label: '取消', cls: 'ghost' }], true);
      } catch (e) {}
      return;
    }
    if (act === 'kick-seat') {
      if (R.role !== 'host') return;
      var ks = Number(el && el.getAttribute('data-seat'));
      if (!(ks >= 1 && ks < 4) || !R.seats[ks] || !R.seats[ks].token) return;
      if (R.G || R.overState) { toast('对局进行中暂不能移出玩家'); return; }
      var knm = R.seats[ks].name || ('玩家' + (ks + 1));
      try {
        UI.showModal('移出玩家？',
          '<p class="muted">把 <b>' + esc(knm) + '</b> 移出房间：对方会立即回到联机入口，座位回收，该玩家当前积分清零。</p>',
          [{ label: '移出房间', cls: 'danger', fn: function () { hostKickSeat(ks); } }, { label: '取消', cls: 'ghost' }], true);
      } catch (e) {}
      return;
    }
    if (act === 'transfer-host') {
      if (R.role !== 'host') return;
      var ts = Number(el && el.getAttribute('data-seat'));
      if (!(ts >= 1 && ts < 4) || !R.seats[ts] || !R.seats[ts].token) return;
      if (R.G || R.overState) { toast('对局进行中暂不能转让房主'); return; }
      var tnm = R.seats[ts].name || ('玩家' + (ts + 1));
      try {
        UI.showModal('转让房主？',
          '<p class="muted">把房主转让给 <b>' + esc(tnm) + '</b>：对方成为新房主并接管房间设置、积分与历史记录；你成为普通玩家（座位 ' + ts + '），连接不会断开。</p>',
          [{ label: '确认转让', cls: 'primary', fn: function () { hostTransfer(ts); } }, { label: '取消', cls: 'ghost' }], true);
      } catch (e) {}
      return;
    }
  }
  function onRseg(key, val) {
    if (!R || R.role !== 'host') return;
    hostChangeConfig(key, val);
  }
  function onRtoggle(key) {
    if (!R || R.role !== 'host') return;
    var cfg = R.config;
    var cur = cfg[key];
    hostChangeConfig(key, !cur);
  }
  function onDocumentClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var el = t.closest('[data-oact]');
    if (el) { if (!el.disabled) onOact(el.getAttribute('data-oact'), el); return; }
    var opre = t.closest('[data-opreset]');
    if (opre) { if (!opre.disabled) hostApplyPreset(Number(opre.getAttribute('data-opreset'))); return; }
    var sg = t.closest('[data-rseg]');
    if (sg) { if (!sg.disabled) onRseg(sg.getAttribute('data-rseg'), sg.getAttribute('data-rval')); return; }
    var sw = t.closest('[data-rtoggle]');
    if (sw) { onRtoggle(sw.getAttribute('data-rtoggle')); return; }
  }
  function onDocumentInput(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.hasAttribute('data-oname')) {
      App.S.onlineName = String(t.value || '').slice(0, 8);
      try { App.saveSet(); } catch (e2) {}
    }
  }
  function onDocumentChange(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.hasAttribute('data-rmatch-rounds') && R && R.role === 'host') {
      var v = parseInt(String(t.value || '').replace(/[^\d]/g, ''), 10);
      if (!isNaN(v)) hostChangeConfig('matchRounds', v);
    }
  }

  /* ================= 启动 / 恢复 ================= */
  function init() {
    if (inited) return;
    inited = true;
    Net.onMessage(handleRaw);
    Net.onStatus(onNetStatus);
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('input', onDocumentInput);
    document.addEventListener('change', onDocumentChange);
    document.addEventListener('keydown', function (e) {
      var t = e.target;
      if (e.key === 'Enter' && t && t.hasAttribute && t.hasAttribute('data-rname')) {
        e.preventDefault();
        var btn = document.querySelector('[data-oact="rename-me"]');
        if (btn && R) {
          if (R.role === 'host') hostRename(t.value); else guestRename(t.value);
        }
      }
    });
  }
  function resumeHost(saved) {
    R = {
      role: 'host', code: saved.code, mySeat: 0, token: saved.token, name: saved.name || '房主',
      connId: Net.genConnId(), seats: saved.seats || [emptySeat(0), emptySeat(1), emptySeat(2), emptySeat(3)],
      seatKeys: {}, config: sanitizeConfig(saved.config), G: null, overState: saved.overState || null,
      seq: saved.seq || 0, deadlineAt: saved.deadlineAt || 0, offlineActAt: 0,
      netOnline: Net.connected(), pending: { reqId: 'resume' }, error: '', roomKey: null,
      lastHostSeen: 0, hostOffline: false, specs: Array.isArray(saved.specs) ? saved.specs : [],
      scores: Array.isArray(saved.scores) ? saved.scores.slice(0, 4) : [0, 0, 0, 0],
      scoredTs: saved.scoredTs || 0, lastBoard: saved.lastBoard || null,
      history: Array.isArray(saved.history) ? saved.history.slice(-50) : [],
      dissolving: false
    };
    if (!R.seats[0] || R.seats[0].token !== R.token) {
      R.seats[0] = { seat: 0, name: R.name, token: R.token, connId: R.connId, ready: true, online: true, lastSeen: now() };
    }
    for (var si = R.seats.length; si < 4; si++) R.seats.push(emptySeat(si));
    if (R.seats.length > 4) R.seats = R.seats.slice(0, 4);
    if (R.overState && Array.isArray(R.overState.choices) && R.overState.choices.length < 4) while (R.overState.choices.length < 4) R.overState.choices.push(null);
    R.seats[0].connId = R.connId; R.seats[0].online = true; R.seats[0].lastSeen = now();
    for (var i = 1; i < 4; i++) { if (R.seats[i]) R.seats[i].online = false; }
    if (saved.G && saved.G.phase && saved.G.phase !== 'over') { try { Engine.restore(saved.G); } catch (e) {} }
    if (saved.G && saved.G.phase === 'over') {
      /* 结算选择中刷新：保留牌局快照用于展示结算弹窗 */
      try { Engine.restore(saved.G); } catch (e) {}
    }
    R.G = Engine.state() && Engine.state().mode === 'online' ? Engine.state() : null;
    if (!R.G && saved.G && saved.G.mode === 'online') { try { Engine.restore(saved.G); R.G = Engine.state(); } catch (e) {} }
    R.deadlineAt = R.G && (R.G.phase === 'bid' || R.G.phase === 'play') ? (saved.deadlineAt || computeDeadline()) : 0;
    var code = R.code;
    return Net.deriveRoomKey(code).then(function (k) {
      R.roomKey = k;
      return ensureNet();
    }).then(function () {
      subscribeAll();
      R.pending = null;
      startHostTimers();
      if (R.G) { broadcastGame('resume'); nav('game'); }
      else { broadcastLobby(); nav('room'); }
      try { UI.render(); } catch (e) {}
    }).catch(function (e) {
      if (R) { R.pending = null; R.error = (e && e.message) || '恢复房间失败'; }
      try { UI.render(); } catch (e2) {}
    });
  }
  function resumeGuest(saved) {
    R = {
      role: 'guest', code: saved.code, mySeat: saved.spec ? -1 : Number(saved.seat), token: saved.token, name: saved.name || '玩家',
      connId: Net.genConnId(), seats: null, config: null, specs: [], G: null, overState: null, over: null, seq: 0,
      roomKey: null, seatKey: null, priv: null, pubG: null, pubDeadlineAt: 0,
      netOnline: Net.connected(), error: '', pending: null, reauthing: true, spec: !!saved.spec, specId: saved.specId || '',
      lastHostSeen: now(), hostOffline: false, lastTs: 0, lastHandSig: '',
      scores: [0, 0, 0, 0], lastBoard: null, history: []
    };
    return Net.deriveRoomKey(R.code).then(function (k) {
      R.roomKey = k;
      return ensureNet();
    }).then(function () {
      subscribeAll();
      startGuestTimers();
      sendGuestReauth();
      nav('net'); try { UI.render(); } catch (e) {}
    }).catch(function (e) {
      if (R) { R.reauthing = false; R.error = (e && e.message) || '连接信令服务器失败'; }
      try { UI.render(); } catch (e2) {}
    });
  }
  function parseInviteCode() {
    try {
      var q = new URLSearchParams(location.search || '');
      var c = String(q.get('join') || '').replace(/\D/g, '').slice(0, 6);
      return /^\d{6}$/.test(c) ? c : '';
    } catch (e) { return ''; }
  }
  function stripInviteUrl() {
    try { if (window.history && history.replaceState) history.replaceState(null, '', location.pathname + (location.hash || '')); } catch (e) {}
  }
  function joinFromInvite(code) {
    netNotice = ''; boardInfo = null; inviteCode = code;
    var nm = cleanName((window.App && App.S && App.S.onlineName) || '') || '玩家';
    R = {
      role: 'guest', code: code, mySeat: -1, token: Net.genToken(), name: nm, connId: Net.genConnId(),
      seats: null, config: null, specs: [], G: null, overState: null, over: null, seq: 0,
      roomKey: null, seatKey: null, priv: null, pubG: null, pubDeadlineAt: 0,
      netOnline: true, error: '', pending: { reqId: Net.genConnId(), name: nm }, reauthing: false,
      lastHostSeen: now(), hostOffline: false, lastTs: 0, lastHandSig: '',
      scores: [0, 0, 0, 0], lastBoard: null, history: []
    };
    nav('net'); try { UI.render(); } catch (e) {}
    startGuestJoinFlow().catch(function (e) {
      var msg = (e && e.message) || '加入房间失败（请检查网络）';
      if (R) { R.pending = null; R.error = msg; }
      try { UI.render(); } catch (e2) {}
      toast(msg);
    });
  }
  function onBoot() {
    init();
    /* 已有联机会话（刷新恢复）则自动重连并回到原座位 */
    var hostSaved = null, guestSaved = null;
    try { hostSaved = JSON.parse(localStorage.getItem(LS_HOST) || 'null'); } catch (e) {}
    try { guestSaved = JSON.parse(localStorage.getItem(LS_SESSION) || 'null'); } catch (e) {}
    var inv = parseInviteCode();
    if (inv) {
      /* 分享链接：同一房间已有本地座位凭证则直接恢复；否则自动以访客身份加入并直接进房 */
      if (hostSaved && hostSaved.code === inv && hostSaved.token) {
        stripInviteUrl(); resumeHost(hostSaved); return;
      }
      if (guestSaved && guestSaved.code === inv && (guestSaved.spec || Number(guestSaved.seat) >= 0) && guestSaved.token) {
        stripInviteUrl(); resumeGuest(guestSaved); return;
      }
      try { clearHostSave(); clearGuestSession(); } catch (e) {}
      joinFromInvite(inv);
      stripInviteUrl();
      return;
    }
    if (hostSaved && hostSaved.code && hostSaved.token) {
      resumeHost(hostSaved);
      return;
    }
    if (guestSaved && guestSaved.code && (guestSaved.spec || guestSaved.seat >= 0) && guestSaved.token) {
      resumeGuest(guestSaved);
      return;
    }
    if (UI && curView() === 'game') { /* 没有联机会话且没有本地局：render 已回落到菜单 */ }
  }

  return {
    onBoot: onBoot, viewNet: viewNet, viewRoom: viewRoom, netBarHTML: netBarHTML,
    afterRender: afterRender, action: action, confirmLeave: confirmLeave,
    shareInviteUrl: inviteUrl,
    state: function () { return R ? { role: R.role, code: R.code, mySeat: R.mySeat, name: R.name, config: R.config, seats: R.seats, seq: R.seq, over: R.over || R.overState || null, pubG: R.pubG || null, scores: R.scores || [0, 0, 0, 0], lastBoard: R.lastBoard || null, boardInfo: boardInfo } : null },
    _isHost: function () { return !!(R && R.role === 'host'); }
  };
})();