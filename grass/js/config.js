/* 割草 · 配置与数值表（纯数据与纯函数，无副作用，可单独被测试引用） */

export const APP = {
  name: '割草',
  version: 'V0.1.4.10',
  subtitle: '3D 割草模拟 · 越割越快',
  author: '小严23',
  bilibili: 'https://b23.tv/B35VmGK',
  buildDate: '2027-01-03'
};

/* 清空机制：已割比例达到 CLEAR_THRESHOLD 即自动清掉剩余草并按清场结算发清场奖励 CLEAR_BONUS_RATE；
   已割比例达到 RADAR_AT 后，右下角出现缩略图雷达高亮剩余草丛 */
export const CLEAR_THRESHOLD = 0.95;
export const CLEAR_BONUS_RATE = 0.35;
export const RADAR_AT = 0.80;

/* 地图大小（正方形边长，世界单位）；unlock 为金币玩法里解锁这块田需要的草币（0 = 开局就有） */
export const MAPS = [
  { id: 'xs', name: '迷你田', w: 16, unlock: 0,     desc: '16×16 · 起步' },
  { id: 's',  name: '小田',   w: 24, unlock: 0,     desc: '24×24 · 试手' },
  { id: 'm',  name: '标准田', w: 36, unlock: 45000,  desc: '36×36 · 推荐' },
  { id: 'l',  name: '大田',   w: 48, unlock: 700000, desc: '48×48 · 进阶' },
  { id: 'xl', name: '超级田', w: 62, unlock: 4000000, desc: '62×62 · 割草机主场' }
];

/* 草的大小：mul 控制草株高宽，yieldMul 控制单株收益 */
export const GRASS_SIZES = [
  { id: 's',  name: '矮草',   mul: 0.75, yieldMul: 0.8,  desc: '草矮好割，单株收益低' },
  { id: 'm',  name: '标准草', mul: 1.0,  yieldMul: 1.0,  desc: '标准高度与收益' },
  { id: 'l',  name: '高草',   mul: 1.35, yieldMul: 1.45, desc: '草更高大，单株收益更高' },
  { id: 'xl', name: '巨型草', mul: 1.75, yieldMul: 2.0,  desc: '巨草田，单株收益最高' }
];

/* 普通草丛种类（8 种）：tough 为硬度（累计伤害达到硬度才割断），yieldMul 为单株收益倍率 */
export const KINDS = [
  { id: 0, name: '翠草',   toughMin: 1, toughMax: 2,  yieldMul: 1.0,  weight: 40, scaleMul: 1.0,  color: 0x3fae4a, desc: '最常见的青翠小草，一刀就断。' },
  { id: 1, name: '长草',   toughMin: 3, toughMax: 4,  yieldMul: 1.9,  weight: 16, scaleMul: 1.32, color: 0x7fcf4a, desc: '高高挑起的长叶草，要一点割力。' },
  { id: 2, name: '铁线草', toughMin: 5, toughMax: 8,  yieldMul: 3.6,  weight: 9,  scaleMul: 1.12, color: 0x3f8f8c, desc: '茎干像铁丝，硬但收益稳。' },
  { id: 3, name: '金草',   toughMin: 2, toughMax: 3,  yieldMul: 8.0,  weight: 4,  scaleMul: 0.95, color: 0xf5c542, desc: '通体发光的金草，单株收益极高。' },
  { id: 4, name: '紫云英', toughMin: 2, toughMax: 4,  yieldMul: 2.4,  weight: 11, scaleMul: 1.18, color: 0xa78bfa, desc: '紫色花穗，柔软好割、收益不错。' },
  { id: 5, name: '露珠草', toughMin: 4, toughMax: 6,  yieldMul: 4.2,  weight: 8,  scaleMul: 1.05, color: 0x7dd3fc, desc: '叶尖挂露微微闪光，收益较高。' },
  { id: 6, name: '荆棘草', toughMin: 8, toughMax: 12, yieldMul: 7.5,  weight: 5,  scaleMul: 1.25, color: 0xb4532a, desc: '带刺硬茬，需要很高的割力或多刀。' },
  { id: 7, name: '星辉草', toughMin: 6, toughMax: 10, yieldMul: 14.0, weight: 2,  scaleMul: 1.1,  color: 0xfef3c7, desc: '稀有的星辉草，一株顶十几株翠草。' }
];

/* 道具草（随机出现、割到后触发短时增益；每种有独立 3D 建模） */
export const PROPS = [
  { id: 'rush',    name: '疾风草',   icon: '🌪️', color: 0x5eead4, buff: 'rate',  mult: 2.2, dur: 10, desc: '割到后 10 秒内攻速 ×2.2，刀光连成一片' },
  { id: 'feather', name: '轻羽草',   icon: '🪶', color: 0xe2e8f0, buff: 'speed', mult: 1.8, dur: 10, desc: '割到后 10 秒内移动速度 ×1.8' },
  { id: 'chili',   name: '赤焰椒草', icon: '🌶️', color: 0xff5a3c, buff: 'crit',  mult: 1,   dur: 8,  full: true, desc: '割到后 8 秒内必定暴击（暴击伤害 ×2）' },
  { id: 'fan',     name: '巨镰草',   icon: '🌿', color: 0x84cc16, buff: 'power', mult: 2.0, rangeMul: 1.5, dur: 10, desc: '割到后 10 秒内割力 ×2、割幅 ×1.5' },
  { id: 'wide',    name: '扩幅草',   icon: '🍃', color: 0x34d399, buff: 'range', mult: 1.5, dur: 10, desc: '割到后 10 秒内割草范围 ×1.5，一刀扫一片' },
  { id: 'coin',    name: '招财草',   icon: '🪙', color: 0xffd75e, buff: 'luck',  mult: 2.0, dur: 12, desc: '割到后 12 秒内草币 / 经验收益 ×2' }
];
export const PROP_DUR = 10;
/* 道具草基础密度（株数占比）与复生时间（秒） */
export const PROP_DENSITY = 0.0016;

/* 道具草组合规则见下方 COMBOS（同时生效的两种增益触发组合） */

/* ---------- 工具（5 把，金币玩法里逐把解锁并单独强化到 TOOL_MAX_LV 级） ---------- */
export const TOOLS = [
  { id: 'sickle', name: '小镰刀',     icon: '🌾', unlock: 0,       xpUnlock: 0,     upBase: 4800,  power: 1.3,  rate: 2.3, range: 1.5,  speedMul: 1.0,  desc: '一把顺手的小镰刀，轻快灵活，适合起步。' },
  { id: 'scythe', name: '镰刀',       icon: '⚔️', unlock: 90000,   xpUnlock: 400,   upBase: 19200, power: 2.7,  rate: 2.7, range: 1.95, speedMul: 1.0,  desc: '更长的刃口，割得更快、范围更宽。' },
  { id: 'long',   name: '长柄大镰',   icon: '🌀', unlock: 520000,  xpUnlock: 3500,  upBase: 72000, power: 4.8,  rate: 2.5, range: 2.8,  speedMul: 0.97, desc: '抡一圈割一片，长草也扛不住。' },
  { id: 'twin',   name: '双刃回旋镰', icon: '✳️', unlock: 2400000, xpUnlock: 15000, upBase: 208000, power: 8.0, rate: 3.6, range: 3.5,  speedMul: 1.0,  desc: '双刃绕身旋转，走到哪削到哪。' },
  { id: 'mower',  name: '割草机',     icon: '🛻', unlock: 10000000, xpUnlock: 60000, upBase: 520000, power: 14.0, rate: 5.8, range: 4.4,  speedMul: 1.06, desc: '引擎一响，荆棘草也成片倒下。' }
];
/* V0.1.1.2：工具最高 Lv52（含 Lv1），Lv1→Lv52 共 51 次强化；每次强化花费 = upBase × 1.18^(lv-1)（lv 为当前等级） */
export const TOOL_MAX_LV = 52;
export const TOOL_UP_RATE = 1.18;
/* 每比 1 级多 1 级带来的加成（成长放缓：Lv52 时割力 ×3.55、攻速 ×2.02、割幅 ×1.408） */
export const TOOL_LV = { power: 0.05, rate: 0.02, range: 0.008 };
/* 当前等级 lv → lv+1 的强化花费（lv 1..51） */
export function toolUpCost(tool, lv) {
  return Math.round(tool.upBase * Math.pow(TOOL_UP_RATE, lv - 1));
}
/* Lv1 一次强化到 Lv52 的累计花费（用于展示） */
export function toolUpTotal(tool) {
  let s = 0;
  for (let lv = 1; lv < TOOL_MAX_LV; lv++) s += toolUpCost(tool, lv);
  return s;
}

/* 金币玩法的永久属性（含道具草掉落概率）——成长放缓：基础价 ×5、成长 1.48~1.50，每级加成大幅调低 */
export const ATTRS = [
  { id: 'power', name: '割力',   icon: '⚔️', max: 20, base: 2250, growth: 1.50, step: 0.15,  effect: v => `割力 +${(v * 0.15).toFixed(2)}` },
  { id: 'rate',  name: '攻速',   icon: '⚡', max: 20, base: 2450, growth: 1.50, step: 0.015, effect: v => `攻速 +${Math.round(v * 1.5)}%` },
  { id: 'range', name: '割幅',   icon: '⭕', max: 20, base: 2250, growth: 1.50, step: 0.01,  effect: v => `割草范围 +${Math.round(v * 1)}%` },
  { id: 'speed', name: '脚步',   icon: '👟', max: 15, base: 1900, growth: 1.48, step: 0.01,  effect: v => `移动速度 +${Math.round(v * 1)}%` },
  { id: 'crit',  name: '暴击',   icon: '💥', max: 15, base: 3400, growth: 1.50, step: 0.008, effect: v => `暴击率 +${(v * 0.8).toFixed(1)}%（暴击：一刀更狠、收益×2）` },
  { id: 'luck',  name: '财运',   icon: '🍀', max: 20, base: 2650, growth: 1.50, step: 0.025, effect: v => `草币收益 +${(v * 2.5).toFixed(1)}%` },
  { id: 'drop',  name: '道具草', icon: '🌱', max: 20, base: 5625, growth: 1.50, step: 0.025, effect: v => `道具草掉落概率 +${(v * 2.5).toFixed(1)}%（同一块田里出现更多道具草）` }
];
/* 当前等级 lv → lv+1 的花费 */
export function attrCost(attr, lv) {
  return Math.round(attr.base * Math.pow(attr.growth, lv));
}

