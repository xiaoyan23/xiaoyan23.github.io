/* 联机打 AI（房主权威）：
   - 房间码 6 位，主题 xy23moba/<code>/host（房主广播）与 /in（访客上报意图）
   - 房主浏览器跑 30Hz 权威逻辑，每 3 tick（10Hz）广播一次快照；
     访客只上报意图（移动 / 攻击 / 施法 / 摇杆方向），把收到的快照套到本地区 units 上。
   - 模式：duel（房主控蓝方英雄、访客控红方英雄，1v1 打 AI 兵线）/ coop（两人共同操作蓝方英雄打 AI）。
   传输层由外部传入（真实 MQTT 或测试用假 transport），只要求 connect/publish/subscribe/unsubscribe/onMessage/genCode。 */
function topicHost(code) { return 'xy23moba/' + code + '/host'; }
function topicIn(code) { return 'xy23moba/' + code + '/in'; }

export function createOnline({ net, battle, onStatus, onGuestSnap, onGuestLobby }) {
  const state = {
    role: 'offline', code: '', mode: 'duel', peer: null,
    snaps: 0, intents: 0, lastSnapAt: 0, lastSnap: null, error: ''
  };
  let transport = net;
  let hooked = false;

  function emitStatus() { if (onStatus) { try { onStatus(state); } catch (e) {} } }
  function parse(payload) {
    if (payload && typeof payload === 'object') return payload;
    try { return JSON.parse(String(payload)); } catch (e) { return null; }
  }
  function hook() {
    if (hooked || !transport || typeof transport.onMessage !== 'function') return;
    hooked = true;
    transport.onMessage((topic, payload) => handleMessage(topic, payload));
  }
  function setTransport(t) {
    if (transport && typeof transport.unsubscribe === 'function' && state.code) {
      /* 旧 transport 的订阅留着也无妨，房间码换了会重建 */
    }
    transport = t;
    hooked = false;
    hook();
  }

  function publishLobby() {
    if (!transport || state.role !== 'host') return;
    transport.publish(topicHost(state.code), JSON.stringify({ t: 'lobby', code: state.code, mode: state.mode, v: 1 }));
  }

  async function startHost(opts) {
    const o = opts || {};
    const code = String(o.code || (transport && transport.genCode ? transport.genCode() : '') || '').trim();
    if (!/^\d{4,8}$/.test(code)) { state.error = '房间码需要 4~8 位数字'; throw new Error(state.error); }
    hook();
    await transport.connect();
    state.role = 'host'; state.code = code; state.mode = o.mode === 'coop' ? 'coop' : 'duel';
    state.peer = null; state.snaps = 0; state.intents = 0; state.error = '';
    transport.subscribe(topicIn(code));
    publishLobby();
    emitStatus();
    return code;
  }

  async function join(opts) {
    const o = opts || {};
    const code = String(o.code || '').trim();
    if (!/^\d{4,8}$/.test(code)) { state.error = '请输入 4~8 位数字房间码'; throw new Error(state.error); }
    hook();
    await transport.connect();
    state.role = 'guest'; state.code = code; state.mode = o.mode === 'coop' ? 'coop' : (o.mode || 'duel');
    state.peer = null; state.snaps = 0; state.error = '';
    transport.subscribe(topicHost(code));
    transport.publish(topicIn(code), JSON.stringify({ t: 'hello', cid: 'g' + Math.random().toString(36).slice(2, 8) }));
    emitStatus();
    return true;
  }

  function leave() {
    if (transport && state.code) {
      try {
        if (state.role === 'guest') transport.publish(topicIn(state.code), JSON.stringify({ t: 'bye' }));
        transport.unsubscribe(topicIn(state.code));
        transport.unsubscribe(topicHost(state.code));
      } catch (e) {}
    }
    state.role = 'offline'; state.peer = null; state.lastSnap = null;
    emitStatus();
  }

  /* ---------- 房主：处理访客意图 ---------- */
  function handleHostMessage(msg) {
    if (!msg) return;
    if (msg.t === 'hello') {
      state.peer = msg.cid || 'guest';
      publishLobby();
      emitStatus();
      return;
    }
    if (msg.t === 'bye') { state.peer = null; emitStatus(); return; }
    if (msg.t !== 'intent') return;
    const actor = state.mode === 'duel' ? battle.enemy : battle.player;
    if (!actor || !actor.alive) return;
    if (msg.a === 'move') battle.applyIntent(actor, { t: 'move', x: Number(msg.x), z: Number(msg.z) });
    else if (msg.a === 'attack') battle.applyIntent(actor, { t: 'attack', target: msg.target });
    else if (msg.a === 'cast') battle.applyIntent(actor, { t: 'cast', which: Number(msg.which), dir: msg.dir });
    else if (msg.a === 'stick') battle.applyIntent(actor, { t: 'stick', dx: Number(msg.dx) || 0, dz: Number(msg.dz) || 0 });
    state.intents++;
    emitStatus();
  }

  /* ---------- 房主：广播快照 ---------- */
  function snapshot() {
    const s = battle.state;
    const us = [];
    for (const u of battle.units) {
      if (!u.alive) continue;
      us.push({
        id: u.id, k: u.kind, t: u.team, ht: u.heroType || null, v: u.variant || null,
        x: Math.round(u.pos.x * 100) / 100, z: Math.round(u.pos.z * 100) / 100, hp: Math.ceil(u.hp)
      });
    }
    return {
      t: 'snap', tm: Math.round(s.time * 30) / 1000,
      s: {
        time: Math.round(s.time * 100) / 100, blueKills: s.blueKills, redKills: s.redKills,
        goldG: Math.round(s.gold.blue), goldR: Math.round(s.gold.red),
        phase: s.phase, winner: s.winner
      },
      u: us
    };
  }
  function broadcastSnap() {
    if (state.role !== 'host' || !transport) return false;
    const snap = snapshot();
    const ok = transport.publish(topicHost(state.code), JSON.stringify(snap));
    if (ok) state.snaps++;
    return ok;
  }

  /* ---------- 访客：上报意图 ---------- */
  function sendIntent(msg) {
    if (state.role !== 'guest' || !transport) return false;
    return transport.publish(topicIn(state.code), JSON.stringify(Object.assign({ t: 'intent', cid: 'g' }, msg)));
  }

  /* 访客收到房主快照：补建单位并同步位置 / 血量 / 对局状态 */
  function applySnap(msg) {
    if (!msg || msg.t !== 'snap') return false;
    const s = msg.s || {};
    battle.state.time = Number(s.time) || 0;
    battle.state.blueKills = s.blueKills || 0; battle.state.redKills = s.redKills || 0;
    battle.state.gold = { blue: s.goldBlue != null ? s.goldBlue : (s.goldG || 0), red: s.goldRed != null ? s.goldRed : (s.goldR || 0) };
    battle.state.phase = s.phase || 'playing';
    battle.state.winner = s.winner || null;
    const seen = new Set();
    for (const e of (msg.u || [])) {
      seen.add(e.id);
      const u = battle.ensureUnit({ id: e.id, k: e.k, t: e.t, ht: e.ht, v: e.v, x: e.x, z: e.z });
      u.alive = true; u.hp = Math.min(u.maxHp, e.hp != null ? e.hp : u.maxHp);
      u.pos.set(e.x || 0, 0, e.z || 0); u.prev.copy(u.pos);
      if (u.mesh) u.mesh.visible = true;
    }
    for (const u of battle.units) {
      if (!u.persistent && !seen.has(u.id)) {
        if (u.alive) { u.alive = false; if (u.mesh) u.mesh.visible = false; if (u.hpBar) u.hpBar.visible = false; }
      }
    }
    state.snaps++; state.lastSnap = msg; state.lastSnapAt = Date.now();
    if (onGuestSnap) { try { onGuestSnap(msg); } catch (err) {} }
    emitStatus();
    return true;
  }

  function handleMessage(topic, payload) {
    const msg = parse(payload);
    if (!msg) return;
    if (state.role === 'host' && topic === topicIn(state.code)) handleHostMessage(msg);
    else if (state.role === 'guest' && topic === topicHost(state.code)) {
      if (msg.t === 'lobby') {
        state.mode = msg.mode === 'coop' ? 'coop' : 'duel';
        state.peer = 'host';
        if (onGuestLobby) { try { onGuestLobby(msg); } catch (err) {} }
        emitStatus();
      } else if (msg.t === 'snap') applySnap(msg);
    }
  }

  hook();

  return {
    state, startHost, join, leave, broadcastSnap, sendIntent, applySnap, handleMessage,
    setTransport, snapshot, topics: { host: topicHost, in: topicIn }
  };
}
