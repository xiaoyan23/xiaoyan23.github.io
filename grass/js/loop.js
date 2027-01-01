/* 固定步长循环：逻辑固定 30Hz tick，渲染跟随 requestAnimationFrame。切后台自动暂停，回来继续。 */
export const TICK_HZ = 30;
export const TICK_DT = 1 / TICK_HZ;

export function createLoop({ tick, render }) {
  let running = false;
  let acc = 0;
  let last = 0;
  let raf = 0;
  let resumedByVisibility = false;
  let fpsT0 = 0, fpsN = 0;
  const stats = { fps: 0, ticks: 0, frames: 0 };

  function frame(now) {
    if (!running) return;
    fpsN++;
    const span = now - fpsT0;
    if (span >= 500) { stats.fps = Math.round(fpsN * 1000 / span); fpsT0 = now; fpsN = 0; }
    const dt = Math.min((now - last) / 1000, 0.25);
    last = now;
    acc += dt;
    while (acc >= TICK_DT) { tick(TICK_DT); acc -= TICK_DT; stats.ticks++; }
    render(acc / TICK_DT);
    stats.frames++;
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    last = performance.now();
    fpsT0 = last; fpsN = 0; acc = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (running) { stop(); resumedByVisibility = true; }
    } else if (resumedByVisibility) {
      resumedByVisibility = false;
      start();
    }
  });

  return { start, stop, stats };
}
