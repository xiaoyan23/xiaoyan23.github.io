/* ============ 中国象棋 · 引擎（规则 / 走法 / 记谱 / 终局） ============ */
/* 棋盘：9 列 × 10 行。行 0 = 黑方（上方）底线，行 9 = 红方（下方）底线，红先走。
   棋子：红 K帅 A仕 B相 N马 R车 C炮 P兵 ／ 黑 k将 a士 b象 n马 r车 c炮 p卒 */
var Engine = (function () {
  'use strict';

  var COLS = 9, ROWS = 10;

  function idx(r, c) { return r * COLS + c; }
  function rowOf(i) { return Math.floor(i / COLS); }
  function colOf(i) { return i % COLS; }
  function isRed(p) { return !!p && p >= 'A' && p <= 'Z'; }
  function isBlack(p) { return !!p && p >= 'a' && p <= 'z'; }
  function sideOf(p) { return isRed(p) ? 'r' : (isBlack(p) ? 'b' : null); }
  function enemy(s) { return s === 'r' ? 'b' : 'r'; }
  function typeOf(p) { return p ? p.toLowerCase() : ''; }

  function inPalace(side, r, c) {
    if (c < 3 || c > 5) return false;
    return side === 'r' ? (r >= 7 && r <= 9) : (r >= 0 && r <= 2);
  }

  var LABELS = {
    K: '帅', A: '仕', B: '相', N: '马', R: '车', C: '炮', P: '兵',
    k: '将', a: '士', b: '象', n: '马', r: '车', c: '炮', p: '卒'
  };

  var INITIAL = (function () {
    var b = new Array(ROWS * COLS), i;
    for (i = 0; i < b.length; i++) b[i] = null;
    function put(r, c, p) { b[idx(r, c)] = p; }
    var back = ['r', 'n', 'b', 'a', 'k', 'a', 'b', 'n', 'r'];
    for (i = 0; i < 9; i++) put(0, i, back[i]);
    put(2, 1, 'c'); put(2, 7, 'c');
    [0, 2, 4, 6, 8].forEach(function (c) { put(3, c, 'p'); });
    [0, 2, 4, 6, 8].forEach(function (c) { put(6, c, 'P'); });
    put(7, 1, 'C'); put(7, 7, 'C');
    var red = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
    for (i = 0; i < 9; i++) put(9, i, red[i]);
    return b;
  })();

  function findKings(b) {
    var k = { r: -1, b: -1 };
    for (var i = 0; i < ROWS * COLS; i++) {
      if (b[i] === 'K') k.r = i;
      else if (b[i] === 'k') k.b = i;
    }
    return k;
  }

  function hashPos(pos) {
    var s = '';
    for (var i = 0; i < ROWS * COLS; i++) s += pos.board[i] || '.';
    return s + '|' + pos.turn;
  }

  /* ---------------- 攻击判定（含飞将） ----------------
     返回 sq 是否被 by 一方攻击；用于王的安全过滤（自将非法）。 */
  function isAttacked(b, sq, by) {
    var r = rowOf(sq), c = colOf(sq), i, rr, cc, p, dr, dc;

    /* 车 / 炮：四方向扫描 */
    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (var d = 0; d < 4; d++) {
      dr = dirs[d][0]; dc = dirs[d][1];
      rr = r + dr; cc = c + dc;
      var screen = false;
      while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS) {
        p = b[idx(rr, cc)];
        if (!p) {
          if (!screen) { /* 空点：车可直达；炮未架时可直达 */ }
        } else {
          if (!screen) {
            if (sideOf(p) === by && typeOf(p) === 'r') return true;
            screen = true;
          } else {
            if (sideOf(p) === by && typeOf(p) === 'c') return true;
            break;
          }
        }
        rr += dr; cc += dc;
      }
    }

    /* 马：目标周围 8 个日字点，腿在马与目标之间的“腰”上 */
    var HORSE = [
      [-2, -1, -1, -1], [-2, 1, -1, 1], [2, -1, 1, -1], [2, 1, 1, 1],
      [-1, -2, -1, -1], [-1, 2, -1, 1], [1, -2, 1, -1], [1, 2, 1, 1]
    ];
    for (i = 0; i < 8; i++) {
      rr = r + HORSE[i][0]; cc = c + HORSE[i][1];
      if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) continue;
      p = b[idx(rr, cc)];
      if (p && sideOf(p) === by && typeOf(p) === 'n') {
        if (!b[idx(r + HORSE[i][2], c + HORSE[i][3])]) return true;
      }
    }

    /* 象 / 塞象眼 */
    var ELE = [[-2, -2], [-2, 2], [2, -2], [2, 2]];
    for (i = 0; i < 4; i++) {
      rr = r + ELE[i][0]; cc = c + ELE[i][1];
      if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) continue;
      p = b[idx(rr, cc)];
      if (p && sideOf(p) === by && typeOf(p) === 'b') {
        if (!b[idx(r + ELE[i][0] / 2, c + ELE[i][1] / 2)]) return true;
      }
    }

    /* 士 */
    var ADV = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (i = 0; i < 4; i++) {
      rr = r + ADV[i][0]; cc = c + ADV[i][1];
      if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) continue;
      p = b[idx(rr, cc)];
      if (p && sideOf(p) === by && typeOf(p) === 'a' && inPalace(by, rr, cc)) return true;
    }

    /* 将 / 帅：九宫直行一步 + 飞将（同列无子对脸） */
    var KNG = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (i = 0; i < 4; i++) {
      rr = r + KNG[i][0]; cc = c + KNG[i][1];
      if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) continue;
      p = b[idx(rr, cc)];
      if (p && sideOf(p) === by && typeOf(p) === 'k' && inPalace(by, rr, cc)) return true;
    }
    for (rr = r - 1; rr >= 0; rr--) {
      p = b[idx(rr, c)];
      if (p) { if (sideOf(p) === by && typeOf(p) === 'k') return true; break; }
    }
    for (rr = r + 1; rr < ROWS; rr++) {
      p = b[idx(rr, c)];
      if (p) { if (sideOf(p) === by && typeOf(p) === 'k') return true; break; }
    }

    /* 兵 / 卒 */
    if (by === 'r') {
      if (r + 1 < ROWS && b[idx(r + 1, c)] === 'P') return true;
      if (r <= 4) {
        if (c > 0 && b[idx(r, c - 1)] === 'P') return true;
        if (c < COLS - 1 && b[idx(r, c + 1)] === 'P') return true;
      }
    } else {
      if (r - 1 >= 0 && b[idx(r - 1, c)] === 'p') return true;
      if (r >= 5) {
        if (c > 0 && b[idx(r, c - 1)] === 'p') return true;
        if (c < COLS - 1 && b[idx(r, c + 1)] === 'p') return true;
      }
    }
    return false;
  }

  /* ---------------- 伪合法着法 ---------------- */
  function addMove(b, out, side, from, to) {
    var t = b[to];
    if (t) {
      if (sideOf(t) === side) return;      /* 己方子不可落 */
      if (typeOf(t) === 'k') return;       /* 永不直接吃将 */
    }
    out.push({ from: from, to: to });
  }

  /* 车直行 / 炮走同车、吃子须恰隔一炮架 */
  function rayMoves(b, out, side, r, c, isCannon) {
    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    var from = idx(r, c);
    for (var d = 0; d < 4; d++) {
      var rr = r + dirs[d][0], cc = c + dirs[d][1];
      var screen = false;
      while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS) {
        var t = b[idx(rr, cc)];
        if (!t) {
          if (!isCannon || !screen) out.push({ from: from, to: idx(rr, cc) });
        } else {
          if (!isCannon) {
            if (sideOf(t) !== side && typeOf(t) !== 'k') out.push({ from: from, to: idx(rr, cc) });
            break;
          } else {
            if (!screen) screen = true;              /* 第一个子当炮架 */
            else {
              if (sideOf(t) !== side && typeOf(t) !== 'k') out.push({ from: from, to: idx(rr, cc) });
              break;
            }
          }
        }
        rr += dirs[d][0]; cc += dirs[d][1];
      }
    }
  }

  var HORSE_T = [[-2, -1], [-2, 1], [2, -1], [2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2]];
  var ELE_T = [[-2, -2], [-2, 2], [2, -2], [2, 2]];
  var ADV_T = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  var KNG_T = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  function pseudoMoves(pos, side) {
    var b = pos.board, out = [];
    for (var i = 0; i < ROWS * COLS; i++) {
      var p = b[i];
      if (!p || sideOf(p) !== side) continue;
      var r = rowOf(i), c = colOf(i), t = typeOf(p), j, nr, nc;

      if (t === 'r') { rayMoves(b, out, side, r, c, false); continue; }
      if (t === 'c') { rayMoves(b, out, side, r, c, true); continue; }

      if (t === 'n') {
        for (j = 0; j < 8; j++) {
          nr = r + HORSE_T[j][0]; nc = c + HORSE_T[j][1];
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          var lr = Math.abs(HORSE_T[j][0]) === 2 ? r + HORSE_T[j][0] / 2 : r;
          var lc = Math.abs(HORSE_T[j][1]) === 2 ? c + HORSE_T[j][1] / 2 : c;
          if (b[idx(lr, lc)]) continue;             /* 蹩马腿 */
          addMove(b, out, side, i, idx(nr, nc));
        }
        continue;
      }

      if (t === 'b') {
        for (j = 0; j < 4; j++) {
          nr = r + ELE_T[j][0]; nc = c + ELE_T[j][1];
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          if (side === 'r' ? nr < 5 : nr > 4) continue;             /* 不过河 */
          if (b[idx(r + ELE_T[j][0] / 2, c + ELE_T[j][1] / 2)]) continue; /* 塞象眼 */
          addMove(b, out, side, i, idx(nr, nc));
        }
        continue;
      }

      if (t === 'a') {
        for (j = 0; j < 4; j++) {
          nr = r + ADV_T[j][0]; nc = c + ADV_T[j][1];
          if (!inPalace(side, nr, nc)) continue;
          addMove(b, out, side, i, idx(nr, nc));
        }
        continue;
      }

      if (t === 'k') {
        for (j = 0; j < 4; j++) {
          nr = r + KNG_T[j][0]; nc = c + KNG_T[j][1];
          if (!inPalace(side, nr, nc)) continue;
          addMove(b, out, side, i, idx(nr, nc));
        }
        continue;
      }

      if (t === 'p') {
        if (side === 'r') {
          if (r > 0) addMove(b, out, side, i, idx(r - 1, c));           /* 直进 */
          if (r <= 4) {                                                 /* 过河后可横走 */
            if (c > 0) addMove(b, out, side, i, idx(r, c - 1));
            if (c < COLS - 1) addMove(b, out, side, i, idx(r, c + 1));
          }
        } else {
          if (r < ROWS - 1) addMove(b, out, side, i, idx(r + 1, c));
          if (r >= 5) {
            if (c > 0) addMove(b, out, side, i, idx(r, c - 1));
            if (c < COLS - 1) addMove(b, out, side, i, idx(r, c + 1));
          }
        }
        continue;
      }
    }
    return out;
  }

  /* ---------------- 落子 / 撤销（供搜索与规则共用） ---------------- */
  function make(pos, mv) {
    var b = pos.board;
    var cap = b[mv.to];
    var piece = b[mv.from];
    b[mv.to] = piece;
    b[mv.from] = null;
    if (typeOf(piece) === 'k') pos.kings[sideOf(piece)] = mv.to;
    return { cap: cap };
  }

  function unmake(pos, mv, undo) {
    var b = pos.board;
    b[mv.from] = b[mv.to];
    b[mv.to] = undo.cap;
    if (typeOf(b[mv.from]) === 'k') pos.kings[sideOf(b[mv.from])] = mv.from;
  }

  function kingAttacked(pos, side) {
    var sq = pos.kings[side];
    if (sq === undefined || sq < 0 || !pos.board[sq]) return true;  /* 无王视同被杀 */
    return isAttacked(pos.board, sq, enemy(side));
  }

  /* 合法着法：伪合法 + 走完己方王不受攻（含飞将） */
  function legalMoves(pos, side) {
    if (!pos) return [];
    side = side || pos.turn;
    var ms = pseudoMoves(pos, side), out = [];
    for (var i = 0; i < ms.length; i++) {
      var mv = ms[i];
      var u = make(pos, mv);
      var bad = kingAttacked(pos, side);
      unmake(pos, mv, u);
      if (!bad) out.push(mv);
    }
    return out;
  }

  /* ---------------- 记谱（中国象棋标准） ----------------
     红方：汉字数字一~九，按红方视角从右到左（列 8 → 一，列 0 → 九）
     黑方：阿拉伯数字 1~9，按黑方视角（列 0 → 1，列 8 → 9）
     进/退/平：车炮兵帅类进退跟步数，马相仕类进退跟目标路数，平后跟目标路数
     同一路有两个同种子时用 前/后 前缀（并省略纵线号） */
  var CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  var DIAG = { n: 1, b: 1, a: 1 };

  function fileNum(side, c) { return side === 'r' ? CN[8 - c] : String(c + 1); }
  function stepNum(side, n) { return side === 'r' ? CN[n - 1] : String(n); }

  function notation(pos, from, to) {
    var p = pos.board[from];
    if (!p) return '';
    var side = sideOf(p), t = typeOf(p);
    var fr = rowOf(from), fc = colOf(from), tr = rowOf(to), tc = colOf(to);

    /* 同列同种子 → 前/后 */
    var same = [];
    for (var r = 0; r < ROWS; r++) {
      var q = pos.board[idx(r, fc)];
      if (q && typeOf(q) === t && sideOf(q) === side) same.push(idx(r, fc));
    }
    var prefix = '';
    if (same.length >= 2) {
      same.sort(function (a, b) {
        var ra = rowOf(a), rb = rowOf(b);
        return side === 'r' ? ra - rb : rb - ra;   /* 前 = 更靠近对方 */
      });
      var k = same.indexOf(from);
      if (same.length === 2) prefix = k === 0 ? '前' : '后';
      else if (same.length === 3) prefix = ['前', '中', '后'][k];
      else prefix = k === 0 ? '前' : (k === same.length - 1 ? '后' : (['二', '三', '四', '五', '六'][k - 1] || '第' + (k + 1)));
    }

    var head = prefix + LABELS[p] + (prefix ? '' : fileNum(side, fc));
    var dir, num;
    if (tr === fr) {
      dir = '平'; num = fileNum(side, tc);
    } else {
      var adv = side === 'r' ? tr < fr : tr > fr;
      dir = adv ? '进' : '退';
      num = DIAG[t] ? fileNum(side, tc) : stepNum(side, Math.abs(tr - fr));
    }
    return head + dir + num;
  }

  /* ---------------- 局面状态 ---------------- */
  var G = null;

  function newGame(cfg) {
    cfg = cfg || {};
    var humanSide;
    if (cfg.humanSide === 'r' || cfg.humanSide === 'b') humanSide = cfg.humanSide;
    else if (cfg.redIsHuman === true) humanSide = 'r';
    else if (cfg.redIsHuman === false) humanSide = 'b';
    else humanSide = 'r';
    var mode = cfg.mode === 'pvp' ? 'pvp' : (cfg.mode === 'multi' ? 'multi' : 'ai');
    var difficulty = ['easy', 'normal', 'hard', 'master'].indexOf(cfg.difficulty) >= 0 ? cfg.difficulty : 'normal';
    if (mode !== 'ai') humanSide = null;   /* 双人 / 多人热座：双方都是人 */
    var board = Array.isArray(cfg.board) ? cfg.board.slice() : INITIAL.slice();
    var turn = cfg.turn === 'b' ? 'b' : 'r';
    var puzzle = cfg.puzzle || null;
    var hintLimit = Number(cfg.hintLimit);
    if (!isFinite(hintLimit) || hintLimit <= 0) hintLimit = -1;   /* -1 / 0 都表示不限次数 */
    else hintLimit = Math.floor(hintLimit);

    G = {
      board: board,
      kings: findKings(board),
      turn: turn,
      over: false, winner: null, reason: null,
      history: [], positions: [], lastMove: null, noCapture: 0,
      started: true, recorded: false, hintLeft: hintLimit, puzzle: puzzle,
      /* 顶层与 cfg 双份暴露，UI 直接读取 */
      mode: mode, humanSide: humanSide, difficulty: difficulty,
      longCheckRule: cfg.longCheckRule === true,
      cfg: { mode: mode, difficulty: difficulty, humanSide: humanSide, board: board.slice(), turn: turn, puzzle: puzzle, hintLimit: hintLimit, longCheckRule: cfg.longCheckRule === true }
    };
    G.positions.push(hashPos(G));
    return G;
  }

  /* 测试 / 调试用：直接摆子 */
  function setPosition(board, turn) {
    var b = board.slice();
    var old = G;
    var cfg = (old && old.cfg) ? old.cfg : { mode: 'ai', difficulty: 'normal', humanSide: 'r' };
    G = {
      board: b,
      kings: findKings(b),
      turn: turn === 'b' ? 'b' : 'r',
      over: false, winner: null, reason: null,
      history: [], positions: [], lastMove: null, noCapture: 0,
      started: true, recorded: false,
      mode: cfg.mode, humanSide: cfg.humanSide, difficulty: cfg.difficulty,
      longCheckRule: cfg.longCheckRule === true,
      cfg: cfg
    };
    G.positions.push(hashPos(G));
    return G;
  }

  function state() { return G; }

  function result() {
    if (!G) return { over: false, winner: null, reason: null };
    return { over: G.over, winner: G.winner, reason: G.reason };
  }

  function endWith(pos, winner, reason) {
    pos.over = true; pos.winner = winner; pos.reason = reason;
  }

  /* 终局判定：轮到走棋一方无任何合法着法即自动判负（被将军=将死，未被将军=困毙）。
     将死 / 困毙优先于重复局面与 120 半回合判和，避免绝杀着同时触发和棋计数时误判和。 */
  function checkTerminal(pos) {
    if (!pos || pos.over) return false;
    pos.kings = findKings(pos.board);   /* 复核王位，避免缓存异常导致误判终局 */
    var side = pos.turn;
    if (legalMoves(pos, side).length > 0) return false;
    endWith(pos, enemy(side), kingAttacked(pos, side) ? 'checkmate' : 'stalemate');
    return true;
  }

  /* 长将 / 长捉（简化规则）：三次重复时检查最近一个循环内双方的着法性质。
     若恰好一方每步都将军 → 该方长将判负；若恰好一方每步都捉子（非将军） → 该方长捉判负；
     其余情况（未开启规则 / 双方均犯 / 均不犯）仍按重复局面判和。 */
  function resolveRepetition(pos) {
    if (!pos.longCheckRule) { endWith(pos, null, 'repetition'); return; }
    var cur = pos.positions[pos.positions.length - 1];
    var prev = -1;
    for (var i = pos.positions.length - 2; i >= 0; i--) {
      if (pos.positions[i] === cur) { prev = i; break; }
    }
    if (prev < 0) { endWith(pos, null, 'repetition'); return; }
    var cycle = pos.history.slice(prev);
    var checkOff = [], chaseOff = [];
    ['r', 'b'].forEach(function (sd) {
      var ms = cycle.filter(function (m) { return m.side === sd; });
      if (!ms.length) return;
      var allCheck = ms.every(function (m) { return m.gaveCheck === true; });
      var allChase = ms.every(function (m) { return m.gaveCheck !== true && m.gaveChase >= 0; });
      if (allCheck) checkOff.push(sd);
      else if (allChase) chaseOff.push(sd);
    });
    if (checkOff.length === 1) { endWith(pos, enemy(checkOff[0]), 'longCheck'); return; }
    if (checkOff.length === 0 && chaseOff.length === 1) { endWith(pos, enemy(chaseOff[0]), 'longChase'); return; }
    endWith(pos, null, 'repetition');
  }

  function countLast(pos) {
    var h = pos.positions[pos.positions.length - 1], n = 0;
    for (var i = 0; i < pos.positions.length; i++) if (pos.positions[i] === h) n++;
    return n;
  }

  /* 走子：返回 {ok, notation, captured, check, over, winner, reason} */
  function move(pos, from, to) {
    if (!pos) return { ok: false, reason: 'nopos' };
    if (pos.over) return { ok: false, reason: 'over' };
    var side = pos.turn;
    var list = legalMoves(pos, side);
    var mv = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].from === from && list[i].to === to) { mv = list[i]; break; }
    }
    if (!mv) return { ok: false, reason: 'illegal' };

    var piece = pos.board[from];
    var cap = pos.board[to];
    var note = notation(pos, from, to);
    var noCapBefore = pos.noCapture;
    make(pos, mv);
    pos.turn = enemy(side);
    var hist = {
      from: from, to: to, side: side, piece: piece,
      captured: cap, notation: note, noCaptureBefore: noCapBefore,
      gaveCheck: false, gaveChase: -1
    };
    pos.history.push(hist);
    pos.lastMove = { from: from, to: to };
    pos.noCapture = (cap || typeOf(piece) === 'p') ? 0 : (noCapBefore + 1);
    pos.positions.push(hashPos(pos));

    var res = {
      ok: true, notation: note, captured: cap, check: false,
      over: false, winner: null, reason: null
    };
    var opp = pos.turn;
    var gaveCheck = kingAttacked(pos, opp);
    var chaseTo = -1;
    if (!gaveCheck) {
      var pm = pseudoMoves(pos, side);
      for (var k = 0; k < pm.length; k++) {
        if (pm[k].from === to) {
          var target = pos.board[pm[k].to];
          if (target && sideOf(target) === opp && typeOf(target) !== 'k') { chaseTo = pm[k].to; break; }
        }
      }
    }
    hist.gaveCheck = gaveCheck;
    hist.gaveChase = chaseTo;
    if (checkTerminal(pos)) {
      /* 将死与困毙（无子可动）均为负，且优先于和棋计数 */
    } else if (countLast(pos) >= 3) {
      resolveRepetition(pos);                              /* 重复局面：和棋或长将 / 长捉判负 */
    } else if (pos.noCapture >= 120) {
      endWith(pos, null, 'draw120');                       /* 120 半回合无吃子且无兵卒移动判和 */
    } else if (gaveCheck) {
      res.check = true;
    }
    res.over = pos.over; res.winner = pos.winner; res.reason = pos.reason;
    return res;
  }

  /* 悔棋：撤销最后一手，恢复棋盘 / 行棋方 / 计数 / 终局状态 */
  function undo(pos) {
    pos = pos || G;
    if (!pos || !pos.history.length) return false;
    var h = pos.history.pop();
    unmake(pos, { from: h.from, to: h.to }, { cap: h.captured });
    pos.turn = h.side;
    pos.noCapture = h.noCaptureBefore;
    pos.positions.pop();
    pos.lastMove = pos.history.length
      ? { from: pos.history[pos.history.length - 1].from, to: pos.history[pos.history.length - 1].to }
      : null;
    pos.over = false; pos.winner = null; pos.reason = null;
    return true;
  }

  function resign(pos, side) {
    pos = pos || G;
    if (!pos || pos.over) return false;
    endWith(pos, enemy(side), 'resign');
    return true;
  }

  /* 超时判负：side 一方时限用完，判对方胜 */
  function timeout(pos, side) {
    pos = pos || G;
    if (!pos || pos.over) return false;
    endWith(pos, enemy(side), 'timeout');
    return true;
  }

  function declareDraw(pos, reason) {
    pos = pos || G;
    if (!pos || pos.over) return false;
    endWith(pos, null, reason || 'agree');
    return true;
  }

  function isCheck(side, pos) {
    pos = pos || G;
    if (!pos) return false;
    return kingAttacked(pos, side);
  }

  function isCheckmate(side, pos) {
    pos = pos || G;
    if (!pos) return false;
    side = side || pos.turn;
    return kingAttacked(pos, side) && legalMoves(pos, side).length === 0;
  }

  function isStalemate(side, pos) {
    pos = pos || G;
    if (!pos) return false;
    side = side || pos.turn;
    return !kingAttacked(pos, side) && legalMoves(pos, side).length === 0;
  }

  /* 棋谱回放：从初始局面重演 moves 的前 step 手，返回独立的局面对象（不影响当前对局 G） */
  function replayAt(moves, step) {
    moves = moves || [];
    var n = Math.max(0, Math.min(step === undefined ? moves.length : step, moves.length));
    var b = INITIAL.slice();
    var pos = {
      board: b, kings: findKings(b), turn: 'r',
      history: [], positions: [], lastMove: null, noCapture: 0,
      over: false, winner: null, reason: null
    };
    for (var i = 0; i < n; i++) {
      var h = moves[i];
      var from = (h.f !== undefined) ? h.f : h.from;
      var to = (h.t !== undefined) ? h.t : h.to;
      var side = pos.turn;
      var piece = pos.board[from], cap = pos.board[to];
      var note = notation(pos, from, to);
      var noCapBefore = pos.noCapture;
      make(pos, { from: from, to: to });
      pos.turn = enemy(side);
      pos.history.push({ from: from, to: to, side: side, piece: piece, captured: cap, notation: note, noCaptureBefore: noCapBefore });
      pos.lastMove = { from: from, to: to };
      pos.noCapture = (cap || typeOf(piece) === 'p') ? 0 : (noCapBefore + 1);
    }
    return pos;
  }

  return {
    COLS: COLS, ROWS: ROWS, INITIAL: INITIAL, LABELS: LABELS,
    idx: idx, rowOf: rowOf, colOf: colOf, sideOf: sideOf, enemy: enemy, typeOf: typeOf,
    newGame: newGame, setPosition: setPosition, state: state, result: result,
    pseudoMoves: pseudoMoves, legalMoves: legalMoves,
    make: make, unmake: unmake, kingAttacked: kingAttacked,
    move: move, undo: undo, resign: resign, timeout: timeout, declareDraw: declareDraw,
    checkTerminal: checkTerminal,
    isCheck: isCheck, isCheckmate: isCheckmate, isStalemate: isStalemate,
    notation: notation, hashPos: hashPos, replayAt: replayAt
  };
})();
