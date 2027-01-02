/* ============================================================
 * 赛事模拟器 · share.js —— 单赛事只读共享（实时跟随）
 *   - lan：本机一键服务（网页可下载启动包，每个用户独立开启）+ SSE 推送，仅局域网可见
 *   - net：复用斗地主思路，MQTT over WSS + AES-GCM（6 位共享码派生密钥）
 *   房主只发布只读快照；观众只订阅，不发布任何写指令。
 * ============================================================ */
var LiveShare = (function () {
  'use strict';

  var MQTT_URLS = ['wss://broker-cn.emqx.io:8084/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
  var TOP = 'xy23sim/share/';
  var LOCAL = 'http://127.0.0.1:8765';
  var BEAT_MS = 4000;
  var OFFLINE_MS = 12000;
  var MAX_MQTT = 700000; // EMQX 默认单条 MQTT 报文上限 1MB，AES-GCM+base64 约 1.34 倍，700KB 明文 ≈ 940KB 密文留足余量

  var S = {
    role: '', mode: '', code: '', tId: '', seq: 0, getDb: null,
    mqtt: null, key: null, es: null, hostEs: null, timer: null, watch: null, beat: null,
    lastSnap: '', lastAt: 0, lanIps: [], localBase: LOCAL, localPort: 8765, guesses: [],
    recCode: '', actor: '', recName: '', locks: {}, recorders: {}, oplog: [], pending: {}
  };
  var statusFn = null, snapFn = null, guessFn = null, cmdFn = null, collabFn = null;
  var LOCK_TTL = 25000, REC_TTL = 35000, LOG_MAX = 40;

  function enc(s) { return new TextEncoder().encode(String(s)); }
  function dec(b) { return new TextDecoder().decode(b); }
  function b64(buf) {
    var a = new Uint8Array(buf), s = '';
    for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return btoa(s);
  }
  function unb64(str) {
    var s = atob(str), b = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }
  function subtle() { return (window.crypto && window.crypto.subtle) ? window.crypto.subtle : null; }
  function genCode() {
    var b = new Uint8Array(4);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
    else for (var i = 0; i < 4; i++) b[i] = Math.floor(Math.random() * 256);
    return String(((b[0] << 24) >>> 0) % 900000 + 100000);
  }
  function deriveKey(code) {
    var st = subtle();
    if (!st) return Promise.reject(new Error('当前环境不支持 Web Crypto（需 HTTPS 或 localhost）'));
    return st.importKey('raw', enc('share|' + code), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return st.deriveKey({ name: 'PBKDF2', salt: enc('xy23sim-share-v1'), iterations: 20000, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function encrypt(key, obj) {
    var st = subtle(); if (!st) return Promise.reject(new Error('Web Crypto 不可用'));
    var iv = new Uint8Array(12);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(iv);
    else for (var i = 0; i < 12; i++) iv[i] = Math.floor(Math.random() * 256);
    return st.encrypt({ name: 'AES-GCM', iv: iv }, key, enc(JSON.stringify(obj))).then(function (ct) {
      var out = new Uint8Array(12 + ct.byteLength);
      out.set(iv, 0); out.set(new Uint8Array(ct), 12);
      return 'e1:' + b64(out);
    });
  }
  function decrypt(key, str) {
    var st = subtle(); if (!st) return Promise.reject(new Error('Web Crypto 不可用'));
    if (typeof str !== 'string' || str.indexOf('e1:') !== 0) return Promise.resolve(null);
    try {
      var all = unb64(str.slice(3));
      if (all.length < 17) return Promise.resolve(null);
      return st.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, key, all.slice(12)).then(function (pt) {
        try { return JSON.parse(dec(pt)); } catch (e) { return null; }
      }).catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }
  function loadMqtt() {
    if (window.mqtt && window.mqtt.connect) return Promise.resolve(window.mqtt);
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js';
      s.onload = function () { (window.mqtt && window.mqtt.connect) ? resolve(window.mqtt) : reject(new Error('MQTT 库加载失败')); };
      s.onerror = function () { reject(new Error('MQTT 库加载失败，请检查网络')); };
      document.head.appendChild(s);
    });
  }
  function emitStatus(s) { if (statusFn) { try { statusFn(s); } catch (e) {} } }
  function emitSnap(snap) {
    if (!snap || !snap.db || !snap.db.tournaments || !snap.db.tournaments[snap.tId]) return;
    if (snap.code && S.code && snap.code !== S.code) return; // 丢弃其他共享码的消息
    S.lastAt = Date.now();
    if (snapFn) { try { snapFn(snap); } catch (e) {} }
  }
  function emitGuess(list) {
    if (!Array.isArray(list)) return;
    S.guesses = list.slice(-500);
    if (guessFn) { try { guessFn(S.guesses); } catch (e) {} }
  }
  function broadcastGuesses() {
    if (S.mode !== 'net' || !S.key) return;
    encrypt(S.key, { kind: 'guess', code: S.code, guesses: S.guesses })
      .then(function (e) { mqttPub(e); }).catch(function () {});
  }
  function snapOf(getDb, tId) {
    var db = getDb();
    var t = db && db.tournaments && db.tournaments[tId];
    if (!t) return null;
    return {
      app: 'ow-tournament-share', v: 1, code: S.code, tId: tId,
      ts: Date.now(), seq: ++S.seq,
      db: { v: 1, rev: db.rev || 0, tournaments: {}, order: [tId] }
    };
  }
  function fillSnap(snap, getDb, tId) {
    var db = getDb();
    var t = db && db.tournaments && db.tournaments[tId];
    if (t) { snap.db.tournaments[tId] = t; snap.db.rev = db.rev || 0; }
    if (S.role === 'host' && S.recCode) snap.collab = collabMeta();
    return snap;
  }
  function apiPost(path, obj) {
    return fetch(S.localBase + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj || {})
    }).then(function (r) { return r.json(); });
  }
  function lanPing() {
    if (typeof fetch !== 'function') throw new Error('当前浏览器不支持 fetch，无法使用局域网共享');
    return fetch(LOCAL + '/api/ping').then(function (r) { return r.json(); }).then(function (p) {
      if (p && p.ok && p.port) {
        S.localPort = p.port;
        S.localBase = 'http://127.0.0.1:' + p.port;
        S.lanIps = p.lanIps || [];
      }
      return p;
    }).catch(function () { return null; });
  }
  function mqttOnce(lib, url) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var c;
      try {
        c = lib.connect(url, {
          clientId: 'sim_' + Math.random().toString(16).slice(2, 10),
          clean: true, keepalive: 30, reconnectPeriod: 2000, connectTimeout: 6000, protocolVersion: 4
        });
      } catch (e) { reject(e); return; }
      S.mqtt = c;
      var timer = setTimeout(function () {
        if (done) return;
        done = true; reject(new Error('连接共享服务超时'));
        try { c.end(true); } catch (e) {}
        if (S.mqtt === c) S.mqtt = null;
      }, 9000);
      c.on('connect', function () {
        if (!done) { done = true; clearTimeout(timer); resolve(true); }
        emitStatus('online');
      });
      c.on('message', function (topic, payload) {
        if (topic !== TOP + S.code + '/pub' && topic !== TOP + S.code + '/guess' && topic !== TOP + S.code + '/collab') return;
        var str = ''; try { str = payload.toString(); } catch (e) { return; }
        decrypt(S.key, str).then(function (obj) {
          if (!obj || (obj.code && S.code && obj.code !== S.code)) return;
          if (obj.kind === 'collab') {
            if (S.role === 'host') handleHostCollab(obj);
            else if (S.role === 'recorder') handleRecCollab(obj);
            return;
          }
          if (obj.kind === 'guess') {
            if (Array.isArray(obj.guesses)) emitGuess(obj.guesses);
            return;
          }
          if (topic === TOP + S.code + '/pub') emitSnap(obj);
          else if (S.role === 'host' && obj.t === 'guess' && obj.guess) {
            if (!S.guesses.some(function (g) { return g && g.id === obj.guess.id; })) {
              S.guesses.push(obj.guess);
              S.guesses = S.guesses.slice(-500);
              emitGuess(S.guesses);
              broadcastGuesses();
            }
          }
        });
      });
      c.on('reconnect', function () { emitStatus('reconnecting'); });
      c.on('offline', function () { emitStatus('offline'); });
      c.on('close', function () { emitStatus('offline'); });
      c.on('error', function () { if (!done && !c.connected) { /* 等待超时或切换备用节点 */ } });
    });
  }
  function mqttConnect() {
    return loadMqtt().then(function (lib) {
      var i = 0;
      function attempt() {
        return mqttOnce(lib, MQTT_URLS[i]).catch(function (e) {
          i++;
          if (i < MQTT_URLS.length) return attempt();
          throw new Error('连接共享服务超时（国内/海外节点均不可用）');
        });
      }
      return attempt();
    });
  }
  function mqttPub(str) {
    if (!S.mqtt) return false;
    try { S.mqtt.publish(TOP + S.code + '/pub', str, { qos: 1, retain: false }); return true; }
    catch (e) { return false; }
  }
  function closeConn() {
    if (S.timer) { clearInterval(S.timer); S.timer = null; }
    if (S.watch) { clearInterval(S.watch); S.watch = null; }
    if (S.beat) { clearInterval(S.beat); S.beat = null; }
    if (S.es) { try { S.es.close(); } catch (e) {} S.es = null; }
    if (S.hostEs) { try { S.hostEs.close(); } catch (e) {} S.hostEs = null; }
    if (S.mqtt) { try { S.mqtt.end(true); } catch (e) {} S.mqtt = null; }
    S.pending = {};
  }
  function jsonOf(snap) { return JSON.stringify(snap); }

  /* ---------- 房主：开始 / 广播 / 停止 ---------- */
  function hostStart(mode, code, tId, getDb, onStatus) {
    closeConn();
    S.role = 'host'; S.mode = mode; S.code = code; S.tId = tId; S.seq = 0; S.getDb = getDb;
    statusFn = onStatus || null; snapFn = null; S.guesses = [];
    S.lastSnap = '';
    if (mode === 'lan') {
      return lanPing().then(function (p) {
        if (!p || !p.ok) throw new Error('未启动局域网服务：请先下载并双击「赛事模拟器-局域网启动器.bat」');
        return apiPost('/api/share/open', { code: code });
      }).then(function () {
        hostBeat(getDb);
        S.timer = setInterval(function () { hostBeat(getDb); }, BEAT_MS);
        emitStatus('online');
        return true;
      });
    }
    return deriveKey(code).then(function (k) {
      S.key = k; return mqttConnect();
    }).then(function () {
      S.mqtt.subscribe(TOP + code + '/pub', { qos: 1 });
      S.mqtt.subscribe(TOP + code + '/guess', { qos: 1 });
      S.mqtt.subscribe(TOP + code + '/collab', { qos: 1 });
      hostBeat(getDb);
      S.timer = setInterval(function () { hostBeat(getDb); }, BEAT_MS);
      return true;
    });
  }
  function hostBeat(getDb) {
    var snap = snapOf(getDb, S.tId);
    if (!snap) return;
    fillSnap(snap, getDb, S.tId);
    var txt = jsonOf(snap);
    if (S.mode === 'lan') {
      if (txt === S.lastSnap) return; // 局域网服务会缓存最新快照，新观众连接时直接下发
      apiPost('/api/share/push', { code: S.code, snap: snap }).catch(function () { emitStatus('offline'); });
    } else if (S.key) {
      // MQTT 不保留消息：每 4 秒重发一次，新观众最多等 4 秒即可看到当前快照
      if (txt.length > MAX_MQTT) { emitStatus('tooLarge'); return; }
      encrypt(S.key, snap).then(function (e) { if (mqttPub(e)) emitStatus('online'); else emitStatus('offline'); })
        .catch(function () { emitStatus('offline'); });
    }
    S.lastSnap = txt;
  }
  function hostStop() {
    var p = (S.role === 'host' && S.mode === 'lan') ? apiPost('/api/share/stop', { code: S.code }).catch(function () {}) : Promise.resolve();
    closeConn();
    S.role = ''; S.key = null; S.lastSnap = ''; S.recCode = ''; S.locks = {}; S.recorders = {};
    return p;
  }

  /* ---------- 观众：自动识别局域网 / 跨网，只订阅 ---------- */
  function viewerStart(code, onSnap, onStatus) {
    closeConn();
    S.role = 'viewer'; S.mode = 'net'; S.code = code; S.seq = 0;
    statusFn = onStatus || null; snapFn = onSnap || null; S.guesses = [];
    S.lastAt = Date.now();
    var tryLan = (typeof fetch === 'function')
      ? fetch('/api/ping').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      : Promise.resolve(null);
    return tryLan.then(function (p) {
      if (p && p.ok) {
        S.mode = 'lan';
        emitStatus('online');
        return fetch('/api/share?code=' + encodeURIComponent(code)).then(function (r) { return r.json(); }).then(function (o) {
          if (o && o.snap) emitSnap(o.snap);
          if (o && o.guesses) emitGuess(o.guesses);
          var es = new EventSource('/api/share/stream?code=' + encodeURIComponent(code));
          S.es = es;
          es.onmessage = function (ev) {
            try {
              var o2 = JSON.parse(ev.data);
              if (o2 && o2.kind === 'guess') emitGuess(o2.guesses);
              else emitSnap(o2);
            } catch (e) {}
          };
          es.onerror = function () { emitStatus('reconnecting'); };
          return true;
        });
      }
      if (!subtle()) throw new Error('当前环境不支持加密（需 HTTPS 或 localhost）');
      return deriveKey(code).then(function (k) {
        S.key = k; return mqttConnect();
      }).then(function () {
        S.mqtt.subscribe(TOP + code + '/pub', { qos: 1 });
        S.mqtt.subscribe(TOP + code + '/guess', { qos: 1 });
        S.watch = setInterval(function () {
          emitStatus(Date.now() - S.lastAt > OFFLINE_MS ? 'offline' : 'online');
        }, 3000);
        return true;
      });
    });
  }

  function viewerUrl(mode, code) {
    if (mode === 'lan') {
      var ip = S.lanIps[0] || '127.0.0.1';
      return 'http://' + ip + ':' + (S.localPort || 8765) + '/?share=' + code;
    }
    return location.origin + location.pathname + '?share=' + code;
  }
  function active() { return !!S.role; }
  function info() { return { role: S.role, mode: S.mode, code: S.code, tId: S.tId }; }
  function guesses() { return S.guesses.slice(); }
  function sendGuess(g) {
    if (!S.role || !S.code || !g) return Promise.resolve(false);
    if (S.mode === 'lan') return apiPost('/api/share/guess', { code: S.code, guess: g }).then(function (r) { return !!(r && r.ok); });
    if (!S.key) return Promise.resolve(false);
    return encrypt(S.key, { t: 'guess', code: S.code, guess: g })
      .then(function (e) { return mqttPub(e); }).catch(function () { return false; });
  }

  /* ---------- 协作录分：房主权威写，录分员发指令 + 场次锁 + 操作日志 ---------- */
  function uid() {
    var b = new Uint8Array(4);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
    else for (var i = 0; i < 4; i++) b[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  function prune() {
    var now = Date.now();
    Object.keys(S.locks).forEach(function (k) { if (now - S.locks[k].ts > LOCK_TTL) delete S.locks[k]; });
    Object.keys(S.recorders).forEach(function (k) { if (now - S.recorders[k].at > REC_TTL) delete S.recorders[k]; });
  }
  function pushNow() {
    if (S.role === 'host' && S.getDb) { try { hostBeat(S.getDb); } catch (e) {} }
  }
  function collabMeta() {
    prune();
    return {
      on: !!S.recCode,
      locks: JSON.parse(JSON.stringify(S.locks)),
      recorders: JSON.parse(JSON.stringify(S.recorders)),
      ops: S.oplog.length
    };
  }
  function resolvePending(cid, val) {
    var p = S.pending[cid];
    if (!p) return;
    delete S.pending[cid];
    clearTimeout(p.t);
    p.res(val);
  }
  function mqttPubCollab(str) {
    if (!S.mqtt) return false;
    try { S.mqtt.publish(TOP + S.code + '/collab', str, { qos: 1, retain: false }); return true; }
    catch (e) { return false; }
  }
  function sendCollab(msg, to, waitAck) {
    var env = {
      kind: 'collab', code: S.code, rec: S.recCode,
      from: S.role === 'host' ? 'host' : S.actor, to: to || '', msg: msg
    };
    // 先登记等待 ACK，再发出指令，避免本机服务极快回包造成竞态
    var wait = null;
    if (waitAck && msg && msg.cid) {
      wait = new Promise(function (resolve) {
        var t = setTimeout(function () { delete S.pending[msg.cid]; resolve({ ok: false, err: 'timeout' }); }, 8000);
        S.pending[msg.cid] = { res: resolve, t: t };
      });
    }
    var p;
    if (S.mode === 'lan') {
      p = apiPost('/api/collab/send', {
        code: S.code, rec: S.recCode, as: S.role === 'host' ? 'host' : 'rec',
        to: to || '', msg: env
      }).then(function (r) { return !!(r && r.ok); }).catch(function () { return false; });
    } else if (S.key && S.mqtt) {
      p = encrypt(S.key, env).then(function (e) { return mqttPubCollab(e); }).catch(function () { return false; });
    } else p = Promise.resolve(false);
    return wait || p;
  }
  function sendCmd(kind, data) {
    var cid = uid();
    return sendCollab(Object.assign({ kind: kind, cid: cid }, data || {}), '', true);
  }
  function handleHostCollab(env) {
    if (!S.recCode || !env || env.rec !== S.recCode || env.from === 'host') return;
    var m = env.msg || {}, actor = env.from;
    if (!actor) return;
    prune();
    if (!S.recorders[actor]) S.recorders[actor] = { name: m.name || ('录分员-' + actor.slice(-4)), at: Date.now() };
    else {
      S.recorders[actor].at = Date.now();
      if (m.name) S.recorders[actor].name = m.name;
    }
    if (m.kind === 'ping') return;
    var ack = function (ok, extra) {
      sendCollab(Object.assign({ kind: 'ack', cid: m.cid, ok: !!ok }, extra || {}), actor, false);
    };
    if (m.kind === 'hello') { ack(true); return; }
    if (m.kind === 'lock') {
      var lk = S.locks[m.mid];
      if (lk && lk.actor !== actor) { ack(false, { err: 'locked', holder: lk.name }); return; }
      S.locks[m.mid] = { actor: actor, name: S.recorders[actor].name, ts: Date.now() };
      ack(true); pushNow();
      return;
    }
    if (m.kind === 'unlock') {
      if (S.locks[m.mid] && S.locks[m.mid].actor === actor) delete S.locks[m.mid];
      ack(true); pushNow();
      return;
    }
    if (m.kind === 'cmd') {
      var lk2 = S.locks[m.mid];
      if (!lk2 || lk2.actor !== actor) { ack(false, { err: 'noLock', holder: lk2 ? lk2.name : '' }); return; }
      if (!cmdFn) { ack(false, { err: 'noHandler' }); return; }
      try {
        var r = cmdFn(m, actor, S.recorders[actor].name);
        ack(!(r && r.err), { err: r && r.err });
      } catch (e) { ack(false, { err: (e && e.message) || String(e) }); }
    }
  }
  function handleRecCollab(env) {
    if (!env) return;
    if (env.to && env.to !== S.actor) return;
    var m = env.msg || {};
    if (m.kind === 'ack') { resolvePending(m.cid, m); return; }
    if (m.kind === 'collab-meta' && m.on === false) {
      if (collabFn) { try { collabFn({ off: true }); } catch (e) {} }
    }
  }
  function hostEsStart() {
    if (S.mode !== 'lan' || S.hostEs || typeof EventSource !== 'function') return;
    S.hostEs = new EventSource(S.localBase + '/api/share/stream?code=' + encodeURIComponent(S.code) + '&as=host');
    S.hostEs.onmessage = function (ev) {
      try { var o = JSON.parse(ev.data); if (o && o.kind === 'collab') handleHostCollab(o); } catch (e) {}
    };
  }
  function collabEnable() {
    if (S.role !== 'host') return Promise.reject(new Error('只有房主能开启协作录分'));
    S.recCode = genCode();
    S.locks = {}; S.recorders = {};
    if (S.mode === 'lan') {
      hostEsStart();
      return apiPost('/api/collab/open', { code: S.code, recCode: S.recCode })
        .then(function (r) { if (!r || !r.ok) throw new Error('当前局域网服务不支持协作录分，请重新下载启动包'); pushNow(); return true; });
    }
    if (S.mqtt) S.mqtt.subscribe(TOP + S.code + '/collab', { qos: 1 });
    pushNow();
    return Promise.resolve(true);
  }
  function collabDisable() {
    S.recCode = ''; S.locks = {}; S.recorders = {};
    if (S.hostEs) { try { S.hostEs.close(); } catch (e) {} S.hostEs = null; }
    pushNow();
    if (S.mode === 'lan') return apiPost('/api/collab/close', { code: S.code }).catch(function () {});
    return Promise.resolve(true);
  }
  function collabResetCode() {
    if (S.role !== 'host' || !S.recCode) return Promise.resolve('');
    S.recCode = genCode(); S.locks = {}; S.recorders = {};
    pushNow();
    if (S.mode === 'lan') return apiPost('/api/collab/open', { code: S.code, recCode: S.recCode })
      .then(function () { return S.recCode; }).catch(function () { return ''; });
    return Promise.resolve(S.recCode);
  }
  function recorderUrl(mode, code, recCode) {
    var m = mode || S.mode, c = code || S.code, rc = recCode || S.recCode;
    var base = m === 'lan'
      ? 'http://' + (S.lanIps[0] || '127.0.0.1') + ':' + (S.localPort || 8765) + '/'
      : location.origin + location.pathname;
    return base + '?share=' + c + '&rec=' + rc;
  }
  function recorderStart(code, recCode, name, onSnap, onStatus, onCollab) {
    closeConn();
    S.role = 'recorder'; S.mode = 'net'; S.code = code; S.recCode = recCode; S.seq = 0;
    S.actor = uid(); S.recName = name || ('录分员-' + S.actor.slice(-4));
    S.locks = {}; S.recorders = {}; S.oplog = [];
    statusFn = onStatus || null; snapFn = onSnap || null; collabFn = onCollab || null;
    S.lastAt = Date.now();
    var tryLan = (typeof fetch === 'function')
      ? fetch('/api/ping').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      : Promise.resolve(null);
    return tryLan.then(function (p) {
      if (p && p.ok) {
        S.mode = 'lan';
        S.localPort = p.port || 8765; S.lanIps = p.lanIps || [];
        return fetch('/api/share?code=' + encodeURIComponent(code)).then(function (r) { return r.json(); }).then(function (o) {
          if (o && o.snap && o.snap.code === code) emitSnap(o.snap);
          if (o && o.guesses) emitGuess(o.guesses);
          if (!o || !o.collab) throw new Error('房主未开启协作录分或协作码已失效');
          var es = new EventSource('/api/share/stream?code=' + encodeURIComponent(code) +
            '&as=rec&rec=' + encodeURIComponent(recCode));
          S.es = es;
          es.onmessage = function (ev) {
            try {
              var o2 = JSON.parse(ev.data);
              if (!o2) return;
              if (o2.kind === 'collab') handleRecCollab(o2);
              else if (o2.kind === 'guess') emitGuess(o2.guesses);
              else emitSnap(o2);
            } catch (e) {}
          };
          es.onerror = function () { emitStatus('reconnecting'); };
          emitStatus('online');
          sendCmd('hello', { name: S.recName });
          S.beat = setInterval(function () { sendCmd('ping', { name: S.recName }); }, 8000);
          return true;
        });
      }
      if (!subtle()) throw new Error('当前环境不支持加密（需 HTTPS 或 localhost）');
      return deriveKey(code).then(function (k) {
        S.key = k; return mqttConnect();
      }).then(function () {
        S.mqtt.subscribe(TOP + code + '/pub', { qos: 1 });
        S.mqtt.subscribe(TOP + code + '/collab', { qos: 1 });
        S.watch = setInterval(function () {
          emitStatus(Date.now() - S.lastAt > OFFLINE_MS ? 'offline' : 'online');
        }, 3000);
        sendCmd('hello', { name: S.recName });
        S.beat = setInterval(function () { sendCmd('ping', { name: S.recName }); }, 8000);
        return true;
      });
    });
  }
  function forceUnlock(mid) {
    if (S.role !== 'host') return false;
    delete S.locks[mid];
    pushNow();
    return true;
  }
  function oplogAdd(entry) {
    S.oplog.push(entry);
    if (S.oplog.length > LOG_MAX) S.oplog.shift();
  }
  function oplog() { return S.oplog.slice(); }
  function oplogDropFrom(i) { S.oplog = S.oplog.slice(0, i); }
  function collabInfo() {
    return {
      on: !!S.recCode, recCode: S.recCode, actor: S.actor, name: S.recName,
      locks: S.locks, recorders: S.recorders,
      recorderUrl: S.recCode ? recorderUrl() : ''
    };
  }
  function setCmdHandler(fn) { cmdFn = fn; }
  function setCollabHandler(fn) { collabFn = fn; }

  return {
    genCode: genCode, deriveKey: deriveKey, encrypt: encrypt, decrypt: decrypt,
    hostStart: hostStart, hostStop: hostStop, viewerStart: viewerStart,
    viewerUrl: viewerUrl, active: active, info: info, guesses: guesses, sendGuess: sendGuess,
    collabEnable: collabEnable, collabDisable: collabDisable, collabResetCode: collabResetCode,
    collabInfo: collabInfo, recorderStart: recorderStart, recorderUrl: recorderUrl,
    sendCmd: sendCmd, forceUnlock: forceUnlock, oplogAdd: oplogAdd, oplog: oplog,
    oplogDropFrom: oplogDropFrom, pushNow: pushNow,
    setCmdHandler: setCmdHandler, setCollabHandler: setCollabHandler,
    _status: function (fn) { statusFn = fn; }, _snap: function (fn) { snapFn = fn; },
    _guess: function (fn) { guessFn = fn; }, _emitGuess: emitGuess,
    _close: closeConn, _MAX_MQTT: MAX_MQTT
  };
})();
