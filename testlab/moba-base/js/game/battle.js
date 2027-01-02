/* 战斗与对局逻辑（纯逻辑，不碰渲染/输入/网络）：
   - 蓝方英雄（玩家可操作）+ 蓝方小兵 / 红方英雄（AI）+ 红方小兵
   - 自动索敌普攻、血条数据、技能、冷却、死亡与复活
   - 防御塔 + 水晶胜负、野区（4 营地 + Boss 增益）、金币与装备
   - 3 个英雄（战士 / 弓手 / 法师）各自的技能与被动、AI 难度分级 / 残血回城
   - 第 5 分钟起每波带炮车；寻路沿 nav 路点走，圆形障碍碰撞 & 单位间互相挤开
   - paused / autoSpawn 供测试与暂停控制 */
import { ARENA_RADIUS, createUnit } from './units.js';

export const SKILL1 = { name: '突进斩', cd: 4, dash: 4, radius: 1.1, dmg: 35, type: 'dash' };
export const SKILL2 = { name: '震地', cd: 6, radius: 3.2, dmg: 30, type: 'nova' };

export const HOME = { blue: { x: 0, z: 6.2 }, red: { x: 0, z: -6.2 } };
export const BASE_SPAWNS = { blue: { x: 0, z: 6.4 }, red: { x: 0, z: -6.4 } };
export const CRYSTAL_POS = { blue: { x: 0, z: 8.8 }, red: { x: 0, z: -8.8 } };
export const TOWER_POS = [
  { id: 'bt1', team: 'blue', x: -2.9, z: 5.0 }, { id: 'bt2', team: 'blue', x: 2.9, z: 5.0 },
  { id: 'rt1', team: 'red', x: -2.9, z: -5.0 }, { id: 'rt2', team: 'red', x: 2.9, z: -5.0 }
];
export const CAMPS = [
  { id: 'camp1', x: -7.2, z: 3.0 }, { id: 'camp2', x: 7.2, z: 3.0 },
  { id: 'camp3', x: -7.2, z: -3.0 }, { id: 'camp4', x: 7.2, z: -3.0 }
];
export const BOSS_POS = { id: 'boss', x: 8.0, z: 0.2 };
export const STRUCTURES = [
  { x: -2.9, z: 5.0, r: 0.8 }, { x: 2.9, z: 5.0, r: 0.8 },
  { x: -2.9, z: -5.0, r: 0.8 }, { x: 2.9, z: -5.0, r: 0.8 },
  { x: 0, z: 8.8, r: 1.1 }, { x: 0, z: -8.8, r: 1.1 }
];

export const HEROES = {
  warrior: {
    key: 'warrior', name: '战士', tag: '近战 · 耐久', color: 0x60a5fa,
    hp: 320, atk: 22, range: 5.5, atkInterval: 0.9, speed: 4.6, radius: 0.5,
    passive: { name: '不屈', desc: '生命低于 30% 时受到伤害 -15%' },
    skills: {
      1: { name: '突进斩', cd: 4, type: 'dash', dash: 4, radius: 1.1, dmg: 35 },
      2: { name: '震地', cd: 6, type: 'nova', radius: 3.2, dmg: 30 }
    }
  },
  archer: {
    key: 'archer', name: '弓手', tag: '远程 · 爆发', color: 0xfbbf24,
    hp: 270, atk: 20, range: 7.0, atkInterval: 0.75, speed: 4.4, radius: 0.46,
    passive: { name: '追击', desc: '对生命低于 30% 的敌人伤害 +20%' },
    skills: {
      1: { name: '穿透箭', cd: 5, type: 'line', len: 8, width: 0.8, dmg: 30 },
      2: { name: '后跃', cd: 7, type: 'backstep', dash: 3.5 }
    }
  },
  mage: {
    key: 'mage', name: '法师', tag: '范围 · 护盾', color: 0xc084fc,
    hp: 280, atk: 18, range: 6.0, atkInterval: 1.0, speed: 4.3, radius: 0.48,
    passive: { name: '奥能', desc: '技能冷却 -10%' },
    skills: {
      1: { name: '灼烧', cd: 5, type: 'zone', range: 3.5, radius: 2.4, dmg: 24, burnDps: 6, burnT: 3 },
      2: { name: '护盾', cd: 9, type: 'shield', shield: 80, duration: 4 }
    }
  }
};

export const ITEMS = {
  sword: { id: 'sword', name: '铁剑', cost: 150, desc: '攻击 +15' },
  charm: { id: 'charm', name: '冷却符', cost: 140, desc: '技能冷却 -20%' },
  boots: { id: 'boots', name: '疾行靴', cost: 120, desc: '移动速度 +10%' }
};

export const DIFFICULTIES = {
  easy: { name: '简单', react: 0.6, aggro: 5.6, skillRate: 0.5, recall: false, smart: false },
  normal: { name: '普通', react: 0.3, aggro: 6.2, skillRate: 1.0, recall: true, smart: false },
  hard: { name: '困难', react: 0.1, aggro: 6.8, skillRate: 1.0, recall: true, smart: true }
};

const WAVE_INTERVAL = 10;
const RESPAWN_SECONDS = 6;
const GOLD = { minion: 12, cannon: 24, monster: 30, boss: 120, hero: 150, tower: 80 };
const CANNON_TIME = 300;

