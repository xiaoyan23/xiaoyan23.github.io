/* 割草 · 玩家角色与 5 把工具的 3D 低模外观（草帽农夫 + 挥割动画） */
import * as THREE from 'three';

function lam(color) { return new THREE.MeshLambertMaterial({ color, flatShading: true }); }

export function createPlayer(scene) {
  const root = new THREE.Group();
  const char = new THREE.Group();
  root.add(char);

  /* ---------- 角色 ---------- */
  const mSkin = lam(0xf1c9a1), mCoat = lam(0xe6b450), mPants = lam(0x2c3a54), mHat = lam(0xe8c56a), mHat2 = lam(0xd4ab52);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.36, 0.17), mPants);
    leg.position.set(sx * 0.12, 0.18, 0);
    char.add(leg);
  }
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.56, 8), mCoat);
  torso.position.y = 0.62; char.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 6), mSkin);
  head.position.y = 1.03; char.add(head);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.24, 10), mHat);
  hat.position.y = 1.27; char.add(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.035, 12), mHat2);
  brim.position.y = 1.15; char.add(brim);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.34), mCoat);
    arm.position.set(sx * 0.27, 0.74, 0.18);
    arm.rotation.x = 0.25;
    char.add(arm);
  }

  /* 脚下圆形阴影 */
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.6, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false })
  );
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.028;
  root.add(blob);

  /* 割草范围指示圈（细线，随割幅缩放） */
  const rangeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.955, 1.0, 64),
    new THREE.MeshBasicMaterial({ color: 0xa8e063, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
  );
  rangeRing.rotation.x = -Math.PI / 2; rangeRing.position.y = 0.05;
  rangeRing.scale.setScalar(1.5);
  root.add(rangeRing);

  /* ---------- 工具模型 ---------- */
  const mWood = lam(0x8a5a2b), mWood2 = lam(0x6b4522), mMetal = lam(0xcfd8e3), mMetal2 = lam(0x9aa6b5);
  const mRed = lam(0xe0533a), mDark = lam(0x2b323c), mEngine = lam(0x4b5563);

  const toolPivot = new THREE.Group(); toolPivot.position.y = 0.72; root.add(toolPivot);
  const twinPivot = new THREE.Group(); twinPivot.position.y = 0.56; root.add(twinPivot);
  const mowerGroup = new THREE.Group(); mowerGroup.position.set(0, 0, 0.72); root.add(mowerGroup);

  const toolNodes = {};

  /* 小镰刀 */
  {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.5), mWood);
    handle.position.set(0, 0, 0.26); g.add(handle);
    const blade = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.034, 6, 12, Math.PI * 1.05), mMetal);
    blade.rotation.x = -Math.PI / 2; blade.rotation.z = -0.4;
    blade.position.set(0.17, 0.01, 0.5); g.add(blade);
    g.visible = false; toolPivot.add(g); toolNodes.sickle = g;
  }
  /* 镰刀 */
  {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.85), mWood2);
    handle.position.set(0, 0, 0.42); g.add(handle);
    const blade = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.042, 6, 14, Math.PI * 1.2), mMetal);
    blade.rotation.x = -Math.PI / 2; blade.rotation.z = -0.35;
    blade.position.set(0.33, 0.01, 0.82); g.add(blade);
    g.visible = false; toolPivot.add(g); toolNodes.scythe = g;
  }
  /* 长柄大镰 */
  {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 6), mWood);
    pole.rotation.x = Math.PI / 2; pole.position.set(0, 0, 0.95); g.add(pole);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 6), mDark);
    grip.rotation.x = Math.PI / 2; grip.position.set(0, 0, -0.05); g.add(grip);
    const blade = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.05, 6, 16, Math.PI * 0.82), mMetal);
    blade.rotation.x = -Math.PI / 2; blade.rotation.z = -0.25;
    blade.position.set(0.66, 0.01, 1.8); g.add(blade);
    g.visible = false; toolPivot.add(g); toolNodes.long = g;
  }
  /* 双刃回旋镰 */
  {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.026, 5, 32), mMetal2);
    ring.rotation.x = -Math.PI / 2; g.add(ring);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.95), mDark);
      arm.position.set(0, 0, s * 0.475); g.add(arm);
      const blade = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 6, 12, Math.PI * 1.1), mMetal);
      blade.rotation.x = -Math.PI / 2; blade.rotation.z = s > 0 ? 0.3 : Math.PI + 0.3;
      blade.position.set(0, 0.03, s * 0.95); g.add(blade);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.1, 8), mRed);
      hub.position.set(0, 0, s * 0.95); g.add(hub);
    }
    g.visible = false; twinPivot.add(g); toolNodes.twin = g;
  }
  /* 割草机 */
  {
    const g = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.17, 0.64), mRed);
    deck.position.set(0, 0.22, 0); g.add(deck);
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.17, 0.32), mEngine);
    engine.position.set(0, 0.39, -0.05); g.add(engine);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 8), mDark);
    cap.position.set(0.06, 0.51, -0.05); g.add(cap);
    for (const sx of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.62), mDark);
      bar.position.set(sx * 0.24, 0.6, -0.42); bar.rotation.x = -0.85; g.add(bar);
      for (const sz of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.09, 10), mDark);
        wheel.rotation.z = Math.PI / 2; wheel.position.set(sx * 0.36, 0.125, sz * 0.22); g.add(wheel);
      }
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.05), mDark);
    cross.position.set(0, 0.83, -0.68); g.add(cross);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.03, 10), mMetal);
    disc.position.set(0, 0.1, 0.04); g.add(disc);
    const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.035, 0.07), mMetal2);
    bar1.position.set(0, 0.085, 0.04); g.add(bar1);
    const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.62), mMetal2);
    bar2.position.set(0, 0.085, 0.04); g.add(bar2);
    g.userData.disc = disc; g.userData.bar1 = bar1; g.userData.bar2 = bar2;
    g.visible = false; mowerGroup.add(g); toolNodes.mower = g;
  }

  /* ---------- 状态与动画 ---------- */
  let toolId = 'sickle';
  let swinging = false, swingT = 0, swingDur = 0.24;
  let time = 0;
  const SWEEP = { sickle: 1.15, scythe: 1.3, long: 2.85 };

  function setTool(id) {
    toolId = id;
    for (const k of Object.keys(toolNodes)) toolNodes[k].visible = (k === id);
    const mode = (id === 'twin') ? 'twin' : (id === 'mower') ? 'mower' : 'swing';
    toolPivot.visible = mode === 'swing';
    twinPivot.visible = mode === 'twin';
    mowerGroup.visible = mode === 'mower';
    swinging = false; swingT = 0;
    if (mode === 'swing') toolPivot.rotation.y = 0.6;
  }
  function triggerSwing(rate) {
    if (SWEEP[toolId]) {
      swinging = true; swingT = 0;
      swingDur = Math.max(0.13, Math.min(0.3, 0.62 / (rate || 2.3)));
    }
  }
  function setRange(r) { rangeRing.scale.setScalar(Math.max(0.4, r)); }
  function setRangeVisible(v) { rangeRing.visible = !!v; }

  function update(dt, moving) {
    time += dt;
    if (moving) {
      char.position.y = Math.abs(Math.sin(time * 11)) * 0.045;
      char.rotation.x = 0.07;
    } else {
      char.position.y = 0;
      char.rotation.x = 0;
    }
    if (SWEEP[toolId]) {
      if (swinging) {
        swingT += dt;
        let p = Math.min(1, swingT / swingDur);
        const e = 1 - Math.pow(1 - p, 3);
        const arc = SWEEP[toolId];
        toolPivot.rotation.y = -arc + 2 * arc * e;
        if (p >= 1) swinging = false;
      } else {
        /* 回到待机姿势 */
        let cur = toolPivot.rotation.y;
        cur = ((cur + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        toolPivot.rotation.y = cur + (0.6 - cur) * Math.min(1, dt * 10);
      }
    }
    if (toolId === 'twin') twinPivot.rotation.y += dt * 11;
    if (toolId === 'mower') {
      const g = toolNodes.mower;
      g.position.y = Math.sin(time * 46) * 0.012;
      g.userData.bar1.rotation.y += dt * 26;
      g.userData.bar2.rotation.y += dt * 26;
    }
  }

  scene.add(root);
  setTool('sickle');
  return {
    group: root, char, rangeRing,
    setTool, triggerSwing, setRange, setRangeVisible, update,
    get toolId() { return toolId; },
    get swinging() { return swinging; }
  };
}
