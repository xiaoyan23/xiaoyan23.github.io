/* 割草 · 草田：整片草丛用单个 InstancedBufferGeometry + 自定义 ShaderMaterial 绘制
   （风摆、割倒贴地、割后变草茬、金草发光、远处雾化都在顶点/片元着色器里完成）。
   JS 侧只维护每株草的硬度、累计伤害与倒伏动画。 */
import * as THREE from 'three';
import { KINDS } from './config.js';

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
varying float vT;
varying float vTint;
varying float vKind;
varying float vCut;
varying float vFogZ;
void main() {
  vec3 base, tip;
  if (vKind < 0.5) { base = vec3(0.05, 0.20, 0.08); tip = vec3(0.25, 0.62, 0.20); }
  else if (vKind < 1.5) { base = vec3(0.08, 0.26, 0.08); tip = vec3(0.50, 0.80, 0.25); }
  else if (vKind < 2.5) { base = vec3(0.04, 0.14, 0.16); tip = vec3(0.24, 0.54, 0.52); }
  else { base = vec3(0.40, 0.27, 0.04); tip = vec3(1.00, 0.85, 0.32); }
  float k = smoothstep(0.0, 1.0, vT);
  vec3 col = mix(base, tip, k);
  col *= 0.80 + vTint * 0.40;
  vec3 straw = mix(vec3(0.46, 0.42, 0.20), vec3(0.74, 0.68, 0.38), k);
  if (vKind > 2.5) straw = vec3(0.92, 0.78, 0.34);
  float cAmt = vKind > 2.5 ? 0.50 : 0.82;
  col = mix(col, straw, vCut * cAmt);
  if (vKind > 2.5) col += vec3(0.30, 0.22, 0.04) * (0.5 + 0.5 * sin(uTime * 4.0 + vTint * 30.0)) * (1.0 - vCut * 0.6);
  col *= 0.68 + 0.45 * k;
  float fogF = smoothstep(uFogNear, uFogFar, vFogZ);
  col = mix(col, uFogColor, fogF);
  gl_FragColor = vec4(col, 1.0);
}
`;

export const FOG_COLOR = 0x0c1512;

export function createField({ scene, mapW, sizeMul = 1, yieldMul = 1, mode = 'coin', mapIdx = 1, seed = 20270101, regrowMin = 5.5, regrowMax = 9 }) {
  const rng = mulberry32(seed + Math.round(mapW * 37) + Math.round(sizeMul * 100) + mapIdx * 13);
  const { spacing, cols, rows } = computeLayout(mapW, sizeMul);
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

  /* 种类权重：地图越大，铁线草/金草略多 */
  const weights = KINDS.map(k => k.weight);
  weights[2] += mapIdx * 2;
  weights[3] += mapIdx;
  const wSum = weights.reduce((a, b) => a + b, 0);

  const margin = spacing * 0.6;
  const span = mapW - margin * 2;
  const kindCounts = [0, 0, 0, 0];

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const i = gy * cols + gx;
      const x = -half + margin + (gx / Math.max(1, cols - 1)) * span + (rng() - 0.5) * spacing * 0.75;
      const z = -half + margin + (gy / Math.max(1, rows - 1)) * span + (rng() - 0.5) * spacing * 0.75;
      let roll = rng() * wSum, k = 0;
      for (let j = 0; j < KINDS.length; j++) { if (roll < weights[j]) { k = j; break; } roll -= weights[j]; }
      const kd = KINDS[k];
      const t = kd.toughMin + Math.floor(rng() * (kd.toughMax - kd.toughMin + 1));
      const sc = sizeMul * kd.scaleMul * (0.82 + rng() * 0.42);
      const rot = rng() * Math.PI * 2;
      const tint = rng();
      const phase = rng() * Math.PI * 2;
      px[i] = x; pz[i] = z; scale[i] = sc; kind[i] = k; tough[i] = t; hp[i] = t;
      kindCounts[k]++;
      iPos[i * 2] = x; iPos[i * 2 + 1] = z;
      iData[i * 4] = sc; iData[i * 4 + 1] = rot; iData[i * 4 + 2] = tint; iData[i * 4 + 3] = k;
      iPhase[i] = phase;
    }
  }

  let standing = count;
  let fieldTime = 0;
  let animDirty = false;
  const active = [];        /* 正在倒伏 / 复生的株编号 */
  const pendingRegrow = []; /* 已割、等待复生的株编号（仅经验玩法） */

  /* ---------- 几何体与着色器 ---------- */
  const tpl = buildTemplate();
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(tpl.pos, 3));
  geo.setIndex(new THREE.BufferAttribute(tpl.idx, 1));
  geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 2));
  geo.setAttribute('iData', new THREE.InstancedBufferAttribute(iData, 4));
  const iCutAttr = new THREE.InstancedBufferAttribute(cutArr, 1);
  iCutAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iCut', iCutAttr);
  geo.setAttribute('iPhase', new THREE.InstancedBufferAttribute(iPhase, 1));
  geo.instanceCount = count;

  const uniforms = {
    uTime: { value: 0 },
    uWind: { value: 1 },
    uFogColor: { value: new THREE.Color(FOG_COLOR) },
    uFogNear: { value: 26 },
    uFogFar: { value: 66 }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  /* ---------- 地面与围栏（与草田同生共死） ---------- */
  const group = new THREE.Group();
  group.add(mesh);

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
  scene.add(group);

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

  /* 一次挥割：对圆内所有站立的草造成 power 点伤害，累计达到硬度即割断 */
  function harvest(x, z, r, power) {
    const cut = [];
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
    return { cut, partial, golds };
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
        changed = true;
        if (t >= 1) {
          state[i] = 2; cutArr[i] = 1;
          active[a] = active[active.length - 1]; active.pop();
          if (mode === 'xp') {
            regrowAt[i] = fieldTime + regrowMin + rng() * (regrowMax - regrowMin);
            pendingRegrow.push(i);
          }
        }
      } else {
        const t = Math.min(1, animT[i]);
        cutArr[i] = 1 - t;
        changed = true;
        if (t >= 1) {
          state[i] = 0; cutArr[i] = 0; hp[i] = tough[i]; standing++;
          active[a] = active[active.length - 1]; active.pop();
        }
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
    if (changed) iCutAttr.needsUpdate = true;
  }

  function dispose() {
    scene.remove(group);
    geo.dispose(); mat.dispose();
    outer.geometry.dispose(); matOuter.dispose();
    soil.geometry.dispose(); matSoil.dispose();
    group.traverse(o => { if (o.isMesh && o.geometry && o.geometry !== geo && o.geometry !== outer.geometry && o.geometry !== soil.geometry) o.geometry.dispose(); });
    matWood.dispose(); matPost.dispose();
  }

  return {
    group, mesh, material: mat,
    W: mapW, half, spacing, cols, rows, count, total: count, mode,
    sizeMul, yieldMul,
    px, pz, scale, kind, tough, hp, state, cutArr,
    get standing() { return standing; },
    get remaining() { return standing; },
    get cutTotal() { return count - standing; },
    get time() { return fieldTime; },
    get kindCounts() { return kindCounts; },
    harvest, update, dispose,
    setWind(v) { uniforms.uWind.value = v; },
    setFog(near, far, color) { uniforms.uFogNear.value = near; uniforms.uFogFar.value = far; if (color) uniforms.uFogColor.value.set(color); }
  };
}