export function createBattle({ nav, obstacles, onDamage, onSpawn, onKill, onHeroType }) {
  const units = [];
  let nextId = 1;
  const state = {
    paused: false, autoSpawn: true, time: 0, waveT: 0, waveInterval: WAVE_INTERVAL,
    blueKills: 0, redKills: 0, waveCount: 0,
    phase: 'playing', winner: null, endTime: 0,
    difficulty: 'normal', towersAwake: false,
    gold: { blue: 0, red: 0 }, buffs: { blue: { bossT: 0 }, red: { bossT: 0 } },
    towerKills: { blue: 0, red: 0 }, fx: []
  };

  function make(o) {
    const u = createUnit(Object.assign({ id: o.id || ('u' + (nextId++)) }, o));
    units.push(u);
    if (onSpawn) onSpawn(u);
    return u;
  }

  function applyHeroBase(u, type) {
    const h = HEROES[type] || HEROES.warrior;
    u.heroType = h.key;
    u.skills = { 1: Object.assign({}, h.skills[1]), 2: Object.assign({}, h.skills[2]) };
    u.passive = h.passive;
    u.maxHp = h.hp; u.hp = h.hp;
    u.atk = h.atk; u.baseAtk = h.atk;
    u.range = h.range; u.atkInterval = h.atkInterval; u.speed = h.speed; u.radius = h.radius;
    u.cdScale = h.key === 'mage' ? 0.9 : 1;
    u.color = h.color;
    u.name = (u.team === 'blue' ? '蓝方' : '红方') + h.name;
    u.owned = {};
    u.shield = 0; u.shieldT = 0; u.burnT = 0;
  }

  /* ---------- 单位：英雄 ---------- */
  const player = make({
    id: 'p1', name: '蓝方战士', team: 'blue', kind: 'hero', heroType: 'warrior', color: HEROES.warrior.color,
    x: HOME.blue.x, z: HOME.blue.z, movable: true, persistent: true, facing: Math.PI,
    hp: 320, atk: 22, range: 5.5, atkInterval: 0.9, speed: 4.6, radius: 0.5,
    skills: HEROES.warrior.skills, passive: HEROES.warrior.passive
  });
  const enemy = make({
    id: 'e1', name: '红方战士', team: 'red', kind: 'hero', heroType: 'warrior', color: HEROES.warrior.color,
    x: HOME.red.x, z: HOME.red.z, movable: false, persistent: true, facing: 0,
    hp: 320, atk: 18, range: 5.0, atkInterval: 1.1, speed: 4.2, radius: 0.5,
    skills: HEROES.warrior.skills, passive: HEROES.warrior.passive
  });
  enemy.atk = 18; enemy.baseAtk = 18; enemy.range = 5.0; enemy.atkInterval = 1.1; enemy.speed = 4.2;
  player.skills = { 1: Object.assign({}, HEROES.warrior.skills[1]), 2: Object.assign({}, HEROES.warrior.skills[2]) };
  enemy.skills = { 1: Object.assign({}, HEROES.warrior.skills[1]), 2: Object.assign({}, HEROES.warrior.skills[2]) };
  const heroes = { p: player, e: enemy };

  /* ---------- 固定建筑：防御塔 + 水晶 ---------- */
  TOWER_POS.forEach(t => make({
    id: t.id, name: (t.team === 'blue' ? '蓝方' : '红方') + '防御塔', team: t.team, kind: 'tower',
    color: t.team === 'blue' ? 0x60a5fa : 0xf87171, x: t.x, z: t.z, facing: t.team === 'blue' ? Math.PI : 0,
    hp: 800, atk: 35, range: 6.5, atkInterval: 1.0, speed: 0, radius: 0.8,
    immovable: true, persistent: true
  }));
  ['blue', 'red'].forEach(team => make({
    id: team === 'blue' ? 'bc' : 'rc', name: (team === 'blue' ? '蓝方' : '红方') + '水晶', team, kind: 'crystal',
    color: team === 'blue' ? 0x60a5fa : 0xf87171, x: CRYSTAL_POS[team].x, z: CRYSTAL_POS[team].z,
    facing: team === 'blue' ? Math.PI : 0, hp: 1500, atk: 0, range: 0, atkInterval: 99, speed: 0, radius: 1.1,
    immovable: true, persistent: true
  }));

  /* ---------- 野区：4 个营地 + 1 个 Boss ---------- */
  CAMPS.forEach(c => make({
    id: c.id, name: '野怪', team: 'neutral', kind: 'monster', color: 0x86efac,
    x: c.x, z: c.z, facing: 0, hp: 60, atk: 8, range: 1.4, atkInterval: 1.1, speed: 2.6, radius: 0.45,
    neutral: true, persistent: true, camp: c.id, respawnTime: 30
  }));
  make({
    id: 'boss', name: 'Boss', team: 'neutral', kind: 'boss', color: 0xf59e0b,
    x: BOSS_POS.x, z: BOSS_POS.z, facing: 0, hp: 1200, atk: 28, range: 2.2, atkInterval: 1.3, speed: 1.8, radius: 0.8,
    neutral: true, persistent: true, camp: 'boss', respawnTime: 60
  });

  const isStructure = u => u.kind === 'tower' || u.kind === 'crystal';
  const isFighter = u => u.kind === 'hero' || u.kind === 'minion';

  function enemiesOf(u) { return units.filter(o => o.alive && o.team !== u.team && o.team !== 'neutral'); }

  /* 普通敌方单位（不含野怪与建筑），给自动索敌用 */
  function nearestEnemy(u, maxDist, opts) {
    const includeStructures = !!(opts && opts.structures);
    let best = null, bd = maxDist;
    for (const o of units) {
      if (!o.alive || o.team === u.team || o.neutral) continue;
      if (isStructure(o) && !includeStructures) continue;
      if (!isStructure(o) && includeStructures && o.kind === 'minion' && false) continue;
      const d = Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) - o.radius;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  /* 小兵索敌：优先小兵 / 英雄，范围内没有才打最近的敌方建筑 */
  function minionTarget(u, aggro) {
    let best = null, bd = aggro;
    for (const o of units) {
      if (!o.alive || o.team === u.team || o.neutral || isStructure(o)) continue;
      const d = Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) - o.radius;
      if (d < bd) { bd = d; best = o; }
    }
    if (best) return best;
    let sb = null; bd = aggro;
    for (const o of units) {
      if (!o.alive || o.team === u.team || o.neutral || !isStructure(o)) continue;
      const d = Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) - o.radius;
      if (d < bd) { bd = d; sb = o; }
    }
    return sb;
  }

  function resetOrder(u) { u.order = { type: 'idle', path: null, pi: 0, targetId: null }; }

  /* ---------- 兵线 ---------- */
  function spawnWave() {
    state.waveCount++;
    state.towersAwake = true;
    const withCannon = state.time >= CANNON_TIME;
    for (const team of ['blue', 'red']) {
      const dir = team === 'blue' ? -1 : 1; /* 前进方向（z 轴）：蓝方往 -z 走 */
      const base = BASE_SPAWNS[team];
      for (let k = -1; k <= 1; k++) {
        const u = make({
          team, kind: 'minion', color: team === 'blue' ? 0x93c5fd : 0xfca5a5,
          x: base.x + k * 0.9, z: base.z,
          hp: 70, atk: 9, range: 1.5, atkInterval: 1.1, speed: 3.2, radius: 0.36,
          facing: team === 'blue' ? Math.PI : 0
        });
        u.order = { type: 'lane', path: null, pi: 0, targetId: null };
      }
      if (withCannon) {
        const c = make({
          team, kind: 'minion', variant: 'cannon', color: team === 'blue' ? 0x38bdf8 : 0xf97316,
          x: base.x, z: base.z - dir * 0.9,
          hp: 160, atk: 18, range: 2.4, atkInterval: 1.3, speed: 3.0, radius: 0.5,
          facing: team === 'blue' ? Math.PI : 0
        });
        c.order = { type: 'lane', path: null, pi: 0, targetId: null };
      }
    }
  }

  function laneGoal(u) {
    const c = u.team === 'blue' ? CRYSTAL_POS.red : CRYSTAL_POS.blue;
    return { x: c.x, z: c.z };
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
  function dealDamage(src, tgt, amount, opts) {
    if (!tgt || !tgt.alive) return;
    if (state.phase === 'ended') return;
    let dmg = amount;
    if (src && src.kind === 'hero') {
      const b = state.buffs[src.team];
      if (b && b.bossT > 0) dmg *= 1.15;
      if (src.heroType === 'archer' && tgt.hp / tgt.maxHp < 0.3) dmg *= 1.2;
    }
    if (tgt.heroType === 'warrior' && tgt.hp / tgt.maxHp < 0.3) dmg *= 0.85;
    let absorbed = 0;
    if (tgt.shield > 0) {
      absorbed = Math.min(tgt.shield, dmg);
      tgt.shield -= absorbed;
      dmg -= absorbed;
    }
    if (dmg > 0) tgt.hp -= dmg;
    if (tgt.neutral && src && !src.neutral) { tgt.aggroId = src.id; tgt.aggroT = 6; }
    if (tgt.kind === 'tower' && src && src.kind === 'hero' && src.team !== tgt.team) {
      tgt.aggroId = src.id; tgt.aggroT = 3; state.towersAwake = true;
    }
    const kind = (opts && opts.kind) || 'hit';
    if (onDamage) onDamage({
      x: tgt.pos.x, z: tgt.pos.z, amount: Math.round(dmg + absorbed), team: tgt.team,
      kind, skill: opts && opts.skill, tgt, src, absorbed: absorbed > 0
    });
    if (tgt.hp <= 0) kill(src, tgt);
  }

  function kill(src, tgt) {
    if (!tgt.alive) return;
    tgt.hp = 0; tgt.alive = false; tgt.deaths++;
    tgt.shield = 0; tgt.burnT = 0;
    resetOrder(tgt);
    if (tgt.mesh) tgt.mesh.visible = false;
    if (tgt.hpBar) tgt.hpBar.visible = false;
    if (tgt.kind === 'hero') tgt.respawnAt = RESPAWN_SECONDS;
    if (tgt.kind === 'monster' || tgt.kind === 'boss') tgt.respawnAt = tgt.respawnTime;

    const ownerTeam = src && (src.team === 'blue' || src.team === 'red') ? src.team : null;
    if (tgt.kind === 'tower' && ownerTeam) state.towerKills[ownerTeam]++;
    if (src) {
      src.kills++;
      if (tgt.kind === 'minion' && src.kind === 'hero') src.cs++;
      if (tgt.kind === 'hero' && src.kind === 'hero') src.heroKills++;
    }
    if (ownerTeam && tgt.team !== ownerTeam) {
      const g = tgt.variant === 'cannon' ? GOLD.cannon : (GOLD[tgt.kind] || 0);
      state.gold[ownerTeam] += g;
      if (src && src.kind === 'hero') src.gold = (src.gold || 0) + g;
    }
    if (tgt.kind === 'boss' && ownerTeam && tgt.team !== ownerTeam) {
      state.buffs[ownerTeam].bossT = 60;
    }
    if (tgt.team === 'blue') state.redKills++;
    else if (tgt.team === 'red') state.blueKills++;

    if (tgt.kind === 'crystal' && state.phase === 'playing') {
      state.phase = 'ended';
      state.winner = tgt.team === 'blue' ? 'red' : 'blue';
      state.endTime = state.time;
      state.fx.push({ type: 'ring', x: tgt.pos.x, z: tgt.pos.z, r: 3.2, ttl: 0.8, max: 0.8, color: 0xfcd34d });
    }
    if (onKill) onKill({ tgt, src });
  }

  function reviveHero(u) {
    u.alive = true; u.hp = u.maxHp; u.respawnAt = 0;
    u.pos.set(u.homeX, 0, u.homeZ);
    u.prev.copy(u.pos);
    u.atkCd = 0; u.facing = u.team === 'blue' ? Math.PI : 0;
    u.shield = 0; u.shieldT = 0; u.burnT = 0;
    u.aiReact = 0; u.hadTarget = true; u.retreating = false;
    resetOrder(u);
  }
  function reviveNeutral(u) {
    u.alive = true; u.hp = u.maxHp; u.respawnAt = 0;
    u.pos.set(u.homeX, 0, u.homeZ); u.prev.copy(u.pos);
    u.atkCd = 0; u.aggroId = null; u.aggroT = 0;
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
  /* 补刀键：朝最近的红方小兵下达攻击（没有则找最近的敌方英雄/野怪） */
  function orderLastHit(list, radius) {
    const src = list.find(u => u.alive) || player;
    const R = radius || 9;
    let best = null, bd = R;
    for (const o of units) {
      if (!o.alive || o.team === src.team || o.neutral) continue;
      if (o.kind !== 'minion') continue;
      const d = Math.hypot(o.pos.x - src.pos.x, o.pos.z - src.pos.z);
      if (d < bd) { bd = d; best = o; }
    }
    if (!best) best = nearestEnemy(src, R);
    if (!best) return null;
    orderAttack(list, best);
    return best;
  }

  /* ---------- 英雄配置 ---------- */
  function setHeroType(team, type) {
    const u = team === 'blue' ? player : enemy;
    applyHeroBase(u, type);
    if (type === 'warrior') {
      if (u === enemy) { u.atk = 18; u.baseAtk = 18; u.range = 5.0; u.atkInterval = 1.1; u.speed = 4.2; }
    }
    u.cd = { 1: 0, 2: 0 };
    resetOrder(u);
    if (onHeroType) onHeroType(u);
    return u;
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
    for (const s of STRUCTURES) if (Math.hypot(x - s.x, z - s.z) < s.r + r) return true;
    return false;
  }
  function dashStep(u, dx, dz, dist) {
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return 0;
    dx /= len; dz /= len;
    u.facing = Math.atan2(dx, dz);
    const step = 0.15;
    let moved = 0;
    while (moved < dist) {
      const nx = u.pos.x + dx * step, nz = u.pos.z + dz * step;
      if (hitsObstacle(nx, nz, u.radius)) break;
      u.pos.x = nx; u.pos.z = nz; moved += step;
    }
    return moved;
  }
  function dirOf(u, dir) {
    let dx = dir ? dir.x : Math.sin(u.facing), dz = dir ? dir.z : Math.cos(u.facing);
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) { dx = Math.sin(u.facing); dz = Math.cos(u.facing); } else { dx /= len; dz /= len; }
    return { x: dx, z: dz };
  }

  function castSkill(u, which, dir) {
    if (!u.alive || u.kind !== 'hero' || u.cd[which] > 0 || state.phase === 'ended') return false;
    const sk = u.skills && u.skills[which];
    if (!sk) return false;
    const setCd = () => { u.cd[which] = sk.cd * (u.cdScale || 1); };

    if (sk.type === 'dash') {
      const d = dirOf(u, dir);
      u.prev.copy(u.pos);
      const sx = u.pos.x, sz = u.pos.z;
      dashStep(u, d.x, d.z, sk.dash);
      for (const o of units) {
        if (!o.alive || o.team === u.team) continue;
        if (o.kind === 'crystal' || o.kind === 'tower') {
          if (Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) <= o.radius + u.radius + 0.4) dealDamage(u, o, sk.dmg, { kind: 'skill', skill: which });
          continue;
        }
        const c = closestOnSegment(o.pos.x, o.pos.z, sx, sz, u.pos.x, u.pos.z);
        if (Math.hypot(o.pos.x - c.x, o.pos.z - c.z) <= sk.radius + o.radius) dealDamage(u, o, sk.dmg, { kind: 'skill', skill: which });
      }
      state.fx.push({ type: 'line', x1: sx, z1: sz, x2: u.pos.x, z2: u.pos.z, ttl: 0.22, max: 0.22, color: 0x7dd3fc });
      setCd(); return true;
    }
    if (sk.type === 'nova') {
      for (const o of units) {
        if (!o.alive || o.team === u.team) continue;
        if (isStructure(o)) {
          if (Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) <= sk.radius + o.radius) dealDamage(u, o, sk.dmg, { kind: 'skill', skill: which });
          continue;
        }
        if (Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) - o.radius <= sk.radius) dealDamage(u, o, sk.dmg, { kind: 'skill', skill: which });
      }
      state.fx.push({ type: 'ring', x: u.pos.x, z: u.pos.z, r: sk.radius, ttl: 0.3, max: 0.3, color: 0x7dd3fc });
      setCd(); return true;
    }
    if (sk.type === 'line') {
      const d = dirOf(u, dir);
      u.facing = Math.atan2(d.x, d.z);
      const sx = u.pos.x, sz = u.pos.z, ex = sx + d.x * sk.len, ez = sz + d.z * sk.len;
      for (const o of units) {
        if (!o.alive || o.team === u.team) continue;
        const c = closestOnSegment(o.pos.x, o.pos.z, sx, sz, ex, ez);
        if (Math.hypot(o.pos.x - c.x, o.pos.z - c.z) <= sk.width + o.radius) dealDamage(u, o, sk.dmg, { kind: 'skill', skill: which });
      }
      state.fx.push({ type: 'line', x1: sx, z1: sz, x2: ex, z2: ez, ttl: 0.25, max: 0.25, color: 0xfbbf24 });
      setCd(); return true;
    }
    if (sk.type === 'backstep') {
      const d = dir ? { x: -dir.x, z: -dir.z } : { x: -Math.sin(u.facing), z: -Math.cos(u.facing) };
      u.prev.copy(u.pos);
      dashStep(u, d.x, d.z, sk.dash);
      state.fx.push({ type: 'line', x1: u.pos.x, z1: u.pos.z, x2: u.pos.x + d.x * 0.01, z2: u.pos.z + d.z * 0.01, ttl: 0.2, max: 0.2, color: 0xfbbf24 });
      setCd(); return true;
    }
    if (sk.type === 'zone') {
      const d = dirOf(u, dir);
      u.facing = Math.atan2(d.x, d.z);
      const tx = u.pos.x + d.x * sk.range, tz = u.pos.z + d.z * sk.range;
      for (const o of units) {
        if (!o.alive || o.team === u.team) continue;
        const dd = Math.hypot(o.pos.x - tx, o.pos.z - tz);
        if (dd - o.radius <= sk.radius) {
          dealDamage(u, o, sk.dmg, { kind: 'skill', skill: which });
          if (o.alive && !isStructure(o)) { o.burnT = sk.burnT; o.burnDps = sk.burnDps; o.burnSrc = u; }
        }
      }
      state.fx.push({ type: 'ring', x: tx, z: tz, r: sk.radius, ttl: 0.45, max: 0.45, color: 0xc084fc });
      setCd(); return true;
    }
    if (sk.type === 'shield') {
      u.shield = sk.shield; u.shieldT = sk.duration;
      state.fx.push({ type: 'ring', x: u.pos.x, z: u.pos.z, r: 0.9, ttl: 0.4, max: 0.4, color: 0xc084fc });
      setCd(); return true;
    }
    return false;
  }

  /* 智能施法：朝最近的敌方单位放；没有目标就朝当前面向 */
  function smartDir(u) {
    let best = null, bd = 12;
    for (const o of units) {
      if (!o.alive || o.team === u.team || o.neutral) continue;
      const d = Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) - o.radius;
      if (d < bd) { bd = d; best = o; }
    }
    if (best) {
      const dx = best.pos.x - u.pos.x, dz = best.pos.z - u.pos.z;
      const l = Math.hypot(dx, dz) || 1;
      return { x: dx / l, z: dz / l };
    }
    return { x: Math.sin(u.facing), z: Math.cos(u.facing) };
  }
  function smartCast(u, which) { return castSkill(u, which, smartDir(u)); }

  /* ---------- 装备 ---------- */
  function buyItem(team, id) {
    const item = ITEMS[id];
    const u = team === 'blue' ? player : enemy;
    if (!item || !u || !u.alive) return false;
    if (u.owned && u.owned[id]) return false;
    if (state.gold[team] < item.cost) return false;
    state.gold[team] -= item.cost;
    u.owned[id] = true;
    if (id === 'sword') u.atk += 15;
    else if (id === 'charm') u.cdScale = (u.cdScale || 1) * 0.8;
    else if (id === 'boots') u.speed *= 1.1;
    return true;
  }
  function aiShop() {
    if (!enemy.alive) return;
    for (const id of ['sword', 'charm', 'boots']) {
      if (!enemy.owned[id] && state.gold.red >= ITEMS[id].cost) buyItem('red', id);
    }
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
      if (d <= u.range + (isStructure(t) ? 0.1 : 0)) {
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
  function tickMinionAI(u, dt) {
    const tgt = minionTarget(u, 3.2);
    if (tgt) {
      const dx = tgt.pos.x - u.pos.x, dz = tgt.pos.z - u.pos.z;
      const d = Math.hypot(dx, dz) - tgt.radius;
      u.facing = Math.atan2(dx, dz);
      if (d <= u.range) {
        if (u.atkCd <= 0) { dealDamage(u, tgt, u.atk); u.atkCd = u.atkInterval; }
      } else stepToward(u, tgt.pos.x, tgt.pos.z, dt);
      return;
    }
    if (!u.order.path || u.order.pi >= u.order.path.length) ensureLanePath(u);
    followPath(u, dt);
  }

  function tickAIHero(u, dt) {
    const D = DIFFICULTIES[state.difficulty] || DIFFICULTIES.normal;
    /* 残血回城（普通 / 困难） */
    if (D.recall) {
      if (!u.retreating && u.hp < u.maxHp * 0.28) {
        const near = nearestEnemy(u, 6);
        if (!near) u.retreating = true;
      }
    } else u.retreating = false;
    if (u.retreating) {
      const home = HOME[u.team];
      const d = Math.hypot(u.pos.x - home.x, u.pos.z - home.z);
      if (d > 0.45) {
        if (u.order.path) resetOrder(u);
        stepToward(u, home.x, home.z, dt);
      } else {
        u.hp = Math.min(u.maxHp, u.hp + 30 * dt);
        if (u.hp >= u.maxHp * 0.7) u.retreating = false;
      }
      return;
    }

    let tgt = nearestEnemy(u, D.aggro);
    let targetStructure = false;
    if (!tgt) {
      let sb = null, bd = 6.0;
      for (const o of units) {
        if (!o.alive || o.team === u.team || o.neutral || !isStructure(o)) continue;
        const d = Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) - o.radius;
        if (d < bd) { bd = d; sb = o; }
      }
      tgt = sb; targetStructure = !!sb;
    }
    if (!tgt) {
      u.hadTarget = false;
      if (!u.order.path || u.order.pi >= u.order.path.length) ensureLanePath(u);
      followPath(u, dt);
      aiShop();
      return;
    }
    if (!u.hadTarget) { u.hadTarget = true; u.aiReact = D.react; }
    if (u.aiReact > 0) { u.aiReact -= dt; return; }

    const dx = tgt.pos.x - u.pos.x, dz = tgt.pos.z - u.pos.z;
    const d = Math.hypot(dx, dz) - tgt.radius;
    u.facing = Math.atan2(dx, dz);
    if (d <= u.range + (isStructure(tgt) ? 0.1 : 0)) {
      if (u.atkCd <= 0) { dealDamage(u, tgt, u.atk); u.atkCd = u.atkInterval; }
    } else {
      stepToward(u, tgt.pos.x, tgt.pos.z, dt);
    }

    /* 技能：按英雄类型释放；简单难度按 skillRate 抽取（每 0.6s 判定一次） */
    let allow = true;
    if (D.skillRate < 1) {
      u.skillThinkT -= dt;
      if (u.skillThinkT > 0) allow = false;
      else { u.skillThinkT = 0.6; allow = Math.random() <= D.skillRate; }
    }
    if (allow && !targetStructure) {
      const un = nearestEnemy(u, 12);
      const ux = un ? un.pos.x - u.pos.x : dx, uz = un ? un.pos.z - u.pos.z : dz;
      const ul = Math.hypot(ux, uz) || 1;
      const ndir = un ? Math.hypot(ux, uz) - un.radius : d;
      if (u.heroType === 'archer') {
        if (u.cd[1] <= 0 && un && ndir <= 6.5) castSkill(u, 1, { x: ux / ul, z: uz / ul });
        if (u.cd[2] <= 0 && ndir <= 1.9) castSkill(u, 2);
      } else if (u.heroType === 'mage') {
        if (u.cd[1] <= 0 && un && ndir <= 6) castSkill(u, 1, { x: ux / ul, z: uz / ul });
        if (u.cd[2] <= 0 && (u.hp < u.maxHp * 0.6 || ndir <= 2.2)) castSkill(u, 2);
      } else {
        if (u.cd[2] <= 0 && nearestEnemy(u, u.skills[2].radius)) castSkill(u, 2);
        if (D.smart && u.cd[1] <= 0 && un && ndir > 2.0 && ndir < 5.5) castSkill(u, 1, { x: ux / ul, z: uz / ul });
      }
    }
    aiShop();
  }

  function tickMonster(u, dt) {
    const homeD = Math.hypot(u.pos.x - u.homeX, u.pos.z - u.homeZ);
    if (u.aggroT > 0) u.aggroT -= dt;
    let tgt = null;
    if (u.aggroId && u.aggroT > 0) {
      const t = units.find(o => o.id === u.aggroId);
      if (t && t.alive && !t.neutral) tgt = t;
    }
    if (!tgt) {
      let bd = u.kind === 'boss' ? 2.8 : 2.3;
      for (const o of units) {
        if (!o.alive || o.neutral || o.team === u.team || isStructure(o)) continue;
        const d = Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) - o.radius;
        if (d < bd) { bd = d; tgt = o; }
      }
      if (tgt) { u.aggroId = tgt.id; u.aggroT = 5; }
    }
    if (homeD > 5.5) {
      u.aggroId = null; u.aggroT = 0;
      u.hp = Math.min(u.maxHp, u.hp + 25 * dt);
      stepToward(u, u.homeX, u.homeZ, dt);
      return;
    }
    if (tgt) {
      const dx = tgt.pos.x - u.pos.x, dz = tgt.pos.z - u.pos.z;
      const d = Math.hypot(dx, dz) - tgt.radius;
      u.facing = Math.atan2(dx, dz);
      if (d <= u.range) {
        if (u.atkCd <= 0) { dealDamage(u, tgt, u.atk); u.atkCd = u.atkInterval; }
      } else stepToward(u, tgt.pos.x, tgt.pos.z, dt);
      return;
    }
    if (homeD > 0.2) stepToward(u, u.homeX, u.homeZ, dt);
  }

  /* ---------- 防御塔 ---------- */
  function towerTarget(t) {
    const range = t.range;
    if (t.aggroT > 0 && t.aggroId) {
      const h = units.find(o => o.id === t.aggroId);
      if (h && h.alive && Math.hypot(h.pos.x - t.pos.x, h.pos.z - t.pos.z) - h.radius <= range) return h;
    }
    let best = null, bd = range;
    for (const o of units) {
      if (!o.alive || o.team === t.team || o.team === 'neutral' || isStructure(o)) continue;
      if (o.kind !== 'minion') continue;
      const d = Math.hypot(o.pos.x - t.pos.x, o.pos.z - t.pos.z) - o.radius;
      if (d < bd) { bd = d; best = o; }
    }
    if (best) return best;
    bd = range;
    for (const o of units) {
      if (!o.alive || o.team === t.team || o.team === 'neutral' || o.kind !== 'hero') continue;
      const d = Math.hypot(o.pos.x - t.pos.x, o.pos.z - t.pos.z) - o.radius;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  function tickTowers(dt) {
    if (!state.towersAwake) return;
    for (const t of units) {
      if (t.kind !== 'tower' || !t.alive) continue;
      if (t.aggroT > 0) t.aggroT -= dt;
      const tgt = towerTarget(t);
      if (!tgt) continue;
      t.facing = Math.atan2(tgt.pos.x - t.pos.x, tgt.pos.z - t.pos.z);
      if (t.atkCd <= 0) {
        dealDamage(t, tgt, t.atk, { kind: 'tower' });
        t.atkCd = t.atkInterval;
        state.fx.push({ type: 'line', x1: t.pos.x, z1: t.pos.z, x2: tgt.pos.x, z2: tgt.pos.z, ttl: 0.12, max: 0.12, color: t.team === 'blue' ? 0x60a5fa : 0xf87171 });
      }
    }
  }

  /* ---------- 碰撞：单位互挤 + 障碍/边界推出 ---------- */
  function separate() {
    for (let i = 0; i < units.length; i++) {
      const a = units[i]; if (!a.alive) continue;
      for (let j = i + 1; j < units.length; j++) {
        const b = units[j]; if (!b.alive) continue;
        if (a.immovable && b.immovable) continue;
        let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        let d = Math.hypot(dx, dz);
        const min = a.radius + b.radius;
        if (d < min) {
          let nx, nz, dd = d;
          if (d < 1e-4) { nx = 1; nz = 0; dd = 0; } else { nx = dx / d; nz = dz / d; }
          const push = (min - dd);
          if (a.immovable) { b.pos.x += nx * push; b.pos.z += nz * push; }
          else if (b.immovable) { a.pos.x -= nx * push; a.pos.z -= nz * push; }
          else {
            a.pos.x -= nx * push * 0.5; a.pos.z -= nz * push * 0.5;
            b.pos.x += nx * push * 0.5; b.pos.z += nz * push * 0.5;
          }
        }
      }
    }
  }
  function pushOutCircle(u, ox, oz, orad) {
    let dx = u.pos.x - ox, dz = u.pos.z - oz;
    let d = Math.hypot(dx, dz);
    const min = orad + u.radius;
    if (d < min) {
      if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
      u.pos.x = ox + dx / d * min;
      u.pos.z = oz + dz / d * min;
    }
  }
  function resolveWorld() {
    for (const u of units) {
      if (!u.alive || u.immovable) continue;
      for (const o of obstacles) pushOutCircle(u, o.x, o.z, o.r);
      for (const s of STRUCTURES) pushOutCircle(u, s.x, s.z, s.r);
      const r = Math.hypot(u.pos.x, u.pos.z), lim = ARENA_RADIUS - u.radius;
      if (r > lim) { u.pos.x *= lim / r; u.pos.z *= lim / r; }
    }
  }

  /* ---------- 重置整局（测试 / 重开用） ---------- */
  function resetAll(opts) {
    const keepHeroes = !!(opts && opts.keepHeroes);
    for (let i = units.length - 1; i >= 0; i--) {
      const u = units[i];
      if (u.persistent) continue;
      if (u.mesh && u.mesh.parent) u.mesh.parent.remove(u.mesh);
      if (u.hpBar && u.hpBar.parent) u.hpBar.parent.remove(u.hpBar);
      units.splice(i, 1);
    }
    if (!keepHeroes) {
      applyHeroBase(player, 'warrior');
      applyHeroBase(enemy, 'warrior');
      /* 红方默认英雄保留最初的 18 攻 / 5.0 射程手感 */
      enemy.atk = 18; enemy.baseAtk = 18; enemy.range = 5.0; enemy.atkInterval = 1.1; enemy.speed = 4.2;
      player.name = '蓝方英雄'; enemy.name = '红方英雄';
    }
    const heroTypes = { p: player.heroType, e: enemy.heroType };
    applyHeroBase(player, heroTypes.p);
    applyHeroBase(enemy, heroTypes.e);
    if (enemy.heroType === 'warrior') { enemy.atk = 18; enemy.baseAtk = 18; enemy.range = 5.0; enemy.atkInterval = 1.1; enemy.speed = 4.2; enemy.name = '红方英雄'; }
    player.name = '蓝方英雄';

    for (const u of units) {
      u.alive = true; u.hp = u.maxHp; u.respawnAt = 0; u.atkCd = 0;
      u.pos.set(u.homeX, 0, u.homeZ); u.prev.copy(u.pos);
      u.facing = u.team === 'blue' ? Math.PI : (u.team === 'red' ? 0 : u.facing);
      u.kills = 0; u.deaths = 0; u.cs = 0; u.heroKills = 0;
      u.cd = { 1: 0, 2: 0 };
      u.shield = 0; u.shieldT = 0; u.burnT = 0; u.burnSrc = null;
      u.flashT = 0; u.kickT = 0; u.ghostFrac = 1;
      u.aggroId = null; u.aggroT = 0; u.remoteStick = null;
      u.aiReact = 0; u.hadTarget = true; u.retreating = false; u.skillThinkT = 0;
      u.owned = {};
      resetOrder(u);
      if (u.mesh) u.mesh.visible = true;
      if (u.hpBar) u.hpBar.visible = false;
      if (u.barFill) u.barFill.scale.x = 1;
      if (u.barGhost) u.barGhost.scale.x = 1;
    }
    state.time = 0; state.waveT = 0; state.blueKills = 0; state.redKills = 0; state.waveCount = 0;
    state.phase = 'playing'; state.winner = null; state.endTime = 0;
    state.towersAwake = false;
    state.gold = { blue: 0, red: 0 };
    state.buffs = { blue: { bossT: 0 }, red: { bossT: 0 } };
    state.towerKills = { blue: 0, red: 0 };
    state.fx = [];
  }

  /* ---------- 主循环 tick ---------- */
  function tick(dt) {
    if (state.phase === 'ended') return;
    state.time += dt;
    if (state.autoSpawn) {
      state.waveT += dt;
      if (state.waveT >= state.waveInterval) { state.waveT = 0; spawnWave(); }
      if (!state.towersAwake && state.time > 1) state.towersAwake = true;
    }
    for (const team of ['blue', 'red']) {
      const b = state.buffs[team];
      if (b.bossT > 0) b.bossT = Math.max(0, b.bossT - dt);
    }
    for (let i = state.fx.length - 1; i >= 0; i--) {
      state.fx[i].ttl -= dt;
      if (state.fx[i].ttl <= 0) state.fx.splice(i, 1);
    }
    if (state.time >= CANNON_TIME) state._cannons = true;

    for (const u of units) {
      if (!u.alive) {
        if (u.kind === 'hero') {
          u.respawnAt -= dt;
          if (u.respawnAt <= 0) reviveHero(u);
        } else if (u.kind === 'monster' || u.kind === 'boss') {
          u.respawnAt -= dt;
          if (u.respawnAt <= 0) reviveNeutral(u);
        }
        continue;
      }
      u.prev.copy(u.pos);
      if (u.atkCd > 0) u.atkCd = Math.max(0, u.atkCd - dt);
      if (u.shieldT > 0) { u.shieldT -= dt; if (u.shieldT <= 0) u.shield = 0; }
      if (u.burnT > 0) {
        u.burnT -= dt;
        dealDamage(u.burnSrc, u, u.burnDps * dt, { kind: 'burn' });
        if (!u.alive) continue;
      }
      if (u.kind === 'hero') {
        u.cd[1] = Math.max(0, u.cd[1] - dt);
        u.cd[2] = Math.max(0, u.cd[2] - dt);
      }
      if (isStructure(u)) continue;

      if (u.neutral) { tickMonster(u, dt); continue; }

      /* 远端玩家（联机）传来的摇杆方向 */
      if (u.kind === 'hero' && u.remoteStick) {
        const rs = u.remoteStick;
        const mag = Math.hypot(rs.x, rs.z);
        if (mag > 0.05) {
          const nx = u.pos.x + rs.x * u.speed * dt, nz = u.pos.z + rs.z * u.speed * dt;
          if (!hitsObstacle(nx, nz, u.radius)) { u.pos.x = nx; u.pos.z = nz; }
          else if (!hitsObstacle(nx, u.pos.z, u.radius)) u.pos.x = nx;
          else if (!hitsObstacle(u.pos.x, nz, u.radius)) u.pos.z = nz;
          u.facing = Math.atan2(rs.x, rs.z);
          if (u.order.type !== 'idle') resetOrder(u);
        }
      }

      if (u.team === 'blue' && (u.order.type === 'move' || u.order.type === 'attack')) {
        if (tickOrdered(u, dt)) continue;
        if (u.kind === 'minion') tickMinionAI(u, dt); else tickHeroAuto(u);
      } else if (u.team === 'red' && u.kind === 'hero') {
        tickAIHero(u, dt);
      } else if (u.kind === 'minion') {
        tickMinionAI(u, dt);
      } else {
        tickHeroAuto(u);
      }
    }
    tickTowers(dt);
    separate();
    resolveWorld();
  }

  function applyIntent(actor, msg) {
    if (!actor || !actor.alive || state.phase === 'ended') return false;
    if (!msg) return false;
    if (msg.t === 'move') {
      const path = nav.findPath(actor.pos.x, actor.pos.z, msg.x, msg.z);
      if (!path.length) return false;
      actor.order = { type: 'move', path, pi: 0, targetId: null };
      return true;
    }
    if (msg.t === 'attack') {
      const t = units.find(x => x.id === msg.target);
      if (!t || !t.alive) return false;
      actor.order = { type: 'attack', path: null, pi: 0, targetId: t.id };
      return true;
    }
    if (msg.t === 'cast') return castSkill(actor, msg.which, msg.dir);
    if (msg.t === 'stick') { actor.remoteStick = { x: msg.dx || 0, z: msg.dz || 0 }; return true; }
    return false;
  }

  /* 回放 / 联机访客：按描述补建缺失的单位（小兵等），已存在则直接返回 */
  function ensureUnit(desc) {
    let u = units.find(x => x.id === desc.id);
    if (u) return u;
    const kind = desc.k || desc.kind || 'minion';
    const team = desc.t || desc.team || 'blue';
    const base = {
      id: desc.id, kind, team, persistent: false,
      x: desc.x || 0, z: desc.z || 0, facing: 0,
      hp: kind === 'minion' ? (desc.v === 'cannon' ? 160 : 70) : 100,
      atk: kind === 'minion' ? 9 : 10, range: 1.5, atkInterval: 1.1, speed: 3.2, radius: kind === 'minion' ? (desc.v === 'cannon' ? 0.5 : 0.36) : 0.45,
      variant: desc.v || null, color: team === 'blue' ? 0x93c5fd : 0xfca5a5, heroType: desc.ht || null,
      movable: true
    };
    if (kind === 'minion') base.variant = desc.v || null;
    u = make(base);
    u.order = { type: 'idle', path: null, pi: 0, targetId: null };
    if (kind === 'minion') { u.order.type = 'lane'; }
    return u;
  }

  function getResult() {
    return {
      phase: state.phase, winner: state.winner, time: state.time,
      blueKills: state.blueKills, redKills: state.redKills,
      gold: { blue: state.gold.blue, red: state.gold.red },
      towers: { blue: state.towerKills.blue, red: state.towerKills.red },
      player: { kills: player.kills, deaths: player.deaths, cs: player.cs, heroKills: player.heroKills, hero: player.heroType },
      enemy: { kills: enemy.kills, deaths: enemy.deaths, cs: enemy.cs, heroKills: enemy.heroKills, hero: enemy.heroType }
    };
  }
  function setDifficulty(key) {
    if (DIFFICULTIES[key]) state.difficulty = key;
    return state.difficulty;
  }
  function restart(opts) { resetAll(Object.assign({ keepHeroes: true }, opts || {})); }

  return {
    state, units, heroes, player, enemy, homes: HOME,
    tick, spawnWave, orderMove, orderAttack, orderLastHit, castSkill, smartCast, smartDir,
    dealDamage, reviveHero, resetAll, restart, hitsObstacle, closestOnSegment,
    buyItem, setDifficulty, setHeroType, applyIntent, ensureUnit, getResult
  };
}
