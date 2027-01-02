/* 回放录制：30Hz 逻辑每 4 tick（7.5Hz 采样）记一帧紧凑快照，帧间按逻辑插值；
   同时记录时间 / 比分 / 金币 / 胜负，支持导出 JSON、导入回放。 */
const SAMPLE_EVERY = 4;

function b36(n) { return Math.max(0, Math.round(n)).toString(36); }
function encPos(v) { return b36(v * 10 + 200); }

function metaOf(battle) {
  const s = battle.state;
  return [Math.round(s.time * 30), s.blueKills, s.redKills, Math.round(s.gold.blue), Math.round(s.gold.red),
    s.phase === 'ended' ? 1 : 0, s.winner === 'blue' ? 1 : (s.winner === 'red' ? 2 : 0)];
}

function encode(battle, rec) {
  const rows = [];
  for (const u of battle.units) {
    if (!u.alive) continue;
    let idx = rec._map && rec._map[u.id];
    if (idx === undefined) {
      idx = rec.reg.length;
      rec.reg.push({ id: u.id, k: u.kind, t: u.team, ht: u.heroType || null, v: u.variant || null });
      if (!rec._map) rec._map = {};
      rec._map[u.id] = idx;
    }
    rows.push(b36(idx) + ':' + encPos(u.pos.x) + ',' + encPos(u.pos.z) + ',' + b36(Math.max(0, Math.ceil(u.hp))));
  }
  return rows.join('|');
}

function decodeFrame(rec, idx) {
  const out = new Map();
  const str = rec.frames[idx];
  if (!str) return out;
  for (const row of str.split('|')) {
    if (!row) continue;
    const p = row.split(':');
    const i = parseInt(p[0], 36);
    const a = p[1].split(',');
    out.set(i, {
      x: (parseInt(a[0], 36) - 200) / 10,
      z: (parseInt(a[1], 36) - 200) / 10,
      hp: parseInt(a[2], 36)
    });
  }
  return out;
}

export function createReplay({ sampleEvery, maxSeconds = 900 } = {}) {
  const se = sampleEvery || SAMPLE_EVERY;
  let rec = null;
  let tickN = 0;
  let last = null;

  function start() {
    rec = { v: 1, at: Date.now(), hz: 30, se, reg: [], frames: [], meta: [] };
    tickN = 0;
    return rec;
  }
  function active() { return !!rec; }
  function stop() {
    if (rec) { last = rec; rec = null; }
    return last;
  }
  function recordTick(battle) {
    if (!rec) return;
    if (tickN % se === 0) {
      const maxFrames = Math.floor(maxSeconds * 30 / se);
      if (rec.frames.length < maxFrames) {
        rec.frames.push(encode(battle, rec));
        rec.meta.push(metaOf(battle));
      }
    }
    tickN++;
  }
  function data() {
    const d = rec || last;
    if (!d) return null;
    return d;
  }
  function exportData() {
    const d = data();
    if (!d) return null;
    return { v: d.v, at: d.at, hz: d.hz, se: d.se, reg: d.reg, frames: d.frames, meta: d.meta };
  }
  function exportJSON() {
    const d = exportData();
    return d ? JSON.stringify(d) : '';
  }
  function load(json) {
    let d = json;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return null; } }
    if (!d || d.v !== 1 || !Array.isArray(d.reg) || !Array.isArray(d.frames) || !d.frames.length) return null;
    d.se = d.se || SAMPLE_EVERY;
    last = d; rec = null;
    return d;
  }
  function frameCount(d) { d = d || data(); return d ? d.frames.length : 0; }
  function duration(d) { d = d || data(); return d ? (d.frames.length * d.se) / 30 : 0; }
  function frameIndexAt(d, t) {
    const n = frameCount(d);
    if (!n) return -1;
    return Math.max(0, Math.min(n - 1, Math.floor(t * 30 / d.se)));
  }

  /* 把第 idx 帧套回 battle：不存在的单位按描述补建，帧里没有的临时单位隐藏 */
  function applyFrame(battle, d, idx) {
    if (!d) return null;
    idx = Math.max(0, Math.min(d.frames.length - 1, idx));
    const map = decodeFrame(d, idx);
    const byId = new Map();
    for (let i = 0; i < d.reg.length; i++) byId.set(d.reg[i].id, i);
    for (const [i, e] of map) {
      const desc = d.reg[i];
      const u = battle.ensureUnit({ id: desc.id, k: desc.k, t: desc.t, ht: desc.ht, v: desc.v, x: e.x, z: e.z });
      u.alive = true; u.hp = e.hp;
      u.pos.set(e.x, 0, e.z); u.prev.set(e.x, 0, e.z);
      u.flashT = 0; u.kickT = 0;
      if (u.mesh) u.mesh.visible = true;
    }
    for (const u of battle.units) {
      const ri = byId.get(u.id);
      if (ri === undefined || !map.has(ri)) {
        if (u.alive) { u.alive = false; if (u.mesh) u.mesh.visible = false; if (u.hpBar) u.hpBar.visible = false; }
      }
    }
    const m = d.meta && d.meta[idx];
    if (m) {
      battle.state.time = m[0] / 30;
      battle.state.blueKills = m[1]; battle.state.redKills = m[2];
      battle.state.gold = { blue: m[3], red: m[4] };
      battle.state.phase = m[5] ? 'ended' : 'playing';
      battle.state.winner = m[6] === 1 ? 'blue' : (m[6] === 2 ? 'red' : null);
    }
    return { idx, count: d.frames.length, time: idx * d.se / 30 };
  }

  return {
    start, stop, active, recordTick, data, exportData, exportJSON, load,
    frameCount, duration, frameIndexAt, applyFrame, sampleEvery: se
  };
}
