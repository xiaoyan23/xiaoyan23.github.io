/* ============ 贪吃蛇 · 应用壳（存储 / 配色 / 成就 / 排行榜 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23snake.settings.v1';
  var STAT_KEY = 'xy23snake.stats.v1';
  var BOARD_KEY = 'xy23snake.board.v1';
  var ACH_KEY = 'xy23snake.ach.v1';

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
  var TERRAIN_NAMES = { none: '空旷', corners: '四角石柱', cross: '十字通道', ring: '环形走廊', maze: '随机迷宫', corridor: '蛇形走廊', custom: '自定义' };

  var ACHIEVEMENTS = [
    { id: 'first_game', name: '初次上路', desc: '完成第一局' },
    { id: 'first_win', name: '首胜 AI', desc: '在 AI 对战中获胜一次' },
    { id: 'score_100', name: '百分达成', desc: '单局得分达到 100' },
    { id: 'score_200', name: '两百俱乐部', desc: '单局得分达到 200' },
    { id: 'five_apples', name: '果满为患', desc: '同屏同时存在 5 个苹果' },
    { id: 'combo_3', name: '三连快吃', desc: '触发 ×3 连击倍率' },
    { id: 'items_3', name: '道具收藏家', desc: '单局吃到 3 个道具苹果' },
    { id: 'challenge_2', name: '闯关新锐', desc: '通过第 2 关' },
    { id: 'challenge_5', name: '关卡老兵', desc: '通过第 5 关' },
    { id: 'pvp_win', name: '同屏胜者', desc: '双人热座获胜一次' },
    { id: 'steady_50', name: '稳健走位', desc: '单局 50 分且非撞墙/撞障碍结束' },
    { id: 'wrap_100', name: '穿墙高手', desc: '开启穿墙单局得分达到 100' },
    { id: 'shield_save', name: '护盾挡灾', desc: '用护盾抵挡一次致命撞击' },
    { id: 'maze_50', name: '迷宫行者', desc: '在随机迷宫或蛇形走廊地形下单局得分达到 50' },
    { id: 'len_25', name: '蛇身长长', desc: '单局蛇身长度达到 25 格' },
    { id: 'fast_100', name: '疾速百分', desc: '高速档单局得分达到 100' },
    { id: 'daily_first', name: '每日一图', desc: '完成一次每日挑战' },
    { id: 'games_20', name: '常驻玩家', desc: '累计完成 20 局' },
    { id: 'sprint_100', name: '冲刺百分', desc: '在 60 秒冲刺里单局得分达到 100' },
    { id: 'challenge_10', name: '十关突破', desc: '闯关通过第 10 关' },
    { id: 'challenge_clear', name: '全部通关', desc: '通过闯关全部 20 关' }
  ];

  var DEFAULTS = {
    theme: 'amber',
    playerColor: 'jade',
    opponentColor: 'auto',
    mode: 'ai',              /* solo | ai | pvp | challenge | sprint */
    grid: 20,
    appleChance: 35,
    difficulty: 'normal',
    aiStyle: 'safe',         /* rush | safe | follow */
    speed: 'normal',
    wrapWall: false,
    items: true,
    combo: true,
    terrain: 'none',         /* none | corners | cross | ring | custom */
    customObstacles: [],
    sound: true,
    soundEat: true,
    soundCombo: true,
    soundEnd: true,
    showGrid: true,
    boardWide: 100,
    /* 手机端触控 */
    dpadSize: 'normal',      /* small | normal | large */
    dpadPos: 'center',       /* left | center | right */
    swipeSens: 'normal',     /* low | normal | high */
    vibrate: true,
    /* 按键映射（单人模式）：每个方向映射到一个物理键；WASD 备用可关 */
    keymap: { up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright' },
    wasdExtra: true,
    challengeTarget: 50,
    challengeShrinkEvery: 30,
    challengeShrinkStep: 1,
    challengeTime: 45
  };
  var KEY_TOKENS = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'];
  var STAT_DEF = {
    games: 0, best: 0, wins: 0, losses: 0, draws: 0, pvp: 0, pvpWins: 0,
    apples: 0, itemsTotal: 0, maxCombo: 0, challengeBestLevel: 0, challengeBestScore: 0,
    challengeStars: 0, challengeClear: false, sprintBest: 0,
    maxLen: 0, dailyDate: '', dailyBest: 0, dailyPlays: 0,
    dailyHistory: [], recent: [], modePlays: {}, modeBest: {}
  };

  var S = {}, stats = {}, board = [], ach = {};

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
    return { solo: '单人经典', ai: 'AI 对战', pvp: '双人热座', challenge: '闯关挑战', daily: '每日挑战', sprint: '60 秒冲刺' }[m] || 'AI 对战';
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

  /* 每日挑战：按日期生成固定种子，每天一套网格 / 速度 / 地形 / 道具组合 + 同一苹果序列，当天可无限次重打 */
  function dailyConfig() {
    var ds = dateStr();
    var h = 2166136261;
    for (var i = 0; i < ds.length; i++) { h ^= ds.charCodeAt(i); h = Math.imul(h, 16777619); }
    var seed = ((h >>> 0) ^ 0x5bd1e995) >>> 0;
    var rng = Engine.mulberry32(seed);
    function pick(arr) { return arr[Math.floor(rng() * arr.length)]; }
    var grid = pick([16, 18, 20, 22, 24]);
    var speed = pick(['slow', 'normal', 'fast']);
    var terrain = pick(['none', 'corners', 'cross', 'ring', 'maze', 'corridor']);
    var appleChance = pick([25, 35, 45, 55]);
    var items = rng() < 0.85;
    var combo = rng() < 0.7;
    var wrapWall = rng() < 0.25;
    if (terrain === 'none' && !items && !wrapWall && !combo) items = true;   /* 保证每天至少有一点花样 */
    var cols = resolveColors();
    return {
      mode: 'daily', date: ds, seed: seed,
      grid: grid, speed: speed, terrain: terrain, appleChance: appleChance,
      items: items, combo: combo, wrapWall: wrapWall, difficulty: 'normal',
      customObstacles: [],
      playerColor: cols.playerColor, opponentColor: cols.opponentColor
    };
  }
  function dailyDesc(c) {
    c = c || dailyConfig();
    return c.grid + '×' + c.grid + ' · ' + ({ slow: '慢速', normal: '中速', fast: '高速' }[c.speed] || '中速') +
      ' · ' + (TERRAIN_NAMES[c.terrain] || '空旷') +
      (c.items ? ' · 道具开' : ' · 道具关') + (c.combo ? ' · 连击' : '') + (c.wrapWall ? ' · 穿墙' : '');
  }
  function dailyBest() {
    return stats.dailyDate === dateStr() ? (stats.dailyBest || 0) : 0;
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
    S.combo = !!S.combo;
    S.terrain = c.terrain;
    S.customObstacles = c.customObstacles.map(function (p) { return { x: p.x, y: p.y }; });
    S.sound = !!S.sound;
    S.soundEat = S.soundEat !== false;
    S.soundCombo = S.soundCombo !== false;
    S.soundEnd = S.soundEnd !== false;
    S.showGrid = !!S.showGrid;
    if (['rush', 'safe', 'follow'].indexOf(S.aiStyle) < 0) S.aiStyle = DEFAULTS.aiStyle;
    if (['small', 'normal', 'large'].indexOf(S.dpadSize) < 0) S.dpadSize = DEFAULTS.dpadSize;
    if (['left', 'center', 'right'].indexOf(S.dpadPos) < 0) S.dpadPos = DEFAULTS.dpadPos;
    if (['low', 'normal', 'high'].indexOf(S.swipeSens) < 0) S.swipeSens = DEFAULTS.swipeSens;
    S.vibrate = S.vibrate !== false;
    S.wasdExtra = S.wasdExtra !== false;
    var km = (S.keymap && typeof S.keymap === 'object') ? S.keymap : {};
    var defKm = DEFAULTS.keymap;
    S.keymap = {
      up: KEY_TOKENS.indexOf(km.up) >= 0 ? km.up : defKm.up,
      down: KEY_TOKENS.indexOf(km.down) >= 0 ? km.down : defKm.down,
      left: KEY_TOKENS.indexOf(km.left) >= 0 ? km.left : defKm.left,
      right: KEY_TOKENS.indexOf(km.right) >= 0 ? km.right : defKm.right
    };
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
    var s = clone(DEFAULTS);
    try { Object.assign(s, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) {}
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, s);
    sanitizeSettings();

    var st = clone(STAT_DEF);
    try { Object.assign(st, JSON.parse(localStorage.getItem(STAT_KEY) || '{}')); } catch (e) {}
    if (typeof st.games !== 'number') st = clone(STAT_DEF);
    if (!Array.isArray(st.dailyHistory)) st.dailyHistory = [];
    if (!Array.isArray(st.recent)) st.recent = [];
    if (!st.modePlays || typeof st.modePlays !== 'object') st.modePlays = {};
    if (!st.modeBest || typeof st.modeBest !== 'object') st.modeBest = {};
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, st);

    var bd = [];
    try { bd = JSON.parse(localStorage.getItem(BOARD_KEY) || '[]'); } catch (e) {}
    board = Array.isArray(bd) ? bd.filter(function (e) {
      return e && typeof e.score === 'number' && typeof e.key === 'string';
    }) : [];

    var ad = [];
    try { ad = JSON.parse(localStorage.getItem(ACH_KEY) || '[]'); } catch (e) {}
    ach = Object.create(null);
    if (Array.isArray(ad)) ad.forEach(function (r) { if (r && r.id) ach[r.id] = r.date || ''; });
    applyTheme();
  }

  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveStats() { try { localStorage.setItem(STAT_KEY, JSON.stringify(stats)); } catch (e) {} }
  function saveBoard() { try { localStorage.setItem(BOARD_KEY, JSON.stringify(board)); } catch (e) {} }
  function saveAch() {
    var arr = Object.keys(ach).map(function (id) { return { id: id, date: ach[id] }; });
    try { localStorage.setItem(ACH_KEY, JSON.stringify(arr)); } catch (e) {}
  }
  function applyTheme() {
    if (document.body) document.body.setAttribute('data-theme', S.theme);
  }

  function achievements() {
    return ACHIEVEMENTS.map(function (a) {
      return { id: a.id, name: a.name, desc: a.desc, unlocked: a.id in ach, date: ach[a.id] || '' };
    });
  }
  function achProgress() {
    var n = 0;
    ACHIEVEMENTS.forEach(function (a) { if (a.id in ach) n++; });
    return { got: n, total: ACHIEVEMENTS.length };
  }
  function checkAchievements(G) {
    if (!G) return [];
    var pl = Engine.snakeById('player');
    var score = currentScore(G);
    var cond = {
      first_game: stats.games >= 1,
      first_win: stats.wins >= 1,
      score_100: stats.best >= 100,
      score_200: stats.best >= 200,
      five_apples: G.apples && G.apples.length >= 5,
      combo_3: G.snakes && G.snakes.some(function (sn) { return sn.multiplier >= 3; }),
      items_3: !!(pl && pl.items >= 3),
      challenge_2: (stats.challengeBestLevel || 0) >= 2,
      challenge_5: (stats.challengeBestLevel || 0) >= 5,
      pvp_win: (stats.pvpWins || 0) >= 1,
      steady_50: score >= 50 && G.phase === 'over' && ['wall', 'obstacle', 'timeout'].indexOf(G.overBy) < 0,
      wrap_100: !!(G.cfg.wrapWall && score >= 100),
      shield_save: !!G.shieldUsed,
      maze_50: !!(G.cfg && (G.cfg.terrain === 'maze' || G.cfg.terrain === 'corridor') && score >= 50),
      len_25: !!(pl && pl.body && pl.body.length >= 25),
      fast_100: !!(G.cfg && G.cfg.speed === 'fast' && score >= 100),
      daily_first: (stats.dailyPlays || 0) >= 1,
      games_20: (stats.games || 0) >= 20,
      sprint_100: !!(G.cfg && G.cfg.mode === 'sprint' && score >= 100),
      challenge_10: (stats.challengeBestLevel || 0) >= 10,
      challenge_clear: !!stats.challengeClear
    };
    var got = [];
    ACHIEVEMENTS.forEach(function (a) {
      if (cond[a.id] && !(a.id in ach)) {
        ach[a.id] = dateStr();
        got.push(a);
      }
    });
    if (got.length) saveAch();
    return got;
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
    var mode = G.cfg.mode;
    stats.games++;
    if (mode !== 'daily') stats.best = Math.max(stats.best || 0, score);
    stats.apples = (stats.apples || 0) + (pl ? pl.apples : 0);
    stats.itemsTotal = (stats.itemsTotal || 0) + (pl ? pl.items || 0 : 0);
    stats.maxCombo = Math.max(stats.maxCombo || 0, pl ? pl.multiplier || 1 : 1);
    stats.maxLen = Math.max(stats.maxLen || 0, pl && pl.body ? pl.body.length : 0);
    stats.modePlays = stats.modePlays || {};
    stats.modeBest = stats.modeBest || {};
    stats.modePlays[mode] = (stats.modePlays[mode] || 0) + 1;
    stats.modeBest[mode] = Math.max(stats.modeBest[mode] || 0, score);
    var won = false;
    if (mode === 'ai') {
      if (G.winner === 'player') { stats.wins++; won = true; }
      else if (G.winner === 'ai') stats.losses++;
      else stats.draws++;
    } else if (mode === 'pvp') {
      stats.pvp++;
      if (G.winner === 'player1' || G.winner === 'player2') { stats.pvpWins++; won = true; }
    } else if (mode === 'challenge') {
      stats.challengeBestLevel = Math.max(stats.challengeBestLevel || 0, G.level);
      stats.challengeBestScore = Math.max(stats.challengeBestScore || 0, score);
      stats.challengeStars = Math.max(stats.challengeStars || 0, Engine.totalStars(G));
      if (G.overBy === 'clear' || G.level >= Engine.MAX_LEVEL) stats.challengeClear = true;
      if (G.overBy === 'clear') won = true;
    } else if (mode === 'daily') {
      var dday = G.cfg.date || dateStr();
      if (stats.dailyDate !== dday) { stats.dailyDate = dday; stats.dailyBest = 0; }
      stats.dailyBest = Math.max(stats.dailyBest || 0, score);
      stats.dailyPlays = (stats.dailyPlays || 0) + 1;
      var hist = Array.isArray(stats.dailyHistory) ? stats.dailyHistory : [];
      var hit = null;
      for (var hi = 0; hi < hist.length; hi++) if (hist[hi] && hist[hi].date === dday) { hit = hist[hi]; break; }
      if (hit) { hit.score = Math.max(hit.score || 0, score); hit.plays = (hit.plays || 0) + 1; }
      else hist.push({ date: dday, score: score, plays: 1 });
      hist.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
      stats.dailyHistory = hist.slice(0, 7);
    } else if (mode === 'sprint') {
      stats.sprintBest = Math.max(stats.sprintBest || 0, score);
    }
    var recent = Array.isArray(stats.recent) ? stats.recent : [];
    recent.unshift({ mode: mode, score: score, date: dateStr(), won: won, level: mode === 'challenge' ? G.level : 0 });
    stats.recent = recent.slice(0, 10);
    saveStats();
    if (mode !== 'daily') recordBoard(G);
    checkAchievements(G);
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
    KEY_TOKENS: KEY_TOKENS,
    TERRAIN_NAMES: TERRAIN_NAMES, ACHIEVEMENTS: ACHIEVEMENTS,
    saveSet: saveSet, saveStats: saveStats, applyTheme: applyTheme,
    colorById: colorById, resolveColors: resolveColors, modeName: modeName,
    dailyConfig: dailyConfig, dailyDesc: dailyDesc, dailyBest: dailyBest,
    currentScore: currentScore, boardKey: boardKey, boardGroups: boardGroups,
    clearBoard: clearBoard, achievements: achievements, achProgress: achProgress,
    checkAchievements: checkAchievements,
    recordGame: recordGame, clearStats: clearStats, resetSettings: resetSettings, load: load
  };
})();
