/* 割草 · 视觉反馈：刀光环、草屑粒子、收益飘字
   V0.1.1.2 手感强化：粒子池 260 → 420；大范围事件自动叠第二圈光环；
   新增 sparkle() 彩色闪光（连斩里程碑 / 成就 / 连锁）；burst 支持强度倍率与更大的草屑喷发。 */
import * as THREE from 'three';

const MAXP = 420;

export function createFx(scene, floatsEl, camera) {
  /* ---------- 刀光扩散环 ---------- */
  const rings = [];
  for (let i = 0; i < 10; i++) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.80, 1.0, 48),
      new THREE.MeshBasicMaterial({ color: 0xbfe86a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.07; mesh.visible = false;
    scene.add(mesh);
    rings.push({ mesh, t: 0, dur: 0.24, r: 1.5, active: false, baseOpacity: 0.5 });
  }
  function spawnRing(x, z, r, color, dur, opacity) {
    let slot = rings.find(o => !o.active) || rings[0];
    slot.active = true; slot.t = 0; slot.dur = dur || 0.24; slot.r = r;
    slot.baseOpacity = opacity || 0.5;
    slot.mesh.position.set(x, 0.07, z);
    slot.mesh.material.color.set(color === undefined ? 0xbfe86a : color);
    slot.mesh.visible = true;
  }
  function flashRing(x, z, r, color, dur) {
    spawnRing(x, z, r, color, dur);
    /* 大范围事件（清场/镰光/旋风/连锁）自动多叠一圈偏亮的外环 */
    if (r >= 2.4) {
      const c = new THREE.Color(color === undefined ? 0xbfe86a : color).lerp(new THREE.Color(0xffffff), 0.35);
      spawnRing(x, z, r * 1.12, c.getHex(), (dur || 0.24) * 1.35, 0.32);
    }
  }

  /* ---------- 草屑 / 金色粒子 ---------- */
  const pos = new Float32Array(MAXP * 3);
  const col = new Float32Array(MAXP * 3);
  const vel = new Float32Array(MAXP * 3);
  const life = new Float32Array(MAXP);
  const maxLife = new Float32Array(MAXP);
  const baseCol = new Float32Array(MAXP * 3);
  for (let i = 0; i < MAXP; i++) pos[i * 3 + 1] = -999;
  const pgeo = new THREE.BufferGeometry();
  pgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pgeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pmat = new THREE.PointsMaterial({ size: 0.18, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pgeo, pmat);
  points.frustumCulled = false;
  scene.add(points);
  let cursor = 0;

  const PALETTE = [
    [0.35, 0.78, 0.30],  /* 0 翠草 */
    [0.62, 0.90, 0.30],  /* 1 长草 */
    [0.30, 0.72, 0.70],  /* 2 铁线草 */
    [1.00, 0.80, 0.30],  /* 3 金草 */
    [0.68, 0.55, 0.98],  /* 4 紫云英 */
    [0.55, 0.86, 0.99],  /* 5 露珠草 */
    [0.78, 0.38, 0.20],  /* 6 荆棘草 */
    [1.00, 0.95, 0.74]   /* 7 星辉草 */
  ];
  const _col = new THREE.Color();

  function burst(x, z, count, kind, strength) {
    let c;
    if (kind >= 100) {
      /* 100+ 为特殊亮色事件：101 暴击金、102 草王紫红、103 连锁青 */
      _col.set(kind === 102 ? 0xff4d6d : kind === 103 ? 0x5eead4 : 0xffd75e);
      c = [_col.r, _col.g, _col.b];
    } else {
      c = PALETTE[((kind | 0) % PALETTE.length + PALETTE.length) % PALETTE.length];
    }
    const s = Math.max(0.5, Math.min(3, strength || 1));
    const n = Math.min(80, Math.floor((count || 0) * Math.min(2.2, s)));
    for (let k = 0; k < n; k++) {
      const i = cursor; cursor = (cursor + 1) % MAXP;
      pos[i * 3] = x + (Math.random() - 0.5) * 0.35;
      pos[i * 3 + 1] = 0.18 + Math.random() * 0.3;
      pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.35;
      const a = Math.random() * Math.PI * 2, sp = (0.8 + Math.random() * 2.0) * Math.min(1.8, 0.85 + s * 0.35);
      vel[i * 3] = Math.cos(a) * sp;
      vel[i * 3 + 1] = (1.8 + Math.random() * 2.2) * Math.min(1.7, 0.9 + s * 0.25);
      vel[i * 3 + 2] = Math.sin(a) * sp;
      maxLife[i] = life[i] = (0.42 + Math.random() * 0.34) * Math.min(1.5, 1 + (s - 1) * 0.25);
      baseCol[i * 3] = c[0]; baseCol[i * 3 + 1] = c[1]; baseCol[i * 3 + 2] = c[2];
    }
  }

  /* 彩色闪光：连斩里程碑 / 成就 / 连锁 / 草王，向四周喷一圈亮点 */
  function sparkle(x, z, color, count, power) {
    _col.set(color === undefined ? 0xffd75e : color);
    const n = Math.min(80, Math.max(4, count || 16));
    const s = Math.max(0.6, Math.min(2.6, power || 1));
    for (let k = 0; k < n; k++) {
      const i = cursor; cursor = (cursor + 1) % MAXP;
      const a = Math.random() * Math.PI * 2, rad = Math.random() * 0.5;
      pos[i * 3] = x + Math.cos(a) * rad;
      pos[i * 3 + 1] = 0.35 + Math.random() * 0.5;
      pos[i * 3 + 2] = z + Math.sin(a) * rad;
      const sp = (2.0 + Math.random() * 2.6) * s;
      vel[i * 3] = Math.cos(a) * sp;
      vel[i * 3 + 1] = (2.2 + Math.random() * 2.8) * s;
      vel[i * 3 + 2] = Math.sin(a) * sp;
      maxLife[i] = life[i] = 0.5 + Math.random() * 0.35;
      baseCol[i * 3] = _col.r; baseCol[i * 3 + 1] = _col.g; baseCol[i * 3 + 2] = _col.b;
    }
  }

  function update(dt) {
    for (const s of rings) {
      if (!s.active) continue;
      s.t += dt;
      const p = Math.min(1, s.t / s.dur);
      const e = 1 - Math.pow(1 - p, 2);
      s.mesh.scale.setScalar(s.r * (0.5 + 0.55 * e));
      s.mesh.material.opacity = s.baseOpacity * (1 - p) * (1 - p);
      if (p >= 1) { s.active = false; s.mesh.visible = false; }
    }
    let dirty = false;
    const damping = Math.pow(0.55, dt * 8);
    for (let i = 0; i < MAXP; i++) {
      if (life[i] <= 0) continue;
      dirty = true;
      life[i] -= dt;
      if (life[i] <= 0) { pos[i * 3 + 1] = -999; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
      vel[i * 3 + 1] -= 9.5 * dt;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (pos[i * 3 + 1] < 0.04) {
        pos[i * 3 + 1] = 0.04; vel[i * 3 + 1] *= -0.32;
        vel[i * 3] *= damping; vel[i * 3 + 2] *= damping;
      }
      const f = Math.max(0, life[i] / maxLife[i]);
      const glow = f > 0.72 ? 1 + (f - 0.72) * 1.4 : 1;   /* 刚喷出时略亮 */
      col[i * 3] = Math.min(1, baseCol[i * 3] * f * glow);
      col[i * 3 + 1] = Math.min(1, baseCol[i * 3 + 1] * f * glow);
      col[i * 3 + 2] = Math.min(1, baseCol[i * 3 + 2] * f * glow);
    }
    if (dirty) { pgeo.attributes.position.needsUpdate = true; pgeo.attributes.color.needsUpdate = true; }
  }

  /* ---------- 飘字 ---------- */
  const _v = new THREE.Vector3();
  function floatText(x, y, z, text, cls) {
    if (!floatsEl) return;
    _v.set(x, y, z).project(camera);
    const sx = (_v.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-_v.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.createElement('div');
    el.className = 'float ' + (cls || 'gain');
    el.textContent = text;
    /* 多条飘字同时出现时轻微错位，避免叠成一团 */
    const jitter = ((floatsEl.childElementCount % 5) - 2) * 10;
    el.style.left = (sx + jitter).toFixed(0) + 'px';
    el.style.top = (sy + Math.abs(jitter) * 0.6).toFixed(0) + 'px';
    floatsEl.appendChild(el);
    setTimeout(() => el.remove(), 900);
    while (floatsEl.childElementCount > 48) floatsEl.firstChild.remove();
  }

  return { flashRing, burst, sparkle, update, floatText, rings, points };
}
