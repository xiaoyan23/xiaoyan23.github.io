/* ============ 斗地主 · 规则引擎（发牌 / 叫地主 / 牌型 / 听用牌 / 结算） ============
   纯逻辑，不依赖 DOM。外部通过 Engine.xxx 调用：
     newGame(opts) / state() / snapshot() / restore(snap) / clear()
     legalBids(G) / bid(G, seat, act) / hotseatReady(G)
     analyze(G, cards) / beats(a, b) / canPlay(G, seat, ids) / play(G, seat, ids) / pass(G, seat)
     isWild(G, card) / rankName(r) / playDesc(interp)
*/
var Engine = (function () {
  'use strict';

  var SUIT = ['♠', '♥', '♣', '♦'];
  var TYPE_NAME = {
    single: '单张', pair: '对子', triple: '三张', triple1: '三带一', triple2: '三带二',
    straight: '顺子', pairstraight: '连对', plane: '飞机', plane1: '飞机带单', plane2: '飞机带对',
    four2: '四带二', four22: '四带两对', bomb: '炸弹', rocket: '王炸', rechao: '重炸'
  };
  var TING_NAME = { rank: '点数癞子', single: '单张万能牌', public: '公共听用牌', super: '超级万能牌', tiandi: '天地癞子' };

  var G = null;

  /* ---------------- 小工具 ---------------- */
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
    if (c.ting) {
      if (c.r >= 3 && c.r <= 15 && c.s >= 0 && c.s < 4) return (c.sup ? '超级万能牌' : '听用牌') + ' ' + SUIT[c.s] + rankName(c.r);
      return c.sup ? '超级万能牌' : '听用牌';
    }
    if (c.r >= 16) return rankName(c.r);
    return SUIT[c.s] + rankName(c.r);
  }
  function sortAsc(a, b) { return (a.r - b.r) || (a.s - b.s); }
  function sortCards(arr) { return arr.slice().sort(sortAsc); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function nextSeat(g, s) { return (s + 1) % g.count; }
  /* 炸弹牌力：软炸 / 硬炸按张数为主，4 硬炸 < 双王炸 < 5 软炸；双王炸插在 4/5 炸之间，三王炸插在 6/7 炸之间 */
  function bombPower(it) {
    if (!it || it.type !== 'bomb') return 0;
    if (it.joker === 2) return 45000 + (it.main || 0);   /* 双小 1 < 大小 2 < 双大 3 */
    if (it.joker === 3) return 65000 + (it.main || 0);   /* 两小一大 1 < 一小两大 2 < 三大王 3 */
    var len = it.len || 4, main = it.main || 0;
    if (it.tier === 1) return len * 10000 + main;                 /* 软炸（癞子参与） */
    return len * 10000 + 1000 + main;                             /* 硬炸 / 不区分软硬时的普通炸弹 */
  }

  function addLog(g, txt) { g.log.push(txt); if (g.log.length > 200) g.log.shift(); }

  /* ---------------- 对局复盘记录（逐手快照，供结算后回放） ---------------- */
  function replaySnap(g) {
    return clone({
      v: g.v, ts: g.ts, mode: g.mode, endgame: g.endgame || null, count: g.count, fourMode: g.fourMode, startTeam: g.startTeam, startSeat: g.startSeat, names: g.names,
      arena: g.arena || null, seatPlayer: g.seatPlayer || null, benchPlayer: g.benchPlayer,
      aiLevel: g.aiLevel, aiCount: g.aiCount !== false, rule: g.rule, tingType: g.tingType, twoRule: g.twoRule, ting: g.ting, opts: g.opts,
      hands: g.hands, bottom: g.bottom, bottomCount: g.bottomCount,
      phase: g.phase, bid: g.bid, landlord: g.landlord, turn: g.turn, last: g.last, passes: g.passes,
      shown: g.shown, mult: g.mult, base: g.base, landPlays: g.landPlays, farmPlays: g.farmPlays, teamPlays: g.teamPlays || [0, 0],
      log: g.log.slice(), winner: g.winner, winSide: g.winSide, winTeam: g.winTeam,
      spring: !!g.spring, antiSpring: !!g.antiSpring, delta: g.delta, deltas: g.deltas || []
    });
  }
  function resetReplay(g) {
    if (!g) return null;
    g.replay = { v: 1, ts: g.ts, initial: replaySnap(g), steps: [] };
    return g.replay;
  }
  function pushReplay(g, step) {
    if (!g) return;
    if (!g.replay || !g.replay.initial) resetReplay(g);
    if (!step) return;
    try { step.snap = replaySnap(g); } catch (e) { return; }
    g.replay.steps.push(step);
    if (g.replay.steps.length > 200) g.replay.steps.shift();
  }

  /* ---------------- 听用（万能）牌判定 ---------------- */
  function isWild(g, c) {
    if (!g || g.rule !== 'ting' || !g.ting || !c) return false;
    if (g.tingType === 'single') return c.id === g.ting.cardId;
    if (g.tingType === 'rank') return c.s < 4 && c.r === g.ting.rank;
    if (g.tingType === 'public') {
      if (g.ting.publicMode === 'same') return c.s < 4 && c.r === g.ting.rank && c.s === g.ting.suit;
      return c.id === g.ting.cardId;
    }
    if (g.tingType === 'super') return !!c.ting;
    if (g.tingType === 'tiandi') return c.s < 4 && !!g.ting.ranks && g.ting.ranks.indexOf(c.r) >= 0;
    return false;
  }

  function rulesLabel(g) {
    var s = (g.rule === 'ting' ? '听用模式 · ' + (TING_NAME[g.tingType] || '') : '标准模式');
    if (g.count === 2) s += ' · ' + (g.twoRule === 'no34' ? '二人去 3 和 4' : '二人简化版');
    if (isArena(g)) s += ' · 擂台赛 第 ' + ((g.arena.round || 1)) + ' 局';
    if (matchOn(g)) s += (g.match.format === '2v2' ? ' · 比赛 2V2 搭档赛' : ' · 比赛 3 人个人赛');
    else if (g.count === 4) s += ' · 四人 ' + ((g.fourMode === '2v2') ? '2 打 2' : '1 打 3');
    return s;
  }
  function isMatch2v2(g) { return !!(g && g.match && g.match.on && g.match.format === '2v2'); }
  function matchOn(g) { return !!(g && g.match && g.match.on); }
  function isArena(g) { return !!(g && g.arena && g.arena.on); }
  function identityOfSeat(g, seat) {
    if (g && g.seatPlayer && g.seatPlayer[seat] != null) return g.seatPlayer[seat];
    return seat;
  }
  function seatOfIdentity(g, id) {
    if (g && g.seatPlayer) {
      for (var i = 0; i < g.seatPlayer.length; i++) if (g.seatPlayer[i] === id) return i;
      if (isMatch2v2(g) || isArena(g)) return -1;   /* 2V2 / 擂台赛：不在场上（观战 / 候场）的身份不能操作，不能回落到同号座位 */
    }
    return (id >= 0 && id < (g ? g.count : 0)) ? id : -1;
  }
  function teamOfIdentity(g, id) {
    if (isMatch2v2(g)) return g.match.players[id] ? g.match.players[id].team : 0;
    return id;
  }
  function teamOf(g, seat) {
    if (!g) return 0;
    if (isMatch2v2(g)) return teamOfIdentity(g, identityOfSeat(g, seat));
    if (g.count === 4 && g.fourMode === '2v2') return seat % 2;   /* 对家一队：0&2 vs 1&3 */
    if (g.count >= 3 && g.landlord >= 0) return seat === g.landlord ? 0 : 1;
    return seat === 0 ? 0 : 1;
  }
  function sameTeam(g, a, b) {
    if (!g || a < 0 || b < 0) return false;
    if (isMatch2v2(g)) return teamOf(g, a) === teamOf(g, b);
    if (g.count === 4 && g.fourMode === '2v2') return (a % 2) === (b % 2);
    if (g.count >= 3 && g.landlord >= 0) return a !== g.landlord && b !== g.landlord;
    return false;
  }
  function teamNames(g, team) {
    if (isMatch2v2(g)) {
      var arr = [];
      for (var i = 0; i < g.match.players.length; i++) {
        if (g.match.players[i].team === team) arr.push(g.match.players[i].name || ('玩家' + (i + 1)));
      }
      return arr.join(' & ');
    }
    var a = team === 0 ? 0 : 1, b = a + 2;
    return (g.names[a] || ('玩家' + (a + 1))) + ' & ' + (g.names[b] || ('玩家' + (b + 1)));
  }
  function teamColor(g, team) {
    if (!isMatch2v2(g)) return '';
    var side = (g.match && g.match.side) === 'blue' ? 'blue' : 'red';
    if (team === 0) return side;
    return side === 'red' ? 'blue' : 'red';
  }
  function teamLabel(g, team) {
    var c = teamColor(g, team);
    return c === 'blue' ? '蓝方' : '红方';
  }
  /* 2V2 观战位：返回该身份应看到手牌的座位（自己的座位；若下场观战则看队友的牌） */
  function viewSeatOfIdentity(g, id) {
    if (!g) return -1;
    if (isArena(g)) return g.seatPlayer ? g.seatPlayer.indexOf(id) : -1;
    if (!isMatch2v2(g)) return (id >= 0 && id < g.count) ? id : -1;
    if (g.seatPlayer && g.seatPlayer.indexOf(id) >= 0) return g.seatPlayer.indexOf(id);
    var team = teamOfIdentity(g, id);
    for (var s = 0; s < g.seatPlayer.length; s++) {
      var oid = g.seatPlayer[s];
      if (oid !== id && teamOfIdentity(g, oid) === team) return s;
    }
    return -1;
  }
  function recordArenaRound(g) {
    if (!isArena(g)) return;
    var a = g.arena, i;
    if (!a.players || a.players.length < 4) return;
    var activeIds = g.seatPlayer.slice();
    var winIds = [], wonSet = {};
    for (i = 0; i < 3; i++) {
      var idw = identityOfSeat(g, i);
      var won = (g.winSide === 'landlord') ? (i === g.landlord) : (i !== g.landlord);
      if (won) { winIds.push(idw); wonSet[idw] = 1; }
    }
    /* 统计：连胜 / 最高连胜 / 守擂成功次数（以连胜身份再次获胜 = 成功守擂） */
    for (i = 0; i < a.players.length; i++) {
      var p = a.players[i];
      var onField = activeIds.indexOf(i) >= 0;
      if (!onField) { p.streak = 0; continue; }
      p.rounds = (p.rounds || 0) + 1;
      if (wonSet[i]) {
        var prevStreak = p.streak || 0;
        p.streak = prevStreak + 1;
        p.wins = (p.wins || 0) + 1;
        if (prevStreak >= 1) p.defends = (p.defends || 0) + 1;
        p.bestStreak = Math.max(p.bestStreak || 0, p.streak);
      } else {
        p.streak = 0;
      }
    }
    /* 轮换：胜方留场；败方下场，由候场者补位。
       4 人轮换只有 1 名候场：
       - 农民胜（2 名赢家留场，地主 1 人下场）：候场者直接补地主空位；
       - 地主胜（1 名赢家留场，2 名农民都输）：候场者补 1 个农民位，另一个农民位由剩余手牌更少（表现更好）的农民留下继续挑战，
         另一名农民下场候场。 */
    var nextActive = activeIds.slice();
    var benchId = g.benchPlayer;
    var nextBench = benchId;
    var outNames = [], inName = a.players[benchId] ? a.players[benchId].name : '';
    if (winIds.length >= 2) {
      for (i = 0; i < 3; i++) {
        var sid = identityOfSeat(g, i);
        if (!wonSet[sid]) {
          nextActive[i] = benchId;
          nextBench = sid;
          outNames.push(a.players[sid].name);
          break;
        }
      }
    } else {
      var loseSeats = [];
      for (i = 0; i < 3; i++) { var lsi = identityOfSeat(g, i); if (!wonSet[lsi]) loseSeats.push(i); }
      loseSeats.sort(function (s1, s2) {
        var c1 = g.hands[s1] ? g.hands[s1].length : 99, c2 = g.hands[s2] ? g.hands[s2].length : 99;
        return c1 - c2 || s1 - s2;
      });
      var staySeat = loseSeats[0], outSeat = loseSeats[1];
      var outId = identityOfSeat(g, outSeat);
      nextActive[outSeat] = benchId;
      nextBench = outId;
      outNames.push(a.players[outId].name);
    }
    a.nextSeatPlayer = nextActive;
    a.nextBench = nextBench;
    a.roundDone = true;
    a.lastWinIds = winIds;
    var champNames = winIds.map(function (x) { return a.players[x].name; }).join('、');
    var stayNames = nextActive.map(function (x) { return a.players[x].name; }).join('、');
    addLog(g, '擂台赛第 ' + a.round + ' 局：' + champNames + ' 守擂成功；' + outNames.join('、') + ' 下场候场，' + inName + ' 补位。下局上场：' + stayNames + '，候场：' + a.players[nextBench].name);
  }
  function arenaNextOpts(g) {
    if (!isArena(g)) return null;
    var a = clone(g.arena);
    var sp = (a.nextSeatPlayer || g.seatPlayer || [0, 1, 2]).slice();
    var bn = a.nextBench != null ? a.nextBench : g.benchPlayer;
    a.seatPlayer = sp.slice();
    a.bench = bn;
    a.round = (a.round || 1) + 1;
    a.roundDone = false;
    delete a.nextSeatPlayer; delete a.nextBench;
    var op = g.opts || {};
    return {
      mode: g.mode, count: 3, fourMode: '', rule: g.rule, tingType: g.tingType, twoRule: g.twoRule,
      aiLevel: g.aiLevel, arena: a, seatPlayerInit: sp, benchInit: bn,
      triple1: op.triple1, triple2: op.triple2, four2: op.four2,
      plane1: op.plane1, plane2: op.plane2, joker2: op.joker2, joker3: op.joker3,
      forceCall: op.forceCall, softBomb: op.softBomb, fiveBomb: op.fiveBomb,
      publicMode: (g.ting && g.ting.publicMode) || 'card'
    };
  }
  function refreshSeatNames(g) {
    if (!isMatch2v2(g)) return;
    for (var i = 0; i < 3; i++) {
      var p = g.match.players[g.seatPlayer[i]];
      g.names[i] = p ? p.name : ('玩家' + (i + 1));
    }
  }
  function recordMatchRound(g, playerDeltas) {
    if (!matchOn(g)) return;
    var m = g.match;
    m.lastDeltas = (playerDeltas || []).slice();
    for (var i = 0; i < m.players.length; i++) m.scores[i] = (Number(m.scores[i]) || 0) + (Number(playerDeltas[i]) || 0);
    m.roundDone = true;
    if (m.round >= m.total) m.over = true;
    if (!Array.isArray(m.history)) m.history = [];
    m.history.push({ round: m.round, deltas: (playerDeltas || []).slice(), scores: m.scores.slice() });
  }
  function newRoundFromMatch(m, names, mode) {
    var out = clone(m);
    out.on = true;
    out.format = out.format === '2v2' ? '2v2' : '3p';
    out.total = Math.max(1, Math.min(99, Number(out.total) || 10));
    out.round = Math.max(1, Math.min(out.total, Number(out.round) || 1));
    out.side = out.side === 'blue' ? 'blue' : 'red';
    if (out.format === '2v2') {
      var ps = [];
      for (var i = 0; i < 4; i++) {
        var old = out.players && out.players[i] ? out.players[i] : null;
        var nm = names && names[i] ? String(names[i]).slice(0, 8) : (old && old.name ? old.name : ('玩家' + (i + 1)));
        ps.push({ id: i, name: nm, team: i % 2, ai: old ? !!old.ai : (mode === 'ai') });
      }
      out.players = ps;
      if (!Array.isArray(out.scores) || out.scores.length !== 4) out.scores = [0, 0, 0, 0];
      out.lastDeltas = Array.isArray(out.lastDeltas) && out.lastDeltas.length === 4 ? out.lastDeltas : [0, 0, 0, 0];
    } else {
      var p3 = [];
      for (var j = 0; j < 3; j++) {
        var o3 = out.players && out.players[j] ? out.players[j] : null;
        var n3 = names && names[j] ? String(names[j]).slice(0, 8) : (o3 && o3.name ? o3.name : ('玩家' + (j + 1)));
        p3.push({ id: j, name: n3, team: j, ai: o3 ? !!o3.ai : (mode === 'ai') });
      }
      out.players = p3;
      if (!Array.isArray(out.scores) || out.scores.length !== 3) out.scores = [0, 0, 0];
      out.lastDeltas = Array.isArray(out.lastDeltas) && out.lastDeltas.length === 3 ? out.lastDeltas : [0, 0, 0];
    }
    out.over = out.round > out.total;
    out.roundDone = false;
    if (!Array.isArray(out.history)) out.history = [];
    return out;
  }
  function softDesc(g) {
    if (g.rule !== 'ting' || (g.tingType !== 'rank' && g.tingType !== 'tiandi')) return '';
    var on = !(g.opts && g.opts.softBomb === false);
    return '（软硬炸：' + (on ? '开启——4 张软炸打不过 4 张硬炸，5 张软炸可压 4 张硬炸' : '关闭——不分软硬炸，按张数与点数比较') + '；5 张及以上炸弹：' + (g.opts && g.opts.fiveBomb === false ? '关' : '开') + '）';
  }
  function tingDesc(g) {
    if (g.rule !== 'ting') return '';
    var wildN = g.count === 4 ? 8 : 4;
    var is22 = g.count === 4 && g.fourMode === '2v2';
    if (g.tingType === 'rank') return '点数 ' + rankName(g.ting.rank) + ' 为听用牌（' + wildN + ' 张都是万能牌，可代替除大小王外任意牌）' + softDesc(g);
    if (g.tingType === 'single') return '翻出 ' + cardLabel(g.ting.card) + ' 作为听用牌（放回牌堆正常发牌，拿到它的人可当万能牌用）';
    if (g.tingType === 'public') {
      return '随机抽中 ' + cardLabel(g.ting.card) + ' 作为公共听用牌（' +
        (g.ting.publicMode === 'same' ? '两副牌中同花色同点数的牌都是万能牌' : '只有抽中的这一张是万能牌') +
        '，不额外增加牌数；可代替除大小王外任意牌）';
    }
    if (g.tingType === 'super') {
      if (g.count === 4 && is22) return '额外 1 张超级万能牌（牌面 ' + cardLabel(g.ting.card) + '）混在 109 张牌里：每人 27 张，超级万能牌必发到某位玩家手里，剩余 1 张普通牌作废；可当万能牌，也固定当作大王，与大小王组成双王 / 三王 / 天王炸';
      if (g.count === 4) return '额外 1 张超级万能牌（牌面 ' + cardLabel(g.ting.card) + '）混在牌堆里，底牌 ' + (g.bottomCount || 9) + ' 张；可当万能牌，也固定当作大王，与大小王组成双王 / 三王 / 天王炸';
      if (is22) return '额外 1 张超级万能牌（牌面 ' + cardLabel(g.ting.card) + '）混在牌堆里：每人 27 张，超级万能牌必发到某位玩家手里，剩余 1 张普通牌作废；可当万能牌，也能与大王或小王组成王炸';
      return '额外 1 张超级万能牌（牌面 ' + cardLabel(g.ting.card) + '）混在牌堆里，底牌 ' + (g.bottomCount || 4) + ' 张；可当万能牌，也能与大王或小王组成王炸';
    }
    if (g.tingType === 'tiandi') {
      var rs = g.ting.ranks || [];
      var t = '天地癞子：开局抽中点数 ' + rankName(rs[0]) + ' 为第一个癞子';
      if (rs.length >= 2) t += '；已抽中点数 ' + rankName(rs[1]) + ' 为第二个癞子';
      else t += '；正式出牌前再随机抽一个不同点数作为第二个癞子';
      t += '（两个点数的所有牌都是万能牌，可代替除大小王外任意牌' + (g.count === 4 ? '，每个点数 8 张' : '，每个点数 4 张') + '）';
      return t + softDesc(g);
    }
    return '';
  }

  /* ---------------- 牌型识别（不含万能牌的纯牌） ----------------
     返回解读数组：{type, len, main, tier}
     tier：0 普通牌型；1 软炸弹；2 硬炸弹；3 王炸；4 纯癞子炸弹；5 重炸
     main：单张/对子/三张 = 点数；顺子/连对/飞机 = 最大点数；炸弹 = 炸弹点数 */
  /* opts（可选）：{ triple2:false 禁用三带对 / 三带二，four2:false 禁用四带二 / 四带两对 }，不传则全部启用 */
  function detectExact(ranks, opts) {
    var n = ranks.length, out = [];
    var fourPlayer = !!(opts && opts.fourPlayer);
    var allowTriple1 = !(opts && opts.triple1 === false);
    var allowTriple2 = !(opts && opts.triple2 === false);
    var allowFour2 = !(opts && opts.four2 === false);
    var allowPlane1 = !(opts && opts.plane1 === false);
    var allowPlane2 = !(opts && opts.plane2 === false);
    if (!n) return out;
    var cnt = {}, uniq = [], i, r;
    for (i = 0; i < n; i++) {
      r = ranks[i];
      if (!cnt[r]) { cnt[r] = 0; uniq.push(r); }
      cnt[r]++;
    }
    uniq.sort(function (a, b) { return a - b; });
    var maxR = uniq[uniq.length - 1], minR = uniq[0];
    function add(type, main, len, tier, extra) {
      var it = { type: type, main: main, len: len, tier: tier || 0 };
      if (extra) for (var k in extra) it[k] = extra[k];
      out.push(it);
    }

    if (n === 1) { add('single', minR, 1); return out; }
    if (n === 2) {
      if (uniq.length === 1 && cnt[uniq[0]] === 2) add('pair', uniq[0], 2);
      if (minR >= 16 && maxR <= 17) {
        if (!fourPlayer) {
          if (minR === 16 && maxR === 17) add('rocket', 17, 2, 3);
        } else {
          if (opts && opts.joker2) {
            var sub2 = (minR === maxR) ? (minR === 16 ? 1 : 3) : 2;
            add('bomb', sub2, 2, 2, { joker: 2 });
          }
        }
      }
      return out;
    }
    if (n === 3) {
      if (uniq.length === 1) add('triple', uniq[0], 3);
      if (fourPlayer && opts && opts.joker3 && minR >= 16 && maxR <= 17 && uniq.length === 2) {
        var sub3 = cnt[16] === 2 ? 1 : 2;
        add('bomb', sub3, 3, 2, { joker: 3 });
      }
      return out;
    }
    if (n >= 4) {
      /* 4~8 张同点数炸弹；2/3 人开启「5 张及以上炸弹」时也允许 5 张以上（需癞子补牌） */
      if (uniq.length === 1 && cnt[uniq[0]] === n && (fourPlayer ? (n >= 4 && n <= 8) : (n === 4 || (n >= 5 && opts && opts.fiveBomb)))) {
        add('bomb', uniq[0], n, 2);
      }
      /* 四张王：最大天王炸（两副牌固定开放） */
      if (fourPlayer && n === 4 && uniq.length === 2 && cnt[16] === 2 && cnt[17] === 2) {
        add('rocket', 17, 4, 3, { tian: true });
      }
      /* 三带一（仅开启时允许） */
      if (n === 4 && allowTriple1 && uniq.length === 2) {
        var t3 = -1;
        uniq.forEach(function (x) { if (cnt[x] === 3) t3 = x; });
        if (t3 >= 0) add('triple1', t3, 4);
      }
    }
    if (n === 5 && allowTriple2) {
      var t3b = -1, hasPair = false;
      uniq.forEach(function (x) { if (cnt[x] === 3) t3b = x; });
      if (t3b >= 0 && uniq.length === 2) {
        uniq.forEach(function (x) { if (x !== t3b && cnt[x] === 2) hasPair = true; });
        if (hasPair) add('triple2', t3b, 5);
      }
      /* 五张顺子由下面统一判断 */
    }
    /* 顺子：≥5 张单牌连续，最大到 A（14），不含 2 和王 */
    if (n >= 5 && uniq.length === n && maxR <= 14 && maxR - minR === n - 1) add('straight', maxR, n);
    /* 连对：≥3 连对，最大到 A */
    if (n >= 6 && n % 2 === 0 && uniq.length === n / 2 && maxR <= 14 && maxR - minR === uniq.length - 1) {
      var allPair = true;
      for (i = 0; i < uniq.length; i++) if (cnt[uniq[i]] !== 2) { allPair = false; break; }
      if (allPair) add('pairstraight', maxR, uniq.length);
    }
    /* 纯飞机（连续三张，不带翅膀） */
    if (n >= 6 && n % 3 === 0) {
      var k = n / 3;
      if (uniq.length === k && maxR <= 14 && maxR - minR === k - 1) {
        var allTriple = true;
        for (i = 0; i < uniq.length; i++) if (cnt[uniq[i]] !== 3) { allTriple = false; break; }
        if (allTriple) add('plane', maxR, k);
      }
    }
    /* 飞机带单：k 个连续三张 + k 张单牌（单牌可由对子拆开，不含三张点数本身） */
    if (allowPlane1 && n >= 8 && n % 4 === 0) {
      var k1 = n / 4;
      for (var s1 = 3; s1 + k1 - 1 <= 14; s1++) {
        var ok1 = true;
        for (r = s1; r < s1 + k1; r++) if ((cnt[r] || 0) < 3) { ok1 = false; break; }
        if (!ok1) continue;
        /* 拆掉每个三张各 3 张后，剩下的牌恰好 k1 张，且点数不能落在飞机三张的点数里（不能拿第 4 张当翅膀） */
        var rem1 = 0, bad1 = false;
        for (r = 3; r <= 17; r++) {
          var c = cnt[r] || 0;
          if (r >= s1 && r < s1 + k1) c -= 3;
          if (c < 0) c = 0;
          if (c > 0 && r >= s1 && r < s1 + k1) bad1 = true;
          rem1 += c;
        }
        if (!bad1 && rem1 === k1) add('plane1', s1 + k1 - 1, k1);
      }
    }
    /* 飞机带对：k 个连续三张 + k 个对子（对子点数互不相同） */
    if (allowPlane2 && n >= 10 && n % 5 === 0) {
      var k2 = n / 5;
      for (var s2 = 3; s2 + k2 - 1 <= 14; s2++) {
        var ok2 = true;
        for (r = s2; r < s2 + k2; r++) if ((cnt[r] || 0) < 3) { ok2 = false; break; }
        if (!ok2) continue;
        var pairs = 0, bad2 = false;
        for (r = 3; r <= 17; r++) {
          var c2 = cnt[r] || 0;
          if (r >= s2 && r < s2 + k2) c2 -= 3;
          if (c2 < 0) c2 = 0;
          if (c2 === 0) continue;
          if (c2 === 2) pairs++; else { bad2 = true; break; }
        }
        if (!bad2 && pairs === k2) add('plane2', s2 + k2 - 1, k2);
      }
    }
    /* 四带二（两张单牌，可成对） / 四带两对（两个不同点数的对子） */
    if (n === 6 && allowFour2) {
      uniq.forEach(function (x) { if (cnt[x] === 4) add('four2', x, 4); });
    }
    if (n === 8 && allowFour2) {
      uniq.forEach(function (x) {
        if (cnt[x] !== 4) return;
        var p2 = 0, bad = false;
        uniq.forEach(function (y) { if (y === x) return; if (cnt[y] === 2) p2++; else bad = true; });
        if (!bad && p2 === 2) add('four22', x, 4);
      });
    }
    return out;
  }

  /* 枚举 w 张万能牌可以代替的点数（3..15，可重复，非降序去重） */
  function enumAssign(w, cur, cb) {
    if (w === 0) { cb(cur); return; }
    var start = cur.length ? cur[cur.length - 1] : 3;
    for (var r = start; r <= 15; r++) { cur.push(r); enumAssign(w - 1, cur, cb); cur.pop(); }
  }

  /* 分析一次出牌选择（cards 为牌对象数组），返回所有合法解读（可能多个） */
  function analyze(g, cards) {
    if (!cards || !cards.length) return [];
    var n = cards.length, normals = [], wilds = 0, i;
    for (i = 0; i < n; i++) {
      if (isWild(g, cards[i])) wilds++; else normals.push(cards[i].r);
    }
    normals.sort(function (a, b) { return a - b; });
    var out = [], seen = {};
    var op = {};
    var rawOp = (g && g.opts) || {};
    for (var ok in rawOp) if (Object.prototype.hasOwnProperty.call(rawOp, ok)) op[ok] = rawOp[ok];
    /* 5 张及以上炸弹开关仅在点数癞子 / 天地癞子的 2/3 人局生效（4 人两副牌原本就允许 4~8 张） */
    op.fiveBomb = !!(g && g.rule === 'ting' && (g.tingType === 'rank' || g.tingType === 'tiandi') && rawOp.fiveBomb !== false);
    function push(it) {
      var k = it.type + '|' + it.len + '|' + it.main + '|' + it.tier + '|' + (it.joker || 0);
      if (!seen[k]) { seen[k] = 1; out.push(it); }
    }
    if (wilds === 0) { detectExact(normals, op).forEach(push); return out; }

    /* 只剩一张万能牌单出：只能按它自己的牌面算 */
    if (n === 1) return [{ type: 'single', main: cards[0].r, len: 1, tier: 0 }];

    /* 超级万能牌：可当王；四人模式下固定当作大王，与真王组成双王 / 三王 / 天王炸 */
    if (g && g.tingType === 'super') {
      var supCnt = 0, j16 = 0, j17 = 0, otherN = 0;
      for (i = 0; i < n; i++) {
        if (cards[i].ting && cards[i].sup) supCnt++;
        else if (cards[i].r === 16) j16++;
        else if (cards[i].r === 17) j17++;
        else otherN++;
      }
      if (g.count === 4 && supCnt === 1 && otherN === 0) {
        var jb = j17 + supCnt, jt = j16 + jb;
        if (n === 2 && jt === 2) {
          var sub2f = (j16 >= 1 && jb >= 1) ? 2 : 3;   /* 超级牌固定当大王：配小王=大小王炸(2)，配大王=双大王炸(3) */
          push({ type: 'bomb', main: sub2f, len: 2, tier: 2, joker: 2 });
        }
        if (n === 3 && jt === 3) {
          var sub3f = j16 >= 2 ? 1 : (j16 === 1 ? 2 : 3);   /* 两小一大(1) < 一小两大(2) < 三大王(3) */
          push({ type: 'bomb', main: sub3f, len: 3, tier: 2, joker: 3 });
        }
        if (n === 4 && jt === 4) push({ type: 'rocket', main: 17, len: 4, tier: 3, tian: true });
      } else if (g.count !== 4 && supCnt === 1) {
        if (normals.length === 1 && (normals[0] === 16 || normals[0] === 17)) push({ type: 'rocket', main: 17, len: 2, tier: 3 });
        if (normals.length === 2 && normals[0] === 16 && normals[1] === 17) push({ type: 'rocket', main: 17, len: 3, tier: 3 });
      }
    }

    /* 重炸：硬炸弹 / 王炸 + 至少 1 张万能牌一起打出 */
    var ex = detectExact(normals, op);
    var hasBig = false;
    for (i = 0; i < ex.length; i++) if (ex[i].type === 'bomb' || ex[i].type === 'rocket') hasBig = true;
    if (hasBig) push({ type: 'rechao', main: 0, len: n, tier: 5 });

    /* 万能牌可代替除大小王外的任意点数（3..15） */
    var noSoft = (g && (g.tingType === 'rank' || g.tingType === 'tiandi') && op.softBomb === false);
    enumAssign(wilds, [], function (combo) {
      var all = normals.concat(combo).sort(function (a, b) { return a - b; });
      var its = detectExact(all, op);
      for (var j = 0; j < its.length; j++) {
        var it = its[j];
        if (it.type === 'bomb') {
          var blen = it.len || 4;
          if (wilds === blen && normals.length === 0) it = { type: 'bomb', main: it.main, len: blen, tier: 4 };
          else if (noSoft) it = { type: 'bomb', main: it.main, len: blen, tier: 2, joker: it.joker || 0 };
          else it = { type: 'bomb', main: it.main, len: blen, tier: 1, joker: it.joker || 0 };
          if (!it.joker) delete it.joker;
        }
        push(it);
      }
    });
    return out;
  }

  /* a 能否压过 b（b 为空=首出） */
  function beats(a, b) {
    if (!a) return false;
    if (!b) return true;
    if (a.tier > 0) {
      if (b.tier === 0) return true;
      /* 纯癞子炸弹(4) / 重炸(5) / 王炸(3) 的层级不变；其余标准炸弹（含双王 / 三王炸）统一按 bombPower 比较，
         因此 4 张软炸 < 4 张硬炸 < 双王炸 < 5 张软炸 < 5 张硬炸 < 6 张硬炸 < 三王炸 < 7 张软炸 */
      if (a.tier >= 3 || b.tier >= 3) {
        if (a.tier !== b.tier) return a.tier > b.tier;
        return a.main > b.main;
      }
      return bombPower(a) > bombPower(b);
    }
    if (b.tier > 0) return false;
    return a.type === b.type && a.len === b.len && a.main > b.main;
  }

  /* 在一组解读里挑出能压过 prev 的（按“最小代价”排序：先用普通牌型，再看点数 / 炸弹牌力） */
  function pickBeating(interps, prev) {
    var ok = interps.filter(function (it) { return beats(it, prev); });
    ok.sort(function (x, y) {
      var xb = x.tier > 0, yb = y.tier > 0;
      if (xb !== yb) return xb ? 1 : -1;
      if (!xb) return y.main - x.main;
      var xs = x.tier >= 3, ys = y.tier >= 3;
      if (xs !== ys) return xs ? 1 : -1;
      if (xs) return x.tier === y.tier ? (y.main - x.main) : (x.tier - y.tier);
      return bombPower(x) - bombPower(y);
    });
    return ok;
  }

  function playDesc(it) {
    if (!it) return '';
    if (it.type === 'bomb') {
      if (it.joker === 2) return ['', '双小王炸', '大小王炸', '双大王炸'][it.main] || '双王炸';
      if (it.joker === 3) return it.main === 3 ? '三王炸（三大王）' : (it.main === 2 ? '三王炸（一小两大）' : '三王炸（两小一大）');
      if (it.tier === 4) return '纯癞子炸弹';
      if (it.tier === 1) return (it.len > 4 ? it.len + '张软炸弹 ' : '软炸弹 ') + rankName(it.main);
      if (it.len > 4) return it.len + '张硬炸弹 ' + rankName(it.main);
      return '硬炸弹 ' + rankName(it.main);
    }
    if (it.type === 'rocket') return it.len >= 4 ? '天王炸' : '王炸';
    if (it.type === 'rechao') return '重炸';
    var lo = it.main - it.len + 1;
    if (it.type === 'single' || it.type === 'pair' || it.type === 'triple') return TYPE_NAME[it.type] + ' ' + rankName(it.main);
    if (it.type === 'triple1' || it.type === 'triple2' || it.type === 'four2' || it.type === 'four22') {
      return TYPE_NAME[it.type] + '（' + rankName(it.main) + '）';
    }
    return TYPE_NAME[it.type] + ' ' + rankName(lo) + '-' + rankName(it.main);
  }

  /* ---------------- 发牌 ---------------- */
  function newGame(opts) {
    opts = opts || {};
    var matchInput = (opts.match && opts.match.on) ? newRoundFromMatch(opts.match, opts.names, opts.mode === 'hotseat' ? 'hotseat' : (opts.mode === 'online' ? 'online' : 'ai')) : null;
    var isM22 = !!(matchInput && matchInput.format === '2v2');
    var arenaInput = (opts.arena && opts.arena.on) ? clone(opts.arena) : null;
    if (arenaInput && isM22) { arenaInput = null; matchInput = null; isM22 = false; }
    var count = arenaInput ? 3 : (isM22 ? 3 : (opts.count === 4 ? 4 : (opts.count === 2 ? 2 : 3)));
    var four = count === 4;
    var fourMode = four ? (opts.fourMode === '2v2' ? '2v2' : '1v3') : '';
    var is22 = fourMode === '2v2';
    var rule = opts.rule === 'ting' ? 'ting' : 'standard';   /* 2 打 2 也开放听用模式 */
    var tingType = rule === 'ting' ? (['rank', 'single', 'public', 'super', 'tiandi'].indexOf(opts.tingType) >= 0 ? opts.tingType : 'rank') : 'none';
    var twoRule = (count === 2 && opts.twoRule === 'no34') ? 'no34' : 'simple';
    var mode = opts.mode === 'hotseat' ? 'hotseat' : (opts.mode === 'online' ? 'online' : 'ai');
    var names = [], i;
    var nameCount = arenaInput ? 3 : (isM22 ? 4 : count);
    /* 规则选项：2/3 人保留原有默认全开；4 人标准默认只开三带二 / 飞机带对 / 必叫地主 */
    var ruleOpts;
    if (four) {
      ruleOpts = {
        fourPlayer: true,
        triple1: opts.triple1 === true,
        triple2: opts.triple2 !== false,
        four2: opts.four2 === true,
        plane1: opts.plane1 === true,
        plane2: opts.plane2 !== false,
        joker2: opts.joker2 === true,
        joker3: opts.joker3 === true,
        forceCall: !(opts.forceCall === false),
        softBomb: !(opts.softBomb === false),
        fiveBomb: !(opts.fiveBomb === false)
      };
    } else {
      ruleOpts = {
        fourPlayer: false,
        triple1: true,
        triple2: !(opts.triple2 === false),
        four2: !(opts.four2 === false),
        plane1: true,
        plane2: true,
        joker2: false,
        joker3: false,
        forceCall: !(opts.forceCall === false),
        softBomb: !(opts.softBomb === false),
        fiveBomb: !(opts.fiveBomb === false)
      };
    }
    for (i = 0; i < nameCount; i++) {
      var nm = opts.names && opts.names[i] !== undefined ? String(opts.names[i] || '').trim() : '';
      if (!nm) nm = mode === 'ai' ? (i === 0 ? '你' : (isM22 && i === 2 ? '电脑队友' : '电脑' + i)) : '玩家' + (i + 1);
      names.push(nm.slice(0, 8));
    }
    if (isM22) {
      /* 2V2 有 4 名选手（2 人一队），桌上只坐 3 人：每局抽签决定哪队占 1、3 号位，另一队 1 人坐 2 号位、1 人观战看队友牌 */
      var teamDraw = Math.random() < 0.5 ? 0 : 1;
      var ta = [0, 2].map(function (x) { return x; }), tb = [1, 3].map(function (x) { return x; });
      // 队伍按身份 i%2 固定：0&2 一队、1&3 一队；抽中 teamDraw 的队伍坐 1、3 号位
      var teamSeats = [], teamBench = [];
      for (i = 0; i < 4; i++) { if (i % 2 === teamDraw) teamSeats.push(i); else teamBench.push(i); }
      if (Math.random() < 0.5) teamSeats.reverse();
      if (Math.random() < 0.5) teamBench.reverse();
      var seatP = [teamSeats[0], teamBench[0], teamSeats[1]];
      var benchP = teamBench[1];
      /* 人机对战：玩家（身份 0，红方）固定坐 1 号位（座位 0），电脑队友坐 3 号位，蓝方 1 人坐 2 号位、1 人观战；
         固定座位既保证玩家每局都上场，也让玩家固定先叫分，避免人机对局开局席位随机带来的不确定体验 */
      if (mode === 'ai') {
        seatP = [0, 1, 2];
        benchP = 3;
      }
      matchInput.seatPlayerInit = seatP;
      matchInput.benchInit = benchP;
    }

    var deck = [], id = four ? 1000 : 0, r, s, cp;
    var copies = four ? 2 : 1;
    for (cp = 0; cp < copies; cp++) {
      for (r = 3; r <= 15; r++) for (s = 0; s < 4; s++) deck.push({ id: id++, r: r, s: s });
      deck.push({ id: id++, r: 16, s: 4 });
      deck.push({ id: id++, r: 17, s: 4 });
    }
    if (twoRule === 'no34') deck = deck.filter(function (c) { return c.r !== 3 && c.r !== 4; });
    if (tingType === 'super') deck.push({ id: 101, r: 0, s: 5, ting: true, sup: true });

    /* 开赛前随机抽牌作为听用牌（公共听用牌不再额外加牌，只从原牌堆抽 1 张具体牌） */
    var ting = { type: tingType };
    if (rule === 'ting') {
      var pool = deck.filter(function (c) { return c.r >= 3 && c.r <= 15 && c.s < 4; });
      var pick = pool[Math.floor(Math.random() * pool.length)];
      if (tingType === 'super') {
        var tc = deck.filter(function (c) { return c.ting; })[0];
        tc.r = pick.r; tc.s = pick.s;      /* 超级牌带一个随机牌面：单出时按此牌面算 */
        ting.card = tc; ting.cardId = tc.id;
      } else if (tingType === 'public') {
        ting.publicMode = opts.publicMode === 'same' ? 'same' : 'card';
        ting.cardId = pick.id; ting.card = pick; ting.rank = pick.r; ting.suit = pick.s;
      } else if (tingType === 'single') {
        ting.cardId = pick.id; ting.card = pick;
      } else if (tingType === 'rank') {
        ting.rank = pick.r; ting.card = pick;
      } else if (tingType === 'tiandi') {
        var availRanks = [];
        for (var ar = 3; ar <= 15; ar++) {
          if (deck.some(function (c) { return c.s < 4 && c.r === ar; })) availRanks.push(ar);
        }
        var r1 = availRanks[Math.floor(Math.random() * availRanks.length)];
        ting.ranks = [r1]; ting.rank = r1;
        ting.card = deck.filter(function (c) { return c.s < 4 && c.r === r1; })[0];
        if (is22) {
          var remainRanks = availRanks.filter(function (x) { return x !== r1; });
          var r2 = remainRanks[Math.floor(Math.random() * remainRanks.length)];
          ting.ranks.push(r2);
          ting.card2 = deck.filter(function (c) { return c.s < 4 && c.r === r2; })[0];
        }
      }
    }

    /* Fisher–Yates 洗牌 */
    for (i = deck.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = deck[i]; deck[i] = deck[j]; deck[j] = t;
    }

    var handSize = is22 ? 27 : (four ? 25 : 17);
    var bottomCount = (tingType === 'super') ? 4 : 3;
    if (is22) bottomCount = 0;
    else if (four) bottomCount = 8 + ((tingType === 'super') ? 1 : 0);
    /* 超级万能牌：保证这张多出来的牌一定发到手上或底牌里（2 打 2 会多出 1 张普通牌作废，不能把万能牌作废掉） */
    if (tingType === 'super') {
      var dealt = count * handSize + bottomCount;
      var ti = -1;
      for (i = 0; i < deck.length; i++) if (deck[i].ting) { ti = i; break; }
      if (ti >= dealt) {
        var sw = Math.floor(Math.random() * dealt);
        var tmp = deck[ti]; deck[ti] = deck[sw]; deck[sw] = tmp;
      }
    }
    var hands = [], idx = 0;
    for (i = 0; i < count; i++) { hands.push(sortCards(deck.slice(idx, idx + handSize))); idx += handSize; }
    var bottom = is22 ? [] : sortCards(deck.slice(idx, idx + bottomCount));
    var startTeam = -1, startSeat = Math.floor(Math.random() * count);
    if (is22) {
      /* 2 打 2：随机一队先手，再从该队随机一人首出（对家一队：0&2 / 1&3） */
      startTeam = Math.random() < 0.5 ? 0 : 1;
      startSeat = startTeam + 2 * Math.floor(Math.random() * 2);
    }
    var blankShown = [];
    for (i = 0; i < count; i++) blankShown.push(null);
    var seatPlayer = null, benchPlayer = -1;
    if (isM22) {
      seatPlayer = matchInput.seatPlayerInit.slice();
      benchPlayer = matchInput.benchInit;
      delete matchInput.seatPlayerInit; delete matchInput.benchInit;
      for (i = 0; i < 3; i++) names[i] = matchInput.players[seatPlayer[i]].name;
      matchInput.benchName = matchInput.players[benchPlayer].name;
    } else if (arenaInput) {
      var aSp = (opts.seatPlayerInit || arenaInput.seatPlayer || [0, 1, 2]).slice(0, 3);
      var aBn = opts.benchInit != null ? opts.benchInit : (arenaInput.bench != null ? arenaInput.bench : 3);
      seatPlayer = aSp.slice();
      benchPlayer = aBn;
      arenaInput.seatPlayer = aSp.slice();
      arenaInput.bench = aBn;
      arenaInput.round = Math.max(1, Math.round(Number(arenaInput.round) || 1));
      arenaInput.roundDone = false;
      for (i = 0; i < 3; i++) {
        var ap = arenaInput.players[aSp[i]];
        names[i] = ap ? ap.name : ('玩家' + (aSp[i] + 1));
      }
      var abp = arenaInput.players[aBn];
      arenaInput.benchName = abp ? abp.name : ('玩家' + (aBn + 1));
      delete arenaInput.nextSeatPlayer; delete arenaInput.nextBench;
    }

    G = {
      v: 1, ts: Date.now(), mode: mode, count: count, fourMode: fourMode, startTeam: startTeam, startSeat: startSeat, names: names, aiLevel: opts.aiLevel || 'normal',
      aiCount: opts.aiCount !== false, hintLevel: opts.hintLevel === 'strong' ? 'strong' : 'normal',
      rule: rule, tingType: tingType, twoRule: twoRule, ting: ting, opts: ruleOpts,
      match: matchInput, arena: arenaInput, seatPlayer: seatPlayer, benchPlayer: benchPlayer,
      hands: hands, bottom: bottom, bottomCount: bottomCount,
      phase: is22 ? 'play' : 'bid',
      bid: is22
        ? { phase: 'done', turn: startSeat, start: startSeat, highest: 0, highestSeat: -1, acted: 0, caller: -1, lastBidder: -1, robs: 0, passes: 0 }
        : (four || isM22
          ? { phase: 'score', turn: isM22 ? 0 : startSeat, start: isM22 ? 0 : startSeat, highest: 0, highestSeat: -1, acted: 0 }
          : { phase: 'call', turn: startSeat, caller: -1, lastBidder: -1, robs: 0, passes: 0 }),
      landlord: -1, turn: startSeat,
      last: null, passes: 0,
      shown: blankShown,
      mult: 1, base: 1, bidScore: 0, bonusCount: 0, playerDeltas: [], teamDeltas: [],
      landPlays: 0, farmPlays: 0, teamPlays: [0, 0],
      log: [],
      winner: -1, winSide: '', winTeam: -1, spring: false, antiSpring: false, delta: 0, deltas: [],
      hs: mode === 'hotseat' ? { stage: 'handoff', seat: isM22 ? 0 : startSeat } : null
    };
    if (isM22) G.startSeat = 0;
    addLog(G, '开始发牌：' + count + ' 人局 · ' + rulesLabel(G));
    if (arenaInput) {
      addLog(G, '擂台赛第 ' + arenaInput.round + ' 局：上场 ' + names.slice(0, 3).join('、') + '；候场 ' + arenaInput.benchName);
    }
    if (isM22) {
      addLog(G, '2V2 抽签：' + G.names[0] + '（' + teamLabel(G, teamOf(G, 0)) + '）与 ' + G.names[2] + '（' + teamLabel(G, teamOf(G, 2)) + '）坐 1、3 号位；' + G.names[1] + ' 坐 2 号位，队友 ' + matchInput.players[benchPlayer].name + ' 观战看牌');
      if (G.match.round === 1) addLog(G, '2V2 规则：叫分顺序 1→2→3 号位，最高分者当地主；若 1 或 3 号位叫到地主，其队友下场观战、对方观战者顶上农民位；按红蓝双方计分，底分为叫分，每个炸弹 / 春天 / 反春各加一份底分（不翻倍，农民不双倍）');
    }
    if (rule === 'ting') addLog(G, '听用牌：' + tingDesc(G));
    resetReplay(G);
    return G;
  }

  /* ---------------- 记牌器：场上还剩的牌（已打出的不计） ----------------
     统计范围 = 所有玩家当前手牌 + 叫地主阶段尚未翻开的底牌（此时底牌还没并入地主手牌）。
     传 excludeSeat（当前看牌的玩家座位）时，扣掉该玩家的手牌，只统计「其他人手里 + 未亮底牌」的牌：
     记牌器按当前视角计算，只看除自己以外的牌。
     2 人简化版 / 去 3 和 4 的作废牌本来就不在场上，自然不计入。
     公共听用牌 / 超级万能牌是额外多出来的牌（带 ting 标记），单独作为一项计数，不混进它的牌面点数。 */
  function counter(g, excludeSeat) {
    if (!g || !g.hands) return null;
    var skip = (typeof excludeSeat === 'number' && excludeSeat >= 0 && excludeSeat < g.count) ? excludeSeat : -1;
    var ranks = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
    var cnt = {}, i;
    for (i = 0; i < ranks.length; i++) cnt[ranks[i]] = 0;
    var pub = 0, sup = 0, pool = [];
    for (i = 0; i < g.count; i++) {
      if (i === skip) continue;
      pool = pool.concat(g.hands[i] || []);
    }
    if (g.phase === 'bid' && g.bottom) pool = pool.concat(g.bottom);
    for (i = 0; i < pool.length; i++) {
      var c = pool[i];
      if (c.ting && c.sup) sup++;
      else if (c.ting) pub++;
      else if (cnt[c.r] !== undefined) cnt[c.r]++;
    }
    var items = [], total = 0;
    for (i = 0; i < ranks.length; i++) {
      var r = ranks[i];
      items.push({ key: r >= 16 ? (r === 17 ? 'jbig' : 'jsmall') : ('r' + r), kind: r >= 16 ? 'joker' : 'rank', r: r, label: rankName(r), count: cnt[r] });
      total += cnt[r];
    }
    if (g.tingType === 'super') { items.push({ key: 'ting', kind: 'ting', label: '超级', count: sup }); total += sup; }
    return { total: total, items: items, excluded: skip };
  }

  /* ---------------- 叫地主 / 抢地主 ----------------
     必叫地主（规则选项 forceCall 开启时生效，只在「叫地主」阶段判定）：
       手牌含王炸（大王 + 小王），或含四个 2（点数 2 的真牌 + 万能牌都算一张 2）。
       超级万能牌除了算一张 2，还能当作一张王：超级万能牌 + 大王 / 小王 即算王炸。
     返回 '' 表示不强制；'rocket' 表示王炸；'four2' 表示四个 2。 */
  function callForce(g, seat) {
    if (!g || !g.hands || !g.hands[seat]) return '';
    var op = g.opts || {};
    if (op.forceCall === false) return '';
    var hand = g.hands[seat], i, c;
    var twos = 0, wilds = 0, sup = 0, big = 0, small = 0;
    for (i = 0; i < hand.length; i++) {
      c = hand[i];
      if (isWild(g, c)) { wilds++; if (c.ting && c.sup) sup++; }
      else if (c.r === 15) twos++;
      else if (c.r === 16) small++;
      else if (c.r === 17) big++;
    }
    var rocket = g.count === 4
      ? (big >= 2 && small >= 2) || (sup >= 1 && (big + small >= 3)) || sup >= 2
      : (big >= 1 && small >= 1) || (sup >= 1 && (big + small >= 1)) || sup >= 2;
    if (rocket) return 'rocket';
    if (twos + wilds >= 4) return 'four2';
    return '';
  }

  function legalBids(g) {
    if (!g || g.phase !== 'bid') return [];
    if (g.bid.phase === 'score') {
      var acts = [], hi = g.bid.highest || 0, sc;
      for (sc = hi + 1; sc <= 3; sc++) acts.push(String(sc));
      if (isMatch2v2(g) || !callForce(g, g.bid.turn)) acts.push('pass');
      return acts;
    }
    if (g.bid.phase === 'call') return callForce(g, g.bid.turn) ? ['call'] : ['call', 'pass'];
    return g.bid.robs >= 8 ? ['pass'] : ['rob', 'pass'];
  }

  function finishBid(g) {
    var b = g.bid;
    var m22 = isMatch2v2(g);
    g.landlord = (g.count === 4 || m22) ? b.highestSeat : b.lastBidder;
    if (m22 && (g.landlord === 0 || g.landlord === 2)) {
      /* JJ 搭档赛换位：1/3 号位叫到地主时，其同队队友下场观战，对方原观战者顶上空出的农民位（保证两名农民同队） */
      var mateSeat = 2 - g.landlord;
      var outId = g.seatPlayer[mateSeat];
      var inId = g.benchPlayer;
      g.seatPlayer[mateSeat] = inId;
      g.benchPlayer = outId;
      g.match.benchName = g.match.players[outId].name;
      refreshSeatNames(g);
      addLog(g, '换位：' + g.match.players[outId].name + ' 下场观战（看地主 ' + g.match.players[g.seatPlayer[g.landlord]].name + ' 的牌），' + g.match.players[inId].name + ' 顶替 ' + ['1', '2', '3'][mateSeat] + ' 号位成为农民');
    }
    g.turn = g.landlord;
    g.hands[g.landlord] = sortCards(g.hands[g.landlord].concat(g.bottom));
    /* 天地癞子：叫地主阶段结束、正式进入出牌阶段前，再抽一个与第一个不同点数的癞子 */
    if (g.rule === 'ting' && g.tingType === 'tiandi' && g.ting && g.ting.ranks.length < 2) {
      var r1 = g.ting.ranks[0], rs = [], i0;
      for (i0 = 3; i0 <= 15; i0++) if (i0 !== r1) rs.push(i0);
      var pool = [], h0, c0;
      for (h0 = 0; h0 < g.hands.length; h0++) for (var j0 = 0; j0 < g.hands[h0].length; j0++) {
        c0 = g.hands[h0][j0];
        if (c0.s < 4 && c0.r !== r1) pool.push(c0);
      }
      if (pool.length) {
        var pick0 = pool[Math.floor(Math.random() * pool.length)];
        g.ting.ranks.push(pick0.r);
        g.ting.card2 = pick0;
      } else {
        var r2 = rs[Math.floor(Math.random() * rs.length)];
        g.ting.ranks.push(r2);
        g.ting.card2 = { r: r2, s: 0 };
      }
      addLog(g, '天地癞子第二个点数：' + rankName(g.ting.ranks[1]) + '（该点数所有牌成为万能牌）');
    }
    if (m22) {
      g.bidScore = b.highest || 1;
      g.base = g.bidScore;
      g.mult = 1;              /* 2V2：倍率按「份数」累加，每个炸弹 / 春天 / 反春 +1 份 (= +叫分) */
      g.bonusCount = 0;
    } else if (g.count === 4 && b.highest > 0) g.mult = b.highest;   /* 叫分即底分倍数 */
    g.phase = 'play';
    g.last = null; g.passes = 0;
    g.shown = [];
    for (var i = 0; i < g.count; i++) g.shown.push(null);
    addLog(g, g.names[g.landlord] + ' 成为地主，底牌 ' + g.bottom.map(cardLabel).join(' '));
    if (g.hs) g.hs = { stage: 'handoff', seat: g.landlord };
  }

  function bid(g, seat, act) {
    if (!g || g.phase !== 'bid') return { ok: false, err: '不在叫地主阶段' };
    if (seat !== g.bid.turn) return { ok: false, err: '还没轮到你' };
    if (typeof act === 'number') act = String(act);
    var acts = legalBids(g);
    if (acts.indexOf(act) < 0) {
      if (g.bid.phase === 'call' && act === 'pass' && callForce(g, g.bid.turn)) {
        return { ok: false, err: (callForce(g, g.bid.turn) === 'rocket' ? '手牌含王炸' : '手牌含四个 2') + '，按规则必须叫地主' };
      }
      if (g.bid.phase === 'score' && act === 'pass' && callForce(g, g.bid.turn)) {
        return { ok: false, err: (callForce(g, g.bid.turn) === 'rocket' ? '手牌含王炸' : '手牌含四个 2') + '，按规则必须叫分' };
      }
      return { ok: false, err: '当前不能这样叫' };
    }
    var b = g.bid, nm = g.names[seat];
    var multBefore = g.mult;
    if (b.phase === 'score') {
      var score = 0;
      if (act !== 'pass') score = Number(act);
      if (act === 'pass') {
        addLog(g, nm + ' 不叫');
      } else {
        b.highest = score; b.highestSeat = seat;
        addLog(g, nm + ' 叫 ' + score + ' 分');
      }
      b.acted++;
      var scoreTxt = nm + (act === 'pass' ? ' 不叫' : (' 叫 ' + score + ' 分'));
      if (b.highest === 3 || b.acted >= g.count) {
        if (b.highestSeat < 0) return { ok: true, redeal: true };
        finishBid(g);
      } else {
        b.turn = nextSeat(g, seat);
        if (g.hs && g.phase === 'bid') g.hs = { stage: 'handoff', seat: b.turn };
      }
      pushReplay(g, {
        kind: 'bid', seat: seat, act: act, multBefore: multBefore, multAfter: g.mult,
        text: scoreTxt
      });
      return { ok: true };
    }
    if (b.phase === 'call') {
      if (act === 'call') {
        b.phase = 'rob'; b.caller = seat; b.lastBidder = seat; b.turn = nextSeat(g, seat); b.passes = 0;
        addLog(g, nm + ' 叫地主');
      } else {
        addLog(g, nm + ' 不叫');
        b.passes++;
        if (b.passes >= g.count) return { ok: true, redeal: true };
        b.turn = nextSeat(g, seat);
      }
    } else {
      if (act === 'rob') {
        b.robs++; g.mult *= 2; b.lastBidder = seat; b.turn = nextSeat(g, seat);
        addLog(g, nm + ' 抢地主（倍数 ×2）');
      } else {
        addLog(g, nm + ' 不抢');
        b.turn = nextSeat(g, seat);
      }
      if (b.turn === b.lastBidder) finishBid(g);
    }
    if (g.hs && g.phase === 'bid') g.hs = { stage: 'handoff', seat: g.bid.turn };
    pushReplay(g, {
      kind: 'bid', seat: seat, act: act, multBefore: multBefore, multAfter: g.mult,
      text: nm + (act === 'call' ? ' 叫地主' : (act === 'rob' ? ' 抢地主（倍数 ×2）' : (b.phase === 'call' ? ' 不叫' : ' 不抢')))
    });
    return { ok: true };
  }

  /* 同屏：点击「我已就位」后亮出当前行动者的手牌 */
  function hotseatReady(g) {
    if (!g || !g.hs || g.hs.stage !== 'handoff') return false;
    g.hs = { stage: 'look', seat: g.hs.seat };
    return true;
  }

  /* ---------------- 出牌 ---------------- */
  function canPlay(g, seat, cardIds, pref) {
    if (!g || g.phase !== 'play') return { ok: false, err: '当前不能出牌' };
    if (seat !== g.turn) return { ok: false, err: '还没轮到你出牌' };
    if (!cardIds || !cardIds.length) return { ok: false, err: '请先选牌' };
    var hand = g.hands[seat], map = {}, i;
    for (i = 0; i < hand.length; i++) map[hand[i].id] = hand[i];
    var cards = [], used = {};
    for (i = 0; i < cardIds.length; i++) {
      var cid = cardIds[i];
      if (!map[cid]) return { ok: false, err: '手牌里没有这张牌' };
      if (used[cid]) continue;
      used[cid] = 1; cards.push(map[cid]);
    }
    var interps = analyze(g, cards);
    if (!interps.length) return { ok: false, err: '牌型不符合规则' };
    var prev = g.last ? g.last.interp : null;
    var cands = pickBeating(interps, prev);
    if (!cands.length) return { ok: false, err: '管不上上家的牌' };
    var chosen = cands[0];
    if (pref === 'pair') {
      var pr = cands.filter(function (it) { return it.tier === 0 && it.type === 'pair'; })[0];
      if (pr) chosen = pr;
    } else if (pref === 'bomb') {
      var bm = cands.filter(function (it) { return it.type === 'bomb' && it.joker === 2; })[0];
      if (bm) chosen = bm;
    }
    return { ok: true, interp: chosen, interps: cands, cards: cards };
  }

  function play(g, seat, cardIds, pref) {
    var chk = canPlay(g, seat, cardIds, pref);
    if (!chk.ok) return chk;
    var set = {}, i;
    for (i = 0; i < chk.cards.length; i++) set[chk.cards[i].id] = 1;
    g.hands[seat] = g.hands[seat].filter(function (c) { return !set[c.id]; });
    var it = chk.interp, multBefore = g.mult;
    g.last = { seat: seat, cards: chk.cards, interp: it };
    g.passes = 0;
    g.shown = [];
    for (i = 0; i < g.count; i++) g.shown.push(null);
    g.shown[seat] = { kind: 'play', cards: chk.cards, interp: it };
    var nm = g.names[seat];
    var m22Play = isMatch2v2(g);
    var bombTxt = '';
    if (it.tier > 0) {
      if (m22Play) {
        g.bonusCount = (g.bonusCount || 0) + 1;
        g.mult = (g.mult || 1) + 1;
        g.teamPlays = g.teamPlays || [0, 0];
        bombTxt = '（炸弹 / 王炸 加 ' + g.bidScore + ' 分）';
      } else {
        g.mult *= 2;
        bombTxt = '（炸弹翻倍 ×2）';
      }
      addLog(g, nm + ' 出 ' + playDesc(it) + (m22Play ? bombTxt : '（炸弹翻倍 ×2）'));
    } else {
      addLog(g, nm + ' 出 ' + playDesc(it));
    }
    if (seat === g.landlord) g.landPlays++; else g.farmPlays++;
    if (!g.teamPlays) g.teamPlays = [0, 0];
    g.teamPlays[seat % 2]++;
    if (!g.hands[seat].length) {
      settle(g, seat);
      pushReplay(g, {
        kind: 'play', seat: seat, ids: chk.cards.map(function (c) { return c.id; }),
        desc: playDesc(it), multBefore: multBefore, multAfter: g.mult,
        text: g.names[seat] + ' 出 ' + playDesc(it) + bombTxt
      });
      return { ok: true, interp: it };
    }
    g.turn = nextSeat(g, seat);
    if (g.hs) g.hs = { stage: 'handoff', seat: g.turn };
    pushReplay(g, {
      kind: 'play', seat: seat, ids: chk.cards.map(function (c) { return c.id; }),
      desc: playDesc(it), multBefore: multBefore, multAfter: g.mult,
      text: g.names[seat] + ' 出 ' + playDesc(it) + bombTxt
    });
    return { ok: true, interp: it };
  }

  function pass(g, seat) {
    if (!g || g.phase !== 'play') return { ok: false, err: '当前不能不出' };
    if (seat !== g.turn) return { ok: false, err: '还没轮到你' };
    if (!g.last) return { ok: false, err: '你是本轮首出，必须出牌' };
    var multBefore = g.mult;
    g.passes++;
    g.shown[seat] = { kind: 'pass' };
    addLog(g, g.names[seat] + ' 不要');
    g.turn = nextSeat(g, seat);
    if (g.passes >= g.count - 1) { g.last = null; g.passes = 0; }   /* 其余人都不要：出牌者重新领出 */
    if (g.hs) g.hs = { stage: 'handoff', seat: g.turn };
    pushReplay(g, {
      kind: 'pass', seat: seat, multBefore: multBefore, multAfter: g.mult,
      text: g.names[seat] + ' 不要'
    });
    return { ok: true };
  }

  function settle(g, seat) {
    var i;
    if (isMatch2v2(g)) {
      /* 比赛 2V2：地主 1 人 vs 农民 2 人（同队）；按红蓝双方计分，农民不双倍；底分 = 叫分，每个炸弹 / 春天 / 反春各 +1 份底分 */
      var llm = seat === g.landlord;
      g.winner = seat;
      g.winSide = llm ? 'landlord' : 'farmer';
      var landTeam = teamOf(g, g.landlord);
      var winTeamM = llm ? landTeam : (1 - landTeam);
      g.winTeam = winTeamM;
      if (llm && g.farmPlays === 0) { g.spring = true; g.mult += 1; g.bonusCount = (g.bonusCount || 0) + 1; }
      if (!llm && g.landPlays <= 1) { g.antiSpring = true; g.mult += 1; g.bonusCount = (g.bonusCount || 0) + 1; }
      var unitM = g.base * g.mult;
      var pdM = [];
      for (i = 0; i < g.match.players.length; i++) {
        pdM.push(g.match.players[i].team === winTeamM ? unitM : -unitM);
      }
      g.playerDeltas = pdM;
      var dM = [];
      for (i = 0; i < g.count; i++) dM.push(g.match.players[identityOfSeat(g, i)].team === winTeamM ? unitM : -unitM);
      g.deltas = dM;
      g.delta = dM[0];
      g.teamDeltas = [
        winTeamM === 0 ? unitM : -unitM,
        winTeamM === 1 ? unitM : -unitM
      ];
      g.phase = 'over';
      g.hs = null;
      recordMatchRound(g, pdM);
      addLog(g, teamLabel(g, winTeamM) + '（' + teamNames(g, winTeamM) + '）获胜！叫分 ' + g.bidScore + ' × ' + g.mult + ' 份 = ' + unitM + ' 分（每炸 / 春天各加 ' + g.bidScore + ' 分，不翻倍）');
      if (g.spring) addLog(g, '春天：农民一张没出，加 ' + g.bidScore + ' 分');
      if (g.antiSpring) addLog(g, '反春：地主只出了第一手，加 ' + g.bidScore + ' 分');
      return;
    }
    if (g.count === 4 && g.fourMode === '2v2') {
      /* 2 打 2：对家一队，任意一人先出完其队伍获胜；赢队各 +stake，输队各 -stake；输队一张没出算春天 ×2 */
      var wt = seat % 2, lt = 1 - wt;
      g.winner = seat;
      g.winSide = 'team';
      g.winTeam = wt;
      if (!g.teamPlays) g.teamPlays = [0, 0];
      g.spring = g.teamPlays[lt] === 0;
      if (g.spring) g.mult *= 2;
      var stake2 = g.base * g.mult, d2 = [];
      for (i = 0; i < g.count; i++) d2.push(i % 2 === wt ? stake2 : -stake2);
      g.deltas = d2;
      g.delta = d2[0];
      g.antiSpring = false;
      g.phase = 'over';
      g.hs = null;
      addLog(g, teamNames(g, wt) + ' 队（' + g.names[seat] + ' 先出完）获胜！');
      if (g.spring) addLog(g, '春天：对方一张没出，倍数 ×2');
      return;
    }
    var ll = seat === g.landlord;
    g.winner = seat;
    g.winSide = ll ? 'landlord' : 'farmer';
    if (ll && g.farmPlays === 0) { g.spring = true; g.mult *= 2; }
    if (!ll && g.landPlays <= 1) { g.antiSpring = true; g.mult *= 2; }
    var stake = g.base * g.mult;
    var deltas = [];
    for (i = 0; i < g.count; i++) deltas.push(0);
    if (g.count === 2) {
      var winSeat0 = (g.landlord === 0) === ll;
      deltas[0] = winSeat0 ? stake : -stake;
      deltas[1] = -deltas[0];
    } else {
      var llUnits = g.count === 4 ? 3 : 2;
      deltas[g.landlord] = ll ? stake * llUnits : -stake * llUnits;
      for (i = 0; i < g.count; i++) {
        if (i === g.landlord) continue;
        deltas[i] = ll ? -stake : stake;
      }
    }
    g.deltas = deltas;
    g.delta = deltas[0];
    g.phase = 'over';
    g.hs = null;
    if (matchOn(g) && g.match.format === '3p') {
      g.playerDeltas = deltas.slice();
      recordMatchRound(g, g.playerDeltas);
    }
    addLog(g, '地主 ' + g.names[g.landlord] + (ll ? ' 先出完手牌 —— 地主胜！' : ' 的对手先出完手牌 —— 农民胜！'));
    if (g.spring) addLog(g, '春天：农民一张没出，倍数 ×2');
    if (g.antiSpring) addLog(g, '反春：地主只出了第一手，倍数 ×2');
    if (isArena(g)) recordArenaRound(g);
  }

  /* ---------------- 存档 ---------------- */
  function state() { return G; }
  function snapshot() { return G ? clone(G) : null; }
  function restore(snap) {
    if (!snap || typeof snap !== 'object') return false;
    G = snap;
    if (G.hs && G.phase !== 'over') G.hs = { stage: 'handoff', seat: G.phase === 'bid' ? G.bid.turn : G.turn };
    if (G.mode === 'hotseat' && !G.hs && G.phase !== 'over') G.hs = { stage: 'handoff', seat: G.phase === 'bid' ? G.bid.turn : G.turn };
    if (!G.replay || !G.replay.initial) { try { resetReplay(G); } catch (e) {} }
    return true;
  }
  function clear() { G = null; }

  return {
    SUIT: SUIT, TYPE_NAME: TYPE_NAME, TING_NAME: TING_NAME,
    rankName: rankName, cardLabel: cardLabel, playDesc: playDesc, rulesLabel: rulesLabel, tingDesc: tingDesc,
    teamOf: teamOf, teamOfIdentity: teamOfIdentity, sameTeam: sameTeam, teamNames: teamNames,
    teamColor: teamColor, teamLabel: teamLabel, isMatch2v2: isMatch2v2, matchOn: matchOn, isArena: isArena, arenaNextOpts: arenaNextOpts,
    identityOfSeat: identityOfSeat, seatOfIdentity: seatOfIdentity, viewSeatOfIdentity: viewSeatOfIdentity,
    newGame: newGame, state: state, snapshot: snapshot, restore: restore, clear: clear,
    resetReplay: resetReplay,
    nextSeat: nextSeat, legalBids: legalBids, bid: bid, hotseatReady: hotseatReady,
    analyze: analyze, beats: beats, canPlay: canPlay, play: play, pass: pass,
    isWild: isWild, detectExact: detectExact, counter: counter, callForce: callForce
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Engine;