/* ============ 轮盘 · 抽取引擎（指针几何 / 扇区落点 / 目标角度，可单测） ============ */
var WheelEngine = (function () {
  'use strict';

  var POINTER_MIN = 1, POINTER_MAX = 6;

  function clampInt(v, lo, hi) {
    v = Math.round(Number(v));
    if (isNaN(v)) v = lo;
    return Math.max(lo, Math.min(hi, v));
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

  /* 轮盘顺时针转过 rot 度后，绝对角度 angle 处的指针落在哪个扇区（0..n-1） */
  function sectorAt(rot, n, angle) {
    if (n <= 0) return -1;
    var step = 360 / n;
    var local = norm360(angle - rot);
    return Math.floor(local / step + 1e-9) % n;
  }

  /* 当前角度下，所有指针命中的【尚未抽中】选项（去重，按指针顺序） */
  function hitsAt(rot, picked, P) {
    var n = picked.length;
    if (!n) return [];
    var angs = pointerAngles(P);
    var seen = {}, out = [];
    for (var k = 0; k < angs.length; k++) {
      var j = sectorAt(rot, n, angs[k]);
      if (j >= 0 && !picked[j] && !seen[j]) { seen[j] = 1; out.push(j); }
    }
    return out;
  }

  /* 选择最终停下的角度：
     - 候选角度 = 每个指针正对每个未抽中扇区中心时的角度（枚举全部可能边界），
     - 打分：所有指针都落在未抽中选项上、且命中数越多的角度优先；
     - 若 maxPicks > 0（累计抽取名额有限制），优先命中数不超过剩余名额的角度，
       实在找不到才退回「多命中后按名额截断」。
     返回 { rot, hits }；没有可抽选项时返回 null。 */
  function chooseTarget(opts) {
    var picked = opts.picked || [];
    var n = picked.length;
    var P = clampInt(opts.pointers, POINTER_MIN, POINTER_MAX);
    var cap = Math.max(0, Math.round(Number(opts.maxPicks) || 0));
    var rng = opts.rng || Math.random;
    var rem = [];
    for (var j = 0; j < n; j++) if (!picked[j]) rem.push(j);
    if (!rem.length) return null;

    var angs = pointerAngles(P), step = 360 / n;
    var best = null, bestScore = -1, rots = [], seen = {};
    for (var k = 0; k < angs.length; k++) {
      for (var r = 0; r < rem.length; r++) {
        var rot = norm360(angs[k] - (rem[r] + 0.5) * step);
        var key = rot.toFixed(4);
        if (seen[key]) continue;
        seen[key] = 1;
        var hits = hitsAt(rot, picked, P);
        var c = hits.length;
        if (!c) continue;
        var over = cap > 0 && c > cap;
        var score = over ? c * 0.001 : 100 + c;
        if (score > bestScore) { bestScore = score; best = hits; rots = [rot]; }
        else if (score === bestScore) rots.push(rot);
      }
    }
    if (!best) return null;
    var rotPick = rots[Math.floor(rng() * rots.length) % rots.length];
    var finalHits = hitsAt(rotPick, picked, P);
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
    clampInt: clampInt, norm360: norm360,
    pointerAngles: pointerAngles, sectorAt: sectorAt, hitsAt: hitsAt,
    chooseTarget: chooseTarget, spinTarget: spinTarget
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = WheelEngine;