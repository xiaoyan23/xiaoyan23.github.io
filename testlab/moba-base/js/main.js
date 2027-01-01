/* MOBA 3D 底座 · 入口
   斜俯视固定相机 + 低模地图/单位 + 寻路绕障 + 多单位战斗（单机 AI）+ 框选/技能/相机操控。
   所有资源路径均为相对路径，整个目录可随时搬走。 */
import * as THREE from 'three';
import { createLoop } from './engine/loop.js';
import { createMobaCamera, screenToGround, pickUnit, stickToWorldDir, zoomBy, panBy, followTo, CAMERA_PRESET } from './engine/camera.js';
import { createInput } from './engine/input.js';
import { createNav } from './engine/pathfinding.js';
import { createNet } from './engine/net.js';
import { renderUnit, ARENA_RADIUS } from './game/units.js';
import { createBattle, SKILL1, SKILL2 } from './game/battle.js';

const canvas = document.getElementById('scene');
const fallback = document.getElementById('fallback');
const statsEl = document.getElementById('stats');
const scoreEl = document.getElementById('score');
const sbBlue = document.getElementById('sbBlue');
const sbRed = document.getElementById('sbRed');
const stickZone = document.getElementById('stickZone');
const stickKnob = document.getElementById('stickKnob');
const boxEl = document.getElementById('box');
const floatsEl = document.getElementById('floats');
const sk1 = document.getElementById('sk1');
const sk2 = document.getElementById('sk2');
const cd1 = document.getElementById('cd1');
const cd2 = document.getElementById('cd2');

/* ---------- 渲染器（不支持 WebGL 时降级） ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  canvas.hidden = true;
  fallback.hidden = false;
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight, false);
/* 软件渲染（SwiftShader / llvmpipe，无 GPU 的环境与无头测试）下关掉实时阴影，避免帧率暴跌 */
let gpuName = '';
try {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  if (info) gpuName = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '');
} catch (err) {}
const softwareGL = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);
renderer.shadowMap.enabled = !softwareGL;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

/* ---------- 场景 / 灯光 ---------- */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0e1116);
scene.fog = new THREE.Fog(0x0e1116, 32, 60);

scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x1b2230, 1.15));
const sun = new THREE.DirectionalLight(0xffffff, 1.7);
sun.position.set(9, 18, 11);
sun.castShadow = !softwareGL;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -15; sun.shadow.camera.right = 15;
sun.shadow.camera.top = 15; sun.shadow.camera.bottom = -15;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 50;
sun.shadow.bias = -0.0008;
scene.add(sun);

/* ---------- 地面 ---------- */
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

/* 红蓝基地标记 */
[[0, 7.5, 0x3b82f6], [0, -7.5, 0xef4444]].forEach(([x, z, c]) => {
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 24), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, transparent: true, opacity: 0.65 }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.025, z); scene.add(ring);
});

/* ---------- 障碍（低模石头，同时是碰撞体 + 寻路阻挡） ---------- */
const rockMat = new THREE.MeshLambertMaterial({ color: 0x2a3647, flatShading: true });
const obstacles = [
  /* 中路两侧的墙石，形成走廊 */
  { x: -4.2, z: 2.2, r: 1.2 }, { x: 4.2, z: 2.2, r: 1.2 },
  { x: -4.2, z: -2.2, r: 1.2 }, { x: 4.2, z: -2.2, r: 1.2 },
  /* 边角参照石 */
  { x: -8.6, z: -6.2, r: 1.0 }, { x: 8.6, z: -5.4, r: 0.9 },
  { x: 9.2, z: 5.4, r: 1.2 }, { x: -9.2, z: 5.2, r: 0.95 }
];
obstacles.forEach((o, i) => {
  const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(o.r, 0), rockMat);
  rock.position.set(o.x, o.r * 0.45, o.z);
  rock.rotation.y = o.x + o.z * 1.3 + i;
  rock.castShadow = true; rock.receiveShadow = true;
  scene.add(rock);
  o.mesh = rock;
});

/* ---------- 寻路网格 ---------- */
const nav = createNav({ half: 12, cell: 0.75, inflate: 0.6 });
obstacles.forEach(o => nav.blockCircle(o.x, o.z, o.r));

/* ---------- 相机 ---------- */
const camera = createMobaCamera(window.innerWidth / window.innerHeight);

