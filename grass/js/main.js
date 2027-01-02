/* 割草 · 入口：three 场景 / 相机 / 灯光，把存档、界面、对局逻辑、循环接起来 */
import * as THREE from 'three';
import {
  APP, MAPS, TOOLS, GRASS_SIZES, XP_MODE, CLEAR_BONUS_RATE, PROPS, ITEMS, findMap, findGrass, findXpDiff, findItem, computeCoinStats, dropMulOf,
  seasonOf, rollWeather, findSeason, findWeather, findTheme, THEMES, rebirthOf, skillFeatureOf
} from './config.js';
import {
  COIN_SLOTS, defaultSettings, loadSettings, saveSettings, loadCoinSave, saveCoinSave, coinSlotExists, clearCoinSlot,
  loadXpSave, saveXpSave, clearAllSaves, loadMeta, saveMeta
} from './save.js';
import {
  FACILITIES, SPIRITS, NPCS, WORKSHOP_MAX_MAPS, WORKSHOP_GRID, WORKSHOP_SIZES, WORKSHOP_CHARS, workshopCharName,
  facilityActionInfo, buyFacility, spiritActionInfo, upgradeSpirit, repInfo, ensureOrders, recordOrderResult,
  claimOrder, refreshOrders, ordersRefreshState, encodeWorkshop, decodeWorkshop, saveWorkshopMap, deleteWorkshopMap, workshopMap,
  blankWorkshopGrid, runPerks, fmtInt,
  TITLES, CORE_BONUS, MAX_SOCKETS, socketCores, unsocketCore, evalTitles, titleOf,
  GUIDE_STEPS, guideActive, guideProgressValue, advanceGuide, claimGuideReward, WORKSHOP_MECH_CHARS, WORKSHOP_MAX_MECH,
  WORKSHOP_CHALLENGE_TIMES, WORKSHOP_CHALLENGE_WEATHERS, workshopMechName, defaultWorkshopChallenge
} from './meta.js';
import { audio } from './audio.js';
import { createField, createPropMesh, FOG_COLOR } from './field.js';
import { qualityParams, resolveQuality, normalizeQuality, applyQualityClass, isTouchDevice } from './quality.js';
import { createPlayer } from './player.js';
import { createFx } from './fx.js';
import { createInput } from './input.js';
import { createLoop, TICK_DT } from './loop.js';
import {
  fmtNum, createGame, buyOrUpgradeTool, equipTool, buyAttr, buyOrSelectMap, buyOrPickXpTool,
  buyItem as buyItemAction, assignItemSlot as assignItemAction, lightSkillAction, resetSkillAction, skillTreeView,
  buyBarSlot as buyBarSlotAction, barSlotActionInfo, codexUnlockAction, codexView, themeActionInfo, buyTheme as buyThemeAction,
  selectTheme as selectThemeAction, rebirthAction
} from './game.js';
import { createUi } from './ui.js';

const $ = id => document.getElementById(id);
const canvas = $('scene');

/* ---------- WebGL2 ---------- */
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!renderer.getContext() || !(renderer.getContext() instanceof WebGL2RenderingContext)) throw new Error('no webgl2');
} catch (e) {
  $('fallback').hidden = false;
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(FOG_COLOR);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 220);
camera.position.set(0, 16, 14);
camera.lookAt(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xd8f0e0, 0x16261c, 1.05));
const sun = new THREE.DirectionalLight(0xfff2d6, 1.35);
sun.position.set(9, 18, 7);
scene.add(sun);
scene.add(new THREE.AmbientLight(0x2c3f33, 0.55));

let gpuName = '';
let softwareGL = false;
try {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  gpuName = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  softwareGL = /swiftshader|software|llvmpipe/i.test(String(gpuName));
} catch (e) {}

/* ---------- 基础对象 ---------- */
const fx = createFx(scene, $('floats'), camera);
const player = createPlayer(scene);
player.pos = { x: 0, z: 0 };
player.group.visible = false;
const input = createInput({ stickZone: $('stickZone'), stickKnob: $('stickKnob') });

/* ---------- 存档状态 ---------- */
let settings = loadSettings();
let xpSave = loadXpSave();
const coinSaves = {};
for (const s of COIN_SLOTS) coinSaves[s.id] = loadCoinSave(s.id);
let activeSlotId = COIN_SLOTS.some(s => s.id === settings.coinSlot) ? settings.coinSlot : 'auto';
const coinSave = () => coinSaves[activeSlotId];
const persistCoin = () => saveCoinSave(activeSlotId, coinSave());
const persistXp = () => saveXpSave(xpSave);
let meta = loadMeta();
ensureOrders(meta);
const persistMeta = () => saveMeta(meta);
let workshopRun = null;   /* 当前从工坊开局的 mapId，重开一局保持，回主界面清除 */

audio.setEnabled(settings.sfx);
audio.setVolume(settings.volume);

/* ---------- 画质（quality.js）：自动 / 高 / 低 ----------
   auto：检测到软件渲染（SwiftShader / llvmpipe）或触屏设备 → low；否则 high。
   低画质：关阴影、草叶实例密度 ×0.6（逻辑株数/收益不变）、像素比上限 1。 */
let effectiveQuality = resolveQuality(settings.quality, { softwareGL });
let qParams = qualityParams(effectiveQuality);
function applyQuality() {
  effectiveQuality = resolveQuality(settings.quality, { softwareGL });
  qParams = qualityParams(effectiveQuality);
  applyQualityClass(effectiveQuality);
  try {
    renderer.shadowMap.enabled = !!qParams.shadows;
    sun.castShadow = !!qParams.shadows;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qParams.pixelRatioCap));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  } catch (e) {}
}
applyQuality();

/* ---------- 场景状态 ---------- */
let previewField = null;
let previewKey = '';
let runField = null;
let view = 'start';         /* start | coin | xp | shop | hud | result */
let shopCtx = 'coin';
let lastResult = null;
let aiming = null;          /* 小型割草机等待选方向：{ slot, id } */
let skillCtx = 'coin';      /* 技能树当前作用的存档：coin | xp */
let skillTool = 'sickle';   /* 技能树当前查看/加点的工具 id */
let statsCtx = 'coin';      /* 统计成就面板当前查看的存档 */
let themeCtx = 'coin';      /* 外观商店当前作用的存档 */
let codexCtx = 'coin';      /* 图鉴当前作用的存档 */
let baseTheme = THEMES[0];

/* 无障碍：左手模式 / 高对比度 / UI 缩放 / 震动强度 */
function applyAccessibility() {
  document.body.classList.toggle('lefty', !!settings.lefty);
  document.body.classList.toggle('high-contrast', !!settings.highContrast);
  const scale = [80, 100, 125].includes(Number(settings.uiScale)) ? Number(settings.uiScale) : 100;
  document.body.classList.toggle('ui-scale-80', scale === 80);
  document.body.classList.toggle('ui-scale-125', scale === 125);
  document.body.dataset.uiScale = String(scale);
}
function applyThemeToField(field, save) {
  if (!field || !field.setTheme) return;
  const th = findTheme(save && save.theme);
  baseTheme = th;
  field.setTheme(th.tint);
  scene.background.set(th.bg);
}
function sceneThemeFor(ctx) {
  return ctx === 'xp' ? xpSave : coinSave();
}
const camFocus = { x: 0, z: 0 };
let orbitAngle = 0.6, camTime = 0, shakeT = 0;

