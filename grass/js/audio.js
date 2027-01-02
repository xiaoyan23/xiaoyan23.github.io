/* 割草 · 轻量 WebAudio 合成音效库（不依赖任何音频文件，首次用户操作后才创建 AudioContext）
   基础：全部由振荡器 + 滤波噪声实时合成；总线带压缩器，后期高频多刀不炸音。
   事件辨识音：挥割 / 割断随攻速与连斩升调；道具草、一次性道具、草王、主动技能、连斩境界、清场、秘境、
   商店 / 强化 / 图鉴 / 成就 / 草灵 / 设施 / 订单 / 工坊 / 田皮 / 转生 / 结算纪录各自使用独立音色。 */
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

function noise(dur, freq, q, gain, delay, sweepTo) {
  const c = ensure(); if (!c || !noiseBuf) return;
  try {
    const t0 = c.currentTime + (delay || 0);
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t0); f.Q.value = q || 1;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain || 0.18, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  } catch (e) {}
}

function noiseSweep(dur, f0, f1, q, gain, delay) {
  noise(dur, f0, q, gain, delay, f1);
}

function bell(freq, dur, gain, delay) {
  tone(freq, dur, 'sine', gain || 0.07, 0, delay);
  tone(freq * 2.01, dur * 0.62, 'triangle', (gain || 0.07) * 0.38, 0, delay);
}

