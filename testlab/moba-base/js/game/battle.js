/* 战斗与对局逻辑（纯逻辑，不碰渲染/输入）：
   - 蓝方英雄（玩家可操作）+ 蓝方小兵 / 红方英雄（AI）+ 红方小兵
   - 自动索敌普攻、血条数据、技能（1 突进斩 / 2 震地）、冷却、死亡与复活、兵线推塔前的循环
   - 寻路沿 nav 路点走，圆形障碍碰撞 & 单位间互相挤开
   - paused / autoSpawn 供测试与暂停控制 */
import { ARENA_RADIUS, createUnit } from './units.js';

export const SKILL1 = { name: '突进斩', cd: 4, dash: 4, radius: 1.1, dmg: 35 };
export const SKILL2 = { name: '震地', cd: 6, radius: 3.2, dmg: 30 };
export const BASE_SPAWNS = { blue: { x: 0, z: 7.5 }, red: { x: 0, z: -7.5 } };
export const HOME = { blue: { x: 0, z: 6.2 }, red: { x: 0, z: -6.2 } };

const WAVE_INTERVAL = 10;
const RESPAWN_SECONDS = 6;

export function createBattle({ nav, obstacles, onDamage, onSpawn }) {
  const units = [];
  let nextId = 1;
  const state = { paused: false, autoSpawn: true, time: 0, waveT: 0, waveInterval: WAVE_INTERVAL, blueKills: 0, redKills: 0, waveCount: 0 };

  function make(o) {
    const u = createUnit(Object.assign({ id: o.id || ('u' + (nextId++)) }, o));
    units.push(u);
    if (onSpawn) onSpawn(u);
    return u;
  }

  /* ---------- 单位 ---------- */
  const player = make({
    id: 'p1', name: '蓝方英雄', team: 'blue', kind: 'hero', color: 0x60a5fa,
    x: HOME.blue.x, z: HOME.blue.z, movable: true, facing: Math.PI,
    hp: 320, atk: 22, range: 5.5, atkInterval: 0.9, speed: 4.6, radius: 0.5
  });
  const enemy = make({
    id: 'e1', name: '红方英雄', team: 'red', kind: 'hero', color: 0xf87171,
    x: HOME.red.x, z: HOME.red.z, movable: false, facing: 0,
    hp: 320, atk: 18, range: 5.0, atkInterval: 1.1, speed: 4.2, radius: 0.5
  });
  const heroes = { p: player, e: enemy };

  const enemiesOf = u => units.filter(o => o.alive && o.team !== u.team);
  const nearestEnemy = (u, maxDist) => {
    let best = null, bd = maxDist;
    for (const o of units) {
      if (!o.alive || o.team === u.team) continue;
      const d = Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) - o.radius;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  };

  function resetOrder(u) { u.order = { type: 'idle', path: null, pi: 0, targetId: null }; }

  /* ---------- 兵线 ---------- */
  function spawnWave() {
    state.waveCount++;
    for (const team of ['blue', 'red']) {
      const dir = team === 'blue' ? -1 : 1; /* 前进方向（z 轴）：蓝方往 -z 走 */
      const base = BASE_SPAWNS[team];
      for (let k = -1; k <= 1; k++) {
        const u = make({
          team, kind: 'minion', color: team === 'blue' ? 0x93c5fd : 0xfca5a5,
          x: base.x + k * 0.9, z: base.z - dir * 1.5,
          hp: 70, atk: 9, range: 1.5, atkInterval: 1.1, speed: 3.2, radius: 0.36,
          facing: team === 'blue' ? Math.PI : 0
        });
        u.order = { type: 'lane', path: null, pi: 0, targetId: null };
      }
    }
  }

  function laneGoal(u) {
    const b = u.team === 'blue' ? HOME.red : HOME.blue;
    return { x: b.x, z: b.z };
  }
  function ensureLanePath(u) {
    const g = laneGoal(u);
    u.order.path = nav.findPath(u.pos.x, u.pos.z, g.x, g.z);
    u.order.pi = 0;
    u.order.type = 'lane';
  }

  /* ---------- 移动辅助 ---------- */
  function stepToward(u, tx, tz, dt) {
    const dx = tx - u.pos.x, dz = tz - u.pos.z, d = Math.hypot(dx, dz);
    if (d < 1e-4) return;
    const step = Math.min(d, u.speed * dt);
    u.pos.x += dx / d * step;
    u.pos.z += dz / d * step;
    u.facing = Math.atan2(dx, dz);
  }
  function followPath(u, dt) {
    const o = u.order, p = o.path;
    if (!p || o.pi >= p.length) return true;
    const pt = p[o.pi];
    const dx = pt.x - u.pos.x, dz = pt.z - u.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.16) { o.pi++; return o.pi >= p.length; }
    const step = Math.min(d, u.speed * dt);
    u.pos.x += dx / d * step;
    u.pos.z += dz / d * step;
    u.facing = Math.atan2(dx, dz);
    return false;
  }

  /* ---------- 伤害 / 击杀 / 复活 ---------- */
  function dealDamage(src, tgt, amount) {
    if (!tgt.alive) return;
    tgt.hp -= amount;
    if (onDamage) onDamage({ x: tgt.pos.x, z: tgt.pos.z, amount: Math.round(amount), team: tgt.team });
    if (tgt.hp <= 0) kill(src, tgt);
  }
  function kill(src, tgt) {
    tgt.hp = 0; tgt.alive = false; tgt.deaths++;
    resetOrder(tgt);
    if (tgt.mesh) tgt.mesh.visible = false;
    if (tgt.hpBar) tgt.hpBar.visible = false;
    if (tgt.kind === 'hero') tgt.respawnAt = RESPAWN_SECONDS;
    if (src) {
      src.kills++;
      if (tgt.kind === 'minion' && src.kind === 'hero') src.cs++;
      if (src.team === 'blue') state.blueKills++; else state.redKills++;
    }
  }
  function reviveHero(u) {
    u.alive = true; u.hp = u.maxHp; u.respawnAt = 0;
    u.pos.set(u.homeX, 0, u.homeZ);
    u.prev.copy(u.pos);
    u.atkCd = 0; u.facing = u.team === 'blue' ? Math.PI : 0;
    resetOrder(u);
  }

  /* ---------- 玩家指令 ---------- */
  function orderMove(u, x, z) {
    if (!u.alive || u.team !== 'blue') return null;
    const path = nav.findPath(u.pos.x, u.pos.z, x, z);
    if (!path.length) return null;
    u.order = { type: 'move', path, pi: 0, targetId: null };
    return path;
  }
  function orderAttack(list, target) {
    if (!target || !target.alive) return;
    for (const u of list) {
      if (u.alive && u.team === 'blue') u.order = { type: 'attack', path: null, pi: 0, targetId: target.id };
    }
  }

  /* ---------- 技能 ---------- */
  function closestOnSegment(px, pz, ax, az, bx, bz) {
    const abx = bx - ax, abz = bz - az;
    const L2 = abx * abx + abz * abz;
    let t = L2 ? ((px - ax) * abx + (pz - az) * abz) / L2 : 0;
    t = Math.min(1, Math.max(0, t));
    return { x: ax + abx * t, z: az + abz * t };
  }
  function hitsObstacle(x, z, r) {
    if (Math.hypot(x, z) > ARENA_RADIUS - r) return true;
    for (const o of obstacles) if (Math.hypot(x - o.x, z - o.z) < o.r + r) return true;
    return false;
  }
  function castSkill(u, which, dir) {
    if (!u.alive || u.cd[which] > 0) return false;
    if (which === 1) {
      let dx = dir ? dir.x : Math.sin(u.facing), dz = dir ? dir.z : Math.cos(u.facing);
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) { dx = Math.sin(u.facing); dz = Math.cos(u.facing); } else { dx /= len; dz /= len; }
      u.cd[1] = SKILL1.cd;
      u.facing = Math.atan2(dx, dz);
      u.prev.copy(u.pos);
      const sx = u.pos.x, sz = u.pos.z, step = 0.15;
      let moved = 0;
      while (moved < SKILL1.dash) {
        const nx = u.pos.x + dx * step, nz = u.pos.z + dz * step;
        if (hitsObstacle(nx, nz, u.radius)) break;
        u.pos.x = nx; u.pos.z = nz; moved += step;
      }
      for (const o of units) {
        if (!o.alive || o.team === u.team) continue;
        const c = closestOnSegment(o.pos.x, o.pos.z, sx, sz, u.pos.x, u.pos.z);
        if (Math.hypot(o.pos.x - c.x, o.pos.z - c.z) <= SKILL1.radius + o.radius) dealDamage(u, o, SKILL1.dmg);
      }
      return true;
    }
    if (which === 2) {
      u.cd[2] = SKILL2.cd;
      for (const o of units) {
        if (!o.alive || o.team === u.team) continue;
        if (Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) - o.radius <= SKILL2.radius) dealDamage(u, o, SKILL2.dmg);
      }
      return true;
    }
    return false;
  }

  /* ---------- 各类型单位的每 tick 行为 ---------- */
  function tickOrdered(u, dt) {
    const o = u.order;
    if (o.type === 'move') {
      if (followPath(u, dt)) resetOrder(u);
      return true;
    }
    if (o.type === 'attack') {
      const t = units.find(x => x.id === o.targetId);
      if (!t || !t.alive) { resetOrder(u); return false; }
      const dx = t.pos.x - u.pos.x, dz = t.pos.z - u.pos.z;
      const d = Math.hypot(dx, dz) - t.radius;
      u.facing = Math.atan2(dx, dz);
      if (d <= u.range) {
        if (u.atkCd <= 0) { dealDamage(u, t, u.atk); u.atkCd = u.atkInterval; }
      } else {
        stepToward(u, t.pos.x, t.pos.z, dt);
      }
      return true;
    }
    return false;
  }

  function tickHeroAuto(u) {
    if (u.order.type !== 'idle') return;
    const t = nearestEnemy(u, u.range + 0.35);
    if (t && u.atkCd <= 0) {
      u.facing = Math.atan2(t.pos.x - u.pos.x, t.pos.z - u.pos.z);
      dealDamage(u, t, u.atk);
      u.atkCd = u.atkInterval;
    }
  }

  function tickAI(u, dt) {
    const aggro = u.kind === 'hero' ? 6.2 : 3.2;
    const tgt = nearestEnemy(u, aggro);
    if (tgt) {
      const dx = tgt.pos.x - u.pos.x, dz = tgt.pos.z - u.pos.z;
      const d = Math.hypot(dx, dz) - tgt.radius;
      u.facing = Math.atan2(dx, dz);
      if (d <= u.range) {
        if (u.atkCd <= 0) { dealDamage(u, tgt, u.atk); u.atkCd = u.atkInterval; }
      } else {
        stepToward(u, tgt.pos.x, tgt.pos.z, dt);
      }
      /* 红方英雄 AI：贴脸放震地 */
      if (u.kind === 'hero' && u.team === 'red' && u.cd[2] <= 0 && nearestEnemy(u, SKILL2.radius)) {
        castSkill(u, 2);
      }
      return;
    }
    if (!u.order.path || u.order.pi >= u.order.path.length) ensureLanePath(u);
    followPath(u, dt);
  }

  /* ---------- 碰撞：单位互挤 + 障碍/边界推出 ---------- */
  function separate() {
    for (let i = 0; i < units.length; i++) {
      const a = units[i]; if (!a.alive) continue;
      for (let j = i + 1; j < units.length; j++) {
        const b = units[j]; if (!b.alive) continue;
        let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        let d = Math.hypot(dx, dz);
        const min = a.radius + b.radius;
        if (d < min) {
          let nx, nz, dd = d;
          if (d < 1e-4) { nx = 1; nz = 0; dd = 0; } else { nx = dx / d; nz = dz / d; }
          const push = (min - dd) * 0.5;
          a.pos.x -= nx * push; a.pos.z -= nz * push;
          b.pos.x += nx * push; b.pos.z += nz * push;
        }
      }
    }
  }
  function resolveWorld() {
    for (const u of units) {
      if (!u.alive) continue;
      for (const o of obstacles) {
        let dx = u.pos.x - o.x, dz = u.pos.z - o.z;
        let d = Math.hypot(dx, dz);
        const min = o.r + u.radius;
        if (d < min) {
          if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
          u.pos.x = o.x + dx / d * min;
          u.pos.z = o.z + dz / d * min;
        }
      }
      const r = Math.hypot(u.pos.x, u.pos.z), lim = ARENA_RADIUS - u.radius;
      if (r > lim) { u.pos.x *= lim / r; u.pos.z *= lim / r; }
    }
  }

  /* ---------- 重置整局（测试 / 重开用） ---------- */
  function resetAll() {
    for (let i = units.length - 1; i >= 0; i--) {
      const u = units[i];
      if (u.kind === 'hero') continue;
      if (u.mesh && u.mesh.parent) u.mesh.parent.remove(u.mesh);
      if (u.hpBar && u.hpBar.parent) u.hpBar.parent.remove(u.hpBar);
      units.splice(i, 1);
    }
    for (const u of units) {
      u.alive = true; u.hp = u.maxHp; u.respawnAt = 0; u.atkCd = 0;
      u.pos.set(u.homeX, 0, u.homeZ); u.prev.copy(u.pos);
      u.facing = u.team === 'blue' ? Math.PI : 0;
      u.kills = 0; u.deaths = 0; u.cs = 0; u.cd = { 1: 0, 2: 0 };
      resetOrder(u);
      if (u.mesh) u.mesh.visible = true;
      if (u.hpBar) u.hpBar.visible = false;
      if (u.barFill) u.barFill.scale.x = 1;
    }
    state.time = 0; state.waveT = 0; state.blueKills = 0; state.redKills = 0; state.waveCount = 0;
  }

  /* ---------- 主循环 tick ---------- */
  function tick(dt) {
    state.time += dt;
    if (state.autoSpawn) {
      state.waveT += dt;
      if (state.waveT >= state.waveInterval) { state.waveT = 0; spawnWave(); }
    }
    for (const u of units) {
      if (!u.alive) {
        if (u.kind === 'hero') {
          u.respawnAt -= dt;
          if (u.respawnAt <= 0) reviveHero(u);
        }
        continue;
      }
      u.prev.copy(u.pos);
      if (u.atkCd > 0) u.atkCd = Math.max(0, u.atkCd - dt);
      if (u.kind === 'hero') {
        u.cd[1] = Math.max(0, u.cd[1] - dt);
        u.cd[2] = Math.max(0, u.cd[2] - dt);
      }
      if (u.team === 'blue' && (u.order.type === 'move' || u.order.type === 'attack')) {
        if (tickOrdered(u, dt)) continue;
        if (u.kind === 'minion') tickAI(u, dt); else tickHeroAuto(u);
      } else if (u.team === 'red' && u.kind === 'hero') {
        tickAI(u, dt);
      } else if (u.kind === 'minion') {
        tickAI(u, dt);
      } else {
        tickHeroAuto(u);
      }
    }
    separate();
    resolveWorld();
  }

  return {
    state, units, heroes, player, enemy,
    tick, spawnWave, orderMove, orderAttack, castSkill, dealDamage, reviveHero, resetAll,
    hitsObstacle, closestOnSegment
  };
}
