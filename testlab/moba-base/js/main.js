/* MOBA 3D 底座 · 入口
   斜俯视固定相机 + 低模地图/单位 + 寻路绕障 + 多单位战斗（单机 AI / 联机打 AI）
   + 防御塔水晶、野区装备、3 英雄、难度分级、小地图、画质档位、回放、音效、新手引导。
   所有资源路径均为相对路径（仅 three.js 本地 vendor 与 MQTT 库按需 CDN），整个目录可随时搬走。 */
import * as THREE from 'three';
import { createLoop } from './engine/loop.js';
import { createMobaCamera, screenToGround, pickUnit, stickToWorldDir, zoomBy, panBy, followTo, focusWorld, setCameraMode, CAMERA_PRESET } from './engine/camera.js';
import { createInput } from './engine/input.js';
import { createNav } from './engine/pathfinding.js';
import { createNet } from './engine/net.js';
import { createReplay } from './engine/replay.js';
import { createAudio } from './engine/audio.js';
import { renderUnit, createUnitMesh, ARENA_RADIUS } from './game/units.js';
import { createBattle, HEROES, ITEMS, DIFFICULTIES, STRUCTURES, CRYSTAL_POS, SKILL1 } from './game/battle.js';
import { createOnline } from './game/online.js';

/* ---------- DOM ---------- */
const $ = id => document.getElementById(id);
const canvas = $('scene');
const fallback = $('fallback');
const loadingEl = $('loading');
const loadBar = $('loadBar');
const statsEl = $('stats');
const scoreEl = $('score');
const sbBlue = $('sbBlue');
const sbRed = $('sbRed');
const stickZone = $('stickZone');
const stickKnob = $('stickKnob');
const boxEl = $('box');
const floatsEl = $('floats');
const sk1 = $('sk1');
const sk2 = $('sk2');
const cd1 = $('cd1');
const cd2 = $('cd2');
const sk1Name = $('sk1Name');
const sk2Name = $('sk2Name');
const cancelZone = $('cancelZone');
const minimapCanvas = $('minimap');
const camBtn = $('camBtn');
const menuBtn = $('menuBtn');
const panelEl = $('panel');
const panelClose = $('panelClose');
const difficultySel = $('difficultySel');
const qualitySel = $('qualitySel');
const qualityInfo = $('qualityInfo');
const soundChk = $('soundChk');
const smartChk = $('smartChk');
const heroCardsEl = $('heroCards');
const heroInfoEl = $('heroInfo');
const shopGold = $('shopGold');
const shopList = $('shopList');
const shopInfo = $('shopInfo');
const recBtn = $('recBtn');
const replayPlayBtn = $('replayPlay');
const replayStepBtn = $('replayStep');
const replayStopBtn = $('replayStop');
const replayExportBtn = $('replayExport');
const replayImportInput = $('replayImport');
const replayInfoEl = $('replayInfo');
const replaySpeedBtns = Array.from(document.querySelectorAll('.replay-speed'));
const onlineModeSel = $('onlineMode');
const roomCodeInput = $('roomCode');
const roomCreateBtn = $('roomCreate');
const roomJoinBtn = $('roomJoin');
const roomLeaveBtn = $('roomLeave');
const onlineStatusEl = $('onlineStatus');
const statsLineEl = $('statsLine');
const achListEl = $('achList');
const resultEl = $('result');
const resultTitle = $('resultTitle');
const resultStats = $('resultStats');
const againBtn = $('againBtn');
const tutorialEl = $('tutorial');
const tutorialText = $('tutorialText');
const tutorialSkipBtn = $('tutorialSkip');
const goldTxt = $('goldTxt');
const timeTxt = $('timeTxt');
const heroTxt = $('heroTxt');
const diffTxt = $('diffTxt');

function setLoad(p) { if (loadBar) loadBar.style.width = Math.max(0, Math.min(100, p)) + '%'; }
setLoad(15);

/* ---------- 渲染器（不支持 WebGL 时降级） ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  canvas.hidden = true;
  fallback.hidden = false;
  if (loadingEl) loadingEl.hidden = true;
  throw err;
}
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight, false);
/* 软件渲染（SwiftShader / llvmpipe，无 GPU 的环境与无头测试）下关掉实时阴影，避免帧率暴跌 */
let gpuName = '';
try {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  if (info) gpuName = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '');
} catch (err) {}
const softwareGL = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);
setLoad(35);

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
setLoad(50);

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

/* 红蓝水晶基地标记 */
[[CRYSTAL_POS.blue.x, CRYSTAL_POS.blue.z, 0x3b82f6], [CRYSTAL_POS.red.x, CRYSTAL_POS.red.z, 0xef4444]].forEach(([x, z, c]) => {
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.55, 28), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.025, z); scene.add(ring);
});

/* ---------- 障碍（低模石头，同时是碰撞体 + 寻路阻挡） ---------- */
const rockMat = new THREE.MeshLambertMaterial({ color: 0x2a3647, flatShading: true });
const obstacles = [
  { x: -4.2, z: 2.2, r: 1.2 }, { x: 4.2, z: 2.2, r: 1.2 },
  { x: -4.2, z: -2.2, r: 1.2 }, { x: 4.2, z: -2.2, r: 1.2 },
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

/* ---------- 寻路网格（石头 + 防御塔 / 水晶都挡路） ---------- */
const nav = createNav({ half: 12, cell: 0.75, inflate: 0.6 });
obstacles.forEach(o => nav.blockCircle(o.x, o.z, o.r));
STRUCTURES.forEach(s => nav.blockCircle(s.x, s.z, s.r));
setLoad(65);

/* ---------- 相机 ---------- */
const camera = createMobaCamera(window.innerWidth / window.innerHeight);

/* ---------- 画质档位与性能自适应 ---------- */
const QUALITIES = {
  low: { name: '低', pr: 1, shadow: 0, fog: [24, 46], grid: false },
  mid: { name: '中', pr: 1.5, shadow: 1024, fog: [32, 60], grid: true },
  high: { name: '高', pr: 1.75, shadow: 2048, fog: [36, 70], grid: true }
};
let qualityKey = 'mid';
let autoDowngrades = 0;
let lowFpsT = 0;
try {
  const saved = localStorage.getItem('xy23moba.quality');
  if (saved && QUALITIES[saved]) qualityKey = saved;
  else qualityKey = softwareGL ? 'low' : 'mid';
} catch (e) { qualityKey = softwareGL ? 'low' : 'mid'; }

function applyQuality(k, opts) {
  if (!QUALITIES[k]) k = 'mid';
  qualityKey = k;
  const q = QUALITIES[k];
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(Math.min(dpr, q.pr));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  const shadow = !softwareGL && q.shadow > 0;
  renderer.shadowMap.enabled = shadow;
  sun.castShadow = shadow;
  if (shadow) {
    const ms = q.shadow;
    if (Math.round(sun.shadow.mapSize.x) !== ms) {
      sun.shadow.mapSize.set(ms, ms);
      if (sun.shadow.map) { try { sun.shadow.map.dispose(); } catch (e) {} sun.shadow.map = null; }
    }
  }
  scene.fog.near = q.fog[0];
  scene.fog.far = q.fog[1];
  grid.visible = q.grid;
  if (qualitySel) qualitySel.value = k;
  if (qualityInfo) {
    qualityInfo.textContent = '画质：' + q.name + (opts && opts.auto ? '（帧率偏低已自动降档）' : '') +
      (softwareGL ? ' · 软件渲染已关闭实时阴影' : '') + ' · 自动降档 ' + autoDowngrades + ' 次';
  }
  try { if (!(opts && opts.temp)) localStorage.setItem('xy23moba.quality', k); } catch (e) {}
  if (opts && opts.auto) autoDowngrades++;
  return k;
}
function noteFps(fps, dt) {
  if (fps > 0 && fps < 25) {
    lowFpsT += dt;
    if (lowFpsT >= 2 && qualityKey !== 'low') {
      applyQuality(qualityKey === 'high' ? 'mid' : 'low', { auto: true });
      lowFpsT = 0;
    }
  } else if (fps >= 25) lowFpsT = 0;
}
const quality = {
  current: () => qualityKey, set: k => applyQuality(k), levels: QUALITIES,
  autoDowngrades: () => autoDowngrades, feed: (fps, dt) => noteFps(fps, dt),
  lowFpsT: () => lowFpsT
};
applyQuality(qualityKey, { temp: true });

/* ---------- 音效 / 联机传输 / 战斗 ---------- */
const audio = createAudio();
try { if (localStorage.getItem('xy23moba.sound') === 'off') { audio.setEnabled(false); if (soundChk) soundChk.checked = false; } } catch (e) {}

const net = createNet();
const _v3 = new THREE.Vector3();
let hitstopT = 0;

function unitScreen(u) {
  _v3.set(u.pos.x, 0.9, u.pos.z).project(camera);
  return { x: (_v3.x * 0.5 + 0.5) * window.innerWidth, y: (-_v3.y * 0.5 + 0.5) * window.innerHeight };
}

const BAR_SCALE = { hero: 1.15, minion: 0.75, cannon: 0.9, monster: 0.85, boss: 1.55, tower: 1.35, crystal: 1.6 };
const BAR_Y = { hero: 2.15, minion: 1.5, cannon: 1.74, monster: 1.55, boss: 2.55, tower: 3.08, crystal: 2.8 };

function makeHpBar(u) {
  const g = new THREE.Group();
  const key = u.variant === 'cannon' ? 'cannon' : u.kind;
  g.scale.setScalar(BAR_SCALE[key] || 1);
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.15),
    new THREE.MeshBasicMaterial({ color: 0x0b1220, transparent: true, opacity: 0.85, depthTest: false }));
  const ghostGeo = new THREE.PlaneGeometry(1.0, 0.1); ghostGeo.translate(0.5, 0, 0);
  const ghost = new THREE.Mesh(ghostGeo, new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.55, depthTest: false }));
  ghost.position.set(-0.5, 0, 0.012);
  const fillGeo = new THREE.PlaneGeometry(1.0, 0.1); fillGeo.translate(0.5, 0, 0);
  const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: u.team === 'blue' ? 0x60a5fa : (u.team === 'red' ? 0xf87171 : 0xfcd34d), depthTest: false }));
  fill.position.set(-0.5, 0, 0.02);
  bg.renderOrder = 10; ghost.renderOrder = 11; fill.renderOrder = 12;
  g.add(bg); g.add(ghost); g.add(fill);
  g.visible = false;
  scene.add(g);
  u.hpBar = g; u.barFill = fill; u.barGhost = ghost; u.ghostFrac = 1;
}

