/* 割草 · 本地存档
   - 设置：xy23grass.settings（全局：音效 / 音量 / 草的大小 / 镜头震动 / 当前金币存档槽 / 画质）
   - 金币玩法：自动存档 xy23grass.coin + 3 个独立槽位 xy23grass.coin.s1 / s2 / s3（互不相通）
   - 经验玩法：xy23grass.xp（自己的星屑、商店、初始工具、限时 / 难度 / 场地设置与纪录 / 工具等级与技能树 / 统计成就） */
import { ATTRS, XP_ATTRS, TOOLS, MAPS, XP_DURATIONS, XP_DIFFS, ITEMS, ITEM_BAR_SLOTS, TOOL_MAX_LV, SKILL_NODES_PER_PATH } from './config.js';
import { normalizeQuality } from './quality.js';

const PREFIX = 'xy23grass.';
const K_SETTINGS = PREFIX + 'settings';
const K_XP = PREFIX + 'xp';
const K_COIN = PREFIX + 'coin';

/* 金币玩法的 4 个存档槽：自动存档（旧版一直用的那份）+ 3 个独立槽位 */
export const COIN_SLOTS = [
  { id: 'auto', key: K_COIN,       name: '自动存档', desc: '一直沿用、随时自动保存的主存档' },
  { id: 's1',   key: K_COIN + '.s1', name: '槽位 1', desc: '独立进度，互不影响' },
  { id: 's2',   key: K_COIN + '.s2', name: '槽位 2', desc: '独立进度，互不影响' },
  { id: 's3',   key: K_COIN + '.s3', name: '槽位 3', desc: '独立进度，互不影响' }
];
export function findSlot(id) { return COIN_SLOTS.find(s => s.id === id) || COIN_SLOTS[0]; }

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? obj : null;
  } catch (e) { return null; }
}
function write(key, obj) {
  try { localStorage.setItem(key, JSON.stringify(obj)); return true; } catch (e) { return false; }
}
function remove(key) {
  try { localStorage.removeItem(key); } catch (e) {}
}

export function defaultSettings() {
  return { sfx: true, volume: 0.7, grassId: 'm', shake: true, coinSlot: 'auto', quality: 'auto' };
}
export function defaultCoinSave() {
  const attrs = {};
  for (const a of ATTRS) attrs[a.id] = 0;
  return {
    v: 4, coins: 0, tool: 'sickle',
    unlocked: { sickle: true },
    tools: { sickle: 1 },
    attrs,
    maps: { xs: true, s: true }, mapId: 'xs',
    items: {}, itemBar: new Array(ITEM_BAR_SLOTS).fill(null),
    harvests: 0, totalCut: 0, bestHarvest: 0, totalCoins: 0,
    /* V0.1.1.2：工具技能树 + 统计 + 成就 */
    skills: {},
    totalTime: 0, totalProps: 0, totalItems: 0, totalKings: 0, maxCombo: 0, combos: 0, clears: 0,
    bestByMap: {}, ach: []
  };
}
export function defaultXpSave() {
  const attrs = {};
  for (const a of XP_ATTRS) attrs[a.id] = 0;
  return {
    v: 4, dust: 0, tool: 'sickle', unlocked: { sickle: true }, attrs,
    duration: 180, diff: 'std', mapId: 'm',
    items: {}, itemBar: new Array(ITEM_BAR_SLOTS).fill(null),
    bestScore: 0, bestLevel: 1, bestCombo: 0, runs: 0, totalCut: 0,
    /* V0.1.1.2：经验玩法自己的工具等级（初始 Lv1，局内每次升级 +1）、技能树、统计与成就 */
    tools: {}, skills: {},
    totalTime: 0, totalProps: 0, totalItems: 0, totalKings: 0, combos: 0,
    bestByMap: {}, ach: []
  };
}

/* 规范化一次性道具背包与 3 格道具栏 */
function normalizeItems(raw, out) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const items = {};
  for (const it of ITEMS) items[it.id] = Math.max(0, Math.floor(Number(src[it.id]) || 0));
  out.items = items;
  const bar = Array.isArray(out.itemBar) ? out.itemBar : [];
  const clean = [];
  for (let i = 0; i < ITEM_BAR_SLOTS; i++) {
    const id = bar[i];
    clean.push(typeof id === 'string' && ITEMS.some(it => it.id === id) ? id : null);
  }
  out.itemBar = clean;
}

