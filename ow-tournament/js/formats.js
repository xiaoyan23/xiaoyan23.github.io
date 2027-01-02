/* ============================================================
 * 赛事模拟器 · formats.js —— 赛制引擎（纯逻辑）
 *   循环赛 RR / 瑞士轮 Swiss / 单败淘汰 Single / 双败淘汰 Double
 *
 * 比赛对象（match）：
 *   { id, round, stage:'wb'|'lb'|'gf'|'gf2'|'3rd'|'rr'|'swiss', group,
 *     s1:{tid,fm,ft}, s2:{tid,fm,ft},   // tid=直接指定；fm=来源比赛id, ft='w'|'l'
 *     sa, sb, status, t1, t2, cond }
 *   status: pending(等来源) ready(可填比分) done(已完赛)
 *           bye(轮空) skipped(条件不成立/来源空缺)
 *   null 的 tid 表示结构性空缺（轮空位）；undefined 表示来源未定。
 * ============================================================ */
var FT = (function () {

  function side(tid, fm, ft) {
    return { tid: tid || null, fm: fm || null, ft: ft || null };
  }

  function mkMatch(o) {
    return {
      id: o.id || UT.uid('m'),
      round: o.round || 0,
      stage: o.stage || 'wb',
      group: o.group == null ? null : o.group,
      s1: o.s1 || side(null),
      s2: o.s2 || side(null),
      sa: null, sb: null,
      status: 'pending',
      t1: null, t2: null,
      series: o.series || null,
      cond: o.cond || null,
      exBand: o.exBand || null // 精确名次战：该场决定的名次区间 [lo,hi]
    };
  }

  /* ---------------- 标准淘汰赛种子序 ----------------
   * size=8 → [1,8,4,5,2,7,3,6]，相邻两数即首轮对阵 */
  function seedOrder(size) {
    var order = [1, 2];
    while (order.length < size) {
      var n = order.length * 2, next = [];
      for (var i = 0; i < order.length; i++) next.push(order[i], n + 1 - order[i]);
      order = next;
    }
    return order;
  }

  function pow2(n) { return Math.round(Math.pow(2, Math.ceil(Math.log(n) / Math.log(2)))); }

  /* ---------------- 种子分池保护（淘汰赛签位约束生成） ----------------
   * cfg.seedPool = { mode:'none'|'halves'|'quarters'|'auto', avoidSamePot:{rounds:R}, pot:{tid:池键} }
   * - 分区约束：前 min(n,区数) 号种子各占一个 2^k 区（halves=2 区 / quarters=4 区 /
   *   auto=按队伍数取最大 2^k 区）→ 1、2 号不同半区（决赛才相遇），1~4 号各占 1/4 区（八强才相遇）。
   * - 同池回避：pot 同池键的队伍必须落在不同的 2^(R-1) 块 → 最早第 R 轮才可能相遇（R≤1 视为关闭）。
   * 只重排签位数组（WB 入口），null 轮空位固定不动；不碰比赛推进与败者组（LB 掉落自然跟随）。
   * 确定性：全程无 Math.random。现状签位已满足约束 → 原样返回（标准种子序对 2 的幂满签天然满足
   *   → 与旧版逐字节一致）；不满足 → 固定顺序回溯（每队先试原位、再按位置升序、种子序外层），
   *   节点预算 20000，无解/超预算回退现状（生成绝不因此失败）。 */
  function seedPoolSpec(sp, n, size) {
    if (!sp || size < 2 || n < 2) return null;
    var regions = 1;
    if (sp.mode === 'halves') regions = 2;
    else if (sp.mode === 'quarters') regions = 4;
    else if (sp.mode === 'auto') { regions = 1; while (regions * 2 <= n) regions *= 2; }
    if (regions > size) regions = size;
    var avoid = sp.avoidSamePot ? (parseInt(sp.avoidSamePot.rounds, 10) || 0) : 0;
    if (avoid < 0) avoid = 0;
    var pot = (avoid > 1 && sp.pot && typeof sp.pot === 'object') ? sp.pot : null;
    if (regions < 2 && !pot) return null;
    var lg = Math.round(Math.log(size) / Math.log(2));
    var lr = regions >= 2 ? Math.round(Math.log(regions) / Math.log(2)) : 0;
    return { regions: regions, shift: lg - lr, avoid: avoid, pot: pot };
  }

  /* 签位是否已满足全部约束（快路径判定） */
  function seedPoolOK(slots, tids, spec) {
    var size = slots.length, n = tids.length, i;
    if (spec.regions >= 2) {
      var seen = {};
      var top = Math.min(n, spec.regions);
      for (i = 0; i < top; i++) {
        var p = slots.indexOf(tids[i]);
        if (p < 0) return false;
        var reg = p >> spec.shift;
        if (seen[reg]) return false;
        seen[reg] = 1;
      }
    }
    if (spec.pot && spec.avoid > 1) {
      var blk = spec.avoid - 1;
      var byPool = {};
      for (i = 0; i < size; i++) {
        var t = slots[i];
        if (t == null) continue;
        var k = spec.pot[t];
        if (k == null) continue;
        var b = i >> blk;
        var arr = byPool[k] || (byPool[k] = []);
        if (arr.indexOf(b) >= 0) return false;
        arr.push(b);
      }
    }
    return true;
  }

  /* 确定性回溯重排：受限队伍（前 regions 种子 + 有同池同伴者）按种子序分配位置，
   * null 轮空位不动；成功后其余队伍按基准位置序补入空位。失败返回 null → 调用方回退现状。 */
  function seedPoolSolve(slots, tids, spec) {
    var size = slots.length, n = tids.length, i;
    var posList = [];
    for (i = 0; i < size; i++) if (slots[i] != null) posList.push(i);
    if (posList.length !== n) return null; // 结构异常（理论不发生）→ 回退
    var basePos = {};
    for (i = 0; i < n; i++) basePos[slots[posList[i]]] = posList[i];
    // 快速不可行判定：某池队伍数 > 可用块数 → 无解，不进回溯
    if (spec.pot && spec.avoid > 1) {
      var blocks = size >> (spec.avoid - 1);
      if (blocks < 1) return null;
      var cntAll = {};
      for (i = 0; i < n; i++) { var kc = spec.pot[tids[i]]; if (kc != null) cntAll[kc] = (cntAll[kc] || 0) + 1; }
      for (var kk in cntAll) if (cntAll[kk] > blocks) return null;
    }
    var topSet = {}, potSet = {};
    if (spec.regions >= 2) for (i = 0; i < Math.min(n, spec.regions); i++) topSet[tids[i]] = 1;
    if (spec.pot && spec.avoid > 1) {
      var cnt = {};
      for (i = 0; i < n; i++) { var k0 = spec.pot[tids[i]]; if (k0 != null) cnt[k0] = (cnt[k0] || 0) + 1; }
      for (i = 0; i < n; i++) if (cnt[spec.pot[tids[i]]] > 1) potSet[tids[i]] = 1;
    }
    var C = [];
    for (i = 0; i < n; i++) if (topSet[tids[i]] || potSet[tids[i]]) C.push(tids[i]);
    if (C.length < 2) return null;
    for (i = 0; i < C.length; i++) if (basePos[C[i]] === undefined) return null;

    var taken = {}, assign = {}, regUse = {}, potUse = {};
    var budget = 20000;
    var blk = spec.avoid - 1;
    function tryPos(t, p) {
      if (topSet[t]) { var r = p >> spec.shift; if (regUse[r]) return false; }
      if (potSet[t]) {
        var used = potUse[spec.pot[t]];
        if (used && used.indexOf(p >> blk) >= 0) return false;
      }
      return true;
    }
    function mark(t, p, on) {
      if (topSet[t]) { var r = p >> spec.shift; if (on) regUse[r] = 1; else delete regUse[r]; }
      if (potSet[t]) {
        var k = spec.pot[t], used = potUse[k] || (potUse[k] = []), idx = used.indexOf(p >> blk);
        if (on) { if (idx < 0) used.push(p >> blk); }
        else if (idx >= 0) used.splice(idx, 1);
      }
    }
    function bt(k) {
      if (budget-- <= 0) return false;
      if (k >= C.length) return true;
      var t = C[k], bp = basePos[t], j, p;
      for (j = -1; j < n; j++) { // j=-1 先试原位（最小偏离），其后按位置升序
        p = j < 0 ? bp : posList[j];
        if (j >= 0 && p === bp) continue;
        if (taken[p] || !tryPos(t, p)) continue;
        taken[p] = 1; assign[t] = p; mark(t, p, true);
        if (bt(k + 1)) return true;
        mark(t, p, false); delete taken[p]; delete assign[t];
      }
      return false;
    }
    if (!bt(0)) return null;
    var out = slots.slice();
    for (i = 0; i < C.length; i++) out[assign[C[i]]] = C[i];
    var freePos = [], rest = [];
    for (i = 0; i < n; i++) {
      var p2 = posList[i];
      if (!taken[p2]) freePos.push(p2);
      var tt = slots[p2];
      if (!topSet[tt] && !potSet[tt]) rest.push(tt); // 非受限队伍按基准位置序整体补入空位
    }
    for (i = 0; i < freePos.length; i++) out[freePos[i]] = rest[i];
    return out;
  }

  /* 签位约束入口：已满足/无约束 → 原样返回（逐字节一致）；否则重排，失败回退现状 */
  function seedPoolSlots(slots, tids, cfg) {
    var sp = cfg && cfg.seedPool;
    if (!sp || !tids || tids.length < 2 || !slots) return slots;
    var spec = seedPoolSpec(sp, tids.length, slots.length);
    if (!spec) return slots;
    if (seedPoolOK(slots, tids, spec)) return slots;
    var solved = seedPoolSolve(slots, tids, spec);
    return solved || slots;
  }

  /* ---------------- 结果解析 ---------------- */
  function winnerOf(m) {
    if (m.status === 'bye') return m.t1 || m.t2 || null;
    if (m.status === 'done') return m.sa > m.sb ? m.t1 : (m.sa < m.sb ? m.t2 : null); // 平局无胜者
    return null;
  }
  function loserOf(m) {
    if (m.status === 'bye') return null;
    if (m.status === 'done') return m.sa < m.sb ? m.t1 : (m.sa > m.sb ? m.t2 : null);
    return null;
  }

  /* 平局积分：显式配置优先，否则取胜场积分的一半 */
  function drawPtsOf(stage) {
    var c = stage.config || {};
    if (c.drawPts != null && c.drawPts !== '') return Number(c.drawPts);
    var w = (c.winPts != null && c.winPts !== '' && !isNaN(Number(c.winPts))) ? Number(c.winPts) : 1;
    return w / 2; // 未配置平分时默认胜分的一半（胜分可为 0）
  }

  /* 截至第 round 轮（含）的积分榜 —— 用于逐轮查看排名变化 */
  function rowsThrough(stage, round) {
    var clone = Object.assign({}, stage, {
      matches: stage.matches.filter(function (m) { return m.round <= round; }),
      manualOrder: null
    });
    if (stage.type === 'rr') return rrRows(clone);
    if (stage.type === 'swiss' || stage.type === 'swissko') {
      var multiT = stage.groups && stage.groups.length > 1;
      if (stage.type === 'swissko') {
        if (multiT) return stage.groups.map(function (g, gi) { return swisskoRows(clone, gi); });
        return [swisskoRows(clone)]; // 单池，不分组
      }
      if (multiT) return stage.groups.map(function (g, gi) { return swissRows(clone, gi); });
      return [swissRows(clone, null)];
    }
    return null;
  }

  /* ---------------- 全赛事总排名（最终阶段完成后） ----------------
   * 最终阶段名次 1..F 在前；未进最终阶段的队伍按「走得远」排序：
   * 参赛阶段越靠后越前，同阶段按名次，再按种子。 */
  function overallStandings(t) {
    var finIdx = -1;
    t.stages.forEach(function (s, i) { if (s.kind === 'final') finIdx = i; });
    var res = [];
    var seen = {};
    if (finIdx >= 0 && t.stages[finIdx].status === 'done') {
      var fin = t.stages[finIdx];
      placements(fin).forEach(function (tid, i) {
        res.push({ tid: tid, stage: fin.name || '最终阶段', place: i + 1, lastIdx: finIdx });
        seen[tid] = 1;
      });
    }
    var rest = [];
    t.teams.forEach(function (tm, si) {
      if (seen[tm.id]) return;
      var lastIdx = -1;
      t.stages.forEach(function (s, i) {
        if ((s.teamIds || []).indexOf(tm.id) >= 0) lastIdx = i;
      });
      var place = null, stageName = '';
      if (lastIdx >= 0) {
        var s2 = t.stages[lastIdx];
        stageName = s2.name || '';
        var pl2 = placements(s2);
        var pi = pl2.indexOf(tm.id);
        place = pi >= 0 ? pi + 1 : s2.teamIds.indexOf(tm.id) + 1;
      }
      rest.push({ tid: tm.id, stage: stageName, place: place, lastIdx: lastIdx, seed: si });
    });
    rest.sort(function (a, b) {
      if (a.lastIdx !== b.lastIdx) return b.lastIdx - a.lastIdx;
      var ap = a.place == null ? 999 : a.place;
      var bp = b.place == null ? 999 : b.place;
      if (ap !== bp) return ap - bp;
      return a.seed - b.seed;
    });
    rest.forEach(function (r) { res.push(r); });
    // 全赛事战绩
    res.forEach(function (r) {
      var w = 0, l = 0, d = 0;
      t.stages.forEach(function (s) {
        (s.matches || []).forEach(function (m) {
          if (m.status !== 'done') return;
          if (m.t1 === r.tid) { if (m.sa > m.sb) w++; else if (m.sa < m.sb) l++; else d++; }
          else if (m.t2 === r.tid) { if (m.sb > m.sa) w++; else if (m.sb < m.sa) l++; else d++; }
        });
      });
      r.w = w; r.l = l; r.d = d;
      r.rank = 0; // 占位，最后统一写
    });
    res.forEach(function (r, i) { r.rank = i + 1; });
    return res;
  }

  /* ---------------- 每队战绩：淘汰赛 = 胜负场；循环/瑞士 = 胜平负+积分（从积分榜行取） */
  function teamRecords(stage) {
    var rec = {};
    stage.teamIds.forEach(function (t) { rec[t] = { w: 0, l: 0, d: 0, pts: 0, played: 0 }; });
    if (stage.type === 'rr' || stage.type === 'swiss' || stage.type === 'swissko') {
      var rowsList = stage.type === 'rr'
        ? [].concat.apply([], rrRows(stage))
        : (stage.type === 'swissko' ? swisskoRows(stage) : swissRows(stage));
      rowsList.forEach(function (r) {
        if (rec[r.tid]) {
          rec[r.tid].w = r.w; rec[r.tid].l = r.l; rec[r.tid].d = r.d;
          rec[r.tid].pts = r.pts; rec[r.tid].played = r.played;
        }
      });
      return rec;
    }
    stage.matches.forEach(function (m) {
      if (m.status !== 'done') return;
      var w = winnerOf(m), l = loserOf(m);
      if (w && rec[w]) rec[w].w++;
      if (l && rec[l]) rec[l].l++;
    });
    return rec;
  }

  /* ---------------- 排名引擎（排名依据 + 同分规则链 + 种子兜底） ----------------
   * chain 最多 5 条，全部并列后按种子顺位（加入顺序）收尾。
   * 规则：pts 积分 / wins 胜场 / h2h 直接对话 / md 净胜小分 / mw 小分 /
   *       opp 对手分 / winrate 胜率 / manual 手动排定
   */
  var TB_RULES = {
    h2h: '直接对话', md: '大分净胜', mw: '大分和',
    rd: '盘分净胜', rw: '盘分',
    opp: '对手分', winrate: '胜率', pts: '积分', wins: '胜场', manual: '手动排定'
  };
  var TB_DEFAULT_CHAIN = { rr: ['md', 'rd', 'h2h'], swiss: ['md', 'rd', 'opp'] };
  var TB_MAX = 5;

  /* 对手分计算方式（2027-01-03 用户定稿）：仅在规则链启用 opp 时生效；默认去一高一低后求和。
   * 对手不足 3 个时去极值口径（trimSum/trimAvg）回退全部求和/平均；去单极口径不足 2 个同样回退全部求和。 */
  var OPP_MODES = {
    trimSum: '去掉一个最高分和一个最低分后求和',
    allSum: '全部求和',
    allAvg: '全部平均',
    trimAvg: '去掉一个最高分和一个最低分后平均',
    dropHigh: '去掉一个最高分后求和',
    dropLow: '去掉一个最低分后求和'
  };
  var OPP_MODE_DEF = 'trimSum';
  function oppModeOf(stage) {
    var c = (stage && stage.config) || {};
    return OPP_MODES[c.oppMode] ? c.oppMode : OPP_MODE_DEF;
  }
  function oppScore(vals, mode) {
    var arr = [], i, v;
    for (i = 0; i < (vals || []).length; i++) {
      v = Number(vals[i]);
      if (isFinite(v)) arr.push(v);
    }
    var n = arr.length;
    if (!n) return 0;
    var sum = 0;
    for (i = 0; i < n; i++) sum += arr[i];
    if (!OPP_MODES[mode]) mode = OPP_MODE_DEF;
    if (mode === 'allSum') return sum;
    if (mode === 'allAvg') return sum / n;
    arr.sort(function (a, b) { return a - b; });
    if (mode === 'trimSum' || mode === 'trimAvg') {
      if (n < 3) return mode === 'trimAvg' ? sum / n : sum;
      var t = sum - arr[0] - arr[n - 1];
      return mode === 'trimSum' ? t : t / (n - 2);
    }
    if (mode === 'dropHigh') return n >= 2 ? sum - arr[n - 1] : sum;
    if (mode === 'dropLow') return n >= 2 ? sum - arr[0] : sum;
    return sum;
  }

  var TB_GET = {
    pts: function (r) { return r.pts || 0; },
    wins: function (r) { return r.w || 0; },
    md: function (r) { return r.mw - r.ml; },
    mw: function (r) { return r.mw || 0; },
    rd: function (r) { return (r.rfor || 0) - (r.ragainst || 0); },
    rw: function (r) { return r.rfor || 0; },
    opp: function (r) { return r.oppPts || 0; },
    winrate: function (r) { return r.played ? r.w / r.played : 0; }
  };

  function chainOf(stage) {
    var cfg = (stage && stage.config) || {};
    // V1.0.13.146：规则链迁至 tbChain；旧键 tiebreak 数组=规则链（回退），对象=同分加赛配置
    var c = Array.isArray(cfg.tbChain) ? cfg.tbChain
      : (Array.isArray(cfg.tiebreak) ? cfg.tiebreak : null);
    if (!c || !c.length) return (TB_DEFAULT_CHAIN[stage && stage.type] || TB_DEFAULT_CHAIN.rr).slice();
    return c.slice(0, TB_MAX);
  }
  function rankByOf(stage) {
    return (stage && stage.config && stage.config.rankBy === 'wins') ? 'wins' : 'pts';
  }

  /* 单场的图结果：有每盘明细按明细统计赢图/平图；无明细时大分即赢图数（盘分列口径） */
  function mapOutcome(m) {
    if (m.maps && m.maps.length) {
      var wa = 0, wb = 0, d = 0;
      m.maps.forEach(function (p) {
        var a = Number(p[0]) || 0, b = Number(p[1]) || 0;
        if (a > b) wa++; else if (b > a) wb++; else d++;
      });
      return { wa: wa, wb: wb, da: d, db: d };
    }
    return { wa: m.sa || 0, wb: m.sb || 0, da: 0, db: 0 };
  }

  /* 直接对话积分（仅统计同组内交手）；无交手 → null 表示本条规则失效继续下一条
   * mode='cumulative' 时按每图累计口径计直接对话分 */
  function h2hScorer(stage, winPts, drawPts, mapWin, mapDraw, mode) {
    return function (list) {
      var ids = {}, sc = {}, any = false;
      list.forEach(function (r) { ids[r.tid] = 1; sc[r.tid] = 0; });
      stage.matches.forEach(function (m) {
        if (m.status !== 'done' || !ids[m.t1] || !ids[m.t2]) return;
        any = true;
        if (mode === 'cumulative') {
          if (m.sa > m.sb) sc[m.t1] += winPts;
          else if (m.sa < m.sb) sc[m.t2] += winPts;
          else { sc[m.t1] += drawPts; sc[m.t2] += drawPts; }
          var mo = mapOutcome(m);
          sc[m.t1] += mo.wa * mapWin + mo.da * mapDraw;
          sc[m.t2] += mo.wb * mapWin + mo.db * mapDraw;
          return;
        }
        if (m.sa > m.sb) sc[m.t1] += winPts;
        else if (m.sa < m.sb) sc[m.t2] += winPts;
        else { sc[m.t1] += drawPts; sc[m.t2] += drawPts; }
      });
      return any ? sc : null;
    };
  }

  /* 递归分块排序：base → 依次过 chain → 种子顺位；记录需要手动排定的并列块 */
  function rankRows(rows, o) {
    var blocks = [];
    function allEq(vals) {
      for (var i = 1; i < vals.length; i++) if (vals[i] !== vals[0]) return false;
      return true;
    }
    function rec(list, idx) {
      if (list.length <= 1) return list;
      /* o.base2（可选，仅 swissko 榜单传入）：基础键后固定插入的第二键，原同分链整体后移一位
       * —— 胜场/积分相同后先比负场升序，同分链只在 W-L 完全相同时才生效；不传 = 与旧版逐字节一致 */
      var off = o.base2 ? 1 : 0;
      var key;
      if (idx === 0) key = '__base';
      else if (idx === 1 && o.base2) key = '__base2';
      else key = (idx - 1 - off) < o.chain.length ? o.chain[idx - 1 - off] : '__seed';
      if (key === '__seed') return list.slice().sort(function (a, b) { return a.seed - b.seed; });

      var get;
      if (key === '__base') {
        get = o.rankBy === 'wins' ? function (r) { return r.w; } : function (r) { return r.pts; };
      } else if (key === '__base2') {
        get = o.base2; // 引擎按降序排 → 负场升序 = 取负
      } else if (key === 'h2h') {
        var sc = o.h2h(list);
        if (!sc) return rec(list, idx + 1);
        get = function (r) { return sc[r.tid] || 0; };
      } else if (key === 'manual') {
        blocks.push(list.slice()); // 需要人工介入的并列块
        var mo = o.manual;
        get = function (r) { return mo && mo[r.tid] != null ? -mo[r.tid] : null; }; // 索引越小越靠前 → 降序取负
      } else {
        get = TB_GET[key];
        if (!get) return rec(list, idx + 1);
      }

      var vals = list.map(get);
      if (allEq(vals)) return rec(list, idx + 1);

      // 稳定降序；null（手动未排）与数值混合时 null 排最后并视作同值组
      var arr = list.map(function (r, i) { return { r: r, i: i, v: get(r) }; });
      arr.sort(function (a, b) {
        if (a.v === b.v) return a.i - b.i;
        if (a.v === null) return 1;
        if (b.v === null) return -1;
        return b.v - a.v;
      });
      var out = [], run = [arr[0]];
      for (var i = 1; i <= arr.length; i++) {
        var same = i < arr.length && arr[i].v === arr[i - 1].v;
        if (same) { run.push(arr[i]); continue; }
        out = out.concat(rec(run.map(function (x) { return x.r; }), idx + 1));
        if (i < arr.length) run = [arr[i]];
      }
      return out;
    }
    var ordered = rec(rows.slice(), 0);
    ordered.manualBlocks = blocks;
    return ordered;
  }

  /* 跨组席位 {gr,r} → 第 gr 组组内名次第 r 支队伍（跨组精确排名）。
   * 该组全部场次进入终局（done/bye/skipped）才可取；否则返回 undefined = 来源未定。
   * memo 由单次 resolve 调用持有：组内结果在一次 resolve 内不会变，可安全缓存。 */
  function crossSeat(gr, r, ctx, memo) {
    if (!ctx || !ctx.groups || !ctx.groups[gr]) return undefined;
    var key = gr + ':' + r;
    if (memo && memo[key]) return memo[key].v;
    var all = ctx.matches || [], gms = null, val = undefined;
    for (var i = 0; i < all.length; i++) if (all[i].group === gr) (gms = gms || []).push(all[i]);
    if (gms && gms.length) {
      var ready = true;
      for (var j = 0; j < gms.length; j++) {
        var st0 = gms[j].status;
        if (st0 !== 'done' && st0 !== 'bye' && st0 !== 'skipped') { ready = false; break; }
      }
      if (ready) {
        var grRows = groupRows(ctx);
        var row0 = grRows && grRows[gr] && grRows[gr][r - 1];
        val = row0 ? row0.tid : null;
      }
    }
    if (memo) memo[key] = { v: val };
    return val;
  }

  function sideTeam(m, which, byId, ctx, memo) {
    var s = which === 1 ? m.s1 : m.s2;
    /* 跨组席位 {gr,r}（跨组精确排名）：取「第 gr 组组内名次第 r」的队伍；
     * 组未完赛 → undefined（来源未定，本场保持 pending） */
    if (s.gr != null && s.r != null) return crossSeat(s.gr, s.r, ctx, memo);
    if (s.fm) {
      var src = byId[s.fm];
      if (!src) return undefined;
      if (src.status === 'done' || src.status === 'bye') {
        if (s.ft === 'w') return winnerOf(src);
        if (s.ft === 'l') return loserOf(src);
        if (s.ft === 'a') return src.t1 || null; // 源比赛的第 1 槽队伍（不论胜负）
        if (s.ft === 'b') return src.t2 || null; // 源比赛的第 2 槽队伍
        if (s.ft === 'seriesW') {                 // 所属系列赛的胜者（三败制败者组决赛 / 四败链让命场）
          if (src.status === 'bye') {             // 源场轮空（四败链极端退化空席）→ 系列即判定，不挂起下游
            var infoB = seriesInfo(src.series, byId);
            return infoB && infoB.done ? infoB.winner : undefined;
          }
          if (src.status !== 'done') return undefined;
          var info = seriesInfo(src.series, byId);
          if (info && info.done) return info.winner;
          return undefined;
        }
      }
      if (src.status === 'skipped') return null; // 来源作废 → 本侧视为空缺
      return undefined;                          // 来源还没打完
    }
    return s.tid || null;
  }

  /* 系列赛状态：按「剩余生命」算目标胜场 —— A 要赢 (3-B的负场) 场，B 要赢 (3-A的负场) 场 */
  function seriesInfo(sid, byId) {
    if (!sid) return { done: false };
    var g1 = null, games = [];
    Object.keys(byId).forEach(function (k) {
      var x = byId[k];
      if (x.series === sid) { games.push(x); if (!x.cond) g1 = x; }
    });
    if (!g1) return { done: false };
    /* 四败链「多一条生命」（g1.quadLife，buildQuadTail 打标）：定长两场制 —— 擂主（第1侧）
     * 1 胜、挑战者 2 胜，不按既有负场口径折算（链上前级负场与四负口径不适用）；
     * 源场轮空/作废（极端退化空席，链上按轮空推进）→ 系列赛直接判定，绝不挂起下游 */
    if (g1.quadLife && (g1.status === 'bye' || g1.status === 'skipped')) {
      return { done: true, winner: g1.status === 'bye' ? winnerOf(g1) : null,
        A: g1.t1, B: g1.t2, wa: 0, wb: 0, needA: 1, needB: 2 };
    }
    if (g1.status !== 'done') return { done: false };
    var A = g1.t1, B = g1.t2;
    // 负场拆分：系列赛之前的（决定目标胜场） vs 系列赛之内的
    var priorA = 0, priorB = 0;
    Object.keys(byId).forEach(function (k) {
      var x = byId[k];
      if (x.status !== 'done' || x.series === sid) return;
      var l = loserOf(x);
      if (l === A) priorA++; else if (l === B) priorB++;
    });
    var wa = 0, wb = 0;
    games.forEach(function (x) {
      if (x.status !== 'done') return;
      var w = winnerOf(x);
      if (w === A) wa++; else if (w === B) wb++;
    });
    // A 需要赢 (3 - B的既有负场) 场把 B 打到 3 负；反之亦然
    var needA = 3 - priorB, needB = 3 - priorA;
    if (needA < 1) needA = 1; if (needB < 1) needB = 1;
    if (g1.quadLife) { needA = 1; needB = 2; } // 定长两场制：擂主 1 胜 / 挑战者 2 胜（多一条生命）
    // 是否抵消重赛数（仅三败 GF，cfg.gfCancelReset=1 由 buildTripleTail 打标）：
    // 双方「重赛机会」= 对方所需胜场 − 1，各减 1、下限 0 → need 各减 1（need 下限 1）；默认关 = 原样
    if (g1 && g1.gfCancel) { if (needA > 1) needA--; if (needB > 1) needB--; }
    var done = wa >= needA || wb >= needB;
    return { done: done, winner: done ? (wa >= needA ? A : B) : null, A: A, B: B, wa: wa, wb: wb, needA: needA, needB: needB };
  }

  /* 跨组场重同步：跨组席位按「组内名次」取人，没有 fm 链，级联复位管不到它 ——
   * 组内比分被改动（含改分/清分）后，已完赛的跨组场若解析出的队伍变了就复位，
   * 再由本次 resolve 重新推进（跨组场之间仍走 fm 级联）。无跨组场 = 直接返回，零影响。 */
  function resyncCross(stage) {
    var all = stage.matches || [], cx = null, i;
    for (i = 0; i < all.length; i++) if (all[i].cross) { (cx = cx || []).push(all[i]); }
    if (!cx) return false;
    var byId = indexById(all), changed = false;
    for (i = 0; i < cx.length; i++) {
      var m = cx[i];
      if (m.status !== 'done') continue;
      var a1 = sideTeam(m, 1, byId, stage, {}), a2 = sideTeam(m, 2, byId, stage, {});
      if (a1 === m.t1 && a2 === m.t2) continue;
      m.status = 'pending'; m.sa = null; m.sb = null; m.t1 = null; m.t2 = null;
      changed = true;
      cascadeReset(all, m.id); // 下游跨组场（决赛 / 两负者加赛）一并复位
    }
    return changed;
  }

  /* 反复推进：填槽位 → 轮空/跳过判定 → 直到稳定
   * ctx = 所属阶段（可空）：仅跨组精确排名的符号席位 {gr,r} 需要它来查组内名次；
   * 纯数组（生成期/模拟克隆）一律传 null，非跨组数据行为逐字节不变。 */
  function resolve(matches, ctx) {
    var byId = {};
    var seatMemo = {}; // 跨组席位解析缓存（单次 resolve 内组内结果不变）
    if (ctx && ctx.matches === matches) resyncCross(ctx); // 组内比分改动 → 跨组场先重同步
    for (var i = 0; i < matches.length; i++) byId[matches[i].id] = matches[i];
    var changed = true, guard = 0, limit = matches.length * 6 + 50;
    while (changed && guard++ < limit) {
      changed = false;
      for (var i = 0; i < matches.length; i++) {
        var m = matches[i];
        if (m.status === 'done' || m.status === 'bye' || m.status === 'skipped') continue;

        // 系列赛条件：前一场未分出 → 继续等；系列赛已分出 → 本场作废
        if (m.cond && m.cond.series) {
          if (m.cond.prev) {
            var p = byId[m.cond.prev];
            // 源场轮空（bye）视同分出：由下方 seriesInfo 判系列是否已定（四败链让命场兜底）
            if (p && p.status !== 'done' && p.status !== 'skipped' && p.status !== 'bye') {
              if (m.status !== 'pending') { m.status = 'pending'; changed = true; }
              continue;
            }
          }
          var info = seriesInfo(m.cond.series, byId);
          if (info && info.done) {
            m.status = 'skipped'; m.t1 = m.t2 = null; changed = true; continue;
          }
        }

        // 条件赛：来源比赛的指定一方获胜才打（双败总决赛重赛）
        if (m.cond && m.cond.mustWinSide) {
          var g = byId[m.cond.from || m.s1.fm];
          if (g && g.status === 'done') {
            var w = winnerOf(g), sideT = sideTeam(g, m.cond.mustWinSide, byId, ctx, seatMemo);
            if (w != null && sideT != null && w !== sideT) {
              m.status = 'skipped'; m.t1 = m.t2 = null; changed = true; continue;
            }
          }
        }

        var a1 = sideTeam(m, 1, byId, ctx, seatMemo), a2 = sideTeam(m, 2, byId, ctx, seatMemo);
        if (a1 === undefined || a2 === undefined) {
          if (m.status !== 'pending') { m.status = 'pending'; changed = true; }
          continue;
        }
        if (a1 === null && a2 === null) {
          if (m.status !== 'skipped') { m.status = 'skipped'; m.t1 = m.t2 = null; changed = true; }
          continue;
        }
        if (a1 === null || a2 === null) {
          if (m.status !== 'bye' || m.t1 !== a1 || m.t2 !== a2) {
            m.status = 'bye'; m.t1 = a1; m.t2 = a2; m.sa = null; m.sb = null; changed = true;
          }
          continue;
        }
        if (m.t1 !== a1 || m.t2 !== a2) { m.t1 = a1; m.t2 = a2; changed = true; }
        if (m.status !== 'ready') { m.status = 'ready'; changed = true; }
      }
    }
    return matches;
  }

  function indexById(matches) {
    var byId = {};
    for (var i = 0; i < matches.length; i++) byId[matches[i].id] = matches[i];
    return byId;
  }

  /* 依赖某场比赛的直接后续场次（级联用） */
  function dependents(matches, mid) {
    var out = [];
    for (var i = 0; i < matches.length; i++) {
      var m = matches[i];
      if ((m.s1.fm && m.s1.fm === mid) || (m.s2.fm && m.s2.fm === mid)) out.push(m);
    }
    return out;
  }

  /* 级联清空：修改结果后，把所有受影响的下游比赛退回 pending */
  function cascadeReset(matches, mid) {
    var deps = dependents(matches, mid);
    for (var i = 0; i < deps.length; i++) {
      var d = deps[i];
      var touched = d.status !== 'pending' || d.sa != null || d.sb != null || d.t1 || d.t2;
      d.sa = null; d.sb = null; d.status = 'pending'; d.t1 = null; d.t2 = null;
      if (touched) cascadeReset(matches, d.id);
    }
  }

  /* 通用淘汰轮次构建：sides 为 2 的次幂个槽位（side() 对象），out 收集全部比赛 */
  function buildElimRounds(sides, stageName, out) {
    var rounds = [], cur = [];
    for (var i = 0; i < sides.length; i += 2) {
      var m = mkMatch({ round: 0, stage: stageName, s1: sides[i], s2: sides[i + 1] });
      cur.push(m); out.push(m);
    }
    rounds.push(cur);
    var r = 0;
    while (cur.length > 1) {
      r++;
      var next = [];
      for (var i = 0; i < cur.length; i += 2) {
        var m = mkMatch({ round: r, stage: stageName, s1: side(null, cur[i].id, 'w'), s2: side(null, cur[i + 1].id, 'w') });
        next.push(m); out.push(m);
      }
      rounds.push(next); cur = next;
    }
    return rounds;
  }

  /* 败者组（与双败同构）：奇数轮败者互打、偶数轮接收上一级掉落 */
  /* 败者组开局信息：
   * 非 2 的次幂且 startMode='lbStart' → 胜者组缩到下取 2 的次幂（满签无轮空），
   * 其余（低种子）队伍直接从败者组开始；否则标准签位（轮空）。
   * 单败淘汰恒为轮空（无败者组）。 */
  /* 最近一次开局信息缓存：lbPlanCounts(size, 0)（bye 模式）无法从 size 反推人数 N，
   * 而调用点恒为 elimStartInfo → lb1Layout 相邻两行，故借缓存解析 N（pow2 回落 n=size）。 */
  var _planStart = null;
  function elimStartInfo(tids, cfg) {
    var n = tids.length;
    var size = pow2(n);
    // 波次签位缓存（lbPlanCounts/lb1Layout 相邻消费；无配置 = 置空走旧 pow2 口径）
    var wi = waveByeInfo(tids, cfg);
    _wavePlan = wi ? { n: n, size: size, wi: wi } : null;
    var ret;
    if (cfg && cfg.startMode === 'lbStart' && n > 1 && (n & (n - 1)) !== 0) {
      var w = size / 2; // 最大严格小于 n 的 2 的次幂
      var wbL = tids.slice(0, w), lbL = tids.slice(w);
      // 「败者组晋级来源」（波次签位）：按自定义挑选直入队，数量须恰为 n-w
      if (cfg.lbEntryTids && cfg.lbEntryTids.length) {
        var pk = {};
        cfg.lbEntryTids.forEach(function (x) { pk[x] = true; });
        // 保序取交集：数组顺序=UI 写入的半区蛇形序（buildLB 首轮按相邻配对落半区）
        var inLb = cfg.lbEntryTids.filter(function (x) { return tids.indexOf(x) >= 0; });
        if (inLb.length === n - w) {
          lbL = inLb;
          wbL = tids.filter(function (x) { return !pk[x]; });
        }
      }
      ret = { size: w, wb: wbL, lb: lbL, lbStart: true };
    } else {
      ret = { size: size, wb: tids, lb: [], lbStart: false };
    }
    _planStart = { n: n, size: ret.size, lbLen: ret.lb.length, lbStart: ret.lbStart };
    return ret;
  }
  function planStartN(size, initCount) {
    if (initCount > 0) return size + initCount; // lbStart：size=S/2 + 直入数 = N
    if (_planStart && _planStart.size === size && _planStart.lbLen === 0 && !_planStart.lbStart) return _planStart.n;
    return size;
  }

  /* 败者组轮次规划（与 buildLB 同一套推进规则，只算每轮场次数）：
   * r0：bye = WB R1 败者按相邻两场 WB 配对（双轮空配对省略=无场，与 buildLB 死槽省略一致）；
   *     lbStart = 直入队 + WB R1 败者混配。
   * 其后淘汰轮/掉落轮交替（bye r 奇=掉落；lbStart r 偶=掉落——直入轮胜者先互打再接掉落），
   * 直到胜者组全部跌入且只剩 1 支队伍。
   * 注：配置了「轮空来源」(cfg.byePattern) 的阶段走 waveBye 波次签位（见 genDouble 内联规划），
   * 默认无配置 = 本函数原样（旧赛事逐字节兼容）。 */
  function lbPlanCounts(size, initCount) {
    initCount = initCount || 0;
    // 波次签位（配置「轮空来源」时由 elimStartInfo/genDouble 相邻写入缓存）
    if (!initCount && _wavePlan && _wavePlan.size === size) return wavePlanCounts(_wavePlan.wi);
    var log2 = Math.round(Math.log(size) / Math.log(2));
    var lbStart = initCount > 0;
    var alive, r = 1, dropped = 1, guard = 0;
    var counts = [];
    if (lbStart) {
      alive = Math.ceil((size / 2 + initCount) / 2);
    } else {
      var n = planStartN(size, initCount);
      var order = seedOrder(size);
      var byeM = [];
      for (var i = 0; i < size / 2; i++) {
        byeM.push(!(order[2 * i] <= n && order[2 * i + 1] <= n));
      }
      alive = 0;
      for (var p = 0; p + 1 < byeM.length; p += 2) {
        if (!(byeM[p] && byeM[p + 1])) alive++;
      }
      if (byeM.length % 2 === 1) alive++;
    }
    counts.push(alive);
    while (guard++ < 40) {
      var matches;
      var isDrop = lbStart ? (r % 2 === 0) : (r % 2 === 1);
      if (isDrop && dropped < log2) {
        matches = Math.ceil((alive + size / Math.pow(2, dropped + 1)) / 2);
        dropped++;
      } else {
        matches = Math.ceil(alive / 2);
      }
      if (matches <= 0) break;
      counts.push(matches);
      alive = matches;
      r++;
      if (alive === 1 && dropped >= log2) break;
    }
    return counts;
  }

  /* lbSplit 开关：败者组分半（缺省视为开；显式 0 / '0' / false 关闭 = 旧版结构） */
  function lbSplitOn(cfg) {
    return !(cfg && (cfg.lbSplit === 0 || cfg.lbSplit === '0' || cfg.lbSplit === false));
  }

  /* 败者组构建（initTids = 直入败者组的队伍，可为空）
   * 标准逐级合并（非 2 的幂同样适用，修「异形分配」）：
   *   r0：bye 模式 = WB R1 败者按相邻两场 WB 配对（轮空侧=走通；双轮空配对不建场，杜绝死槽）；
   *       lbStart 模式 = 直入队 × WB R1 败者混配（低种子直入口径，保留）。
   *   r≥1：淘汰轮（幸存者互打减半，奇数末位轮空）↔ 掉落轮（接胜者组下一波负方）交替：
   *       bye 模式 r 奇=掉落；lbStart 模式 r 偶=掉落 —— 直入轮胜者先两两互打、
   *       再与 WB 第二轮掉下来的队伍交战（修复旧版直入轮后立即掉落的错序）。
   *   末轮恒接 WB 决赛败者 = 败者组决赛。
   * lbSplit=开：首次掉落（吸收第二波）且本波偶数≥2 → 本波倒序跨半区，防 WB 同对过早重演；
   *   关=不倒序（同半区）。只调整配对归属，场次数/轮次数与开关无关；2 的幂路径与旧版逐字节一致。 */
  function buildLB(size, srcRounds, stageName, out, initTids, lbSplit) {
    initTids = initTids || [];
    var lbStart = initTids.length > 0;
    var log2 = Math.round(Math.log(size) / Math.log(2));
    var lbRounds = [];
    var alive = initTids.map(function (t) { return side(t); });
    var dropped = 0, r = 0, guard = 0;
    while (guard++ < 40) {
      var pool;
      if (dropped === 0) {
        // 首轮：WB R1 负方（lbStart 时与直入队伍交错配对）
        var a = (srcRounds[0] || []).map(function (m) { return side(null, m.id, 'l'); });
        if (lbStart) {
          pool = [];
          for (var i = 0; i < Math.max(a.length, alive.length); i++) {
            if (a[i]) pool.push(a[i]);
            if (alive[i]) pool.push(alive[i]);
          }
        } else {
          pool = a; // 相邻配对在建场阶段处理（含双轮空省略）
        }
        dropped = 1;
      } else if (r % 2 === (lbStart ? 0 : 1) && dropped < log2) {
        // 掉落轮：胜者组下一批负方与本组幸存者交错配对
        var d = (srcRounds[dropped] || []).map(function (m) { return side(null, m.id, 'l'); });
        if (lbSplit && dropped === 1 && d.length >= 2 && d.length % 2 === 0) {
          // 首次掉落分半：本波两半对调落入，避免与 WB 首轮击退自己的对手过早重演
          var halfD = d.length / 2;
          d = d.slice(halfD).concat(d.slice(0, halfD));
        }
        pool = [];
        for (var j = 0; j < Math.max(alive.length, d.length); j++) {
          if (alive[j]) pool.push(alive[j]);
          if (d[j]) pool.push(d[j]);
        }
        dropped++;
      } else {
        pool = alive.slice();
      }
      if (!pool.length) break;
      var rnd = [];
      var skipDead = (r === 0 && !lbStart);
      for (var p = 0; p + 1 < pool.length; p += 2) {
        // 双轮空来源（相邻两场 WB R1 都带轮空）→ 无队可进，不建场
        if (skipDead && byeSlot(srcRounds[0][p]) && byeSlot(srcRounds[0][p + 1])) continue;
        var mm = mkMatch({ round: r, stage: stageName, s1: pool[p], s2: pool[p + 1] });
        rnd.push(mm); out.push(mm);
      }
      if (pool.length % 2 === 1) {
        // 奇数 → 末位轮空（直入队伍数为奇时出现）
        var bm = mkMatch({ round: r, stage: stageName, s1: pool[pool.length - 1], s2: side(null) });
        rnd.push(bm); out.push(bm);
      }
      if (!rnd.length) break;
      lbRounds.push(rnd);
      alive = rnd.map(function (m) { return side(null, m.id, 'w'); });
      r++;
      if (alive.length === 1 && dropped >= log2) break;
    }
    return lbRounds;
  }
  /* WB 场次是否带轮空槽（其败者侧 = 结构性空位）：tid 与来源都为空才算轮空 ——
   * 入围胜者侧（tid 空但有 fm 来源）不是轮空，否则双败/三败+入围赛会误跳过该配对、
   * 漏收一支真实败者进败者组。非入围路径 R1 侧无 fm 来源 → 与旧版逐字节一致。 */
  function byeSlot(m) {
    function emp(s) { return !s || (s.tid == null && !s.fm && s.gr == null); }
    return !m || emp(m.s1) || emp(m.s2);
  }

  /* 手动轮空槽位：把被选中的 k 支队伍换进「对 null」的轮空位（标准签位下是种子靠前者） */
  function manualSlots(tids, byeTids) {
    var n = tids.length, size = pow2(n), order = seedOrder(size);
    var slots = order.map(function (s) { return s <= n ? tids[s - 1] : null; });
    if (!byeTids || !byeTids.length) return slots;
    var picked = {};
    byeTids.forEach(function (t) { picked[t] = true; });
    var byePairs = [];
    for (var i = 0; i < size; i += 2) if (slots[i] === null || slots[i + 1] === null) byePairs.push(i);
    var used = {};
    // 已经落在轮空对里的被选中队伍 → 直接占用该对
    byePairs.forEach(function (pi) {
      var t = slots[pi] || slots[pi + 1];
      if (t && picked[t]) used[pi] = true;
    });
    // 其余被选中队伍与空闲轮空对的占据者交换
    var free = byePairs.filter(function (pi) { return !used[pi]; });
    var rest = tids.filter(function (t) {
      if (!picked[t]) return false;
      var inPair = byePairs.some(function (pi) { return (slots[pi] === t || slots[pi + 1] === t); });
      return !inPair;
    });
    rest.forEach(function (t, idx) {
      var pi = free[idx];
      if (pi === undefined) return;
      var qPos = slots[pi] === null ? pi + 1 : pi;   // 该轮空对的占据者
      var pPos = slots.indexOf(t);                   // 被选中队伍当前位置
      var q = slots[qPos];
      slots[pPos] = q; slots[qPos] = t;
    });
    return slots;
  }

  /* ---------------- 波次式签位（用户规则裁决 2026-12-10，按文字规则版） ----------------
   * 仅当 cfg.byeTids（「轮空来源」模式产出的队伍列表）非空且非 lbStart 时启用；
   * 无配置 = 旧 pow2 结构逐字节不变（旧赛事兼容）。
   * 轮空定义 = 不在第一波开赛的队伍：其首场比赛在 WB 第2轮（波次2）。
   * WB：R1 = P组（非轮空里来源名次最靠后的 2B 支）B 场（波1）；
   *     R2 = 轮空场 B 场（P胜者×轮空，波2，签位与 R1 对齐避免交叉线）
   *          + Q组（其余非轮空）Q 场互打（波1，与 R1 同时开赛，排在 R2 下半）；
   *     R3 起按签位序逐级对半（奇数 → 标准结构轮空，1 队免打一场）。
   * LB（文字规则）：第1轮 = 非轮空首波败者（P-R1败者 B + Q败者 Q 两两配对、跨组余项成对）；
   *     第2轮 = 第1轮胜者 + 轮空场（R2b）败者 B；第3轮 = 第2轮胜者 + 胜者组1/4决赛（R3）败者；
   *     其后淘汰/掉落交替：WB 第 i≥3 轮败者 → LB 第 2i-2 轮（半决赛败者 → 倒数第三轮）；
   *     末轮接 WB 决赛败者 = 败者组决赛。lbSplit 只在首次掉落（第2轮）两半对调，语义保留。
   * 校验：N-B 为偶数、B ≤ (N-B)/2，否则抛中文错误（UI 展示最接近可选值）。 */
  var _wavePlan = null; // 最近一次波次规划缓存（elimStartInfo/genDouble 相邻写入，lbPlanCounts 消费）
  function waveByeInfo(tids, cfg) {
    if (!cfg || !cfg.byeTids || !cfg.byeTids.length) return null;
    if (cfg.startMode === 'lbStart') return null; // 直入败者组 = 旧口径，不叠加波次
    var n = tids.length;
    var seen = {}, list = [];
    for (var i = 0; i < cfg.byeTids.length; i++) {
      var t = cfg.byeTids[i];
      if (tids.indexOf(t) < 0) continue; // 队伍漂移（来源重算）→ 剪除，不抛错
      if (seen[t]) continue;
      seen[t] = 1; list.push(t);
    }
    if (!list.length) return null; // 全部失效 → 回退旧结构
    var B = list.length, rest = n - B;
    var size = pow2(n);
    /* 可行上界（恰=用户钦定「轮空数=到最近2的幂的距离」）：
     * B ≤ min(N − 签位/2, 签位 − N)；且 B 与 N−签位/2 同奇偶（保证 Q 与剩余胜者均可两两配对） */
    var cap = Math.min(n - size / 2, size - n);
    if (rest < 4) {
      throw new Error('波次签位要求非轮空队伍数 ≥4（当前 ' + rest + ' 队），请调整轮空来源');
    }
    if (B > cap || (B % 2) !== ((n - size / 2) % 2)) {
      throw new Error('轮空数 ' + B + ' 超出可行范围（上限 ' + cap +
        '，且须与 ' + (n - size / 2) + ' 同奇偶），请调整轮空来源模式');
    }
    var others = tids.filter(function (x) { return !seen[x]; });
    /* P = 2N−签位 支进 R1（与轮空数无关；上幂侧轮空时 P=全员）；
     * Q = 签位−N−B 支同波1在 R2 层互打（上幂侧轮空时 Q=0） */
    var pLen = 2 * n - size;
    var P = others.slice(others.length - pLen);
    var Q = others.slice(0, others.length - pLen);
    return { B: B, byes: list, P: P, Q: Q, n: n, size: size };
  }
  function waveRealLosers(round) { // 该 WB 轮的真实败者（结构轮空场 = 一侧完全无来源，无败者）
    var out = [];
    (round || []).forEach(function (m) {
      var aE = m.s1.tid == null && m.s1.fm == null;
      var bE = m.s2.tid == null && m.s2.fm == null;
      if (!aE && !bE) out.push(side(null, m.id, 'l'));
    });
    return out;
  }
  /* 波次签位配对序：2 的次幂用标准 seedOrder，非 2 的次幂用「首尾交错」
   *（(1,m),(2,m-1)…）—— seedOrder 只对 2 的次幂返回 1..size 的完整序，任意偶数不适用 */
  function pairOrder(m) {
    if (m > 0 && (m & (m - 1)) === 0) return seedOrder(m);
    var o = [], lo = 1, hi = m;
    while (lo < hi) { o.push(lo++); o.push(hi--); }
    return o;
  }
  /* 波次 WB：返回轮次数组（每轮 = 比赛数组）；out 收集全部比赛 */
  function buildWaveWB(tids, wi, out) {
    var B = wi.B, P = wi.P, Q = wi.Q, rounds = [];
    // R1：P 组按种子序配对（P = 2N−签位，与轮空数无关）
    var r0 = [], po = pairOrder(P.length);
    for (var i = 0; i < P.length; i += 2) {
      var m0 = mkMatch({ round: 0, stage: 'wb', s1: side(P[po[i] - 1]), s2: side(P[po[i + 1] - 1]) });
      r0.push(m0); out.push(m0);
    }
    rounds.push(r0);
    // R2：前段 = 轮空场（P胜者×轮空，与 R1 签位对齐）；后段 = Q 组互打（波1）
    var r1 = [];
    if (P.length / 2 > B) {
      /* 上幂侧（Q=0，14/28 等异形）：每半区前 fbH 场 R1 = 前置决出赛（胜者×轮空，波2入场）；
       * 其余 R1 胜者半区内互配，两半各剩 1 支时跨半配对（总数恒偶）。
       * 奇数尺寸守卫：半区场数/轮空数按上/下取整分配（杜绝非整下标，任意队数可建赛）。 */
      var r1m = P.length / 2;
      var h0m = Math.ceil(r1m / 2), h1m = r1m - h0m;
      var fbT = Math.ceil(B / 2), fbB = B - fbT;
      var hs = [[0, h0m, fbT, 0], [h0m, h1m, fbB, fbT]]; // [base, 半区R1场数, 前置场数, 轮空起点]
      var lg = [null, null]; // 每半区「其余」奇数余项胜者
      for (var h = 0; h < 2; h++) {
        var base = hs[h][0], hsz = hs[h][1], fbh = hs[h][2], boff = hs[h][3];
        for (var f = 0; f < fbh; f++) {
          var mb2 = mkMatch({ round: 1, stage: 'wb', s1: side(wi.byes[boff + f]), s2: side(null, r0[base + f].id, 'w') });
          r1.push(mb2); out.push(mb2);
        }
        var g0 = base + fbh;
        for (var g = g0; g + 1 < base + hsz; g += 2) {
          var mg = mkMatch({ round: 1, stage: 'wb', s1: side(null, r0[g].id, 'w'), s2: side(null, r0[g + 1].id, 'w') });
          r1.push(mg); out.push(mg);
        }
        if ((hsz - fbh) % 2 === 1) lg[h] = side(null, r0[base + hsz - 1].id, 'w');
      }
      if (lg[0] && lg[1]) { // 两半各余 1 → 跨半配对（r1m−B 恒偶，不会落单）
        var mX = mkMatch({ round: 1, stage: 'wb', s1: lg[0], s2: lg[1] });
        r1.push(mX); out.push(mX);
      }
    } else if (B > 0) {
      var byeO = wi.byes.slice();                       // 来源名次序 = 种子 1..B
      var pw = r0.map(function (mm, k) {
        return { s: side(null, mm.id, 'w'), k: Math.min(po[2 * k], po[2 * k + 1]) };
      }).sort(function (a, b) { return a.k - b.k; });   // 按 R1 种子强度升序
      var comb = byeO.concat(pw.map(function (x) { return x.s; }));
      var so = pairOrder(2 * B);
      for (var j = 0; j < 2 * B; j += 2) {
        var s1 = comb[so[j] - 1], s2 = comb[so[j + 1] - 1];
        var mb = mkMatch({ round: 1, stage: 'wb', s1: (s1 && s1.fm) ? s1 : side(s1), s2: (s2 && s2.fm) ? s2 : side(s2) });
        // comb 中轮空项 = team id 字符串、P胜者项 = side 对象
        r1.push(mb); out.push(mb);
      }
      // 下幂侧：pw = B（全部 R1 胜者对位轮空），无剩余；Q 组在下方单独建场
    }
    if (Q.length) {
      var qo = pairOrder(Q.length);
      for (var q = 0; q < Q.length; q += 2) {
        var mq = mkMatch({ round: 1, stage: 'wb', s1: side(Q[qo[q] - 1]), s2: side(Q[qo[q + 1] - 1]) });
        r1.push(mq); out.push(mq);
      }
    }
    rounds.push(r1);
    // R3 起：按签位序逐级对半（奇数 → 标准结构轮空场）
    var cur = r1;
    var rr = 1;
    while (cur.length > 1) {
      rr++;
      var next = [];
      for (var c = 0; c + 1 < cur.length; c += 2) {
        var mn = mkMatch({ round: rr, stage: 'wb', s1: side(null, cur[c].id, 'w'), s2: side(null, cur[c + 1].id, 'w') });
        next.push(mn); out.push(mn);
      }
      if (cur.length % 2 === 1) {
        var mby = mkMatch({ round: rr, stage: 'wb', s1: side(null, cur[cur.length - 1].id, 'w'), s2: side(null) });
        next.push(mby); out.push(mby);
      }
      rounds.push(next); cur = next;
    }
    return rounds;
  }
  /* 波次 LB（文字规则版）：与 wavePlanCounts 同一套推进规则 */
  function pairPool(pool, rnd, out, dest) {
    for (var p = 0; p + 1 < pool.length; p += 2) {
      var mm = mkMatch({ round: rnd, stage: 'lb', s1: pool[p], s2: pool[p + 1] });
      out.push(mm); dest.push(side(null, mm.id, 'w'));
    }
    return pool.length % 2 ? pool[pool.length - 1] : null;
  }
  /* 按来源标签配对：同一轮来源类型 ≤2（铁律：聚块三分=红、交叉/交替=绿）。
   * 策略1=同类优先、策略2=异类优先，取类型数更少者（平手取策略1）。pool=[{s,t}] */
  function pairTagged(pool) {
    // 按标签频次降序预排（稀有标签靠后 → 交叉优先时不易过早耗尽，保证来源类型 ≤2）
    var freq = {};
    pool.forEach(function (x) { freq[x.t] = (freq[x.t] || 0) + 1; });
    var sorted = pool.slice().sort(function (x, y) { return (freq[y.t] || 0) - (freq[x.t] || 0); });
    function run(strat) {
      var rest = sorted.slice(), pairs = [], bye = null;
      function take(same) {
        for (var i = 0; i < rest.length; i++) {
          for (var j = i + 1; j < rest.length; j++) {
            if ((rest[i].t === rest[j].t) === same) {
              pairs.push([rest[i], rest[j]]); rest.splice(j, 1); rest.splice(i, 1); return true;
            }
          }
        }
        return false;
      }
      var guard = 0;
      while (rest.length > 1 && guard++ < 64) {
        var ok = strat === 'same' ? (take(true) || take(false)) : (take(false) || take(true));
        if (!ok) break;
      }
      if (rest.length === 1) bye = rest[0];
      var types = {};
      pairs.forEach(function (p) { types[[p[0].t, p[1].t].sort().join('')] = 1; });
      if (bye) types['E' + bye.t] = 1;
      return { pairs: pairs, bye: bye, n: Object.keys(types).length };
    }
    var a = run('same'), b = run('cross');
    return a.n < b.n ? a : b; // 平手取异类优先（保证 LB1 恒为交叉作战）
  }
  /* 来源签名（与 audit.test sideLabel 同口径）：用于镜像重排分组 */
  function makeSigOf(srcMap) {
    return function (m) {
      return [m.s1, m.s2].map(function (s) {
        if (s.tid) return 'T';
        if (!s.fm) return 'E';
        var x = srcMap[s.fm];
        if (!x) return '?';
        if (x.stage === 'wb') {
          var real = (x.s1.tid != null || x.s1.fm != null) && (x.s2.tid != null || x.s2.fm != null);
          return 'w' + x.round + (s.ft === 'l' ? (real ? 'L' : 'D') : 'W');
        }
        var tok = x.stage === 'lb1' ? 'l1_' + x.round : (x.stage === 'lb' ? 'lb' + x.round : x.stage + x.round);
        return tok + s.ft.toUpperCase();
      }).sort().join('|');
    };
  }
  /* 可回文排列 → 重排为镜像序（左半=右半倒序）；不可回文（奇偶池余项/单轮空）原样返回（审计豁免） */
  function arrangePalindromic(arr, sigOf) {
    if (arr.length < 3) return arr;
    var cnt = {};
    arr.forEach(function (m) { var k = sigOf(m); cnt[k] = (cnt[k] || 0) + 1; });
    var odds = Object.keys(cnt).filter(function (k) { return cnt[k] % 2 === 1; });
    if (arr.length % 2 === 0 ? odds.length > 0 : odds.length > 1) return arr;
    var buckets = {};
    arr.forEach(function (m) { var k = sigOf(m); (buckets[k] = buckets[k] || []).push(m); });
    var left = [], right = [], center = [];
    Object.keys(cnt).forEach(function (k) {
      var b = buckets[k];
      while (b.length >= 2) { left.push(b.pop()); right.push(b.pop()); }
      if (b.length === 1) center.push(b.pop());
    });
    return left.concat(center, right.reverse());
  }
  /* 轮内排序：含 WB 来源的场次排两端（前半在顶、后半在底倒序）、无 WB 来源的居中 ——
   * 兼顾镜像对称与掉落轮 WB 输入半区 ±1（全同类 → 顺序无关原样返回） */
  function orderWaveEdges(arr, wbIds) {
    var wv = [], nv = [];
    arr.forEach(function (m) {
      var hasW = [m.s1, m.s2].some(function (s) { return s.fm && wbIds[s.fm]; });
      (hasW ? wv : nv).push(m);
    });
    if (!nv.length || !wv.length) return arr;
    var cut = Math.ceil(wv.length / 2);
    return wv.slice(0, cut).concat(nv, wv.slice(cut).reverse());
  }
  /* 每场 WB 输入权重（两侧中来自 WB 的来源数） */
  function wbWeight(m, wbIds) {
    return [m.s1, m.s2].reduce(function (n, s) { return n + (s.fm && wbIds[s.fm] ? 1 : 0); }, 0);
  }
  /* 掉落轮 WB 输入半区 ±1 校验（全 WB 来源的奇数轮两侧场数不等 → 数学例外，放行） */
  function waveBalanceOK(arr, wbIds) {
    var c = arr.length;
    if (c < 2) return true;
    var half = Math.ceil(c / 2), top = 0, bot = 0, nonWb = 0;
    arr.forEach(function (m, i) {
      var w = wbWeight(m, wbIds);
      if (i < half) top += w; else bot += w;
      [m.s1, m.s2].forEach(function (s) {
        if (s.tid) nonWb++;
        else if (s.fm && !wbIds[s.fm]) nonWb++; // 败者组来源
      });
    });
    if (nonWb === 0 && c % 2 === 1) return true; // 全 WB 来源的奇数轮豁免（审计同口径）
    return Math.abs(top - bot) <= 1;
  }
  /* 权重均衡排序：按 WB 输入权重降序贪心放入当前波次输入和更小的半区（容量顶 ceil/底 floor）。
   * 用于回文序会破坏 ±1 平衡的掉落轮（镜像在审计侧同源豁免）。 */
  function orderWaveBalanced(arr, wbIds) {
    var c = arr.length;
    if (c < 2) return arr;
    var ws = arr.map(function (m) { return wbWeight(m, wbIds); });
    if (!ws.some(function (w) { return w; }) || ws.every(function (w) { return w === ws[0]; })) return arr;
    var idx = arr.map(function (_, i) { return i; });
    idx.sort(function (a, b) { return ws[b] - ws[a]; }); // 稳定：同权重保持原序
    var capT = Math.ceil(c / 2), capB = c - capT;
    var top = [], bot = [], sT = 0, sB = 0;
    idx.forEach(function (i) {
      var w = ws[i];
      var takeT = top.length < capT, takeB = bot.length < capB;
      var toTop;
      if (!takeT) toTop = false;
      else if (!takeB) toTop = true;
      else if (sT !== sB) toTop = sT < sB;
      else toTop = (capT - top.length) < (capB - bot.length); // 平手 → 剩余容量更小的半区先入（防顶重）
      if (toTop) { top.push(arr[i]); sT += w; } else { bot.push(arr[i]); sB += w; }
    });
    return top.concat(bot);
  }
  /* 上幂侧（Q=0，P/2>B）波次 LB —— 用户修正规则 2026-12-10（14队 ground truth；28队同型）：
   * 第1轮 = 「其余」R1 败者（前置决出赛、轮空战的败者不从第一轮开），半区内配对（双半余项跨配）；
   * 第2轮 = 第1轮胜者 + 前置败者 + 全部 R2 败者（类型最优配对 ≤2 种来源，镜像序 [上, 中, 下逆]）；
   * 其后淘汰/掉落交替：WB r≥2 败者 → LB 第 2r−1 轮（半决赛→第4轮、WB决赛→败者组决赛）。
   * lbSplit 不介入（半区纯度优先，开/关场次轮次一致）。奇数尺寸整数守卫。 */
  function buildWaveLBUpper(wi, wbRounds, stageName, out, lbSplit) {
    var B = wi.B, r1m = wi.P.length / 2;
    var h0m = Math.ceil(r1m / 2), h1m = r1m - h0m;      // 每半区 R1 场数（整数）
    var fbT = Math.ceil(B / 2), fbB = B - fbT;           // 每半区前置（轮空）场数（整数）
    var R1 = wbRounds[0] || [], R2 = wbRounds[1] || [];
    var wbIds = {};
    wbRounds.forEach(function (r) { r.forEach(function (m) { wbIds[m.id] = 1; }); });
    var lbRounds = [], guard = 0;
    var srcMapU = {};
    wbRounds.forEach(function (r) { r.forEach(function (m) { srcMapU[m.id] = m; }); });
    var sigOfU = makeSigOf(srcMapU);
    function mk(s1, s2, r) { return mkMatch({ round: r, stage: stageName, s1: s1, s2: s2 }); }
    function pushRound(arr) {
      // 镜像重排（可回文时）；胜者数组在配对时按半区入列，不受显示重排影响
      arr.forEach(function (m) { m.stage = stageName; });
      var ord = arrangePalindromic(arr, sigOfU);
      lbRounds.push(ord);
      ord.forEach(function (m) { srcMapU[m.id] = m; out.push(m); });
    }
    /* 第1轮（idx0）：其余 R1 败者，半区内配对（双半各余1 → 跨配；单余项半内轮空） */
    var rnd0 = [], n0t = [], n0b = [];
    var o0 = h0m - fbT, o1 = h1m - fbB;
    function lb0Half(base, n, dest) {
      var pool = [];
      for (var i = base; i < base + n; i++) pool.push(side(null, R1[i].id, 'l'));
      for (var p = 0; p + 1 < pool.length; p += 2) {
        var m = mk(pool[p], pool[p + 1], 0); rnd0.push(m); dest.push(side(null, m.id, 'w'));
      }
      return pool.length % 2 ? pool[pool.length - 1] : null;
    }
    var g0 = lb0Half(fbT, o0, n0t), g1 = lb0Half(h0m + fbB, o1, n0b); // 起点跳过前置（轮空）场
    if (g0 && g1) { var mX0 = mk(g0, g1, 0); rnd0.push(mX0); n0t.push(side(null, mX0.id, 'w')); }
    else if (g0) { var mB0 = mk(g0, side(null), 0); rnd0.push(mB0); n0t.push(side(null, mB0.id, 'w')); }
    else if (g1) { var mB1 = mk(g1, side(null), 0); rnd0.push(mB1); n0b.push(side(null, mB1.id, 'w')); }
    pushRound(rnd0);
    /* 第2轮（idx1）：标签池 = a:第1轮胜者 / b:前置败者(wb r0) / c:R2败者(wb r1)
     * 类型最优配对 ≤2 种；顺序 [上半区, 跨/轮空居中, 下半区逆序] → 镜像对称 */
    var fT = [], fB = [], cT = [], cB = [];
    for (var f = 0; f < fbT; f++) fT.push({ s: side(null, R1[f].id, 'l'), t: 'b' });
    for (var f2 = 0; f2 < fbB; f2++) fB.push({ s: side(null, R1[h0m + f2].id, 'l'), t: 'b' });
    var half2 = R2.length / 2;
    R2.forEach(function (m, i) {
      var it = { s: side(null, m.id, 'l'), t: 'c' };
      (i < half2 ? cT : cB).push(it);
    });
    function rnd1Half(A, Bv, Cv, dest) {
      var pool = [];
      A.forEach(function (x) { pool.push({ s: x, t: 'a' }); });
      Bv.forEach(function (x) { pool.push(x); });
      Cv.forEach(function (x) { pool.push(x); });
      var best = pairTagged(pool);
      var made = [];
      best.pairs.forEach(function (p) {
        var m = mk(p[0].s, p[1].s, 1); made.push(m); dest.push(side(null, m.id, 'w'));
      });
      if (best.bye) { var mb = mk(best.bye.s, side(null), 1); made.push(mb); dest.push(side(null, mb.id, 'w')); }
      return made;
    }
    var topM = rnd1Half(n0t, fT, cT, n1t = []);
    var botM = rnd1Half(n0b, fB, cB, n1b = []);
    var rnd1 = topM.concat(botM.reverse());
    pushRound(rnd1);
    /* 其后：淘汰 ↔ 掉落交替；半内配对、双半余项跨配（单半余项半内轮空） */
    var cur0 = n1t, cur1 = n1b;
    var r = 2, wbi = 2, elim = true;
    while (guard++ < 60) {
      if (cur0.length + cur1.length === 1 && wbi >= wbRounds.length) break;
      var rndN = [], nx0 = [], nx1 = [];
      var p0, p1;
      if (elim) {
        p0 = cur0.slice(); p1 = cur1.slice();
      } else {
        var wr = wbRounds[wbi] || [];
        var hv = Math.ceil(wr.length / 2), wv0 = [], wv1 = [];
        wr.forEach(function (m, i) {
          var aE = m.s1.tid == null && m.s1.fm == null, bE = m.s2.tid == null && m.s2.fm == null;
          if (aE && bE) return;
          (i < hv ? wv0 : wv1).push(side(null, m.id, 'l'));
        });
        wbi++;
        p0 = []; p1 = [];
        for (var i0 = 0; i0 < Math.max(cur0.length, wv0.length); i0++) {
          if (cur0[i0]) p0.push(cur0[i0]);
          if (wv0[i0]) p0.push(wv0[i0]);
          if (cur1[i0]) p1.push(cur1[i0]);
          if (wv1[i0]) p1.push(wv1[i0]);
        }
      }
      var e0 = pairPool(p0, r, rndN, nx0);
      var e1 = pairPool(p1, r, rndN, nx1);
      if (e0 && e1) { var mc = mk(e0, e1, r); rndN.push(mc); nx0.push(side(null, mc.id, 'w')); }
      else if (e0) { var m0c = mk(e0, side(null), r); rndN.push(m0c); nx0.push(side(null, m0c.id, 'w')); }
      else if (e1) { var m1c = mk(e1, side(null), r); rndN.push(m1c); nx1.push(side(null, m1c.id, 'w')); }
      if (!rndN.length) break;
      pushRound(rndN);
      cur0 = nx0; cur1 = nx1;
      r++;
      elim = !elim;
    }
    lbRounds.forEach(function (arr, ri) { arr.forEach(function (m) { m.round = ri; }); });
    return lbRounds;
  }
  /* lbStart 直入队半区蛇形排序（用户修正 2026-12-10，12队场景）：
   * 组序蛇形 × 组内名次：组 i 偶数正序、奇数镜像（A5上/A6下、B5下/B6上），
   * half = (组序 i + 组内相对名次 j) % 2；返回 [上半区…, 下半区…]，
   * buildLB 首轮按相邻配对（直入队 × WB R1 败者交错）→ 上半区场次在前。
   * 任一直入队无组身份（不在 groupList）→ 原序返回（维持现状）。 */
  function lbEntrySnake(directTids, groupList) {
    if (!directTids || !directTids.length || !groupList || !groupList.length) return directTids;
    var top = [], bot = [];
    for (var t = 0; t < directTids.length; t++) {
      var tid = directTids[t], gi = -1, pos = -1;
      for (var g = 0; g < groupList.length; g++) {
        var k = groupList[g].indexOf(tid);
        if (k >= 0) { gi = g; pos = k; break; }
      }
      if (gi < 0) return directTids; // 无组身份 → 维持现状
      var minPos = pos;
      for (var d = 0; d < directTids.length; d++) {
        var kk = groupList[gi].indexOf(directTids[d]);
        if (kk >= 0 && kk < minPos) minPos = kk;
      }
      var j = pos - minPos; // 组内相对名次（直入集内 0 起）
      ((gi + j) % 2 === 0 ? top : bot).push(tid);
    }
    return top.concat(bot);
  }

  /* 1/3 档（中点 N=3·2ᵐ：6/12/24/48，B=N/3，P/2=B 且 Q=0）—— 用户钦定 2026-12-11：
   * LB1 = 「R1败者 × R2败者」交叉一一配对（数量恰好相等 B×B；绝不同轮互配、绝无1/3区）；
   * 胜者组第1、2轮败者全部从败者组第1轮开打；其后淘汰/掉落交替（WB r≥2 败者 → LB 2r−2）。
   * WB 不动（R1=B场、R2=B场轮空战已正确）；lbSplit 不介入（开/关轮次一致）。 */
  function buildWaveLBMid(wi, wbRounds, stageName, out, lbSplit) {
    var lbRounds = [];
    function mk(s1, s2, r) { return mkMatch({ round: r, stage: stageName, s1: s1, s2: s2 }); }
    function pushRound(arr) { lbRounds.push(arr); arr.forEach(function (m) { out.push(m); }); }
    // LB1：R1 败者 × R2 败者 交叉（按轮内序号一一配对）
    var l1 = waveRealLosers(wbRounds[0]);
    var l2 = waveRealLosers(wbRounds[1] || []);
    var pool = [];
    for (var i = 0; i < Math.max(l1.length, l2.length); i++) {
      if (l1[i]) pool.push(l1[i]);
      if (l2[i]) pool.push(l2[i]);
    }
    var rnd0 = [], alive = [];
    for (var p = 0; p + 1 < pool.length; p += 2) {
      var m0 = mk(pool[p], pool[p + 1], 0); rnd0.push(m0); alive.push(side(null, m0.id, 'w'));
    }
    if (pool.length % 2 === 1) {
      var mb0 = mk(pool[pool.length - 1], side(null), 0); rnd0.push(mb0); alive.push(side(null, mb0.id, 'w'));
    }
    pushRound(rnd0);
    // 其后：淘汰 ↔ 掉落交替（WB r≥2 → LB 2r−2）
    var r = 1, wbi = 2, elim = true, guard = 0;
    while (guard++ < 60) {
      if (alive.length === 1 && wbi >= wbRounds.length) break;
      var rndN = [], nx = [], poolN;
      if (elim) {
        poolN = alive.slice();
      } else {
        var wv = waveRealLosers(wbRounds[wbi] || []);
        wbi++;
        poolN = [];
        for (var i2 = 0; i2 < Math.max(alive.length, wv.length); i2++) {
          if (alive[i2]) poolN.push(alive[i2]);
          if (wv[i2]) poolN.push(wv[i2]);
        }
      }
      if (!poolN.length) break;
      for (var q = 0; q + 1 < poolN.length; q += 2) {
        var m1 = mk(poolN[q], poolN[q + 1], r); rndN.push(m1); nx.push(side(null, m1.id, 'w'));
      }
      if (poolN.length % 2 === 1) {
        var m2 = mk(poolN[poolN.length - 1], side(null), r); rndN.push(m2); nx.push(side(null, m2.id, 'w'));
      }
      if (!rndN.length) break;
      pushRound(rndN);
      alive = nx; r++; elim = !elim;
    }
    lbRounds.forEach(function (arr, ri) { arr.forEach(function (m) { m.round = ri; }); });
    return lbRounds;
  }
  function buildWaveLB(wi, wbRounds, stageName, out, lbSplit) {
    if (wi.P.length / 2 > wi.B) return buildWaveLBUpper(wi, wbRounds, stageName, out, lbSplit); // 上幂侧异形（14/28）
    if (wi.Q.length === 0 && wi.P.length / 2 === wi.B) return buildWaveLBMid(wi, wbRounds, stageName, out, lbSplit); // 1/3档中点（6/12/24/48）
    var B = wi.B, qm = wi.Q.length / 2, lbRounds = [], guard = 0;
    var stageTag = stageName; // 'lb' / 'lb1'
    var wbIds = {};
    wbRounds.forEach(function (r) { r.forEach(function (m) { wbIds[m.id] = 1; }); });
    function mkPair(s1, s2) { return mkMatch({ round: -1, stage: stageTag, s1: s1, s2: s2 }); }
    var srcMap = {};
    wbRounds.forEach(function (r) { r.forEach(function (m) { srcMap[m.id] = m; }); });
    var sigOf = makeSigOf(srcMap);
    function pushRound(arr) { // 轮次入列：镜像重排（可回文且不破坏 ±1 时）→ 否则权重均衡序
      arr.forEach(function (m) { m.stage = stageTag; });
      var ord = arrangePalindromic(arr, sigOf);
      if (!waveBalanceOK(ord, wbIds)) ord = orderWaveBalanced(arr, wbIds);
      lbRounds.push(ord);
      ord.forEach(function (m) { srcMap[m.id] = m; out.push(m); });
      return ord;
    }
    /* 类型最优配对建场：pool=[{s,t}] → 场次（同类/异类策略取来源类型更少者）；单余项轮空 */
    function buildTagged(pool, r, arr) {
      var best = pairTagged(pool);
      best.pairs.forEach(function (p) {
        var m = mkPair(p[0].s, p[1].s); m.round = r; arr.push(m);
      });
      if (best.bye) {
        var mb = mkPair(best.bye.s, side(null)); mb.round = r; arr.push(mb);
      }
    }
    const winOf = m => side(null, m.id, 'w');
    // LB 第1轮：R1 败者 × R2 败者 交叉（铁律：同时含 R1/R2 处一律交叉，绝不同轮互配）
    var rnd = [];
    var pL = waveRealLosers(wbRounds[0]).map(function (s) { return { s: s, t: 'b' }; });
    var qL = waveRealLosers((wbRounds[1] || []).slice(B)).map(function (s) { return { s: s, t: 'c' }; });
    var pool0 = [];
    for (var i0 = 0; i0 < Math.max(pL.length, qL.length); i0++) {
      if (pL[i0]) pool0.push(pL[i0]);
      if (qL[i0]) pool0.push(qL[i0]);
    }
    buildTagged(pool0, 0, rnd);
    var alive = pushRound(rnd).map(winOf); // 镜像重排后按场次导出胜者
    // LB 第2轮：+ 轮空场（R2b）败者（lbSplit 首次掉落两半对调）→ 掉落轮 WB 输入两端均衡排序
    var w2 = waveRealLosers((wbRounds[1] || []).slice(0, B));
    if (lbSplit && w2.length >= 2 && w2.length % 2 === 0) {
      var h = w2.length / 2; w2 = w2.slice(h).concat(w2.slice(0, h));
    }
    var rnd1 = [];
    var pool1 = [];
    for (var i1 = 0; i1 < Math.max(alive.length, w2.length); i1++) {
      if (alive[i1]) pool1.push({ s: alive[i1], t: 'a' });
      if (w2[i1]) pool1.push({ s: w2[i1], t: 'c' });
    }
    buildTagged(pool1, 1, rnd1);
    var n1 = pushRound(rnd1).map(winOf); // 镜像/均衡重排后按场次导出胜者
    alive = n1;
    // LB 第3轮：+ 胜者组1/4决赛（WB R3）败者
    var w3 = waveRealLosers(wbRounds[2] || []);
    var rnd2 = [];
    var pool2 = [];
    for (var i2 = 0; i2 < Math.max(alive.length, w3.length); i2++) {
      if (alive[i2]) pool2.push({ s: alive[i2], t: 'a' });
      if (w3[i2]) pool2.push({ s: w3[i2], t: 'd' });
    }
    buildTagged(pool2, 2, rnd2);
    var n2 = pushRound(rnd2).map(winOf);
    alive = n2;
    // 其后淘汰/掉落交替：WB 第 i≥3 轮败者 → LB 第 2i−2 轮（半决赛败者 → 倒数第三轮）
    var r = 3, wbi = 3, elim = true;
    while (guard++ < 60) {
      if (alive.length === 1 && wbi >= wbRounds.length) break;
      var rndN = [];
      if (elim) {
        var poolA = alive.map(function (s) { return { s: s, t: 'a' }; });
        if (poolA.length) buildTagged(poolA, r, rndN);
      } else {
        var wv = waveRealLosers(wbRounds[wbi] || []);
        wbi++;
        var poolD = [];
        for (var iN = 0; iN < Math.max(alive.length, wv.length); iN++) {
          if (alive[iN]) poolD.push({ s: alive[iN], t: 'a' });
          if (wv[iN]) poolD.push({ s: wv[iN], t: 'e' });
        }
        if (poolD.length) buildTagged(poolD, r, rndN);
      }
      if (!rndN.length) break;
      alive = pushRound(rndN).map(winOf);
      r++;
      elim = !elim;
    }
    // 统一回填轮次号
    lbRounds.forEach(function (rndArr, ri) { rndArr.forEach(function (m) { m.round = ri; }); });
    return lbRounds;
  }
  /* 波次 LB 场次规划（与 buildWaveLB 逐轮一致，供 lb1Layout/审计） */
  function wavePlanCounts(wi) {
    var B = wi.B;
    var r1m = wi.P.length / 2; // R1 = P/2 场（P = 2N−签位，与轮空数无关）
    var r2m = wi.size / 4;     // R2 恒满 = 签位/4 场（轮空场 B + 剩余胜者配对 + Q 组互打）
    var Rb = [r1m, r2m]; // WB 各轮场次（R2 起标准对半，无结构轮空）
    while (Rb[Rb.length - 1] > 1) Rb.push(Math.ceil(Rb[Rb.length - 1] / 2));
    var Rr = [r1m, r2m]; // 各轮真实败者数（R3 起 = floor(上轮场次/2)）
    for (var i = 2; i < Rb.length; i++) Rr.push(Math.floor(Rb[i - 1] / 2));
    var counts = [];
    /* 1/3 档（中点 N=3·2ᵐ，Q=0 且 P/2=B）：LB1 = R1×R2 交叉（B 场），
     * LB2 = 纯淘汰（无新掉落），LB3 起接 WB 最新一轮掉落 → 标准交替 */
    if (!wi.Q.length && r1m === B) {
      var al = Math.ceil((r1m + r2m) / 2); // 交叉配对：B 败者 × B 败者 → B 场
      counts.push(al);
      var wbiM = 2, elimM = true, gM = 0;
      while (gM++ < 60) {
        if (al === 1 && wbiM >= Rb.length) break;
        if (elimM) al = Math.ceil(al / 2);
        else { al = Math.ceil((al + (Rr[wbiM] || 0)) / 2); wbiM++; }
        if (al <= 0) break;
        counts.push(al);
        elimM = !elimM;
      }
      return counts;
    }
    /* 上幂侧（P/2 > B，Q=0）：逐半区模拟 buildWaveLBUpper —— 半内配对、双半余项跨配、单半余项半内轮空 */
    if (r1m > B) {
      function simPair(x0, x1) {
        var m0 = Math.floor(x0 / 2), m1 = Math.floor(x1 / 2);
        var l0 = x0 % 2, l1 = x1 % 2;
        if (l0 && l1) return { m: m0 + m1 + 1, h0: m0 + 1, h1: m1 }; // 跨配 → 胜者归半区0
        if (l0) return { m: m0 + 1 + m1, h0: m0 + 1, h1: m1 };       // 半内轮空
        if (l1) return { m: m0 + m1 + 1, h0: m0, h1: m1 + 1 };
        return { m: m0 + m1, h0: m0, h1: m1 };
      }
      /* 整数半区（奇数尺寸守卫）：与 buildWaveLBUpper 逐轮同拍 */
      var h0m = Math.ceil(r1m / 2), h1m = r1m - h0m;
      var fbT = Math.ceil(B / 2), fbB = B - fbT;
      var o0 = h0m - fbT, o1 = h1m - fbB;
      var pr = simPair(o0, o1); // 第1轮 = 其余 R1 败者（半内配对、双半余项跨配）
      counts.push(pr.m);
      var a0 = pr.h0, a1 = pr.h1;
      // 第2轮池 = 第1轮胜者 + 前置败者 + R2本半区败者（半内 ceil 配对，单余项半内轮空）
      // 下半区另计「其余胜者跨半配对」场（两半各余1时建于 R2 末尾、归入下半区）
      var cross1 = (o0 % 2 === 1 && o1 % 2 === 1) ? 1 : 0;
      var pw0 = a0 + 2 * fbT + Math.floor(o0 / 2);
      var pw1 = a1 + 2 * fbB + Math.floor(o1 / 2) + cross1;
      counts.push(Math.ceil(pw0 / 2) + Math.ceil(pw1 / 2));
      a0 = Math.ceil(pw0 / 2); a1 = Math.ceil(pw1 / 2);
      var wbi = 2, elim = true, g = 0;
      while (g++ < 60) {
        if (a0 + a1 === 1 && wbi >= Rb.length) break;
        if (elim) pr = simPair(a0, a1);
        else {
          var rw = Rr[wbi] || 0;
          pr = simPair(a0 + Math.ceil(rw / 2), a1 + Math.floor(rw / 2));
          wbi++;
        }
        if (!pr.m) break;
        counts.push(pr.m); a0 = pr.h0; a1 = pr.h1;
        elim = !elim;
      }
      return counts;
    }
    var alive = Math.ceil((r1m + r2m - B) / 2); // 第1轮 = R1败者 + R2非轮空败者
    counts.push(alive);
    alive = Math.ceil((alive + B) / 2); // 第2轮
    counts.push(alive);
    alive = Math.ceil((alive + (Rr[2] || 0)) / 2); // 第3轮
    counts.push(alive);
    var wbi = 3, elim = true, guard = 0;
    while (guard++ < 60) {
      if (alive === 1 && wbi >= Rb.length) break;
      if (elim) alive = Math.ceil(alive / 2);
      else { alive = Math.ceil((alive + (Rr[wbi] || 0)) / 2); wbi++; }
      if (alive <= 0) break;
      counts.push(alive);
      elim = !elim;
    }
    return counts;
  }

  /* ---------------- 单败淘汰 ---------------- */
  /* 精确排名（名次战）挂接：在主赛程 resolve 之后按结构生成 */
  function appendExact(type, tids, cfg, matches) {
    var ex = (cfg && cfg.exact) || {};
    var exMs = buildExactMatches({ type: type, teamIds: tids, matches: matches }, ex);
    if (exMs.length) {
      for (var i = 0; i < exMs.length; i++) matches.push(exMs[i]);
      resolve(matches, null);
    }
  }

  /* ---------------- 赛前入围赛（playin：单败/双败/三败共用；用户定稿 2026-12-15） ----------------
   * cfg.playin=1 开启；cfg.playinK = k（受挑战尾签位数，1..need，缺省/非法 = need = 对折）。
   * T = 候选档 {4,8,16,32,64}∪{3,6,12,24,48} 中 ≤N 的最大者（绝不向上）；need = N-T；
   *   T==N（或 N<3 无档可取）→ null = 开关无效果。
   * 结构（总淘汰场次恒 = need；负者一律 0 场直接淘汰、不进败者组；入围赛在 WB 第1轮之前）：
   *   k=need（默认，对折）：第 i 对 = (T-k+i, N-i+1)，胜者按序填 T 签表签位 T-k+i
   *     （其对手 = 该签位标准首轮对手，13队→签位12 对5号、20队→签位13..16 对4/3/2/1号）；
   *   k<need：主链 = 底部 need-k+1 支 {T+k..N} + seedT 组成阶梯（底两先打→逐级向上→
   *     挑战 seedT），赢家占签位 T；副决 j=1..k-1 = seed(T-j) × 队(T+j)，赢家占签位 T-j。
   * 入围胜者以 side(null, 入围场, 'w') 顶替 T 签表尾部签位进入主赛。
   * 开启时走标准签位：忽略手动轮空 cfg.slots / 种子分池 / 波次 byeTids / 直入败者组。 */
  var PLAYIN_T = [3, 4, 6, 8, 12, 16, 24, 32, 48, 64];
  function playinOn(cfg) {
    return !!(cfg && (cfg.playin === 1 || cfg.playin === '1' || cfg.playin === true));
  }
  function playinPlan(tids, cfg) {
    if (!playinOn(cfg)) return null;
    var n = tids.length, T = 0;
    for (var i = 0; i < PLAYIN_T.length; i++) if (PLAYIN_T[i] <= n) T = PLAYIN_T[i];
    if (!T || T >= n) return null;
    var need = n - T;
    var k = parseInt(cfg.playinK, 10);
    if (!(k >= 1)) k = need;   // 缺省/非法 → need（对折）
    if (k > need) k = need;    // 钳到 1..need
    return { T: T, need: need, k: k, n: n };
  }
  /* 建入围场（stage 'wb'，round 0..P-1）+ 返回签位号 → side 的映射（覆盖签位 T-k+1..T） */
  function buildPlayin(tids, plan) {
    var n = plan.n, T = plan.T, need = plan.need, k = plan.k;
    var ms = [], bySeed = {};
    if (k === need) {
      // 对折：第 i 对 = (T-k+i, N-i+1)，i=1..need；胜者 → 签位 T-k+i（全部并行 = round0）
      for (var i = 1; i <= need; i++) {
        var lo = T - k + i, hi = n - i + 1;
        var m = mkMatch({ round: 0, stage: 'wb', s1: side(tids[lo - 1]), s2: side(tids[hi - 1]) });
        ms.push(m); bySeed[lo] = side(null, m.id, 'w');
      }
      return { ms: ms, bySeed: bySeed, rounds: 1 };
    }
    // 主链：降序 [T, T+k..N]（底两先打 → 逐级向上 → 挑战 seedT），round 0..need-k
    var desc = [T];
    for (var s = T + k; s <= n; s++) desc.push(s);
    var top = null;
    for (var j = 0; j < desc.length - 1; j++) {
      var mm = mkMatch({
        round: j, stage: 'wb',
        s1: side(tids[desc[desc.length - 2 - j] - 1]), // 擂主（被挑战的种子）
        s2: j === 0 ? side(tids[desc[desc.length - 1] - 1]) : side(null, top.id, 'w')
      });
      ms.push(mm); top = mm;
    }
    bySeed[T] = side(null, top.id, 'w');
    // 副决 j=1..k-1：seed(T-j) × 队(T+j) → 签位 T-j（独立 → round0）
    for (var q = 1; q <= k - 1; q++) {
      var sm = mkMatch({ round: 0, stage: 'wb', s1: side(tids[T - q - 1]), s2: side(tids[T + q - 1]) });
      ms.push(sm); bySeed[T - q] = side(null, sm.id, 'w');
    }
    return { ms: ms, bySeed: bySeed, rounds: desc.length - 1 };
  }
  /* T 签表槽位 side 数组（2 的幂满签位；签位 > T-k = 入围胜者来源） */
  function playinSlots(tids, plan, bySeed) {
    var orderT = seedOrder(pow2(plan.T));
    return orderT.map(function (s) {
      if (s <= plan.T - plan.k) return side(tids[s - 1]);
      return bySeed[s];
    });
  }
  /* 入围开启时按 T 签表口径刷新布局缓存（elimStartInfo→lbPlanCounts/lb1Layout 消费）：
   * 清掉波次/直入/手动轮空，n = T（WB 满 T 队），返回该 si（size = pow2(T)、lb = []） */
  function playinCache(tids, plan, cfg) {
    var c = Object.assign({}, cfg);
    c.byeTids = null; c.startMode = undefined; c.slots = undefined; c.lbEntryTids = null;
    return elimStartInfo(tids.slice(0, plan.T), c);
  }

  function genSingle(tids, cfg) {
    var n = tids.length, size = pow2(n), order = seedOrder(size);
    var matches = [];
    var pin = playinPlan(tids, cfg);
    if (pin) {
      /* 赛前入围赛：T 签表（负者0场直接淘汰）+ 标准签位；WB 整体后移 P 轮 */
      playinCache(tids, pin, cfg || {});
      var piS = buildPlayin(tids, pin);
      var wbS = [];
      var roundsS = buildElimRounds(playinSlots(tids, pin, piS.bySeed), 'wb', wbS);
      for (var ws = 0; ws < wbS.length; ws++) wbS[ws].round += piS.rounds;
      matches = piS.ms.concat(wbS);
      if (cfg && cfg.thirdPlace && roundsS.length >= 2) {
        var semisS = roundsS[roundsS.length - 2];
        matches.push(mkMatch({
          round: roundsS.length - 1 + piS.rounds, stage: '3rd',
          s1: side(null, semisS[0].id, 'l'), s2: side(null, semisS[1].id, 'l')
        }));
      }
      resolve(matches, null);
      appendExact('single', tids, cfg, matches);
      return { matches: matches, size: pow2(pin.T) };
    }
    if (reseedOn(cfg)) {
      /* 每轮重排种子（仅单败）：第1轮 = 原种子 1位×N位、2位×N−1位…（奇数中位轮空）；
       * 后续轮由 reseedRebuild 按当前存活逐轮补建（stage.js postSubmitScan 钩子，甲方案）。
       * 开启时忽略手动轮空/种子分池/季军战/精确名次（逐轮动态结构不兼容）。 */
      reseedRound(reseedPair(tids.map(function (t, i) { return { t: t, si: i, src: null }; })), 0, matches, null);
      resolve(matches, null);
      return { matches: matches, size: size };
    }
    var slots = (cfg && cfg.slots)
      ? cfg.slots.slice()
      : seedPoolSlots(order.map(function (s) { return s <= n ? tids[s - 1] : null; }), tids, cfg);
    var rounds = buildElimRounds(slots.map(function (t) { return side(t); }), 'wb', matches);

    if (cfg && cfg.thirdPlace && rounds.length >= 2) {
      var semis = rounds[rounds.length - 2];
      var t3 = mkMatch({
        round: rounds.length - 1, stage: '3rd',
        s1: side(null, semis[0].id, 'l'), s2: side(null, semis[1].id, 'l')
      });
      matches.push(t3);
    }
    resolve(matches, null);
    appendExact('single', tids, cfg, matches);
    return { matches: matches, size: size };
  }

  /* ---------------- 单败「每轮重排种子」（cfg.reseed=1，仅 single；甲方案 2026-12-15） ----------------
   * genSingle 只建第1轮（原种子 1位×N位、2位×N−1位…，奇数中位轮空）；此后每轮由
   * reseedRebuild 按「当前存活的原种子序」重排补建 —— 静态签位图无法表达结果依赖的重排
   * （8队存活 {1,7,6,5} → 二轮 1×7/5×6，固定配对无法对所有结果成立），故逐轮动态补建。
   * 确定性、两跑一致、全程无随机。
   * 调用点（集成阶段 lead 补，stage.js postSubmitScan 内、resolve 之后）：
   *   if (st.type === 'single' && st.config && st.config.reseed) FT.reseedRebuild(st);
   * 规则：从第0轮重放 —— 首个未完赛轮停（其后轮等完赛再补）；已完赛轮逐轮算存活，
   *   下一轮实际配对与重排期望不符 → 删除该轮起按期望重建；全部完赛 → 补建下一轮
   *   （存活 = 1 → 冠军产生，阶段自然完结）。撤销/改分由此自动纠正配对。
   * 开启时忽略：手动轮空/种子分池（reseed 自带配对）、季军战与精确名次。 */
  function reseedOn(cfg) {
    return !!(cfg && (cfg.reseed === 1 || cfg.reseed === '1' || cfg.reseed === true));
  }
  /* 存活成员（按原种子升序）：{t, si, src} —— src=null 表示尚未出战（直接参战） */
  function reseedPair(alive) {
    var m = alive.length, out = [];
    for (var i = 0; i < Math.floor(m / 2); i++) out.push({ a: alive[i], b: alive[m - 1 - i] });
    if (m % 2 === 1) out.push({ bye: alive[(m - 1) >> 1] }); // 奇数 → 中位轮空
    return out;
  }
  function memSide(mem) { return mem.src ? side(null, mem.src, 'w') : side(mem.t); }
  function reseedRound(pairs, roundNo, out, grp) {
    var ms = [];
    for (var i = 0; i < pairs.length; i++) {
      var p = pairs[i];
      if (p.bye) continue;
      var m = mkMatch({
        round: roundNo, stage: 'wb', s1: memSide(p.a), s2: memSide(p.b),
        group: grp == null ? null : grp
      });
      out.push(m); ms.push(m);
    }
    return ms;
  }
  function reseedSideEq(s, mem) {
    if (mem.src) return s.fm === mem.src && s.ft === 'w' && s.tid == null;
    return s.tid === mem.t && !s.fm;
  }
  function reseedPairEq(pairs, actual) {
    if (pairs.length !== actual.length) return false;
    for (var i = 0; i < pairs.length; i++) {
      if (!reseedSideEq(actual[i].s1, pairs[i].a) || !reseedSideEq(actual[i].s2, pairs[i].b)) return false;
    }
    return true;
  }
  function reseedRebuild(st) {
    if (!st || st.type !== 'single' || !reseedOn(st.config) || !st.matches) return false;
    var gis = (st.groups && st.groups.length > 1) ? st.groups.map(function (_, i) { return i; }) : [null];
    var changed = false;
    for (var g = 0; g < gis.length; g++) changed = reseedGroup(st, teamIdsOf(st, gis[g]), gis[g]) || changed;
    if (changed) resolve(st.matches, st);
    return changed;
  }
  /* 交叉淘汰·阶段二（单败）每轮重排种子：与 reseedRebuild 同口径 ——
     只动阶段二 wb 场次（m.stage==='wb' 天然排除阶段一 rr/swiss/tiebreak），
     签位序 = 出线池 crossP2.teamIds（交叉序，与生成时 seedOrder 同源） */
  function reseedRebuildCross(st) {
    if (!st || st.type !== 'crossover' || !reseedOn(st.config) || !st.matches) return false;
    if (!crossHasP2(st) || crossP2(st).type !== 'single') return false;
    var changed = reseedGroup(st, crossP2(st).teamIds, null);
    if (changed) resolve(st.matches, st);
    return changed;
  }
  function teamIdsOf(st, gi) {
    return gi == null ? st.teamIds : (st.groups && st.groups[gi]) || null;
  }
  function reseedGroup(st, teamIds, gi) {
    if (!teamIds || teamIds.length < 2) return false;
    var gk = gi == null ? null : gi;
    var changed = false, curR = 0, guard = 0;
    var alive = teamIds.map(function (t, i) { return { t: t, si: i, src: null }; });
    while (guard++ < 40 && alive.length >= 2) {
      var exp = reseedPair(alive), expP = [], byes = [];
      for (var e = 0; e < exp.length; e++) (exp[e].bye ? byes : expP).push(exp[e].bye || exp[e]);
      var actual = st.matches.filter(function (m) {
        return m.stage === 'wb' && (m.group == null ? null : m.group) === gk && m.round === curR;
      });
      if (!reseedPairEq(expP, actual)) {
        // 配对被重排推翻（或下一轮尚未建）→ 删 curR 起本组 wb 场，按期望重建
        st.matches = st.matches.filter(function (m) {
          return !(m.stage === 'wb' && (m.group == null ? null : m.group) === gk && m.round >= curR);
        });
        actual = reseedRound(expP, curR, st.matches, gk);
        changed = true;
      }
      var dec = actual.length > 0;
      for (var d = 0; d < actual.length && dec; d++) {
        var s = actual[d].status;
        if (s !== 'done' && s !== 'bye' && s !== 'skipped') dec = false;
      }
      if (!dec) break; // 本轮未完赛 → 下一轮等下次调用（或本轮配对已被纠正）
      var next = [];
      for (var w = 0; w < expP.length; w++) {
        var win = winnerOf(actual[w]);
        if (win == null) { next = null; break; }
        next.push({ t: win, si: teamIds.indexOf(win), src: actual[w].id });
      }
      if (!next) break;
      for (var b2 = 0; b2 < byes.length; b2++) next.push(byes[b2]);
      next.sort(function (x, y) { return x.si - y.si; });
      alive = next; curR++;
      if (alive.length < 2) break; // 冠军产生 → 阶段自然完结（stageDone 收口）
    }
    return changed;
  }

  /* 总决赛规则（双败/三败统一）：'reset' 标准（双败重赛 / 三败按剩余生命系列赛）
   * | 'single' 单场定胜负 | 'advantage' 胜者组冠军大分 1:0 起步（单场让分，m.handicap=1）
   * 旧字段兼容：无 gfRule 时双败按 grandReset（false→single）、三败按 gfMode（single→single）；
   * 有 gfRule 时以 gfRule 为准（grandReset/gfMode 仅作镜像存储供旧 UI 显示） */
  function gfRuleOf(cfg) {
    if (cfg && (cfg.gfRule === 'reset' || cfg.gfRule === 'single' || cfg.gfRule === 'advantage')) return cfg.gfRule;
    if (cfg && cfg.gfMode === 'single') return 'single';
    if (cfg && cfg.grandReset === false) return 'single';
    return 'reset';
  }

  /* 败决规则（仅三败 lf：一败组冠军 vs 二败组冠军）：'life' 默认 = 让命系列赛
   * （一败组冠军赢1场 / 二败组冠军赢2场，逐字节同旧结构）| 'single' 一场定胜负
   * | 'advantage' 一场 + 一败组冠军（第1侧）大分 lfHandicap 起步（默认1，UI 下拉 1/2/3）
   * 双败与分级挑战赛没有 lf 段 → 不消费本键；非法/缺省值一律回落 'life'。 */
  function lfRuleOf(cfg) {
    if (cfg && (cfg.lfRule === 'single' || cfg.lfRule === 'advantage')) return cfg.lfRule;
    return 'life';
  }

  /* 四败终局挑战链三主体特权（仅 quad 消费；缺省/非法 = 'none' → 旧赛事逐字节不变）：
   * qf1Rule = F1 二败组决赛胜者（第1侧擂主）、qf2Rule = F2 一败组决赛胜者、
   * qf3Rule = F3 胜者组决赛胜者。'none' 无特权（默认单场）| 'life' 多一条生命
   * （两场制加赛：擂主 1 胜 / 挑战者 2 胜，负后复活）| 'advantage' 单场让分
   * （qfNHandicap 1/2/3 落第 1 侧，走既有 m.handicap 录分通路，与 gfHandicap 同口径）。
   * 三组键互不影响、各自独立生效（用户定稿 2026-12-15）。 */
  function qfRuleOf(cfg, n) {
    var v = cfg && cfg['qf' + n + 'Rule'];
    return (v === 'life' || v === 'advantage') ? v : 'none';
  }
  function qfHandicapOf(cfg, n) {
    var h = parseInt(cfg && cfg['qf' + n + 'Handicap'], 10);
    return (h === 1 || h === 2 || h === 3) ? h : 1;
  }

  /* ---- 双轴读取（reset 轴 + 让分轴，用户定稿 2026-12-16）----
   * 新键存在（gfReset / lfReset / qfNReset，0/1）→ 新口径：reset 轴直读，
   *   让分轴 = 同名 Handicap 键 0..3（0=不启用、缺省/非法按 0）；
   * 新键缺省 → 从旧键推导（向后兼容铁律，旧配置输出逐字节不变）：
   *   旧 rule='life'|'reset' → reset=开 + 让分=0；'advantage' → reset=关 + 让分=旧
   *   Handicap（缺省/非法=1）；'single'|'none' → 双关。
   * 加赛场也让分开关 *HandicapSeries（0/1，缺省=1 开，每主体独立）：仅在「reset 开 +
   *   让分开」的组合场景有作用面 —— 旧 advantage 无加赛场、旧 life/reset 无让分，
   *   故旧键回退输出逐字节不受该开关影响（lead 追加A 论证）。
   * fresh = 新键是否显式存在（三败 GF 据此分流：缺省=旧生命系列逐字节、显式新键=
   *   定长两场恰一次 reset —— 语义分叉已在工单回报中向 lead 标注）。 */
  function axReset(v) { return (v === 0 || v === 1 || v === true || v === false) ? (v === 1 || v === true ? 1 : 0) : -1; }
  function axHcap(v) { var h = parseInt(v, 10); return (h >= 0 && h <= 3) ? h : -1; } // -1 = 缺省/非法
  function axHs(v) { return (v === 0 || v === false) ? 0 : 1; } // 缺省/非法 = 开（默认生效）
  function gfAxes(cfg) {
    cfg = cfg || {};
    var r = axReset(cfg.gfReset);
    if (r >= 0) {
      var gh = axHcap(cfg.gfHandicap);
      return { reset: r, hs: axHs(cfg.gfHandicapSeries), h: gh >= 0 ? gh : 0, fresh: 1 };
    }
    var rule = gfRuleOf(cfg);
    if (rule === 'advantage') {
      var g = parseInt(cfg.gfHandicap, 10);
      return { reset: 0, hs: 1, h: (g === 1 || g === 2 || g === 3) ? g : 1, fresh: 0 };
    }
    if (rule === 'single') return { reset: 0, hs: 1, h: 0, fresh: 0 };
    return { reset: 1, hs: 1, h: 0, fresh: 0 }; // 'reset'（含 grandReset/gfMode 旧字段回退）
  }
  function lfAxes(cfg) {
    cfg = cfg || {};
    var r = axReset(cfg.lfReset);
    if (r >= 0) {
      var lh = axHcap(cfg.lfHandicap);
      return { reset: r, hs: axHs(cfg.lfHandicapSeries), h: lh >= 0 ? lh : 0, fresh: 1 };
    }
    var rule = lfRuleOf(cfg);
    if (rule === 'advantage') {
      var l = parseInt(cfg.lfHandicap, 10);
      return { reset: 0, hs: 1, h: (l === 1 || l === 2 || l === 3) ? l : 1, fresh: 0 };
    }
    if (rule === 'single') return { reset: 0, hs: 1, h: 0, fresh: 0 };
    return { reset: 1, hs: 1, h: 0, fresh: 0 }; // 'life'（缺省默认）
  }
  function qfAxes(cfg, n) {
    cfg = cfg || {};
    var r = axReset(cfg['qf' + n + 'Reset']);
    if (r >= 0) {
      var qh = axHcap(cfg['qf' + n + 'Handicap']);
      return { reset: r, hs: axHs(cfg['qf' + n + 'HandicapSeries']), h: qh >= 0 ? qh : 0, fresh: 1 };
    }
    var rule = qfRuleOf(cfg, n);
    if (rule === 'advantage') return { reset: 0, hs: 1, h: qfHandicapOf(cfg, n), fresh: 0 };
    if (rule === 'life') return { reset: 1, hs: 1, h: 0, fresh: 0 };
    return { reset: 0, hs: 1, h: 0, fresh: 0 }; // 'none'（缺省）
  }

  /* ---------------- 双败淘汰 ----------------
   * 胜者组 k 轮；败者组 2(k-1) 轮（奇数轮=败者互打，偶数轮=接败者组掉落） */
  function genDouble(tids, cfg) {
    cfg = cfg || {};
    var pin = playinPlan(tids, cfg);
    var si = pin ? playinCache(tids, pin, cfg) : elimStartInfo(tids, cfg);
    var n = si.wb.length, size = si.size, order = seedOrder(size);
    var matches = [];
    var wi = _wavePlan ? _wavePlan.wi : null;
    var wbRounds, lbRounds;
    if (wi) {
      // 波次式签位（配置了「轮空来源」）：WB 波次构建 + 文字规则版 LB
      wbRounds = buildWaveWB(tids, wi, matches);
      lbRounds = buildWaveLB(wi, wbRounds, 'lb', matches, lbSplitOn(cfg));
    } else {
      if (pin) {
        /* 赛前入围赛（双败）：T 签表 WB + 标准 LB；负者0场直接淘汰（不进败者组）；
         * WB 整体后移 P 轮（入围占 0..P-1）；忽略手动轮空/种子分池/波次/直入败者组 */
        var piD = buildPlayin(tids, pin);
        wbRounds = buildElimRounds(playinSlots(tids, pin, piD.bySeed), 'wb', matches);
        for (var wd = 0; wd < matches.length; wd++) matches[wd].round += piD.rounds;
        matches = piD.ms.concat(matches);
      } else {
        var slots = (cfg.slots && !si.lbStart)
          ? cfg.slots.slice()
          : seedPoolSlots(order.map(function (s) { return s <= n ? si.wb[s - 1] : null; }), si.wb, cfg);
        wbRounds = buildElimRounds(slots.map(function (t) { return side(t); }), 'wb', matches);
      }
      lbRounds = buildLB(size, wbRounds, 'lb', matches, si.lb, lbSplitOn(cfg));
    }
    var wbFinal = wbRounds[wbRounds.length - 1][0];
    var lbFinal = lbRounds.length ? lbRounds[lbRounds.length - 1][0] : null;

    var gf1 = mkMatch({
      round: 0, stage: 'gf',
      s1: side(null, wbFinal.id, 'w'),
      s2: side(null, (lbFinal || wbFinal).id, lbFinal ? 'w' : 'l')
    });
    matches.push(gf1);
    var gfA = gfAxes(cfg); // 双轴（2026-12-16）：reset 轴 + 让分轴独立叠加，旧键回退逐字节不变
    if (gfA.h >= 1) gf1.handicap = gfA.h; // 让分落第 1 侧（擂主 = 胜者组冠军），既有 m.handicap 录分通路
    if (gfA.reset) {
      var gf2m = mkMatch({
        round: 1, stage: 'gf2',
        s1: side(null, gf1.id, 'l'), s2: side(null, gf1.id, 'w'),
        cond: { mustWinSide: 2 } // 败者组冠军赢下首场才加赛
      });
      // 加赛场也让分（gfHandicapSeries 缺省=开）：gf2 的 s1 = gf1 负方 = 擂主（胜者组冠军），同让分起步
      if (gfA.h >= 1 && gfA.hs) gf2m.handicap = gfA.h;
      matches.push(gf2m);
    }
    resolve(matches, null);
    appendExact('double', tids, cfg, matches);
    return { matches: matches, size: size, wbRounds: wbRounds.length, lbRounds: lbRounds.length };
  }

  /* 分级挑战赛的轮空席位口径（纯查询，不改生成结构）：挑战链自底向上，首轮只有最底两名
   * 交手，其余种子都在后续轮次等待 = 轮空（n>=2 非分半：前 n-2 支）。
   * 开启分半区：两个半区各自从底部打起 → 每个半区除最底两名外都是轮空；半区参赛不足 2 支的
   * 退化档按实际首轮作战者取补集（n=2 分半 → 两队直接进决赛，双方都作战、无轮空；n=3 → 单队
   * 半区的那支队轮空）。双败开关只影响败者组/总决赛，不影响胜者组挑战链首轮 → 同一口径。 */
  function ladderByeTids(tids, cfg) {
    cfg = cfg || {};
    tids = tids || [];
    var n = tids.length;
    if (n < 2) return [];
    var split = cfg.splitHalves === 1 || cfg.splitHalves === '1' || cfg.splitHalves === true;
    if (!split) return tids.slice(0, Math.max(0, n - 2));
    var halves = ladderSplitHalves(n);
    var maxLen = Math.max(halves.h1.length, halves.h2.length);
    var fight = {}, any = false;
    [halves.h1, halves.h2].forEach(function (segs) {
      if (segs.length < 2) return;
      if (maxLen - segs.length > 0) return; // 短半区整体上移对齐顶种子：首轮不作战（全员轮空）
      any = true;
      fight[tids[segs[segs.length - 2]]] = 1;
      fight[tids[segs[segs.length - 1]]] = 1;
    });
    if (!any) return []; // n=2：两半各 1 队 → 直接进决赛，双方都要作战
    return tids.filter(function (tid) { return !fight[tid]; });
  }

  /* ---------------- 分级挑战赛（种子自下而上逐级挑战） ----------------
   * 单败：比赛1 = 第n-1名 vs 第n名，其胜者挑战第n-2名……直到挑战第1名；
   *   n-1 场、每轮 1 场（round 0..n-2，stage='wb'），冠军 = 链顶胜者。
   * 双败（cfg.ladderDouble=1）：胜者组同上（比赛1..比赛n-1）；败者组级联 ——
   *   LB1 = 比赛1败者 vs 比赛2败者，其胜者依次接后续每场败者（LB1..LBn-2）；
   *   总决赛规则消费 gfRuleOf（与 genDouble 同款三模式）：reset（默认）= 标准重赛式
   *   （胜者组冠军两条命 vs 败者组冠军一条命，gf1 败者组冠军赢下才打 gf2，
   *   cond.mustWinSide=2）；single = 只打一场无 gf2；advantage = 一场 + gfHandicap
   *   （默认1）让分起步。分组阶梯按组各自生效（stage.js 逐组带 cfg 调本函数）。
   * 轮次全局递增（WB → LB → GF）供轮次视图直接分组；全程确定性、无随机；
   * 挑战链上没有空位，忽略手动轮空签位（cfg.slots）。 */
  function genLadder(tids, cfg) {
    cfg = cfg || {};
    var n = tids.length;
    if (n < 2) throw new Error('分级挑战赛至少需要 2 支队伍');
    var dbl = cfg.ladderDouble === 1 || cfg.ladderDouble === '1' || cfg.ladderDouble === true;
    var split = cfg.splitHalves === 1 || cfg.splitHalves === '1' || cfg.splitHalves === true;
    if (split) return genLadderSplit(tids, cfg, dbl); // 分半区开关（默认关 → 原路径逐字节不变）
    var matches = [];
    var top = null; // 胜者链顶（上一场）
    for (var k = 0; k < n - 1; k++) {
      var m = mkMatch({
        round: k, stage: 'wb',
        s1: side(tids[n - 2 - k]),                              // 擂主（被挑战的种子）
        s2: k === 0 ? side(tids[n - 1]) : side(null, top.id, 'w') // 挑战者
      });
      matches.push(m); top = m;
    }
    if (!dbl) {
      resolve(matches, null);
      appendExact('ladder', tids, cfg, matches);
      return { matches: matches, size: n, wbRounds: n - 1, lbRounds: 0 };
    }
    var lbTop = null;
    var lbCount = n - 2; // n=2 → 无败者组（总决赛退化为重赛，与 genDouble 同）
    for (var j = 0; j < lbCount; j++) {
      var lm = mkMatch({
        round: n - 1 + j, stage: 'lb',
        s1: j === 0 ? side(null, matches[0].id, 'l') : side(null, lbTop.id, 'w'),
        s2: side(null, matches[j + 1].id, 'l')
      });
      matches.push(lm); lbTop = lm;
    }
    var gf1 = mkMatch({
      round: 2 * n - 3, stage: 'gf',
      s1: side(null, top.id, 'w'),
      s2: side(null, (lbTop || top).id, lbTop ? 'w' : 'l')
    });
    matches.push(gf1);
    var gfA = gfAxes(cfg); // 双轴同 genDouble（reset=默认逐字节不变、让分独立叠加）
    if (gfA.h >= 1) gf1.handicap = gfA.h;
    if (gfA.reset) {
      var gf2m = mkMatch({
        round: 2 * n - 2, stage: 'gf2',
        s1: side(null, gf1.id, 'l'), s2: side(null, gf1.id, 'w'),
        cond: { mustWinSide: 2 } // 败者组冠军（gf1 第2侧）赢下首场才加赛
      });
      if (gfA.h >= 1 && gfA.hs) gf2m.handicap = gfA.h; // 加赛场也让分（缺省开）：s1 = 擂主
      matches.push(gf2m);
    }
    resolve(matches, null);
    appendExact('ladder', tids, cfg, matches);
    return { matches: matches, size: n, wbRounds: n - 1, lbRounds: lbCount };
  }

  /* ---------------- 分级挑战赛 · 分半区（cfg.splitHalves=1，用户定稿 2026-12-15；顶种子对齐 2026-12-30） ----------------
   * 半区分法：种子 1..N 逐个交替 —— 奇数号 → 半区1（顶=1号）、偶数号 → 半区2（顶=2号）；
   *   偶数 N：末两号对调（N → 半区1、N-1 → 半区2）；奇数 N：末号 N 归半区2（多出一场在 2 号半区）。
   *   三原例验证：6队 = {1,3,6}/{2,4,5}、7队 = {1,3,5}/{2,4,6,7}、8队 = {1,3,5,8}/{2,4,6,7}。
   * 半区内 = 现有阶梯口径（种子降序：底两先打 → 逐级向上 → 挑战半区顶）；
   *   短半区链整体上移（offset = 长半区链长 − 本半区链长），保证 1/2 号顶种子同轮平行、
   *   半区顶胜者决战 = WB 末轮（stage 'wb'）；偶数 N offset=0 与旧版逐字节一致。
   * 双败同开（ladderDouble）：WB = 两链 + 半区决战；LB 也分两半区，WB 掉落按轮次升序逐轮换半区
   *   （level 偶数 = 第1/3/…轮掉的换半区、level 奇数原地），每半区每级至多 1 场级联
   *   （首两支互打、其后链顶×新支）；WB 决赛败者不入半区 —— 无掉落后合并：
   *   LB 半决赛 = 两半区头（合并半区）、LB 决赛 = 半决赛胜者 × WB 决赛败者
   *   （与原结构「WB 决赛败者进最后一场 LB」同语义）。场次恒：WB n-1、LB n-2。
   * 轮次：WB level0..lvlF；LB 自 lvlF+1 起同级同轮、合并段顺延；GF 其后（全局递增）。
   * n=2/3 时退化结构与非分半区路径同构（逐场同轮同侧）。 */
  function ladderSplitHalves(n) {
    var h1 = [], h2 = [];
    for (var i = 0; i < n; i++) {
      var toH1 = (i % 2 === 0);                          // 种子 i+1 奇数 → 半区1
      if (n % 2 === 0 && n >= 4 && i >= n - 2) toH1 = !toH1; // 偶数 N：末两号对调
      if (n % 2 === 1 && i === n - 1) toH1 = false;      // 奇数 N：末号归半区2（多一场在2号半区）
      (toH1 ? h1 : h2).push(i);
    }
    return { h1: h1, h2: h2 };
  }

  /* 半区阶梯链：segs = 该半区种子下标（升序 = 强度降序，末位 = 链底）。
   * match k（自底向上）落 round = k + offset；offset = 长半区链长 − 本半区链长，
   * 使两半区顶种子（1/2 号）的「半区顶之战」恒落在同一轮 lvlF−1、平行晋级决赛。
   * 返回 { side: 半区顶 side（链顶胜者 / 半区唯一队直参）, ms: 本链全部场次（按级序） } */
  function ladderChainSegs(tids, segs, matches, offset) {
    if (segs.length <= 1) {
      return { side: segs.length ? side(tids[segs[0]]) : side(null), ms: [] };
    }
    var top = null, ms = [];
    var off = offset || 0;
    for (var k = 0; k < segs.length - 1; k++) {
      var m = mkMatch({
        round: off + k, stage: 'wb',
        s1: side(tids[segs[segs.length - 2 - k]]),                    // 擂主（被挑战的种子）
        s2: k === 0 ? side(tids[segs[segs.length - 1]]) : side(null, top.id, 'w')
      });
      matches.push(m); ms.push(m); top = m;
    }
    return { side: side(null, top.id, 'w'), ms: ms };
  }

  function genLadderSplit(tids, cfg, dbl) {
    var n = tids.length;
    var halves = ladderSplitHalves(n);
    var matches = [];
    var maxLen = Math.max(halves.h1.length, halves.h2.length);
    var lvlF = maxLen - 1; // 半区决战级别（两链均完）；两半区顶之战同落 lvlF−1
    var c1 = ladderChainSegs(tids, halves.h1, matches, maxLen - halves.h1.length);
    var c2 = ladderChainSegs(tids, halves.h2, matches, maxLen - halves.h2.length);
    var wbFinal = mkMatch({ round: lvlF, stage: 'wb', s1: c1.side, s2: c2.side });
    matches.push(wbFinal);

    if (!dbl) {
      resolve(matches, null);
      appendExact('ladder', tids, cfg, matches);
      return { matches: matches, size: n, wbRounds: lvlF + 1, lbRounds: 0 };
    }

    /* ---- 双败：LB 两半区逐级收掉落（交替换半区）→ 合并（半决赛 + 决赛） ---- */
    var lbH = [{ pend: null, top: null }, { pend: null, top: null }];
    var lbRound = lvlF + 1, lbCount = 0;
    function lbDrop(hi, sd, round) {
      var h = lbH[hi];
      if (!h.top && !h.pend) { h.pend = sd; return false; } // 首支：入池等伴
      var m = mkMatch({ round: round, stage: 'lb', s1: h.top || h.pend, s2: sd });
      h.top = side(null, m.id, 'w'); h.pend = null;
      matches.push(m); lbCount++; return true;
    }
    /* 按真实 WB 轮次升序收掉落：奇数队短半区上移后同级不再同轮，偶数 N 两半区 offset=0 → 顺序逐字节不变 */
    var drops = [];
    [{ hi: 0, ms: c1.ms }, { hi: 1, ms: c2.ms }].forEach(function (h) {
      h.ms.forEach(function (m, k) { drops.push({ round: m.round, hi: h.hi, k: k, m: m }); });
    });
    var byRound = {};
    drops.forEach(function (d) { (byRound[d.round] = byRound[d.round] || []).push(d); });
    Object.keys(byRound).map(Number).sort(function (a, b) { return a - b; }).forEach(function (rnd) {
      var made = false;
      byRound[rnd].forEach(function (d) {
        var swap = (d.k % 2 === 0); // level 偶数 = 第1/3/…轮掉的换半区；level 奇数原地
        if (lbDrop(swap ? (1 - d.hi) : d.hi, side(null, d.m.id, 'l'), lbRound)) made = true;
      });
      if (made) lbRound++;
    });
    // 合并半区：两半区头 + WB 决赛败者（最后一次掉落 → 直入合并阶段）
    var pool = [];
    if (lbH[0].top || lbH[0].pend) pool.push(lbH[0].top || lbH[0].pend);
    if (lbH[1].top || lbH[1].pend) pool.push(lbH[1].top || lbH[1].pend);
    pool.push(side(null, wbFinal.id, 'l'));
    var lbChamp;
    if (pool.length >= 3) {
      var semi = mkMatch({ round: lbRound, stage: 'lb', s1: pool[0], s2: pool[1] });
      matches.push(semi); lbCount++;
      var fin = mkMatch({ round: lbRound + 1, stage: 'lb', s1: side(null, semi.id, 'w'), s2: pool[2] });
      matches.push(fin); lbCount++;
      lbChamp = side(null, fin.id, 'w'); lbRound += 2;
    } else if (pool.length === 2) {
      var fin2 = mkMatch({ round: lbRound, stage: 'lb', s1: pool[0], s2: pool[1] });
      matches.push(fin2); lbCount++;
      lbChamp = side(null, fin2.id, 'w'); lbRound += 1;
    } else {
      lbChamp = pool[0]; // n=2：WB 决赛败者即 LB 冠军（无 LB 场，与原路径同）
    }

    var gf1 = mkMatch({ round: lbRound, stage: 'gf', s1: side(null, wbFinal.id, 'w'), s2: lbChamp });
    matches.push(gf1);
    var gfA = gfAxes(cfg); // 双轴同 genDouble（分半区阶梯）
    if (gfA.h >= 1) gf1.handicap = gfA.h;
    if (gfA.reset) {
      var gf2m = mkMatch({
        round: lbRound + 1, stage: 'gf2',
        s1: side(null, gf1.id, 'l'), s2: side(null, gf1.id, 'w'),
        cond: { mustWinSide: 2 }
      });
      if (gfA.h >= 1 && gfA.hs) gf2m.handicap = gfA.h; // 加赛场也让分（缺省开）
      matches.push(gf2m);
    }
    var lbRoundsSeen = {};
    for (var li = 0; li < matches.length; li++) if (matches[li].stage === 'lb') lbRoundsSeen[matches[li].round] = 1;
    resolve(matches, null);
    appendExact('ladder', tids, cfg, matches);
    return {
      matches: matches, size: n, wbRounds: lvlF + 1,
      lbRounds: Object.keys(lbRoundsSeen).length, lbMatches: lbCount
    };
  }

  /* ---------------- 擂台赛（king，Beta V1.1.5.17） ----------------
   * 种子队列：1 号坐擂，2..N 按种子依次挑战；败者累计败场，达 kingLossLimit（>0）直接淘汰，
   * 否则排到挑战队列队尾；胜者坐擂/连任。禁平局（与淘汰赛同口径）。
   * 7 个夺冠条件可任意勾选，同时达成时按 cfg.kingOrder 自定义顺序取第一条为夺冠原因：
   *   wins（总胜 N）/ streak（连胜 N）/ beatAll（击败全部其他队伍）/ distinct（击败 N 支不同队伍）
   *   / defend（连续守擂 N 场）/ lead（领先第二名 N 胜）/ mapPts（累计盘分 N）
   * 渐进生成：每次只补一场（round = 已完赛场数），Stage.submit / clearResult 回放前缀重生成。
   * 名次：冠军第 1，其余按 胜场 → 大分 → 小分 → 种子 降序。 */
  var KING_CONDS = ['wins', 'streak', 'beatAll', 'distinct', 'defend', 'lead', 'mapPts'];
  var KING_COND_LABELS = {
    wins: '胜', streak: '连胜', beatAll: '击败全部', distinct: '击败不同队',
    defend: '守擂', lead: '领先', mapPts: '盘分'
  };
  function kingOrder(cfg) {
    var ord = (cfg && Array.isArray(cfg.kingOrder)) ? cfg.kingOrder : KING_CONDS;
    var out = [];
    ord.forEach(function (k) { if (KING_CONDS.indexOf(k) >= 0 && out.indexOf(k) < 0) out.push(k); });
    KING_CONDS.forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
    return out;
  }
  function kingConds(cfg) {
    var on = (cfg && Array.isArray(cfg.kingConds)) ? cfg.kingConds : ['streak', 'wins'];
    return on.filter(function (k) { return KING_CONDS.indexOf(k) >= 0; });
  }
  function kingExactOn(cfg) {
    return cfg && (cfg.kingExact === 1 || cfg.kingExact === '1' || cfg.kingExact === true);
  }
  function kingLBOn(cfg) {
    return cfg && (cfg.kingLB === 1 || cfg.kingLB === '1' || cfg.kingLB === true);
  }
  function kingTarget(cfg, n) {
    var e = parseInt(cfg && cfg.kingExactTo, 10);
    return kingExactOn(cfg) ? (e > 0 ? Math.min(e, n) : n) : 1;
  }
  function kingMapScore(m, tid) {
    var rs = roundScores(m); // 优先每盘明细求和，无明细退回大分
    return tid === m.s1.tid ? rs[0] : rs[1];
  }
  function kingThresholds(cfg) {
    var num = function (key, dflt) { var v = parseInt(cfg[key], 10); return isNaN(v) ? dflt : v; };
    return {
      wins: Math.max(1, num('kingWin', 5)), streak: Math.max(1, num('kingStreak', 3)),
      distinct: num('kingDistinct', 0), defend: num('kingDefend', 0),
      lead: num('kingLead', 0), mapPts: num('kingMapPts', 0)
    };
  }
  function kingCheck(tid, stats, tids, cfg) {
    var w = stats[tid], on = kingConds(cfg), ord = kingOrder(cfg), th = kingThresholds(cfg);
    var otherMax = 0;
    tids.forEach(function (x) { if (x !== tid && stats[x] && stats[x].wins > otherMax) otherMax = stats[x].wins; });
    for (var i = 0; i < ord.length; i++) {
      var k = ord[i];
      if (on.indexOf(k) < 0) continue;
      if (k === 'wins' && w.wins >= th.wins) return 'wins';
      if (k === 'streak' && w.streak >= th.streak) return 'streak';
      if (k === 'beatAll' && w.beatenCnt >= tids.length - 1) return 'beatAll';
      if (k === 'distinct' && th.distinct > 0 && w.beatenCnt >= th.distinct) return 'distinct';
      if (k === 'defend' && th.defend > 0 && w.defend >= th.defend) return 'defend';
      if (k === 'lead' && th.lead > 0 && w.wins - otherMax >= th.lead) return 'lead';
      if (k === 'mapPts' && th.mapPts > 0 && w.mapPts >= th.mapPts) return 'mapPts';
    }
    return null;
  }
  /* 距各已启用夺冠条件的剩余量（UI 实时进度条用） */
  function kingNeed(tid, stats, tids, cfg) {
    var w = stats[tid], on = kingConds(cfg), ord = kingOrder(cfg), th = kingThresholds(cfg);
    var otherMax = 0;
    tids.forEach(function (x) { if (x !== tid && stats[x] && stats[x].wins > otherMax) otherMax = stats[x].wins; });
    var out = [];
    ord.forEach(function (k) {
      if (on.indexOf(k) < 0) return;
      var left = 0, got = 0, tot = 0;
      if (k === 'wins') { tot = th.wins; got = w.wins; }
      else if (k === 'streak') { tot = th.streak; got = w.streak; }
      else if (k === 'beatAll') { tot = tids.length - 1; got = w.beatenCnt; }
      else if (k === 'distinct') { tot = th.distinct; got = w.beatenCnt; }
      else if (k === 'defend') { tot = th.defend; got = w.defend; }
      else if (k === 'lead') { tot = th.lead; got = w.wins - otherMax; }
      else if (k === 'mapPts') { tot = th.mapPts; got = w.mapPts; }
      left = Math.max(0, tot - got);
      out.push({ k: k, label: KING_COND_LABELS[k], left: left, got: Math.min(got, tot), tot: tot });
    });
    return out;
  }
  function kingCmp(x, y, stats, seedIdx) {
    var A = stats[x], B = stats[y];
    if (B.wins !== A.wins) return B.wins - A.wins;
    if (B.bigPts !== A.bigPts) return B.bigPts - A.bigPts;
    if (B.smallPts !== A.smallPts) return B.smallPts - A.smallPts;
    return (seedIdx[x] || 0) - (seedIdx[y] || 0);
  }
  function kingStateClassic(tids, cfg, matches) {
    cfg = cfg || {};
    var n = tids.length, stats = {}, seedIdx = {};
    tids.forEach(function (tid, i) {
      seedIdx[tid] = i;
      stats[tid] = { wins: 0, losses: 0, streak: 0, defend: 0, mapPts: 0, bigPts: 0, smallPts: 0, beaten: {}, beatenCnt: 0, alive: true };
    });
    var defender = tids[0], queue = tids.slice(1), ranked = [], reason = null;
    var lossLimit = parseInt(cfg.kingLossLimit, 10) || 0;
    var exact = kingExactOn(cfg), target = kingTarget(cfg, n), elimSeq = 0;
    function rankedOf(tid) { return ranked.some(function (r) { return r.tid === tid; }); }
    function cands() { return tids.filter(function (tid) { return stats[tid].alive && !rankedOf(tid); }); }
    function lockNext(force) {
      var cs = cands().sort(function (x, y) { return kingCmp(x, y, stats, seedIdx); });
      for (var ci = 0; ci < cs.length; ci++) {
        var rsn = force ? 'lastAlive' : kingCheck(cs[ci], stats, tids, cfg);
        if (rsn) { ranked.push({ tid: cs[ci], reason: rsn }); return true; }
      }
      return false;
    }
    function orderAll() {
      // 已锁定名次恒在前且完全固定；未淘汰按战绩；已淘汰锁定末尾，越晚淘汰越靠前
      var alive = tids.filter(function (tid) { return !rankedOf(tid) && stats[tid].alive; })
        .sort(function (x, y) { return kingCmp(x, y, stats, seedIdx); });
      var dead = tids.filter(function (tid) { return !rankedOf(tid) && !stats[tid].alive; })
        .sort(function (x, y) {
          if ((stats[y].elimSeq || 0) !== (stats[x].elimSeq || 0)) return (stats[y].elimSeq || 0) - (stats[x].elimSeq || 0);
          return kingCmp(x, y, stats, seedIdx);
        });
      return ranked.map(function (r) { return r.tid; }).concat(alive, dead);
    }
    function refreshThrone() {
      var cs = cands().sort(function (x, y) { return kingCmp(x, y, stats, seedIdx); });
      if (!cs.length) return false;
      defender = cs[0];
      queue = cs.slice(1).sort(function (x, y) { return (seedIdx[x] || 0) - (seedIdx[y] || 0); });
      return true;
    }
    for (var i = 0; i < matches.length; i++) {
      var m = matches[i];
      if (m.status !== 'done') break;
      var a = m.s1.tid, b = m.s2.tid;
      if (a == null || b == null || !stats[a] || !stats[b]) break;
      queue.shift(); // 消费队首挑战者（与 genKing 生成端同源）
      var w = winnerOf(m), l = (w === a ? b : a);
      if (!w || !stats[w] || !stats[l]) break;
      var W = stats[w], L = stats[l];
      W.wins++; W.streak++; W.beaten[l] = 1; W.beatenCnt = Object.keys(W.beaten).length;
      var mrs = roundScores(m);
      W.mapPts += kingMapScore(m, w);
      W.bigPts += (w === a ? m.sa : m.sb) || 0;
      W.smallPts += (w === a ? mrs[0] : mrs[1]);
      L.bigPts += (l === a ? m.sa : m.sb) || 0;
      L.smallPts += (l === a ? mrs[0] : mrs[1]);
      L.losses++; L.streak = 0; L.defend = 0;
      W.defend = (w === defender) ? (W.defend + 1) : 1;
      if (lossLimit > 0 && L.losses >= lossLimit) {
        L.alive = false; L.elimSeq = ++elimSeq; L.elimAt = i; // 记录淘汰先后：越早淘汰名次越靠后
      } else queue.push(l); // 败者回队尾（含失去擂主的旧擂主），达败场上限则淘汰
      defender = w;
      queue = queue.filter(function (tid) { return stats[tid].alive && tid !== defender && !rankedOf(tid); });
      if (exact) {
        var guard = 0;
        while (ranked.length < target && guard++ < n + 1 && lockNext(false)) {
          if (ranked.length < target && !refreshThrone()) break;
        }
        if (ranked.length < target && cands().length <= 1) lockNext(true); // 仅剩末席 → 直接锁定
        if (ranked.length >= target || !refreshThrone()) break;
      } else {
        reason = kingCheck(w, stats, tids, cfg);
        if (reason) { ranked.push({ tid: w, reason: reason }); break; }
        if (!queue.length) {
          var alive = tids.filter(function (tid) { return stats[tid].alive && tid !== defender; });
          if (!alive.length) { ranked.push({ tid: defender, reason: 'lastAlive' }); reason = 'lastAlive'; break; }
          queue = alive;
        }
      }
    }
    var champion = ranked.length ? ranked[0].tid : null;
    return {
      stats: stats, seedIdx: seedIdx, defender: defender, queue: queue,
      champion: champion, reason: ranked.length ? ranked[0].reason : reason,
      ranked: ranked, order: orderAll(), target: target,
      done: ranked.length >= target || !refreshThrone()
    };
  }
  /* 擂台赛·败者组复活（kingLB=1）：WB 坐擂 → 首败进 LB → LB 冠军单场挑战 GF。
     纯函数回放：遇首个非 done 即 break，末尾 deriveNext() 给出唯一 next 场次。 */
  function kingStateLB(tids, cfg, matches) {
    cfg = cfg || {};
    var n = tids.length, stats = {}, seedIdx = {};
    tids.forEach(function (tid, i) {
      seedIdx[tid] = i;
      stats[tid] = { wins: 0, losses: 0, streak: 0, defend: 0, mapPts: 0, bigPts: 0, smallPts: 0, beaten: {}, beatenCnt: 0, alive: true };
    });
    var defender = tids[0] || null, wbQueue = tids.slice(1);
    var lbQueue = [], lbHolder = null, lbChamp = null;
    var ranked = [], reason = null, elimSeq = 0;
    var lossLimit = parseInt(cfg.kingLossLimit, 10) || 0;
    var elimLimit = lossLimit > 0 ? lossLimit : 2;
    var seedMode = cfg.kingLBMode === 'seed';
    var exact = kingExactOn(cfg), target = kingTarget(cfg, n);
    function rankedOf(tid) { return ranked.some(function (r) { return r.tid === tid; }); }
    function cands() { return tids.filter(function (tid) { return stats[tid].alive && !rankedOf(tid); }); }
    function orderAll() {
      // 已锁定名次恒在前且完全固定；未淘汰按战绩；已淘汰锁定末尾，越晚淘汰越靠前
      var alive = tids.filter(function (tid) { return !rankedOf(tid) && stats[tid].alive; })
        .sort(function (x, y) { return kingCmp(x, y, stats, seedIdx); });
      var dead = tids.filter(function (tid) { return !rankedOf(tid) && !stats[tid].alive; })
        .sort(function (x, y) {
          if ((stats[y].elimSeq || 0) !== (stats[x].elimSeq || 0)) return (stats[y].elimSeq || 0) - (stats[x].elimSeq || 0);
          return kingCmp(x, y, stats, seedIdx);
        });
      return ranked.map(function (r) { return r.tid; }).concat(alive, dead);
    }
    function checkElim(tid, idx) {
      var s = stats[tid];
      if (s.losses >= elimLimit) {
        s.alive = false; s.elimSeq = ++elimSeq; s.elimAt = idx;
        return true;
      }
      return false;
    }
    function lockNext(force) {
      var cs = cands().sort(function (x, y) { return kingCmp(x, y, stats, seedIdx); });
      for (var ci = 0; ci < cs.length; ci++) {
        var rsn = force ? 'lastAlive' : kingCheck(cs[ci], stats, tids, cfg);
        if (rsn) { ranked.push({ tid: cs[ci], reason: rsn }); return true; }
      }
      return false;
    }
    function refreshThroneLB() {
      var cs = cands().sort(function (x, y) { return kingCmp(x, y, stats, seedIdx); });
      if (!cs.length) return false;
      defender = cs[0];
      wbQueue = cs.slice(1).sort(function (x, y) { return (seedIdx[x] || 0) - (seedIdx[y] || 0); });
      lbHolder = null; lbQueue = []; lbChamp = null;
      return true;
    }
    function fillElim() {
      while (ranked.length < target) {
        var rest = tids.filter(function (tid) { return !rankedOf(tid) && !stats[tid].alive; })
          .sort(function (x, y) {
            if ((stats[y].elimSeq || 0) !== (stats[x].elimSeq || 0)) return (stats[y].elimSeq || 0) - (stats[x].elimSeq || 0);
            return kingCmp(x, y, stats, seedIdx);
          });
        if (!rest.length) break;
        ranked.push({ tid: rest[0], reason: 'lastAlive' });
      }
    }
    function lockExact() {
      var guard = 0;
      while (ranked.length < target && guard++ < n + 2 && lockNext(false)) {
        if (ranked.length < target && !refreshThroneLB()) break;
      }
      if (ranked.length < target && cands().length <= 1) lockNext(true);
    }
    function maybeLastAlive() {
      var cs = cands();
      if (cs.length === 1) { ranked.push({ tid: cs[0], reason: 'lastAlive' }); reason = 'lastAlive'; return true; }
      return false;
    }
    function enterLB() {
      if (lbHolder != null || !lbQueue.length) return;
      if (seedMode) lbQueue.sort(function (x, y) { return (seedIdx[x] || 0) - (seedIdx[y] || 0); });
      lbHolder = lbQueue.shift();
    }
    function phase() {
      if (exact && ranked.length >= target) return 'done';
      if (defender != null && wbQueue.length) return 'wb';
      enterLB();
      if (lbChamp == null && lbHolder != null && lbQueue.length) return 'lb';
      if (lbChamp == null && lbHolder != null) lbChamp = lbHolder;
      if (lbChamp != null && defender != null && defender !== lbChamp &&
          stats[defender].alive && !rankedOf(defender)) return 'gf';
      return 'done';
    }
    function nextOf(ph) {
      if (ph === 'wb') return defender != null && wbQueue.length ? { stage: 'wb', s1: defender, s2: wbQueue[0] } : null;
      if (ph === 'lb') return lbHolder != null && lbQueue.length ? { stage: 'lb', s1: lbHolder, s2: lbQueue[0] } : null;
      if (ph === 'gf') return defender != null && lbChamp != null ? { stage: 'gf', s1: defender, s2: lbChamp } : null;
      return null;
    }
    function applyStats(m, a, w, l) {
      var W = stats[w], L = stats[l];
      W.wins++; W.streak++; W.beaten[l] = 1; W.beatenCnt = Object.keys(W.beaten).length;
      var mrs = roundScores(m);
      W.mapPts += kingMapScore(m, w);
      W.bigPts += (w === a ? m.sa : m.sb) || 0;
      W.smallPts += (w === a ? mrs[0] : mrs[1]);
      L.bigPts += (l === a ? m.sa : m.sb) || 0;
      L.smallPts += (l === a ? mrs[0] : mrs[1]);
      L.losses++; L.streak = 0; L.defend = 0;
    }
    for (var i = 0; i < (matches || []).length; i++) {
      var m = matches[i];
      if (m.status !== 'done') break;
      var a = m.s1.tid, b = m.s2.tid;
      if (a == null || b == null || !stats[a] || !stats[b]) break;
      var ph = phase(), exp = nextOf(ph);
      if (!exp || exp.s1 !== a || exp.s2 !== b) break;
      var w = winnerOf(m), l = (w === a ? b : a);
      if (!w || !stats[w] || !stats[l]) break;
      applyStats(m, a, w, l);
      if (ph === 'wb') {
        wbQueue.shift();
        stats[w].defend = (w === defender) ? (stats[w].defend + 1) : 1;
        if (!checkElim(l, i)) lbQueue.push(l); // 首败掉入败者组；达上限则淘汰
        defender = w;
        if (exact) {
          lockExact();
        } else {
          var rsn = kingCheck(w, stats, tids, cfg);
          if (rsn) { ranked.push({ tid: w, reason: rsn }); reason = rsn; break; }
          if (maybeLastAlive()) break;
        }
      } else if (ph === 'lb') {
        lbQueue.shift(); // 消费队首挑战者
        if (!checkElim(l, i)) lbQueue.push(l);
        lbHolder = w; // 胜者留任守擂者，defend 不增；LB 不做 kingCheck
        if (!lbQueue.length) lbChamp = lbHolder;
        if (exact && ranked.length < target && cands().length <= 1) lockExact();
      } else if (ph === 'gf') {
        var gfc = lbChamp;
        lbChamp = null;
        var rsn2;
        if (w === defender) {
          stats[w].defend++; // 卫冕
          checkElim(l, i);
          rsn2 = kingCheck(w, stats, tids, cfg) || 'lastAlive';
        } else {
          defender = gfc; // LB 冠军新登顶，streak 仅输球归零后自然延续
          lbHolder = null;
          stats[w].defend = 1;
          rsn2 = kingCheck(w, stats, tids, cfg) || 'lbRevive';
        }
        ranked.push({ tid: w, reason: rsn2 }); reason = rsn2;
        if (exact) lockExact();
      }
    }
    var next = nextOf(phase());
    if (!next) {
      if (!ranked.length) maybeLastAlive();
      if (ranked.length < target && cands().length <= 1) lockNext(true);
      if (ranked.length < target) fillElim();
    }
    var groups = {};
    tids.forEach(function (tid) {
      if (!stats[tid].alive) groups[tid] = '已淘汰';
      else if (tid === lbChamp) groups[tid] = '败者组冠军';
      else if (tid === defender || wbQueue.indexOf(tid) >= 0) groups[tid] = '胜者组';
      else groups[tid] = '败者组';
    });
    var nd = defender != null ? kingNeed(defender, stats, tids, cfg) : [];
    var minLeft = nd.length ? Math.min.apply(null, nd.map(function (x) { return x.left; })) : 0;
    return {
      stats: stats, seedIdx: seedIdx, defender: defender, queue: wbQueue,
      lbHolder: lbHolder, lbQueue: lbQueue, lbChamp: lbChamp,
      ranked: ranked, order: orderAll(), target: target,
      done: ranked.length >= target || !next,
      champion: ranked.length ? ranked[0].tid : null,
      reason: ranked.length ? ranked[0].reason : reason,
      phase: next ? next.stage : 'done', next: next,
      elimSeq: elimSeq, groups: groups, need: nd, minLeft: minLeft
    };
  }
  function kingState(tids, cfg, matches) {
    return kingLBOn(cfg) ? kingStateLB(tids, cfg, matches) : kingStateClassic(tids, cfg, matches);
  }
  /* 渐进补下一场；返回当前状态（含 champion/ranked/order），供 Stage.start/submit/clearResult 调用 */
  function genKingLB(stage) {
    var tids = stage.teamIds || [], cfg = stage.config || {}, matches = stage.matches || [];
    var done = [];
    for (var i = 0; i < matches.length; i++) { if (matches[i].status === 'done') done.push(matches[i]); else break; }
    var state = kingStateLB(tids, cfg, done);
    if (state.done || matches.length > done.length) return state;
    var next = state.next;
    if (!next || done.length >= Math.max(300, tids.length * 30)) return state;
    matches.push(mkMatch({ round: done.length, stage: next.stage, s1: side(next.s1), s2: side(next.s2) }));
    resolve(matches, null);
    return state;
  }
  function genKing(stage) {
    var tids = stage.teamIds || [], cfg = stage.config || {};
    if (kingLBOn(cfg)) return genKingLB(stage);
    var matches = stage.matches || [];
    var done = [];
    for (var i = 0; i < matches.length; i++) { if (matches[i].status === 'done') done.push(matches[i]); else break; }
    var state = kingState(tids, cfg, done);
    if (state.done || matches.length > done.length) return state; // 已有待录场 → 不提前补下一场
    var q = (state.queue || []).filter(function (tid) {
      return state.stats[tid].alive && tid !== state.defender &&
        !state.ranked.some(function (r) { return r.tid === tid; });
    });
    if (!q.length) q = tids.filter(function (tid) {
      return state.stats[tid].alive && tid !== state.defender &&
        !state.ranked.some(function (r) { return r.tid === tid; });
    });
    if (q.length && done.length < Math.max(300, tids.length * 30)) {
      matches.push(mkMatch({ round: done.length, stage: 'wb', s1: side(state.defender), s2: side(q[0]) }));
      resolve(matches, null);
    }
    return state;
  }
  function kingPlacements(stage) {
    var tids = stage.teamIds || [], cfg = stage.config || {};
    var done = (stage.matches || []).filter(function (m) { return m.status === 'done'; });
    return kingState(tids, cfg, done).order;
  }
  /* UI 实时战绩/进度数据（只读） */
  function kingProgress(tids, cfg, matches) {
    var done = (matches || []).filter(function (m) { return m.status === 'done'; });
    var st = kingState(tids, cfg, done);
    var rows = st.order.map(function (tid, i) {
      var s = st.stats[tid], need = kingNeed(tid, st.stats, tids, cfg);
      var minLeft = need.length ? Math.min.apply(null, need.map(function (x) { return x.left; })) : 0;
      var locked = st.ranked.find(function (r) { return r.tid === tid; });
      return {
        tid: tid, rank: i + 1, wins: s.wins, losses: s.losses, streak: s.streak,
        defend: s.defend, bigPts: s.bigPts, smallPts: s.smallPts, mapPts: s.mapPts,
        beatenCnt: s.beatenCnt, alive: s.alive, elimSeq: s.elimSeq || 0, locked: locked ? locked.reason : null,
        need: need, minLeft: minLeft
      };
    });
    return Object.assign({}, st, { rows: rows });
  }

  /* 一败组结构说明（场次数与每场标签，供二败组自定义入组顺序的 UI 使用） */
  function lb1Layout(size, initCount) {
    var counts = lbPlanCounts(size, initCount || 0);
    var labels = [];
    counts.forEach(function (c, i) {
      var head = (i === counts.length - 1 && c === 1) ? '一败组决赛' : ('一败组第 ' + (i + 1) + ' 轮');
      for (var p = 0; p < c; p++) labels.push(head + ' · 第 ' + (p + 1) + ' 场');
    });
    return { counts: counts, total: labels.length, labels: labels };
  }

  /* 每盘明细 → 分值：有盘分明细则求和，否则退回大分（保持旧行为） */
  function roundScores(m) {
    if (m.maps && m.maps.length) {
      var a = 0, b = 0;
      m.maps.forEach(function (p) { a += p[0]; b += p[1]; });
      return [a, b];
    }
    return [m.sa || 0, m.sb || 0];
  }

  /* ---------------- 三败淘汰 ----------------
   * 结构（参考 UF Tournaments 讲义 & 冰壶三败制 A/B/C Event）：
   *   胜者组（0负）→ 一败组（1负，接胜者组负者，同双败败者组结构）
   *   → 二败组（2负，接一败组负者；标准单败签位，越晚到达种子越高、自动轮空）
   *   败者组决赛（默认两场制）：一败组冠军 vs 二败组冠军 —— 按剩余生命算目标胜场
   *     （1负方赢 1 场即晋级，2负方需赢 2 场，即“必要时打两场”）；
   *     cfg.lfRule 可改：'single' 一场定胜负、'advantage' 一场 + 一败组冠军让分起步
   *     （lfHandicap，默认1）—— lfRuleOf 三模式，'life' 缺省逐字节同旧。
   *   总决赛：胜者组冠军 vs 败者组决赛冠军 —— 目标胜场 = (3 - 对方当前负场)
   *     gfMode='single' 时改为单场定胜负。
   */
  function genTriple(tids, cfg) {
    cfg = cfg || {};
    if (tids.length < 4) throw new Error('三败淘汰至少需要 4 支队伍');
    var pin = playinPlan(tids, cfg);
    var si = pin ? playinCache(tids, pin, cfg) : elimStartInfo(tids, cfg);
    var n = si.wb.length, size = si.size, order = seedOrder(size);
    var matches = [];
    var wi = _wavePlan ? _wavePlan.wi : null;
    var wbRounds, lb1Rounds;
    if (wi) {
      // 波次式签位（配置了「轮空来源」）：一败组与双败共用文字规则版结构
      wbRounds = buildWaveWB(tids, wi, matches);
      lb1Rounds = buildWaveLB(wi, wbRounds, 'lb1', matches, lbSplitOn(cfg));
    } else {
      if (pin) {
        /* 赛前入围赛（三败）：T 签表 WB + 标准一败组；负者0场直接淘汰（不进败者组）；
         * WB 整体后移 P 轮（入围占 0..P-1）；忽略手动轮空/种子分池/波次/直入败者组 */
        var piT = buildPlayin(tids, pin);
        wbRounds = buildElimRounds(playinSlots(tids, pin, piT.bySeed), 'wb', matches);
        for (var wt = 0; wt < matches.length; wt++) matches[wt].round += piT.rounds;
        matches = piT.ms.concat(matches);
      } else {
        var slots = (cfg.slots && !si.lbStart)
          ? cfg.slots.slice()
          : seedPoolSlots(order.map(function (s) { return s <= n ? si.wb[s - 1] : null; }), si.wb, cfg);
        wbRounds = buildElimRounds(slots.map(function (t) { return side(t); }), 'wb', matches);
      }
      lb1Rounds = buildLB(size, wbRounds, 'lb1', matches, si.lb, lbSplitOn(cfg));
    }

    // 入围开启：结构档位按 T（签表口径），seedOrd = 签位1..T 的种子序（尾部签位由入围胜者按序占据）
    buildTripleTail(wbRounds, lb1Rounds, cfg, matches, pin ? pin.T : tids.length,
      pin ? tids.slice(0, pin.T) : tids);
    resolve(matches, null);
    appendExact('triple', tids, cfg, matches);
    return {
      matches: matches, size: size, size2: pow2(lb1Rounds.reduce(function (s, r) { return s + r.length; }, 0)),
      wbRounds: wbRounds.length, lb1Rounds: lb1Rounds.length
    };
  }

  /* 混合入口跨半区配对序（buildTripleTail 二败组入口 / buildQuadTail 三败组入口共用）：
   * 用户钦定换半区（2026-12-13 真机 Beta V1.0.23.212）—— 一败组第1轮掉下的队伍绝不与
   * 自己刚赢过的对手重逢：R1败者 × R2败者 上半×下半交叉。择优准绳（只改「第几位 R1 败者
   * 配哪位 R2 败者」，不改轮次/场数/级联/挑战位；未入伙伴块的余项保持原序相邻 = 口诀④）：
   *  ⓪ 零交手优先（用户死规矩 2026-12-15：实际重逢 > 交手链）——见 entryCrossOrder 包装层；
   *  ① 确定交手链最少 —— 对方场次含本方源场「胜者」侧 = 用户报的 EXO×EXT 同位重逢面；
   *  ② 仅当①有改善才改序，同分一律保旧序（轮空位移/直入/单组级联档逐字节回归）；
   *  ③ 改序时取跨半区最多（halfTop 口径：组内签位序前半在前）→ 掉落链最少
   *     （lbSplit 对调后 WB 掉落败者落位 = 跨半也碰过的罕见面）→ 位移最小；
   *  伙伴取连续块（前缀/后缀，或前缀为偶数的中段）→ 余项原序相邻；搜不到 → 原序兜底。 */
  function exoCtxOf(pa, ga, lb1R, wbR) {
    var ca = pa.length, cb = ga.length, mm = Math.min(ca, cb), i;
    if (mm < 1 || cb < 1 || !lb1R[0] || !lb1R[1]) return null;
    // 注：mm<2（单对）旧序无从交叉仍由 entryOrderCore 零改动兜底；零交手层对单对仍可择（cb>1 时有选择空间）
    var r0 = lb1R[0], r1 = lb1R[1];
    function idxIn(a, id) { for (var t = 0; t < a.length; t++) if (a[t].id === id) return t; return -1; }
    var pI = [], pJ = [];
    for (i = 0; i < mm; i++) pI.push(idxIn(r0, pa[i].fm));
    for (i = 0; i < cb; i++) pJ.push(idxIn(r1, ga[i].fm));
    var tA = Math.ceil(ca / 2), tB = Math.ceil(cb / 2);
    function aliveChain(k, g) { // 对方场含本方源场胜者侧（EXO×EXT 重逢面）
      if (pI[k] < 0) return false;
      var m = r1[pJ[g]]; if (!m) return false;
      var id = r0[pI[k]].id;
      return (m.s1.fm === id && m.s1.ft === 'w') || (m.s2.fm === id && m.s2.ft === 'w');
    }
    function dropChain(k, g) { // 对方场含本方 wb 链对应掉落败者侧（lbSplit 对调面）
      if (pI[k] < 0) return false;
      var w = wbR && wbR[1] && wbR[1][pI[k]], m = r1[pJ[g]];
      if (!w || !m) return false;
      return (m.s1.fm === w.id && m.s1.ft === 'l') || (m.s2.fm === w.id && m.s2.ft === 'l');
    }
    function sc(asn) {
      var al = 0, cr = 0, dr = 0, dp = 0;
      for (var k = 0; k < mm; k++) {
        if (aliveChain(k, asn[k])) al++;
        if ((k < tA) === (asn[k] < tB)) cr++; // 同半 = 跨半区违例
        if (dropChain(k, asn[k])) dr++;
        dp += Math.abs(asn[k] - k);
      }
      return [al, cr, dr, dp];
    }
    function lt(a, b) { for (var k = 0; k < 4; k++) if (a[k] !== b[k]) return a[k] < b[k]; return false; }
    return { ca: ca, cb: cb, mm: mm, tA: tA, tB: tB, r0: r0, r1: r1,
      aliveChain: aliveChain, dropChain: dropChain, sc: sc, lt: lt };
  }

  /* 旧序择优主体（原 entryCrossOrder 逐字节搬入，行为零变化）：伙伴连续块 + 贪心字典序 +
   * 交手链改善闸门（无改善 → 原序返回）。ctx = exoCtxOf 结果（已判非空）。 */
  function entryOrderCore(ctx, ga) {
    var mm = ctx.mm, cb = ctx.cb, i;
    if (mm < 2) return ga; // 单对无从交叉（4 队退化档等）→ 逐字节同旧
    function greedy(b) { // 块起点 b：逐槽取（交手链,同半,掉落链,位移）字典序最小的未用候选
      var used = {}, asn = [];
      for (var k = 0; k < mm; k++) {
        var bg = -1, bk = null;
        for (var t = 0; t < mm; t++) {
          var g = b + t;
          if (used[g]) continue;
          var key = [ctx.aliveChain(k, g) ? 1 : 0, (k < ctx.tA) === (g < ctx.tB) ? 1 : 0,
            ctx.dropChain(k, g) ? 1 : 0, Math.abs(g - k)];
          if (bg < 0 || ctx.lt(key, bk)) { bg = g; bk = key; }
        }
        if (bg < 0) return null;
        used[bg] = 1; asn.push(bg);
      }
      return asn;
    }
    var idn = [];
    for (i = 0; i < mm; i++) idn.push(i); // 旧序 = 前缀伙伴块
    var idS = ctx.sc(idn), minAl = idS[0], cand = [];
    for (var b = 0; b + mm <= cb; b++) {
      if (b % 2 === 1 && b !== cb - mm) continue; // 余项原序相邻：中段块要求前缀偶数
      var gr = greedy(b); if (!gr) continue;
      var s = ctx.sc(gr);
      if (s[0] < minAl) minAl = s[0];
      cand.push({ asn: gr, s: s });
    }
    if (minAl >= idS[0]) return ga; // 交手链面无改善 → 逐字节同旧
    var pick = null;
    for (i = 0; i < cand.length; i++) {
      var c = cand[i];
      if (c.s[0] !== minAl) continue;
      if (!pick || ctx.lt([c.s[1], c.s[2], c.s[3]], [pick.s[1], pick.s[2], pick.s[3]])) pick = c;
    }
    if (!pick) return ga;
    var usedB = {}, outG = pick.asn.slice();
    for (i = 0; i < mm; i++) usedB[pick.asn[i]] = 1;
    for (i = 0; i < cb; i++) if (!usedB[i]) outG.push(i); // 余项按原序补尾（连续块外 = 相邻）
    return outG.map(function (g) { return ga[g]; });
  }

  /* 零交手判定矩阵（确定性推演，低种子恒胜 = 公平性审计同口径）：
   * 依序解析 [deep…, wbR, lb1R] 全部真实场 → 候选双方真实队伍 + 全阶段交手集合；
   * 任一侧不可解析（缺种子表 / 悬空来源 / 轮空带入位）→ 返回 null = 放弃介入、维持旧序。 */
  function exoMetOf(pa, ga, lb1R, wbR, seedOrd, deepR) {
    var arrays = [], d;
    if (deepR) for (d = 0; d < deepR.length; d++) if (deepR[d]) arrays.push(deepR[d]);
    if (wbR) arrays.push(wbR);
    if (lb1R) arrays.push(lb1R);
    var rank = {};
    for (d = 0; d < seedOrd.length; d++) rank[seedOrd[d]] = d;
    var res = {}, played = {}, okAll = true;
    function key(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
    function sideTeam(s) {
      if (s.tid) return s.tid;
      if (!s.fm) return null;
      var rr = res[s.fm];
      if (!rr) return undefined;
      if (s.ft === 'w') return rr.w;
      if (s.ft === 'l') return rr.l;
      return undefined;
    }
    arrays.forEach(function (arr) {
      if (!arr || !okAll) return;
      arr.forEach(function (rm) {
        if (!okAll) return;
        rm.forEach(function (m) {
          if (!okAll) return;
          var t1 = sideTeam(m.s1), t2 = sideTeam(m.s2);
          if (t1 === undefined || t2 === undefined) { okAll = false; return; }
          if ((t1 && rank[t1] === undefined) || (t2 && rank[t2] === undefined)) { okAll = false; return; }
          var w = null, l = null;
          if (t1 && t2) {
            if (rank[t1] <= rank[t2]) { w = t1; l = t2; } else { w = t2; l = t1; }
            played[key(t1, t2)] = 1;
          } else w = t1 || t2 || null; // 轮空场：胜者 = 实队，无负方
          res[m.id] = { w: w, l: l };
        });
      });
    });
    if (!okAll) return null;
    var mm = Math.min(pa.length, ga.length), cb = ga.length, k, g;
    var tA = [], tG = [];
    for (k = 0; k < mm; k++) {
      var sa = pa[k];
      var ta = sa.tid ? sa.tid : (sa.fm && res[sa.fm] ? res[sa.fm].l : null);
      if (!ta) return null;
      tA.push(ta);
    }
    for (g = 0; g < cb; g++) {
      var sg = ga[g];
      var tg = sg.tid ? sg.tid : (sg.fm && res[sg.fm] ? res[sg.fm].l : null);
      if (!tg) return null;
      tG.push(tg);
    }
    var met = [];
    for (k = 0; k < mm; k++) {
      var row = [];
      for (g = 0; g < cb; g++) row.push(tA[k] !== tG[g] && !!played[key(tA[k], tG[g])]);
      met.push(row);
    }
    return met;
  }

  /* 零交手完美匹配（Kuhn 增广路）：邻接按原准绳 [交手链,同半,掉落链,位移] 字典序 → 确定性；
   * lo..hi = 候选伙伴窗（与旧序同窗约束）。返回槽位→ga 下标 的配对，不可行 → null。 */
  function exoZeroAsn(ctx, met, lo, hi) {
    var mm = ctx.mm, m = hi - lo, k, j;
    var adj = [];
    for (k = 0; k < mm; k++) {
      var list = [];
      for (var g = lo; g < hi; g++) {
        if (met[k][g]) continue;
        list.push({ g: g, key: [ctx.aliveChain(k, g) ? 1 : 0, (k < ctx.tA) === (g < ctx.tB) ? 1 : 0,
          ctx.dropChain(k, g) ? 1 : 0, Math.abs(g - k)] });
      }
      list.sort(function (a, b) {
        for (var t = 0; t < 4; t++) if (a.key[t] !== b.key[t]) return a.key[t] - b.key[t];
        return a.g - b.g;
      });
      adj.push(list);
    }
    var mg = [];
    for (j = 0; j < m; j++) mg.push(-1);
    function tryK(kk, vis) {
      for (var x = 0; x < adj[kk].length; x++) {
        var g2 = adj[kk][x].g, jj = g2 - lo;
        if (vis[jj]) continue;
        vis[jj] = 1;
        if (mg[jj] < 0 || tryK(mg[jj], vis)) { mg[jj] = kk; return true; }
      }
      return false;
    }
    for (k = 0; k < mm; k++) {
      var vis = [];
      for (j = 0; j < m; j++) vis.push(0);
      if (!tryK(k, vis)) return null;
    }
    var asn = [];
    for (k = 0; k < mm; k++) {
      for (j = 0; j < m; j++) if (mg[j] === k) { asn.push(lo + j); break; }
    }
    return asn;
  }

  /* 入口配对包装层（2026-12-15 用户定稿：实际重逢优先级 > 交手链）：
   *  ① 先跑旧序择优（entryOrderCore，行为零变化）；
   *  ② 确定性推演判定旧序配对是否含「实际重逢」——不含 → 逐字节返回旧序（绝大多数尺寸零变化）；
   *  ③ 含重逢 → Kuhn 判定零交手完美配对是否存在：不存在 → 回退旧序（现状口径）；
   *     存在 → 在零交手约束内按原准绳 [交手链,同半,掉落链,位移] 择优
   *     （伙伴连续块窗逐窗 + 全量兜底），输出 = 选中配对（槽位序）+ 余项原序补尾。
   * seedOrd = 签位序队伍表（推演胜者规则）；deepR = 更深层轮次表（四败入口需 wb 层）。 */
  function entryCrossOrder(pa, ga, lb1R, wbR, seedOrd, deepR) {
    var ctx = exoCtxOf(pa, ga, lb1R, wbR);
    if (!ctx) return ga;
    var outOld = entryOrderCore(ctx, ga);
    if (!seedOrd || seedOrd.length < 2) return outOld;
    var met = exoMetOf(pa, ga, lb1R, wbR, seedOrd, deepR);
    if (!met) return outOld;
    var mm = ctx.mm, cb = ctx.cb, i, k;
    var oldIdx = [];
    for (k = 0; k < mm; k++) {
      var oi = ga.indexOf(outOld[k]);
      if (oi < 0) return outOld;
      oldIdx.push(oi);
    }
    var oldMet = false;
    for (k = 0; k < mm; k++) if (met[k][oldIdx[k]]) { oldMet = true; break; }
    if (!oldMet) return outOld; // 旧序已零交手 → 不介入
    var best = null;
    for (var b = 0; b + mm <= cb; b++) {
      if (mm >= 2 && b % 2 === 1 && b !== cb - mm) continue; // 与旧序同窗约束（余项原序相邻；单对无块可言 → 全窗）
      var asn = exoZeroAsn(ctx, met, b, b + mm);
      if (!asn) continue;
      var s = ctx.sc(asn);
      if (!best || ctx.lt(s, best.s)) best = { asn: asn, s: s };
    }
    // 全量窗一并参与择优（伙伴块之外的零交手解，跨半/位移更优时取之）
    var asn2 = exoZeroAsn(ctx, met, 0, cb);
    if (asn2) {
      var s2 = ctx.sc(asn2);
      if (!best || ctx.lt(s2, best.s)) best = { asn: asn2, s: s2 };
    }
    if (!best) return outOld; // 零交手不存在 → 维持现状
    var usedB = {}, outG = best.asn.slice();
    for (i = 0; i < mm; i++) usedB[best.asn[i]] = 1;
    for (i = 0; i < cb; i++) if (!usedB[i]) outG.push(i); // 余项按原序补尾
    return outG.map(function (g) { return ga[g]; });
  }

  /* 三败尾段：二败组 + 败者组决赛 + 总决赛
   * 抽出供 genTriple 与「局内重建二败组」（rebuildTripleTail）复用
   *
   * 二败组 = 档位口诀（只读人数 N，与 startMode/轮空/直入无关）：
   *  ① 构造期传递「真实败者」：wb/lb1 的轮空（walkover）场不产生入组位，不建死槽；
   *  ② 2 的幂档：lb2 第 1 轮 = 一败组第 1、2 轮的败者两两对战（同半区同位交叉）；
   *     1/3 档（N=3·2^m，轮空=1/3）及其余档（取最近档）：第 1 轮 = 最早一组败者进入，
   *     其后逐轮级联 —— lb2 第 r 轮 = 上一轮胜者 × 下一组一败组败者（人多时先 4进2/2进1 收敛）；
   *  ③ 尾部（所有尺寸共用）：内部淘汰收敛 → 挑「一败组半决赛（倒数第 2 轮）败者」→
   *     挑「一败组决赛（末轮）败者」= 二败组决赛 —— 全程相对定位，动态读 lb1 实际输出；
   *  ④ 每场两侧均有明确来源（无「待定」空槽）；只做同半区同位交叉配对，
   *     余项组内相邻成对，奇数末位轮空带入下一轮；
   *  ⑤ cfg.lb2Order 仍按旧口径校验接受，但不再改变结构 —— 入组深度 = 掉落深度，
   *     顺序由用户钦定规则固定（越晚掉落进入越深轮次，不可被顺序配置打乱）。 */
  function buildTripleTail(wbRounds, lb1Rounds, cfg, out, nTeams, seedOrd) {
    cfg = cfg || {};
    var wbFinal = wbRounds[wbRounds.length - 1][0];
    var lb1Final = lb1Rounds[lb1Rounds.length - 1][0];

    /* —— 1. 构造期真实败者（传递计算：wb 在前、lb1 在后，来源恒先于依赖方）—— */
    var rl = {}; // 比赛 id → {w: 胜者侧是否有队, l: 败者侧是否有队}
    function sideReal(s) {
      if (s.tid != null) return true;
      if (!s.fm) return false;
      var r = rl[s.fm];
      if (!r) return false;
      if (s.ft === 'w') return r.w;
      if (s.ft === 'l') return r.l;
      return true;
    }
    for (var oi = 0; oi < out.length; oi++) {
      var om = out[oi];
      rl[om.id] = { w: sideReal(om.s1) || sideReal(om.s2), l: sideReal(om.s1) && sideReal(om.s2) };
    }
    /* 每个 lb1 轮次的真实败者序列（组内顺序 = 签位序，前半区在前） */
    var groups = [];
    for (var gi = 0; gi < lb1Rounds.length; gi++) {
      var gs = [], rm = lb1Rounds[gi];
      for (var gj = 0; gj < rm.length; gj++) {
        if (rl[rm[gj].id] && rl[rm[gj].id].l) gs.push(side(null, rm[gj].id, 'l'));
      }
      if (gs.length) groups.push({ idx: gi, sides: gs });
    }
    var k = lb1Rounds.length, sfIdx = k - 2, finIdx = k - 1;
    var preGroups = [], sfGroup = null, finGroup = null;
    for (var g2 = 0; g2 < groups.length; g2++) {
      if (groups[g2].idx < sfIdx) preGroups.push(groups[g2]);
      else if (groups[g2].idx === sfIdx) sfGroup = groups[g2];
      else if (groups[g2].idx === finIdx) finGroup = groups[g2];
    }

    /* —— 2. 档位判定（只吃 N）—— */
    var N = nTeams || 0;
    function isP2(x) { return x > 0 && (x & (x - 1)) === 0; }
    var tier;
    if (isP2(N)) tier = 'pow2';
    else {
      var p2 = Math.pow(2, Math.round(Math.log(N) / Math.LN2));            // 最近 2 的幂
      var t3 = 3 * Math.pow(2, Math.round(Math.log(Math.max(N, 6) / 3) / Math.LN2)); // 最近 3·2^m
      tier = (Math.abs(N - p2) <= Math.abs(N - t3)) ? 'pow2' : 'third';
    }

    /* —— 3. 逐轮构造 lb2 —— */
    var lb2Rounds = [], pool = [], lastLb2 = null;
    /* 来源标签（与 audit.test T3 sideLabel / triple.test [6] 同口径）：类型配对 + 镜像重排共用 */
    var srcById = {};
    out.forEach(function (m) { srcById[m.id] = m; });
    function lb2Lab(s) {
      if (s.tid != null) return 'T';
      if (!s.fm) return 'E';
      var x = srcById[s.fm];
      if (!x) return '?';
      if (x.stage === 'wb') {
        var real = (x.s1.tid != null || x.s1.fm != null) && (x.s2.tid != null || x.s2.fm != null);
        return 'w' + x.round + (s.ft === 'l' ? (real ? 'L' : 'D') : 'W');
      }
      var tok = x.stage === 'lb1' ? 'l1_' + x.round : 'l2_' + x.round;
      return tok + s.ft.toUpperCase();
    }
    function sigKey(m) { return [lb2Lab(m.s1), lb2Lab(m.s2)].sort().join('|'); }
    function kindCnt(pairs) { // 非轮空签名种类数（audit T3：≤2，3=聚块三分=1/3区）
      var k = {};
      pairs.forEach(function (p) { k[[lb2Lab(p[0]), lb2Lab(p[1])].sort().join('|')] = 1; });
      return Object.keys(k).length;
    }
    function isPalSig(arr) { // 当前序是否已镜像对称（audit T3 镜像口径）
      for (var i = 0; i < (arr.length >> 1); i++)
        if (sigKey(arr[i]) !== sigKey(arr[arr.length - 1 - i])) return false;
      return true;
    }
    /* 一轮配对（不改轮次/场次/挑战位/级联语义——总场次恒 = 入场者−1，与配对方式无关）：
     *  A = pool × group 同位交叉 + 余项组内相邻（档位口诀④级联语义；来源种类 ≤2 时恒取 A，
     *      保证非三分形态逐字节不变）；
     *  B = 全侧来源类型最优配对（复用波次区 pairTagged：同类/异类两策略取种类更少者）——
     *      仅 A≥3 种（聚块三分=1/3区）时启用，且仅在 B ≤2 种时采纳（奇数末位带入、绝不建轮空场）；
     *  C = B 仍 ≥3 种（如 W×3 + 异类带入×1 + 组×8，数学上单轮不可满足）→ 先内部收敛吸收
     *      异类带入（pool ≤2 标签恒 ≤2 种），pool 单一化后再交叉 —— 轮次内重分配、总场次不变；
     *  入列序：已回文原样；多重集可回文而当前序不对称 → arrangePalindromic 镜像重排
     *      （不可回文 = 奇偶池余项数学例外，原样=audit 豁免）。 */
    function pairRound(pa, ga, depth) {
      depth = depth || 0;
      var ms = [], mm = Math.min(pa.length, ga.length), j;
      for (j = 0; j < mm; j++) ms.push([pa[j], ga[j]]);
      var rest = pa.length > mm ? pa.slice(mm) : ga.slice(mm);
      for (j = 0; j + 1 < rest.length; j += 2) ms.push([rest[j], rest[j + 1]]);
      var sit = (rest.length % 2 === 1) ? rest[rest.length - 1] : null;
      var ka = kindCnt(ms);
      if (ka >= 3 && depth < 6) {
        var best = pairTagged(pa.concat(ga).map(function (s) { return { s: s, t: lb2Lab(s) }; }));
        var bp = best.pairs.map(function (p) { return [p[0].s, p[1].s]; });
        if (kindCnt(bp) <= 2) { ms = bp; sit = best.bye ? best.bye.s : null; }
        else if (pa.length > 1) return pairRound(pairRound(pa, [], depth + 1), ga, depth + 1);
      }
      var nx = [], made = [];
      for (var mi = 0; mi < ms.length; mi++) {
        var m = mkMatch({ round: lb2Rounds.length, stage: 'lb2', s1: ms[mi][0], s2: ms[mi][1] });
        srcById[m.id] = m; made.push(m); nx.push(side(null, m.id, 'w')); lastLb2 = m;
      }
      if (sit) nx.push(sit); // 奇数末位轮空带入下一轮（档位口诀④）
      var disp = isPalSig(made) ? made : arrangePalindromic(made, sigKey);
      if (disp.length) { lb2Rounds.push(disp); disp.forEach(function (m) { out.push(m); }); }
      return nx;
    }
    /* 入口（分档） */
    var pi = 0;
    if (tier === 'pow2' && preGroups.length >= 2 && preGroups[0].idx === 0 && preGroups[1].idx === 1) {
      // 2 的幂档：第1、2轮败者同进 —— 用户钦定换半区（2026-12-13 真机）：R1败者 × R2败者
      // 跨半区交叉，绝不同半重逢；仅改配对顺序（entryCrossOrder 择优，同分保旧序），
      // 轮次/场数/级联/挑战位/余项相邻不变
      pool = pairRound(preGroups[0].sides,
        entryCrossOrder(preGroups[0].sides, preGroups[1].sides, lb1Rounds, wbRounds, seedOrd));
      pi = 2;
    } else if (preGroups.length) {
      pool = pairRound([], preGroups[0].sides);                 // 其余档：最早一组败者先进
      pi = 1;
    }
    /* 级联：接下一组一败组败者；人多先内部收敛（4进2、2进1）
     * 1/3 档换半区（用户真机 2026-12-14 · Beta V1.0.23.212 后续）：级联入场（lb2 第 2 轮起
     * 每轮接 lb1 下一轮败者）时，入场败者按半区对调 —— lb1 上半的掉者落 lb2 现有半区的
     * 下半侧、下半的掉者落上半侧，绝不同半区先行者相遇（用户例：lb1R1#1 负者在 lb2 R2
     * 打另一半区的 lb1R2 掉者，而非本半区）；lb2 R1 同轮互配（口诀②）、余项组内相邻
     * （口诀④）、尾部挑战位与 2 的幂档 entryCrossOrder 分支均不变。 */
    function cascadeDrop(gr) {
      if (tier !== 'third' || gr.sides.length < 2) return gr.sides;
      var h = Math.ceil(gr.sides.length / 2); // 半区口径与 halfTop 一致（签位序前半 = 上半）
      return gr.sides.slice(h).concat(gr.sides.slice(0, h));
    }
    var guard = 0;
    while (pi < preGroups.length && guard++ < 80) {
      var gr = preGroups[pi], e = gr.sides.length, w = pool.length;
      if (w === 0) { pool = pairRound([], gr.sides); pi++; }
      else if (w === e) { pool = pairRound(pool, cascadeDrop(gr)); pi++; }
      else if (w > 1 && (w % 2 === 1 || w > e)) { pool = pairRound(pool, []); }
      else { pool = pairRound(pool, cascadeDrop(gr)); pi++; }
    }
    /* 收敛 + 尾部挑战：半决赛（倒数第2轮）败者 → 决赛（末轮）败者，均为相对定位 */
    guard = 0;
    while (pool.length > 1 && guard++ < 80) pool = pairRound(pool, []);
    function challenge(gp) {
      if (!gp) return;
      var g2r = 0;
      while (pool.length > 1 && g2r++ < 80) pool = pairRound(pool, []);
      pool = pairRound(pool, gp.sides);
    }
    challenge(sfGroup);
    challenge(finGroup);
    var lb2Champ = pool[0] || side(null, lb1Final.id, 'w'); // 兜底：极端退化时并回 lb1 决赛胜者

    // 败者组决赛（系列赛）：一败组冠军（1负） vs 二败组冠军（2负）—— 默认让命口径；
    // lfRuleOf：'life'（默认，两场制逐字节同旧）| 'single' 只打一场 | 'advantage' 一场 + 让分
    var lfA = lfAxes(cfg); // 双轴（2026-12-16）：reset 轴（让命系列=定长两场）+ 让分轴独立叠加
    var lf1 = mkMatch({
      round: 0, stage: 'lf', series: 'lf',
      s1: side(null, lb1Final.id, 'w'), s2: lb2Champ
    });
    out.push(lf1);
    if (lfA.h >= 1) lf1.handicap = lfA.h; // 让分落第 1 侧（一败组冠军 = 擂主/高位方）
    if (lfA.reset) {
      var lf2m = mkMatch({
        round: 1, stage: 'lf', series: 'lf',
        s1: side(null, lf1.id, 'a'), s2: side(null, lf1.id, 'b'),
        cond: { series: 'lf', prev: lf1.id }
      });
      if (lfA.h >= 1 && lfA.hs) lf2m.handicap = lfA.h; // 加赛场也让分（缺省开）：s1 = a = 擂主
      out.push(lf2m);
    }

    // 总决赛
    var gf1 = mkMatch({
      round: 0, stage: 'gf',
      // 'life'：等 lf 系列赛分出（needA=1/needB=2）；单场两模式：lf1 胜者直接晋级
      s1: side(null, wbFinal.id, 'w'), s2: side(null, lf1.id, lfA.reset ? 'seriesW' : 'w')
    });
    out.push(gf1);
    // 是否抵消重赛数（三败 GF 开关，仅打标不改默认行为）：双方重赛机会各减1、下限0
    if (Number(cfg.gfCancelReset) === 1) gf1.gfCancel = 1;
    var gfA = gfAxes(cfg);
    /* 双轴（用户定稿 2026-12-16，lead 裁决 B）：reset=定长两场 needA=1/needB=2，
     * 取代旧「按剩余生命最多 4 场、可 reset 两次」—— 高位方（胜者组冠军，0 负）唯一
     * 一次 reset（输第 1 场 → 加赛场，再输出局）；低位方（败决胜者）任何一场输即出局。 */
    if (gfA.h >= 1) gf1.handicap = gfA.h; // 让分落第 1 侧（擂主 = 胜者组冠军）
    if (gfA.reset) {
      gf1.series = 'gf';
      gf1.quadLife = 1; // seriesInfo 定长口径：擂主 1 胜 / 挑战者 2 胜（复用四败链同款判定）
      var gm = mkMatch({
        round: 1, stage: 'gf', series: 'gf',
        s1: side(null, gf1.id, 'a'), s2: side(null, gf1.id, 'b'),
        cond: { series: 'gf', prev: gf1.id }
      });
      if (gfA.h >= 1 && gfA.hs) gm.handicap = gfA.h; // 加赛场也让分（缺省开）：s1 = a = 擂主
      out.push(gm);
    }
    return out;
  }

  /* 按 stage 分组还原轮次结构（用于局内重建时复用已有比赛） */
  function roundGroups(matches, stageName) {
    var by = {};
    matches.forEach(function (m) { if (m.stage === stageName) (by[m.round] = by[m.round] || []).push(m); });
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; })
      .map(function (r) { return by[r]; });
  }

  /* 局内重建：保留胜者组/一败组（含比分），重建二败组 + 败者组决赛 + 总决赛 */
  function rebuildTripleTail(stage, cfg) {
    var keep = stage.matches.filter(function (m) { return m.stage === 'wb' || m.stage === 'lb1'; });
    stage.matches = keep;
    buildTripleTail(roundGroups(keep, 'wb'), roundGroups(keep, 'lb1'), cfg || stage.config || {}, keep,
      (stage.teamIds && stage.teamIds.length) || 0, stage.teamIds);
    resolve(stage.matches, stage);
    return stage.matches;
  }

  /* ---------------- 四败淘汰 · 三败组（lb3）+ 终局挑战链 ----------------
   * 用户定稿设计（2026-12-15 四败工程第 1 步：引擎核心；渲染与特权配置留下一步）：
   *   胜者组（0 负）→ 一败组（1 负）→ 二败组（2 负）→ 三败组（3 负，新增，接二败组掉落）
   *   → 总决赛挑战链；四负出局。
   * 三败组（stage='lb3'，每场两侧均有明确来源、只许 lb2/lb3）：
   *  ① 1/3 档（N≠2^m，如 12 队）第 1 轮 = 二败组第 1、2 轮败者交叉对阵：
   *     第 1 轮败者 × 另一半区的第 2 轮败者（半区对调 = buildTripleTail cascadeDrop 同款，
   *     换半区防提前重逢），再经 entryCrossOrder 择优（交手链最少 → 跨半最多 → 位移最小，
   *     同分保对调序 —— 与三败 2 的幂 lb2 入口同机制；实测对调序交手链已为 0 时逐字节保序）；
   *  ② 2 的幂档（4/8/16/32）第 1 轮 = 二败组第 1 轮败者直接两两配对（同轮互配、组内相邻），
   *     其胜者第 2 轮打二败组第 2 轮败者，此后逐轮级联（R1-only 入口 + 后续轮败者级联）；
   *  ③ 级联（两档同款）：每轮 = 上轮胜者 × 二败组下一轮败者；入场败者一律半区对调 ——
   *     2 的幂档同样对调（16 队结构下不对调必出「lb2 第 1 轮负者 × 击败他的胜者」确定性重逢）；
   *     人多先内部收敛（4 进 2 / 2 进 1）、奇数末位轮空带入下一轮（档位口诀④）；
   *     二败组决赛（末轮）败者掉进三败组决赛（最后一轮）。
   *  ④ 场数：Σlb3 = 二败组真实败者数 E − 1（E=0 → 0 场；E≥1 时收敛恒剩 1 队）；
   *     轮数 = 入口轮 + 组级联轮 + 内部收敛轮 C：1/3 档 = G−1+C、2 的幂档 = G+C
   *     （G = 二败组有真实败者的轮数；例：12 队 G=6/C=1 → 6 轮，16 队 G=7/C=1 → 8 轮）。
   * 终局挑战链（stage='gf'，round 0/1/2，各一场定胜负 —— 像分级挑战赛的挑战链）：
   *     F1 三败组冠军 × 二败组冠军 → F2 胜者 × 一败组冠军 → F3 胜者 × 胜者组冠军（F3 = 总决赛）。
 *   ★特权结构位（三主体独立特权已接，2026-12-15 用户定稿）：F1.s1 = 二败组决赛胜者
 *     （擂主位 / 带特权方），F1.s2 = 三败组冠军（挑战者）；链上 s1 恒为高一级组的冠军。
 *     qf1Rule/qf2Rule/qf3Rule 分别只挂 F1/F2/F3 的 s1 侧（qfApply），三组键互不影响。
 * 复用与边界：二败组由 buildTripleTail 原样生成（逐字节同三败），只剥掉其 lf/gf 尾段、
 *   另建 lb3 与挑战链 —— 不改双败/三败任何既有路径；EXACT（名次战）由 genQuad 尾部
 *   appendExact 落地（exactBatches 的 lb3 批次，config.exact 全关 = 零生成）；
 *   让命系列赛的 3 负口径不适用四负 → 链上默认各场单场；主体特权 qfNRule='life' 时按
 *   定长两场制加赛（擂主 1 胜 / 挑战者 2 胜，series='qfN' + quadLife，qfApply 生成）。 */
  function buildQuadTail(wbRounds, lb1Rounds, cfg, out, nTeams, seedOrd) {
    cfg = cfg || {};
    /* —— 1. 二败组：buildTripleTail 原样复用，只保留其 lb2 段（lf/gf 属三败尾段，四败不适用）—— */
    var mark = out.length;
    buildTripleTail(wbRounds, lb1Rounds, cfg, out, nTeams, seedOrd);
    var tail = out.slice(mark), kept = [], ti;
    for (ti = 0; ti < tail.length; ti++) if (tail[ti].stage === 'lb2') kept.push(tail[ti]);
    out.length = mark;
    for (ti = 0; ti < kept.length; ti++) out.push(kept[ti]);
    var lb2Rounds = roundGroups(out, 'lb2');

    /* —— 2. 构造期真实败者（传递计算：wb → lb1 → lb2，来源恒先于依赖方；buildTripleTail 同款）—— */
    var rl = {};
    function sideReal(s) {
      if (s.tid != null) return true;
      if (!s.fm) return false;
      var r = rl[s.fm];
      if (!r) return false;
      if (s.ft === 'w') return r.w;
      if (s.ft === 'l') return r.l;
      return true;
    }
    for (var oi = 0; oi < out.length; oi++) {
      var om = out[oi];
      rl[om.id] = { w: sideReal(om.s1) || sideReal(om.s2), l: sideReal(om.s1) && sideReal(om.s2) };
    }
    /* 每个 lb2 轮次的真实败者序列（组内顺序 = 签位序，前半区在前；walkover 场不产生入组位） */
    var groups = [];
    for (var gi = 0; gi < lb2Rounds.length; gi++) {
      var gs = [], rm = lb2Rounds[gi];
      for (var gj = 0; gj < rm.length; gj++) {
        if (rl[rm[gj].id] && rl[rm[gj].id].l) gs.push(side(null, rm[gj].id, 'l'));
      }
      if (gs.length) groups.push({ idx: gi, sides: gs });
    }

    /* —— 3. 档位判定（只吃 N，buildTripleTail 同款）—— */
    var N = nTeams || 0;
    function isP2(x) { return x > 0 && (x & (x - 1)) === 0; }
    var tier;
    if (isP2(N)) tier = 'pow2';
    else {
      var p2 = Math.pow(2, Math.round(Math.log(N) / Math.LN2));            // 最近 2 的幂
      var t3 = 3 * Math.pow(2, Math.round(Math.log(Math.max(N, 6) / 3) / Math.LN2)); // 最近 3·2^m
      tier = (Math.abs(N - p2) <= Math.abs(N - t3)) ? 'pow2' : 'third';
    }

    /* —— 4. 三败组逐轮构造（stage='lb3'；口诀④组内相邻、奇数末位带入）—— */
    var lb3Rounds = [], pool = [];
    var srcM = {};
    out.forEach(function (m) { srcM[m.id] = m; });
    function halfSwap(gr) { // 换半区（cascadeDrop 同款）：入场败者半区对调，绝不同半先行者相遇
      if (gr.sides.length < 2) return gr.sides;
      var h = Math.ceil(gr.sides.length / 2); // 签位序前半 = 上半（halfTop 口径）
      return gr.sides.slice(h).concat(gr.sides.slice(0, h));
    }
    function pairRound3(pa, ga) {
      var ms = [], mm = Math.min(pa.length, ga.length), j;
      for (j = 0; j < mm; j++) ms.push([pa[j], ga[j]]);
      var rest = pa.length > mm ? pa.slice(mm) : ga.slice(mm);
      for (j = 0; j + 1 < rest.length; j += 2) ms.push([rest[j], rest[j + 1]]);
      var sit = (rest.length % 2 === 1) ? rest[rest.length - 1] : null;
      var nx = [];
      for (var mi = 0; mi < ms.length; mi++) {
        var m = mkMatch({ round: lb3Rounds.length, stage: 'lb3', s1: ms[mi][0], s2: ms[mi][1] });
        srcM[m.id] = m; ms[mi] = m; nx.push(side(null, m.id, 'w'));
      }
      if (sit) nx.push(sit); // 奇数末位轮空带入下一轮（档位口诀④）
      if (ms.length) {
        lb3Rounds.push(ms);
        for (var k3 = 0; k3 < ms.length; k3++) out.push(ms[k3]);
      }
      return nx;
    }
    /* 入口（分档） */
    var pi = 0;
    if (tier === 'third' && groups.length >= 2) {
      // 1/3 档：第 1 轮 = lb2 第 1、2 轮败者交叉（第 1 轮败者 × 另一半区的第 2 轮败者）
      var ga1 = halfSwap({ sides: groups[1].sides });
      pool = pairRound3(groups[0].sides,
        entryCrossOrder(groups[0].sides, ga1, lb2Rounds, lb1Rounds, seedOrd, [wbRounds]));
      pi = 2;
    } else if (groups.length) {
      // 2 的幂档（及其余退化档）：第 1 轮 = lb2 第 1 轮败者直接两两配对（同轮互配、组内相邻）
      pool = pairRound3([], groups[0].sides);
      pi = 1;
    }
    /* 级联：接 lb2 下一轮败者（入场半区对调两档同款）；人多先内部收敛（4 进 2、2 进 1） */
    var guard = 0;
    while (pi < groups.length && guard++ < 80) {
      var gr = groups[pi], e = gr.sides.length, w = pool.length;
      if (w === 0) { pool = pairRound3([], gr.sides); pi++; }
      else if (w === e) { pool = pairRound3(pool, halfSwap(gr)); pi++; }
      else if (w > 1 && (w % 2 === 1 || w > e)) { pool = pairRound3(pool, []); }
      else { pool = pairRound3(pool, halfSwap(gr)); pi++; }
    }
    guard = 0;
    while (pool.length > 1 && guard++ < 80) pool = pairRound3(pool, []); // 兜底收敛 → 恒剩 1 队
    var lb3Champ = pool[0] || side(null); // 极端退化（无真实入场者）：空席 → 挑战场按轮空推进

    /* —— 5. 终局挑战链（stage='gf' round 0/1/2）+ 三主体独立特权（缺省全关 = 逐字节同旧）——
     * 每场 s1 = 高一级组冠军（擂主 / 带特权方），特权只挂本场 s1 侧：
     *   qf1 → F1 二败组决赛胜者、qf2 → F2 一败组决赛胜者、qf3 → F3 胜者组决赛胜者。
     * 'life' 多一条生命 = 本场两场制加赛（擂主负后复活再打一场，须被连胜两场才淘汰）；
     * 'advantage' 让分 = 本场 m.handicap 落第 1 侧（既有录分通路，同 gfHandicap 口径）。 */
    var lb2Ms = out.filter(function (m) { return m.stage === 'lb2'; });
    var lb2Fin = lb2Ms.length ? lb2Ms[lb2Ms.length - 1] : null; // 二败组决赛 = 末场（入列序 = 末轮）
    var lb1Final = lb1Rounds[lb1Rounds.length - 1][0];
    var wbFinal = wbRounds[wbRounds.length - 1][0];
    function qfApply(m, n) {
      var ax = qfAxes(cfg, n); // 双轴（2026-12-16）：reset + 让分独立叠加，旧键回退逐字节不变
      if (ax.h >= 1) m.handicap = ax.h; // 让分落第 1 侧（擂主/高位方）
      if (ax.reset) {
        m.series = 'qf' + n;
        m.quadLife = 1; // seriesInfo 定长口径：擂主 1 胜 / 挑战者 2 胜
        var ex = mkMatch({
          round: m.round, stage: 'gf', series: 'qf' + n,
          s1: side(null, m.id, 'a'), s2: side(null, m.id, 'b'),
          cond: { series: 'qf' + n, prev: m.id }
        });
        if (ax.h >= 1 && ax.hs) ex.handicap = ax.h; // 加赛场也让分（缺省开）：s1 = a = 擂主
        out.push(ex);
      }
    }
    function qfNext(prev, n) { // 本场带「多一条生命」→ 下游等系列赛分出（seriesW），否则胜者直通
      return qfAxes(cfg, n).reset ? side(null, prev.id, 'seriesW') : side(null, prev.id, 'w');
    }
    var f1 = mkMatch({
      round: 0, stage: 'gf',
      // ★特权结构位：s1 = 二败组决赛胜者（擂主 / 带特权方），s2 = 三败组冠军
      s1: lb2Fin ? side(null, lb2Fin.id, 'w') : side(null),
      s2: lb3Champ
    });
    out.push(f1);
    qfApply(f1, 1);
    var f2 = mkMatch({
      round: 1, stage: 'gf',
      s1: side(null, lb1Final.id, 'w'), s2: qfNext(f1, 1) // 一败组冠军（擂主）× F1 胜者
    });
    out.push(f2);
    qfApply(f2, 2);
    var f3 = mkMatch({
      round: 2, stage: 'gf',
      s1: side(null, wbFinal.id, 'w'), s2: qfNext(f2, 2) // 胜者组冠军（擂主）× F2 胜者 = 总决赛
    });
    out.push(f3);
    qfApply(f3, 3);
    return out;
  }

  /* 四败淘汰（quad）：wb + lb1 与三败同构生成；尾段 = buildQuadTail（三败组 + 挑战链） */
  function genQuad(tids, cfg) {
    cfg = cfg || {};
    if (tids.length < 4) throw new Error('四败淘汰至少需要 4 支队伍');
    var si = elimStartInfo(tids, cfg);
    var n = si.wb.length, size = si.size, order = seedOrder(size);
    var matches = [];
    var wi = _wavePlan ? _wavePlan.wi : null;
    var wbRounds, lb1Rounds;
    if (wi) {
      // 波次式签位（配置了「轮空来源」）：一败组与双败/三败共用文字规则版结构
      wbRounds = buildWaveWB(tids, wi, matches);
      lb1Rounds = buildWaveLB(wi, wbRounds, 'lb1', matches, lbSplitOn(cfg));
    } else {
      var slots = (cfg.slots && !si.lbStart)
        ? cfg.slots.slice()
        : seedPoolSlots(order.map(function (s) { return s <= n ? si.wb[s - 1] : null; }), si.wb, cfg);
      wbRounds = buildElimRounds(slots.map(function (t) { return side(t); }), 'wb', matches);
      lb1Rounds = buildLB(size, wbRounds, 'lb1', matches, si.lb, lbSplitOn(cfg));
    }

    buildQuadTail(wbRounds, lb1Rounds, cfg, matches, tids.length, tids);
    resolve(matches, null);
    /* EXACT（名次战）：三败组批次（exactBatches quad 分支 → lb3 轮次）按需落地名次战 */
    appendExact('quad', tids, cfg, matches);
    return {
      matches: matches, size: size, size2: pow2(lb1Rounds.reduce(function (s, r) { return s + r.length; }, 0)),
      wbRounds: wbRounds.length, lb1Rounds: lb1Rounds.length,
      lb2Rounds: roundGroups(matches, 'lb2').length, lb3Rounds: roundGroups(matches, 'lb3').length
    };
  }

  /* ---------------- 循环赛（轮转法） ---------------- */
  function rrRounds(n) { // n 必须为偶数
    var arr = [];
    for (var i = 0; i < n; i++) arr.push(i);
    var out = [];
    for (var r = 0; r < n - 1; r++) {
      var pairs = [];
      for (var i = 0; i < n / 2; i++) pairs.push([arr[i], arr[n - 1 - i]]);
      out.push(pairs);
      arr = [arr[0], arr[arr.length - 1]].concat(arr.slice(1, arr.length - 1));
    }
    return out;
  }

  function genRR(stage) {
    var groups = stage.groups || [stage.teamIds.slice()];
    var cfg = stage.config || {};
    var ms = [];
    groups.forEach(function (g, gi) {
      var n = g.length;
      if (n < 2) return;
      var even = n % 2 === 0;
      var sched = rrRounds(even ? n : n + 1); // 奇数队补一个空位 → 该队轮休
      var total = sched.length;
      var cycles = cfg.double ? 2 : 1;
      for (var c = 0; c < cycles; c++) {
        for (var r = 0; r < total; r++) {
          var pairs = sched[r].map(function (p) { return c === 1 ? [p[1], p[0]] : p; });
          pairs.forEach(function (p) {
            var a = p[0] < n ? g[p[0]] : null;
            var b = p[1] < n ? g[p[1]] : null;
            if (a === null || b === null) return; // 轮休，不产生比赛
            ms.push(mkMatch({ round: c * total + r, stage: 'rr', group: gi, s1: side(a), s2: side(b) }));
          });
        }
      }
    });
    stage.matches = ms;
    resolve(ms, stage);
    return ms;
  }

  /* 盘口径积分：按大分（整场盘分）胜负加分，默认 0 = 不计 */
  function mapPtsOf(stage) {
    var c = stage.config || {};
    function num(v) { return v != null && v !== '' && !isNaN(Number(v)) ? Number(v) : 0; }
    return { win: num(c.mapWinPts), draw: num(c.mapDrawPts) };
  }

  function rrRows(stage) {
    var winPts = (stage.config && stage.config.winPts != null && stage.config.winPts !== '' &&
      !isNaN(Number(stage.config.winPts))) ? Number(stage.config.winPts) : 1;
    var drawPts = drawPtsOf(stage);
    var mp = mapPtsOf(stage);
    var mode = (stage.config && stage.config.mapPtsMode) === 'cumulative' ? 'cumulative' : 'result';
    // result：盘分 = 大分胜负（与场同向，独立权重）；cumulative：每张图逐盘累计
    var winAdd = winPts + (mode === 'result' ? mp.win : 0);
    var drawAdd = drawPts + (mode === 'result' ? mp.draw : 0);
    var groups = stage.groups || [stage.teamIds.slice()];
    return groups.map(function (g, gi) {
      var rows = {};
      g.forEach(function (tid, i) {
        rows[tid] = { tid: tid, seed: i + 1, w: 0, l: 0, d: 0, pts: 0, mw: 0, ml: 0, rfor: 0, ragainst: 0, played: 0, opp: {} };
      });
      stage.matches.forEach(function (m) {
        // 同分加赛（stage='tiebreak'）按普通循环赛口径并入名次（V1.0.9.x 续）
        if ((m.stage !== 'rr' && m.stage !== 'tiebreak') || m.group !== gi || m.status !== 'done') return;
        var r1 = rows[m.t1], r2 = rows[m.t2];
        if (!r1 || !r2) return;
        r1.opp[r2.tid] = m; r2.opp[r1.tid] = m;
        r1.played++; r2.played++;
        r1.mw += m.sa; r1.ml += m.sb; r2.mw += m.sb; r2.ml += m.sa;
        var rs = roundScores(m);
        r1.rfor += rs[0]; r1.ragainst += rs[1];
        r2.rfor += rs[1]; r2.ragainst += rs[0];
        if (mode === 'cumulative') {
          if (m.sa > m.sb) { r1.w++; r1.pts += winPts; r2.l++; }
          else if (m.sa < m.sb) { r2.w++; r2.pts += winPts; r1.l++; }
          else { r1.d++; r2.d++; r1.pts += drawPts; r2.pts += drawPts; }
          var mo = mapOutcome(m);
          r1.pts += mo.wa * mp.win + mo.da * mp.draw;
          r2.pts += mo.wb * mp.win + mo.db * mp.draw;
        } else {
          if (m.sa > m.sb) { r1.w++; r1.pts += winAdd; r2.l++; }
          else if (m.sa < m.sb) { r2.w++; r2.pts += winAdd; r1.l++; }
          else { r1.d++; r2.d++; r1.pts += drawAdd; r2.pts += drawAdd; } // 平局
        }
      });
      var list = g.filter(function (t) { return rows[t]; }).map(function (t) { return rows[t]; });
      // 对手分：已交手对手（同一对手去重计一次）积分的所选口径（默认去一高一低后求和）
      var oMode = oppModeOf(stage);
      list.forEach(function (r) {
        var ov = Object.keys(r.opp).map(function (k) { return rows[k] ? rows[k].pts : 0; });
        r.oppPts = oppScore(ov, oMode);
      });
      return rankRows(list, {
        rankBy: rankByOf(stage),
        chain: chainOf(stage),
        manual: stage.manualOrder || null,
        h2h: h2hScorer(stage, winAdd, drawAdd, mp.win, mp.draw, mode)
      });
    });
  }

  /* ---------------- 瑞士轮 ---------------- */
  function kk(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  /* 跨阶段已交手集合（stage._facedHistory 由 Stage 以不可枚举属性注入，默认空 → 旧行为逐字节不变） */
  function addHistoryFaced(faced, stage) {
    if (stage && Array.isArray(stage._facedHistory)) {
      stage._facedHistory.forEach(function (k) { faced.add(k); });
    }
  }

  function swissRows(stage, group) {
    var winPts = (stage.config && stage.config.winPts != null && stage.config.winPts !== '' &&
      !isNaN(Number(stage.config.winPts))) ? Number(stage.config.winPts) : 1;
    var drawPts = drawPtsOf(stage);
    var mp = mapPtsOf(stage);
    var mode = (stage.config && stage.config.mapPtsMode) === 'cumulative' ? 'cumulative' : 'result';
    // result：盘分 = 大分胜负；cumulative：每张图逐盘累计
    var winAdd = winPts + (mode === 'result' ? mp.win : 0);
    var drawAdd = drawPts + (mode === 'result' ? mp.draw : 0);
    // 轮空分：默认 = 胜场积分，可自定义（0 = 轮空不计分；轮空无盘，不加盘分）
    var byePts = (stage.config && stage.config.byePts != null && stage.config.byePts !== '')
      ? Number(stage.config.byePts) : winPts;
    var multi = stage.groups && stage.groups.length > 1;
    var tids = group == null ? stage.teamIds
      : (multi ? (stage.groups[group] || []) : stage.teamIds);
    var rows = {};
    tids.forEach(function (tid, i) {
      rows[tid] = { tid: tid, seed: i + 1, pts: 0, w: 0, l: 0, d: 0, mw: 0, ml: 0, rfor: 0, ragainst: 0, opps: [], bye: false, played: 0, buchholz: 0 };
    });
    var ms = stage.matches.slice().sort(function (a, b) { return a.round - b.round; });
    ms.forEach(function (m) {
      if (m.stage !== 'swiss') return;
      if (group != null && m.group !== group) return;
      if (m.status === 'bye') {
        var rb = rows[m.t1] || rows[m.t2];
        if (rb) { rb.bye = true; rb.pts += byePts; rb.played++; }
        return;
      }
      if (m.status !== 'done') return;
      var r1 = rows[m.t1], r2 = rows[m.t2];
      if (!r1 || !r2) return;
      r1.played++; r2.played++;
      if (r1.opps.indexOf(r2.tid) < 0) r1.opps.push(r2.tid);
      if (r2.opps.indexOf(r1.tid) < 0) r2.opps.push(r1.tid);
      r1.mw += m.sa; r1.ml += m.sb; r2.mw += m.sb; r2.ml += m.sa;
      var rs = roundScores(m);
      r1.rfor += rs[0]; r1.ragainst += rs[1];
      r2.rfor += rs[1]; r2.ragainst += rs[0];
      if (mode === 'cumulative') {
        if (m.sa > m.sb) { r1.w++; r1.pts += winPts; r2.l++; }
        else if (m.sa < m.sb) { r2.w++; r2.pts += winPts; r1.l++; }
        else { r1.d++; r2.d++; r1.pts += drawPts; r2.pts += drawPts; }
        var mo = mapOutcome(m);
        r1.pts += mo.wa * mp.win + mo.da * mp.draw;
        r2.pts += mo.wb * mp.win + mo.db * mp.draw;
      } else {
        if (m.sa > m.sb) { r1.w++; r1.pts += winAdd; r2.l++; }
        else if (m.sa < m.sb) { r2.w++; r2.pts += winAdd; r1.l++; }
        else { r1.d++; r2.d++; r1.pts += drawAdd; r2.pts += drawAdd; } // 平局
      }
    });
    var list = [];
    Object.keys(rows).forEach(function (k) { list.push(rows[k]); });
    var oModeS = oppModeOf(stage);
    list.forEach(function (r) {
      var ov = r.opps.map(function (o) { return rows[o] ? rows[o].pts : 0; });
      r.buchholz = oppScore(ov, oModeS);
      r.oppPts = r.buchholz;
    });
    // 按种子序交给排名引擎（引擎内部先按积分排，再过同分规则链）
    var bySeed = list.slice().sort(function (a, b) { return a.seed - b.seed; });
    return rankRows(bySeed, {
      rankBy: rankByOf(stage),
      chain: chainOf(stage),
      manual: stage.manualOrder || null,
      h2h: h2hScorer(stage, winAdd, drawAdd, mp.win, mp.draw, mode)
    });
  }

  /* 分组积分榜：循环赛/分组瑞士轮/分组淘汰 → 每组一行榜单 */
  function groupRows(stage) {
    if (stage.type === 'rr') return rrRows(stage);
    if (stage.type === 'swiss' || stage.type === 'swissko') {
      if (stage.type === 'swissko') {
        var multiK = stage.groups && stage.groups.length > 1;
        if (!multiK) return [swisskoRows(stage)]; // 单池，不分组
        return stage.groups.map(function (g, gi) { return swisskoRows(stage, gi); }); // 分组榜：每组一张
      }
      var multi = stage.groups && stage.groups.length > 1;
      if (!multi) return [swissRows(stage, null)];
      return stage.groups.map(function (g, gi) { return swissRows(stage, gi); });
    }
    if (stage.type === 'single' || stage.type === 'double' || stage.type === 'triple' ||
      stage.type === 'quad' || stage.type === 'ladder') { // 分级挑战赛：组内独立阶梯 → 组内淘汰进度榜（同 elim 口径）
      var multiE = stage.groups && stage.groups.length > 1;
      if (!multiE) return null;
      return stage.groups.map(function (g, gi) {
        var clone = Object.assign({}, stage, {
          matches: stage.matches.filter(function (m) { return m.group === gi; }),
          teamIds: g, manualOrder: null
        });
        return elimPlacements(clone).map(function (tid) { return { tid: tid }; });
      });
    }
    return null;
  }

  /* 配对：按「战绩差值升序」搜索 + 回溯避开重复对局；奇数人取轮空
   * metric(row) 与排行同口径（rankBy=pts → 积分差；wins → 胜场差，swissPair 传入）。
   * 在所有「无重复对战」的完美匹配中取总差值最小者：候选按（差值升序, 名次升序）排，
   * 全程确定性（无随机源）；预算耗尽则退回已找到的最优解；完全无解 → null 交调用方兜底。 */
  function perfectPairs(list, faced, metric) {
    metric = metric || function () { return 0; };
    var n = list.length;
    if (n < 2 || n % 2 === 1) return null;
    var i, j, cand = [];
    for (i = 0; i < n; i++) {
      var opts = [];
      for (j = 0; j < n; j++) {
        if (j === i) continue;
        if (faced.has(kk(list[i].tid, list[j].tid))) continue;
        opts.push(j);
      }
      opts.sort(function (a, b) {
        var ga = Math.abs(metric(list[i]) - metric(list[a]));
        var gb = Math.abs(metric(list[i]) - metric(list[b]));
        return ga !== gb ? ga - gb : a - b;
      });
      cand.push(opts);
    }
    var used = [];
    for (i = 0; i < n; i++) used.push(false);
    var out = [], score = 0, best = null, bestScore = Infinity;
    var budget = 20000, cut = false;
    function rec() {
      if (budget-- <= 0) { cut = true; return; }
      var a = -1;
      for (var x = 0; x < n; x++) if (!used[x]) { a = x; break; }
      if (a < 0) { // 完美匹配达成
        bestScore = score; best = out.slice();
        return;
      }
      var ma = metric(list[a]);
      for (var y = 0; y < cand[a].length; y++) {
        var b = cand[a][y];
        if (used[b]) continue;
        var g = Math.abs(ma - metric(list[b]));
        if (best !== null && score + g >= bestScore) continue; // 已有不差的解 → 剪枝
        used[a] = true; used[b] = true; out.push([list[a].tid, list[b].tid]); score += g;
        rec();
        score -= g; out.pop(); used[a] = false; used[b] = false;
        if (cut) return;
      }
    }
    rec();
    return best;
  }

  function greedyPairs(list, faced) {
    var rest = list.slice(), out = [];
    while (rest.length >= 2) {
      var p1 = rest.shift(), pick = -1;
      for (var i = 0; i < rest.length; i++) { if (!faced.has(kk(p1.tid, rest[i].tid))) { pick = i; break; } }
      if (pick < 0) pick = 0; // 兜底：允许重复对局
      var p2 = rest.splice(pick, 1)[0];
      out.push([p1.tid, p2.tid]);
    }
    return out;
  }

  /* 轮空候选顺序：没轮空过的优先获得轮空，其余排名靠后（种子大）先轮空 */
  function byeCandidates(list) {
    return list.slice().sort(function (a, b) {
      var ba = a.bye ? 1 : 0, bb = b.bye ? 1 : 0;
      if (ba !== bb) return ba - bb;
      return b.seed - a.seed;
    });
  }

  /* 瑞士配对：严禁二次交手（严格无重赛）；避不开时按轮空算
   *  - 首轮上下半区对开
   *  - 次轮起：按当前名次从上往下配，优先战绩最接近的对手（差值口径与排行一致）
   *  - 奇数人：挑一位轮空，使其余能严格配对
   *  - 偶数人：先试全员严格配对；不行则两支轮空换取整轮零二次交手
   *  - 以上全部失败才兜底允许一次二次交手 */
  function swissPair(stage, group) {
    var rows = swissRows(stage, group);
    if (rows.length < 2) return null;
    var faced = new Set();
    addHistoryFaced(faced, stage);
    var played = false;
    stage.matches.forEach(function (m) {
      if (m.stage !== 'swiss') return;
      if (group != null && m.group !== group) return;
      if (m.status === 'done' && m.t1 && m.t2) faced.add(kk(m.t1, m.t2));
      if (m.status === 'done') played = true;
    });

    // 第一轮：上下半区对开（1v5、2v6…），避免强强早遇
    if (!played) {
      if (rows.length % 2 === 1) {
        var worst = rows[rows.length - 1];
        var rest0 = rows.slice(0, rows.length - 1);
        var half = rest0.length / 2;
        var p0 = [];
        for (var i0 = 0; i0 < half; i0++) p0.push([rest0[i0].tid, rest0[i0 + half].tid]);
        return { pairs: p0, bye: worst.tid };
      }
      var half2 = rows.length / 2, p1 = [];
      for (var i1 = 0; i1 < half2; i1++) p1.push([rows[i1].tid, rows[i1 + half2].tid]);
      return { pairs: p1, bye: null };
    }

    return autoPairRows(stage, rows, faced);
  }

  /* 后续轮自动配对（swissPair 与预览计划 planPairing 共用）：
   * 战绩接近度口径与排行一致（rankBy=wins → 胜场差，否则积分差），取差值最小的严格无重赛匹配；
   * 奇数人挑轮空、偶数人先全员严格配对，失败才双轮空 / 兜底允许一次二次交手。
   * 轮空频率口径（V1.0.19.x 核查）：标准瑞士轮不分池，奇数人恰 1 个轮空 = 总数奇数的数学下限、
   * 偶数人 0 轮空；双轮空仅出现在「全员严格配对不可能」（每种完美匹配都含重赛）的病态局面，
   * 此时 2 已是无重赛约束下的最小值（formats[19] 锁定该行为）。分组时逐组独立、组内各自守奇偶。 */
  function autoPairRows(stage, rows, faced) {
    var metric = rankByOf(stage) === 'wins'
      ? function (r) { return r.w; }
      : function (r) { return r.pts; };

    // 跨带取人口径（谁过界，与特殊瑞士轮 crossPick 同一强弱键）：先按战绩带（metric 降序），
    // 带内按 大分降序 → 大分净胜降序 → 盘分净胜降序 → 种子升序（强先弱后）重排 —— perfectPairs
    // 等差值时按列表索引偏好，故带内最弱者自然「剩下来」过界、跨带对手取弱带最强；
    // 最小总差值 / 轮空选择（byeCandidates 自排序）/ 确定性 / 无重赛口径全部不变，只改并列取序。
    rows = rows.slice().sort(function (a, b) {
      var d = metric(b) - metric(a);
      if (d) return d;
      if (b.mw !== a.mw) return b.mw - a.mw;
      var am = (b.mw - b.ml) - (a.mw - a.ml);
      if (am) return am;
      var ar = (b.rfor - b.ragainst) - (a.rfor - a.ragainst);
      if (ar) return ar;
      return a.seed - b.seed;
    });

    var cands = byeCandidates(rows);

    if (rows.length % 2 === 1) {
      // 奇数人：挑轮空者，使其余能严格配对（二次交手 → 换人轮空）
      for (var i = 0; i < cands.length; i++) {
        var rest = rows.filter(function (r) { return r.tid !== cands[i].tid; });
        var pp = perfectPairs(rest, faced, metric);
        if (pp) return { pairs: pp, bye: cands[i].tid };
      }
      // 严格配对已不可能 → 轮空照给，此处才允许一次二次交手
      var c0 = cands[0];
      var rest0b = rows.filter(function (r) { return r.tid !== c0.tid; });
      return { pairs: greedyPairs(rest0b, faced), bye: c0.tid };
    }

    // 偶数人：先试全员严格配对
    var all = perfectPairs(rows, faced, metric);
    if (all) return { pairs: all, bye: null };
    // 不行 → 两支轮空，换取整轮零二次交手
    var c1List = cands.slice(0, 8);
    for (var a = 0; a < c1List.length; a++) {
      var c1 = c1List[a].tid;
      var rest1 = rows.filter(function (r) { return r.tid !== c1; });
      var c2List = byeCandidates(rest1);
      for (var b = 0; b < c2List.length; b++) {
        var c2 = c2List[b].tid;
        if (c2 === c1) continue;
        var rest2 = rest1.filter(function (r) { return r.tid !== c2; });
        var pp2 = perfectPairs(rest2, faced, metric);
        if (pp2) return { pairs: pp2, bye: c1, bye2: c2 };
      }
    }
    // 极端兜底：允许一次二次交手（无轮空）
    return { pairs: greedyPairs(rows, faced), bye: null };
  }

  /* ---------------- 下一轮配对预览与手动调整（swissPlan）----------------
   * 数据模型（旧赛事无此字段 → 全部短路，零变化）：
   *   st.swissPlan = [ { round, group, pairs:[[a,b],...], locks:[[a,b],...], bye, bye2 } ]
   *   - 只存「预览轮次 + 人工强制对」，locks ⊆ pairs（锁定标记，合并时优先校验）
   *   - 生成该轮时 planPairing 优先消费（强制对在先、剩余队伍自动补配），消费后从数组移除
   *   - 失效策略：reworkSwiss 删除后续轮次时按组作废；未删除时保留，
   *     消费时逐对重校验（不在组内 / 已交手 → 该对丢弃回自动，轮空沿用计划中仍未上场者） */
  function swissPlanEntry(stage, group, round) {
    if (!Array.isArray(stage.swissPlan)) return null;
    for (var i = 0; i < stage.swissPlan.length; i++) {
      var p = stage.swissPlan[i];
      if (p && p.group == group && p.round === round) return p;
    }
    return null;
  }

  /* 预览与生成共用的合并配对：entry 的强制对（锁定优先）+ 剩余队伍自动补配。
   * entry 为 null → 纯自动（= swissPair 的确定性结果，保证「无调整时预览=自动生成」）。 */
  function planPairing(stage, group, round, entry) {
    var auto = swissPair(stage, group);
    if (!auto) return null;
    if (!entry) return { pairs: auto.pairs, bye: auto.bye, bye2: auto.bye2 };
    var forced = [], seen = {};
    (entry.locks || []).concat(entry.pairs || []).forEach(function (p) {
      if (!p || p[0] == null || p[0] === p[1] || seen[p[0]] || seen[p[1]]) return;
      seen[p[0]] = 1; seen[p[1]] = 1; forced.push([p[0], p[1]]);
    });
    if (!forced.length) return { pairs: auto.pairs, bye: auto.bye, bye2: auto.bye2 };
    var rows = swissRows(stage, group);
    var byTid = {};
    rows.forEach(function (r) { byTid[r.tid] = r; });
    var faced = new Set();
    addHistoryFaced(faced, stage);
    stage.matches.forEach(function (m) {
      if (m.stage !== 'swiss') return;
      if (group != null && m.group !== group) return;
      if (m.status === 'done' && m.t1 && m.t2) faced.add(kk(m.t1, m.t2));
    });
    // 逐对重校验：都在组内、未交手、每队至多一场 → 不合法的对丢弃回自动
    var kept = [], keptT = {};
    forced.forEach(function (p) {
      if (!byTid[p[0]] || !byTid[p[1]]) return;
      if (faced.has(kk(p[0], p[1]))) return;
      kept.push([p[0], p[1]]); keptT[p[0]] = 1; keptT[p[1]] = 1;
    });
    var rest = rows.filter(function (r) { return !keptT[r.tid]; });
    var byes = [];
    [entry.bye, entry.bye2].forEach(function (b) {
      if (b == null || byes.length >= 2) return;
      if (byes.indexOf(b) >= 0) return;
      if (rest.some(function (r) { return r.tid === b; })) byes.push(b);
    });
    var rest2 = rest.filter(function (r) { return byes.indexOf(r.tid) < 0; });
    var pairs = kept, ap = null;
    if (rest2.length) {
      ap = autoPairRows(stage, rest2, faced);
      if (byes.length + (ap.bye != null ? 1 : 0) + (ap.bye2 != null ? 1 : 0) > 2) {
        // 病理兜底（严格配对失败的双轮空叠加计划轮空）→ 放弃轮空偏好，整池重配，保证每队有场
        byes = [];
        ap = autoPairRows(stage, rest, faced);
        pairs = kept.concat(ap.pairs);
      } else {
        pairs = kept.concat(ap.pairs);
        if (ap.bye != null) byes.push(ap.bye);
        if (ap.bye2 != null) byes.push(ap.bye2);
      }
    }
    return { pairs: pairs, bye: byes[0] != null ? byes[0] : null, bye2: byes[1] != null ? byes[1] : null };
  }

  /* 某组的下一轮次号 = 该组内 maxR+1（分组时各组进度独立；gi=null 即单池） */
  function groupNextRound(stage, gi) {
    var maxR = -1;
    stage.matches.forEach(function (m) {
      if (m.group != gi) return;
      if (m.round > maxR) maxR = m.round;
    });
    return maxR + 1;
  }

  /* 生成下一轮瑞士轮比赛（分组时每组独立配对、独立轮次进度；onlyGi 指定只生成该组）。
   * 下一轮存在预览计划（st.swissPlan）→ 优先按计划配对，消费后从计划中移除 */
  function genSwissRound(stage, onlyGi) {
    var multi = stage.groups && stage.groups.length > 1;
    var ms = [], usedPlan = [];
    function pushPairs(pr, gi, r) {
      if (!pr) return;
      pr.pairs.forEach(function (p) {
        ms.push(mkMatch({ round: r, stage: 'swiss', group: gi, s1: side(p[0]), s2: side(p[1]) }));
      });
      if (pr.bye) ms.push(mkMatch({ round: r, stage: 'swiss', group: gi, s1: side(pr.bye), s2: side(null) }));
      if (pr.bye2) ms.push(mkMatch({ round: r, stage: 'swiss', group: gi, s1: side(pr.bye2), s2: side(null) }));
    }
    function genOne(gi) {
      var r = groupNextRound(stage, gi);
      var entry = swissPlanEntry(stage, gi, r);
      var pr = entry ? planPairing(stage, gi, r, entry) : null;
      if (!pr) pr = swissPair(stage, gi);
      pushPairs(pr, gi, r);
      if (entry) usedPlan.push(entry);
    }
    if (multi) {
      for (var gi = 0; gi < stage.groups.length; gi++) {
        if (onlyGi !== undefined && gi !== onlyGi) continue;
        genOne(gi);
      }
    } else {
      genOne(null);
    }
    if (!ms.length) return null;
    for (var i = 0; i < ms.length; i++) stage.matches.push(ms[i]);
    resolve(stage.matches, stage);
    if (usedPlan.length && Array.isArray(stage.swissPlan)) { // 消费后清除
      stage.swissPlan = stage.swissPlan.filter(function (p) { return usedPlan.indexOf(p) < 0; });
      if (!stage.swissPlan.length) stage.swissPlan = null;
    }
    return ms;
  }

  /* ---------------- 特殊瑞士轮（英雄联盟全球总决赛式，type='swissko'） ----------------
   * 16 队 / 5 轮 / 3 胜晋级、3 负淘汰（Worlds 2023-2024 Swiss Stage）：
   *   - 第 1 轮：按种子位次固定配对（上半区 vs 下半区：1v9、2v10…；奇数队末位轮空）
   *   - 其后每轮：按 (W-L) 分池、只在同战绩池内配对；池内严禁重复交手、全程确定性
   *   - 已达胜/负门槛的队伍记录冻结，不再出战；全员达标 → 阶段结束
   *   - 奇数池 → 池内轮空：先给没轮空过的，再给种子靠后者（FIDE C.04.1 c/d：
   *     轮空记分等同胜场、已轮空者不再轮空），轮空按「一胜」计入几胜晋级口径
   *   - 池内无可行配对（都交过手）→ greedyPairs 兜底允许一次重复交手（与 swissPair 同思路）
   * 轮数 = 几胜 + 几败 - 1（3/3 → 5 轮）；配置只读展示，不写死 16 队 */
  function swisskoWins(stage) {
    var v = parseInt(stage.config && stage.config.needWins, 10);
    return v >= 1 ? v : 3;
  }
  function swisskoLosses(stage) {
    var v = parseInt(stage.config && stage.config.needLosses, 10);
    return v >= 1 ? v : 3;
  }
  function swisskoRounds(stage) { return swisskoWins(stage) + swisskoLosses(stage) - 1; }

  /* 战绩行：与 type='swiss' 完全同口径（swissRows），补两处：
   * ① 轮空按「胜场」计（swissRows 的轮空只加分不加胜场，几胜晋级必须算作一胜）；
   * ② 榜单排序 = 晋级速度优先（用户钦定）：胜场降序 → 负场升序（W-L 字典序）
   *    → 原同分链（大分净胜→盘分净胜→直接对话→种子）——同分链只在 W-L 完全相同时才用，
   *    第一个拿到晋级名额的（如 3-0）永远在最前，不会被后面的同分规则拖下去。
   *    rankBy 默认 wins（defaultConfig('swissko')）；切到 pts 时第一键 = 积分降序，
   *    负场升序与同分链位置不变。分组路径（group）同规则、组内独立排序。 */
  function swisskoRows(stage, group) {
    var rows = swissRows(stage, group);
    var byed = null;
    (stage.matches || []).forEach(function (m) {
      if (m.stage !== 'swiss' || m.status !== 'bye') return;
      if (group != null && m.group !== group) return; // 分组：轮空只记本组
      var tid = m.t1 || m.t2;
      if (tid) { byed = byed || {}; byed[tid] = (byed[tid] || 0) + 1; } // 每次轮空各计 1 胜（同队多次轮空累加）
    });
    if (byed) rows.forEach(function (r) { var nb = byed[r.tid]; if (nb) r.w += nb; });
    var winPts = (stage.config && stage.config.winPts != null && stage.config.winPts !== '' &&
      !isNaN(Number(stage.config.winPts))) ? Number(stage.config.winPts) : 1;
    var drawPts = drawPtsOf(stage);
    var mp = mapPtsOf(stage);
    var mode = (stage.config && stage.config.mapPtsMode) === 'cumulative' ? 'cumulative' : 'result';
    var winAdd = winPts + (mode === 'result' ? mp.win : 0);
    var drawAdd = drawPts + (mode === 'result' ? mp.draw : 0);
    var bySeed = rows.slice().sort(function (a, b) { return a.seed - b.seed; });
    return rankRows(bySeed, {
      rankBy: rankByOf(stage), chain: chainOf(stage), manual: stage.manualOrder || null,
      h2h: h2hScorer(stage, winAdd, drawAdd, mp.win, mp.draw, mode),
      base2: function (r) { return -r.l; } // 第二键：负场升序
    });
  }

  /* 未达标队伍（既未拿到几胜、也未吃到几败）= 本轮还可出战者；group 分组时只看该组 */
  function swisskoActiveRows(stage, group) {
    var w = swisskoWins(stage), l = swisskoLosses(stage);
    return swisskoRows(stage, group).filter(function (r) { return r.w < w && r.l < l; });
  }

  /* 还能生成下一轮吗：末轮已全部结束 + 未到轮数上限 + 还有未达标队伍。
   * 分组（stage.groups>1）：逐组判定、任一组可推进即可 —— 各组轮次独立推进。 */
  function swisskoCanNext(stage) {
    var ms = stage.matches || [];
    if (!ms.length) return false;
    if (stage.groups && stage.groups.length > 1) {
      for (var gi = 0; gi < stage.groups.length; gi++) {
        if (swisskoGroupCanNext(stage, gi)) return true;
      }
      return false;
    }
    return swisskoGroupCanNext(stage, null);
  }
  function swisskoGroupCanNext(stage, gi) {
    var ms = (stage.matches || []).filter(function (m) { return gi == null || m.group === gi; });
    if (!ms.length) return false;
    var maxR = -1;
    ms.forEach(function (m) { if (m.round > maxR) maxR = m.round; });
    var open = ms.some(function (m) {
      return m.round === maxR && m.status !== 'done' && m.status !== 'bye' && m.status !== 'skipped';
    });
    if (open) return false;
    if (maxR + 1 >= swisskoRounds(stage)) return false;
    return swisskoActiveRows(stage, gi).length > 0;
  }

  /* 生成特殊瑞士轮的下一轮（第 1 轮 = 种子位次对；其后分池配对）。无可配 → null。
   * 分组（stage.groups>1）：逐组独立推进 —— 独立轮次、组内配对/轮空、组内 W-L 达标判定，
   * 场次打 group=gi；单组 = 单池（group 恒 null，行为与旧版逐字节一致）。 */
  function genSwissKO(stage) {
    var multi = !!(stage.groups && stage.groups.length > 1);
    var gis = multi ? stage.groups.map(function (_, i) { return i; }) : [null];
    var out = [];
    gis.forEach(function (gi) {
      var gms = (stage.matches || []).filter(function (m) { return gi == null || m.group === gi; });
      var maxR = -1;
      gms.forEach(function (m) { if (m.round > maxR) maxR = m.round; });
      var round = maxR + 1;
      var rows = swisskoActiveRows(stage, gi);
      if (!rows.length) return;
      if (gms.length) { // 本组上一轮未全部完赛 / 已到轮数上限 → 本组本轮不生成（分组独立推进）
        var open = gms.some(function (m) {
          return m.round === maxR && m.status !== 'done' && m.status !== 'bye' && m.status !== 'skipped';
        });
        if (open || round >= swisskoRounds(stage)) return;
      }
      var faced = new Set();
      addHistoryFaced(faced, stage);
      gms.forEach(function (m) {
        if (m.stage !== 'swiss') return;
        if (m.status === 'done' && m.t1 && m.t2) faced.add(kk(m.t1, m.t2));
      });
      function pushPair(a, b) {
        out.push(mkMatch({ round: round, stage: 'swiss', group: gi, s1: side(a), s2: side(b) }));
      }
      function pushBye(tid) {
        out.push(mkMatch({ round: round, stage: 'swiss', group: gi, s1: side(tid), s2: side(null) }));
      }
      if (round === 0) {
        // 第 1 轮：种子位次对（上半区 vs 下半区）；奇数队 → 末位（种子最差）轮空；分组 = 组内种子序
        var order = (gi == null ? stage.teamIds : stage.groups[gi]).slice();
        var bye0 = null;
        if (order.length % 2 === 1) bye0 = order.pop();
        var half = order.length / 2;
        for (var i = 0; i < half; i++) pushPair(order[i], order[i + half]);
        if (bye0) pushBye(bye0);
      } else {
        var pools = [], pidx = {};
        rows.forEach(function (r) { // 池序 = 名次序 → 结果与输入顺序无关（确定性）
          var key = r.w + '-' + r.l;
          if (pidx[key] == null) { pidx[key] = pools.length; pools.push([]); }
          pools[pidx[key]].push(r);
        });
        swisskoPairPools(pools, faced, pushPair, pushBye);
      }
    });
    if (!out.length) return null;
    for (var j = 0; j < out.length; j++) stage.matches.push(out[j]);
    resolve(stage.matches, stage);
    return out;
  }

  /* 分池配对（消轮空 + 实力就近交叉，定稿口径）：
   *  1) 实力接近第一优先级：池内先配 —— 偶数池全员池内严格配对（无解才贪心兜底允许一次重复）；
   *     奇数池按「没轮空过优先 → 种子靠后」候选序选一位剩余者，其余人池内严格配对。
   *  2) 尽量不轮空 + 交叉派谁按实力就近（定稿）：
   *     - 吸收对象 = 战绩序紧邻池且档距 ≤1 档（|Δw|+|Δl| ≤ 2；2-0 的邻居是 1-1、绝不是 0-2）；
   *     - 派谁/取谁 = {强池大分最低者, 弱池大分最高者}（两边实力差最小化；大分 = r.mw，
   *       并列走既有「种子/未轮空」兜底序 = byeCandidates 序）；已交手 → 依次换人；
   *     - 被抽走后变奇数的池按同规则顺延；按池序、全程确定性；
   *     - 消轮空预算 = 奇数池数 − 奇偶下限（2×⌊k/2⌋）：只在「净减少轮空」时才跨池拆邻池，
   *       达到下限即停（如 7/6 单奇数池预算 0 → 完全保持池内配对与既有轮空，不做无收益拆对）。
   *  3) 避无可避才轮空：无紧邻可吸收（档距 >1 档，如只有 2-0 与 0-2 两奇数池无 1-1，或预算耗尽/
   *     抽取全失败）→ 回到既有字典序（奇数池列表相邻交叉 + 换人 + 轮空兜底：没轮空过优先 → 种子靠后）。
   *  结果：总数偶 → 0 轮空；总数奇 → 恰 1 轮空（可达时）；无重复交手、每队至多一场、无随机源；
   *  无交叉局面与旧 swisskoPool 逐字节同路；交叉只在本 pools 内 → 分组模式天然组内闭环。
   *  输出按池序：交叉对在其派出池位置输出（替代原轮空位）。 */
  function swisskoPairPools(pools, faced, pushPair, pushBye) {
    var seedM = function (r) { return r.seed; };
    var occupied = {}; // 已在交叉对中的成员
    function plan(pi) { // 池 pi 的内部配对计划（基于未被交叉占用的成员）
      var list = pools[pi].filter(function (r) { return !occupied[r.tid]; });
      if (list.length % 2 === 0) {
        var pp = perfectPairs(list, faced, seedM);
        if (!pp) pp = greedyPairs(list, faced);
        return { odd: false, pairs: pp, list: list };
      }
      var order = byeCandidates(list), memo = [];
      function at(i) { // 第 i 候选的可行剩余者 {tid, pairs}；池内严格配对失败 / 越界 → null
        if (i in memo) return memo[i];
        var o = null;
        if (i < 10 && order[i]) {
          var rest = list.filter(function (r) { return r.tid !== order[i].tid; });
          var pp2 = rest.length ? perfectPairs(rest, faced, seedM) : [];
          if (pp2) o = { tid: order[i].tid, pairs: pp2 };
        }
        memo[i] = o;
        return o;
      }
      return { odd: true, at: at, list: list };
    }
    // 方向序：大分(mw)升/降 → 大分净胜(md=mw−ml) → 盘分净胜(rd=rfor−ragainst) 二级同向
    //（mw 并列比盘分，表现最差/最好不再退到种子）；仍并列 → 既有「没轮空过优先 → 种子靠后」
    //（byeCandidates 预排序 + 稳定 sort → 末键）
    function dirOrder(list, lo) {
      return byeCandidates(list).slice().sort(function (a, b) {
        var d = lo ? (a.mw - b.mw) : (b.mw - a.mw);
        if (d) return d;
        var am = (a.mw - a.ml) - (b.mw - b.ml); // 大分净胜
        if (am) return lo ? am : -am;
        var ar = (a.rfor - a.ragainst) - (b.rfor - b.ragainst); // 盘分净胜
        if (ar) return lo ? ar : -ar;
        return 0;
      });
    }
    /* 联合互配（跨对候选可行性整体求解，防「先选人后验配」短视）：
     * 两池余量（各偶数）在「零重逢」下求完美匹配 —— 同池对优先（保持池内就近精神），
     * 同池被 faced 锁死才跨池互配；确定性回溯 + 步数上限（耗尽按无解 → 顺延次优候选，
     * 与旧路径同兜底），无解 → null。 */
    function jointPairs(restA, restB, faced) {
      var nodes = [], i;
      for (i = 0; i < restA.length; i++) nodes.push({ r: restA[i], g: 0 });
      for (i = 0; i < restB.length; i++) nodes.push({ r: restB[i], g: 1 });
      var n = nodes.length;
      if (n < 2 || n % 2 === 1) return null;
      var used = [], out = [], budget = 20000;
      for (i = 0; i < n; i++) used.push(false);
      // 强度对齐（用户定稿：避不开时按「第k弱×第k强」顺位）：跨池搭档候选按
      // |rank对方 − (len对方−1 − rank本方)| 升序（rank = 组内 mw→md→rd 升序，最弱=0）
      function strKey(r) { return [r.mw, r.mw - r.ml, r.rfor - r.ragainst]; }
      function ascRank(list) {
        var pos = list.map(function (_, k) { return k; }).sort(function (ia, ib) {
          var ka = strKey(list[ia]), kb = strKey(list[ib]);
          for (var d = 0; d < 3; d++) if (ka[d] !== kb[d]) return ka[d] - kb[d];
          return ia - ib;
        });
        var rank = {};
        pos.forEach(function (k, p) { rank[list[k].tid] = p; });
        return rank;
      }
      var rA = ascRank(restA), rB = ascRank(restB);
      var order = [];
      for (i = 0; i < n; i++) {
        var mine = nodes[i].g === 0 ? rA : rB;
        var other = nodes[i].g === 0 ? rB : rA;
        var lenO = nodes[i].g === 0 ? restB.length : restA.length;
        var target = lenO - 1 - (mine[nodes[i].r.tid] || 0);
        var cand = [];
        for (var q = 0; q < n; q++) if (q !== i && nodes[q].g !== nodes[i].g) cand.push(q);
        cand.sort(function (p, q2) {
          var dp = Math.abs((other[nodes[p].r.tid] || 0) - target);
          var dq = Math.abs((other[nodes[q2].r.tid] || 0) - target);
          if (dp !== dq) return dp - dq;
          return p - q2;
        });
        order.push(cand);
      }
      function rec() {
        if (budget-- <= 0) return false;
        var a = -1;
        for (var x = 0; x < n; x++) if (!used[x]) { a = x; break; }
        if (a < 0) return true;
        for (var pass = 0; pass < 2; pass++) { // 同池对优先 → 跨池按强度对齐（全程确定性）
          var bn = pass === 0 ? n : order[a].length;
          for (var bi = 0; bi < bn; bi++) {
            var b = pass === 0 ? bi : order[a][bi];
            if (b === a || used[b]) continue;
            if ((nodes[b].g === nodes[a].g) !== (pass === 0)) continue;
            if (faced.has(kk(nodes[a].r.tid, nodes[b].r.tid))) continue;
            used[a] = used[b] = true; out.push([nodes[a].r.tid, nodes[b].r.tid]);
            if (rec()) return true;
            out.pop(); used[a] = used[b] = false;
          }
        }
        return false;
      }
      return rec() ? out : null;
    }
    /* 实力就近取人（阶段A邻池吸收与阶段B直接交叉共用的同一取人函数，不再有两套）：
     * 强池（池序靠前）派 mw 最低者（最弱）、弱池派 mw 最高者（最强）→ 两边实力差最小化；
     * mw 并列走既有「没轮空过优先 → 种子靠后」序；已交手按同序换人；
     * 派出后本池必须仍严格可配；bOdd=true（对方为奇数池）→ 对方池也须严格可配，
     * bOdd=false（对方为偶数池）→ 派出后变奇、下轮顺延处理，不要求立即全配。
     * 可行性 = 联合求解：本池（强池=listA 口径）余量被 faced 锁死时，两池余量整体互配救回
     *   最优先候选 → 最弱×最强不短视；对方余量锁死仍按既有换人序顺延（预算/档距回归保持）。
     *   最弱整支不可行（全部重逢锁死）→ 按同序顺延次弱，
     *   并 console.warn 汇报具体 faced 证据（哪两队交过手导致锁死）。 */
    function crossPick(listA, listB, strong, bOdd) {
      var xs = dirOrder(listA, strong);
      var ys = dirOrder(listB, !strong);
      var ev0 = null; // 最优候选（强池最弱×弱池最强）的 faced 锁死证据（强池=listA 口径才汇报）
      function evAdd(t1, t2) {
        var k = kk(t1, t2);
        if (!ev0) ev0 = [];
        for (var e = 0; e < ev0.length; e++) if (ev0[e] === k) return;
        ev0.push(k);
      }
      function evLock(list) { // 池内被 faced 锁死 → 收集该池内全部已交手对
        for (var a = 0; a < list.length; a++) {
          for (var b = a + 1; b < list.length; b++) {
            if (faced.has(kk(list[a].tid, list[b].tid))) evAdd(list[a].tid, list[b].tid);
          }
        }
      }
      function evCross(restA, restB) { // 联合互配仍无解 → 补记跨池锁死对
        for (var ca = 0; ca < restA.length; ca++) {
          for (var cb = 0; cb < restB.length; cb++) {
            if (faced.has(kk(restA[ca].tid, restB[cb].tid))) evAdd(restA[ca].tid, restB[cb].tid);
          }
        }
      }
      function report() { // 最弱整支不可行、已按序顺延次弱 → 汇报具体 faced 证据
        if (firstAll && firstAll.i === 0) return; // 最弱候选实为「可行但仅全跨解」、被顺位机制让位给
                                                  // 1跨顺位解（次弱×最强等）——不是不可行，不误报
        if (ev0 && ev0.length && typeof console !== 'undefined' && console.warn) {
          console.warn('[swissko] 跨池取人：强池最弱不可行（faced 锁死：' + ev0.join('、') + '）→ 按序顺延次弱');
        }
      }
      var firstAll = null; // 兜底：lockA（本池余量内部配对已死）时的全跨联合解——按用户定稿「顺位拆开」
                           // 不立即返回，先按强度序继续找后续候选的 1跨顺位解（次弱×最强等）；全找不到才接受。
      for (var i = 0; i < xs.length; i++) {
        var x = xs[i];
        var restA = listA.filter(function (r) { return r.tid !== x.tid; });
        if (restA.length % 2 !== 0) continue; // 派出后本池必须为偶数才可能全配
        var ppA = restA.length ? perfectPairs(restA, faced, seedM) : [];
        var lockA = !ppA && restA.length > 0; // 本池余量被 faced 锁死（旧路径在此短视跳过整支）
        if (lockA && i === 0 && strong) evLock(restA); // 强池最弱的余量被锁 → 先记证据
        if (lockA && !bOdd) continue; // 对方偶数池：本池余量必须自配（维持旧口径）
        for (var j = 0; j < ys.length; j++) {
          var y = ys[j];
          if (y.tid === x.tid) continue;
          if (faced.has(kk(x.tid, y.tid))) {
            if (strong && i === 0) evAdd(x.tid, y.tid);
            continue;
          }
          var ppB = [];
          if (bOdd) {
            var restB = listB.filter(function (r) { return r.tid !== y.tid; });
            if (restB.length % 2 !== 0) continue;
            ppB = restB.length ? perfectPairs(restB, faced, seedM) : [];
            if (strong && i === 0 && !ppB && restB.length) evLock(restB);
            // 本池余量锁死 → 联合互配解暂存（全跨）不立即返回：按强度序继续找 1跨顺位解（定稿：顺位拆开、
            // 尽量不全跨）；对方余量锁死 → 换人顺延（预算/档距/右吸收回归保持）
            if (lockA) {
              var jp = jointPairs(restA, restB, faced);
              if (!jp) {
                if (strong && i === 0) evCross(restA, restB);
                continue;
              }
              if (!firstAll) {
                firstAll = { res: { a: { tid: x.tid, pairs: [] }, b: { tid: y.tid, pairs: [] }, rest: jp }, i: i, ev: ev0 };
              }
              continue;
            }
            if (!ppB) continue; // 对方余量锁死 → 换人顺延（预算/档距/右吸收回归保持）
            if (strong && i > 0) report();
            return { a: { tid: x.tid, pairs: ppA }, b: { tid: y.tid, pairs: ppB } }; // 内部×2 + x×y = 恰 1 跨池
          }
          if (strong && i > 0) report();
          return { a: { tid: x.tid, pairs: ppA }, b: { tid: y.tid, pairs: [] } };
        }
      }
      if (firstAll) { // 扫完强度序仍无 1跨顺位解 → 接受全跨兜底（带证据，不静默）
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[swissko] 跨池取人：无 1跨顺位解（faced 锁死）→ 接受全跨兜底' +
            (firstAll.ev && firstAll.ev.length ? '（锁死对：' + firstAll.ev.join('、') + '）' : ''));
        }
        return firstAll.res;
      }
      return null;
    }
    // ===== 阶段A：邻池吸收（消轮空预算内、按池序；每轮只处理轮初为奇数的池，顺延池下轮处理） =====
    var kOdd = 0;
    pools.forEach(function (p) { if (p.length % 2 === 1) kOdd++; });
    var budget = kOdd - (kOdd % 2); // 奇偶下限之外、可被消掉的轮空数
    var crossPre = {};              // pi → [[a,b],...]（派出池位置输出）
    var guard = 0;
    while (budget > 0 && guard++ < 64) {
      var oddFlag = pools.map(function (p) { return p.length % 2 === 1; }); // 轮初快照（防同轮级联过度）
      var did = false;
      for (var pi = 0; pi < pools.length && budget > 0; pi++) {
        if (!oddFlag[pi]) continue;
        var pl = plan(pi); // 实时（本轮前面的成交已生效）
        if (!pl.odd || !pl.list.length) continue;
        var wl = pools[pi][0]; // 池战绩（同池同战绩）
        for (var d = -1; d <= 1 && budget > 0; d += 2) {
          var pj = pi + d;
          if (pj < 0 || pj >= pools.length) continue;
          var wj = pools[pj][0];
          if (Math.abs(wl.w - wj.w) + Math.abs(wl.l - wj.l) > 2) continue; // 档距 >1 档 → 不可吸收
          var availJ = pools[pj].filter(function (r) { return !occupied[r.tid]; });
          if (!availJ.length) continue;
          var strong = pi < pj; // 强池派最弱 × 弱侧最强（两边实力差最小化）
          // 与阶段B共用同一取人函数；对方偶数池（派出后变奇 → 下轮顺延）不要求立即全配
          var c = crossPick(pl.list, availJ, strong, availJ.length % 2 === 1);
          if (c) {
            occupied[c.a.tid] = 1; occupied[c.b.tid] = 1;
            (crossPre[pi] = crossPre[pi] || []).push([c.a.tid, c.b.tid]);
            if (c.rest) c.rest.forEach(function (p) { // 联合互配：余量对一并占用+输出（防 plan 兜底重复交手）
              occupied[p[0]] = 1; occupied[p[1]] = 1;
              crossPre[pi].push(p);
            });
            budget--; did = true;
          }
          if (did) break;
        }
      }
      if (!did) break;
    }

    // ===== 阶段B：仍为奇数的池 → 既有字典序回退（奇数池列表相邻交叉 + 换人 + 轮空兜底） =====
    var plans = pools.map(function (_, pi) { return plan(pi); });

    // 交叉组合：档距 ≤1 档（|Δw|+|Δl| ≤ 2）→ 与阶段A共用实力就近取人（强池最弱 × 弱池最强）；
    // 档距 >1 档且无中间池可吸收（如只有 2-0 与 0-2 两奇数池、无 1-1）→ 既有字典序回退
    //（授权例外：跨档对撞；候选序 = 没轮空过优先 → 种子靠后，两池池内严格可配 + 未交手）
    function cross(piA, pjB) {
      var wa = pools[piA][0], wb = pools[pjB][0];
      if (Math.abs(wa.w - wb.w) + Math.abs(wa.l - wb.l) <= 2) {
        var cp = crossPick(plans[piA].list, plans[pjB].list, piA < pjB, true);
        return cp ? [cp.a, cp.b, cp.rest || null] : null;
      }
      var A = plans[piA], B = plans[pjB];
      for (var i = 0; i < 10; i++) {
        var oa = A.at(i);
        if (!oa) continue;
        for (var j = 0; j < 10; j++) {
          var ob = B.at(j);
          if (!ob) continue;
          if (!faced.has(kk(oa.tid, ob.tid))) return [oa, ob];
        }
      }
      return null;
    }

    // 决策（不推送）：奇数池按池序两两交叉，相邻整组不可行 → 顺延；落单池补配一轮 → 仍剩 = 轮空
    var oddIdx = [];
    plans.forEach(function (pl, pi) { if (pl.odd) oddIdx.push(pi); });
    var crossWith = {}; // pi → { pj, pair:[optA,optB] }（只记靠前池，输出时用）
    var byeOpt = {};    // pi → 轮空候选 opt
    var pending = null, singles = [];
    oddIdx.forEach(function (pi) {
      if (pending == null) { pending = pi; return; }
      var c = cross(pending, pi);
      if (c) { crossWith[pending] = { pj: pi, pair: c }; pending = null; }
      else { singles.push(pending); pending = pi; }
    });
    if (pending != null) singles.push(pending);
    while (singles.length) { // 落单池按池序与后续落单池再试（相邻已试者会再失败，代价可忽略）
      var x = singles.shift(), hit = -1, cc = null;
      for (var si = 0; si < singles.length; si++) {
        cc = cross(x, singles[si]);
        if (cc) { hit = si; break; }
      }
      if (hit >= 0) { crossWith[x] = { pj: singles[hit], pair: cc }; singles.splice(hit, 1); }
      else byeOpt[x] = plans[x].at(0);
    }

    // 按池序输出（无交叉时与旧 swisskoPool 的输出顺序逐字节一致）
    var asLater = {};
    Object.keys(crossWith).forEach(function (k) { asLater[crossWith[k].pj] = 1; }); // 靠后池：交叉对已在其伙伴处输出
    plans.forEach(function (pl, pi) {
      function emitPairs(pp) { pp.forEach(function (p) { pushPair(p[0], p[1]); }); }
      if (crossPre[pi]) crossPre[pi].forEach(function (p) { pushPair(p[0], p[1]); }); // 阶段A交叉对（派出池位置）
      if (!pl.odd) { emitPairs(pl.pairs); return; }
      if (asLater[pi]) return;
      var cw = crossWith[pi];
      if (cw) { // 交叉对在靠前池位置输出（替代原轮空位）；靠后池只输出池内对
        pushPair(cw.pair[0].tid, cw.pair[1].tid);
        emitPairs(cw.pair[0].pairs); emitPairs(cw.pair[1].pairs);
        if (cw.pair[2]) emitPairs(cw.pair[2]); // 联合互配的余量对（两池混配）
        return;
      }
      var o = byeOpt[pi];
      if (o) { pushBye(o.tid); emitPairs(o.pairs); return; }
      // 池内严格配对对所有候选都失败（at(0)=null）→ 与旧实现同路：首位候选轮空 + 贪心配对
      var list = pools[pi];
      var byeT = byeCandidates(list)[0].tid;
      pushBye(byeT);
      emitPairs(greedyPairs(list.filter(function (r) { return r.tid !== byeT; }), faced));
    });
  }

  /* ============ 特殊瑞士轮状态徽章（权威口径；ui.js skoState 落点改调此函数） ============
   * cut = {mode:'topN',n} / {mode:'perGroup',k} / null（晋级名额，与 stage.advCut 同源同形）。
   * 返回 {tid:{cls,txt}}；进行中未定 → {cls:'',txt:''}（不打徽章，绝不乐观提前标）。
   * 阶段已结束（st.status==='done'）→ 按最终真实情况（淘汰优先，与 topN 消费口径一致）：
   *   已淘汰 = l≥needL 或（有名额且最终名次 > N）；否则 已晋级 = w≥needW 或（有名额且名次 ≤ N）；
   *   仍未晋级 → 已淘汰（结束态无「进行中」；不允许冻结/沿用旧状态，每次现算随改分重排即时变化）。
   * 阶段进行中 → 数学可达性（宁可晚锁绝不假锁）：
   *   已淘汰 = l≥needL 或（有名额且最好名次 > N）；
   *   已晋级 =（无名额：w≥needW）或（有名额：最坏名次 ≤ N 且 l+剩余轮 < needL）。
   * 名次：cut=perGroup 且分组 → 组内榜；否则全阶段榜（与 advCut/qualBadges 同口径）。
   * 区间分析（swissLocks 同款保守方向，swissko 专用）：剩余轮 = swisskoRounds−1−maxR（冻结队 0，
   * 未生成轮次计入）；主键 pts/wins 区间 [v, v+rem×maxAdd]；同分一律保守（可能压过计入 worst、
   * 不计入 best）→ worstRank ≥ 真实最坏、bestRank ≤ 真实最好。 */
  function swisskoStates(st, cut) {
    var out = {};
    if (!st || st.type !== 'swissko') return out;
    var cfg = st.config || {};
    function num(v, d) { return v != null && v !== '' && !isNaN(Number(v)) ? Number(v) : d; }
    var needW = num(cfg.needWins, 3), needL = num(cfg.needLosses, 3);
    var N = null;
    if (cut && (cut.mode === 'topN' || cut.mode === 'perGroup')) {
      var vN = cut.mode === 'topN' ? cut.n : cut.k;
      if (num(vN, 0) >= 1) N = num(vN, 0);
    }
    var grouped = !!(st.groups && st.groups.length > 1);
    var perG = grouped && cut && cut.mode === 'perGroup';
    var scopes = perG
      ? st.groups.map(function (g, gi) { return { gi: gi, tids: g }; })
      : [{ gi: null, tids: st.teamIds }];
    // 区间上界：单轮主键最大增量（含轮空分防御；cumulative 按 BO≤12 盘分界放宽）
    var winPts = num(cfg.winPts, 1), drawPts = drawPtsOf(st), mp = mapPtsOf(st);
    var cum = cfg.mapPtsMode === 'cumulative';
    var winAdd = winPts + (cum ? 0 : mp.win), drawAdd = drawPts + (cum ? 0 : mp.draw);
    var byePts = num(cfg.byePts, winPts);
    var maxAdd = Math.max(winAdd, drawAdd, byePts);
    if (cum) maxAdd = Math.max(maxAdd, winPts + 12 * (mp.win + mp.draw));
    var isWins = rankByOf(st) === 'wins';
    var R = swisskoRounds(st);
    var maxR = -1;
    (st.matches || []).forEach(function (m) { if (m.round > maxR) maxR = m.round; });
    var rem0 = Math.max(0, R - (maxR + 1));
    var done = st.status === 'done';
    /* 组级 done（问题A）：perGroup 名次在该组打完时即为最终 —— 单组结束、另一组在打时
       立刻对该组套 done 分支（名次>N 一律已淘汰、名次≤N 已晋级），一组结束就刷新，
       不再等整阶段 st.status==='done'（否则组内按名次已被淘汰、但阈值满足（如3胜）的队
       会按进行中阈值口径误标「已晋级」，全部组结束才恢复）。
       非 perGroup（整体名次/无名额）名次依赖全部组的结果 → 仍需整阶段结束；
       该组无场次（未开赛）→ 阈值口径（不打徽章）。 */
    function groupDoneOf(gi) {
      if (done) return true;
      if (!perG || gi == null) return false;
      var any = false, ms = st.matches || [];
      for (var iG = 0; iG < ms.length; iG++) {
        var mG = ms[iG];
        if (mG.group !== gi) continue;
        if (mG.status === 'pending' || mG.status === 'ready') return false;
        any = true;
      }
      return any;
    }
    scopes.forEach(function (sc) {
      var scDone = groupDoneOf(sc.gi);
      var rows = swisskoRows(st, sc.gi);
      function frozen(r) { return r.w >= needW || r.l >= needL; }
      function val(r) { return isWins ? r.w : r.pts; }
      function rem(r) { return frozen(r) ? 0 : rem0; }
      function bestV(r) { return val(r) + rem(r) * maxAdd; }
      rows.forEach(function (r, i) {
        var rank = i + 1, s;
        if (scDone) {
          if (r.l >= needL || (N != null && rank > N)) s = { cls: 'draft', txt: '已淘汰' };
          else if (r.w >= needW || (N != null && rank <= N)) s = { cls: 'ok', txt: '已晋级' };
          else s = { cls: 'draft', txt: '已淘汰' }; // 结束态未晋级即淘汰（无「进行中」）
        } else {
          // 未结束（用户定稿）：按原始设定阈值——满几胜立即「已晋级」、满几败立即「已淘汰」；
          // 名次冲突留到结束时由上面的 done 分支按名次兜底纠正（如3名额4个满胜，第4名结束时判淘汰）
          if (r.l >= needL) s = { cls: 'draft', txt: '已淘汰' };
          else if (r.w >= needW) s = { cls: 'ok', txt: '已晋级' };
          else s = { cls: '', txt: '' }; // 未到阈值 = 不打徽章
        }
        out[r.tid] = s;
      });
    });
    return out;
  }

  /* ---------------- 全员名次排定赛（主干单败/双败 + 按淘汰轮次分档名次桥） ----------------
   * 每轮被淘汰的队伍进入同一档，档内打小型单败排位树，递归把各子轮败者再分档，
   * 直到每个具体名次都有一场决胜；每场预挂 bridge={winPlace,losePlace}，
   * 全部打完后 bridgePlacements 直接给出完整 1~N 名，无需手工建附加赛。 */
  function bridgeTier(sides, lo, tag, roundNo, out, bo) {
    var k = sides.length;
    if (k < 2) return roundNo;
    if (k === 2) {
      var m2 = mkMatch({ round: roundNo, stage: tag, s1: sides[0], s2: sides[1] });
      m2.bridge = { winPlace: lo, losePlace: lo + 1 };
      if (bo) m2.bo = bo;
      out.push(m2);
      return roundNo + 1;
    }
    var tierMs = [], rounds = buildElimRounds(sides, tag, tierMs);
    rounds.forEach(function (rr, ri) {
      var cnt = rr.length;
      rr.forEach(function (m, j) {
        m.round = roundNo + ri;
        m.bridge = { winPlace: lo + j, losePlace: lo + k - cnt + j };
        if (bo) m.bo = bo;
      });
    });
    out.push.apply(out, tierMs);
    roundNo += rounds.length;
    for (var ri2 = 0; ri2 < rounds.length - 1; ri2++) {
      var cnt2 = rounds[ri2].length;
      var sub = rounds[ri2].map(function (m0) { return side(null, m0.id, 'l'); });
      roundNo = bridgeTier(sub, lo + k - cnt2, tag + 'x' + ri2, roundNo, out, bo);
    }
    return roundNo;
  }
  function genBridge(tids, cfg) {
    cfg = cfg || {};
    var mainType = cfg.bridgeMain === 'double' ? 'double' : 'single';
    var mainCfg = Object.assign({}, cfg, { exact: null, exactCross: 0 });
    var main = mainType === 'double' ? genDouble(tids, mainCfg) : genSingle(tids, mainCfg);
    var ms = main.matches, N = tids.length;
    var tiers = [], finalM = null, maxRound = 0;
    ms.forEach(function (m) { if (m.round > maxRound) maxRound = m.round; });
    if (mainType === 'single') {
      var wbs = roundGroups(ms, 'wb');
      if (wbs.length) finalM = wbs[wbs.length - 1][0];
      for (var r = 0; r < wbs.length - 1; r++) {
        tiers.push(wbs[r].map(function (m0) { return side(null, m0.id, 'l'); }));
      }
    } else {
      var gfs = ms.filter(function (m) { return m.stage === 'gf'; });
      if (gfs.length) finalM = gfs[gfs.length - 1];
      roundGroups(ms, 'lb').forEach(function (rg) {
        tiers.push(rg.map(function (m0) { return side(null, m0.id, 'l'); }));
      });
    }
    if (finalM) finalM.bridge = { winPlace: 1, losePlace: 2 };
    // 奇数档把末尾一侧并入上一档，保证每档成对、1~N 名无空档
    for (var ti = tiers.length - 2; ti >= 0; ti--) {
      if (tiers[ti].length % 2 && tiers[ti + 1]) tiers[ti + 1].unshift(tiers[ti].pop());
    }
    var cum = 0, rnd = maxRound + 1;
    tiers.forEach(function (sds, idx) {
      cum += sds.length;
      var lo = N + 1 - cum;
      if (sds.length === 1) {
        var src = sds[0];
        if (src && src.fm) {
          var sm = ms.filter(function (x) { return x.id === src.fm; })[0];
          if (sm) sm.directBridge = lo;
        }
        return;
      }
      rnd = bridgeTier(sds, lo, 'br' + idx, rnd, ms, cfg.bo);
    });
    resolve(ms, null);
    return { matches: ms, size: pow2(N), mainType: mainType };
  }
  function bridgePlacements(stage) {
    var ms = stage.matches || [], n = stage.teamIds.length;
    var places = new Array(n).fill(null);
    ms.forEach(function (m) {
      if (m.status !== 'done' || m.sa == null || m.sb == null) return;
      var w = winnerOf(m), l = w === m.t1 ? m.t2 : m.t1;
      if (m.bridge) {
        if (w && m.bridge.winPlace >= 1 && m.bridge.winPlace <= n) places[m.bridge.winPlace - 1] = w;
        if (l && m.bridge.losePlace >= 1 && m.bridge.losePlace <= n) places[m.bridge.losePlace - 1] = l;
      } else if (m.directBridge && l && m.directBridge >= 1 && m.directBridge <= n) {
        places[m.directBridge - 1] = l;
      }
    });
    var out = places.filter(Boolean), seen = {};
    out.forEach(function (x) { seen[x] = 1; });
    stage.teamIds.forEach(function (x) { if (!seen[x]) out.push(x); });
    return out;
  }

  /* ---------------- 海选漏斗规划（报名 N 队 → 正赛 T 队，自动递归分档） ----------------
   * 每层为分组循环海选（每组 4~8 队，每组前 q 名晋级），贪心选组数使晋级数尽量贴近 T
   * 且严格小于当前人数；重复直到可接入 T 队正赛。纯计算，不改任何现有模板。 */
  function funnelPlan(N, T) {
    N = parseInt(N, 10) || 0;
    T = parseInt(T, 10) || 0;
    if (N < 2 || T < 2 || T > N) return { err: '需满足 报名队数 ≥ 正赛队数 ≥ 2', layers: [] };
    var layers = [], cur = N, guard = 0;
    while (cur > T && guard++ < 12) {
      var maxG = Math.min(8, Math.floor(cur / 2));
      var best = null;
      for (var G = 1; G <= maxG; G++) {
        var size = Math.ceil(cur / G);
        if (size > 8) continue;
        var q = Math.max(1, Math.ceil(T / G));
        if (q >= size) continue;
        var out = G * q;
        if (out >= cur) continue;
        var score = (out - T) * 100 + Math.abs(size - 6) * 10 + G;
        if (!best || score < best.score) best = { groups: G, size: size, q: q, in: cur, out: out, score: score };
      }
      if (!best) break;
      layers.push({ groups: best.groups, size: best.size, q: best.q, in: best.in, out: best.out });
      cur = best.out;
    }
    return { err: null, N: N, T: T, layers: layers, finalIn: cur };
  }

  /* ---------------- 自动编织跨组附加赛（xpi，分组阶段内独立赛区） ----------------
   * 默认相邻组交叉：2 组=A2:B3、B2:A3；G 组=每组第 2 名打下一组第 3 名（循环）。
   * 也可自定义「A2:B3,B2:A3」；席位用 {gr,r} 符号来源，组全部完赛后 resolve 自动填队。
   * 胜者仅作附加赛结果/名次修正，不改原有晋级名额与来源。 */
  function xpiPairsOf(st) {
    var src = String((st.config || {}).xpiPairs || '').trim();
    var groups = st.groups || [];
    var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var raw = [];
    if (src) {
      String(src).split(/[,，;；\s]+/).forEach(function (seg) {
        var mm = seg.match(/^([A-Za-z])\s*(\d+)\s*[:：vsVS\-]\s*([A-Za-z])\s*(\d+)$/);
        if (!mm) return;
        var g1 = letters.toUpperCase().indexOf(mm[1].toUpperCase());
        var g2 = letters.toUpperCase().indexOf(mm[3].toUpperCase());
        raw.push([g1, parseInt(mm[2], 10), g2, parseInt(mm[4], 10)]);
      });
    } else {
      for (var i = 0; i < groups.length; i++) {
        raw.push([i, 2, (i + 1) % groups.length, 3]);
      }
    }
    return raw.filter(function (p) {
      return p[0] >= 0 && p[0] < groups.length && p[2] >= 0 && p[2] < groups.length &&
        p[1] >= 1 && p[1] <= groups[p[0]].length &&
        p[3] >= 1 && p[3] <= groups[p[2]].length &&
        !(p[0] === p[2] && p[1] === p[3]);
    }).map(function (p) {
      return { g1: p[0], r1: p[1], g2: p[2], r2: p[3],
        label: letters[p[0]] + p[1] + ' vs ' + letters[p[2]] + p[3] };
    });
  }
  function buildXpi(st) {
    if (!(st.config && st.config.xpiOn) || !st.groups || st.groups.length < 2) return [];
    return xpiPairsOf(st).map(function (p) {
      var m = mkMatch({
        round: 0, stage: 'xpi',
        s1: { tid: null, fm: null, ft: null, gr: p.g1, r: p.r1 },
        s2: { tid: null, fm: null, ft: null, gr: p.g2, r: p.r2 }
      });
      m.xpi = p.label;
      return m;
    });
  }

  /* ---------------- 精确排名（名次战） ----------------
   * 结构层级自底向上统计真实淘汰数（排除轮空/跳过），推出每个批次的名次区间：
   *   覆盖 5-8 的批次 → 第5名战（4队：R1 两场 + 决胜；第7名战 = R1 负方加赛）
   *   覆盖 5-6 的批次 → 第5名战（1 场）；覆盖 7-8 的独立批次 → 第7名战（1 场）
   * 名次战的双方来源 =「该层比赛的负方」（fm/ft='l'），生成期即可挂接，无需等结果。
   */
  /* ---------------- 精确排名（名次战） ----------------
   * 结构层级自底向上统计真实淘汰数，推出每个批次的名次区间：
   *   批次 [s, s+n-1]（n 为 2 的次幂）→ 为区间内的目标名次构建子签位链：
   *     子轮次（pex）两两配对 → 胜者支/败者支逐层收窄 → 名次战（p+名次）定胜负
   *   例：16 队单败批次 [9,16]：p9 决 9-10、p11 决 11-12、p13 决 13-14、p15 决 15-16
   * 不可用（自动禁勾）：名次不存在 / 批次已被结构直接决定（size=1）/ 批次非 2 的次幂。
   */
  var EXACT_RANKS = [5, 7, 9, 11, 13, 15];
  var EXACT_FLAG = { fifth: 5, seventh: 7, ninth: 9, eleventh: 11, thirteenth: 13, fifteenth: 15 };

  /* ---- 跨组精确排名（总名次 1~4，config.exactCross 开关）----
   * CROSS_RANKS 刻意不进 EXACT_RANKS：组内 buildExactMatches / exactAvail 的 5~15 档
   * 永不消费 1~4（组内名次战结构不变）；flag 复用 config.exact 的 first~fourth 四键
   *（由跨组开关统一置位，无独立勾选框）。 */
  var CROSS_RANKS = [4, 3, 2, 1];
  var CROSS_FLAG = { first: 1, second: 2, third: 3, fourth: 4 };
  function crossFlagName(r) {
    var ks = Object.keys(CROSS_FLAG);
    for (var i = 0; i < ks.length; i++) if (CROSS_FLAG[ks[i]] === r) return ks[i];
    return null;
  }

  function isPow2(n) { return n > 0 && (n & (n - 1)) === 0; }

  /* 结构性空位（生成期判定）：一侧永远拿不出队伍 —— 空槽直连 / 来源场是轮空（负方不存在）/
   * 来源场本身结构性空位。生成期（appendExact/exactAvail dry-run）matches 多为 pending，
   * 轮空 status 尚未落定，必须按结构剔除；否则批次区间与完赛期（applyExactResults 按
   * status 剔除）不一致 → 名次战取错对手、时刻插值越界跨批次（非 2 幂签位的 WB 轮空
   * 经 LB 负方传播成死位，10/14/20 队双败均命中）。 */
  function sideDead(s, byId, seen) {
    if (!s) return true;
    if (s.tid != null) return false;
    if (!s.fm) return true;
    var src = byId[s.fm];
    if (!src) return true;
    if (s.ft === 'l') {
      if (src.status === 'bye' || src.status === 'skipped') return true;
      if (seen[src.id]) return false;
      seen[src.id] = 1;
      return sideDead(src.s1, byId, seen) || sideDead(src.s2, byId, seen);
    }
    return src.status === 'skipped'; // 胜方：仅跳过场无胜者
  }

  /* 淘汰赛批次：每层真实淘汰覆盖的名次区间（自底向上） */
  function exactBatches(stage) {
    var N = stage.teamIds.length;
    var levels;
    if (stage.type === 'single') {
      var wbs = roundGroups(stage.matches, 'wb');
      levels = wbs.slice(0, Math.max(0, wbs.length - 1)); // 排除决赛轮
    } else if (stage.type === 'double') {
      levels = roundGroups(stage.matches, 'lb');
    } else if (stage.type === 'triple') {
      levels = roundGroups(stage.matches, 'lb2');
    } else if (stage.type === 'quad') {
      /* 四败：三败组各轮负方 = 4 负出局，自底向上即最差名次区间（F1/F2/F3 负方在批次之上） */
      levels = roundGroups(stage.matches, 'lb3');
    } else {
      return [];
    }
    var byId = {};
    stage.matches.forEach(function (m) { byId[m.id] = m; });
    var real = levels.map(function (ms) {
      return ms.filter(function (m) {
        if (m.status === 'bye' || m.status === 'skipped') return false;
        if (sideDead(m.s1, byId, {}) || sideDead(m.s2, byId, {})) return false;
        return true;
      });
    });
    var bottom = N;
    var ranges = [];
    for (var i = 0; i < real.length; i++) {
      var c = real[i].length;
      if (c <= 0) { ranges.push(null); continue; }
      ranges.push({ start: bottom - c + 1, end: bottom, size: c, real: real[i] });
      bottom -= c;
    }
    return ranges;
  }

  function memberKey(members) {
    return members.map(function (s) {
      // 跨组席位（gr/r 符号来源）：无 tid/fm，必须带上组号+名次才不会互相撞缓存
      return (s.tid || '') + ':' + (s.fm || '') + ':' + (s.ft || '') +
        ':' + (s.gr == null ? '' : s.gr) + ':' + (s.r == null ? '' : s.r);
    }).join('|');
  }

  /* 批次内为 target 名次构建子签位链（共享子轮次缓存） */
  function chainRanks(cache, out, members, start, size, target) {
    if (size === 2) {
      var dkey = 'd:' + memberKey(members);
      if (cache[dkey]) return;
      var dm = mkMatch({
        round: 0, stage: 'p' + target,
        s1: members[0], s2: members[1],
        exBand: [start, start + 1]
      });
      cache[dkey] = dm; out.push(dm);
      return;
    }
    var mid = start + size / 2 - 1;
    var sub;
    var skey = 's:' + memberKey(members);
    if (cache[skey]) sub = cache[skey];
    else {
      sub = [];
      for (var i = 0; i + 1 < members.length; i += 2) {
        var sm = mkMatch({
          round: 0, stage: 'pex',
          s1: members[i], s2: members[i + 1],
          exBand: [start, start + size - 1]
        });
        sub.push(sm); out.push(sm);
      }
      cache[skey] = sub;
    }
    if (target <= mid) {
      chainRanks(cache, out, sub.map(function (m) { return side(null, m.id, 'w'); }),
        start, size / 2, target);
    } else {
      chainRanks(cache, out, sub.map(function (m) { return side(null, m.id, 'l'); }),
        mid + 1, size / 2, target);
    }
  }

  function buildExactMatches(stage, flags) {
    flags = flags || {};
    var want = EXACT_RANKS.filter(function (r) {
      var k = Object.keys(EXACT_FLAG).filter(function (key) { return EXACT_FLAG[key] === r; })[0];
      return k && flags[k];
    });
    if (!want.length) return [];
    var ranges = exactBatches(stage);
    var out = [];
    var cache = {};
    want.forEach(function (r) {
      var b = null;
      ranges.forEach(function (x) { if (x && x.start <= r && r <= x.end) b = x; });
      if (!b || b.size < 2 || !isPow2(b.size)) return;
      var members = b.real.map(function (m) { return side(null, m.id, 'l'); });
      chainRanks(cache, out, members, b.start, b.size, r);
    });
    return out;
  }

  /* 分组淘汰的组列表（未分组返回 null）：开赛后用 st.groups（与 setExact 逐组重建同源）；
   * 草稿按 Stage.start 同规则（组数钳制 + 种子轮转均分）模拟，保证开赛前后的判定一致 */
  function exactGroupsOf(st) {
    if (!st || st.kind === 'final' || st.type === 'crossover') return null; // 交叉淘汰赛：阶段二单池，阶段一分组不参与名次战
    if (st.groups && st.groups.length > 1) return st.groups;
    if (st.matches && st.matches.length) return null;
    var tids = st.teamIds || [];
    var g = parseInt(st.config && st.config.groups, 10) || 1;
    g = Math.min(g, Math.max(1, Math.floor(tids.length / 2)));
    if (g < 2) return null;
    var out = [];
    for (var i = 0; i < g; i++) out.push([]);
    tids.forEach(function (tid, i) { out[i % g].push(tid); });
    return out;
  }

  /* 各名次是否可精确化（UI 自动禁勾）：
   * 分组阶段逐组判定后取并集——任一组能排出即视为可开（setExact 逐组重建，
   * 排不出的组该名次已由结构直接决定，开与不开都不影响它）；
   * 无分组时按整阶段批次计算；有队伍数据时用 dry-run 结构计算（草稿阶段 matches 为空）。
   * 1~4 名由跨组精确排名决定（crossGate，见 exactAvail 外壳），与组内批次无关。 */
  function exactAvailBase(st) {
    var res = {};
    EXACT_RANKS.forEach(function (r) { res[r] = false; });
    CROSS_RANKS.forEach(function (r) { res[r] = false; });
    if (st && st.type === 'crossover') {
      /* 交叉淘汰赛：名次战只作用于阶段二（淘汰段），阶段一循环段不适用。
         已生成阶段二 → 按其真实签位与场次计算；尚未生成 → 按当前出线估算（crossField）
         做 dry-run，生成时由 genSingle/genDouble/genTriple 的 appendExact 按真实签位落地。 */
      var crA = (st.config && st.config.cross) || {};
      var tyA = crA.elimType === 'double' || crA.elimType === 'triple' ||
        crA.elimType === 'quad' || crA.elimType === 'ladder' ? crA.elimType : 'single';
      var fieldA = crossHasP2(st) ? crossP2(st).teamIds : crossField(st);
      if (!fieldA || fieldA.length < 4) return res;
      var subA = {
        type: tyA, teamIds: fieldA,
        config: Object.assign({}, st.config || {}, { groups: 1, slots: undefined, lb2Order: undefined }),
        matches: crossHasP2(st) ? st.matches.filter(function (m) { return !isP1Match(m); }) : []
      };
      return exactAvailBase(subA);
    }
    if (!st || (st.type !== 'single' && st.type !== 'double' && st.type !== 'triple' && st.type !== 'quad')) return res;
    var tids = st.teamIds || [];
    if (tids.length < 4) return res;
    var gl = exactGroupsOf(st);
    if (gl) {
      var acc = null;
      gl.forEach(function (g, gi) {
        if (g.length < 2) return;
        var sub = {
          type: st.type, teamIds: g,
          config: Object.assign({}, st.config || {}, { groups: 1, slots: undefined, lb2Order: undefined }),
          matches: (st.matches || []).filter(function (m) { return m.group === gi; })
        };
        var a = exactAvailBase(sub);
        if (!acc) acc = a;
        else EXACT_RANKS.forEach(function (r) { if (a[r]) acc[r] = true; });
      });
      if (acc) return acc;
      return res;
    }
    var ranges;
    if (st.matches && st.matches.length) {
      ranges = exactBatches(st);
    } else {
      var gen = st.type === 'single' ? genSingle : st.type === 'double' ? genDouble
        : st.type === 'quad' ? genQuad : genTriple;
      var cfg2 = Object.assign({}, st.config || {}, { exact: null, thirdPlace: false });
      try {
        var dry = gen(tids, cfg2);
        ranges = exactBatches({ type: st.type, teamIds: tids, matches: dry.matches });
      } catch (e) { return res; }
    }
    EXACT_RANKS.forEach(function (r) {
      var b = null;
      ranges.forEach(function (x) { if (x && x.start <= r && r <= x.end) b = x; });
      res[r] = !!b && b.size >= 2 && isPow2(b.size);
    });
    return res;
  }

  /* ---- 跨组精确排名（总名次 1~4）：闸门 / 命中 flag / 场次表 / 定序 ---- */
  /* 显示与生成闸门：淘汰类（single/double/triple/ladder）且分组 >1、非交叉淘汰、非最终阶段 */
  function crossGate(st) {
    if (!st) return false;
    if (st.type !== 'single' && st.type !== 'double' && st.type !== 'triple' && st.type !== 'ladder') return false;
    if (st.kind === 'final') return false;
    var gl = exactGroupsOf(st);
    return !!(gl && gl.length > 1);
  }

  /* 命中要出的名次（flag 复用 config.exact.first~fourth，由跨组开关统一置位）：
   * exactCross 关 / 闸门不过 → 空数组 = 一场都不生成（默认关 = 零影响） */
  function crossWant(st) {
    if (!st || !st.config || !st.config.exactCross) return [];
    if (!crossGate(st)) return [];
    var ex = st.config.exact || {};
    return CROSS_RANKS.filter(function (r) { return ex[crossFlagName(r)]; });
  }

  /* 各名次是否可精确化（外壳）：1~4 只看跨组闸门，5~15 走组内批次 */
  function exactAvail(st) {
    var res = exactAvailBase(st);
    if (crossGate(st)) CROSS_RANKS.forEach(function (r) { res[r] = true; });
    return res;
  }

  /* 3 队单循环 3 场（跨组）：A×B / A×C / B×C，round 恒 0（结构由 fm 链与层深表达） */
  function crossRR(out, seats, stageName, band) {
    [[0, 1], [0, 2], [1, 2]].forEach(function (p) {
      out.push(mkMatch({
        round: 0, stage: stageName,
        s1: seats[p[0]], s2: seats[p[1]],
        exBand: band.slice()
      }));
    });
  }

  /* 跨组精确排名场次表（一次性生成；Stage.start 分组建好后 / setExact 重建时调用）：
   * 2组 = A1×B1（胜1负2）+ A2×B2（胜3负4）
   * 3组 = 冠军单循环 3 场（A1×B1 / A1×C1 / B1×C1，胜场排序，1胜1负按 md→mw→种子）
   *       + 三组第2名单循环 3 场（胜者 = 第4）
   * 4组 = 半决赛 A×C、B×D（交叉）+ 决赛(1/2) + 两负者加赛(3/4)
   * >4组 = 组冠军蛇形播种单败（空位 side(null) → 轮空）+ 决赛(1/2) + 半决赛负者加赛(3/4)
   * 席位 = 符号来源 {gr:组号, r:名次}，组完赛前保持 pending。 */
  function buildCrossMatches(stage) {
    if (!crossWant(stage).length) return [];
    var gl = exactGroupsOf(stage);
    if (!gl || gl.length < 2) return [];
    var n = gl.length;
    var out = [];
    function seat(gr, r) { return { tid: null, fm: null, ft: null, gr: gr, r: r }; }
    if (n === 2) {
      var c2 = {};
      chainRanks(c2, out, [seat(0, 1), seat(1, 1)], 1, 2, 1); // A1×B1 → 1/2
      chainRanks(c2, out, [seat(0, 2), seat(1, 2)], 3, 2, 3); // A2×B2 → 3/4
    } else if (n === 3) {
      crossRR(out, [seat(0, 1), seat(1, 1), seat(2, 1)], 'cx1', [1, 3]);
      crossRR(out, [seat(0, 2), seat(1, 2), seat(2, 2)], 'cx4', [4, 4]);
    } else {
      var size = pow2(n), ord = seedOrder(size);
      var members;
      if (n === 4) {
        // 4 组：半决赛按「交叉」配对 A×C、B×D（不走 seedOrder 的 A×D、B×C）
        members = [seat(0, 1), seat(2, 1), seat(1, 1), seat(3, 1)];
      } else {
        members = ord.map(function (p) { return p <= n ? seat(p - 1, 1) : side(null); }); // 蛇形播种 + 空位轮空
      }
      var cN = {};
      chainRanks(cN, out, members, 1, size, 1); // 决赛 → 1/2
      chainRanks(cN, out, members, 1, size, 3); // 半决赛负者 → 3/4
    }
    out.forEach(function (m) { m.cross = 1; });
    return out;
  }

  /* 跨组循环赛排序：胜场 → 净胜(md) → 盘胜(mw) → 种子（stage.teamIds 序） */
  function rrCrossRank(ms, stage) {
    var stat = {}, order = [];
    ms.forEach(function (m) {
      if (m.status !== 'done') return;
      [m.t1, m.t2].forEach(function (tid) {
        if (!tid || stat[tid]) return;
        stat[tid] = { tid: tid, w: 0, mw: 0, ml: 0, seed: (stage.teamIds || []).indexOf(tid) };
        order.push(tid);
      });
      var w = winnerOf(m);
      if (w && stat[w]) stat[w].w++;
      [m.t1, m.t2].forEach(function (tid) { // 按自身槽位记大分（胜/负方都可能在第1槽）
        if (!tid || !stat[tid]) return;
        stat[tid].mw += (tid === m.t1) ? m.sa : m.sb;
        stat[tid].ml += (tid === m.t1) ? m.sb : m.sa;
      });
    });
    var list = order.map(function (tid) { return stat[tid]; });
    list.sort(function (a, b) {
      if (b.w !== a.w) return b.w - a.w;
      if ((b.mw - b.ml) !== (a.mw - a.ml)) return (b.mw - b.ml) - (a.mw - a.ml);
      if (b.mw !== a.mw) return b.mw - a.mw;
      return a.seed - b.seed;
    });
    return list.map(function (x) { return x.tid; });
  }

  /* 跨组 1~4 名定序：跨组场全部终局才给结果（否则 null = 名次表不动） */
  function crossOrder(stage) {
    var cm = [];
    (stage.matches || []).forEach(function (m) { if (m.cross === 1) cm.push(m); });
    if (!cm.length) return null;
    for (var i = 0; i < cm.length; i++) {
      var s0 = cm[i].status;
      if (s0 !== 'done' && s0 !== 'bye' && s0 !== 'skipped') return null;
    }
    var rr1 = cm.filter(function (m) { return m.stage === 'cx1'; });
    if (rr1.length) { // 3 组：冠军循环定 1~3，第2名循环胜者 = 第4
      var rank = rrCrossRank(rr1, stage);
      var rr4 = cm.filter(function (m) { return m.stage === 'cx4'; });
      var fourth = rr4.length ? rrCrossRank(rr4, stage) : [];
      if (rank.length < 3 || !fourth.length) return null;
      return [rank[0], rank[1], rank[2], fourth[0]];
    }
    var fin = null, cons = null;
    for (var j = 0; j < cm.length; j++) {
      var b = cm[j].exBand;
      if (b && b[0] === 1 && b[1] === 2) fin = cm[j];
      if (b && b[0] === 3 && b[1] === 4) cons = cm[j];
    }
    if (!fin || !cons) return null;
    var w1 = winnerOf(fin), l1 = loserOf(fin), w3 = winnerOf(cons), l3 = loserOf(cons);
    if (!w1 || !l1 || !w3 || !l3) return null;
    return [w1, l1, w3, l3];
  }

  /* 跨组序 1~4 置顶：仅当跨组场全部定出才生效（exactCross 默认关 → 无跨组场 → 原样返回） */
  function crossTopList(stage, list) {
    var ord = null;
    try { ord = crossOrder(stage); } catch (e) { ord = null; }
    if (!ord) return list;
    var out = ord.slice();
    for (var i = 0; i < list.length; i++) if (out.indexOf(list[i]) < 0) out.push(list[i]);
    return out;
  }

  var EXACT_STAGES = { p5: 1, p5r0: 1, p5f: 1, p7: 1, p9: 1, p11: 1, p13: 1, p15: 1, pex: 1,
    p1: 1, p3: 1, cx1: 1, cx4: 1 }; // 尾部四项 = 跨组精确排名场（仅 exactCross 开时生成）
  /* 跨组精确排名场（m.cross === 1）的特有 stage 名：p1/p3（淘汰式 1~2、3~4 决胜场）、
   * cx1/cx4（3 组冠军循环 / 第2名循环）；4 组与 >4 组的半决赛复用 pex（与组内子轮次
   * 共用 stage 名，靠 m.cross 标记区分）——判「是不是跨组场」一律看 m.cross，不看 stage。 */
  var CROSS_STAGES = { p1: 1, p3: 1, cx1: 1, cx4: 1 };


  /* 名次战细化同批名次：
   * 批次成员共享基准时刻 T；最终名次 r 的时刻 = T + (批次末 - bandLo + 1) / (批次大小 + 1)，
   * 保证批内严格有序且与相邻批次（间隔 ≥1）不重叠。band 由已打完的名次战自外向内推导：
   * 中间轮负方 → 下半区间；名次战胜/负方 → 各自名次。 */
  function applyExactResults(stage, stat, base) {
    var ranges = exactBatches(stage);
    var done = stage.matches.filter(function (m) {
      // 跨组场（1~4名）不参与 5~15 的批次带宽插值：由 crossOrder 另行定序
      return m.status === 'done' && EXACT_STAGES[m.stage] && !m.cross;
    });
    if (!done.length) return;
    function bandOf(m) {
      if (m.exBand) return m.exBand;
      var rm = /^p(\d+)$/.exec(m.stage); // 旧数据：无 exBand
      if (rm) return [parseInt(rm[1], 10), parseInt(rm[1], 10) + 1];
      if (m.stage === 'p5r0') {
        var b = null;
        ranges.forEach(function (x) { if (x && x.start <= 5 && x.end >= 5) b = x; });
        if (b) return [b.start, b.end];
      }
      return null;
    }
    // 初始 band = 批次成员
    var band = {}, batch = {};
    ranges.forEach(function (b) {
      if (!b) return;
      b.real.forEach(function (m) {
        var l = loserOf(m);
        if (l && stat[l]) { band[l] = [b.start, b.end]; batch[l] = b; }
      });
    });
    var items = [];
    done.forEach(function (m) {
      var bd = bandOf(m);
      if (!bd) return;
      var w = winnerOf(m), l = loserOf(m);
      if (!w || !l || !stat[w] || !stat[l]) return;
      items.push({ bd: bd, w: w, l: l });
    });
    // 外层（区间大）先处理
    items.sort(function (a, b) { return (b.bd[1] - b.bd[0]) - (a.bd[1] - a.bd[0]); });
    items.forEach(function (x) {
      var lo = x.bd[0], hi = x.bd[1], size = hi - lo + 1;
      if (size === 2) { band[x.w] = [lo, lo]; band[x.l] = [lo + 1, lo + 1]; }
      else {
        var mid = lo + size / 2 - 1;
        band[x.w] = [lo, mid];
        band[x.l] = [mid + 1, hi];
      }
    });
    // 时刻插值（仅触及到的队伍；未打名次战的批次保持结构时刻）
    var touched = {};
    items.forEach(function (x) { touched[x.w] = 1; touched[x.l] = 1; });
    Object.keys(touched).forEach(function (tid) {
      var b = batch[tid];
      if (!b || !stat[tid] || !band[tid]) return;
      var T = base[tid];
      if (T == null || T < 0) T = stat[tid].time;
      var delta = (b.end - band[tid][0] + 1) / (b.size + 1);
      stat[tid].time = T + delta;
    });
  }

  /* 某队赢下 match 后立即连输到底的最差名次（结构模拟）：
   * 用于判定「赢下这场是否已确保门票」。scopeGroup != null 时按该组子签位算组内名次。
   * 其余场次分别按 side1 胜 / side2 胜推进各模拟一次，取更差（并列受对手影响）。 */
  function worstRankAfterWin(stage, match, tid, scopeGroup, win) {
    if (win === undefined) win = true;
    function simOnce(policy) {
      var ms;
      try { ms = JSON.parse(JSON.stringify(stage.matches)); } catch (e) { return null; }
      if (scopeGroup != null) {
        ms = ms.filter(function (m) { return m.group === scopeGroup; });
      }
      var teamIds = (scopeGroup != null && stage.groups && stage.groups[scopeGroup])
        ? stage.groups[scopeGroup].slice()
        : stage.teamIds.slice();
      if (teamIds.indexOf(tid) < 0) return null;
      var clone = {
        type: stage.type, teamIds: teamIds, config: stage.config || {},
        matches: ms, groups: null, manualOrder: null
      };
      var m0 = null;
      for (var i = 0; i < ms.length; i++) if (ms[i].id === match.id) { m0 = ms[i]; break; }
      if (!m0) return null;
      var inM = m0.t1 === tid || m0.t2 === tid;
      if (!inM) {
        // 预览/未定席位的结构推演：把 tid 置入本场（对手取同范围任意其他队）
        if (m0.status === 'done') return null;
        var other = null;
        for (var oi = 0; oi < teamIds.length; oi++) {
          if (teamIds[oi] !== tid) { other = teamIds[oi]; break; }
        }
        if (!other) return null;
        m0.t1 = tid; m0.t2 = other;
        inM = true;
      }
      if (win) {
        if (m0.status === 'bye' || m0.status === 'skipped') return null;
        if (m0.status === 'done' && winnerOf(m0) !== tid) return null; // 已完赛但胜者不是该队
        m0.sa = m0.t1 === tid ? 3 : 1;
        m0.sb = m0.t1 === tid ? 1 : 3;
        m0.status = 'done';
      } else {
        if (m0.status === 'bye' || m0.status === 'skipped') return null;
        // 输局反事实：已完成的场次也覆盖为该队告负（判定「是否已提前上岸」）
        m0.sa = m0.t1 === tid ? 0 : 3;
        m0.sb = m0.t1 === tid ? 3 : 0;
        m0.status = 'done';
      }
      // 重置 m0 之外的场次（保留 m0 及其来源链），让它们按「tid 连输 + policy」重新推演
      var keep = {};
      keep[m0.id] = 1;
      var changed = true;
      while (changed) {
        changed = false;
        for (var a = 0; a < ms.length; a++) {
          var xa = ms[a];
          if (!keep[xa.id]) continue;
          // 收集 m0 的来源祖先（它们的结果决定 m0 的对阵，必须保留）
          var s1f = xa.s1 && xa.s1.fm, s2f = xa.s2 && xa.s2.fm;
          if (s1f && !keep[s1f]) { keep[s1f] = 1; changed = true; }
          if (s2f && !keep[s2f]) { keep[s2f] = 1; changed = true; }
        }
      }
      for (var b = 0; b < ms.length; b++) {
        var xb = ms[b];
        if (keep[xb.id] || xb.id === m0.id) continue;
        if (xb.status === 'done' || xb.status === 'skipped') {
          xb.status = 'pending';
          xb.sa = null; xb.sb = null;
        }
      }
      // 之后 tid 见场就输；其余场次按 policy 推进
      var guard = 0, limit = ms.length * 8 + 60;
      while (guard++ < limit) {
        resolve(ms, null);
        var ready = null;
        for (var j = 0; j < ms.length; j++) if (ms[j].status === 'ready') { ready = ms[j]; break; }
        if (!ready) break;
        if (ready.t1 === tid) { ready.sa = 0; ready.sb = 3; }
        else if (ready.t2 === tid) { ready.sa = 3; ready.sb = 0; }
        else if (policy > 0) { ready.sa = 3; ready.sb = 1; }
        else { ready.sa = 1; ready.sb = 3; }
        ready.status = 'done';
      }
      for (var k = 0; k < ms.length; k++) {
        var s = ms[k].status;
        if (s !== 'done' && s !== 'bye' && s !== 'skipped') return null; // 未能推进到底
      }
      var pl = placements(clone);
      var idx = pl.indexOf(tid);
      return idx >= 0 ? idx + 1 : null;
    }
    var a = simOnce(1), b = simOnce(-1);
    if (a == null) return b;
    if (b == null) return a;
    return Math.max(a, b);
  }

  /* 从当前状态起、该队剩余场次全输时的最差名次（已赛场次原样保留，本场若未打则判负）。
   * 用于「双方是否已提前上岸」判断（晋级线去冗余，V0.30.1） */
  function worstFromNow(stage, tid, scopeGroup) {
    function simOnce(policy) {
      var ms;
      try { ms = JSON.parse(JSON.stringify(stage.matches)); } catch (e) { return null; }
      if (scopeGroup != null) {
        ms = ms.filter(function (m) { return m.group === scopeGroup; });
      }
      var teamIds = (scopeGroup != null && stage.groups && stage.groups[scopeGroup])
        ? stage.groups[scopeGroup].slice()
        : stage.teamIds.slice();
      if (teamIds.indexOf(tid) < 0) return null;
      var clone = {
        type: stage.type, teamIds: teamIds, config: stage.config || {},
        matches: ms, groups: null, manualOrder: null
      };
      var guard = 0, limit = ms.length * 8 + 60;
      while (guard++ < limit) {
        resolve(ms, null);
        var ready = null;
        for (var j = 0; j < ms.length; j++) if (ms[j].status === 'ready') { ready = ms[j]; break; }
        if (!ready) break;
        if (ready.t1 === tid) { ready.sa = 0; ready.sb = 3; }
        else if (ready.t2 === tid) { ready.sa = 3; ready.sb = 0; }
        else if (policy > 0) { ready.sa = 3; ready.sb = 1; }
        else { ready.sa = 1; ready.sb = 3; }
        ready.status = 'done';
      }
      for (var k = 0; k < ms.length; k++) {
        var s = ms[k].status;
        if (s !== 'done' && s !== 'bye' && s !== 'skipped') return null; // 未能推进到底
      }
      var pl = placements(clone);
      var idx = pl.indexOf(tid);
      return idx >= 0 ? idx + 1 : null;
    }
    var a = simOnce(1), b = simOnce(-1);
    if (a == null) return b;
    if (b == null) return a;
    return Math.max(a, b);
  }

  /* 某场比赛的「可能参赛者」集合（结构推演用）：
   * 已定席位取两侧；未定的沿来源场递归到具体队伍（已完赛来源只取胜/负方，自动剪掉被淘汰者）。
   * 预览与未开赛的分组淘汰用它来判定晋级线（V0.30.1）。 */
  function subtreeTeams(stage, m) {
    var out = {}, seen = {};
    function walkMatch(x, d) {
      if (!x || d > 20 || seen[x.id]) return;
      seen[x.id] = 1;
      walkSide(x.s1, d + 1);
      walkSide(x.s2, d + 1);
    }
    function walkSide(s, d) {
      if (!s || d > 20) return;
      if (s.tid) { out[s.tid] = 1; return; }
      if (!s.fm) return;
      var src = null;
      for (var i = 0; i < stage.matches.length; i++) {
        if (stage.matches[i].id === s.fm) { src = stage.matches[i]; break; }
      }
      if (!src) return;
      if (src.status === 'bye') {
        if (s.ft === 'l') return; // 轮空没有负方
        var bv = s.ft === 'a' ? src.t1 : (s.ft === 'b' ? src.t2 : winnerOf(src));
        if (bv) out[bv] = 1;
        return;
      }
      if (src.status === 'done') {
        var v = s.ft === 'l' ? loserOf(src)
          : (s.ft === 'a' ? src.t1 : (s.ft === 'b' ? src.t2 : winnerOf(src)));
        if (v) { out[v] = 1; return; }
      }
      walkMatch(src, d + 1); // 未定 → 继续向来源递归
    }
    walkMatch(m, 0);
    return Object.keys(out);
  }

  /* ---------------- 提前锁定推算（按胜场/积分给出名次区间） ----------------
   * worstRank = 1 + 还可能追平/反超自己的对手数（对自己最不利：平分算输）
   * bestRank  = 1 + 一定在自己前面的对手数（对自己最有利：平分算赢）
   * 胜场口径：worst=已胜场、best=已胜场+剩余场次；积分口径：worst=当前积分、
   * best=当前积分+剩余×单场最大可能得分（result=场分+盘胜分；cumulative 按 BO 张数估上限）。
   * 保守原则：只在数学确定时才判锁定（见 UI 的 lockTint）。 */
  function boMapsOf(bo) {
    if (typeof bo === 'number' && bo >= 1) return Math.min(12, bo);
    var m = /(?:BO|FT)\s*(\d{1,2})/i.exec(String(bo == null ? '' : bo));
    return m ? parseInt(m[1], 10) : 5;
  }

  function remainingOf(stage, tid, rows, through) {
    if (through != null) {
      // 截至第N轮视角（V1.0.0.52）：未来轮（round>through，不论当前状态）+ 该轮内未完赛
      if (stage.type === 'swiss') {
        var rd2 = (stage.config && stage.config.rounds) || 5;
        var pend = 0;
        stage.matches.forEach(function (m) {
          if ((m.t1 === tid || m.t2 === tid) && m.round <= through &&
            (m.status === 'pending' || m.status === 'ready')) pend++;
        });
        return Math.max(0, rd2 - (through + 1)) + pend;
      }
      var n2 = 0;
      stage.matches.forEach(function (m) {
        if (m.t1 !== tid && m.t2 !== tid) return;
        if (m.round > through || m.status === 'pending' || m.status === 'ready') n2++;
      });
      return n2;
    }
    if (stage.type === 'swiss') {
      var rr = null;
      rows.forEach(function (r) { if (r.tid === tid) rr = r; });
      var rounds = (stage.config && stage.config.rounds) || 5;
      return Math.max(0, rounds - (rr ? rr.played : 0));
    }
    var n = 0;
    stage.matches.forEach(function (m) {
      if ((m.t1 === tid || m.t2 === tid) && (m.status === 'pending' || m.status === 'ready')) n++;
    });
    return n;
  }

  /* ---------------- rr 精确锁定：剩余赛程反向推算（有界穷举） ----------------
   * 启用条件：循环赛 + result 积分口径 + 本批队伍剩余场次 ≤ LOCK_MAX_REM + 队伍数 ≤ LOCK_MAX_TEAMS，
   * 任一不满足由 computeLocks 回退积分区间近似（大数据量渲染性能不劣化）。
   * 每场枚举 t1胜 / t2胜 / 平 三种结果（3^N），逐结果算两两「稳压 / 可能互换」关系，
   * 再取跨结果包络：worstRank = max(可能在前的对手数)+1，bestRank = min(一定在前的对手数)+1。
   * 口径与排行引擎一致：单场分 winAdd/drawAdd（rrRows 同款）、rankBy（wins 按胜场）、
   * 同分规则链 chainOf(stage) → 种子序兜底。
   * 可精确判定：base（pts/胜场）、md/mw（大分：未来场次比分按 0..99 界区间，与比分录入框 max=99 一致；
   *   平局大分相同 → md 贡献 0）、h2h（子组内按结果精确累计）、opp（对手分）、winrate、manual、种子序。
   * 对抗性处理：rd/rw 盘分需要每场具体小分、枚举只给胜负 → 乐观/悲观都不当作优势
   *   （worstRank 视为该队输、bestRank 视为该队赢）；双方剩余场次都为 0 时盘分已定 → 精确比较。
   * 结果只可能偏保守：宁可晚锁、绝不假锁（比分超过 99 的脚本录入不在此保证内）。 */
  var LOCK_MAX_REM = 8;      // 精确枚举的剩余场上限（3^8 = 6561 种结果）
  var LOCK_MAX_TEAMS = 32;   // 精确枚举的队伍数上限
  var LOCK_MAX_SCORE = 99;   // 未来场次单场大分差上界（比分录入框 max=99）

  function rrExactLocks(stage, rows, through, isWins) {
    var c = stage.config || {};
    var n = rows.length, i, k;
    if (n < 2 || n > LOCK_MAX_TEAMS || !rows.length || rows[0].tid == null) return null;
    var ids = {};
    for (i = 0; i < n; i++) ids[rows[i].tid] = 1;

    // 未来场次：口径与 remainingOf 完全一致，且双方都在本批 rows 内
    var future = [];
    stage.matches.forEach(function (m) {
      if (!m.t1 || !m.t2 || !ids[m.t1] || !ids[m.t2]) return;
      var fut = through != null
        ? (m.round > through || m.status === 'pending' || m.status === 'ready')
        : (m.status === 'pending' || m.status === 'ready');
      if (fut) future.push(m);
    });
    if (future.length > LOCK_MAX_REM) return null;
    var remOf = {};
    future.forEach(function (m) {
      remOf[m.t1] = (remOf[m.t1] || 0) + 1;
      remOf[m.t2] = (remOf[m.t2] || 0) + 1;
    });
    for (i = 0; i < n; i++) {
      // 每队剩余场次必须与 remainingOf 同口径（枚举范围必须覆盖该队全部未来收益，否则回退近似）
      if ((remOf[rows[i].tid] || 0) !== remainingOf(stage, rows[i].tid, rows, through)) return null;
    }

    // 单场分（rrRows 同款；result 口径下每场结果确定即积分确定）
    var winPts = (c.winPts != null && c.winPts !== '' && !isNaN(Number(c.winPts))) ? Number(c.winPts) : 1;
    var drawPts = drawPtsOf(stage);
    var mp = mapPtsOf(stage);
    var winAdd = winPts + mp.win, drawAdd = drawPts + mp.draw;
    var gainUnit = Math.max(0, winAdd, drawAdd);
    var chain = chainOf(stage);
    var oppModeX = oppModeOf(stage);
    var manual = through != null ? null : (stage.manualOrder || null);

    // 配对比赛表（双循环同对两场 → 数组）：fi=-1 已打（结果固定），fi≥0 未来（按枚举下标取结果）
    function lockPK(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
    var futIdx = {};
    future.forEach(function (m, j) { futIdx[m.id] = j; });
    var pm = {};
    stage.matches.forEach(function (m) {
      if (!m.t1 || !m.t2 || !ids[m.t1] || !ids[m.t2] || futIdx[m.id] != null) return;
      if (m.status !== 'done') return;
      var arr = pm[lockPK(m.t1, m.t2)] || (pm[lockPK(m.t1, m.t2)] = []);
      arr.push({ t1: m.t1, t2: m.t2, fi: -1, win: m.sa > m.sb ? 1 : (m.sa < m.sb ? 2 : 0) });
    });
    future.forEach(function (m, j) {
      var arr = pm[lockPK(m.t1, m.t2)] || (pm[lockPK(m.t1, m.t2)] = []);
      arr.push({ t1: m.t1, t2: m.t2, fi: j, win: 0 });
    });

    var R = rows.map(function (r) {
      var x = {
        tid: r.tid, seed: r.seed || 0, pts: r.pts || 0, w: r.w || 0,
        played: (r.played || 0) + (remOf[r.tid] || 0), rem: remOf[r.tid] || 0,
        md0: (r.mw || 0) - (r.ml || 0), mw0: r.mw || 0,
        rf0: r.rfor || 0, rd0: (r.rfor || 0) - (r.ragainst || 0), faced: {}
      };
      if (r.opp) Object.keys(r.opp).forEach(function (kk2) { x.faced[kk2] = 1; });
      return x;
    });
    var byR = {};
    R.forEach(function (x) { byR[x.tid] = x; });
    future.forEach(function (m) {
      if (byR[m.t1] && byR[m.t2]) { byR[m.t1].faced[m.t2] = 1; byR[m.t2].faced[m.t1] = 1; }
    });

    /* —— 性能：静态对判定与缓存 ——
     * 双方剩余都为 0 且所咨询的规则输入恒定时，两两判定结果与枚举结果无关 → 只算一次。
     * h2h 子组恒定性：子组成员须能确凿通过 h2h 之前的规则 —— 若其中有 rd/rw，则有剩余的
     * 队伍被无条件排除（子组 ⊆ 无剩余队伍 → 值恒定）；否则子组可能随枚举进出 → 不静态。 */
    var anyRem = false;
    R.forEach(function (x) { if (x.rem > 0) anyRem = true; });
    var invOpp = {}, allInvOpp = true; // 每队：所有已打对手都无剩余 → 对手分恒定
    R.forEach(function (x) {
      var ok = true, ks = Object.keys(x.faced);
      for (var q = 0; q < ks.length; q++) { var yq = byR[ks[q]]; if (yq && yq.rem > 0) { ok = false; break; } }
      invOpp[x.tid] = ok;
      if (!ok) allInvOpp = false;
    });
    function pairStatic(T, U) {
      if (T.rem !== 0 || U.rem !== 0) return false;
      if (!anyRem) return true;
      var sawEx = false, hIdx = chain.indexOf('h2h');
      var pre = hIdx < 0 ? chain.length : hIdx;
      for (var q = 0; q < pre; q++) {
        var key = chain[q];
        if (key === 'rd' || key === 'rw') sawEx = true;
        else if (key === 'opp' && !allInvOpp) return false; // 子组成员的对手分可能随他人变动
      }
      if (hIdx >= 0 && !sawEx) return false; // 无 rd/rw 前置 → 子组可能纳入有剩余的队伍
      if (chain.indexOf('opp') >= 0 && (!invOpp[T.tid] || !invOpp[U.tid])) return false;
      return true;
    }
    var pcKind = new Uint8Array(n * n); // 0=未判 1=静态已缓存 2=静态可缓存 3=动态
    var pcT = new Uint8Array(n * n), pcU = new Uint8Array(n * n);
    var sCache = null, hCache = null;   // 每个枚举结果下 h2h 子组/分值缓存（键 k#tid）

    // —— 每个枚举结果下的辅助计算（对手分懒算缓存） ——
    var curFin = null, curOutc = null, oppCache = null;
    function oppOf(x) {
      if (!oppCache) {
        oppCache = {};
        R.forEach(function (y) {
          var vals = [], ks = Object.keys(y.faced);
          for (var q = 0; q < ks.length; q++) { var e = curFin[ks[q]]; if (e) vals.push(e.pts); }
          oppCache[y.tid] = oppScore(vals, oppModeX);
        });
      }
      return oppCache[x.tid];
    }
    function h2hVal(x, S) { // 与 h2hScorer 同口径：胜 +winAdd、平 +drawAdd、负 0
      var sc = 0;
      for (var si = 0; si < S.length; si++) {
        var y = S[si]; if (y.tid === x.tid) continue;
        var arr = pm[lockPK(x.tid, y.tid)];
        if (!arr) continue;
        for (var q = 0; q < arr.length; q++) {
          var e = arr[q];
          var win = e.fi >= 0 ? (curOutc[e.fi] === 0 ? 1 : (curOutc[e.fi] === 1 ? 2 : 0)) : e.win;
          if (win === 0) sc += drawAdd;
          else if (win === (e.t1 === x.tid ? 1 : 2)) sc += winAdd;
        }
      }
      return sc;
    }
    function priorEq(y, fy, T, tf, upto) { // y 与 T 在 base 及 upto 之前各规则上确凿相等
      var by = isWins ? fy.w : fy.pts, bT = isWins ? tf.w : tf.pts;
      if (by !== bT) return false;
      for (var q = 0; q < upto; q++) {
        var key = chain[q];
        if (key === 'md') { if (!(fy.mdLo === fy.mdHi && tf.mdLo === tf.mdHi && fy.mdLo === tf.mdLo)) return false; }
        else if (key === 'mw') { if (!(fy.mwLo === fy.mwHi && tf.mwLo === tf.mwHi && fy.mwLo === tf.mwLo)) return false; }
        else if (key === 'rd' || key === 'rw') {
          if (y.rem !== 0 || T.rem !== 0) return false;
          var v1 = key === 'rd' ? y.rd0 : y.rf0, v2 = key === 'rd' ? T.rd0 : T.rf0;
          if (v1 !== v2) return false;
        }
        else if (key === 'pts') { if (fy.pts !== tf.pts) return false; }
        else if (key === 'wins') { if (fy.w !== tf.w) return false; }
        else if (key === 'opp') { if (oppOf(y) !== oppOf(T)) return false; }
        else if (key === 'winrate') { if ((y.played ? fy.w / y.played : 0) !== (T.played ? tf.w / T.played : 0)) return false; }
        else if (key === 'manual') {
          var m1 = manual && manual[y.tid] != null ? manual[y.tid] : null;
          var m2 = manual && manual[T.tid] != null ? manual[T.tid] : null;
          if (m1 !== m2) return false;
        }
        // 未知规则：引擎跳过 → 不构成约束
      }
      return true;
    }

    var N = future.length, total = Math.pow(3, N);
    var worstCnt = {}, bestCnt = {}; // 跨结果包络：worst 取 max、best 取 min
    R.forEach(function (x) { worstCnt[x.tid] = 0; bestCnt[x.tid] = Infinity; });
    var wTmp = new Array(n), bTmp = new Array(n);

    for (var code = 0; code < total; code++) {
      var outc = new Array(N), dd = code;
      for (i = 0; i < N; i++) { outc[i] = dd % 3; dd = (dd - (dd % 3)) / 3; }
      var fin = {};
      R.forEach(function (x) {
        fin[x.tid] = { pts: x.pts, w: x.w, mdLo: x.md0, mdHi: x.md0, mwLo: x.mw0, mwHi: x.mw0 };
      });
      for (i = 0; i < N; i++) {
        var m = future[i], o = outc[i], fa = fin[m.t1], fb = fin[m.t2];
        if (o === 0) {            // t1 胜：胜方大分差 ∈ [1,99]、负方 ∈ [-99,-1]
          fa.pts += winAdd; fa.w++;
          fa.mdLo += 1; fa.mdHi += LOCK_MAX_SCORE;
          fb.mdLo -= LOCK_MAX_SCORE; fb.mdHi -= 1;
          fa.mwLo += 1; fa.mwHi += LOCK_MAX_SCORE;
          fb.mwHi += LOCK_MAX_SCORE - 1;
        } else if (o === 1) {     // t2 胜
          fb.pts += winAdd; fb.w++;
          fb.mdLo += 1; fb.mdHi += LOCK_MAX_SCORE;
          fa.mdLo -= LOCK_MAX_SCORE; fa.mdHi -= 1;
          fb.mwLo += 1; fb.mwHi += LOCK_MAX_SCORE;
          fa.mwHi += LOCK_MAX_SCORE - 1;
        } else {                  // 平局：积分各 +drawAdd；大分相同 → md 贡献 0
          fa.pts += drawAdd; fb.pts += drawAdd;
          fa.mwHi += LOCK_MAX_SCORE; fb.mwHi += LOCK_MAX_SCORE;
        }
      }
      curFin = fin; curOutc = outc; oppCache = null;
      sCache = {}; hCache = {};
      for (i = 0; i < n; i++) { wTmp[i] = 0; bTmp[i] = 0; }

      // 两两判定一次算出 sureT/sureU，供双方计数共用
      for (var ti = 0; ti < n; ti++) {
        var T = R[ti], tf = fin[T.tid];
        var bT = isWins ? tf.w : tf.pts;
        for (var ui = ti + 1; ui < n; ui++) {
          var U = R[ui], uf = fin[U.tid];
          var bU = isWins ? uf.w : uf.pts;
          var pi = ti * n + ui;
          var sureT = false, sureU = false, decided = false;
          if (pcKind[pi] === 1) { sureT = pcT[pi] === 1; sureU = pcU[pi] === 1; decided = true; } // 静态对 → 复用
          else if (pcKind[pi] === 0) pcKind[pi] = pairStatic(T, U) ? 2 : 3;
          if (bT > bU) { sureT = true; decided = true; }
          else if (bT < bU) { sureU = true; decided = true; }
          for (k = 0; !decided && k < chain.length; k++) {
            var key = chain[k];
            if (key === 'md' || key === 'mw') {
              var loT = key === 'md' ? tf.mdLo : tf.mwLo, hiT = key === 'md' ? tf.mdHi : tf.mwHi;
              var loU = key === 'md' ? uf.mdLo : uf.mwLo, hiU = key === 'md' ? uf.mdHi : uf.mwHi;
              if (loT === hiT && loU === hiU && loT === loU) continue; // 确凿相等 → 下一条
              if (loT > hiU) sureT = true;
              else if (hiT < loU) sureU = true;
              decided = true; // 区间重叠 → 可能互换（对抗性：悲观算输/乐观算赢 → 都不稳）
            } else if (key === 'rd' || key === 'rw') {
              if (T.rem === 0 && U.rem === 0) { // 双方无剩余 → 盘分已定，精确比较
                var vT = key === 'rd' ? T.rd0 : T.rf0, vU = key === 'rd' ? U.rd0 : U.rf0;
                if (vT > vU) { sureT = true; decided = true; }
                else if (vT < vU) { sureU = true; decided = true; }
                continue;
              }
              decided = true; // 对抗性：盘分需每场具体小分、枚举只给胜负 → 双方都不算稳
            } else if (key === 'h2h') {
              var sKey = k + '#' + T.tid;
              var S = sCache[sKey];
              if (!S) {
                S = [];
                for (var xi = 0; xi < n; xi++) {
                  var X = R[xi];
                  if (priorEq(X, fin[X.tid], T, tf, k)) S.push(X);
                }
                sCache[sKey] = S;
              }
              var hT = hCache[sKey];
              if (hT === undefined) { hT = h2hVal(T, S); hCache[sKey] = hT; }
              var hUKey = k + '#' + U.tid;
              var hU = hCache[hUKey];
              if (hU === undefined) { hU = h2hVal(U, S); hCache[hUKey] = hU; }
              if (hT > hU) { sureT = true; decided = true; }
              else if (hT < hU) { sureU = true; decided = true; }
              continue;
            } else if (key === 'pts' || key === 'wins' || key === 'opp' || key === 'winrate') {
              var vT2, vU2;
              if (key === 'pts') { vT2 = tf.pts; vU2 = uf.pts; }
              else if (key === 'wins') { vT2 = tf.w; vU2 = uf.w; }
              else if (key === 'opp') { vT2 = oppOf(T); vU2 = oppOf(U); }
              else { vT2 = T.played ? tf.w / T.played : 0; vU2 = U.played ? uf.w / U.played : 0; }
              if (vT2 > vU2) { sureT = true; decided = true; }
              else if (vT2 < vU2) { sureU = true; decided = true; }
              continue;
            } else if (key === 'manual') {
              var manT = manual && manual[T.tid] != null ? manual[T.tid] : null;
              var manU = manual && manual[U.tid] != null ? manual[U.tid] : null;
              if (manT == null && manU == null) continue;
              if (manT == null) { sureU = true; decided = true; }
              else if (manU == null) { sureT = true; decided = true; }
              else if (manT < manU) { sureT = true; decided = true; }
              else if (manT > manU) { sureU = true; decided = true; }
              continue;
            }
            // 未知规则：引擎跳过 → 继续下一条
          }
          if (!decided) { // 全部并列 → 种子序（组内唯一；跨组同种子 → 保守不判）
            if (T.seed !== U.seed) { if (T.seed < U.seed) sureT = true; else sureU = true; }
          }
          if (pcKind[pi] === 2) { pcT[pi] = sureT ? 1 : 0; pcU[pi] = sureU ? 1 : 0; pcKind[pi] = 1; }
          wTmp[ti] += sureT ? 0 : 1;
          bTmp[ti] += sureU ? 1 : 0;
          wTmp[ui] += sureU ? 0 : 1;
          bTmp[ui] += sureT ? 1 : 0;
        }
      }
      // 取跨结果包络：worst 取该结果下的最大值、best 取最小值
      for (i = 0; i < n; i++) {
        var tid = R[i].tid;
        if (wTmp[i] > worstCnt[tid]) worstCnt[tid] = wTmp[i];
        if (bTmp[i] < bestCnt[tid]) bestCnt[tid] = bTmp[i];
      }
    }

    var out = {};
    R.forEach(function (x) {
      out[x.tid] = {
        worst: isWins ? x.w : x.pts,
        best: isWins ? x.w + x.rem : x.pts + x.rem * gainUnit,
        worstRank: worstCnt[x.tid] + 1,
        bestRank: bestCnt[x.tid] + 1
      };
    });
    return out;
  }

  function computeLocks(stage, rows, through) {
    var c = stage.config || {};
    function num(v, d) { return v != null && v !== '' && !isNaN(Number(v)) ? Number(v) : d; }
    var isWins = rankByOf(stage) === 'wins';
    // rr：剩余赛程有界穷举 → 精确判定；超限/累计口径/口径不一致 → 回退下方积分区间近似
    if (stage.type === 'rr' && c.mapPtsMode !== 'cumulative' && rows && rows.length) {
      var exLocks = rrExactLocks(stage, rows, through, isWins);
      if (exLocks) return exLocks;
    }
    var gainMax;
    if (isWins) {
      gainMax = 1;
    } else if (c.mapPtsMode === 'cumulative') {
      var mm = boMapsOf(stage.bo);
      gainMax = num(c.winPts, 1) + mm * (num(c.mapWinPts, 0) + num(c.mapDrawPts, 0));
    } else {
      gainMax = num(c.winPts, 1) + num(c.mapWinPts, 0);
    }
    var out = {};
    rows.forEach(function (r) {
      var rem = remainingOf(stage, r.tid, rows, through);
      out[r.tid] = isWins
        ? { worst: r.w, best: r.w + rem }
        : { worst: r.pts, best: r.pts + rem * gainMax };
    });
    rows.forEach(function (T) {
      var t = out[T.tid];
      var couldAbove = 0, sureAbove = 0;
      rows.forEach(function (U) {
        if (U.tid === T.tid) return;
        var u = out[U.tid];
        if (u.best >= t.worst) couldAbove++;   // T 最差时 U 可能 ≥ T（平分算输）
        if (u.worst > t.best) sureAbove++;     // T 最好时 U 仍一定在前（平分算赢）
      });
      t.worstRank = couldAbove + 1;
      t.bestRank = sureAbove + 1;
    });
    return out;
  }

  /* ---------------- 名次 ---------------- */
  function cmpStat(a, b) {
    if (b.time !== a.time) return b.time - a.time;
    if (b.wins !== a.wins) return b.wins - a.wins;
    var da = a.mw - a.ml, db = b.mw - b.ml;
    if (db !== da) return db - da;
    if (b.mw !== a.mw) return b.mw - a.mw;
    return a.seed - b.seed;
  }

  /* 系列赛决胜场：从基础场沿 cond.prev 续场链走到实际分出胜负的那一场。
   * 基础场未完 / 续场待打(ready/pending) → null（系列未决：不得提前给冠军或淘汰名次）；
   * 续场 skipped → 上一场已决；续场 done → 继续沿链走（兼容旧版三败多场总决赛）。
   * 四败 F1/F2/F3 的加赛与原场 round 相同，不能按 round 取「最后一场」——必须看续场链。 */
  function seriesDecider(base, matches) {
    if (!base || base.status !== 'done') return null;
    var cur = base;
    for (var guard = 0; guard < 16; guard++) {
      var next = null;
      for (var i = 0; i < matches.length; i++) {
        var m = matches[i];
        if (m.cond && m.cond.prev === cur.id) { next = m; break; }
      }
      if (!next) return cur.status === 'done' ? cur : null;
      if (next.status === 'skipped') return cur.status === 'done' ? cur : null;
      if (next.status === 'done') { cur = next; continue; }
      return null; // ready / pending → 系列赛尚未分出
    }
    return null;
  }

  function elimPlacements(stage) {
    var stat = {};
    stage.teamIds.forEach(function (tid, i) {
      stat[tid] = { tid: tid, seed: i + 1, wins: 0, mw: 0, ml: 0, time: -1 };
    });
    stage.matches.forEach(function (m) {
      if (m.cross) return; // 跨组场不计入组内胜负统计（跨组序由 crossOrder 置顶）
      if (m.status === 'done') {
        var w = winnerOf(m), l = loserOf(m);
        if (w && stat[w]) { stat[w].wins++; stat[w].mw += m.sa; stat[w].ml += m.sb; }
        if (l && stat[l]) { stat[l].mw += m.sb; stat[l].ml += m.sa; }
      }
    });

    // 分级挑战赛·单败与单败同构（链顶场=决赛、逐场淘汰）；双败落到下方 double 分支
    if (stage.type === 'single' ||
      (stage.type === 'ladder' && !stage.matches.some(function (m) { return m.stage === 'lb'; }))) {
      var wbs = stage.matches.filter(function (m) { return m.stage === 'wb'; });
      var maxR = -1;
      wbs.forEach(function (m) { if (m.round > maxR) maxR = m.round; });
      var final = null;
      wbs.forEach(function (m) { if (m.round === maxR) final = m; });
      if (final && final.status === 'done') {
        var ch = winnerOf(final), ru = loserOf(final);
        if (stat[ch]) stat[ch].time = 10000;
        if (stat[ru]) stat[ru].time = maxR;
      }
      wbs.forEach(function (m) {
        if (m.round === maxR || m.status !== 'done') return;
        var l = loserOf(m);
        if (l && stat[l]) stat[l].time = m.round;
      });
      var t3 = null;
      stage.matches.forEach(function (m) { if (m.stage === '3rd') t3 = m; });
      if (t3 && t3.status === 'done') {
        var w3 = winnerOf(t3), l3 = loserOf(t3), semiR = maxR - 1;
        if (stat[w3]) stat[w3].time = semiR + 0.5;
        if (stat[l3]) stat[l3].time = semiR + 0.25;
      }
    } else if (stage.type === 'triple') {
      // 二败组负方（3负出局）按二败组轮次 → 败者组决赛负方 → 总决赛负方（亚军）→ 冠军
      stage.matches.forEach(function (m) {
        if (m.stage !== 'lb2' || m.status !== 'done') return;
        var l = loserOf(m);
        if (l && stat[l]) stat[l].time = m.round + 1;
      });
      var lfBaseT = null, gfBaseT = null;
      stage.matches.forEach(function (m) {
        if (m.stage === 'lf' && m.round === 0) lfBaseT = m;
        if (m.stage === 'gf' && m.round === 0) gfBaseT = m;
      });
      var lfLast = seriesDecider(lfBaseT, stage.matches);
      if (lfLast) { var l3 = loserOf(lfLast); if (l3 && stat[l3]) stat[l3].time = 100; }
      var gfLast = seriesDecider(gfBaseT, stage.matches);
      if (gfLast) {
        var chT = winnerOf(gfLast), ruT = loserOf(gfLast);
        if (chT && stat[chT]) stat[chT].time = 10000;
        if (ruT && stat[ruT]) stat[ruT].time = 200;
      }
    } else if (stage.type === 'quad') {
      // 四败：三败组各轮负方（4 负出局）按轮次 → 挑战链 F1/F2 负方 → F3 负方（亚军）→ 冠军
      stage.matches.forEach(function (m) {
        if (m.stage !== 'lb3' || m.status !== 'done') return;
        var l = loserOf(m);
        if (l && stat[l]) stat[l].time = m.round + 1;
      });
      var qChain = [100, 200, 300]; // F1 负方 → F2 负方 → F3 负方（= 亚军）
      /* 每个主体按整组系列赛判定：基础场(reset 开)或决胜加赛的负方才出局；
       * 加赛待打时系列未决 → 不记任何出局/冠军时刻（防第一场胜者被提前封王）。 */
      stage.matches.forEach(function (m) {
        if (m.stage !== 'gf' || (m.cond && m.cond.prev)) return; // 只从各轮基础场起判
        var dec = seriesDecider(m, stage.matches);
        if (!dec) return;
        var l = loserOf(dec);
        if (l && stat[l]) stat[l].time = qChain[m.round] != null ? qChain[m.round] : 400;
        if (m.round === 2) {
          var chQ = winnerOf(dec), ruQ = loserOf(dec);
          if (chQ && stat[chQ]) stat[chQ].time = 10000;
          if (ruQ && stat[ruQ]) stat[ruQ].time = 300;
        }
      });
    } else { // double
      var gf1 = null, gf2 = null;
      stage.matches.forEach(function (m) {
        if (m.stage === 'gf') gf1 = m;
        if (m.stage === 'gf2') gf2 = m;
      });
      var decided = null;
      if (gf2) {
        if (gf2.status === 'done') decided = gf2;
        else if (gf1 && gf1.status === 'done' && gf2.status === 'skipped') decided = gf1;
      } else if (gf1 && gf1.status === 'done') decided = gf1;
      if (decided) {
        var ch = winnerOf(decided), ru = loserOf(decided);
        if (stat[ch]) stat[ch].time = 10000;
        if (stat[ru]) stat[ru].time = decided.stage === 'gf2' ? 1001 : 1000;
      }
      stage.matches.forEach(function (m) {
        if (m.stage !== 'lb' || m.status !== 'done') return;
        var l = loserOf(m);
        if (l && stat[l]) stat[l].time = m.round + 1;
      });
    }
    // 名次战细化（第5名战/第7名战）：先取基准时刻再插值
    var baseTimes = {};
    Object.keys(stat).forEach(function (k) { baseTimes[k] = stat[k].time; });
    applyExactResults(stage, stat, baseTimes);

    var list = [];
    Object.keys(stat).forEach(function (k) { list.push(stat[k]); });
    // 进行中阶段：尚未淘汰的队伍暂列在已淘汰者之前（已完赛阶段无人为 -1）
    list.forEach(function (x) { if (x.time < 0) x.time = 5000; });
    list.sort(cmpStat);
    // 跨组精确排名：跨组场全部定出 → 跨组序 1~4 置顶（exactCross 默认关 = 无跨组场 = 原样）
    return crossTopList(stage, list.map(function (x) { return x.tid; }));
  }

  /* 总名次（用于晋级 / 展示） */
  function placements(stage) {
    if (stage.type === 'bridge') return bridgePlacements(stage);
    // 交叉淘汰赛：整体名次 = 阶段二淘汰结果；阶段二未生成 → 当前出线序（交叉签位）
    if (stage.type === 'crossover') {
      if (crossHasP2(stage)) return elimPlacements(crossP2(stage));
      return crossField(stage);
    }
    if (stage.type === 'rr') {
      var groups = rrRows(stage);
      var flat = [];
      groups.forEach(function (rows, gi) {
        rows.forEach(function (r, i) {
          flat.push({ tid: r.tid, pts: r.pts, md: r.mw - r.ml, mw: r.mw, group: gi, rank: i });
        });
      });
      var seedIdx = {};
      stage.teamIds.forEach(function (t, i) { seedIdx[t] = i; });
      flat.sort(function (a, b) {
        if (b.pts !== a.pts) return b.pts - a.pts;
        if (b.md !== a.md) return b.md - a.md;
        if (b.mw !== a.mw) return b.mw - a.mw;
        return (seedIdx[a.tid] || 0) - (seedIdx[b.tid] || 0);
      });
      return flat.map(function (x) { return x.tid; });
    }
    if (stage.type === 'swiss' || stage.type === 'swissko') {
      // 出线顺序：胜场优先（3胜组在前）→ 同分规则链 → 种子
      return (stage.type === 'swissko' ? swisskoRows(stage) : swissRows(stage))
        .map(function (r) { return r.tid; });
    }
    // 分组分级挑战赛：整体名次 = 各组组内名次按「名次位外层、组序内层」交错（与 perGroup 交错口径一致）
    if (stage.type === 'ladder' && stage.groups && stage.groups.length > 1) {
      var glL = stage.groups.map(function (g, gi) {
        return elimPlacements(Object.assign({}, stage, {
          matches: (stage.matches || []).filter(function (m) { return m.group === gi; }),
          teamIds: g
        }));
      });
      var maxLenL = 0;
      glL.forEach(function (x) { if (x.length > maxLenL) maxLenL = x.length; });
      var flatL = [];
      for (var riL = 0; riL < maxLenL; riL++) {
        for (var gkL = 0; gkL < glL.length; gkL++) if (glL[gkL][riL]) flatL.push(glL[gkL][riL]);
      }
      return crossTopList(stage, flatL); // 跨组序 1~4 置顶（无跨组场时原样）
    }
    if (stage.type === 'king') return kingPlacements(stage);
    return elimPlacements(stage);
  }

  /* ============ earlyExit（已出线不继续进行）+ 同分加赛（Playoff） ============
   * A earlyExit（st.config.earlyExit，0/1 默认关）：淘汰类阶段（single/double/triple/quad）中，
   *    某场双方都被数学锁定在同一层级（都出线 / 都出局）→ 自动跳过（status='skipped' + ee 标记）。
   *    锁定口径与「晋级线」徽标同源（结构模拟，确定性、非启发式）：
   *      锁定出线 = 输掉本场且之后全输的最差名次 ≤ 名额 N（worstRankAfterWin(win=false)，landed 同款）；
   *      锁定出局 = 赢下本场且之后全赢的最好名次 > N（bestRankIfWinAll，本区新模拟，worstRankAfterWin 镜像）。
   *    名额 N 由 stage.js advCut（下一阶段来源 topN/perGroup）传入；null → 不扫描（保守）。
   *    跳过时按「当前名次高者、并列取种子靠前者」桥接下游席位（fm → 静态 tid，记 _br 供还原）；
   *    cond（条件/系列赛）依赖侧不桥接 → 沿用既有 skipped 置空语义。关闭时零改动（默认关）。
   * B 同分加赛（st.config.tiebreak = {on,bo}，仅 rr 单池；分组 rr 暂不支持）：rr 全部打完且
   *    晋级线两侧（第 N 与第 N+1 名）按现有同分规则链仍并列 → 自动建 stage='tiebreak' 加赛场；
   *    未打完阶段不算 done；加赛按普通循环赛口径并入名次（胜负直接拆并列，仍同分由规则链兜底）。 */

  /* 桥接取值：跳过场次的下游席位（w→skipWin，l→另一队，a/b→对应槽） */
  function eeBridgeTid(m, ft) {
    if (!m || !m.skipWin) return null;
    if (ft === 'w') return m.skipWin;
    if (ft === 'l') return m.t1 === m.skipWin ? m.t2 : m.t1;
    if (ft === 'a') return m.t1 || null;
    if (ft === 'b') return m.t2 || null;
    return null;
  }

  /* 跳过时刻的推进者：当前名次高者（分组按组内淘汰进度表、非分组按全阶段），并列取种子靠前者 */
  function eeBridgeWinner(stage, m) {
    var grouped = stage.kind !== 'final' && ((stage.config && stage.config.groups) || 1) > 1;
    var pl;
    if (grouped && stage.groups && stage.groups[m.group]) {
      var clone = Object.assign({}, stage, {
        matches: stage.matches.filter(function (x) { return x.group === m.group; }),
        teamIds: stage.groups[m.group]
      });
      pl = elimPlacements(clone);
    } else {
      pl = elimPlacements(stage);
    }
    var i1 = pl.indexOf(m.t1), i2 = pl.indexOf(m.t2);
    if (i1 < 0 && i2 < 0) return m.t1 || null;
    if (i1 < 0) return m.t2;
    if (i2 < 0) return m.t1;
    if (i1 !== i2) return i1 < i2 ? m.t1 : m.t2;
    var s1 = stage.teamIds.indexOf(m.t1), s2 = stage.teamIds.indexOf(m.t2);
    return s1 <= s2 ? m.t1 : m.t2;
  }

  /* 桥接自愈：来源不再处于 earlyExit 跳过 → 还原 fm 席位；残留 ee 标记清除（撤销/改分后） */
  function eeHeal(stage) {
    var changed = false;
    var byId = indexById(stage.matches);
    stage.matches.forEach(function (m) {
      if (m.ee && m.status !== 'skipped') { delete m.ee; delete m.skipWin; changed = true; }
      var ss = [m.s1, m.s2];
      for (var i = 0; i < 2; i++) {
        var s = ss[i];
        if (!s || !s._br) continue;
        var src = byId[s._br.fm];
        if (src && src.status === 'skipped' && src.ee && src.skipWin) continue; // 桥接保持跳过时刻结果
        s.tid = null; s.fm = s._br.fm; s.ft = s._br.ft; delete s._br;
        changed = true;
      }
    });
    return changed;
  }

  /* 赢下本场且之后全赢时的最好名次（worstRankAfterWin 的镜像：tid 见场就赢、他人按两种
   * policy 推进，取对 tid 最有利结果；模拟内自愈桥接席位，避免静态席位锁死推进） */
  function bestRankIfWinAll(stage, match, tid, scopeGroup) {
    function simOnce(policy) {
      var ms;
      try { ms = JSON.parse(JSON.stringify(stage.matches)); } catch (e) { return null; }
      if (scopeGroup != null) ms = ms.filter(function (m) { return m.group === scopeGroup; });
      var teamIds = (scopeGroup != null && stage.groups && stage.groups[scopeGroup])
        ? stage.groups[scopeGroup].slice() : stage.teamIds.slice();
      if (teamIds.indexOf(tid) < 0) return null;
      var clone = {
        type: stage.type, teamIds: teamIds, config: stage.config || {}, kind: stage.kind,
        matches: ms, groups: null, manualOrder: null
      };
      var m0 = null;
      for (var i = 0; i < ms.length; i++) if (ms[i].id === match.id) { m0 = ms[i]; break; }
      if (!m0) return null;
      // 桥接席位还原为 fm：来源链（keep 收集）能找到祖先，避免祖先被重置重放导致名次失真
      if (m0.s1 && m0.s1._br) m0.s1 = { tid: m0.s1.tid, fm: m0.s1._br.fm, ft: m0.s1._br.ft };
      if (m0.s2 && m0.s2._br) m0.s2 = { tid: m0.s2.tid, fm: m0.s2._br.fm, ft: m0.s2._br.ft };
      if (!(m0.t1 === tid || m0.t2 === tid)) return null;
      if (m0.status === 'bye' || m0.status === 'skipped') return null;
      if (m0.status === 'done') {
        if (winnerOf(m0) !== tid) return null; // 本场已输 → 「全赢」不再可能
      } else {
        m0.sa = m0.t1 === tid ? 3 : 0;
        m0.sb = m0.t1 === tid ? 0 : 3;
        m0.status = 'done';
      }
      // 保留 m0 的来源祖先（决定对阵链），其余场次重置
      var keep = {};
      keep[m0.id] = 1;
      var changed = true;
      while (changed) {
        changed = false;
        for (var a = 0; a < ms.length; a++) {
          var xa = ms[a];
          if (!keep[xa.id]) continue;
          var s1f = xa.s1 && xa.s1.fm, s2f = xa.s2 && xa.s2.fm;
          if (s1f && !keep[s1f]) { keep[s1f] = 1; changed = true; }
          if (s2f && !keep[s2f]) { keep[s2f] = 1; changed = true; }
        }
      }
      for (var b = 0; b < ms.length; b++) {
        var xb = ms[b];
        if (keep[xb.id] || xb.id === m0.id) continue;
        if (xb.status === 'done' || xb.status === 'skipped') {
          xb.status = 'pending'; xb.sa = null; xb.sb = null;
        }
      }
      // 桥接席位自愈：来源已被重置 → 还原 fm（否则静态席位会锁死模拟推进）
      var bySim = {};
      ms.forEach(function (x) { bySim[x.id] = x; });
      ms.forEach(function (x) {
        [x.s1, x.s2].forEach(function (s) {
          if (!s || !s._br) return;
          var src = bySim[s._br.fm];
          if (src && src.status === 'skipped' && src.ee && src.skipWin) return;
          s.tid = null; s.fm = s._br.fm; s.ft = s._br.ft; delete s._br;
        });
      });
      var guard = 0, limit = ms.length * 8 + 60;
      while (guard++ < limit) {
        resolve(ms, null);
        var ready = null;
        for (var j = 0; j < ms.length; j++) if (ms[j].status === 'ready') { ready = ms[j]; break; }
        if (!ready) break;
        if (ready.t1 === tid) { ready.sa = 3; ready.sb = 0; }
        else if (ready.t2 === tid) { ready.sa = 0; ready.sb = 3; }
        else if (policy > 0) { ready.sa = 3; ready.sb = 1; }
        else { ready.sa = 1; ready.sb = 3; }
        ready.status = 'done';
      }
      for (var k = 0; k < ms.length; k++) {
        var stt = ms[k].status;
        if (stt !== 'done' && stt !== 'bye' && stt !== 'skipped') return null; // 未能推进到底
      }
      var pl = placements(clone);
      var idx = pl.indexOf(tid);
      return idx >= 0 ? idx + 1 : null;
    }
    var a = simOnce(1), b = simOnce(-1);
    if (a == null) return b;
    if (b == null) return a;
    return Math.min(a, b);
  }

  /* 结构模拟用阶段副本：把本场（m0）的 earlyExit 静态桥接席位还原为 fm 引用，
   * 让 worstRankAfterWin 的来源链收集能找到祖先（否则祖先被重置重放、m0 的队伍
   * 会在模拟里「同时出现在两处」，名次失真）。其余场次的桥接保持静态（真实推进结果）。 */
  function eeSimStage(stage, m) {
    if (!m || !((m.s1 && m.s1._br) || (m.s2 && m.s2._br))) return stage;
    function fix(s) {
      if (!s || !s._br) return s;
      return { tid: s.tid, fm: s._br.fm, ft: s._br.ft };
    }
    var mm = Object.assign({}, m, { s1: fix(m.s1), s2: fix(m.s2) });
    return Object.assign({}, stage, {
      matches: stage.matches.map(function (x) { return x.id === m.id ? mm : x; })
    });
  }

  function eeLockedIn(stage, m, tid, scope, N) {
    var r = worstRankAfterWin(eeSimStage(stage, m), m, tid, scope, false); // 输掉本场 + 之后全输的最差名次
    return r != null && r <= N;
  }
  function eeLockedOut(stage, m, tid, scope, N) {
    var r = bestRankIfWinAll(stage, m, tid, scope);
    return r != null && r > N;
  }

  /* 找第一场可跳过场次：双方同层锁定（都出线 / 都出局）；scope 口径与晋级线徽标一致 */
  function eeFindSkippable(stage, cut) {
    var grouped = stage.kind !== 'final' && ((stage.config && stage.config.groups) || 1) > 1;
    var N = cut.mode === 'perGroup' ? cut.k : cut.n;
    if (!(N >= 1)) return null;
    var ms = stage.matches;
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (m.status !== 'ready' || !m.t1 || !m.t2) continue;
      var scope = (grouped && cut.mode === 'perGroup') ? m.group : null;
      if (eeLockedIn(stage, m, m.t1, scope, N) && eeLockedIn(stage, m, m.t2, scope, N)) {
        return { m: m, tier: 'in' };
      }
      if (eeLockedOut(stage, m, m.t1, scope, N) && eeLockedOut(stage, m, m.t2, scope, N)) {
        return { m: m, tier: 'out' };
      }
    }
    return null;
  }

  function eeSkipOne(stage, hit) {
    var m = hit.m;
    m.status = 'skipped';
    m.ee = hit.tier;
    m.skipWin = eeBridgeWinner(stage, m);
    var deps = dependents(stage.matches, m.id);
    for (var i = 0; i < deps.length; i++) {
      var d = deps[i];
      if (d.cond) continue; // 条件/系列赛依赖不桥接 → 由 resolve 按既有 skipped 语义置空
      var ss = [d.s1, d.s2];
      for (var j = 0; j < 2; j++) {
        var s = ss[j];
        if (!s || s.fm !== m.id) continue;
        var tid = eeBridgeTid(m, s.ft);
        if (tid == null) continue;
        s._br = { fm: s.fm, ft: s.ft };
        s.tid = tid; s.fm = null; s.ft = null;
      }
    }
  }

  /* earlyExit 主扫描：自愈 → 反复找可跳场次并跳过（每次跳过后重新 resolve 推进签位） */
  function elimSkipScan(stage, cut) {
    if (!stage || !stage.config || !stage.config.earlyExit) return false;
    var ty = stage.type;
    if (ty !== 'single' && ty !== 'double' && ty !== 'triple' && ty !== 'quad') return false;
    if (!cut || !(cut.n >= 1 || cut.k >= 1)) return false;
    var changed = eeHeal(stage);
    if (changed) resolve(stage.matches, stage);
    var guard = 0;
    while (guard++ < 40) {
      var hit = eeFindSkippable(stage, cut);
      if (!hit) break;
      eeSkipOne(stage, hit);
      changed = true;
      resolve(stage.matches, stage);
    }
    return changed;
  }

  /* rr 同分规则链口径的两行是否全等（基础分 + 链上各条；manual 已人工排定 → 视作已拆） */
  function rrTieEq(stage, a, b) {
    var isWins = rankByOf(stage) === 'wins';
    if ((isWins ? a.w - b.w : a.pts - b.pts) !== 0) return false;
    var chain = chainOf(stage);
    for (var i = 0; i < chain.length; i++) {
      var rule = chain[i];
      if (rule === 'h2h') {
        var sc = rrH2h(stage)([a, b]);
        if (sc && sc[a.tid] != null && sc[b.tid] != null && sc[a.tid] !== sc[b.tid]) return false;
      } else if (rule === 'manual') {
        return false;
      } else {
        var get = TB_GET[rule];
        if (!get) return false; // 未知规则 → 保守不判并列
        if (get(a) !== get(b)) return false;
      }
    }
    return true;
  }

  /* rrRows 同款 h2h 构造（同分判定用） */
  function rrH2h(stage) {
    var c = stage.config || {};
    function num(v, d) { return v != null && v !== '' && !isNaN(Number(v)) ? Number(v) : d; }
    var winPts = num(c.winPts, 1), drawPts = drawPtsOf(stage), mp = mapPtsOf(stage);
    var mode = c.mapPtsMode === 'cumulative' ? 'cumulative' : 'result';
    return h2hScorer(stage,
      winPts + (mode === 'result' ? mp.win : 0),
      drawPts + (mode === 'result' ? mp.draw : 0),
      mp.win, mp.draw, mode);
  }

  function tbHasPair(stage, x, y) {
    return stage.matches.some(function (m) {
      return m.stage === 'tiebreak' &&
        ((m.t1 === x && m.t2 === y) || (m.t1 === y && m.t2 === x));
    });
  }

  /* rr 同分加赛主扫描（stage.js postSubmitScan 在完成判定前调用） */
  function rrTiebreakScan(stage, cut) {
    var cfg = stage.config && stage.config.tiebreak;
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg) || !cfg.on) return false;
    if (stage.type !== 'rr') return false;
    if (stage.groups && stage.groups.length > 1) return false; // 分组 rr 暂不支持（仅单池）
    if (!cut || cut.mode !== 'topN' || !(cut.n >= 1)) return false;
    var N = cut.n;
    var tb = null;
    for (var i = 0; i < stage.matches.length; i++) {
      if (stage.matches[i].stage === 'tiebreak') tb = stage.matches[i];
    }
    var tbPending = !!tb && tb.status !== 'done' && tb.status !== 'bye' && tb.status !== 'skipped';
    function dropTb() {
      if (!tbPending) return false;
      stage.matches = stage.matches.filter(function (x) { return x !== tb; });
      return true;
    }
    var allDone = stage.matches.every(function (m) {
      if (m.stage === 'tiebreak') return true;
      return m.status === 'done' || m.status === 'bye' || m.status === 'skipped';
    });
    if (!allDone) {
      // 上游比分被改 → 加赛条件可能已失效：未完成的加赛场先撤掉（完成态保留为历史结果）
      return dropTb();
    }
    var rows = rrRows(stage)[0] || [];
    var a = rows[N - 1], b = rows[N]; // 第 N 与第 N+1 名（晋级线两侧）
    if (!a || !b) return dropTb();
    if (!rrTieEq(stage, a, b)) return dropTb();
    if (tb) {
      if (!tbPending) return false; // 已完赛：结果已并入名次；仍同分 → 规则链兜底，不再加赛
      var same = (tb.t1 === a.tid && tb.t2 === b.tid) || (tb.t1 === b.tid && tb.t2 === a.tid);
      if (same) return false; // 同对阵未打完 → 等待
      dropTb(); tb = null; tbPending = false; // 阵容变了 → 换人重开
    }
    // 多队同分卡线：优先当前边界对；已打过 → 同分块内找第一对没打过的（链式 A vs B，胜者再 vs C）
    var lo = N - 1, hi = N;
    while (lo > 0 && rrTieEq(stage, rows[lo - 1], rows[lo])) lo--;
    while (hi + 1 < rows.length && rrTieEq(stage, rows[hi], rows[hi + 1])) hi++;
    var pair = null;
    if (!tbHasPair(stage, a.tid, b.tid)) pair = [a, b];
    else {
      for (var p = lo; p <= hi && !pair; p++) {
        for (var q = p + 1; q <= hi; q++) {
          if (!tbHasPair(stage, rows[p].tid, rows[q].tid)) { pair = [rows[p], rows[q]]; break; }
        }
      }
    }
    if (!pair) return false; // 同分组内两两都打过 → 规则链/种子兜底
    var round = 0;
    stage.matches.forEach(function (m) { if (m.round > round) round = m.round; });
    var tm = mkMatch({
      round: round + 1, stage: 'tiebreak', group: 0,
      s1: side(pair[0].tid), s2: side(pair[1].tid)
    });
    tm.bo = parseInt(cfg.bo, 10) || 3;
    stage.matches.push(tm);
    resolve(stage.matches, stage);
    return true;
  }

  /* ---------------- 交叉淘汰赛（crossover）· 两阶段合一 ----------------
   * st.type='crossover'：设置在 st.config.cross = {rrType, groups, elimType, cutK}；
   * 运行时签位在 st.cross = {field:[…]}；st.matches 平铺两阶段比赛。
   * 阶段一 = rr/swiss/swissko（m.stage = 'rr' / 'swiss' / 'tiebreak'），
   * 阶段二 = single/double/triple（其余 stage 标签）→ 用标签区分两段，无需改既有管线。
   * crossP1 / crossP2 把平铺数据还原成既有赛制的「虚拟子阶段」（只读克隆），
   * 榜单 / 对阵图 / 名次 / 扫描全部复用既有函数；写操作后用 crossSyncP1 把阶段一改动写回。 */
  function isP1Match(m) {
    return !!m && (m.stage === 'rr' || m.stage === 'swiss' || m.stage === 'tiebreak');
  }
  function crossHasP2(st) {
    return !!(st && st.cross && Array.isArray(st.cross.field) && st.cross.field.length);
  }
  /* 第一阶段虚拟子阶段：type/榜单按 rrType，config 与 st.config 同源（groups 即 cross.groups） */
  function crossP1(st) {
    var cr = (st && st.config && st.config.cross) || {};
    var ty = cr.rrType === 'swiss' || cr.rrType === 'swissko' ? cr.rrType : 'rr';
    var p = Object.assign({}, st);
    p.type = ty;
    p.config = st.config;
    p.matches = st.matches.filter(isP1Match);
    p._cross = 1;
    return p;
  }
  /* 第二阶段虚拟子阶段：type = elimType（单败/双败/三败/分级挑战赛），单池签位（groups=1），
   * teamIds = 交叉序 field */
  function crossP2(st) {
    var cr = (st && st.config && st.config.cross) || {};
    var ty = cr.elimType === 'double' || cr.elimType === 'triple' ||
      cr.elimType === 'quad' || cr.elimType === 'ladder' ? cr.elimType : 'single';
    var p = Object.assign({}, st);
    p.type = ty;
    p.config = Object.assign({}, st.config, { groups: 1 });
    p.groups = null;
    p.matches = st.matches.filter(function (m) { return !isP1Match(m); });
    p.teamIds = (st.cross && st.cross.field) || [];
    p._cross = 2;
    return p;
  }
  /* 阶段一改动写回：阶段一比赛在前、阶段二在后（生成顺序同此） */
  function crossSyncP1(st, p1) {
    if (!st || !p1 || p1.matches === st.matches) return;
    var p2 = st.matches.filter(function (m) { return !isP1Match(m); });
    st.matches = p1.matches.concat(p2);
    if (p1.swissPlan !== st.swissPlan) st.swissPlan = p1.swissPlan || null; // 计划消费/过滤写回
  }
  /* 阶段一是否全部结束（含轮空/跳过）；一场比赛都没有 → false */
  function crossPhase1Done(st) {
    if (!st || !st.matches) return false;
    var any = false;
    for (var i = 0; i < st.matches.length; i++) {
      var m = st.matches[i];
      if (!isP1Match(m)) continue;
      any = true;
      var s = m.status;
      if (s !== 'done' && s !== 'bye' && s !== 'skipped') return false;
    }
    return any;
  }
  /* 阶段二是否已开赛（有结果/已跳过）：决定能否自动重建签位与「重新生成」按钮可用性 */
  function crossP2Started(st) {
    if (!crossHasP2(st)) return false;
    return st.matches.some(function (m) {
      return !isP1Match(m) && (m.status === 'done' || m.status === 'bye' || m.status === 'skipped');
    });
  }
  /* 阶段一出线序（= 阶段二种子序）：每组前 K（K = cross.cutK，默认 2），
   * 名次位外层、组序内层 → [A1,B1,…,D1, A2,B2,…,D2]。
   * 淘汰签位的 seedOrder 镜像会把它落成交叉对阵：
   *   2 组 → A1vB2 / B1vA2；4 组 → A1vD2 / B1vC2 / C1vB2 / D1vA2。 */
  function crossField(st) {
    var cr = (st && st.config && st.config.cross) || {};
    var K = parseInt(cr.cutK, 10);
    if (!(K >= 1)) K = 2;
    if (K > 16) K = 16;
    var p1 = crossP1(st);
    /* 草稿（阶段一组尚未生成）按 start 同规则估算分组（种子轮转均分，swissko/最终阶段单池），
       保证出线估算（入场方式/名次战可用性/预览）与开赛后的交叉签位同口径 */
    /* swissko 分组放开（组内闭环口径）：分组数同样按 cross.groups 估算，与 rr/swiss 同源 */
    if ((!p1.groups || !p1.groups.length) && st.kind !== 'final') {
      var gEst = parseInt(cr.groups, 10) || 1;
      if (gEst < 1) gEst = 1;
      if (gEst > 16) gEst = 16;
      if (gEst > 1) {
        var tEst = st.teamIds || [];
        var gsEst = [];
        for (var iEst = 0; iEst < gEst; iEst++) gsEst.push([]);
        tEst.forEach(function (tid, iX) { gsEst[iX % gEst].push(tid); });
        p1.groups = gsEst;
      }
    }
    var rowsG = null;
    try {
      if (p1.type === 'swissko') {
        // swissko 分组放开：分组 >1 → 逐组取组内名次（组内闭环，agent-32 口径），单池保持旧序
        rowsG = (p1.groups && p1.groups.length > 1)
          ? p1.groups.map(function (g, gi) { return swisskoRows(p1, gi); })
          : [swisskoRows(p1)];
      } else if (p1.type === 'swiss') {
        rowsG = (p1.groups && p1.groups.length > 1)
          ? p1.groups.map(function (g, gi) { return swissRows(p1, gi); })
          : [swissRows(p1, null)];
      } else rowsG = rrRows(p1);
    } catch (e) { rowsG = null; }
    if (!rowsG || !rowsG.length) return [];
    var out = [];
    for (var r = 0; r < K; r++) {
      for (var g = 0; g < rowsG.length; g++) {
        var row = rowsG[g] && rowsG[g][r];
        if (row && row.tid) out.push(row.tid);
      }
    }
    return out;
  }

  /* ---------------- 通用 ---------------- */
  function stageDone(stage) {
    if (!stage.matches.length) return false;
    for (var i = 0; i < stage.matches.length; i++) {
      var s = stage.matches[i].status;
      if (s !== 'done' && s !== 'bye' && s !== 'skipped') return false;
    }
    return true;
  }

  function progress(stage) {
    var total = stage.matches.length, done = 0;
    for (var i = 0; i < stage.matches.length; i++) {
      var s = stage.matches[i].status;
      if (s === 'done' || s === 'bye' || s === 'skipped') done++;
    }
    return { done: done, total: total };
  }

  function nextRoundIndex(stage) {
    var maxR = -1;
    stage.matches.forEach(function (m) { if (m.round > maxR) maxR = m.round; });
    return maxR + 1;
  }

  function findMatch(stage, mid) {
    for (var i = 0; i < stage.matches.length; i++) if (stage.matches[i].id === mid) return stage.matches[i];
    return null;
  }

  /* ---- 赛前抽签：种子分层蛇形分组（点子A，纯计算） ----
     种子序每行 gCount 支交替方向蛇形落入 A、B、… 组：
     16 队 4 组 → A=1,8,9,16 / B=2,7,10,15 / C=3,6,11,14 / D=4,5,12,13。
     组数钳 1~16（与 Stage.autoGroups 同口径）；不修改入参，返回新数组。 */
  function snakeGroups(teamIds, gCount) {
    gCount = Math.min(16, Math.max(1, parseInt(gCount, 10) || 1));
    var groups = [];
    for (var i = 0; i < gCount; i++) groups.push([]);
    (teamIds || []).forEach(function (tid, i) {
      var pos = i % gCount;
      var gi = Math.floor(i / gCount) % 2 ? gCount - 1 - pos : pos; // 偶数行正序、奇数行倒序
      groups[gi].push(tid);
    });
    return groups;
  }

  /* ---- 爆冷指数（点子B，纯计算）：实际名次 − 种子位（同空间逐位比较） ----
     负 = 高于预期（黑马）、正 = 低于预期（坠落）、0 = 符合预期。
     rankTids = 榜上名次序（该榜口径：组内榜=组内名次、单池榜=总名次），
     seedTids = 同空间种子序；任一侧没有该队 → null（调用方隐藏）。 */
  function upsetOf(rankTids, seedTids, tid) {
    var ri = (rankTids || []).indexOf(tid);
    var si = (seedTids || []).indexOf(tid);
    if (ri < 0 || si < 0) return null;
    return { rank: ri + 1, seed: si + 1, diff: (ri + 1) - (si + 1) };
  }

  /* ================= 实验室开放式自定义（st.lab === 1 时 opt-in，既有引擎零改动） =================
   * 两种模式：
   *   entries：双败入口槽位拖拽 —— 队伍可放到 WB/LB 各轮入口与决赛等待位；
   *            未绑定槽位由上游胜/负方或败者掉落队列自动填充，最终汇入 GF。
   *   rrExtra：单循环 + 指定种子与对手的额外加赛轮次，按正式比赛口径计分。
   * 仅生成显式比赛列表，复用 FT.resolve / Stage.submit / 现有榜单与录分通路。 */
  var LAB_PORTS = [
    { key: 'W1a', label: '胜者组首轮 · 席位 1', side: 'wb' },
    { key: 'W1b', label: '胜者组首轮 · 席位 2', side: 'wb' },
    { key: 'W2a', label: '胜者组首轮 · 席位 3', side: 'wb' },
    { key: 'W2b', label: '胜者组首轮 · 席位 4', side: 'wb' },
    { key: 'WF', label: '胜者组决赛 · 等待位', side: 'wb' },
    { key: 'L1a', label: '败者组首轮 · 席位 1', side: 'lb' },
    { key: 'L1b', label: '败者组首轮 · 席位 2', side: 'lb' },
    { key: 'L2', label: '败者组第 2 轮 · 等待位', side: 'lb' },
    { key: 'L3', label: '败者组第 3 轮 · 等待位', side: 'lb' },
    { key: 'LF', label: '败者组决赛 · 等待位', side: 'lb' },
    { key: 'W3a', label: '胜者组首轮 · 席位 5', side: 'wb' },
    { key: 'W3b', label: '胜者组首轮 · 席位 6', side: 'wb' },
    { key: 'W4a', label: '胜者组首轮 · 席位 7', side: 'wb' },
    { key: 'W4b', label: '胜者组首轮 · 席位 8', side: 'wb' }
  ];
  var LAB_DOUBLE_KEYS = ['W1a', 'W1b', 'W2a', 'W2b', 'WF', 'L1a', 'L1b', 'L2', 'L3', 'LF'];
  var LAB_SINGLE_KEYS = ['W1a', 'W1b', 'W2a', 'W2b', 'W3a', 'W3b', 'W4a', 'W4b', 'WF'];
  var LAB_TQ_KEYS = ['W1a', 'W1b', 'W2a', 'W2b', 'WF', 'L1a', 'L1b'];
  /* 各淘汰赛制开放的入口槽：单败无败者组；三/四败仅开放首层入口（更深层由稳定引擎接续） */
  function labPortsOf(type) {
    var keys = type === 'single' ? LAB_SINGLE_KEYS
      : (type === 'triple' || type === 'quad') ? LAB_TQ_KEYS : LAB_DOUBLE_KEYS;
    return LAB_PORTS.filter(function (p) { return keys.indexOf(p.key) >= 0; });
  }
  function labDefaultEntries(tids, type) {
    var E = {}, n = (tids || []).length;
    var defKeys = type === 'single' ? ['W1a', 'W1b', 'W2a', 'W2b', 'W3a', 'W3b', 'W4a', 'W4b', 'WF']
      : type === 'triple' || type === 'quad' ? ['W1a', 'W1b', 'W2a', 'W2b', 'L1a', 'L1b']
        : ['W1a', 'W1b', 'W2a', 'W2b', 'L1a', 'L1b', 'L2', 'L3'];
    defKeys.forEach(function (k, i) { if (i < n) E[k] = tids[i]; });
    return E;
  }
  function labValidateEntries(tids, E, type) {
    E = E || {};
    var ports = labPortsOf(type), validKeys = {};
    ports.forEach(function (p) { validKeys[p.key] = 1; });
    if ((tids || []).length > ports.length) {
      return '队伍数 ' + (tids || []).length + ' 超过本赛制实验室入口槽上限（' + ports.length + ' 槽）';
    }
    var seen = {}, cnt = 0;
    var keys = Object.keys(E);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], tid = E[k];
      if (!tid) continue;
      if (!validKeys[k]) return '未知入口槽位：' + k;
      if ((tids || []).indexOf(tid) < 0) return '入口槽位 ' + k + ' 绑定了非本阶段队伍';
      if (seen[tid]) return '队伍 ' + tid + ' 被重复绑定到多个入口';
      seen[tid] = 1; cnt++;
    }
    if (cnt !== (tids || []).length) return '每支队伍都必须恰好绑定一个入口（已绑定 ' + cnt + '/' + (tids || []).length + '）';
    if (type !== 'single' && E.WF && E.W1a && E.W1b && E.W2a && E.W2b) {
      return '胜者组决赛等待位与两场首轮同时满员会让胜者无席位，需留一个首轮轮空位';
    }
    // 校验增强：同轮两场首轮不得出现完全相同的两队对位
    var prs = [['W1a', 'W1b'], ['W2a', 'W2b'], ['W3a', 'W3b'], ['W4a', 'W4b']];
    var seenPairs = {};
    for (var pi = 0; pi < prs.length; pi++) {
      var x = E[prs[pi][0]], y = E[prs[pi][1]];
      if (!x || !y) continue;
      var key = x < y ? x + '|' + y : y + '|' + x;
      if (seenPairs[key]) return '首轮出现重复对阵（同两队在不同席位对打两次），请调整入口';
      seenPairs[key] = 1;
    }
    return '';
  }
  /* 新点子6 + 优化3：自定义赛制规则体检（轮空均衡 / 过早重逢 / 等待位强度 / 场次偏少） */
  function labAudit(st) {
    var out = [];
    var cfg = (st && st.config) || {}, E = cfg.labEntries || {}, tids = (st && st.teamIds) || [];
    var type = (st && st.type) || 'double', mode = cfg.labMode || 'entries';
    var add = function (lv, txt) { out.push({ level: lv, text: txt }); };
    if (mode === 'rrExtra') {
      var pairs = Array.isArray(cfg.labExtraPairs) ? cfg.labExtraPairs : [];
      var ord = labRRBaseOrder(st);
      if (!pairs.length) add('warn', '尚未设置任何加赛对，当前与标准单循环完全一致');
      pairs.forEach(function (p, i) {
        if (ord.length && Math.abs(ord.indexOf(p.t1) - ord.indexOf(p.t2)) !== 1) {
          add('err', '加赛 ' + (i + 1) + ' 不是基础名次相邻种子，可能越级改变前面名次');
        }
      });
      var loads = {};
      pairs.forEach(function (p) { loads[p.t1] = (loads[p.t1] || 0) + 1; loads[p.t2] = (loads[p.t2] || 0) + 1; });
      var ks = Object.keys(loads);
      if (ks.length) {
        var lo = 1e9, hi = 0;
        ks.forEach(function (k) { lo = Math.min(lo, loads[k]); hi = Math.max(hi, loads[k]); });
        if (hi - lo >= 2) add('warn', '有队伍被安排 ' + hi + ' 场加赛、部分仅 ' + lo + ' 场，场次差距较大');
      }
      add('ok', '加轮按正式比赛计入积分榜、胜场与晋级，并只允许基础名次相邻对阵');
      return out;
    }
    if (type === 'triple' || type === 'quad') {
      var lbT = ['L1a', 'L1b'].map(function (k) { return E[k]; }).filter(Boolean);
      add('ok', (type === 'triple' ? '三败' : '四败') + '实验室入口复用稳定引擎：深层败者组自动接续');
      if (lbT.length && lbT.length !== tids.length - FT.pow2(tids.length) / 2) {
        add('warn', '直入败者组 ' + lbT.length + ' 队与当前队数所需的 ' + (tids.length - FT.pow2(tids.length) / 2) +
          ' 队不一致，将退回「胜者组轮空」模式');
      }
      return out;
    }
    var err = labValidateEntries(tids, E, type);
    if (err) { add('err', err); return out; }
    var ms;
    try { ms = genLabEntries(tids, E, type, cfg.labDropOrder); }
    catch (e2) { add('err', '无法形成完整对阵路径：' + e2.message); return out; }
    // 场次分布（静态出场次数）
    var cnt = {}, pairCnt = {}, mx = 0, mn = 1e9;
    tids.forEach(function (tid) { cnt[tid] = 0; });
    ms.forEach(function (m) {
      if (m.t1) cnt[m.t1] = (cnt[m.t1] || 0) + 1;
      if (m.t2) cnt[m.t2] = (cnt[m.t2] || 0) + 1;
      if (m.t1 && m.t2) {
        var k2 = m.t1 < m.t2 ? m.t1 + '|' + m.t2 : m.t2 + '|' + m.t1;
        pairCnt[k2] = (pairCnt[k2] || 0) + 1;
      }
    });
    tids.forEach(function (tid) { mx = Math.max(mx, cnt[tid] || 0); mn = Math.min(mn, cnt[tid] || 0); });
    var gap = mx - mn;
    if (gap >= 2) add('warn', '各队保底出场次数相差 ' + gap + ' 场（最多 ' + mx + ' / 最少 ' + mn + '），轮空或等待位分布略不均');
    else add('ok', '各队出场次数均衡（最多 ' + mx + ' / 最少 ' + mn + ' 场）');
    var dups = Object.keys(pairCnt).filter(function (k) { return pairCnt[k] > 1; });
    if (dups.length) add('warn', '有 ' + dups.length + ' 组对阵会重复相遇，建议检查入口与掉落顺序');
    else add('ok', '骨架内无重复对阵');
    // 等待位强度：WF/LF 放了靠前种子（种子序 = teamIds 顺序）
    ['WF', 'LF'].forEach(function (k) {
      if (!E[k]) return;
      var rk = tids.indexOf(E[k]) + 1;
      if (rk > 0 && rk <= Math.max(2, Math.floor(tids.length / 3))) {
        add('warn', '靠前种子（第 ' + rk + ' 号）直接放在「' + (k === 'WF' ? '胜者组决赛' : '败者组决赛') +
          '等待位」，可能让该队赛程过轻、优势偏大');
      }
    });
    var wbBye = ['W1a', 'W1b', 'W2a', 'W2b'].filter(function (k) { return !E[k]; }).length;
    var lbWait = ['L1a', 'L1b', 'L2', 'L3', 'LF'].filter(function (k) { return E[k]; }).length;
    add('ok', '胜者组首轮轮空 ' + wbBye + ' 席，败者组自定义等待/直入 ' + lbWait + ' 席；共生成 ' + ms.length + ' 场骨架比赛');
    return out;
  }
  function genLabEntries(tids, E, type, dropOrder) {
    type = type || 'double';
    var err = labValidateEntries(tids, E, type);
    if (err) throw new Error(err);
    var ms = [];
    function add(stage, s1, s2, round) {
      var m = mkMatch({ round: round, stage: stage, s1: s1, s2: s2 });
      ms.push(m); return m;
    }
    function port(key) { return E[key] ? side(E[key]) : null; }

    if (type === 'single') {
      /* 单败：首轮各入口对打（单席自动轮空），WF 等待位优先直达末轮，逐级汇聚到决赛 */
      var first = [];
      if (E.WF) first.push(port('WF'));
      [['W1a', 'W1b'], ['W2a', 'W2b'], ['W3a', 'W3b'], ['W4a', 'W4b']].forEach(function (pr) {
        var a = E[pr[0]] ? port(pr[0]) : null, b = E[pr[1]] ? port(pr[1]) : null;
        if (a && b) { var mm0 = add('wb', a, b, 0); first.push(side(null, mm0.id, 'w')); }
        else if (a || b) first.push(a || b);
      });
      var rd = 0;
      while (first.length > 2) {
        var nx = [];
        for (var ii = 0; ii < first.length; ii += 2) {
          if (first[ii + 1]) { var mm = add('wb', first[ii], first[ii + 1], rd); nx.push(side(null, mm.id, 'w')); }
          else nx.push(first[ii]);
        }
        first = nx; rd++;
      }
      if (first.length !== 2) throw new Error('当前入口配置无法形成完整的决赛路径');
      add('gf', first[0], first[1], rd);
      resolve(ms, null);
      return ms;
    }

    /* 胜者组：两场首轮（可只开一场，另一场轮空直通 WF） */
    var w1w = null, w1l = null, w2w = null, w2l = null;
    if (E.W1a || E.W1b) {
      var a = port('W1a'), b = port('W1b');
      if (a && b) { var m1 = add('wb', a, b, 0); w1w = side(null, m1.id, 'w'); w1l = side(null, m1.id, 'l'); }
      else w1w = a || b;
    }
    if (E.W2a || E.W2b) {
      var c = port('W2a'), d = port('W2b');
      if (c && d) { var m2 = add('wb', c, d, 0); w2w = side(null, m2.id, 'w'); w2l = side(null, m2.id, 'l'); }
      else w2w = c || d;
    }
    var wfA = w1w, wfB = w2w, wfp = port('WF');
    if (wfp) { if (!wfA) wfA = wfp; else wfB = wfp; }
    var wfw, wfl = null;
    if (wfA && wfB) { var wf = add('wb', wfA, wfB, 1); wfw = side(null, wf.id, 'w'); wfl = side(null, wf.id, 'l'); }
    else wfw = wfA || wfB;

    /* 败者掉落队列：胜者组首轮败者补入败者组空席；顺序可选 顺位/逆序/按种子 */
    var drops = [w1l, w2l].filter(Boolean);
    if (dropOrder === 'rev') drops.reverse();
    else if (dropOrder === 'seed') {
      drops.sort(function (a, b) {
        var ia = a.tid ? (tids || []).indexOf(a.tid) : 999;
        var ib = b.tid ? (tids || []).indexOf(b.tid) : 999;
        return ia - ib;
      });
    }
    var di = 0;
    function nextDrop() { return di < drops.length ? drops[di++] : null; }

    var l1a = port('L1a') || nextDrop(), l1b = port('L1b') || nextDrop(), l1w;
    if (l1a && l1b) { var l1 = add('lb', l1a, l1b, 2); l1w = side(null, l1.id, 'w'); }
    else l1w = l1a || l1b;
    var l2b = port('L2') || nextDrop(), l2w;
    if (l1w && l2b) { var l2m = add('lb', l1w, l2b, 3); l2w = side(null, l2m.id, 'w'); }
    else l2w = l1w || l2b;
    var l3b = port('L3') || nextDrop(), l3w;
    if (l2w && l3b) { var l3m = add('lb', l2w, l3b, 4); l3w = side(null, l3m.id, 'w'); }
    else l3w = l2w || l3b;
    var lfb = port('LF') || wfl, lfw;
    if (l3w && lfb) { var lfm = add('lb', l3w, lfb, 5); lfw = side(null, lfm.id, 'w'); }
    else lfw = l3w || lfb;

    if (!wfw || !lfw) throw new Error('当前入口配置无法形成完整的胜者组/败者组决赛路径');
    add('gf', wfw, lfw, 0);
    resolve(ms, null);
    return ms;
  }
  /* 基础单循环（不含加赛）的积分榜名次序：实验室加轮只允许相邻种子对打 */
  function labRRBaseOrder(st) {
    var baseMs = genRR(Object.assign({}, st, { matches: [] }));
    var virt = Object.assign({}, st, { matches: baseMs });
    var rows = (rrRows(virt)[0]) || [];
    return rows.map(function (r) { return r.tid; });
  }
  function labValidateRR(tids, pairs, baseOrder) {
    pairs = Array.isArray(pairs) ? pairs : [];
    var pos = null;
    if (Array.isArray(baseOrder) && baseOrder.length > 1) {
      pos = {};
      baseOrder.forEach(function (tid, i) { pos[tid] = i; });
    }
    for (var i = 0; i < pairs.length; i++) {
      var p = pairs[i];
      if (!p || (tids || []).indexOf(p.t1) < 0 || (tids || []).indexOf(p.t2) < 0) return '加赛第 ' + (i + 1) + ' 对含非本阶段队伍';
      if (p.t1 === p.t2) return '加赛第 ' + (i + 1) + ' 对不能同队对打';
      if (pos) {
        var a = pos[p.t1], b = pos[p.t2];
        if (a == null || b == null) return '加赛第 ' + (i + 1) + ' 对含非本阶段队伍';
        if (Math.abs(a - b) !== 1) {
          return '加赛第 ' + (i + 1) + ' 对不是基础名次相邻种子（第 ' + (a + 1) + ' 名 vs 第 ' + (b + 1) +
            ' 名）；只允许 1v2、2v3 这类相邻对阵，不能跨名次越级';
        }
      }
    }
    return '';
  }
  function genLab(st) {
    var cfg = st.config || {}, tids = st.teamIds || [];
    var mode = cfg.labMode === 'entries' ? 'entries' : 'rrExtra';
    if (mode === 'entries') return genLabEntries(tids, cfg.labEntries || {}, st.type, cfg.labDropOrder);
    if (st.type === 'rr') {
      var baseOrder = labRRBaseOrder(st);
      var baseMs = genRR(st);
      var extra = Array.isArray(cfg.labExtraPairs) ? cfg.labExtraPairs : [];
      var err = labValidateRR(tids, extra, baseOrder);
      if (err) throw new Error(err);
      var baseRound = -1;
      baseMs.forEach(function (m) { if (m.round > baseRound) baseRound = m.round; });
      var out = baseMs.slice();
      extra.forEach(function (p, i) {
        out.push(mkMatch({ round: baseRound + 1 + i, stage: 'rr', group: 0, s1: side(p.t1), s2: side(p.t2) }));
      });
      resolve(out, null);
      return out;
    }
    return genLabEntries(tids, cfg.labEntries || {}, st.type, cfg.labDropOrder);
  }

  /* ---------------- 比赛编号（动态计算，不入库；2027-01-03） ----------------
   * 规则（用户定稿）：
   *  · 多组阶段每组独立编号，均从 1 起；交叉淘汰阶段一按组、阶段二单池单独起编；
   *  · 循环/瑞士/特殊瑞士/擂台/交叉阶段一：按生成顺序（轮次升序，轮内从上到下，附加赛区在后）；
   *  · 淘汰赛：胜者组 → 败者组 / 一败组 → 二败组 → 三败组 → 名次附加 → 败者组决赛 → 总决赛；
   *    单败（无独立总决赛 stage）把胜者组最后一轮当总决赛排最后（季军赛/名次战排其前）；
   *  · 加赛（reset / 续场 / 条件加赛）紧跟主赛之后顺延占号；未触发的加赛（非 ready/done）不占号；
   *  · 轮空（bye）与跳过（skipped）不占号；
   *  · 四败挑战链：F1 挑战者决赛 → F2 败者组决赛 → F3 总决赛（自然成为倒数第三 / 倒数第二 / 最后）。
   * 返回 { byMid: {mid: 编号}, max }。 */
  function matchNumCondExtra(m) {
    return !!(m && m.cond && (m.cond.prev || m.cond.series || m.cond.mustWinSide));
  }
  function matchNumCountable(m) {
    if (!m) return false;
    if (m.status === 'bye' || m.status === 'skipped') return false;
    if (matchNumCondExtra(m) && m.status !== 'ready' && m.status !== 'done') return false;
    return true;
  }
  function matchNumbers(st) {
    var out = { byMid: {}, max: 0 };
    if (!st || !Array.isArray(st.matches) || !st.matches.length) return out;
    var type = st.type || '';
    var cr = (st.config && st.config.cross) || {};
    function domainOf(m) {
      if (type === 'crossover') return (isP1Match(m) || m.stage === 'xpi') ? 'p1:' + (m.group == null ? '' : m.group) : 'p2';
      return m.group == null ? '' : 'g' + m.group;
    }
    function elimOf(dk) {
      if (type === 'crossover') {
        if (dk !== 'p2') return '';
        return (cr.elimType === 'double' || cr.elimType === 'triple' || cr.elimType === 'quad' || cr.elimType === 'ladder') ? cr.elimType : 'single';
      }
      if (type === 'single' || type === 'double' || type === 'triple' || type === 'quad' || type === 'ladder') return type;
      if (type === 'bridge') return 'bridge';
      return '';
    }
    var domains = {};
    st.matches.forEach(function (m, i) {
      var dk = domainOf(m);
      (domains[dk] = domains[dk] || []).push({ m: m, i: i });
    });
    Object.keys(domains).forEach(function (dk) {
      var arr = domains[dk];
      var elim = elimOf(dk);
      var ordered;
      if (!elim) {
        // 循环 / 瑞士 / 擂台 / 交叉阶段一：生成顺序即轮次升序、轮内从上到下
        ordered = arr.slice().sort(function (a, b) { return a.i - b.i; });
      } else {
        var hasFinal = false, wbMax = -1;
        arr.forEach(function (it) {
          var s = it.m.stage;
          if (s === 'gf' || s === 'gf2' || s === 'lf') hasFinal = true;
          if (s === 'wb') { var r = it.m.round || 0; if (r > wbMax) wbMax = r; }
        });
        function laneOf(m) {
          var s = m.stage || '', r = m.round || 0;
          if (s === 'wb') return (!hasFinal && r === wbMax) ? 50 : 0;
          if (s === 'lb' || s === 'lb1') return 10;
          if (s === 'lb2') return 20;
          if (s === 'lb3') return 30;
          if (s === 'lf') return 40;
          if (s === 'gf' || s === 'gf2') return 50;
          return 35; // 季军赛 / 精确名次战 pN / 名次桥 brN 等附加赛区：排在终局之前
        }
        ordered = arr.map(function (it) {
          return { it: it, lane: laneOf(it.m), r: it.m.round || 0, i: it.i };
        }).sort(function (a, b) {
          return (a.lane - b.lane) || (a.r - b.r) || (a.i - b.i);
        }).map(function (x) { return x.it; });
      }
      var n = 0;
      ordered.forEach(function (it) {
        if (!matchNumCountable(it.m)) return;
        n++;
        out.byMid[it.m.id] = n;
      });
      if (n > out.max) out.max = n;
    });
    return out;
  }

  return {
    LAB_PORTS: LAB_PORTS, labPortsOf: labPortsOf, labDefaultEntries: labDefaultEntries,
    labValidateEntries: labValidateEntries, labRRBaseOrder: labRRBaseOrder, labAudit: labAudit,
    labValidateRR: labValidateRR, genLab: genLab,
    matchNumbers: matchNumbers, matchNumCountable: matchNumCountable,
    side: side, mkMatch: mkMatch, seedOrder: seedOrder, pow2: pow2,
    seedPoolSlots: seedPoolSlots, seedPoolSpec: seedPoolSpec,
    seedPoolOK: seedPoolOK, seedPoolSolve: seedPoolSolve,
    winnerOf: winnerOf, loserOf: loserOf, drawPtsOf: drawPtsOf, resolve: resolve,
    indexById: indexById, dependents: dependents, cascadeReset: cascadeReset,
    seriesInfo: seriesInfo,
    gfAxes: gfAxes, lfAxes: lfAxes, qfAxes: qfAxes, // 双轴读取（reset+让分，含旧键回退）
    genSingle: genSingle, genDouble: genDouble, genTriple: genTriple, genQuad: genQuad, genLadder: genLadder,
    genBridge: genBridge, bridgePlacements: bridgePlacements,
    buildXpi: buildXpi, xpiPairsOf: xpiPairsOf, funnelPlan: funnelPlan,
    genKing: genKing, kingState: kingState, kingPlacements: kingPlacements, kingProgress: kingProgress,
    kingLBOn: kingLBOn, kingStateLB: kingStateLB, genKingLB: genKingLB,
    KING_CONDS: KING_CONDS, kingOrder: kingOrder, kingConds: kingConds,
    kingExactOn: kingExactOn, kingTarget: kingTarget, kingNeed: kingNeed,
    ladderByeTids: ladderByeTids, // 分级挑战赛轮空席位（首轮不作战的种子；供上游着色/标注共用）
    reseedRebuild: reseedRebuild, reseedRebuildCross: reseedRebuildCross, playinPlan: playinPlan, // 三赛制开关（agent-71）：reseed 钩子 + 入围计划（测试/集成用）
    buildExactMatches: buildExactMatches, EXACT_STAGES: EXACT_STAGES,
    CROSS_STAGES: CROSS_STAGES, CROSS_RANKS: CROSS_RANKS, CROSS_FLAG: CROSS_FLAG,
    crossGate: crossGate, crossWant: crossWant, buildCrossMatches: buildCrossMatches,
    crossOrder: crossOrder, crossTopList: crossTopList,
    EXACT_RANKS: EXACT_RANKS, exactAvail: exactAvail, exactGroupsOf: exactGroupsOf,
    genRR: genRR, rrRows: rrRows, rrRounds: rrRounds,
    swissRows: swissRows, swissPair: swissPair, genSwissRound: genSwissRound, groupRows: groupRows,
    genSwissKO: genSwissKO, swisskoRows: swisskoRows, swisskoRounds: swisskoRounds,
    swisskoWins: swisskoWins, swisskoLosses: swisskoLosses, swisskoCanNext: swisskoCanNext,
    swissPlanEntry: swissPlanEntry, planPairing: planPairing,
    groupNextRound: groupNextRound,
    rowsThrough: rowsThrough, byeCandidates: byeCandidates,
    overallStandings: overallStandings,
    elimStartInfo: elimStartInfo, lbPlanCounts: lbPlanCounts,
    placements: placements, elimPlacements: elimPlacements, teamRecords: teamRecords,
    stageDone: stageDone, progress: progress,
    elimSkipScan: elimSkipScan, rrTiebreakScan: rrTiebreakScan,
    isP1Match: isP1Match, crossHasP2: crossHasP2, crossP1: crossP1, crossP2: crossP2,
    crossSyncP1: crossSyncP1, crossField: crossField,
    crossPhase1Done: crossPhase1Done, crossP2Started: crossP2Started,
    nextRoundIndex: nextRoundIndex, findMatch: findMatch,
    manualSlots: manualSlots, buildElimRounds: buildElimRounds, buildLB: buildLB,
    lb1Layout: lb1Layout, roundScores: roundScores, lbEntrySnake: lbEntrySnake,
    buildTripleTail: buildTripleTail, roundGroups: roundGroups, rebuildTripleTail: rebuildTripleTail,
    TB_RULES: TB_RULES, TB_DEFAULT_CHAIN: TB_DEFAULT_CHAIN, TB_MAX: TB_MAX,
    OPP_MODES: OPP_MODES, OPP_MODE_DEF: OPP_MODE_DEF, oppModeOf: oppModeOf, oppScore: oppScore,
    chainOf: chainOf, rankByOf: rankByOf, h2hScorer: h2hScorer, rankRows: rankRows,
    mapOutcome: mapOutcome, mapPtsOf: mapPtsOf,
    worstRankAfterWin: worstRankAfterWin, worstFromNow: worstFromNow,
    subtreeTeams: subtreeTeams,
    computeLocks: computeLocks, remainingOf: remainingOf, swisskoStates: swisskoStates,
    snakeGroups: snakeGroups, upsetOf: upsetOf,
  };
})();
