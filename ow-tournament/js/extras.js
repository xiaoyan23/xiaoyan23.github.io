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
  function guessStats(matches, guesses) {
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
      return { name: g.name || '匿名观众', correct: c, total: total };
    }).sort(function (a, b) { return b.correct - a.correct || b.total - a.total; });
    return { counts: counts, champ: champ, total: valid.length, hits: hits };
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

  return {
    parseBatchScores: parseBatchScores, hashSeed: hashSeed, mulberry32: mulberry32, drawGroups: drawGroups,
    guessStats: guessStats, diffArchives: diffArchives, posterHTML: posterHTML
  };
})();