const game = createGame({
  player, fx, audio,
  getCoinSave: coinSave, getXpSave: () => xpSave,
  persistCoin, persistXp,
  getMeta: () => meta, persistMeta,
  onSecretReward: (list, info) => { ui.showSecretReward(list, info); },
  unlockCodex: (cat, id, mode, label) => {
    const save = mode === 'xp' ? xpSave : coinSave();
    const r = codexUnlockAction(save, mode, cat, id);
    if (!r) return null;
    if (game && game.state && game.state.run) {
      if (mode === 'xp') game.state.run.codexDust = (game.state.run.codexDust || 0) + r.reward;
      else game.state.run.codexReward = (game.state.run.codexReward || 0) + r.reward;
    }
    if (mode === 'xp') persistXp(); else persistCoin();
    audio.codex();
    ui.toast(`图鉴收录：${r.icon} ${r.name}，奖励 ${r.currency === 'xp' ? '✦' : '🪙'} ${fmtNum(r.reward)}`);
    ui.refreshStart();
    return r;
  },
  onLevelUp: list => { ui.showLevelUp(list, game.state.run.level); },
  onFinish: result => {
    lastResult = result;
    aiming = null;
    /* 村庄订单进度（单局最高值）与工坊最佳清场时间 */
    const newlyDone = recordOrderResult(meta, result);
    let metaChanged = newlyDone > 0;
    if (result.customMapId) {
      const mp = workshopMap(meta, result.customMapId);
      if (mp && result.reason === 'clear') {
        const t = Math.round((result.time || 0) * 10) / 10;
        if (!mp.bestClear || t < mp.bestClear) mp.bestClear = t;
        meta.stats.workshopClears = (meta.stats.workshopClears || 0) + 1;
        metaChanged = true;
      }
    }
    /* 称号判定（仅展示）+ 新手引导链推进（完成一步发一步奖励） */
    const newTitles = evalTitles(meta, coinSave(), xpSave);
    if (newTitles.length) metaChanged = true;
    const gd = advanceGuide(meta, coinSave());
    if (gd) {
      metaChanged = true;
      setTimeout(() => ui.toast(`新手引导 ${gd.index}/${GUIDE_STEPS.length} 完成：${gd.step.name}，+${gd.reward} 草币待领取（开始界面 / 说明里领取）${gd.done ? ' · 全部完成！' : ''}`), 900);
      audio.orderClaim && audio.orderClaim();
    }
    if (metaChanged) persistMeta();
    view = 'result';
    ui.setScreen('result');
    ui.showResult(result);
    if (newTitles.length) setTimeout(() => ui.toast(`解锁称号：${newTitles.map(t => t.icon + t.name).join('、')}`), 1400);
    if (newlyDone > 0) { ui.toast(`${newlyDone} 个村庄订单已完成，回主界面领取奖励`); audio.orderComplete(); }
    if (result.newAch && result.newAch.length) setTimeout(() => audio.achievement(), 380);
    else if (result.rec && Object.values(result.rec).some(Boolean)) setTimeout(() => audio.record(), 380);
    ui.refreshStart();
  }
});

/* ---------- 预览草田（菜单背景）：按当前界面所用存档的地图 / 草大小重建 ---------- */
function previewSpec(ctx) {
  const grass = findGrass(settings.grassId);
  if (ctx === 'xp') {
    const map = findMap(xpSave.mapId);
    return { map, grass, mapIdx: MAPS.indexOf(map), dropMul: dropMulOf(xpSave) };
  }
  const cs = coinSave();
  const map = findMap(cs.mapId);
  return { map, grass, mapIdx: MAPS.indexOf(map), dropMul: dropMulOf(cs) };
}
function rebuildPreview(ctx, force) {
  const sp = previewSpec(ctx);
  const key = `${ctx}|${sp.map.id}|${sp.grass.id}|${sp.dropMul.toFixed(2)}`;
  if (!force && previewField && previewKey === key) return;
  if (previewField) { previewField.dispose(); previewField = null; }
  previewKey = key;
  previewField = createField({
    scene, mapW: sp.map.w, sizeMul: sp.grass.mul, yieldMul: sp.grass.yieldMul, mode: 'coin',
    mapIdx: sp.mapIdx, seed: 20270101, dropMul: sp.dropMul, propRespawnMin: 9999, propRespawnMax: 99999,
    densityMul: 1   /* 菜单预览保持满密度，首屏观感优先 */
  });
  previewField.setFog(26 + sp.map.w * 0.15, 60 + sp.map.w * 0.5, FOG_COLOR);
  applyThemeToField(previewField, sceneThemeFor(ctx));
}

function disposePreview() {
  if (previewField) { previewField.dispose(); previewField = null; previewKey = ''; }
}
function disposeRunField() {
  if (runField) { runField.dispose(); runField = null; }
}

/* ---------- 对局流程 ---------- */
function leaveRun() {
  game.reset();
  aiming = null;
  disposeRunField();
  player.group.visible = false;
  $('floats').innerHTML = '';
}

function beginRun(mode) {
  audio.unlock();
  disposePreview();
  disposeRunField();
  const grass = findGrass(settings.grassId);
  const seed = (Date.now() & 0xffff) + 17;
  const season = seasonOf(new Date());
  const wsMap = mode === 'coin' && workshopRun ? workshopMap(meta, workshopRun) : null;
  const wsCh = wsMap && wsMap.challenge ? wsMap.challenge : null;
  const weather = (wsCh && wsCh.weather && wsCh.weather !== 'auto') ? findWeather(wsCh.weather) : rollWeather(Math.random);
  const challenge = wsCh ? { time: wsCh.time || 0, noItems: !!wsCh.noItems } : null;
  const perks = runPerks(meta, mode === 'coin');
  let customId = null, customName = null;
  if (mode === 'coin') {
    const cs = coinSave();
    if (!wsMap) workshopRun = null;
    const map = wsMap ? { id: 'custom', name: wsMap.name, w: wsMap.w } : findMap(cs.mapId);
    if (wsMap) { customId = wsMap.id; customName = wsMap.name; }
    runField = createField({
      scene, mapW: map.w, sizeMul: grass.mul, yieldMul: grass.yieldMul, mode: 'coin',
      mapIdx: wsMap ? 0 : MAPS.indexOf(map), seed, dropMul: computeCoinStats(cs).drop * perks.propCountMul,
      propRespawnMin: 24 * weather.propRespawnMul * perks.propRespawnMul, propRespawnMax: 42 * weather.propRespawnMul * perks.propRespawnMul,
      densityMul: qParams.densityMul,   /* 低画质只降渲染密度（×0.6），逻辑株数与收益不变 */
      customGrid: wsMap ? wsMap.grid : null
    });
    applyThemeToField(runField, cs);
  } else {
    const map = findMap(xpSave.mapId);
    const diff = findXpDiff(xpSave.diff);
    runField = createField({
      scene, mapW: map.w, sizeMul: grass.mul, yieldMul: grass.yieldMul, mode: 'xp',
      mapIdx: MAPS.indexOf(map), seed, dropMul: dropMulOf(xpSave), toughMul: diff.toughMul * season.toughMul,
      regrowMin: XP_MODE.regrowMin * diff.regrowMul * season.regrowMul, regrowMax: XP_MODE.regrowMax * diff.regrowMul * season.regrowMul,
      propRespawnMin: 14 * diff.regrowMul * weather.propRespawnMul * perks.propRespawnMul, propRespawnMax: 24 * diff.regrowMul * weather.propRespawnMul * perks.propRespawnMul,
      densityMul: qParams.densityMul
    });
    applyThemeToField(runField, xpSave);
  }
  const f = runField;
  player.pos.x = 0; player.pos.z = Math.min(f.half - 0.6, f.W * 0.22);
  player.group.position.set(player.pos.x, 0, player.pos.z);
  player.group.rotation.y = Math.PI;
  player.group.visible = true;
  camFocus.x = player.pos.x; camFocus.z = player.pos.z;
  lastResult = null;
  aiming = null;
  view = 'hud';
  game.startRun(mode, f, { season, weather, perks, customMapId: customId, customMapName: customName, challenge });
  ui.setScreen('hud');
  ui.showHud();
  ui.updateHud();
}

