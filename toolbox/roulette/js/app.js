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
    drawMode: 'gray',      /* 抽中处理：gray = 涂灰保留；remove = 抽中即移除（从轮盘/列表拿掉，剩余扇区重新均分） */
    sound: true,
    vibrate: true,         /* 抽中振动（手机 / APK 支持时） */
    pointerStyle: 'triangle', /* 指针样式：triangle 三角 | arrow 箭头 | dot 圆点 | needle 细针 */
    pointerScale: 100,     /* 指针尺寸：80–140（百分比） */
    pointerColor: 'theme', /* 指针颜色：theme 跟随界面主题色 | palette 跟随轮盘配色 */
    shake: true            /* 摇一摇抽取（手机 / APK 支持时） */
  };

  /* 内置分组模板（H）：一键新建为分组，不动现有分组 */
  var TEMPLATES = [
    { key: 'food', name: '今天吃什么', items: ['火锅', '烧烤', '日料', '麻辣烫', '汉堡', '披萨', '炒饭', '面条', '炸鸡', '烤肉', '米线', '饺子', '小炒', '寿司', '酸菜鱼', '沙拉'] },
    { key: 'weekend', name: '周末去哪', items: ['爬山', '看电影', '逛公园', '博物馆', '露营', '骑行', '咖啡馆', '逛街', '桌游', '在家休息'] },
    { key: 'punish', name: '惩罚清单', items: ['做家务', '请客吃饭', '表演才艺', '俯卧撑 20 个', '唱一首歌', '跑腿买咖啡', '洗碗一周', '发红包'] },
    { key: 'numbers', name: '1–10 数字', items: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] }
  ];

  var S = {}, items = [], rounds = [], seq = 1;
  /* 选项分组（场景库）：每个分组自带一份选项与抽取记录；items / rounds 始终是「当前分组」的实时数据 */
  var presets = [], activeId = '';

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function nowId() { seq++; return 'i' + Date.now().toString(36) + seq.toString(36); }
  function newPresetId() { seq++; return 'p' + Date.now().toString(36) + seq.toString(36); }
  function cleanText(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX); }
  function cleanName(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX); }
  function normW(w) { w = Math.round(Number(w)); if (isNaN(w)) w = W_MIN; return Math.max(W_MIN, Math.min(W_MAX, w)); }

  /* 智能拆分：换行、英文/中文逗号、顿号、英文/中文分号、制表符、半角/全角空格都当作分隔符 */
  var SPLIT_RE = /[\r\n,，、;；\t \u3000]+/;
  function smartSplit(raw) {
    return String(raw == null ? '' : raw).split(SPLIT_RE).map(cleanText).filter(function (t) { return !!t; });
  }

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
    if (S.drawMode !== 'gray' && S.drawMode !== 'remove') S.drawMode = DEFAULTS.drawMode;
    S.sound = !!S.sound;
    if (S.vibrate === undefined) S.vibrate = DEFAULTS.vibrate;
    S.vibrate = !!S.vibrate;
    if (['triangle', 'arrow', 'dot', 'needle'].indexOf(S.pointerStyle) < 0) S.pointerStyle = DEFAULTS.pointerStyle;
    S.pointerScale = Math.round(Number(S.pointerScale));
    if (isNaN(S.pointerScale) || S.pointerScale < 80 || S.pointerScale > 140) S.pointerScale = DEFAULTS.pointerScale;
    if (S.pointerColor !== 'theme' && S.pointerColor !== 'palette') S.pointerColor = DEFAULTS.pointerColor;
    if (S.shake === undefined) S.shake = DEFAULTS.shake;
    S.shake = !!S.shake;
  }

  function defaultItems() {
    return DEFAULT_ITEMS.map(function (t) { return { id: nowId(), text: t, w: W_MIN, picked: false, locked: false, hits: 0 }; });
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
      out.push({ id: String(it.id || nowId()), text: t, w: normW(it.w), picked: !!it.picked, locked: !!it.locked, hits: Math.max(0, Math.round(Number(it.hits) || 0)) });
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
    else its = items.map(function (it) { return { id: nowId(), text: it.text, w: normW(it.w), picked: false, locked: false, hits: 0 }; });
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
    items.push({ id: nowId(), text: t, w: W_MIN, picked: false, locked: false, hits: 0 });
    save();
    return 'ok';
  }
  /* 按模板内容新建分组并切过去；重名自动加序号；返回 'ok' | 'empty' | 'full' */
  function addPresetWithItems(name, texts) {
    name = cleanName(name);
    if (!name) return 'empty';
    if (presets.length >= PRESET_MAX) return 'full';
    syncActive();
    var seen = {};
    var its = [];
    (texts || []).forEach(function (raw) {
      var t = cleanText(raw);
      if (!t || seen[t] || its.length >= ITEM_MAX) return;
      seen[t] = 1;
      its.push({ id: nowId(), text: t, w: W_MIN, picked: false, locked: false, hits: 0 });
    });
    if (its.length < ITEM_MIN) return 'empty';
    var base = name, k = 2;
    while (presets.some(function (p) { return p.name === name; })) { name = cleanName(base + ' ' + k); k++; }
    var p = { id: newPresetId(), name: name, items: its, rounds: [] };
    presets.push(p);
    applyPreset(p);
    save();
    return 'ok';
  }
  /* 智能拆分导入：支持传原始文本（按换行 / 逗号 / 顿号 / 分号 / 空格混排拆开）或已拆好的数组；
     与现有选项或同一批里重名的自动跳过，空项跳过，超过 40 项上限的丢弃；追加在现有选项后面
     返回 { added, blank, dup, overflow, valid } */
  function addItems(rawOrLines) {
    var res = { added: 0, blank: 0, dup: 0, overflow: 0, valid: 0 };
    var seen = {};
    items.forEach(function (it) { seen[it.text] = 1; });
    var parts = Array.isArray(rawOrLines) ? rawOrLines : smartSplit(rawOrLines);
    parts.forEach(function (raw) {
      var t = cleanText(raw);
      if (!t) { res.blank++; return; }
      if (seen[t]) { res.dup++; return; }
      res.valid++;
      if (items.length >= ITEM_MAX) { res.overflow++; return; }
      seen[t] = 1;
      items.push({ id: nowId(), text: t, w: W_MIN, picked: false, locked: false, hits: 0 });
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
      if (t && arr.length < ITEM_MAX) arr.push({ id: nowId(), text: t, w: W_MIN, picked: false, locked: false, hits: 0 });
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
  /* 锁定 / 解锁：锁定后保留在轮盘与列表里但不会被抽中 */
  function toggleLock(id) {
    var it = findItem(id);
    if (!it) return null;
    it.locked = !it.locked;
    save();
    return !!it.locked;
  }
  function lockedCount() {
    var c = 0;
    for (var i = 0; i < items.length; i++) if (items[i].locked) c++;
    return c;
  }
  function pickableCount() { return items.length - lockedCount(); }
  function effectiveLimit() {
    var n = pickableCount();
    if (S.drawLimit > 0) return Math.min(S.drawLimit, n);
    return n;
  }
  function isDone() {
    if (items.length < ITEM_MIN) return false;
    if (pickableCount() < 1) return false;
    return pickedCount() >= effectiveLimit();
  }
  function recordRound(ids) {
    var byId = {};
    items.forEach(function (it) { byId[it.id] = it; });
    var keep = [];
    (ids || []).forEach(function (id) {
      if (byId[id] && !byId[id].picked && !byId[id].locked) {
        byId[id].picked = true;
        byId[id].hits = (byId[id].hits || 0) + 1;   /* 频次统计：累计被抽中次数 */
        keep.push(id);
      }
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
    rd.forEach(function (id) {
      if (byId[id]) {
        byId[id].picked = false;
        if (byId[id].hits > 0) byId[id].hits--;   /* 撤销上一轮：频次减回去 */
        back.push(byId[id].text);
      }
    });
    save();
    return rd;
  }
  function resetRound() {
    items.forEach(function (it) { it.picked = false; });
    rounds.length = 0;
    save();
  }
  /* 频次统计：当前分组每个选项累计被抽中次数与占比（按次数降序，次数相同保持原顺序） */
  function freqStats() {
    var total = 0;
    items.forEach(function (it) { total += (it.hits || 0); });
    var rows = items.map(function (it, i) {
      return { id: it.id, text: it.text, hits: it.hits || 0, pct: total ? (it.hits || 0) / total * 100 : 0, idx: i };
    });
    rows.sort(function (a, b) { return b.hits - a.hits || a.idx - b.idx; });
    return { total: total, rows: rows };
  }
  function resetStats() {
    items.forEach(function (it) { it.hits = 0; });
    save();
  }
  /* 随机排顺序：返回全部未锁定选项的随机排列（Fisher–Yates） */
  function randomOrder() {
    var pool = items.filter(function (it) { return !it.locked; });
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    return pool.map(function (it) { return it.id; });
  }
  function findItem(id) {
    for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i];
    return null;
  }
  /* 当前还在轮盘上的选项：涂灰保留模式 = 全部选项；抽中即移除模式 = 未抽中的选项 */
  function activeItems() {
    if (S.drawMode !== 'remove') return items;
    return items.filter(function (it) { return !it.picked; });
  }

  function resetSettings() {
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, clone(DEFAULTS));
    save();
  }

  return {
    S: S, items: items, rounds: rounds, DEFAULTS: DEFAULTS, presets: presets, TEMPLATES: TEMPLATES,
    ITEM_MIN: ITEM_MIN, ITEM_MAX: ITEM_MAX, TEXT_MAX: TEXT_MAX,
    W_MIN: W_MIN, W_MAX: W_MAX, PRESET_MAX: PRESET_MAX, NAME_MAX: NAME_MAX, DEFAULT_PRESET_NAME: DEFAULT_PRESET_NAME,
    load: load, save: save, saveSet: saveSet, resetSettings: resetSettings,
    activePreset: activePreset, switchPreset: switchPreset, addPreset: addPreset, addPresetWithItems: addPresetWithItems,
    renamePreset: renamePreset, deletePreset: deletePreset,
    addItem: addItem, addItems: addItems, smartSplit: smartSplit, activeItems: activeItems,
    removeItem: removeItem, cycleWeight: cycleWeight, hasWeights: hasWeights,
    toggleLock: toggleLock, lockedCount: lockedCount, pickableCount: pickableCount,
    freqStats: freqStats, resetStats: resetStats, randomOrder: randomOrder,
    bulkSet: bulkSet, shuffle: shuffle,
    clearItems: clearItems, resetItems: resetItems, findItem: findItem,
    pickedCount: pickedCount, effectiveLimit: effectiveLimit, isDone: isDone,
    recordRound: recordRound, undoRound: undoRound, resetRound: resetRound
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = App;