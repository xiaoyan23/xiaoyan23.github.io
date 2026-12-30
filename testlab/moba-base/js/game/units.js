/* 单位：低模造型 + 逻辑状态（逻辑只看 pos/prev/target，渲染只做插值摆放）。 */
import * as THREE from 'three';

export const ARENA_RADIUS = 11;   /* 圆形场地半径 */
export const UNIT_SPEED = 4.2;    /* 单位/秒 */
export const UNIT_RADIUS = 0.55;  /* 占地半径（以后做碰撞用） */

const _dir = new THREE.Vector3();

/* 低模单位：六棱柱身体 + 二十面体头 + 朝向小三角（指向 +Z 为正面） */
export function createUnitMesh(color) {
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

  return g;
}

export function createUnit({ id, name, color, x, z, movable, facing }) {
  const mesh = createUnitMesh(color);
  mesh.userData.unit = null;
  const u = {
    id, name, movable: !!movable,
    mesh,
    pos: new THREE.Vector3(x, 0, z),
    prev: new THREE.Vector3(x, 0, z),
    target: null,                 /* 点地面移动的目标点 */
    facing: facing || 0,          /* 朝向角：atan2(dir.x, dir.z) */
    speed: UNIT_SPEED
  };
  mesh.userData.unit = u;
  mesh.position.copy(u.pos);
  mesh.rotation.y = u.facing;
  return u;
}

/* 逻辑 tick：优先用摇杆方向 moveDir（可为 null），否则朝 target 走 */
export function tickUnit(u, dt, moveDir) {
  u.prev.copy(u.pos);

  if (moveDir && moveDir.lengthSq() > 0.0004) {
    u.pos.addScaledVector(moveDir, u.speed * dt);
    u.target = null;
    if (moveDir.lengthSq() > 0.0004) u.facing = Math.atan2(moveDir.x, moveDir.z);
  } else if (u.target) {
    _dir.set(u.target.x - u.pos.x, 0, u.target.z - u.pos.z);
    const dist = _dir.length();
    const step = u.speed * dt;
    if (dist <= step) {
      u.pos.x = u.target.x; u.pos.z = u.target.z;
      u.target = null;
    } else {
      _dir.multiplyScalar(1 / dist);
      u.pos.addScaledVector(_dir, step);
      u.facing = Math.atan2(_dir.x, _dir.z);
    }
  }

  /* 锁在圆形场地内 */
  const r = Math.hypot(u.pos.x, u.pos.z);
  if (r > ARENA_RADIUS - UNIT_RADIUS) {
    const k = (ARENA_RADIUS - UNIT_RADIUS) / r;
    u.pos.x *= k; u.pos.z *= k;
    u.target = null;
  }
}

/* 渲染帧：按 alpha 在 prev 与 pos 之间插值摆放，逻辑 30Hz 也不会一顿一顿 */
export function renderUnit(u, alpha) {
  u.mesh.position.lerpVectors(u.prev, u.pos, alpha);
  u.mesh.position.y = 0;
  u.mesh.rotation.y = u.facing;
}