function openShop(ctx) {
  shopCtx = ctx === 'xp' ? 'xp' : 'coin';
  view = 'shop';
  leaveRunIfFinished();
  disposeRunField();
  rebuildPreview(shopCtx, false);
  ui.setScreen('shop');
  ui.refreshShop();
}
function leaveRunIfFinished() {
  if (!game.state.active) { player.group.visible = false; }
}

const G = {
  game, audioClick: () => { audio.unlock(); audio.click(); },
  audioSfx: (name, ...args) => { audio.unlock(); const fn = audio[name]; if (typeof fn === 'function') fn.apply(audio, args); },
  coinSave, xpSave: () => xpSave, settings: () => settings,
  activeSlot: () => activeSlotId,
  qualityInfo: () => ({ setting: settings.quality, effective: effectiveQuality, params: qParams, softwareGL, touch: isTouchDevice() }),
  statsCtx: () => statsCtx,
  themeCtx: () => themeCtx,
  codexCtx: () => codexCtx,
  playerPos: () => ({ x: player.pos.x, z: player.pos.z }),
  coinStats: () => computeCoinStats(coinSave()),
  shopCtx: () => shopCtx,
  slotInfo: () => COIN_SLOTS.map(s => {
    const exists = coinSlotExists(s.id) || (s.id === activeSlotId && (coinSaves[s.id].harvests > 0 || coinSaves[s.id].coins > 0));
    const sv = s.id === activeSlotId ? coinSaves[s.id] : (s.id === 'auto' ? loadCoinSave('auto') : (coinSlotExists(s.id) ? loadCoinSave(s.id) : null));
    return { id: s.id, name: s.name, desc: s.desc, auto: s.id === 'auto', active: s.id === activeSlotId, exists: !!sv, save: sv || { coins: 0, tool: 'sickle', mapId: 's', harvests: 0 } };
  }),

  showStart() {
    audio.unlock();
    workshopRun = null;
    view = 'start';
    rebuildPreview('coin', false);
    ui.setScreen('start');
    ui.refreshStart();
  },
  showCoinHub() {
    audio.unlock();
    workshopRun = null;
    view = 'coin';
    rebuildPreview('coin', false);
    ui.setScreen('coin');
    ui.refreshCoinHub();
  },
  showXpHub() {
    audio.unlock();
    view = 'xp';
    rebuildPreview('xp', false);
    ui.setScreen('xp');
    ui.refreshXpHub();
  },
  openShop(ctx) { audio.unlock(); openShop(ctx); },
  closeShop() {
    if (shopCtx === 'xp') G.showXpHub(); else G.showCoinHub();
  },

  /* ---------- V0.1.3 田庄养成：草灵 / 设施 / 订单 / 工坊 ---------- */
  meta: () => meta,
  perksInfo: () => runPerks(meta),
  openSpirits() { audio.unlock(); ui.openSpirits(); },
  spiritList() { return SPIRITS.map(s => spiritActionInfo(meta, s.id)); },
  upgradeSpirit(id, pay) {
    const r = upgradeSpirit(meta, id, pay === 'dust' ? 'dust' : 'coin', coinSave(), xpSave);
    if (r.ok) { persistCoin(); persistXp(); persistMeta(); audio.feed(); }
    else audio.deny();
    ui.toast(r.msg);
    if (ui.refreshSpirits) ui.refreshSpirits();
    ui.refreshStart();
    return r;
  },
  openFacilities() { audio.unlock(); ui.openFacilities(); },
  facilityList() { return FACILITIES.map(f => facilityActionInfo(meta, f.id)); },
  buyFacility(id) {
    const r = buyFacility(meta, id, coinSave());
    if (r.ok) { persistCoin(); persistMeta(); audio.construct(); }
    else audio.deny();
    ui.toast(r.msg);
    if (ui.refreshFacilities) ui.refreshFacilities();
    ui.refreshCoinHub();
    return r;
  },
  openOrders() { audio.unlock(); ui.openOrders(); },
  ordersInfo() {
    ensureOrders(meta);
    const rs = ordersRefreshState(meta);
    return {
      orders: meta.orders.list.map((o, i) => ({ ...o, idx: i, npcInfo: NPCS.find(n => n.id === o.npc) })),
      npcs: NPCS.map(n => ({ ...n, rep: repInfo(meta, n.id) })),
      canRefresh: rs.canRefresh, week: rs.week
    };
  },
  claimOrder(idx) {
    const r = claimOrder(meta, Number(idx), coinSave(), xpSave);
    if (r.ok) { persistCoin(); persistXp(); persistMeta(); audio.orderClaim(); }
    else audio.deny();
    ui.toast(r.msg);
    if (ui.refreshOrders) ui.refreshOrders();
    ui.refreshCoinHub();
    return r;
  },
  refreshOrders() {
    const r = refreshOrders(meta);
    if (r.ok) { persistMeta(); audio.tab(); } else audio.deny();
    ui.toast(r.msg);
    if (ui.refreshOrders) ui.refreshOrders();
    return r;
  },
  openWorkshop() { audio.unlock(); ui.openWorkshop(); },
  workshopInfo() {
    return {
      maps: meta.workshop.maps.map(m => ({
        ...m,
        grass: m.grid.split('').filter(c => c >= '0' && c <= '7').length,
        props: m.grid.split('').filter(c => c >= 'a' && c <= 'f').length,
        mech: m.grid.split('').filter(c => WORKSHOP_MECH_CHARS.indexOf(c) >= 0).length,
        challenge: m.challenge || defaultWorkshopChallenge()
      })),
      max: WORKSHOP_MAX_MAPS, sizes: WORKSHOP_SIZES, chars: WORKSHOP_CHARS, gridSize: WORKSHOP_GRID,
      charName: workshopCharName, blankGrid: blankWorkshopGrid(), mechChars: WORKSHOP_MECH_CHARS,
      mechNames: { g: '石墙', h: '风道', i: '宝箱', j: '泉眼', k: '毒草' }, mechMax: WORKSHOP_MAX_MECH,
      challengeTimes: WORKSHOP_CHALLENGE_TIMES, challengeWeathers: WORKSHOP_CHALLENGE_WEATHERS,
      defaultChallenge: defaultWorkshopChallenge(), blankChallenge: defaultWorkshopChallenge()
    };
  },
  saveWorkshopMap(raw) {
    const r = saveWorkshopMap(meta, raw);
    if (r.ok) { persistMeta(); audio.workshopSave(); } else audio.deny();
    ui.toast(r.msg);
    return r;
  },
  deleteWorkshopMap(id) {
    const ok = deleteWorkshopMap(meta, id);
    if (ok) { persistMeta(); audio.workshopDelete(); ui.toast('已删除工坊地图'); }
    return { ok, msg: ok ? '已删除' : '地图不存在' };
  },
  encodeWorkshop(id) { const mp = workshopMap(meta, id); return mp ? encodeWorkshop(mp) : null; },
  decodeWorkshop(code) { return decodeWorkshop(code); },
  importWorkshopCode(code) {
    const d = decodeWorkshop(code);
    if (!d.ok) { audio.deny(); ui.toast(d.msg); return d; }
    const name = '导入图' + (meta.workshop.maps.length + 1);
    const r = saveWorkshopMap(meta, { id: 'w' + Date.now().toString(36) + Math.floor(Math.random() * 999), name, w: d.w, grid: d.grid, challenge: d.challenge });
    if (r.ok) { persistMeta(); audio.unlock(); ui.toast(`已导入为「${r.map.name}」（${d.w} 格田）`); }
    else { audio.deny(); ui.toast(r.msg); }
    return r;
  },
  startWorkshop(id) {
    const mp = workshopMap(meta, id);
    if (!mp) { ui.toast('工坊地图不存在'); return; }
    workshopRun = id;
    ui.closeSheet();
    beginRun('coin');
  },
  chooseSecret(idx) {
    const r = game.chooseSecret(Number(idx));
    if (r && r.ok) ui.closeSheet();
    return r;
  },
  startSecretDebug(type) { return game.enterSecret(type); },
  spawnSecretDebug() { return game.spawnSecretPortal(); },

  selectSlot(id) {
    if (!COIN_SLOTS.some(s => s.id === id) || id === activeSlotId) return;
    persistCoin();
    activeSlotId = id;
    settings.coinSlot = id;
    saveSettings(settings);
    previewKey = '';
    rebuildPreview('coin', true);
    ui.refreshCoinHub(); ui.refreshStart();
    ui.toast(`已切换到「${COIN_SLOTS.find(s => s.id === id).name}」`);
  },
  askClearSlot(id) {
    const slot = COIN_SLOTS.find(s => s.id === id);
    if (!slot) return;
    if (slot.id === 'auto') return;   /* 自动存档不提供手动清空，走「清空全部存档」 */
    ui.askConfirm({
      title: `清空「${slot.name}」？`,
      text: '该槽位的草币、工具、属性、已解锁田地都会清空且无法恢复。',
      ok: '清空槽位', danger: true,
      onOk: () => {
        coinSaves[id] = clearCoinSlot(id);
        if (id === activeSlotId) { previewKey = ''; rebuildPreview('coin', true); }
        ui.toast(`已清空「${slot.name}」`);
        ui.refreshCoinHub(); ui.refreshStart();
      }
    });
  },

  setSetting(key, val) {
    if (key === 'sfx') { settings.sfx = !!val; audio.setEnabled(settings.sfx); }
    else if (key === 'volume') { settings.volume = Math.max(0, Math.min(1, Number(val) || 0)); audio.setVolume(settings.volume); }
    else if (key === 'shake') { settings.shake = !!val; }
    else if (key === 'quality') {
      settings.quality = normalizeQuality(val);
      applyQuality();
    }
    else if (key === 'grassId') {
      if (!GRASS_SIZES.some(g => g.id === val)) return;
      settings.grassId = val;
      previewKey = '';
      if (view !== 'hud' && view !== 'result') rebuildPreview(view === 'xp' || (view === 'shop' && shopCtx === 'xp') ? 'xp' : 'coin', true);
    }
    else if (key === 'lefty') { settings.lefty = !!val; applyAccessibility(); }
    else if (key === 'highContrast') { settings.highContrast = !!val; applyAccessibility(); }
    else if (key === 'uiScale') { settings.uiScale = [80, 100, 125].includes(Number(val)) ? Number(val) : 100; applyAccessibility(); }
    else if (key === 'vibration') { settings.vibration = Math.max(0, Math.min(150, Number(val) || 0)); }
    saveSettings(settings);
    if (key === 'sfx' || key === 'shake' || key === 'lefty' || key === 'highContrast') audio.toggle(!!settings[key]);
    if (key !== 'volume' && key !== 'vibration') ui.refreshStart();
  },
  setXpOpt(key, val) {
    if (key === 'duration') { if (![60, 120, 180, 300].includes(Number(val))) return; xpSave.duration = Number(val); }
    else if (key === 'diff') { if (!['easy', 'std', 'hard'].includes(val)) return; xpSave.diff = val; }
    else if (key === 'mapId') { if (!MAPS.some(m => m.id === val)) return; xpSave.mapId = val; previewKey = ''; rebuildPreview('xp', true); }
    else if (key === 'tool') { if (!xpSave.unlocked[val]) return; xpSave.tool = val; }
    persistXp();
    ui.refreshXpHub();
  },

  startCoin() { workshopRun = null; beginRun('coin'); },
  startXp() { workshopRun = null; beginRun('xp'); },

  buyTool(id) {
    const r = buyOrUpgradeTool(coinSave(), id);
    if (r.ok) { if (/解锁/.test(r.msg)) audio.unlock(); else audio.upgrade(); persistCoin(); } else audio.deny();
    ui.toast(r.msg);
    ui.refreshShop(); ui.refreshCoinHub(); ui.refreshStart();
  },
  equipTool(id) {
    const r = equipTool(coinSave(), id);
    if (r.ok) { audio.equip(); persistCoin(); } else audio.deny();
    ui.toast(r.msg);
    ui.refreshShop(); ui.refreshCoinHub();
  },
  buyAttr(id) {
    const kind = shopCtx;
    const save = kind === 'xp' ? xpSave : coinSave();
    const r = buyAttr(save, id, kind);
    if (r.ok) { audio.upgrade(); if (kind === 'xp') persistXp(); else persistCoin(); } else audio.deny();
    ui.toast(r.msg);
    ui.refreshShop(); if (kind === 'xp') ui.refreshXpHub(); else ui.refreshCoinHub();
  },
  buyMap(id) {
    const r = buyOrSelectMap(coinSave(), id);
    if (r.ok) {
      if (r.cost > 0) audio.unlock(); else audio.equip();
      persistCoin();
      if (r.highlight) { previewKey = ''; rebuildPreview('coin', true); }
    } else audio.deny();
    ui.toast(r.msg);
    ui.refreshShop(); ui.refreshCoinHub();
  },
  xpTool(id) {
    const r = buyOrPickXpTool(xpSave, id);
    if (r.ok) { if (/解锁/.test(r.msg)) audio.unlock(); else audio.equip(); persistXp(); } else audio.deny();
    ui.toast(r.msg);
    ui.refreshShop(); ui.refreshXpHub();
  },
  aimingState: () => (aiming ? { slot: aiming.slot, id: aiming.id } : null),
  buyItem(id) {
    const kind = shopCtx;
    const save = kind === 'xp' ? xpSave : coinSave();
    const r = buyItemAction(save, id, kind);
    if (r.ok) { audio.buy(); if (kind === 'xp') persistXp(); else persistCoin(); } else audio.deny();
    ui.toast(r.msg);
    ui.refreshShop(); if (kind === 'xp') ui.refreshXpHub(); else ui.refreshCoinHub();
    return r;
  },
  assignItem(id, slotIdx) {
    const kind = shopCtx;
    const save = kind === 'xp' ? xpSave : coinSave();
    const r = assignItemAction(save, id, slotIdx);
    if (r.ok) { audio.equip(); if (kind === 'xp') persistXp(); else persistCoin(); } else audio.deny();
    ui.toast(r.msg);
    ui.refreshShop();
  },
  buyBarSlot() {
    const kind = shopCtx;
    const save = kind === 'xp' ? xpSave : coinSave();
    const r = buyBarSlotAction(save, kind);
    if (r.ok) { audio.unlock(); if (kind === 'xp') persistXp(); else persistCoin(); } else audio.deny();
    ui.toast(r.msg);
    ui.refreshShop();
    return r;
  },
  toggleAutoDouble() {
    const kind = shopCtx;
    const save = kind === 'xp' ? xpSave : coinSave();
    save.autoDouble = !save.autoDouble;
    if (kind === 'xp') persistXp(); else persistCoin();
    audio.click();
    ui.toast(save.autoDouble ? '已开启：草王现身时自动使用双倍收益卷轴' : '已关闭双倍收益卷轴自动使用');
    ui.refreshShop();
    return save.autoDouble;
  },

  /* ---- 图鉴 / 外观 / 转生 ---- */
  openCodex(ctx) {
    codexCtx = ctx === 'xp' ? 'xp' : 'coin';
    audio.unlock(); audio.click();
    view = 'codex';
    ui.openCodex();
  },
  closeCodex() {
    ui.closeSheet();
    if (codexCtx === 'xp') { view = 'xp'; ui.setScreen('xp'); ui.refreshXpHub(); }
    else { view = 'coin'; ui.setScreen('coin'); ui.refreshCoinHub(); }
  },
  openThemeShop(ctx) {
    themeCtx = ctx === 'xp' ? 'xp' : 'coin';
    audio.unlock(); audio.click();
    view = 'themes';
    ui.openThemes();
  },
  closeThemes() {
    ui.closeSheet();
    if (themeCtx === 'xp') { view = 'xp'; ui.setScreen('xp'); ui.refreshXpHub(); }
    else { view = 'coin'; ui.setScreen('coin'); ui.refreshCoinHub(); }
  },
  buyTheme(id) {
    const kind = themeCtx;
    const save = kind === 'xp' ? xpSave : coinSave();
    const r = buyThemeAction(save, id, kind);
    if (r.ok) { audio.unlock(); if (kind === 'xp') persistXp(); else persistCoin(); previewKey = ''; rebuildPreview(kind, true); }
    else audio.deny();
    ui.toast(r.msg);
    ui.openThemes();
  },
  chooseTheme(id) {
    const kind = themeCtx;
    const save = kind === 'xp' ? xpSave : coinSave();
    const r = selectThemeAction(save, id);
    if (r.ok) { audio.theme(); if (kind === 'xp') persistXp(); else persistCoin(); previewKey = ''; rebuildPreview(kind, true); }
    else audio.deny();
    ui.toast(r.msg);
    ui.openThemes();
  },
  askRebirth() {
    const cs = coinSave();
    const rb = rebirthOf(cs);
    if (!rb.can) { audio.deny(); ui.toast(rb.why); return; }
    const next = rb.tickets + 1;
    ui.askConfirm({
      title: `转生田契 · 第 ${next} 张？`,
      text: `转生会清空当前存档的草币、工具 / 属性 / 田地解锁 / 道具栏与技能树，但保留统计、成就、图鉴、外观与已有田契。转生后永久获得：草币收益 +${next * 20}%、割力 +${next * 10}%、攻速 +${next * 5}%${rb.tickets === 0 ? '；首次转生立即赠送 10 万草币和「田契金穗」田皮，并保留迷你田 / 小田解锁' : ''}。`,
      ok: '确认转生', danger: true,
      onOk: () => {
        const r = rebirthAction(cs);
        if (!r.ok) { audio.deny(); ui.toast(r.msg); return; }
        audio.rebirth();
        persistCoin();
        previewKey = '';
        rebuildPreview('coin', true);
        ui.refreshCoinHub(); ui.refreshStart();
        ui.toast(r.msg);
      }
    });
  },
  useItemSlot(slotIdx, dir) {
    const S = game.state;
    if (!S.active || !S.run) return { ok: false, msg: '当前不在对局中' };
    if (S.run.challenge && S.run.challenge.noItems) {
      audio.deny();
      const msg = '本工坊挑战禁用一次性道具';
      ui.toast(msg);
      return { ok: false, msg };
    }
    const kind = S.mode;
    const save = kind === 'xp' ? xpSave : coinSave();
    const bar = Array.isArray(save.itemBar) ? save.itemBar : [];
    const id = bar[slotIdx];
    if (slotIdx >= (save.barSlots || 3)) {
      audio.deny();
      const msg = `道具栏 ${slotIdx + 1} 格尚未解锁，去商店扩容`;
      ui.toast(msg);
      return { ok: false, msg };
    }
    if (!id) {
      audio.deny();
      const msg = `道具栏 ${slotIdx + 1} 格为空，去商店买道具并放进来`;
      ui.toast(msg);
      return { ok: false, msg };
    }
    const item = findItem(id);
    if (!((save.items && save.items[id]) > 0)) {
      audio.deny();
      const msg = `${item.name} 用完了，去商店补货`;
      ui.toast(msg);
      return { ok: false, msg };
    }
    if (id === 'mower' && !dir) {
      if (aiming && aiming.slot === slotIdx) {
        aiming = null; ui.toast('已取消选方向'); ui.updateHud();
        return { ok: false, msg: '已取消选方向' };
      }
      aiming = { slot: slotIdx, id };
      ui.toast('选择方向：按方向键 / 推摇杆');
      ui.updateHud();
      return { ok: true, msg: '等待选择方向', aiming: true };
    }
    aiming = null;
    const r = game.useItem(save, slotIdx, dir);
    if (r.ok) { audio.buy(); if (kind === 'xp') persistXp(); else persistCoin(); } else audio.deny();
    ui.toast(r.msg);
    ui.updateHud();
    return r;
  },

  /* ---- 技能树（工具 Lv52 · 3 路 × 17 节点 + 6/12/17 特性二选一 + 终极节点） ---- */
  skillTarget() {
    const save = skillCtx === 'xp' ? xpSave : coinSave();
    return { ctx: skillCtx, toolId: skillTool, save };
  },
  openSkillTree(ctx, toolId) {
    const c = ctx === 'xp' ? 'xp' : 'coin';
    const save = c === 'xp' ? xpSave : coinSave();
    let tid = toolId;
    if (!tid) tid = c === 'xp' ? (xpSave.tool || 'sickle') : (coinSave().tool || 'sickle');
    /* 只有在存档里已解锁（有等级）的工具才允许进技能树 */
    const okTool = c === 'xp' ? (xpSave.unlocked[tid] || tid === (xpSave.tool || 'sickle')) : !!save.unlocked[tid];
    if (!okTool) { audio.deny(); ui.toast('这把工具还没解锁'); return; }
    skillCtx = c; skillTool = tid;
    audio.unlock(); audio.click();
    view = 'skill';
    ui.openSkillTree();
  },
  lightSkill(path, index, choice) {
    const save = skillCtx === 'xp' ? xpSave : coinSave();
    const r = lightSkillAction(save, skillTool, path, index, choice);
    if (r.ok) {
      if (skillCtx === 'xp') persistXp(); else persistCoin();
      audio.buy();
    } else audio.deny();
    ui.toast(r.msg);
    ui.openSkillTree();
    return r;
  },
  resetSkill() {
    const save = skillCtx === 'xp' ? xpSave : coinSave();
    const r = resetSkillAction(save, skillTool);
    if (r.ok) {
      if (skillCtx === 'xp') persistXp(); else persistCoin();
      audio.buff();
    }
    ui.toast(r.msg);
    ui.openSkillTree();
    return r;
  },
  closeSkillTree() {
    ui.closeSheet();
    if (skillCtx === 'xp') { if (shopCtx === 'xp' && view === 'skill') { view = 'shop'; ui.setScreen('shop'); ui.refreshShop(); } else G.showXpHub(); }
    else if (view === 'skill') { view = 'coin'; ui.setScreen('coin'); ui.refreshCoinHub(); }
  },

  /* ---- 统计与成就 ---- */
  openStats(ctx) {
    statsCtx = ctx === 'xp' ? 'xp' : 'coin';
    audio.unlock(); audio.click();
    view = 'stats';
    ui.openStats();
  },
  closeStats() {
    ui.closeSheet();
    if (statsCtx === 'xp') { view = 'xp'; ui.setScreen('xp'); ui.refreshXpHub(); }
    else { view = 'coin'; ui.setScreen('coin'); ui.refreshCoinHub(); }
  },

  /* ---- 工具自带基础动作（右键 / 空格 / HUD 按钮） ---- */
  toolActionInfo() { return game.toolActionInfo ? game.toolActionInfo() : null; },
  useToolAction() {
    const r = game.useToolAction();
    if (!r.ok) { audio.deny(); ui.toast(r.msg); } else { audio.unlock(); ui.toast(r.msg); }
    ui.updateHud();
    return r;
  },

  /* ---- 草王词缀核心镶嵌（设施面板内） ---- */
  coresInfo() {
    return {
      cores: Object.keys(CORE_BONUS).map(id => ({ id, ...CORE_BONUS[id], count: (meta.cores && meta.cores[id]) || 0 })),
      sockets: (meta.sockets || []).map((id, idx) => ({ idx, id, ...(CORE_BONUS[id] || {}) })),
      max: MAX_SOCKETS
    };
  },
  socketCore(id) {
    const r = socketCores(meta, id);
    if (r.ok) { persistMeta(); audio.equip && audio.equip(); } else audio.deny();
    ui.toast(r.msg);
    if (ui.refreshFacilities) ui.refreshFacilities();
    return r;
  },
  unsocketCore(idx) {
    const r = unsocketCore(meta, Number(idx));
    if (r.ok) { persistMeta(); audio.click && audio.click(); } else audio.deny();
    ui.toast(r.msg);
    if (ui.refreshFacilities) ui.refreshFacilities();
    return r;
  },

  /* ---- 称号与新手引导 ---- */
  titleInfo() {
    const cur = titleOf(meta);
    const unlocked = Array.isArray(meta.titles) ? meta.titles : [];
    return {
      current: cur,
      list: TITLES.map(t => ({ id: t.id, name: t.name, icon: t.icon, desc: t.desc, done: unlocked.includes(t.id), on: cur && cur.id === t.id }))
    };
  },
  setTitle(id) {
    if (id !== '' && !(meta.titles || []).includes(id)) { audio.deny(); return { ok: false, msg: '该称号尚未解锁' }; }
    meta.title = id || '';
    persistMeta();
    audio.equip && audio.equip();
    ui.toast(id ? `已佩戴称号：${titleOf(meta).icon} ${titleOf(meta).name}` : '已卸下称号');
    ui.refreshStart(); ui.refreshCoinHub();
    if (ui.getSheetType() === 'stats') ui.openStats();
    return { ok: true, msg: '已切换称号' };
  },
  guideInfo() {
    const g = meta.guide || { step: 0, done: false, off: false };
    const cs = coinSave();
    return {
      active: guideActive(meta), off: !!g.off, done: !!g.done, step: g.step, total: GUIDE_STEPS.length,
      pending: Math.max(0, Math.floor(Number(g.pending) || 0)),
      claimable: Math.max(0, Math.floor(Number(g.pending) || 0)) > 0,
      steps: GUIDE_STEPS.map((s, i) => ({
        idx: i, name: s.name, hint: s.hint, reward: s.reward,
        done: i < g.step, current: guideActive(meta) && i === g.step,
        ready: i === g.step && guideProgressValue(meta, i, cs)
      }))
    };
  },
  claimGuideReward() {
    const r = claimGuideReward(meta, coinSave());
    if (r.ok) { persistMeta(); persistCoin(); audio.orderClaim && audio.orderClaim(); } else audio.deny();
    ui.toast(r.msg);
    ui.refreshStart(); ui.refreshCoinHub();
    return r;
  },
  setGuideOff(off) {
    if (!meta.guide) meta.guide = { step: 0, done: false, off: false };
    meta.guide.off = !!off;
    persistMeta();
    audio.click && audio.click();
    ui.toast(off ? '已关闭新手引导（可在说明里重新开启）' : '已重新开启新手引导');
    ui.refreshStart(); ui.refreshCoinHub();
    return { ok: true, off: meta.guide.off };
  },

  /* ---- 主动技能（HUD 技能按钮 / 键盘 E） ---- */
  useSkill() {
    const r = game.useSkill();
    if (!r.ok) { audio.deny(); ui.toast(r.msg); } else { audio.unlock(); ui.toast(r.msg); }
    ui.updateHud();
    return r;
  },

  choose(i) {
    const ok = game.chooseUpgrade(i);
    if (!ok) return;
    if (!game.paused) ui.closeSheet();
    else ui.showLevelUp(game.choices, game.state.run.level);
  },

  openPause() {
    if (!game.state.active) return;
    aiming = null;
    game.block('pause');
    ui.openPause();
  },
  resume() {
    game.unblock('pause');
    ui.closeSheet();
  },
  requestEnd() {
    const S = game.state;
    if (!S.active) return;
    game.block('confirm');
    const done = () => { game.blocks.delete('confirm'); game.blocks.delete('pause'); };
    if (S.mode === 'coin') {
      ui.askConfirm({
        title: '现在收工？', text: `提前收工没有 +${Math.round(CLEAR_BONUS_RATE * 100)}% 清场奖励，已经割到的草币会照常入账并保存到当前存档。`, ok: '收工结算',
        onCancel: done,
        onOk: () => { done(); game.finish('manual'); }
      });
    } else {
      ui.askConfirm({
        title: '放弃本局？', text: '放弃后不计入纪录，也不获得星屑。', ok: '放弃本局', danger: true,
        onCancel: done,
        onOk: () => { done(); game.unblock('levelup'); game.finish('abandon'); }
      });
    }
  },
  retry() {
    const mode = lastResult && lastResult.mode === 'xp' ? 'xp' : 'coin';
    const wsId = lastResult && lastResult.customMapId;
    disposeRunField();
    ui.closeSheet();
    if (mode === 'xp') G.startXp();
    else if (wsId && workshopMap(meta, wsId)) { workshopRun = wsId; beginRun('coin'); }
    else G.startCoin();
  },
  backToHub() {
    const mode = lastResult && lastResult.mode === 'xp' ? 'xp' : 'coin';
    ui.closeSheet(); disposeRunField(); leaveRun(); lastResult = null;
    if (mode === 'xp') G.showXpHub(); else G.showCoinHub();
  },

  clearAllSaves() {
    clearAllSaves();
    settings = loadSettings();
    xpSave = loadXpSave();
    meta = loadMeta(); ensureOrders(meta); workshopRun = null;
    for (const s of COIN_SLOTS) coinSaves[s.id] = loadCoinSave(s.id);
    activeSlotId = settings.coinSlot;
    audio.setEnabled(settings.sfx); audio.setVolume(settings.volume);
    applyQuality();
    applyAccessibility();
    skillCtx = 'coin'; skillTool = coinSave().tool; statsCtx = 'coin'; themeCtx = 'coin'; codexCtx = 'coin';
    ui.closeSheet();
    leaveRun();
    disposePreview();
    rebuildPreview('coin', true);
    view = 'start';
    ui.setScreen('start');
    ui.refreshStart();
    ui.toast('已清空全部存档');
  }
};

