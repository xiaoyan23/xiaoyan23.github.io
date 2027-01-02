/* MOBA 斜俯视固定相机 + 屏幕↔地面换算 + 相机操控（跟随 / 平移 / 缩放 / 自由镜头）。
   视角锁定不旋转：俯角 pitch 固定，只动观察点与距离。 */
import * as THREE from 'three';

export const CAMERA_PRESET = {
  fov: 36,
  pitchDeg: 52,
  distance: 26,
  minDistance: 15,
  maxDistance: 38,
  panLimit: 6,       /* 键盘平移最大偏移 */
  mapHalf: 10.5      /* 相机观察点活动半径 */
};

export function createMobaCamera(aspect) {
  const cam = new THREE.PerspectiveCamera(CAMERA_PRESET.fov, aspect, 0.1, 200);
  cam.rig = {
    base: new THREE.Vector3(0, 0, 0),   /* 跟随点（一般跟英雄） */
    offset: new THREE.Vector3(0, 0, 0), /* 手动平移偏移 */
    cur: new THREE.Vector3(0, 0, 0),    /* 最终观察点 */
    distance: CAMERA_PRESET.distance,
    pitch: THREE.MathUtils.degToRad(CAMERA_PRESET.pitchDeg),
    mode: 'follow'                      /* follow：平滑跟随英雄；free：自由镜头（小地图/手动） */
  };
  applyRig(cam);
  return cam;
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function applyRig(cam) {
  const r = cam.rig, h = CAMERA_PRESET.mapHalf;
  r.cur.x = clamp(r.base.x + r.offset.x, -h, h);
  r.cur.z = clamp(r.base.z + r.offset.z, -h, h);
  cam.position.set(r.cur.x, Math.sin(r.pitch) * r.distance, r.cur.z + Math.cos(r.pitch) * r.distance);
  cam.lookAt(r.cur.x, 0, r.cur.z);
  cam.updateMatrixWorld();
}

export function zoomBy(cam, factor) {
  const r = cam.rig;
  r.distance = clamp(r.distance * factor, CAMERA_PRESET.minDistance, CAMERA_PRESET.maxDistance);
  applyRig(cam);
}

export function panBy(cam, dx, dz) {
  const r = cam.rig, L = CAMERA_PRESET.panLimit;
  r.offset.x = clamp(r.offset.x + dx, -L, L);
  r.offset.z = clamp(r.offset.z + dz, -L, L);
  applyRig(cam);
}

/* 相机平滑跟随观察点 */
export function followTo(cam, x, z, alpha) {
  const r = cam.rig;
  r.base.x += (x - r.base.x) * alpha;
  r.base.z += (z - r.base.z) * alpha;
  applyRig(cam);
}

/* 自由镜头：直接看向世界某点（小地图点击 / 拖拽） */
export function focusWorld(cam, x, z) {
  const r = cam.rig, h = CAMERA_PRESET.mapHalf;
  r.mode = 'free';
  r.base.x = clamp(x, -h, h);
  r.base.z = clamp(z, -h, h);
  r.offset.set(0, 0, 0);
  applyRig(cam);
  return { x: r.cur.x, z: r.cur.z };
}

/* 切回跟随英雄 / 自由镜头；回中时清掉手动偏移 */
export function setCameraMode(cam, mode) {
  const r = cam.rig;
  if (mode === 'free') { r.mode = 'free'; r.offset.set(0, 0, 0); applyRig(cam); return 'free'; }
  r.mode = 'follow'; r.offset.set(0, 0, 0); applyRig(cam); return 'follow';
}

const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); /* 地面 y=0 */
const _hit = new THREE.Vector3();

function toNdc(clientX, clientY, rect) {
  _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  return _ndc;
}

/* 屏幕坐标 → 地面(y=0)世界坐标；射线打不到地面时返回 null */
export function screenToGround(camera, clientX, clientY, rect, out) {
  _ray.setFromCamera(toNdc(clientX, clientY, rect), camera);
  const hit = _ray.ray.intersectPlane(_plane, _hit);
  if (!hit) return null;
  return (out || new THREE.Vector3()).copy(hit);
}

/* 拾取单位：返回第一个命中的 object.userData.unit */
export function pickUnit(camera, clientX, clientY, rect, objects) {
  _ray.setFromCamera(toNdc(clientX, clientY, rect), camera);
  const hits = _ray.intersectObjects(objects, true);
  if (!hits.length) return null;
  let o = hits[0].object;
  while (o && !(o.userData && o.userData.unit)) o = o.parent;
  return o ? o.userData.unit : null;
}

/* 摇杆（屏幕 x 右 / y 下，[-1,1]）→ 地面方向（世界 XZ，乘幅度使用） */
export function stickToWorldDir(camera, sx, sy, out) {
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0); right.y = 0; right.normalize();
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1); up.y = 0; up.normalize();
  out = out || new THREE.Vector3();
  out.copy(right).multiplyScalar(sx).addScaledVector(up, -sy);
  return out;
}
