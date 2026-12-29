/* ============ 轮盘 · 抽取引擎（指针几何 / 扇区落点 / 权重扇区 / 目标角度，可单测） ============ */
var WheelEngine = (function () {
  'use strict';

  var POINTER_MIN = 1, POINTER_MAX = 6;
  var WEIGHT_MIN = 1, WEIGHT_MAX = 5;

  function clampInt(v, lo, hi) {
    v = Math.round(Number(v));
    if (isNaN(v)) v = lo;
    return Math.max(lo, Math.min(hi, v));
  }
  function clampWeight(v) {
    v = Math.round(Number(v));
    if (isNaN(v)) v = WEIGHT_MIN;
    return Math.max(WEIGHT_MIN, Math.min(WEIGHT_MAX, v));
  }

  /* 角度归一化到 [0, 360) */
  function norm360(a) {
    a = a % 360;
    return a < 0 ? a + 360 : a;
  }

  /* 指针角度（度；12 点方向为 0，顺时针为正）。
     P 个指针沿圆周均匀分布：P=1 → 正上；P=2 → 正上 + 正下；P=4 → 上下左右。 */
  function pointerAngles(P) {
    P = clampInt(P, POINTER_MIN, POINTER_MAX);
    var out = [];
    for (var k = 0; k < P; k++) out.push(k * 360 / P);
    return out;
  }

  /* 扇区几何：weights[i] 为该选项权重（1–5，默认 1）。权重越大扇区越宽。
     返回 { n, weights, total, starts, spans, centers }（单位：度，从 0 顺时针累加）。 */
  function geo(weights) {
    var n = weights ? weights.length : 0;
    var ws = [], total = 0, i, w;
    for (i = 0; i < n; i++) {
      w = clampWeight(weights[i]);
      ws.push(w); total += w;
    }
    var starts = [], spans = [], centers = [], acc = 0;
    for (i = 0; i < n; i++) {
      var s = total ? 360 * ws[i] / total : 0;
      starts.push(acc); spans.push(s); centers.push(acc + s / 2); acc += s;
    }
    return { n: n, weights: ws, total: total, starts: starts, spans: spans, centers: centers };
  }

  /* 轮盘顺时针转过 rot 度后，绝对角度 angle 处的指针落在哪个扇区（0..n-1）。
     第二个参数传数字 → 等分轮盘；传数组 → 按权重划分（长度即扇区数）。 */
  function sectorAt(rot, nOrW, angle) {
    if (Array.isArray(nOrW)) {
      var g = geo(nOrW);
      if (!g.n) return -1;
      var local = norm360(angle - rot);
      var eps = 1e-9;
      for (var i = 0; i < g.n; i++) {
        if (local >= g.starts[i] - eps && local < g.starts[i] + g.spans[i] - eps) return i;
      }
      return g.n - 1;   /* local 极接近 360 的浮点误差兜底 */
    }
    var n = Number(nOrW) || 0;
    if (n <= 0) return -1;
    var step = 360 / n;
    return Math.floor(norm360(angle - rot) / step + 1e-9) % n;
  }

  /* 当前角度下，所有指针命中的【尚未抽中】选项（去重，按指针顺序）
     weights 可选（与 picked 等长的权重数组） */
  function hitsAt(rot, picked, P, weights) {
    var n = picked.length;
    if (!n) return [];
    var target = (weights && weights.length === n) ? weights : n;
    var angs = pointerAngles(P);
    var seen = {}, out = [];
    for (var k = 0; k < angs.length; k++) {
      var j = sectorAt(rot, target, angs[k]);
      if (j >= 0 && !picked[j] && !seen[j]) { seen[j] = 1; out.push(j); }
    }
    return out;
  }

  /* 选择最终停下的角度：
     - 候选角度 = 每个指针正对每个未抽中扇区中心时的角度（权重扇区按实际中心算），
     - 打分：所有指针都落在未抽中选项上、且命中数越多的角度优先；
     - 若 maxPicks > 0（累计抽取名额有限制），优先命中数不超过剩余名额的角度，
       实在找不到才退回「多命中后按名额截断」；
     - 多个并列最优的候选按权重随机：该角度命中的扇区权重乘积越大越容易被选中
       （等权重时乘积都是 1，退化为均匀随机，与旧版一致）。
     返回 { rot, hits }；没有可抽选项时返回 null。 */
  function chooseTarget(opts) {
    var picked = opts.picked || [];
    var n = picked.length;
    var P = clampInt(opts.pointers, POINTER_MIN, POINTER_MAX);
    var cap = Math.max(0, Math.round(Number(opts.maxPicks) || 0));
    var rng = opts.rng || Math.random;
    var weights = (opts.weights && opts.weights.length === n) ? opts.weights : null;
    var rem = [];
    for (var j = 0; j < n; j++) if (!picked[j]) rem.push(j);
    if (!rem.length) return null;

    var g = geo(weights || new Array(n).fill(1));
    var angs = pointerAngles(P);
    var best = null, bestScore = -1, rots = [], rw = [], seen = {};
    function candWeight(hits) {
      var p = 1;
      for (var q = 0; q < hits.length; q++) p *= g.weights[hits[q]];
      return p;
    }
    for (var k = 0; k < angs.length; k++) {
      for (var r = 0; r < rem.length; r++) {
        var rot = norm360(angs[k] - g.centers[rem[r]]);
        var key = rot.toFixed(4);
        if (seen[key]) continue;
        seen[key] = 1;
        var hits = hitsAt(rot, picked, P, weights || undefined);
        var c = hits.length;
        if (!c) continue;
        var over = cap > 0 && c > cap;
        var score = over ? c * 0.001 : 100 + c;
        if (score > bestScore) { bestScore = score; best = hits; rots = [rot]; rw = [candWeight(hits)]; }
        else if (score === bestScore) { rots.push(rot); rw.push(candWeight(hits)); }
      }
    }
    if (!best) return null;
    var sumW = 0;
    for (var t = 0; t < rw.length; t++) sumW += rw[t];
    var pickAt = rng() * sumW, acc = 0, rotPick = rots[rots.length - 1];
    for (var t2 = 0; t2 < rots.length; t2++) {
      acc += rw[t2];
      if (pickAt < acc) { rotPick = rots[t2]; break; }
    }
    var finalHits = hitsAt(rotPick, picked, P, weights || undefined);
    if (cap > 0 && finalHits.length > cap) finalHits = finalHits.slice(0, cap);
    return { rot: rotPick, hits: finalHits };
  }

  /* 从当前角度 curRot 顺时针转到与 targetRot 同余的最终角度（多转几整圈再收尾） */
  function spinTarget(curRot, targetRot, rng, turnsBase) {
    rng = rng || Math.random;
    turnsBase = turnsBase || 5;
    var turns = turnsBase + Math.floor(rng() * 3);   /* 5~7 整圈 */
    var delta = norm360(targetRot - curRot);
    return curRot + turns * 360 + delta;
  }

  return {
    POINTER_MIN: POINTER_MIN, POINTER_MAX: POINTER_MAX,
    WEIGHT_MIN: WEIGHT_MIN, WEIGHT_MAX: WEIGHT_MAX,
    clampInt: clampInt, clampWeight: clampWeight, norm360: norm360,
    pointerAngles: pointerAngles, geo: geo, sectorAt: sectorAt, hitsAt: hitsAt,
    chooseTarget: chooseTarget, spinTarget: spinTarget
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = WheelEngine;