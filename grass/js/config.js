/* 割草 · 配置与数值表（纯数据，无副作用，可单独被测试引用） */

export const APP = {
  name: '割草',
  version: 'V0.0.9',
  subtitle: '3D 割草模拟 · 越割越快',
  author: '小严23',
  bilibili: 'https://b23.tv/B35VmGK',
  buildDate: '2027-01-01'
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
  { id: 'm',  name: '标准田', w: 36, unlock: 1500,  desc: '36×36 · 推荐' },
  { id: 'l',  name: '大田',   w: 48, unlock: 18000, desc: '48×48 · 进阶' },
  { id: 'xl', name: '超级田', w: 62, unlock: 120000, desc: '62×62 · 割草机主场' }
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

/* 工具（5 把，金币玩法里逐把解锁并单独强化到 TOOL_MAX_LV 级）
   unlock：金币解锁价；xpUnlock：经验玩法商店里解锁「初始工具」的星屑价
   power 割力 / rate 每秒挥割次数 / range 割草半径 / speedMul 移速倍率
   V0.0.9：金币解锁价与强化价整体 ×2，早期先磨属性、攒更久才换得起下一把工具 */
export const TOOLS = [
  { id: 'sickle', name: '小镰刀',     icon: '🌾', unlock: 0,       xpUnlock: 0,     upBase: 120,   power: 1.3,  rate: 2.3, range: 1.5,  speedMul: 1.0,  desc: '一把顺手的小镰刀，轻快灵活，适合起步。' },
  { id: 'scythe', name: '镰刀',       icon: '⚔️', unlock: 90000,   xpUnlock: 400,   upBase: 480,   power: 2.7,  rate: 2.7, range: 1.95, speedMul: 1.0,  desc: '更长的刃口，割得更快、范围更宽。' },
  { id: 'long',   name: '长柄大镰',   icon: '🌀', unlock: 520000,  xpUnlock: 3500,  upBase: 1800,  power: 4.8,  rate: 2.5, range: 2.8,  speedMul: 0.97, desc: '抡一圈割一片，长草也扛不住。' },
  { id: 'twin',   name: '双刃回旋镰', icon: '✳️', unlock: 2400000, xpUnlock: 15000, upBase: 5200,  power: 8.0,  rate: 3.6, range: 3.5,  speedMul: 1.0,  desc: '双刃绕身旋转，走到哪削到哪。' },
  { id: 'mower',  name: '割草机',     icon: '🛻', unlock: 10000000, xpUnlock: 60000, upBase: 13000, power: 14.0, rate: 5.8, range: 4.4,  speedMul: 1.06, desc: '引擎一响，荆棘草也成片倒下。' }
];
export const TOOL_MAX_LV = 10;
/* 每比 1 级多 1 级带来的加成 */
export const TOOL_LV = { power: 0.12, rate: 0.05, range: 0.03 };
/* 当前等级 lv → lv+1 的强化花费 */
export function toolUpCost(tool, lv) {
  return Math.round(tool.upBase * Math.pow(1.45, lv - 1));
}

/* 金币玩法的永久属性（含道具草掉落概率）；V0.0.9 起首级价格整体 ×3，成长曲线不变 */
export const ATTRS = [
  { id: 'power', name: '割力',   icon: '⚔️', max: 20, base: 180, growth: 1.45, step: 1.0,  effect: v => `割力 +${(v * 1.0).toFixed(0)}` },
  { id: 'rate',  name: '攻速',   icon: '⚡', max: 20, base: 195, growth: 1.45, step: 0.07, effect: v => `攻速 +${Math.round(v * 7)}%` },
  { id: 'range', name: '割幅',   icon: '⭕', max: 20, base: 180, growth: 1.45, step: 0.05, effect: v => `割草范围 +${Math.round(v * 5)}%` },
  { id: 'speed', name: '脚步',   icon: '👟', max: 15, base: 150, growth: 1.42, step: 0.04, effect: v => `移动速度 +${Math.round(v * 4)}%` },
  { id: 'crit',  name: '暴击',   icon: '💥', max: 15, base: 270, growth: 1.45, step: 0.03, effect: v => `暴击率 +${Math.round(v * 3)}%（暴击：一刀更狠、收益×2）` },
  { id: 'luck',  name: '财运',   icon: '🍀', max: 20, base: 210, growth: 1.45, step: 0.10, effect: v => `草币收益 +${Math.round(v * 10)}%` },
  { id: 'drop',  name: '道具草', icon: '🌱', max: 20, base: 450, growth: 1.45, step: 0.10, effect: v => `道具草掉落概率 +${Math.round(v * 10)}%（同一块田里出现更多道具草）` }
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
/* 当前工具 → 升到多少级时三选一里会出现下一把工具（进化） */
export const TOOL_EVOLVE = { sickle: 2, scythe: 5, long: 8, twin: 11 };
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

/* 一次性道具（金币 / 经验各自独立商店与 3 格道具栏；price 草币价、dust 星屑价）
   购买后存进存档 items[id] 数量，并自动放进道具栏空位；局内按 1/2/3 或点按钮使用一次即消耗 */
export const ITEMS = [
  { id: 'lasher', name: '强力镰光',     icon: '✴️', color: 0xffd75e, price: 8000,  dust: 120, desc: '立刻朝面朝方向挥出一道强力镰光（约 9×5 格），割断范围内所有草，含硬草。' },
  { id: 'whirl',  name: '旋风清场',     icon: '🌀', color: 0x7dd3fc, price: 12000, dust: 180, desc: '在脚下放出大旋风，8 秒内持续大范围自动割草（半径约 4.4）。' },
  { id: 'double', name: '双倍收益卷轴', icon: '📜', color: 0xffb347, price: 10000, dust: 150, desc: '20 秒内草币 / 经验收益 ×2。' },
  { id: 'mower',  name: '小型割草机',   icon: '🚜', color: 0xf472b6, price: 15000, dust: 220, desc: '选择方向放出小割草机，一路向前割草，直到电量耗尽（14 秒）或冲出田地。' },
  { id: 'drone',  name: '自动无人机',   icon: '🛸', color: 0xa78bfa, price: 18000, dust: 260, desc: '召唤无人机 15 秒，绕着你自动割草。' }
];
export const ITEM_BAR_SLOTS = 3;
export const ITEM_TUNE = {
  lasher: { len: 9.5, width: 5.2 },
  whirl: { radius: 4.4, dur: 8, tick: 0.18, powerMul: 1.3, fxColor: 0x7dd3fc },
  drone: { radius: 2.6, orbitR: 2.6, dur: 15, tick: 0.22, radiusCut: 1.9, powerMul: 1.1, fxColor: 0xa78bfa },
  mower: { radius: 2.0, speed: 7.0, dur: 14, tick: 0.08, powerMul: 2.0, fxColor: 0xf472b6 },
  double: { dur: 20, mult: 2 }
};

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

/* 道具草掉落倍率（0.10 / 级，1 级 = 1.1 倍） */
export function dropMulOf(save) {
  return 1 + ((save && save.attrs && save.attrs.drop) || 0) * 0.10;
}

/* 金币玩法：由存档计算当前属性 */
export function computeCoinStats(save) {
  const tool = findTool(save.tool);
  const tl = (save.tools && save.tools[tool.id]) || 1;
  const a = save.attrs || {};
  const lv = Math.max(1, tl) - 1;
  return {
    toolId: tool.id, toolLv: Math.max(1, tl),
    power: tool.power * (1 + TOOL_LV.power * lv) + (a.power || 0) * 1.0,
    rate: tool.rate * (1 + TOOL_LV.rate * lv) * (1 + (a.rate || 0) * 0.07),
    range: tool.range * (1 + TOOL_LV.range * lv) * (1 + (a.range || 0) * 0.05),
    speed: BASE_SPEED * tool.speedMul * (1 + (a.speed || 0) * 0.04),
    crit: Math.min(0.8, (a.crit || 0) * 0.03),
    luck: 1 + (a.luck || 0) * 0.10,
    drop: 1 + (a.drop || 0) * 0.10,
    xpMul: 1, comboBonus: 0, comboHold: 0
  };
}

/* 经验玩法：由局内成长（run）+ 经验商店永久属性（perm = 经验存档）计算当前属性 */
export function computeXpStats(run, perm) {
  const tool = findTool(run.toolId);
  const a = (perm && perm.attrs) || {};
  return {
    toolId: tool.id, toolLv: 1,
    power: tool.power + run.powerAdd + (a.power || 0) * 0.8,
    rate: tool.rate * run.rateMul * (1 + (a.rate || 0) * 0.06),
    range: tool.range * run.rangeMul * (1 + (a.range || 0) * 0.05),
    speed: BASE_SPEED * tool.speedMul * run.speedMul * (1 + (a.speed || 0) * 0.04),
    crit: Math.min(0.8, run.critAdd + (a.crit || 0) * 0.03),
    luck: 1,
    drop: 1 + (a.drop || 0) * 0.10,
    xpMul: run.xpMul * (1 + (a.xp || 0) * 0.08),
    comboBonus: run.comboBonus + (a.combo || 0) * 0.08,
    comboHold: run.comboHold + (a.combo || 0) * 0.15
  };
}
