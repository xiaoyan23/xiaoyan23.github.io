/* ============ 贪吃蛇 · 规则引擎（单人 / AI / 双人 / 闯关 + 道具 + 穿墙） ============ */
var Engine = (function () {
  'use strict';

  var MAX_APPLES = 5;
  var EXTRA_ROLLS = 4;
  var G = null;

  var DIRS = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
  var MODES = ['solo', 'ai', 'pvp', 'challenge'];
  var DEFAULT_COLOR = { name: '竹青', light: '#78e396', dark: '#34a853' };
  var ALT_COLOR = { name: '琥珀', light: '#f0c078', dark: '#c28336' };

  function clampInt(v, lo, hi, def, step) {
    var n = Math.round(Number(v));
    if (isNaN(n)) n = def;
    n = Math.max(lo, Math.min(hi, n));
    if (step && step > 1) n = Math.round((n - lo) / step) * step + lo;
    return n;
  }
  function colorOf(c, def) {
    if (c && typeof c.light === 'string' && typeof c.dark === 'string') {
      return { name: c.name || '', light: c.light, dark: c.dark };
    }
    return def;
  }
  function normalizeCfg(c) {
    c = c || {};
    var ch = c.challenge || {};
    return {
      mode: MODES.indexOf(c.mode) >= 0 ? c.mode : 'ai',
      grid: clampInt(c.grid, 10, 30, 20, 2),
      appleChance: clampInt(c.appleChance, 0, 100, 35, 5),
      difficulty: ['easy', 'normal', 'hard'].indexOf(c.difficulty) >= 0 ? c.difficulty : 'normal',
      speed: ['slow', 'normal', 'fast'].indexOf(c.speed) >= 0 ? c.speed : 'normal',
      wrapWall: !!c.wrapWall,
      items: !!c.items,
      playerColor: colorOf(c.playerColor, DEFAULT_COLOR),
      opponentColor: colorOf(c.opponentColor, ALT_COLOR),
      challenge: {
        target: clampInt(ch.target, 20, 200, 50, 10),
        shrinkEvery: [20, 30, 40, 50].indexOf(Number(ch.shrinkEvery)) >= 0 ? Number(ch.shrinkEvery) : 30,
        shrinkStep: clampInt(ch.shrinkStep, 1, 3, 1, 1),
        timeLimit: [0, 30, 45, 60, 90].indexOf(Number(ch.timeLimit)) >= 0 ? Number(ch.timeLimit) : 45
      }
    };
  }

  function key(x, y) { return x + ',' + y; }
  function bounds(G) {
    var m = G.margin || 0;
    return { lo: m, hi: G.cfg.grid - 1 - m };
  }
  function inPlay(x, y, b) { return x >= b.lo && y >= b.lo && x <= b.hi && y <= b.hi; }

  function occupied(G) {
    var set = Object.create(null);
    G.snakes.forEach(function (s) {
      s.body.forEach(function (p) { set[key(p.x, p.y)] = true; });
    });
    G.apples.forEach(function (a) { set[key(a.x, a.y)] = true; });
    return set;
  }

  function pickKind(G) {
    if (!G.cfg.items || Math.random() >= 0.20) return 'normal';
    var r = Math.random();
    return r < 0.45 ? 'gold' : r < 0.75 ? 'ice' : 'shrink';
  }

  function spawnApple(G, canItem) {
    var b = bounds(G), occ = occupied(G), free = [];
    for (var y = b.lo; y <= b.hi; y++) {
      for (var x = b.lo; x <= b.hi; x++) {
        if (!occ[key(x, y)]) free.push({ x: x, y: y });
      }
    }
    if (!free.length) return null;
    var p = free[Math.floor(Math.random() * free.length)];
    var a = { x: p.x, y: p.y, kind: canItem ? pickKind(G) : 'normal' };
    G.apples.push(a);
    return a;
  }

  function log(G, text, hl) {
    G.logs.push({ t: G.tick, text: text, hl: !!hl });
    if (G.logs.length > 140) G.logs.shift();
  }

  function makeSnake(id, name, body, dir, color) {
    return {
      id: id, name: name, color: color,
      body: body, dir: { x: dir.x, y: dir.y }, queued: { x: dir.x, y: dir.y },
      alive: true, frozen: 0, score: 0, apples: 0, crash: null
    };
  }

  function spawnPositions(N, twoSnakes) {
    var py = Math.floor(N / 2), oy = py;
    if (twoSnakes) { py = Math.max(2, Math.round(N * 0.35)); oy = Math.min(N - 3, Math.round(N * 0.65)); }
    var px = Math.max(3, Math.round(N * 0.30));
    var ax = Math.min(N - 4, Math.round(N * 0.70));
    return {
      player: [
        { x: px, y: py }, { x: px - 1, y: py }, { x: px - 2, y: py }, { x: px - 3, y: py }
      ],
      opponent: [
        { x: ax, y: oy }, { x: ax + 1, y: oy }, { x: ax + 2, y: oy }, { x: ax + 3, y: oy }
      ]
    };
  }

  function resetSnakes(G) {
    var two = G.cfg.mode === 'ai' || G.cfg.mode === 'pvp';
    var pos = spawnPositions(G.cfg.grid, two);
    G.snakes = [makeSnake('player', '玩家1', pos.player, DIRS.right, G.cfg.playerColor)];
    if (G.cfg.mode === 'ai') {
      G.snakes.push(makeSnake('ai', 'AI', pos.opponent, DIRS.left, G.cfg.opponentColor));
    } else if (G.cfg.mode === 'pvp') {
      G.snakes.push(makeSnake('player2', '玩家2', pos.opponent, DIRS.left, G.cfg.opponentColor));
    }
    G.apples = [];
  }

  function newGame(cfg) {
    cfg = normalizeCfg(cfg);
    var N = cfg.grid;
    G = {
      cfg: cfg,
      phase: 'playing',
      tick: 0,
      margin: 0,
      snakes: [],
      apples: [],
      logs: [],
      level: 1,
      levelScore: 0,
      levelTarget: cfg.challenge.target,
      totalScore: 0,
      nextShrinkScore: cfg.challenge.shrinkEvery,
      deadline: cfg.mode === 'challenge' && cfg.challenge.timeLimit > 0
        ? Date.now() + cfg.challenge.timeLimit * 1000 : null,
      overBy: null,
      winner: null,
      recorded: false
    };
    resetSnakes(G);

    if (cfg.mode === 'challenge') {
      G.snakes[0].name = '你';
      log(G, '闯关开始：第 1 关，目标 ' + G.levelTarget + ' 分' +
        (cfg.challenge.timeLimit ? '，限时 ' + cfg.challenge.timeLimit + ' 秒' : '，不限时'));
    } else {
      var mname = { solo: '单人经典', ai: 'AI 对战', pvp: '双人热座' }[cfg.mode];
      log(G, '开局：' + mname + '，方格 ' + N + '×' + N + (cfg.wrapWall ? '，边界穿行' : ''));
    }
    spawnApple(G, false);
    spawnApple(G, false);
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
    if (!s || !s.alive || s.frozen > 0) return false;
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

  function end(by, who) {
    if (!G || G.phase === 'over') return;
    var winner = null, leaver = who || 'player';
    if (G.cfg.mode === 'ai') winner = 'ai';
    else if (G.cfg.mode === 'pvp') winner = leaver === 'player' ? 'player2' : 'player1';
    finish(by || 'quit', winner);
    log(G, '主动结束本局', true);
  }

  function remainingSec() {
    if (!G || !G.deadline) return null;
    return Math.max(0, Math.ceil((G.deadline - Date.now()) / 1000));
  }

  function applyShrink() {
    var N = G.cfg.grid, ch = G.cfg.challenge;
    var maxMargin = Math.max(0, Math.floor((N - 6) / 2));
    var shrunk = false;
    while (G.levelScore >= G.nextShrinkScore && G.margin < maxMargin) {
      G.margin = Math.min(maxMargin, G.margin + ch.shrinkStep);
      G.nextShrinkScore += ch.shrinkEvery;
      shrunk = true;
    }
    if (!shrunk) return null;
    var b = bounds(G);
    var deaths = [];
    G.snakes.forEach(function (s) {
      if (!s.alive) return;
      s.body = s.body.filter(function (p) { return inPlay(p.x, p.y, b); });
      if (!s.body.length || !inPlay(s.body[0].x, s.body[0].y, b)) {
        s.alive = false;
        deaths.push({ snake: s, reason: 'wall' });
        log(G, s.name + ' 被缩小的边界淘汰', true);
      }
    });
    G.apples = G.apples.filter(function (a) { return inPlay(a.x, a.y, b); });
    log(G, '场地缩小：四周各收 ' + ch.shrinkStep + ' 格（' + (b.hi - b.lo + 1) + '×' + (b.hi - b.lo + 1) + '）', true);
    return deaths;
  }

  function applyItem(s, apple, b) {
    var kind = apple.kind || 'normal';
    var pts = kind === 'gold' ? 30 : kind === 'normal' ? 10 : 15;
    s.score += pts;
    s.apples++;
    if (G.cfg.mode === 'challenge') {
      G.levelScore += pts;
      G.totalScore += pts;
    }
    if (kind === 'shrink') {
      while (s.body.length > 3) s.body.pop();
      log(G, s.name + ' 吃到缩身苹果（+' + pts + ' 分，长度 -2）', s.id === 'player');
    } else {
      if (kind === 'ice') {
        G.snakes.forEach(function (o) {
          if (o !== s && o.alive) { o.frozen = 6; log(G, o.name + ' 被冰苹果冻住 6 步', true); }
        });
      }
      log(G, s.name + ' 吃到' + (kind === 'gold' ? '金苹果' : kind === 'ice' ? '冰苹果' : '苹果') +
        '（+' + pts + ' 分）', kind !== 'normal' || s.id === 'player');
    }
    return pts;
  }

  /* 一步推进：同时结算缩边、蛇头移动、道具苹果、撞墙/撞身 */
  function step() {
    if (!G || G.phase !== 'playing') return null;

    /* 闯关限时判定 */
    if (G.deadline && Date.now() >= G.deadline) {
      finish('timeout', null);
      log(G, '时间到，闯关失败', true);
      return { timeout: true, eaten: false, deaths: [] };
    }
    G.tick++;
    var b = bounds(G);
    var deaths = [];
    var shrinkDeaths = G.cfg.mode === 'challenge' ? applyShrink() : null;
    if (shrinkDeaths && shrinkDeaths.length) {
      shrinkDeaths.forEach(function (d) {
        deaths.push(d);
        d.snake.crash = d.snake.body[0] || { x: -1, y: -1 };
      });
    }
    if (deaths.length) {
      finish(deaths[0].reason, null);
      return { eaten: false, deaths: deaths };
    }

    var moving = G.snakes.filter(function (s) { return s.alive && s.frozen <= 0; });
    var plans = [], i, s;

    /* 1) 计算目标格与撞墙 */
    for (i = 0; i < moving.length; i++) {
      s = moving[i];
      s.dir = { x: s.queued.x, y: s.queued.y };
      var nx = s.body[0].x + s.dir.x, ny = s.body[0].y + s.dir.y;
      if (G.cfg.wrapWall) {
        nx = (nx + G.cfg.grid) % G.cfg.grid;
        ny = (ny + G.cfg.grid) % G.cfg.grid;
      }
      var hitWall = !inPlay(nx, ny, b);
      var apple = null;
      if (!hitWall) {
        for (var j = 0; j < G.apples.length; j++) {
          if (G.apples[j].x === nx && G.apples[j].y === ny) { apple = G.apples[j]; break; }
        }
      }
      plans.push({
        snake: s, next: { x: nx, y: ny }, hitWall: hitWall, ate: apple,
        grows: !!apple && apple.kind !== 'shrink', die: false, reason: null
      });
    }

    /* 2) 预测移动后的身体（不吃则尾格让出） */
    plans.forEach(function (p) {
      if (p.hitWall) { p.die = true; p.reason = 'wall'; return; }
      p.predicted = [p.next].concat(p.grows ? p.snake.body : p.snake.body.slice(0, -1));
    });

    /* 3) 自撞 / 互撞 / 头碰头（冻结的蛇按静止身体处理） */
    for (i = 0; i < plans.length; i++) {
      var p = plans[i];
      if (p.die) continue;
      var k = key(p.next.x, p.next.y);
      for (var bi = 1; bi < p.predicted.length; bi++) {
        if (key(p.predicted[bi].x, p.predicted[bi].y) === k) {
          p.die = true; p.reason = 'self'; break;
        }
      }
      if (p.die) continue;
      for (var o = 0; o < G.snakes.length; o++) {
        var other = G.snakes[o];
        if (other === p.snake || !other.alive) continue;
        var pred = null;
        for (var pi = 0; pi < plans.length; pi++) {
          if (plans[pi].snake === other && !plans[pi].die) { pred = plans[pi].predicted; break; }
        }
        var obody = pred || other.body;
        for (var m = 0; m < obody.length; m++) {
          if (key(obody[m].x, obody[m].y) === k) {
            p.die = true;
            p.reason = (m === 0) ? 'head' : 'opponent';
            if (m === 0) {
              for (var qi = 0; qi < plans.length; qi++) {
                if (plans[qi].snake === other && !plans[qi].die) {
                  plans[qi].die = true; plans[qi].reason = 'head';
                }
              }
            }
            break;
          }
        }
        if (p.die) break;
      }
    }

    /* 4) 应用移动与吃苹果 */
    var eatenAny = false, itemEaten = false;
    plans.forEach(function (p) {
      if (p.die) {
        p.snake.alive = false;
        p.snake.crash = p.next;
        deaths.push({ snake: p.snake, reason: p.reason });
        log(G, p.snake.name + (p.reason === 'wall' ? ' 撞墙了' :
          p.reason === 'self' ? ' 撞到自己' : p.reason === 'head' ? ' 迎头相撞' : ' 撞到对方蛇身'), true);
        return;
      }
      p.snake.body = p.predicted;
      if (p.ate) {
        for (var ai = G.apples.length - 1; ai >= 0; ai--) {
          if (G.apples[ai].x === p.ate.x && G.apples[ai].y === p.ate.y) { G.apples.splice(ai, 1); break; }
        }
        applyItem(p.snake, p.ate, b);
        eatenAny = true;
        if (p.ate.kind && p.ate.kind !== 'normal') itemEaten = true;
      }
    });
    /* 冻结倒计时 */
    G.snakes.forEach(function (sn) { if (sn.alive && sn.frozen > 0) sn.frozen--; });

    /* 5) 补苹果：保底 1 个；每次吃到后按概率额外掉落，上限 MAX_APPLES（额外苹果可能带道具） */
    if (eatenAny) {
      var pChance = G.cfg.appleChance / 100;
      for (var r = 0; r < EXTRA_ROLLS && G.apples.length < MAX_APPLES; r++) {
        if (Math.random() < pChance) spawnApple(G, true);
      }
    }
    while (G.apples.length < 1) {
      if (!spawnApple(G, false)) break;
    }

    /* 6) 过关 / 终局判定 */
    if (deaths.length) {
      var pl = snakeById('player');
      var opp = snakeById('ai') || snakeById('player2');
      var winner = null;
      if (G.cfg.mode === 'ai' || G.cfg.mode === 'pvp') {
        var wid = function (s) { return s.id === 'player' && G.cfg.mode === 'pvp' ? 'player1' : s.id; };
        if (pl && pl.alive && opp && !opp.alive) winner = wid(pl);
        else if (opp && opp.alive && pl && !pl.alive) winner = wid(opp);
      }
      finish(deaths[0].reason, winner);
      var msg = G.cfg.mode === 'ai'
        ? (winner === 'player' ? '你赢了！AI 出局' : winner === 'ai' ? 'AI 获胜，你出局了' : '同归于尽，平局')
        : G.cfg.mode === 'pvp'
          ? (winner === 'player1' ? '玩家1 获胜！' : winner === 'player2' ? '玩家2 获胜！' : '双方同归于尽，平局')
          : '游戏结束';
      log(G, msg, true);
    } else if (G.cfg.mode === 'challenge' && G.levelScore >= G.levelTarget) {
      G.phase = 'levelup';
      log(G, '🎉 通过第 ' + G.level + ' 关！', true);
    } else if (!G.apples.length && occupied(G)) {
      finish('full', null);
      log(G, '棋盘已满，平局', true);
    }

    return { eaten: eatenAny, item: itemEaten, deaths: deaths };
  }

  function nextLevel() {
    if (!G || G.phase !== 'levelup') return null;
    G.level++;
    G.levelScore = 0;
    G.levelTarget = G.cfg.challenge.target * G.level;
    G.nextShrinkScore = G.cfg.challenge.shrinkEvery;
    G.margin = 0;
    var order = ['slow', 'normal', 'fast'];
    var si = order.indexOf(G.cfg.speed);
    if (si < order.length - 1) G.cfg.speed = order[si + 1];
    G.deadline = G.cfg.challenge.timeLimit > 0 ? Date.now() + G.cfg.challenge.timeLimit * 1000 : null;
    resetSnakes(G);
    G.snakes[0].name = '你';
    G.phase = 'playing';
    spawnApple(G, false);
    spawnApple(G, false);
    log(G, '进入第 ' + G.level + ' 关：目标 ' + G.levelTarget + ' 分' +
      (G.cfg.challenge.timeLimit ? '，限时 ' + G.cfg.challenge.timeLimit + ' 秒' : ''), true);
    return G;
  }

  return {
    DIRS: DIRS, MODES: MODES, MAX_APPLES: MAX_APPLES,
    normalizeCfg: normalizeCfg, newGame: newGame, state: state,
    snakeById: snakeById, setDir: setDir, setPhase: setPhase,
    step: step, nextLevel: nextLevel, end: end, log: log,
    bounds: bounds, remainingSec: remainingSec
  };
})();
