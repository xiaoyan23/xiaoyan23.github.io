/* ============ 五子棋 · 引擎（规则 / 落子 / 判胜 / 悔棋） ============ */
var Engine = (function () {
  'use strict';

  var N = 15;
  var DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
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

  /* 开新局：mode = 'ai'（人机）| 'pvp'（本地双人） */
  function newGame(cfg) {
    cfg = cfg || {};
    var mode = cfg.mode === 'pvp' ? 'pvp' : 'ai';
    var pc = mode === 'ai' ? resolveColor(cfg.playerColor) : 0;
    var diff = ['easy', 'normal', 'hard'].indexOf(cfg.difficulty) >= 0 ? cfg.difficulty : 'normal';
    G = {
      cfg: {
        mode: mode, difficulty: diff,
        playerColor: mode === 'ai' ? pc : 0
      },
      mode: mode,
      difficulty: diff,
      playerColor: pc,           /* 人机模式：玩家执子 1=黑 2=白 */
      aiColor: mode === 'ai' ? 3 - pc : 0,
      board: emptyBoard(),
      moves: [],                 /* [{x,y,color,n}] */
      turn: 1,                   /* 黑先 */
      phase: 'playing',          /* 'playing' | 'over' */
      winner: 0,                 /* 0=和 1=黑胜 2=白胜 */
      winLine: null,             /* 获胜连线 [{x,y}] */
      overBy: '',                /* 'win' | 'draw' | 'resign' */
      resigned: 0,               /* 认输方 */
      recorded: false            /* 战绩是否已记（防重复） */
    };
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

  function turnNow() { return (G.moves.length % 2 === 0) ? 1 : 2; }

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

  function canPlay(x, y) {
    return !!G && G.phase === 'playing' && inB(x, y) && G.board[idx(x, y)] === 0;
  }

  return {
    N: N, DIRS: DIRS,
    newGame: newGame, state: state,
    play: play, undo: undo, resign: resign,
    checkWin: checkWin, canPlay: canPlay,
    emptyBoard: emptyBoard, idx: idx, inB: inB
  };
})();