function rebuildHeroMesh(u) {
  if (!u || !u.mesh) return;
  if (u.mesh.parent) u.mesh.parent.remove(u.mesh);
  const mesh = createUnitMesh(u.color, 1, u.heroType || 'hero');
  mesh.userData.unit = u;
  mesh.position.copy(u.pos);
  mesh.rotation.y = u.facing;
  scene.add(mesh);
  u.mesh = mesh;
  u.flashT = 0; u.kickT = 0; u.ghostFrac = 1;
  if (u.barFill) u.barFill.scale.x = 1;
  if (u.barGhost) u.barGhost.scale.x = 1;
}

let activeFloats = [];
function addFloat(x, z, amount, team, unitId, kind) {
  if (kind === 'burn') return;
  const amt = Math.round(amount);
  if (!amt || amt <= 0) return;
  const now = performance.now();
  activeFloats = activeFloats.filter(f => !f.dead);
  if (unitId) {
    const merge = activeFloats.find(f => !f.dead && f.unitId === unitId && f.team === team && f.kind === kind && now - f.last < 260);
    if (merge) {
      merge.amount += amt; merge.last = now;
      merge.el.textContent = '-' + merge.amount;
      return;
    }
  }
  while (activeFloats.length >= 12) {
    const old = activeFloats.shift();
    old.dead = true;
    if (old.el && old.el.parentNode) old.el.parentNode.removeChild(old.el);
  }
  _v3.set(x, 1.6, z).project(camera);
  const el = document.createElement('div');
  el.className = 'float ' + (team === 'red' ? 'dmg' : 'taken') + (kind === 'skill' ? ' skill' : '');
  el.textContent = '-' + amt;
  el.style.left = ((_v3.x * 0.5 + 0.5) * window.innerWidth).toFixed(0) + 'px';
  el.style.top = ((-_v3.y * 0.5 + 0.5) * window.innerHeight).toFixed(0) + 'px';
  floatsEl.appendChild(el);
  const entry = { el, t: now, last: now, amount: amt, team, unitId, kind, dead: false };
  activeFloats.push(entry);
  setTimeout(() => { entry.dead = true; if (el.parentNode) el.parentNode.removeChild(el); }, 800);
}

function onBattleDamage(e) {
  const tgt = e.tgt, src = e.src;
  if (tgt) {
    tgt.flashT = 0.12;
    if (src && src.pos && tgt.pos) {
      const dx = tgt.pos.x - src.pos.x, dz = tgt.pos.z - src.pos.z, l = Math.hypot(dx, dz);
      if (l > 1e-3) { tgt.kickX = dx / l; tgt.kickZ = dz / l; }
      tgt.kickT = 0.12;
    }
  }
  addFloat(e.x, e.z, e.amount, e.team, tgt && tgt.id, e.kind);
  if (e.kind === 'skill' || (tgt && tgt.kind === 'hero' && src && src.kind === 'hero')) hitstopT = Math.max(hitstopT, 0.035);
  if (e.kind === 'tower') audio.tower();
  else if (e.kind !== 'burn') audio.hit();
  if (e.kind === 'skill') audio.skill(e.skill);
}

function onBattleKill(e) {
  const { tgt, src } = e;
  if (!tgt) return;
  if (tgt.kind === 'hero') audio.kill();
  if (tgt.kind === 'tower' && src && src.team === 'blue') { tutorialEvent('tower'); unlock('tower'); }
  if (tgt.kind === 'boss' && src && src.team === 'blue') unlock('boss');
  if (tgt.kind === 'crystal') checkEnd();
}

const battle = createBattle({
  nav, obstacles,
  onSpawn(u) { scene.add(u.mesh); makeHpBar(u); },
  onDamage(e) { onBattleDamage(e); },
  onKill(e) { onBattleKill(e); },
  onHeroType(u) { rebuildHeroMesh(u); }
});
const player = battle.player, enemy = battle.enemy;
setLoad(80);

/* ---------- 选中环（池）/ 路径线 / 技能指示器 / 技能特效池 ---------- */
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
const indShaft = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 1), indMat);
const indHead = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.0, 3), indMat);
indHead.rotation.x = Math.PI / 2;
indicator.add(indShaft); indicator.add(indHead);
indicator.visible = false;
scene.add(indicator);

function updateIndicatorSize() {
  const sk = player.skills && player.skills[1];
  const len = (sk && (sk.dash || sk.len)) || SKILL1.dash;
  const seg = Math.max(0.2, len - 0.6);
  indShaft.scale.z = seg; indShaft.position.z = seg / 2;
  indHead.position.z = len - 0.1;
}
updateIndicatorSize();

/* 技能特效池：地面扩散环 + 技能线段 */
const fxRings = [], fxLines = [];
for (let i = 0; i < 6; i++) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 36),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.04; m.visible = false; scene.add(m); fxRings.push(m);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.75 }));
  l.frustumCulled = false; l.visible = false; scene.add(l); fxLines.push(l);
}

/* ---------- 回放 ---------- */
const replay = createReplay();
let replaySession = null; /* {data, time, idx, speed, playing} */
replay.start();
function startRecording() {
  if (replay.active()) return;
  replay.start();
  replay.recordTick(battle);
}
function stopRecordingKeep() {
  if (replay.active()) replay.stop();
}
let replaySpeed = 1;