/* 基础移动速度（世界单位/秒） */
export const BASE_SPEED = 5.2;
/* 连斩：每次割到草丛叠加，1.25 秒内没有新收割就清零 */
export const COMBO_HOLD = 1.25;
export const COMBO_MAX_COUNT = 600;   /* 计入加成的连斩上限 */
export const COMBO_STEP = 0.004;      /* 每 1 连斩 +0.4% 收益 */

/* ---------- 连斩奖励「割意」（V0.1.1.2）----------
   连斩达到 50 触发 5 秒「割意」：移速 +15%、攻速 +20%；
   连斩达到 100 触发 5 秒「割意·狂」：移速 +20%、攻速 +25%、割幅 +15%；
   断连（连斩归零）时「割意」立即结束，「割意·狂」优先于「割意」。 */
export const COMBO_EMBRACE = [
  { at: 50,  id: 'yi',       name: '割意',     icon: '🔥', dur: 5, mods: { speedMul: 1.15, rateMul: 1.20 } },
  { at: 100, id: 'yi_kuang', name: '割意·狂', icon: '🌋', dur: 5, mods: { speedMul: 1.20, rateMul: 1.25, rangeMul: 1.15 } }
];
/* 当前连斩达到的最高档（0 = 无，1 = 割意，2 = 割意·狂） */
export function comboEmbraceIndex(combo) {
  let n = 0;
  for (const e of COMBO_EMBRACE) if (combo >= e.at) n++;
  return n;
}

/* ---------- 道具草组合（V0.1.1.2）：同时生效的两种增益触发组合 ----------
   pair: 需要同时生效的增益键（PROPS 的 buff 键，或 'double' = 双倍收益卷轴）
   mods: 组合期间叠加的属性修正；push: 周期性脚下自动割草（推草机） */
export const COMBOS = [
  { id: 'chain_slash',  name: '连环斩',   icon: '⚡', pair: ['rate', 'crit'],   mods: { rateMul: 1.15, critMult: 2.5 }, desc: '攻速 +15%，暴击收益 ×2.5' },
  { id: 'weed_mower',   name: '推草机',   icon: '🚜', pair: ['speed', 'range'], mods: { speedMul: 1.10 }, push: { every: 0.5, radiusMul: 0.9, powerMul: 0.9 }, desc: '移速 +10%，每 0.5 秒在脚下自动割一圈（半径 0.9×割幅，伤害 0.9×割力）' },
  { id: 'triple_gain',  name: '三倍收益', icon: '💰', pair: ['double', 'luck'], mods: { luckMul: 0.75 }, desc: '双倍收益 × 招财草同时生效时，总收益按 ×3 结算' },
  { id: 'gale_combo',   name: '疾风连斩', icon: '💨', pair: ['rate', 'speed'],  mods: { speedMul: 1.10, comboHold: 0.35 }, desc: '移速 +10%，连斩保持 +0.35 秒' },
  { id: 'flame_scythe', name: '巨镰烈焰', icon: '🔥', pair: ['crit', 'power'],  mods: { powerMul: 1.20, rangeMul: 1.10 }, desc: '割力 +20%，割幅 +10%' }
];
export function findCombo(id) { return COMBOS.find(c => c.id === id); }
export function activeCombos(buffs) {
  const out = [];
  if (!buffs) return out;
  for (const c of COMBOS) {
    if ((buffs[c.pair[0]] || 0) > 0 && (buffs[c.pair[1]] || 0) > 0) out.push(c);
  }
  return out;
}

/* ---------- 草王（V0.1.1.2）：已割 ≥80% 时在剩余站立草中必刷 1 株巨型草王 ---------- */
export const KING = {
  spawnAt: 0.80,      /* 已割比例达到 80% 必刷 */
  hp: 40,             /* 固定硬度 40，可被多刀 / 道具 / 技能慢慢磨倒 */
  scale: 2.5,         /* 体积 ×2.5 */
  rewardRate: 0.12,   /* 割倒赏金 = 本局已得草币（经验玩法为得分）的 12% */
  rewardMin: 100,
  dropProps: 2,       /* 必掉 2 个道具草 */
  radiusMul: 1.6      /* 命中半径 = max(0.9, spacing × 1.6) */
};
export const BOSS_RESPAWN_XP = 35;   /* 经验玩法里草王倒下后 35 秒可再次刷新 */

/* ---------- 草王词缀（V0.1.2.1）：每只草王随机携带 1 个，改变打法 ---------- */
export const KING_AFFIXES = [
  { id: 'stone',  name: '磐石', icon: '🪨', hpMul: 1.5, rewardMul: 2.0, dropProps: 2, desc: '血量 ×1.5，赏金 ×2，奖励翻倍' },
  { id: 'regen',  name: '再生', icon: '💚', hpMul: 1.0, regen: 0.5, rewardMul: 1.0, dropProps: 2, desc: '每秒回复 0.5 点硬度，要攒爆发一次割倒' },
  { id: 'bounty', name: '丰饶', icon: '🎁', hpMul: 1.0, rewardMul: 1.0, dropProps: 3, desc: '倒下必掉 3 个道具草' },
  { id: 'swift',  name: '疾行', icon: '👣', hpMul: 1.0, rewardMul: 1.2, speed: 1.15, dropProps: 2, desc: '缓慢朝玩家移动，赏金 ×1.2' }
];
export function findKingAffix(id) { return KING_AFFIXES.find(a => a.id === id) || KING_AFFIXES[0]; }
/* 雾天专属草王（不在普通词缀池里，计入图鉴 kings） */
export const BOSS_MIST = { id: 'mist', name: '雾隐', icon: '🌫️', hpMul: 1.0, rewardMul: 1.1, dropProps: 3, desc: '雾天专属：多掉 1 个道具草、赏金 ×1.1' };

/* ---------- 5 把工具自带基础动作（不占技能树，独立冷却；右键 / 空格 或触屏按钮触发） ---------- */
export const TOOL_ACTIONS = {
  sickle: { id: 'sickle_act', name: '回旋斩', icon: '🌀', cd: 7, type: 'radial', radiusMul: 1.8, powerMul: 1.4, desc: '回旋斩：周围 1.8×割幅，1.4×割力（冷却 7 秒）' },
  scythe: { id: 'scythe_act', name: '钩割成排', icon: '🪝', cd: 8, type: 'line', lenMul: 3.2, widthMul: 1.3, powerMul: 1.5, desc: '钩割成排：前方直排 3.2×割幅长、1.3×割幅宽，1.5×割力（冷却 8 秒）' },
  long:   { id: 'long_act', name: '直线横扫', icon: '➖', cd: 9, type: 'line', lenMul: 4.6, widthMul: 1.15, powerMul: 1.6, desc: '直线横扫：前方长条 4.6×割幅长、1.15×割幅宽，1.6×割力（冷却 9 秒）' },
  twin:   { id: 'twin_act', name: '双刃交替', icon: '✳️', cd: 7, type: 'twin', sideMul: 1.05, radiusMul: 1.7, powerMul: 1.35, desc: '双刃交替：左右两侧各扫一圈 1.7×割幅，1.35×割力（冷却 7 秒）' },
  mower:  { id: 'mower_act', name: '引擎冲刺', icon: '🛻', cd: 10, type: 'dash', dur: 3, speedMul: 1.35, radiusMul: 1.1, powerMul: 1.1, desc: '引擎冲刺：朝当前方向冲刺 3 秒，沿途碾压带草（冷却 10 秒）' }
};

/* ---------- 季节（7 天轮换，春→夏→秋→冬）与局内天气（V0.1.2.1） ---------- */
export const SEASONS = [
  { id: 'spring', name: '春', icon: '🌸', yieldMul: 1.10, speedMul: 1.0, toughMul: 1.0, regrowMul: 1.0, kingRewardMul: 1.0, desc: '草币 / 经验收益 +10%' },
  { id: 'summer', name: '夏', icon: '☀️', yieldMul: 1.0, speedMul: 1.0, toughMul: 1.0, regrowMul: 0.8, kingRewardMul: 1.0, desc: '经验玩法草复生更快（间隔 ×0.8）' },
  { id: 'autumn', name: '秋', icon: '🍂', yieldMul: 1.0, speedMul: 1.0, toughMul: 1.0, regrowMul: 1.0, kingRewardMul: 1.25, desc: '草王赏金 +25%' },
  { id: 'winter', name: '冬', icon: '❄️', yieldMul: 1.0, speedMul: 0.95, toughMul: 1.15, regrowMul: 1.0, kingRewardMul: 1.0, desc: '移速 -5%，草硬度 +15%' }
];
export const SEASON_DAYS = 7;
export function seasonOf(date) {
  const d = date ? new Date(date) : new Date();
  const day = Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  const idx = Math.floor(day / SEASON_DAYS) % SEASONS.length;
  return SEASONS[(idx + SEASONS.length) % SEASONS.length];
}
export const WEATHERS = [
  { id: 'clear', name: '晴', icon: '🌤️', windMul: 1.0, propRespawnMul: 1.0, fogNear: 26, fogFar: 66, desc: '无特殊影响（安稳收割）', rule: '晴：无额外机制' },
  { id: 'rain',  name: '雨', icon: '🌧️', windMul: 0.85, propRespawnMul: 0.7, fogNear: 22, fogFar: 56, desc: '道具草复生 ×0.7；每 8–12 秒落雷劈倒一丛草（2.5×割力，可伤草王）', rule: '雨：随机落雷' },
  { id: 'wind',  name: '风', icon: '🌬️', windMul: 1.7, propRespawnMul: 1.0, fogNear: 26, fogFar: 62, desc: '风更大；风车吹割效率 ×1.5（伤害与范围提升）', rule: '风：风车增强 ×1.5' },
  { id: 'dusk',  name: '雾', icon: '🌫️', windMul: 0.9, propRespawnMul: 1.1, fogNear: 17, fogFar: 46, desc: '视野更近；雷达只在自身附近显示；草王变为雾隐草王（多掉 1 个道具草）', rule: '雾：雾隐草王' }
];
export function rollWeather(rng) {
  const r = (typeof rng === 'function' ? rng() : Math.random());
  return WEATHERS[Math.max(0, Math.min(WEATHERS.length - 1, Math.floor(r * WEATHERS.length)))];
}
export function findSeason(id) { return SEASONS.find(s => s.id === id) || SEASONS[0]; }
export function findWeather(id) { return WEATHERS.find(w => w.id === id) || WEATHERS[0]; }

