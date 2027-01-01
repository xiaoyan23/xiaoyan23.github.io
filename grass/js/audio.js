/* 割草 · 轻量 WebAudio 合成音效（不依赖任何音频文件，首次用户操作后才创建 AudioContext）
   V0.1.1.2 音效与手感强化：
   - 挥割声随攻速（连续挥动间隔）变亮变脆；割断声随连斩层数升调并叠加泛音；
   - 连斩 50 / 100 / 200 / 400 / 600 触发升调提示音；
   - 暴击、金草、道具草、清场、草王、技能、成就各有辨识音；
   - 总线加压缩器，后期高频多刀不炸音。 */
let ctx = null;
let master = null;
let comp = null;
let noiseBuf = null;
let enabled = true;
let volume = 0.7;
let lastAt = {};

/* 内部节奏状态：连续挥动强度、连斩计数 */
let swingEma = 0.22;      /* 挥动间隔平滑值（秒），越小攻速越快 */
let lastSwingAt = 0;
let comboCount = 0;
let comboAt = 0;
let comboLevel = 0;
const COMBO_TIERS = [50, 100, 200, 400, 600];

function ensure() {
  if (!enabled) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      if (ctx.createDynamicsCompressor) {
        comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 5;
        comp.attack.value = 0.004; comp.release.value = 0.18;
        master.connect(comp); comp.connect(ctx.destination);
      } else {
        master.connect(ctx.destination);
      }
      const len = Math.floor(ctx.sampleRate * 0.5);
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

function tone(freq, dur, type, gain, slideTo, delay) {
  const c = ensure(); if (!c) return;
  try {
    const t0 = c.currentTime + (delay || 0);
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

function noise(dur, freq, q, gain, delay) {
  const c = ensure(); if (!c || !noiseBuf) return;
  try {
    const t0 = c.currentTime + (delay || 0);
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t0); f.Q.value = q || 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain || 0.18, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  } catch (e) {}
}

function arp(freqs, step, dur, type, gain, slide) {
  freqs.forEach((f, i) => setTimeout(() => tone(f, dur, type || 'sine', gain || 0.09, slide ? f * slide : 0), i * step));
}

function setComboInternal(n) {
  const now = performance.now();
  if (!n || n <= 0) {
    comboCount = 0; comboAt = now; comboLevel = 0;
    return;
  }
  comboCount = n; comboAt = now;
  let lv = 0;
  for (let i = 0; i < COMBO_TIERS.length; i++) if (n >= COMBO_TIERS[i]) lv = i + 1;
  if (lv > comboLevel) {
    comboLevel = lv;
    const base = 660 * Math.pow(1.122, lv);       /* 每层升 2~3 个半音 */
    tone(base, 0.16, 'triangle', 0.075, base * 1.5);
    tone(base * 1.5, 0.2, 'sine', 0.055, base * 2, 0.07);
    noise(0.16, 2400 + lv * 450, 1.1, 0.05, 0.02);
  }
}

export const audio = {
  setEnabled(v) { enabled = !!v; if (master) master.gain.value = enabled ? volume : 0; },
  setVolume(v) { volume = Math.max(0, Math.min(1, v)); if (master) master.gain.value = enabled ? volume : 0; },
  unlock() { ensure(); },
  get ready() { return !!ctx; },
  click() { if (!throttle('click', 40)) tone(660, 0.05, 'triangle', 0.06, 520); },

  /* 外部可直接同步当前连斩（每帧或每次割草后调用都行，内部会处理降连与清零） */
  setCombo(n) { setComboInternal(n | 0); },

  /* 挥动：连续挥动越快（攻速越高），风声越亮、越脆，并带一点刃口泛音 */
  swing() {
    const now = performance.now();
    if (lastSwingAt) {
      const dt = Math.min(0.6, Math.max(0.035, (now - lastSwingAt) / 1000));
      swingEma = swingEma * 0.7 + dt * 0.3;
    }
    lastSwingAt = now;
    if (throttle('swing', 48)) return;
    const fast = Math.max(0, Math.min(1, (0.42 - swingEma) / 0.34));
    const f = 1250 + fast * 1900 + Math.random() * 220;
    noise(0.075 + fast * 0.05, f, 1.15, 0.055 + fast * 0.05);
    tone(300 + fast * 360, 0.06 + fast * 0.03, 'triangle', 0.018 + fast * 0.018, 130);
    if (fast > 0.72) noise(0.05, 5200, 2.2, 0.03, 0.02);
  },

  /* 割断：n 为这一刀割断的丛数（不传按 1 丛）；连斩越高音调越高，层数越高越密 */
  cut(n) {
    const now = performance.now();
    const cnt = Math.max(1, n || 1);
    if (now - comboAt > 1250) { comboCount = 0; comboLevel = 0; }
    setComboInternal(comboCount + cnt);
    const lv = comboCount;
    const tier = Math.min(1, lv / 400);
    const pitch = 1 + Math.min(400, lv) * 0.0016;   /* 连斩 400 时升到 1.64 倍 */
    const gap = lv >= 300 ? 34 : lv >= 120 ? 42 : 55;
    if (throttle('cut', gap)) return;
    const g = Math.min(0.18, 0.045 + cnt * 0.012 + tier * 0.03);
    noise(0.07 + tier * 0.035, 2900 * pitch, 0.95, g);
    tone((165 + Math.random() * 55) * pitch, 0.055 + tier * 0.02, 'triangle', 0.028 + tier * 0.012, 115 * pitch);
    /* 高连斩时叠一层清脆泛音，让连割更“响” */
    if (lv >= 100) tone(2300 * pitch, 0.035, 'sine', 0.022 + tier * 0.02, 1900 * pitch, 0.012);
  },

  gold() {
    if (!throttle('gold', 85)) {
      tone(1046, 0.10, 'sine', 0.095, 1568);
      tone(1568, 0.14, 'sine', 0.06, 2093, 0.04);
      tone(2093, 0.16, 'triangle', 0.035, 2637, 0.085);
    }
  },
  crit() {
    if (!throttle('crit', 100)) {
      noise(0.07, 6200, 1.8, 0.13);
      tone(360, 0.15, 'square', 0.062, 130);
      tone(1480, 0.12, 'sine', 0.05, 880, 0.02);
    }
  },
  levelUp() {
    if (throttle('lvup', 150)) return;
    arp([523, 659, 784, 1046], 70, 0.2, 'triangle', 0.095);
    setComboInternal(0);
  },
  finish() {
    arp([784, 988, 1175, 1568], 90, 0.26, 'sine', 0.105);
    tone(392, 0.6, 'triangle', 0.05, 0);
    noise(0.35, 3000, 0.7, 0.04, 0.05);
  },
  buy() {
    tone(880, 0.09, 'triangle', 0.09, 1175);
    tone(1175, 0.12, 'sine', 0.07, 1568, 0.07);
  },
  buff() {
    if (throttle('buff', 110)) return;
    [659, 880, 1318].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'sine', 0.088, f * 1.12), i * 50));
    noise(0.18, 5200, 1.4, 0.035, 0.03);
  },
  deny() {
    tone(180, 0.11, 'sawtooth', 0.05, 120);
    tone(150, 0.13, 'sawtooth', 0.04, 105, 0.09);
  },

  /* ---------- V0.1.1.2 新增：辨识音（供清场 / 草王 / 技能 / 成就 / 连锁等调用） ---------- */
  clear() {
    noise(0.55, 1500, 0.7, 0.14);
    noise(0.4, 3600, 1.1, 0.09, 0.08);
    arp([523, 659, 784, 1046, 1318, 1568], 55, 0.26, 'triangle', 0.09);
    tone(261, 0.55, 'sine', 0.06, 392);
  },
  boss() {
    if (throttle('boss', 250)) return;
    tone(72, 0.46, 'sawtooth', 0.11, 44);
    noise(0.38, 150, 0.9, 0.16);
    tone(110, 0.3, 'triangle', 0.07, 82, 0.16);
  },
  skill() {
    if (throttle('skill', 120)) return;
    noise(0.2, 1100, 0.8, 0.11);
    tone(260, 0.2, 'sawtooth', 0.052, 520);
    tone(780, 0.16, 'sine', 0.06, 1170, 0.05);
  },
  achievement() {
    arp([880, 1175, 1568, 2093], 72, 0.2, 'sine', 0.085);
    tone(1568, 0.38, 'triangle', 0.035, 0);
  },
  chain() {
    /* 道具草连锁：两个上行五度 + 亮铃 */
    tone(587, 0.14, 'triangle', 0.085, 784);
    tone(880, 0.2, 'sine', 0.075, 1175, 0.07);
    noise(0.24, 4800, 1.4, 0.045, 0.04);
  },
  comboBreak() { if (throttle('comboBreak', 200)) return; tone(220, 0.14, 'sine', 0.04, 140); }
};
