/* ============================================================
 * OW 赛事模拟器 · stage.js —— 阶段编排
 *   阶段（stage）= 一种赛制的一轮完整比赛；多阶段串联：
 *   小组循环 → 淘汰 → 再淘汰……
 *   src = 本阶段参赛来源（上一阶段排名 / 每组名额 / 手动）
 * ============================================================ */
var Stage = (function () {

  var TYPES = {
    rr:     { name: '循环赛',   icon: '↻' },
    swiss:  { name: '瑞士轮',   icon: '✚' },
    single: { name: '单败淘汰', icon: '⌁' },
    double: { name: '双败淘汰', icon: '∞' },
    triple: { name: '三败淘汰', icon: 'Ⅲ' }
  };

  function typeName(t) { return TYPES[t] ? TYPES[t].name : t; }

  function defaultConfig(type) {
    if (type === 'rr') return {
      groups: 1, double: false, winPts: 2, drawPts: 1, mapWinPts: 0, mapDrawPts: 0, mapPtsMode: 'result',
      rankBy: 'pts', tiebreak: ['md', 'rd', 'h2h']
    };
    if (type === 'swiss') return {
      rounds: 5, groups: 1, winPts: 1, drawPts: 0.5, byePts: 1, mapWinPts: 0, mapDrawPts: 0, mapPtsMode: 'result',
      rankBy: 'pts', tiebreak: ['md', 'rd', 'opp']
    };
    if (type === 'single') return { groups: 1, thirdPlace: true, exact: { fifth: false, seventh: false } };
    if (type === 'double') return { groups: 1, grandReset: true, exact: { fifth: false, seventh: false } };
    if (type === 'triple') return { groups: 1, gfMode: 'series', exact: { fifth: false, seventh: false } };
    return {};
  }

  /* at 为数字时插到该下标处（用于事后把附加赛补进已建好的阶段中间），否则追加到末尾 */
  function create(t, def, at) {
    var st = {
      id: UT.uid('s'),
      name: def.name || ('第' + (t.stages.length + 1) + '阶段'),
      type: def.type || 'single',
      kind: def.kind === 'final' ? 'final' : def.kind === 'playin' ? 'playin' : 'group', // 小组/最终/附加赛
      bo: def.bo || 3,
      config: Object.assign(defaultConfig(def.type || 'single'), def.config || {}),
      src: Object.assign({ mode: t.stages.length ? 'topN' : 'all', n: 4, perGroup: 2 }, def.src || {}),
      teamIds: [],
      groups: null,
      matches: [],
      status: 'draft',
      createdAt: Date.now()
    };
    if (typeof at === 'number' && at >= 0 && at < t.stages.length) t.stages.splice(at, 0, st);
    else t.stages.push(st);
    // 立即尝试应用来源：上一阶段已结束则自动填入；否则留空等「应用来源」
    applySrc(t, st);
    return st;
  }

  /* ---------- 事后补插附加赛（V0.34.29） ---------- */
  /* 按目标阶段现有来源推算附加赛默认名次范围：
   * 直接晋级名额 K → 附加赛取第 K+1 ~ K+2 名（直接晋级与附加赛不重叠） */
  function derivePlayinRange(target) {
    var s = (target && target.src) || {};
    var k = 2;
    if (s.mode === 'perGroup' || s.mode === 'topKPlusPlayin') k = UT.clamp(parseInt(s.perGroup, 10) || 2, 1, 63);
    else if (s.mode === 'topN') k = UT.clamp(parseInt(s.n, 10) || 4, 1, 63);
    else if (s.mode === 'rankRange') k = UT.clamp((parseInt(s.from, 10) || 3) - 1, 1, 63);
    return {
      from: k + 1, to: k + 2, pi: 1,
      // 手动/全部队伍 的来源不依赖上一阶段名次 → 插入后无需改写
      rewritable: s.mode !== 'manual' && s.mode !== 'all'
    };
  }

  /* 在第 index 个位置插入附加赛阶段（index 必须 >= 1，即插在两个已有阶段之间），
   * 并把被后移阶段的参赛来源改为「上上阶段前 K 名 + 附加赛前 X 名」（K = 起始名次-1）。
   * 要求 index 及其后所有阶段仍是草稿，否则会作废已有比分 → 抛错。 */
  function insertPlayin(t, index, def) {
    index = parseInt(index, 10);
    if (!(index >= 1) || index >= t.stages.length) {
      throw new Error('附加赛必须插在两个已有阶段之间');
    }
    var prevS = t.stages[index - 1];
    var target = t.stages[index];
    // 结构性检查先于状态检查：已是附加赛的位置，无论开没开赛都该给出准确原因
    if (prevS.kind === 'playin') throw new Error('上一阶段已是附加赛，无需再插入一个');
    if (target.kind === 'playin') throw new Error('「' + target.name + '」本身已是附加赛');
    for (var i = index; i < t.stages.length; i++) {
      if (t.stages[i].status !== 'draft') {
        throw new Error('「' + t.stages[i].name + '」已开赛，无法在其前方插入附加赛（会改变其参赛队伍）');
      }
    }

    var d = derivePlayinRange(target);
    var from = UT.clamp(parseInt(def && def.from, 10) || d.from, 2, 64);
    var to = UT.clamp(parseInt(def && def.to, 10) || (from + 1), from, 64);
    var pi = UT.clamp(parseInt(def && def.pi, 10) || d.pi, 1, 64);

    var st = create(t, {
      name: (def && def.name) || '附加赛',
      type: (def && def.type) || 'single',
      kind: 'playin',
      src: { mode: 'rankRange', from: from, to: to }
    }, index);

    var rewired = false;
    var mode = target.src && target.src.mode;
    if (mode !== 'manual' && mode !== 'all') {
      target.src = {
        mode: 'topKPlusPlayin', perGroup: from - 1, pi: pi,
        n: target.src ? target.src.n : 4
      };
      target.teamIds = []; // 来源变了，旧晋级名单作废（附加赛未结束 → 等填入）
      target.groups = null;
      rewired = true;
    }
    return { stage: st, target: target, rewired: rewired, from: from, to: to, pi: pi, k: from - 1 };
  }

  function prevStage(t, st) {
    var i = t.stages.indexOf(st);
    return i > 0 ? t.stages[i - 1] : null;
  }

  /* 上一阶段的分组名次（循环/瑞士/分组淘汰返回分组结构） */
  function prevGroups(st) {
    return FT.groupRows(st);
  }

  /* 估算某阶段的分组行（预览用）：
   * 已开赛且已分组 → 真实分组当前名次；配置了分组但未开赛 → 按种子轮转模拟 autoGroups；
   * 未配置分组 → null（调用方走单池逻辑）。返回 [[{tid}...], ...] 或 null */
  function estGroupRows(st) {
    if (!st) return null;
    var g = st.kind === 'final' ? 1 : (parseInt(st.config && st.config.groups, 10) || 1);
    if (g <= 1) return null;
    if (st.groups && st.groups.length > 1) {
      var real = FT.groupRows(st);
      if (real && real.length > 1) return real;
    }
    var ids = st.teamIds || [];
    if (!ids.length) return null;
    // 未开赛：按种子序轮转分组（与 Stage.autoGroups 同规则），组内按种子序
    var buckets = [];
    for (var i = 0; i < g; i++) buckets.push([]);
    ids.forEach(function (tid, i) { buckets[i % g].push({ tid: tid }); });
    return buckets.filter(function (b) { return b.length; });
  }

  /* 依据 src 计算本阶段参赛队伍（有序 = 种子序） */
  function applySrc(t, st) {
    var prev = prevStage(t, st);
    if (!prev) {
      if (st.src.mode === 'manual') return st.teamIds;
      st.teamIds = t.teams.map(function (x) { return x.id; });
      return st.teamIds;
    }
    if (prev.status !== 'done') return st.teamIds; // 上一阶段还没打完
    var next = computeSrc(t, st, prev);
    if (next) st.teamIds = next;
    st.groups = null; // 队伍变了，小组重新分配
    return st.teamIds;
  }

  /* 预览用：不看上一阶段是否结束、不落库（按当前名次估算晋级名单） */
  function previewSrc(t, st) {
    var prev = prevStage(t, st);
    if (!prev) {
      return st.src.mode === 'manual'
        ? (st.teamIds || []).slice()
        : t.teams.map(function (x) { return x.id; });
    }
    return computeSrc(t, st, prev) || (st.teamIds || []).slice();
  }

  /* 组合来源拆分（V1.0.0.52）：直通部分（上上阶段前K，分组交错）+ 附加赛部分（每组前X/总榜前X）。
     返回 {direct:[{tid,rank,g}], piW:[{tid,rank,g}]}，g=-1 表示单池（rank=总名次），g>=0 为组下标（rank=组内名次）。
     供 computeSrc（取队）与 ui.buildOrgLabels（预览席位标注）共用，保证口径一致；上一阶段未结束时按当前名次估算。 */
  function srcSplit(t, st, prev) {
    var K = UT.clamp(parseInt(st.src.perGroup, 10) || 2, 1, 64);
    var X = UT.clamp(parseInt(st.src.pi, 10) || 1, 0, 64);
    var base = null;
    var pIdx = t.stages.indexOf(prev);
    if (pIdx > 0) base = t.stages[pIdx - 1];
    var direct = [];
    if (base) {
      var bG = estGroupRows(base);
      if (bG && bG.length > 1) {
        for (var pk = 1; pk <= K; pk++) {
          for (var pg = 0; pg < bG.length; pg++) {
            var brow = bG[pg][pk - 1];
            if (brow) direct.push({ tid: brow.tid, rank: pk, g: pg });
          }
        }
      } else {
        FT.placements(base).slice(0, K).forEach(function (tid, i) {
          direct.push({ tid: tid, rank: i + 1, g: -1 });
        });
      }
    }
    var piW = [];
    if (X > 0) {
      var piStage = prev;
      // 附加赛还没拿到队伍（上一阶段未结束）→ 按其来源从上上阶段当前名次估算参赛名单
      if ((!piStage.teamIds || !piStage.teamIds.length) && base) {
        var estPi = computeSrc(t, piStage, base);
        if (estPi && estPi.length) {
          piStage = Object.assign({}, piStage, { teamIds: estPi, matches: [] });
        }
      }
      var piG = estGroupRows(piStage);
      if (piG && piG.length > 1) {
        // 分组附加赛：每组前 X 名交错（与「每组前K」同序）
        for (var xi = 1; xi <= X; xi++) {
          for (var xg = 0; xg < piG.length; xg++) {
            var xrow = piG[xg][xi - 1];
            if (xrow) piW.push({ tid: xrow.tid, rank: xi, g: xg });
          }
        }
      } else {
        FT.placements(piStage).slice(0, X).forEach(function (tid, i) {
          piW.push({ tid: tid, rank: i + 1, g: -1 });
        });
      }
    }
    return { direct: direct, piW: piW };
  }

  /* 来源计算（prev 已存在）；manual 返回 null = 保留现有选择 */
  function computeSrc(t, st, prev) {
    var mode = st.src.mode;
    if (mode === 'all') return t.teams.map(function (x) { return x.id; });
    if (mode === 'manual') return null;
    var out = [];
    if (mode === 'perGroup') {
      var groups = prevGroups(prev);
      if (!groups) return null;
      var k = UT.clamp(parseInt(st.src.perGroup, 10) || 2, 1, 16);
      var lists = groups.map(function (rows) {
        return rows.slice(0, k).map(function (r) { return r.tid; });
      });
      var maxLen = Math.max.apply(null, lists.map(function (l) { return l.length; }));
      for (var i = 0; i < maxLen; i++) {          // 1A,1B,1C… 2A,2B,2C…
        for (var g = 0; g < lists.length; g++) {
          if (lists[g][i]) out.push(lists[g][i]);
        }
      }
    } else if (mode === 'rankRange') {
      // 名次范围（附加赛常用来源）：分组 → 每组第 a~b 名按名次位交错；单池 → 总名次第 a~b 名
      var rf = UT.clamp(parseInt(st.src.from, 10) || 3, 1, 64);
      var rt = UT.clamp(parseInt(st.src.to, 10) || 4, rf, 64);
      var gRows = prevGroups(prev);
      if (gRows && gRows.length > 1) {
        for (var pp = rf; pp <= rt; pp++) {
          for (var gg = 0; gg < gRows.length; gg++) {
            var one = gRows[gg][pp - 1];
            if (one) out.push(one.tid);
          }
        }
      } else {
        out = FT.placements(prev).slice(rf - 1, rt);
      }
    } else if (mode === 'topKPlusPlayin') {
      // 附加赛之后的阶段：上上阶段前 K 名（分组按每组前K交错）+ 附加赛前 X 名
      // 拆分逻辑统一放 srcSplit（V1.0.0.52），取队与预览席位标注共用同一口径
      var sp = srcSplit(t, st, prev);
      var seenM = {};
      var merged = [];
      sp.direct.concat(sp.piW).forEach(function (e) {
        if (e.tid && !seenM[e.tid]) { seenM[e.tid] = 1; merged.push(e.tid); }
      });
      out = merged;
    } else { // topN
      var n = UT.clamp(parseInt(st.src.n, 10) || 4, 2, 64);
      out = FT.placements(prev).slice(0, n);
    }
    return out;
  }

  /* 可手动加入本阶段的候选队伍 */
  function candidates(t, st) {
    var inStage = {};
    st.teamIds.forEach(function (x) { inStage[x] = true; });
    return t.teams.filter(function (x) { return !inStage[x.id]; });
  }

  /* 小组自动分配：轮转分入 g 组（保证种子均匀） */
  function autoGroups(st, gCount) {
    gCount = UT.clamp(gCount || 1, 1, 16);
    var groups = [];
    for (var i = 0; i < gCount; i++) groups.push([]);
    st.teamIds.forEach(function (tid, i) { groups[i % gCount].push(tid); });
    st.groups = groups;
    return groups;
  }

  /* 生成赛程（draft → active） */
  function start(t, st) {
    if (st.status !== 'draft') return false;
    if (st.teamIds.length < 2) throw new Error('参赛队伍至少 2 支');
    if (st.kind === 'final') st.config.groups = 1; // 最终阶段不分组
    st.matches = [];
    if (st.type === 'rr') {
      var g = st.config.groups || 1;
      if (!st.groups || st.groups.length !== g || !validGroups(st)) autoGroups(st, g);
      FT.genRR(st);
    } else if (st.type === 'swiss') {
      var gcnt = st.config.groups || 1;
      if (!st.groups || st.groups.length !== gcnt || !validGroups(st)) autoGroups(st, gcnt);
      var rounds = parseInt(st.config.rounds, 10) || 5;
      // 轮数上限：单组 = 队数-1；分组 = 最小组人数-1（再多必然重复对局）
      var sizes = (st.groups && st.groups.length > 1)
        ? st.groups.map(function (g) { return g.length; })
        : [st.teamIds.length];
      var cap = Math.max(1, Math.min.apply(null, sizes) - 1);
      st.config.rounds = UT.clamp(rounds, 1, cap);
      FT.genSwissRound(st);
    } else if (st.type === 'single' || st.type === 'double' || st.type === 'triple') {
      // 小组阶段可分组（5 种赛制都支持）：每组独立对阵图；最终阶段强制单组
      var gcntE = st.kind === 'final' ? 1
        : UT.clamp(parseInt(st.config.groups, 10) || 1, 1, 16);
      gcntE = Math.min(gcntE, Math.max(1, Math.floor(st.teamIds.length / 2)));
      st.config.groups = gcntE;
      var gcfg = Object.assign({}, st.config);
      if (st.type === 'triple' && st.lb2Order) gcfg.lb2Order = st.lb2Order.slice();
      var genFn = st.type === 'single' ? FT.genSingle
        : st.type === 'double' ? FT.genDouble : FT.genTriple;
      if (gcntE > 1) {
        autoGroups(st, gcntE);
        var byeFromG = parseInt(st.config.byeFrom, 10) || 1;
        var allM = [];
        st.groups.forEach(function (gt, gi) {
          if (gt.length < 2) return;
          // 分组时不套用手动轮空签位与全局二败组顺序（组内按种子独立生成）
          var gcfg2 = Object.assign({}, gcfg, { slots: undefined, lb2Order: undefined });
          // 第 N 名起轮空（组内名次）：给第 N 名起的队伍轮空位
          if (byeFromG > 1) {
            var gk = FT.pow2(gt.length) - gt.length;
            if (gk > 0) {
              var gT = [];
              for (var q = byeFromG - 1; q < gt.length && gT.length < gk; q++) gT.push(gt[q]);
              if (gT.length === gk) gcfg2.slots = FT.manualSlots(gt, gT);
            }
          }
          var r = genFn(gt, gcfg2);
          r.matches.forEach(function (m) { m.group = gi; allM.push(m); });
        });
        st.matches = allM;
        FT.resolve(allM);
      } else {
        st.groups = null;
        var sl = buildSlots(t, st);
        if (sl) gcfg.slots = sl;
        st.matches = genFn(st.teamIds, gcfg).matches;
      }
    } else {
      throw new Error('未知赛制：' + st.type);
    }
    st.status = 'active';
    if (FT.stageDone(st)) st.status = 'done';
    return true;
  }

  /* 轮空槽位：自动 = 标准签位（种子靠前者轮空）；手动 = 指定队伍换入轮空位；
   * 「第 N 名起轮空」= 按来源名次把轮空给第 N 名起的队伍（预览克隆可带 _byeTargets）。
   * 直入败者组开局（lbStart）时胜者组满编，无轮空 */
  function buildSlots(t, st) {
    var n = st.teamIds.length, size = FT.pow2(n), k = size - n;
    if (k === 0) return null;
    if (st.config && st.config.startMode === 'lbStart') return null;
    var byeFrom = st.config ? parseInt(st.config.byeFrom, 10) || 1 : 1;
    if (byeFrom > 1 || st._byeTargets) {
      var targets = st._byeTargets || byeTargetsOf(t, st, st.teamIds, k);
      if (targets && targets.length === k) return FT.manualSlots(st.teamIds, targets);
    }
    if (st.byeMode !== 'manual') return null;
    var uniq = {};
    (st.byeTeams || []).forEach(function (x) { uniq[x] = true; });
    var ids = Object.keys(uniq);
    if (ids.length !== k) {
      throw new Error('手动轮空需恰好勾选 ' + k + ' 支队伍（当前 ' + ids.length + ' 支）');
    }
    ids.forEach(function (id) {
      if (st.teamIds.indexOf(id) < 0) throw new Error('轮空队伍不在参赛名单中');
    });
    return FT.manualSlots(st.teamIds, ids);
  }

  /* 「第 N 名起轮空」的目标队伍：按来源顺序取第 N 名起的 k 支；
   * 交错来源（每组前K/名次范围/组合）按组数跨步，单池按总名次。返回 null =回退标准签位 */
  function byeTargetsOf(t, st, teams, k) {
    var from = st.config ? parseInt(st.config.byeFrom, 10) || 1 : 1;
    if (from < 1 || from === 1) return null; // 第1名起 = 标准签位，无需干预
    var prev = prevStage(t, st);
    var stride = 1;
    if (prev) {
      var m = st.src ? st.src.mode : 'all';
      if (m === 'perGroup' || m === 'rankRange' || m === 'topKPlusPlayin') {
        var gr = prevGroups(prev);
        if (gr && gr.length > 1) stride = gr.length;
      }
    }
    var startIdx = (from - 1) * stride;
    var out = [];
    for (var i = startIdx; i < teams.length && out.length < k; i++) out.push(teams[i]);
    return out.length === k ? out : null;
  }

  /* 淘汰赛轮空信息（UI 用） */
  function byeInfo(st) {
    var n = st.teamIds.length, size = FT.pow2(n);
    if (st.config && st.config.startMode === 'lbStart' && (n & (n - 1)) !== 0) {
      return { size: size / 2, k: 0, lbStart: true };
    }
    return { size: size, k: size - n };
  }

  function validGroups(st) {
    var seen = {};
    var total = 0;
    for (var i = 0; i < st.groups.length; i++) {
      for (var j = 0; j < st.groups[i].length; j++) {
        var tid = st.groups[i][j];
        if (seen[tid]) return false;
        seen[tid] = 1; total++;
      }
    }
    return total === st.teamIds.length;
  }

  function validateScore(st, m, sa, sb) {
    if (m.status !== 'ready' && m.status !== 'done') throw new Error('该场对阵尚未确定');
    if (!isInt(sa) || !isInt(sb)) throw new Error('比分必须是非负整数');
    sa = parseInt(sa, 10); sb = parseInt(sb, 10);
    // 淘汰赛必须分出胜负；循环赛/瑞士轮允许平局（OW 的 FT2/FT3 常出现）
    if (sa === sb && (st.type === 'single' || st.type === 'double')) {
      throw new Error('淘汰赛必须分出胜负，不能填平局');
    }
    return [sa, sb];
  }

  function isInt(v) { return /^\d+$/.test(String(v).trim()); }

  /* 提交 / 修改比分。mode: 'new' | 'edit' */
  function submit(t, st, mid, saRaw, sbRaw) {
    var m = FT.findMatch(st, mid);
    if (!m) throw new Error('找不到该场比赛');
    var pair = validateScore(st, m, saRaw, sbRaw);
    var sa = pair[0], sb = pair[1];
    var oldWinner = (m.status === 'done') ? FT.winnerOf(m) : null;
    if ((st.type === 'rr' || st.type === 'swiss') && st.manualOrder) st.manualOrder = null;

    m.maps = null; // 直接填大分 → 清掉旧的每盘明细（明细走 submitMaps）
    m.sa = sa; m.sb = sb; m.status = 'done';
    var newWinner = FT.winnerOf(m);

    // 先处理下游影响，再统一解析
    if (st.type === 'single' || st.type === 'double' || st.type === 'triple') {
      if (!oldWinner || oldWinner !== newWinner) FT.cascadeReset(st.matches, m.id);
    } else if (st.type === 'swiss') {
      reworkSwiss(st, m.round, m.group);
    }
    FT.resolve(st.matches);
    afterChange(st);
    return m;
  }

  /* 瑞士轮：修改某组较早轮次 → 该组之后重新配对（只影响该组，其后续结果会丢失） */
  function reworkSwiss(st, round, gi) {
    var inG = function (x) { return gi === undefined || x.group == gi; };
    var maxR = -1;
    st.matches.forEach(function (x) { if (inG(x) && x.round > maxR) maxR = x.round; });
    if (round >= maxR) { FT.resolve(st.matches); return; }
    var lost = st.matches.some(function (x) { return inG(x) && x.round > round && x.status === 'done'; });
    st.matches = st.matches.filter(function (x) { return !(inG(x) && x.round > round); });
    var need = parseInt(st.config.rounds, 10) || 5;
    // 只补紧邻的下一轮，后续轮次随完赛逐轮生成（V1.0.0.52）。
    // 旧版 while 一次性补满 → 同一 standings 连续生成多轮 → 第4/5轮对局完全重复的 bug。
    if (FT.groupNextRound(st, gi) < need) FT.genSwissRound(st, gi);
    return lost;
  }

  /* 自愈：删除「提前生成」的非法轮次（V1.0.0.52）。
   * 合法状态：下一轮必须等本轮全部完赛才生成 → 每组第一个未完赛轮之后不应再有轮次。
   * 若其后还挂着轮次（如旧版一次性补满造成的相邻重复轮），删除它们。 */
  function healSwiss(st) {
    if (!st || st.type !== 'swiss' || !st.matches || !st.matches.length) return 0;
    var before = st.matches.length;
    var multi = st.groups && st.groups.length > 1;
    var gis = multi ? st.groups.map(function (_, i) { return i; }) : [null];
    gis.forEach(function (gi) {
      var inG = function (x) { return x.group == gi; };
      var byR = {};
      st.matches.forEach(function (x) { if (inG(x)) (byR[x.round] = byR[x.round] || []).push(x); });
      var rs = Object.keys(byR).map(Number).sort(function (a, b) { return a - b; });
      var frontier = null;
      for (var i = 0; i < rs.length; i++) {
        var allDone = byR[rs[i]].every(function (m) {
          return m.status === 'done' || m.status === 'bye' || m.status === 'skipped';
        });
        if (!allDone) { frontier = rs[i]; break; }
      }
      if (frontier != null) {
        st.matches = st.matches.filter(function (x) { return !(inG(x) && x.round > frontier); });
      }
    });
    return before - st.matches.length;
  }

  function hasLostResults(st, round, gi) {
    var inG = function (x) { return gi === undefined || x.group == gi; };
    var maxR = -1;
    st.matches.forEach(function (x) { if (inG(x) && x.round > maxR) maxR = x.round; });
    if (round >= maxR) return false;
    return st.matches.some(function (x) { return inG(x) && x.round > round && x.status === 'done'; });
  }

  /* 结果变化后的收尾：补下一轮（分组瑞士轮按组独立推进，V0.37.41）/ 判定阶段完成 */
  function afterChange(st) {
    if (st.type === 'swiss') {
      healSwiss(st); // 先清掉旧数据里一次性补满的重复轮次（V1.0.0.52）
      var need = parseInt(st.config.rounds, 10) || 5;
      var multi = st.groups && st.groups.length > 1;
      var gis = multi ? st.groups.map(function (_, i) { return i; }) : [null];
      for (var i = 0; i < gis.length; i++) {
        var gi = gis[i];
        var idx = FT.groupNextRound(st, gi);
        if (idx < need && allOfGroupRoundDone(st, gi, idx - 1)) FT.genSwissRound(st, gi);
      }
    }
    if (st.status === 'active' && FT.stageDone(st)) st.status = 'done';
    if (st.status === 'done' && !FT.stageDone(st)) st.status = 'active';
  }

  /* 该组第 round 轮是否全部完成（gi=null 即单池） */
  function allOfGroupRoundDone(st, gi, round) {
    var any = false;
    for (var i = 0; i < st.matches.length; i++) {
      var m = st.matches[i];
      if (m.round !== round || m.group != gi) continue;
      any = true;
      if (m.status !== 'done' && m.status !== 'bye') return false;
    }
    return any;
  }

  /* 按每盘明细完赛：盘分 → 自动算大分（赢盘数）→ 走正常提交流程 */
  function submitMaps(t, st, mid, maps) {
    if (!maps || !maps.length) throw new Error('至少填写一盘比分');
    var clean = [];
    for (var i = 0; i < maps.length; i++) {
      var p = maps[i];
      if (!isInt(p[0]) || !isInt(p[1])) throw new Error('第 ' + (i + 1) + ' 盘比分必须是非负整数');
      clean.push([parseInt(p[0], 10), parseInt(p[1], 10)]);
    }
    var sa = 0, sb = 0;
    clean.forEach(function (p) { if (p[0] > p[1]) sa++; else if (p[1] > p[0]) sb++; });
    if (sa === sb && (st.type === 'single' || st.type === 'double' || st.type === 'triple')) {
      throw new Error('淘汰赛按盘分算出的大分需分出胜负');
    }
    var m = submit(t, st, mid, sa, sb); // 内部会清空 maps
    m.maps = clean;
    return m;
  }

  /* 撤销结果 */
  function clearResult(t, st, mid) {
    var m = FT.findMatch(st, mid);
    if (!m) throw new Error('找不到该场比赛');
    if ((st.type === 'rr' || st.type === 'swiss') && st.manualOrder) st.manualOrder = null;
    if (st.type === 'rr' || st.type === 'swiss') {
      m.sa = null; m.sb = null; m.status = 'pending';
      FT.resolve(st.matches);
      // 瑞士轮撤销后需重排该组后续轮
      if (st.type === 'swiss') reworkSwiss(st, m.round, m.group);
    } else {
      m.sa = null; m.sb = null; m.status = 'pending'; m.t1 = null; m.t2 = null;
      FT.cascadeReset(st.matches, m.id);
      FT.resolve(st.matches);
    }
    afterChange(st);
    return m;
  }

  /* 重置赛程（保留配置与队伍，回到 draft） */
  function reset(t, st) {
    st.matches = [];
    st.status = 'draft';
    st.groups = st.type === 'rr' ? st.groups : null;
  }

  function remove(t, st) {
    t.stages = t.stages.filter(function (x) { return x.id !== st.id; });
  }

  /* ---------- 进行中阶段的局内设置变更 ---------- */

  function recomputeStatus(st) {
    if (FT.stageDone(st)) st.status = 'done';
    else if (st.status !== 'draft') st.status = 'active';
  }

  /* 精确排名开关（第5~15名战）：只重建名次战，主赛程与比分不动（分组时逐组重建） */
  function setExact(t, st, key, on) {
    if (st.type !== 'single' && st.type !== 'double' && st.type !== 'triple') return false;
    st.config.exact = Object.assign({ fifth: false, seventh: false, ninth: false, eleventh: false, thirteenth: false, fifteenth: false }, st.config.exact || {});
    st.config.exact[key] = !!on;
    st.matches = st.matches.filter(function (m) { return !FT.EXACT_STAGES[m.stage]; });
    var ex = st.config.exact;
    var anyOn = Object.keys(ex).some(function (k) { return ex[k]; });
    if (anyOn) {
      var grouped = st.groups && st.groups.length > 1;
      if (grouped) {
        st.groups.forEach(function (g, gi) {
          var clone = {
            type: st.type, teamIds: g, config: st.config,
            matches: st.matches.filter(function (m) { return m.group === gi; })
          };
          var ms = FT.buildExactMatches(clone, ex);
          ms.forEach(function (m) { m.group = gi; st.matches.push(m); });
        });
      } else {
        var ms = FT.buildExactMatches(st, ex);
        for (var i = 0; i < ms.length; i++) st.matches.push(ms[i]);
      }
      FT.resolve(st.matches);
    }
    recomputeStatus(st);
    return true;
  }

  /* 结构性设置（轮空等）变更 → 整个阶段重建，比分清空 */
  function regenerate(t, st) {
    if (st.type !== 'single' && st.type !== 'double' && st.type !== 'triple') return false;
    st.status = 'draft';
    st.matches = [];
    start(t, st);
    st.manualOrder = null;
    return true;
  }

  /* 三败：按新入组顺序重建二败组及之后（胜者组/一败组比分保留） */
  function rebuildLb2(t, st) {
    if (st.type !== 'triple') throw new Error('仅三败淘汰有二败组');
    var si = FT.elimStartInfo(st.teamIds, st.config);
    var lay = FT.lb1Layout(si.size, si.lb.length);
    if (st.lb2Order && (st.lb2Order.length !== lay.total ||
      st.lb2Order.some(function (v, i) { return v < 0 || v >= lay.total || st.lb2Order.indexOf(v) !== i; }))) {
      throw new Error('二败组入组顺序不合法');
    }
    FT.rebuildTripleTail(st, Object.assign({}, st.config, { lb2Order: st.lb2Order || null }));
    recomputeStatus(st);
    return true;
  }

  /* 单败：开关三四名决赛 */
  function setThirdPlace(t, st, on) {
    if (st.type !== 'single') return false;
    on = !!on;
    st.config.thirdPlace = on;
    var has = st.matches.some(function (m) { return m.stage === '3rd'; });
    var grouped = st.groups && st.groups.length > 1;
    if (on && !has) {
      var gis = grouped ? st.groups.map(function (g, i) { return i; }) : [null];
      var added = 0;
      gis.forEach(function (gi) {
        var wb = st.matches.filter(function (m) {
          return m.stage === 'wb' && (gi == null ? m.group == null : m.group === gi);
        });
        if (!wb.length) return;
        var maxR = -1;
        wb.forEach(function (m) { if (m.round > maxR) maxR = m.round; });
        var semis = wb.filter(function (m) { return m.round === maxR - 1; });
        if (semis.length < 2) return; // 2 签没有半决赛
        st.matches.push(FT.mkMatch({
          round: maxR, stage: '3rd', group: gi,
          s1: FT.side(null, semis[0].id, 'l'), s2: FT.side(null, semis[1].id, 'l')
        }));
        added++;
      });
      if (added) FT.resolve(st.matches);
    } else if (!on && has) {
      st.matches = st.matches.filter(function (m) { return m.stage !== '3rd'; });
    }
    recomputeStatus(st);
    return true;
  }

  /* 双败：开关总决赛重赛（gf1 与既有比分保留） */
  function setGrandReset(t, st, on) {
    if (st.type !== 'double') return false;
    on = !!on;
    st.config.grandReset = on;
    var gf1 = null, gf2 = null;
    st.matches.forEach(function (m) { if (m.stage === 'gf') gf1 = m; if (m.stage === 'gf2') gf2 = m; });
    if (!gf1) return false;
    if (on && !gf2) {
      st.matches.push(FT.mkMatch({
        round: 1, stage: 'gf2',
        s1: FT.side(null, gf1.id, 'l'), s2: FT.side(null, gf1.id, 'w'),
        cond: { mustWinSide: 2 }
      }));
      FT.resolve(st.matches);
    } else if (!on && gf2) {
      st.matches = st.matches.filter(function (m) { return m.stage !== 'gf2'; });
    }
    recomputeStatus(st);
    return true;
  }

  /* 三败：总决赛系列赛 ⇄ 单场（gf1 与既有比分保留） */
  function setGfMode(t, st, mode) {
    if (st.type !== 'triple') return false;
    mode = mode === 'single' ? 'single' : 'series';
    st.config.gfMode = mode;
    var gf1 = null;
    st.matches.forEach(function (m) { if (m.stage === 'gf' && m.round === 0) gf1 = m; });
    if (!gf1) { recomputeStatus(st); return true; }
    if (mode === 'single') {
      st.matches = st.matches.filter(function (m) { return m.stage !== 'gf' || m.round === 0; });
      gf1.series = null;
    } else {
      gf1.series = 'gf';
      var hasExtra = st.matches.some(function (m) { return m.stage === 'gf' && m.round > 0; });
      if (!hasExtra) {
        var prev = gf1;
        for (var g = 2; g <= 4; g++) {
          var gm = FT.mkMatch({
            round: g - 1, stage: 'gf', series: 'gf',
            s1: FT.side(null, gf1.id, 'a'), s2: FT.side(null, gf1.id, 'b'),
            cond: { series: 'gf', prev: prev.id }
          });
          st.matches.push(gm); prev = gm;
        }
      }
    }
    FT.resolve(st.matches);
    recomputeStatus(st);
    return true;
  }

  /* 下一阶段（若存在且为 draft） */
  function nextDraft(t, st) {
    var i = t.stages.indexOf(st);
    var nx = t.stages[i + 1];
    return nx && nx.status === 'draft' ? nx : null;
  }

  return {
    TYPES: TYPES, typeName: typeName, defaultConfig: defaultConfig,
    create: create, applySrc: applySrc, previewSrc: previewSrc, candidates: candidates, autoGroups: autoGroups,
    srcSplit: srcSplit,
    insertPlayin: insertPlayin, derivePlayinRange: derivePlayinRange,
    start: start, submit: submit, submitMaps: submitMaps, clearResult: clearResult,
    hasLostResults: hasLostResults, healSwiss: healSwiss, reset: reset, remove: remove,
    nextDraft: nextDraft, prevStage: prevStage,
    buildSlots: buildSlots, byeTargetsOf: byeTargetsOf, byeInfo: byeInfo,
    regenerate: regenerate, rebuildLb2: rebuildLb2, setExact: setExact,
    setThirdPlace: setThirdPlace, setGrandReset: setGrandReset, setGfMode: setGfMode,
    recomputeStatus: recomputeStatus
  };
})();