function applyReplayFrame(idx) {
  if (!replaySession) return;
  const info = replay.applyFrame(battle, replaySession.data, idx);
  if (info) replaySession.idx = info.idx;
}
function beginReplay(data) {
  let d = data || null;
  if (!d) {
    if (replay.active()) replay.stop();
    d = replay.data();
  }
  if (!d || !d.frames || !d.frames.length) return false;
  if (replay.active()) replay.stop();
  replay.load(d);
  replaySession = { data: d, time: 0, idx: 0, speed: replaySpeed, playing: false };
  resultEl.hidden = true;
  replay.applyFrame(battle, d, 0);
  renderReplayInfo();
  return true;
}
function exitReplay(toFresh) {
  if (!replaySession) return;
  replaySession = null;
  if (toFresh !== false) {
    battle.resetAll({ keepHeroes: true });
    selected = [player];
    resultEl.hidden = true;
    matchRecorded = false;
    replay.start();
    replay.recordTick(battle);
    camera.rig.mode = 'follow'; camera.rig.offset.set(0, 0, 0); updateCamBtn();
    updateSkillLabels();
  }
  renderReplayInfo();
}
function renderReplayInfo() {
  if (!replayInfoEl) return;
  if (replaySession) {
    const n = replaySession.data.frames.length;
    const t = replaySession.idx * replaySession.data.se / 30;
    replayInfoEl.textContent = (replaySession.playing ? '播放中' : '已暂停') + ' · 帧 ' + (replaySession.idx + 1) + '/' + n +
      ' · ' + t.toFixed(1) + 's / ' + replay.duration(replaySession.data).toFixed(1) + 's · ' + replaySession.speed + '×';
     replayPlayBtn.textContent = replaySession.playing ? '暂停' : '播放';
  } else if (replay.active()) {
    replayInfoEl.textContent = '录制中 · 约 ' + replay.duration().toFixed(1) + 's（' + replay.frameCount() + ' 帧）';
    replayPlayBtn.textContent = '播放';
  } else {
    const d = replay.data();
    replayInfoEl.textContent = d ? ('已录制 ' + replay.duration(d).toFixed(1) + 's · 点播放进入回放') : '暂无录制';
    replayPlayBtn.textContent = '播放';
  }
  if (recBtn) recBtn.textContent = replay.active() ? '停止录制' : '开始录制';
}

/* ---------- 在线联机 ---------- */
const online = createOnline({
  net, battle,
  onStatus() { renderOnlineStatus(); },
  onGuestSnap() { renderOnlineStatus(); },
  onGuestLobby() { renderOnlineStatus(); }
});
function guestActor() { return online.state.mode === 'duel' ? enemy : player; }
function renderOnlineStatus() {
  if (!onlineStatusEl) return;
  const s = online.state;
  if (s.role === 'host') onlineStatusEl.textContent = '房主 · 房间 ' + s.code + ' · 模式 ' + (s.mode === 'coop' ? '2 人同队' : '1v1') + (s.peer ? ' · 访客已连接' : ' · 等待访客') + ' · 快照 ' + s.snaps + ' · 意图 ' + s.intents;
  else if (s.role === 'guest') onlineStatusEl.textContent = '访客 · 房间 ' + s.code + ' · 已收快照 ' + s.snaps + (s.peer ? '' : ' · 等待房主');
  else onlineStatusEl.textContent = '离线 · 点创建/加入后才会联网';
}

/* ---------- 新手引导 ---------- */
const TUT_KEY = 'xy23moba.tutorial.v1';
const TUT_TIPS = [
  '点地面让英雄移动（左下摇杆也能走）',
  '点右下技能或按 1 / 2（Q / E）释放技能，按住技能 1 可拖拽瞄准，拖到取消区松手取消',
  '带小兵推掉敌方防御塔与水晶获胜（C 键 / 补刀按钮优先打残血小兵；小地图在右上）'
];
let tutDone = false, tutStep = 0;
try { tutDone = localStorage.getItem(TUT_KEY) === 'done'; } catch (e) {}
function renderTutorial() {
  if (!tutorialEl) return;
  if (tutDone || tutStep >= TUT_TIPS.length) { tutorialEl.hidden = true; return; }
  tutorialEl.hidden = false;
  tutorialText.textContent = '新手引导 ' + (tutStep + 1) + '/3：' + TUT_TIPS[tutStep];
}
function saveTutorial() { try { localStorage.setItem(TUT_KEY, tutDone ? 'done' : String(tutStep)); } catch (e) {} }
function tutorialEvent(kind) {
  if (tutDone) return;
  if ((kind === 'move' && tutStep === 0) || (kind === 'cast' && tutStep === 1) || (kind === 'tower' && tutStep === 2)) {
    tutStep++;
    if (tutStep >= TUT_TIPS.length) tutDone = true;
    saveTutorial(); renderTutorial();
  }
}
function skipTutorial() { tutDone = true; saveTutorial(); renderTutorial(); }
if (tutorialSkipBtn) tutorialSkipBtn.addEventListener('click', skipTutorial);
renderTutorial();

/* ---------- 战绩与成就 ---------- */
const STATS_KEY = 'xy23moba.stats.v1';
const ACHS = [
  { id: 'first-win', name: '首胜' },
  { id: 'triple-kill', name: '三杀' },
  { id: 'cs-king', name: '补刀王' },
  { id: 'tower', name: '推塔者' },
  { id: 'boss', name: '屠龙者' }
];
let stats = { matches: 0, wins: 0, kills: 0, deaths: 0, cs: 0, bestCs: 0, streak: 0, ach: {} };
try {
  const raw = JSON.parse(localStorage.getItem(STATS_KEY) || 'null');
  if (raw && typeof raw === 'object') stats = Object.assign(stats, raw, { ach: Object.assign({}, raw.ach || {}) });
} catch (e) {}
function saveStats() { try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) {} }
function unlock(id) {
  if (!stats.ach[id]) { stats.ach[id] = true; saveStats(); renderStatsPanel(); }
}
function renderStatsPanel() {
  if (!statsLineEl) return;
  statsLineEl.textContent = '对局 ' + stats.matches + ' · 胜 ' + stats.wins + ' · 连胜 ' + stats.streak +
    ' · 累计击杀 ' + stats.kills + ' · 累计补刀 ' + stats.cs + '（单局最高 ' + stats.bestCs + '）';
  if (achListEl) {
    achListEl.innerHTML = ACHS.map(a => '<li class="' + (stats.ach[a.id] ? 'got' : '') + '" data-ach="' + a.id + '">' + a.name + '</li>').join('');
  }
}
renderStatsPanel();

let matchRecorded = false;
function showResult() {
  const r = battle.getResult();
  const win = r.winner === 'blue';
  resultTitle.textContent = win ? '胜利' : '失败';
  resultTitle.classList.toggle('lose', !win);
  const mm = Math.floor(r.time / 60), ss = Math.floor(r.time % 60);
  resultStats.innerHTML =
    '用时 ' + mm + ':' + String(ss).padStart(2, '0') + ' · 击杀 ' + r.blueKills + ' : ' + r.redKills + '（红）<br>' +
    '个人 击杀 ' + r.player.kills + ' · 阵亡 ' + r.player.deaths + ' · 补刀 ' + r.player.cs + '<br>' +
    '金币 ' + r.gold.blue + ' · 推塔 ' + r.towers.blue + ' · 英雄 ' + (HEROES[r.player.hero] ? HEROES[r.player.hero].name : '-');
  resultEl.hidden = false;
}
function onMatchEnd() {
  if (matchRecorded) return;
  matchRecorded = true;
  if (online.state.role === 'guest') { showResult(); return; }
  if (replay.active()) replay.stop();
  const r = battle.getResult();
  stats.matches++;
  if (r.winner === 'blue') { stats.wins++; stats.streak++; unlock('first-win'); } else stats.streak = 0;
  stats.kills += r.player.kills; stats.deaths += r.player.deaths; stats.cs += r.player.cs;
  stats.bestCs = Math.max(stats.bestCs, r.player.cs);
  if (r.player.heroKills >= 3) unlock('triple-kill');
  if (r.player.cs >= 20) unlock('cs-king');
  saveStats(); renderStatsPanel();
  audio.victory();
  showResult();
  renderReplayInfo();
}
function checkEnd() {
  if (replaySession) return;
  if (battle.state.phase === 'ended') onMatchEnd();
}

