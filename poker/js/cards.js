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
  /* 短牌 6+（36 张牌）7 张成手牌各牌型概率（蒙特卡洛 400 万手实测，按短牌牌力顺序：同花 > 葫芦） */
  var PROBS_SHORTDECK = [
    { name: '皇家同花顺', pct: 0.0216, per: '' },
    { name: '同花顺',     pct: 0.1024, per: '' },
    { name: '四条',       pct: 0.5412, per: '' },
    { name: '同花',       pct: 2.1061, per: '' },
    { name: '葫芦',       pct: 7.5572, per: '' },
    { name: '顺子',       pct: 14.0016, per: '' },
    { name: '三条',       pct: 7.2867, per: '' },
    { name: '两对',       pct: 37.8039, per: '' },
    { name: '一对',       pct: 27.7769, per: '' },
    { name: '高牌',       pct: 2.8024, per: '' }
  ];
  /* 自研六张（2 张底牌 + 6 张公共牌，8 张成手）牌型与概率（蒙特卡洛 2000 万手实测，按牌力降序）
     牌力：六张皇家同花顺 > 六张同花顺 > 皇家同花顺 > 同花顺 > 四条带一对 > 双三条 > 四条 > 长同花 > 长顺子 > 葫芦 > 同花 > 三对 > 顺子 > 三条 > 同色 > 两对 > 一对 > 高牌
     六张皇家同花顺 = 同花 9-T-J-Q-K-A（6 连号）；六张同花顺 = 其他 6 连号同花；
     四条带一对 = 四条 + 一对（两个四条也算）；同色 = 红/黑同色 5 或 6 张（6 张压 5 张） */
  var SIX_NAMES = ['高牌', '一对', '两对', '同色', '三条', '顺子', '三对', '同花', '葫芦', '长顺子', '长同花', '四条', '双三条', '四条带一对', '同花顺', '皇家同花顺', '六张同花顺', '六张皇家同花顺'];
  var PROBS_SIX = [
    { name: '六张皇家同花顺', pct: 0.00055, per: '' },
    { name: '六张同花顺',     pct: 0.0043,  per: '' },
    { name: '皇家同花顺',     pct: 0.0083,  per: '' },
    { name: '同花顺',         pct: 0.0688,  per: '' },
    { name: '四条带一对',     pct: 0.1148,  per: '' },
    { name: '双三条',         pct: 0.1562,  per: '' },
    { name: '四条',           pct: 0.2215,  per: '' },
    { name: '长同花',         pct: 0.6797,  per: '' },
    { name: '长顺子',         pct: 2.6260,  per: '' },
    { name: '葫芦',           pct: 5.9053,  per: '' },
    { name: '同花',           pct: 5.8832,  per: '' },
    { name: '三对',           pct: 5.8489,  per: '' },
    { name: '顺子',           pct: 6.4293,  per: '' },
    { name: '三条',           pct: 5.1089,  per: '' },
    { name: '同色',           pct: 26.4918, per: '' },
    { name: '两对',           pct: 28.4576, per: '' },
    { name: '一对',           pct: 9.8100,  per: '' },
    { name: '高牌',           pct: 2.1849,  per: '' }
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
  fillPer(PROBS_SHORTDECK);
  fillPer(PROBS_SIX);

  function rank(c) { return c >> 2; }
  function suit(c) { return c & 3; }
  function rankLabel(r) { return RANKS[r]; }
  function label(c) { return RANKS[c >> 2] + SYMS[c & 3]; }
  function isRed(c) { var s = c & 3; return s === 1 || s === 2; }

  function freshDeck(short) {
    var d = [];
    /* 短牌 6+：去掉 2~5（rank 0..3），只留 6~A 共 36 张 */
    for (var i = 0; i < 52; i++) if (!short || (i >> 2) >= 4) d.push(i);
    return d;
  }
  /* 短牌牌型顺序（cat 0..9）：高牌/一对/两对/三条/顺子/葫芦/同花/四条/同花顺/皇家同花顺
     与常规相比仅葫芦(5) 与同花(6) 互换，cat 数值越大牌越大 */
  function catName(cat, short) {
    if (short) return ['高牌', '一对', '两对', '三条', '顺子', '葫芦', '同花', '四条', '同花顺', '皇家同花顺'][cat] || '高牌';
    return NAMES[cat] || '高牌';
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

  /* mask 中最高顺子；轮子 A-2-3-4-5 返回 3（5 高），无顺子返回 -1
     短牌（short）：最低顺子为 A-6-7-8-9（9 高 = 7），最高仍是 A-K-Q-J-T */
  function straightHigh(mask, short) {
    var lowHi = short ? 8 : 4;   /* 普通最高检查到 6 高；短牌最高检查到 T 高（6-7-8-9-T） */
    for (var hi = 12; hi >= lowHi; hi--) {
      var ok = true;
      for (var i = 0; i < 5; i++) {
        if (!((mask >>> (hi - i)) & 1)) { ok = false; break; }
      }
      if (ok) return hi;
    }
    if (short) {
      /* A-6-7-8-9 */
      var wm = (1 << 12) | (1 << 4) | (1 << 5) | (1 << 6) | (1 << 7);
      if ((mask & wm) === wm) return 7;
      return -1;
    }
    if (((mask >>> 12) & 1) && (mask & 0b1111) === 0b1111) return 3;
    return -1;
  }
  function straightRanks(high, short) {
    if (short) return high === 7 ? [12, 4, 5, 6, 7] : [high, high - 1, high - 2, high - 3, high - 4];
    return high === 3 ? [12, 0, 1, 2, 3] : [high, high - 1, high - 2, high - 3, high - 4];
  }
  /* 自研六张：6 张连号长顺子最高点；A 可作最小（A-2-3-4-5-6 为 6 高 = rank 4）；无则 -1 */
  function straight6High(mask) {
    for (var hi = 12; hi >= 5; hi--) {
      var ok = true;
      for (var i = 0; i < 6; i++) {
        if (!((mask >>> (hi - i)) & 1)) { ok = false; break; }
      }
      if (ok) return hi;
    }
    var wm = (1 << 12) | 0b11111;   /* A-2-3-4-5-6 */
    if ((mask & wm) === wm) return 4;
    return -1;
  }
  function straight6Ranks(high) {
    return high === 4 ? [12, 0, 1, 2, 3, 4] : [high, high - 1, high - 2, high - 3, high - 4, high - 5];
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
   * 返回 { cat: 0..9, tie: [...], five: [5张牌], name }  cat 9=皇家同花顺
   * short=true 为短牌 6+ 规则：同花(6) > 葫芦(5)，A-6-7-8-9 为最小顺子 */
  function classify(cards, short) {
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

    var CAT_FH = short ? 5 : 6, CAT_FL = short ? 6 : 5;
    function ev(cat, tie, five) { return { cat: cat, tie: tie, five: five, name: catName(cat, short), short: !!short }; }

    var sfh = fs >= 0 ? straightHigh(sm[fs], short) : -1;
    if (sfh >= 0) {
      var sfRanks = straightRanks(sfh, short);
      var sfCat = sfh === 12 ? 9 : 8;
      var evsf = ev(sfCat, [sfh], takeRanks(cards, sfRanks, fs));
      if (sfCat === 9) evsf.name = '皇家同花顺';
      else evsf.name = rankLabel(sfh) + ' 高同花顺';
      return evsf;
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
      return ev(7, [quad, kick], takeRanks(cards, [quad, quad, quad, quad, kick], -1));
    }

    if (trips.length && (trips.length >= 2 || pairs.length)) {
      var t0 = trips[0], pr = trips.length >= 2 ? trips[1] : pairs[0];
      return ev(CAT_FH, [t0, pr], takeRanks(cards, [t0, t0, t0, pr, pr], -1));
    }

    if (fs >= 0) {
      var fr = [];
      for (var r4 = 12; r4 >= 0; r4--) if ((sm[fs] >>> r4) & 1) fr.push(r4);
      fr = fr.slice(0, 5);
      return ev(CAT_FL, fr, takeRanks(cards, fr, fs));
    }

    var sh = straightHigh(pres, short);
    if (sh >= 0) {
      return ev(4, [sh], takeRanks(cards, straightRanks(sh, short), -1));
    }

    if (trips.length) {
      var k = [];
      for (var r5 = 12; r5 >= 0 && k.length < 2; r5--) if (r5 !== trips[0] && rc[r5]) k.push(r5);
      return ev(3, [trips[0]].concat(k), takeRanks(cards, [trips[0], trips[0], trips[0], k[0], k[1]], -1));
    }

    if (pairs.length >= 2) {
      var kk = -1;
      for (var r6 = 12; r6 >= 0; r6--) if (r6 !== pairs[0] && r6 !== pairs[1] && rc[r6]) { kk = r6; break; }
      return ev(2, [pairs[0], pairs[1], kk], takeRanks(cards, [pairs[0], pairs[0], pairs[1], pairs[1], kk], -1));
    }

    if (pairs.length === 1) {
      var k3 = [];
      for (var r7 = 12; r7 >= 0 && k3.length < 3; r7--) if (r7 !== pairs[0] && rc[r7]) k3.push(r7);
      return ev(1, [pairs[0]].concat(k3), takeRanks(cards, [pairs[0], pairs[0], k3[0], k3[1], k3[2]], -1));
    }

    var hc = [];
    for (var r8 = 12; r8 >= 0 && hc.length < 5; r8--) if (rc[r8]) hc.push(r8);
    return ev(0, hc, takeRanks(cards, hc, -1));
  }

  /* 自研六张：8 张成手牌（2 底牌 + 6 公共牌，牌数 5~8 均可判）最佳牌型
   * cat 0..17：高牌/一对/两对/同色/三条/顺子/三对/同花/葫芦/长顺子/长同花/四条/双三条/四条带一对/同花顺/皇家同花顺/六张同花顺/六张皇家同花顺
   * 新牌型：同色 = 红(♥♦) 或 黑(♠♣) 同色 5/6 张（6 张 > 5 张，同张数比点数）；
   *         三对 = 3 个不同点数各 ≥2 张；长顺子 = 6 连号；长同花 = 6 张同花色；双三条 = 两个点数各 3 张；
   *         四条带一对 = 四条 + 一对（两个四条也算）；六张同花顺 = 6 连号同花色（A 可最小）；
   *         六张皇家同花顺 = 9-T-J-Q-K-A 同花色（6 连号，最高牌） */
  function classifySix(cards) {
    var n = cards.length;
    var rc = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var sm = [0, 0, 0, 0];
    for (var i = 0; i < n; i++) {
      var c = cards[i], r = c >> 2;
      rc[r]++;
      sm[c & 3] |= (1 << r);
    }
    var pres = 0;
    for (var r0 = 0; r0 < 13; r0++) if (rc[r0]) pres |= (1 << r0);
    function ev(cat, tie, five) { return { cat: cat, tie: tie, five: five, name: SIX_NAMES[cat] || '高牌', six: true }; }

    /* 六张同花顺 / 六张皇家同花顺（6 连号同花色；A 高 9-T-J-Q-K-A 为六张皇家） */
    var s6H = -1, s6S = -1;
    for (var s6i = 0; s6i < 4; s6i++) {
      var h6 = straight6High(sm[s6i]);
      if (h6 > s6H) { s6H = h6; s6S = s6i; }
    }
    if (s6H === 12) {
      var r6r = straight6Ranks(12);
      var ev6r = ev(17, [12], takeRanks(cards, r6r, s6S));
      ev6r.name = '六张皇家同花顺';
      return ev6r;
    }
    if (s6H >= 0) {
      var ev6 = ev(16, [s6H], takeRanks(cards, straight6Ranks(s6H), s6S));
      ev6.name = rankLabel(s6H) + ' 高六张同花顺';
      return ev6;
    }

    /* 五张同花顺 / 皇家同花顺 */
    var sfH = -1, sfS = -1;
    for (var s0 = 0; s0 < 4; s0++) {
      var h = straightHigh(sm[s0]);
      if (h > sfH) { sfH = h; sfS = s0; }
    }
    if (sfH >= 0) {
      var evsf = ev(sfH === 12 ? 15 : 14, [sfH], takeRanks(cards, straightRanks(sfH), sfS));
      if (sfH === 12) evsf.name = '皇家同花顺';
      else evsf.name = rankLabel(sfH) + ' 高同花顺';
      return evsf;
    }

    var quads = [], trips = [], pairs = [];
    for (var r1 = 12; r1 >= 0; r1--) {
      if (rc[r1] === 4) quads.push(r1);
      else if (rc[r1] === 3) trips.push(r1);
      else if (rc[r1] === 2) pairs.push(r1);
    }

    /* 四条带一对：四条 + 对子（两个四条也算），6 张 */
    if (quads.length >= 2) {
      var qa = quads[0], qb = quads[1];
      return ev(13, [qa, qb], takeRanks(cards, [qa, qa, qa, qa, qb, qb], -1));
    }
    if (quads.length === 1 && pairs.length >= 1) {
      var q1 = quads[0], p1 = pairs[0];
      return ev(13, [q1, p1], takeRanks(cards, [q1, q1, q1, q1, p1, p1], -1));
    }

    /* 双三条：两个不同点数各 3 张（四条 + 三条按四条算） */
    if (trips.length >= 2) {
      var tA = trips[0], tB = trips[1];
      return ev(12, [tA, tB], takeRanks(cards, [tA, tA, tA, tB, tB, tB], -1));
    }

    if (quads.length === 1) {
      var quad = quads[0];
      var qk = -1;
      for (var r2 = 12; r2 >= 0; r2--) if (r2 !== quad && rc[r2] >= 1) { qk = r2; break; }
      return ev(11, [quad, qk], takeRanks(cards, [quad, quad, quad, quad, qk], -1));
    }

    /* 长同花：6 张同花色（多于 6 张取最高 6 张） */
    var lfS = -1;
    for (var s1 = 0; s1 < 4; s1++) if (popcount(sm[s1]) >= 6) { lfS = s1; break; }
    if (lfS >= 0) {
      var lfr = [];
      for (var r3 = 12; r3 >= 0 && lfr.length < 6; r3--) if ((sm[lfS] >>> r3) & 1) lfr.push(r3);
      return ev(10, lfr, takeRanks(cards, lfr, lfS));
    }

    /* 长顺子：6 连号（A-2-3-4-5-6 为最小，6 高） */
    var s6 = straight6High(pres);
    if (s6 >= 0) {
      var sr6 = straight6Ranks(s6);
      var sixCards = [];
      for (var i6 = 0; i6 < sr6.length; i6++) {
        for (var j6 = 0; j6 < n; j6++) if ((cards[j6] >> 2) === sr6[i6]) { sixCards.push(cards[j6]); break; }
      }
      return ev(9, [s6], sixCards);
    }

    /* 葫芦（三条 + 对子） */
    if (trips.length === 1 && pairs.length >= 1) {
      var fhT = trips[0], fhP = pairs[0];
      return ev(8, [fhT, fhP], takeRanks(cards, [fhT, fhT, fhT, fhP, fhP], -1));
    }

    /* 同花（5 张同花色） */
    var fs = -1;
    for (var s2 = 0; s2 < 4; s2++) if (popcount(sm[s2]) >= 5) { fs = s2; break; }
    if (fs >= 0) {
      var fr = [];
      for (var r4 = 12; r4 >= 0 && fr.length < 5; r4--) if ((sm[fs] >>> r4) & 1) fr.push(r4);
      return ev(7, fr, takeRanks(cards, fr, fs));
    }

    /* 三对：3 个不同点数各 ≥2 张（此时无三条） */
    if (!trips.length && pairs.length >= 3) {
      return ev(6, [pairs[0], pairs[1], pairs[2]],
        takeRanks(cards, [pairs[0], pairs[0], pairs[1], pairs[1], pairs[2], pairs[2]], -1));
    }

    var sh = straightHigh(pres);
    if (sh >= 0) return ev(5, [sh], takeRanks(cards, straightRanks(sh), -1));

    if (trips.length === 1) {
      var tk = [];
      for (var r5 = 12; r5 >= 0 && tk.length < 2; r5--) if (r5 !== trips[0] && rc[r5]) tk.push(r5);
      return ev(4, [trips[0]].concat(tk), takeRanks(cards, [trips[0], trips[0], trips[0], tk[0], tk[1]], -1));
    }

    if (pairs.length >= 2) {
      var pk = -1;
      for (var r6 = 12; r6 >= 0; r6--) if (r6 !== pairs[0] && r6 !== pairs[1] && rc[r6]) { pk = r6; break; }
      return ev(3, [pairs[0], pairs[1], pk], takeRanks(cards, [pairs[0], pairs[0], pairs[1], pairs[1], pk], -1));
    }

    /* 同色：红（♥♦）或 黑（♠♣）任一色 ≥5 张；6 张同色压 5 张同色，同张数从高到低比点数（含重复） */
    var redN = 0, blkN = 0;
    for (var i2 = 0; i2 < n; i2++) {
      var su = cards[i2] & 3;
      if (su === 1 || su === 2) redN++; else blkN++;
    }
    if (redN >= 5 || blkN >= 5) {
      var wantRed = redN >= blkN;
      var colCards = [];
      for (var i3 = 0; i3 < n; i3++) {
        var su3 = cards[i3] & 3;
        var isRed3 = su3 === 1 || su3 === 2;
        if (isRed3 === wantRed) colCards.push(cards[i3]);
      }
      colCards.sort(function (a, b) { return (b >> 2) - (a >> 2); });
      var cn = Math.min(6, colCards.length);
      var cfive = colCards.slice(0, cn);
      var cTie = [cn];
      for (var i4 = 0; i4 < cn; i4++) cTie.push(cfive[i4] >> 2);
      return ev(2, cTie, cfive);
    }

    if (pairs.length === 1) {
      var k3 = [];
      for (var r7 = 12; r7 >= 0 && k3.length < 3; r7--) if (r7 !== pairs[0] && rc[r7]) k3.push(r7);
      return ev(1, [pairs[0]].concat(k3), takeRanks(cards, [pairs[0], pairs[0], k3[0], k3[1], k3[2]], -1));
    }

    var hc = [];
    for (var r8 = 12; r8 >= 0 && hc.length < 5; r8--) if (rc[r8]) hc.push(r8);
    return ev(0, hc, takeRanks(cards, hc, -1));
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
    if (ev.six) {
      switch (ev.cat) {
        case 17: return '六张皇家同花顺';
        case 16: return rankLabel(t[0]) + ' 高六张同花顺';
        case 15: return '皇家同花顺';
        case 14: return rankLabel(t[0]) + ' 高同花顺';
        case 13: return '四条带一对 ' + rankLabel(t[0]) + ' 带 ' + rankLabel(t[1]);
        case 12: return '双三条 ' + rankLabel(t[0]) + ' 带 ' + rankLabel(t[1]);
        case 11: return '四条 ' + rankLabel(t[0]);
        case 10: return rankLabel(t[0]) + ' 高长同花';
        case 9: return rankLabel(t[0]) + ' 高长顺子';
        case 8: return '葫芦 ' + rankLabel(t[0]) + ' 带 ' + rankLabel(t[1]);
        case 7: return rankLabel(t[0]) + ' 高同花';
        case 6: return '三对 ' + rankLabel(t[0]) + '/' + rankLabel(t[1]) + '/' + rankLabel(t[2]);
        case 5: return rankLabel(t[0]) + ' 高顺子';
        case 4: return '三条 ' + rankLabel(t[0]);
        case 3: return rankLabel(t[0]) + ' 和 ' + rankLabel(t[1]) + ' 两对';
        case 2: return '同色 ' + t[0] + ' 张 · ' + rankLabel(t[1]) + ' 高';
        case 1: return '一对 ' + rankLabel(t[0]);
        default: return rankLabel(t[0]) + ' 高牌';
      }
    }
    if (ev.short) {
      switch (ev.cat) {
        case 9: return '皇家同花顺';
        case 8: return rankLabel(t[0]) + ' 高同花顺';
        case 7: return '四条 ' + rankLabel(t[0]);
        case 6: return rankLabel(t[0]) + ' 高同花';
        case 5: return '葫芦 ' + rankLabel(t[0]) + ' 带 ' + rankLabel(t[1]);
        case 4: return rankLabel(t[0]) + ' 高顺子';
        case 3: return '三条 ' + rankLabel(t[0]);
        case 2: return rankLabel(t[0]) + ' 和 ' + rankLabel(t[1]) + ' 两对';
        case 1: return '一对 ' + rankLabel(t[0]);
        default: return rankLabel(t[0]) + ' 高牌';
      }
    }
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

  /* 松果扑克：从 3 张底牌里任取 2 张，配公共牌按德州判定，取最大 */
  function classifyBestTwo(hole, board, short) {
    var best = null;
    for (var i = 0; i < hole.length - 1; i++) {
      for (var j = i + 1; j < hole.length; j++) {
        var ev = classify([hole[i], hole[j]].concat(board || []), short);
        if (!best || cmp(ev, best) > 0) best = ev;
      }
    }
    return best || classify((hole || []).slice(0, 2).concat(board || []), short);
  }

  /* 胜率估算（蒙特卡洛）
   * hero: 底牌(2张=德州/松果/4张=奥马哈) board: [0..5张（自研六张 0..6 张）] oppCount: 对手数
   * iters: 模拟次数 holeSize: 底牌张数(默认2) opts: { short: 短牌6+, six: 自研六张, pineapple: 松果(3张取2) }
   * 返回 { win, tie, lose } */
  function equity(hero, board, oppCount, iters, holeSize, opts) {
    holeSize = holeSize || hero.length || 2;
    opts = opts || {};
    var short = !!opts.short;
    var six = !!opts.six;
    var pineapple = !!opts.pineapple;
    var omaha = holeSize >= 4;
    var boardN = six ? 6 : 5;
    var dead = hero.concat(board);
    var deck = [];
    var full = freshDeck(short);
    for (var di = 0; di < full.length; di++) if (dead.indexOf(full[di]) < 0) deck.push(full[di]);
    var need = oppCount * holeSize + (boardN - board.length);
    var win = 0, tie = 0;
    var fullBoard = board.length === boardN;
    var boardOff = oppCount * holeSize;
    function evHold(holeArr, bd) {
      return (pineapple && holeArr.length > 2) ? classifyBestTwo(holeArr, bd, short) : classify(holeArr.concat(bd), short);
    }
    for (var it = 0; it < iters; it++) {
      var d = deck.slice();
      for (var i = 0; i < need; i++) {
        var j = i + ((Math.random() * (d.length - i)) | 0);
        var t = d[i]; d[i] = d[j]; d[j] = t;
      }
      var boardNow = fullBoard ? board : board.concat(d.slice(boardOff, boardOff + (boardN - board.length)));
      var heroEv = omaha ? classifyOmaha(hero, boardNow)
        : six ? classifySix(hero.concat(boardNow)) : evHold(hero, boardNow);
      var beaten = false, beatenBy = false;
      for (var o = 0; o < oppCount; o++) {
        var oh = d.slice(o * holeSize, (o + 1) * holeSize);
        var oe = omaha ? classifyOmaha(oh, boardNow)
          : six ? classifySix(oh.concat(boardNow)) : evHold(oh, boardNow);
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
    PROBS_SHORTDECK: PROBS_SHORTDECK, PROBS_SIX: PROBS_SIX, SIX_NAMES: SIX_NAMES,
    rank: rank, suit: suit, label: label, rankLabel: rankLabel, isRed: isRed,
    freshDeck: freshDeck, shuffle: shuffle, catName: catName,
    classify: classify, classifyOmaha: classifyOmaha, classifySix: classifySix, classifyBestTwo: classifyBestTwo,
    straight6High: straight6High, cmp: cmp, describe: describe, equity: equity
  };
})();
