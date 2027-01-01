/* ============ 德州扑克 · 牌与判牌 ============
 * 牌编码：0..51，rank = c>>2（0=2 … 12=A），suit = c&3（0=♠ 1=♥ 2=♦ 3=♣）
 */
var Cards = (function () {
  'use strict';
  var RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
  var SYMS = ['♠', '♥', '♦', '♣'];
  var NAMES = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺', '皇家同花顺'];

  /* 7 张成手牌各牌型出现概率（蒙特卡洛 2000 万手，2026-12-07 实测） */
  var PROBS = [
    { name: '高牌',       pct: 17.42049,  per: '' },
    { name: '一对',       pct: 43.81119,  per: '' },
    { name: '两对',       pct: 23.480355, per: '' },
    { name: '三条',       pct: 4.83341,   per: '' },
    { name: '顺子',       pct: 4.62505,   per: '' },
    { name: '同花',       pct: 3.029825,  per: '' },
    { name: '葫芦',       pct: 2.60084,   per: '' },
    { name: '四条',       pct: 0.167675,  per: '' },
    { name: '同花顺',     pct: 0.0279,    per: '' },
    { name: '皇家同花顺', pct: 0.003265,  per: '' }
  ];

  /* 奥马哈（4张底牌取最佳2张 + 3张公共牌）各牌型出现概率（蒙特卡洛 500 万手实测） */
  var PROBS_OMAHA = [
    { name: '高牌',       pct: 2.97968,   per: '' },
    { name: '一对',       pct: 26.42584,  per: '' },
    { name: '两对',       pct: 36.8703,   per: '' },
    { name: '三条',       pct: 8.77538,   per: '' },
    { name: '顺子',       pct: 11.2959,   per: '' },
    { name: '同花',       pct: 6.73148,   per: '' },
    { name: '葫芦',       pct: 6.3525,    per: '' },
    { name: '四条',       pct: 0.48,      per: '' },
    { name: '同花顺',     pct: 0.07998,   per: '' },
    { name: '皇家同花顺', pct: 0.00894,   per: '' }
  ];
  /* 5 张奥马哈（5张底牌取最佳2张 + 3张公共牌，共 100 种组合）各牌型出现概率（蒙特卡洛 500 万手实测） */
  var PROBS_OMAHA5 = [
    { name: '高牌',       pct: 0.77842,  per: '' },
    { name: '一对',       pct: 16.67876, per: '' },
    { name: '两对',       pct: 37.60978, per: '' },
    { name: '三条',       pct: 9.6684,   per: '' },
    { name: '顺子',       pct: 15.23608, per: '' },
    { name: '同花',       pct: 9.60528,  per: '' },
    { name: '葫芦',       pct: 9.55274,  per: '' },
    { name: '四条',       pct: 0.72518,  per: '' },
    { name: '同花顺',     pct: 0.12912,  per: '' },
    { name: '皇家同花顺', pct: 0.01624,  per: '' }
  ];
  function fillPer(list) {
    for (var i = 0; i < list.length; i++) {
      var pv = list[i].pct;
      list[i].per = pv > 0 ? ('约每 ' + Math.round(100 / pv).toLocaleString() + ' 手一次') : '—';
    }
  }
  fillPer(PROBS);
  fillPer(PROBS_OMAHA);
  fillPer(PROBS_OMAHA5);

  function rank(c) { return c >> 2; }
  function suit(c) { return c & 3; }
  function rankLabel(r) { return RANKS[r]; }
  function label(c) { return RANKS[c >> 2] + SYMS[c & 3]; }
  function isRed(c) { var s = c & 3; return s === 1 || s === 2; }

  function freshDeck() {
    var d = new Array(52);
    for (var i = 0; i < 52; i++) d[i] = i;
    return d;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = (Math.random() * (i + 1)) | 0;
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function popcount(x) {
    x = x - ((x >> 1) & 0x55555555);
    x = (x & 0x33333333) + ((x >> 2) & 0x33333333);
    x = (x + (x >> 4)) & 0x0f0f0f0f;
    return (x * 0x01010101) >> 24;
  }

  /* mask 中最高顺子；轮子 A-2-3-4-5 返回 3（5 高），无顺子返回 -1 */
  function straightHigh(mask) {
    for (var hi = 12; hi >= 4; hi--) {
      var ok = true;
      for (var i = 0; i < 5; i++) {
        if (!((mask >>> (hi - i)) & 1)) { ok = false; break; }
      }
      if (ok) return hi;
    }
    if (((mask >>> 12) & 1) && (mask & 0b1111) === 0b1111) return 3;
    return -1;
  }

  function pick(cards, pred) {
    var out = [];
    for (var i = 0; i < cards.length; i++) if (pred(cards[i])) out.push(cards[i]);
    return out;
  }
  function takeRanks(cards, ranks, suitFilter) {
    var out = [];
    for (var i = 0; i < ranks.length; i++) {
      for (var j = 0; j < cards.length; j++) {
        var c = cards[j];
        if ((c >> 2) === ranks[i] && (suitFilter === -1 || (c & 3) === suitFilter)) { out.push(c); break; }
      }
    }
    return out;
  }

  /* 判定 n 张牌（5~7）的最佳牌型
   * 返回 { cat: 0..9, tie: [...], five: [5张牌] }  cat 9=皇家同花顺 */
  function classify(cards) {
    var n = cards.length;
    var rc = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var sm = [0, 0, 0, 0];
    for (var i = 0; i < n; i++) {
      var c = cards[i], r = c >> 2;
      rc[r]++;
      sm[c & 3] |= (1 << r);
    }
    var pres = 0;
    for (var r = 0; r < 13; r++) if (rc[r]) pres |= (1 << r);

    var fs = -1;
    for (var s = 0; s < 4; s++) if (popcount(sm[s]) >= 5) { fs = s; break; }

    var sfh = fs >= 0 ? straightHigh(sm[fs]) : -1;
    if (sfh >= 0) {
      var sfRanks = sfh === 3 ? [12, 0, 1, 2, 3] : [sfh, sfh - 1, sfh - 2, sfh - 3, sfh - 4];
      return { cat: sfh === 12 ? 9 : 8, tie: [sfh], five: takeRanks(cards, sfRanks, fs) };
    }

    var quad = -1, trips = [], pairs = [];
    for (var r2 = 12; r2 >= 0; r2--) {
      if (rc[r2] === 4) quad = r2;
      else if (rc[r2] === 3) trips.push(r2);
      else if (rc[r2] === 2) pairs.push(r2);
    }

    if (quad >= 0) {
      var kick = -1;
      for (var r3 = 12; r3 >= 0; r3--) if (r3 !== quad && rc[r3] >= 1) { kick = r3; break; }
      return { cat: 7, tie: [quad, kick], five: takeRanks(cards, [quad, quad, quad, quad, kick], -1) };
    }

    if (trips.length && (trips.length >= 2 || pairs.length)) {
      var t0 = trips[0], pr = trips.length >= 2 ? trips[1] : pairs[0];
      return { cat: 6, tie: [t0, pr], five: takeRanks(cards, [t0, t0, t0, pr, pr], -1) };
    }

    if (fs >= 0) {
      var fr = [];
      for (var r4 = 12; r4 >= 0; r4--) if ((sm[fs] >>> r4) & 1) fr.push(r4);
      fr = fr.slice(0, 5);
      return { cat: 5, tie: fr, five: takeRanks(cards, fr, fs) };
    }

    var sh = straightHigh(pres);
    if (sh >= 0) {
      var sRanks = sh === 3 ? [12, 0, 1, 2, 3] : [sh, sh - 1, sh - 2, sh - 3, sh - 4];
      return { cat: 4, tie: [sh], five: takeRanks(cards, sRanks, -1) };
    }

    if (trips.length) {
      var k = [];
      for (var r5 = 12; r5 >= 0 && k.length < 2; r5--) if (r5 !== trips[0] && rc[r5]) k.push(r5);
      return { cat: 3, tie: [trips[0]].concat(k), five: takeRanks(cards, [trips[0], trips[0], trips[0], k[0], k[1]], -1) };
    }

    if (pairs.length >= 2) {
      var kk = -1;
      for (var r6 = 12; r6 >= 0; r6--) if (r6 !== pairs[0] && r6 !== pairs[1] && rc[r6]) { kk = r6; break; }
      return { cat: 2, tie: [pairs[0], pairs[1], kk], five: takeRanks(cards, [pairs[0], pairs[0], pairs[1], pairs[1], kk], -1) };
    }

    if (pairs.length === 1) {
      var k3 = [];
      for (var r7 = 12; r7 >= 0 && k3.length < 3; r7--) if (r7 !== pairs[0] && rc[r7]) k3.push(r7);
      return { cat: 1, tie: [pairs[0]].concat(k3), five: takeRanks(cards, [pairs[0], pairs[0], k3[0], k3[1], k3[2]], -1) };
    }

    var hc = [];
    for (var r8 = 12; r8 >= 0 && hc.length < 5; r8--) if (rc[r8]) hc.push(r8);
    return { cat: 0, tie: hc, five: takeRanks(cards, hc, -1) };
  }

  /* a > b → 正数；平 → 0 */
  function cmp(a, b) {
    if (a.cat !== b.cat) return a.cat - b.cat;
    var la = a.tie, lb = b.tie;
    for (var i = 0; i < la.length && i < lb.length; i++) {
      if (la[i] !== lb[i]) return la[i] - lb[i];
    }
    return la.length - lb.length;
  }

  /* 奥马哈（4 张 / 5 张底牌）：底牌里恰好取 2 张 + 公共牌里取 3 张，全部组合取最佳
   * board 可为3/4/5张（翻牌圈/转牌圈即可估算） */
  function classifyOmaha(hole, board) {
    var best = null;
    var m = hole.length, n = board.length;
    for (var a = 0; a < m - 1; a++) {
      for (var b = a + 1; b < m; b++) {
        for (var i = 0; i < n - 2; i++) {
          for (var j = i + 1; j < n - 1; j++) {
            for (var k = j + 1; k < n; k++) {
              var ev = classify([hole[a], hole[b], board[i], board[j], board[k]]);
              if (!best || cmp(ev, best) > 0) best = ev;
            }
          }
        }
      }
    }
    return best || { cat: 0, tie: [12, 11, 9, 7, 4], five: [] };
  }

  function describe(ev) {
    var t = ev.tie;
    switch (ev.cat) {
      case 9: return '皇家同花顺';
      case 8: return rankLabel(t[0]) + ' 高同花顺';
      case 7: return '四条 ' + rankLabel(t[0]);
      case 6: return '葫芦 ' + rankLabel(t[0]) + ' 带 ' + rankLabel(t[1]);
      case 5: return rankLabel(t[0]) + ' 高同花';
      case 4: return rankLabel(t[0]) + ' 高顺子';
      case 3: return '三条 ' + rankLabel(t[0]);
      case 2: return rankLabel(t[0]) + ' 和 ' + rankLabel(t[1]) + ' 两对';
      case 1: return '一对 ' + rankLabel(t[0]);
      default: return rankLabel(t[0]) + ' 高牌';
    }
  }

  /* 胜率估算（蒙特卡洛）
   * hero: 底牌(2张=德州/4张=奥马哈) board: [0..5张] oppCount: 对手数
   * iters: 模拟次数 holeSize: 底牌张数(默认2) 返回 { win, tie, lose } */
  function equity(hero, board, oppCount, iters, holeSize) {
    holeSize = holeSize || hero.length || 2;
    var omaha = holeSize >= 4;
    var dead = hero.concat(board);
    var deck = [];
    for (var c = 0; c < 52; c++) if (dead.indexOf(c) < 0) deck.push(c);
    var need = oppCount * holeSize + (5 - board.length);
    var win = 0, tie = 0;
    var fullBoard = board.length === 5;
    var boardOff = oppCount * holeSize;
    for (var it = 0; it < iters; it++) {
      var d = deck.slice();
      for (var i = 0; i < need; i++) {
        var j = i + ((Math.random() * (d.length - i)) | 0);
        var t = d[i]; d[i] = d[j]; d[j] = t;
      }
      var boardNow = fullBoard ? board : board.concat(d.slice(boardOff, boardOff + (5 - board.length)));
      var heroEv = omaha ? classifyOmaha(hero, boardNow) : classify(hero.concat(boardNow));
      var beaten = false, beatenBy = false;
      for (var o = 0; o < oppCount; o++) {
        var oh = d.slice(o * holeSize, (o + 1) * holeSize);
        var oe = omaha ? classifyOmaha(oh, boardNow) : classify(oh.concat(boardNow));
        var r = cmp(heroEv, oe);
        if (r > 0) beaten = true;
        else if (r < 0) beatenBy = true;
      }
      if (beatenBy) { /* 输 */ }
      else if (beaten) win++;
      else tie++;
    }
    var n = iters || 1;
    return { win: win / n, tie: tie / n, lose: 1 - (win + tie) / n };
  }

  return {
    RANKS: RANKS, SYMS: SYMS, NAMES: NAMES, PROBS: PROBS, PROBS_OMAHA: PROBS_OMAHA, PROBS_OMAHA5: PROBS_OMAHA5,
    rank: rank, suit: suit, label: label, rankLabel: rankLabel, isRed: isRed,
    freshDeck: freshDeck, shuffle: shuffle,
    classify: classify, classifyOmaha: classifyOmaha, cmp: cmp, describe: describe, equity: equity
  };
})();