/* ---------- 经验玩法（与金币玩法完全独立：自己的存档、自己的商店、自己的局内设置） ---------- */
export const XP_MODE = { duration: 180, baseTool: 'sickle', regrowMin: 5.5, regrowMax: 9 };
export const XP_DURATIONS = [
  { sec: 60,  name: '60 秒',  desc: '速试' },
  { sec: 120, name: '120 秒', desc: '短局' },
  { sec: 180, name: '180 秒', desc: '标准' },
  { sec: 300, name: '300 秒', desc: '长局' }
];
/* 难度：toughMul 草丛硬度倍率；regrowMul 复生间隔倍率（越小复生越快）；rewardMul 本局得分 / 星屑倍率 */
export const XP_DIFFS = [
  { id: 'easy', name: '轻松', toughMul: 0.7,  regrowMul: 1.45, rewardMul: 0.8, desc: '草更软、复生更慢；得分与星屑 ×0.8' },
  { id: 'std',  name: '标准', toughMul: 1.0,  regrowMul: 1.0,  rewardMul: 1.0, desc: '标准硬度与复生速度' },
  { id: 'hard', name: '挑战', toughMul: 1.6,  regrowMul: 0.65, rewardMul: 1.5, desc: '草更硬、复生更快；得分与星屑 ×1.5' }
];
/* 经验玩法的独立商店属性（花星屑升级，与金币玩法无关） */
export const XP_ATTRS = [
  { id: 'power', name: '割力',   icon: '⚔️', max: 15, base: 30, growth: 1.42, step: 0.8,  effect: v => `开局割力 +${(v * 0.8).toFixed(1)}` },
  { id: 'rate',  name: '攻速',   icon: '⚡', max: 15, base: 35, growth: 1.42, step: 0.06, effect: v => `开局攻速 +${Math.round(v * 6)}%` },
  { id: 'range', name: '割幅',   icon: '⭕', max: 15, base: 30, growth: 1.42, step: 0.05, effect: v => `开局割幅 +${Math.round(v * 5)}%` },
  { id: 'speed', name: '脚步',   icon: '👟', max: 10, base: 25, growth: 1.4,  step: 0.04, effect: v => `开局移速 +${Math.round(v * 4)}%` },
  { id: 'crit',  name: '暴击',   icon: '💥', max: 10, base: 45, growth: 1.42, step: 0.03, effect: v => `开局暴击率 +${Math.round(v * 3)}%` },
  { id: 'xp',    name: '悟性',   icon: '📘', max: 15, base: 40, growth: 1.42, step: 0.08, effect: v => `经验获取 +${Math.round(v * 8)}%` },
  { id: 'combo', name: '连斩',   icon: '🔥', max: 10, base: 50, growth: 1.42, step: 0.08, effect: v => `连斩加成 +${Math.round(v * 8)}%，连斩保持 +0.15 秒` },
  { id: 'drop',  name: '道具草', icon: '🌱', max: 15, base: 60, growth: 1.42, step: 0.10, effect: v => `道具草掉落概率 +${Math.round(v * 10)}%` }
];
/* 每 1 星屑对应多少分（结算时 星屑 = floor(得分 / XP_DUST_DIV)） */
export const XP_DUST_DIV = 25000;
/* 割草收益折算为经验的倍率（收益数值 → 经验值） */
export const XP_GAIN = 0.5;
/* 经验玩法升级所需经验（按当前等级，指数曲线） */
export function xpNeed(level) {
  return Math.round(14 * Math.pow(1.62, level - 1));
}
/* 升级三选一里的属性强化池 */
export const XP_UPGRADES = [
  { id: 'rate',  name: '磨刀霍霍', icon: '⚡', desc: '攻速 +16%',                 apply: r => { r.rateMul *= 1.16; } },
  { id: 'range', name: '横扫千军', icon: '🌀', desc: '割幅 +14%',                 apply: r => { r.rangeMul *= 1.14; } },
  { id: 'power', name: '锋利刃口', icon: '⚔️', desc: '割力 +1.2',                 apply: r => { r.powerAdd += 1.2; } },
  { id: 'speed', name: '轻快脚步', icon: '👟', desc: '移动速度 +10%',             apply: r => { r.speedMul *= 1.10; } },
  { id: 'crit',  name: '致命一击', icon: '💥', desc: '暴击率 +8%',                apply: r => { r.critAdd += 0.08; } },
  { id: 'xp',    name: '熟能生巧', icon: '📘', desc: '经验获取 +18%',             apply: r => { r.xpMul *= 1.18; } },
  { id: 'combo', name: '连斩大师', icon: '🔥', desc: '连斩加成 +12%，连斩保持 +0.3 秒', apply: r => { r.comboBonus += 0.12; r.comboHold += 0.3; } }
];
/* 流派专精卡（6 张，比普通强化更专精的成体系路线卡） */
export const XP_SPECS = [
  { id: 'spec_range', name: '流派·横扫专精', icon: '🌐', desc: '割幅 +24%，割力 +0.6', spec: true, apply: r => { r.rangeMul *= 1.24; r.powerAdd += 0.6; } },
  { id: 'spec_crit',  name: '流派·鹰眼专精', icon: '🎯', desc: '暴击率 +15%，暴击收益提升为 ×2.5', spec: true, apply: r => { r.critAdd += 0.15; r.critMult = Math.max(r.critMult, 2.5); } },
  { id: 'spec_prop',  name: '流派·采药专精', icon: '🌿', desc: '道具草增益时长 +30%，道具草掉落 +0.25', spec: true, apply: r => { r.propDurMul *= 1.30; r.dropAdd += 0.25; } },
  { id: 'spec_combo', name: '流派·连斩专精', icon: '🔥', desc: '连斩加成 +18%，连斩保持 +0.45 秒', spec: true, apply: r => { r.comboBonus += 0.18; r.comboHold += 0.45; } },
  { id: 'spec_power', name: '流派·重刃专精', icon: '🪓', desc: '割力 +2.4，暴击率 +5%', spec: true, apply: r => { r.powerAdd += 2.4; r.critAdd += 0.05; } },
  { id: 'spec_swift', name: '流派·疾行专精', icon: '💨', desc: '移速 +18%，攻速 +10%', spec: true, apply: r => { r.speedMul *= 1.18; r.rateMul *= 1.10; } }
];

/* ---------- 经验玩法：双分支进化（每把工具两条专属分支，三选一里二选一，本局选定后锁定） ----------
   mods：立即生效的成长倍率；pulse：每隔 every 秒对周围/前方自动释放一次自动技能；
   pulseSwings：每 N 次挥割追加一次自动技能 */
export const EVOLUTIONS = {
  sickle: { lv: 2, branches: [
    { id: 'sickle_whirl', name: '回旋刃', icon: '🌀', desc: '割幅 +35%、攻速 +12%；每 6 秒放出回旋斩（半径 1.8×割幅，伤害 1.5×割力）',
      mods: { rangeMul: 1.35, rateMul: 1.12 }, pulse: { every: 6, shape: 'radial', radiusMul: 1.8, powerMul: 1.5 } },
    { id: 'sickle_blood', name: '血镰', icon: '🩸', desc: '割力 +65%、暴击率 +12%；暴击收益从 ×2 提升为 ×3',
      mods: { powerMul: 1.65, critAdd: 0.12, critMult: 3 } }
  ] },
  scythe: { lv: 5, branches: [
    { id: 'scythe_moon', name: '月牙巨镰', icon: '🌙', desc: '割幅 +25%、割力 +45%；每 5 秒向前挥出月牙镰光（长 4.5×割幅、宽 1.6×割幅，伤害 2.2×割力）',
      mods: { rangeMul: 1.25, powerMul: 1.45 }, pulse: { every: 5, shape: 'line', lenMul: 4.5, widthMul: 1.6, powerMul: 2.2 } },
    { id: 'scythe_gale', name: '疾风镰', icon: '🌬️', desc: '攻速 +35%、移速 +15%；每 10 次挥割追加一次全向镰风（半径 1.3×割幅，伤害 1.1×割力）',
      mods: { rateMul: 1.35, speedMul: 1.15 }, pulseSwings: { every: 10, shape: 'radial', radiusMul: 1.3, powerMul: 1.1 } }
  ] },
  long: { lv: 8, branches: [
    { id: 'long_reaper', name: '收割机长刃', icon: '🌪️', desc: '割幅 +30%、割力 +55%；每 7 秒原地横扫一圈（半径 1.6×割幅，伤害 2.2×割力）',
      mods: { rangeMul: 1.30, powerMul: 1.55 }, pulse: { every: 7, shape: 'radial', radiusMul: 1.6, powerMul: 2.2 } },
    { id: 'long_pinwheel', name: '疾风长镰', icon: '🍃', desc: '攻速 +30%、移速 +12%、割幅 +15%；每 8 秒向前劈出长镰光（长 5×割幅、宽 1.4×割幅，伤害 2.4×割力）',
      mods: { rateMul: 1.30, speedMul: 1.12, rangeMul: 1.15 }, pulse: { every: 8, shape: 'line', lenMul: 5, widthMul: 1.4, powerMul: 2.4 } }
  ] },
  twin: { lv: 11, branches: [
    { id: 'twin_storm', name: '四刃风暴', icon: '🌪️', desc: '割幅 +30%、攻速 +28%；每 8 秒放出风暴斩（半径 2.0×割幅，伤害 2.0×割力）',
      mods: { rangeMul: 1.30, rateMul: 1.28 }, pulse: { every: 8, shape: 'radial', radiusMul: 2.0, powerMul: 2.0 } },
    { id: 'twin_eclipse', name: '血月双刃', icon: '🌑', desc: '割力 +60%、暴击率 +15%；暴击收益从 ×2 提升为 ×3',
      mods: { powerMul: 1.60, critAdd: 0.15, critMult: 3 } }
  ] },
  mower: { lv: 14, branches: [
    { id: 'mower_turbo', name: '涡轮增压', icon: '🚀', desc: '攻速 +35%、移速 +15%；每 6 秒向前冲锋斩（长 3.5×割幅、宽 2.0×割幅，伤害 2.2×割力）',
      mods: { rateMul: 1.35, speedMul: 1.15 }, pulse: { every: 6, shape: 'line', lenMul: 3.5, widthMul: 2.0, powerMul: 2.2 } },
    { id: 'mower_heavy', name: '重型刀盘', icon: '⚙️', desc: '割力 +70%、割幅 +25%；每 4 秒释放一次冲击波（半径 1.3×割幅，伤害 1.2×割力）',
      mods: { powerMul: 1.70, rangeMul: 1.25 }, pulse: { every: 4, shape: 'radial', radiusMul: 1.3, powerMul: 1.2 } }
  ] }
};
export function findEvoBranch(toolId, branchId) {
  const e = EVOLUTIONS[toolId];
  if (!e) return null;
  return e.branches.find(b => b.id === branchId) || null;
}

