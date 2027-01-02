/* ============ 五子棋 · 应用壳（存储 / 路由 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23gomoku.settings.v1';
  var STAT_KEY = 'xy23gomoku.stats.v1';
  var GAME_KEY = 'xy23gomoku.game.v1';       /* 进行中的对局（刷新/重开后继续） */
  var HIST_KEY = 'xy23gomoku.history.v1';    /* 最近完成的对局棋谱（回放 / 复盘） */
  var HIST_MAX = 20;
  var MULTI_KEY = 'xy23gomoku.multi.v1';     /* 多人对战：历届排行榜记录 */
  var MAX_MULTI = 30;
  var PUZZLE_KEY = 'xy23gomoku.puzzles.v1';  /* 残局工坊：本地自定义残局 */
  var PUZZLE_MAX = 30;
  var DAILY_KEY = 'xy23gomoku.daily.v1';     /* 每日残局挑战完成记录 */
  var PLAYERS_KEY = 'xy23gomoku.players.v1'; /* 多人赛常用玩家 / 上届名单 */
  var PLAYER_MAX = 20;

  var DEFAULTS = {
    mode: 'ai',            /* ai | pvp | multi */
    difficulty: 'normal',  /* easy | normal | hard */
    playerColor: 'black',  /* black | white | random */
    aiSpeed: 'normal',     /* fast | normal | slow */
    sound: true,
    showCoords: true,      /* 显示坐标 */
    showLast: true,        /* 最后落子红点标记 */
    showPreview: true,     /* 悬停落子预览 */
    boardWide: 100,        /* 棋盘大小：占可用宽度百分比 40–100，100=铺满 */
    theme: 'amber',        /* 界面配色：amber | celadon | moss | clay | mauve | slate */
    handicap: 0,           /* 人机让子：0 无 | 2 让二子 | 3 让三子 */
    multiSize: 3,          /* 多人对战人数：3 | 4 | 6 | 8 */
    multiFinal: 'bo1',     /* 4 / 6 / 8 人淘汰赛决赛：bo1 一场定胜负 | bo3 三局两胜 */
    multiThird: true,      /* 4 / 6 / 8 人单败赛：是否进行季军战（4 人双败赛下隐藏且强制关闭） */
    multiFifth: true,      /* 6 人赛：是否进行 5~6 名战 */
    multiDouble: false,    /* 4 人赛：是否启用双败赛制 */
    multiReset: true,      /* 4 人双败：总决赛重置赛（败者组冠军赢首场后双方各 1 败，再加赛一场） */
    multiLoop: false,      /* 3 人赛：是否启用双循环（随机 1 队与另两队各交战两次） */
    clockOn: false,        /* 对局计时 */
    clockMode: 'total',    /* total = 包干制 | move = 每步限时 */
    clockMin: 10,          /* 包干每方时限：5 | 10 | 15 分钟 */
    moveSec: 20,           /* 每步限时：10 | 20 | 30 秒 */
    hintLimit: -1          /* 每局提示次数：-1 无限制（默认） | 3 | 5 | 10 */
  };
  var STAT_DEF = {
    games: 0, wins: 0, losses: 0, draws: 0, pvp: 0, multi: 0,
    aiDiff: {
      easy: { g: 0, w: 0, d: 0 },
      normal: { g: 0, w: 0, d: 0 },
      hard: { g: 0, w: 0, d: 0 }
    },
    color: {
      black: { g: 0, w: 0 },
      white: { g: 0, w: 0 }
    },
    streak: { win: 0, best: 0 },
    recent: []
  };

  var S = {}, stats = {}, history = [], multiRecords = [];
  var customPuzzles = [];
  var daily = { lastDone: '', streak: 0, best: 0, total: 0 };
  var recentPlayers = [];
  var lastMulti = { names: [], byes: [] };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function intIn(v, min, max) {
    v = Number(v);
    return isFinite(v) && Math.floor(v) === v && v >= min && v <= max;
  }
  function strSlice(v, n) { return String(v === undefined || v === null ? '' : v).trim().slice(0, n); }

  function sanitizeSettings() {
    if (['ai', 'pvp', 'multi'].indexOf(S.mode) < 0) S.mode = DEFAULTS.mode;
    if (['easy', 'normal', 'hard'].indexOf(S.difficulty) < 0) S.difficulty = DEFAULTS.difficulty;
    if (['black', 'white', 'random'].indexOf(S.playerColor) < 0) S.playerColor = DEFAULTS.playerColor;
    if (['fast', 'normal', 'slow'].indexOf(S.aiSpeed) < 0) S.aiSpeed = DEFAULTS.aiSpeed;
    S.sound = !!S.sound;
    S.showCoords = !!S.showCoords;
    S.showLast = !!S.showLast;
    S.showPreview = !!S.showPreview;
    S.boardWide = Math.round(Number(S.boardWide));
    if (isNaN(S.boardWide) || S.boardWide < 40 || S.boardWide > 100) S.boardWide = DEFAULTS.boardWide;
    if (['amber', 'celadon', 'moss', 'clay', 'mauve', 'slate'].indexOf(S.theme) < 0) S.theme = DEFAULTS.theme;
    S.handicap = Number(S.handicap);
    if ([0, 2, 3].indexOf(S.handicap) < 0) S.handicap = DEFAULTS.handicap;
    S.multiSize = Number(S.multiSize);
    if ([3, 4, 6, 8].indexOf(S.multiSize) < 0) S.multiSize = DEFAULTS.multiSize;
    if (S.multiFinal !== 'bo3') S.multiFinal = 'bo1';
    S.multiThird = S.multiThird === undefined ? DEFAULTS.multiThird : !!S.multiThird;
    S.multiFifth = S.multiFifth === undefined ? DEFAULTS.multiFifth : !!S.multiFifth;
    S.multiDouble = S.multiDouble === undefined ? DEFAULTS.multiDouble : !!S.multiDouble;
    S.multiReset = S.multiReset === undefined ? DEFAULTS.multiReset : !!S.multiReset;
    S.multiLoop = S.multiLoop === undefined ? DEFAULTS.multiLoop : !!S.multiLoop;
    S.clockOn = !!S.clockOn;
    if (S.clockMode !== 'move') S.clockMode = 'total';
    S.clockMin = Number(S.clockMin);
    if ([5, 10, 15].indexOf(S.clockMin) < 0) S.clockMin = DEFAULTS.clockMin;
    S.moveSec = Number(S.moveSec);
    if ([10, 20, 30].indexOf(S.moveSec) < 0) S.moveSec = DEFAULTS.moveSec;
    S.hintLimit = Number(S.hintLimit);
    if ([-1, 3, 5, 10].indexOf(S.hintLimit) < 0) S.hintLimit = DEFAULTS.hintLimit;
  }

  function mergeStats(raw) {
    var out = clone(STAT_DEF);
    if (!raw || typeof raw !== 'object') return out;
    ['games', 'wins', 'losses', 'draws', 'pvp', 'multi'].forEach(function (k) {
      if (typeof raw[k] === 'number' && isFinite(raw[k])) out[k] = Math.max(0, raw[k]);
    });
    ['easy', 'normal', 'hard'].forEach(function (k) {
      var b = raw.aiDiff && raw.aiDiff[k];
      if (b && typeof b === 'object') {
        out.aiDiff[k].g = Math.max(0, Number(b.g) || 0);
        out.aiDiff[k].w = Math.max(0, Number(b.w) || 0);
        out.aiDiff[k].d = Math.max(0, Number(b.d) || 0);
      }
    });
    ['black', 'white'].forEach(function (k) {
      var b = raw.color && raw.color[k];
      if (b && typeof b === 'object') {
        out.color[k].g = Math.max(0, Number(b.g) || 0);
        out.color[k].w = Math.max(0, Number(b.w) || 0);
      }
    });
    if (raw.streak && typeof raw.streak === 'object') {
      out.streak.win = Math.max(0, Number(raw.streak.win) || 0);
      out.streak.best = Math.max(0, Number(raw.streak.best) || 0);
    }
    if (Array.isArray(raw.recent)) {
      out.recent = raw.recent.filter(function (x) { return x === 'w' || x === 'l' || x === 'd'; }).slice(-20);
    }
    return out;
  }

  /* 校验 / 规范一手棋谱记录；非法记录返回 null */
  function sanitizeGameRec(g, allowNewId) {
    if (!g || typeof g !== 'object') return null;
    var moves = [];
    if (Array.isArray(g.moves)) {
      for (var i = 0; i < g.moves.length && i < 225; i++) {
        var m = g.moves[i];
        if (!m || !intIn(m.x, 0, 14) || !intIn(m.y, 0, 14)) continue;
        var c = Number(m.c);
        if (c !== 1 && c !== 2) continue;
        moves.push({ x: Number(m.x), y: Number(m.y), c: c });
      }
    }
    var preset = [];
    if (Array.isArray(g.preset)) {
      var used = {};
      for (var j = 0; j < g.preset.length && j < 80; j++) {
        var p = g.preset[j];
        if (!p || !intIn(p.x, 0, 14) || !intIn(p.y, 0, 14)) continue;
        var cp = Number(p.c);
        if (cp !== 1 && cp !== 2) continue;
        var key = Number(p.y) * 15 + Number(p.x);
        if (used[key]) continue;
        used[key] = true;
        preset.push({ x: Number(p.x), y: Number(p.y), c: cp });
      }
    }
    if (!moves.length && !preset.length) return null;
    var id = strSlice(g.id, 80);
    if (!id) {
      if (!allowNewId) return null;
      id = 'imp' + Date.now() + Math.floor(Math.random() * 10000);
    }
    var rec = {
      id: id,
      ts: typeof g.ts === 'number' && isFinite(g.ts) ? g.ts : Date.now(),
      mode: ['ai', 'pvp', 'multi'].indexOf(g.mode) >= 0 ? g.mode : 'ai',
      difficulty: ['easy', 'normal', 'hard'].indexOf(g.difficulty) >= 0 ? g.difficulty : 'normal',
      playerColor: (g.playerColor === 1 || g.playerColor === 2) ? g.playerColor : 0,
      winner: (g.winner === 1 || g.winner === 2) ? g.winner : 0,
      overBy: ['win', 'draw', 'resign', 'timeout'].indexOf(g.overBy) >= 0 ? g.overBy : 'win',
      resigned: (g.resigned === 1 || g.resigned === 2) ? g.resigned : 0,
      timeoutBy: (g.timeoutBy === 1 || g.timeoutBy === 2) ? g.timeoutBy : 0,
      puzzle: strSlice(g.puzzle, 80),
      preset: preset,
      moves: moves
    };
    if (g.fav) rec.fav = true;
    if (g.multi && typeof g.multi === 'object') rec.multi = g.multi;
    return rec;
  }

  function sanitizePuzzle(p) {
    if (!p || typeof p !== 'object') return null;
    var id = strSlice(p.id, 40);
    var name = strSlice(p.name, 20);
    if (!id || !name) return null;
    var stones = [], used = {};
    if (Array.isArray(p.stones)) {
      for (var i = 0; i < p.stones.length && stones.length < 60; i++) {
        var s = p.stones[i];
        if (!s || !intIn(s.x, 0, 14) || !intIn(s.y, 0, 14)) continue;
        var c = Number(s.c);
        if (c !== 1 && c !== 2) continue;
        var k = Number(s.y) * 15 + Number(s.x);
        if (used[k]) continue;
        used[k] = true;
        stones.push({ x: Number(s.x), y: Number(s.y), c: c });
      }
    }
    if (!stones.length) return null;
    return {
      id: id, name: name, level: '自定义', desc: '残局工坊 · ' + (Number(p.turn) === 2 ? '白先' : '黑先'),
      difficulty: ['easy', 'normal', 'hard'].indexOf(p.difficulty) >= 0 ? p.difficulty : 'normal',
      turn: Number(p.turn) === 2 ? 2 : 1,
      stones: stones, custom: true
    };
  }

  function load() {
    /* S / stats 的引用在模块创建时就导出给 UI，这里必须原地更新，不能重新赋值 */
    var s = clone(DEFAULTS);
    try { Object.assign(s, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) {}
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, s);
    sanitizeSettings();

    var st = null;
    try { st = JSON.parse(localStorage.getItem(STAT_KEY) || 'null'); } catch (e) { st = null; }
    var st2 = mergeStats(st);
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, st2);

    /* 棋谱历史（最近 HIST_MAX 局；收藏的棋谱不会被挤掉） */
    var hs = [];
    try { hs = JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); } catch (e) { hs = []; }
    if (!Array.isArray(hs)) hs = [];
    history.length = 0;
    hs.slice(0, 120).forEach(function (g) {
      var rec = sanitizeGameRec(g, false);
      if (rec) history.push(rec);
    });
    trimHistory();

    /* 多人对战历届排行记录（最多 MAX_MULTI 届） */
    var mr = [];
    try { mr = JSON.parse(localStorage.getItem(MULTI_KEY) || '[]'); } catch (e) { mr = []; }
    if (!Array.isArray(mr)) mr = [];
    multiRecords.length = 0;
    mr.slice(0, MAX_MULTI).forEach(function (r) {
      if (r && r.id && Array.isArray(r.ranking)) multiRecords.push(r);
    });

    /* 残局工坊自定义残局 */
    var pz = [];
    try { pz = JSON.parse(localStorage.getItem(PUZZLE_KEY) || '[]'); } catch (e) { pz = []; }
    if (!Array.isArray(pz)) pz = [];
    customPuzzles.length = 0;
    pz.slice(0, PUZZLE_MAX).forEach(function (p) {
      var ok = sanitizePuzzle(p);
      if (ok) customPuzzles.push(ok);
    });

    /* 每日残局挑战记录 */
    var dl = null;
    try { dl = JSON.parse(localStorage.getItem(DAILY_KEY) || 'null'); } catch (e) { dl = null; }
    if (!dl || typeof dl !== 'object') dl = {};
    daily.lastDone = /^\d{4}-\d{2}-\d{2}$/.test(String(dl.lastDone || '')) ? String(dl.lastDone) : '';
    daily.streak = Math.max(0, Number(dl.streak) || 0);
    daily.best = Math.max(daily.streak, Number(dl.best) || 0);
    daily.total = Math.max(0, Number(dl.total) || 0);

    /* 多人赛常用玩家 / 上届名单 */
    var pl = null;
    try { pl = JSON.parse(localStorage.getItem(PLAYERS_KEY) || 'null'); } catch (e) { pl = null; }
    recentPlayers.length = 0;
    lastMulti.names.length = 0;
    lastMulti.byes.length = 0;
    if (pl && typeof pl === 'object') {
      var seenP = {};
      if (Array.isArray(pl.recent)) {
        pl.recent.forEach(function (nm) {
          var v = strSlice(nm, 10);
          if (!v || seenP[v]) return;
          seenP[v] = true;
          if (recentPlayers.length < PLAYER_MAX) recentPlayers.push(v);
        });
      }
      if (pl.last && typeof pl.last === 'object') {
        var seenL = {};
        if (Array.isArray(pl.last.names)) {
          pl.last.names.forEach(function (nm) {
            var v = strSlice(nm, 10);
            if (!v || seenL[v] || lastMulti.names.length >= 8) return;
            seenL[v] = true;
            lastMulti.names.push(v);
            if (recentPlayers.indexOf(v) < 0 && recentPlayers.length < PLAYER_MAX) recentPlayers.push(v);
          });
        }
        if (Array.isArray(pl.last.byes)) {
          lastMulti.byes = pl.last.byes.filter(function (x, i, a) {
            x = Number(x);
            return intIn(x, 0, 7) && a.indexOf(x) === i;
          }).slice(0, 2).map(Number);
        }
      }
    }

    /* 进行中的对局：刷新 / 重开浏览器后恢复 */
    if (!Engine.state()) {
      try {
        var gs = JSON.parse(localStorage.getItem(GAME_KEY) || 'null');
        if (gs && gs.phase === 'playing') Engine.restore(gs);
      } catch (e) {}
    }
  }

  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveStats() { try { localStorage.setItem(STAT_KEY, JSON.stringify(stats)); } catch (e) {} }
  function saveDaily() { try { localStorage.setItem(DAILY_KEY, JSON.stringify(daily)); } catch (e) {} }
  function savePlayers() {
    try { localStorage.setItem(PLAYERS_KEY, JSON.stringify({ recent: recentPlayers, last: lastMulti })); } catch (e) {}
  }
  function savePuzzles() { try { localStorage.setItem(PUZZLE_KEY, JSON.stringify(customPuzzles)); } catch (e) {} }

  /* 对局存档：进行中 → 写 localStorage；已结束 / 无对局 → 清掉 */
  function persistGame() {
    try {
      var G = Engine.state();
      if (G && G.phase === 'playing') localStorage.setItem(GAME_KEY, JSON.stringify(Engine.snapshot()));
      else localStorage.removeItem(GAME_KEY);
    } catch (e) {}
  }
  function clearGame() { try { localStorage.removeItem(GAME_KEY); } catch (e) {} }

  function saveHistory() { try { localStorage.setItem(HIST_KEY, JSON.stringify(history)); } catch (e) {} }
  function saveMulti() { try { localStorage.setItem(MULTI_KEY, JSON.stringify(multiRecords)); } catch (e) {} }
  function trimHistory() {
    var out = [], seenNonFav = 0;
    for (var i = 0; i < history.length; i++) {
      if (history[i].fav) out.push(history[i]);
      else if (seenNonFav < HIST_MAX) { seenNonFav++; out.push(history[i]); }
    }
    history.length = 0;
    for (var j = 0; j < out.length; j++) history.push(out[j]);
  }

  /* 新增一届多人对战排行榜记录：按 id 去重、最新在前、最多 MAX_MULTI 届 */
  function addMultiRecord(rec) {
    if (!rec || !rec.id) return;
    for (var i = 0; i < multiRecords.length; i++) if (multiRecords[i].id === rec.id) return;
    multiRecords.unshift(rec);
    if (multiRecords.length > MAX_MULTI) multiRecords.length = MAX_MULTI;
    saveMulti();
  }
  function clearMultiRecords() {
    multiRecords.length = 0;
    saveMulti();
  }
  /* 记一局完成的棋谱，返回记录 id（供"复盘"直接跳转）；meta 为可选的多人赛附加信息 */
  function pushHistory(G, meta) {
    if (!G) return null;
    var rec = {
      id: 'g' + Date.now() + Math.floor(Math.random() * 1000),
      ts: Date.now(),
      mode: G.mode, difficulty: G.difficulty, playerColor: G.playerColor,
      winner: G.winner, overBy: G.overBy, resigned: G.resigned,
      puzzle: G.puzzle ? G.puzzle.id : '',
      preset: (G.preset || []).map(function (p) { return { x: p.x, y: p.y, c: p.c }; }),
      moves: G.moves.map(function (m) { return { x: m.x, y: m.y, c: m.color !== undefined ? m.color : m.c }; })
    };
    if (meta) rec.multi = meta;
    history.unshift(rec);
    trimHistory();
    saveHistory();
    return rec.id;
  }
  function findHistory(id) {
    for (var i = 0; i < history.length; i++) if (history[i].id === id) return history[i];
    return null;
  }
  function deleteHistory(id) {
    for (var i = 0; i < history.length; i++) {
      if (history[i].id === id) { history.splice(i, 1); saveHistory(); return true; }
    }
    return false;
  }
  function toggleFav(id) {
    var rec = findHistory(id);
    if (!rec) return false;
    rec.fav = !rec.fav;
    if (!rec.fav) delete rec.fav;
    trimHistory();
    saveHistory();
    return !!rec.fav;
  }
  function clearHistory() {
    history.length = 0;
    saveHistory();
  }

  /* ---- 棋谱导出 / 导入 ---- */
  function coordText(x, y) { return 'ABCDEFGHIJKLMNO'.charAt(x) + (y + 1); }
  function exportHistory() {
    return JSON.stringify({ app: 'gomoku', version: 1, exportedAt: Date.now(), history: history }, null, 2);
  }
  function exportHistoryText(rec) {
    if (!rec) return '';
    var kind = rec.puzzle ? '残局' : (rec.mode === 'pvp' ? '双人对战' : (rec.mode === 'multi' ? '多人对战' : ('人机 · ' + ({ easy: '轻松', normal: '普通', hard: '老手' }[rec.difficulty] || '普通'))));
    var result = rec.overBy === 'draw' ? '和棋' : (rec.winner === 1 ? '黑胜' : (rec.winner === 2 ? '白胜' : '未分胜负'));
    if (rec.overBy === 'resign') result += '（认输）';
    else if (rec.overBy === 'timeout') result += '（超时）';
    var lines = ['五子棋棋谱', '对局：' + kind, '结果：' + result, '首手：' + ((rec.moves[0] && rec.moves[0].c === 2) ? '白' : '黑')];
    if (rec.preset && rec.preset.length) {
      lines.push('预置：' + rec.preset.map(function (p) { return coordText(p.x, p.y) + (p.c === 1 ? '黑' : '白'); }).join(' '));
    }
    lines.push('着法：' + (rec.moves || []).map(function (m) { return coordText(m.x, m.y); }).join(' '));
    return lines.join('\n');
  }
  function parseCoordToken(tok) {
    var m = /^([A-Oa-o])(1[0-5]|[1-9])$/.exec(String(tok || '').trim());
    if (!m) return null;
    return { x: 'ABCDEFGHIJKLMNO'.indexOf(m[1].toUpperCase()), y: Number(m[2]) - 1 };
  }
  function importHistoryText(text) {
    text = String(text || '');
    var lines = text.split(/\r?\n/);
    var firstC = 1, moves = [], preset = [], winner = 0, overBy = 'win';
    var mode = 'ai', difficulty = 'normal', puzzle = '';
    var hasMoveLabel = false;
    lines.forEach(function (raw) {
      var line = raw.trim();
      var m;
      if ((m = /^首手\s*[:：]\s*(黑|白)/.exec(line))) firstC = m[1] === '白' ? 2 : 1;
      if ((m = /^结果\s*[:：]\s*(.+)/.exec(line))) {
        if (/黑胜/.test(m[1])) winner = 1;
        else if (/白胜/.test(m[1])) winner = 2;
        else if (/和/.test(m[1])) { winner = 0; overBy = 'draw'; }
        if (/认输/.test(m[1])) overBy = overBy === 'draw' ? 'draw' : 'resign';
        else if (/超时/.test(m[1])) overBy = overBy === 'draw' ? 'draw' : 'timeout';
      }
      if ((m = /^对局\s*[:：]\s*(.+)/.exec(line))) {
        if (/双人/.test(m[1])) mode = 'pvp';
        else if (/多人/.test(m[1])) mode = 'multi';
        if (/轻松/.test(m[1])) difficulty = 'easy';
        else if (/老手/.test(m[1])) difficulty = 'hard';
        if (/残局/.test(m[1])) puzzle = 'imp';
      }
      if ((m = /^预置\s*[:：]\s*(.*)/.exec(line))) {
        var re = /([A-Oa-o](?:1[0-5]|[1-9]))\s*(黑|白|[12])/g, pm;
        while ((pm = re.exec(m[1]))) {
          var pt = parseCoordToken(pm[1]);
          if (!pt) continue;
          var pc = (pm[2] === '黑' || pm[2] === '1') ? 1 : 2;
          var dup = preset.some(function (q) { return q.x === pt.x && q.y === pt.y; });
          if (!dup) preset.push({ x: pt.x, y: pt.y, c: pc });
        }
      }
      if ((m = /^着法\s*[:：]\s*(.*)/.exec(line))) {
        hasMoveLabel = true;
        var toks = m[1].match(/[A-Oa-o](?:1[0-5]|[1-9])(?![0-9])/g) || [];
        toks.forEach(function (t) {
          var pt = parseCoordToken(t);
          if (pt) moves.push({ x: pt.x, y: pt.y, c: moves.length % 2 === 0 ? firstC : 3 - firstC });
        });
      }
    });
    if (!hasMoveLabel) {
      var toks2 = text.match(/[A-Oa-o](?:1[0-5]|[1-9])(?![0-9])/g) || [];
      toks2.forEach(function (t) {
        var pt = parseCoordToken(t);
        if (pt) moves.push({ x: pt.x, y: pt.y, c: moves.length % 2 === 0 ? firstC : 3 - firstC });
      });
    }
    if (!moves.length) return null;
    if (!winner && overBy !== 'draw') { winner = moves[moves.length - 1].c; overBy = 'win'; }
    return sanitizeGameRec({
      id: 'imp' + Date.now() + Math.floor(Math.random() * 10000),
      ts: Date.now(), mode: mode, difficulty: difficulty, playerColor: 0,
      winner: winner, overBy: overBy, resigned: overBy === 'resign' ? 1 : 0,
      timeoutBy: overBy === 'timeout' ? 1 : 0,
      puzzle: puzzle, preset: preset, moves: moves
    }, true);
  }
  function importHistory(input) {
    var res = { ok: false, added: 0, skipped: 0, error: '' };
    var text = typeof input === 'string' ? input : JSON.stringify(input || '');
    text = String(text || '').trim();
    if (!text) { res.error = '内容为空'; return res; }
    var list = null;
    if (text.charAt(0) === '[' || text.charAt(0) === '{') {
      var obj = null;
      try { obj = JSON.parse(text); } catch (e) { res.error = 'JSON 格式无效'; return res; }
      if (Array.isArray(obj)) list = obj;
      else if (obj && Array.isArray(obj.history)) list = obj.history;
      else if (obj && Array.isArray(obj.records)) list = obj.records;
      else { res.error = '没有找到棋谱记录'; return res; }
      var added = 0;
      list.slice(0, 100).forEach(function (g) {
        var rec = sanitizeGameRec(g, false);
        if (!rec) { res.skipped++; return; }
        if (findHistory(rec.id)) { res.skipped++; return; }
        history.unshift(rec);
        added++;
      });
      trimHistory();
      if (added) saveHistory();
      res.ok = true;
      res.added = added;
      return res;
    }
    var recText = importHistoryText(text);
    if (!recText) { res.error = '没有识别到有效棋谱（需要着法坐标，例如 H8 I9 …）'; return res; }
    history.unshift(recText);
    trimHistory();
    saveHistory();
    res.ok = true;
    res.added = 1;
    return res;
  }

  /* ---- 残局工坊 ---- */
  function findCustomPuzzle(id) {
    for (var i = 0; i < customPuzzles.length; i++) if (customPuzzles[i].id === id) return customPuzzles[i];
    return null;
  }
  function addCustomPuzzle(p) {
    if (!p) return null;
    var id = strSlice(p.id, 40) || ('c' + Date.now() + Math.floor(Math.random() * 1000));
    var ok = sanitizePuzzle({ id: id, name: p.name, turn: p.turn, stones: p.stones, difficulty: p.difficulty });
    if (!ok) return null;
    for (var i = 0; i < customPuzzles.length; i++) {
      if (customPuzzles[i].id === ok.id) {
        customPuzzles.splice(i, 1);
        break;
      }
    }
    customPuzzles.unshift(ok);
    if (customPuzzles.length > PUZZLE_MAX) customPuzzles.length = PUZZLE_MAX;
    savePuzzles();
    return ok;
  }
  function deleteCustomPuzzle(id) {
    for (var i = 0; i < customPuzzles.length; i++) {
      if (customPuzzles[i].id === id) { customPuzzles.splice(i, 1); savePuzzles(); return true; }
    }
    return false;
  }

  /* ---- 每日残局挑战 ---- */
  function dateKeyOf(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayKey() { return dateKeyOf(new Date()); }
  function yesterdayKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || todayKey()));
    if (!m) return '';
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1);
    return dateKeyOf(d);
  }
  function isDailyDone(key) { return daily.lastDone === (key || todayKey()); }
  function completeDaily(key) {
    key = key || todayKey();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) key = todayKey();
    if (daily.lastDone === key) return daily;
    if (daily.lastDone && daily.lastDone === yesterdayKey(key)) daily.streak = (daily.streak || 0) + 1;
    else daily.streak = 1;
    if (daily.streak > (daily.best || 0)) daily.best = daily.streak;
    daily.total = (daily.total || 0) + 1;
    daily.lastDone = key;
    saveDaily();
    return daily;
  }

  /* ---- 多人赛常用玩家 / 上届名单 ---- */
  function rememberMulti(names, byes) {
    var clean = [], seen = {};
    (names || []).forEach(function (nm) {
      var v = strSlice(nm, 10);
      if (!v || seen[v]) return;
      seen[v] = true;
      clean.push(v);
    });
    if (!clean.length) return;
    lastMulti.names.length = 0;
    clean.slice(0, 8).forEach(function (nm) { lastMulti.names.push(nm); });
    lastMulti.byes.length = 0;
    (byes || []).slice(0, 2).map(Number).forEach(function (x) {
      if (x >= 0 && x < 8 && lastMulti.byes.indexOf(x) < 0) lastMulti.byes.push(x);
    });
    var merged = clean.slice();
    recentPlayers.forEach(function (nm) { if (merged.indexOf(nm) < 0) merged.push(nm); });
    recentPlayers.length = 0;
    merged.slice(0, PLAYER_MAX).forEach(function (nm) { recentPlayers.push(nm); });
    savePlayers();
  }

  /* 一局结束记一次战绩：人机计胜负，双人只计局数，多人计多人群数 */
  function recordGame(G) {
    if (!G) return;
    stats.games++;
    if (G.mode === 'pvp') stats.pvp++;
    else if (G.mode === 'multi') stats.multi = (stats.multi || 0) + 1;
    else {
      if (!Array.isArray(stats.recent)) stats.recent = [];
      var diff = ['easy', 'normal', 'hard'].indexOf(G.difficulty) >= 0 ? G.difficulty : 'normal';
      if (!stats.aiDiff) stats.aiDiff = { easy: { g: 0, w: 0, d: 0 }, normal: { g: 0, w: 0, d: 0 }, hard: { g: 0, w: 0, d: 0 } };
      if (!stats.aiDiff[diff]) stats.aiDiff[diff] = { g: 0, w: 0, d: 0 };
      var bucket = stats.aiDiff[diff];
      bucket.g++;
      if (G.winner === 0) {
        stats.draws++;
        bucket.d++;
        stats.streak.win = 0;
        stats.recent.push('d');
      } else if (G.winner === G.playerColor) {
        stats.wins++;
        bucket.w++;
        if (!stats.color) stats.color = { black: { g: 0, w: 0 }, white: { g: 0, w: 0 } };
        var ck = G.playerColor === 2 ? 'white' : 'black';
        stats.color[ck].g++;
        stats.color[ck].w++;
        stats.streak.win++;
        if (stats.streak.win > stats.streak.best) stats.streak.best = stats.streak.win;
        stats.recent.push('w');
      } else {
        stats.losses++;
        if (!stats.color) stats.color = { black: { g: 0, w: 0 }, white: { g: 0, w: 0 } };
        var ck2 = G.playerColor === 2 ? 'white' : 'black';
        stats.color[ck2].g++;
        stats.streak.win = 0;
        stats.recent.push('l');
      }
      if (!Array.isArray(stats.recent)) stats.recent = [];
      if (stats.recent.length > 20) stats.recent = stats.recent.slice(-20);
    }
    saveStats();
  }

  function clearStats() {
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, clone(STAT_DEF));
    saveStats();
  }
  function resetSettings() {
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, clone(DEFAULTS));
    saveSet();
  }

  function onHashChange() { UI.render(); }

  function boot() {
    load();
    UI.bind();
    window.addEventListener('hashchange', onHashChange);
    UI.render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  return {
    S: S, stats: stats, history: history, multiRecords: multiRecords, DEFAULTS: DEFAULTS,
    customPuzzles: customPuzzles, daily: daily, recentPlayers: recentPlayers, lastMulti: lastMulti,
    saveSet: saveSet, saveStats: saveStats,
    persistGame: persistGame, clearGame: clearGame,
    pushHistory: pushHistory, findHistory: findHistory, deleteHistory: deleteHistory,
    toggleFav: toggleFav, clearHistory: clearHistory,
    exportHistory: exportHistory, exportHistoryText: exportHistoryText, importHistory: importHistory,
    recordGame: recordGame,
    addMultiRecord: addMultiRecord, clearMultiRecords: clearMultiRecords,
    findCustomPuzzle: findCustomPuzzle, addCustomPuzzle: addCustomPuzzle, deleteCustomPuzzle: deleteCustomPuzzle,
    todayKey: todayKey, yesterdayKey: yesterdayKey, isDailyDone: isDailyDone, completeDaily: completeDaily,
    rememberMulti: rememberMulti,
    clearStats: clearStats, resetSettings: resetSettings, load: load
  };
})();
