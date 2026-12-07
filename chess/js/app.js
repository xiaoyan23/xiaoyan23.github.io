/* ============ 中国象棋 · 应用壳（存储 / 路由 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23chess.settings.v1';
  var STAT_KEY = 'xy23chess.stats.v1';

  var DEFAULTS = {
    mode: 'ai',            /* ai 人机 / pvp 双人 */
    difficulty: 'normal',  /* easy 轻松 / normal 普通 / hard 老手 */
    side: 'r',             /* r 执红先手 / b 执黑后手 / random 随机（人机生效） */
    aiSpeed: 'normal',     /* fast 快 / normal 中 / slow 慢 */
    sound: true,
    showLegal: true,       /* 显示合法落点 */
    showCoords: true,      /* 显示盘面坐标 */
    showLast: true,        /* 最后落子标记 */
    boardWide: 100         /* 棋盘大小：占可用宽度百分比 40–100，100=铺满 */
  };
  var STAT_DEF = { games: 0, wins: 0, losses: 0, draws: 0, pvp: 0 };

  var S = {}, stats = {};

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function sanitize() {
    if (['ai', 'pvp'].indexOf(S.mode) < 0) S.mode = DEFAULTS.mode;
    if (['easy', 'normal', 'hard'].indexOf(S.difficulty) < 0) S.difficulty = DEFAULTS.difficulty;
    if (['r', 'b', 'random'].indexOf(S.side) < 0) S.side = DEFAULTS.side;
    if (['fast', 'normal', 'slow'].indexOf(S.aiSpeed) < 0) S.aiSpeed = DEFAULTS.aiSpeed;
    S.sound = !!S.sound;
    S.showLegal = !!S.showLegal;
    S.showCoords = !!S.showCoords;
    S.showLast = !!S.showLast;
    S.boardWide = Math.round(Number(S.boardWide));
    if (isNaN(S.boardWide) || S.boardWide < 40 || S.boardWide > 100) S.boardWide = DEFAULTS.boardWide;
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
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, st);
  }

  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveStats() { try { localStorage.setItem(STAT_KEY, JSON.stringify(stats)); } catch (e) {} }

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
    S: S, stats: stats, DEFAULTS: DEFAULTS,
    saveSet: saveSet, saveStats: saveStats,
    clearStats: clearStats, resetSettings: resetSettings, load: load
  };
})();
