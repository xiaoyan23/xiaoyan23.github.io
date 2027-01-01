/* 割草 · 入口：three.js 场景 / 相机 / 固定步长循环，以及界面与对局的胶水逻辑 */
import * as THREE from 'three';
import {
  MAPS, GRASS_SIZES, TOOLS, XP_MODE, findMap, findGrass, findTool, BASE_SPEED, COMBO_MAX_COUNT, COMBO_STEP
} from './config.js';
import {
  loadSettings, saveSettings, loadCoinSave, saveCoinSave, loadXpSave, saveXpSave,
  defaultSettings, defaultCoinSave, defaultXpSave
} from './save.js';
import { audio } from './audio.js';
import { createLoop } from './loop.js';
import { createField, FOG_COLOR } from './field.js';
import { createPlayer } from './player.js';
import { createFx } from './fx.js';
import { createInput } from './input.js';
import { createGame, fmtNum, buyOrUpgradeTool, buyAttr as buyAttrFn, equipTool as equipToolFn } from './game.js';
import { createUi } from './ui.js';

const canvas = document.getElementById('scene');
const fallback = document.getElementById('fallback');
const floatsEl = document.getElementById('floats');

/* ---------- 存档（就地修改对象，保证各处引用不失效） ---------- */
const settings = loadSettings();
const coinSave = loadCoinSave();
const xpSave = loadXpSave();
const persist = {
  coin() { saveCoinSave(coinSave); },
  xp() { saveXpSave(xpSave); },
  settings() { saveSettings(settings); }
};
function applySettings() {
  audio.setEnabled(settings.sfx);
  audio.setVolume(settings.volume);
}
applySettings();

/* ---------- 渲染器（不支持 WebGL 时降级） ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  canvas.hidden = true; fallback.hidden = false;
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight, false);
let gpuName = '';
try {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  if (info) gpuName = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '');
} catch (err) {}
const softwareGL = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);

/* ---------- 场景 / 灯光 ---------- */
const scene = new THREE.Scene();
const FOG = new THREE.Color(FOG_COLOR);
scene.background = FOG;
scene.fog = new THREE.Fog(FOG_COLOR, 26, 66);
scene.add(new THREE.HemisphereLight(0xe6f7ff, 0x14241a, 1.15));
const sun = new THREE.DirectionalLight(0xfff1d6, 1.55);
sun.position.set(12, 22, 8);
scene.add(sun);

/* ---------- 相机 ---------- */
const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.5, 220);
const camBase = new THREE.Vector3(0, 17.5, 15);
let camZoom = 1;
function computeZoom() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camZoom = aspect >= 1.05 ? 1 : Math.min(1.85, 1 + (1.05 - aspect) * 0.9);
}
computeZoom();
const camFocus = new THREE.Vector3(0, 0, 0);
let menuT = 0, shake = 0;

/* ---------- 玩家 / 特效 / 输入 ---------- */
const player = createPlayer(scene);
player.group.visible = false;
const fx = createFx(scene, floatsEl, camera);
const input = createInput({ stickZone: document.getElementById('stickZone'), stickKnob: document.getElementById('stickKnob') });

/* 镜头震动：挂在刀光环上（每次挥割轻微一震） */
const _flashRing = fx.flashRing;
fx.flashRing = function (x, z, r, color, dur) {
  _flashRing(x, z, r, color, dur);
  if (settings.shake) shake = Math.min(0.42, shake + 0.05 + r * 0.022);
};

/* 逻辑坐标与显示坐标分离：逻辑 30Hz，渲染平滑插值 */
const logicPos = { x: 0, z: 0 };
let displayX = 0, displayZ = 0;
const playerFacade = {
  group: { position: logicPos, rotation: player.group.rotation },
  triggerSwing: r => player.triggerSwing(r),
  setTool: id => player.setTool(id),
  setRange: r => player.setRange(r),
  setRangeVisible: v => player.setRangeVisible(v)
};