const ui = createUi(G);

/* ---------- 相机 ---------- */
function updateCamera(dt) {
  camTime += dt;
  const running = !!runField;
  if (running) {
    camFocus.x += (player.pos.x - camFocus.x) * Math.min(1, dt * 7);
    camFocus.z += (player.pos.z - camFocus.z) * Math.min(1, dt * 7);
    const W = runField.W;
    const y = 9.2 + W * 0.17;
    const back = 7.4 + W * 0.11;
    let sx = 0, sy = 0;
    if (shakeT > 0) { shakeT = Math.max(0, shakeT - dt); const k = shakeT * 2.2; sx = (Math.random() - 0.5) * k; sy = (Math.random() - 0.5) * k; }
    camera.position.set(camFocus.x + sx, y + sy, camFocus.z + back);
    camera.lookAt(camFocus.x, 0.5, camFocus.z - 0.6);
  } else {
    const W = previewField ? previewField.W : 36;
    orbitAngle += dt * 0.1;
    const R = W * 0.5 + 10.5;
    const h = W * 0.24 + 8.5;
    camera.position.set(Math.sin(orbitAngle) * R, h, Math.cos(orbitAngle) * R);
    camera.lookAt(0, 0.4, 0);
  }
}

/* ---------- 主循环 ---------- */
const moveTmp = { x: 0, z: 0, mag: 0 };
let gpPrev = [];
function pollGamepad() {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let pad = null;
  for (const p of pads || []) if (p && p.connected) { pad = p; break; }
  if (!pad) { gpPrev = []; return null; }
  const ax = pad.axes || [], bt = pad.buttons || [];
  const pressed = i => !!(bt[i] && bt[i].pressed);
  const edge = (i, fn) => { if (pressed(i) && !gpPrev[i]) fn(); gpPrev[i] = pressed(i); };
  edge(0, () => G.useSkill());
  edge(1, () => G.useItemSlot(0));
  edge(2, () => G.useItemSlot(1));
  edge(3, () => G.useItemSlot(2));
  edge(9, () => G.openPause());
  const lx = Math.abs(ax[0] || 0) > 0.2 ? ax[0] : 0;
  const ly = Math.abs(ax[1] || 0) > 0.2 ? ax[1] : 0;
  const mag = Math.min(1, Math.hypot(lx, ly));
  if (mag > 0.15) return { x: lx, z: ly, mag };
  return null;
}
function tick(dt) {
  const S = game.state;
  if (S.active) {
    input.getMove(moveTmp);
    const gm = pollGamepad();
    if (gm) { moveTmp.x = gm.x; moveTmp.z = gm.z; moveTmp.mag = gm.mag; }
    if (aiming && moveTmp.mag > 0.35 && (Math.abs(moveTmp.x) + Math.abs(moveTmp.z) > 1e-4)) {
      const a = aiming; aiming = null;
      G.useItemSlot(a.slot, { x: moveTmp.x, z: moveTmp.z });
    }
    game.step(dt, moveTmp);
    if (moveTmp.mag > 0.15 && !game.paused && audio.rustle) audio.rustle();
    player.group.position.set(player.pos.x, 0, player.pos.z);
    /* 朝向移动方向 / 静止时保持 */
    if (moveTmp.mag > 0.01 && moveTmp.x * moveTmp.x + moveTmp.z * moveTmp.z > 1e-4 && !game.paused) {
      const ty = Math.atan2(moveTmp.x, moveTmp.z);
      let d = ty - player.group.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      player.group.rotation.y += d * Math.min(1, dt * 14);
    }
    player.update(dt, moveTmp.mag > 0.01 && !game.paused && S.active);
    if (S.active && S.run) {
      ui.updateHud();
      if (S.run.combo >= 80 && Math.random() < 0.2) shakeT = Math.max(shakeT, settings.shake ? 0.12 * ((settings.vibration ?? 100) / 100) : 0);
    }
  } else {
    if (previewField) previewField.update(dt);
    else if (runField) runField.update(dt);
    if (runField) player.update(dt, false);
  }
  fx.update(dt);
}
let lastCamNow = 0;
function render(dt) {
  /* 渲染循环不传参：用真实帧间隔驱动镜头，避免把固定步长余量（0~1）当成秒导致背景草田疯转 */
  const now = performance.now();
  let d = dt;
  if (d === undefined) {
    d = lastCamNow ? (now - lastCamNow) / 1000 : 1 / 60;
    d = Math.min(d, 0.1);
  }
  lastCamNow = now;
  updateCamera(d);
  renderer.render(scene, camera);
}
const loop = createLoop({ tick, render });
loop.start();

