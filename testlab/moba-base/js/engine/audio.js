/* WebAudio 合成音效：不依赖任何外部音频素材，首次交互后才创建 AudioContext。
   统计 plays 次数供自检；静音时只计数不发声。 */
export function createAudio() {
  let ctx = null;
  let enabled = true;
  let plays = 0;
  let lastHitAt = 0;

  function ensure() {
    if (!enabled) return null;
    try {
      if (!ctx) {
        const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    } catch (e) { return null; }
  }
  function tone(freq, endFreq, dur, type, gain) {
    plays++;
    const c = ensure();
    if (!c) return;
    try {
      const t0 = c.currentTime;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain || 0.05, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(c.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch (e) {}
  }

  return {
    enabled: () => enabled,
    setEnabled(v) {
      enabled = !!v;
      if (!enabled && ctx) { try { ctx.suspend(); } catch (e) {} }
      else if (enabled) ensure();
      return enabled;
    },
    unlock() { ensure(); },
    plays: () => plays,
    attack() { tone(220, 160, 0.07, 'triangle', 0.035); },
    hit() {
      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      if (now - lastHitAt < 45) return;
      lastHitAt = now;
      tone(150, 80, 0.09, 'square', 0.045);
    },
    skill(which) {
      if (Number(which) === 2) tone(320, 110, 0.22, 'sawtooth', 0.05);
      else tone(520, 880, 0.12, 'triangle', 0.05);
    },
    kill() { tone(660, 990, 0.18, 'sine', 0.06); },
    tower() { tone(180, 120, 0.14, 'square', 0.04); },
    victory() { tone(523, 784, 0.32, 'sine', 0.06); }
  };
}
