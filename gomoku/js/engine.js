/* ============ 五子棋 · 引擎（规则 / 落子 / 判胜 / 悔棋） ============ */
var Engine = (function () {
  'use strict';

  var N = 15;
  var DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
  var HINT_TOTAL = -1;                                  /* 每局提示次数：默认 -1 = 无限制 */
  var HANDICAP_PTS = {                                  /* 让子预置点（黑子）：天元 + 对角星位 */
    2: [{ x: 7, y: 7 }, { x: 3, y: 3 }],
    3: [{ x: 7, y: 7 }, { x: 3, y: 3 }, { x: 11, y: 11 }]
  };
  var G = null;

  function emptyBoard() {
    var b = new Array(N * N);
    for (var i = 0; i < b.length; i++) b[i] = 0;
    return b;
  }
  function idx(x, y) { return y * N + x; }
  function inB(x, y) { return x >= 0 && x < N && y >= 0 && y < N; }

  /* 以 (x,y) 处已有 color 子为前提，沿四方向找 ≥5 连（含长连）；返回整条连子 */
  function checkWin(b, x, y, color) {
    if (!b || !inB(x, y) || b[idx(x, y)] !== color) return null;
    for (var d = 0; d < 4; d++) {
      var dx = DIRS[d][0], dy = DIRS[d][1];
      var sx = x, sy = y;
      while (inB(sx - dx, sy - dy) && b[idx(sx - dx, sy - dy)] === color) { sx -= dx; sy -= dy; }
      var ex = x, ey = y;
      while (inB(ex + dx, ey + dy) && b[idx(ex + dx, ey + dy)] === color) { ex += dx; ey += dy; }
      var cnt = 1, cx = sx, cy = sy;
      while (!(cx === ex && cy === ey)) { cx += dx; cy += dy; cnt++; }
      if (cnt >= 5) {
        var line = [];
        cx = sx; cy = sy;
        while (true) {
          line.push({ x: cx, y: cy });
          if (cx === ex && cy === ey) break;
          cx += dx; cy += dy;
        }
        return line;
      }
    }
    return null;
  }

  function resolveColor(c) {
    if (c === 1 || c === 2) return c;
    if (c === 'white' || c === 'w' || c === 2) return 2;
    if (c === 'black' || c === 'b' || c === 1) return 1;
    return Math.random() < 0.5 ? 1 : 2; /* 随机 */
  }

  /* 开新局：mode = 'ai'（人机）| 'pvp'（本地双人）
   * 可选：handicap = 2|3（人机让子：玩家执黑，预置黑子，AI 执白先行）
   *       puzzle = {id,name,stones:[{x,y,c}],turn}（残局：玩家执黑，按给定局面开始） */
  function newGame(cfg) {
    cfg = cfg || {};
    var mode = cfg.mode === 'pvp' ? 'pvp' : (cfg.mode === 'multi' ? 'multi' : 'ai');
    var diff = ['easy', 'normal', 'hard'].indexOf(cfg.difficulty) >= 0 ? cfg.difficulty : 'normal';
    var pz = (mode === 'ai' && cfg.puzzle && Array.isArray(cfg.puzzle.stones)) ? cfg.puzzle : null;
    var hc = (!pz && mode === 'ai' && (cfg.handicap === 2 || cfg.handicap === 3)) ? cfg.handicap : 0;
    var pc = mode === 'ai' ? ((hc || pz) ? 1 : resolveColor(cfg.playerColor)) : 0;
    /* 提示次数：默认不限制（-1）；可在开局前选 0 / 3 / 5 / 10 等有限次数 */
    var hl = (typeof cfg.hintLimit === 'number' && !isNaN(cfg.hintLimit) && cfg.hintLimit >= 0) ? Math.floor(cfg.hintLimit) : HINT_TOTAL;
    G = {
      cfg: {
        mode: mode, difficulty: diff,
        playerColor: mode === 'ai' ? pc : 0,
        handicap: hc,
        puzzle: pz,
        hintLimit: hl
      },
      mode: mode,
      difficulty: diff,
      playerColor: pc,           /* 人机模式：玩家执子 1=黑 2=白 */
      aiColor: mode === 'ai' ? 3 - pc : 0,
      board: emptyBoard(),
      moves: [],                 /* [{x,y,color,n}] 实际落子（不含预置子） */
      preset: [],                /* 预置子 [{x,y,c}]：让子 / 残局 */
      turn: 1,                   /* 当前该谁走 */
      firstTurn: 1,              /* 本局第一手是谁（黑 1；让子时白 2 先走） */
      phase: 'playing',          /* 'playing' | 'over' */
      winner: 0,                 /* 0=和 1=黑胜 2=白胜 */
      winLine: null,             /* 获胜连线 [{x,y}] */
      overBy: '',                /* 'win' | 'draw' | 'resign' | 'timeout' */
      resigned: 0,               /* 认输方 */
      timeoutBy: 0,              /* 超时判负方 */
      recorded: false,           /* 战绩是否已记（防重复） */
      historySaved: false,       /* 棋谱是否已存（防重复） */
      hintLeft: hl,              /* 剩余提示次数；-1 = 无限制 */
      handicap: hc,              /* 0 / 2 / 3 */
      puzzle: pz ? { id: pz.id, name: pz.name } : null
    };
    if (pz) {
      pz.stones.forEach(function (s) {
        G.board[idx(s.x, s.y)] = s.c;
        G.preset.push({ x: s.x, y: s.y, c: s.c });
      });
      G.firstTurn = pz.turn === 2 ? 2 : 1;
    } else if (hc) {
      HANDICAP_PTS[hc].forEach(function (p) {
        G.board[idx(p.x, p.y)] = 1;
        G.preset.push({ x: p.x, y: p.y, c: 1 });
      });
      G.firstTurn = 2;
    }
    G.turn = G.firstTurn;
    return G;
  }

  function state() { return G; }

  /* 落子；非法返回 null，合法返回结果对象 */
  function play(x, y) {
    if (!G || G.phase !== 'playing') return null;
    if (!inB(x, y)) return null;
    var i = idx(x, y);
    if (G.board[i] !== 0) return null;
    var color = G.turn;
    G.board[i] = color;
    G.moves.push({ x: x, y: y, color: color, n: G.moves.length + 1 });

    var line = checkWin(G.board, x, y, color);
    if (line) {
      G.phase = 'over';
      G.winner = color;
      G.winLine = line;
      G.overBy = 'win';
      return { x: x, y: y, color: color, over: true, winner: color, winLine: line };
    }
    if (G.moves.length >= N * N) {
      G.phase = 'over';
      G.winner = 0;
      G.winLine = null;
      G.overBy = 'draw';
      return { x: x, y: y, color: color, over: true, winner: 0, winLine: null };
    }
    G.turn = 3 - color;
    return { x: x, y: y, color: color, over: false, winner: 0, winLine: null };
  }

  function turnNow() { return (G.moves.length % 2 === 0) ? G.firstTurn : 3 - G.firstTurn; }

  /* 悔棋：双人撤回一手；人机撤回两手（回到玩家回合）；终局不可悔棋 */
  function undo() {
    if (!G || G.phase !== 'playing' || !G.moves.length) return false;
    var m = G.moves.pop();
    G.board[idx(m.x, m.y)] = 0;
    if (G.mode === 'ai') {
      while (G.moves.length && turnNow() !== G.playerColor) {
        m = G.moves.pop();
        G.board[idx(m.x, m.y)] = 0;
      }
    }
    G.turn = turnNow();
    return true;
  }

  /* 认输：color 默认当前落子方 */
  function resign(color) {
    if (!G || G.phase !== 'playing') return null;
    var c = (color === 1 || color === 2) ? color : G.turn;
    G.phase = 'over';
    G.winner = 3 - c;
    G.winLine = null;
    G.overBy = 'resign';
    G.resigned = c;
    return G;
  }

  /* 超时判负：color 默认当前落子方 */
  function timeout(color) {
    if (!G || G.phase !== 'playing') return null;
    var c = (color === 1 || color === 2) ? color : G.turn;
    G.phase = 'over';
    G.winner = 3 - c;
    G.winLine = null;
    G.overBy = 'timeout';
    G.timeoutBy = c;
    return G;
  }

  function canPlay(x, y) {
    return !!G && G.phase === 'playing' && inB(x, y) && G.board[idx(x, y)] === 0;
  }

  /* 存档用：整份对局快照（可 JSON 序列化） */
  function snapshot() { return G ? JSON.parse(JSON.stringify(G)) : null; }

  /* 从 localStorage 恢复对局：校验关键字段，不通过返回 false（不动当前 G） */
  function restore(obj) {
    if (!obj || typeof obj !== 'object') return false;
    if (!Array.isArray(obj.board) || obj.board.length !== N * N) return false;
    if (!Array.isArray(obj.moves)) return false;
    if (obj.turn !== 1 && obj.turn !== 2) return false;
    if (obj.phase !== 'playing' && obj.phase !== 'over') return false;
    for (var i = 0; i < obj.board.length; i++) {
      if (obj.board[i] !== 0 && obj.board[i] !== 1 && obj.board[i] !== 2) return false;
    }
    obj.cfg = (obj.cfg && typeof obj.cfg === 'object') ? obj.cfg : {};
    obj.preset = Array.isArray(obj.preset) ? obj.preset : [];
    obj.firstTurn = obj.firstTurn === 2 ? 2 : 1;
    obj.hintLeft = typeof obj.hintLeft === 'number' ? obj.hintLeft : HINT_TOTAL;
    obj.handicap = (obj.handicap === 2 || obj.handicap === 3) ? obj.handicap : 0;
    obj.puzzle = obj.puzzle || null;
    obj.timeoutBy = (obj.timeoutBy === 1 || obj.timeoutBy === 2) ? obj.timeoutBy : 0;
    obj.recorded = false;             /* 恢复的是进行中对局：打完后正常记战绩 / 棋谱 */
    obj.historySaved = false;
    G = obj;
    return true;
  }

  return {
    N: N, DIRS: DIRS, HINT_TOTAL: HINT_TOTAL,
    newGame: newGame, state: state,
    play: play, undo: undo, resign: resign, timeout: timeout,
    checkWin: checkWin, canPlay: canPlay,
    emptyBoard: emptyBoard, idx: idx, inB: inB,
    snapshot: snapshot, restore: restore
  };
})();
