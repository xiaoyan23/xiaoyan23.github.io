/* ============ 斗地主 · 联机传输层（Net） ============
   只负责「传话」：MQTT over WSS 连接 / 订阅 / 发布 / 断线重连 / AES-GCM 加解密。
   以后要换服务器（自建 WebSocket / 其他 broker），只需保持这里的对外接口不变：
     Net.connect() / Net.close() / Net.connected()
     Net.subscribe(topic) / Net.unsubscribe(topic) / Net.publish(topic, str)
     Net.onMessage(fn) / Net.onStatus(fn)
     Net.deriveRoomKey(code) / Net.deriveSeatKey(code, token)
     Net.encrypt(key, obj) / Net.decrypt(key, str)
     Net.pubTopic(code) / Net.seatTopic(code, seat) / Net.genCode() / Net.genToken() / Net.genConnId()
   加密：AES-GCM 256，密钥由房间码 / 座位 token 经 PBKDF2(SHA-256) 派生；公共 broker 上只有密文。 */
var Net = (function () {
  'use strict';

  var URL_DEFAULT = 'wss://broker.emqx.io:8084/mqtt';
  var TOP_PREFIX = 'xy23dizhu/';
  var url = URL_DEFAULT;
  var client = null;
  var connected = false;
  var connecting = null;        /* Promise */
  var topics = {};              /* 已订阅主题集合 */
  var msgHandlers = [];
  var statusHandlers = [];
  var lastError = '';

  function enc(s) { return new TextEncoder().encode(String(s)); }
  function b64(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  }
  function unb64(str) {
    var s = atob(str), b = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }
  function randHex(n) {
    var b = new Uint8Array(n);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
    else for (var i = 0; i < n; i++) b[i] = Math.floor(Math.random() * 256);
    var s = '';
    for (var j = 0; j < b.length; j++) s += ('0' + b[j].toString(16)).slice(-2);
    return s;
  }
  function genCode() {
    var b = new Uint8Array(4);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
    else for (var i = 0; i < 4; i++) b[i] = Math.floor(Math.random() * 256);
    var n = ((b[0] << 24) >>> 0) % 900000 + 100000;
    return String(n);
  }
  function genToken() { return randHex(16); }
  function genConnId() { return randHex(8); }
  function pubTopic(code) { return TOP_PREFIX + code + '/pub'; }
  function seatTopic(code, seat) { return TOP_PREFIX + code + '/s' + seat; }

  /* ---------- 加解密 ---------- */
  var keyCache = {};
  function subtle() {
    return (window.crypto && window.crypto.subtle) ? window.crypto.subtle : null;
  }
  function derive(secret, salt) {
    var st = subtle();
    if (!st) return Promise.reject(new Error('当前环境不支持 Web Crypto（需要 HTTPS 或 localhost）'));
    var id = salt + '|' + secret;
    if (keyCache[id]) return keyCache[id];
    var p = st.importKey('raw', enc(secret), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return st.deriveKey({ name: 'PBKDF2', salt: enc(salt), iterations: 20000, hash: 'SHA-256' }, base,
        { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
    keyCache[id] = p;
    return p;
  }
  function deriveRoomKey(code) { return derive('room|' + code, 'xy23dizhu-v1'); }
  function deriveSeatKey(code, token) { return derive('seat|' + code + '|' + token, 'xy23dizhu-v1'); }
  function encrypt(key, obj) {
    var st = subtle();
    if (!st) return Promise.reject(new Error('Web Crypto 不可用'));
    var iv = new Uint8Array(12);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(iv);
    return st.encrypt({ name: 'AES-GCM', iv: iv }, key, enc(JSON.stringify(obj))).then(function (ct) {
      var out = new Uint8Array(12 + ct.byteLength);
      out.set(iv, 0); out.set(new Uint8Array(ct), 12);
      return 'e1:' + b64(out);
    });
  }
  function decrypt(key, str) {
    var st = subtle();
    if (!st) return Promise.reject(new Error('Web Crypto 不可用'));
    if (typeof str !== 'string' || str.indexOf('e1:') !== 0) return Promise.resolve(null);
    try {
      var all = unb64(str.slice(3));
      if (all.length < 17) return Promise.resolve(null);
      var iv = all.slice(0, 12), ct = all.slice(12);
      return st.decrypt({ name: 'AES-GCM', iv: iv }, key, ct).then(function (pt) {
        try { return JSON.parse(new TextDecoder().decode(pt)); } catch (e) { return null; }
      }).catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  /* ---------- 连接 / 订阅 / 发布 ---------- */
  function emitStatus(s) {
    for (var i = 0; i < statusHandlers.length; i++) { try { statusHandlers[i](s); } catch (e) {} }
  }
  function emitMessage(topic, payload) {
    for (var i = 0; i < msgHandlers.length; i++) { try { msgHandlers[i](topic, payload); } catch (e) {} }
  }
  function mqttLib() {
    return (typeof window !== 'undefined' && window.mqtt && window.mqtt.connect) ? window.mqtt : null;
  }
  function doSubscribe(t) {
    if (!client || !connected) return;
    try { client.subscribe(t, { qos: 1 }, function () {}); } catch (e) {}
  }
  function connect() {
    if (connected) return Promise.resolve(true);
    if (connecting) return connecting;
    var lib = mqttLib();
    if (!lib) { lastError = 'MQTT 库未加载（请检查网络后刷新）'; return Promise.reject(new Error(lastError)); }
    connecting = new Promise(function (resolve, reject) {
      var done = false;
      var cid = 'dz_' + randHex(8);
      var c;
      try {
        c = lib.connect(url, {
          clientId: cid, clean: true, keepalive: 30, reconnectPeriod: 1500, connectTimeout: 6000, protocolVersion: 4
        });
      } catch (e) { connecting = null; reject(e); return; }
      client = c;
      var timer = setTimeout(function () {
        if (done) return;
        done = true; connecting = null; lastError = '连接信令服务器超时';
        try { c.end(true); } catch (e) {}
        reject(new Error(lastError));
      }, 9000);
      c.on('connect', function () {
        connected = true; lastError = '';
        Object.keys(topics).forEach(doSubscribe);
        emitStatus('online');
        if (!done) { done = true; clearTimeout(timer); connecting = null; resolve(true); }
      });
      c.on('message', function (topic, payload) {
        var str = '';
        try { str = payload.toString(); } catch (e) {}
        emitMessage(topic, str);
      });
      c.on('reconnect', function () { emitStatus('reconnecting'); });
      c.on('close', function () {
        if (connected) { connected = false; emitStatus('offline'); }
      });
      c.on('offline', function () { if (connected) { connected = false; emitStatus('offline'); } });
      c.on('error', function (err) {
        lastError = (err && err.message) || '连接错误';
        if (!done && !connected) { /* 等待自动重连或超时 */ }
      });
    });
    return connecting;
  }
  function close() {
    if (client) { try { client.end(true); } catch (e) {} }
    client = null; connected = false; connecting = null;
  }
  function subscribe(t) {
    if (!t) return;
    topics[t] = 1;
    doSubscribe(t);
  }
  function unsubscribe(t) {
    delete topics[t];
    if (client && connected) { try { client.unsubscribe(t); } catch (e) {} }
  }
  function publish(t, payload) {
    if (!client || !connected) return false;
    try { client.publish(t, String(payload), { qos: 1, retain: false }); return true; } catch (e) { return false; }
  }
  function onMessage(fn) { if (typeof fn === 'function') msgHandlers.push(fn); }
  function onStatus(fn) { if (typeof fn === 'function') statusHandlers.push(fn); }
  function resetTopics() {
    /* 保留订阅记录，仅测试用 */
  }
  function clearTopics() { Object.keys(topics).forEach(function (k) { delete topics[k]; }); }

  return {
    URL: URL_DEFAULT,
    available: function () { return !!mqttLib() && !!subtle(); },
    connect: connect, close: close, connected: function () { return connected; },
    subscribe: subscribe, unsubscribe: unsubscribe, publish: publish,
    onMessage: onMessage, onStatus: onStatus,
    deriveRoomKey: deriveRoomKey, deriveSeatKey: deriveSeatKey,
    encrypt: encrypt, decrypt: decrypt,
    pubTopic: pubTopic, seatTopic: seatTopic,
    genCode: genCode, genToken: genToken, genConnId: genConnId,
    lastError: function () { return lastError; },
    _clearTopics: clearTopics
  };
})();