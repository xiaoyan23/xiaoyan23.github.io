/* 割草 · 输入：键盘 WASD / 方向键 + 触屏 / 鼠标虚拟摇杆（带死区） */
export function createInput({ stickZone, stickKnob }) {
  const keys = Object.create(null);
  const stick = { active: false, id: null, x: 0, y: 0, mag: 0 };

  window.addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'Space') {
      if (e.target === document.body || e.target === document.documentElement || e.target === stickZone) e.preventDefault();
    }
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; endStick(); });

  let radius = 42;
  function setFromEvent(e) {
    const rect = stickZone.getBoundingClientRect();
    radius = Math.max(20, rect.width * 0.36);
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > radius) { dx = dx / len * radius; dy = dy / len * radius; }
    stick.x = dx / radius; stick.y = dy / radius;
    stick.mag = Math.min(1, len / radius);
    stickKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  }
  function endStick() {
    stick.active = false; stick.id = null; stick.x = 0; stick.y = 0; stick.mag = 0;
    stickKnob.style.transform = 'translate(0px, 0px)';
  }
  stickZone.addEventListener('pointerdown', e => {
    e.preventDefault();
    stick.active = true; stick.id = e.pointerId;
    try { stickZone.setPointerCapture(e.pointerId); } catch (err) {}
    setFromEvent(e);
  });
  stickZone.addEventListener('pointermove', e => {
    if (!stick.active || (stick.id !== null && e.pointerId !== stick.id)) return;
    e.preventDefault();
    setFromEvent(e);
  });
  stickZone.addEventListener('pointerup', e => { if (stick.active) endStick(); });
  stickZone.addEventListener('pointercancel', () => { if (stick.active) endStick(); });
  stickZone.addEventListener('lostpointercapture', () => { if (stick.active) endStick(); });

  const DEAD = 0.16;
  function getMove(out) {
    let x = 0, z = 0;
    if (keys.KeyD || keys.ArrowRight) x += 1;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;
    if (keys.KeyS || keys.ArrowDown) z += 1;
    if (keys.KeyW || keys.ArrowUp) z -= 1;
    const kl = Math.hypot(x, z);
    if (kl > 0) { out.x = x / kl; out.z = z / kl; out.mag = 1; return out; }
    if (stick.active && stick.mag > DEAD) {
      const l = Math.hypot(stick.x, stick.y) || 1;
      out.x = stick.x / l; out.z = stick.y / l;
      out.mag = Math.min(1, (stick.mag - DEAD) / (1 - DEAD));
      return out;
    }
    out.x = 0; out.z = 0; out.mag = 0;
    return out;
  }
  return { keys, stick, getMove };
}
