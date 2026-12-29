/* ============ 贪吃蛇 · AI 对手（BFS 寻食 + 空间安全评估） ============ */
var AI = (function () {
  'use strict';

  var ALL = [
    { x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }
  ];

  function k(x, y) { return x + ',' + y; }
  function inBounds(x, y, N) { return x >= 0 && y >= 0 && x < N && y < N; }
  function manhattan(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }

  /* 身体障碍（让出每队列尾，苹果所在格不视为障碍由目标处理） */
  function buildBlocks(G, extra) {
    var set = Object.create(null);
    G.snakes.forEach(function (s) {
      var len = s.alive ? s.body.length - 1 : s.body.length;
      for (var i = 0; i < len; i++) set[k(s.body[i].x, s.body[i].y)] = true;
    });
    if (extra) extra.forEach(function (p) { set[k(p.x, p.y)] = true; });
    return set;
  }

  /* BFS：返回 { dist: 到最近苹果的步数, space: 可达空位数 } */
  function flood(G, start, blocks) {
    var N = G.cfg.grid;
    var total = N * N;
    var seen = new Uint8Array(total);
    var dist = new Int16Array(total);
    for (var i = 0; i < total; i++) dist[i] = -1;
    var qx = new Int16Array(total), qy = new Int16Array(total);
    var head = 0, tail = 0;
    var sx = start.x, sy = start.y;
    if (!inBounds(sx, sy, N) || blocks[k(sx, sy)]) return { dist: -1, space: 0 };
    seen[sy * N + sx] = 1;
    dist[sy * N + sx] = 0;
    qx[tail] = sx; qy[tail] = sy; tail++;
    var appleSet = Object.create(null);
    G.apples.forEach(function (a) { appleSet[k(a.x, a.y)] = true; });
    var firstApple = -1;
    var space = 0;

    while (head < tail) {
      var x = qx[head], y = qy[head]; head++;
      space++;
      var d = dist[y * N + x];
      if (firstApple < 0 && appleSet[k(x, y)]) firstApple = d;
      for (var m = 0; m < 4; m++) {
        var nx = x + ALL[m].x, ny = y + ALL[m].y;
        if (!inBounds(nx, ny, N)) continue;
        var idx = ny * N + nx;
        if (seen[idx] || blocks[k(nx, ny)]) continue;
        seen[idx] = 1;
        dist[idx] = d + 1;
        qx[tail] = nx; qy[tail] = ny; tail++;
      }
    }
    return { dist: firstApple, space: space };
  }

  function chooseDir(G, snake, difficulty) {
    if (!G || !snake || !snake.alive) return snake ? snake.dir : ALL[0];
    var N = G.cfg.grid;
    var level = difficulty || 'normal';
    var dir = snake.dir || ALL[0];
    var opp = G.snakes.filter(function (s) { return s !== snake && s.alive; })[0];

    var cands = ALL.filter(function (d) { return !(d.x === -dir.x && d.y === -dir.y); });
    var extra = [];
    if (level === 'hard' && opp && opp.body.length) {
      /* 老手：预判对手下一步头部位置，避免迎头相撞 */
      var oh = opp.body[0], od = opp.dir;
      var ox = oh.x + od.x, oy = oh.y + od.y;
      if (inBounds(ox, oy, N)) extra.push({ x: ox, y: oy });
    }
    var blocks = buildBlocks(G, extra);

    /* 轻松难度有概率走随机安全步，给玩家机会 */
    if (level === 'easy' && Math.random() < 0.38) {
      var safe = cands.filter(function (d) {
        var nx = snake.body[0].x + d.x, ny = snake.body[0].y + d.y;
        return inBounds(nx, ny, N) && !blocks[k(nx, ny)];
      });
      if (safe.length) return safe[Math.floor(Math.random() * safe.length)];
    }

    var best = null, bestScore = -Infinity;
    var spaceW = level === 'hard' ? 2.2 : level === 'normal' ? 1.2 : 0.5;

    cands.forEach(function (d) {
      var nx = snake.body[0].x + d.x, ny = snake.body[0].y + d.y;
      var score = 0;
      if (!inBounds(nx, ny, N)) { score = -100000; }
      else {
        var res = flood(G, { x: nx, y: ny }, blocks);
        var nearestApple = G.apples.length
          ? Math.min.apply(null, G.apples.map(function (a) { return manhattan({ x: nx, y: ny }, a); }))
          : 0;
        if (res.dist >= 0) score += 1200 - res.dist * 14;
        else score += -400 - nearestApple * 18;
        score += res.space * spaceW;
        /* 靠墙风险 */
        var edge = Math.min(nx, ny, N - 1 - nx, N - 1 - ny);
        if (edge === 0) score -= 45;
        else if (edge === 1) score -= 12;
        /* 避免贴近对手头 */
        if (opp && opp.body.length) {
          var odist = manhattan({ x: nx, y: ny }, opp.body[0]);
          if (odist <= 1) score -= level === 'hard' ? 140 : 55;
          else if (odist === 2) score -= level === 'hard' ? 35 : 12;
        }
        /* 少转弯 */
        if (d.x === dir.x && d.y === dir.y) score += 6;
      }
      if (score > bestScore) { bestScore = score; best = d; }
    });

    return best || dir;
  }

  return { chooseDir: chooseDir };
})();
