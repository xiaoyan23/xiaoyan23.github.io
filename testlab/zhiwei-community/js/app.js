/* 知未社区 · 界面与交互（原生 JS，无依赖） */
(function () {
  var L = window.ZW_LIBRARY, A = window.ZW_ARCH, E = window.ZW_ENGINE, T = window.ZW_TEXT;
  var KEY = 'zw_community_save_v1';
  var state = null;
  var modalKind = null;
  var ui = {
    view: 'desk',
    feedIdx: null,
    lineupFilter: 'all', lineupQ: '',
    libTab: 'models', libVol: 'all', libStatus: 'all', libQ: '',
    deskGuide: false
  };

  var $app = document.getElementById('app');
  var $modal = document.getElementById('modalRoot');
  var $toast = document.getElementById('toast');

  // ---------- 工具 ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }
  function stripMd(s) {
    return esc(s).replace(/\*\*/g, '').replace(/📌\s*/g, '')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu, '')
      .replace(/[ \t]{2,}/g, ' ');
  }
  var toastTimer = null;
  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $toast.classList.remove('show'); }, 2200);
  }
  function download(filename, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    } catch (e) { toast('导出失败：' + e.message); }
  }
  function copyText(text, okMsg) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast(okMsg || '已复制'); } catch (e) { toast('复制失败，请手动选择'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg || '已复制'); }, fallback);
    } else fallback();
  }

  // ---------- 存档 ----------
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) { state = null; return; }
      var s = JSON.parse(raw);
      if (s && s.v === 1 && s.world && s.cal) state = s; else state = null;
    } catch (e) { state = null; }
  }
  function saveState() {
    if (!state) return;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('存档写入失败：' + e.message); }
  }

  // ---------- 路由 ----------
  function parseHash() {
    var h = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    var views = ['desk', 'feed', 'lineup', 'library', 'archive'];
    return views.indexOf(h) >= 0 ? h : 'desk';
  }
  function setNav(view) {
    var links = document.querySelectorAll('[data-view]');
    for (var i = 0; i < links.length; i++) links[i].classList.toggle('on', links[i].getAttribute('data-view') === view);
  }

  // ---------- 渲染入口 ----------
  function render() {
    var ae = document.activeElement, aid = ae && ae.id, apos = null;
    if (aid && ae.setSelectionRange) { try { apos = ae.selectionStart; } catch (e) { } }
    ui.view = parseHash();
    setNav(ui.view);
    var html = '';
    if (ui.view === 'desk') html = renderDesk();
    else if (ui.view === 'feed') html = renderFeed();
    else if (ui.view === 'lineup') html = renderLineup();
    else if (ui.view === 'library') html = renderLibrary();
    else html = renderArchive();
    $app.innerHTML = '<div class="view">' + html + '</div>';
    if (aid) {
      var el = document.getElementById(aid);
      if (el) { el.focus(); if (apos != null && el.setSelectionRange) { try { el.setSelectionRange(apos, apos); } catch (e) { } } }
    }
  }

  // ============================================================
  // 运营台
  // ============================================================
  function renderWelcome() {
    var lv = A.LEVELS.join(' / ');
    return '' +
      '<div class="welcome-hero">' +
        '<h1>知未社区</h1>' +
        '<p>你扮演官方，经营一个「品牌 + 粉丝社区」的沙盒。<br>空宇宙从零开局：没有预载机型，先定下品牌名与起点，之后每周发布、预热、调价、停产清库，结算时生成一整期社区战报。</p>' +
      '</div>' +
      '<form class="panel" data-form="create">' +
        '<h2 class="sec-title">创世设置 <span class="sub">默认沿用知未 / 知值 / 知优 / 知竞 与等级体系，都可以改</span></h2>' +
        '<div class="form-grid">' +
          '<div class="field"><label>母品牌（默认 知未）</label><input class="input" name="b_main" value="知未" maxlength="8"></div>' +
          '<div class="field"><label>子品牌（默认 知值）</label><input class="input" name="b_sub" value="知值" maxlength="8"></div>' +
          '<div class="field"><label>国际品牌（默认 知优）</label><input class="input" name="b_intl" value="知优" maxlength="8"></div>' +
          '<div class="field"><label>性能品牌（默认 知竞）</label><input class="input" name="b_perf" value="知竞" maxlength="8"></div>' +
          '<div class="field"><label>起始时间</label><div class="field-row">' +
            '<select class="select" name="startY" aria-label="起始年">' + yearOptions(24) + '</select>' +
            '<select class="select" name="startM" aria-label="起始月">' + monthOptions(4) + '</select>' +
            '<select class="select" name="startW" aria-label="起始周">' + weekOptions(1) + '</select>' +
          '</div></div>' +
          '<div class="field"><label>芯片锚点（100% 对照）</label><div class="field-row">' +
            '<input class="input" name="anchorName" value="骁龙870" maxlength="16" aria-label="锚点芯片名">' +
            '<input class="input" name="anchorPct" type="number" value="100" min="1" step="1" style="max-width:78px" aria-label="锚点百分比">' +
          '</div></div>' +
          '<div class="field wide"><label>等级体系（从低到高，用 / 分隔）</label>' +
            '<textarea class="textarea" name="levels" rows="2">' + esc(lv) + '</textarea></div>' +
        '</div>' +
        '<p class="form-hint" style="margin-top:10px">每月 10 周；停产后进入清库，含停产周第 6 个周期结束时下架。口碑 / 热度 / 销量 / 排名只是读数，没有输赢；现实友商参考到 2027 年。</p>' +
        '<div class="form-foot"><button type="submit" class="btn primary big">开始这个宇宙</button></div>' +
      '</form>';
  }
  function yearOptions(sel) { var o = ''; for (var y = 18; y <= 35; y++) o += '<option value="' + y + '"' + (y === sel ? ' selected' : '') + '>' + y + '年</option>'; return o; }
  function monthOptions(sel) { var o = ''; for (var m = 1; m <= 12; m++) o += '<option value="' + m + '"' + (m === sel ? ' selected' : '') + '>' + m + '月</option>'; return o; }
  function weekOptions(sel) { var o = ''; for (var w = 1; w <= 10; w++) o += '<option value="' + w + '"' + (w === sel ? ' selected' : '') + '>第' + w + '周</option>'; return o; }

  function actionIcon(kind) {
    var p = '';
    if (kind === 'launch') p = '<path d="M12 5v14M5 12h14"/>';
    else if (kind === 'preheat') p = '<path d="M4 11l12-6v14L4 13z"/><path d="M7 14v4.5"/>';
    else if (kind === 'pricecut') p = '<path d="M12 5v14M6.5 13.5L12 19l5.5-5.5"/>';
    else p = '<rect x="6" y="6" width="12" height="12" rx="2"/>';
    return '<span class="act-ico"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg></span>';
  }

  function describePending(a) {
    var d = a.data || {};
    if (a.type === 'launch') {
      return '起售 ¥' + d.price + ' ｜ ' + E.chipShort(d.chip) + (d.chipPct != null && d.chipPct !== '' ? ' ' + d.chipPct + '%' : '') + ' ｜ ' + (d.battery || 5500) + 'mAh ｜ ' + (d.screenSize || 6.7) + ' 寸 ' + (d.screenMat || 'OLED') + ' ' + (d.refresh || 120) + 'Hz ｜ ' + (d.mainMP || 50) + 'MP' + (d.tele && d.tele !== '无' ? ' + ' + d.tele : '');
    }
    if (a.type === 'preheat') {
      return d.hype + ' ｜ ' + (d.teaser || '') + (d.unknown ? ' ｜ 未公布：' + d.unknown : '');
    }
    if (a.type === 'pricecut') {
      var m = state && state.models.filter(function (x) { return x.id === d.modelId; })[0];
      var now = m ? m.price : 0;
      var after = d.mode === 'percent' ? Math.max(1, Math.round(now * (1 - Number(d.value) / 100))) : Math.max(1, now - Math.round(Number(d.value)));
      return '现价 ¥' + now + ' → ¥' + after + (d.mode === 'percent' ? '（-' + d.value + '%）' : '（直降 ' + d.value + ' 元）');
    }
    if (a.type === 'discontinue') {
      var m2 = state && state.models.filter(function (x) { return x.id === d.modelId; })[0];
      var left = state ? E.calIdx(state.cal) + 5 : 0;
      return '本周记停产，' + E.calLabel(E.idxToCal(left)) + ' 清库到期下架（含本周共 6 周）';
    }
    return '';
  }

  function renderDesk() {
    if (!state) return renderWelcome();
    var st = E.stats(state);
    var curLabel = E.calLabel(state.cal);
    var horizon = E.isHorizon(state.cal);
    var disc = state.models.filter(function (m) { return m.status === 'discontinued'; })
      .sort(function (a, b) { return a.clearIdx - b.clearIdx; });
    var curIdx = E.calIdx(state.cal);

    var html = '<div class="desk-top">' +
      '<span class="desk-date">' + esc(curLabel) + '</span>' +
      '<span class="badge acc">第 ' + (state.round + 1) + ' 期待结算</span>' +
      '<span class="badge">本月还剩 ' + (E.WEEKS_PER_MONTH - state.cal.w) + ' 周</span>' +
      '<span class="spacer"></span>' +
      '<button class="btn sm danger" data-act="reset">重置存档</button>' +
      '</div>';
    if (horizon) html += '<div class="notice">已进入 2027 年：现实友商参考数据到这里用完，之后的友商动态只作泛化描述；你可以继续更新友商数据包往后推进。</div>';

    html += '<div class="stat-grid">' +
      '<div class="stat"><div class="num">' + st.onSale + '<small>款</small></div><div class="lbl">在售机型</div></div>' +
      '<div class="stat"><div class="num">' + st.totalWan + '<small>万台</small></div><div class="lbl">在售累计销量</div></div>' +
      '<div class="stat"><div class="num">' + st.rep + '</div><div class="lbl">口碑（读数）</div></div>' +
      '<div class="stat"><div class="num">' + st.heat + '</div><div class="lbl">热度（读数）</div></div>' +
      '</div>';

    // 本周官方动作
    html += '<section class="panel">' +
      '<h2 class="sec-title">本周官方动作 <span class="sub">待结算 ' + state.pending.length + ' 项</span></h2>';
    if (state.pending.length) {
      html += '<div class="act-list">';
      state.pending.forEach(function (a, i) {
        html += '<div class="act-row">' + actionIcon(a.type) +
          '<div class="act-main"><div class="act-title">' + esc(E.actionTitle(a, state)) + '</div><div class="act-sub">' + esc(describePending(a)) + '</div></div>' +
          '<button class="x-btn" data-act="remove-pending" data-idx="' + i + '" title="移除" aria-label="移除">×</button></div>';
      });
      html += '</div>';
    } else {
      html += '<p class="dim" style="font-size:13px;margin-bottom:12px">还没有动作。可以先加官方动作，也可以直接结算一个「空周」。</p>';
    }
    html += '<div class="action-bar">' +
      '<button class="btn" data-act="open-action" data-kind="launch">发布新机</button>' +
      '<button class="btn" data-act="open-action" data-kind="preheat">预热</button>' +
      '<button class="btn" data-act="open-action" data-kind="pricecut"' + (st.onSale ? '' : ' disabled') + '>降价 / 调价</button>' +
      '<button class="btn" data-act="open-action" data-kind="discontinue"' + (st.onSale ? '' : ' disabled') + '>停产清库</button>' +
      '</div>' +
      '<div class="settle-bar">' +
        '<div class="hint">结算后：' + esc(curLabel) + ' 的战报写入「社区」，周期推进到 <b>' + esc(E.calLabel(E.nextCal(state.cal))) + '</b>。</div>' +
        '<button class="btn primary big" data-act="settle">结算并推进一周 →</button>' +
      '</div>' +
      '</section>';

    // 本周销量排行
    html += '<section class="panel"><h2 class="sec-title">本周销量排行 <span class="sub">' + (st.top.length ? '按最近一周销量' : '暂无在售机型') + '</span></h2>';
    if (st.top.length) {
      html += '<div class="rank-list">';
      st.top.forEach(function (t, i) {
        html += '<div class="rank-row"><span class="rank-no">' + (i + 1) + '</span><span class="rank-name">' + esc(t.name) + '</span>' +
          '<span class="rank-val">+' + t.weekSales + ' 万/周</span><span class="rank-cum">累计 ' + t.cumulative + ' 万</span></div>';
      });
      html += '</div>';
    } else {
      html += '<div class="empty">产品线还是空的——先发布第一款机型吧。</div>';
    }
    html += '</section>';

    // 清库倒计时
    html += '<section class="panel"><h2 class="sec-title">清库倒计时 <span class="sub">停产后含本周共 6 个周期，到期自动下架</span></h2>';
    if (disc.length) {
      html += '<div class="kv">';
      disc.forEach(function (m) {
        var left = m.clearIdx - curIdx;
        html += '<div class="kv-row"><span class="k">' + esc(m.name) + '</span><span class="v dim">' + esc(m.clearLabel) + ' 到期（还剩 ' + left + ' 周）</span></div>';
      });
      html += '</div>';
    } else html += '<p class="dim" style="font-size:13px">当前没有清库中的机型。</p>';
    html += '</section>';

    // 预热 & 方向
    html += '<section class="panel"><h2 class="sec-title">预热区与下轮方向</h2>';
    if (state.preheats.length) {
      state.preheats.forEach(function (p) {
        html += '<div class="pre-card"><div class="pre-t">' + esc(p.name) + '<span class="badge pre">' + esc(p.hype) + '</span>' +
          (p.level ? '<span class="badge">' + esc(p.level) + '级</span>' : '') + '</div>' +
          '<div class="pre-s">' + esc(p.teaser) + '</div>' +
          (p.unknown.length ? '<div class="pre-s dim">未公布：' + esc(p.unknown.join('、')) + '</div>' : '') + '</div>';
      });
    } else {
      html += '<p class="dim" style="font-size:13px;margin-bottom:8px">预热区是空的。</p>';
    }
    var dirs = E.possibleDirections(state);
    if (dirs.length) {
      html += '<ul class="list-dash" style="margin-top:10px">';
      dirs.forEach(function (d) { html += '<li>' + esc(d) + '</li>'; });
      html += '</ul>';
    }
    html += '</section>';
    return html;
  }

  // ============================================================
  // 社区 · 战报
  // ============================================================
  function renderFeed() {
    if (!state || !state.reports.length) {
      return '<div class="panel"><div class="empty"><b>还没有战报。</b><br>去运营台添加本周的官方动作，点「结算并推进一周」，第一期社区战报就会出现在这里。<br><br><a class="btn primary" href="#/desk">去运营台 →</a></div></div>';
    }
    var len = state.reports.length;
    if (ui.feedIdx == null || ui.feedIdx < 0 || ui.feedIdx >= len) ui.feedIdx = len - 1;
    var rep = state.reports[ui.feedIdx];
    var opts = '';
    for (var i = len - 1; i >= 0; i--) {
      var r = state.reports[i];
      opts += '<option value="' + i + '"' + (i === ui.feedIdx ? ' selected' : '') + '>第 ' + r.round + ' 期 · ' + esc(r.label) + '</option>';
    }
    var html = '<div class="feed-top">' +
      '<select class="select grow" id="feedSelect" aria-label="选择期数">' + opts + '</select>' +
      '<button class="btn sm" data-act="export-md">导出 .md</button>' +
      '<button class="btn sm" data-act="copy-md">复制全文</button>' +
      '</div>';
    html += renderReport(rep);
    return html;
  }

  function reviewItemsHtml(items) {
    var h = '<ol class="rv-list">';
    items.forEach(function (it) {
      h += '<li class="' + (it.kind === '对比友商' ? 'cmp' : '') + '"><span class="rv-kind">' + (it.kind === '对比友商' ? '对比友商' : '体验') + '</span>' +
        '<span class="rv-handle">@' + esc(it.handle) + '</span>：' + esc(it.text) + '</li>';
    });
    return h + '</ol>';
  }

  // 分块渲染（把每个 section 做成独立的 panel，更清爽）
  function renderReport(rep) {
    var n = 0;
    function panel(title, body, more) {
      n++;
      var num = n < 10 ? '0' + n : '' + n;
      return '<section class="panel rp-sec"><h3 class="rp-h"><span class="k">' + num + '</span><span class="t">' + title + '</span>' + (more ? '<span class="more">' + more + '</span>' : '') + '</h3>' + body + '</section>';
    }
    var h = '<div class="rp-head"><span class="rp-no">第 ' + rep.round + ' 期</span><span class="rp-date">' + esc(rep.label) + '</span>' +
      '<span class="rp-tag">知未社区 · 运营战报 · 本地引擎生成</span></div>';

    // 01 官方口径
    var b1 = '';
    if (rep.actions.length) {
      b1 += '<div class="kv">';
      rep.actions.forEach(function (a) {
        b1 += '<div class="kv-row"><span class="k">' + esc(a.title.split(' · ')[0]) + '</span><span class="v">' + esc(a.official) + '</span></div>';
      });
      b1 += '</div>';
    } else b1 += '<p class="dim" style="font-size:13px">本周官方没有新动作（空周结算）。</p>';
    h += panel('官方口径', b1);

    // 02 新品评价区
    var b2 = '';
    if (rep.reviews.length) {
      rep.reviews.forEach(function (rv) {
        b2 += '<div class="rv-card"><div class="rv-head"><strong>' + esc(rv.name) + '</strong>' +
          (rv.level ? '<span class="badge">' + esc(rv.level) + '级</span>' : '') +
          '<span class="price">' + esc(rv.priceText) + '</span><span class="badge acc" style="margin-left:auto">' + rv.items.length + ' 条</span></div>' +
          reviewItemsHtml(rv.items) + '</div>';
      });
    } else b2 = '<p class="dim" style="font-size:13px">本周没有新机发布，评价区留白。</p>';
    h += panel('新品评价区', b2, rep.reviews.length ? '每台 24 条：18 条体验 + 6 条对比同价位友商' : '');

    // 03 粉丝反响
    var b3 = '';
    rep.reactions.forEach(function (g) {
      b3 += '<div class="grp-title">' + esc(g.title) + '</div><div class="kv">';
      g.items.forEach(function (it) {
        b3 += '<div class="kv-row"><span class="k" style="min-width:86px;color:var(--accent)">@' + esc(it.handle) + '</span><span class="v">' + esc(it.text) + '</span></div>';
      });
      b3 += '</div>';
    });
    h += panel('粉丝反响', b3, '官方回复后附粉丝反响');

    // 04 预热区
    var b4 = '';
    if (rep.preheatArea.length) {
      rep.preheatArea.forEach(function (p) {
        b4 += '<div class="pre-card"><div class="pre-t">' + esc(p.name) + '<span class="badge pre">' + esc(p.hype) + '</span>' +
          (p.level ? '<span class="badge">' + esc(p.level) + '级</span>' : '') + '</div>' +
          '<div class="pre-s">' + esc(p.teaser) + '</div>' +
          (p.announced && p.announced.length ? '<div class="pre-s dim">已公布：' + esc(p.announced.join('、')) + '</div>' : '') +
          (p.unknown && p.unknown.length ? '<div class="pre-s dim">未公布：' + esc(p.unknown.join('、')) + '</div>' : '') +
          '</div>';
      });
    } else b4 = '<p class="dim" style="font-size:13px">本周没有预热中的机型。</p>';
    h += panel('预热区', b4);

    // 05 市场反馈
    var b5 = '';
    if (rep.market.length) {
      b5 += '<ul class="list-dash">';
      rep.market.forEach(function (m) { b5 += '<li>' + esc(m.name) + '（' + esc(m.label) + ' 上市，现价 ¥' + m.price + '）</li>'; });
      b5 += '</ul>';
    } else b5 = '<p class="dim" style="font-size:13px">近 6 周期暂无上市机型。</p>';
    h += panel('市场反馈', b5, '只写近 6 周期内上市产品');

    // 06 友商动态 + 供应链
    var b6 = '<ul class="list-dash">';
    rep.rivals.forEach(function (x) { b6 += '<li>' + esc(x) + '</li>'; });
    rep.supply.forEach(function (x) { b6 += '<li>' + esc(x) + '</li>'; });
    b6 += '</ul>';
    h += panel('友商动态 + 供应链', b6);

    // 07 秘书评估
    var b7 = '<ul class="list-dash">';
    rep.secretary.forEach(function (x) { b7 += '<li>' + esc(x) + '</li>'; });
    b7 += '</ul>';
    h += panel('秘书评估', b7);

    // 08 下轮粉丝投稿
    var b8 = '';
    rep.submissions.forEach(function (s) {
      b8 += '<div class="sub-item"><div class="sub-q"><b>@' + esc(s.handle) + '</b>：' + esc(s.text) + '</div><ul class="check-list">';
      s.checklist.forEach(function (c) { b8 += '<li>' + esc(c) + '</li>'; });
      b8 += '</ul></div>';
    });
    h += panel('下轮粉丝投稿', b8, '每轮新增，附核对清单');

    // 09 清库倒计时
    var b9 = '';
    if (rep.clearance.length) {
      b9 += '<ul class="list-dash">';
      rep.clearance.forEach(function (c) { b9 += '<li>' + esc(c.name) + '：' + esc(c.dueLabel) + ' 到期（还剩 ' + c.left + ' 周）</li>'; });
      b9 += '</ul>';
    } else b9 = '<p class="dim" style="font-size:13px">当前没有清库中的机型。</p>';
    h += panel('清库倒计时', b9);

    // 10 读数 & 日期
    var st = rep.stats;
    var b10 = '<div class="kv">' +
      '<div class="kv-row"><span class="k">读数</span><span class="v">在售 ' + st.onSale + ' 款 ｜ 预热 ' + st.preheat + ' 款 ｜ 累计 ' + st.totalWan + ' 万台 ｜ 口碑 ' + st.rep + ' ｜ 热度 ' + st.heat + '</span></div>';
    if (st.top.length) {
      b10 += '<div class="kv-row"><span class="k">本周榜</span><span class="v">' + st.top.map(function (t, i) { return (i + 1) + '. ' + esc(t.name) + '（+' + t.weekSales + ' 万）'; }).join(' ｜ ') + '</span></div>';
    }
    b10 += '</div><div class="rp-datebar"><span>当前：<b>' + esc(rep.label) + '</b></span><span>下轮：<b>' + esc(rep.nextLabel) + '</b></span></div>';
    if (rep.directions && rep.directions.length) {
      b10 += '<ul class="list-dash" style="margin-top:8px">';
      rep.directions.forEach(function (d) { b10 += '<li>' + esc(d) + '</li>'; });
      b10 += '</ul>';
    }
    h += panel('读数与下轮方向', b10);
    return h;
  }

  // ============================================================
  // 产品线
  // ============================================================
  var STATUS_TXT = { on_sale: '在售', discontinued: '停产清库', removed: '已下架' };

  function renderLineup() {
    if (!state) return '<div class="panel"><div class="empty"><b>还没有存档。</b><br>先在运营台完成创世设置。<br><br><a class="btn primary" href="#/desk">去运营台 →</a></div></div>';
    var curIdx = E.calIdx(state.cal);
    var models = state.models.slice().sort(function (a, b) { return (b.releaseIdx || 0) - (a.releaseIdx || 0) || (b.id > a.id ? 1 : -1); });
    var q = ui.lineupQ.trim().toLowerCase();
    var f = ui.lineupFilter;
    var list = models.filter(function (m) {
      if (f !== 'all' && m.status !== f) return false;
      if (q) {
        var hay = (m.name + ' ' + m.brand + ' ' + m.series + ' ' + m.level + ' ' + m.chip).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var html = '<div class="panel">' +
      '<h2 class="sec-title">我的产品线 <span class="sub">在售 ' + E.stats(state).onSale + ' 款 · 预热 ' + state.preheats.length + ' 款</span></h2>' +
      '<div class="toolbar">' +
        '<input class="input search" id="lineupSearch" placeholder="搜索名称 / 系列 / 芯片" value="' + esc(ui.lineupQ) + '" autocomplete="off">' +
      '</div>' +
      '<div class="filter-bar">' +
        ['all', 'on_sale', 'discontinued', 'removed'].map(function (k) {
          var label = k === 'all' ? '全部' : STATUS_TXT[k];
          return '<button class="f-btn' + (f === k ? ' on' : '') + '" data-act="lineup-filter" data-f="' + k + '">' + label + '</button>';
        }).join('') +
      '</div>';

    if (state.preheats.length && f === 'all' && !q) {
      html += '<div class="lib-vol-title">预热中</div>';
      state.preheats.forEach(function (p) {
        html += '<div class="pre-card"><div class="pre-t">' + esc(p.name) + '<span class="badge pre">' + esc(p.hype) + '</span>' +
          (p.level ? '<span class="badge">' + esc(p.level) + '级</span>' : '') +
          (p.brand ? '<span class="tag">' + esc(p.brand) + '</span>' : '') + '</div>' +
          '<div class="pre-s">' + esc(p.teaser) + '</div>' +
          (p.announced.length ? '<div class="pre-s dim">已公布：' + esc(p.announced.join('、')) + '</div>' : '') +
          (p.unknown.length ? '<div class="pre-s dim">未公布：' + esc(p.unknown.join('、')) + '</div>' : '') + '</div>';
      });
    }

    if (!state.models.length) {
      html += '<div class="empty">产品线里还没有机型。<br>去运营台「发布新机」，或者在预热区先埋一款。</div></div>';
      return html;
    }
    if (!list.length) {
      html += '<div class="empty">没有符合条件的机型。</div></div>';
      return html;
    }
    html += '<div class="cards">';
    list.forEach(function (m) {
      var firstSale = m.status === 'on_sale' && m.releaseIdx != null && curIdx <= m.releaseIdx + 2;
      var badge = m.status === 'on_sale' ? '<span class="badge on">在售</span>' :
        m.status === 'discontinued' ? '<span class="badge disc">停产清库</span>' : '<span class="badge removed">已下架</span>';
      html += '<article class="m-card">' +
        '<div class="m-top"><div class="m-name">' + esc(m.name) + '</div>' + badge + '</div>' +
        '<div class="m-sub">' + esc(m.brand) + ' · ' + esc(m.series) + ' · ' + esc(m.level) + '级 · ' + (m.kind === 'tablet' ? '平板' : '手机') + ' · ' + esc(m.releaseLabel || '') + ' 上市</div>' +
        '<div class="m-price">¥' + m.price + ' 起' + (firstSale ? ' <span class="badge acc" style="margin-left:4px">首销</span>' : '') + '</div>' +
        '<div class="m-specs">' + esc(E.chipShort(m.chip)) + (m.chipPct != null ? ' ' + m.chipPct + '%' : '') + ' ｜ ' + m.battery + 'mAh / ' + m.chargeW + 'W' + (m.wirelessW ? ' / 无线 ' + m.wirelessW + 'W' : '') + '<br>' +
          m.screenSize + ' 寸 ' + esc(m.screenMat) + ' ' + esc(m.resolution) + ' ' + m.refresh + 'Hz ' + m.peakNit + 'nit ｜ ' + m.mainMP + 'MP' + (m.tele !== '无' ? ' + ' + esc(m.tele) : '') + '<br>' +
          esc(m.ip) + ' ｜ ' + m.weight + 'g ｜ ' + m.storageStart + 'GB 起步</div>' +
        (m.note ? '<div class="m-note">' + esc(m.note) + '</div>' : '') +
        '<div class="m-foot">' +
          (m.status === 'on_sale' ? '<span>累计 ' + (m.cumulative || 0) + ' 万台</span><span>周销 +' + (m.weekSales || 0) + ' 万</span>' :
            m.status === 'discontinued' ? '<span>累计 ' + (m.cumulative || 0) + ' 万台</span><span>' + esc(m.clearLabel || '') + ' 下架（' + (m.clearIdx - curIdx) + ' 周）</span>' :
              '<span>累计 ' + (m.cumulative || 0) + ' 万台</span><span>' + esc(m.removedLabel || '') + ' 下架</span>') +
        '</div></article>';
    });
    html += '</div></div>';
    return html;
  }

  // ============================================================
  // 资料库
  // ============================================================
  function renderLibrary() {
    var html = '<div class="panel">' +
      '<h2 class="sec-title">资料库 <span class="sub">《全系配置合并》· ' + esc(L.period) + ' · ' + L.allModels.length + ' 款参考机型（仅查阅，不进存档）</span></h2>' +
      '<p class="lib-summary">这是旧存档里「知未宇宙」的在售机型合并档案，作为参考字典与设定灵感放在这里；你的新宇宙从零开始，不受它影响。</p>' +
      '<div class="filter-bar">' +
        '<button class="f-btn' + (ui.libTab === 'models' ? ' on' : '') + '" data-act="lib-tab" data-t="models">机型（' + L.allModels.length + '）</button>' +
        '<button class="f-btn' + (ui.libTab === 'chips' ? ' on' : '') + '" data-act="lib-tab" data-t="chips">芯片锚点</button>' +
        '<button class="f-btn' + (ui.libTab === 'eco' ? ' on' : '') + '" data-act="lib-tab" data-t="eco">知联配件</button>' +
      '</div>';
    if (ui.libTab === 'models') html += renderLibModels();
    else if (ui.libTab === 'chips') html += renderLibChips();
    else html += renderLibEco();
    return html + '</div>';
  }

  function renderLibModels() {
    var vols = [{ id: 'all', name: '全部四卷' }];
    L.volumes.forEach(function (v, i) { vols.push({ id: v.id, name: v.title.split('·')[0].trim() + ' ' + (v.title.split('·')[1] || '').trim() }); });
    var html = '<div class="toolbar">' +
      '<select class="select" id="libVol" aria-label="卷">' + vols.map(function (v) { return '<option value="' + v.id + '"' + (ui.libVol === v.id ? ' selected' : '') + '>' + esc(v.name) + '</option>'; }).join('') + '</select>' +
      '<select class="select" id="libStatus" aria-label="状态">' + [['all', '全部状态'], ['on_sale', '在售'], ['discontinued', '停产清库']].map(function (s) { return '<option value="' + s[0] + '"' + (ui.libStatus === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select>' +
      '<input class="input search" id="libSearch" placeholder="搜索机型 / 系列 / 芯片" value="' + esc(ui.libQ) + '" autocomplete="off">' +
      '</div>';
    var q = ui.libQ.trim().toLowerCase();
    var list = L.allModels.filter(function (m) {
      if (ui.libVol !== 'all' && m.vol !== ui.libVol) return false;
      if (ui.libStatus !== 'all' && m.statusTag !== ui.libStatus) return false;
      if (q) {
        var hay = (m.name + ' ' + m.series + ' ' + m.chip + ' ' + m.brand + ' ' + m.level).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    if (!list.length) return html + '<div class="empty">没有符合条件的机型。</div>';
    var curKey = '';
    var groups = [];
    list.forEach(function (m) {
      var k = m.vol + '|' + m.series;
      if (k !== curKey) { curKey = k; groups.push({ title: m.brand + ' · ' + m.series, items: [] }); }
      groups[groups.length - 1].items.push(m);
    });
    html += '<p class="lib-summary" style="margin:2px 0 4px">当前显示 ' + list.length + ' 款。点任意机型展开原始配置行。</p>';
    groups.forEach(function (g) {
      html += '<div class="lib-vol-title">' + esc(g.title) + '（' + g.items.length + '）</div>';
      g.items.forEach(function (m) {
        var badge = m.statusTag === 'on_sale' ? '<span class="badge on">在售</span>' : m.statusTag === 'discontinued' ? '<span class="badge disc">停产清库</span>' : '<span class="badge">' + esc(m.status) + '</span>';
        html += '<details class="model"><summary>' +
          '<span class="mn">' + esc(m.name) + '</span>' +
          (m.level ? '<span class="tag">' + esc(m.level) + '级</span>' : '') +
          (m.chip ? '<span class="mc">' + esc(E.chipShort(m.chip)) + (m.chipPct != null ? ' ' + m.chipPct + '%' : '') + '</span>' : '') +
          (m.date ? '<span class="mc">' + esc(m.date) + '</span>' : '') +
          badge +
          '<span class="mp">' + (m.priceMin != null ? '¥' + m.priceMin + ' 起' : '—') + '</span>' +
          '</summary><div class="mbody">' +
          '<div class="rawline">' + stripMd(m.raw) + '</div>' +
          (m.priceRaw ? '<div class="notes">价格：' + esc(m.priceRaw) + '</div>' : '') +
          (m.salesRaw ? '<div class="notes">销量：' + esc(m.salesRaw) + '</div>' : '') +
          (m.notes.length ? '<div class="notes">官方注记：' + esc(m.notes.join(' ｜ ')) + '</div>' : '') +
          '</div></details>';
      });
    });
    return html;
  }

  function renderLibChips() {
    var anchor = L.anchorText ? stripMd(L.anchorText).replace(/^📐\s*唯一锚点[^：]*：?/, '') : '';
    var h = '';
    if (anchor) h += '<p class="lib-summary">唯一锚点：' + anchor + '</p>';
    if (L.levels) h += '<p class="lib-summary">等级阶梯：' + stripMd(L.levels) + '</p>';
    h += '<div class="lib-vol-title">知芯（自研）</div><div class="chip-grid">';
    A.CHIPS_SELF.forEach(function (c) { h += '<div class="chip-cell"><span>' + esc(c[0]) + '</span><b>' + c[1] + '%</b></div>'; });
    h += '</div><div class="lib-vol-title">外购芯片对照（常用锚点）</div><div class="chip-grid">';
    A.CHIPS_BUY.forEach(function (c) { h += '<div class="chip-cell"><span>' + esc(c[0]) + '</span><b>' + c[1] + '%</b></div>'; });
    h += '</div>';
    if (L.chipsText) h += '<p class="lib-summary" style="margin-top:12px;font-size:12px">原档案：' + stripMd(L.chipsText) + '</p>';
    return h;
  }

  function renderLibEco() {
    var t = (L.ecoText || '').split('\n').filter(function (x) { return x.trim(); }).map(function (x) { return stripMd(x.replace(/^#+\s*/, '').replace(/^>\s*/, '')); }).join('\n');
    return '<div class="lib-vol-title">知联生态与配件（原档案）</div><div class="pre-text">' + (t || '（无）') + '</div>';
  }

  // ============================================================
  // 档案
  // ============================================================
  function renderArchive() {
    var kv = '';
    if (L.levels) kv += '<div class="kv-row"><span class="k">等级图</span><span class="v">' + stripMd(L.levels) + '</span></div>';
    if (L.phoneRank) kv += '<div class="kv-row"><span class="k">手机排名</span><span class="v">' + stripMd(L.phoneRank) + '</span></div>';
    if (L.tabletRank) kv += '<div class="kv-row"><span class="k">平板排名</span><span class="v">' + stripMd(L.tabletRank) + '</span></div>';
    if (L.commonPhone) kv += '<div class="kv-row"><span class="k">通用(手机)</span><span class="v">' + stripMd(L.commonPhone) + '</span></div>';
    if (L.commonTablet) kv += '<div class="kv-row"><span class="k">通用(平板)</span><span class="v">' + stripMd(L.commonTablet) + '</span></div>';
    if (L.clearance) kv += '<div class="kv-row"><span class="k">清库倒计时</span><span class="v">' + stripMd(L.clearance) + '</span></div>';

    var html = '<section class="panel"><h2 class="sec-title">档案 <span class="sub">等级图 · 永久规则 · 友商库</span></h2>' +
      '<div class="kv">' + kv + '</div></section>';

    html += '<section class="panel"><h2 class="sec-title">永久规则 <span class="sub">' + A.RULES.length + ' 条 · 来自归档，作为写作口径参考</span></h2><div class="rules-list">';
    A.RULES.forEach(function (r, i) {
      var del = /^已删/.test(r);
      html += '<div class="rule' + (del ? ' deleted' : '') + '"><span class="no">' + (i + 1) + '</span><span class="tx">' + esc(r) + '</span></div>';
    });
    html += '</div></section>';

    html += '<section class="panel"><h2 class="sec-title">友商库 <span class="sub">' + A.COMPETITORS.length + ' 款现实机型 · 用于「对比友商」与「友商动态」</span></h2>' +
      '<div class="rival-scroll"><table class="rival-table"><thead><tr><th>机型</th><th>芯片</th><th class="r">锚点%</th><th class="r">起售价</th><th>定位</th></tr></thead><tbody>';
    A.COMPETITORS.forEach(function (c) {
      html += '<tr><td>' + esc(c.name) + '</td><td>' + esc(c.chip) + '</td><td class="r">' + c.pct + '%</td><td class="r">¥' + c.price + '</td><td>' + esc(c.tag) + '</td></tr>';
    });
    html += '</tbody></table></div></section>';

    html += '<section class="panel"><h2 class="sec-title">关于</h2><p class="dim" style="font-size:13px">玩法、更新日志与联系方式见 <a href="about.html">关于页</a>。</p></section>';
    return html;
  }

  // ============================================================
  // 弹窗 / 表单
  // ============================================================
  function openModal(html, kind) {
    modalKind = kind || null;
    $modal.innerHTML = '<div class="modal-mask" data-mask="1"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
    document.body.style.overflow = 'hidden';
    var first = $modal.querySelector('input:not([type=hidden]), select, textarea');
    if (first) setTimeout(function () { try { first.focus(); } catch (e) { } }, 30);
  }
  function closeModal() {
    modalKind = null;
    $modal.innerHTML = '';
    document.body.style.overflow = '';
  }

  function modalHead(title) {
    return '<div class="modal-head"><h3>' + title + '</h3><button type="button" class="x-btn" data-act="modal-close" aria-label="关闭">×</button></div>';
  }
  function chipPresetOptions() {
    var o = '<option value="">— 从预设选（也可手填） —</option>';
    o += '<optgroup label="知芯（自研）">';
    A.CHIPS_SELF.forEach(function (c) { o += '<option value="' + esc(c[0]) + '|' + c[1] + '">' + esc(c[0]) + '（' + c[1] + '%）</option>'; });
    o += '</optgroup><optgroup label="外购芯片">';
    A.CHIPS_BUY.forEach(function (c) { o += '<option value="' + esc(c[0]) + '|' + c[1] + '">' + esc(c[0]) + '（' + c[1] + '%）</option>'; });
    return o + '</optgroup>';
  }
  function brandOptions(sel) {
    return state.world.brands.map(function (b) { return '<option value="' + esc(b.name) + '"' + (b.name === sel ? ' selected' : '') + '>' + esc(b.name) + '（' + esc(b.role) + '）</option>'; }).join('');
  }
  function levelOptions(sel, withEmpty) {
    var o = withEmpty ? '<option value="">— 不指定 —</option>' : '';
    return o + state.world.levels.map(function (l) { return '<option value="' + esc(l) + '"' + (l === sel ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('');
  }

  function openActionModal(kind) {
    if (!state) return;
    var html = '';
    if (kind === 'launch') {
      html = modalHead('发布新机') +
        '<p class="form-hint">发布即上市：本周结算时计入首销（3 周内带「首销」），并生成 24 条评价区。</p>' +
        '<form data-form="launch"><div class="form-grid">' +
          '<div class="field"><label>机型名称 <b>*</b></label><input class="input" name="name" maxlength="24" placeholder="例：知值Note 5 Pro" required></div>' +
          '<div class="field"><label>品牌 <b>*</b></label><select class="select" name="brand">' + brandOptions(state.world.brands[0].name) + '</select></div>' +
          '<div class="field"><label>系列</label><input class="input" name="series" maxlength="24" placeholder="例：知值Note 系列"></div>' +
          '<div class="field"><label>等级</label><select class="select" name="level">' + levelOptions('标准') + '</select></div>' +
          '<div class="field"><label>品类</label><select class="select" name="kind"><option value="phone">手机</option><option value="tablet">平板</option></select></div>' +
          '<div class="field"><label>芯片预设</label><select class="select" data-chip-preset>' + chipPresetOptions() + '</select></div>' +
          '<div class="field"><label>芯片名称</label><input class="input" name="chip" value="骁龙870" maxlength="30"></div>' +
          '<div class="field"><label>锚点 %（870＝100）</label><input class="input" name="chipPct" type="number" step="0.1" min="1" value="100"></div>' +
          '<div class="field"><label>起售价（元）<b>*</b></label><input class="input" name="price" type="number" min="1" step="1" placeholder="例：1799" required></div>' +
          '<div class="field"><label>起步存储</label><select class="select" name="storageStart"><option value="128">128GB</option><option value="256" selected>256GB</option><option value="512">512GB</option><option value="1024">1TB</option></select></div>' +
          '<details class="adv"><summary>更多参数（不填用默认值；会影响评价区的话题）</summary><div class="adv-body"><div class="form-grid">' +
            '<div class="field"><label>电池（mAh）</label><input class="input" name="battery" type="number" value="5500" min="500" step="50"></div>' +
            '<div class="field"><label>有线快充（W）</label><input class="input" name="chargeW" type="number" value="80" min="0" step="1"></div>' +
            '<div class="field"><label>无线充电（W，0=无）</label><input class="input" name="wirelessW" type="number" value="0" min="0" step="1"></div>' +
            '<div class="field"><label>屏幕尺寸（英寸）</label><input class="input" name="screenSize" type="number" value="6.7" min="4" max="16" step="0.01"></div>' +
            '<div class="field"><label>屏幕材质</label><select class="select" name="screenMat"><option value="OLED">OLED</option><option value="LCD">LCD</option></select></div>' +
            '<div class="field"><label>分辨率</label><select class="select" name="resolution"><option value="1K">1K</option><option value="1.5K" selected>1.5K</option><option value="2K">2K</option><option value="3K">3K</option><option value="4K">4K</option></select></div>' +
            '<div class="field"><label>刷新率（Hz）</label><input class="input" name="refresh" type="number" value="120" min="60" max="240" step="1"></div>' +
            '<div class="field"><label>峰值亮度（nit）</label><input class="input" name="peakNit" type="number" value="3000" min="300" step="100"></div>' +
            '<div class="field"><label>主摄像素（MP）</label><input class="input" name="mainMP" type="number" value="50" min="8" step="1"></div>' +
            '<div class="field"><label>长焦</label><select class="select" name="tele"><option value="无">无</option><option value="直立长焦">直立长焦</option><option value="潜望长焦">潜望长焦</option></select></div>' +
            '<div class="field"><label>防护等级</label><input class="input" name="ip" value="IP68" maxlength="10"></div>' +
            '<div class="field"><label>重量（g）</label><input class="input" name="weight" type="number" value="195" min="80" max="500" step="1"></div>' +
          '</div></div></details>' +
          '<div class="field wide"><label>备注（可选，会写进官方口径）</label><input class="input" name="note" maxlength="60" placeholder="例：全系主摄 OIS，首销赠保护壳"></div>' +
          '<div class="form-error wide" data-err style="grid-column:1/-1"></div>' +
        '</div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">加入本周待结算</button></div></form>';
    } else if (kind === 'preheat') {
      html = modalHead('预热') +
        '<p class="form-hint">预热机型会进入「预热区」，不会产生评价区；未公布项会被用来生成下轮粉丝投稿。</p>' +
        '<form data-form="preheat"><div class="form-grid">' +
          '<div class="field"><label>机型名称 <b>*</b></label><input class="input" name="name" maxlength="24" placeholder="例：知未X1" required></div>' +
          '<div class="field"><label>品牌</label><select class="select" name="brand"><option value="">— 暂不指定 —</option>' + brandOptions('') + '</select></div>' +
          '<div class="field"><label>系列</label><input class="input" name="series" maxlength="24" placeholder="例：知未X 系列"></div>' +
          '<div class="field"><label>等级</label><select class="select" name="level">' + levelOptions('', true) + '</select></div>' +
          '<div class="field"><label>预热档位</label><select class="select" name="hype"><option value="预热">预热</option><option value="超前预热">超前预热</option><option value="超超前预热">超超前预热</option></select></div>' +
          '<div class="field"><label>一句话卖点 <b>*</b></label><input class="input" name="teaser" maxlength="40" placeholder="例：新一代旗舰，影像大升级" required></div>' +
          '<div class="field wide"><label>已公布要点（逗号或顿号分隔）</label><input class="input" name="announced" maxlength="80" placeholder="例：芯片 知芯O4、屏幕 2K OLED"></div>' +
          '<div class="field wide"><label>尚未公布项（逗号或顿号分隔）</label><input class="input" name="unknown" maxlength="80" placeholder="例：售价、长焦规格、电池容量"></div>' +
          '<div class="form-error" data-err style="grid-column:1/-1"></div>' +
        '</div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">加入本周待结算</button></div></form>';
    } else if (kind === 'pricecut') {
      var onsale = state.models.filter(function (m) { return m.status === 'on_sale'; });
      html = modalHead('降价 / 调价') +
        '<form data-form="pricecut"><div class="form-grid">' +
          '<div class="field wide"><label>机型 <b>*</b></label><select class="select" name="modelId" required>' +
            onsale.map(function (m) { return '<option value="' + m.id + '">' + esc(m.name) + '（现价 ¥' + m.price + '）</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>方式</label><select class="select" name="mode"><option value="amount">直降（元）</option><option value="percent">百分比（%）</option></select></div>' +
          '<div class="field"><label>数值 <b>*</b></label><input class="input" name="value" type="number" min="0.1" step="0.1" placeholder="例：100 或 5" required></div>' +
          '<div class="form-error" data-err style="grid-column:1/-1"></div>' +
        '</div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn primary">加入本周待结算</button></div></form>';
    } else if (kind === 'discontinue') {
      var onsale2 = state.models.filter(function (m) { return m.status === 'on_sale'; });
      var due = E.calLabel(E.idxToCal(E.calIdx(state.cal) + 5));
      html = modalHead('停产清库') +
        '<p class="form-hint">本周记为停产周，停止销量滚动；含本周在内第 6 个周期（' + esc(due) + '）清库到期自动下架。</p>' +
        '<form data-form="discontinue"><div class="form-grid">' +
          '<div class="field wide"><label>机型 <b>*</b></label><select class="select" name="modelId" required>' +
            onsale2.map(function (m) { return '<option value="' + m.id + '">' + esc(m.name) + '（¥' + m.price + ' 起，累计 ' + (m.cumulative || 0) + ' 万）</option>'; }).join('') + '</select></div>' +
          '<div class="form-error" data-err style="grid-column:1/-1"></div>' +
        '</div>' +
        '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button><button type="submit" class="btn danger">确认停产，加入待结算</button></div></form>';
    }
    openModal(html, kind);
  }

  function confirmModal(title, msg, okText, onOk, danger) {
    openModal(modalHead(title) + '<p style="font-size:13.5px;color:#c5d0dc;line-height:1.8">' + msg + '</p>' +
      '<div class="form-foot"><button type="button" class="btn" data-act="modal-close">取消</button>' +
      '<button type="button" class="btn ' + (danger ? 'danger' : 'primary') + '" data-act="confirm-ok">' + okText + '</button></div>', 'confirm');
    pendingConfirm = onOk;
  }
  var pendingConfirm = null;
  function doConfirm() { var fn = pendingConfirm; pendingConfirm = null; closeModal(); if (fn) fn(); }

  // ---------- 提交处理 ----------
  function fieldVal(form, name) {
    var el = form.elements[name];
    return el ? String(el.value).trim() : '';
  }
  function showFormError(form, msg) {
    var el = form.querySelector('[data-err]');
    if (el) el.textContent = msg || '';
  }

  function handleSubmit(e) {
    var form = e.target;
    if (!form || !form.dataset || !form.dataset.form) return;
    e.preventDefault();
    var kind = form.dataset.form;
    if (kind === 'create') {
      var b = [fieldVal(form, 'b_main') || '知未', fieldVal(form, 'b_sub') || '知值', fieldVal(form, 'b_intl') || '知优', fieldVal(form, 'b_perf') || '知竞'];
      var levels = fieldVal(form, 'levels').split(/[\/,，、|]+/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (!levels.length) levels = A.LEVELS.slice();
      var world = {
        company: b[0],
        brands: [
          { id: 'main', name: b[0], role: '母品牌' }, { id: 'sub', name: b[1], role: '子品牌' },
          { id: 'intl', name: b[2], role: '国际市场' }, { id: 'perf', name: b[3], role: '性能品牌' }
        ],
        levels: levels,
        anchorName: fieldVal(form, 'anchorName') || '骁龙870',
        anchorPct: Number(fieldVal(form, 'anchorPct')) || 100,
        start: { y: Number(fieldVal(form, 'startY')) || 24, m: Number(fieldVal(form, 'startM')) || 4, w: Number(fieldVal(form, 'startW')) || 1 },
        rulesOn: true
      };
      state = E.newState(world);
      saveState();
      toast('宇宙已创立：' + E.calLabel(state.cal));
      render();
      return;
    }
    if (!state) return;
    var res = null;
    if (kind === 'launch') {
      var data = {
        name: fieldVal(form, 'name'), brand: fieldVal(form, 'brand'), series: fieldVal(form, 'series'), level: fieldVal(form, 'level'),
        kind: fieldVal(form, 'kind'), chip: fieldVal(form, 'chip'), chipPct: fieldVal(form, 'chipPct') === '' ? null : Number(fieldVal(form, 'chipPct')),
        price: Number(fieldVal(form, 'price')), storageStart: Number(fieldVal(form, 'storageStart')),
        battery: Number(fieldVal(form, 'battery')), chargeW: Number(fieldVal(form, 'chargeW')), wirelessW: Number(fieldVal(form, 'wirelessW')),
        screenSize: Number(fieldVal(form, 'screenSize')), screenMat: fieldVal(form, 'screenMat'), resolution: fieldVal(form, 'resolution'),
        refresh: Number(fieldVal(form, 'refresh')), peakNit: Number(fieldVal(form, 'peakNit')), mainMP: Number(fieldVal(form, 'mainMP')),
        tele: fieldVal(form, 'tele'), ip: fieldVal(form, 'ip'), weight: Number(fieldVal(form, 'weight')), note: fieldVal(form, 'note')
      };
      res = E.addAction(state, { type: 'launch', data: data });
    } else if (kind === 'preheat') {
      res = E.addAction(state, { type: 'preheat', data: {
        name: fieldVal(form, 'name'), brand: fieldVal(form, 'brand'), series: fieldVal(form, 'series'), level: fieldVal(form, 'level'),
        hype: fieldVal(form, 'hype'), teaser: fieldVal(form, 'teaser'), announced: fieldVal(form, 'announced'), unknown: fieldVal(form, 'unknown')
      } });
    } else if (kind === 'pricecut') {
      res = E.addAction(state, { type: 'pricecut', data: { modelId: fieldVal(form, 'modelId'), mode: fieldVal(form, 'mode'), value: Number(fieldVal(form, 'value')) } });
    } else if (kind === 'discontinue') {
      res = E.addAction(state, { type: 'discontinue', data: { modelId: fieldVal(form, 'modelId') } });
    }
    if (res && res.ok === false) { showFormError(form, res.error); return; }
    saveState();
    closeModal();
    toast('已加入本周待结算');
    render();
  }

  // ---------- 点击事件 ----------
  function handleClick(e) {
    var t = e.target.closest ? e.target.closest('[data-act], [data-mask]') : null;
    if (!t) return;
    if (t.getAttribute('data-mask') && t === e.target) { closeModal(); return; }
    var act = t.getAttribute('data-act');
    if (!act) return;
    if (act === 'modal-close') { closeModal(); return; }
    if (act === 'modal-mask' && e.target === t) { closeModal(); return; }
    if (act === 'confirm-ok') { doConfirm(); return; }
    if (act === 'open-action') { openActionModal(t.getAttribute('data-kind')); return; }
    if (act === 'remove-pending') {
      var i = Number(t.getAttribute('data-idx'));
      E.removeAction(state, i); saveState(); render(); return;
    }
    if (act === 'reset') {
      confirmModal('重置存档', '确定清空当前宇宙的存档吗？所有机型、预热、战报都会删除，无法恢复。', '清空存档', function () {
        try { localStorage.removeItem(KEY); } catch (err) { }
        state = null; ui.feedIdx = null; toast('存档已清空'); render();
      }, true);
      return;
    }
    if (act === 'settle') {
      if (!state.pending.length) {
        confirmModal('结算空周', '本周还没有添加任何官方动作。确定直接结算，并推进到下一周吗？', '结算并推进', doSettle, false);
      } else doSettle();
      return;
    }
    if (act === 'export-md') { exportCurrentReport(); return; }
    if (act === 'copy-md') { copyCurrentReport(); return; }
    if (act === 'feed-prev' || act === 'feed-next') {
      var len = state.reports.length;
      ui.feedIdx = E.clamp((ui.feedIdx == null ? len - 1 : ui.feedIdx) + (act === 'feed-prev' ? -1 : 1), 0, len - 1);
      render(); return;
    }
    if (act === 'lineup-filter') { ui.lineupFilter = t.getAttribute('data-f'); render(); return; }
    if (act === 'lib-tab') { ui.libTab = t.getAttribute('data-t'); render(); return; }
    if (act === 'goto-desk') { location.hash = '#/desk'; return; }
  }

  function doSettle() {
    if (!state) return;
    var rep = E.settle(state);
    saveState();
    ui.feedIdx = state.reports.length - 1;
    toast('第 ' + rep.round + ' 期战报已生成');
    if (parseHash() === 'feed') render(); else location.hash = '#/feed';
  }

  function currentReport() {
    if (!state || !state.reports.length) return null;
    var idx = ui.feedIdx;
    if (idx == null || idx < 0 || idx >= state.reports.length) idx = state.reports.length - 1;
    return state.reports[idx];
  }
  function exportCurrentReport() {
    var rep = currentReport(); if (!rep) return;
    var md = E.reportToMarkdown(state, rep);
    download('知未社区-第' + rep.round + '期-' + rep.label + '.md', md, 'text/markdown;charset=utf-8');
    toast('已导出 Markdown');
  }
  function copyCurrentReport() {
    var rep = currentReport(); if (!rep) return;
    copyText(E.reportToMarkdown(state, rep), '战报全文已复制到剪贴板');
  }

  // ---------- 输入 / 选择 / 键盘 ----------
  var searchTimer = null;
  function handleInput(e) {
    var el = e.target;
    if (!el || !el.id) return;
    if (el.id === 'lineupSearch') {
      ui.lineupQ = el.value;
      clearTimeout(searchTimer); searchTimer = setTimeout(render, 160);
    } else if (el.id === 'libSearch') {
      ui.libQ = el.value;
      clearTimeout(searchTimer); searchTimer = setTimeout(render, 160);
    }
  }
  function handleChange(e) {
    var el = e.target;
    if (!el) return;
    if (el.id === 'feedSelect') { ui.feedIdx = Number(el.value); render(); return; }
    if (el.id === 'libVol') { ui.libVol = el.value; render(); return; }
    if (el.id === 'libStatus') { ui.libStatus = el.value; render(); return; }
    if (el.hasAttribute && el.hasAttribute('data-chip-preset')) {
      var v = el.value; if (!v) return;
      var parts = v.split('|');
      var form = el.closest('form');
      if (form && form.elements.chip && form.elements.chipPct) {
        form.elements.chip.value = parts[0];
        form.elements.chipPct.value = parts[1];
      }
    }
  }
  function handleKey(e) {
    if (e.key === 'Escape' && modalKind) closeModal();
  }

  // ---------- 启动 ----------
  function boot() {
    loadState();
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });
    document.addEventListener('click', handleClick);
    document.addEventListener('submit', handleSubmit);
    document.addEventListener('input', handleInput);
    document.addEventListener('change', handleChange);
    document.addEventListener('keydown', handleKey);
    render();
  }
  boot();
})();
