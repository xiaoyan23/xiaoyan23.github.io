/* 割草 · 轻量 WebAudio 合成音效（不依赖任何音频文件，首次用户操作后才创建 AudioContext） */
let ctx = null;
let master = null;
let noiseBuf = null;
let enabled = true;
let volume = 0.7;
let lastAt = {};

function ensure() {
  if (!enabled) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
      const len = Math.floor(ctx.sampleRate * 0.4);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  } catch (e) { return null; }
}

function throttle(key, ms) {
  const now = performance.now();
  if (lastAt[key] && now - lastAt[key] < ms) return true;
  lastAt[key] = now;
  return false;
}

function tone(freq, dur, type, gain, slideTo) {
  const c = ensure(); if (!c) return;
  try {
    const t0 = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  } catch (e) {}
}

function noise(dur, freq, q, gain) {
  const c = ensure(); if (!c || !noiseBuf) return;
  try {
    const t0 = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
    const g = c.createGain();
    g.gain.setValueAtTime(gain || 0.18, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  } catch (e) {}
}

export const audio = {
  setEnabled(v) { enabled = !!v; if (master) master.gain.value = enabled ? volume : 0; },
  setVolume(v) { volume = Math.max(0, Math.min(1, v)); if (master) master.gain.value = enabled ? volume : 0; },
  unlock() { ensure(); },
  get ready() { return !!ctx; },
  click() { if (!throttle('click', 40)) tone(660, 0.05, 'triangle', 0.06, 520); },
  swing() { if (throttle('swing', 70)) return; noise(0.12, 1900, 1.2, 0.09); },
  cut(n) {
    if (throttle('cut', 55)) return;
    const g = Math.min(0.16, 0.05 + (n || 1) * 0.008);
    noise(0.09, 3200, 0.9, g);
    tone(180 + Math.random() * 60, 0.06, 'triangle', 0.03, 120);
  },
  gold() { if (!throttle('gold', 90)) { tone(1046, 0.12, 'sine', 0.1, 1568); tone(1568, 0.16, 'sine', 0.06, 2093); } },
  crit() { if (!throttle('crit', 120)) { tone(340, 0.14, 'square', 0.06, 140); noise(0.14, 900, 0.8, 0.12); } },
  levelUp() {
    if (throttle('lvup', 150)) return;
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'triangle', 0.1), i * 70));
  },
  finish() {
    [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => tone(f, 0.26, 'sine', 0.11), i * 90));
  },
  buy() { tone(880, 0.09, 'triangle', 0.09, 1175); setTimeout(() => tone(1175, 0.12, 'sine', 0.07), 70); },
  buff() { if (throttle('buff', 120)) return; [659, 880, 1318].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'sine', 0.09, f * 1.12), i * 55)); },
  deny() { tone(180, 0.12, 'sawtooth', 0.05, 120); }
};
