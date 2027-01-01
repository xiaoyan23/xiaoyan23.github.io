/* 单位：低模造型 + 逻辑状态。逻辑只看 pos/prev/facing/hp，渲染帧按 alpha 插值摆放。 */
import * as THREE from 'three';

export const ARENA_RADIUS = 11;   /* 圆形场地半径 */

/* 低模单位：六棱柱身体 + 二十面体头 + 朝向小三角（+Z 为正面） */
export function createUnitMesh(color, scale) {
  const g = new THREE.Group();
  const matBody = new THREE.MeshLambertMaterial({ color, flatShading: true });
  const matHead = new THREE.MeshLambertMaterial({ color: 0xe2e8f0, flatShading: true });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 1.0, 6), matBody);
  body.position.y = 0.72;
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), matHead);
  head.position.y = 1.46;
  head.castShadow = true;
  g.add(head);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 4), matBody);
  nose.rotation.x = Math.PI / 2;   /* 圆锥默认朝 +Y，转成朝 +Z */
  nose.position.set(0, 0.78, 0.5);
  g.add(nose);

  if (scale && scale !== 1) g.scale.setScalar(scale);
  return g;
}

const DEFAULTS = {
  hp: 100, atk: 10, range: 1.5, atkInterval: 1, speed: 3, radius: 0.45, facing: 0
};

export function createUnit(o) {
  const cfg = Object.assign({}, DEFAULTS, o);
  const mesh = createUnitMesh(cfg.color, cfg.kind === 'minion' ? 0.72 : 1);
  const u = {
    id: cfg.id, name: cfg.name || cfg.id, team: cfg.team, kind: cfg.kind || 'minion',
    color: cfg.color, movable: !!cfg.movable, mesh, hpBar: null, barFill: null,
    pos: new THREE.Vector3(cfg.x, 0, cfg.z),
    prev: new THREE.Vector3(cfg.x, 0, cfg.z),
    homeX: cfg.x, homeZ: cfg.z,
    facing: cfg.facing,
    hp: cfg.hp, maxHp: cfg.hp, atk: cfg.atk, range: cfg.range,
    atkInterval: cfg.atkInterval, atkCd: 0, speed: cfg.speed, radius: cfg.radius,
    alive: true, respawnAt: 0,
    order: { type: 'idle', path: null, pi: 0, targetId: null },
    cd: { 1: 0, 2: 0 },
    kills: 0, deaths: 0, cs: 0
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
