/* ============ 跑得快（三人）· 规则引擎 / AI / 结算 ============
   纯逻辑，不依赖 DOM。通过 Pdk.xxx 调用：
   newGame(opts) / state() / snapshot() / restore(snap) / clear()
   analyze(g, cards) / canPlay(g, seat, ids) / play(g, seat, ids) / pass(g, seat)
   legalMoves(g, seat) / chooseMove(g, seat) / counter(g, seat) / playDesc(it)
*/
var Pdk = (function () {
  'use strict';

  var SUIT = ['♠', '♥', '♣', '♦'];
  var SAVE_KEY = 'xy23dizhu.pdk.game.v1';
  var LAST_KEY = 'xy23dizhu.pdk.lastWinner.v1';
  var TYPE_NAME = {
    single: '单张', pair: '对子', triple: '三张', triple1: '三带一', triple2: '三带二',
    straight: '顺子', pairstraight: '连对', triplestraight: '三顺', plane1: '飞机带单', plane2: '飞机带对',
    four1: '四带一', four2: '四带二', four3: '四带三', bomb: '炸弹'
  };
  var DEFAULTS = {
    deck: '16',            /* 16 经典 48 张 | 15 传统 45 张 | 17 扩展 51 张（加回 ♠A、♣2、大王） */
    aiLevel: 'normal',     /* easy | normal | hard */
    triple1: true,         /* 三带一 */
    triple2: true,         /* 三带二 */
    triple2MustPair: false,/* 三带二必须带对子 */
    bareTriple: false,     /* 非最后一手也允许裸三张 */
    lastLoose: true,       /* 最后一手放宽：三带一 / 裸三 / 飞机不带均可一次走完 */
    four1: false,          /* 四带一 */
    four2: true,           /* 四带二 */
    four3: true,           /* 四带三 */
    straight: true,        /* 顺子 */
    straightMin: 5,        /* 顺子最少张数 5 或 6 */
    pairstraight: true,    /* 连对 */
    pairMin: 2,            /* 连对最少对数 2 或 3 */
    triplestraight: true,  /* 三顺（连续三张，可单独出） */
    tripleRunMin: 2,       /* 三顺 / 飞机最少连续三张组数 2 或 3 */
    plane1: true,          /* 飞机带单 */
    plane2: true,          /* 飞机带对 */
    bomb4: true,           /* 4 张同点数炸弹 */
    tripleBomb: { 11: false, 12: false, 13: false, 14: true, 15: false }, /* 3 张同点数炸弹（按点数单独开关，默认 A） */
    mustBeat: true,        /* 有牌必出 */
    fangzou: true,         /* 放走包赔（下家报单时出单张不是最大牌，导致下家走完则包赔） */
    reportAlert: true,     /* 报单提醒 */
    everySpade3: false,    /* 每局黑桃 3 先出（默认首局黑桃 3，之后上局赢家先出） */
    base: 1,               /* 底分 1 / 2 / 5 */
    bombDouble: true,      /* 每个炸弹全局翻倍 */
    allOutDouble: true,    /* 全关（一张未出）翻倍 */
    oneCardFree: false,    /* 剩 1 张不扣分 */
    matchOn: false,        /* 跑得快比赛模式（多局积分赛，默认关闭） */
    matchRounds: 10        /* 比赛局数：5 / 10 / 15 / 20 或自定义 1~99 */
  };
  var RANK_KEYS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  var G = null;
  var lastWinner = -1;

  function rankName(r) {
    if (r === 16) return '小王';
    if (r === 17) return '大王';
    if (r === 11) return 'J';
    if (r === 12) return 'Q';
    if (r === 13) return 'K';
    if (r === 14) return 'A';
    if (r === 15) return '2';
    return String(r);
  }
  function cardLabel(c) {
    if (!c) return '';
    if (c.r >= 16) return rankName(c.r);
    return SUIT[c.s] + rankName(c.r);
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function nextSeat(g, s) { return (s + 1) % 3; }
  function prevSeat(s) { return (s + 2) % 3; }

  function normOpts(opts) {
    var o = {};
    var raw = opts || {};
    Object.keys(DEFAULTS).forEach(function (k) {
      if (k === 'tripleBomb') {
        var tb = {};
        RANK_KEYS.forEach(function (r) {
          var src = raw.tripleBomb && typeof raw.tripleBomb === 'object' ? raw.tripleBomb : null;
          tb[r] = src ? !!src[r] : !!DEFAULTS.tripleBomb[r];
        });
        o.tripleBomb = tb;
      } else if (typeof DEFAULTS[k] === 'boolean') {
        o[k] = raw[k] === undefined ? DEFAULTS[k] : !!raw[k];
      } else if (k === 'straightMin') {
        o[k] = Number(raw[k]) === 6 ? 6 : 5;
      } else if (k === 'pairMin') {
        o[k] = Number(raw[k]) === 3 ? 3 : 2;
      } else if (k === 'tripleRunMin') {
        o[k] = Number(raw[k]) === 3 ? 3 : 2;
      } else if (k === 'base') {
        o[k] = [1, 2, 5].indexOf(Number(raw[k])) >= 0 ? Number(raw[k]) : 1;
      } else if (k === 'deck') {
        o[k] = ['15', '16', '17'].indexOf(String(raw[k])) >= 0 ? String(raw[k]) : '16';
      } else if (k === 'aiLevel') {
        o[k] = ['easy', 'normal', 'hard'].indexOf(raw[k]) >= 0 ? raw[k] : 'normal';
      } else if (k === 'matchRounds') {
        o[k] = Math.max(1, Math.min(99, Math.round(Number(raw[k]) || DEFAULTS.matchRounds)));
      } else {
        o[k] = raw[k] === undefined ? DEFAULTS[k] : raw[k];
      }
    });
    return o;
  }

  /* ---------------- 牌库 ---------------- */
  function buildDeck(preset) {
    var p = ['15', '16', '17'].indexOf(String(preset)) >= 0 ? String(preset) : '16';
    var out = [];
    for (var r = 3; r <= 15; r++) {
      for (var s = 0; s < 4; s++) {
        var take = true;
        if (r === 15) {
          /* 2：经典/十五张保留 ♠2；十七张再保留 ♣2 */
          if (p === '17') take = (s === 0 || s === 2);
          else take = (s === 0);
        } else if (r === 14) {
          /* A：十六张保留 3 张（去 ♠A）；十五张只保留 ♥A；十七张四张全留 */
          if (p === '16') take = (s !== 0);
          else if (p === '15') take = (s === 1);
          else take = true;
        } else if (r === 13 && p === '15') {
          /* 十五张再去掉一张 K（♠K），留下 3 张 K */
          take = (s !== 0);
        }
        if (take) out.push({ id: r * 10 + s, r: r, s: s });
      }
    }
    if (p === '17') out.push({ id: 170, r: 17, s: 0 });   /* 只加回大王，不加小王 */
    return out;
  }
  function deckInfo(preset) {
    var p = String(preset || '16');
    var d = buildDeck(p);
    var desc = p === '15'
      ? '45 张：去大小王、三张 2（留 ♠2）、三张 A（只留 ♥A）、一张 K（去 ♠K），每人 15 张'
      : (p === '17'
        ? '51 张：在 16 张经典牌库基础上加回 ♠A、♣2、大王（仍去小王、♥2、♦2），每人 17 张'
        : '48 张：去大小王、三张 2（留 ♠2）、♠A，每人 16 张');
    return { count: d.length, desc: desc };
  }
  function shuffle(arr, rng) {
    rng = rng || Math.random;
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function sortHand(cards) {
    return cards.slice().sort(function (a, b) { return (b.r - a.r) || (a.s - b.s); });
  }
  function loadLastWinner() {
    try { var v = Number(localStorage.getItem(LAST_KEY)); if (v >= 0 && v < 3) lastWinner = v; } catch (e) {}
    return lastWinner;
  }
  function saveLastWinner(w) {
    lastWinner = w;
    try { localStorage.setItem(LAST_KEY, String(w)); } catch (e) {}
  }

  /* ---------------- 牌型判定 ---------------- */
  function mk(type, main, cards, extra) {
    var it = { type: type, main: main, len: cards.length, cards: cards.slice(), tier: type === 'bomb' ? 1 : 0 };
    if (extra) for (var k in extra) it[k] = extra[k];
    return it;
  }
  function groupByRank(cards) {
    var map = {};
    cards.forEach(function (c) {
      if (!map[c.r]) map[c.r] = [];
      map[c.r].push(c);
    });
    return map;
  }
  function bombVal(it) { return (it.len >= 4 ? 400 : 300) + it.main; }
  function isBomb(it) { return !!it && it.type === 'bomb'; }

  function typeAllowed(g, it, allHand) {
    var o = g.opts;
    switch (it.type) {
      case 'single': case 'pair': return true;
      case 'triple':
        if (o.bareTriple) return true;
        return !!(o.lastLoose && allHand);
      case 'triple1':
        if (o.triple1) return true;
        return !!(o.lastLoose && allHand);
      case 'triple2': return !!o.triple2;
      case 'four1': return !!o.four1;
      case 'four2': return !!o.four2;
      case 'four3': return !!o.four3;
      case 'straight': return !!o.straight && it.len >= o.straightMin;
      case 'pairstraight': return !!o.pairstraight && (it.len / 2) >= o.pairMin;
      case 'triplestraight':
        if (o.triplestraight) return (it.len / 3) >= o.tripleRunMin;
        return !!(o.lastLoose && allHand && (it.len / 3) >= 2);
      case 'plane1': return !!o.plane1;
      case 'plane2': return !!o.plane2;
      case 'bomb':
        if (it.len >= 4) return !!o.bomb4;
        return !!o.tripleBomb[it.main];
      default: return false;
    }
  }

  /* 分析一组牌；返回所有合法解读（按优先级排序，炸弹优先） */
  function analyzeRaw(g, cards) {
    var o = g.opts;
    var out = [];
    var n = cards.length;
    if (!n) return out;
    var counts = {}, ranks = [];
    cards.forEach(function (c) {
      if (!counts[c.r]) { counts[c.r] = []; ranks.push(c.r); }
      counts[c.r].push(c);
    });
    ranks.sort(function (a, b) { return a - b; });
    function add(type, main, extra) {
      var it = mk(type, main, cards, extra);
      out.push(it);
      return it;
    }
    if (n === 1) { add('single', ranks[0]); return out; }
    if (ranks.length === 1) {
      var r0 = ranks[0];
      if (n === 2) { add('pair', r0); return out; }
      if (n === 3) {
        if (o.tripleBomb[r0]) add('bomb', r0);
        add('triple', r0);
        return out;
      }
      if (n === 4) {
        add('bomb', r0);
        return out;
      }
      /* 4 张以上同点数只能按炸弹判断（含可选 3 张炸弹已在上方） */
      return out;
    }
    if (n === 4) {
      var t4 = ranks.filter(function (r) { return counts[r].length === 3; });
      if (t4.length === 1) add('triple1', t4[0]);
    }
    if (n === 5) {
      var t5 = ranks.filter(function (r) { return counts[r].length === 3; });
      if (t5.length === 1) {
        var rem5 = cards.filter(function (c) { return c.r !== t5[0]; });
        var pair5 = rem5.length === 2 && rem5[0].r === rem5[1].r;
        if (!o.triple2MustPair || pair5) add('triple2', t5[0], { pairKicker: pair5 });
      }
      var f5 = ranks.filter(function (r) { return counts[r].length === 4; });
      if (f5.length === 1) add('four1', f5[0]);
    }
    if (n === 6) {
      var f6 = ranks.filter(function (r) { return counts[r].length === 4; });
      if (f6.length === 1) add('four2', f6[0]);
    }
    if (n === 7) {
      var f7 = ranks.filter(function (r) { return counts[r].length === 4; });
      if (f7.length === 1) add('four3', f7[0]);
    }
    /* 顺子：5~12 张连续单牌，3~A（不含 2 和王） */
    var allSingle = ranks.every(function (r) { return counts[r].length === 1 && r >= 3 && r <= 14; });
    if (allSingle && n >= 5) {
      var consec = true;
      for (var i = 1; i < ranks.length; i++) if (ranks[i] !== ranks[i - 1] + 1) { consec = false; break; }
      if (consec) add('straight', ranks[ranks.length - 1]);
    }
    /* 连对 */
    if (n % 2 === 0 && n >= 4) {
      var allPair = ranks.every(function (r) { return counts[r].length === 2 && r >= 3 && r <= 14; });
      if (allPair) {
        var c2 = true;
        for (var j = 1; j < ranks.length; j++) if (ranks[j] !== ranks[j - 1] + 1) { c2 = false; break; }
        if (c2) add('pairstraight', ranks[ranks.length - 1]);
      }
    }
    /* 三顺 / 飞机：找出连续三张块 */
    var tripRanks = ranks.filter(function (r) { return counts[r].length >= 3 && r >= 3 && r <= 14; });
    var runs = [];
    var run = [];
    for (var ti = 0; ti < tripRanks.length; ti++) {
      if (!run.length || tripRanks[ti] === run[run.length - 1] + 1) run.push(tripRanks[ti]);
      else { if (run.length >= 2) runs.push(run.slice()); run = [tripRanks[ti]]; }
    }
    if (run.length >= 2) runs.push(run.slice());
    /* 每个连续块的所有子段 */
    var segs = [];
    runs.forEach(function (rn) {
      for (var a = 0; a < rn.length; a++) {
        for (var b = a + 1; b < rn.length; b++) segs.push(rn.slice(a, b + 1));
      }
    });
    segs.forEach(function (seg) {
      var k = seg.length;
      var usedCards = [];
      seg.forEach(function (r) { usedCards = usedCards.concat(counts[r].slice(0, 3)); });
      var usedIds = {};
      usedCards.forEach(function (c) { usedIds[c.id] = 1; });
      var rest = cards.filter(function (c) { return !usedIds[c.id]; });
      var main = seg[seg.length - 1];
      if (rest.length === 0) add('triplestraight', main);
      else if (rest.length === k) add('plane1', main, { runLen: k });
      else if (rest.length === 2 * k) {
        var rc = {};
        rest.forEach(function (c) { rc[c.r] = (rc[c.r] || 0) + 1; });
        var allPairs = Object.keys(rc).every(function (r) { return rc[r] === 2; });
        if (allPairs) add('plane2', main, { runLen: k });
      }
    });
    /* 去重（type + main + len + 关键附加） */
    var seen = {}, uniq = [];
    out.forEach(function (it) {
      var key = it.type + '|' + it.main + '|' + it.len + '|' + (it.pairKicker ? 'p' : '');
      if (!seen[key]) { seen[key] = 1; uniq.push(it); }
    });
    /* 炸弹排最前，其次按牌型名称固定顺序 */
    var order = { bomb: 0, triplestraight: 1, plane1: 2, plane2: 3, straight: 4, pairstraight: 5, four1: 6, four2: 7, four3: 8, triple1: 9, triple2: 10, triple: 11, pair: 12, single: 13 };
    uniq.sort(function (a, b) { return (order[a.type] === undefined ? 99 : order[a.type]) - (order[b.type] === undefined ? 99 : order[b.type]); });
    return uniq;
  }
  function analyze(g, cards, allHand) {
    var list = analyzeRaw(g, cards || []);
    return list.filter(function (it) { return typeAllowed(g, it, allHand !== false && (cards || []).length > 0); });
  }
  function analyzeForPlay(g, cards) {
    var hand = g.hands[g.turn] || [];
    var allHand = cards.length === hand.length;
    return analyzeRaw(g, cards).filter(function (it) { return typeAllowed(g, it, allHand); });
  }

  function beats(a, b) {
    if (!a) return false;
    if (!b) return true;
    if (a.type === 'bomb' && b.type !== 'bomb') return true;
    if (b.type === 'bomb' && a.type !== 'bomb') return false;
    if (a.type === 'bomb' && b.type === 'bomb') return bombVal(a) > bombVal(b);
    if (a.type !== b.type) return false;
    if (a.len !== b.len) return false;
    return a.main > b.main;
  }
  function playDesc(it) {
    if (!it) return '';
    if (it.type === 'bomb') {
      if (it.len === 3) return '三张炸弹 ' + rankName(it.main);
      return '炸弹 ' + rankName(it.main);
    }
    if (it.type === 'single' || it.type === 'pair' || it.type === 'triple') return TYPE_NAME[it.type] + ' ' + rankName(it.main);
    if (it.type === 'triple1' || it.type === 'triple2' || it.type === 'four1' || it.type === 'four2' || it.type === 'four3') {
      return TYPE_NAME[it.type] + '（' + rankName(it.main) + '）';
    }
    if (it.type === 'triplestraight') return '三顺 ' + rankName(it.main) + ' 组 ×' + (it.len / 3);
    if (it.type === 'plane1' || it.type === 'plane2') return TYPE_NAME[it.type] + '（' + rankName(it.main) + '）';
    var cnt = it.type === 'straight' ? it.len : (it.len / 2);
    return TYPE_NAME[it.type] + ' ' + rankName(it.main - cnt + 1) + '-' + rankName(it.main);
  }

  /* ---------------- 发牌 / 对局 ---------------- */
  function newGame(opts) {
    var o = normOpts(opts);
    var deck = shuffle(buildDeck(o.deck), opts && opts.rng);
    var n = deck.length / 3;
    var hands = [[], [], []];
    for (var i = 0; i < deck.length; i++) hands[i % 3].push(deck[i]);
    hands = hands.map(sortHand);
    var match = (opts && opts.match && opts.match.on) ? clone(opts.match) : null;
    var round = (opts && opts.round) ? Number(opts.round) : 1;
    if (match) {
      match.round = Math.max(1, Math.round(Number(match.round) || round));
      match.total = Math.max(1, Math.round(Number(match.total) || o.matchRounds || 10));
      if (!match.scores || match.scores.length !== 3) match.scores = [0, 0, 0];
      if (!match.history) match.history = [];
      match.roundDone = false;
      match.over = false;
      round = match.round;
    }
    var starter = -1;
    if (opts && typeof opts.starter === 'number' && opts.starter >= 0 && opts.starter < 3) starter = opts.starter;
    else if (round > 1 && !o.everySpade3 && lastWinner >= 0) starter = lastWinner;
    if (starter < 0) {
      for (var s = 0; s < 3 && starter < 0; s++) {
        for (var j = 0; j < hands[s].length; j++) if (hands[s][j].r === 3 && hands[s][j].s === 0) { starter = s; break; }
      }
    }
    if (starter < 0) starter = 0;
    var names = (opts && opts.names && opts.names.length === 3) ? opts.names.slice(0, 3) : ['你', '电脑A', '电脑B'];
    G = {
      v: 1, game: 'pdk', ts: Date.now(), mode: 'ai', count: 3, names: names,
      opts: o, deck: o.deck, deckCount: deck.length, handNo: round,
      phase: 'play', turn: starter, starter: starter,
      hands: hands, last: null, passes: 0, shown: [null, null, null],
      played: [], playedCount: [0, 0, 0], bombCount: 0, mult: 1, base: o.base,
      log: [], winner: -1, deltas: [0, 0, 0], delta: 0, foul: null, over: false,
      match: match
    };
    addLog(G, '第 ' + round + ' 局开始 · ' + deckInfo(o.deck).desc + ' · ' + G.names[starter] + '（' + (starter === 0 ? '你' : '电脑') + '）先出');
    save();
    return G;
  }
  function addLog(g, txt) { g.log.push(txt); if (g.log.length > 120) g.log.shift(); }

  function cardIds(list) {
    var m = {};
    (list || []).forEach(function (c) { m[c.id] = 1; });
    return m;
  }
  function idsToCards(g, seat, ids) {
    var hand = g.hands[seat] || [];
    var map = {};
    hand.forEach(function (c) { map[c.id] = c; });
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var c = map[ids[i]];
      if (!c) return null;
      out.push(c);
      map[ids[i]] = null;
    }
    return out;
  }
  function canPlayInterp(g, it, prev) {
    return !!it && beats(it, prev);
  }
  function canPlay(g, seat, ids) {
    if (!G || G.phase !== 'play') return { ok: false, err: '当前不能出牌' };
    if (seat !== G.turn) return { ok: false, err: '还没轮到你' };
    if (!ids || !ids.length) return { ok: false, err: '请先选牌' };
    var cards = idsToCards(G, seat, ids);
    if (!cards) return { ok: false, err: '选中的牌不在手牌中' };
    if (new Set(ids).size !== ids.length) return { ok: false, err: '选牌重复' };
    var interps = analyzeForPlay(G, cards);
    if (!interps.length) return { ok: false, err: '这不是合法牌型（或该牌型在设置中已关闭）' };
    var prev = G.last ? G.last.interp : null;
    var okIt = interps.filter(function (it) { return beats(it, prev); });
    if (!okIt.length) return { ok: false, err: '压不过上家的「' + playDesc(prev) + '」' };
    return { ok: true, interp: okIt[0], interps: okIt, cards: cards };
  }

  function hasAnyBeat(g, seat) {
    if (!g.last) return true;
    var mv = legalMoves(g, seat);
    return mv.length > 0;
  }
  function pass(g, seat) {
    if (!g || g.phase !== 'play') return { ok: false, err: '当前不能操作' };
    if (seat !== g.turn) return { ok: false, err: '还没轮到你' };
    if (!g.last) return { ok: false, err: '本轮首出不能过牌' };
    if (g.opts.mustBeat && hasAnyBeat(g, seat)) return { ok: false, err: '有牌必出：你手里的牌能压过上家，必须出牌' };
    g.shown[seat] = { kind: 'pass' };
    g.passes = (g.passes || 0) + 1;
    addLog(g, g.names[seat] + ' 不要');
    if (g.passes >= 2) {
      var leader = g.last.seat;
      g.turn = leader; g.last = null; g.passes = 0; g.shown = [null, null, null];
    } else {
      g.turn = nextSeat(g, seat);
    }
    save();
    return { ok: true };
  }

  function play(g, seat, ids) {
    var chk = canPlay(g, seat, ids);
    if (!chk.ok) return chk;
    var it = chk.interp, cards = chk.cards;
    var prev = g.last;
    var oldHand = g.hands[seat].slice();
    /* 下家报单时，出单张不是手中最大单牌 → 记放走风险（若下家凭此单张走完，则包赔） */
    var foulRisk = false;
    if (g.opts.fangzou && it.type === 'single') {
      var nx = nextSeat(g, seat);
      if (g.hands[nx].length === 1) {
        var maxR = -1;
        oldHand.forEach(function (c) { if (c.r > maxR) maxR = c.r; });
        if (it.main < maxR) foulRisk = true;
      }
    }
    /* 若本次直接走完且上家单张带放走风险，记录包赔者 */
    var foulSeat = -1;
    if (it.type === 'single' && oldHand.length === ids.length && prev && prev.foulRisk && nextSeat(g, prev.seat) === seat) {
      foulSeat = prev.seat;
    }
    /* 删除手牌 */
    var del = {};
    ids.forEach(function (id) { del[id] = 1; });
    g.hands[seat] = g.hands[seat].filter(function (c) { return !del[c.id]; });
    g.playedCount[seat] += cards.length;
    g.played = g.played.concat(cards);
    if (it.type === 'bomb') {
      g.bombCount++;
      addLog(g, g.names[seat] + ' 出「' + playDesc(it) + '」· 炸弹 ×2');
    } else {
      addLog(g, g.names[seat] + ' 出「' + playDesc(it) + '」' + (foulRisk ? '（下家报单，出的是较小单牌，有放走风险）' : ''));
    }
    g.last = { seat: seat, cards: clone(cards), interp: it, foulRisk: foulRisk };
    g.passes = 0;
    g.shown[seat] = { kind: 'play', cards: clone(cards), interp: it };
    if (g.hands[seat].length === 0) {
      finishGame(g, seat, foulSeat, it);
      save();
      return { ok: true, winner: seat, foul: g.foul };
    }
    g.turn = nextSeat(g, seat);
    save();
    return { ok: true };
  }

  function finishGame(g, winner, foulSeat, winIt) {
    g.phase = 'over';
    g.winner = winner;
    g.winCards = winIt ? clone(winIt.cards) : [];
    g.mult = g.opts.bombDouble ? Math.pow(2, g.bombCount || 0) : 1;
    var base = g.opts.base || 1;
    var deltas = [0, 0, 0];
    var detail = [];
    for (var i = 0; i < 3; i++) {
      if (i === winner) continue;
      var rem = g.hands[i].length;
      var pts = rem * base * g.mult;
      var allOut = (g.opts.allOutDouble && g.playedCount[i] === 0);
      if (allOut) pts *= 2;
      var free = (g.opts.oneCardFree && rem === 1);
      if (free) pts = 0;
      deltas[i] -= pts;
      deltas[winner] += pts;
      detail.push({ seat: i, remain: rem, points: pts, allOut: allOut, oneCardFree: free });
    }
    var foul = null;
    if (foulSeat >= 0 && foulSeat !== winner) {
      var other = 3 - winner - foulSeat;
      if (other >= 0 && other < 3 && other !== winner && other !== foulSeat) {
        var pay = -deltas[other];
        if (pay > 0) {
          /* 包赔：放走者替另一家承担输分（赢家总分不变，另一家归零） */
          deltas[foulSeat] -= pay;
          deltas[other] = 0;
          foul = { seat: foulSeat, other: other, pay: pay };
          addLog(g, g.names[foulSeat] + ' 放走下家报单，包赔 ' + g.names[other] + ' 的 ' + pay + ' 分');
        }
      }
    }
    g.deltas = deltas;
    g.delta = deltas[0];
    g.foul = foul;
    g.detail = detail;
    g.turn = -1;
    g.last = null;
    g.shown = [null, null, null];
    if (g.match && g.match.on) {
      /* 跑得快比赛：按每局名次计分（第 1 名 +3、第 2 名 +2、第 3 名 +1），多局累加 */
      var others = [], k;
      for (k = 0; k < 3; k++) if (k !== winner) others.push(k);
      others.sort(function (a, b) { return g.hands[a].length - g.hands[b].length || a - b; });
      var rankOrder = [winner, others[0], others[1]];
      var rankPts = [3, 2, 1], pd = [0, 0, 0];
      for (k = 0; k < 3; k++) { pd[rankOrder[k]] = rankPts[k]; g.match.scores[rankOrder[k]] = (Number(g.match.scores[rankOrder[k]]) || 0) + rankPts[k]; }
      g.match.lastDeltas = pd.slice();
      g.match.lastRank = rankOrder.slice();
      g.match.round = g.handNo;
      g.match.roundDone = true;
      g.match.history.push({ round: g.handNo, winner: winner, rank: rankOrder.slice(), deltas: pd.slice(), scores: g.match.scores.slice() });
      if ((g.match.round || 1) >= (g.match.total || 1)) g.match.over = true;
      addLog(g, '比赛第 ' + g.match.round + '/' + g.match.total + ' 局名次：' + rankOrder.map(function (s, r) { return g.names[s] + ' 第' + (r + 1) + ' +' + rankPts[r]; }).join('，'));
    }
    saveLastWinner(winner);
    addLog(g, g.names[winner] + ' 先出完手牌获胜！倍数 ×' + g.mult + '，得分：' + deltas.map(function (d, idx) { return g.names[idx] + ' ' + (d > 0 ? '+' : '') + d; }).join(' / '));
  }

  /* ---------------- 候选出牌生成 ---------------- */
  function genMoves(g, seat) {
    var hand = g.hands[seat] || [];
    var o = g.opts;
    var counts = {}, listByRank = {};
    hand.forEach(function (c) {
      if (!counts[c.r]) { counts[c.r] = 0; listByRank[c.r] = []; }
      counts[c.r]++; listByRank[c.r].push(c);
    });
    var ranks = Object.keys(counts).map(Number).sort(function (a, b) { return a - b; });
    var moves = [], seen = {};
    function push(type, main, cards, extra) {
      if (!cards || !cards.length) return;
      var ids = cards.map(function (c) { return c.id; }).sort(function (a, b) { return a - b; }).join(',');
      var key = type + '|' + main + '|' + ids;
      if (seen[key]) return;
      seen[key] = 1;
      var it = mk(type, main, cards, extra);
      if (!typeAllowed(g, it, cards.length === hand.length)) return;
      moves.push({ cards: cards.slice(), interp: it });
    }
    function pickOne(r) { return listByRank[r][0]; }
    function lowestOthers(usedRanks, n, needPair) {
      var pool = [];
      ranks.forEach(function (r) {
        if (usedRanks.indexOf(r) >= 0) return;
        pool = pool.concat(listByRank[r]);
      });
      pool.sort(function (a, b) { return (a.r - b.r) || (a.s - b.s); });
      if (needPair) {
        var by = {};
        pool.forEach(function (c) { (by[c.r] = by[c.r] || []).push(c); });
        var pr = Object.keys(by).map(Number).sort(function (a, b) { return a - b; });
        var out = [];
        for (var i = 0; i < pr.length && out.length < n * 2; i++) {
          if (by[pr[i]].length >= 2) out = out.concat(by[pr[i]].slice(0, 2));
        }
        return out.length === n * 2 ? out : null;
      }
      return pool.length >= n ? pool.slice(0, n) : null;
    }
    /* 单张 / 对子 / 三张 */
    ranks.forEach(function (r) {
      push('single', r, [pickOne(r)]);
      if (counts[r] >= 2) push('pair', r, listByRank[r].slice(0, 2));
      if (counts[r] >= 3) {
        push('triple', r, listByRank[r].slice(0, 3));
        var k1 = lowestOthers([r], 1, false);
        if (k1) push('triple1', r, listByRank[r].slice(0, 3).concat(k1));
        var k2 = lowestOthers([r], 2, o.triple2MustPair);
        if (k2) {
          var pair5 = k2.length === 2 && k2[0].r === k2[1].r;
          if (!o.triple2MustPair || pair5) push('triple2', r, listByRank[r].slice(0, 3).concat(k2), { pairKicker: pair5 });
        }
      }
      if (counts[r] >= 4) {
        var q = listByRank[r].slice(0, 4);
        push('bomb', r, q);
        if (o.four1) { var fk1 = lowestOthers([r], 1, false); if (fk1) push('four1', r, q.concat(fk1)); }
        if (o.four2) { var fk2 = lowestOthers([r], 2, false); if (fk2) push('four2', r, q.concat(fk2)); }
        if (o.four3) { var fk3 = lowestOthers([r], 3, false); if (fk3) push('four3', r, q.concat(fk3)); }
      }
      if (counts[r] >= 3 && o.tripleBomb[r]) push('bomb', r, listByRank[r].slice(0, 3));
    });
    /* 顺子 */
    function collectRun(need, minLen) {
      var seqs = [];
      var start = null, prev = null, arr = [];
      ranks.forEach(function (r) {
        if (r < 3 || r > 14 || counts[r] < need) {
          if (arr.length) { seqs.push(arr); arr = []; }
          prev = null; return;
        }
        if (prev !== null && r === prev + 1) arr.push(r);
        else { if (arr.length) seqs.push(arr); arr = [r]; }
        prev = r;
      });
      if (arr.length) seqs.push(arr);
      seqs.forEach(function (sq) {
        for (var len = minLen; len <= sq.length; len++) {
          for (var s = 0; s + len <= sq.length; s++) {
            var sub = sq.slice(s, s + len);
            emit(sub);
          }
        }
      });
      function emit(sub) {
        if (need === 1 && o.straight && sub.length >= o.straightMin) {
          var cards = sub.map(function (r) { return pickOne(r); });
          push('straight', sub[sub.length - 1], cards);
        } else if (need === 2 && o.pairstraight && sub.length >= o.pairMin) {
          var cards2 = [];
          sub.forEach(function (r) { cards2 = cards2.concat(listByRank[r].slice(0, 2)); });
          push('pairstraight', sub[sub.length - 1], cards2);
        } else if (need === 3) {
          var cards3 = [];
          sub.forEach(function (r) { cards3 = cards3.concat(listByRank[r].slice(0, 3)); });
          push('triplestraight', sub[sub.length - 1], cards3);
          if (sub.length >= 2) {
            if (o.plane1) {
              var wing1 = lowestOthers(sub, sub.length, false);
              if (wing1) push('plane1', sub[sub.length - 1], cards3.concat(wing1), { runLen: sub.length });
            }
            if (o.plane2) {
              var wing2 = lowestOthers(sub, sub.length, true);
              if (wing2) push('plane2', sub[sub.length - 1], cards3.concat(wing2), { runLen: sub.length });
            }
          }
        }
      }
    }
    if (o.straight) collectRun(1, o.straightMin);
    if (o.pairstraight) collectRun(2, o.pairMin);
    collectRun(3, 2);
    return moves;
  }
  function validMoves(g, seat) {
    var all = genMoves(g, seat);
    var prev = g.last ? g.last.interp : null;
    var out = all.filter(function (m) { return beats(m.interp, prev); });
    /* 去重（同 type/main/len 只留一组代表，方便 AI 与提示；保留出完手牌的优先） */
    var handN = g.hands[seat].length;
    out.sort(function (a, b) {
      var wa = a.cards.length === handN ? 0 : 1, wb = b.cards.length === handN ? 0 : 1;
      if (wa !== wb) return wa - wb;
      var ba = isBomb(a.interp) ? 1 : 0, bb = isBomb(b.interp) ? 1 : 0;
      if (ba !== bb) return ba - bb;
      if (a.interp.main !== b.interp.main) return a.interp.main - b.interp.main;
      return a.cards.length - b.cards.length;
    });
    return out;
  }
  function legalMoves(g, seat) { return validMoves(g, seat); }

  /* ---------------- AI ---------------- */
  function chooseMove(g, seat, lvl) {
    if (!g || g.phase !== 'play' || g.turn !== seat) return null;
    var o = g.opts;
    var lv = lvl || o.aiLevel || 'normal';
    var hand = g.hands[seat];
    var moves = validMoves(g, seat);
    if (g.last && !moves.length) return null;
    if (!g.last) {
      /* 领出：下家报单且有放走包赔时，优先出多张牌型；没有多张则出最大单张 */
      if (o.fangzou) {
        var nx = nextSeat(g, seat);
        if (g.hands[nx].length === 1) {
          var multi = moves.filter(function (m) { return m.cards.length > 1 && m.interp.type !== 'bomb'; });
          if (multi.length) moves = multi;
          else {
            var singles = moves.filter(function (m) { return m.interp.type === 'single'; });
            if (singles.length) {
              singles.sort(function (a, b) { return b.interp.main - a.interp.main; });
              return singles[0];
            }
          }
        }
      }
    }
    if (!moves.length) return null;
    /* 能一次走完就直接走 */
    for (var fi = 0; fi < moves.length; fi++) {
      if (moves[fi].cards.length === hand.length) return moves[fi];
    }
    /* 下家报单且开启放走包赔：电脑避免出「非最大单张」送走包赔，优先出多张牌型或最大单张 */
    if (o.fangzou && g.hands[nextSeat(g, seat)].length === 1) {
      var maxR = -1;
      hand.forEach(function (c) { if (c.r > maxR) maxR = c.r; });
      var safe = moves.filter(function (m) { return m.interp.type !== 'single' || m.interp.main === maxR; });
      if (safe.length) moves = safe;
      else {
        var ss = moves.filter(function (m) { return m.interp.type === 'single'; });
        if (ss.length) {
          ss.sort(function (a, b) { return b.interp.main - a.interp.main; });
          moves = [ss[0]];
        }
      }
    }
    if (g.last) {
      /* 跟牌：优先非炸弹、最小能压住；easy 随机 */
      var nonBomb = moves.filter(function (m) { return !isBomb(m.interp); });
      var pool = nonBomb.length ? nonBomb : moves;
      pool.sort(function (a, b) {
        var ba = isBomb(a.interp) ? 1 : 0, bb = isBomb(b.interp) ? 1 : 0;
        if (ba !== bb) return ba - bb;
        if (a.interp.main !== b.interp.main) return a.interp.main - b.interp.main;
        return a.cards.length - b.cards.length;
      });
      if (lv === 'easy' && pool.length > 1 && Math.random() < 0.35) {
        return pool[Math.floor(Math.random() * Math.min(pool.length, 3))];
      }
      /* 下家或下下家快走完时，老手尽量用较大的非炸弹压住 */
      if (lv === 'hard' && g.hands[nextSeat(g, seat)].length <= 2 && pool.length > 1 && !isBomb(pool[pool.length - 1].interp)) {
        return pool[pool.length - 1];
      }
      return pool[0];
    }
    /* 领出策略：优先甩多张组合，少留散牌；避免首手扔炸弹；尽量先出小牌 */
    var cands = moves.filter(function (m) {
      if (isBomb(m.interp) && hand.length > m.cards.length) return false;
      return true;
    });
    if (!cands.length) cands = moves;
    function score(m) {
      var it = m.interp;
      var s = m.cards.length * 12 - it.main * 0.35;
      if (it.type === 'straight' || it.type === 'pairstraight' || it.type === 'triplestraight' || it.type === 'plane1' || it.type === 'plane2') s += 5;
      if (it.type === 'bomb') s -= 60;
      if (it.type === 'single' && it.main >= 15) s -= 15;
      if (it.type === 'pair' && it.main >= 15) s -= 15;
      if (m.cards.length === hand.length) s += 1000;
      return s;
    }
    cands.sort(function (a, b) { return score(b) - score(a); });
    if (lv === 'easy' && cands.length > 1 && Math.random() < 0.4) {
      return cands[Math.floor(Math.random() * Math.min(cands.length, 4))];
    }
    return cands[0];
  }
  function aiAct(g, seat) {
    var m = chooseMove(g, seat);
    if (m) return play(g, seat, m.cards.map(function (c) { return c.id; }));
    return pass(g, seat);
  }

  /* ---------------- 记牌器 / 展示辅助 ---------------- */
  function counter(g, seat) {
    var total = {};
    buildDeck(g.opts.deck).forEach(function (c) { total[c.r] = (total[c.r] || 0) + 1; });
    var exclude = {};
    if (seat >= 0 && seat < 3) (g.hands[seat] || []).forEach(function (c) { exclude[c.id] = 1; });
    (g.played || []).forEach(function (c) { exclude[c.id] = 1; });
    var remain = {};
    buildDeck(g.opts.deck).forEach(function (c) { if (!exclude[c.id]) remain[c.r] = (remain[c.r] || 0) + 1; });
    var items = [];
    RANK_KEYS.forEach(function (r) {
      items.push({ key: String(r), label: rankName(r), kind: 'rank', count: remain[r] || 0 });
    });
    if (g.opts.deck === '17') items.push({ key: 'big', label: '大王', kind: 'joker', count: remain[17] || 0 });
    var totalN = 0;
    items.forEach(function (x) { totalN += x.count; });
    return { items: items, total: totalN, excluded: 1 };
  }
  function rulesLabel(g) {
    var db = deckInfo(g.opts.deck);
    return '牌库 ' + (g.opts.deck === '15' ? '15 张' : (g.opts.deck === '17' ? '17 张' : '16 张')) + '（' + db.count + ' 张）· ' + g.handNo + ' 局' +
      (g.match && g.match.on ? (' · 比赛 第 ' + g.match.round + '/' + g.match.total + ' 局') : '');
  }

  /* ---------------- 保存 / 恢复 ---------------- */
  function save() {
    try {
      if (G && G.phase !== 'over') localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot()));
      else localStorage.removeItem(SAVE_KEY);
    } catch (e) {}
  }
  function snapshot() { return clone(G); }
  function state() { return G; }
  function clear() { G = null; try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
  function restore(snap) {
    if (!snap || snap.game !== 'pdk') return null;
    G = clone(snap);
    G.opts = normOpts(G.opts);
    return G;
  }
  function loadActive() {
    try {
      var s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (s && s.game === 'pdk' && s.phase && s.phase !== 'over') { restore(s); return G; }
    } catch (e) {}
    return null;
  }
  loadLastWinner();

  return {
    DEFAULTS: DEFAULTS, RANK_KEYS: RANK_KEYS,
    newGame: newGame, state: state, snapshot: snapshot, restore: restore, clear: clear, loadActive: loadActive,
    analyze: analyze, canPlay: canPlay, play: play, pass: pass, legalMoves: legalMoves, chooseMove: chooseMove, aiAct: aiAct,
    beats: beats, playDesc: playDesc, counter: counter, rulesLabel: rulesLabel,
    buildDeck: buildDeck, deckInfo: deckInfo, normOpts: normOpts, rankName: rankName, cardLabel: cardLabel,
    nextSeat: nextSeat, prevSeat: prevSeat, sortHand: sortHand
  };
})();
