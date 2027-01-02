/* ============ 德州扑克 · 应用壳（存储 / 路由 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23poker.settings.v1';
  var STAT_KEY = 'xy23poker.stats.v1';
  var HIST_KEY = 'xy23poker.history.v1';
  var ACH_KEY = 'xy23poker.ach.v1';
  var DAILY_KEY = 'xy23poker.daily.v1';

  var VERSION = 'V0.3.4.4';
  var THEME_IDS = ['classic', 'ocean', 'plum', 'sand', 'celadon', 'moss', 'clay', 'slate'];
  var VARIANTS = ['holdem', 'omaha', 'omaha5', 'shortdeck', 'six', 'pineapple'];
  var HISTORY_MAX = 30;

  var DEFAULTS = {
    mode: 'cash', players: 6, stack: 2000, buyin: 1000, sb: 10, bb: 20,
    levelHands: 10, difficulty: 'normal', aiSpeed: 'normal', aiBlunder: 0,
    sound: true, showEquity: true, peek: false, showLog: true, heroName: '你',
    variant: 'holdem', autoNext: true, customOn: false, theme: 'classic',
    showHud: true, customStruct: false, structName: 'standard',
    structure: Engine.structPreset('standard'),
    probHoldem: Cards.PROBS.map(function (p) { return p.pct; }),
    probOmaha: Cards.PROBS_OMAHA.map(function (p) { return p.pct; }),
    probOmaha5: Cards.PROBS_OMAHA5.map(function (p) { return p.pct; }),
    /* V0.2.16.2 新赛制 / 新赛规 / 新赛场（默认关闭，保持原玩法） */
    bombPot: false, bombEvery: 5, bombBB: 2,
    sideStraddle: false, side72: false, side72BB: 2, sideWinButton: false, sideStandUp: false,
    runTwice: false, capBB: 0, shortTrack: false,
    jackpot: false
  };

  /* 战绩 + 进阶数据 */
  function blankMode() { return { cash: { hands: 0, wins: 0 }, tour: { hands: 0, wins: 0 }, sng: { hands: 0, wins: 0 } }; }
  function blankVariant() { return { holdem: { hands: 0, wins: 0 }, omaha: { hands: 0, wins: 0 }, omaha5: { hands: 0, wins: 0 }, shortdeck: { hands: 0, wins: 0 }, six: { hands: 0, wins: 0 }, pineapple: { hands: 0, wins: 0 } }; }
  function statDef() {
    return {
      hands: 0, wins: 0, tourneys: 0, titles: 0, profit: 0, bestPot: 0,
      vpip: 0, pfr: 0, afAgg: 0, afCall: 0, sawFlop: 0, wtsd: 0,
      bbWon: 0, streak: 0, bestStreak: 0, cashes: 0, bigPots: 0,
      multiPots: 0, allinWins: 0, royal: 0, jackpot: 0,
      byMode: blankMode(), byVariant: blankVariant(), recent: []
    };
  }

  /* 成就定义（id / 图标键名 / 名称 / 说明；图标由界面层渲染为 1.5px 线性图标） */
  var ACH_DEFS = [
    { id: 'first_win', icon: 'flag', name: '首胜', desc: '赢下第一手牌' },
    { id: 'streak3', icon: 'flame', name: '三连胜', desc: '连续赢下 3 手牌' },
    { id: 'royal', icon: 'crown', name: '皇家同花顺', desc: '用皇家同花顺赢下底池' },
    { id: 'sf', icon: 'sparkle', name: '同花顺', desc: '用同花顺赢下底池' },
    { id: 'quads', icon: 'diamond', name: '四条', desc: '用四条赢下底池' },
    { id: 'multi', icon: 'layers', name: '多池通吃', desc: '同一手赢下 2 个及以上底池（含边池）' },
    { id: 'allin', icon: 'bolt', name: '全下制胜', desc: '全下后赢下底池' },
    { id: 'bigpot', icon: 'coins', name: '巨池', desc: '单手底池 ≥ 20 倍大盲' },
    { id: 'double', icon: 'trend', name: '翻倍离场', desc: '现金桌离场筹码 ≥ 起始的 2 倍' },
    { id: 'itm', icon: 'medal', name: '进圈', desc: '锦标赛 / Sit & Go 进入前三名' },
    { id: 'champ', icon: 'trophy', name: '夺冠', desc: '赢得一次锦标赛 / Sit & Go 冠军' },
    { id: 'hands100', icon: 'target', name: '百手牌', desc: '累计打满 100 手' },
    { id: 'fourstyle', icon: 'compass', name: '全能选手', desc: '德州、奥马哈、5 张奥马哈各打至少 1 手' }
  ];

  var S = {}, stats = {}, history = [], ach = { got: {} }, daily = null;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function clamp(v, lo, hi, dflt) {
    v = Number(v);
    if (isNaN(v)) return dflt;
    return Math.max(lo, Math.min(hi, v));
  }

  function sanitizeProb(arr, base) {
    var out = [];
    for (var i = 0; i < 10; i++) {
      var v = arr && arr[i] !== undefined && arr[i] !== '' && isFinite(Number(arr[i])) ? Number(arr[i]) : base[i].pct;
      out[i] = Math.max(0, Math.min(80, v));
    }
    return out;
  }

  function sanitizeSettings() {
    if (['cash', 'tour', 'sng'].indexOf(S.mode) < 0) S.mode = DEFAULTS.mode;
    S.players = Math.round(clamp(S.players, 2, 9, DEFAULTS.players));
    S.stack = Math.round(clamp(S.stack, 100, 1000000, DEFAULTS.stack));
    S.buyin = Math.round(clamp(S.buyin, 100, 1000000, DEFAULTS.buyin));
    S.sb = Math.round(clamp(S.sb, 1, 100000, DEFAULTS.sb));
    S.bb = Math.round(clamp(S.bb, 1, 200000, DEFAULTS.bb));
    if (S.bb < S.sb) S.bb = S.sb;
    if ([5, 6, 8, 10, 15, 20].indexOf(Number(S.levelHands)) < 0) S.levelHands = DEFAULTS.levelHands;
    else S.levelHands = Number(S.levelHands);
    if (['easy', 'normal', 'hard'].indexOf(S.difficulty) < 0) S.difficulty = DEFAULTS.difficulty;
    if (['fast', 'normal', 'slow'].indexOf(S.aiSpeed) < 0) S.aiSpeed = DEFAULTS.aiSpeed;
    S.aiBlunder = Math.round(clamp(S.aiBlunder, 0, 50, DEFAULTS.aiBlunder));
    S.sound = !!S.sound; S.showEquity = !!S.showEquity;
    S.peek = !!S.peek; S.showLog = !!S.showLog;
    S.showHud = S.showHud === undefined ? DEFAULTS.showHud : !!S.showHud;
    S.customStruct = !!S.customStruct;
    if (['standard', 'turbo', 'slow', 'custom'].indexOf(S.structName) < 0) S.structName = DEFAULTS.structName;
    var st = Engine.normStructure(S.structure);
    S.structure = st || Engine.structPreset('standard');
    if (VARIANTS.indexOf(S.variant) < 0) S.variant = DEFAULTS.variant;
    if ([3, 5, 10].indexOf(Number(S.bombEvery)) < 0) S.bombEvery = DEFAULTS.bombEvery; else S.bombEvery = Number(S.bombEvery);
    if ([1, 2, 3, 5].indexOf(Number(S.bombBB)) < 0) S.bombBB = DEFAULTS.bombBB; else S.bombBB = Number(S.bombBB);
    if ([1, 2, 3, 5].indexOf(Number(S.side72BB)) < 0) S.side72BB = DEFAULTS.side72BB; else S.side72BB = Number(S.side72BB);
    if ([0, 30, 50, 100].indexOf(Number(S.capBB)) < 0) S.capBB = DEFAULTS.capBB; else S.capBB = Number(S.capBB);
    S.bombPot = !!S.bombPot; S.sideStraddle = !!S.sideStraddle; S.side72 = !!S.side72;
    S.sideWinButton = !!S.sideWinButton; S.sideStandUp = !!S.sideStandUp;
    S.runTwice = !!S.runTwice; S.shortTrack = !!S.shortTrack;
    S.jackpot = !!S.jackpot;
    if (THEME_IDS.indexOf(S.theme) < 0) S.theme = DEFAULTS.theme;
    S.autoNext = !!S.autoNext; S.customOn = !!S.customOn;
    S.probHoldem = sanitizeProb(S.probHoldem, Cards.PROBS);
    S.probOmaha = sanitizeProb(S.probOmaha, Cards.PROBS_OMAHA);
    S.probOmaha5 = sanitizeProb(S.probOmaha5, Cards.PROBS_OMAHA5);
    if (typeof S.heroName !== 'string' || !S.heroName.trim()) S.heroName = DEFAULTS.heroName;
    S.heroName = S.heroName.slice(0, 8);
  }

  function normalizeStats(st) {
    var def = statDef();
    var out = clone(def);
    if (!st || typeof st !== 'object') return out;
    Object.keys(def).forEach(function (k) {
      if (k === 'byMode' || k === 'byVariant' || k === 'recent') return;
      out[k] = typeof st[k] === 'number' && isFinite(st[k]) ? st[k] : def[k];
    });
    ['cash', 'tour', 'sng'].forEach(function (m) {
      var src = st.byMode && st.byMode[m];
      if (src) { out.byMode[m].hands = Number(src.hands) || 0; out.byMode[m].wins = Number(src.wins) || 0; }
    });
    ['holdem', 'omaha', 'omaha5', 'shortdeck', 'six', 'pineapple'].forEach(function (v) {
      var src = st.byVariant && st.byVariant[v];
      if (src) { out.byVariant[v].hands = Number(src.hands) || 0; out.byVariant[v].wins = Number(src.wins) || 0; }
    });
    if (Array.isArray(st.recent)) {
      out.recent = st.recent.slice(-40).map(function (x) { return Number(x) || 0; });
    }
    return out;
  }

  function normalizeHistory(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.filter(function (h) { return h && h.result; }).slice(0, HISTORY_MAX);
  }
  function normalizeAch(a) {
    var out = { got: {} };
    if (a && a.got && typeof a.got === 'object') {
      ACH_DEFS.forEach(function (d) { if (a.got[d.id]) out.got[d.id] = String(a.got[d.id]); });
    }
    return out;
  }

  /* ---------------- 每日挑战 ---------------- */
  function blankDaily() {
    return { date: '', best: null, plays: 0, passed: false, streak: 0, bestStreak: 0, lastPass: '' };
  }
  function normalizeDaily(d) {
    var out = blankDaily();
    if (!d || typeof d !== 'object') return out;
    out.date = typeof d.date === 'string' ? d.date : '';
    out.best = (typeof d.best === 'number' && isFinite(d.best)) ? d.best : null;
    out.plays = Math.max(0, Math.round(Number(d.plays) || 0));
    out.passed = !!d.passed;
    out.streak = Math.max(0, Math.round(Number(d.streak) || 0));
    out.bestStreak = Math.max(0, Math.round(Number(d.bestStreak) || 0));
    out.lastPass = typeof d.lastPass === 'string' ? d.lastPass : '';
    return out;
  }
  function dateKeyOf(d) {
    d = d || new Date();
    function p(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function prevDateKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
    if (!m) return '';
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    d.setDate(d.getDate() - 1);
    return dateKeyOf(d);
  }
  function hashStr(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function seededRng(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /* 同一日期固定发牌：3 人手牌各 2 张 + 5 张公共牌，日期不同则不同 */
  function dailyDeal(key) {
    var rng = seededRng(hashStr('xy23poker-daily-' + key));
    var deck = Cards.freshDeck(false);
    for (var i = deck.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = deck[i]; deck[i] = deck[j]; deck[j] = t;
    }
    return {
      holes: [deck.slice(0, 2), deck.slice(2, 4), deck.slice(4, 6)],
      board: deck.slice(6, 11)
    };
  }
  function dailyStatus() {
    if (!daily) daily = blankDaily();
    var today = dateKeyOf(new Date());
    var same = daily.date === today;
    var yest = prevDateKey(today);
    var aliveStreak = (daily.lastPass === today || daily.lastPass === yest) ? (daily.streak || 0) : 0;
    return {
      date: today, best: same ? daily.best : null, plays: same ? daily.plays : 0,
      passed: same ? daily.passed : false, streak: aliveStreak,
      bestStreak: daily.bestStreak || 0, lastPass: daily.lastPass || ''
    };
  }
  function recordDaily(date, delta) {
    if (!daily) daily = blankDaily();
    date = date || dateKeyOf(new Date());
    delta = Math.round(Number(delta) || 0);
    if (daily.date !== date) { daily.date = date; daily.best = null; daily.plays = 0; daily.passed = false; }
    daily.plays = (daily.plays || 0) + 1;
    if (daily.best === null || daily.best === undefined || delta > daily.best) daily.best = delta;
    var passedNow = false;
    if (delta > 0 && !daily.passed) {
      daily.passed = true;
      passedNow = true;
      daily.streak = (daily.lastPass === prevDateKey(date)) ? ((daily.streak || 0) + 1) : 1;
      if (daily.streak > (daily.bestStreak || 0)) daily.bestStreak = daily.streak;
      daily.lastPass = date;
    }
    saveDaily();
    return { status: dailyStatus(), passedNow: passedNow, delta: delta };
  }

  function load() {
    /* 注意：S / stats / history / ach 的引用在模块创建时就已导出给 UI，这里必须原地更新，不能重新赋值 */
    var s = clone(DEFAULTS);
    try { Object.assign(s, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) {}
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, s);
    sanitizeSettings();

    var st = null;
    try { st = JSON.parse(localStorage.getItem(STAT_KEY) || 'null'); } catch (e) {}
    var nst = normalizeStats(st);
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, nst);

    var hist = [];
    try { hist = JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); } catch (e) {}
    var nh = normalizeHistory(hist);
    history.length = 0;
    nh.forEach(function (h) { history.push(h); });

    var a = null;
    try { a = JSON.parse(localStorage.getItem(ACH_KEY) || 'null'); } catch (e) {}
    var na = normalizeAch(a);
    ach.got = na.got;

    var dly = null;
    try { dly = JSON.parse(localStorage.getItem(DAILY_KEY) || 'null'); } catch (e) {}
    daily = normalizeDaily(dly);
  }

  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveStats() { try { localStorage.setItem(STAT_KEY, JSON.stringify(stats)); } catch (e) {} }
  function saveHist() { try { localStorage.setItem(HIST_KEY, JSON.stringify(history)); } catch (e) {} }
  function saveAch() { try { localStorage.setItem(ACH_KEY, JSON.stringify(ach)); } catch (e) {} }
  function saveDaily() { try { localStorage.setItem(DAILY_KEY, JSON.stringify(daily)); } catch (e) {} }

  /* 成就解锁：返回本次新解锁的定义列表 */
  function unlockAll(ids) {
    var got = [];
    var changed = false;
    (ids || []).forEach(function (id) {
      if (ach.got[id]) return;
      var def = null;
      for (var i = 0; i < ACH_DEFS.length; i++) if (ACH_DEFS[i].id === id) { def = ACH_DEFS[i]; break; }
      if (!def) return;
      ach.got[id] = new Date().toISOString();
      got.push(def);
      changed = true;
    });
    if (changed) saveAch();
    return got;
  }

  function stampOf(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 10);
    function p(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function achCount() {
    var n = 0;
    ACH_DEFS.forEach(function (d) { if (ach.got[d.id]) n++; });
    return n;
  }

  /* 每手结束记一次（手数 + 赢手 + 进阶数据 + 牌局历史 + 成就） */
  function onHandResult(G) {
    stats.hands++;
    var R = G && G.result;
    var heroWon = false;
    if (R) {
      heroWon = R.pots.some(function (p) {
        return p.winners.some(function (w) { return w.id === 0; });
      });
    }
    if (heroWon) {
      stats.wins++;
      if (R && R.pot > stats.bestPot) stats.bestPot = R.pot;
    }

    if (R) {
      var tl = (R.replay && R.replay.timeline) || [];
      var vpip = false, pfr = false, sawFlop = true;
      for (var i = 0; i < tl.length; i++) {
        var a = tl[i];
        if (!a || a.pid !== 0 || a.blind || !a.kind) continue;
        if (a.street === 'preflop') {
          if (a.kind === 'call' || a.kind === 'raise') vpip = true;
          if (a.kind === 'raise') pfr = true;
          if (a.kind === 'fold') sawFlop = false;
        } else {
          if (a.kind === 'raise') stats.afAgg++;
          else if (a.kind === 'call') stats.afCall++;
        }
      }
      if (vpip) stats.vpip++;
      if (pfr) stats.pfr++;
      if (sawFlop) stats.sawFlop++;
      if (R.showdown && R.replay && R.replay.holes) {
        var hh = null;
        R.replay.holes.forEach(function (h) { if (h.pid === 0) hh = h; });
        if (hh && !hh.folded) stats.wtsd++;
      }
      var d = Number(R.heroDelta) || 0;
      stats.bbWon += G.bb ? d / G.bb : 0;
      stats.recent.push(d);
      if (stats.recent.length > 40) stats.recent.splice(0, stats.recent.length - 40);
      stats.streak = heroWon ? stats.streak + 1 : 0;
      if (stats.streak > stats.bestStreak) stats.bestStreak = stats.streak;
      var m = G.mode && stats.byMode[G.mode] ? G.mode : null;
      if (m) { stats.byMode[m].hands++; if (heroWon) stats.byMode[m].wins++; }
      var vk = G.variant === 'omaha' ? 'omaha' : G.variant === 'omaha5' ? 'omaha5' : G.variant === 'shortdeck' ? 'shortdeck' : G.variant === 'six' ? 'six' : G.variant === 'pineapple' ? 'pineapple' : 'holdem';
      if (stats.byVariant[vk]) { stats.byVariant[vk].hands++; if (heroWon) stats.byVariant[vk].wins++; }
      if (R.jackpot) stats.jackpot = Math.max(0, Math.round(Number(R.jackpot.poolAfter) || 0));
      if (R.pot >= 20 * G.bb) stats.bigPots++;
      if (R.heroWonPots >= 2) stats.multiPots++;
      if (heroWon && R.heroAllIn) stats.allinWins++;
      if (heroWon && (G.variant === 'six' ? (R.heroCat === 17 || R.heroCat === 15) : R.heroCat === 9)) stats.royal++;
    }
    saveStats();

    /* 牌局历史 */
    if (R) {
      var heroH = null;
      (R.replay && R.replay.holes || []).forEach(function (h) { if (h.pid === 0) heroH = h; });
      history.unshift({
        at: Date.now(), mode: G.mode, variant: G.variant, handNo: R.handNo,
        sb: R.sb, bb: R.bb, pot: R.pot, heroDelta: Number(R.heroDelta) || 0,
        heroHole: heroH && heroH.hole ? heroH.hole.slice() : [],
        board: (R.board || []).slice(),
        heroWon: heroWon, heroCat: R.heroCat === undefined ? null : R.heroCat,
        result: clone(R)
      });
      if (history.length > HISTORY_MAX) history.length = HISTORY_MAX;
      saveHist();
    }

    /* 成就判定 */
    var got = [];
    if (stats.wins >= 1) got.push('first_win');
    if (stats.bestStreak >= 3) got.push('streak3');
    if (R) {
      var heroWonWith = function (cat) {
        return R.pots.some(function (p) {
          return p.winners.some(function (w) { return w.id === 0 && w.cat === cat; });
        });
      };
      if (G.variant === 'six'
        ? (heroWonWith(17) || heroWonWith(15)) : heroWonWith(9)) got.push('royal');
      if (G.variant === 'six'
        ? (heroWonWith(17) || heroWonWith(16) || heroWonWith(15) || heroWonWith(14)) : heroWonWith(8)) got.push('sf');
      if (G.variant === 'six'
        ? (heroWonWith(13) || heroWonWith(11)) : heroWonWith(7)) got.push('quads');
      if (R.heroWonPots >= 2) got.push('multi');
      if (heroWon && R.heroAllIn) got.push('allin');
      if (R.pot >= 20 * G.bb) got.push('bigpot');
    }
    if (stats.hands >= 100) got.push('hands100');
    if (stats.byVariant.holdem.hands >= 1 && stats.byVariant.omaha.hands >= 1 && stats.byVariant.omaha5.hands >= 1) got.push('fourstyle');
    return unlockAll(got);
  }

  /* 一局结束记盈亏 / 冠军；返回新解锁成就 */
  function record(summary) {
    if (!summary) return [];
    var got = [];
    if (summary.mode === 'cash') {
      stats.profit += summary.profit || 0;
      if (summary.stack > 0 && summary.chips >= summary.stack * 2) got.push('double');
    } else {
      stats.tourneys++;
      if (summary.place === 1) { stats.titles++; got.push('champ'); }
      if (summary.place <= 3) { stats.cashes++; got.push('itm'); }
      stats.profit += summary.net || 0;
    }
    saveStats();
    return unlockAll(got);
  }

  function clearHistory() {
    history.length = 0;
    saveHist();
  }
  /* 只清空成就（保留战绩） */
  function clearAch() {
    ach.got = {};
    saveAch();
  }
  function clearStats() {
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, statDef());
    saveStats();
    clearHistory();
    clearAch();
    daily = blankDaily();
    saveDaily();
  }
  function resetSettings() {
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, clone(DEFAULTS));
    saveSet();
  }

  /* ---------------- 完整存档导出 / 导入 ---------------- */
  function winRate() { return stats.hands > 0 ? (stats.wins / stats.hands * 100) : 0; }
  function vpipPct() { return stats.hands > 0 ? (stats.vpip / stats.hands * 100) : 0; }
  function pfrPct() { return stats.hands > 0 ? (stats.pfr / stats.hands * 100) : 0; }
  function afVal() { return stats.afCall > 0 ? stats.afAgg / stats.afCall : (stats.afAgg > 0 ? Infinity : 0); }
  function wtsdPct() { return stats.sawFlop > 0 ? (stats.wtsd / stats.sawFlop * 100) : 0; }
  function bb100() { return stats.hands > 0 ? stats.bbWon / stats.hands * 100 : 0; }

  function exportSave() {
    var data = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('xy23poker.') === 0) {
          try { data[k] = JSON.parse(localStorage.getItem(k)); }
          catch (e2) { data[k] = localStorage.getItem(k); }
        }
      }
    } catch (e) {}
    data[SET_KEY] = clone(S);
    data[STAT_KEY] = clone(stats);
    return JSON.stringify({
      app: 'xy23poker', format: 1, version: VERSION,
      exportedAt: new Date().toISOString(),
      summary: {
        hands: stats.hands, wins: stats.wins,
        winRate: Number(winRate().toFixed(2)),
        tourneys: stats.tourneys, titles: stats.titles,
        profit: stats.profit, bestPot: stats.bestPot,
        achievements: achCount() + '/' + ACH_DEFS.length
      },
      data: data
    }, null, 2);
  }

  function importSave(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return { ok: false, err: '存档内容为空' };
    var obj;
    try { obj = JSON.parse(raw); } catch (e) { return { ok: false, err: '不是有效的 JSON 格式' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, err: '存档格式无效' };
    var items = [];
    if (obj.app === 'xy23poker' && obj.data && typeof obj.data === 'object') {
      Object.keys(obj.data).forEach(function (k) {
        if (k.indexOf('xy23poker.') === 0) items.push([k, obj.data[k]]);
      });
      if (!items.length) return { ok: false, err: '存档中没有本游戏数据' };
    } else if (obj.hands !== undefined || obj.wins !== undefined || obj.profit !== undefined) {
      /* 兼容旧版「导出战绩（复制）」的纯战绩 JSON */
      items.push([STAT_KEY, obj]);
    } else {
      return { ok: false, err: '不是德州扑克存档文件' };
    }
    try {
      items.forEach(function (kv) {
        localStorage.setItem(kv[0], typeof kv[1] === 'string' ? kv[1] : JSON.stringify(kv[1]));
      });
    } catch (e) { return { ok: false, err: '写入本机存储失败：' + e.message }; }
    load();
    return { ok: true, count: items.length };
  }

  function onHashChange() { UI.render(); }

  function boot() {
    load();
    Engine.setHandler(UI.onEngineEvent);
    UI.bind();
    window.addEventListener('hashchange', onHashChange);
    UI.render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  return {
    S: S, stats: stats, history: history, ach: ach, ACH_DEFS: ACH_DEFS, VERSION: VERSION,
    DEFAULTS: DEFAULTS, THEME_IDS: THEME_IDS,
    saveSet: saveSet, saveStats: saveStats, onHandResult: onHandResult, record: record,
    clearStats: clearStats, clearHistory: clearHistory, clearAch: clearAch,
    resetSettings: resetSettings, load: load,
    winRate: winRate, vpipPct: vpipPct, pfrPct: pfrPct, afVal: afVal, wtsdPct: wtsdPct, bb100: bb100,
    achCount: achCount, stampOf: stampOf, unlockAll: unlockAll,
    dailyStatus: dailyStatus, dailyDeal: dailyDeal, recordDaily: recordDaily, dateKeyOf: dateKeyOf,
    exportSave: exportSave, importSave: importSave
  };
})();
