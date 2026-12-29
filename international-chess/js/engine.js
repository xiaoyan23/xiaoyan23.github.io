/* ============ 国际象棋 · 完整规则引擎 ============
   棋盘 0=a8 … 7=h8, 56=a1 … 63=h1；大写=白，小写=黑
   支持：王车易位、吃过路兵、升变、将死/困毙（无子可动均判负）、50 步、三次重复、子力不足、SAN 记谱
   内部 make/unmake 供搜索与悔棋共用，不依赖任何外部资源。 */
var Engine = (function () {
  'use strict';

  var CAP = 1, EP = 2, CASTLE_K = 4, CASTLE_Q = 8, DOUBLE = 16, PROMO = 32;
  var WK = 1, WQ = 2, BK = 4, BQ = 8;
  var KNIGHT_D = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  var KING_D = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  var DIAG_D = [[-1,-1],[-1,1],[1,-1],[1,1]];
  var ORTH_D = [[-1,0],[1,0],[0,-1],[0,1]];

  function colorOf(p) { return p === p.toUpperCase() ? 'w' : 'b'; }
  function typeOf(p) { return p.toUpperCase(); }
  function opp(c) { return c === 'w' ? 'b' : 'w'; }
  function rowOf(sq) { return sq >> 3; }
  function colOf(sq) { return sq & 7; }
  function sqOf(r, c) { return r * 8 + c; }
  function inside(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
  function sqName(sq) { return 'abcdefgh'[colOf(sq)] + (8 - rowOf(sq)); }
  function nameToSq(s) {
    if (!s || s.length !== 2) return -1;
    var c = 'abcdefgh'.indexOf(s[0]), r = 8 - Number(s[1]);
    return inside(r, c) ? sqOf(r, c) : -1;
  }
  function uci(m) {
    return sqName(m.from) + sqName(m.to) + (m.promo ? typeOf(m.promo).toLowerCase() : '');
  }

  function newGame() {
    var back = 'RNBQKBNR';
    var b = new Array(64).fill('');
    for (var c = 0; c < 8; c++) {
      b[c] = back[c].toLowerCase();
      b[8 + c] = 'p';
      b[48 + c] = 'P';
      b[56 + c] = back[c];
    }
    var s = {
      board: b, turn: 'w', castling: WK | WQ | BK | BQ, ep: -1, half: 0, full: 1,
      ksq: { w: 60, b: 4 }, posKeys: [], history: [], san: []
    };
    s.posKeys.push(posKey(s));
    return s;
  }

  /* 位置键（含实际可用的吃过路兵目标格，贴近 FIDE 三次重复判定） */
  function epEffective(s) {
    if (s.ep < 0) return -1;
    var r = rowOf(s.ep), c = colOf(s.ep), pawn = s.turn === 'w' ? 'P' : 'p';
    var dir = s.turn === 'w' ? 1 : -1; /* 威胁格在目标格的前一排 */
    var srcR = r + dir;
    if (srcR < 0 || srcR > 7) return -1;
    if (c > 0 && s.board[sqOf(srcR, c - 1)] === pawn) return s.ep;
    if (c < 7 && s.board[sqOf(srcR, c + 1)] === pawn) return s.ep;
    return -1;
  }
  function posKey(s) {
    return s.board.join('') + '|' + s.turn + '|' + s.castling + '|' + epEffective(s);
  }

  function isAttacked(s, sq, by) {
    var b = s.board, r = rowOf(sq), c = colOf(sq), i, rr, cc, q, p;
    /* 兵 */
    if (by === 'w') {
      if (r < 7 && c > 0 && b[sqOf(r + 1, c - 1)] === 'P') return true;
      if (r < 7 && c < 7 && b[sqOf(r + 1, c + 1)] === 'P') return true;
    } else {
      if (r > 0 && c > 0 && b[sqOf(r - 1, c - 1)] === 'p') return true;
      if (r > 0 && c < 7 && b[sqOf(r - 1, c + 1)] === 'p') return true;
    }
    /* 马 */
    var n = by === 'w' ? 'N' : 'n';
    for (i = 0; i < 8; i++) {
      rr = r + KNIGHT_D[i][0]; cc = c + KNIGHT_D[i][1];
      if (inside(rr, cc) && b[sqOf(rr, cc)] === n) return true;
    }
    /* 王 */
    var k = by === 'w' ? 'K' : 'k';
    for (i = 0; i < 8; i++) {
      rr = r + KING_D[i][0]; cc = c + KING_D[i][1];
      if (inside(rr, cc) && b[sqOf(rr, cc)] === k) return true;
    }
    /* 象 / 后（斜线） */
    var bp = by === 'w' ? 'B' : 'b', qp = by === 'w' ? 'Q' : 'q';
    for (i = 0; i < 4; i++) {
      rr = r + DIAG_D[i][0]; cc = c + DIAG_D[i][1];
      while (inside(rr, cc)) {
        p = b[sqOf(rr, cc)];
        if (p) { if (p === bp || p === qp) return true; break; }
        rr += DIAG_D[i][0]; cc += DIAG_D[i][1];
      }
    }
    /* 车 / 后（直线） */
    var rp = by === 'w' ? 'R' : 'r';
    for (i = 0; i < 4; i++) {
      rr = r + ORTH_D[i][0]; cc = c + ORTH_D[i][1];
      while (inside(rr, cc)) {
        p = b[sqOf(rr, cc)];
        if (p) { if (p === rp || p === qp) return true; break; }
        rr += ORTH_D[i][0]; cc += ORTH_D[i][1];
      }
    }
    return false;
  }

  function inCheck(s, color) {
    return isAttacked(s, s.ksq[color], opp(color));
  }

  function pseudoMoves(s, color, onlyFrom) {
    var b = s.board, out = [], c = color || s.turn;
    var r, cc, rr, cc2, from, to, p, tp, dir, promos, i;

    function push(m) { if (onlyFrom === undefined || onlyFrom === null || m.from === onlyFrom) out.push(m); }
    function addPawn(fromSq, toSq) {
      var rTo = rowOf(toSq), flags = 0, pr = b[toSq] ? CAP : 0;
      if (toSq === s.ep) {
        flags |= EP | CAP;
        pr = CAP;
      }
      var capSq = (flags & EP) ? toSq + (c === 'w' ? 8 : -8) : toSq;
      var capPiece = pr ? b[capSq] : '';
      if (rTo === 0 || rTo === 7) {
        promos = ['q', 'r', 'b', 'n'];
        for (var k = 0; k < 4; k++) {
          push({ from: fromSq, to: toSq, piece: p, captured: capPiece,
            promo: c === 'w' ? promos[k].toUpperCase() : promos[k], flags: flags | PROMO | pr });
        }
      } else {
        push({ from: fromSq, to: toSq, piece: p, captured: capPiece,
          promo: '', flags: flags | pr });
      }
    }

    for (from = 0; from < 64; from++) {
      if (onlyFrom !== undefined && onlyFrom !== null && from !== onlyFrom) continue;
      p = b[from];
      if (!p || colorOf(p) !== c) continue;
      tp = typeOf(p);
      r = rowOf(from); cc = colOf(from);

      if (tp === 'P') {
        dir = c === 'w' ? -1 : 1;
        var r1 = r + dir;
        if (inside(r1, cc) && !b[sqOf(r1, cc)]) {
          addPawn(from, sqOf(r1, cc));
          var start = c === 'w' ? 6 : 1;
          var r2 = r + dir * 2;
          if (r === start && inside(r2, cc) && !b[sqOf(r2, cc)]) {
            push({ from: from, to: sqOf(r2, cc), piece: p, captured: '', promo: '', flags: DOUBLE });
          }
        }
        for (i = -1; i <= 1; i += 2) {
          var c2 = cc + i;
          if (!inside(r1, c2)) continue;
          to = sqOf(r1, c2);
          if ((b[to] && colorOf(b[to]) !== c) || to === s.ep) addPawn(from, to);
        }
      } else if (tp === 'N') {
        for (i = 0; i < 8; i++) {
          rr = r + KNIGHT_D[i][0]; cc2 = cc + KNIGHT_D[i][1];
          if (!inside(rr, cc2)) continue;
          to = sqOf(rr, cc2);
          if (b[to] && colorOf(b[to]) === c) continue;
          push({ from: from, to: to, piece: p, captured: b[to], promo: '', flags: b[to] ? CAP : 0 });
        }
      } else if (tp === 'K') {
        for (i = 0; i < 8; i++) {
          rr = r + KING_D[i][0]; cc2 = cc + KING_D[i][1];
          if (!inside(rr, cc2)) continue;
          to = sqOf(rr, cc2);
          if (b[to] && colorOf(b[to]) === c) continue;
          push({ from: from, to: to, piece: p, captured: b[to], promo: '', flags: b[to] ? CAP : 0 });
        }
      } else {
        var dirs = tp === 'B' ? DIAG_D : tp === 'R' ? ORTH_D : DIAG_D.concat(ORTH_D);
        for (i = 0; i < dirs.length; i++) {
          rr = r + dirs[i][0]; cc2 = cc + dirs[i][1];
          while (inside(rr, cc2)) {
            to = sqOf(rr, cc2);
            if (b[to]) {
              if (colorOf(b[to]) !== c) push({ from: from, to: to, piece: p, captured: b[to], promo: '', flags: CAP });
              break;
            }
            push({ from: from, to: to, piece: p, captured: '', promo: '', flags: 0 });
            rr += dirs[i][0]; cc2 += dirs[i][1];
          }
        }
      }
    }

    /* 王车易位：王与车未动、路径为空、王经过与落点均不受攻击 */
    var enemy = opp(c), kingHome = c === 'w' ? 60 : 4;
    if (onlyFrom === undefined || onlyFrom === null || onlyFrom === kingHome) {
      if (c === 'w') {
        if ((s.castling & WK) && s.ksq.w === 60 && b[63] === 'R' && !b[61] && !b[62] &&
            !isAttacked(s, 60, enemy) && !isAttacked(s, 61, enemy) && !isAttacked(s, 62, enemy)) {
          push({ from: 60, to: 62, piece: 'K', captured: '', promo: '', flags: CASTLE_K });
        }
        if ((s.castling & WQ) && s.ksq.w === 60 && b[56] === 'R' && !b[57] && !b[58] && !b[59] &&
            !isAttacked(s, 60, enemy) && !isAttacked(s, 59, enemy) && !isAttacked(s, 58, enemy)) {
          push({ from: 60, to: 58, piece: 'K', captured: '', promo: '', flags: CASTLE_Q });
        }
      } else {
        if ((s.castling & BK) && s.ksq.b === 4 && b[7] === 'r' && !b[5] && !b[6] &&
            !isAttacked(s, 4, enemy) && !isAttacked(s, 5, enemy) && !isAttacked(s, 6, enemy)) {
          push({ from: 4, to: 6, piece: 'k', captured: '', promo: '', flags: CASTLE_K });
        }
        if ((s.castling & BQ) && s.ksq.b === 4 && b[0] === 'r' && !b[1] && !b[2] && !b[3] &&
            !isAttacked(s, 4, enemy) && !isAttacked(s, 3, enemy) && !isAttacked(s, 2, enemy)) {
          push({ from: 4, to: 2, piece: 'k', captured: '', promo: '', flags: CASTLE_Q });
        }
      }
    }
    return out;
  }

  function make(s, m) {
    var b = s.board, color = s.turn;
    s.history.push({
      m: m, castling: s.castling, ep: s.ep, half: s.half, full: s.full,
      ksqW: s.ksq.w, ksqB: s.ksq.b, key: s.posKeys[s.posKeys.length - 1]
    });

    var capturedSq = m.flags & EP ? m.to + (color === 'w' ? 8 : -8) : m.to;
    b[m.to] = m.promo ? m.promo : m.piece;
    b[m.from] = '';
    if (m.flags & EP) b[capturedSq] = '';
    if (m.flags & CASTLE_K) {
      if (color === 'w') { b[63] = ''; b[61] = 'R'; }
      else { b[7] = ''; b[5] = 'r'; }
    }
    if (m.flags & CASTLE_Q) {
      if (color === 'w') { b[56] = ''; b[59] = 'R'; }
      else { b[0] = ''; b[3] = 'r'; }
    }
    if (m.piece === 'K') s.ksq.w = m.to;
    if (m.piece === 'k') s.ksq.b = m.to;

    /* 易位权更新 */
    if (m.piece === 'K') s.castling &= ~(WK | WQ);
    if (m.piece === 'k') s.castling &= ~(BK | BQ);
    if (m.from === 63 || m.to === 63) s.castling &= ~WK;
    if (m.from === 56 || m.to === 56) s.castling &= ~WQ;
    if (m.from === 7 || m.to === 7) s.castling &= ~BK;
    if (m.from === 0 || m.to === 0) s.castling &= ~BQ;

    s.ep = (m.flags & DOUBLE) ? (m.from + m.to) / 2 : -1;
    s.half = (typeOf(m.piece) === 'P' || m.captured) ? 0 : s.half + 1;
    if (color === 'b') s.full++;
    s.turn = opp(color);
    s.posKeys.push(posKey(s));
  }

  function unmake(s) {
    var u = s.history.pop();
    if (!u) return null;
    var m = u.m, b = s.board, color = opp(s.turn);
    b[m.from] = m.piece;
    b[m.to] = m.captured ? (m.flags & EP ? '' : m.captured) : '';
    if (m.flags & EP) b[m.to + (color === 'w' ? 8 : -8)] = m.captured;
    if (m.flags & CASTLE_K) {
      if (color === 'w') { b[61] = ''; b[63] = 'R'; }
      else { b[5] = ''; b[7] = 'r'; }
    }
    if (m.flags & CASTLE_Q) {
      if (color === 'w') { b[59] = ''; b[56] = 'R'; }
      else { b[3] = ''; b[0] = 'r'; }
    }
    s.castling = u.castling; s.ep = u.ep; s.half = u.half; s.full = u.full;
    s.ksq.w = u.ksqW; s.ksq.b = u.ksqB;
    s.turn = color;
    s.posKeys.pop();
    return m;
  }

  function legalMoves(s, from, color) {
    var c = color || s.turn;
    var ps = pseudoMoves(s, c, from);
    var out = [];
    for (var i = 0; i < ps.length; i++) {
      make(s, ps[i]);
      if (!inCheck(s, c)) out.push(ps[i]);
      unmake(s);
    }
    return out;
  }

  function findMove(s, from, to, promo) {
    var ms = legalMoves(s, from, s.turn);
    for (var i = 0; i < ms.length; i++) {
      if (ms[i].to === to && (!promo || typeOf(ms[i].promo) === typeOf(promo))) return ms[i];
    }
    return null;
  }

  function findUCI(s, uciStr) {
    var from = nameToSq(uciStr.slice(0, 2)), to = nameToSq(uciStr.slice(2, 4));
    var pr = uciStr.length > 4 ? uciStr[4].toUpperCase() : '';
    return findMove(s, from, to, pr);
  }

  function toSAN(s, m) {
    var str = '';
    if (m.flags & CASTLE_K) str = 'O-O';
    else if (m.flags & CASTLE_Q) str = 'O-O-O';
    else {
      var tp = typeOf(m.piece);
      var isPawn = tp === 'P';
      var others = [], all = legalMoves(s, null, s.turn);
      for (var i = 0; i < all.length; i++) {
        if (all[i].from !== m.from && all[i].to === m.to && all[i].piece === m.piece) others.push(all[i]);
      }
      if (!isPawn && others.length) {
        var sameFile = false, sameRank = false;
        for (i = 0; i < others.length; i++) {
          if (colOf(others[i].from) === colOf(m.from)) sameFile = true;
          if (rowOf(others[i].from) === rowOf(m.from)) sameRank = true;
        }
        if (!sameFile) str += 'abcdefgh'[colOf(m.from)];
        else if (!sameRank) str += (8 - rowOf(m.from));
        else str += sqName(m.from);
      }
      if (!isPawn) str += tp;
      if (m.captured) {
        if (isPawn) str += 'abcdefgh'[colOf(m.from)];
        str += 'x';
      }
      str += sqName(m.to);
      if (m.promo) str += '=' + typeOf(m.promo);
    }
    make(s, m);
    if (inCheck(s, s.turn)) str += legalMoves(s, null, s.turn).length ? '+' : '#';
    unmake(s);
    return str;
  }

  function play(s, m) {
    var san = toSAN(s, m);
    make(s, m);
    var rec = { san: san, uci: uci(m), color: opp(s.turn), move: m };
    s.san.push(rec);
    return rec;
  }

  function undo(s) {
    var rec = s.san.pop();
    if (rec) unmake(s);
    return rec || null;
  }

  function insufficient(s) {
    var minors = 0, bishops = [], colorBishop = 0, i, p, t;
    for (i = 0; i < 64; i++) {
      p = s.board[i];
      if (!p) continue;
      t = typeOf(p);
      if (t === 'K') continue;
      if (t === 'P' || t === 'R' || t === 'Q') return false;
      if (t === 'N') { minors++; if (minors > 1) return false; }
      else if (t === 'B') {
        minors++;
        var sqColor = (rowOf(i) + colOf(i)) & 1;
        if (bishops.length && sqColor !== bishops[0]) return false;
        bishops.push(sqColor);
      }
    }
    return true;
  }

  function status(s) {
    var n = legalMoves(s, null, s.turn).length;
    var other = opp(s.turn);
    if (!n) {
      if (inCheck(s, s.turn)) {
        return { over: true, result: other, reason: 'checkmate', label: '将死', detail: other === 'w' ? '白方胜' : '黑方胜' };
      }
      /* 困毙（完全无子可动，即使当前未被将军）：同样立即判负，由对方获胜 */
      return {
        over: true, result: other, reason: 'stalemate', label: '困毙',
        detail: (other === 'w' ? '白方胜' : '黑方胜') + ' · 困毙（无子可动判负）'
      };
    }
    if (s.half >= 100) return { over: true, result: 'draw', reason: 'fifty', label: '50 步规则', detail: '和棋 · 50 步规则' };
    var key = s.posKeys[s.posKeys.length - 1], cnt = 0;
    for (var i = 0; i < s.posKeys.length; i++) if (s.posKeys[i] === key) cnt++;
    if (cnt >= 3) return { over: true, result: 'draw', reason: 'repetition', label: '三次重复局面', detail: '和棋 · 三次重复局面' };
    if (insufficient(s)) return { over: true, result: 'draw', reason: 'material', label: '子力不足', detail: '和棋 · 子力不足' };
    return { over: false, result: '', reason: '', label: '', detail: '', check: inCheck(s, s.turn) };
  }

  function fen(s) {
    var rows = [];
    for (var r = 0; r < 8; r++) {
      var line = '', empty = 0;
      for (var c = 0; c < 8; c++) {
        var p = s.board[sqOf(r, c)];
        if (p) { if (empty) { line += empty; empty = 0; } line += p; } else empty++;
      }
      if (empty) line += empty;
      rows.push(line);
    }
    var cr = (s.castling & WK ? 'K' : '') + (s.castling & WQ ? 'Q' : '') +
             (s.castling & BK ? 'k' : '') + (s.castling & BQ ? 'q' : '');
    return rows.join('/') + ' ' + s.turn + ' ' + (cr || '-') + ' ' +
           (s.ep < 0 ? '-' : sqName(s.ep)) + ' ' + s.half + ' ' + s.full;
  }

  function loadFEN(str) {
    var parts = str.trim().split(/\s+/);
    if (parts.length < 4) return null;
    var s = newGame(), b = new Array(64).fill('');
    var rows = parts[0].split('/');
    if (rows.length !== 8) return null;
    for (var r = 0; r < 8; r++) {
      var c = 0;
      for (var i = 0; i < rows[r].length; i++) {
        var ch = rows[r][i];
        if (ch >= '1' && ch <= '8') c += Number(ch);
        else {
          if (c > 7 || !/^[pnbrqkPNBRQK]$/.test(ch)) return null;
          b[sqOf(r, c)] = ch;
          if (ch === 'K') s.ksq.w = sqOf(r, c);
          if (ch === 'k') s.ksq.b = sqOf(r, c);
          c++;
        }
      }
      if (c !== 8) return null;
    }
    s.board = b;
    s.turn = parts[1] === 'b' ? 'b' : 'w';
    var cr = parts[2];
    s.castling = (cr.indexOf('K') >= 0 ? WK : 0) | (cr.indexOf('Q') >= 0 ? WQ : 0) |
                 (cr.indexOf('k') >= 0 ? BK : 0) | (cr.indexOf('q') >= 0 ? BQ : 0);
    s.ep = parts[3] === '-' ? -1 : nameToSq(parts[3]);
    s.half = parts[4] ? Number(parts[4]) || 0 : 0;
    s.full = parts[5] ? Number(parts[5]) || 1 : 1;
    s.posKeys = [posKey(s)]; s.history = []; s.san = [];
    return s;
  }

  function perft(s, depth) {
    if (depth === 0) return 1;
    var ms = legalMoves(s, null, s.turn), total = 0;
    for (var i = 0; i < ms.length; i++) {
      make(s, ms[i]);
      total += perft(s, depth - 1);
      unmake(s);
    }
    return total;
  }

  return {
    CAP: CAP, EP: EP, CASTLE_K: CASTLE_K, CASTLE_Q: CASTLE_Q, DOUBLE: DOUBLE, PROMO: PROMO,
    colorOf: colorOf, typeOf: typeOf, opp: opp, rowOf: rowOf, colOf: colOf,
    sqName: sqName, nameToSq: nameToSq,
    uci: uci, newGame: newGame, loadFEN: loadFEN, fen: fen, posKey: posKey,
    isAttacked: isAttacked, inCheck: inCheck, pseudoMoves: pseudoMoves, legalMoves: legalMoves,
    findMove: findMove, findUCI: findUCI, make: make, unmake: unmake,
    toSAN: toSAN, play: play, undo: undo, status: status, insufficient: insufficient, perft: perft
  };
})();