/* ---------- 草田（预览 / 对局各一块，互斥存在） ---------- */
let previewField = null;
let runField = null;

function applyFogTo(field) {
  if (!field) return;
  const d = camBase.length() * camZoom;
  const near = d + 3, far = d + 40;
  field.setFog(near, far, FOG_COLOR);
  scene.fog.near = near; scene.fog.far = far;
}
function disposePreview() { if (previewField) { previewField.dispose(); previewField = null; } }
function disposeRunField() { if (runField) { runField.dispose(); runField = null; } }

function buildPreviewField() {
  disposePreview();
  const map = findMap(settings.mapId), grass = findGrass(settings.grassId);
  previewField = createField({
    scene, mapW: map.w, sizeMul: grass.mul, yieldMul: grass.yieldMul, mode: 'coin',
    mapIdx: Math.max(0, MAPS.findIndex(m => m.id === map.id)), seed: 777
  });
  previewField.setWind(0.78);
  applyFogTo(previewField);
}

/* ---------- 对局 ---------- */
let lastResult = null;
let currentChoices = [];
let confirmInfo = null;

const game = createGame({
  player: playerFacade, fx, audio, coinSave, xpSave, persist,
  onLevelUp(run, choices) {
    currentChoices = choices;
    ui.showLevelUp(run, choices);
  },
  onFinish(result) {
    lastResult = result;
    currentChoices = [];
    ui.hideHud();
    ui.showResult(result);
    ui.refreshStart();
  }
});

function startRun(mode) {
  if (game.state.active) return;
  audio.unlock();
  ui.closeSheet();
  disposePreview(); disposeRunField();
  const map = findMap(settings.mapId), grass = findGrass(settings.grassId);
  runField = createField({
    scene, mapW: map.w, sizeMul: grass.mul, yieldMul: grass.yieldMul, mode,
    mapIdx: Math.max(0, MAPS.findIndex(m => m.id === map.id)), seed: 20270101 + (mode === 'xp' ? 5 : 0),
    regrowMin: XP_MODE.regrowMin, regrowMax: XP_MODE.regrowMax
  });
  applyFogTo(runField);
  logicPos.x = 0; logicPos.z = map.w * 0.22;
  displayX = logicPos.x; displayZ = logicPos.z;
  camFocus.set(logicPos.x, 0, logicPos.z);
  shake = 0;
  player.group.position.set(displayX, 0, displayZ);
  player.group.rotation.y = Math.PI;
  player.group.visible = true;
  lastResult = null; currentChoices = []; confirmInfo = null;
  player.setRangeVisible(false);
  game.startRun(mode, runField);
  ui.hideStart(); ui.hideShop();
  ui.showHud(mode);
  updateHudNow();
  return game.state;
}

