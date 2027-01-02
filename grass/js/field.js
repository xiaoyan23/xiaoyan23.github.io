/* 割草 · 草田：整片草丛用单个 InstancedBufferGeometry + 自定义 ShaderMaterial 绘制
   （风摆、割倒贴地、割后变草茬、发光草、远处雾化都在顶点/片元着色器里完成）。
   JS 侧维护每株草的硬度、累计伤害与倒伏动画；另建一组有独立低模造型的「道具草」。 */
import * as THREE from 'three';
import { KINDS, PROPS, PROP_DENSITY, KING } from './config.js';

export const MAX_TUFTS = 12000;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* 草株网格布局：草越大株距越宽；总株数封顶 MAX_TUFTS */
export function computeLayout(mapW, sizeMul) {
  let spacing = Math.max(0.34, 0.5 * Math.pow(sizeMul, 0.6));
  let cols = Math.floor(mapW / spacing);
  if (cols * cols > MAX_TUFTS) {
    spacing = mapW / Math.sqrt(MAX_TUFTS);
    cols = Math.floor(mapW / spacing);
  }
  cols = Math.max(4, cols);
  return { spacing, cols, rows: cols };
}

/* 一株草 = 3 片叶 × 2 段，共 18 顶点 12 三角 */
function buildTemplate() {
  const pos = [];
  const idx = [];
  const bladeAngles = [0.2, 1.25, 2.3];
  const rowsT = [0, 0.55, 1.0];
  const rowsW = [0.095, 0.062, 0.016];
  const baseOff = [[0, 0], [0.07, 0.05], [-0.06, 0.06]];
  for (let b = 0; b < 3; b++) {
    const a = bladeAngles[b];
    const ux = -Math.sin(a), uz = Math.cos(a);
    const bx = baseOff[b][0], bz = baseOff[b][1];
    const base = pos.length / 3;
    for (let r = 0; r < 3; r++) {
      const t = rowsT[r], w = rowsW[r] * 0.5;
      pos.push(bx + ux * (-w), t, bz + uz * (-w));
      pos.push(bx + ux * (w), t, bz + uz * (w));
    }
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    idx.push(base + 2, base + 3, base + 4, base + 4, base + 3, base + 5);
  }
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx) };
}