/* ---------- 技能瞄准 / 输入状态 ---------- */
let aiming = false;
let aimManual = false;
let aimStartX = 0, aimStartY = 0;
const aim = { dir: new THREE.Vector3(0, 0, 1) };
const _tmp = new THREE.Vector3();
let smartCastOn = true;
try { if (localStorage.getItem('xy23moba.smart') === 'off') smartCastOn = false; } catch (e) {}
if (smartChk) smartChk.checked = smartCastOn;

function aimFromPointer(px, py) {
  const rect = canvas.getBoundingClientRect();
  const g = screenToGround(camera, px, py, rect, _tmp);
  if (!g) return;
  const dx = g.x - player.pos.x, dz = g.z - player.pos.z, l = Math.hypot(dx, dz);
  if (l > 0.3) aim.dir.set(dx / l, 0, dz / l);
}
function inCancelZone(px, py) {
  if (!cancelZone || cancelZone.hidden) return false;
  const r = cancelZone.getBoundingClientRect();
  return px >= r.left - 4 && px <= r.right + 4 && py >= r.top - 4 && py <= r.bottom + 4;
}
function updateCancelHot(px, py) {
  if (!cancelZone) return;
  cancelZone.classList.toggle('hot', inCancelZone(px, py));
}
function setAiming(on) {
  aiming = !!on;
  if (cancelZone) {
    cancelZone.hidden = !aiming;
    if (!aiming) cancelZone.classList.remove('hot');
  }
}

function doCast(which, dir) {
  if (replaySession) return false;
  if (online.state.role === 'guest') {
    const actor = guestActor();
    const d = dir || battle.smartDir(actor);
    online.sendIntent({ a: 'cast', which, dir: d });
    audio.skill(which);
    return true;
  }
  let ok = false;
  if (dir) ok = battle.castSkill(player, which, dir);
  else if (smartCastOn) ok = battle.smartCast(player, which);
  else ok = battle.castSkill(player, which);
  if (ok) {
    audio.skill(which);
    tutorialEvent('cast');
    if (!smartCastOn || dir) audio.unlock();
  }
  return ok;
}

sk1.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (replaySession || !player.alive) return;
  aiming = true; aimManual = false;
  aimStartX = e.clientX; aimStartY = e.clientY;
  try { sk1.setPointerCapture(e.pointerId); } catch (err) {}
  setAiming(true);
  updateCancelHot(e.clientX, e.clientY);
});
sk1.addEventListener('pointermove', e => {
  if (!aiming) return;
  if (Math.hypot(e.clientX - aimStartX, e.clientY - aimStartY) > 8) aimManual = true;
  aimFromPointer(e.clientX, e.clientY);
  updateCancelHot(e.clientX, e.clientY);
});
function endAim(e) {
  if (!aiming) return;
  const cancelled = inCancelZone(e.clientX, e.clientY);
  const manual = aimManual;
  setAiming(false);
  if (cancelled) return;
  if (manual) { aimFromPointer(e.clientX, e.clientY); doCast(1, aim.dir); }
  else doCast(1, null);
}
sk1.addEventListener('pointerup', endAim);
sk1.addEventListener('pointercancel', () => { setAiming(false); });
sk2.addEventListener('pointerdown', e => { e.preventDefault(); if (replaySession) return; doCast(2, null); });

