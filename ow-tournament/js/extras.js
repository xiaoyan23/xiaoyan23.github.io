/* ============================================================
 * 赛事模拟器 · extras.js —— 二级菜单扩展功能纯逻辑
 *   1. 批量表格录分解析  2. 可复现随机抽签  3. 观众竞猜统计
 *   4. 双档案对比        5. 赛事总结海报 HTML
 *   全部纯函数，不直接写库；入口均收在「⋯ 更多」/设置弹窗/草稿子面板。
 * ============================================================ */
var Extras = (function () {
  'use strict';

  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }

  /* ---------------- 1. 批量录分解析 ----------------
   * readyMatches: [{id, t1, t2, s1:{tid}, s2:{tid}}]
   * nameOf(tid) → 队名；支持：
   *   "3:1" / "3-1"（按待录顺序逐行）
   *   "队A 3:1 队B" / "队A,3,1,队B" / TSV
   */
  function parseBatchScores(text, readyMatches, nameOf) {
    var lines = String(text || '').split(/\r?\n/);
    var nameMap = {};
    (readyMatches || []).forEach(function (m) {
      [m.s1 && m.s1.tid, m.s2 && m.s2.tid, m.t1, m.t2].forEach(function (tid) {
        if (tid != null && nameOf) {
          var k = norm(nameOf(tid));
          if (k && !(k in nameMap)) nameMap[k] = tid;
        }
      });
    });
    var seq = 0, rows = [];
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].replace(/^\s+|\s+$/g, '');
      if (!raw || /^#|^\/\//.test(raw)) continue;
      if (/^(序号|队伍|对阵|比分|team|score)/i.test(raw) && !/\d+\s*[:：\-–—]\s*\d+/.test(raw)) continue;
      var line = raw.replace(/：/g, ':').replace(/[–—]/g, '-').replace(/\t/g, ',');
      var m1 = line.match(/^(.*?)\s*(\d+)\s*(?::|-|x|×|vs)\s*(\d+)\s*(.*)$/i);
      var m2 = !m1 ? line.match(/^(.*?)[,，]\s*(\d+)\s*[,，]\s*(\d+)\s*(?:[,，]\s*(.*))?$/) : null;
      var mm = m1 || m2;
      var row = { line: raw, mid: null, sa: null, sb: null, label: '', ok: false, err: '' };
      if (!mm) { row.err = '格式不对（应为 3:1 或 队名 3:1 队名）'; rows.push(row); continue; }
      var left = (mm[1] || '').trim(), right = (mm[m1 ? 4 : 4] || '').trim();
      var sa = parseInt(mm[2], 10), sb = parseInt(mm[3], 10);
      row.sa = sa; row.sb = sb;
      if (sa === sb) { row.err = '不允许平局（比分相同）'; rows.push(row); continue; }
      var target = null;
      if (!left && !right) {
        target = readyMatches[seq++];
        if (!target) { row.err = '没有更多待录场次'; rows.push(row); continue; }
      } else {
        var aTid = left ? nameMap[norm(left)] : null;
        var bTid = right ? nameMap[norm(right)] : null;
        if (left && aTid == null) { row.err = '未找到队伍「' + left + '」'; rows.push(row); continue; }
        if (right && bTid == null) { row.err = '未找到队伍「' + right + '」'; rows.push(row); continue; }
        var cands = readyMatches.filter(function (m) {
          var pair = [m.s1 && m.s1.tid, m.s2 && m.s2.tid];
          return (!aTid || pair.indexOf(aTid) >= 0) && (!bTid || pair.indexOf(bTid) >= 0) &&
            (!aTid || !bTid || pair.indexOf(aTid) !== pair.indexOf(bTid));
        });
        if (cands.length === 1) target = cands[0];
        else if (cands.length > 1) { row.err = '匹配到多场待录对阵，请写全双方队名'; rows.push(row); continue; }
        else { row.err = '未找到对应待录对阵'; rows.push(row); continue; }
        // 比分方向：若写了队名，按 left/right 对应的席位给分
        if (aTid && bTid && target.s1 && target.s2) {
          var aIsS1 = target.s1.tid === aTid;
          row.sa = aIsS1 ? sa : sb;
          row.sb = aIsS1 ? sb : sa;
        }
      }
      row.mid = target.id;
      row.label = (nameOf(target.s1.tid) || '?') + ' vs ' + (nameOf(target.s2.tid) || '?');
      row.ok = true;
      rows.push(row);
    }
    var okCount = rows.filter(function (r) { return r.ok; }).length;
    return { rows: rows, okCount: okCount, errCount: rows.length - okCount };
  }

  /* ---------------- 2. 可复现随机抽签 ---------------- */
  function hashSeed(str) {
    var h = 0x811c9dc5;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function drawGroups(teamIds, gCount, seedStr) {
    var arr = (teamIds || []).slice();
    gCount = Math.min(16, Math.max(1, parseInt(gCount, 10) || 1));
    var rnd = mulberry32(hashSeed(seedStr));
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    var groups = [];
    for (var g = 0; g < gCount; g++) groups.push([]);
    arr.forEach(function (tid, idx) { groups[idx % gCount].push(tid); });
    return groups;
  }

  /* ---------------- 3. 观众竞猜统计 ---------------- */
  function guessStats(matches, guesses, opts) {
    opts = opts || {};
    var championTid = opts.championTid || null; // 已结束最终阶段的冠军（命中冠军预测加 5 分）
    var counts = {}, champ = {}, valid = [];
    (guesses || []).forEach(function (g) {
      if (!g || !g.picks) return;
      valid.push(g);
      Object.keys(g.picks).forEach(function (k) {
        if (k === 'champion') {
          var c = g.picks.champion;
          if (c != null) champ[c] = (champ[c] || 0) + 1;
        } else {
          if (!counts[k]) counts[k] = {};
          var tid = g.picks[k];
          if (tid != null) counts[k][tid] = (counts[k][tid] || 0) + 1;
        }
      });
    });
    var hits = valid.map(function (g) {
      var c = 0, total = 0;
      (matches || []).forEach(function (m) {
        if (m.status !== 'done' || !g.picks[m.id] || m.sa === m.sb) return;
        total++;
        var w = m.sa > m.sb ? m.s1.tid : m.s2.tid;
        if (g.picks[m.id] === w) c++;
      });
      var champHit = !!(championTid && g.picks.champion === championTid);
      var points = c + (champHit ? 5 : 0);
      return { id: g.id || '', name: g.name || '匿名观众', correct: c, total: total, champPick: g.picks.champion || null, champHit: champHit, points: points };
    }).sort(function (a, b) { return b.points - a.points || b.correct - a.correct || b.total - a.total; });
    return { counts: counts, champ: champ, total: valid.length, hits: hits, championTid: championTid, championResolved: !!championTid };
  }

  /* ---------------- 4. 双档案对比 ---------------- */
  function dbOf(o) {
    if (!o || typeof o !== 'object') return null;
    return o.db && o.db.tournaments ? o.db : (o.tournaments ? o : null);
  }
  function diffArchives(objA, objB) {
    var A = dbOf(objA), B = dbOf(objB), lines = [];
    if (!A || !B) return { ok: false, lines: ['两份文件都需要是有效的赛事 JSON 导出'] };
    var idsA = Object.keys(A.tournaments || {}), idsB = Object.keys(B.tournaments || {});
    var nameA = {}, nameB = {};
    idsA.forEach(function (id) { nameA[id] = (A.tournaments[id] || {}).name || id; });
    idsB.forEach(function (id) { nameB[id] = (B.tournaments[id] || {}).name || id; });
    var onlyA = idsA.filter(function (id) { return !(id in nameB); });
    var onlyB = idsB.filter(function (id) { return !(id in nameA); });
    var common = idsA.filter(function (id) { return id in nameB; });
    lines.push('【档案 A】' + idsA.length + ' 场赛事  /  【档案 B】' + idsB.length + ' 场赛事');
    if (onlyA.length) lines.push('仅 A 有：' + onlyA.map(function (id) { return nameA[id]; }).join('、'));
    if (onlyB.length) lines.push('仅 B 有：' + onlyB.map(function (id) { return nameB[id]; }).join('、'));
    var scoreDiff = 0, rankDiff = 0, teamDiff = 0;
    common.forEach(function (id) {
      var ta = A.tournaments[id], tb = B.tournaments[id];
      var ch = [];
      var na = (ta.teams || []).map(function (x) { return x.name; }).sort();
      var nb = (tb.teams || []).map(function (x) { return x.name; }).sort();
      if (na.join('|') !== nb.join('|')) {
        teamDiff++;
        ch.push('队伍变化：A ' + na.length + ' 支 / B ' + nb.length + ' 支');
      }
      var ma = {}, mb = {};
      (ta.stages || []).forEach(function (s) { (s.matches || []).forEach(function (m) { ma[m.id] = m; }); });
      (tb.stages || []).forEach(function (s) { (s.matches || []).forEach(function (m) { mb[m.id] = m; }); });
      var allIds = Object.keys(ma).concat(Object.keys(mb).filter(function (k) { return !(k in ma); }));
      var diffs = [];
      allIds.forEach(function (mid) {
        var x = ma[mid], y = mb[mid];
        if (!x || !y) { diffs.push('仅' + (x ? 'A' : 'B') + '有场次 ' + mid); return; }
        if (x.status !== y.status || x.sa !== y.sa || x.sb !== y.sb) {
          diffs.push(mid + '：' + (x.sa == null ? '-' : x.sa) + ':' + (x.sb == null ? '-' : x.sb) +
            '(' + x.status + ') → ' + (y.sa == null ? '-' : y.sa) + ':' + (y.sb == null ? '-' : y.sb) + '(' + y.status + ')');
        }
      });
      if (diffs.length) { scoreDiff += diffs.length; ch.push('比分/状态差异 ' + diffs.length + ' 场：' + diffs.slice(0, 8).join('；') + (diffs.length > 8 ? ' …' : '')); }
      var sa = ta.stages || [], sb = tb.stages || [];
      if (sa.length !== sb.length) ch.push('阶段数：A ' + sa.length + ' / B ' + sb.length);
      else sa.forEach(function (s, i) {
        if (s.status !== sb[i].status) rankDiff++;
      });
      if (ch.length) lines.push('\n◆ ' + nameA[id] + '\n  ' + ch.join('\n  '));
    });
    lines.push('\n合计：比分/状态差异 ' + scoreDiff + ' 场，队伍变化 ' + teamDiff + ' 项，阶段状态差异 ' + rankDiff + ' 项');
    if (!scoreDiff && !teamDiff && !rankDiff && !onlyA.length && !onlyB.length) lines.push('两份档案完全一致');
    return { ok: true, lines: lines, scoreDiff: scoreDiff, teamDiff: teamDiff, rankDiff: rankDiff };
  }

  /* ---------------- 5. 赛事总结海报 ---------------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  }); }
  function posterHTML(t, info) {
    var ms = [], prize = 0;
    (t.stages || []).forEach(function (s) {
      (s.matches || []).forEach(function (m) { ms.push(m); });
      prize += (s.prize && s.prize.total) || 0;
    });
    var done = ms.filter(function (m) { return m.status === 'done'; }).length;
    var ranks = (info && info.ranks) || [];
    var top3 = ranks.slice(0, 3).map(function (r, i) {
      return '<div class="poster-medal m' + (i + 1) + '"><span class="pm">' + UT.ic('award') +
        '</span><span class="pn">' + esc(r.name) + '</span><span class="pr">第 ' + (i + 1) + ' 名</span></div>';
    }).join('') || '<div class="poster-medal m1"><span class="pn">暂无最终名次</span></div>';
    var types = (t.stages || []).map(function (s) { return Stage.typeName(s.type); });
    var uniqTypes = types.filter(function (x, i) { return types.indexOf(x) === i; }).join(' / ');
    return '<div class="poster" id="posterNode" style="width:900px;height:540px">' +
      '<div class="poster-top"><div class="poster-kicker">TOURNAMENT SUMMARY · 赛事模拟器</div>' +
      '<h1>' + esc(t.name) + '</h1>' +
      '<div class="poster-sub">' + esc(uniqTypes || '多赛制') + ' · ' + (t.teams || []).length + ' 支队伍 · ' +
      (t.stages || []).length + ' 个阶段 · ' + done + '/' + ms.length + ' 场已完赛</div></div>' +
      '<div class="poster-mid"><div class="poster-champ">' +
      '<div class="pcrown">' + UT.ic('crown') + '</div><div class="plabel">冠军</div>' +
      '<div class="poster-pname">' + esc(ranks[0] ? ranks[0].name : '待定') + '</div></div>' +
      '<div class="poster-podium">' + top3 + '</div></div>' +
      '<div class="poster-foot"><div><span>总奖金池</span><b>¥ ' + prize.toLocaleString('zh-CN') + '</b></div>' +
      '<div><span>总场次</span><b>' + ms.length + '</b></div>' +
      '<div><span>创建时间</span><b>' + esc(UT.fmtTime(t.createdAt)) + '</b></div>' +
      '<div><span>版本</span><b>Beta V1.1.9.41</b></div></div></div>';
  }

  /* ---------- 战报 / 解说稿工厂（纯本地模板，不联网；V1.1.20.x） ----------
     opts: { scope: 'tour' | stageId, style: 'news' | 'cast' | 'brief' | 'chat' } → Markdown 文本 */
  function scriptFactory(t, opts) {
    if (!t) return '';
    opts = opts || {};
    var style = opts.style || 'news';
    var scope = opts.scope || 'tour';
    var stages = t.stages || [];
    var sel = null;
    if (scope !== 'tour') stages.forEach(function (s) { if (s.id === scope) sel = s; });
    var use = sel ? [sel] : stages;
    var nm = {};
    (t.teams || []).forEach(function (tm, i) { nm[tm.id] = { name: tm.name, seed: i + 1 }; });
    function tn(id) { return (nm[id] && nm[id].name) || '待定'; }
    function seed(id) { return (nm[id] && nm[id].seed) || 0; }
    function stTxt(s) { return s.status === 'done' ? '已结束' : (s.status === 'active' ? '进行中' : '草稿'); }
    function tyName(s) { try { return Stage.typeName(s.type); } catch (e) { return s.type || '赛制'; } }

    var totM = 0, totDone = 0, totReady = 0, totPend = 0, nextM = null;
    var sInfos = [], highlights = [], upsets = [], closeOnes = [];
    use.forEach(function (s) {
      var ms = s.matches || [];
      var done = ms.filter(function (m) { return m.status === 'done'; });
      var ready = ms.filter(function (m) { return m.status === 'ready'; });
      var pend = ms.filter(function (m) { return m.status === 'pending'; });
      var pg = FT.progress(s);
      totM += ms.length; totDone += pg.done; totReady += ready.length; totPend += pend.length;
      if (!nextM && ready.length) nextM = { s: s, m: ready[0] };
      var places = [];
      try { if (s.status === 'done') places = FT.placements(s).map(tn); } catch (e) { places = []; }
      sInfos.push({ s: s, pg: pg, done: done.length, ready: ready.length, pend: pend.length, total: ms.length, places: places });
      done.forEach(function (m) {
        if (!m.t1 || !m.t2) return;
        var a = tn(m.t1), b = tn(m.t2), sa = m.sa == null ? 0 : m.sa, sb = m.sb == null ? 0 : m.sb;
        var hi = Math.max(sa, sb), lo = Math.min(sa, sb), gap = Math.abs(sa - sb);
        var line = a + ' ' + sa + ':' + sb + ' ' + b;
        if (gap >= 2 && lo <= 1) { if (highlights.length < 3) highlights.push({ s: s, txt: line }); }
        if (gap <= 1 && hi >= 2) { if (closeOnes.length < 3) closeOnes.push({ s: s, txt: line }); }
        var win = sa > sb ? m.t1 : m.t2, lose = sa > sb ? m.t2 : m.t1;
        if (sa !== sb && seed(win) && seed(lose) && seed(win) - seed(lose) >= 3 && upsets.length < 3) {
          upsets.push({ s: s, txt: a + ' ' + sa + ':' + sb + ' ' + b + '（' + seed(win) + '号种子淘汰 ' + seed(lose) + '号种子）' });
        }
      });
    });
    var overall = [];
    try { overall = FT.overallStandings(t) || []; } catch (e) { overall = []; }
    var topAll = overall.slice(0, 4).map(function (r, i) { return { rank: r.rank || (i + 1), name: tn(r.tid) }; });
    var champ = topAll.length ? topAll[0] : null;
    var doneStages = stages.filter(function (s) { return s.status === 'done'; }).length;
    var scopeTitle = sel ? (t.name + ' · ' + sel.name) : t.name;
    var pct = totM ? Math.round(totDone * 100 / totM) : 0;

    var L = [];
    if (style === 'cast') {
      L.push('# ' + scopeTitle + ' · 解说口播稿');
      L.push('');
      L.push('各位观众，欢迎来到' + t.name + '。' + (sel ? '今天聚焦「' + sel.name + '」' : '本站共设 ' + stages.length + ' 个阶段'));
      L.push('参赛队伍 ' + (t.teams || []).length + ' 支，' + (sel ? tyName(sel) + '，当前状态：' + stTxt(sel) : '目前已完成 ' + doneStages + ' / ' + stages.length + ' 个阶段') + '，赛程进度 ' + totDone + ' / ' + totM + ' 场。');
      L.push('');
      if (champ) L.push('目前领跑的是 **' + champ.name + '**，紧随其后的是 ' + (topAll.slice(1).map(function (x) { return x.name; }).join('、') || '—') + '。');
      sInfos.forEach(function (si) {
        L.push('');
        L.push('## ' + si.s.name + '（' + tyName(si.s) + ' · ' + stTxt(si.s) + '）');
        L.push('这一阶段已经打了 ' + si.done + ' / ' + si.total + ' 场，' + (si.places.length
          ? '最终名次前三位是：' + si.places.slice(0, 3).join('、') + '。'
          : '还有 ' + si.ready + ' 场待录、' + si.pend + ' 场待定。'));
        if (si.places.length > 3) L.push('第 4 名及以后：' + si.places.slice(3, 8).join('、') + (si.places.length > 8 ? ' 等' : '') + '。');
      });
      if (highlights.length) { L.push(''); L.push('## 名场面'); highlights.forEach(function (h) { L.push('- ' + h.txt); }); }
      if (upsets.length) { L.push(''); L.push('冷门提醒：' + upsets.map(function (u) { return u.txt; }).join('；') + '。'); }
      if (nextM) {
        L.push('');
        L.push('## 接下来看什么');
        L.push('下一场待录：' + nextM.s.name + ' 第 ' + (nextM.m.round + 1) + ' 轮，' + tn(nextM.m.t1) + ' 对阵 ' + tn(nextM.m.t2) + '。');
      }
      if (totReady === 0) { L.push(''); L.push('当前没有待录场次，记得留意后续轮次的生成。'); }
      return L.join('\n');
    }
    if (style === 'brief') {
      L.push('# ' + scopeTitle + ' · 数据简报');
      L.push('');
      L.push('- 赛事规模：' + (t.teams || []).length + ' 支队伍 / ' + stages.length + ' 个阶段（已结束 ' + doneStages + ' 个）');
      L.push('- 赛程进度：' + totDone + ' / ' + totM + ' 场（' + pct + '%）；待录 ' + totReady + ' 场；待定 ' + totPend + ' 场');
      if (topAll.length) L.push('- 总排名前四：' + topAll.map(function (x) { return '#' + x.rank + ' ' + x.name; }).join(' · '));
      sInfos.forEach(function (si) {
        L.push('- [' + si.s.name + '] ' + tyName(si.s) + ' · ' + stTxt(si.s) + ' · ' + si.done + '/' + si.total + ' 场' +
          (si.places.length ? ' · 前三：' + si.places.slice(0, 3).join(' / ') : ''));
      });
      if (highlights.length) L.push('- 悬殊场次：' + highlights.map(function (h) { return h.txt; }).join('；'));
      if (closeOnes.length) L.push('- 胶着场次：' + closeOnes.map(function (h) { return h.txt; }).join('；'));
      if (upsets.length) L.push('- 种子爆冷：' + upsets.map(function (h) { return h.txt; }).join('；'));
      if (nextM) L.push('- 下一场：' + nextM.s.name + ' · ' + tn(nextM.m.t1) + ' vs ' + tn(nextM.m.t2));
      return L.join('\n');
    }
    if (style === 'chat') {
      L.push('【' + scopeTitle + ' · 赛况速报】');
      L.push('进度 ' + totDone + '/' + totM + ' 场' + (totReady ? '，待录 ' + totReady + ' 场' : '，暂无待录'));
      if (champ) L.push('当前第一：' + champ.name + '；前四：' + topAll.map(function (x) { return x.name; }).join('、'));
      sInfos.forEach(function (si) {
        if (si.places.length) L.push(si.s.name + ' 已结束：' + si.places.slice(0, 3).map(function (n, i) { return ['冠军', '亚军', '季军'][i] + ' ' + n; }).join('，'));
        else L.push(si.s.name + ' 进行中：' + si.done + '/' + si.total + ' 场');
      });
      if (highlights.length) L.push('比分亮点：' + highlights.slice(0, 2).map(function (h) { return h.txt; }).join(' / '));
      if (nextM) L.push('下一场：' + tn(nextM.m.t1) + ' vs ' + tn(nextM.m.t2));
      return L.join('\n');
    }
    // news（默认）：官方通稿
    L.push('# ' + scopeTitle + (sel ? ' 阶段战报' : ' 赛事战报'));
    L.push('');
    L.push('## 赛事概况');
    L.push(t.name + ' 共 ' + (t.teams || []).length + ' 支队伍参赛，设 ' + stages.length + ' 个阶段，' +
      '截至发稿时已完成 ' + totDone + ' / ' + totM + ' 场比赛（' + pct + '%），' + (totReady ? '尚有 ' + totReady + ' 场待录。' : '已无待录场次。'));
    if (topAll.length) {
      L.push('当前总排名前四为：' + topAll.map(function (x) { return '第 ' + x.rank + ' 名 ' + x.name; }).join('、') + '。');
    }
    L.push('');
    L.push('## 各阶段进展');
    sInfos.forEach(function (si) {
      L.push('### ' + si.s.name + '（' + tyName(si.s) + ' · ' + stTxt(si.s) + '）');
      L.push('- 赛程：' + si.done + ' / ' + si.total + ' 场已完赛' + (si.ready ? '，' + si.ready + ' 场待录' : '') + (si.pend ? '，' + si.pend + ' 场待定' : ''));
      if (si.places.length) {
        L.push('- 名次：' + si.places.slice(0, 3).map(function (n, i) { return '第 ' + (i + 1) + ' 名 ' + n; }).join('，') +
          (si.places.length > 3 ? '；第 4~' + Math.min(8, si.places.length) + ' 名：' + si.places.slice(3, 8).join('、') : ''));
      }
    });
    if (highlights.length || closeOnes.length || upsets.length) {
      L.push('');
      L.push('## 关键场次');
      highlights.forEach(function (h) { L.push('- 悬殊比分：' + h.txt + '（' + h.s.name + '）'); });
      closeOnes.forEach(function (h) { L.push('- 胶着对决：' + h.txt + '（' + h.s.name + '）'); });
      upsets.forEach(function (h) { L.push('- 爆冷：' + h.txt + '（' + h.s.name + '）'); });
    }
    L.push('');
    L.push('## 后续看点');
    if (nextM) {
      L.push('下一场待录场次为 ' + nextM.s.name + ' 第 ' + (nextM.m.round + 1) + ' 轮，' + tn(nextM.m.t1) + ' 对阵 ' + tn(nextM.m.t2) + '。' +
        (totReady > 1 ? '另有 ' + (totReady - 1) + ' 场待录。' : ''));
    } else if (totPend) {
      L.push('当前有 ' + totPend + ' 场对阵等待前置结果确定。');
    } else if (totM && totDone >= totM) {
      L.push('本范围全部场次已结束，名次与数据已封存。');
    } else {
      L.push('暂无待录场次，后续进展请留意赛程页面。');
    }
    return L.join('\n');
  }

  /* ---------- 赛制实验室（纯内存蒙特卡洛：同一队伍数下对比候选赛制） ----------
     formats: ['single','double','rr','swiss','bridge']，trials 次随机模拟。
     随机模型：种子越靠前越强，单场强队胜率 = 0.5 + 0.6*(种子差/(N-1))（上限 ~0.85）；非淘汰赛 15% 平局。
     指标：平均场次 / 平均推进波次 / 平均每队打场 / 热门（种子靠前者）胜率 / 爆冷率 / 头号种子夺冠率 / 前4种子夺冠率。 */
  function simulateFmt(fmt, n, trials) {
    var agg = { name: fmt.name, matches: 0, waves: 0, decisive: 0, favWin: 0, top1: 0, top4: 0, ok: 0, fail: 0, perTeamLoad: {} };
    for (var tr = 0; tr < trials; tr++) {
      var teams = [];
      for (var i = 0; i < n; i++) teams.push({ id: 'sim' + (i + 1), name: '种子' + (i + 1), seed: i + 1 });
      var tSim = { id: 'lab', name: 'lab', teams: teams, stages: [] };
      var def = { name: 'lab', type: fmt.type, kind: 'final', src: { mode: 'all' }, bo: fmt.bo || 3,
        config: Object.assign({}, fmt.config) };
      if (fmt.lab) def.lab = 1;
      var st = Stage.create(tSim, def);
      if (fmt.lab) st.lab = 1;
      try { Stage.start(tSim, st); } catch (e) { agg.fail++; continue; }
      var guard = 0, waves = 0;
      while (guard++ < 600) {
        var ready = st.matches.filter(function (m) { return m.status === 'ready'; });
        if (!ready.length) break;
        waves++;
        ready.forEach(function (m) {
          if (!m.t1 || !m.t2) return;
          var i1 = parseInt(String(m.t1).replace('sim', ''), 10) || 1;
          var i2 = parseInt(String(m.t2).replace('sim', ''), 10) || 1;
          var p1 = 0.5 + 0.6 * (i2 - i1) / Math.max(1, n - 1);
          p1 = Math.max(0.15, Math.min(0.85, p1));
          var isElim = st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad' || st.type === 'bridge' || st.lab === 1;
          if (!isElim && Math.random() < 0.15) {
            m.sa = 1; m.sb = 1; m.status = 'done'; return;
          }
          var firstWins = Math.random() < p1;
          m.sa = firstWins ? 3 : Math.floor(Math.random() * 2);
          m.sb = firstWins ? Math.floor(Math.random() * 2) : 3;
          m.status = 'done';
          if (m.sa === m.sb) { m.sa = 3; m.sb = 2; } // 保底分胜负（避免淘汰赛平局）
          agg.decisive++;
          agg.perTeamLoad[m.t1] = (agg.perTeamLoad[m.t1] || 0) + 1;
          agg.perTeamLoad[m.t2] = (agg.perTeamLoad[m.t2] || 0) + 1;
          var fav = i1 < i2 ? 1 : 2;
          var winSide = m.sa > m.sb ? 1 : 2;
          if (winSide === fav) agg.favWin++;
        });
        FT.resolve(st.matches, st);
        Stage.afterChange(st);
      }
      var played = st.matches.filter(function (m) { return m.status === 'done'; }).length;
      agg.matches += played;
      agg.waves += waves;
      var pl = null;
      try { pl = FT.placements(st); } catch (e) { pl = null; }
      var champ = pl && pl.length ? pl[0] : null;
      if (champ) {
        var idx = parseInt(String(champ).replace('sim', ''), 10);
        if (idx >= 1 && idx <= n) {
          agg.ok++;
          if (idx === 1) agg.top1++;
          if (idx <= 4) agg.top4++;
        }
      }
    }
    var doneN = Math.max(1, agg.ok);
    var minLoad = 1e9, maxLoad = 0;
    for (var s = 1; s <= n; s++) {
      var ld = agg.perTeamLoad['sim' + s] || 0;
      if (ld < minLoad) minLoad = ld;
      if (ld > maxLoad) maxLoad = ld;
    }
    return {
      name: fmt.name,
      matches: Math.round(10 * agg.matches / doneN) / 10,
      perTeam: Math.round(100 * agg.matches / doneN / n) / 100,
      waves: Math.round(10 * agg.waves / doneN) / 10,
      favRate: agg.decisive ? Math.round(1000 * agg.favWin / agg.decisive) / 10 : 0,
      upsetRate: agg.decisive ? Math.round(1000 * (agg.decisive - agg.favWin) / agg.decisive) / 10 : 0,
      top1Rate: Math.round(1000 * agg.top1 / doneN) / 10,
      top4Rate: Math.round(1000 * agg.top4 / doneN) / 10,
      loadSpread: Math.round(10 * (maxLoad - minLoad) / doneN) / 10,
      trials: doneN, fail: agg.fail
    };
  }
  function formatLab(n, trials, formats) {
    n = Math.max(4, Math.min(32, parseInt(n, 10) || 8));
    trials = Math.max(10, Math.min(500, parseInt(trials, 10) || 100));
    var FMTS = {
      single: { name: '单败淘汰', type: 'single', bo: 3, config: { groups: 1 } },
      double: { name: '双败淘汰', type: 'double', bo: 3, config: { groups: 1 } },
      rr: { name: '单循环', type: 'rr', bo: 3, config: { groups: 1 } },
      swiss: { name: '瑞士轮', type: 'swiss', bo: 3, config: { groups: 1, rounds: Math.max(3, Math.min(7, Math.ceil(Math.log(n) / Math.log(2)))) } },
      bridge: { name: '全员名次排定', type: 'bridge', bo: 3, config: { groups: 1, bridgeMain: 'single' } }
    };
    var keys = (formats && formats.length ? formats : ['single', 'double', 'rr', 'swiss', 'bridge']).filter(function (k) { return FMTS[k]; });
    var out = keys.map(function (k) { return Object.assign({ key: k }, simulateFmt(FMTS[k], n, trials)); });
    return { n: n, trials: trials, rows: out };
  }
  /* 新点子1：标准双败 vs 实验室自定义入口，同随机模型对比公平性
     tids: 当前阶段按种子序的队伍 id 数组；entries 用其中的 id，内部映射为 sim1..simN */
  function labCompare(entries, dropOrder, tids, trials) {
    tids = Array.isArray(tids) ? tids : [];
    var n = Math.max(4, Math.min(10, tids.length || 6));
    trials = Math.max(10, Math.min(300, parseInt(trials, 10) || 100));
    var simEntries = {};
    Object.keys(entries || {}).forEach(function (k) {
      var idx = tids.indexOf(entries[k]);
      if (idx >= 0 && idx < n) simEntries[k] = 'sim' + (idx + 1);
    });
    var cfg = Object.assign({}, Stage.defaultConfig('double'), {
      labMode: 'entries', labEntries: simEntries, labDropOrder: dropOrder || 'seq'
    });
    var std = simulateFmt({ name: '标准双败', type: 'double', bo: 3, config: Stage.defaultConfig('double') }, n, trials);
    var cus = simulateFmt({ name: '自定义入口', type: 'double', bo: 3, lab: 1, config: cfg }, n, trials);
    return { n: n, trials: trials, rows: [std, cus] };
  }

  return {
    parseBatchScores: parseBatchScores, hashSeed: hashSeed, mulberry32: mulberry32, drawGroups: drawGroups,
    guessStats: guessStats, diffArchives: diffArchives, posterHTML: posterHTML, scriptFactory: scriptFactory,
    formatLab: formatLab, labCompare: labCompare
  };
})();
