/* ============ 中国象棋 · 应用壳（存储 / 路由 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23chess.settings.v1';
  var STAT_KEY = 'xy23chess.stats.v1';
  var GAMES_KEY = 'xy23chess.games.v1';
  var PUZZLE_KEY = 'xy23chess.puzzles.v1';
  var PUZZLE_STARS_KEY = 'xy23chess.puzzlestars.v1';
  var MULTI_KEY = 'xy23chess.multi.v1';
  var CUSTOM_KEY = 'xy23chess.custom.v1';
  var DAILY_KEY = 'xy23chess.daily.v1';
  var MAX_GAMES = 20;
  var MAX_MULTI = 30;
  var MAX_CUSTOM = 12;

  var DEFAULTS = {
    mode: 'ai',            /* ai 人机 / pvp 双人 / multi 多人 */
    multiSize: 3,          /* 多人对战人数：3 / 4 / 6 */
    multiFinal: 'bo1',     /* 4/6 人赛决赛赛制：bo1 一场定胜负 / bo3 三局两胜 */
    multiThird: true,      /* 4/6 人赛是否设季军赛 */
    multiFifth: true,      /* 6 人赛是否设 5–6 名战 */
    multiDouble: false,    /* 4 人赛是否采用双败淘汰 */
    multiReset: true,      /* 双败总决赛重置赛：败者组冠军赢下首场总决赛则加赛 */
    multiLoop: false,      /* 3 人赛是否采用双循环（随机 1 队多赛两场） */
    clockOn: false,        /* 对局计时（包干制） */
    clockMin: 10,          /* 每方时限：5 / 10 / 15 分钟 */
    hintLimit: 0,          /* 每局提示次数：0 不限（默认）/ 3 / 5 / 10 */
    mateWarn: true,        /* 对方下一步可直接绝杀时给出红色预警 */
    longCheckRule: false,  /* 长将 / 长捉判负（开启后重复循环按责任方判负） */
    difficulty: 'normal',  /* easy 轻松 / normal 普通 / hard 老手 */
    side: 'r',             /* r 执红先手 / b 执黑后手 / random 随机（人机生效） */
    aiSpeed: 'normal',     /* fast 快 / normal 中 / slow 慢 */
    sound: true,
    showLegal: true,       /* 显示合法落点 */
    showCoords: true,      /* 显示盘面坐标 */
    showLast: true,        /* 最后落子标记 */
    boardWide: 100,        /* 棋盘大小：占可用宽度百分比 40–100，100=铺满 */
    boardFlip: 'auto',     /* 棋盘视角：auto 执黑自动翻转 / on 始终翻转 / off 不翻转 */
    theme: 'cinnabar'      /* 界面配色：cinnabar | celadon | moss | clay | mauve | slate */
  };
  var STAT_DEF = { games: 0, wins: 0, losses: 0, draws: 0, pvp: 0, multi: 0 };

  var S = {}, stats = {}, games = [], puzzleDone = {}, puzzleStars = {}, multiRecords = [];
  var customBoards = [], daily = {};

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function sanitize() {
    if (['ai', 'pvp', 'multi'].indexOf(S.mode) < 0) S.mode = DEFAULTS.mode;
    S.multiSize = [3, 4, 6].indexOf(Number(S.multiSize)) >= 0 ? Number(S.multiSize) : 3;
    if (S.multiFinal !== 'bo3') S.multiFinal = 'bo1';
    S.multiThird = S.multiThird !== false;
    S.multiFifth = S.multiFifth !== false;
    S.multiDouble = S.multiDouble === true;
    S.multiReset = S.multiReset !== false;
    S.multiLoop = S.multiLoop === true;
    if (S.multiDouble) S.multiThird = false;
    S.clockOn = !!S.clockOn;
    S.clockMin = [5, 10, 15].indexOf(Number(S.clockMin)) >= 0 ? Number(S.clockMin) : 10;
    S.hintLimit = [0, 3, 5, 10].indexOf(Number(S.hintLimit)) >= 0 ? Number(S.hintLimit) : 0;
    S.mateWarn = S.mateWarn !== false;
    S.longCheckRule = S.longCheckRule === true;
    if (['easy', 'normal', 'hard'].indexOf(S.difficulty) < 0) S.difficulty = DEFAULTS.difficulty;
    if (['r', 'b', 'random'].indexOf(S.side) < 0) S.side = DEFAULTS.side;
    if (['fast', 'normal', 'slow'].indexOf(S.aiSpeed) < 0) S.aiSpeed = DEFAULTS.aiSpeed;
    S.sound = !!S.sound;
    S.showLegal = !!S.showLegal;
    S.showCoords = !!S.showCoords;
    S.showLast = !!S.showLast;
    S.boardWide = Math.round(Number(S.boardWide));
    if (isNaN(S.boardWide) || S.boardWide < 40 || S.boardWide > 100) S.boardWide = DEFAULTS.boardWide;
    if (['auto', 'on', 'off'].indexOf(S.boardFlip) < 0) S.boardFlip = DEFAULTS.boardFlip;
    if (['cinnabar', 'celadon', 'moss', 'clay', 'mauve', 'slate'].indexOf(S.theme) < 0) S.theme = DEFAULTS.theme;
  }

  function load() {
    /* S / stats 引用在模块创建时已导出给 UI，必须原地更新 */
    var s = clone(DEFAULTS);
    try { Object.assign(s, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) {}
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, s);
    sanitize();

    var st = clone(STAT_DEF);
    try { Object.assign(st, JSON.parse(localStorage.getItem(STAT_KEY) || '{}')); } catch (e) {}
    if (typeof st.games !== 'number') st = clone(STAT_DEF);
    if (typeof st.multi !== 'number') st.multi = 0;
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, st);

    var gs = [];
    try { gs = JSON.parse(localStorage.getItem(GAMES_KEY) || '[]'); } catch (e) {}
    if (!Array.isArray(gs)) gs = [];
    gs = gs.filter(function (g) { return g && Array.isArray(g.moves) && g.moves.length; }).slice(0, MAX_GAMES);
    games.length = 0;
    Array.prototype.push.apply(games, gs);

    var pd = {};
    try { pd = JSON.parse(localStorage.getItem(PUZZLE_KEY) || '{}'); } catch (e) {}
    if (!pd || typeof pd !== 'object' || Array.isArray(pd)) pd = {};
    Object.keys(puzzleDone).forEach(function (k) { delete puzzleDone[k]; });
    Object.assign(puzzleDone, pd);

    var ps = {};
    try { ps = JSON.parse(localStorage.getItem(PUZZLE_STARS_KEY) || '{}'); } catch (e) {}
    if (!ps || typeof ps !== 'object' || Array.isArray(ps)) ps = {};
    Object.keys(puzzleStars).forEach(function (k) { delete puzzleStars[k]; });
    Object.assign(puzzleStars, ps);

    var mr = [];
    try { mr = JSON.parse(localStorage.getItem(MULTI_KEY) || '[]'); } catch (e) {}
    if (!Array.isArray(mr)) mr = [];
    mr = mr.filter(function (r) { return r && r.id && Array.isArray(r.ranking); }).slice(0, MAX_MULTI);
    multiRecords.length = 0;
    Array.prototype.push.apply(multiRecords, mr);

    var cb = [];
    try { cb = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]'); } catch (e) {}
    if (!Array.isArray(cb)) cb = [];
    cb = cb.filter(function (c) {
      return c && Array.isArray(c.board) && c.board.length === 90;
    }).slice(0, MAX_CUSTOM);
    customBoards.length = 0;
    Array.prototype.push.apply(customBoards, cb);

    var dl = {};
    try { dl = JSON.parse(localStorage.getItem(DAILY_KEY) || '{}'); } catch (e) {}
    if (!dl || typeof dl !== 'object' || Array.isArray(dl)) dl = {};
    Object.keys(daily).forEach(function (k) { delete daily[k]; });
    Object.assign(daily, dl);
  }

  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveMulti() { try { localStorage.setItem(MULTI_KEY, JSON.stringify(multiRecords)); } catch (e) {} }
  function saveStats() { try { localStorage.setItem(STAT_KEY, JSON.stringify(stats)); } catch (e) {} }
  function saveGames() { try { localStorage.setItem(GAMES_KEY, JSON.stringify(games)); } catch (e) {} }
  function savePuzzles() { try { localStorage.setItem(PUZZLE_KEY, JSON.stringify(puzzleDone)); } catch (e) {} }
  function savePuzzleStars() { try { localStorage.setItem(PUZZLE_STARS_KEY, JSON.stringify(puzzleStars)); } catch (e) {} }
  function saveCustom() { try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(customBoards)); } catch (e) {} }
  function saveDaily() { try { localStorage.setItem(DAILY_KEY, JSON.stringify(daily)); } catch (e) {} }

  function addGame(rec) {
    if (!rec || !rec.id) return null;
    for (var i = 0; i < games.length; i++) if (games[i].id === rec.id) return games[i];
    games.unshift(rec);
    while (games.length > MAX_GAMES) games.pop();
    saveGames();
    return rec;
  }
  function clearGames() { games.length = 0; saveGames(); }
  function removeGame(id) {
    for (var i = 0; i < games.length; i++) {
      if (games[i].id === id) { games.splice(i, 1); saveGames(); return true; }
    }
    return false;
  }
  function addMultiRecord(rec) {
    if (!rec || !rec.id) return null;
    for (var i = 0; i < multiRecords.length; i++) if (multiRecords[i].id === rec.id) return multiRecords[i];
    multiRecords.unshift(rec);
    while (multiRecords.length > MAX_MULTI) multiRecords.pop();
    saveMulti();
    return rec;
  }
  function clearMultiRecords() { multiRecords.length = 0; saveMulti(); }
  function markPuzzle(id, steps, stars) {
    var prev = puzzleDone[id];
    if (!prev || steps < prev) puzzleDone[id] = steps;
    if (stars && stars > (puzzleStars[id] || 0)) puzzleStars[id] = stars;
    savePuzzles();
    savePuzzleStars();
  }
  function resetPuzzles() {
    Object.keys(puzzleDone).forEach(function (k) { delete puzzleDone[k]; });
    Object.keys(puzzleStars).forEach(function (k) { delete puzzleStars[k]; });
    savePuzzles();
    savePuzzleStars();
  }
  function addCustom(rec) {
    if (!rec || !Array.isArray(rec.board) || rec.board.length !== 90) return null;
    rec.id = 'c' + Date.now() + Math.floor(Math.random() * 1000);
    customBoards.unshift(rec);
    while (customBoards.length > MAX_CUSTOM) customBoards.pop();
    saveCustom();
    return rec;
  }
  function removeCustom(id) {
    for (var i = 0; i < customBoards.length; i++) {
      if (customBoards[i].id === id) { customBoards.splice(i, 1); saveCustom(); return true; }
    }
    return false;
  }
  function markDaily(dateKey, puzzleId, steps) {
    daily.date = dateKey; daily.puzzleId = puzzleId; daily.steps = steps; daily.solved = true;
    saveDaily();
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

  function boot() {
    load();
    UI.bind();
    window.addEventListener('hashchange', function () { UI.render(); });
    UI.render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);   /* 兜底：脚本非解析期加载时，等 IIFE 赋值完成 App 再启动 */

  return {
    S: S, stats: stats, games: games, puzzleDone: puzzleDone, puzzleStars: puzzleStars, multiRecords: multiRecords,
    customBoards: customBoards, daily: daily, DEFAULTS: DEFAULTS,
    saveSet: saveSet, saveStats: saveStats, saveGames: saveGames, savePuzzles: savePuzzles,
    savePuzzleStars: savePuzzleStars, saveMulti: saveMulti,
    saveCustom: saveCustom, saveDaily: saveDaily,
    addGame: addGame, clearGames: clearGames, removeGame: removeGame, markPuzzle: markPuzzle, resetPuzzles: resetPuzzles,
    addCustom: addCustom, removeCustom: removeCustom, markDaily: markDaily,
    addMultiRecord: addMultiRecord, clearMultiRecords: clearMultiRecords,
    clearStats: clearStats, resetSettings: resetSettings, load: load
  };
})();
