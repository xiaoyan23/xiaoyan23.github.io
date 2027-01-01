/* 割草 · 对局逻辑（与渲染解耦，纯状态机，可在无 WebGL 环境下被测试驱动）
   金币玩法与经验玩法完全独立：各自读取各自的存档对象，各自结算、各自写回。 */
import {
  KINDS, PROPS, TOOLS, ATTRS, XP_ATTRS, MAPS, COMBO_HOLD, COMBO_MAX_COUNT, COMBO_STEP,
  XP_UPGRADES, TOOL_EVOLVE, XP_GAIN, XP_DUST_DIV, xpNeed, findTool, findAttr, findXpAttr, findMap,
  findXpDiff, toolUpCost, attrCost, computeCoinStats, computeXpStats,
  ITEMS, ITEM_TUNE, ITEM_BAR_SLOTS, findItem, CLEAR_THRESHOLD, CLEAR_BONUS_RATE
} from './config.js';

export function fmtNum(n) {
  n = Number(n) || 0;
  if (n >= 1e8) return (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + '亿';
  if (n >= 1e5) return (n / 1e4).toFixed(1).replace(/\.0$/, '') + '万';
  const s = String(Math.round(n));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/* ================= 商店 / 存档操作（纯函数：直接修改传入的存档对象，返回 {ok,msg}） ================= */

/* ---- 金币玩法 · 工具 ---- */
export function toolActionInfo(save, toolId) {
  const tool = findTool(toolId);
  const unlocked = !!save.unlocked[tool.id];
  const lv = save.tools[tool.id] || 0;
  const wallet = save.coins;
  if (!unlocked) {
    const cost = tool.unlock;
    return { tool, unlocked, lv: 0, maxed: false, cost, currency: 'coin', can: wallet >= cost, label: '解锁', equipped: false, need: cost - wallet };
  }
  if (lv >= 10) return { tool, unlocked, lv, maxed: true, cost: 0, currency: 'coin', can: false, label: '已满级', equipped: save.tool === tool.id, need: 0 };
  const cost = toolUpCost(tool, lv);
  return { tool, unlocked, lv, maxed: false, cost, currency: 'coin', can: wallet >= cost, label: '强化 Lv' + (lv + 1), equipped: save.tool === tool.id, need: cost - wallet };
}

export function buyOrUpgradeTool(save, toolId) {
  const info = toolActionInfo(save, toolId);
  const tool = info.tool;
  if (!info.can) return { ok: false, msg: `草币不够，还差 ${fmtNum(info.need)}` };
  save.coins -= info.cost;
  if (!info.unlocked) {
    save.unlocked[tool.id] = true; save.tools[tool.id] = 1; save.tool = tool.id;
    return { ok: true, msg: `解锁 ${tool.name} 并已装备`, cost: info.cost };
  }
  save.tools[tool.id] = info.lv + 1;
  return { ok: true, msg: `${tool.name} 强化到 Lv${info.lv + 1}`, cost: info.cost };
}

export function equipTool(save, toolId) {
  if (!save.unlocked[toolId]) return { ok: false, msg: '还没解锁这把工具' };
  save.tool = toolId;
  return { ok: true, msg: `已装备 ${findTool(toolId).name}` };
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
  return { ok: true, msg: `解锁 ${info.tool.name} 并设为初始工具`, cost: info.cost };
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
    placed = save.itemBar.indexOf(null);
    if (placed >= 0) save.itemBar[placed] = itemId;
  }
  const slotMsg = placed >= 0 ? `，已放入道具栏 ${placed + 1} 格` : '';
  return { ok: true, msg: `购买 ${info.item.name} ×1${slotMsg}`, cost: info.price };
}
export function assignItemSlot(save, itemId, slotIdx) {
  if (slotIdx < 0 || slotIdx >= ITEM_BAR_SLOTS) return { ok: false, msg: '没有这个道具栏位' };
  if (!Array.isArray(save.itemBar)) save.itemBar = new Array(ITEM_BAR_SLOTS).fill(null);
  if (save.itemBar[slotIdx] === itemId) {
    save.itemBar[slotIdx] = null;
    return { ok: true, msg: `已把 ${findItem(itemId).name} 从道具栏 ${slotIdx + 1} 格取下` };
  }
  save.itemBar[slotIdx] = itemId;
  return { ok: true, msg: `已把 ${findItem(itemId).name} 放入道具栏 ${slotIdx + 1} 格` };
}

/* ---- 升级三选一 ---- */
export function rollChoices(run) {
  const idx = TOOLS.findIndex(t => t.id === run.toolId);
  const nextTool = idx >= 0 && idx < TOOLS.length - 1 ? TOOLS[idx + 1] : null;
  const evolveLv = TOOL_EVOLVE[run.toolId] || 2;
  const toolChoice = nextTool && run.level >= evolveLv ? {
    kind: 'tool', id: 'tool:' + nextTool.id, toolId: nextTool.id, icon: nextTool.icon, name: nextTool.name,
    desc: `进化：${nextTool.name} · 割力 ${nextTool.power} / 攻速 ${nextTool.rate}/秒 / 割幅 ${nextTool.range}`
  } : null;
  const pool = XP_UPGRADES.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
  const picked = [];
  if (toolChoice) picked.push(toolChoice);
  const need = 3 - picked.length;
  for (let i = 0; i < pool.length && picked.length < 3; i++) picked.push({ kind: 'attr', id: pool[i].id, icon: pool[i].icon, name: pool[i].name, desc: pool[i].desc });
  /* 工具候选放在最后一张，前两张固定是属性 */
  if (toolChoice) picked.push(picked.shift());
  return picked;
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
    buffs: zeroBuffs(), props: 0, whirl: null, drone: null, mower: null, autoCleared: 0, itemsUsed: 0
  });
  let currentChoices = null;

  const propDef = buff => PROPS.find(p => p.buff === buff);

  function getCoinSave() { return env.getCoinSave(); }
  function getXpSave() { return env.getXpSave(); }

  function effStats() {
    const st = S.stats, b = S.run.buffs, out = Object.assign({}, st);
    if (b.rate > 0) out.rate *= propDef('rate').mult;
    if (b.speed > 0) out.speed *= propDef('speed').mult;
    if (b.crit > 0) out.crit = 1;
    if (b.power > 0) { const d = propDef('power'); out.power *= d.mult; out.range *= d.rangeMul; }
    if (b.range > 0) out.range *= propDef('range').mult;
    if (b.double > 0) out.luck *= ITEM_TUNE.double.mult;
    if (b.luck > 0) out.luck *= propDef('luck').mult;
    return out;
  }

  function activeBuffs() {
    if (!S.run) return [];
    const list = [];
    for (const p of PROPS) {
      const left = S.run.buffs[p.buff] || 0;
      if (left > 0) list.push({ id: p.id, buff: p.buff, name: p.name, icon: p.icon, color: p.color, left });
    }
    const r = S.run;
    if (r.buffs.double > 0) list.push({ id: 'double', buff: 'double', name: '双倍收益', icon: '📜', color: 0xffb347, left: r.buffs.double });
    if (r.whirl) list.push({ id: 'whirl', buff: 'whirl', name: '旋风清场', icon: '🌀', color: 0x7dd3fc, left: r.whirl.left });
    if (r.drone) list.push({ id: 'drone', buff: 'drone', name: '自动无人机', icon: '🛸', color: 0xa78bfa, left: r.drone.left });
    return list;
  }

  /* 使用道具栏第 slotIdx 格的一次性道具；dir 用于割草机选方向（缺省时由外部先进入选方向流程） */
  function useItem(save, slotIdx, dir) {
    if (!S.active || !save || !S.run) return { ok: false, msg: '当前不在对局中' };
    if (slotIdx < 0 || slotIdx >= ITEM_BAR_SLOTS) return { ok: false, msg: '没有这个道具栏位' };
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
    const st = effStats();
    if (id === 'lasher') {
      const yaw = env.player.group ? env.player.group.rotation.y : 0;
      const dx = dir ? dir.x : Math.sin(yaw), dz = dir ? dir.z : Math.cos(yaw);
      const l = Math.hypot(dx, dz) || 1;
      const t = ITEM_TUNE.lasher;
      const res = f.harvestRect(p.x, p.z, dx / l, dz / l, t.len, t.width, 1e9);
      env.fx.flashRing(p.x + dx / l * t.len * 0.45, p.z + dz / l * t.len * 0.45, t.width * 0.7, item.color, 0.5);
      env.fx.burst(p.x + dx / l * t.len * 0.45, p.z + dz / l * t.len * 0.45, 20, 20);
      env.fx.floatText(p.x, 1.7, p.z, '✴️ 强力镰光！', 'buff');
      env.audio.crit();
      applyHarvest(res, { allowCrit: false });
    } else if (id === 'double') {
      r.buffs.double = Math.max(r.buffs.double || 0, ITEM_TUNE.double.dur);
      env.fx.flashRing(p.x, p.z, 2.2, item.color, 0.6);
      env.fx.floatText(p.x, 1.7, p.z, '📜 双倍收益！', 'buff');
      env.audio.buff();
    } else if (id === 'whirl') {
      const t = ITEM_TUNE.whirl;
      r.whirl = { x: p.x, z: p.z, left: t.dur, timer: 0.05 };
      env.fx.flashRing(p.x, p.z, t.radius, item.color, 0.55);
      env.fx.floatText(p.x, 1.7, p.z, '🌀 旋风清场！', 'buff');
      env.audio.buff();
    } else if (id === 'mower') {
      const l = Math.hypot(dir.x, dir.z) || 1;
      const t = ITEM_TUNE.mower;
      r.mower = { x: p.x, z: p.z, dx: dir.x / l, dz: dir.z / l, left: t.dur, timer: 0.02 };
      env.fx.flashRing(p.x, p.z, t.radius, item.color, 0.55);
      env.fx.floatText(p.x, 1.7, p.z, '🚜 小型割草机出发！', 'buff');
      env.audio.buff();
    } else if (id === 'drone') {
      const t = ITEM_TUNE.drone;
      r.drone = { ang: env.player.group ? env.player.group.rotation.y : 0, left: t.dur, timer: 0.05 };
      env.fx.flashRing(p.x, p.z, 2.2, item.color, 0.55);
      env.fx.floatText(p.x, 1.7, p.z, '🛸 自动无人机就位！', 'buff');
      env.audio.buff();
    }
    if (S.mode === 'xp') { if (env.persistXp) env.persistXp(); } else if (env.persistCoin) env.persistCoin();
    return { ok: true, msg: `已使用 ${item.name}`, item: item.id };
  }

  function startRun(mode, field) {
    S.mode = mode; S.field = field; S.active = true; S.t = 0; S.blocks.clear();
    currentChoices = null;
    const base = blankRun();
    if (mode === 'coin') {
      S.diff = null; S.duration = 0; S.timeLeft = 0;
      S.run = Object.assign(base, {
        coins: 0, cuts: 0, golds: 0, totalYield: 0, swings: 0,
        comboBonus: 0, comboHold: 0
      });
      S.stats = computeCoinStats(getCoinSave());
    } else {
      const xs = getXpSave();
      const diff = findXpDiff(xs.diff);
      S.diff = diff; S.duration = xs.duration; S.timeLeft = xs.duration;
      S.run = Object.assign(base, {
        xp: 0, level: 1, need: xpNeed(1), pendingChoices: 0, totalYield: 0, cuts: 0, golds: 0, swings: 0,
        toolId: xs.tool || 'sickle',
        rateMul: 1, rangeMul: 1, powerAdd: 0, speedMul: 1, critAdd: 0, xpMul: 1, comboBonus: 0, comboHold: 0
      });
      S.stats = computeXpStats(S.run, xs);
    }
    const f = field;
    env.player.setTool(S.stats.toolId);
    env.player.setRange(S.stats.range);
    env.player.setRangeVisible(true);
    env.player.triggerSwing(S.stats.rate);
    f.setFog(26, 66, 0x0c1512);
  }

  function addXp(amount) {
    if (S.mode !== 'xp') return;
    const r = S.run;
    r.xp += amount;
    let up = false;
    while (r.xp >= r.need) {
      r.xp -= r.need; r.level += 1; r.need = xpNeed(r.level); r.pendingChoices += 1; up = true;
    }
    if (up) {
      env.audio.levelUp();
      env.fx.floatText(env.player.pos.x, 1.5, env.player.pos.z, '升级! Lv' + r.level, 'lvup');
    }
    if (r.pendingChoices > 0 && !S.blocks.has('levelup')) {
      S.blocks.add('levelup');
      currentChoices = rollChoices(r);
      env.onLevelUp(currentChoices);
    }
  }

  function applyHarvest(res, opts = {}) {
    const f = S.field, st = effStats(), r = S.run;
    const p = env.player.pos;

    /* 道具草：收走并触发短时增益 */
    if (res.props && res.props.length) {
      for (const pi of res.props) {
        const pd = f.props[pi];
        if (!pd) continue;
        const def = pd.prop;
        r.buffs[def.buff] = Math.max(r.buffs[def.buff] || 0, def.dur);
        r.props++;
        const label = def.buff === 'crit' ? '必定暴击' : def.buff === 'luck' ? '收益翻倍' : def.buff === 'rate' ? '攻速暴涨'
          : def.buff === 'speed' ? '移速暴涨' : def.buff === 'range' ? '割幅扩大' : '割力割幅暴涨';
        env.fx.flashRing(pd.x, pd.z, 2.2, def.color, 0.65);
        env.fx.burst(pd.x, pd.z, 10, 3);
        env.fx.floatText(pd.x, 1.35, pd.z, `${def.icon} ${def.name}！${label}`, 'buff');
        env.audio.buff();
      }
    }

    if (res.cut && res.cut.length > 0) {
      const isCrit = opts.allowCrit ? (Math.random() < st.crit) : false;
      r.cuts += res.cut.length;
      let sum = 0;
      let firstKind = f.kind[res.cut[0]];
      for (const i of res.cut) {
        const kd = KINDS[f.kind[i]];
        sum += kd.yieldMul * f.yieldMul;
        if (kd.id === 3) r.golds++;
      }
      r.combo = Math.min(COMBO_MAX_COUNT, r.combo + res.cut.length);
      r.comboTimer = COMBO_HOLD + (st.comboHold || 0);
      if (r.combo > r.maxCombo) r.maxCombo = r.combo;
      const mult = 1 + r.combo * (COMBO_STEP + (st.comboBonus || 0));
      let gained = sum * mult * st.luck;
      if (isCrit) gained *= 2;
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
    }
  }

  function doSwing() {
    const f = S.field, st = effStats(), r = S.run;
    const p = env.player.pos;
    const res = f.harvest(p.x, p.z, st.range, st.power);
    r.swings++;
    env.player.triggerSwing(st.rate);
    env.audio.swing();
    applyHarvest(res, { allowCrit: true, ring: true });
  }

  /* 一次性道具的持续效果：旋风（定点）、无人机（绕人）、小型割草机（直线冲刺） */
  function updateItems(dt, st) {
    const f = S.field, r = S.run, p = env.player.pos;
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
  }

  function step(dt, move) {
    if (!S.active || S.blocks.size > 0) return;
    const st = effStats(), f = S.field, r = S.run;
    for (const k in r.buffs) if (r.buffs[k] > 0) r.buffs[k] = Math.max(0, r.buffs[k] - dt);
    S.t += dt;
    if (S.mode === 'xp') {
      S.timeLeft -= dt;
      if (S.timeLeft <= 0) { S.timeLeft = 0; finish('timeup'); return; }
    }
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
    p.x = Math.max(-lim, Math.min(lim, p.x + dx));
    p.z = Math.max(-lim, Math.min(lim, p.z + dz));
    if (r.combo > 0) {
      r.comboTimer -= dt;
      if (r.comboTimer <= 0) { r.combo = 0; r.comboTimer = 0; }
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
    /* 清空阈值：已割比例达 95% 即自动清掉剩余草并按清场结算发奖励 */
    if (S.active && S.mode === 'coin' && f.remaining <= f.total * (1 - CLEAR_THRESHOLD) + 1e-9) {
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
    if (c.kind === 'tool') {
      r.toolId = c.toolId;
      env.player.setTool(r.toolId);
    } else {
      const up = XP_UPGRADES.find(u => u.id === c.id);
      if (!up) return false;
      up.apply(r);
    }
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
      const base = Math.floor(r.coins);
      const bonus = reason === 'clear' ? Math.floor(base * CLEAR_BONUS_RATE) : 0;
      const total = base + bonus;
      cs.coins += total; cs.totalCoins = (cs.totalCoins || 0) + total;
      cs.harvests = (cs.harvests || 0) + 1; cs.totalCut = (cs.totalCut || 0) + r.cuts;
      if (base > (cs.bestHarvest || 0)) cs.bestHarvest = base;
      env.persistCoin();
      result = {
        mode: 'coin', reason, runCoins: r.coins, base, bonus, total, coins: cs.coins,
        cuts: r.cuts, golds: r.golds, props: r.props, maxCombo: r.maxCombo, swings: r.swings,
        time: S.t, mapId: cs.mapId, toolId: S.stats.toolId, remain: f.remaining,
        autoCleared: reason === 'clear' ? (r.autoCleared || 0) : 0, itemsUsed: r.itemsUsed, bonusRate: CLEAR_BONUS_RATE
      };
    } else {
      const xs = getXpSave();
      const score = Math.floor(r.totalYield);
      const abandon = reason === 'abandon';
      const dust = abandon ? 0 : (score > 0 ? Math.max(1, Math.floor(score / XP_DUST_DIV)) : 0);
      const rec = {};
      if (!abandon) {
        rec.bestScore = score > xs.bestScore; if (rec.bestScore) xs.bestScore = score;
        rec.bestLevel = r.level > xs.bestLevel; if (rec.bestLevel) xs.bestLevel = r.level;
        rec.bestCombo = r.maxCombo > xs.bestCombo; if (rec.bestCombo) xs.bestCombo = r.maxCombo;
        xs.runs += 1; xs.totalCut = (xs.totalCut || 0) + r.cuts; xs.dust += dust;
        env.persistXp();
      }
      result = {
        mode: 'xp', reason, abandon, score, dust, dustTotal: xs.dust, level: r.level, cuts: r.cuts, golds: r.golds,
        props: r.props, maxCombo: r.maxCombo, swings: r.swings, time: S.duration - S.timeLeft, duration: S.duration,
        toolId: r.toolId, diff: xs.diff, rec
      };
    }
    S.blocks.clear();
    currentChoices = null;
    env.player.setRangeVisible(false);
    env.audio.finish();
    env.onFinish(result);
    return result;
  }

  function reset() {
    S.active = false; S.field = null; S.blocks.clear(); currentChoices = null; S.run = null;
  }

  const game = {
    state: S,
    startRun, step, doSwing, chooseUpgrade, finish, reset, useItem,
    effStats, activeBuffs, addXp,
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
