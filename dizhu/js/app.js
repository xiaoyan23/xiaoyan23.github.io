/* ============ 斗地主 · 应用壳（设置 / 战绩 / 存档 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23dizhu.settings.v1';
  var STAT_KEY = 'xy23dizhu.stats.v1';
  var GAME_KEY = 'xy23dizhu.game.v1';

  var DEFAULTS = {
    mode: 'ai',            /* ai 人机对战 | hotseat 同屏作战 */
    count: 3,              /* 2 | 3 | 4 人（4 人 = 两副牌） */
    fourMode: '1v3',       /* 四人模式：1v3 1 打 3 | 2v2 2 打 2（对家一队） */
    rule: 'standard',      /* standard 标准模式 | ting 听用模式 */
    tingType: 'rank',      /* rank 点数癞子（默认） | single 单张万能牌 | public 公共听用牌 | super 超级万能牌 | tiandi 天地癞子 */
    tingPublicMode: 'card',/* 公共听用牌子选项：card 抽中的具体 1 张 | same 同花色同点数 */
    tingSoftBomb: true,    /* 点数癞子 / 天地癞子：启用硬/软炸区分（默认开启） */
    tingFiveBomb: true,    /* 点数癞子 / 天地癞子：启用 5 张及以上炸弹（默认开启） */
    twoRule: 'simple',     /* 2 人局：simple 简化版（17+3，默认） | no34 去 3 和 4 */
    matchOn: false,        /* 三人模式：比赛模式（默认不选） */
    matchFormat: '3p',     /* 3p 标准三人个人赛 | 2v2 红蓝 2V2 搭档赛 */
    matchRounds: 10,       /* 比赛局数：5 / 10 / 15 / 20 或自定义 1~99 */
    matchSide: 'red',      /* 2V2 选边：red 红方 | blue 蓝方（人机自动红方） */
    arenaOn: false,        /* 三人模式：擂台赛（4 人轮换，默认关闭） */
    aiLevel: 'normal',     /* easy | normal | hard */
    aiSpeed: 'normal',     /* fast | normal | slow */
    cardSize: 'std',       /* 手牌牌面大小：std 标准 | big 大 | xbig 特大 */
    handSort: 'rank',      /* 手牌排序：rank 按点数 | suit 按花色 */
    rulePresets: [],       /* 常用规则预设方案：[{ name, cfg }] */
    optTriple2: true,      /* 规则选项：启用三带对（三带二） */
    optFour2: true,        /* 规则选项：启用四带二（含四带两对） */
    optForceCall: true,    /* 规则选项：王炸或四个2必叫地主（万能牌算一张2，超级万能牌还可算一张王） */
    opt4Triple1: false,    /* 四人标准默认关闭：三带一 */
    opt4Triple2: true,     /* 四人标准默认开启：三带二 */
    opt4Four2: false,      /* 四人标准默认关闭：四带二 / 四带两对 */
    opt4Plane1: false,     /* 四人标准默认关闭：飞机带单 */
    opt4Plane2: true,      /* 四人标准默认开启：飞机带对 */
    opt4Joker2: false,     /* 四人标准默认关闭：双王炸弹 */
    opt4Joker3: false,     /* 四人标准默认关闭：三王炸弹 */
    showCounter: true,     /* 显示记牌器（按当前视角只统计除自己手牌以外的牌） */
    quickChat: true,       /* 联机对局：显示快捷短语与表情 */
    sound: true,
    theme: 'amber',        /* amber | celadon | moss | clay | mauve | slate */
    hotNames: ['', '', '', ''], /* 同屏作战：上次填的名字（最多 4 人） */
    onlineName: '',         /* 联机对战：上次填的昵称 */
    endRecords: {},         /* 残局挑战最佳记录：{ 关卡id: { stars, time, plays } } */
    dailyEnd: { date: '', lastDate: '', lastClearDate: '', streak: 0, bestStreak: 0, lastStars: 0 }, /* 每日残局挑战 */
    pdk: (typeof Pdk !== 'undefined' ? JSON.parse(JSON.stringify(Pdk.DEFAULTS)) : { deck: '16', aiLevel: 'normal' }) /* 跑得快（三人）规则选项 */
  };
  var STAT_DEF = { games: 0, aiWins: 0, aiLosses: 0, hotGames: 0, bestMult: 1, endGames: 0, endClears: 0 };

  var S = {}, stats = {};

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function sanitize() {
    if (['ai', 'hotseat'].indexOf(S.mode) < 0) S.mode = DEFAULTS.mode;
    S.count = Number(S.count) === 4 ? 4 : (Number(S.count) === 2 ? 2 : 3);
    if (['standard', 'ting'].indexOf(S.rule) < 0) S.rule = DEFAULTS.rule;
    if (S.fourMode !== '2v2') S.fourMode = '1v3';
    if (['rank', 'single', 'public', 'super', 'tiandi'].indexOf(S.tingType) < 0) S.tingType = DEFAULTS.tingType;
    S.tingPublicMode = S.tingPublicMode === 'same' ? 'same' : 'card';
    S.tingSoftBomb = S.tingSoftBomb !== false;
    S.tingFiveBomb = S.tingFiveBomb !== false;
    if (['simple', 'no34'].indexOf(S.twoRule) < 0) S.twoRule = DEFAULTS.twoRule;
    S.matchOn = S.matchOn === true;
    S.matchFormat = S.matchFormat === '2v2' ? '2v2' : '3p';
    S.matchRounds = Math.max(1, Math.min(99, Math.round(Number(S.matchRounds) || 10)));
    S.matchSide = S.matchSide === 'blue' ? 'blue' : 'red';
    S.arenaOn = S.arenaOn === true;
    if (S.arenaOn && S.matchOn) S.matchOn = false;
    if (['easy', 'normal', 'hard'].indexOf(S.aiLevel) < 0) S.aiLevel = DEFAULTS.aiLevel;
    if (['fast', 'normal', 'slow'].indexOf(S.aiSpeed) < 0) S.aiSpeed = DEFAULTS.aiSpeed;
    S.cardSize = ['std', 'big', 'xbig'].indexOf(S.cardSize) >= 0 ? S.cardSize : 'std';
    S.handSort = S.handSort === 'suit' ? 'suit' : 'rank';
    S.quickChat = S.quickChat !== false;
    if (!Array.isArray(S.rulePresets)) S.rulePresets = [];
    S.rulePresets = S.rulePresets.filter(function (p) { return p && typeof p === 'object' && p.cfg && typeof p.cfg === 'object'; }).slice(0, 8).map(function (p) {
      var c = p.cfg || {}, o = {};
      var nm = String(p.name || '').replace(/[<>]/g, '').trim().slice(0, 12) || '未命名方案';
      o.rule = c.rule === 'ting' ? 'ting' : 'standard';
      if (['rank', 'single', 'public', 'super', 'tiandi'].indexOf(c.tingType) >= 0) o.tingType = c.tingType;
      o.tingPublicMode = c.tingPublicMode === 'same' ? 'same' : 'card';
      o.tingSoftBomb = c.tingSoftBomb !== false;
      o.tingFiveBomb = c.tingFiveBomb !== false;
      o.twoRule = c.twoRule === 'no34' ? 'no34' : 'simple';
      o.optTriple2 = c.optTriple2 !== false;
      o.optFour2 = c.optFour2 !== false;
      o.optForceCall = c.optForceCall !== false;
      o.opt4Triple1 = c.opt4Triple1 === true;
      o.opt4Triple2 = c.opt4Triple2 !== false;
      o.opt4Four2 = c.opt4Four2 === true;
      o.opt4Plane1 = c.opt4Plane1 === true;
      o.opt4Plane2 = c.opt4Plane2 !== false;
      o.opt4Joker2 = c.opt4Joker2 === true;
      o.opt4Joker3 = c.opt4Joker3 === true;
      return { name: nm, cfg: o };
    });
    if (!S.dailyEnd || typeof S.dailyEnd !== 'object') S.dailyEnd = clone(DEFAULTS.dailyEnd);
    ['date', 'lastDate', 'lastClearDate'].forEach(function (k) { S.dailyEnd[k] = String(S.dailyEnd[k] || '').slice(0, 10); });
    ['streak', 'bestStreak', 'lastStars'].forEach(function (k) { S.dailyEnd[k] = Math.max(0, Math.round(Number(S.dailyEnd[k]) || 0)); });
    S.sound = !!S.sound;
    S.optTriple2 = S.optTriple2 !== false;
    S.optFour2 = S.optFour2 !== false;
    S.optForceCall = S.optForceCall !== false;
    S.opt4Triple1 = S.opt4Triple1 === true;
    S.opt4Triple2 = S.opt4Triple2 !== false;
    S.opt4Four2 = S.opt4Four2 === true;
    S.opt4Plane1 = S.opt4Plane1 === true;
    S.opt4Plane2 = S.opt4Plane2 !== false;
    S.opt4Joker2 = S.opt4Joker2 === true;
    S.opt4Joker3 = S.opt4Joker3 === true;
    S.showCounter = S.showCounter !== false;
    if (['amber', 'celadon', 'moss', 'clay', 'mauve', 'slate'].indexOf(S.theme) < 0) S.theme = DEFAULTS.theme;
    if (!Array.isArray(S.hotNames)) S.hotNames = ['', '', '', ''];
    while (S.hotNames.length < 4) S.hotNames.push('');
    if (S.hotNames.length > 4) S.hotNames = S.hotNames.slice(0, 4);
    S.hotNames = S.hotNames.map(function (x) { return String(x || '').slice(0, 8); });
    S.onlineName = String(S.onlineName || '').replace(/[<>]/g, '').trim().slice(0, 8);
    if (!S.endRecords || typeof S.endRecords !== 'object' || Array.isArray(S.endRecords)) S.endRecords = {};
    if (typeof Pdk !== 'undefined') S.pdk = Pdk.normOpts(S.pdk || {});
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

    /* 进行中的对局：刷新 / 重开浏览器后恢复（同屏局恢复后一律回到隐藏过渡） */
    if (!Engine.state()) {
      try {
        var gs = JSON.parse(localStorage.getItem(GAME_KEY) || 'null');
        if (gs && gs.phase && gs.phase !== 'over') Engine.restore(gs);
      } catch (e) {}
    }
  }

  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveStats() { try { localStorage.setItem(STAT_KEY, JSON.stringify(stats)); } catch (e) {} }

  function persistGame() {
    try {
      var G = Engine.state();
      if (G && G.phase !== 'over') localStorage.setItem(GAME_KEY, JSON.stringify(Engine.snapshot()));
      else localStorage.removeItem(GAME_KEY);
    } catch (e) {}
  }
  function clearGame() { try { localStorage.removeItem(GAME_KEY); } catch (e) {} }

  /* 一局结束记一次战绩 */
  function recordGame(G) {
    if (!G) return;
    stats.games++;
    if (G.endgame) {
      stats.endGames = (stats.endGames || 0) + 1;
      if (G.winner === 0) stats.endClears = (stats.endClears || 0) + 1;
    } else if (G.mode === 'hotseat') stats.hotGames = (stats.hotGames || 0) + 1;
    else {
      if (G.arena && G.arena.on) {
        var s0 = Engine.seatOfIdentity(G, 0);
        if (s0 >= 0) {
          var winA = G.winSide === 'landlord' ? (G.landlord === s0) : (G.landlord !== s0);
          if (winA) stats.aiWins++; else stats.aiLosses++;
        }
      } else {
        var win0 = (G.count === 4 && G.fourMode === '2v2') ? (G.winner % 2 === 0) : ((G.landlord === 0) === (G.winner === G.landlord));
        if (win0) stats.aiWins++; else stats.aiLosses++;
      }
    }
    if (G.mult > (stats.bestMult || 1)) stats.bestMult = G.mult;
    saveStats();
  }
  function clearStats() {
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, clone(STAT_DEF));
    saveStats();
  }
  function resetSettings() {
    var keepPresets = clone(S.rulePresets || []), keepDaily = clone(S.dailyEnd || DEFAULTS.dailyEnd);
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, clone(DEFAULTS));
    S.rulePresets = keepPresets;
    S.dailyEnd = keepDaily;
    saveSet();
  }

  function onHashChange() { UI.render(); }

  function boot() {
    load();
    UI.bind();
    window.addEventListener('hashchange', onHashChange);
    UI.render();
    if (typeof Online !== 'undefined' && Online.onBoot) {
      try { Online.onBoot(); } catch (e) {}
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  return {
    S: S, stats: stats, DEFAULTS: DEFAULTS,
    saveSet: saveSet, saveStats: saveStats,
    persistGame: persistGame, clearGame: clearGame,
    recordGame: recordGame, clearStats: clearStats, resetSettings: resetSettings, load: load
  };
})();