/* ---------- 战斗（含英雄/小兵/战斗/AI/技能） ---------- */
const _v3 = new THREE.Vector3();
function unitScreen(u) {
  _v3.set(u.pos.x, 0.9, u.pos.z).project(camera);
  return { x: (_v3.x * 0.5 + 0.5) * window.innerWidth, y: (-_v3.y * 0.5 + 0.5) * window.innerHeight };
}

function makeHpBar(u) {
  const g = new THREE.Group();
  const s = u.kind === 'hero' ? 1.15 : 0.75;
  g.scale.setScalar(s);
  const bgGeo = new THREE.PlaneGeometry(1.08, 0.15);
  const bg = new THREE.Mesh(bgGeo, new THREE.MeshBasicMaterial({ color: 0x0b1220, transparent: true, opacity: 0.85, depthTest: false }));
  const fillGeo = new THREE.PlaneGeometry(1.0, 0.1);
  fillGeo.translate(0.5, 0, 0); /* 原点挪到左边，scale.x 从左往右缩 */
  const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: u.team === 'blue' ? 0x60a5fa : 0xf87171, depthTest: false }));
  fill.position.set(-0.5, 0, 0.01);
  bg.renderOrder = 10; fill.renderOrder = 11;
  g.add(bg); g.add(fill);
  g.visible = false;
  scene.add(g);
  u.hpBar = g; u.barFill = fill;
}

function addFloat(x, z, amount, team) {
  _v3.set(x, 1.6, z).project(camera);
  const el = document.createElement('div');
  el.className = 'float ' + (team === 'red' ? 'dmg' : 'taken');
  el.textContent = '-' + amount;
  el.style.left = ((_v3.x * 0.5 + 0.5) * window.innerWidth).toFixed(0) + 'px';
  el.style.top = ((-_v3.y * 0.5 + 0.5) * window.innerHeight).toFixed(0) + 'px';
  floatsEl.appendChild(el);
  setTimeout(() => el.remove(), 800);
}

const net = createNet(); /* 联机占位，目前恒为 offline */

const battle = createBattle({
  nav, obstacles,
  onSpawn(u) { scene.add(u.mesh); makeHpBar(u); },
  onDamage(e) { addFloat(e.x, e.z, e.amount, e.team); }
});
const player = battle.player, enemy = battle.enemy;

/* ---------- 选中环（池）/ 路径线 / 技能指示器 ---------- */
const ringMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
const rings = [];
for (let i = 0; i < 10; i++) {
  const r = new THREE.Mesh(new THREE.RingGeometry(0.74, 0.88, 24), ringMat.clone());
  r.rotation.x = -Math.PI / 2; r.position.y = 0.035; r.visible = false;
  scene.add(r); rings.push(r);
}
let selected = [player];

const PATH_MAX = 64;
const pathPos = new Float32Array(PATH_MAX * 3);
const pathGeo = new THREE.BufferGeometry();
pathGeo.setAttribute('position', new THREE.BufferAttribute(pathPos, 3));
pathGeo.setDrawRange(0, 0);
const pathLine = new THREE.Line(pathGeo, new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.85 }));
pathLine.frustumCulled = false;
scene.add(pathLine);

function updatePathLine() {
  const o = player.order;
  if (!player.alive || o.type !== 'move' || !o.path) { pathGeo.setDrawRange(0, 0); return; }
  let n = 0;
  pathPos[n++] = player.mesh.position.x; pathPos[n++] = 0.06; pathPos[n++] = player.mesh.position.z;
  for (let i = o.pi; i < o.path.length && n / 3 < PATH_MAX; i++) {
    pathPos[n++] = o.path[i].x; pathPos[n++] = 0.06; pathPos[n++] = o.path[i].z;
  }
  pathGeo.setDrawRange(0, n / 3);
  pathGeo.attributes.position.needsUpdate = true;
}

const indMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.75, depthWrite: false });
const indicator = new THREE.Group();
const indShaft = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, SKILL1.dash - 0.6), indMat);
indShaft.position.z = (SKILL1.dash - 0.6) / 2;
const indHead = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.0, 3), indMat);
indHead.rotation.x = Math.PI / 2; /* 圆锥 +Y → +Z */
indHead.position.z = SKILL1.dash - 0.1;
indicator.add(indShaft); indicator.add(indHead);
indicator.visible = false;
scene.add(indicator);

