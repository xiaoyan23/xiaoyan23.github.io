/* ============================================================
 * 赛事模拟器 · stage.js —— 阶段编排
 *   阶段（stage）= 一种赛制的一轮完整比赛；多阶段串联：
 *   小组循环 → 淘汰 → 再淘汰……
 *   src = 本阶段参赛来源（上一阶段排名 / 每组名额 / 手动）
 * ============================================================ */
var Stage = (function () {

  var TYPES = {
    rr:     { name: '循环赛',   icon: '↻' },
    swiss:  { name: '瑞士轮',   icon: '✚' },
    swissko: { name: '特殊瑞士轮', icon: '※' },
    single: { name: '单败淘汰', icon: '⌁' },
    double: { name: '双败淘汰', icon: '∞' },
    triple: { name: '三败淘汰', icon: 'Ⅲ' },
    quad:   { name: '四败淘汰', icon: 'Ⅳ' },
    crossover: { name: '交叉淘汰赛', icon: '⇄' },
    ladder: { name: '分级挑战赛', icon: '⇶' },
    king:   { name: '擂台赛', icon: '♛' },
    bridge: { name: '全员名次排定赛', icon: '⌗' }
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
    if (type === 'swissko') return {
      // 特殊瑞士轮（Worlds 式）：轮数 = needWins + needLosses - 1（3/3 → 5 轮，只读展示）
      rounds: 5, needWins: 3, needLosses: 3, winPts: 1, drawPts: 0.5, byePts: 1,
      mapWinPts: 0, mapDrawPts: 0, mapPtsMode: 'result',
      rankBy: 'wins', tiebreak: ['md', 'rd', 'opp']
    };
    if (type === 'bridge') return { groups: 1, bridgeMain: 'single', bo: 3 };
    if (type === 'single') return { groups: 1, thirdPlace: true, exact: { fifth: false, seventh: false } };
    if (type === 'double') return { groups: 1, grandReset: true, exact: { fifth: false, seventh: false } };
    if (type === 'triple') return { groups: 1, gfMode: 'series', exact: { fifth: false, seventh: false } };
    // 四败：wb/lb1/lb2/lb3 结构全由 N 推出（无需 needWins 类配置）；EXACT 走 appendExact
    // （exactBatches 的 lb3 批次，缺省 exact 全关 = 零生成）；让命系列赛仍不接入
    if (type === 'quad') return { groups: 1 };
    if (type === 'ladder') return { groups: 1, ladderDouble: 0, exact: { fifth: false, seventh: false } };
    // 擂台赛：1号坐擂、2..N种子排队、败者回队尾；7 个夺冠条件可任意勾选并按自定义顺序判定
    if (type === 'king') return {
      groups: 1, kingConds: ['streak', 'wins'],
      kingOrder: ['wins', 'streak', 'beatAll', 'distinct', 'defend', 'lead', 'mapPts'],
      kingWin: 5, kingStreak: 3, kingBeatAll: 0, kingDistinct: 0,
      kingDefend: 0, kingLead: 0, kingMapPts: 0, kingLossLimit: 0,
      kingExact: 0, kingExactTo: 0, kingLB: 0, kingLBMode: 'fifo'
    };
    /* 交叉淘汰赛（两阶段合一）：cross = 阶段结构设置；其余键沿用既有赛制的顶层键，
       旧赛事零变化、导出 JSON 自然携带（阶段一 rr/swiss/swissko 参数 + 阶段二淘汰参数） */
    if (type === 'crossover') return {
      groups: 1,
      cross: { rrType: 'rr', groups: 1, elimType: 'single', cutK: 2 },
      // 阶段一（循环 / 瑞士轮 / 特殊瑞士轮共用键）
      double: false, winPts: 2, drawPts: 1, byePts: 1,
      mapWinPts: 0, mapDrawPts: 0, mapPtsMode: 'result',
      rankBy: 'pts', tiebreak: ['md', 'rd', 'h2h'],
      rounds: 5, needWins: 3, needLosses: 3,
      // 阶段二（单败 / 双败 / 三败共用键）
      thirdPlace: false, exact: { fifth: false, seventh: false },
      grandReset: true, gfMode: 'series', gfRule: 'reset', lbSplit: 1,
      startMode: 'bye', byeFrom: 1, earlyExit: 0, seedPool: { mode: 'none' }
    };
    return {};
  }

  /* at 为数字时插到该下标处（用于事后把附加赛补进已建好的阶段中间），否则追加到末尾 */
  function create(t, def, at, noSrc) {
    var st = {
      id: UT.uid('s'),
      name: def.name || ('第' + (t.stages.length + 1) + '阶段'),
      type: def.type || 'single',
      kind: def.kind === 'final' ? 'final' : def.kind === 'playin' ? 'playin'
        : def.kind === 'revive' ? 'revive' : 'group', // 小组/最终/附加赛/复活赛
      bo: def.bo || 3,
      config: Object.assign(defaultConfig(def.type || 'single'),
        def.kind === 'revive' ? { reviveSlots: [], wildcard: 2, targetSid: '' } : {},
        def.config || {}),
      src: noSrc ? (def.src || null) // 大阶段子阶段：src=null = 块分配（内部附加赛由 def 显式给 src）
        : Object.assign({ mode: t.stages.length ? 'topN' : 'all', n: 4, perGroup: 2 }, def.src || {}),
      teamIds: [],
      groups: null,
      matches: [],
      status: 'draft',
      createdAt: Date.now()
    };
    if (def.lab === 1) st.lab = 1;
    if (typeof at === 'number' && at >= 0 && at < t.stages.length) t.stages.splice(at, 0, st);
    else t.stages.push(st);
    // 立即尝试应用来源：上一阶段已结束则自动填入；否则留空等「应用来源」；
    // noSrc（大阶段子阶段）由块分配队伍，不走来源
    if (!noSrc) applySrc(t, st, true); // soft：新来源（quota/eliminated）未就绪时不打断创建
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
      // 手动/全部队伍/配额/淘汰 的来源不依赖上一阶段名次 → 插入后无需改写
      rewritable: s.mode !== 'manual' && s.mode !== 'all' && s.mode !== 'quota' && s.mode !== 'eliminated'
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
    if (mode !== 'manual' && mode !== 'all' && mode !== 'quota' && mode !== 'eliminated') {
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

  /* ============================================================
   * 大阶段（Block）· 节点序 / 创建 / 填充开赛 / 淘汰收集（V1.0.9.127）
   *   t.blocks = [{id,name,kind,src,split,stageIds}]；子阶段带 blockId 且在
   *   t.stages 中连续排列；nodeSeq 是一切「下一阶段」逻辑的根基（DESIGN-block-lcq §2）。
   * ============================================================ */

  function blocksOf(t) { return Array.isArray(t.blocks) ? t.blocks : []; }

  /* 该阶段所属大阶段（普通阶段 / 旧赛事 → null） */
  function blockOf(t, st) {
    if (!st || !st.blockId) return null;
    var bs = blocksOf(t);
    for (var i = 0; i < bs.length; i++) if (bs[i].id === st.blockId) return bs[i];
    return null;
  }

  function getBlock(t, blkId) {
    if (!blkId) return null;
    var bs = blocksOf(t);
    for (var i = 0; i < bs.length; i++) if (bs[i].id === blkId) return bs[i];
    return null;
  }

  /* 块内子阶段（按 t.stages 中的顺序 = 块内顺序） */
  function stagesOfBlock(t, blkId) {
    return t.stages.filter(function (s) { return s.blockId === blkId; });
  }

  /* 节点序：{type:'stage',st} / {type:'block',blk,stages}。
     扁平遍历 t.stages：无 blockId → 阶段节点；有 blockId 且是该块首个子阶段 →
     整块作为一个 block 节点（后续兄弟跳过）；块记录丢失的残留子阶段按普通阶段兜底。 */
  function nodeSeq(t) {
    var out = [], seen = {};
    var bs = blocksOf(t);
    t.stages.forEach(function (st) {
      if (!st.blockId) { out.push({ type: 'stage', st: st }); return; }
      if (seen[st.blockId]) return;
      seen[st.blockId] = 1;
      var blk = null;
      for (var i = 0; i < bs.length; i++) if (bs[i].id === st.blockId) { blk = bs[i]; break; }
      if (!blk) { out.push({ type: 'stage', st: st }); return; }
      out.push({ type: 'block', blk: blk, stages: stagesOfBlock(t, blk.id) });
    });
    return out;
  }

  /* 下一个节点：子阶段 → 该块之后的节点；普通阶段 → nodeSeq 里的下一个（可能是一个块）。
     串联块（kind='playin'，§9 附加赛大阶段）：非末子阶段的下一节点 = 下一子阶段
     （{type:'stage', st:下一子}）；末子 → 块之后的节点（原逻辑不变）。 */
  function nextNodeOf(t, st) {
    var seq = nodeSeq(t), idx = -1;
    for (var i = 0; i < seq.length; i++) {
      var n = seq[i];
      if (n.type === 'stage' ? n.st === st : n.stages.indexOf(st) >= 0) { idx = i; break; }
    }
    if (idx < 0) return null;
    var cur = seq[idx];
    if (cur.type === 'block' && cur.blk.kind === 'playin') {
      var si = cur.stages.indexOf(st);
      if (si >= 0 && si < cur.stages.length - 1) return { type: 'stage', st: cur.stages[si + 1] };
    }
    return seq[idx + 1] || null;
  }

  /* ---------- quota 条目名次段（§3 四模式，估算安全） ----------
     quotaEntries(t, s, it, allowEst) → {seg:[{tid,rank,g}], est, note}：seg 按签位序（=交错序）；
     g=-1 单池（rank=总名次），g>=0 来源内部组下标（rank=组内名次）。
       topN / rankRange：单池总排名切片，与旧实现逐字节一致；
       perGroupTopN / perGroupRange：来源每个内部组各取，按「名次位外层、组序内层」交错
         （1A,1B…2A,2B…；第 a~b 名则 aA,aB…bA,bB…，镜像 computeSrc 的 perGroup/rankRange）。
     来源有真实分组（已开赛 st.groups）→ FT.groupRows 真实名次；未开赛 → previewSrc 估算名单 +
     config.groups 轮转均分（autoGroups 同款 i%gCount）模拟分组；组数不可解析（≤1/无名单）→
     回退总排名切片并带 note（预览 dim 提示，不抛错）。
     来源没产出名次（如 kind:'playin' 草稿）→ previewSrc 链式估算来源的参赛名单当伪名次
     （未开赛 = 种子/来源顺序）→ est=true 供预览 dim 提示；allowEst=false（应用口径）不递归。
     渲染绝不抛错：取名次失败原样抛给调用方（预览路径都已 try 包裹），previewSrc 递归带深度护栏。 */
  var qEstDepth = 0;
  function quotaSrcList(t, s, allowEst) {
    var pl = null, thrown = null;
    try { pl = FT.placements(s); } catch (e) { thrown = e; }
    if (thrown) throw thrown; // 取名次失败：应用路径照旧抛中文错误，预览由调用方跳过该条目
    if (pl && pl.length) return { list: pl, est: false };
    if (!allowEst || qEstDepth >= 6) return { list: [], est: false }; // 循环引用护栏
    var est = null;
    qEstDepth++;
    try { est = previewSrc(t, s, true); } catch (e2) { est = null; }
    qEstDepth--;
    return (est && est.length) ? { list: est, est: true } : { list: [], est: false };
  }

  /* crossover 来源分流（问题2 / 设计总纲 §4 功能侧）：perGroup* 条目指名「交叉第一阶段·组内名次」
     → 用 FT.crossP1 虚拟子阶段的分组榜（与第一阶段榜同源：真实分组 st.groups + rr/swiss/swisskoRows；
     未开赛按 config.cross.groups 轮转估算，与 FT.crossField 同口径）。
     此前 crossover 落到 FT.groupRows 恒 null（type 不在分支内）→ 回退「teamIds 轮转 + 种子序」当名次，
     小组4~6名取到的是种子序/出线池而非组内名次（用户症状：取不到队、逐位标注缺失）。
     出线条目（topN/rankRange）不走本函数 → 维持现状 FT.placements（出线池/阶段二名次）。 */
  function crossP1GroupRows(s) {
    if (!s || s.type !== 'crossover') return null;
    var cr = (s.config && s.config.cross) || {};
    var p1 = null;
    try { p1 = FT.crossP1(s); } catch (e) { return null; }
    if (!p1) return null;
    if ((!p1.groups || p1.groups.length <= 1) && s.kind !== 'final') {
      var gEst = parseInt(cr.groups, 10) || 1; // 未开赛：crossField 同款轮转均分估算
      if (gEst < 1) gEst = 1;
      if (gEst > 16) gEst = 16;
      if (gEst > 1) {
        var tEst = s.teamIds || [], gsEst = [];
        for (var iEst = 0; iEst < gEst; iEst++) gsEst.push([]);
        tEst.forEach(function (tid, iX) { gsEst[iX % gEst].push(tid); });
        p1.groups = gsEst;
      }
    }
    if (!p1.groups || p1.groups.length <= 1) return null;
    var rowsG = null;
    try {
      if (p1.type === 'swissko') rowsG = p1.groups.map(function (g2, gi) { return FT.swisskoRows(p1, gi); });
      else if (p1.type === 'swiss') rowsG = p1.groups.map(function (g3, gi) { return FT.swissRows(p1, gi); });
      else rowsG = FT.rrRows(p1);
    } catch (eR) { rowsG = null; }
    if (!rowsG || rowsG.length <= 1) return null;
    return rowsG;
  }

  /* quota 条目分组行：已分组 → FT.groupRows；未开赛 → previewSrc 估算名单 + config.groups
     轮转均分模拟；组数不可解析/无名单 → null（调用方回退总排名 + dim 提示）。
     crossover 来源 → crossP1 第一阶段榜（上方分流，问题2）。 */
  function quotaGroupRows(t, s, allowEst) {
    if (!s) return null;
    if (s.type === 'crossover') {
      var xRows = null;
      try { xRows = crossP1GroupRows(s); } catch (eX) { xRows = null; }
      return (xRows && xRows.length > 1) ? xRows : null; // 单组交叉/取不出 → 调用方回退总排名（出线池口径）
    }
    var g = s.kind === 'final' ? 1 : (parseInt(s.config && s.config.groups, 10) || 1);
    if (g <= 1) return null;
    if (s.groups && s.groups.length > 1) {
      var real = null;
      try { real = FT.groupRows(s); } catch (e) { real = null; }
      if (real && real.length > 1) return real;
    }
    var ids = null;
    if (allowEst && s.status === 'draft' && qEstDepth < 6) {
      // 未开赛 → previewSrc 估算名单（链式），估不出再退回已分配的 teamIds
      var estL = null;
      qEstDepth++;
      try { estL = previewSrc(t, s, true); } catch (e2) { estL = null; }
      qEstDepth--;
      ids = (estL && estL.length) ? estL : null;
    }
    if (!ids) ids = (s.teamIds && s.teamIds.length) ? s.teamIds : null;
    if (!ids) return null;
    var buckets = [];
    for (var i = 0; i < g; i++) buckets.push([]);
    ids.forEach(function (tid, i2) { buckets[i2 % g].push({ tid: tid }); }); // autoGroups 同款轮转
    return buckets.filter(function (b) { return b.length; });
  }

  function quotaEntries(t, s, it, allowEst) {
    it = it || {};
    if (!s) return { seg: [], est: false, note: '' };
    if (allowEst === undefined) allowEst = true;
    var isRR = it.mode === 'rankRange' || it.mode === 'perGroupRange';
    var rf = isRR ? UT.clamp(parseInt(it.from, 10) || 1, 1, 64) : 1;
    var rt = isRR ? UT.clamp(parseInt(it.to, 10) || rf, rf, 64)
      : UT.clamp(parseInt(it.n, 10) || 4, 1, 64);
    if (it.mode === 'perGroupTopN' || it.mode === 'perGroupRange') {
      var rows = null;
      try { rows = quotaGroupRows(t, s, allowEst); } catch (e) { rows = null; }
      if (rows && rows.length > 1) {
        var segG = [];
        for (var rk = rf; rk <= rt; rk++) { // 名次位外层、组序内层（镜像 computeSrc）
          for (var gi = 0; gi < rows.length; gi++) {
            var one = rows[gi] && rows[gi][rk - 1];
            if (one && one.tid) segG.push({ tid: one.tid, rank: rk, g: gi });
          }
        }
        var plG = null;
        try { plG = FT.placements(s); } catch (eG) { plG = null; }
        /* crossover：placements 恒非空（出线池估算）→ est 以「第一阶段是否已结束」为准，
           未结束的组内名次是估算 → 预览 dim「按估算名单占位」如实提示 */
        var estG = !(plG && plG.length);
        if (s.type === 'crossover') { try { estG = !FT.crossPhase1Done(s); } catch (eX2) { /* 保持 estG */ } }
        return { seg: segG, est: estG, note: '' };
      }
      // 组数不可解析（≤1 / 来源无名单）→ 回退总排名切片 + dim 提示（不抛错）
      var fb = quotaSrcList(t, s, allowEst);
      var segF = [];
      fb.list.slice(rf - 1, rt).forEach(function (tid, i) {
        if (tid) segF.push({ tid: tid, rank: rf + i, g: -1 });
      });
      return { seg: segF, est: fb.est, note: '来源无分组结构，按总排名取' };
    }
    var sl = quotaSrcList(t, s, allowEst);
    var seg = [];
    sl.list.slice(rf - 1, rt).forEach(function (tid, i) {
      if (tid) seg.push({ tid: tid, rank: rf + i, g: -1 });
    });
    return { seg: seg, est: sl.est, note: '' };
  }

  /* ---------- quota 来源（§3）：按 items 顺序拼接去重，顺序即签位序 ----------
     requireDone=true（应用）：任一来源阶段未结束 → 抛带阶段名的中文错误；
     false（预览/估算）：来源已结束用最终名次、未结束按现名次估算，失败条目跳过。 */
  function computeQuota(t, st, requireDone) {
    var items = (st.src && st.src.items) || [];
    if (!items.length) {
      if (requireDone) throw new Error('「' + st.name + '」未配置配额来源条目');
      return null;
    }
    var out = [], seen = {};
    for (var i = 0; i < items.length; i++) {
      var it = items[i] || {};
      var s = null;
      for (var j = 0; j < t.stages.length; j++) if (t.stages[j].id === it.sid) { s = t.stages[j]; break; }
      if (!s) {
        if (requireDone) throw new Error('配额来源引用了不存在的阶段');
        continue; // 估算：失败条目跳过
      }
      if (requireDone && s.status !== 'done') {
        throw new Error('来源阶段「' + s.name + '」尚未结束，「' + st.name + '」无法开始');
      }
      var seg = null;
      try {
        // 四模式统一走 quotaEntries：旧 topN/rankRange 单池口径逐字节不变；
        // perGroup* 按组交错；预览口径下来源无名次 → 链式估算来源参赛名单（allowEst=!requireDone）
        var ents = quotaEntries(t, s, it, !requireDone);
        seg = ents.seg.map(function (e) { return e.tid; });
      } catch (e) {
        if (requireDone) throw e;
        continue; // 估算失败条目跳过
      }
      if (!seg) continue;
      seg.forEach(function (tid) {
        if (tid && !seen[tid]) { seen[tid] = 1; out.push(tid); }
      });
    }
    return out;
  }

  /* ---------- LCQ 淘汰收集（§4 eliminated） ----------
     collectEliminated(t, lcqDef, requireDone)：
       lcqDef 可传块对象 / {id:块id} / 某个子阶段（用其 blockId）/ 裸阶段（回退唯一 lcq）；
       fromStageIds、rankRange 可直接给在 def 上，也可放在 def.src 里。
     口径：参加过 LCQ 之前所列阶段（缺省=之前全部阶段）、且未出现在 LCQ 之后任何阶段的队伍；
     名次 = 该队在所列阶段中「最后参加的那个阶段」的最终名次（rankRange 过滤）；
     返回按名次升序（同名次按全局种子序）。
     requireDone=true：所列前置阶段未全部结束 → 抛错（带阶段名）；false = 估算（预览，不抛）。 */
  function collectEliminated(t, lcqDef, requireDone) {
    lcqDef = lcqDef || {};
    var blk = null;
    if (Array.isArray(lcqDef.stageIds)) blk = lcqDef;
    else if (lcqDef.blockId) blk = getBlock(t, lcqDef.blockId);
    else if (lcqDef.id) blk = getBlock(t, lcqDef.id);
    if (!blk) {
      var lcqs = blocksOf(t).filter(function (b) { return b.kind === 'lcq'; });
      if (lcqs.length === 1) blk = lcqs[0];
      else if (lcqs.length > 1) throw new Error('赛事有多个 LCQ，无法确定收集范围');
      else throw new Error('赛事中还没有 LCQ 大阶段');
    }
    var seq = nodeSeq(t), lcqIdx = -1, i;
    for (i = 0; i < seq.length; i++) {
      if (seq[i].type === 'block' && seq[i].blk.id === blk.id) { lcqIdx = i; break; }
    }
    if (lcqIdx < 0) throw new Error('LCQ「' + blk.name + '」没有子阶段，无法确定位置');
    // 消费方是某个阶段时（如带 eliminated 来源的阶段），它自身不算「LCQ 之后」，保证重复应用幂等
    var selfSt = (lcqDef && typeof lcqDef.type === 'string' && !Array.isArray(lcqDef.stageIds)) ? lcqDef : null;
    var before = [], after = [];
    seq.forEach(function (nd, i2) {
      var arr = nd.type === 'stage' ? [nd.st] : nd.stages;
      if (i2 < lcqIdx) before = before.concat(arr);
      else if (i2 > lcqIdx) after = after.concat(arr.filter(function (s) { return s !== selfSt; }));
    });
    var fromIds = lcqDef.fromStageIds || (lcqDef.src && lcqDef.src.fromStageIds) || null;
    var rr = lcqDef.rankRange || (lcqDef.src && lcqDef.src.rankRange) || null;
    var pool = before;
    if (Array.isArray(fromIds) && fromIds.length) {
      var idset = {};
      fromIds.forEach(function (x) { idset[x] = 1; });
      pool = before.filter(function (s) { return idset[s.id]; });
      if (!pool.length) throw new Error('LCQ 的来源阶段都不在 LCQ 之前');
    }
    if (requireDone) {
      for (i = 0; i < pool.length; i++) {
        if (pool[i].status !== 'done') {
          throw new Error('来源阶段「' + pool[i].name + '」尚未结束，无法收集淘汰队伍');
        }
      }
    }
    // 候选 = 参加过所列阶段的队伍（按 nodeSeq 首见序），扣除 LCQ 之后任何阶段出现过的队伍
    var cand = {}, order = [];
    pool.forEach(function (s) {
      (s.teamIds || []).forEach(function (tid) {
        if (tid && !cand[tid]) { cand[tid] = 1; order.push(tid); }
      });
    });
    var afterSet = {};
    after.forEach(function (s) {
      (s.teamIds || []).forEach(function (tid) { if (tid) afterSet[tid] = 1; });
    });
    var rows = [];
    order.forEach(function (tid) {
      if (afterSet[tid]) return; // LCQ 之后还出场 → 未淘汰
      var last = null;
      for (var j = 0; j < pool.length; j++) {
        if ((pool[j].teamIds || []).indexOf(tid) >= 0) last = pool[j]; // 最后参加的所列阶段
      }
      if (!last) return;
      var rank = 0;
      try { rank = FT.placements(last).indexOf(tid) + 1; } catch (e) { rank = 0; }
      if (rank <= 0) return;
      rows.push({ tid: tid, rank: rank });
    });
    if (rr) {
      var rrf = UT.clamp(parseInt(rr.from, 10) || 1, 1, 999);
      var rrt = UT.clamp(parseInt(rr.to, 10) || 999, rrf, 999);
      rows = rows.filter(function (r) { return r.rank >= rrf && r.rank <= rrt; });
    }
    var seedIdx = {};
    (t.teams || []).forEach(function (tm, i3) { seedIdx[tm.id] = i3; });
    rows.sort(function (a, b) {
      return a.rank - b.rank || (seedIdx[a.tid] || 0) - (seedIdx[b.tid] || 0);
    });
    return rows.map(function (r) { return r.tid; });
  }

  /* 创建大阶段：def = {name, kind:'group'|'lcq'|'playin', src, split, subs:[{name,type,config,…}]}
     生成块 + 按 subs 逐个创建真实子阶段（连续追加、带 blockId、src=null=块分配；
     内部附加赛子阶段由 subs[i].src 显式给出，如 quota）。kind='playin'（§9 串联块）：
     子阶段串联执行，subs[i].src 可用 '$subN' 占位符指名第 N 个子阶段（创建后自动解析为真实 id），
     blk.exitN = 块出口（末子前 K 名，默认 2，下一阶段来源骨架用）。返回 block。
     基础校验：subs≥1、lcq 每赛事唯一。 */
  function createBlock(t, def) {
    def = def || {};
    var subs = def.subs || [];
    if (!Array.isArray(subs) || subs.length < 1) throw new Error('大阶段至少需要 1 个子阶段');
    var kind = def.kind === 'lcq' ? 'lcq' : (def.kind === 'playin' ? 'playin' : 'group');
    if (kind === 'lcq') {
      var has = blocksOf(t).some(function (b) { return b.kind === 'lcq'; });
      if (has) throw new Error('每个赛事只能有一个 LCQ');
    }
    var blk = {
      id: UT.uid('b'),
      name: def.name || (kind === 'lcq' ? 'LCQ' : '大阶段' + (blocksOf(t).length + 1)),
      kind: kind,
      src: Object.assign({ mode: 'all' }, def.src || {}),
      split: def.split === 'snake' ? 'snake' : 'seed-order',
      stageIds: []
    };
    if (kind === 'playin') blk.exitN = UT.clamp(parseInt(def.exitN, 10) || 2, 1, 64); // 块出口 = 末子前 K 名
    if (!Array.isArray(t.blocks)) t.blocks = [];
    t.blocks.push(blk);
    subs.forEach(function (sd) {
      sd = sd || {};
      var st = create(t, {
        name: sd.name, type: sd.type, kind: sd.kind, bo: sd.bo,
        config: sd.config, src: sd.src || null
      }, undefined, true); // noSrc：块分配，不走来源
      st.blockId = blk.id;
      blk.stageIds.push(st.id);
    });
    // '$subN' 占位符 → 真实子阶段 id（串联块：后一个子阶段的 quota 指向前一子阶段，创建时才知道 id）
    blk.stageIds.forEach(function (sidN) {
      var stN = null;
      for (var jN = 0; jN < t.stages.length; jN++) if (t.stages[jN].id === sidN) { stN = t.stages[jN]; break; }
      if (!stN || !stN.src || !Array.isArray(stN.src.items)) return;
      stN.src.items.forEach(function (itN) {
        if (itN && typeof itN.sid === 'string' && itN.sid.indexOf('$sub') === 0) {
          var tgtN = blk.stageIds[parseInt(itN.sid.slice(4), 10)];
          if (tgtN) itN.sid = tgtN;
        }
      });
    });
    return blk;
  }

  /* 分入子阶段（split）：
     'seed-order' 按种子序连续均分（前 r 段多 1 队）；
     'snake' 蛇形（第 i 队 → 轮次 floor(i/k)、位次 i%k，偶数轮正序、奇数轮倒序），各段人数差 ≤1。 */
  function splitInto(subs, teams, split) {
    var k = subs.length, n = teams.length, out = subs.map(function () { return []; });
    if (!k) return out;
    if (split === 'snake') {
      var idx = 0;
      for (var r = 0; idx < n; r++) {
        for (var p = 0; p < k && idx < n; p++) {
          out[r % 2 === 0 ? p : k - 1 - p].push(teams[idx++]);
        }
      }
    } else {
      var base = Math.floor(n / k), rem = n % k, at = 0;
      for (var i = 0; i < k; i++) {
        var size = base + (i < rem ? 1 : 0);
        out[i] = teams.slice(at, at + size);
        at += size;
      }
    }
    subs.forEach(function (s, i) { s.teamIds = out[i]; s.groups = null; });
    return out;
  }

  /* 块的来源队伍：all=全部；topN/rankRange=前一节点（块之前那个阶段，前一节点是块则取其末个子阶段）的名次；
     eliminated=LCQ 收集（§4）。topN/rankRange/eliminated 要求来源已结束（抛中文错误带阶段名）。 */
  function blockSrcTeams(t, blk) {
    var src = (blk && blk.src) || { mode: 'all' };
    var mode = src.mode || 'all';
    if (mode === 'all') {
      var asub = stagesOfBlock(t, blk.id);
      return entryFilterAll(t, asub[0] || null); // 块填充按块起始子阶段下标过滤 entry
    }
    if (mode === 'eliminated') return collectEliminated(t, blk, true);
    /* 配额填充（§3，附加赛大阶段常用「甲组第a~b名 + 乙组第c~d名」）：与阶段侧 applySrc 同口径
       走 computeQuota（blk.src.items / blk.name 天然满足其入参）；此前无此分支 →
       startBlock 直接抛「未知的大阶段来源：quota」，附加赛大阶段根本开不了赛（症状3根因）。 */
    if (mode === 'quota') return entryMerge(t, blk, computeQuota(t, blk, true));
    if (mode === 'topN' || mode === 'rankRange') {
      var seq = nodeSeq(t), bi = -1, i;
      for (i = 0; i < seq.length; i++) {
        if (seq[i].type === 'block' && seq[i].blk.id === blk.id) { bi = i; break; }
      }
      if (bi <= 0) throw new Error('「' + blk.name + '」前面没有可取名次的阶段');
      var pn = seq[bi - 1];
      var prev = pn.type === 'stage' ? pn.st : pn.stages[pn.stages.length - 1];
      if (!prev) throw new Error('「' + blk.name + '」前面没有可取名次的阶段');
      if (prev.status !== 'done') {
        throw new Error('来源阶段「' + prev.name + '」尚未结束，无法开始「' + blk.name + '」');
      }
      if (mode === 'topN') {
        var n = UT.clamp(parseInt(src.n, 10) || 4, 1, 64);
        return FT.placements(prev).slice(0, n);
      }
      var rf = UT.clamp(parseInt(src.from, 10) || 1, 1, 64);
      var rt = UT.clamp(parseInt(src.to, 10) || rf, rf, 64);
      return FT.placements(prev).slice(rf - 1, rt);
    }
    throw new Error('未知的大阶段来源：' + mode);
  }

  /* 开赛大阶段：取源队伍 → split 分入子阶段（src=null 的块分配子阶段）→ 子阶段各自独立 start。
     有来源的子阶段（内部附加赛 quota 等）只做软应用：来源就绪才一并开赛，否则留待后续单独开；
     块内子阶段互不读写结果。单阶段旧路径（Stage.start）零变化。返回 {blk, teams, started}。 */
  function startBlock(t, blk) {
    blk = typeof blk === 'string' ? getBlock(t, blk) : blk;
    if (!blk) throw new Error('找不到该大阶段');
    var subs = stagesOfBlock(t, blk.id);
    if (!subs.length) throw new Error('「' + blk.name + '」没有子阶段');
    var teams = blockSrcTeams(t, blk);
    if (!teams || teams.length < 2) throw new Error('「' + blk.name + '」的来源不足 2 支队伍');
    var assigned = subs.filter(function (s) { return !s.src; });
    var allDraft = assigned.every(function (s) { return s.status === 'draft'; });
    if (allDraft && assigned.length && assigned.some(function (s) { return !(s.teamIds || []).length; })) {
      splitInto(assigned, teams, blk.split); // 仅全新块才重新分配（避免覆盖已开赛子阶段）
      assigned.forEach(function (s) {
        if ((s.teamIds || []).length < 2) {
          throw new Error('「' + s.name + '」参赛队伍不足 2 支（来源 ' + teams.length +
            ' 队 / ' + assigned.length + ' 个子阶段）');
        }
      });
    }
    // entry === 子阶段的队伍：块分配之外按出场阶段并入该子阶段（DESIGN §5，全局种子序）
    var seedIdxE = {};
    t.teams.forEach(function (x, xi) { seedIdxE[x.id] = xi; });
    subs.forEach(function (sE) {
      if (sE.status !== 'draft') return;
      var extraE = t.teams.filter(function (x) {
        return x.entry === sE.id && (sE.teamIds || []).indexOf(x.id) < 0;
      });
      if (!extraE.length) return;
      sE.teamIds = (sE.teamIds || []).concat(extraE.map(function (x) { return x.id; }))
        .sort(function (a, b) { return (seedIdxE[a] || 0) - (seedIdxE[b] || 0); });
      sE.groups = null;
    });
    var started = [];
    subs.forEach(function (s) {
      if (s.status !== 'draft') return;
      if (s.src) applySrc(t, s, true); // 来源子阶段（如内部附加赛）：就绪才填入
      if ((s.teamIds || []).length < 2) return; // 来源未就绪 → 留待 UI 后续单独开赛
      start(t, s);
      started.push(s);
    });
    return { blk: blk, teams: teams, started: started };
  }

  /* 块的「全部完成」= 所有子阶段 status==='done'（空块不算完成） */
  function blockDone(t, blk) {
    blk = typeof blk === 'string' ? getBlock(t, blk) : blk;
    if (!blk) return false;
    var subs = stagesOfBlock(t, blk.id);
    return subs.length > 0 && subs.every(function (s) { return s.status === 'done'; });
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

  /* 依据 src 计算本阶段参赛队伍（有序 = 种子序）。
     soft=true（创建时自动应用）：新来源未就绪时静默保留现状，与旧模式「上一阶段未打完」同口径。 */
  function applySrc(t, st, soft) {
    if (!st.src) return st.teamIds; // 大阶段子阶段（块分配，src=null）
    if (st.src.mode === 'quota' || st.src.mode === 'eliminated') {
      var got;
      try {
        got = st.src.mode === 'quota' ? computeQuota(t, st, true) : collectEliminated(t, st, true);
        got = applyRights(t, st, entryMerge(t, st, got), true); // 末段：复活权利（fromSid 未结束 → 中文错误）
      } catch (e) {
        if (soft) return st.teamIds; // 创建路径不打断（同旧模式「来源未就绪」）
        throw e;
      }
      st.teamIds = got || [];
      st.groups = null;
      return st.teamIds;
    }
    var prev = prevStage(t, st);
    if (!prev) {
      if (st.src.mode === 'manual') return st.teamIds;
      st.teamIds = entryFilterAll(t, st);
      return st.teamIds;
    }
    if (prev.status !== 'done') return st.teamIds; // 上一阶段还没打完
    if (st.src.mode !== 'manual') {
      var rIss = rightsIssue(t, st); // 复活权利：fromSid 阶段必须已结束
      if (rIss) {
        if (!soft) throw new Error(rIss); // 带阶段名的中文错误（应用路径）
        return st.teamIds; // soft：权利未就绪 → 整段不打断、留待正式应用
      }
    }
    var next = computeSrc(t, st, prev);
    if (next) st.teamIds = next;
    st.groups = null; // 队伍变了，小组重新分配
    return st.teamIds;
  }

  /* ---------- 队伍出场阶段 entry（DESIGN §5） ----------
     team.entry = <stageId>：该队从该阶段起参赛，之前完全不参赛（不占签位、不进榜单）。
     比较一律用 t.stages 扁平下标：无 entry（旧赛事）→ 0；entry 指向大阶段 id → 其首个子阶段下标；
     entry 指向已删除阶段 → 0（按默认处理）。旧赛事恒为 0，行为逐字节不变。 */
  function entryIdxOf(t, tm) {
    if (!tm || !tm.entry) return 0;
    for (var i = 0; i < t.stages.length; i++) if (t.stages[i].id === tm.entry) return i;
    var esub = stagesOfBlock(t, tm.entry); // entry 指向大阶段 id → 取首个子阶段
    if (esub.length) {
      var j = t.stages.indexOf(esub[0]);
      if (j >= 0) return j;
    }
    return 0;
  }

  /* all 来源过滤：只留 entry ≤ 本阶段下标的队伍（保持 t.teams 全局种子序）。
     st 缺失/不在 t.stages 中 → 原样返回全部（兜底，不改变旧行为）。 */
  function entryFilterAll(t, st) {
    var ids = t.teams.map(function (x) { return x.id; });
    var si = st ? t.stages.indexOf(st) : -1;
    if (si < 0) return ids;
    return t.teams.filter(function (x) { return entryIdxOf(t, x) <= si; })
      .map(function (x) { return x.id; });
  }

  /* 来源类合并：把 entry === 本阶段的队伍并入来源结果；有实际并入者时按全局种子序
     （t.teams 顺序）整体合并排序（DESIGN §5）。无并入者 → 原样返回 ids，
     旧赛事（无 entry）逐字节不变。ids 为 null/缺 st 时原样返回。 */
  function entryMerge(t, st, ids) {
    if (!ids || !st) return ids;
    var seen = {}, joiner = false;
    ids.forEach(function (id) { seen[id] = 1; });
    t.teams.forEach(function (x) {
      if (x.entry === st.id && !seen[x.id]) { seen[x.id] = 1; joiner = true; }
    });
    if (!joiner) return ids;
    var out = [], inTeams = {};
    t.teams.forEach(function (x) { inTeams[x.id] = 1; if (seen[x.id]) out.push(x.id); });
    ids.forEach(function (id) { if (!inTeams[id]) out.push(id); }); // 兜底：来源里不在名册的 id 保序放末尾
    return out;
  }

  /* ---------- 可选额外权利（复活牌，DESIGN §8） ----------
     st.rights = [{fromSid, n, perGroup}]：fromSid 阶段前 N 名里没拿到常规名额的队伍，
     挤占本阶段常规末位——总票数不变、持牌者垫底种子、冠先亚后；U=0（都进了常规）完全不变。
     旧赛事无 rights 字段 → applyRights 逐字节原样返回 F。 */
  function stageById(t, sid) {
    for (var i = 0; i < t.stages.length; i++) if (t.stages[i].id === sid) return t.stages[i];
    return null;
  }

  /* 权利就绪检查：返回中文错误串（无权利/已就绪 → null）；apply 据此 throw，soft/预览据此跳过 */
  function rightsIssue(t, st) {
    var rs = st && st.rights;
    if (!Array.isArray(rs) || !rs.length) return null;
    for (var i = 0; i < rs.length; i++) {
      var r = rs[i];
      if (!r || !r.fromSid) continue;
      var s = stageById(t, r.fromSid);
      if (!s) return '复活权利引用了不存在的阶段（' + st.name + '）';
      if (s.status !== 'done') return '复活权利来源阶段「' + s.name + '」尚未结束，「' + st.name + '」无法开始';
    }
    return null;
  }

  /* 持牌者 = fromSid 阶段前 N 名（按名次序 = 冠先亚后）：perGroup → 分组行每组前 n 按组交错
     （1A,1B…2A,2B…），否则/分组行不可用 → placements 前 n。返回 [{tid, rank, g}]（g=-1 单池）；
     引用坏阶段 → null。估算安全：取名次失败按 []，预览渲染路径绝不抛错。 */
  function rightsHolders(t, r) {
    var s = stageById(t, r.fromSid);
    if (!s) return null;
    var n = UT.clamp(parseInt(r.n, 10) || 1, 1, 64);
    var out = [];
    if (r.perGroup) {
      var rows = null;
      try { rows = FT.groupRows(s); } catch (e) { rows = null; }
      if (!rows || rows.length < 2) { try { rows = estGroupRows(s); } catch (e2) { rows = null; } }
      if (rows && rows.length > 1) {
        for (var rk = 1; rk <= n; rk++) {
          for (var g = 0; g < rows.length; g++) {
            var row = rows[g] && rows[g][rk - 1];
            if (row && row.tid) out.push({ tid: row.tid, rank: rk, g: g });
          }
        }
      }
    }
    if (!out.length) {
      var pl = [];
      try { pl = FT.placements(s) || []; } catch (e3) { pl = []; }
      pl.slice(0, n).forEach(function (tid, i) { if (tid) out.push({ tid: tid, rank: i + 1, g: -1 }); });
    }
    return out;
  }

  /* 权利应用（§8 步骤 4）：strict=true → 先校验 fromSid 阶段全部 done（否则抛带阶段名的中文错误）；
     strict=false → 估算口径（预览）。多条按配置顺序处理；无 rights → F 原样返回。 */
  function applyRights(t, st, F, strict) {
    var rs = st && st.rights;
    if (!Array.isArray(rs) || !rs.length) return F;
    if (strict) { var iss = rightsIssue(t, st); if (iss) throw new Error(iss); }
    if (!F) return F;
    var out = F;
    for (var i = 0; i < rs.length; i++) {
      var r = rs[i];
      if (!r || !r.fromSid) continue;
      var holders = rightsHolders(t, r);
      if (!holders || !holders.length) continue;
      var seen = {};
      out.forEach(function (x) { seen[x] = 1; });
      var users = [];
      holders.forEach(function (h) { if (!seen[h.tid]) { seen[h.tid] = 1; users.push(h.tid); } });
      if (!users.length) continue; // U=0：持牌者都进了常规名额 → 完全不变
      out = out.slice(0, Math.max(0, out.length - users.length)).concat(users);
    }
    return out;
  }

  /* 复活席位标注（ui.buildOrgLabels）：相对常规名单 F 的持牌者 → [{tid, name, rank, g}] */
  function rightsUsers(t, st, F) {
    var rs = st && st.rights;
    if (!Array.isArray(rs) || !rs.length || !F) return [];
    var out = [], seen = {};
    F.forEach(function (x) { seen[x] = 1; });
    for (var i = 0; i < rs.length; i++) {
      var r = rs[i];
      if (!r || !r.fromSid) continue;
      var holders = rightsHolders(t, r);
      if (!holders) continue;
      var s = stageById(t, r.fromSid);
      var nm = s ? s.name : '来源阶段';
      for (var h = 0; h < holders.length; h++) {
        var hd = holders[h];
        if (!hd.tid || seen[hd.tid]) continue;
        seen[hd.tid] = 1;
        out.push({ tid: hd.tid, name: nm, rank: hd.rank, g: hd.g });
      }
    }
    return out;
  }

  /* 预览用：不看上一阶段是否结束、不落库（按当前名次估算晋级名单）。
     新来源（quota/eliminated）：来源已结束用最终名次，未结束按现有估算口径逐条估算再合并；
     预览在渲染路径上绝不抛错，失败回退现有 teamIds。 */
  /* 块 fill 的软估算（preview 口径，绝不抛错）：与 blockSrcTeams 同源，但来源未结束也按
     当前名次估；quota → computeQuota(false)（blk.src.items/name 满足其入参）。 */
  function blockFillEst(t, blk) {
    var src = (blk && blk.src) || { mode: 'all' };
    var mode = src.mode || 'all';
    if (mode === 'quota') {
      try { return entryMerge(t, blk, computeQuota(t, blk, false)) || []; } catch (e) { return []; }
    }
    if (mode === 'eliminated') {
      try { return collectEliminated(t, blk, false) || []; } catch (e2) { return []; }
    }
    if (mode === 'topN' || mode === 'rankRange') {
      try {
        var seqE = nodeSeq(t), biE = -1;
        for (var iE = 0; iE < seqE.length; iE++) {
          if (seqE[iE].type === 'block' && seqE[iE].blk.id === blk.id) { biE = iE; break; }
        }
        if (biE <= 0) return [];
        var pnE = seqE[biE - 1];
        var prevE = pnE.type === 'stage' ? pnE.st : pnE.stages[pnE.stages.length - 1];
        if (!prevE) return [];
        var plE = FT.placements(prevE) || [];
        if (mode === 'topN') return plE.slice(0, UT.clamp(parseInt(src.n, 10) || 4, 1, 64));
        var rfE = UT.clamp(parseInt(src.from, 10) || 1, 1, 64);
        var rtE = UT.clamp(parseInt(src.to, 10) || rfE, rfE, 64);
        return plE.slice(rfE - 1, rtE);
      } catch (e3) { return []; }
    }
    var subsE = stagesOfBlock(t, blk.id);
    return entryFilterAll(t, subsE[0] || null);
  }

  /* 块统一分配子阶段（src=null）未开赛时的估算名单 = 本子阶段在块 fill 中的份额。
     分入口径与 splitInto 逐字同构（seed-order 连续分段 / snake 交错），只读不落库。
     供 previewSrc 链式估算：下游 quota 条目（如「附加赛·每组前N」）在块未开赛时也能
     逐位标注 + 按估算名单占位（症状2：此前 previewSrc 直接回 [] → 条目静默丢弃）。 */
  function blockSubShare(t, st) {
    var blk = st && st.blockId ? getBlock(t, st.blockId) : null;
    if (!blk) return [];
    var fill = blockFillEst(t, blk);
    if (!fill || !fill.length) return [];
    var assigned = stagesOfBlock(t, blk.id).filter(function (x) { return !x.src; });
    var k = assigned.length;
    if (k <= 1) return fill;
    var idx = assigned.indexOf(st);
    if (idx < 0) return fill;
    var n = fill.length, out = [];
    if (blk.split === 'snake') {
      var ptr = 0;
      for (var r = 0; ptr < n; r++) {
        for (var p = 0; p < k && ptr < n; p++) {
          var tgt = (r % 2 === 0) ? p : k - 1 - p;
          if (tgt === idx) out.push(fill[ptr]);
          ptr++;
        }
      }
      return out;
    }
    var base = Math.floor(n / k), rem = n % k, at = 0;
    for (var s = 0; s < k; s++) {
      var sz = base + (s < rem ? 1 : 0);
      if (s === idx) return fill.slice(at, at + sz);
      at += sz;
    }
    return out;
  }

  function previewSrc(t, st, skipRights) {
    if (!st.src) {
      /* 块统一分配子阶段（src=null）：已分入 → 原样返回；未开赛 → 按块 fill 链式估算本子阶段份额 */
      if ((st.teamIds || []).length) return st.teamIds.slice();
      var shareE = blockSubShare(t, st);
      return shareE.length ? shareE : [];
    }
    if (st.src.mode === 'quota' || st.src.mode === 'eliminated') {
      var got = null;
      try {
        got = st.src.mode === 'quota' ? computeQuota(t, st, false) : collectEliminated(t, st, false);
      } catch (e) { got = null; }
      if (!(got && got.length)) return (st.teamIds || []).slice();
      var mgP = entryMerge(t, st, got);
      return skipRights ? mgP : applyRights(t, st, mgP, false); // 末段：复活权利（估算，不抛错）
    }
    var prev = prevStage(t, st);
    if (!prev) {
      return st.src.mode === 'manual'
        ? (st.teamIds || []).slice()
        : entryFilterAll(t, st);
    }
    var pvR = skipRights ? computeSrcBase(t, st, prev) : computeSrc(t, st, prev);
    return pvR || (st.teamIds || []).slice();
  }

  /* 组合来源拆分（V1.0.0.52）：直通部分（上上阶段前K，分组交错）+ 附加赛部分（每组前X/总榜前X）。
     返回 {direct:[{tid,rank,g}], piW:[{tid,rank,g}]}，g=-1 表示单池（rank=总名次），g>=0 为组下标（rank=组内名次）。
     供 computeSrc（取队）与 ui.buildOrgLabels（预览席位标注）共用，保证口径一致；上一阶段未结束时按当前名次估算。 */
  function srcSplit(t, st, prev) {
    var K = UT.clamp(parseInt(st.src.perGroup, 10) || 2, 1, 64);
    var X = UT.clamp(parseInt(st.src.pi, 10) || 1, 0, 64);
    var pIdx = t.stages.indexOf(prev);
    var adj = pIdx > 0 ? t.stages[pIdx - 1] : null; // 紧邻前一阶段（附加赛自身来源估算的上一节点）
    /* 直通半边的「上上阶段」按节点感知取：prev 是大阶段（如附加赛块 kind='playin'）的子阶段时
       跳过整块、取块前那个阶段——否则块内兄弟（附加赛自己的子阶段）被错当「上上阶段」，
       直通半边只剩附加赛自己的队伍、前 K 名半边整体丢失（修「小组前 K + 附加赛每组前 X」）。
       块前没有阶段 → base=null → 直通半边为空（与旧 pIdx<=0 口径一致）。 */
    var base = adj;
    if (prev && prev.blockId) {
      var subsP = stagesOfBlock(t, prev.blockId);
      var fiP = subsP.length ? t.stages.indexOf(subsP[0]) : -1;
      base = fiP > 0 ? t.stages[fiP - 1] : null;
    }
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
      // 附加赛还没拿到队伍（上一阶段未结束）→ 按其来源从紧邻前一阶段当前名次估算参赛名单
      if ((!piStage.teamIds || !piStage.teamIds.length) && adj) {
        var estPi = piStage.src ? computeSrc(t, piStage, adj) : (blockSubShare(t, piStage) || []);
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
    return { direct: direct, piW: piW, base: base };
  }

  /* 来源计算（prev 已存在）；manual 返回 null = 保留现有选择。
     末段统一叠加可选额外权利（DESIGN §8）：估算口径不抛错（apply 的 done 校验在 applySrc） */
  function computeSrc(t, st, prev) {
    var F = computeSrcBase(t, st, prev);
    if (F == null) return null;
    return applyRights(t, st, F, false);
  }

  /* 该阶段是否附加赛节点：独立附加赛（kind='playin'），或所属大阶段是附加赛块（如块的末子） */
  function isPlayinNode(t, st) {
    if (!st) return false;
    if (st.kind === 'playin') return true;
    var b = blockOf(t, st);
    return !!(b && b.kind === 'playin');
  }

  /* 常规来源计算（不含复活权利）；manual 返回 null = 保留现有选择 */
  function computeSrcBase(t, st, prev) {
    var mode = st.src.mode;
    // 新来源不依赖 prev；此处一律按估算口径计算（是否要求来源 done 由 applySrc/previewSrc 各自把关）
    if (mode === 'quota') return entryMerge(t, st, computeQuota(t, st, false));
    if (mode === 'eliminated') return entryMerge(t, st, collectEliminated(t, st, false));
    if (mode === 'all') return entryFilterAll(t, st);
    if (mode === 'manual') return null;
    var out = [];
    if (mode === 'perGroup') {
      if (prev && prev.type === 'king') throw new Error('擂台赛为单池赛制，不支持「每组前 K 名」来源，请改用「总名次前 N 名」');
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
      var prevR = prev;
      /* 「上一阶段第 a ~ b 名（附加赛来源）」消费附加赛时：附加赛还没有队伍名单
         （其来源未就绪 / 附加赛块末子尚未分队开赛）→ 名次表为空、预览取不到队伍「识别不了」。
         此时按附加赛自身的来源链估算出阵容当伪名次（与 srcSplit 估算口径同源），
         只在 prev 是附加赛节点时启用，其余 rankRange 消费方（含 items 配额条目、块 fill）
         逐字节不变；应用仍由 applySrc 把关「上一阶段结束后才可应用」。 */
      if (isPlayinNode(t, prev) && !(prev.teamIds && prev.teamIds.length)) {
        var estR = null;
        try { estR = previewSrc(t, prev, true); } catch (eR) { estR = null; }
        if (estR && estR.length) prevR = Object.assign({}, prev, { teamIds: estR, matches: [] });
      }
      var gRows = prevGroups(prevR);
      if (gRows && gRows.length > 1) {
        for (var pp = rf; pp <= rt; pp++) {
          for (var gg = 0; gg < gRows.length; gg++) {
            var one = gRows[gg][pp - 1];
            if (one) out.push(one.tid);
          }
        }
      } else {
        out = FT.placements(prevR).slice(rf - 1, rt);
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
    return entryMerge(t, st, out);
  }

  /* 可手动加入本阶段的候选队伍。
     大阶段子阶段（st.blockId 存在）：同时排除同块其他子阶段已包含的队伍——
     甲组已添加的队伍不能出现在乙组候选里（块分配前按各子阶段手动填的 teamIds 同样生效）。 */
  function candidates(t, st) {
    var inStage = {};
    st.teamIds.forEach(function (x) { inStage[x] = true; });
    if (st.blockId) {
      stagesOfBlock(t, st.blockId).forEach(function (sb) {
        if (sb.id === st.id) return;
        (sb.teamIds || []).forEach(function (x) { inStage[x] = true; });
      });
    }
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
    syncFacedHistory(t, st);
    if (st.status !== 'draft') return false;
    if (st.teamIds.length < 2) throw new Error('参赛队伍至少 2 支');
    if (st.kind === 'final') st.config.groups = 1; // 最终阶段不分组
    if (st.kind === 'revive') st.config.groups = 1; // 复活赛 / 外卡池单池（赛制由 st.type 决定）
    st.matches = [];
    if (st.swissPlan) st.swissPlan = null; // 重新开赛 → 下一轮预览计划一并清空（不主动创建字段）
    if (st.lab === 1) {
      // 实验室开放式自定义：单败/双败入口槽与循环加轮走独立生成器；
      // 三败/四败复用稳定引擎，仅按实验室入口重排种子序与直入败者组名单
      var lm = st.config && st.config.labMode;
      var labGraph = (lm === 'entries' && (st.type === 'double' || st.type === 'single')) ||
        (lm === 'rrExtra' && st.type === 'rr');
      if (labGraph) {
        st.groups = null;
        st.matches = FT.genLab(st);
        st.status = 'active';
        if (FT.stageDone(st)) st.status = 'done';
        return true;
      }
      if (lm === 'entries' && (st.type === 'triple' || st.type === 'quad')) prepareLabTriQuad(st);
    }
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
    } else if (st.type === 'swissko') {
      // 特殊瑞士轮：轮数 = 几胜 + 几败 - 1；分组（>1）时各组独立配对/晋级/淘汰，单组 = 单池旧口径
      var gcntK = UT.clamp(parseInt(st.config.groups, 10) || 1, 1, 16);
      gcntK = Math.min(gcntK, Math.max(1, Math.floor(st.teamIds.length / 2)));
      st.config.groups = gcntK;
      st.config.rounds = FT.swisskoRounds(st);
      if (gcntK > 1) {
        if (!st.groups || st.groups.length !== gcntK || !validGroups(st)) autoGroups(st, gcntK);
      } else st.groups = null;
      FT.genSwissKO(st);
    } else if (st.type === 'crossover') {
      /* 交叉淘汰赛：先生成阶段一（rr/swiss/swissko）；阶段二等阶段一全部结束后
         由 postSubmitScan → crossScan 自动生成（交叉签位见 FT.crossField） */
      var crC = st.config.cross || (st.config.cross = {});
      var tyC = crC.rrType === 'swiss' || crC.rrType === 'swissko' ? crC.rrType : 'rr';
      crC.rrType = tyC;
      var gC = UT.clamp(parseInt(crC.groups, 10) || 1, 1, 16);
      if (st.kind === 'final') gC = 1; // 最终阶段单池（swissko 分组放开：组内闭环，不再强制 1）
      crC.groups = gC;
      st.config.groups = gC; // 整阶段分组 = 阶段一分组（榜单 / 下游来源口径同源）
      st.cross = null;
      var KC = parseInt(crC.cutK, 10);
      if (!(KC >= 1)) KC = 2;
      if (tyC === 'rr') {
        if (!st.groups || st.groups.length !== gC || !validGroups(st)) autoGroups(st, gC);
      } else if (tyC === 'swiss') {
        if (!st.groups || st.groups.length !== gC || !validGroups(st)) autoGroups(st, gC);
      } else if (gC > 1) {
        // swissko 分组放开：与独立特殊瑞士轮同款（组内配对/几胜几败/轮空计胜全组内）
        if (!st.groups || st.groups.length !== gC || !validGroups(st)) autoGroups(st, gC);
      } else st.groups = null;
      // 出线规模校验：每组前 K 名出线，至少要凑出 2 支阶段二队伍
      var qualC = 0;
      (st.groups || [st.teamIds]).forEach(function (gq) { qualC += Math.min(KC, gq.length); });
      if (qualC < 2) {
        throw new Error('交叉淘汰赛出线队伍不足 2 支（每组前 ' + KC + ' 名），请调整分组数或出线名额');
      }
      if (tyC === 'swiss') {
        var rdsC = parseInt(st.config.rounds, 10) || 5;
        var sizesC = (st.groups && st.groups.length > 1)
          ? st.groups.map(function (gq2) { return gq2.length; }) : [st.teamIds.length];
        var capC = Math.max(1, Math.min.apply(null, sizesC) - 1);
        st.config.rounds = UT.clamp(rdsC, 1, capC);
      } else if (tyC === 'swissko') {
        st.config.rounds = FT.swisskoRounds(st);
      }
      var p1C = FT.crossP1(st); // matches = 阶段一子集（初始为空数组）
      if (tyC === 'rr') FT.genRR(p1C);
      else if (tyC === 'swiss') FT.genSwissRound(p1C);
      else FT.genSwissKO(p1C);
      st.matches = p1C.matches;
    } else if (st.type === 'ladder') {
      // 分级挑战赛：种子序即挑战链（链上无空位，不走轮空签位）；
      // 分组（>1）时每组独立跑完整阶梯（组内 n_g 队 → n_g-1 场挑战链 + 组内双败尾段），单组 = 单池旧口径
      var gcntL = UT.clamp(parseInt(st.config.groups, 10) || 1, 1, 16);
      gcntL = Math.min(gcntL, Math.max(1, Math.floor(st.teamIds.length / 2)));
      st.config.groups = gcntL;
      if (gcntL > 1) {
        if (!st.groups || st.groups.length !== gcntL || !validGroups(st)) autoGroups(st, gcntL);
        var allL = [];
        st.groups.forEach(function (gt, gi) {
          if (gt.length < 2) return;
          FT.genLadder(gt, st.config).matches.forEach(function (m) { m.group = gi; allL.push(m); });
        });
        st.matches = allL;
        FT.resolve(allL, null);
      } else {
        st.groups = null;
        st.matches = FT.genLadder(st.teamIds, st.config).matches;
      }
    } else if (st.type === 'king') {
      // 擂台赛：单池渐进生成（1号坐擂、2..N排队、败者回队尾；每场完赛后补下一场）
      st.groups = null;
      FT.genKing(st);
    } else if (st.type === 'bridge') {
      // 全员名次排定赛：主干（单败/双败）+ 按淘汰轮次分档名次桥，一次性生成全部排位场次
      st.groups = null;
      st.matches = FT.genBridge(st.teamIds, st.config).matches;
    } else if (st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad') {
      // 小组阶段可分组（5 种赛制都支持）：每组独立对阵图；最终阶段强制单组
      var gcntE = st.kind === 'final' ? 1
        : UT.clamp(parseInt(st.config.groups, 10) || 1, 1, 16);
      gcntE = Math.min(gcntE, Math.max(1, Math.floor(st.teamIds.length / 2)));
      st.config.groups = gcntE;
      var gcfg = Object.assign({}, st.config);
      if (st.type === 'triple' && st.lb2Order) gcfg.lb2Order = st.lb2Order.slice();
      var genFn = st.type === 'single' ? FT.genSingle
        : st.type === 'double' ? FT.genDouble : st.type === 'quad' ? FT.genQuad : FT.genTriple;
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
        FT.resolve(allM, null);
      } else {
        st.groups = null;
        var csl = seatCustomSlots(st); // 开赛前自定义对阵排位优先（含把轮空给任意队）
        if (csl) gcfg.slots = csl;
        else {
          var sl = buildSlots(t, st);
          if (sl) gcfg.slots = sl;
        }
        st.matches = genFn(st.teamIds, gcfg).matches;
      }
    } else {
      throw new Error('未知赛制：' + st.type);
    }
    /* 跨组精确排名（总名次1~4）：分组建好后一次性生成（exactCross 关 = 零场次 = 零影响）；
       席位是符号来源 {gr,r}，组完赛前保持 pending，组完赛后由 resolve 解析出队 */
    if (FT.crossWant(st).length) {
      var cxMs = FT.buildCrossMatches(st);
      for (var ciX = 0; ciX < cxMs.length; ciX++) st.matches.push(cxMs[ciX]);
      FT.resolve(st.matches, st);
    }
    /* 自动编织跨组附加赛（xpiOn，默认关）：组全部完赛后由 resolve 的 {gr,r} 席位自动填队 */
    if (st.config && st.config.xpiOn && st.groups && st.groups.length > 1) {
      var xpiMs = FT.buildXpi(st);
      for (var xi = 0; xi < xpiMs.length; xi++) st.matches.push(xpiMs[xi]);
      FT.resolve(st.matches, st);
    }
    if (st.kind === 'revive') st.groups = null; // 复活池永远单池，不沿用分组缓存
    st.status = 'active';
    if (FT.stageDone(st)) st.status = 'done';
    return true;
  }

  /* 三败/四败的实验室入口：胜者组入口队排在种子前列，其余队按「直入败者组」交给稳定引擎 */
  function prepareLabTriQuad(st) {
    var E = (st.config && st.config.labEntries) || {};
    var wbKeys = ['W1a', 'W1b', 'W2a', 'W2b', 'WF'], lbKeys = ['L1a', 'L1b'];
    var seen = {}, wb = [], lb = [];
    wbKeys.forEach(function (k) { if (E[k] && !seen[E[k]]) { seen[E[k]] = 1; wb.push(E[k]); } });
    lbKeys.forEach(function (k) { if (E[k] && !seen[E[k]]) { seen[E[k]] = 1; lb.push(E[k]); } });
    st.teamIds = wb.concat(lb);
    var w = FT.pow2(st.teamIds.length) / 2;
    if (lb.length && lb.length === st.teamIds.length - w) {
      st.config.startMode = 'lbStart';
      st.config.lbEntryTids = lb.slice();
    } else {
      delete st.config.startMode;
      delete st.config.lbEntryTids;
    }
  }

  /* 自定义对阵排位（st.seatOrder）：长度 = pow2(队数) 的签位数组（队伍 id 或 null 轮空），
     必须恰好包含本阶段全部队伍各一次；不合法/未设置返回 null（回退标准/轮空逻辑） */
  function seatCustomSlots(st) {
    if (!st || !Array.isArray(st.seatOrder) || !Array.isArray(st.teamIds)) return null;
    var n = st.teamIds.length, size = FT.pow2(n);
    if (!n || st.seatOrder.length !== size) return null;
    var seen = {}, cnt = 0;
    for (var i = 0; i < size; i++) {
      var x = st.seatOrder[i];
      if (x == null) continue;
      if (seen[x] || st.teamIds.indexOf(x) < 0) return null;
      seen[x] = 1; cnt++;
    }
    return cnt === n ? st.seatOrder.slice() : null;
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
    // 交叉淘汰赛按场次分段：阶段二（单/双败）同淘汰口径，阶段一（循环/瑞士）可平
    var noDrawC = st.type === 'crossover' && !FT.isP1Match(m) &&
      (st.config.cross && ['single', 'double', 'ladder', 'quad'].indexOf(st.config.cross.elimType) >= 0);
    // quad（四败）2026-12-15 补入：让分后平局（如让 1 原始 2:3 → 3:3）须在引擎层拒绝（与 UI 同口径）
    if (sa === sb && (st.type === 'single' || st.type === 'double' || st.type === 'ladder' || st.type === 'quad' || st.type === 'king' || noDrawC)) {
      throw new Error('淘汰赛必须分出胜负，不能填平局');
    }
    // 同分加赛（stage='tiebreak'）：按配置 BO 打满——大分制照现有 submit 规则，须以 ceil(BO/2) 胜结束
    if (m.stage === 'tiebreak') {
      var tbc = st.config && st.config.tiebreak;
      var boN = (tbc && typeof tbc === 'object' && !Array.isArray(tbc) && parseInt(tbc.bo, 10)) || 3;
      var needW = Math.ceil(boN / 2);
      if (sa === sb) throw new Error('同分加赛必须分出胜负（BO' + boN + '）');
      if (Math.max(sa, sb) !== needW) {
        throw new Error('同分加赛按 BO' + boN + '：需以 ' + needW + ' 胜结束（如 ' + needW + '-0 / ' +
          Math.max(0, needW - 1) + '-1）');
      }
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
    syncFacedHistory(t, st);
    var p1S = st.type === 'crossover' && FT.isP1Match(m) ? FT.crossP1(st) : null; // 交叉淘汰赛·阶段一
    if (p1S) syncFacedHistory(t, p1S);
    if ((st.type === 'rr' || st.type === 'swiss' || st.type === 'swissko' || p1S) && st.manualOrder) st.manualOrder = null;

    m.maps = null; // 直接填大分 → 清掉旧的每盘明细（明细走 submitMaps）
    m.sa = sa; m.sb = sb; m.status = 'done';
    var newWinner = FT.winnerOf(m);

    // 先处理下游影响，再统一解析（交叉淘汰赛按场次分段：阶段二走淘汰级联、阶段一走循环/瑞士重排）
    if (st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad' ||
      st.type === 'ladder' || (st.lab === 1 && st.type !== 'rr') || (st.type === 'crossover' && !p1S)) {
      if (!oldWinner || oldWinner !== newWinner) FT.cascadeReset(st.matches, m.id);
    } else if (st.type === 'swiss' || (p1S && p1S.type === 'swiss')) {
      reworkSwiss(st.type === 'crossover' ? p1S : st, m.round, m.group);
      if (p1S) FT.crossSyncP1(st, p1S);
    } else if (st.type === 'swissko' || (p1S && p1S.type === 'swissko')) {
      reworkSwissKO(st.type === 'crossover' ? p1S : st, m.round, m.group);
      if (p1S) FT.crossSyncP1(st, p1S);
    } else if (st.type === 'king') {
      reworkKing(st, m.round);
    }
    FT.resolve(st.matches, st);
    postSubmitScan(t, st);
    afterChange(st);
    applyRevive(t, st);
    return m;
  }

  /* 瑞士轮：修改某组较早轮次 → 该组之后重新配对（只影响该组，其后续结果会丢失） */
  function reworkSwiss(st, round, gi) {
    var inG = function (x) { return gi === undefined || x.group == gi; };
    var maxR = -1;
    st.matches.forEach(function (x) { if (inG(x) && x.round > maxR) maxR = x.round; });
    if (round >= maxR) { FT.resolve(st.matches, st); return; }
    var lost = st.matches.some(function (x) { return inG(x) && x.round > round && x.status === 'done'; });
    st.matches = st.matches.filter(function (x) { return !(inG(x) && x.round > round); });
    // 删除了后续轮次 = 时间线重写 → 该组的下一轮预览计划作废（不带入重排，避免残留错误配对）
    if (Array.isArray(st.swissPlan)) {
      st.swissPlan = st.swissPlan.filter(function (p) { return !(p && p.group == gi); });
      if (!st.swissPlan.length) st.swissPlan = null;
    }
    var need = parseInt(st.config.rounds, 10) || 5;
    // 只补紧邻的下一轮，后续轮次随完赛逐轮生成（V1.0.0.52）。
    // 旧版 while 一次性补满 → 同一 standings 连续生成多轮 → 第4/5轮对局完全重复的 bug。
    if (FT.groupNextRound(st, gi) < need) FT.genSwissRound(st, gi);
    return lost;
  }

  /* 特殊瑞士轮：修改较早轮次 → 删除其后所有轮次（其结果一并丢失），下一轮待本轮完赛后重新生成。
   * 分组时只重排该组（gi = 该场 group；单组 gi=null → 全局，与旧版一致） */
  function reworkSwissKO(st, round, gi) {
    var inG = function (x) { return gi == null || x.group == gi; };
    var lost = st.matches.some(function (x) { return inG(x) && x.round > round && x.status === 'done'; });
    st.matches = st.matches.filter(function (x) { return !(inG(x) && x.round > round); });
    if (FT.swisskoCanNext(st)) FT.genSwissKO(st);
    return lost;
  }

  /* 擂台赛：从指定场次前缀重放（渐进生成下一场，编辑早场自动作废后续） */
  function reworkKing(st, fromRound) {
    st.matches = st.matches.filter(function (x) { return x.status === 'done' && x.round <= fromRound; });
    FT.genKing(st);
    FT.resolve(st.matches, st);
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

  /* earlyExit / 同分加赛共用：本阶段晋级名额线（下一阶段来源 → topN/perGroup）。
   * 末节点、附加赛链路、all/manual/rankRange/topKPlusPlayin 等 → null（不扫描、不加赛，保守）。
   * quota（配额来源）：紧邻消费的条目就是本阶段的晋级名额 → 条目→cut 映射与
   * ui.downstreamQualZones（条目 topN/perGroupTopN → cut）同口径：
   *   先取 sid 指名本阶段的第一条 topN/perGroupTopN，没有再兜底第一条 topN/perGroupTopN；
   *   rankRange / perGroupRange（附加赛名次段）不当 cut。 */
  function advCut(t, st) {
    try {
      var nd = nextNodeOf(t, st);
      if (!nd) return null;
      var src;
      if (nd.type === 'block') src = nd.blk.src || {};
      else {
        var nx = nd.st;
        if (!nx || nx.kind === 'playin') return null; // 附加赛链路暂不支持
        src = nx.src || {};
      }
      if (src.mode === 'topN') {
        var n = parseInt(src.n, 10);
        return n >= 1 ? { mode: 'topN', n: n } : null;
      }
      if (src.mode === 'perGroup') {
        var k = parseInt(src.perGroup, 10);
        return k >= 1 ? { mode: 'perGroup', k: k } : null;
      }
      if (src.mode === 'quota' && Array.isArray(src.items)) {
        var cutQ = null;
        for (var qi = 0; qi < src.items.length; qi++) {
          var itQ = src.items[qi] || {};
          if (itQ.mode !== 'topN' && itQ.mode !== 'perGroupTopN') continue; // 名次段条目不当 cut
          var qn = parseInt(itQ.n, 10);
          if (!(qn >= 1)) continue;
          var cutOne = itQ.mode === 'perGroupTopN' ? { mode: 'perGroup', k: qn } : { mode: 'topN', n: qn };
          if (itQ.sid === st.id) return cutOne; // 指名本阶段的条目最准，优先
          if (!cutQ) cutQ = cutOne;            // 兜底第一条 topN/perGroupTopN
        }
        return cutQ;
      }
      return null;
    } catch (e) { return null; }
  }

  /* 提交/撤销后的增强扫描：earlyExit 自动跳过（formats.elimSkipScan）+ rr 同分加赛。
   * 必须在 afterChange（完成判定）之前调用：skipped 计入已完成、加赛场 pending 阻塞 done。 */
  function postSubmitScan(t, st) {
    if (!t || !st) return;
    if (st.type === 'crossover') { crossScan(t, st); return; } // 交叉淘汰赛：两阶段专属扫描
    if (st.config && st.config.earlyExit &&
      (st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad')) {
      FT.elimSkipScan(st, advCut(t, st));
    } else if (st.type === 'rr' && st.config && st.config.tiebreak &&
      typeof st.config.tiebreak === 'object' && !Array.isArray(st.config.tiebreak) &&
      st.config.tiebreak.on) {
      if (FT.rrTiebreakScan(st, advCut(t, st))) FT.resolve(st.matches, st);
    }
    // 单败每轮重排种子（reseed，agent-71 甲方案钩子）：第1轮全完会 stageDone 提前标 done，
    // 必须在 recomputeStatus 之前按当前结果补建下一轮；独立于 earlyExit 生效。
    if (st.type === 'single' && st.config &&
      (st.config.reseed === 1 || st.config.reseed === '1' || st.config.reseed === true)) FT.reseedRebuild(st);
  }

  /* ---------- 交叉淘汰赛：阶段一增强扫描 + 阶段二自动生成（postSubmitScan 挂钩） ----------
   * 幂等：阶段二已生成且签位未变 → 不动；克隆安全：只读写传入的 st，不依赖外部可变状态。 */
  function crossScan(t, st) {
    if (!st || st.type !== 'crossover') return;
    var cr = st.config.cross || {};
    // 1) 阶段一：单池循环赛同分加赛（阶段二未生成时才可能触发，与 rr 同口径）
    if (cr.rrType === 'rr' && !FT.crossHasP2(st)) {
      var p1 = FT.crossP1(st);
      if (FT.rrTiebreakScan(p1, { mode: 'topN', n: cutKOf(st) })) {
        FT.crossSyncP1(st, p1);
        FT.resolve(st.matches, st);
      }
    }
    var p1Done = FT.crossPhase1Done(st);
    // 2) 阶段一不再完成（撤销/改分）→ 撤掉尚未开赛的阶段二，避免错位；已有赛果则保留
    if (!p1Done && FT.crossHasP2(st)) {
      if (!FT.crossP2Started(st)) {
        st.matches = st.matches.filter(function (m) { return FT.isP1Match(m); });
        st.cross = null;
      }
      return;
    }
    // 3) 阶段二 earlyExit（已出线不继续进行）：名额 = 下一阶段 topN/perGroup（advCut 同口径）
    //    与单设同口径：类型白名单 single/double/triple/quad（单设 postSubmitScan 同款，ladder 不参与）
    if (FT.crossHasP2(st) && st.config.earlyExit) {
      var p2E = FT.crossP2(st);
      if (p2E.type === 'single' || p2E.type === 'double' || p2E.type === 'triple' || p2E.type === 'quad') {
        FT.elimSkipScan(p2E, advCut(t, st));
      }
    }
    /* 3.5) 阶段二单败「每轮重排种子」（cfg.reseed，agent-71 甲方案钩子同款）：
       wb 过滤天然隔离阶段一场次（stage=rr/swiss/tiebreak 不进 wb），与单设 reseedRebuild 同口径 */
    if (FT.crossHasP2(st)) FT.reseedRebuildCross(st);
    // 4) 阶段一全部完成 → 自动生成阶段二
    if (!p1Done || FT.crossHasP2(st)) return;
    genCrossPhase2(t, st);
  }

  function cutKOf(st) {
    var k = parseInt(st.config.cross && st.config.cross.cutK, 10);
    return k >= 1 ? k : 2;
  }

  /* 跨阶段已交手集合（不可枚举属性，不进 localStorage/导出 JSON；默认关闭=不注入） */
  function pairKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  function setFacedHistory(st, arr) {
    Object.defineProperty(st, '_facedHistory', { value: arr, writable: true, configurable: true, enumerable: false });
  }
  function syncFacedHistory(t, st) {
    if (!t || !st) return;
    if (!(st.config && st.config.avoidCrossRematch)) { setFacedHistory(st, null); return; }
    var set = {};
    (t.stages || []).forEach(function (s) {
      if (!s || !s.matches) return;
      if (s === st && st.type !== 'crossover') return; // 本阶段历史由各生成器自带；仅交叉淘汰需补阶段一
      s.matches.forEach(function (m) {
        if (m.status === 'done' && m.t1 && m.t2) set[pairKey(m.t1, m.t2)] = 1;
      });
    });
    setFacedHistory(st, Object.keys(set));
  }

  /* 生成阶段二：出线队 → 交叉序（FT.crossField）→ 既有淘汰生成器（种子分池/轮空/入场方式照旧） */
  function genCrossPhase2(t, st) {
    if (st.type !== 'crossover') return false;
    st.matches = st.matches.filter(function (m) { return FT.isP1Match(m); }); // 清掉旧阶段二
    st.cross = null;
    var field = FT.crossField(st);
    if (field.length < 2) throw new Error('交叉淘汰赛出线队伍不足 2 支，无法生成第二阶段');
    st.cross = { field: field };
    /* 跨阶段避免重逢（交叉淘汰赛重点）：保持交叉序精神，仅最小化交换签位以降低首轮重逢数 */
    if (st.config && st.config.avoidCrossRematch) {
      syncFacedHistory(t, st);
      var hist = st._facedHistory || [];
      if (hist.length) {
        var hset = {};
        hist.forEach(function (k) { hset[k] = 1; });
        var p2Orig = FT.crossP2(st);
        var gOrig = p2Orig.type === 'single' ? FT.genSingle : p2Orig.type === 'double' ? FT.genDouble
          : p2Orig.type === 'quad' ? FT.genQuad : p2Orig.type === 'ladder' ? FT.genLadder : FT.genTriple;
        var cfgOrig = Object.assign({}, p2Orig.config);
        var minFaced = function (ms) {
          var minR = Infinity;
          ms.forEach(function (m) { if (m.stage === 'wb' && m.round < minR) minR = m.round; });
          var bad = 0;
          ms.forEach(function (m) {
            if (m.stage === 'wb' && m.round === minR && m.s1.tid && m.s2.tid && hset[pairKey(m.s1.tid, m.s2.tid)]) bad++;
          });
          return bad;
        };
        var best = minFaced(gOrig(field, cfgOrig).matches), bestF = field, bestDist = 0;
        var maxI = Math.min(field.length, 32);
        for (var fi = 0; fi < maxI && best > 0; fi++) {
          for (var fj = fi + 1; fj < maxI && best > 0; fj++) {
            var cand = field.slice(); cand[fi] = field[fj]; cand[fj] = field[fi];
            var sc = minFaced(gOrig(cand, cfgOrig).matches), d = fj - fi;
            if (sc < best || (sc === best && (bestDist === 0 || d < bestDist))) { best = sc; bestF = cand; bestDist = d; }
          }
        }
        field = bestF;
        st.cross = { field: field };
      }
    }
    var p2 = FT.crossP2(st);
    var genFn = p2.type === 'single' ? FT.genSingle : p2.type === 'double' ? FT.genDouble
      : p2.type === 'quad' ? FT.genQuad : p2.type === 'ladder' ? FT.genLadder : FT.genTriple;
    var cfg = Object.assign({}, p2.config);
    if (p2.type === 'triple' && p2.lb2Order) cfg.lb2Order = p2.lb2Order.slice(); // 二败组入组顺序（与单设三败 start 同口径）
    /* 分级挑战赛：挑战链上无空位、忽略轮空签位（与 ladder 开赛分支同口径）→ 不走 buildSlots */
    var sl = p2.type === 'ladder' ? null : buildSlots(t, p2); // 轮空（第 N 名起）/ 手动轮空按阶段二签位序
    if (sl) cfg.slots = sl;
    var r = genFn(field, cfg);
    st.matches = st.matches.concat(r.matches);
    FT.resolve(st.matches, st);
    return true;
  }

  /* 「重新生成阶段二」：仅阶段一已结束且阶段二未开赛时可用（防错改） */
  function crossRegen2(t, st) {
    if (st.type !== 'crossover') throw new Error('仅交叉淘汰赛有第二阶段');
    if (!FT.crossPhase1Done(st)) throw new Error('第一阶段尚未结束，无法生成第二阶段');
    if (FT.crossP2Started(st)) throw new Error('第二阶段已有赛果，无法重新生成');
    return genCrossPhase2(t, st);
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
    if (st.type === 'swissko') {
      // 特殊瑞士轮：末轮全部结束且还有未达标队伍 → 补下一轮（每次只补一轮）
      if (FT.swisskoCanNext(st)) FT.genSwissKO(st);
    }
    if (st.type === 'king') {
      // 擂台赛：渐进补下一场（What-if 模拟 / 蒙特卡洛克隆推进同路）
      FT.genKing(st);
    }
    if (st.type === 'crossover') {
      /* 阶段一推进（crossP1 为只读克隆，改完写回；克隆体/模拟调用同样安全，不依赖 t） */
      var p1C = FT.crossP1(st);
      if (st._facedHistory) setFacedHistory(p1C, st._facedHistory); // 非枚举属性浅克隆不带，显式继承
      if (p1C.type === 'swiss') {
        healSwiss(p1C); // 先清掉重复轮次（V1.0.0.52 同款）
        var needC = parseInt(st.config.rounds, 10) || 5;
        var multiC = p1C.groups && p1C.groups.length > 1;
        var gisC = multiC ? p1C.groups.map(function (_, i) { return i; }) : [null];
        for (var ic = 0; ic < gisC.length; ic++) {
          var giC = gisC[ic];
          var idxC = FT.groupNextRound(p1C, giC);
          if (idxC < needC && allOfGroupRoundDone(p1C, giC, idxC - 1)) FT.genSwissRound(p1C, giC);
        }
        FT.crossSyncP1(st, p1C);
      } else if (p1C.type === 'swissko') {
        if (FT.swisskoCanNext(p1C)) FT.genSwissKO(p1C);
        FT.crossSyncP1(st, p1C);
      }
    }
    // 阶段二未生成前不算完成（阶段一打完由 postSubmitScan 生成阶段二后再判定）
    var crossWait = st.type === 'crossover' && !FT.crossHasP2(st);
    if (st.status === 'active' && FT.stageDone(st) && !crossWait) st.status = 'done';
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
    if (sa === sb && (st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad' ||
      st.type === 'ladder' || st.type === 'king' || (st.type === 'crossover' && !FT.isP1Match(m)))) {
      throw new Error('淘汰赛按盘分算出的大分需分出胜负');
    }
    var m = submit(t, st, mid, sa, sb); // 内部会清空 maps
    m.maps = clean;
    if (st.type === 'king') { // 累计盘分夺冠条件依赖每盘明细 → 回放重生成
      reworkKing(st, m.round);
      afterChange(st);
    }
    return m;
  }

  /* 撤销结果 */
  function clearResult(t, st, mid) {
    syncFacedHistory(t, st);
    var m = FT.findMatch(st, mid);
    if (!m) throw new Error('找不到该场比赛');
    var p1C2 = st.type === 'crossover' && FT.isP1Match(m) ? FT.crossP1(st) : null;
    if ((st.type === 'rr' || st.type === 'swiss' || st.type === 'swissko' || p1C2) && st.manualOrder) st.manualOrder = null;
    if (st.type === 'rr' || st.type === 'swiss' || st.type === 'swissko' || p1C2) {
      m.sa = null; m.sb = null; m.status = 'pending';
      FT.resolve(st.matches, st);
      // 瑞士轮撤销后需重排该组后续轮；特殊瑞士轮撤销 → 删除其后轮次，待本轮完赛重新生成
      var isSwC = st.type === 'crossover' ? p1C2.type === 'swiss' : st.type === 'swiss';
      var isSkoC = st.type === 'crossover' ? p1C2.type === 'swissko' : st.type === 'swissko';
      if (isSwC) reworkSwiss(st.type === 'crossover' ? p1C2 : st, m.round, m.group);
      else if (isSkoC) reworkSwissKO(st.type === 'crossover' ? p1C2 : st, m.round, m.group);
      if (p1C2) FT.crossSyncP1(st, p1C2);
    } else if (st.type === 'king') {
      m.sa = null; m.sb = null; m.status = 'pending'; m.t1 = null; m.t2 = null;
      st.matches = st.matches.filter(function (x) { return x.status === 'done' && x.round < m.round; });
      FT.genKing(st);
      FT.resolve(st.matches, st);
    } else {
      m.sa = null; m.sb = null; m.status = 'pending'; m.t1 = null; m.t2 = null;
      FT.cascadeReset(st.matches, m.id);
      FT.resolve(st.matches, st);
    }
    postSubmitScan(t, st);
    afterChange(st);
    return m;
  }

  /* 重置赛程（保留配置与队伍，回到 draft） */
  function reset(t, st) {
    st.matches = [];
    if (st.swissPlan) st.swissPlan = null; // 赛程重置 → 预览计划随之丢弃（不主动创建字段）
    st.status = 'draft';
    st.groups = st.type === 'rr' ? st.groups : null;
    if (st.type === 'crossover') st.cross = null; // 阶段二签位随赛程一并作废
  }

  /* 删除阶段并拆除对它的 id 引用（比分/奖金/手动标记随阶段对象一并消失）。
     单阶段与大阶段子阶段共用；旧赛事（无 blocks/entry/quota）引用检查全部空转，行为与旧版一致。 */
  function removeStageData(t, st) {
    if (!st) return false;
    var had = t.stages.some(function (x) { return x.id === st.id; });
    t.stages = t.stages.filter(function (x) { return x.id !== st.id; });
    if (Array.isArray(t.blocks)) {
      t.blocks.forEach(function (b) {
        if (Array.isArray(b.stageIds)) b.stageIds = b.stageIds.filter(function (x) { return x !== st.id; });
        if (b.src && Array.isArray(b.src.fromStageIds)) {
          b.src.fromStageIds = b.src.fromStageIds.filter(function (x) { return x !== st.id; });
        }
      });
    }
    t.stages.forEach(function (s) { // 下游 quota 条目
      if (s.src && s.src.mode === 'quota' && Array.isArray(s.src.items)) {
        s.src.items = s.src.items.filter(function (it) { return it && it.sid !== st.id; });
      }
    });
    (t.teams || []).forEach(function (tm) { // 队伍出场阶段
      if (tm && tm.entry === st.id) delete tm.entry;
    });
    return had;
  }

  function remove(t, st) { removeStageData(t, st); }

  /* 删除大阶段：块与其子阶段一并移除（引用清理同单阶段口径） */
  function removeBlock(t, blkId) {
    var blk = typeof blkId === 'string' ? getBlock(t, blkId) : blkId;
    if (!blk) return false;
    stagesOfBlock(t, blk.id).slice().forEach(function (s) { removeStageData(t, s); });
    if (Array.isArray(t.blocks)) t.blocks = t.blocks.filter(function (b) { return b.id !== blk.id; });
    return true;
  }

  /* ---------- 进行中阶段的局内设置变更 ---------- */

  function recomputeStatus(st) {
    if (FT.stageDone(st) && !(st.type === 'crossover' && !FT.crossHasP2(st))) st.status = 'done';
    else if (st.status !== 'draft') st.status = 'active';
  }

  /* 精确排名开关（第5~15名战）：只重建名次战，主赛程与比分不动（分组时逐组重建） */
  function setExact(t, st, key, on) {
    if (st.type !== 'single' && st.type !== 'double' && st.type !== 'triple' &&
      st.type !== 'quad' && st.type !== 'ladder') return false;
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
      FT.resolve(st.matches, st);
    }
    /* 跨组精确排名场（1~4名）随 EXACT_STAGES 一并剥离重建：开赛后改 1~4 勾选仍可用
       （与组内名次战同口径——已有比分的重建场次比分清空，主赛程不动） */
    if (FT.crossWant(st).length) {
      var cxMs2 = FT.buildCrossMatches(st);
      for (var ciE = 0; ciE < cxMs2.length; ciE++) st.matches.push(cxMs2[ciE]);
      FT.resolve(st.matches, st);
    }
    recomputeStatus(st);
    return true;
  }

  /* 结构性设置（轮空等）变更 → 整个阶段重建，比分清空 */
  function regenerate(t, st) {
    if (st.type !== 'single' && st.type !== 'double' && st.type !== 'triple' && st.type !== 'quad' &&
      st.type !== 'ladder') return false;
    st.status = 'draft';
    st.matches = [];
    start(t, st);
    st.manualOrder = null;
    return true;
  }

  /* 三败：按新入组顺序重建二败组及之后（胜者组/一败组比分保留）
     交叉淘汰赛（阶段二=三败）同款：作用于 crossP2 视角，阶段一场次原样保留（同序写回） */
  function rebuildLb2(t, st) {
    var isC2L = st.type === 'crossover' && ((st.config.cross || {}).elimType) === 'triple';
    if (st.type !== 'triple' && !isC2L) throw new Error('仅三败淘汰有二败组');
    var src = isC2L ? FT.crossP2(st) : st;
    var si = FT.elimStartInfo(src.teamIds, st.config);
    var lay = FT.lb1Layout(si.size, si.lb.length);
    if (st.lb2Order && (st.lb2Order.length !== lay.total ||
      st.lb2Order.some(function (v, i) { return v < 0 || v >= lay.total || st.lb2Order.indexOf(v) !== i; }))) {
      throw new Error('二败组入组顺序不合法');
    }
    FT.rebuildTripleTail(src, Object.assign({}, st.config, { lb2Order: st.lb2Order || null }));
    if (isC2L) st.matches = st.matches.filter(FT.isP1Match).concat(src.matches); // 阶段一在前、阶段二在后（crossSyncP1 同序）
    recomputeStatus(st);
    return true;
  }

  /* 单败：开关三四名决赛 */
  function setThirdPlace(t, st, on) {
    if (st.type !== 'single' && st.type !== 'crossover') return false;
    if (st.type === 'crossover' && ((st.config.cross || {}).elimType) !== 'single') return false; // 季军战仅单败阶段二（与单设同口径）
    on = !!on;
    st.config.thirdPlace = on;
    var has = st.matches.some(function (m) { return m.stage === '3rd'; });
    var grouped = st.type !== 'crossover' && st.groups && st.groups.length > 1; // 交叉淘汰赛阶段二单池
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
      if (added) FT.resolve(st.matches, st);
    } else if (!on && has) {
      st.matches = st.matches.filter(function (m) { return m.stage !== '3rd'; });
    }
    recomputeStatus(st);
    return true;
  }

  /* 双败：开关总决赛重赛（gf1 与既有比分保留） */
  function setGrandReset(t, st, on) {
    if (st.type !== 'double' && st.type !== 'crossover') return false;
    if (st.type === 'crossover' && ((st.config.cross || {}).elimType) !== 'double') return false; // 总决赛重赛仅双败阶段二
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
      FT.resolve(st.matches, st);
    } else if (!on && gf2) {
      st.matches = st.matches.filter(function (m) { return m.stage !== 'gf2'; });
    }
    recomputeStatus(st);
    return true;
  }

  /* 三败：总决赛系列赛 ⇄ 单场（gf1 与既有比分保留） */
  function setGfMode(t, st, mode) {
    if (st.type !== 'triple' && st.type !== 'crossover') return false;
    if (st.type === 'crossover' && ((st.config.cross || {}).elimType) !== 'triple') return false; // 总决赛模式仅三败阶段二
    mode = mode === 'single' ? 'single' : 'series';
    st.config.gfMode = mode;
    var gf1 = null;
    st.matches.forEach(function (m) { if (m.stage === 'gf' && m.round === 0) gf1 = m; });
    if (!gf1) { recomputeStatus(st); return true; }
    if (mode === 'single') {
      st.matches = st.matches.filter(function (m) { return m.stage !== 'gf' || m.round === 0; });
      gf1.series = null;
      gf1.quadLife = 0;
    } else {
      gf1.series = 'gf';
      gf1.quadLife = 1; // 定长两场（用户定稿2026-12-16）：擂主 1 胜 / 挑战者 2 胜，取代旧「最多4场」
      var hasExtra = st.matches.some(function (m) { return m.stage === 'gf' && m.round > 0; });
      if (!hasExtra) {
        var axG = FT.gfAxes(st.config);
        var gm = FT.mkMatch({
          round: 1, stage: 'gf', series: 'gf',
          s1: FT.side(null, gf1.id, 'a'), s2: FT.side(null, gf1.id, 'b'),
          cond: { series: 'gf', prev: gf1.id }
        });
        if (axG.h >= 1 && axG.hs) gm.handicap = axG.h; // 加赛场也让分（缺省开）：s1 = a = 擂主
        st.matches.push(gm);
      }
    }
    FT.resolve(st.matches, st);
    recomputeStatus(st);
    return true;
  }

  /* 下一阶段（若存在且为 draft）——节点感知（遗留3，§9）：
     串联块（playin）非末子 → 下一子阶段；普通块子阶段 → 块后节点（块则取其首个子阶段）；
     旧单阶段链与原扁平下标行为一致。 */
  function nextDraft(t, st) {
    var nd = nextNodeOf(t, st);
    if (!nd) return null;
    var nx = nd.type === 'stage' ? nd.st : ((nd.stages && nd.stages[0]) || null);
    return nx && nx.status === 'draft' ? nx : null;
  }

  /* ================= 赛程模拟（What-if 单次推演 / 蒙特卡洛概率） =================
   * 硬约束：绝不写库、绝不改动真实阶段任何字段（test/sim.test.js 深比较断言零变化）。
   *  - proto = JSON 深克隆真实阶段，与真实对象完全隔离；
   *  - 每次推演 simFresh 浅拷贝（阶段字段 + 逐场次浅拷贝）→ 纯内存推进，不走 DOM；
   *  - 推进复用官方 Stage.submit：其内部只改传入的 st（validateScore/级联/resolve/afterChange
   *    均无 save/render/t 副作用，t 参数实际未使用）→ 传 null，杜绝触碰任何真实对象；
   *  - 随机源 Math.random（用户可见随机性；测试按不变量断言）。 */

  /* 每次迭代的可变副本：阶段字段浅拷贝 + 场次逐个浅拷贝（s1/s2/cond 只读，共享安全） */
  function simFresh(proto) {
    var sim = Object.assign({}, proto);
    sim.matches = proto.matches.map(function (m) { return Object.assign({}, m); });
    return sim;
  }

  /* FT/BO → 单场所需胜局数：FT3→3、BO3→2、BO5→3；无法解析按 BO3 → 2 */
  function simTargetWins(st) {
    var v = st && st.bo;
    var s = typeof v === 'number' ? 'BO' + v : String(v == null ? '' : v);
    var mm = /^\s*(BO|FT)\s*(\d{1,2})\s*$/i.exec(s);
    var n = mm ? parseInt(mm[2], 10) : 2;
    if (!(n >= 1)) n = 2;
    if (n > 12) n = 12;
    if (mm && mm[1].toUpperCase() === 'FT') return n;
    return Math.max(1, Math.ceil(n / 2));
  }

  /* 随机大分：淘汰赛必分胜负（胜方满局、负方 0~tgt-1 → FT3 即 3:0~3:2）；
     循环/瑞士允许平局（约 20% 同分，1:1 类）；三败系列赛小场按 1:0/0:1 */
  function simRandScore(st, m) {
    var tgt = m.series ? 1 : simTargetWins(st);
    var elim = st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad' ||
      (st.type === 'king' && FT.kingLBOn(st.config));
    if (!elim && tgt > 1 && Math.random() < 0.2) {
      var d = 1 + Math.floor(Math.random() * (tgt - 1));
      return [d, d];
    }
    var lo = Math.floor(Math.random() * tgt); // 0..tgt-1
    return Math.random() < 0.5 ? [tgt, lo] : [lo, tgt];
  }

  /* 把克隆阶段所有可打（ready）场次随机打完。返回 {played, complete}
   * 波次推进（性能：n=10000 控制在几百 ms）——每波给当前全部 ready 场次定分（新增结果，
   * 不改已有结果 → 无需 cascadeReset；ready 场次之间无依赖，同波定分与逐场 submit 等价），
   * 再走一次官方 FT.resolve + afterChange（即 Stage.submit 的核心推进逻辑，仅作用于克隆）。 */
  function simFill(sim) {
    var played = 0, guard = 0;
    var limit = sim.matches.length * 8 + 400;
    while (guard++ < limit) {
      var wave = 0;
      for (var i = 0; i < sim.matches.length; i++) {
        var m = sim.matches[i];
        if (m.status !== 'ready') continue;
        var p = simRandScore(sim, m);
        m.sa = p[0]; m.sb = p[1]; m.maps = null; m.status = 'done';
        wave++; played++;
      }
      if (!wave) break;
      if ((sim.type === 'rr' || sim.type === 'swiss') && sim.manualOrder) sim.manualOrder = null;
      FT.resolve(sim.matches, null);
      afterChange(sim);
    }
    return { played: played, complete: FT.stageDone(sim) };
  }

  /* 名次位集合 → 文案：前2名 / 第2~5名 / 第1、3、5名 */
  function simPosLabel(ps) {
    if (!ps.length) return '';
    var contiguous = ps[ps.length - 1] - ps[0] + 1 === ps.length;
    if (contiguous && ps[0] === 1) return '前' + ps[ps.length - 1] + '名';
    if (contiguous) return '第' + ps[0] + '~' + ps[ps.length - 1] + '名';
    return '第' + ps.join('、') + '名';
  }

  /* 阶段口径「进入下一阶段名额」规则（只读真实 t/st 的下游来源，与晋级线 qualInfo 同源思路）：
   *  - 无下游节点 / 下游不消费本阶段 → {kind:'champ'}（夺冠即门票）；
   *  - 下游多段（直通 topN + 附加赛名次区间）取并集 → 每次模拟晋级队数恒定，
   *    蒙特卡洛「概率和 ≈ 名额×100%」不变量成立；
   *  - 整体名次段(ov)与组内名次段(gp)混合时名额数随剧本变化 → slots=null（由 MC 经验值给出）。 */
  function simQualRule(t, st) {
    var grouped = st.kind !== 'final' && (parseInt(st.config && st.config.groups, 10) || 1) > 1 &&
      !!(st.groups && st.groups.length > 1);
    var ov = {}, gp = {}, any = false, all = false;
    function addRange(scope, from, to) {
      from = Math.max(1, parseInt(from, 10) || 1);
      to = Math.max(from, parseInt(to, 10) || from);
      var bag = scope === 'g' ? gp : ov;
      for (var r = from; r <= to; r++) bag[r] = 1;
      any = true;
    }
    function addSrc(src) {
      if (!src) return;
      var mode = src.mode;
      if (mode === 'all') { all = true; any = true; return; }
      if (mode === 'topN') { addRange('o', 1, src.n); return; }
      if (mode === 'perGroup') { addRange('g', 1, src.perGroup); return; }
      if (mode === 'rankRange') { addRange(grouped ? 'g' : 'o', src.from, src.to); return; }
      if (mode === 'topKPlusPlayin') { addRange(grouped ? 'g' : 'o', 1, src.perGroup); return; }
      if (mode === 'quota' && Array.isArray(src.items)) {
        for (var i = 0; i < src.items.length; i++) {
          var it = src.items[i] || {};
          if (it.sid !== st.id) continue; // quota 条目须指名本阶段（同 qualInfo 口径）
          if (it.mode === 'topN') addRange('o', 1, it.n);
          else if (it.mode === 'perGroupTopN') addRange('g', 1, it.n);
          else if (it.mode === 'rankRange') addRange('o', it.from, it.to);
          else if (it.mode === 'perGroupRange') addRange('g', it.from, it.to);
        }
      }
      // eliminated / manual / 未知模式 → 不产生晋级段
    }
    var nd = null;
    try { nd = nextNodeOf(t, st); } catch (e) { nd = null; }
    if (nd) {
      if (nd.type === 'block') addSrc(nd.blk.src || {});
      else {
        var next = nd.st;
        addSrc(next.src || {});
        if (next.kind === 'playin') {
          // 附加赛之后的消费方：直通段（topKPlusPlayin 前K名）或指名本阶段的 quota 条目
          try {
            var nd2 = nextNodeOf(t, next);
            if (nd2) addSrc(nd2.type === 'block' ? (nd2.blk.src || {}) : (nd2.st.src || {}));
          } catch (e) { /* 无更下游 → 只算附加赛区段 */ }
        }
      }
    }
    if (!nd || !any) return { kind: 'champ', slots: 1, label: '夺冠' };
    if (all) return { kind: 'all', slots: (st.teamIds || []).length, label: '全员晋级' };
    var ovs = Object.keys(ov).map(Number).sort(function (a, b) { return a - b; });
    var gps = Object.keys(gp).map(Number).sort(function (a, b) { return a - b; });
    var slots = null;
    if (ovs.length && !gps.length) slots = ovs.length;
    else if (gps.length && !ovs.length) {
      var sizes = (st.groups || []).map(function (g) { return g.length; });
      if (sizes.length) {
        slots = 0;
        gps.forEach(function (r) { sizes.forEach(function (sz) { if (r <= sz) slots++; }); });
      } else slots = gps.length;
    }
    var label = [];
    if (ovs.length) label.push(simPosLabel(ovs));
    if (gps.length) label.push('每组' + simPosLabel(gps));
    return { kind: 'seg', ov: ovs, gp: gps, slots: slots, label: label.join(' + ') + '晋级' };
  }

  /* 一次模拟里按规则算晋级队伍集合（读克隆阶段的终局名次；pl 可传入复用的总名次） */
  function simQualSet(sim, rule, pl) {
    if (rule.kind === 'champ') {
      pl = pl || FT.placements(sim);
      return pl.length ? [pl[0]] : [];
    }
    if (rule.kind === 'all') return (sim.teamIds || []).slice();
    var out = {};
    if (rule.ov && rule.ov.length) {
      pl = pl || FT.placements(sim);
      rule.ov.forEach(function (r) { if (pl[r - 1]) out[pl[r - 1]] = 1; });
    }
    if (rule.gp && rule.gp.length) {
      var rows = FT.groupRows(sim) || [];
      rows.forEach(function (gr) {
        rule.gp.forEach(function (r) { var x = gr && gr[r - 1]; if (x && x.tid) out[x.tid] = 1; });
      });
    }
    return Object.keys(out);
  }

  /* 功能①：一键模拟打完剩余赛程（单次推演）。
   * 基于当前真实进度的克隆：已完赛场次保留，其余随机打完 → 返回克隆终局与晋级形势。 */
  function simulateStage(t, st) {
    var proto = JSON.parse(JSON.stringify(st));
    var sim = simFresh(proto);
    var r = simFill(sim);
    var rule;
    try { rule = simQualRule(t, st); } catch (e) { rule = { kind: 'champ', slots: 1, label: '夺冠' }; }
    var pl = null;
    try { pl = FT.placements(sim); } catch (e) { pl = null; }
    var qual = simQualSet(sim, rule, pl);
    var champ = pl && pl.length ? pl[0] : null;
    return { st: sim, rule: rule, qual: qual, champ: champ, played: r.played, complete: r.complete };
  }

  /* 功能②：蒙特卡洛——同一内核跑 n 次，统计每队晋级/夺冠概率（阶段口径）。
   * 纯内存（克隆推进，不走 DOM），n 默认 1000、上限 10000。 */
  function monteCarlo(t, st, n) {
    n = parseInt(n, 10);
    if (!(n >= 1)) n = 1000;
    if (n > 10000) n = 10000;
    var proto = JSON.parse(JSON.stringify(st));
    var rule;
    try { rule = simQualRule(t, st); } catch (e) { rule = { kind: 'champ', slots: 1, label: '夺冠' }; }
    var teams = (st.teamIds || []).slice();
    var giOf = {};
    if (st.groups) st.groups.forEach(function (g, gi) { g.forEach(function (tid) { giOf[tid] = gi; }); });
    var acc = {};
    teams.forEach(function (tid) { acc[tid] = { q: 0, c: 0 }; });
    var qsum = 0;
    for (var i = 0; i < n; i++) {
      var sim = simFresh(proto);
      simFill(sim);
      var pl = FT.placements(sim); // 总名次一次算：晋级段与夺冠共用
      var qs = simQualSet(sim, rule, pl);
      for (var j = 0; j < qs.length; j++) {
        var a = acc[qs[j]];
        if (a) { a.q++; qsum++; }
      }
      if (pl[0] && acc[pl[0]]) acc[pl[0]].c++;
    }
    var slots = rule.slots;
    if (slots == null) slots = n ? Math.round(qsum / n) : 0; // 混合口径 → 经验名额
    var seedIdx = {};
    teams.forEach(function (x, i) { if (seedIdx[x] == null) seedIdx[x] = i; });
    var rows = teams.map(function (tid) {
      var a = acc[tid] || { q: 0, c: 0 };
      return { tid: tid, q: a.q * 100 / n, c: a.c * 100 / n, gi: giOf[tid] != null ? giOf[tid] : null };
    });
    rows.sort(function (a, b) {
      return b.q - a.q || b.c - a.c || (seedIdx[a.tid] - seedIdx[b.tid]);
    });
    return { n: n, rule: rule, slots: slots, rows: rows, grouped: !!(st.groups && st.groups.length > 1) };
  }

  /* ---------- 提前锁定·最坏情况归属（剩余赛程全枚举 + 完整同分链） ----------
     worstLocks(st, rows, through) → {tid:{worst,best,worstRank,bestRank}}（与 FT.computeLocks 同形状）；
     不适用 → 返回 null，调用方回退 FT.computeLocks（积分区间近似 → 旧回退口径逐字节不变）。
     枚举：组内（或单池）全部未来场次 × BO 边界比分（胜方 BO:x，x=0..BO-1；平局 d:d），
     每个组合用 FT.rrRows 重算最终名次（base → 同分链 md/rd/h2h → 种子兜底），
     跨组合取最坏/最好名次包络 —— 对抗性推演（自己全败含比分、他人结果任意、同分对自己最不利）
     全部由枚举覆盖，直接对话/盘分/种子兜底天然精确。
     启用条件：type=rr、rows 恰为某组（或单池全员）、未来场次双方已定、
     每队剩余场次与 remainingOf 同口径、组合数 ≤ LOCK_ENUM_MAX、组合数 ≤ LOCK_ENUM_MAX（cumulative 同样纳入枚举）；
     任一不满足 → null 回退（宁可晚锁，绝不假锁）；type=swiss → swissLocks 分析界、type=swissko → swisskoLocks 冻结收口分析界（阈值即冻结、追赶者胜/负场上界收口到 needW/needL）、其它赛制 → null 回退。 */
  var LOCK_ENUM_MAX = 8192;
  var lkEnumCache = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;

  function lockBoOf(st) {
    if (typeof st.bo === 'number' && st.bo >= 1) return Math.min(12, st.bo);
    var m = /(?:BO|FT)\s*(\d{1,2})/i.exec(String(st.bo == null ? '' : st.bo));
    if (m) return Math.min(12, parseInt(m[1], 10));
    var bo = 3; // 无 BO 配置 → 按已赛场次最大比分推断（至少 3），避免低估边界
    (st.matches || []).forEach(function (x) {
      if (x.status === 'done') bo = Math.max(bo, x.sa || 0, x.sb || 0);
    });
    return Math.min(12, bo);
  }

  /* ---------- 瑞士轮·最坏/最好名次分析界（不枚举配对，O(队数×链长)） ----------
     swissLocks(st, rows, through) → {tid:{worst,best,worstRank,bestRank}}（与 worstLocks 同形状）。
     逐键判定「队 Y 能否严格压过队 X」（字典序：基础值 → chainOf 真实同分链 → 种子顺位）：
       · 基础值：胜场 [w, w+剩余轮]；积分 [pts, pts+剩余轮×单轮最大得分]；
       · 同分键 md/rd/mw/rw/pts/wins/winrate 按剩余轮给「最不利/最有利」区间（剩余轮×BO 盘分界）；
         opp（对手分）= 已赛对手最终积分的区间和；h2h 子组成员未知且可能补赛 → 不可证
         （未赛/可能补赛一律取「可能败界」→ 保守计入可能压过）；
         manual 双方未排 → 引擎同值组跳过、一排一未排 → 有排定者在前；未知规则键 → 引擎跳过；
       · 每键要求「X 最不利 ≥ Y 最有利」，首处严格即定序；全链并列 → 种子小者在前。
     worstRank = 1 + min(可能压过队数, 整体守恒上界)；bestRank = 1 + 必然压过队数（对称区间）。
     守恒上界：终局总胜场 = 场数、总积分 ≤ Σ 单场上界（+ 奇数队轮空上界）
       → 能拿到 ≥B（X 的最坏基础值）的队数 ≤ floor(上界/B)，与逐队数取小。
     方向保证：worstRank ≥ 真实最坏名次（宁可晚锁）、bestRank ≤ 真实最好名次（不假锁）；
     复杂度 O(队数×(链长+对手数))，结果进 lkEnumCache（同 WeakMap、同回退口径）。
     启用条件：type=swiss、rows 恰为某组（或单池全员）；不适用 → null 回退 FT.computeLocks。
     不含 swissko：remainingOf 对其无「剩余轮次」口径（未生成轮次会被算成 0 → 有假锁风险）。 */
  function swissLocks(st, rows, through) {
    if (!st || st.type !== 'swiss' || !rows || rows.length < 2 || rows[0].tid == null) return null;
    var ids = {}, i;
    for (i = 0; i < rows.length; i++) ids[rows[i].tid] = 1;
    var gTids = null;
    if (st.groups && st.groups.length > 1) {
      for (i = 0; i < st.groups.length; i++) {
        var g = st.groups[i];
        if (g.length === rows.length && g.every(function (x) { return ids[x]; })) { gTids = g; break; }
      }
      if (!gTids) return null;
    } else {
      if (rows.length !== (st.teamIds || []).length) return null;
      gTids = st.teamIds;
    }
    var cfg = st.config || {};
    function num(v, d) { return v != null && v !== '' && !isNaN(Number(v)) ? Number(v) : d; }
    var rounds = num(cfg.rounds, 5);
    if (!(rounds >= 1)) return null;
    var isWins = FT.rankByOf(st) === 'wins';
    var chain = FT.chainOf(st);
    var oppMode = FT.oppModeOf(st);
    var winPts = num(cfg.winPts, 1), drawPts = FT.drawPtsOf(st);
    var byePts = num(cfg.byePts, winPts);
    var mp = FT.mapPtsOf(st);
    var cumulative = cfg.mapPtsMode === 'cumulative';
    var bo = lockBoOf(st);
    var n = rows.length;
    var rowOf = {};
    rows.forEach(function (r) { rowOf[r.tid] = r; });
    var remOf = {};
    rows.forEach(function (r) { remOf[r.tid] = Math.max(0, FT.remainingOf(st, r.tid, rows, through) || 0); });
    var winAdd = winPts + (cumulative ? 0 : mp.win), drawAdd = drawPts + (cumulative ? 0 : mp.draw);
    var gainMax = cumulative
      ? Math.max(winPts, drawPts, byePts) + bo * Math.max(mp.win, mp.draw)
      : Math.max(winAdd, drawAdd, byePts);
    var key = 'swiss:' + oppMode + ':' + chain.join(',') + ':' + through + '|' + gTids.join(',') + '|' + rows.map(function (r) {
      return r.tid + ':' + (isWins ? r.w : r.pts) + ':' + r.played + ':' + r.seed;
    }).join(',');
    if (lkEnumCache) { var hit = lkEnumCache.get(st); if (hit && hit.key === key) return hit.val; }
    var UNCERT = 0, NULLV = 1, SKIP = 2; // 区间返回标记：不可证 / 手动未排(null) / 引擎跳过
    function baseR(r) {
      var rem = remOf[r.tid];
      if (isWins) return [r.w || 0, (r.w || 0) + rem];
      return [r.pts || 0, (r.pts || 0) + rem * gainMax];
    }
    function keyR(r, k) {
      var rem = remOf[r.tid], v;
      if (k === 'pts') return [r.pts || 0, (r.pts || 0) + rem * gainMax];
      if (k === 'wins') return [r.w || 0, (r.w || 0) + rem];
      if (k === 'md') { if (r.mw == null || r.ml == null) return UNCERT; v = r.mw - r.ml; return [v - rem * bo, v + rem * bo]; }
      if (k === 'rd') { if (r.rfor == null || r.ragainst == null) return UNCERT; v = r.rfor - r.ragainst; return [v - rem * bo, v + rem * bo]; }
      if (k === 'mw') return r.mw == null ? UNCERT : [r.mw, r.mw + rem * bo];
      if (k === 'rw') return r.rfor == null ? UNCERT : [r.rfor, r.rfor + rem * bo];
      if (k === 'winrate') { var T = rounds || 1; return [(r.w || 0) / T, ((r.w || 0) + rem) / T]; }
      if (k === 'opp') {
        var opps = r.opps;
        if (!opps) return UNCERT;
        /* 对手分各口径均为对手积分的单调非减函数 → 逐对手取积分区间端点后代入即得紧包络 */
        var loV = [], hiV = [];
        for (var j = 0; j < opps.length; j++) {
          var o = rowOf[opps[j]];
          if (!o) return UNCERT;
          var oPts = o.pts || 0, oRem = remOf[o.tid] || 0;
          loV.push(oPts); hiV.push(oPts + oRem * gainMax);
        }
        return [FT.oppScore(loV, oppMode), FT.oppScore(hiV, oppMode)];
      }
      if (k === 'manual') {
        var mo = st.manualOrder || null;
        if (!mo || mo[r.tid] == null) return NULLV;
        v = -Number(mo[r.tid]); return [v, v];
      }
      if (k === 'h2h') return UNCERT; // 子组未知 + 可能补赛 → 保守不可证（未赛取可能败界）
      return SKIP; // 未知规则键 → 排名引擎跳过
    }
    // 证 P 恒排在 Q 之前（基础值 → 链 → 种子）；不可证 → false（保守：计作「可能压过」）
    function proveBefore(P, Q) {
      var seq = [null].concat(chain);
      for (var c = 0; c < seq.length; c++) {
        var k = seq[c];
        var rp = k == null ? baseR(rowOf[P]) : keyR(rowOf[P], k);
        var rq = k == null ? baseR(rowOf[Q]) : keyR(rowOf[Q], k);
        if (rp === UNCERT || rq === UNCERT) return false;
        if (rp === NULLV || rq === NULLV) {
          if (rp === NULLV && rq === NULLV) continue; // 同为 null → 引擎同值组 → 下一键
          return rp === NULLV ? false : true; // 有手动排定者在前
        }
        if (rp === SKIP || rq === SKIP) continue;
        var d = rq[1] - rp[0];
        if (d < -1e-9) return true;  // Q 最大 < P 最小 → P 恒严格在前
        if (d > 1e-9) return false;  // Q 可能追平/反超 → 不可证
        // 恰好并列（P 恒 ≥ Q 且可相等）→ 下一键
      }
      return rowOf[P].seed <= rowOf[Q].seed; // 种子兜底：小 seed 在前
    }
    var before = {};
    rows.forEach(function (P) {
      var mm = {};
      rows.forEach(function (Q) { if (P.tid !== Q.tid) mm[Q.tid] = proveBefore(P.tid, Q.tid); });
      before[P.tid] = mm;
    });
    // ---- 整体守恒上界：终局总胜场 / 总积分 ----
    var gset = {}; gTids.forEach(function (x) { gset[x] = 1; });
    var msAll = [], maxDone = -1;
    (st.matches || []).forEach(function (m) {
      if (m.stage !== 'swiss') return;
      if (m.status === 'bye') {
        if ((m.t1 && gset[m.t1]) || (m.t2 && gset[m.t2])) { if (m.round > maxDone) maxDone = m.round; }
        return;
      }
      if (!m.t1 || !m.t2 || !gset[m.t1] || !gset[m.t2]) return;
      msAll.push(m);
      if (m.status === 'done' && m.round > maxDone) maxDone = m.round;
    });
    var concl = through != null ? Math.min(rounds, through + 1) : Math.min(rounds, maxDone + 1);
    var futureRounds = Math.max(0, rounds - concl);
    var perRound = Math.floor(gTids.length / 2);
    var knownFuture = 0;
    msAll.forEach(function (m) { if (m.round >= concl) knownFuture++; });
    var unknown = Math.max(0, futureRounds * perRound - knownFuture);
    var totalMax;
    if (isWins) {
      totalMax = msAll.length + unknown; // 每场非轮空恰好 1 胜（轮空不计胜场）
    } else {
      var matchMax = cumulative
        ? Math.max(winPts, 2 * drawPts) + bo * Math.max(mp.win, 2 * mp.draw)
        : Math.max(winAdd, 2 * drawAdd);
      totalMax = 0;
      msAll.forEach(function (m) {
        if (!(m.status === 'done' && (through == null || m.round <= through))) { totalMax += matchMax; return; }
        if (cumulative) {
          var mo = FT.mapOutcome(m);
          totalMax += (m.sa === m.sb ? 2 * drawPts : winPts) +
            (mo.wa + mo.wb) * mp.win + (mo.da + mo.db) * mp.draw;
        } else {
          totalMax += (m.sa === m.sb) ? 2 * drawAdd : winAdd;
        }
      });
      totalMax += unknown * matchMax;
      if (gTids.length % 2 === 1) totalMax += Math.max(0, rounds * byePts); // 奇数队：每轮至多 1 轮空
    }
    var out = {};
    rows.forEach(function (X) {
      var wp = 0, sb = 0, bm = before[X.tid];
      rows.forEach(function (Y) {
        if (Y.tid === X.tid) return;
        if (!bm[Y.tid]) wp++;           // 不可证「X 恒在 Y 前」→ Y 可能压过 X
        if (before[Y.tid][X.tid]) sb++; // 可证「Y 恒在 X 前」→ Y 必然压过 X
      });
      var B = isWins ? (X.w || 0) : (X.pts || 0);
      var agg = n - 1;
      if (B > 0) agg = Math.max(0, Math.min(n - 1, Math.floor(totalMax / B + 1e-9) - 1));
      var rem = remOf[X.tid];
      out[X.tid] = {
        worst: isWins ? (X.w || 0) : (X.pts || 0),
        best: isWins ? (X.w || 0) + rem : (X.pts || 0) + rem * gainMax,
        worstRank: 1 + Math.min(wp, agg),
        bestRank: 1 + sb
      };
    });
    if (lkEnumCache) lkEnumCache.set(st, { key: key, val: out });
    return out;
  }

  /* ---------- 特殊瑞士轮·最坏/最好名次分析界（冻结阈值收口，问题2/②） ----------
     与 swissLocks 同构（区间 → 同分链 → 种子兜底、整体守恒上界、lkEnumCache），swissko 专属四处：
       · 剩余轮 = swisskoRounds −(该队已打完轮次+1)：未生成轮次计入、已打轮次不含
         （普通 swiss 打满 cfg.rounds 无冻结 → 仍走原 swissLocks，逐字节不变）；
       · 冻结收口：w≥needW 或 l≥needL → rem=0（阈值即停、不再参赛）；追赶者胜场上界 =
         min(w+rem, needW)、负场上界 = min(l+rem, needL) —— 超过阈值就冻结、根本到不了 4 胜/4 负；
         不收口会高估追赶者 → 最坏名次被撑大 → 锁定偏晚、区带错判
         （CDH 3-0@R3：区间近似 worst=6 蓝画不出 → 收口后 worst=1，第三轮即亮蓝）；
       · 第二键 = 负场升序（swisskoRows 的 base2，rankRows 同位插入）：胜负已封顶的队在负场键上可直接证序；
       · 直接对话（h2h）按对处理：swissko 不重复交手 → 无交手 = 该键失效跳过（rankRows 同口径）、
         有交手 = 结果已定精确比较、还排着未来场次 = 不可证（保守计入可能压过）。
     方向保证同 swissLocks：worstRank ≥ 真实最坏名次、bestRank ≤ 真实最好名次（宁可晚锁、绝不假锁）。
     启用条件：type=swissko、rows 恰为某组（或单池全员）；through（截至第N轮）视角同样支持 ——
     剩余轮按 remainingOf through 口径（未来轮 + 本轮未完赛）、h2h 只认该视角内已赛场次，
     不再回退区间近似（回退正是部分录入/轮次视图下蓝回退的通道）。 */
  function swisskoLocks(st, rows, through) {
    if (!st || st.type !== 'swissko' || !rows || rows.length < 2 || rows[0].tid == null) return null;
    var ids = {}, i;
    for (i = 0; i < rows.length; i++) ids[rows[i].tid] = 1;
    var gTids = null;
    if (st.groups && st.groups.length > 1) {
      for (i = 0; i < st.groups.length; i++) {
        var g = st.groups[i];
        if (g.length === rows.length && g.every(function (x) { return ids[x]; })) { gTids = g; break; }
      }
      if (!gTids) return null;
    } else {
      if (rows.length !== (st.teamIds || []).length) return null;
      gTids = st.teamIds;
    }
    var cfg = st.config || {};
    function num(v, d) { return v != null && v !== '' && !isNaN(Number(v)) ? Number(v) : d; }
    var needW = num(cfg.needWins, 3), needL = num(cfg.needLosses, 3);
    if (!(needW >= 1) || !(needL >= 1)) return null;
    var R = Math.max(1, needW + needL - 1); // swisskoRounds 同源（胜+负−1）
    var isWins = FT.rankByOf(st) === 'wins';
    var chain = FT.chainOf(st);
    var oppModeK = FT.oppModeOf(st);
    var winPts = num(cfg.winPts, 1), drawPts = FT.drawPtsOf(st);
    var byePts = num(cfg.byePts, winPts);
    var mp = FT.mapPtsOf(st);
    var cumulative = cfg.mapPtsMode === 'cumulative';
    var bo = lockBoOf(st);
    var n = rows.length;
    var rowOf = {};
    rows.forEach(function (r) { rowOf[r.tid] = r; });
    /* 冻结 + 剩余轮（每队独立）：rem = R −(该队已打完轮次+1)，未生成轮次计入；冻结 → 0。
       through 视角：未来轮（round>through）+ 本轮未完赛（与 FT.remainingOf through 同口径）。 */
    var remOf = {};
    rows.forEach(function (r) {
      if ((r.w || 0) >= needW || (r.l || 0) >= needL) { remOf[r.tid] = 0; return; } // 阈值即冻结
      if (through != null) {
        var pend = 0;
        (st.matches || []).forEach(function (m) {
          if (m.stage !== 'swiss') return;
          if (m.t1 !== r.tid && m.t2 !== r.tid) return;
          if (m.round <= through && (m.status === 'pending' || m.status === 'ready')) pend++;
        });
        remOf[r.tid] = Math.max(0, R - (through + 1)) + pend;
        return;
      }
      var maxDone = -1;
      (st.matches || []).forEach(function (m) {
        if (m.stage !== 'swiss') return;
        if (m.t1 !== r.tid && m.t2 !== r.tid) return;
        if (m.status === 'done' || m.status === 'bye') { if (m.round > maxDone) maxDone = m.round; }
      });
      remOf[r.tid] = Math.max(0, R - (maxDone + 1));
    });
    var winAdd = winPts + (cumulative ? 0 : mp.win), drawAdd = drawPts + (cumulative ? 0 : mp.draw);
    var gainMax = cumulative
      ? Math.max(winPts, drawPts, byePts) + bo * Math.max(mp.win, mp.draw)
      : Math.max(winAdd, drawAdd, byePts);
    /* 指纹必须含 through 与同分键字段（pts/mw/ml/rfor/ragainst）：轮次视图切换、
       同胜负改盘分（md/rd 变、w/l 不变）都要失效缓存，否则部分录入/改分期
       serving 旧锁定（问题B③：蓝回退/区带错判的通道之一）。 */
    var key = 'swissko:' + oppModeK + ':' + chain.join(',') + ':' + through + ':' + gTids.join(',') + '|' + rows.map(function (r) {
      return r.tid + ':' + (isWins ? r.w : r.pts) + ':' + r.l + ':' + r.played + ':' + r.seed + ':' + remOf[r.tid] +
        ':' + (r.pts || 0) + ':' + (r.mw || 0) + ':' + (r.ml || 0) + ':' + (r.rfor || 0) + ':' + (r.ragainst || 0);
    }).join(',');
    if (lkEnumCache) { var hit = lkEnumCache.get(st); if (hit && hit.key === key) return hit.val; }
    var UNCERT = 0, NULLV = 1, SKIP = 2;
    /* 冻结收口：胜/负场上界不超过阈值（超过就停赛，追赶者根本到不了 4 胜/4 负） */
    function capW(r) { return Math.min((r.w || 0) + remOf[r.tid], needW); }
    function capL(r) { return Math.min((r.l || 0) + remOf[r.tid], needL); }
    function baseR(r) {
      var rem = remOf[r.tid];
      if (isWins) return [r.w || 0, capW(r)];
      return [r.pts || 0, (r.pts || 0) + rem * gainMax];
    }
    function keyR(r, k) {
      var rem = remOf[r.tid], v;
      if (k === 'pts') return [r.pts || 0, (r.pts || 0) + rem * gainMax];
      if (k === 'wins') return [r.w || 0, capW(r)];
      if (k === 'base2') return [-capL(r), -(r.l || 0)]; // 负场升序（引擎取负降序）→ 区间取负
      if (k === 'md') { if (r.mw == null || r.ml == null) return UNCERT; v = r.mw - r.ml; return [v - rem * bo, v + rem * bo]; }
      if (k === 'rd') { if (r.rfor == null || r.ragainst == null) return UNCERT; v = r.rfor - r.ragainst; return [v - rem * bo, v + rem * bo]; }
      if (k === 'mw') return r.mw == null ? UNCERT : [r.mw, r.mw + rem * bo];
      if (k === 'rw') return r.rfor == null ? UNCERT : [r.rfor, r.rfor + rem * bo];
      if (k === 'winrate') { var T = R || 1; return [(r.w || 0) / T, capW(r) / T]; }
      if (k === 'opp') {
        var opps = r.opps;
        if (!opps) return UNCERT;
        var loV = [], hiV = [];
        for (var j = 0; j < opps.length; j++) {
          var o = rowOf[opps[j]];
          if (!o) return UNCERT;
          var oPts = o.pts || 0, oRem = remOf[o.tid] || 0;
          loV.push(oPts); hiV.push(oPts + oRem * gainMax);
        }
        return [FT.oppScore(loV, oppModeK), FT.oppScore(hiV, oppModeK)];
      }
      if (k === 'manual') {
        var mo = st.manualOrder || null;
        if (!mo || mo[r.tid] == null) return NULLV;
        v = -Number(mo[r.tid]); return [v, v];
      }
      return SKIP; // h2h 在 proveBefore 按对处理；未知规则键 → 引擎跳过
    }
    /* 直接对话（按对，rankRows h2h(list) 同口径）：无交手 → SKIP（该键失效继续下一条）；
       已有未来场次 → UNCERT（结果未定，保守计入可能压过）；已交手 → 结果区间精确比较。 */
    function h2hPair(p, q) {
      var sp = 0, sq = 0, any = false;
      var ms = st.matches || [];
      for (var i2 = 0; i2 < ms.length; i2++) {
        var m = ms[i2];
        if (m.stage !== 'swiss') continue;
        if (!((m.t1 === p && m.t2 === q) || (m.t1 === q && m.t2 === p))) continue;
        if (through != null && m.round > through) return UNCERT; // 视角之后的未来场次（可能交手，保守不可证）
        if (m.status === 'pending' || m.status === 'ready') return UNCERT;
        if (m.status !== 'done') continue;
        any = true;
        var pFirst = m.t1 === p;
        if (m.sa > m.sb) { if (pFirst) sp += winPts; else sq += winPts; }
        else if (m.sa < m.sb) { if (pFirst) sq += winPts; else sp += winPts; }
        else { sp += drawPts; sq += drawPts; }
        if (cumulative) {
          var mo2 = FT.mapOutcome(m);
          if (pFirst) { sp += mo2.wa * mp.win + mo2.da * mp.draw; sq += mo2.wb * mp.win + mo2.db * mp.draw; }
          else { sq += mo2.wa * mp.win + mo2.da * mp.draw; sp += mo2.wb * mp.win + mo2.db * mp.draw; }
        }
      }
      return any ? { p: sp, q: sq } : SKIP;
    }
    // 证 P 恒排在 Q 之前（基础键 → 负场升序 → 同分链 → 种子）；不可证 → false（保守：计作可能压过）
    function proveBefore(P, Q) {
      var seq = [null, 'base2'].concat(chain);
      for (var c = 0; c < seq.length; c++) {
        var k = seq[c];
        var rp, rq;
        if (k === 'h2h') {
          var h = h2hPair(P, Q);
          if (h === SKIP) continue;
          if (h === UNCERT) return false;
          rp = [h.p, h.p]; rq = [h.q, h.q];
        } else {
          rp = k == null ? baseR(rowOf[P]) : keyR(rowOf[P], k);
          rq = k == null ? baseR(rowOf[Q]) : keyR(rowOf[Q], k);
        }
        if (rp === UNCERT || rq === UNCERT) return false;
        if (rp === NULLV || rq === NULLV) {
          if (rp === NULLV && rq === NULLV) continue;
          return rp === NULLV ? false : true;
        }
        if (rp === SKIP || rq === SKIP) continue;
        var d = rq[1] - rp[0];
        if (d < -1e-9) return true;  // Q 最大 < P 最小 → P 恒严格在前
        if (d > 1e-9) return false;  // Q 可能追平/反超 → 不可证
        // 恰好并列（P 恒 ≥ Q 且可相等）→ 下一键
      }
      return rowOf[P].seed <= rowOf[Q].seed; // 种子兜底：小 seed 在前
    }
    var before = {};
    rows.forEach(function (P) {
      var mm = {};
      rows.forEach(function (Q) { if (P.tid !== Q.tid) mm[Q.tid] = proveBefore(P.tid, Q.tid); });
      before[P.tid] = mm;
    });
    // ---- 整体守恒上界（方向安全：宁可高估总胜场 → agg 不收紧 → 偏保守） ----
    var gset = {}; gTids.forEach(function (x) { gset[x] = 1; });
    var msAll = [], byeWins = 0;
    (st.matches || []).forEach(function (m) {
      if (m.stage !== 'swiss') return;
      if (m.status === 'bye') {
        if ((m.t1 && gset[m.t1]) || (m.t2 && gset[m.t2])) byeWins++; // swissko：轮空按一胜计
        return;
      }
      if (!m.t1 || !m.t2 || !gset[m.t1] || !gset[m.t2]) return;
      msAll.push(m);
    });
    var totalMax;
    if (isWins) {
      // 已存在场次各 1 胜 + 轮空胜 + 未生成轮次每队至多 1 胜（上界，永不低估）
      totalMax = msAll.length + byeWins + Math.max(0, R - 1) * gTids.length;
    } else {
      var matchMax = cumulative
        ? Math.max(winPts, 2 * drawPts) + bo * Math.max(mp.win, 2 * mp.draw)
        : Math.max(winAdd, 2 * drawAdd);
      totalMax = 0;
      msAll.forEach(function (m) {
        if (m.status === 'done') {
          if (cumulative) {
            var mo3 = FT.mapOutcome(m);
            totalMax += (m.sa === m.sb ? 2 * drawPts : winPts) +
              (mo3.wa + mo3.wb) * mp.win + (mo3.da + mo3.db) * mp.draw;
          } else {
            totalMax += (m.sa === m.sb) ? 2 * drawAdd : winAdd;
          }
        } else totalMax += matchMax;
      });
      totalMax += byeWins * byePts + Math.max(0, R - 1) * gTids.length * matchMax;
    }
    var out = {};
    rows.forEach(function (X) {
      var wp = 0, sb = 0, bm = before[X.tid];
      rows.forEach(function (Y) {
        if (Y.tid === X.tid) return;
        if (!bm[Y.tid]) wp++;           // 不可证「X 恒在 Y 前」→ Y 可能压过 X
        if (before[Y.tid][X.tid]) sb++; // 可证「Y 恒在 X 前」→ Y 必然压过 X
      });
      var B = isWins ? (X.w || 0) : (X.pts || 0);
      var agg = n - 1;
      if (B > 0) agg = Math.max(0, Math.min(n - 1, Math.floor(totalMax / B + 1e-9) - 1));
      out[X.tid] = {
        worst: isWins ? (X.w || 0) : (X.pts || 0),
        best: isWins ? capW(X) : (X.pts || 0) + remOf[X.tid] * gainMax,
        worstRank: 1 + Math.min(wp, agg),
        bestRank: 1 + sb
      };
    });
    if (lkEnumCache) lkEnumCache.set(st, { key: key, val: out });
    return out;
  }

  function worstLocks(st, rows, through) {
    try {
      if (!st || !rows || rows.length < 2 || rows[0].tid == null) return null;
      if (st.type === 'swiss') return swissLocks(st, rows, through); // 瑞士轮：分析界（不枚举配对，O(队数×链长)）
      if (st.type === 'swissko') return swisskoLocks(st, rows, through); // 特殊瑞士轮：冻结收口分析界（普通 swiss 路径零变化）
      if (st.type !== 'rr') return null;
      // 优化一：cumulative 不再排除 —— 积分完全由每场比分决定，克隆重算走 FT.rrRows（同 config 同源）
      // （原「cumulative 直接 return null」闸门已放开：克隆重算对 rankBy/tiebreak 同源正确；组合数上限与其它闸门保留）
      var ids = {}, i;
      for (i = 0; i < rows.length; i++) ids[rows[i].tid] = 1;
      // rows 必须恰为某一组（或单池全员）—— 跨组整体名次不走此路径（回退区间近似）
      var gTids = null;
      if (st.groups && st.groups.length > 1) {
        for (i = 0; i < st.groups.length; i++) {
          var g = st.groups[i];
          if (g.length === rows.length && g.every(function (x) { return ids[x]; })) { gTids = g; break; }
        }
        if (!gTids) return null;
      } else {
        if (rows.length !== (st.teamIds || []).length) return null;
        gTids = st.teamIds;
      }
      // 未来场次（口径同 remainingOf/rrExactLocks：pending/ready；through 视角下 round>through 也算未来）
      var future = [], ok = true;
      (st.matches || []).forEach(function (m) {
        if (!m.t1 || !m.t2) { if (ids[m.t1] || ids[m.t2]) ok = false; return; }
        var inG = ids[m.t1] && ids[m.t2];
        if (!inG) { if (ids[m.t1] || ids[m.t2]) ok = false; return; } // 跨组对手 → 回退
        var fut = through != null
          ? (m.round > through || m.status === 'pending' || m.status === 'ready')
          : (m.status === 'pending' || m.status === 'ready');
        if (fut) future.push(m);
      });
      if (!ok || !future.length) return null;
      // 每队剩余场次必须与 remainingOf 同口径（否则回退，避免口径漂移）
      var remOf = {};
      future.forEach(function (m) { remOf[m.t1] = (remOf[m.t1] || 0) + 1; remOf[m.t2] = (remOf[m.t2] || 0) + 1; });
      for (i = 0; i < rows.length; i++) {
        if ((remOf[rows[i].tid] || 0) !== FT.remainingOf(st, rows[i].tid, rows, through)) return null;
      }
      // 结果空间：胜方 × 分差(1..BO) + 平局（默认链下平局小分不影响名次 → 单点；含 mw/rw 链才枚举全部平分）
      var bo = lockBoOf(st);
      var chain = FT.chainOf(st);
      var drawVars = (chain.indexOf('mw') >= 0 || chain.indexOf('rw') >= 0 ||
        (st.config && st.config.mapPtsMode === 'cumulative')) ? bo : 1; // cumulative：平局分随平局比分变化 → 平分也全枚举
      var outc = [];
      for (var mm = 1; mm <= bo; mm++) { outc.push([bo, bo - mm]); outc.push([bo - mm, bo]); }
      for (var d = 0; d < drawVars; d++) outc.push([d, d]);
      var N = future.length, per = outc.length;
      if (Math.pow(per, N) > LOCK_ENUM_MAX) return null;
      // 缓存：同一未来状态直接复用（渲染重复调用零成本）
      var key = through + '|' + gTids.join(',') + '|' + future.map(function (m) {
        return m.id + ':' + m.status + ':' + (m.sa || 0) + '-' + (m.sb || 0);
      }).join(',');
      if (lkEnumCache) { var hit = lkEnumCache.get(st); if (hit && hit.key === key) return hit.val; }
      // 克隆本组场次（group 归 0 供 rrRows 单组消费），逐组合覆写未来场次比分
      var gset = {}; gTids.forEach(function (x) { gset[x] = 1; });
      var base = [];
      (st.matches || []).forEach(function (m) {
        if (!m.t1 || !m.t2 || !gset[m.t1] || !gset[m.t2]) return;
        base.push({ id: m.id, round: m.round, stage: m.stage, t1: m.t1, t2: m.t2,
          status: m.status, sa: m.sa, sb: m.sb, maps: m.maps || null, group: 0 });
      });
      var posOf = {}; base.forEach(function (m, ix) { posOf[m.id] = ix; });
      var fpos = future.map(function (m) { return posOf[m.id]; });
      for (i = 0; i < fpos.length; i++) if (fpos[i] == null) return null;
      var sim = { type: 'rr', config: st.config, groups: [gTids.slice()], teamIds: gTids.slice(),
        matches: base, manualOrder: through != null ? null : (st.manualOrder || null) };
      var worst = {}, best = {};
      rows.forEach(function (r) { worst[r.tid] = 1; best[r.tid] = rows.length; });
      var total = Math.pow(per, N);
      for (var code = 0; code < total; code++) {
        var c = code;
        for (var fi = 0; fi < N; fi++) {
          var o = outc[c % per]; c = (c - (c % per)) / per;
          var mf = base[fpos[fi]];
          mf.status = 'done'; mf.sa = o[0]; mf.sb = o[1]; mf.maps = null;
        }
        var fin = FT.rrRows(sim)[0];
        if (!fin || fin.length !== rows.length) return null;
        for (var p = 0; p < fin.length; p++) {
          var tid = fin[p].tid, rk = p + 1;
          if (rk > worst[tid]) worst[tid] = rk;
          if (rk < best[tid]) best[tid] = rk;
        }
      }
      var out = {};
      rows.forEach(function (r) {
        out[r.tid] = { worst: r.pts || 0, best: r.pts || 0, worstRank: worst[r.tid], bestRank: best[r.tid] };
      });
      if (lkEnumCache) lkEnumCache.set(st, { key: key, val: out });
      return out;
    } catch (e) { return null; }
  }

  /* 复活赛 / 外卡池：按配置从多个已完成阶段汇总淘汰队名次段（跨阶段去重） */
  function revivePool(t, st) {
    var slots = (st.config && st.config.reviveSlots) || [];
    var out = [], seen = {};
    slots.forEach(function (it) {
      var src = (t.stages || []).find(function (s) { return s.id === it.sid; });
      if (!src || src.status !== 'done') return;
      var pl = FT.placements(src) || [];
      var from = Math.max(1, parseInt(it.from, 10) || 1);
      var to = Math.max(from, parseInt(it.to, 10) || from);
      for (var i = from - 1; i < Math.min(to, pl.length); i++) {
        var tid = pl[i];
        if (tid && !seen[tid]) { seen[tid] = 1; out.push(tid); }
      }
    });
    return out;
  }
  /* 复活赛结束：取前 wildcard 名胜者挤占目标草稿阶段常规末位门票（总数不变、不重建签位来源） */
  function applyRevive(t, st) {
    if (!t || !st || st.kind !== 'revive' || st.status !== 'done' || st.reviveApplied) return false;
    var cfg = st.config || {};
    var target = (t.stages || []).find(function (s) { return s.id === cfg.targetSid; });
    if (!target || target.status !== 'draft' || target.id === st.id) return false;
    var n = UT.clamp(parseInt(cfg.wildcard, 10) || 0, 0, target.teamIds.length);
    if (!n) return false;
    var winners = (FT.placements(st) || []).slice(0, n);
    if (winners.length < n) return false;
    target.teamIds = target.teamIds.slice(0, target.teamIds.length - n).concat(winners);
    target.groups = null;
    st.reviveApplied = 1;
    return true;
  }

  return {
    TYPES: TYPES, typeName: typeName, defaultConfig: defaultConfig,
    revivePool: revivePool, applyRevive: applyRevive,
    create: create, applySrc: applySrc, previewSrc: previewSrc, candidates: candidates, autoGroups: autoGroups,
    srcSplit: srcSplit, rightsUsers: rightsUsers, rightsHolders: rightsHolders,
    worstLocks: worstLocks,
    insertPlayin: insertPlayin, derivePlayinRange: derivePlayinRange,
    start: start, submit: submit, submitMaps: submitMaps, clearResult: clearResult,
    hasLostResults: hasLostResults, healSwiss: healSwiss, reset: reset, remove: remove,
    afterChange: afterChange,
    crossScan: crossScan, genCrossPhase2: genCrossPhase2, crossRegen2: crossRegen2,
    nextDraft: nextDraft, prevStage: prevStage,
    blocksOf: blocksOf, blockOf: blockOf, getBlock: getBlock, stagesOfBlock: stagesOfBlock,
    nodeSeq: nodeSeq, nextNodeOf: nextNodeOf,
    createBlock: createBlock, removeBlock: removeBlock, removeStageData: removeStageData,
    splitInto: splitInto, blockSrcTeams: blockSrcTeams, startBlock: startBlock, blockDone: blockDone,
    collectEliminated: collectEliminated, computeQuota: computeQuota, quotaEntries: quotaEntries,
    buildSlots: buildSlots, byeTargetsOf: byeTargetsOf, byeInfo: byeInfo, seatCustomSlots: seatCustomSlots,
    regenerate: regenerate, rebuildLb2: rebuildLb2, setExact: setExact,
    setThirdPlace: setThirdPlace, setGrandReset: setGrandReset, setGfMode: setGfMode,
    recomputeStatus: recomputeStatus,
    simulateStage: simulateStage, monteCarlo: monteCarlo
  };
})();
