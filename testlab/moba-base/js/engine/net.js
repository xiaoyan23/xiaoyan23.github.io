/* 联机传输层（Net）：MQTT over WSS，只在用户点「创建/加入房间」时才懒加载 mqtt.js。
   离线 / 无网络时保持 status='offline'，publish 返回 false，不影响单机逻辑。
   接口：
     Net.status() / connect() / close() / connected()
     Net.subscribe(topic) / unsubscribe(topic) / publish(topic, str)
     Net.onMessage(fn) / onStatus(fn)
     Net.genCode() / available() / lastError() */

const URL_DEFAULT = 'wss://broker.emqx.io:8084/mqtt';
const MQTT_CDN = 'https://unpkg.com/mqtt@5.10.3/dist/mqtt.min.js';

function randHex(n) {
  const b = new Uint8Array(n);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < n; i++) b[i] = Math.floor(Math.random() * 256);
  let s = '';
  for (let j = 0; j < b.length; j++) s += ('0' + b[j].toString(16)).slice(-2);
  return s;
}

export function createNet() {
  const msgHandlers = [];
  const statusHandlers = [];
  let status = 'offline';
  let client = null;
  let connected = false;
  let connecting = null;
  let libPromise = null;
  let lastError = '';
  const topics = {};

  function setStatus(s) {
    status = s;
    for (const fn of statusHandlers) { try { fn(s); } catch (e) {} }
  }
  function emitMessage(topic, payload) {
    for (const fn of msgHandlers) { try { fn(topic, payload); } catch (e) {} }
  }

  function mqttLib() {
    return (typeof window !== 'undefined' && window.mqtt && window.mqtt.connect) ? window.mqtt : null;
  }
  function loadLib() {
    const lib = mqttLib();
    if (lib) return Promise.resolve(lib);
    if (typeof document === 'undefined') return Promise.reject(new Error('当前环境不支持浏览器脚本加载'));
    if (libPromise) return libPromise;
    libPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = MQTT_CDN;
      s.async = true;
      s.onload = () => {
        if (mqttLib()) resolve(window.mqtt);
        else { libPromise = null; reject(new Error('MQTT 库加载异常')); }
      };
      s.onerror = () => { libPromise = null; lastError = 'MQTT 库加载失败（请检查网络后刷新）'; reject(new Error(lastError)); };
      document.head.appendChild(s);
    });
    return libPromise;
  }
  function doSubscribe(t) {
    if (!client || !connected) return;
    try { client.subscribe(t, { qos: 1 }, () => {}); } catch (e) {}
  }

  function connect() {
    if (connected) return Promise.resolve(true);
    if (connecting) return connecting;
    setStatus('connecting');
    connecting = loadLib().then(lib => new Promise((resolve, reject) => {
      let done = false;
      let c;
      try {
        c = lib.connect(URL_DEFAULT, {
          clientId: 'moba_' + randHex(8), clean: true, keepalive: 30,
          reconnectPeriod: 1500, connectTimeout: 6000, protocolVersion: 4
        });
      } catch (e) { connecting = null; setStatus('offline'); reject(e); return; }
      client = c;
      const timer = setTimeout(() => {
        if (done) return;
        done = true; connecting = null; lastError = '连接信令服务器超时';
        try { c.end(true); } catch (e) {}
        setStatus('offline');
        reject(new Error(lastError));
      }, 9000);
      c.on('connect', () => {
        connected = true; lastError = '';
        Object.keys(topics).forEach(doSubscribe);
        setStatus('online');
        if (!done) { done = true; clearTimeout(timer); connecting = null; resolve(true); }
      });
      c.on('message', (topic, payload) => {
        let str = '';
        try { str = payload.toString(); } catch (e) {}
        emitMessage(topic, str);
      });
      c.on('reconnect', () => { if (!connected) setStatus('reconnecting'); });
      c.on('close', () => { if (connected) { connected = false; setStatus('offline'); } });
      c.on('offline', () => { if (connected) { connected = false; setStatus('offline'); } });
      c.on('error', err => { lastError = (err && err.message) || '连接错误'; });
    })).catch(err => { connecting = null; setStatus('offline'); throw err; });
    return connecting;
  }

  function close() {
    if (client) { try { client.end(true); } catch (e) {} }
    client = null; connected = false; connecting = null;
    setStatus('offline');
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
  function genCode() {
    const b = new Uint8Array(4);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(b);
    else for (let i = 0; i < 4; i++) b[i] = Math.floor(Math.random() * 256);
    const n = ((b[0] << 24) >>> 0) % 900000 + 100000;
    return String(n);
  }

  return {
    URL: URL_DEFAULT,
    status: () => status,
    connected: () => connected,
    connect, close, subscribe, unsubscribe, publish, onMessage, onStatus,
    genCode,
    available: () => !!mqttLib(),
    lastError: () => lastError
  };
}
