/* 单位：低模造型 + 逻辑状态。逻辑只看 pos/prev/facing/hp，渲染帧按 alpha 插值摆放。
   style：minion / cannon / hero(战士) / archer / mage / tower / crystal / monster / boss */
import * as THREE from 'three';

export const ARENA_RADIUS = 11;   /* 圆形场地半径 */

function lam(color) { return new THREE.MeshLambertMaterial({ color, flatShading: true }); }

/* 低模单位：六棱柱身体 + 二十面体头 + 朝向小三角（+Z 为正面） */
export function createUnitMesh(color, scale, style) {
  const st = style || 'hero';
  const g = new THREE.Group();
  const mats = [];
  const mkMat = c => { const m = lam(c); mats.push(m); return m; };
  const add = (geo, material, x, y, z) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x || 0, y || 0, z || 0);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };

  if (st === 'tower') {
    const body = mkMat(color);
    add(new THREE.CylinderGeometry(0.42, 0.72, 2.1, 6), body, 0, 1.05, 0);
    add(new THREE.CylinderGeometry(0.78, 0.82, 0.28, 6), mkMat(0x475569), 0, 0.14, 0);
    const top = add(new THREE.OctahedronGeometry(0.38, 0), mkMat(color), 0, 2.42, 0);
    top.scale.y = 1.25;
  } else if (st === 'crystal') {
    add(new THREE.CylinderGeometry(0.62, 0.82, 0.42, 8), mkMat(0x334155), 0, 0.21, 0);
    const gem = add(new THREE.OctahedronGeometry(0.55, 0), mkMat(color), 0, 1.42, 0);
    gem.scale.y = 1.55;
    add(new THREE.OctahedronGeometry(0.28, 0), mkMat(0xe2e8f0), 0, 1.42, 0).scale.y = 1.4;
  } else if (st === 'monster' || st === 'boss') {
    const boss = st === 'boss';
    const bodyC = boss ? 0xf59e0b : 0x86efac;
    add(new THREE.IcosahedronGeometry(boss ? 0.62 : 0.4, 0), mkMat(bodyC), 0, boss ? 0.86 : 0.52, 0).scale.set(1.2, 0.85, 1.35);
    add(new THREE.ConeGeometry(boss ? 0.26 : 0.17, boss ? 0.5 : 0.34, 4), mkMat(bodyC), 0, boss ? 1.32 : 0.95, 0.34);
    add(new THREE.ConeGeometry(0.12, 0.3, 4), mkMat(bodyC), -0.24, boss ? 1.55 : 1.12, 0.05);
    add(new THREE.ConeGeometry(0.12, 0.3, 4), mkMat(bodyC), 0.24, boss ? 1.55 : 1.12, 0.05);
    add(new THREE.BoxGeometry(boss ? 0.9 : 0.5, 0.08, 0.5), mkMat(0x334155), 0, 0.06, 0);
  } else if (st === 'cannon') {
    const body = mkMat(color);
    add(new THREE.BoxGeometry(0.72, 0.62, 0.86), body, 0, 0.46, 0);
    add(new THREE.BoxGeometry(0.3, 0.26, 0.86), mkMat(0x475569), 0, 0.62, 0.52);
    add(new THREE.CylinderGeometry(0.13, 0.13, 0.44, 6), mkMat(0x1e293b), -0.38, 0.2, -0.3).rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.13, 0.13, 0.44, 6), mkMat(0x1e293b), 0.38, 0.2, -0.3).rotation.z = Math.PI / 2;
    add(new THREE.IcosahedronGeometry(0.17, 0), mkMat(0xe2e8f0), 0, 0.92, 0);
  } else if (st === 'archer') {
    const body = mkMat(color);
    add(new THREE.CylinderGeometry(0.23, 0.38, 1.0, 6), body, 0, 0.72, 0);
    add(new THREE.IcosahedronGeometry(0.27, 0), mkMat(0xe2e8f0), 0, 1.42, 0);
    add(new THREE.ConeGeometry(0.15, 0.46, 4), body, 0, 0.76, 0.48).rotation.x = Math.PI / 2;
    const bow = add(new THREE.TorusGeometry(0.34, 0.045, 5, 10, Math.PI * 1.15), mkMat(0xfde68a), 0, 0.95, 0.34);
    bow.rotation.y = Math.PI / 2;
  } else if (st === 'mage') {
    const body = mkMat(color);
    add(new THREE.ConeGeometry(0.46, 1.15, 6), body, 0, 0.62, 0);
    add(new THREE.IcosahedronGeometry(0.26, 0), mkMat(0xe2e8f0), 0, 1.36, 0);
    add(new THREE.ConeGeometry(0.3, 0.58, 6), mkMat(color), 0, 1.78, 0);
    add(new THREE.OctahedronGeometry(0.12, 0), mkMat(0xfef3c7), 0, 1.05, 0.5);
  } else {
    /* 近战战士 / 小兵：默认六棱柱 + 二十面体头 + 朝向小三角 */
    const body = mkMat(color);
    add(new THREE.CylinderGeometry(0.3, 0.5, 1.0, 6), body, 0, 0.72, 0);
    add(new THREE.IcosahedronGeometry(0.3, 0), mkMat(0xe2e8f0), 0, 1.46, 0);
    const nose = add(new THREE.ConeGeometry(0.16, 0.42, 4), body, 0, 0.78, 0.5);
    nose.rotation.x = Math.PI / 2;
  }

  if (scale && scale !== 1) g.scale.setScalar(scale);
  g.userData.mats = mats;
  g.userData.style = st;
  return g;
}

