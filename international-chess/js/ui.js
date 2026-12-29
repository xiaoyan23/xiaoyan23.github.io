/* ============ 国际象棋 · 界面与交互 ============
   路由：#/ 菜单 · #/game 对局 · #/settings 设置 · #/about 关于
   模式：本地 AI 人机对战 / 同屏双人；含合法走法高亮、提示、悔棋、认输、和棋、SAN 记谱 */
var UI = (function () {
  'use strict';

  var VERSION = 'V0.1.0';
  var GLYPH = {
    w: { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙' },
    b: { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' }
  };
  var START_COUNT = { P: 8, N: 2, B: 2, R: 2, Q: 1 };
  var CHANGELOG = [
    {
      v: VERSION, date: '2026-12-29', cur: true,
      items: [
        '新增完整国际象棋规则引擎：王车易位、吃过路兵、升变、将军、将死、逼和、50 步规则、三次重复局面与子力不足判和',
        '新增本地 AI 人机对战（轻松 / 普通 / 老手三档）与同屏双人对战，支持执白、执黑与随机执子',
        '新增合法走法高亮、走法提示、悔棋、认输、提议和棋、标准代数记谱与走子列表',
        '新增 4 套低饱和界面主题、4 套棋盘配色与 80%–130% UI 比例滑杆，设置与战绩本地保存'
      ]
    }
  ];

  var G = null;              /* 当前对局 */
  var modalHandler = null;   /* { ok, cancel } */
  var toastTimer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function hash() { return (window.location.hash || '').replace(/^#\/?/, ''); }
  function sideName(c) { return c === 'w' ? '白方' : '黑方'; }
  function pieceName(p) {
    return { K: '王', Q: '后', R: '车', B: '象', N: '马', P: '兵' }[Engine.typeOf(p)] || '';
  }

  /* ---------- 音效（Web Audio，静音可关） ---------- */
  var audioCtx = null;
  function beep(freq, dur, type) {
    if (!App.S.sound) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = audioCtx || new Ctx();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.06, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur);
    } catch (e) {}
  }
  function soundMove(m) { beep(m.captured ? 320 : 520, 0.07, 'triangle'); }
  function soundEnd(st) {
    if (st.result === 'draw') { beep(360, 0.18); setTimeout(function () { beep(300, 0.22); }, 140); }
    else { beep(520, 0.14); setTimeout(function () { beep(700, 0.25); }, 130); }
  }

  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  /* ---------- 弹窗 ---------- */
  function showModal(cfg) {
    var mask = document.getElementById('modalMask');
    document.getElementById('modalTitle').textContent = cfg.title || '';
    document.getElementById('modalBody').innerHTML = cfg.body || '';
    var btns = document.getElementById('modalBtns');
    if (cfg.hideBtns) {
      btns.hidden = true;
    } else {
      btns.hidden = false;
      document.getElementById('modalOk').textContent = cfg.okText || '确定';
      document.getElementById('modalCancel').textContent = cfg.cancelText || '取消';
      document.getElementById('modalCancel').hidden = !cfg.onCancel;
    }
    modalHandler = cfg;
    mask.hidden = false;
  }
  function closeModal() {
    document.getElementById('modalMask').hidden = true;
    modalHandler = null;
  }

  /* ---------- 公共片段 ---------- */
  function topbar(active, sub) {
    return '<header class="topbar">' +
      '<div class="brand"><span class="logo">♞</span><div>' +
      '<h1>国际象棋</h1><div class="sub">小严23 · ' + VERSION + (sub ? ' · ' + sub : '') + '</div>' +
      '</div></div>' +
      '<nav class="topbar-acts">' +
      (active === 'game' ? '<button class="btn ghost" data-nav="menu">← 菜单</button>' : '') +
      '<a class="btn ghost" href="../games/">小游戏列表</a>' +
      '<button class="btn' + (active === 'settings' ? ' primary' : '') + '" data-nav="settings">⚙ 设置</button>' +
      '<button class="btn' + (active === 'about' ? ' primary' : '') + '" data-nav="about">ℹ 关于</button>' +
      '</nav></header>';
  }
  function footer() {
    return '<footer class="foot">' +
      '<a class="foot-link" href="#/">← 回到开始菜单</a>' +
      ' · <a class="foot-link" href="../games/">← 返回小游戏列表</a>' +
      '</footer>';
  }
  function seg(key, opts, cur, disabled) {
    return '<div class="seg">' + opts.map(function (o) {
      return '<button class="btn' + (o[1] === cur ? ' on' : '') + '" data-set="' + key +
        '" data-val="' + o[1] + '"' + (disabled ? ' disabled' : '') + '>' + o[0] + '</button>';
    }).join('') + '</div>';
  }
  function swatches(key, list, cur, board) {
    return '<div class="swatches">' + list.map(function (o) {
      var dot = board
        ? '<span class="dot two" style="--c1:' + o.c1 + ';--c2:' + o.c2 + '"></span>'
        : '<span class="dot one" style="--c1:' + o.c1 + '"></span>';
      return '<button class="swatch' + (o.id === cur ? ' on' : '') + '" data-set="' + key +
        '" data-val="' + o.id + '">' + dot + esc(o.name) + '</button>';
    }).join('') + '</div>';
  }
  function switchRow(key, title, desc, on) {
    return '<div class="switch-row"><div><div class="sr-t">' + title + '</div>' +
      '<div class="sr-d">' + desc + '</div></div>' +
      '<div class="switch' + (on ? ' on' : '') + '" data-switch="' + key + '" role="switch" aria-checked="' + !!on + '"></div></div>';
  }
  function scaleField() {
    var s = App.S.uiScale;
    return '<div class="field"><label>UI 比例 <b id="v-uiScale">' + s + '%</b></label>' +
      '<input type="range" min="80" max="130" step="5" value="' + s + '" data-slider="uiScale" style="width:100%">' +
      '<div class="fhint">同时缩放棋盘、文字与控件（80% 小 → 130% 大），即时保存</div></div>';
  }

  /* ---------- 开始菜单 ---------- */
  function viewMenu() {
    var S = App.S;
    var isPvp = S.mode === 'pvp';
    return topbar('menu', '开始菜单') +
      '<div class="wrap">' +
      '<div class="menu-hero"><div class="logo-big">♞</div>' +
      '<h1>国际象棋</h1><div class="sub">完整规则 · 本地 AI 人机对战 / 同屏双人</div></div>' +

      '<section class="panel"><h2>选择模式</h2>' +
      '<div class="mode-grid">' +
      '<div class="mode-card' + (!isPvp ? ' on' : '') + '" data-mode="ai">' +
      '<div class="mname">♟ 本地 AI 人机对战</div>' +
      '<div class="mdesc">与本机 AI 对弈，三档难度任选，可执白、执黑或随机。全程离线计算。</div></div>' +
      '<div class="mode-card' + (isPvp ? ' on' : '') + '" data-mode="pvp">' +
      '<div class="mname">♔♚ 同屏双人对战</div>' +
      '<div class="mdesc">白方与黑方轮流在同一块棋盘上落子，适合面对面切磋。</div></div>' +
      '</div>' +
      '<div class="row mt" style="justify-content:center">' +
      '<button class="btn primary big" data-act="start">开始对弈 →</button></div>' +
      '</section>' +

      '<section class="panel"><h2>开局设置 <span class="dim">（设置页也可修改）</span></h2>' +
      '<div class="form-grid">' +
      '<div class="field"><label>AI 难度</label>' +
      seg('difficulty', [['轻松', 'easy'], ['普通', 'normal'], ['老手', 'hard']], S.difficulty, isPvp) +
      '<div class="fhint">轻松：浅层带随机；普通：2 层静态搜索；老手：迭代加深 3–4 层</div></div>' +
      '<div class="field"><label>你的执子</label>' +
      seg('side', [['执白先手', 'w'], ['执黑后手', 'b'], ['随机', 'random']], S.side, isPvp) +
      '<div class="fhint">' + (isPvp ? '同屏双人由白方先走' : '人机模式生效；执黑时 AI 先走') + '</div></div>' +
      '<div class="field"><label>界面主题</label>' + swatches('theme', App.THEMES, S.theme) + '</div>' +
      '<div class="field"><label>棋盘配色</label>' + swatches('board', App.BOARDS, S.board, true) + '</div>' +
      '</div><div class="mt">' + scaleField() + '</div></section>' +

      '<section class="panel"><h2>玩法速览</h2>' +
      '<p class="muted">点击己方棋子查看合法落点，再点目标格走子；兵到底线可自选升变为后、车、象、马。' +
      '支持王车易位、吃过路兵、合法走法高亮、提示、悔棋、认输与提议和棋。' +
      '人机与双人对局均可随时悔棋，战绩与选项仅保存在本机浏览器。</p>' +
      '<div class="row wrap"><button class="btn" data-nav="settings">⚙ 全部设置</button>' +
      '<button class="btn ghost" data-nav="about">ℹ 规则与关于</button></div></section>' +
      footer() + '</div>';
  }

  /* ---------- 设置页 ---------- */
  function viewSettings() {
    var S = App.S, st = App.stats;
    return topbar('settings', '设置') +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>配色与外观</h2>' +
      '<div class="field"><label>界面主题（低饱和）</label>' + swatches('theme', App.THEMES, S.theme) +
      '<div class="fhint">只改变本页配色，不影响其他小游戏</div></div>' +
      '<div class="field mt"><label>棋盘配色</label>' + swatches('board', App.BOARDS, S.board, true) +
      '<div class="fhint">深浅格与落点高亮同步切换</div></div>' +
      '<div class="field mt">' + scaleField() + '</div></section>' +

      '<section class="panel"><h2>默认开局参数</h2>' +
      '<div class="form-grid">' +
      '<div class="field"><label>默认模式</label>' +
      seg('mode', [['本地 AI 人机', 'ai'], ['同屏双人', 'pvp']], S.mode) + '</div>' +
      '<div class="field"><label>AI 难度</label>' +
      seg('difficulty', [['轻松', 'easy'], ['普通', 'normal'], ['老手', 'hard']], S.difficulty) + '</div>' +
      '<div class="field"><label>人机执子</label>' +
      seg('side', [['执白先手', 'w'], ['执黑后手', 'b'], ['随机', 'random']], S.side) + '</div>' +
      '</div></section>' +

      '<section class="panel"><h2>对局辅助</h2>' +
      switchRow('showLegal', '合法走法高亮', '选中棋子后显示可走格与可吃子提示', S.showLegal) +
      switchRow('showLast', '最后一步标记', '在棋盘上标出双方最近一次起止格', S.showLast) +
      switchRow('showCoords', '棋盘坐标', '显示 a–h 与 1–8 坐标', S.showCoords) +
      switchRow('sound', '音效', '落子、吃子与终局提示音', S.sound) +
      '</section>' +

      '<section class="panel"><h2>本地战绩 <span class="dim">（仅存在本机浏览器）</span></h2>' +
      '<div class="stat-grid">' +
      '<div class="stat"><div class="v">' + st.games + '</div><div class="k">总对局</div></div>' +
      '<div class="stat"><div class="v">' + st.wins + '</div><div class="k">人机胜</div></div>' +
      '<div class="stat"><div class="v">' + st.losses + '</div><div class="k">人机负</div></div>' +
      '<div class="stat"><div class="v">' + st.draws + '</div><div class="k">人机和</div></div>' +
      '<div class="stat"><div class="v">' + st.pvp + '</div><div class="k">双人对局</div></div>' +
      '</div>' +
      '<div class="row wrap mt"><button class="btn danger" data-act="clear-stats">清空战绩</button>' +
      '<button class="btn" data-act="reset-settings">恢复默认设置</button></div></section>' +
      footer() + '</div>';
  }

  /* ---------- 关于页 ---------- */
  function viewAbout() {
    var log = CHANGELOG.map(function (e) {
      return '<div class="logentry' + (e.cur ? ' cur' : '') + '">' +
        '<div class="logver"><span class="ver">' + e.v + '</span>' +
        (e.cur ? '<span class="badge">当前</span>' : '') +
        '<span class="dim">' + e.date + '</span></div>' +
        '<ul>' + e.items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    }).join('');
    return topbar('about', '关于') +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>关于</h2>' +
      '<p class="muted">一个纯本地运行的国际象棋网页：完整 FIDE 规则引擎，支持本地 AI 人机对战与同屏双人热座。' +
      'AI 在本机完成计算，不联网、不上传任何数据，设置与战绩只存在你的浏览器里。</p>' +
      '<div class="row wrap mt" style="gap:16px">' +
      '<span class="hint">版本 <b class="gold-t">' + VERSION + '</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：单机 / AI / 双人 · 纯本地存档</span></div></section>' +

      '<section class="panel"><h2>规则与操作</h2>' +
      '<ul class="rule-list">' +
      '<li>白方先走；点己方棋子显示合法落点，再点目标格完成走子，点其他己方棋子可改选。</li>' +
      '<li>兵首次可走两格；对方兵可沿斜线「吃过路兵」；兵到底线弹窗自选升变为后、车、象或马。</li>' +
      '<li>王与车未动、路径无子且王不经过受攻击格时可王车易位（短易位 O-O / 长易位 O-O-O）。</li>' +
      '<li>将死分胜负；逼和、50 步规则（100 半回合）、三次重复局面、子力不足均判和。</li>' +
      '<li>对局中可用「提示」获取一步建议、「悔棋」回退、「认输」结束或「提议和棋」协商。</li>' +
      '</ul></section>' +

      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +

      '<section class="panel"><h2>更新日志 <span class="dim">当前版本 ' + VERSION + '（0.x 为公测阶段）</span></h2>' +
      '<div class="log">' + log + '</div></section>' +
      footer() + '</div>';
  }

  /* ---------- 对局状态与走子 ---------- */
  function startGame(mode) {
    var S = App.S;
    var player = 'w', aiColor = null;
    if (mode === 'ai') {
      player = S.side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : S.side;
      aiColor = Engine.opp(player);
    }
    G = {
      s: Engine.newGame(), mode: mode, difficulty: S.difficulty,
      playerColor: player, aiColor: aiColor,
      gameOver: false, result: null, counted: false,
      selected: -1, legal: [], hint: null, pendingPromo: null,
      aiTimer: null, hintTimer: null
    };
    window.location.hash = '#/game';
    render();
    maybeAI();
  }
  function stopTimers() {
    if (!G) return;
    clearTimeout(G.aiTimer); clearTimeout(G.hintTimer);
    G.aiTimer = null; G.hintTimer = null;
  }
  function statusText() {
    if (!G) return '';
    var S = G.s, st = Engine.status(S);
    if (G.gameOver && G.result) return G.result.detail;
    var modeTag = G.mode === 'ai' ? '人机 · ' + App.DIFF_NAMES[G.difficulty] + ' · 执' + (G.playerColor === 'w' ? '白' : '黑')
      : '同屏双人';
    if (G.mode === 'ai' && S.turn === G.aiColor) return 'AI 思考中… <span class="dim">' + modeTag + '</span>';
    var check = st.check ? ' · <span class="red-t">被将军！</span>' : '';
    return sideName(S.turn) + '走棋' + check + ' <span class="dim">' + modeTag + ' · 第 ' + S.full + ' 回合</span>';
  }
  function doMove(m) {
    if (!G || G.gameOver || !m) return;
    var rec = Engine.play(G.s, m);
    G.selected = -1; G.legal = []; G.hint = null; G.pendingPromo = null;
    soundMove(m);
    var st = Engine.status(G.s);
    if (st.over) { finish({ result: st.result, label: st.label, detail: st.detail, reason: st.reason }); return; }
    render();
    maybeAI();
  }
  function finish(result) {
    if (!G) return;
    G.gameOver = true;
    G.result = result;
    G.selected = -1; G.legal = []; G.hint = null; G.pendingPromo = null;
    if (!G.counted) { App.recordResult(G.mode, result.result, G.playerColor); G.counted = true; }
    soundEnd(result);
    render();
    showModal({
      title: result.label,
      body: '<p class="muted">' + esc(result.detail) + '</p>',
      okText: '再来一局', cancelText: '返回菜单',
      onOk: function () { closeModal(); startGame(G.mode); },
      onCancel: function () { closeModal(); window.location.hash = '#/'; render(); }
    });
  }
  function maybeAI() {
    if (!G || G.mode !== 'ai' || G.gameOver || !G.aiColor || G.s.turn !== G.aiColor) return;
    clearTimeout(G.aiTimer);
    G.aiTimer = setTimeout(function () {
      G.aiTimer = null;
      if (!G || G.gameOver || G.s.turn !== G.aiColor || hash() !== 'game') return;
      var m = AI.bestMove(G.s, G.difficulty);
      if (m) doMove(m);
    }, 150);
  }
  function canHumanMove() {
    if (!G || G.gameOver) return false;
    if (G.mode === 'ai' && G.s.turn !== G.playerColor) return false;
    return true;
  }
  function onSquare(sq) {
    if (!canHumanMove()) return;
    var S = G.s, p = S.board[sq];
    /* 已选中且目标为合法走法 */
    for (var i = 0; i < G.legal.length; i++) {
      if (G.legal[i].to === sq) {
        if (G.legal[i].flags & Engine.PROMO) {
          G.pendingPromo = G.legal[i];
          showPromoModal(G.pendingPromo);
          return;
        }
        doMove(G.legal[i]);
        return;
      }
    }
    /* 点己方棋子改选 */
    if (p && Engine.colorOf(p) === S.turn) {
      if (G.selected === sq) { G.selected = -1; G.legal = []; }
      else { G.selected = sq; G.legal = Engine.legalMoves(S, sq, S.turn); }
    } else { G.selected = -1; G.legal = []; }
    drawBoard();
  }
  function showPromoModal(m) {
    var color = Engine.colorOf(m.piece);
    var opts = [['Q', '后'], ['R', '车'], ['B', '象'], ['N', '马']];
    var body = '<p class="muted">兵抵达底线，请选择升变棋子：</p><div class="promo-grid">' +
      opts.map(function (o) {
        return '<button class="promo-btn" data-promo="' + o[0] + '"><span class="pg">' +
          GLYPH[color][o[0]] + '</span><span class="pt">' + o[1] + '</span></button>';
      }).join('') + '</div>';
    showModal({ title: '兵升变', body: body, hideBtns: true });
  }
  function doHint() {
    if (!canHumanMove() || !G) return;
    var m = AI.bestMove(G.s, 'normal');
    if (!m) return;
    G.hint = { from: m.from, to: m.to };
    drawBoard();
    toast('建议走法：' + Engine.sqName(m.from) + ' → ' + Engine.sqName(m.to));
    clearTimeout(G.hintTimer);
    G.hintTimer = setTimeout(function () { if (G) { G.hint = null; drawBoard(); } }, 2800);
  }
  function doUndo() {
    if (!G || !G.s.san.length) { toast('暂无可悔的走法'); return; }
    stopTimers();
    var plies = 1;
    if (G.mode === 'ai' && G.s.san[G.s.san.length - 1].color === G.aiColor && G.s.san.length >= 2) plies = 2;
    for (var i = 0; i < plies; i++) Engine.undo(G.s);
    if (G.gameOver && G.counted) { App.undoResult(G.mode, G.result.result, G.playerColor); G.counted = false; }
    G.gameOver = false; G.result = null; G.selected = -1; G.legal = []; G.hint = null; G.pendingPromo = null;
    render();
    maybeAI();
  }
  function doResign() {
    if (!canHumanMove()) return;
    var resigner = G.mode === 'ai' ? G.playerColor : G.s.turn;
    var winner = Engine.opp(resigner);
    showModal({
      title: '确认认输',
      body: '<p class="muted">' + sideName(resigner) + '认输，' + sideName(winner) + '获胜。是否继续？</p>',
      okText: '确认认输', cancelText: '继续对局',
      onOk: function () {
        closeModal();
        finish({ result: winner, label: winner === 'w' ? '白方胜' : '黑方胜',
          detail: sideName(resigner) + '认输 · ' + sideName(winner) + '获胜', reason: 'resign' });
      },
      onCancel: function () { closeModal(); }
    });
  }
  function doDrawOffer() {
    if (!canHumanMove()) return;
    if (G.mode === 'ai') {
      var evalWhite = AI.evaluate(G.s);
      var aiAdv = G.aiColor === 'w' ? evalWhite : -evalWhite;
      if (aiAdv < 150) {
        finish({ result: 'draw', label: '和棋', detail: '双方同意和棋（AI 接受提议）', reason: 'agreement' });
      } else {
        toast('AI 评估局面占优，拒绝了和棋提议');
      }
      return;
    }
    var proposer = sideName(G.s.turn), other = sideName(Engine.opp(G.s.turn));
    showModal({
      title: '提议和棋',
      body: '<p class="muted">' + proposer + '提议和棋，' + other + '是否接受？</p>',
      okText: '接受和棋', cancelText: '拒绝',
      onOk: function () {
        closeModal();
        finish({ result: 'draw', label: '和棋', detail: '双方同意和棋', reason: 'agreement' });
      },
      onCancel: function () { closeModal(); toast(other + '拒绝了和棋提议'); }
    });
  }

  /* ---------- 吃子与子力 ---------- */
  function capturedInfo(s) {
    var takenByW = [], takenByB = [], adv = 0;
    for (var t in START_COUNT) {
      var missingW = START_COUNT[t] - count(s.board, t.toUpperCase());
      var missingB = START_COUNT[t] - count(s.board, t.toLowerCase());
      for (var i = 0; i < missingW; i++) { takenByW.push(GLYPH.w[t]); }
      for (i = 0; i < missingB; i++) { takenByB.push(GLYPH.b[t]); }
      adv += (missingB - missingW) * AI.VAL[t];
    }
    function count(board, ch) { var n = 0; for (var k = 0; k < 64; k++) if (board[k] === ch) n++; return n; }
    return { byW: takenByW.join(''), byB: takenByB.join(''), adv: adv };
  }

  /* ---------- 走子列表 ---------- */
  function movesHTML(s) {
    if (!s.san.length) return '<div class="hint">尚未走子，白方先行。</div>';
    var rows = [], i;
    for (i = 0; i < s.san.length; i += 2) {
      var no = Math.floor(i / 2) + 1;
      var w = s.san[i] ? s.san[i].san : '';
      var b = s.san[i + 1] ? s.san[i + 1].san : '';
      rows.push('<div class="mv-row' + (i + 2 >= s.san.length ? ' cur' : '') + '">' +
        '<span class="mv-no">' + no + '.</span><span class="mv-w">' + esc(w) + '</span>' +
        '<span class="mv-b">' + esc(b) + '</span></div>');
    }
    return rows.join('');
  }

  /* ---------- 棋盘绘制 ---------- */
  function boardSize() {
    var scale = App.S.uiScale / 100;
    var wrap = document.querySelector('.board-wrap');
    var avail = wrap ? wrap.clientWidth : 560;
    if (wrap) {
      var cs = window.getComputedStyle ? window.getComputedStyle(wrap) : null;
      if (cs) avail -= (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + 2;
    }
    if (!avail || avail < 200) avail = 480;
    return Math.floor(Math.min(avail, 560 * scale));
  }
  function drawBoard() {
    var canvas = document.getElementById('board');
    if (!canvas || !G) return;
    var size = boardSize();
    if (size < 80) size = 320;
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    var dpr = (window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr); canvas.height = Math.round(size * dpr);
    var ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;   /* jsdom 等无 canvas 环境 */
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var sq = size / 8, s = G.s, S = App.S;
    var cs = window.getComputedStyle ? window.getComputedStyle(document.body) : null;
    var light = (cs && cs.getPropertyValue('--sq-light').trim()) || '#e4d7bf';
    var dark = (cs && cs.getPropertyValue('--sq-dark').trim()) || '#a98e6b';
    var hi = (cs && cs.getPropertyValue('--sq-hi').trim()) || 'rgba(224,164,88,.45)';
    var gold = (cs && cs.getPropertyValue('--gold').trim()) || '#e0a458';
    var last = s.san.length ? s.san[s.san.length - 1].move : null;
    var st = Engine.status(s);

    for (var r = 0; r < 8; r++) {
      for (var c = 0; c < 8; c++) {
        var idx = r * 8 + c, x = c * sq, y = r * sq;
        var isLight = (r + c) % 2 === 0;
        ctx.fillStyle = isLight ? light : dark;
        ctx.fillRect(x, y, sq + 0.5, sq + 0.5);
        if (S.showLast && last && (idx === last.from || idx === last.to)) {
          ctx.fillStyle = hi;
          ctx.fillRect(x, y, sq + 0.5, sq + 0.5);
        }
        if (G.hint && (idx === G.hint.from || idx === G.hint.to)) {
          ctx.fillStyle = 'rgba(63,185,80,.34)';
          ctx.fillRect(x, y, sq + 0.5, sq + 0.5);
        }
        if (idx === G.selected) {
          ctx.fillStyle = 'rgba(224,164,88,.55)';
          ctx.fillRect(x, y, sq + 0.5, sq + 0.5);
        }
        if (st.check && idx === s.ksq[s.turn]) {
          ctx.fillStyle = 'rgba(229,83,75,.55)';
          ctx.fillRect(x, y, sq + 0.5, sq + 0.5);
        }
      }
    }
    /* 坐标 */
    if (S.showCoords) {
      ctx.font = '600 ' + Math.max(9, Math.round(sq * 0.19)) + 'px system-ui, sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      for (c = 0; c < 8; c++) {
        ctx.fillStyle = (7 + c) % 2 === 0 ? 'rgba(28,24,20,.72)' : 'rgba(246,240,228,.82)';
        ctx.fillText('abcdefgh'[c], c * sq + 3, 7 * sq + 3);
      }
      ctx.textAlign = 'top'; ctx.textBaseline = 'middle';
      for (r = 0; r < 8; r++) {
        ctx.fillStyle = (r + 0) % 2 === 0 ? 'rgba(246,240,228,.82)' : 'rgba(28,24,20,.72)';
        ctx.fillText(String(8 - r), 3, r * sq + sq * 0.5);
      }
    }
    /* 合法落点 */
    if (S.showLegal && G.selected >= 0 && G.legal.length) {
      for (var i = 0; i < G.legal.length; i++) {
        var m = G.legal[i], lc = m.to % 8, lr = m.to >> 3;
        var cx = lc * sq + sq / 2, cy = lr * sq + sq / 2;
        if (m.captured) {
          ctx.beginPath(); ctx.arc(cx, cy, sq * 0.41, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(30,32,36,.62)'; ctx.lineWidth = Math.max(2, sq * 0.075); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(cx, cy, sq * 0.14, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(30,32,36,.42)'; ctx.fill();
        }
      }
    }
    /* 棋子 */
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = Math.round(sq * 0.78) + 'px "Segoe UI Symbol", "Apple Symbols", "DejaVu Sans", serif';
    ctx.lineJoin = 'round';
    for (idx = 0; idx < 64; idx++) {
      var p = s.board[idx];
      if (!p) continue;
      var pc = Engine.colorOf(p), pt = Engine.typeOf(p);
      var px = (idx % 8) * sq + sq / 2, py = (idx >> 3) * sq + sq * 0.54;
      ctx.lineWidth = Math.max(1, sq * 0.04);
      ctx.strokeStyle = pc === 'w' ? '#2a241c' : '#f2eadc';
      ctx.fillStyle = pc === 'w' ? '#f8f3e8' : '#1c1917';
      ctx.strokeText(GLYPH[pc][pt], px, py);
      ctx.fillText(GLYPH[pc][pt], px, py);
    }
    /* 选中框 */
    if (G.selected >= 0) {
      ctx.strokeStyle = gold; ctx.lineWidth = Math.max(2, sq * 0.055);
      ctx.strokeRect((G.selected % 8) * sq + 1, (G.selected >> 3) * sq + 1, sq - 2, sq - 2);
    }
  }

  /* ---------- 对局页 ---------- */
  function viewGame() {
    if (!G) return viewMenu();
    var s = G.s, cap = capturedInfo(s), st = Engine.status(s);
    var canAct = canHumanMove();
    var cr = (s.castling & 1 ? 'K' : '') + (s.castling & 2 ? 'Q' : '') +
             (s.castling & 4 ? 'k' : '') + (s.castling & 8 ? 'q' : '') || '无';
    return topbar('game', '对局中') +
      '<div class="wrap"><div class="actionbar">' +
      '<div class="status-line">' + statusText() + '</div>' +
      '<div class="act-btns">' +
      '<button class="btn" data-act="hint"' + (canAct ? '' : ' disabled') + '>💡 提示</button>' +
      '<button class="btn" data-act="undo"' + (s.san.length ? '' : ' disabled') + '>↶ 悔棋</button>' +
      '<button class="btn" data-act="draw"' + (canAct ? '' : ' disabled') + '>🤝 提议和棋</button>' +
      '<button class="btn danger" data-act="resign"' + (canAct ? '' : ' disabled') + '>🏳 认输</button>' +
      '<button class="btn" data-act="restart">↻ 重开</button>' +
      '</div></div>' +
      '<div class="game-main"><div class="table-col">' +
      '<div class="board-wrap"><canvas id="board" aria-label="国际象棋棋盘"></canvas></div>' +
      '<div class="captured-bar">' +
      '<div class="cap-side"><span class="dim">白方吃子</span><span class="cap-glyphs">' + (cap.byW || '—') + '</span></div>' +
      '<span class="cap-adv">' + (cap.adv > 0 ? '白 +' + Math.round(cap.adv / 100) : cap.adv < 0 ? '黑 +' + Math.round(-cap.adv / 100) : '均势') + '</span>' +
      '<div class="cap-side"><span class="cap-glyphs">' + (cap.byB || '—') + '</span><span class="dim">黑方吃子</span></div>' +
      '</div></div>' +
      '<aside class="side-col">' +
      '<div class="logbox"><div class="lt">走子记录（SAN）</div><div class="llist">' + movesHTML(s) + '</div></div>' +
      '<section class="panel" style="margin:0"><h2>局面信息</h2><div class="side-info">' +
      '模式：<b>' + (G.mode === 'ai' ? '本地 AI 人机（' + App.DIFF_NAMES[G.difficulty] + ' · 执' + (G.playerColor === 'w' ? '白' : '黑') + '）' : '同屏双人') + '</b><br>' +
      '当前回合：<b>' + sideName(s.turn) + '</b>' + (st.check ? ' <span class="red-t">（将军）</span>' : '') + '<br>' +
      '易位权：<b>' + cr + '</b> · 50 步计数：<b>' + s.half + '/100</b><br>' +
      '已走：<b>' + s.san.length + '</b> 半回合 · 第 <b>' + s.full + '</b> 回合' +
      '</div></section>' +
      '<section class="panel" style="margin:0"><h2>快捷键</h2><div class="hint">' +
      '点击棋子选子 / 落子；Esc 取消弹窗或选择；Ctrl+Z 悔棋。' +
      '</div></section>' +
      '</aside></div></div>';
  }

  /* ---------- 渲染与事件 ---------- */
  function render() {
    var v = hash() || 'menu';
    if (v === 'settings' || v === 'about' || v === 'game') {
      /* 离开对局页时停掉 AI 计时，避免后台落子 */
      if (v !== 'game' && G) stopTimers();
    }
    var app = document.getElementById('app');
    if (!app) return;
    if (v === 'settings') app.innerHTML = viewSettings();
    else if (v === 'about') app.innerHTML = viewAbout();
    else if (v === 'game' && G) app.innerHTML = viewGame();
    else app.innerHTML = viewMenu();
    if (v === 'game' && G) drawBoard();
  }

  function onSetting(key, val) {
    var S = App.S;
    if (['mode', 'difficulty', 'side', 'theme', 'board'].indexOf(key) >= 0) S[key] = val;
    if (key === 'theme' || key === 'board') App.applyLook();
    App.saveSet();
    render();
  }

  function handleClick(e) {
    var t = e.target;
    if (!t) return;
    var el;
    /* 棋盘落子（事件委托，避免重渲染后监听丢失） */
    if (t.id === 'board') {
      var rect = t.getBoundingClientRect();
      if (rect.width && rect.height) {
        var bc = Math.floor((e.clientX - rect.left) / rect.width * 8);
        var br = Math.floor((e.clientY - rect.top) / rect.height * 8);
        if (bc >= 0 && bc < 8 && br >= 0 && br < 8) onSquare(br * 8 + bc);
      }
      return;
    }
    /* 弹窗内按钮 */
    if ((el = t.closest('[data-promo]')) && G && G.pendingPromo) {
      var pr = el.getAttribute('data-promo');
      var promo = Engine.colorOf(G.pendingPromo.piece) === 'w' ? pr.toUpperCase() : pr;
      var m = Engine.findMove(G.s, G.pendingPromo.from, G.pendingPromo.to, promo);
      closeModal();
      if (m) doMove(m);
      return;
    }
    if (t.id === 'modalOk') {
      var fn = modalHandler && modalHandler.onOk;
      closeModal(); if (fn) fn(); return;
    }
    if (t.id === 'modalCancel') {
      var cfn = modalHandler && modalHandler.onCancel;
      closeModal(); if (cfn) cfn(); return;
    }
    if (t.id === 'modalMask' && modalHandler && !modalHandler.hideBtns) { closeModal(); return; }

    if ((el = t.closest('[data-nav]'))) {
      var nav = el.getAttribute('data-nav');
      window.location.hash = nav === 'menu' ? '#/' : '#/' + nav;
      render(); return;
    }
    if ((el = t.closest('[data-mode]'))) {
      App.S.mode = el.getAttribute('data-mode');
      App.saveSet(); render(); return;
    }
    if ((el = t.closest('[data-set]')) && !el.disabled) {
      onSetting(el.getAttribute('data-set'), el.getAttribute('data-val')); return;
    }
    if ((el = t.closest('[data-switch]'))) {
      var k = el.getAttribute('data-switch');
      App.S[k] = !App.S[k];
      App.applyLook(); App.saveSet(); render(); return;
    }
    if ((el = t.closest('[data-act]'))) {
      var act = el.getAttribute('data-act');
      if (act === 'start') startGame(App.S.mode);
      else if (act === 'hint') doHint();
      else if (act === 'undo') doUndo();
      else if (act === 'resign') doResign();
      else if (act === 'draw') doDrawOffer();
      else if (act === 'restart') { if (G) startGame(G.mode); }
      else if (act === 'clear-stats') {
        showModal({ title: '清空战绩', body: '<p class="muted">将清除本机保存的所有对局统计，确定吗？</p>',
          okText: '清空', onOk: function () { App.clearStats(); render(); toast('战绩已清空'); } });
      } else if (act === 'reset-settings') {
        showModal({ title: '恢复默认设置', body: '<p class="muted">主题、棋盘配色、UI 比例与全部选项将恢复默认。</p>',
          okText: '恢复默认', onOk: function () { App.resetSettings(); render(); toast('已恢复默认设置'); } });
      }
      return;
    }
  }

  function handleInput(e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-slider]') : null;
    if (!el) return;
    var key = el.getAttribute('data-slider');
    if (key === 'uiScale') {
      var val = Math.max(80, Math.min(130, Math.round(Number(el.value))));
      App.S.uiScale = val;
      App.applyLook(); App.saveSet();
      var label = document.getElementById('v-uiScale');
      if (label) label.textContent = val + '%';   /* 只更新当前滑杆自己的标题 */
      if (G && hash() === 'game') drawBoard();
    }
  }

  function handleKey(e) {
    if (e.key === 'Escape') {
      var mask = document.getElementById('modalMask');
      if (mask && !mask.hidden) {
        var cfn = modalHandler && modalHandler.onCancel;
        closeModal(); if (cfn) cfn();
      } else if (G && G.pendingPromo) { G.pendingPromo = null; }
      else if (G && G.selected >= 0) { G.selected = -1; G.legal = []; drawBoard(); }
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
      if (hash() === 'game') { e.preventDefault(); doUndo(); }
    }
  }

  function bind() {
    document.addEventListener('click', handleClick);
    document.addEventListener('input', handleInput);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', function () { if (G && hash() === 'game') drawBoard(); });
  }

  return {
    VERSION: VERSION, bind: bind, render: render, drawBoard: drawBoard,
    startGame: startGame, onSquare: onSquare, doUndo: doUndo, doHint: doHint,
    doResign: doResign, doDrawOffer: doDrawOffer, toast: toast,
    showModal: showModal, closeModal: closeModal,
    getGame: function () { return G; }
  };
})();
