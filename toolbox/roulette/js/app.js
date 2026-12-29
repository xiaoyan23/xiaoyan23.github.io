/* ============ 轮盘 · 应用壳（选项分组 / 权重 / 设置 / 抽取记录 存储） ============ */
var App = (function () {
  'use strict';

  var KEY = 'xy23roulette.v1';
  var DEFAULT_ITEMS = ['火锅', '烧烤', '日料', '麻辣烫', '汉堡', '披萨', '炒饭', '面条'];
  var ITEM_MIN = 2, ITEM_MAX = 40, TEXT_MAX = 24;
  var W_MIN = 1, W_MAX = 5;
  var PRESET_MAX = 12, NAME_MAX = 16, DEFAULT_PRESET_NAME = '默认分组';

  var DEFAULTS = {
    theme: 'amber',        /* 界面配色：amber | celadon | moss | clay | mauve | slate */
    wheelSize: 100,        /* 轮盘大小：占舞台宽度百分比 55–100 */
    pointers: 1,           /* 指针数：1–6（均匀分布在圆周上；默认 1 = 正上；2 = 正上 + 正下） */
    palette: 'vivid',      /* 轮盘配色：vivid | cool | warm | morandi | neon | mono */
    labelSize: 'mid',      /* 标签字号：small | mid | large */
    spinSpeed: 'normal',   /* 旋转时长：fast | normal | slow */
    drawLimit: 0,          /* 抽取数量上限：0 = 抽完为止；N = 累计抽满 N 项后本轮结束 */
    sound: true,
    vibrate: true          /* 抽中振动（手机 / APK 支持时） */
  };

  var S = {}, items = [], rounds = [], seq = 1;
  /* 选项分组（场景库）：每个分组自带一份选项与抽取记录；items / rounds 始终是「当前分组」的实时数据 */
  var presets = [], activeId = '';

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function nowId() { seq++; return 'i' + Date.now().toString(36) + seq.toString(36); }
  function newPresetId() { seq++; return 'p' + Date.now().toString(36) + seq.toString(36); }
  function cleanText(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX); }
  function cleanName(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX); }
  function normW(w) { w = Math.round(Number(w)); if (isNaN(w)) w = W_MIN; return Math.max(W_MIN, Math.min(W_MAX, w)); }

  function sanitizeSettings() {
    if (['amber', 'celadon', 'moss', 'clay', 'mauve', 'slate'].indexOf(S.theme) < 0) S.theme = DEFAULTS.theme;
    if (['vivid', 'cool', 'warm', 'morandi', 'neon', 'mono'].indexOf(S.palette) < 0) S.palette = DEFAULTS.palette;
    if (['small', 'mid', 'large'].indexOf(S.labelSize) < 0) S.labelSize = DEFAULTS.labelSize;
    if (['fast', 'normal', 'slow'].indexOf(S.spinSpeed) < 0) S.spinSpeed = DEFAULTS.spinSpeed;
    S.wheelSize = Math.round(Number(S.wheelSize));
    if (isNaN(S.wheelSize) || S.wheelSize < 55 || S.wheelSize > 100) S.wheelSize = DEFAULTS.wheelSize;
    S.pointers = Math.round(Number(S.pointers));
    if (isNaN(S.pointers) || S.pointers < 1 || S.pointers > 6) S.pointers = DEFAULTS.pointers;
    S.drawLimit = Math.round(Number(S.drawLimit));
    if (isNaN(S.drawLimit) || S.drawLimit < 0) S.drawLimit = DEFAULTS.drawLimit;
    S.sound = !!S.sound;
    if (S.vibrate === undefined) S.vibrate = DEFAULTS.vibrate;
    S.vibrate = !!S.vibrate;
  }

  function defaultItems() {
    return DEFAULT_ITEMS.map(function (t) { return { id: nowId(), text: t, w: W_MIN, picked: false }; });
  }
  function defaultPreset(name) {
    return { id: newPresetId(), name: name || DEFAULT_PRESET_NAME, items: defaultItems(), rounds: [] };
  }

  /* 清洗一组选项：只留合法文本，权重夹到 1–5 */
  function normalizeItems(raw) {
    var out = [];
    (Array.isArray(raw) ? raw : []).slice(0, ITEM_MAX).forEach(function (it) {
      if (!it) return;
      var t = cleanText(it.text);
      if (!t) return;
      out.push({ id: String(it.id || nowId()), text: t, w: normW(it.w), picked: !!it.picked });
    });
    return out;
  }
  /* 清洗抽取记录：去掉指向不存在选项的 id；有记录但没标灰的以记录为准补齐，反之补成单轮记录 */
  function normalizeRounds(rawRounds, its) {
    var out = [], byId = {};
    its.forEach(function (it) { byId[it.id] = it; });
    (Array.isArray(rawRounds) ? rawRounds : []).forEach(function (rd) {
      if (!Array.isArray(rd)) return;
      var ids = rd.filter(function (id) { return !!byId[id]; });
      if (ids.length) out.push(ids);
    });
    var seen = {};
    out.forEach(function (rd) { rd.forEach(function (id) { seen[id] = 1; }); });
    its.forEach(function (it) {
      if (seen[it.id]) it.picked = true;
      else if (it.picked) out.push([it.id]);
    });
    return out;
  }

  function findPreset(id) {
    for (var i = 0; i < presets.length; i++) if (presets[i].id === id) return presets[i];
    return null;
  }
  function activePreset() { return findPreset(activeId); }
  /* 把当前实时数据写回当前分组条目 */
  function syncActive() {
    var p = findPreset(activeId);
    if (!p) return;
    p.items = clone(items);
    p.rounds = clone(rounds);
  }
  /* 把某个分组载入实时数据（items / rounds 保持同一数组对象，只改内容） */
  function applyPreset(p) {
    activeId = p.id;
    var its = normalizeItems(p.items);
    items.length = 0;
    its.forEach(function (it) { items.push(it); });
    var rds = normalizeRounds(p.rounds, items);
    rounds.length = 0;
    rds.forEach(function (rd) { rounds.push(rd); });
    p.items = clone(items);
    p.rounds = clone(rounds);
    if (S.drawLimit > items.length) S.drawLimit = items.length;
  }

  function load() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }

    var s = clone(DEFAULTS);
    if (saved && saved.S && typeof saved.S === 'object') Object.assign(s, saved.S);
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, s);
    sanitizeSettings();

    presets.length = 0;
    if (saved && Array.isArray(saved.presets) && saved.presets.length) {
      saved.presets.slice(0, PRESET_MAX).forEach(function (p) {
        if (!p) return;
        var name = cleanName(p.name) || ('分组' + (presets.length + 1));
        presets.push({ id: String(p.id || newPresetId()), name: name, items: normalizeItems(p.items), rounds: Array.isArray(p.rounds) ? p.rounds : [] });
      });
    } else if (saved && Array.isArray(saved.items) && saved.items.length) {
      /* 旧版（V0.1.6 及以前）存档迁移：整份选项与记录放进「默认分组」 */
      presets.push({ id: newPresetId(), name: DEFAULT_PRESET_NAME, items: normalizeItems(saved.items), rounds: Array.isArray(saved.rounds) ? saved.rounds : [] });
    }
    if (!presets.length) presets.push(defaultPreset(DEFAULT_PRESET_NAME));
    var act = (saved && saved.activeId) ? findPreset(String(saved.activeId)) : null;
    applyPreset(act || presets[0]);
  }

  function save() {
    syncActive();
    try {
      localStorage.setItem(KEY, JSON.stringify({ v: 2, S: S, presets: presets, activeId: activeId }));
    } catch (e) {}
  }
  function saveSet() { save(); }

  /* ---------------- 选项分组（场景库） ---------------- */
  function switchPreset(id) {
    if (!id || id === activeId) return false;
    var p = findPreset(id);
    if (!p) return false;
    syncActive();
    applyPreset(p);
    save();
    return true;
  }
  /* 以当前选项为底新建分组并切过去；返回 'ok' | 'empty' | 'full' */
  function addPreset(name, copyCurrent) {
    name = cleanName(name);
    if (!name) return 'empty';
    if (presets.length >= PRESET_MAX) return 'full';
    syncActive();
    var its;
    if (copyCurrent === false) its = defaultItems();
    else its = items.map(function (it) { return { id: nowId(), text: it.text, w: normW(it.w), picked: false }; });
    if (S.drawLimit > its.length) S.drawLimit = its.length;
    var p = { id: newPresetId(), name: name, items: its, rounds: [] };
    presets.push(p);
    applyPreset(p);
    save();
    return 'ok';
  }
  function renamePreset(id, name) {
    name = cleanName(name);
    if (!name) return 'empty';
    var p = findPreset(id || activeId);
    if (!p) return 'missing';
    p.name = name;
    save();
    return 'ok';
  }
  /* 删除分组；返回 'ok' | 'min' | 'missing'。删的是当前分组时自动切到剩下的第一组 */
  function deletePreset(id) {
    if (presets.length <= 1) return 'min';
    var idx = -1;
    for (var i = 0; i < presets.length; i++) if (presets[i].id === (id || activeId)) { idx = i; break; }
    if (idx < 0) return 'missing';
    syncActive();
    var wasActive = presets[idx].id === activeId;
    presets.splice(idx, 1);
    if (wasActive) applyPreset(presets[0]);
    save();
    return 'ok';
  }

  /* ---------------- 选项 ---------------- */
  function addItem(text) {
    var t = cleanText(text);
    if (!t) return 'empty';
    if (items.length >= ITEM_MAX) return 'full';
    items.push({ id: nowId(), text: t, w: W_MIN, picked: false });
    save();
    return 'ok';
  }
  /* 一键全部导入：每行文字各作为一个选项，追加到现有选项后面（空行跳过，超过上限的丢弃）
     返回 { added, blank, overflow, valid } */
  function addItems(lines) {
    var res = { added: 0, blank: 0, overflow: 0, valid: 0 };
    (lines || []).forEach(function (raw) {
      var t = cleanText(raw);
      if (!t) { res.blank++; return; }
      res.valid++;
      if (items.length >= ITEM_MAX) { res.overflow++; return; }
      items.push({ id: nowId(), text: t, w: W_MIN, picked: false });
      res.added++;
    });
    if (res.added) save();
    return res;
  }
  function removeItem(id) {
    if (items.length <= ITEM_MIN) return 'min';
    var idx = -1;
    for (var i = 0; i < items.length; i++) if (items[i].id === id) { idx = i; break; }
    if (idx < 0) return 'missing';
    items.splice(idx, 1);
    /* 同时从抽取记录里移除该项 */
    rounds.forEach(function (rd) {
      for (var k = rd.length - 1; k >= 0; k--) if (rd[k] === id) rd.splice(k, 1);
    });
    for (var r = rounds.length - 1; r >= 0; r--) if (!rounds[r].length) rounds.splice(r, 1);
    if (S.drawLimit > items.length) S.drawLimit = items.length;
    save();
    return 'ok';
  }
  /* 切换某个选项的权重：1 → 2 → 3 → 4 → 5 → 1（扇区随权重变宽） */
  function cycleWeight(id) {
    var it = findItem(id);
    if (!it) return null;
    it.w = it.w >= W_MAX ? W_MIN : normW((it.w || W_MIN) + 1);
    save();
    return it.w;
  }
  function hasWeights() {
    for (var i = 0; i < items.length; i++) if ((items[i].w || 1) > 1) return true;
    return false;
  }
  function bulkSet(list) {
    var arr = [];
    (list || []).forEach(function (x) {
      var t = cleanText(x);
      if (t && arr.length < ITEM_MAX) arr.push({ id: nowId(), text: t, w: W_MIN, picked: false });
    });
    if (arr.length < ITEM_MIN) return null;
    items.length = 0;
    arr.forEach(function (it) { items.push(it); });
    rounds.length = 0;
    if (S.drawLimit > items.length) S.drawLimit = items.length;
    save();
    return arr.length;
  }
  function shuffle() {
    for (var i = items.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = items[i]; items[i] = items[j]; items[j] = t;
    }
    save();
  }
  function clearItems() {
    items.length = 0;
    rounds.length = 0;
    save();
  }
  function resetItems() {
    items.length = 0;
    defaultItems().forEach(function (it) { items.push(it); });
    rounds.length = 0;
    if (S.drawLimit > items.length) S.drawLimit = items.length;
    save();
  }

  /* ---------------- 抽取 ---------------- */
  function pickedCount() {
    var c = 0;
    for (var i = 0; i < items.length; i++) if (items[i].picked) c++;
    return c;
  }
  function effectiveLimit() {
    var n = items.length;
    if (S.drawLimit > 0) return Math.min(S.drawLimit, n);
    return n;
  }
  function isDone() {
    if (items.length < ITEM_MIN) return false;
    return pickedCount() >= effectiveLimit();
  }
  function recordRound(ids) {
    var byId = {};
    items.forEach(function (it) { byId[it.id] = it; });
    var keep = [];
    (ids || []).forEach(function (id) {
      if (byId[id] && !byId[id].picked) { byId[id].picked = true; keep.push(id); }
    });
    if (!keep.length) return [];
    rounds.push(keep);
    save();
    return keep;
  }
  function undoRound() {
    if (!rounds.length) return null;
    var rd = rounds.pop();
    var byId = {};
    items.forEach(function (it) { byId[it.id] = it; });
    var back = [];
    rd.forEach(function (id) { if (byId[id]) { byId[id].picked = false; back.push(byId[id].text); } });
    save();
    return rd;
  }
  function resetRound() {
    items.forEach(function (it) { it.picked = false; });
    rounds.length = 0;
    save();
  }
  function findItem(id) {
    for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i];
    return null;
  }

  function resetSettings() {
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, clone(DEFAULTS));
    save();
  }

  return {
    S: S, items: items, rounds: rounds, DEFAULTS: DEFAULTS, presets: presets,
    ITEM_MIN: ITEM_MIN, ITEM_MAX: ITEM_MAX, TEXT_MAX: TEXT_MAX,
    W_MIN: W_MIN, W_MAX: W_MAX, PRESET_MAX: PRESET_MAX, NAME_MAX: NAME_MAX, DEFAULT_PRESET_NAME: DEFAULT_PRESET_NAME,
    load: load, save: save, saveSet: saveSet, resetSettings: resetSettings,
    activePreset: activePreset, switchPreset: switchPreset, addPreset: addPreset,
    renamePreset: renamePreset, deletePreset: deletePreset,
    addItem: addItem, addItems: addItems, removeItem: removeItem, cycleWeight: cycleWeight, hasWeights: hasWeights,
    bulkSet: bulkSet, shuffle: shuffle,
    clearItems: clearItems, resetItems: resetItems, findItem: findItem,
    pickedCount: pickedCount, effectiveLimit: effectiveLimit, isDone: isDone,
    recordRound: recordRound, undoRound: undoRound, resetRound: resetRound
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = App;