function doLastHit() {
  if (replaySession) return null;
  if (online.state.role === 'guest') {
    const actor = guestActor();
    const t = findLastHitTarget(actor);
    if (t) { online.sendIntent({ a: 'attack', target: t.id }); return t; }
    return null;
  }
  const list = selected.filter(u => u.alive && u.team === 'blue');
  const t = battle.orderLastHit(list.length ? list : [player], 9);
  if (t) {
    if (list.length === 0) selected = [player];
    audio.attack();
  }
  return t;
}
function findLastHitTarget(actor) {
  let best = null, bd = 9;
  for (const o of battle.units) {
    if (!o.alive || o.team === actor.team || o.neutral || o.kind !== 'minion') continue;
    const d = Math.hypot(o.pos.x - actor.pos.x, o.pos.z - actor.pos.z);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
const lastHitBtn = $('lastHitBtn');
if (lastHitBtn) lastHitBtn.addEventListener('click', doLastHit);

window.addEventListener('keydown', e => {
  if (e.repeat) return;
  if (e.code === 'Escape') {
    if (aiming) setAiming(false);
    else if (panelEl && !panelEl.hidden) panelEl.hidden = true;
    return;
  }
  if (replaySession) return;
  if (e.code === 'KeyQ' || e.code === 'Digit1') doCast(1, null);
  else if (e.code === 'KeyE' || e.code === 'Digit2') doCast(2, null);
  else if (e.code === 'KeyC') doLastHit();
});

/* ---------- 输入 ---------- */
const input = createInput({
  canvas, stickZone, stickKnob,
  onTap(clientX, clientY) {
    if (replaySession) return;
    const rect = canvas.getBoundingClientRect();
    if (online.state.role === 'guest') {
      const actor = guestActor();
      const meshes = battle.units.filter(u => u.alive).map(u => u.mesh);
      const hit = pickUnit(camera, clientX, clientY, rect, meshes);
      if (hit) {
        if (hit.team !== actor.team) online.sendIntent({ a: 'attack', target: hit.id });
        return;
      }
      const p = screenToGround(camera, clientX, clientY, rect, _tmp);
      if (p) online.sendIntent({ a: 'move', x: p.x, z: p.z });
      return;
    }
    const meshes = battle.units.filter(u => u.alive).map(u => u.mesh);
    const hit = pickUnit(camera, clientX, clientY, rect, meshes);
    if (hit) {
      if (hit.team === 'red' || hit.team === 'neutral') {
        const blues = selected.filter(u => u.alive && u.team === 'blue');
        battle.orderAttack(blues.length ? blues : [player], hit);
        audio.attack();
      }
      selected = [hit];
      return;
    }
    const p = screenToGround(camera, clientX, clientY, rect, _tmp);
    if (!p) return;
    let movedPlayer = false;
    for (const u of selected) {
      if (u.alive && u.team === 'blue') {
        if (battle.orderMove(u, p.x, p.z)) { if (u === player) movedPlayer = true; }
      }
    }
    if (movedPlayer) { tutorialEvent('move'); audio.attack(); }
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
    if (replaySession) return;
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1);
    const y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    if (x1 - x0 < 10 || y1 - y0 < 10) return;
    const picked = [];
    for (const u of battle.units) {
      if (!u.alive || u.team !== 'blue' || u.kind === 'tower' || u.kind === 'crystal') continue;
      const s = unitScreen(u);
      if (s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1) picked.push(u);
    }
    if (picked.length) selected = picked;
  },
  onWheel(factor) { zoomBy(camera, factor); }
});

/* 双击摇杆：朝当前面向 / 摇杆方向闪避（短位移，3 秒冷却） */
let dodgeCd = 0;
let lastStickDown = 0;
function tryDodge() {
  if (replaySession || !player.alive) return false;
  if (dodgeCd > 0) return false;
  if (online.state.role === 'guest') return false;
  let dx, dz;
  const s = input.stick;
  if (s.active && s.mag > 0.12) {
    const d = stickToWorldDir(camera, s.x, s.y, new THREE.Vector3());
    const l = Math.hypot(d.x, d.z) || 1; dx = d.x / l; dz = d.z / l;
  } else { dx = Math.sin(player.facing); dz = Math.cos(player.facing); }
  const step = 0.12, maxDist = 2.0;
  let moved = 0;
  while (moved < maxDist) {
    const nx = player.pos.x + dx * step, nz = player.pos.z + dz * step;
    if (battle.hitsObstacle(nx, nz, player.radius)) break;
    player.pos.x = nx; player.pos.z = nz; moved += step;
  }
  if (moved <= 0) return false;
  player.prev.copy(player.pos);
  player.order = { type: 'idle', path: null, pi: 0, targetId: null };
  dodgeCd = 3;
  audio.attack();
  return true;
}
stickZone.addEventListener('pointerdown', () => {
  const now = performance.now();
  if (now - lastStickDown < 320) tryDodge();
  lastStickDown = now;
});

/* ---------- 小地图 ---------- */
const MM = { cx: 66, cy: 66, R: 60 };
const mmCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
const minimapState = { lastDrawAt: 0, draws: 0 };
function worldToMap(x, z) { const s = MM.R / ARENA_RADIUS; return { x: MM.cx + x * s, y: MM.cy + z * s }; }
function mapToWorld(mx, my) {
  const s = MM.R / ARENA_RADIUS;
  let x = (mx - MM.cx) / s, z = (my - MM.cy) / s;
  const r = Math.hypot(x, z);
  if (r > ARENA_RADIUS) { x *= ARENA_RADIUS / r; z *= ARENA_RADIUS / r; }
  return { x, z };
}
function drawMinimap() {
  if (!mmCtx) return;
  const c = mmCtx, W = minimapCanvas.width, H = minimapCanvas.height;
  c.clearRect(0, 0, W, H);
  c.save();
  c.beginPath(); c.arc(MM.cx, MM.cy, MM.R, 0, Math.PI * 2); c.clip();
  c.fillStyle = 'rgba(12,16,22,0.82)'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#2a3647';
  for (const o of obstacles) { const p = worldToMap(o.x, o.z); c.beginPath(); c.arc(p.x, p.y, Math.max(2, o.r * MM.R / ARENA_RADIUS), 0, Math.PI * 2); c.fill(); }
  for (const u of battle.units) {
    if (!u.alive) continue;
    const p = worldToMap(u.pos.x, u.pos.z);
    const col = u.team === 'blue' ? '#60a5fa' : (u.team === 'red' ? '#f87171' : '#fcd34d');
    if (u.kind === 'tower') { c.fillStyle = col; c.fillRect(p.x - 2.5, p.y - 2.5, 5, 5); }
    else if (u.kind === 'crystal') { c.fillStyle = col; c.beginPath(); c.moveTo(p.x, p.y - 5); c.lineTo(p.x + 4, p.y); c.lineTo(p.x, p.y + 5); c.lineTo(p.x - 4, p.y); c.closePath(); c.fill(); }
    else if (u.kind === 'monster' || u.kind === 'boss') { c.fillStyle = u.kind === 'boss' ? '#f59e0b' : '#86efac'; c.beginPath(); c.arc(p.x, p.y, u.kind === 'boss' ? 3 : 2, 0, Math.PI * 2); c.fill(); }
    else if (u.kind === 'hero') {
      c.fillStyle = col;
      c.beginPath(); c.arc(p.x, p.y, 4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 1; c.stroke();
    } else {
      c.fillStyle = col;
      c.beginPath(); c.arc(p.x, p.y, u.variant === 'cannon' ? 2.2 : 1.5, 0, Math.PI * 2); c.fill();
    }
  }
  /* 相机视野框 */
  const rect = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  const corners = [[0, 0], [rect.width, 0], [rect.width, rect.height], [0, rect.height]];
  c.beginPath();
  let ok = true;
  corners.forEach(([px, py], i) => {
    const g = screenToGround(camera, px, py, rect, _tmp);
    if (!g) { ok = false; return; }
    const p = worldToMap(g.x, g.z);
    if (i === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y);
  });
  if (ok) { c.closePath(); c.strokeStyle = 'rgba(125,211,252,0.55)'; c.lineWidth = 1; c.stroke(); }
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 1;
  c.beginPath(); c.arc(MM.cx, MM.cy, MM.R, 0, Math.PI * 2); c.stroke();
  minimapState.lastDrawAt = performance.now();
  minimapState.draws++;
}
const minimap = {
  canvas: minimapCanvas, worldToMap, mapToWorld, draw: drawMinimap,
  draws: () => minimapState.draws, lastDraw: () => minimapState.lastDrawAt
};
function updateCamBtn() {
  if (!camBtn) return;
  camBtn.textContent = camera.rig.mode === 'free' ? '镜头：自由' : '镜头：跟随';
}
updateCamBtn();
if (camBtn) camBtn.addEventListener('click', () => {
  if (camera.rig.mode === 'free') { setCameraMode(camera, 'follow'); followTo(camera, player.pos.x, player.pos.z, 1); }
  else { setCameraMode(camera, 'free'); }
  updateCamBtn();
});
let mmDrag = false;
function mmPoint(e) {
  const r = minimapCanvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (minimapCanvas.width / r.width), y: (e.clientY - r.top) * (minimapCanvas.height / r.height) };
}
if (minimapCanvas) {
  minimapCanvas.addEventListener('pointerdown', e => {
    e.preventDefault(); mmDrag = true;
    try { minimapCanvas.setPointerCapture(e.pointerId); } catch (err) {}
    const p = mmPoint(e); const w = mapToWorld(p.x, p.y);
    focusWorld(camera, w.x, w.z); updateCamBtn();
  });
  minimapCanvas.addEventListener('pointermove', e => {
    if (!mmDrag) return;
    const p = mmPoint(e); const w = mapToWorld(p.x, p.y);
    focusWorld(camera, w.x, w.z);
  });
  minimapCanvas.addEventListener('pointerup', () => { mmDrag = false; });
  minimapCanvas.addEventListener('pointercancel', () => { mmDrag = false; });
  minimapCanvas.addEventListener('dblclick', e => {
    e.preventDefault();
    setCameraMode(camera, 'follow');
    camera.rig.offset.set(0, 0, 0);
    followTo(camera, player.pos.x, player.pos.z, 1);
    updateCamBtn();
  });
}

/* ---------- 菜单面板 / 设置 / 英雄 / 商店 ---------- */
function updateSkillLabels() {
  const s1 = player.skills && player.skills[1], s2 = player.skills && player.skills[2];
  if (sk1Name) sk1Name.textContent = s1 ? s1.name : '';
  if (sk2Name) sk2Name.textContent = s2 ? s2.name : '';
  if (sk1) sk1.setAttribute('aria-label', s1 ? s1.name : '技能 1');
  if (sk2) sk2.setAttribute('aria-label', s2 ? s2.name : '技能 2');
  updateIndicatorSize();
}
function renderHeroCards() {
  if (!heroCardsEl) return;
  heroCardsEl.innerHTML = '';
  Object.values(HEROES).forEach(h => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hero-card' + (player.heroType === h.key ? ' sel' : '');
    b.dataset.hero = h.key;
    b.innerHTML = '<b>' + h.name + '</b><span>' + h.tag + '</span><span>' + h.skills[1].name + ' / ' + h.skills[2].name + '</span><span>被动 ' + h.passive.name + '</span>';
    b.addEventListener('click', () => selectHero(h.key, true));
    heroCardsEl.appendChild(b);
  });
  const cur = HEROES[player.heroType] || HEROES.warrior;
  if (heroInfoEl) heroInfoEl.textContent = '当前：' + cur.name + ' · 被动「' + cur.passive.name + '」' + cur.passive.desc;
}
function selectHero(key, ui) {
  if (!HEROES[key] || replaySession) return;
  if (replay.active()) replay.stop();
  battle.setHeroType('blue', key);
  if (ui) {
    const others = Object.keys(HEROES).filter(k => k !== key);
    const enemyKey = others[Math.floor(Math.random() * others.length)] || 'warrior';
    battle.setHeroType('red', enemyKey);
  }
  battle.restart();
  matchRecorded = false; resultEl.hidden = true;
  selected = [player]; setAiming(false); boxEl.hidden = true;
  camera.rig.mode = 'follow'; camera.rig.offset.set(0, 0, 0); updateCamBtn();
  if (!replay.active()) { replay.start(); replay.recordTick(battle); }
  updateSkillLabels(); renderHeroCards(); renderShop(); renderReplayInfo();
}
function renderShop() {
  if (!shopList) return;
  if (shopGold) shopGold.textContent = String(Math.round(battle.state.gold.blue));
  shopList.innerHTML = '';
  Object.values(ITEMS).forEach(it => {
    const owned = !!(player.owned && player.owned[it.id]);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'shop-item' + (owned ? ' owned' : '');
    b.dataset.item = it.id;
    b.innerHTML = '<b>' + it.name + '</b><span>' + it.desc + ' · ' + it.cost + ' 金' + (owned ? ' · 已拥有' : '') + '</span>';
    b.addEventListener('click', () => {
      const ok = battle.buyItem('blue', it.id);
      if (shopInfo) shopInfo.textContent = ok ? ('已购买 ' + it.name + '：' + it.desc) : (owned ? '已经拥有该装备' : '金币不足（还差 ' + Math.max(0, it.cost - Math.floor(battle.state.gold.blue)) + ' 金）');
      if (ok) audio.kill();
      renderShop();
    });
    shopList.appendChild(b);
  });
}
function openPanel(show) {
  if (!panelEl) return;
  panelEl.hidden = !show;
  if (show) {
    if (difficultySel) difficultySel.value = battle.state.difficulty;
    if (qualitySel) qualitySel.value = qualityKey;
    renderHeroCards(); renderShop(); renderStatsPanel(); renderReplayInfo(); renderOnlineStatus();
    if (qualityInfo) {
      const q = QUALITIES[qualityKey];
      qualityInfo.textContent = '画质：' + q.name + (softwareGL ? ' · 软件渲染已关闭实时阴影' : '') + ' · 自动降档 ' + autoDowngrades + ' 次';
    }
  }
}
if (menuBtn) menuBtn.addEventListener('click', () => openPanel(panelEl.hidden));
if (panelClose) panelClose.addEventListener('click', () => openPanel(false));
if (difficultySel) difficultySel.addEventListener('change', () => { battle.setDifficulty(difficultySel.value); });
if (qualitySel) qualitySel.addEventListener('change', () => { applyQuality(qualitySel.value); });
if (soundChk) soundChk.addEventListener('change', () => {
  audio.setEnabled(soundChk.checked);
  try { localStorage.setItem('xy23moba.sound', soundChk.checked ? 'on' : 'off'); } catch (e) {}
});
if (smartChk) smartChk.addEventListener('change', () => {
  smartCastOn = smartChk.checked;
  try { localStorage.setItem('xy23moba.smart', smartCastOn ? 'on' : 'off'); } catch (e) {}
});
window.addEventListener('pointerdown', () => audio.unlock(), { passive: true });