const DEFAULTS = {
  hp: 100, atk: 10, range: 1.5, atkInterval: 1, speed: 3, radius: 0.45, facing: 0
};

function styleOf(cfg) {
  if (cfg.style) return cfg.style;
  if (cfg.kind === 'hero') return cfg.heroType || 'hero';
  if (cfg.kind === 'minion') return cfg.variant === 'cannon' ? 'cannon' : 'minion';
  if (cfg.kind === 'tower' || cfg.kind === 'crystal' || cfg.kind === 'monster' || cfg.kind === 'boss') return cfg.kind;
  return 'minion';
}
function scaleOf(style) {
  if (style === 'minion') return 0.72;
  if (style === 'cannon') return 0.95;
  if (style === 'monster') return 0.9;
  if (style === 'boss') return 1.45;
  if (style === 'archer' || style === 'mage') return 0.97;
  return 1;
}

export function createUnit(o) {
  const cfg = Object.assign({}, DEFAULTS, o);
  const style = styleOf(cfg);
  const mesh = createUnitMesh(cfg.color, scaleOf(style), style);
  const u = {
    id: cfg.id, name: cfg.name || cfg.id, team: cfg.team, kind: cfg.kind || 'minion',
    color: cfg.color, movable: !!cfg.movable, mesh, hpBar: null, barFill: null, barGhost: null,
    pos: new THREE.Vector3(cfg.x, 0, cfg.z),
    prev: new THREE.Vector3(cfg.x, 0, cfg.z),
    homeX: cfg.x, homeZ: cfg.z,
    facing: cfg.facing,
    hp: cfg.hp, maxHp: cfg.hp, atk: cfg.atk, range: cfg.range, baseAtk: cfg.atk,
    atkInterval: cfg.atkInterval, atkCd: 0, speed: cfg.speed, radius: cfg.radius,
    alive: true, respawnAt: 0,
    order: { type: 'idle', path: null, pi: 0, targetId: null },
    cd: { 1: 0, 2: 0 }, cdScale: 1,
    kills: 0, deaths: 0, cs: 0, heroKills: 0,
    heroType: cfg.heroType || null, variant: cfg.variant || null,
    skills: cfg.skills || null, passive: cfg.passive || null,
    shield: 0, shieldT: 0, burnT: 0, burnDps: 0, burnSrc: null,
    immovable: !!cfg.immovable, persistent: !!cfg.persistent,
    neutral: !!cfg.neutral, camp: cfg.camp || null,
    respawnTime: cfg.respawnTime || 30, aggroId: null, aggroT: 0,
    aiReact: 0, hadTarget: true, retreating: false, skillThinkT: 0,
    remoteStick: null,
    flashT: 0, kickT: 0, kickX: 0, kickZ: 0, ghostFrac: 1,
    owned: {}
  };
  mesh.userData.unit = u;
  mesh.position.copy(u.pos);
  mesh.rotation.y = u.facing;
  return u;
}

/* 渲染帧：按 alpha 在 prev 与 pos 之间插值摆放；死了隐藏 */
export function renderUnit(u, alpha) {
  u.mesh.visible = u.alive;
  if (!u.alive) return;
  u.mesh.position.lerpVectors(u.prev, u.pos, alpha);
  u.mesh.position.y = 0;
  u.mesh.rotation.y = u.facing;
}
