/* 割草 · 对局逻辑（金币玩法 / 经验玩法 共用一套收割循环）
   - 金币玩法：割草累计本轮草币，清场 +20% 奖励，结算后写入永久存档
   - 经验玩法：限时 180 秒，割草得经验，升级三选一（含工具进化），结算写入经验存档 */
import {
  KINDS, TOOLS, TOOL_MAX_LV, toolUpCost, ATTRS, attrCost, XP_MODE, XP_GAIN, TOOL_EVOLVE, XP_UPGRADES, xpNeed,
  computeCoinStats, computeXpStats, findTool, findAttr, COMBO_HOLD, COMBO_MAX_COUNT, COMBO_STEP
} from './config.js';

export function fmtNum(v) {
  return Math.round(v).toLocaleString('en-US');
}

export function toolActionInfo(save, toolId) {
  const tool = findTool(toolId);
  const unlocked = !!save.unlocked[toolId];
  if (!unlocked) return { unlocked: false, lv: 0, cost: tool.unlock, can: save.coins >= tool.unlock, label: '解锁', equipped: false, maxed: false };
  const lv = save.tools[toolId] || 1;
  const maxed = lv >= TOOL_MAX_LV;
  const cost = maxed ? 0 : toolUpCost(tool, lv);
  return { unlocked: true, lv, cost, can: !maxed && save.coins >= cost, label: maxed ? '已满级' : '强化', equipped: save.tool === toolId, maxed };
}

export function buyOrUpgradeTool(save, toolId, persist) {
  const tool = findTool(toolId);
  const info = toolActionInfo(save, toolId);
  if (!info.can) return { ok: false, msg: info.maxed ? '已经满级了' : '草币不够' };
  save.coins -= info.cost;
  if (!info.unlocked) {
    save.unlocked[toolId] = true; save.tools[toolId] = 1; save.tool = toolId;
    if (persist) persist();
    return { ok: true, msg: `解锁 ${tool.name}，已自动装备` };
  }
  save.tools[toolId] = info.lv + 1;
  if (persist) persist();
  return { ok: true, msg: `${tool.name} 强化到 Lv${info.lv + 1}` };
}

export function equipTool(save, toolId, persist) {
  if (!save.unlocked[toolId]) return { ok: false, msg: '还没解锁这把工具' };
  save.tool = toolId;
  if (persist) persist();
  return { ok: true, msg: `已装备 ${findTool(toolId).name}` };
}

export function attrActionInfo(save, attrId) {
  const a = findAttr(attrId);
  const lv = (save.attrs && save.attrs[attrId]) || 0;
  const maxed = lv >= a.max;
  const cost = maxed ? 0 : attrCost(a, lv);
  return { lv, max: a.max, maxed, cost, can: !maxed && save.coins >= cost, now: a.effect(lv), next: a.effect(Math.min(a.max, lv + 1)) };
}

export function buyAttr(save, attrId, persist) {
  const a = findAttr(attrId);
  const info = attrActionInfo(save, attrId);
  if (!info.can) return { ok: false, msg: info.maxed ? '已经满级了' : '草币不够' };
  save.coins -= info.cost;
  save.attrs[attrId] = info.lv + 1;
  if (persist) persist();
  return { ok: true, msg: `${a.name} 升到 Lv${info.lv + 1}` };
}

export function rollChoices(run) {
  const out = [];
  const idx = TOOLS.findIndex(t => t.id === run.toolId);
  const next = TOOLS[idx + 1];
  const evolveLv = TOOL_EVOLVE[run.toolId];
  if (next && evolveLv && run.level >= evolveLv) {
    const prev = TOOLS[idx];
    out.push({
      id: 'tool:' + next.id, kind: 'tool', toolId: next.id, icon: next.icon,
      name: '进化：' + next.name,
      desc: `${next.desc}（割力 ${prev.power}→${next.power} · 割幅 ${prev.range}→${next.range} · 攻速 ${prev.rate}→${next.rate}）`
    });
  }
  const pool = XP_UPGRADES.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
  }
  for (const u of pool) {
    if (out.length >= 3) break;
    if (out.some(o => o.id === u.id)) continue;
    out.push({ id: u.id, kind: 'stat', icon: u.icon, name: u.name, desc: u.desc });
  }
  return out;
}

