/* ============ 国际象棋 · 应用壳（设置 / 战绩 / 外观 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23ic.settings.v1';
  var STAT_KEY = 'xy23ic.stats.v1';
  var MULTI_KEY = 'xy23ic.multi.v1';
  var ARCHIVE_KEY = 'xy23ic.archive.v1';
  var PUZZLE_KEY = 'xy23ic.puzzle.v1';
  var DAILY_KEY = 'xy23ic.daily.v1';
  var MAX_MULTI = 30;
  var MAX_ARCHIVE = 20;
  var PUZZLE_MAX = 19;   /* 残局关号上限（当前 10 关，预留扩展） */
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
  var DIFF_NAMES = { easy: '轻松', normal: '普通', hard: '老手', master: '大师' };
  var SIDE_NAMES = { w: '执白先手', b: '执黑后手', random: '随机' };

  var DEFAULTS = {
    mode: 'ai',             /* ai 人机 / pvp 同屏双人 / multi 多人对战 */
    multiSize: 3,           /* 多人对战人数：3 / 4 / 6 */
    multiFinal: 'bo1',      /* 淘汰赛决赛赛制：bo1 一场定胜负 / bo3 三局两胜（4 人、6 人赛） */
    multiThird: true,       /* 4 / 6 人单败淘汰赛是否设季军赛（半决赛负者争第 3 名）；双败下强制关闭 */
    multiFifth: true,       /* 6 人淘汰赛是否设 5–6 名战（首轮负者争第 5 名） */
    multiDouble: false,     /* 4 人双败淘汰：胜者组 / 败者组 + 总决赛 */
    multiReset: true,       /* 双败总决赛重置赛：败者组冠军赢下首场总决赛时加赛一场（交换黑白） */
    multiLoop: false,       /* 3 人双循环：随机 1 队与另外两队各加赛 1 场（共 5 场） */
    clockOn: false,         /* 对局计时（包干制） */
    clockMin: 10,           /* 每方时限：5 / 10 / 15 分钟 */
    difficulty: 'normal',   /* easy / normal / hard / master */
    aiPace: 'fast',         /* AI 思考节奏：fast 0.15s / normal 0.6s / slow 1.2s */
    side: 'w',              /* w / b / random（人机时玩家执子） */
    handicap: 'none',       /* 人机让子：none 不让 / pawn AI 少一兵 / knight AI 少一马 */
    theme: 'amber',         /* amber / teal / plum / slate */
    board: 'wood',          /* wood / stone / dusk / mist */
    uiScale: 100,           /* UI 比例 80–130（百分比） */
    showLegal: true,
    showLast: true,
    showCoords: true,
    sound: true
  };
  var STAT_DEF = { games: 0, wins: 0, losses: 0, draws: 0, pvp: 0, multi: 0 };

  var S = {}, stats = {}, multiRecords = [], archive = [], puzzleSolved = [];
  var daily = { last: '', streak: 0, total: 0 };   /* 每日一题打卡：最近完成日期 / 连续天数 / 累计天数 */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function inList(v, list, def) { return list.indexOf(v) >= 0 ? v : def; }

  function sanitize() {
    S.mode = inList(S.mode, ['ai', 'pvp', 'multi'], DEFAULTS.mode);
    S.multiSize = [3, 4, 6].indexOf(Number(S.multiSize)) >= 0 ? Number(S.multiSize) : 3;
    if (S.multiFinal !== 'bo3') S.multiFinal = 'bo1';
    S.multiThird = S.multiThird === undefined ? true : !!S.multiThird;
    S.multiFifth = S.multiFifth === undefined ? true : !!S.multiFifth;
    S.multiDouble = !!S.multiDouble;
    S.multiReset = S.multiReset === undefined ? true : !!S.multiReset;
    S.multiLoop = !!S.multiLoop;
    if (S.multiDouble && S.multiSize === 4) S.multiThird = false;   /* 4 人双败赛制下不设季军赛 */
    S.clockOn = !!S.clockOn;
    S.clockMin = [5, 10, 15].indexOf(Number(S.clockMin)) >= 0 ? Number(S.clockMin) : 10;
    S.difficulty = inList(S.difficulty, ['easy', 'normal', 'hard', 'master'], DEFAULTS.difficulty);
    S.aiPace = inList(S.aiPace, ['fast', 'normal', 'slow'], DEFAULTS.aiPace);
    S.side = inList(S.side, ['w', 'b', 'random'], DEFAULTS.side);
    S.handicap = inList(S.handicap, ['none', 'pawn', 'knight'], DEFAULTS.handicap);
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
    if (typeof st.multi !== 'number') st.multi = 0;
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, st);
    var mr = [];
    try { mr = JSON.parse(localStorage.getItem(MULTI_KEY) || '[]'); } catch (e) {}
    if (!Array.isArray(mr)) mr = [];
    mr = mr.filter(function (r) { return r && r.id && Array.isArray(r.ranking); }).slice(0, MAX_MULTI);
    multiRecords.length = 0;
    Array.prototype.push.apply(multiRecords, mr);
    /* 对局存档（最近 20 局回放）与残局挑战进度 */
    var ar = [];
    try { ar = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || '[]'); } catch (e) {}
    if (!Array.isArray(ar)) ar = [];
    ar = ar.filter(function (r) { return r && r.id && Array.isArray(r.moves) && Array.isArray(r.sans); }).slice(0, MAX_ARCHIVE);
    archive.length = 0;
    Array.prototype.push.apply(archive, ar);
    var ps = null;
    try { ps = JSON.parse(localStorage.getItem(PUZZLE_KEY) || 'null'); } catch (e) {}
    puzzleSolved.length = 0;
    if (ps && Array.isArray(ps.solved)) {
      ps.solved.forEach(function (n) { n = Number(n); if (n >= 0 && n <= PUZZLE_MAX && n % 1 === 0 && puzzleSolved.indexOf(n) < 0) puzzleSolved.push(n); });
      puzzleSolved.sort(function (a, b) { return a - b; });
    }
    var dl = null;
    try { dl = JSON.parse(localStorage.getItem(DAILY_KEY) || 'null'); } catch (e) {}
    daily.last = dl && typeof dl.last === 'string' ? dl.last : '';
    daily.streak = dl ? toCount(dl.streak) : 0;
    daily.total = dl ? toCount(dl.total) : 0;
    if (daily.last && !daily.total) daily.total = 1;
    applyLook();
  }
  function dateStr(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function todayStr() { return dateStr(new Date()); }
  /* 完成今日一题：同一天只记一次；连续日期 streak+1，否则重置为 1 */
  function markDaily() {
    var today = todayStr();
    if (daily.last === today) return daily;
    var y = dateStr(new Date(Date.now() - 86400000));
    daily.streak = daily.last === y ? daily.streak + 1 : 1;
    daily.last = today;
    daily.total = daily.total + 1;
    saveDaily();
    return daily;
  }
  function saveDaily() { try { localStorage.setItem(DAILY_KEY, JSON.stringify(daily)); } catch (e) {} }
  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveStats() { try { localStorage.setItem(STAT_KEY, JSON.stringify(stats)); } catch (e) {} }
  function saveMulti() { try { localStorage.setItem(MULTI_KEY, JSON.stringify(multiRecords)); } catch (e) {} }
  function saveArchive() { try { localStorage.setItem(ARCHIVE_KEY, JSON.stringify(archive)); } catch (e) {} }
  function savePuzzle() { try { localStorage.setItem(PUZZLE_KEY, JSON.stringify({ solved: puzzleSolved.slice() })); } catch (e) {} }
  function addMultiRecord(rec) {
    if (!rec || !rec.id) return null;
    for (var i = 0; i < multiRecords.length; i++) if (multiRecords[i].id === rec.id) return multiRecords[i];
    multiRecords.unshift(rec);
    while (multiRecords.length > MAX_MULTI) multiRecords.pop();
    saveMulti();
    return rec;
  }
  function clearMultiRecords() { multiRecords.length = 0; saveMulti(); }
  function addArchive(rec) {
    if (!rec || !rec.id) return null;
    archive.unshift(rec);
    while (archive.length > MAX_ARCHIVE) archive.pop();
    saveArchive();
    return rec.id;
  }
  function removeArchive(id) {
    for (var i = 0; i < archive.length; i++) {
      if (archive[i].id === id) { archive.splice(i, 1); saveArchive(); return true; }
    }
    return false;
  }
  function clearArchive() { archive.length = 0; saveArchive(); }
  function solvePuzzle(idx) {
    if (puzzleSolved.indexOf(idx) < 0) {
      puzzleSolved.push(idx);
      puzzleSolved.sort(function (a, b) { return a - b; });
    }
    savePuzzle();
  }
  function resetPuzzle() { puzzleSolved.length = 0; savePuzzle(); }
  /* 导入「导出战绩 JSON」得到的对象：分块覆盖本机数据（缺失或不合法的块保持原样） */
  function toCount(n) { n = Number(n); return isFinite(n) && n > 0 ? Math.floor(n) : 0; }
  function importData(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, msg: '格式不正确：需要「导出战绩 JSON」得到的对象' };
    var parts = [];
    if (d.stats && typeof d.stats === 'object' && !Array.isArray(d.stats)) {
      Object.keys(stats).forEach(function (k) { delete stats[k]; });
      Object.keys(STAT_DEF).forEach(function (k) { stats[k] = toCount(d.stats[k]); });
      saveStats();
      parts.push('本地战绩 ' + stats.games + ' 局');
    }
    if (Array.isArray(d.multiRecords)) {
      var mr = d.multiRecords.filter(function (r) { return r && r.id && Array.isArray(r.ranking); }).slice(0, MAX_MULTI);
      multiRecords.length = 0;
      Array.prototype.push.apply(multiRecords, mr);
      saveMulti();
      parts.push('多人排行 ' + mr.length + ' 届');
    }
    if (Array.isArray(d.archive)) {
      var ar = d.archive.filter(function (r) { return r && r.id && Array.isArray(r.moves) && Array.isArray(r.sans); }).slice(0, MAX_ARCHIVE);
      archive.length = 0;
      Array.prototype.push.apply(archive, ar);
      saveArchive();
      parts.push('对局存档 ' + ar.length + ' 局');
    }
    var solvedRaw = (d.puzzle && Array.isArray(d.puzzle.solved)) ? d.puzzle.solved : (Array.isArray(d.puzzle) ? d.puzzle : null);
    if (solvedRaw) {
      puzzleSolved.length = 0;
      solvedRaw.forEach(function (n) { n = Number(n); if (n >= 0 && n <= PUZZLE_MAX && n % 1 === 0 && puzzleSolved.indexOf(n) < 0) puzzleSolved.push(n); });
      puzzleSolved.sort(function (a, b) { return a - b; });
      savePuzzle();
      parts.push('残局进度 ' + puzzleSolved.length + ' 关');
    }
    if (d.daily && typeof d.daily === 'object' && !Array.isArray(d.daily)) {
      daily.last = typeof d.daily.last === 'string' ? d.daily.last : '';
      daily.streak = toCount(d.daily.streak);
      daily.total = toCount(d.daily.total);
      saveDaily();
      parts.push('每日一题打卡 ' + daily.total + ' 天');
    }
    if (!parts.length) return { ok: false, msg: '未找到可导入的 stats / multiRecords / archive / puzzle 字段' };
    return { ok: true, parts: parts };
  }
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
    else if (mode === 'multi') stats.multi++;
    else if (result === 'draw') stats.draws++;
    else if (result === playerColor) stats.wins++;
    else stats.losses++;
    saveStats();
  }
  function undoResult(mode, result, playerColor) {
    stats.games = Math.max(0, stats.games - 1);
    if (mode === 'pvp') stats.pvp = Math.max(0, stats.pvp - 1);
    else if (mode === 'multi') stats.multi = Math.max(0, stats.multi - 1);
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
    S: S, stats: stats, multiRecords: multiRecords, archive: archive, puzzleSolved: puzzleSolved, daily: daily,
    DEFAULTS: DEFAULTS, THEMES: THEMES, BOARDS: BOARDS,
    DIFF_NAMES: DIFF_NAMES, SIDE_NAMES: SIDE_NAMES,
    saveSet: saveSet, saveStats: saveStats, saveMulti: saveMulti, saveArchive: saveArchive,
    addArchive: addArchive, removeArchive: removeArchive, clearArchive: clearArchive,
    todayStr: todayStr, markDaily: markDaily,
    solvePuzzle: solvePuzzle, resetPuzzle: resetPuzzle, importData: importData,
    addMultiRecord: addMultiRecord, clearMultiRecords: clearMultiRecords,
    applyLook: applyLook,
    clearStats: clearStats, resetSettings: resetSettings,
    recordResult: recordResult, undoResult: undoResult, load: load
  };
})();