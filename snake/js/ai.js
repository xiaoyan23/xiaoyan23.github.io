/* ============ 贪吃蛇 · AI 对手（BFS 寻食 + 空间安全评估 + 穿墙适配） ============ */
var AI = (function () {
  'use strict';

  var ALL = [
    { x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }
  ];

  function k(x, y) { return x + ',' + y; }
  function inPlay(x, y, b) { return x >= b.lo && y >= b.lo && x <= b.hi && y <= b.hi; }
  function stepPos(x, y, d, G) {
    var nx = x + d.x, ny = y + d.y;
    if (G.cfg.wrapWall) {
      nx = (nx + G.cfg.grid) % G.cfg.grid;
      ny = (ny + G.cfg.grid) % G.cfg.grid;
    }
    return { x: nx, y: ny };
  }
  function mdist(a, b, G) {
    var dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
    if (G.cfg.wrapWall) {
      dx = Math.min(dx, G.cfg.grid - dx);
      dy = Math.min(dy, G.cfg.grid - dy);
    }
    return dx + dy;
  }

  /* 身体障碍（让出每队列尾） */
  function buildBlocks(G, extra) {
    var set = Object.create(null);
    G.snakes.forEach(function (s) {
      var len = s.alive ? s.body.length - 1 : s.body.length;
      for (var i = 0; i < len; i++) set[k(s.body[i].x, s.body[i].y)] = true;
    });
    if (G.obstacles) G.obstacles.forEach(function (p) { set[k(p.x, p.y)] = true; });
    if (extra) extra.forEach(function (p) { set[k(p.x, p.y)] = true; });
    return set;
  }

  /* BFS：返回 { dist: 到最近苹果的步数, space: 可达空位数 } */
  function flood(G, start, blocks, b) {
    var N = G.cfg.grid, total = N * N;
    var seen = new Uint8Array(total);
    var dist = new Int16Array(total);
    for (var i = 0; i < total; i++) dist[i] = -1;
    var qx = new Int16Array(total), qy = new Int16Array(total);
    var head = 0, tail = 0;
    var sx = start.x, sy = start.y;
    if (!inPlay(sx, sy, b) || blocks[k(sx, sy)]) return { dist: -1, space: 0 };
    seen[sy * N + sx] = 1;
    dist[sy * N + sx] = 0;
    qx[tail] = sx; qy[tail] = sy; tail++;
    var appleSet = Object.create(null), itemSet = Object.create(null);
    G.apples.forEach(function (a) {
      appleSet[k(a.x, a.y)] = true;
      if (a.kind && a.kind !== 'normal') itemSet[k(a.x, a.y)] = true;
    });
    var firstApple = -1, firstItem = -1, space = 0;

    while (head < tail) {
      var x = qx[head], y = qy[head]; head++;
      space++;
      var d = dist[y * N + x];
      if (firstApple < 0 && appleSet[k(x, y)]) firstApple = d;
      if (firstItem < 0 && itemSet[k(x, y)]) firstItem = d;
      for (var m = 0; m < 4; m++) {
        var p = stepPos(x, y, ALL[m], G);
        var nx = p.x, ny = p.y;
        if (!inPlay(nx, ny, b)) continue;
        var idx = ny * N + nx;
        if (seen[idx] || blocks[k(nx, ny)]) continue;
        seen[idx] = 1;
        dist[idx] = d + 1;
        qx[tail] = nx; qy[tail] = ny; tail++;
      }
    }
    return { dist: firstApple, itemDist: firstItem, space: space };
  }

  /* 三种 AI 风格：safe 为基准（与旧版默认行为一致），rush 更敢抢食，follow 贴着对手尾后捡漏 */
  var STYLES = {
    rush:   { appleW: 20, itemBonus: 150, itemW: 5, spaceW: 0.55, edgeMul: 0.7, oppMul: 0.5, follow: 0 },
    safe:   { appleW: 14, itemBonus: 90,  itemW: 3, spaceW: 1.0,  edgeMul: 1.0, oppMul: 1.0, follow: 0 },
    follow: { appleW: 15, itemBonus: 110, itemW: 4, spaceW: 0.9,  edgeMul: 1.0, oppMul: 0.85, follow: 1 }
  };

  function chooseDir(G, snake, difficulty, style) {
    if (!G || !snake || !snake.alive) return snake ? snake.dir : ALL[0];
    var N = G.cfg.grid, b = Engine.bounds(G);
    var level = difficulty || 'normal';
    var st = STYLES[style] || STYLES.safe;
    var dir = snake.dir || ALL[0];
    var opp = G.snakes.filter(function (s) { return s !== snake && s.alive; })[0];

    var cands = ALL.filter(function (d) { return !(d.x === -dir.x && d.y === -dir.y); });
    var extra = [];
    if (level === 'hard' && opp && opp.body.length) {
      var oh = opp.body[0], od = opp.dir;
      var op = stepPos(oh.x, oh.y, od, G);
      if (inPlay(op.x, op.y, b)) extra.push(op);
    }
    var blocks = buildBlocks(G, extra);

    if (level === 'easy' && Math.random() < 0.38) {
      var safe = cands.filter(function (d) {
        var p = stepPos(snake.body[0].x, snake.body[0].y, d, G);
        return inPlay(p.x, p.y, b) && !blocks[k(p.x, p.y)];
      });
      if (safe.length) return safe[Math.floor(Math.random() * safe.length)];
    }

    var best = null, bestScore = -Infinity;
    var spaceW = (level === 'hard' ? 2.2 : level === 'normal' ? 1.2 : 0.5) * st.spaceW;

    cands.forEach(function (d) {
      var p = stepPos(snake.body[0].x, snake.body[0].y, d, G);
      var nx = p.x, ny = p.y;
      var score = 0;
      if (!inPlay(nx, ny, b)) { score = -100000; }
      else {
        var res = flood(G, { x: nx, y: ny }, blocks, b);
        var nearestApple = G.apples.length
          ? Math.min.apply(null, G.apples.map(function (a) { return mdist({ x: nx, y: ny }, a, G); }))
          : 0;
        if (res.dist >= 0) score += 1200 - res.dist * st.appleW;
        else score += -400 - nearestApple * 18;
        if (res.itemDist >= 0) score += st.itemBonus - res.itemDist * st.itemW;   /* 倾向抢道具苹果 */
        score += res.space * spaceW;
        var edge = Math.min(nx - b.lo, ny - b.lo, b.hi - nx, b.hi - ny);
        if (edge === 0) score -= (G.cfg.wrapWall ? 10 : 45) * st.edgeMul;
        else if (edge === 1) score -= (G.cfg.wrapWall ? 3 : 12) * st.edgeMul;
        if (opp && opp.body.length) {
          var odist = mdist({ x: nx, y: ny }, opp.body[0], G);
          if (odist <= 1) score -= (level === 'hard' ? 140 : 55) * st.oppMul;
          else if (odist === 2) score -= (level === 'hard' ? 35 : 12) * st.oppMul;
          /* 跟随捡漏：贴着对手后方 2–5 格同向尾随，等对手撞墙或让出苹果 */
          if (st.follow) {
            if (odist >= 2 && odist <= 5) score += 34 - Math.abs(odist - 3) * 9;
            if (opp.dir && d.x === opp.dir.x && d.y === opp.dir.y) score += 16;
            /* 苹果离对手更近时更值得抢前一步 */
            if (res.dist >= 0) score += 18;
          }
        }
        if (d.x === dir.x && d.y === dir.y) score += 6;
      }
      if (score > bestScore) { bestScore = score; best = d; }
    });
    return best || dir;
  }

  return { chooseDir: chooseDir, STYLES: STYLES };
})();