/* 一次性道具（金币 / 经验各自独立商店与 3 格道具栏；price 草币价、dust 星屑价） */
export const ITEMS = [
  { id: 'lasher', name: '强力镰光',     icon: '✴️', color: 0xffd75e, price: 8000,  dust: 120, desc: '立刻朝面朝方向挥出一道强力镰光（约 9×5 格），割断范围内所有草，含硬草。' },
  { id: 'whirl',  name: '旋风清场',     icon: '🌀', color: 0x7dd3fc, price: 12000, dust: 180, desc: '在脚下放出大旋风，8 秒内持续大范围自动割草（半径约 4.4）。' },
  { id: 'double', name: '双倍收益卷轴', icon: '📜', color: 0xffb347, price: 10000, dust: 150, desc: '20 秒内草币 / 经验收益 ×2。' },
  { id: 'mower',  name: '小型割草机',   icon: '🚜', color: 0xf472b6, price: 15000, dust: 220, desc: '选择方向放出小割草机，一路向前割草，直到电量耗尽（14 秒）或冲出田地。' },
  { id: 'drone',  name: '自动无人机',   icon: '🛸', color: 0xa78bfa, price: 18000, dust: 260, desc: '召唤无人机 15 秒，绕着你自动割草。' },
  { id: 'grav',   name: '引力草球',     icon: '🔮', color: 0x60a5fa, price: 16000, dust: 230, desc: '放出一颗引力草球 10 秒，持续把周围约 7 格内的草吸向中心并割伤（每 0.2 秒一次范围伤害）。' },
  { id: 'scarecrow', name: '稻草人',    icon: '🪄', color: 0xfbbf24, price: 14000, dust: 200, desc: '在原地立起稻草人 12 秒，自动收割周围约 3.4 格的草（每 0.35 秒一次）。' }
];
/* V0.1.2.1：道具栏从 3 格扩到最多 5 格（前 3 格默认解锁，第 4/5 格用草币或星屑解锁） */
export const ITEM_BAR_SLOTS = 5;
export const ITEM_BAR_BASE_SLOTS = 3;
export const ITEM_BAR_COSTS = {
  4: { coin: 200000,  dust: 800 },
  5: { coin: 2000000, dust: 6000 }
};
export function itemBarCost(slotNo, kind) {
  const c = ITEM_BAR_COSTS[slotNo];
  if (!c) return 0;
  return kind === 'xp' ? c.dust : c.coin;
}
export const ITEM_TUNE = {
  lasher: { len: 9.5, width: 5.2 },
  whirl: { radius: 4.4, dur: 8, tick: 0.18, powerMul: 1.3, fxColor: 0x7dd3fc },
  drone: { radius: 2.6, orbitR: 2.6, dur: 15, tick: 0.22, radiusCut: 1.9, powerMul: 1.1, fxColor: 0xa78bfa },
  mower: { radius: 2.0, speed: 7.0, dur: 14, tick: 0.08, powerMul: 2.0, fxColor: 0xf472b6 },
  double: { dur: 20, mult: 2 },
  grav: { radius: 7.0, dur: 10, tick: 0.2, powerMul: 1.2, fxColor: 0x60a5fa },
  scarecrow: { radius: 3.4, dur: 12, tick: 0.35, powerMul: 1.0, fxColor: 0xfbbf24 }
};

/* ---------- 转生「田契」（V0.1.2.1）：任意一把工具满 Lv52 可转生 ----------
   每张田契永久加成：草币/经验收益 +20%、割力 +10%、攻速 +5%；上限 20 张。 */
export const REBIRTH = {
  maxTickets: 20, coinRate: 0.20, powerRate: 0.10, rateRate: 0.05,
  firstCoins: 100000, firstTheme: 'tier',
  desc: '每张田契：草币/经验收益 +20%、割力 +10%、攻速 +5%（上限 20 张）；首次转生赠送 10 万草币与专属田皮，保留统计 / 成就 / 图鉴 / 外观。'
};
export function rebirthOf(save) {
  const tickets = Math.max(0, Math.min(REBIRTH.maxTickets, Math.floor(Number(save && save.rebirth) || 0)));
  return {
    tickets, max: REBIRTH.maxTickets,
    coinMul: 1 + tickets * REBIRTH.coinRate,
    powerMul: 1 + tickets * REBIRTH.powerRate,
    rateMul: 1 + tickets * REBIRTH.rateRate,
    can: tickets < REBIRTH.maxTickets && TOOLS.some(t => save && save.unlocked && save.unlocked[t.id] && (save.tools && save.tools[t.id]) >= TOOL_MAX_LV),
    why: tickets >= REBIRTH.maxTickets ? '田契已达上限 20 张' : '需要任意一把工具达到 Lv52'
  };
}

/* ---------- 外观商店（V0.1.2.1）：田皮改变草田着色与天空底色 ---------- */
export const THEMES = [
  { id: 'default', name: '原野绿', icon: '🌿', price: 0, dust: 0, tint: [1, 1, 1], bg: 0x0c1512, desc: '默认的青绿草田' },
  { id: 'dusk',    name: '黄昏田', icon: '🌇', price: 300000, dust: 1000, tint: [1.20, 0.86, 0.62], bg: 0x1b130d, desc: '暖橙夕照，草叶泛金' },
  { id: 'star',    name: '星空田', icon: '🌌', price: 1200000, dust: 3500, tint: [0.78, 0.90, 1.28], bg: 0x080e1e, desc: '冷蓝星夜，草色清透' },
  { id: 'snow',    name: '雪地田', icon: '❄️', price: 800000, dust: 2200, tint: [0.92, 1.04, 1.18], bg: 0x101a20, desc: '霜白雪光，清冷通透' },
  { id: 'tier',    name: '田契金穗', icon: '🏅', price: 0, dust: 0, rebirthOnly: true, tint: [1.25, 1.08, 0.70], bg: 0x1a1708, desc: '首次转生专属，金色麦浪' }
];
export function findTheme(id) { return THEMES.find(t => t.id === id) || THEMES[0]; }
export const THEME_PALETTES = Object.fromEntries(THEMES.map(t => [t.id, t]));

/* ---------- 图鉴收集册（V0.1.2.1）：首次收录发少量草币 / 星屑 ---------- */
export const CODEX_CATS = [
  { id: 'kinds', name: '草丛图鉴', icon: '🌿', list: () => KINDS.map(k => ({ id: String(k.id), name: k.name, icon: k.icon || '🌿', desc: `硬度 ${k.toughMin}-${k.toughMax} · 收益 ×${k.yieldMul}` })), coin: 30, dust: 2 },
  { id: 'props', name: '道具草图鉴', icon: '🍀', list: () => PROPS.map(p => ({ id: p.id, name: p.name, icon: p.icon, desc: p.desc })), coin: 50, dust: 3 },
  { id: 'kings', name: '草王词缀', icon: '👑', list: () => KING_AFFIXES.concat([BOSS_MIST]).map(a => ({ id: a.id, name: `${a.name}草王`, icon: a.icon, desc: a.desc })), coin: 400, dust: 18 },
  { id: 'items', name: '一次性道具', icon: '🎒', list: () => ITEMS.map(it => ({ id: it.id, name: it.name, icon: it.icon, desc: it.desc })), coin: 100, dust: 5 },
  { id: 'combos', name: '道具草组合', icon: '🌀', list: () => COMBOS.map(c => ({ id: c.id, name: c.name, icon: c.icon, desc: c.desc })), coin: 150, dust: 8 },
  { id: 'evos', name: '进化分支', icon: '🧬', list: () => Object.values(EVOLUTIONS).flatMap(e => e.branches.map(b => ({ id: b.id, name: b.name, icon: b.icon, desc: b.desc }))), coin: 250, dust: 12 }
];
export const CODEX_TOTAL = CODEX_CATS.reduce((s, c) => s + c.list().length, 0);
export function codexReward(catId, mode) {
  const c = CODEX_CATS.find(x => x.id === catId);
  if (!c) return 0;
  return mode === 'xp' ? c.dust : c.coin;
}

/* ---------- 统计与成就（V0.1.1.2）：金币 / 经验各自独立统计；成就 10 条，分别给少量草币 / 星屑 ---------- */
export const ACHIEVEMENTS = [
  { id: 'a_run',      name: '初次开镰', icon: '🌱', desc: '完成 1 局结算',        coin: 80,   dust: 5,  cond: s => s.runs >= 1 },
  { id: 'a_cuts1k',   name: '小试牛刀', icon: '🌿', desc: '累计割草 1,000 丛',   coin: 150,  dust: 8,  cond: s => s.totalCut >= 1000 },
  { id: 'a_cuts10k',  name: '割草好手', icon: '🍀', desc: '累计割草 10,000 丛',  coin: 600,  dust: 25, cond: s => s.totalCut >= 10000 },
  { id: 'a_cuts50k',  name: '割草狂人', icon: '🌾', desc: '累计割草 50,000 丛',  coin: 1800, dust: 60, cond: s => s.totalCut >= 50000 },
  { id: 'a_combo100', name: '百连斩',   icon: '🔥', desc: '单局最高连斩达到 100', coin: 250,  dust: 12, cond: s => s.bestCombo >= 100 },
  { id: 'a_combo300', name: '三百连斩', icon: '🌋', desc: '单局最高连斩达到 300', coin: 800,  dust: 30, cond: s => s.bestCombo >= 300 },
  { id: 'a_king1',    name: '屠王者',   icon: '👑', desc: '割倒 1 只草王',        coin: 300,  dust: 15, cond: s => s.totalKings >= 1 },
  { id: 'a_king10',   name: '草王猎人', icon: '🏆', desc: '累计割倒 10 只草王',   coin: 1500, dust: 50, cond: s => s.totalKings >= 10 },
  { id: 'a_combo5',   name: '组合达人', icon: '🌪️', desc: '累计触发 8 次道具草组合', coin: 400,  dust: 15, cond: s => (s.combos || 0) >= 8 },
  { id: 'a_time30',   name: '勤劳农夫', icon: '⏰', desc: '累计游玩 30 分钟',     coin: 500,  dust: 20, cond: s => s.totalTime >= 1800 }
];
export function findAch(id) { return ACHIEVEMENTS.find(a => a.id === id); }