/* ---------- 回放 / 联机按钮 ---------- */
if (recBtn) recBtn.addEventListener('click', () => {
  if (replaySession) return;
  if (replay.active()) { replay.stop(); renderReplayInfo(); }
  else { replay.start(); replay.recordTick(battle); renderReplayInfo(); }
});
if (replayPlayBtn) replayPlayBtn.addEventListener('click', () => {
  if (!replaySession) { if (!beginReplay(null)) return; replaySession.playing = true; audio.unlock(); renderReplayInfo(); return; }
  replaySession.playing = !replaySession.playing;
  renderReplayInfo();
});
if (replayStepBtn) replayStepBtn.addEventListener('click', () => {
  if (!replaySession) { if (!beginReplay(null)) return; }
  replaySession.playing = false;
  const n = replaySession.data.frames.length;
  if (replaySession.idx < n - 1) replaySession.idx++;
  applyReplayFrame(replaySession.idx);
  renderReplayInfo();
});
if (replayStopBtn) replayStopBtn.addEventListener('click', () => { exitReplay(true); });
replaySpeedBtns.forEach(b => b.addEventListener('click', () => {
  replaySpeed = Number(b.dataset.speed) || 1;
  if (replaySession) replaySession.speed = replaySpeed;
  replaySpeedBtns.forEach(x => x.classList.toggle('on', Number(x.dataset.speed) === replaySpeed));
  renderReplayInfo();
}));
if (replayExportBtn) replayExportBtn.addEventListener('click', () => {
  const json = replay.exportJSON();
  if (!json) { if (replayInfoEl) replayInfoEl.textContent = '暂无回放可导出'; return; }
  try {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'moba-base-replay-' + Date.now() + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    if (replayInfoEl) replayInfoEl.textContent = '已导出 JSON（' + Math.max(1, Math.round(json.length / 1024)) + ' KB）';
  } catch (e) {}
});
if (replayImportInput) replayImportInput.addEventListener('change', () => {
  const f = replayImportInput.files && replayImportInput.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    const d = replay.load(String(reader.result || ''));
    if (!d) { if (replayInfoEl) replayInfoEl.textContent = '导入失败：不是有效的回放 JSON'; return; }
    beginReplay(d);
    if (replayInfoEl) replayInfoEl.textContent = '已导入回放 · 共 ' + d.frames.length + ' 帧 · ' + replay.duration(d).toFixed(1) + 's';
  };
  reader.readAsText(f);
});

async function doCreateRoom() {
  try {
    if (!roomCodeInput.value.trim()) roomCodeInput.value = net.genCode();
    onlineStatusEl.textContent = '连接信令服务器…';
    const code = await online.startHost({ code: roomCodeInput.value.trim(), mode: onlineModeSel.value });
    renderOnlineStatus();
    return code;
  } catch (e) {
    onlineStatusEl.textContent = '创建失败：' + ((e && e.message) || e);
    return null;
  }
}
async function doJoinRoom() {
  try {
    const code = roomCodeInput.value.trim();
    if (!code) { onlineStatusEl.textContent = '请输入房间码'; return null; }
    onlineStatusEl.textContent = '连接信令服务器…';
    await online.join({ code, mode: onlineModeSel.value });
    renderOnlineStatus();
    return code;
  } catch (e) {
    onlineStatusEl.textContent = '加入失败：' + ((e && e.message) || e);
    return null;
  }
}
if (roomCreateBtn) roomCreateBtn.addEventListener('click', doCreateRoom);
if (roomJoinBtn) roomJoinBtn.addEventListener('click', doJoinRoom);
if (roomLeaveBtn) roomLeaveBtn.addEventListener('click', () => {
  online.leave();
  renderOnlineStatus();
});
try {
  const sp = new URLSearchParams(location.search);
  if (sp.get('room')) {
    roomCodeInput.value = sp.get('room');
    if (sp.get('mode') === 'coop' && onlineModeSel) onlineModeSel.value = 'coop';
    if (onlineStatusEl) onlineStatusEl.textContent = '房间码已填入：' + sp.get('room') + '（打开菜单点加入房间）';
  }
} catch (e) {}

if (againBtn) againBtn.addEventListener('click', () => {
  if (replaySession) exitReplay(true);
  else {
    battle.restart();
    matchRecorded = false; resultEl.hidden = true;
    selected = [player]; setAiming(false);
    camera.rig.mode = 'follow'; camera.rig.offset.set(0, 0, 0); updateCamBtn();
    if (replay.active()) replay.stop();
    replay.start(); replay.recordTick(battle);
    renderShop(); renderReplayInfo();
  }
  updateSkillLabels();
});

