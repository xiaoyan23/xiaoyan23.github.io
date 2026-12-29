/* ============ 五子棋 · 应用壳（存储 / 路由 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23gomoku.settings.v1';
  var STAT_KEY = 'xy23gomoku.stats.v1';

  var DEFAULTS = {
    mode: 'ai',            /* ai | pvp */
    difficulty: 'normal',  /* easy | normal | hard */
    playerColor: 'black',  /* black | white | random */
    aiSpeed: 'normal',     /* fast | normal | slow */
    sound: true,
    showCoords: true,      /* 显示坐标 */
    showLast: true,        /* 最后落子红点标记 */
    showPreview: true,      /* 悬停落子预览 */
    boardWide: 100,        /* 棋盘大小：占可用宽度百分比 40–100，100=铺满 */
    theme: 'amber'         /* 界面配色：amber | celadon | moss | clay | mauve | slate */
  };
  var STAT_DEF = { games: 0, wins: 0, losses: 0, draws: 0, pvp: 0 };

  var S = {}, stats = {};

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function sanitizeSettings() {
    if (['ai', 'pvp'].indexOf(S.mode) < 0) S.mode = DEFAULTS.mode;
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

  /* 一局结束记一次战绩：人机计胜负，双人只计局数 */
  function recordGame(G) {
    if (!G) return;
    stats.games++;
    if (G.mode === 'pvp') stats.pvp++;
    else if (G.winner === 0) stats.draws++;
    else if (G.winner === G.playerColor) stats.wins++;
    else stats.losses++;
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
