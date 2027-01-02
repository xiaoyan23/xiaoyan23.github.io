/* 割草 · 田庄养成（V0.1.3）：草灵伙伴 / 田埂设施 / 村庄订单 / 草田工坊 / 秘境常量
   所有数值集中在此，保持现有经济风格：小步加成、费用递增、不超模。 */

/* ---------------- 田埂设施：10 种 × 最高 Lv12，全部用草币升级（匠人声望可减价）
   V0.1.3.3 成长放缓：每级效果约减半，基础价 ×2.5、统一成长 ×1.50 ---------------- */
export const FACILITY_MAX_LV = 12;
export const FACILITIES = [
  { id: 'whetstone', name: '磨刀石', icon: '🪨', base: 6000, growth: 1.50, desc: '每级割力 +0.8%，满级 +9.6%' },
  { id: 'compost', name: '堆肥坑', icon: '🌱', base: 7200, growth: 1.50, desc: '每级草币收益 +1%，满级 +12%' },
  { id: 'irrigation', name: '灌溉渠', icon: '💧', base: 6400, growth: 1.50, desc: '每级道具草复生间隔 -1.5%，满级 -18%' },
  { id: 'barn', name: '草料仓', icon: '🏚️', base: 5600, growth: 1.50, desc: '每级连斩保持 +0.1 秒，满级 +1.2 秒' },
  { id: 'lantern', name: '石灯', icon: '🏮', base: 6800, growth: 1.50, desc: '每级割幅 +0.6%，满级 +7.2%' },
  { id: 'cart', name: '运输车', icon: '🛒', base: 7600, growth: 1.50, desc: '每级道具草增益时长 +1%，满级 +12%' },
  { id: 'windmill', name: '风车', icon: '🌬️', base: 8800, growth: 1.50, desc: 'Lv1 起每 40.5 秒吹倒前方一片草（0.65×割力），满级 24 秒一次' },
  { id: 'beehive', name: '蜂箱', icon: '🐝', base: 8000, growth: 1.50, desc: '每级道具草数量 +1.5%，满级 +18%' },
  { id: 'scaretape', name: '驱鸟幡', icon: '🎏', base: 9600, growth: 1.50, desc: '每级草王赏金 +1.5%，满级 +18%' },
  { id: 'threshing', name: '晒谷场', icon: '🌾', base: 8400, growth: 1.50, desc: '每级清场奖励 +0.25%，满级 +3%' }
];

/* ---------------- 草灵伙伴：4 系 × 3 阶 × 最高 Lv20；Lv1~10 花草币，Lv11 起可改用星屑 ----------------
   V0.1.3.3 成长放缓：基础价 1600、成长 ×1.38，每级效果约减半，阶段额外加成同步减半 */
export const SPIRIT_MAX_LV = 20;
export const SPIRIT_DUST_FROM = 11;
export const SPIRIT_STAGE_NAMES = ['幼生', '成长', '觉醒'];
export const SPIRITS = [
  { id: 'qing', name: '青团', icon: '🟢', base: 1600, growth: 1.38, desc: '每级草币/经验收益 +0.5%，满级 +10%' },
  { id: 'fire', name: '火团', icon: '🔴', base: 1600, growth: 1.38, desc: '每级割力 +0.75%，满级 +15%' },
  { id: 'wind', name: '风团', icon: '🟣', base: 1600, growth: 1.38, desc: '每级攻速 +0.25%、移速 +0.2%' },
  { id: 'thunder', name: '雷团', icon: '🟡', base: 1600, growth: 1.38, desc: '每级连斩保持 +0.04 秒，满级 +0.8 秒' }
];
export function spiritStage(lv) { return lv >= 14 ? 3 : lv >= 7 ? 2 : lv >= 1 ? 1 : 0; }
export function spiritCost(lv) {
  return {
    coin: Math.round(1600 * Math.pow(1.38, lv)),
    dust: Math.round(10 * Math.pow(1.38, lv)),
    dustUnlocked: lv >= SPIRIT_DUST_FROM
  };
}
export function spiritEffectText(id, lv) {
  const s = spiritStage(lv);
  if (id === 'qing') return `收益 +${(lv * 0.5).toFixed(1)}%` + (s >= 2 ? '，清场奖励 +2%' : '') + (s >= 3 ? '，再 +3%' : '');
  if (id === 'fire') return `割力 +${(lv * 0.75).toFixed(2)}%` + (s >= 2 ? '，暴击率 +2%' : '') + (s >= 3 ? '，暴击伤害 +0.15 倍' : '');
  if (id === 'wind') return `攻速 +${(lv * 0.25).toFixed(2)}%、移速 +${(lv * 0.2).toFixed(1)}%` + (s >= 2 ? '，移速再 +2%' : '') + (s >= 3 ? '，攻速再 +2.5%' : '');
  return `连斩保持 +${(lv * 0.04).toFixed(2)} 秒` + (s >= 2 ? '，割幅 +2%' : '') + (s >= 3 ? '，主动技能冷却 -5%' : '');
}

