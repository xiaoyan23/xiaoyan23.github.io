/* ============ 贪吃蛇 · 应用壳（存储 / 路由 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23snake.settings.v1';
  var STAT_KEY = 'xy23snake.stats.v1';

  var DEFAULTS = {
    aiBattle: true,        /* 是否 AI 对战（双蛇同场抢食） */
    grid: 20,              /* 方格边长 10–30（偶数） */
    appleChance: 35,       /* 吃到后额外掉落苹果的概率 0–100% */
    difficulty: 'normal',  /* easy | normal | hard */
    speed: 'normal',       /* slow | normal | fast */
    sound: true,
    showGrid: true,
    boardWide: 100         /* 棋盘大小：占可用宽度百分比 40–100 */
  };
  var STAT_DEF = { games: 0, best: 0, wins: 0, losses: 0, draws: 0, apples: 0 };

  var S = {}, stats = {};

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function sanitizeSettings() {
    var c = Engine.normalizeCfg(S);
    S.grid = c.grid;
    S.appleChance = c.appleChance;
    S.aiBattle = !!S.aiBattle;
    S.difficulty = c.difficulty;
    S.speed = c.speed;
    S.sound = !!S.sound;
    S.showGrid = !!S.showGrid;
    S.boardWide = Math.round(Number(S.boardWide));
    if (isNaN(S.boardWide) || S.boardWide < 40 || S.boardWide > 100) S.boardWide = DEFAULTS.boardWide;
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
  }

  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveStats() { try { localStorage.setItem(STAT_KEY, JSON.stringify(stats)); } catch (e) {} }

  function recordGame(G) {
    if (!G) return;
    var pl = Engine.snakeById('player');
    var score = pl ? pl.score : 0;
    stats.games++;
    stats.best = Math.max(stats.best || 0, score);
    stats.apples = (stats.apples || 0) + (pl ? pl.apples : 0);
    if (G.cfg.aiBattle) {
      if (G.winner === 'player') stats.wins++;
      else if (G.winner === 'ai') stats.losses++;
      else stats.draws++;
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
    S: S, stats: stats, DEFAULTS: DEFAULTS,
    saveSet: saveSet, saveStats: saveStats,
    recordGame: recordGame,
    clearStats: clearStats, resetSettings: resetSettings, load: load
  };
})();
