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

  var DEFAULTS = {
    mode: 'ai',            /* ai | pvp | multi */
    difficulty: 'normal',  /* easy | normal | hard */
    playerColor: 'black',  /* black | white | random */
    aiSpeed: 'normal',     /* fast | normal | slow */
    sound: true,
    showCoords: true,      /* 显示坐标 */
    showLast: true,        /* 最后落子红点标记 */
    showPreview: true,      /* 悬停落子预览 */
    boardWide: 100,        /* 棋盘大小：占可用宽度百分比 40–100，100=铺满 */
    theme: 'amber',        /* 界面配色：amber | celadon | moss | clay | mauve | slate */
    handicap: 0,           /* 人机让子：0 无 | 2 让二子 | 3 让三子 */
    multiSize: 3,          /* 多人对战人数：3 | 4 | 6 */
    multiFinal: 'bo1',     /* 4 / 6 人淘汰赛决赛：bo1 一场定胜负 | bo3 三局两胜 */
    multiThird: true,      /* 4 / 6 人单败赛：是否进行季军战（4 人双败赛下隐藏且强制关闭） */
    multiFifth: true,      /* 6 人赛：是否进行 5~6 名战 */
    multiDouble: false,    /* 4 人赛：是否启用双败赛制 */
    multiReset: true,      /* 4 人双败：总决赛重置赛（败者组冠军赢首场后双方各 1 败，再加赛一场） */
    multiLoop: false,      /* 3 人赛：是否启用双循环（随机 1 队与另两队各交战两次） */
    clockOn: false,        /* 对局计时（包干制） */
    clockMin: 10,          /* 每方时限：5 | 10 | 15 分钟 */
    hintLimit: -1          /* 每局提示次数：-1 无限制（默认） | 3 | 5 | 10 */
  };
  var STAT_DEF = { games: 0, wins: 0, losses: 0, draws: 0, pvp: 0, multi: 0 };

  var S = {}, stats = {}, history = [], multiRecords = [];

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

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
    if ([3, 4, 6].indexOf(S.multiSize) < 0) S.multiSize = DEFAULTS.multiSize;
    if (S.multiFinal !== 'bo3') S.multiFinal = 'bo1';
    S.multiThird = S.multiThird === undefined ? DEFAULTS.multiThird : !!S.multiThird;
    S.multiFifth = S.multiFifth === undefined ? DEFAULTS.multiFifth : !!S.multiFifth;
    S.multiDouble = S.multiDouble === undefined ? DEFAULTS.multiDouble : !!S.multiDouble;
    S.multiReset = S.multiReset === undefined ? DEFAULTS.multiReset : !!S.multiReset;
    S.multiLoop = S.multiLoop === undefined ? DEFAULTS.multiLoop : !!S.multiLoop;
    S.clockOn = !!S.clockOn;
    S.clockMin = Number(S.clockMin);
    if ([5, 10, 15].indexOf(S.clockMin) < 0) S.clockMin = DEFAULTS.clockMin;
    S.hintLimit = Number(S.hintLimit);
    if ([-1, 3, 5, 10].indexOf(S.hintLimit) < 0) S.hintLimit = DEFAULTS.hintLimit;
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

    /* 棋谱历史（最近 HIST_MAX 局） */
    var hs = [];
    try { hs = JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); } catch (e) { hs = []; }
    if (!Array.isArray(hs)) hs = [];
    history.length = 0;
    hs.slice(0, HIST_MAX).forEach(function (g) {
      if (g && g.id && Array.isArray(g.moves)) history.push(g);
    });

    /* 多人对战历届排行记录（最多 MAX_MULTI 届） */
    var mr = [];
    try { mr = JSON.parse(localStorage.getItem(MULTI_KEY) || '[]'); } catch (e) { mr = []; }
    if (!Array.isArray(mr)) mr = [];
    multiRecords.length = 0;
    mr.slice(0, MAX_MULTI).forEach(function (r) {
      if (r && r.id && Array.isArray(r.ranking)) multiRecords.push(r);
    });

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
    if (history.length > HIST_MAX) history.length = HIST_MAX;
    saveHistory();
    return rec.id;
  }
  function findHistory(id) {
    for (var i = 0; i < history.length; i++) if (history[i].id === id) return history[i];
    return null;
  }

  /* 一局结束记一次战绩：人机计胜负，双人只计局数，多人计多人群数 */
  function recordGame(G) {
    if (!G) return;
    stats.games++;
    if (G.mode === 'pvp') stats.pvp++;
    else if (G.mode === 'multi') stats.multi = (stats.multi || 0) + 1;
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
    S: S, stats: stats, history: history, multiRecords: multiRecords, DEFAULTS: DEFAULTS,
    saveSet: saveSet, saveStats: saveStats,
    persistGame: persistGame, clearGame: clearGame,
    pushHistory: pushHistory, findHistory: findHistory,
    recordGame: recordGame,
    addMultiRecord: addMultiRecord, clearMultiRecords: clearMultiRecords,
    clearStats: clearStats, resetSettings: resetSettings, load: load
  };
})();