function nonNeg(v) { return Math.max(0, Math.floor(Number(v) || 0)); }
function nonNegNum(v) { return Math.max(0, Number(v) || 0); }

/* 规范化技能树存档（每把工具：3 路 17 节点 + 终极；旧存档没有则补空树，等点亮时再写入） */
function normalizeSkills(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const t of TOOLS) {
    const s = raw[t.id];
    if (!s || typeof s !== 'object') continue;
    const one = { edge: [], gale: [], harvest: [], ult: s.ult ? 1 : 0 };
    for (const p of ['edge', 'gale', 'harvest']) {
      const a = Array.isArray(s[p]) ? s[p] : [];
      for (let i = 0; i < SKILL_NODES_PER_PATH; i++) one[p].push(Math.max(0, Math.min(2, a[i] | 0)));
    }
    out[t.id] = one;
  }
  return out;
}
/* 各田最佳纪录：{ mapId: { time, coins, combo, score } } */
function normalizeBestByMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const m of MAPS) {
    const b = raw[m.id];
    if (!b || typeof b !== 'object') continue;
    out[m.id] = { time: nonNegNum(b.time), coins: nonNeg(b.coins), combo: nonNeg(b.combo), score: nonNeg(b.score) };
  }
  return out;
}
function normalizeAch(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter(x => typeof x === 'string').slice(0, 64);
}

export function loadSettings() {
  const s = Object.assign(defaultSettings(), read(K_SETTINGS) || {});
  s.volume = Math.min(1, Math.max(0, Number(s.volume) || 0));
  s.sfx = s.sfx !== false;
  s.shake = s.shake !== false;
  s.quality = normalizeQuality(s.quality);
  if (!COIN_SLOTS.some(c => c.id === s.coinSlot)) s.coinSlot = 'auto';
  return s;
}
export function saveSettings(s) { return write(K_SETTINGS, s); }

/* 规范化一份金币存档（兼容旧版 v1/v2/v3 存档） */
function normalizeCoinSave(raw) {
  const d = defaultCoinSave();
  const r = raw || {};
  const out = Object.assign(d, r);
  out.attrs = Object.assign(d.attrs, r.attrs || {});
  out.tools = Object.assign({}, d.tools, r.tools || {});
  out.unlocked = Object.assign({}, d.unlocked, r.unlocked || {});
  /* v1 → v2/v3：旧存档默认已经能种标准田，并补上新的迷你田 */
  if (!r.maps) {
    const hadProgress = (Number(r.coins) || 0) > 0 || (Number(r.harvests) || 0) > 0 || (r.unlocked && Object.keys(r.unlocked).length > 1);
    out.maps = hadProgress ? { xs: true, s: true, m: true } : { xs: true, s: true };
    out.mapId = hadProgress ? 'm' : 'xs';
  } else {
    out.maps = Object.assign({ xs: true, s: true }, r.maps);
  }
  out.coins = Math.max(0, Math.floor(Number(out.coins) || 0));
  if (!TOOLS.some(t => t.id === out.tool) || !out.unlocked[out.tool]) out.tool = 'sickle';
  out.unlocked.sickle = true;
  for (const t of TOOLS) {
    if (out.unlocked[t.id] && !(out.tools[t.id] >= 1)) out.tools[t.id] = 1;
    if (out.tools[t.id]) out.tools[t.id] = Math.max(1, Math.min(TOOL_MAX_LV, Math.floor(Number(out.tools[t.id]) || 1)));
  }
  for (const a of ATTRS) out.attrs[a.id] = Math.max(0, Math.min(a.max, Math.floor(Number(out.attrs[a.id]) || 0)));
  if (!MAPS.some(m => m.id === out.mapId) || !out.maps[out.mapId]) out.mapId = 'xs';
  normalizeItems(r.items, out);
  out.skills = normalizeSkills(r.skills);
  out.harvests = nonNeg(out.harvests); out.totalCut = nonNeg(out.totalCut);
  out.bestHarvest = nonNeg(out.bestHarvest); out.totalCoins = nonNeg(out.totalCoins);
  out.totalTime = nonNegNum(out.totalTime); out.totalProps = nonNeg(out.totalProps);
  out.totalItems = nonNeg(out.totalItems); out.totalKings = nonNeg(out.totalKings);
  out.maxCombo = nonNeg(out.maxCombo); out.combos = nonNeg(out.combos); out.clears = nonNeg(out.clears);
  out.bestByMap = normalizeBestByMap(r.bestByMap);
  out.ach = normalizeAch(r.ach);
  out.v = 4;
  return out;
}

