/* ============ 德州扑克 · 应用壳（存储 / 路由 / 启动） ============ */
var App = (function () {
  'use strict';

  var SET_KEY = 'xy23poker.settings.v1';
  var STAT_KEY = 'xy23poker.stats.v1';

  var DEFAULTS = {
    mode: 'cash', players: 6, stack: 2000, buyin: 1000, sb: 10, bb: 20,
    levelHands: 10, difficulty: 'normal', aiSpeed: 'normal', aiBlunder: 0,
    sound: true, showEquity: true, peek: false, showLog: true, heroName: '你',
    variant: 'holdem', autoNext: true, customOn: false, theme: 'classic',
    probHoldem: Cards.PROBS.map(function (p) { return p.pct; }),
    probOmaha: Cards.PROBS_OMAHA.map(function (p) { return p.pct; })
  };
  var STAT_DEF = { hands: 0, wins: 0, tourneys: 0, titles: 0, profit: 0, bestPot: 0 };

  var S = {}, stats = {};

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function clamp(v, lo, hi, dflt) {
    v = Number(v);
    if (isNaN(v)) return dflt;
    return Math.max(lo, Math.min(hi, v));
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
    if (['holdem', 'omaha'].indexOf(S.variant) < 0) S.variant = DEFAULTS.variant;
    if (['classic', 'ocean', 'plum', 'sand'].indexOf(S.theme) < 0) S.theme = DEFAULTS.theme;
    S.autoNext = !!S.autoNext; S.customOn = !!S.customOn;
    ['probHoldem', 'probOmaha'].forEach(function (k) {
      var a = Array.isArray(S[k]) ? S[k] : null;
      var out = [];
      for (var i = 0; i < 10; i++) {
        var v = a && isFinite(Number(a[i])) ? Number(a[i]) : DEFAULTS[k][i];
        out[i] = Math.max(0, Math.min(80, v));
      }
      S[k] = out;
    });
    if (typeof S.heroName !== 'string' || !S.heroName.trim()) S.heroName = DEFAULTS.heroName;
    S.heroName = S.heroName.slice(0, 8);
  }

  function load() {
    /* 注意：S / stats 的引用在模块创建时就已导出给 UI，这里必须原地更新，不能重新赋值 */
    var s = clone(DEFAULTS);
    try { Object.assign(s, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) {}
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, s);
    sanitizeSettings();

    var st = clone(STAT_DEF);
    try { Object.assign(st, JSON.parse(localStorage.getItem(STAT_KEY) || '{}')); } catch (e) {}
    if (typeof st.hands !== 'number') st = clone(STAT_DEF);
    Object.keys(stats).forEach(function (k) { delete stats[k]; });
    Object.assign(stats, st);
  }

  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveStats() { try { localStorage.setItem(STAT_KEY, JSON.stringify(stats)); } catch (e) {} }

  /* 每手结束记一次（赢手 + 最大底池） */
  function onHandResult(G) {
    stats.hands++;
    var R = G && G.result;
    if (R) {
      var heroWon = R.pots.some(function (p) {
        return p.winners.some(function (w) { return w.id === 0; });
      });
      if (heroWon) {
        stats.wins++;
        if (R.pot > stats.bestPot) stats.bestPot = R.pot;
      }
    }
    saveStats();
  }

  /* 一局结束记盈亏 / 冠军 */
  function record(summary) {
    if (!summary) return;
    if (summary.mode === 'cash') {
      stats.profit += summary.profit || 0;
    } else {
      stats.tourneys++;
      if (summary.place === 1) stats.titles++;
      stats.profit += summary.net || 0;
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

  /* ---------------- 完整存档导出 / 导入 ---------------- */
  function winRate() { return stats.hands > 0 ? (stats.wins / stats.hands * 100) : 0; }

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
      app: 'xy23poker', format: 1, version: 'V0.2.10',
      exportedAt: new Date().toISOString(),
      summary: {
        hands: stats.hands, wins: stats.wins,
        winRate: Number(winRate().toFixed(2)),
        tourneys: stats.tourneys, titles: stats.titles,
        profit: stats.profit, bestPot: stats.bestPot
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
    S: S, stats: stats, DEFAULTS: DEFAULTS,
    saveSet: saveSet, saveStats: saveStats,
    onHandResult: onHandResult, record: record,
    clearStats: clearStats, resetSettings: resetSettings, load: load,
    winRate: winRate, exportSave: exportSave, importSave: importSave
  };
})();