/* ---------------- 村庄订单与声望：3 位 NPC，各最高 10 级声望 ---------------- */
export const REP_MAX = 10;
export const REP_STEP = 80; /* 每 80 声望升 1 级 */
export const NPCS = [
  { id: 'grain', name: '粮商·老周', icon: '🌾', perk: '每级草币收益 +0.5%（满级 +5%），订单草币奖励 ×1.3' },
  { id: 'herb', name: '药师·阿青', icon: '🌿', perk: '每级道具草复生 -1%（满级 -10%），订单星屑奖励 ×1.4' },
  { id: 'smith', name: '匠人·老石', icon: '🔨', perk: '每级设施升级花费 -1%（满级 -10%）' }
];
export const ORDER_TYPES = [
  { id: 'cuts', label: t => `单局割草 ${t} 丛`, tiers: [{ target: 150, c: 900, d: 10, rep: 25 }, { target: 300, c: 2000, d: 25, rep: 35 }, { target: 500, c: 4200, d: 55, rep: 50 }] },
  { id: 'combo', label: t => `单局最高连斩达到 ${t}`, tiers: [{ target: 60, c: 900, d: 10, rep: 25 }, { target: 110, c: 2000, d: 25, rep: 35 }, { target: 180, c: 4200, d: 55, rep: 50 }] },
  { id: 'props', label: t => `单局收走 ${t} 个道具草`, tiers: [{ target: 6, c: 900, d: 12, rep: 25 }, { target: 12, c: 2000, d: 28, rep: 35 }, { target: 20, c: 4200, d: 60, rep: 50 }] },
  { id: 'kings', label: t => `单局割倒草王 ${t} 次`, tiers: [{ target: 1, c: 1200, d: 15, rep: 30 }, { target: 1, c: 2200, d: 30, rep: 40 }, { target: 2, c: 5000, d: 70, rep: 55 }] },
  { id: 'clear', label: t => `单局清场 ${t} 次`, tiers: [{ target: 1, c: 1000, d: 12, rep: 28 }, { target: 1, c: 2200, d: 28, rep: 38 }, { target: 1, c: 4800, d: 60, rep: 52 }] },
  { id: 'skills', label: t => `单局释放主动技能 ${t} 次`, tiers: [{ target: 3, c: 700, d: 8, rep: 20 }, { target: 6, c: 1600, d: 20, rep: 30 }, { target: 10, c: 3400, d: 45, rep: 45 }] }
];

/* ---------------- 草田工坊：12×12 网格，最大田 62，存 5 张图，分享码离线可用 ---------------- */
export const WORKSHOP_MAX_MAPS = 5;
export const WORKSHOP_GRID = 12;
export const WORKSHOP_SIZES = [
  { w: 24, name: '小田 24' },
  { w: 36, name: '标准田 36' },
  { w: 48, name: '大田 48' },
  { w: 62, name: '超级田 62' }
];
export const WORKSHOP_CHARS = '.01234567abcdefghijk';
export const WORKSHOP_MECH_CHARS = 'ghijk';   /* g 石墙 h 风道 i 宝箱 j 泉眼 k 毒草 */
export const WORKSHOP_MAX_MECH = 8;
export const WORKSHOP_CHALLENGE_TIMES = [0, 60, 120, 180];
export const WORKSHOP_CHALLENGE_WEATHERS = ['auto', 'clear', 'rain', 'wind', 'dusk'];
export function workshopMechName(ch) {
  if (ch === 'g') return '石墙';
  if (ch === 'h') return '风道';
  if (ch === 'i') return '宝箱';
  if (ch === 'j') return '泉眼';
  if (ch === 'k') return '毒草';
  return '';
}
export function workshopCharName(ch) {
  if (ch === '.') return '空地';
  if (ch >= '0' && ch <= '7') return ['嫩草', '长草', '花穗草', '招财草', '硬叶草', '香茅草', '露珠草', '月光草'][+ch] || '草';
  if (ch >= 'a' && ch <= 'f') return ['攻速草', '暴击草', '移速草', '割幅草', '割力草', '招财草'][ch.charCodeAt(0) - 97] || '道具草';
  const m = workshopMechName(ch);
  return m || '空地';
}
export function normalizeWorkshopChallenge(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const time = WORKSHOP_CHALLENGE_TIMES.includes(Number(r.time)) ? Number(r.time) : 0;
  const weather = WORKSHOP_CHALLENGE_WEATHERS.includes(r.weather) ? r.weather : 'auto';
  return { time, weather, noItems: !!r.noItems };
}
export function defaultWorkshopChallenge() { return { time: 0, weather: 'auto', noItems: false }; }

/* ---------------- 草丛秘境奇遇：局内每 15% 进度有概率刷传送门，30 秒小关，成功三选一 ---------------- */
export const SECRET_GAMES = [
  { id: 'gold', name: '金草狂潮', icon: '✨', need: 45, time: 30, desc: '30 秒内割 45 丛，期间割草收益翻倍' },
  { id: 'clear', name: '限时清场', icon: '🌀', need: 70, time: 30, desc: '30 秒内割 70 丛' },
  { id: 'combo', name: '连斩试炼', icon: '🔥', need: 60, time: 30, desc: '30 秒内把连斩推到 60' }
];

