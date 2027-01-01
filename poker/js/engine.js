/* ============ 德州扑克 · 牌局引擎（状态机 + AI）============
 * 纯逻辑、无 DOM。UI 通过事件回调驱动节奏（AI 行动 / 续牌都由 UI 定时调用），
 * 测试可直接同步调用，不依赖计时器。
 */
var Engine = (function () {
  'use strict';

  var AI_SURNAMES = ['王','李','张','刘','陈','杨','赵','黄','周','吴','徐','孙','马','朱','胡','郭','何','高','林','罗','郑','梁','宋','唐','许','韩','冯','曹','彭','曾','肖','田','董','袁','潘','于','蒋','蔡','余','杜','叶','程','魏','苏','吕','丁','任','沈','姚','卢','姜','崔','钟','谭','陆','汪','范','金','石','廖','贾','夏','韦','方','白','邹','孟','熊','秦','邱','江','尹','薛','闫','段','雷','侯','顾','郝','龚','邵','严','覃','武','戴','汤','向','常','温','康','施','文','牛','樊','葛','邢','安','齐','易','乔','伍','庞','颜','倪','庄','聂','章','鲁','岳','殷','詹','申','欧','耿','关','兰','焦','俞','左','柳','甘','祝','包','宁','尚','符','舒','阮','柯','纪','梅','童','凌','毕','季','裴','霍','涂','成','苗','谷','盛','曲','翁','冉','骆','蓝','路','游','辛','靳','管','柴','蒙','鲍','华','喻','祁','蒲','房','滕','屈','饶','解','牟','艾','尤','阳','时','穆','农','司','卓','古','吉','缪','简','车','项','连','芦','麦','褚','娄','窦','戚','岑','景','党','宫','费','卜','冷','晏','席','卫','米','柏','宗','瞿','桂','全','佟','应','臧','闵','邬','边','卞','姬','师','和','仇','栾','隋','商','刁','沙','荣','巫','寇','桑','郎','甄','丛','仲','虞','敖','巩','明','佘','池','查','麻','苑','封','谈','匡','厉','怀','蔺','冀','屠'];
  var AI_COMPOUND = ['欧阳','司马','上官','诸葛','夏侯','慕容','令狐','公孙','轩辕','独孤'];
  var AI_GIVEN1 = ['伟','芳','娜','敏','静','丽','强','磊','军','洋','勇','艳','杰','娟','涛','明','超','霞','平','刚','兰','文','辉','华','琳','婷','雪','峰','鹏','翔','宁','远','航','晨','阳','悦','睿','谦','霖','萱','博','楠','皓','琪','珊','斌','洁','鹏'];
  var AI_GIVEN2 = ['子轩','浩然','思远','嘉豪','欣怡','一诺','雨桐','梓涵','宇轩','明哲','晓雯','诗涵','若曦','子墨','清扬','致远','佳琪','晨曦','博文','雅静','俊杰','嘉怡','泽宇','思琪','景行','安然','书瑶','亦辰','沐阳','锦程','语桐','皓轩','婉清','承宇','若琳','奕辰','晋鹏','乐瑶','修杰','静姝','嘉树','知远','雨辰','梦琪','向阳','云舒','立诚','可欣','星野','怀瑾'];
  function randomAIName(used) {
    for (var t = 0; t < 80; t++) {
      var roll = Math.random(), name;
      if (roll < 0.06) {
        name = AI_COMPOUND[(Math.random() * AI_COMPOUND.length) | 0] +
               AI_GIVEN2[(Math.random() * AI_GIVEN2.length) | 0];
      } else if (roll < 0.34) {
        name = AI_SURNAMES[(Math.random() * AI_SURNAMES.length) | 0] +
               AI_GIVEN1[(Math.random() * AI_GIVEN1.length) | 0];
      } else {
        name = AI_SURNAMES[(Math.random() * AI_SURNAMES.length) | 0] +
               AI_GIVEN2[(Math.random() * AI_GIVEN2.length) | 0];
      }
      if (used.indexOf(name) < 0) { used.push(name); return name; }
    }
    return '玩家' + (used.length + 1);
  }
  var AI_STYLES = [
    { id: 'tight',  name: '紧凶', desc: '只玩好牌，敢加注', call: -0.09, bluff: 0.03, raise: 0.85, bet: 0.55 },
    { id: 'loose',  name: '松凶', desc: '入池宽、爱施压', call: 0.07, bluff: 0.10, raise: 1.25, bet: 0.70 },
    { id: 'caller', name: '跟注站', desc: '不爱弃牌，跟得稳', call: 0.13, bluff: 0.01, raise: 0.45, bet: 0.40 },
    { id: 'tricky', name: '诈唬党', desc: '常偷池、节奏难猜', call: -0.02, bluff: 0.16, raise: 1.20, bet: 0.65 }
  ];
  var LEVELS = [
    [10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200],
    [150, 300], [200, 400], [300, 600], [500, 1000], [750, 1500], [1000, 2000]
  ];
  /* 锦标赛盲注结构预设：[{sb, bb, ante}]；standard 等同默认 LEVELS（第 5 级起自动前注 10% 大盲） */
  function withAnte(levels, from) {
    return levels.map(function (l, i) {
      return { sb: l[0], bb: l[1], ante: i >= from ? Math.max(1, Math.round(l[1] * 0.1)) : 0 };
    });
  }
  var STRUCT_PRESETS = {
    standard: withAnte(LEVELS, 4),
    turbo: withAnte([[10, 20], [20, 40], [30, 60], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [500, 1000]], 3),
    slow: withAnte([[10, 20], [15, 30], [15, 30], [20, 40], [25, 50], [30, 60], [40, 80], [50, 100], [60, 120], [80, 160], [100, 200], [125, 250]], 5)
  };
  function structPreset(name) {
    var p = STRUCT_PRESETS[name] || STRUCT_PRESETS.standard;
    return p.map(function (l) { return { sb: l.sb, bb: l.bb, ante: l.ante }; });
  }
  function normStructure(arr) {
    if (!Array.isArray(arr)) return null;
    var out = [];
    for (var i = 0; i < arr.length && out.length < 40; i++) {
      var it = arr[i] || {};
      var sb = Math.max(1, Math.round(Number(it.sb) || 1));
      var bb = Math.max(sb, Math.round(Number(it.bb) || sb));
      var ante = Math.max(0, Math.round(Number(it.ante) || 0));
      out.push({ sb: sb, bb: bb, ante: ante });
    }
    return out.length ? out : null;
  }
  var STREET_NAMES = { preflop: '翻前', flop: '翻牌', turn: '转牌', river: '河牌' };

  var G = null;
  var onEvent = function () {};

  /* ---------------- 基础工具 ---------------- */
  function emit(type, data) { if (onEvent) onEvent({ type: type, data: data || null, G: G }); }
  function log(msg, cls) {
    if (!G) return;
    G.log.push({ t: msg, c: cls || '' });
    if (G.log.length > 400) G.log.shift();
  }
  function recordAct(pid, text, extra) {
    if (!G || !G.handTimeline) return;
    var p = pid >= 0 ? G.players[pid] : null;
    var item = {
      street: G.street, pid: pid, name: p ? p.name : '', act: text,
      hole: p ? p.hole.slice() : [], board: G.board.slice(), pot: totalPot()
    };
    if (extra) Object.assign(item, extra);
    G.handTimeline.push(item);
    if (G.handTimeline.length > 80) G.handTimeline.shift();
  }
  function totalPot() {
    var s = 0;
    for (var i = 0; i < G.players.length; i++) s += G.players[i].total;
    return s;
  }
  function alivePlayers() { return G.players.filter(function (p) { return !p.out; }); }
  function inHandPlayers() { return G.players.filter(function (p) { return !p.out && !p.folded; }); }
  function actorsLeft() { return G.players.filter(function (p) { return !p.out && !p.folded && !p.allIn; }); }
  function nextAlive(from) {
    var n = G.players.length;
    for (var i = 1; i <= n; i++) {
      var j = (from + i) % n;
      if (!G.players[j].out) return j;
    }
    return from;
  }
  function nextPending(from) {
    var n = G.players.length;
    for (var i = 1; i <= n; i++) {
      var j = (from + i) % n;
      if (G.pending.indexOf(G.players[j].id) >= 0) return j;
    }
    return -1;
  }
  function payChips(p, amount) {
    amount = Math.min(amount, p.chips);
    p.chips -= amount;
    p.committed += amount;
    p.total += amount;
    if (p.chips <= 0) { p.chips = 0; p.allIn = true; }
    return amount;
  }
  function dropPending(id) {
    G.pending = G.pending.filter(function (x) { return x !== id; });
  }

  /* ---------------- 建局 ---------------- */
  function newGame(cfg) {
    G = {
      cfg: cfg, mode: cfg.mode, handNo: 0, level: 0,
      variant: (cfg.variant === 'omaha' || cfg.variant === 'omaha5') ? cfg.variant : 'holdem',
      structure: cfg.mode === 'cash' ? null : normStructure(cfg.structure),
      players: [], board: [], boardPlan: [], deck: [], street: '', phase: 'idle',
      dealer: (Math.random() * cfg.players) | 0,
      sbIdx: -1, bbIdx: -1, toAct: -1, pending: [],
      currentBet: 0, minRaise: cfg.bb, sb: cfg.sb, bb: cfg.bb, ante: 0, startChips: [],
      log: [], result: null, rig: null, summary: null, note: '', handTimeline: []
    };
    var styleIds = AI_STYLES.map(function (_, i) { return i; });
    for (var si = styleIds.length - 1; si > 0; si--) {
      var sj = (Math.random() * (si + 1)) | 0;
      var tmp = styleIds[si]; styleIds[si] = styleIds[sj]; styleIds[sj] = tmp;
    }
    var usedNames = [cfg.heroName || '你'];
    for (var i = 0; i < cfg.players; i++) {
      G.players.push({
        id: i,
        name: i === 0 ? (cfg.heroName || '你') : randomAIName(usedNames),
        isHero: i === 0,
        chips: cfg.mode === 'cash' ? cfg.stack : cfg.buyin,
        committed: 0, total: 0, hole: [], folded: false, allIn: false, out: false,
        place: 0, lastAction: '',
        style: i === 0 ? null : AI_STYLES[styleIds[(i - 1) % styleIds.length]],
        hud: { hands: 0, vpip: 0, pfr: 0, sd: 0, sdw: 0 }
      });
    }
    return G;
  }
  function state() { return G; }
  function setHandler(fn) { onEvent = fn || function () {}; }

  /* 测试钩子：预置下一手的手牌与公共牌 */
  function rigHand(holes, board) { if (G) G.rig = { holes: holes || null, board: board || null }; }

  /* ---------------- 发牌（含奥马哈与自定义概率抽样） ---------------- */
  function buildDeal(holeN, rig) {
    var deck = Cards.shuffle(Cards.freshDeck());
    var holes = G.players.map(function () { return null; });
    function pull(c) {
      var x = deck.indexOf(c);
      if (x >= 0) deck.splice(x, 1);
    }
    if (rig && rig.holes) {
      rig.holes.forEach(function (h, i) {
        if (h && h.length && G.players[i]) {
          holes[i] = h.slice();
          holes[i].forEach(pull);
        }
      });
    }
    G.players.forEach(function (p, i) {
      if (p.out || holes[i]) return;
      var h = [];
      for (var k = 0; k < holeN; k++) h.push(deck.pop());
      holes[i] = h;
    });
    var board = [];
    if (rig && rig.board && rig.board.length) {
      board = rig.board.slice(0, 5);
      board.forEach(pull);
    }
    while (board.length < 5) board.push(deck.pop());
    return { holes: holes, board: board };
  }

  function isOmaha() { return !!G && G.variant !== 'holdem'; }

  function heroCategory(deal) {
    var heroHole = deal.holes[0] || [];
    if (isOmaha()) return Cards.classifyOmaha(heroHole, deal.board).cat;
    return Cards.classify(heroHole.concat(deal.board)).cat;
  }

  /* 按目标概率抽样发牌：拒绝采样，目标/基线比值越大越难命中（极端组合取最接近的一次） */
  function sampleDeal(holeN, rig, custom) {
    var d = buildDeal(holeN, rig);
    if (!custom || (rig && rig.board)) return d;
    var base = G.variant === 'omaha5' ? Cards.PROBS_OMAHA5 : G.variant === 'omaha' ? Cards.PROBS_OMAHA : Cards.PROBS;
    var sum = 0, i;
    for (i = 0; i < 10; i++) sum += Math.max(0, Number(custom[i]) || 0);
    if (sum <= 0) return d;
    var ratios = [], K = 0;
    for (i = 0; i < 10; i++) {
      var t = Math.max(0, Number(custom[i]) || 0) / sum;
      var b = Math.max(1e-9, base[i].pct / 100);
      ratios[i] = t / b;
      if (ratios[i] > K) K = ratios[i];
    }
    var best = d, bestR = -1;
    for (var n = 0; n < 1500; n++) {
      var dd = n === 0 ? d : buildDeal(holeN, rig);
      var cat = heroCategory(dd);
      if (ratios[cat] > bestR) { bestR = ratios[cat]; best = dd; }
      if (K <= 0 || Math.random() < ratios[cat] / K) return dd;
    }
    log('⚠ 自定义概率过于极端，本次取最接近的一次发牌', 'hl');
    return best;
  }

  /* 摊牌判牌（德州取7张最佳，奥马哈类强制恰好 2 张底牌 + 3 张公共牌） */
  function evalPlayer(p) {
    return isOmaha()
      ? Cards.classifyOmaha(p.hole, G.board)
      : Cards.classify(p.hole.concat(G.board));
  }

  function blindsAt(level) {
    if (G.mode === 'cash') return { sb: G.cfg.sb, bb: G.cfg.bb, ante: 0 };
    if (G.structure) {
      var L = G.structure[Math.min(level, G.structure.length - 1)];
      return { sb: L.sb, bb: L.bb, ante: L.ante };
    }
    var lv = LEVELS[Math.min(level, LEVELS.length - 1)];
    return { sb: lv[0], bb: lv[1], ante: level >= 4 ? Math.max(1, Math.round(lv[1] * 0.1)) : 0 };
  }
  function currentBlinds() {
    if (G.mode === 'cash') return [G.cfg.sb, G.cfg.bb];
    if (G.structure) {
      var L = G.structure[Math.min(G.level, G.structure.length - 1)];
      return [L.sb, L.bb];
    }
    return LEVELS[G.level];
  }

  /* ---------------- 开一手 ---------------- */
  function needGameOver() {
    if (!G) return true;
    if (G.players[0].out) return true;
    if (alivePlayers().length < 2) return true;
    return false;
  }

  function startHand() {
    if (!G || G.phase === 'over') return false;
    if (needGameOver()) { endGame(); return false; }

    if (G.players[G.dealer].out) G.dealer = nextAlive(G.dealer);

    G.handNo++;
    if (G.mode !== 'cash') {
      var lh = G.cfg.levelHands || 10;
      var maxLv = G.structure ? G.structure.length - 1 : LEVELS.length - 1;
      if (G.handNo > 1 && (G.handNo - 1) % lh === 0 && G.level < maxLv) {
        G.level++;
        var nb = blindsAt(G.level);
        log('⬆ 升盲至 ' + nb.sb + '/' + nb.bb + (nb.ante ? ' · 前注 ' + nb.ante : ''), 'hl');
        emit('level');
      }
    }
    var bl = blindsAt(G.level);
    G.sb = bl.sb; G.bb = bl.bb; G.ante = bl.ante || 0;

    G.board = []; G.street = 'preflop'; G.result = null; G.note = ''; G.handTimeline = [];
    G.currentBet = 0; G.minRaise = G.bb; G.toAct = -1; G.pending = [];

    G.players.forEach(function (p) {
      p.committed = 0; p.total = 0; p.folded = false; p.allIn = false; p.lastAction = '';
      if (!p.out) p.hole = [];
    });
    G.startChips = G.players.map(function (p) { return p.chips; });

    var rig = G.rig; G.rig = null;
    var alive = alivePlayers();
    var holeN = G.variant === 'omaha5' ? 5 : G.variant === 'omaha' ? 4 : 2;
    var custom = null;
    if (!rig && G.cfg.customProb && G.cfg.customProb.on) {
      custom = G.variant === 'omaha5' ? G.cfg.customProb.omaha5
        : G.variant === 'omaha' ? G.cfg.customProb.omaha : G.cfg.customProb.holdem;
    }
    var deal = sampleDeal(holeN, rig, custom);
    deal.holes.forEach(function (h, i) { if (h && G.players[i]) G.players[i].hole = h.slice(); });
    G.boardPlan = deal.board.slice(0, 5);
    G.board = [];

    /* 前注（默认结构第 5 级起 10% 大盲；自定义结构按每级设定的前注） */
    var ante = G.ante;
    if (ante) {
      alive.forEach(function (p) { payChips(p, ante); });
    }

    /* 盲注 */
    if (alive.length === 2) { G.sbIdx = G.dealer; G.bbIdx = nextAlive(G.dealer); }
    else { G.sbIdx = nextAlive(G.dealer); G.bbIdx = nextAlive(G.sbIdx); }
    postBlind(G.sbIdx, G.sb, '小盲');
    postBlind(G.bbIdx, G.bb, '大盲');
    G.currentBet = Math.max(G.players[G.sbIdx].committed, G.players[G.bbIdx].committed);

    G.pending = actorsLeft().map(function (p) { return p.id; });
    G.phase = 'betting';

    log('—— 第 ' + G.handNo + ' 手 · 盲注 ' + G.sb + '/' + G.bb + (ante ? ' · 前注 ' + ante : ''), 'hl');
    emit('hand-start');

    if (G.pending.length === 0) { emit('runout'); return true; }
    G.toAct = G.street === 'preflop' ? nextPending(G.bbIdx) : nextPending(G.dealer);
    if (G.toAct < 0) { G.pending = []; endStreet(); return true; }
    emit('turn');
    return true;
  }

  function postBlind(idx, amt, tag) {
    var p = G.players[idx];
    var paid = payChips(p, amt);
    p.lastAction = tag + ' ' + paid;
    log(p.name + ' ' + tag + ' ' + paid);
    recordAct(idx, tag + ' ' + paid, { blind: true });
  }

  /* ---------------- 下注动作 ---------------- */
  function doAction(type, amt) {
    if (!G || G.phase !== 'betting') return false;
    var p = G.players[G.toAct];
    if (!p) return false;
    var toCall = G.currentBet - p.committed;
    var actKind = '';

    if (type === 'fold') {
      p.folded = true;
      p.lastAction = '弃牌';
      actKind = 'fold';
      log(p.name + ' 弃牌');
    } else if (type === 'check') {
      if (toCall > 0) return false;
      p.lastAction = '过牌';
      actKind = 'check';
      log(p.name + ' 过牌');
    } else if (type === 'call') {
      if (toCall <= 0) return false;
      var pay = payChips(p, toCall);
      p.lastAction = p.allIn ? ('全下 ' + pay) : ('跟注 ' + pay);
      actKind = 'call';
      log(p.name + (p.allIn ? ' 全下 ' : ' 跟注 ') + pay + (pay < toCall ? '（不足，全下）' : ''));
    } else if (type === 'raise' || type === 'allin') {
      var maxTo = p.committed + p.chips;
      var want = (type === 'allin') ? maxTo : Math.floor(Math.max(amt || 0, 0));
      var newBet = Math.min(want, maxTo);
      if (newBet <= p.committed) return false;
      var isRaise = newBet > G.currentBet;
      if (!isRaise) {
        /* 全下但不足以超过当前注 → 当作跟注 */
        var pay2 = payChips(p, G.currentBet - p.committed);
        p.lastAction = p.allIn ? ('全下 ' + pay2) : ('跟注 ' + pay2);
        actKind = 'call';
        log(p.name + (p.allIn ? ' 全下 ' : ' 跟注 ') + pay2);
      } else {
        var raiseSize = newBet - G.currentBet;
        var fullRaise = raiseSize >= G.minRaise;
        if (!fullRaise && newBet < maxTo) return false; /* 未达最小加注且非全下 */
        var verb = G.currentBet === 0 ? '下注 ' : '加注到 ';
        payChips(p, newBet - p.committed);
        G.currentBet = newBet;
        if (fullRaise) {
          G.minRaise = raiseSize;
          G.pending = actorsLeft().map(function (x) { return x.id; });
        }
        p.lastAction = p.allIn ? ('全下至 ' + newBet) : (verb + newBet);
        actKind = 'raise';
        log(p.name + (p.allIn ? ' 全下至 ' : ' ' + verb) + newBet);
      }
    } else {
      return false;
    }

    recordAct(p.id, p.lastAction, { kind: actKind });
    dropPending(p.id);
    emit('action', { type: type, pid: p.id, name: p.name, allIn: p.allIn, amt: p.committed });
    return advance();
  }

  function advance() {
    var inHand = inHandPlayers();
    if (inHand.length === 1) { finishHand(); return true; }
    if (G.pending.length === 0) { endStreet(); return true; }
    var n = G.players.length;
    for (var i = 1; i <= n; i++) {
      var j = (G.toAct + i) % n;
      if (G.pending.indexOf(G.players[j].id) >= 0) { G.toAct = j; emit('turn'); return true; }
    }
    G.pending = [];
    endStreet();
    return true;
  }

  /* ---------------- 进入下一条街 ---------------- */
  function dealStreet(count) {
    var target = G.board.length + count;
    while (G.board.length < target) G.board.push(G.boardPlan[G.board.length]);
    var dealt = G.board.slice(-count).map(function (c) { return Cards.label(c); }).join(' ');
    log('· ' + STREET_NAMES[G.street] + '：' + dealt, 'hl');
    recordAct(-1, STREET_NAMES[G.street] + '：' + dealt, { boardEvent: true });
  }

  function endStreet() {
    G.players.forEach(function (p) { p.committed = 0; });
    G.currentBet = 0; G.minRaise = G.bb; G.pending = []; G.toAct = -1;

    if (G.street === 'preflop') { G.street = 'flop'; dealStreet(3); }
    else if (G.street === 'flop') { G.street = 'turn'; dealStreet(1); }
    else if (G.street === 'turn') { G.street = 'river'; dealStreet(1); }
    else { finishHand(); return; }

    var can = actorsLeft();
    if (can.length <= 1) {
      /* 全下/无人可行动 → 直接发完（toAct 保持 -1，由 UI 定时续牌） */
      emit('street');
      emit('runout');
      return;
    }
    /* 先就位再发事件：否则 UI 在 toAct=-1 的窗口会误判为续牌、跳过本街下注 */
    G.pending = can.map(function (p) { return p.id; });
    G.toAct = nextPending(G.dealer);
    if (G.toAct < 0) { G.pending = []; endStreet(); return; }
    emit('street');
    emit('turn');
  }

  /* UI/测试定时调用：继续发完公共牌或摊牌 */
  function runoutStep() {
    if (!G || G.phase !== 'betting') return false;
    endStreet();
    return true;
  }

  /* ---------------- 边池 ---------------- */
  function computePots() {
    var contribs = G.players.map(function (p) { return p.total; });
    var levels = [];
    contribs.forEach(function (c) { if (c > 0 && levels.indexOf(c) < 0) levels.push(c); });
    levels.sort(function (a, b) { return a - b; });
    var pots = [], prev = 0;
    for (var i = 0; i < levels.length; i++) {
      var L = levels[i], amt = 0, elig = [];
      for (var j = 0; j < G.players.length; j++) {
        if (contribs[j] >= L) {
          amt += (L - prev);
          if (!G.players[j].folded) elig.push(j);
        }
      }
      if (amt > 0) pots.push({ amt: amt, elig: elig });
      prev = L;
    }
    return pots;
  }

  /* ---------------- 摊牌 / 结算 ---------------- */
  function finishHand() {
    G.phase = 'handover';
    G.toAct = -1; G.pending = [];
    var inHand = inHandPlayers();
    var showdown = inHand.length > 1;
    var pot = totalPot();
    var winnersInfo = [];
    var evals = null;

    if (showdown) {
      evals = {};
      inHand.forEach(function (p) { evals[p.id] = evalPlayer(p); });
      var pots = computePots();
      pots.forEach(function (pt) {
        var best = null, ws = [];
        pt.elig.forEach(function (id) {
          var e = evals[id];
          if (!best || Cards.cmp(e, best) > 0) { best = e; ws = [id]; }
          else if (Cards.cmp(e, best) === 0) ws.push(id);
        });
        var share = Math.floor(pt.amt / ws.length);
        var rem = pt.amt - share * ws.length;
        ws.forEach(function (id, k) { G.players[id].chips += share + (k < rem ? 1 : 0); });
        winnersInfo.push({
          amt: pt.amt,
          winners: ws.map(function (id) {
            return { id: id, name: G.players[id].name, hand: Cards.describe(evals[id]), five: evals[id].five, cat: evals[id].cat };
          })
        });
        log('🏆 ' + ws.map(function (id) { return G.players[id].name; }).join('、') +
          ' 赢得底池 ' + pt.amt + '（' + Cards.describe(best) + '）', 'win');
      });
    } else {
      var w = inHand[0];
      w.chips += pot;
      winnersInfo.push({ amt: pot, winners: [{ id: w.id, name: w.name, hand: null, five: null, cat: null }] });
      log('🏆 ' + w.name + ' 收下底池 ' + pot + '（其余人弃牌）', 'win');
    }

    /* 对手 HUD：按本手行动时间线累计入池率 / 翻前加注率 / 摊牌 */
    var tl = G.handTimeline;
    G.players.forEach(function (p) {
      if (p.isHero || !p.hud || !p.hole || !p.hole.length) return;
      p.hud.hands++;
      var vp = false, pf = false;
      for (var ti = 0; ti < tl.length; ti++) {
        var a = tl[ti];
        if (a.pid !== p.id || a.blind || !a.kind || a.street !== 'preflop') continue;
        if (a.kind === 'call' || a.kind === 'raise') vp = true;
        if (a.kind === 'raise') pf = true;
      }
      if (vp) p.hud.vpip++;
      if (pf) p.hud.pfr++;
      if (showdown && !p.folded) {
        p.hud.sd++;
        var wonHud = winnersInfo.some(function (wi) {
          return wi.winners.some(function (x) { return x.id === p.id; });
        });
        if (wonHud) p.hud.sdw++;
      }
    });

    var hero0 = G.players[0];
    var heroWonPots = 0;
    winnersInfo.forEach(function (wi) {
      if (wi.winners.some(function (x) { return x.id === 0; })) heroWonPots++;
    });
    var heroDelta = G.startChips && G.startChips.length ? (hero0.chips - G.startChips[0]) : 0;

    G.result = {
      showdown: showdown, pots: winnersInfo, pot: pot, board: G.board.slice(), handNo: G.handNo,
      heroDelta: heroDelta, heroAllIn: !!hero0.allIn, heroFolded: !!hero0.folded,
      heroWonPots: heroWonPots, heroCat: (showdown && evals && evals[0]) ? evals[0].cat : null,
      bb: G.bb, sb: G.sb, ante: G.ante || 0, level: G.level,
      replay: {
        timeline: G.handTimeline.slice(),
        holes: G.players.map(function (p) {
          return { pid: p.id, name: p.name, hole: p.hole.slice(), folded: p.folded,
                   style: p.style ? p.style.name : '' };
        }),
        board: G.board.slice(), variant: G.variant, showdown: showdown
      }
    };

    /* 出局结算 */
    var busted = G.players.filter(function (p) { return !p.out && p.chips <= 0; });
    if (busted.length) {
      var remain = G.players.filter(function (p) { return !p.out && p.chips > 0; }).length;
      busted.forEach(function (p) {
        p.out = true;
        if (G.mode !== 'cash') p.place = remain + 1;
        log((G.mode === 'cash' ? '🚪 ' + p.name + ' 离桌（筹码耗尽）'
          : '❌ ' + p.name + ' 淘汰 · 第 ' + p.place + ' 名'), p.isHero ? 'hl' : '');
      });
    }
    emit('hand-result');
    return G.result;
  }

  /* ---------------- 结束 ---------------- */
  function standings() {
    var alive = G.players.filter(function (p) { return !p.out; })
      .sort(function (a, b) { return b.chips - a.chips; });
    var busted = G.players.filter(function (p) { return p.out; })
      .sort(function (a, b) { return (a.place || 99) - (b.place || 99); });
    var list = alive.concat(busted);
    /* 统一重排名次：存活在前（按筹码），淘汰在后（按淘汰先后），保证 1..N 连续不重复 */
    list.forEach(function (p, i) { p.place = i + 1; });
    return list.map(function (p) {
      return { name: p.name, place: p.place, chips: p.chips, isHero: p.isHero };
    });
  }

  function prizeFor(place, pool) {
    var share = place === 1 ? 0.5 : place === 2 ? 0.3 : place === 3 ? 0.2 : 0;
    return Math.round(pool * share);
  }

  function endGame() {
    if (!G || G.phase === 'over') return G ? G.summary : null;
    G.phase = 'over';
    G.toAct = -1; G.pending = [];
    var summary;
    if (G.mode === 'cash') {
      var chips = G.players[0].chips;
      summary = {
        mode: 'cash', profit: chips - G.cfg.stack, chips: chips, stack: G.cfg.stack,
        hands: G.handNo, left: false
      };
      log('—— 现金桌结束：' + (summary.profit >= 0 ? '+' : '') + summary.profit, 'win');
    } else {
      var hero = G.players[0];
      if (!hero.out) hero.place = 1;
      var pool = G.cfg.buyin * G.cfg.players;
      var prize = prizeFor(hero.place, pool);
      summary = {
        mode: 'tour', place: hero.place, prize: prize, net: prize - G.cfg.buyin,
        pool: pool, buyin: G.cfg.buyin, hands: G.handNo, left: false,
        standings: standings()
      };
      log('—— 比赛结束：你获得第 ' + hero.place + ' 名', 'win');
    }
    G.summary = summary;
    emit('game-over');
    return summary;
  }

  function nextHand() {
    if (!G) return false;
    if (needGameOver()) { endGame(); return false; }
    return startHand();
  }

  /* 主动离桌 */
  function leave() {
    if (!G || G.phase === 'over') return null;
    var hero = G.players[0];
    if (G.mode === 'cash') {
      G.summary = {
        mode: 'cash', profit: hero.chips - G.cfg.stack, chips: hero.chips,
        stack: G.cfg.stack, hands: G.handNo, left: true
      };
    } else {
      var aliveN = G.players.filter(function (p) { return !p.out; }).length;
      hero.out = true;
      hero.place = aliveN; /* 自己弃赛：排在仍在玩的人之后 */
      var pool = G.cfg.buyin * G.cfg.players;
      var prize = prizeFor(hero.place, pool);
      G.summary = {
        mode: 'tour', place: hero.place, prize: prize, net: prize - G.cfg.buyin,
        pool: pool, buyin: G.cfg.buyin, hands: G.handNo, left: true,
        standings: standings()
      };
    }
    G.phase = 'over';
    emit('game-over');
    return G.summary;
  }

  /* ---------------- AI ---------------- */
  function preflopStrength(hole) {
    var r1 = Cards.rank(hole[0]), r2 = Cards.rank(hole[1]);
    var hi = Math.max(r1, r2), lo = Math.min(r1, r2);
    var suited = Cards.suit(hole[0]) === Cards.suit(hole[1]);
    var s;
    if (r1 === r2) s = 0.52 + (hi / 12) * 0.44;
    else {
      s = 0.16 + (hi / 12) * 0.32 + (lo / 12) * 0.14;
      if (suited) s += 0.06;
      var gap = hi - lo;
      if (gap === 1) s += 0.07;
      else if (gap === 2) s += 0.045;
      else if (gap === 3) s += 0.02;
      if (hi >= 9 && lo >= 8) s += 0.06;
      if (hi === 12) s += 0.04;
    }
    return Math.min(0.97, s);
  }

  function handStrength(p) {
    var opp = inHandPlayers().filter(function (x) { return x.id !== p.id; }).length;
    if (opp <= 0) opp = 1;
    var eq = Cards.equity(p.hole, G.board, opp, 60, p.hole.length);
    var e = eq.win + eq.tie * 0.5;
    if (G.board.length === 0) {
      /* 奥马哈类翻前直接用蒙特卡洛胜率（4/5 张底牌没有简化口诀） */
      if (isOmaha()) return Math.max(0, Math.min(1, e));
      return Math.max(0, Math.min(1, preflopStrength(p.hole) * 0.35 + e * 0.65));
    }
    var ev = evalPlayer(p);
    var base;
    switch (ev.cat) {
      case 9: base = 1.0; break;
      case 8: base = 0.97; break;
      case 7: base = 0.93; break;
      case 6: base = 0.85; break;
      case 5: base = 0.78; break;
      case 4: base = 0.72; break;
      case 3: base = 0.60; break;
      case 2: base = 0.52; break;
      case 1: base = 0.34 + (ev.tie[0] / 12) * 0.16; break;
      default: base = 0.12 + (ev.tie[0] / 12) * 0.14; break;
    }
    return Math.max(0, Math.min(1, base * 0.4 + e * 0.6));
  }

  /* 降低挫败感：牌力一般时不无缘无故推全下（深码且非演牌时收着点） */
  function temper(target, strength, maxTo) {
    if (target >= maxTo && strength < 0.75 && maxTo > G.bb * 6 && Math.random() > 0.15) {
      target = Math.max(G.currentBet + G.minRaise, Math.floor(maxTo * 0.7));
      if (target > maxTo) target = maxTo;
    }
    return target;
  }

  function aiDecide(p) {
    var toCall = G.currentBet - p.committed;
    var pot = totalPot();
    var strength = handStrength(p);
    var diff = G.cfg.difficulty || 'normal';
    var noise = diff === 'easy' ? 0.30 : diff === 'hard' ? 0.07 : 0.16;
    var bias = diff === 'easy' ? -0.05 : 0;
    strength = Math.max(0, Math.min(1, strength + bias + (Math.random() - 0.5) * noise));

    var r = Math.random();
    var st = p.style || { call: 0, bluff: 0, raise: 1, bet: 0.6 };
    var bluff = (diff === 'hard' ? 0.10 : diff === 'normal' ? 0.07 : 0.04) + st.bluff;
    var maxTo = p.committed + p.chips;
    var minTo = G.currentBet + G.minRaise;
    if (minTo > maxTo) minTo = maxTo;

    /* AI 失误率（0 = 现状；>0 时按概率触发弱牌加注 / 好牌错弃 / 硬跟大注） */
    var blunderRate = Math.max(0, Math.min(50, Number(G.cfg.aiBlunder) || 0)) / 100;
    if (blunderRate > 0 && Math.random() < blunderRate) {
      var kind = Math.random();
      if (kind < 0.5) {
        if (p.chips > toCall && maxTo > G.currentBet) {
          var wild = Math.max(minTo, Math.floor(G.currentBet + Math.max(G.minRaise, pot * (0.7 + Math.random() * 0.6))));
          wild = Math.min(wild, maxTo);
          if (wild > G.currentBet) return { type: 'raise', amt: wild };
        }
      } else if (kind < 0.78) {
        return toCall <= 0 ? { type: 'check' } : { type: 'fold' };
      } else if (toCall > 0) {
        return { type: 'call' };
      }
    }

    if (toCall <= 0) {
      /* 可以过牌 */
      if (strength > 0.66 - st.call * 0.5 || r < bluff) {
        var frac = (diff === 'hard' ? 0.7 : diff === 'normal' ? 0.6 : 0.45) * st.bet;
        var betSize = strength > 0.9 && r < 0.4 ? pot : Math.max(G.bb, Math.round(pot * frac));
        var target = G.currentBet === 0
          ? Math.max(betSize, G.bb)
          : G.currentBet + Math.max(betSize, G.minRaise);
        target = Math.floor(Math.min(target, maxTo));
        if (target <= G.currentBet) target = Math.floor(maxTo);
        target = temper(target, strength, maxTo);
        return { type: 'raise', amt: target };
      }
      return { type: 'check' };
    }

    /* 需要跟注 */
    var callAmt = Math.min(toCall, p.chips);
    var potOdds = callAmt / (pot + callAmt);
    var margin = (diff === 'hard' ? 0.02 : diff === 'normal' ? 0.0 : -0.04) + st.call;
    if (strength + margin < potOdds) {
      if (callAmt <= G.bb && strength > 0.22 && r < 0.55) return { type: 'call' };
      return { type: 'fold' };
    }
    var raiseP = (strength > 0.75 ? 0.5 : strength > 0.55 ? 0.22 : (r < bluff * 0.5 ? 0.18 : 0)) * st.raise;
    if (p.chips > toCall && r < raiseP) {
      var size = strength > 0.85 ? pot : Math.round(pot * (0.55 + st.bet * 0.2));
      var t = Math.min(G.currentBet + Math.max(size, G.minRaise), maxTo);
      t = Math.floor(t);
      t = temper(t, strength, maxTo);
      if (t > G.currentBet) return { type: 'raise', amt: t };
    }
    return { type: 'call' };
  }

  function aiAct() {
    if (!G || G.phase !== 'betting') return false;
    var p = G.players[G.toAct];
    if (!p || p.isHero) return false;
    var a = aiDecide(p);
    if (doAction(a.type, a.amt)) return true;
    /* 兜底，保证推进 */
    if (doAction('call')) return true;
    if (doAction('check')) return true;
    return doAction('fold');
  }

  function heroAct(type, amt) {
    var p = G && G.phase === 'betting' ? G.players[G.toAct] : null;
    if (!p || !p.isHero) return false;
    return doAction(type, amt);
  }

  /* 给 UI 的当前行动信息 */
  function actionInfo() {
    if (!G || G.phase !== 'betting') return null;
    var p = G.players[G.toAct];
    if (!p) return null;
    var toCall = G.currentBet - p.committed;
    var maxTo = p.committed + p.chips;
    var minTo = G.currentBet + G.minRaise;
    if (minTo > maxTo) minTo = maxTo;
    return {
      pid: p.id, name: p.name, isHero: p.isHero,
      toCall: Math.min(toCall, p.chips), rawToCall: toCall,
      canCheck: toCall <= 0, pot: totalPot(),
      minTo: minTo, maxTo: maxTo, currentBet: G.currentBet,
      canRaise: p.chips > toCall, stack: p.chips
    };
  }

  return {
    LEVELS: LEVELS, STREET_NAMES: STREET_NAMES, AI_STYLES: AI_STYLES,
    structPreset: structPreset, normStructure: normStructure,
    newGame: newGame, state: state, setHandler: setHandler, rigHand: rigHand,
    startHand: startHand, nextHand: nextHand, runoutStep: runoutStep,
    doAction: doAction, aiAct: aiAct, heroAct: heroAct, actionInfo: actionInfo,
    computePots: computePots, finishHand: finishHand, needGameOver: needGameOver,
    endGame: endGame, leave: leave,
    totalPot: totalPot, inHandPlayers: inHandPlayers, alivePlayers: alivePlayers
  };
})();
