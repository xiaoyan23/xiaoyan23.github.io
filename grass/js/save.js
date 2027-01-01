/* 割草 · 本地存档（设置 / 金币玩法存档 / 经验玩法存档，三份各自独立存 localStorage） */
import { ATTRS, TOOLS } from './config.js';

const PREFIX = 'xy23grass.';
const K_SETTINGS = PREFIX + 'settings';
const K_COIN = PREFIX + 'coin';
const K_XP = PREFIX + 'xp';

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

export function defaultSettings() {
  return { sfx: true, volume: 0.7, mapId: 'm', grassId: 'm', shake: true };
}
export function defaultCoinSave() {
  const attrs = {};
  for (const a of ATTRS) attrs[a.id] = 0;
  return {
    v: 1, coins: 0, tool: 'sickle',
    unlocked: { sickle: true },
    tools: { sickle: 1 },
    attrs,
    harvests: 0, totalCut: 0, bestHarvest: 0, totalCoins: 0
  };
}
export function defaultXpSave() {
  return { v: 1, bestScore: 0, bestLevel: 1, bestCombo: 0, runs: 0, totalCut: 0 };
}

export function loadSettings() {
  const s = Object.assign(defaultSettings(), read(K_SETTINGS) || {});
  s.volume = Math.min(1, Math.max(0, Number(s.volume) || 0));
  s.sfx = s.sfx !== false;
  s.shake = s.shake !== false;
  return s;
}
export function saveSettings(s) { return write(K_SETTINGS, s); }

export function loadCoinSave() {
  const d = defaultCoinSave();
  const r = read(K_COIN) || {};
  const out = Object.assign(d, r);
  out.attrs = Object.assign(d.attrs, r.attrs || {});
  out.tools = Object.assign(d.tools, r.tools || {});
  out.unlocked = Object.assign(d.unlocked, r.unlocked || {});
  out.coins = Math.max(0, Math.floor(Number(out.coins) || 0));
  if (!TOOLS.some(t => t.id === out.tool) || !out.unlocked[out.tool]) out.tool = 'sickle';
  out.unlocked.sickle = true;
  for (const t of TOOLS) {
    if (out.unlocked[t.id] && !(out.tools[t.id] >= 1)) out.tools[t.id] = 1;
  }
  for (const a of ATTRS) out.attrs[a.id] = Math.max(0, Math.min(a.max, Math.floor(Number(out.attrs[a.id]) || 0)));
  return out;
}
export function saveCoinSave(s) { return write(K_COIN, s); }

export function loadXpSave() {
  const d = defaultXpSave();
  return Object.assign(d, read(K_XP) || {});
}
export function saveXpSave(s) { return write(K_XP, s); }

/* 清空全部存档（保留默认值） */
export function clearAllSaves() {
  try { localStorage.removeItem(K_SETTINGS); localStorage.removeItem(K_COIN); localStorage.removeItem(K_XP); } catch (e) {}
}