/* ---------- 技能树（V0.1.1.2，金币玩法）：每把工具独立一棵 ----------
   规则：工具等级 Lv1..Lv52，点数 = 等级（Lv1 给 1 点，每升 1 级 +1 点，满级 52 点）。
   三条路径 锋利 / 疾风 / 丰收 各 17 个节点，线性前置（同路第 N 点需先点第 N-1 点），三路互不排斥，共 51 点。
   每条路径在第 6 / 12 / 17 个节点是「特性节点」二选一（选定后锁定，重置技能可重选），其余为常规节点小加成：
     锋利常规：割力 +4%   疾风常规：攻速 +4%   丰收常规：收益 +4%（均按乘算累乘）
   三路 51 点全满且工具到达 Lv52 后，可用第 52 个额外点数点亮「终极节点」（不占路径点，是该工具提升最大的最终升级）。
   重置免费返还全部已用点。每把工具 9 个特性二选一；每把工具在 12 层特性节点处提供 2 个主动技能二选一（HUD 技能按钮 / 键盘 E 触发，有冷却）。 */
/* V0.1.2.1：每条路线 4 个特性节点（第 4/8/12/17 个），其余普通节点逐点不同、三路多元化（含小范围移速 / 暴击 / 割幅 / 连斩 / 道具草等） */
export const SKILL_PATHS = [
  { id: 'edge',    name: '锋利', icon: '⚔️', normal: '逐点强化（割力 / 暴击 / 移速 / 割幅）', stat: 'powerMul' },
  { id: 'gale',    name: '疾风', icon: '⚡', normal: '逐点强化（攻速 / 移速 / 割幅 / 连斩）', stat: 'rateMul' },
  { id: 'harvest', name: '丰收', icon: '🌾', normal: '逐点强化（收益 / 道具草 / 暴击 / 移速）', stat: 'luckMul' }
];
export const SKILL_NODES_PER_PATH = 17;
export const SKILL_FEATURE_AT = [4, 8, 12, 17];
export const SKILL_NORMAL_STEP = 0.04;
export const SKILL_POINTS_MAX = 52;   /* = TOOL_MAX_LV：51 路径点 + 1 终极点 */

/* 普通节点逐点效果表（17 个位置；特性节点位置为 null）。label 用于技能树面板展示 */
const nNode = (label, mods) => ({ label, mods });
export const SKILL_NORMAL_NODES = {
  edge: [
    nNode('割力 +4%', { powerMul: 1.04 }),
    nNode('暴击率 +2%', { critAdd: 0.02 }),
    nNode('割力 +4%', { powerMul: 1.04 }),
    null,
    nNode('移速 +4%', { speedMul: 1.04 }),
    nNode('割力 +5%', { powerMul: 1.05 }),
    nNode('暴击收益 ×2.2', { critMult: 2.2 }),
    null,
    nNode('割力 +5%', { powerMul: 1.05 }),
    nNode('暴击率 +3%', { critAdd: 0.03 }),
    nNode('割力 +4% · 割幅 +3%', { powerMul: 1.04, rangeMul: 1.03 }),
    null,
    nNode('割力 +5%', { powerMul: 1.05 }),
    nNode('移速 +4%', { speedMul: 1.04 }),
    nNode('暴击率 +4%', { critAdd: 0.04 }),
    nNode('割力 +6%', { powerMul: 1.06 }),
    null
  ],
  gale: [
    nNode('攻速 +4%', { rateMul: 1.04 }),
    nNode('移速 +4%', { speedMul: 1.04 }),
    nNode('攻速 +4%', { rateMul: 1.04 }),
    null,
    nNode('割幅 +3%', { rangeMul: 1.03 }),
    nNode('攻速 +5%', { rateMul: 1.05 }),
    nNode('连斩保持 +0.15 秒', { comboHold: 0.15 }),
    null,
    nNode('攻速 +4% · 移速 +3%', { rateMul: 1.04, speedMul: 1.03 }),
    nNode('割幅 +4%', { rangeMul: 1.04 }),
    nNode('攻速 +5%', { rateMul: 1.05 }),
    null,
    nNode('连斩加成 +3%', { comboBonus: 0.03 }),
    nNode('移速 +5%', { speedMul: 1.05 }),
    nNode('攻速 +5%', { rateMul: 1.05 }),
    nNode('攻速 +4% · 移速 +3%', { rateMul: 1.04, speedMul: 1.03 }),
    null
  ],
  harvest: [
    nNode('收益 +4%', { luckMul: 1.04 }),
    nNode('道具草掉落 +5%', { dropAdd: 0.05 }),
    nNode('收益 +4%', { luckMul: 1.04 }),
    null,
    nNode('道具草增益时长 +5%', { propDurMul: 1.05 }),
    nNode('收益 +5%', { luckMul: 1.05 }),
    nNode('暴击率 +2%', { critAdd: 0.02 }),
    null,
    nNode('收益 +4% · 割幅 +3%', { luckMul: 1.04, rangeMul: 1.03 }),
    nNode('道具草掉落 +8%', { dropAdd: 0.08 }),
    nNode('收益 +5%', { luckMul: 1.05 }),
    null,
    nNode('道具草增益时长 +8%', { propDurMul: 1.08 }),
    nNode('移速 +4%', { speedMul: 1.04 }),
    nNode('收益 +6%', { luckMul: 1.06 }),
    nNode('收益 +4% · 暴击率 +3%', { luckMul: 1.04, critAdd: 0.03 }),
    null
  ]
};
/* 第 4 节点新特性（每把工具每路新增 1 组二选一 → 每工具 12 组 / 24 特性，5 工具共 60 组 / 120 特性） */
const NEW_FEAT4 = {
  edge: [
    { name: '重斩', icon: '💥', desc: '割力 +12%', mods: { powerMul: 1.12 } },
    { name: '会心', icon: '🎯', desc: '暴击率 +6%，暴击收益 ×2.3', mods: { critAdd: 0.06, critMult: 2.3 } }
  ],
  gale: [
    { name: '微步', icon: '👟', desc: '移速 +8%', mods: { speedMul: 1.08 } },
    { name: '轻挥', icon: '⚡', desc: '攻速 +10%', mods: { rateMul: 1.10 } }
  ],
  harvest: [
    { name: '精收', icon: '🌾', desc: '收益 +8%', mods: { luckMul: 1.08 } },
    { name: '集露', icon: '💧', desc: '道具草掉落 +0.15，道具草增益时长 +10%', mods: { dropAdd: 0.15, propDurMul: 1.10 } }
  ]
};

/* 特性写法：
   { id, name, icon, desc, mods? , active? }
   mods: powerMul/rateMul/rangeMul/speedMul/luckMul (倍率), critAdd (暴击率加法), critMult (暴击收益倍率下限),
         dropAdd (道具草掉落加法), comboBonus/comboHold (加法), propDurMul (道具草增益时长倍率), propChainMax (连锁上限加法)
   active: { type:'radial'|'cone'|'line'|'buff', cd (秒), radiusMul, powerMul, halfDeg, lenMul, widthMul, dur, buffs } */
