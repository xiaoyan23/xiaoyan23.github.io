/* 联机传输层占位（预留接口，当前不联网）。
   以后接“联机打 AI”：沿用 home/dizhu/js/net.js 的同一套做法——
   公共 MQTT(WSS) 或自建 WebSocket + 房主权威 + AES-GCM 加密，
   只要保持下面的接口不变，game 层和网络细节互不感知：
     Net.status() / connect() / close() / subscribe(topic) / unsubscribe(topic)
     Net.publish(topic, str) / onMessage(fn) / onStatus(fn)
   game 层只需要收发“房间 + 指令消息”之类的结构化数据。 */

export function createNet() {
  const msgHandlers = [];
  const statusHandlers = [];
  let status = 'offline';

  function setStatus(s) {
    status = s;
    statusHandlers.forEach(fn => { try { fn(s); } catch (e) {} });
  }

  return {
    status: () => status,
    async connect() { setStatus('unavailable'); return false; },
    close() { setStatus('offline'); },
    subscribe() {},
    unsubscribe() {},
    publish() { return false; },
    onMessage(fn) { msgHandlers.push(fn); },
    onStatus(fn) { statusHandlers.push(fn); }
  };
}