export function createGame(env) {
  /* env: { player, fx, audio, coinSave, xpSave, persist:{coin,xp}, onLevelUp(run, choices), onFinish(result), onStart(mode) } */
  const blocks = new Set();
  const S = {
    mode: null, active: false, field: null,
    t: 0, timeLeft: 0,
    stats: null, run: null, moving: false,
    lastSwingCuts: 0
  };

  function startRun(mode, field) {
    S.mode = mode; S.active = true; S.field = field; S.t = 0; S.timeLeft = XP_MODE.duration; S.moving = false;
    blocks.clear();
    if (mode === 'coin') {
      S.run = { coins: 0, cuts: 0, golds: 0, totalYield: 0, combo: 0, comboTimer: 0, maxCombo: 0, swingTimer: 0.1, swings: 0 };
      S.stats = computeCoinStats(env.coinSave);
    } else {
      S.run = {
        xp: 0, level: 1, need: xpNeed(1), pendingChoices: 0, toolId: XP_MODE.baseTool,
        rateMul: 1, rangeMul: 1, powerAdd: 0, speedMul: 1, critAdd: 0, xpMul: 1, comboBonus: 0, comboHold: 0,
        cuts: 0, golds: 0, totalYield: 0, combo: 0, comboTimer: 0, maxCombo: 0, swingTimer: 0.1, swings: 0
      };
      S.stats = computeXpStats(S.run);
    }
    env.player.setTool(S.stats.toolId);
    env.player.setRange(S.stats.range);
    env.player.setRangeVisible(true);
    if (env.onStart) env.onStart(mode);
    return S;
  }

  function addXp(amount) {
    const run = S.run;
    run.xp += amount;
    let leveled = false;
    while (run.xp >= run.need) {
      run.xp -= run.need; run.level += 1; run.need = xpNeed(run.level);
      run.pendingChoices += 1; leveled = true;
    }
    if (leveled) env.audio.levelUp();
    if (run.pendingChoices > 0 && !blocks.has('levelup')) {
      blocks.add('levelup');
      if (env.onLevelUp) env.onLevelUp(run, rollChoices(run));
    }
  }

  function doSwing() {
    const st = S.stats, run = S.run, f = S.field;
    if (!f || !st) return null;
    const p = env.player.group.position;
    run.swings += 1;
    env.player.triggerSwing(st.rate);
    env.fx.flashRing(p.x, p.z, st.range, S.mode === 'xp' ? 0x8fe3ff : 0xbfe86a);
    env.audio.swing();
    const crit = Math.random() < st.crit;
    const power = st.power * (crit ? 1.5 : 1);
    const res = f.harvest(p.x, p.z, st.range, power);
    S.lastSwingCuts = res.cut.length;
    if (res.cut.length === 0) return res;
    run.cuts += res.cut.length; run.golds += res.golds;
    run.combo += res.cut.length;
    if (run.combo > run.maxCombo) run.maxCombo = run.combo;
    run.comboTimer = COMBO_HOLD + (st.comboHold || 0);
    const comboMult = 1 + Math.min(run.combo, COMBO_MAX_COUNT) * COMBO_STEP * (1 + (st.comboBonus || 0));
    let gained = 0;
    for (let k = 0; k < res.cut.length; k++) {
      const i = res.cut[k];
      gained += KINDS[f.kind[i]].yieldMul * f.yieldMul;
    }
    gained *= comboMult * (crit ? 2 : 1);
    let shown;
    if (S.mode === 'coin') {
      gained *= st.luck; run.coins += gained; run.totalYield += gained;
      shown = '+' + fmtNum(gained) + ' 草币';
    } else {
      const g2 = gained * st.xpMul * XP_GAIN;
      run.totalYield += gained * st.xpMul;
      shown = '+' + fmtNum(g2) + ' 经验';
      if (S.active) addXp(g2);
    }
    if (res.golds > 0) env.audio.gold();
    if (crit) env.audio.crit(); else env.audio.cut(res.cut.length);
    const nBurst = Math.min(4, res.cut.length);
    for (let b = 0; b < nBurst; b++) {
      const i = res.cut[Math.floor(Math.random() * res.cut.length)];
      env.fx.burst(f.px[i], f.pz[i], f.kind[i] === 3 ? 3 : 2, f.kind[i]);
    }
    env.fx.floatText(p.x, 1.6, p.z, shown + (crit ? ' 暴击!' : ''), crit ? 'crit' : (res.golds > 0 ? 'gold' : 'gain'));
    if (S.mode === 'coin' && S.active && f.remaining <= 0) finish('clear');
    return res;
  }

  function step(dt, move) {
    if (!S.active || blocks.size > 0) return;
    const st = S.stats, run = S.run, f = S.field, p = env.player.group.position;
    S.t += dt;
    if (S.mode === 'xp') {
      S.timeLeft -= dt;
      if (S.timeLeft <= 0) { S.timeLeft = 0; finish('timeup'); return; }
    }
    const half = f.half - 0.55;
    const mag = move ? Math.max(0, Math.min(1, move.mag || 0)) : 0;
    if (mag > 0.001) {
      const nx = Math.max(-half, Math.min(half, p.x + move.x * st.speed * mag * dt));
      const nz = Math.max(-half, Math.min(half, p.z + move.z * st.speed * mag * dt));
      if (nx !== p.x || nz !== p.z) env.player.group.rotation.y = Math.atan2(move.x, move.z);
      p.x = nx; p.z = nz;
      S.moving = true;
    } else S.moving = false;
    if (run.combo > 0) {
      run.comboTimer -= dt;
      if (run.comboTimer <= 0) { run.combo = 0; run.comboTimer = 0; }
    }
    run.swingTimer -= dt;
    if (run.swingTimer < -0.25) run.swingTimer = 0;
    let guard = 0;
    while (run.swingTimer <= 0 && guard < 4 && S.active && blocks.size === 0) {
      run.swingTimer += 1 / st.rate;
      guard += 1;
      doSwing();
    }
    if (S.active) f.update(dt);
  }

  function chooseUpgrade(choice) {
    const run = S.run;
    if (!run || S.mode !== 'xp' || run.pendingChoices <= 0) return false;
    if (choice.kind === 'tool') {
      if (!TOOLS.some(t => t.id === choice.toolId)) return false;
      run.toolId = choice.toolId;
    } else {
      const u = XP_UPGRADES.find(x => x.id === choice.id);
      if (!u) return false;
      u.apply(run);
    }
    run.pendingChoices -= 1;
    S.stats = computeXpStats(run);
    env.player.setTool(S.stats.toolId);
    env.player.setRange(S.stats.range);
    env.audio.buy();
    if (run.pendingChoices > 0) {
      if (env.onLevelUp) env.onLevelUp(run, rollChoices(run));
    } else {
      blocks.delete('levelup');
    }
    return true;
  }

  function finish(reason) {
    if (!S.active) return null;
    S.active = false; blocks.clear();
    const run = S.run, f = S.field;
    env.player.setRangeVisible(false);
    let result;
    if (S.mode === 'coin') {
      const base = Math.floor(run.coins);
      const bonus = reason === 'clear' ? Math.floor(base * 0.2) : 0;
      const total = base + bonus;
      const cs = env.coinSave;
      cs.coins += total; cs.harvests = (cs.harvests || 0) + 1; cs.totalCut = (cs.totalCut || 0) + run.cuts;
      cs.totalCoins = (cs.totalCoins || 0) + total; cs.bestHarvest = Math.max(cs.bestHarvest || 0, total);
      if (env.persist && env.persist.coin) env.persist.coin();
      result = { mode: 'coin', reason, base, bonus, total, cuts: run.cuts, golds: run.golds, maxCombo: run.maxCombo, time: S.t, coins: cs.coins, toolId: S.stats.toolId };
    } else {
      const score = Math.floor(run.totalYield);
      const xs = env.xpSave;
      const valid = reason !== 'abandon';
      const isBest = valid && score > (xs.bestScore || 0);
      const newBestLevel = valid && run.level > (xs.bestLevel || 1);
      const newBestCombo = valid && run.maxCombo > (xs.bestCombo || 0);
      if (valid) {
        xs.runs = (xs.runs || 0) + 1; xs.totalCut = (xs.totalCut || 0) + run.cuts;
        xs.bestScore = Math.max(xs.bestScore || 0, score);
        xs.bestLevel = Math.max(xs.bestLevel || 1, run.level);
        xs.bestCombo = Math.max(xs.bestCombo || 0, run.maxCombo);
        if (env.persist && env.persist.xp) env.persist.xp();
      }
      result = { mode: 'xp', reason, score, level: run.level, cuts: run.cuts, golds: run.golds, maxCombo: run.maxCombo, time: S.t, isBest, newBestLevel, newBestCombo, toolId: run.toolId, bestScore: xs.bestScore };
    }
    env.audio.finish();
    if (env.onFinish) env.onFinish(result);
    return result;
  }

  function block(reason) { blocks.add(reason); }
  function unblock(reason) { blocks.delete(reason); }
  function reset() { blocks.clear(); S.active = false; S.mode = null; S.run = null; S.stats = null; S.field = null; }

  return { state: S, startRun, step, doSwing, finish, chooseUpgrade, rollChoices, block, unblock, reset,
    get paused() { return blocks.size > 0; }, get blocks() { return blocks; } };
}