const VERT = /* glsl */`
uniform float uTime;
uniform float uWind;
attribute vec2 iPos;
attribute vec4 iData;   /* x=scale, y=rot, z=tint, w=kind */
attribute float iCut;
attribute float iPhase;
varying float vT;
varying float vTint;
varying float vKind;
varying float vCut;
varying float vFogZ;
void main() {
  float s = iData.x;
  float rot = iData.y;
  float c = iCut;
  float t = position.y;
  float sway = (sin(uTime * 1.7 + iPhase + iPos.x * 0.33 + iPos.y * 0.21) * 0.11
              + sin(uTime * 3.1 + iPhase * 1.9 + iPos.x * 0.7) * 0.035) * uWind;
  float hMul = mix(1.0, 0.16, c);
  vec3 q;
  q.x = position.x * s * (1.0 - 0.28 * c);
  q.z = position.z * s + (sway * t * t + c * 0.55 * t * t) * s * 1.6;
  q.y = t * s * hMul + 0.01;
  float cr = cos(rot), sr = sin(rot);
  vec3 w;
  w.x = q.x * cr + q.z * sr + iPos.x;
  w.z = -q.x * sr + q.z * cr + iPos.y;
  w.y = q.y;
  vec4 mv = viewMatrix * vec4(w, 1.0);
  vFogZ = -mv.z;
  vT = t; vTint = iData.z; vKind = iData.w; vCut = c;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */`
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uTime;
uniform vec3 uTheme;
varying float vT;
varying float vTint;
varying float vKind;
varying float vCut;
varying float vFogZ;
void main() {
  vec3 base, tip;
  float glow = 0.0;
  float shimmer = 0.0;
  if (vKind < 0.5)       { base = vec3(0.05, 0.20, 0.08); tip = vec3(0.25, 0.62, 0.20); }
  else if (vKind < 1.5)  { base = vec3(0.08, 0.26, 0.08); tip = vec3(0.50, 0.80, 0.25); }
  else if (vKind < 2.5)  { base = vec3(0.04, 0.14, 0.16); tip = vec3(0.24, 0.54, 0.52); }
  else if (vKind < 3.5)  { base = vec3(0.40, 0.27, 0.04); tip = vec3(1.00, 0.85, 0.32); glow = 1.0; }
  else if (vKind < 4.5)  { base = vec3(0.14, 0.08, 0.26); tip = vec3(0.68, 0.50, 0.95); }
  else if (vKind < 5.5)  { base = vec3(0.06, 0.18, 0.24); tip = vec3(0.55, 0.86, 0.98); shimmer = 1.0; }
  else if (vKind < 6.5)  { base = vec3(0.20, 0.06, 0.04); tip = vec3(0.72, 0.30, 0.16); }
  else                   { base = vec3(0.24, 0.22, 0.12); tip = vec3(1.00, 0.96, 0.78); glow = 1.4; }
  float k = smoothstep(0.0, 1.0, vT);
  vec3 col = mix(base, tip, k);
  col *= 0.80 + vTint * 0.40;
  vec3 straw = mix(vec3(0.46, 0.42, 0.20), vec3(0.74, 0.68, 0.38), k);
  if (glow > 0.9) straw = vec3(0.92, 0.78, 0.34);
  float cAmt = glow > 0.9 ? 0.50 : 0.82;
  col = mix(col, straw, vCut * cAmt);
  if (glow > 0.0) col += vec3(0.30, 0.22, 0.04) * glow * (0.5 + 0.5 * sin(uTime * 4.0 + vTint * 30.0)) * (1.0 - vCut * 0.6);
  if (shimmer > 0.0) col += vec3(0.10, 0.16, 0.20) * (0.5 + 0.5 * sin(uTime * 5.0 + vTint * 24.0 + vT * 6.0)) * (1.0 - vCut);
  col *= 0.68 + 0.45 * k;
  col *= uTheme;
  float fogF = smoothstep(uFogNear, uFogFar, vFogZ);
  col = mix(col, uFogColor, fogF);
  gl_FragColor = vec4(col, 1.0);
}
`;

export const FOG_COLOR = 0x0c1512;

/* ---------- 道具草的独立低模建模（每种造型不同） ---------- */
function lam(c) { return new THREE.MeshLambertMaterial({ color: c, flatShading: true }); }

export function createPropMesh(propDef) {
  const g = new THREE.Group();
  g.userData.prop = propDef.id;
  const col = propDef.color;
  const mMain = lam(col);
  const mDark = lam(new THREE.Color(col).multiplyScalar(0.45).getHex());
  const mLight = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: col, emissiveIntensity: 0.35, flatShading: true });
  const body = new THREE.Group();               /* 会自转 / 摆动的部分 */
  g.add(body);
  g.userData.body = body;
  g.userData.spin = 0;
  g.userData.parts = [];

  if (propDef.id === 'rush') {
    /* 疾风草：一根青绿长茎 + 三叶风车 */
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.72, 5), mDark);
    stem.position.y = 0.36; body.add(stem);
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), mLight);
    hub.position.y = 0.74; body.add(hub);
    const wheel = new THREE.Group(); wheel.position.y = 0.74; body.add(wheel);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.02), i === 0 ? mLight : mMain);
      blade.position.set(Math.sin(i * 2.094) * 0.2, 0.05 + Math.cos(i * 2.094) * 0.2, 0);
      blade.rotation.z = -i * 2.094 + 0.5;
      blade.rotation.y = 0.35;
      wheel.add(blade);
    }
    g.userData.spin = 5.2; g.userData.wheel = wheel;
  } else if (propDef.id === 'feather') {
    /* 轻羽草：细白茎 + 绒球 + 两片羽毛 */
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.86, 5), mDark);
    stem.position.y = 0.43; body.add(stem);
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), mLight);
    puff.position.y = 0.9; body.add(puff);
    for (const s of [-1, 1]) {
      const fe = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.44, 4), mMain);
      fe.scale.z = 0.3;
      fe.position.set(s * 0.16, 0.62, 0);
      fe.rotation.z = s * 1.05;
      body.add(fe);
    }
    g.userData.spin = 1.1; g.userData.bob = 0.09;
  } else if (propDef.id === 'chili') {
    /* 赤焰椒草：三根红辣椒果 + 火焰尖 + 绿蒂 */
    for (const [ox, oz, tilt, sc] of [[0, 0, 0, 1], [0.13, 0.05, 0.42, 0.78], [-0.11, -0.04, -0.5, 0.7]]) {
      const pod = new THREE.Mesh(new THREE.ConeGeometry(0.11 * sc, 0.52 * sc, 5), mMain);
      pod.position.set(ox, 0.42 * sc + 0.1, oz);
      pod.rotation.z = tilt;
      body.add(pod);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055 * sc, 0.2 * sc, 5), mLight);
      tip.position.set(ox + Math.sin(tilt) * 0.22 * sc, 0.42 * sc + 0.3 * sc, oz);
      tip.rotation.z = tilt; body.add(tip);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.08, 6), mDark);
    cap.position.y = 0.72; body.add(cap);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.34, 5), mDark);
    stem.position.y = 0.17; body.add(stem);
    g.userData.spin = 0.9; g.userData.bob = 0.05;
  } else if (propDef.id === 'fan') {
    /* 巨镰草：底部莲座 + 三片展开的大扇叶 + 金边 */
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.1, 6), mDark);
    base.position.y = 0.05; body.add(base);
    for (let i = 0; i < 3; i++) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.86, 0.05), i === 1 ? mLight : mMain);
      const a = (i - 1) * 0.68;
      leaf.position.set(Math.sin(a) * 0.38, 0.46, Math.cos(a) * 0.12 - 0.06);
      leaf.rotation.z = -a;
      leaf.rotation.x = -0.22;
      body.add(leaf);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.07, 0.07), lam(0xfde68a));
      edge.position.set(Math.sin(a) * 0.38 + Math.sin(a) * 0.02, 0.9, Math.cos(a) * 0.12 - 0.06 - 0.02);
      edge.rotation.z = -a; body.add(edge);
    }
    g.userData.spin = 0.7; g.userData.bob = 0.04;
  } else if (propDef.id === 'wide') {
    /* 扩幅草：低矮阔叶莲座 + 向两侧张开的宽叶 + 中央薄荷绿圆球 */
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.09, 6), mDark);
    base.position.y = 0.045; body.add(base);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.72, 4), i === 0 ? mLight : mMain);
      leaf.scale.set(1.0, 1.0, 0.22);
      leaf.position.set(Math.sin(a) * 0.34, 0.12 + i * 0.05, Math.cos(a) * 0.34);
      leaf.rotation.set(Math.PI / 2 - 0.18, a, 0, 'YXZ');
      body.add(leaf);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.05), lam(0xbbf7d0));
      rim.position.set(Math.sin(a) * 0.6, 0.2 + i * 0.05, Math.cos(a) * 0.6);
      rim.rotation.y = a; body.add(rim);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.36, 5), mDark);
    stem.position.y = 0.22; body.add(stem);
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), mLight);
    orb.position.y = 0.44; body.add(orb);
    g.userData.spin = 1.4; g.userData.bob = 0.06;
  } else {
    /* 招财草：方孔铜钱立在草茎上 */
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.44, 5), mDark);
    stem.position.y = 0.22; body.add(stem);
    const disc = new THREE.Group(); disc.position.y = 0.78; body.add(disc);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.07, 12), mMain);
    rim.rotation.x = Math.PI / 2; disc.add(rim);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.085, 12), mLight);
    inner.rotation.x = Math.PI / 2; disc.add(inner);
    for (let i = 0; i < 4; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.1), mDark);
      bar.position.set(i < 2 ? (i === 0 ? 0.085 : -0.085) : 0, i < 2 ? 0 : (i === 2 ? 0.085 : -0.085), 0);
      disc.add(bar);
    }
    g.userData.spin = 2.4; g.userData.bob = 0.1; g.userData.disc = disc;
  }

  /* 脚下柔光圈：颜色随道具草类型 */
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.5, 24),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06;
  g.add(ring);
  g.userData.ring = ring;
  return g;
}

/* ---------- 草王（V0.1.1.2）：体积 ×2.5 的巨型草王模型（金红巨叶 + 王冠 + 警示光环） ---------- */
export function createBossMesh() {
  const g = new THREE.Group();
  g.userData.boss = true;
  const body = new THREE.Group(); g.add(body); g.userData.body = body;
  const matA = new THREE.MeshLambertMaterial({ color: 0x7c2d12, emissive: 0x7f1d1d, emissiveIntensity: 0.35, flatShading: true });
  const matB = new THREE.MeshLambertMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.45, flatShading: true });
  const matC = new THREE.MeshLambertMaterial({ color: 0xffd75e, emissive: 0xffb300, emissiveIntensity: 0.6, flatShading: true });
  const leaves = [[0, 0.95, 1.0, 0], [0.55, 0.8, 0.85, 0.35], [-0.55, 0.8, 0.85, -0.35], [0.32, 0.62, 0.72, 1.25], [-0.32, 0.62, 0.72, -1.25]];
  for (const [ox, h, sc, tilt] of leaves) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.34 * sc, 1.05 * h, 5), matA);
    leaf.position.set(ox, 0.52 * h, 0.05 * Math.abs(ox));
    leaf.rotation.z = -tilt * 0.9;
    leaf.scale.z = 0.45;
    body.add(leaf);
  }
  const crown = new THREE.Group(); crown.position.y = 1.18; body.add(crown);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 5, 10), matC);
  ring.rotation.x = Math.PI / 2; crown.add(ring);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 4), matB);
    spike.position.set(Math.cos(a) * 0.3, 0.14, Math.sin(a) * 0.3);
    crown.add(spike);
  }
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.86, 28),
    new THREE.MeshBasicMaterial({ color: 0xff4d6d, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  halo.rotation.x = -Math.PI / 2; halo.position.y = 0.06; g.add(halo);
  g.userData.crown = crown; g.userData.halo = halo; g.userData.bossBody = body;
  return g;
}

export function createField({ scene, mapW, sizeMul = 1, yieldMul = 1, mode = 'coin', mapIdx = 1, seed = 20270101,
  regrowMin = 5.5, regrowMax = 9, toughMul = 1, dropMul = 1, propRespawnMin = 26, propRespawnMax = 44,
  densityMul = 1, customGrid = null }) {
  const rng = mulberry32(seed + Math.round(mapW * 37) + Math.round(sizeMul * 100) + mapIdx * 13);
  const baseLayout = computeLayout(mapW, sizeMul);
  const useCustom = typeof customGrid === 'string' && customGrid.length === 144;
  const cols = useCustom ? 12 : baseLayout.cols;
  const rows = useCustom ? 12 : baseLayout.rows;
  const spacing = useCustom ? mapW / (cols + 1.2) : baseLayout.spacing;
  const count = cols * rows;
  const half = mapW / 2;

  const px = new Float32Array(count);
  const pz = new Float32Array(count);
  const scale = new Float32Array(count);
  const kind = new Uint8Array(count);
  const tough = new Float32Array(count);
  const hp = new Float32Array(count);
  const state = new Uint8Array(count);   /* 0 站立 1 倒伏中 2 已割 3 复生中 */
  const animT = new Float32Array(count);
  const regrowAt = new Float32Array(count);
  const cutArr = new Float32Array(count); /* 着色器里的倒伏进度 0~1 */

  const iPos = new Float32Array(count * 2);
  const iData = new Float32Array(count * 4);
  const iPhase = new Float32Array(count);

  /* 种类权重：小田少些硬草，大田多些硬草与稀有草 */
  const weights = KINDS.map((k, i) => {
    if (i <= 1) return k.weight;
    if (i <= 5) return Math.max(2, Math.round(k.weight * (0.7 + mapIdx * 0.16)));
    return Math.max(1, Math.round(k.weight * (0.35 + mapIdx * 0.4)));
  });
  const wSum = weights.reduce((a, b) => a + b, 0);

  const margin = spacing * 0.6;
  const span = mapW - margin * 2;
  const kindCounts = new Array(KINDS.length).fill(0);
  const customPropCells = [];
  const customMechCells = [];
  const customMechChars = 'ghijk';

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const i = gy * cols + gx;
      const jitter = spacing * (useCustom ? 0.18 : 0.75);
      const x = -half + margin + (gx / Math.max(1, cols - 1)) * span + (rng() - 0.5) * jitter;
      const z = -half + margin + (gy / Math.max(1, rows - 1)) * span + (rng() - 0.5) * jitter;
      let k = -1;
      if (useCustom) {
        const ch = customGrid[i];
        if (ch >= '0' && ch <= '7') k = Math.min(KINDS.length - 1, ch.charCodeAt(0) - 48);
        else if (ch >= 'a' && ch <= 'f') {
          const pi = Math.min(PROPS.length - 1, ch.charCodeAt(0) - 97);
          if (PROPS[pi]) customPropCells.push({ x, z, def: PROPS[pi] });
        } else if (customMechChars.indexOf(ch) >= 0) {
          customMechCells.push({ x, z, ch });
        }
      } else {
        let roll = rng() * wSum;
        k = 0;
        for (let j = 0; j < KINDS.length; j++) { if (roll < weights[j]) { k = j; break; } roll -= weights[j]; }
      }
      const rot = rng() * Math.PI * 2;
      const tint = rng();
      const phase = rng() * Math.PI * 2;
      px[i] = x; pz[i] = z;
      iPos[i * 2] = x; iPos[i * 2 + 1] = z;
      if (k < 0) {
        /* 工坊地图的空地 / 道具草格：永久不可割，不渲染草叶 */
        state[i] = 5; scale[i] = 1; kind[i] = 0; tough[i] = 1; hp[i] = 1;
        iData[i * 4] = 1; iData[i * 4 + 1] = rot; iData[i * 4 + 2] = tint; iData[i * 4 + 3] = 0;
        iPhase[i] = phase;
        continue;
      }
      const kd = KINDS[k];
      const baseT = kd.toughMin + Math.floor(rng() * (kd.toughMax - kd.toughMin + 1));
      const t = Math.max(1, Math.round(baseT * toughMul));
      const sc = sizeMul * kd.scaleMul * (0.82 + rng() * 0.42);
      scale[i] = sc; kind[i] = k; tough[i] = t; hp[i] = t;
      kindCounts[k]++;
      iData[i * 4] = sc; iData[i * 4 + 1] = rot; iData[i * 4 + 2] = tint; iData[i * 4 + 3] = k;
      iPhase[i] = phase;
    }
  }

  let totalGrass = useCustom ? kindCounts.reduce((a, b) => a + b, 0) : count;
  let standing = totalGrass;
  let fieldTime = 0;
  let animDirty = false;
  const active = [];        /* 正在倒伏 / 复生的株编号 */
  const pendingRegrow = []; /* 已割、等待复生的株编号（仅经验玩法） */

  /* ---------- 几何体与着色器（V0.1.1.2：草多时按区块拆成多块可做视锥剔除；低画质只渲染约 60% 草叶，逻辑株数不变） ---------- */
  const tpl = buildTemplate();
  const uniforms = {
    uTime: { value: 0 },
    uWind: { value: 1 },
    uFogColor: { value: new THREE.Color(FOG_COLOR) },
    uFogNear: { value: 26 },
    uFogFar: { value: 66 },
    uTheme: { value: new THREE.Vector3(1, 1, 1) }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide
  });
  const qualityDensity = Math.max(0.3, Math.min(1, Number(densityMul) || 1));
  const nChunks = cols >= 32 ? 4 : cols >= 24 ? 2 : 1;
  const chunkCountN = nChunks * nChunks;
  const buckets = Array.from({ length: chunkCountN }, () => []);
  const chunkOf = new Int32Array(count).fill(-1);
  const slotOf = new Int32Array(count).fill(-1);
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      /* 低画质：按确定性哈希筛掉约 40% 的草叶实例（倒伏与收割逻辑仍作用于全部逻辑株） */
      if (qualityDensity < 0.999) {
        const h = (((gx * 73856093) ^ (gy * 19349663)) >>> 0) % 1000;
        if (h / 1000 >= qualityDensity) continue;
      }
      const i = gy * cols + gx;
      if (state[i] === 5) { chunkOf[i] = -1; slotOf[i] = -1; continue; }
      const cxi = Math.min(nChunks - 1, Math.floor(gx * nChunks / cols));
      const cyi = Math.min(nChunks - 1, Math.floor(gy * nChunks / rows));
      const ci = cyi * nChunks + cxi;
      chunkOf[i] = ci; slotOf[i] = buckets[ci].length;
      buckets[ci].push(i);
    }
  }
  const chunks = [];
  const meshes = [];
  for (let ci = 0; ci < chunkCountN; ci++) {
    const ids = buckets[ci];
    if (!ids.length) continue;
    const n = ids.length;
    const cPos = new Float32Array(n * 2);
    const cData = new Float32Array(n * 4);
    const cPhase = new Float32Array(n);
    const cCut = new Float32Array(n);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let s = 0; s < n; s++) {
      const i = ids[s];
      cPos[s * 2] = iPos[i * 2]; cPos[s * 2 + 1] = iPos[i * 2 + 1];
      cData[s * 4] = iData[i * 4]; cData[s * 4 + 1] = iData[i * 4 + 1]; cData[s * 4 + 2] = iData[i * 4 + 2]; cData[s * 4 + 3] = iData[i * 4 + 3];
      cPhase[s] = iPhase[i];
      cCut[s] = cutArr[i];
      const x = cPos[s * 2], z = cPos[s * 2 + 1];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(tpl.pos.slice(), 3));
    geo.setIndex(new THREE.BufferAttribute(tpl.idx.slice(), 1));
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(cPos, 2));
    geo.setAttribute('iData', new THREE.InstancedBufferAttribute(cData, 4));
    const cutAttr = new THREE.InstancedBufferAttribute(cCut, 1);
    cutAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iCut', cutAttr);
    geo.setAttribute('iPhase', new THREE.InstancedBufferAttribute(cPhase, 1));
    geo.instanceCount = n;
    const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
    const hx = (maxX - minX) * 0.5 + 1.6 * sizeMul, hz = (maxZ - minZ) * 0.5 + 1.6 * sizeMul;
    const radius = Math.sqrt(hx * hx + hz * hz + 1.4 * sizeMul * sizeMul);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 0.8 * sizeMul, cz), radius);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = true;
    chunks.push({ geo, mesh, attr: cutAttr, cut: cCut, size: n, dirty: false, center: [cx, cz], radius, ids });
    meshes.push(mesh);
  }
  const chunkByIndex = new Array(chunkCountN).fill(null);
  for (const ch of chunks) chunkByIndex[chunkOf[ch.ids[0]]] = ch;
  function syncCut(i) {
    const ci = chunkOf[i];
    if (ci < 0) return;
    const ch = chunkByIndex[ci];
    if (!ch) return;
    ch.cut[slotOf[i]] = cutArr[i];
    ch.dirty = true;
  }

  /* ---------- 地面与围栏（与草田同生共死） ---------- */
  const group = new THREE.Group();
  for (const m of meshes) group.add(m);

  const matOuter = new THREE.MeshLambertMaterial({ color: 0x0b1410 });
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(mapW + 34, mapW + 34), matOuter);
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.04;
  group.add(outer);

  const matSoil = new THREE.MeshLambertMaterial({ color: 0x172a1d });
  const soil = new THREE.Mesh(new THREE.PlaneGeometry(mapW, mapW), matSoil);
  soil.rotation.x = -Math.PI / 2; soil.position.y = 0;
  group.add(soil);

  const matWood = new THREE.MeshLambertMaterial({ color: 0x8a7450, flatShading: true });
  const matPost = new THREE.MeshLambertMaterial({ color: 0x6f5b3e, flatShading: true });
  const railW = mapW + 0.5, railT = 0.13, railH = 0.16, edge = half + 0.22;
  const rails = [
    [0, edge, railW + railT, railT], [0, -edge, railW + railT, railT],
    [edge, 0, railT, railW + railT], [-edge, 0, railT, railW + railT]
  ];
  for (const [x, z, w, d] of rails) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, railH, d), matWood);
    rail.position.set(x, 0.08, z);
    group.add(rail);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.3), matPost);
    post.position.set(sx * edge, 0.21, sz * edge);
    group.add(post);
  }

  /* ---------- 道具草（随机落点，各有独立模型） ---------- */
  const propGroup = new THREE.Group();
  group.add(propGroup);
  scene.add(group);
  const props = [];
  let activeProps = 0;
  if (useCustom) {
    for (const cp of customPropCells) {
      const def = cp.def;
      const m = createPropMesh(def);
      m.position.set(cp.x, 0, cp.z);
      m.rotation.y = rng() * Math.PI * 2;
      propGroup.add(m);
      props.push({ index: props.length, type: def.id, prop: def, x: cp.x, z: cp.z, mesh: m, active: true, respawnAt: 0, phase: rng() * 6.28 });
    }
    activeProps = props.length;
  } else {
    const propBase = Math.max(3, Math.round(count * PROP_DENSITY));
    const propTarget = Math.max(1, Math.min(160, Math.round(propBase * Math.max(0.2, dropMul))));
    const order = PROPS.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
    const placed = [];
    for (let tries = 0; tries < propTarget * 40 && props.length < propTarget; tries++) {
      const ti = Math.floor(rng() * count);
      if (state[ti] === 5) continue;
      const x = px[ti], z = pz[ti];
      if (Math.abs(x) > half - 1.2 || Math.abs(z) > half - 1.2) continue;
      let ok = true;
      for (const q of placed) { const dx = q.x - x, dz = q.z - z; if (dx * dx + dz * dz < 12) { ok = false; break; } }
      if (!ok) continue;
      placed.push({ x, z });
      const def = PROPS[order[props.length % order.length]];
      const m = createPropMesh(def);
      m.position.set(x, 0, z);
      m.rotation.y = rng() * Math.PI * 2;
      propGroup.add(m);
      props.push({ index: props.length, type: def.id, prop: def, x, z, mesh: m, active: true, respawnAt: 0, phase: rng() * 6.28 });
    }
    activeProps = props.length;
  }

  /* ---------- 工坊机关格（V0.1.3.10）：石墙 / 风道 / 宝箱 / 泉眼 / 毒草 ---------- */
  const walls = [], vents = [], chests = [], springs = [], poisons = [];
  const mechGroup = new THREE.Group();
  group.add(mechGroup);
  if (useCustom && customMechCells.length) {
    for (const mc of customMechCells) {
      const { x, z, ch } = mc;
      if (ch === 'g') {
        const mat = new THREE.MeshLambertMaterial({ color: 0x6b7280, flatShading: true });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.95, 0.72), mat);
        mesh.position.set(x, 0.475, z); mechGroup.add(mesh);
        walls.push({ x, z, r: 0.5, mesh });
      } else if (ch === 'h') {
        const mat = new THREE.MeshLambertMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.55 });
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.05, 20), mat);
        mesh.position.set(x, 0.03, z); mechGroup.add(mesh);
        const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 4), new THREE.MeshLambertMaterial({ color: 0xbae6fd }));
        arrow.position.set(x, 0.5, z); arrow.rotation.x = Math.PI / 2; mechGroup.add(arrow);
        vents.push({ x, z, r: 1.15, mesh, arrow });
      } else if (ch === 'i') {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.5), new THREE.MeshLambertMaterial({ color: 0xb45309, flatShading: true }));
        box.position.set(x, 0.22, z); mechGroup.add(box);
        const lid = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.1, 0.54), new THREE.MeshLambertMaterial({ color: 0xfbbf24, flatShading: true }));
        lid.position.set(x, 0.48, z); mechGroup.add(lid);
        chests.push({ x, z, r: 1.0, opened: false, mesh: box, lid });
      } else if (ch === 'j') {
        const mat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.6 });
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.045, 20), mat);
        mesh.position.set(x, 0.025, z); mechGroup.add(mesh);
        springs.push({ x, z, r: 1.15, mesh });
      } else if (ch === 'k') {
        const mat = new THREE.MeshLambertMaterial({ color: 0x7c3aed, transparent: true, opacity: 0.62 });
        const mesh = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.7, 5), mat);
        mesh.position.set(x, 0.35, z); mechGroup.add(mesh);
        poisons.push({ x, z, r: 1.0, mesh });
      }
    }
  }
  function openChest(idx) {
    const c = chests[idx];
    if (!c || c.opened) return false;
    c.opened = true;
    if (c.lid) { c.lid.position.y = 0.62; c.lid.rotation.z = 0.5; }
    return true;
  }
  function nearestStanding(x, z) {
    let best = -1, bd = Infinity;
    const R = 7;
    for (let i = 0; i < count; i++) {
      if (state[i] !== 0) continue;
      const dx = px[i] - x, dz = pz[i] - z, d = dx * dx + dz * dz;
      if (d < bd && d <= R * R) { bd = d; best = i; }
    }
    return best < 0 ? null : { x: px[best], z: pz[best], index: best };
  }

  /* ---------- 草王（V0.1.1.2）：已割 ≥80% 时由 game 层调用 spawnBoss() 从剩余站立草里刷出 1 株 ---------- */
  let boss = null;
  function flushChunks() {
    for (const ch of chunks) { if (ch.dirty) { ch.attr.needsUpdate = true; ch.dirty = false; } }
  }
  function spawnBoss() {
    if (boss && boss.alive) return boss;
    const cands = [];
    for (let i = 0; i < count; i++) if (state[i] === 0) cands.push(i);
    if (!cands.length) return null;
    let pick = -1;
    for (let tries = 0; tries < 24 && pick < 0; tries++) {
      const i = cands[Math.floor(rng() * cands.length)];
      if (Math.abs(px[i]) < half - 1 && Math.abs(pz[i]) < half - 1 && tough[i] <= 4) pick = i;
    }
    if (pick < 0) pick = cands[Math.floor(rng() * cands.length)];
    state[pick] = 4;   /* 4 = 草王占位（仍是站立草，计入 remaining） */
    const x = px[pick], z = pz[pick];
    const mesh = createBossMesh();
    mesh.position.set(x, 0, z);
    const sc = KING.scale * sizeMul;
    mesh.scale.setScalar(sc);
    propGroup.add(mesh);
    boss = {
      index: pick, x, z, hp: KING.hp, maxHp: KING.hp, alive: true, mesh,
      r: Math.max(0.8, Math.min(spacing, 1.8) * KING.radiusMul), phase: rng() * 6.28, scale: sc, bornAt: fieldTime
    };
    return boss;
  }
  function killBoss() {
    if (!boss || !boss.alive) return;
    boss.alive = false;
    const i = boss.index;
    if (state[i] === 4) { state[i] = 1; animT[i] = 0; standing--; active.push(i); }
    if (boss.mesh && boss.mesh.parent) boss.mesh.parent.remove(boss.mesh);
    boss.deadAt = fieldTime;
  }
  function hitBossByCircle(x, z, r, power) {
    if (!boss || !boss.alive) return null;
    const dx = boss.x - x, dz = boss.z - z;
    if (dx * dx + dz * dz > (r + boss.r) * (r + boss.r)) return null;
    boss.hp -= power;
    const killed = boss.hp <= 1e-4;
    if (killed) killBoss();
    return { hit: true, dmg: power, hp: Math.max(0, boss.hp), maxHp: boss.maxHp, killed, x: boss.x, z: boss.z };
  }
  /* 草王倒下必掉的 n 个道具草（在草王周围一圈生成新的可拾取道具草） */
  function dropProps(x, z, n) {
    const added = [];
    for (let k = 0; k < n; k++) {
      const ang = (k / Math.max(1, n)) * Math.PI * 2 + rng() * 0.8;
      const rad = 0.95 + rng() * 0.6;
      const qx = Math.max(-half + 1.0, Math.min(half - 1.0, x + Math.cos(ang) * rad));
      const qz = Math.max(-half + 1.0, Math.min(half - 1.0, z + Math.sin(ang) * rad));
      const def = PROPS[Math.floor(rng() * PROPS.length)];
      const m = createPropMesh(def);
      m.position.set(qx, 0, qz);
      m.rotation.y = rng() * Math.PI * 2;
      propGroup.add(m);
      const p = { index: props.length, type: def.id, prop: def, x: qx, z: qz, mesh: m, active: true, respawnAt: 0, phase: rng() * 6.28 };
      props.push(p); activeProps++;
      added.push(p.index);
    }
    return added;
  }

  function startCut(i) {
    if (state[i] !== 0) return false;
    state[i] = 1; animT[i] = 0; standing--;
    active.push(i);
    return true;
  }
  function startRegrow(i) {
    if (state[i] !== 2) return;
    state[i] = 3; animT[i] = 0;
    active.push(i);
  }

  /* 一次挥割：对圆内所有站立的草造成 power 点伤害，累计达到硬度即割断；同时收走圆内的道具草 */
  function harvest(x, z, r, power) {
    const cut = [];
    const collected = [];
    let partial = 0, golds = 0;
    const R = r / spacing, r2 = r * r;
    const cx = (x + half - margin) / span * (cols - 1);
    const cz = (z + half - margin) / span * (rows - 1);
    const gx0 = Math.max(0, Math.floor(cx - R - 1)), gx1 = Math.min(cols - 1, Math.ceil(cx + R + 1));
    const gy0 = Math.max(0, Math.floor(cz - R - 1)), gy1 = Math.min(rows - 1, Math.ceil(cz + R + 1));
    for (let gy = gy0; gy <= gy1; gy++) {
      const row = gy * cols;
      for (let gx = gx0; gx <= gx1; gx++) {
        const i = row + gx;
        if (state[i] !== 0) continue;
        const dx = px[i] - x, dz = pz[i] - z;
        if (dx * dx + dz * dz > r2) continue;
        hp[i] -= power;
        if (hp[i] <= 1e-4) {
          if (startCut(i)) { cut.push(i); if (kind[i] === 3) golds++; }
        } else partial++;
      }
    }
    const pr = r + 0.5, pr2 = pr * pr;
    for (const p of props) {
      if (!p.active) continue;
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz > pr2) continue;
      p.active = false; activeProps--;
      p.respawnAt = fieldTime + propRespawnMin + rng() * Math.max(0.01, propRespawnMax - propRespawnMin);
      p.mesh.visible = false;
      collected.push(p.index);
    }
    const bossRes = hitBossByCircle(x, z, r, power);
    return { cut, partial, golds, props: collected, boss: bossRes };
  }

  /* 扇形挥割（主动技能「破风斩」等）：以 (x,z) 为顶点，朝 dir（与玩家 rotation.y 一致，0 = +Z）半角 halfAngle、半径 radius 内全部受伤 */
  function harvestCone(x, z, dir, halfAngle, radius, power) {
    const cut = [];
    let partial = 0, golds = 0;
    const dx0 = Math.sin(dir), dz0 = Math.cos(dir);
    const cosH = Math.cos(halfAngle);
    const R = radius / spacing, r2 = radius * radius;
    const cx = (x + half - margin) / span * (cols - 1);
    const cz = (z + half - margin) / span * (rows - 1);
    const gx0 = Math.max(0, Math.floor(cx - R - 1)), gx1 = Math.min(cols - 1, Math.ceil(cx + R + 1));
    const gy0 = Math.max(0, Math.floor(cz - R - 1)), gy1 = Math.min(rows - 1, Math.ceil(cz + R + 1));
    for (let gy = gy0; gy <= gy1; gy++) {
      const row = gy * cols;
      for (let gx = gx0; gx <= gx1; gx++) {
        const i = row + gx;
        if (state[i] !== 0) continue;
        const rx = px[i] - x, rz = pz[i] - z;
        const d2 = rx * rx + rz * rz;
        if (d2 > r2) continue;
        const d = Math.sqrt(d2);
        if (d > 0.55 && (rx * dx0 + rz * dz0) / d < cosH) continue;
        hp[i] -= power;
        if (hp[i] <= 1e-4) { if (startCut(i)) { cut.push(i); if (kind[i] === 3) golds++; } } else partial++;
      }
    }
    let bossRes = null;
    if (boss && boss.alive) {
      const rx = boss.x - x, rz = boss.z - z;
      const d = Math.hypot(rx, rz);
      if (d <= radius + boss.r && (d <= boss.r || (rx * dx0 + rz * dz0) / d >= cosH - 0.12)) {
        boss.hp -= power;
        const killed = boss.hp <= 1e-4;
        if (killed) killBoss();
        bossRes = { hit: true, dmg: power, hp: Math.max(0, boss.hp), maxHp: boss.maxHp, killed, x: boss.x, z: boss.z };
      }
    }
    return { cut, partial, golds, props: [], boss: bossRes };
  }
  function harvestRect(x, z, dx, dz, len, width, power) {
    const cut = [];
    const collected = [];
    let partial = 0, golds = 0;
    const hw = width / 2;
    /* 粗筛：矩形四个角 + 起点，换算成网格包围盒 */
    const xs = [x, x + dx * len], zs = [z, z + dz * len];
    const px0 = Math.min(xs[0], xs[1]) - hw, px1 = Math.max(xs[0], xs[1]) + hw;
    const pz0 = Math.min(zs[0], zs[1]) - hw, pz1 = Math.max(zs[0], zs[1]) + hw;
    const gx0 = Math.max(0, Math.floor((px0 + half - margin) / span * (cols - 1)) - 1);
    const gx1 = Math.min(cols - 1, Math.ceil((px1 + half - margin) / span * (cols - 1)) + 1);
    const gy0 = Math.max(0, Math.floor((pz0 + half - margin) / span * (rows - 1)) - 1);
    const gy1 = Math.min(rows - 1, Math.ceil((pz1 + half - margin) / span * (rows - 1)) + 1);
    for (let gy = gy0; gy <= gy1; gy++) {
      const row = gy * cols;
      for (let gx = gx0; gx <= gx1; gx++) {
        const i = row + gx;
        if (state[i] !== 0) continue;
        const rx = px[i] - x, rz = pz[i] - z;
        const along = rx * dx + rz * dz;
        const side = Math.abs(rx * -dz + rz * dx);
        if (along < -0.3 || along > len || side > hw) continue;
        hp[i] -= power;
        if (hp[i] <= 1e-4) {
          if (startCut(i)) { cut.push(i); if (kind[i] === 3) golds++; }
        } else partial++;
      }
    }
    for (const p of props) {
      if (!p.active) continue;
      const rx = p.x - x, rz = p.z - z;
      const along = rx * dx + rz * dz;
      const side = Math.abs(rx * -dz + rz * dx);
      if (along < -0.5 || along > len + 0.5 || side > hw + 0.5) continue;
      p.active = false; activeProps--;
      p.respawnAt = fieldTime + propRespawnMin + rng() * Math.max(0.01, propRespawnMax - propRespawnMin);
      p.mesh.visible = false;
      collected.push(p.index);
    }
    /* 草王：矩形内（含草王半径余量）也会被扫到 */
    let bossRes = null;
    if (boss && boss.alive) {
      const rx = boss.x - x, rz = boss.z - z;
      const along = rx * dx + rz * dz;
      const side = Math.abs(rx * -dz + rz * dx);
      if (along >= -boss.r && along <= len + boss.r && side <= hw + boss.r) {
        boss.hp -= power;
        const killed = boss.hp <= 1e-4;
        if (killed) killBoss();
        bossRes = { hit: true, dmg: power, hp: Math.max(0, boss.hp), maxHp: boss.maxHp, killed, x: boss.x, z: boss.z };
      }
    }
    return { cut, partial, golds, props: collected, boss: bossRes };
  }

  /* 清场阈值触发：把剩余站立的草全部放倒（不额外算草币），返回清掉的丛数（含还在场的草王） */
  function clearRest() {
    let n = 0;
    if (boss && boss.alive) { killBoss(); n++; }
    for (let i = 0; i < count; i++) {
      if (state[i] === 0 && startCut(i)) n++;
    }
    return n;
  }

  function update(dt) {
    fieldTime += dt;
    uniforms.uTime.value = fieldTime;
    let changed = false;
    for (let a = active.length - 1; a >= 0; a--) {
      const i = active[a];
      const dur = state[i] === 1 ? 0.2 : 0.45;
      animT[i] += dt / dur;
      if (state[i] === 1) {
        const t = Math.min(1, animT[i]);
        cutArr[i] = t * t * (3 - 2 * t);
        syncCut(i); changed = true;
        if (t >= 1) {
          state[i] = 2; cutArr[i] = 1;
          syncCut(i);
          active[a] = active[active.length - 1]; active.pop();
          if (mode === 'xp') {
            regrowAt[i] = fieldTime + regrowMin + rng() * (regrowMax - regrowMin);
            pendingRegrow.push(i);
          }
        }
      } else {
        const t = Math.min(1, animT[i]);
        cutArr[i] = 1 - t;
        syncCut(i); changed = true;
        if (t >= 1) {
          state[i] = 0; cutArr[i] = 0; hp[i] = tough[i]; standing++;
          syncCut(i);
          active[a] = active[active.length - 1]; active.pop();
        }
      }
    }
    if (changed) {
      for (const ch of chunks) {
        if (ch.dirty) { ch.attr.needsUpdate = true; ch.dirty = false; }
      }
    }
    if (mode === 'xp') {
      for (let p = pendingRegrow.length - 1; p >= 0; p--) {
        const i = pendingRegrow[p];
        if (fieldTime >= regrowAt[i]) {
          pendingRegrow[p] = pendingRegrow[pendingRegrow.length - 1]; pendingRegrow.pop();
          startRegrow(i);
        }
      }
    }
    /* 草王：待机摇摆 + 光环脉动 */
    if (boss && boss.alive && boss.mesh) {
      const t = fieldTime + boss.phase;
      const ud = boss.mesh.userData;
      if (ud.bossBody) { ud.bossBody.rotation.y = Math.sin(t * 0.9) * 0.25; ud.bossBody.position.y = 0.05 + 0.05 * Math.sin(t * 2.4); }
      if (ud.halo) ud.halo.scale.setScalar(1 + 0.08 * Math.sin(t * 4));
    }
    /* 道具草：待机轻晃 + 复生 */
    for (const p of props) {
      if (!p.active) {
        if (fieldTime >= p.respawnAt) { p.active = true; activeProps++; p.mesh.visible = true; }
        continue;
      }
      const m = p.mesh, ud = m.userData;
      const body = ud.body;
      const t = fieldTime + p.phase;
      if (ud.wheel) ud.wheel.rotation.z += dt * ud.spin;
      else body.rotation.y += dt * (ud.spin || 1);
      if (ud.disc) ud.disc.rotation.z = Math.sin(t * 1.6) * 0.25;
      body.position.y = (ud.bob || 0.05) * (0.5 + 0.5 * Math.sin(t * 2.2));
      const s = 1 + 0.05 * Math.sin(t * 3.4);
      ud.ring.scale.setScalar(s);
    }
    if (changed) { /* 各区块 cutAttr 已在上方按 dirty 标记提交 */ }
  }

  function dispose() {
    scene.remove(group);
    const chunkGeos = new Set(chunks.map(c => c.geo));
    for (const ch of chunks) ch.geo.dispose();
    mat.dispose();
    outer.geometry.dispose(); matOuter.dispose();
    soil.geometry.dispose(); matSoil.dispose();
    group.traverse(o => {
      if (o.isMesh && o.geometry && o.geometry !== outer.geometry && o.geometry !== soil.geometry && !chunkGeos.has(o.geometry)) o.geometry.dispose();
      if (o.isMesh && o.material && o.material !== mat && o.material !== matOuter && o.material !== matSoil && o.material !== matWood && o.material !== matPost && o.material.dispose) o.material.dispose();
    });
    matWood.dispose(); matPost.dispose();
  }

  return {
    group, mesh: meshes[0] || null, meshes, chunks,
    material: mat,
    W: mapW, half, spacing, cols, rows, count, total: totalGrass, mode, isCustom: useCustom,
    sizeMul, yieldMul, toughMul, dropMul,
    qualityDensity, chunkCount: chunks.length,
    get visualCount() { return chunks.reduce((s, c) => s + c.size, 0); },
    px, pz, scale, kind, tough, hp, state, cutArr,
    props, propGroup,
    get propCount() { return props.length; },
    get activeProps() { return activeProps; },
    get standing() { return standing; },
    get remaining() { return standing; },
    get cutTotal() { return totalGrass - standing; },
    get time() { return fieldTime; },
    get kindCounts() { return kindCounts.slice(); },
    get boss() { return boss; },
    walls, vents, chests, springs, poisons, openChest, nearestStanding,
    spawnBoss, dropProps, harvestCone,
    harvest, harvestRect, clearRest, update, dispose,
    setWind(v) { uniforms.uWind.value = v; },
    setTheme(tint) {
      if (Array.isArray(tint)) uniforms.uTheme.value.set(tint[0], tint[1], tint[2]);
      else if (tint && tint.isVector3) uniforms.uTheme.value.copy(tint);
      else uniforms.uTheme.value.set(1, 1, 1);
    },
    setFog(near, far, color) { uniforms.uFogNear.value = near; uniforms.uFogFar.value = far; if (color) uniforms.uFogColor.value.set(color); }
  };
}