function arp(freqs, step, dur, type, gain, slide, delay) {
  freqs.forEach((f, i) => setTimeout(() => tone(f, dur, type || 'sine', gain || 0.09, slide ? f * slide : 0), (delay || 0) + i * step));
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

  /* ---------- 界面与操作反馈 ---------- */
  tab() { if (!throttle('tab', 50)) tone(720, 0.035, 'triangle', 0.045, 640); },
  toggle(on) {
    if (on) {
      tone(620, 0.04, 'triangle', 0.05, 780);
      tone(930, 0.05, 'sine', 0.035, 990, 0.03);
    } else {
      tone(780, 0.04, 'triangle', 0.045, 560);
      tone(520, 0.05, 'sine', 0.032, 420, 0.03);
    }
  },
  panelOpen() {
    if (!throttle('panelOpen', 70)) {
      noiseSweep(0.16, 700, 1900, 1.2, 0.04);
      tone(440, 0.12, 'sine', 0.04, 660);
    }
  },
  panelClose() {
    if (!throttle('panelClose', 70)) {
      noiseSweep(0.13, 1500, 520, 1.3, 0.035);
      tone(520, 0.1, 'sine', 0.035, 330);
    }
  },
  equip() {
    if (!throttle('equip', 80)) {
      noise(0.04, 3200, 2.0, 0.055);
      tone(880, 0.06, 'triangle', 0.05, 1320);
      tone(1320, 0.08, 'sine', 0.03, 990, 0.05);
    }
  },
  startRun(mode) {
    if (mode === 'xp') {
      arp([392, 523, 659], 70, 0.2, 'sine', 0.065);
      noiseSweep(0.3, 900, 2400, 1.1, 0.035, 0.05);
    } else {
      arp([330, 440, 587], 65, 0.18, 'triangle', 0.07);
      bell(880, 0.14, 0.04, 0.18);
    }
  },

  /* 外部可直接同步当前连斩（每帧或每次割草后调用都行，内部会处理降连与清零） */
  setCombo(n) { setComboInternal(n | 0); },

  /* 移动踩草：低音量沙沙声，内部节流 */
  rustle() {
    if (throttle('rustle', 280)) return;
    const r = Math.random();
    noise(0.085 + r * 0.04, 800 + r * 900, 0.9, 0.018 + r * 0.008);
  },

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

  /* ---------- 割草战斗与局内事件 ---------- */
  embrace(tier) {
    if (throttle('embrace', 180)) return;
    if (tier >= 2) {
      noiseSweep(0.32, 800, 4200, 1.2, 0.08);
      arp([392, 523, 784, 1046, 1318], 45, 0.25, 'triangle', 0.078);
      tone(98, 0.3, 'sawtooth', 0.04, 65);
      bell(1568, 0.36, 0.052, 0.15);
    } else {
      noiseSweep(0.3, 1200, 3600, 1.0, 0.065);
      arp([523, 784, 1046], 55, 0.24, 'triangle', 0.075);
      bell(1568, 0.3, 0.045, 0.12);
    }
  },
  skill() {
    if (throttle('skill', 120)) return;
    noise(0.2, 1100, 0.8, 0.11);
    tone(260, 0.2, 'sawtooth', 0.052, 520);
    tone(780, 0.16, 'sine', 0.06, 1170, 0.05);
  },
  skillCast(type) {
    const key = 'skcast_' + (type || 'circle');
    if (throttle(key, 120)) return;
    if (type === 'cone') {
      noiseSweep(0.22, 900, 3200, 1.4, 0.085);
      tone(260, 0.18, 'sawtooth', 0.04, 700);
      bell(1046, 0.14, 0.035, 0.04);
    } else if (type === 'line') {
      noiseSweep(0.2, 1800, 5000, 1.8, 0.08);
      tone(520, 0.16, 'triangle', 0.05, 1040);
      bell(1568, 0.14, 0.035, 0.04);
    } else if (type === 'buff') {
      arp([523, 659, 880], 55, 0.2, 'sine', 0.065);
      noiseSweep(0.25, 500, 1600, 1.0, 0.04, 0.03);
    } else {
      noiseSweep(0.25, 600, 2400, 1.1, 0.09);
      tone(180, 0.22, 'triangle', 0.05, 420);
      bell(1320, 0.16, 0.04, 0.05);
    }
  },
  skillReady() {
    if (throttle('skillReady', 300)) return;
    bell(880, 0.12, 0.045);
    bell(1320, 0.16, 0.04, 0.08);
  },
  prop(buff) {
    if (throttle('prop', 90)) return;
    if (buff === 'rate') arp([880, 1046, 1318, 1568], 35, 0.1, 'triangle', 0.06);
    else if (buff === 'speed') {
      noiseSweep(0.18, 800, 2600, 1.2, 0.06);
      tone(520, 0.12, 'triangle', 0.04, 880);
    } else if (buff === 'crit') {
      noise(0.06, 7000, 2.2, 0.075);
      tone(1480, 0.1, 'triangle', 0.07, 980);
      bell(2093, 0.12, 0.035, 0.03);
    } else if (buff === 'luck') arp([1046, 1318, 1568, 2093], 45, 0.14, 'sine', 0.065);
    else if (buff === 'power') {
      tone(196, 0.2, 'triangle', 0.055, 294);
      noise(0.12, 900, 1.2, 0.05, 0.03);
    } else if (buff === 'range') {
      noiseSweep(0.26, 500, 2200, 0.9, 0.06);
      tone(294, 0.18, 'sine', 0.05, 440);
    } else {
      [659, 880, 1318].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'sine', 0.075, f * 1.12), i * 50));
    }
  },
  item(id) {
    const key = 'item_' + id;
    if (throttle(key, 100)) return;
    if (id === 'lasher') {
      noiseSweep(0.28, 2400, 6200, 2.0, 0.10);
      tone(1200, 0.18, 'sawtooth', 0.04, 240);
    } else if (id === 'double') {
      arp([784, 1046, 1318, 1568], 50, 0.18, 'sine', 0.07);
      bell(1568, 0.22, 0.04, 0.12);
    } else if (id === 'whirl') {
      noiseSweep(0.36, 600, 2600, 0.8, 0.075);
      noiseSweep(0.32, 2400, 900, 0.9, 0.045, 0.06);
      tone(330, 0.28, 'triangle', 0.032, 190);
    } else if (id === 'mower') {
      tone(110, 0.12, 'sawtooth', 0.052, 90);
      tone(140, 0.1, 'square', 0.036, 120, 0.09);
      noise(0.15, 420, 0.8, 0.065, 0.04);
      tone(180, 0.16, 'sawtooth', 0.038, 160, 0.16);
    } else if (id === 'drone') {
      arp([660, 880, 1175], 55, 0.18, 'triangle', 0.055);
      noiseSweep(0.25, 1200, 3000, 1.3, 0.04, 0.05);
    } else if (id === 'grav') {
      tone(90, 0.4, 'sine', 0.065, 70);
      tone(135, 0.34, 'triangle', 0.04, 100, 0.04);
      noiseSweep(0.3, 300, 1200, 1.6, 0.04);
    } else if (id === 'scarecrow') {
      noise(0.18, 2400, 0.7, 0.06);
      arp([587, 784, 988], 55, 0.16, 'triangle', 0.055, 0, 0.06);
    } else {
      [659, 880, 1318].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'sine', 0.075, f * 1.12), i * 50));
    }
  },
  bossSpawn() {
    if (throttle('bossSpawn', 400)) return;
    tone(62, 0.6, 'sawtooth', 0.11, 42);
    tone(93, 0.45, 'triangle', 0.07, 62, 0.12);
    noise(0.5, 180, 0.7, 0.13);
    noiseSweep(0.4, 500, 1200, 1.2, 0.055, 0.05);
  },
  boss() {
    if (throttle('boss', 160)) return;
    tone(88, 0.2, 'sawtooth', 0.085, 55);
    noise(0.16, 170, 0.8, 0.09);
    tone(140, 0.14, 'triangle', 0.045, 90, 0.05);
  },
  bossDown() {
    if (throttle('bossDown', 300)) return;
    noiseSweep(0.4, 2200, 400, 0.8, 0.09);
    tone(160, 0.4, 'sawtooth', 0.075, 60);
    arp([523, 659, 784, 1046], 60, 0.24, 'triangle', 0.075, 0, 0.05);
    bell(1568, 0.35, 0.05, 0.18);
  },
  windmill() {
    if (throttle('windmill', 300)) return;
    noiseSweep(0.32, 400, 1800, 0.7, 0.055);
    noiseSweep(0.28, 1800, 700, 0.8, 0.038, 0.07);
    tone(220, 0.24, 'sine', 0.03, 260);
  },
  pulse() {
    if (throttle('pulse', 180)) return;
    noiseSweep(0.16, 1000, 2600, 1.4, 0.05);
    tone(392, 0.12, 'triangle', 0.035, 784);
  },
  secretPortal() {
    arp([392, 523, 659, 784], 90, 0.26, 'sine', 0.06);
    bell(1046, 0.3, 0.04, 0.24);
    noiseSweep(0.4, 500, 1800, 1.4, 0.035);
  },
  secretEnter() {
    noiseSweep(0.32, 300, 1400, 0.9, 0.065);
    tone(220, 0.3, 'triangle', 0.045, 440);
    arp([523, 784, 1046], 60, 0.2, 'sine', 0.06, 0, 0.08);
  },
  secretWin() {
    arp([784, 1046, 1318, 1568, 2093], 55, 0.24, 'triangle', 0.08);
    bell(2093, 0.3, 0.045, 0.18);
    noiseSweep(0.25, 2000, 5000, 1.5, 0.045, 0.08);
  },
  secretFail() {
    if (throttle('secretFail', 200)) return;
    tone(330, 0.22, 'triangle', 0.055, 220);
    tone(247, 0.28, 'sine', 0.045, 165, 0.16);
    noise(0.22, 500, 0.8, 0.035, 0.05);
  },

  /* ---------- 清场 / 成就 / 纪录 ---------- */
  clear() {
    noise(0.55, 1500, 0.7, 0.14);
    noise(0.4, 3600, 1.1, 0.09, 0.08);
    arp([523, 659, 784, 1046, 1318, 1568], 55, 0.26, 'triangle', 0.09);
    tone(261, 0.55, 'sine', 0.06, 392);
  },
  achievement() {
    arp([880, 1175, 1568, 2093], 72, 0.2, 'sine', 0.085);
    tone(1568, 0.38, 'triangle', 0.035, 0);
  },
  record() {
    arp([659, 784, 988, 1318, 1568], 62, 0.24, 'triangle', 0.08, 0, 0.32);
    bell(1568, 0.32, 0.045, 0.45);
    noiseSweep(0.26, 1800, 4800, 1.4, 0.04, 0.32);
  },
  chain() {
    /* 道具草连锁：两个上行五度 + 亮铃 */
    tone(587, 0.14, 'triangle', 0.085, 784);
    tone(880, 0.2, 'sine', 0.075, 1175, 0.07);
    noise(0.24, 4800, 1.4, 0.045, 0.04);
  },
  comboBreak() { if (throttle('comboBreak', 200)) return; tone(220, 0.14, 'sine', 0.04, 140); },

  /* ---------- 养成与元进度 ---------- */
  upgrade() {
    if (throttle('upgrade', 80)) return;
    tone(880, 0.06, 'triangle', 0.06, 1046);
    bell(1175, 0.1, 0.045, 0.05);
    tone(1568, 0.18, 'sine', 0.04, 1760, 0.12);
    noise(0.1, 4200, 1.8, 0.03, 0.08);
  },
  unlock() {
    if (throttle('unlock', 120)) return;
    arp([523, 659, 784, 1046, 1318], 60, 0.25, 'sine', 0.075);
    noiseSweep(0.25, 1200, 3000, 1.2, 0.035, 0.05);
    bell(1568, 0.32, 0.045, 0.16);
  },
  feed() {
    if (throttle('feed', 90)) return;
    noise(0.12, 1200, 0.9, 0.04);
    arp([440, 554, 659], 55, 0.16, 'sine', 0.06);
    tone(220, 0.15, 'triangle', 0.04, 260, 0.05);
  },
  construct() {
    if (throttle('construct', 120)) return;
    noise(0.16, 260, 0.8, 0.07);
    tone(140, 0.16, 'square', 0.04, 110);
    tone(330, 0.12, 'triangle', 0.045, 440, 0.12);
    noise(0.08, 2400, 2.0, 0.035, 0.18);
  },
  orderClaim() {
    if (throttle('orderClaim', 120)) return;
    arp([659, 784, 988, 1318], 55, 0.2, 'triangle', 0.075);
    noise(0.12, 4800, 1.6, 0.035, 0.05);
    bell(1568, 0.22, 0.04, 0.15);
  },
  orderComplete() {
    if (throttle('orderComplete', 300)) return;
    arp([784, 988, 1175], 65, 0.2, 'sine', 0.075);
    bell(1568, 0.26, 0.04, 0.12);
  },
  workshopSave() {
    if (throttle('workshopSave', 80)) return;
    tone(660, 0.06, 'triangle', 0.05, 880);
    noise(0.08, 3000, 1.6, 0.03, 0.03);
    arp([523, 659, 784], 45, 0.14, 'sine', 0.05, 0, 0.05);
  },
  workshopDelete() {
    if (throttle('workshopDelete', 80)) return;
    noiseSweep(0.16, 1800, 500, 1.2, 0.05);
    tone(440, 0.12, 'triangle', 0.045, 260);
  },
  theme() {
    if (throttle('theme', 90)) return;
    arp([523, 659, 880], 55, 0.2, 'sine', 0.065);
    noiseSweep(0.22, 900, 2400, 1.2, 0.03, 0.03);
  },
  rebirth() {
    noiseSweep(0.45, 300, 2800, 0.8, 0.07);
    arp([392, 523, 659, 784, 1046, 1318, 1568], 65, 0.32, 'triangle', 0.085);
    tone(130, 0.6, 'sine', 0.06, 196);
    bell(2093, 0.5, 0.05, 0.38);
    noise(0.4, 4200, 1.2, 0.035, 0.2);
  },
  codex() {
    if (throttle('codex', 180)) return;
    bell(1046, 0.16, 0.05);
    bell(1318, 0.18, 0.04, 0.07);
    noise(0.1, 4000, 1.6, 0.03, 0.04);
  }
};
