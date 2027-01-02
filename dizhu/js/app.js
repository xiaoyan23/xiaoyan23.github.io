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
    aiLevel: 'normal',     /* easy | normal | hard | master */
    aiSpeed: 'normal',     /* fast | normal | slow */
    aiCount: true,         /* 高手 / 老手 AI 是否记牌与算牌（关闭后只按手牌与场面出牌） */
    hintLevel: 'normal',   /* normal | strong 提示是否开启进阶分析 */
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
    counterKeyOnly: false, /* 记牌器只看关键牌（王、2、A、K），默认关闭 */
    counterProb: true,     /* 记牌器显示对手成炸概率估算 */
    quickChat: true,       /* 联机对局：显示快捷短语与表情 */
    sound: true,
    theme: 'amber',        /* amber | celadon | moss | clay | mauve | slate */
    hotNames: ['', '', '', ''], /* 同屏作战：上次填的名字（最多 4 人） */
    onlineName: '',         /* 联机对战：上次填的昵称 */
    endRecords: {},         /* 残局挑战最佳记录：{ 关卡id: { stars, time, plays } } */
    dailyEnd: { date: '', lastDate: '', lastClearDate: '', streak: 0, bestStreak: 0, lastStars: 0 }, /* 每日残局挑战 */
    pdk: (typeof Pdk !== 'undefined' ? JSON.parse(JSON.stringify(Pdk.DEFAULTS)) : { deck: '16', aiLevel: 'normal' }) /* 跑得快（三人）规则选项 */
  };
  var STAT_DEF = {
    games: 0, aiWins: 0, aiLosses: 0, hotGames: 0, bestMult: 1, endGames: 0, endClears: 0,
    pdkGames: 0, pdkWins: 0, pdkMatchWins: 0,
    streak: 0, maxStreak: 0, byMode: {}, multHist: {}, history: [], achievements: {},
    end3Stars: 0, arenaBestStreak: 0, fourBombsMax: 0, rocketCount: 0
  };
  var ACH_DEFS = [
    { id: 'first_win', title: '初次获胜', desc: '在任意模式中赢下一局' },
    { id: 'ten_games', title: '十局历练', desc: '累计完成 10 局牌局（含跑得快）' },
    { id: 'hundred_games', title: '百局老手', desc: '累计完成 100 局牌局' },
    { id: 'spring', title: '春天', desc: '作为地主让农民一张牌都没出' },
    { id: 'anti_spring', title: '反春', desc: '作为农民让地主只出过第一手' },
    { id: 'four_bombs', title: '连环炸弹', desc: '单局打出 4 个及以上炸弹 / 王炸 / 重炸' },
    { id: 'rocket', title: '王炸', desc: '在斗地主中打出王炸' },
    { id: 'high_mult', title: '高倍对局', desc: '斗地主单局最高倍数达到 16 倍' },
    { id: 'endgame_3star', title: '三星残局', desc: '残局挑战拿到 3 星' },
    { id: 'daily_7', title: '七日连战', desc: '每日残局连续通关 7 天' },
    { id: 'arena_5', title: '擂台五连胜', desc: '三人擂台赛取得 5 连胜' },
    { id: 'pdk_first', title: '跑得快首胜', desc: '跑得快拿到第 1 名' },
    { id: 'pdk_match', title: '跑得快冠军', desc: '跑得快比赛模式总积分第 1' },
    { id: 'pdk_allout', title: '全关对手', desc: '跑得快一局让另外两家一张牌都没出' },
    { id: 'buddy_win', title: '搭档默契', desc: '在 2V2 / 2 打 2 模式中与队友一起获胜' }
  ];
  function achTitle(id) { for (var i = 0; i < ACH_DEFS.length; i++) if (ACH_DEFS[i].id === id) return ACH_DEFS[i].title; return id; }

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
    if (['easy', 'normal', 'hard', 'master'].indexOf(S.aiLevel) < 0) S.aiLevel = DEFAULTS.aiLevel;
    if (['fast', 'normal', 'slow'].indexOf(S.aiSpeed) < 0) S.aiSpeed = DEFAULTS.aiSpeed;
    S.aiCount = S.aiCount !== false;
    S.hintLevel = S.hintLevel === 'strong' ? 'strong' : 'normal';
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
    S.counterKeyOnly = S.counterKeyOnly === true;
    S.counterProb = S.counterProb !== false;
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
    if (!st.byMode || typeof st.byMode !== 'object' || Array.isArray(st.byMode)) st.byMode = {};
    if (!st.multHist || typeof st.multHist !== 'object' || Array.isArray(st.multHist)) st.multHist = {};
    if (!st.achievements || typeof st.achievements !== 'object' || Array.isArray(st.achievements)) st.achievements = {};
    if (!Array.isArray(st.history)) st.history = [];
    st.history = st.history.slice(-60);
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

  /* ---- 成就 / 生涯统计 ---- */
  function unlock(id, bag) {
    if (!id || !stats.achievements) return;
    if (stats.achievements[id]) return;
    stats.achievements[id] = Date.now();
    if (bag) bag.push(id);
  }
  function notifyAch(bag) {
    if (!bag || !bag.length) return;
    var txt = '解锁成就：' + bag.map(achTitle).join('、');
    try { if (typeof UI !== 'undefined' && UI.toast) UI.toast(txt); } catch (e) {}
  }
  function modeKeyOf(G) {
    if (G.endgame) return 'endgame';
    if (G.arena && G.arena.on) return 'arena';
    if (G.match && G.match.on) return G.match.format === '2v2' ? 'match22' : 'match3p';
    if (G.mode === 'hotseat') return 'hotseat';
    if (G.mode === 'online') return 'online';
    if (G.count === 4 && G.fourMode === '2v2') return 'four22';
    if (G.count === 4) return 'four13';
    return G.count === 2 ? 'ai2' : 'ai3';
  }
  function winOf(G) {
    if (G.endgame) return G.winner === 0;
    if (G.arena && G.arena.on) {
      var s0 = Engine.seatOfIdentity(G, 0);
      if (s0 < 0) return false;
      return G.winSide === 'landlord' ? (G.landlord === s0) : (G.landlord !== s0);
    }
    if (G.match && G.match.on && G.match.format === '2v2') return G.winTeam === 0;
    if (G.count === 4 && G.fourMode === '2v2') return (G.winner % 2) === 0;
    return (G.landlord === 0) === (G.winner === G.landlord);
  }
  function multBucket(m) {
    m = Number(m) || 1;
    if (m <= 1) return '1';
    if (m === 2) return '2';
    if (m <= 4) return '3-4';
    if (m <= 8) return '5-8';
    if (m <= 16) return '9-16';
    return '17+';
  }

  /* 一局结束记一次战绩 */
  function recordGame(G) {
    if (!G) return;
    if (!stats.byMode) stats.byMode = {};
    if (!stats.multHist) stats.multHist = {};
    if (!stats.achievements) stats.achievements = {};
    if (!Array.isArray(stats.history)) stats.history = [];
    var bag = [];
    var mk = modeKeyOf(G);
    var win = winOf(G);
    stats.games++;
    if (!stats.byMode[mk]) stats.byMode[mk] = { games: 0, wins: 0 };
    stats.byMode[mk].games++;
    if (win) stats.byMode[mk].wins++;
    if (G.endgame) {
      stats.endGames = (stats.endGames || 0) + 1;
      if (G.winner === 0) stats.endClears = (stats.endClears || 0) + 1;
      if (G.endgame.stars >= 3) { stats.end3Stars = (stats.end3Stars || 0) + 1; unlock('endgame_3star', bag); }
    } else if (G.mode === 'hotseat') stats.hotGames = (stats.hotGames || 0) + 1;
    else if (!G.endgame) {
      if (win) stats.aiWins++; else stats.aiLosses++;
    }
    if (win) { stats.streak = (stats.streak || 0) + 1; stats.maxStreak = Math.max(stats.maxStreak || 0, stats.streak); }
    else stats.streak = 0;
    if (G.mult > (stats.bestMult || 1)) stats.bestMult = G.mult;
    var mb = multBucket(G.mult);
    stats.multHist[mb] = (stats.multHist[mb] || 0) + 1;
    stats.history.push({ t: Date.now(), mode: mk, win: !!win, mult: G.mult || 1, delta: G.delta || 0 });
    if (stats.history.length > 60) stats.history = stats.history.slice(-60);

    /* 成就条件 */
    if (win) unlock('first_win', bag);
    var total = stats.games + (stats.pdkGames || 0);
    if (total >= 10) unlock('ten_games', bag);
    if (total >= 100) unlock('hundred_games', bag);
    if (G.spring) unlock('spring', bag);
    if (G.antiSpring) unlock('anti_spring', bag);
    if ((G.mult || 1) >= 16) unlock('high_mult', bag);
    if ((G.count === 4 && G.fourMode === '2v2') || (G.match && G.match.on && G.match.format === '2v2')) { if (win) unlock('buddy_win', bag); }
    if (G.arena && G.arena.on && G.arena.players && G.arena.players[0]) {
      var bs = G.arena.players[0].bestStreak || 0;
      if (bs > (stats.arenaBestStreak || 0)) stats.arenaBestStreak = bs;
      if (bs >= 5) unlock('arena_5', bag);
    }
    var steps = (G.replay && G.replay.steps) || [];
    var bombs = 0, rocket = false;
    for (var i = 0; i < steps.length; i++) {
      if (steps[i].kind !== 'play') continue;
      var desc = steps[i].desc || '';
      if (/炸弹|王炸|重炸/.test(desc)) bombs++;
      if (/王炸/.test(desc)) rocket = true;
    }
    if (bombs > (stats.fourBombsMax || 0)) stats.fourBombsMax = bombs;
    if (G.count >= 4 && bombs >= 4) unlock('four_bombs', bag);
    if (rocket) { stats.rocketCount = (stats.rocketCount || 0) + 1; unlock('rocket', bag); }
    var de = S.dailyEnd || {};
    if ((de.bestStreak || 0) >= 7) unlock('daily_7', bag);
    saveStats();
    notifyAch(bag);
  }

  /* 跑得快结算记录（由 UI 在终局调用一次） */
  function recordPdkGame(G) {
    if (!G || G.phase !== 'over') return;
    if (!stats.byMode) stats.byMode = {};
    if (!stats.achievements) stats.achievements = {};
    if (!Array.isArray(stats.history)) stats.history = [];
    var bag = [];
    stats.pdkGames = (stats.pdkGames || 0) + 1;
    if (!stats.byMode.pdk) stats.byMode.pdk = { games: 0, wins: 0 };
    stats.byMode.pdk.games++;
    var win = G.winner === 0;
    if (win) {
      stats.pdkWins = (stats.pdkWins || 0) + 1;
      stats.byMode.pdk.wins++;
      stats.streak = (stats.streak || 0) + 1;
      stats.maxStreak = Math.max(stats.maxStreak || 0, stats.streak);
      unlock('first_win', bag);
      unlock('pdk_first', bag);
    } else stats.streak = 0;
    if (stats.pdkGames + stats.games >= 10) unlock('ten_games', bag);
    if (stats.pdkGames + stats.games >= 100) unlock('hundred_games', bag);
    if (G.match && G.match.on && G.match.over) {
      var sc = G.match.scores || [0, 0, 0];
      if (sc[0] >= sc[1] && sc[0] >= sc[2] && sc[0] > 0) { stats.pdkMatchWins = (stats.pdkMatchWins || 0) + 1; unlock('pdk_match', bag); }
    }
    if (Array.isArray(G.detail) && G.detail.length >= 2 && G.detail.every(function (d) { return d && d.allOut; })) unlock('pdk_allout', bag);
    stats.history.push({ t: Date.now(), mode: 'pdk', win: win, mult: G.mult || 1, delta: G.delta || 0 });
    if (stats.history.length > 60) stats.history = stats.history.slice(-60);
    saveStats();
    notifyAch(bag);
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
    if (typeof PdkOnline !== 'undefined' && PdkOnline.onBoot) {
      try { PdkOnline.onBoot(); } catch (e) {}
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  return {
    S: S, stats: stats, DEFAULTS: DEFAULTS, ACHIEVEMENTS: ACH_DEFS,
    achTitle: achTitle, modeKeyOf: modeKeyOf, winOf: winOf, multBucket: multBucket,
    saveSet: saveSet, saveStats: saveStats,
    persistGame: persistGame, clearGame: clearGame,
    recordGame: recordGame, recordPdkGame: recordPdkGame,
    clearStats: clearStats, resetSettings: resetSettings, load: load
  };
})();