/* 割草 · 视觉反馈：刀光环、草屑粒子、收益飘字 */
import * as THREE from 'three';

const MAXP = 260;

export function createFx(scene, floatsEl, camera) {
  /* ---------- 刀光扩散环 ---------- */
  const rings = [];
  for (let i = 0; i < 6; i++) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1.0, 40),
      new THREE.MeshBasicMaterial({ color: 0xbfe86a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.07; mesh.visible = false;
    scene.add(mesh);
    rings.push({ mesh, t: 0, dur: 0.24, r: 1.5, active: false });
  }
  function flashRing(x, z, r, color, dur) {
    let slot = rings.find(o => !o.active) || rings[0];
    slot.active = true; slot.t = 0; slot.dur = dur || 0.24; slot.r = r;
    slot.mesh.position.set(x, 0.07, z);
    slot.mesh.material.color.set(color === undefined ? 0xbfe86a : color);
    slot.mesh.visible = true;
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
  const pmat = new THREE.PointsMaterial({ size: 0.17, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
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

  function burst(x, z, count, kind) {
    const c = PALETTE[((kind | 0) % PALETTE.length + PALETTE.length) % PALETTE.length];
    for (let n = 0; n < count; n++) {
      const i = cursor; cursor = (cursor + 1) % MAXP;
      pos[i * 3] = x + (Math.random() - 0.5) * 0.35;
      pos[i * 3 + 1] = 0.18 + Math.random() * 0.3;
      pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.35;
      const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 2.0;
      vel[i * 3] = Math.cos(a) * sp;
      vel[i * 3 + 1] = 1.8 + Math.random() * 2.2;
      vel[i * 3 + 2] = Math.sin(a) * sp;
      maxLife[i] = life[i] = 0.42 + Math.random() * 0.34;
      baseCol[i * 3] = c[0]; baseCol[i * 3 + 1] = c[1]; baseCol[i * 3 + 2] = c[2];
    }
  }

  function update(dt) {
    for (const s of rings) {
      if (!s.active) continue;
      s.t += dt;
      const p = Math.min(1, s.t / s.dur);
      const e = 1 - Math.pow(1 - p, 2);
      s.mesh.scale.setScalar(s.r * (0.5 + 0.55 * e));
      s.mesh.material.opacity = 0.5 * (1 - p);
      if (p >= 1) { s.active = false; s.mesh.visible = false; }
    }
    let dirty = false;
    for (let i = 0; i < MAXP; i++) {
      if (life[i] <= 0) continue;
      dirty = true;
      life[i] -= dt;
      if (life[i] <= 0) { pos[i * 3 + 1] = -999; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
      vel[i * 3 + 1] -= 9.5 * dt;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (pos[i * 3 + 1] < 0.04) { pos[i * 3 + 1] = 0.04; vel[i * 3 + 1] *= -0.32; vel[i * 3] *= 0.6; vel[i * 3 + 2] *= 0.6; }
      const f = Math.max(0, life[i] / maxLife[i]);
      col[i * 3] = baseCol[i * 3] * f; col[i * 3 + 1] = baseCol[i * 3 + 1] * f; col[i * 3 + 2] = baseCol[i * 3 + 2] * f;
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
    el.style.left = sx.toFixed(0) + 'px';
    el.style.top = sy.toFixed(0) + 'px';
    floatsEl.appendChild(el);
    setTimeout(() => el.remove(), 900);
    while (floatsEl.childElementCount > 40) floatsEl.firstChild.remove();
  }

  return { flashRing, burst, update, floatText, rings, points };
}
