/* 赵雷 · 歌曲个人解析 — 页面逻辑（原生 JS，无外部依赖） */
(function () {
  'use strict';

  var D = window.ZL_DATA;
  if (!D) { return; }
  var app = document.getElementById('app');
  var albumMap = {};
  D.albums.forEach(function (a) { albumMap[a.id] = a; });

  var TYPE_LABEL = { studio: '录音室专辑', concert: '演唱会专辑', live: '现场专辑', singles: '单曲合集', early: '早期合集', preview: '版式预览' };
  var GROUP_ORDER = [
    { key: 'studio', label: '录音室专辑' },
    { key: 'early', label: '早期歌曲', hint: '早期创作与未正式发行录音' },
    { key: 'live', label: '现场专辑', hint: '1 张演唱会专辑 + 3 张现场' },
    { key: 'singles', label: '单曲与散作' }
  ];
  var SHORT = {
    'zxl': '赵小雷', 'jmc': '吉姆餐厅', 'wfcz': '无法长大', 'sqj': '署前街少年',
    'early': '早期歌曲',
    'mysignal': '没有信号 LIVE', 'dsfs18': '专场 2018', 'dsfs19': '专场 2019',
    'jx-live': '家乡 live', 'singles': '单曲合集'
  };
  var MODE_LABEL = { lines: '逐句对照', split: '左右分栏', anchor: '全文锚点' };
  var MODE_ORDER = ['lines', 'split', 'anchor'];
  var mode = 'lines';
  try {
    var savedMode = localStorage.getItem('zl_mode');
    if (savedMode && MODE_LABEL[savedMode]) { mode = savedMode; }
  } catch (e) { /* ignore */ }

  var pendingAlbum = null;
  var curSong = null;
  var lastChip = '';

  var IC = {
    back: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"></path><path d="m11 6-6 6 6 6"></path></svg>',
    down: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v13"></path><path d="m6.5 12.5 5.5 5.5 5.5-5.5"></path></svg>',
    right: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"></path><path d="m13 6 6 6-6 6"></path></svg>',
    info: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"></circle><path d="M12 11v5"></path><path d="M12 7.6v.2"></path></svg>',
    music: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V6l10-2v12"></path><circle cx="6.5" cy="18" r="2.5"></circle><circle cx="16.5" cy="16" r="2.5"></circle></svg>'
  };

  /* ---------- 小工具 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rich(t) {
    return esc(t)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .split(/\n{2,}/)
      .map(function (p) { return '<p>' + p.replace(/\n/g, '<br>') + '</p>'; })
      .join('');
  }
  function richInline(t) {
    return esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function songsOf(a) {
    return a.songIds.map(function (id) { return D.songs[id]; }).filter(Boolean);
  }
  /* 解析既支持旧版纯字符串，也支持 [{k:'ai'|'user', t:'…'}] 分段：
     ai = 解析，user = 合解析（用户观点）。 */
  function noteParts(n) {
    if (!n) { return []; }
    if (typeof n === 'string') {
      var t = n.trim();
      return t ? [{ k: 'ai', t: t }] : [];
    }
    if (!Array.isArray(n)) { return []; }
    return n.filter(function (p) { return p && p.t && String(p.t).trim(); }).map(function (p) {
      return { k: p.k === 'user' ? 'user' : 'ai', t: String(p.t) };
    });
  }
  function hasNote(n) { return noteParts(n).length > 0; }
  function notePlain(n) {
    return noteParts(n).map(function (p) { return p.t.replace(/\*\*/g, ''); }).join(' ');
  }
  function partsHtml(n) {
    return noteParts(n).map(function (p) {
      var k = p.k === 'user' ? 'user' : 'ai';
      return '<div class="np np-' + k + '"><span class="np-tag">' + (k === 'user' ? '合解析' : '解析') + '</span>' +
        '<div class="np-body note-body">' + rich(p.t) + '</div></div>';
    }).join('');
  }
  function getIndexed(song) {
    var flat = [];
    var g = 0;
    (song.lyrics || []).forEach(function (st, si) {
      (st.lines || []).forEach(function (ln, li) {
        g += 1;
        flat.push({ no: g, stanza: si, idx: li, text: ln.text || '', note: ln.note || '', id: 'l' + g });
      });
    });
    return flat;
  }
  function notesCount(song) {
    return getIndexed(song).filter(function (x) { return hasNote(x.note); }).length;
  }
  function parsedSongsList() {
    return Object.keys(D.songs).map(function (k) { return D.songs[k]; })
      .filter(function (s) { return notesCount(s) > 0; })
      .sort(function (a, b) {
        var da = a.analysisUpdatedAt || '';
        var db = b.analysisUpdatedAt || '';
        if (da === db) { return a.title.localeCompare(b.title, 'zh-Hans-CN'); }
        return da < db ? 1 : -1;
      });
  }

  /* ============================================================
     首页
     ============================================================ */
  function coverImg(a, alt) {
    if (!a || !a.cover) { return ''; }
    return '<img class="cover-art" src="' + esc(a.cover) + '" alt="' + esc(alt || '') + '" loading="lazy" decoding="async">';
  }

  function albumCard(a) {
    var list = songsOf(a);
    var total = list.length;
    var parsed = list.filter(function (s) { return notesCount(s) > 0; }).length;
    var pct = total ? Math.round(parsed / total * 100) : 0;
    var cls = 'album-card' + (a.group === 'live' ? ' is-live-card' : '') + (a.type === 'singles' ? ' wide' : '');
    var cover = a.cover
      ? '<div class="album-cover has-art">' + coverImg(a) + '</div>'
      : '<div class="album-cover" aria-hidden="true">' +
        '<span class="cover-code">' + esc(a.code) + '</span>' +
        '<span class="cover-vinyl"></span>' +
        '<span class="cover-title">' + esc(a.title) + '</span>' +
        '</div>';
    var body = '<div class="album-body">' +
      '<div class="album-kicker">' + esc(TYPE_LABEL[a.type]) + ' · ' + esc(a.year) + '</div>' +
      '<div class="title-line"><h3>' + esc(a.title) + '</h3></div>' +
      (a.type === 'singles'
        ? '<div class="single-titles">' + list.map(function (s) { return '<span>' + esc(s.title) + '</span>'; }).join('') + '</div>'
        : '') +
      '<div class="album-meta"><span>' + total + ' 首</span><i></i><span>解析 ' + parsed + ' / ' + total + '</span></div>' +
      '<div class="progress" aria-hidden="true"><i style="width:' + pct + '%"></i></div>' +
      '</div>';
    return '<a class="' + cls + '" href="#/" data-scroll-album="' + a.id + '" style="--tint:' + a.tint + ';--tint2:' + a.tint2 + '" aria-label="跳到专辑 ' + esc(a.title) + ' 的曲目">' +
      cover + body + '</a>';
  }

  function trackRow(s) {
    var n = notesCount(s);
    var by = [];
    if (s.lyricist !== '赵雷') { by.push('词：' + s.lyricist); }
    if (s.composer !== '赵雷') { by.push('曲：' + s.composer); }
    var inst = s.instruments.length
      ? s.instruments.slice(0, 5).join(' · ') + (s.instruments.length > 5 ? ' +' + (s.instruments.length - 5) : '')
      : '乐器名单待补';
    var sub = by.concat([inst]).join(' ｜ ');
    return '<li><a class="track" href="#/song/' + s.id + '">' +
      '<span class="track-no">' + pad2(s.no) + '</span>' +
      '<span class="track-main">' +
        '<span class="track-title">' + esc(s.title) + (s.live ? '<span class="live-tag">现场</span>' : '') + '</span>' +
        '<span class="track-sub">' + esc(sub) + '</span>' +
      '</span>' +
      '<span class="track-dur">' + esc(s.duration) + '</span>' +
      (n ? '<span class="track-state done">已解析 ' + n + ' 句</span>' : '<span class="track-state">待补解析</span>') +
      '</a></li>';
  }

  function albumBlock(a) {
    var list = songsOf(a);
    var total = list.length;
    var parsed = list.filter(function (s) { return notesCount(s) > 0; }).length;
    return '<article class="album-block" id="album-' + a.id + '" data-album="' + a.id + '" style="--tint:' + a.tint + ';--tint2:' + a.tint2 + '">' +
      '<header class="album-block-head">' +
        '<div class="album-thumb' + (a.cover ? ' has-art' : '') + '" aria-hidden="true">' + (a.cover ? coverImg(a) : '<span>' + esc(a.title.slice(0, 1)) + '</span>') + '</div>' +
        '<div class="album-info">' +
          '<div class="album-type">' + esc(TYPE_LABEL[a.type]) + ' · ' + esc(a.date) + ' · ' + esc(a.label) + '</div>' +
          '<h2>' + esc(a.title) + '</h2>' +
          '<p class="album-desc">' + esc(a.desc) + '</p>' +
          '<div class="album-head-meta"><span>共 <b>' + total + '</b> 首</span><span>解析进度 <b>' + parsed + ' / ' + total + '</b></span></div>' +
        '</div>' +
      '</header>' +
      '<ol class="tracklist">' + list.map(trackRow).join('') + '</ol>' +
      '</article>';
  }

  function viewHome() {
    var all = Object.keys(D.songs).map(function (k) { return D.songs[k]; });
    var total = all.length;
    var parsed = parsedSongsList().length;
    var html = '';
    html += '<section class="hero">' +
      '<p class="eyebrow">ZHAO LEI · LYRICS NOTES</p>' +
      '<h1>赵雷歌曲<em>个人解析</em></h1>' +
      '<p class="hero-sub">把每一首歌拆开，逐句写下我听到的赵雷。专辑、词曲、编曲和乐器都整理在这里，解析一篇一篇慢慢补。</p>' +
      '<div class="hero-stats">' +
        '<span class="stat-chip"><b>' + D.albums.length + '</b>组专辑</span>' +
        '<span class="stat-chip"><b>' + total + '</b>首曲目</span>' +
        '<span class="stat-chip">解析进度 <b>' + parsed + '</b>/ ' + total + ' 首</span>' +
        '<span class="stat-chip">资料整理于 <b>' + esc(D.site.updated) + '</b></span>' +
      '</div>' +
      '<div class="hero-actions">' +
        '<button class="btn-primary" type="button" data-scroll-index>浏览专辑索引' + IC.down + '</button>' +
        '<a class="btn-ghost" href="#/preview">看「歌词 × 解析」版式预览' + IC.right + '</a>' +
      '</div>' +
      '</section>';

    /* 专辑索引 */
    html += '<section class="index-sec" id="albums-index">' +
      '<div class="sec-head"><h2>专辑索引</h2><span class="sec-hint">点卡片跳到该专辑的曲目</span></div>';
    GROUP_ORDER.forEach(function (g) {
      var list = D.albums.filter(function (a) { return a.group === g.key; });
      if (!list.length) { return; }
      html += '<div class="index-group-title">' + esc(g.label) + (g.hint ? ' · ' + esc(g.hint) : '') + '</div>';
      html += '<div class="album-grid">' + list.map(albumCard).join('') + '</div>';
    });
    html += '</section>';

    /* 快捷跳转 */
    html += '<nav class="jumpbar" id="jumpbar" aria-label="专辑快捷跳转">' +
      '<button class="jump-chip idx-chip" type="button" data-scroll-index>索引 ↑</button>' +
      D.albums.map(function (a) {
        return '<button class="jump-chip" type="button" data-chip="' + a.id + '" data-jump="' + a.id + '">' + esc(SHORT[a.id] || a.title) + '</button>';
      }).join('') +
      '</nav>';

    /* 专辑区块与曲目 */
    html += '<div class="album-list">' + D.albums.map(albumBlock).join('') + '</div>';
    return html;
  }

  /* ============================================================
     歌曲页（真实歌曲 / 版式预览共用）
     ============================================================ */
  function factsHtml(s) {
    var facts = [['作词', s.lyricist || '—'], ['作曲', s.composer || '—'], ['编曲', s.arranger || '—'], ['时长', s.duration || '—']];
    return facts.map(function (f) {
      return '<span class="fact"><span>' + esc(f[0]) + '</span><b>' + esc(f[1]) + '</b></span>';
    }).join('');
  }

  function instrumentsHtml(s) {
    if (!s.instruments || !s.instruments.length) {
      return '<span class="tag none">公开资料暂未收录逐曲乐器名单</span>';
    }
    return s.instruments.map(function (x) { return '<span class="tag">' + esc(x) + '</span>'; }).join('');
  }

  function creditsHtml(s) {
    if (s.credits && s.credits.length) {
      return '<details class="credits"><summary>制作名单与来源（' + s.credits.length + ' 条）</summary>' +
        '<ul class="credit-list">' + s.credits.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' +
        '<p class="credit-source">来源：' + esc(s.creditSource || '—') + (s.creditNote ? '。' + esc(s.creditNote) : '') + '</p>' +
        '</details>';
    }
    return '<p class="credit-source">资料说明：' + esc(s.creditNote || '公开曲库未收录逐曲制作名单。') + '（来源：' + esc(s.creditSource || '—') + '）</p>';
  }

  function analysisHead(s, noteCount, lineCount, hasLyrics, isPreview) {
    var hint;
    if (isPreview) {
      hint = '示例文字 · 已标注 ' + noteCount + ' 段解析 · 共 ' + lineCount + ' 句';
    } else if (!hasLyrics) {
      hint = '歌词与解析尚未录入';
    } else if (noteCount) {
      hint = '已写 ' + noteCount + ' 段解析 · 共 ' + lineCount + ' 句歌词';
    } else {
      hint = '歌词已录入 · 解析还没开始写';
    }
    var seg = '';
    if (hasLyrics) {
      seg = '<div class="seg" role="group" aria-label="解析对照版式">' +
        MODE_ORDER.map(function (m) {
          var on = m === mode;
          return '<button type="button" data-mode="' + m + '" class="' + (on ? 'is-active' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + MODE_LABEL[m] + '</button>';
        }).join('') +
        '</div>';
    }
    var jump = '';
    if (s && s.fullAnalysis && s.fullAnalysis.sections && s.fullAnalysis.sections.length) {
      jump = '<button type="button" class="btn-ghost fa-jump" data-fa="fullAnalysis">完整解析' + IC.down + '</button>';
    }
    var tools = (seg || jump) ? '<div class="analysis-tools">' + seg + jump + '</div>' : '';
    return '<div class="analysis-head"><div><h2>歌词与解析</h2><p class="analysis-hint">' + esc(hint) + '</p></div>' + tools + '</div>';
  }

  function emptyAnalysisHtml() {
    return '<div class="empty-analysis">' +
      '<span class="empty-ic" aria-hidden="true">' + IC.music + '</span>' +
      '<div>' +
        '<h3>这首歌的歌词与解析还没录入</h3>' +
        '<p>词曲、编曲和乐器资料已经整理好了。等收到这首歌的解析后，这里会按选定的版式逐句对应：每句歌词下面紧跟它对应的解析。</p>' +
        '<div class="empty-actions"><a class="btn-ghost" href="#/preview">看版式预览' + IC.right + '</a></div>' +
      '</div>' +
    '</div>';
  }

  /* ---------- 段落标题 / 完整解析内容块 ---------- */
  function stanzaHead(st) {
    if (!st || (!st.label && !st.tag)) { return ''; }
    return '<div class="stanza-head">' +
      (st.label ? '<span class="stanza-label">' + esc(st.label) + '</span>' : '') +
      (st.tag ? '<span class="stanza-tag">' + esc(st.tag) + '</span>' : '') +
      '</div>';
  }
  function stanzaIntroHtml(st) {
    if (!st || !st.intro || !noteParts(st.intro).length) { return ''; }
    return '<div class="stanza-intro">' + partsHtml(st.intro) + '</div>';
  }
  function tableHtml(b) {
    var rows = b.rows || [];
    if (!rows.length) { return ''; }
    var head = b.head !== false;
    var bodyRows = head ? rows.slice(1) : rows;
    var h = '<div class="fa-table-wrap"><table class="fa-table' + (b.kv ? ' is-kv' : '') + '">';
    if (head) {
      h += '<thead><tr>' + rows[0].map(function (c) { return '<th scope="col">' + richInline(c) + '</th>'; }).join('') + '</tr></thead>';
    }
    h += '<tbody>' + bodyRows.map(function (r) {
      return '<tr>' + r.map(function (c, ci) {
        return (ci === 0 && !head)
          ? '<th scope="row">' + richInline(c) + '</th>'
          : '<td>' + richInline(c) + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>';
    return h;
  }
  function blockHtml(b) {
    if (!b) { return ''; }
    switch (b.t) {
      case 'p': return '<div class="fa-p">' + rich(b.x) + '</div>';
      case 'u':
        return '<div class="fa-user np np-user"><span class="np-tag">合解析</span>' +
          '<div class="np-body note-body">' + rich(b.x) + '</div></div>';
      case 'h': return '<h4 class="fa-h">' + esc(b.x) + '</h4>';
      case 'callout':
        return '<div class="fa-callout">' + (b.title ? '<b class="fa-callout-t">' + esc(b.title) + '</b>' : '') +
          '<div class="fa-callout-b">' + rich(b.x) + '</div></div>';
      case 'quote':
        return '<blockquote class="fa-quote">' + (b.lead ? '<span class="fa-quote-lead">' + esc(b.lead) + '</span>' : '') +
          rich(b.x) + '</blockquote>';
      case 'ul':
        return '<ul class="fa-list">' + (b.items || []).map(function (it) { return '<li>' + richInline(it) + '</li>'; }).join('') + '</ul>';
      case 'table': return tableHtml(b);
      default: return '';
    }
  }
  function extraHtml(ex) {
    if (!ex) { return ''; }
    var inner = (ex.blocks || []).map(blockHtml).join('');
    if (!inner) { return ''; }
    return '<div class="stanza-extra">' +
      '<div class="stanza-extra-head"><span>' + esc(ex.title || '补充解析') + '</span></div>' + inner + '</div>';
  }
  function fullAnalysisHtml(song) {
    var fa = song.fullAnalysis;
    if (!fa || !fa.sections || !fa.sections.length) { return ''; }
    var html = '<section class="full-section" id="fullAnalysis">';
    html += '<div class="full-head"><p class="eyebrow">FULL NOTES</p><h2>完整解析</h2>' +
      (fa.subtitle ? '<p class="full-sub">' + esc(fa.subtitle) + '</p>' : '') + '</div>';
    if (fa.meta && fa.meta.length) {
      html += '<div class="fa-meta"><table class="fa-table is-kv"><tbody>' + fa.meta.map(function (r) {
        return '<tr><th scope="row">' + esc(r[0]) + '</th><td>' + richInline(r[1]) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    }
    if (fa.origin) { html += '<p class="fa-origin">' + esc(fa.origin) + '</p>'; }
    html += '<div class="fa-toc" role="navigation" aria-label="完整解析章节">' + fa.sections.map(function (sec, i) {
      return '<button type="button" class="fa-chip" data-fa="fa-sec-' + (i + 1) + '">' + esc(sec.no) + '、' + esc(sec.title) + '</button>';
    }).join('') + '</div>';
    fa.sections.forEach(function (sec, i) {
      html += '<section class="fa-sec" id="fa-sec-' + (i + 1) + '">' +
        '<h3 class="fa-title"><span class="fa-no">' + esc(sec.no) + '</span><span>' + esc(sec.title) + '</span></h3>' +
        (sec.sub ? '<p class="fa-sub">' + esc(sec.sub) + '</p>' : '') +
        (sec.blocks || []).map(blockHtml).join('') + '</section>';
    });
    html += '</section>';
    return html;
  }

  function renderLines(song) {
    var flat = getIndexed(song);
    var k = 0;
    var html = '';
    (song.lyrics || []).forEach(function (st) {
      html += '<div class="stanza">' + stanzaHead(st) + stanzaIntroHtml(st);
      (st.lines || []).forEach(function () {
        var o = flat[k]; k += 1;
        html += '<div class="line-item">' +
          '<div class="lyric-line"><span class="line-no">' + pad2(o.no) + '</span><p class="lyric-text">' + esc(o.text) + '</p></div>' +
          (hasNote(o.note) ? '<div class="note-block">' + partsHtml(o.note) + '</div>' : '') +
          '</div>';
      });
      html += extraHtml(st.extra);
      html += '</div>';
    });
    return html;
  }

  function renderSplit(song) {
    var flat = getIndexed(song);
    var k = 0;
    var html = '<div class="split"><div class="split-head"><span>歌词</span><span>解析</span></div>';
    (song.lyrics || []).forEach(function (st) {
      if (st.label || st.tag) { html += '<div class="split-stanza">' + stanzaHead(st) + '</div>'; }
      if (st.intro && noteParts(st.intro).length) { html += '<div class="split-intro">' + partsHtml(st.intro) + '</div>'; }
      (st.lines || []).forEach(function () {
        var o = flat[k]; k += 1;
        var has = hasNote(o.note);
        html += '<div class="split-row">' +
          '<div class="split-lyric"><span class="line-no">' + pad2(o.no) + '</span><p class="lyric-text">' + esc(o.text) + '</p></div>' +
          '<div class="split-note' + (has ? '' : ' empty') + '">' + (has ? partsHtml(o.note) : '—') + '</div>' +
          '</div>';
      });
      if (st.extra) { html += '<div class="split-extra">' + extraHtml(st.extra) + '</div>'; }
    });
    html += '</div>';
    return html;
  }

  function renderAnchor(song) {
    var flat = getIndexed(song);
    var noteNo = 0;
    var noteIndex = {};
    flat.forEach(function (o) {
      if (hasNote(o.note)) { noteNo += 1; noteIndex[o.id] = noteNo; }
    });
    var lyr = '';
    var notes = '';
    var k = 0;
    var m = 0;
    (song.lyrics || []).forEach(function (st) {
      lyr += '<div class="stanza">' + stanzaHead(st);
      var stNotes = '';
      (st.lines || []).forEach(function () {
        var o = flat[k]; k += 1;
        var n = noteIndex[o.id];
        lyr += '<div class="anchor-line" data-line="' + o.id + '">' +
          '<p class="lyric-text">' + esc(o.text) + '</p>' +
          (n ? '<button class="anchor-ref" type="button" data-note="n' + n + '" aria-label="查看第 ' + o.no + ' 句的解析">' + n + '</button>' : '') +
          '</div>';
        if (hasNote(o.note)) {
          m += 1;
          stNotes += '<article class="anchor-card" id="note-n' + m + '" data-line="' + o.id + '" tabindex="0" role="button" aria-label="第 ' + o.no + ' 句的解析，点击定位歌词">' +
            '<header><span>第 ' + o.no + ' 句的解析</span><span class="up">↑ 定位歌词</span></header>' +
            '<p class="anchor-quote">' + esc(o.text) + '</p>' +
            '<div class="note-body">' + partsHtml(o.note) + '</div>' +
            '</article>';
        }
      });
      lyr += '</div>';
      if (st.intro && noteParts(st.intro).length) {
        notes += '<article class="anchor-card anchor-block-card"><header><span>' + esc(st.label || '段落') + ' · 段落导读</span></header>' +
          '<div class="note-body">' + partsHtml(st.intro) + '</div></article>';
      }
      notes += stNotes;
      if (st.extra) {
        var exInner = (st.extra.blocks || []).map(blockHtml).join('');
        if (exInner) {
          notes += '<article class="anchor-card anchor-block-card"><header><span>' + esc(st.extra.title || '补充解析') + '</span></header>' + exInner + '</article>';
        }
      }
    });
    if (!m && !notes) { notes = '<div class="anchor-empty">这首歌还没有写解析。</div>'; }
    return '<div class="anchor-wrap"><div class="anchor-lyrics" aria-label="歌词全文">' + lyr + '</div><aside class="anchor-notes" aria-label="解析列表">' + notes + '</aside></div>';
  }

  function renderMode(song, m) {
    if (m === 'split') { return renderSplit(song); }
    if (m === 'anchor') { return renderAnchor(song); }
    return renderLines(song);
  }

  function pager(s) {
    var a = albumMap[s.album];
    if (!a) { return ''; }
    var idx = a.songIds.indexOf(s.id);
    var prev = idx > 0 ? D.songs[a.songIds[idx - 1]] : null;
    var next = idx < a.songIds.length - 1 ? D.songs[a.songIds[idx + 1]] : null;
    var prevHtml = prev
      ? '<a href="#/song/' + prev.id + '"><span>上一首</span><b>' + esc(prev.title) + '</b></a>'
      : '<span class="ghost" aria-hidden="true"></span>';
    var nextHtml = next
      ? '<a class="next" href="#/song/' + next.id + '"><span>下一首</span><b>' + esc(next.title) + '</b></a>'
      : '<span class="ghost" aria-hidden="true"></span>';
    return '<nav class="pager" aria-label="同专辑切换">' + prevHtml + nextHtml + '</nav>';
  }

  function renderSongLike(s, a, isPreview) {
    curSong = s;
    var flat = getIndexed(s);
    var noteCount = flat.filter(function (x) { return hasNote(x.note); }).length;
    var hasLyrics = flat.length > 0;
    var glyph = isPreview ? '预' : String(a.title || '').slice(0, 1);
    var html = '<div class="song-view">';
    html += isPreview
      ? '<a class="back-link" href="#/">' + IC.back + '返回首页</a>'
      : '<button class="back-link" type="button" data-back-album="' + a.id + '">' + IC.back + '返回《' + esc(a.title) + '》</button>';
    if (isPreview) {
      html += '<div class="preview-banner">' + IC.info + '<span>这是版式预览：下面的歌词与解析均为示例文字，不是赵雷的歌词。真实解析会按同样的样式逐句排好。</span></div>';
    }
    var eyebrow = isPreview
      ? '《版式预览》 · 示例文字'
      : '<span class="nowrap">《' + esc(a.title) + '》</span> · <span class="nowrap">' + (s.live ? '现场版' : '第 ' + s.no + ' 首') + '</span> · <span class="nowrap">' + esc(s.date || a.date) + '</span>';
    var liveBadge = (!isPreview && s.live && !/live/i.test(s.title)) ? '<span class="live-tag">现场版</span>' : '';
    var songCover = (a && a.cover)
      ? '<div class="song-cover has-art">' + coverImg(a, '《' + a.title + '》专辑封面') + '</div>'
      : '<div class="song-cover" aria-hidden="true"><span class="cover-vinyl"></span><span class="cover-glyph">' + esc(glyph) + '</span></div>';
    html += '<section class="song-head" style="--tint:' + a.tint + ';--tint2:' + a.tint2 + '">' +
      songCover +
      '<div class="song-info">' +
        '<p class="song-eyebrow">' + eyebrow + '</p>' +
        '<h1 class="song-title">' + esc(s.title) + liveBadge + '</h1>' +
        '<div class="song-facts">' + factsHtml(s) + '</div>' +
        '<div class="instr-row"><span class="instr-label">使用乐器</span>' + instrumentsHtml(s) + '</div>' +
        creditsHtml(s) +
      '</div>' +
      '</section>';
    html += '<section class="analysis-section">' +
      analysisHead(s, noteCount, flat.length, hasLyrics, isPreview) +
      '<div id="analysisBody">' + (hasLyrics ? renderMode(s, mode) : emptyAnalysisHtml()) + '</div>' +
      '</section>';
    html += fullAnalysisHtml(s);
    if (!isPreview) { html += pager(s); }
    html += '</div>';
    return html;
  }

  /* ============================================================
     最近更新页
     ============================================================ */
  function recentItem(s) {
    var a = albumMap[s.album];
    var flat = getIndexed(s);
    var firstNote = '';
    for (var i = 0; i < flat.length; i++) {
      if (hasNote(flat[i].note)) { firstNote = notePlain(flat[i].note).replace(/\s+/g, ' '); break; }
    }
    var ex = firstNote.length > 76 ? firstNote.slice(0, 76) + '…' : firstNote;
    return '<a class="recent-item" href="#/song/' + s.id + '">' +
      '<span class="recent-date">' + esc(s.analysisUpdatedAt || '—') + '</span>' +
      '<span class="recent-main"><b>' + esc(s.title) + '</b><small>《' + esc(a ? a.title : '') + '》 · 已写 ' + notesCount(s) + ' 段解析</small>' +
        (ex ? '<p class="recent-excerpt">' + esc(ex) + '</p>' : '') + '</span>' +
      '<span class="recent-go">查看解析 →</span>' +
      '</a>';
  }

  function viewRecent() {
    var all = Object.keys(D.songs).map(function (k) { return D.songs[k]; });
    var total = all.length;
    var parsed = parsedSongsList();
    var latest = parsed.length ? (parsed[0].analysisUpdatedAt || '—') : '—';
    var html = '<div class="page-head">' +
      '<p class="eyebrow">RECENT</p>' +
      '<h1>最近更新</h1>' +
      '<p>这里按时间列出最近补充或修改过解析的歌曲。写入解析时标上日期，它就会排在最上面。</p>' +
      '</div>';
    html += '<div class="recent-stats">' +
      '<div class="stat-card"><span>已写解析</span><b>' + parsed.length + '<small>/ ' + total + ' 首</small></b></div>' +
      '<div class="stat-card"><span>最近一次解析更新</span><b>' + esc(latest) + '</b></div>' +
      '<div class="stat-card"><span>等待录入</span><b>' + (total - parsed.length) + '<small>首</small></b></div>' +
      '</div>';
    if (parsed.length) {
      html += '<div class="recent-list">' + parsed.map(recentItem).join('') + '</div>';
    } else {
      html += '<div class="empty-analysis">' +
        '<span class="empty-ic" aria-hidden="true">' + IC.music + '</span>' +
        '<div>' +
          '<h3>还没有解析更新记录</h3>' +
          '<p>把解析发给我之后，这里会自动按日期排好：哪首歌、写了几段解析、最近一次什么时候更新，并可以直接点进去看。现在可以先看看版式预览。</p>' +
          '<div class="empty-actions">' +
            '<a class="btn-ghost" href="#/preview">看版式预览' + IC.right + '</a>' +
            '<a class="btn-ghost" href="#/">回首页选一首歌' + IC.right + '</a>' +
          '</div>' +
        '</div>' +
      '</div>';
    }
    html += '<section class="notes-card"><h2>资料整理记录</h2><ol class="timeline">';
    D.site.changelog.forEach(function (entry, ei) {
      entry.items.forEach(function (it, ii) {
        html += '<li><time>' + esc(entry.date) + '</time>' +
          (ii === 0 ? '<b>' + esc(entry.v || entry.title || '') + '</b>' : '') +
          '<p>' + esc(it) + '</p></li>';
      });
    });
    html += '</ol></section>';
    return html;
  }

  function renderNotFound() {
    app.innerHTML = '<div class="song-view"><div class="empty-analysis" style="margin-top:24px">' +
      '<span class="empty-ic" aria-hidden="true">' + IC.music + '</span>' +
      '<div><h3>没有找到这首歌</h3><p>链接里的歌曲编号可能不对，或者这首歌还没有收进页面。</p>' +
      '<div class="empty-actions"><a class="btn-ghost" href="#/">回首页' + IC.right + '</a></div></div></div></div>';
    document.title = '未找到 · 赵雷歌曲个人解析';
  }

  /* ============================================================
     交互：快捷跳转 / 版式切换 / 锚点定位
     ============================================================ */
  function jumpOffset() {
    var tb = document.getElementById('topbar');
    var jb = document.getElementById('jumpbar');
    return (tb ? tb.offsetHeight : 64) + (jb ? jb.offsetHeight : 0) + 14;
  }

  function setActiveChip(id) {
    id = id || '';
    if (id === lastChip) { return; }
    lastChip = id;
    var bar = document.getElementById('jumpbar');
    if (!bar) { return; }
    var chips = bar.querySelectorAll('.jump-chip[data-chip]');
    Array.prototype.forEach.call(chips, function (c) {
      var on = c.getAttribute('data-chip') === id;
      c.classList.toggle('is-active', on);
      if (on && bar.scrollWidth > bar.clientWidth + 4) {
        var left = c.offsetLeft - bar.clientWidth / 2 + c.offsetWidth / 2;
        bar.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
      }
    });
  }

  function scrollToAlbum(id) {
    var el = document.getElementById('album-' + id);
    if (!el) { return; }
    var y = el.getBoundingClientRect().top + window.scrollY - jumpOffset();
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    setActiveChip(id);
  }

  function scrollToIndex() {
    var el = document.getElementById('albums-index');
    if (!el) { return; }
    var tb = document.getElementById('topbar');
    var y = el.getBoundingClientRect().top + window.scrollY - (tb ? tb.offsetHeight : 64) - 10;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    setActiveChip('');
  }

  function setMode(m) {
    if (!MODE_LABEL[m]) { return; }
    mode = m;
    try { localStorage.setItem('zl_mode', m); } catch (e) { /* ignore */ }
    var btns = document.querySelectorAll('.seg [data-mode]');
    Array.prototype.forEach.call(btns, function (b) {
      var on = b.getAttribute('data-mode') === m;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var body = document.getElementById('analysisBody');
    if (body && curSong) { body.innerHTML = renderMode(curSong, m); }
  }

  function flash(el) {
    if (!el) { return; }
    el.classList.remove('is-flash');
    void el.offsetWidth;
    el.classList.add('is-flash');
    setTimeout(function () { el.classList.remove('is-flash'); }, 1900);
  }

  function jumpToNote(nid) {
    var note = document.getElementById('note-' + nid);
    if (!note) { return; }
    var line = document.querySelector('.anchor-line[data-line="' + note.getAttribute('data-line') + '"]');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    note.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    flash(note);
    flash(line);
  }

  function jumpToLine(lid) {
    var line = document.querySelector('.anchor-line[data-line="' + lid + '"]');
    if (!line) { return; }
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    line.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    flash(line);
    var card = document.querySelector('.anchor-card[data-line="' + lid + '"]');
    flash(card);
  }

  /* ============================================================
     路由与渲染
     ============================================================ */
  function parseRoute() {
    var h = String(location.hash || '').replace(/^#\/?/, '');
    if (h.indexOf('song/') === 0) {
      return { view: 'song', id: decodeURIComponent(h.slice(5)) };
    }
    if (h === 'recent') { return { view: 'recent' }; }
    if (h === 'preview') { return { view: 'preview' }; }
    return { view: 'home' };
  }

  function render() {
    var r = parseRoute();
    curSong = null;
    lastChip = '';
    closeAbout();
    Array.prototype.forEach.call(document.querySelectorAll('.topbar-acts .pill'), function (el) { el.classList.remove('nav-on'); });

    if (r.view === 'home') {
      document.title = '赵雷 · 歌曲个人解析';
      app.innerHTML = viewHome();
      if (pendingAlbum) {
        var id = pendingAlbum;
        pendingAlbum = null;
        window.scrollTo(0, 0);
        requestAnimationFrame(function () {
          setTimeout(function () { scrollToAlbum(id); }, 40);
        });
      } else {
        window.scrollTo(0, 0);
      }
    } else if (r.view === 'song') {
      var s = D.songs[r.id];
      if (!s) { renderNotFound(); return; }
      var a = albumMap[s.album];
      document.title = s.title + ' · 《' + a.title + '》 · 赵雷歌曲个人解析';
      app.innerHTML = renderSongLike(s, a, false);
      window.scrollTo(0, 0);
    } else if (r.view === 'recent') {
      document.title = '最近更新 · 赵雷歌曲个人解析';
      app.innerHTML = viewRecent();
      var nr = document.getElementById('navRecent');
      if (nr) { nr.classList.add('nav-on'); }
      window.scrollTo(0, 0);
    } else if (r.view === 'preview') {
      document.title = '版式预览 · 赵雷歌曲个人解析';
      app.innerHTML = renderSongLike(D.preview, { id: 'preview', title: '版式预览', tint: '#a67c52', tint2: '#5a4230', code: 'DEMO' }, true);
      window.scrollTo(0, 0);
    }
  }

  /* ============================================================
     关于弹窗
     ============================================================ */
  var aboutModal = document.getElementById('aboutModal');
  var btnAbout = document.getElementById('btnAbout');
  var aboutClose = document.getElementById('aboutClose');

  function buildAbout() {
    var box = document.getElementById('aboutChangelog');
    if (!box) { return; }
    box.innerHTML = D.site.changelog.map(function (entry) {
      var ver = entry.v || entry.title || '';
      return '<div class="changelog-item' + (entry.cur ? ' is-cur' : '') + '"><h4>' +
        (ver ? '<span class="log-ver">' + esc(ver) + '</span>' : '') +
        (entry.cur ? '<span class="log-cur">当前</span>' : '') +
        '<time>' + esc(entry.date) + '</time></h4>' +
        '<ul>' + entry.items.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul></div>';
    }).join('');
    var vEl = document.getElementById('aboutVersion');
    if (vEl && D.site.version) { vEl.textContent = '当前版本 ' + D.site.version; }
  }
  function openAbout() {
    buildAbout();
    aboutModal.hidden = false;
    document.body.classList.add('modal-open');
    if (aboutClose) { aboutClose.focus(); }
  }
  function closeAbout() {
    if (!aboutModal || aboutModal.hidden) { return; }
    aboutModal.hidden = true;
    document.body.classList.remove('modal-open');
  }
  if (btnAbout) { btnAbout.addEventListener('click', openAbout); }
  if (aboutClose) {
    aboutClose.addEventListener('click', function () {
      closeAbout();
      if (btnAbout) { btnAbout.focus(); }
    });
  }
  if (aboutModal) {
    aboutModal.addEventListener('click', function (e) {
      if (e.target === aboutModal) {
        closeAbout();
        if (btnAbout) { btnAbout.focus(); }
      }
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && aboutModal && !aboutModal.hidden) {
      closeAbout();
      if (btnAbout) { btnAbout.focus(); }
      return;
    }
    if (e.key === 'Tab' && aboutModal && !aboutModal.hidden) {
      var f = aboutModal.querySelectorAll('button, a[href]');
      if (!f.length) { return; }
      var first = f[0];
      var last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* ============================================================
     全局事件委托
     ============================================================ */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) { return; }
    var el;

    el = t.closest('[data-scroll-album]');
    if (el) { e.preventDefault(); scrollToAlbum(el.getAttribute('data-scroll-album')); return; }

    el = t.closest('[data-jump]');
    if (el) { scrollToAlbum(el.getAttribute('data-jump')); return; }

    el = t.closest('[data-scroll-index]');
    if (el) { scrollToIndex(); return; }

    el = t.closest('[data-back-album]');
    if (el) {
      pendingAlbum = el.getAttribute('data-back-album');
      if (parseRoute().view === 'home') { render(); } else { location.hash = '#/'; }
      return;
    }

    el = t.closest('.seg [data-mode]');
    if (el) { setMode(el.getAttribute('data-mode')); return; }

    el = t.closest('[data-fa]');
    if (el) {
      var faTarget = document.getElementById(el.getAttribute('data-fa'));
      if (faTarget) {
        var reduceFa = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var faY = faTarget.getBoundingClientRect().top + window.scrollY - jumpOffset() - 4;
        window.scrollTo({ top: Math.max(0, faY), behavior: reduceFa ? 'auto' : 'smooth' });
      }
      return;
    }

    el = t.closest('.anchor-ref');
    if (el) { jumpToNote(el.getAttribute('data-note')); return; }

    el = t.closest('.anchor-card[data-line]');
    if (el) { jumpToLine(el.getAttribute('data-line')); return; }

    el = t.closest('#brandHome');
    if (el && parseRoute().view === 'home') {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setActiveChip('');
    }
  });

  app.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') { return; }
    var card = e.target && e.target.closest ? e.target.closest('.anchor-card[data-line]') : null;
    if (card) {
      e.preventDefault();
      jumpToLine(card.getAttribute('data-line'));
    }
  });

  /* 滚动时更新快捷跳转当前高亮 */
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) { return; }
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var bar = document.getElementById('jumpbar');
      if (!bar) { return; }
      var tb = document.getElementById('topbar');
      var line = (tb ? tb.offsetHeight : 64) + bar.offsetHeight + 90;
      var blocks = document.querySelectorAll('.album-block');
      var active = '';
      for (var i = 0; i < blocks.length; i++) {
        if (blocks[i].getBoundingClientRect().top <= line) {
          active = blocks[i].getAttribute('data-album');
        }
      }
      setActiveChip(active);
    });
  }, { passive: true });

  window.addEventListener('hashchange', render);
  render();
})();
