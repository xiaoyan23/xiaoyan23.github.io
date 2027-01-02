/* ============ 斗地主 · 残局工坊（自定义残局 + 分享码） ============
   本地保存自定义 2 人残局，支持摆牌、目标手数、AI 难度、分享码导入导出。 */
var EndStudio = (function () {
  'use strict';

  var KEY = 'xy23dizhu.endstudio.v1';
  var MAX_EACH = 12;
  var RANKS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  var COPIES = { 16: 1, 17: 1 };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function copiesOf(r) { return COPIES[r] || 4; }
  function validAi(a) { return ['easy', 'normal', 'hard', 'master'].indexOf(a) >= 0 ? a : 'normal'; }
  function cleanText(s, n) { return String(s || '').replace(/[<>]/g, '').trim().slice(0, n); }

  function load() {
    try {
      var arr = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (d) { return d && d.id && Array.isArray(d.hands); }).slice(0, 50);
    } catch (e) { return []; }
  }
  function persist(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} }

  function validate(def) {
    if (!def || typeof def !== 'object') return { ok: false, err: '残局数据无效' };
    var h = def.hands;
    if (!Array.isArray(h) || h.length !== 2 || !Array.isArray(h[0]) || !Array.isArray(h[1])) return { ok: false, err: '需要两副手牌（你 / 电脑）' };
    if (!h[0].length || !h[1].length) return { ok: false, err: '双方手牌都不能为空' };
    if (h[0].length > MAX_EACH || h[1].length > MAX_EACH) return { ok: false, err: '每方最多 ' + MAX_EACH + ' 张牌' };
    var used = {};
    for (var p = 0; p < 2; p++) {
      for (var i = 0; i < h[p].length; i++) {
        var r = Number(h[p][i]);
        if (RANKS.indexOf(r) < 0) return { ok: false, err: '存在无效点数：' + h[p][i] };
        used[r] = (used[r] || 0) + 1;
        if (used[r] > copiesOf(r)) return { ok: false, err: '点数 ' + r + ' 超过可用张数（最多 ' + copiesOf(r) + ' 张）' };
      }
    }
    var par = Math.max(1, Math.min(99, Math.round(Number(def.par) || 1)));
    return { ok: true, def: {
      id: def.id && /^cs_[A-Za-z0-9_]+$/.test(def.id) ? def.id : ('cs_' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36)),
      name: cleanText(def.name, 12) || '自定义残局',
      desc: cleanText(def.desc, 80) || '自定义残局：你先出牌，用尽量少的出手次数走完手牌。',
      par: par, ai: validAi(def.ai), hands: [h[0].map(Number), h[1].map(Number)], inDaily: def.inDaily === true,
      createdAt: Number(def.createdAt) || Date.now()
    } };
  }

  function save(def) {
    var v = validate(def);
    if (!v.ok) return v;
    var list = load(), hit = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === v.def.id) { hit = i; break; }
    if (hit >= 0) list[hit] = v.def; else list.unshift(v.def);
    persist(list.slice(0, 50));
    return { ok: true, def: v.def };
  }
  function remove(id) {
    var list = load().filter(function (d) { return d.id !== id; });
    persist(list);
  }
  function all() { return load(); }
  function get(id) {
    var list = load();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function dailyDefs() { return load().filter(function (d) { return d.inDaily === true; }); }
  function nextOf(id) {
    var list = load();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list.length > 1 ? list[(i + 1) % list.length].id : id;
    return list.length ? list[0].id : '';
  }

  function pool() {
    var p = {}, id = 0, r, s;
    for (r = 3; r <= 15; r++) { p[r] = []; for (s = 0; s < 4; s++) p[r].push({ id: id++, r: r, s: s }); }
    p[16] = [{ id: id++, r: 16, s: 4 }];
    p[17] = [{ id: id++, r: 17, s: 4 }];
    return p;
  }
  function sortHand(a) { return a.slice().sort(function (x, y) { return (x.r - y.r) || (x.s - y.s); }); }
  function build(id) {
    var d = get(id);
    if (!d) return null;
    var p = pool();
    function take(r) {
      r = Number(r);
      if (!p[r] || !p[r].length) throw new Error('残局牌面超过张数：' + r);
      return p[r].shift();
    }
    var hands = [sortHand(d.hands[0].map(take)), sortHand(d.hands[1].map(take))];
    return { id: d.id, name: d.name, desc: d.desc, par: d.par, ai: d.ai, hands: hands, custom: true };
  }

  /* 分享码：ES1.<base64url(JSON)>，完整包含名称、说明、目标手数与双方点数 */
  function b64uEncode(str) {
    var bytes = unescape(encodeURIComponent(str));
    var b = btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return b;
  }
  function b64uDecode(s) {
    s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var raw = atob(s);
    try { return decodeURIComponent(escape(raw)); } catch (e) { return raw; }
  }
  function encode(def) {
    var v = validate(def);
    if (!v.ok) return '';
    var d = v.def;
    var payload = { v: 1, n: d.name, d: d.desc, p: d.par, a: d.ai, h: d.hands };
    try { return 'ES1.' + b64uEncode(JSON.stringify(payload)); } catch (e) { return ''; }
  }
  function decode(code) {
    code = String(code || '').trim();
    if (code.indexOf('ES1.') !== 0) return { ok: false, err: '分享码格式不正确（应以 ES1. 开头）' };
    try {
      var o = JSON.parse(b64uDecode(code.slice(4)));
      if (!o || o.v !== 1) return { ok: false, err: '分享码版本不支持' };
      var def = { id: 'cs_' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36), name: o.n, desc: o.d, par: o.p, ai: o.a, hands: o.h, inDaily: false };
      return validate(def);
    } catch (e) { return { ok: false, err: '分享码解析失败，请检查是否完整复制' }; }
  }
  function importCode(code) {
    var r = decode(code);
    if (!r.ok) return r;
    return save(r.def);
  }

  return {
    RANKS: RANKS, MAX_EACH: MAX_EACH, copiesOf: copiesOf, validAi: validAi,
    all: all, get: get, save: save, remove: remove, build: build, nextOf: nextOf, dailyDefs: dailyDefs,
    encode: encode, decode: decode, importCode: importCode, validate: validate, cleanText: cleanText
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = EndStudio;