/* ---------- 界面胶水 ---------- */
const G = {
  coinSave: () => coinSave, xpSave: () => xpSave, settings: () => settings,
  xpRun: () => game.state.run, lastResult: () => lastResult, confirmInfo: () => confirmInfo,
  gameState() {
    const S = game.state;
    let timeStr = '';
    if (S.mode === 'xp') {
      const m = Math.floor(S.timeLeft / 60), s = Math.floor(S.timeLeft % 60);
      timeStr = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }
    return { mode: S.mode, cuts: S.run ? S.run.cuts : 0, timeStr };
  },
  startCoin() { audio.click(); startRun('coin'); },
  startXp() { audio.click(); startRun('xp'); },
  openShop() { audio.click(); ui.openShopTab('tools'); ui.showShop(); },
  closeShop() { audio.click(); ui.hideShop(); ui.showStart(); },
  openSheet(type) {
    audio.click();
    if (game.state.active) game.block('sheet');
    ui.openSheet(type);
  },
  openPause() {
    if (!game.state.active) return;
    audio.click(); game.block('sheet'); ui.openSheet('pause');
  },
  closeSheet() {
    const t = ui.getSheetType();
    if (t === 'levelup' || t === 'result') return;
    ui.closeSheet();
    game.unblock('sheet');
    if (t === 'pause' || t === 'settings' || t === 'about') audio.click();
  },
  resume() { ui.closeSheet(); game.unblock('sheet'); audio.click(); },
  setSetting(key, value) {
    settings[key] = value;
    persist.settings();
    applySettings();
    if (!game.state.active && !runField && (key === 'mapId' || key === 'grassId')) {
      buildPreviewField();
    }
    ui.refreshStart();
  },
  resetSettings() {
    Object.assign(settings, defaultSettings());
    persist.settings(); applySettings();
    if (!game.state.active && !runField) buildPreviewField();
    ui.refreshStart();
  },
  askConfirm(opts) {
    confirmInfo = Object.assign({ prevSheet: ui.getSheetType() }, opts);
    if (game.state.active) game.block('sheet');
    ui.showConfirm();
    audio.click();
  },
  requestEnd() {
    const mode = game.state.mode;
    if (!game.state.active) return;
    const fromPause = ui.getSheetType() === 'pause';
    G.askConfirm({
      title: mode === 'coin' ? '现在收工？' : '放弃本局？',
      body: mode === 'coin' ? '提前收工没有清场 +20% 奖励，已割的草币会照常结算。' : '放弃后本局不计入最高纪录。',
      ok: mode === 'coin' ? '收工结算' : '放弃',
      danger: true, action: mode === 'coin' ? 'end-coin' : 'end-xp', fromPause
    });
  },
  confirmOk() {
    const info = confirmInfo; confirmInfo = null;
    if (!info) return;
    if (info.action === 'clear-saves') { clearSaves(); return; }
    if (info.action === 'end-coin') { game.finish('manual'); return; }
    if (info.action === 'end-xp') { game.finish('abandon'); return; }
    if (info.action === 'leave') { window.location.href = '../games/'; return; }
  },
  confirmCancel() {
    const info = confirmInfo; confirmInfo = null;
    if (!info) { ui.closeSheet(); game.unblock('sheet'); return; }
    if (info.fromPause) { ui.openSheet('pause'); return; }
    if (info.prevSheet === 'settings' || info.prevSheet === 'about') { ui.openSheet(info.prevSheet); return; }
    ui.closeSheet();
    game.unblock('sheet');
  },
  choose(idx) {
    const c = currentChoices[idx];
    if (!c) return;
    if (!game.chooseUpgrade(c)) return;
    if (game.state.run.pendingChoices <= 0) ui.closeSheet();
  },
  buyTool(id) {
    const r = buyOrUpgradeTool(coinSave, id, persist.coin);
    if (r.ok) audio.buy(); else audio.deny();
    ui.toast(r.msg);
    ui.refreshStart();
  },
  buyAttr(id) {
    const r = buyAttrFn(coinSave, id, persist.coin);
    if (r.ok) audio.buy(); else audio.deny();
    ui.toast(r.msg);
    ui.refreshStart();
  },
  equipTool(id) {
    const r = equipToolFn(coinSave, id, persist.coin);
    if (r.ok) audio.buy(); else audio.deny();
    ui.toast(r.msg);
    ui.refreshStart();
  },
  retry() {
    const mode = lastResult && lastResult.mode;
    if (!mode) return;
    audio.click();
    startRun(mode);
  },
  goShopFromResult() { audio.click(); enterMenu(); G.openShop(); },
  toMenu() { audio.click(); enterMenu(); }
};

function clearSaves() {
  Object.assign(coinSave, defaultCoinSave());
  Object.assign(xpSave, defaultXpSave());
  Object.assign(settings, defaultSettings());
  persist.coin(); persist.xp(); persist.settings();
  applySettings();
  game.reset();
  disposeRunField(); lastResult = null; confirmInfo = null;
  player.group.visible = false;
  ui.closeSheet(); ui.hideHud(); ui.hideShop();
  buildPreviewField();
  ui.showStart();
  ui.toast('已清空全部存档');
}

