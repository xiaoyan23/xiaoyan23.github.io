/* 割草 · 对局逻辑（与渲染解耦，纯状态机，可在无 WebGL 环境下被测试驱动）
   金币玩法与经验玩法完全独立：各自读取各自的存档对象，各自结算、各自写回。 */
import {
  KINDS, PROPS, TOOLS, ATTRS, XP_ATTRS, MAPS, COMBO_HOLD, COMBO_MAX_COUNT, COMBO_STEP,
  COMBO_EMBRACE, comboEmbraceIndex, COMBOS, activeCombos, KING, BOSS_RESPAWN_XP,
  EVOLUTIONS, findEvoBranch, XP_UPGRADES, XP_SPECS, ACHIEVEMENTS,
  XP_GAIN, XP_DUST_DIV, xpNeed, findTool, findAttr, findXpAttr, findMap,
  findXpDiff, toolUpCost, toolUpTotal, attrCost, computeCoinStats, computeXpStats,
  ITEMS, ITEM_TUNE, ITEM_BAR_SLOTS, ITEM_BAR_BASE_SLOTS, itemBarCost, findItem, CLEAR_THRESHOLD, CLEAR_BONUS_RATE,
  TOOL_MAX_LV, SKILL_NODES_PER_PATH, SKILL_FEATURE_AT, SKILL_NORMAL_NODES, skillMods, skillTreeOf, skillPointsOf, skillSpent,
  canLightSkill, lightSkill, resetSkills, skillFeatureOf, TOOL_SKILLS, SKILL_PATHS,
  KING_AFFIXES, findKingAffix, BOSS_MIST, TOOL_ACTIONS, seasonOf, rollWeather, findSeason, findWeather,
  CODEX_CATS, CODEX_TOTAL, codexReward, REBIRTH, rebirthOf, THEMES, findTheme
} from './config.js';
import { SECRET_GAMES, grantCore, CORE_BONUS } from './meta.js';

