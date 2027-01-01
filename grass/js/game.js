/* 割草 · 对局逻辑（与渲染解耦，纯状态机，可在无 WebGL 环境下被测试驱动）
   金币玩法与经验玩法完全独立：各自读取各自的存档对象，各自结算、各自写回。 */
import {
  KINDS, PROPS, TOOLS, ATTRS, XP_ATTRS, MAPS, COMBO_HOLD, COMBO_MAX_COUNT, COMBO_STEP,
  XP_UPGRADES, TOOL_EVOLVE, XP_GAIN, XP_DUST_DIV, xpNeed, findTool, findAttr, findXpAttr, findMap,
  findXpDiff, toolUpCost, attrCost, computeCoinStats, computeXpStats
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
  const zeroBuffs = () => ({ rate: 0, speed: 0, crit: 0, power: 0, luck: 0 });
  const blankRun = () => ({
    combo: 0, comboTimer: 0, maxCombo: 0, swingTimer: 0.05, moves: 0,
    buffs: zeroBuffs(), props: 0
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
    return list;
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

  function doSwing() {
    const f = S.field, st = effStats(), r = S.run;
    const p = env.player.pos;
    const res = f.harvest(p.x, p.z, st.range, st.power);
    r.swings++;
    env.player.triggerSwing(st.rate);
    env.audio.swing();

    /* 道具草：收走并触发短时增益 */
    if (res.props && res.props.length) {
      for (const pi of res.props) {
        const pd = f.props[pi];
        if (!pd) continue;
        const def = pd.prop;
        r.buffs[def.buff] = Math.max(r.buffs[def.buff] || 0, def.dur);
        r.props++;
        env.fx.flashRing(pd.x, pd.z, 2.2, def.color, 0.65);
        env.fx.burst(pd.x, pd.z, 10, 3);
        env.fx.floatText(pd.x, 1.35, pd.z, `${def.icon} ${def.name}！${def.buff === 'crit' ? '必定暴击' : def.name === '招财草' ? '收益翻倍' : def.name === '疾风草' ? '攻速暴涨' : def.name === '轻羽草' ? '移速暴涨' : '割力割幅暴涨'}`, 'buff');
        env.audio.buff();
      }
    }

    if (res.cut.length > 0) {
      const isCrit = Math.random() < st.crit;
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
      env.fx.flashRing(p.x, p.z, st.range * 0.9, isCrit ? 0xffb347 : 0xbfe86a, 0.22);
      env.fx.burst(p.x, p.z, Math.min(8, 2 + Math.floor(res.cut.length / 3)), res.cut.length >= 6 ? (isCrit ? 3 : 1) : firstKind);
      if (res.golds > 0) env.audio.gold();
      if (isCrit) env.audio.crit();
      if (!S.active) return;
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
    if (S.active && S.mode === 'coin' && f.remaining <= 0) { f.update(dt); finish('clear'); return; }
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
      const bonus = reason === 'clear' ? Math.floor(base * 0.2) : 0;
      const total = base + bonus;
      cs.coins += total; cs.totalCoins = (cs.totalCoins || 0) + total;
      cs.harvests = (cs.harvests || 0) + 1; cs.totalCut = (cs.totalCut || 0) + r.cuts;
      if (base > (cs.bestHarvest || 0)) cs.bestHarvest = base;
      env.persistCoin();
      result = {
        mode: 'coin', reason, runCoins: r.coins, base, bonus, total, coins: cs.coins,
        cuts: r.cuts, golds: r.golds, props: r.props, maxCombo: r.maxCombo, swings: r.swings,
        time: S.t, mapId: cs.mapId, toolId: S.stats.toolId, remain: f.remaining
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
    startRun, step, doSwing, chooseUpgrade, finish, reset,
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