/* ---------- 技能瞄准 ---------- */
let aiming = false;
const aim = { dir: new THREE.Vector3(0, 0, 1) };
const _tmp = new THREE.Vector3();
function aimFromPointer(px, py) {
  const rect = canvas.getBoundingClientRect();
  const g = screenToGround(camera, px, py, rect, _tmp);
  if (!g) return;
  const dx = g.x - player.pos.x, dz = g.z - player.pos.z, l = Math.hypot(dx, dz);
  if (l > 0.3) aim.dir.set(dx / l, 0, dz / l);
}
sk1.addEventListener('pointerdown', e => {
  e.preventDefault();
  aiming = true;
  try { sk1.setPointerCapture(e.pointerId); } catch (err) {}
  aimFromPointer(e.clientX, e.clientY);
});
sk1.addEventListener('pointermove', e => { if (aiming) aimFromPointer(e.clientX, e.clientY); });
function endAim(e) {
  if (!aiming) return;
  aiming = false;
  aimFromPointer(e.clientX, e.clientY);
  battle.castSkill(player, 1, aim.dir);
}
sk1.addEventListener('pointerup', endAim);
sk1.addEventListener('pointercancel', () => { aiming = false; });
sk2.addEventListener('pointerdown', e => { e.preventDefault(); battle.castSkill(player, 2); });
window.addEventListener('keydown', e => {
  if (e.repeat) return;
  if (e.code === 'KeyQ' || e.code === 'Digit1') battle.castSkill(player, 1, { x: Math.sin(player.facing), z: Math.cos(player.facing) });
  else if (e.code === 'KeyE' || e.code === 'Digit2') battle.castSkill(player, 2);
});

/* ---------- 输入 ---------- */
const input = createInput({
  canvas, stickZone, stickKnob,
  onTap(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const meshes = battle.units.filter(u => u.alive).map(u => u.mesh);
    const hit = pickUnit(camera, clientX, clientY, rect, meshes);
    if (hit) {
      if (hit.team === 'red') {
        const blues = selected.filter(u => u.alive && u.team === 'blue');
        battle.orderAttack(blues.length ? blues : [player], hit);
      }
      selected = [hit];
      return;
    }
    const p = screenToGround(camera, clientX, clientY, rect, _tmp);
    if (!p) return;
    for (const u of selected) if (u.alive && u.team === 'blue') battle.orderMove(u, p.x, p.z);
  },
  onBoxMove(b) {
    if (!b || b.hide) { boxEl.hidden = true; return; }
    boxEl.hidden = false;
    boxEl.style.left = Math.min(b.x0, b.x1) + 'px';
    boxEl.style.top = Math.min(b.y0, b.y1) + 'px';
    boxEl.style.width = Math.abs(b.x1 - b.x0) + 'px';
    boxEl.style.height = Math.abs(b.y1 - b.y0) + 'px';
  },
  onBoxSelect(b) {
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1);
    const y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    if (x1 - x0 < 10 || y1 - y0 < 10) return;
    const picked = [];
    for (const u of battle.units) {
      if (!u.alive || u.team !== 'blue') continue;
      const s = unitScreen(u);
      if (s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1) picked.push(u);
    }
    if (picked.length) selected = picked;
  },
  onWheel(factor) { zoomBy(camera, factor); }
});

/* ---------- 逻辑 tick（30Hz；paused 时由测试手动步进） ---------- */
const _moveDir = new THREE.Vector3();
function tick(dt) {
  if (battle.state.paused) return;
  battle.tick(dt);
  /* 摇杆控制：优先作用于蓝方英雄（直接走位，清掉寻路指令） */
  const s = input.stick;
  if (battle.player.alive && s.active && s.mag > 0.12) {
    const dir = stickToWorldDir(camera, s.x, s.y, _moveDir);
    const dx = dir.x, dz = dir.z;
    const nx = player.pos.x + dx * player.speed * dt, nz = player.pos.z + dz * player.speed * dt;
    if (!battle.hitsObstacle(nx, nz, player.radius)) { player.pos.x = nx; player.pos.z = nz; }
    else if (!battle.hitsObstacle(nx, player.pos.z, player.radius)) player.pos.x = nx;
    else if (!battle.hitsObstacle(player.pos.x, nz, player.radius)) player.pos.z = nz;
    player.facing = Math.atan2(dx, dz);
    if (player.order.type !== 'idle') player.order = { type: 'idle', path: null, pi: 0, targetId: null };
  }
}

