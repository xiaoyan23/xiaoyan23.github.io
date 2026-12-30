/* MOBA 斜俯视固定相机 + 屏幕↔地面坐标换算。
   视角：相机在目标点南侧上空、向下俯视，只锁定观察，不做旋转。 */
import * as THREE from 'three';

export const CAMERA_PRESET = {
  fov: 36,
  pitchDeg: 52,       /* 俯角：越大越接近俯视，越小越“贴地” */
  distance: 26,
  target: [0, 0, 0]
};

export function createMobaCamera(aspect) {
  const cam = new THREE.PerspectiveCamera(CAMERA_PRESET.fov, aspect, 0.1, 200);
  const pitch = THREE.MathUtils.degToRad(CAMERA_PRESET.pitchDeg);
  const t = new THREE.Vector3().fromArray(CAMERA_PRESET.target);
  cam.position.set(
    t.x,
    t.y + Math.sin(pitch) * CAMERA_PRESET.distance,
    t.z + Math.cos(pitch) * CAMERA_PRESET.distance
  );
  cam.lookAt(t);
  cam.updateMatrixWorld();
  return cam;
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

/* 屏幕坐标 → 地面(y=0)世界坐标；射线平行于地面或在地平线以上时返回 null */
export function screenToGround(camera, clientX, clientY, rect, out) {
  _ray.setFromCamera(toNdc(clientX, clientY, rect), camera);
  const hit = _ray.ray.intersectPlane(_plane, _hit);
  if (!hit) return null;
  return (out || new THREE.Vector3()).copy(hit);
}

/* 拾取场景里的物体（单位等），返回第一个命中的 object.userData.unit，没有则 null */
export function pickUnit(camera, clientX, clientY, rect, objects) {
  _ray.setFromCamera(toNdc(clientX, clientY, rect), camera);
  const hits = _ray.intersectObjects(objects, true);
  if (!hits.length) return null;
  let o = hits[0].object;
  while (o && !(o.userData && o.userData.unit)) o = o.parent;
  return o ? o.userData.unit : null;
}

/* 摇杆（屏幕 x 右 / y 下，[-1,1]）→ 地面方向（世界 XZ 单位向量，乘上摇杆幅度后使用）。
   屏幕“上”对应地面远离相机的方向。 */
export function stickToWorldDir(camera, sx, sy, out) {
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0); right.y = 0; right.normalize();
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1); up.y = 0; up.normalize();
  out = out || new THREE.Vector3();
  out.copy(right).multiplyScalar(sx).addScaledVector(up, -sy);
  return out;
}