export const TOOL_SKILLS = {
  sickle: {
    edge: {
      6:  { choices: [
        { id: 'sickle_edge6a', name: '快刃', icon: '⚔️', desc: '割力 +15%，暴击率 +5%', mods: { powerMul: 1.15, critAdd: 0.05 } },
        { id: 'sickle_edge6b', name: '磨刃', icon: '🔪', desc: '攻速 +10%，割力 +8%', mods: { rateMul: 1.10, powerMul: 1.08 } }
      ] },
      12: { choices: [
        { id: 'sickle_edge12a', name: '锋锐', icon: '🗡️', desc: '割力 +22%，暴击收益 ×2.5', mods: { powerMul: 1.22, critMult: 2.5 } },
        { id: 'sickle_edge12b', name: '重击', icon: '💥', desc: '暴击率 +10%，割力 +12%', mods: { critAdd: 0.10, powerMul: 1.12 } }
      ] },
      17: { choices: [
        { id: 'sickle_edge17a', name: '裂空', icon: '🌠', desc: '割力 +30%，暴击率 +8%', mods: { powerMul: 1.30, critAdd: 0.08 } },
        { id: 'sickle_edge17b', name: '嗜割', icon: '🩸', desc: '割力 +20%，攻速 +12%', mods: { powerMul: 1.20, rateMul: 1.12 } }
      ] }
    },
    gale: {
      6:  { choices: [
        { id: 'sickle_gale6a', name: '轻身', icon: '👟', desc: '移速 +10%，攻速 +8%', mods: { speedMul: 1.10, rateMul: 1.08 } },
        { id: 'sickle_gale6b', name: '迅斩', icon: '⚡', desc: '攻速 +14%', mods: { rateMul: 1.14 } }
      ] },
      12: { choices: [
        { id: 'sickle_gale12a', name: '旋风斩', icon: '🌀', kind: 'active', desc: '主动·冷却 12 秒：对周围 2.2×割幅 内的草造成 2.5×割力 伤害',
          active: { type: 'radial', cd: 12, radiusMul: 2.2, powerMul: 2.5 } },
        { id: 'sickle_gale12b', name: '疾风步', icon: '💨', kind: 'active', desc: '主动·冷却 15 秒：6 秒内移速 +50%、攻速 +30%',
          active: { type: 'buff', cd: 15, dur: 6, buffs: { speedMul: 1.5, rateMul: 1.3 } } }
      ] },
      17: { choices: [
        { id: 'sickle_gale17a', name: '回风', icon: '🍃', desc: '连斩保持 +0.5 秒，连斩加成 +12%', mods: { comboHold: 0.5, comboBonus: 0.12 } },
        { id: 'sickle_gale17b', name: '疾行', icon: '🏃', desc: '移速 +18%，攻速 +12%', mods: { speedMul: 1.18, rateMul: 1.12 } }
      ] }
    },
    harvest: {
      6:  { choices: [
        { id: 'sickle_harv6a', name: '拾穗', icon: '🌾', desc: '收益 +12%，道具草掉落 +0.2', mods: { luckMul: 1.12, dropAdd: 0.2 } },
        { id: 'sickle_harv6b', name: '聚宝', icon: '💰', desc: '收益 +15%，道具草增益时长 +20%', mods: { luckMul: 1.15, propDurMul: 1.20 } }
      ] },
      12: { choices: [
        { id: 'sickle_harv12a', name: '广域', icon: '⭕', desc: '割幅 +18%', mods: { rangeMul: 1.18 } },
        { id: 'sickle_harv12b', name: '沃土', icon: '🌱', desc: '收益 +16%，暴击率 +5%', mods: { luckMul: 1.16, critAdd: 0.05 } }
      ] },
      17: { choices: [
        { id: 'sickle_harv17a', name: '金镰', icon: '🪙', desc: '收益 +22%，割幅 +10%', mods: { luckMul: 1.22, rangeMul: 1.10 } },
        { id: 'sickle_harv17b', name: '连势', icon: '🔥', desc: '连斩保持 +0.4 秒，连斩加成 +14%', mods: { comboHold: 0.4, comboBonus: 0.14 } }
      ] }
    },
    ult: { name: '千刃归一', icon: '👑', desc: '终极：割力 +80%，攻速 +50%，割幅 +40%，暴击率 +15%，收益 +40%',
      mods: { powerMul: 1.80, rateMul: 1.50, rangeMul: 1.40, critAdd: 0.15, luckMul: 1.40 } }
  },
  scythe: {
    edge: {
      6:  { choices: [
        { id: 'scythe_edge6a', name: '弧光', icon: '⚔️', desc: '割力 +16%，割幅 +8%', mods: { powerMul: 1.16, rangeMul: 1.08 } },
        { id: 'scythe_edge6b', name: '锐刃', icon: '🗡️', desc: '割力 +20%', mods: { powerMul: 1.20 } }
      ] },
      12: { choices: [
        { id: 'scythe_edge12a', name: '破风斩', icon: '🌬️', kind: 'active', desc: '主动·冷却 14 秒：前方扇形（半径 3.2×割幅、±55°）造成 3.2×割力 伤害',
          active: { type: 'cone', cd: 14, radiusMul: 3.2, halfDeg: 55, powerMul: 3.2 } },
        { id: 'scythe_edge12b', name: '月轮斩', icon: '🌙', kind: 'active', desc: '主动·冷却 18 秒：对周围 2.8×割幅 内的草造成 4×割力 伤害',
          active: { type: 'radial', cd: 18, radiusMul: 2.8, powerMul: 4.0 } }
      ] },
      17: { choices: [
        { id: 'scythe_edge17a', name: '嗜血', icon: '🩸', desc: '暴击率 +14%，暴击收益 ×2.6', mods: { critAdd: 0.14, critMult: 2.6 } },
        { id: 'scythe_edge17b', name: '重镰', icon: '💥', desc: '割力 +30%，暴击率 +6%', mods: { powerMul: 1.30, critAdd: 0.06 } }
      ] }
    },
    gale: {
      6:  { choices: [
        { id: 'scythe_gale6a', name: '轻盈', icon: '👟', desc: '攻速 +12%，移速 +8%', mods: { rateMul: 1.12, speedMul: 1.08 } },
        { id: 'scythe_gale6b', name: '快挥', icon: '⚡', desc: '攻速 +16%', mods: { rateMul: 1.16 } }
      ] },
      12: { choices: [
        { id: 'scythe_gale12a', name: '连斩心得', icon: '🔥', desc: '连斩加成 +14%，连斩保持 +0.4 秒', mods: { comboBonus: 0.14, comboHold: 0.4 } },
        { id: 'scythe_gale12b', name: '长步', icon: '🏃', desc: '移速 +14%，攻速 +8%', mods: { speedMul: 1.14, rateMul: 1.08 } }
      ] },
      17: { choices: [
        { id: 'scythe_gale17a', name: '风之痕', icon: '🍃', desc: '移速 +16%，攻速 +14%', mods: { speedMul: 1.16, rateMul: 1.14 } },
        { id: 'scythe_gale17b', name: '迅镰', icon: '⚡', desc: '攻速 +20%，割幅 +8%', mods: { rateMul: 1.20, rangeMul: 1.08 } }
      ] }
    },
    harvest: {
      6:  { choices: [
        { id: 'scythe_harv6a', name: '丰饶', icon: '🌾', desc: '收益 +14%', mods: { luckMul: 1.14 } },
        { id: 'scythe_harv6b', name: '点金', icon: '💰', desc: '收益 +10%，道具草掉落 +0.2', mods: { luckMul: 1.10, dropAdd: 0.2 } }
      ] },
      12: { choices: [
        { id: 'scythe_harv12a', name: '长臂', icon: '⭕', desc: '割幅 +20%', mods: { rangeMul: 1.20 } },
        { id: 'scythe_harv12b', name: '采集', icon: '🌱', desc: '收益 +16%，道具草增益时长 +25%', mods: { luckMul: 1.16, propDurMul: 1.25 } }
      ] },
      17: { choices: [
        { id: 'scythe_harv17a', name: '金色收割', icon: '🪙', desc: '收益 +26%，移速 +12%', mods: { luckMul: 1.26, speedMul: 1.12 } },
        { id: 'scythe_harv17b', name: '沃土', icon: '🌱', desc: '收益 +18%，割幅 +12%', mods: { luckMul: 1.18, rangeMul: 1.12 } }
      ] }
    },
    ult: { name: '镰月无双', icon: '👑', desc: '终极：割力 +85%，攻速 +50%，割幅 +45%，暴击率 +15%，收益 +45%',
      mods: { powerMul: 1.85, rateMul: 1.50, rangeMul: 1.45, critAdd: 0.15, luckMul: 1.45 } }
  },
  long: {
    edge: {
      6:  { choices: [
        { id: 'long_edge6a', name: '长锋', icon: '⚔️', desc: '割幅 +15%，割力 +14%', mods: { rangeMul: 1.15, powerMul: 1.14 } },
        { id: 'long_edge6b', name: '巨力', icon: '🗡️', desc: '割力 +20%', mods: { powerMul: 1.20 } }
      ] },
      12: { choices: [
        { id: 'long_edge12a', name: '贯穿斩', icon: '🌟', kind: 'active', desc: '主动·冷却 14 秒：前方直线（长 5×割幅、宽 1.6×割幅）造成 3.5×割力 伤害',
          active: { type: 'line', cd: 14, lenMul: 5, widthMul: 1.6, powerMul: 3.5 } },
        { id: 'long_edge12b', name: '裂地', icon: '💥', kind: 'active', desc: '主动·冷却 16 秒：对周围 2.6×割幅 内的草造成 3.2×割力 伤害',
          active: { type: 'radial', cd: 16, radiusMul: 2.6, powerMul: 3.2 } }
      ] },
      17: { choices: [
        { id: 'long_edge17a', name: '绝命镰', icon: '🩸', desc: '暴击率 +15%，暴击收益 ×2.6', mods: { critAdd: 0.15, critMult: 2.6 } },
        { id: 'long_edge17b', name: '断岳', icon: '⛰️', desc: '割力 +32%，割幅 +10%', mods: { powerMul: 1.32, rangeMul: 1.10 } }
      ] }
    },
    gale: {
      6:  { choices: [
        { id: 'long_gale6a', name: '大步', icon: '👟', desc: '移速 +14%', mods: { speedMul: 1.14 } },
        { id: 'long_gale6b', name: '横扫', icon: '⚡', desc: '攻速 +14%', mods: { rateMul: 1.14 } }
      ] },
      12: { choices: [
        { id: 'long_gale12a', name: '连势', icon: '🔥', desc: '连斩加成 +14%，连斩保持 +0.45 秒', mods: { comboBonus: 0.14, comboHold: 0.45 } },
        { id: 'long_gale12b', name: '御风', icon: '🍃', desc: '攻速 +16%，移速 +10%', mods: { rateMul: 1.16, speedMul: 1.10 } }
      ] },
      17: { choices: [
        { id: 'long_gale17a', name: '疾行', icon: '🏃', desc: '移速 +18%，攻速 +10%', mods: { speedMul: 1.18, rateMul: 1.10 } },
        { id: 'long_gale17b', name: '旋风长舞', icon: '🌪️', desc: '攻速 +22%，割幅 +10%', mods: { rateMul: 1.22, rangeMul: 1.10 } }
      ] }
    },
    harvest: {
      6:  { choices: [
        { id: 'long_harv6a', name: '禾下乘凉', icon: '🌾', desc: '收益 +14%，割幅 +8%', mods: { luckMul: 1.14, rangeMul: 1.08 } },
        { id: 'long_harv6b', name: '聚财', icon: '💰', desc: '收益 +16%', mods: { luckMul: 1.16 } }
      ] },
      12: { choices: [
        { id: 'long_harv12a', name: '丰年', icon: '🌱', desc: '道具草增益时长 +25%，收益 +10%', mods: { propDurMul: 1.25, luckMul: 1.10 } },
        { id: 'long_harv12b', name: '广种', icon: '⭕', desc: '收益 +18%，割幅 +8%', mods: { luckMul: 1.18, rangeMul: 1.08 } }
      ] },
      17: { choices: [
        { id: 'long_harv17a', name: '金秋', icon: '🪙', desc: '收益 +28%，割幅 +12%', mods: { luckMul: 1.28, rangeMul: 1.12 } },
        { id: 'long_harv17b', name: '沃野', icon: '🌻', desc: '收益 +20%，暴击率 +8%', mods: { luckMul: 1.20, critAdd: 0.08 } }
      ] }
    },
    ult: { name: '天地一镰', icon: '👑', desc: '终极：割力 +90%，割幅 +55%，攻速 +45%，暴击率 +15%，收益 +50%',
      mods: { powerMul: 1.90, rangeMul: 1.55, rateMul: 1.45, critAdd: 0.15, luckMul: 1.50 } }
  },
  twin: {
    edge: {
      6:  { choices: [
        { id: 'twin_edge6a', name: '双锋', icon: '⚔️', desc: '割力 +18%，暴击率 +6%', mods: { powerMul: 1.18, critAdd: 0.06 } },
        { id: 'twin_edge6b', name: '淬刃', icon: '🗡️', desc: '割力 +22%', mods: { powerMul: 1.22 } }
      ] },
      12: { choices: [
        { id: 'twin_edge12a', name: '回旋斩', icon: '🌀', kind: 'active', desc: '主动·冷却 12 秒：对周围 2.4×割幅 内的草造成 3.2×割力 伤害',
          active: { type: 'radial', cd: 12, radiusMul: 2.4, powerMul: 3.2 } },
        { id: 'twin_edge12b', name: '双月斩', icon: '🌙', kind: 'active', desc: '主动·冷却 18 秒：对周围 3.2×割幅 内的草造成 4.5×割力 伤害',
          active: { type: 'radial', cd: 18, radiusMul: 3.2, powerMul: 4.5 } }
      ] },
      17: { choices: [
        { id: 'twin_edge17a', name: '血月', icon: '🩸', desc: '暴击收益 ×2.8，暴击率 +10%', mods: { critMult: 2.8, critAdd: 0.10 } },
        { id: 'twin_edge17b', name: '破甲', icon: '💥', desc: '割力 +34%，暴击率 +6%', mods: { powerMul: 1.34, critAdd: 0.06 } }
      ] }
    },
    gale: {
      6:  { choices: [
        { id: 'twin_gale6a', name: '轻舞', icon: '👟', desc: '攻速 +14%，移速 +8%', mods: { rateMul: 1.14, speedMul: 1.08 } },
        { id: 'twin_gale6b', name: '快斩', icon: '⚡', desc: '攻速 +18%', mods: { rateMul: 1.18 } }
      ] },
      12: { choices: [
        { id: 'twin_gale12a', name: '连舞', icon: '🔥', desc: '连斩加成 +16%，连斩保持 +0.5 秒', mods: { comboBonus: 0.16, comboHold: 0.5 } },
        { id: 'twin_gale12b', name: '无影', icon: '🍃', desc: '移速 +16%，攻速 +14%', mods: { speedMul: 1.16, rateMul: 1.14 } }
      ] },
      17: { choices: [
        { id: 'twin_gale17a', name: '刃之风暴', icon: '🌪️', desc: '攻速 +24%，割幅 +12%', mods: { rateMul: 1.24, rangeMul: 1.12 } },
        { id: 'twin_gale17b', name: '疾风', icon: '⚡', desc: '移速 +18%，攻速 +14%', mods: { speedMul: 1.18, rateMul: 1.14 } }
      ] }
    },
    harvest: {
      6:  { choices: [
        { id: 'twin_harv6a', name: '顺手牵羊', icon: '🌾', desc: '收益 +14%，道具草掉落 +0.2', mods: { luckMul: 1.14, dropAdd: 0.2 } },
        { id: 'twin_harv6b', name: '双收', icon: '💰', desc: '收益 +18%', mods: { luckMul: 1.18 } }
      ] },
      12: { choices: [
        { id: 'twin_harv12a', name: '旋割', icon: '⭕', desc: '割幅 +20%', mods: { rangeMul: 1.20 } },
        { id: 'twin_harv12b', name: '聚财', icon: '🌱', desc: '收益 +16%，道具草增益时长 +25%', mods: { luckMul: 1.16, propDurMul: 1.25 } }
      ] },
      17: { choices: [
        { id: 'twin_harv17a', name: '千刃盛宴', icon: '🪙', desc: '收益 +28%，攻速 +12%', mods: { luckMul: 1.28, rateMul: 1.12 } },
        { id: 'twin_harv17b', name: '富足', icon: '🌻', desc: '收益 +24%，连斩保持 +0.3 秒', mods: { luckMul: 1.24, comboHold: 0.3 } }
      ] }
    },
    ult: { name: '双月轮回', icon: '👑', desc: '终极：割力 +90%，攻速 +55%，割幅 +45%，暴击率 +18%，收益 +50%',
      mods: { powerMul: 1.90, rateMul: 1.55, rangeMul: 1.45, critAdd: 0.18, luckMul: 1.50 } }
  },
  mower: {
    edge: {
      6:  { choices: [
        { id: 'mower_edge6a', name: '钢齿', icon: '⚔️', desc: '割力 +20%，暴击率 +5%', mods: { powerMul: 1.20, critAdd: 0.05 } },
        { id: 'mower_edge6b', name: '合金', icon: '🗡️', desc: '割力 +24%', mods: { powerMul: 1.24 } }
      ] },
      12: { choices: [
        { id: 'mower_edge12a', name: '碾压', icon: '💥', desc: '割力 +30%，暴击率 +8%', mods: { powerMul: 1.30, critAdd: 0.08 } },
        { id: 'mower_edge12b', name: '重装', icon: '🛡️', desc: '割力 +24%，割幅 +10%', mods: { powerMul: 1.24, rangeMul: 1.10 } }
      ] },
      17: { choices: [
        { id: 'mower_edge17a', name: '终结刀盘', icon: '🩸', desc: '割力 +36%，暴击收益 ×2.8', mods: { powerMul: 1.36, critMult: 2.8 } },
        { id: 'mower_edge17b', name: '钢刃', icon: '⚙️', desc: '割力 +30%，攻速 +10%', mods: { powerMul: 1.30, rateMul: 1.10 } }
      ] }
    },
    gale: {
      6:  { choices: [
        { id: 'mower_gale6a', name: '涡轮', icon: '⚡', desc: '攻速 +16%，移速 +10%', mods: { rateMul: 1.16, speedMul: 1.10 } },
        { id: 'mower_gale6b', name: '疾驰', icon: '👟', desc: '移速 +18%，攻速 +10%', mods: { speedMul: 1.18, rateMul: 1.10 } }
      ] },
      12: { choices: [
        { id: 'mower_gale12a', name: '冲锋斩', icon: '🚀', kind: 'active', desc: '主动·冷却 14 秒：前方直线（长 4×割幅、宽 2×割幅）造成 4×割力 伤害',
          active: { type: 'line', cd: 14, lenMul: 4, widthMul: 2.0, powerMul: 4.0 } },
        { id: 'mower_gale12b', name: '引擎过载', icon: '🔥', kind: 'active', desc: '主动·冷却 20 秒：8 秒内攻速 +50%、割幅 +30%',
          active: { type: 'buff', cd: 20, dur: 8, buffs: { rateMul: 1.5, rangeMul: 1.3 } } }
      ] },
      17: { choices: [
        { id: 'mower_gale17a', name: '惯性', icon: '🔥', desc: '连斩加成 +16%，连斩保持 +0.5 秒', mods: { comboBonus: 0.16, comboHold: 0.5 } },
        { id: 'mower_gale17b', name: '全速', icon: '🏁', desc: '攻速 +22%，移速 +10%', mods: { rateMul: 1.22, speedMul: 1.10 } }
      ] }
    },
    harvest: {
      6:  { choices: [
        { id: 'mower_harv6a', name: '机载收割', icon: '🌾', desc: '收益 +15%，割幅 +8%', mods: { luckMul: 1.15, rangeMul: 1.08 } },
        { id: 'mower_harv6b', name: '涡轮招财', icon: '💰', desc: '收益 +16%，道具草掉落 +0.2', mods: { luckMul: 1.16, dropAdd: 0.2 } }
      ] },
      12: { choices: [
        { id: 'mower_harv12a', name: '大割幅', icon: '⭕', desc: '割幅 +22%', mods: { rangeMul: 1.22 } },
        { id: 'mower_harv12b', name: '机油回收', icon: '🌱', desc: '收益 +18%，道具草增益时长 +20%', mods: { luckMul: 1.18, propDurMul: 1.20 } }
      ] },
      17: { choices: [
        { id: 'mower_harv17a', name: '金色狂潮', icon: '🪙', desc: '收益 +28%，割幅 +12%', mods: { luckMul: 1.28, rangeMul: 1.12 } },
        { id: 'mower_harv17b', name: '量产', icon: '🌻', desc: '收益 +32%', mods: { luckMul: 1.32 } }
      ] }
    },
    ult: { name: '钢铁洪流', icon: '👑', desc: '终极：割力 +100%，攻速 +55%，割幅 +50%，暴击率 +18%，收益 +55%',
      mods: { powerMul: 2.0, rateMul: 1.55, rangeMul: 1.50, critAdd: 0.18, luckMul: 1.55 } }
  }
};

