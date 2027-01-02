/* ============ 五子棋 · AI（连子模式打分 + 有界搜索） ============ */
var AI = (function () {
  'use strict';

  var N = 15;
  var DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
  var WIN = 10000000;      /* 终局分：连五 */
  var OPEN4 = 120000;      /* 活四分界（见 lineScore） */

  function inB(x, y) { return x >= 0 && x < N && y >= 0 && y < N; }

  /* 视 (x,y) 处为 color 子时，沿 (dx,dy) 方向的连子数与开口数（该点可为空） */
  function runInfo(b, x, y, color, dx, dy) {
    var n = 1, open = 0;
    var cx = x + dx, cy = y + dy;
    while (inB(cx, cy) && b[cy * N + cx] === color) { n++; cx += dx; cy += dy; }
    if (inB(cx, cy) && b[cy * N + cx] === 0) open++;
    cx = x - dx; cy = y - dy;
    while (inB(cx, cy) && b[cy * N + cx] === color) { n++; cx -= dx; cy -= dy; }
    if (inB(cx, cy) && b[cy * N + cx] === 0) open++;
    return { n: n, open: open };
  }

  /* 单方向威胁分 */
  function lineScore(info) {
    var n = info.n, o = info.open;
    if (n >= 5) return 1000000;                 /* 连五（含长连） */
    if (n === 4) return o === 2 ? OPEN4 : o === 1 ? 12000 : 0;   /* 活四 / 冲四 */
    if (n === 3) return o === 2 ? 9000 : o === 1 ? 700 : 0;      /* 活三 / 眠三 */
    if (n === 2) return o === 2 ? 450 : o === 1 ? 60 : 0;
    if (n === 1) return o === 2 ? 25 : o === 1 ? 6 : 0;
    return 0;
  }

  /* 假想在 (x,y) 落 color 子的四方向合计分 */
  function pointScore(b, x, y, color) {
    var s = 0;
    for (var d = 0; d < 4; d++) s += lineScore(runInfo(b, x, y, color, DIRS[d][0], DIRS[d][1]));
    return s;
  }

  /* (x,y) 实际落 color 子后是否 ≥5 连 */
  function makesFive(b, x, y, color) {
    for (var d = 0; d < 4; d++) {
      var dx = DIRS[d][0], dy = DIRS[d][1];
      var n = 1;
      var cx = x + dx, cy = y + dy;
      while (inB(cx, cy) && b[cy * N + cx] === color) { n++; cx += dx; cy += dy; }
      cx = x - dx; cy = y - dy;
      while (inB(cx, cy) && b[cy * N + cx] === color) { n++; cx -= dx; cy -= dy; }
      if (n >= 5) return true;
    }
    return false;
  }

  /* 候选点：已有棋子周围 dist 格内的空点；空盘返回天元 */
  function genCandidates(b, dist) {
    var any = false, i;
    for (i = 0; i < N * N; i++) if (b[i]) { any = true; break; }
    if (!any) return [{ x: 7, y: 7 }];
    var out = [];
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        if (b[y * N + x] !== 0) continue;
        var near = false;
        for (var dy = -dist; dy <= dist && !near; dy++) {
          for (var dx = -dist; dx <= dist; dx++) {
            var nx = x + dx, ny = y + dy;
            if (!inB(nx, ny)) continue;
            if (b[ny * N + nx] !== 0) { near = true; break; }
          }
        }
        if (near) out.push({ x: x, y: y });
      }
    }
    if (!out.length) {
      for (i = 0; i < N * N; i++) if (!b[i]) out.push({ x: i % N, y: (i / N) | 0 });
    }
    return out;
  }

  /* 判断 color 在 (x,y) 落子后，该方向是否形成「活四」（4 连且两端全开） */
  function makesOpen4(b, x, y, color) {
    for (var d = 0; d < 4; d++) {
      var info = runInfo(b, x, y, color, DIRS[d][0], DIRS[d][1]);
      if (info.n === 4 && info.open === 2) return true;
    }
    return false;
  }

  /* 必手层：我立即连五 > 挡对方连五 > 我做活四 > 防对方做活四
   * （用 makesFive / 活四构造判定，不用分数阈值，避免连五分 1e6 < WIN 1e7 永不触发的坑） */
  function tactical(b, me, opp, cands) {
    var block5 = null, mk4 = null, bl4 = null;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (makesFive(b, c.x, c.y, me)) return c;             /* 我落子即连五，直接取胜 */
      if (makesFive(b, c.x, c.y, opp)) block5 = c;          /* 对方下一手连五，必须堵 */
      if (!mk4 && makesOpen4(b, c.x, c.y, me)) mk4 = c;     /* 我做成活四（下一手必胜） */
      if (!bl4 && makesOpen4(b, c.x, c.y, opp)) bl4 = c;    /* 防对方做成活四 */
    }
    return block5 || mk4 || bl4 || null;
  }

  /* ---------------- 三档选点 ---------------- */

  function pickEasy(b, me, opp, cands) {
    if (Math.random() < 0.35) {                     /* 偶尔乱下（漏防） */
      var r = cands[(Math.random() * cands.length) | 0];
      return { x: r.x, y: r.y };
    }
    var best = cands[0], bestS = -Infinity;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      var s = pointScore(b, c.x, c.y, me) +
        0.75 * pointScore(b, c.x, c.y, opp) +
        Math.random() * 7000;                       /* 大随机扰动 */
      if (s > bestS) { bestS = s; best = c; }
    }
    return { x: best.x, y: best.y };
  }

  function pickNormal(b, me, opp, cands) {
    var best = cands[0], bestS = -Infinity;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      var s = pointScore(b, c.x, c.y, me) +
        0.85 * pointScore(b, c.x, c.y, opp) +       /* 对方威胁加权（挡点优先） */
        Math.random() * 200;
      if (s > bestS) { bestS = s; best = c; }
    }
    return { x: best.x, y: best.y };
  }

  /* 局面评估（正数对 me 有利） */
  function evaluate(b, me) {
    var opp = 3 - me, total = 0;
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        if (b[y * N + x] !== 0) continue;
        var near = false;
        for (var dy = -1; dy <= 1 && !near; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            var nx = x + dx, ny = y + dy;
            if (inB(nx, ny) && b[ny * N + nx] !== 0) { near = true; break; }
          }
        }
        if (!near) continue;
        total += pointScore(b, x, y, me) - 1.06 * pointScore(b, x, y, opp);
      }
    }
    return total;
  }

  /* alpha-beta（分数始终站在 me 一方）；depth 为剩余层数 */
  function search(b, side, me, depth, alpha, beta, deadline, kInner) {
    if (depth <= 0 || Date.now() > deadline) return evaluate(b, me);
    var cands = genCandidates(b, 1);
    if (!cands.length) return evaluate(b, me);
    /* 静态排序取前 K，控制分支 */
    var scored = [];
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      scored.push({ c: c, s: pointScore(b, c.x, c.y, side) + 0.9 * pointScore(b, c.x, c.y, 3 - side) });
    }
    scored.sort(function (a, z) { return z.s - a.s; });
    if (scored.length > kInner) scored = scored.slice(0, kInner);

    var maximizing = (side === me);
    var best = maximizing ? -Infinity : Infinity;
    for (var j = 0; j < scored.length; j++) {
      if (Date.now() > deadline) break;
      var mv = scored[j].c;
      var b2 = b.slice();
      b2[mv.y * N + mv.x] = side;
      var v;
      if (makesFive(b2, mv.x, mv.y, side)) v = side === me ? WIN : -WIN;
      else v = search(b2, 3 - side, me, depth - 1, alpha, beta, deadline, kInner);
      if (maximizing) {
        if (v > best) best = v;
        if (best > alpha) alpha = best;
      } else {
        if (v < best) best = v;
        if (best < beta) beta = best;
      }
      if (beta <= alpha) break;
    }
    return best;
  }

  function pickHard(b, me, opp, cands) {
    var deadline = Date.now() + 1200;              /* 单次思考 ≤1.2s，留余量给 UI */
    var scored = [];
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      scored.push({ c: c, s: pointScore(b, c.x, c.y, me) + 0.9 * pointScore(b, c.x, c.y, opp) });
    }
    scored.sort(function (a, z) { return z.s - a.s; });
    if (scored.length > 12) scored = scored.slice(0, 12);

    var bestMove = scored[0].c, bestVal = -Infinity;
    var alpha = -Infinity, beta = Infinity;
    for (var j = 0; j < scored.length; j++) {
      if (Date.now() > deadline) break;
      var mv = scored[j].c;
      var b2 = b.slice();
      b2[mv.y * N + mv.x] = me;
      var v;
      if (makesFive(b2, mv.x, mv.y, me)) v = WIN;
      else v = search(b2, opp, me, 3, alpha, beta, deadline, 8);   /* 根 + 3 层 = 深度 4 */
      if (v > bestVal) { bestVal = v; bestMove = mv; }
      if (bestVal > alpha) alpha = bestVal;
    }
    return { x: bestMove.x, y: bestMove.y };
  }

  /* 对外接口：state = {board:[225], turn:1|2}，difficulty = easy|normal|hard */
  function chooseMove(state, difficulty) {
    if (!state || !state.board) return null;
    var b = state.board;
    var me = (state.turn === 2) ? 2 : 1;
    var opp = 3 - me;
    var diff = ['easy', 'normal', 'hard'].indexOf(difficulty) >= 0 ? difficulty : 'normal';

    var cands = genCandidates(b, diff === 'hard' ? 2 : 1);
    if (!cands.length) return null;                /* 满盘无点可下 */
    if (cands.length === 1) return { x: cands[0].x, y: cands[0].y };

    if (diff !== 'easy') {
      var t = tactical(b, me, opp, cands);
      if (t) return { x: t.x, y: t.y };
    }
    if (diff === 'easy') return pickEasy(b, me, opp, cands);
    if (diff === 'hard') return pickHard(b, me, opp, cands);
    return pickNormal(b, me, opp, cands);
  }

  return {
    chooseMove: chooseMove,
    pointScore: pointScore,
    genCandidates: genCandidates,
    evaluate: evaluate
  };
})();
