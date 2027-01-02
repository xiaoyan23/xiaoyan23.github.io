/* ============ 跑得快 · 三人联机（PdkOnline） ============
   复用 Net（MQTT + AES-GCM）与 Pdk 规则引擎：房主浏览器运行权威 Pdk 状态，
   手牌只加密发给本人；支持房间码 / 分享链接、断线重连、超时托管与多局积分比赛。 */
var PdkOnline = (function () {
  'use strict';

  var R = null;
  var joinTimer = null, hostTimer = null, uiTimer = null;
  var inviteCode = '';
  var notice = '';
  var pendingSel = [];
  var hintIdx = -1;
  var netBound = false;
  var lastLobbyAt = 0;

  function now() { return Date.now(); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function cleanName(s) { return String(s || '').replace(/[<>&"'`]/g, '').trim().slice(0, 8) || '玩家'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function icon(n) { try { return (typeof UI !== 'undefined' && UI.icon) ? UI.icon(n) : ''; } catch (e) { return ''; } }
  function toast(t) { try { if (typeof UI !== 'undefined' && UI.toast) UI.toast(t); } catch (e) {} }
  function nav(h) { location.hash = h; }
  function curView() { var h = (location.hash || '').replace(/^#\/?/, ''); return (h === 'pdknet' || h === 'pdkroom' || h === 'pdkplay') ? h : ''; }
  function bootName() {
    try { return (window.App && App.S && App.S.onlineName) ? App.S.onlineName : ''; } catch (e) { return ''; }
  }
  function saveName(v) { try { if (window.App && App.S) { App.S.onlineName = v; App.saveSet(); } } catch (e) {} }

  function normConfig(c) {
    c = c || {};
    var opts = {};
    try { opts = Pdk.normOpts(c.opts || {}); } catch (e) { opts = Pdk.normOpts({}); }
    return { opts: opts, matchOn: c.matchOn === true, matchRounds: Math.max(1, Math.min(99, Math.round(Number(c.matchRounds) || 10))) };
  }
  function publicSeats() {
    if (!R || !R.seats) return [];
    return R.seats.map(function (s, i) {
      return { seat: i, name: (s && s.occupied) ? (s.name || ('玩家' + (i + 1))) : '', occupied: !!(s && s.occupied), ready: !!(s && s.ready), online: s ? (now() - (s.lastSeen || 0) < 8000) : false };
    });
  }
  function defaultHostConfig() {
    var o = {};
    try { o = (window.App && App.S && App.S.pdk) ? clone(App.S.pdk) : Pdk.normOpts({}); } catch (e) { o = Pdk.normOpts({}); }
    return normConfig({ opts: o, matchOn: o.matchOn === true, matchRounds: o.matchRounds || 10 });
  }
  function emptySeats() {
    return [
      { name: '', occupied: false, ready: true, token: '', connId: '', lastSeen: 0 },
      { name: '', occupied: false, ready: false, token: '', connId: '', lastSeen: 0 },
      { name: '', occupied: false, ready: false, token: '', connId: '', lastSeen: 0 }
    ];
  }
  function hostSeats() {
    if (!R || !R.seats) return [];
    return R.seats.map(function (s, i) {
      return { seat: i, name: s.occupied ? s.name : '', occupied: !!s.occupied, ready: !!s.ready, online: s.occupied ? (i === 0 || now() - (s.lastSeen || 0) < 8000) : false };
    });
  }

  /* ---------------- 会话持久化（刷新恢复） ---------------- */
  function saveSession() {
    if (!R) return;
    try {
      var s = { role: R.role, code: R.code, name: R.name, token: R.token, connId: R.connId, mySeat: R.mySeat };
      if (R.role === 'host') { s.seats = R.seats; s.config = R.config; s.hostG = R.hostG || null; s.match = R.match || null; }
      sessionStorage.setItem('pdkx_session', JSON.stringify(s));
    } catch (e) {}
  }
  function clearSession() { try { sessionStorage.removeItem('pdkx_session'); } catch (e) {} }

  /* ---------------- 网络基础 ---------------- */
  function ensureNet() {
    if (netBound) return;
    netBound = true;
    Net.onMessage(handleRaw);
    Net.onStatus(onStatus);
  }
  function subscribeAll() {
    if (!R) return;
    Net.subscribe(Net.pubTopic(R.code));
    for (var i = 0; i < 3; i++) Net.subscribe(Net.seatTopic(R.code, i));
  }
  function pubObj(obj) {
    if (!R || !R.roomKey) return Promise.resolve(false);
    obj.code = R.code; obj.from = R.connId; obj.game = 'pdk';
    return Net.encrypt(R.roomKey, obj).then(function (c) { return Net.publish(Net.pubTopic(R.code), c); }).catch(function () { return false; });
  }
  function seatObj(seat, obj) {
    if (!R || !R.code) return Promise.resolve(false);
    var tok = R.role === 'host' ? (R.seats[seat] && R.seats[seat].token) : R.token;
    if (!tok) return Promise.resolve(false);
    return Net.deriveSeatKey(R.code, tok).then(function (k) { return Net.encrypt(k, obj); }).then(function (c) {
      return Net.publish(Net.seatTopic(R.code, seat), c);
    }).catch(function () { return false; });
  }

  function hostPublishLobby() {
    if (!R || R.role !== 'host') return;
    lastLobbyAt = now();
    pubObj({ t: 'lobby', seats: hostSeats(), config: R.config, state: R.hostG ? 'play' : 'lobby' });
    saveSession();
  }
  function guestPublishLobby() {
    if (!R || R.role !== 'guest') return;
    lastLobbyAt = now();
    pubObj({ t: 'lobby', seats: R.seats || [], config: R.config, state: R.G ? 'play' : 'lobby' });
  }
  function makePublicG(g) {
    var p = clone(g);
    p.hands = [];
    for (var i = 0; i < 3; i++) {
      var n = (g.hands[i] || []).length, a = [];
      for (var j = 0; j < n; j++) a.push({ id: -(i * 100 + j + 1), r: 0, s: 0 });
      p.hands.push(a);
    }
    p.mode = 'online-pdk';
    return p;
  }
  function hostBroadcastGame() {
    if (!R || R.role !== 'host' || !R.hostG) return;
    var G = R.hostG;
    R.seq = (R.seq || 0) + 1;
    var pubG = makePublicG(G);
    var deadlineRemain = 0;
    if (G.phase === 'play' && R.turnDeadline) deadlineRemain = Math.max(0, R.turnDeadline - now());
    pubObj({ t: 'pub', seq: R.seq, g: pubG, seats: hostSeats(), config: R.config, deadlineRemain: deadlineRemain });
    for (var s = 0; s < 3; s++) {
      if (!R.seats[s] || !R.seats[s].occupied) continue;
      seatObj(s, { t: 'priv', seat: s, ts: G.ts, seq: R.seq, hand: (G.hands[s] || []).slice(), match: G.match || null });
    }
    saveSession();
  }
  function guestSendIntent(kind, ids) {
    if (!R || R.role !== 'guest' || R.mySeat < 0) return;
    if (!Net.connected()) { toast('网络重连中，请稍候…'); return; }
    if (!R.G || R.G.phase !== 'play' || R.G.turn !== R.mySeat) return;
    seatObj(R.mySeat, { t: 'intent', seat: R.mySeat, token: R.token, connId: R.connId, kind: kind, ids: ids || [], baseSeq: R.seq || 0 });
  }

  /* ---------------- 房主逻辑 ---------------- */
  function createRoom() {
    var nm = cleanName(bootName() || '房主');
    R = {
      role: 'host', code: Net.genCode(), name: nm, token: Net.genToken(), connId: Net.genConnId(), mySeat: 0,
      seats: emptySeats(), config: defaultHostConfig(), hostG: null, roomKey: null, seq: 0,
      match: null, error: '', lastSeen: now(), turnDeadline: 0, turnKey: ''
    };
    R.seats[0] = { name: nm, occupied: true, ready: true, token: R.token, connId: R.connId, lastSeen: now() };
    R.role = 'host';
    return Net.deriveRoomKey(R.code).then(function (k) {
      R.roomKey = k;
      ensureNet();
      return Net.connect();
    }).then(function () {
      subscribeAll();
      hostPublishLobby();
      startHostTimers();
      nav('pdkroom');
      try { UI.render(); } catch (e) {}
    }).catch(function (e) {
      R = null; notice = '创建房间失败：' + ((e && e.message) || '无法连接信令服务器'); try { UI.render(); } catch (er) {}
    });
  }
  function startHostJoinFlow(name, code) {
    code = String(code || '').replace(/\D/g, '').slice(0, 6);
    if (code.length !== 6) { notice = '请输入 6 位数字房间码'; try { UI.render(); } catch (e) {} return; }
    var nm = cleanName(name);
    R = {
      role: 'guest', code: code, name: nm, token: Net.genToken(), connId: Net.genConnId(), mySeat: -1,
      seats: [], config: null, G: null, privHand: null, privTs: 0, roomKey: null, seq: 0,
      pending: { reqId: Net.genConnId() }, error: '', lastSeen: now(), lastHostSeen: now(), hostOffline: false, reauthing: false
    };
    return Net.deriveRoomKey(code).then(function (k) {
      R.roomKey = k;
      ensureNet();
      return Net.connect();
    }).then(function () {
      subscribeAll();
      startGuestTimers();
      var sendJoin = function () {
        if (!R || !R.pending || R.role !== 'guest') return;
        pubObj({ t: 'join', reqId: R.pending.reqId, name: R.name, token: R.token, connId: R.connId });
      };
      sendJoin();
      if (joinTimer) clearInterval(joinTimer);
      joinTimer = setInterval(sendJoin, 1800);
      setTimeout(function () {
        if (R && R.role === 'guest' && R.pending) {
          R.pending = null; notice = '加入跑得快房间超时：请检查房间码或确认房主在线';
          stopTimers(); try { Net.close(); Net._clearTopics(); } catch (e) {} R = null;
          try { UI.render(); } catch (e) {}
        }
      }, 15000);
      try { UI.render(); } catch (e) {}
    }).catch(function (e) {
      R = null; notice = '加入失败：' + ((e && e.message) || '无法连接信令服务器'); try { UI.render(); } catch (er) {}
    });
  }
  function hostHandleJoin(msg) {
    if (!R || R.role !== 'host') return;
    if (!msg || msg.game !== 'pdk') return;
    var token = String(msg.token || '') || Net.genToken();
    var seat = -1;
    /* token 去重（刷新 / 重连） */
    for (var i = 1; i < 3; i++) if (R.seats[i].occupied && R.seats[i].token === token) { seat = i; break; }
    if (seat < 0) for (var j = 1; j < 3; j++) if (!R.seats[j].occupied) { seat = j; break; }
    if (seat < 0) { pubObj({ t: 'reject', reqId: msg.reqId, reason: '房间已满（三人跑得快）' }); return; }
    var nm = cleanName(msg.name);
    var s = R.seats[seat];
    s.name = nm; s.occupied = true; s.token = token; s.connId = String(msg.connId || '');
    s.ready = R.hostG ? true : false; s.lastSeen = now();
    pubObj({ t: 'joined', reqId: msg.reqId, seat: seat, name: nm, code: R.code });
    hostPublishLobby();
    if (R.hostG) hostBroadcastGame();
  }
  function hostHandleReauth(msg) {
    if (!R || R.role !== 'host') return;
    var seat = Number(msg.seat);
    if (!(seat >= 1 && seat < 3)) return;
    var s = R.seats[seat];
    if (!s || !s.occupied || s.token !== String(msg.token || '')) return;
    s.connId = String(msg.connId || '');
    s.lastSeen = now();
    seatObj(seat, { t: 'welcome', seat: seat });
    hostPublishLobby();
    if (R.hostG) hostBroadcastGame();
  }
  function hostHandlePing(msg) {
    if (!R || R.role !== 'host') return;
    var seat = Number(msg.seat);
    if (!(seat >= 1 && seat < 3)) return;
    var s = R.seats[seat];
    if (!s || s.token !== String(msg.token || '')) return;
    if (msg.connId && s.connId !== String(msg.connId || '')) s.connId = String(msg.connId || '');
    s.lastSeen = now();
    if (now() - lastLobbyAt > 2500) hostPublishLobby();
  }
  function hostHandleReady(msg) {
    if (!R || R.role !== 'host') return;
    var seat = Number(msg.seat);
    if (!(seat >= 1 && seat < 3)) return;
    var s = R.seats[seat];
    if (!s || s.token !== String(msg.token || '')) return;
    if (msg.connId && s.connId !== String(msg.connId || '')) s.connId = String(msg.connId || '');
    s.ready = !!msg.ready; s.lastSeen = now();
    hostPublishLobby();
    try { if (curView() === 'pdkroom') UI.render(); } catch (e) {}
  }
  function hostHandleRename(msg) {
    if (!R || R.role !== 'host') return;
    var seat = Number(msg.seat);
    if (!(seat >= 1 && seat < 3)) return;
    var s = R.seats[seat];
    if (!s || !s.token || s.token !== String(msg.token || '')) return;
    if (msg.connId && s.connId && s.connId !== String(msg.connId || '')) return;
    s.name = cleanName(msg.name);
    if (R.hostG && R.hostG.names) R.hostG.names[seat] = s.name;
    hostPublishLobby();
    if (R.hostG) hostBroadcastGame();
  }
  function hostHandleLeave(msg) {
    if (!R || R.role !== 'host') return;
    var seat = Number(msg.seat);
    if (!(seat >= 1 && seat < 3)) return;
    var s = R.seats[seat];
    if (!s || s.token !== String(msg.token || '')) return;
    s.occupied = false; s.name = ''; s.token = ''; s.connId = ''; s.ready = false; s.lastSeen = 0;
    hostPublishLobby();
    if (R.hostG && R.hostG.phase === 'play') {
      pubObj({ t: 'notice', msg: '一名玩家离开了房间，将由托管继续本局' });
      hostTimeoutCheck();
    }
    try { if (curView() === 'pdkroom') UI.render(); } catch (e) {}
  }
  function hostHandleIntent(seat, msg) {
    if (!R || R.role !== 'host' || !R.hostG) return;
    var s = R.seats[seat];
    if (!s || !s.occupied || s.token !== String(msg.token || '')) return;
    if (msg.connId && s.connId && s.connId !== String(msg.connId || '')) return;
    s.lastSeen = now();
    var G = R.hostG;
    if (G.phase !== 'play') return;
    var r;
    if (msg.kind === 'pass') r = Pdk.pass(G, seat);
    else r = Pdk.play(G, seat, (msg.ids || []).map(Number));
    if (!r || !r.ok) { seatObj(seat, { t: 'err', msg: (r && r.err) || '操作失败' }); return; }
    resetTurnTimer();
    hostBroadcastGame();
  }

  /* ---------------- 访客逻辑 ---------------- */
  function guestApplyLobby(msg) {
    if (!R || R.role !== 'guest') return;
    R.seats = msg.seats || []; R.config = normConfig(msg.config); R.lastHostSeen = now(); R.hostOffline = false;
    if (R.reauthing) R.reauthing = false;
    if (R.mySeat >= 0 && R.seats[R.mySeat] && R.seats[R.mySeat].name) R.name = R.seats[R.mySeat].name;
    if (!R.G && curView() !== 'pdkroom' && curView() !== 'pdkplay') { nav(R.mySeat >= 0 ? 'pdkroom' : 'pdknet'); }
    try { UI.render(); } catch (e) {}
  }
  function guestApplyPub(msg) {
    if (!R || R.role !== 'guest') return;
    R.lastHostSeen = now(); R.hostOffline = false;
    R.pubG = msg.g; R.seq = msg.seq || 0; R.seats = msg.seats || R.seats; R.config = normConfig(msg.config); R.deadlineAt = msg.deadlineRemain ? now() + msg.deadlineRemain : 0;
    if (msg.g && msg.g.phase === 'over') {
      var prevTs = R.G && R.G.ts;
      rebuildGuestG();
      if (R.G && R.G.ts !== prevTs) playGuestOverSound();
    } else rebuildGuestG();
    if (curView() !== 'pdkplay') nav('pdkplay');
    try { UI.render(); } catch (e) {}
  }
  function rebuildGuestG() {
    if (!R || R.role !== 'guest' || !R.pubG) { R.G = null; return; }
    var p = R.pubG, g = clone(p);
    g.hands = [];
    for (var i = 0; i < 3; i++) {
      var n = (p.hands && p.hands[i]) ? p.hands[i].length : 0, a = [];
      for (var j = 0; j < n; j++) a.push({ id: -(i * 100 + j + 1), r: 0, s: 0 });
      g.hands.push(a);
    }
    var my = R.mySeat;
    if (my >= 0 && my < 3 && R.privHand && R.privTs === p.ts) {
      g.hands[my] = R.privHand.slice();
      try { g.hands[my] = Pdk.sortHand(g.hands[my]); } catch (e) {}
    }
    g.mode = 'online-pdk';
    R.G = g;
    R.deadlineAt = R.deadlineAt || 0;
  }
  function playGuestOverSound() { try { if (typeof beep === 'function') beep(660, 0.06, 'triangle', 0.04); } catch (e) {} }
  function guestHandlePriv(msg) {
    if (!R || R.role !== 'guest') return;
    if (msg.seat !== R.mySeat) return;
    if (msg.t === 'err') { toast(msg.msg || '操作失败'); return; }
    if (msg.t === 'welcome') { return; }
    if (msg.t === 'priv') {
      R.privHand = msg.hand || []; R.privTs = msg.ts;
      if (R.pubG && R.pubG.ts === msg.ts) {
        rebuildGuestG();
        if (curView() === 'pdkplay') { try { UI.render(); } catch (e) {} }
      }
    }
  }
  function guestLeave() {
    if (!R) return;
    if (R.role === 'guest' && R.mySeat >= 0) pubObj({ t: 'leave', seat: R.mySeat, token: R.token, connId: R.connId });
    setTimeout(function () { closeAll(); nav('pdknet'); try { UI.render(); } catch (e) {} toast('已离开跑得快房间'); }, 80);
  }
  function closeAll() {
    stopTimers(); clearSession();
    try { Net.close(); Net._clearTopics(); } catch (e) {}
    R = null; pendingSel = []; hintIdx = -1;
  }
  function confirmLeave() {
    if (!R) { nav(''); return; }
    var msg = '离开后当前跑得快房间会退出';
    if (R.role === 'host') msg = '你是房主，离开后房间将解散，其他玩家会回到联机入口。';
    if (typeof UI !== 'undefined' && UI.showModal) {
      UI.showModal('离开房间？', '<p class="muted">' + msg + '</p>', [
        { label: '离开', cls: 'danger', fn: function () { doLeave(); } },
        { label: '留下', cls: 'ghost' }
      ]);
    } else doLeave();
  }
  function doLeave() {
    if (!R) { nav(''); return; }
    if (R.role === 'host') {
      pubObj({ t: 'dissolve', reason: '房主解散了房间' });
      setTimeout(function () { closeAll(); nav(''); try { UI.render(); } catch (e) {} }, 60);
    } else { guestLeave(); }
  }
  function hostStartGame(round, match) {
    if (!R || R.role !== 'host') return;
    if (!R.seats[1].occupied || !R.seats[2].occupied) { toast('需要 3 名玩家到齐才能开始'); return; }
    var names = [0, 1, 2].map(function (i) { return R.seats[i].name || ('玩家' + (i + 1)); });
    var opts = clone(R.config.opts);
    var useMatch = !!(R.config.matchOn || (match && match.on));
    var m = null;
    if (useMatch) {
      m = match && match.on ? clone(match) : { on: true, total: R.config.matchRounds, scores: [0, 0, 0], history: [], round: 1, over: false };
      m.round = round || 1;
      m.over = false; m.roundDone = false;
    }
    var starter = -1;
    if (R.hostG && R.hostG.winner >= 0 && !(opts.everySpade3)) starter = R.hostG.winner;
    var localSnap = null;
    try { localSnap = Pdk.state() ? Pdk.snapshot() : null; } catch (e) {}
    var newOpts = clone(opts);
    newOpts.names = names;
    newOpts.match = m;
    newOpts.round = m ? m.round : (round || 1);
    if (starter >= 0) newOpts.starter = starter;
    var g;
    try { g = Pdk.newGame(newOpts); } catch (e) { toast('开局失败：' + (e && e.message)); return; }
    try { if (localSnap) Pdk.restore(localSnap); else Pdk.clear(); } catch (e) {}
    g.mode = 'online-pdk';
    g.names = names;
    R.hostG = g;
    R.match = m;
    resetTurnTimer();
    hostBroadcastGame();
    nav('pdkplay');
    try { UI.render(); } catch (e) {}
  }
  function resetTurnTimer() {
    R.turnKey = '';
    R.turnDeadline = now() + 30000;
    if (R && R.role === 'host' && R.hostG && R.hostG.phase === 'play') R.turnDeadline = now() + 30000;
  }
  function hostTimeoutCheck() {
    if (!R || R.role !== 'host' || !R.hostG) return;
    var G = R.hostG;
    if (G.phase !== 'play') return;
    var seat = G.turn;
    var s = R.seats[seat];
    var key = G.ts + ':' + G.turn + ':' + G.hands[G.turn].length + ':' + (G.last ? (G.last.seat + ':' + G.last.cards.length + ':' + G.last.interp.main) : '');
    if (R.turnKey !== key) { R.turnKey = key; R.turnDeadline = now() + 30000; }
    if (seat === 0) return;
    var offline = !s || !s.occupied || (now() - (s.lastSeen || 0) > 7000);
    if (offline || now() > R.turnDeadline) {
      if (R._lastAuto && now() - R._lastAuto < 900) return;
      R._lastAuto = now();
      var before = JSON.stringify(G.last ? G.last.cards : null) + '|' + G.turn + '|' + G.hands[seat].length;
      try { Pdk.aiAct(G, seat); } catch (e) {}
      resetTurnTimer();
      hostBroadcastGame();
      try { if (curView() === 'pdkplay') UI.render(); } catch (e) {}
    }
  }
  function startHostTimers() {
    stopHostTimers();
    hostTimer = setInterval(function () {
      if (!R || R.role !== 'host') return;
      hostTimeoutCheck();
      if (!R.hostG && now() - lastLobbyAt > 3000) hostPublishLobby();
    }, 1000);
  }
  function stopHostTimers() { if (hostTimer) { clearInterval(hostTimer); hostTimer = null; } }
  function startGuestTimers() {
    stopGuestTimers();
    uiTimer = setInterval(function () {
      if (!R || R.role !== 'guest' || !Net.connected()) return;
      var seat = R.mySeat >= 0 ? R.mySeat : 0;
      pubObj({ t: 'ping', seat: seat, token: R.token, connId: R.connId });
      if (R.lastHostSeen && now() - R.lastHostSeen > 12000 && !R.hostOffline) {
        R.hostOffline = true;
        try { if (curView() === 'pdkroom' || curView() === 'pdkplay') UI.render(); } catch (e) {}
      }
      if (R.HB && curView() === 'pdkplay' && R.hostOffline && R.G && R.G.phase === 'play' && R.G.turn === R.mySeat) {
        /* 房主离线时访客本地不能推进权威状态，仅提示等待 */
      }
    }, 2500);
  }
  function stopGuestTimers() { if (uiTimer) { clearInterval(uiTimer); uiTimer = null; } if (joinTimer) { clearInterval(joinTimer); joinTimer = null; } }
  function stopTimers() { stopHostTimers(); stopGuestTimers(); }

  function onStatus(st) {
    if (!R) return;
    if (st === 'online') {
      subscribeAll();
      if (R.role === 'host') { if (R.hostG) hostBroadcastGame(); else hostPublishLobby(); }
      else if (R.role === 'guest' && R.mySeat >= 0) {
        pubObj({ t: 'reauth', seat: R.mySeat, token: R.token, name: R.name, connId: R.connId });
      }
    }
    try { if (curView() === 'pdkroom' || curView() === 'pdkplay' || curView() === 'pdknet') UI.render(); } catch (e) {}
  }

  function handleRaw(topic, payload) {
    if (!R) return;
    var pub = Net.pubTopic(R.code);
    if (topic === pub) {
      if (!R.roomKey) return;
      Net.decrypt(R.roomKey, payload).then(function (msg) {
        if (!msg || !R || msg.code !== R.code || msg.game !== 'pdk') return;
        if (msg.from && msg.from === R.connId && msg.t !== 'join') return;
        handlePubMsg(msg);
      });
      return;
    }
    for (var s = 0; s < 3; s++) {
      if (topic !== Net.seatTopic(R.code, s)) continue;
      var tok = R.role === 'host' ? (R.seats[s] && R.seats[s].token) : (s === R.mySeat ? R.token : '');
      if (!tok) return;
      (function (seat, token) {
        Net.deriveSeatKey(R.code, token).then(function (k) { return Net.decrypt(k, payload); }).then(function (msg) {
          if (!msg || !R) return;
          if (R.role === 'host') {
            if (msg.t === 'intent' && msg.seat === seat) hostHandleIntent(seat, msg);
          } else if (R.role === 'guest' && seat === R.mySeat) guestHandlePriv(msg);
        });
      })(s, tok);
      return;
    }
  }
  function handlePubMsg(msg) {
    if (R.role === 'host') {
      if (msg.t === 'join') hostHandleJoin(msg);
      else if (msg.t === 'reauth') hostHandleReauth(msg);
      else if (msg.t === 'ping') hostHandlePing(msg);
      else if (msg.t === 'ready') hostHandleReady(msg);
      else if (msg.t === 'leave') hostHandleLeave(msg);
      else if (msg.t === 'rename') hostHandleRename(msg);
      return;
    }
    if (msg.t === 'joined') {
      if (R.pending && msg.reqId === R.pending.reqId) {
        R.mySeat = Number(msg.seat); R.pending = null;
        if (msg.name) R.name = msg.name;
        if (joinTimer) { clearInterval(joinTimer); joinTimer = null; }
        saveName(R.name);
        Net.subscribe(Net.seatTopic(R.code, R.mySeat));
        pubObj({ t: 'ping', seat: R.mySeat, token: R.token, connId: R.connId });
        saveSession();
        if (curView() !== 'pdkroom' && curView() !== 'pdkplay') nav('pdkroom');
        try { UI.render(); } catch (e) {}
      }
      return;
    }
    if (msg.t === 'reject') {
      if (R.pending && msg.reqId === R.pending.reqId) {
        notice = msg.reason || '加入失败';
        closeAll();
        try { UI.render(); } catch (e) {}
        toast(notice);
      }
      return;
    }
    if (msg.t === 'lobby') { guestApplyLobby(msg); return; }
    if (msg.t === 'pub') { guestApplyPub(msg); return; }
    if (msg.t === 'notice') { toast(msg.msg || ''); return; }
    if (msg.t === 'dissolve') {
      notice = msg.reason || '房主解散了房间';
      closeAll();
      nav('pdknet');
      try { UI.render(); } catch (e) {}
      toast(notice);
      return;
    }
  }

  /* ---------------- 视图 ---------------- */
  function header(title, sub, acts, backHome) {
    return '<header class="topbar"><div class="brand">' +
      '<button type="button" class="brand-home" data-act="logo-home" title="返回斗地主首页" aria-label="返回斗地主首页"><span class="logo"><span class="lg-c lg-red">A</span><span class="lg-c">王</span></span></button>' +
      (backHome ? '<button class="btn ghost brand-back" data-nav="more">' + icon('arrow-left') + '更多模式</button>' : '') +
      '<div class="brand-txt"><h1>' + title + '</h1><div class="sub">' + sub + '</div></div></div>' +
      '<div class="topbar-acts">' + (acts || '') + '</div></header>';
  }
  function viewNet() {
    var nm = (R && R.name) || bootName() || '';
    var code = inviteCode || '';
    return header('跑得快 · 三人联机', '房间码 + 公共信令（EMQX）· 手牌端到端加密', '', true) +
      '<div class="wrap narrow">' +
      (notice ? '<div class="net-status">' + esc(notice) + '</div>' : '') +
      '<section class="panel"><h2>你的昵称</h2><input class="net-input" type="text" maxlength="8" data-pdkx-name placeholder="最多 8 个字，房间内可见" value="' + esc(nm) + '">' +
      '<div class="fhint">昵称只在房间内可见；三人跑得快需要 3 名玩家（房主 + 2 名好友）。</div></section>' +
      '<section class="panel"><h2>创建房间 <span class="dim">（你成为房主 · 房间号 6 位）</span></h2>' +
      '<p class="muted">沿用你本机「跑得快」页面里的当前牌库与全部规则开关（牌库 / 三带 / 飞机 / 炸弹 / 有牌必出 / 放走包赔 / 比赛模式等），房主浏览器负责整局权威判定，创建后可在房间内调整比赛模式。</p>' +
      '<button class="btn good big" data-pdkx-act="create">' + icon('play') + '创建跑得快房间</button></section>' +
      '<section class="panel"><h2>加入房间</h2>' +
      '<div class="row wrap"><input class="net-input code" type="tel" inputmode="numeric" maxlength="6" data-pdkx-code placeholder="输入 6 位房间码" value="' + esc(code) + '">' +
      '<button class="btn primary big" data-pdkx-act="join">加入房间</button></div>' +
      (inviteCode && !R ? '<div class="fhint">已从分享链接填入房间号 ' + esc(inviteCode) + '；如果没有自动进入，点「加入房间」重试。</div>' : '') + '</section>' +
      '<section class="panel"><h2>联机说明</h2><ul class="net-tips">' +
      '<li>信令服务器只转发加密后的密文（AES-GCM 256），公共 broker 上看不到明文手牌。</li>' +
      '<li>手牌只单独发给本人；房主浏览器运行权威 Pdk 引擎，校验出牌、不要、放走包赔、炸弹翻倍与比赛积分。</li>' +
      '<li>掉线或刷新后凭本地 token 回到原座位；其他玩家掉线 / 超时 30 秒由托管自动代打。</li>' +
      '<li>支持多局积分比赛（第 1 名 +3 / 第 2 名 +2 / 第 3 名 +1），房主可继续下一局或重开比赛。</li>' +
      '</ul></section>' +
      '<div class="row wrap mt"><button class="btn ghost" data-nav="pdk">' + icon('arrow-left') + '返回跑得快</button>' +
      '<button class="btn ghost" data-nav="more">更多模式</button></div>' +
      '<footer class="foot"><a class="foot-link" href="../games/">← 返回小游戏列表</a></footer></div>';
  }
  function configSummary(c) {
    c = normConfig(c);
    var o = c.opts;
    var d = Pdk.deckInfo(o.deck);
    return '牌库 ' + esc(String(o.deck)) + ' 张（' + d.count + ' 张）· 底分 ' + o.base + ' · AI ' + ({ easy: '轻松', normal: '普通', hard: '老手' }[o.aiLevel] || o.aiLevel) +
      ' · 三带一' + (o.triple1 !== false ? '开' : '关') + ' · 有牌必出' + (o.mustBeat !== false ? '开' : '关') + ' · 放走包赔' + (o.fangzou !== false ? '开' : '关') +
      ' · 炸弹翻倍' + (o.bombDouble !== false ? '开' : '关') + ' · 比赛 ' + (c.matchOn ? (c.matchRounds + ' 局') : '关闭');
  }
  function viewRoom() {
    if (!R) { nav('pdknet'); return ''; }
    var seats = R.role === 'host' ? hostSeats() : (R.seats || []);
    var cfg = R.role === 'host' ? R.config : normConfig(R.config || {});
    var seatHtml = '';
    for (var i = 0; i < 3; i++) {
      var s = seats[i] || { occupied: false, name: '', ready: false, online: false };
      var tag = i === 0 ? '<span class="tag">房主</span>' : (s.occupied ? '<span class="tag ' + (s.ready ? 'tg-good' : '') + '">' + (s.ready ? '已准备' : '未准备') + '</span>' : '<span class="tag">空位</span>');
      seatHtml += '<div class="res-row"><span><b>' + (i + 1) + ' 号位</b> · ' + (s.occupied ? esc(s.name) : '<span class="dim">等待加入</span>') + ' ' + tag + '</span>' +
        '<span class="dim">' + (s.occupied ? (s.online ? '在线' : '离线 / 托管') : '—') + '</span></div>';
    }
    var mySeat = R.role === 'host' ? 0 : R.mySeat;
    var allReady = seats[1] && seats[1].occupied && seats[2] && seats[2].occupied;
    var invite = '';
    try { invite = location.origin + location.pathname + '?pdkjoin=' + R.code; } catch (e) { invite = '?pdkjoin=' + R.code; }
    var acts = '';
    if (R.role === 'host') {
      acts = '<button class="btn primary big" data-pdkx-act="start"' + (allReady ? '' : ' disabled') + '>' + icon('play') + '开始跑得快</button>' +
        '<button class="btn ghost" data-pdkx-act="toggle-match">' + (cfg.matchOn ? '关闭比赛' : '开启比赛') + '</button>' +
        (cfg.matchOn ? '<span class="match-custom">比赛局数 <input type="number" min="1" max="99" data-pdkx-rounds="1" value="' + cfg.matchRounds + '"> 局</span>' : '') +
        '<span class="seg pdkx-deck-seg">' + ['15', '16', '17'].map(function (d) { return '<button class="btn' + (String(cfg.opts.deck) === d ? ' on' : '') + '" data-pdkx-deck="' + d + '">' + d + ' 张牌库</button>'; }).join('') + '</span>';
    } else {
      var me = R.mySeat >= 0 ? seats[R.mySeat] : null;
      if (me && me.occupied) acts = '<button class="btn ' + (me.ready ? 'ghost' : 'primary') + ' big" data-pdkx-act="ready">' + (me.ready ? '取消准备' : '准备') + '</button>';
    }
    return header('跑得快 · 房间 ' + R.code, '三人联机 · 房主权威判定 · 手牌加密', '', true) +
      '<div class="wrap narrow">' +
      (notice ? '<div class="net-status">' + esc(notice) + '</div>' : '') +
      '<section class="panel"><h2>房间号 <b class="pdkx-code">' + esc(R.code) + '</b></h2>' +
      '<div class="row wrap"><button class="btn primary" data-pdkx-act="share">' + icon('globe') + '分享邀请链接</button>' +
      '<button class="btn ghost" data-pdkx-act="copy-code">复制房间号</button>' +
      '<button class="btn ghost" data-pdkx-act="rename">改我的名字</button></div>' +
      '<div class="fhint">好友点开邀请链接会直接填入房间号并自动加入；也可以把 6 位房间号发给好友手动加入。</div>' +
      '<div class="pdkx-invite">' + esc(invite) + '</div></section>' +
      '<section class="panel"><h2>玩家 <span class="dim">（3 人 · 房主 + 2 名好友）</span></h2>' + seatHtml +
      (R.role === 'guest' ? '<div class="fhint">准备后等待房主开始；房主开始后自动进入牌桌。</div>' : '<div class="fhint">两名好友都加入后即可开始；未准备的玩家也可以由房主直接开始。</div>') +
      '</section>' +
      '<section class="panel"><h2>当前规则</h2><div class="fhint">' + configSummary(cfg) + '</div>' +
      (R.role === 'host' ? '<div class="row wrap mt">' + acts + '</div>' : '') + '</section>' +
      '<div class="row wrap mt"><button class="btn ghost" data-pdkx-act="leave">' + icon('arrow-left') + '离开房间</button></div>' +
      '<footer class="foot"><a class="foot-link" href="../games/">← 返回小游戏列表</a></footer></div>';
  }
  function cardMini(c) {
    try { if (typeof UI !== 'undefined' && UI.cardHTML) return UI.cardHTML(c, { sel: pendingSel.indexOf(c.id) >= 0 }); } catch (e) {}
    return '<span class="tag">' + esc(Pdk.cardLabel ? Pdk.cardLabel(c) : String(c.r)) + '</span>';
  }
  function viewPlay() {
    if (!R) { nav('pdknet'); return ''; }
    var G = R.role === 'host' ? R.hostG : R.G;
    if (!G) {
      return header('跑得快 · 房间 ' + R.code, '等待开局', '', true) +
        '<div class="wrap narrow"><section class="panel"><p class="muted">对局尚未开始，正在等待房主开始…</p>' +
        '<button class="btn ghost" data-pdkx-act="leave">离开房间</button></section></div>';
    }
    var my = R.role === 'host' ? 0 : R.mySeat;
    var over = G.phase === 'over';
    var seats = R.role === 'host' ? hostSeats() : (R.seats || []);
    var sub = '房间 ' + R.code + ' · ' + Pdk.rulesLabel(G) + (R.role === 'guest' && R.hostOffline ? ' · 房主离线，等待重连' : '');
    var seatBlocks = '';
    for (var i = 0; i < 3; i++) {
      var nm = (G.names && G.names[i]) || ('玩家' + (i + 1));
      var cnt = G.hands[i] ? G.hands[i].length : 0;
      var last = G.last && G.last.seat === i ? G.last : null;
      var isTurn = !over && G.turn === i;
      var shown = G.shown && G.shown[i];
      var cardsHtml = '';
      if (shown && shown.cards) cardsHtml = shown.cards.map(function (c) { return '<span class="pdkx-mini-card">' + esc(Pdk.cardLabel(c)) + '</span>'; }).join('');
      else if (G.last && G.last.seat === i) cardsHtml = G.last.cards.map(function (c) { return '<span class="pdkx-mini-card">' + esc(Pdk.cardLabel(c)) + '</span>'; }).join('');
      seatBlocks += '<div class="pdkx-seat' + (isTurn ? ' turn' : '') + (i === my ? ' me' : '') + '">' +
        '<div class="pdkx-seat-h"><b>' + esc(nm) + '</b>' + (i === my ? '（你）' : '') + (i === 0 ? ' · 房主' : '') +
        (cnt === 1 ? ' <span class="tag tg-bad">报单</span>' : '') + '</div>' +
        '<div class="dim">剩 ' + cnt + ' 张 · 已出 ' + ((G.playedCount && G.playedCount[i]) || 0) + ' 张</div>' +
        (cardsHtml ? '<div class="pdkx-last">' + cardsHtml + '</div>' : '<div class="dim pdkx-last">—</div>') + '</div>';
    }
    var body = '';
    if (over) {
      var dl = G.deltas || [0, 0, 0];
      var title = G.winner === my ? '你赢了' : ((G.names && G.names[G.winner]) || '玩家') + ' 胜';
      var rows = '';
      for (var r = 0; r < 3; r++) rows += '<div class="res-row"><span>' + esc((G.names && G.names[r]) || ('玩家' + (r + 1))) + (G.winner === r ? ' <span class="tag tg-good">胜</span>' : '') + '</span><span>' + (dl[r] > 0 ? '+' : '') + (dl[r] || 0) + ' 分 · 剩 ' + (G.hands[r] ? G.hands[r].length : 0) + ' 张</span></div>';
      var matchHtml = '';
      if (G.match && G.match.on) {
        var order = G.match.scores.map(function (sc, ix) { return { ix: ix, nm: G.names[ix], sc: sc || 0 }; }).sort(function (a, b) { return b.sc - a.sc || a.ix - b.ix; });
        matchHtml = '<div class="match-board"><div class="mb-head">比赛积分榜 · 第 ' + G.match.round + ' / ' + G.match.total + ' 局' + (G.match.over ? ' · 已结束' : '') + '</div>' +
          order.map(function (o, k) { return '<div class="mb-row' + (k === 0 ? ' lead' : '') + '"><span class="mb-rank">' + (k + 1) + '</span><span class="mb-name">' + esc(o.nm) + '</span><b class="mb-score good-t">' + o.sc + '</b></div>'; }).join('') + '</div>';
      }
      var overBtns = '';
      if (R.role === 'host') {
        if (G.match && G.match.on) {
          if (G.match.over) overBtns = '<button class="btn primary" data-pdkx-act="fresh">再来一场（重置积分）</button>';
          else overBtns = '<button class="btn primary" data-pdkx-act="next">继续下一局（' + (G.match.round + 1) + '/' + G.match.total + '）</button>';
        } else overBtns = '<button class="btn primary" data-pdkx-act="again">再来一局</button>';
      } else overBtns = '<span class="dim">等待房主开始下一局…</span>';
      body = '<section class="panel"><h2>' + esc(title) + '</h2>' + rows +
        '<div class="fhint">牌库 ' + esc(String(G.deck || '')) + ' 张 · 底分 ' + (G.opts && G.opts.base) + ' × 倍数 ' + (G.mult || 1) + ' · 炸弹 ' + (G.bombCount || 0) + ' 个</div>' +
        matchHtml + (G.foul ? '<div class="fhint">放走包赔：' + esc(G.names[G.foul.seat]) + ' 替 ' + esc(G.names[G.foul.other]) + ' 承担 ' + G.foul.pay + ' 分。</div>' : '') +
        '<div class="row wrap mt">' + overBtns + '<button class="btn ghost" data-pdkx-act="leave">离开房间</button></div></section>';
    } else {
      var myTurn = G.turn === my;
      var hand = (G.hands[my] || []).slice();
      try { hand = Pdk.sortHand(hand); } catch (e) {}
      var handHtml = hand.map(function (c) { return '<button type="button" class="pdkx-cardbtn' + (pendingSel.indexOf(c.id) >= 0 ? ' sel' : '') + '" data-pdkx-cid="' + c.id + '">' + cardMini(c) + '</button>'; }).join('');
      var status = myTurn ? ('轮到你出牌' + (G.last ? ' · 上家：' + Pdk.playDesc(G.last.interp) : ' · 你先出')) : ('等待 ' + esc((G.names && G.names[G.turn]) || '玩家') + ' 出牌…');
      var ctrHtml = '';
      try {
        var ct = Pdk.counter(G, my);
        ctrHtml = '<div class="pdkx-ctr">' + ct.items.map(function (it) { return '<span class="pdkx-ctr-i"><b>' + esc(it.label) + '</b> ' + it.count + '</span>'; }).join('') + '</div>';
      } catch (e) {}
      var btns = '<button class="btn primary" data-pdkx-act="play"' + (myTurn ? '' : ' disabled') + '>出牌</button>' +
        '<button class="btn ghost" data-pdkx-act="hint"' + (myTurn ? '' : ' disabled') + '>提示</button>' +
        (pendingSel.length ? '<button class="btn ghost" data-pdkx-act="clear">清空</button>' : '') +
        '<button class="btn" data-pdkx-act="pass"' + (myTurn && G.last ? '' : ' disabled') + '>不要</button>';
      var logHtml = (G.log || []).slice(-5).map(function (t) { return '<div class="res-log">· ' + esc(t) + '</div>'; }).join('');
      body = '<section class="panel"><div class="pdkx-status">' + esc(status) + '</div>' +
        '<div class="pdkx-seats">' + seatBlocks + '</div>' + ctrHtml +
        '<div class="dz-me pdkx-me"><div class="pdkx-hand">' + handHtml + '</div>' +
        '<div class="pdkx-acts">' + btns + '</div></div>' +
        '<div class="res-log-box">' + logHtml + '</div></section>';
    }
    return header('跑得快 · 三人联机', sub, '<button class="btn ghost" data-pdkx-act="rules">规则</button><button class="btn ghost" data-pdkx-act="leave">' + icon('arrow-left') + '离开房间</button>', false) +
      '<div class="wrap narrow">' + body + '<footer class="foot"><a class="foot-link" href="../games/">← 返回小游戏列表</a></footer></div>';
  }
  function view(v) {
    if (v === 'pdknet' || !R) return viewNet();
    if (v === 'pdkroom') return viewRoom();
    return viewPlay();
  }

  /* ---------------- 交互 ---------------- */
  function myG() { return R ? (R.role === 'host' ? R.hostG : R.G) : null; }
  function doAct(act) {
    if (act === 'create') { createRoom(); return; }
    if (act === 'join') {
      var nmEl = document.querySelector('[data-pdkx-name]');
      var cdEl = document.querySelector('[data-pdkx-code]');
      startHostJoinFlow(nmEl ? nmEl.value : bootName(), cdEl ? cdEl.value : inviteCode);
      return;
    }
    if (act === 'share') {
      if (!R) return;
      var url = location.origin + location.pathname + '?pdkjoin=' + R.code;
      if (navigator.share) { try { navigator.share({ title: '跑得快三人联机', text: '来加入我的跑得快房间：' + R.code, url: url }); } catch (e) {} }
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url); } catch (e) {}
      toast('已生成邀请链接：' + url);
      return;
    }
    if (act === 'copy-code') { if (R) { try { navigator.clipboard.writeText(R.code); } catch (e) {} toast('已复制房间号：' + R.code); } return; }
    if (act === 'rename') {
      if (!R) return;
      var cur = R.name || '';
      if (typeof UI !== 'undefined' && UI.showModal) {
        UI.showModal('改我的名字', '<p class="muted">输入新昵称（最多 8 个字），房间内所有玩家都会看到。</p><input class="net-input" id="pdkxRename" maxlength="8" value="' + esc(cur) + '">',
          [{ label: '保存', cls: 'primary', fn: function () {
            var el = document.getElementById('pdkxRename'); var nm = cleanName(el ? el.value : cur);
            if (R.role === 'host') { R.name = nm; R.seats[0].name = nm; saveName(nm); hostPublishLobby(); }
            else { R.name = nm; pubObj({ t: 'rename', seat: R.mySeat, token: R.token, connId: R.connId, name: nm }); }
            try { UI.render(); } catch (e) {}
          } }, { label: '取消', cls: 'ghost' }]);
      }
      return;
    }
    if (act === 'toggle-match') {
      if (!R || R.role !== 'host') return;
      R.config.matchOn = !R.config.matchOn; hostPublishLobby(); try { UI.render(); } catch (e) {} return;
    }
    if (act === 'start') { hostStartGame(1, null); return; }
    if (act === 'ready') {
      if (!R || R.role !== 'guest' || R.mySeat < 0) return;
      var me = (R.seats || [])[R.mySeat];
      pubObj({ t: 'ready', seat: R.mySeat, token: R.token, connId: R.connId, ready: !(me && me.ready) });
      return;
    }
    if (act === 'leave') { confirmLeave(); return; }
    if (act === 'rules') {
      if (typeof UI !== 'undefined' && UI.showModal) UI.showModal('跑得快规则', '<div class="rules-body"><p>三人各自为战，最先出完手牌者获胜。首局由持有黑桃 3 的玩家先出（首手不限），之后默认由上一局赢家先出；联机沿用本机跑得快页面当前的全部规则开关。</p><p>有牌必出、放走包赔、炸弹翻倍、全关翻倍等规则均由房主引擎统一判定；房主掉线或玩家超时由托管自动行动。</p></div>', [{ label: '知道了', cls: 'primary' }]);
      return;
    }
    var G = myG();
    if (!G) return;
    var my = R.role === 'host' ? 0 : R.mySeat;
    if (act === 'clear') { pendingSel = []; hintIdx = -1; try { UI.render(); } catch (e) {} return; }
    if (act === 'hint') {
      if (!G || G.phase !== 'play' || G.turn !== my) return;
      var moves = Pdk.legalMoves(G, my);
      if (!moves.length) { toast(G.last ? '没有能压过上家的牌，只能点「不要」' : '暂无可提示牌型'); return; }
      hintIdx = (hintIdx + 1) % moves.length;
      pendingSel = moves[hintIdx].cards.map(function (c) { return c.id; });
      try { UI.render(); } catch (e) {}
      toast('提示：' + Pdk.playDesc(moves[hintIdx].interp));
      return;
    }
    if (act === 'play') {
      if (!G || G.phase !== 'play' || G.turn !== my) return;
      if (!pendingSel.length) { toast('请先点选要出的牌'); return; }
      var chk = Pdk.canPlay(G, my, pendingSel.slice());
      if (!chk.ok) { toast(chk.err); return; }
      var ids = pendingSel.slice(); pendingSel = []; hintIdx = -1;
      if (R.role === 'host') {
        var r = Pdk.play(G, my, ids);
        if (!r.ok) { toast(r.err); return; }
        resetTurnTimer(); hostBroadcastGame();
        try { UI.render(); } catch (e) {}
      } else {
        guestSendIntent('play', ids);
        try { UI.render(); } catch (e) {}
      }
      return;
    }
    if (act === 'pass') {
      if (!G || G.phase !== 'play' || G.turn !== my) return;
      var chk2 = Pdk.pass(G, my);
      if (!chk2.ok) { toast(chk2.err); return; }
      pendingSel = []; hintIdx = -1;
      if (R.role === 'host') {
        var r2 = Pdk.pass(G, my);
        if (!r2.ok) { toast(r2.err); return; }
        resetTurnTimer(); hostBroadcastGame();
        try { UI.render(); } catch (e) {}
      } else {
        guestSendIntent('pass', []);
        try { UI.render(); } catch (e) {}
      }
      return;
    }
    if (act === 'again') { hostStartGame((G.handNo || 1) + 1, null); return; }
    if (act === 'next') {
      if (R.role !== 'host' || !G.match) return;
      var m = clone(G.match); m.round = (G.match.round || 1) + 1; m.over = false; m.roundDone = false;
      hostStartGame(m.round, m);
      return;
    }
    if (act === 'fresh') {
      if (R.role !== 'host') return;
      hostStartGame(1, { on: true, total: R.config.matchRounds, scores: [0, 0, 0], history: [], round: 1, over: false });
      return;
    }
  }
  function onClick(e) {
    var t = e.target;
    if (!t || !t.closest) return false;
    if (!(t.closest('[data-pdkx-act],[data-pdkx-cid],[data-pdkx-deck]'))) return false;
    var card = t.closest('[data-pdkx-cid]');
    if (card) {
      var G = myG();
      if (!G || G.phase !== 'play') return true;
      var my = R.role === 'host' ? 0 : R.mySeat;
      if (G.turn !== my) { toast('还没轮到你出牌'); return true; }
      var id = Number(card.getAttribute('data-pdkx-cid'));
      var ix = pendingSel.indexOf(id);
      if (ix >= 0) pendingSel.splice(ix, 1); else pendingSel.push(id);
      hintIdx = -1;
      try { UI.render(); } catch (er) {}
      return true;
    }
    var deckEl = t.closest('[data-pdkx-deck]');
    if (deckEl) {
      if (!R || R.role !== 'host' || R.hostG) return true;
      R.config.opts.deck = deckEl.getAttribute('data-pdkx-deck');
      hostPublishLobby(); try { UI.render(); } catch (er) {}
      return true;
    }
    var actEl = t.closest('[data-pdkx-act]');
    if (actEl) {
      if (actEl.disabled) return true;
      doAct(actEl.getAttribute('data-pdkx-act'));
      return true;
    }
    return false;
  }
  function onInput(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return false;
    if (t.getAttribute('data-pdkx-name') !== null) { saveName(t.value); return true; }
    if (t.getAttribute('data-pdkx-rounds') !== null) {
      if (!R || R.role !== 'host') return true;
      var v = parseInt(String(t.value || '').replace(/[^\d]/g, ''), 10);
      if (!isNaN(v)) { R.config.matchRounds = Math.max(1, Math.min(99, v)); hostPublishLobby(); }
      return true;
    }
    return false;
  }
  function afterRender(v) {
    if (v === 'pdkplay') {
      /* 无自动 UI 定时器；房主超时由 hostTimer 驱动 */
    }
  }
  function onBoot() {
    try {
      var qs = new URLSearchParams(location.search || '');
      var jc = qs.get('pdkjoin');
      if (jc && /^\d{6}$/.test(jc)) {
        inviteCode = jc;
        notice = '收到邀请：房间号 ' + jc;
      }
    } catch (e) {}
    /* 刷新恢复 */
    if (R) return;
    try {
      var raw = sessionStorage.getItem('pdkx_session');
      if (!raw) {
        if (inviteCode && curView() !== 'pdknet') nav('pdknet');
        return;
      }
      var s = JSON.parse(raw);
      if (!s || !s.code) return;
      if (s.role === 'host') {
        R = { role: 'host', code: s.code, name: s.name, token: s.token, connId: s.connId, mySeat: 0, seats: s.seats || emptySeats(), config: normConfig(s.config), hostG: s.hostG || null, match: s.match || null, roomKey: null, seq: 0, error: '', turnDeadline: 0, turnKey: '' };
        if (!R.seats || R.seats.length !== 3) R.seats = emptySeats();
        Net.deriveRoomKey(R.code).then(function (k) {
          R.roomKey = k; ensureNet(); return Net.connect();
        }).then(function () {
          subscribeAll(); startHostTimers(); resetTurnTimer();
          if (R.hostG) { hostBroadcastGame(); nav('pdkplay'); } else { hostPublishLobby(); nav('pdkroom'); }
          try { UI.render(); } catch (e) {}
        }).catch(function () { R = null; clearSession(); });
      } else if (s.role === 'guest') {
        startHostJoinFlow(s.name, s.code).then(function () {
          if (R) { R.mySeat = s.seat != null ? s.seat : s.mySeat; R.token = s.token; R.connId = s.connId; }
        });
      }
    } catch (e) {}
  }

  return {
    view: view, afterRender: afterRender, onClick: onClick, onInput: onInput,
    onBoot: onBoot, confirmLeave: confirmLeave,
    state: function () { return R; }, inviteCode: function () { return inviteCode; }
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = PdkOnline;