/* V0.1.2.1：重排特性节点到第 4/8/12/17 个（旧 6→8，12/17 不变），并为每把工具每路补第 4 节点新特性 */
for (const tool of Object.keys(TOOL_SKILLS)) {
  const def = TOOL_SKILLS[tool];
  for (const p of ['edge', 'gale', 'harvest']) {
    const path = def[p];
    if (!path) continue;
    if (path[6] && !path[8]) path[8] = path[6];
    delete path[6];
    if (!path[4]) {
      path[4] = { choices: NEW_FEAT4[p].map((c, ci) => Object.assign({}, c, { id: `${tool}_${p}4${ci ? 'b' : 'a'}` })) };
    }
  }
}

/* 技能树存档结构：{ [toolId]: { edge:[0|1|2 ×17], gale:[...], harvest:[...], ult: 0|1 } }
   常规节点用 1 表示点亮；特性节点用 1/2 表示选了 A/B；0 = 未点 */
export function blankSkillTree() { return { edge: [], gale: [], harvest: [], ult: 0 }; }
export function skillTreeOf(save, toolId) {
  if (!save.skills || typeof save.skills !== 'object') save.skills = {};
  const raw = save.skills[toolId];
  const out = blankSkillTree();
  if (raw) {
    for (const p of ['edge', 'gale', 'harvest']) {
      const a = Array.isArray(raw[p]) ? raw[p] : [];
      out[p] = [];
      for (let i = 0; i < SKILL_NODES_PER_PATH; i++) out[p].push(Math.max(0, Math.min(2, a[i] | 0)));
    }
    out.ult = raw.ult ? 1 : 0;
  } else {
    for (const p of ['edge', 'gale', 'harvest']) out[p] = new Array(SKILL_NODES_PER_PATH).fill(0);
  }
  return out;
}
/* 某把工具已获得的技能点 = 工具等级（1..52） */
export function skillPointsOf(save, toolId) {
  const lv = Math.max(1, Math.min(TOOL_MAX_LV, ((save.tools && save.tools[toolId]) || 1) | 0));
  return lv;
}
export function skillSpent(sk) {
  let n = sk.ult ? 1 : 0;
  for (const p of ['edge', 'gale', 'harvest']) for (const v of sk[p]) if (v) n++;
  return n;
}
export function skillPathCount(sk, path) {
  let n = 0; for (const v of sk[path]) if (v) n++;
  return n;
}
export function isFeatureNode(path, index) { return SKILL_FEATURE_AT.includes(index); }
/* 第 index 个节点（1..17）是否是特性节点 → 返回 { choices } 或 null */
export function skillFeatureOf(toolId, path, index) {
  const def = TOOL_SKILLS[toolId];
  return (def && def[path] && def[path][index]) || null;
}
/* 能否点亮：返回 { ok, why } */
export function canLightSkill(save, toolId, path, index, choice) {
  const sk = skillTreeOf(save, toolId);
  const earned = skillPointsOf(save, toolId);
  const spent = skillSpent(sk);
  if (path === 'ult') {
    if (sk.ult) return { ok: false, why: '终极节点已点亮' };
    if (earned < SKILL_POINTS_MAX) return { ok: false, why: `需要工具 Lv${SKILL_POINTS_MAX}` };
    if (spent < SKILL_POINTS_MAX - 1) return { ok: false, why: '需要三条路径 51 个节点全部点满' };
    if (spent >= earned) return { ok: false, why: '技能点不足' };
    return { ok: true, why: '' };
  }
  if (!TOOL_SKILLS[toolId] || !TOOL_SKILLS[toolId][path]) return { ok: false, why: '未知路径' };
  if (index < 1 || index > SKILL_NODES_PER_PATH) return { ok: false, why: '节点不存在' };
  if (sk[path][index - 1]) return { ok: false, why: '已点亮' };
  if (index > 1 && !sk[path][index - 2]) return { ok: false, why: '需要先点亮同路前一个节点' };
  if (spent >= earned) return { ok: false, why: '技能点不足，升级工具可获得更多技能点' };
  if (isFeatureNode(path, index)) {
    if (choice !== 1 && choice !== 2) return { ok: false, why: '特性节点需要选择 A 或 B' };
  }
  return { ok: true, why: '' };
}
/* 点亮节点（特性节点需 choice=1|2） */
export function lightSkill(save, toolId, path, index, choice) {
  const r = canLightSkill(save, toolId, path, index, choice);
  if (!r.ok) return r;
  const sk = skillTreeOf(save, toolId);
  if (path === 'ult') sk.ult = 1;
  else sk[path][index - 1] = isFeatureNode(path, index) ? (choice === 2 ? 2 : 1) : 1;
  if (!save.skills) save.skills = {};
  save.skills[toolId] = sk;
  return { ok: true, why: '' };
}
/* 重置：清空该工具技能树并免费返还全部已用点 */
export function resetSkills(save, toolId) {
  const sk = blankSkillTree();
  for (const p of ['edge', 'gale', 'harvest']) sk[p] = new Array(SKILL_NODES_PER_PATH).fill(0);
  if (!save.skills) save.skills = {};
  save.skills[toolId] = sk;
  return { ok: true, why: '' };
}
/* 汇总某把工具技能树带来的加成（未配置技能树或未点时全为中性值） */
export function skillMods(save, toolId) {
  const out = {
    powerMul: 1, rateMul: 1, rangeMul: 1, speedMul: 1, luckMul: 1,
    critAdd: 0, critMult: 2, dropAdd: 0, comboBonus: 0, comboHold: 0,
    propDurMul: 1, propChainMax: 0, active: null, normal: 0, features: 0, ult: false
  };
  const def = TOOL_SKILLS[toolId];
  if (!def || !save || !save.skills || !save.skills[toolId]) return out;
  const sk = skillTreeOf(save, toolId);
  for (const p of SKILL_PATHS) {
    const arr = sk[p.id];
    for (let i = 0; i < SKILL_NODES_PER_PATH; i++) {
      const v = arr[i];
      if (!v) continue;
      const index = i + 1;
      const feat = skillFeatureOf(toolId, p.id, index);
      if (feat) {
        const c = feat.choices[Math.min(v, feat.choices.length) - 1];
        applySkillMods(out, c);
        out.features++;
      } else {
        const nd = SKILL_NORMAL_NODES[p.id] && SKILL_NORMAL_NODES[p.id][i];
        if (nd) applySkillMods(out, nd);
        out.normal++;
      }
    }
  }
  if (sk.ult) {
    applySkillMods(out, def.ult);
    out.ult = true;
  }
  return out;
}
function applySkillMods(out, c) {
  const m = c.mods || {};
  if (m.powerMul) out.powerMul *= m.powerMul;
  if (m.rateMul) out.rateMul *= m.rateMul;
  if (m.rangeMul) out.rangeMul *= m.rangeMul;
  if (m.speedMul) out.speedMul *= m.speedMul;
  if (m.luckMul) out.luckMul *= m.luckMul;
  if (m.critAdd) out.critAdd += m.critAdd;
  if (m.critMult) out.critMult = Math.max(out.critMult, m.critMult);
  if (m.dropAdd) out.dropAdd += m.dropAdd;
  if (m.comboBonus) out.comboBonus += m.comboBonus;
  if (m.comboHold) out.comboHold += m.comboHold;
  if (m.propDurMul) out.propDurMul *= m.propDurMul;
  if (m.propChainMax) out.propChainMax += m.propChainMax;
  if (c.active) out.active = { id: c.id, name: c.name, icon: c.icon, desc: c.desc, active: c.active };
}