/* ---------- 逻辑 tick（30Hz；paused 时由测试手动步进） ---------- */
const _moveDir = new THREE.Vector3();
let guestStickT = 0;
let guestStickSent = false;
let frameTicks = 0;

function setStickMove(u, dx, dz, dt) {
  const nx = u.pos.x + dx * u.speed * dt, nz = u.pos.z + dz * u.speed * dt;
  if (!battle.hitsObstacle(nx, nz, u.radius)) { u.pos.x = nx; u.pos.z = nz; }
  else if (!battle.hitsObstacle(nx, u.pos.z, u.radius)) u.pos.x = nx;
  else if (!battle.hitsObstacle(u.pos.x, nz, u.radius)) u.pos.z = nz;
  u.facing = Math.atan2(dx, dz);
  if (u.order.type !== 'idle') u.order = { type: 'idle', path: null, pi: 0, targetId: null };
}

function tick(dt) {
  if (replaySession) {
    if (replaySession.playing) {
      replaySession.time += dt * replaySession.speed;
      const n = replaySession.data.frames.length;
      let idx = replay.frameIndexAt(replaySession.data, replaySession.time);
      if (idx >= n - 1) { idx = n - 1; replaySession.playing = false; }
      if (idx !== replaySession.idx) { replaySession.idx = idx; applyReplayFrame(idx); renderReplayInfo(); }
    }
    return;
  }
  if (dodgeCd > 0) dodgeCd = Math.max(0, dodgeCd - dt);
  if (online.state.role === 'guest') {
    /* 访客：把摇杆方向作为意图发给房主（约 15Hz），本地不跑模拟 */
    const s = input.stick;
    guestStickT -= dt;
    if (s.active && s.mag > 0.12) {
      if (guestStickT <= 0) {
        const dir = stickToWorldDir(camera, s.x, s.y, _moveDir);
        const m = Math.hypot(dir.x, dir.z) || 1;
        online.sendIntent({ a: 'stick', dx: dir.x / m * (0.5 + s.mag * 0.5), dz: dir.z / m * (0.5 + s.mag * 0.5) });
        guestStickT = 0.066; guestStickSent = true;
      }
    } else if (guestStickSent) {
      online.sendIntent({ a: 'stick', dx: 0, dz: 0 });
      guestStickSent = false;
    }
    return;
  }
  if (battle.state.paused) return;
  if (hitstopT > 0) { hitstopT = Math.max(0, hitstopT - dt); return; }
  battle.tick(dt);
  /* 摇杆控制：优先作用于蓝方英雄（直接走位，清掉寻路指令） */
  const s = input.stick;
  if (battle.player.alive && s.active && s.mag > 0.12) {
    const dir = stickToWorldDir(camera, s.x, s.y, _moveDir);
    setStickMove(player, dir.x, dir.z, dt);
    player.facing = Math.atan2(dir.x, dir.z);
  }
  replay.recordTick(battle);
  frameTicks++;
  if (online.state.role === 'host' && frameTicks % 3 === 0) online.broadcastSnap();
  checkEnd();
}

/* ---------- 渲染帧 ---------- */
let lastT = performance.now();
let hudT = 0;
let mapT = 0;
let firstFrame = false;

function applyHitFeedback(u, dt) {
  const mats = u.mesh && u.mesh.userData && u.mesh.userData.mats;
  if (mats && (u.flashT > 0 || u._flashOn)) {
    let f = 0;
    if (u.flashT > 0) { u.flashT = Math.max(0, u.flashT - dt); f = Math.min(1, u.flashT / 0.12); }
    for (const m of mats) if (m.emissive) m.emissive.setRGB(f * 0.9, f * 0.9, f * 0.9);
    u._flashOn = f > 0;
  }
  if (u.kickT > 0 && u.alive) {
    u.kickT = Math.max(0, u.kickT - dt);
    const kk = Math.sin((u.kickT / 0.12) * Math.PI) * 0.16;
    u.mesh.position.x += u.kickX * kk;
    u.mesh.position.z += u.kickZ * kk;
  }
}

function render(alpha) {
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;

  for (const u of battle.units) {
    renderUnit(u, alpha);
    applyHitFeedback(u, dt);
  }

  const camTarget = online.state.role === 'guest' ? guestActor() : player;
  if (camera.rig.mode === 'follow') followTo(camera, camTarget.pos.x, camTarget.pos.z, Math.min(1, dt * 5));
  const k = input.keys;
  const kx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
  const kz = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
  if (kx || kz) panBy(camera, kx * 8 * dt, kz * 8 * dt);

  for (let i = 0; i < rings.length; i++) {
    const u = selected[i];
    if (u && u.alive) {
      const r = rings[i];
      r.visible = true;
      r.position.x = u.mesh.position.x; r.position.z = u.mesh.position.z;
      r.scale.setScalar(u.kind === 'minion' ? 0.72 : 1);
      r.material.color.set(u.team === 'blue' ? 0x60a5fa : (u.team === 'red' ? 0xf87171 : 0xfcd34d));
    } else rings[i].visible = false;
  }

  for (const u of battle.units) {
    const bar = u.hpBar;
    if (!bar) continue;
    const show = u.alive && (u.kind === 'hero' || u.hp < u.maxHp);
    bar.visible = show;
    if (!show) continue;
    const key = u.variant === 'cannon' ? 'cannon' : u.kind;
    bar.position.set(u.mesh.position.x, BAR_Y[key] || 1.6, u.mesh.position.z);
    bar.rotation.x = -camera.rig.pitch;
    const target = Math.max(0, u.hp / u.maxHp);
    if (u.ghostFrac === undefined || u.ghostFrac < target) u.ghostFrac = target;
    else u.ghostFrac = Math.max(target, u.ghostFrac - dt * 0.35);
    u.barFill.scale.x = Math.max(0.001, target);
    if (u.barGhost) u.barGhost.scale.x = Math.max(0.001, u.ghostFrac);
  }

  updatePathLine();

  if (aiming && player.alive && !replaySession) {
    indicator.visible = true;
    indicator.position.set(player.mesh.position.x, 0.05, player.mesh.position.z);
    indicator.rotation.y = Math.atan2(aim.dir.x, aim.dir.z);
  } else indicator.visible = false;

  /* 技能特效 */
  for (const m of fxRings) m.visible = false;
  for (const l of fxLines) l.visible = false;
  let ri = 0, li = 0;
  for (const fx of battle.state.fx) {
    const k2 = Math.max(0, Math.min(1, fx.ttl / (fx.max || 0.3)));
    if (fx.type === 'ring' && ri < fxRings.length) {
      const m = fxRings[ri++];
      m.visible = true; m.position.set(fx.x, 0.05, fx.z);
      m.scale.set(fx.r, fx.r, fx.r);
      m.material.color.set(fx.color || 0x7dd3fc);
      m.material.opacity = 0.55 * k2;
    } else if (fx.type === 'line' && li < fxLines.length) {
      const l = fxLines[li++];
      l.visible = true;
      const pos = l.geometry.attributes.position;
      pos.setXYZ(0, fx.x1, 0.07, fx.z1);
      pos.setXYZ(1, fx.x2, 0.07, fx.z2);
      pos.needsUpdate = true;
      l.material.color.set(fx.color || 0x7dd3fc);
      l.material.opacity = 0.8 * k2;
    }
  }

  renderer.render(scene, camera);
  if (!firstFrame) {
    firstFrame = true;
    setLoad(100);
    if (loadingEl) loadingEl.hidden = true;
  }

  const c1 = player.cd[1] > 0 ? Math.ceil(player.cd[1]) : 0;
  const c2 = player.cd[2] > 0 ? Math.ceil(player.cd[2]) : 0;
  cd1.textContent = c1 || ''; sk1.classList.toggle('cooling', c1 > 0);
  cd2.textContent = c2 || ''; sk2.classList.toggle('cooling', c2 > 0);

  /* 小地图 ~4Hz */
  if (now - mapT > 250) { mapT = now; drawMinimap(); }
  /* 画质自动降档 */
  if (!replaySession && !(typeof document !== 'undefined' && document.hidden)) noteFps(loop.stats.fps, dt);

  if (now - hudT > 250) {
    hudT = now;
    statsEl.textContent = 'FPS ' + loop.stats.fps + ' · tick ' + loop.stats.ticks +
      ' · 位置 ' + player.pos.x.toFixed(1) + ', ' + player.pos.z.toFixed(1);
    scoreEl.textContent = '击杀 ' + player.kills + ' · 死亡 ' + player.deaths + ' · 补刀 ' + player.cs;
    sbBlue.textContent = battle.state.blueKills; sbRed.textContent = battle.state.redKills;
    const t = battle.state.time;
    goldTxt.textContent = String(Math.round(battle.state.gold.blue));
    timeTxt.textContent = Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
    heroTxt.textContent = (HEROES[player.heroType] || HEROES.warrior).name;
    diffTxt.textContent = (DIFFICULTIES[battle.state.difficulty] || DIFFICULTIES.normal).name;
    if (panelEl && !panelEl.hidden) {
      shopGold.textContent = String(Math.round(battle.state.gold.blue));
      renderReplayInfo();
    }
  }
}

