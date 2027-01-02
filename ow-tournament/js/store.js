/* ============================================================
 * 赛事模拟器 · store.js —— 本地存储与多开同步
 *   - localStorage 持久化（key: ow-tournament-v1）
 *   - 多窗口：storage 事件 + BroadcastChannel + 焦点重读
 *   - JSON 导入 / 导出
 * ============================================================ */
var Store = (function () {
  var KEY = 'ow-tournament-v1';
  var db = null;
  var onChange = null; // UI 订阅：远端变更时回调
  var bc = null;
  var viewer = false;  // 只读共享模式：不读写 localStorage
  var recorder = false; // 协作录分模式：同样不写本机库，但允许通过共享通道提交比分

  function blank() {
    return { v: 1, rev: 0, tournaments: {}, order: [], leagues: {}, aliases: {} };
  }

  function valid(o) {
    return !!(o && typeof o === 'object' && o.v === 1 && o.tournaments && typeof o.tournaments === 'object' && Array.isArray(o.order));
  }

  /* 旧版「复活赛 / 外卡池」是独立赛制 type='revive'；V1.1.20 起迁到阶段类型 kind='revive'，
     赛制由 config.reviveType 转为 st.type。加载/导入时静默迁移，旧赛事零损失。 */
  function normalizeLegacy(o) {
    if (!o || typeof o !== 'object') return o;
    var containers = [o.tournaments, o.db && o.db.tournaments];
    if (o.one) containers.push({ _one: o.one });
    containers.forEach(function (ts) {
      if (!ts || typeof ts !== 'object') return;
      Object.keys(ts).forEach(function (k) {
        var t = ts[k];
        if (!t || !Array.isArray(t.stages)) return;
        t.stages.forEach(function (s) {
          if (!s || s.type !== 'revive') return;
          s.kind = 'revive';
          var cfg = s.config || (s.config = {});
          var rt = cfg.reviveType;
          s.type = (rt === 'rr' || rt === 'bridge') ? rt : 'single';
          if (!Array.isArray(cfg.reviveSlots)) cfg.reviveSlots = [];
          if (!cfg.wildcard) cfg.wildcard = 2;
          if (cfg.targetSid == null) cfg.targetSid = '';
        });
      });
    });
    return o;
  }

  function load() {
    viewer = false;
    var raw = null;
    try { raw = window.localStorage.getItem(KEY); } catch (e) { raw = null; }
    if (raw) {
      try {
        var o = normalizeLegacy(JSON.parse(raw));
        if (valid(o)) { db = o; return db; }
      } catch (e) { /* 坏数据 → 重置 */ }
    }
    db = blank();
    return db;
  }

  function save() {
    if (!db || viewer) return; // 只读共享：绝不写盘、不广播
    db.rev = (db.rev || 0) + 1;
    try { window.localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* 隐私模式等 */ }
    try { if (bc) bc.postMessage({ rev: db.rev }); } catch (e) { /* ignore */ }
  }

  /* 只读共享：注入单赛事快照（纯内存，不落到本机赛事库） */
  function setViewerSnapshot(snap, opts) {
    viewer = true;
    recorder = !!(opts && opts.recorder);
    snap = normalizeLegacy(snap);
    if (valid(snap)) {
      db = snap;
      db.order = Object.keys(db.tournaments); // 只展示共享的那一场
    } else db = blank();
  }
  function isViewer() { return viewer; }
  function isRecorder() { return recorder; }

  /* 协作日志回滚：按房主保存的赛前整赛事快照还原（仅房主本机调用） */
  function restoreTournament(obj) {
    if (viewer || !obj || !obj.id) return false;
    if (!db.tournaments[obj.id]) db.order.push(obj.id);
    db.tournaments[obj.id] = obj;
    save();
    return true;
  }

  /* 远端（其他窗口）变更 → 采纳并通知 UI */
  function adopt() {
    var raw = null;
    try { raw = window.localStorage.getItem(KEY); } catch (e) { return; }
    if (!raw) return;
    try {
      var o = normalizeLegacy(JSON.parse(raw));
      if (valid(o) && (o.rev || 0) > (db.rev || 0)) {
        db = o;
        if (onChange) onChange();
      }
    } catch (e) { /* ignore */ }
  }

  function initSync(cb) {
    onChange = cb;
    if (typeof window === 'undefined') return;
    try {
      window.addEventListener('storage', function (e) { if (e.key === KEY || e.key == null) adopt(); });
    } catch (e) { /* ignore */ }
    try {
      bc = new BroadcastChannel(KEY);
      bc.onmessage = function () { adopt(); };
    } catch (e) { bc = null; }
    try {
      window.addEventListener('focus', adopt);
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) adopt();
      });
    } catch (e) { /* ignore */ }
  }

  /* ---------------- 赛事 CRUD ---------------- */
  function list() {
    if (!db) return [];
    return db.order.map(function (id) { return db.tournaments[id]; })
      .filter(Boolean)
      .sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
  }

  function get(id) { return db && db.tournaments[id] ? db.tournaments[id] : null; }

  function create(name, teams) {
    if (viewer) return null;
    var t = {
      id: UT.uid('t'),
      name: name || '未命名赛事',
      teams: (teams || []).map(function (n, i) {
        return typeof n === 'string' ? { id: UT.uid('tm'), name: n, seed: i + 1 } : n;
      }),
      stages: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    db.tournaments[t.id] = t;
    db.order.push(t.id);
    save();
    return t;
  }

  function touch(t) {
    if (viewer) return;
    t.updatedAt = Date.now();
    save();
  }

  function remove(id) {
    if (viewer || !db.tournaments[id]) return;
    delete db.tournaments[id];
    db.order = db.order.filter(function (x) { return x !== id; });
    save();
  }

  /* ---------------- 队名别名（别名→主名 的映射，随整库保存/导出/合并） ---------------- */
  function aliases() {
    if (!db) return {};
    if (!db.aliases || typeof db.aliases !== 'object' || Array.isArray(db.aliases)) db.aliases = {};
    return db.aliases;
  }
  function aliasOf(name) {
    var a = aliases(), cur = String(name == null ? '' : name), guard = 0;
    while (a[cur] && a[cur] !== cur && guard++ < 20) cur = a[cur];
    return cur;
  }
  function aliasGroup(name) {
    var canonical = aliasOf(name), out = [canonical];
    Object.keys(aliases()).forEach(function (k) {
      if (k !== canonical && aliasOf(k) === canonical && out.indexOf(k) < 0) out.push(k);
    });
    return out;
  }
  function setAlias(aliasName, canonical) {
    aliasName = String(aliasName == null ? '' : aliasName).trim();
    canonical = String(canonical == null ? '' : canonical).trim();
    if (!aliasName || !canonical) return false;
    var can = aliasOf(canonical);
    if (aliasName === can) return false;
    if (aliasOf(aliasName) === can) return false;
    if (aliasName === aliasOf(canonical)) return false;
    var a = aliases();
    // 若别名的链条经过被指向者会成环 → 拒绝（保护）
    var probe = can, guard = 0;
    while (probe && guard++ < 20) { if (probe === aliasName) return false; probe = a[probe]; }
    Object.keys(a).forEach(function (k) { if (a[k] === aliasName && k !== aliasName) a[k] = can; });
    a[aliasName] = can;
    save();
    return true;
  }
  function removeAlias(aliasName) {
    var a = aliases();
    if (!a[aliasName]) return false;
    delete a[aliasName];
    save();
    return true;
  }

  /* ---------------- 导入 / 导出 ---------------- */
  /* 全局界面偏好独立存于 ow-tournament-ui-v1；整库备份自带、单赛事导出不带 */
  var UIKEY = 'ow-tournament-ui-v1';
  function readUiPrefs() {
    try { return JSON.parse(window.localStorage.getItem(UIKEY) || 'null'); }
    catch (e) { return null; }
  }
  function writeUiPrefs(o) {
    try { window.localStorage.setItem(UIKEY, JSON.stringify(o)); } catch (e) { /* 忽略 */ }
  }

  function exportAll() {
    return JSON.stringify({ app: 'ow-tournament', v: 1, exportedAt: Date.now(), db: db, uiPrefs: readUiPrefs() }, null, 2);
  }

  function exportOne(t) {
    return JSON.stringify({ app: 'ow-tournament', v: 1, exportedAt: Date.now(), one: t }, null, 2);
  }

  /* ---------------- 导入校验（给出具体原因，而不是笼统失败） ---------------- */
  function validateTournament(t, path) {
    path = path || '赛事';
    if (!t || typeof t !== 'object' || Array.isArray(t)) return path + '不是对象';
    if (typeof t.name !== 'string' || !t.name.trim()) return path + '缺少名称 name';
    if (!Array.isArray(t.teams)) return path + '缺少 teams 数组';
    for (var i = 0; i < t.teams.length; i++) {
      var tm = t.teams[i];
      if (!tm || typeof tm !== 'object' || typeof tm.id !== 'string' || typeof tm.name !== 'string') {
        return path + '的第 ' + (i + 1) + ' 支队伍缺少 id/name';
      }
    }
    if (!Array.isArray(t.stages)) return path + '缺少 stages 数组';
    var TYPES = { rr: 1, swiss: 1, single: 1, double: 1, triple: 1, quad: 1, swissko: 1, ladder: 1, king: 1, crossover: 1, bridge: 1, revive: 1 };
    for (var j = 0; j < t.stages.length; j++) {
      var s = t.stages[j];
      var where = path + '的第 ' + (j + 1) + ' 个阶段';
      if (!s || typeof s !== 'object') return where + '不是对象';
      if (typeof s.id !== 'string' || !s.id) return where + '缺少 id';
      if (typeof s.name !== 'string') return where + '缺少 name';
      if (!TYPES[s.type]) return where + '的赛制 type 无法识别：' + s.type;
      if (!Array.isArray(s.matches)) return where + '缺少 matches 数组';
      if (!Array.isArray(s.teamIds)) return where + '缺少 teamIds 数组';
      // 块内子阶段 src=null（由大阶段统一分配）——合法结构，放宽导入（修复：大阶段赛事导出后无法导入）
      if (s.src !== null && (typeof s.src !== 'object' || Array.isArray(s.src))) return where + '缺少 src（参赛来源）';
      if (!s.config || typeof s.config !== 'object') return where + '缺少 config（赛制参数）';
      for (var k = 0; k < s.matches.length; k++) {
        var m = s.matches[k];
        if (!m || typeof m !== 'object' || typeof m.id !== 'string' || typeof m.stage !== 'string') {
          return where + '的第 ' + (k + 1) + ' 场比赛数据不完整（需要 id/stage）';
        }
      }
    }
    return null;
  }

  function importText(text, opts) {
    if (viewer) throw new Error('只读共享模式不能导入数据');
    opts = opts || {};
    var dbMode = opts.dbMode || 'replace'; // replace=整库覆盖 / uiOnly=仅全局设置 / merge=仅新增不覆盖同名赛事
    var o;
    try {
      o = JSON.parse(text);
    } catch (e) {
      throw new Error('JSON 解析失败：' + e.message);
    }
    if (!o || typeof o !== 'object') throw new Error('文件内容不是有效的 JSON 对象');
    normalizeLegacy(o);
    var t = null;
    if (o.one) {
      var err = validateTournament(o.one, '单赛事数据');
      if (err) throw new Error(err);
      t = o.one;
      if (!Array.isArray(t.order)) { /* 兼容：无需 order */ }
      t.id = UT.uid('t'); // 防碰撞
      t.updatedAt = Date.now();
      if (db.tournaments[t.id]) t.id = UT.uid('t');
      db.tournaments[t.id] = t;
      db.order.push(t.id);
      save();
      return t;
    }
    if (o.db) {
      var d = o.db;
      if (!d || typeof d !== 'object' || typeof d.tournaments !== 'object' || !Array.isArray(d.order)) {
        throw new Error('整库数据结构不正确：需要 db.tournaments（对象）与 db.order（数组）');
      }
      var ids = Object.keys(d.tournaments);
      for (var i = 0; i < ids.length; i++) {
        var e2 = validateTournament(d.tournaments[ids[i]], '整库第 ' + (i + 1) + ' 个赛事');
        if (e2) throw new Error(e2);
      }
      if (dbMode === 'uiOnly') {
        if (o.uiPrefs && typeof o.uiPrefs === 'object' && !Array.isArray(o.uiPrefs)) writeUiPrefs(o.uiPrefs);
        return { uiOnly: true };
      }
      if (dbMode === 'merge') {
        var names = {}, added = 0, skipped = 0;
        Object.keys(db.tournaments || {}).forEach(function (k) {
          if (db.tournaments[k] && db.tournaments[k].name) names[db.tournaments[k].name] = 1;
        });
        var order = Array.isArray(d.order) ? d.order : ids;
        for (var mi = 0; mi < order.length; mi++) {
          var src = d.tournaments[order[mi]];
          if (!src) continue;
          if (names[src.name]) { skipped++; continue; }
          var nid = db.tournaments[order[mi]] ? UT.uid('t') : order[mi];
          var cp = JSON.parse(JSON.stringify(src));
          cp.id = nid; cp.updatedAt = Date.now();
          db.tournaments[nid] = cp;
          db.order.push(nid);
          names[cp.name] = 1;
          added++;
        }
        // 联赛数据随整库合并：本地没有的联赛直接带入（同 id 不覆盖）
        if (d.leagues && typeof d.leagues === 'object' && !Array.isArray(d.leagues)) {
          if (!db.leagues || typeof db.leagues !== 'object' || Array.isArray(db.leagues)) db.leagues = {};
          Object.keys(d.leagues).forEach(function (lk) {
            if (!db.leagues[lk] && d.leagues[lk]) db.leagues[lk] = d.leagues[lk];
          });
        }
        // 队名别名（别名→主名）：本地未记录的别名一并带入
        if (d.aliases && typeof d.aliases === 'object' && !Array.isArray(d.aliases)) {
          var alM = aliases();
          Object.keys(d.aliases).forEach(function (ak) {
            if (!alM[ak] && typeof d.aliases[ak] === 'string' && d.aliases[ak]) alM[ak] = d.aliases[ak];
          });
        }
        save();
        return { merge: true, added: added, skipped: skipped };
      }
      db = { v: 1, rev: d.rev || 0, tournaments: d.tournaments,
        order: d.order.filter(function (id0) { return !!d.tournaments[id0]; }),
        leagues: (d.leagues && typeof d.leagues === 'object' && !Array.isArray(d.leagues)) ? d.leagues : {},
        aliases: (d.aliases && typeof d.aliases === 'object' && !Array.isArray(d.aliases)) ? d.aliases : {} };
      save();
      // 整库导入默认一并恢复全局界面设置（旧版备份无 uiPrefs 时保持本机不变）
      if (o.uiPrefs && typeof o.uiPrefs === 'object' && !Array.isArray(o.uiPrefs)) writeUiPrefs(o.uiPrefs);
      return null; // 整库替换
    }
    throw new Error('文件格式不正确：找不到「one」（单赛事导出）或「db」（整库导出）字段');
  }

  /* 导入前只读核对：解析并校验，列出整库覆盖时的赛事/逐场比分差异（不写库） */
  function previewImport(text) {
    var o;
    try { o = JSON.parse(text); } catch (e) { return { err: 'JSON 解析失败：' + e.message }; }
    if (!o || typeof o !== 'object') return { err: '文件内容不是有效的 JSON 对象' };
    if (o.one) {
      var e1 = validateTournament(o.one, '单赛事数据');
      if (e1) return { err: e1 };
      return { kind: 'one', conflict: false, lines: ['单赛事「' + o.one.name + '」将作为新赛事追加，不覆盖现有数据。'] };
    }
    if (o.db) {
      var d = o.db;
      if (!d || typeof d !== 'object' || typeof d.tournaments !== 'object' || !Array.isArray(d.order)) {
        return { err: '整库数据结构不正确：需要 db.tournaments（对象）与 db.order（数组）' };
      }
      var ids = Object.keys(d.tournaments);
      for (var i = 0; i < ids.length; i++) {
        var e2 = validateTournament(d.tournaments[ids[i]], '整库第 ' + (i + 1) + ' 个赛事');
        if (e2) return { err: e2 };
      }
      var cur = db.tournaments || {}, lines = [], conflict = false;
      var added = [], removed = [], changed = [];
      ids.forEach(function (id) {
        if (!cur[id]) { added.push(d.tournaments[id].name); return; }
        var oldT = cur[id], newT = d.tournaments[id], diffs = [];
        (newT.stages || []).forEach(function (ns) {
          var os = (oldT.stages || []).find(function (x) { return x.id === ns.id; });
          if (!os) { diffs.push('新增阶段「' + (ns.name || ns.id) + '」'); return; }
          (ns.matches || []).forEach(function (nm) {
            var om = (os.matches || []).find(function (x) { return x.id === nm.id; });
            var sa = om ? (om.sa == null ? '—' : om.sa) + ':' + (om.sb == null ? '—' : om.sb) : '无此场';
            var sb = (nm.sa == null ? '—' : nm.sa) + ':' + (nm.sb == null ? '—' : nm.sb);
            if (sa !== sb) diffs.push('「' + (ns.name || ns.id) + '」第 ' + ((nm.round || 0) + 1) + ' 轮：' + sa + ' → ' + sb);
          });
          (os.matches || []).forEach(function (om) {
            if (!(ns.matches || []).some(function (x) { return x.id === om.id; })) diffs.push('「' + (ns.name || ns.id) + '」删除 1 场');
          });
        });
        if (oldT.name !== newT.name) diffs.push('赛事更名「' + oldT.name + '」→「' + newT.name + '」');
        if (diffs.length) { conflict = true; changed.push({ name: newT.name, diffs: diffs }); }
      });
      Object.keys(cur).forEach(function (id) { if (!d.tournaments[id]) removed.push(cur[id].name); });
      if (removed.length) conflict = true;
      lines.push('整库导入：现有 ' + Object.keys(cur).length + ' 个赛事 → 导入后 ' + ids.length + ' 个赛事。');
      if (added.length) lines.push('新增赛事（' + added.length + '）：' + added.join('、'));
      if (removed.length) lines.push('将被移除的赛事（' + removed.length + '）：' + removed.join('、') + '（本机有、导入文件无）');
      changed.forEach(function (c) {
        lines.push('赛事「' + c.name + '」有 ' + c.diffs.length + ' 处差异：');
        c.diffs.slice(0, 30).forEach(function (x) { lines.push('  · ' + x); });
        if (c.diffs.length > 30) lines.push('  · …其余 ' + (c.diffs.length - 30) + ' 处省略');
      });
      if (!conflict) lines.push('与本机现有赛事完全一致，无覆盖差异。');
      return { kind: 'db', conflict: conflict, lines: lines };
    }
    return { err: '文件格式不正确：找不到「one」（单赛事导出）或「db」（整库导出）字段' };
  }

  function clearAll() {
    db = blank();
    save();
  }

  /* ---------------- 示例赛事 ---------------- */
  function makeSample() {
    var names = ['龙之队', '休斯泰坦', '首尔王朝', '伦敦喷火', '旧金山震动', '费城融合',
      '达拉斯燃料', '纽约九人', '波士顿崛起', '洛杉矶角斗', '巴黎圣焰', '多伦多成像'];
    var t = create('示例：邀请赛', names);
    var s1 = {
      id: UT.uid('s'), name: '小组赛（循环）', type: 'rr', bo: 3,
      config: { groups: 3, double: false, winPts: 2 },
      src: { mode: 'all', n: 4, perGroup: 2 },
      teamIds: t.teams.map(function (x) { return x.id; }),
      groups: null, matches: [], status: 'draft', createdAt: Date.now()
    };
    t.stages.push(s1);
    return t;
  }

  return {
    KEY: KEY,
    load: load, save: save, initSync: initSync,
    list: list, get: get, create: create, touch: touch, remove: remove,
    exportAll: exportAll, exportOne: exportOne, importText: importText, previewImport: previewImport,
    setViewerSnapshot: setViewerSnapshot, isViewer: isViewer, isRecorder: isRecorder,
    restoreTournament: restoreTournament, raw: function () { return db; },
    aliases: aliases, aliasOf: aliasOf, aliasGroup: aliasGroup, setAlias: setAlias, removeAlias: removeAlias,
    clearAll: clearAll, makeSample: makeSample,
    get db() { return db; }
  };
})();
