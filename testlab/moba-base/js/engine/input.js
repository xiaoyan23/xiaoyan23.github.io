/* 输入层：虚拟摇杆 / 画布点击与框选拖拽 / 滚轮与双指缩放 / 键盘状态。
   只产出抽象输入，不碰游戏逻辑。 */
export function createInput({ canvas, stickZone, stickKnob, onTap, onBoxMove, onBoxSelect, onWheel }) {
  const stick = { active: false, x: 0, y: 0, mag: 0 }; /* x 右 / y 下，[-1,1] */
  const keys = {};                                    /* KeyboardEvent.code → true */
  const pointer = { x: 0, y: 0 };                     /* 最近一次指针屏幕坐标 */
  const deadZone = 0.12;
  let stickId = null, stickRect = null;
  const MAX_R = 34;

  /* ---------- 虚拟摇杆（带死区） ---------- */
  function stickSet(clientX, clientY) {
    const r = stickRect;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = clientX - cx, dy = clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > MAX_R) { dx = dx / len * MAX_R; dy = dy / len * MAX_R; }
    const raw = Math.min(1, len / MAX_R);
    stick.mag = raw < deadZone ? 0 : (raw - deadZone) / (1 - deadZone);
    stick.x = stick.mag ? dx / MAX_R : 0;
    stick.y = stick.mag ? dy / MAX_R : 0;
    stickKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
  }
  function stickEnd() {
    stickId = null; stick.active = false; stick.x = 0; stick.y = 0; stick.mag = 0;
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

  /* ---------- 画布：点击 / 框选拖拽 / 双指缩放 ---------- */
  const pts = new Map();   /* 画布上按下的指针 id → {x,y} */
  let drag = null;         /* {id, x0, y0, x, y, moved} */
  let pinchPrev = 0;
  const DRAG_THRESHOLD = 14;

  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointer.x = e.clientX; pointer.y = e.clientY;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    if (pts.size === 1) {
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false };
    } else if (pts.size === 2) {
      drag = null;
      const arr = [...pts.values()];
      pinchPrev = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
      if (onBoxMove) onBoxMove({ hide: true });
    }
  });
  canvas.addEventListener('pointermove', e => {
    pointer.x = e.clientX; pointer.y = e.clientY;
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size >= 2) {
      const arr = [...pts.values()];
      const d = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
      if (pinchPrev > 0 && d > 0 && onWheel) onWheel(pinchPrev / d);
      pinchPrev = d;
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.moved && Math.hypot(drag.x - drag.x0, drag.y - drag.y0) > DRAG_THRESHOLD) drag.moved = true;
    if (drag.moved && onBoxMove) onBoxMove({ hide: false, x0: drag.x0, y0: drag.y0, x1: drag.x, y1: drag.y });
  });
  function canvasUp(e) {
    pointer.x = e.clientX; pointer.y = e.clientY;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinchPrev = 0;
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag; drag = null;
    if (d.moved) {
      if (onBoxMove) onBoxMove({ hide: true });
      if (onBoxSelect) onBoxSelect({ x0: d.x0, y0: d.y0, x1: e.clientX, y1: e.clientY });
    } else if (onTap) {
      onTap(e.clientX, e.clientY);
    }
  }
  canvas.addEventListener('pointerup', canvasUp);
  canvas.addEventListener('pointercancel', e => {
    pts.delete(e.pointerId);
    if (drag && drag.id === e.pointerId) drag = null;
    pinchPrev = 0;
    if (onBoxMove) onBoxMove({ hide: true });
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  /* ---------- 滚轮缩放 ---------- */
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (onWheel) onWheel(e.deltaY > 0 ? 1.1 : 1 / 1.1);
  }, { passive: false });

  /* ---------- 键盘 ---------- */
  window.addEventListener('keydown', e => { keys[e.code] = true; });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  return { stick, keys, pointer, deadZone };
}