function enterMenu() {
  ui.closeSheet();
  game.unblock('sheet');
  ui.hideHud(); ui.hideShop();
  disposeRunField();
  game.reset();
  lastResult = null; confirmInfo = null;
  player.group.visible = false;
  buildPreviewField();
  ui.showStart();
}

const ui = createUi(G);

/* 离开页面：对局中先确认 */
document.getElementById('linkBack').addEventListener('click', e => {
  if (!game.state.active) return;
  e.preventDefault();
  G.askConfirm({
    title: '离开草田？',
    body: game.state.mode === 'coin' ? '本轮草币还没结算，离开会放弃本轮收成（已存好的不受影响）。' : '本局试炼还没结束，离开不计入纪录。',
    ok: '离开', danger: true, action: 'leave'
  });
});

/* 首次交互解锁音频 */
function unlockAudio() { audio.unlock(); }
window.addEventListener('pointerdown', unlockAudio, { passive: true });
window.addEventListener('keydown', unlockAudio);

/* 键盘：Esc 暂停/关闭，1/2/3 选择升级 */
window.addEventListener('keydown', e => {
  if (e.repeat) return;
  const st = ui.getSheetType();
  if (e.code === 'Escape') {
    if (st === 'confirm') G.confirmCancel();
    else if (st && st !== 'levelup' && st !== 'result') G.closeSheet();
    else if (!st && game.state.active) G.openPause();
    return;
  }
  if (st === 'levelup' && (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3')) {
    G.choose(Number(e.code.slice(-1)) - 1);
  }
});

/* ---------- HUD ---------- */
function comboMultOf(st, run) {
  return 1 + Math.min(run.combo, COMBO_MAX_COUNT) * COMBO_STEP * (1 + (st.comboBonus || 0));
}
function updateHudNow() {
  const S = game.state;
  if (!S.active || !S.run || !S.stats) return;
  const st = S.stats, run = S.run, f = S.field, tool = findTool(st.toolId);
  if (S.mode === 'coin') {
    ui.updateHud({
      main: '💰 ' + fmtNum(run.coins) + ' 草币',
      sub: `🌾 已割 ${fmtNum(run.cuts)} / ${fmtNum(f.total)}`,
      xpRatio: null, combo: run.combo, comboMult: comboMultOf(st, run),
      toolIcon: tool.icon, toolName: tool.name, toolLv: 'Lv' + st.toolLv
    });
  } else {
    const m = Math.floor(S.timeLeft / 60), s = Math.floor(S.timeLeft % 60);
    ui.updateHud({
      main: `Lv ${run.level} · ⭐ ${fmtNum(run.xp)} / ${fmtNum(run.need)}`,
      sub: `🌾 已割 ${fmtNum(run.cuts)} · 得分 ${fmtNum(run.totalYield)}`,
      xpRatio: run.xp / run.need, combo: run.combo, comboMult: comboMultOf(st, run),
      timeStr: String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'), lowTime: S.timeLeft <= 20,
      toolIcon: tool.icon, toolName: tool.name, toolLv: '进化 · Lv' + run.level
    });
  }
}

/* ---------- 固定步长循环 ---------- */
const moveTmp = { x: 0, z: 0, mag: 0 };
function tick(dt) {
  if (!game.state.active || game.paused) return;
  input.getMove(moveTmp);
  game.step(dt, moveTmp);
}
const loop = createLoop({ tick, render });

let lastRenderT = performance.now();
let hudT = 0;

function updateCamera(dt) {
  const inRunScene = (game.state.active && runField) || (runField && lastResult);
  if (inRunScene && runField) {
    const k = 1 - Math.exp(-dt * 16);
    displayX += (logicPos.x - displayX) * k;
    displayZ += (logicPos.z - displayZ) * k;
    player.group.position.set(displayX, 0, displayZ);
    const k2 = 1 - Math.exp(-dt * 6);
    camFocus.x += (displayX - camFocus.x) * k2;
    camFocus.z += (displayZ - camFocus.z) * k2;
    shake *= Math.exp(-dt * 9);
    if (shake < 0.001) shake = 0;
    const sx = (Math.random() - 0.5) * shake, sz = (Math.random() - 0.5) * shake;
    camera.position.set(camFocus.x + sx, camBase.y * camZoom, camFocus.z + camBase.z * camZoom + sz);
    camera.lookAt(camFocus.x, 0.5, camFocus.z);
  } else {
    menuT += dt;
    const z = camZoom * 1.1;
    const ang = Math.sin(menuT * 0.14) * 0.6;
    const ox = camBase.x * z, oz = camBase.z * z;
    const c = Math.cos(ang), s = Math.sin(ang);
    camera.position.set(ox * c + oz * s, camBase.y * z, -ox * s + oz * c);
    camera.lookAt(0, 0.7, 0);
  }
}

function render(alpha) {
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - lastRenderT) / 1000));
  lastRenderT = now;

  /* 草田动画：菜单预览 / 结算后由渲染帧推进；对局中由逻辑 tick 推进 */
  if (previewField) previewField.update(dt);
  else if (runField && !game.state.active) runField.update(dt);

  player.update(dt, game.state.active && !game.paused && game.state.moving);
  updateCamera(dt);
  fx.update(dt);

  renderer.render(scene, camera);

  if (now - hudT > 80) {
    hudT = now;
    if (game.state.active && !ui.getSheetType()) updateHudNow();
  }
}