export function fmtNum(n) {
  n = Number(n) || 0;
  if (n >= 1e8) return (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + '亿';
  if (n >= 1e5) return (n / 1e4).toFixed(1).replace(/\.0$/, '') + '万';
  const s = String(Math.round(n));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/* ================= 商店 / 存档操作（纯函数：直接修改传入的存档对象，返回 {ok,msg}） ================= */

/* ---- 金币玩法 · 工具（最高 Lv52；Lv→Lv+1 花费 = upBase × 1.18^(Lv-1)） ---- */
export function toolActionInfo(save, toolId) {
  const tool = findTool(toolId);
  const unlocked = !!save.unlocked[tool.id];
  const lv = save.tools[tool.id] || 0;
  const wallet = save.coins;
  if (!unlocked) {
    const cost = tool.unlock;
    return { tool, unlocked, lv: 0, maxed: false, cost, currency: 'coin', can: wallet >= cost, label: '解锁', equipped: false, need: cost - wallet, maxLv: TOOL_MAX_LV };
  }
  if (lv >= TOOL_MAX_LV) return { tool, unlocked, lv, maxed: true, cost: 0, currency: 'coin', can: false, label: '已满级', equipped: save.tool === tool.id, need: 0, maxLv: TOOL_MAX_LV };
  const cost = toolUpCost(tool, lv);
  return { tool, unlocked, lv, maxed: false, cost, currency: 'coin', can: wallet >= cost, label: '强化 Lv' + (lv + 1), equipped: save.tool === tool.id, need: cost - wallet, maxLv: TOOL_MAX_LV };
}

export function buyOrUpgradeTool(save, toolId) {
  const info = toolActionInfo(save, toolId);
  const tool = info.tool;
  if (info.maxed) return { ok: false, msg: `${tool.name} 已经满级（Lv${TOOL_MAX_LV}）` };
  if (!info.can) return { ok: false, msg: `草币不够，还差 ${fmtNum(info.need)}` };
  save.coins -= info.cost;
  if (!info.unlocked) {
    save.unlocked[tool.id] = true; save.tools[tool.id] = 1; save.tool = tool.id;
    return { ok: true, msg: `解锁 ${tool.name} 并已装备（Lv1 赠送 1 个技能点）`, cost: info.cost };
  }
  save.tools[tool.id] = Math.min(TOOL_MAX_LV, info.lv + 1);
  return { ok: true, msg: `${tool.name} 强化到 Lv${info.lv + 1}（技能点 +1）`, cost: info.cost };
}

export function equipTool(save, toolId) {
  if (!save.unlocked[toolId]) return { ok: false, msg: '还没解锁这把工具' };
  save.tool = toolId;
  return { ok: true, msg: `已装备 ${findTool(toolId).name}` };
}

/* ---- 工具技能树操作（金币 / 经验存档通用：各自 save.tools + save.skills） ---- */
export function lightSkillAction(save, toolId, path, index, choice) {
  const before = skillSpent(skillTreeOf(save, toolId));
  const feat = path === 'ult' ? null : skillFeatureOf(toolId, path, Number(index));
  const r = lightSkill(save, toolId, path, Number(index), choice);
  if (!r.ok) return { ok: false, msg: r.why };
  if (path === 'ult') {
    const def = skillMods; void def;
    return { ok: true, msg: `🌟 终极节点点亮：${ultimateName(toolId)}！` };
  }
  if (feat) {
    const c = feat.choices[(choice === 2 ? 2 : 1) - 1];
    return { ok: true, msg: `已选择 ${c.icon} ${c.name}（${before + 1}/${skillPointsOf(save, toolId)} 点已用）` };
  }
  return { ok: true, msg: `已点亮节点（${before + 1}/${skillPointsOf(save, toolId)} 点已用）` };
}
function ultimateName(toolId) {
  const d = TOOL_SKILLS[toolId] && TOOL_SKILLS[toolId].ult;
  return d ? d.name : '终极';
}
export function resetSkillAction(save, toolId) {
  const spent = skillSpent(skillTreeOf(save, toolId));
  resetSkills(save, toolId);
  return { ok: true, msg: spent > 0 ? `已重置 ${findTool(toolId).name} 技能树，免费返还 ${spent} 点` : '技能树本来就是空的' };
}

/* ---- 金币玩法 · 田地（在「升级与工具」里解锁 / 切换） ---- */
export function mapActionInfo(save, mapId) {
  const map = findMap(mapId);
  const unlocked = !!save.maps[map.id];
  const current = save.mapId === map.id;
  const cost = map.unlock;
  return { map, unlocked, current, cost, can: unlocked ? true : save.coins >= cost, need: unlocked ? 0 : Math.max(0, cost - save.coins) };
}
export function buyOrSelectMap(save, mapId) {
  const info = mapActionInfo(save, mapId);
  if (info.unlocked) {
    save.mapId = info.map.id;
    return { ok: true, msg: `已把当前田地切换为 ${info.map.name}`, highlight: true, cost: 0 };
  }
  if (!info.can) return { ok: false, msg: `草币不够，解锁${info.map.name}还差 ${fmtNum(info.need)}` };
  save.coins -= info.cost;
  save.maps[info.map.id] = true;
  save.mapId = info.map.id;
  return { ok: true, msg: `解锁 ${info.map.name} 并设为当前田`, highlight: true, cost: info.cost };
}

/* ---- 属性（金币 / 经验各自的池子） ---- */
export function attrActionInfo(save, attrId, kind = 'coin') {
  const list = kind === 'xp' ? XP_ATTRS : ATTRS;
  const attr = list.find(a => a.id === attrId);
  const lv = (save.attrs[attrId] || 0);
  const wallet = kind === 'xp' ? save.dust : save.coins;
  const maxed = lv >= attr.max;
  const cost = maxed ? 0 : attrCost(attr, lv);
  return { attr, lv, maxed, cost, currency: kind === 'xp' ? 'dust' : 'coin', can: !maxed && wallet >= cost, need: maxed ? 0 : Math.max(0, cost - wallet) };
}
export function buyAttr(save, attrId, kind = 'coin') {
  const info = attrActionInfo(save, attrId, kind);
  if (info.maxed) return { ok: false, msg: '已满级' };
  if (!info.can) return { ok: false, msg: `${kind === 'xp' ? '星屑' : '草币'}不够，还差 ${fmtNum(info.need)}` };
  if (kind === 'xp') save.dust -= info.cost; else save.coins -= info.cost;
  save.attrs[attrId] = info.lv + 1;
  return { ok: true, msg: `${info.attr.name} 升到 Lv${info.lv + 1}`, cost: info.cost };
}

/* ---- 经验玩法 · 独立商店（初始工具，花星屑解锁；装备 = 设为初始工具） ---- */
export function xpToolActionInfo(xpSave, toolId) {
  const tool = findTool(toolId);
  const unlocked = !!xpSave.unlocked[tool.id];
  const start = xpSave.tool === tool.id;
  if (unlocked) return { tool, unlocked: true, cost: 0, currency: 'dust', can: !start, label: start ? '当前初始工具' : '设为初始', start, equipped: start, maxed: false };
  const cost = tool.xpUnlock;
  return { tool, unlocked: false, cost, currency: 'dust', can: xpSave.dust >= cost, label: '解锁', start: false, equipped: false, maxed: false, need: Math.max(0, cost - xpSave.dust) };
}
export function buyOrPickXpTool(xpSave, toolId) {
  const info = xpToolActionInfo(xpSave, toolId);
  if (info.unlocked) {
    if (info.start) return { ok: false, msg: '这已经是初始工具' };
    xpSave.tool = info.tool.id;
    return { ok: true, msg: `初始工具已设为 ${info.tool.name}` };
  }
  if (!info.can) return { ok: false, msg: `星屑不够，还差 ${fmtNum(info.need)}` };
  xpSave.dust -= info.cost;
  xpSave.unlocked[info.tool.id] = true;
  xpSave.tool = info.tool.id;
  if (!xpSave.tools) xpSave.tools = {};
  if (!(xpSave.tools[info.tool.id] >= 1)) xpSave.tools[info.tool.id] = 1;
  return { ok: true, msg: `解锁 ${info.tool.name} 并设为初始工具（Lv1 赠送 1 个技能点）`, cost: info.cost };
}

/* ---- 一次性道具商店（金币 / 经验各自独立存档与 3 格道具栏） ---- */
export function itemActionInfo(save, itemId, kind = 'coin') {
  const item = findItem(itemId);
  const price = kind === 'xp' ? item.dust : item.price;
  const wallet = kind === 'xp' ? save.dust : save.coins;
  const owned = (save.items && save.items[item.id]) || 0;
  const barSlot = (save.itemBar || []).indexOf(item.id);
  return { item, price, currency: kind === 'xp' ? 'dust' : 'coin', wallet, owned, barSlot, can: wallet >= price, need: Math.max(0, price - wallet) };
}
export function buyItem(save, itemId, kind = 'coin') {
  const info = itemActionInfo(save, itemId, kind);
  if (!info.can) return { ok: false, msg: `${kind === 'xp' ? '星屑' : '草币'}不够，还差 ${fmtNum(info.need)}` };
  if (kind === 'xp') save.dust -= info.price; else save.coins -= info.price;
  save.items[itemId] = (save.items[itemId] || 0) + 1;
  if (!Array.isArray(save.itemBar)) save.itemBar = new Array(ITEM_BAR_SLOTS).fill(null);
  let placed = -1;
  if (save.itemBar.indexOf(itemId) < 0) {
    const limit = Math.max(ITEM_BAR_BASE_SLOTS, Math.min(ITEM_BAR_SLOTS, save.barSlots || ITEM_BAR_BASE_SLOTS));
    for (let i = 0; i < limit; i++) if (save.itemBar[i] == null) { placed = i; break; }
    if (placed >= 0) save.itemBar[placed] = itemId;
  }
  const slotMsg = placed >= 0 ? `，已放入道具栏 ${placed + 1} 格` : '';
  return { ok: true, msg: `购买 ${info.item.name} ×1${slotMsg}`, cost: info.price };
}
export function assignItemSlot(save, itemId, slotIdx) {
  if (slotIdx < 0 || slotIdx >= ITEM_BAR_SLOTS) return { ok: false, msg: '没有这个道具栏位' };
  if (!Array.isArray(save.itemBar)) save.itemBar = new Array(ITEM_BAR_SLOTS).fill(null);
  if (slotIdx >= (save.barSlots || ITEM_BAR_BASE_SLOTS)) return { ok: false, msg: `道具栏第 ${slotIdx + 1} 格尚未解锁` };
  if (save.itemBar[slotIdx] === itemId) {
    save.itemBar[slotIdx] = null;
    return { ok: true, msg: `已把 ${findItem(itemId).name} 从道具栏 ${slotIdx + 1} 格取下` };
  }
  save.itemBar[slotIdx] = itemId;
  return { ok: true, msg: `已把 ${findItem(itemId).name} 放入道具栏 ${slotIdx + 1} 格` };
}

/* ---- 道具栏扩容（3 → 5 格） ---- */
export function barSlotActionInfo(save, kind = 'coin') {
  const cur = Math.max(ITEM_BAR_BASE_SLOTS, Math.min(ITEM_BAR_SLOTS, save.barSlots || ITEM_BAR_BASE_SLOTS));
  if (cur >= ITEM_BAR_SLOTS) return { max: true, cur, next: null, cost: 0, currency: kind === 'xp' ? 'dust' : 'coin', can: false, need: 0 };
  const next = cur + 1;
  const cost = itemBarCost(next, kind);
  const wallet = kind === 'xp' ? save.dust : save.coins;
  return { max: false, cur, next, cost, currency: kind === 'xp' ? 'dust' : 'coin', can: wallet >= cost, need: Math.max(0, cost - wallet) };
}
export function buyBarSlot(save, kind = 'coin') {
  const info = barSlotActionInfo(save, kind);
  if (info.max) return { ok: false, msg: '道具栏已扩到 5 格' };
  if (!info.can) return { ok: false, msg: `${kind === 'xp' ? '星屑' : '草币'}不够，还差 ${fmtNum(info.need)}` };
  if (kind === 'xp') save.dust -= info.cost; else save.coins -= info.cost;
  save.barSlots = info.next;
  return { ok: true, msg: `道具栏扩到 ${info.next} 格（第 ${info.next} 格已解锁）`, cost: info.cost };
}

/* ---- 图鉴收集册（金币 / 经验各自记录；首次收录当场发少量草币 / 星屑） ---- */
export function codexUnlockAction(save, mode, catId, id) {
  if (!save || !catId || id == null) return null;
  if (!save.codex || typeof save.codex !== 'object') save.codex = {};
  if (!save.codex[catId] || typeof save.codex[catId] !== 'object') save.codex[catId] = {};
  const key = String(id);
  if (save.codex[catId][key]) return null;
  const cat = CODEX_CATS.find(c => c.id === catId);
  if (!cat) return null;
  const def = cat.list().find(x => x.id === key);
  if (!def) return null;
  save.codex[catId][key] = true;
  const reward = codexReward(catId, mode);
  if (mode === 'xp') save.dust = (save.dust || 0) + reward; else save.coins = (save.coins || 0) + reward;
  return { catId, id: key, name: def.name, icon: def.icon, reward, currency: mode === 'xp' ? 'dust' : 'coin' };
}
export function codexView(save) {
  const got = (save && save.codex) || {};
  let total = 0, have = 0;
  const cats = CODEX_CATS.map(c => {
    const list = c.list().map(x => {
      const done = !!(got[c.id] && got[c.id][x.id]); if (done) have++; total++;
      return { id: x.id, name: x.name, icon: x.icon, desc: x.desc, done };
    });
    return { id: c.id, name: c.name, icon: c.icon, coin: c.coin, dust: c.dust, list };
  });
  return { total, have, cats };
}

/* ---- 外观商店（田皮） ---- */
export function themeActionInfo(save, themeId, kind = 'coin') {
  const th = findTheme(themeId);
  const owned = Array.isArray(save.themes) && save.themes.includes(th.id);
  const selected = save.theme === th.id;
  if (th.rebirthOnly) return { theme: th, owned, selected, price: 0, currency: kind === 'xp' ? 'dust' : 'coin', can: false, need: 0, why: owned ? '' : '首次转生解锁' };
  const price = kind === 'xp' ? th.dust : th.price;
  const wallet = kind === 'xp' ? save.dust : save.coins;
  return { theme: th, owned, selected, price, currency: kind === 'xp' ? 'dust' : 'coin', can: !owned && wallet >= price, need: Math.max(0, price - wallet), why: '' };
}
export function buyTheme(save, themeId, kind = 'coin') {
  const info = themeActionInfo(save, themeId, kind);
  if (info.owned) { save.theme = info.theme.id; return { ok: true, msg: `已切换田皮：${info.theme.name}`, selected: true }; }
  if (info.theme.rebirthOnly) return { ok: false, msg: '这款田皮需要首次转生才能解锁' };
  if (!info.can) return { ok: false, msg: `${kind === 'xp' ? '星屑' : '草币'}不够，还差 ${fmtNum(info.need)}` };
  if (kind === 'xp') save.dust -= info.price; else save.coins -= info.price;
  if (!Array.isArray(save.themes)) save.themes = ['default'];
  save.themes.push(info.theme.id);
  save.theme = info.theme.id;
  return { ok: true, msg: `已购买并换上田皮：${info.theme.name}`, cost: info.price };
}
export function selectTheme(save, themeId) {
  if (!Array.isArray(save.themes) || !save.themes.includes(themeId)) return { ok: false, msg: '还没有这款田皮' };
  save.theme = themeId;
  return { ok: true, msg: `已切换田皮：${findTheme(themeId).name}` };
}

/* ---- 转生（田契）：任意工具 Lv52 后可转生，重置金币进度，保留统计 / 成就 / 图鉴 / 外观 ---- */
export function rebirthAction(save) {
  const info = rebirthOf(save);
  if (!info.can) return { ok: false, msg: info.why };
  const first = (save.rebirth || 0) === 0;
  const keep = {
    harvests: save.harvests, totalCut: save.totalCut, bestHarvest: save.bestHarvest, totalCoins: save.totalCoins,
    totalTime: save.totalTime, totalProps: save.totalProps, totalItems: save.totalItems, totalKings: save.totalKings,
    maxCombo: save.maxCombo, combos: save.combos, clears: save.clears, bestByMap: save.bestByMap, ach: save.ach,
    codex: save.codex, themes: save.themes, theme: save.theme, history: save.history
  };
  const attrs = {};
  for (const a of ATTRS) attrs[a.id] = 0;
  save.coins = first ? REBIRTH.firstCoins : 0;
  save.tool = 'sickle';
  save.unlocked = { sickle: true };
  save.tools = { sickle: 1 };
  save.attrs = attrs;
  save.maps = { xs: true, s: true };
  save.mapId = 's';
  save.items = {}; save.itemBar = new Array(ITEM_BAR_SLOTS).fill(null); save.barSlots = ITEM_BAR_BASE_SLOTS;
  save.autoDouble = false;
  save.skills = {};
  save.rebirth = Math.min(REBIRTH.maxTickets, (save.rebirth || 0) + 1);
  Object.assign(save, keep);
  if (first) {
    if (!Array.isArray(save.themes)) save.themes = ['default'];
    if (!save.themes.includes(REBIRTH.firstTheme)) save.themes.push(REBIRTH.firstTheme);
    save.theme = REBIRTH.firstTheme;
  }
  return {
    ok: true, first, tickets: save.rebirth,
    msg: `🌾 转生完成！获得第 ${save.rebirth} 张田契（草币/经验收益 +${save.rebirth * 20}%、割力 +${save.rebirth * 10}%、攻速 +${save.rebirth * 5}%）${first ? '，首次赠送 10 万草币 +「田契金穗」田皮' : ''}`,
    firstCoins: first ? REBIRTH.firstCoins : 0
  };
}

/* ---- 升级三选一（V0.1.1.2：到进化等级时出现该工具的两张专属分支卡，二选一本局锁定；其余从 7 强化 + 6 专精卡池抽） ---- */
let _choicesRng = Math.random;   /* 测试可替换 */
export function rollChoices(run) {
  const evo = EVOLUTIONS[run.toolId];
  const picked = [];
  if (evo && run.level >= evo.lv && !run.evo) {
    for (const b of evo.branches) {
      picked.push({
        kind: 'tool', evo: true, id: 'evo:' + b.id, branchId: b.id, toolId: run.toolId,
        icon: b.icon, name: b.name, desc: '进化分支：' + b.desc
      });
    }
  }
  const pool = XP_UPGRADES.map(u => ({ kind: 'attr', id: u.id, icon: u.icon, name: u.name, desc: u.desc }))
    .concat(XP_SPECS.map(u => ({ kind: 'spec', id: u.id, icon: u.icon, name: u.name, desc: '流派专精：' + u.desc })));
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(_choicesRng() * (i + 1)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
  for (let i = 0; i < pool.length && picked.length < 3; i++) picked.push(pool[i]);
  return picked.slice(0, 3);
}
export function choicesRng(fn) { _choicesRng = fn || Math.random; }

/* 成就：按存档当前统计快照判断（金币给草币、经验给星屑），返回本次新解锁列表（已写入存档） */
export function achSnapshot(save, mode) {
  return {
    runs: mode === 'xp' ? (save.runs || 0) : (save.harvests || 0),
    clears: save.clears || 0,
    totalCut: save.totalCut || 0,
    bestCombo: mode === 'xp' ? (save.bestCombo || 0) : (save.maxCombo || 0),
    totalKings: save.totalKings || 0,
    combos: save.combos || 0,
    totalTime: save.totalTime || 0,
    bestScore: save.bestScore || 0
  };
}
export function evalAchievements(save, mode) {
  const snap = achSnapshot(save, mode);
  if (!Array.isArray(save.ach)) save.ach = [];
  const list = [];
  for (const a of ACHIEVEMENTS) {
    if (save.ach.includes(a.id)) continue;
    if (!a.cond(snap)) continue;
    save.ach.push(a.id);
    if (mode === 'coin') save.coins += a.coin; else save.dust += a.dust;
    list.push({ id: a.id, name: a.name, icon: a.icon, desc: a.desc, reward: mode === 'coin' ? a.coin : a.dust, currency: mode === 'coin' ? 'coin' : 'dust' });
  }
  return list;
}
export function achievementList(save) {
  const got = Array.isArray(save.ach) ? save.ach : [];
  return ACHIEVEMENTS.map(a => ({ id: a.id, name: a.name, icon: a.icon, desc: a.desc, coin: a.coin, dust: a.dust, done: got.includes(a.id) }));
}

/* ================= 对局状态机 ================= */

export function createGame(env) {
  const S = {
    mode: 'coin', active: false, field: null, t: 0,
    duration: 0, timeLeft: 0, stats: null, diff: null, run: null,
    blocks: new Set()
  };
  const zeroBuffs = () => ({ rate: 0, speed: 0, crit: 0, power: 0, luck: 0, range: 0, double: 0 });
  const blankRun = () => ({
    combo: 0, comboTimer: 0, maxCombo: 0, swingTimer: 0.05, moves: 0,
    buffs: zeroBuffs(), props: 0, whirl: null, drone: null, mower: null, grav: null, scare: null, autoCleared: 0, itemsUsed: 0,
    timeline: [], timelineAcc: 0, season: null, weather: null,
    /* V0.1.1.2 */
    embrace: null, comboMark: 0,
    combosOn: [], comboTrig: 0, pushTimer: 0,
    skillCd: 0, skillCdMax: 0, skillBuffs: [], skillsUsed: 0,
    bossSpawned: false, bossKills: 0, kings: 0, lastBossAt: -999, bossReward: 0,
    evo: null, pulse: null, pulseSwings: null, swingCount: 0,
    powerMul: 1, critMult: 2, luckMul: 1, propDurMul: 1, dropAdd: 0, active: null,
    /* V0.1.3：田庄养成加成 / 草丛秘境 / 工坊自定义田 */
    perks: null, secret: null, secretMilestone: 0, secretUsed: false, secretBless: false,
    secretWins: 0, windmillTimer: 0, initialTotal: 0, customMapId: null, customMapName: null,
    /* V0.1.3.10：工具基础动作 / 天气机制 / 工坊机关与挑战 / 草王多阶段与核心 */
    toolActionCd: 0, toolDash: null, toolActionsUsed: 0,
    lightningTimer: 8 + Math.random() * 4, springTimer: 0, chestBonus: 0, shockSlow: 0,
    coresGained: [], challenge: null, weatherNote: ''
  });
  let currentChoices = null;

  const propDef = buff => PROPS.find(p => p.buff === buff);

  function getCoinSave() { return env.getCoinSave(); }
  function getXpSave() { return env.getXpSave(); }

  /* 当前生效的道具草组合（同时生效的两种增益） */
  function combosNow() {
    return S.run ? activeCombos(S.run.buffs) : [];
  }

  function effStats() {
    const st = S.stats, b = S.run.buffs, r = S.run, out = Object.assign({}, st);
    if (b.rate > 0) out.rate *= propDef('rate').mult;
    if (b.speed > 0) out.speed *= propDef('speed').mult;
    if (b.crit > 0) out.crit = 1;
    if (b.power > 0) { const d = propDef('power'); out.power *= d.mult; out.range *= d.rangeMul; }
    if (b.range > 0) out.range *= propDef('range').mult;
    if (b.double > 0) out.luck *= ITEM_TUNE.double.mult;
    if (b.luck > 0) out.luck *= propDef('luck').mult;
    /* 连斩「割意」临时增益 */
    if (r.embrace && r.embrace.left > 0) applyMods(out, r.embrace.mods);
    /* 技能树主动技能（如疾风步 / 引擎过载）的短时增益 */
    for (const sb of r.skillBuffs || []) if (sb.left > 0) applyMods(out, sb.mods);
    /* 道具草组合修正（三倍收益把 双倍×招财 的 ×4 压回 ×3 等） */
    for (const c of activeCombos(b)) applyMods(out, c.mods);
    /* V0.1.3 田庄养成：设施 / 草灵 / 声望被动 */
    const pk = r.perks;
    if (pk) {
      out.power *= pk.powerMul || 1;
      out.rate *= pk.rateMul || 1;
      out.speed *= pk.speedMul || 1;
      out.range *= pk.rangeMul || 1;
      out.luck *= pk.yieldMul || 1;
      if (pk.critAdd) out.crit = Math.min(1, (out.crit || 0) + pk.critAdd);
      if (pk.critMultAdd) out.critMult = (out.critMult || 2) + pk.critMultAdd;
      out.comboHold = (out.comboHold || 0) + (pk.comboHoldAdd || 0);
      out.propDurMul = (out.propDurMul || 1) * (pk.propDurMul || 1);
    }
    return out;
  }
  function applyMods(out, m) {
    if (!m) return;
    if (m.rateMul) out.rate *= m.rateMul;
    if (m.speedMul) out.speed *= m.speedMul;
    if (m.rangeMul) out.range *= m.rangeMul;
    if (m.powerMul) out.power *= m.powerMul;
    if (m.luckMul) out.luck *= m.luckMul;
    if (m.critAdd) out.crit = Math.min(0.95, (out.crit || 0) + m.critAdd);
    if (m.critMult) out.critMult = Math.max(out.critMult || 2, m.critMult);
    if (m.comboHold) out.comboHold = (out.comboHold || 0) + m.comboHold;
  }

  function activeBuffs() {
    if (!S.run) return [];
    const r = S.run;
    const list = [];
    for (const p of PROPS) {
      const left = r.buffs[p.buff] || 0;
      if (left > 0) list.push({ id: p.id, buff: p.buff, name: p.name, icon: p.icon, color: p.color, left });
    }
    if (r.buffs.double > 0) list.push({ id: 'double', buff: 'double', name: '双倍收益', icon: '📜', color: 0xffb347, left: r.buffs.double });
    if (r.whirl) list.push({ id: 'whirl', buff: 'whirl', name: '旋风清场', icon: '🌀', color: 0x7dd3fc, left: r.whirl.left });
    if (r.drone) list.push({ id: 'drone', buff: 'drone', name: '自动无人机', icon: '🛸', color: 0xa78bfa, left: r.drone.left });
    if (r.grav) list.push({ id: 'grav', buff: 'grav', name: '引力草球', icon: '🔮', color: 0x60a5fa, left: r.grav.left });
    if (r.scare) list.push({ id: 'scare', buff: 'scare', name: '稻草人', icon: '🪄', color: 0xfbbf24, left: r.scare.left });
    for (const c of activeCombos(r.buffs)) list.push({ id: c.id, buff: 'combo', name: '组合·' + c.name, icon: c.icon, color: 0x5eead4, left: null, combo: true });
    if (r.embrace && r.embrace.left > 0) list.push({ id: 'embrace', buff: 'embrace', name: r.embrace.name, icon: r.embrace.icon, color: 0xff9a4d, left: r.embrace.left });
    for (const sb of r.skillBuffs || []) if (sb.left > 0) list.push({ id: sb.id, buff: 'skill', name: sb.name, icon: sb.icon || '✨', color: 0x7dd3fc, left: sb.left });
    return list;
  }

  /* 当前主动技能状态（HUD 技能按钮 + E 键）：没有主动技能时返回 null */
  function activeSkill() {
    if (!S.active || !S.run || !S.stats) return null;
    const a = S.stats.active || S.run.active;
    if (!a) return null;
    const left = Math.max(0, S.run.skillCd || 0);
    return { id: a.id, name: a.name, icon: a.icon, desc: a.desc, type: a.active.type, cd: a.active.cd, cdLeft: left, ready: left <= 0.001 };
  }

  /* 释放主动技能（HUD 技能按钮 / 键盘 E / 触屏点按） */
  function useSkill() {
    if (!S.active || !S.run || S.blocks.size > 0) return { ok: false, msg: '当前不在对局中' };
    const r = S.run;
    const sk = activeSkill();
    if (!sk) return { ok: false, msg: '还没有主动技能：在工具技能树的特性节点里选择主动特性' };
    if (sk.cdLeft > 0.001) return { ok: false, msg: `${sk.icon} ${sk.name} 冷却中 ${sk.cdLeft.toFixed(1)} 秒` };
    const a = (S.stats.active || r.active).active;
    const st = effStats(), f = S.field, p = env.player.pos;
    const yaw = env.player.group ? env.player.group.rotation.y : 0;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    if (a.type === 'radial') {
      const rad = st.range * a.radiusMul;
      const res = f.harvest(p.x, p.z, rad, st.power * a.powerMul);
      env.fx.flashRing(p.x, p.z, rad, 0xffd75e, 0.5);
      env.fx.burst(p.x, p.z, 24, 100, 1.3);
      applyHarvest(res, { allowCrit: true });
    } else if (a.type === 'cone') {
      const rad = st.range * a.radiusMul;
      const res = f.harvestCone(p.x, p.z, yaw, (a.halfDeg || 55) * Math.PI / 180, rad, st.power * a.powerMul);
      env.fx.flashRing(p.x + dx * rad * 0.4, p.z + dz * rad * 0.4, rad * 0.7, 0xffd75e, 0.45);
      env.fx.burst(p.x + dx * rad * 0.4, p.z + dz * rad * 0.4, 20, 100, 1.3);
      applyHarvest(res, { allowCrit: true });
    } else if (a.type === 'line') {
      const len = st.range * a.lenMul, wid = st.range * a.widthMul;
      const res = f.harvestRect(p.x, p.z, dx, dz, len, wid, st.power * a.powerMul);
      env.fx.flashRing(p.x + dx * len * 0.45, p.z + dz * len * 0.45, wid * 0.6 + 0.4, 0xffd75e, 0.45);
      env.fx.burst(p.x + dx * len * 0.45, p.z + dz * len * 0.45, 20, 100, 1.3);
      applyHarvest(res, { allowCrit: true });
    } else if (a.type === 'buff') {
      r.skillBuffs.push({ id: sk.id, name: sk.name, icon: sk.icon, left: a.dur, mods: Object.assign({}, a.buffs) });
      env.fx.flashRing(p.x, p.z, 2.4, 0x7dd3fc, 0.55);
      env.fx.burst(p.x, p.z, 16, 103, 1.2);
      applyHarvest({ cut: [], partial: 0, props: [] }, {});
    }
    const cdEff = a.cd * ((r.perks && r.perks.skillCdMul) || 1);
    r.skillCd = cdEff; r.skillCdMax = cdEff; r.skillsUsed = (r.skillsUsed || 0) + 1;
    env.fx.floatText(p.x, 1.9, p.z, `${sk.icon} ${sk.name}！`, 'skill');
    if (env.audio.skillCast) env.audio.skillCast(a.type);
    else if (env.audio.skill) env.audio.skill();
    return { ok: true, msg: `${sk.name} 释放！`, skill: sk.id };
  }

  /* 当前工具基础动作（不占技能树；HUD 按钮 / 右键 / 空格触发） */
  function toolActionInfoNow() {
    if (!S.active || !S.run || !S.stats) return null;
    const a = TOOL_ACTIONS[S.stats.toolId];
    if (!a) return null;
    const left = Math.max(0, S.run.toolActionCd || 0);
    return { id: a.id, name: a.name, icon: a.icon, desc: a.desc, type: a.type, cd: a.cd, cdLeft: left, ready: left <= 0.001 };
  }
  function useToolAction() {
    if (!S.active || !S.run || S.blocks.size > 0) return { ok: false, msg: '当前不在对局中' };
    const r = S.run, a = TOOL_ACTIONS[S.stats.toolId];
    if (!a) return { ok: false, msg: '当前工具没有基础动作' };
    if ((r.toolActionCd || 0) > 0.001) return { ok: false, msg: `${a.icon} ${a.name} 冷却中 ${r.toolActionCd.toFixed(1)} 秒` };
    if (r.toolDash) return { ok: false, msg: '正在冲刺中' };
    const st = effStats(), f = S.field, p = env.player.pos;
    const yaw = env.player.group ? env.player.group.rotation.y : 0;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    if (a.type === 'radial') {
      const rad = st.range * a.radiusMul;
      applyHarvest(f.harvest(p.x, p.z, rad, st.power * a.powerMul), { allowCrit: true });
      env.fx.flashRing(p.x, p.z, rad, 0x7dd3fc, 0.45);
      env.fx.burst(p.x, p.z, 18, 3, 1.2);
    } else if (a.type === 'line') {
      const len = st.range * a.lenMul, wid = st.range * a.widthMul;
      applyHarvest(f.harvestRect(p.x, p.z, dx, dz, len, wid, st.power * a.powerMul), { allowCrit: true });
      env.fx.flashRing(p.x + dx * len * 0.45, p.z + dz * len * 0.45, wid * 0.6 + 0.35, 0x7dd3fc, 0.45);
      env.fx.burst(p.x + dx * len * 0.45, p.z + dz * len * 0.45, 18, 3, 1.2);
    } else if (a.type === 'twin') {
      const rad = st.range * a.radiusMul, off = st.range * a.sideMul;
      const sx = Math.cos(yaw) * off, sz = -Math.sin(yaw) * off;
      const p1 = f.harvest(p.x + sx, p.z + sz, rad, st.power * a.powerMul);
      const p2 = f.harvest(p.x - sx, p.z - sz, rad, st.power * a.powerMul);
      applyHarvest(p1, { allowCrit: true });
      applyHarvest(p2, { allowCrit: true });
      env.fx.flashRing(p.x + sx, p.z + sz, rad, 0xe9d5ff, 0.4);
      env.fx.flashRing(p.x - sx, p.z - sz, rad, 0xe9d5ff, 0.4);
      env.fx.burst(p.x + sx, p.z + sz, 12, 3, 1.1); env.fx.burst(p.x - sx, p.z - sz, 12, 3, 1.1);
    } else if (a.type === 'dash') {
      r.toolDash = { left: a.dur, dur: a.dur, dx, dz, radius: st.range * a.radiusMul, powerMul: a.powerMul, speedMul: a.speedMul, timer: 0.02 };
      env.fx.flashRing(p.x, p.z, 1.6, 0xfbbf24, 0.45);
    }
    r.toolActionCd = a.cd; r.toolActionsUsed = (r.toolActionsUsed || 0) + 1;
    env.fx.floatText(p.x, 1.85, p.z, `${a.icon} ${a.name}！`, 'skill');
    if (env.audio.skillCast) env.audio.skillCast(a.type === 'dash' ? 'buff' : (a.type === 'line' ? 'line' : 'radial'));
    else if (env.audio.skill) env.audio.skill();
    return { ok: true, msg: `${a.icon} ${a.name} 释放！`, action: a.id };
  }

  /* 使用道具栏第 slotIdx 格的一次性道具；dir 用于割草机选方向（缺省时由外部先进入选方向流程） */
  function useItem(save, slotIdx, dir) {
    if (!S.active || !save || !S.run) return { ok: false, msg: '当前不在对局中' };
    if (S.run.challenge && S.run.challenge.noItems) return { ok: false, msg: '本工坊挑战禁用一次性道具' };
    if (slotIdx < 0 || slotIdx >= ITEM_BAR_SLOTS) return { ok: false, msg: '没有这个道具栏位' };
    if (slotIdx >= (save.barSlots || ITEM_BAR_BASE_SLOTS)) return { ok: false, msg: `道具栏第 ${slotIdx + 1} 格尚未解锁` };
    const id = Array.isArray(save.itemBar) ? save.itemBar[slotIdx] : null;
    if (!id) return { ok: false, msg: `道具栏 ${slotIdx + 1} 格还是空的，去商店买道具并放进来` };
    const item = findItem(id);
    if (!item) return { ok: false, msg: '未知道具' };
    if (!((save.items && save.items[id]) > 0)) return { ok: false, msg: `${item.name} 用完了，去商店补货` };
    const f = S.field, r = S.run, p = env.player.pos;
    if (id === 'mower') {
      if (!dir || Math.hypot(dir.x || 0, dir.z || 0) < 0.01) return { ok: false, msg: '请选择割草机前进方向', needDir: true };
    }
    save.items[id] -= 1;
    r.itemsUsed++;
    if (id === 'lasher') {
      const yaw = env.player.group ? env.player.group.rotation.y : 0;
      const dx = dir ? dir.x : Math.sin(yaw), dz = dir ? dir.z : Math.cos(yaw);
      const l = Math.hypot(dx, dz) || 1;
      const t = ITEM_TUNE.lasher;
      const res = f.harvestRect(p.x, p.z, dx / l, dz / l, t.len, t.width, 1e9);
      env.fx.flashRing(p.x + dx / l * t.len * 0.45, p.z + dz / l * t.len * 0.45, t.width * 0.7, item.color, 0.5);
      env.fx.burst(p.x + dx / l * t.len * 0.45, p.z + dz / l * t.len * 0.45, 20, 20);
      env.fx.floatText(p.x, 1.7, p.z, '✴️ 强力镰光！', 'buff');
      applyHarvest(res, { allowCrit: false });
    } else if (id === 'double') {
      r.buffs.double = Math.max(r.buffs.double || 0, ITEM_TUNE.double.dur);
      env.fx.flashRing(p.x, p.z, 2.2, item.color, 0.6);
      env.fx.floatText(p.x, 1.7, p.z, '📜 双倍收益！', 'buff');
    } else if (id === 'whirl') {
      const t = ITEM_TUNE.whirl;
      r.whirl = { x: p.x, z: p.z, left: t.dur, timer: 0.05 };
      env.fx.flashRing(p.x, p.z, t.radius, item.color, 0.55);
      env.fx.floatText(p.x, 1.7, p.z, '🌀 旋风清场！', 'buff');
    } else if (id === 'mower') {
      const l = Math.hypot(dir.x, dir.z) || 1;
      const t = ITEM_TUNE.mower;
      r.mower = { x: p.x, z: p.z, dx: dir.x / l, dz: dir.z / l, left: t.dur, timer: 0.02 };
      env.fx.flashRing(p.x, p.z, t.radius, item.color, 0.55);
      env.fx.floatText(p.x, 1.7, p.z, '🚜 小型割草机出发！', 'buff');
    } else if (id === 'drone') {
      const t = ITEM_TUNE.drone;
      r.drone = { ang: env.player.group ? env.player.group.rotation.y : 0, left: t.dur, timer: 0.05 };
      env.fx.flashRing(p.x, p.z, 2.2, item.color, 0.55);
      env.fx.floatText(p.x, 1.7, p.z, '🛸 自动无人机就位！', 'buff');
    } else if (id === 'grav') {
      const t = ITEM_TUNE.grav;
      r.grav = { x: p.x, z: p.z, left: t.dur, timer: 0.05 };
      env.fx.flashRing(p.x, p.z, t.radius, item.color, 0.6);
      env.fx.floatText(p.x, 1.7, p.z, '🔮 引力草球展开！', 'buff');
    } else if (id === 'scarecrow') {
      const t = ITEM_TUNE.scarecrow;
      r.scare = { x: p.x, z: p.z, left: t.dur, timer: 0.1 };
      env.fx.flashRing(p.x, p.z, t.radius, item.color, 0.55);
      env.fx.floatText(p.x, 1.7, p.z, '🪄 稻草人开始自动收割！', 'buff');
    }
    if (env.audio.item) env.audio.item(id);
    else if (env.audio.buff) env.audio.buff();
    if (env.unlockCodex) env.unlockCodex('items', id, S.mode, item.name);
    checkCombos();
    if (S.mode === 'xp') { if (env.persistXp) env.persistXp(); } else if (env.persistCoin) env.persistCoin();
    return { ok: true, msg: `已使用 ${item.name}`, item: item.id };
  }

  function startRun(mode, field, opts = {}) {
    S.mode = mode; S.field = field; S.active = true; S.t = 0; S.blocks.clear();
    currentChoices = null;
    const base = blankRun();
    const season = opts.season || seasonOf(new Date());
    const weather = opts.weather || rollWeather(Math.random);
    S.season = season; S.weather = weather;
    if (mode === 'coin') {
      S.diff = null; S.duration = 0; S.timeLeft = 0;
      S.run = Object.assign(base, {
        coins: 0, cuts: 0, golds: 0, totalYield: 0, swings: 0,
        comboBonus: 0, comboHold: 0, season, weather
      });
      S.stats = computeCoinStats(getCoinSave());
    } else {
      const xs = getXpSave();
      const diff = findXpDiff(xs.diff);
      S.diff = diff; S.duration = xs.duration; S.timeLeft = xs.duration;
      const toolId = xs.tool || 'sickle';
      /* 经验玩法也接入工具技能树：经验存档记自己的工具等级（初始 Lv1 → 1 点），开局把已点亮节点的加成并入本局成长 */
      const sk = skillMods(xs, toolId);
      S.run = Object.assign(base, {
        xp: 0, level: 1, need: xpNeed(1), pendingChoices: 0, totalYield: 0, cuts: 0, golds: 0, swings: 0,
        toolId,
        rateMul: sk.rateMul, rangeMul: sk.rangeMul, powerMul: sk.powerMul, powerAdd: 0,
        speedMul: sk.speedMul, critAdd: sk.critAdd, critMult: sk.critMult, xpMul: 1,
        comboBonus: sk.comboBonus, comboHold: sk.comboHold,
        luckMul: sk.luckMul, dropAdd: sk.dropAdd, propDurMul: sk.propDurMul,
        active: sk.active, skills: sk, skill: sk, season, weather
      });
      S.stats = computeXpStats(S.run, xs);
    }
    const f = field;
    S.run.perks = opts.perks || null;
    S.run.initialTotal = Math.max(1, f.total || f.count || 1);
    S.run.customMapId = opts.customMapId || null;
    S.run.customMapName = opts.customMapName || null;
    S.run.secret = null; S.run.secretMilestone = 0; S.run.secretUsed = false; S.run.secretBless = false;
    S.run.secretWins = 0;
    S.run.windmillTimer = S.run.perks && S.run.perks.windmillEvery ? S.run.perks.windmillEvery : 0;
    /* 工坊挑战规则：限时 / 禁用道具（天气由 main 在开局前定型） */
    const ch = opts.challenge || null;
    S.run.challenge = ch ? { time: ch.time || 0, noItems: !!ch.noItems } : null;
    if (ch && ch.time > 0) {
      S.duration = ch.time; S.timeLeft = ch.time;
    }
    S.run.weatherNote = weather.rule || ((weather.icon || '') + weather.name);
    S.run.toolActionCd = 0; S.run.toolDash = null;
    S.run.lightningTimer = 8 + Math.random() * 4;
    env.player.setTool(S.stats.toolId);
    env.player.setRange(S.stats.range);
    env.player.setRangeVisible(true);
    env.player.triggerSwing(S.stats.rate);
    f.setFog(weather.fogNear, weather.fogFar, 0x0c1512);
    if (f.setWind) f.setWind(weather.windMul || 1);
    env.audio.setCombo && env.audio.setCombo(0);
    if (env.audio.startRun) env.audio.startRun(mode);
    /* 开局提示本局天气专属规则与工具动作（不阻塞对局） */
    if (ch && ch.time > 0) env.fx.floatText(env.player.pos.x, 2.6, env.player.pos.z, `⏱ 工坊挑战：限时 ${ch.time} 秒${ch.noItems ? ' · 禁用道具' : ''}`, 'boss');
    else env.fx.floatText(env.player.pos.x, 2.6, env.player.pos.z, `${weather.icon} ${weather.rule || weather.name}`, 'buff');
  }

  function addXp(amount) {
    if (S.mode !== 'xp') return;
    const r = S.run;
    r.xp += amount;
    let up = false, gained = 0;
    while (r.xp >= r.need) {
      r.xp -= r.need; r.level += 1; r.need = xpNeed(r.level); r.pendingChoices += 1; up = true; gained += 1;
    }
    if (up) {
      /* 每次升级：该工具在经验存档里的等级 +1（技能点 +1） */
      const xs = getXpSave();
      if (!xs.tools) xs.tools = {};
      xs.tools[r.toolId] = Math.min(TOOL_MAX_LV, (xs.tools[r.toolId] || 1) + gained);
      if (env.persistXp) env.persistXp();
      env.audio.levelUp();
      env.fx.floatText(env.player.pos.x, 1.5, env.player.pos.z, '升级! Lv' + r.level + '（技能点 +' + gained + '）', 'lvup');
    }
    if (r.pendingChoices > 0 && !S.blocks.has('levelup')) {
      S.blocks.add('levelup');
      currentChoices = rollChoices(r);
      env.onLevelUp(currentChoices);
    }
  }

  /* 草王多阶段：≤66% 进入二阶段（震地冲击），≤33% 进入三阶段（狂暴：加速 / 再生 / 赏金 +20%）；不额外堆血量 */
  function syncBossPhase(b) {
    if (!b || !b.alive) return;
    const ratio = b.hp / Math.max(1, b.maxHp);
    const np = ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1;
    const old = b.gamePhase || 1;
    if (np <= old) return;
    b.gamePhase = np;
    b.phase = np;
    const r = S.run;
    if (np >= 2) r.bossShockTimer = 1.4;
    env.fx.flashRing(b.x, b.z, 3.6, np === 3 ? 0xff3b5c : 0xffa94d, 0.75);
    env.fx.burst(b.x, b.z, 26, 102, 1.8);
    env.fx.sparkle(b.x, b.z, np === 3 ? 0xff3b5c : 0xffa94d, 22, 1.5);
    env.fx.floatText(b.x, 2.8, b.z, np === 3 ? '👑 草王进入第三阶段·狂暴！加速 / 再生 / 赏金 +20%' : '👑 草王进入第二阶段·震地冲击！近身会被减速并打断连斩', 'boss');
    if (env.audio.bossSpawn) env.audio.bossSpawn(); else if (env.audio.boss) env.audio.boss();
  }
  function grantBossCore(affix, x, z) {
    let cid = affix && affix.id;
    if (!(cid in CORE_BONUS)) {
      const pool = Object.keys(CORE_BONUS);
      cid = pool[Math.floor(Math.random() * pool.length)];
    }
    const m = env.getMeta ? env.getMeta() : null;
    if (m) { grantCore(m, cid); if (env.persistMeta) env.persistMeta(); }
    const cb = CORE_BONUS[cid];
    S.run.coresGained = S.run.coresGained || [];
    S.run.coresGained.push(cid);
    if (cb) env.fx.floatText(x, 3.0, z, `💎 掉落词缀核心：${cb.icon} ${cb.name}（${cb.desc}）`, 'boss');
    return cid;
  }

  /* 奖励/拾取结算：割断草丛、道具草、草王 */
  function applyHarvest(res, opts = {}) {
    const f = S.field, st = effStats(), r = S.run;
    const p = env.player.pos;

    /* 道具草：收走并触发短时增益 */
    if (res.props && res.props.length) {
      for (const pi of res.props) {
        const pd = f.props[pi];
        if (!pd) continue;
        const def = pd.prop;
        const dur = def.dur * (st.propDurMul || 1);
        r.buffs[def.buff] = Math.max(r.buffs[def.buff] || 0, dur);
        r.props++;
        const label = def.buff === 'crit' ? '必定暴击' : def.buff === 'luck' ? '收益翻倍' : def.buff === 'rate' ? '攻速暴涨'
          : def.buff === 'speed' ? '移速暴涨' : def.buff === 'range' ? '割幅扩大' : '割力割幅暴涨';
        env.fx.flashRing(pd.x, pd.z, 2.2, def.color, 0.65);
        env.fx.burst(pd.x, pd.z, 10, 3);
        env.fx.floatText(pd.x, 1.35, pd.z, `${def.icon} ${def.name}！${label}`, 'buff');
        if (env.audio.prop) env.audio.prop(def.buff);
        else env.audio.buff();
        if (env.unlockCodex) env.unlockCodex('props', def.id, S.mode, def.name);
      }
    }

    if (res.cut && res.cut.length > 0) {
      const isCrit = opts.allowCrit ? (Math.random() < st.crit) : false;
      r.cuts += res.cut.length;
      let sum = 0;
      let firstKind = f.kind[res.cut[0]];
      const seenKinds = new Set();
      for (const i of res.cut) {
        const kd = KINDS[f.kind[i]];
        sum += kd.yieldMul * f.yieldMul;
        if (kd.id === 3) r.golds++;
        if (!seenKinds.has(kd.id)) {
          seenKinds.add(kd.id);
          if (env.unlockCodex) env.unlockCodex('kinds', String(kd.id), S.mode, kd.name);
        }
      }
      r.combo = Math.min(COMBO_MAX_COUNT, r.combo + res.cut.length);
      r.comboTimer = COMBO_HOLD + (st.comboHold || 0);
      if (r.combo > r.maxCombo) r.maxCombo = r.combo;
      /* 连斩奖励「割意」：50 连斩 → 割意，100 连斩 → 割意·狂 */
      const embIdx = comboEmbraceIndex(r.combo);
      if (embIdx > r.comboMark) {
        for (let k = r.comboMark + 1; k <= embIdx; k++) {
          const e = COMBO_EMBRACE[k - 1];
          r.embrace = { tier: k, id: e.id, name: e.name, icon: e.icon, left: e.dur, dur: e.dur, mods: e.mods };
          env.fx.sparkle(p.x, p.z, k >= 2 ? 0xff7a45 : 0xffd75e, 24, 1.4);
          env.fx.flashRing(p.x, p.z, 2.6 + k * 0.6, k >= 2 ? 0xff7a45 : 0xffd75e, 0.55);
          env.fx.floatText(p.x, 2.0, p.z, `${e.icon} ${e.name}！` + (k >= 2 ? '移速↑ 攻速↑ 割幅↑' : '移速↑ 攻速↑'), 'embrace');
        }
        r.comboMark = embIdx;
        if (env.audio.embrace) env.audio.embrace(embIdx);
      }
      env.audio.setCombo && env.audio.setCombo(r.combo);
      env.audio.cut && env.audio.cut(res.cut.length);
      const mult = 1 + r.combo * COMBO_STEP * (1 + (st.comboBonus || 0));
      let gained = sum * mult * st.luck;
      if (isCrit) gained *= (st.critMult || 2);
      if (r.secretBless) gained *= 1.3;
      if (r.secret && r.secret.phase === 'active' && r.secret.type === 'gold') gained *= 2;
      if (S.mode === 'coin') {
        r.coins += gained;
        r.totalYield += gained;
      } else {
        r.totalYield += gained * st.xpMul;
        addXp(gained * st.xpMul * XP_GAIN);
      }
      if (opts.ring) {
        env.fx.flashRing(p.x, p.z, st.range * 0.9, isCrit ? 0xffb347 : 0xbfe86a, 0.22);
        env.fx.burst(p.x, p.z, Math.min(8, 2 + Math.floor(res.cut.length / 3)), res.cut.length >= 6 ? (isCrit ? 3 : 1) : firstKind);
      }
      if (res.golds > 0) env.audio.gold();
      if (isCrit) env.audio.crit();
      if (r.secret && r.secret.phase === 'active') {
        if (r.secret.type === 'gold' || r.secret.type === 'clear') r.secret.cuts = (r.secret.cuts || 0) + res.cut.length;
        updateSecretProgress();
      }
    }

    /* 草王：命中掉血 / 阶段切换 / 割倒发赏金 + 掉落核心 + 必掉道具草 */
    if (res.boss && res.boss.hit) {
      const b = res.boss;
      const fb = f.boss;
      const phase = (fb && fb.gamePhase) || 1;
      if (b.killed) {
        r.kings = (r.kings || 0) + 1; r.bossKills = (r.bossKills || 0) + 1;
        const affix = (f.boss && f.boss.affix) || null;
        const se = S.season || seasonOf(new Date());
        const phaseMul = phase >= 3 ? 1.2 : 1;
        const rewardMul = (affix ? affix.rewardMul : 1) * (se.kingRewardMul || 1) * ((r.perks && r.perks.kingRewardMul) || 1) * phaseMul;
        let reward;
        if (S.mode === 'coin') {
          reward = Math.max(KING.rewardMin, Math.round(r.coins * KING.rewardRate * rewardMul));
          r.coins += reward; r.totalYield += reward;
        } else {
          reward = Math.max(KING.rewardMin, Math.round(r.totalYield * KING.rewardRate * rewardMul));
          r.totalYield += reward;
          addXp(reward * st.xpMul * XP_GAIN);
        }
        r.bossReward = (r.bossReward || 0) + reward;
        if (affix && env.unlockCodex) env.unlockCodex('kings', affix.id, S.mode, (affix.mist ? '雾隐' : '') + affix.name + '草王');
        const dropN = affix && affix.dropProps ? affix.dropProps : KING.dropProps;
        const drop = f.dropProps ? f.dropProps(b.x, b.z, dropN) : [];
        const coreId = grantBossCore(affix, b.x, b.z);
        env.fx.flashRing(b.x, b.z, 3.2, 0xff4d6d, 0.7);
        env.fx.burst(b.x, b.z, 40, 102, 2.0);
        env.fx.sparkle(b.x, b.z, 0xff4d6d, 32, 1.8);
        env.fx.floatText(b.x, 2.5, b.z, `👑 ${affix ? (affix.mist ? '雾隐' : '') + affix.name + '草王' : '草王'}倒下！+${fmtNum(reward)} 掉出 ${drop.length} 个道具草`, 'boss');
        if (env.audio.bossDown) env.audio.bossDown();
        else env.audio.clear && env.audio.clear();
        return;
      } else {
        env.fx.burst(b.x, b.z, 10, 102, 1.2);
        env.fx.floatText(b.x, 2.3, b.z, `👑 草王 ${Math.max(1, Math.ceil(b.hp / b.maxHp * 100))}%`, 'boss');
        env.audio.boss && env.audio.boss();
        if (fb) syncBossPhase(fb);
      }
    }
  }

  /* 道具草组合检测：新触发的组合 → 音效 / 特效 / 飘字，并累计触发次数 */
  function checkCombos() {
    const r = S.run;
    if (!r) return;
    const cur = activeCombos(r.buffs);
    for (const c of cur) {
      if (!r.combosOn.includes(c.id)) {
        r.comboTrig = (r.comboTrig || 0) + 1;
        const p = env.player.pos;
        env.fx.sparkle(p.x, p.z, 0x5eead4, 20, 1.3);
        env.fx.burst(p.x, p.z, 18, 103, 1.4);
        env.fx.floatText(p.x, 2.05, p.z, `${c.icon} 组合·${c.name}！${c.desc.split('，')[0]}`, 'combo');
        env.audio.chain && env.audio.chain();
        if (env.unlockCodex) env.unlockCodex('combos', c.id, S.mode, c.name);
      }
    }
    r.combosOn = cur.map(c => c.id);
  }

  function doSwing() {
    const f = S.field, st = effStats(), r = S.run;
    const p = env.player.pos;
    const res = f.harvest(p.x, p.z, st.range, st.power);
    r.swings++;
    env.player.triggerSwing(st.rate);
    env.audio.swing();
    applyHarvest(res, { allowCrit: true, ring: true });
    /* 疾风镰分支：每 N 次挥割追加一次全向镰风 */
    if (r.pulseSwings && S.active && S.blocks.size === 0) {
      r.swingCount = (r.swingCount || 0) + 1;
      if (r.swingCount >= r.pulseSwings.every) {
        r.swingCount = 0;
        firePulse(r.pulseSwings, '镰风');
      }
    }
  }

  /* 进化分支的自动技能（周期释放 / 挥割计数触发）以及普通自动脉冲 */
  function firePulse(def, label) {
    const f = S.field, st = effStats(), r = S.run, p = env.player.pos;
    if (!f || !S.active) return;
    const yaw = env.player.group ? env.player.group.rotation.y : 0;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    let res;
    if (def.shape === 'line') {
      const len = st.range * def.lenMul, wid = st.range * def.widthMul;
      res = f.harvestRect(p.x, p.z, dx, dz, len, wid, st.power * def.powerMul);
      env.fx.flashRing(p.x + dx * len * 0.45, p.z + dz * len * 0.45, wid * 0.6 + 0.4, 0x84cc16, 0.4);
    } else {
      const rad = st.range * def.radiusMul;
      res = f.harvest(p.x, p.z, rad, st.power * def.powerMul);
      env.fx.flashRing(p.x, p.z, rad, 0x84cc16, 0.4);
    }
    env.fx.burst(p.x, p.z, 12, 3, 1.1);
    env.fx.floatText(p.x, 1.75, p.z, '🌀 ' + (label || '连携斩') + '！', 'buff');
    if (env.audio.pulse) env.audio.pulse();
    applyHarvest(res, { allowCrit: true });
  }

  /* 一次性道具的持续效果：旋风（定点）、无人机（绕人）、小型割草机（直线冲刺） */
  function updateItems(dt, st) {
    const f = S.field, r = S.run, p = env.player.pos;
    /* 推草机组合：每 0.5 秒在脚下自动割一圈 */
    if (r.combosOn.includes('weed_mower') && S.active && S.blocks.size === 0) {
      r.pushTimer -= dt;
      let pg = 0;
      while (r.pushTimer <= 0 && pg++ < 4 && S.active && S.blocks.size === 0) {
        r.pushTimer += 0.5;
        const res = f.harvest(p.x, p.z, st.range * 0.9, st.power * 0.9);
        env.fx.flashRing(p.x, p.z, st.range * 0.9, 0xf472b6, 0.14);
        applyHarvest(res, { allowCrit: false });
      }
    } else r.pushTimer = 0;
    if (r.whirl) {
      const w = r.whirl, t = ITEM_TUNE.whirl;
      w.left -= dt; w.timer -= dt;
      let guard = 0;
      while (w.timer <= 0 && guard++ < 6 && S.active && S.blocks.size === 0) {
        w.timer += t.tick;
        const res = f.harvest(w.x, w.z, t.radius, st.power * t.powerMul);
        env.fx.flashRing(w.x, w.z, t.radius * 0.9, t.fxColor, 0.12);
        applyHarvest(res, { allowCrit: false });
      }
      if (S.active && w.left <= 0) r.whirl = null;
    }
    if (!S.active || S.blocks.size > 0) return;
    if (r.drone) {
      const d = r.drone, t = ITEM_TUNE.drone;
      d.left -= dt; d.ang += 2.4 * dt; d.timer -= dt;
      const dx = p.x + Math.cos(d.ang) * t.orbitR, dz = p.z + Math.sin(d.ang) * t.orbitR;
      let guard = 0;
      while (d.timer <= 0 && guard++ < 6 && S.active && S.blocks.size === 0) {
        d.timer += t.tick;
        const res = f.harvest(dx, dz, t.radiusCut, st.power * t.powerMul);
        env.fx.flashRing(dx, dz, t.radiusCut, t.fxColor, 0.14);
        applyHarvest(res, { allowCrit: false });
      }
      if (S.active && d.left <= 0) r.drone = null;
    }
    if (!S.active || S.blocks.size > 0) return;
    if (r.mower) {
      const m = r.mower, t = ITEM_TUNE.mower;
      m.left -= dt; m.x += m.dx * t.speed * dt; m.z += m.dz * t.speed * dt; m.timer -= dt;
      let guard = 0;
      while (m.timer <= 0 && guard++ < 8 && S.active && S.blocks.size === 0) {
        m.timer += t.tick;
        const res = f.harvest(m.x, m.z, t.radius, st.power * t.powerMul);
        env.fx.flashRing(m.x, m.z, t.radius * 0.85, t.fxColor, 0.16);
        applyHarvest(res, { allowCrit: false });
      }
      const lim = f.half + 0.5;
      if (S.active && (m.left <= 0 || Math.abs(m.x) > lim || Math.abs(m.z) > lim)) {
        env.fx.floatText(Math.max(-f.half, Math.min(f.half, m.x)), 1.2, Math.max(-f.half, Math.min(f.half, m.z)), m.left <= 0 ? '🚜 电量耗尽' : '🚜 割草机离场', 'lvup');
        r.mower = null;
      }
    }
    if (!S.active || S.blocks.size > 0) return;
    if (r.grav) {
      const g = r.grav, t = ITEM_TUNE.grav;
      g.left -= dt; g.timer -= dt;
      let guard = 0;
      while (g.timer <= 0 && guard++ < 6 && S.active && S.blocks.size === 0) {
        g.timer += t.tick;
        const res = f.harvest(g.x, g.z, t.radius, st.power * t.powerMul);
        env.fx.flashRing(g.x, g.z, t.radius * 0.95, t.fxColor, 0.12);
        applyHarvest(res, { allowCrit: false });
      }
      if (S.active && g.left <= 0) r.grav = null;
    }
    if (!S.active || S.blocks.size > 0) return;
    if (r.scare) {
      const sc = r.scare, t = ITEM_TUNE.scarecrow;
      sc.left -= dt; sc.timer -= dt;
      let guard = 0;
      while (sc.timer <= 0 && guard++ < 6 && S.active && S.blocks.size === 0) {
        sc.timer += t.tick;
        const res = f.harvest(sc.x, sc.z, t.radius, st.power * t.powerMul);
        env.fx.flashRing(sc.x, sc.z, t.radius * 0.9, t.fxColor, 0.14);
        applyHarvest(res, { allowCrit: false });
      }
      if (S.active && sc.left <= 0) r.scare = null;
    }
  }

  /* 草王刷新：已割 ≥ KING.spawnAt(80%) 必刷 1 株；经验玩法里被割倒后 BOSS_RESPAWN_XP 秒可再刷；随机携带 1 个词缀 */
  function maybeSpawnBoss() {
    const f = S.field, r = S.run;
    if (!f || !f.spawnBoss) return;
    const ratio = (f.total - f.remaining) / f.total;
    if (ratio < KING.spawnAt - 1e-9) return;
    if (f.boss && f.boss.alive) return;
    let spawned = false;
    if (!r.bossSpawned) {
      const b = f.spawnBoss();
      if (b) { r.bossSpawned = true; r.lastBossAt = S.t; spawned = true; }
    } else if (S.mode === 'xp' && S.t - r.lastBossAt >= BOSS_RESPAWN_XP) {
      const b = f.spawnBoss();
      if (b) { r.lastBossAt = S.t; spawned = true; }
    }
    if (!spawned) return;
    const b = f.boss;
    const weather = S.weather || findWeather('clear');
    const baseAff = KING_AFFIXES[Math.floor(Math.random() * KING_AFFIXES.length)];
    /* 雾天：草王变为「雾隐」形态——保留原词缀，额外多掉 1 个道具草、赏金 ×1.1 */
    const affix = weather.id === 'dusk'
      ? { ...baseAff, name: baseAff.name, dropProps: (baseAff.dropProps || KING.dropProps) + 1, rewardMul: (baseAff.rewardMul || 1) * 1.1, mist: true }
      : baseAff;
    b.affix = affix;
    b.maxHp = Math.max(1, Math.round(KING.hp * (affix.hpMul || 1)));
    b.hp = b.maxHp;
    b.gamePhase = 1; b.phase = 1;
    if (affix.id === 'swift' && env.unlockCodex) env.unlockCodex('kings', 'swift', S.mode, '疾行草王');
    onBossSpawn(b);
  }
  function onBossSpawn(b) {
    const affix = b.affix || KING_AFFIXES[0];
    /* 自动使用双倍收益卷轴：存档开启后，草王现身时自动消耗 1 张（需放在已解锁道具栏内） */
    const r = S.run;
    const save = S.mode === 'xp' ? getXpSave() : getCoinSave();
    if (save && save.autoDouble && (save.items && save.items.double) > 0 && r.buffs.double <= 0) {
      const bar = Array.isArray(save.itemBar) ? save.itemBar : [];
      const idx = bar.indexOf('double');
      if (idx >= 0 && idx < (save.barSlots || ITEM_BAR_BASE_SLOTS)) {
        save.items.double -= 1; r.buffs.double = ITEM_TUNE.double.dur; r.itemsUsed++;
        if (S.mode === 'xp') { if (env.persistXp) env.persistXp(); } else if (env.persistCoin) env.persistCoin();
        env.fx.floatText(env.player.pos.x, 1.9, env.player.pos.z, '📜 自动双倍收益！', 'buff');
        if (env.audio.item) env.audio.item('double');
        else if (env.audio.buff) env.audio.buff();
        checkCombos();
      }
    }
    env.fx.flashRing(b.x, b.z, 3.0, 0xff4d6d, 0.65);
    env.fx.burst(b.x, b.z, 28, 102, 1.6);
    env.fx.sparkle(b.x, b.z, 0xff4d6d, 20, 1.5);
    env.fx.floatText(b.x, 2.6, b.z, `👑 ${affix.name}草王现身！${affix.desc}`, 'boss');
    if (env.audio.bossSpawn) env.audio.bossSpawn();
    else env.audio.boss && env.audio.boss();
  }

  /* ---------- V0.1.3 草丛秘境奇遇 ---------- */
  function spawnSecretPortal() {
    if (!S.active || !S.run) return false;
    const r = S.run, f = S.field, p = env.player.pos;
    if (r.secretUsed || r.secret) return false;
    const ang = Math.random() * Math.PI * 2;
    const lim = f.half - 1;
    let x = Math.max(-lim, Math.min(lim, p.x + Math.cos(ang) * 1.55));
    let z = Math.max(-lim, Math.min(lim, p.z + Math.sin(ang) * 1.55));
    /* 靠边时夹紧可能把门刷到脚下导致瞬间进入：距离过近就改放到朝田中心一侧 */
    if (Math.hypot(x - p.x, z - p.z) < 1.4) {
      x = Math.max(-lim, Math.min(lim, p.x + (p.x > 0 ? -1 : 1) * 1.65));
      z = Math.max(-lim, Math.min(lim, p.z + (p.z > 0 ? -1 : 1) * 1.65));
    }
    r.secretUsed = true;
    r.secret = { phase: 'portal', x, z, left: 12, fxT: 0 };
    env.fx.flashRing(x, z, 1.3, 0xa78bfa, 0.6);
    env.fx.sparkle(x, z, 0xa78bfa, 20, 1.4);
    env.fx.floatText(x, 2.0, z, '🌀 秘境传送门开启！12 秒内靠近进入', 'boss');
    if (env.audio.secretPortal) env.audio.secretPortal();
    else env.audio.chain && env.audio.chain();
    return true;
  }
  function enterSecret(forceType) {
    const r = S.run, f = S.field, p = env.player.pos;
    if (!S.active || !r) return null;
    const def = (forceType && SECRET_GAMES.find(x => x.id === forceType)) || SECRET_GAMES[Math.floor(Math.random() * SECRET_GAMES.length)];
    let need = def.need;
    if (def.id === 'combo') need = Math.min(def.need, Math.max(20, Math.floor(r.initialTotal * 0.2)));
    else need = Math.min(def.need, Math.max(10, Math.floor(r.initialTotal * 0.15)));
    r.secret = { phase: 'active', type: def.id, name: def.name, icon: def.icon, need, have: 0, cuts: 0, left: def.time, time: def.time };
    env.fx.flashRing(p.x, p.z, 2.6, 0xa78bfa, 0.65);
    env.fx.sparkle(p.x, p.z, 0xa78bfa, 26, 1.5);
    env.fx.floatText(p.x, 2.2, p.z, `🌀 秘境·${def.name}：${def.time} 秒内 ${def.id === 'combo' ? '连斩达到 ' + need : '割 ' + need + ' 丛'}`, 'boss');
    if (env.audio.secretEnter) env.audio.secretEnter();
    else env.audio.levelUp && env.audio.levelUp();
    return r.secret;
  }
  function openSecretReward() {
    const r = S.run;
    if (!r || !r.secret) return;
    const sec = r.secret;
    sec.phase = 'reward'; sec.left = 0;
    const coinChoice = S.mode === 'coin'
      ? { id: 'coins', name: '草币宝藏', icon: '🪙', desc: '立刻获得 1500 草币' }
      : { id: 'coins', name: '分数宝藏', icon: '✨', desc: '立刻获得 1500 分' };
    sec.choices = [
      { id: 'bless', name: '丰收祝福', icon: '🌟', desc: '本局后续收益 +30%' },
      coinChoice,
      { id: 'dust', name: '星屑结晶', icon: '✦', desc: '立刻获得 40 星屑（账号通用）' }
    ];
    S.blocks.add('secret');
    env.fx.flashRing(env.player.pos.x, env.player.pos.z, 3.0, 0xffd75e, 0.7);
    env.fx.sparkle(env.player.pos.x, env.player.pos.z, 0xffd75e, 28, 1.6);
    env.audio.levelUp && env.audio.levelUp();
    if (env.onSecretReward) env.onSecretReward(sec.choices, { type: sec.type, name: sec.name, icon: sec.icon, need: sec.need });
  }
  function chooseSecret(index) {
    const r = S.run;
    if (!S.active || !r || !r.secret || r.secret.phase !== 'reward') return { ok: false, msg: '当前没有待选的秘境奖励' };
    const c = (r.secret.choices || [])[index];
    if (!c) return { ok: false, msg: '没有这个奖励' };
    const p = env.player.pos;
    if (c.id === 'bless') {
      r.secretBless = true;
      env.fx.floatText(p.x, 2.0, p.z, '🌟 丰收祝福：本局后续收益 +30%', 'buff');
    } else if (c.id === 'coins') {
      if (S.mode === 'coin') { r.coins += 1500; r.totalYield += 1500; }
      else { r.totalYield += 1500; }
      env.fx.floatText(p.x, 2.0, p.z, `${c.icon} ${c.name}！+1500`, 'buff');
    } else if (c.id === 'dust') {
      const xs = getXpSave();
      xs.dust = (xs.dust || 0) + 40;
      if (env.persistXp) env.persistXp();
      env.fx.floatText(p.x, 2.0, p.z, '✦ 星屑结晶！+40 星屑', 'buff');
    }
    r.secretWins = (r.secretWins || 0) + 1;
    if (env.getMeta) {
      const m = env.getMeta();
      if (m && m.stats) m.stats.secretDone = (m.stats.secretDone || 0) + 1;
      if (env.persistMeta) env.persistMeta();
    }
    S.blocks.delete('secret');
    r.secret = null;
    if (S.mode === 'xp') { if (env.persistXp) env.persistXp(); } else if (env.persistCoin) env.persistCoin();
    if (env.audio.secretWin) env.audio.secretWin();
    else env.audio.buff && env.audio.buff();
    return { ok: true, msg: `秘境奖励：${c.name}`, choice: c.id };
  }
  function updateSecretProgress() {
    const r = S.run;
    if (!r || !r.secret || r.secret.phase !== 'active') return false;
    const sec = r.secret;
    if (sec.type === 'combo') sec.have = Math.max(sec.have, r.combo);
    else sec.have = Math.min(sec.need, sec.cuts || 0);
    if (sec.have >= sec.need) { openSecretReward(); return true; }
    return false;
  }
  function handleSecretTimers(dt) {
    const r = S.run, sec = r && r.secret, p = env.player.pos;
    if (!sec) return;
    if (sec.phase === 'portal') {
      sec.left -= dt;
      sec.fxT = (sec.fxT || 0) + dt;
      if (sec.fxT >= 0.45) { sec.fxT = 0; env.fx.flashRing(sec.x, sec.z, 1.3, 0xa78bfa, 0.35); }
      const dx = p.x - sec.x, dz = p.z - sec.z;
      if (dx * dx + dz * dz < 1.35 * 1.35) { enterSecret(); return; }
      if (sec.left <= 0) {
        r.secret = null;
        env.fx.floatText(p.x, 1.8, p.z, '🌀 秘境传送门消失了', 'lvup');
      }
    } else if (sec.phase === 'active') {
      sec.left -= dt;
      if (sec.left <= 0) {
        r.secret = null;
        env.fx.floatText(p.x, 1.9, p.z, '⌛ 秘境挑战超时（不扣原局收益）', 'lvup');
        if (env.audio.secretFail) env.audio.secretFail();
        else env.audio.comboBreak && env.audio.comboBreak();
      }
    }
  }
  function checkSecretMilestones() {
    const f = S.field, r = S.run;
    if (!f || !r || r.secretUsed || r.secret) return;
    const ratio = (f.total - f.remaining) / Math.max(1, f.total);
    while (r.secretMilestone < 6 && ratio >= (r.secretMilestone + 1) * 0.15 - 1e-9) {
      r.secretMilestone++;
      if (Math.random() < 0.4) { spawnSecretPortal(); break; }
    }
  }

  function step(dt, move) {
    if (!S.active || S.blocks.size > 0) return;
    const st = effStats(), f = S.field, r = S.run;
    for (const k in r.buffs) if (r.buffs[k] > 0) r.buffs[k] = Math.max(0, r.buffs[k] - dt);
    S.t += dt;
    /* 本局曲线采样（每 1 秒 1 点）：草币 / 得分、连斩、累计割草，用于结算图与历史趋势 */
    r.timelineAcc = (r.timelineAcc || 0) + dt;
    if (r.timelineAcc >= 1) {
      r.timelineAcc = 0;
      r.timeline.push({
        t: Math.round(S.t),
        v: Math.floor(S.mode === 'coin' ? r.coins : r.totalYield),
        combo: r.combo, cuts: r.cuts
      });
      if (r.timeline.length > 600) r.timeline.shift();
    }
    /* 草王词缀：再生回血 / 疾行缓慢追人 */
    if (f && f.boss && f.boss.alive && f.boss.affix) {
      const b = f.boss, af = b.affix, p0 = env.player.pos;
      const gp = b.gamePhase || 1;
      if (af.regen) b.hp = Math.min(b.maxHp, b.hp + af.regen * dt);
      if (gp >= 3) b.hp = Math.min(b.maxHp, b.hp + 0.8 * dt);
      const moveSpd = (af.speed || 0) + (gp >= 3 ? 0.55 : 0);
      if (moveSpd > 0) {
        const ddx = p0.x - b.x, ddz = p0.z - b.z, dist = Math.hypot(ddx, ddz);
        if (dist > 1.1) {
          const mv = Math.min(dist - 1.1, moveSpd * dt);
          b.x += ddx / dist * mv; b.z += ddz / dist * mv;
          const lim0 = f.half - 0.8;
          b.x = Math.max(-lim0, Math.min(lim0, b.x)); b.z = Math.max(-lim0, Math.min(lim0, b.z));
          if (b.mesh) b.mesh.position.set(b.x, 0, b.z);
        }
      }
      /* 二阶段起：震地冲击（4.5 秒一次，三阶段 3 秒一次）；近身 3.8 范围内减速并打断 15% 连斩 */
      if (gp >= 2) {
        r.bossShockTimer = (r.bossShockTimer == null ? 1.4 : r.bossShockTimer) - dt;
        if (r.bossShockTimer <= 0) {
          r.bossShockTimer = gp >= 3 ? 3.0 : 4.5;
          env.fx.flashRing(b.x, b.z, 3.8, gp >= 3 ? 0xff3b5c : 0xffa94d, 0.6);
          env.fx.burst(b.x, b.z, 20, 102, 1.6);
          const pd = Math.hypot(p0.x - b.x, p0.z - b.z);
          if (pd <= 3.8) {
            r.shockSlow = 1.2;
            const lost = Math.min(r.combo, Math.max(1, Math.floor(r.combo * 0.15)));
            r.combo = Math.max(0, r.combo - lost);
            env.fx.floatText(p0.x, 1.8, p0.z, `💥 震地冲击！减速 1.2 秒${lost > 0 ? ' · 连斩 -' + lost : ''}`, 'boss');
            if (env.audio.comboBreak) env.audio.comboBreak(); else if (env.audio.boss) env.audio.boss();
          } else {
            env.fx.floatText(p0.x, 1.7, p0.z, '💥 草王震地冲击（离远点可躲开）', 'boss');
          }
        }
      }
    }
    /* 雨天地玩法：每 8–12 秒随机落雷劈倒一丛草（2.5×割力，可伤草王） */
    if (S.weather && S.weather.id === 'rain' && S.active && S.blocks.size === 0) {
      r.lightningTimer -= dt;
      if (r.lightningTimer <= 0) {
        r.lightningTimer = 8 + Math.random() * 4;
        const p1 = env.player.pos;
        const ang = Math.random() * Math.PI * 2, rr = 1.5 + Math.random() * 4.5;
        const tx = Math.max(-f.half + 0.8, Math.min(f.half - 0.8, p1.x + Math.cos(ang) * rr));
        const tz = Math.max(-f.half + 0.8, Math.min(f.half - 0.8, p1.z + Math.sin(ang) * rr));
        const tg = f.nearestStanding ? f.nearestStanding(tx, tz) : null;
        let lx = tg ? tg.x : tx, lz = tg ? tg.z : tz;
        if (!tg) {
          /* 附近 7 格没草时退化为随机挑一丛站立的草落雷 */
          const pool = [];
          for (let ii = 0; ii < f.count; ii++) if (f.state[ii] === 0) pool.push(ii);
          if (pool.length) { const k = pool[Math.floor(Math.random() * pool.length)]; lx = f.px[k]; lz = f.pz[k]; }
        }
        applyHarvest(f.harvest(lx, lz, 2.2, st.power * 2.5), { allowCrit: false });
        env.fx.flashRing(lx, lz, 2.2, 0x93c5fd, 0.5);
        env.fx.burst(lx, lz, 22, 3, 1.5);
        env.fx.sparkle(lx, lz, 0xbfdbfe, 16, 1.4);
        env.fx.floatText(lx, 2.2, lz, '⚡ 露珠雷落！', 'buff');
        if (env.audio.thunder) env.audio.thunder();
        else if (env.audio.windmill) env.audio.windmill();
        else if (env.audio.skillCast) env.audio.skillCast('radial');
        if (!S.active) return;
      }
    }
    /* 工坊限时挑战：金币玩法也可带倒计时，倒计时归零按时间到结算（无清场奖励） */
    if (S.mode === 'coin' && r.challenge && r.challenge.time > 0) {
      S.timeLeft -= dt;
      if (S.timeLeft <= 0) { S.timeLeft = 0; finish('timeup'); return; }
    }
    if (S.mode === 'xp') {
      /* 秘境小关与三选一期间暂停原局倒计时，避免双扣时间 */
      if (!(r.secret && (r.secret.phase === 'active' || r.secret.phase === 'reward'))) {
        S.timeLeft -= dt;
        if (S.timeLeft <= 0) { S.timeLeft = 0; finish('timeup'); return; }
      }
    }
    /* V0.1.3.10 冷却 / 缓冲计时 */
    if (r.toolActionCd > 0) r.toolActionCd = Math.max(0, r.toolActionCd - dt);
    if (r.shockSlow > 0) r.shockSlow = Math.max(0, r.shockSlow - dt);
    /* 连斩「割意」与技能增益倒计时 / 冷却 */
    if (r.embrace) { r.embrace.left -= dt; if (r.embrace.left <= 0) r.embrace = null; }
    const cdBefore = r.skillCd;
    if (r.skillCd > 0) r.skillCd = Math.max(0, r.skillCd - dt);
    if (cdBefore > 0 && r.skillCd <= 0 && ((S.stats && S.stats.active) || r.active) && env.audio.skillReady) env.audio.skillReady();
    for (let i = (r.skillBuffs ? r.skillBuffs.length : 0) - 1; i >= 0; i--) {
      r.skillBuffs[i].left -= dt;
      if (r.skillBuffs[i].left <= 0) r.skillBuffs.splice(i, 1);
    }
    checkCombos();
    const mv = move || { x: 0, z: 0, mag: 0 };
    const mag = mv.mag || 0;
    let dx = 0, dz = 0;
    if (mag > 0.001) {
      const len = Math.hypot(mv.x, mv.z) || 1;
      const sp = Math.min(1, mag) * st.speed;
      dx = mv.x / len * sp * dt; dz = mv.z / len * sp * dt;
      r.moves++;
    }
    const p = env.player.pos;
    const half = f.half;
    const lim = half - 0.55;
    /* 工坊机关：风道加速 / 毒草减速与掉连斩 / 泉眼周期脉冲 / 宝箱开启 / 石墙阻挡 */
    let inVent = false, inPoison = false, inSpring = null;
    const mechHit = (list) => { for (const m of list || []) { const ddx = p.x - m.x, ddz = p.z - m.z; if (ddx * ddx + ddz * ddz <= (m.r || 1) * (m.r || 1)) return m; } return null; };
    inVent = !!mechHit(f.vents);
    inPoison = !!mechHit(f.poisons);
    inSpring = mechHit(f.springs);
    let spMul = 1;
    if (inVent) spMul *= 1.25;
    if (inPoison) spMul *= 0.62;
    if (r.shockSlow > 0) spMul *= 0.58;
    /* 工具基础动作·引擎冲刺：期间沿朝向自动前进并碾压割草 */
    if (r.toolDash) {
      const td = r.toolDash;
      td.left -= dt; td.timer -= dt;
      let dgx = td.dx * st.speed * td.speedMul * dt, dgz = td.dz * st.speed * td.speedMul * dt;
      p.x = Math.max(-lim, Math.min(lim, p.x + dgx));
      p.z = Math.max(-lim, Math.min(lim, p.z + dgz));
      if (td.timer <= 0 && S.active && S.blocks.size === 0) {
        td.timer += 0.12;
        applyHarvest(f.harvest(p.x, p.z, td.radius, st.power * td.powerMul * 0.55), { allowCrit: false });
        env.fx.flashRing(p.x, p.z, td.radius * 0.85, 0xfbbf24, 0.14);
        r.moves++;
      }
      if (td.left <= 0) {
        r.toolDash = null;
        env.fx.burst(p.x, p.z, 16, 3, 1.3);
      }
      if (!S.active) return;
    } else {
      p.x = Math.max(-lim, Math.min(lim, p.x + dx * spMul));
      p.z = Math.max(-lim, Math.min(lim, p.z + dz * spMul));
    }
    /* 石墙碰撞：把玩家推回墙外 */
    for (const w of f.walls || []) {
      const wx = p.x - w.x, wz = p.z - w.z, wd = Math.hypot(wx, wz), minD = (w.r || 0.5) + 0.38;
      if (wd < minD) {
        if (wd <= 1e-5) { p.x = w.x + minD; p.z = w.z; }
        else { p.x = w.x + wx / wd * minD; p.z = w.z + wz / wd * minD; }
      }
    }
    p.x = Math.max(-lim, Math.min(lim, p.x));
    p.z = Math.max(-lim, Math.min(lim, p.z));
    /* 毒草：持续掉连斩 */
    if (inPoison && r.combo > 0 && S.blocks.size === 0) {
      r.combo = Math.max(0, r.combo - Math.max(1, r.combo * 0.35 * dt));
      r.comboTimer = Math.min(r.comboTimer, Math.max(0, r.comboTimer - dt * 0.5));
    }
    /* 宝箱：靠近自动开启一次 */
    for (let ci = 0; ci < (f.chests || []).length; ci++) {
      const c = f.chests[ci];
      if (c.opened) continue;
      const cdx = p.x - c.x, cdz = p.z - c.z;
      if (cdx * cdx + cdz * cdz <= (c.r || 1) * (c.r || 1)) {
        if (f.openChest && f.openChest(ci)) {
          const bonus = 300;
          r.chestBonus = (r.chestBonus || 0) + bonus;
          if (S.mode === 'coin') { r.coins += bonus; r.totalYield += bonus; }
          else { r.totalYield += bonus; addXp(bonus * st.xpMul * XP_GAIN); }
          if (f.dropProps) f.dropProps(c.x, c.z, 1);
          env.fx.flashRing(c.x, c.z, 1.8, 0xfbbf24, 0.55);
          env.fx.burst(c.x, c.z, 18, 3, 1.3);
          env.fx.sparkle(c.x, c.z, 0xfbbf24, 18, 1.3);
          env.fx.floatText(c.x, 1.6, c.z, `🎁 机关宝箱：+${bonus}${S.mode === 'xp' ? ' 分' : ' 草币'} +1 道具草`, 'buff');
          if (env.audio.orderClaim) env.audio.orderClaim(); else if (env.audio.gold) env.audio.gold();
        }
      }
    }
    /* 泉眼：站在圈内每 3 秒释放一圈 2.2×割幅 的 0.8×割力脉冲 */
    if (inSpring && S.active && S.active && S.blocks.size === 0) {
      r.springTimer -= dt;
      if (r.springTimer <= 0) {
        r.springTimer = 3;
        const rad = st.range * 2.2;
        applyHarvest(f.harvest(inSpring.x, inSpring.z, rad, st.power * 0.8), { allowCrit: false });
        env.fx.flashRing(inSpring.x, inSpring.z, rad, 0x38bdf8, 0.4);
        env.fx.floatText(p.x, 1.75, p.z, '⛲ 泉眼脉冲！', 'buff');
        if (env.audio.buff) env.audio.buff();
      }
    } else r.springTimer = 0;
    handleSecretTimers(dt);
    if (!S.active || S.blocks.size > 0) return;
    if (r.combo > 0) {
      r.comboTimer -= dt;
      if (r.comboTimer <= 0) {
        const had = r.combo;
        r.combo = 0; r.comboTimer = 0; r.comboMark = 0; r.embrace = null;
        env.audio.setCombo && env.audio.setCombo(0);
        if (had >= 50) env.audio.comboBreak && env.audio.comboBreak();
      }
    }
    r.swingTimer -= dt;
    let guard = 0;
    while (r.swingTimer <= 0 && guard++ < 10) {
      r.swingTimer += 1 / Math.max(0.1, st.rate);
      doSwing();
      if (!S.active || S.blocks.size > 0) break;
    }
    if (r.swingTimer <= 0) r.swingTimer = 1 / st.rate;
    if (!S.active || S.blocks.size > 0) { if (S.active) f.update(dt); return; }
    updateItems(dt, st);
    if (!S.active) return;
    /* 经验玩法进化分支的周期自动脉冲 */
    if (S.mode === 'xp' && r.pulse && S.active && S.blocks.size === 0) {
      r.pulse.timer -= dt;
      let pg = 0;
      while (r.pulse.timer <= 0 && pg++ < 4 && S.active && S.blocks.size === 0) {
        r.pulse.timer += r.pulse.def.every;
        firePulse(r.pulse.def, '进化连携');
      }
      if (!S.active) return;
    }
    /* 风车设施：按周期吹倒前方一条草带；风天效率 ×1.5（范围略宽、伤害 ×1.5） */
    if (r.perks && r.perks.windmillEvery > 0 && S.active && S.blocks.size === 0) {
      r.windmillTimer -= dt;
      if (r.windmillTimer <= 0) {
        r.windmillTimer = r.perks.windmillEvery;
        const yaw = env.player.group ? env.player.group.rotation.y : 0;
        const fxD = Math.sin(yaw), fzD = Math.cos(yaw);
        const windBoost = S.weather && S.weather.id === 'wind' ? 1.5 : 1;
        const wlen = Math.min(f.half * 0.9, 9) * (windBoost > 1 ? 1.15 : 1), wwid = 2.2 * (windBoost > 1 ? 1.25 : 1);
        const res = f.harvestRect(p.x, p.z, fxD, fzD, wlen, wwid, st.power * 0.65 * windBoost);
        env.fx.flashRing(p.x + fxD * wlen * 0.4, p.z + fzD * wlen * 0.4, 2.2, 0x86efac, 0.45);
        env.fx.burst(p.x + fxD * wlen * 0.4, p.z + fzD * wlen * 0.4, 16, 3, 1.2);
        env.fx.floatText(p.x, 1.9, p.z, windBoost > 1 ? '🌬️ 顺风风车吹割 ×1.5！' : '🌬️ 风车吹割！', 'buff');
        if (env.audio.windmill) env.audio.windmill();
        applyHarvest(res, { allowCrit: false });
      }
    }
    if (!S.active || S.blocks.size > 0) { if (S.active) f.update(dt); return; }
    checkSecretMilestones();
    /* 草王刷新检查（已割 ≥80%） */
    maybeSpawnBoss();
    /* 清空阈值：已割比例达 95% 即自动清掉剩余草并按清场结算发奖励；若草王还在场，先把它一并割倒（照常发赏金并掉道具草） */
    const effRemain = f.remaining - ((f.boss && f.boss.alive) ? 1 : 0);
    if (S.active && S.mode === 'coin' && effRemain <= f.total * (1 - CLEAR_THRESHOLD) + 1e-9) {
      if (f.boss && f.boss.alive) {
        const b = f.boss;
        const bres = f.harvest(b.x, b.z, (b.r || 0.9) + 0.2, 1e9);
        applyHarvest(bres, { allowCrit: false });
      }
      const auto = f.clearRest();
      r.autoCleared = auto;
      f.update(dt);
      finish('clear');
      return;
    }
    if (S.active) f.update(dt);
  }

  function chooseUpgrade(index) {
    if (S.mode !== 'xp' || !currentChoices) return false;
    const c = currentChoices[index];
    if (!c) return false;
    const r = S.run;
    if (c.kind === 'tool' && c.branchId) {
      /* 双分支进化：二选一，本局锁定 */
      const br = findEvoBranch(r.toolId, c.branchId);
      if (!br) return false;
      r.evo = br.id;
      const m = br.mods || {};
      if (m.powerMul) r.powerMul *= m.powerMul;
      if (m.rateMul) r.rateMul *= m.rateMul;
      if (m.rangeMul) r.rangeMul *= m.rangeMul;
      if (m.speedMul) r.speedMul *= m.speedMul;
      if (m.critAdd) r.critAdd += m.critAdd;
      if (m.critMult) r.critMult = Math.max(r.critMult, m.critMult);
      if (br.pulse) r.pulse = { def: br.pulse, timer: br.pulse.every * 0.5 };
      if (br.pulseSwings) { r.pulseSwings = Object.assign({}, br.pulseSwings); r.swingCount = 0; }
      if (env.fx) { const p = env.player.pos; env.fx.flashRing(p.x, p.z, 3, 0x84cc16, 0.6); env.fx.sparkle(p.x, p.z, 0x84cc16, 24, 1.4); env.fx.floatText(p.x, 2.0, p.z, `🌀 进化·${br.name}`, 'lvup'); }
      if (env.unlockCodex) env.unlockCodex('evos', br.id, S.mode, br.name);
    } else if (c.kind === 'spec') {
      const up = XP_SPECS.find(u => u.id === c.id);
      if (!up) return false;
      up.apply(r);
    } else if (c.kind === 'attr') {
      const up = XP_UPGRADES.find(u => u.id === c.id);
      if (!up) return false;
      up.apply(r);
    } else return false;
    r.pendingChoices = Math.max(0, r.pendingChoices - 1);
    S.stats = computeXpStats(r, getXpSave());
    env.player.setRange(S.stats.range);
    if (r.pendingChoices > 0) {
      currentChoices = rollChoices(r);
      env.onLevelUp(currentChoices);
    } else {
      currentChoices = null;
      S.blocks.delete('levelup');
    }
    return true;
  }

  function finish(reason) {
    if (!S.active) return null;
    S.active = false;
    const f = S.field, r = S.run;
    let result;
    if (S.mode === 'coin') {
      const cs = getCoinSave();
      const mapKey = r.customMapId ? ('custom:' + r.customMapId) : cs.mapId;
      const clearRate = CLEAR_BONUS_RATE + ((r.perks && r.perks.clearBonusAdd) || 0);
      const base = Math.floor(r.coins);
      const bonus = reason === 'clear' ? Math.floor(base * clearRate) : 0;
      const total = base + bonus;
      const prevBest = cs.bestHarvest || 0;
      const prevMap = Object.assign({ time: 0, coins: 0, combo: 0 }, (cs.bestByMap && cs.bestByMap[mapKey]) || {});
      const prevBestCombo = cs.maxCombo || 0;
      const rec = {};
      rec.bestHarvest = base > prevBest;
      rec.combo = r.maxCombo > prevBestCombo;
      rec.fastestClear = reason === 'clear' && (prevMap.time <= 0 || S.t < prevMap.time);
      if (rec.bestHarvest) cs.bestHarvest = base;
      cs.coins += total; cs.totalCoins = (cs.totalCoins || 0) + total;
      cs.harvests = (cs.harvests || 0) + 1; cs.totalCut = (cs.totalCut || 0) + r.cuts;
      cs.totalTime = (cs.totalTime || 0) + S.t;
      cs.totalProps = (cs.totalProps || 0) + r.props;
      cs.totalItems = (cs.totalItems || 0) + (r.itemsUsed || 0);
      cs.totalKings = (cs.totalKings || 0) + (r.kings || 0);
      cs.maxCombo = Math.max(prevBestCombo, r.maxCombo);
      cs.combos = (cs.combos || 0) + (r.comboTrig || 0);
      if (reason === 'clear') cs.clears = (cs.clears || 0) + 1;
      if (!cs.bestByMap) cs.bestByMap = {};
      const mb = Object.assign({ time: 0, coins: 0, combo: 0 }, cs.bestByMap[mapKey] || {});
      mb.combo = Math.max(mb.combo || 0, r.maxCombo);
      mb.coins = Math.max(mb.coins || 0, base);
      if (reason === 'clear' && (mb.time <= 0 || S.t < mb.time)) mb.time = Math.round(S.t * 10) / 10;
      cs.bestByMap[mapKey] = mb;
      /* 工坊挑战图首通奖励（每张图一次）：500 草币 + 15 星屑 */
      let firstReward = '';
      if (r.customMapId && reason === 'clear' && env.getMeta) {
        const mm = env.getMeta();
        const mp = mm && mm.workshop && Array.isArray(mm.workshop.maps) ? mm.workshop.maps.find(x => x.id === r.customMapId) : null;
        if (mp && !mp.firstReward) {
          mp.firstReward = true;
          cs.coins += 500;
          const xs0 = env.getXpSave ? env.getXpSave() : null;
          if (xs0) { xs0.dust = (xs0.dust || 0) + 15; if (env.persistXp) env.persistXp(); }
          if (env.persistMeta) env.persistMeta();
          firstReward = '首通奖励 +500 草币 +15 星屑';
        }
      }
      const timeline = (r.timeline || []).concat([{ t: Math.round(S.t), v: base, combo: r.maxCombo, cuts: r.cuts }]);
      cs.history = (cs.history || []).concat([{ t: Date.now(), v: total, combo: r.maxCombo, time: S.t, mapId: mapKey, toolId: S.stats.toolId, kind: reason }]).slice(-10);
      const newAch = evalAchievements(cs, 'coin');
      env.persistCoin();
      result = {
        mode: 'coin', reason, runCoins: r.coins, base, bonus, total, coins: cs.coins,
        cuts: r.cuts, golds: r.golds, props: r.props, maxCombo: r.maxCombo, swings: r.swings,
        time: S.t, mapId: mapKey, mapName: r.customMapName || null, customMapId: r.customMapId || null,
        toolId: S.stats.toolId, remain: f.remaining,
        autoCleared: reason === 'clear' ? (r.autoCleared || 0) : 0, itemsUsed: r.itemsUsed, bonusRate: clearRate,
        rec, prevBest, prevClearTime: prevMap.time || 0, fastestClear: mb.time || 0,
        newAch, kings: r.kings || 0, bossReward: r.bossReward || 0, combos: r.comboTrig || 0, skillsUsed: r.skillsUsed || 0,
        secretWins: r.secretWins || 0,
        codexReward: r.codexReward || 0,
        coresGained: r.coresGained || [], toolActionsUsed: r.toolActionsUsed || 0, firstReward,
        chestBonus: r.chestBonus || 0, challenge: r.challenge || null,
        timeline, history: cs.history, season: S.season || null, weather: S.weather || null
      };
    } else {
      const xs = getXpSave();
      const score = Math.floor(r.totalYield);
      const abandon = reason === 'abandon';
      const dust = abandon ? 0 : (score > 0 ? Math.max(1, Math.floor(score / XP_DUST_DIV)) : 0);
      const rec = {};
      let prevBestScore = xs.bestScore || 0;
      let newAch = [];
      let prevMap = Object.assign({ time: 0, coins: 0, combo: 0, score: 0 }, (xs.bestByMap && xs.bestByMap[xs.mapId]) || {});
      let timeline = [];
      if (!abandon) {
        prevBestScore = xs.bestScore || 0;
        rec.bestScore = score > xs.bestScore; if (rec.bestScore) xs.bestScore = score;
        rec.bestLevel = r.level > xs.bestLevel; if (rec.bestLevel) xs.bestLevel = r.level;
        rec.bestCombo = r.maxCombo > xs.bestCombo; if (rec.bestCombo) xs.bestCombo = r.maxCombo;
        rec.mapBest = score > (prevMap.score || 0);
        xs.runs += 1; xs.totalCut = (xs.totalCut || 0) + r.cuts; xs.dust += dust;
        xs.totalTime = (xs.totalTime || 0) + (S.duration - S.timeLeft);
        xs.totalProps = (xs.totalProps || 0) + r.props;
        xs.totalItems = (xs.totalItems || 0) + (r.itemsUsed || 0);
        xs.totalKings = (xs.totalKings || 0) + (r.kings || 0);
        xs.combos = (xs.combos || 0) + (r.comboTrig || 0);
        if (!xs.bestByMap) xs.bestByMap = {};
        const mb = Object.assign({ time: 0, coins: 0, combo: 0, score: 0 }, xs.bestByMap[xs.mapId] || {});
        mb.combo = Math.max(mb.combo || 0, r.maxCombo);
        mb.score = Math.max(mb.score || 0, score);
        xs.bestByMap[xs.mapId] = mb;
        timeline = (r.timeline || []).concat([{ t: Math.round(S.duration - S.timeLeft), v: score, combo: r.maxCombo, cuts: r.cuts }]);
        xs.history = (xs.history || []).concat([{ t: Date.now(), v: score, combo: r.maxCombo, time: S.duration - S.timeLeft, mapId: xs.mapId, toolId: r.toolId, kind: reason }]).slice(-10);
        newAch = evalAchievements(xs, 'xp');
        env.persistXp();
      }
      result = {
        mode: 'xp', reason, abandon, score, dust, dustTotal: xs.dust, level: r.level, cuts: r.cuts, golds: r.golds,
        props: r.props, maxCombo: r.maxCombo, swings: r.swings, time: S.duration - S.timeLeft, duration: S.duration,
        toolId: r.toolId, diff: xs.diff, rec, prevBestScore, newAch, kings: r.kings || 0, bossReward: r.bossReward || 0,
        combos: r.comboTrig || 0, evo: r.evo || null, skillsUsed: r.skillsUsed || 0,
        secretWins: r.secretWins || 0,
        codexDust: r.codexDust || 0,
        coresGained: r.coresGained || [], toolActionsUsed: r.toolActionsUsed || 0,
        timeline, history: xs.history || [], season: S.season || null, weather: S.weather || null
      };
    }
    /* 称号判定：并入对局结算（仅展示，不影响数值） */
    try {
      const m0 = env.getMeta ? env.getMeta() : null;
      if (m0) {
        const nT = [];
        const tid = m0.title;
        void tid;
      }
    } catch (e) {}
    S.blocks.clear();
    currentChoices = null;
    env.player.setRangeVisible(false);
    env.audio.setCombo && env.audio.setCombo(0);
    if (reason === 'clear' && S.mode === 'coin') env.audio.clear && env.audio.clear();
    env.audio.finish();
    env.onFinish(result);
    return result;
  }

  function reset() {
    S.active = false; S.field = null; S.blocks.clear(); currentChoices = null; S.run = null;
  }

  const game = {
    state: S,
    startRun, step, doSwing, chooseUpgrade, finish, reset, useItem, useSkill,
    effStats, activeBuffs, addXp, combosNow, activeSkill, toolActionInfo: toolActionInfoNow, useToolAction,
    chooseSecret, spawnSecretPortal, enterSecret,
    get paused() { return S.blocks.size > 0; },
    get blocks() { return S.blocks; },
    get choices() { return currentChoices; },
    set choices(v) { currentChoices = v; },
    /* 供 UI 暂停用：暂停面板阻塞对局但不影响升级弹窗 */
    block(r) { S.blocks.add(r); },
    unblock(r) { S.blocks.delete(r); }
  };
  return game;
}

/* 技能树展示用：返回三路 17 节点 + 终极节点的完整视图数据 */
export function skillTreeView(save, toolId) {
  const sk = skillTreeOf(save, toolId);
  const earned = skillPointsOf(save, toolId);
  const spent = skillSpent(sk);
  const paths = SKILL_PATHS.map(p => ({
    id: p.id, name: p.name, icon: p.icon, normal: p.normal, stat: p.stat,
    nodes: Array.from({ length: SKILL_NODES_PER_PATH }, (_, i) => {
      const index = i + 1;
      const v = sk[p.id][i] || 0;
      const feat = skillFeatureOf(toolId, p.id, index);
      const nd = feat ? null : (SKILL_NORMAL_NODES[p.id] && SKILL_NORMAL_NODES[p.id][i]);
      const prevOk = index === 1 || !!sk[p.id][i - 1];
      const can = canLightSkill(save, toolId, p.id, index, feat ? 1 : undefined).ok;
      return {
        index, feature: !!feat, lit: !!v, choice: v, prevOk, can, label: nd ? nd.label : (feat ? '特性·二选一' : p.normal),
        choices: feat ? feat.choices.map((c, ci) => ({
          slot: ci + 1, id: c.id, name: c.name, icon: c.icon, desc: c.desc, active: !!c.active, chosen: v === ci + 1,
          canPick: canLightSkill(save, toolId, p.id, index, ci + 1).ok
        })) : null
      };
    })
  }));
  const ultDef = TOOL_SKILLS[toolId] ? TOOL_SKILLS[toolId].ult : null;
  const ult = {
    name: ultDef ? ultDef.name : '终极', icon: ultDef ? ultDef.icon : '👑', desc: ultDef ? ultDef.desc : '',
    lit: !!sk.ult, can: canLightSkill(save, toolId, 'ult').ok, why: canLightSkill(save, toolId, 'ult').why
  };
  return { toolId, tool: findTool(toolId), earned, spent, left: earned - spent, paths, ult, maxLv: TOOL_MAX_LV };
}