/* 初始界面同步 */
updateSkillLabels();
renderHeroCards();
renderShop();
renderReplayInfo();
renderOnlineStatus();

const loop = createLoop({ tick, render });
loop.start();

/* ---------- 尺寸 ---------- */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const q = QUALITIES[qualityKey] || QUALITIES.mid;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr));
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

/* 调试 / 自检入口（不参与游戏逻辑） */
function apiReset(opts) {
  const keepHeroes = !!(opts && opts.keepHeroes);
  if (replaySession) { replaySession = null; replay.load(null); }
  exitReplay(false);
  replaySession = null;
  const hadTypes = { b: player.heroType, r: enemy.heroType };
  battle.resetAll({ keepHeroes });
  if (hadTypes.b !== player.heroType) rebuildHeroMesh(player);
  if (hadTypes.r !== enemy.heroType) rebuildHeroMesh(enemy);
  selected = [player]; setAiming(false);
  boxEl.hidden = true; resultEl.hidden = true;
  camera.rig.mode = 'follow';
  camera.rig.offset.set(0, 0, 0); updateCamBtn();
  hitstopT = 0; dodgeCd = 0; matchRecorded = false;
  for (const f of activeFloats) { f.dead = true; if (f.el.parentNode) f.el.parentNode.removeChild(f.el); }
  activeFloats = [];
  if (replay.active()) replay.stop();
  replay.start(); replay.recordTick(battle);
  updateSkillLabels(); renderHeroCards(); renderShop(); renderReplayInfo();
}
function apiFollow(a) {
  camera.rig.mode = 'follow';
  followTo(camera, player.pos.x, player.pos.z, a === undefined ? 1 : a);
  updateCamBtn();
}

window.MOBA = {
  THREE, scene, camera, renderer, loop, battle, nav, obstacles, input, net, player, enemy, heroes: battle.heroes,
  softwareGL, gpuName, online, replay, audio, quality, minimap, stats, sun, grid,
  tutorial: {
    step: () => tutStep, done: () => tutDone, skip: skipTutorial, event: tutorialEvent,
    reset() { tutDone = false; tutStep = 0; saveTutorial(); renderTutorial(); }
  },
  get units() { return battle.units; },
  get selected() { return selected; },
  get aiming() { return aiming; },
  get replaySession() { return replaySession; },
  get matchRecorded() { return matchRecorded; },
  get dodgeCd() { return dodgeCd; },
  get smartCast() { return smartCastOn; },
  api: {
    reset(opts) { apiReset(opts); },
    zoom: f => zoomBy(camera, f),
    pan: (dx, dz) => panBy(camera, dx, dz),
    sync() { mapT = 0; hudT = 0; minimapState.lastDrawAt = 0; drawMinimap(); render(1); },
    settle: () => { camera.rig.mode = 'follow'; followTo(camera, player.pos.x, player.pos.z, 1); updateCamBtn(); },
    follow: a => apiFollow(a),
    castSkill(which, dir) { if (dir) return battle.castSkill(player, which, dir); return doCast(which, null); },
    smartCast(which) { return doCast(which, null); },
    setSmartCast(v) { smartCastOn = !!v; if (smartChk) smartChk.checked = smartCastOn; try { localStorage.setItem('xy23moba.smart', smartCastOn ? 'on' : 'off'); } catch (e) {} },
    orderMove: (x, z) => battle.orderMove(player, x, z),
    orderAttack: t => battle.orderAttack(selected, t),
    lastHit: () => doLastHit(),
    buy: id => battle.buyItem('blue', id),
    setDifficulty(k) { battle.setDifficulty(k); if (difficultySel) difficultySel.value = k; },
    setHero(team, key) {
      if (!HEROES[key]) return false;
      if (replay.active()) replay.stop();
      battle.setHeroType(team, key);
      battle.restart();
      matchRecorded = false; resultEl.hidden = true;
      selected = [player]; setAiming(false);
      camera.rig.mode = 'follow'; camera.rig.offset.set(0, 0, 0); updateCamBtn();
      if (!replay.active()) { replay.start(); replay.recordTick(battle); }
      updateSkillLabels(); renderHeroCards(); renderShop(); renderReplayInfo();
      return true;
    },
    selectHero(key) { selectHero(key, false); },
    cameraMode(m) { setCameraMode(camera, m === 'free' ? 'free' : 'follow'); if (m !== 'free') followTo(camera, player.pos.x, player.pos.z, 1); updateCamBtn(); return camera.rig.mode; },
    minimapToWorld: (mx, my) => mapToWorld(mx, my),
    worldToMinimap: (x, z) => worldToMap(x, z),
    drawMinimap() { drawMinimap(); },
    qualitySet(k) { return applyQuality(k); },
    qualityFeed(fps, dt) { noteFps(fps, dt); },
    replayPlay() { if (!replaySession) { if (!beginReplay(null)) return false; } replaySession.playing = true; renderReplayInfo(); return true; },
    replayPause() { if (replaySession) { replaySession.playing = false; renderReplayInfo(); } return true; },
    replayStep() {
      if (!replaySession) { if (!beginReplay(null)) return -1; }
      replaySession.playing = false;
      const n = replaySession.data.frames.length;
      if (replaySession.idx < n - 1) replaySession.idx++;
      applyReplayFrame(replaySession.idx);
      renderReplayInfo();
      return replaySession.idx;
    },
    replayLoad(json) { const d = replay.load(json); if (!d) return false; replaySession = null; return beginReplay(d); },
    replayExport() { return replay.exportJSON(); },
    replayStop() { exitReplay(true); },
    replayInfo() { return replaySession ? { idx: replaySession.idx, count: replaySession.data.frames.length, playing: replaySession.playing, speed: replaySession.speed, time: replaySession.idx * replaySession.data.se / 30 } : null; },
    stopRecord() { if (replay.active()) { replay.stop(); renderReplayInfo(); } },
    startRecord() { if (!replay.active()) { replay.start(); replay.recordTick(battle); renderReplayInfo(); } },
    tutorialSkip: skipTutorial,
    tutorialEvent: tutorialEvent,
    panel(show) { openPanel(show === undefined ? panelEl.hidden : !!show); },
    screenToWorld: (x, y) => screenToGround(camera, x, y, canvas.getBoundingClientRect(), new THREE.Vector3()),
    worldToScreen: (x, z, y) => { _v3.set(x, y || 0.9, z).project(camera); return { x: (_v3.x * 0.5 + 0.5) * window.innerWidth, y: (-_v3.y * 0.5 + 0.5) * window.innerHeight }; }
  }
};
