/* MOBA 3D 底座 · 最小样机入口
   斜俯视固定相机 + 低模地面/单位 + 点选移动 + 触屏摇杆 + 固定 30Hz 逻辑循环。
   所有资源路径都是相对路径，整个目录可以随时搬走。 */
import * as THREE from 'three';
import { createLoop } from './engine/loop.js';
import { createMobaCamera, screenToGround, pickUnit, stickToWorldDir } from './engine/camera.js';
import { createInput } from './engine/input.js';
import { createNet } from './engine/net.js';
import { createUnit, tickUnit, renderUnit, ARENA_RADIUS } from './game/units.js';

const canvas = document.getElementById('scene');
const fallback = document.getElementById('fallback');
const statsEl = document.getElementById('stats');
const stickZone = document.getElementById('stickZone');
const stickKnob = document.getElementById('stickKnob');

/* ---------- 渲染器（不支持 WebGL 时给降级提示） ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  canvas.hidden = true;
  fallback.hidden = false;
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75)); /* 手机 DPR 封顶，省电省发热 */
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

/* ---------- 场景与灯光 ---------- */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0e1116);
scene.fog = new THREE.Fog(0x0e1116, 30, 58);

const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x1b2230, 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.7);
sun.position.set(9, 18, 11);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -15; sun.shadow.camera.right = 15;
sun.shadow.camera.top = 15; sun.shadow.camera.bottom = -15;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 50;
sun.shadow.bias = -0.0008;
scene.add(sun);

/* ---------- 地面（圆形战场 + 网格 + 边界环） ---------- */
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(ARENA_RADIUS + 3, 56),
  new THREE.MeshLambertMaterial({ color: 0x18202b })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(ARENA_RADIUS * 2, 22, 0x33465c, 0x223040);
grid.position.y = 0.01;
scene.add(grid);

const border = new THREE.Mesh(
  new THREE.RingGeometry(ARENA_RADIUS - 0.07, ARENA_RADIUS, 72),
  new THREE.MeshBasicMaterial({ color: 0x3b82f6, side: THREE.DoubleSide })
);
border.rotation.x = -Math.PI / 2;
border.position.y = 0.02;
scene.add(border);

/* 几块低模石头当参照物，方便看出视角和移动 */
const rockMat = new THREE.MeshLambertMaterial({ color: 0x2a3647, flatShading: true });
[[-7.5, -6, 1.1], [7.8, -5, 0.85], [8.5, 4.5, 1.3], [-8.2, 4, 0.95], [-2.5, -9, 0.7]].forEach(([x, z, s]) => {
  const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), rockMat);
  rock.position.set(x, s * 0.45, z);
  rock.rotation.y = x + z;
  rock.castShadow = true;
  rock.receiveShadow = true;
  scene.add(rock);
});

/* ---------- 相机 ---------- */
const camera = createMobaCamera(window.innerWidth / window.innerHeight);

/* ---------- 单位 ---------- */
const player = createUnit({ id: 'p1', name: '蓝方（玩家）', color: 0x60a5fa, x: 0, z: 3.5, movable: true, facing: Math.PI });
const dummyA = createUnit({ id: 'd1', name: '红方（假人）', color: 0xf87171, x: -5, z: -3.5, movable: false, facing: 0.6 });
const dummyB = createUnit({ id: 'd2', name: '红方（假人）', color: 0xf87171, x: 5, z: -3.5, movable: false, facing: -0.6 });
const units = [player, dummyA, dummyB];
units.forEach(u => scene.add(u.mesh));

/* 选中环（贴在选中单位脚下） */
const selRing = new THREE.Mesh(
  new THREE.RingGeometry(0.72, 0.86, 28),
  new THREE.MeshBasicMaterial({ color: 0x60a5fa, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
);
selRing.rotation.x = -Math.PI / 2;
selRing.position.y = 0.03;
scene.add(selRing);

/* 点地面的目标标记（脉冲圆环） */
const marker = new THREE.Mesh(
  new THREE.RingGeometry(0.28, 0.4, 20),
  new THREE.MeshBasicMaterial({ color: 0x7dd3fc, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
);
marker.rotation.x = -Math.PI / 2;
marker.position.y = 0.04;
marker.visible = false;
scene.add(marker);

let selected = player;

/* ---------- 输入 ---------- */
const _tmp = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const net = createNet(); /* 联机占位，目前恒为 offline */

const input = createInput({
  canvas, stickZone, stickKnob,
  onTap(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const hit = pickUnit(camera, clientX, clientY, rect, units.map(u => u.mesh));
    if (hit) {
      selected = hit;
      selRing.material.color.set(hit === player ? 0x60a5fa : 0xf87171);
      return;
    }
    if (selected.movable) {
      const p = screenToGround(camera, clientX, clientY, rect, _tmp);
      if (!p) return;
      selected.target = p.clone();
      marker.position.set(p.x, 0.04, p.z);
      marker.visible = true;
    }
  }
});

/* ---------- 逻辑 tick（30Hz） ---------- */
function tick(dt) {
  const s = input.stick;
  let dir = null;
  if (s.active && s.mag > 0.12) {
    dir = stickToWorldDir(camera, s.x, s.y, _moveDir).multiplyScalar(s.mag);
    marker.visible = false;
    player.target = null;
  }
  for (const u of units) {
    if (u.movable) tickUnit(u, dt, u === player ? dir : null);
    else { u.prev.copy(u.pos); }
  }
}

/* ---------- 渲染帧 ---------- */
let hudT = 0;
function render(alpha) {
  for (const u of units) renderUnit(u, alpha);
  selRing.position.x = selected.mesh.position.x;
  selRing.position.z = selected.mesh.position.z;

  if (marker.visible) {
    const p = 0.85 + Math.sin(performance.now() / 200) * 0.12;
    marker.scale.setScalar(p);
  }

  renderer.render(scene, camera);

  /* HUD 每 ~0.25s 更新一次，别每帧写 DOM */
  const now = performance.now();
  if (now - hudT > 250) {
    hudT = now;
    statsEl.textContent =
      'FPS ' + loop.stats.fps +
      ' · tick ' + loop.stats.ticks +
      ' · 位置 ' + player.pos.x.toFixed(1) + ', ' + player.pos.z.toFixed(1);
  }
}

const loop = createLoop({ tick, render });
loop.start();

/* ---------- 窗口尺寸 ---------- */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

/* 调试 / 自检用入口（不参与游戏逻辑） */
window.MOBA = { THREE, scene, camera, renderer, loop, player, units, input, net, get selected() { return selected; } };