/* ---------- 尺寸 ---------- */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(w, h, false);
  computeZoom();
  applyFogTo(runField || previewField);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

/* ---------- 启动 ---------- */
buildPreviewField();
ui.showStart();
updateCamera(0.016);
loop.start();

/* ---------- 调试 / 自检入口（不参与游戏逻辑） ---------- */
window.GRASS = {
  THREE, scene, camera, renderer, loop, game, ui, input, fx, player, audio, softwareGL, gpuName,
  get settings() { return settings; },
  get coinSave() { return coinSave; },
  get xpSave() { return xpSave; },
  get field() { return game.state.field || previewField; },
  get previewField() { return previewField; },
  get runField() { return runField; },
  get lastResult() { return lastResult; },
  get logicPos() { return logicPos; },
  get confirmInfo() { return confirmInfo; },
  api: {
    startCoin: () => startRun('coin'),
    startXp: () => startRun('xp'),
    step(n, move) { for (let i = 0; i < n; i++) game.step(1 / 30, move || { x: 0, z: 0, mag: 0 }); updateHudNow(); },
    sync() { render(1); renderer.render(scene, camera); },
    settle() { displayX = logicPos.x; displayZ = logicPos.z; camFocus.set(displayX, 0, displayZ); player.group.position.set(displayX, 0, displayZ); updateCamera(1); },
    teleport(x, z) { logicPos.x = x; logicPos.z = z; displayX = x; displayZ = z; camFocus.set(x, 0, z); player.group.position.set(x, 0, z); },
    choose: i => G.choose(i),
    choices: () => currentChoices,
    finish: r => game.finish(r || 'manual'),
    toMenu: () => enterMenu(),
    retry: () => G.retry(),
    openSheet: t => G.openSheet(t),
    closeSheet: () => G.closeSheet(),
    openPause: () => G.openPause(),
    resume: () => G.resume(),
    requestEnd: () => G.requestEnd(),
    confirmOk: () => G.confirmOk(),
    confirmCancel: () => G.confirmCancel(),
    buyTool: id => G.buyTool(id),
    buyAttr: id => G.buyAttr(id),
    equipTool: id => G.equipTool(id),
    setSetting: (k, v) => G.setSetting(k, v),
    updateHud: () => updateHudNow(),
    worldToScreen(x, y, z) {
      const v = new THREE.Vector3(x, y, z).project(camera);
      return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
    }
  }
};
