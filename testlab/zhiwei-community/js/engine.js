/* 知未社区 · 本地引擎（纯函数，无 DOM 依赖；可在浏览器 / Node 里直接跑）
   负责：日历与周期、官方动作队列、结算落盘（销量滚动 / 首销 / 清库下架）、读数（口碑 / 热度 / 排名）、Markdown 导出。 */
(function (root) {
  var ARCH = root.ZW_ARCH || (typeof require === 'function' ? require('./data-archives.js') && root.ZW_ARCH : null);
  if (!ARCH && typeof require === 'function') { require('./data-archives.js'); ARCH = root.ZW_ARCH; }

  var WEEKS_PER_MONTH = 10;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function round(v) { return Math.round(v); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // ---------- 日历 ----------
  function calIdx(c) { return (c.y * 12 + c.m) * WEEKS_PER_MONTH + c.w; }
  function calLabel(c) { return c.y + '年' + c.m + '月第' + c.w + '周'; }
  function nextCal(c) {
    var n = { y: c.y, m: c.m, w: c.w + 1 };
    if (n.w > WEEKS_PER_MONTH) { n.w = 1; n.m++; }
    if (n.m > 12) { n.m = 1; n.y++; }
    return n;
  }
  function labelToCal(label) {
    var m = /^(\d{1,2})年(\d{1,2})月第(\d{1,2})周$/.exec(String(label || '').trim());
    if (!m) return null;
    return { y: +m[1], m: +m[2], w: +m[3] };
  }
  function idxToCal(idx) {
    var w = idx % WEEKS_PER_MONTH; if (w === 0) w = WEEKS_PER_MONTH;
    var rest = Math.floor((idx - w) / WEEKS_PER_MONTH);
    var m = rest % 12; if (m === 0) m = 12;
    var y = Math.floor((rest - m) / 12);
    return { y: y, m: m, w: w };
  }
  // 现实参考见底：2027 年 1 月第 1 周起（可被数据包的 horizon 往后推）
  var HORIZON_IDX = calIdx({ y: 27, m: 1, w: 1 });

  // ---------- 数据包叠加层（友商 / 芯片 / 规则 / 终点；来自存档 world.pack） ----------
  var EXTRA = { competitors: [], chipsBuy: [], chipsSelf: [], rules: [], horizonIdx: null, horizonLabel: '', name: '', version: '' };
  function syncPack(state) {
    EXTRA.competitors = []; EXTRA.chipsBuy = []; EXTRA.chipsSelf = []; EXTRA.rules = [];
    EXTRA.horizonIdx = null; EXTRA.horizonLabel = ''; EXTRA.name = ''; EXTRA.version = '';
    var p = state && state.world && state.world.pack;
    if (!p || typeof p !== 'object') return EXTRA;
    (p.competitors || []).forEach(function (c) {
      if (c && c.name && Number(c.price) > 0) EXTRA.competitors.push({ name: String(c.name), price: Number(c.price), chip: String(c.chip || '未知芯片'), pct: Number(c.pct) || 0, tag: String(c.tag || '数据包') });
    });
    (p.chipsBuy || []).forEach(function (c) { if (c && c[0] && Number(c[1]) > 0) EXTRA.chipsBuy.push([String(c[0]), Number(c[1])]); });
    (p.chipsSelf || []).forEach(function (c) { if (c && c[0] && Number(c[1]) > 0) EXTRA.chipsSelf.push([String(c[0]), Number(c[1])]); });
    (p.rules || []).forEach(function (r) { if (String(r == null ? '' : r).trim()) EXTRA.rules.push(String(r).trim()); });
    if (p.horizonLabel) { var hc = labelToCal(p.horizonLabel); if (hc) { EXTRA.horizonIdx = calIdx(hc); EXTRA.horizonLabel = p.horizonLabel; } }
    EXTRA.name = String(p.name || ''); EXTRA.version = String(p.version || '');
    return EXTRA;
  }
  function getExtras() { return EXTRA; }
  function allComps() { return ARCH.COMPETITORS.concat(EXTRA.competitors); }
  function allChipsSelf() { return ARCH.CHIPS_SELF.concat(EXTRA.chipsSelf); }
  function allChipsBuy() { return ARCH.CHIPS_BUY.concat(EXTRA.chipsBuy); }
  function horizonIdx() { return EXTRA.horizonIdx != null ? EXTRA.horizonIdx : HORIZON_IDX; }
  function horizonLabel() { return calLabel(idxToCal(horizonIdx())); }
  function isHorizon(c) { return calIdx(c) >= horizonIdx(); }

  function packTemplate(state) {
    syncPack(state);
    var w = (state && state.world) || defaultWorld();
    return {
      schema: 'zhiwei-community-pack/1',
      name: EXTRA.name || '我的数据包',
      version: EXTRA.version || '1.0',
      updatedAt: new Date().toISOString().slice(0, 10),
      horizon: EXTRA.horizonLabel || horizonLabel(),
      competitors: EXTRA.competitors.slice(),
      chipsBuy: EXTRA.chipsBuy.slice(),
      chipsSelf: EXTRA.chipsSelf.slice(),
      rules: EXTRA.rules.slice(),
      world: { company: w.company, brands: w.brands, levels: w.levels, anchorName: w.anchorName, anchorPct: w.anchorPct },
      examples: {
        competitors: [{ name: '示例友商 A1', price: 1999, chip: '示例芯片', pct: 150, tag: '性能' }],
        chipsBuy: [['示例外购芯片', 120]],
        chipsSelf: [['示例知芯', 500]],
        rules: ['在这里写一条自定义规则，导入后会追加到档案的规则列表'],
        horizon: '把 horizon 改成更晚的日期（如 28年1月第1周）可把友商参考终点往后推；早于 2027年1月第1周 会被拒绝；world 仅作当前设定记录，导入不改当前世界'
      }
    };
  }
  function validatePack(obj) {
    var errors = [];
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['不是有效的 JSON 对象'] };
    if (obj.schema && String(obj.schema).indexOf('zhiwei-community-pack') !== 0) errors.push('schema 不认识：' + obj.schema);
    var out = { name: String(obj.name || '数据包').slice(0, 40), version: String(obj.version || '1.0').slice(0, 16), competitors: [], chipsBuy: [], chipsSelf: [], rules: [], horizonLabel: '' };
    if (obj.competitors != null) {
      if (!Array.isArray(obj.competitors)) errors.push('competitors 必须是数组');
      else obj.competitors.forEach(function (c, i) {
        if (!c || typeof c !== 'object') { errors.push('competitors[' + i + '] 不是对象'); return; }
        var nm = String(c.name || '').trim();
        if (!nm) { errors.push('competitors[' + i + '] 缺少 name'); return; }
        var pr = Number(c.price), pc = Number(c.pct);
        if (!(pr > 0)) { errors.push('competitors[' + i + ']（' + nm + '）price 必须大于 0'); return; }
        if (!(pc > 0)) { errors.push('competitors[' + i + ']（' + nm + '）pct 必须大于 0'); return; }
        out.competitors.push({ name: nm, price: round(pr), chip: String(c.chip || '未知芯片').trim(), pct: pc, tag: String(c.tag || '数据包').trim() });
      });
    }
    function pairs(arr, label) {
      var res = [];
      if (arr == null) return res;
      if (!Array.isArray(arr)) { errors.push(label + ' 必须是数组'); return res; }
      arr.forEach(function (c, i) {
        if (!Array.isArray(c) || !c[0] || !(Number(c[1]) > 0)) { errors.push(label + '[' + i + '] 需为 [名称, 百分比]'); return; }
        res.push([String(c[0]).trim(), Number(c[1])]);
      });
      return res;
    }
    out.chipsBuy = pairs(obj.chipsBuy, 'chipsBuy');
    out.chipsSelf = pairs(obj.chipsSelf, 'chipsSelf');
    if (obj.rules != null) {
      if (!Array.isArray(obj.rules)) errors.push('rules 必须是字符串数组');
      else obj.rules.forEach(function (r) { var s = String(r == null ? '' : r).trim(); if (s) out.rules.push(s.slice(0, 200)); });
    }
    if (obj.horizon != null && String(obj.horizon).trim()) {
      var hc = labelToCal(String(obj.horizon).trim());
      if (!hc || hc.w < 1 || hc.w > WEEKS_PER_MONTH || hc.m < 1 || hc.m > 12) errors.push('horizon 格式应为 "28年1月第1周" 这类日期');
      else if (calIdx(hc) < HORIZON_IDX) errors.push('horizon 不能早于 2027年1月第1周');
      else out.horizonLabel = String(obj.horizon).trim();
    }
    if (errors.length) return { ok: false, errors: errors.slice(0, 6), totalErrors: errors.length };
    return { ok: true, errors: [], pack: out };
  }
  function importPack(state, obj) {
    var v = validatePack(obj);
    if (!v.ok) return v;
    var p = state.world.pack || { name: '', version: '', competitors: [], chipsBuy: [], chipsSelf: [], rules: [], horizonLabel: '' };
    p.competitors = p.competitors || []; p.chipsBuy = p.chipsBuy || []; p.chipsSelf = p.chipsSelf || []; p.rules = p.rules || [];
    var np = v.pack, added = { competitors: 0, chipsBuy: 0, chipsSelf: 0, rules: 0, updated: 0 };
    if (np.name) p.name = np.name;
    if (np.version) p.version = np.version;
    np.competitors.forEach(function (c) {
      var i = -1; for (var k = 0; k < p.competitors.length; k++) if (p.competitors[k].name === c.name) { i = k; break; }
      if (i >= 0) { p.competitors[i] = c; added.updated++; } else { p.competitors.push(c); added.competitors++; }
    });
    function mergePairs(list, items) {
      items.forEach(function (c) {
        var i = -1; for (var k = 0; k < list.length; k++) if (list[k][0] === c[0]) { i = k; break; }
        if (i >= 0) { list[i] = c; added.updated++; } else { list.push(c); }
      });
      return list;
    }
    var b0 = p.chipsBuy.length, s0 = p.chipsSelf.length;
    p.chipsBuy = mergePairs(p.chipsBuy, np.chipsBuy);
    p.chipsSelf = mergePairs(p.chipsSelf, np.chipsSelf);
    added.chipsBuy = p.chipsBuy.length - b0; added.chipsSelf = p.chipsSelf.length - s0;
    np.rules.forEach(function (r) { if (p.rules.indexOf(r) < 0) { p.rules.push(r); added.rules++; } });
    if (np.horizonLabel) p.horizonLabel = np.horizonLabel;
    state.world.pack = p;
    syncPack(state);
    added.horizon = p.horizonLabel || '';
    added.name = p.name;
    added.horizonLabel = horizonLabel();
    return { ok: true, added: added };
  }
  function clearPack(state) { if (state && state.world) state.world.pack = null; syncPack(state); }
  // 把当前自定义体系（品牌 / 等级 / 芯片 / 规则 / 数据包里的友商与终点）导出成一个可分享的数据包
  function exportWorldPack(state) {
    syncPack(state);
    var w = (state && state.world) || defaultWorld();
    var p = w.pack || {};
    var base = packTemplate(state);
    return {
      schema: 'zhiwei-community-pack/1',
      name: (w.company || '知未') + ' 自定义体系包',
      version: '1.0',
      updatedAt: new Date().toISOString().slice(0, 10),
      horizon: EXTRA.horizonLabel || horizonLabel(),
      competitors: (p.competitors || []).slice(),
      chipsBuy: ((w.customChips && w.customChips.buy) || []).slice(),
      chipsSelf: ((w.customChips && w.customChips.self) || []).slice(),
      rules: (w.rules || []).slice(),
      world: { company: w.company, brands: w.brands, levels: w.levels, anchorName: w.anchorName, anchorPct: w.anchorPct },
      examples: base.examples
    };
  }

  // ---------- 行业事件卡（world.eventOn，默认开；每周结算 15% 概率触发 1 张，玩家选应对） ----------
  function eventOn(state) { return !(state && state.world && state.world.eventOn === false); }
  function eventPool() { return ARCH.EVENTS || []; }
  function rollEvent(state, cur) {
    if (!eventOn(state)) return null;
    var pool = eventPool();
    if (!pool.length) return null;
    var R = prng('event|' + state.round + '|' + cur + '|' + (state.world ? state.world.company : ''));
    if (R() >= 0.15) return null;
    var tpl = pool[Math.floor(R() * pool.length) % pool.length];
    return {
      id: tpl.id, title: tpl.title, tag: tpl.tag, body: tpl.body,
      options: tpl.options.map(function (o) { return { id: o.id, label: o.label, effects: o.effects, result: o.result }; }),
      chosen: null
    };
  }
  function ensureMods(state) {
    if (!state.mods || typeof state.mods !== 'object') state.mods = { rep: 0, heat: 0, nextSales: 1 };
    if (state.mods.rep == null) state.mods.rep = 0;
    if (state.mods.heat == null) state.mods.heat = 0;
    if (!(Number(state.mods.nextSales) > 0)) state.mods.nextSales = 1;
    return state.mods;
  }
  function chooseEvent(state, repIdx, optId) {
    var rep = state && state.reports && state.reports[repIdx];
    if (!rep || !rep.event) return { ok: false, error: '这一期没有事件卡' };
    if (rep.event.chosen) return { ok: false, error: '这张事件卡已经回应过了' };
    var opt = null;
    (rep.event.options || []).forEach(function (o) { if (o.id === optId) opt = o; });
    if (!opt) return { ok: false, error: '没有这个应对选项' };
    var mods = ensureMods(state);
    var e = opt.effects || {};
    var s = Number(e.sales) || 1, r = Number(e.rep) || 0, h = Number(e.heat) || 0;
    mods.rep += r; mods.heat += h;
    if (s !== 1) mods.nextSales = Math.round((mods.nextSales || 1) * s * 1000) / 1000;
    rep.event.chosen = { id: opt.id, label: opt.label, result: opt.result || '', effects: { sales: s, rep: r, heat: h } };
    rep.stats = stats(state);
    state.updatedAt = Date.now();
    return { ok: true, chosen: rep.event.chosen, mods: mods };
  }

  // ---------- 友商三档难度（world.rivalLevel：0 温和 / 1 标准 / 2 残酷） ----------
  var RIVAL_LEVELS = [
    { id: 0, name: '温和', scale: 0.5, aggr: 0.6, desc: '竞争压力 ×0.5，友商动作更少' },
    { id: 1, name: '标准', scale: 1, aggr: 1, desc: '默认：压力与动作频率按原设定' },
    { id: 2, name: '残酷', scale: 1.5, aggr: 1.35, desc: '竞争压力 ×1.5，友商降价 / 发新机更频繁' }
  ];
  function rivalLevel(state) {
    var lv = state && state.world ? Number(state.world.rivalLevel) : 1;
    if (isNaN(lv)) lv = 1;
    lv = clamp(round(lv), 0, 2);
    return RIVAL_LEVELS[lv];
  }
  // ---------- 大促档期（618：6 月第 6 周；双 11：11 月第 1 周） ----------
  function promoSeasonOf(cal) {
    if (!cal) return null;
    if (cal.m === 6 && cal.w === 6) return { id: '618', name: '618 大促周', mult: 1.15, heat: 4 };
    if (cal.m === 11 && cal.w === 1) return { id: '1111', name: '双 11 大促周', mult: 1.15, heat: 4 };
    return null;
  }
  function nextPromoSeason(cal) {
    var start = calIdx(cal || { y: 24, m: 4, w: 1 }), i, c;
    for (i = 0; i <= 400; i++) {
      c = idxToCal(start + i);
      if (promoSeasonOf(c)) return { id: promoSeasonOf(c).id, name: promoSeasonOf(c).name, cal: c, label: calLabel(c), weeksLeft: i };
    }
    return null;
  }

  // ---------- 友商反制与竞争压力（可在存档开关 world.rivalOn，默认开） ----------
  var RIVAL_BANDS = [
    { id: 'b1', name: '千元', lo: 900, hi: 1500 },
    { id: 'b2', name: '两千', lo: 1500, hi: 3000 },
    { id: 'b3', name: '三四千', lo: 3000, hi: 5000 },
    { id: 'b4', name: '高端', lo: 5000, hi: 12000 }
  ];
  var RIVAL_FAMILIES = ['星驰', '岚图', '极昼', '青禾', '北辰', '云栖', '远山', '长夜'];
  var RIVAL_TIERS = ['A1', 'A2', 'N1', 'N2', 'X1', 'X2', 'S1', 'S2', 'GT', 'Pro', 'Max', 'SE'];
  function prng(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    var a = h >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function bandOf(price) {
    for (var i = 0; i < RIVAL_BANDS.length; i++) if (price >= RIVAL_BANDS[i].lo && price < RIVAL_BANDS[i].hi) return RIVAL_BANDS[i];
    return price < 900 ? RIVAL_BANDS[0] : RIVAL_BANDS[3];
  }
  function nearestChipName(pct) {
    var best = '外购平台', bd = 1e15;
    allChipsBuy().forEach(function (c) { var d = Math.abs(c[1] - pct); if (d < bd) { bd = d; best = c[0]; } });
    return best;
  }
  function rivalPctFor(price, R) {
    if (price < 1500) return round(100 + R() * 50);
    if (price < 3000) return round(140 + R() * 70);
    if (price < 5000) return round(190 + R() * 70);
    return round(220 + R() * 80);
  }
  function makeRival(band, R, list) {
    var fam = RIVAL_FAMILIES[Math.floor(R() * RIVAL_FAMILIES.length) % RIVAL_FAMILIES.length];
    var tier = RIVAL_TIERS[Math.floor(R() * RIVAL_TIERS.length) % RIVAL_TIERS.length];
    var name = fam + ' ' + tier;
    var used = {}; (list || []).forEach(function (r) { used[r.name] = 1; });
    if (used[name]) name = fam + ' ' + tier + ' ' + (Math.floor(R() * 9) + 2);
    var top = Math.min(band.hi, band.lo + 4500);
    var price = round((band.lo + R() * (top - band.lo)) / 100) * 100 - 1;
    if (price < band.lo) price += 100;
    var pct = rivalPctFor(price, R);
    return { name: name, price: price, basePrice: price, chip: nearestChipName(pct), pct: pct, tag: band.name + '走量' };
  }
  function ensureRivals(state) {
    if (Array.isArray(state.rivals) && state.rivals.length) return state.rivals;
    var list = [], seq = 0;
    var comps = allComps();
    RIVAL_BANDS.forEach(function (b) {
      var inBand = comps.filter(function (c) { return c.price >= b.lo && c.price < b.hi; })
        .sort(function (x, y) { return (y.pct / y.price) - (x.pct / x.price); });
      var take = inBand.slice(0, 3);
      if (take.length < 3) {
        var R0 = prng('rivalseed|' + state.round + '|' + b.id);
        var guard = 0;
        while (take.length < 3 && guard < 12) { guard++; take.push(makeRival(b, R0, list.concat(take))); }
      }
      take.forEach(function (c) {
        seq++;
        list.push({ id: 'rv' + seq, name: c.name, price: Number(c.price), basePrice: Number(c.price), chip: c.chip, pct: Number(c.pct), tag: c.tag || '友商', band: b.id, promoWeeks: 0 });
      });
    });
    state.rivals = list;
    state.rivalSeq = list.length;
    return list;
  }
  function rivalPower(r) { return (Number(r.pct) || 0) / Math.max(Number(r.price) || 1, 1) * (r.promoWeeks > 0 ? 1.06 : 1); }
  function pressureFactor(state, m) {
    if (state && state.world && state.world.rivalOn === false) return 1;
    var rivals = (state && state.rivals) || [];
    if (!rivals.length) return 1;
    var p = Number(m.price) || 0; if (p <= 0) return 1;
    var ours = (Number(m.chipPct) || 70) / p;
    var stronger = 0, weaker = 0;
    rivals.forEach(function (r) {
      if (Math.abs(r.price - p) > p * 0.35) return;
      var rp = rivalPower(r);
      if (rp > ours * 1.05) stronger++;
      else if (rp < ours * 0.95) weaker++;
    });
    var f = clamp(1 - 0.09 * stronger + 0.04 * Math.min(weaker, 3), 0.55, 1.15);
    var sc = rivalLevel(state).scale;
    if (f < 1) f = 1 - (1 - f) * sc; else if (f > 1) f = 1 + (f - 1) * sc;
    return clamp(f, 0.4, 1.25);
  }
  function money(p) { return '¥' + Number(p).toLocaleString('en-US'); }
  function attachRivalTargets(state, moves) {
    var onSale = (state.models || []).filter(function (m) { return m.status === 'on_sale'; });
    moves.forEach(function (mv) {
      var best = null, bd = 1e15;
      onSale.forEach(function (m) { var d = Math.abs((Number(m.price) || 0) - mv.price); if (d <= mv.price * 0.35 && d < bd) { bd = d; best = m; } });
      mv.targetModelId = best ? best.id : null;
      mv.targetName = best ? best.name : '';
      mv.suggestedCut = mv.type === 'launch' ? 6 : 5;
    });
    return moves;
  }
  var RIVAL_POINTS = ['主打大电池长续航', '影像模组升级', '轻薄机身手感', '电竞高刷屏', '百瓦快充', '旗舰芯片下放', '自研系统体验', '大内存普及'];
  function rivalStep(state, cur) {
    var rivals = ensureRivals(state);
    var lv = rivalLevel(state);
    var ag = lv.aggr;
    var R = prng('rivalstep|' + state.round + '|' + cur + '|' + (state.world ? state.world.company : ''));
    var moves = [];
    var maxRivals = 16;
    rivals.forEach(function (r) {
      var roll = R(), ev = R();
      if (r.promoWeeks > 0) r.promoWeeks--;
      if (roll < 0.26 * ag) {
        var cut = 0.05 + Math.floor(ev * 4) * 0.01 + (lv.id === 2 ? 0.01 : 0);
        var np = Math.max(699, round(r.price * (1 - cut) / 10) * 10 - 1);
        if (np >= r.price) np = Math.max(699, r.price - 100);
        var pctCut = Math.round((1 - np / r.price) * 100);
        r.price = np;
        moves.push({ type: 'cut', rivalName: r.name, rivalId: r.id, price: r.price, pctCut: pctCut, chip: r.chip, pct: r.pct, text: '「' + r.name + '」官方直降 ' + pctCut + '%，到手 ' + money(r.price) + '（' + r.chip + ' ' + r.pct + '%，' + r.tag + '）' });
      } else if (roll < 0.50 * ag) {
        r.promoWeeks = 1;
        moves.push({ type: 'promo', rivalName: r.name, rivalId: r.id, price: r.price, chip: r.chip, pct: r.pct, text: '「' + r.name + '」开启限时促销：以旧换新加赠 + 12 期免息，' + money(r.price) + ' 档继续走量（' + r.chip + ' ' + r.pct + '%）' });
      } else if (roll < 0.66 * ag && rivals.length < maxRivals) {
        var band = bandOf(r.price);
        var cnt = rivals.filter(function (x) { return x.band === band.id; }).length;
        if (cnt < 5) {
          var tpl = makeRival(band, R, rivals);
          var point = RIVAL_POINTS[Math.floor(R() * RIVAL_POINTS.length) % RIVAL_POINTS.length];
          state.rivalSeq = (state.rivalSeq || 0) + 1;
          var nr = { id: 'rv' + state.rivalSeq, name: tpl.name, price: tpl.price, basePrice: tpl.price, chip: tpl.chip, pct: tpl.pct, tag: tpl.tag, point: point, band: band.id, promoWeeks: 0 };
          rivals.push(nr);
          moves.push({ type: 'launch', rivalName: nr.name, rivalId: nr.id, price: nr.price, chip: nr.chip, pct: nr.pct, point: point, text: '友商发布「' + nr.name + '」（' + money(nr.price) + '，' + nr.chip + ' ' + nr.pct + '%，' + nr.tag + '；卖点：' + point + '），卡位' + band.name + '档' });
        }
      }
    });
    if (!moves.length && rivals.length) {
      var r2 = rivals[state.round % rivals.length];
      r2.promoWeeks = 1;
      moves.push({ type: 'promo', rivalName: r2.name, rivalId: r2.id, price: r2.price, text: '「' + r2.name + '」开启限时促销：以旧换新加赠 + 12 期免息，' + money(r2.price) + ' 档继续走量' });
    }
    attachRivalTargets(state, moves);
    return moves.slice(0, 5);
  }

  // ---------- 工具 ----------
  function uid(state, prefix) { state.seq = (state.seq || 0) + 1; return (prefix || 'id') + '_' + state.seq; }
  function mean(arr) { if (!arr.length) return 0; var s = 0; for (var i = 0; i < arr.length; i++) s += arr[i]; return s / arr.length; }
  function chipShort(chip) { return String(chip || '').split('（')[0].split('+')[0].trim() || '芯片'; }
  function priceText(p) { return '¥' + Number(p).toLocaleString('en-US'); }
  function fmtWan(v) { return (Math.round(v * 10) / 10) + '万台'; }

  // ---------- 创世 / 新存档 ----------
  function defaultWorld() {
    return {
      company: '知未',                       // 母公司（展示用）
      brands: [ { id: 'main', name: '知未', role: '母品牌' }, { id: 'sub', name: '知值', role: '子品牌' }, { id: 'intl', name: '知优', role: '国际市场' }, { id: 'perf', name: '知竞', role: '性能定位' } ],
      levels: ARCH.LEVELS.slice(),
      anchorName: '骁龙870',
      anchorPct: 100,
      start: { y: 24, m: 4, w: 1 },
      rulesOn: true,
      rivalOn: true,
      rivalLevel: 1,
      eventOn: true,
      rules: [],
      customChips: { self: [], buy: [] },
      pack: null
    };
  }

  function newState(world) {
    var w = world || defaultWorld();
    var s = {
      v: 1,
      inited: true,
      world: w,
      cal: { y: w.start.y, m: w.start.m, w: w.start.w },
      round: 0,
      seq: 0,
      models: [],
      preheats: [],
      pending: [],
      reports: [],
      rivals: [],
      rivalSeq: 0,
      rivalMoves: [],
      mods: { rep: 0, heat: 0, nextSales: 1 },
      fans: { activity: 55 },
      updatedAt: Date.now()
    };
    syncPack(s);
    return s;
  }

  // ---------- 友商 / 性价比 ----------
  function compsFor(model, limit) {
    var P = Number(model.price) || 0;
    var list = allComps();
    var band = list.filter(function (c) { return c.price >= P * 0.55 && c.price <= P * 1.5; });
    if (band.length < 6) {
      band = list.slice().sort(function (a, b) { return Math.abs(a.price - P) - Math.abs(b.price - P); }).slice(0, 8);
    }
    band.sort(function (a, b) { return Math.abs(a.price - P) - Math.abs(b.price - P); });
    return band.slice(0, limit || 6);
  }

  function avgCompPct(model) { var c = compsFor(model, 8); return c.length ? mean(c.map(function (x) { return x.pct; })) : 120; }
  function valueScore(model) {
    var pct = Number(model.chipPct) || 60;
    return clamp(pct / avgCompPct(model), 0.45, 2.2);
  }

  // ---------- 销量 ----------
  function weeklyBase(m) {
    var pf = clamp(Math.sqrt(3600 / Math.max(Number(m.price) || 200, 200)), 0.45, 3.4);
    var cf = clamp((Number(m.chipPct) || 70) / 140, 0.45, 2.6);
    return clamp(round(7.5 * pf * cf), 1, 45);
  }
  function firstSaleUnits(m) { return clamp(round(weeklyBase(m) * 1.45), 4, 28); }

  // ---------- 读数 ----------
  function stats(state) {
    var onSale = state.models.filter(function (m) { return m.status === 'on_sale'; });
    var disc = state.models.filter(function (m) { return m.status === 'discontinued'; });
    var removed = state.models.filter(function (m) { return m.status === 'removed'; });
    var totalWan = 0, weekTotal = 0, vs = [], top = [];
    onSale.forEach(function (m) {
      totalWan += Number(m.cumulative) || 0;
      weekTotal += Number(m.weekSales) || 0;
      vs.push(valueScore(m));
      top.push({ id: m.id, name: m.name, brand: m.brand, weekSales: m.weekSales || 0, cumulative: Number(m.cumulative) || 0, price: m.price });
    });
    top.sort(function (a, b) { return (b.weekSales - a.weekSales) || (b.cumulative - a.cumulative); });
    var avgV = vs.length ? mean(vs) : 1;
    var mods = state.mods || {};
    var rep = clamp(round(48 + avgV * 24 + (Number(mods.rep) || 0)), 20, 99);
    var recent = onSale.filter(function (m) { return m.releaseIdx >= calIdx(state.cal) - 3; }).length;
    var heat = clamp(round(18 + onSale.length * 2.2 + state.preheats.length * 4 + state.pending.length * 3 + recent * 5 + (Number(mods.heat) || 0)), 5, 100);
    var prices = onSale.map(function (m) { return Number(m.price) || 0; }).filter(function (p) { return p > 0; });
    var byBrand = {};
    onSale.forEach(function (m) { byBrand[m.brand] = (byBrand[m.brand] || 0) + 1; });
    // 性价比排名：自己的在售机型平均性价比 vs 友商阵容（数字越小越靠前）
    var rivals = (state.rivals || []);
    var ours = onSale.length ? mean(onSale.map(function (m) { return (Number(m.chipPct) || 70) / Math.max(Number(m.price) || 1, 1); })) : 0;
    var stronger = 0;
    if (onSale.length) rivals.forEach(function (r) { if (rivalPower(r) > ours * 1.05) stronger++; });
    var rank = onSale.length ? (1 + stronger) : 0;
    var rankTotal = rivals.length + 1;
    var sea = promoSeasonOf(state.cal);
    return {
      onSale: onSale.length, discontinued: disc.length, removed: removed.length, preheat: state.preheats.length,
      totalWan: Math.round(totalWan * 10) / 10, weekTotal: Math.round(weekTotal * 10) / 10,
      rep: rep, heat: heat,
      top: top.slice(0, 5), byBrand: byBrand,
      minPrice: prices.length ? Math.min.apply(null, prices) : 0,
      maxPrice: prices.length ? Math.max.apply(null, prices) : 0,
      rank: rank, rankTotal: rankTotal,
      season: sea ? sea.name : '',
      fansActivity: fansActivity(state)
    };
  }
  function fansActivity(state) {
    var a = state && state.fans ? Number(state.fans.activity) : 55;
    if (isNaN(a)) a = 55;
    return clamp(round(a), 20, 100);
  }

  // ---------- 官方动作队列 ----------
  function addAction(state, action) {
    var err = validateAction(state, action);
    if (err) return { ok: false, error: err };
    state.pending.push(action);
    state.updatedAt = Date.now();
    return { ok: true, action: action };
  }
  function removeAction(state, idx) {
    if (idx >= 0 && idx < state.pending.length) state.pending.splice(idx, 1);
  }
  function validateAction(state, a) {
    if (!a || !a.type) return '动作缺少类型';
    var d = a.data || {};
    if (a.type === 'launch') {
      if (!d.name || !String(d.name).trim()) return '请填写机型名称';
      if (!d.brand) return '请选择品牌';
      if (!d.price || Number(d.price) <= 0) return '请填写有效的起售价';
      if (state.models.some(function (m) { return m.name === d.name && m.status !== 'removed'; })) return '这款机型已经在产品线里了';
      if (state.pending.some(function (p) { return p.type === 'launch' && p.data.name === d.name; })) return '这款机型已经在本周待结算里了';
      return '';
    }
    if (a.type === 'preheat') {
      if (!d.name || !String(d.name).trim()) return '请填写预热机型名称';
      if (state.preheats.some(function (p) { return p.name === d.name; })) return '这款已经在预热区里了';
      if (state.pending.some(function (p) { return p.type === 'preheat' && p.data.name === d.name; })) return '本周已经预热过这款了';
      return '';
    }
    if (a.type === 'pricecut') {
      if (!d.modelId) return '请选择要调价的机型';
      if (!state.models.some(function (m) { return m.id === d.modelId; })) return '找不到这款机型';
      if (!(Number(d.value) > 0)) return '请填写有效的调价数值';
      return '';
    }
    if (a.type === 'discontinue') {
      if (!d.modelId) return '请选择要停产的机型';
      if (!state.models.some(function (m) { return m.id === d.modelId && m.status === 'on_sale'; })) return '只能对在售机型做停产清库';
      return '';
    }
    if (a.type === 'promo') {
      var pw = Number(d.power);
      if ([1, 2, 3].indexOf(pw) < 0) return '促销力度只能是 1（轻）/ 2（中）/ 3（重）';
      if (d.modelId && !state.models.some(function (m) { return m.id === d.modelId && m.status === 'on_sale'; })) return '只能给在售机型做促销';
      if (!d.modelId && !state.models.some(function (m) { return m.status === 'on_sale'; })) return '还没有在售机型，无法做促销';
      if (state.pending.some(function (p) { return p.type === 'promo'; })) return '本周已经有一个促销活动了';
      return '';
    }
    return '未知的动作类型';
  }

  function promoPowerName(pw) { return Number(pw) >= 3 ? '重' : Number(pw) === 2 ? '中' : '轻'; }

  function actionTitle(a, state) {
    var d = a.data || {};
    if (a.type === 'launch') return '发布新机 · ' + d.name;
    if (a.type === 'preheat') return '预热 · ' + d.name;
    if (a.type === 'pricecut') {
      var m = state && state.models.filter(function (x) { return x.id === d.modelId; })[0];
      var nm = m ? m.name : (d.modelName || '未知机型');
      return (d.mode === 'percent' ? ('调价 · ' + nm + ' · ' + d.value + '%') : ('调价 · ' + nm + ' · 降 ' + d.value + ' 元'));
    }
    if (a.type === 'discontinue') {
      var m2 = state && state.models.filter(function (x) { return x.id === d.modelId; })[0];
      return '停产清库 · ' + (m2 ? m2.name : (d.modelName || '未知机型'));
    }
    if (a.type === 'promo') {
      var m3 = state && d.modelId ? state.models.filter(function (x) { return x.id === d.modelId; })[0] : null;
      return '促销活动 · ' + (m3 ? m3.name : '全系') + ' · ' + promoPowerName(d.power) + '档';
    }
    return '官方动作';
  }

  // 规范化发布字段（表单 → 模型）
  function normalizeLaunch(d, state) {
    var m = {
      id: uid(state, 'm'),
      name: String(d.name).trim(),
      brand: d.brand,
      series: String(d.series || '').trim() || (d.brand + ' 系列'),
      level: d.level || '标准',
      kind: d.kind || 'phone',
      chip: String(d.chip || '').trim() || '骁龙870',
      chipPct: d.chipPct === '' || d.chipPct == null ? 100 : Number(d.chipPct),
      price: Math.round(Number(d.price) || 0),
      storageStart: Number(d.storageStart) || 256,
      battery: Number(d.battery) || 5000,
      chargeW: Number(d.chargeW) || 67,
      wirelessW: Number(d.wirelessW) || 0,
      screenSize: Number(d.screenSize) || 6.7,
      screenMat: d.screenMat || 'OLED',
      resolution: String(d.resolution || '1.5K').trim(),
      refresh: Number(d.refresh) || 120,
      peakNit: Number(d.peakNit) || 3000,
      mainMP: Number(d.mainMP) || 50,
      tele: d.tele || '无',
      ip: String(d.ip || 'IP68').trim(),
      weight: Number(d.weight) || 200,
      colors: '' ,
      note: String(d.note || '').trim(),
      launchScale: (d.launchScale === 'live' || d.launchScale === 'offline') ? d.launchScale : 'online',
      launchPrice: Math.round(Number(d.price) || 0),
      minPrice: Math.round(Number(d.price) || 0)
    };
    return m;
  }

  // ---------- 营销：发布会规模 / 促销力度 ----------
  var LAUNCH_SCALE = {
    online: { id: 'online', name: '线上发布', mult: 1, heat: 0, rep: 0 },
    live: { id: 'live', name: '直播发布', mult: 1.12, heat: 3, rep: 0 },
    offline: { id: 'offline', name: '线下发布会', mult: 1.25, heat: 6, rep: 1 }
  };
  var PROMO_TIERS = {
    1: { name: '轻', mult: 1.08, heat: 2, rep: 0 },
    2: { name: '中', mult: 1.16, heat: 4, rep: -1 },
    3: { name: '重', mult: 1.24, heat: 6, rep: -2 }
  };

  // ---------- 结算一周 ----------
  function settle(state) {
    if (!root.ZW_TEXT) require('./text.js');
    var T = root.ZW_TEXT;
    syncPack(state);
    var mods = ensureMods(state);
    if (!state.fans || typeof state.fans !== 'object') state.fans = { activity: 55 };
    var rivalOn = !(state.world && state.world.rivalOn === false);
    var lv = rivalLevel(state);
    if (rivalOn) ensureRivals(state);
    var cur = calIdx(state.cal);
    var curLabel = calLabel(state.cal);
    var season = promoSeasonOf(state.cal);
    var nextSalesMod = Number(mods.nextSales) || 1;
    var report = {
      round: state.round + 1, label: curLabel, nextLabel: calLabel(nextCal(state.cal)),
      isHorizon: isHorizon(state.cal),
      season: season, event: null, promos: [],
      rivalLevel: lv.name, fansActivity: 0,
      actions: [], reviews: [], reactions: [], preheatArea: [], market: [], rivals: [], supply: [],
      rivalMoves: [], rivalOn: rivalOn,
      secretary: [], submissions: [], clearance: [], removed: [], directions: [],
      stats: null
    };
    var events = { launched: [], preheats: [], pricecuts: [], discontinued: [], promos: [], season: season, notes: [] };

    // 0) 促销活动先收集（同一周只允许一个），后面算销量时统一乘
    state.pending.forEach(function (a) {
      if (a.type !== 'promo') return;
      var d = a.data || {};
      var pmx = d.modelId ? state.models.filter(function (x) { return x.id === d.modelId; })[0] : null;
      var tier = PROMO_TIERS[Number(d.power)] || PROMO_TIERS[1];
      events.promos.push({ modelId: d.modelId || '', modelName: pmx ? pmx.name : '全系', power: Number(d.power), name: tier.name, mult: tier.mult, heat: tier.heat, rep: tier.rep });
      mods.heat += tier.heat; mods.rep += tier.rep;
    });
    report.promos = events.promos.map(function (p) { return { modelId: p.modelId, modelName: p.modelName, power: p.power, name: p.name, mult: p.mult }; });
    function promoMultFor(m) {
      var mult = 1;
      events.promos.forEach(function (pr) { if (!pr.modelId || pr.modelId === m.id) mult = Math.max(mult, pr.mult); });
      return mult;
    }
    if (season) mods.heat += season.heat;

    // 1) 应用待结算动作
    state.pending.forEach(function (a) {
      var d = a.data || {};
      if (a.type === 'launch') {
        var m = normalizeLaunch(d, state);
        // 若同名预热存在 → 转正
        var pi = state.preheats.findIndex(function (p) { return p.name === m.name; });
        var preheat = null;
        if (pi >= 0) { preheat = state.preheats[pi]; state.preheats.splice(pi, 1); }
        var sc = LAUNCH_SCALE[m.launchScale] || LAUNCH_SCALE.online;
        m.status = 'on_sale';
        m.releaseIdx = cur; m.releaseLabel = curLabel;
        m.firstSaleUntilIdx = cur + 2;
        m.weekSales = 0;
        m.lastWeekSales = Math.max(1, round(firstSaleUnits(m) * sc.mult * promoMultFor(m) * nextSalesMod * (rivalOn ? pressureFactor(state, m) : 1)));
        m.cumulative = m.lastWeekSales;
        m.discIdx = null; m.clearIdx = null;
        m.firstSale = m.lastWeekSales;
        mods.heat += sc.heat; mods.rep += sc.rep;
        state.models.push(m);
        events.launched.push({ model: m, fromPreheat: preheat, scaleName: sc.name, scaleId: sc.id });
      } else if (a.type === 'preheat') {
        var p = {
          id: uid(state, 'p'), name: String(d.name).trim(), brand: d.brand || '', series: d.series || '', level: d.level || '',
          hype: d.hype || '预热', teaser: String(d.teaser || '').trim() || '新品即将到来',
          announced: splitList(d.announced), unknown: splitList(d.unknown),
          createdIdx: cur, createdLabel: curLabel
        };
        state.preheats.push(p);
        events.preheats.push(p);
      } else if (a.type === 'pricecut') {
        var pm = state.models.filter(function (x) { return x.id === d.modelId; })[0];
        if (pm) {
          var before = pm.price, after = before;
          if (d.mode === 'percent') after = Math.max(1, Math.round(before * (1 - Number(d.value) / 100)));
          else after = Math.max(1, before - Math.round(Number(d.value)));
          pm.price = after;
          pm.minPrice = Math.min(Number(pm.minPrice) || before, after);
          if (!(Number(pm.launchPrice) > 0)) pm.launchPrice = before;
          events.pricecuts.push({ model: pm, before: before, after: after, mode: d.mode, value: Number(d.value) });
        }
      } else if (a.type === 'discontinue') {
        var dm = state.models.filter(function (x) { return x.id === d.modelId; })[0];
        if (dm && dm.status === 'on_sale') {
          dm.status = 'discontinued'; dm.discIdx = cur; dm.clearIdx = cur + 5; dm.discLabel = curLabel;
          dm.clearLabel = calLabel(idxToCal(dm.clearIdx));
          events.discontinued.push(dm);
        }
      }
    });

    // 2) 清库到期 → 下架
    state.models.forEach(function (m) {
      if (m.status === 'discontinued' && m.clearIdx != null && cur >= m.clearIdx) {
        m.status = 'removed'; m.removedIdx = cur; m.removedLabel = curLabel;
        report.removed.push(m.name);
      }
    });

    // 3) 销量滚动（本周新发布的已在上面记过首销，跳过）
    var launchedIds = {};
    events.launched.forEach(function (l) { launchedIds[l.model.id] = 1; });
    state.models.forEach(function (m) {
      if (m.status !== 'on_sale') { m.weekSales = 0; return; }
      if (launchedIds[m.id]) { m.weekSales = m.lastWeekSales; return; }
      var w = weeklyBase(m) * promoMultFor(m) * nextSalesMod * (season ? season.mult : 1);
      if (rivalOn) w = w * pressureFactor(state, m);
      w = Math.max(1, round(w));
      m.weekSales = w;
      m.lastWeekSales = w;
      m.cumulative = Math.round((Number(m.cumulative) || 0) + w);
    });
    mods.nextSales = 1;

    // 3.2) 行业事件卡（开关在 world.eventOn，默认开；15% 概率，结算后由玩家在运营台或战报里回应）
    report.event = rollEvent(state, cur);

    // 3.5) 友商反制（可在存档里关掉，关掉后不模拟动作与压力）
    if (rivalOn) {
      report.rivalMoves = rivalStep(state, cur);
      state.rivalMoves = report.rivalMoves.slice();
    } else {
      report.rivalMoves = [];
      state.rivalMoves = [];
    }

    // 4) 预热区、市场反馈、清库倒计时
    report.preheatArea = state.preheats.map(function (p) {
      return { name: p.name, level: p.level, brand: p.brand, hype: p.hype, teaser: p.teaser, announced: p.announced, unknown: p.unknown };
    });
    report.market = state.models.filter(function (m) { return m.releaseIdx != null && m.releaseIdx <= cur && m.releaseIdx >= cur - 5 && m.status !== 'removed'; })
      .map(function (m) { return { name: m.name, label: m.releaseLabel, price: m.price }; });
    report.clearance = state.models.filter(function (m) { return m.status === 'discontinued'; })
      .map(function (m) { return { name: m.name, dueLabel: m.clearLabel, left: m.clearIdx - cur }; })
      .sort(function (a, b) { return a.left - b.left; });

    // 4.5) 粉丝活跃度：每周自然回落 1（下限 20）
    state.fans.activity = clamp((Number(state.fans.activity) || 55) - 1, 20, 100);
    report.fansActivity = fansActivity(state);

    // 5) 统计读数 & 文本引擎
    report.stats = stats(state);
    report.pendingCount = state.pending.length;
    report.pendingTitles = state.pending.map(function (a) { return actionTitle(a, state); });
    T.buildReport(state, events, report, { cur: cur, curLabel: curLabel, nextLabel: report.nextLabel });

    // 6) 落盘 & 推进周期
    state.reports.push(report);
    state.round += 1;
    state.pending = [];
    state.cal = nextCal(state.cal);
    state.updatedAt = Date.now();
    report.directions = possibleDirections(state);
    return report;
  }

  function splitList(v) {
    if (Array.isArray(v)) return v.map(function (s) { return String(s).trim(); }).filter(Boolean);
    return String(v || '').split(/[，,、;；\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  // ---------- 粉丝互动（已阅 / 置顶 / 回复） ----------
  function applyFeedback(state, repIdx, modelName, itemIdx, action, replyText) {
    var rep = state && state.reports && state.reports[repIdx];
    if (!rep) return { ok: false, error: '找不到这一期战报' };
    var rv = null;
    (rep.reviews || []).forEach(function (r) { if (r.name === modelName) rv = r; });
    if (!rv || !rv.items || !rv.items[itemIdx]) return { ok: false, error: '找不到这条评价' };
    var item = rv.items[itemIdx];
    if (!item.fb) item.fb = { read: false, pinned: false, reply: '' };
    if (!state.fans || typeof state.fans !== 'object') state.fans = { activity: 55 };
    var d = 0;
    if (action === 'read') {
      var nr = !item.fb.read; item.fb.read = nr; d = nr ? 0.25 : -0.25;
    } else if (action === 'pin') {
      var np = !item.fb.pinned; item.fb.pinned = np; d = np ? 0.8 : -0.8;
    } else if (action === 'reply') {
      var tx = String(replyText == null ? '' : replyText).trim().slice(0, 200);
      if (!tx) return { ok: false, error: '回复内容不能为空' };
      d = item.fb.reply ? 0.2 : 1.5;
      item.fb.reply = tx;
    } else return { ok: false, error: '未知的互动类型' };
    state.fans.activity = clamp((Number(state.fans.activity) || 55) + d, 20, 100);
    state.updatedAt = Date.now();
    return { ok: true, fb: item.fb, activity: fansActivity(state) };
  }

  // ---------- 竞品对标助手 ----------
  function round100(v) { return Math.max(100, Math.round(v / 100) * 100); }
  function benchmark(state, modelId) {
    var m = null;
    (state.models || []).forEach(function (x) { if (x.id === modelId) m = x; });
    if (!m) return null;
    var P = Number(m.price) || 0;
    if (P <= 0) return null;
    var pct = Number(m.chipPct) || 70;
    var oursPower = pct / (P / 1000);
    var peers = compsFor(m, 5).map(function (c) {
      var cpow = Number(c.pct) / (c.price / 1000);
      var ratio = oursPower / cpow;
      var verdict = ratio >= 1.1 ? '我们更强' : ratio >= 0.9 ? '基本打平' : '对手更强';
      return {
        name: c.name, chip: c.chip, pct: Number(c.pct), price: Number(c.price), tag: c.tag,
        power: Math.round(cpow * 10) / 10, ratio: Math.round(ratio * 100) / 100,
        pctGap: Math.round((pct - c.pct) * 10) / 10, priceGap: P - Number(c.price), verdict: verdict
      };
    });
    var beats = 0;
    peers.forEach(function (p) { if (oursPower > p.power) beats++; });
    var avgPrice = peers.length ? mean(peers.map(function (p) { return p.price; })) : P;
    var avgPct = peers.length ? mean(peers.map(function (p) { return p.pct; })) : pct;
    var ideal = round100(pct / Math.max(avgPct * 1.05, 1) * avgPrice);
    var low = round100(ideal * 0.92), high = round100(ideal * 1.08);
    var verdict, advice;
    if (P < low) { verdict = '偏低'; advice = '当前定价低于同档性价比水位，可考虑把起售价上探到 ' + low + '–' + high + ' 元，或保持现价打口碑。'; }
    else if (P > high) { verdict = '偏高'; advice = '当前定价高于同档性价比水位，建议下探到 ' + low + '–' + high + ' 元，或补强配置再卖。'; }
    else { verdict = '合理'; advice = '当前定价落在同档合理区间（' + low + '–' + high + ' 元），继续观察同档对手动作即可。'; }
    return {
      modelId: m.id, name: m.name, price: P, chip: chipShort(m.chip), chipPct: pct,
      power: Math.round(oursPower * 10) / 10, peers: peers,
      percentile: peers.length ? Math.round(beats / peers.length * 100) : 100,
      ideal: ideal, low: low, high: high, verdict: verdict, advice: advice
    };
  }

  // ---------- 年度 / 季度榜单与奖项 ----------
  function awards(state) {
    var ms = (state.models || []).filter(function (m) { return m.releaseIdx != null; });
    var years = {}, quarters = {};
    ms.forEach(function (m) {
      var c = idxToCal(m.releaseIdx), y = 2000 + Number(c.y), q = y + '-Q' + Math.ceil(c.m / 3);
      (years[y] = years[y] || []).push(m);
      (quarters[q] = quarters[q] || []).push(m);
    });
    function rank(list) {
      return list.slice().sort(function (a, b) { return (b.cumulative || 0) - (a.cumulative || 0); }).slice(0, 5).map(function (m) {
        return { name: m.name, cumulative: Math.round(Number(m.cumulative) || 0), price: m.price, status: m.status };
      });
    }
    var yearList = Object.keys(years).sort(function (a, b) { return b - a; }).map(function (y) {
      var list = years[y];
      var best = list.slice().sort(function (a, b) { return (Number(b.cumulative) || 0) - (Number(a.cumulative) || 0); })[0];
      var diver = null, maxCut = 0;
      list.forEach(function (m) {
        var lp = Number(m.launchPrice) || Number(m.price) || 0;
        var mp = Math.min(Number(m.minPrice) || lp, Number(m.price) || lp);
        var cut = Math.max(0, lp - mp);
        if (cut > maxCut) { maxCut = cut; diver = m; }
      });
      var vk = list.slice().sort(function (a, b) { return valueScore(b) - valueScore(a); })[0];
      var bc = {};
      list.forEach(function (m) { bc[m.brand] = (bc[m.brand] || 0) + 1; });
      var topBrand = Object.keys(bc).sort(function (a, b) { return bc[b] - bc[a]; })[0];
      return {
        year: Number(y), count: list.length,
        bestSeller: best ? { name: best.name, value: Math.round(Number(best.cumulative) || 0) } : null,
        diver: (diver && maxCut > 0) ? { name: diver.name, cut: maxCut, launchPrice: Number(diver.launchPrice) || Number(diver.price) || 0, minPrice: Math.min(Number(diver.minPrice) || 0, Number(diver.price) || 0) } : null,
        valueKing: vk ? { name: vk.name, score: Math.round(valueScore(vk) * 100) / 100 } : null,
        topBrand: topBrand ? { name: topBrand, count: bc[topBrand] } : null,
        ranking: rank(list)
      };
    });
    var quarterList = Object.keys(quarters).sort().reverse().map(function (q) {
      return { quarter: q, ranking: rank(quarters[q]) };
    });
    return { years: yearList, quarters: quarterList };
  }
  function awardsToMarkdown(state) {
    var aw = awards(state);
    var L = ['# ' + ((state.world && state.world.company) || '知未') + ' · 年度 / 季度榜单与奖项', ''];
    if (!aw.years.length) { L.push('还没有上市机型，暂无榜单。'); return L.join('\n'); }
    aw.years.forEach(function (y) {
      L.push('## ' + y.year + ' 年度榜单（共上市 ' + y.count + ' 款）');
      if (y.bestSeller) L.push('- 年度畅销机：' + y.bestSeller.name + '（累计 ' + y.bestSeller.value + ' 万台）');
      if (y.diver) L.push('- 年度跳水王：' + y.diver.name + '（从 ¥' + y.diver.launchPrice + ' 降到 ¥' + y.diver.minPrice + '，降 ¥' + y.diver.cut + '）');
      if (y.valueKing) L.push('- 年度性价比王：' + y.valueKing.name + '（性价比系数 ' + y.valueKing.score + '）');
      if (y.topBrand) L.push('- 年度机海品牌：' + y.topBrand.name + '（' + y.topBrand.count + ' 款）');
      L.push('- 年度销量榜：' + y.ranking.map(function (r, i) { return (i + 1) + '. ' + r.name + '（' + r.cumulative + ' 万台）'; }).join(' ｜ '));
      L.push('');
    });
    if (aw.quarters.length) {
      L.push('## 季度销量榜');
      aw.quarters.forEach(function (q) {
        L.push('- ' + q.quarter + '：' + q.ranking.map(function (r, i) { return (i + 1) + '. ' + r.name + '（' + r.cumulative + ' 万台）'; }).join(' ｜ '));
      });
      L.push('');
    }
    return L.join('\n');
  }

  // ---------- 下轮方向 ----------
  function possibleDirections(state) {
    var out = [];
    state.preheats.slice(0, 3).forEach(function (p) { out.push('「' + p.name + '」预热中：给配置即可转正发布'); });
    state.models.forEach(function (m) {
      if (m.status === 'discontinued' && m.clearIdx != null) {
        var left = m.clearIdx - calIdx(state.cal);
        if (left >= 0 && left <= 3) out.push('「' + m.name + '」清库倒计时：还剩 ' + left + ' 周（' + m.clearLabel + ' 下架）');
      }
    });
    if (state.models.filter(function (m) { return m.status === 'on_sale'; }).length === 0) out.push('产品线还是空的：先发布第一款机型，或先放一条预热');
    else out.push('可以继续补齐价位段、预热新产品线，或给老机型调价 / 停产清库');
    return out.slice(0, 5);
  }

  // ---------- 导出 Markdown ----------
  function submissionsOf(rep) {
    var ai = rep && rep.ai;
    if (ai && Array.isArray(ai.submissions) && ai.submissions.length) return ai.submissions;
    if (rep && rep.subsLocal && Array.isArray(rep.subsLocal.items) && rep.subsLocal.items.length) return rep.subsLocal.items;
    return (rep && rep.submissions) || [];
  }
  function reviewKindPrefix(kind) {
    return kind === '对比友商' ? '【对比友商】' : (kind === 'AI 补评' ? '【AI 补评】' : '');
  }
  function reviewBlockMd(r) {
    var L = [];
    L.push('### ' + r.name + '（' + r.priceText + '）');
    r.items.forEach(function (it) {
      var pre = (it.fb && it.fb.pinned) ? '【置顶】' : '';
      L.push('- ' + pre + reviewKindPrefix(it.kind) + '@' + it.handle + '：' + it.text + (it.fb && it.fb.read && !it.fb.reply ? '（官方已阅）' : ''));
      if (it.fb && it.fb.reply) L.push('  - 官方回复：' + it.fb.reply);
    });
    return L.join('\n');
  }

  function reportToMarkdown(state, rep) {
    var L = [];
    var world = state.world || defaultWorld();
    var ai = rep.ai || null;
    L.push('# 知未社区 · 第 ' + rep.round + ' 期运营战报（' + rep.label + '）');
    L.push('');
    L.push('> 品牌：' + world.brands.map(function (b) { return b.name; }).join(' / ') + ' ｜ ' + (ai ? ('本地引擎 + AI 增强（' + (ai.model || 'AI') + '）') : '本地引擎生成（离线保底版）'));
    L.push('');
    if (rep.actions.length) {
      L.push('## 官方口径');
      rep.actions.forEach(function (a) { L.push('- **' + a.title + '**：' + a.official); });
      L.push('');
    }
    if (rep.event) {
      L.push('## 行业事件卡');
      L.push('- 【' + (rep.event.tag || '行业') + '】' + rep.event.title + '：' + rep.event.body);
      if (rep.event.chosen) {
        var ch = rep.event.chosen, ef = ch.effects || {};
        L.push('- 官方回应：**' + ch.label + '** —— ' + ch.result + '（效果：下周销量 ×' + (ef.sales || 1) + '，口碑 ' + (ef.rep >= 0 ? '+' : '') + (ef.rep || 0) + '，热度 ' + (ef.heat >= 0 ? '+' : '') + (ef.heat || 0) + '）');
      } else {
        L.push('- 官方尚未回应（可在运营台或本期战报里选择应对）');
      }
      L.push('');
    }
    if (rep.reviews.length) {
      L.push('## 新品评价区');
      rep.reviews.forEach(function (r) {
        var extra = ai && ai.reviews && ai.reviews[r.name];
        if (extra && extra.length) {
          var items = r.items.concat(extra.map(function (x) { return { kind: 'AI 补评', handle: x.handle, text: x.text }; }));
          L.push(reviewBlockMd({ name: r.name, priceText: r.priceText, items: items }));
        } else L.push(reviewBlockMd(r));
        L.push('');
      });
    }
    var reactions = (ai && ai.reactions && ai.reactions.length) ? ai.reactions : rep.reactions;
    if (reactions.length) {
      L.push('## 粉丝反响');
      reactions.forEach(function (g) {
        L.push('**' + g.title + '**');
        g.items.forEach(function (it) { L.push('- @' + it.handle + '：' + it.text); });
        L.push('');
      });
    }
    L.push('## 预热区');
    if (rep.preheatArea.length) rep.preheatArea.forEach(function (p) {
      L.push('### ' + p.name + (p.level ? '（' + p.level + '级）' : '') + ' · ' + p.hype);
      L.push('- ' + p.teaser);
      if (p.announced && p.announced.length) L.push('- 已公布：' + p.announced.join('、'));
      if (p.unknown && p.unknown.length) L.push('- 未公布：' + p.unknown.join('、'));
    });
    else L.push('- 本周没有预热中的机型');
    L.push('');
    L.push('## 市场反馈（近 6 周期）');
    if (rep.market.length) rep.market.forEach(function (m) { L.push('- ' + m.name + '（' + m.label + ' 上市）'); });
    else L.push('- 近 6 周期暂无上市机型');
    L.push('');
    L.push('## 友商动态 + 供应链');
    var rivalLines = (ai && ai.rivals && ai.rivals.length) ? ai.rivals : rep.rivals;
    rivalLines.forEach(function (x) { L.push('- ' + x); });
    rep.supply.forEach(function (x) { L.push('- ' + x); });
    L.push('');
    L.push('## 友商反制');
    if (rep.rivalOn === false) L.push('- 友商反制开关已关闭：本周不模拟友商动作与竞争压力');
    else if (rep.rivalMoves && rep.rivalMoves.length) rep.rivalMoves.forEach(function (mv) {
      L.push('- ' + mv.text + (mv.targetName ? ' ｜ 同价位在售：' + mv.targetName + '（可跟降 ' + mv.suggestedCut + '% 回应）' : ' ｜ 同价位暂无在售机型'));
    });
    else L.push('- 本周友商没有明显动作');
    L.push('');
    L.push('## 秘书评估');
    var sec = (ai && ai.secretary && ai.secretary.length) ? ai.secretary : rep.secretary;
    sec.forEach(function (x) { L.push('- ' + x); });
    L.push('');
    L.push('## 下轮粉丝投稿');
    submissionsOf(rep).forEach(function (s) {
      L.push('- @' + s.handle + '：' + s.text);
      (s.checklist || []).forEach(function (c) { L.push('  - ✅ 核对：' + c); });
    });
    L.push('');
    L.push('## 清库倒计时');
    if (rep.clearance.length) rep.clearance.forEach(function (c) { L.push('- ' + c.name + '：' + c.dueLabel + '（还剩 ' + c.left + ' 周）'); });
    else L.push('- 当前没有清库中的机型');
    L.push('');
    var st = rep.stats;
    L.push('## 读数');
    L.push('- 在售 ' + st.onSale + ' 款 ｜ 预热 ' + st.preheat + ' 款 ｜ 累计销量 ' + st.totalWan + ' 万台 ｜ 口碑 ' + st.rep + ' ｜ 热度 ' + st.heat + (st.rank ? (' ｜ 性价比排名 ' + st.rank + '/' + st.rankTotal) : '') + ' ｜ 粉丝活跃度 ' + (rep.fansActivity != null ? rep.fansActivity : st.fansActivity || 55));
    if (st.top.length) L.push('- 本周销量榜：' + st.top.map(function (t, i) { return (i + 1) + '. ' + t.name + '（+' + t.weekSales + ' 万台）'; }).join(' ｜ '));
    L.push('');
    L.push('> 当前：' + rep.label + ' ｜ 下轮：' + rep.nextLabel);
    rep.directions.forEach(function (d) { L.push('- ' + d); });
    L.push('');
    return L.join('\n');
  }

  root.ZW_ENGINE = {
    WEEKS_PER_MONTH: WEEKS_PER_MONTH,
    clamp: clamp, round: round, pad2: pad2, mean: mean,
    calIdx: calIdx, calLabel: calLabel, nextCal: nextCal, labelToCal: labelToCal, idxToCal: idxToCal,
    isHorizon: isHorizon, HORIZON_IDX: HORIZON_IDX,
    horizonIdx: horizonIdx, horizonLabel: horizonLabel, syncPack: syncPack, getExtras: getExtras,
    allComps: allComps, allChipsSelf: allChipsSelf, allChipsBuy: allChipsBuy,
    packTemplate: packTemplate, validatePack: validatePack, importPack: importPack, clearPack: clearPack, exportWorldPack: exportWorldPack,
    ensureRivals: ensureRivals, pressureFactor: pressureFactor, rivalStep: rivalStep, attachRivalTargets: attachRivalTargets, RIVAL_BANDS: RIVAL_BANDS,
    RIVAL_LEVELS: RIVAL_LEVELS, rivalLevel: rivalLevel,
    eventOn: eventOn, rollEvent: rollEvent, chooseEvent: chooseEvent, ensureMods: ensureMods,
    promoSeasonOf: promoSeasonOf, nextPromoSeason: nextPromoSeason, LAUNCH_SCALE: LAUNCH_SCALE, PROMO_TIERS: PROMO_TIERS, promoPowerName: promoPowerName,
    fansActivity: fansActivity, applyFeedback: applyFeedback, benchmark: benchmark,
    awards: awards, awardsToMarkdown: awardsToMarkdown, submissionsOf: submissionsOf,
    uid: uid, chipShort: chipShort, priceText: priceText, fmtWan: fmtWan,
    defaultWorld: defaultWorld, newState: newState,
    compsFor: compsFor, avgCompPct: avgCompPct, valueScore: valueScore,
    weeklyBase: weeklyBase, firstSaleUnits: firstSaleUnits, stats: stats,
    addAction: addAction, removeAction: removeAction, validateAction: validateAction,
    actionTitle: actionTitle, normalizeLaunch: normalizeLaunch, settle: settle,
    splitList: splitList, possibleDirections: possibleDirections, reportToMarkdown: reportToMarkdown
  };
})(typeof window !== 'undefined' ? window : globalThis);
