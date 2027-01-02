/* 手机时代 · 模拟内核
 * 纯逻辑，不碰 DOM。浏览器与 Node 都能跑，方便做数值回测。
 */
(function (global) {
  'use strict';
  var PE = (global.PE = global.PE || {});
  var D = PE.data;
  var S = (PE.sim = {});

  var DAY = 86400000;
  var START_TS = Date.UTC(2010, 0, 1);
  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  /* ---------------- 基础工具 ---------------- */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(s) { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return s.seed / 4294967296; }
  function gauss(s) { return (rand(s) + rand(s) + rand(s) + rand(s) - 2) / 2; }
  function mean(a) { if (!a.length) return 0; var t = 0; for (var i = 0; i < a.length; i++) t += a[i]; return t / a.length; }

  function interp(table, x) {
    if (x <= table[0][0]) return table[0][1];
    if (x >= table[table.length - 1][0]) return table[table.length - 1][1];
    for (var i = 1; i < table.length; i++) {
      if (x <= table[i][0]) {
        var a = table[i - 1], b = table[i];
        var t = (x - a[0]) / (b[0] - a[0] || 1);
        return a[1] + (b[1] - a[1]) * t;
      }
    }
    return table[table.length - 1][1];
  }

  S.clamp = clamp;
  S.interp = interp;
  S.rand = rand;
  S.newSeed = function () { return (Math.random() * 0xffffffff) >>> 0; };

  /* 确定性哈希噪声（V3.11.7）：同一存档同一天结果一致，且不消耗 rand(state) 随机流，
   * 用于需求波动与友商消息抽取，避免打乱老存档原有的随机序列。返回 0~1。 */
  function hashNoise(state, salt) {
    var x = Math.sin((state.seed || 1) * 12.9898 + (state.day || 0) * 78.233 + (salt || 0) * 37.719) * 43758.5453;
    return x - Math.floor(x);
  }
  S.hashNoise = hashNoise;

  S.dateOf = function (day) {
    var d = new Date(START_TS + day * DAY);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, dom: d.getUTCDate() };
  };
  S.dateString = function (day) {
    var d = S.dateOf(day);
    return d.year + ' 年 ' + d.month + ' 月 ' + d.dom + ' 日';
  };
  S.dayToMonthIndex = function (day) {
    var d = S.dateOf(day);
    return (d.year - D.START_YEAR) * 12 + d.month - 1;
  };

  S.refPrice = function (year) { return 3200 + (year - D.START_YEAR) * 180; };

  function maxOf(list, key, year) {
    var m = 0;
    for (var i = 0; i < list.length; i++) if (list[i].year <= year && list[i][key] > m) m = list[i][key];
    return m;
  }
  function batteryScore(mah) { return mah / 70; }

  S.eraMaxRaw = function (year) {
    return 0.38 * maxOf(D.SOCS, 'perf', year)
      + 0.26 * maxOf(D.COMBOS, 'score', year)
      + 0.16 * maxOf(D.SCREENS, 'score', year)
      + 0.14 * maxOf(D.CAMERAS, 'score', year)
      + 0.06 * batteryScore(maxOf(D.BATTERIES, 'mah', year));
  };

  S.available = function (list, year) {
    return list.filter(function (c) { return c.year <= year; });
  };
  S.get = function (list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  };

  S.findPart = function (state, kind, id) {
    if (!state || !state.customParts) return null;
    var list = state.customParts[kind] || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  };

  S.partsOf = function (state, kind, baseList, year) {
    var out = S.available(baseList, year);
    if (state && state.customParts) {
      (state.customParts[kind] || []).forEach(function (p) { if (p.year <= year) out.push(p); });
    }
    return out;
  };

  /* ---------------- AI 研发：生成自定义配件 ---------------- */
  S.generatePart = function (state, kind) {
    var cost = 3.5e7;
    if (state.cash < cost) return { ok: false, msg: '研发需要 ' + fmtMoney(cost) };
    var year = state.year;
    var base = kind === 'screen' ? D.SCREENS : kind === 'camera' ? D.CAMERAS : D.BATTERIES;
    var pool = S.available(base, year);
    if (!pool.length) return { ok: false, msg: '当前年代还没有可参考的配件' };
    var src = pool.slice().sort(function (a, b) { return (b.score || b.mah) - (a.score || a.mah); })[0];
    var words = (D.PART_WORDS[kind] || ['革新']);
    var word = words[Math.floor(rand(state) * words.length)];
    var part = { id: 'cus_' + kind + '_' + state.day + '_' + (state.customParts[kind] || []).length, year: year, custom: true };

    if (kind === 'screen') {
      part.name = word + '屏 ' + src.inch + '"';
      part.inch = src.inch;
      part.res = '超分辨率';
      part.score = Math.min(100, src.score * 1.18 + 2);
      part.cost = Math.round(src.cost * 1.32);
      part.thin = (src.thin || 0) - 0.05;
    } else if (kind === 'camera') {
      part.name = word + '影像 ' + (src.name.match(/\d+万/) ? '' : '');
      part.name = word + '影像模组';
      part.score = Math.min(100, src.score * 1.16 + 2);
      part.cost = Math.round(src.cost * 1.34);
      part.note = '自研算法加持';
    } else {
      part.name = word + '电池 ' + Math.round(src.mah * 1.12) + 'mAh';
      part.mah = Math.round(src.mah * 1.12);
      part.cost = Math.round(src.cost * 1.22);
    }

    state.cash -= cost;
    state.customParts[kind].push(part);
    state.stats.rd += cost;
    S.pushNews(state, '🧪 AI 研发中心产出新配件：' + part.name + '。', 'good');
    return { ok: true, part: part, cost: cost };
  };

  var _featMaxCache = {};
  S.eraFeatMax = function (year) {
    if (_featMaxCache[year]) return _featMaxCache[year];
    var list = S.available(D.FEATURES, year).slice().sort(function (a, b) { return b.wow - a.wow; }).slice(0, 10);
    var sum = list.reduce(function (a, f) { return a + f.wow; }, 0);
    _featMaxCache[year] = Math.max(30, sum * 0.8);
    return _featMaxCache[year];
  };

  /* ---------------- 机型属性计算 ---------------- */
  S.phoneStats = function (spec, year, style, state) {
    var soc = S.get(D.SOCS, spec.soc) || (state ? S.findPart(state, 'soc', spec.soc) : null);
    var combo = spec.combo ? S.get(D.COMBOS, spec.combo) : null;
    var ram = combo ? null : (S.get(D.RAMS, spec.ram) || (state ? S.findPart(state, 'ram', spec.ram) : null));
    var sto = combo ? null : (S.get(D.STORAGES, spec.sto) || (state ? S.findPart(state, 'sto', spec.sto) : null));
    var scr = S.get(D.SCREENS, spec.scr) || (state ? S.findPart(state, 'screen', spec.scr) : null);
    var cam = S.get(D.CAMERAS, spec.cam) || (state ? S.findPart(state, 'camera', spec.cam) : null);
    var bat = S.get(D.BATTERIES, spec.bat) || (state ? S.findPart(state, 'battery', spec.bat) : null);
    var mat = S.get(D.MATERIALS, spec.mat);
    var shp = S.get(D.SHAPES, spec.shp);
    if (!soc || !scr || !cam || !bat || !mat || !shp) return null;
    if (!combo && (!ram || !sto)) return null;
    var memScore = combo ? combo.score : (ram.score * 0.62 + sto.score * 0.38);
    var memCost = combo ? combo.cost : (ram.cost + sto.cost);
    var memGb = combo ? combo.ramGb : ram.gb;
    var memName = combo ? combo.name : (ram.name + ' + ' + sto.name);
    var form = S.get(D.FORMS, spec.form) || D.FORMS[0];
    style = style || D.STYLES[0];

    var feats = (spec.features || []).map(function (id) { return S.get(D.FEATURES, id); }).filter(Boolean);
    var featCost = feats.reduce(function (a, f) { return a + f.cost; }, 0);
    var featRaw = feats.reduce(function (a, f) { return a + f.wow; }, 0);

    // 副摄组合
    var lenses = (spec.lenses || []).map(function (id) { return S.get(D.LENSES, id); }).filter(Boolean);
    var lensScore = lenses.reduce(function (a, l) { return a + l.score; }, 0);
    var lensCost = lenses.reduce(function (a, l) { return a + l.costK; }, 0);
    var lensThick = lenses.reduce(function (a, l) { return a + l.thick; }, 0);
    var lensWeight = lenses.reduce(function (a, l) { return a + l.weight; }, 0);
    var light = S.get(D.LIGHTNESS, spec.lightness || 'std') || D.LIGHTNESS[0];

    var camOis = cam.ois === undefined ? (cam.year >= 2016) : cam.ois;
    var camSensor = cam.sensor || 1;
    var camScore = cam.score * (camOis ? 1.05 : 0.94) * camSensor * (1 + lensScore);
    var camCost = cam.cost * (1 + lensCost);
    var camName = cam.name + (lenses.length ? ' + ' + lenses.map(function (l) { return l.name; }).join(' + ') : ' · 单摄');

    var scrHz = scr.hz || 60;
    var scrNits = scr.nits || 400;
    var scrScore = scr.score * (1 + Math.max(0, scrHz - 60) / 400 + Math.max(0, scrNits - 400) / 4000);

    var fold = form.id === 'fold' || form.id === 'flip' || shp.id === 'shp9';
    var baseThick = interp([[2010, 10.9], [2012, 9.8], [2014, 8.9], [2016, 8.0], [2018, 7.8], [2020, 7.8], [2022, 7.9], [2024, 8.0], [2025, 8.0]], year);
    var thickness = baseThick + (bat.mah - 2800) / 1000 * 0.36 + (scr.inch - 5.0) * 0.22 + mat.thick + (scr.thin || 0) + (fold ? 2.2 : 0) + form.thick + lensThick + light.thick;
    thickness = Math.max(4.8, thickness);

    var weight = 78 + scr.inch * scr.inch * 1.15 + bat.mah * 0.019 + mat.g + (fold ? 40 : 0) + form.weight + lensWeight + light.weight;

    var thinScore = clamp(62 + (baseThick - thickness) * 12, 0, 100);
    var cut = S.get(D.CUTOUTS, spec.cutout || 'none') || D.CUTOUTS[0];
    var designRaw = clamp(28 + (baseThick - thickness) * 8 + mat.design * 1.7 + shp.design * 1.2 + (218 - weight) * 0.16 + form.design + (style.designAdd || 0) + cut.design, 0, 100);

    var rawSpec = 0.38 * (soc.perf * (style.perfMult || 1))
      + 0.26 * memScore
      + 0.16 * scrScore
      + 0.14 * (camScore * (style.camMult || 1))
      + 0.06 * batteryScore(bat.mah)
      + 0.02 * Math.min(1, (bat.watt || 10) / 120);

    var parts = (soc.cost + memCost + scr.cost + camCost + bat.cost + mat.cost + featCost + cut.cost) * light.costK;
    var bom = parts * form.bom * (style.bomMult || 1) + 52 + (year - 2010) * 3.2 + 8;

    // 散热 / 续航短板（功耗按所处时代相对判断）
    var eraPowerMax = maxOf(D.SOCS, 'power', year);
    var flaws = 0;
    var flawNotes = [];
    if (soc.power < eraPowerMax * 0.55) { flaws += 1.4; flawNotes.push('这颗芯片发热明显'); }
    if (year >= 2014 && year - (combo ? combo.year : ram.year) >= 2 && memGb < (year - 2010) * 1.2) { flaws += 0.8; flawNotes.push('内存偏小，多任务吃力'); }
    if (batteryScore(bat.mah) < 18) { flaws += 0.5; flawNotes.push('电池偏小'); }
    if (thickness > 10.5) { flaws += 0.4; flawNotes.push('机身偏厚'); }

    // 整机调校（V3.9.0 自定义）：性能 / 均衡(默认) / 省电，给每台机器自己的性格
    var tune = spec.tune || 'std';
    var tuneNote = '';
    if (tune === 'perf') {
      rawSpec *= 1.06;
      bom *= 1.02;
      flaws += 0.5;
      flawNotes.push('性能调校激进，高负载发热明显');
    } else if (tune === 'eco') {
      rawSpec *= 0.94;
      flaws = Math.max(-0.6, flaws - 0.4);
      tuneNote = '省电调校：发热更少、续航更稳，极限性能 −6%';
    }

    return {
      soc: soc, ram: ram, sto: sto, combo: combo, memScore: memScore, memName: memName,
      scr: scr, cam: cam, bat: bat, mat: mat, shp: shp, feats: feats,
      lenses: lenses, lensScore: lensScore, camScore: camScore, camName: camName,
      lightness: light,
      form: form,
      formDemand: form.demand,
      rawSpec: rawSpec,
      specN: clamp(rawSpec / S.eraMaxRaw(year), 0, 1.6),
      designRaw: designRaw,
      designN: designRaw / 100,
      featN: clamp(featRaw / S.eraFeatMax(year), 0, 1),
      thickness: Math.round(thickness * 10) / 10,
      weight: Math.round(weight),
      bom: Math.round(bom),
      flaws: flaws,
      flawNotes: flawNotes,
      tune: tune,
      tuneNote: tuneNote,
      display: form.name + ' · ' + scr.inch + '" ' + scr.res + ' · ' + soc.name + ' · ' + memName + ' · ' + camName
    };
  };

  S.specFromEra = function (year, tier) {
    // 用于竞品：根据实力档位拼一套参数
    var socList = S.available(D.SOCS, year);
    var ramList = S.available(D.RAMS, year);
    var stoList = S.available(D.STORAGES, year);
    var scrList = S.available(D.SCREENS, year);
    var camList = S.available(D.CAMERAS, year);
    var batList = S.available(D.BATTERIES, year);
    var matList = S.available(D.MATERIALS, year);
    var shpList = S.available(D.SHAPES, year);
    function pick(list, key) {
      var sorted = list.slice().sort(function (a, b) { return a[key] - b[key]; });
      var idx = clamp(Math.round(tier * (sorted.length - 1)), 0, sorted.length - 1);
      return sorted[idx];
    }
    return {
      soc: pick(socList, 'perf').id,
      ram: pick(ramList, 'score').id,
      sto: pick(stoList, 'score').id,
      scr: pick(scrList, 'score').id,
      cam: pick(camList, 'score').id,
      bat: pick(batList, 'mah').id,
      mat: pick(matList, 'design').id,
      shp: pick(shpList, 'design').id,
      features: []
    };
  };

  /* ---------------- 市场分段 ---------------- */
  S.bands = function (year) {
    var ref = S.refPrice(year);
    var t = year - D.START_YEAR;
    var s0 = clamp(0.35 - t * 0.010, 0.18, 0.38);
    var s1 = clamp(0.40 - t * 0.005, 0.28, 0.42);
    var s2 = clamp(0.18 + t * 0.006, 0.16, 0.28);
    var s3 = Math.max(0.05, 1 - s0 - s1 - s2);
    return [
      { id: 'b0', name: '入门', max: ref * 0.18, share: s0 },
      { id: 'b1', name: '中低端', max: ref * 0.38, share: s1 },
      { id: 'b2', name: '中高端', max: ref * 0.70, share: s2 },
      { id: 'b3', name: '旗舰', max: Infinity, share: s3 }
    ];
  };
  S.bandOf = function (price, year) {
    var b = S.bands(year);
    for (var i = 0; i < b.length; i++) if (price < b[i].max) return b[i];
    return b[b.length - 1];
  };

  S.marketUnits = function (region, year) { return interp(region.units, year) * 1e6; };

  S.seasonFactor = function (region, month) {
    var k = MONTHS[month - 1];
    return region.season[k] || 1;
  };

  /* ---------------- 新游戏 ---------------- */
  S.newGame = function (opts) {
    opts = opts || {};
    var diff = D.DIFFICULTIES.filter(function (d) { return d.id === (opts.difficulty || 'normal'); })[0] || D.DIFFICULTIES[2];
    var origin = D.ORIGINS.filter(function (o) { return o.id === (opts.origin || 'small'); })[0] || D.ORIGINS[1];
    var style = D.STYLES.filter(function (s) { return s.id === (opts.style || 'geek'); })[0] || D.STYLES[0];
    // V3.17.12 时代剧本：起始年份由剧本决定（覆盖外部传入的 startYear）
    var scenarioDef = null;
    if (opts.scenario && D.SCENARIOS) {
      for (var sci = 0; sci < D.SCENARIOS.length; sci++) {
        if (D.SCENARIOS[sci].id === opts.scenario) { scenarioDef = D.SCENARIOS[sci]; break; }
      }
    }
    var sy = Math.max(D.START_YEAR, Math.min(D.END_YEAR, opts.startYear || D.START_YEAR));
    if (scenarioDef) sy = scenarioDef.year;
    // V3.17.12 自定义启动资金（UI 换算后的元）；之后再参与剧本/挑战的资金倍率
    var initCapital = (opts.startCapital != null) ? opts.startCapital : origin.capital;

    var state = {
      version: 1,
      startYear: sy,
      seed: opts.seed || S.newSeed(),
      day: 0,
      year: D.START_YEAR,
      month: 1,
      dom: 1,
      brandName: opts.brandName || '未命名',
      difficulty: diff,
      origin: origin,
      style: style,
      channel: 'online',
      trait: opts.trait || 'none',
      aiRivals: opts.aiRivals !== false,
      rivalCounterplay: opts.rivalCounterplay !== false,   // 对手反制总开关（V3.8.0）
      subBrands: [],
      shock: null,
      cash: initCapital,
      startCapital: initCapital,
      credit: diff.credit,
      debt: 0,
      debtRate: diff.loanRate || 0.11,
      mannaUsed: 0,
      brand: clamp(origin.brand + (style.brandAdd || 0), 1, 100),
      capacity: 3000,
      productionTarget: 3000,
      autoProduction: true,
      autoPrice: false,
      autoCapacity: true,           // 自动扩产开关（V3.11.7）：排产超产能时按缺口自动买产能
      demandMode: 'normal',         // 需求波动档（V3.11.7）：calm / normal / wild
      rivalNews: 'std',             // 友商消息频率（V3.11.7）：off / low / std / high
      rivalNewsLog: [],             // 最近友商消息（市场页行业情报展示）
      rivalNewsDay: -999,
      rivalActions: [],             // 活的对手动作记录（行业情报「对手动作 · 应对卡」，关闭活的对手时不记录）
      eventMode: 'std',             // 随机事件频率：low / std / high
      shockMode: 'std',             // 市场波动频率：low / std / high
      rivalAggr: 'std',             // 对手攻势强度：mild / std / fierce（仅活的对手生效）
      marks: [],                    // 经营曲线事件打点（发布/改款/促销/对手）
      monthReports: [],             // 经营月报（最近 24 期）
      marketing: { daily: 0, brandShare: 0.5 },
      mktEffect: 0,
      regions: D.REGIONS.map(function (r) {
        return { id: r.id, entered: r.id === 'cn', ramp: r.id === 'cn' ? 1 : 0, share: 0, units: 0 };
      }),
      products: [],
      competitors: D.BRANDS.map(function (b) {
        return {
          id: b.id, name: b.name, country: b.country, tier: 0, aware: 0,
          priceMult: b.priceMult, cadence: b.cadence, series: b.series,
          curve: b.curve, halo: b.halo || null, regionBias: b.regionBias || null,
          entry: b.entry, exit: b.exit, phones: [], nextRelease: 0, gen: 0,
          active: false
        };
      }),
      flags: {},
      customParts: { screen: [], camera: [], battery: [], soc: [], ram: [], sto: [], feature: [] },
      rd: [],
      news: [],
      pendingEvent: null,
      eventCooldown: {},
      stats: {
        launched: 0, units: 0, revenue: 0, profit: 0, bestMonth: 0, bestShare: 0, bestProduct: 0,
        peakCash: initCapital, rd: 0, services: 0, ipoRaise: 0, spinCash: 0,
        supplySaving: 0, osMaint: 0, osExpired: 0, tradeinSubsidy: 0, tradeinUnits: 0,
        writeDown: 0, promoSpend: 0, promoCost: 0, acquired: 0, rivalsDead: 0, poached: 0
      },
      milestones: [],
      history: [],
      monthAcc: { units: 0, revenue: 0, cost: 0, day: 0, profit: 0, lost: 0, capShortDays: 0, stockoutDays: 0, services: 0 },
      gameOver: null,
      finished: false,
      lastEventDay: -999,
      tickCount: 0,
      patents: 0,            // 专利池（V3.7.0 专利战）
      patentCd: {},          // 起诉冷却（竞品 id -> day）
      rivalCooldown: {},     // 对手反制冷却
      stance: null,          // 已采纳的战略（V3.7.0 推演卡）
      director: null,        // 导演系统剧本站位（V3.7.0）
      /* V3.17.12 新功能状态（旧存档由 normalizeSave / ensure 兜底） */
      ipo: null,             // 未上市为 null；上市后见 S.doIPO
      eco: { devices: 0, level: 0, dayRevenue: 0, monthRevenue: 0, totalRevenue: 0 },
      autoRival: false,      // 自动应对对手动作（默认关）
      tech: { pts: 0, points: 0, total: 0, unlocked: [] },
      scenarioId: null, challengeId: null,
      scenario: null, challenge: null,
      growthMult: 1, rdCostMult: 1, successAdd: 0,
      supply: null, finAcc: null, finQuarters: [], finTrack: { capex: 0, rdInvest: 0 },
      community: null, tradein: null, series: null, rivals: null, ownedBrands: [], acquisitions: [],
      promoCal: null, team: null, hallSaved: false, legacy: { techCarry: false, legacyId: null, templateId: null, applied: [] },
      legacyLaunchRating: 0, finWarnDay: -999,
      sandboxCustom: false, expand: null
    };

    state.competitors.forEach(function (c, i) {
      c.nextRelease = 20 + Math.floor(rand(state) * 90) + i * 4;
      c.mind = D.RIVAL_MINDS[Math.floor(rand(state) * D.RIVAL_MINDS.length)];
    });

    if (sy > D.START_YEAR) {
      state.day = Math.round((Date.UTC(sy, 0, 1) - START_TS) / DAY);
      var d0 = S.dateOf(state.day);
      state.year = d0.year; state.month = d0.month; state.dom = d0.dom;
    }
    S.seedMarket(state);
    S.directorTick(state);

    // V3.17.12 开场模式：先应用资金/品牌/负债/开关修正，再推「公司成立」新闻
    S.applyStartMode(state, opts.scenario || null, opts.challenge || null);
    if (opts.sandbox && opts.sandbox.on) S.expandApplySandbox(state, opts.sandbox);
    S.ensureRound3(state);
    if (opts.legacy) S.applyLegacy(state, opts.legacy);

    S.pushNews(state, '公司成立。账上 ' + fmtMoney(state.cash) + '，团队 ' + (origin.id === 'garage' ? '六个人' : '几百号人') + '。', 'info');
    S.rollYearGoals(state);
    return state;
  };

  /* 起始年份：新档直接读 state.startYear；老存档缺字段时依次用
     「公司成立」新闻日期、历史首条记录年份兜底，最后退回 D.START_YEAR */
  S.startYear = function (state) {
    if (!state) return D.START_YEAR;
    if (state.startYear) return state.startYear;
    var news = state.news || [];
    for (var i = news.length - 1; i >= 0; i--) {
      var n = news[i];
      if (n && typeof n.text === 'string' && n.text.indexOf('公司成立') === 0) {
        return S.dateOf(n.day).year;
      }
    }
    if (state.history && state.history.length && state.history[0].y) return state.history[0].y;
    return D.START_YEAR;
  };

  function fmtMoney(v) {
    var n = Math.abs(v);
    if (n >= 1e8) return (v / 1e8).toFixed(2) + ' 亿';
    if (n >= 1e4) return (v / 1e4).toFixed(0) + ' 万';
    return Math.round(v) + '';
  }
  S.fmtMoney = fmtMoney;

  /* ---------------- 新闻 ---------------- */
  S.pushNews = function (state, text, type) {
    state.news.unshift({ day: state.day, text: text, type: type || 'info' });
    if (state.news.length > 160) state.news.length = 160;
  };

  // 经营曲线事件打点（发布 / 改款 / 促销 / 对手出手），只保留最近 400 条
  S.addMark = function (state, k, label) {
    if (!state.marks) state.marks = [];
    state.marks.push({ day: state.day, k: k, label: label });
    if (state.marks.length > 400) state.marks.splice(0, state.marks.length - 400);
  };

  /* ---------------- 竞品 ---------------- */
  S.curveAt = function (curve, year) {
    if (!curve || !curve.length) return 0.5;
    return interp(curve, year);
  };

  S.breakthroughCount = function (state) {
    var n = 0;
    var cp = state.customParts || {};
    Object.keys(cp).forEach(function (k) {
      (cp[k] || []).forEach(function (p) { if (p.breakthrough) n++; });
    });
    return n;
  };

  /* 对手反制总开关（V3.8.0）：关掉后人格与针对动作全部失效，
   * 竞品回到「只按自己的节奏发新机」的安静模式（平行宇宙体验）。 */
  S.activeMind = function (state, c) {
    if (!state || !c) return null;
    if (!state.aiRivals || state.rivalCounterplay === false) return null;
    if (!c.mind) c.mind = D.RIVAL_MINDS[(c.id.charCodeAt(0) * 7 + c.id.length * 3 + (state.seed || 0)) % D.RIVAL_MINDS.length];
    return c.mind;
  };

  S.updateCompetitors = function (state) {
    S.rivalsEnsure(state);
    var year = state.year;
    var eraMax = S.eraMaxRaw(year);
    var lead = state.aiRivals ? S.breakthroughCount(state) : 0;
    state.competitors.forEach(function (c) {
      if (c.fin && c.fin.alive === false) {
        c.active = false;
        if (c.phones && c.phones.length) c.phones.length = 0;
        return;
      }
      var live = year >= c.entry && year < c.exit;
      c.active = live;
      if (!live) {
        if (c.phones.length) c.phones.length = 0;
        return;
      }
      // 老存档补人格（V3.7.0；V3.8.0 起受对手反制开关控制）
      var mind = S.activeMind(state, c);
      c.tier = clamp((S.curveAt(c.curve, year) + lead * 0.008 + gauss(state) * 0.015) * ((mind && mind.tierK) || 1), 0.12, 1);
      var haloBase = c.halo ? S.curveAt(c.halo, year) : clamp(0.12 + c.tier * 0.98, 0, 1);
      c.aware = clamp(haloBase + gauss(state) * 0.01, 0.05, 1);

      c.phones = c.phones.filter(function (p) { return state.day - p.launchDay < c.cadence * 2.3; });

      // 老机型降价
      c.phones.forEach(function (p) {
        var age = state.day - p.launchDay;
        if (age > 150 && age % 45 === 0 && rand(state) < 0.5) p.price = Math.max(399, Math.round(p.price * 0.95 / 10) * 10 - 1);
      });

      if (state.day >= c.nextRelease) {
        S.releaseCompetitorPhone(state, c, eraMax);
        var fast = state.aiRivals && ((state.regions[0] && state.regions[0].share) || 0) > 0.05 ? 0.82 : 1;
        c.nextRelease = state.day + Math.max(30, Math.round(c.cadence * (0.8 + rand(state) * 0.5) * fast * ((mind && mind.cadenceK) || 1)));
      }
    });
  };

  S.releaseCompetitorPhone = function (state, c, eraMax, ageDays) {
    if (!c || c.active === false || (c.fin && c.fin.alive === false)) return;
    var tier = clamp(c.tier * (0.9 + rand(state) * 0.2), 0.1, 1);
    var ref = S.refPrice(state.year);
    var price = ref * c.priceMult * (0.16 + 0.95 * Math.pow(tier, 1.9)) * (0.92 + rand(state) * 0.16);
    if (state.aiRivals) {
      var myShare = (state.regions[0] && state.regions[0].share) || 0;
      if (myShare > 0.02) price *= 1 - Math.min(0.15, myShare * 1.3);
    }
    var mind2 = S.activeMind(state, c);
    price *= (mind2 && mind2.priceK) || 1;
    price = Math.max(399, Math.round(price / 100) * 100 - 1);
    var rawScore = tier * eraMax * (0.90 + 0.10 * tier);
    var rating = clamp(58 + tier * 34 + gauss(state) * 6 + ((mind2 && mind2.ratingAdd) || 0), 40, 98);
    c.gen++;
    var name = c.series[c.gen % c.series.length] + ' ' + (state.year - 2009);
    c.phones.push({
      id: c.id + '_' + state.day + '_' + c.gen,
      brandId: c.id, brandName: c.name,
      name: name, price: price, rawScore: rawScore, rating: rating,
      launchDay: state.day - (ageDays || 0), band: S.bandOf(price, state.year).id
    });
    if (c.phones.length > 3) c.phones.shift();
    // V3.11.7 友商消息：竞品日常发新机也播报一条（开局铺货 seedMarket 传了 ageDays，不播）
    if (ageDays === undefined && c.phones.length) {
      pushRivalNews(state, '【友商消息】' + c.name + ' 发布 ' + name + '，定价 ¥' + price + '，主打' + S.bandOf(price, state.year).name + '价位。', 'info');
    }
  };

  /* ---------------- 友商消息（V3.11.7） ----------------
   * 频率由 state.rivalNews 控制：off 关闭 / low 约 12 天一条 / std 约 6 天一条 / high 约 3 天一条。
   * 日常是行业动态（D.RIVAL_NEWS 模板），竞品发新机另外播报；同时汇总到市场页「行业情报」。 */
  S.rivalNewsMode = function (state) {
    var id = (state && state.rivalNews) || 'std';
    var list = D.RIVAL_NEWS_MODES || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[2] || { id: 'std', name: '标准', days: 6 };
  };

  function pushRivalNews(state, text, kind) {
    var mode = S.rivalNewsMode(state);
    if (!mode || mode.id === 'off') return;
    S.pushNews(state, text, kind || 'info');
    if (!state.rivalNewsLog) state.rivalNewsLog = [];
    state.rivalNewsLog.unshift({ day: state.day, text: text, kind: kind || 'info' });
    if (state.rivalNewsLog.length > 24) state.rivalNewsLog.length = 24;
  }
  S.pushRivalNews = pushRivalNews;

  S.rivalNewsTick = function (state) {
    var mode = S.rivalNewsMode(state);
    if (!mode || !mode.days) return;
    var last = state.rivalNewsDay === undefined ? -999 : state.rivalNewsDay;
    if (state.day - last < Math.max(1, Math.floor(mode.days / 2))) return;
    if (hashNoise(state, 7) > 1 / mode.days) return;
    var act = state.competitors.filter(function (c) { return c.active; });
    if (!act.length) return;
    var tpls = D.RIVAL_NEWS || [];
    if (!tpls.length) return;
    var c = act[Math.floor(hashNoise(state, 8) * act.length) % act.length];
    var t = tpls[Math.floor(hashNoise(state, 9) * tpls.length) % tpls.length];
    var ph = c.phones && c.phones.length ? c.phones[c.phones.length - 1] : null;
    var series = (c.series && c.series[0]) || '新机';
    var txt = t.t
      .replace(/\{name\}/g, c.name)
      .replace(/\{series\}/g, series)
      .replace(/\{phone\}/g, ph ? ph.name : series)
      .replace(/\{price\}/g, ph ? String(ph.price) : '')
      .replace(/\{country\}/g, c.country || '');
    if (state.news && state.news[0] && state.news[0].text === txt) return;
    state.rivalNewsDay = state.day;
    pushRivalNews(state, txt, t.k || 'info');
  };

  S.seedMarket = function (state) {
    var eraMax = S.eraMaxRaw(state.year);
    state.competitors.forEach(function (c) {
      if (state.year < c.entry || state.year >= c.exit) return;
      c.tier = clamp(S.curveAt(c.curve, state.year), 0.12, 1);
      c.aware = clamp(c.halo ? S.curveAt(c.halo, state.year) : 0.12 + c.tier * 0.98, 0.05, 1);
      c.active = true;
      var n = c.id === 'apple' ? 1 : 2;
      for (var i = 0; i < n; i++) {
        S.releaseCompetitorPhone(state, c, eraMax, 30 + i * 70 + Math.floor(rand(state) * 40));
      }
      c.nextRelease = 20 + Math.floor(rand(state) * 90);
    });
  };

  S.brandBias = function (c, regionId) {
    if (!c.regionBias) return 1;
    return c.regionBias[regionId] || 1;
  };

  /* ---------------- 活的对手：人格化反制（V3.7.0） ----------------
   * 每 30 天跑一次：按对手人格与「你的压力」决定是否出手反制。
   * 压力 = 你的中国份额 + 你是否有同价位且评分不落下风的机型。 */
  S.rivalMindsTick = function (state) {
    if (!state.aiRivals || state.rivalCounterplay === false) return;   // V3.8.0 总开关（关闭时也不记录应对卡）
    if (!state.rivalCooldown) state.rivalCooldown = {};
    var live = state.products.filter(function (p) { return p.active && !p.discontinued; });
    if (!live.length) return;
    var aggrDef = { k: 1 };
    (D.RIVAL_AGGR_MODES || []).forEach(function (m) { if (m.id === (state.rivalAggr || 'std')) aggrDef = m; });
    var aggrK = aggrDef.k || 1;
    var share = (state.regions[0] && state.regions[0].share) || 0;
    var year = state.year;
    var myBands = {};
    live.forEach(function (p) {
      var b = S.bandOf(p.price, year).id;
      myBands[b] = Math.max(myBands[b] || 0, p.rating || 60);
    });
    state.competitors.forEach(function (c) {
      var mind = S.activeMind(state, c);
      if (!c.active || !mind) return;
      if ((state.rivalCooldown[c.id] || 0) > state.day) return;
      if (!c.phones.length) return;
      var outspec = c.phones.some(function (cp) {
        var b = S.bandOf(cp.price, year).id;
        return myBands[b] !== undefined && myBands[b] >= cp.rating - 2;
      });
      var pressure = 0.18 + Math.min(0.5, share * 5) + (outspec ? 0.3 : 0);
      if (rand(state) >= mind.aggr * pressure * aggrK) return;

      var alert;
      var cd;
      if (mind.id === 'price') {
        c.phones.forEach(function (p) { p.price = Math.max(399, Math.round(p.price * 0.9 / 10) * 10 - 1); });
        state.flags.demandHit = Math.max(state.flags.demandHit || 0, 15);
        alert = c.name + ' 对你发动价格战，主力机型全线降价 10%';
        cd = 150;
      } else if (mind.id === 'camera') {
        S.releaseCompetitorPhone(state, c, S.eraMaxRaw(year));
        alert = c.name + ' 发布影像对标机，正面硬刚你的主力';
        cd = 150;
      } else if (mind.id === 'premium') {
        c.aware = clamp(c.aware + 0.06, 0.05, 1);
        alert = c.name + ' 加大品牌投放，声量上涨 6 个百分点';
        cd = 180;
      } else if (mind.id === 'spam') {
        c.nextRelease = state.day + 5;
        alert = c.name + ' 提前发布节奏，新机 5 天后到店';
        cd = 120;
      } else if (mind.id === 'tech') {
        c.tier = Math.min(1, c.tier + 0.05);
        alert = c.name + ' 开技术发布会，实力 +5%';
        cd = 200;
      } else {
        state.flags.demandHit = Math.max(state.flags.demandHit || 0, 10);
        alert = c.name + ' 推出生态捆绑促销，分流了关注';
        cd = 160;
      }
      c.lastCounter = state.day;
      state.rivalCooldown[c.id] = state.day + cd;
      state.rivalAlert = { day: state.day, text: alert };
      S.pushNews(state, '⚔️ ' + alert + '。', 'bad');
      // 对手动作记录：供市场页「对手动作 · 应对卡」使用（只在活的对手开启时走到这里）
      if (!state.rivalActions) state.rivalActions = [];
      state.rivalActions.unshift({
        id: 'ra' + state.day + '_' + c.id, day: state.day,
        rivalId: c.id, rivalName: c.name, mind: mind.id,
        action: mind.id === 'price' ? 'pricecut' : mind.id === 'camera' ? 'benchmark' : mind.id,
        text: alert, resolved: false, resolution: ''
      });
      if (state.rivalActions.length > 8) state.rivalActions.length = 8;
      S.addMark(state, 'rival', c.name + '出手');
    });
  };

  /* ---------------- 对手动作应对卡 ----------------
   * 与「活的对手」强绑定：首页关闭「竞品 AI 策略」或「对手反制（活的对手）」后，
   * 不记录动作、不显示卡片、应对接口直接拒绝。 */
  S.rivalResponseActive = function (state) {
    return !!(state && state.aiRivals && state.rivalCounterplay !== false);
  };

  // 当前待应对的对手动作（60 天内、未处理）
  S.rivalResponseList = function (state) {
    if (!S.rivalResponseActive(state)) return [];
    var win = (D.RIVAL_RESPONSE && D.RIVAL_RESPONSE.windowDays) || 60;
    return (state.rivalActions || []).filter(function (a) { return !a.resolved && state.day - a.day <= win; });
  };

  // 对比信息：对手最近的同价位机型 vs 你在同价位卖得最好的机型
  S.rivalResponseInfo = function (state, act) {
    var c = state.competitors.filter(function (x) { return x.id === act.rivalId; })[0];
    var live = state.products.filter(function (p) { return p.active && !p.discontinued; });
    var rp = null;
    if (c && c.phones.length) {
      var newest = c.phones[c.phones.length - 1];
      var rb = S.bandOf(newest.price, state.year).id;
      var inBand = c.phones.filter(function (cp) { return S.bandOf(cp.price, state.year).id === rb; });
      rp = inBand.length ? inBand[inBand.length - 1] : newest;
    }
    var rBand = rp ? S.bandOf(rp.price, state.year).id : null;
    var mine = null;
    live.forEach(function (p) {
      var b = S.bandOf(p.effPrice || p.price, state.year).id;
      if (b === rBand && (!mine || (p.lastSales || 0) > (mine.lastSales || 0))) mine = p;
    });
    var sameBand = !!mine;
    if (!mine && live.length) {
      live.forEach(function (p) { if (!mine || (p.lastSales || 0) > (mine.lastSales || 0)) mine = p; });
    }
    return { rival: c || null, rp: rp || null, mine: mine || null, sameBand: sameBand, bandName: rp ? S.bandOf(rp.price, state.year).name : '' };
  };

  S.rivalDefend = function (state, actId, kind) {
    if (!S.rivalResponseActive(state)) return { ok: false, msg: '「活的对手」未开启，应对卡不可用' };
    var act = (state.rivalActions || []).filter(function (a) { return a.id === actId; })[0];
    if (!act) return { ok: false, msg: '找不到这条对手动作' };
    if (act.resolved) return { ok: false, msg: '这条动作已经处理过了' };
    var cfg = D.RIVAL_RESPONSE || { prCost: 8e6, prDays: 30, prMult: 1.06, promoRate: 0.92, promoDays: 30, windowDays: 60 };
    if (state.day - act.day > cfg.windowDays) {
      act.resolved = true; act.resolution = 'expired';
      return { ok: false, msg: '已经过去 ' + cfg.windowDays + ' 天，这条动作过期了' };
    }
    if (kind === 'dismiss') {
      act.resolved = true; act.resolution = 'ignored'; act.resolvedDay = state.day;
      return { ok: true, msg: '已忽略这条对手动作' };
    }
    if (kind === 'promo') {
      var info = S.rivalResponseInfo(state, act);
      var p = info.mine;
      if (!p) return { ok: false, msg: '没有在售机型可以跟价' };
      if (p.promo) return { ok: false, msg: '「' + p.name + '」已经在促销中' };
      var r = S.startPromo(state, p.id, cfg.promoDays, cfg.promoRate);
      if (!r.ok) return r;
      act.resolved = true; act.resolution = 'promo'; act.resolvedDay = state.day; act.responseProduct = p.name;
      return { ok: true, msg: '已对「' + p.name + '」跟价促销：9.2 折 ' + cfg.promoDays + ' 天' };
    }
    if (kind === 'pr') {
      if ((state.flags.prPush || 0) > 0) return { ok: false, msg: '公关投放还在生效（还剩 ' + state.flags.prPush + ' 天）' };
      if (state.cash < cfg.prCost) return { ok: false, msg: '现金不足 ' + fmtMoney(cfg.prCost) + '，投不起' };
      state.cash -= cfg.prCost;
      state.flags.prPush = cfg.prDays;
      state.brand = clamp(state.brand + 0.5, 0, 100);
      S.pushNews(state, '📣 应对「' + act.rivalName + '」：投入 ' + fmtMoney(cfg.prCost) + ' 做一轮公关投放，' + cfg.prDays + ' 天内全系需求 +' + Math.round((cfg.prMult - 1) * 100) + '%、品牌 +0.5。', 'info');
      act.resolved = true; act.resolution = 'pr'; act.resolvedDay = state.day;
      return { ok: true, msg: '公关投放已启动：' + cfg.prDays + ' 天全系需求 +' + Math.round((cfg.prMult - 1) * 100) + '%' };
    }
    return { ok: false, msg: '未知的应对方式' };
  };

  /* ---------------- 导演系统（V3.7.0） ----------------
   * 每 30 天评估剧本站位：蛰伏 / 爬坡 / 统治 / 危机。
   * 作用：① 微调事件池（统治期多敲打、危机期多转机）；② 避免连续同类事件；
   * ③ 给顾问一句「导演手记」，让玩家读懂当前剧情。 */
  S.directorTick = function (state) {
    var share = (state.regions[0] && state.regions[0].share) || 0;
    var live = state.products.filter(function (p) { return p.active && !p.discontinued; });
    var bestR = 60;
    live.forEach(function (p) { bestR = Math.max(bestR, p.rating || 60); });
    var score = 0;
    score += state.brand >= 70 ? 2 : state.brand >= 45 ? 1 : state.brand < 25 ? -1 : 0;
    score += share >= 0.08 ? 2 : share >= 0.03 ? 1 : 0;
    score += state.cash > 5e8 ? 1 : state.cash < 0 ? -2 : state.cash < 3e7 ? -1 : 0;
    score += bestR >= 82 ? 1 : bestR < 62 ? -1 : 0;
    var phase = score >= 4 ? 'dominant' : score >= 2 ? 'rise' : score >= 0 ? 'steady' : 'crisis';
    state.director = { phase: phase, score: score, day: state.day };
    return state.director;
  };

  S.directorPhaseName = function (phase) {
    return { dominant: '统治期', rise: '爬坡期', steady: '平稳期', crisis: '危机期' }[phase] || '平稳期';
  };

  S.directorNote = function (state) {
    var d = state.director;
    if (!d) return '';
    var share = Math.round(((state.regions[0] && state.regions[0].share) || 0) * 1000) / 10;
    if (d.phase === 'dominant') return '你现在是「统治期」（份额 ' + share + '%）：市场在等你犯错，坏事件会更频繁，别在风口上翻车。';
    if (d.phase === 'rise') return '你现在是「爬坡期」（份额 ' + share + '%）：势头在你这边，乘胜追击发新机最划算。';
    if (d.phase === 'crisis') return '你现在是「危机期」（份额 ' + share + '%）：转机事件变多了，现金和口碑撑住就有翻盘机会。';
    return '你现在是「平稳期」（份额 ' + share + '%）：没有明显外力，按自己的节奏走。';
  };

  /* ---------------- 专利战（V3.7.0） ----------------
   * 突破性研发成功 → 专利池 +N；专利够厚可起诉竞品（赔偿+削弱对方），
   * 也可在被诉时反诉（见 data.js 的 patent_suit 事件）。 */
  S.patentDefense = function (state) {
    return 10 + (state.year - D.START_YEAR) * 2;   // 竞品专利壁垒（随年份变厚）
  };

  S.sueRival = function (state, rivalId) {
    var c = null;
    state.competitors.forEach(function (x) { if (x.id === rivalId) c = x; });
    if (!c || !c.active) return { ok: false, msg: '找不到该竞品' };
    if ((state.patents || 0) < 5) return { ok: false, msg: '专利储备不足 5 件，先做突破性研发攒专利' };
    if ((state.patentCd || {})[rivalId] > state.day) return { ok: false, msg: '该案还在审理中（冷却中）' };
    if (state.cash < 3e7) return { ok: false, msg: '3000 万诉讼费都出不起' };
    state.cash -= 3e7;
    if (!state.patentCd) state.patentCd = {};
    state.patentCd[rivalId] = state.day + 240;
    var def = S.patentDefense(state);
    var winP = clamp(0.30 + ((state.patents || 0) - def) * 0.02, 0.10, 0.90);
    if (rand(state) < winP) {
      var reward = 5e7 + def * 4e6;
      state.cash += reward;
      c.tier = Math.max(0.12, c.tier - 0.03);
      S.pushNews(state, '⚖️ 你起诉「' + c.name + '」专利侵权胜诉，获赔 ' + fmtMoney(reward) + '，对方元气受损。', 'good');
      return { ok: true, win: true, msg: '胜诉，获赔 ' + fmtMoney(reward) };
    }
    state.cash -= 1e7;
    state.brand = clamp(state.brand - 2, 0, 100);
    S.pushNews(state, '⚖️ 你起诉「' + c.name + '」败诉，连诉讼费带赔偿共 4000 万，品牌受损。', 'bad');
    return { ok: true, win: false, msg: '败诉，共花 4000 万' };
  };

  /* ---------------- 卖点定位权重（V3.5.0） ----------------
   * 每个选中的卖点按对应维度得分给 +3%~6% 需求加成，最多 3 个，合计上限 +15%。
   * 返回 [{id,name,f,pct}]：f 是未取整的小数系数，pct 是四舍五入后的整数百分点。 */
  S.sellParts = function (state, spec, stat) {
    if (!spec || !stat) return [];
    var ids = spec.sellpoints || [];
    if (!ids.length) return [];
    var year = state && state.year ? state.year : D.START_YEAR;
    var camMax = Math.max(1, maxOf(D.CAMERAS, 'score', year));
    var batMaxMah = Math.max(1, maxOf(D.BATTERIES, 'mah', year));
    // 各维度归一到 0~1
    var dims = {
      cam: clamp(stat.camScore / (camMax * 1.1), 0, 1),
      perf: clamp(stat.specN, 0, 1),
      batt: clamp(batteryScore(stat.bat ? stat.bat.mah : 0) / (batMaxMah / 70), 0, 1),
      thin: clamp((10.5 - stat.thickness) / 5.5, 0, 1) * 0.6 + clamp((230 - stat.weight) / 120, 0, 1) * 0.4,
      game: clamp(stat.specN * 0.8 + (stat.form && stat.form.id === 'gaming' ? 0.4 : 0), 0, 1),
      style: clamp(stat.designN, 0, 1)
    };
    var out = [];
    for (var i = 0; i < ids.length && out.length < 3; i++) {
      var def = null;
      for (var j = 0; j < D.SELLPOINTS.length; j++) if (D.SELLPOINTS[j].id === ids[i]) { def = D.SELLPOINTS[j]; break; }
      if (!def) continue;
      var d = dims[def.id];
      out.push({ id: def.id, name: def.name, f: 0.03 + 0.03 * (d === undefined ? 0 : d) });
    }
    var sum = 0;
    out.forEach(function (x) { sum += x.f; });
    var k = sum > 0.15 ? 0.15 / sum : 1;      // 合计上限 +15%
    out.forEach(function (x) { x.f *= k; x.pct = Math.max(1, Math.round(x.f * 100)); });
    return out;
  };

  /* 需求倾向总系数：1.00 ~ 1.15 */
  S.sellBias = function (state, spec, stat) {
    var parts = S.sellParts(state, spec, stat);
    var sum = 0;
    parts.forEach(function (x) { sum += x.f; });
    return 1 + sum;
  };

  /* ---------------- 效用函数 ---------------- */
  S.utility = function (o, state, region) {
    var u = 0.95 * o.specN + 0.30 * o.designN + 0.22 * o.featN + 0.85 * o.brandN + 0.45 * (o.rating / 100);
    u -= 1.90 * Math.log(o.price / S.refPrice(state.year)) * region.priceSens;
    u += o.hypeBonus || 0;
    u += 0.42 * Math.log(1 + (state.mktEffect || 0) / 2e5);
    if (o.formDemand && o.formDemand !== 1) u += Math.log(o.formDemand);
    if (o.overPrice) u -= o.overPrice * 1.35;
    if (o.kind === 'player' && state.flags) {
      if (state.flags.channel > 0) u += 0.05;
      if (state.flags.online > 0) u += 0.05;
      var hb = state.flags.hypeBoost;
      if (hb && hb.d > 0) u += hb.v;
    }
    if (o.brandObj) u += Math.log(Math.max(0.2, S.brandBias(o.brandObj, region.id)));
    return u;
  };

  /* ---------------- 品牌值 ---------------- */
  S.brandValue = function (state, brandId) {
    if (!brandId || brandId === 'main') return state.brand;
    for (var i = 0; i < (state.subBrands || []).length; i++) {
      if (state.subBrands[i].id === brandId) return state.subBrands[i].brand;
    }
    return state.brand;
  };

  S.brandLabel = function (state, brandId) {
    if (!brandId || brandId === 'main') return state.brandName;
    for (var i = 0; i < (state.subBrands || []).length; i++) {
      if (state.subBrands[i].id === brandId) return state.subBrands[i].name;
    }
    return state.brandName;
  };

  S.subBrand = function (state, brandId) {
    if (!brandId || brandId === 'main') return null;
    var list = state.subBrands || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === brandId) return list[i];
    return null;
  };

  /* ---------------- 融资 / 估值 ---------------- */
  S.annualRevenue = function (state) {
    var years = Math.max(0.25, state.day / 365);
    return state.stats.revenue / years;
  };

  S.valuation = function (state) {
    var rev = S.annualRevenue(state);
    return Math.max(0, state.cash - (state.debt || 0)) + rev * 1.6 + state.brand * 2.5e6;
  };

  S.loanLimit = function (state) {
    var limit = 1.5e8 + S.annualRevenue(state) * 0.5 + state.brand * 3e6;
    return Math.round(clamp(limit, 1.5e8, 3.0e9));
  };

  S.loanAvailable = function (state) {
    return Math.max(0, S.loanLimit(state) - (state.debt || 0));
  };

  S.borrow = function (state, amount) {
    amount = Math.round(amount);
    if (!(amount > 0)) return { ok: false, msg: '金额不对' };
    if (amount > S.loanAvailable(state)) return { ok: false, msg: '超出授信额度，最多还能借 ' + fmtMoney(S.loanAvailable(state)) };
    state.cash += amount;
    state.debt = (state.debt || 0) + amount;
    S.pushNews(state, '银行贷款到账 ' + fmtMoney(amount) + '，年化 ' + Math.round((state.debtRate || 0.11) * 100) + '%。', 'info');
    return { ok: true, amount: amount };
  };

  S.repay = function (state, amount) {
    amount = Math.min(Math.round(amount), state.debt || 0, Math.max(0, state.cash));
    if (!(amount > 0)) return { ok: false, msg: '没有可还的钱' };
    state.cash -= amount;
    state.debt -= amount;
    S.pushNews(state, '提前还款 ' + fmtMoney(amount) + '，负债降到 ' + fmtMoney(state.debt) + '。', 'good');
    return { ok: true, amount: amount };
  };

  S.manna = function (state, pct) {
    var gain = Math.max(5e7, Math.round(S.valuation(state) * pct));
    state.cash += gain;
    state.mannaUsed = (state.mannaUsed || 0) + 1;
    S.pushNews(state, '🧧 天降馅饼：' + fmtMoney(gain) + ' 到账。', 'good');
    return gain;
  };

  /* ---------------- 生产 ---------------- */
  S.forecastProduction = function (state) {
    var active = state.products.filter(function (p) { return p.active && !p.discontinued; });
    if (!active.length) return 0;
    var t = 0;
    active.forEach(function (p) {
      t += Math.max((p.lastWant || 0) * 1.06, (p.lastSales || 0) * 1.10, 0);
    });
    if (t < 1) t = state.capacity * 0.5;
    return Math.max(300, Math.round(t));
  };

  S.fixedOpex = function (state) {
    var active = state.products.filter(function (p) { return p.active && !p.discontinued; }).length;
    var base = (state.origin.opex || 1.0e5) + active * 3.0e4;
    base += (S.channel(state) || {}).opex || 0;
    if (state.flags && state.flags.austerity > 0) base *= 0.55;
    if (state.flags && state.flags.opexUp > 0) base *= 1.25;
    return base;
  };

  /* ---------------- 年度目标（V3.6.0） ----------------
   * 每年发 3 个可选目标，玩家三选一（可换），跨年自动结算并发放奖励。
   * 快照在发目标时记下，进度用「当前值 − 快照」计算；brand/cash 类用绝对值。 */
  function goalSnap(state) {
    return {
      units: state.stats.units, launched: state.stats.launched, brand: state.brand,
      cash: state.cash, rd: state.stats.rd || 0,
      regions: state.regions.filter(function (r) { return r.entered; }).length
    };
  }

  function fmtGoalVal(fmt, v) {
    if (fmt === 'cash') return fmtMoney(Math.round(v));
    if (fmt === 'num') return v >= 1e4 ? (v / 1e4).toFixed(1) + ' 万台' : Math.round(v) + ' 台';
    return String(Math.round(v));
  }
  S.fmtGoalVal = fmtGoalVal;

  S.goalCur = function (state, g) {
    var s = (state.yearGoals && state.yearGoals.snap) || goalSnap(state);
    switch (g.type) {
      case 'units': return state.stats.units - s.units;
      case 'launch': return state.stats.launched - s.launched;
      case 'rd': return (state.stats.rd || 0) - s.rd;
      case 'regions': return state.regions.filter(function (r) { return r.entered; }).length - s.regions;
      case 'brand': return state.brand;
      case 'cash': return state.cash;
    }
    return 0;
  };

  S.rollYearGoals = function (state) {
    if (!state || state.gameOver || state.finished || state.year > D.END_YEAR) return;
    var snap = goalSnap(state);
    var yr = state.year;
    var early = yr - D.START_YEAR < 4;
    var pool = [
      { type: 'units', name: '冲销量', desc: '年内新增销量达到 ' + fmtGoalVal('num', Math.max(40000, Math.round(snap.units * 0.28 + 40000))),
        target: Math.max(40000, Math.round(snap.units * 0.28 + 40000)), rewardCash: 1.0e8, fmt: 'num' },
      { type: 'launch', name: '机海战术', desc: '年内发布 ' + (early ? 2 : 3) + ' 款新机',
        target: early ? 2 : 3, rewardCash: 7e7, fmt: 'int' },
      { type: 'brand', name: '品牌升级', desc: '年底品牌值达到 ' + Math.min(96, Math.round(snap.brand) + 6),
        target: Math.min(96, Math.round(snap.brand) + 6), rewardCash: 9e7, fmt: 'int' },
      { type: 'cash', name: '现金奶牛', desc: '年底现金达到 ' + fmtMoney(Math.round(snap.cash + Math.max(6e7, snap.cash * 0.25))),
        target: Math.round(snap.cash + Math.max(6e7, snap.cash * 0.25)), rewardBrand: 5, fmt: 'cash' },
      { type: 'rd', name: '技术投入', desc: '年内研发投入达到 ' + fmtMoney(Math.max(6e7, (snap.rd || 0) + 6e7)),
        target: Math.max(6e7, (snap.rd || 0) + 6e7), rewardCash: 5e7, rewardBrand: 4, fmt: 'cash' },
      { type: 'regions', name: '开疆拓土', desc: '年内新进入 1 个新市场',
        target: 1, rewardCash: 1.2e8, fmt: 'int' }
    ];
    var idx = pool.map(function (_, i) { return i; });
    for (var i = idx.length - 1; i > 0; i--) {
      var j = Math.floor(rand(state) * (i + 1));
      var tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp;
    }
    var options = idx.slice(0, 3).map(function (i) {
      var g = pool[i];
      return { id: g.type, type: g.type, name: g.name, desc: g.desc, target: g.target,
        rewardCash: g.rewardCash || 0, rewardBrand: g.rewardBrand || 0, fmt: g.fmt };
    });
    state.yearGoals = { year: yr, snap: snap, options: options, picked: null };
  };

  S.settleYearGoals = function (state) {
    var yg = state.yearGoals;
    state.yearGoals = null;
    if (!yg || !yg.picked) return;
    var g = yg.picked;
    var cur = S.goalCur(state, g);
    var ok = cur >= g.target;
    state.lastGoal = { year: yg.year, name: g.name, ok: ok, cur: cur, target: g.target, fmt: g.fmt };
    if (ok) {
      if (g.rewardCash) state.cash += g.rewardCash;
      if (g.rewardBrand) state.brand = clamp(state.brand + g.rewardBrand, 0, 100);
      S.pushNews(state, '🎯 ' + yg.year + ' 年度目标「' + g.name + '」达成！奖励 ' +
        (g.rewardCash ? fmtMoney(g.rewardCash) : '') + (g.rewardBrand ? ' 品牌 +' + g.rewardBrand : ''), 'good');
    } else {
      S.pushNews(state, '🎯 ' + yg.year + ' 年度目标「' + g.name + '」未达成（' +
        fmtGoalVal(g.fmt, cur) + ' / ' + fmtGoalVal(g.fmt, g.target) + '）', 'info');
    }
  };

  /* ---------------- 每日结算 ---------------- */
  S.tick = function (state) {
    S.ensureRound3(state);
    state._dayStartCash = num(state.cash, 0);
    if (state.gameOver) return;
    state.day++;
    state.tickCount++;
    var d = S.dateOf(state.day);
    var prevYear = state.year;
    state.year = d.year; state.month = d.month; state.dom = d.dom;
    if (state.dom === 1 && [1, 4, 7, 10].indexOf(state.month) >= 0 && state.finAcc.days > 0) {
      S.finCloseQuarter(state);
    }
    S.osExpiryTick(state);
    S.supplyContractTick(state);
    // 年度目标：跨年结算上一年、为当前年发新目标；老存档缺目标时兜底补发（V3.6.0）
    if (state.year !== prevYear) {
      if (state.yearGoals && state.yearGoals.year === prevYear) S.settleYearGoals(state);
      state.yearGoals = null;
    }
    if ((!state.yearGoals || state.yearGoals.year !== state.year) && state.year <= D.END_YEAR) {
      S.rollYearGoals(state);
    }
    if (state.year > D.END_YEAR) {
      state.finished = true;
      S.pushNews(state, '🎬 2027 年走完，故事告一段落。', 'good');
      return;
    }

    // 限时促销到期回弹（V3.5.0）：放在最前面，当天就按原价结算
    if (state.products.length) {
      state.products.forEach(function (p) {
        if (p.promo && state.day >= p.promo.untilDay) {
          var pname = p.name;
          S.endPromo(p);
          S.pushNews(state, '「' + pname + '」限时促销结束，价格已恢复原价。', 'info');
        }
      });
    }

    // 旗帜衰减
    if (state.flags.costUp > 0) state.flags.costUp--;
    if (state.flags.costDown > 0) state.flags.costDown--;
    if (state.flags.demandHit > 0) state.flags.demandHit--;
    if (state.flags.channel > 0) state.flags.channel--;
    if (state.flags.online > 0) state.flags.online--;
    if (state.flags.austerity > 0) state.flags.austerity--;
    if (state.flags.opexUp > 0) state.flags.opexUp--;
    if (state.flags.prPush > 0) state.flags.prPush--;   // 公关投放剩余天数（对手应对卡）
    if (state.flags.hypeBoost && state.flags.hypeBoost.d > 0) state.flags.hypeBoost.d--;
    if (state.flags.fansDay > 0) state.flags.fansDay--;
    if (state.flags.acquireBoost > 0) state.flags.acquireBoost--;

    var promoToday = S.promoTick(state);
    var promoCost = promoToday.cost || 0;
    var writeDown = promoToday.writeDown || 0;

    // 市场波动（不打断推进）；频率由玩法配置 shockMode 决定（标准 = 1 倍，与旧版一致）
    var shockDef = { k: 1 };
    (D.SHOCK_MODES || []).forEach(function (m) { if (m.id === (state.shockMode || 'std')) shockDef = m; });
    if (state.shock) {
      state.shock.days--;
      if (state.shock.days <= 0) state.shock = null;
    } else if (state.day > 45 && rand(state) < 0.010 * (shockDef.k || 1)) {
      var pool = D.SHOCKS;
      var tw = 0;
      pool.forEach(function (x) { tw += x.weight; });
      var r = rand(state) * tw;
      for (var si = 0; si < pool.length; si++) {
        r -= pool[si].weight;
        if (r <= 0) {
          var sh = pool[si];
          state.shock = { id: sh.id, name: sh.name, cost: sh.cost, demand: sh.demand, days: sh.days };
          S.pushNews(state, '📊 ' + sh.name + '：' + sh.text, sh.demand < 1 || sh.cost > 1 ? 'bad' : 'good');
          break;
        }
      }
    }
    // 研发项目推进
    if (state.rd && state.rd.length) {
      var finished = [];
      var rdSpeed = S.teamRdSpeed(state);
      state.rd.forEach(function (p) {
        if ((p.left || 0) > 0) {
          p.left = Math.max(0, (p.left || 0) - rdSpeed);
          if (p.left <= 0.0001) finished.push(p);
        }
      });
      finished.forEach(function (p) { S.completeResearch(state, p); });
    }

    // 竞品跟进：研发领先会逼对手加速
    if (state.aiRivals && state.day % 120 === 0) {
      var leadN = S.breakthroughCount(state);
      if (leadN > 0 && leadN > (state._lastLeadTip || 0)) {
        state._lastLeadTip = leadN;
        S.pushNews(state, '对手注意到了你的自研成果，开始加码追赶。', 'bad');
      }
    }
    if (state.flags.priceCut) {      state.products.forEach(function (p) {
        if (p.active && !p.discontinued) { p.price = Math.max(299, p.price - state.flags.priceCut); p.cutCount++; }
      });
      S.pushNews(state, '全系降价 ' + state.flags.priceCut + ' 元。', 'bad');
      state.flags.priceCut = 0;
    }
    if (state.flags.specHit) {
      state.products.forEach(function (p) { if (p.active) p.rawScore *= 0.97; });
      state.flags.specHit = 0;
    }

    S.updateCompetitors(state);
    if (state.day % 30 === 0) S.rivalsFinTick(state);
    if (state.day % D.TEAM.poachEveryDays === 0 && state.day > 0) S.teamPoachTick(state);

    // 每月：对手反制 + 导演评估（V3.7.0）
    if (state.day % 30 === 0 || !state.director) {
      S.rivalMindsTick(state);
      S.directorTick(state);
    }
    // 友商消息：按设置频率推送行业动态（V3.11.7）
    S.rivalNewsTick(state);

    // V3.17.12 智能经营助手：自动应对对手动作（需开启「活的对手」与自动应对开关）
    if (state.autoRival && S.rivalResponseActive(state)) {
      S.rivalResponseList(state).forEach(function (act) {
        var kind = S.rivalAutoKind(state, act);
        if (!kind) return;
        var defend = S.rivalDefend(state, act.id, kind);
        // 现金不足/已在促销/已处理等失败情况直接忽略，不打断每日结算
        if (defend && defend.ok) { /* 成功应对，新闻已由 rivalDefend 推送 */ }
      });
    }

    // 自动定价：每 7 天把价格拉回同价位中位数附近
    // V3.17.12 修复：目标价不低于成本保护线（单台物料 ÷ 渠道结算率 × 1.05），避免后期被压到成本线以下越卖越亏
    var chRate = S.channelRate(state) || 1;
    if (state.autoPrice && state.day % 7 === 0) {
      state.products.forEach(function (p) {
        if (!p.active || p.discontinued) return;
        var band = S.bandOf(p.price, state.year);
        var prices = [];
        state.competitors.forEach(function (c) {
          if (!c.active) return;
          c.phones.forEach(function (cp) {
            if (S.bandOf(cp.price, state.year).id === band.id) prices.push(cp.price);
          });
        });
        if (prices.length < 3) return;
        prices.sort(function (a, b) { return a - b; });
        var med = prices[Math.floor(prices.length / 2)];
        var floorPrice = Math.max(299, Math.ceil((p.unitCost || 0) / chRate * 1.05 / 10) * 10 - 1);
        var target = Math.max(floorPrice, Math.max(299, Math.round(med * 0.93 / 50) * 50 - 1));
        // 现价低于成本保护线时必须直接拉回（即使幅度不到 15%），保证单台毛利转正
        if (p.price < floorPrice || target < p.price * 0.88 || target > p.price * 1.15) {
          if (target < p.price) p.cutCount++;
          S.applyPrice(state, p, target);
        }
      });
    }

    var active = state.products.filter(function (p) { return p.active && !p.discontinued; });
    var eraMax = S.eraMaxRaw(state.year);

    /* --- 生产：按「目标库存天数」自动补货（V3.11.7 重做） ---
     * ① 计划 = 日需求 + (目标库存 − 当前库存) / 补货天数：双向调节，库存多了主动放慢生产把多余库存消化掉，不再长期「库存很满」；
     * ② 补货天数随可售天数自适应：断货 1.5 天补齐、告急 2~4 天、健康 7 天；
     * ③ 产能不够时按各机型「计划量」等比缩放：库存薄、要补货的机型天然分到更多，库存厚的先被压产，不再全体一起被砍到断货；
     * ④ 开自动生产且排产超产能时，按「自动扩产」开关自动买产能（现金留够安全垫才买）；
     * ⑤ SKU 排产按「需求权重」而不是「昨日销量」：热销档不会卖空、冷门档不会越压越多。 */
    var bomSpend = 0, produced = 0;
    state.capShort = 0;
    if (active.length) {
      var costMult = (state.flags.costUp > 0 ? 1.10 : 1.0) * (state.flags.costDown > 0 ? 0.94 : 1.0) * (state.shock ? state.shock.cost : 1);
      var plans = [];
      var sumPlan = 0;
      active.forEach(function (p) {
        var want = Math.max(p.lastWant || 0, p.lastSales || 0);
        var days = Math.max(3, Math.min(90, (p.stockDays === undefined || p.stockDays === null) ? 18 : p.stockDays));
        days = Math.min(90, days * S.promoPrepBoost(state));
        var stock = Math.max(0, p.stock || 0);
        var share = (p.prodShare === undefined ? 1 : p.prodShare);
        var target = want * days;
        var cover = want > 1 ? stock / want : (stock > 0 ? days : 0);   // 现有库存可售天数
        var refillDays = cover <= 0 ? 1.5 : cover < 2 ? 2 : cover < 5 ? 4 : 7;
        var corr = (target - stock) / refillDays;                        // 正 = 补库存，负 = 库存过多要放慢生产
        corr = Math.max(-want * 0.45, Math.min(corr, want * 2 + 1000));
        var plan = Math.max(0, (want + corr) * share);
        // V3.17.12 修复：自动生产时，单台毛利为负的机型不再排产（避免亏损随产量放大；手动生产不受影响）
        if (state.autoProduction !== false && (p.price * chRate - (p.unitCost || 0)) <= 0) plan = 0;
        if (state.autoProduction === false && state.productionTarget) {
          var k = state.productionTarget / Math.max(1, S.forecastProduction(state));
          plan *= k;
        }
        plans.push({ p: p, plan: plan });
        sumPlan += plan;
      });

      // 自动扩产（V3.11.7）：排产超过产能时按缺口买产能，现金要留够安全垫（≥ 50% 且至少 2000 万）
      if (sumPlan > state.capacity && state.autoCapacity !== false && state.autoProduction !== false) {
        var gapCap = Math.ceil((sumPlan - state.capacity) * 1.08 / 100) * 100;
        var capCost = gapCap * 1500;
        var lastCapDay = state.lastAutoCapDay === undefined ? -999 : state.lastAutoCapDay;
        if (gapCap >= 100 && state.day - lastCapDay >= 3 && state.cash - capCost >= Math.max(2e7, state.cash * 0.5)) {
          state.cash -= capCost;
          S.finEnsure(state).capex += capCost;
          state.capacity += gapCap;
          state.lastAutoCapDay = state.day;
          state.lastAutoCap = { day: state.day, units: gapCap, cost: capCost };
          S.pushNews(state, '🏭 自动扩产：产能 +' + gapCap.toLocaleString() + ' 台/天（花费 ' + fmtMoney(capCost) + '），补上排产缺口。', 'info');
        }
      }
      var kAll = sumPlan > state.capacity ? state.capacity / sumPlan : 1;
      if (sumPlan > state.capacity) state.capShort = Math.round(sumPlan - state.capacity);
      plans.forEach(function (it) { it.plan *= kAll; });

      plans.forEach(function (it) {
        var p = it.p;
        var alloc = Math.round(it.plan);
        p.lastPlanned = Math.round(it.plan);
        p.lastProduced = alloc;
        if (alloc <= 0) return;
        if (p.skus && p.skus.length) {
          // 需求权重排产：s.lastWant 是 S.sellInto 按价格需求占比累积的每档需求（含没卖出去的订单）
          var ws = p.skus.map(function (s) {
            var d = s.lastWant || 0;
            if (!(d > 0)) d = s.lastSales || 0;
            return Math.max(1, d);
          });
          var wsum = ws.reduce(function (a, b) { return a + b; }, 0);
          var eff = ws.map(function (w) { return Math.max(w, wsum * 0.06); });   // 每档至少保底 6%
          var esum = eff.reduce(function (a, b) { return a + b; }, 0);
          var shares = eff.map(function (e) { return alloc * e / esum; });
          var amts = shares.map(function (v) { return Math.floor(v); });
          var restAmt = alloc - amts.reduce(function (a, b) { return a + b; }, 0);
          var byFrac = shares.map(function (v, i) { return { i: i, f: v - Math.floor(v) }; })
            .sort(function (a, b) { return b.f - a.f; });
          for (var bi = 0; bi < restAmt && bi < byFrac.length; bi++) amts[byFrac[bi].i]++;
          p.skus.forEach(function (s, i) {
            var a = amts[i] || 0;
            s.lastProd = a;
            s.lastProdPct = alloc > 0 ? (a / alloc * 100) : 0;
            if (!a) return;
            s.stock = (s.stock || 0) + a;
            bomSpend += a * s.unitCost * costMult;
            produced += a;
          });
        } else {
          p.stock += alloc;
          bomSpend += alloc * p.unitCost * costMult;
          produced += alloc;
        }
      });
    }

    var bomBeforeSupply = bomSpend;
    var supplyMultToday = S.supplyDayMult(state, produced);
    var bomAfterSupply = bomSpend * supplyMultToday;
    bomSpend = bomAfterSupply * S.teamSupplyMult(state);
    state.stats.supplySaving = (state.stats.supplySaving || 0) + (bomBeforeSupply - bomAfterSupply);

    /* --- 销售 --- */
    var cands = [];
    active.forEach(function (p) {
      var sb = S.subBrand(state, p.brandId);
      // 市场用「销量加权有效价」而不是最低价：低配引流但中高配太贵时，整体吸引力会下降
      var eff = p.price;
      if (p.skus && p.skus.length > 1) {
        var minP = Math.min.apply(null, p.skus.map(function (s) { return s.price; }));
        var ws = 0, acc = 0;
        p.skus.forEach(function (s) {
          var w = Math.exp(-(s.price - minP) / Math.max(150, minP * 0.4));
          ws += w; acc += w * s.price;
        });
        if (ws > 0) eff = acc / ws;
      }
      p.effPrice = eff;
      var capPrice = sb && sb.priceCap ? sb.priceCap * S.refPrice(state.year) : 0;
      var over = capPrice > 0 && eff > capPrice ? Math.min(1.6, (eff - capPrice) / capPrice) : 0;
      p.overPrice = over;
      cands.push({
        kind: 'player', ref: p, price: eff,
        specN: p.rawScore / eraMax, designN: p.designN, featN: p.featN,
        brandN: S.brandValue(state, p.brandId) / 100, rating: p.rating,
        hypeBonus: 1.15 * p.buzz * Math.exp(-p.age / 40),
        band: S.bandOf(eff, state.year).id,
        formDemand: p.formDemand || 1,
        overPrice: over,
        sellBias: (p.sellBias || 1)
          * S.communityStats(state).demandMult
          * S.tradeinMult(state)
          * S.promoBudgetEffect(state)
          * ((state.flags.acquireBoost > 0) ? 1.03 : 1)
      });
      p.daySales = 0;
      p.dayWant = 0;
    });
    state.competitors.forEach(function (c) {
      if (!c.active) return;
      c.phones.forEach(function (cp) {
        cands.push({
          kind: 'comp', ref: cp, price: cp.price,
          specN: clamp(cp.rawScore / eraMax, 0, 1.2), designN: 0.55, featN: 0.55,
          brandN: c.aware, rating: cp.rating,
          hypeBonus: 0.8 * Math.exp(-(state.day - cp.launchDay) / 25),
          band: S.bandOf(cp.price, state.year).id,
          brandObj: c
        });
      });
    });

    var bands = S.bands(state.year);
    var totalSales = 0, totalRevenue = 0, dayLost = 0;
    var cnSales = 0, cnDemand = 0;   // V3.17.12 修复：中国区份额按「中国区销量 ÷ 中国区当日需求」计算，不再拿含海外的总销量除以中国需求
    // V3.17.12 按品牌累计当日销量与营收（子品牌独立化财务用）
    var brandRev = {}, brandUnits = {};
    var temp = 2.6;
    active.forEach(function (p) { p.dayShort = false; });

    // 需求波动（V3.11.7 设置项）：按档位给全市场一个每日情绪噪声，均值 1，用哈希噪声不消耗 rand 序列
    var dmodeDef = null;
    (D.DEMAND_MODES || []).forEach(function (m) { if (m.id === (state.demandMode || 'normal')) dmodeDef = m; });
    if (!dmodeDef) dmodeDef = (D.DEMAND_MODES || [])[1] || { noise: 0.06 };
    var dayNoise = 1 + (hashNoise(state, 2) * 2 - 1) * dmodeDef.noise;

    state.regions.forEach(function (reg) {
      if (!reg.entered) return;
      var rdef = D.REGIONS.filter(function (r) { return r.id === reg.id; })[0];
      var daily = S.marketUnits(rdef, state.year) / 365 * S.seasonFactor(rdef, state.month) * state.difficulty.demand * dayNoise;
      if (state.shock) daily *= state.shock.demand;
      daily *= S.promoDemandMult(state);
      if (S.expandDemandMult) daily *= S.expandDemandMult(state, rdef && rdef.id);
      reg.ramp = Math.min(1, reg.ramp + 1 / 120);
      daily *= 0.15 + 0.85 * reg.ramp;
      if (state.flags.demandHit > 0) daily *= 0.94;
      if (state.flags.prPush > 0) daily *= ((D.RIVAL_RESPONSE && D.RIVAL_RESPONSE.prMult) || 1.06);
      if (reg.id === 'cn') cnDemand = daily;

      // 海外子品牌的机型不在国内销售
      var rc = reg.id === 'cn'
        ? cands.filter(function (c) { return !(c.kind === 'player' && c.ref && c.ref.overseas); })
        : cands;

      bands.forEach(function (band) {
        var list = rc.filter(function (c) { return c.band === band.id; });
        if (!list.length) return;
        var demand = daily * band.share;
        var us = [], sum = 0;
        list.forEach(function (c) {
          var u = S.utility(c, state, rdef) / temp;
          if (c.sellBias && c.sellBias !== 1) u += Math.log(c.sellBias);   // 卖点倾向（V3.5.0）
          us.push(u);
          sum += Math.exp(u);
        });
        if (sum <= 0) return;
        list.forEach(function (c, i) {
          var share = Math.exp(us[i]) / sum;
          var want = demand * share;
          if (c.kind !== 'player') return;
          var p = c.ref;
          // 限时促销：折扣价已体现在 p.price，这里再给一个小销量增益（V3.5.0）
          var wantSell = p.promo ? want * S.promoBoost(p.promo.rate) : want;
          var res = S.sellInto(state, p, wantSell);
          if (res.lost > 1) { p.dayShort = true; p.lostSales = (p.lostSales || 0) + res.lost; dayLost += res.lost; }
          // V3.11.7 修复：多地经营时按「全地区累加」的当日需求更新 lastWant。
          // 此前在地区循环里逐地区更新 EMA，进海外后会被最后一个地区的少量需求反复稀释（需求 EMA 骤降 → 自动排产骤降 → 库存很快卖空）。
          p.sold = (p.sold || 0) + res.units;
          p.daySales = (p.daySales || 0) + res.units;
          p.dayWant = (p.dayWant || 0) + wantSell;
          totalSales += res.units;
          totalRevenue += res.revenue;
          if (reg.id === 'cn') cnSales += res.units;
          var bk = p.brandId || 'main';
          brandRev[bk] = (brandRev[bk] || 0) + res.revenue;
          brandUnits[bk] = (brandUnits[bk] || 0) + res.units;
        });
      });
    });

    // V3.17.12 当日各子品牌营收/销量累计到独立化财务字段
    S.ensureSubBrands(state);
    (state.subBrands || []).forEach(function (sb) {
      sb.revCum = (sb.revCum || 0) + (brandRev[sb.id] || 0);
      sb.unitsCum = (sb.unitsCum || 0) + (brandUnits[sb.id] || 0);
    });

    active.forEach(function (p) {
      if ((p.daySales || 0) > 0) {
        var seriesToday = S.seriesFind(state, p.seriesId);
        if (seriesToday.ok) {
          seriesToday.series.asset = Math.min(100, (seriesToday.series.asset || 0) + (p.daySales || 0) / 20000);
        }
      }
      p.lastSales = (p.lastSales || 0) * 0.78 + (p.daySales || 0) * 0.22;
      p.lastWant = (p.lastWant || 0) * 0.45 + (p.dayWant || 0) * 0.55;
      p.dayWant = 0;
      // 单机型销量曲线（V3.10.0 机型详情）：记最近 180 天，老档懒初始化
      p.salesLog = p.salesLog || [];
      p.salesLog.push(Math.round(p.daySales || 0));
      if (p.salesLog.length > 180) p.salesLog.shift();
      if (p.skus && p.skus.length) {
        // V3.11.7：每档 SKU 的需求 EMA（按价格需求占比累计，售罄的档也照常算需求），排产按它分配
        p.skus.forEach(function (s) {
          s.lastWant = (s.lastWant || 0) * 0.72 + (s.dayWant || 0) * 0.28;
          s.dayWant = 0;
        });
        p.stock = p.skus.reduce(function (a, s) { return a + (s.stock || 0); }, 0);
      }
    });

    var tradeinSubsidy = S.tradeinTick(state, totalSales);

    /* --- 财务 --- */
    var marketing = state.marketing.daily || 0;
    state.mktEffect = (state.mktEffect || 0) * 0.90 + marketing * 0.10;
    active.forEach(function (p) { p.stockoutDays = p.dayShort ? (p.stockoutDays || 0) + 1 : 0; });
    S.communityDailyTick(state);
    // 配件包附加收入：按当日销量计（V3.5.0）
    var accRevToday = 0;
    active.forEach(function (p) {
      if (p.accIncome > 0 && p.daySales > 0) {
        var accIncome = p.daySales * p.accIncome;
        totalRevenue += accIncome;
        accRevToday += accIncome;
      }
    });
    // 拓展系统日结算（运营商合约交付 / 门店租金 / 翻新 / 业绩指引等）
    var xpDay = S.expandTick(state, totalSales);
    var xpRev = (xpDay && xpDay.revenue) || 0;
    var xpCost = (xpDay && xpDay.cost) || 0;
    totalRevenue += xpRev;
    totalSales += (xpDay && xpDay.carrierUnits) || 0;
    // V3.17.12 生态服务收入：按当日销量（激活设备 churn 后）与 ARPU 结算
    var ecoRev = S.ecoTick(state, totalSales);
    totalRevenue += ecoRev;
    var opex = S.fixedOpex(state);
    var fixedRegion = 0;
    state.regions.forEach(function (r) { if (r.entered && r.id !== 'cn') fixedRegion += 1.8e4; });
    var interest = state.debt > 0 ? state.debt * (state.debtRate || 0.11) / 365 : 0;
    var salary = S.teamSalaryDaily(state);
    var osMaint = S.osMaintDaily(state);
    var netProfit = totalRevenue - bomSpend - marketing - opex - fixedRegion - interest
      - salary - osMaint - tradeinSubsidy - writeDown - promoCost - xpCost;
    state.cash += netProfit;
    state.stats.revenue += totalRevenue;
    state.stats.units += totalSales;
    state.stats.profit += netProfit;
    state.stats.rd += 0;
    state.stats.services = (state.stats.services || 0) + ecoRev;
    state.stats.osMaint = (state.stats.osMaint || 0) + osMaint;
    state.stats.promoCost = (state.stats.promoCost || 0) + promoCost;

    var finAcc = S.finEnsure(state);
    finAcc.days++;
    finAcc.revenue += totalRevenue;
    finAcc.phoneRev += Math.max(0, totalRevenue - ecoRev - accRevToday);
    finAcc.accRev += accRevToday;
    finAcc.svcRev += ecoRev;
    finAcc.bom += bomSpend;
    finAcc.marketing += marketing;
    finAcc.opex += opex + fixedRegion;
    finAcc.salary += salary;
    finAcc.extra += osMaint + tradeinSubsidy + writeDown + promoCost + xpCost;
    finAcc.interest += interest;
    finAcc.profit += netProfit;
    finAcc.units += totalSales;
    finAcc.cashEnd = state.cash;

    // 月度累计（新增 profit / lost / capShortDays / stockoutDays 供经营月报使用）
    state.monthAcc.units += totalSales;
    state.monthAcc.revenue += totalRevenue;
    state.monthAcc.cost += bomSpend + marketing + opex + fixedRegion + salary
      + osMaint + tradeinSubsidy + writeDown + promoCost;
    state.monthAcc.day++;
    state.monthAcc.profit = (state.monthAcc.profit || 0) + netProfit;
    state.monthAcc.lost = (state.monthAcc.lost || 0) + dayLost;
    state.monthAcc.services = (state.monthAcc.services || 0) + ecoRev;
    if (state.capShort > 1) state.monthAcc.capShortDays = (state.monthAcc.capShortDays || 0) + 1;
    if (active.some(function (p) { return p.dayShort; })) state.monthAcc.stockoutDays = (state.monthAcc.stockoutDays || 0) + 1;

    // V3.17.12 IPO 股价/季报：在当日财务结算之后推进
    if (state.ipo) S.ipoTick(state, netProfit);

    /* --- 口碑 / 品牌 --- */
    active.forEach(function (p) {
      // 口碑按「上市时的市场」评价，不随时间被新机标准拖累
      var valueRel = (p.rawScore / (p.eraMaxAtLaunch || eraMax)) / Math.max(0.05, p.price / (p.refAtLaunch || S.refPrice(state.year)));
      var myBrand = S.brandValue(state, p.brandId);
      var target = 64 + clamp((valueRel - 1) * 28, -20, 24) + (myBrand - 50) * 0.03 - p.flaws * 4;
      if (p.stockoutDays > 3) target -= 3;
      // V3.17.12 修复：降价扣分设上限（最多按 8 次计），且所有扣分结束后再 clamp，避免后期累加把目标口碑拖成负数
      if (p.cutCount > 0) target -= Math.min(p.cutCount, 8) * 1.2;
      if (p.overPrice > 0) target -= Math.min(1.6, p.overPrice) * 14;
      target += S.osActiveRating(state, p);
      var voteNow = S.communityStats(state).vote;
      if (voteNow && state.day <= voteNow.untilDay) target += voteNow.ratingBonus || 0;
      target = clamp(target, 35, 96);
      p.rating += (target - p.rating) * 0.03;
      p.age++;
    });

    // 按品牌分别结算品牌值（主品牌 + 子品牌）
    var groups = {};
    active.forEach(function (p) {
      var k = p.brandId || 'main';
      var g = groups[k] || (groups[k] = { sales: 0, wsum: 0, acc: 0 });
      var w = Math.max(1, p.lastSales || 1);
      g.sales += p.daySales || 0;
      g.wsum += w;
      g.acc += p.rating * w;
    });

    function bumpBrand(cur, g, growth) {
      var ratingAvg = g.wsum > 0 ? g.acc / g.wsum : cur;
      var d = 0;
      if (g.sales > 0) d += clamp((ratingAvg - 50) / 100, 0, 0.5) * Math.log10(1 + g.sales / 150) * 0.10 * (growth || 1);
      d += Math.log10(1 + marketing / 1e5) * 0.008;
      d -= 0.004;
      return clamp(cur + d, 1, 100);
    }
    // V3.17.12 挑战开局「品牌成长 ×1.25」作用于主品牌；独立化 Lv.3 子品牌成长 +15% 且每 30 天额外成长
    var mainGrowth = (state.style ? state.style.growth : 1) * (state.growthMult || 1)
      * (1 + S.communityStats(state).brandGrowth);
    state.brand = bumpBrand(state.brand, groups.main || { sales: 0, wsum: 0, acc: 0 }, mainGrowth);
    (state.subBrands || []).forEach(function (sb) {
      var sbGrowth = (sb.growth || 1) + ((sb.indep || 0) >= 3 ? 0.15 : 0);
      sb.brand = bumpBrand(sb.brand, groups[sb.id] || { sales: 0, wsum: 0, acc: 0 }, sbGrowth);
      if (state.day % 30 === 0 && (sb.indep || 0) >= 3) {
        sb.brand = clamp(sb.brand + 0.6, 1, 100);
      }
    });

    /* --- 份额 --- */
    var cn = state.regions[0];
    // V3.17.12 修复：只统计中国区当日销量与需求；促销增幅导致略超 100% 时按 100% 封顶
    var cnShare = cnDemand > 0 ? Math.min(1, cnSales / cnDemand) : 0;
    cn.share = cnShare;
    state.stats.bestShare = Math.max(state.stats.bestShare, cnShare);
    state.stats.bestMonth = Math.max(state.stats.bestMonth, state.monthAcc.units);
    active.forEach(function (p) { state.stats.bestProduct = Math.max(state.stats.bestProduct, p.sold || 0); });

    /* --- 记录 --- */
    if (state.day % 1 === 0) {
      var stockEnd = 0;
      active.forEach(function (p) { stockEnd += Math.max(0, p.stock || 0); });
      state.history.push({
        d: state.day, y: state.year, m: state.month,
        sales: Math.round(totalSales), rev: Math.round(totalRevenue),
        cash: Math.round(state.cash), brand: Math.round(state.brand * 10) / 10,
        share: Math.round(cnShare * 10000) / 100,
        stock: Math.round(stockEnd),  // 期末总库存（多指标曲线「库存周转」用）
        mcap: state.ipo ? state.ipo.marketCap : undefined   // V3.17.12 总市值（IPO 曲线）
      });
      if (state.history.length > 9000) state.history.shift();
    }

    /* --- 月度事件 --- */
    if (state.monthAcc.day >= 30) {
      var mu = state.monthAcc.units;
      S.pushNews(state, '月度结算：卖出 ' + fmtUnits(mu) + ' 台，营收 ' + fmtMoney(state.monthAcc.revenue) + '，账上 ' + fmtMoney(state.cash) + '。', mu > 0 ? 'good' : 'info');
      // 经营月报（新增）：留存最近 24 期，概览页可查看、导出图片
      var stockNow = 0, runNow = 0, daysW = 0;
      active.forEach(function (p) {
        var w = Math.max(p.lastWant || 0, p.lastSales || 0);
        stockNow += Math.max(0, p.stock || 0);
        runNow += w;
        daysW += ((p.stockDays === undefined || p.stockDays === null) ? 18 : p.stockDays) * w;
      });
      var topList = active.slice().sort(function (a, b) { return (b.lastSales || 0) - (a.lastSales || 0); }).slice(0, 3).map(function (p) {
        return { name: p.name, sales: Math.round(p.lastSales || 0), stock: Math.round(p.stock || 0) };
      });
      var rep = {
        day: state.day, y: state.year, m: state.month, label: S.dateString(state.day),
        units: Math.round(mu), revenue: Math.round(state.monthAcc.revenue || 0), cost: Math.round(state.monthAcc.cost || 0),
        profit: Math.round(state.monthAcc.profit || 0), cash: Math.round(state.cash),
        brand: Math.round(state.brand * 10) / 10, share: Math.round(cnShare * 10000) / 100,
        stock: Math.round(stockNow), cover: runNow > 1 ? Math.round(stockNow / runNow * 10) / 10 : null,
        targetCover: runNow > 1 ? Math.round(daysW / runNow) : null,
        capacity: state.capacity, capShortDays: state.monthAcc.capShortDays || 0,
        lost: Math.round(state.monthAcc.lost || 0), stockoutDays: state.monthAcc.stockoutDays || 0,
        services: Math.round(state.monthAcc.services || 0),   // V3.17.12 生态服务收入
        top: topList
      };
      if (!state.monthReports) state.monthReports = [];
      state.monthReports.unshift(rep);
      if (state.monthReports.length > 24) state.monthReports.length = 24;
      state.monthAcc = { units: 0, revenue: 0, cost: 0, day: 0, profit: 0, lost: 0, capShortDays: 0, stockoutDays: 0, services: 0 };
    }

    S.finWarnTick(state);

    // 破产保护
    if (state.cash < -state.credit && !state.pendingEvent) {
      S.triggerCrisis(state);
      return;
    }

    // 随机事件（频率由玩法配置 eventMode 决定：标准 = 12 天间隔，与旧版一致）
    var evModeDef = { k: 1 };
    (D.EVENT_MODES || []).forEach(function (m) { if (m.id === (state.eventMode || 'std')) evModeDef = m; });
    if (!state.pendingEvent && state.day - state.lastEventDay > Math.round(12 * (evModeDef.k || 1))) S.maybeEvent(state);

    // 成就
    S.checkMilestones(state);

    // V3.17.12 时代剧本 / 挑战开局目标结算（达成发奖、超时失败）
    S.checkStartMode(state);
  };

  function fmtUnits(v) {
    if (v >= 1e8) return (v / 1e8).toFixed(2) + ' 亿';
    if (v >= 1e4) return (v / 1e4).toFixed(1) + ' 万';
    return Math.round(v) + '';
  }
  S.fmtUnits = fmtUnits;

  /* ---------------- 事件 ---------------- */
  S.maybeEvent = function (state) {
    var pool = [];
    var bias = state.difficulty.eventBias;
    D.EVENTS.forEach(function (ev) {
      if (ev.minYear && state.year < ev.minYear) return;
      if (ev.requireProduct) {
        var has = state.products.some(function (p) { return p.active && !p.discontinued; });
        if (!has) return;
      }
      if (ev.onlyIfBroke && state.cash > -state.credit * 0.5) return;
      var cd = state.eventCooldown[ev.id] || 0;
      if (state.day < cd) return;
      var w = ev.weight * (ev.bad ? bias : 1 / Math.max(0.5, bias));
      // 导演系统（V3.7.0）：统治期多敲打、危机期多转机、爬坡期略偏好运
      var dir = state.director;
      if (dir) {
        if (dir.phase === 'dominant') w *= ev.bad ? 1.25 : 0.9;
        else if (dir.phase === 'crisis') w *= ev.bad ? 0.75 : 1.35;
        else if (dir.phase === 'rise') w *= ev.bad ? 0.9 : 1.1;
      }
      // 叙事连贯：20 天内不连发同类事件（连续打击太惨、连续好运也无聊）
      if (state.lastEventDay > -900 && state.day - state.lastEventDay < 20 && state.lastEventBad !== undefined) {
        if (state.lastEventBad && ev.bad) w *= 0.35;
        if (!state.lastEventBad && !ev.bad) w *= 0.6;
      }
      pool.push({ ev: ev, w: w });
    });
    if (!pool.length) return;
    var total = pool.reduce(function (a, p) { return a + p.w; }, 0);
    var r = rand(state) * total;
    for (var i = 0; i < pool.length; i++) {
      r -= pool[i].w;
      if (r <= 0) {
        var ev = pool[i].ev;
        state.pendingEvent = {
          type: 'event', id: ev.id, title: ev.title, text: ev.text,
          options: ev.options.map(function (o) { return { label: o.label }; }),
          isBad: !!ev.bad
        };
        state.eventCooldown[ev.id] = state.day + (ev.repeat || 60);
        state.lastEventDay = state.day;
        state.lastEventBad = !!ev.bad;
        return;
      }
    }
  };

  /* ---------------- 程序化事件生成 ---------------- */
  S.genEvent = function (state) {
    var rev = S.annualRevenue(state);
    var big = clamp(Math.round(rev / 8), 300, 6000); // 万元级
    var cashHit = big * 1e4;
    var tpl = Math.floor(rand(state) * 8);
    var title = '', text = '', opts = [];

    if (tpl === 0) {
      var pct = 6 + Math.round(rand(state) * 12);
      title = '元器件涨价 ' + pct + '%';
      text = '供应商通知，核心元器件下季度起涨价 ' + pct + '%，合同还没签。';
      opts = [
        { label: '接受涨价，保交付', eff: { costUp: 30, msg: '成本上浮一个月。' } },
        { label: '换二供，赌良率', eff: { cash: -cashHit * 0.4, brand: -1, msg: '省了钱，但首批有零星问题。' } },
        { label: '提前囤货', eff: { cash: -cashHit * 1.2, msg: '压了一大笔现金在仓库里。' } }
      ];
    } else if (tpl === 1) {
      title = '测评博主拆机质疑';
      text = '一位百万粉博主拆机后指出你的散热设计"缩水"，视频正在发酵。';
      opts = [
        { label: '公开设计图回应', eff: { cash: -cashHit * 0.3, brand: 3, msg: '把图纸甩出来，反而赢了口碑。' } },
        { label: '私下沟通删稿', eff: { cash: -cashHit * 0.6, brand: -2, msg: '视频删了，但截图还在传。' } },
        { label: '不理', eff: { brand: -4, demandHit: 15, msg: '舆情烧了半个月。' } }
      ];
    } else if (tpl === 2) {
      title = '平台要求独家';
      text = '某头部电商想给你首页资源位，条件是三个月独家，且价格再降 5%。';
      opts = [
        { label: '接受独家', eff: { demandHit: -10, hype: 0.22, msg: '流量爆了，但其他渠道有意见。' } },
        { label: '只做非独家', eff: { hype: 0.08, msg: '资源少一点，渠道不受限。' } }
      ];
    } else if (tpl === 3) {
      var cut = 100 + Math.round(rand(state) * 4) * 100;
      title = '对手降价 ' + cut + ' 元';
      text = '同价位的主力竞品突然直降 ' + cut + ' 元，还买了热搜。';
      opts = [
        { label: '跟进降价', eff: { demandHit: 0, brand: -1, msg: '跟了，毛利被压薄。', priceCut: cut } },
        { label: '不跟，稳住价格', eff: { demandHit: 20, brand: 2, msg: '短期掉量，价格体系保住了。' } }
      ];
    } else if (tpl === 4) {
      title = '运营商集采招标';
      text = '一家运营商公开招标 50 万台定制机，价格压得很低，但量大且稳定。';
      opts = [
        { label: '投标抢量', eff: { cash: cashHit * 0.9, brand: 1, demandHit: -5, msg: '中标了，利润薄但走量。' } },
        { label: '放弃，保零售价盘', eff: { brand: 1, msg: '价盘守住了，少一笔稳定收入。' } }
      ];
    } else if (tpl === 5) {
      title = '老用户换机潮';
      text = '三年前买你旗舰的一大批用户进入换机周期，论坛都在问新机什么时候上。';
      opts = [
        { label: '推以旧换新补贴', eff: { cash: -cashHit * 0.5, hype: 0.25, msg: '补贴换来了换机潮。' } },
        { label: '什么都不做', eff: { hype: 0.1, msg: '自然流量也接住了一部分。' } }
      ];
    } else if (tpl === 6) {
      title = '专利代理所上门';
      text = '一家 NPE 手握 6 项扫码相关专利，发函要求按出货量付费授权。';
      opts = [
        { label: '买断授权', eff: { cash: -cashHit * 0.7, msg: '花钱买清净。' } },
        { label: '无效其专利', eff: { cash: -cashHit * 0.2, brand: -1, msg: '程序走得慢，先拖着。', costUp: 10 } }
      ];
    } else {
      title = '地方招商政策';
      text = '一个中部城市愿意给三年厂房免租和 ' + Math.round(cashHit * 0.8 / 1e4) + ' 万补贴，条件是厂子落在他们那儿。';
      opts = [
        { label: '签约落地', eff: { cash: cashHit * 0.8, costDown: 90, msg: '补贴到账，供应链成本降了一点。' } },
        { label: '不签，保持灵活', eff: { costDown: 30, msg: '少拿一笔钱，但产能调度更自由。' } }
      ];
    }

    state.pendingEvent = {
      type: 'gen', id: 'gen', title: title, text: text,
      options: opts.map(function (o) { return { label: o.label }; }),
      payload: opts.map(function (o) { return o.eff; })
    };
    return state.pendingEvent;
  };

  /* ---------------- 外部事件（AI 生成） ---------------- */
  S.setCustomEvent = function (state, ev) {
    if (!ev || !ev.title) return false;
    var opts = (ev.options || []).slice(0, 3);
    if (!opts.length) return false;
    state.pendingEvent = {
      type: 'gen', id: 'ai',
      title: String(ev.title).slice(0, 40),
      text: String(ev.text || '').slice(0, 300),
      options: opts.map(function (o) { return { label: String(o.label || '接受').slice(0, 30) }; }),
      payload: opts.map(function (o) { return o.effect || {}; })
    };
    return true;
  };

  S.resolveEvent = function (state, index) {
    var pe = state.pendingEvent;
    if (!pe) return null;
    if (pe.type === 'crisis') return S.resolveCrisis(state, index);
    if (pe.type === 'gen') {
      var eff = (pe.payload && pe.payload[index]) || {};
      if (eff.cash) state.cash += eff.cash;
      if (eff.brand) state.brand = clamp(state.brand + eff.brand, 1, 100);
      if (eff.costUp) state.flags.costUp = (state.flags.costUp || 0) + eff.costUp;
      if (eff.costDown) state.flags.costDown = (state.flags.costDown || 0) + eff.costDown;
      if (eff.demandHit) state.flags.demandHit = (state.flags.demandHit || 0) + eff.demandHit;
      if (eff.hype) state.flags.hypeBoost = { v: eff.hype, d: 20 };
      if (eff.priceCut) {
        state.products.forEach(function (p) {
          if (p.active && !p.discontinued) { p.price = Math.max(299, p.price - eff.priceCut); p.cutCount++; }
        });
      }
      state.pendingEvent = null;
      S.pushNews(state, '【' + pe.title + '】' + (eff.msg || ''), 'info');
      return eff.msg || '';
    }
    var ev = D.EVENTS.filter(function (e) { return e.id === pe.id; })[0];
    if (!ev) { state.pendingEvent = null; return null; }
    var opt = ev.options[index] || ev.options[0];
    var msg = opt.effect(state) || '';
    // 说明（V3.17.12 设定）：剧情事件直接加减 s.brand 时不在这里二次 clamp ——
    // 品牌值已到巅峰（100）时允许被事件推到 100 以上，作为「品牌深入人心、人人想多买一份」的短期峰值；
    // 次日 bumpBrand 会自然回落收敛到 100 以内。
    state.pendingEvent = null;
    S.pushNews(state, '【' + ev.title + '】' + msg, pe.isBad ? 'bad' : 'good');
    return msg;
  };

  S.triggerCrisis = function (state) {
    state.pendingEvent = {
      type: 'crisis',
      title: '资金链告急',
      text: '账上现金 ' + fmtMoney(state.cash) + '，已经跌穿银行授信。供应商开始催款，员工在等这个月的工资。你必须做出选择。',
      options: [
        { label: '接受战略投资（出让股份，注资 3 亿）' },
        { label: '大规模裁员收缩（省下固定开支，品牌受损）' },
        { label: '清算倒闭' }
      ]
    };
  };

  S.resolveCrisis = function (state, index) {
    state.pendingEvent = null;
    if (index === 0) {
      state.cash += 3.0e8;
      state.brand = clamp(state.brand - 4, 1, 100);
      state.flags.austerity = 30;
      S.pushNews(state, '接受了战略投资，账上多了 3 亿。代价是话语权和一点体面。', 'good');
      return '注资 3 亿';
    }
    if (index === 1) {
      state.cash += 1.2e8;
      state.brand = clamp(state.brand - 12, 1, 100);
      state.flags.austerity = 180;
      S.pushNews(state, '裁员 40%，砍掉两条产品线。公司活下来了。', 'bad');
      return '裁员收缩';
    }
    state.gameOver = { day: state.day, reason: '资金链断裂，公司清算。', stats: JSON.parse(JSON.stringify(state.stats)) };
    S.pushNews(state, '公司清算。', 'bad');
    return '倒闭';
  };

  S.checkMilestones = function (state) {
    D.MILESTONES.forEach(function (m) {
      if (state.milestones.indexOf(m.id) >= 0) return;
      if (m.check(state)) {
        state.milestones.push(m.id);
        S.pushNews(state, '🏆 达成成就「' + m.name + '」', 'good');
      }
    });
  };

  /* ---------------- 玩家操作 ---------------- */
  S.enterRegion = function (state, regionId) {
    var reg = state.regions.filter(function (r) { return r.id === regionId; })[0];
    var rdef = D.REGIONS.filter(function (r) { return r.id === regionId; })[0];
    if (!reg || reg.entered) return false;
    if (state.cash < rdef.entryCost) return false;
    state.cash -= rdef.entryCost;
    reg.entered = true;
    reg.ramp = 0.05;
    S.pushNews(state, '正式进入' + rdef.name + '市场，前期投入 ' + fmtMoney(rdef.entryCost) + '。', 'good');
    return true;
  };

  S.buyCapacity = function (state, units) {
    var cost = units * 1500;
    if (state.cash < cost) return false;
    state.cash -= cost;
    S.finEnsure(state).capex += cost;
    state.capacity += units;
    return true;
  };

  /* ---------------- 品牌调性 / 子品牌修正 ---------------- */
  S.trait = function (state) {
    return (D.TRAITS || []).filter(function (t) { return t.id === (state.trait || 'none'); })[0] || D.TRAITS[0];
  };

  // 渠道结算比例：线上直营 96%，全渠道 88%（要给线上平台分成），线下 80%（经销商让利）
  S.channelRate = function (state) {
    var cid = state.channel;
    if (cid && typeof cid === 'object') cid = cid.id;
    return cid === 'offline' ? 0.80 : cid === 'omni' ? 0.88 : 0.96;
  };

  S.channel = function (state) {
    return (D.CHANNELS || []).filter(function (c) { return c.id === (state.channel || 'online'); })[0] || D.CHANNELS[0];
  };

  S.setChannel = function (state, id) {
    var c = D.CHANNELS.filter(function (x) { return x.id === id; })[0];
    if (!c) return false;
    if (state.channel === id) return true;
    state.channel = id;
    S.pushNews(state, '渠道策略切换为「' + c.name + '」。', 'info');
    return true;
  };

  S.modifiers = function (state, brandId) {
    S.techEnsure(state);
    var style = state.style || D.STYLES[0];
    var out = {
      bomMult: style.bomMult || 1,
      perfMult: style.perfMult || 1,
      camMult: style.camMult || 1,
      designAdd: style.designAdd || 0,
      rdMult: (style.rdMult || 1) * (S.trait(state).rdMult || 1),
      buzzMult: (style.buzzMult || 1) * (S.channel(state).buzzMult || 1) * (S.trait(state).buzzMult || 1)
    };
    var indepSb = null;
    if (brandId && brandId !== 'main') {
      var list = state.subBrands || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === brandId) { indepSb = list[i]; break; }
      }
      if (indepSb) {
        // V3.17.12 独立化 Lv.1 起脱离主品牌调性约束（研发/营销系数仍保留）
        if ((indepSb.indep || 0) >= 1) {
          out.bomMult = 1;
          out.perfMult = 1;
          out.camMult = 1;
          out.designAdd = 0;
        }
        // 子品牌自身模板数值仍生效
        out.bomMult *= (indepSb.bomMult || 1);
        out.perfMult *= (indepSb.perfMult || 1);
        out.designAdd += (indepSb.designAdd || 0);
        var rl = indepSb.rdLevel || 0;
        out.perfMult *= 1 + rl * 0.02;
        out.designAdd += rl * 2;
        if ((indepSb.indep || 0) >= 1) out.designAdd += 6;           // 独立设计语言
        if ((indepSb.indep || 0) >= 2) out.bomMult *= 0.97;           // 独立渠道网络：成本 -3%
      }
    }
    // V3.17.12 自研技术树：所有品牌（含主品牌）都吃技术加成
    var tb = S.techBonus(state);
    out.perfMult *= 1 + (tb.perf || 0);
    out.camMult *= 1 + (tb.cam || 0);
    out.designAdd += (tb.design || 0);
    out.bomMult *= 1 + (tb.bom || 0);
    if (typeof S.expandMods === 'function') {
      var xm = S.expandMods(state);
      out.perfMult *= xm.perfMult || 1;
      out.camMult *= xm.camMult || 1;
      out.bomMult *= xm.bomMult || 1;
      out.designAdd += xm.designAdd || 0;
      out.buzzMult *= xm.buzzMult || 1;
    }
    return out;
  };

  S.launchCost = function (state, spec, brandId) {
    var mods = S.modifiers(state, brandId);
    var st = S.phoneStats(spec, state.year, mods, state);
    if (!st) return 0;
    return Math.round((4e6 + 6e6 * st.specN + 0.8e6 * st.feats.length + (st.form.bom - 1) * 4e7) * (mods.rdMult || 1));
  };

  /* ---------------- 配件包（V3.5.0） ---------------- */
  function accInfo(ids) {
    var list = [];
    (ids || []).forEach(function (id) {
      for (var i = 0; i < D.ACCESSORIES.length; i++) {
        if (D.ACCESSORIES[i].id === id) { list.push(D.ACCESSORIES[i]); break; }
      }
    });
    return {
      ids: list.map(function (a) { return a.id; }),
      cost: list.reduce(function (s, a) { return s + a.cost; }, 0),
      income: list.reduce(function (s, a) { return s + a.income; }, 0),
      rating: list.reduce(function (s, a) { return s + a.rating; }, 0)
    };
  }
  S.accInfo = accInfo;

  S.launch = function (state, cfg) {
    var brandId = cfg.brandId || 'main';
    S.seriesEnsure(state);
    S.teamEnsure(state);
    S.communityEnsure(state);
    var brandVal = S.brandValue(state, brandId);
    var modsL = S.modifiers(state, brandId);
    var st = S.phoneStats(cfg.spec, state.year, modsL, state);
    if (!st) return { ok: false, msg: '参数不完整' };
    var rd = S.launchCost(state, cfg.spec, brandId);
    var buzzCost = Math.round((cfg.buzz || 0) * 3.0e7);
    if (state.cash < rd + buzzCost) return { ok: false, msg: '现金不足，研发和发布会需要 ' + fmtMoney(rd + buzzCost) };

    state.cash -= rd + buzzCost;
    state.stats.rd += rd;
    S.finEnsure(state).rd += rd + buzzCost;

    var launchSeriesId = cfg.seriesId;
    var launchSeriesFind = launchSeriesId ? S.seriesFind(state, launchSeriesId) : { ok: false };
    if (!launchSeriesFind.ok || launchSeriesFind.brandId !== brandId) {
      var firstSeries = S.seriesList(state, brandId)[0];
      launchSeriesId = firstSeries ? firstSeries.id : null;
      launchSeriesFind = launchSeriesId ? S.seriesFind(state, launchSeriesId) : { ok: false };
    }
    var launchSeries = launchSeriesFind.ok ? launchSeriesFind.series : null;
    if (cfg.name) cfg.name = S.seriesProductName(state, launchSeriesId, cfg.name);
    var launchOsYears = S.osNormalizeYears(cfg.extras && cfg.extras.osYears);
    var launchOsDef = S.osDef(launchOsYears);
    var launchTeamEff = S.teamEffective(state);
    var launchDesignAdd = clamp((launchTeamEff.design - 2) * 0.003, 0, 0.03);
    var launchCommunity = S.communityStats(state);
    var launchBetaBefore = launchCommunity.betaUsers || 0;
    var launchRatingAdd = S.teamDesignBonus(state) + launchCommunity.ratingBonus
      + (state.legacyLaunchRating || 0);
    if (launchBetaBefore > 0) state.community.betaUsers = 0;
    var launchBuzzAdd = launchCommunity.buzzBonus + (launchBetaBefore > 0 ? 0.03 : 0);

    var ref = S.refPrice(state.year);
    var band = S.bandOf(cfg.price, state.year);

    // 同价位对手平均性价比
    var eraMax = S.eraMaxRaw(state.year);
    var peers = [];
    state.competitors.forEach(function (c) {
      if (!c.active) return;
      c.phones.forEach(function (cp) {
        if (Math.abs(cp.price - cfg.price) / cfg.price < 0.35) {
          peers.push((cp.rawScore / eraMax) / Math.pow(cp.price / ref, 0.45));
        }
      });
    });
    var peerIdx = peers.length ? mean(peers) : 0.9;
    var myIdx = st.specN / Math.pow(cfg.price / ref, 0.45);
    var rel = myIdx / Math.max(0.1, peerIdx);
    var score10 = clamp(6.0 + 3.3 * (rel - 1) + (brandVal - 50) * 0.008 + st.designN * 0.5, 2.0, 10);
    var launchBuzz = clamp(((cfg.buzz || 0) * 0.9 + brandVal / 220) * (modsL.buzzMult || 1) + launchBuzzAdd, 0, 1);

    var skuCfgs = cfg.skus && cfg.skus.length ? cfg.skus : S.buildSkus(state, cfg.spec, cfg.price, cfg.multi);
    var skus = skuCfgs.map(function (s, i) {
      var ram = S.get(D.RAMS, s.ram);
      var sto = S.get(D.STORAGES, s.sto);
      return {
        id: 'sku' + i,
        ram: s.ram, sto: s.sto,
        ramGb: ram ? ram.gb : 0, stoGb: sto ? sto.gb : 0,
        tag: s.tag || '',
        alias: s.alias || '',
        price: s.price,
        unitCost: S.skuCost(state, st, s),
        stock: 0, sold: 0, lastSales: 0
      };
    });

    var ex = cfg.extras || {};
    var warranty = Math.max(1, Math.min(3, ex.warranty || 1));
    var care = !!ex.care;
    var acc = accInfo(ex.accessories);                       // 配件包（V3.5.0）
    var extraCost = (warranty - 1) * 45 + (care ? 60 : 0) + acc.cost + launchOsDef.cost;
    var ratingBonus = (warranty - 1) * 1.6 + (care ? 2 : 0) + acc.rating + launchOsDef.rating;

    var product = {
      id: 'p' + state.day + '_' + state.products.length,
      name: cfg.name || (S.brandLabel(state, brandId) + ' 新机'),
      brandId: brandId,
      overseas: !!(S.subBrand(state, brandId) && S.subBrand(state, brandId).overseas),
      price: cfg.price,
      spec: cfg.spec,
      specName: st.display,
      form: st.form.id,
      formDemand: st.formDemand,
      rawScore: st.rawSpec,
      eraMaxAtLaunch: S.eraMaxRaw(state.year),
      refAtLaunch: S.refPrice(state.year),
      designN: clamp(st.designN + launchDesignAdd, 0, 1.2),
      featN: st.featN,
      seriesId: launchSeriesId,
      osYears: launchOsDef.years,
      osStartDay: state.day,
      osUntilDay: launchOsDef.years > 0 ? state.day + launchOsDef.years * 365 : 0,
      osExpired: false,
      seriesRating: 0,
      bom: st.bom + extraCost,
      unitCost: Math.round((st.bom + extraCost) * state.difficulty.cost * state.origin.supply * (S.channel(state).costMult || 1) * (S.trait(state).costMult || 1)),
      thickness: st.thickness,
      weight: st.weight,
      flaws: st.flaws,
      flawNotes: st.flawNotes,
      specs: st,
      launchDay: state.day,
      age: 0,
      stock: 0,
      sold: 0,
      daySales: 0,
      dayWant: 0,
      lastSales: 0,
      rating: clamp(score10 * 10 + ratingBonus + launchRatingAdd + (S.channel(state).rating || 0), 0, 100),
      warranty: warranty,
      extraRating: ratingBonus,                             // 售后/系统承诺口碑加成，改款时按差额重算（V3.10.0）
      care: care,
      accIncome: acc.income,                                // 配件包单台附加收入（V3.5.0）
      accIds: acc.ids,
      sellBias: S.sellBias(state, cfg.spec, st),            // 卖点需求倾向（V3.5.0）
      buzz: launchBuzz,
      mediaScore: score10,
      stockoutDays: 0,
      stockDays: 18,
      lostSales: 0,
      cutCount: 0,
      prodShare: 1,
      active: true,
      discontinued: false
    };
    state.products.push(product);
    var sbL = S.subBrand(state, brandId);
    if (sbL) {
      if (sbL.featBonus) product.featN = clamp(product.featN + sbL.featBonus, 0, 1);
      if (sbL.signature) product.signature = sbL.signature.slice();
      // V3.17.12 独立渠道网络：销量倾向 +4%
      if ((sbL.indep || 0) >= 2) product.sellBias = (product.sellBias || 1) * 1.04;
    }
    var osUnitAdd = Math.round(launchOsDef.cost
      * num(state.difficulty && state.difficulty.cost, 1)
      * num(state.origin && state.origin.supply, 1));
    product.skus = skus;
    product.price = Math.min.apply(null, skus.map(function (s) { return s.price; }));
    product.unitCost = skus[0].unitCost + osUnitAdd;
    product.skus.forEach(function (s) { s.unitCost += osUnitAdd; });
    if (launchSeries) {
      var launchSeriesMods = S.seriesMods(state, launchSeriesId);
      if (launchSeriesMods) {
        product.designN = clamp(product.designN + launchSeriesMods.designAdd * 0.01, 0, 1.2);
        product.rating = clamp(product.rating + launchSeriesMods.ratingAdd, 0, 100);
        product.sellBias = (product.sellBias || 1)
          * launchSeriesMods.sellBias
          * S.seriesPriceBonus(state, launchSeriesId, product.price);
        product.seriesRating = launchSeriesMods.ratingAdd;
        product.extraRating = ratingBonus + launchSeriesMods.ratingAdd;
        launchSeries.asset = Math.min(100, (launchSeries.asset || 0) + 6);
        launchSeries.gens = (launchSeries.gens || 0) + 1;
      }
    }
    state.stats.launched++;
    S.pushNews(state, '发布「' + product.name + '」，定价 ' + product.price + ' 元，媒体评分 ' + score10.toFixed(1) + '。', 'good');
    S.addMark(state, 'launch', '发布「' + product.name + '」');
    return { ok: true, product: product, rd: rd, score: score10 };
  };

  S.applyPrice = function (state, p, newBase) {
    var old = p.price;
    if (!p.skus || !p.skus.length) { p.price = newBase; return; }
    var delta = newBase - old;
    p.skus.forEach(function (s) { s.price = Math.max(199, Math.round(s.price + delta)); });
    p.price = Math.min.apply(null, p.skus.map(function (s) { return s.price; }));
  };

  S.setPrice = function (state, pid, price) {
    var p = state.products.filter(function (x) { return x.id === pid; })[0];
    if (!p) return false;
    if (price < p.price) p.cutCount++;
    S.applyPrice(state, p, price);
    return true;
  };

  S.setSkuPrice = function (state, pid, skuId, price) {
    var p = state.products.filter(function (x) { return x.id === pid; })[0];
    if (!p || !p.skus) return false;
    var s = p.skus.filter(function (x) { return x.id === skuId; })[0];
    if (!s) return false;
    s.price = Math.max(199, Math.round(price));
    p.price = Math.min.apply(null, p.skus.map(function (x) { return x.price; }));
    return true;
  };

  S.setProdShare = function (state, pid, v) {
    var p = state.products.filter(function (x) { return x.id === pid; })[0];
    if (!p) return false;
    p.prodShare = clamp(v, 0, 2);
    return true;
  };

  S.refit = function (state, pid, cfg) {
    S.seriesEnsure(state);
    S.teamEnsure(state);
    var p = state.products.filter(function (x) { return x.id === pid; })[0];
    if (!p) return { ok: false, msg: '找不到这个机型' };
    var st = S.phoneStats(cfg.spec, state.year, S.modifiers(state, p.brandId), state);
    if (!st) return { ok: false, msg: '参数不完整' };
    var cost = Math.round(S.launchCost(state, cfg.spec, p.brandId) * 0.45);
    if (state.cash < cost) return { ok: false, msg: '改款研发需要 ' + fmtMoney(cost) };
    state.cash -= cost;
    state.stats.rd += cost;
    S.finEnsure(state).rd += cost;

    var refitSeriesId = p.seriesId;
    var refitSeriesFind = cfg.seriesId ? S.seriesFind(state, cfg.seriesId) : { ok: false };
    if (refitSeriesFind.ok && refitSeriesFind.brandId === (p.brandId || 'main')) {
      refitSeriesId = cfg.seriesId;
    }
    p.seriesId = refitSeriesId;
    var refitSeries = S.seriesFind(state, refitSeriesId);
    var refitSeriesMods = refitSeries.ok ? S.seriesMods(state, refitSeriesId) : null;
    var refitOsOld = S.osDef(p.osYears || 0);
    var refitOsYears = cfg.extras && cfg.extras.osYears !== undefined
      ? S.osNormalizeYears(cfg.extras.osYears) : refitOsOld.years;
    var refitOsDef = S.osDef(refitOsYears);
    if (refitOsYears !== refitOsOld.years) {
      p.osStartDay = state.day;
      p.osUntilDay = refitOsYears > 0 ? state.day + refitOsYears * 365 : 0;
      p.osExpired = false;
    }
    p.osYears = refitOsDef.years;
    p.spec = cfg.spec;
    p.specName = st.display;
    p.rawScore = st.rawSpec;
    var refitTeamEff = S.teamEffective(state);
    var refitTeamDesignAdd = clamp((refitTeamEff.design - 2) * 0.003, 0, 0.03);
    p.designN = clamp(st.designN + refitTeamDesignAdd + (refitSeriesMods ? refitSeriesMods.designAdd * 0.01 : 0), 0, 1.2);
    p.featN = st.featN;
    // 改款也要算上保修/碎屏险/配件包的成本与渠道系数（V3.10.0 修复：原先直接用 st.bom，改款后这些成本会丢）
    var exR = cfg.extras || {};
    var warrantyR = Math.max(1, Math.min(3, exR.warranty || p.warranty || 1));
    var careR = exR.care !== undefined ? !!exR.care : !!p.care;
    var accR = accInfo(exR.accessories || p.accIds);
    var extraCostR = (warrantyR - 1) * 45 + (careR ? 60 : 0) + accR.cost + refitOsDef.cost;
    var ratingBonusR = (warrantyR - 1) * 1.6 + (careR ? 2 : 0) + accR.rating + refitOsDef.rating;
    var seriesRatingR = refitSeriesMods ? refitSeriesMods.ratingAdd : 0;
    var oldSeriesRatingR = p.seriesRating || 0;
    var oldPermanentExtraR = (p.extraRating || 0) - oldSeriesRatingR;
    var refitOsUnitAdd = Math.round(refitOsDef.cost
      * num(state.difficulty && state.difficulty.cost, 1)
      * num(state.origin && state.origin.supply, 1));
    p.bom = st.bom + extraCostR;
    p.unitCost = Math.round((st.bom + extraCostR) * state.difficulty.cost * state.origin.supply * (S.channel(state).costMult || 1) * (S.trait(state).costMult || 1));
    p.eraMaxAtLaunch = S.eraMaxRaw(state.year);
    p.refAtLaunch = S.refPrice(state.year);
    if (p.skus) p.skus.forEach(function (s) {
      s.unitCost = S.skuCost(state, st, s) + refitOsUnitAdd;
    });
    p.thickness = st.thickness;
    p.weight = st.weight;
    p.flaws = st.flaws;
    p.flawNotes = st.flawNotes;
    p.form = st.form.id;
    p.formDemand = st.formDemand;
    p.specs = st;
    p.sellBias = S.sellBias(state, cfg.spec, st);           // 改款后重算卖点倾向（V3.5.0）
    p.warranty = warrantyR;                                  // 继承或更新售后（V3.10.0 统一处理）
    p.care = careR;
    p.accIncome = accR.income;
    p.accIds = accR.ids;
    if (cfg.name) p.name = S.seriesProductName(state, refitSeriesId, cfg.name);
    if (cfg.price && cfg.price !== p.price) {
      if (cfg.price < p.price) p.cutCount++;
      p.price = cfg.price;
    }
    if (refitSeriesMods) {
      p.sellBias = (p.sellBias || 1) * refitSeriesMods.sellBias
        * S.seriesPriceBonus(state, refitSeriesId, p.price);
      refitSeries.asset = Math.min(100, (refitSeries.asset || 0) + 3);
      refitSeries.gens = (refitSeries.gens || 0) + 1;
    }
    p.rating = clamp(
      p.rating - 2 + (ratingBonusR - oldPermanentExtraR) + (seriesRatingR - oldSeriesRatingR),
      40, 100
    );   // 改款扣 2 分，售后/系统承诺/系列口碑按差额算
    p.extraRating = ratingBonusR + seriesRatingR;
    p.seriesRating = seriesRatingR;
    p.refitCount = (p.refitCount || 0) + 1;
    S.pushNews(state, '「' + p.name + '」完成改款，配置已更新。', 'info');
    S.addMark(state, 'refit', '改款「' + p.name + '」');
    return { ok: true, cost: cost, product: p };
  };

  /* ---------------- 机型生命周期体检（新增） ----------------
   * 纯规则：按销量趋势 / 库存可售天数 / 毛利 / 口碑 / 上市天数给出建议，不改状态。
   * 返回 { kind:'promo'|'refit'|'kill', level:'warn'|'bad', act, text } 或 null（健康）。 */
  S.lifeCheck = function (state, p) {
    if (!p || !p.active || p.discontinued) return null;
    var log = p.salesLog || [];
    var age = p.age || Math.max(0, state.day - (p.launchDay || 0));
    var want = Math.max(p.lastWant || 0, p.lastSales || 0);
    var stock = Math.max(0, p.stock || 0);
    var cover = want > 1 ? stock / want : (stock > 0 ? 999 : 0);
    var tgt = (p.stockDays === undefined || p.stockDays === null) ? 18 : p.stockDays;
    var margin = p.price * S.channelRate(state) - (p.unitCost || 0);
    function avg(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; }
    var a7 = avg(log.slice(-7)), b7 = avg(log.slice(-14, -7));
    var peak = log.length ? Math.max.apply(null, log) : 0;
    if (margin <= 0 && age >= 45 && a7 > 0 && a7 < Math.max(20, peak * 0.15)) {
      return { kind: 'kill', level: 'bad', act: 'kill', text: '单台毛利为负，近 7 天日均仅 ' + Math.round(a7) + ' 台，建议停产止损' };
    }
    if (age >= 200 && peak > 0 && a7 < peak * 0.18 && cover > tgt * 1.2) {
      return { kind: 'kill', level: 'warn', act: 'kill', text: '上市 ' + age + ' 天，日销只剩峰值的 ' + Math.round(a7 / peak * 100) + '%，还压着 ' + (cover > 900 ? '大量' : Math.round(cover) + ' 天') + '库存，可以考虑停产' };
    }
    if (cover > Math.max(35, tgt * 2.2) && margin > 0) {
      return { kind: 'promo', level: 'warn', act: 'promo', text: '库存可售 ' + (cover > 900 ? '很多' : Math.round(cover)) + ' 天（目标 ' + tgt + ' 天），建议开一轮促销消化' };
    }
    if (age >= 60 && b7 >= 30 && a7 < b7 * 0.72) {
      return { kind: 'refit', level: 'warn', act: 'refit', text: '近 7 天日均 ' + Math.round(a7) + ' 台，比前 7 天跌了 ' + Math.round((1 - a7 / b7) * 100) + '%，考虑改款（换芯/换屏）续命' };
    }
    if (age >= 45 && (p.rating || 0) < 62 && a7 > 0) {
      return { kind: 'refit', level: 'warn', act: 'refit', text: '口碑只有 ' + Math.round(p.rating) + ' 分，改款补齐短板（屏幕/相机/售后）能拉回来' };
    }
    return null;
  };

  /* ---------------- 限时促销（V3.5.0） ----------------
   * p.promo = { untilDay, rate, orig:{price,skus}, discPrice }
   * 促销期按折扣价销售 + 销量小增益，到期由 S.tick 自动回弹原价。 */
  S.promoBoost = function (rate) {
    var r = Number(rate);
    if (!(r > 0 && r < 1)) r = 1;
    return Math.min(1.35, 1 + (1 - r) * 4);      // 95 折 → ×1.20，9 折 → ×1.30，85 折 → ×1.35
  };

  // 恢复原价（不发新闻）。若促销期间价格被手动/自动改动过，则保留现价只清促销状态。
  S.endPromo = function (p) {
    if (!p || !p.promo) return false;
    var pr = p.promo;
    if (p.price === pr.discPrice) {
      if (p.skus && p.skus.length && pr.orig && pr.orig.skus) {
        p.skus.forEach(function (s, i) {
          if (pr.orig.skus[i] !== undefined) s.price = pr.orig.skus[i];
        });
        p.price = Math.min.apply(null, p.skus.map(function (s) { return s.price; }));
      } else if (pr.orig) {
        p.price = pr.orig.price;
      }
    }
    delete p.promo;
    return true;
  };

  S.startPromo = function (state, pid, days, rate) {
    var p = state.products.filter(function (x) { return x.id === pid; })[0];
    if (!p || !p.active || p.discontinued) return { ok: false, msg: '这个机型不能促销' };
    if (p.promo) return { ok: false, msg: '「' + p.name + '」已经在促销中了，同机型同时只能有一个' };
    days = Math.max(1, Math.round(Number(days) || 7));
    rate = Number(rate);
    if (!(rate > 0 && rate < 1)) rate = 0.95;
    var orig = { price: p.price, skus: (p.skus || []).map(function (s) { return s.price; }) };
    if (p.skus && p.skus.length) {
      p.skus.forEach(function (s) { s.price = Math.max(199, Math.round(s.price * rate)); });
      p.price = Math.min.apply(null, p.skus.map(function (s) { return s.price; }));
    } else {
      p.price = Math.max(199, Math.round(p.price * rate));
    }
    p.promo = { untilDay: state.day + days, rate: rate, orig: orig, discPrice: p.price };
    S.pushNews(state, '「' + p.name + '」开启限时促销：' + Math.round(rate * 10) + ' 折，' + days + ' 天，销量加成 ×' +
      S.promoBoost(rate).toFixed(2) + '。', 'good');
    S.addMark(state, 'promo', '促销「' + p.name + '」');
    return { ok: true, msg: p.name + ' 促销 ' + days + ' 天（' + Math.round(rate * 10) + ' 折）', promo: p.promo };
  };

  S.cancelPromo = function (state, pid) {
    var p = state.products.filter(function (x) { return x.id === pid; })[0];
    if (!p || !p.promo) return { ok: false, msg: '没有进行中的促销' };
    S.endPromo(p);
    S.pushNews(state, '「' + p.name + '」促销提前取消，价格已恢复原价。', 'info');
    return { ok: true, msg: p.name + ' 促销已取消，价格恢复' };
  };

  S.discontinue = function (state, pid) {
    var p = state.products.filter(function (x) { return x.id === pid; })[0];
    if (!p) return false;
    p.discontinued = true;
    S.pushNews(state, '「' + p.name + '」停产。', 'info');
    return true;
  };

  /* ---------------- 自动配机（演示 / 自动设计） ---------------- */
  S.autoSpec = function (year, tier) {
    function pick(list, key) {
      var a = list.slice().sort(function (x, y) { return x[key] - y[key]; });
      return a[Math.min(a.length - 1, Math.max(0, Math.round(tier * (a.length - 1))))];
    }
    var screens = S.available(D.SCREENS, year).filter(function (s) { return s.inch < 7; });
    var feats = S.available(D.FEATURES, year).filter(function (f) { return f.wow >= 4 && f.cost <= 140; }).slice(-7);
    return {
      form: 'bar',
      combo: pick(S.available(D.COMBOS, year), 'score').id,
      soc: pick(S.available(D.SOCS, year), 'perf').id,
      ram: pick(S.available(D.RAMS, year), 'score').id,
      sto: pick(S.available(D.STORAGES, year), 'score').id,
      scr: pick(screens, 'score').id,
      cam: pick(S.available(D.CAMERAS, year), 'score').id,
      bat: pick(S.available(D.BATTERIES, year), 'mah').id,
      mat: pick(S.available(D.MATERIALS, year), 'design').id,
      shp: pick(S.available(D.SHAPES, year), 'design').id,
      cutout: pick(S.available(D.CUTOUTS, year), 'design').id,
      lenses: ['uw'],
      lightness: 'std',
      features: feats.map(function (f) { return f.id; })
    };
  };

  /* ---------------- 子品牌 ---------------- */
  S.canCreateSubBrand = function (state, tplId) {
    var tpl = D.SUBBRANDS.filter(function (t) { return t.id === tplId; })[0];
    if (!tpl) return { ok: false, msg: '没有这个模板' };
    if ((state.subBrands || []).length >= 3) return { ok: false, msg: '子品牌最多 3 个' };
    if (state.brand < tpl.brandMin) return { ok: false, msg: '主品牌值需要达到 ' + tpl.brandMin };
    if (state.cash < tpl.cost) return { ok: false, msg: '现金不足，需要 ' + fmtMoney(tpl.cost) };
    return { ok: true, tpl: tpl };
  };

  S.createSubBrand = function (state, tplId, name) {
    var chk = S.canCreateSubBrand(state, tplId);
    if (!chk.ok) return chk;
    var tpl = chk.tpl;
    state.cash -= tpl.cost;
    var sb = {
      id: 'sb' + state.subBrands.length + '_' + state.day,
      tplId: tpl.id,
      name: name || tpl.name,
      brand: tpl.brandStart,
      growth: tpl.growth,
      priceCap: tpl.priceCap,
      bomMult: tpl.bomMult,
      designAdd: tpl.designAdd,
      perfMult: tpl.perfMult,
      overseas: !!tpl.overseas,
      rdLevel: 0,
      indep: 0,            // V3.17.12 独立化等级 0~4
      spunOff: false,      // 是否已分拆独立融资
      revCum: 0,           // 累计营收（分拆估值用）
      unitsCum: 0,         // 累计销量
      launchedDay: state.day,
      series: null
    };
    state.subBrands.push(sb);
    S.seriesEnsure(state);
    S.pushNews(state, '推出子品牌「' + sb.name + '」，定位：' + tpl.desc, 'good');
    return { ok: true, sub: sb };
  };

  /* ---------------- SKU 销售 ---------------- */
  S.sellInto = function (state, p, want) {
    var ch = S.channelRate(state);
    if (!p.skus || !p.skus.length) {
      var sold = Math.min(want, p.stock || 0);
      p.stock = (p.stock || 0) - sold;
      return { units: sold, revenue: sold * (p.price || 0) * ch, lost: Math.max(0, want - sold) };
    }
    var minP = Math.min.apply(null, p.skus.map(function (s) { return s.price; }));
    var sigma = Math.max(150, minP * 0.4);
    function w(s) {
      if (s.stock <= 0) return 0;
      return Math.exp(-(s.price - minP) / sigma);
    }
    // 需求权重（V3.11.7）：按价格算每档需求占比并累计到 s.dayWant（含没卖出去的订单），供次日排产分摊
    var wAll = 0;
    p.skus.forEach(function (s) { wAll += Math.exp(-(s.price - minP) / sigma); });
    p.skus.forEach(function (s) {
      var shareD = wAll > 0 ? Math.exp(-(s.price - minP) / sigma) / wAll : 1 / p.skus.length;
      s.dayWant = (s.dayWant || 0) + want * shareD;
    });
    var units = 0, revenue = 0, left = want;
    for (var pass = 0; pass < 3 && left > 0.5; pass++) {
      var avail = p.skus.filter(function (s) { return s.stock > 0; });
      if (!avail.length) break;
      var wsum = 0;
      avail.forEach(function (s) { wsum += w(s); });
      if (wsum <= 0) break;
      var before = left;
      var budget = left; // 本轮的分配基数必须固定，否则每个 SKU 都按缩水后的剩余量算，会凭空漏单
      avail.forEach(function (s) {
        var target = budget * (w(s) / wsum);
        var take = Math.min(target, s.stock);
        if (take <= 0) return;
        s.stock -= take;
        s.sold = (s.sold || 0) + take;
        s.lastSales = (s.lastSales || 0) * 0.78 + take * 0.22;
        units += take;
        revenue += take * s.price * ch;
        left -= take;
      });
      if (left >= before - 0.5) break;
    }
    return { units: units, revenue: revenue, lost: Math.max(0, want - units) };
  };

  /* ---------------- SKU 生成 ---------------- */
  S.buildSkus = function (state, spec, basePrice, multi) {
    var rams = S.partsOf(state, 'ram', D.RAMS, state.year);
    var stos = S.partsOf(state, 'sto', D.STORAGES, state.year);
    function nm(ramId, stoId) {
      var r = S.get(D.RAMS, ramId) || S.findPart(state, 'ram', ramId);
      var t = S.get(D.STORAGES, stoId) || S.findPart(state, 'sto', stoId);
      var rg = r ? (r.gb >= 1 ? r.gb + 'GB' : Math.round(r.gb * 1024) + 'MB') : '?';
      var tg = t ? (t.gb >= 1024 ? (t.gb / 1024) + 'TB' : t.gb + 'GB') : '?';
      return rg + ' + ' + tg;
    }
    var ri = -1, si = -1;
    for (var i = 0; i < rams.length; i++) if (rams[i].id === spec.ram) ri = i;
    for (var j = 0; j < stos.length; j++) if (stos[j].id === spec.sto) si = j;
    var out = [{ ram: spec.ram, sto: spec.sto, price: basePrice, tag: nm(spec.ram, spec.sto) }];
    if (!multi) return out;
    if (si >= 0 && si < stos.length - 1) {
      out.push({ ram: spec.ram, sto: stos[si + 1].id, price: Math.round(basePrice * 1.16 / 50) * 50 - 1, tag: nm(spec.ram, stos[si + 1].id) });
    } else if (ri >= 0 && ri < rams.length - 1) {
      out.push({ ram: rams[ri + 1].id, sto: spec.sto, price: Math.round(basePrice * 1.20 / 50) * 50 - 1, tag: nm(rams[ri + 1].id, spec.sto) });
    }
    if (si > 0) {
      out.push({ ram: spec.ram, sto: stos[si - 1].id, price: Math.round(basePrice * 0.86 / 50) * 50 - 1, tag: nm(spec.ram, stos[si - 1].id) });
    } else if (ri > 0) {
      out.push({ ram: rams[ri - 1].id, sto: spec.sto, price: Math.round(basePrice * 0.84 / 50) * 50 - 1, tag: nm(rams[ri - 1].id, spec.sto) });
    }
    return out;
  };

  S.skuCost = function (state, st, sku) {
    var ram = S.get(D.RAMS, sku.ram) || S.findPart(state, 'ram', sku.ram);
    var sto = S.get(D.STORAGES, sku.sto) || S.findPart(state, 'sto', sku.sto);
    if (!ram || !sto || !st.ram || !st.sto) return Math.round(st.bom * state.difficulty.cost * state.origin.supply);
    var bom = st.bom - st.ram.cost - st.sto.cost + ram.cost + sto.cost;
    return Math.round(bom * state.difficulty.cost * state.origin.supply);
  };

  S.upgradeSubBrand = function (state, sbId) {
    var sb = S.subBrand(state, sbId);
    if (!sb) return { ok: false, msg: '没有这个子品牌' };
    var lv = sb.rdLevel || 0;
    if (lv >= 5) return { ok: false, msg: '研发已经满级' };
    var cost = 1.2e8 * (lv + 1);
    if (state.cash < cost) return { ok: false, msg: '需要 ' + fmtMoney(cost) };
    state.cash -= cost;
    sb.rdLevel = lv + 1;
    S.pushNews(state, '「' + sb.name + '」研发中心升级到 Lv.' + sb.rdLevel + '。', 'good');
    return { ok: true, cost: cost };
  };

  /* ---------------- 备货 ---------------- */
  S.stockpile = function (state, productId, units) {
    var p = state.products.filter(function (x) { return x.id === productId; })[0];
    if (!p || !p.active) return { ok: false, msg: '没有这个机型' };
    units = Math.max(1, Math.round(units));
    var unitCost = p.unitCost || 0;
    if (unitCost <= 0) return { ok: false, msg: '成本数据异常' };
    var cost = Math.round(units * unitCost);
    if (state.cash < cost) return { ok: false, msg: '现金不足，需要 ' + fmtMoney(cost) };
    state.cash -= cost;
    if (p.skus && p.skus.length) {
      var base = Math.floor(units / p.skus.length);
      p.skus.forEach(function (s, i) {
        s.stock += (i === p.skus.length - 1) ? units - base * (p.skus.length - 1) : base;
      });
      p.stock = p.skus.reduce(function (a, s) { return a + s.stock; }, 0);
    } else {
      p.stock = (p.stock || 0) + units;
    }
    S.pushNews(state, '提前备货：' + p.name + ' 进货 ' + units.toLocaleString() + ' 台，占用现金 ' + fmtMoney(cost) + '。', 'info');
    return { ok: true, cost: cost, units: units };
  };

  /* ---------------- 突破性研发 ---------------- */
  S.tuneResearch = function (state, mode) {
    if (!state.pendingResearch) return false;
    var pr = state.pendingResearch;
    var list = (state.customParts[pr.kind] || []);
    var part = list.filter(function (p) { return p.id === pr.id; })[0];
    if (!part) { state.pendingResearch = null; return false; }
    var perfK = mode === 'perf' ? 1.22 : mode === 'cost' ? 0.86 : 1;
    var costK = mode === 'perf' ? 1.32 : mode === 'cost' ? 0.72 : 1;
    ['perf', 'score', 'mah'].forEach(function (f) {
      if (typeof part[f] === 'number') part[f] = Math.round(part[f] * perfK);
    });
    if (typeof part.cost === 'number') part.cost = Math.round(part.cost * costK);
    part.tuned = mode;
    state.pendingResearch = null;
    return part;
  };

  S.startResearch = function (state, kindId, tierId) {
    var kind = D.RD_KINDS.filter(function (k) { return k.id === kindId; })[0];
    var tier = D.RD_TIERS.filter(function (t) { return t.id === tierId; })[0];
    if (!kind || !tier) return { ok: false, msg: '参数不对' };
    // V3.17.12 挑战「技术封锁」研发成本倍率 + 技术树研发成本效果（负数为下降）
    var techRdCost = S.techBonus(state, 'rdCost') || 0;
    var cost = Math.round(kind.base * tier.mult * (state.rdCostMult || 1) * (1 + techRdCost));
    if (state.cash < cost) return { ok: false, msg: '资金不足，需要 ' + fmtMoney(cost) };
    state.cash -= cost;
    state.stats.rd += cost;
    S.finEnsure(state).rd += cost;
    var proj = {
      id: 'rd' + state.day + '_' + (state.rd ? state.rd.length : 0),
      kind: kindId, tier: tierId, cost: cost,
      total: tier.days, left: tier.days, quality: tier.quality,
      name: kind.name + ' · ' + tier.name
    };
    state.rd.push(proj);
    S.pushNews(state, '立项研发：' + proj.name + '，投入 ' + fmtMoney(cost) + '。', 'info');
    return { ok: true, project: proj, cost: cost };
  };

  function topOf(list, key, year) {
    var best = null;
    S.available(list, year).forEach(function (x) { if (!best || x[key] > best[key]) best = x; });
    return best;
  }

  S.completeResearch = function (state, proj) {
    S.techEnsure(state);
    // V3.17.12 挑战「技术封锁」成功率加成 + 技术树研发成功率加成；上限提升到 0.97
    var success = clamp(0.55 + proj.quality * 0.14 + (state.successAdd || 0)
      + (S.techBonus(state, 'rdSuccess') || 0) + S.teamRdSuccess(state), 0.55, 0.97);
    state.rd = state.rd.filter(function (p) { return p.id !== proj.id; });
    if (rand(state) > success) {
      var refund = Math.round(proj.cost * 0.3);
      state.cash += refund;
      S.finEnsure(state).rd -= refund;
      S.pushNews(state, '研发失败：' + proj.name + ' 没做出来，退回三成预算。', 'bad');
      // V3.17.12 失败也给 1 点技术点
      state.tech.pts += 1;
      state.tech.total += 1;
      S.pushNews(state, '🧬 技术点 +1（共 ' + state.tech.pts + '），可在研发页「自研技术树」点亮永久加成。', 'good');
      return { ok: false };
    }
    var y = state.year;
    var q = proj.quality;
    var words = D.PART_WORDS[proj.kind] || ['革新'];
    var word = words[Math.floor(rand(state) * words.length)];
    var part = { id: 'rd_' + proj.kind + '_' + state.day + '_' + Math.floor(rand(state) * 9999), year: y, custom: true, breakthrough: true };

    if (proj.kind === 'soc') {
      var s = topOf(D.SOCS, 'perf', y);
      part.name = word + ' 自研 SoC';
      part.perf = Math.round(s.perf * (1 + 0.18 * q));
      part.power = Math.round(s.power * 0.95);
      part.cost = Math.round(s.cost * 1.35);
    } else if (proj.kind === 'screen') {
      var sc = topOf(D.SCREENS, 'score', y);
      part.name = word + ' 超世代屏';
      part.inch = sc.inch;
      part.res = '超规格';
      part.score = Math.round(sc.score * (1 + 0.12 * q) + 4);
      part.cost = Math.round(sc.cost * 1.4);
      part.thin = (sc.thin || 0) - 0.05;
    } else if (proj.kind === 'ram') {
      var r = topOf(D.RAMS, 'gb', y);
      part.name = word + ' 超大内存 ' + (r.gb * 2) + 'GB';
      part.gb = r.gb * 2;
      part.score = Math.round(r.score * (1 + 0.6 * q));
      part.cost = Math.round(r.cost * 1.5);
    } else if (proj.kind === 'sto') {
      var st = topOf(D.STORAGES, 'gb', y);
      part.name = word + ' 闪存 ' + (st.gb * 2) + 'GB';
      part.gb = st.gb * 2;
      part.score = Math.round(st.score * (1 + 0.3 * q));
      part.cost = Math.round(st.cost * 1.4);
    } else if (proj.kind === 'camera') {
      var ca = topOf(D.CAMERAS, 'score', y);
      part.name = word + ' 影像模组';
      part.score = Math.round(ca.score * (1 + 0.15 * q) + 3);
      part.cost = Math.round(ca.cost * 1.5);
      part.note = '自研传感器';
    } else if (proj.kind === 'feature') {
      part.name = word + ' 独占功能';
      part.cost = Math.round(40 + q * 16);
      part.wow = Math.round(5 + q * 2.2);
      part.note = '自研特性';
    } else {
      var ba = topOf(D.BATTERIES, 'mah', y);
      part.name = word + ' 电池 ' + Math.round(ba.mah * (1 + 0.15 * q)) + 'mAh';
      part.mah = Math.round(ba.mah * (1 + 0.15 * q));
      part.cost = Math.round(ba.cost * 1.25);
    }

    if (!state.customParts[proj.kind]) state.customParts[proj.kind] = [];
    state.customParts[proj.kind].push(part);
    state.pendingResearch = { kind: proj.kind, id: part.id };
    S.pushNews(state, '🔬 研发成功：' + part.name + '，已可装到新机上。', 'good');
    // V3.17.12 研发成功按质量给 3~5 点技术点
    var tp = Math.round(2 + q);
    state.tech.pts += tp;
    state.tech.total += tp;
    S.pushNews(state, '🧬 技术点 +' + tp + '（共 ' + state.tech.pts + '），可在研发页「自研技术树」点亮永久加成。', 'good');
    // 专利池（V3.7.0）：突破性研发顺便攒专利
    var pn = 1 + Math.floor(q / 2.2);
    state.patents = (state.patents || 0) + pn;
    S.pushNews(state, '📜 围绕「' + part.name + '」申请到 ' + pn + ' 项专利，专利池现有 ' + state.patents + ' 件。', 'good');
    return { ok: true, part: part };
  };

  /* ---------------- 未来 30 天预测 ---------------- */
  S.forecast = function (state) {
    var h = state.history || [];
    if (h.length < 20) return null;
    var last = h.slice(-30);
    var prev = h.slice(-60, -30);
    function sum(a) { var t = 0; for (var i = 0; i < a.length; i++) t += a[i].sales; return t; }
    var cur = sum(last);
    var old = prev.length ? sum(prev) : cur;
    var trend = old > 0 ? clamp((cur - old) / old, -0.5, 0.5) : 0;
    var projUnits = Math.round(cur * (1 + trend * 0.8));
    var cashNow = h[h.length - 1].cash;
    var cashOld = h[Math.max(0, h.length - 30)].cash;
    var burn = (cashNow - cashOld) / 30;
    return {
      units: projUnits,
      trend: trend,
      cash: cashNow + burn * 30,
      burn: burn,
      daily: cur / Math.max(1, last.length)
    };
  };

  S.optimizeSpec = function (state, spec, price, brandId) {
    var mods = S.modifiers(state, brandId);
    var best = JSON.parse(JSON.stringify(spec));
    if (!best.lenses) best.lenses = [];
    if (!best.lightness) best.lightness = 'std';
    var cur0 = S.phoneStats(best, state.year, mods, state);
    // 同样的钱，换个更优的搭配；预算不超过当前物料成本
    var budget = cur0 ? cur0.bom : price * 0.58;

    function evalSpec(s) {
      var st = S.phoneStats(s, state.year, mods, state);
      if (!st) return null;
      return { score: st.rawSpec * 0.72 + st.designN * 26 + st.featN * 22, bom: st.bom };
    }
    var cur = evalSpec(best);
    if (!cur) return null;

    var cats = [
      { k: 'soc', list: D.SOCS },
      { k: 'scr', list: D.SCREENS },
      { k: 'cam', list: D.CAMERAS },
      { k: 'bat', list: D.BATTERIES },
      { k: 'ram', list: D.RAMS },
      { k: 'sto', list: D.STORAGES },
      { k: 'mat', list: D.MATERIALS }
    ];
    for (var round = 0; round < 3; round++) {
      var changed = false;
      cats.forEach(function (c) {
        var pool = S.available(c.list, state.year);
        if (c.k === 'scr') {
          var form = best.form || 'bar';
          if (form === 'tablet') pool = pool.filter(function (x) { return x.inch >= 7.5; });
          else if (form === 'fold') pool = pool.filter(function (x) { return x.inch >= 7.0; });
          else pool = pool.filter(function (x) { return x.inch < 7.5; });
        }
        var bestId = best[c.k], bestScore = cur.score;
        pool.forEach(function (item) {
          var trial = Object.assign({}, best);
          trial[c.k] = item.id;
          var r = evalSpec(trial);
          if (!r || r.bom > budget) return;
          if (r.score > bestScore + 0.01) { bestScore = r.score; bestId = item.id; }
        });
        if (bestId !== best[c.k]) { best[c.k] = bestId; cur = evalSpec(best); changed = true; }
      });
      if (!changed) break;
    }
    return best;
  };

  /* ---------------- 推进 ---------------- */
  S.advance = function (state, days) {
    var done = 0;
    for (var i = 0; i < days; i++) {
      S.tick(state);
      done++;
      if (state.pendingEvent) return { days: done, stopped: 'event' };
      if (state.gameOver) return { days: done, stopped: 'gameover' };
      if (state.finished) return { days: done, stopped: 'finished' };
    }
    return { days: done, stopped: null };
  };

  /* ---------------- 预测 / 顾问 ---------------- */
  S.estimate = function (state, spec, price, buzz, brandId) {
    var st = S.phoneStats(spec, state.year, S.modifiers(state, brandId), state);
    if (!st) return null;
    var eraMax = S.eraMaxRaw(state.year);
    var sbE = S.subBrand(state, brandId);
    var overseas = !!(sbE && sbE.overseas);
    var probe = {
      kind: 'player', ref: { price: price, rating: 78, buzz: 0.6, age: 0, stock: 1e9, lastSales: 0 },
      price: price, specN: st.specN, designN: st.designN, featN: st.featN,
      brandN: S.brandValue(state, brandId) / 100, rating: 78,
      hypeBonus: 1.15 * (buzz === undefined ? 0.5 : buzz),
      band: S.bandOf(price, state.year).id, formDemand: st.formDemand,
      sellBias: S.sellBias(state, spec, st)
    };
    var bands = S.bands(state.year);
    var temp = 2.6;
    var total = 0;
    var cands = [probe];
    state.competitors.forEach(function (c) {
      if (!c.active) return;
      c.phones.forEach(function (cp) {
        cands.push({
          kind: 'comp', ref: cp, price: cp.price,
          specN: clamp(cp.rawScore / eraMax, 0, 1.2), designN: 0.55, featN: 0.55,
          brandN: c.aware, rating: cp.rating, hypeBonus: 0, band: S.bandOf(cp.price, state.year).id, bias: 0
        });
      });
    });
    state.regions.forEach(function (reg) {
      if (!reg.entered) return;
      if (overseas && reg.id === 'cn') return;
      var rdef = D.REGIONS.filter(function (r) { return r.id === reg.id; })[0];
      var daily = S.marketUnits(rdef, state.year) / 365 * S.seasonFactor(rdef, state.month) * state.difficulty.demand;
      bands.forEach(function (band) {
        var list = cands.filter(function (c) { return c.band === band.id; });
        var idx = list.indexOf(probe);
        if (idx < 0) return;
        var sum = 0, us = [];
        list.forEach(function (c) {
          var u = S.utility(c, state, rdef) / temp;
          if (c.sellBias && c.sellBias !== 1) u += Math.log(c.sellBias);   // 卖点倾向（V3.5.0）
          us.push(u); sum += Math.exp(u);
        });
        if (sum <= 0) return;
        total += daily * band.share * Math.exp(us[idx]) / sum;
      });
    });
    return { unitsPerDay: total, specN: st.specN, band: S.bandOf(price, state.year), st: st };
  };

  S.shareOf = function (state) {
    var cn = state.regions[0];
    return cn.share || 0;
  };

  /* ======================================================================
   * V3.17.12 功能 2：IPO 上市与市值
   * ====================================================================== */
  function ipoExchange(exId) {
    var list = (D.IPOS || []);
    for (var i = 0; i < list.length; i++) if (list[i].id === exId) return list[i];
    return null;
  }

  S.ipoCheck = function (state, exId) {
    var ex = ipoExchange(exId);
    if (!ex) return { ok: false, msg: '没有这个交易所', ex: null };
    if (state.ipo) return { ok: false, msg: '已上市', ex: ex };
    if ((state.year || D.START_YEAR) < ex.minYear) {
      return { ok: false, msg: '需到 ' + ex.minYear + ' 年', ex: ex };
    }
    var rev = S.annualRevenue(state);
    if (rev < ex.revMin) {
      return { ok: false, msg: '年营收需达到 ' + fmtMoney(ex.revMin), ex: ex, revenue: rev };
    }
    if ((state.brand || 0) < ex.brandMin) {
      return { ok: false, msg: '品牌值需达到 ' + ex.brandMin, ex: ex, brand: state.brand || 0 };
    }
    return { ok: true, msg: '满足上市条件', ex: ex };
  };

  S.ipoEstimate = function (state, exId) {
    var ex = ipoExchange(exId);
    if (!ex) ex = (D.IPOS || [])[0];
    if (!ex) return null;
    var cfg = D.IPO_CFG || {};
    var techIpo = 1 + (S.techBonus ? S.techBonus(state, 'ipo') : 0);
    var rev = S.annualRevenue(state);
    var fair = Math.max(
      S.valuation(state),
      rev * ex.pe * (0.65 + (state.brand || 0) / 160)
    ) * techIpo;
    var raise = fair * (cfg.floatPct != null ? cfg.floatPct : 0.25);
    var fee = raise * ex.feeRate;
    var net = raise - fee;
    var post = fair + raise;
    var shares = (cfg.shareBase != null ? cfg.shareBase : 1e9) / 0.8;
    var offerPrice = Math.round(post / shares * 100) / 100;
    var marketCap = Math.round(post);
    return {
      fair: fair, raise: raise, fee: fee, net: net, shares: shares,
      offerPrice: offerPrice, marketCap: marketCap, pe: ex.pe
    };
  };

  S.doIPO = function (state, exId) {
    var chk = S.ipoCheck(state, exId);
    if (!chk.ok) return { ok: false, msg: chk.msg, ipo: null };
    var ex = chk.ex;
    var est = S.ipoEstimate(state, exId);
    state.cash = (state.cash || 0) + est.net;
    state.stats.ipoRaise = (state.stats.ipoRaise || 0) + est.net;
    state.brand = clamp((state.brand || 0) + 2, 1, 100);
    var lastQp = null;
    if (state.monthAcc && state.monthAcc.day > 0) {
      lastQp = state.monthAcc.profit / state.monthAcc.day * 90;
    }
    var cfg = D.IPO_CFG || {};
    var ipo = {
      exchange: ex.id,
      exchangeName: ex.name,
      code: 'XY' + (1000 + ((state.seed || 0) % 9000)),
      day: state.day,
      shares: est.shares,
      offerPrice: est.offerPrice,
      price: est.offerPrice,
      marketCap: est.marketCap,
      raise: est.raise,
      fee: est.fee,
      net: est.net,
      sentiment: 1.0,
      history: [{ d: state.day, p: est.offerPrice, mc: est.marketCap }],
      lastReportDay: state.day,
      lastQuarterProfit: lastQp,
      quarterProfit: 0,
      seasonedDay: -999,
      lockUntil: state.day + (cfg.lockDays != null ? cfg.lockDays : 180)
    };
    state.ipo = ipo;
    S.pushNews(state, '🔔 公司在「' + ex.name + '」挂牌上市，发行价 ' + est.offerPrice +
      ' 元/股，募资净额 ' + fmtMoney(est.net) + '，总市值 ' + fmtMoney(est.marketCap) + '。', 'good');
    S.addMark(state, 'ipo', '上市');
    return { ok: true, msg: '上市成功', ipo: ipo };
  };

  S.ipoTick = function (state, netProfit) {
    var p = state.ipo;
    if (!p) return;
    var np = netProfit || 0;
    p.quarterProfit = (p.quarterProfit || 0) + np;
    var ex = ipoExchange(p.exchange);
    var vol = ex ? ex.vol : 0.012;
    var revDaily = Math.max(1, S.annualRevenue(state) / 365);
    var fund;
    if (np > 0) {
      fund = Math.min(0.004, np / revDaily * 0.002);
    } else {
      fund = -Math.min(0.006, Math.abs(np) / revDaily * 0.002 - 0.0005);
    }
    var noise = (hashNoise(state, 11) * 2 - 1) * vol;
    var ret = fund + noise + ((p.sentiment || 1) - 1) * 0.01;
    p.price = Math.max(0.5, Math.round((p.price || 1) * (1 + ret) * 100) / 100);
    p.marketCap = Math.round(p.price * p.shares);
    p.sentiment = clamp((p.sentiment || 1) * 0.97 + 0.03 + (np > 0 ? 0.002 : -0.004), 0.6, 1.6);
    if (!p.history) p.history = [];
    p.history.push({ d: state.day, p: p.price, mc: p.marketCap });
    if (p.history.length > 720) p.history.shift();

    var lastReport = p.lastReportDay == null ? -999 : p.lastReportDay;
    if (state.day - lastReport >= 90) {
      var q = p.quarterProfit || 0;
      var g;
      if ((p.lastQuarterProfit || 0) > 0) {
        g = (q - p.lastQuarterProfit) / p.lastQuarterProfit;
      } else {
        g = q > 0 ? 0.2 : -0.2;
      }
      var jump = clamp(g * 0.12, -0.12, 0.12);
      p.price = Math.max(0.5, Math.round(p.price * (1 + jump) * 100) / 100);
      p.marketCap = Math.round(p.price * p.shares);
      var sign = g >= 0 ? '+' : '';
      S.pushNews(state,
        (g >= 0 ? '📈' : '📉') + '季报：净利 ' + fmtMoney(q) +
        '，环比 ' + sign + (g * 100).toFixed(1) + '%，股价 ' + p.price +
        ' 元，总市值 ' + fmtMoney(p.marketCap) + '。',
        g >= 0 ? 'good' : 'bad');
      p.lastQuarterProfit = q;
      p.quarterProfit = 0;
      p.lastReportDay = state.day;
      p.sentiment = clamp((p.sentiment || 1) + clamp(g * 0.3, -0.15, 0.15), 0.6, 1.6);
    }
  };

  S.ipoSeasoned = function (state) {
    var p = state.ipo;
    if (!p) return { ok: false, msg: '尚未上市' };
    var cfg = D.IPO_CFG || {};
    var cd = cfg.seasonedCd != null ? cfg.seasonedCd : 180;
    var lastSeason = p.seasonedDay == null ? -999 : p.seasonedDay;
    if (state.day - lastSeason < cd) {
      return { ok: false, msg: '定向增发冷却中，还需 ' + (cd - (state.day - lastSeason)) + ' 天' };
    }
    var ex = ipoExchange(p.exchange) || { feeRate: 0.07 };
    var gross = p.marketCap * (cfg.seasonedPct != null ? cfg.seasonedPct : 0.10);
    var fee = gross * ex.feeRate;
    var net = gross - fee;
    state.cash = (state.cash || 0) + net;
    p.shares *= 1.10;
    p.price = Math.max(0.5, Math.round(p.price * 0.98 * 100) / 100);
    p.marketCap = Math.round(p.price * p.shares);
    p.seasonedDay = state.day;
    state.stats.ipoRaise = (state.stats.ipoRaise || 0) + net;
    S.pushNews(state, '💼 定向增发完成：募资净额 ' + fmtMoney(net) +
      '，总股本增至 ' + (p.shares / 1e8).toFixed(2) + ' 亿股。', 'good');
    return { ok: true, msg: '定向增发完成', net: net };
  };

  S.ipoMarketCap = function (state) {
    return state.ipo ? (state.ipo.marketCap || 0) : 0;
  };

  /* ======================================================================
   * V3.17.12 功能 3：生态服务收入
   * ====================================================================== */
  S.ecoEnsure = function (state) {
    if (!state) return { devices: 0, level: 0, dayRevenue: 0, monthRevenue: 0, totalRevenue: 0 };
    if (!state.eco || typeof state.eco !== 'object') {
      state.eco = {
        devices: Math.round(((state.stats && state.stats.units) || 0) * 0.35),
        level: 0, dayRevenue: 0, monthRevenue: 0, totalRevenue: 0
      };
    }
    var e = state.eco;
    if (e.devices == null) e.devices = 0;
    if (e.level == null) e.level = 0;
    if (e.dayRevenue == null) e.dayRevenue = 0;
    if (e.monthRevenue == null) e.monthRevenue = 0;
    if (e.totalRevenue == null) e.totalRevenue = 0;
    return e;
  };

  S.ecoArpu = function (state) {
    var e = S.ecoEnsure(state);
    var cfg = D.ECO || {};
    var base = cfg.baseArpu != null ? cfg.baseArpu : 0.12;
    var yearK = 1 + Math.max(0, (state.year || D.START_YEAR) - 2010) * 0.06;
    var brandK = 0.7 + (state.brand || 0) / 150;
    var techK = 1 + (S.techBonus ? S.techBonus(state, 'eco') : 0);
    return base * (1 + 0.35 * (e.level || 0)) * yearK * brandK * techK
      * (1 + S.communityStats(state).ecoBonus + S.osStats(state).ecoBonus);
  };

  S.ecoLines = function (state) {
    var e = S.ecoEnsure(state);
    var all = (D.ECO && D.ECO.lines) || [];
    var picked = all.filter(function (l) { return (l.lv || 0) <= (e.level || 0); });
    var sum = 0;
    picked.forEach(function (l) { sum += (l.share || 0); });
    return picked.map(function (l) {
      var share = sum > 0 ? (l.share || 0) / sum : 0;
      return {
        id: l.id, name: l.name, share: share,
        revenue: (e.dayRevenue || 0) * share
      };
    });
  };

  S.ecoTick = function (state, soldToday) {
    var e = S.ecoEnsure(state);
    var churn = (D.ECO && D.ECO.churn != null) ? D.ECO.churn : 0.00045;
    churn *= 1 - S.osStats(state).retention;
    e.devices = Math.max(0, (e.devices || 0) * (1 - churn) + (soldToday || 0));
    e.dayRevenue = e.devices * S.ecoArpu(state);
    e.monthRevenue = (e.monthRevenue || 0) + e.dayRevenue;
    e.totalRevenue = (e.totalRevenue || 0) + e.dayRevenue;
    return e.dayRevenue;
  };

  S.ecoUpgradeInfo = function (state) {
    var e = S.ecoEnsure(state);
    var levels = (D.ECO && D.ECO.levels) || [];
    var lv = e.level || 0;
    if (lv >= 5 || !levels[lv + 1]) {
      return { ok: false, msg: '生态服务已满级', lv: lv, next: null };
    }
    var next = levels[lv + 1];
    if ((e.devices || 0) < next.devMin) {
      return { ok: false, msg: '活跃设备需达到 ' + next.devMin + ' 台', lv: lv, next: next };
    }
    if ((state.cash || 0) < next.cost) {
      return { ok: false, msg: '现金不足，需要 ' + fmtMoney(next.cost), lv: lv, next: next };
    }
    return { ok: true, msg: '可以升级', lv: lv, next: next };
  };

  S.ecoUpgrade = function (state) {
    var info = S.ecoUpgradeInfo(state);
    if (!info.ok) return { ok: false, msg: info.msg };
    var next = info.next;
    state.cash = (state.cash || 0) - next.cost;
    state.eco.level = next.lv;
    S.pushNews(state, '🌐 生态服务升级到 Lv.' + next.lv + '「' + next.name + '」：' + next.desc, 'good');
    return { ok: true, msg: '生态服务已升级到 Lv.' + next.lv };
  };

  /* ======================================================================
   * V3.17.12 功能 5：子品牌独立化
   * ====================================================================== */
  S.ensureSubBrands = function (state) {
    if (!state) return [];
    if (!Array.isArray(state.subBrands)) state.subBrands = [];
    state.subBrands.forEach(function (sb) {
      if (sb.indep == null) sb.indep = 0;
      if (sb.spunOff == null) sb.spunOff = false;
      if (sb.revCum == null) sb.revCum = 0;
      if (sb.unitsCum == null) sb.unitsCum = 0;
    });
    return state.subBrands;
  };

  S.canUpgradeIndep = function (state, sbId) {
    S.ensureSubBrands(state);
    var sb = null;
    (state.subBrands || []).forEach(function (x) { if (x.id === sbId) sb = x; });
    if (!sb) return { ok: false, msg: '没有这个子品牌', sb: null, def: null };
    var indep = sb.indep || 0;
    if (indep >= 4) return { ok: false, msg: '独立化已满级', sb: sb, def: null };
    var def = (D.SUB_INDEP || [])[indep];
    if (!def) return { ok: false, msg: '独立化已满级', sb: sb, def: null };
    if ((sb.rdLevel || 0) < def.lv) {
      return { ok: false, msg: '需要子品牌研发等级 Lv.' + def.lv, sb: sb, def: def };
    }
    if ((sb.brand || 0) < def.brandMin) {
      return { ok: false, msg: '子品牌品牌值需达到 ' + def.brandMin, sb: sb, def: def };
    }
    if ((state.cash || 0) < def.cost) {
      return { ok: false, msg: '现金不足，需要 ' + fmtMoney(def.cost), sb: sb, def: def };
    }
    return { ok: true, msg: '可以推进独立化', sb: sb, def: def };
  };

  S.upgradeIndep = function (state, sbId) {
    var chk = S.canUpgradeIndep(state, sbId);
    if (!chk.ok) return { ok: false, msg: chk.msg };
    var sb = chk.sb, def = chk.def;
    state.cash = (state.cash || 0) - def.cost;
    sb.indep = def.lv;
    S.pushNews(state, '🚀 子品牌「' + sb.name + '」完成独立化 Lv.' + def.lv +
      '「' + def.name + '」：' + def.desc, 'good');
    return { ok: true, msg: '独立化 Lv.' + def.lv + ' 已完成', sb: sb };
  };

  S.subBrandFinance = function (state, sbId) {
    S.ensureSubBrands(state);
    var sb = null;
    (state.subBrands || []).forEach(function (x) { if (x.id === sbId) sb = x; });
    if (!sb) return { revAnnual: 0, valuation: 0 };
    var years = Math.max(0.25, (state.day || 0) / 365);
    var revAnnual = (sb.revCum || 0) / years;
    var valuation = Math.max(3e7, Math.round(revAnnual * 1.8 + (sb.brand || 0) * 1.5e6));
    return { revAnnual: revAnnual, valuation: valuation };
  };

  S.canSpinOff = function (state, sbId) {
    S.ensureSubBrands(state);
    var sb = null;
    (state.subBrands || []).forEach(function (x) { if (x.id === sbId) sb = x; });
    if (!sb) return { ok: false, msg: '没有这个子品牌', val: 0, sb: null };
    if ((sb.indep || 0) < 4) return { ok: false, msg: '需要独立化 Lv.4', val: 0, sb: sb };
    if (sb.spunOff) return { ok: false, msg: '已经分拆独立融资过了', val: 0, sb: sb };
    var fin = S.subBrandFinance(state, sbId);
    return { ok: true, msg: '可以分拆', val: fin.valuation, sb: sb, finance: fin };
  };

  S.spinOffSubBrand = function (state, sbId) {
    var chk = S.canSpinOff(state, sbId);
    if (!chk.ok) return { ok: false, val: 0, msg: chk.msg };
    var sb = chk.sb, val = chk.val;
    state.cash = (state.cash || 0) + val;
    sb.spunOff = true;
    sb.spunOffDay = state.day;
    sb.spunOffCash = val;
    sb.growth = (sb.growth || 1) + 0.1;
    state.stats.spinCash = (state.stats.spinCash || 0) + val;
    S.pushNews(state, '🎉 子品牌「' + sb.name + '」分拆独立融资，按估值 ' +
      fmtMoney(val) + ' 回笼现金，仍纳入合并报表。', 'good');
    return { ok: true, val: val, msg: '分拆独立融资完成' };
  };

  /* ======================================================================
   * V3.17.12 功能 6：时代剧本 / 挑战开局
   * ====================================================================== */
  S.goalBase = function (state) {
    return {
      units: (state.stats && state.stats.units) || 0,
      launched: (state.stats && state.stats.launched) || 0,
      breakthrough: S.breakthroughCount(state)
    };
  };

  S.startGoalCur = function (state, modeObj) {
    if (!modeObj || !modeObj.goal) return 0;
    var g = modeObj.goal;
    var base = modeObj.base || { units: 0, launched: 0, breakthrough: 0 };
    switch (g.type) {
      case 'brand':
        return state.brand || 0;
      case 'units':
        return ((state.stats && state.stats.units) || 0) - (base.units || 0);
      case 'launch':
        return ((state.stats && state.stats.launched) || 0) - (base.launched || 0);
      case 'valuation':
        return S.valuation(state);
      case 'share':
        return (state.regions && state.regions[0] && state.regions[0].share) || 0;
      case 'breakthrough':
        return S.breakthroughCount(state) - (base.breakthrough || 0);
      case 'debtfree':
        return (state.debt || 0) <= 0 ? 1 : 0;
    }
    return 0;
  };

  S.startGoalReached = function (state, modeObj) {
    if (!modeObj || !modeObj.goal) return false;
    if (modeObj.goal.type === 'debtfree') return (state.debt || 0) <= 0;
    return S.startGoalCur(state, modeObj) >= (modeObj.goal.target || 0);
  };

  S.applyStartMode = function (state, scenarioId, challengeId) {
    if (!state) return;
    var scDef = null, chDef = null;
    (D.SCENARIOS || []).forEach(function (d) { if (d.id === scenarioId) scDef = d; });
    (D.CHALLENGES || []).forEach(function (d) { if (d.id === challengeId) chDef = d; });

    if (scDef) {
      state.scenarioId = scDef.id;
      var scMult = scDef.cashMult != null ? scDef.cashMult : 1;
      state.cash = (state.cash || 0) * scMult;
      if (state.startCapital != null) state.startCapital *= scMult;
      if (state.stats && state.stats.peakCash != null) state.stats.peakCash *= scMult;
      state.brand = clamp((state.brand || 0) + (scDef.brandAdd || 0), 1, 100);
      state.scenario = {
        id: scDef.id, name: scDef.name, year: scDef.year, desc: scDef.desc,
        goal: scDef.goal, startDay: state.day,
        deadlineDay: state.day + (scDef.goal.years || 0) * 365,
        base: S.goalBase(state), done: false, failed: false
      };
      S.pushNews(state, '🎬 时代剧本「' + scDef.name + '」开启：' + scDef.desc +
        '（目标：' + scDef.goal.desc + '）', 'info');
    } else {
      state.scenarioId = null;
      state.scenario = null;
    }

    if (chDef) {
      state.challengeId = chDef.id;
      var chMult = chDef.cashMult != null ? chDef.cashMult : 1;
      state.cash = (state.cash || 0) * chMult;
      if (state.startCapital != null) state.startCapital *= chMult;
      if (state.stats && state.stats.peakCash != null) state.stats.peakCash *= chMult;
      state.brand = clamp((state.brand || 0) + (chDef.brandAdd || 0), 1, 100);
      if (chDef.debtAdd) {
        state.cash = (state.cash || 0) + chDef.debtAdd;
        state.debt = (state.debt || 0) + chDef.debtAdd;
      }
      if (chDef.forceRivals) {
        state.aiRivals = true;
        state.rivalCounterplay = true;
      }
      if (chDef.rivalAggr) state.rivalAggr = chDef.rivalAggr;
      if (chDef.growthMult != null) state.growthMult = chDef.growthMult;
      if (chDef.rdCostMult != null) state.rdCostMult = chDef.rdCostMult;
      if (chDef.successAdd != null) state.successAdd = chDef.successAdd;
      state.challenge = {
        id: chDef.id, name: chDef.name, desc: chDef.desc, goal: chDef.goal,
        startDay: state.day,
        deadlineDay: state.day + (chDef.goal.years || 0) * 365,
        base: S.goalBase(state), done: false, failed: false
      };
      S.pushNews(state, '⚔️ 挑战开局「' + chDef.name + '」：' + chDef.desc +
        '（目标：' + chDef.goal.desc + '）', 'info');
    } else {
      state.challengeId = null;
      state.challenge = null;
    }
  };

  S.checkStartMode = function (state) {
    if (!state) return;
    ['scenario', 'challenge'].forEach(function (k) {
      var m = state[k];
      if (!m || m.done || m.failed) return;
      var goal = m.goal || {};
      if (S.startGoalReached(state, m)) {
        m.done = true;
        var rewardCash = goal.rewardCash || 0;
        var rewardBrand = goal.rewardBrand || 0;
        if (rewardCash) state.cash = (state.cash || 0) + rewardCash;
        if (rewardBrand) state.brand = clamp((state.brand || 0) + rewardBrand, 1, 100);
        var kindName = k === 'scenario' ? '时代剧本' : '挑战开局';
        S.pushNews(state, '🏆 ' + kindName + '「' + m.name + '」达成：' + goal.desc +
          '，奖励 ' + fmtMoney(rewardCash) + ' / 品牌 +' + rewardBrand, 'good');
        S.addMark(state, 'goal', m.name + '达成');
      } else if (state.day > (m.deadlineDay || 0)) {
        m.failed = true;
        S.pushNews(state, '⏳ 「' + m.name + '」目标超时未达成（' + goal.desc + '）。', 'info');
      }
    });
  };

  S.startModeInfo = function (state) {
    var out = [];
    if (!state) return out;
    ['scenario', 'challenge'].forEach(function (k) {
      var m = state[k];
      if (!m) return;
      var goal = m.goal || {};
      var type = goal.type || '';
      var fmt = 'int';
      if (type === 'units') fmt = 'num';
      else if (type === 'valuation' || type === 'cash') fmt = 'cash';
      else if (type === 'share') fmt = 'pct';
      var finished = !!m.done || !!m.failed;
      out.push({
        kind: k,
        id: m.id,
        name: m.name,
        desc: m.desc || '',
        goalDesc: goal.desc || '',
        fmt: fmt,
        cur: S.startGoalCur(state, m),
        target: goal.target || 0,
        daysLeft: finished ? 0 : Math.max(0, (m.deadlineDay || 0) - (state.day || 0)),
        done: !!m.done,
        failed: !!m.failed,
        rewardCash: goal.rewardCash || 0,
        rewardBrand: goal.rewardBrand || 0
      });
    });
    return out;
  };

  /* ======================================================================
   * V3.17.12 功能 8：自研技术树
   * ====================================================================== */
  function techNodeById(id) {
    var list = D.TECH_TREE || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  S.techEnsure = function (state) {
    if (!state) return { pts: 0, total: 0, unlocked: [] };
    if (!state.tech || typeof state.tech !== 'object') {
      var n = S.breakthroughCount(state) * 4;
      state.tech = { pts: n, points: n, total: n, unlocked: [] };
    } else {
      if (!Array.isArray(state.tech.unlocked)) state.tech.unlocked = [];
      if (state.tech.pts == null) state.tech.pts = state.tech.points == null ? 0 : state.tech.points;
      if (state.tech.points == null) state.tech.points = state.tech.pts;
      if (state.tech.total == null) state.tech.total = state.tech.pts;
    }
    if (Object.defineProperty) {
      if (state.tech.points != null && state.tech.pts == null) state.tech.pts = state.tech.points;
      Object.defineProperty(state.tech, 'points', {
        configurable: true, enumerable: true,
        get: function () { return this.pts; },
        set: function (v) { this.pts = v; }
      });
    } else if (state.tech.points !== state.tech.pts) {
      state.tech.points = state.tech.pts;
    }
    return state.tech;
  };

  S.techBonus = function (state, key) {
    var t = S.techEnsure(state);
    var effects = {
      perf: 0, cam: 0, design: 0, bom: 0,
      rdCost: 0, rdSuccess: 0, eco: 0, ipo: 0
    };
    (D.TECH_TREE || []).forEach(function (node) {
      if (t.unlocked.indexOf(node.id) < 0 || !node.effect) return;
      Object.keys(node.effect).forEach(function (k) {
        if (effects[k] === undefined) effects[k] = 0;
        effects[k] += node.effect[k] || 0;
      });
    });
    if (key) return effects[key] || 0;
    return effects;
  };

  S.techNodeState = function (state, node) {
    var t = S.techEnsure(state);
    var unlocked = t.unlocked.indexOf(node.id) >= 0;
    var prereqOk = (node.req || []).every(function (id) { return t.unlocked.indexOf(id) >= 0; });
    var yearOk = (state.year || D.START_YEAR) >= (node.year || 0);
    var affordable = (t.pts || 0) >= (node.cost || 0);
    var reason = '';
    if (unlocked) {
      reason = '已点亮';
    } else if (!prereqOk) {
      var firstName = '';
      (node.req || []).forEach(function (id) {
        if (!firstName && t.unlocked.indexOf(id) < 0) {
          var pre = techNodeById(id);
          firstName = pre ? pre.name : id;
        }
      });
      reason = '需要前置「' + firstName + '」';
    } else if (!yearOk) {
      reason = '需到 ' + node.year + ' 年';
    } else if (!affordable) {
      reason = '技术点不足（需 ' + node.cost + '，有 ' + (t.pts || 0) + '）';
    }
    var can = !unlocked && prereqOk && yearOk && affordable;
    return {
      unlocked: unlocked, prereqOk: prereqOk, yearOk: yearOk,
      affordable: affordable, can: can, reason: reason
    };
  };

  S.techUnlock = function (state, nodeId) {
    var node = techNodeById(nodeId);
    if (!node) return { ok: false, msg: '没有这个技术节点', node: null };
    var st = S.techNodeState(state, node);
    if (!st.can) return { ok: false, msg: st.reason, node: node };
    var t = S.techEnsure(state);
    t.pts -= node.cost;
    t.unlocked.push(node.id);
    S.pushNews(state, '🧬 自研技术树点亮「' + node.name + '」：' + node.desc, 'good');
    return { ok: true, msg: '已点亮「' + node.name + '」', node: node };
  };

  S.techAvailable = function (state) {
    return (D.TECH_TREE || []).filter(function (n) {
      return S.techNodeState(state, n).can;
    });
  };

  /* ======================================================================
   * V3.17.12 功能 7：智能经营助手与减负批量操作
   * ====================================================================== */
  function liveProducts(state) {
    return (state.products || []).filter(function (p) {
      return p.active && !p.discontinued;
    });
  }

  // 与 ui.js 等价的净收入单价：售价 × 渠道结算比例
  function unitNetPrice(state, p) {
    return (p.price || 0) * S.channelRate(state);
  }

  function productInefficient(state, p) {
    return (unitNetPrice(state, p) < (p.unitCost || 0) && (p.age || 0) > 30)
      || ((p.age || 0) > 180 && (p.lastSales || 0) < 30);
  }

  function coverDays(p) {
    var denom = Math.max(1, p.lastWant || p.lastSales || 0);
    return Math.max(0, (p.stock || 0) / denom);
  }

  S.assistantPlan = function (state) {
    var plan = [];
    var active = liveProducts(state);

    // 1. 产能缺口（优先级 100）
    if ((state.capShort || 0) > 1) {
      var gap = Math.ceil(state.capShort * 1.08 / 100) * 100;
      var cost = gap * 1500;
      var cashOk = (state.cash - cost) >= Math.max(2e7, state.cash * 0.5);
      plan.push({
        id: 'capacity', tone: 'bad', title: '产能缺口',
        detail: '排产超出产能 ' + Math.round(state.capShort) + ' 台/天，扩产 ' + gap +
          ' 台/天需 ' + fmtMoney(cost) + (cashOk ? '' : '（现金不足）'),
        label: '扩产 ' + gap + ' 台/天'
      });
    }

    // 2. 库存压货（90）
    var worst = null, worstCover = 0;
    active.forEach(function (p) {
      var c = coverDays(p);
      if (c > worstCover) { worstCover = c; worst = p; }
    });
    if (worst && worstCover > 45) {
      plan.push({
        id: 'price-over', tone: 'warn', title: '库存压货',
        detail: '「' + worst.name + '」可售约 ' + Math.round(worstCover) + ' 天，建议降价去库存',
        label: '「' + worst.name + '」降价 6%'
      });
    }

    // 3. 库存策略（40）
    var stockNeed = 0;
    active.forEach(function (p) {
      var c = coverDays(p);
      if (c > 45 || c < 4) stockNeed++;
    });
    if (stockNeed > 0) {
      plan.push({
        id: 'stockdays', tone: 'warn', title: '库存策略',
        detail: '有 ' + stockNeed + ' 款机型库存可售天数过高或过低，建议统一优化库存策略天数',
        label: '优化库存策略天数'
      });
    }

    // 4. 现金充裕可提前还款（80）
    if ((state.debt || 0) > 0 && state.cash > state.debt * 1.3 + 2e7) {
      plan.push({
        id: 'repay', tone: 'good', title: '现金充裕',
        detail: '负债 ' + fmtMoney(state.debt) + '，年息约 ' +
          fmtMoney(state.debt * (state.debtRate || 0.11)) + '，可提前还清',
        label: '提前还清贷款'
      });
    }

    // 5. 生态升级（60）
    var ecoInfo = S.ecoUpgradeInfo(state);
    if (ecoInfo.ok) {
      var devN = S.ecoEnsure(state).devices;
      plan.push({
        id: 'eco', tone: 'good', title: '生态服务可升级',
        detail: '活跃设备 ' + S.fmtUnits(devN) + ' 台，升级到「' + ecoInfo.next.name +
          '」需 ' + fmtMoney(ecoInfo.next.cost),
        label: '升级生态服务'
      });
    }

    // 6. IPO（55）
    if (!state.ipo) {
      var ipoReady = false;
      (D.IPOS || []).forEach(function (ex) {
        if (S.ipoCheck(state, ex.id).ok) ipoReady = true;
      });
      if (ipoReady) {
        plan.push({
          id: 'ipo', tone: 'good', title: '可启动 IPO',
          detail: '已达到上市门槛，去品牌页选择交易所',
          label: '去品牌页 IPO', nav: 'brand'
        });
      }
    }

    // 7. 技术树（50）
    var techAvail = S.techAvailable(state);
    if (techAvail.length > 0) {
      plan.push({
        id: 'tech', tone: 'good', title: '技术树可点亮',
        detail: '有 ' + techAvail.length + ' 个节点可点亮',
        label: '去研发页点亮', nav: 'rd'
      });
    }

    // 8. 子品牌独立化（45）
    S.ensureSubBrands(state);
    var indepSb = null;
    (state.subBrands || []).forEach(function (sb) {
      if (!indepSb && S.canUpgradeIndep(state, sb.id).ok) indepSb = sb;
    });
    if (indepSb) {
      plan.push({
        id: 'indep', tone: '', title: '子品牌可独立化',
        detail: '「' + indepSb.name + '」可推进独立化 Lv.' + ((indepSb.indep || 0) + 1),
        label: '去品牌页', nav: 'brand'
      });
    }

    // 9. 研发闲置（30）
    if ((state.rd || []).length === 0 && (state.year || D.START_YEAR) >= 2014 && (state.cash || 0) > 2e8) {
      plan.push({
        id: 'rd', tone: '', title: '研发中心闲置',
        detail: '研发空着，对手可没闲着',
        label: '去研发', nav: 'rd'
      });
    }

    // 10. 低效机型（70）：至少保留一台在售，避免建议清空全部机型
    var badModels = active.filter(function (p) { return productInefficient(state, p); });
    if (badModels.length > 0 && active.length >= 2) {
      plan.push({
        id: 'prune', tone: 'warn', title: '低效机型',
        detail: badModels.length + ' 款机型长期亏损或销量低迷',
        label: '清理低效机型'
      });
    }

    var priority = {
      capacity: 100, 'price-over': 90, repay: 80, prune: 70,
      eco: 60, ipo: 55, tech: 50, indep: 45, stockdays: 40, rd: 30
    };
    plan.sort(function (a, b) {
      return (priority[b.id] || 0) - (priority[a.id] || 0);
    });
    return plan.slice(0, 4);
  };

  S.batchStockDays = function (state) {
    var changed = 0;
    liveProducts(state).forEach(function (p) {
      var cover = coverDays(p);
      if (cover > 45) {
        p.stockDays = 10;
        changed++;
      } else if (cover < 4 || (p.stockoutDays || 0) > 2) {
        p.stockDays = 26;
        changed++;
      }
    });
    if (!changed) return { ok: false, changed: 0, msg: '没有需要调整的机型' };
    return { ok: true, changed: changed, msg: '已调整 ' + changed + ' 款机型的库存策略天数' };
  };

  S.batchPrune = function (state) {
    var active = liveProducts(state);
    var bad = active.filter(function (p) { return productInefficient(state, p); });
    if (!bad.length) {
      return { ok: false, count: 0, names: [], msg: '没有可清理的低效机型' };
    }
    var toPrune = bad;
    // 全部低效时保留 lastSales 最高的一台
    if (bad.length === active.length && active.length > 1) {
      var keep = bad.slice().sort(function (a, b) {
        return (b.lastSales || 0) - (a.lastSales || 0);
      })[0];
      toPrune = bad.filter(function (p) { return p !== keep; });
    }
    var names = [];
    toPrune.forEach(function (p) {
      names.push(p.name);
      S.discontinue(state, p.id);
    });
    if (!names.length) {
      return { ok: false, count: 0, names: [], msg: '没有可清理的低效机型' };
    }
    return {
      ok: true, count: names.length, names: names,
      msg: '已清理 ' + names.length + ' 款低效机型：' + names.join('、')
    };
  };

  S.batchPrice = function (state, pct) {
    var count = 0;
    liveProducts(state).forEach(function (p) {
      var target = Math.max(199, Math.round((p.price || 0) * (1 + (pct || 0)) / 10) * 10 - 1);
      S.applyPrice(state, p, target);
      count++;
    });
    return { ok: true, count: count };
  };

  S.assistantApply = function (state, id) {
    if (!id) return { ok: false, msg: '未知建议' };
    switch (id) {
      case 'capacity': {
        if ((state.capShort || 0) <= 1) return { ok: false, msg: '没有产能缺口' };
        var gap = Math.ceil(state.capShort * 1.08 / 100) * 100;
        var cost = gap * 1500;
        if (state.cash < cost || state.cash - cost < Math.max(2e7, state.cash * 0.5)) {
          return { ok: false, msg: '现金不足' };
        }
        if (!S.buyCapacity(state, gap)) return { ok: false, msg: '现金不足' };
        return { ok: true, msg: '已扩产 ' + gap + ' 台/天' };
      }
      case 'price-over': {
        var worst = null, wc = 0;
        liveProducts(state).forEach(function (p) {
          var c = coverDays(p);
          if (c > wc) { wc = c; worst = p; }
        });
        if (!worst || wc <= 45) return { ok: false, msg: '没有库存过高的机型' };
        var target = Math.max(199, Math.round(worst.price * 0.94 / 10) * 10 - 1);
        S.applyPrice(state, worst, target);
        return { ok: true, msg: '「' + worst.name + '」已降价至 ¥' + worst.price };
      }
      case 'stockdays': {
        var bs = S.batchStockDays(state);
        if (!bs.ok) return { ok: false, msg: bs.msg };
        return { ok: true, msg: bs.msg };
      }
      case 'repay': {
        var r = S.repay(state, state.debt || 0);
        if (!r.ok) return { ok: false, msg: r.msg };
        return { ok: true, msg: '已提前还清 ' + fmtMoney(r.amount) };
      }
      case 'eco':
        return S.ecoUpgrade(state);
      case 'prune':
        return S.batchPrune(state);
      case 'ipo':
        return { ok: false, nav: 'brand', msg: '请在品牌页选择交易所上市' };
      case 'tech':
        return { ok: false, nav: 'rd', msg: '' };
      case 'indep':
        return { ok: false, nav: 'brand', msg: '' };
      case 'rd':
        return { ok: false, nav: 'rd', msg: '' };
      default:
        return { ok: false, msg: '未知建议' };
    }
  };

  S.assistantApplyAll = function (state) {
    var plan = S.assistantPlan(state);
    var count = 0;
    var msgs = [];
    plan.forEach(function (item) {
      if (!item || item.nav || !item.id) return;
      var r = S.assistantApply(state, item.id);
      if (r && r.ok) {
        count++;
        if (r.msg) msgs.push(r.msg);
      }
    });
    return { ok: true, count: count, msgs: msgs };
  };

  /* 自动应对对手动作：同价位有机型且未促销 → 跟价；否则现金充足投公关，不足忽略 */
  S.rivalAutoKind = function (state, act) {
    if (act && act.action === 'pricecut') {
      var info = S.rivalResponseInfo(state, act);
      if (info && info.mine && !info.mine.promo) return 'promo';
    }
    var prCost = (D.RIVAL_RESPONSE && D.RIVAL_RESPONSE.prCost) || 8e6;
    if ((state.cash || 0) > prCost * 2) return 'pr';
    return 'dismiss';
  };

  /* ======================================================================
   * V3.27.16：供应链、财务、系统承诺、社区、以旧换新、系列、友商沙盘、
   * 大促、团队、名人堂与传承。所有入口均懒初始化，旧存档字段缺失不抛错。
   * ====================================================================== */
  function r3(v) { return Math.round((Number(v) || 0) * 1000) / 1000; }
  function r1(v) { return Math.round((Number(v) || 0) * 10) / 10; }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : (d == null ? 0 : d); }
  function intClamp(v, lo, hi, d) { return clamp(Math.round(num(v, d == null ? lo : d)), lo, hi); }
  function partById(id) {
    var list = (D.SUPPLY && D.SUPPLY.parts) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function roleById(id) {
    var list = (D.TEAM && D.TEAM.roles) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function regionById(id) {
    var list = D.REGIONS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function clonePresets(list, brandId) {
    return (list || []).map(function (p) {
      var out = {};
      Object.keys(p).forEach(function (k) { out[k] = p[k]; });
      out.brandId = brandId || 'main';
      out.asset = 0;
      out.gens = 0;
      if (brandId && brandId !== 'main') out.id = brandId + '_' + p.id;
      return out;
    });
  }

  S.osNormalizeYears = function (v) {
    var n = Number(v);
    if (n === 2 || n === 3 || n === 5) return n;
    return 0;
  };
  S.osDef = function (years) {
    var list = D.OS_PROMISE || [];
    for (var i = 0; i < list.length; i++) if (list[i].years === years) return list[i];
    return list[0] || { years: 0, name: '不承诺', cost: 0, rating: 0, perYear: 0 };
  };
  S.osActiveRating = function (state, p) {
    if (!state || !p || (p.osYears || 0) <= 0 || p.osExpired || state.day > (p.osUntilDay || 0)) return 0;
    var y = p.osYears;
    return y === 2 ? 1.5 : y === 3 ? 2.2 : y === 5 ? 3.0 : 0;
  };

  S.ensureRound3 = function (state) {
    if (!state) return state;
    if (!state.flags || typeof state.flags !== 'object') state.flags = {};
    if (!state.stats || typeof state.stats !== 'object') state.stats = {};
    ['supplySaving', 'osMaint', 'osExpired', 'tradeinSubsidy', 'tradeinUnits', 'writeDown',
      'promoSpend', 'promoCost', 'acquired', 'rivalsDead', 'poached'].forEach(function (k) {
      if (!isFinite(Number(state.stats[k]))) state.stats[k] = 0;
    });
    if (!Array.isArray(state.ownedBrands)) state.ownedBrands = [];
    if (!Array.isArray(state.acquisitions)) state.acquisitions = [];
    if (state.hallSaved === undefined || state.hallSaved === null) state.hallSaved = false;
    if (!state.legacy || typeof state.legacy !== 'object') {
      state.legacy = { techCarry: false, legacyId: null, templateId: null, applied: [] };
    }
    S.supplyEnsure(state);
    S.finEnsure(state);
    S.communityEnsure(state);
    S.tradeinEnsure(state);
    S.seriesEnsure(state);
    S.rivalsEnsure(state);
    S.promoEnsure(state);
    S.teamEnsure(state);
    S.expandEnsure(state);
    (state.products || []).forEach(function (p) {
      if (!p) return;
      p.osYears = S.osNormalizeYears(p.osYears);
      if (!isFinite(Number(p.osUntilDay))) p.osUntilDay = 0;
      p.osExpired = !!p.osExpired;
      if (!isFinite(Number(p.seriesRating))) p.seriesRating = 0;
    });
    return state;
  };

  /* ---------------- 1. 供应链 ---------------- */
  S.supplyEnsure = function (state) {
    if (!state) return null;
    if (!state.supply || typeof state.supply !== 'object') state.supply = {};
    var s = state.supply;
    var stock = s.stock || {}, cost = s.stockCost || {}, contracts = s.contracts || {}, dual = s.dual || {};
    (D.SUPPLY.parts || []).forEach(function (p) {
      if (!isFinite(Number(stock[p.id]))) stock[p.id] = 0;
      if (!isFinite(Number(cost[p.id]))) cost[p.id] = 0;
      if (!contracts[p.id] || typeof contracts[p.id] !== 'object') contracts[p.id] = null;
      if (typeof dual[p.id] !== 'boolean') dual[p.id] = false;
    });
    s.stock = stock; s.stockCost = cost; s.contracts = contracts; s.dual = dual;
    s.easeBonus = isFinite(Number(s.easeBonus)) ? num(s.easeBonus) : 0;
    s.costBonus = isFinite(Number(s.costBonus)) ? num(s.costBonus) : 0;
    return s;
  };
  function supplyRaw(state, part, day) {
    return 1 + part.amp * Math.sin(2 * Math.PI * (day / part.period + part.phase));
  }
  S.supplyCycle = function (state, partId) {
    var part = partById(partId);
    if (!part) return null;
    var day = num(state && state.day, 0);
    var raw = supplyRaw(state, part, day);
    var phase = raw <= 1 - part.amp * 0.35 ? 'low' : raw >= 1 + part.amp * 0.35 ? 'high' : 'mid';
    var trend = Math.cos(2 * Math.PI * (day / part.period + part.phase)) > 0 ? 'up' : 'down';
    return { id: part.id, mult: r3(raw), pct: Math.round((raw - 1) * 100), phase: phase, trend: trend };
  };
  S.supplyForecast = function (state, partId, days) {
    var part = partById(partId);
    if (!part || !isFinite(Number(days)) || Number(days) < 0) return null;
    var d = num(state && state.day, 0) + Math.floor(Number(days));
    var raw = supplyRaw(state, part, d);
    var phase = raw <= 1 - part.amp * 0.35 ? 'low' : raw >= 1 + part.amp * 0.35 ? 'high' : 'mid';
    var trend = Math.cos(2 * Math.PI * (d / part.period + part.phase)) > 0 ? 'up' : 'down';
    return { id: part.id, mult: r3(raw), pct: Math.round((raw - 1) * 100), phase: phase, trend: trend };
  };
  S.supplyEffMult = function (state, partId) {
    S.supplyEnsure(state);
    var part = partById(partId);
    if (!part) return 1;
    var s = state.supply;
    var cyc = S.supplyCycle(state, partId);
    var m = cyc ? cyc.mult : 1;
    var ampK = (1 - num(s.easeBonus, 0)) * (s.dual[partId] ? (1 - D.SUPPLY.dualEase) : 1);
    m = 1 + (m - 1) * ampK;
    var c = s.contracts[partId];
    if (c && num(c.daysLeft, 0) > 0 && isFinite(Number(c.lockMult))) m = c.lockMult;
    return r3(m);
  };
  S.signSupplyContract = function (state, partId) {
    S.supplyEnsure(state);
    var part = partById(partId);
    if (!part) return { ok: false, msg: '配件不存在' };
    if (state.supply.contracts[partId] && state.supply.contracts[partId].daysLeft > 0) {
      return { ok: false, msg: '已有生效中的锁价长约' };
    }
    var lockMult = r3(S.supplyEffMult(state, partId) * (1 + D.SUPPLY.contractPremium));
    var contract = { lockMult: lockMult, daysLeft: D.SUPPLY.contractDays, signDay: state.day };
    state.supply.contracts[partId] = contract;
    S.pushNews(state, '📦 与「' + part.name + '」签下 180 天锁价长约，锁定价 ×' + lockMult.toFixed(2), 'info');
    return { ok: true, msg: '已锁定 180 天价格', contract: contract };
  };
  S.enableDualSupply = function (state, partId) {
    S.supplyEnsure(state);
    var part = partById(partId);
    if (!part) return { ok: false, msg: '配件不存在' };
    if (state.supply.dual[partId]) return { ok: false, msg: '已认证双供应商' };
    var cost = part.dualCost;
    if (num(state.cash, 0) < cost) return { ok: false, msg: '现金不足，认证双供应商需 ' + fmtMoney(cost) };
    state.cash -= cost;
    state.supply.dual[partId] = true;
    S.pushNews(state, '🏭 「' + part.name + '」双供应商认证完成，周期波动降低 40%。', 'good');
    return { ok: true, msg: '已认证双供应商，价格波动 -40%', cost: cost };
  };
  S.buySupplyStock = function (state, partId, units) {
    S.supplyEnsure(state);
    var part = partById(partId);
    if (!part) return { ok: false, msg: '配件不存在' };
    var lot = D.SUPPLY.stockLot;
    units = Math.floor(num(units, 0) / lot) * lot;
    if (units < lot) return { ok: false, msg: '备料最少 ' + lot + ' 台份' };
    var oldQty = state.supply.stock[partId];
    if (oldQty + units > D.SUPPLY.stockMax) return { ok: false, msg: '备料上限 ' + D.SUPPLY.stockMax + ' 台份' };
    var mult = S.supplyEffMult(state, partId);
    var cost = Math.round(units * part.unit * mult);
    if (num(state.cash, 0) < cost) return { ok: false, msg: '现金不足，备料需 ' + fmtMoney(cost) };
    var oldAvg = state.supply.stockCost[partId];
    state.cash -= cost;
    state.supply.stockCost[partId] = (oldQty * oldAvg + units * mult) / (oldQty + units);
    state.supply.stock[partId] = oldQty + units;
    S.pushNews(state, '📦 备料 ' + units.toLocaleString() + ' 台份，花费 ' + fmtMoney(cost) + '。', 'info');
    return { ok: true, msg: '备料 ' + units.toLocaleString() + ' 台份，花 ' + fmtMoney(cost), cost: cost };
  };
  function supplyIndexAt(state, days) {
    S.supplyEnsure(state);
    var mult = 1;
    D.SUPPLY.parts.forEach(function (p) {
      var m = days == null ? S.supplyEffMult(state, p.id) : S.supplyForecast(state, p.id, days).mult;
      mult += p.weight * (m - 1);
    });
    return r3(mult);
  }
  S.supplyIndex = function (state) {
    var mult = supplyIndexAt(state, 0);
    var forecast30 = supplyIndexAt(state, 30);
    return {
      mult: mult,
      pct: Math.round((mult - 1) * 100),
      forecast30: Math.round((forecast30 - 1) * 100),
      saving: num(state.stats && state.stats.supplySaving, 0)
    };
  };
  S.supplyDayMult = function (state, produced) {
    S.supplyEnsure(state);
    produced = Math.max(0, num(produced, 0));
    var mult = 1;
    D.SUPPLY.parts.forEach(function (part) {
      var s = state.supply;
      var cur = S.supplyEffMult(state, part.id);
      var qty = Math.max(0, num(s.stock[part.id], 0));
      var eff = cur;
      if (produced > 0 && qty > 0) {
        var used = Math.min(qty, produced);
        var avg = num(s.stockCost[part.id], cur);
        if (!isFinite(avg) || avg <= 0) avg = cur;
        eff = (used * avg + (produced - used) * cur) / produced;
        s.stock[part.id] = qty - used;
        if (s.stock[part.id] <= 0.000001) {
          s.stock[part.id] = 0;
          s.stockCost[part.id] = 0;
        }
      }
      mult += part.weight * (eff - 1);
    });
    mult *= 1 - num(state.supply.costBonus, 0);
    return mult;
  };
  S.supplyContractTick = function (state) {
    S.supplyEnsure(state);
    D.SUPPLY.parts.forEach(function (part) {
      var c = state.supply.contracts[part.id];
      if (!c || !(c.daysLeft > 0)) return;
      c.daysLeft--;
      if (c.daysLeft <= 0) {
        state.supply.contracts[part.id] = null;
        S.pushNews(state, '📦 「' + part.name + '」锁价长约到期，恢复随行就市。', 'info');
      }
    });
  };

  /* ---------------- 2. 财务中心 ---------------- */
  S.finEnsure = function (state) {
    if (!state) return null;
    if (!state.finAcc || typeof state.finAcc !== 'object') {
      state.finAcc = {
        days: 0, startDay: state.day || 0, cashStart: num(state.cash, 0),
        revenue: 0, phoneRev: 0, accRev: 0, svcRev: 0, bom: 0, marketing: 0, opex: 0,
        interest: 0, rd: 0, capex: 0, salary: 0, extra: 0, profit: 0, units: 0, cashEnd: num(state.cash, 0)
      };
    }
    var f = state.finAcc;
    var keys = ['days', 'revenue', 'phoneRev', 'accRev', 'svcRev', 'bom', 'marketing', 'opex',
      'interest', 'rd', 'capex', 'salary', 'extra', 'profit', 'units', 'cashEnd'];
    keys.forEach(function (k) { if (!isFinite(Number(f[k]))) f[k] = 0; });
    if (!isFinite(Number(f.startDay))) f.startDay = state.day || 0;
    if (!isFinite(Number(f.cashStart))) f.cashStart = num(state.cash, 0);
    if (!Array.isArray(state.finQuarters)) state.finQuarters = [];
    return f;
  };
  function quarterDate(day) {
    var d = S.dateOf(Math.max(0, day || 0));
    return { year: d.year, q: Math.floor((d.month - 1) / 3) + 1, month: d.month, dom: d.dom };
  }
  S.finCloseQuarter = function (state) {
    var fa = S.finEnsure(state);
    if (!fa.days || fa.days <= 0) return null;
    var endDay = state.day;
    var qd = quarterDate(endDay - 1);
    var cashStart = fa.cashStart;
    var cashEnd = num(state.cash, 0);
    var net = cashEnd - cashStart;
    var profit = fa.profit;
    var rd = fa.rd, capex = fa.capex;
    var inv = -(rd + capex);
    var fin = net - profit - inv;
    var inventory = 0;
    (state.products || []).forEach(function (p) {
      if (!p) return;
      var stock = 0;
      if (p.skus && p.skus.length) {
        p.skus.forEach(function (s) { stock += Math.max(0, num(s.stock, 0)); });
      } else {
        stock = Math.max(0, num(p.stock, 0));
      }
      inventory += stock * num(p.unitCost, 0);
    });
    var fixed = num(state.capacity, 0) * 1500;
    var debt = num(state.debt, 0);
    var totalAssets = inventory + fixed + cashEnd;
    var report = {
      label: qd.year + ' Q' + qd.q,
      year: qd.year, q: qd.q, day: endDay, startDay: fa.startDay, endDay: endDay, days: fa.days,
      revenue: fa.revenue, phoneRev: fa.phoneRev, accRev: fa.accRev, svcRev: fa.svcRev,
      bom: fa.bom, marketing: fa.marketing, opex: fa.opex, salary: fa.salary, extra: fa.extra,
      interest: fa.interest, rd: rd, capex: capex, profit: profit,
      op: profit, inv: inv, fin: fin, net: net,
      cashStart: cashStart, cashEnd: cashEnd,
      assets: { cash: cashEnd, inventory: inventory, fixed: fixed, total: totalAssets },
      liab: { debt: debt },
      equity: totalAssets - debt,
      share: state.regions && state.regions[0] ? num(state.regions[0].share, 0) : 0,
      brand: num(state.brand, 0), units: fa.units
    };
    state.finQuarters.unshift(report);
    if (state.finQuarters.length > D.FIN_CFG.keepQuarters) state.finQuarters.length = D.FIN_CFG.keepQuarters;
    state.finAcc = {
      days: 0, startDay: endDay, cashStart: cashEnd,
      revenue: 0, phoneRev: 0, accRev: 0, svcRev: 0, bom: 0, marketing: 0, opex: 0,
      interest: 0, rd: 0, capex: 0, salary: 0, extra: 0, profit: 0, units: 0, cashEnd: cashEnd
    };
    return report;
  };
  S.finMetrics = function (state) {
    S.finEnsure(state);
    var cash = num(state.cash, 0), debt = num(state.debt, 0), credit = num(state.credit, 0);
    var fixedDaily = S.fixedOpex(state) + num(state.marketing && state.marketing.daily, 0)
      + (debt > 0 ? debt * num(state.debtRate, 0.11) / 365 : 0)
      + S.teamSalaryDaily(state) + S.osMaintDaily(state);
    var wSum = 0, grossSum = 0, salesSum = 0, salesDays = 0;
    (state.products || []).forEach(function (p) {
      if (!p || p.discontinued) return;
      var w = Math.max(1, num(p.lastSales, num(p.lastWant, 1)));
      var avgPrice = num(p.price, 0), avgCost = num(p.unitCost, 0);
      if (p.skus && p.skus.length) {
        var ps = 0, cs = 0, sw = 0;
        p.skus.forEach(function (s) {
          var swk = Math.max(1, num(s.lastSales, 0));
          sw += swk;
          ps += num(s.price, avgPrice) * swk;
          cs += num(s.unitCost, avgCost) * swk;
        });
        if (sw > 0) { avgPrice = ps / sw; avgCost = cs / sw; }
      }
      var gross = avgPrice * S.channelRate(state) - avgCost;
      wSum += w; grossSum += gross * w;
    });
    var avgGross = wSum > 0 ? grossSum / wSum : 0;
    var breakevenUnits = avgGross > 0 ? fixedDaily / avgGross : null;
    var hist = (state.history || []).slice(-D.FIN_CFG.burnWindowDays);
    hist.forEach(function (h) {
      if (h && isFinite(Number(h.sales))) { salesSum += h.sales; salesDays++; }
    });
    var avgDailySales = salesDays > 0 ? salesSum / salesDays : 0;
    var burnRate = 0;
    if (hist.length >= 2) {
      var first = num(hist[0].cash, cash), last = num(hist[hist.length - 1].cash, cash);
      burnRate = (last - first) / (hist.length - 1);
    } else if (state.day > 0 && isFinite(Number(state._dayStartCash))) {
      burnRate = cash - state._dayStartCash;
    }
    var runwayDays;
    if (burnRate < 0) runwayDays = Math.max(0, (cash + credit) / (-burnRate));
    else runwayDays = 9999;
    var forecast = [];
    for (var i = 0; i < 13; i++) {
      var d = state.day + i * 7;
      var y = cash + burnRate * i * 7;
      if (!isFinite(y)) y = cash;
      forecast.push({ d: d, y: y });
    }
    var forecast90 = forecast[forecast.length - 1].y;
    var warn = null;
    if (forecast90 < 0 || runwayDays < D.FIN_CFG.warnRunwayDays) warn = 'bad';
    else if (forecast90 < cash * 0.15 || runwayDays < 60) warn = 'warn';
    var warnText = '';
    if (warn === 'bad') warnText = '现金预测 90 天内可能转负，或现金安全垫不足 30 天，需立即融资、降本或收缩产能。';
    if (warn === 'warn') warnText = '现金预测低于当前现金的 15%，或安全垫不足 60 天，需关注现金流并控制扩张。';
    return {
      cash: cash, debt: debt, fixedDaily: fixedDaily, avgGross: avgGross,
      breakevenUnits: breakevenUnits, avgDailySales: avgDailySales,
      breakevenOk: breakevenUnits != null && avgDailySales >= breakevenUnits,
      burnRate: burnRate, runwayDays: runwayDays, forecast: forecast, forecast90: forecast90,
      warn: warn, warnText: warnText, quarters: state.finQuarters
    };
  };
  S.finWarnTick = function (state) {
    var m = S.finMetrics(state);
    if (!m.warn) return;
    var last = num(state.finWarnDay, -999);
    if (state.day - last >= 30) {
      state.finWarnDay = state.day;
      S.pushNews(state, '⚠️ 财务预警：' + m.warnText, m.warn === 'bad' ? 'bad' : 'warn');
    }
  };

  /* ---------------- 3. 系统更新承诺 ---------------- */
  S.osMaintDaily = function (state) {
    var total = 0;
    (state.products || []).forEach(function (p) {
      if (!p || (p.osYears || 0) <= 0 || p.osExpired) return;
      if (state.day > (p.osUntilDay || 0)) return;
      total += num(p.sold, 0) * S.osDef(p.osYears).perYear / 365;
    });
    return total;
  };
  S.osStats = function (state) {
    var devices = 0, promisedDevices = 0, maintYear = 0, ecoWeighted = 0;
    var overdue = [], expired = [];
    (state.products || []).forEach(function (p) {
      if (!p) return;
      var sold = Math.max(0, num(p.sold, 0));
      devices += sold;
      var active = (p.osYears || 0) > 0 && !p.osExpired && state.day <= (p.osUntilDay || 0);
      if (active) {
        promisedDevices += sold;
        maintYear += sold * S.osDef(p.osYears).perYear;
        var w = p.osYears === 2 ? 0.04 : p.osYears === 3 ? 0.06 : p.osYears === 5 ? 0.10 : 0;
        ecoWeighted += sold * w;
      } else if ((p.osYears || 0) > 0 && state.day > (p.osUntilDay || 0)) {
        if (p.osExpired) expired.push(p.name); else overdue.push(p.name);
      }
    });
    var share = devices > 0 ? promisedDevices / devices : 0;
    var ecoBonus = devices > 0 ? clamp(ecoWeighted / devices * share, 0, 0.15) : 0;
    return {
      models: (state.products || []).length,
      devices: devices, promisedModels: (state.products || []).filter(function (p) {
        return p && p.osYears > 0 && !p.osExpired && state.day <= p.osUntilDay;
      }).length,
      promisedDevices: promisedDevices, share: share,
      ecoBonus: ecoBonus, retention: clamp(share, 0, 1) * 0.15,
      maintYear: maintYear, overdue: overdue, expired: expired
    };
  };
  S.osExpiryTick = function (state) {
    S.ensureRound3(state);
    (state.products || []).forEach(function (p) {
      if (!p || (p.osYears || 0) <= 0 || p.osExpired) return;
      if (state.day <= (p.osUntilDay || 0)) return;
      p.osExpired = true;
      p.rating = clamp(num(p.rating, 70) - 6, 25, 100);
      var sb = S.subBrand(state, p.brandId);
      if (sb) sb.brand = clamp(num(sb.brand, 50) - 1.5, 1, 100);
      else state.brand = clamp(num(state.brand, 50) - 1.5, 1, 100);
      if (state.eco && num(state.eco.devices, 0) > 0) state.eco.devices *= 0.94;
      state.stats.osExpired = (state.stats.osExpired || 0) + 1;
      S.pushNews(state, '📉 「' + p.name + '」承诺的 ' + p.osYears + ' 年系统更新已到期停更，老用户不满：口碑与品牌受损。', 'bad');
    });
  };

  /* ---------------- 4. 社区 ---------------- */
  S.communityEnsure = function (state) {
    if (!state) return null;
    if (!state.community || typeof state.community !== 'object') state.community = {};
    var c = state.community;
    c.level = intClamp(c.level, 0, D.COMMUNITY.levels.length - 1, 0);
    ['members', 'loyalty', 'betaUsers', 'voteDay', 'fansDayDay', 'warnDay', 'lastScore'].forEach(function (k) {
      if (!isFinite(Number(c[k]))) c[k] = k === 'lastScore' ? 62 : (k === 'voteDay' || k === 'fansDayDay' || k === 'warnDay' ? -999 : 0);
    });
    if (c.lastRisk !== 'low' && c.lastRisk !== 'warn' && c.lastRisk !== 'bad') c.lastRisk = 'low';
    if (!c.vote || typeof c.vote !== 'object') c.vote = null;
    if (!state.flags || typeof state.flags !== 'object') state.flags = {};
    return c;
  };
  S.communityBuildInfo = function (state) {
    var c = S.communityEnsure(state);
    var def = D.COMMUNITY.levels[c.level];
    if (c.level >= D.COMMUNITY.levels.length - 1) return { ok: false, msg: '社区已满级', cur: c.level, next: null };
    var next = D.COMMUNITY.levels[c.level + 1];
    if (num(state.brand, 0) < next.brandMin) return { ok: false, msg: '品牌值需达到 ' + next.brandMin, cur: c.level, next: next };
    if (num(state.cash, 0) < next.cost) return { ok: false, msg: '现金不足，升级需 ' + fmtMoney(next.cost), cur: c.level, next: next };
    return { ok: true, msg: '升级为「' + next.name + '」', cur: c.level, next: next };
  };
  S.communityBuild = function (state) {
    var info = S.communityBuildInfo(state);
    if (!info.ok) return info;
    var next = info.next;
    state.cash -= next.cost;
    state.community.level++;
    state.community.members = Math.max(state.community.members, next.baseMembers * 0.3);
    S.pushNews(state, '🏘️ 官方社区升级为「' + next.name + '」，粉丝开始聚集。', 'good');
    return { ok: true, msg: '升级为「' + next.name + '」', level: state.community.level };
  };
  S.recruitBeta = function (state) {
    var c = S.communityEnsure(state);
    if (c.betaUsers >= D.COMMUNITY.betaMax) return { ok: false, msg: '内测用户已满员' };
    if (num(state.cash, 0) < D.COMMUNITY.betaCost) return { ok: false, msg: '现金不足，招募内测需 ' + fmtMoney(D.COMMUNITY.betaCost) };
    state.cash -= D.COMMUNITY.betaCost;
    c.betaUsers = Math.min(D.COMMUNITY.betaMax, c.betaUsers + D.COMMUNITY.betaCount);
    S.pushNews(state, '🧪 招募了 ' + D.COMMUNITY.betaCount + ' 名内测用户，下一款新机口碑与热度将受益。', 'info');
    return { ok: true, msg: '已招募 ' + D.COMMUNITY.betaCount + ' 名内测用户' };
  };
  S.runFeatureVote = function (state, topicId) {
    var c = S.communityEnsure(state);
    if (c.level < 1) return { ok: false, msg: '先建立官方社区' };
    if (c.vote && state.day <= c.vote.untilDay) return { ok: false, msg: '已有进行中的功能投票' };
    if (state.day - c.voteDay < D.COMMUNITY.voteCooldownDays) {
      return { ok: false, msg: '投票冷却中（还需 ' + Math.ceil(D.COMMUNITY.voteCooldownDays - (state.day - c.voteDay)) + ' 天）' };
    }
    var topic = null;
    (D.COMMUNITY_VOTES || []).forEach(function (t) { if (t.id === topicId) topic = t; });
    if (!topic) return { ok: false, msg: '功能主题不存在' };
    c.vote = {
      topic: topic.id, name: topic.name, ratingBonus: topic.ratingBonus, buzzBonus: topic.buzzBonus,
      untilDay: state.day + D.COMMUNITY.voteDays, day: state.day
    };
    c.voteDay = state.day;
    var cap = D.COMMUNITY.levels[c.level].loyaltyCap;
    c.loyalty = Math.min(cap, c.loyalty + 5);
    state.brand = clamp(num(state.brand, 0) + 0.5, 1, 100);
    S.pushNews(state, '🗳️ 社区功能投票开启：' + topic.name + '，90 天内新机将回应粉丝诉求。', 'good');
    return { ok: true, msg: '投票已开启', vote: c.vote };
  };
  S.holdFansDay = function (state) {
    var c = S.communityEnsure(state);
    if (c.level < 1) return { ok: false, msg: '先建立官方社区' };
    if (state.day - c.fansDayDay < D.COMMUNITY.fansDayDays) {
      return { ok: false, msg: '粉丝节冷却中（还需 ' + Math.ceil(D.COMMUNITY.fansDayDays - (state.day - c.fansDayDay)) + ' 天）' };
    }
    if (num(state.cash, 0) < D.COMMUNITY.fansDayCost) return { ok: false, msg: '现金不足，举办粉丝节需 ' + fmtMoney(D.COMMUNITY.fansDayCost) };
    var def = D.COMMUNITY.levels[c.level];
    state.cash -= D.COMMUNITY.fansDayCost;
    state.brand = clamp(num(state.brand, 0) + D.COMMUNITY.fansDayBrand, 1, 100);
    c.loyalty = Math.min(def.loyaltyCap, c.loyalty + D.COMMUNITY.fansDayLoyalty);
    c.members = Math.min(def.baseMembers * 20, Math.round(c.members * 1.2 + 1000));
    state.flags.fansDay = D.COMMUNITY.fansDayDemandDays;
    c.fansDayDay = state.day;
    S.pushNews(state, '🎉 粉丝节开幕：核心粉丝狂欢，品牌与忠诚度一起上涨。', 'good');
    return { ok: true, msg: '粉丝节已举办' };
  };
  S.communitySentiment = function (state) {
    var c = S.communityEnsure(state);
    var penalties = 0;
    (state.products || []).forEach(function (p) {
      if (!p || p.discontinued || p.active === false) return;
      if (num(p.rating, 70) < 50) penalties += 6;
      if (num(p.stockoutDays, 0) > 3) penalties += 5;
      var cuts = Math.min(8, num(p.cutCount, 0));
      if (cuts >= 2) penalties += Math.min(8, cuts * 2);
      if (p.osExpired) penalties += 12;
    });
    if (state.shock && num(state.shock.demand, 1) < 1) penalties += 4;
    if (state.flags && num(state.flags.demandHit, 0) > 0) penalties += 4;
    var score = clamp(62 + c.loyalty * 0.35 + c.level * 4 - penalties, 0, 100);
    var risk = score < D.COMMUNITY.badScore ? 'bad' : score < D.COMMUNITY.warnScore ? 'warn' : 'low';
    var msg = '社区情绪平稳。';
    if (risk === 'warn') msg = '舆情预警：社区出现不满苗头，建议提前安抚（粉丝节 / 功能投票 / 内测召回）。';
    if (risk === 'bad') msg = '舆情危机预警：负面情绪正在社区发酵，售后投诉随时爆发——尽快办粉丝节、改善口碑或补上更新承诺。';
    return { score: Math.round(score), risk: risk, msg: msg };
  };
  S.communityStats = function (state) {
    var c = S.communityEnsure(state);
    var def = D.COMMUNITY.levels[c.level];
    var betaBonus = Math.min(D.COMMUNITY.betaRatingCap, c.betaUsers / D.COMMUNITY.betaCount * D.COMMUNITY.betaRatingStep);
    var voteActive = c.vote && state.day <= c.vote.untilDay ? c.vote : null;
    var sentiment = S.communitySentiment(state);
    var fansLeft = Math.max(0, D.COMMUNITY.fansDayDays - (state.day - c.fansDayDay));
    var voteCooldownLeft = Math.max(0, D.COMMUNITY.voteCooldownDays - (state.day - c.voteDay));
    var fansDemand = num(state.flags && state.flags.fansDay, 0) > 0 ? D.COMMUNITY.fansDayDemandMult - 1 : 0;
    return {
      level: c.level, name: def.name, members: c.members, membersCap: def.baseMembers * 20,
      loyalty: c.loyalty, loyaltyCap: def.loyaltyCap, betaUsers: c.betaUsers, betaBonus: betaBonus,
      vote: voteActive, voteDaysLeft: voteActive ? Math.max(0, voteActive.untilDay - state.day) : 0,
      voteCooldownLeft: voteCooldownLeft, fansDayLeft: fansLeft,
      brandGrowth: def.brandBonus + c.loyalty * 0.0004,
      demandMult: 1 + def.demandBonus + fansDemand,
      ecoBonus: def.ecoBonus,
      ratingBonus: (voteActive ? voteActive.ratingBonus : 0) + betaBonus,
      buzzBonus: voteActive ? voteActive.buzzBonus : 0,
      sentiment: sentiment
    };
  };
  S.communityDailyTick = function (state) {
    var c = S.communityEnsure(state);
    var def = D.COMMUNITY.levels[c.level];
    var prevSales = 0;
    (state.products || []).forEach(function (p) { if (p && p.active !== false && !p.discontinued) prevSales += num(p.daySales, 0); });
    if (c.level <= 0) {
      c.loyalty = 0; c.members = 0;
    } else {
      var target = def.loyaltyCap * (0.45 + 0.55 * clamp(num(state.brand, 0) / 80, 0, 1));
      c.loyalty += (target - c.loyalty) * 0.01;
      c.members += c.level * (prevSales * 0.08 + state.brand * 2) + c.members * 0.004;
      c.members = Math.min(def.baseMembers * 20, Math.max(0, c.members));
    }
    var sent = S.communitySentiment(state);
    c.lastScore = sent.score; c.lastRisk = sent.risk;
    if (sent.risk !== 'low' && state.day - c.warnDay >= D.COMMUNITY.warnCooldownDays) {
      c.warnDay = state.day;
      S.pushNews(state, '⚠️ ' + sent.msg + '（社区情绪分 ' + sent.score + '）', sent.risk === 'bad' ? 'bad' : 'warn');
    }
  };

  /* ---------------- 5. 以旧换新 ---------------- */
  S.tradeinEnsure = function (state) {
    if (!state) return null;
    if (!state.tradein || typeof state.tradein !== 'object') state.tradein = {};
    if (typeof state.tradein.on !== 'boolean') state.tradein.on = false;
    ['totalUnits', 'recycled'].forEach(function (k) {
      if (!isFinite(Number(state.tradein[k]))) state.tradein[k] = 0;
    });
    return state.tradein;
  };
  function osResaleBonus(years) {
    if (years === 2) return D.TRADEIN.os2;
    if (years === 3) return D.TRADEIN.os3;
    if (years === 5) return D.TRADEIN.os5;
    return 0;
  }
  S.resaleRate = function (state, p) {
    var t = D.TRADEIN;
    p = p || {};
    var v = t.baseRate + num(state.brand, 0) / t.brandDiv
      + (num(p.rating, 70) - 65) / t.ratingDiv
      + osResaleBonus(S.osNormalizeYears(p.osYears))
      - Math.min(t.cutPenaltyMax, num(p.cutCount, 0) * t.cutPenalty);
    return r3(clamp(v, t.min, t.max));
  };
  S.brandResaleRate = function (state) {
    var list = state.products || [];
    var wsum = 0, sum = 0;
    list.forEach(function (p) {
      if (!p) return;
      var w = Math.max(1, num(p.sold, 0));
      wsum += w; sum += S.resaleRate(state, p) * w;
    });
    if (wsum <= 0) return S.resaleRate(state, { rating: 70, osYears: 0 });
    return r3(sum / wsum);
  };
  S.tradeinMult = function (state) {
    var tr = S.tradeinEnsure(state);
    var rr = S.brandResaleRate(state);
    var resaleMult = 1 + clamp((rr - 0.35) * D.TRADEIN.resaleLiftK, D.TRADEIN.resaleLiftMin, D.TRADEIN.resaleLiftMax);
    var onMult = tr.on ? 1 + D.TRADEIN.onLiftBase + rr * D.TRADEIN.onLiftK : 1;
    return r3(resaleMult * onMult);
  };
  S.tradeInToggle = function (state, on) {
    var tr = S.tradeinEnsure(state);
    tr.on = !!on;
    S.pushNews(state, tr.on
      ? '♻️ 开启以旧换新：旧机折抵换新，带动复购并回收设备计入生态活跃设备。'
      : '♻️ 已关闭以旧换新。', tr.on ? 'good' : 'info');
    return { ok: true, msg: tr.on ? '已开启以旧换新' : '已关闭以旧换新' };
  };
  S.tradeinTick = function (state, totalSales) {
    var tr = S.tradeinEnsure(state);
    tr.todayUnits = 0;
    if (!tr.on || !(totalSales > 0)) return 0;
    var rr = S.brandResaleRate(state);
    var rate = clamp(D.TRADEIN.tradeRateBase + rr * D.TRADEIN.tradeRateK, D.TRADEIN.tradeRateMin, D.TRADEIN.tradeRateMax);
    var units = Math.floor(totalSales * rate);
    if (units <= 0) return 0;
    var residual = S.refPrice(state.year) * D.TRADEIN.residualK * rr;
    var subsidy = units * residual * D.TRADEIN.subsidyK;
    state.stats.tradeinUnits = (state.stats.tradeinUnits || 0) + units;
    state.stats.tradeinSubsidy = (state.stats.tradeinSubsidy || 0) + subsidy;
    tr.totalUnits += units;
    tr.recycled += units;
    tr.todayUnits = units;
    if (state.eco) state.eco.devices = num(state.eco.devices, 0) + units;
    return subsidy;
  };

  /* ---------------- 6. 产品系列 ---------------- */
  S.seriesEnsure = function (state) {
    if (!state) return null;
    if (!Array.isArray(state.series)) state.series = [];
    D.SERIES_PRESETS.forEach(function (p) {
      if (!state.series.some(function (x) { return x.id === p.id; })) {
        state.series.push({
          id: p.id, brandId: 'main', name: p.name, prefix: p.prefix, tier: p.tier,
          builtin: true, asset: 0, gens: 0
        });
      }
    });
    state.series.forEach(function (s) {
      s.brandId = s.brandId || 'main';
      s.asset = isFinite(Number(s.asset)) ? clamp(s.asset, 0, 100) : 0;
      s.tier = intClamp(s.tier, 1, 5, 3);
      s.gens = num(s.gens, 0);
    });
    if (!Array.isArray(state.subBrands)) state.subBrands = [];
    state.subBrands.forEach(function (sb) {
      if (!Array.isArray(sb.series)) sb.series = [];
      D.SUB_SERIES_PRESETS.forEach(function (p) {
        var id = sb.id + '_' + p.id;
        if (!sb.series.some(function (x) { return x.id === id; })) {
          sb.series.push({
            id: id, brandId: sb.id, name: p.name, prefix: p.prefix, tier: p.tier,
            builtin: true, asset: 0, gens: 0
          });
        }
      });
      sb.series.forEach(function (s) {
        s.brandId = sb.id;
        s.asset = isFinite(Number(s.asset)) ? clamp(s.asset, 0, 100) : 0;
        s.tier = intClamp(s.tier, 1, 5, 3);
        s.gens = num(s.gens, 0);
      });
    });
    (state.products || []).forEach(function (p) {
      if (!p) return;
      var pBrand = p.brandId || 'main';
      var pList = state.series;
      if (pBrand !== 'main') {
        var sb0 = S.subBrand(state, pBrand);
        pList = sb0 && sb0.series ? sb0.series : [];
      }
      var valid = p.seriesId && pList.some(function (s) { return s.id === p.seriesId; });
      if (!valid) p.seriesId = pList.length ? pList[0].id : null;
    });
    return state.series;
  };
  S.seriesList = function (state, brandId) {
    S.seriesEnsure(state);
    if (!brandId || brandId === 'main') return state.series || [];
    var sb = S.subBrand(state, brandId);
    return sb && sb.series ? sb.series : [];
  };
  S.seriesFind = function (state, seriesId) {
    if (!seriesId) return { ok: false };
    var main = state.series || [];
    for (var i = 0; i < main.length; i++) {
      if (main[i].id === seriesId) return { ok: true, series: main[i], brandId: 'main' };
    }
    var subs = state.subBrands || [];
    for (var j = 0; j < subs.length; j++) {
      var list = subs[j].series || [];
      for (var k = 0; k < list.length; k++) {
        if (list[k].id === seriesId) return { ok: true, series: list[k], brandId: subs[j].id };
      }
    }
    return { ok: false };
  };
  S.seriesMods = function (state, seriesId) {
    var f = S.seriesFind(state, seriesId);
    if (!f.ok) return null;
    var asset = clamp(num(f.series.asset, 0), 0, 100);
    var tier = intClamp(f.series.tier, 1, 5, 3);
    var def = D.SERIES_TIERS[tier - 1] || D.SERIES_TIERS[2];
    var ref = S.refPrice(state.year);
    return {
      asset: asset,
      designAdd: r2(asset * 0.03),
      ratingAdd: r2(asset * 0.01),
      sellBias: 1 + Math.min(0.06, asset * 0.0006),
      tier: tier,
      tierName: def.name,
      priceLo: ref * def.lo,
      priceHi: ref * def.hi
    };
  };
  function r2(v) { return Math.round(v * 100) / 100; }
  S.seriesPriceBonus = function (state, seriesId, price) {
    var m = S.seriesMods(state, seriesId);
    if (!m || !isFinite(Number(price))) return 1;
    return price >= m.priceLo && price <= m.priceHi ? 1.02 : 1;
  };
  S.addSeries = function (state, brandId, name, tier) {
    S.seriesEnsure(state);
    name = String(name == null ? '' : name).trim();
    if (!name || name.length > 10) return { ok: false, msg: '系列名称需为 1~10 个字' };
    var list = S.seriesList(state, brandId || 'main');
    if (brandId && brandId !== 'main' && !S.subBrand(state, brandId)) return { ok: false, msg: '子品牌不存在' };
    if (list.length >= 8) return { ok: false, msg: '每个品牌最多 8 个系列' };
    if (list.some(function (s) { return s.name === name; })) return { ok: false, msg: '已有同名系列' };
    var prefix = name.replace(/系列$/, '').trim();
    prefix = prefix ? prefix + ' ' : '';
    state.seriesSeq = Math.max(0, num(state.seriesSeq, 0)) + 1;
    var series = {
      id: 's' + state.seriesSeq, brandId: brandId || 'main', name: name, prefix: prefix,
      tier: intClamp(tier, 1, 5, 3), builtin: false, asset: 0, gens: 0
    };
    list.push(series);
    return { ok: true, msg: '已添加系列「' + name + '」', series: series };
  };
  S.setSeriesTier = function (state, seriesId, tier) {
    var f = S.seriesFind(state, seriesId);
    if (!f.ok) return { ok: false, msg: '系列不存在' };
    var n = Math.round(Number(tier));
    if (!isFinite(n) || n < 1 || n > 5) return { ok: false, msg: '等级需为 1~5' };
    f.series.tier = n;
    return { ok: true, msg: '「' + f.series.name + '」已调整为 ' + D.SERIES_TIERS[n - 1].name + '（Lv.' + n + '）' };
  };
  S.seriesProductName = function (state, seriesId, name) {
    var base = String(name == null ? '' : name).trim();
    var f = S.seriesFind(state, seriesId);
    if (!f.ok || !f.series.prefix) return base;
    var p = f.series.prefix;
    if (base.indexOf(p) === 0 || base.indexOf(p.trim()) === 0) return base;
    return (p + base).slice(0, 18);
  };

  /* ---------------- 7. 友商沙盘 ---------------- */
  S.rivalsEnsure = function (state) {
    if (!state) return null;
    if (!Array.isArray(state.competitors)) state.competitors = [];
    if (!Array.isArray(state.ownedBrands)) state.ownedBrands = [];
    if (!Array.isArray(state.acquisitions)) state.acquisitions = [];
    if (!state.stats || typeof state.stats !== 'object') state.stats = {};
    if (!isFinite(Number(state.stats.acquired))) state.stats.acquired = 0;
    if (!isFinite(Number(state.stats.rivalsDead))) state.stats.rivalsDead = 0;
    state.competitors.forEach(function (c) {
      if (!c.fin || typeof c.fin !== 'object') {
        c.fin = {
          cash: 1.5e9 + num(c.aware, 0.2) * 6e9,
          share: clamp(0.05 + num(c.aware, 0.2) * 0.16 + num(c.tier, 3) * 0.03, 0.01, 0.30),
          health: D.RIVAL_SANDBOX.healthInit,
          alive: true, dead: false, acquired: false, acquiredDay: 0,
          revenue: 0, profit: 0, lastMonthProfit: 0, lossStreak: 0,
          poachDay: -999, bankruptDay: 0, distressDay: -999
        };
      }
      var f = c.fin;
      ['cash', 'share', 'health', 'revenue', 'profit', 'lastMonthProfit', 'lossStreak',
        'poachDay', 'bankruptDay', 'distressDay', 'acquiredDay'].forEach(function (k) {
        if (!isFinite(Number(f[k]))) f[k] = k === 'health' ? D.RIVAL_SANDBOX.healthInit : (k === 'poachDay' || k === 'distressDay' ? -999 : 0);
      });
      if (typeof f.alive !== 'boolean') f.alive = !(f.dead || f.acquired);
      if (typeof f.dead !== 'boolean') f.dead = false;
      if (typeof f.acquired !== 'boolean') f.acquired = false;
    });
    return state;
  };
  S.rivalsFinTick = function (state) {
    S.rivalsEnsure(state);
    var cn = regionById('cn');
    var mktM = cn ? S.marketUnits(cn, state.year) / 12 : 0;
    var refP = S.refPrice(state.year);
    state.competitors.forEach(function (c, idx) {
      var f = c.fin;
      if (!f || !f.alive || f.acquired) return;
      f.revenue = mktM * f.share * refP;
      var noise = hashNoise(state, 40 + idx);
      var SB = D.RIVAL_SANDBOX;
      // V3.27.16：基础利润随档位与经营噪声波动，玩家份额越高对友商挤压越强（亏损 → 掉队 → 困境/破产）
      var margin = num(SB.baseMargin, 0.06) + num(c.tier, 3) * num(SB.tierMargin, 0.015) + (noise - 0.5) * num(SB.noiseAmp, 0.16);
      var playerShare = state.regions && state.regions[0] ? num(state.regions[0].share, 0) : 0;
      var shareLine = num(SB.playerShareLine, 0.12);
      if (playerShare > shareLine) {
        margin -= (playerShare - shareLine) * num(SB.playerMarginK, 0.8);
        if (playerShare > 0.20) f.health -= num(SB.playerPressure, 2);
      }
      f.profit = f.revenue * margin;
      f.cash += f.profit;
      f.lastMonthProfit = f.profit;
      if (f.profit > 0) {
        f.health += num(SB.gainProfit, 2);
        f.lossStreak = 0;
      } else {
        f.health += num(SB.lossProfit, -16);
        f.lossStreak++;
      }
      f.health = clamp(f.health, 0, 100);
      f.share = clamp(f.share + (margin > 0.08 ? num(SB.shareGain, 0.001) : -num(SB.shareLoss, 0.003)), 0.01, 0.4);
      if (f.health <= D.RIVAL_SANDBOX.deadAt || f.cash < -3e9) {
        f.alive = false; f.dead = true; f.bankruptDay = state.day;
        c.active = false; c.phones = [];
        state.stats.rivalsDead = (state.stats.rivalsDead || 0) + 1;
        S.pushNews(state, '💀 友商「' + c.name + '」资金链断裂，退出手机市场。', 'bad');
        return;
      }
      if (f.health <= D.RIVAL_SANDBOX.distressAt && state.day - f.distressDay >= 60) {
        f.distressDay = state.day;
        S.pushNews(state, '⚠️ 友商「' + c.name + '」经营陷入困境（健康度 ' + Math.round(f.health) + '），可考虑低价收购或挖角团队。', 'warn');
      }
    });
  };
  S.rivalAcquireInfo = function (state, cid) {
    S.rivalsEnsure(state);
    var c = null;
    state.competitors.forEach(function (x) { if (x.id === cid) c = x; });
    if (!c || !c.fin) return { ok: false, msg: '友商不存在', cost: 0, c: null };
    if (c.fin.acquired) return { ok: false, msg: '该友商已被收购', cost: 0, c: c };
    if (c.fin.dead || !c.fin.alive) return { ok: false, msg: '该友商已退出市场', cost: 0, c: c };
    var entry = c.entryYear || c.entry;
    if (entry && state.year < entry) return { ok: false, msg: '该友商尚未进入市场', cost: 0, c: c };
    if (c.fin.health > D.RIVAL_SANDBOX.acquireHealthMax) {
      return { ok: false, msg: '经营尚可，拒绝出售（健康度需 ≤ 40）', cost: 0, c: c };
    }
    var base = c.fin.cash * 0.4 + (c.fin.revenue || 0) * 6 + 1e9 * (0.5 + num(c.aware, 0.2));
    var cost = Math.max(D.RIVAL_SANDBOX.acquireMinCost,
      Math.round(base * (0.4 + c.fin.health / 150) / 1e7) * 1e7);
    if (num(state.cash, 0) < cost) return { ok: false, msg: '现金不足，收购需 ' + fmtMoney(cost), cost: cost, c: c };
    return { ok: true, msg: '可收购「' + c.name + '」', cost: cost, c: c };
  };
  S.acquireRival = function (state, cid) {
    var info = S.rivalAcquireInfo(state, cid);
    if (!info.ok) return info;
    var c = info.c, cost = info.cost;
    state.cash -= cost;
    c.fin.acquired = true; c.fin.alive = false; c.fin.acquiredDay = state.day;
    c.active = false; c.phones = [];
    state.acquisitions.unshift({ id: c.id, name: c.name, day: state.day, cost: cost });
    state.ownedBrands.push({ id: c.id, name: c.name, day: state.day });
    state.stats.acquired = (state.stats.acquired || 0) + 1;
    state.brand = clamp(num(state.brand, 0) + D.RIVAL_SANDBOX.acquireBrandBase
      + num(c.aware, 0.2) * D.RIVAL_SANDBOX.acquireBrandAware, 1, 100);
    var tech = S.techEnsure(state);
    tech.pts += D.RIVAL_SANDBOX.acquireTech;
    tech.total += D.RIVAL_SANDBOX.acquireTech;
    state.flags.acquireBoost = D.RIVAL_SANDBOX.acquireBoostDays;
    S.pushNews(state, '🤝 成功收购困境友商「' + c.name + '」：接收渠道与团队，技术点 +4，品牌提升。', 'good');
    return { ok: true, msg: '已收购「' + c.name + '」', cost: cost, acquisition: state.acquisitions[0] };
  };
  S.poachRivalTeam = function (state, cid) {
    S.rivalsEnsure(state);
    S.teamEnsure(state);
    var c = null;
    state.competitors.forEach(function (x) { if (x.id === cid) c = x; });
    if (!c || !c.fin || !c.fin.alive || c.fin.dead || c.fin.acquired) {
      return { ok: false, msg: '该友商已无法挖角', cost: 0 };
    }
    if (state.day - c.fin.poachDay < D.RIVAL_SANDBOX.poachCooldownDays) {
      return { ok: false, msg: '挖角冷却中（还需 ' + Math.ceil(D.RIVAL_SANDBOX.poachCooldownDays - (state.day - c.fin.poachDay)) + ' 天）', cost: 0 };
    }
    var cost = D.RIVAL_SANDBOX.poachCost;
    if (num(state.cash, 0) < cost) return { ok: false, msg: '现金不足，挖角团队需 ' + fmtMoney(cost), cost: cost };
    state.cash -= cost;
    c.fin.poachDay = state.day;
    c.fin.health = clamp(c.fin.health - D.RIVAL_SANDBOX.poachHealthHit, 0, 100);
    var team = state.team;
    team.eng++; team.design++; team.supply++;
    team.skill.eng = Math.min(D.TEAM.maxSkill, team.skill.eng + 1);
    team.stars.push({ id: 'poach_' + state.day, name: c.name + ' 核心团队', role: 'eng', day: state.day });
    S.pushNews(state, '🧲 从「' + c.name + '」挖来一支核心团队：工程师/设计师/供应链各 +1，骨干 +1，对方健康度下降。', 'good');
    return { ok: true, msg: '挖角成功', cost: cost };
  };

  /* ---------------- 8. 大促 ---------------- */
  S.dayOfYMD = function (y, m, d) {
    return Math.round((Date.UTC(y, m - 1, d) - START_TS) / DAY);
  };
  S.promoEnsure = function (state) {
    if (!state) return null;
    if (!state.promoCal || typeof state.promoCal !== 'object') state.promoCal = {};
    var p = state.promoCal;
    if (!p.campaigns || typeof p.campaigns !== 'object') p.campaigns = {};
    if (!p.rivalCutYear || typeof p.rivalCutYear !== 'object') p.rivalCutYear = {};
    if (!Array.isArray(p.history)) p.history = [];
    if (!isFinite(Number(p.lastSeasonDay))) p.lastSeasonDay = 0;
    return p;
  };
  S.promoOccurrence = function (state, ev) {
    var year = state.year || D.START_YEAR;
    var startDay = S.dayOfYMD(year, ev.month, ev.from);
    var endDay = S.dayOfYMD(year, ev.toMonth, ev.to);
    if (state.day > endDay) {
      year++;
      startDay = S.dayOfYMD(year, ev.month, ev.from);
      endDay = S.dayOfYMD(year, ev.toMonth, ev.to);
    }
    return { year: year, startDay: startDay, endDay: endDay };
  };
  S.promoCalendar = function (state) {
    S.promoEnsure(state);
    var day = state.day;
    return D.PROMO_EVENTS.map(function (ev) {
      var occ = S.promoOccurrence(state, ev);
      var daysToStart = occ.startDay - day;
      var camp = state.promoCal.campaigns[ev.id];
      var current = camp && camp.year === occ.year ? camp : null;
      var prepared = !!(current && !current.done);
      var status = day >= occ.startDay && day <= occ.endDay ? 'active'
        : (daysToStart > 0 && daysToStart <= ev.prepDays ? 'prep' : 'upcoming');
      return {
        id: ev.id, name: ev.name, desc: ev.desc, year: occ.year,
        startDay: occ.startDay, endDay: occ.endDay, daysToStart: daysToStart,
        status: status, demandMult: ev.demandMult, prepDays: ev.prepDays, recBudget: ev.recBudget,
        prepared: prepared, budget: current ? num(current.budget, 0) : 0,
        canPrep: day < occ.startDay && !(current && !current.done),
        daysLeft: status === 'active' ? occ.endDay - day + 1 : 0
      };
    }).sort(function (a, b) { return a.startDay - b.startDay; });
  };
  S.promoPrep = function (state, eventId, budget) {
    S.promoEnsure(state);
    var ev = null;
    D.PROMO_EVENTS.forEach(function (x) { if (x.id === eventId) ev = x; });
    if (!ev) return { ok: false, msg: '促销活动不存在' };
    budget = Math.round(num(budget, 0));
    if (budget <= 0) return { ok: false, msg: '预算需大于 0' };
    if (budget > num(state.cash, 0)) return { ok: false, msg: '现金不足，预算需 ' + fmtMoney(budget) };
    var occ = S.promoOccurrence(state, ev);
    if (state.day >= occ.startDay) return { ok: false, msg: '大促已开始，来不及备战了' };
    var old = state.promoCal.campaigns[eventId];
    if (old && old.year === occ.year && !old.done) return { ok: false, msg: '本届大促已备战' };
    state.cash -= budget;
    state.stats.promoSpend = (state.stats.promoSpend || 0) + budget;
    state.promoCal.campaigns[eventId] = {
      year: occ.year, budget: budget, prepDay: state.day, started: false, done: false, endedDay: 0
    };
    S.pushNews(state, '🎯 已为「' + ev.name + '」备战：预算 ' + fmtMoney(budget) + '，工厂提前备货。', 'info');
    return { ok: true, msg: '已备战「' + ev.name + '」', campaign: state.promoCal.campaigns[eventId] };
  };
  function currentPromoCampaign(state, ev, occ) {
    var c = state.promoCal.campaigns[ev.id];
    return c && c.year === occ.year && !c.done ? c : null;
  }
  S.promoPrepBoost = function (state) {
    S.promoEnsure(state);
    var list = S.promoCalendar(state);
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      if (x.prepared && x.daysToStart > 0 && x.daysToStart <= x.prepDays) return D.PROMO_CFG.prepBoost;
    }
    return 1;
  };
  S.promoDemandMult = function (state) {
    var m = 1;
    S.promoCalendar(state).forEach(function (x) {
      if (x.status === 'active') m = Math.max(m, x.demandMult);
    });
    return m;
  };
  S.promoBudgetEffect = function (state) {
    S.promoEnsure(state);
    var day = state.day;
    for (var i = 0; i < D.PROMO_EVENTS.length; i++) {
      var ev = D.PROMO_EVENTS[i];
      var occ = S.promoOccurrence(state, ev);
      if (day < occ.startDay || day > occ.endDay) continue;
      var camp = currentPromoCampaign(state, ev, occ);
      if (camp && camp.budget > 0) {
        var k = clamp(camp.budget / D.PROMO_CFG.budgetRef, 0.2, D.PROMO_CFG.budgetKMax);
        return 1 + D.PROMO_CFG.budgetBaseLift * k;
      }
    }
    return 1;
  };
  S.promoCostToday = function (state) {
    S.promoEnsure(state);
    var day = state.day, cost = 0;
    D.PROMO_EVENTS.forEach(function (ev) {
      var occ = S.promoOccurrence(state, ev);
      if (day < occ.startDay || day > occ.endDay) return;
      var camp = currentPromoCampaign(state, ev, occ);
      if (camp && camp.budget > 0) {
        var days = occ.endDay - occ.startDay + 1;
        cost += camp.budget / days;
      }
    });
    return cost;
  };
  S.promoTick = function (state) {
    S.promoEnsure(state);
    var writeDown = 0;
    D.PROMO_EVENTS.forEach(function (ev) {
      var occ = S.promoOccurrence(state, ev);
      var camp = state.promoCal.campaigns[ev.id];
      var current = camp && camp.year === occ.year ? camp : null;
      if (state.day >= occ.startDay && state.day <= occ.endDay) {
        if (state.promoCal.rivalCutYear[ev.id] !== occ.year) {
          state.promoCal.rivalCutYear[ev.id] = occ.year;
          (state.competitors || []).forEach(function (c) {
            if (!c.active || !c.phones) return;
            c.phones.forEach(function (cp) {
              cp.price = Math.max(399, Math.round(cp.price * D.PROMO_CFG.rivalCut / 10) * 10 - 1);
            });
          });
          if (current && !current.done) current.started = true;
          S.pushNews(state, '🎉 「' + ev.name + '」大促开始！全行业集中放量并打起价格战（市场需求 ×'
            + ev.demandMult + '）' + (current ? '，你的预算与备货开始生效。' : '，你未备战，只能眼看着同行抢量。'),
            current ? 'good' : 'warn');
        } else if (current && !current.started) {
          current.started = true;
        }
      }
      if (state.day > occ.endDay && current && current.started && !current.done) {
        current.done = true;
        current.endedDay = state.day;
        state.promoCal.history.unshift({
          id: ev.id, year: occ.year, budget: current.budget, endedDay: state.day
        });
        if (state.promoCal.history.length > 12) state.promoCal.history.length = 12;
        S.pushNews(state, '🏁 「' + ev.name + '」大促收官，进入换季清库存阶段。', 'info');
      }
    });
    if (state.day > 0 && state.day % D.PROMO_CFG.seasonDays === 0) {
      (state.products || []).forEach(function (p) {
        if (!p || p.discontinued || p.active === false) return;
        if (num(p.stock, 0) > 0 && num(p.age, 0) > D.PROMO_CFG.writeDownAge) {
          writeDown += p.stock * num(p.unitCost, 0) * D.PROMO_CFG.writeDownRate;
        }
      });
      if (writeDown > 0) {
        state.stats.writeDown = (state.stats.writeDown || 0) + writeDown;
        S.pushNews(state, '📦 换季计提过季库存跌价 ' + fmtMoney(writeDown)
          + '（库龄超 ' + D.PROMO_CFG.writeDownAge + ' 天的机型按 4% 计提）。', 'warn');
      }
    }
    return { cost: S.promoCostToday(state), writeDown: writeDown };
  };

  /* ---------------- 9. 团队 ---------------- */
  S.teamEnsure = function (state) {
    if (!state) return null;
    if (!state.team || typeof state.team !== 'object') state.team = {};
    var t = state.team;
    var d = { eng: 3, design: 2, supply: 1 };
    Object.keys(d).forEach(function (k) { if (!isFinite(Number(t[k]))) t[k] = d[k]; });
    if (!t.skill || typeof t.skill !== 'object') t.skill = { eng: 1, design: 1, supply: 1 };
    ['eng', 'design', 'supply'].forEach(function (k) {
      if (!isFinite(Number(t.skill[k]))) t.skill[k] = 1;
      t.skill[k] = clamp(t.skill[k], 1, D.TEAM.maxSkill);
    });
    if (!Array.isArray(t.stars)) t.stars = [];
    if (!isFinite(Number(t.retainUntil))) t.retainUntil = -999;
    if (!isFinite(Number(t.lastPoachDay))) t.lastPoachDay = -999;
    if (!isFinite(Number(t.totalHired))) t.totalHired = 0;
    return t;
  };
  S.teamEffective = function (state) {
    var t = S.teamEnsure(state);
    var out = {};
    ['eng', 'design', 'supply'].forEach(function (role) {
      var stars = t.stars.filter(function (s) { return s.role === role; }).length;
      out[role] = num(t[role], 0) * (1 + (num(t.skill[role], 1) - 1) * D.TEAM.skillStep) + stars * 0.5;
    });
    return out;
  };
  S.teamRdSpeed = function (state) {
    var e = S.teamEffective(state);
    return clamp(1 + (e.eng - 3) * 0.03 + (e.design - 2) * 0.008, 0.7, 2.2);
  };
  S.teamRdSuccess = function (state) {
    var e = S.teamEffective(state);
    return clamp((e.eng - 3) * 0.01 + (e.design - 2) * 0.006, -0.06, 0.12);
  };
  S.teamDesignBonus = function (state) {
    var e = S.teamEffective(state);
    return clamp((e.design - 2) * 0.35, 0, 2.5);
  };
  S.teamSupplyMult = function (state) {
    var e = S.teamEffective(state);
    return 1 - clamp((e.supply - 1) * 0.012, 0, 0.05);
  };
  S.teamSalaryDaily = function (state) {
    var t = S.teamEnsure(state);
    var salary = 0;
    D.TEAM.roles.forEach(function (r) { salary += num(t[r.id], 0) * r.salary; });
    salary += t.stars.length * D.TEAM.starSalary;
    return salary / 30;
  };
  S.teamHire = function (state, roleId) {
    var t = S.teamEnsure(state);
    var r = roleById(roleId);
    if (!r) return { ok: false, msg: '岗位不存在' };
    if (t[roleId] >= D.TEAM.teamMax) return { ok: false, msg: '该岗位已满编' };
    if (num(state.cash, 0) < r.hireCost) return { ok: false, msg: '现金不足，招聘需 ' + fmtMoney(r.hireCost) };
    state.cash -= r.hireCost;
    t[roleId]++;
    t.totalHired++;
    S.pushNews(state, '👥 招聘 1 名' + r.name + '，月薪 +' + fmtMoney(r.salary) + '。', 'info');
    return { ok: true, msg: '已招聘 1 名' + r.name, cost: r.hireCost };
  };
  S.teamTrain = function (state, roleId) {
    var t = S.teamEnsure(state);
    var r = roleById(roleId);
    if (!r) return { ok: false, msg: '岗位不存在' };
    var skill = Math.round(num(t.skill[roleId], 1));
    if (skill >= D.TEAM.maxSkill) return { ok: false, msg: '该岗位已培养到满级' };
    var cost = D.TEAM.trainBaseCost * skill;
    if (num(state.cash, 0) < cost) return { ok: false, msg: '现金不足，培养需 ' + fmtMoney(cost) };
    state.cash -= cost;
    t.skill[roleId] = skill + 1;
    var star = null;
    if (t.skill[roleId] >= D.TEAM.starSkillAt && !t.stars.some(function (s) { return s.id === 'star_' + roleId; })) {
      star = { id: 'star_' + roleId, name: r.starName, role: roleId, day: state.day };
      t.stars.push(star);
      S.pushNews(state, '⭐ 骨干成长：' + r.starName + ' 成为团队核心。', 'good');
    }
    S.pushNews(state, '🎓 ' + r.name + '培养至 Lv.' + t.skill[roleId] + '。', 'info');
    return { ok: true, msg: r.name + '已培养至 Lv.' + t.skill[roleId], cost: cost, star: star };
  };
  S.teamRetain = function (state) {
    var t = S.teamEnsure(state);
    if (num(state.cash, 0) < D.TEAM.retainCost) return { ok: false, msg: '现金不足，留人需 ' + fmtMoney(D.TEAM.retainCost) };
    state.cash -= D.TEAM.retainCost;
    t.retainUntil = state.day + D.TEAM.retainDays;
    S.pushNews(state, '🛡️ 发放股权激励与留人奖金，180 天内骨干不会被友商挖走。', 'good');
    return { ok: true, msg: '留人计划已生效', cost: D.TEAM.retainCost };
  };
  S.teamPoachTick = function (state) {
    var t = S.teamEnsure(state);
    if (!t.stars.length || state.day <= t.retainUntil) return { ok: false, msg: '当前没有可被挖走的骨干或处于保护期' };
    if (hashNoise(state, 77) >= D.TEAM.poachChance) return { ok: false, msg: '本次未发生挖角' };
    var star = t.stars.shift();
    var role = star.role;
    t.skill[role] = Math.max(1, num(t.skill[role], 1) - 1);
    t.lastPoachDay = state.day;
    state.stats.poached = (state.stats.poached || 0) + 1;
    var r = roleById(role);
    S.pushNews(state, '📉 骨干被挖角：友商高薪挖走了你的「' + star.name + '」，'
      + (r ? r.name : role) + '技能等级下降。', 'bad');
    return { ok: true, star: star };
  };
  S.teamInfo = function (state) {
    var t = S.teamEnsure(state);
    var eff = S.teamEffective(state);
    return {
      eff: eff, speed: S.teamRdSpeed(state), success: S.teamRdSuccess(state),
      designBonus: S.teamDesignBonus(state), supplyMult: S.teamSupplyMult(state),
      salaryDaily: S.teamSalaryDaily(state), salaryMonth: S.teamSalaryDaily(state) * 30,
      stars: t.stars, retainDaysLeft: Math.max(0, t.retainUntil - state.day),
      roles: D.TEAM.roles.map(function (r) {
        var skill = Math.round(num(t.skill[r.id], 1));
        var hasStar = t.stars.some(function (s) { return s.role === r.id; });
        return {
          id: r.id, name: r.name, desc: r.desc, count: t[r.id], skill: skill,
          maxSkill: D.TEAM.maxSkill, eff: eff[r.id], salary: r.salary,
          hireCost: r.hireCost, trainCost: D.TEAM.trainBaseCost * skill,
          trainMaxed: skill >= D.TEAM.maxSkill, star: hasStar, starName: r.starName
        };
      }),
      teamMax: D.TEAM.teamMax
    };
  };

  /* ---------------- 10. 名人堂与传承 ---------------- */
  S.hallEnsure = function (hall) {
    hall = hall || {};
    if (!Array.isArray(hall.runs)) hall.runs = [];
    if (!hall.best || typeof hall.best !== 'object') hall.best = null;
    if (!Array.isArray(hall.unlockedTemplates)) hall.unlockedTemplates = [];
    return hall;
  };
  S.hallArchive = function (state) {
    var tech = S.techEnsure(state);
    var products = state.products || [];
    var ratingSum = 0, ratingWeight = 0;
    products.forEach(function (p) {
      var w = Math.max(1, num(p.sold, 0));
      ratingSum += num(p.rating, 60) * w;
      ratingWeight += w;
    });
    var weightedRating = ratingWeight > 0 ? ratingSum / ratingWeight : num(state.brand, 60);
    var share = Math.round(clamp((num(state.stats.bestShare, 0) / 0.20) * 100, 0, 100));
    var profit = Math.round(clamp(Math.max(0, num(state.stats.profit, 0)) / 5e9 * 100, 0, 100));
    var innovation = Math.round(clamp(
      S.breakthroughCount(state) * 12
      + num(tech.total != null ? tech.total : tech.pts, 0) * 1.5
      + (tech.unlocked || []).length * 4
      + num(state.stats.launched, 0) * 1.5, 0, 100));
    var rating = Math.round(clamp((weightedRating - 50) * 2.2, 0, 100));
    var dims = { share: share, profit: profit, innovation: innovation, rating: rating };
    var total = Math.round(share * 0.25 + profit * 0.30 + innovation * 0.25 + rating * 0.20);
    var grade = total >= 85 ? 'S' : total >= 70 ? 'A' : total >= 55 ? 'B' : total >= 40 ? 'C' : 'D';
    return {
      day: state.day, date: S.dateString(state.day), year: state.year,
      brandName: state.brandName || '', brand: r1(state.brand),
      units: Math.round(num(state.stats.units, 0)),
      revenue: Math.round(num(state.stats.revenue, 0)),
      profit: Math.round(num(state.stats.profit, 0)),
      launched: num(state.stats.launched, 0),
      bestShare: num(state.stats.bestShare, 0),
      techTotal: num(tech.total != null ? tech.total : tech.pts, 0),
      techUnlocked: (tech.unlocked || []).length,
      breakthr: S.breakthroughCount(state),
      dims: dims, total: total, grade: grade, finished: !!state.finished,
      custom: !!state.sandboxCustom,
      metrics: { share: share, profit: profit, innovation: innovation, rating: rating }
    };
  };
  S.hallRecord = function (hall, archive) {
    hall = S.hallEnsure(hall);
    if (archive && archive.custom) return hall;
    archive.recDay = archive.recDay || Date.now();
    hall.runs.unshift(archive);
    if (hall.runs.length > D.LEGACY_CFG.maxRuns) hall.runs.length = D.LEGACY_CFG.maxRuns;
    if (!hall.best || archive.total > hall.best.total) hall.best = archive;
    var eligible = [];
    D.START_TEMPLATES.forEach(function (tpl) {
      var best = hall.best;
      if (best && tpl.needGrade.indexOf(best.grade) >= 0
        && num(best.dims[tpl.needMetric], 0) >= tpl.needMin) {
        eligible.push(tpl.id);
      }
    });
    eligible.forEach(function (id) {
      if (hall.unlockedTemplates.indexOf(id) < 0) hall.unlockedTemplates.push(id);
    });
    return hall;
  };
  S.hallUnlockedTemplates = function (hall) {
    hall = S.hallEnsure(hall);
    return D.START_TEMPLATES.filter(function (t) { return hall.unlockedTemplates.indexOf(t.id) >= 0; });
  };
  S.hallTechCarry = function (state) {
    var tech = S.techEnsure(state);
    var total = num(tech.total != null ? tech.total : tech.pts, 0);
    return Math.min(D.LEGACY_CFG.techCarryMax, Math.floor(total * D.LEGACY_CFG.techCarryPct));
  };
  function applyCommunityBonus(state, bonus) {
    var c = S.communityEnsure(state);
    if (bonus.communityLv) {
      c.level = Math.max(c.level, bonus.communityLv);
      if (c.members < 3000) c.members = 3000;
      if (bonus.loyalty && !(c.loyalty > 0)) c.loyalty = Math.max(c.loyalty, bonus.loyalty);
    }
  }
  function applyStartBonus(state, b, applied, label) {
    if (!b) return;
    if (b.brand) state.brand = clamp(num(state.brand, 0) + b.brand, 1, 100);
    if (b.launchRating) state.legacyLaunchRating = num(state.legacyLaunchRating, 0) + b.launchRating;
    if (b.techPts) {
      var tech = S.techEnsure(state);
      tech.pts += b.techPts; tech.total += b.techPts;
    }
    if (b.successAdd) state.successAdd = num(state.successAdd, 0) + b.successAdd;
    if (b.supplyEase) state.supply.easeBonus = clamp(num(state.supply.easeBonus, 0) + b.supplyEase, 0, 0.6);
    if (b.supplyCost) state.supply.costBonus = clamp(num(state.supply.costBonus, 0) + b.supplyCost, 0, 0.15);
    if (b.cash) state.cash = num(state.cash, 0) + b.cash;
    if (b.capacity) state.capacity = num(state.capacity, 0) + b.capacity;
    if (b.communityLv) applyCommunityBonus(state, b);
    if (b.eng) state.team.eng += b.eng;
    if (b.dualChip) state.supply.dual.chip = true;
    if (label) applied.push(label);
  }
  S.applyLegacy = function (state, legacy) {
    legacy = legacy || {};
    S.ensureRound3(state);
    var applied = [];
    if (legacy.techCarry) {
      var n = S.hallTechCarry(state);
      if (n > 0) {
        S.techEnsure(state).pts += n;
        applied.push('技术传承 +' + n + ' 点');
      }
    }
    var legacyDef = null;
    D.LEGACIES.forEach(function (x) { if (x.id === legacy.legacyId) legacyDef = x; });
    if (legacyDef) {
      applyStartBonus(state, legacyDef.bonus, applied, '品牌遗产：' + legacyDef.name);
    }
    var tpl = null;
    D.START_TEMPLATES.forEach(function (x) { if (x.id === legacy.templateId) tpl = x; });
    if (tpl) {
      applyStartBonus(state, tpl.bonus, applied, '开局模板：' + tpl.name);
    }
    state.legacy = {
      techCarry: !!legacy.techCarry,
      legacyId: legacy.legacyId || null,
      templateId: legacy.templateId || null,
      applied: applied
    };
    return { ok: true, applied: applied };
  };
  S.round3DailyTick = function (state) {
    S.supplyContractTick(state);
    S.communityDailyTick(state);
  };

  /* ======================================================================
   * 拓展系统：运营商 / 门店 / 自研SoC / 联名 / 控价 / 翻新 / 股东回报 / 大事记 / 沙盒
   * ====================================================================== */
  function xpFind(list, id) {
    var arr = list || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }
  S.expandEnsure = function (state) {
    if (!state) return null;
    if (!state.expand || typeof state.expand !== 'object') state.expand = {};
    var ex = state.expand;
    if (!ex.carrier || typeof ex.carrier !== 'object') ex.carrier = { contract: null, done: 0, breach: 0 };
    if (!ex.stores || typeof ex.stores !== 'object') ex.stores = { flagship: 0, standard: 0, town: 0 };
    if (!ex.soc || typeof ex.soc !== 'object') ex.soc = { status: 'idle', gen: 0, startDay: 0, doneDay: 0, nextDay: 0 };
    if (!ex.cobrand || typeof ex.cobrand !== 'object') ex.cobrand = { camera: null, audio: null };
    if (!ex.priceCtrl) ex.priceCtrl = 'balanced';
    if (!ex.refurb || typeof ex.refurb !== 'object') ex.refurb = { on: false, level: 1, totalUnits: 0, totalProfit: 0 };
    if (!ex.sh || typeof ex.sh !== 'object') ex.sh = { guidance: 'steady', lastQuarter: null, dividends: 0, buybacks: 0, evals: [] };
    if (!Array.isArray(ex.timeline)) ex.timeline = [];
    if (!Array.isArray(ex.sh.evals)) ex.sh.evals = [];
    if (!state.stats) state.stats = {};
    ['expandRev', 'expandCost', 'expandProfit', 'carrierUnits', 'refurbUnits'].forEach(function (k) {
      if (!isFinite(Number(state.stats[k]))) state.stats[k] = 0;
    });
    return ex;
  };
  S.expandLog = function (state, text, kind) {
    var ex = S.expandEnsure(state), cfg = D.EXPAND || {};
    ex.timeline.push({ d: state.day || 0, date: S.dateString(state.day || 0), text: String(text), k: kind || 'info' });
    var max = (cfg.REPORT && cfg.REPORT.maxTimeline) || 80;
    if (ex.timeline.length > max) ex.timeline.shift();
  };
  S.expandApplySandbox = function (state, sb) {
    S.expandEnsure(state);
    state.sandboxCustom = true;
    var valid = function (list, def, id) {
      for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return id;
      return def;
    };
    var cfg = sb || {};
    state.rivalAggr = valid(D.RIVAL_AGGR_MODES, state.rivalAggr || 'std', cfg.rivalAggr);
    state.eventMode = valid(D.EVENT_MODES, state.eventMode || 'std', cfg.eventMode);
    state.shockMode = valid(D.SHOCK_MODES, state.shockMode || 'std', cfg.shockMode);
    state.demandMode = valid(D.DEMAND_MODES, state.demandMode || 'normal', cfg.demandMode);
    var rd = clamp(Number(cfg.rdSpeed) || 1, 0.4, 2);
    var gr = clamp(Number(cfg.growth) || 1, 0.4, 2);
    state.rdCostMult = (state.rdCostMult || 1) / rd;
    state.growthMult = (state.growthMult || 1) * gr;
    state.sandboxCfg = { rivalAggr: state.rivalAggr, eventMode: state.eventMode, shockMode: state.shockMode, demandMode: state.demandMode, rdSpeed: rd, growth: gr };
    S.expandLog(state, '自定义沙盒开局：对手 ' + state.rivalAggr + ' / 事件 ' + state.eventMode + ' / 波动 ' + state.shockMode + ' / 需求 ' + state.demandMode + ' / 研发×' + rd + ' / 成长×' + gr, 'info');
    S.pushNews(state, '本局启用自定义沙盒参数，成绩带沙盒标记、不进入标准名人堂。', 'info');
  };
  S.expandDemandMult = function (state, regionId) {
    var ex = S.expandEnsure(state), cfg = D.EXPAND || {};
    var mult = 1;
    var sm = 0;
    ((cfg.STORES && cfg.STORES.tiers) || []).forEach(function (t) {
      sm += (Number(ex.stores[t.id]) || 0) * t.demandPct;
    });
    mult *= 1 + Math.min((cfg.STORES && cfg.STORES.demandCap) || 0.28, sm);
    ((cfg.COBRAND && cfg.COBRAND.items) || []).forEach(function (it) {
      if (ex.cobrand[it.id] && state.day < ex.cobrand[it.id]) mult *= 1 + it.demandPct;
    });
    var pc = xpFind(cfg.PRICE_CTRL && cfg.PRICE_CTRL.modes, ex.priceCtrl);
    if (pc) mult *= pc.demandMult || 1;
    if (ex.refurb.on) mult *= 1 - 0.006 * clamp(ex.refurb.level || 1, 1, 3);
    return mult;
  };
  S.expandMods = function (state) {
    var ex = S.expandEnsure(state), cfg = D.EXPAND || {};
    var out = { perfMult: 1, camMult: 1, bomMult: 1, designAdd: 0, buzzMult: 1 };
    if (ex.soc.status === 'done' && ex.soc.gen > 0) {
      var socCfg = cfg.SOC || {};
      out.perfMult *= 1 + (socCfg.perfGain || 0.10) * ex.soc.gen;
      out.bomMult *= Math.pow(1 - (socCfg.bomCut || 0.05), ex.soc.gen);
    }
    ((cfg.COBRAND && cfg.COBRAND.items) || []).forEach(function (it) {
      if (ex.cobrand[it.id] && state.day < ex.cobrand[it.id]) {
        out.camMult *= 1 + (it.camBoost || 0);
        out.designAdd += it.designAdd || 0;
        out.buzzMult *= it.buzzMult || 1;
      }
    });
    return out;
  };
  S.expandTick = function (state, totalSales) {
    var ex = S.expandEnsure(state), cfg = D.EXPAND || {};
    var res = { revenue: 0, cost: 0, units: 0, carrierUnits: 0 };
    if (!state.expand) return res;
    // 联名到期
    ((cfg.COBRAND && cfg.COBRAND.items) || []).forEach(function (it) {
      var until = ex.cobrand[it.id];
      if (until && state.day >= until) {
        ex.cobrand[it.id] = null;
        S.pushNews(state, it.name + '合约到期，后续机型不再享受联名加成。', 'info');
        S.expandLog(state, it.name + '合约到期', 'info');
      }
    });
    // 门店租金与品牌日增
    var brandAdd = 0;
    ((cfg.STORES && cfg.STORES.tiers) || []).forEach(function (t) {
      var n = Number(ex.stores[t.id]) || 0;
      if (n > 0) {
        res.cost += n * t.rentDaily;
        brandAdd += n * t.brandDaily;
      }
    });
    var pc = xpFind(cfg.PRICE_CTRL && cfg.PRICE_CTRL.modes, ex.priceCtrl);
    if (pc) brandAdd += pc.brandDaily || 0;
    ((cfg.COBRAND && cfg.COBRAND.items) || []).forEach(function (it) {
      if (ex.cobrand[it.id] && state.day < ex.cobrand[it.id]) brandAdd += it.brandDaily || 0;
    });
    if (brandAdd) state.brand = clamp((state.brand || 0) + brandAdd, 1, 100);
    // 自研 SoC 流片完成判定
    var socCfg = cfg.SOC || {};
    if (ex.soc.status === 'running' && state.day >= ex.soc.doneDay) {
      var prob = (socCfg.yieldBase || 0.72) + clamp((state.brand || 0) / 250, 0, 0.15) + Math.max(0, (ex.soc.gen || 0) - (ex.soc.attemptGen || ex.soc.gen || 0)) * 0;
      var ok = hashNoise(state, 77) < prob;
      if (ok) {
        ex.soc.status = 'done';
        ex.soc.gen = (ex.soc.gen || 0) + 1;
        S.pushNews(state, '自研 SoC 流片成功：第 ' + ex.soc.gen + ' 代芯片量产，后续新机性能 +' + Math.round((socCfg.perfGain || 0.10) * 100) + '%、BOM -' + Math.round((socCfg.bomCut || 0.05) * 100) + '%。', 'good');
        S.expandLog(state, '自研 SoC 第 ' + ex.soc.gen + ' 代流片成功', 'good');
      } else {
        ex.soc.status = 'idle';
        ex.soc.nextDay = state.day + (socCfg.failPenaltyDays || 45);
        S.pushNews(state, '自研 SoC 流片失败：良率未达标，项目暂缓并可重新投片。', 'bad');
        S.expandLog(state, '自研 SoC 流片失败', 'bad');
      }
    }
    // 运营商集采合约交付
    var ct = ex.carrier.contract;
    if (ct) {
      var p = null;
      (state.products || []).forEach(function (x) { if (x && x.id === ct.pid) p = x; });
      if (!p) {
        ex.carrier.contract = null;
        S.expandLog(state, '集采合约对应机型已不存在，合约终止', 'bad');
      } else {
        var daysLeft = Math.max(1, ct.daysLeft);
        var quota = Math.min(ct.remain, Math.ceil(ct.remain / daysLeft));
        var r = S.sellInto(state, p, quota);
        var got = r.units || 0;
        res.revenue += got * ct.price;
        res.units += got;
        res.carrierUnits += got;
        if (p.skus && p.skus.length) p.stock = p.skus.reduce(function (a, s) { return a + (s.stock || 0); }, 0);
        state.stats.carrierUnits = (state.stats.carrierUnits || 0) + got;
        ex.carrier.done = (ex.carrier.done || 0) + got;
        ct.remain = Math.max(0, ct.remain - got);
        ct.daysLeft--;
        var shortfall = Math.max(0, quota - got);
        if (shortfall > quota * 0.1) {
          var pen = shortfall * ct.price * (cfg.CARRIER ? cfg.CARRIER.breachMult : 0.35);
          res.cost += pen;
          ex.carrier.breach = (ex.carrier.breach || 0) + pen;
          state.brand = clamp((state.brand || 0) - 0.15, 1, 100);
        }
        if (ct.remain <= 0.5) {
          S.pushNews(state, '运营商集采合约完成交付：累计 ' + fmtUnits(ct.units) + ' 台，合约价 ¥' + Math.round(ct.price) + '。', 'good');
          S.expandLog(state, '完成集采交付 ' + fmtUnits(ct.units) + ' 台', 'good');
          ex.carrier.contract = null;
        } else if (ct.daysLeft <= 0) {
          var remPen = ct.remain * ct.price * (cfg.CARRIER ? cfg.CARRIER.breachMult : 0.35);
          res.cost += remPen;
          ex.carrier.breach = (ex.carrier.breach || 0) + remPen;
          state.brand = clamp((state.brand || 0) - 1.0, 1, 100);
          S.pushNews(state, '集采合约到期未交付完：剩余 ' + fmtUnits(ct.remain) + ' 台，支付违约金 ' + fmtMoney(remPen) + '。', 'bad');
          S.expandLog(state, '集采合约违约，赔付 ' + fmtMoney(remPen), 'bad');
          ex.carrier.contract = null;
        }
      }
    }
    // 二手回收翻新与拆件
    var rf = ex.refurb;
    if (rf.on) {
      var raw = (state.tradein && state.tradein.todayUnits) || 0;
      var lv = intClamp(rf.level, 1, 3, 1);
      var rr = ((cfg.REFURB && cfg.REFURB.rates) || { 1: 0.35, 2: 0.50, 3: 0.62 })[lv] || 0.35;
      var cu = Math.floor(raw * rr);
      if (cu > 0) {
        var rp = S.refPrice(state.year) || 800;
        var rev = cu * rp * (0.26 + 0.04 * lv);
        var cost = cu * rp * (0.20 + 0.025 * lv);
        res.revenue += rev;
        res.cost += cost;
        res.units += cu;
        rf.totalUnits = (rf.totalUnits || 0) + cu;
        rf.totalProfit = (rf.totalProfit || 0) + (rev - cost);
        state.stats.refurbUnits = (state.stats.refurbUnits || 0) + cu;
      }
    }
    // 上市后业绩指引：每季度评估一次
    if (state.ipo) {
      var qKey = state.year * 4 + Math.floor((state.month - 1) / 3);
      if (ex.sh.lastQuarter == null) ex.sh.lastQuarter = qKey;
      else if (qKey !== ex.sh.lastQuarter) {
        ex.sh.lastQuarter = qKey;
        var hist = state.history || [], n = hist.length;
        var cur = 0, prev = 0;
        for (var i = Math.max(0, n - 90); i < n; i++) cur += num(hist[i].rev, 0);
        for (var j = Math.max(0, n - 180); j < Math.max(0, n - 90); j++) prev += num(hist[j].rev, 0);
        if (cur > 0 && prev > 0) {
          var g = (cur - prev) / prev;
          var gd = xpFind(cfg.SHAREHOLDER && cfg.SHAREHOLDER.guidances, ex.sh.guidance);
          var target = gd ? gd.minGrowth : 0.03;
          var beat = g >= target;
          var ip = state.ipo;
          var lift = beat ? 1.05 : 0.94;
          ip.price = Math.max(0.5, Math.round((ip.price || 1) * lift * 100) / 100);
          ip.marketCap = Math.round(ip.price * (ip.shares || 1));
          ip.sentiment = clamp((ip.sentiment || 1) + (beat ? 0.08 : -0.08), 0.6, 1.6);
          ex.sh.evals.unshift({ d: state.day, date: S.dateString(state.day), g: g, target: target, beat: beat, guidance: ex.sh.guidance });
          if (ex.sh.evals.length > 8) ex.sh.evals.length = 8;
          S.pushNews(state, (beat ? '📈' : '📉') + '业绩指引' + (beat ? '达标' : '未达标') + '：季度营收环比 ' +
            (g >= 0 ? '+' : '') + (g * 100).toFixed(1) + '%（指引目标 ' + (target * 100).toFixed(0) + '%），股价 ' + ip.price + ' 元。', beat ? 'good' : 'bad');
          S.expandLog(state, '业绩指引' + (beat ? '达标' : '未达标') + '（环比 ' + (g * 100).toFixed(1) + '%）', beat ? 'good' : 'bad');
        }
      }
    }
    state.stats.expandRev = (state.stats.expandRev || 0) + res.revenue;
    state.stats.expandCost = (state.stats.expandCost || 0) + res.cost;
    state.stats.expandProfit = (state.stats.expandProfit || 0) + (res.revenue - res.cost);
    return res;
  };
  S.expandCarrierSign = function (state, planId, productId) {
    var ex = S.expandEnsure(state), cfg = D.EXPAND || {};
    if (ex.carrier.contract) return { ok: false, msg: '已有进行中的集采合约' };
    var plan = xpFind(cfg.CARRIER && cfg.CARRIER.plans, planId);
    if (!plan) return { ok: false, msg: '标包不存在' };
    if (state.year < (plan.reqYear || 2010)) return { ok: false, msg: '尚未到该标包开放年份' };
    if ((state.brand || 0) < plan.reqBrand) return { ok: false, msg: '品牌值不足 ' + plan.reqBrand };
    var p = null;
    (state.products || []).forEach(function (x) { if (x && x.id === productId) p = x; });
    if (!p) return { ok: false, msg: '请选择一款在售机型' };
    var price = Math.max(1, Math.round((p.price || 0) * plan.discount) - 1);
    ex.carrier.contract = {
      planId: plan.id, planName: plan.name, pid: p.id, pname: p.name,
      discount: plan.discount, price: price, units: plan.units, remain: plan.units,
      days: plan.days, daysLeft: plan.days
    };
    S.pushNews(state, '签署运营商集采「' + plan.name + '」：' + p.name + ' 合约价 ¥' + Math.round(price) + '，共 ' + fmtUnits(plan.units) + ' 台 / ' + plan.days + ' 天。', 'good');
    S.expandLog(state, '签署运营商集采「' + plan.name + '」', 'good');
    return { ok: true, msg: '已签署集采合约' };
  };
  S.expandStoreChange = function (state, tierId, delta) {
    var ex = S.expandEnsure(state), cfg = D.EXPAND || {};
    var tier = xpFind(cfg.STORES && cfg.STORES.tiers, tierId);
    if (!tier) return { ok: false, msg: '门店类型不存在' };
    var cur = Number(ex.stores[tierId]) || 0;
    if (delta > 0) {
      if (cur >= tier.cap) return { ok: false, msg: tier.name + '已达上限 ' + tier.cap + ' 家' };
      if ((state.cash || 0) < tier.cost) return { ok: false, msg: '现金不足，开店需要 ' + fmtMoney(tier.cost) };
      state.cash -= tier.cost;
      ex.stores[tierId] = cur + 1;
      S.expandLog(state, '新开' + tier.name + ' 1 家（累计 ' + (cur + 1) + ' 家）', 'good');
      return { ok: true, msg: '已开设' + tier.name, cost: tier.cost };
    }
    if (delta < 0) {
      if (cur <= 0) return { ok: false, msg: '没有可关闭的门店' };
      ex.stores[tierId] = cur - 1;
      S.expandLog(state, '关闭' + tier.name + ' 1 家（剩余 ' + (cur - 1) + ' 家）', 'info');
      return { ok: true, msg: '已关闭 1 家' + tier.name };
    }
    return { ok: false, msg: '无效操作' };
  };
  S.expandSocStart = function (state) {
    var ex = S.expandEnsure(state), cfg = D.EXPAND || {}, soc = cfg.SOC || {};
    if (state.year < (soc.minYear || 2014)) return { ok: false, msg: '到 ' + (soc.minYear || 2014) + ' 年才能投片自研 SoC' };
    if (ex.soc.status === 'running') return { ok: false, msg: '流片进行中，剩余 ' + Math.max(0, ex.soc.doneDay - state.day) + ' 天' };
    if (ex.soc.gen >= (soc.maxGen || 3)) return { ok: false, msg: '自研 SoC 已迭代到最高代数' };
    if (state.day < (ex.soc.nextDay || 0)) return { ok: false, msg: '流片失败冷却中，还需 ' + (ex.soc.nextDay - state.day) + ' 天' };
    var cost = Math.round((soc.cost || 1.5e8) * (1 + ex.soc.gen * 0.6));
    if ((state.cash || 0) < cost) return { ok: false, msg: '现金不足，投片需要 ' + fmtMoney(cost) };
    state.cash -= cost;
    ex.soc.status = 'running';
    ex.soc.startDay = state.day;
    ex.soc.doneDay = state.day + (soc.days || 150);
    ex.soc.attemptGen = ex.soc.gen;
    S.pushNews(state, '自研 SoC 第 ' + (ex.soc.gen + 1) + ' 代投片：投入 ' + fmtMoney(cost) + '，预计 ' + (soc.days || 150) + ' 天后验证。', 'info');
    S.expandLog(state, '启动自研 SoC 第 ' + (ex.soc.gen + 1) + ' 代流片（' + fmtMoney(cost) + '）', 'info');
    return { ok: true, msg: '已投片，' + (soc.days || 150) + ' 天后见分晓', cost: cost };
  };
  S.expandSocCost = function (state) {
    var soc = (D.EXPAND && D.EXPAND.SOC) || {};
    var ex = S.expandEnsure(state);
    return Math.round((soc.cost || 1.5e8) * (1 + (ex.soc.gen || 0) * 0.6));
  };
  S.expandCobrandSign = function (state, id) {
    var ex = S.expandEnsure(state), cfg = D.EXPAND || {};
    var it = xpFind(cfg.COBRAND && cfg.COBRAND.items, id);
    if (!it) return { ok: false, msg: '联名项目不存在' };
    if (ex.cobrand[id] && state.day < ex.cobrand[id]) return { ok: false, msg: '该联名仍在合约期内' };
    if ((state.cash || 0) < it.cost) return { ok: false, msg: '现金不足，联名需要 ' + fmtMoney(it.cost) };
    state.cash -= it.cost;
    ex.cobrand[id] = state.day + it.days;
    S.pushNews(state, '签约' + it.name + '：投入 ' + fmtMoney(it.cost) + '，' + it.days + ' 天内新机享受联名加成。', 'good');
    S.expandLog(state, '签约' + it.name + '（' + it.days + ' 天）', 'good');
    return { ok: true, msg: '联名已生效', cost: it.cost };
  };
  S.expandSetPriceCtrl = function (state, mode) {
    var ex = S.expandEnsure(state), cfg = D.EXPAND || {};
    var m = xpFind(cfg.PRICE_CTRL && cfg.PRICE_CTRL.modes, mode);
    if (!m) return { ok: false, msg: '控价模式不存在' };
    if (ex.priceCtrl === mode) return { ok: true, msg: '当前已是「' + m.name + '」' };
    ex.priceCtrl = mode;
    S.pushNews(state, '渠道控价策略切换为「' + m.name + '」：' + m.desc + '。', 'info');
    S.expandLog(state, '渠道控价改为「' + m.name + '」', 'info');
    return { ok: true, msg: '已切换为' + m.name };
  };
  S.expandRefurbToggle = function (state, on) {
    var ex = S.expandEnsure(state);
    ex.refurb.on = !!on;
    S.pushNews(state, ex.refurb.on ? '二手回收翻新业务已开启：回收旧机拆件翻新，按等级产生加工收益。' : '二手回收翻新业务已暂停。', ex.refurb.on ? 'good' : 'info');
    S.expandLog(state, ex.refurb.on ? '开启二手回收翻新' : '暂停二手回收翻新', 'info');
    return { ok: true, msg: ex.refurb.on ? '翻新业务已开启' : '翻新业务已暂停' };
  };
  S.expandRefurbUp = function (state) {
    var ex = S.expandEnsure(state), cfg = D.EXPAND || {};
    var rf = ex.refurb, maxLv = (cfg.REFURB && cfg.REFURB.maxLevel) || 3;
    if (rf.level >= maxLv) return { ok: false, msg: '翻新产线已满级' };
    var cost = (cfg.REFURB && cfg.REFURB.upCosts && cfg.REFURB.upCosts[rf.level]) || 0;
    if ((state.cash || 0) < cost) return { ok: false, msg: '现金不足，升级需要 ' + fmtMoney(cost) };
    state.cash -= cost;
    rf.level = (rf.level || 1) + 1;
    S.pushNews(state, '回收翻新产线升级至 Lv.' + rf.level + '：旧机回收加工比例提升。', 'good');
    S.expandLog(state, '翻新产线升级至 Lv.' + rf.level + '（' + fmtMoney(cost) + '）', 'good');
    return { ok: true, msg: '翻新产线已升至 Lv.' + rf.level, cost: cost };
  };
  S.expandSetGuidance = function (state, id) {
    var ex = S.expandEnsure(state), cfg = D.EXPAND || {};
    var g = xpFind(cfg.SHAREHOLDER && cfg.SHAREHOLDER.guidances, id);
    if (!g) return { ok: false, msg: '指引档位不存在' };
    ex.sh.guidance = id;
    S.pushNews(state, '业绩指引调整为「' + g.name + '」：' + g.desc + '。', 'info');
    S.expandLog(state, '业绩指引改为「' + g.name + '」', 'info');
    return { ok: true, msg: '指引已调整为' + g.name };
  };
  S.expandDividend = function (state) {
    var ex = S.expandEnsure(state), cfg = (D.EXPAND && D.EXPAND.SHAREHOLDER) || {};
    var p = state.ipo;
    if (!p) return { ok: false, msg: '尚未上市' };
    var amount = Math.min((state.cash || 0) * (cfg.dividendCashPct || 0.10), (p.marketCap || 0) * (cfg.dividendCapPct || 0.02));
    if (!(amount > 1e5)) return { ok: false, msg: '可分配现金不足' };
    state.cash -= amount;
    p.price = Math.max(0.5, Math.round((p.price || 1) * (1 + (cfg.dividendLift || 0.025)) * 100) / 100);
    p.marketCap = Math.round(p.price * (p.shares || 1));
    p.sentiment = clamp((p.sentiment || 1) + 0.05, 0.6, 1.6);
    ex.sh.dividends = (ex.sh.dividends || 0) + amount;
    S.pushNews(state, '现金分红 ' + fmtMoney(amount) + '：股东回报提升，股价 ' + p.price + ' 元。', 'good');
    S.expandLog(state, '现金分红 ' + fmtMoney(amount), 'good');
    return { ok: true, msg: '已派发分红 ' + fmtMoney(amount), amount: amount };
  };
  S.expandBuyback = function (state) {
    var ex = S.expandEnsure(state), cfg = (D.EXPAND && D.EXPAND.SHAREHOLDER) || {};
    var p = state.ipo;
    if (!p) return { ok: false, msg: '尚未上市' };
    var amount = Math.min((state.cash || 0) * (cfg.buybackCashPct || 0.08), cfg.buybackMax || 5e8);
    if (!(amount > 1e5)) return { ok: false, msg: '可动用现金不足' };
    state.cash -= amount;
    p.price = Math.max(0.5, Math.round((p.price || 1) * (1 + (cfg.buybackLift || 0.035)) * 100) / 100);
    p.marketCap = Math.round(p.price * (p.shares || 1));
    p.sentiment = clamp((p.sentiment || 1) + 0.06, 0.6, 1.6);
    ex.sh.buybacks = (ex.sh.buybacks || 0) + amount;
    S.pushNews(state, '股份回购 ' + fmtMoney(amount) + '：提振市场信心，股价 ' + p.price + ' 元。', 'good');
    S.expandLog(state, '股份回购 ' + fmtMoney(amount), 'good');
    return { ok: true, msg: '已完成回购 ' + fmtMoney(amount), amount: amount };
  };
  S.expandReportData = function (state) {
    S.expandEnsure(state);
    var arch = S.hallArchive(state);
    var ex = state.expand;
    var tl = ex.timeline.slice(-12).reverse();
    var activeNames = (state.products || []).slice(-3).map(function (p) { return p.name; });
    return {
      brandName: state.brandName || '品牌', date: S.dateString(state.day), day: state.day,
      year: state.year, grade: arch.grade, total: arch.total, dims: arch.dims,
      brand: r1(state.brand), cash: Math.round(state.cash), units: Math.round(state.stats.units || 0),
      revenue: Math.round(state.stats.revenue || 0), profit: Math.round(state.stats.profit || 0),
      launched: state.stats.launched || 0, ipo: !!state.ipo,
      custom: !!state.sandboxCustom, timeline: tl, products: activeNames,
      expandProfit: Math.round((state.stats.expandProfit || 0))
    };
  };

})(typeof window !== 'undefined' ? window : globalThis);
