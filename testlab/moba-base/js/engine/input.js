/* 输入层：画布点击（选单位 / 点地面移动）+ 虚拟摇杆（触屏与鼠标通用）。
   只产出抽象输入事件，不碰游戏逻辑。 */
export function createInput({ canvas, stickZone, stickKnob, onTap }) {
  const stick = { active: false, x: 0, y: 0, mag: 0 }; /* x 右 / y 下，[-1,1] */
  let stickId = null;
  let stickRect = null;
  let tapStart = null;

  /* ---------- 虚拟摇杆 ---------- */
  const MAX_R = 34; /* 摇杆中心到最大偏移的像素 */

  function stickSet(clientX, clientY) {
    const r = stickRect;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = clientX - cx, dy = clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > MAX_R) { dx = dx / len * MAX_R; dy = dy / len * MAX_R; }
    stick.x = dx / MAX_R; stick.y = dy / MAX_R; stick.mag = Math.min(1, len / MAX_R);
    stick.knobX = dx; stick.knobY = dy;
    stickKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
  }

  function stickEnd() {
    stickId = null; stick.active = false; stick.x = 0; stick.y = 0; stick.mag = 0;
    stick.knobX = 0; stick.knobY = 0;
    stickKnob.style.transform = '';
  }

  stickZone.addEventListener('pointerdown', e => {
    e.preventDefault();
    stickId = e.pointerId; stick.active = true;
    stickRect = stickZone.getBoundingClientRect();
    try { stickZone.setPointerCapture(e.pointerId); } catch (err) {}
    stickSet(e.clientX, e.clientY);
  });
  stickZone.addEventListener('pointermove', e => {
    if (e.pointerId !== stickId) return;
    e.preventDefault();
    stickSet(e.clientX, e.clientY);
  });
  const stickUp = e => { if (e.pointerId === stickId) stickEnd(); };
  stickZone.addEventListener('pointerup', stickUp);
  stickZone.addEventListener('pointercancel', stickUp);
  window.addEventListener('blur', () => { if (stick.active) stickEnd(); });

  /* ---------- 画布点击 ---------- */
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    tapStart = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
  });
  canvas.addEventListener('pointerup', e => {
    if (!tapStart || tapStart.id !== e.pointerId) return;
    const dx = e.clientX - tapStart.x, dy = e.clientY - tapStart.y;
    const quick = performance.now() - tapStart.t < 500;
    tapStart = null;
    if (quick && Math.hypot(dx, dy) < 14 && onTap) onTap(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointercancel', () => { tapStart = null; });

  /* 右键菜单在画布上禁用（以后做技能 / 取消用） */
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  return { stick };
}