/* ---------- 渲染帧 ---------- */
let lastT = performance.now();
let hudT = 0;
function render(alpha) {
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;

  for (const u of battle.units) renderUnit(u, alpha);

  /* 相机：平滑跟随英雄 + WASD/方向键平移 */
  followTo(camera, player.pos.x, player.pos.z, Math.min(1, dt * 5));
  const k = input.keys;
  const kx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
  const kz = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
  if (kx || kz) panBy(camera, kx * 8 * dt, kz * 8 * dt);

  /* 选中环 */
  for (let i = 0; i < rings.length; i++) {
    const u = selected[i];
    if (u && u.alive) {
      const r = rings[i];
      r.visible = true;
      r.position.x = u.mesh.position.x; r.position.z = u.mesh.position.z;
      r.scale.setScalar(u.kind === 'minion' ? 0.72 : 1);
      r.material.color.set(u.team === 'blue' ? 0x60a5fa : 0xf87171);
    } else rings[i].visible = false;
  }

  /* 血条（始终面向相机：固定俯角） */
  for (const u of battle.units) {
    const bar = u.hpBar;
    if (!bar) continue;
    const show = u.alive && (u.kind === 'hero' || u.hp < u.maxHp);
    bar.visible = show;
    if (!show) continue;
    bar.position.set(u.mesh.position.x, u.kind === 'hero' ? 2.15 : 1.5, u.mesh.position.z);
    bar.rotation.x = -camera.rig.pitch;
    u.barFill.scale.x = Math.max(0.001, u.hp / u.maxHp);
  }

  updatePathLine();

  /* 技能方向指示器 */
  if (aiming && player.alive) {
    indicator.visible = true;
    indicator.position.set(player.mesh.position.x, 0.05, player.mesh.position.z);
    indicator.rotation.y = Math.atan2(aim.dir.x, aim.dir.z);
  } else indicator.visible = false;

  renderer.render(scene, camera);

  /* 技能冷却 UI（每帧，数字小） */
  const c1 = player.cd[1] > 0 ? Math.ceil(player.cd[1]) : 0;
  const c2 = player.cd[2] > 0 ? Math.ceil(player.cd[2]) : 0;
  cd1.textContent = c1 || ''; sk1.classList.toggle('cooling', c1 > 0);
  cd2.textContent = c2 || ''; sk2.classList.toggle('cooling', c2 > 0);

  /* HUD 每 ~0.25s 更新 */
  if (now - hudT > 250) {
    hudT = now;
    statsEl.textContent = 'FPS ' + loop.stats.fps + ' · tick ' + loop.stats.ticks +
      ' · 位置 ' + player.pos.x.toFixed(1) + ', ' + player.pos.z.toFixed(1);
    scoreEl.textContent = '击杀 ' + player.kills + ' · 死亡 ' + player.deaths + ' · 补刀 ' + player.cs;
    sbBlue.textContent = battle.state.blueKills; sbRed.textContent = battle.state.redKills;
  }
}

const loop = createLoop({ tick, render });
loop.start();

/* ---------- 尺寸 ---------- */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

/* 调试 / 自检入口（不参与游戏逻辑） */
window.MOBA = {
  THREE, scene, camera, renderer, loop, battle, nav, obstacles, input, net, player, enemy, heroes: battle.heroes, softwareGL, gpuName,
  get units() { return battle.units; },
  get selected() { return selected; },
  get aiming() { return aiming; },
  api: {
    reset() {
      battle.resetAll();
      selected = [player]; aiming = false;
      boxEl.hidden = true;
      camera.rig.offset.set(0, 0, 0);
    },
    zoom: f => zoomBy(camera, f),
    pan: (dx, dz) => panBy(camera, dx, dz),
    sync: () => render(1),
    settle: () => followTo(camera, player.pos.x, player.pos.z, 1),
    follow: a => followTo(camera, player.pos.x, player.pos.z, a === undefined ? 1 : a),
    castSkill: (which, dir) => battle.castSkill(player, which, dir),
    orderMove: (x, z) => battle.orderMove(player, x, z),
    orderAttack: t => battle.orderAttack(selected, t),
    screenToWorld: (x, y) => screenToGround(camera, x, y, canvas.getBoundingClientRect(), new THREE.Vector3()),
    worldToScreen: (x, z, y) => { _v3.set(x, y || 0.9, z).project(camera); return { x: (_v3.x * 0.5 + 0.5) * window.innerWidth, y: (-_v3.y * 0.5 + 0.5) * window.innerHeight }; }
  }
};