window.addEventListener('resize', () => {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qParams.pixelRatioCap));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state.active && !game.paused) {
    /* 切后台自动暂停 */
    if (view === 'hud') G.openPause();
  }
});

/* ---------- 初始界面 ---------- */
applyAccessibility();
rebuildPreview('coin', true);
ui.setScreen('start');
ui.refreshStart();

/* ================= 调试 / 测试入口 ================= */
function step(n, move) {
  for (let i = 0; i < (n || 1); i++) {
    game.step(TICK_DT, move || { x: 0, z: 0, mag: 0 });
    if (!game.state.active) break;
  }
  player.group.position.set(player.pos.x, 0, player.pos.z);
  fx.update(0);
  ui.updateHud();
  return game.state.active;
}
function sync() {
  player.group.position.set(player.pos.x, 0, player.pos.z);
  if (!game.state.active) {
    if (previewField) previewField.update(1 / 30);
    else if (runField) runField.update(1 / 30);
  }
  fx.update(1 / 30);
  ui.updateHud();
  render(1 / 30);
}
const _v = new THREE.Vector3();
function worldToScreen(x, y, z) {
  _v.set(x, y, z).project(camera);
  return { x: (_v.x * 0.5 + 0.5) * window.innerWidth, y: (-_v.y * 0.5 + 0.5) * window.innerHeight };
}

