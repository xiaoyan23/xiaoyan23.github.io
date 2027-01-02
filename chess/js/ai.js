/* ============ 中国象棋 · AI（轻松 / 普通 / 老手 / 大师） ============ */
/* 接口：AI.chooseMove(state, difficulty) → {from, to} | null（无合法着法时）
   easy   ：贪心吃子 + 大幅随机扰动，会送子
   normal ：负极大 alpha-beta，深度 2
   hard   ：深度 4 迭代加深 alpha-beta + MVV-LVA 排序 + 吃子静态搜索，限时 ≤2 秒
   master ：深度 5 + 开局库，中盘强攻更强，限时 ≤2.8 秒
   puzzle ：残局专用强防守，深度 5 + 吃子静态搜索 5 层，优先拖延将死并寻找反击，限时 ≤2.2 秒 */
var AI = (function () {
  'use strict';

  /* 常见开局库（标准记谱；用于大师档选着与对局内开局识别） */
  var OPENINGS = [
    { name: '中炮对屏风马', moves: ['炮二平五', '马8进7', '马二进三', '车9平8', '车一平二', '卒7进1'] },
    { name: '中炮对单提马', moves: ['炮二平五', '马2进3', '马二进三', '车1平2', '车一平二', '马8进9'] },
    { name: '中炮对反宫马', moves: ['炮二平五', '马2进3', '马二进三', '炮8平6', '车一平二', '马8进7'] },
    { name: '飞相局', moves: ['相三进五', '马8进7', '马二进三', '车9平8', '车一平二', '卒7进1'] },
    { name: '仙人指路', moves: ['兵七进一', '卒3进1', '马二进三', '马8进7', '车一平二', '车9平8'] },
    { name: '过宫炮', moves: ['炮二平六', '马8进7', '马二进三', '车9平8', '车一平二', '卒7进1'] },
    { name: '起马局', moves: ['马二进三', '卒7进1', '兵七进一', '马8进7', '车一平二', '车9平8'] }
  ];

  function identifyOpening(notes) {
    if (!notes || !notes.length) return '';
    var best = '';
    for (var i = 0; i < OPENINGS.length; i++) {
      var line = OPENINGS[i].moves;
      if (notes.length > line.length) continue;
      var ok = true;
      for (var j = 0; j < notes.length; j++) {
        if (line[j] !== notes[j]) { ok = false; break; }
      }
      if (ok && (!best || line.length > best.moves.length)) best = OPENINGS[i];
    }
    return best ? best.name : '';
  }

  function bookMove(state, side) {
    if (!state || state.puzzle) return null;
    var cfgBoard = state.cfg && state.cfg.board;
    if (cfgBoard) {
      for (var bi = 0; bi < 90; bi++) if (cfgBoard[bi] !== Engine.INITIAL[bi]) return null;
    }
    var hist = state.history || [];
    if (hist.length >= 10) return null;
    var pos;
    try { pos = Engine.replayAt(hist, hist.length); } catch (e) { return null; }
    var notes = pos.history.map(function (h) { return h.notation; });
    var lines = [];
    for (var i = 0; i < OPENINGS.length; i++) {
      var line = OPENINGS[i].moves;
      if (notes.length >= line.length) continue;
      var ok = true;
      for (var j = 0; j < notes.length; j++) {
        if (line[j] !== notes[j]) { ok = false; break; }
      }
      if (ok) lines.push(line);
    }
    if (!lines.length) return null;
    var pickLine = lines[Math.floor(Math.random() * lines.length)];
    var target = pickLine[notes.length];
    var legal = Engine.legalMoves(state, side);
    for (var k = 0; k < legal.length; k++) {
      if (Engine.notation(state, legal[k].from, legal[k].to) === target) {
        return { from: legal[k].from, to: legal[k].to };
      }
    }
    return null;
  }

  var VAL = { k: 0, r: 900, n: 400, c: 400, b: 200, a: 200, p: 100 };
  var MATE = 1000000;

  function inBounds(r, c) { return r >= 0 && r < 10 && c >= 0 && c < 9; }

  /* 马 / 炮活跃度（粗略、廉价） */
  function mobility(pos, i) {
    var b = pos.board, r = Math.floor(i / 9), c = i % 9, t = b[i] ? b[i].toLowerCase() : '';
    var n = 0, j, rr, cc;
    if (t === 'n') {
      var H = [[-2, -1], [-2, 1], [2, -1], [2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2]];
      for (j = 0; j < 8; j++) {
        rr = r + H[j][0]; cc = c + H[j][1];
        if (!inBounds(rr, cc)) continue;
        var lr = Math.abs(H[j][0]) === 2 ? r + H[j][0] / 2 : r;
        var lc = Math.abs(H[j][1]) === 2 ? c + H[j][1] / 2 : c;
        if (b[lr * 9 + lc]) continue;
        var d = b[rr * 9 + cc];
        if (!d || d.toLowerCase() !== 'k') n++;
      }
    } else if (t === 'c') {
      var D = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (j = 0; j < 4; j++) {
        rr = r + D[j][0]; cc = c + D[j][1];
        while (inBounds(rr, cc)) {
          var q = b[rr * 9 + cc];
          if (q) break;
          n++;
          rr += D[j][0]; cc += D[j][1];
        }
      }
    }
    return n;
  }

  /* 局面评估：从 side 视角返回分值；含子力、过河兵与中心加成、马炮活跃度 */
  function evaluate(pos, side) {
    var b = pos.board, s = 0, i, p, sd, t, v, r, c;
    for (i = 0; i < 90; i++) {
      p = b[i];
      if (!p) continue;
      sd = Engine.sideOf(p); t = Engine.typeOf(p);
      v = VAL[t];
      if (t === 'p') {
        r = Math.floor(i / 9); c = i % 9;
        var crossed = sd === 'r' ? r <= 4 : r >= 5;
        if (crossed) {
          v += 100;                                        /* 过河兵 */
          v += (sd === 'r' ? (4 - r) : (r - 5)) * 12;      /* 越深入越强 */
          if (c >= 3 && c <= 5) v += 15;                   /* 中路加成 */
        }
      } else if (t === 'n' || t === 'c') {
        v += mobility(pos, i) * (t === 'n' ? 4 : 2);       /* 马炮活跃度 */
      }
      s += (sd === side) ? v : -v;
    }
    return s;
  }

  function clonePos(pos) {
    return {
      board: pos.board.slice(),
      kings: { r: pos.kings.r, b: pos.kings.b },
      turn: pos.turn
    };
  }

  /* MVV-LVA 着法排序 */
  function orderMoves(pos, moves) {
    for (var i = 0; i < moves.length; i++) {
      var mv = moves[i];
      var victim = pos.board[mv.to];
      var att = pos.board[mv.from];
      var sc = 0;
      if (victim) sc += VAL[Engine.typeOf(victim)] * 10 - VAL[Engine.typeOf(att)];
      if (Engine.typeOf(att) === 'p') sc += 40;
      mv._s = sc;
    }
    moves.sort(function (a, b) { return b._s - a._s; });
    return moves;
  }

  function tick(ctx) {
    ctx.nodes++;
    if ((ctx.nodes & 511) === 0) {
      if (Date.now() >= ctx.deadline || ctx.nodes >= ctx.maxNodes) ctx.aborted = true;
    }
  }

  /* 吃子静态搜索：到顶先评估，只延伸吃子着法 */
  function quiesce(pos, alpha, beta, side, ply, ctx, depthLeft) {
    tick(ctx);
    if (ctx.aborted) return evaluate(pos, side);
    var stand = evaluate(pos, side);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (depthLeft <= 0 || ply > 40) return alpha;

    var moves = Engine.legalMoves(pos, side);
    if (moves.length === 0) return -MATE + ply;           /* 无子可动即负 */
    var caps = [], i;
    for (i = 0; i < moves.length; i++) if (pos.board[moves[i].to]) caps.push(moves[i]);
    orderMoves(pos, caps);
    for (i = 0; i < caps.length; i++) {
      var mv = caps[i];
      var u = Engine.make(pos, mv);
      var sc = -quiesce(pos, -beta, -alpha, Engine.enemy(side), ply + 1, ctx, depthLeft - 1);
      Engine.unmake(pos, mv, u);
      if (ctx.aborted) return alpha;
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  function negamax(pos, depth, alpha, beta, side, ply, ctx) {
    tick(ctx);
    if (ctx.aborted) return evaluate(pos, side);

    if (depth <= 0) {
      /* 顶点：被将军时生成着法以识别将死/困毙，否则直接静态搜索 */
      if (Engine.kingAttacked(pos, side)) {
        var ms = Engine.legalMoves(pos, side);
        if (ms.length === 0) return -MATE + ply;
      }
      return quiesce(pos, alpha, beta, side, ply, ctx, ctx.qmax);
    }

    var moves = Engine.legalMoves(pos, side);
    if (moves.length === 0) return -MATE + ply;           /* 将死 / 困毙均为负 */
    orderMoves(pos, moves);
    var best = -Infinity;
    for (var i = 0; i < moves.length; i++) {
      var mv = moves[i];
      var u = Engine.make(pos, mv);
      var sc = -negamax(pos, depth - 1, -beta, -alpha, Engine.enemy(side), ply + 1, ctx);
      Engine.unmake(pos, mv, u);
      if (ctx.aborted) return best === -Infinity ? evaluate(pos, side) : best;
      if (sc > best) best = sc;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  /* 根搜索：一层 alpha-beta，返回最佳着法与分数 */
  function rootSearch(pos, side, depth, ctx) {
    var moves = orderMoves(pos, Engine.legalMoves(pos, side));
    if (moves.length === 0) return { move: null, score: 0 };
    var alpha = -Infinity, bestMove = moves[0], bestScore = -Infinity;
    for (var i = 0; i < moves.length; i++) {
      var mv = moves[i];
      var u = Engine.make(pos, mv);
      var sc = -negamax(pos, depth - 1, -Infinity, -alpha, Engine.enemy(side), 1, ctx);
      Engine.unmake(pos, mv, u);
      if (ctx.aborted) return { move: null, score: 0 };   /* 本层未完成，丢弃 */
      /* 小幅随机扰动，避免局面重复，同时不影响强制杀着 */
      var cmp = sc + (Math.abs(sc) < MATE / 2 ? Math.random() * 10 : 0);
      if (cmp > bestScore) { bestScore = cmp; bestMove = mv; }
      if (sc > alpha) alpha = sc;
    }
    return { move: bestMove, score: bestScore };
  }

  /* 迭代加深：逐层加深，超时/超节点则保留上一层结果 */
  function searchBest(pos, side, maxDepth, ctx) {
    var best = null;
    for (var d = 1; d <= maxDepth; d++) {
      var r = rootSearch(pos, side, d, ctx);
      if (ctx.aborted) break;
      if (r.move) best = r.move;
      if (Math.abs(r.score) >= MATE - 1000) break;        /* 已找到强制杀着 */
    }
    return best;
  }

  /* 轻松：贪心吃子 + 大随机扰动，偶尔纯随机（会送子） */
  function chooseEasy(pos, moves) {
    if (Math.random() < 0.3) return pick(moves);
    var best = null, bestSc = -Infinity;
    for (var i = 0; i < moves.length; i++) {
      var mv = moves[i];
      var victim = pos.board[mv.to];
      var sc = (victim ? VAL[Engine.typeOf(victim)] * 3 : 0) + Math.random() * 550;
      if (sc > bestSc) { bestSc = sc; best = mv; }
    }
    return best || pick(moves);
  }

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function chooseMove(state, difficulty) {
    if (!state) return null;
    var side = state.turn;
    var moves = Engine.legalMoves(state, side);
    if (!moves.length) return null;

    if (difficulty === 'easy') {
      var em = chooseEasy(state, moves);
      return { from: em.from, to: em.to };
    }

    if (difficulty === 'master') {
      var bm = bookMove(state, side);
      if (bm) return bm;
    }
    var puzzle = difficulty === 'puzzle';
    var master = difficulty === 'master';
    var hard = difficulty === 'hard' || puzzle || master;
    var p = clonePos(state);
    var ctx = {
      nodes: 0, aborted: false, qmax: puzzle ? 5 : (master ? 5 : (hard ? 4 : 2)),
      deadline: Date.now() + (puzzle ? 2200 : (master ? 2800 : (hard ? 1700 : 1200))),
      maxNodes: puzzle ? 900000 : (master ? 950000 : (hard ? 500000 : 120000))
    };
    var best = searchBest(p, side, puzzle ? 5 : (master ? 5 : (hard ? 4 : 2)), ctx);
    if (!best) best = pick(moves);
    return { from: best.from, to: best.to };
  }

  return {
    chooseMove: chooseMove,
    evaluate: evaluate,
    OPENINGS: OPENINGS,
    identifyOpening: identifyOpening,
    VAL: VAL, MATE: MATE
  };
})();
