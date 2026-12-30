/* ============ 贪吃蛇 · 规则引擎（4 模式 / 道具 / 穿墙 / 地形 / 连击 / 回放） ============ */
var Engine = (function () {
  'use strict';

  var MAX_APPLES = 5;
  var EXTRA_ROLLS = 4;
  var COMBO_MS = 6000;
  var MAX_FRAMES = 600;
  var G = null;

  var DIRS = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };  var MODES = ['solo', 'ai', 'pvp', 'challenge', 'daily'];
  var TERRAINS = ['none', 'corners', 'cross', 'ring', 'maze', 'corridor', 'custom'];
  var DEFAULT_COLOR = { name: '竹青', light: '#78e396', dark: '#34a853' };
  var ALT_COLOR = { name: '琥珀', light: '#f0c078', dark: '#c28336' };

  /* 可复现随机源：每日挑战按日期种子出图、出苹果、出道具；普通模式仍用 Math.random */
  var activeRng = null;
  function rnd() { return activeRng ? activeRng() : Math.random(); }
  function mulberry32(a) {
    a = a >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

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
    var obs = [];
    if (Array.isArray(c.customObstacles)) {
      c.customObstacles.forEach(function (p) {
        if (p && typeof p.x === 'number' && typeof p.y === 'number') {
          var x = Math.round(p.x), y = Math.round(p.y);
          if (x >= 0 && y >= 0 && x < 30 && y < 30 && !hasXY(obs, x, y)) obs.push({ x: x, y: y });
        }
      });
    }
    var out = {
      mode: MODES.indexOf(c.mode) >= 0 ? c.mode : 'ai',
      grid: clampInt(c.grid, 10, 30, 20, 2),
      appleChance: clampInt(c.appleChance, 0, 100, 35, 5),
      difficulty: ['easy', 'normal', 'hard'].indexOf(c.difficulty) >= 0 ? c.difficulty : 'normal',
      speed: ['slow', 'normal', 'fast'].indexOf(c.speed) >= 0 ? c.speed : 'normal',
      wrapWall: !!c.wrapWall,
      items: !!c.items,
      combo: c.combo !== false,
      terrain: TERRAINS.indexOf(c.terrain) >= 0 ? c.terrain : 'none',
      customObstacles: obs,
      playerColor: colorOf(c.playerColor, DEFAULT_COLOR),
      opponentColor: colorOf(c.opponentColor, ALT_COLOR),
      challenge: {
        target: clampInt(ch.target, 20, 200, 50, 10),
        shrinkEvery: [20, 30, 40, 50].indexOf(Number(ch.shrinkEvery)) >= 0 ? Number(ch.shrinkEvery) : 30,
        shrinkStep: clampInt(ch.shrinkStep, 1, 3, 1, 1),
        timeLimit: [0, 30, 45, 60, 90].indexOf(Number(ch.timeLimit)) >= 0 ? Number(ch.timeLimit) : 45
      }
    };
    if (c.seed !== undefined && c.seed !== null && !isNaN(Number(c.seed))) {
      out.seed = Number(c.seed) >>> 0;
      out.date = typeof c.date === 'string' ? c.date : '';
    }
    return out;
  }

  function key(x, y) { return x + ',' + y; }
  function hasXY(list, x, y) {
    for (var i = 0; i < list.length; i++) if (list[i].x === x && list[i].y === y) return true;
    return false;
  }
  function bounds(G) {
    var m = G.margin || 0;
    return { lo: m, hi: G.cfg.grid - 1 - m };
  }
  function inPlay(x, y, b) { return x >= b.lo && y >= b.lo && x <= b.hi && y <= b.hi; }
  function rebuildObsSet(G) {
    var set = Object.create(null);
    G.obstacles.forEach(function (p) { set[key(p.x, p.y)] = true; });
    G.obsSet = set;
  }

  function buildObstacles(terrain, N, custom) {
    var out = [];
    function add(x, y) { if (x >= 0 && y >= 0 && x < N && y < N && !hasXY(out, x, y)) out.push({ x: x, y: y }); }
    if (terrain === 'corners' && N >= 12) {
      [[2, 2], [N - 4, 2], [2, N - 4], [N - 4, N - 4]].forEach(function (o) {
        for (var dy = 0; dy < 2; dy++) for (var dx = 0; dx < 2; dx++) add(o[0] + dx, o[1] + dy);
      });
    } else if (terrain === 'cross' && N >= 12) {
      var cy = Math.floor(N / 2), cx = Math.floor(N / 2);
      for (var x = 2; x <= N - 3; x++) if (Math.abs(x - cx) > 1) add(x, cy);
      for (var y = 2; y <= N - 3; y++) if (Math.abs(y - cy) > 1) add(cx, y);
    } else if (terrain === 'ring' && N >= 12) {
      var c = Math.floor(N / 2), o = 3;
      for (var rx = o; rx <= N - 1 - o; rx++) {
        if (Math.abs(rx - c) > 1) { add(rx, o); add(rx, N - 1 - o); }
      }
      for (var ry = o; ry <= N - 1 - o; ry++) {
        if (Math.abs(ry - c) > 1) { add(o, ry); add(N - 1 - o, ry); }
      }
    } else if (terrain === 'maze' && N >= 14) {
      /* 随机迷宫：每隔 5 格一道墙，分割成小房间，每段墙随机开 1–2 格门洞保证连通 */
      var wallRows = [], wallCols = [], q;
      for (q = 4; q <= N - 4; q += 5) { wallRows.push(q); wallCols.push(q); }
      var cellSet = Object.create(null);
      wallRows.forEach(function (wy) { for (var x = 1; x <= N - 2; x++) cellSet[x + ',' + wy] = true; });
      wallCols.forEach(function (wx) { for (var y = 1; y <= N - 2; y++) cellSet[wx + ',' + y] = true; });
      function carveSpan(fixed, lo, hi, horizontal) {
        if (hi - lo < 1) return;
        var door = lo + Math.floor(rnd() * (hi - lo + 1));
        var len = (rnd() < 0.45 && hi - lo >= 2) ? 2 : 1;
        for (var k = 0; k < len; k++) {
          var pos = Math.min(hi, door + k);
          if (horizontal) delete cellSet[pos + ',' + fixed];
          else delete cellSet[fixed + ',' + pos];
        }
      }
      wallRows.forEach(function (wy) {
        var segs = [1].concat(wallCols, [N - 1]);
        for (var i = 0; i < segs.length - 1; i++) carveSpan(wy, segs[i] + 1, segs[i + 1] - 1, true);
      });
      wallCols.forEach(function (wx) {
        var segs = [1].concat(wallRows, [N - 1]);
        for (var i = 0; i < segs.length - 1; i++) carveSpan(wx, segs[i] + 1, segs[i + 1] - 1, false);
      });
      Object.keys(cellSet).forEach(function (kk) {
        var xy = kk.split(',');
        add(Number(xy[0]), Number(xy[1]));
      });
    } else if (terrain === 'corridor' && N >= 12) {
      /* 蛇形走廊：每隔 4 格一道横向长墙，左右交替留一个缺口，逼蛇走之字路线；避开各模式出生行 */
      var spawnRows = [Math.floor(N / 2), Math.max(2, Math.round(N * 0.35)), Math.min(N - 3, Math.round(N * 0.65))];
      var rowIdx = 0;
      for (var wy = 2; wy <= N - 3; wy += 4) {
        if (spawnRows.indexOf(wy) >= 0) continue;
        var gapX = (rowIdx % 2 === 0) ? 1 : N - 2;
        for (var wx = 1; wx <= N - 2; wx++) if (wx !== gapX) add(wx, wy);
        rowIdx++;
      }
    } else if (terrain === 'custom') {
      (custom || []).forEach(function (p) { if (p.x < N && p.y < N) add(p.x, p.y); });
    }
    return out;
  }

  function occupied(G) {
    var set = Object.create(null);
    G.snakes.forEach(function (s) {
      s.body.forEach(function (p) { set[key(p.x, p.y)] = true; });
    });
    G.apples.forEach(function (a) { set[key(a.x, a.y)] = true; });
    G.obstacles.forEach(function (o) { set[key(o.x, o.y)] = true; });
    return set;
  }

  function pickKind(G) {
    if (!G.cfg.items || rnd() >= 0.24) return 'normal';
    var r = rnd();
    return r < 0.34 ? 'gold' : r < 0.52 ? 'ice' : r < 0.66 ? 'shrink'
      : r < 0.80 ? 'shield' : r < 0.91 ? 'slow' : 'magnet';
  }

  function spawnApple(G, canItem) {
    var b = bounds(G), occ = occupied(G), free = [];
    for (var y = b.lo; y <= b.hi; y++) {
      for (var x = b.lo; x <= b.hi; x++) {
        if (!occ[key(x, y)]) free.push({ x: x, y: y });
      }
    }
    if (!free.length) return null;
    var p = free[Math.floor(rnd() * free.length)];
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
      queue: [],                      /* 转向预输入队列（最多 2 步） */
      alive: true, frozen: 0, score: 0, apples: 0, items: 0,
      shield: 0, magnet: 0, slow: 0,  /* 护盾层数 / 磁铁剩余步数 / 沙漏减速剩余拍 */
      combo: 0, comboUntil: 0, multiplier: 1, crash: null, crashBy: null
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
    /* 出生点以及朝向前方的 3 格必须无障碍，任何地形都不至于开局第一拍就撞死 */
    var clearCells = pos.player.concat(pos.opponent);
    var pHead = pos.player[0], oHead = pos.opponent[0];
    for (var ka = 1; ka <= 3; ka++) {
      clearCells.push({ x: pHead.x + ka, y: pHead.y });
      clearCells.push({ x: oHead.x - ka, y: oHead.y });
    }
    G.obstacles = G.obstacles.filter(function (o) {
      return !hasXY(clearCells, o.x, o.y);
    });
    rebuildObsSet(G);
  }

  function snapshot() {
    return {
      tick: G.tick, phase: G.phase, margin: G.margin,
      overBy: G.overBy || null, winner: G.winner || null,
      level: G.level, levelScore: G.levelScore, levelTarget: G.levelTarget, totalScore: G.totalScore,
      score: G.cfg.mode === 'challenge' ? G.totalScore : (G.snakes[0] ? G.snakes[0].score : 0),
      obstacles: G.obstacles.map(function (o) { return { x: o.x, y: o.y }; }),
      apples: G.apples.map(function (a) { return { x: a.x, y: a.y, kind: a.kind }; }),
      snakes: G.snakes.map(function (s) {
        return {
          id: s.id, name: s.name, color: s.color,
          body: s.body.map(function (p) { return { x: p.x, y: p.y }; }),
          dir: { x: s.dir.x, y: s.dir.y }, alive: s.alive, frozen: s.frozen,
          shield: s.shield || 0, magnet: s.magnet || 0, slow: s.slow || 0,
          crash: s.crash ? { x: s.crash.x, y: s.crash.y } : null,
          crashBy: s.crashBy || null,
          score: s.score, combo: s.combo, multiplier: s.multiplier
        };
      })
    };
  }

  function recordFrame() {
    if (!G) return;
    G.frames.push(snapshot());
    if (G.frames.length > MAX_FRAMES) G.frames.shift();
  }

  function newGame(cfg) {
    cfg = normalizeCfg(cfg);
    activeRng = (cfg.seed !== undefined) ? mulberry32(cfg.seed) : null;
    var N = cfg.grid;
    G = {
      cfg: cfg,
      phase: 'playing',
      tick: 0,
      margin: 0,
      snakes: [],
      apples: [],
      obstacles: buildObstacles(cfg.terrain, N, cfg.customObstacles),
      obsSet: Object.create(null),
      frames: [],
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
      recorded: false,
      slowUntil: 0,
      shieldUsed: false
    };
    resetSnakes(G);

    if (cfg.mode === 'challenge') {
      G.snakes[0].name = '你';
      log(G, '闯关开始：第 1 关，目标 ' + G.levelTarget + ' 分' +
        (cfg.challenge.timeLimit ? '，限时 ' + cfg.challenge.timeLimit + ' 秒' : '，不限时'));
    } else {
      var mname = { solo: '单人经典', ai: 'AI 对战', pvp: '双人热座', daily: '每日挑战' }[cfg.mode];
      log(G, (cfg.mode === 'daily' ? '每日挑战（' + (cfg.date || '今日') + '）开局：' : '开局：') + mname + '，方格 ' + N + '×' + N +
        (cfg.wrapWall ? '，边界穿行' : '') + (cfg.terrain !== 'none' ? '，地形已启用' : ''));
    }
    spawnApple(G, false);
    spawnApple(G, false);
    recordFrame();
    return G;
  }

  function state() { return G; }
  function replayData() {
    if (!G) return null;
    return {
      cfg: JSON.parse(JSON.stringify(G.cfg)),
      frames: G.frames.slice(),
      logs: G.logs.slice()
    };
  }

  function snakeById(id) {
    if (!G) return null;
    for (var i = 0; i < G.snakes.length; i++) if (G.snakes[i].id === id) return G.snakes[i];
    return null;
  }

  /* 转向预输入：最多缓存 2 个转向，逐拍消费；禁止 180° 掉头与重复同向 */
  function setDir(id, dx, dy) {
    if (!G || G.phase !== 'playing') return false;
    var s = snakeById(id);
    if (!s || !s.alive || s.frozen > 0) return false;
    var q = s.queue || (s.queue = []);
    var last = q.length ? q[q.length - 1] : s.dir;
    if (dx === -last.x && dy === -last.y) return false;
    if (dx === last.x && dy === last.y) return false;
    if (q.length >= 2) return false;
    q.push({ x: dx, y: dy });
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
    recordFrame();
  }

  function remainingSec() {
    if (!G || !G.deadline) return null;
    return Math.max(0, Math.ceil((G.deadline - Date.now()) / 1000));
  }
  function comboLeftSec(s) {
    if (!G || !G.cfg.combo || !s || s.combo <= 0) return 0;
    return Math.max(0, Math.ceil((s.comboUntil - Date.now()) / 1000));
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
    G.obstacles = G.obstacles.filter(function (o) { return inPlay(o.x, o.y, b); });
    rebuildObsSet(G);
    log(G, '场地缩小：四周各收 ' + ch.shrinkStep + ' 格（' + (b.hi - b.lo + 1) + '×' + (b.hi - b.lo + 1) + '）', true);
    return deaths;
  }

  function applyItem(s, apple) {
    var kind = apple.kind || 'normal';
    var base = kind === 'gold' ? 30 : kind === 'normal' ? 10 : 15;
    var mult = 1;
    if (G.cfg.combo) {
      s.combo = (Date.now() <= s.comboUntil) ? s.combo + 1 : 1;
      s.comboUntil = Date.now() + COMBO_MS;
      s.multiplier = Math.min(3, s.combo);
      mult = s.multiplier;
    }
    var pts = base * mult;
    s.score += pts;
    s.apples++;
    if (kind !== 'normal') s.items++;
    if (G.cfg.mode === 'challenge') {
      G.levelScore += pts;
      G.totalScore += pts;
    }
    var suffix = mult > 1 ? '，连击 ×' + mult : '';
    if (kind === 'shrink') {
      while (s.body.length > 3) s.body.pop();
      log(G, s.name + ' 吃到缩身苹果（+' + pts + ' 分' + suffix + '）', s.id === 'player');
    } else {
      if (kind === 'ice') {
        G.snakes.forEach(function (o) {
          if (o !== s && o.alive) { o.frozen = 6; log(G, o.name + ' 被冰苹果冻住 6 步', true); }
        });
      } else if (kind === 'shield') {
        s.shield = Math.min(2, (s.shield || 0) + 1);
        log(G, s.name + ' 吃到护盾苹果（+' + pts + ' 分' + suffix + '，护盾 ' + s.shield + ' 层）', true);
      } else if (kind === 'slow') {
        var others = G.snakes.filter(function (o) { return o !== s && o.alive; });
        if (others.length) {
          others.forEach(function (o) { o.slow = Math.max(o.slow || 0, 6); });
          log(G, s.name + ' 吃到沙漏苹果（+' + pts + ' 分' + suffix + '，对手减速 6 拍）', true);
        } else {
          G.slowUntil = Date.now() + 4000;
          log(G, s.name + ' 吃到沙漏苹果（+' + pts + ' 分' + suffix + '，节奏放慢 4 秒）', true);
        }
      } else if (kind === 'magnet') {
        s.magnet = 6;
        log(G, s.name + ' 吃到磁铁苹果（+' + pts + ' 分' + suffix + '，磁力 6 步）', true);
      }
      if (kind === 'gold' || kind === 'ice' || kind === 'normal') {
        log(G, s.name + ' 吃到' + (kind === 'gold' ? '金苹果' : kind === 'ice' ? '冰苹果' : '苹果') +
          '（+' + pts + ' 分' + suffix + '）', kind !== 'normal' || s.id === 'player' || mult > 1);
      }
    }
    return pts;
  }

  /* 一步推进：同时结算缩边、蛇头移动、道具苹果、连击、撞墙/撞障碍/撞身 */
  function step() {
    if (!G || G.phase !== 'playing') return null;

    /* 闯关限时判定 */
    if (G.deadline && Date.now() >= G.deadline) {
      finish('timeout', null);
      log(G, '时间到，闯关失败', true);
      recordFrame();
      return { timeout: true, eaten: false, deaths: [] };
    }
    G.tick++;

    /* 连击超时归零 */
    if (G.cfg.combo) {
      G.snakes.forEach(function (s) {
        if (s.combo > 0 && Date.now() > s.comboUntil) {
          s.combo = 0; s.multiplier = 1;
          log(G, s.name + ' 连击中断', false);
        }
      });
    }

    var b = bounds(G);
    var deaths = [];
    var shrinkDeaths = G.cfg.mode === 'challenge' ? applyShrink() : null;
    if (shrinkDeaths && shrinkDeaths.length) {
      shrinkDeaths.forEach(function (d) {
        deaths.push(d);
        d.snake.crash = d.snake.body[0] || { x: -1, y: -1 };
        d.snake.crashBy = d.reason || 'wall';
      });
    }
    if (deaths.length) {
      finish(deaths[0].reason, null);
      recordFrame();
      return { eaten: false, deaths: deaths };
    }
    b = bounds(G);

    /* 沙漏减速：剩余拍数递减，奇数拍原地不动（半速） */
    G.snakes.forEach(function (sn) {
      sn.slowSkip = false;
      if (sn.alive && sn.frozen <= 0 && sn.slow > 0) {
        sn.slow--;
        sn.slowSkip = (sn.slow % 2 === 1);
      }
    });
    var moving = G.snakes.filter(function (s) { return s.alive && s.frozen <= 0 && !s.slowSkip; });
    var plans = [], i, s;

    /* 1) 消费转向队列、计算目标格与撞墙/撞障碍 */
    for (i = 0; i < moving.length; i++) {
      s = moving[i];
      var dq = s.queue || (s.queue = []);
      var expect = dq.length ? dq[dq.length - 1] : s.dir;
      if (s.queued && (s.queued.x !== expect.x || s.queued.y !== expect.y)) {
        /* 兼容直接改 s.queued 的调用方（旧接口/测试）：以 queued 为准，清掉旧队列 */
        dq.length = 0;
        if (!(s.queued.x === -s.dir.x && s.queued.y === -s.dir.y)) s.dir = { x: s.queued.x, y: s.queued.y };
      } else {
        var nd = dq.length ? dq.shift() : null;
        if (nd && !(nd.x === -s.dir.x && nd.y === -s.dir.y)) s.dir = { x: nd.x, y: nd.y };
      }
      s.queued = dq.length ? { x: dq[dq.length - 1].x, y: dq[dq.length - 1].y } : { x: s.dir.x, y: s.dir.y };
      var nx = s.body[0].x + s.dir.x, ny = s.body[0].y + s.dir.y;
      if (G.cfg.wrapWall) {
        nx = (nx + G.cfg.grid) % G.cfg.grid;
        ny = (ny + G.cfg.grid) % G.cfg.grid;
      }
      var out = !inPlay(nx, ny, b);
      var obs = !out && !!G.obsSet[key(nx, ny)];
      var apple = null;
      if (!out && !obs) {
        for (var j = 0; j < G.apples.length; j++) {
          if (G.apples[j].x === nx && G.apples[j].y === ny) { apple = G.apples[j]; break; }
        }
      }
      plans.push({
        snake: s, next: { x: nx, y: ny }, hitWall: out || obs,
        reason: obs ? 'obstacle' : 'wall',
        ate: apple, grows: !!apple && apple.kind !== 'shrink', die: false
      });
    }

    /* 2) 预测移动后的身体（不吃则尾格让出） */
    plans.forEach(function (p) {
      if (p.hitWall) { p.die = true; return; }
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

    /* 3.5) 护盾抵挡：有护盾的蛇取消本次死亡，原地停一拍并消耗 1 层 */
    plans.forEach(function (p) {
      if (!p.die || !(p.snake.shield > 0)) return;
      p.snake.shield--;
      p.die = false;
      p.rescued = true;
      p.ate = null;
      p.predicted = p.snake.body.map(function (pt) { return { x: pt.x, y: pt.y }; });
      G.shieldUsed = true;
      log(G, p.snake.name + ' 的护盾抵挡了撞击（剩 ' + p.snake.shield + ' 层）', true);
    });
    /* 被护盾留下的蛇仍占据原位：其他要撞进来的蛇改判撞到对方蛇身 */
    plans.forEach(function (p) {
      if (!p.rescued) return;
      var occ = Object.create(null);
      p.predicted.forEach(function (pt) { occ[key(pt.x, pt.y)] = true; });
      plans.forEach(function (o) {
        if (o === p || o.die || o.rescued) return;
        if (occ[key(o.next.x, o.next.y)]) { o.die = true; o.reason = 'opponent'; }
      });
    });

    /* 4) 应用移动与吃苹果 */
    var eatenAny = false, itemEaten = false;
    plans.forEach(function (p) {
      if (p.die) {
        p.snake.alive = false;
        p.snake.crash = p.next;
        p.snake.crashBy = p.reason;
        deaths.push({ snake: p.snake, reason: p.reason });
        log(G, p.snake.name + (p.reason === 'wall' ? ' 撞墙了' :
          p.reason === 'obstacle' ? ' 撞到障碍' :
          p.reason === 'self' ? ' 撞到自己' : p.reason === 'head' ? ' 迎头相撞' : ' 撞到对方蛇身'), true);
        return;
      }
      p.snake.body = p.predicted;
      if (p.ate) {
        for (var ai = G.apples.length - 1; ai >= 0; ai--) {
          if (G.apples[ai].x === p.ate.x && G.apples[ai].y === p.ate.y) { G.apples.splice(ai, 1); break; }
        }
        applyItem(p.snake, p.ate);
        eatenAny = true;
        if (p.ate.kind && p.ate.kind !== 'normal') itemEaten = true;
      }
    });
    /* 冻结倒计时 */
    G.snakes.forEach(function (sn) { if (sn.alive && sn.frozen > 0) sn.frozen--; });

    /* 4.5) 磁铁：把蛇头 2 格内的苹果向蛇头方向吸一格（目标格必须为空） */
    G.snakes.forEach(function (sn) {
      if (sn.alive && sn.magnet > 0) {
        var hd = sn.body[0];
        G.apples.forEach(function (a) {
          var mdx = hd.x - a.x, mdy = hd.y - a.y;
          var md = Math.abs(mdx) + Math.abs(mdy);
          if (md < 1 || md > 2) return;
          var tx = a.x + (mdx > 0 ? 1 : mdx < 0 ? -1 : 0);
          var ty = a.y + (mdy > 0 ? 1 : mdy < 0 ? -1 : 0);
          if (!inPlay(tx, ty, b) || G.obsSet[key(tx, ty)]) return;
          for (var mi = 0; mi < G.apples.length; mi++) {
            if (G.apples[mi] !== a && G.apples[mi].x === tx && G.apples[mi].y === ty) return;
          }
          for (var si = 0; si < G.snakes.length; si++) {
            if (hasXY(G.snakes[si].body, tx, ty)) return;
          }
          a.x = tx; a.y = ty;
        });
      }
      if (sn.magnet > 0) sn.magnet--;
    });

    /* 5) 补苹果：保底 1 个；每次吃到后按概率额外掉落，上限 MAX_APPLES */
    if (eatenAny) {
      var pChance = G.cfg.appleChance / 100;
      for (var r = 0; r < EXTRA_ROLLS && G.apples.length < MAX_APPLES; r++) {
        if (rnd() < pChance) spawnApple(G, true);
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
        var wid = function (sn) { return sn.id === 'player' && G.cfg.mode === 'pvp' ? 'player1' : sn.id; };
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

    recordFrame();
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
    G.slowUntil = 0;
    resetSnakes(G);
    G.snakes[0].name = '你';
    G.phase = 'playing';
    spawnApple(G, false);
    spawnApple(G, false);
    log(G, '进入第 ' + G.level + ' 关：目标 ' + G.levelTarget + ' 分' +
      (G.cfg.challenge.timeLimit ? '，限时 ' + G.cfg.challenge.timeLimit + ' 秒' : ''), true);
    recordFrame();
    return G;
  }

  return {
    DIRS: DIRS, MODES: MODES, TERRAINS: TERRAINS,
    MAX_APPLES: MAX_APPLES, COMBO_MS: COMBO_MS, MAX_FRAMES: MAX_FRAMES,
    normalizeCfg: normalizeCfg, buildObstacles: buildObstacles,
    newGame: newGame, state: state, replayData: replayData, snapshot: snapshot,
    snakeById: snakeById, setDir: setDir, setPhase: setPhase,
    step: step, nextLevel: nextLevel, end: end, log: log,
    mulberry32: mulberry32,
    bounds: bounds, remainingSec: remainingSec, comboLeftSec: comboLeftSec
  };
})();
