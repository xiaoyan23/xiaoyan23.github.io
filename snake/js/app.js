/* ============ 贪吃蛇 · 应用壳（存储 / 配色 / 排行榜 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23snake.settings.v1';
  var STAT_KEY = 'xy23snake.stats.v1';
  var BOARD_KEY = 'xy23snake.board.v1';

  var THEMES = [
    { id: 'amber', name: '琥珀暖木', hi: '#efb978', lo: '#e0a458' },
    { id: 'teal', name: '松石青', hi: '#7ad0be', lo: '#5bb5a2' },
    { id: 'plum', name: '暮云紫', hi: '#d0addf', lo: '#b88fd6' },
    { id: 'slate', name: '雾霭蓝', hi: '#8dbde8', lo: '#6fa3d9' }
  ];
  var PALETTE = [
    { id: 'jade', name: '竹青', light: '#78e396', dark: '#34a853' },
    { id: 'lake', name: '湖蓝', light: '#7cc7e8', dark: '#3a8fbc' },
    { id: 'amber', name: '琥珀', light: '#f0c078', dark: '#c28336' },
    { id: 'berry', name: '莓红', light: '#e98b86', dark: '#bf4f4b' },
    { id: 'violet', name: '暮紫', light: '#c2a0e0', dark: '#865eb0' },
    { id: 'mist', name: '雾银', light: '#cfd8e3', dark: '#8e9cab' }
  ];
  var CONTRAST = { jade: 'amber', lake: 'berry', amber: 'lake', berry: 'jade', violet: 'amber', mist: 'berry' };

  var DEFAULTS = {
    theme: 'amber',
    playerColor: 'jade',
    opponentColor: 'auto',   /* auto | 色板 id */
    mode: 'ai',              /* solo | ai | pvp | challenge */
    grid: 20,                /* 方格边长 10–30（偶数） */
    appleChance: 35,         /* 吃到后额外掉落苹果的概率 0–100% */
    difficulty: 'normal',    /* easy | normal | hard */
    speed: 'normal',         /* slow | normal | fast */
    wrapWall: false,         /* 边界穿行 */
    items: true,             /* 道具苹果 */
    sound: true,
    showGrid: true,
    boardWide: 100,          /* 棋盘占可用宽度 40–100 */
    challengeTarget: 50,     /* 闯关：起始目标分 */
    challengeShrinkEvery: 30,/* 闯关：每多少分缩边一次 */
    challengeShrinkStep: 1,  /* 闯关：每次四周各缩几格 */
    challengeTime: 45        /* 闯关：每关时限秒，0=不限时 */
  };
  var STAT_DEF = {
    games: 0, best: 0, wins: 0, losses: 0, draws: 0, pvp: 0,
    apples: 0, challengeBestLevel: 0, challengeBestScore: 0
  };

  var S = {}, stats = {}, board = [];

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function colorById(id) {
    for (var i = 0; i < PALETTE.length; i++) if (PALETTE[i].id === id) return PALETTE[i];
    return PALETTE[0];
  }
  function resolveColors() {
    var pc = colorById(S.playerColor);
    var oc = S.opponentColor === 'auto' ? colorById(CONTRAST[pc.id]) : colorById(S.opponentColor);
    return { playerColor: pc, opponentColor: oc };
  }
  function modeName(m) {
    return { solo: '单人经典', ai: 'AI 对战', pvp: '双人热座', challenge: '闯关挑战' }[m] || 'AI 对战';
  }
  function currentScore(G) {
    var pl = Engine.snakeById('player');
    return G && G.cfg.mode === 'challenge' ? (G.totalScore || 0) : (pl ? pl.score : 0);
  }
  function boardKey(c) { return c.mode + '|' + c.grid + '|' + c.appleChance; }
  function boardLabel(c) {
    return modeName(c.mode) + ' · ' + c.grid + '×' + c.grid + ' · 苹果 ' + c.appleChance + '%';
  }
  function dateStr() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function sanitizeSettings() {
    var c = Engine.normalizeCfg(S);
    S.mode = c.mode;
    S.grid = c.grid;
    S.appleChance = c.appleChance;
    S.difficulty = c.difficulty;
    S.speed = c.speed;
    S.wrapWall = !!S.wrapWall;
    S.items = !!S.items;
    S.sound = !!S.sound;
    S.showGrid = !!S.showGrid;
    var ids = THEMES.map(function (t) { return t.id; });
    if (ids.indexOf(S.theme) < 0) S.theme = DEFAULTS.theme;
    var pids = PALETTE.map(function (p) { return p.id; });
    if (pids.indexOf(S.playerColor) < 0) S.playerColor = DEFAULTS.playerColor;
    if (S.opponentColor !== 'auto' && pids.indexOf(S.opponentColor) < 0) S.opponentColor = DEFAULTS.opponentColor;
    S.boardWide = Math.round(Number(S.boardWide));
    if (isNaN(S.boardWide) || S.boardWide < 40 || S.boardWide > 100) S.boardWide = DEFAULTS.boardWide;
    S.challengeTarget = Math.max(20, Math.min(200, Math.round((Number(S.challengeTarget) || 50) / 10) * 10));
    if ([20, 30, 40, 50].indexOf(Number(S.challengeShrinkEvery)) < 0) S.challengeShrinkEvery = 30;
    S.challengeShrinkStep = Math.max(1, Math.min(3, Math.round(Number(S.challengeShrinkStep) || 1)));
    if ([0, 30, 45, 60, 90].indexOf(Number(S.challengeTime)) < 0) S.challengeTime = 45;
  }

  function load() {
    /* S / stats 的引用在模块创建时就导出给 UI，这里必须原地更新，不能重新赋值 */
    var s = clone(DEFAULTS);
    try { Object.assign(s, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) {}
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, s);
    sanitizeSettings();

    var st = clone(STAT_DEF);
    try { Object.assign(st, JSON.parse(localStorage.getItem(STAT_KEY) || '{}')); } catch (e) {}
    if (typeof st.games !== 'number') st = clone(STAT_DEF);
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, st);

    var bd = [];
    try { bd = JSON.parse(localStorage.getItem(BOARD_KEY) || '[]'); } catch (e) {}
    board = Array.isArray(bd) ? bd.filter(function (e) {
      return e && typeof e.score === 'number' && typeof e.key === 'string';
    }) : [];
    applyTheme();
  }

  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveStats() { try { localStorage.setItem(STAT_KEY, JSON.stringify(stats)); } catch (e) {} }
  function saveBoard() { try { localStorage.setItem(BOARD_KEY, JSON.stringify(board)); } catch (e) {} }
  function applyTheme() {
    if (document.body) document.body.setAttribute('data-theme', S.theme);
  }

  function recordBoard(G) {
    var score = currentScore(G);
    if (score <= 0) return;
    var row = {
      key: boardKey(G.cfg), mode: G.cfg.mode, grid: G.cfg.grid,
      appleChance: G.cfg.appleChance, score: score,
      level: G.cfg.mode === 'challenge' ? G.level : 0, date: dateStr()
    };
    board.push(row);
    /* 每组保留前 5 名 */
    var groups = Object.create(null);
    board.forEach(function (r) {
      if (!groups[r.key]) groups[r.key] = [];
      groups[r.key].push(r);
    });
    board = [];
    Object.keys(groups).forEach(function (k) {
      groups[k].sort(function (a, b) { return b.score - a.score || b.date.localeCompare(a.date); });
      board = board.concat(groups[k].slice(0, 5));
    });
    saveBoard();
  }

  function boardGroups() {
    var groups = Object.create(null);
    board.forEach(function (r) {
      if (!groups[r.key]) groups[r.key] = { key: r.key, label: boardLabel(r), rows: [] };
      groups[r.key].rows.push(r);
    });
    return Object.keys(groups).map(function (k) {
      groups[k].rows.sort(function (a, b) { return b.score - a.score; });
      return groups[k];
    });
  }
  function clearBoard() { board = []; saveBoard(); }

  function recordGame(G) {
    if (!G) return;
    var pl = Engine.snakeById('player');
    var score = currentScore(G);
    stats.games++;
    stats.best = Math.max(stats.best || 0, score);
    stats.apples = (stats.apples || 0) + (pl ? pl.apples : 0);
    if (G.cfg.mode === 'ai') {
      if (G.winner === 'player') stats.wins++;
      else if (G.winner === 'ai') stats.losses++;
      else stats.draws++;
    } else if (G.cfg.mode === 'pvp') {
      stats.pvp++;
    } else if (G.cfg.mode === 'challenge') {
      stats.challengeBestLevel = Math.max(stats.challengeBestLevel || 0, G.level);
      stats.challengeBestScore = Math.max(stats.challengeBestScore || 0, score);
    }
    saveStats();
    recordBoard(G);
  }

  function clearStats() {
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, clone(STAT_DEF));
    saveStats();
  }
  function resetSettings() {
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, clone(DEFAULTS));
    applyTheme();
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
    S: S, stats: stats, DEFAULTS: DEFAULTS, THEMES: THEMES, PALETTE: PALETTE,
    saveSet: saveSet, saveStats: saveStats, applyTheme: applyTheme,
    colorById: colorById, resolveColors: resolveColors, modeName: modeName,
    currentScore: currentScore, boardKey: boardKey, boardGroups: boardGroups,
    clearBoard: clearBoard,
    recordGame: recordGame, clearStats: clearStats, resetSettings: resetSettings, load: load
  };
})();
