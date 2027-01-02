/* ============ 斗地主 · AI（叫地主评估 / 出牌搜索 / 同屏提示） ============
   依赖 Engine（analyze / beats / isWild）。对外：chooseBid(G, seat) / choosePlay(G, seat) / hint(G, seat)
*/
var AI = (function () {
  'use strict';
  var E = typeof Engine !== 'undefined' ? Engine : (typeof window !== 'undefined' ? window.Engine : null);

  /* ---------- 手牌结构 ---------- */
  function handInfo(G, cards) {
    var st = { cnt: {}, byRank: {}, wilds: [] }, r;
    for (r = 3; r <= 17; r++) { st.cnt[r] = 0; st.byRank[r] = []; }
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      if (E.isWild(G, c)) st.wilds.push(c);
      else { st.cnt[c.r]++; st.byRank[c.r].push(c); }
    }
    return st;
  }
  function cloneSt(st) {
    var o = { cnt: {}, byRank: {}, wilds: st.wilds.slice() };
    for (var r = 3; r <= 17; r++) { o.cnt[r] = st.cnt[r]; o.byRank[r] = st.byRank[r].slice(); }
    return o;
  }
  function removeCards(G, st, cards) {
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      if (E.isWild(G, c)) {
        var ix = st.wilds.indexOf(c); if (ix >= 0) st.wilds.splice(ix, 1);
      } else {
        st.cnt[c.r]--;
        var a = st.byRank[c.r], j = a.indexOf(c); if (j >= 0) a.splice(j, 1);
      }
    }
  }

  /* ---------- 取牌：优先用真牌，不够才用万能牌（万能牌只能当 3..15） ---------- */
  function takeRank(st, r, k) {
    var have = st.cnt[r] || 0;
    var n = Math.min(have, k), need = k - n;
    if (r > 15 && need > 0) return null;
    if (need > st.wilds.length) return null;
    var cards = n > 0 ? st.byRank[r].splice(0, n) : [];
    st.cnt[r] = have - n;
    if (need > 0) cards = cards.concat(st.wilds.splice(0, need));
    return { cards: cards, wild: need };
  }
  /* 取 k 张散牌（三带一 / 飞机带单的翅膀）：优先拆小牌、单张，少拆对子 / 三张 / 炸弹 */
  function takeKickers(st, k, forbid) {
    var fb = {}, i;
    (forbid || []).forEach(function (r) { fb[r] = 1; });
    var cards = [], cnt = {};
    for (i = 3; i <= 17; i++) cnt[i] = st.cnt[i];
    while (cards.length < k) {
      var best = -1, bestScore = 1e9;
      for (i = 3; i <= 17; i++) {
        if (fb[i] || cnt[i] <= 0) continue;
        var sc = i + (cnt[i] === 4 ? 1000 : cnt[i] === 3 ? 300 : cnt[i] === 2 ? 40 : 0);
        if (sc < bestScore) { bestScore = sc; best = i; }
      }
      if (best < 0) break;
      cnt[best]--;
      st.cnt[best]--;
      cards.push(st.byRank[best].shift());
    }
    var need = k - cards.length;
    if (need > 0) {
      if (need > st.wilds.length) return null;
      for (i = 0; i < need; i++) cards.push(st.wilds.shift());
    }
    return cards;
  }
  /* 取一个对子（可拆牌 / 用万能牌凑） */
  function takeOnePair(st, forbid) {
    var fb = {}, i, r, t;
    (forbid || []).forEach(function (x) { fb[x] = 1; });
    for (r = 3; r <= 15; r++) if (!fb[r] && st.cnt[r] === 2) { t = takeRank(st, r, 2); return { cards: t.cards, rank: r }; }
    if (st.wilds.length >= 1) {
      for (r = 3; r <= 15; r++) if (!fb[r] && st.cnt[r] === 1) { t = takeRank(st, r, 2); if (t) return { cards: t.cards, rank: r }; }
    }
    for (r = 3; r <= 15; r++) if (!fb[r] && st.cnt[r] === 3) { t = takeRank(st, r, 2); if (t) return { cards: t.cards, rank: r }; }
    if (st.wilds.length >= 2) {
      for (r = 3; r <= 15; r++) if (!fb[r]) { t = takeRank(st, r, 2); if (t) return { cards: t.cards, rank: r }; }
    }
    return null;
  }

  /* ---------- 按牌型规格取牌 ---------- */
  function build(st, type, len, main) {
    var i, r, core, k, start, cards = [], t, pr;
    switch (type) {
      case 'single': t = takeRank(st, main, 1); return t ? t.cards : null;
      case 'pair': if (main > 17) return null; t = takeRank(st, main, 2); return t ? t.cards : null;
      case 'triple': if (main > 15) return null; t = takeRank(st, main, 3); return t ? t.cards : null;
      case 'triple1':
        if (main > 15) return null;
        core = takeRank(st, main, 3); if (!core) return null;
        k = takeKickers(st, 1, [main]); if (!k) return null;
        return core.cards.concat(k);
      case 'triple2':
        if (main > 15) return null;
        core = takeRank(st, main, 3); if (!core) return null;
        pr = takeOnePair(st, [main]); if (!pr) return null;
        return core.cards.concat(pr.cards);
      case 'straight':
        start = main - len + 1;
        for (i = 0; i < len; i++) { t = takeRank(st, start + i, 1); if (!t) return null; cards = cards.concat(t.cards); }
        return cards;
      case 'pairstraight':
        start = main - len + 1;
        for (i = 0; i < len; i++) { t = takeRank(st, start + i, 2); if (!t) return null; cards = cards.concat(t.cards); }
        return cards;
      case 'plane':
        start = main - len + 1;
        for (i = 0; i < len; i++) { t = takeRank(st, start + i, 3); if (!t) return null; cards = cards.concat(t.cards); }
        return cards;
      case 'plane1':
        start = main - len + 1;
        for (i = 0; i < len; i++) { t = takeRank(st, start + i, 3); if (!t) return null; cards = cards.concat(t.cards); }
        var fb1 = [];
        for (i = 0; i < len; i++) fb1.push(start + i);
        k = takeKickers(st, len, fb1); if (!k) return null;
        return cards.concat(k);
      case 'plane2':
        start = main - len + 1;
        for (i = 0; i < len; i++) { t = takeRank(st, start + i, 3); if (!t) return null; cards = cards.concat(t.cards); }
        var fb2 = [];
        for (i = 0; i < len; i++) fb2.push(start + i);
        for (i = 0; i < len; i++) {
          pr = takeOnePair(st, fb2); if (!pr) return null;
          fb2.push(pr.rank); cards = cards.concat(pr.cards);
        }
        return cards;
      case 'four2':
        if (main > 15) return null;
        core = takeRank(st, main, 4); if (!core) return null;
        k = takeKickers(st, 2, [main]); if (!k) return null;
        return core.cards.concat(k);
      case 'four22':
        if (main > 15) return null;
        core = takeRank(st, main, 4); if (!core) return null;
        var fb4 = [main];
        for (i = 0; i < 2; i++) {
          pr = takeOnePair(st, fb4); if (!pr) return null;
          fb4.push(pr.rank); cards = cards.concat(pr.cards);
        }
        return core.cards.concat(cards);
      case 'bomb':
        if (main > 15) return null;
        core = takeRank(st, main, len || 4); return core ? core.cards : null;
      case 'rocket':
        if (st.cnt[16] >= 1 && st.cnt[17] >= 1) {
          var a = takeRank(st, 16, 1), b = takeRank(st, 17, 1);
          return a.cards.concat(b.cards);
        }
        /* 超级万能牌可以当大王 / 小王用：万能牌 + 单张王 = 王炸 */
        if (st.wilds.length >= 1 && (st.cnt[16] >= 1 || st.cnt[17] >= 1)) {
          var rk = st.cnt[16] >= 1 ? 16 : 17;
          var a2 = takeRank(st, rk, 1), w0 = st.wilds.splice(0, 1);
          return a2.cards.concat(w0);
        }
        return null;
      case 'rechao':
        if (st.wilds.length < 1) return null;
        if (st.cnt[16] >= 1 && st.cnt[17] >= 1) {
          var ra = takeRank(st, 16, 1), rb = takeRank(st, 17, 1), w1 = st.wilds.splice(0, 1);
          return ra.cards.concat(rb.cards, w1);
        }
        for (r = 3; r <= 15; r++) if (st.cnt[r] >= 4) {
          var q = takeRank(st, r, 4), w2 = st.wilds.splice(0, 1);
          return q.cards.concat(w2);
        }
        return null;
    }
    return null;
  }

  /* 用引擎再校验一遍，并挑出能压过 prev 的解读 */
  function nicePick(G, cards, prev) {
    if (!cards || !cards.length) return null;
    var its = E.analyze(G, cards);
    if (!its.length) return null;
    var ok = its.filter(function (it) { return E.beats(it, prev); });
    if (!ok.length) return null;
    ok.sort(function (a, b) { return (a.tier - b.tier) || (b.main - a.main); });
    return { cards: cards, interp: ok[0] };
  }

  /* ---------- 生成所有可出牌 ---------- */
  function genMoves(G, seat, prev) {
    var base = handInfo(G, G.hands[seat]);
    var out = [], seen = {};
    function keyOf(cards) {
      return cards.map(function (c) { return c.id; }).sort(function (a, b) { return a - b; }).join(',');
    }
    function attemptCards(cards) {
      if (!cards || !cards.length) return;
      var key = keyOf(cards);
      if (seen[key]) return; seen[key] = 1;
      var m = nicePick(G, cards, prev);
      if (m) out.push(m);
    }
    function attempt(type, len, main) {
      var st = cloneSt(base);
      var cards = build(st, type, len, main);
      if (cards) attemptCards(cards);
    }
    var r, len, main;
    var onlyType = prev ? (prev.tier === 0 ? prev.type : '__bomb__') : null;
    var minMain = (prev && prev.tier === 0) ? prev.main + 1 : 0;

    if (!onlyType) {
      /* 首出：生成所有普通牌型 */
      for (r = 3; r <= 17; r++) if (base.cnt[r] > 0) attempt('single', 1, r);
      if (base.wilds.length) attemptCards([base.wilds[0]]);        /* 万能牌单出（按自身牌面） */
      for (r = 3; r <= 15; r++) {
        var avail = base.cnt[r] + base.wilds.length;
        if (avail >= 2) attempt('pair', 2, r);
        if (avail >= 3) { attempt('triple', 3, r); attempt('triple1', 4, r); attempt('triple2', 5, r); }
        if (avail >= 4) { attempt('four2', 4, r); attempt('four22', 4, r); }
      }
      /* 两张同点王也可以作为对子（4 人两副牌时双小王 / 双大王） */
      if (base.cnt[16] >= 2) attempt('pair', 2, 16);
      if (base.cnt[17] >= 2) attempt('pair', 2, 17);
      for (len = 5; len <= 12; len++) for (main = len + 2; main <= 14; main++) attempt('straight', len, main);
      for (len = 3; len <= 10; len++) for (main = len + 2; main <= 14; main++) attempt('pairstraight', len, main);
      for (len = 2; len <= 6; len++) for (main = len + 2; main <= 14; main++) attempt('plane', len, main);
      for (len = 2; len <= 5; len++) for (main = len + 2; main <= 14; main++) attempt('plane1', len, main);
      for (len = 2; len <= 4; len++) for (main = len + 2; main <= 14; main++) attempt('plane2', len, main);
    } else if (onlyType !== '__bomb__') {
      switch (onlyType) {
        case 'single':
          for (main = minMain; main <= 17; main++) if (base.cnt[main] > 0) attempt('single', 1, main);
          if (base.wilds.length) attemptCards([base.wilds[0]]);    /* 按自身牌面算，nicePick 会判断能否压过 */
          break;
        case 'pair': for (main = minMain; main <= 17; main++) attempt('pair', 2, main); break;
        case 'triple': for (main = minMain; main <= 15; main++) attempt('triple', 3, main); break;
        case 'triple1': for (main = minMain; main <= 15; main++) attempt('triple1', 4, main); break;
        case 'triple2': for (main = minMain; main <= 15; main++) attempt('triple2', 5, main); break;
        case 'straight': for (main = minMain; main <= 14; main++) attempt('straight', prev.len, main); break;
        case 'pairstraight': for (main = minMain; main <= 14; main++) attempt('pairstraight', prev.len, main); break;
        case 'plane': for (main = minMain; main <= 14; main++) attempt('plane', prev.len, main); break;
        case 'plane1': for (main = minMain; main <= 14; main++) attempt('plane1', prev.len, main); break;
        case 'plane2': for (main = minMain; main <= 14; main++) attempt('plane2', prev.len, main); break;
        case 'four2': for (main = minMain; main <= 15; main++) attempt('four2', 4, main); break;
        case 'four22': for (main = minMain; main <= 15; main++) attempt('four22', 4, main); break;
      }
    }
    /* 炸弹家族：首出可选，跟牌时用来压普通牌或更大的炸弹 */
    var maxBombLen = G.count === 4 ? 8 : 4;
    for (r = 3; r <= 15; r++) {
      var bavail = base.cnt[r] + base.wilds.length;
      for (len = 4; len <= maxBombLen; len++) if (bavail >= len) attempt('bomb', len, r);
    }
    if (G.count === 4) {
      for (len = 4; len <= Math.min(8, base.wilds.length); len++) attemptCards(base.wilds.slice(0, len));
    } else if (base.wilds.length >= 4) attemptCards(base.wilds.slice(0, 4));
    if (G.count === 4) {
      /* 双王 / 三王 / 四王炸候选，交给引擎按开关与牌力过滤 */
      var j16 = base.cnt[16] || 0, j17 = base.cnt[17] || 0;
      if (j16 >= 2) attemptCards(base.byRank[16].slice(0, 2));
      if (j16 >= 1 && j17 >= 1) attemptCards([base.byRank[16][0], base.byRank[17][0]]);
      if (j17 >= 2) attemptCards(base.byRank[17].slice(0, 2));
      if (j16 >= 2 && j17 >= 1) attemptCards(base.byRank[16].slice(0, 2).concat([base.byRank[17][0]]));
      if (j16 >= 1 && j17 >= 2) attemptCards([base.byRank[16][0]].concat(base.byRank[17].slice(0, 2)));
      if (j16 >= 2 && j17 >= 2) attemptCards(base.byRank[16].slice(0, 2).concat(base.byRank[17].slice(0, 2)));
      /* 四人听用 · 超级万能牌：固定当作大王，和真王一起组成双王 / 三王 / 天王炸 */
      var sup = null;
      if (G.tingType === 'super') {
        for (var si = 0; si < base.wilds.length; si++) if (base.wilds[si].ting && base.wilds[si].sup) { sup = base.wilds[si]; break; }
      }
      if (sup) {
        if (j16 >= 1) attemptCards([sup, base.byRank[16][0]]);
        if (j17 >= 1) attemptCards([sup, base.byRank[17][0]]);
        if (j16 >= 2) attemptCards([sup].concat(base.byRank[16].slice(0, 2)));
        if (j16 >= 1 && j17 >= 1) attemptCards([sup, base.byRank[16][0], base.byRank[17][0]]);
        if (j17 >= 2) attemptCards([sup].concat(base.byRank[17].slice(0, 2)));
        if (j16 >= 2 && j17 >= 1) attemptCards([sup].concat(base.byRank[16].slice(0, 2), [base.byRank[17][0]]));
        if (j16 >= 1 && j17 >= 2) attemptCards([sup, base.byRank[16][0]].concat(base.byRank[17].slice(0, 2)));
      }
    } else {
      if (base.cnt[16] >= 1 && base.cnt[17] >= 1) attempt('rocket', 2, 17);
      /* 超级万能牌：万能牌 + 单张王 也能凑王炸 */
      if (base.wilds.length >= 1 && (base.cnt[16] >= 1 || base.cnt[17] >= 1)) attempt('rocket', 2, 17);
    }
    if (base.wilds.length >= 1) {
      if (base.cnt[16] >= 1 && base.cnt[17] >= 1) attempt('rechao', 0, 0);
      for (r = 3; r <= 15; r++) if (base.cnt[r] >= 4) attempt('rechao', 0, 0);
    }
    return out;
  }

  /* ---------- 剩余手牌“大概还要几手出完”（越小越好） ---------- */
  function turnsOf(st) {
    var cnt = {}, r, i, turns = 0;
    for (r = 3; r <= 17; r++) cnt[r] = st.cnt[r];
    /* 连续三张（飞机不带） */
    for (r = 3; r <= 14;) {
      if (cnt[r] >= 3) {
        var e = r;
        while (e + 1 <= 14 && cnt[e + 1] >= 3) e++;
        if (e - r + 1 >= 2) { for (i = r; i <= e; i++) cnt[i] -= 3; turns++; r = e + 1; continue; }
      }
      r++;
    }
    /* 顺子（贪心找最长） */
    for (var g1 = 0; g1 < 4; g1++) {
      var bs = -1, bl = 0, s = -1;
      for (r = 3; r <= 15; r++) {
        if (r <= 14 && cnt[r] >= 1) { if (s < 0) s = r; var L = r - s + 1; if (L > bl) { bl = L; bs = s; } }
        else s = -1;
      }
      if (bl >= 5) { for (i = bs; i < bs + bl; i++) cnt[i]--; turns++; } else break;
    }
    /* 连对 */
    for (var g2 = 0; g2 < 3; g2++) {
      var bs2 = -1, bl2 = 0, s2 = -1;
      for (r = 3; r <= 15; r++) {
        if (r <= 14 && cnt[r] >= 2) { if (s2 < 0) s2 = r; var L2 = r - s2 + 1; if (L2 > bl2) { bl2 = L2; bs2 = s2; } }
        else s2 = -1;
      }
      if (bl2 >= 3) { for (i = bs2; i < bs2 + bl2; i++) cnt[i] -= 2; turns++; } else break;
    }
    for (r = 3; r <= 17; r++) if (cnt[r] > 0) turns++;
    turns -= Math.min(turns, st.wilds.length) * 0.5;
    return Math.max(0, turns);
  }

  /* ---------- 出牌决策 ---------- */
  function isAlly(G, a, b) {
    if (E.sameTeam) return E.sameTeam(G, a, b);
    if (G.count === 4 && G.fourMode === '2v2') return (a % 2) === (b % 2);
    return G.count >= 3 && G.landlord >= 0 && a !== G.landlord && b !== G.landlord;
  }
  function pick(G, seat, lvl) {
    var hand = G.hands[seat];
    var prev = G.last ? G.last.interp : null;
    var lastSeat = G.last ? G.last.seat : -1;
    var prevTeammate = !!(prev && lastSeat >= 0 && isAlly(G, seat, lastSeat));
    var moves = genMoves(G, seat, prev);
    if (!moves.length) return null;
    var i;
    var lv = lvl || 'normal';
    if (lv === 'master' && G.aiCount === false) lv = 'hard';
    for (i = 0; i < moves.length; i++) if (moves[i].cards.length === hand.length) return moves[i];   /* 一手能出完 */
    if (prevTeammate) {
      /* 搭档配合：队友出牌且队友不是快走完的关键时刻，不压队友；若对手报单且队友牌多，高手可用更大牌顶住 */
      if (lv === 'master' && G.aiCount !== false) {
        var mateSeat = lastSeat;
        var otherOppMin = 99;
        for (var os = 0; os < G.count; os++) if (os !== seat && !isAlly(G, seat, os)) otherOppMin = Math.min(otherOppMin, G.hands[os].length);
        if (otherOppMin <= 2 && G.hands[mateSeat].length > 2 && prev.tier === 0) {
          var over = moves.filter(function (x) { return x.interp.tier === 0; });
          if (over.length) return null;
        }
      }
      return null;                                                                /* 队友出的牌不压 */
    }

    var oppMin = 99;
    if (G.aiCount !== false) {
      for (var s = 0; s < G.count; s++) {
        if (s === seat) continue;
        if (!isAlly(G, seat, s)) oppMin = Math.min(oppMin, G.hands[s].length);
      }
    }

    /* 搭档配合：领出时若队友报单 / 报双，优先喂最小的单张 / 对子 */
    if (!prev && G.aiCount !== false) {
      var mateMin = 99;
      for (var as = 0; as < G.count; as++) {
        if (as !== seat && isAlly(G, seat, as)) mateMin = Math.min(mateMin, G.hands[as].length);
      }
      if (mateMin === 1) {
        var feed1 = moves.filter(function (m) { return m.interp.type === 'single' && m.cards.length === 1; });
        if (feed1.length) { feed1.sort(function (a, b) { return a.interp.main - b.interp.main; }); return feed1[0]; }
      } else if (mateMin === 2) {
        var feed2 = moves.filter(function (m) { return m.interp.type === 'pair' && m.cards.length === 2; });
        if (feed2.length) { feed2.sort(function (a, b) { return a.interp.main - b.interp.main; }); return feed2[0]; }
      }
    }

    var base = handInfo(G, hand);
    var scored = [];
    for (i = 0; i < moves.length; i++) {
      var m = moves[i];
      var rest = cloneSt(base); removeCards(G, rest, m.cards);
      var tr = turnsOf(rest);
      var wu = 0, j;
      for (j = 0; j < m.cards.length; j++) if (E.isWild(G, m.cards[j])) wu++;
      var sc = tr * 10 + m.interp.main * 0.35 + wu * 6 + (m.interp.tier > 0 ? 24 : 0) + m.cards.length * 0.05;
      if (lv === 'easy') sc += Math.random() * 9;
      if (lv === 'master') {
        /* 高手：更重视保留大牌控制与减少拆牌；对手快走完时优先压制 */
        if (oppMin <= 2 && m.interp.tier === 0) sc -= m.interp.main * 0.25;
        if (m.interp.type === 'single' && m.interp.main >= 16 && hand.length > 3 && oppMin > 2) sc += 5;
        if (m.interp.tier > 0 && oppMin > 3 && hand.length > 5) sc += 18;
      }
      scored.push({ m: m, sc: sc, tr: tr });
    }
    scored.sort(function (a, b) { return a.sc - b.sc; });

    if (prev) {
      if (prev.tier === 0) {
        var normal = scored.filter(function (x) { return x.m.interp.tier === 0; });
        var bombs = scored.filter(function (x) { return x.m.interp.tier > 0; });
        if (lv === 'easy' && Math.random() < 0.3 && oppMin > 1) return null;
        if (normal.length) {
          if (lv === 'master' && oppMin <= 2 && normal.length > 1) return normal[normal.length - 1].m;
          return normal[0].m;
        }
        if (bombs.length && (oppMin <= 2 || (lv === 'hard' && oppMin <= 3) || (lv === 'master' && oppMin <= 4) || hand.length <= 4)) return bombs[0].m;
        return null;
      }
      return scored[0].m;   /* 跟炸弹：有更大的炸弹就顶 */
    }
    if (lv === 'easy' && Math.random() < 0.15) return scored[Math.floor(Math.random() * Math.min(3, scored.length))].m;
    return scored[0].m;
  }

  function choosePlay(G, seat) { return pick(G, seat, G.aiLevel || 'normal'); }
  function hint(G, seat) { return pick(G, seat, 'normal'); }

  /* ---------- 提示升级：返回全部可行牌型（按“相对最优”排序，供循环切换） ---------- */
  function hintList(G, seat, strong) {
    var hand = G.hands[seat];
    var prev = G.last ? G.last.interp : null;
    var moves = genMoves(G, seat, prev);
    if (!moves.length) return [];
    var base = handInfo(G, hand);
    var scored = [];
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      var rest = cloneSt(base); removeCards(G, rest, m.cards);
      var tr = turnsOf(rest), wu = 0, j;
      for (j = 0; j < m.cards.length; j++) if (E.isWild(G, m.cards[j])) wu++;
      var sc = tr * 10 + m.interp.main * 0.35 + wu * 6 + (m.interp.tier > 0 ? 24 : 0) + m.cards.length * 0.05;
      /* 能一手走完：永远排第一 */
      if (m.cards.length === hand.length) sc -= 1000;
      /* 跟普通牌时：优先普通牌型，把炸弹 / 王炸等放到后面循环 */
      if (prev && prev.tier === 0 && m.interp.tier > 0) sc += 60 + m.interp.tier * 8;
      if (strong) {
        /* 进阶提示：更看重减少剩余手数与保留炸弹 */
        sc += tr * 2.5;
        if (m.interp.tier > 0 && !(prev && prev.tier > 0) && hand.length > 5) sc += 30;
      }
      /* 先出小牌 / 少拆牌：同分时牌型点数小的优先（已含 main*0.35） */
      scored.push({ m: m, sc: sc });
    }
    scored.sort(function (a, b) {
      if (a.sc !== b.sc) return a.sc - b.sc;
      var la = a.m.cards.length, lb = b.m.cards.length;
      if (la !== lb) return lb - la;
      return b.m.interp.main - a.m.interp.main;
    });
    return scored.map(function (x) { return x.m; });
  }

  /* ---------- 叫地主评估 ---------- */
  function bidStrength(G, seat) {
    var st = handInfo(G, G.hands[seat]);
    var s = st.cnt[17] * 3.0 + st.cnt[16] * 2.0 + st.cnt[15] * 1.5 + st.cnt[14] * 0.9 + st.cnt[13] * 0.5;
    for (var r = 3; r <= 15; r++) if (st.cnt[r] >= 4) s += 3 + (st.cnt[r] - 4) * 1.5;
    s += st.wilds.length * 1.7;
    return s;
  }
  function chooseBid(G, seat) {
    var b = G.bid, s = bidStrength(G, seat), lvl = G.aiLevel || 'normal';
    var master = lvl === 'master' && G.aiCount !== false;
    if (b.phase === 'score') {
      /* 四人叫分：按 25 张手牌把三人阈值等比放大，再根据牌力选择 1/2/3 分 */
      var scale = (G.hands[seat] ? G.hands[seat].length : 25) / 17;
      var baseTh = lvl === 'easy' ? 5.4 : (lvl === 'hard' ? 4.2 : (lvl === 'master' ? 4.0 : 4.7));
      var th = baseTh * scale;
      var want = s >= th * 1.24 ? 3 : (s >= th * 1.08 ? 2 : (s >= th ? 1 : 0));
      var minScore = Math.max(1, (b.highest || 0) + 1);
      var forced = !(G.match && G.match.on && G.match.format === '2v2') && !!(E.callForce && E.callForce(G, seat));
      if (want < minScore) return forced ? String(Math.min(3, minScore)) : 'pass';
      return String(Math.min(3, want));
    }
    if (b.phase === 'call') {
      if (E.callForce && E.callForce(G, seat)) return 'call';   /* 王炸 / 四个 2 必叫地主 */
      var th = lvl === 'easy' ? 5.4 : (lvl === 'hard' ? 4.2 : (lvl === 'master' ? 4.0 : 4.7));
      return s >= th ? 'call' : 'pass';
    }
    var rt = lvl === 'easy' ? 7.8 : (lvl === 'hard' ? 6.3 : (lvl === 'master' ? 6.0 : 6.9));
    if (b.robs === 0) return s >= rt ? 'rob' : 'pass';
    return s >= rt + (master ? 0.9 : 1.1) * b.robs ? 'rob' : 'pass';
  }

  return {
    handInfo: handInfo, genMoves: genMoves, turnsOf: turnsOf,
    chooseBid: chooseBid, choosePlay: choosePlay, hint: hint, hintList: hintList, bidStrength: bidStrength
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = AI;