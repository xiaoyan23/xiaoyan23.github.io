/* ============================================================
 * OW 赛事模拟器 · util.js —— 通用工具
 * 纯函数，可在 node 测试中直接加载。
 * ============================================================ */
var UT = (function () {
  var seq = 0;

  function uid(p) {
    seq++;
    return (p || 'x') + Date.now().toString(36) + '-' + seq.toString(36) + '-' +
      Math.random().toString(36).slice(2, 7);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function clamp(n, a, b) { return n < a ? a : (n > b ? b : n); }

  function pow2ceil(n) { var s = 1; while (s < n) s *= 2; return s; }

  function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

  function fmtTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    function p(x) { return x < 10 ? '0' + x : '' + x; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
      ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function fmtDur(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return s + '秒';
    var m = Math.floor(s / 60);
    if (m < 60) return m + '分' + (s % 60) + '秒';
    return Math.floor(m / 60) + '时' + (m % 60) + '分';
  }

  // 数组洗牌（可注入 rng，测试用）
  function shuffle(arr, rng) {
    rng = rng || Math.random;
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  return { uid: uid, esc: esc, clamp: clamp, pow2ceil: pow2ceil, deepClone: deepClone, fmtTime: fmtTime, fmtDur: fmtDur, shuffle: shuffle };
})();