export function loadCoinSave(slotId) {
  const slot = findSlot(slotId);
  return normalizeCoinSave(read(slot.key));
}
/* 该槽位是否已经有真实存档（用于列表显示「空槽位」） */
export function coinSlotExists(slotId) {
  return read(findSlot(slotId).key) !== null;
}
export function saveCoinSave(slotId, s) { return write(findSlot(slotId).key, s); }
/* 清空某个槽位：自动存档恢复默认并写回；独立槽位直接删除键 */
export function clearCoinSlot(slotId) {
  const slot = findSlot(slotId);
  if (slot.id === 'auto') { const d = defaultCoinSave(); write(slot.key, d); return d; }
  remove(slot.key);
  return defaultCoinSave();
}

export function loadXpSave() {
  const d = defaultXpSave();
  const r = read(K_XP) || {};
  const out = Object.assign(d, r);
  out.attrs = Object.assign(d.attrs, r.attrs || {});
  out.unlocked = Object.assign({}, d.unlocked, r.unlocked || {});
  out.dust = Math.max(0, Math.floor(Number(out.dust) || 0));
  if (!TOOLS.some(t => t.id === out.tool) || !out.unlocked[out.tool]) out.tool = 'sickle';
  out.unlocked.sickle = true;
  for (const a of XP_ATTRS) out.attrs[a.id] = Math.max(0, Math.min(a.max, Math.floor(Number(out.attrs[a.id]) || 0)));
  if (!XP_DURATIONS.some(x => x.sec === Number(out.duration))) out.duration = 180;
  if (!XP_DIFFS.some(x => x.id === out.diff)) out.diff = 'std';
  if (!MAPS.some(m => m.id === out.mapId)) out.mapId = 'm';
  out.bestScore = Math.max(0, Math.floor(Number(out.bestScore) || 0));
  out.bestLevel = Math.max(1, Math.floor(Number(out.bestLevel) || 1));
  out.bestCombo = Math.max(0, Math.floor(Number(out.bestCombo) || 0));
  out.runs = Math.max(0, Math.floor(Number(out.runs) || 0));
  out.totalCut = Math.max(0, Math.floor(Number(out.totalCut) || 0));
  /* 经验玩法自己的工具等级（初始 Lv1） */
  out.tools = {};
  const rt = r.tools && typeof r.tools === 'object' ? r.tools : {};
  for (const t of TOOLS) {
    if (out.unlocked[t.id] || rt[t.id]) out.tools[t.id] = Math.max(1, Math.min(TOOL_MAX_LV, Math.floor(Number(rt[t.id]) || 1)));
  }
  out.skills = normalizeSkills(r.skills);
  out.totalTime = nonNegNum(out.totalTime); out.totalProps = nonNeg(out.totalProps);
  out.totalItems = nonNeg(out.totalItems); out.totalKings = nonNeg(out.totalKings);
  out.combos = nonNeg(out.combos);
  out.bestByMap = normalizeBestByMap(r.bestByMap);
  out.ach = normalizeAch(r.ach);
  normalizeItems(r.items, out);
  out.v = 4;
  return out;
}
export function saveXpSave(s) { return write(K_XP, s); }

/* 清空全部存档（设置 + 金币 4 个槽位 + 经验玩法），并把默认进度写回 */
export function clearAllSaves() {
  remove(K_SETTINGS); remove(K_XP);
  for (const s of COIN_SLOTS) remove(s.key);
  write(K_SETTINGS, defaultSettings());
  write(K_XP, defaultXpSave());
  write(K_COIN, defaultCoinSave());
}
