/* ============ 国际象棋 · 应用壳（设置 / 战绩 / 外观 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23ic.settings.v1';
  var STAT_KEY = 'xy23ic.stats.v1';
  var THEMES = [
    { id: 'amber', name: '琥珀暖木', c1: '#e0a458' },
    { id: 'teal',  name: '松石青',   c1: '#5bb5a2' },
    { id: 'plum',  name: '暮云紫',   c1: '#b88fd6' },
    { id: 'slate', name: '雾霭蓝',   c1: '#6fa3d9' }
  ];
  var BOARDS = [
    { id: 'wood',  name: '暖木', c1: '#e4d7bf', c2: '#a98e6b' },
    { id: 'stone', name: '青石', c1: '#c9d8d3', c2: '#6d8a83' },
    { id: 'dusk',  name: '暮石', c1: '#d5c8de', c2: '#7f6d93' },
    { id: 'mist',  name: '雾石', c1: '#ced9e6', c2: '#70849c' }
  ];
  var DIFF_NAMES = { easy: '轻松', normal: '普通', hard: '老手' };
  var SIDE_NAMES = { w: '执白先手', b: '执黑后手', random: '随机' };

  var DEFAULTS = {
    mode: 'ai',             /* ai 人机 / pvp 同屏双人 */
    difficulty: 'normal',   /* easy / normal / hard */
    side: 'w',              /* w / b / random（人机时玩家执子） */
    theme: 'amber',         /* amber / teal / plum / slate */
    board: 'wood',          /* wood / stone / dusk / mist */
    uiScale: 100,           /* UI 比例 80–130（百分比） */
    showLegal: true,
    showLast: true,
    showCoords: true,
    sound: true
  };
  var STAT_DEF = { games: 0, wins: 0, losses: 0, draws: 0, pvp: 0 };

  var S = {}, stats = {};
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function inList(v, list, def) { return list.indexOf(v) >= 0 ? v : def; }

  function sanitize() {
    S.mode = inList(S.mode, ['ai', 'pvp'], DEFAULTS.mode);
    S.difficulty = inList(S.difficulty, ['easy', 'normal', 'hard'], DEFAULTS.difficulty);
    S.side = inList(S.side, ['w', 'b', 'random'], DEFAULTS.side);
    S.theme = inList(S.theme, THEMES.map(function (t) { return t.id; }), DEFAULTS.theme);
    S.board = inList(S.board, BOARDS.map(function (b) { return b.id; }), DEFAULTS.board);
    var sc = Math.round(Number(S.uiScale));
    S.uiScale = isNaN(sc) ? DEFAULTS.uiScale : Math.max(80, Math.min(130, sc));
    S.showLegal = !!S.showLegal;
    S.showLast = !!S.showLast;
    S.showCoords = !!S.showCoords;
    S.sound = !!S.sound;
  }

  function load() {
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
    applyLook();
  }
  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveStats() { try { localStorage.setItem(STAT_KEY, JSON.stringify(stats)); } catch (e) {} }
  function applyLook() {
    document.documentElement.style.setProperty('--ui-scale', String(S.uiScale / 100));
    document.body.setAttribute('data-theme', S.theme);
    document.body.setAttribute('data-board', S.board);
  }
  function clearStats() {
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, clone(STAT_DEF));
    saveStats();
  }
  function resetSettings() {
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, clone(DEFAULTS));
    applyLook();
    saveSet();
  }
  function recordResult(mode, result, playerColor) {
    stats.games++;
    if (mode === 'pvp') stats.pvp++;
    else if (result === 'draw') stats.draws++;
    else if (result === playerColor) stats.wins++;
    else stats.losses++;
    saveStats();
  }
  function undoResult(mode, result, playerColor) {
    stats.games = Math.max(0, stats.games - 1);
    if (mode === 'pvp') stats.pvp = Math.max(0, stats.pvp - 1);
    else if (result === 'draw') stats.draws = Math.max(0, stats.draws - 1);
    else if (result === playerColor) stats.wins = Math.max(0, stats.wins - 1);
    else stats.losses = Math.max(0, stats.losses - 1);
    saveStats();
  }

  function boot() {
    load();
    UI.bind();
    window.addEventListener('hashchange', function () { UI.render(); });
    UI.render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);

  return {
    S: S, stats: stats, DEFAULTS: DEFAULTS, THEMES: THEMES, BOARDS: BOARDS,
    DIFF_NAMES: DIFF_NAMES, SIDE_NAMES: SIDE_NAMES,
    saveSet: saveSet, saveStats: saveStats, applyLook: applyLook,
    clearStats: clearStats, resetSettings: resetSettings,
    recordResult: recordResult, undoResult: undoResult, load: load
  };
})();