window.GRASS = {
  THREE, renderer, scene, camera, player, fx, audio, loop, game, ui, G,
  gpuName, softwareGL, props: PROPS, items: ITEMS, createPropMesh,
  api: {
    step, sync, choose: i => G.choose(i), choices: () => game.choices || [],
    teleport(x, z) {
      player.pos.x = x; player.pos.z = z;
      player.group.position.set(x, 0, z);
      camFocus.x = x; camFocus.z = z;
    },
    finish: reason => game.finish(reason),
    toMenu() {
      ui.closeSheet(); disposeRunField(); leaveRun(); lastResult = null;
      G.showStart();
    },
    showStart: () => G.showStart(),
    showCoinHub: () => G.showCoinHub(),
    showXpHub: () => G.showXpHub(),
    openShop: ctx => G.openShop(ctx),
    closeShop: () => G.closeShop(),
    startCoin: () => G.startCoin(),
    startXp: () => G.startXp(),
    retry: () => G.retry(),
    backToHub: () => G.backToHub(),
    selectSlot: id => G.selectSlot(id),
    clearSlot: id => G.askClearSlot(id),
    setXpOpt: (k, v) => G.setXpOpt(k, v),
    setSetting: (k, v) => G.setSetting(k, v),
    buyTool: id => G.buyTool(id),
    equipTool: id => G.equipTool(id),
    buyAttr: id => G.buyAttr(id),
    buyMap: id => G.buyMap(id),
    xpTool: id => G.xpTool(id),
    buyItem: id => G.buyItem(id),
    assignItem: (id, slot) => G.assignItem(id, slot),
    useItemSlot: (slot, dir) => G.useItemSlot(slot, dir),
    aimingState: () => G.aimingState(),
    openPause: () => G.openPause(),
    resume: () => G.resume(),
    requestEnd: () => G.requestEnd(),
    confirmOk: () => G.confirmOk ? G.confirmOk() : null,
    confirmCancel: () => G.confirmCancel ? G.confirmCancel() : null,
    openSettings: () => ui.openSettings(),
    openAbout: () => ui.openAbout(),
    openGuide: () => ui.openGuide(),
    closeSheet() { if (ui.getSheetType() === 'pause') G.resume(); else ui.closeSheet(); },
    clearAllSaves: () => G.clearAllSaves(),
    buffs: () => game.activeBuffs(),
    updateHud: () => ui.updateHud(),
    worldToScreen,
    /* V0.1.1.2 新增测试入口 */
    useSkill: () => G.useSkill(),
    activeSkill: () => game.activeSkill(),
    combosNow: () => game.combosNow().map(c => c.id),
    lightSkill: (toolId, path, index, choice) => {
      const save = coinSave();
      const r = lightSkillAction(save, toolId, path, index, choice);
      if (r.ok) persistCoin();
      return r;
    },
    lightSkillXp: (toolId, path, index, choice) => {
      const r = lightSkillAction(xpSave, toolId, path, index, choice);
      if (r.ok) persistXp();
      return r;
    },
    resetSkills: toolId => {
      const r = resetSkillAction(coinSave(), toolId);
      if (r.ok) persistCoin();
      return r;
    },
    openSkillTree: (ctx, toolId) => G.openSkillTree(ctx, toolId),
    closeSkillTree: () => G.closeSkillTree(),
    openStats: ctx => G.openStats(ctx),
    closeStats: () => G.closeStats(),
    skillView: () => requireSkillView(),
    unlockToolDebug: (toolId, lv) => { /* 测试辅助：直接设置金币存档工具等级 */ const cs = coinSave(); cs.unlocked[toolId] = true; cs.tools[toolId] = lv; persistCoin(); return cs.tools[toolId]; },
    persist: () => { persistCoin(); persistXp(); },
    setQuality: v => { G.setSetting('quality', v); return { setting: settings.quality, effective: effectiveQuality, params: qParams }; },
    qualityInfo: () => ({ setting: settings.quality, effective: effectiveQuality, params: qParams, softwareGL, touch: isTouchDevice() }),
    /* V0.1.2.1 新增测试 / 调试入口 */
    openCodex: ctx => G.openCodex(ctx),
    closeCodex: () => G.closeCodex(),
    codexView: ctx => codexView(ctx === 'xp' ? xpSave : coinSave()),
    openThemes: ctx => G.openThemeShop(ctx),
    closeThemes: () => G.closeThemes(),
    buyTheme: id => G.buyTheme(id),
    chooseTheme: id => G.chooseTheme(id),
    rebirthInfo: () => rebirthOf(coinSave()),
    reborn: () => { const r = rebirthAction(coinSave()); if (r.ok) { persistCoin(); previewKey = ''; rebuildPreview('coin', true); ui.refreshCoinHub(); ui.refreshStart(); } return r; },
    buyBarSlot: () => G.buyBarSlot(),
    toggleAutoDouble: () => G.toggleAutoDouble(),
    barSlotInfo: () => barSlotActionInfo(coinSave(), 'coin'),
    spawnBossDebug: () => game.state.field && game.state.field.spawnBoss ? game.state.field.spawnBoss() : null,
    /* V0.1.3 新增测试 / 调试入口 */
    meta: () => meta,
    persistMeta: () => persistMeta(),
    perksInfo: () => G.perksInfo(),
    openSpirits: () => G.openSpirits(),
    closeSpirits: () => ui.closeSheet(),
    spiritList: () => G.spiritList(),
    upgradeSpirit: (id, pay) => G.upgradeSpirit(id, pay),
    openFacilities: () => G.openFacilities(),
    closeFacilities: () => ui.closeSheet(),
    facilityList: () => G.facilityList(),
    buyFacility: id => G.buyFacility(id),
    openOrders: () => G.openOrders(),
    closeOrders: () => ui.closeSheet(),
    ordersInfo: () => G.ordersInfo(),
    claimOrder: i => G.claimOrder(i),
    refreshOrders: () => G.refreshOrders(),
    openWorkshop: () => G.openWorkshop(),
    closeWorkshop: () => ui.closeSheet(),
    workshopInfo: () => G.workshopInfo(),
    saveWorkshop: raw => G.saveWorkshopMap(raw),
    deleteWorkshop: id => G.deleteWorkshopMap(id),
    encodeWorkshop: id => G.encodeWorkshop(id),
    decodeWorkshop: code => G.decodeWorkshop(code),
    importWorkshop: code => G.importWorkshopCode(code),
    startWorkshop: id => G.startWorkshop(id),
    secretPortal: () => G.spawnSecretDebug(),
    secretStart: type => G.startSecretDebug(type),
    chooseSecret: i => G.chooseSecret(i),
    secretState: () => (game.state.run ? game.state.run.secret : null),
    /* V0.1.3.10 新增测试 / 调试入口 */
    toolActionInfo: () => G.toolActionInfo(),
    useToolAction: () => G.useToolAction(),
    coresInfo: () => G.coresInfo(),
    socketCore: id => G.socketCore(id),
    unsocketCore: idx => G.unsocketCore(idx),
    titleInfo: () => G.titleInfo(),
    setTitle: id => G.setTitle(id),
    guideInfo: () => G.guideInfo(),
    setGuideOff: off => G.setGuideOff(off),
    claimGuideReward: () => G.claimGuideReward(),
    finishRun: reason => game.finish(reason || 'early'),
    startChallenge: mapId => { workshopRun = mapId; ui.closeSheet(); beginRun('coin'); return true; }
  },
  get settings() { return settings; },
  get meta() { return meta; },
  get coinSave() { return coinSave(); },
  get xpSave() { return xpSave; },
  get lastResult() { return lastResult; },
  get previewField() { return previewField; },
  get runField() { return runField; },
  get logicPos() { return player.pos; },
  get confirmInfo() { return null; },
  get quality() { return { setting: settings.quality, effective: effectiveQuality, params: qParams, softwareGL, touch: isTouchDevice() }; },
  get qParams() { return qParams; },
  get skillState() { return { ctx: skillCtx, toolId: skillTool }; },
  get statsCtx() { return statsCtx; },
  get themeState() { return { ctx: themeCtx, theme: (themeCtx === 'xp' ? xpSave : coinSave()).theme }; }
};

/* 技能树视图（ui 与测试共用） */
function requireSkillView() {
  const save = skillCtx === 'xp' ? xpSave : coinSave();
  return skillTreeView(save, skillTool);
}
window.GRASS.skillView = () => requireSkillView();
window.GRASS.TOOLS = TOOLS;
window.GRASS.skillFeatureOf = skillFeatureOf;
window.GRASS.skillTreeView = skillTreeView;

/* confirmOk / confirmCancel 由 ui 闭包持有，这里通过按钮触发更可靠 */
window.GRASS.api.confirmOk = () => { const b = document.querySelector('#sheet [data-act="confirm-ok"]'); if (b) b.click(); };
window.GRASS.api.confirmCancel = () => { const b = document.querySelector('#sheet [data-act="confirm-cancel"]'); if (b) b.click(); };