function rngFrom(str) {
  let a = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { a ^= str.charCodeAt(i); a = Math.imul(a, 16777619) >>> 0; }
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---------------- 草王词缀核心（最多镶嵌 3 个，小幅常驻加成） ---------------- */
export const MAX_SOCKETS = 3;
export const CORE_BONUS = {
  stone:  { name: '磐石核心', icon: '🪨', desc: '割力 +5%', mods: { powerMul: 1.05 } },
  regen:  { name: '再生核心', icon: '💚', desc: '连斩保持 +0.15 秒', mods: { comboHoldAdd: 0.15 } },
  bounty: { name: '丰饶核心', icon: '🎁', desc: '道具草数量 +3%', mods: { propCountMul: 1.03 } },
  swift:  { name: '疾行核心', icon: '👣', desc: '移速 +3%', mods: { speedMul: 1.03 } }
};
export function socketCores(meta, id) {
  const m = meta;
  if (!m.cores) m.cores = { stone: 0, regen: 0, bounty: 0, swift: 0 };
  if (!Array.isArray(m.sockets)) m.sockets = [];
  if (!(id in CORE_BONUS)) return { ok: false, msg: '未知核心' };
  if ((m.cores[id] || 0) <= 0) return { ok: false, msg: `${CORE_BONUS[id].name}数量不足，割倒草王可获得词缀核心` };
  if (m.sockets.length >= MAX_SOCKETS) return { ok: false, msg: `镶嵌孔已满（最多 ${MAX_SOCKETS} 个），请先卸下一个` };
  m.cores[id] -= 1; m.sockets.push(id);
  return { ok: true, msg: `已镶嵌 ${CORE_BONUS[id].icon} ${CORE_BONUS[id].name}：${CORE_BONUS[id].desc}` };
}
export function unsocketCore(meta, idx) {
  const i = Number(idx);
  if (!meta.sockets || i < 0 || i >= meta.sockets.length) return { ok: false, msg: '没有这个镶嵌孔' };
  const id = meta.sockets.splice(i, 1)[0];
  meta.cores[id] = (meta.cores[id] || 0) + 1;
  return { ok: true, msg: `已卸下 ${CORE_BONUS[id].name}` };
}
export function grantCore(meta, id) {
  if (!(id in CORE_BONUS)) return false;
  if (!meta.cores) meta.cores = { stone: 0, regen: 0, bounty: 0, swift: 0 };
  meta.cores[id] = (meta.cores[id] || 0) + 1;
  return true;
}

/* ---------------- 称号（仅展示不影响数值） + 庄园名片数据 ---------------- */
export const TITLES = [
  { id: 't_new',      name: '新手上路', icon: '🌱', desc: '完成第一次收割', cond: (m, s) => (s.coin.harvests || 0) >= 1 },
  { id: 't_cut',      name: '千丛割手', icon: '🌿', desc: '累计割草 1,000 丛', cond: (m, s) => (s.coin.totalCut || 0) >= 1000 },
  { id: 't_combo',    name: '连斩达人', icon: '🔥', desc: '单局最高连斩达到 200', cond: (m, s) => Math.max(s.coin.maxCombo || 0, s.xp.bestCombo || 0) >= 200 },
  { id: 't_combo600', name: '千连霸主', icon: '🌋', desc: '单局最高连斩达到 600', cond: (m, s) => Math.max(s.coin.maxCombo || 0, s.xp.bestCombo || 0) >= 600 },
  { id: 't_king',     name: '草王猎手', icon: '👑', desc: '累计割倒 5 只草王', cond: (m, s) => (s.coin.totalKings || 0) >= 5 },
  { id: 't_king30',   name: '屠王宗师', icon: '🏆', desc: '累计割倒 30 只草王', cond: (m, s) => (s.coin.totalKings || 0) >= 30 },
  { id: 't_workshop', name: '工坊大师', icon: '🧱', desc: '工坊地图累计清场 5 次', cond: (m, s) => ((m.stats && m.stats.workshopClears) || 0) >= 5 },
  { id: 't_secret',   name: '秘境旅人', icon: '🌀', desc: '完成 3 次草丛秘境', cond: (m, s) => ((m.stats && m.stats.secretDone) || 0) >= 3 },
  { id: 't_codex',    name: '图鉴收藏家', icon: '📖', desc: '图鉴收录 30 项以上', cond: (m, s) => codexCount(s.coin) >= 30 },
  { id: 't_rich',     name: '草币富翁', icon: '🪙', desc: '累计获得 100 万草币', cond: (m, s) => (s.coin.totalCoins || 0) >= 1000000 },
  { id: 't_rebirth',  name: '田契传人', icon: '🌾', desc: '完成 1 次转生', cond: (m, s) => (s.coin.rebirth || 0) >= 1 },
  { id: 't_order',    name: '名望庄园', icon: '📜', desc: '领取 10 个村庄订单', cond: (m, s) => ((m.stats && m.stats.ordersDone) || 0) >= 10 }
];
function codexCount(save) {
  const cx = save && save.codex; if (!cx) return 0;
  let n = 0;
  for (const k of Object.keys(cx)) if (cx[k] && typeof cx[k] === 'object') n += Object.keys(cx[k]).length;
  return n;
}
export function evalTitles(meta, coinSave, xpSave) {
  const got = Array.isArray(meta.titles) ? meta.titles : (meta.titles = []);
  const list = [];
  const env = { coin: coinSave || {}, xp: xpSave || {} };
  for (const t of TITLES) {
    if (got.includes(t.id)) continue;
    let ok = false; try { ok = !!t.cond(meta, env); } catch (e) {}
    if (!ok) continue;
    got.push(t.id);
    list.push({ id: t.id, name: t.name, icon: t.icon, desc: t.desc });
  }
  if (!meta.title && got.length) meta.title = got[got.length - 1];
  return list;
}
export function titleOf(meta) {
  const id = meta && meta.title;
  return TITLES.find(t => t.id === id) || null;
}

/* ---------------- 新手 6 步引导链（新账号触发，完成一步领一步小奖励；总额 6200 草币 < 小镰刀 Lv1→Lv3 成本） ---------------- */
export const GUIDE_STEPS = [
  { id: 'g_harvest', name: '进入金币玩法并完成第一次收割', hint: '回到开始界面进入金币玩法，走进草丛割草直到结算', reward: 200 },
  { id: 'g_tool',    name: '把工具强化到 Lv2', hint: '进入金币玩法 → 升级与工具 → 强化小镰刀', reward: 400 },
  { id: 'g_clear',   name: '首次清场一块田', hint: '走进草田割到 95%，触发自动清场', reward: 800 },
  { id: 'g_skill',   name: '在技能树点亮 1 个节点', hint: '金币主界面 → 工具技能树 → 点亮第 1 个节点', reward: 1200 },
  { id: 'g_spirit',  name: '孵化 1 只草灵伙伴', hint: '金币主界面 → 草灵伙伴 → 养活任意一只', reward: 1600 },
  { id: 'g_secret',  name: '完成 1 次草丛秘境', hint: '对局中进入传送门并完成 30 秒小关', reward: 2000 }
];
export function guideActive(meta) {
  const g = meta && meta.guide;
  return !!g && !g.done && !g.off;
}
export function guideProgressValue(meta, stepIdx, coinSave) {
  const m = meta || {}; const cs = coinSave || {};
  switch (stepIdx) {
    case 0: return (cs.harvests || 0) >= 1;
    case 1: return Object.values(cs.tools || {}).some(v => (v || 1) >= 2);
    case 2: return (cs.clears || 0) >= 1;
    case 3: w_skill: { const sk = cs.skills || {}; return Object.values(sk).some(t => { let n = 0; for (const p of ['edge', 'gale', 'harvest']) n += (t[p] || []).filter(Boolean).length; return n > 0 || t.ult; }); }
    case 4: return Object.values(m.spirits || {}).some(v => (v || 0) >= 1);
    case 5: return ((m.stats && m.stats.secretDone) || 0) >= 1;
  }
  return false;
}
/* 推进引导：只完成当前一步，奖励累计到待领取，回到开始界面点「领取奖励」入账（不自动改草币，避免打乱结算数额） */
export function advanceGuide(meta, coinSave) {
  const g = meta && meta.guide;
  if (!g || g.off || g.done) return null;
  if (!guideProgressValue(meta, g.step, coinSave)) return null;
  const st = GUIDE_STEPS[g.step];
  g.step += 1;
  g.pending = Math.max(0, Math.floor(Number(g.pending) || 0)) + st.reward;
  if (g.step >= GUIDE_STEPS.length) { g.done = true; g.step = GUIDE_STEPS.length; }
  return { index: g.step, done: g.done, step: st, reward: st.reward, pending: g.pending };
}
export function claimGuideReward(meta, coinSave) {
  const g = meta && meta.guide;
  const n = g ? Math.max(0, Math.floor(Number(g.pending) || 0)) : 0;
  if (!n) return { ok: false, msg: '没有待领取的引导奖励', amount: 0 };
  g.pending = 0;
  coinSave.coins = (coinSave.coins || 0) + n;
  return { ok: true, msg: `领取新手引导奖励 +${n} 草币`, amount: n };
}

export function defaultMeta() {
  const facilities = {}; for (const f of FACILITIES) facilities[f.id] = 0;
  const spirits = {}; for (const s of SPIRITS) spirits[s.id] = 0;
  const rep = {}; for (const n of NPCS) rep[n.id] = 0;
  return { v: 1, facilities, spirits, rep, orders: { week: '', list: [], refreshDay: '', nonce: 0 }, workshop: { maps: [] },
    stats: { ordersDone: 0, secretDone: 0, workshopClears: 0 },
    cores: { stone: 0, regen: 0, bounty: 0, swift: 0 }, sockets: [],
    titles: [], title: '',
    guide: { step: 0, done: false, off: false, pending: 0 } };
}

export function normalizeMeta(raw) {
  const d = defaultMeta();
  const m = raw && typeof raw === 'object' ? raw : {};
  if (m.facilities && typeof m.facilities === 'object') for (const f of FACILITIES) d.facilities[f.id] = Math.max(0, Math.min(FACILITY_MAX_LV, Math.floor(Number(m.facilities[f.id]) || 0)));
  if (m.spirits && typeof m.spirits === 'object') for (const s of SPIRITS) {
    const v = m.spirits[s.id];
    d.spirits[s.id] = Math.max(0, Math.min(SPIRIT_MAX_LV, v === undefined ? 0 : Math.floor(Number(v) || 0)));
  }
  if (m.rep && typeof m.rep === 'object') for (const n of NPCS) d.rep[n.id] = Math.max(0, Math.floor(Number(m.rep[n.id]) || 0));
  if (m.orders && typeof m.orders === 'object') {
    d.orders.week = typeof m.orders.week === 'string' ? m.orders.week : '';
    d.orders.refreshDay = typeof m.orders.refreshDay === 'string' ? m.orders.refreshDay : '';
    d.orders.nonce = Math.max(0, Math.floor(Number(m.orders.nonce) || 0));
    if (Array.isArray(m.orders.list)) d.orders.list = m.orders.list.filter(o => o && typeof o.npc === 'string' && typeof o.type === 'string').slice(0, 3).map(o => ({
      npc: o.npc, type: o.type, target: Math.max(1, Math.floor(Number(o.target) || 1)),
      label: String(o.label || o.type), rewardCoin: Math.max(0, Math.floor(Number(o.rewardCoin) || 0)),
      rewardDust: Math.max(0, Math.floor(Number(o.rewardDust) || 0)), rep: Math.max(0, Math.floor(Number(o.rep) || 0)),
      progress: Math.max(0, Math.floor(Number(o.progress) || 0)), done: !!o.done, claimed: !!o.claimed
    }));
  }
  if (m.workshop && Array.isArray(m.workshop.maps)) {
    for (const mp of m.workshop.maps) {
      const norm = normalizeWorkshopMap(mp);
      if (norm) d.workshop.maps.push(norm);
      if (d.workshop.maps.length >= WORKSHOP_MAX_MAPS) break;
    }
  }
  if (m.stats && typeof m.stats === 'object') for (const k of Object.keys(d.stats)) d.stats[k] = Math.max(0, Math.floor(Number(m.stats[k]) || 0));
  /* 草王词缀核心：背包计数 + 最多 3 个镶嵌孔 */
  if (m.cores && typeof m.cores === 'object') for (const id of Object.keys(d.cores)) d.cores[id] = Math.max(0, Math.floor(Number(m.cores[id]) || 0));
  if (Array.isArray(m.sockets)) d.sockets = m.sockets.filter(id => id in d.cores).slice(0, 3);
  /* 称号与新手引导 */
  if (Array.isArray(m.titles)) d.titles = Array.from(new Set(m.titles.filter(id => TITLES.some(t => t.id === id))));
  if (typeof m.title === 'string' && (m.title === '' || d.titles.includes(m.title))) d.title = m.title;
  if (m.guide && typeof m.guide === 'object') {
    d.guide.step = Math.max(0, Math.min(GUIDE_STEPS.length, Math.floor(Number(m.guide.step) || 0)));
    d.guide.done = !!m.guide.done || d.guide.step >= GUIDE_STEPS.length;
    d.guide.off = !!m.guide.off;
    d.guide.pending = Math.max(0, Math.floor(Number(m.guide.pending) || 0));
  }
  return d;
}

/* ---------------- 设施与草灵数值 ---------------- */
export function facilityCost(meta, def) {
  const lv = meta.facilities[def.id] || 0;
  const discount = repLevel(meta, 'smith') * 0.01;
  return Math.max(1, Math.round(def.base * Math.pow(def.growth, lv) * (1 - discount)));
}
export function facilityActionInfo(meta, id) {
  const def = FACILITIES.find(f => f.id === id);
  if (!def) return null;
  const lv = meta.facilities[id] || 0;
  return { id, name: def.name, icon: def.icon, desc: def.desc, lv, max: FACILITY_MAX_LV, cost: lv >= FACILITY_MAX_LV ? 0 : facilityCost(meta, def), maxed: lv >= FACILITY_MAX_LV };
}
export function buyFacility(meta, id, cs) {
  const def = FACILITIES.find(f => f.id === id);
  if (!def) return { ok: false, msg: '未知设施' };
  const lv = meta.facilities[id] || 0;
  if (lv >= FACILITY_MAX_LV) return { ok: false, msg: `${def.name} 已满级` };
  const cost = facilityCost(meta, def);
  if ((cs.coins || 0) < cost) return { ok: false, msg: `草币不足：${def.name} 升级需要 🪙 ${fmtInt(cost)}` };
  cs.coins -= cost; meta.facilities[id] = lv + 1;
  return { ok: true, msg: `${def.icon} ${def.name} 升到 Lv${lv + 1}`, lv: lv + 1, cost };
}
export function spiritActionInfo(meta, id) {
  const def = SPIRITS.find(s => s.id === id);
  if (!def) return null;
  const lv = meta.spirits[id] || 0;
  const c = spiritCost(lv);
  const maxed = lv >= SPIRIT_MAX_LV;
  return { id, name: def.name, icon: def.icon, desc: def.desc, lv, stage: spiritStage(lv), stageName: SPIRIT_STAGE_NAMES[Math.max(0, spiritStage(lv) - 1)] || '未孵化',
    effect: lv > 0 ? spiritEffectText(id, lv) : '尚未孵化', max: SPIRIT_MAX_LV, maxed, coin: maxed ? 0 : c.coin, dust: maxed ? 0 : c.dust, dustUnlocked: !maxed && c.dustUnlocked };
}
export function upgradeSpirit(meta, id, pay, cs, xs) {
  const def = SPIRITS.find(s => s.id === id);
  if (!def) return { ok: false, msg: '未知草灵' };
  const lv = meta.spirits[id] || 0;
  if (lv >= SPIRIT_MAX_LV) return { ok: false, msg: `${def.name} 已到 Lv${SPIRIT_MAX_LV}` };
  const c = spiritCost(lv);
  const beforeStage = spiritStage(lv);
  if (pay === 'dust') {
    if (!c.dustUnlocked) return { ok: false, msg: `Lv${SPIRIT_DUST_FROM} 起才可用星屑喂养` };
    if ((xs.dust || 0) < c.dust) return { ok: false, msg: `星屑不足：需要 ✦ ${fmtInt(c.dust)}` };
    xs.dust -= c.dust;
  } else {
    if ((cs.coins || 0) < c.coin) return { ok: false, msg: `草币不足：需要 🪙 ${fmtInt(c.coin)}` };
    cs.coins -= c.coin;
  }
  meta.spirits[id] = lv + 1;
  const st = spiritStage(lv + 1);
  const stageUp = st > beforeStage;
  return { ok: true, msg: `${def.icon} ${def.name} 升到 Lv${lv + 1}（${SPIRIT_STAGE_NAMES[st - 1]}）` + (stageUp ? ' · 形态进化！' : ''), lv: lv + 1, stage: st, stageUp };
}

/* 设施 + 草灵 + 声望被动汇总：供对局直接使用 */
export function runPerks(meta, includeFacilities = true) {
  const m = normalizeMeta(meta);
  const lv = id => (includeFacilities ? (m.facilities[id] || 0) : 0);
  const p = {
    powerMul: 1, yieldMul: 1, rateMul: 1, speedMul: 1, rangeMul: 1, critAdd: 0, critMultAdd: 0,
    comboHoldAdd: 0, propRespawnMul: 1, propDurMul: 1, propCountMul: 1, kingRewardMul: 1,
    clearBonusAdd: 0, skillCdMul: 1, windmillEvery: 0
  };
  p.powerMul *= 1 + 0.008 * lv('whetstone');
  p.yieldMul *= 1 + 0.01 * lv('compost');
  p.propRespawnMul *= Math.max(0.2, 1 - 0.015 * lv('irrigation'));
  p.comboHoldAdd += 0.1 * lv('barn');
  p.rangeMul *= 1 + 0.006 * lv('lantern');
  p.propDurMul *= 1 + 0.01 * lv('cart');
  if (lv('windmill') > 0) p.windmillEvery = 42 - 1.5 * lv('windmill');
  p.propCountMul *= 1 + 0.015 * lv('beehive');
  p.kingRewardMul *= 1 + 0.015 * lv('scaretape');
  p.clearBonusAdd += 0.0025 * lv('threshing');
  /* 声望被动（金币玩法设施体系） */
  if (includeFacilities) {
    p.yieldMul *= 1 + 0.005 * repLevel(m, 'grain');
    p.propRespawnMul *= Math.max(0.5, 1 - 0.01 * repLevel(m, 'herb'));
  }
  /* 草灵伙伴：金币与经验玩法通用 */
  const q = m.spirits.qing || 0, fi = m.spirits.fire || 0, wi = m.spirits.wind || 0, th = m.spirits.thunder || 0;
  if (q > 0) {
    p.yieldMul *= 1 + 0.005 * q;
    if (spiritStage(q) >= 2) p.clearBonusAdd += 0.02;
    if (spiritStage(q) >= 3) p.clearBonusAdd += 0.03;
  }
  if (fi > 0) {
    p.powerMul *= 1 + 0.0075 * fi;
    if (spiritStage(fi) >= 2) p.critAdd += 0.02;
    if (spiritStage(fi) >= 3) p.critMultAdd += 0.15;
  }
  if (wi > 0) {
    p.rateMul *= 1 + 0.0025 * wi + (spiritStage(wi) >= 3 ? 0.025 : 0);
    p.speedMul *= 1 + 0.002 * wi + (spiritStage(wi) >= 2 ? 0.02 : 0);
  }
  if (th > 0) {
    p.comboHoldAdd += 0.04 * th;
    if (spiritStage(th) >= 2) p.rangeMul *= 1.02;
    if (spiritStage(th) >= 3) p.skillCdMul *= 0.95;
  }
  /* 草王词缀核心镶嵌（最多 3 个，小幅常驻） */
  for (const id of (m.sockets || [])) {
    const cb = CORE_BONUS[id]; if (!cb) continue;
    const md = cb.mods || {};
    if (md.powerMul) p.powerMul *= md.powerMul;
    if (md.comboHoldAdd) p.comboHoldAdd += md.comboHoldAdd;
    if (md.propCountMul) p.propCountMul *= md.propCountMul;
    if (md.speedMul) p.speedMul *= md.speedMul;
  }
  p.propRespawnMul = Math.max(0.45, Math.min(1.2, p.propRespawnMul));
  return p;
}

/* ---------------- 订单与声望 ---------------- */
export function repOf(meta, npcId) { return (meta.rep && meta.rep[npcId]) || 0; }
export function repLevel(meta, npcId) { return Math.min(REP_MAX, Math.floor(((meta.rep && meta.rep[npcId]) || 0) / REP_STEP)); }
export function repInfo(meta, npcId) {
  const rep = (meta.rep && meta.rep[npcId]) || 0;
  const lv = repLevel(meta, npcId);
  return { rep, lv, max: REP_MAX, cur: lv >= REP_MAX ? REP_STEP : rep - lv * REP_STEP, need: REP_STEP };
}
function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const wk = Math.ceil((((t - y0) / 86400000) + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(wk).padStart(2, '0')}`;
}
function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function generateOrders(meta, now = new Date(), nonce = 0) {
  const wk = weekKey(now);
  const rng = rngFrom(`orders|${wk}|${nonce}|${Math.floor((meta.orders && meta.orders.nonce) || 0)}`);
  const pool = ORDER_TYPES.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
  const list = NPCS.map((npc, i) => {
    const ot = pool[i % pool.length];
    const tierIdx = Math.floor(rng() * ot.tiers.length);
    const tier = ot.tiers[tierIdx];
    let rc = tier.c, rd = tier.d, rep = tier.rep;
    if (npc.id === 'grain') rc = Math.round(rc * 1.3), rd = Math.round(rd * 0.8);
    else if (npc.id === 'herb') rc = Math.round(rc * 0.8), rd = Math.round(rd * 1.4);
    return { npc: npc.id, type: ot.id, target: tier.target, label: ot.label(tier.target), rewardCoin: rc, rewardDust: rd, rep, progress: 0, done: false, claimed: false };
  });
  meta.orders.week = wk;
  meta.orders.list = list;
  return list;
}
export function ensureOrders(meta, now = new Date()) {
  const wk = weekKey(now);
  if (!meta.orders || meta.orders.week !== wk || !Array.isArray(meta.orders.list) || meta.orders.list.length !== 3) {
    if (!meta.orders) meta.orders = { week: '', list: [], refreshDay: '', nonce: 0 };
    generateOrders(meta, now);
  }
  if (!meta.rep) meta.rep = {};
  for (const n of NPCS) if (meta.rep[n.id] === undefined) meta.rep[n.id] = 0;
  return meta.orders.list;
}
export function orderMetric(result, type) {
  if (!result) return 0;
  if (type === 'cuts') return result.cuts || 0;
  if (type === 'combo') return result.maxCombo || 0;
  if (type === 'props') return result.props || 0;
  if (type === 'kings') return result.kings || 0;
  if (type === 'clear') return result.reason === 'clear' ? 1 : 0;
  if (type === 'skills') return result.skillsUsed || 0;
  return 0;
}
export function recordOrderResult(meta, result, now = new Date()) {
  ensureOrders(meta, now);
  let newlyDone = 0;
  for (const o of meta.orders.list) {
    if (o.claimed) continue;
    const v = orderMetric(result, o.type);
    if (v > o.progress) o.progress = Math.min(o.target, v);
    if (!o.done && o.progress >= o.target) { o.done = true; newlyDone++; }
  }
  return newlyDone;
}
export function claimOrder(meta, idx, cs, xs) {
  ensureOrders(meta);
  const o = meta.orders.list[idx];
  if (!o) return { ok: false, msg: '没有这个订单' };
  if (!o.done) return { ok: false, msg: '订单还没完成' };
  if (o.claimed) return { ok: false, msg: '该订单已领取' };
  o.claimed = true;
  if (!meta.rep) meta.rep = {};
  const before = repLevel(meta, o.npc);
  meta.rep[o.npc] = (meta.rep[o.npc] || 0) + o.rep;
  const after = repLevel(meta, o.npc);
  cs.coins = (cs.coins || 0) + o.rewardCoin;
  xs.dust = (xs.dust || 0) + o.rewardDust;
  meta.stats.ordersDone = (meta.stats.ordersDone || 0) + 1;
  const npc = NPCS.find(n => n.id === o.npc);
  return { ok: true, msg: `领取 ${npc ? npc.name : ''} 订单：🪙 ${fmtInt(o.rewardCoin)} + ✦ ${fmtInt(o.rewardDust)} + ${o.rep} 声望`, coin: o.rewardCoin, dust: o.rewardDust, rep: o.rep, repLevelUp: after > before, repLevel: after };
}
export function ordersRefreshState(meta, now = new Date()) {
  ensureOrders(meta, now);
  const used = meta.orders.refreshDay === dayKey(now);
  return { canRefresh: !used, refreshUsed: used, week: meta.orders.week };
}
export function refreshOrders(meta, now = new Date()) {
  ensureOrders(meta, now);
  const today = dayKey(now);
  if (meta.orders.refreshDay === today) return { ok: false, msg: '今日已刷新过订单，明天再来' };
  meta.orders.nonce = (meta.orders.nonce || 0) + 1;
  meta.orders.refreshDay = today;
  generateOrders(meta, now, meta.orders.nonce);
  return { ok: true, msg: '已刷新今日村庄订单' };
}

/* ---------------- 工坊地图 ---------------- */
export function blankWorkshopGrid() { return '.'.repeat(WORKSHOP_GRID * WORKSHOP_GRID); }
function validGrid(g) {
  if (typeof g !== 'string' || g.length !== WORKSHOP_GRID * WORKSHOP_GRID) return false;
  for (let i = 0; i < g.length; i++) if (WORKSHOP_CHARS.indexOf(g[i]) < 0) return false;
  return true;
}
export function normalizeWorkshopMap(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const w = WORKSHOP_SIZES.some(s => s.w === Number(raw.w)) ? Number(raw.w) : 36;
  if (!validGrid(raw.grid)) return null;
  const grass = raw.grid.split('').filter(c => c >= '0' && c <= '7').length;
  if (grass < 8) return null;
  const mechRaw = raw.grid.split('').filter(c => WORKSHOP_MECH_CHARS.indexOf(c) >= 0).length;
  if (mechRaw > WORKSHOP_MAX_MECH) return null;
  return {
    id: String(raw.id || ('w' + Date.now().toString(36))).slice(0, 24),
    name: String(raw.name || '未命名草田').slice(0, 12),
    w, grid: raw.grid,
    bestClear: Math.max(0, Number(raw.bestClear) || 0),
    firstReward: !!raw.firstReward,
    challenge: normalizeWorkshopChallenge(raw.challenge)
  };
}
export function encodeWorkshop(map) {
  const c = normalizeWorkshopChallenge(map.challenge);
  const plain = c.time === 0 && c.weather === 'auto' && !c.noItems;
  if (plain) return 'GR1.' + btoa(`${map.w}|${map.grid}`);
  return 'GR2.' + btoa(`${map.w}|${map.grid}|${c.time}|${c.weather}|${c.noItems ? 1 : 0}`);
}
export function decodeWorkshop(code) {
  try {
    const s = String(code || '').trim();
    const is2 = s.startsWith('GR2.');
    if (!is2 && !s.startsWith('GR1.')) return { ok: false, msg: '分享码格式不对（应以 GR1. 或 GR2. 开头）' };
    const raw = atob(s.slice(4));
    const p = raw.indexOf('|'); if (p < 0) return { ok: false, msg: '分享码内容损坏' };
    const w = Number(raw.slice(0, p));
    const parts = raw.slice(p + 1).split('|');
    const grid = parts[0];
    if (!WORKSHOP_SIZES.some(x => x.w === w)) return { ok: false, msg: '分享码里的田地尺寸不支持' };
    if (!validGrid(grid)) return { ok: false, msg: '分享码里的地图网格无效' };
    const grass = grid.split('').filter(c => c >= '0' && c <= '7').length;
    const mech = grid.split('').filter(c => WORKSHOP_MECH_CHARS.indexOf(c) >= 0).length;
    if (grass < 8) return { ok: false, msg: '地图至少需要 8 格草' };
    if (mech > WORKSHOP_MAX_MECH) return { ok: false, msg: `机关格最多 ${WORKSHOP_MAX_MECH} 个` };
    let challenge = defaultWorkshopChallenge();
    if (is2 && parts.length >= 4) challenge = normalizeWorkshopChallenge({ time: parts[1], weather: parts[2], noItems: parts[3] === '1' });
    return { ok: true, w, grid, challenge };
  } catch (e) { return { ok: false, msg: '分享码无法解析' }; }
}
export function saveWorkshopMap(meta, raw) {
  const mp = normalizeWorkshopMap(raw);
  if (!mp) return { ok: false, msg: `地图无效：至少 8 格草、机关最多 ${WORKSHOP_MAX_MECH} 格、12×12 网格` };
  const maps = meta.workshop.maps;
  const idx = maps.findIndex(x => x.id === mp.id);
  if (idx >= 0) { maps[idx] = Object.assign({}, maps[idx], mp); return { ok: true, msg: `已保存「${mp.name}」`, map: maps[idx] }; }
  if (maps.length >= WORKSHOP_MAX_MAPS) return { ok: false, msg: `工坊最多保存 ${WORKSHOP_MAX_MAPS} 张图，请先删除一张` };
  maps.push(mp);
  return { ok: true, msg: `已保存「${mp.name}」`, map: mp };
}
export function deleteWorkshopMap(meta, id) {
  const idx = meta.workshop.maps.findIndex(m => m.id === id);
  if (idx < 0) return false;
  meta.workshop.maps.splice(idx, 1); return true;
}
export function workshopMap(meta, id) { return meta.workshop.maps.find(m => m.id === id) || null; }

export function fmtInt(n) { return Math.round(Number(n) || 0).toLocaleString('en-US'); }