export function findMap(id) { return MAPS.find(m => m.id === id) || MAPS[0]; }
export function findItem(id) { return ITEMS.find(i => i.id === id); }
export function findGrass(id) { return GRASS_SIZES.find(g => g.id === id) || GRASS_SIZES[1]; }
export function findTool(id) { return TOOLS.find(t => t.id === id) || TOOLS[0]; }
export function findAttr(id) { return ATTRS.find(a => a.id === id); }
export function findXpAttr(id) { return XP_ATTRS.find(a => a.id === id); }
export function findXpDiff(id) { return XP_DIFFS.find(d => d.id === id) || XP_DIFFS[1]; }
export function findProp(id) { return PROPS.find(p => p.id === id); }
export function propOfBuff(buff) { return PROPS.find(p => p.buff === buff); }
export function xpDurValid(sec) { return XP_DURATIONS.some(d => d.sec === Number(sec)); }

/* 道具草掉落倍率（每级按 ATTRS.drop.step，1 级 = 1.05 倍） */
export function dropMulOf(save) {
  const step = ATTRS.find(a => a.id === 'drop').step;
  return 1 + ((save && save.attrs && save.attrs.drop) || 0) * step;
}

/* 金币玩法：由存档计算当前属性（含技能树加成；active 为当前激活技能树的主动技能，没点时 null） */
export function computeCoinStats(save) {
  const tool = findTool(save.tool);
  const tl = Math.max(1, Math.min(TOOL_MAX_LV, (save.tools && save.tools[tool.id]) || 1));
  const rb = rebirthOf(save);
  const a = save.attrs || {};
  const lv = Math.max(1, tl) - 1;
  const s = skillMods(save, tool.id);
  const se = seasonOf(new Date());
  const attr = {}; for (const x of ATTRS) attr[x.id] = x;
  return {
    toolId: tool.id, toolLv: Math.max(1, tl),
    power: (tool.power * (1 + TOOL_LV.power * lv) + (a.power || 0) * attr.power.step) * s.powerMul * rb.powerMul,
    rate: tool.rate * (1 + TOOL_LV.rate * lv) * (1 + (a.rate || 0) * attr.rate.step) * s.rateMul * rb.rateMul,
    range: tool.range * (1 + TOOL_LV.range * lv) * (1 + (a.range || 0) * attr.range.step) * s.rangeMul,
    speed: BASE_SPEED * tool.speedMul * (1 + (a.speed || 0) * attr.speed.step) * s.speedMul * se.speedMul,
    crit: Math.min(0.9, (a.crit || 0) * attr.crit.step + s.critAdd),
    luck: (1 + (a.luck || 0) * attr.luck.step) * s.luckMul * rb.coinMul * se.yieldMul,
    drop: 1 + (a.drop || 0) * attr.drop.step + s.dropAdd,
    xpMul: 1,
    comboBonus: s.comboBonus,
    comboHold: s.comboHold,
    critMult: s.critMult,
    propDurMul: s.propDurMul,
    propChainMax: s.propChainMax,
    active: s.active,
    skill: s
  };
}

/* 经验玩法：由局内成长（run）+ 经验商店永久属性（perm = 经验存档）计算当前属性 */
export function computeXpStats(run, perm) {
  const tool = findTool(run.toolId);
  const a = (perm && perm.attrs) || {};
  const se = seasonOf(new Date());
  return {
    toolId: tool.id, toolLv: 1,
    power: tool.power * (run.powerMul || 1) + (run.powerAdd || 0) + (a.power || 0) * 0.8,
    rate: tool.rate * run.rateMul * (1 + (a.rate || 0) * 0.06),
    range: tool.range * run.rangeMul * (1 + (a.range || 0) * 0.05),
    speed: BASE_SPEED * tool.speedMul * run.speedMul * (1 + (a.speed || 0) * 0.04) * se.speedMul,
    crit: Math.min(0.9, run.critAdd + (a.crit || 0) * 0.03),
    luck: (run.luckMul || 1) * se.yieldMul,
    drop: 1 + (a.drop || 0) * 0.10 + (run.dropAdd || 0),
    xpMul: run.xpMul * (1 + (a.xp || 0) * 0.08),
    comboBonus: run.comboBonus + (a.combo || 0) * 0.08,
    comboHold: run.comboHold + (a.combo || 0) * 0.15,
    critMult: run.critMult || 2,
    propDurMul: run.propDurMul || 1,
    propChainMax: 0,
    active: run.active || null
  };
}
