/* ============ 贪吃蛇 · 规则引擎 ============ */
var Engine = (function () {
  'use strict';

  var MAX_APPLES = 5;
  var EXTRA_ROLLS = 4;
  var G = null;

  var DIRS = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

  function clampInt(v, lo, hi, def, step) {
    var n = Math.round(Number(v));
    if (isNaN(n)) n = def;
    n = Math.max(lo, Math.min(hi, n));
    if (step && step > 1) n = Math.round((n - lo) / step) * step + lo;
    return n;
  }

  function normalizeCfg(c) {
    c = c || {};
    return {
      grid: clampInt(c.grid, 10, 30, 20, 2),
      appleChance: clampInt(c.appleChance, 0, 100, 35, 5),
      aiBattle: !!c.aiBattle,
      difficulty: ['easy', 'normal', 'hard'].indexOf(c.difficulty) >= 0 ? c.difficulty : 'normal',
      speed: ['slow', 'normal', 'fast'].indexOf(c.speed) >= 0 ? c.speed : 'normal'
    };
  }

  function key(x, y) { return x + ',' + y; }

  function occupied(G) {
    var set = Object.create(null);
    G.snakes.forEach(function (s) {
      s.body.forEach(function (p) { set[key(p.x, p.y)] = true; });
    });
    G.apples.forEach(function (a) { set[key(a.x, a.y)] = true; });
    return set;
  }

  function spawnApple(G) {
    var occ = occupied(G);
    var free = [];
    for (var y = 0; y < G.cfg.grid; y++) {
      for (var x = 0; x < G.cfg.grid; x++) {
        if (!occ[key(x, y)]) free.push({ x: x, y: y });
      }
    }
    if (!free.length) return null;
    var a = free[Math.floor(Math.random() * free.length)];
    G.apples.push(a);
    return a;
  }

  function log(G, text, hl) {
    G.logs.push({ t: G.tick, text: text, hl: !!hl });
    if (G.logs.length > 120) G.logs.shift();
  }

  function makeSnake(id, name, body, dir) {
    return {
      id: id, name: name,
      body: body, dir: { x: dir.x, y: dir.y }, queued: { x: dir.x, y: dir.y },
      alive: true, score: 0, apples: 0, crash: null
    };
  }

  function newGame(cfg) {
    cfg = normalizeCfg(cfg);
    var N = cfg.grid;
    var cy = Math.floor(N / 2);
    var px = Math.max(3, Math.round(N * 0.30));
    var player = makeSnake('player', '你', [
      { x: px, y: cy }, { x: px - 1, y: cy }, { x: px - 2, y: cy }, { x: px - 3, y: cy }
    ], DIRS.right);

    G = {
      cfg: cfg,
      phase: 'playing',
      tick: 0,
      snakes: [player],
      apples: [],
      logs: [],
      overBy: null,
      winner: null,
      recorded: false
    };

    if (cfg.aiBattle) {
      var ax = Math.min(N - 4, Math.round(N * 0.70));
      var ai = makeSnake('ai', 'AI', [
        { x: ax, y: cy }, { x: ax + 1, y: cy }, { x: ax + 2, y: cy }, { x: ax + 3, y: cy }
      ], DIRS.left);
      G.snakes.push(ai);
    }

    spawnApple(G);
    spawnApple(G);
    log(G, cfg.aiBattle ? '开局：双蛇抢食，方格 ' + N + '×' + N : '开局：单人经典，方格 ' + N + '×' + N);
    return G;
  }

  function state() { return G; }

  function snakeById(id) {
    if (!G) return null;
    for (var i = 0; i < G.snakes.length; i++) if (G.snakes[i].id === id) return G.snakes[i];
    return null;
  }

  function setDir(id, dx, dy) {
    if (!G || G.phase !== 'playing') return false;
    var s = snakeById(id);
    if (!s || !s.alive) return false;
    /* 不能 180° 掉头（相对于当前已排队的下一步方向） */
    if (dx === -s.queued.x && dy === -s.queued.y) return false;
    if (dx === s.queued.x && dy === s.queued.y) return false;
    s.queued = { x: dx, y: dy };
    return true;
  }

  function setPhase(p) {
    if (!G) return;
    if (p === 'playing' || p === 'paused') G.phase = p;
  }

  function finish(by, winner) {
    if (!G || G.phase === 'over') return;
    G.phase = 'over';
    G.overBy = by || 'wall';
    G.winner = winner || null;
  }

  function end(by) {
    if (!G || G.phase === 'over') return;
    var ai = snakeById('ai');
    var winner = null;
    if (G.cfg.aiBattle) {
      if (by === 'resign' || by === 'quit') winner = 'ai';
      else if (ai && ai.alive) winner = 'ai';
    }
    finish(by || 'quit', winner);
    log(G, by === 'resign' ? '你结束了本局（认输）' : '本局结束', true);
  }

  /* 一步推进：同时结算蛇头移动、吃苹果、撞墙/撞身 */
  function step() {
    if (!G || G.phase !== 'playing') return null;
    var N = G.cfg.grid;
    G.tick++;

    var alive = G.snakes.filter(function (s) { return s.alive; });
    var plans = [];
    var i, s, nx, ny;

    /* 1) 计算目标格与撞墙 */
    for (i = 0; i < alive.length; i++) {
      s = alive[i];
      s.dir = { x: s.queued.x, y: s.queued.y };
      nx = s.body[0].x + s.dir.x;
      ny = s.body[0].y + s.dir.y;
      var hitWall = nx < 0 || ny < 0 || nx >= N || ny >= N;
      var ai = null;
      if (!hitWall) {
        for (var j = 0; j < G.apples.length; j++) {
          if (G.apples[j].x === nx && G.apples[j].y === ny) { ai = { x: nx, y: ny }; break; }
        }
      }
      plans.push({ snake: s, next: { x: nx, y: ny }, hitWall: hitWall, ate: ai, grows: !!ai, die: false, reason: null });
    }

    /* 2) 计算若正常前进后的身体（不吃则尾格让出） */
    plans.forEach(function (p) {
      if (p.hitWall) { p.die = true; p.reason = 'wall'; return; }
      p.predicted = [p.next].concat(p.grows ? p.snake.body : p.snake.body.slice(0, -1));
    });

    /* 3) 自撞 / 互撞 / 头碰头 */
    for (i = 0; i < plans.length; i++) {
      var p = plans[i];
      if (p.die) continue;
      var k = key(p.next.x, p.next.y);
      /* 自撞：不含自己的新头 */
      for (var b = 1; b < p.predicted.length; b++) {
        if (key(p.predicted[b].x, p.predicted[b].y) === k) {
          p.die = true; p.reason = 'self'; break;
        }
      }
      if (p.die) continue;
      /* 与其他蛇（包括头部）相撞 */
      for (var o = 0; o < plans.length; o++) {
        var q = plans[o];
        if (q === p || q.die) continue;
        for (var m = 0; m < q.predicted.length; m++) {
          if (key(q.predicted[m].x, q.predicted[m].y) === k) {
            p.die = true;
            p.reason = (m === 0) ? 'head' : 'opponent';
            /* 双方头部同格，则双方同归于尽 */
            if (m === 0 && !q.die) { q.die = true; q.reason = 'head'; }
            break;
          }
        }
        if (p.die) break;
      }
    }

    /* 4) 应用移动与吃苹果 */
    var eatenAny = false;
    var deaths = [];
    plans.forEach(function (p) {
      if (p.die) {
        p.snake.alive = false;
        p.snake.crash = p.next;
        deaths.push({ snake: p.snake, reason: p.reason });
        log(G, p.snake.name + (p.reason === 'wall' ? ' 撞墙了' : p.reason === 'self' ? ' 撞到自己' : ' 撞到了对方'), true);
        return;
      }
      p.snake.body = p.predicted;
      if (p.grows) {
        for (var ai3 = G.apples.length - 1; ai3 >= 0; ai3--) {
          if (G.apples[ai3].x === p.ate.x && G.apples[ai3].y === p.ate.y) { G.apples.splice(ai3, 1); break; }
        }
        p.snake.apples++;
        p.snake.score += 10;
        eatenAny = true;
        log(G, p.snake.name + ' 吃到苹果（+' + p.snake.score + ' 分）', p.snake.id === 'player');
      }
    });

    /* 5) 补苹果：保底 1 个；每次吃到后按概率额外掉落，上限 MAX_APPLES */
    if (eatenAny) {
      var pChance = G.cfg.appleChance / 100;
      for (var r = 0; r < EXTRA_ROLLS && G.apples.length < MAX_APPLES; r++) {
        if (Math.random() < pChance) spawnApple(G);
      }
    }
    while (G.apples.length < 1) {
      if (!spawnApple(G)) break;
    }

    /* 6) 终局判定 */
    if (deaths.length) {
      var pl = snakeById('player');
      var ai2 = snakeById('ai');
      var winner = null;
      if (G.cfg.aiBattle) {
        if (pl.alive && ai2 && !ai2.alive) winner = 'player';
        else if (ai2 && ai2.alive && !pl.alive) winner = 'ai';
      }
      var by = deaths[0].reason;
      if (deaths.length === 2 && deaths[0].reason === 'head') by = 'head';
      finish(by, winner);
      log(G, G.cfg.aiBattle
        ? (winner === 'player' ? '你赢了！AI 出局' : winner === 'ai' ? 'AI 获胜，你出局了' : '同归于尽，平局')
        : '游戏结束', true);
    } else if (!G.apples.length && occupied(G)) {
      /* 棋盘填满且没有空格放苹果 */
      finish('full', null);
      log(G, '棋盘已满，平局', true);
    }

    return { eaten: eatenAny, deaths: deaths };
  }

  return {
    DIRS: DIRS, MAX_APPLES: MAX_APPLES,
    normalizeCfg: normalizeCfg, newGame: newGame, state: state,
    snakeById: snakeById, setDir: setDir, setPhase: setPhase,
    step: step, end: end, log: log
  };
})();
