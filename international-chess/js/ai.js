/* ============ 国际象棋 · 本地 AI（alpha-beta + 子力位置评估） ============
   四档：easy 轻松（浅层 + 随机扰动）/ normal 普通（2 层 + 静态搜索）/ hard 老手（迭代加深 3–4 层）
        / master 大师（迭代加深至多 6 层 + 静态搜索，单步上限约 2.6 秒）
   另有 analyze(s, depth, budget) 供复盘评估使用（浅层搜索返回该局面走子方视角分值）。
   纯本地计算，有节点与时间上限，避免卡住页面。 */
var AI = (function () {
  'use strict';

  var VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };
  var MATE = 100000, CAP = 99000;
  function clampCap(v) { return v < -CAP ? -CAP : v > CAP ? CAP : v; }

  /* 白方视角位置分表（a8=0 … h1=63），黑方用 sq^56 镜像 */
  var PST = {
    P: [
      0,0,0,0,0,0,0,0,
      50,50,50,50,50,50,50,50,
      10,10,20,30,30,20,10,10,
      5,5,10,27,27,10,5,5,
      0,0,0,22,22,0,0,0,
      5,-5,-10,0,0,-10,-5,5,
      5,10,10,-20,-20,10,10,5,
      0,0,0,0,0,0,0,0
    ],
    N: [
      -50,-40,-30,-30,-30,-30,-40,-50,
      -40,-20,0,0,0,0,-20,-40,
      -30,0,10,15,15,10,0,-30,
      -30,5,15,20,20,15,5,-30,
      -30,0,15,20,20,15,0,-30,
      -30,5,10,15,15,10,5,-30,
      -40,-20,0,5,5,0,-20,-40,
      -50,-40,-30,-30,-30,-30,-40,-50
    ],
    B: [
      -20,-10,-10,-10,-10,-10,-10,-20,
      -10,0,0,0,0,0,0,-10,
      -10,0,5,10,10,5,0,-10,
      -10,5,5,10,10,5,5,-10,
      -10,0,10,10,10,10,0,-10,
      -10,10,10,10,10,10,10,-10,
      -10,5,0,0,0,0,5,-10,
      -20,-10,-10,-10,-10,-10,-10,-20
    ],
    R: [
      0,0,0,0,0,0,0,0,
      5,10,10,10,10,10,10,5,
      -5,0,0,0,0,0,0,-5,
      -5,0,0,0,0,0,0,-5,
      -5,0,0,0,0,0,0,-5,
      -5,0,0,0,0,0,0,-5,
      -5,0,0,0,0,0,0,-5,
      0,0,0,5,5,0,0,0
    ],
    Q: [
      -20,-10,-10,-5,-5,-10,-10,-20,
      -10,0,0,0,0,0,0,-10,
      -10,0,5,5,5,5,0,-10,
      -5,0,5,5,5,5,0,-5,
      0,0,5,5,5,5,0,-5,
      -10,5,5,5,5,5,0,-10,
      -10,0,5,0,0,0,0,-10,
      -20,-10,-10,-5,-5,-10,-10,-20
    ],
    K: [
      -30,-40,-40,-50,-50,-40,-40,-30,
      -30,-40,-40,-50,-50,-40,-40,-30,
      -30,-40,-40,-50,-50,-40,-40,-30,
      -30,-40,-40,-50,-50,-40,-40,-30,
      -20,-30,-30,-40,-40,-30,-30,-20,
      -10,-20,-20,-20,-20,-20,-20,-10,
      20,20,0,0,0,0,20,20,
      20,30,10,0,0,10,30,20
    ]
  };

  function evaluate(s) {
    var b = s.board, score = 0, bishops = { w: 0, b: 0 }, p, t, c, sq;
    for (sq = 0; sq < 64; sq++) {
      p = b[sq];
      if (!p) continue;
      t = Engine.typeOf(p); c = Engine.colorOf(p);
      var v = VAL[t] + PST[t][c === 'w' ? sq : (sq ^ 56)];
      score += c === 'w' ? v : -v;
      if (t === 'B') bishops[c]++;
    }
    if (bishops.w >= 2) score += 30;
    if (bishops.b >= 2) score -= 30;
    /* 简单残局：王更靠近中心 */
    if (score > -400 && score < 400) {
      var wk = s.ksq.w, bk = s.ksq.b;
      var wr = Engine.rowOf(wk), wc = Engine.colOf(wk), br = Engine.rowOf(bk), bc = Engine.colOf(bk);
      score += (7 - Math.abs(3.5 - wr) - Math.abs(3.5 - wc)) * 3;
      score -= (7 - Math.abs(3.5 - br) - Math.abs(3.5 - bc)) * 3;
    }
    return s.turn === 'w' ? score : -score;
  }

  function moveScore(m, killer) {
    var sc = 0;
    if (m.captured) sc += 10 * VAL[Engine.typeOf(m.captured)] - VAL[Engine.typeOf(m.piece)];
    if (m.promo) sc += VAL[Engine.typeOf(m.promo)] - VAL.P;
    if (m.flags & Engine.CASTLE_K) sc += 40;
    if (m.flags & Engine.CASTLE_Q) sc += 30;
    if (killer && killer.from === m.from && killer.to === m.to) sc += 2000;
    return sc;
  }

  function ordered(s, moves, killer) {
    return moves.slice().sort(function (a, b) { return moveScore(b, killer) - moveScore(a, killer); });
  }

  function searchQuiet(s, alpha, beta, qleft, ply, ctx) {
    ctx.nodes++;
    if ((ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) { ctx.abort = true; return alpha; }
    var ms = Engine.legalMoves(s, null, s.turn);
    if (!ms.length) return Engine.inCheck(s, s.turn) ? -MATE + ply : 0;
    if (s.half >= 100) return 0;
    var stand = clampCap(evaluate(s));
    if (stand >= beta) return clampCap(beta);
    if (stand > alpha) alpha = Math.max(alpha, stand);
    if (qleft <= 0) return clampCap(alpha);
    var caps = [];
    for (var i = 0; i < ms.length; i++) if (ms[i].captured || ms[i].promo) caps.push(ms[i]);
    caps = ordered(s, caps, null);
    for (i = 0; i < caps.length; i++) {
      Engine.make(s, caps[i]);
      var sc = -searchQuiet(s, -beta, -alpha, qleft - 1, ply + 1, ctx);
      Engine.unmake(s);
      if (ctx.abort) return clampCap(alpha);
      if (sc >= beta) return clampCap(beta);
      if (sc > alpha) alpha = Math.max(alpha, sc);
    }
    return clampCap(alpha);
  }

  function negamax(s, depth, alpha, beta, ply, ctx) {
    ctx.nodes++;
    if ((ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) { ctx.abort = true; return 0; }
    var ms = Engine.legalMoves(s, null, s.turn);
    if (!ms.length) return Engine.inCheck(s, s.turn) ? -MATE + ply : 0;
    if (s.half >= 100) return 0;
    if (depth <= 0) return ctx.useQuiet ? searchQuiet(s, alpha, beta, 4, ply, ctx) : clampCap(evaluate(s));

    ms = ordered(s, ms, ctx.killers[ply]);
    var best = -MATE - 1;
    for (var i = 0; i < ms.length; i++) {
      Engine.make(s, ms[i]);
      var sc = -negamax(s, depth - 1, -beta, -alpha, ply + 1, ctx);
      Engine.unmake(s);
      if (ctx.abort) return 0;
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) {
        if (!ms[i].captured && !ms[i].promo) ctx.killers[ply] = ms[i];
        break;
      }
    }
    return best;
  }

  function rootSearch(s, depth, ctx, noise) {
    var ms = ordered(s, Engine.legalMoves(s, null, s.turn), ctx.killers[0]);
    if (!ms.length) return { move: null, score: 0 };
    var bestMove = ms[0], bestScore = -MATE - 1;
    var alpha = -MATE - 1, beta = MATE + 1;
    for (var i = 0; i < ms.length; i++) {
      Engine.make(s, ms[i]);
      var sc = -negamax(s, depth - 1, -beta, -alpha, 1, ctx);
      Engine.unmake(s);
      if (ctx.abort) break;
      if (noise) sc += Math.floor(Math.random() * noise) - Math.floor(noise / 2);
      if (sc > bestScore || (sc === bestScore && Math.abs(sc) < MATE - 500 && Math.random() < 0.25)) {
        bestScore = sc; bestMove = ms[i];
      }
      if (sc > alpha) alpha = sc;
    }
    return { move: ctx.abort ? null : bestMove, score: bestScore };
  }

  function bestMove(s, difficulty) {
    var ms = Engine.legalMoves(s, null, s.turn);
    if (!ms.length) return null;
    var cfg = {
      easy:   { maxDepth: 1, budget: 250,  quiet: false, noise: 90 },
      normal: { maxDepth: 2, budget: 450,  quiet: true,  noise: 12 },
      hard:   { maxDepth: 4, budget: 1100, quiet: true,  noise: 0 },
      master: { maxDepth: 6, budget: 2600, quiet: true,  noise: 0 }
    }[difficulty] || { maxDepth: 2, budget: 450, quiet: true, noise: 12 };

    var ctx = {
      nodes: 0, deadline: Date.now() + cfg.budget, abort: false,
      useQuiet: cfg.quiet, killers: []
    };
    var result = null;
    for (var d = 1; d <= cfg.maxDepth; d++) {
      var r = rootSearch(s, d, ctx, cfg.noise);
      if (ctx.abort) break;
      result = r;
      if (Math.abs(r.score) > MATE - 100) break;
    }
    return result && result.move ? result.move : ms[Math.floor(Math.random() * ms.length)];
  }

  /* 复盘评估用：返回当前走子方视角的最佳分值与最佳着法（浅层 + 静态搜索，带时间上限） */
  function analyze(s, depth, budget) {
    var ms = Engine.legalMoves(s, null, s.turn);
    if (!ms.length) return { move: null, score: -MATE };   /* 将死或困毙均判负 */
    var ctx = { nodes: 0, deadline: Date.now() + (budget || 60), abort: false, useQuiet: true, killers: [] };
    var result = null;
    for (var d = 1; d <= (depth || 2); d++) {
      var r = rootSearch(s, d, ctx, 0);
      if (ctx.abort) break;
      result = r;
      if (Math.abs(r.score) > MATE - 100) break;
    }
    return { move: result && result.move ? result.move : ms[0], score: result ? clampCap(result.score) : clampCap(evaluate(s)) };
  }

  return { bestMove: bestMove, evaluate: evaluate, analyze: analyze, VAL: VAL };
})();
