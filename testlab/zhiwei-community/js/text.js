/* 知未社区 · 本地文本引擎（离线保底版）
   输入：机型结构化参数 + 同价位友商库 + 当前存档；输出：一整期社区战报的文本。
   设计：先算话题点（真实参数差异）→ 按人设 × 句式 × 槽位组合生成 → 同周同机型结果固定（种子随机）、互不重复。 */
(function (root) {
  var ARCH = root.ZW_ARCH || (typeof require === 'function' ? require('./data-archives.js') && root.ZW_ARCH : null);
  if (!ARCH && typeof require === 'function') { require('./data-archives.js'); ARCH = root.ZW_ARCH; }
  function E() { if (!root.ZW_ENGINE && typeof require === 'function') require('./engine.js'); return root.ZW_ENGINE; }

  // ---------- 随机 ----------
  function hashStr(s) {
    var h = 2166136261 >>> 0;
    s = String(s);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    var a = (typeof seed === 'number' ? seed : hashStr(seed)) >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(arr, R) { return arr[Math.floor(R() * arr.length) % arr.length]; }
  function shuffle(arr, R) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(R() * (i + 1)); var tmp = a[i]; a[i] = a[j]; a[j] = tmp; }
    return a;
  }
  function fill(tpl, map) {
    return String(tpl).replace(/\{(\w+)\}/g, function (m, k) { return map[k] != null ? map[k] : m; });
  }

  // ---------- 人设（pre/post 只在话题命中 focus 时使用，避免图文不符） ----------
  var PERSONAS = [
    { h: '老周', focus: ['battery', 'price', 'chip', 'charge'], pre: ['有一说一，', '讲真，', '说实话，'], post: ['，这个价我认', '，挺实在的', ''] },
    { h: '数码闲聊站', focus: ['chip', 'price', 'screen', 'preorder'], pre: ['蹲一个，', '消息来了：', ''], post: ['，后续我持续跟进', '，就看备货了', ''] },
    { h: '小白测评', focus: ['game', 'battery', 'screen', 'charge'], pre: ['等实测，', '看完参数，', ''], post: ['，回头实测见分晓', ''] },
    { h: '影像控阿凯', focus: ['camera', 'tele', 'screen'], pre: ['影像党表示，', '单看影像，', ''], post: ['，就看样张和算法了', ''] },
    { h: '游戏体验党', focus: ['game', 'chip', 'battery', 'refresh'], pre: ['游戏党关注的是，', ''], post: ['，散热别拖后腿就行', ''] },
    { h: '商务党Vivian', focus: ['battery', 'ip', 'weight', 'charge'], pre: ['出差党表示，', ''], post: ['，带出门省心', ''] },
    { h: '通勤党阿峰', focus: ['weight', 'battery', 'charge', 'price'], pre: ['通勤党路过，', ''], post: ['，单手操作没压力', ''] },
    { h: '影音党阿May', focus: ['screen', 'big', 'weight'], pre: ['追剧党表示，', ''], post: ['，看片体验应该不错', ''] },
    { h: '护眼党小林', focus: ['eye', 'screen'], pre: ['护眼党关注，', ''], post: ['，希望能给到位', ''] },
    { h: '小屏党阿哲', focus: ['compact', 'weight'], pre: ['小屏党关注，', ''], post: [''] },
    { h: '日常党小鹿', focus: ['design', 'price', 'weight'], pre: ['日常用的话，', ''], post: ['，日常够用就行', ''] },
    { h: '学生党大鹏', focus: ['price', 'battery', 'chip'], pre: ['学生党表示，', ''], post: ['，生活费有着落了', ''] },
    { h: '平板圈老周', focus: ['tablet', 'screen', 'battery'], pre: ['平板党说一句，', ''], post: ['，轻办公够用', ''] },
    { h: '折叠屏观察', focus: ['design', 'screen', 'weight', 'compact'], pre: ['形态党关注，', ''], post: [''] }
  ];

  // ---------- 话题点 ----------
  function collectTopics(m) {
    var P = Number(m.price) || 0;
    var cs = E().chipShort(m.chip);
    var slots = {
      name: m.name, chip: cs, pct: m.chipPct != null ? m.chipPct + '%' : cs,
      price: P, battery: m.battery, chargeW: m.chargeW, wirelessW: m.wirelessW,
      screenSize: m.screenSize, screenMat: m.screenMat, resolution: m.resolution, refresh: m.refresh,
      peakNit: m.peakNit, mainMP: m.mainMP, tele: m.tele, ip: m.ip, weight: m.weight,
      storage: m.storageStart, brand: m.brand, level: m.level
    };
    var T = [];
    function add(key, arr) { if (arr && arr.length) T.push({ key: key, tpls: arr, slots: slots, used: false }); }

    // 芯片
    if (m.chipPct != null) {
      var p = Number(m.chipPct);
      if (p >= 230) add('chip', ['{chip} 跑到 {pct}，放在 {price} 元档就是降维打击', '这芯片给得大方，{chip} {pct} 的性能这个价位少见', '{pct} 的 {chip}，性能党可以放心了']);
      else if (p >= 150) add('chip', ['{chip} {pct} 的性能，打游戏和日常都够用了', '同档位数一数二的 {chip}（{pct}），还要啥自行车', '{chip} {pct} 的输出，日常和中度游戏没问题']);
      else if (p >= 100) add('chip', ['{chip} {pct}，中规中矩的定位', '性能不算亮眼，{chip} {pct} 日常够用']);
      else add('chip', ['{chip} 只有 {pct}，性能党估计要先观望', '{chip} {pct}，这个价位也不能要求太多']);
    } else {
      add('chip', ['{chip} 的具体表现还得等实测']);
    }
    // 电池
    if (m.battery >= 6500) add('battery', ['{battery}mAh 的大电池，续航焦虑基本没了', '{battery}mAh，重度用两天感觉都行']);
    else if (m.battery >= 5500) add('battery', ['{battery}mAh 电池，一天一充稳稳的', '{battery}mAh 给得挺足，续航应该不会拖后腿']);
    else if (m.battery >= 5000) add('battery', ['{battery}mAh 主流偏上的水平，够用', '电池 {battery}mAh，中规中矩']);
    else add('battery', ['{battery}mAh 在现在有点偏小，重度用户要掂量', '电池只有 {battery}mAh，续航党可能不买账']);
    // 快充
    if (m.chargeW >= 120) add('charge', ['{chargeW}W 快充，回血速度应该是第一梯队', '{chargeW}W 有线，十几分钟就能充大半']);
    else if (m.chargeW >= 60) add('charge', ['{chargeW}W 快充，日常够快了']);
    else if (P >= 1500) add('charge', ['{chargeW}W 充电放在这个价位有点慢了']);
    // 无线充
    if (m.wirelessW > 0) add('wireless', ['支持 {wirelessW}W 无线充，这个价位算加分项']);
    else if (P >= 3500) add('wireless', ['没给无线充，旗舰价位稍微差点意思']);
    // 屏幕尺寸
    if (m.screenSize <= 6.3) add('compact', ['{screenSize} 英寸小屏，单手握持党狂喜', '现在小屏不多了，{screenSize} 寸这个尺寸很难得']);
    else if (m.screenSize >= 6.8) add('big', ['{screenSize} 英寸大屏，追剧打游戏视野舒服', '{screenSize} 寸大屏，看片是真爽']);
    else add('size', ['{screenSize} 英寸屏幕，大小刚好']);
    // 屏幕材质
    if (m.screenMat === 'OLED' && P < 2000) add('screen', ['不到 {price} 元还给 OLED，屏幕这块没抠门']);
    else if (m.screenMat === 'OLED') add('screen', ['OLED 屏，色彩和对比度不用担心', '{screenMat} 柔性直屏，观感在线']);
    else if (P >= 2500) add('screen', ['这个价位还在用 LCD，屏幕党可能会犹豫']);
    else add('screen', ['LCD 直屏，护眼党能接受']);
    // 分辨率
    if (/2K/i.test(m.resolution)) add('screen', ['{resolution} 分辨率，清晰度在线']);
    else if (/1\.5K/i.test(m.resolution)) add('screen', ['{resolution} 屏，这个价位清晰度够用']);
    // 刷新率
    if (m.refresh >= 165) add('refresh', ['{refresh}Hz 高刷，电竞党看着就舒服']);
    else if (m.refresh >= 144) add('refresh', ['{refresh}Hz 高刷，滑起来就是流畅']);
    // 亮度
    if (m.peakNit >= 4500) add('screen', ['峰值 {peakNit}nit，大太阳底下也看得清']);
    else if (m.peakNit >= 3500) add('screen', ['{peakNit}nit 峰值亮度，户外够用了']);
    // 主摄
    if (m.mainMP >= 200) add('camera', ['两亿像素主摄，细节党有的玩了', '{mainMP}MP 主摄，这规格放同档很能打']);
    else if (m.mainMP >= 50) add('camera', ['{mainMP}MP 主摄，日常拍照够用']);
    else if (P >= 2500) add('camera', ['{mainMP}MP 主摄放在这个价位有点保守']);
    // 长焦
    if (m.tele && m.tele !== '无') add('tele', ['带{tele}，拍远处终于不用硬裁了', '有{tele}这点很难得，这个价位不多见']);
    else if (P >= 2500) add('tele', ['没有长焦，拍远处只能靠裁切了']);
    // 重量
    if (m.weight <= 186) add('weight', ['{weight}g 的重量，拿在手里很轻', '{weight}g，轻薄这块是做到位了']);
    else if (m.weight <= 199) add('weight', ['{weight}g 的重量，手感应该不错']);
    else if (m.weight >= 225) add('weight', ['{weight}g 有点坠手，对手感敏感的建议去店里摸摸']);
    // 防护
    if (/6[89]/.test(String(m.ip))) add('ip', ['{ip} 防尘防水，日常泼溅不慌']);
    // 价格 / 性价比
    var vs = E().valueScore(m);
    if (vs >= 1.25) add('price', ['起售 {price}，这个配置只能说杀疯了', '价格出来我愣了下，{price} 给这些配置真敢定']);
    else if (vs >= 0.95) add('price', ['起售 {price}，定价还算有诚意', '{price} 这个起售价，不算贵']);
    else add('price', ['起售 {price}，配置是给到了，就看品牌认可度了']);
    // 起步存储
    if (m.storageStart >= 256) add('storage', ['{storage}GB 起步，这点比 128 起步的良心']);
    else if (P >= 2500) add('storage', ['{price} 元的机子还是 128GB 起步，稍微有点抠']);
    // 游戏
    if (m.chipPct != null && m.chipPct >= 150) add('game', ['{chip} 加 {refresh}Hz 屏，游戏党应该会关注', '打游戏这配置够了，就看散热调校了']);
    // 平板
    if (m.kind === 'tablet') add('tablet', ['平板这个配置，用来追剧和轻办公很合适', '这个尺寸的平板，带出门办公也不累赘']);
    // 护眼（通用）
    add('eye', ['就关心调光给得足不足，晚上看手机不少眼才是真的好']);
    // 设计/外观
    add('design', ['「{brand}」这一代的外观设计挺克制，不花哨才是耐看']);
    return T;
  }

  function flavour(per, text, R, focusHit) {
    var s = text;
    if (focusHit) {
      var pre = pick(per.pre || [''], R);
      var post = pick(per.post || [''], R);
      s = pre + s + post;
    }
    return s.replace(/[。，]$/, '') + '。';
  }

  // ---------- 评价区（24 条 = 18 体验 + 6 对比友商） ----------
  function buildReview(model, seed, R) {
    var T = collectTopics(model);
    var usedText = {};
    var items = [];
    var isTablet = model.kind === 'tablet';
    var isFold = /fold|flip|mix|折叠/i.test(model.name);
    var pool = PERSONAS.filter(function (p) {
      if (!isTablet && p.h === '平板圈老周') return false;
      if (!isFold && p.h === '折叠屏观察') return false;
      return true;
    });
    var usage = {};
    pool.forEach(function (p) { usage[p.h] = 0; });
    var tplUsed = {};
    function drawTpl(t) {
      var counts = t.tpls.map(function (tp) { return tplUsed[t.key + '|' + tp] || 0; });
      var min = Math.min.apply(null, counts);
      var cand = [];
      t.tpls.forEach(function (tp, i) { if (counts[i] === min) cand.push(tp); });
      var tp = pick(cand, R);
      tplUsed[t.key + '|' + tp] = (tplUsed[t.key + '|' + tp] || 0) + 1;
      return tp;
    }
    var guard = 0;
    while (items.length < 18 && guard < 3000) {
      guard++;
      // 选话题：优先还没用过的
      var cands = T.filter(function (t) { return !t.used; });
      if (!cands.length) { T.forEach(function (t) { t.used = false; }); cands = T.slice(); }
      var t = pick(cands, R); t.used = true;
      // 选人设：话题命中的、发言次数最少的优先
      var hits = pool.filter(function (p) { return p.focus.indexOf(t.key) >= 0; });
      var per, hit = false;
      if (hits.length) {
        var minUse = Math.min.apply(null, hits.map(function (p) { return usage[p.h]; }));
        var hitCands = hits.filter(function (p) { return usage[p.h] === minUse; });
        per = pick(hitCands, R); hit = true;
      } else {
        var minAll = Math.min.apply(null, pool.map(function (p) { return usage[p.h]; }));
        per = pick(pool.filter(function (p) { return usage[p.h] === minAll; }), R);
      }
      var tpl = drawTpl(t);
      var core = fill(tpl, t.slots);
      var text = flavour(per, core, R, hit);
      if (usedText[text]) { continue; }
      usedText[text] = 1;
      usage[per.h]++;
      items.push({ kind: '体验', handle: per.h, text: text });
    }
    // 对比友商 6 条
    var comps = E().compsFor(model, 6);
    comps.forEach(function (c, i) {
      var per = pool[(i * 3 + 1) % pool.length];
      var text = compLine(model, c, R, i);
      items.push({ kind: '对比友商', handle: per.h, text: text });
    });
    return {
      modelId: model.id, name: model.name, level: model.level,
      priceText: '¥' + model.price + ' 起 · ' + E().chipShort(model.chip) + (model.chipPct != null ? ' ' + model.chipPct + '%' : ''),
      items: items
    };
  }

  var ENDINGS = ['同价位谁更值，心里应该有数', '买新不买旧，懂的都懂', '这价位还挑啥', '怎么选看你看重哪头', '反正我先预约了一台', '就等首销看真章'];

  function compLine(m, c, R, i) {
    var P = Number(m.price) || 0;
    var ops = [];
    var opct = m.chipPct != null ? Number(m.chipPct) : null;
    if (opct != null) {
      var d = opct - c.pct;
      if (d >= 15) ops.push('芯片 ' + E().chipShort(m.chip) + '（' + opct + '%）比它的 ' + c.chip + '（' + c.pct + '%）高 ' + Math.round(d) + ' 个点');
      else if (d >= -12) ops.push('芯片 ' + E().chipShort(m.chip) + '（' + opct + '%）和它的 ' + c.chip + '（' + c.pct + '%）基本一个水平');
      else ops.push('芯片跑分不占便宜，靠别的配置找补');
    } else {
      ops.push('芯片对比先放一放，配置上有自己的思路');
    }
    var extra = [];
    if (m.battery >= 5500) extra.push('电池给到 ' + m.battery + 'mAh');
    if (m.tele && m.tele !== '无') extra.push('还多了' + m.tele);
    if (m.refresh >= 144) extra.push(m.refresh + 'Hz 高刷');
    if (m.chargeW >= 100) extra.push(m.chargeW + 'W 快充');
    if (P <= c.price) extra.push('起售还便宜 ' + (c.price - P) + ' 元');
    else extra.push('起售贵 ' + (P - c.price) + ' 元，看你怎么取舍');
    var tail = extra.length ? '，' + extra.slice(0, 2).join('，') : '';
    var ending = ENDINGS[(i + Math.floor(R() * ENDINGS.length)) % ENDINGS.length];
    return '对比 ' + c.name + '（¥' + c.price + '，' + c.chip + ' ' + c.pct + '%）：' + ops[0] + tail + '；' + ending + '。';
  }

  // ---------- 粉丝反响 ----------
  function buildReactions(state, events, report, R) {
    var groups = [];
    events.launched.forEach(function (l) {
      var m = l.model;
      var t = [
        '「' + m.name + '」这配置，' + m.price + ' 起，友商得连夜开会了',
        '看完 ' + m.name + ' 的配置表，' + E().chipShort(m.chip) + (m.chipPct != null ? ' ' + m.chipPct + '%' : '') + ' 加 ' + m.battery + 'mAh，我先预约了',
        m.name + ' 这个定价有点狠，' + m.price + ' 档要卷起来了',
        '就问 ' + m.name + ' 什么时候能现货，别又是抢不到'
      ];
      if (l.fromPreheat) t.push(m.name + ' 预热转正了，终于等到，冲！');
      groups.push({ title: '发布 · ' + m.name, items: pickReactions(t, 3, R) });
    });
    events.pricecuts.forEach(function (pc) {
      var dp = pc.before - pc.after;
      var t = [
        pc.model.name + ' 降到 ' + pc.after + '，等等党又赢了',
        pc.model.name + ' 直降 ' + dp + ' 元，刚买的老用户心情复杂',
        '降了 ' + dp + ' 块，这波诚意看到了'
      ];
      groups.push({ title: '调价 · ' + pc.model.name, items: pickReactions(t, 3, R) });
    });
    events.discontinued.forEach(function (m) {
      var t = [
        m.name + ' 还是停产了，清库倒计时走起',
        '准备蹲一个 ' + m.name + ' 的清库底价',
        '停产+' + m.clearLabel + '下架，时间还够慢慢看'
      ];
      groups.push({ title: '停产清库 · ' + m.name, items: pickReactions(t, 2, R) });
    });
    events.preheats.forEach(function (p) {
      var unknown = p.unknown.length ? p.unknown[0] : '价格和配置';
      var t = [
        p.name + ' 终于预热了，' + p.teaser + '，先蹲个发布会',
        p.hype + '就直接把' + unknown + '藏着？能不能先透个底',
        '「' + p.name + '」这就开始吊胃口了，希望别鸽'
      ];
      groups.push({ title: '预热 · ' + p.name, items: pickReactions(t, 2, R) });
    });
    if (!groups.length) {
      groups.push({
        title: '本周风平浪静', items: [
          { handle: '老周', text: '这周官方没动静，评论区都在等下一款机。' },
          { handle: '数码闲聊站', text: '没有新机发布，热闹都跑到友商那边了。' },
          { handle: '日常党小鹿', text: '速报：官方今日摸鱼，散了散了。' }
        ]
      });
    }
    return groups;
  }
  function pickReactions(texts, n, R) {
    var per = shuffle(PERSONAS, R);
    return shuffle(texts, R).slice(0, n).map(function (t, i) { return { handle: per[i % per.length].h, text: t.replace(/[。]$/, '') + '。' }; });
  }

  // ---------- 秘书评估 ----------
  function buildSecretary(state, events, report, ctx, R) {
    var st = report.stats;
    var L = [];
    if (!state.models.length) {
      L.push('产品线目前为空：第一台机决定社区的第一印象，建议先把第一款机型和它的价位定下来。');
    } else {
      var brands = Object.keys(st.byBrand).map(function (k) { return k + ' ' + st.byBrand[k] + ' 款'; }).join('、');
      L.push('在售 ' + st.onSale + ' 款（' + brands + '），起售价覆盖 ' + st.minPrice + '–' + st.maxPrice + ' 元；累计销量 ' + st.totalWan + ' 万台，口碑 ' + st.rep + '，热度 ' + st.heat + '。');
    }
    if (events.launched.length) L.push('本周发布 ' + events.launched.length + ' 款：' + events.launched.map(function (l) { return l.model.name + '（首销约 ' + l.model.firstSale + ' 万台）'; }).join('、') + '。');
    if (events.preheats.length) L.push('预热区新增 ' + events.preheats.length + ' 款：' + events.preheats.map(function (p) { return p.name + '（' + p.hype + '）'; }).join('、') + '，记得在合适的时候给配置转正。');
    if (report.clearance.length) L.push('清库中 ' + report.clearance.length + ' 款，最近到期：' + report.clearance[0].name + '（' + report.clearance[0].dueLabel + '，还剩 ' + report.clearance[0].left + ' 周）。');
    if (report.removed.length) L.push('本周清库到期下架：' + report.removed.join('、') + '。');
    if (report.rivalMoves && report.rivalMoves.length) L.push('友商反制：本周 ' + report.rivalMoves.length + ' 条动作（' + report.rivalMoves.map(function (m) { return m.rivalName; }).slice(0, 3).join('、') + '），影响已计入本周销量；可在运营台选择跟降或不回应。');
    else if (state.world && state.world.rivalOn === false) L.push('友商反制开关已关闭：本周不模拟友商动作与竞争压力。');
    if (!state.pending.length && !report.pendingCount) L.push('本周没有官方动作，热度增长会放缓；可以考虑预热、发布或调价。');
    L.push('本月还剩 ' + (E().WEEKS_PER_MONTH - state.cal.w) + ' 周（下一期：' + report.nextLabel + '）。');
    if (report.isHorizon) L.push('已超出当前友商参考终点（' + E().horizonLabel() + '）：现实友商参考用完，之后的友商动态只作泛化描述；可在「设置 → 数据包」导入新友商并把终点往后推。');
    return L;
  }

  // ---------- 友商动态 + 供应链 ----------
  function buildRivals(state, events, report, R) {
    var rivals = [], supply = [];
    var comps = E().allComps();
    function bandWord(p) { return p < 1500 ? '千元' : p < 3000 ? '两千' : p < 5000 ? '三四千' : p < 8000 ? '五千到八千' : '高端'; }
    var launched = events.launched.map(function (l) { return l.model; });
    var anchor = launched.length ? launched[0].price : (state.models.length ? state.models[0].price : 2499);
    var near = E().compsFor({ price: anchor }, 4);
    var c1 = pick(near, R);
    var moves = ['动作不断，价格战还会继续', '开始预热新机，档期撞上了', '渠道端已经在冲量', '把入门款又调了一轮价'];
    rivals.push('友商方面，' + c1.name + '（¥' + c1.price + '，' + c1.chip + ' ' + c1.pct + '%）在' + bandWord(c1.price) + '档' + pick(moves, R) + '。');
    var c2 = pick(comps.filter(function (c) { return c.name !== c1.name; }), R);
    rivals.push('行业消息：' + c2.chip + ' 平台的机型陆续铺开，' + bandWord(c2.price) + '档竞争加剧；' + pick(['各家的节奏都在往本季度末压', '线下渠道的备货意愿在回升', '新一轮新芯片的讨论已经起来了'], R) + '。');
    // 供应链
    var sup = ['知存 S4.0 与自研存储交付正常，超大 VC 散热模组产能充足', '知芯产线稼动率稳定，外购芯片渠道价平稳', '电池与快充物料供应稳定，未出现缺货'];
    supply.push('供应链：' + pick(sup, R) + '。');
    if (launched.length) supply.push('「' + launched[0].name + '」首销约 ' + launched[0].firstSale + ' 万台，备货节奏正常。');
    return { rivals: rivals, supply: supply };
  }

  // ---------- 下轮粉丝投稿 ----------
  function buildSubmissions(state, events, report, R) {
    var out = [];
    // 1) 预热机型（最多 2 条）
    shuffle(state.preheats, R).slice(0, 2).forEach(function (p) {
      var u = p.unknown.length ? pick(p.unknown, R) : pick(['最终定价', '芯片型号', '影像规格', '电池与快充'], R);
      var handle = pick(['数码闲聊站', '老周', '小白测评'], R);
      out.push({
        handle: handle,
        text: '「' + p.name + '」之前预热说「' + p.teaser + '」，想问问' + u + '会给到多少，会保留吗？',
        checklist: [
          '已核对预热线：' + p.name + '（' + p.hype + '，' + p.createdLabel + ' 起）已公布「' + (p.announced.join('、') || p.teaser) + '」',
          u + ' 尚未公布，属于对预热机型的合理询问'
        ]
      });
    });
    // 2) 在售机型硬件看法（补足到 3 条）
    var onSale = state.models.filter(function (m) { return m.status === 'on_sale'; });
    var shuffled = shuffle(onSale, R);
    var qi = 0;
    while (out.length < 3 && qi < shuffled.length) {
      var m = shuffled[qi++];
      var q;
      if (m.battery >= 5500) q = { t: '「' + m.name + '」的 ' + m.battery + 'mAh 实际续航能撑多久？' + m.weight + 'g 单手握持累不累？', h: pick(['通勤党阿峰', '老周', '商务党Vivian'], R) };
      else if (m.tele && m.tele !== '无') q = { t: '「' + m.name + '」的' + m.tele + '成片怎么样，后面会不会有影像配件？', h: '影像控阿凯' };
      else if (m.chipPct != null && m.chipPct >= 150) q = { t: '「' + m.name + '」的 ' + E().chipShort(m.chip) + ' 长时间打游戏发热控制怎么样？', h: '游戏体验党' };
      else q = { t: '「' + m.name + '」后面会不会出别的存储版本或新配色？', h: '日常党小鹿' };
      out.push({
        handle: q.h, text: q.t,
        checklist: [
          '已核对在售清单：' + m.name + '，¥' + m.price + ' 起，' + E().chipShort(m.chip) + (m.chipPct != null ? ' ' + m.chipPct + '%' : '') + '，' + m.battery + 'mAh / ' + m.weight + 'g',
          '属于在售机型硬件看法，不催未公布项'
        ]
      });
    }
    // 3) 啥都没有的第一周
    if (!out.length) {
      out.push({
        handle: '老周', text: '新社区开张，第一款机会是什么定位？芯片和价位想先听听官方怎么想。',
        checklist: ['当前暂无在售机型与预热机型', '属于对未开启产品线的温和期待，合规']
      });
      out.push({
        handle: '数码闲聊站', text: '蹲一个知联生态的新配件，希望能和手机形成联动。',
        checklist: ['已核对知联生态已发布配件清单', '属于对产品线的期待，不涉及已上市能力']
      });
    }
    return out.slice(0, 4);
  }

  // ---------- 官方口径 ----------
  function buildOfficial(state, events, report, ctx) {
    var out = [];
    var E2 = E();
    events.launched.forEach(function (l) {
      var m = l.model;
      var s = '「' + m.name + '」（' + m.level + ' · ' + E2.chipShort(m.chip) + (m.chipPct != null ? ' ' + m.chipPct + '%' : '') + '）正式发布，' + m.price + ' 元起，' + (l.fromPreheat ? '预热转正，' : '') + '发布即上市。';
      if (m.note) s += m.note;
      out.push({ title: '发布 · ' + m.name, official: s });
    });
    events.preheats.forEach(function (p) {
      var s = '「' + p.name + '」开启' + p.hype + '：' + p.teaser + '。';
      if (p.announced.length) s += '已公布：' + p.announced.join('、') + '。';
      if (p.unknown.length) s += '未公布：' + p.unknown.join('、') + '。';
      out.push({ title: '预热 · ' + p.name, official: s });
    });
    events.pricecuts.forEach(function (pc) {
      var s = '「' + pc.model.name + '」' + (pc.mode === 'percent' ? ('全版本降价 ' + pc.value + '%') : ('直降 ' + pc.value + ' 元')) + '，到手 ' + pc.after + ' 元起（原价 ' + pc.before + ' 元）。';
      out.push({ title: '调价 · ' + pc.model.name, official: s });
    });
    events.discontinued.forEach(function (m) {
      out.push({ title: '停产清库 · ' + m.name, official: '「' + m.name + '」停产，进入清库阶段，' + m.clearLabel + ' 下架（含本周共 6 个周期）。' });
    });
    report.removed.forEach(function (name) {
      out.push({ title: '下架 · ' + name, official: '清库到期，「' + name + '」正式下架。' });
    });
    return out;
  }

  // ---------- 总装 ----------
  function buildReport(state, events, report, ctx) {
    var R = rng('zw|' + state.round + '|' + ctx.cur + '|' + (state.world ? state.world.company : ''));
    // 官方口径
    report.actions = buildOfficial(state, events, report, ctx);
    // 评价区（每台新发布机型）
    report.reviews = events.launched.map(function (l) {
      var R2 = rng('review|' + ctx.cur + '|' + l.model.name);
      return buildReview(l.model, ctx.cur, R2);
    });
    // 粉丝反响
    report.reactions = buildReactions(state, events, report, R);
    // 秘书评估
    report.secretary = buildSecretary(state, events, report, ctx, R);
    // 友商 + 供应链
    var rs = buildRivals(state, events, report, R);
    report.rivals = rs.rivals; report.supply = rs.supply;
    // 投稿
    report.submissions = buildSubmissions(state, events, report, R);
    // 预热区补齐字段
    report.preheatArea = (report.preheatArea || []).map(function (p) { return p; });
  }

  root.ZW_TEXT = { buildReport: buildReport, collectTopics: collectTopics, buildReview: buildReview, rng: rng, hashStr: hashStr };
})(typeof window !== 'undefined' ? window : globalThis);
