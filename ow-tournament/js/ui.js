/* ============================================================
 * 赛事模拟器 · ui.js —— 界面渲染与交互
 *   路由：#/ 赛事列表 · #/t/<tid> 赛事页 · #/t/<tid>/<sid> 阶段页
 * ============================================================ */
var UI = (function () {

  var app = null;
  var pendingImportText = null; // 导入前核对弹窗暂存的待确认文本
  var CT = null;   // 当前赛事
  var CS = null;   // 当前阶段
  var scoreDraft = null; // 比分录入弹窗：{mid, tab:'raw'|'maps', a, b, rawA, rawB, maps:[[str,str]...]}
  var swapAnchor = null; // 草稿队伍列表：一键互换种子位次的第一个选中队伍
  /* 全局界面偏好（独立 localStorage 键；每个页面右上角「⚙ 设置」统一入口） */
  var UIKEY = 'ow-tournament-ui-v1';
  var BKKEY = 'ow-tournament-export-v1'; // 最近整库导出/忽略提醒时间（独立键，不进赛事 db）
  function bkInfo() { try { return JSON.parse(localStorage.getItem(BKKEY)) || {}; } catch (e) { return {}; } }
  function bkSet(o) { try { localStorage.setItem(BKKEY, JSON.stringify(o)); } catch (e) { /* 忽略 */ } }
  function bkBanner() {
    var all = Store.list();
    if (!all.length) return '';
    var info = bkInfo(), now = Date.now(), wk = 7 * 86400000, day = 86400000;
    var last = Number(info.last) || 0, dismiss = Number(info.dismiss) || 0;
    if (last && now - last <= wk) return '';
    if (dismiss && now - dismiss <= day) return '';
    var txt = last ? '距上次整库备份已超过 7 天（' + UT.fmtTime(last) + '）' : '本机数据尚未做过整库备份';
    return '<div class="banner bkbanner" style="border-color:var(--accent)">' +
      '<span>' + UT.ic('save') + ' ' + txt + '。localStorage 清缓存会丢失全部赛事数据与界面设置。</span>' +
      '<span style="margin-left:auto"><button class="btn primary" data-act="export-all">立即导出整库</button> ' +
      '<button class="btn ghost" data-act="bk-dismiss">稍后再说</button></span></div>';
  }
  /* 主题色 / 背景色预设（对应 css/style.css 的 [data-theme] / [data-bg] 变量组） */
  var THEMES = [
    { k: 'orange', n: '守望橙（默认）' }, { k: 'blue', n: '冰晶蓝' },
    { k: 'purple', n: '星云紫' }, { k: 'green', n: '翡翠绿' },
    { k: 'red', n: '赤焰红' }, { k: 'pink', n: '樱花粉' },
    { k: 'cyan', n: '极光青' }, { k: 'lime', n: '青柠绿' },
    { k: 'gold', n: '鎏金黄' }, { k: 'silver', n: '冷银灰' }
  ];
  var BGS = [
    { k: 'navy', n: '深空蓝（默认）' }, { k: 'black', n: '午夜黑' },
    { k: 'purple', n: '暗夜紫' }, { k: 'green', n: '墨绿夜' },
    { k: 'teal', n: '深海青' }, { k: 'brown', n: '暖炭棕' },
    { k: 'crimson', n: '暗红夜' }, { k: 'slate', n: '石墨灰' }
  ];
  var uiPrefs = { theme: 'orange', bg: 'navy', themeCustom: '', bgCustom: '', glass: 68, cols: 3, standCols: 2, wide: 0, winColor: 1, loseColor: 1, loseAlpha: 38, scoreSize: 100, scoreLayout: 'horizontal', fastScore: 0, srcOrd: 'group', brLayout: 'classic', showNo: 1, hlTeams: [], hlOn: 1 };
  /* 实验室开放式自定义：显式 opt-in，克隆件按普通正式赛事对待，仅带标记与指定小字 */
  var LAB_NOTE = '暂为实验室功能，如有bug请向作者汇报';
  function labNoteHTML(cls) { return '<div class="lab-note' + (cls ? ' ' + cls : '') + '">' + UT.ic('alert') + ' ' + LAB_NOTE + '</div>'; }
  /* 淘汰/循环赛制内的实验室开关（低频二级结构行，默认关 = 稳定赛制零变化） */
  function labToggleRow(t, st) {
    var mode = st.type === 'rr' ? 'rrExtra' : 'entries';
    var on = st.lab === 1 && (st.config && st.config.labMode) === mode;
    var dis = (typeof Store !== 'undefined' && Store.isViewer()) ? ' disabled' : '';
    return '<div class="lab-toggle">' +
      '<label class="ck"><input type="checkbox" data-lab-on' + (on ? ' checked' : '') + dis + '> ' +
      (mode === 'entries' ? '开启实验室自定义入口' : '开启实验室指定加轮') + '</label>' +
      (on ? ' <button class="btn-mini" data-act="lab-config">' +
        (mode === 'entries' ? '配置入口槽位' : '配置相邻种子加轮') + '</button>' : '') +
      '<div class="lab-note sub-note">' + UT.ic('alert') + ' ' + LAB_NOTE + '</div>' +
      '</div>';
  }
  function loadUiPrefs() {
    var o = null;
    try {
      var raw = localStorage.getItem(UIKEY);
      if (raw) {
        o = JSON.parse(raw);
        if (o && typeof o !== 'object') o = null;
      }
    } catch (e) { o = null; /* 损坏数据忽略 */ }
    var migrated = false;
    if (o) {
      // 旧的合并开关 scoreColor（1=两个都开）→ 拆成胜方/败方两个独立开关
      if (o.winColor == null && o.scoreColor != null) {
        o.winColor = o.scoreColor ? 1 : 0;
        o.loseColor = o.scoreColor ? 1 : 0;
        migrated = true;
      }
      if ('scoreColor' in o) { delete o.scoreColor; migrated = true; }
      Object.assign(uiPrefs, o);
      if (o.showNo == null) uiPrefs.showNo = 1; // 旧设置/旧备份没有编号开关 → 默认启用
    }
    if (uiPrefs.cols !== 1 && uiPrefs.cols !== 2 && uiPrefs.cols !== 3) uiPrefs.cols = 3; // 1 组 = 占满一排（V1.1.42）
    if (uiPrefs.elimCols !== 1 && uiPrefs.elimCols !== 2) uiPrefs.elimCols = 2; // 淘汰赛每排：3太挤
    if (uiPrefs.standCols !== 1 && uiPrefs.standCols !== 2) uiPrefs.standCols = 2;
    // 高亮队伍（V1.1.42）：最多 4 支规范队名 + 一键开关（预览轨迹标色，本地界面偏好）
    if (!Array.isArray(uiPrefs.hlTeams)) uiPrefs.hlTeams = [];
    uiPrefs.hlTeams = uiPrefs.hlTeams.filter(function (n) { return typeof n === 'string' && n; }).slice(0, 4);
    uiPrefs.hlOn = uiPrefs.hlOn === 0 ? 0 : 1;
    if (typeof uiPrefs.wide !== 'number' || uiPrefs.wide < 0 || uiPrefs.wide > 100) uiPrefs.wide = 0;
    // 盘分线着色两个独立开关（1=开）+ 败方暗白亮度（10–100，默认 38 = 旧值 .38）
    uiPrefs.winColor = uiPrefs.winColor === 0 || uiPrefs.winColor === false ? 0 : 1;
    uiPrefs.loseColor = uiPrefs.loseColor === 0 || uiPrefs.loseColor === false ? 0 : 1;
    uiPrefs.loseAlpha = Number(uiPrefs.loseAlpha);
    if (isNaN(uiPrefs.loseAlpha) || uiPrefs.loseAlpha < 10 || uiPrefs.loseAlpha > 100) uiPrefs.loseAlpha = 38;
    uiPrefs.scoreSize = Number(uiPrefs.scoreSize);
    if (isNaN(uiPrefs.scoreSize) || uiPrefs.scoreSize < 100 || uiPrefs.scoreSize > 220) uiPrefs.scoreSize = 100; // 比分弹窗大小 %（V1.0.0.52）
    uiPrefs.scoreLayout = uiPrefs.scoreLayout === 'vertical' ? 'vertical' : 'horizontal'; // 报告分数排版：横向（队伍成行，默认）/ 竖向（每组一排行）
    uiPrefs.fastScore = uiPrefs.fastScore === 1 || uiPrefs.fastScore === true ? 1 : 0; // 快速录分开关（V1.0.3.72）
    // 「应用来源」写入次序开关（V1.0.23.212 需求A）：group=小组顺序（默认/现状）· rank=排行榜顺序
    uiPrefs.srcOrd = uiPrefs.srcOrd === 'rank' ? 'rank' : 'group';
    // 柔光玻璃透度（50=最透、100=实心；默认 68，保证文字可读）
    uiPrefs.glass = Number(uiPrefs.glass);
    if (isNaN(uiPrefs.glass) || uiPrefs.glass < 50 || uiPrefs.glass > 100) uiPrefs.glass = 68;
    uiPrefs.brLayout = ['classic', 'ladder', 'compact'].indexOf(uiPrefs.brLayout) >= 0 ? uiPrefs.brLayout : 'classic';
    // 赛季积分榜（V1.0.20.x 后续批次）：1~16名自定义积分 + 展示列开关（同一全局偏好键落库）
    if (!Array.isArray(uiPrefs.sbPts) || uiPrefs.sbPts.length !== 16 ||
      uiPrefs.sbPts.some(function (x) { return typeof x !== 'number' || !isFinite(x); })) delete uiPrefs.sbPts; // 缺省/坏数据 → 默认映射
    if (!uiPrefs.sbCols || typeof uiPrefs.sbCols !== 'object') uiPrefs.sbCols = {};
    Object.keys(SB_COL_DEF).forEach(function (k) {
      if (!(k in uiPrefs.sbCols)) uiPrefs.sbCols[k] = SB_COL_DEF[k]; // 未配置键取默认（best/tours/top3/top10 开，top5/prize 关）
      else uiPrefs.sbCols[k] = uiPrefs.sbCols[k] === 0 || uiPrefs.sbCols[k] === false ? 0 : 1;
    });
    // 主题色 / 背景色：白名单校验，旧偏好无新键 → 默认守望橙 + 深空蓝
    if (!THEMES.some(function (x) { return x.k === uiPrefs.theme; })) uiPrefs.theme = 'orange';
    if (!BGS.some(function (x) { return x.k === uiPrefs.bg; })) uiPrefs.bg = 'navy';
    uiPrefs.themeCustom = /^#[0-9a-fA-F]{6}$/.test(uiPrefs.themeCustom || '') ? uiPrefs.themeCustom : '';
    uiPrefs.bgCustom = /^#[0-9a-fA-F]{6}$/.test(uiPrefs.bgCustom || '') ? uiPrefs.bgCustom : '';
    applyWidePref();
    applyLosePref();
    applyGlassPref();
    applyBrLayoutPref();
    applyThemePref();
    if (migrated) saveUiPrefs(); // 旧合并键一次性回写，之后不再带 scoreColor
  }
  function saveUiPrefs() {
    try { localStorage.setItem(UIKEY, JSON.stringify(uiPrefs)); } catch (e) { /* 忽略 */ }
    applyWidePref();
    applyLosePref();
    applyGlassPref();
    applyBrLayoutPref();
    applyThemePref();
  }
  /* 对阵图布局样式：经典树状 / 横向阶梯 / 紧凑卡片流（默认 classic 零变化） */
  var BR_LAYOUTS = {
    classic: { w: 196, h: 56, pitch: 84, gap: 66 },
    ladder:  { w: 210, h: 50, pitch: 62, gap: 34 },
    compact: { w: 168, h: 44, pitch: 50, gap: 24 }
  };
  function applyBrLayoutPref() {
    var b = BR_LAYOUTS[uiPrefs.brLayout] || BR_LAYOUTS.classic;
    try {
      var r = document.documentElement.style;
      r.setProperty('--br-w', b.w + 'px');
      r.setProperty('--br-h', b.h + 'px');
      if (app) Array.prototype.forEach.call(app.querySelectorAll('.brwrap'), function (w) {
        w.classList.toggle('br-ladder', uiPrefs.brLayout === 'ladder');
        w.classList.toggle('br-compact', uiPrefs.brLayout === 'compact');
      });
    } catch (e) { /* 忽略 */ }
  }
  /* 柔光玻璃透度 → CSS 变量（顶栏/设置弹窗同源；越透模糊越强，保证文字清晰） */
  function applyGlassPref() {
    var p = uiPrefs.glass;
    try {
      document.documentElement.style.setProperty('--glass-pct', p + '%');
      document.documentElement.style.setProperty('--glass-pct-b', Math.max(40, p - 10) + '%');
      document.documentElement.style.setProperty('--glass-blur', Math.round(8 + (100 - p) * 0.28) + 'px');
      document.documentElement.style.setProperty('--glass-panel-pct', Math.min(100, p + 12) + '%');
      document.documentElement.style.setProperty('--glass-panel-blur', Math.round(5 + (100 - p) * 0.18) + 'px');
    } catch (e) { /* 忽略 */ }
  }
  /* ---------- 自定义取色器：颜色派生与变量应用 ---------- */
  var _themeVars = {};
  function hexRGB(hex) {
    var m = /^#([0-9a-f]{6})$/i.exec(hex || '');
    return m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)] : null;
  }
  function rgbHex(r, g, b) {
    var c = function (x) { return ('0' + Math.round(Math.max(0, Math.min(255, x))).toString(16)).slice(-2); };
    return '#' + c(r) + c(g) + c(b);
  }
  function mixHex(a, b, t) {
    var x = hexRGB(a), y = hexRGB(b);
    if (!x || !y) return a;
    return rgbHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0, l = (mx + mn) / 2, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0));
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return { h: h, s: s, l: l };
  }
  function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
    var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    var p = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return rgbHex((p[0] + m) * 255, (p[1] + m) * 255, (p[2] + m) * 255);
  }
  function customThemeVars(hex) {
    var c = hexRGB(hex);
    if (!c) return {};
    var hsl = rgbToHsl(c[0], c[1], c[2]);
    var lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
    return {
      '--accent': hex,
      '--accent2': hslToHex(hsl.h + 35, Math.min(0.95, hsl.s + 0.1), Math.min(0.78, hsl.l + 0.2)),
      '--primary-a': mixHex(hex, '#ffffff', 0.22),
      '--primary-b': mixHex(hex, '#000000', 0.14),
      '--primary-ink': lum > 0.58 ? '#0f172a' : '#ffffff',
      '--win': mixHex(hex, '#ffffff', 0.55),
      '--accent-glow': 'rgba(' + c[0] + ', ' + c[1] + ', ' + c[2] + ', .6)',
      '--accent-shadow': 'rgba(' + c[0] + ', ' + c[1] + ', ' + c[2] + ', .25)'
    };
  }
  function customBgVars(hex) {
    var c = hexRGB(hex);
    if (!c) return {};
    var hsl = rgbToHsl(c[0], c[1], c[2]);
    var h = hsl.h, s = Math.max(0.05, Math.min(0.55, hsl.s)), base = Math.max(0.035, Math.min(0.14, hsl.l));
    var col = function (dl, sm) { return hslToHex(h, s * (sm || 1), base + dl); };
    return {
      '--bg': col(0), '--bg-glow': col(0.09, 0.95), '--bg2': col(0.035),
      '--topbar-a': col(0.04), '--topbar-b': col(0.025),
      '--panel': col(0.055), '--panel2': col(0.085),
      '--surface': col(0.015), '--surface2': col(0.115), '--surface3': col(0.15),
      '--surface4': col(0.135), '--surface5': col(0.12), '--surface6': col(0.075),
      '--mtch-a': col(0.05), '--mtch-b': col(0.035), '--mapbg': col(0.045),
      '--hover': col(0.11), '--editing': col(0.10), '--statusbg': col(0.09),
      '--rowline': col(0.09), '--line': col(0.10), '--line2': col(0.14),
      '--conn': col(0.24, 0.75), '--conn-hi': col(0.21, 0.8), '--export-bg': col(0)
    };
  }
  function activeColor(key, customKey, def, list) {
    var custom = (CT && CT[customKey]) || uiPrefs[customKey];
    if (/^#[0-9a-fA-F]{6}$/.test(custom || '')) return { key: (CT && CT[key]) || uiPrefs[key], custom: custom };
    var k = (CT && CT[key]) || uiPrefs[key];
    return { key: list.some(function (x) { return x.k === k; }) ? k : def, custom: '' };
  }
  /* 主题色 / 背景色 → 根元素 data-theme / data-bg + 自定义变量（PNG 导出同源复制） */
  function applyThemePref() {
    try {
      var th = activeColor('theme', 'themeCustom', 'orange', THEMES);
      var bg = activeColor('bg', 'bgCustom', 'navy', BGS);
      document.documentElement.setAttribute('data-theme', th.key);
      document.documentElement.setAttribute('data-bg', bg.key);
      Object.keys(_themeVars).forEach(function (k) { document.documentElement.style.removeProperty(k); });
      _themeVars = Object.assign({}, customThemeVars(th.custom), customBgVars(bg.custom));
      Object.keys(_themeVars).forEach(function (k) { document.documentElement.style.setProperty(k, _themeVars[k]); });
    } catch (e) { /* 忽略 */ }
  }
  function themeInlineStyle() {
    return Object.keys(_themeVars).map(function (k) { return k + ':' + _themeVars[k] + ';'; }).join('');
  }
  /* 页面宽度 → CSS 变量，所有 .wrap 页面统一生效（带过渡） */
  function applyWidePref() {
    var v = uiPrefs.wide;
    var val = v ? 'calc(1280px + (100vw - 1280px) * ' + (v / 100).toFixed(3) + ')' : '1280px';
    try { document.documentElement.style.setProperty('--wrap-max', val); } catch (e) { /* 忽略 */ }
  }
  /* 败方暗白亮度 → CSS 变量 --lose-a（所有败方比分共用，10–100 → .10–1.00） */
  function applyLosePref() {
    var a = (uiPrefs.loseAlpha / 100).toFixed(2);
    try { document.documentElement.style.setProperty('--lose-a', a); } catch (e) { /* 忽略 */ }
  }
  /* 设置弹窗（右上角常驻入口；后续新设置都加在这里） */
  function selOpts(list, cur) {
    return list.map(function (x) {
      return '<option value="' + x.k + '"' + (cur === x.k ? ' selected' : '') + '>' + x.n + '</option>';
    }).join('');
  }
  /* 配色分享码：把主题/背景/自定义色/玻璃透度编码成短码，粘贴即套用（不泄露赛事数据） */
  function colorCode() {
    var s = [uiPrefs.theme, uiPrefs.bg, uiPrefs.themeCustom || '-', uiPrefs.bgCustom || '-', uiPrefs.glass].join('|');
    try { return 'SM1.' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
    catch (e) { return ''; }
  }
  function applyColorCode(code) {
    var c = String(code || '').trim();
    if (!/^SM1\.[A-Za-z0-9_-]+$/.test(c)) return false;
    var s;
    try { s = atob(c.slice(4).replace(/-/g, '+').replace(/_/g, '/')); } catch (e) { return false; }
    var p = s.split('|');
    if (p.length < 5) return false;
    if (!THEMES.some(function (x) { return x.k === p[0]; }) || !BGS.some(function (x) { return x.k === p[1]; })) return false;
    var g = Number(p[4]);
    if (isNaN(g) || g < 50 || g > 100) return false;
    var tc = p[2] === '-' ? '' : (/^#[0-9a-fA-F]{6}$/.test(p[2]) ? p[2] : null);
    var bc = p[3] === '-' ? '' : (/^#[0-9a-fA-F]{6}$/.test(p[3]) ? p[3] : null);
    if (tc === null || bc === null) return false;
    uiPrefs.theme = p[0]; uiPrefs.bg = p[1];
    uiPrefs.themeCustom = tc; uiPrefs.bgCustom = bc; uiPrefs.glass = g;
    saveUiPrefs(); return true;
  }
  function settingsBody() {
    return row('主题色', '<select class="sel" data-uifld="theme">' + selOpts(THEMES, uiPrefs.theme) + '</select>' +
      '<span class="hint-inline">10 种强调/按钮/胜方高光配色；语义红绿蓝（晋级/淘汰/轮空）保持不变</span>') +
      row('背景色', '<select class="sel" data-uifld="bg">' + selOpts(BGS, uiPrefs.bg) + '</select>' +
      '<span class="hint-inline">8 种深色背景与面板色调；与主题色自由组合，保存在本机</span>') +
      row('自定义主题色', '<input type="color" data-uifld="themeCustom" style="width:54px;height:32px;padding:2px;vertical-align:middle" value="' +
      (uiPrefs.themeCustom || '#f99e1a') + '"> <button class="btn-mini" data-act="color-clear" data-k="themeCustom">恢复预设</button>' +
      '<span class="hint-inline">选色即覆盖上方预设，自动派生按钮/高光配色；单赛事可在赛事页「' + UT.ic('palette') + ' 配色」单独覆盖</span>') +
      row('自定义背景色', '<input type="color" data-uifld="bgCustom" style="width:54px;height:32px;padding:2px;vertical-align:middle" value="' +
      (uiPrefs.bgCustom || '#0d1220') + '"> <button class="btn-mini" data-act="color-clear" data-k="bgCustom">恢复预设</button>' +
      '<span class="hint-inline">选色即按该色相派生深色背景与面板色调（自动压暗保证文字可读）</span>') +
      row('柔光玻璃透度', '<input type="range" min="50" max="100" step="2" value="' + uiPrefs.glass + '" data-uifld="glass" ' +
      'style="width:220px;vertical-align:middle"> <b class="uival">' + uiPrefs.glass + '</b>' +
      '<span class="hint-inline">50 = 最通透（模糊更强）→ 100 = 实心不透明；默认 68，控制顶栏与设置弹窗</span>') +
      row('小组每排（循环/瑞士）', '<select class="sel" data-uifld="cols">' +
      '<option value="3"' + (uiPrefs.cols === 3 ? ' selected' : '') + '>3 组（紧凑）</option>' +
      '<option value="2"' + (uiPrefs.cols === 2 ? ' selected' : '') + '>2 组（更开放）</option>' +
      '<option value="1"' + (uiPrefs.cols === 1 ? ' selected' : '') + '>1 组（占满一排）</option></select>' +
      '<span class="hint-inline">循环赛/瑞士轮赛程里每行排几个小组块</span>') +
      row('小组每排（淘汰赛）', '<select class="sel" data-uifld="elimCols">' +
      '<option value="2"' + (uiPrefs.elimCols === 2 ? ' selected' : '') + '>2 组（并排）</option>' +
      '<option value="1"' + (uiPrefs.elimCols === 1 ? ' selected' : '') + '>1 组（整行，不挤）</option></select>' +
      '<span class="hint-inline">单/双/三败的分组对阵图每行排几个（只给 1/2，3 会挤）</span>') +
      row('排行榜每排', '<select class="sel" data-uifld="standCols">' +
      '<option value="2"' + (uiPrefs.standCols === 2 ? ' selected' : '') + '>2 个（并排）</option>' +
      '<option value="1"' + (uiPrefs.standCols === 1 ? ' selected' : '') + '>1 个（整行，列更舒展）</option></select>' +
      '<span class="hint-inline">分组排行榜每行排几张表</span>') +
      row('页面宽度', '<input type="range" min="0" max="100" step="5" value="' + uiPrefs.wide + '" data-uifld="wide" ' +
      'style="width:220px;vertical-align:middle"> <b class="uival">' + uiPrefs.wide + '</b>' +
      '<span class="hint-inline">0 = 接近中心（1280px）→ 100 = 铺满全屏（带过渡动画）</span>') +
      row('盘分·胜方标绿', '<label class="ck"><input type="checkbox" data-uifld="winColor"' +
      (uiPrefs.winColor ? ' checked' : '') + '> 胜方比分标绿色</label>' +
      '<span class="hint-inline">循环/瑞士盘分线、下方大分与盘分合计的胜方</span>') +
      row('盘分·败方压暗', '<label class="ck"><input type="checkbox" data-uifld="loseColor"' +
      (uiPrefs.loseColor ? ' checked' : '') + '> 败方比分压暗白</label>' +
      '<span class="hint-inline">亮度由下行滑杆控制；关闭则败方恢复本色</span>') +
      row('败方白色亮度', '<input type="range" min="10" max="100" step="1" value="' + uiPrefs.loseAlpha + '" data-uifld="loseAlpha" ' +
      'style="width:220px;vertical-align:middle"> <b class="uival">' + uiPrefs.loseAlpha + '</b>' +
      '<span class="hint-inline">所有败方比分的暗白亮度：10 = 几乎透明 → 100 = 纯白本色（默认 38）</span>') +
      row('比分弹窗大小', '<input type="range" min="100" max="220" step="10" value="' + (uiPrefs.scoreSize || 100) + '" data-uifld="scoreSize" ' +
      'style="width:220px;vertical-align:middle"> <b class="uival">' + (uiPrefs.scoreSize || 100) + '</b>' +
      '<span class="hint-inline">录入比分弹窗宽度百分比：100 = 默认 460px → 220 = 大屏宽幅（每盘明细更多组一屏看全）</span>') +
      row('报告分数样式', '<select class="sel" data-uifld="scoreLayout">' +
      '<option value="horizontal"' + (uiPrefs.scoreLayout !== 'vertical' ? ' selected' : '') + '>横向（队伍成行，传统表格）</option>' +
      '<option value="vertical"' + (uiPrefs.scoreLayout === 'vertical' ? ' selected' : '') + '>竖向（每组一排行，从上到下）</option></select>' +
      '<span class="hint-inline">只影响录分弹窗的显示与快速录分顺序（Tab / 方向键），不改队伍方位、数据绑定与提交</span>') +
      row('快速录分', '<label class="ck"><input type="checkbox" data-uifld="fastScore"' +
      (uiPrefs.fastScore ? ' checked' : '') + '> 录完一场自动打开下一场</label>' +
      '<span class="hint-inline">按赛程顺序弹出同阶段下一场可录比赛；关闭则每次手动点「录入」</span>') +
      row('对阵图布局', '<select class="sel" data-uifld="brLayout">' +
      '<option value="classic"' + (uiPrefs.brLayout === 'classic' ? ' selected' : '') + '>经典树状（默认）</option>' +
      '<option value="ladder"' + (uiPrefs.brLayout === 'ladder' ? ' selected' : '') + '>横向阶梯</option>' +
      '<option value="compact"' + (uiPrefs.brLayout === 'compact' ? ' selected' : '') + '>紧凑卡片流</option></select>' +
      '<span class="hint-inline">仅改变对阵图排布密度与连线，不改赛程与比分</span>') +
      row('比赛编号', '<label class="ck"><input type="checkbox" data-uifld="showNo"' +
      (uiPrefs.showNo ? ' checked' : '') + '> 启用比赛编号</label>' +
      '<span class="hint-inline">在循环/瑞士赛程与淘汰赛对阵图各场旁显示小号「#编号」：每组独立从 1 起编，淘汰赛先胜者组再败者组、总决赛最后，重置加赛紧跟主赛；可在阶段页「赛程设置」里对单个阶段覆盖</span>') +
      row('配色分享码', '<input class="inp" id="colorCodeIn" placeholder="粘贴 SM1.… 短码" style="width:240px">' +
      ' <button class="btn-mini" data-act="color-code-apply">套用</button>' +
      ' <button class="btn-mini" data-act="color-code-copy">复制当前配色码</button>' +
      '<span class="hint-inline">只含主题色/背景色/自定义色/玻璃透度，不含任何赛事数据</span>') +
      row('档案工具', '<button class="btn ghost" data-act="compare-open">' + UT.ic('scale') + ' 双档案对比（任选两份 JSON 看差异）</button> ' +
      '<button class="btn ghost" data-act="snaps-open">' + UT.ic('clock') + ' 本地快照</button> ' +
      '<button class="btn ghost" data-act="keys-open">' + UT.ic('keyboard') + ' 快捷键</button>' +
      (CT && !Store.isViewer() ? ' <button class="btn ghost" data-act="pack-apply-open">' + UT.ic('download') + ' 套用赛制包</button>' : '') +
      '<span class="hint-inline">只读对比与留档回退；导入/重置前会自动留一份本机快照</span>') +
      '<p class="hint">全局设置对所有页面生效并保存在本机，随「导出全部 / 导入」整库备份一同迁移；以后新增的设置都会加在这里。</p>';
  }
  /* 单赛事配色覆盖（数据随赛事 JSON 导出/导入，打开其它赛事自动回到全局或该赛事配色） */
  function tourThemeBody(t) {
    return row('主题色', '<select class="sel" data-tfld="theme">' +
      '<option value=""' + (!t.theme ? ' selected' : '') + '>跟随全局</option>' +
      selOpts(THEMES, t.theme || '') + '</select>') +
      row('背景色', '<select class="sel" data-tfld="bg">' +
      '<option value=""' + (!t.bg ? ' selected' : '') + '>跟随全局</option>' +
      selOpts(BGS, t.bg || '') + '</select>') +
      row('自定义主题色', '<input type="color" data-tfld="themeCustom" style="width:54px;height:32px;padding:2px;vertical-align:middle" value="' +
      (t.themeCustom || '#f99e1a') + '"> <button class="btn-mini" data-act="color-clear" data-scope="tour" data-k="themeCustom">恢复预设</button>' +
      '<span class="hint-inline">选色即覆盖本赛事主题色与上方预设</span>') +
      row('自定义背景色', '<input type="color" data-tfld="bgCustom" style="width:54px;height:32px;padding:2px;vertical-align:middle" value="' +
      (t.bgCustom || '#0d1220') + '"> <button class="btn-mini" data-act="color-clear" data-scope="tour" data-k="bgCustom">恢复预设</button>' +
      '<span class="hint-inline">按该色相派生深色背景与面板色调</span>') +
      '<p class="hint">留空 = 跟随全局设置；本赛事配色保存在赛事数据里，导出/导入 JSON 自带。</p>';
  }  var lastRouteKey = null;
  var teamMode = 'single'; // 队伍添加模式：single 单个 | bulk 批量粘贴
  var showRankCfg = false; // 进行中阶段：展开排名规则编辑
  var _blocks = [];        // 当前渲染出的「手动排定」并列块
  var showStats = false;   // 阶段页 📊 数据统计面板（V1.0.1.64）
  var showTrend = false;   // 阶段页 📈 名次趋势折线（V1.0.3.72）
  var showSim = false;     // 阶段页 🎲 What-if 模拟结果面板（克隆推演，不写库）
  var simData = null;      // Stage.simulateStage 结果 {st,rule,qual,champ,played}
  var showProb = false;    // 阶段页 📊 蒙特卡洛概率榜折叠面板
  var probData = null;     // Stage.monteCarlo 结果 / {running:true} / {error}
  var probN = 1000;        // 概率榜模拟次数（100~10000）
  var showOverview = false; // 首页 📋 赛事总览折叠抽屉（待录分汇总 + 赛季积分榜，默认折叠）
  var showArchived = false; // 首页 📦 已归档赛事视图（与 showOverview 并列，进列表路由时复位）
  var showBoardCfg = false; // 赛季积分榜右上角 ⚙ 设置面板（1~16名积分 + 展示列；换路由复位、保存后保持展开）
  var snapStack = [];      // 录分撤销栈（V1.0.28.264）：最近 10 笔阶段快照 {tid,sid,matches,status}，内存态不入 Store
  var SNAP_MAX = 10;       // 撤销栈上限：够连撤 3 笔以上且防膨胀
  var standCards = [];     // 各排行榜上下文 → 同分裁决卡（V1.0.1.64）
  var showStageCfg = false; // 阶段页：展开「局内赛程设置」面板
  var viewRound = null;     // 轮次快捷切换：null=全部，数字=仅看该轮（含截至该轮排名）
  var viewRoundP2 = null;   // 交叉淘汰·第二阶段回看：独立状态键（与阶段一 viewRound 分桶隔离，互不串台）

  /* 让分主体文案（让分框「（让1）/+1」title、盘分明细「让 1 起步」共用）：
   * 四败（quad）挑战链按场次主体写 —— F1 二败组决赛胜者（擂主）/ F2 一败组决赛胜者（擂主）/
   * F3 胜者组冠军；其余赛制恒为「胜者组冠军」= 逐字节原文案不变。 */
  function handiWho(st, m) {
    if (st && st.type === 'quad' && m && m.stage === 'gf') {
      if (m.round === 0) return '二败组决赛胜者（擂主）';
      if (m.round === 1) return '一败组决赛胜者（擂主）';
    }
    return '胜者组冠军';
  }

  /* 比赛来源的友好标签（待定席位显示“等谁”）。
   * 轮号 = 源场次在其阶段的「可见轮次位置」（与对阵图列头 colLabel→roundsOf 同口径：
   * 隐藏的轮空/直通场、失效场不占轮号）。根因修复（用户报 2026-12-11）：默认签位（如 6 队）
   * 一败组/败者组首轮全是走通场被整轮隐藏，按原始 round+1 会比列头多报 1 轮 ——
   * 二败组第 1 轮来源标成「一败组第 2 轮」而 fm 实接可见第 1 轮的错位即此。 */
  function shortLabel(st, m) {
    var NAMES = { wb: '胜者组', lb: '败者组', lb1: '一败组', lb2: '二败组', lb3: '三败组', rr: '循环赛', swiss: '瑞士轮' };
    if (!m) return '未知';
    if (m.stage === 'rr') {
      var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      return (m.group != null ? letters[m.group] + '组第' : '第') + (m.round + 1) + '轮';
    }
    if (m.stage === 'swiss') return '第 ' + (m.round + 1) + ' 轮';
    if (m.stage === 'tiebreak') return '同分加赛';
    if (m.stage === 'lf') return '败者组决赛';
    /* 四败（quad）终局挑战链三场专属名（F1=挑战者决赛 / F2=败决 / F3=总决赛，用户定稿 2026-12-15）；
     * triple/double 的 gf 不带 round 语义（单场或重赛），保持「总决赛」零变化 */
    if (m.stage === 'gf') return (st && st.type === 'quad')
      ? (m.round === 0 ? '挑战者决赛' : (m.round === 1 ? '败者组决赛' : '总决赛'))
      : '总决赛';
    if (m.stage === 'gf2') return '总决赛·重赛';
    if (m.stage === '3rd') return '季军赛';
    if (m.stage === 'pex') return '名次子签位';
    var pr = /^p(\d+)$/.exec(m.stage);
    if (pr) return '第' + pr[1] + '名战';
    var base = NAMES[m.stage] || m.stage;
    // 可见轮次（roundsOf 同口径：skipped 失效场与轮空/直通隐藏场不计；按 stage+分组过滤）
    var vis = [], visM = [];
    st.matches.forEach(function (x) {
      if (x.stage !== m.stage) return;
      if ((x.group == null) !== (m.group == null)) return;
      if (m.group != null && x.group !== m.group) return;
      if (x.status === 'skipped' && !x.ee) return;
      if (isPassMatch(st, x)) return;
      visM.push(x);
      if (vis.indexOf(x.round) < 0) vis.push(x.round);
    });
    vis.sort(function (a, b) { return a - b; });
    var pos = vis.indexOf(m.round);
    if (pos < 0) pos = m.round; // 源场次本身不可见（极端兜底）→ 原始轮号
    var lastR = vis.length ? vis[vis.length - 1] : -1;
    var lastCnt = 0;
    visM.forEach(function (x) { if (x.round === lastR) lastCnt++; });
    if (pos === vis.length - 1 && lastCnt === 1) return base + '决赛';
    /* 组内非第一轮按距结尾的位置命名：倒数第二轮=半决赛、倒数第三轮=1/4决赛；
     * 第一轮与更早轮次保持「第 N 轮」（不使用 1/8 决赛）。 */
    if (pos > 0 && pos === vis.length - 2) return base + '半决赛';
    if (pos > 0 && pos === vis.length - 3) return base + '1/4决赛';
    return base + '第 ' + (pos + 1) + ' 轮';
  }

  /* 赛制标注：历史数据是数字（3 → BO3），新数据存完整字符串（BO3/FT2/…） */
  function fmtLabel(st) {
    var v = st.bo;
    if (typeof v === 'number') return 'BO' + v;
    return String(v == null ? 'BO3' : v);
  }
  var modalCb = null;
  var lastBracketDraw = null;
  var resizeTimer = null;
  /* 预览与分组视图状态 */
  var showPreview = false;    // 草稿阶段的赛程预览开关（不代表正式开赛）
  var previewPV = null;       // 预览用的克隆阶段（drawBrackets 用它取轮次/连线）
  var previewOrg = null;      // 预览席位组织标签：tid → 「上阶段 A组第1」
  var viewGroup = null;       // 循环/瑞士的单组视图（null = 全部组）
  var showBlocks = {};        // 赛事页大阶段分组行展开状态（blkid → false=收起；换路由复位）
  var doneRows = {};          // 阶段最终结果队名顺序（sid → tid[]，供「复制队名」弹窗取用）
  var castSid = null, castMid = null; // 解说/导播大屏：当前阶段与焦点比赛
  var boardTab = 'season';            // #/board 二级页：season=赛季积分榜 / data=跨赛事数据中心 / league=跨赛事升降级联赛
  var leagueSel = null, leagueSid = null; // 联赛二级页：当前查看的联赛 id 与赛季 id（null=当前赛季）

  /* ================= 基础 ================= */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return UT.esc(s); }

  function toast(msg, ok) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast show ' + (ok === false ? 'err' : 'ok');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.className = 'toast'; }, 2600);
  }

  function openModal(title, bodyHTML, onOk, okText, cls) {
    modalCb = onOk || null;
    var mbox0 = document.querySelector('#modalMask .modal');
    if (mbox0) {
      mbox0.style.width = ''; // 宽度按默认；比分弹窗打开时再按偏好放大（V1.0.0.52）
      mbox0.className = 'modal' + (cls ? ' ' + cls : ''); // 弹窗形态每次重置（V1.0.6.94：modal-wide 等）
    }
    $('modalTitle').innerHTML = title;
    $('modalBody').innerHTML = bodyHTML;
    $('modalOk').textContent = okText || '确定';
    $('modalMask').hidden = false;
    syncModalHead();
    var first = $('modalBody').querySelector('input,select');
    if (first) { first.focus(); if (first.select) first.select(); }
  }
  /* 浮层标题栏高度写入 CSS 变量：内容顶部留出等量安全区，标题换行/移动端也能自适应 */
  function syncModalHead() {
    var md = document.querySelector('#modalMask .modal'), mt = $('modalTitle');
    if (!md || !mt) return;
    var h = mt.offsetHeight || 0;
    if (h > 0) md.style.setProperty('--mt-h', h + 'px');
  }
  var collabLockMid = '';
  function closeModal() {
    if (collabLockMid) {
      var lm = collabLockMid; collabLockMid = '';
      if (typeof LiveShare !== 'undefined' && LiveShare.collabInfo().on) LiveShare.sendCmd('unlock', { mid: lm });
    }
    $('modalMask').hidden = true;
    modalCb = null;
    scoreDraft = null;
    labDraft = null;
    if (labCancelCb) { var fLab = labCancelCb; labCancelCb = null; fLab(); }
  }
  function confirmModal(title, msg, onOk) {
    openModal(title, '<p class="confirm-msg">' + esc(msg) + '</p>', onOk, '继续');
  }

  /* 创建阶段弹窗：阶段类型/来源联动显隐（附加赛 → 自动选「名次范围」） */
  function syncStageModal(root) {
    if (!root) return;
    var kindEl = root.querySelector('#nsKind') || root.querySelector('#ns2Kind');
    var srcSel = root.querySelector('#nsSrc') || root.querySelector('#ns2Src');
    if (!srcSel) return;
    if (kindEl && kindEl.value === 'playin') {
      for (var i = 0; i < srcSel.options.length; i++) {
        if (srcSel.options[i].value === 'rankRange') { srcSel.value = 'rankRange'; break; }
      }
    }
    var mode = srcSel.value;
    Array.prototype.forEach.call(root.querySelectorAll('.src-wrap'), function (w) {
      w.style.display = (w.getAttribute('data-for') === mode) ? '' : 'none';
    });
    var numWrap = root.querySelector('#nsNumWrap') || root.querySelector('#ns2NumWrap');
    if (numWrap) numWrap.style.display = (mode === 'rankRange' || mode === 'topKPlusPlayin' || mode === 'quota') ? 'none' : '';
    /* 添加阶段（#nsNumWrap，无独立 K 输入框）：「每组前 K 名」模式下这个框就是每组名额 →
       前缀改「每组前 」，否则与模式文案「前 N 名」语义打架（用户填 3 被当成总排名前 3）。
       stage-next（#ns2NumWrap）另有独立 #ns2K，前缀保持「前 」不动。 */
    if (numWrap && numWrap.id === 'nsNumWrap' && numWrap.firstChild && numWrap.firstChild.nodeType === 3) {
      var preX = mode === 'perGroup' ? '每组前 ' : '前 ';
      if (numWrap.firstChild.nodeValue !== preX) numWrap.firstChild.nodeValue = preX;
    }
  }

  /* 插入附加赛弹窗：起始名次/出线名额变化时同步「下一阶段来源」预览 */
  function syncInsertPi(root) {
    if (!root) return;
    var note = root.querySelector('#ipNextNote');
    if (!note) return;
    if (note.getAttribute('data-rewritable') !== '1') { note.textContent = '来源不改动'; return; }
    var f = parseInt((root.querySelector('#ipFrom') || {}).value, 10) || 3;
    var p = parseInt((root.querySelector('#ipPi') || {}).value, 10) || 1;
    note.textContent = '「' + note.getAttribute('data-tgt') + '」→ 上上阶段前 ' +
      Math.max(1, f - 1) + ' 名 + 附加赛前 ' + p + ' 名';
  }

  /* ================= 大阶段 / LCQ 创建与配额来源条目（V1.0.9.127） ================= */
  function typeOptsHTML(sel, allow) {
    return Object.keys(Stage.TYPES).filter(function (k) {
      return !allow || allow.indexOf(k) >= 0;
    }).map(function (k) {
      return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' +
        Stage.TYPES[k].icon + ' ' + Stage.TYPES[k].name + '</option>';
    }).join('');
  }

  /* 阶段在下拉里的显示名：大阶段子阶段 / LCQ 子阶段带归属标注 */
  function stageOptLabel(t, s) {
    var b = Stage.blockOf(t, s);
    if (!b) return s.name;
    return (b.kind === 'lcq' ? '来自LCQ · ' : '大阶段「' + b.name + '」· ') + s.name;
  }

  /* 子阶段模板行（大阶段 / LCQ 非标准形式共用）；allow 限定可选赛制（如附加赛大阶段子1=rr/swiss） */
  function subRowHTML(name, type, allow) {
    return '<div class="subrow" style="display:flex;gap:6px;align-items:center;margin:4px 0">' +
      '<input class="inp wide" data-subname value="' + esc(name || '') + '" placeholder="子阶段名称" maxlength="30"> ' +
      '<select class="sel" data-subtype>' + typeOptsHTML(type || 'rr', allow) + '</select> ' +
      '<button class="btn-mini danger" data-act="blk-sub-del">✕</button></div>';
  }

  /* 附加赛子阶段模板行（串联块 §9）：名称/赛制 + 取前一子阶段的落败名次段（可改） */
  function playinSubRowHTML(from, to) {
    return '<div class="subrow" data-subkind="playin" style="display:flex;gap:6px;align-items:center;margin:4px 0;flex-wrap:wrap">' +
      '<input class="inp wide" data-subname value="" placeholder="附加赛名称" maxlength="30"> ' +
      '<select class="sel" data-subtype>' + typeOptsHTML('single') + '</select> ' +
      '<span class="hint-inline">取前一子阶段第 <input class="inp num" data-subfrom type="number" min="1" max="64" value="' +
      (from || 3) + '"> ~ <input class="inp num" data-subto type="number" min="1" max="64" value="' +
      (to || 99) + '"> 名</span> ' +
      '<button class="btn-mini danger" data-act="blk-sub-del">✕</button></div>';
  }

  function readSubs(box) {
    var out = [];
    if (!box) return out;
    Array.prototype.forEach.call(box.querySelectorAll('.subrow'), function (r) {
      var nm = ((r.querySelector('[data-subname]') || {}).value || '').trim();
      var ty = (r.querySelector('[data-subtype]') || {}).value || 'rr';
      var row = { name: nm || ('子阶段' + (out.length + 1)), type: ty };
      var kd = r.getAttribute('data-subkind');
      if (kd) row.kind = kd; // 串联块模板：附加赛子阶段标记（create 兜底为 group）
      var fi = r.querySelector('[data-subfrom]');
      if (fi) { // 附加赛子阶段：落败名次段（预设可改）
        row.from = parseInt(fi.value, 10) || 3;
        row.to = Math.max(row.from, parseInt((r.querySelector('[data-subto]') || {}).value, 10) || row.from);
      }
      out.push(row);
    });
    return out;
  }

  /* 配额条目行：来源阶段下拉（普通阶段 / 大阶段子阶段 / LCQ 子阶段 / 整块骨架）+ 前N名 / 第a~b名 */
  function qItemRowHTML(t, it, i, panel) {
    it = it || {};
    var opts = [];
    Stage.nodeSeq(t).forEach(function (nd) {
      if (nd.type === 'stage') {
        opts.push('<option value="' + nd.st.id + '"' + (it.sid === nd.st.id ? ' selected' : '') + '>' +
          esc(stageOptLabel(t, nd.st)) + '</option>');
      } else {
        opts.push('<option value="blk:' + nd.blk.id + '"' + (it.sid === nd.blk.id ? ' selected' : '') +
          '>＋ 大阶段「' + esc(nd.blk.name) + '」全部子阶段（条目骨架）</option>');
        nd.stages.forEach(function (s2) {
          opts.push('<option value="' + s2.id + '"' + (it.sid === s2.id ? ' selected' : '') + '>' +
            esc(stageOptLabel(t, s2)) + '</option>');
        });
      }
    });
    /* 名次方式四选项（顺序固定）：topN 取前N名（总排名）→ perGroupTopN 取小组前N名
       → rankRange 第a~b名（总排名）→ perGroupRange 小组a~b名；后两者共用「前N」/「第a~b」输入框 */
    var mode = ['topN', 'perGroupTopN', 'rankRange', 'perGroupRange'].indexOf(it.mode) >= 0 ? it.mode : 'topN';
    var isRRm = mode === 'rankRange' || mode === 'perGroupRange';
    var n = parseInt(it.n, 10) || 2;
    var rf = parseInt(it.from, 10) || 3;
    var rt = Math.max(rf, parseInt(it.to, 10) || rf);
    return '<div class="qitem" data-qi="' + i + '" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:4px 0">' +
      '<select class="sel" data-qsid>' + opts.join('') + '</select> ' +
      '<select class="sel" data-qmode>' +
      '<option value="topN"' + (mode === 'topN' ? ' selected' : '') + '>取前 N 名</option>' +
      '<option value="perGroupTopN"' + (mode === 'perGroupTopN' ? ' selected' : '') + '>取小组前 N 名</option>' +
      '<option value="rankRange"' + (mode === 'rankRange' ? ' selected' : '') + '>第 a ~ b 名</option>' +
      '<option value="perGroupRange"' + (mode === 'perGroupRange' ? ' selected' : '') + '>小组 a ~ b 名</option></select> ' +
      '<span class="q-wrap" data-for="topN" data-for2="perGroupTopN"' +
      (mode === 'topN' || mode === 'perGroupTopN' ? '' : ' style="display:none"') + '>前 ' +
      '<input class="inp num" data-qn type="number" min="1" max="64" value="' + n + '"> 名</span>' +
      '<span class="q-wrap" data-for="rankRange" data-for2="perGroupRange"' +
      (isRRm ? '' : ' style="display:none"') + '>第 ' +
      '<input class="inp num" data-qfrom type="number" min="1" max="64" value="' + rf + '"> ~ ' +
      '<input class="inp num" data-qto type="number" min="1" max="64" value="' + rt + '"> 名</span> ' +
      (panel
        ? '<button class="btn-mini danger" data-act="qitem-del" data-i="' + i + '">✕</button>'
        : '<button class="btn-mini danger" data-act="nsq-del">✕</button>') +
      '</div>';
  }

  /* 从容器读出条目（blk: 整块 → 展开为其各子阶段条目骨架） */
  function readQItems(box, t) {
    var out = [];
    if (!box) return out;
    Array.prototype.forEach.call(box.querySelectorAll('.qitem'), function (r) {
      var sid = (r.querySelector('[data-qsid]') || {}).value || '';
      var mv = (r.querySelector('[data-qmode]') || {}).value;
      var mode = ['perGroupTopN', 'rankRange', 'perGroupRange'].indexOf(mv) >= 0 ? mv : 'topN';
      var mk = function (id) {
        if (mode === 'rankRange' || mode === 'perGroupRange') {
          var f = parseInt((r.querySelector('[data-qfrom]') || {}).value, 10) || 3;
          var to = Math.max(f, parseInt((r.querySelector('[data-qto]') || {}).value, 10) || f);
          return { sid: id, mode: mode, from: f, to: to };
        }
        return { sid: id, mode: mode, n: parseInt((r.querySelector('[data-qn]') || {}).value, 10) || 2 };
      };
      if (!sid) return;
      if (sid.indexOf('blk:') === 0) {
        var bx = Stage.getBlock(t, sid.slice(4));
        if (bx) Stage.stagesOfBlock(t, bx.id).forEach(function (s2) { out.push(mk(s2.id)); });
        return;
      }
      out.push(mk(sid));
    });
    return out;
  }

  /* 配额条目骨架：上游是大阶段 → 其各子阶段各一条（同块兄弟 → 名次段，跨块 → 前N名）；
     串联块（kind='playin'，§9）→ 块出口 = 末子前 K 名，骨架 [{sid:末子, topN:K}] */
  function qSkeleton(t, st) {
    var idx = t.stages.indexOf(st);
    var prev = idx > 0 ? t.stages[idx - 1] : null;
    if (!prev) return [];
    var blk = Stage.blockOf(t, prev);
    if (blk) {
      var same = !!(st.blockId && st.blockId === blk.id);
      if (blk.kind === 'playin' && !same) {
        var subsP = Stage.stagesOfBlock(t, blk.id);
        var lastP = subsP[subsP.length - 1];
        if (lastP) return [{ sid: lastP.id, mode: 'topN', n: UT.clamp(parseInt(blk.exitN, 10) || 2, 1, 64) }];
      }
      return Stage.stagesOfBlock(t, blk.id).filter(function (s2) { return s2.id !== st.id; })
        .map(function (s2) {
          return same ? { sid: s2.id, mode: 'rankRange', from: 3, to: 4 }
            : { sid: s2.id, mode: 'topN', n: 2 };
        });
    }
    return [{ sid: prev.id, mode: 'topN', n: 2 }];
  }

  /* 创建弹窗：创建形式（单阶段 / 大阶段 / 附加赛大阶段 / LCQ）选择行 */
  function nsFormRowHTML(t) {
    var hasLcq = Stage.blocksOf(t).some(function (b) { return b.kind === 'lcq'; });
    return '<div class="frow"><span class="flabel">创建形式</span><span><select class="sel" id="nsForm">' +
      '<option value="single">单阶段（默认）</option>' +
      '<option value="block">大阶段（一个容器，内含多个独立子阶段）</option>' +
      '<option value="playin">附加赛大阶段（串联：小组 → 淘汰 → 出线）</option>' +
      '<option value="lcq"' + (hasLcq ? ' disabled' : '') + '>LCQ（收集此前落败队伍 · 每赛事唯一）</option>' +
      '</select> <span class="hint-inline">大阶段与 LCQ 在赛事页阶段列表里显示为一个可展开分组行</span>' +
      (hasLcq ? '<br><span class="dim">' + UT.ic('alert') + ' 本赛事已存在 LCQ，创建入口停用</span>' : '') + '</span></div>';
  }

  /* 附加赛大阶段模板区（创建形式=附加赛大阶段 时显示，§9）：
     子1 = 小组赛（rr/swiss 可选、分组数可配）→ 子2 = 淘汰（队伍数 = 子1前 N，默认 4，src=quota）
     → 块出口 = 末子前 K（默认 2，下一阶段来源骨架用）；子阶段行可增删。 */
  function playinSectionHTML() {
    return '<div id="blkPiSec" style="display:none">' +
      '<div class="frow"><span class="flabel">子1 分组数</span><span>' +
      '<input class="inp num" id="piGroups" type="number" min="1" max="32" value="4"> ' +
      '<span class="hint-inline">子1 = 小组赛（子阶段行里可选循环 / 瑞士轮），分组数作用于子1</span></span></div>' +
      '<div class="frow"><span class="flabel">串联参数</span><span>子1前 ' +
      '<input class="inp num" id="piN" type="number" min="1" max="64" value="4"> 名 → 子2；块出口 = 末子前 ' +
      '<input class="inp num" id="piK" type="number" min="1" max="64" value="2"> 名 ' +
      '<span class="hint-inline">子2 队伍数 = 子1前 N（src=quota）；下一阶段来源骨架默认取末子前 K</span></span></div>' +
      '<div class="frow"><span class="flabel">子阶段</span><span id="blkPiSubs" style="display:block">' +
      subRowHTML('小组赛', 'rr', ['rr', 'swiss']) + subRowHTML('淘汰赛', 'single') + '</span></div>' +
      '<div class="frow"><span class="flabel"></span><span>' +
      '<button class="btn" data-act="blk-sub-add" data-target="blkPiSubs">＋ 加子阶段</button> ' +
      '<button class="btn" data-act="pi-sub-add">＋ 添加附加赛子阶段</button> ' +
      '<span class="hint-inline">串联执行：子1 打完 → 子2 应用配额开赛 → …（附加赛子阶段取前一子阶段的落败名次段）</span></span></div>' +
      '</div>';
  }

  /* 大阶段表单区（默认隐藏）：名称 / 填充来源 / 分入方式 / 子阶段模板 */
  function blkSectionHTML(t, prevStage) {
    var hasPrev = !!prevStage;
    var srcOpts = [];
    if (hasPrev) {
      srcOpts.push(['topN', '上一节点「' + esc(prevStage.name) + '」前 N 名']);
      srcOpts.push(['rankRange', '上一节点第 a ~ b 名']);
      srcOpts.push(['quota', '配额来源（逐条指定来源阶段与名次段）']);
    }
    srcOpts.push(['all', '全部队伍']);
    return '<div id="nsFormBlock" style="display:none">' +
      '<div class="frow"><span class="flabel">大阶段名</span><input class="inp wide" id="blkName" value="' +
      esc('大阶段' + (Stage.blocksOf(t).length + 1)) + '" maxlength="30"></div>' +
      '<div class="frow"><span class="flabel">填充来源</span><span><select class="sel" id="blkSrc">' +
      srcOpts.map(function (m) { return '<option value="' + m[0] + '">' + m[1] + '</option>'; }).join('') +
      '</select> <span class="blk-wrap" data-for="topN"' + (hasPrev ? '' : ' style="display:none"') + '>前 ' +
      '<input class="inp num" id="blkN" type="number" min="1" max="64" value="4"> 名</span> ' +
      '<span class="blk-wrap" data-for="rankRange" style="display:none">第 ' +
      '<input class="inp num" id="blkFrom" type="number" min="1" max="64" value="3"> ~ ' +
      '<input class="inp num" id="blkTo" type="number" min="1" max="64" value="4"> 名</span> ' +
      (hasPrev ? '<span class="blk-wrap" data-for="quota" style="display:none">' +
        '<div id="blkQItems" style="display:block">' +
        qItemRowHTML(t, { sid: prevStage.id, mode: 'topN', n: 2 }, 0, false) + '</div> ' +
        '<button class="btn" data-act="nsq-add" data-pre="blkQ">＋ 加一条</button> ' +
        '<span class="hint-inline">按条目顺序拼接去重 = 填充名单与签位序；来源阶段须全部结束</span></span> ' : '') +
      '<span class="hint-inline">开赛时按此来源取队伍（topN/名次范围/配额均要求来源阶段先结束）</span></span></div>' +
      '<div class="frow"><span class="flabel">分入方式</span><select class="sel" id="blkSplit">' +
      '<option value="seed-order">种子序均分（按全局种子连续分段，前几段多 1 队）</option>' +
      '<option value="snake">蛇形（交错分入，各段人数差 ≤1）</option></select></div>' +
      '<div class="frow" id="blkSubsRow"><span class="flabel">子阶段</span><span id="blkSubs" style="display:block">' +
      subRowHTML('甲组', 'rr') + subRowHTML('乙组', 'rr') + '</span></div>' +
      '<div class="frow" id="blkSubsAddRow"><span class="flabel"></span><span><button class="btn" data-act="blk-sub-add" data-target="blkSubs">＋ 加子阶段</button> ' +
      '<span class="hint-inline">至少 1 个；各子阶段独立赛制、独立进度，开赛后互不影响</span></span></div>' +
      playinSectionHTML() +
      '</div>';
  }

  /* LCQ 表单区（默认隐藏）：收集来源多选（默认全部前置阶段）/ 名次范围 / 标准形式 */
  function lcqSectionHTML(t) {
    var prior = [];
    Stage.nodeSeq(t).forEach(function (nd) {
      (nd.type === 'stage' ? [nd.st] : nd.stages).forEach(function (s) { prior.push(s); });
    });
    var fromRows = prior.map(function (s) {
      return '<label class="ck" style="display:block"><input type="checkbox" data-lcqfrom="' + s.id +
        '" checked> ' + esc(stageOptLabel(t, s)) + '</label>';
    }).join('');
    return '<div id="nsFormLcq" style="display:none">' +
      '<div class="frow"><span class="flabel">LCQ 名称</span><input class="inp wide" id="lcqName" value="LCQ" maxlength="30"></div>' +
      '<div class="frow"><span class="flabel">收集来源</span><span>' +
      (prior.length
        ? '<span class="hint-inline">收集以下前置阶段的落败队伍（默认全部，可多选）：</span>' + fromRows
        : '<span class="dim">LCQ 之前必须已有会产生落败者的阶段</span>') + '</span></div>' +
      '<div class="frow"><span class="flabel">名次范围</span><span><label class="ck"><input type="checkbox" id="lcqRR"> 只收这些名次</label> 第 ' +
      '<input class="inp num" id="lcqRRFrom" type="number" min="1" max="99" value="3"> ~ ' +
      '<input class="inp num" id="lcqRRTo" type="number" min="1" max="99" value="99"> 名</span></div>' +
      '<div class="frow"><span class="flabel">标准形式</span><span><label class="ck"><input type="checkbox" id="lcqStd" checked> 自动建一个子阶段</label> 类型 ' +
      '<select class="sel" id="lcqStdType">' + typeOptsHTML('rr') + '</select></span></div>' +
      '<div class="frow" id="lcqSubsRow" style="display:none"><span class="flabel">子阶段</span><span id="lcqSubs" style="display:block">' +
      subRowHTML('LCQ', 'rr') + '</span></div>' +
      '<div class="frow" id="lcqSubsAdd" style="display:none"><span class="flabel"></span><span>' +
      '<button class="btn" data-act="blk-sub-add" data-target="lcqSubs">＋ 加子阶段</button> ' +
      '<span class="hint-inline">取消「标准形式」后手动配置子阶段（至少 1 个）</span></span></div>' +
      '</div>';
  }

  /* 创建弹窗三态显隐 + 块来源 / LCQ 手动子阶段联动 */
  function syncNsForm(root) {
    if (!root) return;
    var f = root.querySelector('#nsForm');
    if (!f) return;
    var v = f.value;
    var one = root.querySelector('#nsFormSingle');
    var two = root.querySelector('#nsFormBlock');
    var thr = root.querySelector('#nsFormLcq');
    if (one) one.style.display = v === 'single' ? '' : 'none';
    if (two) two.style.display = (v === 'block' || v === 'playin') ? '' : 'none';
    if (thr) thr.style.display = v === 'lcq' ? '' : 'none';
    // 附加赛大阶段模板（§9）与普通子阶段模板互斥显示
    var piSec = root.querySelector('#blkPiSec');
    if (piSec) piSec.style.display = v === 'playin' ? '' : 'none';
    var piSubsRow = root.querySelector('#blkSubsRow'), piAddRow = root.querySelector('#blkSubsAddRow');
    if (piSubsRow) piSubsRow.style.display = v === 'playin' ? 'none' : '';
    if (piAddRow) piAddRow.style.display = v === 'playin' ? 'none' : '';
    var bs = root.querySelector('#blkSrc');
    Array.prototype.forEach.call(root.querySelectorAll('.blk-wrap'), function (w) {
      w.style.display = (bs && w.getAttribute('data-for') === bs.value) ? '' : 'none';
    });
    var std = root.querySelector('#lcqStd');
    if (std) {
      var showManual = !std.checked;
      var r1 = root.querySelector('#lcqSubsRow'), r2 = root.querySelector('#lcqSubsAdd');
      if (r1) r1.style.display = showManual ? '' : 'none';
      if (r2) r2.style.display = showManual ? '' : 'none';
    }
  }

  /* 读大阶段表单 → createBlock 的 def（校验错误抛中文）；
     创建形式=附加赛大阶段 → 串联模板（§9） */
  function readBlockDef(root, t) {
    if (((root.querySelector('#nsForm') || {}).value) === 'playin') return readPlayinDef(root, t);
    var name = ((root.querySelector('#blkName') || {}).value || '').trim() ||
      ('大阶段' + (Stage.blocksOf(t).length + 1));
    var mode = (root.querySelector('#blkSrc') || {}).value || 'all';
    var src = { mode: mode };
    if (mode === 'topN') src.n = parseInt((root.querySelector('#blkN') || {}).value, 10) || 4;
    if (mode === 'rankRange') {
      src.from = parseInt((root.querySelector('#blkFrom') || {}).value, 10) || 3;
      src.to = Math.max(src.from, parseInt((root.querySelector('#blkTo') || {}).value, 10) || src.from);
    }
    if (mode === 'quota') {
      src.items = readQItems(root.querySelector('#blkQItems'), t);
      if (!src.items.length) throw new Error('配额来源至少需要 1 条条目');
    }
    var subs = readSubs(root.querySelector('#blkSubs'));
    if (!subs.length) throw new Error('大阶段至少需要 1 个子阶段');
    var split = (root.querySelector('#blkSplit') || {}).value || 'seed-order';
    return { name: name, kind: 'group', src: src, split: split, subs: subs };
  }

  /* 读「附加赛大阶段」表单（§9 串联模板）→ createBlock 的 def：
     子1 = 块分配（src=null，分组数作用于其 rr/swiss 配置）；
     其后普通子阶段 → quota 指名上一个普通子阶段的前 N 名（N = #piN，默认 4）；
     附加赛子阶段 → quota 取紧邻前一子阶段的落败名次段（rankRange，预设可改）；
     块出口 exitN = K（#piK，默认 2）。'$subN' 占位符由 createBlock 解析为真实子阶段 id。 */
  function readPlayinDef(root, t) {
    var name = ((root.querySelector('#blkName') || {}).value || '').trim() ||
      ('大阶段' + (Stage.blocksOf(t).length + 1));
    var mode = (root.querySelector('#blkSrc') || {}).value || 'all';
    var src = { mode: mode };
    if (mode === 'topN') src.n = parseInt((root.querySelector('#blkN') || {}).value, 10) || 4;
    if (mode === 'rankRange') {
      src.from = parseInt((root.querySelector('#blkFrom') || {}).value, 10) || 3;
      src.to = Math.max(src.from, parseInt((root.querySelector('#blkTo') || {}).value, 10) || src.from);
    }
    if (mode === 'quota') {
      src.items = readQItems(root.querySelector('#blkQItems'), t);
      if (!src.items.length) throw new Error('配额来源至少需要 1 条条目');
    }
    var split = (root.querySelector('#blkSplit') || {}).value || 'seed-order';
    var subs = readSubs(root.querySelector('#blkPiSubs'));
    if (!subs.length) throw new Error('大阶段至少需要 1 个子阶段');
    var N = UT.clamp(parseInt((root.querySelector('#piN') || {}).value, 10) || 4, 1, 64);
    var K = UT.clamp(parseInt((root.querySelector('#piK') || {}).value, 10) || 2, 1, 64);
    var G = UT.clamp(parseInt((root.querySelector('#piGroups') || {}).value, 10) || 4, 1, 32);
    var plain = -1;
    subs.forEach(function (sd, i) {
      if (sd.kind === 'playin') {
        if (i === 0) throw new Error('附加赛子阶段前必须先有一个子阶段');
        sd.src = { mode: 'quota', items: [{ sid: '$sub' + (i - 1), mode: 'rankRange',
          from: sd.from || (N + 1), to: sd.to || 99 }] };
      } else {
        sd.src = plain >= 0 ? { mode: 'quota', items: [{ sid: '$sub' + plain, mode: 'topN', n: N }] } : null;
        if (plain < 0 && (sd.type === 'rr' || sd.type === 'swiss')) sd.config = { groups: G };
        plain = i;
      }
    });
    return { name: name, kind: 'playin', src: src, split: split, subs: subs, exitN: K };
  }

  /* 读 LCQ 表单 → createBlock 的 def（DESIGN §4：唯一性 + 位置校验，nodeSeq 口径） */
  function readLcqDef(root, t) {
    if (Stage.blocksOf(t).some(function (b) { return b.kind === 'lcq'; })) {
      throw new Error('每个赛事只能有一个 LCQ');
    }
    var prior = [];
    Stage.nodeSeq(t).forEach(function (nd) {
      (nd.type === 'stage' ? [nd.st] : nd.stages).forEach(function (s) { prior.push(s); });
    });
    if (!prior.length) throw new Error('LCQ 之前必须已有会产生落败者的阶段');
    var fromIds = [];
    Array.prototype.forEach.call(root.querySelectorAll('[data-lcqfrom]'), function (cb) {
      if (cb.checked) fromIds.push(cb.getAttribute('data-lcqfrom'));
    });
    if (!fromIds.length) throw new Error('至少要勾选一个收集来源阶段');
    // 位置校验（nodeSeq）：收集阶段必须全部位于 LCQ 之前
    var priorIds = {};
    prior.forEach(function (s) { priorIds[s.id] = 1; });
    for (var i = 0; i < fromIds.length; i++) {
      if (!priorIds[fromIds[i]]) throw new Error('收集来源阶段必须位于 LCQ 之前（按节点顺序校验）');
    }
    var src = { mode: 'eliminated', fromStageIds: fromIds };
    if ((root.querySelector('#lcqRR') || {}).checked) {
      var rf = parseInt((root.querySelector('#lcqRRFrom') || {}).value, 10) || 3;
      var rt = Math.max(rf, parseInt((root.querySelector('#lcqRRTo') || {}).value, 10) || rf);
      src.rankRange = { from: rf, to: rt };
    }
    var name = ((root.querySelector('#lcqName') || {}).value || '').trim() || 'LCQ';
    var subs;
    if ((root.querySelector('#lcqStd') || {}).checked) {
      subs = [{ name: 'LCQ', type: (root.querySelector('#lcqStdType') || {}).value || 'rr' }];
    } else {
      subs = readSubs(root.querySelector('#lcqSubs'));
      if (!subs.length) throw new Error('LCQ 至少需要 1 个子阶段（或勾选「标准形式」自动创建）');
    }
    return { name: name, kind: 'lcq', src: src, split: 'seed-order', subs: subs };
  }

  function download(filename, text) {
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) {} }, 0);
      return true;
    } catch (e) { return false; }
  }

  function save() { if (CT) Store.touch(CT); }

  /* ================= PNG 分享导出（V1.0.2.67） ================= */
  /* 收集当前文档全部 CSS（同源样式表可读；@import 跳过；跨域读取失败忽略） */
  function collectCSS() {
    var out = [];
    for (var i = 0; i < document.styleSheets.length; i++) {
      var sheet = document.styleSheets[i], rules;
      try { rules = sheet.cssRules; } catch (e) { continue; }
      if (!rules) continue;
      for (var j = 0; j < rules.length; j++) {
        var r = rules[j];
        if (r.type === 3) continue; // CSSRule.IMPORT_RULE：@import 不内联
        out.push(r.cssText);
      }
    }
    return out.join('\n');
  }

  /* 导出尺寸：scrollWidth/Height（含横滚全宽）→ 包围盒 → 兜底默认值（jsdom 全 0） */
  function exportSize(node) {
    var w = 0, h = 0;
    try {
      w = node.scrollWidth || 0;
      h = node.scrollHeight || 0;
      if ((!w || !h) && node.getBoundingClientRect) {
        var r = node.getBoundingClientRect();
        if (!w) w = Math.ceil(r.width || 0);
        if (!h) h = Math.ceil(r.height || 0);
      }
    } catch (e) { /* 忽略 */ }
    if (!w) w = 960;
    if (!h) h = 640;
    return { w: w, h: h };
  }

  /* 节点 → SVG 字符串：克隆 + 全量 CSS 内联进 <style>，foreignObject 包 XHTML 内容。
   * XMLSerializer 会给 HTML 根补 xmlns、给 <svg> 子元素补 SVG 命名空间，XML 解析下可渲染。 */
  function buildExportSVG(node) {
    if (!node) throw new Error('未找到可导出的内容');
    var pad = 14;
    var sz = exportSize(node);
    var W = sz.w + pad * 2, H = sz.h + pad * 2;
    var exClone = node.cloneNode(true);
    /* 合成分享画布平时用 fixed + left:-99999px 藏在屏幕外；导出必须把根节点复位到文档流，
     * 否则 foreignObject 里克隆体仍被定位到画面外，PNG 只剩深蓝背景（2026-12-25 真机空白修复）。 */
    if (exClone && exClone.nodeType === 1 && exClone.classList && exClone.classList.contains('share-board')) {
      exClone.style.position = 'static';
      exClone.style.left = 'auto';
      exClone.style.top = 'auto';
      exClone.style.zIndex = 'auto';
      exClone.style.margin = '0';
    }
    var html = new XMLSerializer().serializeToString(exClone);
    var css = collectCSS().replace(/&/g, '&amp;').replace(/</g, '&lt;'); // XML 文本节点安全转义
    var wrap = '<div xmlns="http://www.w3.org/1999/xhtml" data-theme="' + uiPrefs.theme +
      '" data-bg="' + uiPrefs.bg + '" style="width:' + W +
      'px;box-sizing:border-box;padding:' + pad + 'px;background:var(--export-bg,#0b1020);color:var(--export-txt,#e8ecf8);' +
      themeInlineStyle() + 'font-family:\'Segoe UI\',\'Microsoft YaHei\',sans-serif;">' + html + '</div>';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H +
      '" viewBox="0 0 ' + W + ' ' + H + '">' +
      '<foreignObject width="' + W + '" height="' + H + '">' + wrap + '</foreignObject>' +
      '<style>' + css + '</style></svg>';
  }

  /* SVG → PNG 下载：canvas 判空降级（jsdom 无 canvas），Image/渲染失败一律 toast，不抛未捕获异常 */
  function exportPNG(node, filename) {
    var pad = 14, svg, sz;
    try {
      sz = exportSize(node);
      svg = buildExportSVG(node);
    } catch (e) {
      toast('导出失败：' + ((e && e.message) || e), false);
      return;
    }
    var cv = document.createElement('canvas');
    var ctx = null;
    try { ctx = cv.getContext ? cv.getContext('2d') : null; } catch (e2) { ctx = null; }
    if (!ctx) { toast('导出失败：当前环境不支持图片导出', false); return; }
    var scale = 2; // ×2 清晰度
    cv.width = (sz.w + pad * 2) * scale;
    cv.height = (sz.h + pad * 2) * scale;
    var img = new Image();
    img.onload = function () {
      try {
        var bgc = '#0b1020'; // 深色实底（随背景色预设）
        try {
          var eb = getComputedStyle(document.documentElement).getPropertyValue('--export-bg').trim();
          if (eb) bgc = eb;
        } catch (e3) { /* jsdom 无计算样式时回退 */ }
        ctx.fillStyle = bgc;
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        var a = document.createElement('a');
        a.href = cv.toDataURL('image/png');
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { try { a.remove(); } catch (e) {} }, 0);
        toast('已导出 ' + filename);
      } catch (e3) { toast('导出失败：' + ((e3 && e3.message) || e3), false); }
    };
    img.onerror = function () { toast('导出失败：图片渲染失败', false); };
    try {
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    } catch (e4) { toast('导出失败：' + ((e4 && e4.message) || e4), false); }
  }

  /* ================= 分享 / 导出图片（合成画布：标题 + 可选模块） =================
   * 循环/瑞士/特殊瑞士轮：详细战绩（逐场比分）与积分榜各自可选，且各自可选全部组或单个组；
   * 淘汰/分级挑战：对阵图 +（已结束时）最终结果/名次，统一加赛事/阶段标题、赛制与状态，截图更完整。
   * 纯克隆现有渲染结果/复用 roundsPanel·standingsPanel，不改数据与赛程。 */
  function shareIsGroupType(st) { return !!st && (st.type === 'rr' || st.type === 'swiss' || st.type === 'swissko'); }
  function shareGroupLabel(st, val) {
    var multi = isGroupedStage(st) && st.groups && st.groups.length > 1;
    if (val === 'all' || !multi) return multi ? '全部组' : '';
    var gi = parseInt(val, 10) || 0;
    return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[gi] + ' 组';
  }
  function shareGroupSel(st, id) {
    if (!(isGroupedStage(st) && st.groups && st.groups.length > 1)) return '';
    return '<select class="sel" id="' + id + '"><option value="all">全部组</option>' +
      st.groups.map(function (g, gi) {
        return '<option value="' + gi + '">' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[gi] + ' 组（' + g.length + ' 队）</option>';
      }).join('') + '</select>';
  }
  function shareBody(t, st) {
    var isG = shareIsGroupType(st);
    var h = '<p class="hint">勾选要放进同一张分享图的内容；分组阶段可分别选择单个组或全部组，两项独立可选。</p>';
    if (isG) {
      h += '<div class="share-opt"><label class="ck"><input type="checkbox" id="shDetail" checked> 详细战绩（逐场比分）</label>' + shareGroupSel(st, 'shDetailGroup') + '</div>' +
        '<div class="share-opt"><label class="ck"><input type="checkbox" id="shStand" checked> 积分榜</label>' + shareGroupSel(st, 'shStandGroup') + '</div>' +
        '<p class="hint">详细战绩 = 按轮次列出每场对阵与比分（含每盘明细）；积分榜 = 排名/胜负/同分规则列。可同时选，也可只分享其中一项。</p>';
    } else {
      h += '<div class="share-opt"><label class="ck"><input type="checkbox" id="shBracket" checked> 对阵图 / 赛程</label><span class="dim">全部轮次与挑战链（分组淘汰含全部组）</span></div>';
      if (st.status === 'done') h += '<div class="share-opt"><label class="ck"><input type="checkbox" id="shResult" checked> 最终结果 / 名次</label><span class="dim">冠亚季军与完整名次/战绩</span></div>';
      h += '<p class="hint">分享图自动带赛事与阶段标题、赛制、状态；对阵图保留连线、比分与轮空/晋级/淘汰标记。</p>';
    }
    return h;
  }
  function readShareOpts(st) {
    var body = $('modalBody');
    if (shareIsGroupType(st)) {
      var d = body.querySelector('#shDetail'), s = body.querySelector('#shStand');
      var dg = body.querySelector('#shDetailGroup'), sg = body.querySelector('#shStandGroup');
      return { detail: !!(d && d.checked), detailGroup: dg ? dg.value : 'all', standings: !!(s && s.checked), standGroup: sg ? sg.value : 'all' };
    }
    var b = body.querySelector('#shBracket'), r = body.querySelector('#shResult');
    return { bracket: !!(b && b.checked), result: !!(r && r.checked) };
  }
  function stripShareButtons(node) {
    if (!node) return node;
    var bs = node.querySelectorAll('button');
    for (var i = 0; i < bs.length; i++) { try { bs[i].parentNode.removeChild(bs[i]); } catch (e) {} }
    return node;
  }
  /* 重新生成一块干净的展示节点：不依赖当前轮次/小组筛选状态（分享始终按全量数据） */
  function shareFreshNode(t, st, kind, gsel) {
    var svR = viewRound, svG = viewGroup, svB = _blocks, svC = standCards;
    var html = '';
    try {
      viewRound = null; viewGroup = null;
      html = kind === 'detail' ? roundsPanel(t, st) : standingsPanel(t, st, null);
    } catch (eS) { html = ''; }
    finally { viewRound = svR; viewGroup = svG; _blocks = svB; standCards = svC; }
    var tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    if (kind === 'detail') {
      var root = tmp.querySelector('.groupedsched') || tmp.querySelector('.rounds');
      if (!root) return null;
      if (gsel != null && gsel !== 'all') {
        var blocks = [];
        for (var i = 0; i < root.children.length; i++) if (root.children[i].classList.contains('gblock')) blocks.push(root.children[i]);
        if (blocks.length) root = blocks[parseInt(gsel, 10) || 0] || root;
      }
      var dnode = stripShareButtons(root.cloneNode(true));
      dnode.classList.add('share-frag');
      return dnode;
    }
    var sg = tmp.querySelector('.standgrid');
    if (!sg) return null;
    var boxes = [];
    for (var j = 0; j < sg.children.length; j++) if (sg.children[j].classList.contains('standbox')) boxes.push(sg.children[j]);
    if (!boxes.length) return null;
    var wrap = document.createElement('div');
    wrap.className = 'standgrid share-standgrid share-frag';
    var single = gsel != null && gsel !== 'all';
    if (single || boxes.length === 1) {
      wrap.setAttribute('style', 'grid-template-columns:1fr');
      wrap.appendChild(boxes[parseInt(gsel, 10) || 0] || boxes[0]);
    } else {
      var stl = sg.getAttribute('style');
      if (stl) wrap.setAttribute('style', stl);
      for (var k = 0; k < boxes.length; k++) wrap.appendChild(boxes[k]);
    }
    return wrap;
  }
  function buildShareNode(t, st, opts) {
    if (!t || !st) return null;
    opts = opts || {};
    var isG = shareIsGroupType(st);
    var multi = isGroupedStage(st) && st.groups && st.groups.length > 1;
    var width = 1480;
    if (isG) {
      var hasAll = multi && ((opts.detail && opts.detailGroup === 'all') || (opts.standings && opts.standGroup === 'all'));
      width = (hasAll || (opts.detail && opts.standings)) ? 1440 : 1000;
    }
    var board = document.createElement('div');
    board.className = 'share-board';
    board.style.width = width + 'px';
    var svCT = CT, svCS = CS;
    CT = t; CS = st;
    try {
      var meta = (Stage.TYPES && Stage.TYPES[st.type]) || { icon: '', name: st.type };
      var statusTxt = st.status === 'done' ? '已结束' : (st.status === 'active' ? '进行中' : '草稿');
      board.innerHTML = '<div class="share-head"><div class="share-title">' + esc(t.name) + ' · ' + esc(st.name) + '</div>' +
        '<div class="share-sub"><span>' + esc(meta.icon || '') + ' ' + esc(meta.name || st.type) + '</span>' +
        '<span>' + esc(fmtLabel(st)) + '</span><span class="share-status">' + statusTxt + '</span>' +
        (multi ? '<span>' + st.groups.length + ' 个小组</span>' : '') + '</div></div>';
      var added = 0;
      function addSec(title, node) {
        if (!node) return;
        var sec = document.createElement('div');
        sec.className = 'share-sec';
        if (title) sec.innerHTML = '<div class="share-sec-h">' + esc(title) + '</div>';
        sec.appendChild(node);
        board.appendChild(sec);
        added++;
      }
      if (isG) {
        if (opts.detail) {
          var dn = shareFreshNode(t, st, 'detail', opts.detailGroup);
          addSec('详细战绩' + (multi ? ' · ' + shareGroupLabel(st, opts.detailGroup) : ''), dn);
        }
        if (opts.standings) {
          var sn = shareFreshNode(t, st, 'stand', opts.standGroup);
          addSec('积分榜' + (multi ? ' · ' + shareGroupLabel(st, opts.standGroup) : ''), sn);
        }
      } else {
        if (opts.bracket) {
          var brNodes = document.querySelectorAll('#app .brwrap');
          var brRoot = null;
          if (brNodes.length > 1) {
            var gs = document.querySelector('#app .groupedsched');
            if (gs && gs.querySelectorAll('.brwrap').length >= brNodes.length) brRoot = gs.cloneNode(true);
            else {
              brRoot = document.createElement('div');
              brRoot.className = 'groupedsched';
              for (var bi = 0; bi < brNodes.length; bi++) brRoot.appendChild(brNodes[bi].cloneNode(true));
            }
          } else if (brNodes.length === 1) brRoot = brNodes[0].cloneNode(true);
          addSec('对阵图', stripShareButtons(brRoot));
        }
        if (opts.result && st.status === 'done') {
          var pls = document.querySelectorAll('#app .plbox');
          if (pls.length) {
            var wrapR = document.createElement('div');
            for (var pi = 0; pi < pls.length; pi++) wrapR.appendChild(pls[pi].cloneNode(true));
            addSec('最终结果 / 名次', stripShareButtons(wrapR));
          }
        }
      }
      if (!added) return null;
      return board;
    } finally { CT = svCT; CS = svCS; }
  }

  /* ================= 路由 ================= */
  function parseRoute() {
    var h = (location.hash || '').replace(/^#/, '');
    var parts = h.split('/').filter(Boolean);
    if (parts[0] === 'about') return { view: 'about' };
    if (parts[0] === 'board') return { view: 'board' }; // 赛季积分榜二级页（全部队伍，沿用 hash 约定）
    if (parts[0] === 'cast' && parts[1]) {
      var ct0 = Store.get(parts[1]);
      if (ct0) return { view: 'cast', t: ct0 };
      return { view: 'list' };
    }
    if (parts[0] === 't' && parts[1]) {
      var t = Store.get(parts[1]);
      if (!t) return { view: 'list' };
      if (parts[2]) {
        var st = null;
        for (var i = 0; i < t.stages.length; i++) if (t.stages[i].id === parts[2]) st = t.stages[i];
        if (!st) return { view: 'tour', t: t };
        return { view: 'stage', t: t, st: st };
      }
      return { view: 'tour', t: t };
    }
    return { view: 'list' };
  }

  function nav(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  }

  /* 滚动保持（V1.0.0.52）：同路由重渲染（如录分后）恢复轮次横滑条与页面滚动位置 */
  function scrollKeyOf(el) {
    var parts = [];
    while (el && el !== app) {
      var cls = typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\s+/).join('.') : '';
      var seg = (el.id ? '#' + el.id : el.tagName.toLowerCase()) + cls;
      var idx = 0, sib = el;
      while ((sib = sib.previousElementSibling)) {
        if (sib.tagName === el.tagName && sib.className === el.className) idx++;
      }
      parts.unshift(seg + '[' + idx + ']');
      el = el.parentElement;
    }
    return parts.join('>');
  }
  function captureScrolls() {
    var mem = { x: window.scrollX, y: window.scrollY, els: [] };
    var all = app.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.scrollLeft || el.scrollTop) mem.els.push([scrollKeyOf(el), el.scrollLeft, el.scrollTop]);
    }
    return mem;
  }
  function restoreScrolls(mem) {
    if (!mem) return;
    var all = app.querySelectorAll('*');
    var map = {};
    for (var i = 0; i < all.length; i++) map[scrollKeyOf(all[i])] = all[i];
    mem.els.forEach(function (e) {
      var el = map[e[0]];
      if (el) { el.scrollLeft = e[1]; el.scrollTop = e[2]; }
    });
    if (mem.x || mem.y) window.scrollTo(mem.x, mem.y);
  }

  /* 只读观众可用动作白名单（其余一律拦截） */
  var VIEWER_ACTS = {
    'nav-list': 1, 'nav-about': 1, 'nav-tour': 1, 'open-t': 1, 'stage-open': 1,
    'round-view': 1, 'group-view': 1, 'jump-match': 1, 'jump-match2': 1,
    'board-expand': 1, 'toggle-preview': 1, 'toggle-stats': 1, 'toggle-trend': 1,
    'toggle-prob': 1, 'toggle-rank': 1, 'toggle-overview': 1, 'toggle-archived': 1,
    'export-png': 1, 'road-png': 1, 'road-open': 1, 'road-team': 1,
    'rep-open': 1, 'rep-copy': 1, 'copy-report': 1, 'audit-open': 1,
    'best': 1, 'h2h': 1, 'champs': 1, 'top3': 1, 'top5': 1, 'top10': 1,
    'wins': 1, 'winrate': 1, 'mrank': 1, 'pts': 1, 'stage-more': 1, 'tour-more': 1,
    'bk-dismiss': 1, 'toggle-sim': 1, 'sim-close': 1, 'sim-reroll': 1,
    'guess-open': 1, 'poster-open': 1,
    'progress-open': 1, 'keys-open': 1, 'brlayout-open': 1, 'br-layout-set': 1,
    'color-code-copy': 1, 'color-code-apply': 1,
    'sp-adopt': 1, 'sp-drop': 1, 'sp-lock': 1, 'sp-pick': 1, 'sp-reset': 1, 'sp-swap': 1,
    'copy-teamnames': 1, 'stage-rankdiff': 1,
    'cast-open': 1, 'cast-prev': 1, 'cast-next': 1, 'cast-pick': 1,
    'board-tab': 1, 'df-apply': 1, 'df-csv': 1, 'df-h2h': 1, 'pack-export': 1,
    'league-open': 1, 'lg-open': 1, 'lg-back': 1,
    'side-toggle': 1, 'side-close': 1, 'side-board': 1, 'career-open-tour': 1,
    'script-open': 1, 'script-copy': 1, 'script-dl': 1,
    'team-name': 1, 'prize-board-open': 1, 'chart-open': 1, 'chart-dl': 1, 'lab-open': 1, 'lab-run': 1,
    'flow-open': 1, 'guess-poster': 1,
    'career-hl': 1, 'hl-toggle': 1, 'hl-remove': 1, // 高亮队伍（V1.1.42）：只改本地界面偏好，只读共享可用
    'bug-open': 1, 'bug-copy': 1, 'bug-dl': 1
  };
  /* 协作录分员：在只读白名单基础上只放开「录入/修改比分」（改队伍/赛制/设置仍全部拦截） */
  var RECORDER_ACTS = Object.assign({}, VIEWER_ACTS, { 'score': 1 });
  /* 已封存阶段允许的动作：只读浏览/导出 + 解封本身（其余修改类动作一律拦截） */
  var SEALED_ALLOW = Object.assign({}, VIEWER_ACTS, { 'stage-seal': 1 });

  function shareBanner() {
    if (typeof Store.isViewer === 'function' && Store.isViewer()) {
      try { document.body.classList.add('viewer'); } catch (e) {}
      var sh = (typeof LiveShare !== 'undefined' && LiveShare.info) ? LiveShare.info() : {};
      if (typeof Store.isRecorder === 'function' && Store.isRecorder()) {
        var ci = (typeof LiveShare !== 'undefined' && LiveShare.collabInfo) ? LiveShare.collabInfo() : {};
        return '<div class="sharebar host">' + UT.ic('pencil') + ' 协作录分 · ' + esc(ci.name || '录分员') +
          (sh.code ? ' · 共享码 ' + esc(sh.code) : '') +
          ' · 仅可录入/修改比分，不能更改队伍或赛制；同一场次同时仅一人录分</div>';
      }
      return '<div class="sharebar viewer">' + UT.ic('lock') + ' 只读共享' + (sh.code ? ' · 共享码 ' + esc(sh.code) : '') +
        ' · 正在实时同步赛事进度，仅可查看与导出图片，无法修改数据</div>';
    }
    if (typeof LiveShare !== 'undefined' && LiveShare.active && LiveShare.active()) {
      var s = LiveShare.info();
      return '<div class="sharebar host">' + UT.ic('broadcast') + ' 正在共享本赛事 · 共享码 <b>' + esc(s.code) + '</b>' +
        ' · <span id="shareStatusTxt">连接中…</span>' +
        ' <button class="btn-mini" data-act="live-share-stop">停止共享</button></div>';
    }
    return '';
  }

  /* ================= 侧栏（左缘竖条 → 向内滑出） =================
   * 低频内容聚合：当前阶段/赛事的进度、下一场、比分速览、阶段跳转与扩展工具；
   * 首页/看板显示全局入口。仅展示与跳转，不新增写操作；「⋯ 更多」菜单原样保留。 */
  var sideOpen = false;
  var sideTouch = null;
  var seatDraft = null, seatDraftTid = null, seatPick = null; // 自定义对阵排位弹窗：草稿签位 / 所属阶段 / 待交换格

  function sideEnsure() {
    var el = $('sideRail');
    if (!el) {
      el = document.createElement('aside');
      el.id = 'sideRail';
      el.className = 'side-rail';
      document.body.appendChild(el);
    }
    return el;
  }
  function applySideState() {
    var el = $('sideRail');
    if (!el) return;
    el.classList.toggle('open', !!sideOpen);
    var edge = el.querySelector('.sr-edge');
    if (edge) edge.setAttribute('aria-expanded', sideOpen ? 'true' : 'false');
  }
  function sideTeamName(t, id) {
    if (!id) return '待定';
    var ts = (t && t.teams) || [];
    for (var i = 0; i < ts.length; i++) if (ts[i].id === id) return ts[i].name;
    return '待定';
  }
  function sideStatusTxt(st) {
    return st.status === 'done' ? '已结束' : (st.status === 'active' ? '进行中' : '草稿');
  }
  function sideToolBtn(o) {
    return '<button class="sr-tool" data-act="' + o.act + '"' + (o.attrs || '') +
      ' title="' + esc(o.label) + '">' + UT.ic(o.icon) + '<span>' + esc(o.label) + '</span></button>';
  }
  function sideToolsGrid(tools) {
    return '<div class="sr-grid">' + tools.map(sideToolBtn).join('') + '</div>';
  }
  function sideScoreRow(t, st, m) {
    var sa = m.sa == null ? 0 : m.sa, sb = m.sb == null ? 0 : m.sb;
    return '<button class="sr-row" data-act="jump-match2" data-sid="' + st.id + '" data-mid="' + m.id +
      '" title="查看本场比分">' +
      '<span class="sr-t">' + esc(sideTeamName(t, m.t1)) + '</span>' +
      '<span class="sr-sc"><b class="' + (sa > sb ? 'w' : '') + '">' + sa + '</b><i>:</i><b class="' +
      (sb > sa ? 'w' : '') + '">' + sb + '</b></span>' +
      '<span class="sr-t r">' + esc(sideTeamName(t, m.t2)) + '</span></button>';
  }

  function sideStageBody(t, st) {
    var isV = !!(Store.isViewer && Store.isViewer());
    var all = st.matches || [];
    var pg = FT.progress(st);
    var ready = [], done = [], pendN = 0;
    all.forEach(function (m) {
      if (m.status === 'ready') ready.push(m);
      else if (m.status === 'done') done.push(m);
      else if (m.status === 'pending') pendN++;
    });
    var pct = pg.total ? Math.round(pg.done * 100 / pg.total) : 0;
    var html = '';

    html += '<section class="sr-sec"><div class="sr-st">本阶段进度</div>' +
      '<div class="sr-prog-top"><b>' + esc(st.name) + '</b><span>' + pg.done + ' / ' + pg.total + ' 场 · ' + pct + '%</span></div>' +
      '<div class="sr-bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="sr-chips"><span class="sr-chip ok">已完赛<b>' + pg.done + '</b></span>' +
      '<span class="sr-chip' + (ready.length ? ' hot' : '') + '">待录<b>' + ready.length + '</b></span>' +
      '<span class="sr-chip">待定<b>' + pendN + '</b></span></div></section>';

    html += '<section class="sr-sec"><div class="sr-st"><span>下一场</span></div>';
    if (ready.length) {
      var nm = ready[0];
      var inner = '<div class="sr-nl">第 ' + esc(String(nm.round)) + ' 轮' +
        (st.bo != null ? ' · ' + esc(fmtLabel(st)) : '') + '</div>' +
        '<div class="sr-nm">' + esc(sideTeamName(t, nm.t1)) + '<em>vs</em>' + esc(sideTeamName(t, nm.t2)) + '</div>';
      html += isV
        ? '<div class="sr-next">' + inner + '</div>'
        : '<button class="sr-next" data-act="side-score" data-sid="' + st.id + '" data-mid="' + nm.id + '" title="打开录分">' + inner + '</button>';
    } else if (st.status === 'done') {
      html += '<div class="sr-hint">本阶段已全部结束' + (done.length ? '，共完赛 ' + done.length + ' 场' : '') + '</div>';
    } else if (st.status === 'draft') {
      html += '<div class="sr-hint">阶段尚未开赛</div>';
    } else {
      html += '<div class="sr-hint">暂无待录场次' + (pendN ? '（还有 ' + pendN + ' 场待定）' : '') + '</div>';
    }
    html += '</section>';

    if (done.length) {
      html += '<section class="sr-sec"><div class="sr-st"><span>比分速览</span><span>最近结束</span></div><div class="sr-list">' +
        done.slice(-3).reverse().map(function (m) { return sideScoreRow(t, st, m); }).join('') +
        '</div></section>';
    }

    if (t && t.stages && t.stages.length > 1) {
      html += '<section class="sr-sec"><div class="sr-st"><span>阶段</span><span>' + t.stages.length + ' 个</span></div><div class="sr-stages">' +
        t.stages.map(function (s2) {
          var pg2 = FT.progress(s2);
          return '<button class="sr-stg' + (s2.id === st.id ? ' on' : '') + '" data-act="stage-open" data-sid="' + s2.id + '" title="切换到该阶段">' +
            '<span class="sr-dot"></span><span class="sr-stg-n">' + esc(s2.name) + '</span>' +
            '<span class="sr-stg-m">' + pg2.done + '/' + pg2.total + ' · ' + sideStatusTxt(s2) + '</span></button>';
        }).join('') + '</div></section>';
    }

    var tools = [];
    if (repDone(st).length) tools.push({ act: 'rep-open', attrs: ' data-scope="stage"', icon: 'chart', label: '本阶段战报' });
    tools.push({ act: 'script-open', icon: 'pencil', label: '战报/解说稿' });
    tools.push({ act: 'progress-open', icon: 'target', label: '赛程进度环' });
    if (st.status !== 'draft') tools.push({ act: 'audit-open', icon: 'stethoscope', label: '赛制体检' });
    if (!isV && st.status !== 'draft' && ready.length) tools.push({ act: 'batch-open', icon: 'download', label: '批量录分' });
    if (typeof LiveShare !== 'undefined' && LiveShare.active && LiveShare.active()) tools.push({ act: 'guess-open', icon: 'sparkles', label: '观众竞猜' });
    tools.push({ act: 'cast-open', icon: 'tv', label: '解说大屏' });
    tools.push({ act: 'brlayout-open', icon: 'folder', label: '对阵图布局' });
    if (!isV && st.status === 'done') tools.push({ act: 'stage-seal', icon: st.sealed ? 'unlock' : 'lock', label: st.sealed ? '解封阶段' : '封存阶段' });
    tools.push({ act: 'pack-export', icon: 'package', label: '导出赛制包' });
    if (!isV) tools.push({ act: 'pack-apply-open', icon: 'download', label: '套用赛制包' });
    tools.push({ act: 'keys-open', icon: 'keyboard', label: '快捷键' });
    if (!isV) tools.push({ act: 'snaps-open', icon: 'clock', label: '本地快照' });
    html += '<section class="sr-sec"><div class="sr-st"><span>工具</span><span>原「⋯ 更多」</span></div>' +
      sideToolsGrid(tools) + '</section>';
    return html;
  }

  function sideTourBody(t) {
    var isV = !!(Store.isViewer && Store.isViewer());
    var stages = t.stages || [];
    var doneN = 0, totalN = 0, pendN = 0, ready = [], done = [];
    stages.forEach(function (s2) {
      var pg = FT.progress(s2);
      doneN += pg.done; totalN += pg.total;
      (s2.matches || []).forEach(function (m) {
        if (m.status === 'ready') ready.push({ st: s2, m: m });
        else if (m.status === 'done') done.push({ st: s2, m: m });
        else if (m.status === 'pending') pendN++;
      });
    });
    var pct = totalN ? Math.round(doneN * 100 / totalN) : 0;
    var html = '';

    html += '<section class="sr-sec"><div class="sr-st">赛事进度</div>' +
      '<div class="sr-prog-top"><b>' + stages.length + ' 个阶段</b><span>' + doneN + ' / ' + totalN + ' 场 · ' + pct + '%</span></div>' +
      '<div class="sr-bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="sr-chips"><span class="sr-chip ok">已完赛<b>' + doneN + '</b></span>' +
      '<span class="sr-chip' + (ready.length ? ' hot' : '') + '">待录<b>' + ready.length + '</b></span>' +
      '<span class="sr-chip">待定<b>' + pendN + '</b></span></div></section>';

    if (ready.length) {
      var nx = ready[0];
      var inner = '<div class="sr-nl">' + esc(nx.st.name) + ' · 第 ' + esc(String(nx.m.round)) + ' 轮</div>' +
        '<div class="sr-nm">' + esc(sideTeamName(t, nx.m.t1)) + '<em>vs</em>' + esc(sideTeamName(t, nx.m.t2)) + '</div>';
      html += '<section class="sr-sec"><div class="sr-st"><span>下一场</span></div>' +
        (isV
          ? '<div class="sr-next">' + inner + '</div>'
          : '<button class="sr-next" data-act="side-score" data-sid="' + nx.st.id + '" data-mid="' + nx.m.id + '" title="打开录分">' + inner + '</button>') +
        '</section>';
    }

    if (done.length) {
      html += '<section class="sr-sec"><div class="sr-st"><span>比分速览</span><span>最近结束</span></div><div class="sr-list">' +
        done.slice(-3).reverse().map(function (x) {
          return sideScoreRow(t, x.st, x.m);
        }).join('') + '</div></section>';
    }

    if (stages.length) {
      html += '<section class="sr-sec"><div class="sr-st"><span>阶段</span><span>' + stages.length + ' 个</span></div><div class="sr-stages">' +
        stages.map(function (s2) {
          var pg2 = FT.progress(s2);
          return '<button class="sr-stg" data-act="stage-open" data-sid="' + s2.id + '" title="打开该阶段">' +
            '<span class="sr-dot"></span><span class="sr-stg-n">' + esc(s2.name) + '</span>' +
            '<span class="sr-stg-m">' + pg2.done + '/' + pg2.total + ' · ' + sideStatusTxt(s2) + '</span></button>';
        }).join('') + '</div></section>';
    }

    var tools = [];
    if (stages.some(function (s2) { return repDone(s2).length > 0; })) tools.push({ act: 'rep-open', attrs: ' data-scope="tour"', icon: 'chart', label: '全赛事战报' });
    tools.push({ act: 'script-open', icon: 'pencil', label: '战报/解说稿' });
    if (stages.length) tools.push({ act: 'flow-open', icon: 'trend', label: '晋级编排' });
    if (stages.some(function (s2) { return s2.status === 'done'; })) tools.push({ act: 'road-open', icon: 'trophy', label: '冠军之路' });
    if ((t.teams || []).length) tools.push({ act: 'poster-open', icon: 'image', label: '总结海报' });
    if (stages.length) tools.push({ act: 'cast-open', icon: 'tv', label: '解说大屏' });
    tools.push({ act: 'pack-export', icon: 'package', label: '导出赛制包' });
    if (!isV) tools.push({ act: 'pack-apply-open', icon: 'download', label: '套用赛制包' });
    if (!isV) tools.push({ act: 'lg-bind', icon: 'shield', label: '联赛归属' });
    tools.push({ act: 'keys-open', icon: 'keyboard', label: '快捷键' });
    if (!isV) tools.push({ act: 'snaps-open', icon: 'clock', label: '本地快照' });
    html += '<section class="sr-sec"><div class="sr-st"><span>工具</span><span>原「⋯ 更多」</span></div>' +
      sideToolsGrid(tools) + '</section>';
    return html;
  }

  function sideGlobalBody() {
    var isV = !!(Store.isViewer && Store.isViewer());
    var all = Store.list().filter(function (t2) { return !t2.archived; });
    var doneT = 0, runT = 0, items = [];
    all.forEach(function (t2) {
      var stages = t2.stages || [];
      var d = 0, tt = 0;
      stages.forEach(function (s2) { var pg = FT.progress(s2); d += pg.done; tt += pg.total; });
      var fin = stages.length > 0 && stages.every(function (s2) { return s2.status === 'done'; });
      if (fin) doneT++;
      else { runT++; if (stages.length) items.push({ t: t2, d: d, tt: tt }); }
    });
    var html = '<section class="sr-sec"><div class="sr-st">数据概览</div>' +
      '<div class="sr-chips"><span class="sr-chip">全部赛事<b>' + all.length + '</b></span>' +
      '<span class="sr-chip' + (runT ? ' hot' : '') + '">进行中<b>' + runT + '</b></span>' +
      '<span class="sr-chip ok">已完赛<b>' + doneT + '</b></span></div></section>';

    if (items.length) {
      html += '<section class="sr-sec"><div class="sr-st"><span>进行中的赛事</span><span>最多 3 项</span></div><div class="sr-list">' +
        items.slice(0, 3).map(function (it) {
          var p = it.tt ? Math.round(it.d * 100 / it.tt) : 0;
          return '<button class="sr-trow" data-act="open-t" data-id="' + it.t.id + '" title="打开赛事">' +
            '<span class="sr-trow-n">' + esc(it.t.name) + '</span>' +
            '<span class="sr-trow-m">' + it.d + '/' + it.tt + ' 场</span>' +
            '<span class="sr-minibar"><i style="width:' + p + '%"></i></span></button>';
        }).join('') + '</div></section>';
    }

    html += '<section class="sr-sec"><div class="sr-st">快捷入口</div>' + sideToolsGrid([
      { act: 'side-board', attrs: ' data-v="season"', icon: 'trophy', label: '赛季积分榜' },
      { act: 'side-board', attrs: ' data-v="data"', icon: 'chart', label: '数据中心' },
      { act: 'side-board', attrs: ' data-v="league"', icon: 'shield', label: '联赛' },
      { act: 'nav-about', icon: 'clipboard', label: '关于与日志' }
    ]) + '</section>';

    var tools = [];
    tools.push({ act: 'prize-board-open', icon: 'coins', label: '奖金榜' });
    tools.push({ act: 'chart-open', icon: 'chart', label: '数据看板' });
    tools.push({ act: 'lab-open', icon: 'dice', label: '赛制实验室' });
    if (!isV) tools.push({ act: 'app-settings', icon: 'settings', label: '全局设置' });
    tools.push({ act: 'keys-open', icon: 'keyboard', label: '快捷键' });
    if (!isV) tools.push({ act: 'snaps-open', icon: 'clock', label: '本地快照' });
    html += '<section class="sr-sec"><div class="sr-st">工具</div>' + sideToolsGrid(tools) + '</section>';
    return html;
  }

  /* 侧栏「高亮队伍」区（V1.1.42）：已高亮列表（可单个移除 / 点队名看生涯）+ 一键开关显示；所有视图通用 */
  function sideHlBody() {
    var list = hlList();
    if (!list.length) return '';
    var on = uiPrefs.hlOn !== 0;
    var rows = list.map(function (n) {
      return '<div class="sr-hl-row' + (on ? '' : ' off') + '"><span class="sr-hl-dot"></span>' +
        '<span class="sr-hl-n" data-act="team-name" data-name="' + esc(n) + '" title="点击打开该队生涯卡">' + esc(n) + '</span>' +
        '<button class="sr-hl-x" data-act="hl-remove" data-name="' + esc(n) + '" title="取消高亮该队伍">✕</button></div>';
    }).join('');
    return '<section class="sr-sec"><div class="sr-st"><span>高亮队伍</span><span>' + list.length + ' / 4</span></div>' +
      '<div class="sr-hl-list">' + rows + '</div>' +
      '<button class="sr-hl-tog' + (on ? ' on' : '') + '" data-act="hl-toggle" title="一键开启/关闭所有高亮显示（不影响已选队伍）">' +
      (on ? '◉ 关闭高亮显示' : '◌ 开启高亮显示') + '</button></section>';
  }

  function renderSide(r) {
    var el = sideEnsure();
    var show = !!(r && (r.view === 'list' || r.view === 'tour' || r.view === 'stage' || r.view === 'board'));
    if (!show) {
      el.hidden = true;
      el.innerHTML = '';
      sideOpen = false;
      return;
    }
    el.hidden = false;
    var title = '赛事侧栏', sub = '全局入口与工具', body = '';
    if (r.view === 'stage') {
      title = r.t.name; sub = r.st.name + ' · 进度与工具';
      body = sideStageBody(r.t, r.st);
    } else if (r.view === 'tour') {
      title = r.t.name; sub = '赛事总览 · 进度与工具';
      body = sideTourBody(r.t);
    } else {
      body = sideGlobalBody();
    }
    body += sideHlBody(); // 高亮队伍（V1.1.42）：所有视图的侧栏都带开关区
    el.innerHTML =
      '<div class="sr-mask" data-act="side-close"></div>' +
      '<button class="sr-edge" data-act="side-toggle" aria-label="打开侧栏" aria-expanded="' + (sideOpen ? 'true' : 'false') +
      '" title="侧栏：进度、比分与工具">' + UT.ic('clipboard') + '<span class="sr-edge-txt">工具</span></button>' +
      '<div class="sr-panel" role="dialog" aria-label="侧栏">' +
        '<div class="sr-head"><div class="sr-ht"><h3>' + esc(title) + '</h3><div class="sr-sub">' + esc(sub) + '</div></div>' +
        '<button class="sr-x" data-act="side-close" aria-label="收起侧栏" title="收起（Esc）">' + UT.ic('plus') + '</button></div>' +
        '<div class="sr-body">' + body +
        '<div class="sr-note">侧栏只放低频只读内容与扩展工具；录分、晋级与主操作仍留在主界面。</div>' +
        '</div>' +
      '</div>';
    el.classList.toggle('open', !!sideOpen);
  }

  function render() {
    if (!app) return;
    var r = parseRoute();
    CT = r.t || null; CS = r.st || null;
    applyThemePref(); // 赛事级配色覆盖全局（ct.theme/bg/themeCustom/bgCustom）
    var scrollMem = lastRouteKey === location.hash ? captureScrolls() : null;
    if (lastRouteKey !== location.hash) {
      lastRouteKey = location.hash;
      showRankCfg = false; _blocks = []; scoreDraft = null; swapAnchor = null; showStageCfg = false;
      viewRound = null; viewRoundP2 = null; viewGroup = null; showPreview = false; showStats = false; showTrend = false; showOverview = false;
      showBoardCfg = false;
      showSim = false; simData = null; showProb = false; probData = null; // 换路由复位模拟/概率榜
      showArchived = false;
      showBlocks = {};
      sideOpen = false; // 换路由自动收起侧栏
    }
    lastBracketDraw = null;
    previewPV = null; previewOrg = null; // 每次渲染先清，draftBody 需要时再设
    if (r.view === 'list') app.innerHTML = viewList();
    else if (r.view === 'about') app.innerHTML = viewAbout();
    else if (r.view === 'board') app.innerHTML = viewBoard();
    else if (r.view === 'cast') app.innerHTML = viewCast(r.t);
    else if (r.view === 'tour') app.innerHTML = viewTour(r.t);
    else app.innerHTML = viewStage(r.t, r.st);
    var sb = shareBanner();
    if (sb) app.innerHTML = sb + app.innerHTML;
    applyBrLayoutPref();
    if (r.view === 'stage' && (r.st.type === 'single' || r.st.type === 'double' || r.st.type === 'triple' || r.st.type === 'quad' || r.st.type === 'ladder' || r.st.type === 'king' || r.st.type === 'crossover' || r.st.type === 'bridge')) {
      // crossover：第二阶段对阵图与淘汰赛同管线（crossBody→bracketPanel），漏掉则 brwrap 绝对定位不生效→整块 0 高空白
      drawBrackets(r.t, previewPV || r.st); // 预览开启时按克隆阶段布局
      drawExConnects(previewPV || r.st);    // 精确赛区（.exrounds）结构连线，随渲染同批绘制
    }
    if (r.view === 'stage' && showSim && simData) {
      // 模拟面板只读：屏蔽克隆场次上的录分入口，防止误改真实数据
      var simP = app.querySelector('.simpanel');
      if (simP) Array.prototype.forEach.call(simP.querySelectorAll('[data-act="score"]'),
        function (b) { b.removeAttribute('data-act'); });
    }
    // 滚动恢复必须放在 drawBrackets 之后（V1.0.6.94 修「录分后回跳左端」）：
    // 定位未完成时容器 scrollWidth 尚未撑开，先恢复会被浏览器钳回 0，随后撑开就停在最左。
    restoreScrolls(scrollMem);
    if (scrollMem && scrollMem.els.length) {
      requestAnimationFrame(function () { restoreScrolls(scrollMem); }); // 布局稳定后再补一次（幂等）
    }
    renderSide(r);
  }

  /* ================= 赛事列表 ================= */
  /* ================= 关于 / 更新日志 ================= */
  var CHANGELOG = [
    { v: 'Beta V1.1.41.13', date: '2027-01-03', cur: true, items: [
      '小组赛（循环赛 / 瑞士轮 / 特殊瑞士轮）的比赛编号进一步缩小并降低对比度，不再抢比分与队名；淘汰赛编号保持原样',
      '弹窗顶部标题栏改为与底部对称的渐变模糊柔光玻璃：越靠顶部越模糊、向下渐隐融入正文，长内容可滚动到标题下方而不被遮挡',
      '淘汰赛轮次命名扩展：胜者组 / 败者组 / 一败组 / 二败组 / 三败组及分级挑战赛，只要不是该组第一轮，倒数第三轮称「1/4决赛」、倒数第二轮称「半决赛」、末轮称「决赛」（如「一败组1/4决赛」「三败组半决赛」）；不使用「1/8决赛」，更早轮次仍为「第 N 轮」'
    ] },
    { v: 'Beta V1.1.39.12', date: '2027-01-03', items: [
      '实验室自定义赛制增强（均为二级入口，主页零新增按钮）：新增「标准双败 vs 自定义入口」对比模拟、等待位/掉落泳道图、败者掉落顺序（顺位/逆序/按种子）、相邻种子深度加轮预设、规则体检（轮空均衡/重复相遇/等待位强度/场次偏少）',
      '自定义淘汰赛优化：生成前对阵树只读预览、槽位模板跨赛事复用、校验增强（重复首轮对位/超槽位上限）、启用实验室自动打破自定义排位且双向互斥、多组与后续已开赛阶段边界保护、配置变更写入协作操作日志与诊断摘要',
      '「显示分享进程（反馈bug）」诊断摘要还原实验室入口槽位与掉落顺序，便于快速复现问题',
      '修复鼠标点击输入框出现橙色描边的问题（调整键盘焦点环配色并去掉输入框/下拉外描边，保留蓝色聚焦边框）',
      '弹窗底部渐变模糊托层压暗去泛白，同步下调确定/取消胶囊的白描边与内层高光'
    ] },
    { v: 'Beta V1.1.28.7', date: '2027-01-02', items: [
      '新增「协作录分」（局域网 / 跨网）：房主在「共享」弹窗开启后生成独立 6 位协作码与录分员链接；录分员只能录分、不写本机库，场次锁（25 秒过期）与 baseRev 版本校验防冲突；房主可查看在线录分员、强制解锁、重置协作码，40 笔操作日志支持一键回滚',
      '新增「显示分享进程（反馈bug）」诊断包（共享弹窗与「⋯ 更多」两处入口）：当前单赛事数据 + 所在路由/阶段/进度 + 最近操作日志 + 全局界面设置 + 浏览器环境，自动剔除共享码/协作码；支持复制文本与下载 JSON，拖入「导入」即识别并直达现场',
      '修复「冠军之路」「战报」「赛制体检」纯文本里混入内联 SVG 导致显示 <svg> 源码的问题（冠军节点奖杯单独渲染，其余名次与爆冷行恢复正常文本）',
      '生涯概况里点击赛事名可直接跳转到该赛事的最终阶段或当时最后阶段',
      '新增「赛制实验室」（二级入口，统一标注「暂为实验室功能，如有bug请向作者汇报」）：开启时自动克隆一份当前赛事并按普通正式赛事计分与统计；单败/双败/三败/四败阶段设置内可开启「实验室自定义入口」，拖拽或下拉编排 WB/LB 入口与决赛等待位；单组循环赛可开启「实验室指定加轮」，只允许按基础单循环积分榜的相邻种子（1v2、2v3…）加赛且照常计入积分榜',
      '「复活赛 / 外卡池」从独立赛制迁到「阶段类型」：赛制可选单败/双败/三败/四败/循环/瑞士/特殊瑞士/全员排定/分级挑战/擂台，旧赛事数据自动迁移无损；交叉淘汰赛完成新赛制组合对拍核验并补互斥守卫',
      '弹窗「确定 / 取消」改为独立柔光玻璃胶囊（确定带主题色柔光、取消中性玻璃，参照斗地主顶栏），原底部栏改为越靠底部越模糊、向上渐隐融入背景的渐变模糊托层，长内容底部留安全区不遮挡'
    ] },
    { v: 'Beta V1.1.19.1', date: '2027-01-02', items: [
      '新增左侧栏：左缘「工具」竖条点击向内滑出柔光玻璃面板（全高覆盖顶栏），点遮罩 / Esc / 关闭按钮收起，触屏左缘右滑开、左滑关，换路由自动收起',
      '侧栏内容随页面切换：阶段页=本阶段进度条与计数、下一场（点击直达录分）、最近 3 场比分速览（点开明细）、阶段跳转与工具区（战报/进度环/赛制体检/批量录分/竞猜/解说大屏/布局/封存/赛制包/快捷键/快照）；赛事页=赛事总进度、下一场、比分速览、阶段列表与工具（全赛事战报/冠军之路/海报/解说/赛制包/联赛归属/快捷键/快照）；首页与看板=数据概览、进行中赛事（最多 3 项带进度条）、快捷入口（赛季积分榜/数据中心/联赛/关于）与工具；关于页与解说大屏隐藏侧栏',
      '侧栏只做聚合不改旧入口：原「⋯ 更多」菜单保留；只读观众可用侧栏但仅见只读工具、下一场为静态展示；跨阶段打开录分补封存拦截',
      '修复首页赛事卡片按键溢出：卡片内「打开/复制/归档/导出/删除」改为等分铺满并允许换行，300~360px 窄卡片不再挤出边界'
    ] },
    { v: 'Beta V1.1.18.2', date: '2027-01-02', items: [
      '界面去 AI 味优化（按 de-ai-ui 规范）：全站装饰性 Emoji 清零，统一替换为内联线性矢量图标（stroke 1.5、单色 currentColor、随文字颜色变化）；提示/战报/更新日志/下拉选项等纯文本处直接去除 Emoji 与感叹号',
      '排版与数字：字体栈改为现代无衬线（Inter / MiSans / PingFang SC / Noto Sans SC 等回退），全部表格、比分、积分、名次启用等宽数字（tabular-nums）纵向对齐',
      '间距与圆角：统一 8px 间距节奏（顶栏 16×24、页面 24、面板 16×20、按钮 8×16、列表行 8×12）；圆角阶梯统一（面板/卡片 14px、按钮/输入框 8px、小徽章 6px）',
      '视觉降噪：主按钮改为主题纯色（去掉渐变）、去掉 Logo 发光阴影、控件描边弱化、当前版本日志卡去光晕；新增键盘焦点环（focus-visible）。主题色 / 背景预设 / 自定义取色 / 柔光玻璃透度等功能保持不变'
    ] },
    { v: 'Beta V1.1.18.1', date: '2027-01-02', items: [
      '新增「跨赛事升降级联赛」：赛事库 db.leagues 存联赛→赛季→级别→队伍名单，随整库导出/导入/合并、自动快照、多开同步一起走（单赛事导出不含）',
      '赛事页「⋯ 更多」新增「联赛归属」：把赛事标记到某联赛的某赛季某级别（可取消）；赛事最后阶段结束后按「最终总榜名次」计入该级别积分榜，积分沿用赛季积分榜 1~16 名映射',
      '二级页新增第三 Tab「联赛」（与赛季积分榜/数据中心并列），首页赛事总览条加「联赛」入口：新建联赛（2~4 个级别、名称可改）、各级别积分榜（升级区/降级区着色，标注归属赛事与已完赛状态）、编辑名单（每行一队、自动去重）',
      '赛季结算：点「结算赛季并生成下一赛季」先预览升降名单与下赛季名单再确认——每级默认升 1 降 1、名额可选 1/2/3，下级前 N 升入上级、上级末 N 降入下级（双方各至少留 1 队、中间级不重叠）；旧赛季封存为只读并记录赛季总冠军（最高级别积分第一），自动生成下一赛季'
    ] },
    { v: 'Beta V1.1.17.1', date: '2027-01-01', items: [
      '新增独立赛制「⌗ 全员名次排定赛」：开赛前可选主干单败/双败，每轮淘汰队按轮次进入「名次桥」分档排位，档内小型淘汰树递归定出具体名次，打完直接产出完整 1~N 名（不用手工建附加赛）',
      '新增独立赛制「复活赛 / 外卡池」：可跨多个已完成阶段勾选名次段汇总淘汰队（去重），赛制可选单败/循环/全员名次排定，结束后前 N 名胜者挤占目标草稿阶段常规末位门票（总数不变、只回插一次）；与现有附加赛阶段、LCQ 大阶段完全独立',
      '新增「海选漏斗」新建赛事模板：填报名队数与正赛队数（可选正赛赛制），自动递归生成海选→入围→正赛阶段链与 perGroupTopN / topN 配额，带实时预览；模板库同步补「全员名次排定赛」',
      '分组阶段新增「自动编织跨组附加赛」可选开关（默认关）：默认相邻组交叉（2 组 A2 vs B3、B2 vs A3），也支持自定义对位串；组完赛后由符号席位自动填队，独立赛区录分，胜者不改原有晋级名额',
      '新增「解说 / 导播大屏」只读大字视图（#/cast/<赛事ID>）：焦点场次大比分 + 下一场/近期场次 + 实时战绩榜，二级菜单入口，无任何录分按钮',
      '新增「跨赛事数据中心」（#/board 二级页切换）：跨赛事总榜（场次/胜率/冠军/最佳名次）支持筛选排序与 CSV 导出，另有队伍交手矩阵 H2H',
      '新增「赛制包」：导出阶段结构 + 来源配额 + 规则 JSON（不含队伍与比分），全局设置内可一键套用到当前赛事（自动留快照）',
      '导入精细化：整库导入可选「整库覆盖 / 仅新增不覆盖同名赛事 / 只导入全局界面设置」，并修复旧备份缺 v:1 时重载被清空的问题',
      '阶段结束后结果区新增「晋级变化」（入阶段种子→名次升降表，一键复制）、「复制队名」扩展与「封存/解封阶段」（已结束阶段锁为只读）；赛事页队伍面板新增「批量改名」（查找替换/前后缀增删、预览与防重名）',
      '存在已结束的最终阶段时，赛事页队伍入口锁定：禁止添加队伍与 ↑↓ 切换全局种子顺位'
    ] },
    { v: 'Beta V1.1.13.59', date: '2027-01-01', items: [
      '修复非最终阶段「最终结果」队名显示过大/发黄的问题（此前海报功能引入了同名 .pname 全局样式，误将结果名单队名放大到 28px）：海报类改名 .poster-pname，结果名单恢复白色小字（前三 15px / 其余 13px）',
      '赛事页队伍入口锁定：存在已结束的最终阶段后，禁止添加队伍（单个/批量）与 ↑↓ 切换全局种子顺位，并给出锁定提示；未完赛赛事行为不变',
      '每个阶段结束后的队伍排名区新增「复制队名」小选项：按当前名次顺序复制全部队名，可勾选数字排名序号、每行一个队伍名，不换行时可选逗号/顿号/空格分隔，带实时预览；最终阶段总排名同样提供'
    ] },
    { v: 'Beta V1.1.12.57', date: '2027-01-01', items: [
      '整库导出/导入现在连同全局界面设置一起备份与恢复：导出 JSON 新增 uiPrefs（主题色、背景色、自定义色、玻璃透度、布局、配色分享码等），整库导入与自动快照恢复后即时生效；单赛事导出保持不变，旧版备份无全局设置时不覆盖本机设置',
      '顶栏改为与页面背景无缝过渡的整块柔光玻璃：透明无底边线，由 ::before 承载自上而下渐隐的主题色渐变与 28px 背景模糊（向下多延伸 14px 柔化衔接），标题加深色文字阴影保证可读，保留原有按钮与图标样式；不支持背景模糊时回退为深色渐隐'
    ] },
    { v: 'Beta V1.1.12.56', date: '2026-12-30', items: [
      '左上角 ◉ 图标与「赛事模拟器」标题改为可点击，一键回到本项目首页 #/（不会跳到项目合集目录）；关于/赛事/阶段页也补上同一入口，原有「← 列表 / ← 赛事」按钮保留',
      '柔光玻璃扩展到内容面板、赛事卡片、首页折叠抽屉与共享横幅：透度随设置滑杆联动，不透明度比顶栏高 12%（默认 80%）保证文字清晰，原有主题色与背景搭配不变；对阵卡片与比分仍保持实心',
      '对阵图新增三种布局样式（经典树状 / 横向阶梯 / 紧凑卡片流，全局设置与阶段页「⋯ 更多」可切换）；阶段页「⋯ 更多」新增只读「赛程进度环」与「快捷键说明」',
      '页面级快捷键补全：N 打开下一场待录比赛（与快速录分同序）、Ctrl+Z 撤销最近一笔记分、? 查看说明；录分弹窗新增隐蔽「⇄ 对调比分」，草稿队伍列表新增「⇄」一键互换种子位次',
      '导入覆盖 / 清空数据 / 重置赛程 / 删除赛事前自动本地快照留档（最多 5 份），可从全局设置或二级菜单一键回退；全局设置新增「配色分享码」（SM1.… 短码，仅含主题/背景/自定义色/玻璃透度）',
      '擂台赛新增可选「守擂 + 败者组复活」开关（默认关=经典擂台赛逐字节不变）：开后默认累计 2 败出局（跟随「累计败场淘汰」），胜者组首败掉入败者组，胜者组连胜达标直接锁定名次；否则胜者组打完后败者组按掉落先后/种子序决出败者组冠军，向擂主发起一次单场复活挑战，赢家成为新擂主并延续连胜，每锁一名次后重置进入下一轮；实时战绩榜显示所在组与败者组队列',
      '精确排名赛区改为自适应列宽：少量名次战不再出现横向滚动条，多列时在手机宽度下自动收窄一屏展示，仅当列数确实过多才滑动；录分按钮移至场次盒下方居中，不横向外伸挤占列宽'
    ] },
    { v: 'Beta V1.1.9.41', date: '2026-12-30', items: [
      '新增「赛事共享」：赛事页/阶段页「共享」生成 6 位共享码，支持「仅局域网」与「跨网络（加密）」两种模式，观众实时跟随赛程与积分榜变化，可导出 PNG/复制报告，严格只读不能录分或改设置',
      '局域网共享支持每个用户独立开启：共享弹窗提供「下载局域网启动包（zip）」，解压双击 bat 即在本机起服务（端口 8765~8775 自动避让），同一网络任意设备打开只读链接即可观看；赛事数据不出本机网络',
      '跨网络共享沿用斗地主 MQTT over WSS + AES-GCM 加密思路（共享码派生密钥，国内/海外节点自动切换），单条明文上限约 700KB（对应 EMQX 1MB 报文上限），超限时提示改用局域网',
      '修复设置弹窗底部「完成/取消」按钮栏左右未铺满弹窗边框的问题，按钮栏分隔线与底色贯通至弹窗两侧',
      '二级菜单扩展（不占主界面）： 批量表格录分（阶段页「⋯ 更多」，支持 3:1 / 队名对局 / CSV 粘贴并逐行校验）； 赛事总结海报（赛事页「⋯ 更多」，冠军/前三/赛制/场次/奖金池一图导出 PNG）； 双档案对比（全局设置内，任选两份 JSON 逐场比分、队伍与阶段差异）； 观众竞猜（共享开启时阶段页「⋯ 更多」，预测走共享通道不写赛事数据，房主端汇总支持率与命中榜）',
      '草稿小组分配新增「随机抽签码」可选开关（默认留空=原有抽签/蛇形行为逐字节不变）；填码后按码确定性随机分组、同码同队伍结果可复现'
    ] },
    { v: 'Beta V1.1.6.30', date: '2026-12-30', items: [
      '修复设置弹窗底部「完成/取消」按钮栏透出下方文字的 UI 问题：按钮栏改为实心并加上顶部分隔线与阴影，作为窗口干净结尾',
      '柔光玻璃更通透：默认透度由 82~86% 降到 68%（模糊同步增强），并在全局设置新增「柔光玻璃透度」滑杆（50~100，50=最透、100=实心），顶栏与设置弹窗同步生效并持久化',
      '修复设置弹窗底部「完成/取消」按钮栏在手机端浮于滚动内容上方的问题：改为标题/内容/按钮三段 flex 布局，按钮下方不再出现设置项',
      '关于页「联系我」下方新增「我的其他项目」链接，直达项目总首页 https://xiaoyan23.github.io/'
    ] },
    { v: 'Beta V1.1.6.19', date: '2026-12-30', items: [
      '「擂台连胜赛」更名「擂台赛」，并新增「精确排名」开关与「前2/前3/前4/前6/全部名次」下拉：沿用同一套夺冠条件与全程累计战绩，冠军锁定后由未锁定队伍中战绩最高者接任擂主继续挑战，谁先达标即锁定下一名次；已锁定名次完全固定，不再随后续变化',
      '擂台赛全新界面：顶部固定擂主卡（战绩 + 进度条 + 距下一名次/夺冠还差多少胜、连胜等）、左侧竖向对战轨迹（擂主更替 标记、原录分按钮照常可用）、右侧实时战绩榜与挑战队列；开启累计败场淘汰后，已淘汰队伍锁定榜单末尾、越早淘汰排越后；实时榜同步渲染晋级线/晋级绿/淘汰红',
      '顶栏与设置弹窗改为柔光玻璃样式（半透明 + 模糊，随主题/背景预设自适应，文字保持高对比可读）',
      '擂台赛多阶段链路复查与加固：第一阶段→擂台赛→第三阶段（前三晋级）来源、名次、预览、导出导入全部同源一致；补齐擂台赛 What-if 模拟/蒙特卡洛的渐进补场、实时战绩榜晋级线着色、perGroup 来源防御提示'
    ] },
    { v: 'Beta V1.1.5.17', date: '2026-12-30', items: [
      '新增「擂台赛」（♛）：1 号种子坐擂、2..N 按种子排队挑战，胜者坐擂/连任、败者回队尾，禁平局；草稿设置提供 7 个可任意勾选的夺冠条件（先达 N 胜 / 先达 N 连胜 / 击败所有挑战者 / 击败 N 支不同队伍 / 连续守擂 N 场 / 领先第二名 N 胜 / 累计盘分达 N）与 ↑↓ 自定义判定顺序，同时满足时按自定义排序取第一条；可选累计 N 败直接淘汰；名次 = 冠军第 1，其余按胜场→大分→小分→种子；赛程预览、对阵图、分享导出、导入校验全接入',
      '全局设置新增「自定义主题色 / 自定义背景色」取色器（自动派生按钮/高光与深色面板配色，一键恢复预设），赛事页新增「配色」支持单赛事独立配色（随赛事 JSON 导出/导入，打开其它赛事自动切回）；PNG 分享导出同步当前自定义变量',
      '首页新增整库备份提醒：从未导出或距上次整库导出超过 7 天时显示可忽略横幅，含「立即导出整库」与「稍后再说」，导出时间存独立本机键不影响赛事数据',
      '阶段页「⋯ 更多」新增「赛制体检」（只读）：队伍/场次/来源引用/自交手/比分合法性/轮次倒挂/重复交手/阶段状态与名次表核对，擂台赛与分半区、交叉淘汰赛专项检查，支持一键复制；首页不露出',
      '导入前核对：整库 JSON 覆盖且存在赛事/逐场比分差异时，先弹出逐场比分变化与增删赛事清单，确认后才覆盖；单赛事导入（追加新赛事）与无差异导入保持原直接完成',
      '新增「跨阶段避免重逢」开关（默认关=旧版逐字节不变）：瑞士轮/特殊瑞士轮配对纳入此前阶段已交手对手；交叉淘汰赛覆盖阶段一历史，阶段二签位在交叉序精神下最小化调整以避开首轮重逢'
    ] },
    { v: 'Beta V1.1.3.13', date: '2026-12-30', items: [
      '品牌更名：页面标题、页头、关于页与示例文案统一去掉「OW」，仅保留「赛事模拟器」；本地存储键、目录与线上地址不变，历史数据不受影响',
      '全局设置新增「主题色」（10 种：守望橙/冰晶蓝/星云紫/翡翠绿/赤焰红/樱花粉/极光青/青柠绿/鎏金黄/冷银灰）与「背景色」（8 种深色系：深空蓝/午夜黑/暗夜紫/墨绿夜/深海青/暖炭棕/暗红夜/石墨灰），自由组合并持久化到本机；PNG 分享导出同步当前配色；语义红绿蓝保持不变',
      '修复分级挑战赛「分半区」奇数队 1、2 号种子不对齐：短半区挑战链整体上移，使 1 号与 2 号种子同轮平行、再进半区顶决战（7 队：r0=6×7，r1=3×5 与 4×6/7胜者，r2=1号 与 2号，r3=决赛）；轮空口径同步（7 队轮空=1~5 名），双败掉落按真实轮次升序收拢；偶数队与关闭分半区逐字节不变'
    ] },
    { v: 'Beta V1.0.28.264', date: '2026-12-15', items: [
      '新增四败淘汰赛（Ⅳ）全链路：三败组接二败组掉落——1/3档入口=二败组第1/2轮败者跨半区交叉、2的幂=同轮败者互配，级联入场两档均半区对调（防同对两轮再战），Σlb3=二败组真实败者数−1；终局挑战链三场=二败组决赛胜者×三败冠军（挑战者决赛）→一败组冠军（败决）→胜者组冠军（总决赛），lb3 负方按轮次落位名次；四条主泳道+挑战链渲染、手动轮空/种子分池/入场方式/lbSplit/赛程预览面板、精确排名名次批次、提前出线跳过、审计矩阵与导出导入全部接入',
      '四败三主体独立特权：qf1/qf2/qf3 分别挂二败组决赛胜者、一败组决赛胜者、胜者组决赛胜者的擂主侧——「多一条生命」=定长两场制（擂主1胜/挑战者2胜）、「1:0起步」让1~3分走既有录分通路，三组键互不影响、默认全关与旧赛事逐字节一致，让分后平局引擎层与录分弹窗双重拒绝',
      '四败公平性审计（183 组合全尺寸扫描）：级联与入口换半区零漏换（其余归因无半区划分/规模不等的结构必然）、lb3 内零重逢与≤2轮零近重逢；入口配对优先级定稿「零重逢 > 交手链 > 跨半」——存在零交手完美配对时必取（Kuhn 择优），三败可避免入口重逢10行13对全部消除且零回归，四败入口史重逢17→14（余为小尺寸结构强制）',
      '分级挑战赛新增「分半区」开关：1、2号种子分居两半区顶端，3号起对折分配逐层向上（6队=(3×6)→1、(4×5)→2；8队底4对折经3/4至1/2；奇数多一场恒在2号半区）；与既有双败开关同开时败者组同样两半区、胜者组掉落逐轮交替换半区（第1轮换、第2轮原地、第3轮换…），无队伍再掉落后合并半区进半决赛与决赛；关=逐字节',
      '单败/双败/三败新增「赛前入围赛」开关（含受挑战签位数 k，默认=全部）：目标队数 T=向下就近（2的幂 ∪ 1/3档{3,6,12,24,48}，绝不向上），need=N−T 场决出——k=need=底2need队对折填尾部签位，k<need=底部 need−k+1 支挑战者+seedT 阶梯占 slotT 加 k−1 场副决（第j受挑战种子×第j最高挑战者）；负者直接淘汰（多败也0场不再进败者组），胜者以该签位身份进入主赛；关=逐字节',
      '单败新增「每轮重排种子」开关：第1轮按种子签位，此后每场提交后按当前存活种子动态补建下一轮（1号恒对最弱存活者、改分即时重配），与提前出线独立生效；关=逐字节',
      '淘汰赛阶段新增时间轴回看：轮次页签按依赖深度波次切换「截至第K轮」快照（来源场必在更早波次、决赛链尾自动殿后），回看态挂「战绩·截至第K轮」榜（负场达生命上限才标已淘汰、防终局名次泄未来），默认全量视图逐字节不变，观感与循环/瑞士轮既有回看一致',
      '二级菜单新增「战报」（阶段级与全赛事级：焦点战、种子差≥4爆冷、晋级/淘汰确认、全胜全负与最长连胜，一键复制=显示文本）与「冠军之路」（按队出对手链路线图、晋级淘汰节点与最终名次，PNG 导出复用既有通路）；队伍分配区新增「自动分组（种子分层蛇形）」按钮（不点=原轮转、开赛不覆写）；队伍详情新增爆冷指数节（实际名次−种子位，同空间口径，进行中标注）',
      '「撤销上一笔」扩展为撤销栈：可连撤最近10笔（按钮显示剩余数、栈空隐藏），每笔走原恢复通路，连撤后与未录入逐字节一致；在其他阶段录分时清栈，不入配置与导出',
      '修复：下一阶段来源为配额时「已锁定出线后跳过剩余比赛」不生效（名额线解析补配额条目分支，指名本阶段条目优先、名次段条目不当名额线）；添加阶段选「每组前K名」后重开设置回退前二（确认回调补写每组名额、数字框默认值与标签随模式）',
      '测试与门槛加固：精确排名套件的套数断言改动态计数（新增测试文件不再误报）；jsdom 测试异常中断改为非零退出（吞异常假绿堵死）；新增四败/三开关/回看/撤销栈/抽签爆冷/战报冠军之路等常驻断言',
      '三败与四败的「败者组决赛」（胜者挑战胜者组冠军的倒数第二场）全部改用全称，不再简称为败决（列头/设置行/挑战链标签同步，代码标识符与历史条目不变）',
      '三败淘汰赛对阵图视觉调整：败者组决赛与总决赛改为同一水平线左右横排，胜者经一条向右直线直接进总决赛挑战（与四败挑战链同款观感），条件末场在场时连线从末场出发避免穿框；胜者挑战语义与数据结构零变化，其它赛型逐字节不变',
      '交叉淘汰赛两阶段全特性对拍同步：阶段二类型下拉新增四败淘汰（修正生成分发错落三败的关键缺陷）、配置行按单阶段逐项对齐（入围赛/每轮重排/lbSplit/三主体特权/分半区/决赛规则行五类型向量全等）、三败横线与全称在交叉侧生效、lb2 面板与重建按阶段二签位、阶段二接入时间轴回看（独立状态分桶与阶段一互不干扰）、局内设置按类型分档并加护栏、阶段二入围赛与每轮重排引擎钩子；阶段一确认与单阶段共用同一瑞士轮/特殊瑞士轮引擎（同剧本逐字节对拍证实）',
      '交叉淘汰数据侧修复：分组交叉的六档着色恒空（按第一阶段组内名次与阶段二淘汰序落位）、爆冷指数整块隐藏（出线队/未出线队双口径接入）、战报晋级淘汰分桶补阶段一未出线队（恒红淘汰）、冠军之路两段轮次混排串段（按阶段分段排序）',
      '额外权利改为双轴组合：总决赛、败者组决赛与四败三主体（挑战者决赛/败者组决赛/总决赛）各自可同时启用「reset（多一条生命）」与「起始额外大分」（0/1/2/3），行内新增「加赛场也让分」开关（默认开、可关）；reset 每阶段至多一次、仅负场更少位置更高的一方触发、低位方输即出局；分级挑战赛双败与交叉淘汰阶段二同键同步；三败总决赛 reset 按定稿改为定长两场（零败两条命/一败一条命，取代旧按剩余生命最多四场），其余赛型场数上限不变；旧单选键配置缺省推导、输出逐字节不变',
      'reset 触发后的对阵图改画：总决赛类加赛场向右延伸新列、败者组决赛与挑战者决赛类同列向下延伸，加赛场名加「（reset）」后缀；连线三规则=向下（总决赛向右）线段表加赛、晋级线从加赛场出发、原比赛不再连晋级线（原场未分出晋级者）；未触发时现状样式逐字节不变，回看快照同规则',
      'reset 加赛场改为「触发后才显示」：首场未打或高位方直接赢下首场（未触发）时，加赛场的列头、对阵盒与（reset）标签都不出现在对阵图上，保持普通向右延长的对阵线；高位方输掉首场触发加赛后，才按三规则出现（回看快照与分组/交叉同一渲染路径）',
      '修复总决赛触发 reset 后冠亚军名次颠倒：四败终局名次误按轮次取「最后一场已完赛」总决赛，加赛与原场同轮被取成首场，导致首场胜者（最终亚军）排第1、加赛夺冠者排第2；现沿续场链定位整组系列赛的真正决胜场，未决出加赛结果前不提前封王/淘汰，三败总决赛与败者组决赛同步改用同一判定（双败 gf2、单败、分级挑战双败回归验证通过），阶段名次/最终结果/总榜/生涯与积分榜同源修正',
      '分级挑战赛轮空口径接入渲染：首轮只有最底两名交手，其余种子首轮不作战均算轮空（4队阶梯=第1、2名轮空蓝、第3、4名晋级绿；8队=前6轮空）；开启分半区按每个半区各自除最底两名外轮空（7队分半轮空位=1/2/4不连续）；上游多小组按实际喂入种子序判定（如两组各前4→阶梯8队时每组第1~3轮空、第4打首轮），阶梯自身分组各组独立判定；上游榜单/最终结果轮空蓝与轮空线、进行中锁定（位置集合精确判定）、阶梯对阵图等待席「轮空」标同步生效，引擎新增 FT.ladderByeTids 口径查询，挑战链生成结构零改动',
      '报告分数新增横向/竖向样式并在「设置 → 报告分数样式」切换（本机持久化，默认横向不变）：竖向时每盘明细每组独占一行、左列=方框上行侧/右列=下行侧，原始比分两张队伍卡上下排列；队伍方位复用 boxSides 显示序、输入仍按数据侧绑定，翻场提交不串侧；竖向快速录分按每组左→右、逐排向下（Tab 顺序=Z 字），方向键按视觉方位移动（横向同样修正翻场上下/左右判定），+/- 加减组、快速录分自动弹下一场沿用所选样式',
      '分享/导出图片升级为可选模块的合成画布：阶段页「分享 / 导出图片」弹出选项，统一带赛事+阶段标题/赛制/状态；淘汰赛与分级挑战可同时或分别分享对阵图、已结束后的最终结果/名次（导出去除交互按钮、保留连线与标记）；循环/瑞士/特殊瑞士轮可独立勾选「详细战绩（逐场比分）」与「积分榜」，且两项各自可选全部组或单个组（如详细战绩 B 组 + 积分榜 A 组），按全量数据现场重建不受当前轮次/小组筛选影响',
      '修复分享导出 PNG 一片纯深蓝空白：分享画布平时以 fixed + left:-99999px 藏在屏幕外，导出克隆进 SVG foreignObject 时继承了屏幕外定位，背景可见而内容全在画外；现导出前把克隆根节点复位到文档流（position:static / z-index:auto / margin:0），原页面内对阵图/排行榜直接导出路径不变'
    ] },
    { v: 'Beta V1.0.23.212', date: '2026-12-13', items: [
      '小组赛「最终结果」列表三级排序（仅分组的循环/瑞士轮/特殊瑞士轮）：第一级=完整六档（局空>轮空>晋级>败者组晋级>附加赛>淘汰，与榜上颜色同源判定）、第二级=排名依据（胜场/积分）、第三级=同分规则链（复用 rankRows 引擎，修复 placements 硬编码忽略 rankBy/同分链）——同胜场按大分净胜逐位分出，附加赛区高分队绝不越晋级区',
      '分组式淘汰赛新增「跨组精确排名」（单败/双败/三败/分级挑战，仅开赛前可改）：可选名次扩至 4/3/2/1（与原 5~15 并存）——2组=A1×B1 定1/2、A2×B2 定3/4；4组=A×C、B×D 交叉半决赛+决赛+负者加赛；3组=冠军与第2名各单循环（胜场排序、大小分决胜）；>4组=组冠军交叉蛇形播种单败；跨组席位按「组号+名次」符号解析、组完赛取组内名次、改分自动重同步',
      '精确排名结构视觉升级（无条件生效）：名次战按 fm 链连通分量分结构、分层排版（内联层级偏移使胜者支居中）+ SVG 连线逐条对应来源——双败16的 9/11/13/15 名次战、16队单败 9~16 名完整映射均成有线段有排比的小型单败结构，不再是孤框平铺；PNG 导出分支不受影响',
      '三败 lb1→lb2 入口防重逢：2的幂档（8/16/32/64）lb2 第1轮改为「一败组第1轮败者 × 第2轮败者 跨半区交叉」（entryCrossOrder 择优：确定交手链最少→跨半最多→位移最小），修复同对两轮再战（8队确定性重逢2场→0、16/32/64→0；原 EXT×EXO 重逢拆为 EXT×SPG/EXO×NND）；轮次/场数/级联/挑战位不变，1/3档与双败逐字节未动；4队单对为数学强制必重逢、8队随机47%残余为 lbSplit 掉落链结构下限',
      '链式附加赛端到端验证通过（新增 chain.test 86条）：附加赛→附加赛多级链可配——附加赛2 并列两条条目（附加赛1前N + 第二阶段末段）、第五阶段收两路出线；来源未全部结束时应用按钮弹中文提示并指名阻塞阶段、预览走链式估算；块形态（附加赛大阶段）补上创建弹窗的「配额来源」填充选项（原引擎支持但 UI 没入口），fill-next 指向块分配子阶段时改为指引「在赛事页对大阶段点开赛」',
      '特殊瑞士轮跨池取人改联合验证：原实现在候选派出后若本池余量互交过手（faced 锁死）即整支跳过、顺位取到次优候选——现改为按候选序（强池大分升序、弱池大分降序）逐对做联合互配求解（零重逢+每队恰好一场），确保最弱×最强可解时必被选中；确无解时按序顺延并输出锁死证据日志；择优准绳、档距判定、预算机制与回退口径不变',
      '跨池/跨带取人并列判定升级：强弱比较键链改为 大分和→大分净胜→盘分净胜→种子——大分并列时按盘分分出强弱（替代原种子序），特殊瑞士轮两条吸收路径共用同一键；标准瑞士轮喂入最优匹配前按 战绩带→带内表现 重排，等差值时自然产生「强带最弱过界×弱带最强」，最小总差值/轮空选择/确定性/无重赛口径不变；修复 C组现场中游×最差的错配（改为最弱2-1×最强1-2）',
      '特殊瑞士轮跨池结构优先：最弱候选仅能产生全跨池解时不再立即成交——按强度序继续扫描，优先返回「1跨池+2池内」解（池内先配为第一优先级）；仅当所有候选结构均死才接受全跨池并输出锁死证据告警；最弱候选被结构优先让位不误报「不可行」；修复三场2-1×1-2全跨池错配（先红后绿夹具锁定）',
      '特殊瑞士轮跨池取人按强度序定稿重做：锚对（强带最弱×弱带最强，键=大分和→大分净胜→盘分净胜→没轮空过→种子靠后）首个可行即取，避不开按次序回退（次弱×最强/次强×最弱）；撤销结构优先让位（曾把锚对让给次对）；余量联合互配按「第k弱×第k强」强度对齐；新增 FT3 真实比分随机筛查常驻断言（100局：双奇数带+档距≤1档+锚对双侧内部可配 → 锚对必在场）与锚对在场夹具；消轮空预算与右吸收换人序回归保持（锚对可行但对方余量内部锁死时走换人顺延=已记录边界）',
      '特殊瑞士轮跨池顺位机制补全（强池侧）：强池余量内部锁死时不再直接全跨成交——按强度序继续扫描，优先取 1跨顺位解（次弱×最强等），全部候选无1跨解才接受全跨兜底并输出锁死证据告警；弱池余量锁死的顺位拆开（0×2+1×3式）与弱池侧 y 序顺位此前已生效；三类顺位路径均有常驻断言与 FT3 筛查覆盖',
      '「应用来源」新增次序开关：按小组顺序（默认，A→D组既有行为）/ 按排行榜顺序（按六档三级最终结果次序写入下一阶段草稿与预览，名单集合不变）；选择持久化于页面偏好，跨阶段与刷新保持',
      '最终排行榜新增「小组排位权」选项（仅分组循环/瑞士轮/特殊瑞士轮、开赛前可调，开赛后需重置赛程回草稿方可改）：同权（默认）=六档晋级形式→积分→同分链，允许跨组比较（A组第3小分高可排到B组第2前）；不同权=六档→组内名次严格跨组对齐（任何组第2永不低于任何组第3）→同组位内再比积分与同分链；两模式共守死规矩：晋级形式六档永远第一级（轮空永不低于晋级、淘汰永不高过晋级）；展示与写入草稿同源',
      '修复添加阶段「每组前K名」来源保存后回显回退：确认回调补写 src.perGroup（此前只写 n、perGroup 恒默认2），数字框默认值随模式取值（显示=保存），perGroup 模式下前缀显示「每组前 」避免与「前N名」语义打架；详情页与创建下一阶段路径回归不变',
      '三败淘汰1/3档（6/12/24/48）败者组级联换半区：lb2 第2轮起，lb1 各轮掉落入场时半区对调（cascadeDrop）——修复 lb1 第1轮场次负者在 lb2 第2轮再遇本半区对手（应打另一半区的掉落者）；lb2 第1轮同轮互配、2的幂档入口与尾部挑战位逐字节不变，1×1 结构强制场次豁免并注明',
      '首页赛事积分榜名次积分漏计修复：加分来源由「末阶段名次」改为全赛事总榜名次（tourFinalRanks 同源）——末阶段外但总榜前16名的队伍（如末阶段12队时的13~16名、8队时的9~16名）逐位获得对应积分，同队只计一次；分段计数与最佳名次同步总榜口径，未结束赛事仍不计入',
      '生涯卡与赛事积分榜名次口径统一为最终名次：新增 tourFinalRanks（与总排名面板同源）——生涯卡逐赛事排名显示「最终排名」（赛事结束=总榜名次，未结束=最后阶段名次并标注进行中），不再取某阶段最佳；积分榜「最佳名次」列值=各赛事最终名次的最小（未结束赛事仍不计入）'
    ] },
    { v: 'Beta V1.0.20.185', date: '2026-12-12', items: [
      '附加赛改为「上一个或几个阶段的共同附加赛」：任何下游阶段的配额条目可指名链上任意前面阶段（取数/校验本就支持），本次补齐渲染——跨代区带收集遍历所有下游消费者的条目，被指名的每个上游榜上画出对应黄线/黄区（与晋级绿线叠加共存），例：第一阶段7~10名 + 第二阶段7~12名共同追逐',
      '交叉淘汰赛第一阶段完整分组名次可被下游识别：crossover 作为来源时按条目分流——指名组内名次的条目走第一阶段虚拟子阶段的真实分组榜（crossP1GroupRows），「交叉淘汰赛·A组 第4名」逐位标注与名次追溯恢复、附加赛取「小组4~6名」等非出线队正常取到；出线条目仍走出线池（现状不变），未结束阶段如实标估算',
      '淘汰赛方框侧序优化（纯显示层）：混源方框中掉得更晚/组别更高的一侧排上行（报告框、对阵图、预览、录入弹窗同序）——组序 胜者组<一败组<二败组、同组轮次越深越在上；总决赛与三败败决例外天然符合；结构数据零变化（s1/s2、晋级路线、审计签名逐字节），录入提交改按 data-raw 属性读值杜绝翻转错位',
      '特殊瑞士轮榜四修复：①新增 swisskoLocks 冻结推演（阈值即停算、追赶者胜场上界 min(w+rem,needW)、负场同理、负场第二键、轮空按一胜守恒）——根治"全表黄"（区间近似把2-1队算到4胜、最坏全撑进附加赛区）与局中锁定偏晚；②轮空跨代收集（跳过附加赛取第一个淘汰型消费方）——CDH 3-0 第三轮即亮蓝；③徽章缓存指纹携带 cut 签名——先开榜后配下游时状态同屏纠正（rank7 附加赛区正确显示已淘汰）；④普通瑞士轮打满轮次无冻结、现口径零变化',
      '单组结束即刷新状态：分组特殊瑞士轮按组级 done 判定——哪组打完哪组立刻按最终名次出徽章（组内被淘汰但达阈值者显示已淘汰，杜绝"单组结束仍显示已晋级"），其余组进行中照旧阈值口径',
      '锁定渲染稳定性：蓝不再回退——修复"截至第N轮"视图下锁定推演回退旧区间（worst 在4~8跳动致蓝变绿变黄）与锁存指纹缺同分键（同胜负改盘分不失效缓存）两条确定性通道；逐场录入12步断言蓝0回退、冻结队 worst 单调不增',
      '录分弹窗显示序修复：混源方框翻转后，确认胜者药丸默认高亮与大分提示改按显示序推导（此前用数据侧下标排显示侧药丸，输入瞬间跳反侧、提示0:3）——未翻转场逐字节不变，提交链路（data-raw/data-w）零改动',
      '三败败决规则三选项（败决规则行，仅三败）：按生命数（默认，逐字节不变）/ 一场定胜负 / 一败组冠军1:0起步（让分1/2/3默认1，落第1侧，复用GF让分通路）；分组按组各自生效、交叉淘汰三败同源生效；分级挑战/双败无此行（无败决结构）',
      '首页赛事积分榜增强：①名次积分自定义1~16名（展开页右上设置，落localStorage与页面宽度同通道，默认映射不变）；②新增互斥分段计数列——冠军仅记冠军、Top3仅记第2/3名、Top10仅记第4~10名（另可选Top5=第4~5名）；③列开关：积分/冠军固定，最佳名次/参赛/Top3/Top10/Top5/总奖金可增减；④列表下方「展开全部」进二级页显示全队（同一套列设置）',
      '跨代轮空/败者组直入收录边界修复：下游消费方的配额条目必须指名本阶段才收集（此前"跳过附加赛取淘汰型"会把第4阶段的败者组直入色错画到第1阶段榜上）——四阶段链回归断言：第1阶段只显示前8晋级+9~12附加赛、ql-lb=0',
      '参赛来源两个附加赛复合选项修复：①「上一阶段附加赛来源」无名单时按其来源链估算预览（不再识别不了，应用仍等结束）；②「小组前K+附加赛每组前X」块形态下直通半边误取块内兄弟子阶段导致前K丢失——改节点感知跳块取块前阶段；配额来源(items)主通道零触碰',
      '特殊瑞士轮双奇数池直接交叉公平修复：取人统一为 crossPick（强池派大分最低、弱池派大分最高、并列走既有候选序）——修复"最强3-2打最强2-3"（种子靠后≠大分最弱），阶段A/B共用一套取人，档距>2无中间池的字典序回退保留'
    ] },
    { v: 'Beta V1.0.19.176', date: '2026-12-10', items: [
      '特殊瑞士轮与分级挑战赛支持分组：小组数可配、组内独立闭环（配对/几胜几败/轮空计胜/阶梯链与双败级联全部组内），晋级线=每组前N，整体名次按名次位与组序交错；单组行为与旧版逐字节一致',
      '分级挑战赛改为对阵图渲染（与单败/双败/三败同路）：胜者组阶梯链纵向列 + 双败模式败者组/让命总决赛盒，草稿预览与 PNG 导出同步生效',
      '轮空来源与败者组晋级来源「按来源子阶段每组前K」死按钮修复：模式先落库再渲染勾选区（原鸡生蛋死锁100%必现），勾选区标签与来源下拉同款、回显/超限提示/预览轮空标注齐全；波次轮空场开赛前的轮空标注补显',
      '精确排名适配新淘汰结构：新增结构递归死位判定（sideDead），生成期与完赛期批次一致——修复非2幂默认签位下名次战取错对手、插值跨批次、可开误报；波次签位/三败阶梯/轮空来源/交叉淘汰审计全部通过',
      '导出导入放宽：大阶段子阶段（src=null、由大阶段统一分配）不再被误判「缺少 src」——含大阶段的赛事可正常导出再导入；未应用来源的空队伍阶段照常可导',
      'lbStart 直入败者组的队伍按组序蛇形分半区（A组第5+B组第6 上半区、B组第5+A组第6 下半区；无组身份维持原序），12队断言逐字吻合',
      '瑞士轮轮空最小化：标准瑞士轮经仿真确认已达数学下限（偶数0/奇数恰1）；特殊瑞士轮改为「池内先配→相邻奇数池剩余者交叉→避无可避才轮空」，96轮仿真轮空 123→39（奇数轮多轮空清零），并修复轮空计数按场次累加（同队连续轮空不再卡级）',
      '轮空线全链路统一：画线/预览/签位统一消费引擎键 byeTids——「每组前K」按当前名次解析（不再取种子序），甲乙组各内部组按受惠数各画一条轮空线，不再画错到前二或整组缺失',
      '分级挑战赛总决赛规则：启用双败后可选 标准重赛 / 单场定胜负 / 胜者组冠军1:0起步（含让1/2/3大分下拉），三模式引擎生效、默认逐字节不变，分组按组各自生效',
      '交叉淘汰赛特性同步6项：轮空来源/败者组晋级来源（含蛇形半区）对交叉第二段开放、阶段一特殊瑞士轮放开分组、败者组分半流通断言、让分与抵消重赛控件验证、淘汰类型新增「分级挑战赛」、录分弹窗默认页签按阶段类型（循环类=每盘明细、淘汰类=原始比分、交叉按所处段）',
      '分组榜单提前渲染重构为「最坏情况归属区」：全枚举剩余赛果（BO边界比分）+完整同分链（大分→盘分→直接对话→种子）推演最坏/最好名次——绿=最坏晋级、黄=最坏附加赛区（非底层最坏即上色）、蓝=最坏仍锁定组内第一（轮空受惠）、最底层区必须锁定才上色、跨区不渲染；修复受惠行丢绿与附加赛漏黄',
      '新增紫色特殊色（层级最高，紫>蓝>绿>黄>红）：复活牌持有者与「局空」——草稿设置可配组内名次区间 A~B（如1~1=每组第一跳过附加赛直通下阶段），被标队伍提前渲染紫并带悬停说明；未配置永不紫',
      '轮空来源改「A至B名」区间：每组第2名=2~2、第2~3名=2~3、标准每组第一=1~1，双输入框落库 {from,to}，旧「每组前K」配置自动兼容，数量校验沿用',
      '按盘累计（cumulative）纳入最坏情况枚举（平分随比分全枚举补齐）；新增瑞士轮最坏情况分析界（剩余轮次×胜场×同分链对抗界+总胜场/总积分守恒上界）——5轮8队前6、3胜队提前渲染晋级绿（区间近似给不出的漏渲染修复），按积分/按胜场双口径，复杂度O(队数×链长)',
      '轮空线防漂移：来源页轮空线与行色改为按「当前名次区间」现场解析（新增 waveByeLive），不再匹配消费方页面写入的过期名单——同胜场大分分先后的组不再把线画到第2名、战况推进线不再移动；交叉淘汰第一阶段同修',
      '交叉淘汰第二阶段空白修复：对阵图渲染闸门补 crossover（落地时即漏接的0高空白）+ 预览布局改用第二阶段克隆——绿色标题下的空白与「名次子签位」孤立悬浮一并归位',
      '特殊瑞士轮榜单改按晋级速度排序：胜场降序 → 负场升序 → 才走同分链——3-0永远第一、3-1第二、3-2第三、2-3第四，首个拿到晋级名额者绝不被大分拖下；分组组内同规则',
      '大阶段·附加赛三修复：①子阶段晋级线可看穿 playin 块直达其后消费方（直通门票绿线+块fill黄区恢复）；②未开赛的块来源按份额软估算，下游「附加赛·第X名」逐位标注与占位提示可追溯；③playin 块支持配额来源开赛（原直接报错），附加赛徽标/串联执行文案区分',
      '双败1/3档（6/12/24/48）败者组按既定规格归一：败者组第1轮=胜者组第1、2轮败者交叉一一配对 → 第2轮=第1轮胜者两两配对 → 第3轮起接胜者组最新掉落后转标准双败；修复中点档边界（P/2=B 时掉错分支，24队出1/3区）、6/12同病一并修正，de-24 结构图可查',
      '修复波次模式奇数尺寸开赛崩溃（7/13/15/25…63：上幂侧非整数下标取到undefined）——整数半区+奇数余项跨半配对，15个尺寸全部可建赛且计划同步',
      '败者组轮内排布按半区铁律落实：败者组第1轮一律来源交叉配对、掉落轮胜者组输入上下半区±1、回文序优先均衡序兜底；三败二败组同口径（原语义→类型最优→前置收敛三策略）；聚块三分结构=测试红',
      '新增全尺寸结构穷举审计 audit.test（4~64全整数×双败/三败×波次/直入/默认=366组合：场次公式、逐轮来源表、半区不变量、入口两档，注入自检必红）——370/370，结构错误由测试自动拦截，不再依赖人工审图',
      '淘汰赛场次来源文字修正：方框/录分行的「负者·X第N轮」改按可见轮次编号（与列头同源）——修复默认签位下首轮走通场被隐藏导致的轮号错位（如三败二败组第1轮误标"一败组第2轮"）；双败/三败/交叉全结构逐侧对拍断言（460+35侧）永久拦截此类回归',
      '交叉淘汰第一阶段榜补齐三区带渲染：轮空（线+蓝）、败者组晋级直入色、附加赛区带——根因为 qualInfo 交叉分支恒返回 null 与两个估算分支的类型排除，修复后进行中/已完成/已填充三态稳定渲染（消灭"偶尔出现"），配置与引擎键零改动',
      '特殊瑞士轮配对公平性：奇数池交叉按完整战绩序相邻（|Δw|+|Δl|≤2，杜绝2-0对0-2跨档对撞）、派谁取谁按大分就近（2-0派最弱打1-1最强、0-2派最强打1-1最弱）、消轮空预算只在净减少时拆邻池；12队局面逐场断言验证通过，标准瑞士轮天然规避跨档',
      '特殊瑞士轮状态徽章权威口径（FT.swisskoStates）：未结束按原始阈值——满几胜立即「已晋级」、满几败「已淘汰」；结束时名次兜底（3名额4个满胜→前3晋级、第4名判淘汰，与下阶段消费一致）；改分即重算无冻结——修复「显示已晋级实际被淘汰」'
    ] },
    { v: 'Beta V1.0.17.167', date: '2026-12-09', items: [
      '新赛制「分级挑战赛」：种子自下而上逐级挑战（5v6 胜者打4号…直至挑战1号），设置可启用双败——败者组按“比赛1/2败者先打、胜者依次接后续败者”级联；总决赛标准重赛式（胜者组冠军两条命、一胜即夺冠，败者组冠军须连赢两场）；只支持单池',
      '新赛制「特殊瑞士轮」（英雄联盟全球总决赛式）：几胜晋级/几败淘汰可配（默认3/3，轮数=胜+负-1），同战绩池配对、不重复交手、第1轮确定性种子位对；轮空按一胜计且已轮空者不再轮空（FIDE 口径）；每场每队显示W-L，榜单带晋级/淘汰状态列',
      '修复导出导入校验白名单：新增赛制（特殊瑞士轮/分级挑战赛）可正常导出再导入',
      '总决赛规则三模式（双败/三败，开赛前可配）：标准重赛（败者组冠军须连赢两场）/ 单场定胜负 / 胜者组冠军1:0领先（只打一场、胜者组方大分以1:0起步，录分按原始盘分、提交自动并入让分，改分回显原始分；让1后平局按淘汰赛规则拒绝录入）；旧重赛开关配置自动等价迁移',
      '已出线不继续进行（淘汰赛开关，开赛前可配）：双方都被数学锁定在同一层级（都锁定出线/都锁定出局）的场次自动跳过，对阵图与赛程标注「已出线/已出局，跳过」并按当前名次桥接推进，阶段完成不阻塞；判定与晋级线徽标同口径，默认关闭时旧赛事零变化',
      '同分加赛（循环赛·单池，开赛前可配开关与BO）：并列恰好卡在晋级线两侧时自动加赛一场（标注〔同分加赛〕），胜者晋级、仍同分按规则链与种子兜底；上游改分时未完赛的加赛场自动撤掉重判；同分规则链迁至独立键，与自定义规则编辑完全共存',
      '新赛制「交叉淘汰赛」：一个阶段内两段式——第一段主循环（循环赛/瑞士轮/特殊瑞士轮三选一，分组数与每组出线数可配）全部完成后自动按交叉签位生成第二段淘汰（单败/双败/三败三选一，支持含轮空/败者组晋级入场方式）；2组=A1对B2、B1对A2，4组=胜者序与次名序逆序交错；提前出线、同分加赛、总决赛三模式、种子分池、同分规则链、手动名次标记全部可用；进度=两段场次合计，阶段二未生成前可手动重新生成'
    ] },
    { v: 'Beta V1.0.13.146', date: '2026-12-09', items: [
      '一键模拟剩余赛程（）：对进行中阶段随机打完剩余全部比赛，预览口径展示最终排名/对阵/晋级形势，可反复重掷，真实数据零改动；蒙特卡洛概率榜（）：剩余赛程整体模拟N次（默认1000，可调至1万）输出各队晋级/夺冠概率条，分组分节统计',
      '瑞士轮下一轮配对预览与手动调整：下一轮未生成时预览配对，可换对手（合法池校验）/锁定/恢复自动，采用后按调整生成；改分重排自动作废计划或逐对重校验，旧赛事零变化',
      '种子分池保护：淘汰赛签位可配 1/2号分半区、1-4号分四区（或按队数自动）、同池队伍指定轮数内不相遇；确定性回溯求解，无约束/2的幂时与原签位逐字节一致，双败/三败WB入口同样生效',
      '赛制模板库：新建赛事可选模板一键生成整条阶段链（经典链、分组大阶段链、瑞士轮链、特殊瑞士轮链、双败单阶段、分级挑战赛），来源/配额/轮空已预配，添加队伍后自动填充 all 源',
      '配额来源四模式：取前N名 / 取小组前N名 / 第a~b名 / 小组a~b名（交错口径与来源一致，小组模式按来源内部组逐组取并画线）；未开赛来源按估算名单占位（标注“按估算名单占位”）不再无声消失；席位按条目逐位标注来源与名次'
    ] },
    { v: 'Beta V1.0.11.132', date: '2026-12-09', items: [
      '大阶段子阶段队伍去重：同一块内某子阶段（如甲组）已添加的队伍不再出现在其他子阶段（如乙组）的种子候选下拉中（块分配前后均生效，非块阶段不变）',
      '种子区间批量加入：队伍面板新增「种子 X ~ Y 批量加入」——按种子号区间一键加入、自动跳过已在赛队伍并提示加入/跳过数、反序输入自动纠正',
      '首页归档：赛事卡片新增「归档」，主列表与待录分只算未归档赛事；顶部总览条并排「已归档赛事（N）」入口（非 topbar 右上角），归档视图可打开/取消归档/导出/删除；赛季积分榜仍计入归档赛事（历史积分不丢）',
      '配额来源两处修复：①预览席位按条目标注来源与名次（原先被单池兜底标成「上一阶段第N名」，甲/乙组名额看似消失），来源未就绪的条目显示「签位待定」不再无声丢失；②分组阶段的「整体前N」晋级线恢复显示（画在组表内末位晋级行之后，附加赛黄线不受影响）'
    ] },
    { v: 'Beta V1.0.9.127', date: '2026-12-08', items: [
      '大阶段（并列块）：创建「大阶段」含多个互不干涉的子阶段（独立赛程/榜单/奖金/手动标记），分入方式=种子序均分或蛇形；赛事页分组行展开收起、顶栏按节点序计数；下一阶段来源升级为「配额」条目（来源子阶段+前N名/第a~b名），晋级线/轮空/附加赛色按条目渲染',
      'LCQ 阶段：全局唯一；自动收集其之前阶段的落败队伍，可限定来源阶段与名次范围；不加子阶段=标准单阶段形态；最终阶段来源可配「来自 LCQ 的 N 张门票」',
      '附加赛大阶段（串联块）：可配模板——小组赛（前N，默认4）→ M进K淘汰（默认4进2）→ 出口前K张票（默认2）；N/K 可改、子阶段可增删、可插入内部附加赛子阶段；内部子阶段间晋级线按串联配额渲染',
      '队伍出场阶段：队伍行 菜单设置「出场阶段」——此前阶段完全不参赛，选定阶段按全局种子序并入；all 源过滤、来源合并、预览、大阶段分入、复制模板全链路生效',
      '非2幂双败/三败败者组结构重写：13种常见尺寸×轮空/直入双模式逐项审计（LB实场=N-2 公式断言）；修复直入模式首轮后过早掉落（胜者组R1败者未先两两对战）、双轮空死槽（N=9/10/11 不建空场）；2的幂逐字节不变，lbSplit 跨半区开关保留',
      '复活牌（可选额外权利，折叠配置）：某阶段前N名（分组=每组前N）持牌，未获常规名额者按冠先亚后挤占常规末位门票（总数不变、垫底种子），全进前二则一分不动；预览席位标注「（复活）」',
      '分组淘汰组内榜也可手动标记：组表名次号直入五色标记菜单，终局完全排名覆盖手动标记（与循环/瑞士同规则）',
      '奖金晋级数与自动换算改按节点序找下一阶段（大阶段场景名额估算修复）'
    ] },
    { v: 'Beta V1.0.6.94', date: '2026-12-08', items: [
      '提前渲染「至少锁定」层级（轮空>晋级>败者组>附加赛>淘汰）：附加赛按最坏落点即标黄（不再要求完全锁进区间，5轮瑞士3胜等场景提前上色）、败者组按最坏落点、淘汰须最坏也两头够不着才红、整体锁定晋级优先于附加赛；新增穷举包含性测试（729种剩余结果无假锁）',
      '循环赛精确锁定（反向推算）：单/双循环剩余≤8场时枚举全部结果、按同分规则链精确判定最好/最坏名次（积分/大分净胜/直接对话/对手分/胜率精确，盘分对抗性保守，绝不错锁）——积分相同但小分已无法追平的局面提前锁出第一名；超限自动回退积分区间；瑞士轮保持现状',
      '手动标记：点击排行榜排名编号打开二级菜单（与同分裁决并列），可手动标记晋级/附加赛/淘汰/轮空/败者组色；比赛结束后的完全排名自动覆盖手动标记；模板复制与重置赛程不带标记',
      '精确排名修复：第9/11/13/15名战勾选回弹（change 分支只特判 fifth/seventh，配置从不落库）；分组阶段改为逐组判定可用性（任一组能排即可开）；精确排名赛区编辑按钮被相邻场次盒遮挡（拉开列距行距+悬停提层）',
      '败者组分半区开关（默认开启，草稿阶段设置）：双败/三败的胜者组第1、2轮败者跨半区落入败者组，避免提前重复对战；赛程预览同步变化；关闭恢复旧结构，场次数与轮次不变',
      '瑞士轮配对接近度优化：总差值最小完美匹配替代首解贪心（同战绩优先、无重复对战、轮空语义不变、全程确定性），400例交叉对比更优不劣',
      '奖金池组内名次绑定：「组内第N名」定价存 gp 档、发奖时按队伍当时的组内名次结算（不再漂移到总体名次）；自动换算同口径；旧的全局名次数据完全兼容',
      '首页二级菜单：待录分汇总与赛季积分榜收入默认折叠的「赛事总览」条（顶部、非右上角）',
      '弹窗通用增强：限高内部滚动+底部按钮吸底（长内容不再冲出屏幕）；生涯战绩等长内容用780px加宽弹窗',
      '录分键盘增强：每盘明细页签内 +/- 键快捷增减分组',
      '奖金头尾定价：奖金弹窗新增「头尾定价」——最终阶段输入冠军与末位金额、小组阶段输入组内第1名与末位金额，中间名次按线性自动分配（生成名次表/组内档，保存即生效）',
      '精确排名赛区重构：改为「名次战分组（第5~15名战）→ 轮次分列 → ➜ 晋级方向」的结构，替代平铺堆叠，轮空晋级一目了然',
      '录分后不再回跳左端：滚动恢复移到对阵图定位完成之后（原先在宽度撑开前恢复会被钳回0），并补一次动画帧幂等恢复',
      '提前渲染规则修订「钉死层级」：颜色须最坏与最好名次钉在同一层才渲染——最坏在附加赛区但最好还能晋级→不着色、轮空无望才绿、淘汰须两头都出区、败者组须最好也跌出；跨层一律无色',
      '修复分组式淘汰作为来源消费方时轮空/败者组颜色全部失效：按 autoGroups 同口径轮转分块逐组估算（每组轮空数/胜者组容量），恢复头名轮空蓝、附加赛败者组黄绿与轮空虚线'
    ] },
    { v: 'Beta V1.0.4.79', date: '2026-12-08', items: [
      '撤销上一笔录分：录分前对整阶段赛程+状态做快照，顶栏「↩ 撤销上一笔」一键原子回滚（改分同样可撤，最多连撤最近 10 笔）',
      '本轮战报一键复制：轮次条新增「战报」——当前/选定轮全部比分格式化为文本进剪贴板，分组按组分段，直接发群',
      '录分键盘流：比分弹窗内 Enter 提交、方向键在比分框间移动（Tab 为浏览器原生）；不自动跳框、兼容两位数，配合快速录分可纯键盘连打',
      '本队赛程速查：生涯卡新增「本赛事对阵」——该队在当前赛事逐场对手与结果，点结果直接跳该场明细弹窗',
      '首页待录分聚合：赛事列表卡片显示「待录 N 场」徽章，列表顶部汇总待录总数并可点击直达对应赛事'
    ] },
    { v: 'Beta V1.0.3.72', date: '2026-12-08', items: [
      '快速录分模式：全局设置新增开关「录完一场自动打开下一场」——提交比分后按赛程顺序自动弹出同阶段下一场可录比赛，大批量补分不再反复点录入（默认关闭）',
      '复制赛事为模板：赛事列表卡片新增「复制」——队伍名单、阶段结构、赛制规则、奖金配置全保留，阶段回到草稿、比分清空',
      '名次趋势折线：循环/瑞士排行榜新增「名次趋势」——逐轮名次 SVG 折线（每组一图），悬停线条/圆点查看队伍与逐轮名次',
      '逐轮比分格点击跳转：排行榜 R1~R5 的比分格可点 → 直接打开该场明细弹窗（有每盘明细的开明细页签），快速定位与修改',
      '「当前大分」按队伍序显示：左数=正上方左队、右数=右队（原为胜方居左，右边赢了却显示成左边赢的观感）；与下方「大分=赢组数」提示口径统一'
    ] },
    { v: 'Beta V1.0.2.67', date: '2026-12-07', items: [
      'PNG 分享导出：淘汰赛一键导出对阵图、循环/瑞士一键导出排行榜为 PNG 图片（原生 SVG foreignObject + 内联样式，无外部依赖，深色底 ×2 清晰度）',
      '分组淘汰最终结果显示组内名次：名次列改为「A组第1名/B组第2名…」并隐藏奖牌（跨组无可比名次）；循环/瑞士与非分组阶段保持纯数字+奖牌不变',
      '奖金池四项增强：①总奖金与明细联动（改任意名次金额总额实时=Σ，保存也按Σ写入）；②快捷调整——名次区间统一定价 + 分组阶段「组内第N名每队X元」批量定价；③分组非最终阶段自动换算改为按组内名次递减分档（合计=总额）；④赛事页右上角常驻只读「总奖金池」徽章（各阶段合计）'
    ] },
    { v: 'Beta V1.0.1.64', date: '2026-12-07', items: [
      '同分裁决卡：排行榜点任意名次号 → 与上一名逐条对比（主排序 + 同分规则链），每条标出谁占优、名次最终由哪条规则终结，规则行高亮',
      ' 数据统计面板：完赛场次/场均局数/平局场次/最长连胜 + 胜场比分分布与各队得分 Top5 条形图（阶段页现算，可折叠）',
      '生涯档案增强：生涯卡新增跨赛事「历史交锋」（对手战绩/交手次数/最近交手时间，按交手次数排序）；赛事列表新增「赛季积分榜」（已完赛赛事最终阶段第1~8名 10/8/6/5/4/3/2/1 分按队名聚合，点队名看生涯）'
    ] },
    { v: 'Beta V1.0.0.52', date: '2026-12-07', items: [
      '排行榜更名与精简：「积分榜」统一改名「排行榜」；按胜场排名时隐藏积分列（同分规则链选中「积分」才恢复），按积分排名保留胜平负辅助列',
      '录分后页面保持原位：提交比分重新渲染不再跳回第1轮，轮次横滑条与页面滚动位置原样恢复',
      '提前锁定着色补漏：分组+总排名前N 按整体名次区间出晋级/淘汰锁定色；分组淘汰的组内排名表也支持提前锁定；回看第N轮时按「截至该轮」估算着色，组未打满不再直接出终局色',
      '直接对话列按需显示：前面的同分规则已分出排名时显示横线，需要它决胜时才出数字；数字随排名口径——积分排序显示交手积分、胜场排序胜方1负方0（平0.5），回看视图只统计截至该轮',
      '新功能·奖金池（选填）：阶段设置一行总奖金，详细各名次奖金放二级弹窗；只填总奖金按默认比例自动换算（冠军25%、亚军10%等）；多阶段赛事非最终阶段只奖励该阶段被淘汰队伍、最终阶段按名次自动换算；奖金按队名累计进队伍生涯档案',
      '三阶段预览席位标注修正：组合来源预览中直通队伍标「上上阶段 A组第1」、附加赛队伍标「附加赛 第N名」，不再全部标成附加赛',
      '名次范围预览标注修正：来源为「第 a~b 名」时席位按实际起始名次标注（第4~5名显示 A组第4、B组第4…，不再错标成第1/2名），单池同理',
      '轮空与败者组开局渲染补全：来源为总排名前N的分组阶段此前因判定缺口永远标不出轮空色——现按实际受惠队伍标蓝；「从败者组开始」的低种子队伍在上一阶段排行榜标黄绿（新增配色），轮空仍为蓝色',
      '头名高光改中性白：原为蓝色调与轮空蓝撞色（头名恒显蓝色被误认为轮空 bug）；蓝色现在只代表轮空/败者组语义',
      '提前锁定补强：轮空名额改为按下阶段来源估算（未应用也可算），进行中即可渲染「保证进前k→蓝」「保证跌出胜者组→黄绿」；轮空虚线仍需应用来源后才画',
      '最终结果按晋级关系优先排序：轮空 > 晋级 > 败者组晋级 > 附加赛 > 淘汰，只有同状态才按胜负/积分名次排；名次号随新顺序重排（此前纯按积分序，淘汰队伍可能夹在晋级队伍之上）'
    ] },
    { v: 'V0.37.41', date: '2026-12-07', items: [
      '分组瑞士轮按组独立推进：某个组打完当前轮立即自动生成该组下一轮（不再等所有组打完），轮次标签「当前轮/进行中」也按各组进度分别标记',
      '积分榜提前着色修正：瑞士轮只有打满配置轮数（如 5 轮）才判定该组结束并出终局颜色，初轮打完不再提前渲染晋级/淘汰色（提前锁定仍按剩余轮数估算）',
      '三阶段预览修复：「小组前 K + 附加赛前 X」组合来源在上一阶段未结束时也能预览——按当前名次估算直通队伍与附加赛预计参赛名单，不再提示「来源不足 2 队」',
      '附加赛来源文案按赛制自适应：附加赛为分组赛制时来源显示「附加赛每组前 X 名」并按每组前 X 交错取队（晋级线同口径），单组保持「附加赛前 X 名」不变'
    ] },
    { v: 'V0.34.29', date: '2026-12-07', items: [
      '事后补插附加赛：赛事页阶段列表从第 2 行起每行新增「⊕ 附」按钮，可在已建好的两个阶段之间插入附加赛阶段（例：小组赛、淘汰赛建好后再补插）',
      '插入弹窗自动按下一阶段现有来源推算默认名次范围（每组前K名 → 取第 K+1~K+2 名），并可改名称/赛制/名次范围/出线名额；「下一阶段来源」实时预览',
      '插入后自动把被后移阶段的来源改成「上上阶段前 (起始名次-1) 名 + 附加赛前 X 名」，其旧晋级名单清空待重新填入；来源为「手动选择/全部队伍」时不改动',
      '安全约束：目标阶段及其后必须都还是草稿（否则会作废已有比分），且上一阶段/本阶段已是附加赛时拒绝插入，均给出具体原因'
    ] },
    { v: 'V0.33.14', date: '2026-12-07', items: [
      '淘汰赛非满签画法优化（参考 Challonge 式）：轮空场不再画「轮空晋级」盒——种子队直接出现在下一轮（半决赛/第二轮）的席位上；败者组的空轮整轮并掉，原第二轮作为第一轮重新编号',
      '连线与席位解析穿透隐藏场：直通队伍不画入线、败者组连线改从真实来源画；列头按隐藏后的轮次位置命名（半决赛/决赛按位置判定，首轮不再误标）',
      '轮空席位更醒目：预览与未开赛时白字显示并带「轮空」标签，开赛后恢复现状',
      '比分按胜负着色：盘分线每个小分与大分、行内比分、对阵盒比分均为胜方绿色、负方暗白（平分本色）',
      '晋级线去冗余：只有「赢下即锁定门票、且双方尚未提前上岸」的比赛才标晋级线——例如6队取前3的双败只标胜者组半决赛与败者组第二轮，决赛类双方已上岸不再标',
      '盘分线颜色修复：.mapdetail 的本色规则覆盖了胜负着色，现按胜绿/负暗白正常显示',
      '晋级线覆盖未开赛与预览：席位未定时沿来源场结构推演「可能参赛者」（另一组没打也有标）；上岸判定改为输局反事实（修正胜者被误判已上岸），且配置了下一阶段前N的预览同样出标',
      '全局设置新增「盘分·胜方标绿」与「盘分·败方压暗」两个独立开关：可只标胜方不压暗败方，或只压暗不标绿；两关=盘分线全部恢复本色（行内比分与对阵盒比分不受影响）',
      '全局设置新增「败方白色亮度」滑杆：所有败方比分的暗白亮度可调（10–100，默认 38，经 CSS 变量 --lose-a 全局生效）；旧版合并开关 scoreColor 自动拆分迁移为上面两个开关',
      '「小组每排数量」拆成两个独立开关：循环/瑞士一个（2/3）、单/双/三败淘汰赛一个（只给 1/2，3 在淘汰赛里太挤），全局设置里分别配置',
      '草稿阶段「赛程预览」（阶段设置旁的小选项，只读、不代表正式开赛）：不添加任何队伍即可预览淘汰赛对阵；席位名 = 上一阶段名 + 组内名次（如「第2阶段 A组第1」）；上一阶段未结束时按当前名次估算',
      '入场方式行（有上一阶段且非满签时）：含轮空 / 从败者组开始（双败·三败），可选「第 N 名起轮空」（小组第 N 名或总名次第 N 名起拿轮空），预览与正式开赛用同一套分配',
      '循环/瑞士新增分组对局视图：轮次页签右侧的 A组/B组… 选择单一组后，该组比赛按轮次横向从左到右排列',
      '修复：分组淘汰（双败等）对阵图比所在分组块宽时，列头/对阵溢出到相邻分组造成重叠——对阵容器改为容器宽 + 自身横向滚动（普通对阵图同样受益）',
      '移动端适配（≤860px）：单列布局、页签横滑、积分榜横滑、表单竖排、弹窗贴边滚动、触摸目标加大；每排小组数在窄屏自动单列'
    ] },
    { v: 'V0.27.0', date: '2026-12-06', items: [
      '队伍生涯战绩卡片：点任意队名（赛事页队伍列表 / 积分榜 / 对阵图 / 最终结果）弹出生涯卡——总场次、胜负平、胜率、冠军次数、最佳名次、按赛事分表明细',
      '按队名跨赛事汇总：不同赛事里的同名队伍视为同一支战队，多赛事战绩自动累计'
    ] },
    { v: 'V0.26.14', date: '2026-12-06', items: [
      '全局「设置」按钮：固定在每个页面右上角（列表/赛事/阶段/关于），统一入口，后续设置项都会加在这里',
      '界面设置改为全局偏好（小组每排 / 积分榜每排 / 页面宽度），独立本地存储，所有页面一致生效',
      '提前锁定推算下沉到引擎层，并新增穷举声效性测试：4队与6队按胜场、4队按积分——遍历全部剩余结果，绝不误绿/误红'
    ] },
    { v: 'V0.24.12', date: '2026-12-06', items: [
      '循环/瑞士点「录入」默认打开每盘明细页签（淘汰赛仍默认原始比分）',
      '赛程设置新增「界面」分类：小组每排 2/3 组、积分榜每排 1/2 个、页面宽度滑杆（0=接近中心 → 100=铺满全屏，带过渡动画）',
      '积分榜按组提前着色：某组全部打完就立即渲染晋级/淘汰/附加赛/轮空颜色，不必等整个阶段结束',
      '晋级线改为行间淡色虚线（淡绿=晋级、淡蓝=轮空、淡黄=附加赛），不带文字标签',
      '逐轮战绩列配色：胜=更明显的绿、平=白、负=红（与晋级淡绿区分）',
      '提前锁定推算（按胜场或积分）：锁定前K提前标绿、确定无法晋级提前标红、整段锁进附加赛标黄、锁定头名且有轮空标蓝'
    ] },
    { v: 'V0.18.11', date: '2026-12-06', items: [
      '附加赛阶段（新阶段类型）：名次范围来源（每组第 a~b 名 / 总名次 a~b 名），其胜者与小组前 K 通过「组合来源」一起进入下阶段（前K + 附加赛前X）',
      '小组赛进行中画附加赛线；结束后进附加赛的队伍标淡黄（仍有机会，不标灰红）；阶段列表与阶段标题带「附加赛」徽标'
    ] },
    { v: 'V0.17.0', date: '2026-12-06', items: [
      '晋级线：按下一阶段已配置的来源在积分榜画切线（每组前K / 单池前N），循环、瑞士、分组淘汰通用，随阶段链一直存在到最终阶段',
      '淘汰赛在「赢下即确保门票」的比赛上标「晋级线」（结构模拟双方连输到底的最差名次 ≤ 门票数）',
      '阶段结束着色：晋级淡绿、淘汰淡红、拿到轮空的头名淡蓝（只染行框不盖队名）；最终结果列表同样着色'
    ] },
    { v: 'V0.16.0', date: '2026-12-06', items: [
      '循环赛/瑞士轮积分榜新增逐轮战绩列 R1..Rn（胜/负/平/轮空 + 比分，「截至第N轮」视图同步过滤）',
      '比分弹窗切换页签自动聚焦首格（Tab 逐格横跳）、输入框回车即提交；导入 JSON 逐级校验并给出具体原因',
      '赛事页标题旁 ✎ 可重命名大赛事（只改显示名，不影响队伍与赛程）'
    ] },
    { v: 'V0.15.2', date: '2026-12-06', items: [
      '盘积分口径开关：大分胜负（每场比盘分）↔ 每图累计（每赢一张图 +N、平图 +M，无明细时用大分当图数），备注与下拉标签随口径实时切换',
      '进行中/已结束的循环赛与瑞士轮可在「赛程设置」里直接改排名依据、积分规则与同分规则链（改完立即重算积分榜）'
    ] },
    { v: 'V0.14.7.1', date: '2026-12-06', items: [
      '分组赛程紧凑化：A/B/C 组并排成列（响应式网格，窄屏自动回落单列），比赛行不再横向拉伸；单轮视图隐藏内层冗余轮次头，单组轮次列表限宽居中',
      '阶段重命名：赛事页阶段列表每行新增 ✎ 按钮（草稿/进行中均可改，空名拒绝）；阶段页「赛程设置 → 阶段名称」同样可改'
    ] },
    { v: 'V0.14.5.8', date: '2026-12-06', items: [
      '默认同分规则链更新：循环赛 = 大分净胜 → 盘分净胜 → 直接对话；瑞士轮 = 大分净胜 → 盘分净胜 → 对手分',
      '仅影响新建阶段（已有阶段保持原配置，可随时在「调整规则」里改）'
    ] },
    { v: 'V0.14.5.6', date: '2026-12-06', items: [
      '版本副本：每次更新前运行 backup.ps1，把当前版本整包备份到 backups/（自动识别版本、最多保留 3 份）',
      '回滚：用某份副本内容覆盖回项目根目录即可回到上一版本'
    ] },
    { v: 'V0.14.5', date: '2026-12-06', items: [
      '积分规则拆「场」「盘」双口径：场（比赛结果）与盘（大分胜负）各自配置胜/平加分，0 = 该口径不计分',
      '积分规则备注实时显示计算口径（按场 / 按盘 / 场+盘）与简短规则句：(a) 场：胜加2分，平加1分；(b) 盘：…',
      '直接对话（同分规则）与积分列同口径，均为 场分 + 盘分'
    ] },
    { v: 'V0.14.2', date: '2026-12-06', items: [
      '淘汰赛对阵图美化：连线减淡（细线低对比、负者跌入短虚线）、列头居中对称、卡片悬停高亮',
      '失效的后续轮次不再显示：双败重赛被触发跳过、三败败者决赛/总决赛后续场次按目标胜场失效后，从对阵图与列头中移除（结构预览仍显示待定场次）'
    ] },
    { v: 'V0.14.0', date: '2026-12-06', items: [
      '双败/三败非满签开局开关（开赛前）：队伍轮空（默认，单败恒轮空）或低种子直入败者组（胜者组缩至下取2的次幂满编，直入队视为已负1场）',
      '直入败者组开局：胜者组无轮空，败者组按动态轮次规划（奇数时末位轮空），一败组入组顺序面板同步适配'
    ] },
    { v: 'V0.13.1', date: '2026-12-06', items: [
      '精确排名扩展：新增第9/11/13/15名战（单败/双败/三败通用，按淘汰批次自动生成子签位链）',
      '精确排名开关按结构自动禁勾：名次不存在、已被赛程直接决定或批次无法拆分时灰显并注明原因；第7名战不再依赖第5名战（共享子轮次）',
      '名次细化改为按批次区间插值（0.1 刻度比例），保证批内严格有序且不与相邻批次重叠'
    ] },
    { v: 'V0.13.0', date: '2026-12-06', items: [
      '积分榜列跟随同分规则链：战绩+积分固定，选了几条规则就显示几列（含直接对话、大分/盘分、胜率等），未选不显示',
      '阶段类型：小组阶段 / 最终阶段；最终阶段不可分组、结束后出「全赛事总排名」（含前面所有阶段的队伍与来源），且封顶不能再加阶段',
      '5 种赛制全部支持分组：分组单败/双败/三败每组独立对阵图、组内排名表，晋级可用「每组前 K 名」',
      '精确排名：季军战 / 第5名战 / 第7名战可按需开启（单败4队批结构、双败/三败按淘汰批次自动生成），名次战列在对阵图下方'
    ] },
    { v: 'V0.12.1', date: '2026-12-06', items: [
      '瑞士轮严禁二次交手：配对强制无重赛，避不开时按轮空算（奇数人换人轮空；极端局面两支轮空）',
      '瑞士轮新增「轮空分」自定义（默认=胜场积分，可设 0）',
      '循环赛/瑞士轮轮次快捷切换：全部 / 第N轮；选中轮显示该轮比分与「截至该轮」积分榜（↑↓ 排名变化）',
      '新增「关于」页：作者、联系方式与更新日志'
    ] },
    { v: 'V0.12.0', date: '2026-12-06', items: [
      '赛制标注改为 BO/FT 双下拉选择，并驱动每盘明细默认组数（BO5→5组、FT3→3组）',
      '赛制标注显示到每轮与分组标题（如「第 1 轮 · BO3」）'
    ] },
    { v: 'V0.11.0', date: '2026-12-06', items: [
      '瑞士轮支持多小组：组内配对/轮空、分组积分榜与分组赛程区块',
      '比分空分自动按 0：只填 3 即得 3:0，明细半行按 0 计'
    ] },
    { v: 'V0.10.0', date: '2026-12-06', items: [
      '分组循环赛按 A/B/C 组独立区块展示赛程，就地录比分',
      '最终结果升级： 领奖台 + 战绩（淘汰赛胜负场、循环/瑞士积分与胜负平）'
    ] },
    { v: 'V0.9.0', date: '2026-12-06', items: [
      'Challonge 风格比分弹窗：原始比分 / 每盘明细网格 / 确认胜者条（点 A 胜自动填 1:0）'
    ] },
    { v: 'V0.8.0', date: '2026-12-06', items: [
      '修复：已完赛比赛点「改」后无法再次确认（对阵图按钮分支错误）',
      '二败组入组顺序自定义（默认晚到高种子，可 ↑↓ 调整）',
      '每盘明细录入与「盘分 / 盘分净胜」同分规则'
    ] },
    { v: 'V0.7.0', date: '2026-12-06', items: [
      '阶段页新增「赛程设置」：轮空、二败组入组顺序、赛制开关局内直改（按破坏程度分级重建）'
    ] },
    { v: 'V0.6.0', date: '2026-12-05', items: [
      '三败淘汰制：胜者组 → 一败组 → 二败组；败者组决赛两场制；总决赛按剩余生命算目标胜场',
      '淘汰赛轮空设置：自动 / 手动指定（6队选2；两组前三晋级时两个小组第一自动轮空）'
    ] },
    { v: 'V0.5.0', date: '2026-12-05', items: [
      '排名体系：按积分 / 按胜场，同分规则链最多 5 条，种子顺位兜底，手动排定 ↑↓'
    ] },
    { v: 'V0.4.0', date: '2026-12-05', items: [
      '批量粘贴加队伍（每行一队、重名跳过）',
      '循环赛/瑞士轮支持平局与平局积分；赛制标注（BO/FT）'
    ] },
    { v: 'V0.3.0', date: '2026-12-05', items: [
      '对阵图（SVG 连线）与阶段页 / 积分榜界面',
      'jsdom 全流程测试与无头 Edge 截图体系'
    ] },
    { v: 'V0.2.0', date: '2026-12-05', items: [
      '本地存储、多窗口实时同步、JSON 导入导出、示例赛事'
    ] },
    { v: 'V0.1.0', date: '2026-12-05', items: [
      '初版：循环赛 / 瑞士轮 / 单败 / 双败四赛制引擎 + 多阶段晋级框架'
    ] }
  ];

  /* ---------- 界面偏好：全局 localStorage（右上角「⚙ 设置」统一入口） ---------- */
  /* 积分榜网格：每排 N 个（不足自动占满整行） */
  function standGridAttrs() {
    var n = uiPrefs.standCols;
    var gap = (n - 1) * 14;
    return ' class="standgrid" style="grid-template-columns:repeat(auto-fit,' +
      'minmax(calc((100% - ' + gap + 'px)/' + n + '),1fr))"';
  }

  /* 阶段内某组是否已全部结束（用于按组提前着色） */
  function groupDone(st, gi) {
    var ms = gi == null ? st.matches : st.matches.filter(function (m) { return m.group === gi; });
    if (!ms.length) return false;
    for (var i = 0; i < ms.length; i++) {
      var s = ms[i].status;
      if (s !== 'done' && s !== 'bye' && s !== 'skipped') return false;
    }
    // 瑞士轮：还须打满配置轮数才算结束（防止下一轮尚未生成时误判终局着色；V0.37.41）
    if (st.type === 'swissko') return st.status === 'done'; // 特殊瑞士轮：全员达标即提前结束，按阶段状态判终局
    if (st.type === 'swiss') {
      var need = parseInt(st.config && st.config.rounds, 10) || 5;
      var maxR = -1;
      for (var j = 0; j < ms.length; j++) if (ms[j].round > maxR) maxR = ms[j].round;
      if (maxR + 1 < need) return false;
    }
    return true;
  }

  /* ---------- 队伍跨赛事生涯战绩（按队名跨赛事匹配，V0.27.0） ---------- */
  /* ================= 奖金池（选填功能） ================= */
  /* 金额格式化：千分位、无货币符号 */
  function fmtMoney(n) {
    return Math.round(Number(n) || 0).toLocaleString('zh-CN');
  }

  /* 分组阶段当前分组行：真实榜单优先；草稿未分组 → 按种子轮转近似（与 autoGroups 同序）；非分组/最终阶段返回 null */
  function gpGroupRows(st) {
    if (!st || st.kind === 'final') return null;
    var gc = (st.groups && st.groups.length > 1) ? st.groups.length
      : (parseInt(st.config && st.config.groups, 10) || 1);
    if (gc <= 1) return null;
    var rows = null;
    try { rows = FT.groupRows(st); } catch (e) { rows = null; }
    if (rows && rows.length > 1) return rows;
    rows = [];
    for (var i = 0; i < gc; i++) rows.push([]);
    (st.teamIds || []).forEach(function (tid, ix) { rows[ix % gc].push({ tid: tid }); });
    return rows;
  }

  /* 组内第 gn 名当前的队伍数（弹窗「G支」标签与保存时合计用） */
  function pzGpCount(st, gn) {
    var rows = gpGroupRows(st);
    if (!rows) return 0;
    var c = 0;
    rows.forEach(function (gr) { if (gr[gn - 1]) c++; });
    return c;
  }

  /* 阶段奖金分配表 → {tid: 金额}；阶段未结束或未设置奖金 → null（place 超出队伍数的条目跳过）。
     分组阶段且有 gp 档 → 按每支队伍【当前组内名次】查 gp 表结算（绑定身份，不随全局名次漂移）；
     未被 gp 覆盖的队伍再按全局名次查 places（兼容旧数据，covered 防同一队重复发钱） */
  function stagePrizeAwards(t, st) {
    if (!st || st.status !== 'done' || !st.prize) return null;
    var pr = st.prize;
    var hasGp = !!(pr.gp && pr.gp.length);
    if (!hasGp && (!pr.places || !pr.places.length)) return null;
    var out = {};
    var covered = {};
    if (hasGp) {
      var rowsG = gpGroupRows(st);
      if (rowsG) rowsG.forEach(function (gr) {
        gr.forEach(function (row, ix) {
          var amt = 0;
          pr.gp.forEach(function (g) { if (parseInt(g.gp, 10) === ix + 1) amt = Number(g.amt) || 0; });
          if (amt > 0 && row && row.tid) { out[row.tid] = (out[row.tid] || 0) + amt; covered[row.tid] = 1; }
        });
      });
    }
    if (pr.places && pr.places.length) {
      var pl = FT.placements(st);
      pr.places.forEach(function (p) {
        var idx = (parseInt(p.place, 10) || 0) - 1;
        if (idx < 0 || idx >= pl.length) return;
        if (covered[pl[idx]]) return; // gp 已覆盖该队 → 不重复发钱
        out[pl[idx]] = (out[pl[idx]] || 0) + (Number(p.amt) || 0);
      });
    }
    return out;
  }

  /* 下一节点为大阶段时的「喂块队伍」（DESIGN §2：块 src 就是前一节点的晋级线语义）。
     就绪 → Stage.blockSrcTeams；未就绪 → 估算（topN/rankRange 按前一节点当前名次段、
     eliminated 按收集估算），失败一律 []（调用方按 0 处理）。 */
  function blockInTeams(t, nd) {
    var blk = nd && nd.blk;
    if (!blk) return [];
    try { return Stage.blockSrcTeams(t, blk) || []; } catch (e) { /* 来源未就绪 → 下方估算 */ }
    var src = blk.src || { mode: 'all' };
    var mode = src.mode || 'all';
    if (mode === 'eliminated') {
      try { return Stage.collectEliminated(t, blk, false) || []; } catch (e2) { return []; }
    }
    if (mode !== 'topN' && mode !== 'rankRange') return [];
    try {
      var seqB = Stage.nodeSeq(t), biB = -1;
      for (var iB = 0; iB < seqB.length; iB++) {
        if (seqB[iB].type === 'block' && seqB[iB].blk.id === blk.id) { biB = iB; break; }
      }
      if (biB <= 0) return [];
      var pnB = seqB[biB - 1];
      var prevB = pnB.type === 'stage' ? pnB.st : pnB.stages[pnB.stages.length - 1];
      if (!prevB) return [];
      var plB = FT.placements(prevB);
      if (mode === 'topN') {
        var nB = UT.clamp(parseInt(src.n, 10) || 4, 1, 64);
        return plB.slice(0, nB);
      }
      var rfB = UT.clamp(parseInt(src.from, 10) || 1, 1, 64);
      var rtB = UT.clamp(parseInt(src.to, 10) || rfB, rfB, 64);
      return plB.slice(rfB - 1, rtB);
    } catch (e3) { return []; }
  }

  /* 非最终阶段的晋级数：下一节点来源队伍数，钳到 0..N-1（N=本阶段队伍数）；无下一阶段按 0。
     下一节点经 Stage.nextNodeOf 取（块场景按 DESIGN §2 用块名额，修复 flat idx+1 遗留）。 */
  function prizeAdvCount(t, st) {
    var N = (st.teamIds || []).length;
    var nd = null;
    try { nd = Stage.nextNodeOf(t, st); } catch (e) { nd = null; }
    if (!nd) return 0;
    var adv = 0;
    try {
      adv = (nd.type === 'stage' ? Stage.previewSrc(t, nd.st) : blockInTeams(t, nd)).length;
    } catch (e) { adv = 0; }
    return Math.max(0, Math.min(adv, N - 1));
  }

  /* 按总奖金自动换算各名次金额，返回 places 数组。
     finalStyle（最终阶段/单阶段赛事）：默认比例 25/10/7/5/4/3/2.5/2 给第1~8名，第9名起每名 1.5%；
       总和>100% 时等比缩到 100%；amt=round(total*pct/100)，最后一条补差使合计恰好 total。
     其余阶段：只奖励被淘汰（未晋级）的队伍，晋级名次之后均分（最后一条补差）。 */
  function autoSplitPrize(t, st, total) {
    total = Math.round(Number(total) || 0);
    if (total <= 0) return { places: [], gp: [] };
    var N = (st.teamIds || []).length;
    if (N <= 0) return { places: [], gp: [] };
    var places = [];
    var k;
    if (st.kind === 'final' || t.stages.length === 1) {
      var pcts = [25, 10, 7, 5, 4, 3, 2.5, 2];
      for (var i = 9; i <= N; i++) pcts.push(1.5);
      var sum = 0;
      pcts.forEach(function (p) { sum += p; });
      if (sum > 100) pcts = pcts.map(function (p) { return p * 100 / sum; });
      var acc = 0;
      for (k = 0; k < N; k++) {
        var amt = Math.round(total * pcts[k] / 100);
        places.push({ place: k + 1, amt: amt });
        acc += amt;
      }
      places[places.length - 1].amt = total - (acc - places[places.length - 1].amt);
      return { places: places, gp: [] };
    }
    var adv = prizeAdvCount(t, st);
    var elim = N - adv;
    if (elim <= 0) return { places: [], gp: [] };
    // 分组阶段：按组内名次分档、递减（组3 > 组4 > …），同档每队相同（V1.0.2.67）。
    // 本版改为直接产出 gp 档 [{gp,amt}]：发奖按队伍当时的组内名次结算，不再展开成会漂移的全局名次。
    var gR = gpGroupRows(st);
    if (gR && gR.length > 1) {
      var advSet = {};
      var ndS = null;
      try { ndS = Stage.nextNodeOf(t, st); } catch (eS) { ndS = null; } // 块场景按 DESIGN §2（修复 flat idx+1）
      if (ndS) {
        try {
          var advArrS = ndS.type === 'stage' ? Stage.previewSrc(t, ndS.st) : blockInTeams(t, ndS);
          advArrS.forEach(function (x) { advSet[x] = 1; });
        } catch (e) { /* 估算失败走兜底 */ }
      }
      var plAll = FT.placements(st);
      var tiers = {}; // 组内名次 -> 该档被淘汰队伍数
      plAll.forEach(function (tid, ix) {
        if (advSet[tid]) return;
        var gp = -1;
        for (var g2 = 0; g2 < gR.length; g2++) {
          var p2 = -1;
          gR[g2].forEach(function (rr2, ix2) { if (rr2.tid === tid) p2 = ix2 + 1; });
          if (p2 > 0) { gp = p2; break; }
        }
        if (gp < 0) return;
        tiers[gp] = (tiers[gp] || 0) + 1;
      });
      var gps = Object.keys(tiers).map(Number).sort(function (a, b) { return a - b; });
      if (gps.length) {
        var wsum = 0;
        gps.forEach(function (g3, i3) { wsum += (gps.length - i3) * tiers[g3]; });
        var outG = [], accG = 0;
        gps.forEach(function (g3, i3) {
          var perT = wsum ? Math.round(total * (gps.length - i3) / wsum) : 0;
          outG.push({ gp: g3, amt: perT });
          accG += perT * tiers[g3];
        });
        // 残差微调（每队同额）：从末档往前逐档每队 ±k，使 Σ(amt×该档队伍数) 尽量 = total
        var resG = total - accG, giG = outG.length - 1, stallG = 0;
        while (resG !== 0 && stallG < outG.length) {
          var cntG = tiers[outG[giG].gp] || 1;
          var stepG = resG > 0 ? Math.floor(resG / cntG) : Math.ceil(resG / cntG);
          if (stepG !== 0) { outG[giG].amt += stepG; resG -= stepG * cntG; stallG = 0; }
          else { stallG++; giG = giG - 1; if (giG < 0) giG = outG.length - 1; }
        }
        return { places: [], gp: outG };
      }
      // 淘汰队伍归档失败 → 走下方均分兜底
    }
    var per = Math.floor(total / elim);
    for (k = 0; k < elim; k++) {
      places.push({ place: adv + 1 + k, amt: k === elim - 1 ? total - per * (elim - 1) : per });
    }
    return { places: places, gp: [] };
  }

  /* 奖金池二级弹窗内容（total/places/gp 缺省时读 st.prize；gp=组内名次档） */
  function prizeModalHTML(t, st, total, places, gp) {
    var finalStyle = st.kind === 'final' || t.stages.length === 1;
    // 组数：草稿未分组时按配置推（V1.0.2.67，否则分组下拉不出现）
    var gcntQ = (st.groups && st.groups.length > 1) ? st.groups.length
      : (parseInt(st.config && st.config.groups, 10) || 1);
    var gsQ = 0;
    if (gcntQ > 1) {
      if (st.groups && st.groups.length) {
        st.groups.forEach(function (gq) { if (gq.length > gsQ) gsQ = gq.length; });
      } else {
        gsQ = Math.ceil((st.teamIds || []).length / gcntQ); // 草稿：均分近似
      }
    }
    if (total == null) total = st.prize ? st.prize.total : 0;
    if (places == null) places = (st.prize && st.prize.places) || [];
    if (gp == null) gp = (st.prize && st.prize.gp) || [];
    total = Math.round(Number(total) || 0);
    var html = '<div class="frow"><span class="flabel">总奖金</span>' +
      '<input class="inp num" id="pzTotal" type="number" min="0" value="' + total + '"> 元</div>' +
      '<div class="frow"><span class="flabel"></span>' +
      '<button class="btn" data-act="prize-auto">按总奖金自动换算</button></div>' +
      '<p class="hint">' + (finalStyle
        ? '默认比例：冠军25%、亚军10%、季军7%……合计100%；修改总奖金会重新换算'
        : '本阶段只奖励被淘汰（未晋级）的队伍；分组阶段自动按组内名次递减分档') + '</p>' +
      (gp.length ? '<p class="hint">组内档绑定「组内第N名」，发奖按各队当时的组内名次结算（不随全局名次漂移）；' +
        '总奖金实时联动只计下方名次行，组内档在保存时按各档当前队伍数计入</p>' : '') +
      // 快捷调整（V1.0.2.67）：区间统一定价 + 分组阶段按组内名次批量定价
      '<div class="pzquick"><span class="dim">快捷</span>' +
      '第 <input class="inp num" id="pzqa" type="number" min="1" placeholder="起"> ~ ' +
      '<input class="inp num" id="pzqb" type="number" min="1" placeholder="止"> 名 每队 ' +
      '<input class="inp num" id="pzqx" type="number" min="0" placeholder="金额"> 元 ' +
      '<button class="btn-mini" data-act="prize-qrange">应用</button>' +
      (gsQ ? '<span class="dim">｜组内第</span> ' +
        '<select class="sel" id="pzqg">' + (function () {
          var ops = '';
          for (var gq2 = 1; gq2 <= gsQ; gq2++) ops += '<option value="' + gq2 + '">第 ' + gq2 + ' 名</option>';
          return ops;
        })() + '</select> <span class="dim">每队</span> ' +
        '<input class="inp num" id="pzqgx" type="number" min="0" placeholder="金额"> 元 ' +
        '<button class="btn-mini" data-act="prize-qgp">应用到该组名次</button>' : '') +
      '</div>' +
      // 头尾定价（V1.0.6.94）：最终阶段=冠军+末位、小组阶段=组内第1名+末位 → 中间线性自动分配
      ((gsQ > 1 || finalStyle) ? '<div class="pzquick"><span class="dim">头尾定价</span>' +
        (gsQ > 1
          ? '<span class="dim">组内第1名</span> <input class="inp num" id="pzhtA" type="number" min="0" placeholder="头名"> 元 ' +
            '<span class="dim">组内末位</span> <input class="inp num" id="pzhtB" type="number" min="0" placeholder="末位"> 元 ' +
            '<button class="btn-mini" data-act="prize-headtail">生成组内档</button>' +
            '<span class="dim">（中间组内名次按线性分配）</span>'
          : '<span class="dim">第1名</span> <input class="inp num" id="pzhtA" type="number" min="0" placeholder="冠军"> 元 ' +
            '<span class="dim">末位</span> <input class="inp num" id="pzhtB" type="number" min="0" placeholder="末位"> 元 ' +
            '<button class="btn-mini" data-act="prize-headtail">生成名次表</button>' +
            '<span class="dim">（中间名次按线性分配）</span>') +
        '</div>' : '');
    if (!places.length && !gp.length) {
      var N = (st.teamIds || []).length;
      var noElim = !finalStyle && (N - prizeAdvCount(t, st)) <= 0;
      html += '<div class="dim">' + (noElim ? '本阶段无淘汰队伍' : '尚未生成：输入总奖金后点自动换算') + '</div>';
    } else {
      // 组内名次档（绑定身份：发奖按队伍当时组内名次结算）
      html += gp.map(function (g) {
        return '<div class="frow"><span class="flabel">组内第' + g.gp + '名（' + pzGpCount(st, g.gp) + '支）每队</span>' +
          '<input class="inp num" data-pzgp="' + g.gp + '" value="' + g.amt + '"> 元</div>';
      }).join('');
      // 全局名次行（与组内档共存；保存时会剔除已被组内档覆盖名次的队伍，避免重复发钱）
      html += places.map(function (p) {
        return '<div class="frow"><span class="flabel">第' + p.place + '名</span>' +
          '<input class="inp num" data-pzplace="' + p.place + '" value="' + p.amt + '"> 元</div>';
      }).join('');
    }
    return html;
  }

  /* 弹窗内名次金额读取 / 合计（V1.0.2.67：总奖金 = Σ 各名次） */
  function pzPlacesFromDOM() {
    var out = [];
    var ins = $('modalBody').querySelectorAll('[data-pzplace]');
    for (var i = 0; i < ins.length; i++) {
      var plc = parseInt(ins[i].getAttribute('data-pzplace'), 10);
      var amt = Math.round(Number(ins[i].value) || 0);
      if (plc > 0) out.push({ place: plc, amt: amt });
    }
    return out;
  }
  /* 弹窗内组内名次档读取（按 gp 升序） */
  function pzGpFromDOM() {
    var out = [];
    var ins = $('modalBody').querySelectorAll('[data-pzgp]');
    for (var i = 0; i < ins.length; i++) {
      var gn = parseInt(ins[i].getAttribute('data-pzgp'), 10);
      var amt = Math.round(Number(ins[i].value) || 0);
      if (gn > 0) out.push({ gp: gn, amt: amt });
    }
    out.sort(function (a, b) { return a.gp - b.gp; });
    return out;
  }
  function pzSumOf(list) {
    var s = 0;
    (list || []).forEach(function (x) { s += x.amt || 0; });
    return s;
  }

  /* 赛事最终排名（生涯卡与赛季积分榜共用口径）：取「赛事结束时总榜名次」= FT.overallStandings 的 rank
     （最终阶段名次 1..F 在前，未进最终阶段的按走得远续排——与总排名面板同源）；
     赛事未结束 → 引擎按当前最深阶段名次排序，即回退「当前最后阶段名次」；
     引擎异常 → 返回 null（调用方退回旧口径）。一次算全 {tid: rank}，避免逐队重算。 */
  function tourFinalRanks(t) {
    var out = {};
    try {
      FT.overallStandings(t).forEach(function (r) { out[r.tid] = r.rank; });
    } catch (e) { return null; }
    return out;
  }

  function careerStats(name) {
    var canon = (Store.aliasOf ? Store.aliasOf(name) : name) || name;
    var group = Store.aliasGroup ? Store.aliasGroup(canon) : [name];
    var res = { name: canon, aliases: group.slice(1), matches: 0, w: 0, l: 0, d: 0, byes: 0, champs: 0, best: null, prize: 0, rows: [], h2h: {} };
    var tours = [];
    try { tours = Store.list(); } catch (e) { tours = []; }
    tours.forEach(function (t) {
      var tms = [];
      t.teams.forEach(function (x) { if (group.indexOf(x.name) >= 0) tms.push(x); });
      if (!tms.length) return;
      var idSet = {};
      tms.forEach(function (x) { idSet[x.id] = 1; });
      var mc = 0, w = 0, l = 0, d = 0, byes = 0, best = null, champ = false, tourPrize = 0;
      var lastIdx = t.stages.length - 1;
      t.stages.forEach(function (s, si) {
        var pzA = stagePrizeAwards(t, s);
        if (pzA) tms.forEach(function (tx) { if (pzA[tx.id]) tourPrize += pzA[tx.id]; });
        (s.matches || []).forEach(function (m) {
          if (m.status === 'bye') {
            if (idSet[m.t1] || idSet[m.t2]) byes++;
            return;
          }
          if (m.status !== 'done') return;
          var mine = idSet[m.t1] ? 1 : (idSet[m.t2] ? 2 : 0);
          if (!mine) return;
          mc++;
          var mineScore = mine === 1 ? m.sa : m.sb;
          var opp = mine === 1 ? m.sb : m.sa;
          if (mineScore > opp) w++;
          else if (mineScore < opp) l++;
          else d++;
          // 跨赛事历史交锋（V1.0.1.64）：对手名按别名归一后合并
          var oppTm = mine === 1 ? findTeam(t, m.t2) : findTeam(t, m.t1);
          if (oppTm) {
            var oppName = Store.aliasOf ? Store.aliasOf(oppTm.name) : oppTm.name;
            if (oppName !== canon) {
              var hh = res.h2h[oppName] = res.h2h[oppName] || { w: 0, l: 0, d: 0, n: 0, last: 0 };
              hh.n++;
              if (mineScore > opp) hh.w++;
              else if (mineScore < opp) hh.l++;
              else hh.d++;
              if ((m.ts || 0) > hh.last) hh.last = m.ts || 0;
            }
          }
        });
        if (s.status === 'done') {
          var pl = FT.placements(s);
          var idx = -1;
          tms.forEach(function (tx) { var k = pl.indexOf(tx.id); if (k >= 0 && (idx < 0 || k < idx)) idx = k; });
          if (idx >= 0) {
            var place = idx + 1;
            if (best == null || place < best) best = place;
            if (place === 1 && (s.kind === 'final' || si === lastIdx)) champ = true;
          }
        }
      });
      if (mc || best != null || tourPrize) {
        /* 逐赛事排名 = 最终排名（总榜名次，tourFinalRanks 共用口径）；
           未结束赛事 = 当前最后阶段名次并标注「进行中」；引擎异常回退旧口径（各阶段名次最小） */
        var frMap = tourFinalRanks(t);
        var rank = null;
        if (frMap) tms.forEach(function (tx) { if (frMap[tx.id] != null && (rank == null || frMap[tx.id] < rank)) rank = frMap[tx.id]; });
        if (rank == null) rank = best;
        var lastSt = t.stages[t.stages.length - 1];
        var jumpSt = null; // 赛事名点击跳转目标：优先最终阶段（kind=final），暂无则最后阶段
        t.stages.forEach(function (s0) { if (s0.kind === 'final') jumpSt = s0; });
        if (!jumpSt) jumpSt = lastSt;
        var ongoing = !lastSt || lastSt.status !== 'done';
        res.matches += mc; res.w += w; res.l += l; res.d += d; res.byes += byes;
        if (rank != null && (res.best == null || rank < res.best)) res.best = rank;
        if (champ) res.champs++;
        res.prize += tourPrize;
        res.rows.push({ tid: t.id, sid: jumpSt ? jumpSt.id : null, tour: t.name, matches: mc, w: w, l: l, d: d, best: rank, ongoing: ongoing, champ: champ, prize: tourPrize });
      }
    });
    return res;
  }

  /* ---------- 高亮队伍（V1.1.42）----------
   * 生涯卡点「高亮此队伍」（最多 4 支）→ 所有赛事预览里标出该队轨迹；
   * 按「队名 + 别名归并」匹配（Store.aliasOf），跨赛事生效；uiPrefs.hlTeams 存规范队名，hlOn 一键开关 */
  function hlCanon(name) {
    try { return ((Store.aliasOf ? Store.aliasOf(name) : name) || name || ''); } catch (e) { return name || ''; }
  }
  function hlList() {
    return Array.isArray(uiPrefs.hlTeams) ? uiPrefs.hlTeams.filter(function (n) { return typeof n === 'string' && n; }) : [];
  }
  function hlActiveSet() {
    if (uiPrefs.hlOn === 0) return null;
    var l = hlList();
    return l.length ? l.map(hlCanon) : null;
  }
  function hlHasName(name) {
    var s = hlActiveSet();
    return !!(s && name && s.indexOf(hlCanon(name)) >= 0);
  }
  function hlHasTid(tid) {
    if (!tid || !CT) return false;
    var tm = findTeam(CT, tid);
    return hlHasName(tm ? tm.name : null);
  }

  /* 本赛事对阵列表（V1.0.4.79）：生涯卡内展示该队在当前赛事的逐场结果，点场次跳明细 */
  function ctFixturesHTML(tid) {
    if (!CT || !tid) return '';
    var rows = [];
    CT.stages.forEach(function (s) {
      (s.matches || []).forEach(function (m) {
        if (m.t1 !== tid && m.t2 !== tid) return;
        if (m.status === 'pending') return;
        var oppTid = m.t1 === tid ? m.t2 : m.t1;
        var opp = oppTid ? findTeam(CT, oppTid) : null;
        var res;
        if (m.status === 'bye') res = '轮空晋级';
        else if (m.status === 'ready') res = '待打';
        else {
          var mine = m.t1 === tid ? m.sa : m.sb;
          var theirs = m.t1 === tid ? m.sb : m.sa;
          res = (mine > theirs ? '胜 ' : mine < theirs ? '负 ' : '平 ') + mine + ':' + theirs;
        }
        rows.push({ sid: s.id, sname: s.name, r: m.round + 1, opp: opp ? opp.name : '待定', res: res, mid: m.id, st: m.status });
      });
    });
    if (!rows.length) return '';
    return '<div class="career-head"><b>本赛事对阵（' + esc(CT.name) + '）</b>' +
      '<span class="dim">点结果跳该场明细</span></div>' +
      '<table class="stand career"><thead><tr><th>阶段</th><th>轮</th><th>对手</th><th>结果</th></tr></thead><tbody>' +
      rows.map(function (x) {
        var linkable = x.st === 'done' || x.st === 'ready';
        var cell = linkable
          ? '<span class="team-link" data-act="jump-match2" data-sid="' + x.sid + '" data-mid="' + x.mid + '">' + esc(x.res) + '</span>'
          : esc(x.res);
        return '<tr><td class="l">' + esc(x.sname) + '</td><td>R' + x.r + '</td>' +
          '<td class="l">' + esc(x.opp) + '</td><td class="l">' + cell + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function teamCardBody(c, extra) {
    var total = c.w + c.l + c.d;
    var rate = total ? (100 * c.w / total).toFixed(1) + '%' : '—';
    var isV0 = !!(Store.isViewer && Store.isViewer());
    var head = '<div class="career-head"><b class="career-name">' + esc(c.name) + '</b>' +
      '<span class="dim">' + c.matches + ' 场 · ' + c.w + ' 胜 ' + c.l + ' 负 ' +
      (c.d ? c.d + ' 平 · ' : '· ') + '胜率 ' + rate + '</span>' +
      '<span class="career-head-acts">' +
      (c.aliases && c.aliases.length ? '<span class="badge" title="已归并的别名队名">别名 ' + c.aliases.length + ' 个</span>' : '') +
      (!isV0 ? '<button class="btn-mini" data-act="career-alias-open" data-name="' + esc(c.name) + '" title="把旧称/简称并入本队，生涯与奖金按同队累计">' + UT.ic('wrench') + ' 别名归并</button>' : '') +
      '<button class="btn-mini' + (hlHasName(c.name) ? ' ok' : '') + '" data-act="career-hl" data-name="' + esc(c.name) + '" title="在所有赛事预览里高亮该队轨迹（最多 4 支，侧栏可一键开关）">' + UT.ic('sparkles') + (hlHasName(c.name) ? ' 取消高亮' : ' 高亮此队伍') + '</button>' +
      '<button class="btn-mini" data-act="prize-board-open" title="全部队伍跨赛事累计奖金排行">' + UT.ic('coins') + ' 奖金榜</button>' +
      '</span></div>' +
      (c.aliases && c.aliases.length ? '<div class="career-alias-line dim">含别名：' + esc(c.aliases.join('、')) + '</div>' : '') +
      '<div class="career-badges">' +
      '<span class="badge ok">' + UT.ic('trophy') + ' 冠军 ' + c.champs + ' 次</span>' +
      (c.best != null ? '<span class="badge">最佳名次 #' + c.best + '</span>' : '') +
      '<span class="badge">参与赛事 ' + c.rows.length + ' 个</span>' +
      (c.byes ? '<span class="badge">轮空 ' + c.byes + ' 次</span>' : '') +
      (c.prize > 0 ? '<span class="badge ok">' + UT.ic('coins') + ' 累计奖金 ' + fmtMoney(c.prize) + '</span>' : '') +
      '</div>';
    if (!c.rows.length) {
      return head + '<div class="empty sm">还没有这支队伍的战绩（按队名跨赛事汇总）。</div>';
    }
    var showPrize = c.prize > 0;
    var rows = c.rows.map(function (r) {
      // 赛事名称可点击：快捷跳到该赛事最终阶段（暂无最终阶段 → 最后阶段）
      var tourCell = r.tid
        ? '<span class="team-link" data-act="career-open-tour" data-id="' + r.tid + '"' +
          (r.sid ? ' data-sid="' + r.sid + '"' : '') +
          ' title="打开该赛事最终阶段（暂无则最后阶段）">' + esc(r.tour) + '</span>'
        : esc(r.tour);
      return '<tr><td class="l">' + tourCell + '</td>' +
        '<td>' + r.matches + '</td>' +
        '<td>' + (r.d ? r.w + '-' + r.l + '-' + r.d : r.w + '-' + r.l) + '</td>' +
        '<td>' + (r.best != null ? '#' + r.best + (r.ongoing ? '（进行中）' : '') : '—') + '</td>' +
        '<td>' + (r.champ ? '' + UT.ic('trophy') + '' : '—') + '</td>' +
        (showPrize ? '<td>' + (r.prize > 0 ? fmtMoney(r.prize) : '—') + '</td>' : '') + '</tr>';
    }).join('');
    var champsHonor = c.rows.filter(function (r) { return r.champ; });
    var honors = champsHonor.map(function (r) {
      return '<span class="honor-item">' + UT.ic('trophy') + ' <span class="team-link" data-act="career-open-tour" data-id="' + r.tid + '"' +
        (r.sid ? ' data-sid="' + r.sid + '"' : '') + ' title="打开该赛事最终阶段">' + esc(r.tour) + '</span>' +
        ' <span class="dim">冠军</span></span>';
    }).join('');
    var honorsBlock = '<div class="subpanel career-honors"><h4>荣誉室 <span class="dim">冠军 ' + c.champs + ' 次</span></h4>' +
      (honors ? '<div class="honor-list">' + honors + '</div>' : '<span class="dim">暂无冠军荣誉（赛事夺冠后自动入室）</span>') + '</div>';
    return head + (extra || '') + '<table class="stand career"><thead><tr>' +
      '<th>赛事</th><th>场次</th><th>战绩（胜-负-平）</th><th>最终排名</th><th>冠军</th>' +
      (showPrize ? '<th>奖金</th>' : '') +
      '</tr></thead><tbody>' + rows + '</tbody></table>' + honorsBlock + h2hBlock(c) +
      '<p class="hint">按队名跨赛事汇总：不同赛事里同名队伍视为同一支战队（可用「别名归并」合并旧称/简称）。「最终排名」=该赛事结束时的总榜名次（未结束=当前最后阶段名次，标进行中）。</p>';
  }

  /* 生涯卡：跨赛事历史交锋（V1.0.1.64） */
  function h2hBlock(c) {
    var h2h = c.h2h || {};
    var keys = Object.keys(h2h);
    if (!keys.length) return '';
    keys.sort(function (a, b) { return h2h[b].n - h2h[a].n || h2h[b].last - h2h[a].last; });
    var top = keys.slice(0, 10);
    var body = top.map(function (k) {
      var h = h2h[k];
      return '<tr><td class="l">' + esc(k) + '</td>' +
        '<td>' + (h.d ? h.w + '-' + h.l + '-' + h.d : h.w + '-' + h.l) + '</td>' +
        '<td>' + h.n + ' 场</td>' +
        '<td class="dim">' + (h.last ? UT.fmtTime(h.last) : '—') + '</td></tr>';
    }).join('');
    return '<div class="career-head"><b>历史交锋（跨赛事）</b>' +
      '<span class="dim">按交手次数排序' + (keys.length > top.length ? ' · 仅列前10' : '') + '</span></div>' +
      '<table class="stand career"><thead><tr><th>对手</th><th>战绩（胜-负-平）</th><th>交手</th><th>最近交手</th></tr></thead>' +
      '<tbody>' + body + '</tbody></table>';
  }

  /* 爆冷指数（点子B，队伍详情弹层内一节，纯展示不改任何排名逻辑）：
     数值 = 实际名次 − 种子位（同空间比较）：负 = 高于预期（黑马）、正 = 低于预期（坠落）、0 = 符合预期。
     名次口径与所点的榜一致并注明：分组榜 = 组内名次（种子位 = 组内种子序），单池榜 = 阶段总名次（种子位 = 阶段种子序）。
     草稿（尚无战绩）= 无该数据 → 隐藏；进行中 → 显示当前位次差并标「进行中」；查不到名次/种子 → 隐藏。 */
  function upsetBlock(t, st, tid) {
    try {
      if (!t || !st || !tid || !st.teamIds || !st.teamIds.length) return '';
      if ((st.status || 'draft') === 'draft') return ''; // 未开赛没有实际表现
      if (st.teamIds.indexOf(tid) < 0) return ''; // 不在本阶段 → 无该数据
      var ty = st.type;
      // ① 定位组（分组阶段）
      var gi = -1;
      var grouped = isGroupedStage(st) && st.groups && st.groups.length > 1;
      if (grouped) {
        for (var qb = 0; qb < st.groups.length; qb++) {
          if (st.groups[qb] && st.groups[qb].indexOf(tid) >= 0) { gi = qb; break; }
        }
        if (gi < 0) return '';
      }
      // ② 榜名次序（与渲染该榜同源：循环/瑞士走 rrRows/swissRows，淘汰走 placements/组内 elimPlacements）
      var rankTids = null, seedU = null;
      if (ty === 'rr') {
        rankTids = (FT.rrRows(st)[gi < 0 ? 0 : gi] || []).map(function (r) { return r.tid; });
      } else if (ty === 'swiss') {
        rankTids = (FT.swissRows(st, gi < 0 ? null : gi) || []).map(function (r) { return r.tid; });
      } else if (ty === 'swissko') {
        rankTids = ((gi < 0 ? FT.swisskoRows(st) : FT.swisskoRows(st, gi)) || []).map(function (r) { return r.tid; });
      } else if (ty === 'crossover') {
        // 交叉淘汰：出线队 = 阶段二淘汰序 vs 出线池交叉序（同空间）；未出线队 = 第一阶段组内/单池名次（同空间种子序）
        var fieldU = FT.crossHasP2(st) ? FT.crossP2(st).teamIds : FT.crossField(st);
        if (fieldU.indexOf(tid) >= 0) {
          rankTids = FT.placements(st);
          seedU = fieldU.slice(); // 口径切换：阶段二总榜（交叉序 = 淘汰签位种子序）
          gi = -1;
        } else {
          var rowsU = crossoverP1Rows(st);
          if (!rowsU) return '';
          rankTids = (rowsU[gi < 0 ? 0 : gi] || []).map(function (r) { return r.tid; });
        }
      } else if (isElimType(st)) {
        if (gi >= 0) {
          // 分组淘汰组内榜（与 elimGroupTables 同源：按组过滤赛程后取组内名次）
          var gmsU = (st.matches || []).filter(function (m) { return m.group === gi; });
          rankTids = FT.elimPlacements(Object.assign({}, st, { matches: gmsU, teamIds: st.groups[gi] }));
        } else {
          rankTids = FT.placements(st);
        }
      } else {
        return ''; // 交叉淘汰等榜口径不同 → 无该数据时隐藏
      }
      if (!rankTids || rankTids.indexOf(tid) < 0) return '';
      // ③ 同空间种子序：组内榜 = 组内种子序，总榜 = 阶段种子序
      var seedTids;
      if (seedU) seedTids = seedU;
      else if (gi >= 0) {
        var inG = {};
        st.groups[gi].forEach(function (x) { inG[x] = 1; });
        seedTids = st.teamIds.filter(function (x) { return inG[x]; });
      } else {
        seedTids = st.teamIds.slice();
      }
      var u = FT.upsetOf(rankTids, seedTids, tid);
      if (!u) return '';
      // ④ 展示（badge 沿用现有 class，不动 css）
      var uL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      var uScope = gi >= 0 ? uL[gi] + ' 组组内名次' : '阶段总名次';
      var uVerdict = u.diff < 0 ? '黑马 · 高于预期' : u.diff > 0 ? '低于预期' : '符合预期';
      var uCls = u.diff < 0 ? ' ok' : u.diff > 0 ? ' run' : '';
      var uRun = st.status === 'done' ? '' : '<span class="badge run">进行中</span>';
      return '<div class="career-head"><b>爆冷指数</b>' +
        '<span class="dim">实际名次 − 种子位 · 口径：' + uScope + '</span></div>' +
        '<div class="career-badges"><span class="badge' + uCls + '">' +
        (u.diff > 0 ? '+' : '') + u.diff + ' · 第 ' + u.rank + ' 名 / 种子 ' + u.seed +
        '（' + uVerdict + '）</span>' + uRun + '</div>';
    } catch (e) {
      return '';
    }
  }

  /* 队名 → 可点击的生涯战绩入口（tid 未知时原样返回） */
  function teamLink(tid, inner) {
    if (!tid) return inner;
    return '<span class="team-link" data-act="team-card" data-tid="' + tid + '">' + inner + '</span>';
  }

  function viewAbout() {
    var log = CHANGELOG.map(function (e) {
      return '<div class="logentry' + (e.cur ? ' cur' : '') + '">' +
        '<div class="logver"><span class="ver">' + e.v + '</span>' +
        (e.cur ? '<span class="badge ok">当前</span>' : '') +
        '<span class="dim">' + e.date + '</span></div>' +
        '<ul class="loglist">' + e.items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
        '</div>';
    }).join('');
    return '<header class="topbar">' +
      '<div class="brand"><button class="brand-home logo-only" data-act="nav-list" title="回到赛事模拟器首页"><span class="logo">◉</span></button>' +
      '<button class="btn ghost" data-act="nav-list">← 列表</button>' +
      '<div><h1>关于</h1><div class="sub">赛事模拟器 · 本地赛事赛制模拟</div></div></div>' +
      '<div class="topbar-acts">' +
      '<button class="btn ghost" data-act="app-settings" title="全局设置">' + UT.ic('settings') + ' 设置</button>' +
      '</div></header>' +
      '<main class="wrap narrow">' +
      '<section class="panel">' +
      '<h2>关于</h2>' +
      '<p class="about-p">一个纯本地运行的赛事赛制模拟网页（对标 Challonge）：循环赛、瑞士轮（可分组）、单败、双败、三败淘汰，多阶段晋级，比分与每盘明细就地录入。' +
      '所有数据只保存在本机浏览器 localStorage，不联网、不上传；同一浏览器多开窗口实时互通。</p>' +
      '<p class="about-p">作者 ID：<b class="about-id">小严</b></p>' +
      '</section>' +
      '<section class="panel">' +
      '<h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +
      '<section class="panel">' +
      '<h2>我的其他项目</h2>' +
      '<a class="about-link" href="https://xiaoyan23.github.io/" target="_blank" rel="noopener">我的其他项目 · https://xiaoyan23.github.io/</a>' +
      '</section>' +
      '<section class="panel">' +
      '<h2>更新日志 <span class="dim">当前版本 Beta V1.1.41.13（Beta 公测阶段）</span></h2>' +
      '<div class="log">' + log + '</div>' +
      '</section>' +
      '</main>';
  }

  /* ---------- 赛季积分榜设置（V1.0.20.x 后续批次）：存储通道 = 全局界面偏好 ow-tournament-ui-v1（沿用现有配置通道，不新增键位体系） ---------- */
  var SB_PTS_DEF = [10, 8, 6, 5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0]; // 第1~16名默认积分：前8沿用旧映射、9~16=0（默认行为不变）
  var SB_COL_DEF = { best: 1, tours: 1, top3: 1, top10: 1, top5: 0, prize: 0 }; // 展示列默认：现状4列 + Top3/Top10 开；Top5/总奖金 关
  /* 展示列定义（积分/冠军 fixed 必选，不进开关表、面板里禁用勾选框关不掉）。
     互斥分段：{冠军} / {第2,3名→Top3} / {第4~10名→Top10}——冠军不计 Top3、2/3名不计 Top10；
     Top5=第4~5名【独立】计数：与 Top10 并存时两列各自数各自的（Top5 ⊂ Top10 区间，注释钦定口径） */
  var SB_COLS = [
    { key: 'pts', label: '积分', fixed: 1 }, { key: 'champs', label: '冠军', fixed: 1 },
    { key: 'best', label: '最佳名次' }, { key: 'tours', label: '参赛' },
    { key: 'top3', label: 'Top3' }, { key: 'top10', label: 'Top10' },
    { key: 'top5', label: 'Top5' }, { key: 'prize', label: '获得总奖金' }
  ];
  function sbPts() { // 当前 1~16 名积分映射（未配置/坏数据 → 默认映射）
    var p = uiPrefs.sbPts;
    return (Array.isArray(p) && p.length === 16) ? p : SB_PTS_DEF;
  }
  function sbColOn(key) {
    var c = uiPrefs.sbCols || {};
    return c[key] == null ? !!SB_COL_DEF[key] : !(c[key] === 0 || c[key] === false);
  }
  function sbActiveCols() { return SB_COLS.filter(function (c) { return c.fixed || sbColOn(c.key); }); }
  /* 设置面板 HTML（首页排行榜展开页与 #/board 二级页共用，右上角 ⚙ 入口切换） */
  function sbCfgHTML() {
    if (!showBoardCfg) return '';
    var inputs = sbPts().map(function (v, i) {
      return '<label style="display:inline-block;margin:2px 6px 2px 0">第' + (i + 1) + '名 ' +
        '<input class="inp num" type="number" step="1" data-sbpts="' + i + '" value="' + v + '" style="width:66px"></label>';
    }).join('');
    var cols = SB_COLS.map(function (c) {
      return '<label style="display:inline-block;margin:2px 10px 2px 0"' + (c.fixed ? ' title="固定列，不可关闭"' : '') + '>' +
        '<input type="checkbox" data-sbcol="' + c.key + '"' + (c.fixed ? ' disabled checked' : (sbColOn(c.key) ? ' checked' : '')) + '> ' +
        esc(c.label) + (c.fixed ? '（必选）' : '') + '</label>';
    }).join('');
    return '<div id="sbCfg" style="border:1px dashed #999;border-radius:6px;padding:8px 10px;margin:0 0 8px">' +
      '<div style="font-weight:600;margin-bottom:4px">积分（第1~16名 · 保存后积分列立即重算）</div>' + inputs +
      '<div style="font-weight:600;margin:8px 0 4px">展示列（积分、冠军固定必选）</div>' + cols +
      '<div style="margin-top:8px"><button class="btn primary" data-act="sb-save">保存</button> ' +
      '<span class="hint">分段互斥：冠军只计「冠军」列 · Top3=仅第2/3名 · Top10=仅第4~10名 · Top5=仅第4~5名（与 Top10 各自独立计数）</span></div></div>';
  }

  /* 🏆 赛季积分榜（V1.0.1.64）：跨赛事聚合已完赛赛事的名次积分。
     best 列 = 各赛事「最终名次」（总榜口径，与生涯卡共用 tourFinalRanks）的最小；
     未结束赛事维持现有逻辑整场不计入（末阶段非 done 即跳过）。
     V1.0.20.x：①积分按第1~16名自定义（默认=旧映射）；②互斥分段计数 冠军/Top3(2,3名)/Top10(4~10名) + 独立 Top5(4~5名)；
     ③展示列开关持久化；④limit 缺省=首页前12队+「展开全部」，limit=true=二级页全量 */
  function seasonBoard(limit) {
    var P = sbPts();
    var agg = {}, any = false;
    try {
      Store.list().forEach(function (t) {
        var last = t.stages[t.stages.length - 1];
        if (!last || last.status !== 'done' || !last.matches.length) return;
        var pl = FT.placements(last);
        var frMap = tourFinalRanks(t); // 全赛事总榜名次（含未进末阶段的队伍）；引擎异常 → null 回退末阶段名次
        /* 名次积分/分段计数/best 一律按「赛事总榜名次」逐队计一次（与 best 列同源 tourFinalRanks）：
           末阶段队伍的总榜名次=其名次位，行为不变；未进末阶段但总榜落在1~16 的队伍
           （末阶段12队→13~16、8队→9~16……）同样逐位加分——修复旧码只遍历末阶段导致的漏计 */
        var entries = frMap
          ? Object.keys(frMap).map(function (tid) { return [tid, frMap[tid]]; })
          : pl.map(function (tid, i) { return [tid, i + 1]; }); // 回退：引擎异常 → 仅末阶段名次
        entries.forEach(function (ent) {
          var tid = ent[0], place = ent[1];
          var tm = findTeam(t, tid);
          if (!tm) return;
          any = true;
          var a = agg[tm.name] = agg[tm.name] ||
            { name: tm.name, pts: 0, champs: 0, top3: 0, top10: 0, top5: 0, best: 99, tours: 0, prize: 0 };
          a.tours++;
          a.pts += place >= 1 && place <= P.length ? (Number(P[place - 1]) || 0) : 0; // 按总榜名次位取分，1~16外=0
          if (place === 1) a.champs++;            // 互斥分段：冠军只进冠军列，不计 Top3/Top10/Top5
          else if (place <= 3) a.top3++;           // 第2、3名 → Top3
          else if (place <= 10) a.top10++;         // 第4~10名 → Top10（冠军与2/3名都不计）
          if (place >= 4 && place <= 5) a.top5++;  // Top5=第4~5名独立计数（与 Top10 并存时两列各自计数）
          if (place < a.best) a.best = place;      // 最终名次（总榜口径，与生涯卡 tourFinalRanks 同源）
        });
        // 获得总奖金：各赛事/阶段奖金池按发放表结算到队名（gp 档 + 名次档，仅 done 阶段）
        try {
          var aw = stagePrizeAwards(t, last);
          if (aw) Object.keys(aw).forEach(function (tid) {
            var tm = findTeam(t, tid);
            if (tm && agg[tm.name]) agg[tm.name].prize += Number(aw[tid]) || 0;
          });
        } catch (e) { /* 奖金结算失败不影响积分榜 */ }
      });
    } catch (e) { return ''; }
    if (!any) return '';
    var all = Object.keys(agg).map(function (k) { return agg[k]; })
      .sort(function (a, b) { return b.pts - a.pts || a.best - b.best || b.champs - a.champs; });
    var total = all.length;
    var arr = limit ? all : all.slice(0, 12); // 首页默认 12 队，二级页全量
    var cols = sbActiveCols();
    var medals = ['' + UT.ic('award') + '', '' + UT.ic('award') + '', '' + UT.ic('award') + ''];
    function cellVal(a, key) {
      switch (key) {
        case 'pts': return '<b>' + a.pts + '</b>';
        case 'champs': return '' + a.champs;
        case 'best': return '#' + a.best;
        case 'tours': return '' + a.tours;
        case 'top3': return '' + a.top3;
        case 'top10': return '' + a.top10;
        case 'top5': return '' + a.top5;
        case 'prize': return fmtMoney(a.prize);
      }
      return '';
    }
    var rows = arr.map(function (a, i) {
      return '<tr' + (i < 3 ? ' class="qline"' : '') + '>' +
        '<td>' + (i < 3 ? medals[i] + ' ' : '') + (i + 1) + '</td>' +
        '<td class="l"><span class="team-link" data-act="team-name" data-name="' + esc(a.name) + '">' + esc(a.name) + '</span></td>' +
        cols.map(function (c) { return '<td>' + cellVal(a, c.key) + '</td>'; }).join('') + '</tr>';
    }).join('');
    var thead = '<th>#</th><th>队伍</th>' + cols.map(function (c) { return '<th>' + esc(c.label) + '</th>'; }).join('');
    var expand = limit ? '' : '<div style="margin-top:6px"><button class="btn ghost" data-act="board-expand">' +
      '展开全部（共 ' + total + ' 队）</button> <span class="hint">首页显示前 12 队 · 展开进二级页看全部</span></div>';
    return '<section class="panel" id="sbBoard"><h2 style="display:flex;justify-content:space-between;align-items:center">' +
      '<span>' + UT.ic('trophy') + ' 赛季积分榜</span>' +
      '<button class="btn ghost" data-act="sb-settings" title="积分（1~16名）与展示列设置">' + UT.ic('settings') + ' 设置</button></h2>' +
      sbCfgHTML() +
      '<table class="stand"><thead><tr>' + thead + '</tr></thead>' +
      '<tbody>' + rows + '</tbody></table>' + expand +
      '<p class="hint">跨赛事聚合：每项已完赛赛事按「最终总榜名次」逐位计分（含未进末阶段的队伍，如末阶段12队时第13~16名同样计分；第1~16名默认 10/8/6/5/4/3/2/1，第9~16名 0 分，可在 ' + UT.ic('settings') + ' 设置逐名次自定义），按队名汇总；' +
      '计数列分段互斥——冠军只进「冠军」列、Top3 只数第2/3名、Top10 只数第4~10名、Top5 只数第4~5名（与 Top10 并存时各自独立计数）；点队名看生涯战绩。</p></section>';
  }

  /* 赛季积分榜二级页（#/board）：全部队伍（不封顶），吃同一套积分/展示列设置；第三 Tab 为跨赛事联赛 */
  function viewBoard() {
    var sub = boardTab === 'data' ? '' + UT.ic('chart') + ' 跨赛事数据中心 · 总榜与交手矩阵'
      : boardTab === 'league' ? '' + UT.ic('shield') + ' 跨赛事升降级联赛 · 赛季积分与升降级'
      : '' + UT.ic('trophy') + ' 赛季积分榜 · 全部队伍';
    return '<header class="topbar">' +
      '<div class="brand"><button class="brand-home" data-act="nav-list" title="回到赛事模拟器首页">' +
      '<span class="logo">◉</span><span><h1>赛事模拟器</h1><div class="sub">' + sub + '</div></span></button></div>' +
      '<div class="topbar-acts"><button class="btn' + (boardTab === 'season' ? ' primary' : ' ghost') +
      '" data-act="board-tab" data-v="season">' + UT.ic('trophy') + ' 赛季积分榜</button>' +
      '<button class="btn' + (boardTab === 'data' ? ' primary' : ' ghost') +
      '" data-act="board-tab" data-v="data">' + UT.ic('chart') + ' 数据中心</button>' +
      '<button class="btn' + (boardTab === 'league' ? ' primary' : ' ghost') +
      '" data-act="board-tab" data-v="league">' + UT.ic('shield') + ' 联赛</button>' +
      '<button class="btn ghost" data-act="nav-list">← 返回首页</button></div></header>' +
      '<main class="wrap">' + (boardTab === 'data' ? dataCenterHTML() : boardTab === 'league' ? leagueHTML() : seasonBoard(true)) + '</main>';
  }

  /* ---------- 🏟️ 跨赛事升降级联赛（大范围 1）：数据存 db.leagues（随整库备份/导入/多开同步）
     模型：league { id, name, slots(1/2/3 每级升降名额), cur(当前赛季id), seasons:[ { id, name, closed, closedAt, champ, moves, divs:[ { id, name, teams:[队名] } ] } ] }
     积分：沿用赛季积分榜 sbPts() 1~16 名映射，按「赛事最终总榜名次」(tourFinalRanks) 逐位计分，按队名聚合；
     赛事归属：t.league = { lid, sid, did }（赛事页「⋯ 更多 → 🏟️ 联赛归属」标记）。
     结算：相邻级别按积分榜顺序交换——下级前 N 名升、上级末 N 名降（N=min(slots, 人数-1)），生成下一赛季并复制名单。
     与现有「赛季积分榜」「数据中心」「附加赛/LCQ」互不影响。 ---------- */
  function lgStore() {
    var d = Store.raw();
    if (!d) return {};
    if (!d.leagues || typeof d.leagues !== 'object' || Array.isArray(d.leagues)) d.leagues = {};
    return d.leagues;
  }
  function lgAll() {
    var r = lgStore();
    return Object.keys(r).map(function (k) { return r[k]; })
      .filter(function (x) { return x && typeof x === 'object' && Array.isArray(x.seasons); })
      .sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
  }
  function lgById(id) { var r = lgStore(); return (id && r[id] && typeof r[id] === 'object') ? r[id] : null; }
  function lgSeason(lg, sid) {
    if (!lg || !Array.isArray(lg.seasons) || !lg.seasons.length) return null;
    var want = sid || lg.cur;
    for (var i = 0; i < lg.seasons.length; i++) if (lg.seasons[i].id === want) return lg.seasons[i];
    return lg.seasons[lg.seasons.length - 1];
  }
  function lgSlots(lg) { var n = parseInt(lg && lg.slots, 10); return (n === 2 || n === 3) ? n : 1; }
  function lgDate(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  /* 某个级别本赛季积分榜：归属该联赛/赛季/级别的已完赛赛事按总榜名次计分（含名单内未赛队 0 分，以及赛事出现的新队） */
  function lgDivStandings(lg, season, div) {
    var P = sbPts(), agg = {}, tours = [];
    var need = {};
    ((div && div.teams) || []).forEach(function (nm) { if (nm) need[nm] = 1; });
    Store.list().forEach(function (t) {
      var lb = t.league;
      if (!lb || lb.lid !== lg.id || lb.sid !== season.id || lb.did !== div.id) return;
      var last = t.stages[t.stages.length - 1];
      var done = !!(last && last.status === 'done' && last.matches && last.matches.length);
      tours.push({ t: t, done: done });
      if (!done) return;
      var pl = FT.placements(last), fr = null;
      try { fr = tourFinalRanks(t); } catch (e) { fr = null; }
      var entries = fr ? Object.keys(fr).map(function (tid) { return [tid, fr[tid]]; })
        : pl.map(function (tid, i) { return [tid, i + 1]; });
      entries.forEach(function (ent) {
        var tm = findTeam(t, ent[0]);
        if (!tm) return;
        var place = ent[1];
        var a = agg[tm.name] = agg[tm.name] ||
          { name: tm.name, pts: 0, tours: 0, champs: 0, best: 99, inList: !!need[tm.name] };
        a.tours++;
        a.pts += place >= 1 && place <= P.length ? (Number(P[place - 1]) || 0) : 0;
        if (place === 1) a.champs++;
        if (place < a.best) a.best = place;
      });
    });
    Object.keys(need).forEach(function (nm) {
      if (!agg[nm]) agg[nm] = { name: nm, pts: 0, tours: 0, champs: 0, best: 99, inList: true };
    });
    // 排序与赛季积分榜一致：积分 ↓ → 最佳名次 ↑ → 冠军数 ↓ → 队名
    var rows = Object.keys(agg).map(function (k) { return agg[k]; }).sort(function (a, b) {
      return b.pts - a.pts || a.best - b.best || b.champs - a.champs || a.name.localeCompare(b.name, 'zh');
    });
    rows.forEach(function (r, i) { r.rank = i + 1; });
    return { rows: rows, tours: tours };
  }
  /* 结算方案（只算不改）：每级积分榜 → 相邻级别交换名单 → 下一赛季名单 + 总冠军 */
  function lgSettlePlan(lg) {
    var season = lgSeason(lg, null);
    if (!season) return { err: '没有可结算的赛季' };
    if (season.closed) return { err: '当前赛季已结算' };
    var divs = season.divs || [];
    if (!divs.length) return { err: '联赛没有级别' };
    var slots = lgSlots(lg);
    var st = divs.map(function (dv) { return { div: dv, stand: lgDivStandings(lg, season, dv) }; });
    var names = st.map(function (x) { return x.stand.rows.map(function (r) { return r.name; }); });
    var sizes = names.map(function (a) { return a.length; });
    // u[i]=级别 i 与上级 i-1 之间的交换人数（i=1..n-1）：不超过名额，且双方各自至少留 1 队
    var u = [0];
    for (var i = 1; i < st.length; i++) u[i] = Math.max(0, Math.min(slots, sizes[i - 1] - 1, sizes[i] - 1));
    // 中间级同时与上级、下级交换：前 u[i] 与后 u[i+1] 不能重叠（不能既升又降）
    for (var j = 1; j < st.length - 1; j++) {
      var over = u[j] + u[j + 1] - sizes[j];
      if (over > 0) u[j + 1] = Math.max(0, u[j + 1] - over);
    }
    var newLists = names.map(function (a) { return a.slice(); });
    var moves = [];
    for (var k = 1; k < st.length; k++) {
      var n = u[k];
      if (!n) continue;
      var upGo = names[k].slice(0, n);                                // 下级前 n 名 → 升上级
      var downGo = names[k - 1].slice(names[k - 1].length - n);       // 上级末 n 名 → 降下级
      upGo.forEach(function (nm) {
        var ix = newLists[k].indexOf(nm); if (ix >= 0) newLists[k].splice(ix, 1);
        newLists[k - 1].push(nm);
        moves.push({ name: nm, from: st[k].div.name, to: st[k - 1].div.name, dir: 'up' });
      });
      downGo.forEach(function (nm) {
        var ix = newLists[k - 1].indexOf(nm); if (ix >= 0) newLists[k - 1].splice(ix, 1);
        newLists[k].push(nm);
        moves.push({ name: nm, from: st[k - 1].div.name, to: st[k].div.name, dir: 'down' });
      });
    }
    var topRows = st[0].stand.rows;
    var champ = (topRows.length && topRows[0].tours > 0) ? topRows[0].name : null; // 最高级积分第一（须有完赛赛事）
    return { lg: lg, season: season, st: st, newLists: newLists, moves: moves, champ: champ, slots: slots };
  }
  /* 执行结算：旧赛季封存（记录冠军/升降）+ 生成下一赛季（同级别结构、新名单），当前赛季切到新赛季 */
  function lgSettleApply(lg, plan) {
    if (!plan || plan.err) return null;
    var season = plan.season, now = Date.now();
    season.closed = 1; season.closedAt = now;
    season.champ = plan.champ || null;
    season.moves = plan.moves.slice();
    var sid = UT.uid('ls');
    var ndivs = plan.st.map(function (x, i) { return { id: x.div.id, name: x.div.name, teams: plan.newLists[i].slice() }; });
    lg.seasons.push({ id: sid, name: '第 ' + (lg.seasons.length + 1) + ' 赛季', createdAt: now, closed: 0, moves: [], divs: ndivs });
    lg.cur = sid;
    Store.save();
    return sid;
  }
  /* 联赛列表视图 */
  function leagueListView(lgs) {
    var btn = Store.isViewer() ? '' : '<button class="btn primary" data-act="lg-new">＋ 新建联赛</button>';
    var cards = lgs.length ? lgs.map(function (lg) {
      var sn = lgSeason(lg, null);
      var nT = 0;
      (sn ? (sn.divs || []) : []).forEach(function (d) { nT += (d.teams || []).length; });
      var closed = sn && sn.closed;
      return '<div class="panel lg-card"><h2 style="margin:0 0 6px">' + UT.ic('shield') + ' ' + esc(lg.name) +
        '<span class="dim" style="font-weight:400;font-size:12px"> · ' + esc(sn ? sn.name : '') + '</span></h2>' +
        '<div class="hint">' + (sn ? (sn.divs || []).length + ' 个级别 · 共 ' + nT + ' 支队伍 · ' : '') +
        (closed ? '当前赛季已结算' + (sn.champ ? ' · ' + UT.ic('trophy') + ' 总冠军 ' + esc(sn.champ) : '') : '当前赛季进行中') +
        ' · 每级升级 ' + lgSlots(lg) + ' / 降级 ' + lgSlots(lg) + '</div>' +
        '<div class="addbar" style="margin-top:8px"><button class="btn primary" data-act="lg-open" data-lid="' + lg.id + '">进入</button>' +
        (Store.isViewer() ? '' : '<button class="btn ghost" data-act="lg-del" data-lid="' + lg.id + '">删除</button>') +
        '</div></div>';
    }).join('') : '<div class="empty sm">还没有联赛。新建一个联赛，把多个赛事归属到赛季与级别，按积分自动升降级。</div>';
    return '<section class="panel"><h2 style="display:flex;justify-content:space-between;align-items:center">' +
      '<span>' + UT.ic('shield') + ' 跨赛事升降级联赛</span>' + btn + '</h2>' +
      '<p class="hint">一个联赛下分若干赛季、每赛季分若干级别（自上而下递减）。在赛事页「⋯ 更多 → ' + UT.ic('shield') + ' 联赛归属」把赛事标记到某赛季某级别，' +
      '赛事完赛后按「最终总榜名次」计入该级别积分榜（沿用赛季积分榜 1~16 名积分映射）。赛季结束点「结算」按名额自动升降级并生成下一赛季；最高级别赛季积分第一为赛季总冠军。</p>' +
      cards + '</section>';
  }
  /* 联赛详情视图：赛季切换 + 各级别积分榜（升降区着色）+ 结算 */
  function leagueDetailHTML(lg) {
    if (!lg) return leagueListView([]);
    var season = lgSeason(lg, leagueSid);
    var isCur = !!(season && season.id === lg.cur);
    var editable = isCur && !Store.isViewer();
    var slots = lgSlots(lg);
    var sOpts = lg.seasons.slice().reverse().map(function (s) {
      return '<option value="' + s.id + '"' + (season && s.id === season.id ? ' selected' : '') + '>' +
        esc(s.name) + (s.closed ? ' · 已结算' : ' · 进行中') + '</option>';
    }).join('');
    var head = '<div class="addbar" style="margin-bottom:8px"><button class="btn ghost" data-act="lg-back">← 联赛列表</button>' +
      '<b style="font-size:16px">' + UT.ic('shield') + ' ' + esc(lg.name) + '</b>' +
      '<span class="dim">赛季</span><select class="sel" id="lgSeasonSel">' + sOpts + '</select>' +
      (Store.isViewer() ? '' : '<button class="btn ghost" data-act="lg-settings" data-lid="' + lg.id + '">' + UT.ic('settings') + ' 联赛设置</button>') +
      '</div>';
    var status;
    if (season && season.closed) {
      status = '<div class="panel lg-banner closed">✓ 赛季已结算（' + lgDate(season.closedAt) + '）' +
        (season.champ ? ' · ' + UT.ic('trophy') + ' 赛季总冠军：<b>' + esc(season.champ) + '</b>' : ' · 无总冠军（最高级别无完赛赛事）') +
        (season.moves && season.moves.length ? ' · 升降级 ' + season.moves.length + ' 支队伍' : ' · 无升降级') +
        '<span class="dim"> · 历史赛季只读</span></div>';
    } else if (isCur) {
      status = '<div class="panel lg-banner active">当前赛季进行中（每级升 ' + slots + ' / 降 ' + slots + '，名额可在「' + UT.ic('settings') + ' 联赛设置」改）。' +
        '把赛事归属到本联赛级别后，完赛即按名次自动计分。' +
        (editable ? ' <button class="btn primary" data-act="lg-settle" style="margin-left:8px">' + UT.ic('flag') + ' 结算赛季并生成下一赛季</button>' : '') +
        '</div>';
    } else {
      status = '<div class="panel lg-banner active">历史赛季查看中（非当前赛季，只读）。</div>';
    }
    var cards = ((season && season.divs) || []).map(function (dv, di) {
      var stand = lgDivStandings(lg, season, dv);
      var rows = stand.rows;
      var eff = Math.max(0, Math.min(slots, rows.length - 1));
      var riseN = di > 0 ? eff : 0;                 // 非最高级：前 eff 名升级区
      var dropN = di < season.divs.length - 1 ? eff : 0; // 非最低级：末 eff 名降级区
      var zoneTxt = (di > 0 ? '<span class="lg-tag up">前 ' + eff + ' 名升入上级</span>' : '<span class="lg-tag champ">最高级别 · 第 1 名胜者赛季总冠军</span>') +
        (dropN ? ' <span class="lg-tag down">末 ' + eff + ' 名降入下级</span>' : '');
      var rHtml = rows.length ? rows.map(function (r, ri) {
        var cls = (dropN && ri >= rows.length - dropN) ? 'lg-drop' : (riseN && ri < riseN) ? 'lg-rise' : '';
        return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + (ri + 1) + '</td>' +
          '<td class="l">' + esc(r.name) +
          (r.inList ? '' : ' <span class="dim" title="不在当前名单内：赛事中出现的新队，结算时自动纳入">新</span>') + '</td>' +
          '<td><b>' + r.pts + '</b></td><td>' + r.tours + '</td><td>' + r.champs + '</td>' +
          '<td>' + (r.best === 99 ? '—' : '#' + r.best) + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="dim">本级别还没有队伍与归属赛事，点「✎ 编辑名单」添加队伍，或在赛事页把赛事归属到本级别。</td></tr>';
      var tourHtml = stand.tours.length
        ? '<div class="hint" style="margin-top:6px">本级别赛事：' + stand.tours.map(function (x) {
            return '<span class="team-link" data-act="open-t" data-id="' + x.t.id + '" title="点击打开赛事">' +
              esc(x.t.name) + (x.done ? '（已完赛·已计入）' : '（未完成·不计分）') + '</span>';
          }).join('、') + '</div>'
        : '<div class="hint" style="margin-top:6px">尚无归属赛事：赛事页「⋯ 更多 → ' + UT.ic('shield') + ' 联赛归属」把赛事标记到本级别。</div>';
      return '<section class="panel lg-div"><h2 style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">' +
        '<span>' + esc(dv.name) + ' <span class="dim" style="font-weight:400;font-size:12px">' + rows.length + ' 队 · 名单 ' + (dv.teams || []).length + ' 队</span></span>' +
        (editable ? '<button class="btn ghost" data-act="lg-div-edit" data-did="' + dv.id + '">✎ 编辑名单</button>' : '') +
        '</h2><div style="margin:4px 0 6px">' + zoneTxt + '</div>' +
        '<table class="stand"><thead><tr><th>#</th><th class="l">队伍</th><th>积分</th><th>参赛</th><th>冠军</th><th>最佳</th></tr></thead>' +
        '<tbody>' + rHtml + '</tbody></table>' + tourHtml + '</section>';
    }).join('');
    return head + status + cards +
      '<p class="hint">积分口径与赛季积分榜一致（' + UT.ic('settings') + ' 年度积分映射在首页赛季积分榜的「' + UT.ic('settings') + ' 设置」里调整）；「参赛」= 归属本级别的已完赛赛事数；' +
      '绿色=升级区 / 红色=降级区；「新」= 不在名单内但出现在赛事中的队伍，结算时自动纳入名单。</p>';
  }
  function leagueHTML() {
    if (leagueSel && !lgById(leagueSel)) leagueSel = null;
    if (!leagueSel) return leagueListView(lgAll());
    return leagueDetailHTML(lgById(leagueSel));
  }
  /* 联赛新建 / 设置 / 编辑名单 / 结算 / 赛事归属 弹窗 */
  function openLgNew() {
    if (Store.isViewer()) return;
    openModal('' + UT.ic('shield') + ' 新建联赛',
      '<p class="hint">创建后可在「' + UT.ic('settings') + ' 联赛设置」里改名称、级别与升降名额；初始名单为空，可在各级别「✎ 编辑名单」里粘贴队伍名。</p>' +
      '<div class="frow"><span class="flabel">联赛名称</span><span class="fvalue"><input class="inp" id="lgNName" placeholder="例如：OW 职业联赛" maxlength="24"></span></div>' +
      '<div class="frow"><span class="flabel">级别数</span><span class="fvalue"><select class="sel" id="lgNDivN">' +
      '<option value="2">2 个级别</option><option value="3">3 个级别</option><option value="4">4 个级别</option></select></span></div>' +
      '<div class="frow"><span class="flabel">级别名称</span><span class="fvalue"><input class="inp" id="lgNDivs" value="超级联赛, 甲级联赛" placeholder="用逗号分隔，从高到低"></span></div>' +
      '<div class="frow"><span class="flabel">升降名额</span><span class="fvalue"><select class="sel" id="lgNSlots">' +
      '<option value="1">每级升 1 / 降 1（默认）</option><option value="2">每级升 2 / 降 2</option><option value="3">每级升 3 / 降 3</option></select></span></div>',
      function (root) {
        var nm = ((root.querySelector('#lgNName') || {}).value || '').trim();
        if (!nm) { toast('请输入联赛名称', false); return false; }
        var dn = parseInt((root.querySelector('#lgNDivN') || {}).value, 10) || 2;
        var raw = ((root.querySelector('#lgNDivs') || {}).value || '').split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
        var defs = ['超级联赛', '甲级联赛', '乙级联赛', '丙级联赛'];
        var names = [];
        for (var i = 0; i < dn; i++) names.push(raw[i] || defs[i] || ('第 ' + (i + 1) + ' 级'));
        var slots = parseInt((root.querySelector('#lgNSlots') || {}).value, 10) || 1;
        var r = lgStore();
        var lg = { id: UT.uid('lg'), name: nm, createdAt: Date.now(), slots: slots, cur: '', seasons: [] };
        var sid = UT.uid('ls');
        lg.seasons.push({ id: sid, name: '第 1 赛季', createdAt: Date.now(), closed: 0, moves: [],
          divs: names.map(function (x) { return { id: UT.uid('ld'), name: x, teams: [] }; }) });
        lg.cur = sid;
        r[lg.id] = lg;
        Store.save();
        leagueSel = lg.id; leagueSid = null;
        render();
        toast('已创建联赛：' + lg.name);
      }, '创建');
  }
  function openLgSettings(lg) {
    if (!lg || Store.isViewer()) return;
    var sn = lgSeason(lg, null);
    var divTxt = ((sn && sn.divs) || []).map(function (d) { return d.name; }).join(', ');
    openModal('' + UT.ic('settings') + ' 联赛设置 · ' + esc(lg.name),
      '<div class="frow"><span class="flabel">联赛名称</span><span class="fvalue"><input class="inp" id="lgSName" value="' + esc(lg.name) + '" maxlength="24"></span></div>' +
      '<div class="frow"><span class="flabel">当前赛季名</span><span class="fvalue"><input class="inp" id="lgSSeason" value="' + esc(sn ? sn.name : '第 1 赛季') + '" maxlength="24"></span></div>' +
      '<div class="frow"><span class="flabel">级别名称</span><span class="fvalue"><input class="inp" id="lgSDivs" value="' + esc(divTxt) + '" placeholder="用逗号分隔，从高到低；数量需与现有级别一致"></span></div>' +
      '<div class="frow"><span class="flabel">升降名额</span><span class="fvalue"><select class="sel" id="lgSSlots">' +
      [1, 2, 3].map(function (n) { return '<option value="' + n + '"' + (lgSlots(lg) === n ? ' selected' : '') + '>每级升 ' + n + ' / 降 ' + n + '</option>'; }).join('') +
      '</select></span></div>',
      function (root) {
        var nm = ((root.querySelector('#lgSName') || {}).value || '').trim();
        if (!nm) { toast('联赛名称不能为空', false); return false; }
        lg.name = nm;
        lg.slots = parseInt((root.querySelector('#lgSSlots') || {}).value, 10) || 1;
        var sName = ((root.querySelector('#lgSSeason') || {}).value || '').trim();
        if (sn && sName) sn.name = sName;
        var dn = ((root.querySelector('#lgSDivs') || {}).value || '').split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
        if (sn && dn.length === sn.divs.length) {
          sn.divs.forEach(function (dv, i) { dv.name = dn[i]; });
          // 同级别在所有赛季里保持同名（换赛季后仍一致）
          lg.seasons.forEach(function (s2) {
            (s2.divs || []).forEach(function (dv2, i2) {
              for (var q = 0; q < sn.divs.length; q++) if (sn.divs[q].id === dv2.id) dv2.name = dn[q];
            });
          });
        } else if (dn.length) toast('级别数量与现有不一致，级别名称未改', false);
        Store.save(); render();
      }, '保存');
  }
  function openLgDivEdit(lg, did) {
    if (!lg || Store.isViewer()) return;
    var sn = lgSeason(lg, null);
    if (!sn || sn.closed) { toast('历史赛季只读，不能改名单', false); return; }
    var dv = (sn.divs || []).filter(function (x) { return x.id === did; })[0];
    if (!dv) return;
    var stand = lgDivStandings(lg, sn, dv);
    var cur = stand.rows.map(function (r) { return r.name; });
    openModal('✎ 编辑名单 · ' + esc(sn.name) + ' · ' + esc(dv.name),
      '<p class="hint">每行一个队伍名（一队一行），保存时自动去重；当前积分榜中出现的赛事新队已预填。名单只影响本级别归属与升降级结算，不改动任何赛事数据。</p>' +
      '<textarea class="inp area" id="lgDivTeams" rows="9">' + esc(cur.join('\n')) + '</textarea>',
      function () {
        var ta = $('lgDivTeams');
        var arr = String((ta && ta.value) || '').split(/[\r\n]+/).map(function (x) { return x.trim(); });
        var out = [], seen = {};
        arr.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } });
        dv.teams = out;
        Store.save(); render();
        toast('已保存「' + dv.name + '」名单（' + out.length + ' 队）');
      }, '保存名单');
  }
  function openLgSettle(lg) {
    if (!lg || Store.isViewer()) return;
    var plan = lgSettlePlan(lg);
    if (plan.err) { toast(plan.err, false); return; }
    var html = '<p class="hint">结算后旧赛季封存为只读并记录赛季总冠军，同时自动生成下一赛季（按下方升降结果复制各级别名单）。此操作不可自动撤销，继续前可先导出备份。</p>' +
      '<div style="margin:6px 0"><b>赛季总冠军：</b>' + (plan.champ ? '' + UT.ic('trophy') + ' ' + esc(plan.champ) : '—（最高级别无完赛赛事）') + '</div>' +
      '<div style="margin:6px 0"><b>升降级（每级名额 ' + plan.slots + '）：</b></div>' +
      (plan.moves.length ? '<table class="stand"><thead><tr><th>队伍</th><th>方向</th><th class="l">变动</th></tr></thead><tbody>' +
        plan.moves.map(function (m) {
          return '<tr><td class="l">' + esc(m.name) + '</td><td>' + (m.dir === 'up' ? '↑ 升级' : '↓ 降级') + '</td>' +
            '<td class="l">' + esc(m.from) + ' → ' + esc(m.to) + '</td></tr>';
        }).join('') + '</tbody></table>'
        : '<p class="hint">本次无升降级（级别队伍不足或名额为 0）。</p>') +
      '<div style="margin:10px 0 4px"><b>下一赛季名单预览：</b></div>' +
      plan.st.map(function (x, i) {
        return '<div style="margin:4px 0"><span class="dim">' + esc(x.div.name) + '（' + plan.newLists[i].length + ' 队）：</span>' +
          esc(plan.newLists[i].join('、') || '—') + '</div>';
      }).join('');
    openModal('' + UT.ic('flag') + ' 结算赛季 · ' + esc(lg.name) + ' · ' + esc(plan.season.name), html, function () {
      var sid = lgSettleApply(lg, plan);
      if (!sid) return;
      leagueSid = null; render();
      toast('赛季已结算，已生成「' + lgSeason(lg, sid).name + '」' + (plan.champ ? ' · 总冠军 ' + plan.champ : ''));
    }, '确认结算并生成下一赛季', 'modal-wide');
  }
  /* 赛事联赛归属：写 t.league = { lid, sid, did }（不校验/不改赛事其它数据） */
  function lgFillBindSelects(root) {
    if (!root) return;
    var lSel = root.querySelector('#lgBindLeague'), sSel = root.querySelector('#lgBindSeason'), dSel = root.querySelector('#lgBindDiv');
    if (!lSel || !sSel || !dSel) return;
    var lg = lgById(lSel.value);
    if (!lg) { sSel.innerHTML = '<option value="">—</option>'; dSel.innerHTML = '<option value="">—</option>'; return; }
    var cur = (CT && CT.league && CT.league.lid === lg.id) ? CT.league : null;
    sSel.innerHTML = lg.seasons.slice().reverse().map(function (s) {
      return '<option value="' + s.id + '"' + (s.id === (cur ? cur.sid : lg.cur) ? ' selected' : '') + '>' +
        esc(s.name) + (s.closed ? '（已结算）' : '（进行中）') + '</option>';
    }).join('');
    var sn = lgSeason(lg, sSel.value || lg.cur);
    dSel.innerHTML = ((sn && sn.divs) || []).map(function (d) {
      return '<option value="' + d.id + '"' + (cur && cur.did === d.id ? ' selected' : '') + '>' + esc(d.name) + '</option>';
    }).join('');
  }
  function openLgBind(t) {
    if (!t || Store.isViewer()) return;
    var lgs = lgAll();
    if (!lgs.length) {
      toast('还没有联赛：先到「联赛」二级页新建联赛', false);
      return;
    }
    var cur = t.league || null;
    var lOpts = lgs.map(function (lg) {
      return '<option value="' + lg.id + '"' + (cur && cur.lid === lg.id ? ' selected' : '') + '>' + esc(lg.name) + '</option>';
    }).join('');
    var html = '<p class="hint">把本赛事归属到某个联赛的赛季与级别：赛事最后阶段结束后，按「最终总榜名次」计入该级别赛季积分榜（不改赛事数据本身）。</p>' +
      '<div class="frow"><span class="flabel">联赛</span><span class="fvalue"><select class="sel" id="lgBindLeague">' +
      '<option value="">— 不归属任何联赛 —</option>' + lOpts + '</select></span></div>' +
      '<div class="frow"><span class="flabel">赛季</span><span class="fvalue"><select class="sel" id="lgBindSeason"></select></span></div>' +
      '<div class="frow"><span class="flabel">级别</span><span class="fvalue"><select class="sel" id="lgBindDiv"></select></span></div>' +
      (cur ? '<p class="hint">当前归属：' + esc((lgById(cur.lid) || {}).name || '（联赛已删除）') + '</p>' : '');
    openModal('' + UT.ic('shield') + ' 联赛归属 · ' + esc(t.name), html, function (root) {
      var lid = (root.querySelector('#lgBindLeague') || {}).value || '';
      if (!lid) { delete t.league; Store.save(); render(); toast('已取消联赛归属'); return; }
      var sid = (root.querySelector('#lgBindSeason') || {}).value || '';
      var did = (root.querySelector('#lgBindDiv') || {}).value || '';
      if (!sid || !did) { toast('请选择赛季与级别', false); return false; }
      t.league = { lid: lid, sid: sid, did: did };
      Store.save(); render();
      toast('已归属到联赛级别');
    }, '保存归属');
    lgFillBindSelects($('modalBody'));
  }

  /* ---------- 📊 跨赛事数据中心（总榜 + CSV / 队伍交手矩阵 H2H） ---------- */
  function dataFactoryStats() {
    var agg = {}, names = {}, meetings = [];
    Store.list().forEach(function (t) {
      var fr = null;
      try { fr = tourFinalRanks(t); } catch (e) { fr = null; }
      var inTours = {};
      (t.teams || []).forEach(function (tm) {
        names[tm.name] = 1;
        inTours[tm.name] = 1;
        var a = agg[tm.name] = agg[tm.name] || { name: tm.name, tours: 0, matches: 0, w: 0, l: 0, d: 0, pf: 0, pa: 0, champs: 0, best: 99 };
      });
      Object.keys(inTours).forEach(function (nm0) { if (agg[nm0]) agg[nm0].tours++; });
      if (fr) Object.keys(fr).forEach(function (tid0) {
        var tm0 = findTeam(t, tid0), p0 = fr[tid0], a0 = tm0 && agg[tm0.name];
        if (!a0 || !p0) return;
        if (p0 === 1) a0.champs++;
        if (p0 < a0.best) a0.best = p0;
      });
      (t.stages || []).forEach(function (st) {
        (st.matches || []).forEach(function (m) {
          if (m.status !== 'done' || m.sa == null || m.sb == null) return;
          var n1 = findTeam(t, m.t1), n2 = findTeam(t, m.t2);
          if (!n1 || !n2) return;
          var a1 = agg[n1.name], a2 = agg[n2.name];
          if (a1) { a1.matches++; a1.pf += m.sa; a1.pa += m.sb; }
          if (a2) { a2.matches++; a2.pf += m.sb; a2.pa += m.sa; }
          if (m.sa > m.sb) { if (a1) a1.w++; if (a2) a2.l++; }
          else if (m.sa < m.sb) { if (a2) a2.w++; if (a1) a1.l++; }
          else { if (a1) a1.d++; if (a2) a2.d++; }
          meetings.push({ tour: t.name, stage: st.name, round: m.round, a: n1.name, b: n2.name, sa: m.sa, sb: m.sb, at: t.createdAt || 0 });
        });
      });
    });
    var rows = Object.keys(agg).map(function (k) {
      var r = agg[k];
      r.wr = r.matches ? Math.round(1000 * r.w / r.matches) / 10 : 0;
      if (r.best === 99) r.best = '—';
      return r;
    });
    return { rows: rows, names: Object.keys(names).sort(), meetings: meetings };
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function downloadCsv(filename, header, rows) {
    try {
      var text = '\uFEFF' + [header].concat(rows).map(function (r) {
        return r.map(csvCell).join(',');
      }).join('\r\n');
      var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      toast('已导出 CSV（' + rows.length + ' 行）');
    } catch (e) { toast('导出失败：' + e.message, false); }
  }
  /* ---------- 晋级路径编排器（多阶段来源可视化 + 快速改常见来源 + 名额/队伍数校验） ---------- */
  function flowStageName(t, sid) {
    for (var i = 0; i < (t.stages || []).length; i++) if (t.stages[i].id === sid) return t.stages[i].name;
    return '未知阶段';
  }
  function flowSrcText(t, st, isFirst) {
    var s = st.src || { mode: 'all' };
    if (isFirst) return '本赛事全部 ' + (t.teams || []).length + ' 支队伍' + (s.mode === 'manual' ? '（手动选择）' : '');
    switch (s.mode) {
      case 'topN': return '上一阶段总排名前 ' + (s.n || 4) + ' 名';
      case 'perGroup': return '上一阶段每组前 ' + (s.perGroup || 2) + ' 名';
      case 'rankRange': return '上一阶段第 ' + (s.from || 3) + ' ~ ' + (s.to || 4) + ' 名';
      case 'topKPlusPlayin': return '小组(总榜)前 ' + (s.perGroup || 2) + ' 名 + 附加赛前 ' + (s.pi != null ? s.pi : 1) + ' 名';
      case 'quota': return '配额来源（' + ((s.items || []).length) + ' 条）';
      case 'all': return '上一阶段全部队伍';
      case 'manual': return '手动选择';
      case 'eliminated': return '上一阶段淘汰队伍';
      default: return String(s.mode || '—');
    }
  }
  function flowQuotaDetail(t, st) {
    var items = (st.src && st.src.items) || [];
    if (!items.length) return '<span class="dim">尚未配置配额条目（请到阶段设置里添加）</span>';
    return items.map(function (it) {
      var nm = flowStageName(t, it.sid);
      var seg = it.mode === 'perGroupTopN' ? '每组前 ' + (it.n || 1) + ' 名'
        : it.mode === 'perGroupRange' ? '每组第 ' + (it.from || 1) + '~' + (it.to || it.from || 1) + ' 名'
        : it.mode === 'rankRange' ? '第 ' + (it.from || 1) + '~' + (it.to || it.from || 1) + ' 名'
        : '前 ' + (it.n || 1) + ' 名';
      return '<span class="flow-qitem">' + esc(nm) + ' · ' + esc(seg) + '</span>';
    }).join('');
  }
  function flowValidation(t) {
    var notes = [], errs = 0;
    var sizes = [];
    (t.stages || []).forEach(function (st) {
      var n = -1, err = null;
      if (st.blockId && !st.src) { n = (st.teamIds || []).length; }
      else {
        try { n = Stage.previewSrc(t, st).length; } catch (e) { err = e.message || String(e); }
      }
      sizes.push(n);
      if (err) { errs++; notes.push({ lv: 'err', txt: st.name + '：来源解析失败（' + err + '）' }); }
      else if (n < 2) { errs++; notes.push({ lv: 'err', txt: st.name + '：预计仅 ' + n + ' 支队伍（至少 2 支），无法开赛' }); }
      else notes.push({ lv: 'ok', txt: st.name + '：预计 ' + n + ' 支队伍' });
    });
    for (var i = 0; i < (t.stages || []).length - 1; i++) {
      var cur = t.stages[i], nxt = t.stages[i + 1];
      if (sizes[i] > 0 && (!nxt.src || nxt.src.mode === 'all')) continue;
      if (sizes[i] >= 0 && sizes[i + 1] >= 0 && sizes[i + 1] > sizes[i]) {
        errs++; notes.push({ lv: 'warn', txt: '「' + cur.name + '」仅 ' + sizes[i] + ' 队，却向「' + nxt.name + '」输送 ' + sizes[i + 1] + ' 队（名额超出）' });
      }
    }
    return { notes: notes, errs: errs, sizes: sizes };
  }
  function openFlowModal(tt) {
    var t = tt || CT;
    if (!t) return;
    var isV = !!(Store.isViewer && Store.isViewer());
    var stages = t.stages || [];
    var val = flowValidation(t);
    var valHtml = '<div class="flow-val ' + (val.errs ? 'bad' : 'ok') + '">' +
      '<b>' + (val.errs ? '校验发现 ' + val.errs + ' 项问题' : '名额与队伍数校验通过') + '</b>' +
      '<div class="flow-notes">' + val.notes.map(function (n) {
        return '<span class="flow-note ' + n.lv + '">' + (n.lv === 'err' ? '✕ ' : n.lv === 'warn' ? '! ' : '✓ ') + esc(n.txt) + '</span>';
      }).join('') + '</div></div>';
    var cards = '';
    stages.forEach(function (st, i) {
      var prev = i > 0 ? stages[i - 1] : null;
      var n = val.sizes[i];
      var stt = st.status === 'done' ? '已结束' : (st.status === 'active' ? '进行中' : '草稿');
      var typeName = ''; try { typeName = Stage.typeName(st.type); } catch (e) { typeName = st.type; }
      if (i > 0) {
        cards += '<div class="flow-arrow"><span class="flow-arrow-line"></span><span class="flow-arrow-txt">晋级名额：' +
          esc(flowSrcText(t, st, false)) + ' → 预计 ' + (n >= 0 ? n + ' 队' : '? 队') + '</span></div>';
      }
      cards += '<div class="flow-card">' +
        '<div class="flow-head"><span class="flow-idx">' + (i + 1) + '</span>' +
        '<b>' + esc(st.name) + '</b><span class="badge ' + (st.status === 'done' ? 'ok' : st.status === 'active' ? 'run' : 'draft') + '">' + stt + '</span>' +
        '<span class="dim">' + esc(typeName) + (st.kind === 'final' ? ' · 最终阶段' : '') + '</span>' +
        '<span class="flow-est">预计 ' + (n >= 0 ? n + ' 队' : '? 队') + '</span></div>';
      if (st.blockId && !st.src) {
        cards += '<div class="flow-rule"><span class="dim">来源：由大阶段统一分配（不在单个子阶段里配置）</span></div>';
      } else if (i === 0) {
        cards += '<div class="flow-rule"><span class="dim">来源：</span>' + esc(flowSrcText(t, st, true)) + '</div>';
      } else if (isV) {
        cards += '<div class="flow-rule"><span class="dim">来源：</span>' + esc(flowSrcText(t, st, false)) +
          (st.src && st.src.mode === 'quota' ? '<div class="flow-qlist">' + flowQuotaDetail(t, st) + '</div>' : '') + '</div>';
      } else {
        var sx = st.src || (st.src = { mode: 'topN', n: 4, perGroup: 2 });
        var modes = [['topN', '总排名前 N 名'], ['perGroup', '每组前 K 名'], ['rankRange', '第 a ~ b 名'], ['all', '上一阶段全部队伍'], ['quota', '配额来源（条目在阶段设置里改）'], ['manual', '手动选择']];
        if (prev && prev.kind === 'playin') modes.splice(3, 0, ['topKPlusPlayin', '小组前 K + 附加赛前 X']);
        var mOpts = modes.map(function (m) { return '<option value="' + m[0] + '"' + (sx.mode === m[0] ? ' selected' : '') + '>' + m[1] + '</option>'; }).join('');
        cards += '<div class="flow-rule flow-edit">' +
          '<select class="sel" id="flowMode-' + st.id + '" data-flow-mode="' + st.id + '">' + mOpts + '</select>' +
          '<span class="flow-inp"><span class="dim">N</span><input class="inp num" id="flowN-' + st.id + '" type="number" min="1" max="64" value="' + (sx.n || 4) + '"></span>' +
          '<span class="flow-inp"><span class="dim">每组</span><input class="inp num" id="flowPG-' + st.id + '" type="number" min="1" max="16" value="' + (sx.perGroup || 2) + '"></span>' +
          '<span class="flow-inp"><span class="dim">附加赛</span><input class="inp num" id="flowPI-' + st.id + '" type="number" min="0" max="32" value="' + (sx.pi != null ? sx.pi : 1) + '"></span>' +
          '<span class="flow-inp"><span class="dim">a</span><input class="inp num" id="flowFrom-' + st.id + '" type="number" min="1" max="64" value="' + (sx.from || 3) + '"></span>' +
          '<span class="flow-inp"><span class="dim">b</span><input class="inp num" id="flowTo-' + st.id + '" type="number" min="1" max="64" value="' + (sx.to || 4) + '"></span>' +
          '<button class="btn-mini" data-act="flow-apply" data-sid="' + st.id + '">应用来源</button>' +
          (sx.mode === 'quota' ? '<div class="flow-qlist">' + flowQuotaDetail(t, st) + '</div>' : '') +
          '</div>';
      }
      cards += '</div>';
    });
    var body = '<p class="hint" style="margin-top:0">从上到下就是晋级链路：每个阶段按「来源」从上一阶段取队伍。可直接改常见来源（总排名 / 每组前 K / 区间 / 全部 / 配额）并实时校验队数与名额是否守恒；配额条目、名次桥与复活池仍按各阶段原有设置。</p>' +
      valHtml + '<div class="flow-list">' + (cards || '<div class="empty sm">还没有阶段</div>') + '</div>';
    openModal('晋级路径编排 · ' + esc(t.name), body, null, '关闭', 'modal-wide');
  }

  /* ---------- 可视化数据看板（纯前端 SVG/CSS 图表；可导出独立 HTML 报告） ---------- */
  function chartBarList(items, unit) {
    if (!items.length) return '<div class="empty sm">暂无足够数据</div>';
    var max = 1;
    items.forEach(function (x) { if (x.v > max) max = x.v; });
    return items.map(function (x, i) {
      var w = Math.max(x.v > 0 ? 3 : 0, Math.round(x.v / max * 100));
      return '<div class="chart-row"><span class="chart-rank">' + (i + 1) + '</span>' +
        '<span class="chart-lab" title="' + esc(x.label) + '">' + esc(x.label) + '</span>' +
        '<span class="chart-track"><i style="width:' + w + '%"></i></span>' +
        '<span class="chart-val">' + esc(String(x.v) + (unit || '')) + '</span></div>';
    }).join('');
  }
  function chartBoardHTML() {
    var d = dataFactoryStats();
    var rows = d.rows || [];
    var wrTop = rows.filter(function (r) { return r.matches >= 2; }).slice().sort(function (a, b) { return b.wr - a.wr || b.matches - a.matches; }).slice(0, 8)
      .map(function (r) { return { label: r.name, v: r.wr }; });
    var champs = rows.filter(function (r) { return r.champs > 0; }).slice().sort(function (a, b) { return b.champs - a.champs; }).slice(0, 8)
      .map(function (r) { return { label: r.name, v: r.champs }; });
    var avgPts = rows.filter(function (r) { return r.matches >= 2; }).slice().sort(function (a, b) { return (b.pf / b.matches) - (a.pf / a.matches); }).slice(0, 8)
      .map(function (r) { return { label: r.name, v: Math.round(10 * r.pf / r.matches) / 10 }; });
    var topT = rows.slice().sort(function (a, b) { return b.matches - a.matches; }).slice(0, 6).map(function (r) { return r.name; });
    var meet = {};
    (d.meetings || []).forEach(function (m) {
      var k = [m.a, m.b].sort().join('\u0001');
      meet[k] = (meet[k] || 0) + 1;
    });
    var maxMeet = 1;
    topT.forEach(function (a) {
      topT.forEach(function (b) { if (a < b) { var c = meet[[a, b].sort().join('\u0001')] || 0; if (c > maxMeet) maxMeet = c; } });
    });
    var heat = '';
    if (topT.length >= 2) {
      heat = '<table class="chart-heat"><thead><tr><th></th>' + topT.map(function (n) { return '<th title="' + esc(n) + '">' + esc(n) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        topT.map(function (a) {
          return '<tr><th title="' + esc(a) + '">' + esc(a) + '</th>' + topT.map(function (b) {
            if (a === b) return '<td class="self">·</td>';
            var c = meet[[a, b].sort().join('\u0001')] || 0;
            var lv = c === 0 ? 0 : Math.min(4, 1 + Math.floor(3 * (c - 1) / Math.max(1, maxMeet - 1)));
            return '<td class="heat h' + lv + '" title="' + esc(a + ' 对 ' + b + '：' + c + ' 次交手') + '">' + (c || '') + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table>';
    } else {
      heat = '<div class="empty sm">至少需要 2 支有交手记录队伍</div>';
    }
    var totalMatches = (d.meetings || []).length;
    return '<div class="chart-wrap" id="chartWrap">' +
      '<p class="hint" style="margin-top:0">基于全部已完赛数据（含别名归并后的队名）；共 ' + rows.length + ' 支队伍、' + totalMatches + ' 场已完赛对阵。</p>' +
      '<div class="chart-grid">' +
        '<section class="chart-card"><h4>胜率排行 Top 8 <span class="dim">（至少 2 场）</span></h4>' + chartBarList(wrTop, '%') + '</section>' +
        '<section class="chart-card"><h4>冠军榜 <span class="dim">（跨赛事）</span></h4>' + (champs.length ? chartBarList(champs, ' 冠') : '<div class="empty sm">还没有冠军记录</div>') + '</section>' +
        '<section class="chart-card"><h4>场均大分 Top 8 <span class="dim">（至少 2 场）</span></h4>' + chartBarList(avgPts, '') + '</section>' +
        '<section class="chart-card"><h4>交手热力图 <span class="dim">（最活跃 6 队 · 格内为交手次数）</span></h4>' + heat +
          '<div class="chart-legend"><span class="dim">少</span><i class="heat h1"></i><i class="heat h2"></i><i class="heat h3"></i><i class="heat h4"></i><span class="dim">多</span></div></section>' +
      '</div></div>';
  }
  function openChartBoardModal() {
    var html = chartBoardHTML() +
      '<div class="addbar" style="margin-top:10px"><button class="btn primary" data-act="chart-dl">导出独立 HTML 报告</button>' +
      '<span class="hint-inline">导出的 HTML 内含样式，可离线直接打开或打印为 PDF</span></div>';
    openModal('可视化数据看板', html, null, '关闭', 'modal-wide');
  }
  function chartReportHTML() {
    var css = '.chart-wrap{font-family:"MiSans","PingFang SC","Microsoft YaHei",sans-serif;color:#dfe7f7;background:#101728;padding:24px;border-radius:12px;max-width:980px;margin:0 auto}' +
      '.chart-wrap h2{font-size:18px;margin:0 0 6px}.chart-wrap h4{font-size:13px;margin:0 0 10px;color:#dfe7f7}' +
      '.chart-wrap .dim{color:#8b98b8;font-weight:400;font-size:12px}.chart-wrap .hint{color:#8b98b8;font-size:12px}' +
      '.chart-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}' +
      '.chart-card{background:#161f36;border:1px solid #263352;border-radius:10px;padding:14px}' +
      '.chart-row{display:flex;align-items:center;gap:8px;margin:6px 0;font-size:12.5px}' +
      '.chart-rank{width:16px;color:#8b98b8;text-align:right}.chart-lab{width:86px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.chart-track{flex:1;height:10px;border-radius:6px;background:#22304f;overflow:hidden}.chart-track i{display:block;height:100%;background:#f99e1a;border-radius:6px}' +
      '.chart-val{width:48px;text-align:right;color:#dfe7f7}' +
      '.chart-heat{width:100%;border-collapse:separate;border-spacing:3px;font-size:12px;text-align:center}' +
      '.chart-heat th{font-weight:500;color:#8b98b8;max-width:76px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.chart-heat td{height:26px;border-radius:6px;background:#22304f}.chart-heat td.self{background:transparent;color:#46597f}' +
      '.heat.h0{background:#1b2642}.heat.h1{background:#3a4a70}.heat.h2{background:#7a5a26}.heat.h3{background:#c07816}.heat.h4{background:#f99e1a;color:#201603}' +
      '.chart-legend{display:flex;align-items:center;gap:4px;margin-top:8px;font-size:11px}.chart-legend i{width:16px;height:8px;border-radius:3px;display:inline-block}' +
      '@media(max-width:700px){.chart-grid{grid-template-columns:1fr}}';
    return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>赛事数据看板</title><style>' + css + '</style></head><body>' +
      '<div class="chart-wrap"><h2>赛事数据看板</h2>' + chartBoardHTML() + '</div></body></html>';
  }

  function dataCenterHTML() {
    var d = dataFactoryStats();
    var qKw = (document.getElementById('dfQ') || {}).value || '';
    var sort = (document.getElementById('dfSort') || {}).value || 'wr';
    var rows = d.rows.filter(function (r) { return !qKw || r.name.toLowerCase().indexOf(qKw.toLowerCase()) >= 0; });
    var cmp = {
      wr: function (a, b) { return b.wr - a.wr || b.w - a.w || b.matches - a.matches; },
      matches: function (a, b) { return b.matches - a.matches || b.w - a.w; },
      w: function (a, b) { return b.w - a.w || b.wr - a.wr; },
      champs: function (a, b) { return b.champs - a.champs || b.wr - a.wr; },
      tours: function (a, b) { return b.tours - a.tours || b.wr - a.wr; },
      best: function (a, b) { return (a.best === '—' ? 999 : a.best) - (b.best === '—' ? 999 : b.best) || b.wr - a.wr; },
      name: function (a, b) { return a.name.localeCompare(b.name, 'zh'); }
    }[sort] || function (a, b) { return b.wr - a.wr; };
    rows.sort(cmp);
    var nameOpts = d.names.map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join('');
    var selA = (document.getElementById('h2hA') || {}).value;
    var selB = (document.getElementById('h2hB') || {}).value;
    if (!selA && d.names.length) selA = d.names[0];
    if (!selB && d.names.length > 1) selB = d.names[1];
    var h2h = null;
    if (selA && selB && selA !== selB) {
      var ml = d.meetings.filter(function (m) { return (m.a === selA && m.b === selB) || (m.a === selB && m.b === selA); });
      var aw = 0, bw = 0, dr = 0, as = 0, bs = 0;
      ml.forEach(function (m) {
        var aFirst = m.a === selA;
        var x = aFirst ? m.sa : m.sb, y = aFirst ? m.sb : m.sa;
        as += x; bs += y;
        if (x > y) aw++; else if (x < y) bw++; else dr++;
      });
      h2h = { list: ml, aw: aw, bw: bw, dr: dr, as: as, bs: bs };
    }
    var h2hHtml = '<section class="panel"><h2>队伍交手矩阵 H2H</h2>' +
      '<div class="addbar"><span class="dim">队伍 A</span><select class="sel" id="h2hA">' + nameOpts + '</select>' +
      '<span class="dim">对阵</span><select class="sel" id="h2hB">' + nameOpts + '</select>' +
      '<button class="btn" data-act="df-h2h">查询</button></div>';
    if (selA && selB && selA === selB) h2hHtml += '<p class="hint">请选择两支不同的队伍。</p>';
    else if (h2h) {
      h2hHtml += '<div class="h2h-sum"><b>' + esc(selA) + '</b> ' + h2h.aw + ' 胜 ' + h2h.dr + ' 平 ' + h2h.bw +
        ' 负 <b>' + esc(selB) + '</b> · 大分 ' + h2h.as + ':' + h2h.bs +
        ' · 胜率 ' + (h2h.list.length ? Math.round(1000 * h2h.aw / h2h.list.length) / 10 : 0) + '%（共 ' + h2h.list.length + ' 次交手）</div>';
      h2hHtml += h2h.list.length
        ? '<table class="stand"><thead><tr><th>赛事 / 阶段</th><th class="l">对阵</th><th>比分</th></tr></thead><tbody>' +
          h2h.list.slice().reverse().slice(0, 30).map(function (m) {
            return '<tr><td class="l dim">' + esc(m.tour) + ' · ' + esc(m.stage) + (m.round ? ' · R' + m.round : '') +
              '</td><td class="l">' + esc(m.a) + ' vs ' + esc(m.b) + '</td><td>' + m.sa + ' : ' + m.sb + '</td></tr>';
          }).join('') + '</tbody></table>'
        : '<p class="hint">这两支队伍暂无已完赛交手记录。</p>';
    }
    h2hHtml += '</section>';
    return '<section class="panel"><h2>跨赛事总榜 <span class="dim">' + rows.length + ' 支队伍</span>' +
      '<button class="btn-mini" data-act="chart-open" style="margin-left:8px;font-weight:400">' + UT.ic('chart') + ' 图表看板</button>' +
      '<button class="btn-mini" data-act="df-csv" style="margin-left:8px;font-weight:400">' + UT.ic('arrowDown') + ' 导出 CSV</button></h2>' +
      '<div class="addbar"><input class="inp" id="dfQ" placeholder="筛选队名" value="' + esc(qKw) + '">' +
      '<select class="sel" id="dfSort">' +
      [['wr', '按胜率'], ['matches', '按场次'], ['w', '按胜场'], ['champs', '按冠军数'], ['tours', '按参赛数'], ['best', '按最佳名次'], ['name', '按队名']]
        .map(function (x) { return '<option value="' + x[0] + '"' + (sort === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') +
      '</select><button class="btn" data-act="df-apply">刷新 / 筛选</button></div>' +
      '<table class="stand"><thead><tr><th>#</th><th class="l">队伍</th><th>赛事</th><th>场次</th><th>胜-负-平</th><th>胜率</th><th>冠军</th><th>最佳名次</th><th>大分</th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (r, i) {
        return '<tr><td>' + (i + 1) + '</td><td class="l">' + esc(r.name) + '</td><td>' + r.tours + '</td><td>' + r.matches +
          '</td><td>' + r.w + '-' + r.l + '-' + r.d + '</td><td>' + r.wr + '%</td><td>' + r.champs +
          '</td><td>' + r.best + '</td><td>' + r.pf + ':' + r.pa + '</td></tr>';
      }).join('') : '<tr><td colspan="9" class="dim">暂无完赛数据</td></tr>') + '</tbody></table></section>' + h2hHtml;
  }

  /* ---------- 📦 赛制包（阶段结构 + 来源配额 + 赛制规则，不含队伍与比分） ---------- */
  function packOf(t) {
    var stages = (t.stages || []).map(function (s) {
      var cp = JSON.parse(JSON.stringify(s));
      cp.teamIds = []; cp.matches = []; cp.groups = null; cp.status = 'draft';
      cp.sealed = 0; cp.manualOrder = null; cp.lb2Order = null;
      if (cp.prize && cp.prize.awards) cp.prize.awards = {};
      return cp;
    });
    var blocks = (t.blocks || []).map(function (b) {
      var cp = JSON.parse(JSON.stringify(b));
      return cp;
    });
    return { app: 'ow-tournament-pack', v: 1, name: t.name, exportedAt: Date.now(), stages: stages, blocks: blocks };
  }
  function validatePack(o) {
    if (!o || o.app !== 'ow-tournament-pack' || o.v !== 1) return '不是有效的赛制包（需要 app=ow-tournament-pack, v=1）';
    if (!Array.isArray(o.stages) || !o.stages.length) return '赛制包缺少 stages 阶段列表';
    for (var i = 0; i < o.stages.length; i++) {
      var s = o.stages[i];
      if (!s || !s.id || !s.name || !Stage.TYPES[s.type]) return '第 ' + (i + 1) + ' 个阶段无效（id/name/type）';
      if (!s.config || typeof s.config !== 'object') return '第 ' + (i + 1) + ' 个阶段缺少 config';
    }
    return null;
  }

  /* ---------- ♻ 复活赛 / 外卡池：跨阶段汇总淘汰队名次段，胜者挤占目标阶段末位门票 ---------- */
  function reviveCfgRows(t, st) {
    var cfg = st.config || {};
    var doneSt = (t.stages || []).filter(function (s) { return s.status === 'done' && s.id !== st.id; });
    var draftSt = (t.stages || []).filter(function (s) { return s.status === 'draft' && s.id !== st.id; });
    var slots = Array.isArray(cfg.reviveSlots) ? cfg.reviveSlots : [];
    var doneOpts = doneSt.map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + '</option>'; }).join('');
    var tgtOpts = '<option value="">（暂不回插）</option>' +
      draftSt.map(function (s) {
        return '<option value="' + s.id + '"' + (cfg.targetSid === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>';
      }).join('');
    var sRows = slots.map(function (it, i) {
      var sOpts = doneSt.map(function (s) {
        return '<option value="' + s.id + '"' + (s.id === it.sid ? ' selected' : '') + '>' + esc(s.name) + '</option>';
      }).join('');
      return '<div class="frow" style="margin:4px 0"><span class="flabel">来源 ' + (i + 1) + '</span><span class="fvalue">' +
        '<select class="sel sm" data-rv-sid="' + i + '">' + sOpts + '</select> 第 ' +
        '<input class="inp num" type="number" min="1" max="64" style="width:4em" data-rv-from="' + i + '" value="' + esc(it.from || 5) + '"> ~ ' +
        '<input class="inp num" type="number" min="1" max="64" style="width:4em" data-rv-to="' + i + '" value="' + esc(it.to || 8) + '"> 名 ' +
        (st.status === 'draft' ? '<button class="btn-mini danger" data-act="rv-del" data-i="' + i + '">✕</button>' : '') +
        '</span></div>';
    }).join('');
    return row('复活赛说明', '<span class="hint-inline">复活赛属于「阶段类型」；上方「赛制」决定本阶段用什么赛制打（单败/双败/三败/四败/循环/瑞士/特殊瑞士/全员排定/分级挑战/擂台均可），下方只配置复活池与外卡回插。</span>') +
      row('外卡名额', '<input class="inp num" type="number" min="1" max="64" data-cfg="wildcard" value="' +
        esc(cfg.wildcard || 2) + '"><span class="hint-inline">复活赛前 N 名胜者回到目标阶段</span>') +
      row('回插目标阶段', '<select class="sel" data-cfg="targetSid"' + (st.status !== 'draft' ? ' disabled' : '') + '>' +
        tgtOpts + '</select><span class="hint-inline">胜者挤占其常规末位门票（总数不变，不改签位来源口径）</span>') +
      row('复活池来源（可跨阶段）', sRows +
        (st.status === 'draft' ? '<button class="btn ghost" data-act="rv-add"' + (doneSt.length ? '' : ' disabled') + '>＋ 添加来源阶段</button> ' : '') +
        '<button class="btn ghost" data-act="rv-pool">' + UT.ic('refresh') + ' 刷新复活池</button>' +
        '<span class="hint-inline">' + st.teamIds.length + ' 支队伍在池中；跨阶段去重，不影响现有「附加赛阶段」与「LCQ 大阶段」</span>');
  }

  /* ---------- 📺 解说/导播大屏（#/cast/<tid>，只读大字视图；不提供任何录分/改设置入口） ---------- */
  function castStageOf(t) {
    if (!t || !t.stages.length) return null;
    var pick = castSid && t.stages.find(function (s) { return s.id === castSid; });
    if (pick) return pick;
    for (var i = t.stages.length - 1; i >= 0; i--) {
      if (t.stages[i].status === 'active' || t.stages[i].status === 'done') return t.stages[i];
    }
    return t.stages[0];
  }
  function viewCast(t) {
    var st = castStageOf(t);
    if (!st) {
      return '<header class="topbar"><div class="brand"><button class="brand-home" data-act="nav-tour" data-id="' + t.id + '">' +
        '<span class="logo">◉</span><span><h1>' + esc(t.name) + '</h1><div class="sub">' + UT.ic('tv') + ' 解说大屏 · 只读</div></span></button></div>' +
        '<div class="topbar-acts"><button class="btn ghost" data-act="nav-tour" data-id="' + t.id + '">← 返回赛事</button></div></header>' +
        '<main class="wrap"><p class="hint">本赛事还没有阶段，请先在赛事页创建阶段。</p></main>';
    }
    var ms = st.matches || [];
    var fi = ms.findIndex(function (m) { return m.id === castMid; });
    if (fi < 0) {
      fi = ms.findIndex(function (m) { return m.status === 'ready'; });
      if (fi < 0) { fi = ms.findIndex(function (m) { return m.status === 'done'; }); }
      if (fi < 0) fi = 0;
      castMid = ms[fi] ? ms[fi].id : null;
    }
    var fm = ms[fi] || null;
    var nm = function (tid) { var tm = findTeam(t, tid); return tm ? tm.name : '待定'; };
    var scoreOf = function (m, side) {
      if (!m || m.status !== 'done' || m.sa == null || m.sb == null) return '—';
      return String(side === 1 ? m.sa : m.sb);
    };
    var statusTxt = { pending: '未开始', ready: '待录分', done: '已结束' }[fm ? fm.status : ''] || '—';
    var prog = FT.progress(st);
    var stageOpts = t.stages.map(function (s0) {
      return '<option value="' + s0.id + '"' + (s0.id === st.id ? ' selected' : '') + '>' + esc(s0.name) +
        '（' + Stage.TYPES[s0.type].name + '）</option>';
    }).join('');
    // 焦点场次卡
    var focus = fm
      ? '<div class="cast-meta">' + esc(st.name) + ' · ' + (fm.round ? '第 ' + fm.round + ' 轮 · ' : '') +
        (fm.bo ? 'BO' + fm.bo : '') + ' · ' + statusTxt + '</div>' +
        '<div class="cast-score">' +
        '<div class="cast-side' + (fm.status === 'done' && FT.winnerOf(fm) === fm.t1 ? ' win' : '') + '">' +
        '<div class="cast-tm">' + esc(nm(fm.t1)) + '</div><div class="cast-num">' + scoreOf(fm, 1) + '</div></div>' +
        '<div class="cast-vs">VS</div>' +
        '<div class="cast-side' + (fm.status === 'done' && FT.winnerOf(fm) === fm.t2 ? ' win' : '') + '">' +
        '<div class="cast-tm">' + esc(nm(fm.t2)) + '</div><div class="cast-num">' + scoreOf(fm, 2) + '</div></div></div>'
      : '<div class="cast-meta">本阶段暂无场次</div>';
    // 待录/最近场次（只读切换焦点）
    var queue = ms.filter(function (m0) { return m0.status === 'ready'; }).slice(0, 6);
    if (!queue.length) queue = ms.slice(-6);
    var queueHtml = queue.map(function (m0) {
      var idx0 = ms.indexOf(m0);
      return '<button class="cast-qitem' + (m0.id === castMid ? ' on' : '') + '" data-act="cast-pick" data-i="' + idx0 + '">' +
        '<span class="dim">#' + (idx0 + 1) + (m0.round ? ' R' + m0.round : '') + '</span>' +
        '<span class="cast-qnames">' + esc(nm(m0.t1)) + ' <span class="dim">vs</span> ' + esc(nm(m0.t2)) + '</span>' +
        '<span class="dim">' + (m0.status === 'done' ? m0.sa + ':' + m0.sb : '待录') + '</span></button>';
    }).join('') || '<p class="hint">暂无场次</p>';
    // 实时榜（done 用 placements 序，其余按战绩排序）
    var rec = FT.teamRecords(st);
    var rankTids = st.status === 'done' && FT.placements(st).length
      ? FT.placements(st).slice()
      : st.teamIds.slice().sort(function (a, b) {
        var ra = rec[a] || {}, rb = rec[b] || {};
        return (rb.pts || 0) - (ra.pts || 0) || (rb.w || 0) - (ra.w || 0) || (ra.l || 0) - (rb.l || 0);
      });
    var rankHtml = rankTids.slice(0, 10).map(function (tid, i) {
      var r = rec[tid] || { w: 0, l: 0, d: 0, pts: 0 };
      return '<div class="cast-rrow"><span class="cast-rk">' + (i + 1) + '</span>' +
        '<span class="cast-rn">' + esc(nm(tid)) + '</span>' +
        '<span class="cast-rs">' + (r.pts || 0) + ' 分 · ' + (r.w || 0) + '胜' + (r.l || 0) + '负' + (r.d ? ' ' + r.d + '平' : '') + '</span></div>';
    }).join('') || '<p class="hint">暂无队伍</p>';
    return '<header class="topbar"><div class="brand"><button class="brand-home" data-act="nav-tour" data-id="' + t.id + '">' +
      '<span class="logo">◉</span><span><h1>' + esc(t.name) + '</h1><div class="sub">' + UT.ic('tv') + ' 解说 / 导播大屏 · 只读</div></span></button></div>' +
      '<div class="topbar-acts"><select class="sel" id="castStageSel">' + stageOpts + '</select>' +
      '<span class="badge ok">' + prog.done + '/' + prog.total + ' 场</span>' +
      '<button class="btn ghost" data-act="nav-tour" data-id="' + t.id + '">← 返回赛事</button></div></header>' +
      '<main class="wrap cast-wrap"><section class="panel cast-main">' +
      '<div class="cast-head"><span>当前焦点场次</span><span class="row-acts">' +
      '<button class="btn-mini" data-act="cast-prev"' + (fi <= 0 ? ' disabled' : '') + '>‹ 上一场</button>' +
      '<button class="btn-mini" data-act="cast-next"' + (fi >= ms.length - 1 ? ' disabled' : '') + '>下一场 ›</button>' +
      '</span></div>' + focus + '</section>' +
      '<div class="cast-side-col">' +
      '<section class="panel"><h2>下一场 / 近期场次</h2><div class="cast-queue">' + queueHtml + '</div></section>' +
      '<section class="panel"><h2>' + (st.status === 'done' ? '最终排名' : '实时战绩榜') + '</h2><div class="cast-rank">' + rankHtml + '</div></section>' +
      '</div></main>';
  }

  /* 首页赛事卡片：arch=true 走归档视图（打开/取消归档/导出/删除，不显示「归档」） */
  function tcardHTML(t, arch, pendBy) {
    var teams = t.teams.length, stages = t.stages.length;
    var doneStages = t.stages.filter(function (s) { return s.status === 'done'; }).length;
    var acts = '<button class="btn" data-act="open-t" data-id="' + t.id + '">打开</button>' +
      (arch
        ? '<button class="btn ghost" data-act="tour-unarchive" data-id="' + t.id + '">取消归档</button>'
        : '<button class="btn ghost" data-act="dup-t" data-id="' + t.id + '" title="复制为模板（比分清空）">复制</button>' +
          '<button class="btn ghost" data-act="tour-archive" data-id="' + t.id + '" title="移出主列表（赛季积分仍计入）">归档</button>') +
      '<button class="btn ghost" data-act="export-t" data-id="' + t.id + '">导出</button>' +
      '<button class="btn ghost danger" data-act="del-t" data-id="' + t.id + '">删除</button>';
    return '<div class="card tcard">' +
      '<div class="tcard-main" data-act="open-t" data-id="' + t.id + '">' +
      '<h3>' + esc(t.name) + (arch ? ' <span class="dim">' + UT.ic('package') + '</span>' : '') +
      (t.lab === 1 ? ' <span class="badge pi">实验室</span>' : '') + '</h3>' +
      '<div class="meta">' + teams + ' 支队伍 · ' + stages + ' 个阶段' +
      (stages ? '（已完赛 ' + doneStages + '）' : '') +
      (!arch && pendBy && pendBy[t.id] ? ' · <span class="badge run">待录 ' + pendBy[t.id] + ' 场</span>' : '') + '</div>' +
      '<div class="meta dim">更新于 ' + UT.fmtTime(t.updatedAt) + '</div>' +
      '</div>' +
      '<div class="tcard-acts">' + acts + '</div>' +
      '</div>';
  }

  /* ---------- 赛制模板库（V1.0.13.146）：新建赛事一键生成整条阶段链 ---------- */
  var TOUR_TEMPLATES = [
    { key: '', name: '空白赛事（手动搭建）' },
    { key: 'classic', name: '经典链：循环赛 → 附加赛 → 单败淘汰' },
    { key: 'block', name: '分组大阶段 → 附加赛 → 双败决赛' },
    { key: 'swiss', name: '瑞士轮5轮 → 淘汰赛' },
    { key: 'swissko', name: '特殊瑞士轮（3胜/3负）→ 淘汰赛' },
    { key: 'double', name: '双败淘汰（标准单阶段）' },
    { key: 'ladder', name: '分级挑战赛（阶梯挑战）' },
    { key: 'bridge', name: '全员名次排定赛（主干+名次桥）' },
    { key: 'funnel', name: '' + UT.ic('target') + ' 海选漏斗（报名 N 队 → 正赛 T 队）' }
  ];
  /* 模板构建：结构与来源预配好；队伍后加，all 源由 refreshAllSrcStages 刷新 */
  function buildTemplateTour(nt, key) {
    if (!key) return '';
    try {
      if (key === 'classic') {
        Stage.create(nt, { name: '小组赛', type: 'rr', src: { mode: 'all' }, config: {} });
        var c2 = Stage.create(nt, { name: '附加赛', type: 'rr', src: { mode: 'rankRange', from: 3, to: 4 }, config: {} });
        c2.kind = 'playin';
        Stage.create(nt, { name: '淘汰赛', type: 'single',
          src: { mode: 'topKPlusPlayin', perGroup: 4, pi: 2 }, config: {} });
      } else if (key === 'block') {
        var blk = Stage.createBlock(nt, { name: '分组入围赛', kind: 'group',
          src: { mode: 'all' }, split: 'seed-order',
          subs: [{ name: '甲组', type: 'rr', config: {} }, { name: '乙组', type: 'rr', config: {} }] });
        var subs = Stage.stagesOfBlock(nt, blk.id);
        var b1 = subs[0], b2 = subs[1];
        var bp = Stage.create(nt, { name: '附加赛', type: 'rr',
          src: { mode: 'quota', items: [
            { sid: b1.id, mode: 'rankRange', from: 3, to: 4 },
            { sid: b2.id, mode: 'rankRange', from: 3, to: 4 }
          ] }, config: {} });
        bp.kind = 'playin';
        Stage.create(nt, { name: '淘汰赛', type: 'double',
          src: { mode: 'quota', items: [
            { sid: bp.id, mode: 'topN', n: 2 },
            { sid: b1.id, mode: 'topN', n: 2 },
            { sid: b2.id, mode: 'topN', n: 2 }
          ] }, config: {} });
      } else if (key === 'swiss') {
        Stage.create(nt, { name: '瑞士轮', type: 'swiss', src: { mode: 'all' }, config: { rounds: 5, winPts: 1 } });
        Stage.create(nt, { name: '淘汰赛', type: 'single', src: { mode: 'topN', n: 8 }, config: {} });
      } else if (key === 'swissko') {
        if (!Stage.TYPES['swissko']) return '特殊瑞士轮赛制暂不可用';
        Stage.create(nt, { name: '特殊瑞士轮', type: 'swissko', src: { mode: 'all' }, config: {} });
        Stage.create(nt, { name: '淘汰赛', type: 'single', src: { mode: 'topN', n: 8 }, config: {} });
      } else if (key === 'double') {
        Stage.create(nt, { name: '双败淘汰', type: 'double', src: { mode: 'all' }, config: {} });
      } else if (key === 'ladder') {
        if (!Stage.TYPES['ladder']) return '分级挑战赛赛制暂不可用';
        Stage.create(nt, { name: '分级挑战赛', type: 'ladder', src: { mode: 'all' }, config: {} });
      } else if (key === 'bridge') {
        Stage.create(nt, { name: '全员名次排定赛', type: 'bridge', src: { mode: 'all' }, config: {} });
      } else if (key === 'funnel') {
        var fnEl0 = $('fnTplBox');
        var nF = parseInt((fnEl0 && fnEl0.querySelector('#fnN') || {}).value, 10) || 16;
        var tF = parseInt((fnEl0 && fnEl0.querySelector('#fnT') || {}).value, 10) || 8;
        var ftF = (fnEl0 && fnEl0.querySelector('#fnFinal') || {}).value || 'single';
        var fp = FT.funnelPlan(nF, tF);
        if (fp.err) return fp.err;
        var prevS = null;
        fp.layers.forEach(function (L, i) {
          var srcF = i === 0 ? { mode: 'all' }
            : { mode: 'quota', items: [{ sid: prevS.id, mode: 'perGroupTopN', n: fp.layers[i - 1].q }] };
          prevS = Stage.create(nt, {
            name: (i === 0 ? '海选' : '入围') + '第' + (i + 1) + '轮（' + L.groups + '组）',
            type: 'rr', src: srcF, config: { groups: L.groups }
          });
        });
        var finalSrc = prevS ? { mode: 'topN', n: tF } : { mode: 'all' };
        Stage.create(nt, {
          name: '正赛（' + tF + '队）',
          type: Stage.TYPES[ftF] ? ftF : 'single',
          src: finalSrc, config: {}
        });
      }
    } catch (e) { return e.message || String(e); }
    return '';
  }
  function syncNewTpl(root) {
    var sel = root.querySelector('#mtTpl'), box = root.querySelector('#fnTplBox');
    if (!sel || !box) return;
    box.style.display = sel.value === 'funnel' ? '' : 'none';
    if (sel.value !== 'funnel') return;
    var n = parseInt(root.querySelector('#fnN').value, 10) || 0;
    var tv = parseInt(root.querySelector('#fnT').value, 10) || 0;
    var p = FT.funnelPlan(n, tv);
    root.querySelector('#fnPreview').textContent = p.err ? p.err :
      p.layers.map(function (L) {
        return L.in + '队 → ' + L.out + '队（' + L.groups + '组循环，每组前 ' + L.q + '）';
      }).join('；') + '；正赛 ' + tv + ' 队';
  }
  /* 加队后刷新草稿 all 源阶段的 teamIds（模板阶段先于队伍创建，V1.0.13.146） */
  function refreshAllSrcStages(t) {
    (t.stages || []).forEach(function (s0) {
      if (s0.status === 'draft' && !s0.blockId && s0.src && s0.src.mode === 'all') {
        try { Stage.applySrc(t, s0, true); } catch (e) { /* soft：不阻塞加队 */ }
      }
    });
  }

  function viewList() {
    var all = Store.list();
    var archN = 0;
    all.forEach(function (tx) { if (tx.archived) archN++; });
    var list = all.filter(function (tx) { return !tx.archived; }); // 主列表只显示未归档赛事
    // 待录分聚合（V1.0.4.79）：各赛事未完赛阶段的 ready/pending 场次（只统计未归档赛事）
    var pendBy = {}, pendTotal = 0, pendTours = [];
    list.forEach(function (t0) {
      var p = 0;
      t0.stages.forEach(function (s0) {
        if (s0.status === 'done' || s0.status === 'draft') return;
        (s0.matches || []).forEach(function (m0) {
          if (m0.status === 'ready' || m0.status === 'pending') p++;
        });
      });
      if (p > 0) { pendBy[t0.id] = p; pendTotal += p; pendTours.push({ id: t0.id, name: t0.name, p: p }); }
    });
    var pendBar = pendTotal ? '<div class="pendbar">' + UT.ic('clipboard') + ' 待录分 <b>' + pendTotal + '</b> 场：' +
      pendTours.map(function (x) {
        return '<span class="team-link" data-act="open-t" data-id="' + x.id + '">' +
          esc(x.name) + '（' + x.p + '）</span>';
      }).join('、') + '</div>' : '';
    var cards = (showArchived ? all.filter(function (tx) { return tx.archived; }) : list)
      .map(function (t) { return tcardHTML(t, !!showArchived, pendBy); }).join('');

    if (!cards) {
      if (showArchived) {
        cards = '<div class="empty"><p>' + UT.ic('package') + ' 还没有已归档赛事。</p>' +
          '<div class="empty-btns"><button class="btn" data-act="toggle-archived">← 返回赛事列表</button></div></div>';
      } else if (all.length) {
        cards = '<div class="empty"><p>全部赛事已归档。</p>' +
          '<div class="empty-btns"><button class="btn" data-act="toggle-archived">' + UT.ic('package') + ' 查看已归档赛事（' + archN + '）</button>' +
          '<button class="btn primary" data-act="new-t">＋ 新建赛事</button></div></div>';
      } else {
        cards = '<div class="empty">' +
          '<p>还没有赛事，创建一个后开始安排赛程。</p>' +
          '<div class="empty-btns">' +
          '<button class="btn primary" data-act="new-t">＋ 新建赛事</button>' +
          '<button class="btn" data-act="sample">载入示例赛事</button>' +
          '</div></div>';
      }
    }

    /* 首页二级菜单（默认折叠）：📋 待录分汇总 + 🏆 赛季积分榜收进可展开抽屉；
       📦 已归档赛事按钮与总览条并排（V1.0.9.128，归档赛事只在这里进） */
    var ovLabel = pendTotal
      ? '' + UT.ic('clipboard') + ' 赛事总览（待录分 ' + pendTotal + ' 场 · 赛季积分）'
      : '' + UT.ic('clipboard') + ' 赛事总览（赛季积分）';
    var ovbar = '<div class="ovbar"><button class="btn ghost" data-act="toggle-overview">' +
      ovLabel + (showOverview ? ' ▴' : ' ▾') + '</button>' +
      '<button class="btn ghost" data-act="league-open" title="跨赛事升降级联赛（二级页）">' + UT.ic('shield') + ' 联赛</button>' +
      '<button class="btn ghost" data-act="toggle-archived">' + UT.ic('package') + ' 已归档赛事（' + archN + '）</button></div>';
    var ovBody = (showOverview && !showArchived)
      ? '<div class="ovbody">' + pendBar + seasonBoard() + '</div>' : '';
    /* 归档视图顶部：标题 + 返回按钮（与 showArchived 并列复位） */
    var archHead = showArchived
      ? '<div class="ovbar"><h2 style="margin:0">' + UT.ic('package') + ' 已归档赛事</h2>' +
        '<button class="btn ghost" data-act="toggle-archived">← 返回赛事列表</button></div>'
      : '';

    return '<header class="topbar">' +
      '<div class="brand"><button class="brand-home" data-act="nav-list" title="回到赛事模拟器首页">' +
      '<span class="logo">◉</span><span><h1>赛事模拟器</h1><div class="sub">本地存储 · 多窗口同步 · 多阶段多赛制</div></span></button></div>' +
      '<div class="topbar-acts">' +
      '<button class="btn ghost" data-act="app-settings" title="全局设置">' + UT.ic('settings') + ' 设置</button>' +
      '<button class="btn ghost" data-act="nav-about">关于 · 更新日志</button>' +
      '<button class="btn primary" data-act="new-t">＋ 新建赛事</button>' +
      '<button class="btn" data-act="import-open">导入</button>' +
      '<button class="btn" data-act="export-all">导出全部</button>' +
      (all.length ? '<button class="btn" data-act="sample">示例</button>' : '') +
      (all.length ? '<button class="btn ghost danger" data-act="clear-all">清空数据</button>' : '') +
      '</div></header>' +
      '<main class="wrap">' + bkBanner() + ovbar + ovBody + archHead + '<section class="grid">' + cards + '</section>' +
      '<footer class="foot">数据仅保存在本机浏览器 localStorage，不会上传。同一浏览器多开窗口会实时互通。' +
      ' · <a class="foot-link" href="#/about">关于与更新日志</a></footer>' +
      '</main>';
  }

  /* 赛事已完赛（存在最终阶段且已结束）：队伍名单与全局种子顺位锁定 */
  function tourCompleted(t) {
    return !!(t && (t.stages || []).some(function (s2) {
      return s2.kind === 'final' && s2.status === 'done';
    }));
  }

  /* ================= 赛事页 ================= */
  function viewTour(t) {
    var pzSumT = 0; // 各阶段奖金池合计（只读展示，V1.0.2.67）
    t.stages.forEach(function (s2) { if (s2.prize) pzSumT += s2.prize.total || 0; });
    var tourDone = tourCompleted(t);
    var teamRows = t.teams.map(function (tm, i) {
      return '<div class="trow" data-tid="' + tm.id + '">' +
        '<span class="seed">' + (i + 1) + '</span>' +
        teamLink(tm.id, '<span class="tn">' + esc(tm.name) + '</span>') +
        '<span class="row-acts">' +
        (tourDone ? '' :
          '<button class="btn-mini" data-act="team-up" data-tid="' + tm.id + '" title="上移"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button class="btn-mini" data-act="team-down" data-tid="' + tm.id + '" title="下移"' + (i === t.teams.length - 1 ? ' disabled' : '') + '>↓</button>') +
        '<button class="btn-mini" data-act="team-entry" data-tid="' + tm.id + '" title="出场阶段（该队首次出场的阶段）">' + (tm.entry ? '' + UT.ic('settings') + '*' : '' + UT.ic('settings') + '') + '</button>' +
        '<button class="btn-mini" data-act="team-ren" data-tid="' + tm.id + '">改名</button>' +
        '<button class="btn-mini danger" data-act="team-del" data-tid="' + tm.id + '">✕</button>' +
        '</span></div>';
    }).join('');

    /* 阶段行（V1.0.9.127）：按节点序渲染——普通阶段一个节点；大阶段一个分组行 + 可展开的缩进子阶段行 */
    var srowOf = function (s, sidxTxt, sub, canIns) {
      var p = FT.progress(s);
      var badge = statusBadge(s.status);
      return '<div class="srow" data-sid="' + s.id + '"' + (sub ? ' style="padding-left:30px"' : '') + '>' +
        '<span class="sidx">' + sidxTxt + '</span>' +
        '<span class="stype">' + Stage.TYPES[s.type].icon + ' ' + Stage.TYPES[s.type].name +
        (s.kind === 'playin' ? ' <span class="badge pi">附加赛</span>' : '') + '</span>' +
        '<span class="snm" data-act="stage-open" data-sid="' + s.id + '">' + esc(s.name) + '</span>' +
        badge +
        '<span class="sprog">' + (s.matches.length ? p.done + '/' + p.total + ' 场' : '未开始') + '</span>' +
        '<span class="row-acts">' +
        (canIns ? '<button class="btn-mini" data-act="stage-insert-pi" data-sid="' + s.id +
          '" title="在「' + esc(s.name) + '」之前插入附加赛阶段（其后阶段须未开赛）">⊕ 附</button>' : '') +
        '<button class="btn-mini" data-act="stage-rename" data-sid="' + s.id + '" title="重命名阶段">✎</button>' +
        '<button class="btn-mini" data-act="stage-open" data-sid="' + s.id + '">' + (s.status === 'draft' ? '设置' : '进入') + '</button>' +
        '<button class="btn-mini danger" data-act="stage-del" data-sid="' + s.id + '">✕</button>' +
        '</span></div>';
    };
    var stageRows = Stage.nodeSeq(t).map(function (nd, ni) {
      if (nd.type === 'stage') return srowOf(nd.st, String(ni + 1), false, ni > 0);
      var blk = nd.blk, subs = nd.stages;
      var bDone = Stage.blockDone(t, blk);
      var bActive = !bDone && subs.some(function (s2) { return s2.status === 'active'; });
      var openB = showBlocks[blk.id] !== false;
      var head = '<div class="srow" data-blkid="' + blk.id + '">' +
        '<span class="sidx">' + (ni + 1) + '</span>' +
        '<span class="stype">' + UT.ic('package') + ' 大阶段' + (blk.kind === 'lcq' ? ' <span class="badge pi">LCQ</span>' :
          blk.kind === 'playin' ? ' <span class="badge pi">附加赛</span>' : '') + '</span>' +
        '<span class="snm" data-act="block-toggle" data-blkid="' + blk.id + '" title="展开 / 收起子阶段">' +
        esc(blk.name) + (openB ? ' ▲' : ' ▼') + '</span>' +
        statusBadge(bDone ? 'done' : bActive ? 'active' : 'draft') +
        '<span class="sprog">' + subs.length + ' 个子阶段 · ' +
          (blk.kind === 'playin' ? '串联执行' : (blk.split === 'snake' ? '蛇形分入' : '种子序均分')) + '</span>' +
        '<span class="row-acts">' +
        '<button class="btn-mini" data-act="block-toggle" data-blkid="' + blk.id + '">' + (openB ? '收起' : '展开') + '</button>' +
        (blk.kind === 'playin' && !bDone ? '<button class="btn-mini" data-act="blk-pi-add" data-blkid="' + blk.id +
          '" title="插入附加赛子阶段（取前一子阶段的落败名次段，可改）">＋附</button>' : '') +
        (bDone ? '' : '<button class="btn-mini" data-act="block-start" data-blkid="' + blk.id +
          '" title="' + (blk.kind === 'playin' ?
            '按填充来源取队伍分入子1并开赛；后续子阶段按其 quota 串联等待' :
            '按填充来源取队伍并分入各子阶段，各自独立开赛') + '">开赛</button>') +
        '<button class="btn-mini danger" data-act="block-del" data-blkid="' + blk.id +
        '" title="删除大阶段及其全部子阶段">✕</button>' +
        '</span></div>';
      var child = openB ? subs.map(function (s2) { return srowOf(s2, '', true, false); }).join('') : '';
      return head + child;
    }).join('');

    return '<header class="topbar">' +
      '<div class="brand"><button class="brand-home logo-only" data-act="nav-list" title="回到赛事模拟器首页"><span class="logo">◉</span></button>' +
      '<button class="btn ghost" data-act="nav-list">← 列表</button>' +
      '<div><div class="t-head"><h1>' + esc(t.name) + '</h1>' +
      '<button class="btn-mini" data-act="tour-rename" data-id="' + t.id + '" title="重命名赛事">✎</button></div>' +
      '<div class="sub">' + t.teams.length + ' 支队伍 · ' + t.stages.length + ' 个阶段 · 更新于 ' + UT.fmtTime(t.updatedAt) +
      (t.lab === 1 ? ' <span class="badge pi">实验室</span>' : '') + '</div>' +
      (t.lab === 1 ? labNoteHTML('sub-note') : '') + '</div></div>' +
      '<div class="topbar-acts">' +
      (pzSumT > 0 ? '<span class="badge ok" title="各阶段奖金池合计（只读）">' + UT.ic('coins') + ' 总奖金池 ' + fmtMoney(pzSumT) + '</span>' : '') +
      (tourMoreAvail(t) ? '<button class="btn ghost" data-act="tour-more" title="更多：战报 / 冠军之路（只读）">⋯ 更多</button>' : '') +
      '<button class="btn ghost" data-act="tour-theme" title="本赛事独立配色">' + UT.ic('palette') + ' 配色</button>' +
      '<button class="btn ghost" data-act="live-share-open" title="只读共享本赛事（局域网 / 跨网络）">' + UT.ic('broadcast') + ' 共享</button>' +
      '<button class="btn ghost" data-act="app-settings" title="全局设置">' + UT.ic('settings') + ' 设置</button>' +
      '<button class="btn" data-act="export-t" data-id="' + t.id + '">导出本赛事</button>' +
      '<button class="btn ghost danger" data-act="del-t" data-id="' + t.id + '">删除赛事</button>' +
      '</div></header>' +
      '<main class="wrap two-col">' +
      '<section class="panel">' +
      '<h2>队伍 <span class="dim">' + t.teams.length + ' 支</span>' +
        (!Store.isViewer() && !tourDone ? '<button class="btn-mini" data-act="team-batch-ren-open" style="margin-left:8px;font-weight:400" title="批量改名 / 前后缀 / 关键词替换">' + UT.ic('wrench') + ' 批量改名</button>' : '') + '</h2>' +
      (tourDone
        ? '<div class="addbar"><span class="dim">' + UT.ic('flag') + ' 赛事已完赛，队伍名单与种子顺位已锁定，不能添加或调整。</span></div>'
        : '<div class="seg">' +
          '<button class="segbtn' + (teamMode === 'single' ? ' on' : '') + '" data-act="team-mode" data-mode="single">单个添加</button>' +
          '<button class="segbtn' + (teamMode === 'bulk' ? ' on' : '') + '" data-act="team-mode" data-mode="bulk">批量粘贴</button>' +
          '</div>' +
          (teamMode === 'bulk'
            ? '<div class="addbar col">' +
              '<textarea class="inp area" id="teamBulkIn" rows="7" placeholder="每行一个队伍名，一次性粘贴，例如：&#10;龙之队&#10;休斯泰坦&#10;首尔王朝"></textarea>' +
              '<div class="addbar"><button class="btn primary" data-act="team-bulk-add">全部加入</button>' +
              '<span class="hint-inline">按行拆分全部加入；与已有队名重复的行自动跳过</span></div></div>'
            : '<div class="addbar">' +
              '<input class="inp" id="teamNameIn" placeholder="输入队伍名称，回车添加" maxlength="24">' +
              '<button class="btn primary" data-act="team-add">添加</button></div>')) +
      '<div class="list">' + (teamRows || '<div class="empty sm">还没有队伍，先添加 2 支以上。</div>') + '</div>' +
      '</section>' +
      '<section class="panel">' +
      '<h2>赛程阶段 <span class="dim">' + t.stages.length + ' 个</span>' +
      (t.stages.length >= 2 ? '<button class="btn-mini" data-act="flow-open" style="margin-left:8px;font-weight:400" title="可视化查看/调整各阶段晋级来源与名额">晋级路径</button>' : '') +
      '</h2>' +
      '<div class="list">' + (stageRows || '<div class="empty sm">还没有阶段。例如：先建「小组赛（循环）」，结束后再建「淘汰赛」。</div>') + '</div>' +
      (t.stages.some(function (x) { return x.kind === 'final'; })
        ? '<div class="addbar"><span class="dim">' + UT.ic('flag') + ' 已有最终阶段，赛事结构已封顶，不能再添加阶段。</span></div>'
        : '<div class="addbar"><button class="btn primary" data-act="stage-add">＋ 添加阶段</button></div>') +
      '<p class="hint">阶段之间按顺序晋级：上一阶段结束后，可在下一阶段设置「前 N 名 / 每组前 K 名 / 手动」来源。</p>' +
      '</section>' +
      '</main>';
  }

  function statusBadge(s) {
    if (s === 'done') return '<span class="badge ok">已结束</span>';
    if (s === 'active') return '<span class="badge run">进行中</span>';
    return '<span class="badge draft">草稿</span>';
  }

  /* ================= 阶段页 ================= */
  function viewStage(t, st) {
    if (st && st.type === 'swiss' && st.status === 'active') Stage.healSwiss(st); // 展示前清掉重复轮次（V1.0.0.52）
    var idx = t.stages.indexOf(st);
    /* 「阶段 x/y」按节点序（DESIGN §6.3）：大阶段整体算 1 个节点；子阶段附「大阶段 · 子阶段名」小标 */
    var seqV = Stage.nodeSeq(t), nIdxV = -1;
    for (var nv = 0; nv < seqV.length; nv++) {
      var ndV = seqV[nv];
      if (ndV.type === 'stage' ? ndV.st === st : ndV.stages.indexOf(st) >= 0) { nIdxV = nv; break; }
    }
    var blkV = Stage.blockOf(t, st);
    var posV = '阶段 ' + (nIdxV >= 0 ? nIdxV + 1 : idx + 1) + '/' + seqV.length;
    if (blkV) posV += ' · 大阶段「' + esc(blkV.name) + '」· 子阶段「' + esc(st.name) + '」';
    var head = '<header class="topbar">' +
      '<div class="brand"><button class="brand-home logo-only" data-act="nav-list" title="回到赛事模拟器首页"><span class="logo">◉</span></button>' +
      '<button class="btn ghost" data-act="nav-tour" data-id="' + t.id + '">← 赛事</button>' +
      '<div><h1>' + esc(st.name) + '</h1>' +
      '<div class="sub">' + posV + ' · ' +
      Stage.TYPES[st.type].icon + ' ' + Stage.TYPES[st.type].name +
      ' · ' + fmtLabel(st) + ' ' + statusBadge(st.status) +
      (st.lab === 1 ? ' <span class="badge pi">实验室</span>' : '') + '</div>' +
      (st.lab === 1 || (t.lab === 1) ? labNoteHTML('sub-note') : '') + '</div></div>' +
      '<div class="topbar-acts">' +
      ((st.lab === 1 || repDone(st).length || (st.status !== 'draft' && (st.matches || []).some(function (m) { return m.status === 'ready'; })) ||
        (typeof LiveShare !== 'undefined' && LiveShare.active()))
        ? '<button class="btn ghost" data-act="stage-more" title="更多：战报 / 体检 / 批量录分 / 竞猜">⋯ 更多</button>' : '') +
      '<button class="btn ghost" data-act="live-share-open" title="只读共享本赛事（局域网 / 跨网络）">' + UT.ic('broadcast') + ' 共享</button>' +
      '<button class="btn ghost" data-act="app-settings" title="全局设置">' + UT.ic('settings') + ' 设置</button>' +
      (snapStack.length && snapStack[snapStack.length - 1].tid === t.id && snapStack[snapStack.length - 1].sid === st.id
        ? '<button class="btn ghost" data-act="undo-score" title="回滚本阶段上一笔录分（整阶段赛程恢复）；可撤销最近10笔，连点连撤，栈空即隐藏（还可撤 ' + snapStack.length + ' 笔）">↩ 撤销上一笔</button>' : '') +
      (st.status !== 'draft' ? '<button class="btn ghost danger" data-act="stage-reset">重置赛程</button>' : '') +
      '</div></header>';

    var body = st.status === 'draft' ? draftBody(t, st) : activeBody(t, st);
    return head + '<main class="wrap">' + body + '</main>';
  }

  /* ---------- 可选额外权利（复活牌，DESIGN §8）：来源设置面板的次要折叠块 ----------
     rightsStageOptions：本阶段之前的所有节点（nodeSeq 口径，含大阶段子阶段/LCQ，带归属标注） */
  function rightsStageOptions(t, st) {
    var out = [], seq = Stage.nodeSeq(t), myN = -1, i, j;
    for (i = 0; i < seq.length; i++) {
      var ndR = seq[i];
      if (ndR.type === 'stage' ? ndR.st === st : ndR.stages.indexOf(st) >= 0) { myN = i; break; }
    }
    if (myN < 0) { // 兜底：平铺下标
      var siR = t.stages.indexOf(st);
      for (j = 0; siR > 0 && j < siR; j++) out.push(t.stages[j]);
      return out;
    }
    for (i = 0; i < myN; i++) {
      var arrR = seq[i].type === 'stage' ? [seq[i].st] : seq[i].stages;
      for (j = 0; j < arrR.length; j++) out.push(arrR[j]);
    }
    return out;
  }

  function rightsRowHTML(t, st, rr, ri, cands) {
    rr = rr || {};
    var opts = cands.map(function (c) {
      return '<option value="' + c.id + '"' + (rr.fromSid === c.id ? ' selected' : '') + '>' +
        esc(stageOptLabel(t, c)) + '</option>';
    }).join('');
    var nR = UT.clamp(parseInt(rr.n, 10) || 2, 1, 64);
    return '<div class="qitem" data-ri="' + ri + '" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:4px 0">' +
      '<select class="sel" data-rights-from>' + opts + '</select> ' +
      '前 <input class="inp num" data-rights-n type="number" min="1" max="64" value="' + nR + '"> 名 ' +
      '<label class="ck"><input type="checkbox" data-rights-pg' + (rr.perGroup ? ' checked' : '') + '> 每组前N</label> ' +
      '<button class="btn-mini danger" data-act="rights-del" data-i="' + ri + '">✕</button>' +
      '</div>';
  }

  /* 从权利容器读出现值；全删 → 空数组（调用方据此删除 st.rights 字段） */
  function readRights(box) {
    var out = [];
    if (!box) return out;
    Array.prototype.forEach.call(box.querySelectorAll('.qitem'), function (r) {
      var fs = (r.querySelector('[data-rights-from]') || {}).value || '';
      if (!fs) return;
      var ne = r.querySelector('[data-rights-n]');
      var pe = r.querySelector('[data-rights-pg]');
      out.push({ fromSid: fs, n: UT.clamp(parseInt(ne && ne.value, 10) || 2, 1, 64), perGroup: !!(pe && pe.checked) });
    });
    return out;
  }

  /* ---------- 草稿（配置） ---------- */
  /* 擂台赛 · 夺冠条件配置（7 项可任意勾选 + ↑↓ 自定义判定顺序） */
  var KING_COND_DEF = {
    wins:     { n: '先达 N 胜夺冠',          key: 'kingWin',      dflt: 5 },
    streak:   { n: '先达 N 连胜夺冠',        key: 'kingStreak',   dflt: 3 },
    beatAll:  { n: '击败所有挑战者夺冠',     key: null },
    distinct: { n: '击败 N 支不同队伍夺冠',  key: 'kingDistinct', dflt: 3 },
    defend:   { n: '连续守擂 N 场夺冠',      key: 'kingDefend',   dflt: 3 },
    lead:     { n: '领先第二名 N 胜夺冠',    key: 'kingLead',     dflt: 3 },
    mapPts:   { n: '累计盘分达 N 夺冠',      key: 'kingMapPts',   dflt: 30 }
  };
  function kingCfgRows(st) {
    var cfg = st.config || {};
    var ord = FT.kingOrder(cfg), on = FT.kingConds(cfg);
    var conds = ord.map(function (k, i) {
      var d = KING_COND_DEF[k];
      var numHTML = d.key ? ' <input class="inp num" type="number" min="1" max="999" style="width:64px" data-kval="' +
        d.key + '" value="' + (parseInt(cfg[d.key], 10) || d.dflt) + '">' : '';
      return '<div class="tbrow" style="padding:4px 0">' +
        '<label class="ck"><input type="checkbox" data-kcond="' + k + '"' + (on.indexOf(k) >= 0 ? ' checked' : '') + '>' + d.n + '</label>' + numHTML +
        '<span class="row-acts" style="margin-left:auto">' +
        '<button class="btn-mini" data-act="king-move" data-kkey="' + k + '" data-kdir="-1"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button class="btn-mini" data-act="king-move" data-kkey="' + k + '" data-kdir="1"' + (i === ord.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '</span></div>';
    }).join('');
    var lbOn = FT.kingLBOn(cfg);
    return row('守擂 + 败者组复活', '<select class="sel" data-cfg="kingLB">' +
      '<option value="0"' + (lbOn ? '' : ' selected') + '>关（经典擂台赛：败者回队尾）</option>' +
      '<option value="1"' + (lbOn ? ' selected' : '') + '>开（首败进败者组 · 连胜达标直接夺冠 · 否则败者组冠军挑战擂主）</option></select>' +
      (lbOn ? ' <select class="sel" data-cfg="kingLBMode">' +
        '<option value="fifo"' + (cfg.kingLBMode === 'seed' ? '' : ' selected') + '>败者组按掉落先后</option>' +
        '<option value="seed"' + (cfg.kingLBMode === 'seed' ? ' selected' : '') + '>败者组按种子序</option></select>' : '') +
      '<span class="hint-inline">开启后默认累计 2 败出局（跟随下方「累计败场淘汰」）；胜者组首败掉入败者组，胜者组连胜达标直接锁定名次，否则胜者组打完后败者组决出冠军，与擂主单场定胜负，赢家成为新擂主继续守擂；每锁一个名次后重置进入下一轮</span>') +
      row('夺冠条件（按顺序判定）', '<div class="tblist">' + conds + '</div>' +
      '<span class="hint-inline">可多选、可只选一个；同时达成时按上方从上到下顺序取第一条为夺冠原因；↑↓ 自定义顺序</span>') +
      row('累计败场淘汰', '<input class="inp num" type="number" min="0" max="99" data-cfg="kingLossLimit" value="' +
        (parseInt(cfg.kingLossLimit, 10) || 0) + '">' +
      '<span class="hint-inline">0 = 不淘汰，败者一直回队尾；&gt;0 = 累计输满 N 场直接淘汰、退出后续轮次</span>') +
      row('精确排名', '<label class="ck"><input type="checkbox" data-cfg="kingExact"' +
        (FT.kingExactOn(cfg) ? ' checked' : '') + '> 开启后继续排完后续名次</label> ' +
        '<select class="sel" data-cfg="kingExactTo"' + (FT.kingExactOn(cfg) ? '' : ' disabled') + '>' +
        [[0, '全部名次'], [2, '精确到前 2 名'], [3, '精确到前 3 名'], [4, '精确到前 4 名'], [6, '精确到前 6 名']].map(function (o) {
          return '<option value="' + o[0] + '"' + ((parseInt(cfg.kingExactTo, 10) || 0) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select>' +
      '<span class="hint-inline">分出冠军后不结束：未锁定队伍中战绩最高者接任擂主继续挑战，谁先达成任一夺冠条件即锁定下一名次（如 4 胜夺冠、第 2 名已有 3 胜则再赢 1 场即定第 2）；战绩全程累计</span>') +
      '<p class="hint">1 号种子坐擂、2..N 按种子排队挑战，胜者坐擂/连任、败者回队尾；不允许平局。关闭精确排名时，第 2 名起按 胜场 → 大分 → 小分 → 种子 排序。' +
      (lbOn ? '当前已开「守擂+败者组复活」：胜者组首败进败者组、败者组内部单败淘汰制守擂、败者组冠军向擂主发起一次复活挑战（单场定胜负，赢家成为新擂主并延续连胜）；' : '') +
      '仅开赛前可改。</p>';
  }

  /* ---------- 淘汰赛自定义对阵排位（草稿期，拖动/点选交换任意签位与轮空） ---------- */
  function standardSeatOrder(st) {
    var n = st.teamIds.length, size = FT.pow2(n), order = FT.seedOrder(size);
    return order.map(function (sd) { return sd <= n ? st.teamIds[sd - 1] : null; });
  }
  function seatOrderOK(st, arr) {
    if (!st || !Array.isArray(arr)) return false;
    var n = (st.teamIds || []).length, size = FT.pow2(n);
    if (!n || arr.length !== size) return false;
    var seen = {}, cnt = 0;
    for (var i = 0; i < size; i++) {
      var x = arr[i];
      if (x == null) continue;
      if (seen[x] || st.teamIds.indexOf(x) < 0) return false;
      seen[x] = 1; cnt++;
    }
    return cnt === n;
  }
  function seatBaseline(t, st) {
    if (seatOrderOK(st, st.seatOrder)) return st.seatOrder.slice();
    var n = (st.teamIds || []).length;
    if (n >= 2) {
      try {
        var sl = Stage.buildSlots(t, st);
        if (seatOrderOK(st, sl)) return sl.slice();
      } catch (e) { /* 回退标准 */ }
      return standardSeatOrder(st);
    }
    return [];
  }
  function seatFirstRoundText(st) {
    if (!seatOrderOK(st, st.seatOrder)) return '';
    var parts = [];
    function lbl(tid) {
      if (!tid) return '轮空';
      var k = st.teamIds.indexOf(tid) + 1;
      return (k > 0 ? k + '号' : '?');
    }
    for (var i = 0; i < st.seatOrder.length; i += 2) {
      parts.push(lbl(st.seatOrder[i]) + ' vs ' + lbl(st.seatOrder[i + 1]));
    }
    return parts.join(' · ');
  }
  function openSeatModal(t, st) {
    if (!t || !st) return;
    var n = (st.teamIds || []).length, size = FT.pow2(n);
    if (!seatDraft || seatDraftTid !== st.id || seatDraft.length !== size) {
      seatDraft = seatBaseline(t, st);
      seatDraftTid = st.id;
      seatPick = null;
    }
    var pairs = '';
    for (var i = 0; i < size; i += 2) {
      var a = i, b = i + 1;
      pairs += '<div class="seat-match"><div class="seat-mh">首轮对阵 ' + (i / 2 + 1) + '</div>' +
        seatSlotHTML(t, st, a) + seatSlotHTML(t, st, b) + '</div>';
    }
    var body = '<p class="hint" style="margin-top:0">拖动队伍名到任意格子即可互换位置（也可先点一格、再点另一格）。' +
      '把队伍拖进「轮空位」= 该队轮空直接晋级下一轮；把轮空位上的队伍换出来 = 该队改打首轮。' +
      (size > n ? '本阶段 ' + n + ' 队 → ' + size + ' 签位，共 ' + (size - n) + ' 个轮空位（不必给前几号种子，可任意分配）。' : '本阶段为满签（' + n + ' 队），无轮空位。') +
      '</p>' +
      '<div class="seat-grid" id="seatGrid">' + pairs + '</div>' +
      '<div class="addbar" style="margin-top:10px"><button class="btn ghost" type="button" data-act="seat-reset">恢复标准排位</button>' +
      '<span class="hint-inline">保存后开赛按此排位生成对阵；优先于「第 N 名起轮空 / 手动轮空」。离开前请点「保存排位」。</span></div>';
    openModal('自定义对阵排位 · ' + esc(st.name), body, function () {
      var arr = seatDraft.slice();
      if (!seatOrderOK(st, arr)) { toast('排位数据不完整，请恢复标准排位后重试', false); return false; }
      st.seatOrder = arr;
      // 与实验室入口互斥：保存自定义排位时自动关闭实验室自定义
      if (st.lab === 1) {
        st.lab = 0;
        delete st.config.labMode; delete st.config.labEntries; delete st.config.labExtraPairs; delete st.config.labDropOrder;
        st.matches = []; st.status = 'draft';
        try { Stage.start(t, st); } catch (eS) {}
        toast('已关闭实验室自定义入口，改用自定义对阵排位');
      }
      seatDraft = null; seatDraftTid = null; seatPick = null;
      save(); render();
      toast('已保存自定义对阵排位（' + arr.length + ' 签位）');
      return true;
    }, '保存排位', 'modal-wide');
    bindSeatGrid();
  }
  function seatSlotHTML(t, st, i) {
    var tid = seatDraft[i], tm = tid ? findTeam(t, tid) : null;
    var picked = seatPick === i ? ' picked' : '';
    if (tid) {
      var sd = st.teamIds.indexOf(tid) + 1;
      return '<div class="seat-slot' + picked + '" draggable="true" data-seat-i="' + i + '" title="拖动到其他位置互换，或点一下再点另一格">' +
        '<span class="seat-seed">' + (sd > 0 ? sd + '号' : '?') + '</span>' +
        '<span class="seat-name">' + esc(tm ? tm.name : '（已删除队伍）') + '</span>' +
        '<span class="seat-grip">⋮⋮</span></div>';
    }
    return '<div class="seat-slot bye' + picked + '" data-seat-i="' + i + '" title="轮空位：把队伍拖到这里可直接晋级下一轮">' +
      '<span class="seat-bytxt">轮空位</span><span class="seat-byhint">拖入队伍</span></div>';
  }
  function refreshSeatModal() {
    if (!CT || !CS) return;
    var mb = $('modalBody'), st0 = mb ? mb.scrollTop : 0;
    openSeatModal(CT, CS);
    mb = $('modalBody');
    if (mb) mb.scrollTop = st0;
  }
  function bindSeatGrid() {
    var grid = $('seatGrid');
    if (!grid || grid._seatBound) return;
    grid._seatBound = 1;
    function idxOf(ev, sel) {
      var c = ev.target && ev.target.closest ? ev.target.closest(sel) : null;
      if (!c) return -1;
      var i = parseInt(c.getAttribute('data-seat-i'), 10);
      return isNaN(i) ? -1 : i;
    }
    grid.addEventListener('click', function (ev) {
      var i = idxOf(ev, '.seat-slot');
      if (i < 0) return;
      if (seatPick == null) { seatPick = i; refreshSeatModal(); return; }
      if (seatPick === i) { seatPick = null; refreshSeatModal(); return; }
      var tmp = seatDraft[seatPick]; seatDraft[seatPick] = seatDraft[i]; seatDraft[i] = tmp;
      seatPick = null;
      refreshSeatModal();
    });
    var dragFrom = null;
    grid.addEventListener('dragstart', function (ev) {
      var i = idxOf(ev, '.seat-slot');
      if (i < 0) return;
      dragFrom = i;
      try { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(i)); } catch (e) {}
      var c = ev.target.closest ? ev.target.closest('.seat-slot') : null;
      if (c) c.classList.add('dragging');
    });
    grid.addEventListener('dragover', function (ev) {
      var i = idxOf(ev, '.seat-slot');
      if (i < 0) return;
      ev.preventDefault();
      try { ev.dataTransfer.dropEffect = 'move'; } catch (e) {}
      var c = ev.target.closest('.seat-slot');
      if (c) c.classList.add('drop-hover');
    });
    grid.addEventListener('dragleave', function (ev) {
      var c = ev.target && ev.target.closest ? ev.target.closest('.seat-slot') : null;
      if (c) c.classList.remove('drop-hover');
    });
    grid.addEventListener('dragend', function (ev) {
      Array.prototype.forEach.call(grid.querySelectorAll('.seat-slot'), function (c) {
        c.classList.remove('dragging'); c.classList.remove('drop-hover');
      });
    });
    grid.addEventListener('drop', function (ev) {
      var to = idxOf(ev, '.seat-slot');
      if (to < 0) return;
      ev.preventDefault();
      var from = dragFrom;
      if (from == null) { try { from = parseInt(ev.dataTransfer.getData('text/plain'), 10); } catch (e) { from = NaN; } }
      if (from == null || isNaN(from) || from === to) return;
      var tmp = seatDraft[from]; seatDraft[from] = seatDraft[to]; seatDraft[to] = tmp;
      seatPick = null;
      refreshSeatModal();
    });
  }

  function draftBody(t, st) {
    var idx = t.stages.indexOf(st);
    var prev = idx > 0 ? t.stages[idx - 1] : null;

    // 来源
    var srcHTML = '';
    var blkOwner = Stage.blockOf(t, st);
    if (blkOwner && !st.src) {
      // 大阶段统一分配的子阶段（src=null）：不走来源配置，由块开赛时分入
      srcHTML = '<span class="val">由大阶段「' + esc(blkOwner.name) + '」统一分配（' +
        (blkOwner.split === 'snake' ? '蛇形分入' : '种子序均分') + '）—— 在赛事页对大阶段点「开赛」统一填充</span>';
    } else if (!prev) {
      srcHTML = '<span class="val">本赛事全部 ' + t.teams.length + ' 支队伍' +
        (st.src.mode === 'manual' ? '（手动微调见下方）' : '') + '</span>';
      if (st.src.mode !== 'manual' && st.src.mode !== 'all' && !st.blockId) st.src.mode = 'all';
      srcHTML += '<button class="btn ghost" data-act="src-mode-manual">' +
        (st.src.mode === 'manual' ? '恢复：全部队伍' : '改为手动选择') + '</button>';
    } else {
      var prevReady = prev.status === 'done';
      var modes = [];
      if (isGroupedStage(prev)) {
        modes.push(['perGroup', '上一阶段每组前 K 名']);
      }
      modes.push(['topN', '上一阶段总排名前 N 名']);
      if (prevReady) modes.push(['all', '全部队伍']);
      if (prev.kind === 'playin') modes.push(['topKPlusPlayin', '小组前 K 名 + ' +
        (isGroupedStage(prev) ? '附加赛每组前 X 名' : '附加赛前 X 名')]);
      modes.push(['rankRange', '上一阶段第 a ~ b 名（附加赛来源）']);
      modes.push(['quota', '配额来源（逐条指定来源阶段与名次段）']);
      modes.push(['manual', '手动选择']);
      var opts = modes.map(function (m) {
        return '<option value="' + m[0] + '"' + (st.src.mode === m[0] ? ' selected' : '') + '>' + m[1] + '</option>';
      }).join('');
      srcHTML = '<select class="sel" data-srcmode>' + opts + '</select>';
      if (st.src.mode === 'topN') {
        srcHTML += '前 <input class="inp num" data-srcn type="number" min="2" max="64" value="' + st.src.n + '"> 名';
      } else if (st.src.mode === 'perGroup') {
        srcHTML += '每组前 <input class="inp num" data-srcpg type="number" min="1" max="16" value="' + st.src.perGroup + '"> 名';
      } else if (st.src.mode === 'rankRange') {
        srcHTML += '第 <input class="inp num" data-srcfrom type="number" min="1" max="64" value="' +
          (st.src.from || 3) + '"> ~ <input class="inp num" data-srcto type="number" min="1" max="64" value="' +
          (st.src.to || 4) + '"> 名';
      } else if (st.src.mode === 'topKPlusPlayin') {
        // 附加赛可能 itself 是分组赛制 → 文案区分「每组前X」与「总榜前X」（V0.37.41）
        var piGrouped = isGroupedStage(prev);
        srcHTML += '小组(总榜)前 <input class="inp num" data-srcpg type="number" min="1" max="64" value="' +
          (st.src.perGroup || 2) + '"> 名 + ' + (piGrouped ? '附加赛每组前 ' : '附加赛前 ') +
          '<input class="inp num" data-srcpi type="number" min="0" max="64" value="' +
          (st.src.pi != null ? st.src.pi : 1) + '"> 名';
      } else if (st.src.mode === 'quota') {
        // 配额条目编辑器（V1.0.9.127）：上游是大阶段 → 骨架 = 其各子阶段各一条
        if (!Array.isArray(st.src.items) || !st.src.items.length) st.src.items = qSkeleton(t, st);
        srcHTML += '<div id="srcQItems" style="display:block;width:100%">' +
          st.src.items.map(function (itQ, iQ) { return qItemRowHTML(t, itQ, iQ, true); }).join('') + '</div>' +
          '<button class="btn" data-act="qitem-add">＋ 加一条</button> ' +
          '<span class="hint-inline">按条目顺序拼接去重 = 晋级名单与签位序；来源阶段须全部结束</span>';
      }
      var applyReady = st.src.mode === 'quota' ? true : prevReady;
      // 需求A：「应用来源」旁的写入次序开关（小组顺序=现状默认 / 排行榜顺序=最终结果六档三级序）
      srcHTML += '<select class="sel" data-srcord title="「应用来源」写入本阶段队伍名单的次序">' +
        '<option value="group"' + (uiPrefs.srcOrd === 'rank' ? '' : ' selected') + '>按小组顺序</option>' +
        '<option value="rank"' + (uiPrefs.srcOrd === 'rank' ? ' selected' : '') + '>按排行榜顺序</option></select> ';
      srcHTML += '<button class="btn" data-act="src-apply"' + (applyReady ? '' : ' disabled title="上一阶段尚未结束"') + '>应用来源</button>';
      if (!applyReady) srcHTML += '<span class="dim">（上一阶段结束后可应用）</span>';
      if (st.kind === 'playin' && st.src.mode !== 'rankRange' && st.src.mode !== 'manual') {
        srcHTML += '<span class="dim">（附加赛通常用「名次范围」来源）</span>';
      }
      // 可选额外权利（复活牌，DESIGN §8）：次要折叠块，很少用
      var rCands = rightsStageOptions(t, st);
      if (rCands.length) {
        var rList = Array.isArray(st.rights) ? st.rights : [];
        srcHTML += '<details class="rightsbox" style="display:block;width:100%;margin-top:6px"' +
          (rList.length ? ' open' : '') + '>' +
          '<summary class="dim" style="cursor:pointer">可选额外权利（复活牌）</summary>' +
          '<div id="stRights">' + rList.map(function (rr2, ri2) {
            return rightsRowHTML(t, st, rr2, ri2, rCands);
          }).join('') + '</div>' +
          '<button class="btn" data-act="rights-add">＋ 加一条</button> ' +
          '<span class="hint-inline">指定阶段前N名里没拿到常规名额者挤占本阶段常规末位（总票数不变 · 垫底种子 · 冠先亚后）</span>' +
          '</details>';
      }
    }

    // 配置
    var cfg = st.config, cfgHTML = '';
    // 败者组分半（仅草稿阶段可设，开赛前定；缺省视为开）
    var lbSplitOnUI = !(cfg.lbSplit === 0 || cfg.lbSplit === '0' || cfg.lbSplit === false);
    var lbSplitRow = row('败者组分半', '<select class="sel" data-cfg="lbSplit">' +
      '<option value="1"' + (lbSplitOnUI ? ' selected' : '') + '>开（默认）</option>' +
      '<option value="0"' + (lbSplitOnUI ? '' : ' selected') + '>关</option>' +
      '</select> <span class="hint-inline">开 = 胜者组第1、2轮败者分落败者组不同半区，避免提前内战；关 = 旧版结构</span>');
    // 已出线不继续进行（仅淘汰类 single/double/triple；分组与非分组都可开；仅开赛前可设）
    var eeOnUI = cfg.earlyExit === 1 || cfg.earlyExit === '1' || cfg.earlyExit === true;
    var earlyExitRow = row('已锁定出线后跳过剩余比赛',
      '<label class="ck"><input type="checkbox" data-cfg="earlyExit"' + (eeOnUI ? ' checked' : '') +
      '> 双方都已数学锁定同层（都出线 / 都出局）时自动跳过该场</label>' +
      '<span class="hint-inline">按晋级线结构模拟判定；跳过场按当前名次高者推进签位</span>');
    // 同分加赛（Playoff，仅单池循环赛；分组 rr 暂不支持）
    var tbRaw = cfg.tiebreak;
    var tbIsObj = !!tbRaw && typeof tbRaw === 'object' && !Array.isArray(tbRaw);
    var tbOnUI = !!(tbIsObj && tbRaw.on);
    var tbBoUI = (tbIsObj && parseInt(tbRaw.bo, 10)) || 3;
    var tiebreakRow = (cfg.groups || 1) <= 1
      ? row('同分加赛', '<label class="ck"><input type="checkbox" data-cfg="tiebreakOn"' +
        (tbOnUI ? ' checked' : '') + '> 晋级线两侧同分时自动加赛</label> BO <select class="sel" data-cfg="tiebreakBo">' +
        [1, 3, 5, 7].map(function (x) {
          return '<option value="' + x + '"' + (tbBoUI === x ? ' selected' : '') + '>BO' + x + '</option>';
        }).join('') +
        '</select> <span class="hint-inline">仅单池：第 N 与第 N+1 名同分时加赛一场定席位</span>')
      : row('同分加赛', '<span class="dim">分组循环赛暂不支持（仅单池）</span>');
    /* ---- 三赛制开关行（agent-71；仅草稿可设）：赛前入围赛（single/double/triple）、
     * 每轮重排种子（single）、分半区（ladder）—— 默认全关 = 旧赛事逐字节不变 ---- */
    var piOnUI = cfg.playin === 1 || cfg.playin === '1' || cfg.playin === true;
    var piNT = st.type === 'crossover' ? FT.crossField(st).length : st.teamIds.length; // 交叉淘汰：入围赛作用于阶段二出线池（与引擎 playinPlan 的 field 同口径）
    var piTUI = 0, PI_TIERS = [3, 4, 6, 8, 12, 16, 24, 32, 48, 64];
    for (var piI = 0; piI < PI_TIERS.length; piI++) if (PI_TIERS[piI] <= piNT) piTUI = PI_TIERS[piI];
    var piNeedUI = piNT - piTUI;
    var piKUI = parseInt(cfg.playinK, 10);
    if (!(piKUI >= 1)) piKUI = piNeedUI;
    if (piKUI > piNeedUI) piKUI = piNeedUI;
    var playinRow = row('赛前入围赛',
      '<select class="sel" data-cfg="playin">' +
      '<option value="0"' + (piOnUI ? '' : ' selected') + '>关（按队数直接签位）</option>' +
      '<option value="1"' + (piOnUI ? ' selected' : '') + '>开（先打入围赛，胜者按序补目标签表尾部签位）</option>' +
      '</select>' +
      (piOnUI && piNeedUI > 0
        ? ' <span class="dim">k=</span><input class="inp num" data-cfg="playinK" type="number" min="1" max="' + piNeedUI + '" value="' + piKUI + '">'
        : '') +
      '<span class="hint-inline">' + (piNeedUI > 0
        ? '目标 T = ' + piTUI + '（4/8/16/32/64 与 3/6/12/24/48 档中 ≤队数的最大者），需打 need = ' + piNeedUI +
          ' 场；k = 受挑战尾签位数（1..' + piNeedUI + '，默认 ' + piNeedUI + ' = 对折；k 小于 need = 主链+副决）' +
          '；负者直接淘汰（多败也不进败者组）；开 = 标准签位（忽略手动轮空/种子分池/波次/直入）'
        : '队数已达目标档（T = N），开关无效果') + '</span>');
    var rsOnUI = cfg.reseed === 1 || cfg.reseed === '1' || cfg.reseed === true;
    var reseedRow = row('每轮重排种子',
      '<select class="sel" data-cfg="reseed">' +
      '<option value="0"' + (rsOnUI ? '' : ' selected') + '>关（固定签位，与旧版一致）</option>' +
      '<option value="1"' + (rsOnUI ? ' selected' : '') + '>开（每轮按原种子重排存活队伍）</option>' +
      '</select><span class="hint-inline">每轮开始前按原种子重排：1位×当前最弱存活、2位×次弱…（奇数中位轮空），确定性两跑一致；开启时忽略手动轮空/种子分池，且不生成季军战与精确名次；仅开赛前可改</span>');
    var avOnUI = cfg.avoidCrossRematch === 1 || cfg.avoidCrossRematch === '1' || cfg.avoidCrossRematch === true;
    var avoidRow = row('跨阶段避免重逢', '<label class="ck"><input type="checkbox" data-cfg="avoidCrossRematch"' +
      (avOnUI ? ' checked' : '') + '> 开启</label>' +
      '<span class="hint-inline">瑞士轮/特殊瑞士轮配对与交叉淘汰赛阶段二签位尽量避开此前阶段已交手对手（交叉赛含阶段一历史）；默认关 = 旧版逐字节不变</span>');
    var spOnUI = cfg.splitHalves === 1 || cfg.splitHalves === '1' || cfg.splitHalves === true;
    var splitRow = row('分半区',
      '<select class="sel" data-cfg="splitHalves">' +
      '<option value="0"' + (spOnUI ? '' : ' selected') + '>关（单条挑战链，与旧版一致）</option>' +
      '<option value="1"' + (spOnUI ? ' selected' : '') + '>开（1、2号分居两半区顶端且同轮平行，3..N 对折分配，半区顶决战）</option>' +
      '</select><span class="hint-inline">奇数队多出一场加在2号半区底部、短半区整体上移对齐 1/2 号种子；双败同开 = 败者组也分两半区、胜者组掉落按轮次升序交替换半区，无掉落后合并进败者组半决赛与决赛；仅开赛前可改</span>');
    if (st.type === 'rr') {
      cfgHTML =
        (st.kind === 'final' ? '' : row('小组数', '<input class="inp num" data-cfg="groups" type="number" min="1" max="16" value="' + (cfg.groups || 1) + '">' +
          '<span class="hint-inline">1 = 单一大组单循环</span>')) +
        row('赛程', '<label class="ck"><input type="checkbox" data-cfg="double"' + (cfg.double ? ' checked' : '') + '> 双循环（主客场各一次）</label>') +
        rankCfgHTML(t, st) +
        row('平局', '<span class="hint-inline">循环赛允许平局（FT2/FT3 打平即记平），比分填成相同数字即可</span>') +
        tiebreakRow;
    } else if (st.type === 'swiss') {
      var sug = Math.max(1, Math.ceil(Math.log(Math.max(2, st.teamIds.length)) / Math.LN2));
      var gcnt = st.config.groups || 1;
      var perGroup = Math.max(2, Math.ceil(st.teamIds.length / Math.max(1, gcnt)));
      var maxR = Math.max(1, perGroup - 1);
      cfgHTML =
        (st.kind === 'final' ? '' : row('小组数', '<input class="inp num" data-cfg="groups" type="number" min="1" max="16" value="' + gcnt + '">' +
          '<span class="hint-inline">1 = 单一瑞士池；&gt;1 = 分组瑞士轮（组内配对、分组排行榜）</span>')) +
        row('轮数', '<input class="inp num" data-cfg="rounds" type="number" min="1" max="30" value="' + (cfg.rounds || 5) + '">' +
          '<span class="hint-inline">建议 ' + sug + ' 轮（≈log₂ 队数），每组最多 ' + maxR + ' 轮</span>') +
        rankCfgHTML(t, st) +
        avoidRow +
        row('平局', '<span class="hint-inline">瑞士轮允许平局，比分填成相同数字即可</span>');
    } else if (st.type === 'swissko') {
      var needW = parseInt(cfg.needWins, 10) || 3;
      var needL = parseInt(cfg.needLosses, 10) || 3;
      cfgHTML =
        (st.kind === 'final' ? '' : row('小组数', '<input class="inp num" data-cfg="groups" type="number" min="1" max="16" value="' + (parseInt(cfg.groups, 10) || 1) + '">' +
          '<span class="hint-inline">1 = 单一瑞士池；&gt;1 = 分组特殊瑞士轮（组内配对/轮空、组内几胜晋级几败淘汰、分组榜）</span>')) +
        row('几胜晋级', '<input class="inp num" data-cfg="needWins" type="number" min="1" max="9" value="' + needW + '">') +
        row('几败淘汰', '<input class="inp num" data-cfg="needLosses" type="number" min="1" max="9" value="' + needL + '">') +
        row('轮数', '<span class="inp num dim" style="display:inline-block;text-align:center">' + (needW + needL - 1) + '</span>' +
          '<span class="hint-inline">自动 = 几胜 + 几败 − 1（只读）· 第1轮按种子位次配对，其后同战绩池内互打、不重复交手，达标后不再出战</span>') +
        avoidRow +
        row('平局', '<span class="hint-inline">允许平局（比分相同）：平局不计胜也不计负</span>');
    } else if (st.type === 'crossover') {
      /* 交叉淘汰赛：阶段结构（主循环类型 / 分组数 / 出线名额 / 淘汰类型）
         + 所选类型各自的参数行（复用 rr/swiss/swissko 配置行）+ 阶段一/二既有开关 */
      var crX = cfg.cross || (cfg.cross = { rrType: 'rr', groups: 1, elimType: 'single', cutK: 2 });
      var rrTyX = crX.rrType === 'swiss' || crX.rrType === 'swissko' ? crX.rrType : 'rr';
      var elTyX = crX.elimType === 'double' || crX.elimType === 'triple' ||
        crX.elimType === 'quad' || crX.elimType === 'ladder' ? crX.elimType : 'single';
      var gX = parseInt(crX.groups, 10) || 1;
      var kX = parseInt(crX.cutK, 10) || 2;
      var structRows =
        row('主循环类型', '<select class="sel" data-cfg="cross.rrType">' +
          [['rr', '循环赛'], ['swiss', '瑞士轮'], ['swissko', '特殊瑞士轮']].map(function (o) {
            return '<option value="' + o[0] + '"' + (rrTyX === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
          }).join('') + '</select>') +
        row('分组数', '<input class="inp num" data-cfg="cross.groups" type="number" min="1" max="16" value="' + gX + '">' +
          '<span class="hint-inline">1 = 单池；&gt;1 = 分组循环/瑞士/特殊瑞士（组内闭环），每组独立出线</span>') +
        row('出线名额', '每组前 <input class="inp num" data-cfg="cross.cutK" type="number" min="1" max="16" value="' + kX + '"> 名' +
          '<span class="hint-inline">阶段二签位按交叉规则：胜者组序 [A1,B1,…] 对次名组序逆序（2 组即 A1vB2、B1vA2）</span>') +
        row('淘汰类型', '<select class="sel" data-cfg="cross.elimType">' +
          [['single', '单败淘汰'], ['double', '双败淘汰'], ['triple', '三败淘汰'], ['quad', '四败淘汰'], ['ladder', '分级挑战赛']].map(function (o) {
            return '<option value="' + o[0] + '"' + (elTyX === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
          }).join('') + '</select>') +
        avoidRow;
      var p1Rows = '';
      if (rrTyX === 'rr') {
        p1Rows = row('赛程', '<label class="ck"><input type="checkbox" data-cfg="double"' + (cfg.double ? ' checked' : '') + '> 双循环（主客场各一次）</label>') +
          rankCfgHTML(t, st) +
          row('平局', '<span class="hint-inline">循环赛允许平局（FT2/FT3 打平即记平），比分填成相同数字即可</span>') +
          tiebreakRow;
      } else if (rrTyX === 'swiss') {
        var sugX = Math.max(1, Math.ceil(Math.log(Math.max(2, st.teamIds.length)) / Math.LN2));
        p1Rows = row('轮数', '<input class="inp num" data-cfg="rounds" type="number" min="1" max="30" value="' + (cfg.rounds || 5) + '">' +
          '<span class="hint-inline">建议 ' + sugX + ' 轮（≈log₂ 队数）</span>') +
          rankCfgHTML(t, st) +
          row('平局', '<span class="hint-inline">瑞士轮允许平局，比分填成相同数字即可</span>');
      } else {
        var needWX = parseInt(cfg.needWins, 10) || 3;
        var needLX = parseInt(cfg.needLosses, 10) || 3;
        p1Rows = row('几胜晋级', '<input class="inp num" data-cfg="needWins" type="number" min="1" max="9" value="' + needWX + '">') +
          row('几败淘汰', '<input class="inp num" data-cfg="needLosses" type="number" min="1" max="9" value="' + needLX + '">') +
          row('轮数', '<span class="inp num dim" style="display:inline-block;text-align:center">' + (needWX + needLX - 1) + '</span>' +
            '<span class="hint-inline">自动 = 几胜 + 几败 − 1（只读）</span>') +
          row('平局', '<span class="hint-inline">允许平局（比分相同）：平局不计胜也不计负</span>');
      }
      /* 阶段二配置行：与对应单阶段赛制逐项同源（行序同单阶段 cfgHTML）；
         入围赛/每轮重排按阶段二出线池口径（playinRow 的 piNT 已按 crossover 分流） */
      var p2Rows;
      if (elTyX === 'single') p2Rows = playinRow + reseedRow + earlyExitRow + exactCfgHTML(st);
      else if (elTyX === 'ladder') {
        var ldX = cfg.ladderDouble === 1 || cfg.ladderDouble === '1';
        p2Rows = splitRow +
          row('是否启用双败', '<select class="sel" data-cfg="ladderDouble">' +
          '<option value="0"' + (ldX ? '' : ' selected') + '>关（单败：逐级挑战，输一场即淘汰）</option>' +
          '<option value="1"' + (ldX ? ' selected' : '') + '>开（双败：败者组级联 + 总决赛两条命）</option>' +
          '</select> <span class="hint-inline">开 = 胜者组挑战链 + 败者组级联 + 总决赛规则见下行；仅开赛前可改</span>') +
          (ldX ? gfRuleRow(cfg, 'ladder') : '') + exactCfgHTML(st);
      } else if (elTyX === 'quad') p2Rows = lbSplitRow + earlyExitRow + exactCfgHTML(st) + qfPrivRows(cfg);
      else {
        var lfLifeX = !(cfg.lfRule === 'single' || cfg.lfRule === 'advantage');
        p2Rows = playinRow + lbSplitRow + earlyExitRow + gfRuleRow(cfg, elTyX) +
          (elTyX === 'triple'
            ? lfRuleRow(cfg) + exactCfgHTML(st) +
              row('结构', '<span class="hint-inline">胜者组 → 一败组 → 二败组；' +
                (lfLifeX ? '败者组决赛两场制（1负方赢1场 / 2负方赢2场）'
                  : '败者组决赛单场定胜负（一败组冠军让分起步）') + '</span>')
            : exactCfgHTML(st));
      }
      cfgHTML = structRows + p1Rows + '<div class="setsep"></div>' + p2Rows;
    } else if (st.type === 'single') {
      cfgHTML = playinRow + reseedRow + earlyExitRow + exactCfgHTML(st);
    } else if (st.type === 'double') {
      // 入场方式（含轮空/直入败者组）已移到「入场方式」行（与预览联动）
      cfgHTML =
        playinRow +
        lbSplitRow +
        earlyExitRow +
        gfRuleRow(cfg, 'double') +
        exactCfgHTML(st);
    } else if (st.type === 'triple') {
      var lfLife = !(cfg.lfRule === 'single' || cfg.lfRule === 'advantage');
      cfgHTML =
        playinRow +
        lbSplitRow +
        earlyExitRow +
        gfRuleRow(cfg, 'triple') +
        lfRuleRow(cfg) +
        exactCfgHTML(st) +
        row('结构', '<span class="hint-inline">胜者组 → 一败组 → 二败组；' +
          (lfLife ? '败者组决赛两场制（1负方赢1场 / 2负方赢2场）'
                  : '败者组决赛单场定胜负（一败组冠军让分起步）') + '</span>');
    } else if (st.type === 'quad') {
      // 四败：终局挑战链三主体独立特权（F1 二败组 / F2 一败组 / F3 胜者组决赛胜者，互不影响）
      // + earlyExit（口径与 single/double/triple 完全一致）+ EXACT（名次战：三败组批次）；
      // 默认全关 = 旧赛事快照零变化；草稿期（开赛前）可改，开赛后 draftBody 整体不渲染 = 锁死
      // 败者组分半：genQuad 的一败组与三败同源（buildLB/buildWaveLB 已消费 lbSplitOn(cfg)，
      // 首落两半对调防 WB 同对过早重演），行照 triple 同款挂上；缺省 = 开 = 现状逐字节不变
      cfgHTML = lbSplitRow + earlyExitRow + exactCfgHTML(st) + qfPrivRows(cfg);
    } else if (st.type === 'ladder') {
      var ldOn = cfg.ladderDouble === 1 || cfg.ladderDouble === '1';
      cfgHTML =
        (st.kind === 'final' ? '' : row('小组数', '<input class="inp num" data-cfg="groups" type="number" min="1" max="16" value="' + (parseInt(cfg.groups, 10) || 1) + '">' +
          '<span class="hint-inline">1 = 单一阶梯；&gt;1 = 每组独立阶梯（组内挑战链、组内双败尾段与组内名次）</span>')) +
        splitRow +
        row('是否启用双败', '<select class="sel" data-cfg="ladderDouble">' +
        '<option value="0"' + (ldOn ? '' : ' selected') + '>关（单败：逐级挑战，输一场即淘汰）</option>' +
        '<option value="1"' + (ldOn ? ' selected' : '') + '>开（双败：败者组级联 + 总决赛两条命）</option>' +
        '</select> <span class="hint-inline">开 = 胜者组挑战链 + 败者组级联 + 总决赛规则见下行；仅开赛前可改</span>') +
        // 双败开 → 总决赛胜者组晋级额外权利（与双败/三败同款三选项；type=ladder 不出「抵消重赛数」）
        (ldOn ? gfRuleRow(cfg, 'ladder') : '') +
        exactCfgHTML(st);
    } else if (st.type === 'king') {
      cfgHTML = kingCfgRows(st);
    } else if (st.type === 'bridge') {
      var bm = cfg.bridgeMain === 'double' ? 'double' : 'single';
      cfgHTML = row('主干淘汰赛制', '<select class="sel" data-cfg="bridgeMain"' + (st.status !== 'draft' ? ' disabled' : '') + '>' +
        '<option value="single"' + (bm === 'single' ? ' selected' : '') + '>单败淘汰（默认 · 1 败掉桥）</option>' +
        '<option value="double"' + (bm === 'double' ? ' selected' : '') + '>双败淘汰（2 败掉桥）</option></select>' +
        '<span class="hint-inline">主干决出前 2 名，其余各轮淘汰队按淘汰轮次分档进「名次桥」，档内小型淘汰树排定第 3~N 名；仅开赛前可改</span>');
    }
    if (st.kind === 'revive') cfgHTML += reviveCfgRows(t, st);
    if (st.kind !== 'revive' && st.kind !== 'playin' &&
      ['single', 'double', 'triple', 'quad', 'rr'].indexOf(st.type) >= 0 && (parseInt(cfg.groups, 10) || 1) === 1) {
      cfgHTML += labToggleRow(t, st);
    }

    // 自动编织跨组附加赛（仅分组阶段、草稿可设；默认关 = 原有结构逐字节不变）
    if ((parseInt(cfg.groups, 10) || 1) > 1) {
      var xpiOn = cfg.xpiOn === 1 || cfg.xpiOn === '1' || cfg.xpiOn === true;
      var xpiDis = st.status !== 'draft' ? ' disabled' : '';
      var xpiPrevHint = '开赛前可设；留空=相邻组交叉（2组：A2 vs B3、B2 vs A3）';
      if (st.groups && st.groups.length > 1) {
        var xpiPrev = FT.xpiPairsOf(Object.assign({}, st, { config: Object.assign({}, cfg, { xpiOn: 1 }) }));
        if (xpiPrev.length) xpiPrevHint = '当前对位：' + xpiPrev.map(function (p) { return p.label; }).join('、');
      }
      cfgHTML += row('跨组附加赛',
        '<label class="ck"><input type="checkbox" data-cfg="xpiOn"' + (xpiOn ? ' checked' : '') + xpiDis + '> 自动编织</label> ' +
        '<input class="inp" data-cfg="xpiPairs" placeholder="留空=默认交叉；可填 A2:B3,B2:A3" style="width:260px"' +
        ' value="' + esc(String(cfg.xpiPairs || '')) + '"' + xpiDis + '>' +
        '<span class="hint-inline">' + esc(xpiPrevHint) + '；胜者仅作附加赛结果，不改原有晋级名额</span>');
    }

    // 参赛队伍（种子序）
    var teamRows = st.teamIds.map(function (tid, i) {
      var tm = findTeam(t, tid);
      return '<div class="trow">' +
        '<span class="seed">' + (i + 1) + '</span>' +
        '<span class="tn">' + esc(tm ? tm.name : '（已删除队伍）') + '</span>' +
        '<span class="row-acts">' +
        '<button class="btn-mini" data-act="st-team-up" data-tid="' + tid + '"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button class="btn-mini" data-act="st-team-down" data-tid="' + tid + '"' + (i === st.teamIds.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '<button class="btn-mini swap' + (swapAnchor === tid ? ' on' : '') + '" data-act="st-team-swap" data-tid="' + tid + '" title="点两次互换两支队伍的种子位次">⇄</button>' +
        '<button class="btn-mini danger" data-act="st-team-del" data-tid="' + tid + '">✕</button>' +
        '</span></div>';
    }).join('');

    var cands = Stage.candidates(t, st);
    var addSel = cands.length
      ? '<select class="sel" id="stAddSel">' + cands.map(function (tm) {
          return '<option value="' + tm.id + '">' + esc(tm.name) + '</option>';
        }).join('') + '</select><button class="btn" data-act="st-team-add">加入</button>'
      : '<span class="dim">没有可加入的队伍</span>';
    /* 按种子号区间批量加入：种子号 = t.teams 数组位置（从1起），与候选下拉顺序一致；
       凡在候选列表（未在本阶段、未在同块兄弟子阶段）的依次加入 */
    var batchHTML = '<span class="dim">种子</span>' +
      '<input class="inp num" id="stBatchFrom" type="number" min="1" placeholder="1" style="width:5em"> ~ ' +
      '<input class="inp num" id="stBatchTo" type="number" min="1" placeholder="' + t.teams.length + '" style="width:5em">' +
      '<button class="btn ghost" data-act="st-team-batch">批量加入</button>';

    // 小组分配
    var groupsHTML = '';
    if (isGroupedStage(st) && st.teamIds.length) {
      if (!st.groups || st.groups.length !== st.config.groups || !groupsCover(st)) {
        Stage.autoGroups(st, st.config.groups);
      }
      var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      var assigns = {};
      st.groups.forEach(function (g, gi) { g.forEach(function (tid) { assigns[tid] = gi; }); });
      var rows = st.teamIds.map(function (tid, i) {
        var tm = findTeam(t, tid);
        var gi = assigns[tid] == null ? 0 : assigns[tid];
        var opts = st.groups.map(function (_, k) {
          return '<option value="' + k + '"' + (k === gi ? ' selected' : '') + '>' + letters[k] + ' 组</option>';
        }).join('');
        return '<div class="trow slim"><span class="seed">' + (i + 1) + '</span>' +
          '<span class="tn">' + esc(tm ? tm.name : '?') + '</span>' +
          '<select class="sel sm" data-assign="' + tid + '">' + opts + '</select></div>';
      }).join('');
      var sizes = st.groups.map(function (g, i) { return letters[i] + '组 ' + g.length + ' 队'; }).join(' · ');
      /* 赛前抽签（点子A）：仅草稿态给「种子分层蛇形」按钮——开赛后分组已进赛程，不提供改组入口；
         不点按钮 = 现状（Stage.autoGroups 轮转分组）逐字节不变 */
      var seedCode = String((st.config || {}).drawSeed || '');
      var snakeBtn = st.status === 'draft'
        ? '<button class="btn ghost" data-act="st-groups-snake">' + UT.ic('dice') + ' 自动分组（种子分层蛇形）</button>'
        : '';
      var drawSeedRow = st.status === 'draft'
        ? '<div style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
          '<span class="dim" style="font-size:12px">随机抽签码（可选）</span>' +
          '<input class="inp" style="width:150px" data-cfg="drawSeed" placeholder="留空=不启用" value="' + esc(seedCode) + '">' +
          (seedCode ? '<button class="btn ghost" data-act="st-groups-draw">' + UT.ic('dice') + ' 按抽签码随机抽签</button>' : '') +
          '<span class="hint-inline">填任意字符后按码确定性随机分组，同码同队伍结果可复现；留空保持原方式</span></div>'
        : '';
      groupsHTML = '<div class="subpanel"><h4>小组分配 <span class="dim">' + sizes + '</span></h4>' +
        '<p class="hint">按种子轮转均分，可手动调整；每组至少 2 队。</p>' + snakeBtn + drawSeedRow + rows + '</div>';
    }

    var isC = st.type === 'crossover';
    var isElim = st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad' || isC;
    // 交叉淘汰赛按阶段二类型取淘汰语义（入场方式/败者组开关等）
    var elTyC = isC ? (((st.config.cross || {}).elimType) || 'single') : st.type;
    // 分级挑战赛（交叉第二段）：挑战链上无空位 → 不显示入场方式/轮空/种子分区（与单设 ladder 阶段同款）
    var noWaveC = isC && elTyC === 'ladder';
    var byeHTML = isElim && !noWaveC ? byePanel(t, st) : ''; // 淘汰赛开放手动轮空；交叉淘汰赛按阶段二出线签位（见 byePanel）
    var seedPoolHTML = isElim && !noWaveC ? seedPoolPanel(t, st) : '';
    var lb2HTML = elTyC === 'triple' ? lb2Panel(t, st) : ''; // 交叉淘汰阶段二=三败同样出二败组入组位面板（与单设三败同款）

    /* ---- 入场方式（V0.29.6）：非满签时可选「含轮空（第N名起）」或「从败者组开始」 ---- */
    var entryHTML = '';
    if (prev && isElim && !noWaveC) {
      var pvCount0 = isC ? FT.crossField(st).length : Stage.previewSrc(t, st).length;
      var pvBye0 = pvCount0 > 0 ? FT.pow2(pvCount0) - pvCount0 : 0;
      if (pvBye0 > 0) {
        var canLb0 = elTyC === 'double' || elTyC === 'triple' || elTyC === 'quad'; // 单败没有败者组
        var sm0 = (canLb0 && st.config.startMode === 'lbStart') ? 'lbStart' : 'bye';
        var bf0 = parseInt(st.config.byeFrom, 10) || 1;
        var groupedNext0 = isC ? false : (parseInt(st.config.groups, 10) || 1) > 1;
        var bfOpts0 = [1, 2, 3, 4].map(function (n) {
          return '<option value="' + n + '"' + (bf0 === n ? ' selected' : '') + '>第 ' + n + ' 名</option>';
        }).join('');
        entryHTML = row('入场方式',
          '<select class="sel" data-cfg="startMode">' +
          '<option value="bye"' + (sm0 === 'bye' ? ' selected' : '') + '>含轮空</option>' +
          (canLb0 ? '<option value="lbStart"' + (sm0 === 'lbStart' ? ' selected' : '') + '>从败者组开始</option>' : '') +
          '</select>' +
          (sm0 === 'bye'
            ? ' <span class="dim">' + (groupedNext0 ? '小组第' : '总名次第') + '</span> ' +
              '<select class="sel" data-cfg="byeFrom">' + bfOpts0 + '</select> ' +
              '<span class="dim">名起轮空</span>'
            : ' <span class="dim">胜者组满编、无轮空</span>') +
          '<span class="hint-inline">当前来源 ' + pvCount0 + ' 队 → 需 ' + pvBye0 +
          ' 个轮空位；点右上「' + UT.ic('eye') + ' 赛程预览」查看分配</span>');
        /* ---- 轮空来源 / 败者组晋级来源（波次签位，用户规则裁决）：紧挨入场方式行下方 ----
           交叉淘汰赛同样开放（第二段签位/入场消费同一套引擎键 byeTids / lbEntryTids） */
        if (st.src && st.src.mode === 'quota' && Array.isArray(st.src.items) && st.src.items.length) {
          if (sm0 === 'bye') entryHTML += wavePatternRow(t, st, pvCount0, pvBye0);
          else if (sm0 === 'lbStart') entryHTML += lbEntryPatternRow(t, st, pvCount0);
        }
      }
    }

    /* ---- 赛程预览（V0.29.6）：克隆生成、只读展示，不写入任何数据 ---- */
    var previewHTML = '';
    if (showPreview && prev && isC) {
      previewHTML = crossPreviewHTML(t, st); // 交叉淘汰赛：阶段一估算 + 阶段二交叉落位（纯预览）
    } else if (showPreview && prev && !isC && (isElim || st.type === 'ladder' || st.type === 'king')) {
      var pvTeams = applySrcOrder(t, st, Stage.previewSrc(t, st)); // 预览与写入草稿同源（需求A）
      if (pvTeams.length >= 2) {
        var pv = Object.assign({}, st, {
          status: 'draft', matches: [], groups: null, teamIds: pvTeams.slice(),
          config: Object.assign({}, st.config),
          byeMode: 'auto', byeTeams: [],
          lb2Order: st.lb2Order ? st.lb2Order.slice() : null
        });
        var pvByeK = FT.pow2(pvTeams.length) - pvTeams.length;
        if (pvByeK > 0 && st.config.startMode !== 'lbStart' && (parseInt(st.config.byeFrom, 10) || 1) > 1) {
          var pvT = Stage.byeTargetsOf(t, st, pvTeams, pvByeK);
          if (pvT) pv._byeTargets = pvT;
        }
        // 波次签位预览：按预览来源重校验，不合法则回退旧结构（预览不报错）
        if (pv.config.byeTids) {
          pv.config.byeTids = pv.config.byeTids.filter(function (x) { return pvTeams.indexOf(x) >= 0; });
          var pbB = pv.config.byeTids.length, pbRest = pvTeams.length - pbB;
          if (!pbB || pbRest < 4 || pbRest % 2 !== 0 || pbB > pbRest / 2) delete pv.config.byeTids;
        }
        if (pv.config.lbEntryTids) {
          var pW = 1; while (pW * 2 < pvTeams.length) pW *= 2;
          pv.config.lbEntryTids = pv.config.lbEntryTids.filter(function (x) { return pvTeams.indexOf(x) >= 0; });
          if (pv.config.lbEntryTids.length !== pvTeams.length - pW) delete pv.config.lbEntryTids;
        }
        var pvErr = null;
        try { Stage.start(t, pv); } catch (e) { pvErr = e; }
        if (!pvErr) {
          previewOrg = buildOrgLabels(t, st, pvTeams);
          previewPV = pv;
          previewHTML = '<div class="pvpanel"><div class="pv-title">' + UT.ic('eye') + ' 赛程预览 · ' + esc(st.name) +
            ' <span class="badge pi">预览 · 不代表正式开赛</span>' +
            '<span class="dim">按当前来源与名次估算（上一阶段未结束时按当前排名），不写入任何数据</span>' +
            quotaPendingNote(t, st) + '</div>' +
            previewInner(t, st, pv) + '</div>';
        } else {
          previewHTML = '<div class="pvpanel"><div class="empty sm">预览生成失败：' + esc(pvErr.message) + '</div></div>';
        }
      } else {
        previewHTML = '<div class="pvpanel"><div class="empty sm">当前来源不足 2 队，无法预览（先配好来源与名次）。</div>' +
          quotaPendingNote(t, st) + '</div>';
      }
    }

    // 局空（显式配置 st.config.idleRanks={from,to}）：组内名次区间的队伍提前渲染标紫；未配置 = 永不紫
    var irCfg = (st.config && st.config.idleRanks) || {};
    // 淘汰赛自定义对阵排位（草稿期，单组；不兼容 lbStart/入围赛/每轮重排/波次签位）
    var seatHTML = '';
    var seatOn = isElim && !isC && st.status === 'draft' &&
      (parseInt(st.config.groups, 10) || 1) <= 1 &&
      st.config.startMode !== 'lbStart' &&
      !(st.config.reseed === 1 || st.config.reseed === '1' || st.config.reseed === true) &&
      !(st.config.playin === 1 || st.config.playin === '1' || st.config.playin === true) &&
      !(Array.isArray(st.config.byeTids) && st.config.byeTids.length);
    if (seatOn && st.teamIds.length >= 2) {
      var seatOK = seatOrderOK(st, st.seatOrder);
      var seatTxt = seatOK ? seatFirstRoundText(st) : '';
      seatHTML = '<div class="subpanel"><h4>对阵签位 <span class="dim">可选 · 开赛前调整首轮对位与轮空</span></h4>' +
        '<div class="addbar"><button class="btn ghost" data-act="seat-open">' + UT.ic('pencil') + ' 自定义对阵排位</button>' +
        (seatOK ? '<button class="btn-mini" data-act="seat-clear">恢复标准</button>' : '') +
        '<span class="hint-inline">' + (seatOK ? '当前首轮：' + esc(seatTxt) : '当前为标准排位（种子靠前者轮空）；可拖动交换首轮对位、把轮空给任意队伍') + '</span></div></div>';
    }

    var idleOn = !!st.config.idleRanks;
    var idleF = UT.clamp(parseInt(irCfg.from, 10) || 1, 1, 64);
    var idleT = UT.clamp(parseInt(irCfg.to, 10) || idleF, idleF, 64);

    return '<div class="grid2">' +
      '<section class="panel">' +
      '<h2>阶段设置 ' + statusBadge('draft') +
      (prev && (isElim || st.type === 'ladder' || st.type === 'king') ? ' <button class="btn ghost" data-act="toggle-preview" title="只读预览，不代表正式开赛">' +
        (showPreview ? '× 关闭预览' : '' + UT.ic('eye') + ' 赛程预览') + '</button>' : '') +
      '</h2>' +
      row('名称', '<input class="inp" data-fld="name" value="' + esc(st.name) + '" maxlength="30">') +
      row('赛制', typeSel(st.type)) +
      row('阶段类型', kindSel(st)) +
      row('赛制参数', cfgHTML || '<span class="dim">—</span>') +
      row('局空（名次区间标紫）', '<label class="ck"><input type="checkbox" data-idleon' + (idleOn ? ' checked' : '') +
        '> 启用</label> 组内第 <input class="inp num" data-idlefrom type="number" min="1" max="64" value="' + idleF +
        '"> ~ <input class="inp num" data-idleto type="number" min="1" max="64" value="' + idleT + '"> 名' +
        '<span class="hint-inline">该名次区间的队伍在榜单提前渲染标紫（悬停注明「局空」）；未启用 = 永不紫</span>') +
      (isElim ? elimGroupsRow(st) : '') +
      row('赛制标注', boSel(st.bo)) +
      row('参赛来源', '<div class="srcbar">' + srcHTML + '</div>') +
      row('奖金池', '<input class="inp num" data-prize-total type="number" min="0" value="' +
        (st.prize && st.prize.total || 0) + '" placeholder="0=未设置"> 元 ' +
        '<button class="btn-mini" data-act="prize-detail">详细…</button>') +
      entryHTML +
      '<div class="addbar"><button class="btn primary big" data-act="st-start">▶ 生成赛程</button></div>' +
      '</section>' +
      '<section class="panel">' +
      '<h2>参赛队伍 <span class="dim">种子序 ' + st.teamIds.length + ' 支</span></h2>' +
      '<div class="addbar">' + addSel + batchHTML + '</div>' +
      '<div class="list">' + (teamRows || '<div class="empty sm">先应用来源或手动加入队伍。</div>') + '</div>' +
      groupsHTML + byeHTML + seedPoolHTML + lb2HTML + seatHTML +
      '</section>' +
      '</div>' + previewHTML;
  }

  /* 预览席位组织标签：tid → 「上一阶段名 A组第1」（基础名次标，不含复活权利） */
  function orgLabelsBase(t, st, teams) {
    var idx = t.stages.indexOf(st);
    var prev = idx > 0 ? t.stages[idx - 1] : null;
    if (!prev) return {};
    var lettersL = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    var G = 1;
    try { var gr = FT.groupRows(prev); G = gr.length || 1; } catch (e) { G = 1; }
    var mode = st.src ? st.src.mode : 'all';
    var map = {};
    var lblOf = function (nm, e) {
      return e.g >= 0 ? nm + ' ' + lettersL[e.g] + '组第' + e.rank : nm + ' 第' + e.rank + '名';
    };
    if (mode === 'topKPlusPlayin') {
      // 组合来源（V1.0.0.52）：直通席位标上上阶段、附加赛席位标附加赛——不再全部标成附加赛
      var sp = Stage.srcSplit(t, st, prev);
      var baseL = sp.base; // 直通半边来源阶段与 srcSplit 同源（块内 prev → 跳过整块取块前阶段）
      if (baseL) sp.direct.forEach(function (e) { map[e.tid] = lblOf(baseL.name, e); });
      sp.piW.forEach(function (e) { if (!map[e.tid]) map[e.tid] = lblOf(prev.name, e); });
      return map;
    }
    if (mode === 'quota') {
      /* 配额来源（§3 四模式）：席位标注 = 该席位所属条目的来源阶段 + 条目内名次，与 computeQuota
         同序去重（修症状A：旧版无 quota 分支 → 落到单池兜底，全部席位都标成「上一阶段名 第N名」，
         甲组/乙组来源在预览里彻底看不见）。名次段统一走 Stage.quotaEntries（与 computeQuota 同源）：
         旧 topN/rankRange 单池标注逐字节不变；perGroupTopN/perGroupRange 按组交错逐位标注
         （名次位外层、组序内层，rankRange 从 from 起算、组内名次带组字母）。
         来源无名次的条目由 quotaPendingNote「待定/按估算名单占位」提示。 */
      var itemsQ = (st.src && st.src.items) || [];
      var seenQ = {};
      itemsQ.forEach(function (itQ) {
        itQ = itQ || {};
        var sQ = null;
        for (var kQ = 0; kQ < t.stages.length; kQ++) if (t.stages[kQ].id === itQ.sid) { sQ = t.stages[kQ]; break; }
        if (!sQ) return; // 无效条目 → 预览面板「待定」提示（不静默吞）
        var segQ = null;
        try {
          segQ = Stage.quotaEntries(t, sQ, itQ, true).seg; // 估算口径（含链式估算），与预览同源
        } catch (eQ) { segQ = null; } // 估算失败：跳过该条目（渲染绝不抛错）
        if (!segQ || !segQ.length) return;
        var nmQ = stageOptLabel(t, sQ);
        segQ.forEach(function (eQ2) {
          if (!eQ2 || !eQ2.tid) return;
          var lblQ2 = eQ2.g >= 0
            ? nmQ + ' · ' + lettersL[eQ2.g] + '组 第' + eQ2.rank + '名'
            : nmQ + ' 第' + eQ2.rank + '名';
          if (map[eQ2.tid]) {
            /* 席位重合（如附加赛估算冠军 = 甲组直通队）：computeQuota 去重后同队只占一席，
               旧版整条 return → 后见条目的席位标注在预览里彻底消失（修「附加赛席位完全没有」）。
               先见条目标注保留，后见条目以「（兼…）」补注，三方席位都能看见。 */
            if (map[eQ2.tid].indexOf(lblQ2) < 0) map[eQ2.tid] += '（兼' + lblQ2 + '）';
            return;
          }
          seenQ[eQ2.tid] = 1;
          map[eQ2.tid] = lblQ2;
        });
      });
      teams.forEach(function (tidQ, iQ) { // 兜底：entry 合并等未归属席位
        if (!map[tidQ]) map[tidQ] = prev.name + ' 第' + (iQ + 1) + '名';
      });
      return map;
    }
    if ((mode === 'perGroup' || mode === 'rankRange') && G > 1) {
      // 与 computeSrc 同序（名次外层、组内层），rankRange 从 from 起算——
      // 修「第4~5名却标成第1/2名」（V1.0.0.52）；按 tid 精确匹配，跳过空行
      var from = 1, to = 1;
      if (mode === 'rankRange') {
        from = Math.max(1, parseInt(st.src.from, 10) || 1);
        to = Math.max(from, parseInt(st.src.to, 10) || from);
      } else {
        to = Math.max(1, parseInt(st.src.perGroup, 10) || 1);
      }
      var seenL = {};
      for (var pp = from; pp <= to; pp++) {
        for (var gg = 0; gg < G; gg++) {
          var grow = gr && gr[gg] && gr[gg][pp - 1];
          if (!grow || seenL[grow.tid] || teams.indexOf(grow.tid) < 0) continue;
          seenL[grow.tid] = 1;
          map[grow.tid] = prev.name + ' ' + lettersL[gg] + '组第' + pp;
        }
      }
      teams.forEach(function (tid, i) { // 兜底：行结构异常时按老公式
        if (!map[tid]) map[tid] = prev.name + ' ' + lettersL[i % G] + '组第' + (Math.floor(i / G) + 1);
      });
      return map;
    }
    // 单池：rankRange 从 from 起算（第4~5名 → 第4/5名，而非第1/2名）
    var off = mode === 'rankRange' ? Math.max(1, parseInt(st.src.from, 10) || 1) - 1 : 0;
    teams.forEach(function (tid, i) {
      map[tid] = prev.name + ' 第' + (i + 1 + off) + '名';
    });
    return map;
  }

  /* 预览席位标注入口：基础名次标 + 复活权利小标（DESIGN §8，users 席位标「复活」） */
  function buildOrgLabels(t, st, teams) {
    var map = orgLabelsBase(t, st, teams);
    try {
      if (st && teams && teams.length && Array.isArray(st.rights) && st.rights.length) {
        var baseF = Stage.previewSrc(t, st, true); // 常规名单（不含权利）
        var letR = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
        Stage.rightsUsers(t, st, baseF).forEach(function (u) {
          if (!u || teams.indexOf(u.tid) < 0) return;
          map[u.tid] = u.name + (u.g >= 0 ? ' ' + (letR[u.g] || '?') + '组第' + u.rank : ' 第' + u.rank + '名') + '（复活）';
        });
      }
    } catch (e) { /* 标注失败不影响预览 */ }
    return map;
  }

  /* quota 预览占位提示（修症状A的静默丢条目）：
     ① 无名次产出的条目（来源阶段没队伍/无效 sid/取名次失败）→ 逐条 dim「… → 待定」；
     ② 来源没成绩但 previewSrc 链式估算出了名单（如未开赛的附加赛草稿）→ dim「…未开赛，按估算名单占位」；
     ③ perGroup* 条目组数不可解析 → dim「…来源无分组结构，按总排名取」。
     名次段统一走 Stage.quotaEntries（与 computeQuota/orgLabelsBase 同源），渲染绝不抛错（逐条 try）。 */
  function quotaPendingNote(t, st) {
    if (!st || !st.src || st.src.mode !== 'quota' || !Array.isArray(st.src.items) || !st.src.items.length) return '';
    var pend = [], estN = [], fbN = [], dupN = [], claimedQ = {};
    st.src.items.forEach(function (it) {
      it = it || {};
      var s = null;
      for (var i = 0; i < t.stages.length; i++) if (t.stages[i].id === it.sid) { s = t.stages[i]; break; }
      var nm = s ? stageOptLabel(t, s) : '未知阶段';
      var isRRq = it.mode === 'rankRange' || it.mode === 'perGroupRange';
      var range = '';
      if (isRRq) {
        var rfq = UT.clamp(parseInt(it.from, 10) || 1, 1, 64);
        var rtq = UT.clamp(parseInt(it.to, 10) || rfq, rfq, 64);
        range = '第' + rfq + '~' + rtq + '名';
      } else {
        range = '前' + UT.clamp(parseInt(it.n, 10) || 4, 1, 64) + '名';
      }
      if (!s) { pend.push(nm + ' ' + range + ' → 待定'); return; }
      var ents = null;
      try { ents = Stage.quotaEntries(t, s, it, true); } catch (e) { ents = null; }
      if (!ents || !ents.seg || !ents.seg.length) { pend.push(nm + ' ' + range + ' → 待定'); return; }
      /* 条目席位被前序条目整条吸收（computeQuota 同口径先见条目优先 → 同队合并占一席）：
         est/note 都可能为空（如来源已有队伍但与直通席位重合）→ 旧版此处一个字都不提示。
         逐条目记 claimed，整条重合 → 明确占位提示（修「连按估算名单占位的提示也没有」）。 */
      var dupAll = ents.seg.every(function (e) { return e && e.tid && claimedQ[e.tid]; });
      ents.seg.forEach(function (e) { if (e && e.tid) claimedQ[e.tid] = 1; });
      if (dupAll) dupN.push(nm + ' ' + range + ' → 与前序席位重合（同队合并占位，来源出线后自动分席）');
      if (ents.est) estN.push(nm + '未开赛，按估算名单占位');
      /* note 与 est 独立并列（旧 else-if：est 时吞掉 note → 未分组来源回退总排名只剩 1 席时，
         「来源无分组结构，按总排名取」的席位塌缩提示完全看不见） */
      if (ents.note) fbN.push(nm + ' ' + ents.note);
    });
    var out = '';
    if (pend.length) out += '<span class="dim">签位待定：' + esc(pend.join('；')) + '（来源尚未产生名次，出结果后自动填入）</span>';
    if (dupN.length) out += '<span class="dim">' + esc(dupN.join('；')) + '</span>';
    if (estN.length) out += '<span class="dim">' + esc(estN.join('；')) + '</span>';
    if (fbN.length) out += '<span class="dim">' + esc(fbN.join('；')) + '</span>';
    return out;
  }

  /* 预览内的对阵渲染（复用 bracketPanel 的分组/单组结构；晋级线按真实阶段的下一阶段来源推演） */
  function previewInner(t, st, pv) {
    curQB = qualBadges(t, st, pv);
    // 分级挑战赛（ladder）不再回落轮次列表：与正式页同路走对阵图（单败链 / 双败 wb+lb+gf）
    if (isGroupedStage(pv)) {
      var lettersP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      var blocksP = (pv.groups || []).map(function (g, gi) {
        return '<div class="gblock"><div class="gtitle">' + lettersP[gi] + ' 组对阵图' +
          '<span class="dim">' + g.length + ' 队 · ' + esc(fmtLabel(pv)) + '</span></div>' +
          renderBracketBase(t, pv, gi, '-pv' + gi) + exactSection(t, pv, gi) + '</div>';
      }).join('');
      return '<div class="groupedsched multicols" style="grid-template-columns:repeat(' +
        uiPrefs.elimCols + ',minmax(0,1fr))">' +
        (blocksP || '<div class="empty sm">暂无对阵</div>') + '</div>';
    }
    return renderBracketBase(t, pv, null, '-pv') + exactSection(t, pv, null);
  }

  /* 交叉淘汰赛的赛程预览（纯克隆推演，不写任何数据）：
     阶段一按当前名次估算生成（Stage.start 克隆 → 榜单/轮次只读展示），
     阶段二按 FT.crossField 估算出线队交叉落位（手动轮空/第 N 名起轮空与真实口径一致）；
     复用预览面板与「预览 · 不代表正式开赛」提示。 */
  function crossPreviewHTML(t, st) {
    var crP = st.config.cross || {};
    var elP = crP.elimType === 'double' || crP.elimType === 'triple' ||
      crP.elimType === 'quad' || crP.elimType === 'ladder' ? crP.elimType : 'single';
    var pv1 = Object.assign({}, st, {
      status: 'draft', matches: [], groups: null, teamIds: st.teamIds.slice(),
      config: Object.assign({}, st.config), byeMode: 'auto', byeTeams: [], _byeTargets: null,
      lb2Order: st.lb2Order ? st.lb2Order.slice() : null, swissPlan: null, cross: null,
      manualOrder: null
    });
    var err1 = null;
    try { Stage.start(t, pv1); } catch (e) { err1 = e; }
    var title = '<div class="pv-title">' + UT.ic('eye') + ' 赛程预览 · ' + esc(st.name) +
      ' <span class="badge pi">预览 · 不代表正式开赛</span>' +
      '<span class="dim">阶段一按当前名次估算、阶段二按交叉签位落位，不写入任何数据</span>' +
      quotaPendingNote(t, st) + '</div>';
    if (err1) {
      return '<div class="pvpanel">' + title + '<div class="empty sm">预览生成失败：' + esc(err1.message) + '</div></div>';
    }
    var field = FT.crossField(pv1);
    var body = '<div class="banner"><b>第一阶段（预览） · ' + esc(Stage.typeName(crP.rrType || 'rr')) + '</b></div>' +
      (pv1.type === 'swiss' ? swissPreviewPanel(t, pv1) : '') +
      roundsPanel(t, pv1) + standingsPanel(t, pv1, null);
    if (field.length >= 2) {
      var pv2 = Object.assign({}, st, {
        type: elP, status: 'draft', matches: [], groups: null, teamIds: field.slice(),
        config: Object.assign({}, st.config, { groups: 1 }),
        byeMode: 'auto', byeTeams: [], _byeTargets: null, cross: { field: field.slice() },
        lb2Order: st.lb2Order ? st.lb2Order.slice() : null, swissPlan: null, manualOrder: null
      });
      var kP = FT.pow2(field.length) - field.length;
      if (kP > 0) {
        if (st.byeMode === 'manual' && (st.byeTeams || []).length) {
          pv2._byeTargets = padByeNull(st.byeTeams, kP); // 手动轮空按当前选择预览
        } else if (st.config.startMode !== 'lbStart' && (parseInt(st.config.byeFrom, 10) || 1) > 1) {
          var tgP = Stage.byeTargetsOf(t, st, field, kP);
          if (tgP) pv2._byeTargets = tgP;
        }
      }
      var err2 = null;
      try { Stage.start(t, pv2); } catch (e) { err2 = e; }
      if (err2) body += '<div class="empty sm">第二阶段预览失败：' + esc(err2.message) + '</div>';
      else body += '<div class="banner ok"><b>第二阶段（预览） · ' + esc(Stage.typeName(elP)) + '</b>' +
        '<span class="dim">出线 ' + field.length + ' 队按交叉签位落位</span></div>' + previewInner(t, st, pv2);
    } else {
      body += '<div class="empty sm">出线队伍不足 2 队，无法预览第二阶段（先配好分组与出线名额）。</div>';
    }
    previewOrg = buildOrgLabels(t, st, pv1.teamIds);
    // drawBrackets 消费 previewPV 取轮次/连线：交叉预览里 .brwrap 属于第二阶段克隆 pv2（pv1 是循环段、无对阵图）
    previewPV = pv2 || pv1;
    return '<div class="pvpanel">' + title + body + '</div>';
  }

  function row(label, inner) {
    return '<div class="frow"><span class="flabel">' + label + '</span><span class="fvalue">' + inner + '</span></div>';
  }
  /* 双轴行公共片段（2026-12-16 用户定稿）：reset 轴 select + 让分轴 select（0=不启用）
   * + 「加赛场也让分」开关（仅两轴同开时显示，每主体独立）。 */
  function axesSel(cfgKey, on, onLbl, offLbl) {
    return '<select class="sel" data-cfg="' + cfgKey + '">' +
      '<option value="1"' + (on ? ' selected' : '') + '>' + onLbl + '</option>' +
      '<option value="0"' + (!on ? ' selected' : '') + '>' + offLbl + '</option>' +
      '</select>';
  }
  function hcapSel(cfgKey, h) {
    return ' <span class="hint-inline">让</span> <select class="sel sm" data-cfg="' + cfgKey + '">' +
      [0, 1, 2, 3].map(function (n) {
        return '<option value="' + n + '"' + (h === n ? ' selected' : '') + '>' +
          (n === 0 ? '不启用' : n + ' 大分') + '</option>';
      }).join('') + '</select>';
  }
  function hsChk(cfgKey, hs) {
    return ' <label class="ck" style="margin-left:8px"><input type="checkbox" data-cfg="' + cfgKey + '"' +
      (hs ? ' checked' : '') + '> 加赛场也让分</label>';
  }
  var AX_HINT = '两轴可同时启用；reset 每阶段至多一次、仅高位方触发，低位方输即淘汰；开赛前可改';

  /* 总决赛规则双轴行（双败/三败草稿设置共用）：读取走 FT.gfAxes 单一口径
   * （新键 gfReset/gfHandicap/gfHandicapSeries；旧键 gfRule/grandReset/gfMode 回退） */
  function gfRuleRow(cfg, type) {
    var a = FT.gfAxes(cfg);
    var resetLbl = type === 'triple'
      ? '按生命数（定长两场制，恰一次加赛）'
      : '标准重赛（败者组冠军赢下首场才加赛）';
    var html = axesSel('gfReset', !!a.reset, resetLbl, '无（单场定胜负）') +
      hcapSel('gfHandicap', a.h);
    if (a.reset && a.h >= 1) html += hsChk('gfHandicapSeries', !!a.hs);
    // 抵消重赛数（仅三败，V1.0.17.167）：双方重赛机会各-1（引擎 gfCancelReset）
    if (type === 'triple' && a.reset) {
      html += ' <label class="ck" style="margin-left:12px"><input type="checkbox" data-cfg="gfCancelReset" value="1"' +
        (cfg.gfCancelReset ? ' checked' : '') + '> 抵消重赛数</label>';
    }
    return row('总决赛规则', html + ' <span class="hint-inline">' + AX_HINT + '</span>');
  }

  /* 败决规则双轴行（仅三败草稿，紧邻总决赛规则行）：读取走 FT.lfAxes
   * （新键 lfReset/lfHandicap/lfHandicapSeries；旧键 lfRule 回退：life/single/advantage） */
  function lfRuleRow(cfg) {
    var a = FT.lfAxes(cfg);
    var html = axesSel('lfReset', !!a.reset, '按生命数（定长两场制，默认）', '无（单场定胜负）') +
      hcapSel('lfHandicap', a.h);
    if (a.reset && a.h >= 1) html += hsChk('lfHandicapSeries', !!a.hs);
    return row('败者组决赛规则', html +
      ' <span class="hint-inline">一败组冠军 vs 二败组冠军，' + AX_HINT + '</span>');
  }

  /* 四败终局挑战链三主体双轴行（仅 quad 草稿）：读取走 FT.qfAxes(cfg, n)
   * 主体与生效侧：qf1 = F1 二败组决赛胜者（第1侧擂主）、qf2 = F2 一败组决赛胜者、
   * qf3 = F3 胜者组决赛胜者；三行独立落库、互不串键（新键 qfNReset/qfNHandicap/
   * qfNHandicapSeries，旧键 qfNRule 回退）。 */
  function qfPrivRow(cfg, n, label, sub) {
    var a = FT.qfAxes(cfg, n);
    var html = axesSel('qf' + n + 'Reset', !!a.reset, '多一条生命（定长两场制，恰一次加赛）', '无（默认单场）') +
      hcapSel('qf' + n + 'Handicap', a.h);
    if (a.reset && a.h >= 1) html += hsChk('qf' + n + 'HandicapSeries', !!a.hs);
    return row(label, html + ' <span class="hint-inline">' + sub + '，' + AX_HINT + '</span>');
  }
  function qfPrivRows(cfg) {
    return qfPrivRow(cfg, 1, '二败组决赛胜者特权', 'F1 擂主位 vs 三败组冠军') +
      qfPrivRow(cfg, 2, '一败组决赛胜者特权', 'F2 擂主位 vs F1 胜者') +
      qfPrivRow(cfg, 3, '胜者组决赛胜者特权', 'F3 擂主位 vs F2 胜者（总决赛）');
  }
  function ptsSel(key, v, mode) {
    var opts, lbl;
    if (key === 'winPts') { opts = [0, 1, 2, 3]; lbl = '胜'; }
    else if (key === 'drawPts') { opts = [0, 0.5, 1, 1.5, 2, 3]; lbl = '平'; }
    else if (key === 'byePts') { opts = [0, 0.5, 1, 1.5, 2, 3]; lbl = '轮空'; }
    else if (key === 'mapWinPts') { opts = [0, 0.5, 1, 1.5, 2, 3]; lbl = mode === 'cumulative' ? '每图胜' : '盘胜'; }
    else { opts = [0, 0.5, 1, 1.5, 2, 3]; lbl = mode === 'cumulative' ? '每图平' : '盘平'; }
    return '<select class="sel" data-cfg="' + key + '">' +
      opts.map(function (n) {
        return '<option value="' + n + '"' + (Number(v) === n ? ' selected' : '') + '>' +
          lbl + ' ' + n + ' 分</option>';
      }).join('') + '</select>';
  }

  /* 积分规则备注：计算口径（按场 / 按盘 / 场+盘）+ 简短规则句（0 = 不计） */
  function ptsHint(st) {
    var c = st.config || {};
    function num(v, dft) { return v != null && v !== '' && !isNaN(Number(v)) ? Number(v) : dft; }
    var w = num(c.winPts, 1), d = FT.drawPtsOf(st); // 平分默认与计分引擎一致（winPts/2）
    var mw = num(c.mapWinPts, 0), md = num(c.mapDrawPts, 0);
    var cum = c.mapPtsMode === 'cumulative';
    var hasF = w || d, hasM = mw || md;
    var basis = hasF && hasM ? '按场+盘计算' : hasF ? '按场计算' : hasM ? '按盘计算' : '不计分（仅看同分规则）';
    function line(a, b) {
      if (!a && !b) return '场：不计分';
      return '场：胜加' + a + '分，平加' + b + '分';
    }
    var lineM;
    if (!mw && !md) lineM = '盘：不计分';
    else if (cum) lineM = '盘：每图胜加' + mw + '分，每图平加' + md + '分（逐盘累计）';
    else lineM = '盘：胜加' + mw + '分，平加' + md + '分（大分胜负）';
    return '<b>' + basis + '</b> · (a) ' + line(w, d) + '；(b) ' + lineM + '（0 = 不计）';
  }

  /* 排名与同分规则编辑器（草稿与进行中都可复用） */
  function rankCfgHTML(t, st) {
    var cfg = st.config;
    var chain = FT.chainOf(st);
    var rankBy = FT.rankByOf(st);
    var chainRows = chain.map(function (code, i) {
      var opts = Object.keys(FT.TB_RULES).map(function (k) {
        return '<option value="' + k + '"' + (k === code ? ' selected' : '') + '>' + FT.TB_RULES[k] + '</option>';
      }).join('');
      return '<div class="tbrow">' +
        '<span class="tbidx">' + (i + 1) + '</span>' +
        '<select class="sel sm" data-tbi="' + i + '">' + opts + '</select>' +
        '<button class="btn-mini danger" data-act="tb-del" data-i="' + i + '">✕</button>' +
        '</div>';
    }).join('');
    var addBtn = chain.length < FT.TB_MAX
      ? '<button class="btn-mini" data-act="tb-add">＋ 添加同分规则</button>'
      : '<span class="hint-inline">最多 ' + FT.TB_MAX + ' 条</span>';
    var summary = chain.map(function (c) { return FT.TB_RULES[c]; }).join(' → ') + ' → 种子顺位';
    /* 对手分计算方式：仅当同分规则链里启用「对手分」时才出现（默认去一高一低后求和） */
    var hasOpp = chain.indexOf('opp') >= 0;
    var oppMode = FT.oppModeOf(st);
    var oppSelect = Object.keys(FT.OPP_MODES).map(function (k) {
      return '<option value="' + k + '"' + (k === oppMode ? ' selected' : '') + '>' + FT.OPP_MODES[k] + '</option>';
    }).join('');
    var oppRow = hasOpp ? row('对手分算法', '<select class="sel" data-cfg="oppMode">' + oppSelect + '</select>' +
      '<span class="hint-inline">作用于全部含「对手分」的排名/锁定/同分裁决；对手不足 3 个时去极值口径自动回退全部求和/平均</span>') : '';
    var byeRow = st.type === 'swiss'
      ? row('轮空分', ptsSel('byePts', cfg.byePts != null ? cfg.byePts : (cfg.winPts || 1)) +
        '<span class="hint-inline">轮空（含因避免二次交手而判的轮空）每场记此分，0 = 不计分</span>')
      : '';
    /* 需求B：分组合并最终榜「小组排位权」——仅草稿期（开赛前）可选，开赛后 disabled + 提示；
       缺省（无 config.groupPosMode）= 'same' 同权 = 现状；只影响合并最终结果，组内榜不动。 */
    var gpmOK = (st.type === 'rr' || st.type === 'swiss' || st.type === 'swissko') &&
      (cfg.groups || 1) > 1 && t.stages.indexOf(st) >= 0;
    var gpmCur = cfg.groupPosMode === 'diff' ? 'diff' : 'same';
    var gpmLock = st.status !== 'draft';
    var gpmRow = gpmOK ? row('小组排位权',
      '<select class="sel" data-cfg="groupPosMode"' + (gpmLock ? ' disabled' : '') + '>' +
      '<option value="same"' + (gpmCur === 'same' ? ' selected' : '') + '>同权（默认）</option>' +
      '<option value="diff"' + (gpmCur === 'diff' ? ' selected' : '') + '>不同权</option></select>' +
      '<span class="hint-inline">' + (gpmLock
        ? '开赛后不可改（需先「重置赛程」回到草稿）'
        : '同权 = 六档→排名依据→同分链（跨组可比）；不同权 = 六档→组内名次严格对齐→组内排名依据→同分链') +
      '</span>') : '';
    return row('排名依据', '<select class="sel" data-cfg="rankBy">' +
      '<option value="pts"' + (rankBy === 'pts' ? ' selected' : '') + '>按积分排名</option>' +
      '<option value="wins"' + (rankBy === 'wins' ? ' selected' : '') + '>按胜场排名</option>' +
      '</select>') +
      row('积分规则',
        '<span class="ptsgroup">场 ' + ptsSel('winPts', cfg.winPts != null ? cfg.winPts : 1) + ' ' +
        ptsSel('drawPts', cfg.drawPts != null ? cfg.drawPts : 1) + '</span>' +
        '<span class="ptsgroup">盘 <select class="sel sm" data-cfg="mapPtsMode" title="盘积分口径">' +
        '<option value="result"' + (cfg.mapPtsMode === 'cumulative' ? '' : ' selected') + '>大分胜负</option>' +
        '<option value="cumulative"' + (cfg.mapPtsMode === 'cumulative' ? ' selected' : '') + '>每图累计</option>' +
        '</select> ' +
        ptsSel('mapWinPts', cfg.mapWinPts != null ? cfg.mapWinPts : 0, cfg.mapPtsMode) + ' ' +
        ptsSel('mapDrawPts', cfg.mapDrawPts != null ? cfg.mapDrawPts : 0, cfg.mapPtsMode) + '</span>' +
        '<div class="pts-hint">' + ptsHint(st) + '</div>') +
      byeRow +
      gpmRow +
      row('同分规则', '<div class="tblist">' + (chainRows || '<span class="hint-inline">无（直接看种子顺位）</span>') + '</div>' + addBtn +
        '<div class="hint">依次比较，全部并列 → 种子顺位（队伍加入顺序）兜底。当前链：' + esc(summary) +
        (hasOpp ? '（对手分：' + esc(FT.OPP_MODES[oppMode]) + '）' : '') +
        '<br>盘分/盘分净胜 基于每盘明细（比分栏「盘」按钮录入，如 2:1、3:1、2:1 → 大分3:0）；无明细时退回大分。</div>') +
      oppRow;
  }

  /* 二败组入组顺序（三败制草稿页可自定义对阵） */
  function lb2Panel(t, st) {
    /* 交叉淘汰赛：面板作用于阶段二（三败）——签位按出线池（crossP2/crossField），与单设三败同款 */
    var lbTy = st.type === 'crossover' ? (((st.config.cross || {}).elimType) || 'single') : st.type;
    var lbTids = st.type === 'crossover'
      ? (FT.crossHasP2(st) ? FT.crossP2(st).teamIds : FT.crossField(st)) : st.teamIds;
    if (lbTy !== 'triple' || lbTids.length < 4) return '';
    var si = FT.elimStartInfo(lbTids, st.config);
    var lay = FT.lb1Layout(si.size, si.lb.length);
    if (!st.lb2Order || st.lb2Order.length !== lay.total) {
      var def = [];
      for (var i = lay.total - 1; i >= 0; i--) def.push(i); // 默认：越晚入组种子越高
      st.lb2Order = def;
    }
    var rows = st.lb2Order.map(function (idx, i) {
      return '<div class="lb2row">' +
        '<span class="seed">' + (i + 1) + '</span>' +
        '<span class="tn">' + esc(lay.labels[idx] || ('一败组第 ' + (idx + 1) + ' 场')) + ' 负者</span>' +
        '</div>';
    }).join('');
    return '<div class="subpanel"><h4>二败组入组位 <span class="dim">' + lay.total + ' 个（只读）</span></h4>' +
      '<p class="hint">入组顺序已由赛制结构固定（掉落深度 = 入组深度，公平性规则），此列表仅作展示、调整不再影响结构。</p>' +
      '<div class="list">' + rows + '</div></div>';
  }

  /* 阶段类型：小组阶段 / 最终阶段 / 附加赛阶段 / 复活赛（外卡池）阶段 */
  function kindSel(st) {
    return '<select class="sel" data-fld="kind">' +
      '<option value="group"' + (st.kind !== 'final' && st.kind !== 'playin' && st.kind !== 'revive' ? ' selected' : '') + '>小组阶段（可分组）</option>' +
      '<option value="final"' + (st.kind === 'final' ? ' selected' : '') + '>最终阶段（终点 · 总排名）</option>' +
      '<option value="playin"' + (st.kind === 'playin' ? ' selected' : '') + '>附加赛阶段（名次范围 → 额外门票）</option>' +
      '<option value="revive"' + (st.kind === 'revive' ? ' selected' : '') + '>复活赛 / 外卡池阶段（跨阶段汇总 → 外卡回插）</option>' +
      '</select>' +
      (st.kind === 'final'
        ? '<span class="hint-inline">最终阶段不可分组；结束后出全赛事总排名，且不能再加阶段</span>'
        : st.kind === 'playin'
          ? '<span class="hint-inline">附加赛：取上一阶段第 a~b 名（如小组3~4名）打加赛，胜者与小组前 K 一起进入下阶段</span>'
          : st.kind === 'revive'
            ? '<span class="hint-inline">复活赛是阶段类型（不是赛制）：上方「赛制」可选单败/双败/三败/四败/循环/瑞士/全员排定等；从已完成阶段汇总淘汰队，前 N 名胜者回插目标草稿阶段</span>'
            : '<span class="hint-inline">最终阶段选定后，之后不能再新增阶段</span>');
  }

  /* 非 2 次幂开局开关（双败/三败，开赛前设置）：轮空 vs 直入败者组 */
  function startModeRow(st) {
    var n = (st.teamIds || []).length;
    if (!n || (n & (n - 1)) === 0) return ''; // 2 的次幂：满签无此问题
    var mode = st.config.startMode || 'bye';
    var w = FT.pow2(n) / 2;
    return row('非满签开局', '<select class="sel" data-cfg="startMode">' +
      '<option value="bye"' + (mode !== 'lbStart' ? ' selected' : '') + '>队伍轮空（胜者组 ' + FT.pow2(n) + ' 签，靠前种子轮空晋级）</option>' +
      '<option value="lbStart"' + (mode === 'lbStart' ? ' selected' : '') + '>低种子直入败者组（胜者组缩至 ' + w + ' 签满编，直入队视为已负 1 场）</option>' +
      '</select>');
  }

  /* 淘汰赛的小组数（循环/瑞士自带此行） */
  function elimGroupsRow(st) {
    if (st.kind === 'final') return '';
    return row('小组数', '<input class="inp num" data-cfg="groups" type="number" min="1" max="16" value="' +
      (st.config.groups || 1) + '">' +
      '<span class="hint-inline">1 = 不分组；&gt;1 = 每组独立对阵图与组内排名</span>');
  }

  /* 精确排名（名次战）配置：季军战 + 第5/7/9/11/13/15名战，按结构可用性自动禁勾 */
  function exactCfgHTML(st) {
    var ex = st.config.exact || {};
    var avail = FT.exactAvail(st);
    var parts = [];
    // 交叉淘汰赛：名次战作用于阶段二（淘汰段），季军赛同样按阶段二单败口径开放
    var elTyE = st.type === 'crossover' ? (((st.config.cross || {}).elimType) || 'single') : st.type;
    if (st.type === 'single' || (st.type === 'crossover' && elTyE === 'single')) {
      parts.push('<label class="ck"><input type="checkbox" data-live="thirdPlace"' +
        (st.config.thirdPlace ? ' checked' : '') + '> 季军战（3~4名）</label>');
    }
    var RANKS = [
      [5, 'fifth', '第5名战（5~6名）'],
      [7, 'seventh', '第7名战（7~8名）'],
      [9, 'ninth', '第9名战（9~10名）'],
      [11, 'eleventh', '第11名战（11~12名）'],
      [13, 'thirteenth', '第13名战（13~14名）'],
      [15, 'fifteenth', '第15名战（15~16名）']
    ];
    // 名次上限：交叉淘汰赛按阶段二出线签位（阶段一只产生出线队，名次战在其淘汰段内）
    var maxTid = st.type === 'crossover'
      ? (FT.crossHasP2(st) ? FT.crossP2(st).teamIds.length : FT.crossField(st).length)
      : (st.teamIds || []).length;
    var gL = FT.exactGroupsOf ? FT.exactGroupsOf(st) : null;
    var perG = false;
    if (gL) { // 分组：名次按组内计算，禁勾文案按最大组规模提示
      perG = true;
      maxTid = 0;
      gL.forEach(function (g) { if (g.length > maxTid) maxTid = g.length; });
    }
    RANKS.forEach(function (r) {
      var rank = r[0], key = r[1], label = r[2];
      var ok = !!avail[rank];
      var why = '';
      if (!ok) {
        if (rank > maxTid) why = perG
          ? '（每组最多 ' + maxTid + ' 队，无第' + rank + '名）'
          : '（当前 ' + maxTid + ' 队，无第' + rank + '名）';
        else why = '（该名次已由赛程直接决定或批次无法拆分）';
      }
      parts.push('<label class="ck' + (ok ? '' : ' off') + '"' +
        (ok ? '' : ' title="' + why + '"') + '><input type="checkbox" data-live="exact.' + key + '"' +
        (ex[key] ? ' checked' : '') + (ok ? '' : ' disabled') + '> ' + label +
        (ok ? '' : '<span class="dim">' + why + '</span>') + '</label>');
    });
    var html = row('精确排名', '<div class="exactopts">' + parts.join(' ') + '</div>' +
      '<span class="hint-inline">按需开启；名次战自动生成在对阵图下方，主赛程与比分不受影响</span>');
    /* 跨组精确排名行（紧随「精确排名」之后）：仅淘汰类且分组 >1（非交叉淘汰、非最终阶段）显示；
       开赛后锁死「仅开赛前可改」——跨组场在 Stage.start 分组建好后一次性生成 */
    if (FT.crossGate(st)) {
      var cxOn = !!st.config.exactCross;
      var cxLock = st.status !== 'draft';
      html += row('是否启用跨组精确排名',
        '<select class="sel" data-live="crossExact"' + (cxLock ? ' disabled' : '') + '>' +
        '<option value="1"' + (cxOn ? ' selected' : '') + '>开</option>' +
        '<option value="0"' + (cxOn ? '' : ' selected') + '>关</option></select>' +
        (cxLock
          ? '<span class="hint-inline">仅开赛前可改</span>'
          : '<span class="hint-inline">按组内名次交叉决出总名次1~4（2组直对阵、4组交叉半决赛、3组单循环）</span>'));
    }
    return html;
  }

  /* 交叉淘汰赛手动轮空的镜像写入：选择存 st.byeTeams，同时镜像到 st._byeTargets——
     buildSlots 优先消费 _byeTargets 且只按签位换位、不校验名单，阶段二生成绝不因
     出线漂移/数量暂时不符而抛错；不足 k 支以 null 补位（其余按自动轮空）。 */
  function padByeNull(arr, k) {
    var o = (arr || []).slice();
    while (o.length < k) o.push(null);
    return o.slice(0, Math.max(k, 0));
  }
  function crossByeK(st) {
    var f = FT.crossHasP2(st) ? FT.crossP2(st).teamIds : FT.crossField(st);
    if (!f || f.length < 2) return 0;
    return FT.pow2(f.length) - f.length;
  }

  /* 交叉淘汰赛的精确排名开关：阶段二（淘汰段）重建名次战，主赛程与比分不动。
     阶段二未生成时只记配置——生成时由 formats 的 appendExact 按真实签位落地。 */
  function setCrossoverExact(st, key, on) {
    st.config.exact = Object.assign({ fifth: false, seventh: false, ninth: false, eleventh: false, thirteenth: false, fifteenth: false }, st.config.exact || {});
    st.config.exact[key] = !!on;
    if (!FT.crossHasP2(st)) return true;
    st.matches = st.matches.filter(function (m) { return !FT.EXACT_STAGES[m.stage]; });
    var ex = st.config.exact;
    var anyOn = false;
    Object.keys(ex).forEach(function (k2) { if (ex[k2]) anyOn = true; });
    if (anyOn) {
      var ms = FT.buildExactMatches(FT.crossP2(st), ex);
      for (var i = 0; i < ms.length; i++) st.matches.push(ms[i]);
      FT.resolve(st.matches, st);
    }
    Stage.recomputeStatus(st);
    return true;
  }

  /* 轮空设置（淘汰赛、签位大于参赛数时显示）；交叉淘汰赛按阶段二出线签位
     （已生成用 st.cross.field，否则用 crossField 当前估算）：渲染时剪除不再出线的旧选择，
     手动选择镜像 _byeTargets 供 genCrossPhase2 → buildSlots 消费。 */
  /* ---- 波次签位：轮空来源 / 败者组晋级来源（用户规则裁决 2026-12-10）----
   * 轮空 = 不在第一波开赛的队伍；数量由模式产出（不再按 pow2(N)-N 强制）。
   * 配置键（赛制无关，genDouble/genTriple 共读）：
   *   config.byePattern   = {mode:'field'|'items', picks:[{sid, k}]}  —— 轮空来源
   *   config.byeTids      = [tid…]（引擎消费，渲染时按模式解析写入）
   *   config.lbEntryPattern = {mode:'auto'|'items', picks:[{sid, k}]} —— 败者组晋级来源
   *   config.lbEntryTids  = [tid…]（引擎消费）
   * items = 指定来源子阶段（须带分组）「每组前 k」；多条 = 多来源并集。
   * 未配置 = 旧 pow2 结构逐字节不变。 */
  function waveStageOf(t, sid) {
    for (var i = 0; i < t.stages.length; i++) if (t.stages[i].id === sid) return t.stages[i];
    return null;
  }
  /* 交叉淘汰赛·第二段签位池：已生成 = st.cross.field，未生成 = FT.crossField 当前估算。
     波次签位（轮空来源 / 败者组晋级来源）按来源子阶段组身份解析「每组前 K」后，
     只保留仍在出线池内的队伍 —— 交叉第二段的「来源」= crossField 出线队（解析层级：来源子阶段组 → 出线池过滤）。 */
  function crossPhase2Pool(st) {
    if (!st || st.type !== 'crossover') return null;
    try {
      if (FT.crossHasP2(st)) return (st.cross.field || []).slice();
      return FT.crossField(st);
    } catch (e) { return null; }
  }
  /* 配额条目引用的、带分组的来源子阶段（去重） */
  function waveSrcList(t, st) {
    var out = [], seen = {};
    ((st.src && st.src.items) || []).forEach(function (it) {
      if (!it || !it.sid || seen[it.sid]) return;
      var src = waveStageOf(t, it.sid);
      if (src && Array.isArray(src.groups) && src.groups.length) { seen[it.sid] = 1; out.push(it.sid); }
    });
    return out;
  }
  /* 「某来源子阶段 · 组内第 from~to 名」→ 队伍（组内名次序：FT.groupRows 的当前名次行）。
     修：st.groups 只是种子序分组名单（autoGroups 按 teamIds 轮转写入、不随战绩重排），
     进行中的来源按 groups[g][r-1] 取到的是种子第 r 名而非组内第 r 名 → 受惠队/画线错位。
     A~B 区间（V1.0.x 轮空来源改区间）：from/to 均 ≥1、to ≥ from；旧 {k} 口径 = 第 1~k 名。 */
  function waveGroupTopTeams(t, st, sid, k) {
    return waveGroupRanks(t, st, sid, 1, k);
  }
  function waveGroupRanks(t, st, sid, from, to) {
    var src = waveStageOf(t, sid);
    if (!src || !Array.isArray(src.groups)) return [];
    var poolW = st.type === 'crossover' ? crossPhase2Pool(st) : st.teamIds; // 交叉第二段：只取出线池内队伍
    var rankG = null;
    try { rankG = FT.groupRows(src); } catch (e) { rankG = null; }
    var out = [];
    var r0 = Math.max(1, from || 1), r1 = Math.max(r0, to || r0);
    for (var r = r0; r <= r1; r++) {
      for (var g = 0; g < src.groups.length; g++) {
        var rw = rankG && rankG[g] && rankG[g][r - 1];
        var tid = rw ? rw.tid : src.groups[g][r - 1];
        if (!tid) continue;
        if (poolW && poolW.length && poolW.indexOf(tid) < 0) continue;
        if (out.indexOf(tid) < 0) out.push(tid);
      }
    }
    return out;
  }
  /* 配置 → 轮空队伍（field = 来源总排名前 K；items = 各来源「组内第 from~to 名」并集；
     旧 {sid,k} 兼容 → 第 1~k 名） */
  function waveResolveByeTids(t, st, k) {
    var bp = st.config.byePattern;
    if (!bp || bp.mode !== 'items' || !Array.isArray(bp.picks) || !bp.picks.length) {
      var poolX = st.type === 'crossover' ? crossPhase2Pool(st) : null; // 交叉第二段：来源总排名 = 出线池序
      var pool = poolX && poolX.length ? poolX
        : (st.teamIds.length ? st.teamIds : Stage.previewSrc(t, st));
      return pool.slice(0, k);
    }
    var out = [];
    bp.picks.forEach(function (p) {
      var from = Math.max(1, parseInt(p.from, 10) || 1);
      var to = Math.max(from, parseInt(p.to, 10) || parseInt(p.k, 10) || 1);
      waveGroupRanks(t, st, p.sid, from, to).forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    });
    return out;
  }
  /* 来源子阶段的全部分组（按配额条目顺序展开）→ 供 lbStart 直入队蛇形半区排序 */
  /* 来源页受惠名单「现场名次」解析（修轮空线/蓝随身份漂移）：与 wavePatternRow 写引擎键完全
     同一套解析+校验（waveResolveByeTids + cap/奇偶/上限），但不读、不写 config.byeTids——
     该键是上次渲染消费方时的快照（写入时刻的第 1 名，可能基于种子序/旧名次），来源页直接复用
     会把线/蓝画到过期队伍的当前行上（该队掉到第 2 → 线跟到第 2，随战况持续漂移，用户真机根因）。
     口径：items A~B = 各内部组第 A~B 名（FT.groupRows 当前名次）、field = 来源总排名前 N；
     交叉消费方按 crossField/出线池过滤（waveGroupRanks 内置）。
     返回 null = 未配置/校验不通过/解析失败 → 调用方走原估算口径（引擎路径不受影响）。 */
  function waveByeLive(t, st) {
    try {
      var cfgL = st && st.config;
      if (!cfgL || !cfgL.byePattern || cfgL.startMode === 'lbStart' || st.byeMode === 'manual') return null;
      var pvL = st.type === 'crossover' ? FT.crossField(st).length : Stage.previewSrc(t, st).length;
      if (!(pvL > 0)) return null;
      var p2L = Math.pow(2, Math.floor(Math.log(pvL) / Math.LN2));
      var capL = Math.min(pvL - p2L, 2 * p2L - pvL);
      var bpL = cfgL.byePattern;
      if (bpL.mode === 'items' && (!Array.isArray(bpL.picks) || !bpL.picks.length ||
        !waveSrcList(t, st).length)) return null;
      var selL = waveResolveByeTids(t, st, capL);
      if (!selL || !selL.length) return null;
      var parL = (pvL - p2L) % 2;
      if (selL.length > capL || selL.length % 2 !== parL || pvL - selL.length < 4) return null;
      return selL;
    } catch (eL) { return null; }
  }
  function waveGroupList(t, st) {
    var gl = [];
    waveSrcList(t, st).forEach(function (sid) {
      var s = waveStageOf(t, sid);
      (s.groups || []).forEach(function (g) { gl.push(g); });
    });
    return gl;
  }
  /* 轮空来源行（入场方式=含轮空、配额来源时显示，紧挨入场方式行下方）：
   * 模式下拉两项（默认 field 收起勾选区；切「每组前 K」才展开来源子阶段多选+K 输入）。
   * items 且未勾选 = 配置已落库但引擎键不写（byePattern 落库、byeTids 删除），勾选后启用——
   * 修复旧版「切到 items 时从尚无勾选框的 DOM 读 picks → 恒空 → 回退 field」的死按钮。 */
  function wavePatternRow(t, st, pvCount, pvK) {
    var srcs = waveSrcList(t, st);
    var bp = st.config.byePattern || { mode: 'field' };
    var bpItems = bp.mode === 'items';
    var picks = bpItems ? (bp.picks || []) : [];
    var html = '<select class="sel" data-bpat="mode">' +
      '<option value="field"' + (bpItems ? '' : ' selected') + '>来源总排名前 N（默认）</option>' +
      '<option value="items"' + (bpItems ? ' selected' : '') + '>按来源子阶段每组名次区间（第 A~B 名）</option></select>';
    if (bpItems) {
      if (!srcs.length) {
        html += ' <span class="dim">（来源无分组子阶段，无法按组选取）</span>';
      } else {
        html += ' ' + srcs.map(function (sid) {
          var pk = null;
          picks.forEach(function (p) { if (p.sid === sid) pk = p; });
          // A~B 双输入（data-bpk = B/终点，兼容旧断言；data-bbpfrom = A/起点），落库 {from,to,k:to}
          return '<label class="ck" style="margin-right:6px"><input type="checkbox" data-bpsid="' + esc(sid) + '"' +
            (pk ? ' checked' : '') + '> ' + esc(stageOptLabel(t, waveStageOf(t, sid))) + ' 第 ' +
            '<input type="number" min="1" max="9" style="width:40px" data-bpfrom="' + esc(sid) + '" value="' +
            (pk ? (pk.from || 1) : 1) + '"> ~ ' +
            '<input type="number" min="1" max="9" style="width:40px" data-bpk="' + esc(sid) + '" value="' +
            (pk ? (pk.to || pk.k || 1) : 1) + '"> 名</label>';
        }).join('');
      }
    }
    /* 轮空数 = 到最近 2 的幂的距离（用户钦定，恰为可行上界 cap）；
     * field 默认取 cap；items 取并集后按 cap+奇偶校验 */
    var p2f = Math.pow(2, Math.floor(Math.log(pvCount) / Math.LN2));
    var cap = Math.min(pvCount - p2f, 2 * p2f - pvCount);
    var par = (pvCount - p2f) % 2;
    var needPick = bpItems && (!srcs.length || !picks.length); // 未勾选/无可用来源 → 不写引擎键
    var sel = needPick ? [] : waveResolveByeTids(t, st, cap);
    var B = sel.length, rest = pvCount - B;
    var okv = !needPick && B > 0 && rest >= 4 && B <= cap && (B % 2) === par;
    var hint;
    // 仅在用户显式配置（byePattern 落库）后才写引擎键 → 默认零变化（旧结构逐字节不变）
    if (st.config.byePattern && okv) {
      hint = '选中 <b>' + B + '</b> 支轮空（第二波入场，=本规模上限 ' + cap + '）✓';
      st.config.byeTids = sel;
    } else if (st.config.byePattern && bpItems && !srcs.length) {
      hint = '✗ 来源无分组子阶段，无法按组选取（请切回默认模式）';
      delete st.config.byeTids;
    } else if (st.config.byePattern && bpItems && !picks.length) {
      hint = '✗ 至少勾选一个来源子阶段（每组第 A~B 名，勾选后启用波次签位）';
      delete st.config.byeTids;
    } else if (st.config.byePattern) {
      var maxB = 0;
      for (var b = cap; b >= 1; b--) {
        if ((b % 2) === par && pvCount - b >= 4) { maxB = b; break; }
      }
      hint = '✗ 当前选 ' + B + ' 支不满足结构（上限 ' + maxB + ' 支且须与其同奇偶、非轮空 ≥4）';
      delete st.config.byeTids;
    } else {
      hint = '未配置 = 旧结构（pow2 签位轮空 ' + (pvCount - p2f) + ' 支）；选择或勾选后启用波次签位（本规模轮空 ' + cap + ' 支）';
      delete st.config.byeTids;
    }
    return row('轮空来源', html + '<span class="hint-inline">' + hint +
      '；改动后启用波次签位，未配置 = 旧结构</span>');
  }
  /* 败者组晋级来源行（入场方式=从败者组开始时显示）：决定哪些队伍直入败者组。
   * 与轮空来源行同构（同款死按钮修复：items 未勾选时也渲染勾选区，引擎键不写）。 */
  function lbEntryPatternRow(t, st, pvCount) {
    var W = 1; while (W * 2 < pvCount) W *= 2; // 胜者组签位 = 最大严格小于 N 的 2 的次幂
    var target = pvCount - W;
    var srcs = waveSrcList(t, st);
    var lp = st.config.lbEntryPattern || { mode: 'auto' };
    var lpItems = lp.mode === 'items';
    var picks = lpItems ? (lp.picks || []) : [];
    var html = '<select class="sel" data-lentp="mode">' +
      '<option value="auto"' + (lpItems ? '' : ' selected') + '>低种子直入（默认）</option>' +
      '<option value="items"' + (lpItems ? ' selected' : '') + '>按来源子阶段每组前 K</option></select>';
    if (lpItems) {
      if (!srcs.length) {
        html += ' <span class="dim">（来源无分组子阶段，无法按组选取）</span>';
      } else {
        html += ' ' + srcs.map(function (sid) {
          var pk = null;
          picks.forEach(function (p) { if (p.sid === sid) pk = p; });
          return '<label class="ck" style="margin-right:6px"><input type="checkbox" data-lentsid="' + esc(sid) + '"' +
            (pk ? ' checked' : '') + '> ' + esc(stageOptLabel(t, waveStageOf(t, sid))) + ' 每组前 ' +
            '<input type="number" min="1" max="9" style="width:46px" data-lentk="' + esc(sid) + '" value="' +
            (pk ? (pk.k || 1) : 1) + '"></label>';
        }).join('');
      }
    }
    var hint;
    if (lpItems && !srcs.length) {
      hint = '✗ 来源无分组子阶段，无法按组选取（请切回默认模式）';
      delete st.config.lbEntryTids;
    } else if (lpItems && !picks.length) {
      hint = '✗ 至少勾选一个来源子阶段（每组前 K，勾选后启用自定义直入）';
      delete st.config.lbEntryTids;
    } else if (lpItems) {
      var out = [];
      picks.forEach(function (p) {
        waveGroupTopTeams(t, st, p.sid, p.k || 1).forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
      });
      if (out.length === target) {
        hint = '直入败者组 <b>' + out.length + '</b> 支 ✓（胜者组 ' + W + ' 编满）';
        // 半区蛇形（组序×组内名次交叉）：buildLB 首轮按此顺序落上下半区
        st.config.lbEntryTids = FT.lbEntrySnake(out, waveGroupList(t, st));
      } else {
        hint = '✗ 选中 ' + out.length + ' 支，需恰为 ' + target + ' 支（= 来源 ' + pvCount + ' − 胜者组 ' + W + '）';
        delete st.config.lbEntryTids;
      }
    } else {
      // 默认低种子直入：来源带分组 → 蛇形半区排序写入；无分组（总排名）→ 不写（维持现状）
      var gl0 = waveGroupList(t, st);
      var pool0X = st.type === 'crossover' ? crossPhase2Pool(st) : null; // 交叉第二段：直入集取自出线池
      var pool0 = pool0X && pool0X.length ? pool0X
        : (st.teamIds.length ? st.teamIds : Stage.previewSrc(t, st));
      var direct0 = pool0.slice(W);
      if (gl0.length && direct0.length === target) st.config.lbEntryTids = FT.lbEntrySnake(direct0, gl0);
      else delete st.config.lbEntryTids;
      hint = '胜者组 ' + W + ' 编满、' + target + ' 支低种子直入（默认）；改动后启用自定义';
    }
    return row('败者组晋级来源', html + '<span class="hint-inline">' + hint + '</span>');
  }

  function byePanel(t, st) {
    var isC = st.type === 'crossover';
    var info, teams;
    if (isC) {
      teams = FT.crossHasP2(st) ? FT.crossP2(st).teamIds : FT.crossField(st);
      if (teams.length < 2) return '';
      var sizeC = FT.pow2(teams.length);
      info = (st.config && st.config.startMode === 'lbStart')
        ? { size: sizeC / 2, k: 0, lbStart: true }
        : { size: sizeC, k: sizeC - teams.length };
      var pickedC = (st.byeTeams || []).filter(function (x) { return teams.indexOf(x) >= 0; });
      if (pickedC.length !== (st.byeTeams || []).length) st.byeTeams = pickedC; // 不再出线 → 剪除
      st._byeTargets = (st.byeMode === 'manual' && info.k > 0) ? padByeNull(pickedC, info.k) : null;
      if (info.k <= 0) return '';
    } else {
      info = Stage.byeInfo(st);
      if (info.k <= 0) return '';
      teams = st.teamIds;
    }
    var mode = st.byeMode || 'auto';
    var picked = st.byeTeams || [];
    var body = '';
    if (mode === 'manual') {
      body = '<div class="byelist">' + teams.map(function (tid) {
        var tm = findTeam(t, tid);
        var on = picked.indexOf(tid) >= 0;
        return '<label class="ck byerow"><input type="checkbox" data-byetid="' + tid + '"' +
          (on ? ' checked' : '') + '> ' + esc(tm ? tm.name : '?') + '</label>';
      }).join('') + '</div>' +
        '<p class="hint">已选 ' + picked.length + ' / ' + info.k + ' 支，恰好选满才能生成赛程。' +
        (isC ? '（按阶段二出线签位，第二阶段生成时应用）' : '') + '</p>';
    } else {
      body = '<p class="hint">例：两个小组前三晋级共 6 队 → 签位 8 → 自动轮空的正是种子序最靠前的两支（即两个小组第一）。' +
        (isC ? '交叉淘汰赛按阶段二出线签位计算。' : '') + '</p>';
    }
    return '<div class="subpanel"><h4>轮空设置 <span class="dim">签位 ' + info.size + ' · ' +
      teams.length + ' 队参赛 → ' + info.k + ' 个轮空</span></h4>' +
      '<div class="fvalue">' +
      '<label class="ck"><input type="radio" name="byeMode" data-byemode="auto"' +
      (mode === 'auto' ? ' checked' : '') + '> 自动（种子靠前者轮空）</label>' +
      '<label class="ck"><input type="radio" name="byeMode" data-byemode="manual"' +
      (mode === 'manual' ? ' checked' : '') + '> 手动指定</label>' +
      '</div>' + body + '</div>';
  }

  /* 同池回避的来源池标记（最小可行版）：配额来源 = 条目（含大阶段子阶段条目，与
   * orgLabelsBase 同序、先见条目优先）；其余来源按席位标注粗化（源阶段分组即池：
   * 'X A组第N' → 'X A组'）。无法划分池或不足两队同池 → null（生成端跳过） */
  function seedPoolPotOf(t, st) {
    if (!t || !st) return null;
    var teams = st.teamIds || [];
    if (teams.length < 4) return null;
    var pot = {}, cnt = {};
    function put(tid, key) {
      if (!tid || pot[tid]) return;
      pot[tid] = key;
      cnt[key] = (cnt[key] || 0) + 1;
    }
    var mode = st.src ? st.src.mode : null;
    if (mode === 'quota' && (st.src.items || []).length) {
      var seen = {};
      (st.src.items || []).forEach(function (it, i) {
        it = it || {};
        var s = null;
        for (var k = 0; k < t.stages.length; k++) if (t.stages[k].id === it.sid) { s = t.stages[k]; break; }
        if (!s) return;
        var seg = null;
        try { seg = Stage.quotaEntries(t, s, it, true).seg; } catch (e) { seg = null; }
        if (!seg) return;
        seg.forEach(function (e2) {
          if (!e2 || !e2.tid || seen[e2.tid]) return;
          seen[e2.tid] = 1;
          put(e2.tid, 'q' + i);
        });
      });
    } else {
      var lbl = null;
      try { lbl = orgLabelsBase(t, st, teams); } catch (e) { lbl = null; }
      if (!lbl) return null;
      teams.forEach(function (tid) {
        var L = lbl[tid];
        if (!L) return;
        var key = String(L).replace(/第\d+名$/, '').replace(/第\d+$/, '').trim();
        if (key) put(tid, key);
      });
    }
    return Object.keys(cnt).some(function (k) { return cnt[k] >= 2; }) ? pot : null;
  }

  /* 种子分区保护（淘汰赛签位约束，配置 st.config.seedPool，生成时由 formats 消费） */
  function seedPoolPanel(t, st) {
    var sp = (st.config && st.config.seedPool) || {};
    var mode = sp.mode || 'none';
    var avoid = sp.avoidSamePot ? (parseInt(sp.avoidSamePot.rounds, 10) || 0) : 0;
    var mOpts = [['none', '不启用（标准种子序）'],
      ['halves', '半区保护（1/2 号分入上下半区）'],
      ['quarters', '四区保护（1~4 号各占 1/4 区）'],
      ['auto', '自动分区（按队数取最大 2^k 区）']].map(function (o) {
        return '<option value="' + o[0] + '"' + (mode === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('');
    var aOpts = [0, 2, 3, 4].map(function (r) {
      return '<option value="' + r + '"' + (avoid === r ? ' selected' : '') + '>' +
        (r === 0 ? '关闭' : '第 ' + r + ' 轮起可相遇') + '</option>';
    }).join('');
    var potN = sp.pot ? Object.keys(sp.pot).length : 0;
    var potNote = '';
    if (avoid > 1) {
      potNote = potN ? '（已按来源标注 ' + potN + ' 支队伍的池）' : '（当前来源无法划分同池，已跳过）';
    }
    return '<div class="subpanel"><h4>种子分区保护 <span class="dim">签位约束 · 生成时生效</span></h4>' +
      '<div class="fvalue"><span class="dim">分区</span> <select class="sel" data-cfg="seedPoolMode">' + mOpts + '</select> ' +
      '<span class="dim">同池回避</span> <select class="sel" data-cfg="seedPoolAvoidR">' + aOpts + '</select></div>' +
      '<p class="hint">防止强强过早相遇：前 2/4/2^k 号种子各占一区（决赛/八强才可能相遇）；' +
      '同池回避让同来源队伍第 R 轮前不碰面' + potNote +
      '。手动指定轮空签位时以手动为准（不套用约束）。</p></div>';
  }
  function typeSel(v) {
    return '<select class="sel" data-fld="type">' +
      Object.keys(Stage.TYPES).map(function (k) {
        return '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + Stage.TYPES[k].icon + ' ' + Stage.TYPES[k].name + '</option>';
      }).join('') + '</select>';
  }
  function fmtParts(v) {
    var s = typeof v === 'number' ? 'BO' + v : String(v == null ? '' : v).trim();
    var m = /^(BO|FT)\s*(\d{1,2})$/i.exec(s);
    if (!m) return null;
    return { type: m[1].toUpperCase(), n: parseInt(m[2], 10) };
  }

  /* 每盘明细默认组数：BO5 → 5 组，FT3 → 3 组 */
  function defaultMapCols(st) {
    var p = fmtParts(st && st.bo);
    if (p && p.n >= 1 && p.n <= 12) return p.n;
    return 2;
  }

  /* 分组阶段（任何赛制，小组数 >1；最终阶段不分组） */
  function isGroupedStage(s) {
    return !!s && s.kind !== 'final' && s.kind !== 'revive' && (s.config.groups || 1) > 1;
  }

  function boSel(v) {
    var p = fmtParts(v);
    if (!p) {
      // 自定义文本 → 文本输入（输入 BO5 / FT3 可恢复选择器）
      var label = typeof v === 'number' ? 'BO' + v : String(v == null ? 'BO3' : v);
      return '<input class="inp fmt-inp" list="fmtList" data-fld="bo" maxlength="12" ' +
        'placeholder="BO3 / FT2…" value="' + esc(label) + '" title="输入 BO5 / FT3 恢复选择器">' +
        '<datalist id="fmtList">' +
        ['BO1', 'BO3', 'BO5', 'BO7', 'FT1', 'FT2', 'FT3', 'FT4'].map(function (x) {
          return '<option value="' + x + '"></option>';
        }).join('') + '</datalist>';
    }
    var nums = p.type === 'BO' ? [1, 3, 5, 7, 9] : [1, 2, 3, 4, 5, 6];
    if (nums.indexOf(p.n) < 0) { nums.push(p.n); nums.sort(function (a, b) { return a - b; }); }
    return '<select class="sel" data-fmt="type">' +
      ['BO', 'FT'].map(function (x) {
        return '<option value="' + x + '"' + (x === p.type ? ' selected' : '') + '>' + x + '</option>';
      }).join('') + '</select>' +
      '<select class="sel" data-fmt="n">' +
      nums.map(function (n) {
        return '<option value="' + n + '"' + (n === p.n ? ' selected' : '') + '>' + n + '</option>';
      }).join('') + '</select>' +
      '<span class="hint-inline">每盘明细默认 ' + p.n + ' 组</span>';
  }
  function groupsCover(st) {
    var seen = {}, total = 0;
    for (var i = 0; i < st.groups.length; i++) {
      for (var j = 0; j < st.groups[i].length; j++) {
        var tid = st.groups[i][j];
        if (seen[tid]) return false;
        seen[tid] = 1; total++;
      }
    }
    return total === st.teamIds.length;
  }
  function findTeam(t, tid) {
    for (var i = 0; i < t.teams.length; i++) if (t.teams[i].id === tid) return t.teams[i];
    return null;
  }

  /* ---------- 进行中 / 已结束 ---------- */
  /* 最终阶段完成 → 全赛事总排名（前面小组阶段的队伍一并自动排名） */
  function overallPanel(t, st) {
    var rows = FT.overallStandings(t);
    var medals = ['' + UT.ic('award') + '', '' + UT.ic('award') + '', '' + UT.ic('award') + ''];
    var pzA = st && st.prize ? stagePrizeAwards(t, st) : null;
    var ovKey = st ? st.id : 'overall';
    doneRows[ovKey] = rows.map(function (r) { return r.tid; });
    return '<div class="plbox overall"><h4>' + UT.ic('flag') + ' 总排名（含全部阶段）' +
      '<button class="btn-mini" data-act="copy-teamnames" data-sid="' + ovKey +
      '" title="按总排名顺序复制全部队伍名（可选编号/换行/分隔符）">' + UT.ic('clipboard') + ' 复制队名</button></h4>' +
      '<table class="stand overall"><thead><tr><th>#</th><th>队伍</th><th>总战绩</th><th>来源</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var tm = findTeam(t, r.tid);
        var rec = r.d ? (r.w + ' 胜 ' + r.l + ' 负 ' + r.d + ' 平') : (r.w + ' 胜 ' + r.l + ' 负');
        var src = r.stage ? esc(r.stage) + ' · 第' + r.place + '名' : '<span class="dim">未参赛</span>';
        var medal = r.rank <= 3 ? '<span class="omedal">' + medals[r.rank - 1] + '</span> ' : '';
        var pz = pzA && pzA[r.tid] ? ' <span class="dim">' + fmtMoney(pzA[r.tid]) + '</span>' : '';
        return '<tr' + (r.rank <= 3 ? ' class="qline"' : '') + '>' +
          '<td>' + medal + r.rank + '</td>' +
          '<td class="l">' + teamLink(r.tid, esc(tm ? tm.name : '—')) + pz + '</td>' +
          '<td>' + rec + '</td>' +
          '<td class="l dim">' + src + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* 📊 数据统计（V1.0.1.64）：阶段页现算，无新数据结构 */
  function statsArea(t, st) {
    var done = st.matches.filter(function (m) { return m.status === 'done' && m.sa != null && m.sb != null; });
    var tog = '<div class="statstog"><button class="btn ghost" data-act="toggle-stats">' +
      (showStats ? '▲ 收起数据统计' : '▼ ' + UT.ic('chart') + ' 数据统计') + '</button></div>';
    if (!showStats) return tog;
    if (!done.length) return tog + '<div class="standbox"><p class="hint">尚无完赛场次。</p></div>';
    var hist = {}, mapSum = 0, draws = 0;
    done.forEach(function (m) {
      var hi = Math.max(m.sa, m.sb), lo = Math.min(m.sa, m.sb);
      var k = hi + ':' + lo;
      hist[k] = (hist[k] || 0) + 1;
      mapSum += m.sa + m.sb;
      if (m.sa === m.sb) draws++;
    });
    var hk = Object.keys(hist).sort(function (a, b) { return hist[b] - hist[a] || b.localeCompare(a); });
    var hmax = hist[hk[0]] || 1;
    var histHTML = hk.map(function (k) {
      return '<div class="sbar"><span class="slab">' + k + '</span>' +
        '<span class="sfill" style="width:' + Math.round(100 * hist[k] / hmax) + '%"></span>' +
        '<span class="sval">' + hist[k] + ' 场 · ' + Math.round(100 * hist[k] / done.length) + '%</span></div>';
    }).join('');
    // 最长连胜（按轮次推进）
    var streak = {}, bestS = { n: 0, tid: null };
    done.slice().sort(function (a, b) { return a.round - b.round; }).forEach(function (m) {
      var w = FT.winnerOf(m);
      if (!w) return;
      var l = m.t1 === w ? m.t2 : m.t1;
      streak[w] = (streak[w] || 0) + 1;
      streak[l] = 0;
      if (streak[w] > bestS.n) bestS = { n: streak[w], tid: w };
    });
    // 各队得分 Top5（赢下的大分）
    var sc = {};
    done.forEach(function (m) {
      sc[m.t1] = (sc[m.t1] || 0) + m.sa;
      sc[m.t2] = (sc[m.t2] || 0) + m.sb;
    });
    var scArr = Object.keys(sc).map(function (k) { return { tid: k, v: sc[k] }; })
      .sort(function (a, b) { return b.v - a.v; }).slice(0, 5);
    var scMax = scArr.length ? scArr[0].v : 1;
    var scHTML = scArr.map(function (x) {
      var tm = findTeam(t, x.tid);
      return '<div class="sbar"><span class="slab">' + esc(tm ? tm.name : '—') + '</span>' +
        '<span class="sfill" style="width:' + Math.round(100 * x.v / scMax) + '%"></span>' +
        '<span class="sval">' + x.v + ' 分</span></div>';
    }).join('');
    var bestTm = bestS.tid ? findTeam(t, bestS.tid) : null;
    return tog + '<div class="standbox statbox"><h4>' + UT.ic('chart') + ' 数据统计</h4>' +
      '<div class="statgrid">' +
      '<div class="statcell"><div class="statnum">' + done.length + '</div><div class="dim">完赛场次</div></div>' +
      '<div class="statcell"><div class="statnum">' + (mapSum / done.length).toFixed(1) + '</div><div class="dim">场均局数</div></div>' +
      '<div class="statcell"><div class="statnum">' + draws + '</div><div class="dim">平局场次</div></div>' +
      '<div class="statcell"><div class="statnum">' + (bestS.n || 0) + '</div><div class="dim">最长连胜' +
      (bestTm ? '（' + esc(bestTm.name) + '）' : '') + '</div></div>' +
      '</div>' +
      '<h5>胜场比分分布</h5>' + histHTML +
      '<h5>各队得分 Top5（赢下大分）</h5>' + scHTML +
      '</div>';
  }

  /* 📈 名次趋势（V1.0.3.72）：逐轮名次折线，rowsThrough 现算 */
  function trendArea(t, st) {
    if (st.type !== 'rr' && st.type !== 'swiss' && st.type !== 'swissko') return '';
    var tog = '<div class="statstog"><button class="btn ghost" data-act="toggle-trend">' +
      (showTrend ? '▲ 收起名次趋势' : '' + UT.ic('trend') + ' 名次趋势') + '</button></div>';
    if (!showTrend) return tog;
    var maxR = -1;
    st.matches.forEach(function (m) { if (m.status === 'done' && m.round > maxR) maxR = m.round; });
    if (maxR < 0) return tog + '<div class="standbox"><p class="hint">尚无完赛场次。</p></div>';
    var grouped = isGroupedStage(st);
    var gCount = grouped && st.groups ? st.groups.length : 1;
    var LTR = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var PAL = ['#7ec8ff', '#ffd166', '#06d6a0', '#ef476f', '#b388ff', '#ff9f1c',
      '#4cc9f0', '#f72585', '#90be6d', '#f8961e', '#577590', '#f94144'];
    var charts = '';
    for (var gi = 0; gi < gCount; gi++) {
      var n = grouped ? (st.groups[gi] || []).length : st.teamIds.length;
      if (n < 2) continue;
      var posByT = {};
      for (var r = 0; r <= maxR; r++) {
        var rowsR = FT.rowsThrough(st, r);
        var rowsG = rowsR && rowsR[grouped ? gi : 0];
        if (!rowsG) continue;
        rowsG.forEach(function (rr2, ix2) {
          if (!posByT[rr2.tid]) posByT[rr2.tid] = [];
          posByT[rr2.tid][r] = ix2 + 1;
        });
      }
      var W = 600, padL = 30, padR = 16, padT = 14, rowH = 16;
      var H = padT + n * rowH + 22;
      var innerW = W - padL - padR;
      var xOf = function (r2) { return maxR === 0 ? padL + innerW / 2 : padL + innerW * r2 / maxR; };
      var yOf = function (p) { return padT + (p - 1) * rowH; };
      var lines = '', dots = '';
      Object.keys(posByT).forEach(function (tid, ix) {
        var ps = posByT[tid];
        var pts = [];
        for (var r3 = 0; r3 <= maxR; r3++) {
          if (ps[r3] != null) pts.push(xOf(r3) + ',' + yOf(ps[r3]));
        }
        if (!pts.length) return;
        var tm2 = findTeam(t, tid);
        var tip = esc(tm2 ? tm2.name : '—') + '：' + ps.map(function (p3, r4) {
          return p3 != null ? 'R' + (r4 + 1) + ' 第' + p3 : '';
        }).filter(Boolean).join(' → ');
        var col = PAL[ix % PAL.length];
        lines += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + col +
          '" stroke-width="2" opacity="0.85"><title>' + tip + '</title></polyline>';
        dots += pts.map(function (pp) {
          var xy = pp.split(',');
          return '<circle cx="' + xy[0] + '" cy="' + xy[1] + '" r="2.5" fill="' + col +
            '"><title>' + tip + '</title></circle>';
        }).join('');
      });
      var ticks = '';
      for (var p4 = 1; p4 <= n; p4++) {
        ticks += '<text x="' + (padL - 6) + '" y="' + (yOf(p4) + 3) + '" class="trk">' + p4 + '</text>';
      }
      var xlab = '';
      for (var r5 = 0; r5 <= maxR; r5++) {
        xlab += '<text x="' + xOf(r5) + '" y="' + (H - 5) + '" class="trx">R' + (r5 + 1) + '</text>';
      }
      charts += '<div class="trendchart"><h5>' + (grouped ? LTR[gi] + ' 组' : '单池') +
        ' · ' + n + ' 队</h5>' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" class="trendsvg" xmlns="http://www.w3.org/2000/svg">' +
        ticks + lines + dots + xlab + '</svg></div>';
    }
    return tog + '<div class="standbox trendbox"><h4>' + UT.ic('trend') + ' 名次趋势（逐轮）</h4>' + charts +
      '<p class="hint">纵轴 = 名次（上小下大），横轴 = 轮次；悬停线条或圆点查看队伍逐轮名次。</p></div>';
  }

  /* ================= 🎲 What-if 模拟 / 📊 蒙特卡洛概率榜（进行中阶段） =================
   * 两入口均基于 Stage.simulateStage / Stage.monteCarlo 的克隆推演：不写库、不改真实阶段；
   * 结果复用 roundsPanel / standingsPanel / previewInner 渲染管线，关闭即恢复真实状态视图。 */
  function simArea(t, st) {
    if (st.status !== 'active') return '';
    var open = !!(showSim && simData);
    var tog = '<div class="statstog">' +
      '<button class="btn ghost" data-act="toggle-sim">' + (open ? '▲ 收起模拟结果' : '' + UT.ic('dice') + ' 模拟打完剩余') + '</button> ' +
      '<button class="btn ghost" data-act="toggle-prob">' + (showProb ? '▲ 收起概率榜' : '' + UT.ic('chart') + ' 概率榜') + '</button></div>';
    var out = tog;
    if (open) out += simResultPanel(t, st);
    if (showProb) out += probPanel(t, st);
    return out;
  }

  /* 🎲 模拟结果：克隆终局的赛程/榜单（复用回看管线），带重掷与关闭 */
  function simResultPanel(t, st) {
    var s = simData.st;
    var isElim = st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad' || st.type === 'ladder' || st.type === 'king';
    var qNames = (simData.qual || []).map(function (tid) {
      var tm = findTeam(t, tid); return tm ? tm.name : '—';
    });
    var champTm = simData.champ ? findTeam(t, simData.champ) : null;
    var head = '<div class="pvpanel simpanel"><div class="pv-title">' + UT.ic('dice') + ' What-if 模拟 · ' + esc(st.name) +
      ' <span class="badge pi">模拟推演 · 不写库</span>' +
      '<span class="dim">剩余赛程已随机打完（本次新打 ' + (simData.played || 0) + ' 场），可反复重掷换剧本</span>' +
      '<span class="banner-acts"><button class="btn" data-act="sim-reroll">' + UT.ic('refresh') + ' 重掷</button> ' +
      '<button class="btn ghost" data-act="sim-close">× 关闭</button></span></div>' +
      '<div class="hint">本剧本晋级（' + esc((simData.rule && simData.rule.label) || '—') + '）：' +
      esc(qNames.join('、') || '—') + (champTm ? ' · 冠军：' + esc(champTm.name) : '') + '</div>';
    var body;
    if (isElim) {
      previewPV = s; // drawBrackets 按克隆布局（与草稿「赛程预览」同管线）
      body = previewInner(t, st, s);
      if (isGroupedStage(s)) body += elimGroupTables(t, s);
    } else {
      body = roundsPanel(t, s) + standingsPanel(t, s, viewRound);
    }
    return head + body + '</div>';
  }

  /* 📊 概率榜：N 输入 + 生成（同步跑，setTimeout 让出一帧显示进度）+ 概率条列表 */
  function probBarList(t, list) {
    if (!list.length) return '<div class="empty sm">暂无队伍</div>';
    return list.map(function (r, i) {
      var tm = findTeam(t, r.tid);
      var q = (Math.round(r.q * 10) / 10).toFixed(1);
      var c = (Math.round(r.c * 10) / 10).toFixed(1);
      return '<div class="sbar"><span class="slab">' + (i + 1) + '. ' + esc(tm ? tm.name : '—') + '</span>' +
        '<span class="sfill" style="width:' + Math.round(r.q) + '%"></span>' +
        '<span class="sval">晋级 ' + q + '% · 夺冠 ' + c + '%</span></div>';
    }).join('');
  }
  function probNInput() {
    return '<input class="inp num" type="number" min="100" max="10000" step="100" data-sim-n value="' + probN + '" ' +
      'title="模拟次数 100~10000"> <span class="dim">次</span>';
  }
  function probPanel(t, st) {
    var title = '<div class="pv-title">' + UT.ic('chart') + ' 蒙特卡洛概率榜 · ' + esc(st.name) + '</div>';
    if (probData && probData.running) {
      return '<div class="pvpanel simpanel">' + title +
        '<p class="hint">' + UT.ic('clock') + ' 正在模拟 ' + probData.n + ' 次（纯内存推演，通常几百毫秒）…</p></div>';
    }
    if (probData && probData.error) {
      return '<div class="pvpanel simpanel">' + title +
        '<div class="empty sm">生成失败：' + esc(probData.error) + '</div>' +
        '<div class="hint">' + probNInput() + ' <button class="btn" data-act="gen-prob">▶ 重试</button></div></div>';
    }
    var acts = '<span class="banner-acts">' + probNInput() +
      ' <button class="btn" data-act="gen-prob">▶ ' + (probData ? '重新生成' : '生成') + '</button>' +
      (probData ? ' <button class="btn ghost" data-act="toggle-prob">× 关闭</button>' : '') + '</span>';
    if (!probData) {
      return '<div class="pvpanel simpanel">' + title +
        '<p class="hint">同一模拟内核把本阶段剩余赛程随机打完 N 次，统计每队晋级（进入下一阶段名额）与夺冠概率。</p>' +
        acts + '</div>';
    }
    var meta = 'N=' + probData.n + ' 次 · 名额：' + esc((probData.rule && probData.rule.label) || '—') +
      '（约 ' + probData.slots + ' 张）' + (probData.ms != null ? ' · 耗时 ' + probData.ms + ' ms' : '');
    var body;
    if (probData.grouped) {
      var gis = [];
      probData.rows.forEach(function (r) { if (r.gi != null && gis.indexOf(r.gi) < 0) gis.push(r.gi); });
      gis.sort(function (a, b) { return a - b; });
      var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      body = gis.map(function (gi) {
        return '<h5>' + letters[gi] + ' 组</h5>' +
          probBarList(t, probData.rows.filter(function (r) { return r.gi === gi; }));
      }).join('');
      var rest = probData.rows.filter(function (r) { return r.gi == null; });
      if (rest.length) body += '<h5>其他</h5>' + probBarList(t, rest);
    } else {
      body = probBarList(t, probData.rows);
    }
    return '<div class="pvpanel simpanel">' + title +
      '<div class="hint">' + meta + '</div>' + acts + body +
      '<p class="hint">晋级 = 进入下一阶段名额（阶段口径）；概率条按晋级概率降序。</p></div>';
  }

  /* 交叉淘汰赛主体：第一阶段（轮次列表 + 分组排行榜，晋级线 = 每组前 K 绿线）
     → 第二阶段（现有对阵图管线）；阶段一全部完成后自动生成阶段二 */
  function crossBody(t, st) {
    var cr = st.config.cross || {};
    var p1 = FT.crossP1(st);
    if (FT.crossPhase1Done(st)) p1.status = 'done'; // 阶段一已完赛 → 轮次/进行中标记按完赛渲染
    var kCut = parseInt(cr.cutK, 10) || 2;
    var html = '<div class="banner"><b>第一阶段 · ' + esc(Stage.typeName(cr.rrType || 'rr')) + '</b>' +
      '<span class="dim">每组前 ' + kCut + ' 名出线 · 进入第二阶段交叉对阵</span></div>';
    html += (p1.type === 'swiss' ? swissPreviewPanel(t, p1) : '') +
      roundsPanel(t, p1) + standingsPanel(t, p1, viewRound);
    if (FT.crossHasP2(st)) {
      var regen = (FT.crossPhase1Done(st) && !FT.crossP2Started(st))
        ? '<button class="btn" data-act="cross-regen2" title="按当前第一阶段名次重新计算交叉签位">↻ 重新生成第二阶段</button>'
        : '';
      html += '<div class="banner ok"><b>第二阶段 · ' + esc(Stage.typeName(cr.elimType || 'single')) + '</b>' +
        '<span class="banner-acts">' + regen + '</span></div>';
      var p2vC = FT.crossP2(st);
      var rv2C = elimReviewOf(p2vC, viewRoundP2); // 阶段二回看接入：独立状态键 viewRoundP2（与阶段一分桶隔离）
      html += bracketPanel(t, p2vC, rv2C, 'p2');
      if (rv2C && rv2C.K != null) html += elimStandingsThrough(t, p2vC, rv2C); // 回看榜（与单阶段淘汰回看同款）
    } else if (FT.crossPhase1Done(st)) {
      html += '<div class="banner">第一阶段已结束，第二阶段生成中…</div>';
    } else {
      html += '<div class="banner dim">第二阶段将在第一阶段全部结束后按交叉对阵自动生成（每组前 ' +
        kCut + ' 名出线）</div>';
    }
    return html;
  }

  function activeBody(t, st) {
    var p = FT.progress(st);
    var pct = p.total ? Math.round(p.done / p.total * 100) : 0;
    var bar = '<div class="prog"><div class="prog-bar" style="width:' + pct + '%"></div></div>' +
      '<div class="prog-txt">' + p.done + ' / ' + p.total + ' 场完成（' + pct + '%）</div>';

    var main;
    if (showSim && simData && st.status === 'active' && st.type !== 'crossover') main = ''; // 🎲 模拟视图在 simArea 展示（克隆替换此处，关闭即恢复真实视图）
    else if (st.type === 'crossover') main = crossBody(t, st); // 两阶段合一：第一阶段榜单 + 第二阶段对阵图
    else if (st.type === 'rr' || st.type === 'swiss' || st.type === 'swissko')
      main = (st.type === 'swiss' ? swissPreviewPanel(t, st) : '') + roundsPanel(t, st) + standingsPanel(t, st, viewRound);
    // 分级挑战赛（ladder）与单/双/三/四败同路：对阵图（WB 挑战链 + 双败 LB 级联/GF）+ 分组组内排名
    else {
      var rvE = elimReviewOf(st); // 淘汰赛时间轴回看（用户点子6）：null = 现状默认视图
      main = bracketPanel(t, st, rvE);
      if (rvE && rvE.K != null) main += elimStandingsThrough(t, st, rvE); // 回看榜替换终局榜（防泄未来）
      else if (isGroupedStage(st)) main += elimGroupTables(t, st);
    }
    main += xpiSection(t, st); // 自动编织跨组附加赛（默认关，分组阶段独立赛区）
    main += statsArea(t, st); // 📊 数据统计（V1.0.1.64）
    if (st.type !== 'crossover') {
      main += trendArea(t, st); // 📈 名次趋势（V1.0.3.72）
      main += simArea(t, st);   // 🎲 模拟打完 + 📊 概率榜（克隆推演，不写库）
    }

    var hasFinal = t.stages.some(function (x) { return x.kind === 'final'; });
    var doneBanner = '';
    if (st.status === 'done') {
      var isFinal = st.kind === 'final';
      var next = Stage.nextDraft(t, st);
      var idx = t.stages.indexOf(st);
      var hasNext = idx < t.stages.length - 1;
      doneBanner = '<div class="banner ok">' + (isFinal ? '' + UT.ic('flag') + ' 赛事已结束（最终阶段）' : '✓ 本阶段已结束') +
        '<span class="banner-acts">' +
        (next ? '<button class="btn" data-act="fill-next" data-sid="' + next.id + '">将晋级队伍填入「' + esc(next.name) + '」</button>' : '') +
        (hasFinal ? '' : '<button class="btn primary" data-act="stage-next">＋ 创建下一阶段</button>') +
        '</span></div>';
      if (isFinal) {
        // 最终阶段 → 全赛事总排名（含前面所有阶段）
        doneBanner += overallPanel(t, st);
      } else {
        var pl = FT.placements(st);
        var pzA = st.prize ? stagePrizeAwards(t, st) : null;
        var qiDone = qualInfo(t, st);
        var rec = FT.teamRecords(st);
        var isElim = st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad' || st.type === 'ladder' || st.type === 'king' ||
          st.type === 'crossover';
        var medals = ['' + UT.ic('award') + '', '' + UT.ic('award') + '', '' + UT.ic('award') + ''];
        function recTxt(tid) {
          var r = rec[tid] || { w: 0, l: 0, d: 0, pts: 0 };
          if (isElim) return r.w + ' 胜 ' + r.l + ' 负';
          return r.pts + ' 分 · ' + r.w + ' 胜 ' + r.l + ' 负' + (r.d ? ' ' + r.d + ' 平' : '');
        }
        function pzTxt(tid) {
          return pzA && pzA[tid] ? ' <span class="dim">' + fmtMoney(pzA[tid]) + '</span>' : '';
        }
        // 晋级关系优先排序（V1.0.0.52；V1.0.20.186 用户定稿三级；V1.0.23.212 需求B 同权/不同权）：
        // 行序统一走 finalResultRows（① 六档死规矩 → ② rankBy/组内名次 → ③ 同分链 → 种子/组序兜底），
        // 与「应用来源 · 按排行榜顺序」写入草稿同源；单池与淘汰类阶段仍走 tintPri + placements 旧序。
        var frDone = finalResultRows(t, st, pl, qiDone);
        var plRows = frDone.rows;
        var gPur = frDone.gPur;
        // 分组淘汰（单/双/三败+分组）：名次列显示组内名次（A组第1…）并隐藏奖牌——
        // 跨组没有可比名次（V1.0.2.67，用户选定）；循环/瑞士与非分组阶段保持纯数字+奖牌
        var gELIM = isElim && isGroupedStage(st);
        var gRowsE = gELIM ? (FT.groupRows(st) || []) : [];
        var lettersE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        var gLabelOf = function (tid) {
          for (var gi2 = 0; gi2 < gRowsE.length; gi2++) {
            var pos = -1;
            gRowsE[gi2].forEach(function (rr2, ix2) { if (rr2.tid === tid) pos = ix2; });
            if (pos >= 0) return lettersE[gi2] + '组第' + (pos + 1) + '名';
          }
          return null;
        };
        doneRows[st.id] = plRows.map(function (rr0) { return rr0.tid; });
        doneBanner += '<div class="plbox"><h4>最终结果 · 晋级关系优先' + (st.sealed ? ' <span class="badge ok">' + UT.ic('lock') + ' 已封存</span>' : '') +
          '<span style="display:flex;gap:6px;flex:none">' +
          '<button class="btn-mini" data-act="stage-rankdiff" data-sid="' + st.id +
          '" title="查看入阶段种子与本阶段名次升降">' + UT.ic('trend') + ' 晋级变化</button>' +
          '<button class="btn-mini" data-act="copy-teamnames" data-sid="' + st.id +
          '" title="按当前名次顺序复制全部队伍名（可选编号/换行/分隔符）">' + UT.ic('clipboard') + ' 复制队名</button></span></h4><ol class="plist">' +
          plRows.map(function (row, i) {
            var tid = row.tid;
            var tm = findTeam(t, tid);
            var name = esc(tm ? tm.name : '—');
            var tintCls = row.tint ? ' ' + row.tint : '';
            // 紫（局空/复活牌）：与榜同源显示——类 + 内联底色（css 无 ql-revive 规则，榜同款内联）
            var purCls = gPur && gPur[tid] ? ' ql-revive' : '';
            var purBg = purCls ? ' style="background:rgba(168,120,255,.16)"' : '';
            if (gELIM) {
              return '<li class="rowed' + tintCls + '"><span class="prank wide">' +
                esc(gLabelOf(tid) || (i + 1) + '') + '</span>' +
                teamLink(tid, '<span class="pname">' + name + '</span>') + pzTxt(tid) +
                '<span class="prec">' + recTxt(tid) + '</span></li>';
            }
            if (i < 3) {
              return '<li class="top' + (i + 1) + ' podium' + tintCls + purCls + '"' + purBg + '>' +
                '<span class="medal">' + medals[i] + '</span>' +
                '<span class="prank">' + (i + 1) + '</span>' +
                teamLink(tid, '<span class="pname">' + name + '</span>') + pzTxt(tid) +
                '<span class="prec">' + recTxt(tid) + '</span></li>';
            }
            return '<li class="rowed' + tintCls + purCls + '"' + purBg + '><span class="prank">' + (i + 1) + '</span>' +
              teamLink(tid, '<span class="pname">' + name + '</span>') + pzTxt(tid) +
              '<span class="prec">' + recTxt(tid) + '</span></li>';
          }).join('') + '</ol></div>';
      }
    }

    return '<section class="panel">' +
      '<div class="stage-head">' +
      '<div class="stage-title">' + Stage.TYPES[st.type].icon + ' ' + esc(st.name) +
      ' <span class="dim">' + esc(fmtLabel(st)) + '</span>' +
      (st.kind === 'playin' ? ' <span class="badge pi">附加赛</span>' : '') + '</div>' +
      '<div class="stage-acts">' +
      '<button class="btn-mini" data-act="toggle-stage-cfg">' + UT.ic('settings') + ' 赛程设置</button>' +
      '<button class="btn ghost" data-act="share-open" data-kind="' +
      (st.type === 'rr' || st.type === 'swiss' || st.type === 'swissko' ? 'stand' : 'bracket') + '" title="选择要分享的内容并导出 PNG">' + UT.ic('camera') + ' 分享 / 导出图片</button>' +
      statusBadge(st.status) + '</div></div>' +
      (showStageCfg ? stageSettingsPanel(t, st) : '') +
      bar + doneBanner + main +
      '</section>';
  }

  /* 局内赛程设置（不用回入口二级页） */
  function stageSettingsPanel(t, st) {
    var elim = st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad';
    var info = elim ? Stage.byeInfo(st) : null;
    var body = row('阶段名称', '<input class="inp" data-fld="name" value="' + esc(st.name) + '" maxlength="30">') +
      row('阶段类型', kindSel(st)) +
      row('赛制标注', boSel(st.bo));
    var noCur = st.config && st.config.showNo;
    body += row('比赛编号', '<select class="sel" data-stage-no>' +
      '<option value=""' + (noCur == null ? ' selected' : '') + '>跟随全局</option>' +
      '<option value="1"' + (noCur === 1 || noCur === '1' ? ' selected' : '') + '>启用</option>' +
      '<option value="0"' + (noCur === 0 || noCur === '0' ? ' selected' : '') + '>关闭</option></select>' +
      '<span class="hint-inline">只影响本阶段赛程列表 / 对阵图的小号 #编号显示，不改赛程与比分</span>');
    if (st.type === 'single') {
      body += exactCfgHTML(st);
    } else if (st.type === 'double') {
      body += row('总决赛重赛', '<label class="ck"><input type="checkbox" data-live="grandReset"' +
        (st.config.grandReset !== false ? ' checked' : '') + '> 败者组冠军赢下首场时加赛一场</label>') +
        exactCfgHTML(st);
    } else if (st.type === 'triple') {
      body += row('总决赛', '<select class="sel" data-live="gfMode">' +
        '<option value="series"' + (st.config.gfMode !== 'single' ? ' selected' : '') + '>按剩余生命（系列赛，最多4场）</option>' +
        '<option value="single"' + (st.config.gfMode === 'single' ? ' selected' : '') + '>单场定胜负</option></select>') +
        exactCfgHTML(st);
    } else if (st.type === 'quad') {
      // 四败：局内只开放精确排名（名次战）；挑战链特权与结构开关均为开赛前设置
      body += exactCfgHTML(st);
    } else if (st.type === 'ladder') {
      // 分级挑战赛：双败模式是草稿期设置（开赛后改会作废比分），局内无结构开关
    } else if (st.type === 'king' || st.type === 'bridge' || st.kind === 'revive') {
      // 擂台赛 / 全员名次排定赛 / 复活赛阶段：核心结构为草稿期设置，局内无结构开关
    } else {
      // 循环赛 / 瑞士轮：已创建的阶段也可改排名依据、积分规则与同分规则链
      body += '<div class="setsep"></div>' + rankCfgHTML(t, st);
    }
    if (st.type === 'crossover') {
      // 交叉淘汰赛：阶段一规则链见上方 rankCfgHTML；此处放阶段二的局内开关（即时增删场次）
      var crS = st.config.cross || {};
      var elS = crS.elimType || 'single';
      if (elS === 'single') {
        // 季军赛开关由下方「精确排名」行提供（与草稿设置同一控件，避免重复）
      } else if (elS === 'double') {
        body += row('总决赛重赛', '<label class="ck"><input type="checkbox" data-live="grandReset"' +
          (st.config.grandReset !== false ? ' checked' : '') + '> 败者组冠军赢下首场时加赛一场</label>');
      } else if (elS === 'triple') {
        body += row('总决赛', '<select class="sel" data-live="gfMode">' +
          '<option value="series"' + (st.config.gfMode !== 'single' ? ' selected' : '') + '>按剩余生命（系列赛，最多4场）</option>' +
          '<option value="single"' + (st.config.gfMode === 'single' ? ' selected' : '') + '>单场定胜负</option></select>');
      }
      // quad / ladder：与单设同口径——局内仅精确排名，无结构开关（四败挑战链特权与分半区均为开赛前设置）
      body += exactCfgHTML(st); // 精确排名（名次战）：按阶段二淘汰段可用性开放
      body += '<p class="hint">第一阶段（' + Stage.typeName(crS.rrType || 'rr') +
        '）的同分规则链在上方调整；已出线跳过 / 总决赛规则 / 种子分池 / 同分加赛在开赛前（阶段设置）配置。</p>';
    }
    if (elim && info && info.k > 0) {
      body += '<div class="setsep"></div>' + byePanel(t, st) +
        '<div class="addbar"><button class="btn" data-act="regen-stage">▶ 应用轮空设置（重新生成赛程）</button></div>';
    }
    if (st.type === 'crossover') {
      var byeC = byePanel(t, st); // 手动轮空：按阶段二出线签位，第二阶段生成时应用
      if (byeC) body += '<div class="setsep"></div>' + byeC +
        '<p class="hint">手动轮空在第二阶段生成时按出线签位应用；已生成时用「↻ 重新生成第二阶段」按新选择重建。</p>';
    }
    if (st.type === 'triple' || elS === 'triple') {
      body += '<div class="setsep"></div>' + lb2Panel(t, st) +
        '<div class="addbar"><button class="btn" data-act="regen-lb2">▶ 应用入组顺序（重建二败组及之后）</button></div>';
    }
    body += '<div class="setsep"></div>' +
      row('奖金池', '<input class="inp num" data-prize-total type="number" min="0" value="' +
        (st.prize && st.prize.total || 0) + '" placeholder="0=未设置"> 元 ' +
        '<button class="btn-mini" data-act="prize-detail">详细…</button>');
    return '<div class="subpanel setpanel"><h4>' + UT.ic('settings') + ' 局内赛程设置</h4>' + body +
      '<p class="hint">赛制标注/名称即时生效；开关类（三四名、重赛、总决赛模式）即时增删对应场次，删除已有比分的场次时会先确认。' +
      '排名与积分规则（循环/瑞士）改完立即按新规则重算排行榜；轮空与二败组入组顺序需要点「应用」重建赛程：轮空改动会清空本阶段全部比分，入组顺序只清空二败组及之后（胜者组/一败组比分保留）。</p></div>';
  }

  /* ---------- 每盘明细（盘分） ---------- */
  /* 比分数字着色：胜方=绿、负方=暗白、平=本色（V0.30.1） */
  function scoreHTML(a, b) {
    var na = Number(a), nb = Number(b);
    var wa = na > nb, wb = nb > na;
    // 盘分线着色两个独立开关（V0.30.1）：胜方标绿 / 败方压暗，各自可关
    var wcls = uiPrefs.winColor ? 'mw' : '';
    var lcls = uiPrefs.loseColor ? 'ml' : '';
    return '<b class="' + (wa ? wcls : (wb ? lcls : '')) + '">' + a + '</b>:' +
      '<b class="' + (wb ? wcls : (wa ? lcls : '')) + '">' + b + '</b>';
  }
  function mapsDetail(m, st) {
    if (!m.maps || !m.maps.length || m.status !== 'done') return '';
    var parts = m.maps.map(function (p) { return scoreHTML(p[0], p[1]); }).join(' · ');
    var rs = FT.roundScores(m);
    return '<div class="mapdetail">盘分 ' + parts + ' → 大分 ' + scoreHTML(m.sa, m.sb) +
      (m.handicap ? '<span class="dim">（' + handiWho(st, m) + '让 1 起步）</span>' : '') +
      '<span class="dim">（盘分合计 ' + scoreHTML(rs[0], rs[1]) + '）</span></div>';
  }

  /* ---------- 比分录入弹窗（Challonge 风格：原始比分 / 每盘明细 + 确认胜者） ---------- */
  function isElimType(st) {
    if (st && st.type === 'crossover') {
      // 按当前录分场次分段：阶段二（淘汰）按淘汰口径，阶段一（循环/瑞士）按循环口径
      var cm = scoreDraft && scoreDraft.mid ? FT.findMatch(st, scoreDraft.mid) : null;
      return !!cm && !FT.isP1Match(cm);
    }
    // quad（四败）补入：让分特权（qfNRule='advantage'）后平局须按淘汰赛口径拒绝 + 禁平药丸（2026-12-15）
    return st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad' || st.type === 'ladder' || st.type === 'king';
  }

  function openScore(mid, tab) {
    var st = CS;
    if (!st) return;
    var m = FT.findMatch(st, mid);
    if (!m || (m.status !== 'ready' && m.status !== 'done')) { toast('该场对阵尚未确定', false); return; }
    if (typeof Store.isRecorder === 'function' && Store.isRecorder() &&
      typeof LiveShare !== 'undefined' && LiveShare.collabInfo().on) {
      var okBtn = $('modalOk');
      if (okBtn) okBtn.disabled = true;
      LiveShare.sendCmd('lock', { mid: mid, actor: LiveShare.collabInfo().name }).then(function (r) {
        if (!scoreDraft || scoreDraft.mid !== mid) {
          LiveShare.sendCmd('unlock', { mid: mid });
          return;
        }
        if (r && r.ok) {
          collabLockMid = mid;
          if (okBtn && !$('modalMask').hidden) okBtn.disabled = false;
        } else {
          toast('该场正由「' + ((r && r.holder) || '其他录分员') + '」录分，暂不可提交', false);
        }
      });
    }
    scoreDraft = {
      mid: mid,
      tab: tab === 'maps' ? 'maps' : 'raw',
      a: sideDisp(st, m, 1),
      b: sideDisp(st, m, 2),
      ord: boxSides(st, m), // 显示侧序（与方框/报告框一致）；a/b、rawA/rawB 仍是数据侧
      handicap: m.handicap || 0, // 让分场：录入按原始盘分，提交时并入大分（m.handicap 仅作标记）
      rawA: m.status === 'done' && m.sa != null ? String(m.sa - (m.handicap || 0))
        : (m.handicap ? String(m.handicap) : ''), // 未开打 → 预填让分初值 1:0
      rawB: m.status === 'done' && m.sb != null ? String(m.sb) : (m.handicap ? '0' : ''),
      maps: (m.maps && m.maps.length)
        ? m.maps.map(function (p) { return [String(p[0]), String(p[1])]; })
        : (function () {
            var cols = defaultMapCols(st), out = [];
            for (var i = 0; i < cols; i++) out.push(['', '']);
            return out;
          })()
    };
    openModal(scoreTitle(), scoreBody(), scoreSubmit, '提交得分');
    // 比分弹窗按全局偏好加宽（V1.0.0.52：大屏下每盘明细更多组一屏看全）
    var sbox = document.querySelector('#modalMask .modal');
    if (sbox) sbox.style.width = Math.round(460 * (uiPrefs.scoreSize || 100) / 100) + 'px';
  }

  function scoreTitle() {
    var d = scoreDraft;
    var fl = d.ord && d.ord[0] === 2; // 显示序翻转：弹窗首位 = 方框上行侧
    return esc(fl ? d.b : d.a) + ' <span class="sc-vs">VS</span> ' + esc(fl ? d.a : d.b) +
      ' <span class="dim">· ' + esc(fmtLabel(CS)) + '</span>';
  }

  /* 当前录入态推导的大分结果：{sa, sb} 或 null（信息不足）
   * 留空的一边自动按 0 处理 */
  function scoreDerived() {
    var d = scoreDraft;
    if (d.tab === 'maps') {
      var wa = 0, wb = 0, filled = 0;
      d.maps.forEach(function (p) {
        if (String(p[0]).trim() === '' && String(p[1]).trim() === '') return;
        filled++;
        var a = parseInt(p[0], 10) || 0, b = parseInt(p[1], 10) || 0;
        if (a > b) wa++; else if (b > a) wb++;
      });
      if (!filled) return null;
      return { sa: wa + (d.handicap || 0), sb: wb, filled: filled }; // 让分并入大分
    }
    var ha = String(d.rawA).trim(), hb = String(d.rawB).trim();
    if (ha === '' && hb === '') return null;
    var a2 = ha === '' ? 0 : (/^\d+$/.test(ha) ? parseInt(ha, 10) : NaN);
    var b2 = hb === '' ? 0 : (/^\d+$/.test(hb) ? parseInt(hb, 10) : NaN);
    if (isNaN(a2) || isNaN(b2)) return null;
    return { sa: a2 + (d.handicap || 0), sb: b2, filled: 1 }; // 让分并入大分
  }

  /* 显示序判定（与 scoreBody dside 同源）：ord[0]===2 → 显示首位 = 方框上行侧 = 数据侧 b */
  function dispFlip() { return !!(scoreDraft && scoreDraft.ord && scoreDraft.ord[0] === 2); }
  /* 数据侧数值对 [sa,sb] → 显示序 [上/左, 下/右]；未翻转时逐字节等于原顺序 */
  function dispOrder(x, y) { return dispFlip() ? [y, x] : [x, y]; }

  function scoreHint(der) {
    var elim = isElimType(CS);
    var main;
    if (!der) main = '填写比分后自动判定';
    else {
      var p = dispOrder(der.sa, der.sb); // 显示序：上/左先行（display≠data 翻转场不再按数据侧错位）
      main = p[0] === p[1] ? '当前大分平局' : '当前大分 ' + p[0] + ':' + p[1]; // V1.0.3.72 队伍序 → 显示序
    }
    var h = (scoreDraft && scoreDraft.handicap) || 0;
    // 让分提示主体按赛制：quad 链三主体都可能让分（F1 二败组 / F2 一败组 / F3 胜者组决赛胜者）
    var hWho = (CS && CS.type === 'quad') ? '第 1 侧（擂主）已让 ' + h + ' 大分' : '胜者组冠军已让 1 大分';
    return main + (elim ? '；淘汰赛不可平局' : '') + (h ? '；' + hWho + '（显示比分含让分，填原始盘分即可）' : '');
  }

  function scoreBody() {
    var d = scoreDraft;
    var st = CS;
    var elim = isElimType(st);
    var der = scoreDerived();
    var derP = der ? dispOrder(der.sa, der.sb) : null; // 大分提示按显示序（与行序一致）
    /* 显示侧序（boxSides）：弹窗行序与方框一致 —— 首行/左侧 = 方框上行侧；
     * 输入仍按数据侧绑定（data-raw / data-mapside → rawA/rawB → sa/sb），提交不随显示序变化 */
    var fl = d.ord && d.ord[0] === 2;
    var vert = uiPrefs.scoreLayout === 'vertical'; // 报告分数排版：竖向 = 每组一行（左列=方框上行侧、右列=下行侧）
    function dside(i) { var ds = fl ? 1 - i : i; return { ds: ds, nm: ds === 0 ? d.a : d.b }; }
    var main;
    if (d.tab === 'maps') {
      if (vert) {
        /* 竖向样式：表头两列 = 显示侧序（左=方框上行、右=下行）；每盘一组独占一行。
         * data-mapside 仍绑数据侧（dside(i).ds），翻场时左列可能是数据侧1 → 提交不随视觉翻转。 */
        var vT = dside(0), vB = dside(1);
        var vRows = d.maps.map(function (p, k) {
          return '<div class="scv-row">' +
            '<input class="scinp" data-mapi="' + k + '" data-mapside="' + vT.ds + '" value="' + esc(p[vT.ds]) + '" aria-label="第' + (k + 1) + '组' + esc(vT.nm) + '比分">' +
            '<span class="scv-g">第 ' + (k + 1) + ' 组</span>' +
            '<input class="scinp" data-mapi="' + k + '" data-mapside="' + vB.ds + '" value="' + esc(p[vB.ds]) + '" aria-label="第' + (k + 1) + '组' + esc(vB.nm) + '比分">' +
            '</div>';
        }).join('');
        main = '<div class="scv">' +
          '<div class="scv-head"><span class="scv-team">' + esc(vT.nm) + '</span><span class="scv-vs">VS</span><span class="scv-team">' + esc(vB.nm) + '</span></div>' +
          vRows + '</div>' +
          '<div class="scmap-acts">' +
          '<button class="btn-mini" data-act="sc-col" data-dir="1">＋ 加一组</button>' +
          '<button class="btn-mini" data-act="sc-col" data-dir="-1" ' + (d.maps.length <= 1 ? 'disabled' : '') + '>－ 减一组</button>' +
          '<span class="hint-inline">大分 = 赢组数' + (derP ? ' → ' + derP[0] + ':' + derP[1] : '') +
          '；盘分合计进入同分规则</span></div>';
      } else {
        var head = d.maps.map(function (p, i) { return '<th>第 ' + (i + 1) + ' 组</th>'; }).join('');
        var rowOf = function (i) {
          var sd = dside(i);
          var cells = d.maps.map(function (p, k) {
            return '<td><input class="scinp" data-mapi="' + k + '" data-mapside="' + sd.ds + '" value="' + esc(p[sd.ds]) + '" aria-label="第' + (k + 1) + '组' + esc(sd.nm) + '比分"></td>';
          }).join('');
          return '<tr><td class="scg-name">' + esc(sd.nm) + '</td>' + cells + '<td class="scg-act"></td></tr>';
        };
        main = '<div class="scgrid-wrap"><table class="scgrid">' +
          '<thead><tr><th class="scg-name">选手</th>' + head + '<th class="scg-act"></th></tr></thead>' +
          '<tbody>' + rowOf(0) + rowOf(1) +
          '</tbody></table></div>' +
          '<div class="scmap-acts">' +
          '<button class="btn-mini" data-act="sc-col" data-dir="1">＋ 加一组</button>' +
          '<button class="btn-mini" data-act="sc-col" data-dir="-1" ' + (d.maps.length <= 1 ? 'disabled' : '') + '>－ 减一组</button>' +
          '<span class="hint-inline">大分 = 赢组数' + (derP ? ' → ' + derP[0] + ':' + derP[1] : '') +
          '；盘分合计进入同分规则</span></div>';
      }
    } else {
      var sOf = function (i) {
        var sd = dside(i);
        return '<div class="scraw-side"><span class="scname">' + esc(sd.nm) + '</span>' +
          '<input class="inp scnum" data-raw="' + sd.ds + '" type="number" min="0" max="99" value="' + esc(sd.ds === 0 ? d.rawA : d.rawB) + '" aria-label="' + esc(sd.nm) + '比分"></div>';
      };
      /* 竖向：两个队伍比分卡上下排列（上=方框上行侧）；横向保持原并排 */
      main = '<div class="scraw' + (vert ? ' vert' : '') + '">' + sOf(0) +
        '<span class="sc-colon' + (vert ? ' scv-vs' : '') + '">' + (vert ? 'VS' : ':') + '</span>' + sOf(1) + '</div>';
    }
    // 确认胜者（推导高亮；原始比分模式下可点击快速定胜负）——药丸顺序随显示侧序
    var iT = dside(0), iB = dside(1);
    var wa = der && (iT.ds === 0 ? der.sa > der.sb : der.sb > der.sa);
    var wb = der && (iB.ds === 0 ? der.sa > der.sb : der.sb > der.sa);
    var draw = der && der.sa === der.sb;
    var interactive = d.tab === 'raw';
    var win = '<div class="scwin"><div class="scwin-title">确认胜者</div><div class="scpills">' +
      '<button class="scpill' + (wa ? ' on' : '') + '" data-act="sc-win" data-w="' + iT.ds + '"' + (interactive ? '' : ' disabled') + '>' + esc(iT.nm) + '</button>' +
      '<button class="scpill' + (draw ? ' on' : '') + '" data-act="sc-win" data-w="d"' +
      (interactive && !elim ? '' : ' disabled') + '>-- 平 --</button>' +
      '<button class="scpill' + (wb ? ' on' : '') + '" data-act="sc-win" data-w="' + iB.ds + '"' + (interactive ? '' : ' disabled') + '>' + esc(iB.nm) + '</button>' +
      '</div>' +
      '<div class="scwin-hint">' + scoreHint(der) + '</div></div>';
    var tabs = '<div class="sctabs">' +
      '<button class="sctab' + (d.tab === 'raw' ? ' on' : '') + '" data-act="sc-tab" data-tab="raw">原始比分</button>' +
      '<button class="sctab' + (d.tab === 'maps' ? ' on' : '') + '" data-act="sc-tab" data-tab="maps">每盘明细</button>' +
      '</div>';
    return tabs + main + win +
      '<div class="scfoot"><button class="btn-mini" data-act="sc-swap" title="对调双方比分（不交换队伍位置）">⇄ 对调比分</button></div>';
  }

  function refreshScore() {
    var el = $('modalBody');
    if (el && scoreDraft) el.innerHTML = scoreBody();
  }

  /* 输入过程中的局部更新：不重渲染（保持焦点），只刷新提示与胜者条 */
  function updateScoreLive() {
    var body = $('modalBody');
    if (!body || !scoreDraft) return;
    var der = scoreDerived();
    var hint = body.querySelector('.scwin-hint');
    if (hint) hint.textContent = scoreHint(der);
    var pills = body.querySelectorAll('.scpill');
    if (pills.length === 3) {
      // 药丸按 DOM=显示序排列 → 按该药丸所绑数据侧换算胜负（display≠data 翻转场不再按数据侧硬排）
      var fl = dispFlip();
      var on0 = !!der && (fl ? der.sb > der.sa : der.sa > der.sb); // 显示首位药丸
      var onD = !!der && der.sa === der.sb;
      var on1 = !!der && (fl ? der.sa > der.sb : der.sb > der.sa); // 显示末位药丸
      pills[0].classList.toggle('on', on0);
      pills[1].classList.toggle('on', onD);
      pills[2].classList.toggle('on', on1);
    }
    var mapHint = body.querySelector('.scmap-acts .hint-inline');
    if (mapHint) {
      var mp = der ? dispOrder(der.sa, der.sb) : null;
      mapHint.innerHTML = '大分 = 赢组数' + (mp ? ' → ' + mp[0] + ':' + mp[1] : '') +
        '；盘分合计进入同分规则';
    }
    var addBtn = body.querySelector('[data-act="sc-col"][data-dir="-1"]');
    if (addBtn) addBtn.disabled = scoreDraft.maps.length <= 1;
  }

  /* 提交（含「改比分」的确认流程）；返回 false 保持弹窗 */
  function scoreSubmit() {
    var d = scoreDraft;
    if (!d) return;
    var st = CS;
    if (!st) return;
    // 从弹窗 DOM 同步最新输入（程序化赋值不触发 change）
    var body = $('modalBody');
    if (d.tab === 'raw') {
      // 按 data-raw 绑定数据侧（显示序可翻转，DOM 位置 ≠ 数据侧；提交恒按原数据 sa/sb）
      var rins = body.querySelectorAll('.scnum');
      Array.prototype.forEach.call(rins, function (inp) {
        var rs = inp.getAttribute('data-raw');
        if (rs === '0') d.rawA = inp.value;
        else if (rs === '1') d.rawB = inp.value;
      });
    } else {
      Array.prototype.forEach.call(body.querySelectorAll('.scinp[data-mapi]'), function (cell) {
        var mi = parseInt(cell.getAttribute('data-mapi'), 10);
        var mside = parseInt(cell.getAttribute('data-mapside'), 10);
        if (d.maps[mi]) d.maps[mi][mside] = cell.value;
      });
    }
    var der = scoreDerived();
    if (!der) {
      toast(d.tab === 'maps' ? '至少填写一组比分' : '请至少填写一边比分（留空按 0 处理）', false);
      return false;
    }
    if (isElimType(st) && der.sa === der.sb) {
      toast('淘汰赛的大分必须分出胜负', false);
      return false;
    }
    if (d.tab === 'maps') {
      var filled = d.maps.filter(function (p) {
        return String(p[0]).trim() !== '' || String(p[1]).trim() !== '';
      });
      // 只填一边 → 另一边自动按 0
      var norm = filled.map(function (p) {
        return [String(p[0]).trim() === '' ? '0' : String(p[0]).trim(),
                String(p[1]).trim() === '' ? '0' : String(p[1]).trim()];
      });
      return doScoreSubmit(d.mid, der.sa, der.sb, norm);
    }
    return doScoreSubmit(d.mid, der.sa, der.sb, null);
  }

  /* 快速录分（V1.0.3.72）：提交后自动打开同阶段下一场可录比赛（按赛程顺序） */
  function fastNextScore() {
    try {
      if (!uiPrefs.fastScore || !CS) return;
      if (!$('modalMask').hidden) return; // 还有弹窗（如确认框）→ 不打扰
      var nx = null;
      (CS.matches || []).forEach(function (m) { if (!nx && m.status === 'ready') nx = m; });
      if (nx) openScore(nx.id);
    } catch (e) { /* 自动跳转失败不影响已录入结果 */ }
  }

  /* 录分键盘流（V1.0.4.79）：方向键在比分框间移动——不自动跳框（兼容两位数）；Tab 为浏览器原生 */
  function moveScoreFocus(dir) {
    var ins = document.querySelectorAll('#modalBody .scnum, #modalBody .scinp');
    if (!ins.length) return;
    var cur = document.activeElement;
    var mapi = cur && cur.getAttribute ? cur.getAttribute('data-mapi') : null;
    var side = cur && cur.getAttribute ? cur.getAttribute('data-mapside') : null;
    var target = null;
    if (mapi != null && side != null) {
      var g = Number(mapi), sd = Number(side);
      var flK = dispFlip();
      var di = flK ? 1 - sd : sd; // 该输入在「显示侧序」里的位置：0=方框上行/左列，1=下行/右列
      var vertK = uiPrefs.scoreLayout === 'vertical';
      var ng = g, ni = di;
      if (vertK) {
        // 竖向：行=第几组（上下），列=双方（左右）→ 左右换边、上下换组
        if (dir === 'left') ni--; else if (dir === 'right') ni++;
        else if (dir === 'up') ng--; else if (dir === 'down') ng++;
      } else {
        // 横向：行=双方（上下），列=第几组（左右）→ 左右换组、上下换边
        if (dir === 'left') ng--; else if (dir === 'right') ng++;
        else if (dir === 'up') ni--; else if (dir === 'down') ni++;
      }
      // 目标输入按显示侧序定位，再换回它绑定的数据侧（翻场时左右/上下列是反的，不能按 data 侧硬加减）
      var nsd = flK ? 1 - ni : ni;
      if (ng >= 0 && ng < scoreDraft.maps.length && ni >= 0 && ni <= 1) {
        for (var i = 0; i < ins.length; i++) {
          if (Number(ins[i].getAttribute('data-mapi')) === ng &&
            Number(ins[i].getAttribute('data-mapside')) === nsd) { target = ins[i]; break; }
        }
      }
    } else {
      var idx = -1;
      for (var j = 0; j < ins.length; j++) if (ins[j] === cur) idx = j;
      if (idx >= 0) {
        var ni = (dir === 'left' || dir === 'up') ? idx - 1 : idx + 1;
        if (ni >= 0 && ni < ins.length) target = ins[ni];
      }
    }
    if (target) {
      target.focus();
      if (target.select) target.select();
    }
  }

  function submitViaCollab(mid, sa, sb, maps) {
    var info = LiveShare.collabInfo(), t = CT, st = CS;
    if (!info.on) { toast('协作录分已关闭，请刷新页面', false); return; }
    if (collabLockMid !== mid) { toast('未取得该场录分锁，请重新打开比分弹窗', false); return; }
    LiveShare.sendCmd('cmd', {
      tId: t.id, stId: st.id, mid: mid, sa: sa, sb: sb, maps: maps,
      actor: info.name, baseRev: (Store.raw() && Store.raw().rev) || 0
    }).then(function (r) {
      if (r && r.ok) {
        collabLockMid = '';
        closeModal();
        render();
        toast('已提交给房主，等待同步');
      } else {
        var e0 = r && r.err;
        toast('录分失败：' + (e0 === 'noLock' || e0 === 'locked' ? '该场已被别的录分员锁定' :
          e0 === 'stale' ? '赛况已更新，请等待同步后重试' : (e0 || '连接中断')), false);
      }
    });
  }

  function doScoreSubmit(mid, sa, sb, maps) {
    var st = CS, t = CT;
    var m = FT.findMatch(st, mid);
    if (!m) return;
    var finish = function () {
      if (typeof Store.isRecorder === 'function' && Store.isRecorder() &&
        typeof LiveShare !== 'undefined' && LiveShare.collabInfo().on) {
        submitViaCollab(mid, sa, sb, maps);
        return;
      }
      try {
        // 撤销栈（V1.0.28.264，原 V1.0.4.79 单笔快照）：录分前整阶段赛程+状态，最多留 10 笔供连撤
        var snapNew = {
          tid: t.id, sid: st.id, status: st.status,
          matches: JSON.parse(JSON.stringify(st.matches))
        };
        // 跨阶段不串栈：在别的阶段录分即清空旧栈（沿用现状 tid/sid 隔离风格）
        if (snapStack.length && (snapStack[snapStack.length - 1].tid !== snapNew.tid ||
          snapStack[snapStack.length - 1].sid !== snapNew.sid)) snapStack = [];
        snapStack.push(snapNew);
        if (snapStack.length > SNAP_MAX) snapStack.shift(); // 上限 10 笔防膨胀
        if (maps && m.handicap) {
          // 让分场（总决赛 1:0 起步）：大分 = 赢组数 + 让分；盘分明细原样保留为原始盘分
          var okM = maps.every(function (p) { return /^\d+$/.test(String(p[0])) && /^\d+$/.test(String(p[1])); });
          if (!okM) throw new Error('每盘比分必须是非负整数');
          var mwA = 0, mwB = 0;
          maps.forEach(function (p) {
            var a = parseInt(p[0], 10) || 0, b = parseInt(p[1], 10) || 0;
            if (a > b) mwA++; else if (b > a) mwB++;
          });
          Stage.submit(t, st, mid, String(mwA + m.handicap), String(mwB));
          m.maps = maps.map(function (p) { return [parseInt(p[0], 10), parseInt(p[1], 10)]; });
        } else if (maps) Stage.submitMaps(t, st, mid, maps);
        else Stage.submit(t, st, mid, String(sa), String(sb));
        scoreDraft = null;
        save(); render();
        toast('已记录比分 ' + sa + ':' + sb + (maps ? '（含每盘明细）' : ''));
        if (uiPrefs.fastScore) setTimeout(fastNextScore, 0); // 快速录分（V1.0.3.72）：延时避开本次弹窗关闭
      } catch (e) { toast(e.message, false); }
    };
    if (m.status === 'done') {
      var oldW = FT.winnerOf(m);
      var newW = sa > sb ? m.t1 : (sa < sb ? m.t2 : null);
      var willChange = !newW || newW !== oldW;
      var swissBack = (st.type === 'swiss' || st.type === 'swissko') && Stage.hasLostResults(st, m.round, m.group);
      var elimDown = isElimType(st) && willChange && hasDownResults(st, mid);
      if (swissBack || elimDown) {
        var msg = swissBack
          ? '该轮之后已录入的比分将被清空并重新配对，确定？'
          : '胜者变化将清空受影响的下游比分，确定？';
        openModal('修改比赛结果', '<p class="confirm-msg">' + esc(msg) + '</p>', function () {
          finish();
        }, '继续');
        return false; // 保持弹窗，显示确认
      }
    }
    finish();
  }


  /* ---------- 比赛编号（FT.matchNumbers 动态算，不落库；全局开关 + 每阶段覆盖） ---------- */
  var _noCache = { st: null, arr: null, sig: '', map: null };
  function stageNoOn(st) {
    var v = st && st.config ? st.config.showNo : undefined;
    if (v === 0 || v === '0' || v === false) return false;
    if (v === 1 || v === '1' || v === true) return true;
    return !!uiPrefs.showNo;
  }
  function stageNoMap(st) {
    st = (st && st._noSrc) || st; // 回看/子集渲染沿原阶段算编号，编号不因隐藏场次而漂移
    if (!st || !st.matches || typeof FT === 'undefined' || !FT.matchNumbers) return null;
    var nd = 0, nr = 0, ns = 0;
    for (var i = 0; i < st.matches.length; i++) {
      var s = st.matches[i].status;
      if (s === 'done') nd++; else if (s === 'ready') nr++; else if (s === 'skipped') ns++;
    }
    var sig = (st.type || '') + '|' + st.matches.length + '|' + nd + '|' + nr + '|' + ns;
    if (_noCache.st === st && _noCache.arr === st.matches && _noCache.sig === sig) return _noCache.map;
    var map = null;
    try { map = FT.matchNumbers(st).byMid; } catch (e) { map = null; }
    _noCache = { st: st, arr: st.matches, sig: sig, map: map };
    return map;
  }
  function matchNoHTML(st, m) {
    if (!stageNoOn(st)) return '';
    var map = stageNoMap(st);
    if (!map || map[m.id] == null) return '';
    return '<span class="mno" title="比赛编号（每组独立计算）">#' + map[m.id] + '</span>';
  }

  /* ---------- 轮次列表（循环 / 瑞士） ---------- */
  function roundBlock(t, st, r, matches, extraHead, hideHead) {
    var rows = matches.map(function (m) {
      var detail = m.status === 'done' ? mapsDetail(m, st) : '';
      return '<div class="mstack"><div class="mrowwrap">' + mrow(t, st, m) + '</div>' + detail + '</div>';
    }).join('');
    var sub = '';
    if (st.type === 'swiss' || st.type === 'swissko') {
      // 分组瑞士轮各组进度不同 → 按「该轮还有待打比赛」判定当前轮（V0.37.41）
      var live = matches.some(function (m) { return m.status === 'ready' || m.status === 'pending'; });
      if (live && st.status !== 'done') sub = '<span class="badge run">当前轮</span>';
    }
    // 单轮视图（分组）：gtitle 已含组别与轮次，隐藏内层轮次头更紧凑
    var head = hideHead ? '' :
      '<div class="roundhead">第 ' + (r + 1) + ' 轮' + (extraHead || '') +
      ' <span class="dim">· ' + esc(fmtLabel(st)) + '</span>' + sub + '</div>';
    return '<div class="roundblock' + (hideHead ? ' nohead' : '') + '">' + head + rows + '</div>';
  }

  /* ---------- 本轮战报（V1.0.4.79）：选定/进行中轮的比分 → 文本，一键发群 ---------- */
  function buildReport(t, st) {
    var keys = [];
    st.matches.forEach(function (m) { if (keys.indexOf(m.round) < 0) keys.push(m.round); });
    if (!keys.length) return null;
    keys.sort(function (a, b) { return a - b; });
    var R;
    if (viewRound != null) {
      R = viewRound;
    } else {
      var live = -1;
      st.matches.forEach(function (m) {
        if (live < 0 && (m.status === 'ready' || m.status === 'pending')) live = m.round;
      });
      R = live >= 0 ? live : keys[keys.length - 1];
    }
    var ms = st.matches.filter(function (m) { return m.round === R; });
    if (!ms.length) return null;
    var nameOf = function (tid) { var tm = tid ? findTeam(t, tid) : null; return tm ? tm.name : '待定'; };
    var oneLine = function (m) {
      if (m.status === 'bye') return nameOf(m.t1 || m.t2) + '（轮空）';
      if (m.status !== 'done') return nameOf(m.t1) + ' vs ' + nameOf(m.t2) + '（待打）';
      return nameOf(m.t1) + ' ' + m.sa + ':' + m.sb + ' ' + nameOf(m.t2);
    };
    var LTR = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var body;
    if (isGroupedStage(st) && st.groups && st.groups.length > 1) {
      body = st.groups.map(function (g, gi) {
        var gm = ms.filter(function (m) { return m.group === gi; });
        if (!gm.length) return '';
        return LTR[gi] + '组：' + gm.map(oneLine).join(' ｜ ');
      }).filter(Boolean).join('\n');
    } else {
      body = ms.map(oneLine).join(' ｜ ');
    }
    return (t.name ? t.name + ' · ' : '') + st.name + ' · 第 ' + (R + 1) + ' 轮战报\n' + body;
  }
  function fallbackCopy(txt, label) {
    try {
      var ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(ta);
      toast(ok ? '已复制' + (label || '本轮战报') : '复制失败，请手动选择文本', !!ok);
    } catch (e) { toast('复制失败：' + e.message, false); }
  }
  function copyText(txt, label) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () {
          toast('已复制' + (label || '本轮战报'));
        }, function () { fallbackCopy(txt, label); });
        return;
      }
    } catch (e) { /* 落到 fallback */ }
    fallbackCopy(txt, label);
  }

  /* ================= 赛后战报（阶段级 / 赛事级）+ 冠军之路（只读展示） =================
   * 纯计算 + 文案拼接：不改任何排名/配对/比分；入口 = 赛事页 / 阶段页「⋯ 更多」二级菜单。
   * 爆冷阈值写死 UPSET_GAP（种子差 ≥4，如 5 号种子掀翻 1 号种子），不进设置。 */
  var UPSET_GAP = 4;
  var roadTid = null; // 冠军之路当前选中队伍（重开弹窗保持）
  function repSeed(t, tid) {
    for (var i = 0; i < t.teams.length; i++) if (t.teams[i].id === tid) return t.teams[i].seed || (i + 1);
    return 99;
  }
  function repName(t, tid) {
    var tm = findTeam(t, tid);
    return tm ? tm.name : '待定';
  }
  function repDone(st) {
    return ((st && st.matches) || []).filter(function (m) {
      return m.status === 'done' && m.sa != null && m.sb != null;
    });
  }
  function tourMoreAvail(t) {
    return !!t && t.stages.some(function (s) { return repDone(s).length > 0; });
  }
  /* 焦点战：分差最小 / 最悬殊（大分口径 = sa/sb 大分，FT3 即 3:x） */
  function repFocus(done) {
    var close = null, wide = null;
    done.forEach(function (m) {
      var d = Math.abs(m.sa - m.sb);
      if (!close || d < Math.abs(close.sa - close.sb)) close = m;
      if (!wide || d > Math.abs(wide.sa - wide.sb)) wide = m;
    });
    return { close: close, wide: wide };
  }
  /* 爆冷：低种子（序号大）赢高种子且种子差 ≥ UPSET_GAP */
  function repUpsets(t, matches) {
    var out = [];
    matches.forEach(function (m) {
      var w = FT.winnerOf(m);
      if (!w) return;
      var l = m.t1 === w ? m.t2 : m.t1;
      if (!l) return;
      var sw = repSeed(t, w), so = repSeed(t, l);
      if (sw > so && sw - so >= UPSET_GAP) {
        out.push({ w: w, l: l, gap: sw - so, sf: w === m.t1 ? m.sa : m.sb, sl: w === m.t1 ? m.sb : m.sa, m: m });
      }
    });
    return out;
  }
  /* 全胜 / 全负（阶段口径，仅计完赛场次） */
  function repDeciders(st) {
    var rec = {};
    repDone(st).forEach(function (m) {
      if (!rec[m.t1]) rec[m.t1] = { w: 0, l: 0, d: 0 };
      if (!rec[m.t2]) rec[m.t2] = { w: 0, l: 0, d: 0 };
      var w = FT.winnerOf(m);
      if (!w) { rec[m.t1].d++; rec[m.t2].d++; return; }
      var l = m.t1 === w ? m.t2 : m.t1;
      rec[w].w++; rec[l].l++;
    });
    return rec;
  }
  /* 最长连胜（按轮次推进：阶段序 → 阶段内轮次序） */
  function repStreak(stages) {
    var streak = {}, best = { n: 0, tid: null };
    (stages || []).forEach(function (st) {
      repDone(st).slice().sort(function (a, b) { return a.round - b.round; }).forEach(function (m) {
        var w = FT.winnerOf(m);
        if (!w) return;
        var l = m.t1 === w ? m.t2 : m.t1;
        streak[w] = (streak[w] || 0) + 1;
        if (l) streak[l] = 0;
        if (streak[w] > best.n) best = { n: streak[w], tid: w };
      });
    });
    return best;
  }
  function repUpsetLine(t, u, prefix) {
    return '· ' + (prefix ? prefix + '：' : '') + repName(t, u.w) + '（' + repSeed(t, u.w) + ' 号种子）' +
      u.sf + ':' + u.sl + ' 击败 ' + repName(t, u.l) + '（' + repSeed(t, u.l) + ' 号种子）' +
      '——爆冷（种子差 ' + u.gap + ' ≥' + UPSET_GAP + '）';
  }
  /* 交叉淘汰 · 第一阶段分组榜（组内行序；单池 = [单行]）：六档着色 / 战报分桶 / 爆冷指数
     的阶段一名称空间与第一阶段榜同源（crossP1 虚拟子阶段：rr/swiss/swisskoRows） */
  function crossoverP1Rows(st) {
    try {
      var p1 = FT.crossP1(st);
      var multi = p1.groups && p1.groups.length > 1;
      if (p1.type === 'swissko') return multi
        ? p1.groups.map(function (g, gi) { return FT.swisskoRows(p1, gi); }) : [FT.swisskoRows(p1)];
      if (p1.type === 'swiss') return multi
        ? p1.groups.map(function (g, gi) { return FT.swissRows(p1, gi); }) : [FT.swissRows(p1, null)];
      var rrU = FT.rrRows(p1);
      return rrU && rrU.length ? rrU : null;
    } catch (e) { return null; }
  }
  /* 晋级 / 淘汰分桶（与榜单着色同源：qualInfo + teamTint；无切线阶段回落完全排名） */
  function repBuckets(t, st) {
    var qi = null;
    try { qi = qualInfo(t, st); } catch (e) { qi = null; }
    var pl = [];
    try { pl = FT.placements(st) || []; } catch (e2) { pl = []; }
    var b = { qual: [], out: [], bye: [], playin: [], lb: [], un: [], pl: pl };
    var kOf = { 'ql-qual': 'qual', 'ql-out': 'out', 'ql-bye': 'bye', 'ql-playin': 'playin', 'ql-lb': 'lb' };
    if (st.type === 'crossover') {
      // 阶段一未出线队：不在阶段二淘汰序（placements）内，按第一阶段名次序补入（恒红淘汰口径）
      var fieldB = FT.crossHasP2(st) ? FT.crossP2(st).teamIds : FT.crossField(st);
      var rowsB = crossoverP1Rows(st) || [];
      rowsB.forEach(function (rB) {
        (rB || []).forEach(function (x) {
          if (fieldB.indexOf(x.tid) < 0 && pl.indexOf(x.tid) < 0) pl.push(x.tid);
        });
      });
    }
    pl.forEach(function (tid) {
      var tn = '';
      try { tn = qi && st.status === 'done' ? teamTint(qi, st, tid) : ''; } catch (e3) { tn = ''; }
      var k = kOf[tn];
      if (k) b[k].push(repName(t, tid)); else b.un.push(repName(t, tid));
    });
    return b;
  }
  /* ---------- 阶段战报（阶段级粒度） ---------- */
  function buildStageReport(t, st) {
    if (!t || !st) return '';
    var done = repDone(st);
    var L = [];
    L.push(' 阶段战报 · ' + t.name + ' · ' + st.name + '（' +
      (st.status === 'done' ? '已结束' : st.status === 'active' ? '进行中' : '未开始') + '）');
    if (!done.length) { L.push('（暂无完赛场次，暂无可播报内容）'); return L.join('\n'); }
    var f = repFocus(done);
    L.push('一、焦点战（大分口径）');
    if (f.close) L.push('· 最焦灼：' + repName(t, f.close.t1) + ' ' + f.close.sa + ':' + f.close.sb + ' ' +
      repName(t, f.close.t2) + '（大分差 ' + Math.abs(f.close.sa - f.close.sb) + '）');
    if (f.wide && f.wide !== f.close) L.push('· 最悬殊：' + repName(t, f.wide.t1) + ' ' + f.wide.sa + ':' + f.wide.sb + ' ' +
      repName(t, f.wide.t2) + '（大分差 ' + Math.abs(f.wide.sa - f.wide.sb) + '）');
    L.push('二、爆冷警示（种子差 ≥' + UPSET_GAP + '）');
    var ups = repUpsets(t, done);
    if (ups.length) ups.forEach(function (u) { L.push(repUpsetLine(t, u, '')); });
    else L.push('· 无达到种子差 ' + UPSET_GAP + ' 的爆冷场次');
    L.push('三、晋级 / 淘汰确认');
    if (st.status !== 'done') {
      L.push('· 阶段尚未结束，暂无晋级、淘汰确认');
    } else {
      var b = repBuckets(t, st);
      if (b.qual.length) L.push('· 晋级：' + b.qual.join('、'));
      if (b.bye.length) L.push('· 轮空晋级：' + b.bye.join('、'));
      if (b.playin.length) L.push('· 进入附加赛：' + b.playin.join('、'));
      if (b.lb.length) L.push('· 进入败者组：' + b.lb.join('、'));
      if (b.out.length) L.push('· 淘汰：' + b.out.join('、'));
      if (!b.qual.length && !b.out.length && b.un.length) L.push('· 完全排名：' + b.un.join('、'));
      var byes = (st.matches || []).filter(function (m) { return m.status === 'bye'; });
      if (byes.length) L.push('· 轮空：' + byes.map(function (m) { return repName(t, m.t1 || m.t2); }).join('、'));
      var tbs = (st.matches || []).filter(function (m) { return m.stage === 'tiebreak'; });
      if (tbs.length) L.push('· 同分加赛：' + tbs.length + ' 场');
    }
    var rec = repDeciders(st);
    L.push('四、关键数据');
    L.push('· 完赛 ' + done.length + ' 场 · 平局 ' +
      done.filter(function (m) { return m.sa === m.sb; }).length + ' 场');
    var allW = [], allL = [];
    Object.keys(rec).forEach(function (tid) {
      var r = rec[tid];
      if (r.w > 0 && r.l === 0 && r.d === 0) allW.push(repName(t, tid) + '（' + r.w + '胜0负）');
      else if (r.l > 0 && r.w === 0 && r.d === 0) allL.push(repName(t, tid) + '（0胜' + r.l + '负）');
    });
    if (allW.length) L.push('· 全胜：' + allW.join('、'));
    if (allL.length) L.push('· 全负：' + allL.join('、'));
    var best = repStreak([st]);
    if (best.tid) L.push('· 最长连胜：' + repName(t, best.tid) + '（按轮次连赢 ' + best.n + ' 场）');
    return L.join('\n');
  }
  /* ---------- 全赛事总战报（赛事级粒度） ---------- */
  function buildTourReport(t) {
    if (!t) return '';
    var L = [];
    L.push(' 全赛事战报 · ' + t.name);
    var stagesDone = t.stages.filter(function (s) { return s.status === 'done'; });
    var allDone = [];
    t.stages.forEach(function (s) {
      repDone(s).forEach(function (m) { allDone.push({ m: m, s: s }); });
    });
    var done = allDone.map(function (x) { return x.m; });
    if (!done.length) { L.push('（暂无完赛场次，暂无可播报内容）'); return L.join('\n'); }
    var snameOf = function (m) {
      for (var i = 0; i < allDone.length; i++) if (allDone[i].m === m) return allDone[i].s.name;
      return '';
    };
    var os = [];
    try { os = FT.overallStandings(t) || []; } catch (e) { os = []; }
    L.push('一、名次（' + (t.stages.length && stagesDone.length === t.stages.length ? '最终名次' : '当前进度') + '）');
    var medals = [' 冠军', ' 亚军', ' 季军'];
    if (os.length) {
      os.slice(0, 3).forEach(function (r, i) {
        L.push('· ' + medals[i] + '：' + repName(t, r.tid) + '（' + r.w + '胜' + r.l + '负' + (r.d ? r.d + '平' : '') + '）');
      });
    } else L.push('· 暂无排名数据');
    var f = repFocus(done);
    L.push('二、焦点战（大分口径，全赛事）');
    if (f.close) L.push('· 最焦灼：' + snameOf(f.close) + ' · ' + repName(t, f.close.t1) + ' ' +
      f.close.sa + ':' + f.close.sb + ' ' + repName(t, f.close.t2));
    if (f.wide && f.wide !== f.close) L.push('· 最悬殊：' + snameOf(f.wide) + ' · ' + repName(t, f.wide.t1) + ' ' +
      f.wide.sa + ':' + f.wide.sb + ' ' + repName(t, f.wide.t2));
    L.push('三、爆冷警示（种子差 ≥' + UPSET_GAP + '）');
    var ups = repUpsets(t, done);
    if (ups.length) ups.forEach(function (u) { L.push(repUpsetLine(t, u, snameOf(u.m))); });
    else L.push('· 全赛事无达到种子差 ' + UPSET_GAP + ' 的爆冷场次');
    L.push('四、各阶段晋级 / 淘汰确认');
    if (!stagesDone.length) L.push('· 尚无已结束阶段');
    stagesDone.forEach(function (s) {
      var b = repBuckets(t, s);
      if (b.qual.length || b.out.length) {
        L.push('· ' + s.name + '：晋级 ' + (b.qual.join('、') || '—') + '；淘汰 ' + (b.out.join('、') || '—'));
      } else if (b.pl.length) {
        L.push('· ' + s.name + '：完全排名 ' + b.pl.map(function (tid) { return repName(t, tid); }).join('、'));
      }
    });
    L.push('五、关键数据');
    var allW = [], allL = [];
    os.forEach(function (r) {
      if (r.w > 0 && r.l === 0 && !r.d) allW.push(repName(t, r.tid) + '（' + r.w + '胜0负）');
      else if (r.l > 0 && r.w === 0 && !r.d) allL.push(repName(t, r.tid) + '（0胜' + r.l + '负）');
    });
    if (allW.length) L.push('· 全胜：' + allW.join('、'));
    if (allL.length) L.push('· 全负：' + allL.join('、'));
    var best = repStreak(t.stages);
    if (best.tid) L.push('· 最长连胜：' + repName(t, best.tid) + '（按轮次连赢 ' + best.n + ' 场）');
    L.push('· 完赛 ' + done.length + ' 场 · ' + t.stages.length + ' 个阶段（' + stagesDone.length + ' 个已结束）');
    return L.join('\n');
  }
  /* ---------- 冠军之路（对手链路线图，只读） ---------- */
  function championRoad(t, tid) {
    if (!t || !findTeam(t, tid)) return { ok: false, name: '', items: [], rows: 0, rank: null };
    var items = [], rows = 0;
    var mySeed = repSeed(t, tid);
    t.stages.forEach(function (st) {
      var participated = (st.teamIds || []).indexOf(tid) >= 0;
      var ms = (st.matches || []).filter(function (m) {
        return (m.t1 === tid || m.t2 === tid) && (m.status === 'done' || m.status === 'bye');
      });
      if (!participated && !ms.length) return;
      ms.slice().sort(function (a, b) {
        // 交叉淘汰：阶段一场次在前、阶段二在后（两段 round 各自编号，直接比会串段）
        if (st.type === 'crossover') {
          var pA = FT.isP1Match(a) ? 0 : 1, pB = FT.isP1Match(b) ? 0 : 1;
          if (pA !== pB) return pA - pB;
        }
        return a.round - b.round;
      }).forEach(function (m) {
        rows++;
        if (m.status === 'bye') {
          items.push({ type: 'row', sname: st.name, round: m.round, bye: true, win: true, upset: false, oppName: '（轮空）', sf: '', sl: '' });
          return;
        }
        var opp = m.t1 === tid ? m.t2 : m.t1;
        var win = FT.winnerOf(m) === tid;
        var os = repSeed(t, opp);
        items.push({
          type: 'row', sname: st.name, round: m.round, bye: false,
          oppName: repName(t, opp),
          sf: m.t1 === tid ? m.sa : m.sb, sl: m.t1 === tid ? m.sb : m.sa,
          win: win, upset: win && (mySeed - os >= UPSET_GAP)
        });
      });
      if (st.status === 'done' && participated) {
        var tn = '';
        try {
          var qiR = qualInfo(t, st);
          tn = qiR ? teamTint(qiR, st, tid) : '';
        } catch (e) { tn = ''; }
        var nxtName = '';
        try {
          var ndR = Stage.nextNodeOf(t, st);
          if (ndR) nxtName = ndR.type === 'stage' ? ndR.st.name : (ndR.blk ? ndR.blk.name : '');
        } catch (e2) { nxtName = ''; }
        if (tn === 'ql-qual') items.push({ type: 'node', kind: 'adv', text: '晋级 →' + (nxtName ? '「' + nxtName + '」' : '下一阶段') });
        else if (tn === 'ql-bye') items.push({ type: 'node', kind: 'adv', text: '轮空晋级 →' + (nxtName ? '「' + nxtName + '」' : '下一阶段') });
        else if (tn === 'ql-playin') items.push({ type: 'node', kind: 'mid', text: '进入附加赛' });
        else if (tn === 'ql-lb') items.push({ type: 'node', kind: 'mid', text: '进入败者组' });
        else if (tn === 'ql-out') items.push({ type: 'node', kind: 'out', text: '淘汰于「' + st.name + '」' });
      }
    });
    var rank = null;
    try {
      var osAll = FT.overallStandings(t) || [];
      for (var iR2 = 0; iR2 < osAll.length; iR2++) if (osAll[iR2].tid === tid) { rank = osAll[iR2].rank; break; }
    } catch (e3) { rank = null; }
    if (rank != null) items.push({
      type: 'node', kind: 'final',
      icon: rank === 1 ? 'trophy' : '',
      text: rank === 1 ? '夺冠（总排名第 1）' : '最终名次：第 ' + rank + ' 名'
    });
    return { ok: true, name: findTeam(t, tid).name, items: items, rows: rows, rank: rank };
  }
  /* ---------- 二级菜单与弹窗（只读入口） ---------- */
  /* 导入/重置前自动本地快照留档（独立键，滚动保留最多 5 份，Viewer 不写） */
  var SNAPKEY = 'ow-tournament-snaps-v1';
  function getSnaps() {
    try { var a = JSON.parse(localStorage.getItem(SNAPKEY) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function autoSnapshot(reason) {
    if (Store.isViewer && Store.isViewer()) return;
    try {
      var json = Store.exportAll(), list = getSnaps();
      var item = { ts: Date.now(), reason: reason || '自动留档', json: json };
      for (var keep = 5; keep >= 1; keep--) {
        try {
          localStorage.setItem(SNAPKEY, JSON.stringify([item].concat(list).slice(0, keep)));
          return;
        } catch (e) { /* 配额不足时减少保留份数 */ }
      }
    } catch (e) { /* 忽略 */ }
  }
  function openSnapsModal() {
    var list = getSnaps();
    if (!list.length) { toast('暂无本地快照：导入或重置前会自动留档', false); return; }
    var body = '<p class="hint">每次导入覆盖 / 清空 / 重置赛程 / 删除赛事前自动留档，最多保留 5 份。恢复前会再留一份当前快照。</p>' +
      '<div class="snaplist">' + list.map(function (s, i) {
        var d = new Date(s.ts);
        var ts = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) +
          ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
        return '<div class="snapitem"><span class="smeta"><b>' + esc(s.reason) + '</b> · ' + ts +
          ' · ' + Math.round((s.json || '').length / 1024) + ' KB</span>' +
          '<button class="btn-mini" data-act="snap-restore" data-si="' + i + '">恢复</button></div>';
      }).join('') + '</div>';
    openModal('' + UT.ic('clock') + ' 本地快照留档', body, null, '关闭');
  }

  /* 赛程进度环（只读，不含预计剩余时间）：只用已完成场次占比 */
  function openProgressModal(t, st) {
    var ms = (st ? st.matches : []).filter(function (m) { return m.status !== 'skipped'; });
    var done = ms.filter(function (m) { return m.status === 'done'; }).length;
    var total = ms.length, pct = total ? Math.round(done * 100 / total) : 0;
    var R = 62, C = 2 * Math.PI * R;
    var svg = '<svg class="ring-svg" viewBox="0 0 160 160">' +
      '<circle class="ring-bg" cx="80" cy="80" r="' + R + '"></circle>' +
      '<circle class="ring-fg" cx="80" cy="80" r="' + R + '" stroke-dasharray="' + C.toFixed(1) +
      '" stroke-dashoffset="' + (C * (1 - pct / 100)).toFixed(1) + '"></circle>' +
      '<text class="ring-txt" x="80" y="78">' + pct + '%</text>' +
      '<text class="ring-sub" x="80" y="106">已完成 / 总场次</text></svg>';
    var body = '<div class="ring-wrap">' + svg +
      '<div class="ring-info"><div><b>' + done + '</b> 场已完成</div>' +
      '<div>共 ' + total + ' 场，剩余 ' + Math.max(0, total - done) + ' 场</div>' +
      '<div class="dim">' + esc(st ? st.name : (t ? t.name : '')) + ' · ' + esc((st && Stage.TYPES[st.type]) ? Stage.TYPES[st.type].name : '全赛事') + '</div>' +
      '</div></div>';
    openModal('' + UT.ic('target') + ' 赛程进度环', body, null, '关闭');
  }
  function openKeysModal() {
    openModal('' + UT.ic('keyboard') + ' 快捷键说明',
      '<p class="hint">页面级快捷键与现有快速录分同源：弹窗打开时优先走录分键盘流，不冲突。</p>' +
      '<table class="keytable"><thead><tr><th>按键</th><th>作用</th></tr></thead><tbody>' +
      '<tr><td><kbd>N</kbd></td><td>打开当前阶段下一场可录比赛（与「快速录分」同序，手动触发）</td></tr>' +
      '<tr><td><kbd>Ctrl</kbd> + <kbd>Z</kbd></td><td>撤销最近一笔记分（连点连撤，最多 10 笔）</td></tr>' +
      '<tr><td><kbd>?</kbd></td><td>打开本说明</td></tr>' +
      '<tr><td><kbd>Enter</kbd></td><td>录分弹窗内提交得分</td></tr>' +
      '<tr><td><kbd>↑ ↓ ← →</kbd></td><td>录分弹窗内切换比分框</td></tr>' +
      '<tr><td><kbd>+</kbd> / <kbd>-</kbd></td><td>录分弹窗内增减每盘明细组数</td></tr>' +
      '<tr><td><kbd>Esc</kbd></td><td>关闭弹窗 / 折叠配置</td></tr>' +
      '</tbody></table>', null, '关闭');
  }
  function openBrLayoutModal() {
    var opts = [['classic', '经典树状', '默认视图，保留完整晋级连线'],
      ['ladder', '横向阶梯', '更紧凑的横向列距与侧边高亮，隐藏连线'],
      ['compact', '紧凑卡片流', '最小卡片与间距，一屏看更多场次']];
    openModal('' + UT.ic('folder') + ' 对阵图布局',
      '<p class="hint">只改变对阵图排布，不改赛程与比分；默认经典树状。</p>' +
      opts.map(function (o) {
        return '<button class="btn' + (uiPrefs.brLayout === o[0] ? ' primary' : ' ghost') +
          '" data-act="br-layout-set" data-v="' + o[0] + '" style="display:block;width:100%;margin:6px 0;text-align:left">' +
          esc(o[1]) + (uiPrefs.brLayout === o[0] ? ' · 当前' : '') +
          '<div class="hint" style="font-weight:400">' + esc(o[2]) + '</div></button>';
      }).join(''), null, '关闭');
  }

  /* ---------- 别名归并 / 跨赛事奖金榜（V1.1.20.x） ---------- */
  var aliasTarget = null;
  function openAliasModal(canonical) {
    if (Store.isViewer && Store.isViewer()) return;
    canonical = (Store.aliasOf ? Store.aliasOf(canonical) : canonical) || canonical;
    aliasTarget = canonical;
    var group = (Store.aliasGroup ? Store.aliasGroup(canonical) : [canonical]).filter(function (x) { return x !== canonical; });
    var names = [];
    Store.list().forEach(function (t0) {
      (t0.teams || []).forEach(function (tm) { if (names.indexOf(tm.name) < 0) names.push(tm.name); });
    });
    var opts = names.filter(function (n) { return n !== canonical && group.indexOf(n) < 0; })
      .map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('');
    var body = '<p class="hint" style="margin-top:0">把旧称、简称或改名后的队名并入 <b>' + esc(canonical) + '</b>：' +
      '生涯概况、历史交锋、跨赛事奖金榜都按「主名 + 别名」合并累计；原队名不会从赛事里改写。</p>' +
      '<div class="frow"><span class="flabel">并入队名</span>' +
      '<input class="inp" id="aliasAdd" list="aliasList" placeholder="输入要并入的队名（可选已有队伍名）" maxlength="40">' +
      '<datalist id="aliasList">' + opts + '</datalist>' +
      '<button class="btn primary" data-act="career-alias-add">并入</button></div>' +
      '<div class="subpanel"><h4>已并入别名 <span class="dim">' + group.length + ' 个</span></h4>' +
      (group.length
        ? group.map(function (n) {
            return '<div class="trow slim"><span class="tn">' + esc(n) + '</span><span class="row-acts">' +
              '<button class="btn-mini danger" data-act="career-alias-del" data-name="' + esc(n) + '">移除</button></span></div>';
          }).join('')
        : '<span class="dim">暂无别名</span>') +
      '</div>';
    openModal('别名归并 · ' + esc(canonical), body, null, '关闭', 'modal-wide');
  }
  function openPrizeBoardModal() {
    var names = {};
    Store.list().forEach(function (t0) {
      (t0.teams || []).forEach(function (tm) {
        var cn = (Store.aliasOf ? Store.aliasOf(tm.name) : tm.name) || tm.name;
        names[cn] = 1;
      });
    });
    var rows = Object.keys(names).map(function (n) { return careerStats(n); })
      .filter(function (r) { return r.prize > 0; })
      .sort(function (a, b) { return (b.prize - a.prize) || (b.champs - a.champs) || a.name.localeCompare(b.name, 'zh-CN'); });
    var html = '';
    if (!rows.length) {
      html = '<div class="empty sm">还没有奖金记录：在阶段设置里填写奖金池并产生名次后会自动累计。</div>';
    } else {
      html = '<table class="stand career prize-board"><thead><tr><th>排名</th><th>队伍</th><th>累计奖金</th><th>参赛赛事</th><th>冠军</th></tr></thead><tbody>' +
        rows.map(function (r, i) {
          return '<tr><td>' + (i + 1) + '</td>' +
            '<td class="l"><span class="team-link" data-act="team-name" data-name="' + esc(r.name) + '">' + esc(r.name) + '</span>' +
            (r.aliases && r.aliases.length ? ' <span class="dim" title="含别名">（含 ' + r.aliases.length + ' 个别名）</span>' : '') + '</td>' +
            '<td>' + fmtMoney(r.prize) + '</td><td>' + r.rows.length + '</td><td>' + (r.champs || 0) + '</td></tr>';
        }).join('') + '</tbody></table>' +
        '<p class="hint">跨赛事累计奖金（按别名归并后的队名汇总）；点队名可打开该队生涯概况。</p>';
    }
    openModal('跨赛事奖金榜', html, null, '关闭', 'modal-wide');
  }

  /* ---------- 赛制实验室（本地模拟对比；只读，观众可用） ---------- */
  var labN = 8, labTrials = 100, labFmts = { single: 1, double: 1, rr: 1, swiss: 1, bridge: 1 };
  var labResult = null;
  function openFormatLabModal() {
    var fmtDefs = [['single', '单败淘汰'], ['double', '双败淘汰'], ['rr', '单循环'], ['swiss', '瑞士轮'], ['bridge', '全员名次排定']];
    var boxes = fmtDefs.map(function (f) {
      return '<label class="ck" style="margin-right:10px"><input type="checkbox" data-lab-fmt value="' + f[0] + '"' +
        (labFmts[f[0]] ? ' checked' : '') + '> ' + f[1] + '</label>';
    }).join('');
    var trOpts = [50, 100, 300].map(function (x) {
      return '<option value="' + x + '"' + (labTrials === x ? ' selected' : '') + '>' + x + ' 次</option>';
    }).join('');
    var res = '';
    if (labResult && labResult.rows && labResult.rows.length) {
      var rs = labResult.rows;
      var bestM = rs.slice().sort(function (a, b) { return a.matches - b.matches; })[0];
      var fast = rs.slice().sort(function (a, b) { return b.matches - a.matches; })[0];
      var maxUp = rs.slice().sort(function (a, b) { return b.upsetRate - a.upsetRate; })[0];
      var maxFav = rs.slice().sort(function (a, b) { return b.favRate - a.favRate; })[0];
      res = '<div class="subpanel"><h4>对比结果 <span class="dim">' + labResult.n + ' 支队伍 · 每赛制模拟 ' + labResult.trials + ' 次</span></h4>' +
        '<table class="stand lab-table"><thead><tr><th>赛制</th><th>平均场次</th><th>每队场次</th><th>推进波次</th><th>热门胜率</th><th>爆冷率</th><th>头号种子夺冠</th><th>前4种子夺冠</th></tr></thead><tbody>' +
        rs.map(function (r) {
          return '<tr><td class="l">' + esc(r.name) + '</td><td>' + r.matches + '</td><td>' + r.perTeam + '</td><td>' + r.waves +
            '</td><td>' + r.favRate + '%</td><td>' + r.upsetRate + '%</td><td>' + r.top1Rate + '%</td><td>' + r.top4Rate + '%</td></tr>';
        }).join('') + '</tbody></table>' +
        '<p class="hint">场次最少：' + esc(bestM.name) + '（约 ' + bestM.matches + ' 场）；场次最多：' + esc(fast.name) + '（约 ' + fast.matches + ' 场）；' +
        '爆冷率最高：' + esc(maxUp.name) + '（' + maxUp.upsetRate + '%）；种子优势最明显：' + esc(maxFav.name) + '（热门胜率 ' + maxFav.favRate + '%）。</p>' +
        '<p class="hint">随机模型为演示用简化模型（种子越靠前越强、固定强弱差、15% 非淘汰赛平局），结果只用于横向比较，不代表真实战队实力。</p></div>';
    }
    var body = '<p class="hint" style="margin-top:0">不用建赛事：填队伍数、勾选候选赛制，本地随机模拟多轮，对比总场次、推进波次（约等于需要的轮次/时段）、种子优势与爆冷率，帮你赛前选赛制。</p>' +
      '<div class="addbar">' +
      '<label class="dim" for="labN">队伍数</label><input class="inp num" id="labN" type="number" min="4" max="32" value="' + labN + '" style="width:72px">' +
      '<label class="dim" for="labTrials">模拟次数</label><select class="sel" id="labTrials">' + trOpts + '</select>' +
      '<button class="btn primary" data-act="lab-run">开始对比</button></div>' +
      '<div class="addbar" style="align-items:center;flex-wrap:wrap"><span class="dim">候选赛制</span>' + boxes + '</div>' +
      res;
    openModal('赛制实验室', body, null, '关闭', 'modal-wide');
  }

  /* ---------- 战报 / 解说稿工厂（纯本地模板；只读，观众可用） ---------- */
  function scriptRefresh() {
    if (!CT) return;
    var sc = ($('scriptScope') || {}).value || 'tour';
    var sty = ($('scriptStyle') || {}).value || 'news';
    var out = $('scriptOut');
    if (out) {
      try { out.value = Extras.scriptFactory(CT, { scope: sc, style: sty }); }
      catch (e) { out.value = '生成失败：' + (e && e.message ? e.message : e); }
      out.scrollTop = 0;
    }
  }
  function openScriptModal(t, st) {
    if (!t) return;
    var stages = t.stages || [];
    var defScope = st ? st.id : 'tour';
    var scopeOpts = '<option value="tour"' + (defScope === 'tour' ? ' selected' : '') + '>全赛事（' + stages.length + ' 个阶段）</option>' +
      stages.map(function (s0) {
        var stt = s0.status === 'done' ? '已结束' : (s0.status === 'active' ? '进行中' : '草稿');
        return '<option value="' + s0.id + '"' + (s0.id === defScope ? ' selected' : '') + '>阶段：' + esc(s0.name) + '（' + stt + '）</option>';
      }).join('');
    var styleOpts = [
      ['news', '官方通稿'], ['cast', '解说口播稿'], ['brief', '数据简报'], ['chat', '群聊速报']
    ].map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('');
    var body = '<p class="hint" style="margin-top:0">纯本地模板生成，不联网、不调用外部服务；所有数字来自当前赛事数据，可放心改字后复制发群。</p>' +
      '<div class="addbar">' +
      '<label class="dim" for="scriptScope">范围</label><select class="sel" id="scriptScope">' + scopeOpts + '</select>' +
      '<label class="dim" for="scriptStyle">风格</label><select class="sel" id="scriptStyle">' + styleOpts + '</select>' +
      '</div>' +
      '<textarea class="inp area" id="scriptOut" rows="16" readonly style="width:100%;margin-top:8px;white-space:pre;line-height:1.6"></textarea>' +
      '<div class="addbar" style="margin-top:8px">' +
      '<button class="btn primary" data-act="script-copy">复制全文</button>' +
      '<button class="btn ghost" data-act="script-dl">下载 Markdown</button>' +
      '<span class="hint-inline">改风格或范围会即时重算；可复制后在文本框外自行润色</span></div>';
    openModal('战报 / 解说稿 · ' + esc(t.name), body, null, '关闭', 'modal-wide');
    scriptRefresh();
  }

  function openMoreMenu(t, st) {
    var items = '';
    if (st ? repDone(st).length > 0 : tourMoreAvail(t)) {
      items += '<button class="btn" data-act="rep-open" data-scope="' + (st ? 'stage' : 'tour') +
        '" style="display:block;width:100%;margin:6px 0">' + UT.ic('chart') + ' 战报（' + esc(st ? st.name : '全赛事') + '）</button>';
    }
    // 晋级路径编排（可视化查看/快速改多阶段来源）
    if (t && (t.stages || []).length >= 2) {
      items += '<button class="btn" data-act="flow-open" style="display:block;width:100%;margin:6px 0">' +
        UT.ic('trend') + ' 晋级路径编排（可视化多阶段来源 · 校验名额）</button>';
    }
    // 赛制实验室（本地随机模拟对比赛制）：赛事页二级菜单，默认带入本赛事队伍数
    if (t && t.teams && t.teams.length) {
      items += '<button class="btn" data-act="lab-open" style="display:block;width:100%;margin:6px 0">' +
        UT.ic('dice') + ' 赛制实验室（对比候选赛制 · 本地模拟）</button>';
    }
    // 战报 / 解说稿工厂（纯本地模板）：赛事页与阶段页二级菜单均可进
    if (t) {
      items += '<button class="btn" data-act="script-open" style="display:block;width:100%;margin:6px 0">' +
        UT.ic('pencil') + ' 战报 / 解说稿工厂（本地模板 · 可复制下载）</button>';
    }
    // 冠军之路：需至少一个已结束阶段（有结束名次/晋级淘汰节点可展示）；战报只需有完赛场次
    if (!st && t.stages.some(function (s) { return s.status === 'done'; })) {
      items += '<button class="btn" data-act="road-open" style="display:block;width:100%;margin:6px 0">' +
        '' + UT.ic('trophy') + ' 冠军之路（选队伍看晋级路线 · 可导出 PNG）</button>';
    }
    // 赛制体检报告：仅阶段页二级菜单（不在首页露出，避免拥挤）
    if (st && st.status !== 'draft') {
      items += '<button class="btn" data-act="audit-open" style="display:block;width:100%;margin:6px 0">' +
        '' + UT.ic('stethoscope') + ' 赛制体检（只读结构核对 · 不改动数据）</button>';
      // 批量表格录分：仅阶段页二级菜单，避免主界面录分区拥挤
      if (!Store.isViewer()) {
        var readyN = (st.matches || []).filter(function (m) { return m.status === 'ready'; }).length;
        if (readyN) items += '<button class="btn" data-act="batch-open" style="display:block;width:100%;margin:6px 0">' +
          '' + UT.ic('download') + ' 批量表格录分（粘贴多行比分 / CSV）</button>';
      }
      // 观众竞猜：共享开启时从二级菜单进入，不写赛事数据
      if (typeof LiveShare !== 'undefined' && LiveShare.active()) {
        items += '<button class="btn" data-act="guess-open" style="display:block;width:100%;margin:6px 0">' +
          '' + UT.ic('sparkles') + ' 观众竞猜（只读 · 不改动赛果）</button>';
      }
    }
    // 赛事总结海报：赛事页二级菜单
    if (!st && t && (t.teams || []).length) {
      items += '<button class="btn" data-act="poster-open" style="display:block;width:100%;margin:6px 0">' +
        '' + UT.ic('image') + ' 赛事总结海报（一键导出 PNG）</button>';
    }
    if (st && st.status === 'done' && !Store.isViewer()) {
      items += '<button class="btn' + (st.sealed ? ' primary' : '') + '" data-act="stage-seal" style="display:block;width:100%;margin:6px 0">' +
        (st.sealed ? '' + UT.ic('unlock') + ' 解封阶段（恢复可编辑）' : '' + UT.ic('lock') + ' 封存阶段（锁定为只读 · 可解封）') + '</button>';
    }
    if (st) {
      items += '<button class="btn" data-act="progress-open" style="display:block;width:100%;margin:6px 0">' +
        '' + UT.ic('target') + ' 赛程进度环（只读）</button>';
      items += '<button class="btn" data-act="brlayout-open" style="display:block;width:100%;margin:6px 0">' +
        '' + UT.ic('folder') + ' 对阵图布局切换</button>';
    }
    if (t && t.stages.length) {
      items += '<button class="btn" data-act="cast-open" style="display:block;width:100%;margin:6px 0">' +
        '' + UT.ic('tv') + ' 解说 / 导播大屏（只读 · 新窗口，焦点场次+待录+实时榜）</button>';
    }
    if (t) {
      items += '<button class="btn" data-act="pack-export" style="display:block;width:100%;margin:6px 0">' +
        '' + UT.ic('package') + ' 导出赛制包（阶段结构 + 规则，不含队伍与比分）</button>';
      if (!Store.isViewer()) {
        items += '<button class="btn" data-act="pack-apply-open" style="display:block;width:100%;margin:6px 0">' +
          '' + UT.ic('download') + ' 套用赛制包到本赛事（清空现有赛程）</button>';
      }
    }
    if (!st && t && !Store.isViewer()) {
      items += '<button class="btn" data-act="lg-bind" style="display:block;width:100%;margin:6px 0">' +
        '' + UT.ic('shield') + ' 联赛归属（把本赛事标记到联赛的赛季与级别）</button>';
    }
    items += '<button class="btn" data-act="keys-open" style="display:block;width:100%;margin:6px 0">' + UT.ic('keyboard') + ' 快捷键说明</button>' +
      '<button class="btn" data-act="snaps-open" style="display:block;width:100%;margin:6px 0">' + UT.ic('clock') + ' 本地快照留档（一键回退）</button>';
    if (t) {
      items += '<button class="btn" data-act="bug-open" style="display:block;width:100%;margin:6px 0">' +
        UT.ic('flag') + ' 显示分享进程（反馈bug · 诊断包）</button>';
    }
    if (t && !Store.isViewer()) {
      items += '<div class="lab-entry-box"><button class="btn" data-act="lab-entry" style="display:block;width:100%;margin:6px 0">' +
        UT.ic('dice') + ' 赛制实验室（开放式自定义 · 自动克隆副本）</button>' +
        '<div class="lab-note">' + UT.ic('alert') + ' ' + LAB_NOTE + '</div></div>';
    }
    if (t && st && st.lab === 1 && !Store.isViewer()) {
      items += '<button class="btn" data-act="lab-config" style="display:block;width:100%;margin:6px 0">' +
        UT.ic('settings') + ' 实验室配置（重新编排入口 / 加轮）</button>';
    }
    if (!items) { toast('暂无可展示的内容', false); return; }
    openModal('⋯ 更多 · ' + esc(st ? st.name : t.name),
      '<p class="hint">扩展工具与只读展示：不改变当前主界面录分与战绩布局。</p>' + items, null, '关闭');
  }
  /* 赛制体检报告（只读结构核对，阶段页「⋯ 更多」入口；不写库、不改赛程） */
  function openStageAudit(t, st) {
    var lines = [], errs = 0, warns = 0;
    function add(lv, txt) { lines.push((lv === 'err' ? '✕ 异常：' : lv === 'warn' ? '⚠ 提示：' : '✓ 通过：') + txt); if (lv === 'err') errs++; else if (lv === 'warn') warns++; }
    var tids = st.teamIds || [], ms = st.matches || [], byId = {};
    ms.forEach(function (m) { byId[m.id] = m; });
    add(tids.length >= 2 ? 'ok' : 'err', '参赛队伍 ' + tids.length + ' 支（至少 2 支）');
    var pg = FT.progress(st);
    add('ok', '赛程 ' + pg.done + '/' + pg.total + ' 场已完赛；待录 ' + ms.filter(function (m) { return m.status === 'ready'; }).length +
      ' 场、等待来源 ' + ms.filter(function (m) { return m.status === 'pending'; }).length + ' 场；赛制 ' + Stage.typeName(st.type));
    var badSide = 0, badSrc = 0, selfPlay = 0, badScore = 0, lateSrc = 0;
    ms.forEach(function (m) {
      [m.s1, m.s2].forEach(function (sd) {
        if (!sd) { badSide++; return; }
        if (sd.tid && tids.indexOf(sd.tid) < 0) badSide++;
        if (sd.fm && !byId[sd.fm]) badSrc++;
      });
      if (m.t1 && m.t2 && m.t1 === m.t2) selfPlay++;
      if (m.status === 'done') {
        var okNum = function (x) { return typeof x === 'number' && isFinite(x) && x >= 0 && Math.floor(x) === x; };
        if (!okNum(m.sa) || !okNum(m.sb) || (isElimType(st) && m.sa === m.sb)) badScore++;
      }
      [m.s1, m.s2].forEach(function (sd) {
        if (sd && sd.fm && byId[sd.fm] && byId[sd.fm].round > m.round) lateSrc++;
      });
    });
    add(badSide ? 'err' : 'ok', '所有对阵席位指向本阶段有效队伍' + (badSide ? '（异常 ' + badSide + ' 处）' : ''));
    add(badSrc ? 'err' : 'ok', '所有来源场引用存在' + (badSrc ? '（悬空 ' + badSrc + ' 处）' : ''));
    add(selfPlay ? 'err' : 'ok', '无队伍与自身交手' + (selfPlay ? '（异常 ' + selfPlay + ' 场）' : ''));
    add(badScore ? 'err' : 'ok', '已完赛比分合法' + (isElimType(st) ? '（淘汰赛禁平局）' : '') + (badScore ? '（异常 ' + badScore + ' 场）' : ''));
    add(lateSrc ? 'warn' : 'ok', '来源场轮次不晚于目标场' + (lateSrc ? '（' + lateSrc + ' 处同轮/倒挂，加赛等系列赛除外）' : ''));
    var doneMS = ms.filter(function (m) { return m.status === 'done' && m.t1 && m.t2; });
    var pairCnt = {}, repeat = 0;
    doneMS.forEach(function (m) {
      var k = [m.t1, m.t2].sort().join('|');
      pairCnt[k] = (pairCnt[k] || 0) + 1;
      if (pairCnt[k] === 2) repeat++;
    });
    add(repeat ? 'warn' : 'ok', '本阶段已完赛重复交手 ' + repeat + ' 对' +
      (repeat ? '（部分赛制允许重逢，此处仅提示）' : ''));
    var doneFlag = FT.stageDone(st);
    add((st.status === 'done') === doneFlag ? 'ok' : 'err',
      '阶段状态与完赛判定一致（状态=' + st.status + '，引擎判定=' + (doneFlag ? '已完赛' : '进行中') + '）');
    var pl = FT.placements(st);
    add(pl.length === tids.length ? 'ok' : 'warn', '名次表覆盖全部队伍（' + pl.length + '/' + tids.length + '）');
    // 赛制专项
    if (st.type === 'king') {
      var kst = FT.kingState(tids, st.config || {}, doneMS);
      add('ok', '擂台状态：当前擂主 ' + (tids.indexOf(kst.defender) >= 0 ? nmOf(t, kst.defender) : '—') +
        '，待挑战队列 ' + kst.queue.length + ' 支，夺冠条件 ' + (kst.reason || '尚未达成') +
        (kst.champion ? '（冠军 ' + nmOf(t, kst.champion) + '）' : ''));
      if (kst.champion && pl[0] !== kst.champion) add('err', '冠军与名次表第 1 名不一致');
    }
    if (st.type === 'ladder' && (st.config || {}).splitHalves && tids.length >= 3) {
      var m1 = ms.find(function (m) { return m.s1.tid === tids[0]; });
      var m2 = ms.find(function (m) { return m.s1.tid === tids[1]; });
      add(m1 && m2 && m1.round === m2.round ? 'ok' : 'warn',
        '分半区顶种子 1/2 号' + (m1 && m2 && m1.round === m2.round ? '同轮平行（第 ' + (m1.round + 1) + ' 轮）' : '未同轮平行'));
    }
    if (st.type === 'crossover' && FT.crossHasP2(st)) {
      var p2 = FT.crossP2(st), field = FT.crossField(st);
      var badP2 = (p2.teamIds || []).filter(function (tid) { return field.indexOf(tid) < 0; });
      add(badP2.length ? 'err' : 'ok', '交叉淘汰阶段二队伍全部来自阶段一出线池' +
        (badP2.length ? '（越界 ' + badP2.length + ' 支）' : ''));
    }
    lines.unshift('体检结论：' + (errs ? '发现 ' + errs + ' 项异常' : '结构无异常') +
      (warns ? '，' + warns + ' 项提示' : '') + '。\n');
    openReportModal('' + UT.ic('stethoscope') + ' 赛制体检报告 · ' + st.name, lines.join('\n'));
  }
  function openReportModal(title, txt) {
    if (!txt) { toast('暂无可展示的战报数据', false); return; }
    openModal(title,
      '<div id="repBody" style="white-space:pre-wrap;line-height:1.75;font-size:13px">' + esc(txt) + '</div>' +
      '<div style="margin-top:10px"><button class="btn" data-act="rep-copy">' + UT.ic('clipboard') + ' 一键复制（与上方文本一致）</button></div>',
      null, '关闭');
  }
  function openStageReport(t, st) { openReportModal('' + UT.ic('chart') + ' 战报 · ' + esc(st.name), buildStageReport(t, st)); }
  function openTourReport(t) { openReportModal('' + UT.ic('chart') + ' 全赛事战报 · ' + esc(t.name), buildTourReport(t)); }
  function openChampionRoad(t, tid) {
    var cands = [];
    t.teams.forEach(function (tm) {
      var has = t.stages.some(function (s) {
        return (s.matches || []).some(function (m) {
          return (m.t1 === tm.id || m.t2 === tm.id) && (m.status === 'done' || m.status === 'bye');
        });
      });
      if (has) cands.push(tm.id);
    });
    if (!cands.length) { toast('暂无已完赛场次，冠军之路待完赛后开放', false); return; }
    if (!tid || cands.indexOf(tid) < 0) tid = (roadTid && cands.indexOf(roadTid) >= 0) ? roadTid : cands[0];
    roadTid = tid;
    var rd = championRoad(t, tid);
    var btns = cands.map(function (cid) {
      var ctm = findTeam(t, cid);
      return '<button class="btn-mini" data-act="road-team" data-tid="' + cid + '" style="margin:2px"' +
        (cid === tid ? ' disabled' : '') + '>' + esc(ctm ? ctm.name : '—') + (cid === tid ? ' ✓' : '') + '</button>';
    }).join('');
    var body = '<div style="margin:6px 0 10px">' + btns + '</div>';
    body += '<div id="roadBox" class="standbox" style="max-height:54vh;overflow:auto">';
    body += '<h4>' + UT.ic('trophy') + ' ' + esc(rd.name) + ' 的冠军之路</h4>';
    if (!rd.rows) body += '<p class="hint">该队暂无完赛场次。</p>';
    rd.items.forEach(function (it) {
      if (it.type === 'row') {
        body += '<div class="roadrow" style="display:flex;gap:8px;align-items:center;padding:5px 0;' +
          'border-bottom:1px dashed rgba(255,255,255,.12);font-size:13px">' +
          '<span class="dim" style="min-width:130px">' + esc(it.sname) + ' · 第 ' + (it.round + 1) + ' 轮</span>' +
          '<span style="min-width:44px;color:' + (it.win ? '#7ce0ac' : '#ff8f9e') + '">' +
          (it.bye ? '轮空' : (it.win ? '胜 ✓' : '负 ✗')) + '</span>' +
          '<span style="min-width:54px;font-weight:600">' + (it.bye ? '—' : it.sf + ':' + it.sl) + '</span>' +
          '<span>' + (it.bye ? esc(it.oppName) : '对 ' + esc(it.oppName)) + '</span>' +
          (it.upset ? ' <span class="badge pi">' + UT.ic('alert') + ' 爆冷</span>' : '') + '</div>';
      } else {
        var cls = it.kind === 'adv' ? 'badge ok' : it.kind === 'final' ? 'badge run'
          : it.kind === 'out' ? 'badge' : 'badge pi';
        var sty = it.kind === 'out' ? ' style="color:#ff8f9e;border-color:#6b2a35;background:#2a1218"' : '';
        body += '<div style="padding:7px 0"><span class="' + cls + '"' + sty + '>' +
          (it.icon ? UT.ic(it.icon) + ' ' : '') + esc(it.text) + '</span></div>';
      }
    });
    body += '</div>';
    body += '<div style="margin-top:10px"><button class="btn" data-act="road-png">' + UT.ic('camera') + ' 导出 PNG</button> ' +
      '<span class="dim" style="font-size:12px">本地生成图片（复用对阵图导出通路）</span></div>';
    openModal('' + UT.ic('trophy') + ' 冠军之路 · ' + esc(t.name), body, null, '关闭');
  }

  /* ---------------- 瑞士轮 · 下一轮配对预览与手动调整（st.swissPlan）----------------
   * 面板条件：swiss 进行中 + 下一轮未生成 + 本组已有完赛结果（预览有排名依据）。
   * 配对显示 = FT.planPairing（计划强制对 + 剩余自动补配），与正式生成同一条代码路径。
   * 「采用」= 走现有生成路径 Stage.afterChange（本轮完赛即按计划生成并消费计划）；
   * 「放弃」= 清除该赛事全部预览调整。 */
  function spDecodeG(v) { var n = parseInt(v, 10); return isNaN(n) || n < 0 ? null : n; }
  function spName(t, tid) { var tm = findTeam(t, tid); return tm ? tm.name : '—'; }

  function spPreview(t, st, gid) {
    var idx = FT.groupNextRound(st, gid);
    var entry = FT.swissPlanEntry(st, gid, idx);
    return { idx: idx, entry: entry, pv: FT.planPairing(st, gid, idx, entry) };
  }
  function spEnsureEntry(st, gid, idx) {
    if (!Array.isArray(st.swissPlan)) st.swissPlan = [];
    var e = FT.swissPlanEntry(st, gid, idx);
    if (!e) {
      var auto = FT.swissPair(st, gid); // 首次调整时固化当时的自动轮空，预览与生成保持一致
      e = { round: idx, group: gid, pairs: [], locks: [],
        bye: auto && auto.bye != null ? auto.bye : null,
        bye2: auto && auto.bye2 != null ? auto.bye2 : null };
      st.swissPlan.push(e);
    }
    return e;
  }
  function spDropEntry(st, gid, idx) {
    if (!Array.isArray(st.swissPlan)) return;
    st.swissPlan = st.swissPlan.filter(function (p) { return !(p && p.group == gid && p.round === idx); });
    if (!st.swissPlan.length) st.swissPlan = null;
  }

  /* 面板主体 */
  function swissPreviewPanel(t, st) {
    if (!st || st.type !== 'swiss' || st.status !== 'active' || !st.matches || !st.matches.length) return '';
    var need = parseInt(st.config.rounds, 10) || 5;
    var multi = st.groups && st.groups.length > 1;
    var gis = multi ? st.groups.map(function (_, i) { return i; }) : [null];
    var LTR = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var secs = '';
    for (var k = 0; k < gis.length; k++) {
      var gid = gis[k];
      var idx = FT.groupNextRound(st, gid);
      if (idx >= need) continue; // 配置轮数已到 → 没有下一轮可预览
      var played = st.matches.some(function (m) {
        return m.stage === 'swiss' && m.group == gid && m.status === 'done';
      });
      if (!played) continue; // 本组尚无完赛结果 → 预览无排名依据（首轮不显示）
      var ctx = spPreview(t, st, gid);
      var pv = ctx.pv;
      if (!pv) continue;
      var forcedK = {}, lockK = {};
      if (ctx.entry) {
        (ctx.entry.pairs || []).forEach(function (p) { forcedK[p[0] + ':' + p[1]] = 1; });
        (ctx.entry.locks || []).forEach(function (p) { lockK[p[0] + ':' + p[1]] = 1; });
      }
      var rows = '';
      pv.pairs.forEach(function (p, i) {
        var key = p[0] + ':' + p[1];
        var gAttr = ' data-g="' + (gid == null ? -1 : gid) + '" data-i="' + i + '"';
        rows += '<div class="mrow st-ready">' +
          '<span class="tn a">' + esc(spName(t, p[0])) + '</span>' +
          '<span class="score"><span class="vs">' + (lockK[key] ? '' + UT.ic('lock') + '' : 'vs') + '</span></span>' +
          '<span class="tn b">' + esc(spName(t, p[1])) + '</span>' +
          '<span class="mact">' +
          '<button class="btn-mini" data-act="sp-swap"' + gAttr + '>换对手</button>' +
          '<button class="btn-mini" data-act="sp-lock"' + gAttr + '>' + (lockK[key] ? '解锁' : '锁定') + '</button>' +
          '<button class="btn-mini" data-act="sp-reset"' + gAttr + '>恢复自动</button>' +
          '</span></div>';
      });
      [pv.bye, pv.bye2].forEach(function (b) {
        if (b == null) return;
        rows += '<div class="mrow st-bye"><span class="tn a">' + esc(spName(t, b)) + '</span>' +
          '<span class="score"><span class="vs">轮空</span></span>' +
          '<span class="tn b">—</span><span class="mact"></span></div>';
      });
      secs += '<div class="gtitle">' + (multi ? LTR[gid] + ' 组 · ' : '') + '第 ' + (idx + 1) + ' 轮' +
        '<span class="dim">' + pv.pairs.length + ' 场 · 按当前排名自动配对' +
        (ctx.entry ? ' · 已手动调整' : '') + '</span></div>' + rows;
    }
    if (!secs) return '';
    return '<div class="standbox swissplan"><h4>' + UT.ic('search') + ' 下一轮配对预览</h4>' +
      '<p class="hint">下一轮尚未生成：以下为按当前排名自动配对的预计对阵，可「换对手」（合法候选 = 未交手、每队至多一场）或「锁定」个别场次；' +
      '「恢复自动」撤销单场调整。调整即时保存，正式生成该轮时以调整后的配对为准。</p>' + secs +
      '<div class="mact" style="margin-top:8px">' +
      '<button class="btn primary" data-act="sp-adopt">采用并生成下一轮</button> ' +
      '<button class="btn ghost" data-act="sp-drop">放弃预览</button></div></div>';
  }

  /* 换对手弹窗：候选 = 本组全部队伍，非法项（当前对手/已交手/已在计划中）禁用 */
  function openSwapModal(t, st, gid, i) {
    var ctx = spPreview(t, st, gid);
    if (!ctx.pv || !ctx.pv.pairs[i]) return;
    var p = ctx.pv.pairs[i];
    var rows = FT.swissRows(st, gid);
    var rowA = null;
    rows.forEach(function (r) { if (r.tid === p[0]) rowA = r; });
    var opps = rowA ? rowA.opps : [];
    var forcedT = {};
    if (ctx.entry) (ctx.entry.pairs || []).forEach(function (q) { forcedT[q[0]] = 1; forcedT[q[1]] = 1; });
    var cands = rows.filter(function (r) { return r.tid !== p[0]; }).map(function (r) {
      var tid = r.tid, why = '';
      if (tid === p[1]) why = '当前对手';
      else if (opps.indexOf(tid) >= 0) why = '已交手';
      else if (forcedT[tid]) why = '已在计划中';
      return { tid: tid, name: spName(t, tid), why: why };
    });
    var body = '<p class="hint">为「' + esc(spName(t, p[0])) + '」选择新对手（现对 ' + esc(spName(t, p[1])) +
      '）。换入后原对手回到待配池自动补配；灰色 = 非法（已交手 / 已在计划中 / 当前对手）。</p>' +
      cands.map(function (c) {
        return '<button class="btn" data-act="sp-pick" data-g="' + (gid == null ? -1 : gid) +
          '" data-i="' + i + '" data-tid="' + c.tid + '"' + (c.why ? ' disabled' : '') + '>' +
          esc(c.name) + (c.why ? '（' + c.why + '）' : '') + '</button>';
      }).join(' ');
    openModal('' + UT.ic('refresh') + ' 换对手 · 第 ' + (ctx.idx + 1) + ' 轮', body, null, '关闭');
  }

  /* 应用换对手：重校验合法性后写入计划（改写 A 的强制对；被换出的对手回自动池） */
  function spApplySwap(t, st, gid, i, xTid) {
    if (!st || st.type !== 'swiss' || st.status !== 'active') return false;
    var ctx = spPreview(t, st, gid);
    if (!ctx.pv || !ctx.pv.pairs[i]) return false;
    var p = ctx.pv.pairs[i], A = p[0], B = p[1];
    if (!xTid || xTid === A || xTid === B) return false;
    var rows = FT.swissRows(st, gid), rowA = null;
    rows.forEach(function (r) { if (r.tid === A) rowA = r; });
    if (rowA && rowA.opps.indexOf(xTid) >= 0) return false; // 已交手 → 非法
    var entry = spEnsureEntry(st, gid, ctx.idx);
    var clash = false;
    (entry.pairs || []).forEach(function (q) {
      if (q[0] === xTid || q[1] === xTid) clash = true; // 每队至多一场
    });
    if (clash) { spDropEntryIfEmpty(st, entry, gid, ctx.idx); return false; }
    var hit = function (q) { return q[0] === A || q[1] === A || q[0] === xTid || q[1] === xTid; };
    entry.pairs = (entry.pairs || []).filter(function (q) { return !hit(q); });
    entry.locks = (entry.locks || []).filter(function (q) { return !hit(q); });
    entry.pairs.push([A, xTid]);
    return true;
  }
  function spDropEntryIfEmpty(st, entry, gid, idx) {
    if (!entry.pairs.length && !entry.locks.length) spDropEntry(st, gid, idx);
  }

  /* 锁定 / 解锁单场：锁定 = 把该场固化为计划强制对（仅锁定的场次解锁时一并回自动；
   * 换过对手的场次解锁只取消锁定标记、保留调整） */
  function spToggleLock(t, st, gid, i) {
    var ctx = spPreview(t, st, gid);
    if (!ctx.pv || !ctx.pv.pairs[i]) return false;
    var p = ctx.pv.pairs[i], key = p[0] + ':' + p[1];
    var entry = spEnsureEntry(st, gid, ctx.idx);
    entry.lockOnly = entry.lockOnly || [];
    var isLock = (entry.locks || []).some(function (q) { return q[0] + ':' + q[1] === key; });
    if (isLock) {
      entry.locks = entry.locks.filter(function (q) { return q[0] + ':' + q[1] !== key; });
      if (entry.lockOnly.indexOf(key) >= 0) {
        entry.lockOnly = entry.lockOnly.filter(function (k) { return k !== key; });
        entry.pairs = (entry.pairs || []).filter(function (q) {
          return !(q[0] === p[0] || q[1] === p[0] || q[0] === p[1] || q[1] === p[1]);
        });
      }
    } else {
      entry.locks = (entry.locks || []).concat([[p[0], p[1]]]);
      var inPairs = (entry.pairs || []).some(function (q) { return q[0] === p[0] && q[1] === p[1]; });
      if (!inPairs) {
        entry.pairs.push([p[0], p[1]]);
        entry.lockOnly.push(key);
      } else {
        entry.lockOnly = entry.lockOnly.filter(function (k) { return k !== key; });
      }
    }
    spDropEntryIfEmpty(st, entry, gid, ctx.idx);
    return true;
  }

  /* 恢复单场自动配对 */
  function spResetPair(t, st, gid, i) {
    var ctx = spPreview(t, st, gid);
    if (!ctx.pv || !ctx.pv.pairs[i] || !ctx.entry) return false;
    var p = ctx.pv.pairs[i];
    var hit = function (q) { return q[0] === p[0] || q[1] === p[0] || q[0] === p[1] || q[1] === p[1]; };
    var wasForced = (ctx.entry.pairs || []).some(hit);
    if (!wasForced) return false; // 本来就是自动配对 → 无需恢复
    ctx.entry.pairs = ctx.entry.pairs.filter(function (q) { return !hit(q); });
    ctx.entry.locks = ctx.entry.locks.filter(function (q) { return !hit(q); });
    spDropEntryIfEmpty(st, ctx.entry, gid, ctx.idx);
    return true;
  }

  function roundsPanel(t, st) {
    var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var roundSet = {};
    st.matches.forEach(function (m) { roundSet[m.round] = 1; });
    var keys = Object.keys(roundSet).map(Number).sort(function (a, b) { return a - b; });
    var curR = st.status === 'done' ? -1 : FT.nextRoundIndex(st) - 1;
    // 分组瑞士轮各组进度不同：进行中标记按「该轮有待打比赛」（V0.37.41）；循环赛沿用末轮
    var liveR = {};
    if ((st.type === 'swiss' || st.type === 'swissko') && st.status !== 'done') {
      st.matches.forEach(function (m) {
        if (m.status === 'ready' || m.status === 'pending') liveR[m.round] = 1;
      });
    }
    // 分级挑战赛：全部轮次一次性生成 → 「进行中」按有待打（ready）比赛的轮次标
    if (st.type === 'ladder' && st.status !== 'done') {
      st.matches.forEach(function (m) { if (m.status === 'ready') liveR[m.round] = 1; });
    }
    var isLive = function (r) {
      return st.status !== 'done' && (st.type === 'swiss' || st.type === 'swissko' || st.type === 'ladder' ? !!liveR[r] : r === curR);
    };

    // 轮次快捷切换：全部 / 第1轮 / 第2轮 …；右侧：分组选择（分组赛事，V0.29.6）
    var tabs = '<div class="seg roundtabs">' +
      '<button class="segbtn' + (viewRound === null ? ' on' : '') + '" data-act="round-view" data-r="all">全部</button>' +
      keys.map(function (r) {
        var on = viewRound === r ? ' on' : '';
        var cur = isLive(r) ? ' ·<span class="live">进行中</span>' : '';
        return '<button class="segbtn' + on + '" data-act="round-view" data-r="' + r + '">第 ' + (r + 1) + ' 轮' + cur + '</button>';
      }).join('') +
      '<button class="segbtn" data-act="copy-report" title="复制本轮比分为文本，可直接发群">' + UT.ic('clipboard') + ' 战报</button>' +
      '</div>';
    var gseg = '';
    if (isGroupedStage(st) && st.groups && st.groups.length > 1) {
      gseg = '<div class="seg groupseg">' +
        '<button class="segbtn' + (viewGroup === null ? ' on' : '') + '" data-act="group-view" data-g="all">全部组</button>' +
        st.groups.map(function (g, gi) {
          var onG = viewGroup === gi ? ' on' : '';
          return '<button class="segbtn' + onG + '" data-act="group-view" data-g="' + gi + '">' +
            letters[gi] + ' 组</button>';
        }).join('') +
        '</div>';
    }
    tabs = '<div class="tabrow">' + tabs + gseg + '</div>';

    /* 单组视图：选定某组，其比赛按轮次横向从左到右排列（V0.29.6） */
    if (viewGroup !== null && isGroupedStage(st)) {
      var gArr = st.groups || [];
      var gSel = gArr[viewGroup];
      var msG = st.matches.filter(function (m) { return m.group === viewGroup; });
      if (!gSel || !msG.length) {
        return tabs + '<div class="empty sm">' + letters[viewGroup] + ' 组暂无比赛</div>';
      }
      var byRG = {};
      msG.forEach(function (m) { (byRG[m.round] = byRG[m.round] || []).push(m); });
      var rksG = Object.keys(byRG).map(Number).sort(function (a, b) { return a - b; });
      var colsG = rksG.map(function (r) {
        return '<div class="gvcol' + (isLive(r) ? ' cur' : '') + '">' +
          roundBlock(t, st, r, byRG[r], '', false) + '</div>';
      }).join('');
      return tabs +
        '<div class="gvnote"><b>' + letters[viewGroup] + ' 组</b> <span class="dim">' +
        gSel.length + ' 队 · ' + msG.length + ' 场 · 按轮次从左到右</span></div>' +
        '<div class="groupview">' + colsG + '</div>';
    }

    /* 分组区块（可限定只看某一轮；hideHead = 单轮视图隐藏内层轮次头） */
    function groupBlocks(onlyRound, hideHead) {
      var groups = st.groups || [];
      return groups.map(function (g, gi) {
        var ms = st.matches.filter(function (m) {
          return m.group === gi && (onlyRound == null || m.round === onlyRound);
        });
        if (!ms.length) return '';
        var byR = {};
        ms.forEach(function (m) { (byR[m.round] = byR[m.round] || []).push(m); });
        var rkeys = Object.keys(byR).map(Number).sort(function (a, b) { return a - b; });
        var roundsHTML = rkeys.map(function (r) {
          return roundBlock(t, st, r, byR[r], '', hideHead);
        }).join('');
        var title = onlyRound == null
          ? letters[gi] + ' 组赛程<span class="dim">' + g.length + ' 队 · ' + ms.length + ' 场 · ' + esc(fmtLabel(st)) + '</span>'
          : letters[gi] + ' 组 · 第 ' + (onlyRound + 1) + ' 轮<span class="dim">' + esc(fmtLabel(st)) + '</span>';
        return '<div class="gblock"><div class="gtitle">' + title + '</div>' +
          '<div class="rounds">' + roundsHTML + '</div></div>';
      }).join('');
    }

    // 单轮视图：只看该轮比分（分组时仍按组分区，多组按全局「小组每排」设置并排）
    var mcStyle = ' style="grid-template-columns:repeat(' + uiPrefs.cols + ',minmax(0,1fr))"';
    if (viewRound !== null) {
      var oneRound = st.matches.filter(function (m) { return m.round === viewRound; });
      var body;
      if (isGroupedStage(st)) {
        body = groupBlocks(viewRound, true);
        if (!body) body = '<div class="empty sm">该轮暂无比赛</div>';
        return tabs + '<div class="groupedsched multicols"' + mcStyle + '>' + body + '</div>';
      }
      body = oneRound.length ? roundBlock(t, st, viewRound, oneRound) : '<div class="empty sm">该轮暂无比赛</div>';
      return tabs + '<div class="rounds">' + body + '</div>';
    }

    // 全部
    if (isGroupedStage(st)) {
      var blocks = groupBlocks(null, false);
      return tabs + '<div class="groupedsched multicols"' + mcStyle + '>' + (blocks || '<div class="empty sm">暂无比赛</div>') + '</div>';
    }
    var rounds = {};
    st.matches.forEach(function (m) { (rounds[m.round] = rounds[m.round] || []).push(m); });
    var html = keys.map(function (r) { return roundBlock(t, st, r, rounds[r]); }).join('');
    return tabs + '<div class="rounds">' + (html || '<div class="empty sm">暂无比赛</div>') + '</div>';
  }

  /* ---- 特殊瑞士轮（swissko）：每场旁挂队伍 W-L 记录与晋级/淘汰状态 ---- */
  var _skoCache = { st: null, key: '', map: null };
  /* 按渲染缓存：比分/状态一变 key 就变 → 重算；同一次渲染内只算一次 */
  function swisskoRecMap(st) {
    var key = st.matches.length + '|' + st.status;
    for (var i = 0; i < st.matches.length; i++) {
      var mm = st.matches[i];
      key += ',' + mm.status + ':' + mm.sa + ':' + mm.sb;
    }
    if (_skoCache.st === st && _skoCache.key === key) return _skoCache.map;
    var map = null;
    try {
      map = {};
      FT.swisskoRows(st).forEach(function (r) { map[r.tid] = r; });
    } catch (e) { map = null; }
    _skoCache = { st: st, key: key, map: map };
    return map;
  }
  /* 状态徽章（V1.0.19.176 权威口径）：结束=最终真实结果（名次优先于阈值，与下阶段 topN 消费一致）；
     进行中=数学锁定（swissLocks 同向保守），未定不打标——杜绝"显示已晋级实际被淘汰"与冻结态 */
  var _skoSF = { fp: null, map: null };
  function skoState(t, st, r) {
    var cut = null;
    try { var qi = qualInfo(t, st); cut = qi && qi.cut ? qi.cut : null; } catch (e) { cut = null; }
    var ms = st.matches || [], fpn = 0;
    for (var i = 0; i < ms.length; i++) {
      fpn += (ms[i].sa || 0) * 7 + (ms[i].sb || 0) * 13 + (ms[i].status === 'done' ? 1 : 0);
    }
    /* fp 必须带 cut 签名：切线来自下游拓扑（下游阶段创建/改条目不改本阶段比分），
       旧版只看比分指纹 → 「先开榜后建淘汰赛」的榜缓存住 cut=null 的阈值口径徽章
       （第7名 3-2 显示已晋级），改分前一直不刷新（问题4 真机根因）。 */
    var fp = st.id + '|' + (st.status || '') + '|' + ms.length + '|' + fpn + '|cut:' +
      (cut ? cut.mode + ':' + (cut.n != null ? cut.n : (cut.k != null ? cut.k : '')) : '-');
    if (_skoSF.fp !== fp) { _skoSF.fp = fp; _skoSF.map = FT.swisskoStates(st, cut); }
    var s = _skoSF.map && _skoSF.map[r.tid];
    return s || { cls: 'run', txt: '' };
  }

  function mrow(t, st, m) {
    var noHTML = matchNoHTML(st, m);
    var grpNo = !!(noHTML && (st.type === 'rr' || st.type === 'swiss' || st.type === 'swissko'));
    var cls = 'mrow st-' + m.status + (noHTML ? ' has-no' : '') + (grpNo ? ' grp-no' : '');
    /* 显示侧序（boxSides）：混源掉落框走得更远的一侧排前（横排=左/首位）；只换显示，数据侧不变 */
    var ord = boxSides(st, m), f1 = ord[0], f2 = ord[1];
    var n1 = sideDisp(st, m, f1), n2 = sideDisp(st, m, f2);
    var sc1 = f1 === 1 ? m.sa : m.sb, sc2 = f2 === 1 ? m.sa : m.sb;
    var score = '', act = '';

    if (m.status === 'pending') {
      score = '<span class="vs">对阵待定</span>';
    } else if (m.status === 'skipped') {
      score = '<span class="vs">' +
        (m.ee === 'in' ? '已出线，跳过' : m.ee === 'out' ? '已出局，跳过' : '不适用') + '</span>';
    } else if (m.status === 'bye') {
      score = '<span class="vs">轮空</span>';
    } else if (m.status === 'done') {
      // 胜方比分绿色、负方暗白（V0.30.1）；比分随显示侧序换位（sc1=sc_首位侧）
      var s1c = sc1 > sc2 ? ' win' : (sc1 < sc2 ? ' lose' : '');
      var s2c = sc2 > sc1 ? ' win' : (sc2 < sc1 ? ' lose' : '');
      score = '<span class="sc' + s1c + '">' + sc1 + '</span><span class="vs">:</span><span class="sc' + s2c + '">' + sc2 + '</span>' +
        (m.handicap ? ' <span class="dim" title="' + handiWho(st, m) + '大分 1:0 起步（比分已含让 1）">（让1）</span>' : '');
      act = '<button class="btn-mini" data-act="score" title="修改比分">✎ 改</button>';
    } else { // ready
      score = '<span class="sc dim">–</span><span class="vs">:</span><span class="sc dim">–</span>' +
        (m.handicap ? ' <span class="dim" title="' + handiWho(st, m) + '大分 1:0 起步">（让1）</span>' : '');
      act = '<button class="btn-mini ok" data-act="score" title="录入比分">✓ 录入</button>';
    }
    var w1 = isWinner(m, f1) ? ' win' : '';
    var w2 = isWinner(m, f2) ? ' win' : '';
    if ((st.type === 'rr' || st.type === 'swiss' || st.type === 'swissko') && (m.status === 'ready' || m.status === 'done')) {
      act += '<button class="btn-mini" data-act="score" data-mode="maps" title="每盘明细（自动算大分）">盘</button>';
    }
    var t1id = (m.status === 'ready' || m.status === 'done' || m.status === 'bye') ? (f1 === 1 ? m.t1 : m.t2) : null;
    var t2id = (m.status === 'ready' || m.status === 'done' || m.status === 'bye') ? (f2 === 1 ? m.t1 : m.t2) : null;
    // 高亮队伍（V1.1.42）：本场涉及高亮队 → 行淡描边 + 该队名主题色加粗；只加标记，不改其他队观感
    var h1 = hlHasTid(t1id) || hlHasName(n1), h2 = hlHasTid(t2id) || hlHasName(n2);
    // 特殊瑞士轮：队名后挂 W-L；已定（晋级/淘汰）再挂状态 badge（进行中不重复标注）
    var sko = st.type === 'swissko' ? swisskoRecMap(st) : null;
    function skoHTML(tid) {
      if (!sko || !tid || !sko[tid]) return '';
      var r = sko[tid], s = skoState(t, st, r);
      var out = ' <span class="dim">' + r.w + '-' + r.l + (r.d ? '-' + r.d : '') + '</span>';
      if (s.txt) out += ' <span class="badge ' + s.cls + '">' + s.txt + '</span>';
      return out;
    }
    return '<div class="' + cls + (h1 || h2 ? ' hl' : '') + '" data-mid="' + m.id + '">' +
      noHTML +
      '<span class="tn a' + w1 + (h1 ? ' hl' : '') + '"' + (t1id ? ' data-act="team-card" data-tid="' + t1id + '"' : '') + '>' + esc(n1) + skoHTML(t1id) + '</span>' +
      '<span class="score">' + (m.stage === 'tiebreak' ? '<span class="dim" title="同分加赛">〔同分加赛〕</span>' : '') + score + '</span>' +
      '<span class="tn b' + w2 + (h2 ? ' hl' : '') + '"' + (t2id ? ' data-act="team-card" data-tid="' + t2id + '"' : '') + '>' + esc(n2) + skoHTML(t2id) + '</span>' +
      '<span class="mact">' + act + '</span></div>';
  }

  function isWinner(m, which) {
    if (m.status !== 'done' && m.status !== 'bye') return false;
    var w = FT.winnerOf(m);
    var tid = which === 1 ? m.t1 : m.t2;
    return !!w && w === tid;
  }

  function sideDisp(st, m, which) {
    var s = which === 1 ? m.s1 : m.s2;
    function nameOf(tid) {
      if (!tid) return '—';
      if (previewOrg && previewOrg[tid]) return previewOrg[tid]; // 预览席位：上阶段名+组内名次
      var tm = findTeam(CT, tid);
      return tm ? tm.name : '—';
    }
    if (m.status === 'ready' || m.status === 'done' || m.status === 'bye') {
      return nameOf(which === 1 ? m.t1 : m.t2);
    }
    if (s.tid) return nameOf(s.tid);
    /* 跨组精确排名符号席位 {gr,r}：显示「A组第1名」（组完赛解析出队后走上面的实名分支） */
    if (s.gr != null && s.r != null) {
      return String.fromCharCode(65 + (s.gr % 26)) + '组第' + s.r + '名';
    }
    if (s.fm) {
      var src = FT.findMatch(st, s.fm);
      // 穿透隐藏的轮空/空轮直通场：沿其真实一侧继续解析（V0.30.1）
      var guard = 0;
      while (src && isPassMatch(st, src) && guard++ < 12) {
        var realS = sideNever(st, src.s1, 0) ? src.s2 : src.s1;
        if (realS.tid) return nameOf(realS.tid); // 直通到队伍
        if (!realS.fm) { src = null; break; }
        s = realS;
        src = FT.findMatch(st, realS.fm);
      }
      if (src) {
        // 来源已分出 → 显示真实队伍名（轮空负方不存在 → —）
        if (src.status === 'done' || src.status === 'bye') {
          if (s.ft === 'a') return nameOf(src.t1);
          if (s.ft === 'b') return nameOf(src.t2);
          if (s.ft === 'seriesW') {
            if (src.status === 'done') {
              var inf = FT.seriesInfo(src.series, FT.indexById(st.matches));
              if (inf && inf.done) return nameOf(inf.winner);
            }
            return '败组决赛胜者';
          }
          var tid2 = s.ft === 'w' ? FT.winnerOf(src) : FT.loserOf(src);
          return nameOf(tid2);
        }
        if (src.status !== 'skipped') {
          if (s.ft === 'seriesW') return '败组决赛胜者';
          if (s.ft === 'a' || s.ft === 'b') return '待定';
          /* 败者组来源编号（V1.1.42）：胜者组来源（WB→败者组、WB→总决赛/季军赛等跨支架）
             按比赛编号标注「N的败者 / N的胜者」，明确是谁打下来的位置；
             败者组内并行推进/合并（含败者组决赛→总决赛）不加编号，沿用轮次名
             （编号关闭或该场无编号时回退旧文案） */
          if (src.stage === 'wb' && m.stage !== 'wb' && stageNoOn(st)) {
            var srcNoMap = stageNoMap(st);
            var srcNo = srcNoMap ? srcNoMap[src.id] : null;
            if (srcNo != null) return srcNo + (s.ft === 'w' ? '的胜者' : '的败者');
          }
          return (s.ft === 'w' ? '胜者' : '负者') + '·' + shortLabel(st, src);
        }
      }
    }
    return '待定';
  }

  /* ---------- 积分榜 ---------- */
  function collectBlocks(arrs) {
    var out = [];
    arrs.forEach(function (a) { (a.manualBlocks || []).forEach(function (b) { out.push(b); }); });
    return out;
  }
  function mrankCell(tid) {
    var has = _blocks.some(function (b) { return b.some(function (r) { return r.tid === tid; }); });
    if (!has) return '';
    return '<td class="mrank">' +
      '<button class="btn-mini" data-act="mrank-up" data-tid="' + tid + '" title="上移">↑</button>' +
      '<button class="btn-mini" data-act="mrank-down" data-tid="' + tid + '" title="下移">↓</button></td>';
  }
  function rankBar(t, st) {
    var chain = FT.chainOf(st);
    var summary = chain.map(function (c) { return FT.TB_RULES[c]; }).join(' → ') + ' → 种子顺位';
    return '<div class="rankbar">' +
      '<span class="ranksum">排名：<b>' + (FT.rankByOf(st) === 'wins' ? '按胜场' : '按积分') + '</b>' +
      ' · 同分依次：<span class="chain">' + esc(summary) + '</span></span>' +
      '<button class="btn-mini" data-act="toggle-rank">' + (showRankCfg ? '收起规则' : '调整规则') + '</button>' +
      '</div>' +
      (showRankCfg ? '<div class="subpanel">' + rankCfgHTML(t, st) + '</div>' : '');
  }

  /* 截至某轮的名次变化：↑上升 ↓下降 —持平 */
  function chgCell(prevRows, tid, curIdx) {
    if (!prevRows) return '';
    var prevIdx = -1;
    prevRows.forEach(function (r, i) { if (r.tid === tid) prevIdx = i; });
    if (prevIdx < 0) return '<td class="chg new">新</td>';
    var d = prevIdx - curIdx;
    if (d > 0) return '<td class="chg up">↑' + d + '</td>';
    if (d < 0) return '<td class="chg down">↓' + (-d) + '</td>';
    return '<td class="chg same">—</td>';
  }

  /* ---------- 同分规则 → 积分榜列（选了几条规则就显示几列） ---------- */
  function signNum(x) { return (x >= 0 ? '+' : '') + x; }

  function oppDispVal(v) {
    v = Number(v) || 0;
    return String(Math.round(v * 100) / 100);
  }

  function ruleCellVal(rule, r, ctx) {
    switch (rule) {
      case 'h2h': return ctx.h2h && ctx.h2h[r.tid] != null ? String(ctx.h2h[r.tid]) : '<span class="dim">—</span>';
      case 'md': return signNum((r.mw || 0) - (r.ml || 0));
      case 'mw': return (r.mw || 0) + ':' + (r.ml || 0);
      case 'rd': return signNum((r.rfor || 0) - (r.ragainst || 0));
      case 'rw': return (r.rfor || 0) + ':' + (r.ragainst || 0);
      case 'opp': return oppDispVal(r.oppPts != null ? r.oppPts : (r.buchholz || 0));
      case 'winrate': return r.played ? (100 * r.w / r.played).toFixed(1) + '%' : '—';
      case 'pts': return String(r.pts || 0);
      case 'wins': return String(r.w || 0);
      default: return '';
    }
  }

  function chainHead(chain) {
    return chain.map(function (c) {
      var name = FT.TB_RULES[c] || c;
      var title = '';
      if (c === 'md') title = ' title="赢盘数之差"';
      else if (c === 'mw') title = ' title="赢盘数总和（大分）"';
      else if (c === 'rd') title = ' title="每盘明细净胜，无明细退回大分"';
      else if (c === 'rw') title = ' title="每盘明细合计（盘分）"';
      else if (c === 'h2h') title = ' title="与同分对手的直接对话；前面规则已分出时显示横线，数字随排名口径（积分/胜场）"';
      else if (c === 'winrate') title = ' title="胜场 / 已赛场次"';
      return '<th' + title + '>' + esc(name) + '</th>';
    }).join('');
  }

  function chainCells(chain, r, ctx) {
    return chain.map(function (c) {
      if (c === 'manual') return mrankCell(r.tid);
      return '<td>' + ruleCellVal(c, r, ctx) + '</td>';
    }).join('');
  }

  /* 与同分对手的直接对话（V1.0.0.52）：
   * ① 按需显示——chain 中 h2h 之前的规则仍并列才出数字，已分出 → 横线；
   * ② 口径随排名依据——积分排序显示交手积分；胜场排序胜 1 负 0（平 0.5）；
   * ③ through 视角——回看第N轮只统计截至该轮的完赛。 */
  function h2hColVals(st, rows, rankBy, chain, through) {
    var base = rankBy === 'wins' ? function (r) { return r.w; } : function (r) { return r.pts; };
    var c = st.config || {};
    function num(v, dft) { return v != null && v !== '' && !isNaN(Number(v)) ? Number(v) : dft; }
    var cum = c.mapPtsMode === 'cumulative';
    var winPts = num(c.winPts, 1) + (cum ? 0 : num(c.mapWinPts, 0));
    var drawPts = num(c.drawPts, winPts / 2) + (cum ? 0 : num(c.mapDrawPts, 0));
    var mWin = num(c.mapWinPts, 0), mDraw = num(c.mapDrawPts, 0);
    var hi = chain ? chain.indexOf('h2h') : -1;
    var before = hi > 0 ? chain.slice(0, hi) : []; // h2h 之前的同分规则
    // 前面规则的可比较值（同值 = 仍并列；字符串口径与表内一致）
    function beforeVal(rule, r) {
      if (rule === 'manual') return st.manualOrder ? String(st.manualOrder.indexOf(r.tid)) : 'x';
      return ruleCellVal(rule, r, { h2h: {} });
    }
    var res = {};
    rows.forEach(function (r) {
      var tied = rows.filter(function (x) {
        if (x.tid === r.tid || base(x) !== base(r)) return false;
        for (var bi = 0; bi < before.length; bi++) {
          if (beforeVal(before[bi], x) !== beforeVal(before[bi], r)) return false;
        }
        return true;
      });
      if (!tied.length) { res[r.tid] = null; return; } // 前面规则已分出 / 无同分 → 横线
      var tiedIds = {};
      tied.forEach(function (x) { tiedIds[x.tid] = 1; });
      var s = 0, any = false;
      st.matches.forEach(function (m) {
        if (m.status !== 'done') return;
        if (through != null && m.round > through) return;
        var opp = m.t1 === r.tid ? m.t2 : (m.t2 === r.tid ? m.t1 : null);
        if (!opp || !tiedIds[opp]) return;
        any = true;
        if (rankBy === 'wins') { // 胜场口径：胜 1 负 0（平 0.5）
          if (m.sa > m.sb) { if (m.t1 === r.tid) s += 1; }
          else if (m.sa < m.sb) { if (m.t2 === r.tid) s += 1; }
          else s += 0.5;
          return;
        }
        if (m.sa > m.sb) { if (m.t1 === r.tid) s += winPts; }
        else if (m.sa < m.sb) { if (m.t2 === r.tid) s += winPts; }
        else s += drawPts;
        if (cum) { // 每图累计口径
          var mo = FT.mapOutcome(m);
          s += (m.t1 === r.tid ? mo.wa * mWin + mo.da * mDraw
            : mo.wb * mWin + mo.db * mDraw);
        }
      });
      res[r.tid] = any ? s : null;
    });
    return res;
  }

  /* 逐轮战绩格（循环/瑞士）：每轮 胜/负/平/轮空 + 比分；未打/未生成 = –
   * through != null 时只统计到该轮（配合「截至第N轮」视图） */
  function roundResultCells(st, stageName, through) {
    var maxR = -1;
    st.matches.forEach(function (m) {
      if (m.stage !== stageName) return;
      if (through != null && m.round > through) return;
      if (m.round > maxR) maxR = m.round;
    });
    if (through != null) maxR = Math.max(maxR, through); // 未来轮显示 –
    var cells = {};
    if (maxR < 0) return { cells: cells, count: 0 };
    function get(tid) {
      if (!cells[tid]) {
        cells[tid] = [];
        for (var i = 0; i <= maxR; i++) cells[tid].push({ txt: '–', cls: 'rc-dim' });
      }
      return cells[tid];
    }
    st.matches.forEach(function (m) {
      if (m.stage !== stageName) return;
      if (through != null && m.round > through) return;
      if (m.status === 'bye') {
        var bt = m.t1 || m.t2;
        if (bt) get(bt)[m.round] = { txt: '轮空', cls: 'rc-bye' };
        return;
      }
      if (m.status !== 'done' || !m.t1 || !m.t2) return;
      [[m.t1, m.sa, m.sb], [m.t2, m.sb, m.sa]].forEach(function (pair) {
        var mine = pair[1], opp = pair[2];
        var cls = mine > opp ? 'rc-win' : mine < opp ? 'rc-loss' : 'rc-draw';
        get(pair[0])[m.round] = { txt: mine + ':' + opp, cls: cls, mid: m.id };
      });
    });
    return { cells: cells, count: maxR + 1 };
  }

  function roundColsHead(rc) {
    var out = '';
    for (var i = 0; i < rc.count; i++) {
      out += '<th title="第 ' + (i + 1) + ' 轮">R' + (i + 1) + '</th>';
    }
    return out;
  }
  function roundColsRow(rc, tid) {
    var list = rc.cells[tid];
    if (!list) {
      list = [];
      for (var i = 0; i < rc.count; i++) list.push({ txt: '–', cls: 'rc-dim' });
    }
    return list.map(function (c) {
      // 比分格可点 → 打开该场明细（V1.0.3.72）
      var attrs = c.mid ? ' data-act="jump-match" data-mid="' + c.mid + '" title="查看/修改本场比分详情"' : '';
      return '<td class="rc ' + c.cls + '"' + attrs + '>' + c.txt + '</td>';
    }).join('');
  }

  /* ---------- 晋级线 / 轮空线 / 附加赛线（基于下一阶段的来源配置） ---------- */
  /* 本阶段的晋级信息：消费门票的阶段（跳过附加赛）+ 附加赛名次范围 + 轮空信息 */
  /* 下一节点来源 → 切线（旧单阶段口径逐字保留：perGroup/topN/topKPlusPlayin/all/manual） */
  function cutFromSrc(src, consumer) {
    if (src.mode === 'perGroup') return { mode: 'perGroup', k: Math.max(1, parseInt(src.perGroup, 10) || 2) };
    if (src.mode === 'topN') return { mode: 'topN', n: Math.max(1, parseInt(src.n, 10) || 4) };
    if (src.mode === 'topKPlusPlayin') return { mode: 'perGroup', k: Math.max(1, parseInt(src.perGroup, 10) || 2) };
    if (src.mode === 'all') return { mode: 'all' };
    if (src.mode === 'manual') return { mode: 'manual', ids: (consumer && consumer.teamIds) || [] };
    return null;
  }

  /* 隔代消费者区带收集（问题1 / 设计总纲 §4 渲染侧）：遍历 nodeSeq 中本阶段之后的全部下游节点
     （阶段 + 块，块含 blk.src 与各子阶段 src），收集条目里指名本阶段（sid === st.id）的：
       · rankRange / perGroupRange → 附加赛区带（多消费者叠加：区间取并集 min from / max to）；
       · topN / perGroupTopN → 晋级区带（仅在紧邻消费没给出 cut 时兜底，紧邻优先）。
     此前只看紧邻下一节点 →「第一阶段 → 淘汰赛 → 附加赛」里附加赛直接指名第一阶段的隔代条目
     永远看不到，第一阶段榜上黄线/黄区整条缺失（附加赛不只是上一个阶段的附加赛，
     是上一个或几个阶段的附加赛——见设计总纲）。取数侧 Stage.quotaEntries/computeQuota 本就按
     条目 sid 定位任意上游阶段，本函数让渲染与取数两头一致。 */
  function downstreamQualZones(t, st) {
    if (!t || !st) return null;
    var seq = null;
    try { seq = Stage.nodeSeq(t); } catch (e) { return null; }
    if (!seq || !seq.length) return null;
    var pos = -1;
    for (var i = 0; i < seq.length; i++) {
      var n = seq[i];
      if (n.type === 'stage' ? n.st === st : (n.stages || []).indexOf(st) >= 0) { pos = i; break; }
    }
    if (pos < 0) return null;
    var zf0 = 0, zt0 = 0, anyZ = false, cut = null;
    function scanSrc(src) {
      if (!src || src.mode !== 'quota' || !Array.isArray(src.items)) return;
      for (var k = 0; k < src.items.length; k++) {
        var it = src.items[k] || {};
        if (it.sid !== st.id) continue;
        if (it.mode === 'rankRange' || it.mode === 'perGroupRange') {
          var zf = Math.max(1, parseInt(it.from, 10) || 3);
          var zt = Math.max(zf, parseInt(it.to, 10) || zf);
          if (!anyZ) { zf0 = zf; zt0 = zt; anyZ = true; }
          else { if (zf < zf0) zf0 = zf; if (zt > zt0) zt0 = zt; }
        } else if (!cut && (it.mode === 'topN' || it.mode === 'perGroupTopN')) {
          var kn = Math.max(1, parseInt(it.n, 10) || 4);
          cut = it.mode === 'perGroupTopN' ? { mode: 'perGroup', k: kn } : { mode: 'topN', n: kn };
        }
      }
    }
    for (var j = pos + 1; j < seq.length; j++) {
      var nd = seq[j];
      if (nd.type === 'block') {
        scanSrc(nd.blk && nd.blk.src);
        (nd.stages || []).forEach(function (s2) { if (s2) scanSrc(s2.src); });
      } else if (nd.st) scanSrc(nd.st.src);
    }
    if (!anyZ && !cut) return null;
    return { pi: anyZ ? { from: zf0, to: zt0 } : null, cut: cut };
  }

  function qualInfo(t, st) {
    /* 交叉淘汰赛·第一阶段榜单（虚拟子阶段，不在 t.stages 里）：
       晋级线 = 每组前 K（cross.cutK，单池即总榜前 K），与 perGroup 切线同口径渲染；
       阶段整体的下游消费（下一节点 topN = 阶段二出线）照旧走下方 nextNodeOf 分支。 */
    if (st && st._cross === 1) {
      var crQ = (st.config && st.config.cross) || {};
      var kQ = parseInt(crQ.cutK, 10) || 2;
      var cutQ = isGroupedStage(st) ? { mode: 'perGroup', k: kQ } : { mode: 'topN', n: kQ };
      /* 三区带接线（纯渲染；此前 early-return 把 playin/bye 恒置 null → 第一阶段榜上轮空线/蓝、
         败者组晋级色、附加赛区带整条缺失，只有晋级/淘汰两类能画）：
         · 附加赛黄区 = 与真实阶段同源（下游条目按本阶段 id 指名，两处 id 相同）；
         · 轮空/败者组 = 消费方 = 本阶段自身（第二段配置同在 st.config）→ calcBye 与来源榜完全同口径
           （waveByeLive 现场解析覆盖过期键、lbEntryTids 直入、pow2 估算）。 */
      var byeQ = null, playinQ = null, consumerQ = null;
      var realQ = null;
      for (var iqQ = 0; iqQ < ((t && t.stages) || []).length; iqQ++) {
        if (t.stages[iqQ].id === st.id) { realQ = t.stages[iqQ]; break; }
      }
      if (realQ) {
        consumerQ = realQ;
        try { var qiRQ = qualInfo(t, realQ); if (qiRQ) playinQ = qiRQ.playin; } catch (eQ) { playinQ = null; }
        byeQ = calcBye(t, st, realQ);
      }
      return { cut: cutQ, playin: playinQ, bye: byeQ, consumer: consumerQ };
    }
    var idx = t.stages.indexOf(st);
    if (idx < 0) return null;
    /* 「下一阶段」改按节点序找（DESIGN §2，V1.0.9.127）：大阶段整体是一个节点；
       除「下一阶段怎么找」外，晋级线/轮空/附加赛/手动标记/钉死层级口径全部保持原样。 */
    var nd = Stage.nextNodeOf(t, st);
    if (!nd) return null;
    var playin = null;
    var consumer = null;
    var src = null;
    var isSub = !!st.blockId;
    /* 串联块（§9 附加赛大阶段）：非末子的下游 = 下一子阶段（nextNodeOf 节点感知已给出），
       切线/黄区 = 其 quota 条目里指名本阶段的条目；末子与普通块走原有逻辑（逐字保留）。 */
    var serialNext = null;
    if (isSub && nd.type === 'stage') {
      var blkS = Stage.getBlock(t, st.blockId);
      if (blkS && blkS.kind === 'playin') {
        var subsS = Stage.stagesOfBlock(t, st.blockId);
        if (subsS.length && subsS[subsS.length - 1] !== st) serialNext = nd.st;
      }
    }
    var pastPlayin = false; // 已穿过串联块（§9）向块后节点取直通门票（症状1）
    if (serialNext && serialNext.kind !== 'playin') {
      consumer = serialNext;
      src = consumer.src || {};
    } else if (nd.type === 'block') {
      src = nd.blk.src || {}; // 下一节点是大阶段：其填充来源 = 喂给它的前一阶段的晋级/淘汰线
      /* 串联块（§9 附加赛大阶段）：块 fill 只回答「谁进附加赛」（黄区），不是直通晋级线——
         直通门票与消费方在块之后的节点。与单阶段 playin 分支同构地向后看一层：
         否则上游子阶段的 cut/consumer 全丢（症状1：甲/乙组晋级线被冲烂）。 */
      if (nd.blk.kind === 'playin') {
        pastPlayin = true;
        var subsP = Stage.stagesOfBlock(t, nd.blk.id);
        var lastP = subsP[subsP.length - 1];
        var ndP = lastP ? Stage.nextNodeOf(t, lastP) : null;
        if (src.mode === 'quota' && Array.isArray(src.items)) {
          // 块 fill 的配额条目指名本阶段的 rankRange = 黄区（逐条精确，不看取名次来源）
          for (var zqP = 0; zqP < src.items.length; zqP++) {
            var zitP = src.items[zqP] || {};
            if (zitP.sid !== st.id || (zitP.mode !== 'rankRange' && zitP.mode !== 'perGroupRange')) continue;
            var zfP = Math.max(1, parseInt(zitP.from, 10) || 3);
            var ztP = Math.max(zfP, parseInt(zitP.to, 10) || zfP);
            playin = { from: zfP, to: ztP };
          }
        } else if (src.mode === 'rankRange' || src.mode === 'topN') {
          // 单值 fill（topN/rankRange）只喂给「前一节点的末子」（blockSrcTeams 同口径）→ 黄区只画在取名次来源上
          var feedP = !isSub;
          if (isSub) {
            var sbP = Stage.stagesOfBlock(t, st.blockId);
            feedP = !!(sbP.length && sbP[sbP.length - 1] === st);
          }
          if (feedP) {
            if (src.mode === 'rankRange') {
              var zfR = Math.max(1, parseInt(src.from, 10) || 3);
              var ztR = Math.max(zfR, parseInt(src.to, 10) || zfR);
              playin = { from: zfR, to: ztR };
            } else {
              var znP = Math.max(1, parseInt(src.n, 10) || 4);
              playin = { from: 1, to: znP };
            }
          }
        }
        if (!ndP) return { cut: null, playin: playin, bye: null, consumer: null };
        if (ndP.type === 'block') src = ndP.blk.src || {};
        else { consumer = ndP.st; src = consumer.src || {}; }
      }
    } else {
      var next = nd.st;
      if (next.kind === 'playin') {
        if (next.src && next.src.mode === 'rankRange') {
          var f = Math.max(1, parseInt(next.src.from, 10) || 3);
          var tt = Math.max(f, parseInt(next.src.to, 10) || 4);
          playin = { from: f, to: tt };
        } else if (next.src && next.src.mode === 'quota' && Array.isArray(next.src.items)) {
          // 串联块里插入的附加赛子阶段（§9）：其 quota 条目中指名本阶段的 rankRange = 黄区
          for (var zq = 0; zq < next.src.items.length; zq++) {
            var zit = next.src.items[zq] || {};
            if (zit.sid !== st.id || (zit.mode !== 'rankRange' && zit.mode !== 'perGroupRange')) continue;
            var zf = Math.max(1, parseInt(zit.from, 10) || 3);
            var zt = Math.max(zf, parseInt(zit.to, 10) || zf);
            playin = { from: zf, to: zt };
          }
        }
        var nd2 = Stage.nextNodeOf(t, next);
        if (!nd2) return { cut: null, playin: playin, bye: null, consumer: null };
        if (nd2.type === 'block') src = nd2.blk.src || {};
        else { consumer = nd2.st; src = consumer.src || {}; }
      } else {
        consumer = next;
        src = consumer.src || {};
      }
    }
    var cut = null;
    if (src.mode === 'quota') {
      // 配额来源（§3）：晋级线 = 指名本阶段的条目的 topN；rankRange 条目 = 附加赛黄区
      var qItems = src.items || [];
      for (var qj = 0; qj < qItems.length; qj++) {
        var qit = qItems[qj] || {};
        if (qit.sid !== st.id) continue;
        if (qit.mode === 'rankRange' || qit.mode === 'perGroupRange') {
          // 名次区间条目（perGroupRange = 组内名次口径，tintPlayin 直接复用）→ 附加赛黄区
          var qf = Math.max(1, parseInt(qit.from, 10) || 3);
          var qt = Math.max(qf, parseInt(qit.to, 10) || qf);
          playin = { from: qf, to: qt };
        } else if (qit.mode === 'perGroupTopN') {
          // 取小组前N：来源侧每个内部组各画一条前N晋级线（复用 perGroup 切线渲染）
          cut = { mode: 'perGroup', k: Math.max(1, parseInt(qit.n, 10) || 4) };
        } else {
          cut = { mode: 'topN', n: Math.max(1, parseInt(qit.n, 10) || 4) };
        }
      }
      // 找不到指名本阶段的条目 → 无下游消费（cut=null）
    } else if (isSub) {
      // 子阶段：非配额下游没有逐条指名 → 不画线；块内非末子阶段无下游消费节点（cut=null，§2）。
      // 末子阶段是块的对外名次来源 → 可吃下一节点（块）的 src。
      var subsB = Stage.stagesOfBlock(t, st.blockId);
      // pastPlayin：src 已换成块后节点的来源，不能再套「末子吃本块 fill」规则
      if (!pastPlayin && nd.type === 'block' && subsB.length && subsB[subsB.length - 1] === st) cut = cutFromSrc(src, consumer);
    } else {
      cut = cutFromSrc(src, consumer);
    }
    // 附加赛阶段自己的门票 = 消费阶段里的「附加赛前 X 名」
    // 分组附加赛 → 每组前 X（与来源计算一致）；单组 → 总榜前 X（V0.37.41）
    if (st.kind === 'playin' && src.mode === 'topKPlusPlayin') {
      var piX = Math.max(1, parseInt(src.pi, 10) || 1);
      cut = isGroupedStage(st) ? { mode: 'perGroup', k: piX } : { mode: 'topN', n: piX };
    }
    /* 隔代消费者区带叠加（问题1）：下游所有指名本阶段的区间条目 → 黄区并集；
       紧邻消费没给出晋级线时，下游指名本阶段的前N条目兜底（紧邻优先，逐字保留既有口径）。 */
    try {
      var dzQ = downstreamQualZones(t, st);
      if (dzQ) {
        if (dzQ.pi) playin = playin
          ? { from: Math.min(playin.from, dzQ.pi.from), to: Math.max(playin.to, dzQ.pi.to) }
          : dzQ.pi;
        if (!cut && dzQ.cut) cut = dzQ.cut;
      }
    } catch (eDZ) { /* 区带收集失败不影响既有渲染 */ }
    /* 轮空跨代收集（问题1③ / 与黄区同口径）：紧邻消费方没有轮空（附加赛无轮空、
       消费方不是淘汰型、块后直通消费未走到淘汰赛）时，向后遍历 nodeSeq 找第一个淘汰型
       消费方（跳过附加赛 kind='playin' 与附加赛块）解析轮空 —— 晋级/轮空/黄区三者同口径，
       非紧邻下游淘汰赛的轮空不再丢失（CDH 前排轮空蓝）。 */
    var bye = (cut && consumer) ? calcBye(t, st, consumer) : null;
    if (!bye) {
      try {
        var seqB = Stage.nodeSeq(t), posB = -1;
        for (var ib = 0; ib < seqB.length; ib++) {
          var nb = seqB[ib];
          if (nb.type === 'stage' ? nb.st === st : (nb.stages || []).indexOf(st) >= 0) { posB = ib; break; }
        }
        if (posB >= 0) {
          for (var jb = posB + 1; jb < seqB.length && !bye; jb++) {
            var ndb = seqB[jb];
            if (ndb.type === 'block') {
              if (ndb.blk && ndb.blk.kind === 'playin') continue; // 附加赛大阶段自身无轮空
              var subsB2 = ndb.stages || [];
              for (var cb = 0; cb < subsB2.length && !bye; cb++) bye = byeFromCand(t, st, subsB2[cb]);
            } else if (ndb.st) bye = byeFromCand(t, st, ndb.st);
          }
        }
      } catch (eB) { /* 跨代轮空收集失败不影响既有渲染 */ }
    }
    return { cut: cut, playin: playin, bye: bye, consumer: consumer };
  }

  /* 跨代轮空候选（收录闸门，问题：四阶段链里第4阶段的败者组直入被算到第1阶段榜）：
     淘汰型（single/double/triple/crossover）+ 非附加赛 + **其配额条目必须指名本阶段**
     （存在 sid === st.id 的条目）—— 条目只指名别的阶段（如只指名第2/3阶段的 lbStart 消费方）
     说明该消费者的轮空/败者组直入与本阶段无关 → 不收集（ql-lb/ql-bye = 0 行）；
     条目指名本阶段的真实场景（淘汰赛条目={swissko,topN6}）照常工作。
     注意：只收紧跨代 walk；紧邻主消费方的 calcBye 口径不变（旧单阶段链 src 多为
     topN/all 无条目语义，收紧会破坏既有轮空口径）。 */
  function byeFromCand(t, st, sB) {
    if (!sB || sB.kind === 'playin') return null;
    if (sB.type !== 'single' && sB.type !== 'double' && sB.type !== 'triple' && sB.type !== 'quad' && sB.type !== 'crossover' && sB.type !== 'ladder' && sB.type !== 'king') return null;
    if (!srcNamesStage(sB, st)) return null;
    try { return calcBye(t, st, sB) || null; } catch (eC) { return null; }
  }
  /* 下游消费者的配额条目是否指名本阶段（跨代轮空/败者组直入的收录闸门，
     与 downstreamQualZones 的 sid===st.id 口径一致） */
  function srcNamesStage(sB, st) {
    var src = sB && sB.src;
    if (!src || src.mode !== 'quota' || !Array.isArray(src.items)) return false;
    for (var iS = 0; iS < src.items.length; iS++) {
      var itS = src.items[iS];
      if (itS && itS.sid === st.id) return true;
    }
    return false;
  }

  /* 轮空/败者组开局（qualInfo 共用口径）：consumer = 下游消费阶段。
     交叉第一阶段榜（_cross=1）以本阶段自身（第二段 elimType/轮空来源/lbStart 配置同在 st.config）
     为消费方复用同一套现场解析/估算 —— 纯渲染接线，引擎键与配置零改动。 */
  function calcBye(t, st, consumer) {
    var bye = null;
    /* 分级挑战赛（含交叉淘汰第二阶段选分级挑战）：轮空不是签位空槽，而是「首轮不作战的种子」——
     * 非分半：只有最底两名打首轮，其余全部轮空；分半区：每个半区各自除最底两名外都轮空；
     * 挑战赛自身分组（config.groups>1）时各组独立判定；上游多小组时按实际喂入顺序（每组前K交错）落位。
     * 这里只产出上游榜单着色的受惠名单/落位，不改挑战链生成结构（引擎本就只让最底两名先打）。 */
    var cType = consumer && consumer.type;
    var ladderConsumer = !!consumer && (cType === 'ladder' ||
      (cType === 'crossover' && ((((consumer.config || {}).cross) || {}).elimType) === 'ladder'));
    if (ladderConsumer) {
      var lTeams = [];
      try {
        lTeams = cType === 'crossover' ? (crossPhase2Pool(consumer) || [])
          : (Stage.previewSrc(t, consumer) || (consumer.teamIds || []).slice());
      } catch (eL) { lTeams = (consumer.teamIds || []).slice(); }
      if (!lTeams.length) lTeams = (consumer.teamIds || []).slice();
      var nL = lTeams.length;
      if (nL < 2) return null;
      var lCfg = consumer.config || {};
      var lG = 1;
      if (cType === 'ladder') {
        lG = UT.clamp(parseInt(lCfg.groups, 10) || 1, 1, 16);
        lG = Math.min(lG, Math.max(1, Math.floor(nL / 2)));
      }
      var lMap = {}, lRecips = [];
      for (var giL = 0; giL < lG; giL++) {
        var subL = [];
        for (var ixL = giL; ixL < nL; ixL += lG) subL.push(lTeams[ixL]); // 与 Stage.start autoGroups 同款轮转分组
        var byL = [];
        try { byL = FT.ladderByeTids(subL, lCfg) || []; } catch (eLB) { byL = []; }
        for (var biL = 0; biL < byL.length; biL++) {
          if (!lMap[byL[biL]]) { lMap[byL[biL]] = 1; lRecips.push(byL[biL]); }
        }
      }
      if (!lRecips.length) return null;
      /* 轮空落位（进行中「最坏仍锁定轮空」判定用）：总名次（单池/分组整体前N）与
       * 组内名次（分组每组前N）各存一份。分半时轮空位可能不连续（如 7 队分半=1/2/4），
       * 故用位置集合而非单一阈值。 */
      var lPos = {}, lPosG = {};
      var stGrpL = isGroupedStage(st);
      try {
        var plL = FT.placements(st) || [];
        for (var piL = 0; piL < plL.length; piL++) if (lMap[plL[piL]]) lPos[piL + 1] = true;
        if (stGrpL) {
          var lRowsG = FT.groupRows(st) || [];
          for (var riL = 0; riL < lRecips.length; riL++) {
            var tidRL = lRecips[riL], gSelL = -1;
            for (var gRL = 0; gRL < (st.groups || []).length; gRL++) {
              if ((st.groups[gRL] || []).indexOf(tidRL) >= 0) { gSelL = gRL; break; }
            }
            if (gSelL < 0) continue;
            var rowL = lRowsG[gSelL] || [];
            for (var rkL = 0; rkL < rowL.length; rkL++) {
              if (rowL[rkL] && rowL[rkL].tid === tidRL) {
                (lPosG[gSelL] = lPosG[gSelL] || {})[rkL + 1] = true;
                break;
              }
            }
          }
        }
      } catch (eLP) { /* 位置表只用于锁定色优化；失败回退 k */ }
      var kL = lRecips.length;
      if (stGrpL) {
        kL = 0;
        (st.groups || []).forEach(function (gL) {
          var cntL = 0;
          lRecips.forEach(function (tidKL) { if (gL.indexOf(tidKL) >= 0) cntL++; });
          if (cntL > kL) kL = cntL;
        });
      }
      return { k: kL, lbStart: false, perGroup: false, ladder: true, mode: 'auto', teams: [],
        recipients: lRecips, positions: lPos, positionsByGroup: lPosG,
        applied: !!(consumer.teamIds && consumer.teamIds.length) };
    }
    if (consumer && (consumer.type === 'single' || consumer.type === 'double' ||
      consumer.type === 'triple' || consumer.type === 'quad' || consumer.type === 'crossover')) {
      // 按来源估算名额（V1.0.0.52）：下阶段未应用也能算出轮空/败者组开局 → 提前锁定在进行中即可渲染；
      // 轮空虚线仍要求已应用（byeLineOn 的 applied 闸门），行着色不受限。
      /* 波次签位（「轮空来源」已配置）：受惠名单改由 waveByeLive 按「当前名次」现场解析（不再直接读 config.byeTids 快照——过期名单会把线/蓝画到写入时刻第 1 名的当前行上、随战况漂移）——与预览轮空标注、
         波次签位消费是同一集合（渲染时按校验写入）。旧版此处一律走下方 pow2 估算（预览前 kEst 队），
         多来源配额下只吃到第一来源 → 甲组轮空线画在「前二」后、乙组 0 支无线（用户链路根因）。 */
      var wTids = (consumer.config && consumer.config.startMode !== 'lbStart' &&
        consumer.byeMode !== 'manual' &&
        Array.isArray(consumer.config.byeTids) && consumer.config.byeTids.length)
        ? consumer.config.byeTids : null;
      /* 名次化落点：模式已配置 → 受惠名单按当前名次现场解析（waveByeLive：items 各内部组第 A~B 名 /
         field 来源总排名前 N，交叉按出线池过滤，与消费方渲染写引擎键同一套解析+校验），
         不依赖、不重写过期的 config.byeTids 快照；未配置模式（旧赛事/直写引擎键）→ 沿用上方旧口径读键；
         解析失败 → wTids=null 走下方估算（回退口径）。引擎写键/波次签位消费路径不变。 */
      if (consumer.config && consumer.config.byePattern) wTids = waveByeLive(t, consumer) || null;
      if (wTids) {
        var kW = wTids.length;
        if (isGroupedStage(st)) {
          /* 分组来源：k 与组内名次同空间（lockTint 用组内区间作尺）= 本来源每组受惠数 */
          var inSrcW = 0;
          for (var wiW = 0; wiW < wTids.length; wiW++) if (st.teamIds.indexOf(wTids[wiW]) >= 0) inSrcW++;
          kW = Math.max(1, Math.round(inSrcW / Math.max(1, (st.groups || []).length)));
        }
        bye = { k: kW, lbStart: false, perGroup: !!isGroupedStage(consumer),
          mode: consumer.byeMode || 'auto', teams: consumer.byeTeams || [],
          recipients: wTids.slice(), applied: !!consumer.teamIds.length };
      } else {
      var cTeams = [];
      if (consumer.type === 'crossover') {
        // 交叉淘汰赛消费方：第二段来源 = 出线池（crossField 估算 / 已生成签位），与波次签位同源
        try { cTeams = crossPhase2Pool(consumer) || []; } catch (e) { cTeams = []; }
      } else {
        try { cTeams = Stage.previewSrc(t, consumer) || []; } catch (e) { cTeams = consumer.teamIds || []; }
      }
      var nEst = cTeams.length || consumer.teamIds.length;
      var sizeEst = FT.pow2(nEst);
      var lbStartCfg = !!(consumer.config && consumer.config.startMode === 'lbStart');
      if (isGroupedStage(consumer) && consumer.type !== 'crossover' && nEst >= 2) {
        // 分组式淘汰消费方（V1.0.9.127）：与 start() 的 autoGroups 同口径轮转分块，逐组估算轮空/败者组开局。
        // （旧版因 !isGroupedStage 闸门整段丢弃 → 分组消费方的轮空蓝/败者组黄绿全部失效）
        var gE = parseInt(consumer.config && consumer.config.groups, 10) || 1;
        gE = Math.max(1, Math.min(gE, Math.floor(nEst / 2)));
        if (gE > 1) {
          var chunksE = [];
          for (var ciE = 0; ciE < gE; ciE++) chunksE.push([]);
          cTeams.forEach(function (tidE, ixE) { chunksE[ixE % gE].push(tidE); }); // 轮转分块（autoGroups 同款）
          var recE = [], kMaxE = 0, wbMinE = null;
          chunksE.forEach(function (chE) {
            if (chE.length < 2) return;
            var wbE = 1;
            while (wbE * 2 <= chE.length) wbE *= 2; // ≤组内人数的最大2的幂 = 该组胜者组容量
            if (lbStartCfg) {
              var lbE = chE.slice(wbE); // 超出胜者组容量 → 直入败者组
              if (lbE.length) {
                recE = recE.concat(lbE);
                if (wbMinE == null || wbE < wbMinE) wbMinE = wbE;
              }
            } else {
              var kgE = FT.pow2(chE.length) - chE.length; // 本组轮空数
              if (kgE > 0) { recE = recE.concat(chE.slice(0, kgE)); if (kgE > kMaxE) kMaxE = kgE; }
            }
          });
          if (recE.length) {
            bye = { k: lbStartCfg ? 0 : kMaxE, lbStart: lbStartCfg && recE.length > 0, perGroup: true,
              mode: consumer.byeMode || 'auto', teams: consumer.byeTeams || [], recipients: recE,
              size: lbStartCfg ? (wbMinE || 0) : sizeEst,
              applied: !!consumer.teamIds.length };
          }
        }
      } else if (!isGroupedStage(consumer) || (consumer.type === 'crossover' &&
        (((consumer.config && consumer.config.cross) || {}).elimType || 'single') !== 'ladder')) {
        /* 交叉消费方也走本分支：第二段是单池签位（crossP2 groups=1），阶段一的分组只是阶段一身份，
           不能按组轮转估算（旧版两分支都跳过 → 交叉消费方的轮空/败者组区带在来源榜恒不渲染）；
           ladder 除外（无轮空/败者组，与类型闸门口径一致）。 */
        var lbStartEst = lbStartCfg && nEst > 1 && (nEst & (nEst - 1)) !== 0;
        var kEst = lbStartEst ? 0 : Math.max(0, sizeEst - nEst);
        if (nEst >= 2 && (kEst > 0 || lbStartEst)) {
          var recips = [];
          if (lbStartEst) {
            /* 直入名单优先消费「败者组晋级来源」引擎键 lbEntryTids（交叉按出线池过滤）；
               未配置 → 低种子估算（原口径）。仅交叉消费方启用，普通消费方逐字不变。 */
            var lbTidsC = consumer.type === 'crossover' && consumer.config &&
              Array.isArray(consumer.config.lbEntryTids) ? consumer.config.lbEntryTids : null;
            recips = lbTidsC && lbTidsC.length
              ? lbTidsC.filter(function (xC) { return cTeams.indexOf(xC) >= 0; }) : [];
            if (!recips.length) recips = cTeams.slice(sizeEst / 2); // 胜者组取前 w，其余（低种子）直接从败者组开始
          } else if (consumer.byeMode === 'manual') {
            recips = (consumer.byeTeams || []).slice();
          } else {
            recips = cTeams.slice(0, kEst);
            var bfx = parseInt(consumer.config && consumer.config.byeFrom, 10) || 1;
            if (bfx > 1) {
              try { recips = Stage.byeTargetsOf(t, consumer, cTeams, kEst) || recips; } catch (e) { /* 保持默认 */ }
            }
          }
          bye = { k: kEst, lbStart: lbStartEst, mode: consumer.byeMode || 'auto',
            teams: consumer.byeTeams || [], recipients: recips,
            applied: !!consumer.teamIds.length };
        }
      }
      }
    }
    return bye;
  }

  /* 表内切线位置（null = 不画线） */
  function tableCutPos(qi, st) {
    if (!qi || !qi.cut) return null;
    var c = qi.cut;
    if (c.mode === 'all' || c.mode === 'manual') return null;
    if (isGroupedStage(st)) return c.mode === 'perGroup' ? c.k : null; // 分组表按组内名次；topN 需整体名次不画线
    return c.mode === 'perGroup' ? c.k : (c.mode === 'topN' ? c.n : null);
  }

  /* 第0行（头名）是否画轮空线：自动轮空按种子位；手动按已选队伍 */
  function byeLineOn(qi, st, gi, row0Tid) {
    if (!qi || !qi.bye || !qi.cut) return false;
    var b = qi.bye;
    if (!b.applied) return false; // 来源未应用前不画轮空虚线（行着色不受此限制，V1.0.0.52）
    if (b.mode === 'manual') return b.teams.indexOf(row0Tid) >= 0;
    if (b.perGroup) return qi.cut.mode === 'perGroup' && b.k > 0; // 分组消费方：每组头名都有轮空位（V1.0.9.127）
    if (isGroupedStage(st)) return qi.cut.mode === 'perGroup' && gi < b.k; // 组i头名种子 = i+1
    return b.k > 0;
  }

  /* 受惠队伍（V1.0.0.52）：轮空=来源前k（或第N名起/手动指定）；lbStart=低种子进败者组 → 行着色用 */
  function byeRecipientOn(qi, tid) {
    if (!qi || !qi.bye) return false;
    var b = qi.bye;
    if (b.recipients) return b.recipients.indexOf(tid) >= 0;
    if (b.mode === 'manual') return (b.teams || []).indexOf(tid) >= 0;
    return false;
  }

  /* 行的切线标记（虚线位置由 tr 类控制；按用户要求不加文字标签）
     tid/nextTid/topSet：分组 + 整体前N（quota/topN 消费方）时组表内定位「末位晋级行」用 */
  function cutFlags(qi, st, gi, i, row0Tid, tid, nextTid, topSet) {
    var f = { q: false, b: false, p: false };
    if (!qi) return f;
    var cp = tableCutPos(qi, st);
    if (cp != null && i === cp - 1) f.q = true;
    else if (cp == null && tid && qi.cut && qi.cut.mode === 'topN' && isGroupedStage(st)) {
      /* 修症状B：tableCutPos 对「分组阶段 + 整体前N」恒返回 null（旧注释「topN 需整体名次不画线」）
         → 晋级线整条消失。改为在组表内画在「末位晋级行」之后：本行在整体前N内 且 下一行不在
         （整体前N与 tintFor 的绿行同口径，来源 = 下一节点 quota 条目的 topN）。 */
      var tset = topSet || null;
      if (!tset) {
        tset = {};
        try {
          FT.placements(st).slice(0, Math.max(1, parseInt(qi.cut.n, 10) || 4))
            .forEach(function (x) { tset[x] = 1; });
        } catch (e) { tset = null; }
      }
      if (tset && tset[tid] && !(nextTid && tset[nextTid])) f.q = true;
    }
    if (qi.bye && qi.bye.ladder) {
      /* 分级挑战赛轮空：受惠名单即「首轮不作战的种子」。轮空线画在该组最后一名受惠者之后；
         分半时轮空位可不连续（如 7 队分半=1/2/4），受惠→非受惠的每个边界各画一条。 */
      if (byeRecipientOn(qi, tid) && !byeRecipientOn(qi, nextTid)) f.b = true;
    } else if (isGroupedStage(st) && qi.bye && qi.bye.recipients && qi.bye.k > 0 && !qi.bye.lbStart) {
      /* 分组来源：轮空虚线按「组内受惠数」画在最后一行受惠之后（该组前 N 名在整体轮空接收名单
         → N = 组内受惠数；估算口径，不依赖消费方是否已应用）。与晋级绿线各自独立，同行可带两旗。
         修：旧版走 byeLineOn 的 gi<b.k 恒画组内第 0 行，且 applied 闸门在消费方草稿时整条不画。 */
      if (byeRecipientOn(qi, tid) && !byeRecipientOn(qi, nextTid)) f.b = true;
    } else if (i === 0 && byeLineOn(qi, st, gi, row0Tid)) f.b = true;
    if (qi.playin && i === qi.playin.to - 1) f.p = true;
    return f;
  }

  /* 行底色（终局）：蓝=轮空 绿=晋级 黄=附加赛 红=淘汰
   * 按组提前生效：某组全部结束即可着色，无需等整个阶段结束 */
  function tintFor(qi, st, gi, i, tid, overallTopSet) {
    if (!qi) return '';
    if (!groupDone(st, isGroupedStage(st) ? gi : null)) return '';
    if (qi.bye && byeRecipientOn(qi, tid)) return qi.bye.lbStart ? 'ql-lb' : 'ql-bye';
    var c = qi.cut;
    if (!c) return qi.playin ? tintPlayin(qi, i) : '';
    if (c.mode === 'all') return 'ql-qual';
    if (c.mode === 'manual') {
      if (!c.ids.length) return ''; // 尚未手动选择 → 不着色
      return c.ids.indexOf(tid) >= 0 ? 'ql-qual' : 'ql-out';
    }
    var grouped = isGroupedStage(st);
    var qual;
    if (grouped && c.mode === 'perGroup') qual = i < c.k;
    else if (grouped && c.mode === 'topN') qual = !!(overallTopSet && overallTopSet[tid]);
    else qual = i < (c.mode === 'perGroup' ? c.k : c.n);
    if (qual) return 'ql-qual';
    return tintPlayin(qi, i);
  }
  function tintPlayin(qi, i) {
    if (qi.playin && i + 1 >= qi.playin.from && i + 1 <= qi.playin.to) return 'ql-playin';
    return 'ql-out';
  }

  /* ---------- 提前锁定着色（仅在该组未结束时调用）：最坏情况归属区（用户钦定语义） ----------
   * 颜色 = 该队在最坏情况下仍归属的区域（worst-case destination），推演走完整同分链
   * （大分净胜 → 盘分净胜 → 直接对话 → 种子兜底，由 Stage.worstLocks 全枚举，回退 FT.computeLocks）。
   * 层级：紫（复活牌/局空，调用方先判覆盖）> 蓝 > 绿 > 黄 > 红：
   *   · 蓝 = 轮空受惠者 且 最坏仍锁定受惠位（worst ≤ 受惠带宽 k；分组须 worst ≤ 组出线数）；
   *   · 绿 = 最坏仍在直接晋级区（worst ≤ 出线数），独立于蓝（不再看 best 还能否轮空）；
   *   · 黄 = 最坏在附加赛区；该区非最底层 → 按最坏归属直接渲染（无需锁定）；
   *          是最底层（组内末位名次落在区内）→ 须 best 也锁定在区内，跨区 → 空；
   *   · 红 = 最坏在出局区；出局区是最底层 → 须 best 也锁定（跨区 → 空）；
   *          出局区非最底层（如晋级线与附加赛之间的夹层）→ 按最坏归属即红。
   * 底层/非底层分界 = 该链最末名次 S（分组 → 组内行数；单池 → 队伍总数）落在哪个区。
   * 未开赛回退（worst=S、best=1）不满足任何区带 → ''（零色回归保持）。 */
  function lockTint(qi, st, gi, i, tid, lk, lkAll, Kall) {
    if (!qi || !lk) return '';
    var K = tableCutPos(qi, st); // 组内/单池出线数（分组+总排名前N → null，用 Kall）
    var pi = qi.playin;
    var useAll = (Kall != null && lkAll); // 分组+总排名前N：晋级/淘汰区带在整体名次空间
    var L = useAll ? lkAll : lk;
    var cut = useAll ? Kall : K;
    var S = (st.groups && st.groups[gi] != null) ? st.groups[gi].length
      : (st.teamIds || []).length; // 本空间最末名次
    // 区带（K/单池空间）：晋级 ≤ cut；附加赛 pi 区间；其余出局（含夹层）
    function zOf(r) {
      if (cut != null && r <= cut) return 'qual';
      if (pi && r >= pi.from && r <= pi.to) return 'playin';
      return 'out';
    }
    var bLk = useAll ? lkAll : lk;
    var hasBye = !!(qi.bye && !qi.bye.lbStart);
    var byeRec = hasBye && byeRecipientOn(qi, tid);
    // ① 轮空（蓝）：最坏仍在受惠带（worst ≤ k）且在受惠名单；分组须先钉死组内晋级（worst ≤ K）
    //   分级挑战赛：按轮空位置集合精确判定（最坏可能名次区间全部落在轮空位才算锁定；分半可不连续）
    if (hasBye && byeRec && qi.bye.ladder) {
      var posLk = useAll ? qi.bye.positions : (isGroupedStage(st) ? (qi.bye.positionsByGroup || {})[gi] : qi.bye.positions);
      var allIn = !!posLk;
      if (posLk) {
        for (var prL = bLk.bestRank; prL <= bLk.worstRank; prL++) if (!posLk[prL]) { allIn = false; break; }
      }
      if (allIn && (!(isGroupedStage(st) && bLk === lk) || K == null || lk.worstRank <= K)) return 'ql-bye';
      if (!allIn && !posLk && bLk.worstRank <= qi.bye.k &&
        (!(isGroupedStage(st) && bLk === lk) || K == null || lk.worstRank <= K)) return 'ql-bye';
    } else if (hasBye && byeRec && bLk.worstRank <= qi.bye.k &&
      (!(isGroupedStage(st) && bLk === lk) || K == null || lk.worstRank <= K)) return 'ql-bye';
    // ② 败者组开局受惠者 → 黄绿（层级高于绿）：最坏仍晋级（≤出线数）或最好已跌出胜者组容量
    if (qi.bye && qi.bye.lbStart && byeRecipientOn(qi, tid)) {
      var lbHi = K != null ? K : qi.bye.size;
      if ((useAll ? lkAll.worstRank <= Kall : lk.worstRank <= lbHi) ||
        bLk.bestRank > qi.bye.size) return 'ql-lb';
    }
    // ③ 晋级（绿）：最坏在直接晋级带 —— 独立于蓝（best 还能轮空不再挡绿）
    if (cut != null && L.worstRank <= cut) return 'ql-qual';
    // ④ 区带渲染（K/单池空间）：黄 → 非最底层按最坏归属、最底层须锁定；红同理
    if (K != null) {
      var zw = zOf(lk.worstRank), zb = zOf(lk.bestRank), bot = zOf(S);
      if (zw === 'playin') return (bot !== 'playin' || zb === 'playin') ? 'ql-playin' : '';
      if (zw === 'out') return (bot !== 'out' || zb === 'out') ? 'ql-out' : '';
    } else if (useAll) {
      // 分组+总排名前N：附加赛区按组内名次（同终局 tintPlayin 口径）
      if (pi && lk.worstRank >= pi.from && lk.worstRank <= pi.to) {
        var Sg = (st.groups && st.groups[gi] != null) ? st.groups[gi].length : S;
        var botG = (Sg < pi.from) ? 'qual' : (Sg <= pi.to ? 'playin' : 'out');
        if (botG !== 'playin' || (lk.bestRank >= pi.from && lk.bestRank <= pi.to)) return 'ql-playin';
        return '';
      }
      // 整体出局：两头都出线才红（最底层=出局带时的锁定）
      if (Kall != null && lkAll.worstRank > Kall) return lkAll.bestRank > Kall ? 'ql-out' : '';
    } else if (pi && lk.worstRank >= pi.from && lk.worstRank <= pi.to && lk.bestRank >= pi.from) {
      // 无晋级线（all/manual）：保持旧口径（须 best 也已无法晋级）
      return 'ql-playin';
    }
    return '';
  }
  /* 分组「最终结果」②③级排序参数：与 rrRows/swissRows/swisskoRows 的 rankRows 调用逐项同源
   * （rankByOf/chainOf/manualOrder、h2hScorer 同参构造、swissko 负场升序 base2）——不另写比较器。 */
  function finalRankOpts(st) {
    var cfg = st.config || {};
    var winPts = (cfg.winPts != null && cfg.winPts !== '' && !isNaN(Number(cfg.winPts))) ? Number(cfg.winPts) : 1;
    var drawPts = (cfg.drawPts != null && cfg.drawPts !== '') ? Number(cfg.drawPts) : winPts / 2;
    var mp = FT.mapPtsOf(st);
    var mode = cfg.mapPtsMode === 'cumulative' ? 'cumulative' : 'result';
    var winAdd = winPts + (mode === 'result' ? mp.win : 0);
    var drawAdd = drawPts + (mode === 'result' ? mp.draw : 0);
    var o = {
      rankBy: FT.rankByOf(st),
      chain: FT.chainOf(st),
      manual: st.manualOrder || null,
      h2h: FT.h2hScorer(st, winAdd, drawAdd, mp.win, mp.draw, mode)
    };
    if (st.type === 'swissko') o.base2 = function (r) { return -r.l; };
    return o;
  }
  /* 最终结果（doneBanner「最终结果 · 晋级关系优先」）行序——展示与「应用来源 · 按排行榜顺序」同源：
   *  ① 六档晋级形式（紫局空 > 蓝轮空 > 绿晋级 > 败者组晋级 > 黄附加赛 > 红淘汰）——死规矩，
   *     两种模式都不变：轮空永不低于晋级、淘汰永不低于晋级之上；
   *  ② 同权 groupPosMode !== 'diff'（默认 = 现状，允许跨组比较）：rankBy（胜场/积分）；
   *     不同权 groupPosMode === 'diff'：组内名次（第1永不低于第2…严格跨组对齐）→ 同组位内再
   *     rankBy → 同分链 → 组序兜底（同组位跨组比较保持确定性）；
   *  ③ chainOf 同分链逐条 → 种子兜底（FT.rankRows 同源引擎全局位）。组内榜不受影响。 */
  function finalResultRows(t, st, pl, qiDone) {
    var gFinal = isGroupedStage(st) &&
      (st.type === 'rr' || st.type === 'swiss' || st.type === 'swissko');
    var gPos = null, gPur = null, gOrd = null, gGix = null;
    if (gFinal) {
      try {
        var gRF = FT.groupRows(st) || [];
        if (gRF.length > 1) {
          // ②③：展平组内榜行 → FT.rankRows（rankBy → chain → 种子）同源合并序；
          // 同组两队相对序与组内榜一致（h2h 同组分差不变、其余键与列表无关），不翻转榜序。
          var flatF = [];
          gOrd = {}; gGix = {};
          gRF.forEach(function (rowsF, giF) {
            rowsF.forEach(function (rF, ixF) {
              flatF.push(rF);
              if (gOrd[rF.tid] == null) gOrd[rF.tid] = ixF; // 组内名次（不同权第②级）
              if (gGix[rF.tid] == null) gGix[rF.tid] = giF; // 组序（同组位兜底）
            });
          });
          if (flatF.length) {
            var ordF = FT.rankRows(flatF, finalRankOpts(st));
            gPos = {};
            ordF.forEach(function (rF, ixF) { gPos[rF.tid] = ixF; });
          }
          // ①紫（局空 idleRanks / 复活牌）：与榜同一 purpleSets 判定，不另造区带口径
          gPur = {};
          for (var giF = 0; giF < gRF.length; giF++) {
            var pplF = purpleSets(t, st, giF) || {};
            Object.keys(pplF).forEach(function (kF) { gPur[kF] = 1; });
          }
        }
      } catch (eF) { gPos = null; gPur = null; gOrd = null; gGix = null; }
    }
    var tintPri = { 'ql-bye': 0, 'ql-qual': 1, 'ql-lb': 2, 'ql-playin': 3, 'ql-out': 4 };
    var tierPri = { 'ql-bye': 1, 'ql-qual': 2, 'ql-lb': 3, 'ql-playin': 4, 'ql-out': 5 };
    var gDiff = !!(gPos && gOrd && st.config && st.config.groupPosMode === 'diff');
    var plRows = pl.map(function (tid, i) {
      return { tid: tid, i: i, tint: teamTint(qiDone, st, tid) };
    });
    plRows.sort(function (a, b) {
      if (gPos) {
        var ta = gPur && gPur[a.tid] ? 0 : (tierPri.hasOwnProperty(a.tint) ? tierPri[a.tint] : 6);
        var tb = gPur && gPur[b.tid] ? 0 : (tierPri.hasOwnProperty(b.tint) ? tierPri[b.tint] : 6);
        if (ta !== tb) return ta - tb; // ① 六档死规矩（两模式共守）
        if (gDiff) {
          // 不同权：组内名次严格跨组对齐——任何组的第2永不低于任何组的第3
          var oa = gOrd.hasOwnProperty(a.tid) ? gOrd[a.tid] : 1e9;
          var ob = gOrd.hasOwnProperty(b.tid) ? gOrd[b.tid] : 1e9;
          if (oa !== ob) return oa - ob;
        }
        var pqa = gPos.hasOwnProperty(a.tid) ? gPos[a.tid] : 1e9;
        var pqb = gPos.hasOwnProperty(b.tid) ? gPos[b.tid] : 1e9;
        if (pqa !== pqb) return pqa - pqb; // ② rankBy → ③ 同分链（同源全局位）
        if (gDiff) {
          var gva = gGix.hasOwnProperty(a.tid) ? gGix[a.tid] : 1e9;
          var gvb = gGix.hasOwnProperty(b.tid) ? gGix[b.tid] : 1e9;
          if (gva !== gvb) return gva - gvb; // 同组位兜底：组序
        }
        return a.i - b.i;
      }
      var pa = tintPri.hasOwnProperty(a.tint) ? tintPri[a.tint] : 5;
      var pb = tintPri.hasOwnProperty(b.tint) ? tintPri[b.tint] : 5;
      return pa !== pb ? pa - pb : a.i - b.i;
    });
    return { rows: plRows, gPur: gPur };
  }

  /* 需求A：来源阶段的最终结果顺序表（tid → [来源序, 最终结果位]），按 st.src 指名的来源阶段取；
     配额多条目 → 按条目顺序分段；取不到（来源未结束/非本赛事）→ null（调用方保持原序）。 */
  function srcRankPosMap(t, st) {
    if (!st || !st.src) return null;
    var sids = [];
    if (st.src.mode === 'quota' && Array.isArray(st.src.items)) {
      st.src.items.forEach(function (itR) {
        if (itR && itR.sid && sids.indexOf(itR.sid) < 0) sids.push(itR.sid);
      });
    }
    if (!sids.length) {
      var ixR = t.stages.indexOf(st);
      var pvR = ixR > 0 ? t.stages[ixR - 1] : null;
      if (pvR) sids.push(pvR.id);
    }
    if (!sids.length) return null;
    var pos = Object.create(null);
    var any = false;
    sids.forEach(function (sid, si) {
      var sR = null;
      for (var iR = 0; iR < t.stages.length; iR++) if (t.stages[iR].id === sid) { sR = t.stages[iR]; break; }
      if (!sR || sR.status !== 'done') return; // 来源未结束 → 该段保持原序
      try {
        var frR = finalResultRows(t, sR, FT.placements(sR), qualInfo(t, sR));
        frR.rows.forEach(function (rR, pR) {
          if (pos[rR.tid] == null) { pos[rR.tid] = [si, pR]; any = true; }
        });
      } catch (eR) { /* 该来源算不出最终序 → 跳过 */ }
    });
    return any ? pos : null;
  }
  /* 需求A：按开关重排「应用来源」写入草稿的次序——rank=来源阶段最终结果六档三级序；
     group（默认）/ manual / all / 无来源 → 原样返回（既有行为与断言零破坏），名单集合不变。 */
  function applySrcOrder(t, st, ids) {
    if (!ids || !ids.length || uiPrefs.srcOrd !== 'rank') return ids;
    if (!st || !st.src) return ids;
    if (st.src.mode === 'manual' || st.src.mode === 'all') return ids;
    var pos = srcRankPosMap(t, st);
    if (!pos) return ids;
    ids.forEach(function (id, i) { if (pos[id] == null) pos[id] = [1e9, i]; }); // 表外队伍垫底、保持相对原序
    return ids.slice().sort(function (a, b) {
      return pos[a][0] !== pos[b][0] ? pos[a][0] - pos[b][0] : pos[a][1] - pos[b][1];
    });
  }
  /* 单队整体着色（最终结果列表用） */
  function teamTint(qi, st, tid) {
    if (!qi || st.status !== 'done') return '';
    var grouped = isGroupedStage(st);
    var gi = 0, i = -1, overallTopSet = null;
    if (qi.cut && qi.cut.mode === 'topN' && grouped) {
      overallTopSet = {};
      FT.placements(st).slice(0, qi.cut.n).forEach(function (x) { overallTopSet[x] = 1; });
    }
    if (st.type === 'crossover') {
      /* 交叉淘汰六档：未出线队（阶段一未晋级出线池）恒红；出线队——单池走阶段二淘汰序
         （与单设单池淘汰同口径），分组按第一阶段组内名次落位（perGroup/附加赛区带同源），
         topN 晋级看 overallTopSet（阶段二淘汰序，上方已算）。此前分组交叉 groupRows 恒 null → 六档全空。 */
      var fieldT = FT.crossHasP2(st) ? FT.crossP2(st).teamIds : FT.crossField(st);
      if (fieldT.indexOf(tid) < 0) return 'ql-out';
      if (grouped) {
        var rowsT = crossoverP1Rows(st);
        if (rowsT) {
          for (var gT = 0; gT < rowsT.length; gT++) {
            var iT = -1;
            (rowsT[gT] || []).forEach(function (rT, ixT) { if (rT.tid === tid) iT = ixT; });
            if (iT >= 0) { gi = gT; i = iT; break; }
          }
        }
        if (i < 0) { i = FT.placements(st).indexOf(tid); if (i < 0) return ''; }
        return tintFor(qi, st, gi, i, tid, overallTopSet);
      }
      // 单池：出线队继续走下方 placements 逻辑（阶段二淘汰序）
    }
    if (grouped) {
      var gr = FT.groupRows(st) || [];
      for (var g = 0; g < gr.length; g++) {
        var idx = -1;
        gr[g].forEach(function (r, ix) { if (r.tid === tid) idx = ix; });
        if (idx >= 0) { gi = g; i = idx; break; }
      }
      if (i < 0) return '';
    } else {
      i = FT.placements(st).indexOf(tid);
      if (i < 0) return '';
    }
    return tintFor(qi, st, gi, i, tid, overallTopSet);
  }

  /* 手动标记（V1.0.6.94）：仅该组未结束时显示；比赛结束后的完全排名（tintFor）自动覆盖手动标记。
   * 入口在排名编号的二级菜单（rank-menu）里，与同分裁决并列（用户要求不放队名旁）。 */
  function manualTint(st, tid) {
    if (!st || !st.marks) return '';
    var mk = st.marks[tid];
    if (!mk) return '';
    return { qual: 'ql-qual', out: 'ql-out', playin: 'ql-playin', bye: 'ql-bye', lb: 'ql-lb' }[mk] || '';
  }

  /* ---------- 紫色特殊色（层级最高，覆盖蓝绿黄）：复活牌 / 局空 ----------
   * ① 复活牌：某阶段配置 rights 且 fromSid = 本阶段 → 持牌者（分组 = 每组前 n，按当前名次）
   *    在本组榜单标紫「复活牌」；
   * ② 局空（显式配置，用户否决自动推断）：本阶段 config.idleRanks = {from,to} 已配置时，
   *    当前组内名次 ∈ [from,to] 的队伍标紫「局空」。未配置 = 永不紫 ——
   *    从配额拓扑自动推断会把「前N直通淘汰、跳过附加赛」这类正常直接晋级误判为局空（真机踩坑）。
   * 闸门：该组已开赛（≥1 场完赛）且该组未结束（终局 tintFor 不叠紫，零色回归保持）。
   * 返回 {tid:'revive'|'skip'}（无命中 = {}），异常 → null。渲染层加 ql-revive 类 + 内联底色 + title。 */
  function purpleSets(t, st, gi) {
    try {
      if (!t || !st) return null;
      var grouped = !!(isGroupedStage(st) && st.groups && st.groups[gi]);
      var gTids = grouped ? st.groups[gi] : (st.teamIds || []);
      if (!gTids || !gTids.length) return null;
      var started = (st.matches || []).some(function (m) {
        return m.status === 'done' && (!grouped || m.group === gi);
      });
      if (!started) return null; // 未开赛 → 零色（闸门）
      var out = {};
      // ① 复活牌
      var stages = t.stages || [];
      for (var si = 0; si < stages.length; si++) {
        var rs = stages[si].rights;
        if (!Array.isArray(rs) || !rs.length) continue;
        for (var ri = 0; ri < rs.length; ri++) {
          var r = rs[ri];
          if (!r || r.fromSid !== st.id) continue;
          var holders = Stage.rightsHolders(t, r) || [];
          for (var hi = 0; hi < holders.length; hi++) {
            var h = holders[hi];
            if (h && h.tid && gTids.indexOf(h.tid) >= 0) out[h.tid] = 'revive';
          }
        }
      }
      // ② 局空（显式配置 idleRanks 才触发；组内名次按当前名次行）
      var ir = st.config && st.config.idleRanks;
      var irF = ir ? parseInt(ir.from, 10) : 0;
      if (irF >= 1) {
        var irT = Math.max(irF, parseInt(ir.to, 10) || irF);
        var gR = null;
        try { gR = FT.groupRows(st); } catch (e2) { gR = null; }
        var gL = gR && gR[gi];
        if (gL) {
          for (var xi = 0; xi < gL.length; xi++) {
            var rT = gL[xi] && gL[xi].tid;
            if (rT && (xi + 1) >= irF && (xi + 1) <= irT && gTids.indexOf(rT) >= 0 && !out[rT]) {
              out[rT] = 'skip';
            }
          }
        }
      }
      return out;
    } catch (e) { return null; }
  }
  /* 行色辅助：紫类 / 悬停注明（复活牌 · 局空） */
  function purpleOf(ppl, tid) { return ppl && ppl[tid] ? 'ql-revive' : ''; }
  function purpleWhy(ppl, tid) {
    if (!ppl || !ppl[tid]) return '';
    return ppl[tid] === 'revive' ? '复活牌' : '局空';
  }
  /* 手动标记弹窗（V1.0.6.94 引入，V1.0.9.127 抽为共用：循环/瑞士名次菜单与分组淘汰组表共用） */
  function openMarkMenu(t, st, tid) {
    if (!t || !st || !tid) return;
    var mkTm = findTeam(t, tid);
    var mkCur = (st.marks || {})[tid] || '';
    var MKOPTS = [['qual', '晋级（绿）'], ['playin', '附加赛（黄）'], ['out', '淘汰（红）'],
      ['bye', '轮空（蓝）'], ['lb', '败者组（黄绿）']];
    var mkBtns = MKOPTS.map(function (o) {
      return '<button class="btn' + (mkCur === o[0] ? ' primary' : '') + '" data-act="mark-set" data-tid="' +
        tid + '" data-mk="' + o[0] + '" style="display:block;width:100%;margin:6px 0">' +
        o[1] + (mkCur === o[0] ? ' ✓' : '') + '</button>';
    }).join('');
    openModal('手动标记 · ' + esc(mkTm ? mkTm.name : '—'),
      '<p class="hint">仅在该组未结束时显示；比赛结束后的完全排名渲染会自动覆盖手动标记。</p>' + mkBtns +
      '<button class="btn ghost danger" data-act="mark-set" data-tid="' + tid +
      '" data-mk="" style="display:block;width:100%;margin:6px 0">清除标记</button>',
      null, '关闭');
  }

  /* 淘汰赛「晋级线」场次：赢下即确保门票（结构模拟双方最差名次 ≤ 门票数） */
  var curQB = {}; // bracketPanel 渲染前计算；mbox 读取
  /* 晋级线（赢下即锁定门票，且双方尚未提前上岸）：
   * 候选三态——已完赛：标=胜者、上岸判定=双方；席位已定：双方；未开赛/预览：沿来源场结构推演可能参赛者 */
  function qualBadges(t, st, matchSt) {
    matchSt = matchSt || st;
    var out = {};
    var qi = qualInfo(t, st);
    if (!qi || !qi.cut) return out;
    var c = qi.cut;
    if (c.mode === 'all' || c.mode === 'manual') return out;
    var grouped = isGroupedStage(st);
    matchSt.matches.forEach(function (m) {
      if (m.status === 'bye' || m.status === 'skipped') return;
      var N, scope;
      if (grouped && c.mode === 'perGroup') { N = c.k; scope = m.group; }
      else { N = c.mode === 'perGroup' ? c.k : c.n; scope = null; }
      var winCands, partCands;
      if (m.status === 'done') {
        var w = FT.winnerOf(m);
        if (!w) return;
        var loser = m.t1 === w ? m.t2 : m.t1;
        winCands = [w];
        partCands = loser ? [w, loser] : [w];
      } else if (m.t1 && m.t2) {
        winCands = partCands = [m.t1, m.t2];
      } else {
        var sub = FT.subtreeTeams(matchSt, m);
        if (!sub.length) return;
        winCands = partCands = sub;
      }
      // ① 赢下即锁定（人人满足才标，保守）
      var clinch = winCands.every(function (x) {
        var worst = FT.worstRankAfterWin(matchSt, m, x, scope, true);
        return worst != null && worst <= N;
      });
      if (!clinch) return;
      // ② 输掉本场也已安全（双方都提前上岸）→ 对晋级无决定性，不标（V0.30.1 去冗余）
      var landed = partCands.every(function (x) {
        var worst = FT.worstRankAfterWin(matchSt, m, x, scope, false);
        return worst != null && worst <= N;
      });
      if (landed) return;
      out[m.id] = 1;
    });
    return out;
  }

  /* ---------- 同分裁决卡（V1.0.1.64）：点名次号 → 与上一名逐条对比 ---------- */
  function tbNum(rule, r, card, st) {
    if (rule === 'manual') {
      var mo = (st && st.manualOrder) || [];
      var ix = mo.indexOf(r.tid);
      return ix < 0 ? null : -ix;
    }
    if (rule === 'h2h') return card.ctx.h2h && card.ctx.h2h[r.tid] != null ? card.ctx.h2h[r.tid] : null;
    if (rule === 'pts') return r.pts || 0;
    if (rule === 'wins') return r.w || 0;
    if (rule === 'md') return (r.mw || 0) - (r.ml || 0);
    if (rule === 'rd') return (r.rfor || 0) - (r.ragainst || 0);
    if (rule === 'rw') return r.rfor || 0;
    if (rule === 'mw') return r.mw || 0;
    if (rule === 'opp') return r.oppPts != null ? r.oppPts : (r.buchholz || 0);
    if (rule === 'winrate') return r.played ? r.w / r.played : null;
    return null;
  }
  function tbDisp(rule, r, card) {
    if (rule === 'manual') {
      var mo = (card.stRef && card.stRef.manualOrder) || [];
      var ix = mo.indexOf(r.tid);
      return ix < 0 ? '—' : '第' + (ix + 1) + '位';
    }
    return ruleCellVal(rule, r, card.ctx);
  }
  function tbCardHTML(card, i) {
    var rows = card.rows;
    var hi = i > 0 ? i - 1 : 0;
    var lo = hi + 1;
    var up = rows[hi], me = rows[lo];
    if (!up || !me) return '<p class="hint">队伍不足，无法对比。</p>';
    var nm = function (r) { var tm = findTeam(CT, r.tid); return tm ? tm.name : '—'; };
    var base = card.rankBy === 'wins' ? 'wins' : 'pts';
    var rules = [base];
    card.chain.forEach(function (c) { if (rules.indexOf(c) < 0) rules.push(c); });
    var lines = [], verdict = null;
    rules.forEach(function (rule) {
      var label = rule === base
        ? (card.rankBy === 'wins' ? '胜场（主排序）' : '积分（主排序）')
        : (FT.TB_RULES[rule] || rule);
      var va = tbNum(rule, up, card, card.stRef), vb = tbNum(rule, me, card, card.stRef);
      var state = 'eq';
      if (va != null && vb != null && va !== vb) state = va > vb ? 'a' : 'b';
      if (!verdict && state !== 'eq') verdict = { label: label, win: state === 'a' ? up : me, lose: state === 'a' ? me : up };
      lines.push({ label: label, a: tbDisp(rule, up, card), b: tbDisp(rule, me, card), state: state });
    });
    var body = lines.map(function (L) {
      var w = L.state === 'a' ? nm(up) : (L.state === 'b' ? nm(me) : '—');
      return '<tr' + (verdict && verdict.label === L.label ? ' class="decide"' : '') + '>' +
        '<td class="l">' + esc(L.label) + '</td><td>' + L.a + '</td><td>' + L.b + '</td>' +
        '<td>' + (L.state === 'eq' ? '<span class="dim">＝</span>' : esc(w)) + '</td></tr>';
    }).join('');
    return '<div class="tbcard">' +
      '<p class="hint">第' + (hi + 1) + '名 <b>' + esc(nm(up)) + '</b> 与 第' + (lo + 1) + '名 <b>' + esc(nm(me)) +
      '</b> 逐条对比（按当前规则顺序，分出即停）：</p>' +
      '<table class="stand tb"><thead><tr><th>规则</th><th>' + esc(nm(up)) + '</th><th>' + esc(nm(me)) + '</th><th>占优</th></tr></thead>' +
      '<tbody>' + body + '</tbody></table>' +
      (verdict
        ? '<p class="tbverdict">' + UT.ic('scale') + ' 排序由 <b>' + esc(verdict.label) + '</b> 决定：' + esc(nm(verdict.win)) + ' 该条占优，排在 ' + esc(nm(verdict.lose)) + ' 之前。</p>'
        : '<p class="tbverdict">' + UT.ic('scale') + ' 所有对比打平 → 按 <b>种子顺位</b> 排定。</p>') +
      '<p class="hint">规则顺序可在下方「调整规则」修改；色块含义见图例。</p></div>';
  }

  function standingsPanel(t, st, through) {
    standCards = []; // 每次渲染重建（V1.0.1.64）
    var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var bar = rankBar(t, st);
    var chain = FT.chainOf(st);
    var rankBy = FT.rankByOf(st);
    var chgHead = through == null ? '' : '<th>变化</th>';
    var prevOf = function (gi) {
      if (through == null || through <= 0) return null;
      var prev = FT.rowsThrough(st, through - 1);
      return prev ? prev[gi] : null;
    };
    var thruTag = through == null ? '' : ' <span class="dim">· 截至第 ' + (through + 1) + ' 轮</span>';
    var needH2h = chain.indexOf('h2h') >= 0;
    // 按胜场排名且同分链未选「积分」→ 不显示积分列（V1.0.0.52）
    var showPts = rankBy === 'pts' || chain.indexOf('pts') >= 0;
    var ruleHint = (chain.indexOf('rw') >= 0 || chain.indexOf('rd') >= 0)
      ? '<p class="hint">大分 = 赢盘数（比赛结果）；盘分 = 每盘明细合计，无明细时与大分相同。</p>'
      : '';
    var ctxOf = function (rows) {
      return { h2h: needH2h ? h2hColVals(st, rows, rankBy, chain, through) : {} };
    };
    // 截至第N轮视角：该组在该轮时是否已打满（未打满 → 按当时估算着色，不用终局色，V1.0.0.52）
    var gDoneAsOf = function (gi) {
      var d = groupDone(st, isGroupedStage(st) ? gi : null);
      if (!d || through == null) return d;
      var gms = gi == null ? st.matches : st.matches.filter(function (m) { return m.group === gi; });
      var mx = -1;
      gms.forEach(function (m) { if (m.round > mx) mx = m.round; });
      return mx <= through;
    };
    // 晋级信息（下一阶段来源 → 切线/着色）
    var qi = qualInfo(t, st);
    var overallTopSet = null;
    if (qi && qi.cut && qi.cut.mode === 'topN' && isGroupedStage(st)) {
      overallTopSet = {};
      FT.placements(st).slice(0, qi.cut.n).forEach(function (x) { overallTopSet[x] = 1; });
    }
    // 分组 + 总排名前N：提前锁定按整体名次区间推算（组内名次不适用，V1.0.0.52）
    var groupedTopN = !!(qi && qi.cut && qi.cut.mode === 'topN' && isGroupedStage(st));
    var rowCls = function (flags, tint, i, why, extra) {
      var cls = [];
      if (i < 1) cls.push('qline');
      if (tint) cls.push(tint);
      if (flags.q) cls.push('cut-qual');
      if (flags.b) cls.push('cut-bye');
      if (flags.p) cls.push('cut-pi');
      if (extra) cls.push(extra); // 高亮队伍（V1.1.42）
      var s = cls.length ? ' class="' + cls.join(' ') + '"' : '';
      // 紫（复活牌/局空）：css 禁改 → 内联底色 + title 悬停注明
      if (tint === 'ql-revive') {
        s += ' style="background:rgba(168,120,255,.16)" title="' + esc(why || '特殊状态') + '"';
      }
      return s;
    };

    if (st.type === 'rr') {
      var groups = through == null ? FT.rrRows(st) : FT.rowsThrough(st, through);
      _blocks = collectBlocks(groups);
      var allRows = [];
      groups.forEach(function (rs) { allRows = allRows.concat(rs); });
      var rcRR = roundResultCells(st, 'rr', through); // 逐轮战绩列
      var tables = groups.map(function (rows, gi) {
        var title = (groups.length > 1 ? letters[gi] + ' 组排行榜' : '排行榜') + thruTag;
        var prev = prevOf(gi);
        var ctx = ctxOf(rows);
        var tblIdx = standCards.length;
        standCards.push({ rows: rows, chain: chain, rankBy: rankBy, ctx: ctx, title: title, stRef: st });
        var row0 = rows.length ? rows[0].tid : null;
        var gDone = gDoneAsOf(gi);
        var locks = null, locksAll = null; // 提前锁定推算（枚举精确优先，回退区间近似）
        var ppl = gDone ? null : purpleSets(t, st, gi); // 紫（复活牌/局空）
        if (!gDone && qi) {
          locks = Stage.worstLocks(st, rows, through) || FT.computeLocks(st, rows, through);
          if (groupedTopN) locksAll = FT.computeLocks(st, allRows, through);
        }
        var body = rows.map(function (r, i) {
          var tm = findTeam(CT, r.tid);
          var flags = cutFlags(qi, st, gi, i, row0, r.tid, rows[i + 1] && rows[i + 1].tid, overallTopSet);
          var tint = gDone
            ? tintFor(qi, st, gi, i, r.tid, overallTopSet)
            : (manualTint(st, r.tid) || purpleOf(ppl, r.tid) || lockTint(qi, st, gi, i, r.tid, locks && locks[r.tid],
                locksAll && locksAll[r.tid], groupedTopN ? qi.cut.n : null));
          var cells =
            '<td class="tbrk" data-act="rank-menu" data-tbl="' + tblIdx + '" data-i="' + i + '" title="菜单：同分裁决 / 手动标记">' + (i + 1) + '</td>' +
            '<td class="l">' + teamLink(r.tid, esc(tm ? tm.name : '—')) + '</td>' +
            '<td>' + r.w + '</td><td>' + r.l + '</td><td>' + (r.d || 0) + '</td>' +
            (showPts ? '<td><b>' + r.pts + '</b></td>' : '') +
            chainCells(chain, r, ctx) +
            roundColsRow(rcRR, r.tid) +
            chgCell(prev, r.tid, i);
          return '<tr' + rowCls(flags, tint, i, purpleWhy(ppl, r.tid), hlHasTid(r.tid) ? 'hl' : null) + '>' + cells + '</tr>';
        }).join('');
        return '<div class="standbox"><h4>' + title + '</h4><table class="stand">' +
          '<thead><tr><th>#</th><th>队伍</th><th>胜</th><th>负</th><th>平</th>' +
          (showPts ? '<th>积分</th>' : '') +
          chainHead(chain) + roundColsHead(rcRR) + chgHead + '</tr></thead>' +
          '<tbody>' + body + '</tbody></table>' + ruleHint + '</div>';
      }).join('');
      return bar + '<div' + standGridAttrs(st) + '>' + tables + '</div>';
    }
    // swiss（统一按组渲染：单组即一张表）
    var rcSW = roundResultCells(st, 'swiss', through); // 逐轮战绩列
    function swissTable(title, rows, prev, gi) {
      var ctx = ctxOf(rows);
      var tblIdx = standCards.length;
      standCards.push({ rows: rows, chain: chain, rankBy: rankBy, ctx: ctx, title: title, stRef: st });
      var row0 = rows.length ? rows[0].tid : null;
      var gDone = gDoneAsOf(gi);
      var locks = null, locksAll = null; // 提前锁定推算（枚举精确优先，回退区间近似）
      var ppl = gDone ? null : purpleSets(t, st, gi); // 紫（复活牌/局空）
      if (!gDone && qi) {
        locks = Stage.worstLocks(st, rows, through) || FT.computeLocks(st, rows, through);
        if (groupedTopN) locksAll = FT.computeLocks(st, allRowsSW, through);
      }
      var body = rows.map(function (r, i) {
        var tm = findTeam(CT, r.tid);
        var flags = cutFlags(qi, st, gi, i, row0, r.tid, rows[i + 1] && rows[i + 1].tid, overallTopSet);
        var tint = gDone
          ? tintFor(qi, st, gi, i, r.tid, overallTopSet)
          : (manualTint(st, r.tid) || purpleOf(ppl, r.tid) || lockTint(qi, st, gi, i, r.tid, locks && locks[r.tid],
              locksAll && locksAll[r.tid], groupedTopN ? qi.cut.n : null));
        var ss = st.type === 'swissko' ? skoState(t, st, r) : null; // 已晋级/已淘汰/未定（权威口径，未定空）
        var cells =
          '<td class="tbrk" data-act="rank-menu" data-tbl="' + tblIdx + '" data-i="' + i + '" title="菜单：同分裁决 / 手动标记">' + (i + 1) + '</td>' +
          '<td class="l">' + teamLink(r.tid, esc(tm ? tm.name : '—')) + (r.bye ? ' <span class="dim">（轮空过）</span>' : '') + '</td>' +
          '<td>' + (r.d ? r.w + '-' + r.d + '-' + r.l : r.w + '-' + r.l) + '</td>' +
          (ss ? '<td>' + (ss.txt ? '<span class="badge ' + ss.cls + '">' + ss.txt + '</span>' : '') + '</td>' : '') +
          (showPts ? '<td><b>' + r.pts + '</b></td>' : '') +
          chainCells(chain, r, ctx) +
          roundColsRow(rcSW, r.tid) +
          chgCell(prev, r.tid, i);
        return '<tr' + rowCls(flags, tint, i, purpleWhy(ppl, r.tid), hlHasTid(r.tid) ? 'hl' : null) + '>' + cells + '</tr>';
      }).join('');
      return '<div class="standbox"><h4>' + title + thruTag + '</h4>' +
        '<table class="stand"><thead><tr><th>#</th><th>队伍</th><th>战绩</th>' +
        (st.type === 'swissko' ? '<th>状态</th>' : '') +
        (showPts ? '<th>积分</th>' : '') +
        chainHead(chain) + roundColsHead(rcSW) + chgHead + '</tr></thead>' +
        '<tbody>' + body + '</tbody></table>' + ruleHint + '</div>';
    }
    var multi = isGroupedStage(st);
    var groupsRows = through == null
      ? (multi ? st.groups.map(function (g, gi) {
        return st.type === 'swissko' ? FT.swisskoRows(st, gi) : FT.swissRows(st, gi);
      })
        : [st.type === 'swissko' ? FT.swisskoRows(st) : FT.swissRows(st, null)])
      : FT.rowsThrough(st, through);
    var allRowsSW = [];
    groupsRows.forEach(function (rs) { allRowsSW = allRowsSW.concat(rs); });
    var titles = multi
      ? groupsRows.map(function (g, gi) { return letters[gi] + ' 组排行榜'; })
      : [st.type === 'swissko' ? '排行榜（特殊瑞士轮）' : '排行榜（瑞士轮）'];
    _blocks = [];
    groupsRows.forEach(function (rows) { _blocks = _blocks.concat(collectBlocks([rows])); });
    var gtables = groupsRows.map(function (rows, gi) {
      return swissTable(titles[gi], rows, prevOf(gi), gi);
    }).join('');
    var tail = multi ? '' : (st.type === 'swissko'
      ? '<p class="hint">特殊瑞士轮按「胜场优先 → 同分规则链 → 种子」排序；3 胜晋级、3 负淘汰，轮空按一胜计。</p>'
      : '<p class="hint">同分按规则链依次比较（默认：大分净胜 → 盘分净胜 → 对手分）；轮空按「轮空分」计。</p>');
    return bar + '<div' + standGridAttrs(st) + '>' + gtables + '</div>' + tail;
  }

  /* ---------- 对阵图（淘汰） ---------- */
  /* 分级挑战赛双败开关（与引擎 genLadder 同口径）：决定对阵图走双败布局还是单败链布局 */
  function ladderIsDouble(st) {
    var v = st && st.config && st.config.ladderDouble;
    return v === 1 || v === '1' || v === true;
  }

  /* 擂台赛专属 UI：顶部固定擂主卡 + 对战轨迹 + 挑战队列 + 实时战绩榜 */
  function kingArena(t, st, gi, suffix) {
    var tids = st.teamIds || [], cfg = st.config || {}, ms = st.matches || [];
    var lbOn = FT.kingLBOn(cfg);
    var prog = FT.kingProgress(tids, cfg, ms);
    var nameOf = function (tid) {
      var tm = tid ? findTeam(t, tid) : null;
      return tm ? tm.name : '待定';
    };
    var rowOf = function (tid) { return prog.rows.find(function (r) { return r.tid === tid; }) || {}; };
    var throne = prog.defender, tr = rowOf(throne);
    var rankTxt = prog.ranked.length ? ('已锁定 ' + prog.ranked.length + '/' + prog.target + ' 个名次') : '尚未锁定名次';
    var needList = (tr.need || []).filter(function (x) { return x.tot > 0; });
    var bestPct = 0, needParts = [];
    needList.forEach(function (x) {
      var p = x.tot ? Math.min(1, x.got / x.tot) : 0;
      if (p > bestPct) bestPct = p;
      if (x.left > 0) needParts.push('还差 ' + x.left + ' ' + x.label);
    });
    var needTxt = needParts.length ? needParts.slice(0, 3).join(' · ') : '已达夺冠条件';
    var throneHTML = '<div class="king-throne">' +
      '<div class="king-throne-top"><span class="king-crown">' + UT.ic('crown') + '</span>' +
      '<div class="king-throne-name">' + esc(nameOf(throne)) +
      '<span class="king-throne-tag">' + (lbOn ? '当前擂主（胜者组）' : '当前擂主') +
      (prog.reason === 'lbRevive' ? ' · 复活登顶' : '') + '</span></div>' +
      '<div class="king-throne-rank">' + rankTxt + '</div></div>' +
      '<div class="king-throne-stats">' +
      '<span><b>' + (tr.wins || 0) + '</b> 胜</span><span><b>' + (tr.losses || 0) + '</b> 负</span>' +
      '<span><b>' + (tr.streak || 0) + '</b> 连胜</span><span><b>' + (tr.defend || 0) + '</b> 守擂</span>' +
      '<span><b>' + (tr.mapPts || 0) + '</b> 盘分</span></div>' +
      '<div class="king-prog"><div class="king-prog-bar" style="width:' + Math.round(bestPct * 100) + '%"></div></div>' +
      '<div class="king-prog-txt">距离下一名次 / 夺冠：' + esc(needTxt) + '</div>' +
      '</div>';
    // 对战轨迹（从上到下 = 时间顺序；擂主更替时插一条登顶标记）
    var trail = ms.map(function (m, idx) {
      var prevW = idx > 0 ? FT.winnerOf(ms[idx - 1]) : null;
      var crown = idx > 0 && m.status !== 'pending' && prevW && m.s1.tid && prevW !== m.s1.tid;
      var cur = m.status === 'ready';
      return '<div class="king-step' + (cur ? ' cur' : '') + (m.status === 'done' ? ' done' : '') + '">' +
        '<div class="king-step-no">' + (idx + 1) + '</div>' +
        '<div class="king-step-body">' +
        (crown && (!lbOn || m.stage !== 'lb') ? '<div class="king-crown-line">' + UT.ic('crown') + ' ' + esc(nameOf(m.s1.tid)) + ' 登顶擂主</div>' : '') +
        '<div class="king-step-hd">' +
        (lbOn && m.stage === 'gf' ? '' + UT.ic('swords') + ' 败者组冠军复活挑战'
          : lbOn && m.stage === 'lb' ? '↳ 败者组 U · 第 ' + (idx + 1) + ' 场'
            : (cur ? '' + UT.ic('swords') + ' 当前挑战' : m.status === 'done' ? '已完成' : '待定')) +
        (idx === ms.length - 1 && prog.done ? ' · 决出名次' : '') + '</div>' +
        mbox(t, st, m) + '</div></div>';
    }).join('');
    var q = (prog.queue || []).filter(function (tid) {
      return prog.stats[tid].alive && !prog.ranked.some(function (r) { return r.tid === tid; });
    });
    var queueHTML = q.length
      ? q.map(function (tid, i) {
          return '<span class="king-qchip' + (i === 0 ? ' next' : '') + '">' +
            '<i>' + (i + 1) + '</i>' + esc(nameOf(tid)) + (i === 0 ? ' <em>下一位</em>' : '') + '</span>';
        }).join('')
      : '<span class="dim">队列已空（名次全部锁定或进入收尾）</span>';
    var qi = null;
    try { qi = qualInfo(t, st); } catch (e) { qi = null; }
    var cutN = (qi && qi.cut && qi.cut.mode === 'topN') ? (parseInt(qi.cut.n, 10) || 0) : 0;
    var board = prog.rows.map(function (r) {
      var medal = ['' + UT.ic('award') + '', '' + UT.ic('award') + '', '' + UT.ic('award') + ''][r.rank - 1] || '';
      var tag = r.locked ? '<span class="badge ok">' + esc(r.locked === 'lastAlive' ? '末席' : '已定第' + r.rank + '名') + '</span>'
        : !r.alive ? '<span class="badge run">第 ' + r.elimSeq + ' 位淘汰</span>' : '';
      var pTxt = r.locked ? '名次已锁定' : !r.alive ? '已出局 · 锁定末尾'
        : (r.need || []).filter(function (x) { return x.left > 0; })
          .slice(0, 2).map(function (x) { return '差 ' + x.left + x.label; }).join(' · ') || '已达标';
      var cls = [];
      if (r.tid === throne) cls.push('king-row-throne');
      if (cutN > 0) cls.push(r.rank <= cutN ? 'ql-qual' : 'ql-out');
      if (cutN > 0 && r.rank === cutN) cls.push('cut-qual');
      return '<tr' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + '>' +
        '<td>' + medal + (medal ? '' : (r.rank)) + '</td>' +
        '<td class="l">' + esc(nameOf(r.tid)) + (r.tid === throne ? ' ' + UT.ic('crown') + '' : '') + ' ' + tag + '</td>' +
        '<td>' + r.wins + '</td><td>' + r.losses + '</td><td>' + r.streak + '</td>' +
        '<td>' + r.mapPts + '</td>' +
        (lbOn ? '<td class="dim">' + esc((prog.groups && prog.groups[r.tid]) || '胜者组') + '</td>' : '') +
        '<td class="dim">' + esc(pTxt) + '</td></tr>';
    }).join('');
    var gfBanner = (lbOn && prog.phase === 'gf' && prog.lbChamp)
      ? '<div style="margin-top:10px;padding:8px 12px;border-radius:8px;border:1px solid var(--accent);background:color-mix(in srgb,var(--accent) 14%,var(--panel2));font-size:13px;color:var(--accent);font-weight:700">' +
        '' + UT.ic('swords') + ' 败者组冠军 ' + esc(nameOf(prog.lbChamp)) + ' 向擂主 ' + esc(nameOf(throne)) + ' 发起复活挑战（单场定胜负）</div>' : '';
    var lbQueueHTML = '';
    if (lbOn) {
      var lq = (prog.lbQueue || []).filter(function (tid) {
        return prog.stats[tid] && prog.stats[tid].alive;
      });
      var lbChips = (prog.lbHolder ? '<span class="king-qchip next"><i>守</i>' + esc(nameOf(prog.lbHolder)) + ' <em>败者组守擂</em></span>' : '') +
        (prog.lbChamp ? '<span class="king-qchip next"><i>冠</i>' + esc(nameOf(prog.lbChamp)) + ' <em>待挑战擂主</em></span>' : '') +
        lq.map(function (tid, i) {
          return '<span class="king-qchip"><i>' + (i + 1) + '</i>' + esc(nameOf(tid)) + '</span>';
        }).join('');
      lbQueueHTML = '<h3 style="margin-top:14px">↳ 败者组队列 <span class="dim">' +
        esc(cfg.kingLBMode === 'seed' ? '按种子序' : '按掉落先后') + ' · 默认 2 败出局</span></h3>' +
        '<div class="king-queue">' + (lbChips || '<span class="dim">败者组暂无队伍</span>') + '</div>';
    }
    return '<div class="king-arena" id="kingArena' + (suffix || '') + '">' +
      throneHTML + gfBanner +
      '<div class="king-cols">' +
      '<section class="king-left"><h3>' + UT.ic('swords') + ' 对战轨迹 <span class="dim">共 ' + ms.length + ' 场 · 擂主恒在顶部</span></h3>' +
      '<div class="king-trail">' + (trail || '<p class="hint">尚未开赛</p>') + '</div></section>' +
      '<section class="king-right"><h3>' + UT.ic('clipboard') + ' 实时战绩榜 <span class="dim">' +
      (cutN > 0 ? '前 ' + cutN + ' 名晋级 · ' : '') + '胜场 → 大分 → 小分 · 淘汰锁末尾</span></h3>' +
      '<table class="stand king-board"><thead><tr><th>名次</th><th>队伍</th><th>胜</th><th>负</th><th>连胜</th><th>盘分</th>' +
      (lbOn ? '<th>所在组</th>' : '') + '<th>进度</th></tr></thead>' +
      '<tbody>' + board + '</tbody></table>' +
      '<h3 style="margin-top:14px">' + UT.ic('target') + ' 挑战队列 <span class="dim">' + (lbOn ? '胜者组 · 败者回队尾' : '败者回队尾') + '</span></h3>' +
      '<div class="king-queue">' + queueHTML + '</div>' + lbQueueHTML + '</section>' +
      '</div></div>';
  }

  function renderBracketBase(t, st, gi, suffix) {
    if (st.type === 'single') return singleBracket(t, st, gi, suffix);
    if (st.type === 'triple') return tripleBracket(t, st, gi, suffix);
    if (st.type === 'quad') return quadBracket(t, st, gi, suffix);
    if (st.type === 'ladder') {
      // 分级挑战赛：WB = 阶梯挑战链；双败 → 双败布局（wb+lb+gf），单败 → 单败链布局
      return ladderIsDouble(st) ? doubleBracket(t, st, gi, suffix) : singleBracket(t, st, gi, suffix);
    }
    if (st.type === 'king') return kingArena(t, st, gi, suffix); // 擂台赛：擂主卡+轨迹+战绩榜
    return doubleBracket(t, st, gi, suffix);
  }

  /* ===== 淘汰赛时间轴回看（用户点子6，V1.0.28.264）=====
   * 各泳道的 m.round 是阶段内编号（败者组从 0 重排、gf 另编）→ 没有全局轮序；
   * 这里按依赖深度给每场编波次 wave（roots=0 基，「第 K 轮」= wave≤K 的快照）：
   *  ① 依赖闭包：显示场的来源场必在更早波次 → 快照不会出现「席位来自被隐藏的场」；
   *   ② gf/名次战（链尾）自动殿后，与「截至该轮」的时间直觉一致。
   * 纯渲染接线：状态通道复用 rr/swiss 的 viewRound（0 基、null=全部），不动引擎与数据。 */
  function elimWaves(st) {
    var byId = {};
    st.matches.forEach(function (m) { byId[m.id] = m; });
    var memo = {}, busy = {};
    function depth(m) {
      if (memo[m.id] != null) return memo[m.id];
      if (busy[m.id]) return 0; // 结构成环（异常数据）按根处理，不递归死循环
      busy[m.id] = 1;
      var d = 0;
      [m.s1, m.s2].forEach(function (s) {
        if (s && s.fm && byId[s.fm]) d = Math.max(d, depth(byId[s.fm]) + 1);
      });
      busy[m.id] = 0;
      memo[m.id] = d;
      return d;
    }
    var map = {}, count = 0;
    st.matches.forEach(function (m) {
      var w = depth(m);
      map[m.id] = w;
      if (w + 1 > count) count = w + 1;
    });
    return { map: map, count: count };
  }

  /* 回看判定：null = 不出控件（无完赛 / 只有一波 / 非淘汰赛型）；
     K = null = 「全部」默认视图（对阵图内容与现状逐字节一致，只多一行页签，观感对齐 rr/swiss）。 */
  function elimReviewOf(st, kr) {
    if (!st || (st.type !== 'single' && st.type !== 'double' &&
      st.type !== 'triple' && st.type !== 'quad')) return null;
    if (!st.matches.some(function (m) { return m.status === 'done'; })) return null; // 无完赛场次隐藏控件
    var wv = elimWaves(st);
    if (wv.count < 2) return null; // 只有一波 → 没有可切的轮次
    var K = kr === undefined ? viewRound : kr; // 交叉阶段二传独立键；未传（单阶段）沿用 viewRound
    if (!(K >= 0 && K < wv.count)) K = null; // 越界（残留）→ 回退「全部」
    return { map: wv.map, count: wv.count, K: K };
  }

  /* 进行中标记：最早还有未完赛（非 bye/skipped）场次的波次；完赛阶段 -1 */
  function elimLiveWave(st, rv) {
    if (st.status === 'done') return -1;
    var best = -1;
    st.matches.forEach(function (m) {
      if (m.status === 'done' || m.status === 'bye' || m.status === 'skipped') return;
      var w = rv.map[m.id];
      if (w != null && (best < 0 || w < best)) best = w;
    });
    return best;
  }

  /* 轮次页签（观感与 rr/swiss 的 .roundtabs 一致，走同一个 round-view 通道） */
  function elimRoundTabs(st, rv, xtag) {
    var live = elimLiveWave(st, rv);
    var xA = xtag ? ' data-x="' + xtag + '"' : ''; // data-x 分桶：p2 → viewRoundP2，缺省 → viewRound
    var btns = ['<button class="segbtn' + (rv.K === null ? ' on' : '') +
      '" data-act="round-view"' + xA + ' data-r="all">全部</button>'];
    for (var w = 0; w < rv.count; w++) {
      btns.push('<button class="segbtn' + (rv.K === w ? ' on' : '') +
        '" data-act="round-view"' + xA + ' data-r="' + w + '">第 ' + (w + 1) + ' 轮' +
        (live === w ? ' ·<span class="live">进行中</span>' : '') + '</button>');
    }
    return '<div class="tabrow"><div class="seg roundtabs">' + btns.join('') + '</div></div>';
  }

  /* 回看态战绩榜：只统计截至第 K 波的完赛场次（对齐 rr/swiss 回看「截至该轮」口径）。
   * 淘汰线 = 负场达到该赛制生命上限（单1/双2/三3/四4）；在更早波次的快照里该队尚未出局 → 仍显示存活。 */
  function elimStandingsThrough(t, st, rv) {
    if (!rv || rv.K == null) return '';
    var K = rv.K;
    var lives = st.type === 'single' ? 1 : st.type === 'double' ? 2 : st.type === 'triple' ? 3 : 4;
    var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    function snapRows(tids) {
      var rec = {}, order = [];
      tids.forEach(function (tid) { rec[tid] = { w: 0, l: 0 }; order.push(tid); });
      st.matches.forEach(function (m) {
        if (rv.map[m.id] > K || m.status !== 'done') return;
        if (!m.t1 || !m.t2 || rec[m.t1] == null || rec[m.t2] == null) return;
        if (m.sa > m.sb) { rec[m.t1].w++; rec[m.t2].l++; }
        else if (m.sb > m.sa) { rec[m.t2].w++; rec[m.t1].l++; }
      });
      var rows = order.map(function (tid) {
        var r = rec[tid];
        r.tid = tid;
        r.out = r.l >= lives;
        return r;
      });
      rows.sort(function (a, b) { // 存活在前 → 胜场多在前 → 负场少在前（稳定排序，队内保序）
        if (a.out !== b.out) return a.out ? 1 : -1;
        if (b.w !== a.w) return b.w - a.w;
        return a.l - b.l;
      });
      return rows;
    }
    function table(title, tids) {
      var rows = snapRows(tids);
      var body = rows.map(function (r, i) {
        var tm = findTeam(CT, r.tid);
        return '<tr' + (r.out ? ' class="ql-out"' : '') + '>' +
          '<td class="tbrk">' + (i + 1) + '</td>' +
          '<td class="l">' + teamLink(r.tid, esc(tm ? tm.name : '—')) + '</td>' +
          '<td>' + r.w + '</td><td>' + r.l + '</td>' +
          '<td>' + (r.out ? '<span class="badge">已淘汰</span>'
            : '<span class="badge ok">存活</span>') + '</td></tr>';
      }).join('');
      return '<div class="standbox"><h4>' + title +
        ' <span class="dim">· 截至第 ' + (K + 1) + ' 轮</span></h4>' +
        '<table class="stand"><thead><tr><th>#</th><th>队伍</th><th>胜</th><th>负</th><th>状态</th></tr></thead>' +
        '<tbody>' + body + '</tbody></table></div>';
    }
    var head = '<div class="banner">' + UT.ic('clock') + ' 回看快照 · 仅统计截至第 ' + (K + 1) + ' 轮的完赛场次' +
      '<span class="dim">已淘汰队在更早轮次按当时状态显示为存活 · 点「全部」恢复最新</span></div>';
    var tables = isGroupedStage(st) && (st.groups || []).length > 1
      ? (st.groups || []).map(function (g, gi) { return table(letters[gi] + ' 组战绩', g.slice()); }).join('')
      : table('战绩', (st.teamIds || []).slice());
    return head + '<div' + standGridAttrs(st) + '>' + tables + '</div>';
  }

  function bracketPanel(t, st, rv, xtag) {
    rv = rv || null;
    /* 回看快照：只渲染 wave≤K 的场次（依赖闭保证来源场必在内）；布局/连线仍按真实 st
       走 drawBrackets → 可见场次坐标与「全部」视图完全一致，>K 的列留白（隐藏）。 */
    var rst = st;
    if (rv && rv.K != null) {
      rst = Object.assign({}, st, {
        _noSrc: st, // 比赛编号按原阶段全赛程算，回看隐藏场次不让编号漂移
        matches: st.matches.filter(function (m) { return rv.map[m.id] <= rv.K; })
      });
    }
    try { curQB = qualBadges(t, st, rst); } catch (eQB) { curQB = qualBadges(t, st); } // 「晋级线」场次：赢下即确保门票
    var tabs = rv ? elimRoundTabs(st, rv, xtag) : '';
    // 分组淘汰：每组一张独立对阵图
    if (isGroupedStage(st)) {
      var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      var blocks = (st.groups || []).map(function (g, gi) {
        return '<div class="gblock"><div class="gtitle">' + letters[gi] + ' 组对阵图' +
          '<span class="dim">' + g.length + ' 队 · ' + esc(fmtLabel(st)) + '</span></div>' +
          renderBracketBase(t, rst, gi, '-g' + gi) + exactSection(t, rst, gi) + '</div>';
      }).join('');
      return tabs + '<div class="groupedsched multicols" style="grid-template-columns:repeat(' +
        uiPrefs.elimCols + ',minmax(0,1fr))">' + (blocks || '<div class="empty sm">暂无对阵</div>') + '</div>' +
        crossSection(t, rst); // 跨组精确排名赛区（整块挂在分组网格之后，不进 .brwrap）
    }
    return tabs + renderBracketBase(t, rst, null, '') + exactSection(t, rst, null) +
      (st.type === 'bridge' ? bridgeSection(t, rst) : '');
  }

  /* 跨组附加赛赛区（自动编织，xpiOn 默认关）：分组名次交叉对决，不改原有晋级名额 */
  function xpiSection(t, st) {
    var ms = (st.matches || []).filter(function (m) {
      return m.stage === 'xpi' && m.status !== 'skipped';
    });
    if (!ms.length) return '';
    return '<div class="exactbox"><div class="exact-title">跨组附加赛 · 自动编织' +
      '<span class="dim">按分组名次交叉对决，胜者仅作附加赛结果，不改原有晋级名额</span></div>' +
      exStageHTML(t, st, ms, '跨组附加赛', 'xpi') + '</div>';
  }

  /* 名次桥赛区（全员名次排定赛）：按淘汰轮次分档排位，复用精确排名赛区的连线与录分按钮 */
  function bridgeSection(t, st) {
    var ms = (st.matches || []).filter(function (m) {
      return /^br\d/.test(m.stage || '') && m.status !== 'skipped';
    });
    if (!ms.length) return '';
    var groups = {};
    ms.forEach(function (m) {
      var k = String(m.stage).split('x')[0];
      (groups[k] = groups[k] || []).push(m);
    });
    var blocks = Object.keys(groups).sort(function (a, b) {
      return parseInt(a.replace(/\D/g, ''), 10) - parseInt(b.replace(/\D/g, ''), 10);
    }).map(function (k) {
      var g = groups[k], lo = 999, hi = 0;
      g.forEach(function (m) {
        if (!m.bridge) return;
        lo = Math.min(lo, m.bridge.winPlace);
        hi = Math.max(hi, m.bridge.losePlace);
      });
      return exStageHTML(t, st, g, '第 ' + lo + '~' + hi + ' 名档', 'bridge');
    }).join('');
    return '<div class="exactbox"><div class="exact-title">名次桥 · 淘汰队分档排位' +
      '<span class="dim">同一轮淘汰进入同档，档内小型淘汰树排定具体名次，完整产出 1~' + st.teamIds.length + ' 名</span></div>' +
      blocks + '</div>';
  }

  /* ===== 精确赛区结构化渲染（结构视觉升级，无条件生效）=====
   * 按 fm 链连通分量 = 一个「结构」（一个 .exstage）；层深 = 从非精确来源出发的最长 fm 链
   * （渲染期现算，round 不改 → 生成面逐字节自动成立）；每层一个 .excol（列头「第k层」），
   * 层内按「来源场序、胜者支在前」排（败者支/名次战在主位下方顺排），
   * 每层内联 margin-top=(2^d−1)×43px 使胜者支居中；结构内挂 <svg class="brsvg"> 供连线。
   * 不加 .brwrap 类（PNG 导出分支照旧）；css 零改动，间距全走内联。 */
  function exStructs(ms) {
    var byId = {};
    ms.forEach(function (m) { byId[m.id] = m; });
    var seen = {}, comps = [];
    ms.forEach(function (root) {
      if (seen[root.id]) return;
      var list = [], stack = [root];
      seen[root.id] = 1;
      while (stack.length) {
        var x = stack.pop();
        list.push(x);
        [x.s1, x.s2].forEach(function (s) { // 向来源走
          if (!s || !s.fm || seen[s.fm] || !byId[s.fm]) return;
          seen[s.fm] = 1; stack.push(byId[s.fm]);
        });
        ms.forEach(function (y) {           // 向下游走（无向连通）
          if (seen[y.id]) return;
          if ((y.s1 && y.s1.fm === x.id) || (y.s2 && y.s2.fm === x.id)) { seen[y.id] = 1; stack.push(y); }
        });
      }
      comps.push(list);
    });
    comps.sort(function (a, b) {
      function lo(list) {
        var v = Infinity;
        list.forEach(function (m) { if (m.exBand) v = Math.min(v, m.exBand[0]); });
        return v;
      }
      return lo(a) - lo(b);
    });
    return comps;
  }
  /* 层深：从非精确来源（本结构外 / 无来源）出发的最长 fm 链 */
  function exDepth(m, byId, memo) {
    if (memo[m.id] != null) return memo[m.id];
    var d = 0;
    [m.s1, m.s2].forEach(function (s) {
      if (s && s.fm && byId[s.fm]) d = Math.max(d, exDepth(byId[s.fm], byId, memo) + 1);
    });
    memo[m.id] = d;
    return d;
  }
  /* 一个结构 → 一个 .exstage（层深分列 + 内联连线层） */
  function exStageHTML(t, st, list, title, tag) {
    var byId = {}, memo = {}, orig = {};
    list.forEach(function (m, i) { byId[m.id] = m; orig[m.id] = i; });
    var layers = [];
    list.forEach(function (m) {
      var d = exDepth(m, byId, memo);
      (layers[d] = layers[d] || []).push(m);
    });
    var posOf = {}, cols = [];
    for (var d = 0; d < layers.length; d++) {
      var L = layers[d] || [];
      if (!L.length) continue;
      var keyed = L.map(function (m) {
        var p = Infinity, ft = 0;
        [m.s1, m.s2].forEach(function (s) {
          if (!s || !s.fm || !byId[s.fm]) return;
          if (posOf[s.fm] != null) p = Math.min(p, posOf[s.fm]);
          if (s.ft === 'l') ft = 1; // 败者支排在主位（胜者支）下方
        });
        return { m: m, p: p, ft: ft, i: orig[m.id] };
      });
      keyed.sort(function (a, b) { return (a.p - b.p) || (a.ft - b.ft) || (a.i - b.i); });
      L = keyed.map(function (k) { return k.m; });
      L.forEach(function (m, i) { posOf[m.id] = i; });
      var boxes = L.map(function (m) { return mbox(t, st, m); }).join('');
      cols.push('<div class="excol" style="margin-top:' + ((Math.pow(2, d) - 1) * 43) + 'px">' +
        '<div class="excol-h">第' + (d + 1) + '层</div>' +
        '<div class="matchlist col">' + boxes + '</div></div>');
    }
    return '<div class="exstage" data-ex="' + tag + '"><div class="exstage-h">' + title + '</div>' +
      '<div class="exrounds" style="position:relative"><svg class="brsvg"></svg>' +
      cols.join('<div class="exarrow" title="晋级方向">➜</div>') + '</div></div>';
  }
  /* 结构标题：按该结构覆盖的名次区间命名（第9~16名结构 / 第5~8名结构…），
   * 副标保留旧赛区的可读锚点（子轮次 =「名次子签位」、单一名次战 =「第5名战」） */
  function exStructTitle(st, list) {
    var lo = Infinity, hi = -Infinity, ranks = [], pexM = null;
    list.forEach(function (m) {
      if (m.exBand) { lo = Math.min(lo, m.exBand[0]); hi = Math.max(hi, m.exBand[1]); }
      var pr = /^p(\d+)$/.exec(m.stage);
      if (pr) {
        var nm = '第' + pr[1] + '名战';
        if (ranks.indexOf(nm) < 0) ranks.push(nm);
      } else if (m.stage === 'pex' && !pexM) pexM = m;
    });
    var base = lo <= hi ? '第' + lo + '~' + hi + '名结构' : shortLabel(st, list[0]);
    var subs = [];
    if (pexM) subs.push(shortLabel(st, pexM));   // 名次子签位（子轮次）
    if (ranks.length === 1) subs.push(ranks[0]); // 只标单一名次战，避免标题过长
    return subs.length ? base + ' · ' + subs.join(' · ') : base;
  }

  /* 精确排名赛区（第5~15名战 + 子轮次）：按 fm 链结构分块、块内按层深分列 */
  function exactSection(t, st, gi) {
    var ms = st.matches.filter(function (m) {
      return FT.EXACT_STAGES[m.stage] && !m.cross && m.status !== 'skipped' &&
        (gi == null ? m.group == null : m.group === gi);
    });
    if (!ms.length) return '';
    var blocks = exStructs(ms).map(function (list) {
      return exStageHTML(t, st, list, exStructTitle(st, list), 'exact');
    }).join('');
    return '<div class="exactbox"><div class="exact-title">精确排名赛区' +
      '<span class="dim">第5~15名战按需生成；季军战见对阵图</span></div>' + blocks + '</div>';
  }

  /* 跨组精确排名赛区（总名次1~4）：与组内名次战同一套结构渲染，
   * 单独挂在分组对阵图网格之后（不进 .groupedsched，也不加 .brwrap） */
  function crossSection(t, st) {
    var ms = st.matches.filter(function (m) {
      return m.cross === 1 && m.status !== 'skipped' && m.group == null;
    });
    if (!ms.length) return '';
    /* 跨组场整体是一个「跨组第1~4名」结构（2/3 组的场次之间没有 fm 链，
       按连通分量会碎成孤盒，这里按整套跨组系统渲染；层深仍按 fm 链现算） */
    var block = exStageHTML(t, st, ms, '跨组第1~4名', 'cross');
    return '<div class="exactbox"><div class="exact-title">跨组精确排名赛区' +
      '<span class="dim">按组内名次（A组第1名…）交叉决出总名次1~4</span></div>' + block + '</div>';
  }

  /* 分组淘汰：每组排名表（名次 + 胜负） */
  function elimGroupTables(t, st) {
    var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var qi = qualInfo(t, st);
    var overallTopSet = null;
    if (qi && qi.cut && qi.cut.mode === 'topN') {
      overallTopSet = {};
      FT.placements(st).slice(0, qi.cut.n).forEach(function (x) { overallTopSet[x] = 1; });
    }
    var tables = (st.groups || []).map(function (g, gi) {
      var gms = st.matches.filter(function (m) { return m.group === gi; });
      var clone = Object.assign({}, st, { matches: gms, teamIds: g });
      var pl = FT.elimPlacements(clone);
      var rec = {};
      gms.forEach(function (m) {
        if (m.status !== 'done') return;
        if (!rec[m.t1]) rec[m.t1] = { w: 0, l: 0 };
        if (!rec[m.t2]) rec[m.t2] = { w: 0, l: 0 };
        if (m.sa > m.sb) { rec[m.t1].w++; rec[m.t2].l++; }
        else if (m.sb > m.sa) { rec[m.t2].w++; rec[m.t1].l++; }
      });
      var row0 = pl.length ? pl[0] : null;
      var gDone = groupDone(st, isGroupedStage(st) ? gi : null);
      var lockRows = pl.map(function (tid) {
        var rr0 = rec[tid] || { w: 0, l: 0 };
        return { tid: tid, w: rr0.w, pts: rr0.w, played: rr0.w + rr0.l };
      });
      var locks = (!gDone && qi) ? FT.computeLocks(st, lockRows) : null; // 提前锁定（V1.0.0.52）
      var ppl = gDone ? null : purpleSets(t, st, gi); // 紫（复活牌/局空）
      var rows = pl.map(function (tid, i) {
        var tm = findTeam(CT, tid);
        var r = rec[tid] || { w: 0, l: 0 };
        var flags = cutFlags(qi, st, gi, i, row0, tid, pl[i + 1], overallTopSet);
        var tint = gDone
          ? tintFor(qi, st, gi, i, tid, overallTopSet)
          : (manualTint(st, tid) || purpleOf(ppl, tid) || lockTint(qi, st, gi, i, tid, locks && locks[tid]));
        var cls = [];
        if (i < 1) cls.push('qline');
        if (tint) cls.push(tint);
        if (flags.q) cls.push('cut-qual');
        if (flags.b) cls.push('cut-bye');
        if (flags.p) cls.push('cut-pi');
        var trCls = cls.length ? ' class="' + cls.join(' ') + '"' : '';
        if (tint === 'ql-revive') {
          trCls += ' style="background:rgba(168,120,255,.16)" title="' + esc(purpleWhy(ppl, tid)) + '"';
        }
        // 名次号可点 → 手动标记（无裁决卡，V1.0.9.127；终局完全排名覆盖手动标记）
        var cells = '<td class="tbrk" data-act="rank-menu" data-tbl="-1" data-i="' + i +
          '" data-tid="' + tid + '" title="手动标记">' + (i + 1) + '</td>' +
          '<td class="l">' + teamLink(tid, esc(tm ? tm.name : '—')) + '</td>' +
          '<td>' + r.w + '</td><td>' + r.l + '</td>';
        return '<tr' + trCls + '>' + cells + '</tr>';
      }).join('');
      return '<div class="standbox"><h4>' + letters[gi] + ' 组排名</h4><table class="stand">' +
        '<thead><tr><th>#</th><th>队伍</th><th>胜</th><th>负</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table>' +
        '<p class="hint">组内按淘汰进度排序；晋级名额由阶段来源（每组前 K）决定。</p></div>';
    }).join('');
    return '<div' + standGridAttrs(st) + '>' + tables + '</div>';
  }

  /* 空位直通场：某侧永远产不出队伍（纯空位 / 轮空的负方 / 直通场的负方…）——
   * 对阵图上隐藏，席位直接落到下一轮显示（V0.30.1，参考 Challonge 式画法） */
  function isVoidSide(s) { return !s || (!s.tid && !s.fm); }
  function sideNever(st, s, d) {
    if (!s) return true;
    if (s.tid) return false;
    if (!s.fm) return true;
    if (d > 12) return false;
    var src = FT.findMatch(st, s.fm);
    if (!src) return false;
    if (src.status === 'bye') {
      if (s.ft === 'l') return true;            // 轮空没有负方
      if (s.ft === 'a') return !src.t1;
      if (s.ft === 'b') return !src.t2;
      return false;                              // 胜者·轮空 = 那支队
    }
    if (isPassMatch(st, src)) {
      if (s.ft === 'l') return true;             // 直通场只有一个队，没有负方
      var realS = sideNever(st, src.s1, d + 1) ? src.s2 : src.s1;
      return sideNever(st, realS, d + 1);         // 胜方 = 真实一侧的值
    }
    return false;
  }
  function isPassMatch(st, m) { return !!m && (sideNever(st, m.s1, 0) || sideNever(st, m.s2, 0)); }

  /* ---------- 混源方框显示侧序（boxSides，纯显示层） ----------
   * 双败/三败（含分级挑战赛双败尾段）的报告框/方框中，两侧来自不同上游时：
   * 按来源场次 (组序, 轮次深浅) 排 —— 组序 wb=0 < lb1/lb=1 < lf/lb2=2 < 四败 lb3=2.5 < gf/gf2/3rd=3
   * （越「高组」越靠上）；同组内轮次越深（掉下得越晚）越靠上（WB R2 败者 > WB R1 败者）。
   * 任一侧无 fm（直入/轮空占位）或同源同轮 → 保持现状顺序；非淘汰阶段（rr/swiss/名次战）不参与。
   * 只交换显示取侧（mrow / mbox / 录入弹窗行序），结构数据 s1/s2/t1/t2 与录入提交不变。 */
  var BOX_GRP = { wb: 0, lb: 1, lb1: 1, lf: 2, lb2: 2, lb3: 2.5, gf: 3, gf2: 3, '3rd': 3 };
  function boxSrcKey(st, s) {
    if (!s || !s.fm) return null;
    var src = FT.findMatch(st, s.fm), g = 0;
    while (src && isPassMatch(st, src) && g++ < 12) { // 穿透隐藏的轮空/空轮直通场
      var realS = sideNever(st, src.s1, 0) ? src.s2 : src.s1;
      if (!realS || realS.tid || !realS.fm) return null;
      src = FT.findMatch(st, realS.fm);
    }
    if (!src) return null;
    var gr = BOX_GRP[src.stage];
    if (gr === undefined) return null;
    return { g: gr, r: src.round || 0 };
  }
  /* 返回 [上行侧, 下行侧]（侧号 1/2 = m.s1/s2；mrow 等横排场景 = [前, 后]） */
  function boxSides(st, m) {
    if (!m || !st) return [1, 2];
    var a = boxSrcKey(st, m.s1), b = boxSrcKey(st, m.s2);
    if (!a || !b) return [1, 2];
    if (a.g !== b.g) return a.g < b.g ? [1, 2] : [2, 1];
    if (a.r !== b.r) return a.r > b.r ? [1, 2] : [2, 1];
    return [1, 2];
  }

  function roundsOf(st, grp, gi) {
    var by = {};
    st.matches.forEach(function (m) {
      if (m.stage !== grp) return;
      if (m.status === 'skipped' && !m.ee) return; // 已失效的后续轮次不渲染（earlyExit 跳过保留展示）
      if (isPassMatch(st, m)) return;      // 隐藏轮空/空轮直通场（V0.30.1）
      if (gi != null && m.group !== gi) return;
      if (gi == null && m.group != null) return;
      (by[m.round] = by[m.round] || []).push(m);
    });
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; })
      .map(function (r) { return by[r]; });
  }

  /* 加赛场（reset 续场）可见性（2026-12-16 用户定稿）：只在已触发后出现。
   * 续场 = 系列赛续场（cond.prev：三败 lf/gf、四败挑战链）或双败/阶梯 gf2。
   * 引擎在首场未打时把续场保持 pending；首场打完未触发 → skipped，触发 → ready。
   * 故 pending 的续场不入图（列头/盒/连线都不出现），未触发时保持普通向右延长的对阵线；
   * 已触发（ready/done）及回看快照仍按三规则渲染。 */
  function isResetCont(m) {
    return !!m && ((m.cond && m.cond.prev) || m.stage === 'gf2');
  }
  function isResetPending(m) { return isResetCont(m) && m.status === 'pending'; }

  /* 系列赛分组（2026-12-16 用户定稿渲染三规则）：按轮次分组后处理「加赛场续场」——
   *  - lf（败决）续场 → 并入源场组（同列 = 向下延伸）；
   *  - gf 类续场：源场是本框非续场末轮（双败/三败总决赛、四败 F3 总决赛）→ 独立新组
   *    （向右延伸，列头 = 原名 +（reset））；否则（四败 F1/F2 链中级联）→ 并入源场组（向下）。
   * 续场判定：cond.prev 指向同框可见场，或 stage='gf2'（双败经典重赛，源 = s1.fm）。
   * 过滤口径与 roundsOf 同源（skipped 不渲染 / 轮空直通隐藏 / 分组），未触发（skipped）
   * 的续场整场不出现 → 现状逐字节不变。 */
  function seriesGroups(st, stageName, inG) {
    var vis = st.matches.filter(function (m) {
      if (m.stage !== stageName && !(stageName === 'gf' && m.stage === 'gf2')) return false;
      if (m.status === 'skipped' && !m.ee) return false;
      if (isResetPending(m)) return false;
      if (isPassMatch(st, m)) return false;
      return inG ? inG(m) : true;
    });
    var idMap = {};
    vis.forEach(function (m) { idMap[m.id] = m; });
    function contOf(m) {
      if (m.cond && m.cond.prev && idMap[m.cond.prev]) return idMap[m.cond.prev];
      if (m.stage === 'gf2' && m.s1 && m.s1.fm && idMap[m.s1.fm]) return idMap[m.s1.fm];
      return null;
    }
    var by = {};
    vis.forEach(function (m) { (by[m.round] = by[m.round] || []).push(m); });
    var groups = Object.keys(by).map(Number).sort(function (a, b) { return a - b; })
      .map(function (r) { return by[r]; });
    var baseMax = -1;
    vis.forEach(function (m) { if (!contOf(m)) baseMax = Math.max(baseMax, m.round); });
    function gidx(id) {
      for (var i = 0; i < groups.length; i++)
        for (var j = 0; j < groups[i].length; j++) if (groups[i][j].id === id) return i;
      return -1;
    }
    function isDown(m, src) { return stageName === 'lf' || src.round < baseMax; }
    // 向下型：从原组摘出，插到源场之后（同列上下排 = 向下延伸）
    vis.forEach(function (m) {
      var src = contOf(m);
      if (!src || !isDown(m, src)) return;
      var gi = gidx(m.id), si = gidx(src.id);
      if (gi < 0 || si < 0 || gi === si) return; // 已在源组内（四败同轮续场）
      groups[gi] = groups[gi].filter(function (x) { return x.id !== m.id; });
      si = gidx(src.id); // 摘出后重取（组序不变，防御性重算）
      var sj = -1;
      groups[si].forEach(function (x, k) { if (x.id === src.id) sj = k; });
      groups[si].splice(sj + 1, 0, m);
    });
    groups = groups.filter(function (g) { return g.length; });
    // 向右型：迁到源组之后的新组（总决赛类加赛场 = 向右延伸一列；已按轮次分列者不动）
    vis.forEach(function (m) {
      var src = contOf(m);
      if (!src || isDown(m, src)) return;
      var gi = gidx(m.id), si = gidx(src.id);
      if (gi < 0 || si < 0 || gi > si) return; // 双败/三败 gf2 已在更右列 → 不动
      groups[gi] = groups[gi].filter(function (x) { return x.id !== m.id; });
      groups = groups.filter(function (g) { return g.length; });
      si = gidx(src.id);
      groups.splice(si + 1, 0, [m]);
    });
    return groups.filter(function (g) { return g.length; });
  }

  function colLabel(st, grp, r, count, total) {
    if (st.type === 'king' && grp === 'wb') return r === total - 1 ? '夺冠战' : '第 ' + (r + 1) + ' 场';
    if (grp === 'wb') {
      // 单败 / 单败式阶梯（ladderDouble 关）：按位置叫决赛/半决赛/第X轮；双败式按胜者组口径
      var singleLike = st.type === 'single' ||
        (st.type === 'ladder' && !ladderIsDouble(st));
      if (singleLike) {
        if (r === total - 1) return '决赛';
        if (r === total - 2) return '半决赛';        // 按位置判断（隐藏轮空后 R1 可能只有2场）
        if (count === 4 || (r > 0 && r === total - 3)) return '1/4决赛';
        return '第 ' + (r + 1) + ' 轮';
      }
      if (r === total - 1) return '胜者组决赛';
      if (r === total - 2) return '胜者组半决赛';
      if (r > 0 && r === total - 3) return '胜者组1/4决赛';
      return '胜者组 第 ' + (r + 1) + ' 轮';
    }
    if (grp === 'lb' || grp === 'lb1' || grp === 'lb2') {
      var nm = grp === 'lb' ? '败者组' : (grp === 'lb1' ? '一败组' : '二败组');
      if (r === total - 1) return nm + '决赛';
      if (r > 0 && r === total - 2) return nm + '半决赛';
      if (r > 0 && r === total - 3) return nm + '1/4决赛';
      return nm + ' 第 ' + (r + 1) + ' 轮';
    }
    /* 四败（quad）专属列头：三败组 + 终局挑战链（F1 挑战者决赛 / F2 败决 / F3 总决赛）。
     * triple/double 从不以 'lb3'/'gf' 走到本表（其 gf 列头在 bracket 内联写死）→ 零变化。 */
    if (st.type === 'quad' && grp === 'lb3') {
      if (r === total - 1) return '三败组决赛';
      if (r > 0 && r === total - 2) return '三败组半决赛';
      if (r > 0 && r === total - 3) return '三败组1/4决赛';
      return '三败组 第 ' + (r + 1) + ' 轮';
    }
    if (st.type === 'quad' && grp === 'gf') {
      return r === 0 ? '挑战者决赛' : (r === 1 ? '败者组决赛' : '总决赛');
    }
    return '';
  }

  /* 轮空席位：该侧的队伍来自隐藏的轮空/直通场，直接坐在这一轮（V0.30.1） */
  function byeSeatOf(st, side) {
    if (!side || !side.fm) return false;
    var src = FT.findMatch(st, side.fm), g = 0;
    while (src && isPassMatch(st, src) && g++ < 12) {
      var realS = sideNever(st, src.s1, 0) ? src.s2 : src.s1;
      if (realS.tid) return true;
      if (!realS.fm) return false;
      src = FT.findMatch(st, realS.fm);
    }
    return false;
  }
  /* 分级挑战赛轮空席位：首轮不作战、直接坐在后续轮次等待的种子（T1/T2…）。
   * 与上游榜单轮空受惠名单同源（FT.ladderByeTids）；仅预览/未开赛时加「轮空」标。 */
  function ladderByeSeat(st, m, sd) {
    if (!st || st.type !== 'ladder' || !m || m.stage !== 'wb' || !sd || !sd.tid) return false;
    var ids = st.teamIds || [];
    if (isGroupedStage(st) && m.group != null && st.groups && st.groups[m.group]) ids = st.groups[m.group];
    try { return (FT.ladderByeTids(ids, st.config || {}) || []).indexOf(sd.tid) >= 0; } catch (e) { return false; }
  }
  /* 轮空标记只在预览与未开赛时显示；开赛后恢复现状 */
  function seatMarkOn(st) {
    return previewOrg != null ||
      (st.status === 'active' && !st.matches.some(function (x) { return x.status === 'done'; }));
  }

  function mbox(t, st, m) {
    var cls = 'mtch st-' + m.status;
    /* 高亮队伍（V1.1.42）：涉及高亮队 → 盒描边 + 队名标色（淘汰赛行动轨迹） */
    var hlAny = hlHasName(sideDisp(st, m, 1)) || hlHasName(sideDisp(st, m, 2));
    if (hlAny) cls += ' hl';
    /* 显示侧序（boxSides）：混源掉落框走得更远的一侧在上行；只换显示取侧，结构数据不动 */
    var ord = boxSides(st, m);
    var inner;
    if (m.status === 'pending' || m.status === 'skipped') {
      var mk = seatMarkOn(st);
      function pendHalf(which) {
        var sd = which === 1 ? m.s1 : m.s2;
        var seat = mk && (byeSeatOf(st, sd) || ladderByeSeat(st, m, sd));
        /* 波次签位轮空标注（「轮空来源」）：轮空队首场 = WB 第2轮轮空场，两侧已知的 ready 场
         * 由 halfHTML 标注；波次轮空场（轮空×R1胜者）开赛前是 pending，走本分支——同标「轮空」。
         * 仅预览/未开赛显示（mk），lbStart（引擎不走波次，byeTids 可能残留）不标。 */
        var wbye = !seat && mk && sd && sd.tid && st.config && st.config.byeTids &&
          st.config.startMode !== 'lbStart' &&
          st.config.byeTids.indexOf(sd.tid) >= 0 && m.stage === 'wb' && m.round === 1;
        var sdName = sideDisp(st, m, which); // 高亮队伍（V1.1.42）
        var sdHl = (sd && sd.tid && hlHasTid(sd.tid)) || hlHasName(sdName);
        return '<div class="mh' + (seat ? ' bye-seat' : ' dim') + (sdHl ? ' hl' : '') + '"><span class="tn">' +
          esc(sdName) + '</span>' +
          (seat || wbye ? '<span class="byetag">轮空</span>' : '') + '</div>';
      }
      inner = pendHalf(ord[0]) + pendHalf(ord[1]);
      if (m.status === 'skipped') inner = '<div class="mh dim"><span class="tn">' +
        (m.ee === 'in' ? '已出线，跳过' : m.ee === 'out' ? '已出局，跳过' : '不适用') + '</span></div>';
    } else if (m.status === 'bye') {
      // 轮空：显示实际存在的那支队（空位可能在第 1 槽）
      inner = (m.t1 ? halfHTML(t, st, m, 1) : halfHTML(t, st, m, 2)) +
        '<div class="mh bye"><span class="tn">轮空晋级</span></div>';
    } else {
      inner = halfHTML(t, st, m, ord[0]) + halfHTML(t, st, m, ord[1]);
    }
    var tag = '';
    if (m.stage === 'gf' || m.stage === 'lf') {
      var same = st.matches.filter(function (x) { return x.stage === m.stage; });
      if (same.length > 1) tag = (m.stage === 'lf' ? 'LF' : 'G') + (m.round + 1);
      // 加赛场短标签（2026-12-16 渲染规则5）：续场名 = 原名 +（reset），与列头同层
      if (tag && m.cond && m.cond.prev) tag += '（reset）';
    }
    if (curQB && curQB[m.id]) tag = tag ? tag + ' · 晋级线' : '晋级线';
    var act = '';
    if (m.status === 'ready') {
      act = '<button class="mok" data-act="score" title="录入比分">✓</button>';
    } else if (m.status === 'done') {
      act = '<button class="mok edit" data-act="score" title="修改比分">✎</button>';
    }
    return '<div class="' + cls + '" data-mid="' + m.id + '">' +
      matchNoHTML(st, m) +
      (tag ? '<span class="mtag">' + tag + '</span>' : '') + inner + act + '</div>';
  }

  function halfHTML(t, st, m, which) {
    var tid = which === 1 ? m.t1 : m.t2;
    var side = which === 1 ? m.s1 : m.s2;
    if (!tid && side.tid) tid = side.tid;
    var tm = tid ? findTeam(CT, tid) : null;
    var name = (previewOrg && tid && previewOrg[tid]) ? previewOrg[tid]
      : (tm ? tm.name : (m.status === 'ready' || m.status === 'done' || m.status === 'bye' ? '—' : sideDisp(st, m, which)));
    var seed = '';
    if (st.type === 'single' || st.type === 'double' || st.type === 'triple' || st.type === 'quad' || st.type === 'ladder') {
      var si = tid ? st.teamIds.indexOf(tid) : -1;
      if (si >= 0) seed = '<span class="sd">' + (si + 1) + '</span>';
    }
    var w = isWinner(m, which) ? ' win' : '';
    var sc = m.status === 'done' ? (which === 1 ? m.sa : m.sb) : '';
    var scCls = '';
    if (m.status === 'done' && m.sa !== m.sb) {
      scCls = isWinner(m, which) ? ' win' : ' lose'; // 负方比分暗白（V0.30.1）
    }
    var handi = (which === 1 && m.handicap)
      ? '<span class="dim" title="' + handiWho(st, m) + '大分 1:0 起步（比分已含让 1）">+1</span>' : '';
    var right = '<span class="sc' + scCls + '">' + (sc === null || sc === undefined ? '' : sc) + '</span>' + handi;
    // 轮空席位（种子直接坐在下一轮）：预览与未开赛时白字 +「轮空」标；开赛后恢复现状（V0.30.1）
    var seatMark = seatMarkOn(st) && (byeSeatOf(st, side) || ladderByeSeat(st, m, side));
    var cls = 'mh' + w + (seatMark ? ' bye-seat' : '') + (hlHasTid(tid) || hlHasName(name) ? ' hl' : ''); // 高亮队伍（V1.1.42）
    var byetag = seatMark ? '<span class="byetag">轮空</span>' : '';
    // 波次签位轮空标注（配置了「轮空来源」）：轮空队首场 = WB 第2轮轮空场，同样标「轮空」
    if (!byetag && seatMarkOn(st) && tid && st.config && st.config.byeTids &&
      st.config.byeTids.indexOf(tid) >= 0 && m.stage === 'wb' && m.round === 1) {
      byetag = '<span class="byetag">轮空</span>';
    }
    return '<div class="' + cls + '">' + seed + teamLink(tid, '<span class="tn">' + esc(name) + '</span>') +
      byetag + right + '</div>';
  }

  function singleBracket(t, st, gi, suffix) {
    gi = gi == null ? null : gi;
    suffix = suffix || '';
    var inG = function (m) { return gi == null ? m.group == null : m.group === gi; };
    var rounds = roundsOf(st, 'wb', gi);
    var total = rounds.length;
    var heads = rounds.map(function (ms, r) {
      return '<div class="brhead" data-r="' + r + '">' + esc(colLabel(st, 'wb', r, ms.length, total)) + '</div>';
    }).join('');
    var boxes = rounds.map(function (ms) {
      return ms.map(function (m) { return mbox(t, st, m); }).join('');
    }).join('');
    var t3 = null;
    st.matches.forEach(function (m) { if (m.stage === '3rd' && inG(m)) t3 = m; });
    var t3html = t3 ? '<div class="brhead" data-r="' + total + '" data-extra="1">季军赛</div>' + mbox(t, st, t3) : '';
    return '<div class="brwrap" id="brWrap' + suffix + '"' + (gi != null ? ' data-g="' + gi + '"' : '') + '>' +
      '<svg class="brsvg" id="brSvg' + suffix + '"></svg>' +
      '<div class="brbox" id="wbBox' + suffix + '" data-stage="wb">' + heads + boxes + t3html + '</div>' +
      '</div>';
  }

  function doubleBracket(t, st, gi, suffix) {
    gi = gi == null ? null : gi;
    suffix = suffix || '';
    var inG = function (m) { return gi == null ? m.group == null : m.group === gi; };
    var wb = roundsOf(st, 'wb', gi), lb = roundsOf(st, 'lb', gi);
    var gfs = st.matches.filter(function (m) {
      return (m.stage === 'gf' || m.stage === 'gf2') && (m.status !== 'skipped' || m.ee) &&
        !isResetPending(m) && inG(m);
    });
    var wbHeads = wb.map(function (ms, r) {
      return '<div class="brhead" data-r="' + r + '">' + esc(colLabel(st, 'wb', r, ms.length, wb.length)) + '</div>';
    }).join('');
    var lbHeads = lb.map(function (ms, r) {
      return '<div class="brhead" data-r="' + r + '">' + esc(colLabel(st, 'lb', r, ms.length, lb.length)) + '</div>';
    }).join('');
    var gfHeads = gfs.map(function (m, i) {
      // 加赛场列头 = 原名 +（reset）（2026-12-16 渲染规则1）；未触发（skipped 不入 gfs）→ 不出现
      var lbl;
      if (m.stage === 'gf2' || (m.cond && m.cond.prev)) lbl = '总决赛（reset）';
      else if (st.type === 'quad' && m.stage === 'gf')
        lbl = m.round === 0 ? '挑战者决赛' : (m.round === 1 ? '败者组决赛' : '总决赛');
      else lbl = '总决赛';
      return '<div class="brhead" data-r="' + i + '">' + lbl + '</div>';
    }).join('');
    return '<div class="brwrap dbl" id="brWrap' + suffix + '"' + (gi != null ? ' data-g="' + gi + '"' : '') + '>' +
      '<svg class="brsvg" id="brSvg' + suffix + '"></svg>' +
      '<div class="sec-label" id="lbSecLabel' + suffix + '" hidden>败者组</div>' +
      '<div class="brbox" id="wbBox' + suffix + '" data-stage="wb">' + wbHeads + wb.map(function (ms) { return ms.map(function (m) { return mbox(t, st, m); }).join(''); }).join('') + '</div>' +
      '<div class="brbox" id="lbBox' + suffix + '" data-stage="lb">' + lbHeads + lb.map(function (ms) { return ms.map(function (m) { return mbox(t, st, m); }).join(''); }).join('') + '</div>' +
      '<div class="brbox" id="gfBox' + suffix + '" data-stage="gf">' + gfHeads + gfs.map(function (m) { return mbox(t, st, m); }).join('') + '</div>' +
      '</div>';
  }

  function tripleBracket(t, st, gi, suffix) {
    gi = gi == null ? null : gi;
    suffix = suffix || '';
    var inG = function (m) { return gi == null ? m.group == null : m.group === gi; };
    var wb = roundsOf(st, 'wb', gi), lb1 = roundsOf(st, 'lb1', gi), lb2 = roundsOf(st, 'lb2', gi);
    var lfG = seriesGroups(st, 'lf', inG), gfG = seriesGroups(st, 'gf', inG);
    var lfM = lfG.reduce(function (a, g) { return a.concat(g); }, []);
    var gfM = gfG.reduce(function (a, g) { return a.concat(g); }, []);
    function heads(rs, grp) {
      return rs.map(function (ms, r) {
        return '<div class="brhead" data-r="' + r + '">' + esc(colLabel(st, grp, r, ms.length, rs.length)) + '</div>';
      }).join('');
    }
    function boxes(rs) {
      return rs.map(function (ms) {
        return ms.map(function (m) { return mbox(t, st, m); }).join('');
      }).join('');
    }
    var lfAll = st.matches.filter(function (m) { return m.stage === 'lf'; }).length;
    // 败决规则：双轴口径（2026-12-16，FT.lfAxes 含旧键回退）→ reset 关 = 单场，无第2场
    var lfSingle = !FT.lfAxes(st.config || {}).reset;
    var lfTitle = lfSingle ? '败者组决赛（单场定胜负）'
      : lfAll > lfM.length ? '败者组决赛' : '败者组决赛（两场制）';
    var gfHeads = gfG.map(function (g, i) {
      var lbl = (g[0].cond && g[0].cond.prev) ? '总决赛（reset）' : '总决赛';
      return '<div class="brhead" data-r="' + i + '">' + lbl + '</div>';
    }).join('');
    return '<div class="brwrap dbl" id="brWrap' + suffix + '"' + (gi != null ? ' data-g="' + gi + '"' : '') + '>' +
      '<svg class="brsvg" id="brSvg' + suffix + '"></svg>' +
      '<div class="brbox" id="wbBox' + suffix + '" data-stage="wb">' + heads(wb, 'wb') + boxes(wb) + '</div>' +
      '<div class="brbox" id="lb1Box' + suffix + '" data-stage="lb1">' + heads(lb1, 'lb1') + boxes(lb1) + '</div>' +
      '<div class="brbox" id="lb2Box' + suffix + '" data-stage="lb2">' + heads(lb2, 'lb2') + boxes(lb2) + '</div>' +
      '<div class="brbox" id="lfBox' + suffix + '" data-stage="lf"><div class="brhead" data-r="0">' + lfTitle + '</div>' +
      boxes(lfG) + '</div>' +
      '<div class="brbox" id="gfBox' + suffix + '" data-stage="gf">' + gfHeads + boxes(gfG) + '</div>' +
      '</div>';
  }

  /* 四败（quad）对阵图：wb / lb1 / lb2 / lb3 四条主泳道（列头走 colLabel 的 lb3 分支：
   * 三败组第 X 轮 / 三败组决赛）+ 右列终局挑战链 F1 挑战者决赛 / F2 败决 / F3 总决赛
   * （colLabel 的 quad gf 分支；让命系列赛加赛场与本场同轮 → 同列上下排，共用一个列头）。
   * 连线复用 drawConnects（按 fm 通用绘制）：lb2→lb3 级联掉落线、F1 双来源线自动出现；
   * 半区视觉分隔：既有语言没有半区线（triple 同样没有）→ 不新增，lb3 换半区由引擎与
   * quad.test [7] 钉住。布局由 drawBrackets 的 MAIN_STAGES（含 lb3）+ RIGHT_STAGES（gf）完成。 */
  function quadBracket(t, st, gi, suffix) {
    gi = gi == null ? null : gi;
    suffix = suffix || '';
    var inG = function (m) { return gi == null ? m.group == null : m.group === gi; };
    var wb = roundsOf(st, 'wb', gi), lb1 = roundsOf(st, 'lb1', gi),
      lb2 = roundsOf(st, 'lb2', gi), lb3 = roundsOf(st, 'lb3', gi);
    var gfs = st.matches.filter(function (m) {
      return m.stage === 'gf' && (m.status !== 'skipped' || m.ee) && !isResetPending(m) && inG(m);
    });
    function heads(rs, grp) {
      return rs.map(function (ms, r) {
        return '<div class="brhead" data-r="' + r + '">' + esc(colLabel(st, grp, r, ms.length, rs.length)) + '</div>';
      }).join('');
    }
    function boxes(rs) {
      return rs.map(function (ms) {
        return ms.map(function (m) { return mbox(t, st, m); }).join('');
      }).join('');
    }
    /* 挑战链分列（seriesGroups 2026-12-16：F1/F2 加赛场同列下延、F3 加赛场右延新列） */
    var gRounds = seriesGroups(st, 'gf', inG);
    var gfHeads = gRounds.map(function (ms, r) {
      var m0 = ms[0];
      var lbl;
      if (m0.cond && m0.cond.prev) {
        var src = FT.findMatch(st, m0.cond.prev);
        lbl = colLabel(st, 'gf', src ? src.round : m0.round, ms.length, gRounds.length) + '（reset）';
      } else {
        lbl = colLabel(st, 'gf', m0.round, ms.length, gRounds.length);
      }
      return '<div class="brhead" data-r="' + r + '">' + esc(lbl) + '</div>';
    }).join('');
    return '<div class="brwrap dbl" id="brWrap' + suffix + '"' + (gi != null ? ' data-g="' + gi + '"' : '') + '>' +
      '<svg class="brsvg" id="brSvg' + suffix + '"></svg>' +
      '<div class="brbox" id="wbBox' + suffix + '" data-stage="wb">' + heads(wb, 'wb') + boxes(wb) + '</div>' +
      '<div class="brbox" id="lb1Box' + suffix + '" data-stage="lb1">' + heads(lb1, 'lb1') + boxes(lb1) + '</div>' +
      '<div class="brbox" id="lb2Box' + suffix + '" data-stage="lb2">' + heads(lb2, 'lb2') + boxes(lb2) + '</div>' +
      '<div class="brbox" id="lb3Box' + suffix + '" data-stage="lb3">' + heads(lb3, 'lb3') + boxes(lb3) + '</div>' +
      '<div class="brbox" id="gfBox' + suffix + '" data-stage="gf">' + gfHeads + boxes(gRounds) + '</div>' +
      '</div>';
  }

  /* 布局 + 连线（渲染后调用；支持多个 brwrap = 分组对阵图） */
  function drawBrackets(t, st) {
    var wraps = document.querySelectorAll('.brwrap');
    if (!wraps.length) return;
    var bl = BR_LAYOUTS[uiPrefs.brLayout] || BR_LAYOUTS.classic;
    var BOX_H = bl.h, PITCH = bl.pitch, COL_W = bl.w, GAP_X = bl.gap, COL_PITCH = COL_W + GAP_X;
    /* 有效淘汰类型：交叉淘汰赛在此拿到的是原始阶段（type='crossover'），阶段二布局/连线
       按 cross.elimType 取语义 —— 与 crossP2 克隆（HTML 侧 tripleBracket 等）同口径 */
    var tyEff = st.type === 'crossover' ? ((((st.config || {}).cross || {}).elimType) || 'single') : st.type;

    function layoutBox(box, rounds) {
      if (!box || !rounds.length) return { w: 0, h: 0 };
      // 高度按“最大轮的场数”算：隐藏轮空后首轮可能不是最宽的一轮（V0.30.1）
      var maxLen = 0;
      rounds.forEach(function (ms) { if (ms.length > maxLen) maxLen = ms.length; });
      var H = maxLen * PITCH;
      var extra = 0;
      rounds.forEach(function (ms, r) {
        var left = r * COL_PITCH;
        var heads = box.querySelectorAll('.brhead[data-r="' + r + '"]:not([data-extra])');
        for (var i = 0; i < heads.length; i++) heads[i].style.left = left + 'px';
        ms.forEach(function (m, p) {
          var el = box.querySelector('.mtch[data-mid="' + m.id + '"]');
          if (!el) return;
          el.style.left = left + 'px';
          el.style.top = ((p + 0.5) * H / ms.length - BOX_H / 2) + 'px';
        });
      });
      // 季军赛等额外场次
      var extras = box.querySelectorAll('.brhead[data-extra]');
      var extraM = box.querySelectorAll('.mtch[data-extra-box]');
      if (extras.length) {
        var lastLeft = (rounds.length - 1) * COL_PITCH;
        for (var i = 0; i < extras.length; i++) {
          extras[i].style.left = lastLeft + 'px';
          extras[i].style.top = (H + 10) + 'px'; // 季军赛在决赛列下方，避免与「决赛」列头重叠
        }
      }
      var t3el = box.querySelector('.mtch.st-3rd, .mtch[data-stage="3rd"]');
      // 3rd 比赛定位：找 stage 3rd 的盒子
      var all = box.querySelectorAll('.mtch');
      for (var i = 0; i < all.length; i++) {
        var mid = all[i].getAttribute('data-mid');
        var mm = FT.findMatch(st, mid);
        if (mm && mm.stage === '3rd') {
          all[i].style.left = lastLeftOf(rounds) + 'px';
          all[i].style.top = (H + 34) + 'px';
          extra = 34 + BOX_H + 10;
        }
      }
      box.style.width = (rounds.length * COL_PITCH - GAP_X + 40) + 'px';
      box.style.height = (H + extra) + 'px';
      return { w: rounds.length * COL_PITCH - GAP_X + 40, h: H + extra };
    }
    function lastLeftOf(rounds) { return (rounds.length - 1) * COL_PITCH; }

    for (var wi = 0; wi < wraps.length; wi++) {
      var wrap = wraps[wi];
      var giRaw = wrap.getAttribute('data-g');
      var gi = (giRaw == null || giRaw === '') ? null : parseInt(giRaw, 10);
      var boxOf = function (stageName) {
        return wrap.querySelector('.brbox[data-stage="' + stageName + '"]');
      };
      var MAIN_STAGES = ['wb', 'lb1', 'lb2', 'lb', 'lb3'];
      var RIGHT_STAGES = ['lf', 'gf'];
      var mainStages = MAIN_STAGES.filter(function (s) { return !!boxOf(s); });
      var rightStages = RIGHT_STAGES.filter(function (s) { return !!boxOf(s); });
      var inG = function (m) { return gi == null ? m.group == null : m.group === gi; };

      // 主列：自上而下堆叠
      var y = 26, maxW = 0, lastBottom = 26;
      mainStages.forEach(function (sname) {
        var box = boxOf(sname);
        var sz = layoutBox(box, roundsOf(st, sname, gi));
        box.style.left = '0px';
        box.style.top = y + 'px';
        y = y + sz.h + 76;
        lastBottom = y - 76;
        maxW = Math.max(maxW, sz.w);
      });
      var mainH = lastBottom - 26;

      // 右列（败者组决赛 / 总决赛）：单列纵向堆叠、整体相对主列垂直居中（三败同行横排见下）
      var rSizes = {}, rH = 0, rW = 0;
      rightStages.forEach(function (sname) {
        var box = boxOf(sname);
        // 系列赛分组（2026-12-16 渲染三规则）：lf/F1/F2 加赛场同列下延、总决赛类右延新列
        var rounds = seriesGroups(st, sname, inG);
        var sz = layoutBox(box, rounds.length ? rounds : []);
        rSizes[sname] = sz;
        rH += sz.h + 40;
        rW = Math.max(rW, sz.w);
      });
      if (rightStages.length) rH -= 40;

      var rx = maxW + 60;
      /* 三败（triple）右列同行横排（用户定稿 2026-12-16）：败者组决赛盒与总决赛盒
       * 同 top 左右相邻 —— 两盒可见轮次每轮各 1 场（H=84、行0居中同 y）→ 败者组决赛
       * 胜者一条水平直线直接进总决（drawConnects 系列末场改道保证不穿盒）。
       * 双败/四败单盒、crossover 三败段（st.type !== 'triple'）仍走原纵向堆叠，零变化。 */
      if (tyEff === 'triple' && rightStages.length === 2) {
        rH = Math.max(rSizes.lf.h, rSizes.gf.h);
        rW = rSizes.lf.w + GAP_X + rSizes.gf.w;
        var ryH = 26 + Math.max(0, (mainH - rH) / 2);
        rightStages.forEach(function (sname) { boxOf(sname).style.top = ryH + 'px'; });
        boxOf('lf').style.left = rx + 'px';
        boxOf('gf').style.left = (rx + rSizes.lf.w + GAP_X) + 'px';
      } else {
        var ry = 26 + Math.max(0, (mainH - rH) / 2);
        rightStages.forEach(function (sname) {
          var box = boxOf(sname);
          box.style.left = rx + 'px';
          box.style.top = ry + 'px';
          ry += rSizes[sname].h + 40;
        });
      }

      var totalH = 26 + Math.max(mainH, rH) + 50;
      var totalW = rightStages.length ? rx + rW + 40 : maxW + 40;
      wrap.style.height = totalH + 'px';
      // 宽度保持容器宽：超宽对阵靠 brwrap 的 overflow-x 横向滚动，
      // 否则绝对定位的列头/对阵会溢出到相邻分组上（重叠）
      wrap.style.width = '';
      wrap.setAttribute('data-total-w', totalW);

      drawConnects(wrap, st);
    }
    lastBracketDraw = function () { drawBrackets(t, st); drawExConnects(st); };
  }

  function drawConnects(wrap, st) {
    var svg = wrap.querySelector('.brsvg');
    if (!svg) return;
    var tyEff = st.type === 'crossover' ? ((((st.config || {}).cross || {}).elimType) || 'single') : st.type; // 同 drawBrackets：交叉按阶段二类型取语义
    var wr = wrap.getBoundingClientRect();
    // 连线要覆盖滚动内容全宽（scrollWidth = 内容宽，含横向滚动区）
    var W = Math.max(wrap.scrollWidth || 0, wrap.clientWidth || 0, 10);
    var H = Math.max(wrap.scrollHeight || 0, wrap.clientHeight || 0, 10);
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var paths = [];
    st.matches.forEach(function (m) {
      [m.s1, m.s2].forEach(function (s) {
        if (!s || !s.fm) return;
        // 穿透隐藏的轮空/空轮直通场：连线改从其真实来源画（V0.30.1）
        var srcId = s.fm, curS = s, guard = 0;
        while (srcId && guard++ < 12) {
          var sm = FT.findMatch(st, srcId);
          if (sm && isPassMatch(st, sm)) {
            var realS = sideNever(st, sm.s1, 0) ? sm.s2 : sm.s1;
            if (realS.tid) return; // 直通队伍：席位直接在场，无需连线
            if (!realS.fm) return;
            curS = realS;
            srcId = realS.fm;
            continue;
          }
          break;
        }
        if (!srcId) return;
        /* 系列赛续场改道（2026-12-16 渲染三规则 b/c）：晋级线改从「加赛场（系列末场）」
         * 出发、原比赛只保留指向加赛场的那条线；续场未触发（skipped）或未渲染 → 回退原
         * 来源逐字节同旧。覆盖三败 lf→gf、四败 F1/F2/F3 链（cond.prev）与双败 gf2（stage）。 */
        var hop = 0;
        while (hop++ < 6) {
          var cont = null;
          for (var cj = 0; cj < st.matches.length; cj++) {
            var xm = st.matches[cj];
            if (xm.id === m.id) continue;
            var isCont = (xm.cond && xm.cond.prev === srcId) ||
              (xm.stage === 'gf2' && xm.s1 && xm.s1.fm === srcId);
            if (isCont && !isResetPending(xm) && (xm.status !== 'skipped' || xm.ee) &&
              wrap.querySelector('.mtch[data-mid="' + xm.id + '"]')) { cont = xm; break; }
          }
          if (!cont) break;
          srcId = cont.id;
        }
        var a = wrap.querySelector('.mtch[data-mid="' + srcId + '"]');
        var b = wrap.querySelector('.mtch[data-mid="' + m.id + '"]');
        if (!a || !b) return;
        var r1 = a.getBoundingClientRect(), r2 = b.getBoundingClientRect();
        var x1 = r1.right - wr.left, y1 = r1.top - wr.top + r1.height / 2;
        var x2 = r2.left - wr.left, y2 = r2.top - wr.top + r2.height / 2;
        // 加赛向下连线（渲染规则 a）：续场在源场正下方（同列）→ 竖直向下线段（不走右凸折线）
        if (Math.abs(r2.left - r1.left) < 6 && r2.top >= r1.top + r1.height - 4) {
          var vxc = r1.left + r1.width / 2 - wr.left;
          paths.push('<path d="M' + vxc + ' ' + (r1.top + r1.height - wr.top) + ' V' +
            (r2.top - wr.top) + '" class="conn ' + (curS.ft === 'l' ? 'from-l' : 'from-w') + '"/>');
          return;
        }
        var mx = x1 + Math.max(18, (x2 - x1) / 2);
        paths.push('<path d="M' + x1 + ' ' + y1 + ' H' + mx + ' V' + y2 + ' H' + x2 +
          '" class="conn ' + (curS.ft === 'l' ? 'from-l' : 'from-w') + '"/>');
      });
    });
    svg.innerHTML = paths.join('');
  }

  /* 精确赛区连线（几何同 drawConnects，只扫本结构 .exrounds 内的精确场）：
   * 每个 .exrounds 内的 <svg class="brsvg"> 独立绘制；路径带 data-from / data-to
   * （源场 id → 本场 id），与两侧 fm 来源一一对应，供结构断言直接比对。 */
  function drawExConnects(st) {
    if (!st) return;
    var rounds = document.querySelectorAll('.exrounds');
    for (var ri = 0; ri < rounds.length; ri++) {
      var rn = rounds[ri];
      var svg = rn.querySelector('.brsvg');
      if (!svg) continue;
      var wr = rn.getBoundingClientRect();
      var W = Math.max(rn.scrollWidth || 0, rn.clientWidth || 0, 10);
      var H = Math.max(rn.scrollHeight || 0, rn.clientHeight || 0, 10);
      svg.setAttribute('width', W);
      svg.setAttribute('height', H);
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      var paths = [];
      var els = rn.querySelectorAll('.mtch[data-mid]');
      for (var i = 0; i < els.length; i++) {
        var bEl = els[i], mid = bEl.getAttribute('data-mid');
        var m = FT.findMatch(st, mid);
        if (!m) continue;
        [m.s1, m.s2].forEach(function (s) {
          if (!s || !s.fm) return;
          var a = rn.querySelector('.mtch[data-mid="' + s.fm + '"]');
          if (!a || a === bEl) return;
          var r1 = a.getBoundingClientRect(), r2 = bEl.getBoundingClientRect();
          var x1 = r1.right - wr.left, y1 = r1.top - wr.top + r1.height / 2;
          var x2 = r2.left - wr.left, y2 = r2.top - wr.top + r2.height / 2;
          var mx = x1 + Math.max(18, (x2 - x1) / 2);
          paths.push('<path d="M' + x1 + ' ' + y1 + ' H' + mx + ' V' + y2 + ' H' + x2 +
            '" class="conn ' + (s.ft === 'l' ? 'from-l' : 'from-w') +
            '" data-from="' + s.fm + '" data-to="' + m.id + '"/>');
        });
      }
      svg.innerHTML = paths.join('');
    }
  }

  /* ================= 事件 ================= */
  function hasDownResults(st, mid) {
    var seen = {};
    function rec(id) {
      var deps = FT.dependents(st.matches, id);
      for (var i = 0; i < deps.length; i++) {
        var d = deps[i];
        if (seen[d.id]) continue;
        seen[d.id] = 1;
        if (d.status === 'done') return true;
        if (rec(d.id)) return true;
      }
      return false;
    }
    return rec(mid);
  }

  function batchRenamePlan(t, mode, a, b) {
    var affected = [];
    (t.teams || []).forEach(function (tm) {
      var oldN = tm.name, newN = oldN;
      if (mode === 'replace' && a) newN = oldN.split(a).join(b);
      else if (mode === 'prefix' && a) newN = a + oldN;
      else if (mode === 'suffix' && a) newN = oldN + a;
      else if (mode === 'delPrefix' && a && oldN.indexOf(a) === 0) newN = oldN.slice(a.length);
      else if (mode === 'delSuffix' && a && oldN.slice(-a.length) === a) newN = oldN.slice(0, -a.length);
      newN = String(newN).trim();
      if (newN !== oldN) affected.push({ tm: tm, from: oldN, to: newN });
    });
    return affected;
  }
  function batchRenamePreview(t, mode, a, b) {
    if (!a) return '请填写查找词或前后缀';
    var plan = batchRenamePlan(t, mode, a, b);
    if (!plan.length) return '没有匹配的队伍名';
    return plan.map(function (x) { return x.from + '  →  ' + x.to; }).join('\n') + '\n\n共 ' + plan.length + ' 支队伍将改名';
  }
  function applyBatchRename(root) {
    var t = CT;
    if (!t || tourCompleted(t)) { toast('赛事已完赛，队伍名单已锁定', false); return false; }
    var mode = root.querySelector('#rbMode').value;
    var a = root.querySelector('#rbA').value;
    var b = root.querySelector('#rbB').value;
    if (!a) { toast('请填写查找词或前后缀', false); return false; }
    var plan = batchRenamePlan(t, mode, a, b);
    if (!plan.length) { toast('没有匹配的队伍名，未改动', false); return false; }
    if (plan.some(function (x) { return !x.to; })) { toast('改名后存在空队名，请调整规则', false); return false; }
    var seen = {}, dup = false;
    t.teams.forEach(function (x) { if (seen[x.name]) dup = true; seen[x.name] = 1; });
    plan.forEach(function (x) { if (seen[x.to] && x.to !== x.from) dup = true; });
    if (dup) { toast('改名后将出现重名，请调整规则', false); return false; }
    autoSnapshot('批量改名前');
    plan.forEach(function (x) { x.tm.name = x.to; });
    save(); render();
    toast('已批量修改 ' + plan.length + ' 支队伍名');
  }

  function onClick(e) {
    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (Store.isViewer && Store.isViewer()) {
      var allow = (Store.isRecorder && Store.isRecorder()) ? RECORDER_ACTS : VIEWER_ACTS;
      if (!allow[act]) {
        toast(Store.isRecorder() ? '协作录分模式：仅可录入/修改比分' : '只读共享模式：不能修改赛事数据', false);
        return;
      }
    }
    var t = CT, st = CS;
    if (st && st.sealed && !SEALED_ALLOW[act]) {
      toast('该阶段已封存（只读），如需修改请先在「⋯ 更多」解封', false);
      return;
    }
    try {
      switch (act) {
        case 'nav-list': nav('#/'); break;
        case 'nav-about': nav('#/about'); break;
        case 'side-toggle': // 侧栏：左缘竖条向内滑出 / 再点收起
          sideOpen = !sideOpen; applySideState();
          break;
        case 'side-close': // 侧栏：点遮罩或关闭按钮收起
          sideOpen = false; applySideState();
          break;
        case 'side-board': { // 侧栏快捷入口 → 二级页对应 Tab
          var sbv = el.getAttribute('data-v');
          boardTab = (sbv === 'data' || sbv === 'league') ? sbv : 'season';
          sideOpen = false;
          nav('#/board');
          break;
        }
        case 'hl-toggle': { // 侧栏：一键开启/关闭高亮队伍显示（V1.1.42）
          uiPrefs.hlOn = uiPrefs.hlOn === 0 ? 1 : 0;
          saveUiPrefs(); render();
          toast(uiPrefs.hlOn ? '已开启高亮显示（' + hlList().length + ' 支）' : '已关闭高亮显示（已选队伍保留）');
          break;
        }
        case 'hl-remove': { // 侧栏：移除单支高亮队伍（V1.1.42）
          var hrN = el.getAttribute('data-name') || '';
          if (!hrN) break;
          var hrList = hlList(), hrIdx = -1;
          hrList.forEach(function (n, i3) { if (hlCanon(n) === hlCanon(hrN)) hrIdx = i3; });
          if (hrIdx < 0) break;
          hrList.splice(hrIdx, 1);
          uiPrefs.hlTeams = hrList; saveUiPrefs(); render();
          toast('已取消高亮「' + hlCanon(hrN) + '」');
          break;
        }
        case 'side-score': { // 侧栏「下一场」→ 打开录分（跨阶段先跳转再打开）
          var sssid = el.getAttribute('data-sid'), ssmid = el.getAttribute('data-mid');
          if (!t || !sssid || !ssmid) break;
          var sst = null;
          (t.stages || []).forEach(function (sx) { if (sx.id === sssid) sst = sx; });
          if (sst && sst.sealed) { toast('该阶段已封存（只读），如需修改请先解封', false); break; } // 赛事页跨阶段打开时补一道封存拦截
          if (st && st.id === sssid) openScore(ssmid);
          else {
            nav('#/t/' + t.id + '/' + sssid);
            setTimeout(function () { if (CS && CS.id === sssid) openScore(ssmid); }, 0);
          }
          break;
        }
        case 'app-settings':
          openModal('设置', settingsBody(), null, '完成');
          break;
        case 'progress-open': openProgressModal(t, st); break;
        case 'keys-open': openKeysModal(); break;
        case 'brlayout-open': openBrLayoutModal(); break;
        case 'br-layout-set':
          uiPrefs.brLayout = BR_LAYOUTS[el.getAttribute('data-v')] ? el.getAttribute('data-v') : 'classic';
          saveUiPrefs(); render(); openBrLayoutModal();
          break;
        case 'snaps-open': openSnapsModal(); break;
        case 'snap-restore': {
          var si = parseInt(el.getAttribute('data-si'), 10);
          var sl = getSnaps(), sItem = sl[si];
          if (!sItem) break;
          autoSnapshot('恢复快照前');
          try {
            Store.importText(sItem.json);
            loadUiPrefs(); // 快照含全局界面设置，一并生效
            closeModal(); nav('#/');
            toast('已恢复到 ' + sItem.reason + ' 的快照');
          } catch (e2) { toast('恢复失败：' + e2.message, false); }
          break;
        }
        case 'color-code-copy':
          copyText(colorCode(), '配色分享码');
          break;
        case 'color-code-apply': {
          var cc = $('colorCodeIn') && $('colorCodeIn').value;
          if (applyColorCode(cc)) { render(); toast('已套用配色分享码'); }
          else toast('配色码无效，请检查是否完整', false);
          break;
        }
        case 'sc-swap': {
          if (!scoreDraft) break;
          // 先同步当前输入框内容（焦点未失时也能正确对调）
          var ra0 = $('modalBody').querySelector('[data-raw="0"]');
          var rb0 = $('modalBody').querySelector('[data-raw="1"]');
          if (ra0 && rb0) { scoreDraft.rawA = ra0.value; scoreDraft.rawB = rb0.value; }
          var mp0 = $('modalBody').querySelectorAll('.scinp');
          if (mp0.length) {
            mp0.forEach(function (inp) {
              var mi = parseInt(inp.getAttribute('data-mapi'), 10), ms = parseInt(inp.getAttribute('data-mapside'), 10);
              if (scoreDraft.maps[mi]) scoreDraft.maps[mi][ms] = inp.value;
            });
          }
          var tmp = scoreDraft.rawA; scoreDraft.rawA = scoreDraft.rawB; scoreDraft.rawB = tmp;
          scoreDraft.maps.forEach(function (p) { var t0 = p[0]; p[0] = p[1]; p[1] = t0; });
          refreshScore();
          break;
        }
        case 'st-team-swap': {
          if (!st || st.status !== 'draft') break;
          var sid2 = el.getAttribute('data-tid');
          if (!swapAnchor) { swapAnchor = sid2; render(); toast('已选中第一支队伍，再点另一支完成互换'); break; }
          if (swapAnchor !== sid2) {
            var ia = st.teamIds.indexOf(swapAnchor), ib = st.teamIds.indexOf(sid2);
            if (ia >= 0 && ib >= 0) {
              var tv = st.teamIds[ia]; st.teamIds[ia] = st.teamIds[ib]; st.teamIds[ib] = tv;
              // 已分组时同步互换组内位置，保持小组分配与种子序一致
              (st.groups || []).forEach(function (g) {
                var ga = g.indexOf(swapAnchor), gb = g.indexOf(sid2);
                if (ga >= 0 && gb >= 0) { var gv = g[ga]; g[ga] = g[gb]; g[gb] = gv; }
              });
              delete st.seatOrder;
              save(); toast('已互换两支队伍的种子位次');
            }
          }
          swapAnchor = null; render();
          break;
        }
        case 'live-share-open':
          openLiveShareModal();
          break;
        case 'live-share-dl':
          if (typeof ShareLauncher !== 'undefined') {
            ShareLauncher.downloadPackage().then(function (k) {
              toast(k === 'zip' ? '已下载局域网启动包，解压后双击 bat 即可开共享' : '已下载启动器（需配合项目静态文件使用）');
            });
          }
          break;
        case 'live-share-start':
          startLiveShare(($('shareMode') && $('shareMode').value) || 'lan');
          break;
        case 'live-share-copy':
          copyText(LiveShare.viewerUrl(LiveShare.info().mode, LiveShare.info().code), '只读共享链接');
          break;
        case 'live-share-stop':
          stopLiveShare();
          break;
        case 'bug-open':
          openBugReportModal();
          break;
        case 'lab-entry':
          if (t && !Store.isViewer()) openLabEntryModal(t);
          break;
        case 'lab-config':
          if (t && st && !Store.isViewer()) openLabConfigModal(t, st);
          break;
        case 'lab-clone':
          if (t) { var lm = el.getAttribute('data-mode'); closeModal(); startLabClone(t, lm); }
          break;
        case 'lab-preset': {
          if (!labDraft) break;
          var pr = el.getAttribute('data-preset'), tids0 = (t && t.teams) ? t.teams.map(function (x) { return x.id; }) : [];
          if (tids0.length !== 6) { toast('这两个预设仅适用于 6 队', false); break; }
          labDraft.entries = pr === 'finalwait'
            ? { W1a: tids0[0], W1b: tids0[1], WF: tids0[4], L1a: tids0[2], L1b: tids0[3], LF: tids0[5] }
            : { W1a: tids0[0], W1b: tids0[1], W2a: tids0[2], L1a: tids0[3], L1b: tids0[4], L2: tids0[5] };
          labDraft.sel = '';
          labRefresh();
          break;
        }
        case 'lab-pair-add': {
          if (!labDraft) break;
          var sa0 = $('labSeedSel') && $('labSeedSel').value, sb0 = $('labOppSel') && $('labOppSel').value;
          if (!sa0 || !sb0 || sa0 === sb0) { toast('请选择两支不同队伍', false); break; }
          labDraft.pairs.push({ t1: sa0, t2: sb0 });
          labRefresh();
          break;
        }
        case 'lab-pair-del': {
          if (!labDraft) break;
          labDraft.pairs.splice(parseInt(el.getAttribute('data-i'), 10), 1);
          labRefresh();
          break;
        }
        case 'lab-preview': {
          if (!labDraft || !t || !st) break;
          labDraft.previewHTML = labPreviewHTML(t, st);
          labRefresh(true);
          break;
        }
        case 'lab-audit': {
          if (!labDraft || !t || !st) break;
          labDraft.auditHTML = labAuditHTML(st);
          labRefresh(true);
          break;
        }
        case 'lab-compare': {
          if (!labDraft || !t || !st) break;
          labDraft.compareHTML = labCompareHTML(t, st);
          labRefresh(true);
          break;
        }
        case 'lab-adj-auto': {
          if (!labDraft || !st) break;
          var depth = parseInt(($('labDepth') || {}).value, 10) || 1;
          var ord0 = FT.labRRBaseOrder(st);
          var np0 = [];
          for (var ai = 0; ai < depth && ai + 1 < ord0.length; ai++) {
            // depth=1 → 第2 vs 第3（不越过1号）；depth≥2 → 从 1v2 起逐级相邻
            var ia = depth === 1 ? Math.min(1, ord0.length - 2) : ai;
            np0.push({ t1: ord0[ia], t2: ord0[ia + 1] });
          }
          labDraft.pairs = np0;
          labDraft.auditHTML = '';
          labRefresh();
          toast('已按基础名次生成 ' + np0.length + ' 对相邻加赛');
          break;
        }
        case 'lab-tpl-save': {
          if (!labDraft || !t || !st) break;
          labSaveTemplate(t, st);
          labRefresh();
          break;
        }
        case 'lab-tpl-open': {
          if (!labDraft || !t || !st) break;
          var tpls = labTemplates();
          var bodyT = '<p class="hint" style="margin-top:0">模板按<b>种子序号</b>保存，可套用到同队数同赛制的其他赛事；点击即载入当前配置（未生成的改动会被覆盖）。</p>' +
            tpls.map(function (tp, i) {
              return '<div class="lab-pair"><span>' + esc(tp.name) + ' · ' + esc(Stage.typeName(tp.type)) +
                ' · ' + (tp.mode === 'entries' ? '入口槽位' : '相邻加轮') +
                ' · ' + new Date(tp.ts).toLocaleDateString() + '</span>' +
                '<button class="btn-mini" data-act="lab-tpl-apply" data-i="' + i + '">套用</button></div>';
            }).join('');
          openModal('套用实验室槽位模板', bodyT, null, '关闭');
          break;
        }
        case 'lab-tpl-apply': {
          if (!labDraft || !t || !st) break;
          var ti = parseInt(el.getAttribute('data-i'), 10);
          labApplyTemplate(labTemplates()[ti], t, st);
          $('modalTitle').innerHTML = '' + UT.ic('dice') + ' 实验室配置 · ' + esc(st.name);
          $('modalOk').textContent = '生成实验室赛程';
          break;
        }
        case 'bug-copy':
          copyText(window.__bugReportText || bugReportText(), '诊断进程文本');
          break;
        case 'bug-dl': {
          var btxt = window.__bugReportText || bugReportText();
          var bpkg = (function () { try { return JSON.parse(btxt); } catch (x) { return null; } })();
          var bname = '诊断进程-' + safeName((bpkg && bpkg.context && bpkg.context.tName) || '赛事') +
            '-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.json';
          if (download(bname, btxt)) toast('已下载 ' + bname);
          break;
        }
        case 'live-collab-open':
          LiveShare.collabEnable().then(function () {
            render(); openLiveShareModal();
            toast('协作录分已开启，可把录分员链接发给多台设备');
          }).catch(function (err) { toast('开启失败：' + ((err && err.message) || err), false); });
          break;
        case 'live-collab-close':
          LiveShare.collabDisable().then(function () {
            render(); openLiveShareModal(); toast('已关闭协作录分');
          });
          break;
        case 'live-collab-reset':
          confirmModal('重置协作码', '重置后当前所有录分员立即失效，需重新分发新链接。继续？', function () {
            LiveShare.collabResetCode().then(function () {
              render(); openLiveShareModal(); toast('协作码已重置，旧链接已失效');
            });
          });
          break;
        case 'live-collab-copy':
          copyText(LiveShare.collabInfo().recorderUrl, '协作录分链接');
          break;
        case 'live-collab-log':
          openCollabLogModal();
          break;
        case 'collab-unlock':
          LiveShare.forceUnlock(el.getAttribute('data-mid'));
          openCollabLogModal();
          toast('已强制解锁该场');
          break;
        case 'collab-rollback': {
          var idxR = parseInt(el.getAttribute('data-idx'), 10);
          var opsR = LiveShare.oplog();
          var opR = opsR[idxR];
          if (!opR || !opR.before) break;
          confirmModal('回滚协作录分', '将把「' + opR.actor + ' · ' + opR.label + ' ' + (opR.score || '') +
            '」及之后的录分一并撤销，恢复到该步之前。继续？', function () {
            try {
              var beforeObj = JSON.parse(opR.before);
              LiveShare.oplogDropFrom(idxR);
              Store.restoreTournament(beforeObj);
              LiveShare.pushNow();
              render(); openCollabLogModal();
              toast('已回滚到该步之前');
            } catch (e) { toast('回滚失败：' + e.message, false); }
          });
          break;
        }
        case 'batch-open':
          if (t && st) openBatchModal(t, st);
          break;
        case 'guess-open':
          if (t && st && typeof LiveShare !== 'undefined' && LiveShare.active()) openGuessModal(t, st);
          break;
        case 'compare-open':
          openCompareModal();
          break;
        case 'poster-open':
          if (t) openPosterModal(t);
          break;
        case 'cmp-run': {
          var fa = $('cmpA'), fb = $('cmpB'), out = $('cmpOut');
          if (!fa || !fb || !fa.files || !fb.files || !fa.files[0] || !fb.files[0]) { toast('请先选择两份 JSON 文件', false); break; }
          var readF = function (f) { return new Promise(function (res, rej) {
            var r = new FileReader(); r.onload = function () { try { res(JSON.parse(String(r.result))); } catch (e) { rej(e); } };
            r.onerror = function () { rej(new Error('读取失败')); }; r.readAsText(f);
          }); };
          Promise.all([readF(fa.files[0]), readF(fb.files[0])]).then(function (pair) {
            var d = Extras.diffArchives(pair[0], pair[1]);
            if (out) out.textContent = d.lines.join('\n');
            toast(d.ok ? '对比完成：' + d.scoreDiff + ' 场比分差异' : d.lines[0], d.ok);
          }).catch(function (e) { toast('解析失败：' + e.message, false); });
          break;
        }
        case 'cmp-copy': {
          var txt = ($('cmpOut') && $('cmpOut').textContent) || '';
          if (txt) copyText(txt, '档案对比结果');
          break;
        }
        case 'tour-theme':
          if (CT) openModal('本赛事配色', tourThemeBody(CT), null, '完成');
          break;
        case 'color-clear': {
          var cck = el.getAttribute('data-k'), csc = el.getAttribute('data-scope');
          if (csc === 'tour' && CT) {
            delete CT[cck]; save(); applyThemePref(); render();
            openModal('本赛事配色', tourThemeBody(CT), null, '完成');
          } else {
            uiPrefs[cck] = ''; saveUiPrefs(); render();
            openModal('设置', settingsBody(), null, '完成');
          }
          break;
        }
        case 'toggle-preview':
          showPreview = !showPreview;
          render();
          break;
        case 'toggle-stats': // 📊 数据统计（V1.0.1.64）
          showStats = !showStats;
          render();
          break;
        case 'toggle-trend': // 📈 名次趋势（V1.0.3.72）
          showTrend = !showTrend;
          render();
          break;
        case 'toggle-sim': // 🎲 What-if 一键模拟剩余赛程（克隆重掷，不写库）
          if (showSim) { showSim = false; simData = null; }
          else {
            try { simData = Stage.simulateStage(t, st); showSim = true; }
            catch (e) { toast('模拟失败：' + (e.message || e), false); }
          }
          render();
          break;
        case 'sim-reroll': // 🔁 重掷：再随机推演一次（每次新剧本）
          try { simData = Stage.simulateStage(t, st); showSim = true; }
          catch (e) { toast('模拟失败：' + (e.message || e), false); }
          render();
          break;
        case 'sim-close': // × 关闭模拟视图 → 恢复真实状态视图
          showSim = false; simData = null;
          render();
          break;
        case 'toggle-prob': // 📊 蒙特卡洛概率榜折叠
          showProb = !showProb;
          render();
          break;
        case 'gen-prob': { // ▶ 生成概率榜（同步纯内存跑，setTimeout 让出一帧显示进度）
          if (probData && probData.running) break;
          var npEl = app.querySelector('[data-sim-n]');
          var npV = npEl ? parseInt(npEl.value, 10) : (probData && probData.n) || probN;
          if (!(npV >= 100)) npV = 100;
          if (npV > 10000) npV = 10000;
          probN = npV;
          probData = { running: true, n: npV };
          render();
          setTimeout(function () {
            var t0 = Date.now();
            try {
              var r = Stage.monteCarlo(t, st, npV);
              r.ms = Date.now() - t0;
              probData = r;
            } catch (e) { probData = { error: e.message || String(e), n: npV }; }
            render();
          }, 0);
          break;
        }
        case 'toggle-overview': // 📋 首页赛事总览折叠抽屉（待录分 + 赛季积分榜）
          showOverview = !showOverview;
          render();
          break;
        case 'toggle-archived': // 📦 首页已归档赛事视图（与 showOverview 并列，路由切换时复位）
          showArchived = !showArchived;
          render();
          break;
        case 'board-expand': // 赛季积分榜「展开全部」→ 二级页 #/board（全量队伍，吃同一套列设置）
          boardTab = 'season'; // 之前看过「联赛/数据中心」Tab 时状态会残留 → 这里固定回赛季积分榜
          nav('#/board');
          break;
        case 'sb-settings': // 排行榜右上角 ⚙：展开/收起积分与展示列设置面板
          showBoardCfg = !showBoardCfg;
          render();
          break;
        case 'sb-save': { // 保存 1~16 名积分 + 展示列开关（落库全局界面偏好，积分列立即重算、刷新持久）
          var sbPtsIn = app.querySelectorAll('[data-sbpts]');
          var sbNew = SB_PTS_DEF.slice();
          Array.prototype.forEach.call(sbPtsIn, function (elm) {
            var ix = parseInt(elm.getAttribute('data-sbpts'), 10);
            var vv = Number(elm.value);
            if (ix >= 0 && ix < 16 && isFinite(vv)) sbNew[ix] = vv;
          });
          uiPrefs.sbPts = sbNew;
          var sbSc = uiPrefs.sbCols = uiPrefs.sbCols || {};
          SB_COLS.forEach(function (cc) { // 固定列（积分/冠军）不读勾选框，永远保持必选
            if (cc.fixed) return;
            var cb = app.querySelector('[data-sbcol="' + cc.key + '"]');
            sbSc[cc.key] = cb && cb.checked ? 1 : 0;
          });
          saveUiPrefs();
          showBoardCfg = true; // 保存后保持面板展开，便于继续微调
          render();
          toast('赛季积分榜设置已保存');
          break;
        }
        case 'group-view': {
          var gSel = el.getAttribute('data-g');
          viewGroup = (!gSel || gSel === 'all') ? null : parseInt(gSel, 10);
          viewRound = null;
          render();
          break;
        }
        case 'sp-swap': { // 瑞士预览 · 换对手（候选非法项禁用）
          if (!st || st.type !== 'swiss') break;
          openSwapModal(t, st, spDecodeG(el.getAttribute('data-g')), parseInt(el.getAttribute('data-i'), 10));
          break;
        }
        case 'sp-pick': { // 换对手弹窗 → 选中新对手（写入计划；非法项在弹窗与应用处双重拦截）
          if (!st || st.type !== 'swiss') break;
          var spOk = spApplySwap(t, st, spDecodeG(el.getAttribute('data-g')),
            parseInt(el.getAttribute('data-i'), 10), el.getAttribute('data-tid'));
          closeModal();
          if (spOk) { save(); toast('已调整配对（采用后生效）', true); render(); }
          else toast('该候选不合法', false);
          break;
        }
        case 'sp-lock': { // 锁定 / 解锁单场
          if (!st || st.type !== 'swiss') break;
          if (spToggleLock(t, st, spDecodeG(el.getAttribute('data-g')), parseInt(el.getAttribute('data-i'), 10))) {
            save(); render();
          }
          break;
        }
        case 'sp-reset': { // 恢复单场自动配对
          if (!st || st.type !== 'swiss') break;
          if (spResetPair(t, st, spDecodeG(el.getAttribute('data-g')), parseInt(el.getAttribute('data-i'), 10))) {
            save(); render();
          } else toast('该场已是自动配对', false);
          break;
        }
        case 'sp-adopt': { // 采用并生成下一轮：走现有生成路径（本轮完赛即按计划生成并消费）
          if (!st || st.type !== 'swiss') break;
          var hadPlan = !!(st.swissPlan && st.swissPlan.length);
          var before = st.matches.length;
          Stage.afterChange(st);
          save();
          var didGen = st.matches.length > before;
          toast(didGen ? '✓ 下一轮已按采用的配对生成'
            : hadPlan ? '调整已保存，本轮完赛后自动生成下一轮'
            : '本轮完赛后自动生成下一轮', true);
          render();
          break;
        }
        case 'sp-drop': { // 放弃预览：清除全部调整
          if (!st || st.type !== 'swiss') break;
          if (st.swissPlan) {
            st.swissPlan = null;
            save(); toast('已放弃预览调整', true); render();
          }
          break;
        }
        case 'team-card': {
          var tcTid = el.getAttribute('data-tid');
          var tcTm = tcTid && CT ? findTeam(CT, tcTid) : null;
          if (!tcTm) break;
          var tc = careerStats(tcTm.name);
          // 爆冷指数（点子B）：挂在本阶段榜点开的队伍详情弹层内；无该数据时 upsetBlock 返回空串
          openModal('生涯战绩 · ' + esc(tcTm.name),
            teamCardBody(tc, upsetBlock(t, st, tcTid) + ctFixturesHTML(tcTid)), null, '关闭', 'modal-wide');
          break;
        }
        case 'team-name': { // 赛季积分榜 → 生涯卡（V1.0.1.64）
          var tnName = el.getAttribute('data-name');
          if (!tnName) break;
          openModal('生涯战绩 · ' + esc(tnName), teamCardBody(careerStats(tnName)), null, '关闭', 'modal-wide');
          break;
        }
        case 'rank-menu': { // 名次号二级菜单：同分裁决 / 手动标记（V1.0.6.94）
          var rmTbl = parseInt(el.getAttribute('data-tbl'), 10) || 0;
          var rmI = parseInt(el.getAttribute('data-i'), 10);
          var rmC = standCards[rmTbl];
          if (!rmC || isNaN(rmI) || !rmC.rows[rmI]) {
            // 无裁决卡的表（分组淘汰组内榜，V1.0.9.127）：名次号直接打开手动标记菜单
            var rmTid0 = el.getAttribute('data-tid');
            if (rmTid0 && st) openMarkMenu(t, st, rmTid0);
            break;
          }
          var rmRow = rmC.rows[rmI];
          var rmTm = findTeam(t, rmRow.tid);
          var rmMk = (st && st.marks && st.marks[rmRow.tid]) || '';
          var rmMkLbl = { qual: '晋级（绿）', playin: '附加赛（黄）', out: '淘汰（红）',
            bye: '轮空（蓝）', lb: '败者组（黄绿）' }[rmMk] || '';
          openModal('第 ' + (rmI + 1) + ' 名 · ' + esc(rmTm ? rmTm.name : '—'),
            '<button class="btn" data-act="tb-open" data-tbl="' + rmTbl + '" data-i="' + rmI +
            '" style="display:block;width:100%;margin:6px 0">' + UT.ic('scale') + ' 同分裁决（与上一名逐条对比）</button>' +
            '<button class="btn" data-act="mark-menu" data-tid="' + rmRow.tid +
            '" style="display:block;width:100%;margin:6px 0">' + UT.ic('pencil') + ' 手动标记' +
            (rmMkLbl ? '（当前：' + rmMkLbl + '）' : '') + '</button>',
            null, '关闭');
          break;
        }
        case 'tb-open': { // 同分裁决卡（V1.0.1.64，自名次菜单进入）
          var tbTbl = parseInt(el.getAttribute('data-tbl'), 10) || 0;
          var tbI = parseInt(el.getAttribute('data-i'), 10);
          var tbC = standCards[tbTbl];
          if (!tbC || isNaN(tbI) || tbC.rows.length < 2) break;
          openModal('' + UT.ic('scale') + ' 同分裁决 · ' + esc(tbC.title), tbCardHTML(tbC, tbI), null, '关闭');
          break;
        }
        case 'mark-menu': { // 手动标记二级菜单（V1.0.6.94；V1.0.9.127 抽为共用 openMarkMenu）
          if (!t || !st) break;
          openMarkMenu(t, st, el.getAttribute('data-tid'));
          break;
        }
        case 'mark-set': {
          if (!st) break;
          var mst = el.getAttribute('data-tid');
          var mv = el.getAttribute('data-mk');
          if (mv) {
            if (!st.marks) st.marks = {};
            st.marks[mst] = mv;
          } else if (st.marks) {
            delete st.marks[mst];
            if (!Object.keys(st.marks).length) delete st.marks;
          }
          closeModal();
          save(); render();
          toast(mv ? '已手动标记' : '已清除手动标记');
          break;
        }
        case 'jump-match': { // 逐轮比分格 → 该场明细弹窗（V1.0.3.72）
          var jmId = el.getAttribute('data-mid');
          var jm = st && jmId ? FT.findMatch(st, jmId) : null;
          if (!jm || (jm.status !== 'ready' && jm.status !== 'done')) break;
          openScore(jm.id, jm.maps && jm.maps.length ? 'maps' : 'raw');
          break;
        }
        case 'career-open-tour': { // 生涯卡·赛事名 → 快捷跳到该赛事最终阶段（无最终阶段则最后阶段）
          var ctt = Store.get(el.getAttribute('data-id'));
          if (!ctt) { toast('该赛事已不存在', false); break; }
          var ctag = null;
          (ctt.stages || []).forEach(function (sx) { if (sx.id === el.getAttribute('data-sid')) ctag = sx; });
          if (!ctag) (ctt.stages || []).forEach(function (sx) { if (sx.kind === 'final') ctag = sx; });
          if (!ctag && ctt.stages && ctt.stages.length) ctag = ctt.stages[ctt.stages.length - 1];
          closeModal();
          sideOpen = false;
          nav('#/t/' + ctt.id + (ctag ? '/' + ctag.id : ''));
          break;
        }
        case 'jump-match2': { // 生涯卡·本赛事对阵 → 跳该场明细（V1.0.4.79）
          var j2sid = el.getAttribute('data-sid');
          var j2mid = el.getAttribute('data-mid');
          if (!t || !j2sid || !j2mid) break;
          var openJ2 = function (sst, smid) {
            var jm2 = sst && smid ? FT.findMatch(sst, smid) : null;
            if (jm2 && (jm2.status === 'ready' || jm2.status === 'done')) {
              openScore(jm2.id, jm2.maps && jm2.maps.length ? 'maps' : 'raw');
            }
          };
          if (CS && CS.id === j2sid) {
            openJ2(CS, j2mid);
          } else {
            nav('#/t/' + t.id + '/' + j2sid);
            setTimeout(function () { openJ2(CS, j2mid); }, 0);
          }
          break;
        }
        case 'undo-score': { // 撤销录分（V1.0.28.264 扩展为撤销栈）：整阶段原子回滚，连点连撤最近 10 笔
          var snapU = snapStack.length ? snapStack[snapStack.length - 1] : null;
          if (!snapU || !st || snapU.tid !== (t && t.id) || snapU.sid !== st.id) break;
          try {
            st.matches = snapU.matches;
            st.status = snapU.status;
            snapStack.pop();
            save(); render();
            toast(snapStack.length ? '已撤销上一笔录分（还可撤销 ' + snapStack.length + ' 笔）' : '已撤销上一笔录分');
          } catch (e) { toast('撤销失败：' + e.message, false); }
          break;
        }
        case 'copy-report': { // 本轮战报一键复制（V1.0.4.79）
          if (!t || !st) break;
          var repTxt = buildReport(t, st);
          if (!repTxt) { toast('暂无可复制的比分', false); break; }
          copyText(repTxt);
          break;
        }
        case 'copy-teamnames': { // 阶段结果区「📋 复制队名」：按当前名次顺序自定义格式复制
          var cnTids = doneRows[el.getAttribute('data-sid')] || [];
          var cnNames = cnTids.map(function (x0) { var m0 = findTeam(t, x0); return m0 ? m0.name : '—'; });
          if (!cnNames.length) { toast('当前没有可复制的队伍名', false); break; }
          var cnBuild = function () {
            var num = $('cpNum') && $('cpNum').checked;
            var one = $('cpLine') && $('cpLine').checked;
            var sep = ($('cpSep') || {}).value || ', ';
            return cnNames.map(function (n0, i0) { return (num ? (i0 + 1) + '. ' : '') + n0; })
              .join(one ? '\n' : sep);
          };
          var cnSync = function () {
            if ($('cpPreview')) $('cpPreview').value = cnBuild();
            if ($('cpSepRow')) $('cpSepRow').style.opacity = ($('cpLine') && $('cpLine').checked) ? '.45' : '1';
          };
          openModal('复制当前队伍名（' + cnNames.length + ' 支）',
            '<p class="hint">按本阶段最终结果顺序输出，可勾选编号、换行与分隔符。</p>' +
            '<label class="ck" style="display:flex;margin:6px 0"><input type="checkbox" id="cpNum" checked> 加上数字排名序号（1. …）</label>' +
            '<label class="ck" style="display:flex;margin:6px 0"><input type="checkbox" id="cpLine" checked> 每行只放一个队伍名</label>' +
            '<div id="cpSepRow" class="frow" style="margin:6px 0;opacity:.45"><span class="flabel">分隔符</span><span class="fvalue">' +
            '<select class="sel" id="cpSep"><option value=", ">逗号（, ）</option><option value="、">顿号（、）</option><option value=" ">空格</option></select>' +
            '<span class="hint-inline">不换行时生效</span></span></div>' +
            '<textarea class="inp area" id="cpPreview" rows="7" readonly style="margin-top:8px"></textarea>',
            function () { copyText(cnBuild(), '队伍名列表'); }, '复制并关闭');
          ['cpNum', 'cpLine', 'cpSep'].forEach(function (id0) {
            var n0 = $(id0);
            if (n0) n0.addEventListener('change', cnSync);
          });
          cnSync();
          break;
        }
        case 'stage-rankdiff': { // 阶段结束「📈 晋级变化」：入阶段种子 → 本阶段名次升降表（只读 + 一键复制）
          var rdTids = doneRows[el.getAttribute('data-sid')] || [];
          if (!rdTids.length || !t) { toast('当前没有名次数据', false); break; }
          var rdLines = rdTids.map(function (tid0, i0) {
            var tm0 = findTeam(t, tid0);
            var nm0 = tm0 ? tm0.name : '—';
            var sd0 = st && Array.isArray(st.teamIds) ? st.teamIds.indexOf(tid0) + 1 : 0;
            if (!sd0 && Array.isArray(t.teams)) sd0 = t.teams.findIndex(function (x0) { return x0.id === tid0; }) + 1;
            var d0 = sd0 > 0 ? sd0 - (i0 + 1) : null;
            var tag0 = d0 == null ? '—' : (d0 > 0 ? '↑' + d0 : d0 < 0 ? '↓' + (-d0) : '—');
            return { rank: i0 + 1, name: nm0, seed: sd0 || '—', tag: tag0 };
          });
          var rdHtml = '<p class="hint">口径：入阶段种子（本阶段参赛队伍初始顺位）→ 本阶段最终名次；↑ 表示名次上升，↓ 表示下降。</p>' +
            '<table class="stand"><thead><tr><th>名次</th><th class="l">队伍</th><th>入阶段种子</th><th>变化</th></tr></thead><tbody>' +
            rdLines.map(function (r0) {
              var cl0 = r0.tag.charAt(0) === '↑' ? ' style="color:var(--ok)"' : r0.tag.charAt(0) === '↓' ? ' style="color:var(--err)"' : '';
              return '<tr><td>' + r0.rank + '</td><td class="l">' + esc(r0.name) + '</td><td>' + r0.seed +
                '</td><td' + cl0 + '>' + r0.tag + '</td></tr>';
            }).join('') + '</tbody></table>';
          openModal('晋级变化 · ' + esc(st ? st.name : ''), rdHtml, function () {
            copyText(rdLines.map(function (r0) {
              return r0.rank + '. ' + r0.name + '（种子 ' + r0.seed + '，' + r0.tag + '）';
            }).join('\n'), '晋级变化表');
          }, '复制表格');
          break;
        }
        case 'stage-seal': { // 阶段页「⋯ 更多」：封存/解封阶段（仅已结束阶段，非观众）
          if (!t || !st || st.status !== 'done' || Store.isViewer()) break;
          autoSnapshot('封存状态变更前');
          st.sealed = st.sealed ? 0 : 1;
          save(); closeModal(); render();
          toast(st.sealed ? '已封存「' + st.name + '」：禁改比分与设置，可在「⋯ 更多」解封' : '已解封「' + st.name + '」');
          break;
        }
        case 'team-batch-ren-open': { // 队伍面板二级：批量改名 / 前后缀增删 / 关键词替换
          if (!t || Store.isViewer()) break;
          if (tourCompleted(t)) { toast('赛事已完赛，队伍名单已锁定', false); break; }
          openModal('批量改名 · ' + esc(t.name),
            '<p class="hint">按规则批量修改队名，下方实时预览受影响队伍；应用前会自动留本地快照。</p>' +
            '<div class="frow"><span class="flabel">方式</span><span class="fvalue"><select class="sel" id="rbMode">' +
            '<option value="replace">查找替换</option><option value="prefix">统一加前缀</option><option value="suffix">统一加后缀</option>' +
            '<option value="delPrefix">删除前缀</option><option value="delSuffix">删除后缀</option></select></span></div>' +
            '<div class="frow"><span class="flabel" id="rbALab">查找词</span><span class="fvalue"><input class="inp" id="rbA" placeholder="输入关键词或前后缀"></span></div>' +
            '<div class="frow" id="rbBRow"><span class="flabel">替换为</span><span class="fvalue"><input class="inp" id="rbB" placeholder="留空=删除"></span></div>' +
            '<textarea class="inp area" id="rbPreview" rows="7" readonly style="margin-top:8px"></textarea>',
            function (root) { return applyBatchRename(root); }, '应用改名');
          var rbSync = function () {
            var md = ($('rbMode') || {}).value || 'replace';
            if ($('rbBRow')) $('rbBRow').style.display = md === 'replace' ? '' : 'none';
            if ($('rbALab')) $('rbALab').textContent = md.indexOf('Prefix') >= 0 || md === 'prefix' ? '前缀' :
              md.indexOf('Suffix') >= 0 || md === 'suffix' ? '后缀' : '查找词';
            var pv = $('rbPreview');
            if (pv) pv.value = batchRenamePreview(t, md, ($('rbA') || {}).value || '', ($('rbB') || {}).value || '');
          };
          ['rbMode', 'rbA', 'rbB'].forEach(function (id0) {
            var n0 = $(id0); if (n0) n0.addEventListener('input', rbSync);
          });
          rbSync();
          break;
        }
        case 'pack-export': {
          if (!t) break;
          var pkTxt = JSON.stringify(packOf(t), null, 2);
          closeModal();
          openModal('导出赛制包 · ' + esc(t.name),
            '<p class="hint">仅含阶段结构、来源配额与赛制规则；队伍名单、比分、封存状态均不带出，可复制到别处或下载 JSON 后套用。</p>' +
            '<textarea class="inp area" id="packOut" rows="12" readonly style="font-size:12px">' + esc(pkTxt) + '</textarea>',
            function () {
              try {
                var blob = new Blob([pkTxt], { type: 'application/json;charset=utf-8' });
                var url = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = url; a.download = 'ow-pack-' + (t.name || 'tour').replace(/[\\/:*?"<>|]/g, '_') + '.json';
                document.body.appendChild(a); a.click(); document.body.removeChild(a);
                setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
                toast('已下载赛制包 JSON');
              } catch (e) { copyText(pkTxt, '赛制包'); }
            }, '下载 JSON');
          break;
        }
        case 'pack-apply-open': {
          if (!t || Store.isViewer()) break;
          closeModal();
          openModal('套用赛制包 · ' + esc(t.name),
            '<p class="hint">粘贴赛制包 JSON 后确认：当前赛事的阶段结构与赛程将被替换，队伍名单保留；操作前会自动留本地快照。</p>' +
            '<textarea class="inp area" id="packIn" rows="12" placeholder="粘贴 app=ow-tournament-pack 的 JSON 内容"></textarea>',
            function (root) {
              var raw0 = root.querySelector('#packIn').value.trim();
              var o0;
              try { o0 = JSON.parse(raw0); } catch (e) { toast('JSON 解析失败：' + e.message, false); return false; }
              var err0 = validatePack(o0);
              if (err0) { toast(err0, false); return false; }
              autoSnapshot('套用赛制包前');
              t.stages = o0.stages.map(function (s0) {
                var cp = JSON.parse(JSON.stringify(s0));
                cp.teamIds = []; cp.matches = []; cp.groups = null; cp.status = 'draft';
                cp.sealed = 0; cp.manualOrder = null; cp.lb2Order = null;
                return cp;
              });
              t.blocks = (o0.blocks || []).map(function (b0) { return JSON.parse(JSON.stringify(b0)); });
              refreshAllSrcStages(t);
              save(); nav('#/t/' + t.id);
              toast('已套用赛制包：' + t.stages.length + ' 个阶段（全部回到草稿）');
            }, '确认套用');
          break;
        }
        case 'rv-add': {
          if (!t || !st || st.kind !== 'revive') break;
          var done0 = (t.stages || []).filter(function (s0) { return s0.status === 'done' && s0.id !== st.id; });
          if (!done0.length) break;
          st.config.reviveSlots = st.config.reviveSlots || [];
          st.config.reviveSlots.push({ sid: done0[0].id, from: 5, to: 8 });
          save(); render();
          break;
        }
        case 'rv-del': {
          if (!st || st.kind !== 'revive') break;
          var rvi = parseInt(el.getAttribute('data-i'), 10);
          if (Array.isArray(st.config.reviveSlots) && rvi >= 0 && rvi < st.config.reviveSlots.length) {
            st.config.reviveSlots.splice(rvi, 1);
            save(); render();
          }
          break;
        }
        case 'rv-pool': {
          if (!t || !st || st.kind !== 'revive' || Store.isViewer()) break;
          var pool = Stage.revivePool(t, st);
          if (st.status !== 'draft') { toast('已开赛，复活池阵容不可改', false); break; }
          st.teamIds = pool; st.groups = null;
          save(); render();
          toast('已刷新复活池：' + pool.length + ' 支队伍');
          break;
        }
        case 'board-tab': {
          var bt = el.getAttribute('data-v');
          boardTab = (bt === 'data' || bt === 'league') ? bt : 'season';
          render();
          break;
        }
        case 'league-open': // 首页「🏟️ 联赛」快捷入口 → 二级页联赛 Tab
          boardTab = 'league';
          nav('#/board');
          break;
        case 'lg-new': openLgNew(); break;
        case 'lg-open': {
          var lgo = lgById(el.getAttribute('data-lid'));
          if (!lgo) break;
          leagueSel = lgo.id; leagueSid = null;
          render();
          break;
        }
        case 'lg-back':
          leagueSel = null; leagueSid = null; render();
          break;
        case 'lg-del': {
          var lgd = lgById(el.getAttribute('data-lid'));
          if (!lgd || Store.isViewer()) break;
          var lgdId = lgd.id, lgdName = lgd.name;
          confirmModal('删除联赛', '删除联赛「' + lgdName + '」及其全部赛季/级别/名单记录？已归属该联赛的赛事会解除归属，赛事本身数据不受影响。此操作不可撤销。', function () {
            var r = lgStore();
            delete r[lgdId];
            Store.list().forEach(function (tx) { if (tx.league && tx.league.lid === lgdId) delete tx.league; });
            if (leagueSel === lgdId) { leagueSel = null; leagueSid = null; }
            Store.save(); render(); toast('已删除联赛「' + lgdName + '」');
          });
          break;
        }
        case 'lg-settings': openLgSettings(lgById(el.getAttribute('data-lid'))); break;
        case 'lg-div-edit': {
          var lge = lgById(leagueSel);
          if (lge) openLgDivEdit(lge, el.getAttribute('data-did'));
          break;
        }
        case 'lg-settle': openLgSettle(lgById(leagueSel)); break;
        case 'lg-bind': if (t) openLgBind(t); break;
        case 'df-apply': case 'df-h2h':
          if (boardTab === 'data') render();
          break;
        case 'df-csv': {
          var dd = dataFactoryStats();
          var kw0 = ($('dfQ') || {}).value || '';
          var srt0 = ($('dfSort') || {}).value || 'wr';
          var rows0 = dd.rows.filter(function (r0) { return !kw0 || r0.name.toLowerCase().indexOf(kw0.toLowerCase()) >= 0; });
          rows0.sort(function (a0, b0) {
            return srt0 === 'matches' ? b0.matches - a0.matches :
              srt0 === 'w' ? b0.w - a0.w :
              srt0 === 'champs' ? b0.champs - a0.champs :
              srt0 === 'tours' ? b0.tours - a0.tours :
              srt0 === 'best' ? (a0.best === '—' ? 999 : a0.best) - (b0.best === '—' ? 999 : b0.best) :
              srt0 === 'name' ? a0.name.localeCompare(b0.name, 'zh') : b0.wr - a0.wr;
          });
          downloadCsv('ow-tournament-data.csv',
            ['队伍', '参赛数', '场次', '胜', '负', '平', '胜率%', '冠军', '最佳名次', '大分得', '大分失'],
            rows0.map(function (r0) { return [r0.name, r0.tours, r0.matches, r0.w, r0.l, r0.d, r0.wr, r0.champs, r0.best, r0.pf, r0.pa]; }));
          break;
        }
        case 'cast-open': { // 解说/导播大屏：优先新窗口打开只读大屏，否则当前页跳转
          if (!t) break;
          var castUrl = location.href.split('#')[0] + '#/cast/' + t.id;
          try {
            var castWin = window.open(castUrl, '_blank');
            if (castWin) { toast('已在新窗口打开解说大屏（只读）'); break; }
          } catch (eC) { /* 回退当前页 */ }
          nav('#/cast/' + t.id);
          break;
        }
        case 'cast-prev': case 'cast-next': case 'cast-pick': {
          var ct1 = CT, cst1 = castStageOf(ct1);
          if (!cst1) break;
          var cms = cst1.matches || [], ci = cms.findIndex(function (m) { return m.id === castMid; });
          if (act === 'cast-pick') ci = parseInt(el.getAttribute('data-i'), 10);
          else ci += (act === 'cast-prev' ? -1 : 1);
          if (ci >= 0 && ci < cms.length) { castMid = cms[ci].id; render(); }
          break;
        }
        case 'stage-more': // 阶段页「⋯ 更多」二级菜单：本阶段战报（V1.0.28.264）
          if (t && st) openMoreMenu(t, st);
          break;
        case 'tour-more': // 赛事页「⋯ 更多」二级菜单：全赛事战报 / 冠军之路（V1.0.28.264）
          if (t) openMoreMenu(t, null);
          break;
        case 'audit-open':
          if (t && st) openStageAudit(t, st);
          break;
        case 'rep-open':
          if (!t) break;
          if (el.getAttribute('data-scope') === 'stage' && st) openStageReport(t, st);
          else openTourReport(t);
          break;
        case 'rep-copy': {
          var repElC = document.getElementById('repBody');
          if (!repElC) { toast('没有可复制的战报', false); break; }
          copyText(repElC.textContent, '战报');
          break;
        }
        case 'road-open':
          if (t) openChampionRoad(t, null);
          break;
        case 'road-team':
          if (t) openChampionRoad(t, el.getAttribute('data-tid'));
          break;
        case 'road-png': {
          if (!t) break;
          var rdNode = document.getElementById('roadBox');
          if (!rdNode) { toast('导出失败：找不到可导出的内容', false); break; }
          exportPNG(rdNode, safeName(t.name + '-冠军之路-' + (roadTid ? repName(t, roadTid) : '路线图')) + '.png');
          break;
        }
        case 'prize-detail': {
          if (!t || !st) break;
          openModal('' + UT.ic('coins') + ' 奖金池 · ' + esc(st.name), prizeModalHTML(t, st), function (root) {
            var pzList = [];
            root.querySelectorAll('[data-pzplace]').forEach(function (inp) {
              var plc = parseInt(inp.getAttribute('data-pzplace'), 10);
              var amt = Math.round(Number(inp.value) || 0);
              if (plc > 0 && amt > 0) pzList.push({ place: plc, amt: amt });
            });
            var gpList = [];
            root.querySelectorAll('[data-pzgp]').forEach(function (inp) {
              var gn = parseInt(inp.getAttribute('data-pzgp'), 10);
              var amtG = Math.round(Number(inp.value) || 0);
              if (gn > 0 && amtG > 0) gpList.push({ gp: gn, amt: amtG });
            });
            gpList.sort(function (a, b) { return a.gp - b.gp; });
            // 分组阶段：剔除「当前已被组内档覆盖队伍」的全局名次，避免同一队重复发钱
            if (gpList.length) {
              var gRowsS = gpGroupRows(st);
              var plAllS = null;
              try { plAllS = FT.placements(st); } catch (e) { plAllS = null; }
              if (gRowsS && plAllS) {
                pzList = pzList.filter(function (p) {
                  var tidP = plAllS[p.place - 1];
                  if (!tidP) return true;
                  var grk = 0;
                  gRowsS.forEach(function (gr) {
                    gr.forEach(function (rw, ix) { if (rw.tid === tidP) grk = ix + 1; });
                  });
                  if (!grk) return true;
                  for (var giS = 0; giS < gpList.length; giS++) {
                    if (gpList[giS].gp === grk) return false;
                  }
                  return true;
                });
              }
            }
            // 总奖金 = Σ剩余全局名次 + Σ(组内档 × 该档当前队伍数)
            var pzSumSave = pzSumOf(pzList);
            gpList.forEach(function (g) { pzSumSave += g.amt * pzGpCount(st, g.gp); });
            if (!pzList.length && !gpList.length) delete st.prize;
            else {
              st.prize = { total: pzSumSave };
              if (pzList.length) st.prize.places = pzList;
              if (gpList.length) st.prize.gp = gpList;
            }
            save(); render();
          }, '保存');
          break;
        }
        case 'prize-qrange': { // 快捷：名次区间统一定价（V1.0.2.67）
          if (!t || !st) break;
          var qaA = parseInt(($('modalBody').querySelector('#pzqa') || { value: '' }).value, 10);
          var qaB = parseInt(($('modalBody').querySelector('#pzqb') || { value: '' }).value, 10);
          var qaX = Math.round(Number(($('modalBody').querySelector('#pzqx') || { value: '' }).value) || 0);
          if (!qaA || !qaB || qaX <= 0) { toast('请填写名次区间与每队金额', false); break; }
          if (qaA > qaB) { var tmpQ = qaA; qaA = qaB; qaB = tmpQ; }
          var qList = pzPlacesFromDOM();
          for (var qp = qaA; qp <= qaB; qp++) {
            var hitQ = null;
            qList.forEach(function (x) { if (x.place === qp) hitQ = x; });
            if (hitQ) hitQ.amt = qaX; else qList.push({ place: qp, amt: qaX });
          }
          qList.sort(function (a, b) { return a.place - b.place; });
          $('modalBody').innerHTML = prizeModalHTML(t, st, pzSumOf(qList), qList, pzGpFromDOM());
          break;
        }
        case 'prize-qgp': { // 快捷：按组内名次批量定价 → 写 gp 档（绑定组内名次身份，不写全局名次）
          if (!t || !st) break;
          var qgN = parseInt(($('modalBody').querySelector('#pzqg') || { value: '' }).value, 10);
          var qgX = Math.round(Number(($('modalBody').querySelector('#pzqgx') || { value: '' }).value) || 0);
          if (!qgN || qgX <= 0) { toast('请选择组内名次与每队金额', false); break; }
          var qgGp = pzGpFromDOM();
          var hitGp = null;
          qgGp.forEach(function (x) { if (x.gp === qgN) hitGp = x; });
          if (hitGp) hitGp.amt = qgX; else qgGp.push({ gp: qgN, amt: qgX }); // 同 gp 覆盖更新
          qgGp.sort(function (a, b) { return a.gp - b.gp; });
          var qgPlc = pzPlacesFromDOM();
          var qgTIn = $('modalBody').querySelector('#pzTotal');
          var qgTot = qgTIn ? Math.round(Number(qgTIn.value) || 0) : pzSumOf(qgPlc);
          $('modalBody').innerHTML = prizeModalHTML(t, st, qgTot, qgPlc, qgGp);
          break;
        }
        case 'prize-headtail': { // 头尾定价：冠军/组内第1名 + 末位 → 中间线性分配（V1.0.6.94）
          if (!t || !st) break;
          var htInA = $('modalBody').querySelector('#pzhtA');
          var htInB = $('modalBody').querySelector('#pzhtB');
          if (!htInA || !htInB || htInA.value === '' || htInB.value === '') {
            toast('请填写头名与末位金额', false); break;
          }
          var htA = Math.round(Number(htInA.value) || 0);
          var htB = Math.round(Number(htInB.value) || 0);
          if (htA < 0 || htB < 0) { toast('金额需为非负数', false); break; }
          if (htA < htB) { var swH = htA; htA = htB; htB = swH; toast('已自动交换：头名金额应 ≥ 末位'); }
          // 与弹窗同款组数/组规模推算（分组 → gp 档；否则 → 名次表）
          var htGcnt = (st.groups && st.groups.length > 1) ? st.groups.length
            : (parseInt(st.config && st.config.groups, 10) || 1);
          var htGs = 0;
          if (htGcnt > 1) {
            if (st.groups && st.groups.length) {
              st.groups.forEach(function (gq) { if (gq.length > htGs) htGs = gq.length; });
            } else {
              htGs = Math.ceil((st.teamIds || []).length / htGcnt);
            }
          }
          var htTIn = $('modalBody').querySelector('#pzTotal');
          var htTot = htTIn ? Math.round(Number(htTIn.value) || 0) : 0;
          if (htGs > 1) {
            var htGp = [];
            for (var gi2 = 1; gi2 <= htGs; gi2++) {
              var amtH = htGs === 1 ? htA : Math.round(htA + (htB - htA) * (gi2 - 1) / (htGs - 1));
              if (amtH > 0) htGp.push({ gp: gi2, amt: amtH }); // 0 = 删除（与既有 gp 语义一致）
            }
            $('modalBody').innerHTML = prizeModalHTML(t, st, htTot, pzPlacesFromDOM(), htGp);
          } else {
            var htN = (st.teamIds || []).length || FT.placements(st).length || t.teams.length;
            var htPl = [];
            for (var pi2 = 1; pi2 <= htN; pi2++) {
              var amtP = htN === 1 ? htA : Math.round(htA + (htB - htA) * (pi2 - 1) / (htN - 1));
              if (amtP > 0) htPl.push({ place: pi2, amt: amtP });
            }
            htPl.sort(function (a, b) { return a.place - b.place; });
            $('modalBody').innerHTML = prizeModalHTML(t, st, pzSumOf(htPl), htPl, pzGpFromDOM());
          }
          break;
        }
        case 'prize-auto': {
          var pzIn = $('modalBody').querySelector('#pzTotal');
          var pzT = pzIn ? Math.round(Number(pzIn.value) || 0) : 0;
          var pzSpA = autoSplitPrize(t, st, pzT);
          $('modalBody').innerHTML = prizeModalHTML(t, st, pzT, pzSpA.places, pzSpA.gp);
          break;
        }
        case 'round-view': {
          var rv = el.getAttribute('data-r');
          var rvN = rv === 'all' ? null : parseInt(rv, 10);
          // 交叉淘汰第二阶段回看（data-x="p2"）走独立状态键，与阶段一/单阶段 viewRound 分桶，互不串台
          if (el.getAttribute('data-x') === 'p2') viewRoundP2 = rvN;
          else viewRound = rvN;
          viewGroup = null; // 切轮次视图 → 回到全部组
          render();
          break;
        }
        case 'nav-tour': nav('#/t/' + el.getAttribute('data-id')); break;
        case 'career-hl': { // 生涯卡：高亮/取消高亮该队伍（最多 4 支，V1.1.42）
          var hlN = el.getAttribute('data-name') || '';
          if (!hlN) break;
          var hlC = hlCanon(hlN), hlCur = hlList(), hlIdx = -1;
          hlCur.forEach(function (n, i4) { if (hlCanon(n) === hlC) hlIdx = i4; });
          if (hlIdx >= 0) {
            hlCur.splice(hlIdx, 1);
            uiPrefs.hlTeams = hlCur; saveUiPrefs(); render();
            toast('已取消高亮「' + hlC + '」');
          } else {
            if (hlCur.length >= 4) { toast('最多同时高亮 4 支队伍，请先在侧栏取消其他队伍', false); break; }
            hlCur.push(hlC);
            uiPrefs.hlTeams = hlCur; uiPrefs.hlOn = 1; saveUiPrefs(); render();
            toast('已高亮「' + hlC + '」：所有赛事预览会标出它的轨迹（侧栏可一键关闭）');
          }
          var hlBtn = document.querySelector('#modalBody [data-act="career-hl"]');
          if (hlBtn) { // 原位刷新按钮态，弹窗内容保持不动
            var hlNow2 = hlHasName(hlC);
            hlBtn.className = 'btn-mini' + (hlNow2 ? ' ok' : '');
            hlBtn.innerHTML = UT.ic('sparkles') + (hlNow2 ? ' 取消高亮' : ' 高亮此队伍');
          }
          break;
        }
        case 'career-alias-open': {
          openAliasModal(el.getAttribute('data-name') || '');
          break;
        }
        case 'career-alias-add': {
          var alIn = $('aliasAdd'), alName = alIn ? alIn.value.trim() : '';
          if (!alName) { toast('请输入要并入的队名', false); break; }
          if (!aliasTarget) break;
          if (alName === aliasTarget) { toast('不能把队伍并入它自己', false); break; }
          if (Store.aliasOf(alName) === aliasTarget) { toast('该队名已在别名中', false); break; }
          if (!Store.setAlias(alName, aliasTarget)) { toast('无法并入：会形成循环指向或队名无效', false); break; }
          save(); render();
          openAliasModal(aliasTarget);
          toast('已将「' + alName + '」并入「' + aliasTarget + '」');
          break;
        }
        case 'career-alias-del': {
          var delName = el.getAttribute('data-name');
          if (!delName) break;
          Store.removeAlias(delName);
          save(); render();
          openAliasModal(aliasTarget || '');
          toast('已移除别名「' + delName + '」');
          break;
        }
        case 'prize-board-open':
          openPrizeBoardModal();
          break;
        case 'chart-open':
          openChartBoardModal();
          break;
        case 'chart-dl':
          download('dashboard-' + safeName((CT && CT.name) || 'all') + '.html', chartReportHTML());
          toast('已导出独立 HTML 看板报告');
          break;
        case 'guess-poster': { // 观众竞猜：按当前填写即时算出成绩并导出 PNG 海报
          if (!CT || !CS) break;
          var picksG = {};
          var bdG = $('modalBody');
          if (bdG) Array.prototype.forEach.call(bdG.querySelectorAll('[data-guess]'), function (sx) { if (sx.value) picksG[sx.getAttribute('data-guess')] = sx.value; });
          var ccG = $('guessChamp'); if (ccG && ccG.value) picksG.champion = ccG.value;
          var nmG = (($('guessName') && $('guessName').value) || '观众').trim().slice(0, 20) || '观众';
          var cTid = guessChampionTid(CT, CS);
          var stG = Extras.guessStats(CS.matches || [], [{ id: 'me', name: nmG, picks: picksG }], { championTid: cTid });
          var rowG = stG.hits[0] || { name: nmG, points: 0, correct: 0, total: 0, champHit: false, champPick: picksG.champion || null };
          var champTm = picksG.champion ? (CT.teams || []).filter(function (x) { return x.id === picksG.champion; })[0] : null;
          var nodeG = guessPosterNode(nmG, rowG, champTm ? champTm.name : '');
          nodeG.style.position = 'fixed'; nodeG.style.left = '-99999px'; nodeG.style.top = '0';
          document.body.appendChild(nodeG);
          try { exportPNG(nodeG, safeName(CT.name) + '-' + safeName(nmG) + '-竞猜.png'); }
          finally { setTimeout(function () { if (nodeG.parentNode) nodeG.parentNode.removeChild(nodeG); }, 50); }
          break;
        }
        case 'flow-open': {
          openFlowModal(t);
          break;
        }
        case 'flow-apply': {
          var fsid = el.getAttribute('data-sid');
          var ft0 = Store.get((t && t.id) || '') || t;
          var fs = null, fIdx = -1;
          (ft0.stages || []).forEach(function (sx2, i) { if (sx2.id === fsid) { fs = sx2; fIdx = i; } });
          if (!fs || fIdx <= 0) { toast('第一个阶段没有上一阶段来源可配', false); break; }
          var mode = ($('flowMode-' + fsid) || {}).value || 'topN';
          var ns = fs.src || (fs.src = {});
          ns.mode = mode;
          function fi(id, dft) { var v = parseInt(($(id) || {}).value, 10); return isNaN(v) ? dft : v; }
          if (mode === 'topN') ns.n = Math.max(1, fi('flowN-' + fsid, 4));
          if (mode === 'perGroup') ns.perGroup = Math.max(1, fi('flowPG-' + fsid, 2));
          if (mode === 'topKPlusPlayin') { ns.perGroup = Math.max(1, fi('flowPG-' + fsid, 2)); ns.pi = Math.max(0, fi('flowPI-' + fsid, 1)); }
          if (mode === 'rankRange') {
            var fa = Math.max(1, fi('flowFrom-' + fsid, 3)), fb = Math.max(1, fi('flowTo-' + fsid, 4));
            if (fb < fa) { var tmpF = fa; fa = fb; fb = tmpF; }
            ns.from = fa; ns.to = fb;
          }
          if (mode === 'quota' && (!Array.isArray(ns.items) || !ns.items.length)) {
            toast('配额来源还没有条目：请先到该阶段设置的「参赛来源」里添加配额条目', false);
            openFlowModal(ft0);
            break;
          }
          save(); render();
          openFlowModal(ft0);
          toast('已更新「' + fs.name + '」的晋级来源');
          break;
        }
        case 'lab-open': {
          if (t && t.teams && t.teams.length) labN = Math.max(4, Math.min(32, t.teams.length));
          openFormatLabModal();
          break;
        }
        case 'lab-run': {
          var nIn = parseInt(($('labN') || {}).value, 10);
          if (!(nIn >= 4)) { toast('队伍数请填 4 ~ 32', false); break; }
          if (nIn > 32) nIn = 32;
          labN = nIn;
          labTrials = parseInt(($('labTrials') || {}).value, 10) || 100;
          labFmts = {};
          Array.prototype.forEach.call($('modalBody').querySelectorAll('[data-lab-fmt]'), function (cb) { if (cb.checked) labFmts[cb.value] = 1; });
          var selF = Object.keys(labFmts);
          if (!selF.length) { toast('请至少勾选一种候选赛制', false); break; }
          try { labResult = Extras.formatLab(labN, labTrials, selF); }
          catch (e) { toast('模拟失败：' + (e && e.message ? e.message : e), false); break; }
          openFormatLabModal();
          toast('模拟完成：' + selF.length + ' 种赛制 × ' + labTrials + ' 次');
          break;
        }
        case 'script-open': // 战报 / 解说稿工厂（只读）
          openScriptModal(t, st);
          break;
        case 'script-copy': {
          var so = $('scriptOut');
          if (!so || !so.value) break;
          copyText(so.value, '战报 / 解说稿');
          break;
        }
        case 'script-dl': {
          var so2 = $('scriptOut');
          if (!so2 || !so2.value) break;
          download('script-' + safeName((CT && CT.name) || 'tour') + '.md', so2.value);
          toast('已下载 Markdown 文件');
          break;
        }
        case 'open-t': nav('#/t/' + el.getAttribute('data-id')); break;
        case 'stage-open': nav('#/t/' + t.id + '/' + el.getAttribute('data-sid')); break;
        case 'tour-rename': {
          var tR = Store.get(el.getAttribute('data-id'));
          if (!tR) break;
          openModal('重命名赛事',
            '<div class="frow"><span class="flabel">名称</span>' +
            '<input class="inp wide" id="tRename" value="' + esc(tR.name) + '" maxlength="40"></div>' +
            '<p class="hint">只改显示名称，不影响队伍、阶段与比分。</p>',
            function (root) {
              var v = root.querySelector('#tRename').value.trim();
              if (!v) { toast('名称不能为空', false); return false; }
              if (v === tR.name) return;
              tR.name = v; save(); render(); toast('已重命名');
            });
          break;
        }
        case 'stage-rename': {
          var rsid = el.getAttribute('data-sid');
          var rs = null;
          t.stages.forEach(function (s) { if (s.id === rsid) rs = s; });
          if (!rs) break;
          openModal('重命名阶段',
            '<div class="frow"><span class="flabel">名称</span>' +
            '<input class="inp wide" id="stRename" value="' + esc(rs.name) + '" maxlength="30"></div>' +
            '<p class="hint">草稿与进行中的阶段都可随时改名（阶段页「' + UT.ic('settings') + ' 赛程设置 → 阶段名称」也可改）。</p>',
            function (root) {
              var v = root.querySelector('#stRename').value.trim();
              if (!v) { toast('名称不能为空', false); return false; }
              if (v === rs.name) return;
              rs.name = v; save(); render(); toast('已重命名');
            });
          break;
        }

        case 'new-t':
          openModal('新建赛事',
            '<div class="frow"><span class="flabel">名称</span><input class="inp wide" id="mtName" placeholder="赛事名称，如：社区联赛 S3" maxlength="40"></div>' +
            '<div class="frow"><span class="flabel">赛制模板</span><select class="sel" id="mtTpl">' +
            TOUR_TEMPLATES.map(function (tp) {
              return '<option value="' + tp.key + '">' + tp.name + '</option>';
            }).join('') + '</select></div>' +
            '<div id="fnTplBox" style="display:none">' +
            '<div class="frow"><span class="flabel">报名队数</span><input class="inp num" id="fnN" type="number" min="2" max="128" value="16">' +
            '<span class="flabel">正赛队数</span><input class="inp num" id="fnT" type="number" min="2" max="128" value="8">' +
            '<span class="flabel">正赛赛制</span><select class="sel" id="fnFinal">' +
            '<option value="single">单败淘汰</option><option value="double">双败淘汰</option>' +
            '<option value="rr">循环赛</option><option value="bridge">全员名次排定赛</option></select></div>' +
            '<p class="hint" id="fnPreview"></p></div>' +
            '<p class="hint">模板会预建整条阶段链（来源/配额/轮空已按该链配好），创建后添加队伍即可开赛；空白=手动搭建。</p>',
            function (root) {
              var v = root.querySelector('#mtName').value.trim();
              if (!v) { toast('请输入赛事名称', false); return false; }
              var tpl = root.querySelector('#mtTpl') ? root.querySelector('#mtTpl').value : '';
              var nt = Store.create(v);
              var tplErr = buildTemplateTour(nt, tpl);
              if (tplErr) toast('模板部分未建成：' + tplErr, false);
              nav('#/t/' + nt.id);
            });
          syncNewTpl($('modalBody'));
          break;

        case 'del-t': {
          var id = el.getAttribute('data-id');
          var dt = Store.get(id);
          confirmModal('删除赛事', '确定删除「' + (dt ? dt.name : '') + '」？包含全部阶段与比分，不可恢复。', function () {
            autoSnapshot('删除赛事前');
            Store.remove(id);
            if (CT && CT.id === id) nav('#/'); else render();
            toast('已删除');
          });
          break;
        }

        case 'tour-archive': { // 📦 归档赛事：移出主列表与待录分，赛季积分榜仍计入
          var arcT = Store.get(el.getAttribute('data-id'));
          if (!arcT) break;
          confirmModal('归档赛事', '将「' + arcT.name + '」移入已归档：主列表与待录分不再显示（赛季积分仍计入）。继续？', function () {
            arcT.archived = 1;
            Store.touch(arcT);
            render();
            toast('已归档');
          });
          break;
        }
        case 'tour-unarchive': {
          var unT = Store.get(el.getAttribute('data-id'));
          if (!unT) break;
          delete unT.archived;
          Store.touch(unT);
          render();
          toast('已取消归档');
          break;
        }

        case 'export-t': {
          var et = Store.get(el.getAttribute('data-id'));
          if (et && download(safeName(et.name) + '.json', Store.exportOne(et))) toast('已导出');
          else toast('导出失败', false);
          break;
        }
        case 'dup-t': { // 复制赛事为模板（V1.0.3.72）：结构/规则/奖金保留，比分清空
          var dupSrc = Store.get(el.getAttribute('data-id'));
          if (!dupSrc) break;
          var dupNt = null;
          try {
            dupNt = Store.create(dupSrc.name + '（副本）');
            dupNt.teams = JSON.parse(JSON.stringify(dupSrc.teams));
            dupNt.stages = JSON.parse(JSON.stringify(dupSrc.stages)).map(function (s2) {
              s2.status = 'draft';
              s2.matches = [];
              delete s2.marks; // 模板不带手动标记（V1.0.6.94）
              return s2;
            });
            Store.save();
            render();
            toast('已复制「' + dupNt.name + '」（阶段回到草稿，无比分）');
          } catch (e2) {
            if (dupNt) { try { Store.remove(dupNt.id); } catch (e3) { /* 忽略 */ } }
            toast('复制失败：' + e2.message, false);
          }
          break;
        }
        case 'export-all':
          if (download('ow-tournament-backup.json', Store.exportAll())) {
            var bk = bkInfo(); bk.last = Date.now(); delete bk.dismiss; bkSet(bk);
            render();
            toast('已导出全部数据');
          } else toast('导出失败', false);
          break;
        case 'bk-dismiss': {
          var bk2 = bkInfo(); bk2.dismiss = Date.now(); bkSet(bk2);
          render();
          break;
        }
        case 'share-open': { // 📷 分享 / 导出图片：先选模块与小组，再合成一张 PNG
          if (!t || !st) break;
          openModal('分享 / 导出图片', shareBody(t, st), function () {
            var sopts = readShareOpts(st);
            if (shareIsGroupType(st) ? (!sopts.detail && !sopts.standings) : (!sopts.bracket && !sopts.result)) {
              toast('至少选择一项分享内容', false); return false;
            }
            var sboard = buildShareNode(t, st, sopts);
            if (!sboard) { toast('找不到可分享的内容', false); return false; }
            document.body.appendChild(sboard);
            var sfname = safeName((t.name || '赛事') + '-' + (st.name || '阶段') + '-分享') + '.png';
            try { exportPNG(sboard, sfname); } finally { setTimeout(function () { try { sboard.remove(); } catch (eS2) {} }, 0); }
          }, '导出图片');
          break;
        }
        case 'export-png': { // 旧 PNG 直出保留（兼容旧入口）
          var exKind = el.getAttribute('data-kind');
          var exNode = null;
          if (exKind === 'bracket') {
            // 分组对阵图有多个 brwrap → 导出共同容器；单个则导出 brwrap（内含 brsvg 连线）
            var exWraps = document.querySelectorAll('.brwrap');
            if (exWraps.length > 1) exNode = document.querySelector('.groupedsched');
            else if (exWraps.length === 1) exNode = exWraps[0];
          } else {
            exNode = document.querySelector('.standgrid');
          }
          if (!exNode) { toast('导出失败：找不到可导出的内容', false); break; }
          var exName = safeName((t ? t.name : '赛事') + '-' + (st ? st.name : '阶段') + '-' +
            (exKind === 'bracket' ? '对阵图' : '排行榜')) + '.png';
          exportPNG(exNode, exName);
          break;
        }
        case 'import-open': $('fileIn').click(); break;
        case 'clear-all':
          confirmModal('清空数据', '将删除本机保存的全部赛事数据，建议先导出备份。确定继续？', function () {
            autoSnapshot('清空数据前');
            Store.clearAll(); nav('#/'); toast('已清空');
          });
          break;

        case 'sample': {
          var stt = Store.makeSample();
          nav('#/t/' + stt.id);
          toast('已载入示例赛事，进入阶段 1 生成赛程');
          break;
        }

        case 'team-add': {
          if (tourCompleted(t)) { toast('赛事已完赛，队伍名单与种子顺位已锁定', false); break; }
          var inp = $('teamNameIn');
          var v = inp.value.trim();
          if (!v) { toast('请输入队伍名称', false); break; }
          t.teams.push({ id: UT.uid('tm'), name: v, seed: t.teams.length + 1 });
          refreshAllSrcStages(t); // 模板赛事的 all 源阶段随加队刷新（V1.0.13.146）
          save(); render();
          break;
        }
        case 'team-mode':
          teamMode = el.getAttribute('data-mode') === 'bulk' ? 'bulk' : 'single';
          render();
          break;
        case 'team-bulk-add': {
          if (tourCompleted(t)) { toast('赛事已完赛，队伍名单与种子顺位已锁定', false); break; }
          var ta = $('teamBulkIn');
          if (!ta) break;
          var lines = ta.value.split(/\r?\n/).map(function (s) { return s.trim(); })
            .filter(function (s) { return s.length > 0; });
          if (!lines.length) { toast('没有可添加的队名（每行一个）', false); break; }
          var seen = {};
          t.teams.forEach(function (x) { seen[x.name] = true; });
          var added = 0, dup = 0;
          lines.forEach(function (n) {
            if (seen[n]) { dup++; return; }
            seen[n] = true;
            t.teams.push({ id: UT.uid('tm'), name: n, seed: t.teams.length + 1 });
            added++;
          });
          refreshAllSrcStages(t); // 模板赛事的 all 源阶段随批量加队刷新（V1.0.13.146）
          save(); render();
          toast(added
            ? '已加入 ' + added + ' 支队伍' + (dup ? '，跳过重复 ' + dup + ' 行' : '')
            : '全部 ' + dup + ' 行都与已有队伍重名，未添加', added > 0);
          break;
        }
        case 'team-del': {
          var tid = el.getAttribute('data-tid');
          confirmModal('移除队伍', '移除后不影响已开始的阶段，但新阶段将不再包含它。继续？', function () {
            t.teams = t.teams.filter(function (x) { return x.id !== tid; });
            t.stages.forEach(function (s) {
              if (s.status === 'draft') s.teamIds = s.teamIds.filter(function (x) { return x !== tid; });
            });
            save(); render();
          });
          break;
        }
        case 'team-up': case 'team-down': {
          if (tourCompleted(t)) { toast('赛事已完赛，队伍名单与种子顺位已锁定', false); break; }
          var tid = el.getAttribute('data-tid');
          moveInArray(t.teams, tid, act === 'team-up' ? -1 : 1);
          t.teams.forEach(function (x, i) { x.seed = i + 1; });
          save(); render();
          break;
        }
        case 'team-ren': {
          var tid = el.getAttribute('data-tid');
          var tm = findTeam(t, tid);
          if (!tm) break;
          openModal('重命名队伍', '<input class="inp wide" id="renIn" value="' + esc(tm.name) + '" maxlength="24">',
            function (root) {
              var v = root.querySelector('#renIn').value.trim();
              if (!v) { toast('名称不能为空', false); return false; }
              tm.name = v; save(); render();
            });
          break;
        }

        case 'team-entry': { // 队伍出场阶段（DESIGN §5）：行内二级菜单 ⚙ → 弹窗单选
          var teTid = el.getAttribute('data-tid');
          var teTm = findTeam(t, teTid);
          if (!teTm) break;
          var teCur = teTm.entry || '';
          var teBlk = {};
          (t.blocks || []).forEach(function (b2) { teBlk[b2.id] = b2.name; });
          var teOpts = '<label class="ck" style="display:flex;margin:5px 0"><input type="radio" name="entrySel" value=""' +
            (teCur ? '' : ' checked') + '> 第1阶段（默认 · 从头参赛）</label>';
          t.stages.forEach(function (s2e, i2) {
            teOpts += '<label class="ck" style="display:flex;margin:5px 0"><input type="radio" name="entrySel" value="' +
              s2e.id + '"' + (teCur === s2e.id ? ' checked' : '') + '> 第' + (i2 + 1) + '阶段 · ' + esc(s2e.name) +
              (s2e.blockId && teBlk[s2e.blockId] ? '（' + esc(teBlk[s2e.blockId]) + '）' : '') + '</label>';
          });
          openModal('出场阶段 · ' + esc(teTm.name),
            '<p class="hint">该队首次出场的阶段：之前的阶段完全不参赛（不占签位、不进榜单）。轮空几个阶段 = 把出场阶段设到后面。</p>' +
            teOpts +
            '<button class="btn ghost" data-act="team-card" data-tid="' + teTm.id +
            '" style="display:block;width:100%;margin:10px 0 0">' + UT.ic('chart') + ' 生涯战绩</button>',
            function (root) {
              var sel = root.querySelector('input[name="entrySel"]:checked');
              var v = sel ? sel.value : '';
              var lbl = sel && sel.parentNode ? (sel.parentNode.textContent || '').replace(/\s+/g, ' ').trim() : '';
              if (v) teTm.entry = v; else delete teTm.entry;
              // 草稿阶段按新出场阶段重算来源（已开赛阶段的赛程不动，DESIGN §5）
              t.stages.forEach(function (s2r) {
                if (s2r.status !== 'draft') return;
                try { Stage.applySrc(t, s2r, true); } catch (e4) { /* 来源未就绪 → 保持现状 */ }
              });
              save(); render();
              toast(v ? '「' + teTm.name + '」出场阶段：' + lbl
                : '「' + teTm.name + '」恢复默认（第1阶段出场）');
            }, '保存');
          break;
        }

        case 'stage-add': {
          var idx = t.stages.length;
          var prevS = idx > 0 ? t.stages[idx - 1] : null;
          var defMode = 'all', defN = 4, defPG = 2;
          if (prevS) {
            if (prevS.kind === 'playin') defMode = 'topKPlusPlayin';
            else if (isGroupedStage(prevS)) defMode = 'perGroup';
            else defMode = 'topN';
            defN = Math.min(4, Math.max(2, Math.floor(t.teams.length / 2)));
          }
          var modeOpts = [];
          if (prevS) {
            if (isGroupedStage(prevS)) modeOpts.push(['perGroup', '上一阶段每组前 K 名']);
            modeOpts.push(['topN', '上一阶段总排名前 N 名']);
            if (prevS.status === 'done') modeOpts.push(['all', '全部队伍']);
            if (prevS.kind === 'playin') modeOpts.push(['topKPlusPlayin', '小组前 K 名 + ' +
              (isGroupedStage(prevS) ? '附加赛每组前 X 名' : '附加赛前 X 名')]);
            modeOpts.push(['rankRange', '上一阶段第 a ~ b 名（附加赛来源）']);
            modeOpts.push(['quota', '配额来源（逐条指定来源阶段与名次段）']);
            modeOpts.push(['manual', '手动选择']);
          } else {
            modeOpts.push(['all', '全部队伍']);
            modeOpts.push(['manual', '手动选择']);
          }
          var qDef = [];
          if (prevS) {
            var prevBlkQ = Stage.blockOf(t, prevS);
            if (prevBlkQ && prevBlkQ.kind === 'playin') {
              // 串联块（§9）：骨架 = 块出口（末子前 K 名）
              var pSubsQ = Stage.stagesOfBlock(t, prevBlkQ.id);
              var pLastQ = pSubsQ[pSubsQ.length - 1];
              if (pLastQ) qDef = [{ sid: pLastQ.id, mode: 'topN', n: UT.clamp(parseInt(prevBlkQ.exitN, 10) || 2, 1, 64) }];
            } else if (prevBlkQ) qDef = Stage.stagesOfBlock(t, prevBlkQ.id).map(function (s2) { return { sid: s2.id, mode: 'topN', n: 2 }; });
            else qDef = [{ sid: prevS.id, mode: 'topN', n: 2 }];
          }
          var qFrow = prevS ? '<div class="frow src-wrap" data-for="quota" style="display:none"><span class="flabel">配额条目</span><span>' +
            '<div id="nsQItems">' + qDef.map(function (itQ, iQ) { return qItemRowHTML(t, itQ, iQ, false); }).join('') + '</div>' +
            '<button class="btn" data-act="nsq-add">＋ 加一条</button> ' +
            '<span class="hint-inline">按条目顺序拼接去重 = 晋级名单与签位序</span></span></div>' : '';
          var html =
            nsFormRowHTML(t) +
            '<div id="nsFormSingle">' +
            '<div class="frow"><span class="flabel">名称</span><input class="inp wide" id="nsName" value="第' + (idx + 1) + '阶段" maxlength="30"></div>' +
            '<div class="frow"><span class="flabel">赛制</span><select class="sel" id="nsType">' +
            Object.keys(Stage.TYPES).map(function (k) {
              return '<option value="' + k + '">' + Stage.TYPES[k].icon + ' ' + Stage.TYPES[k].name + '</option>';
            }).join('') + '</select></div>' +
            '<div class="frow"><span class="flabel">阶段类型</span><select class="sel" id="nsKind">' +
            '<option value="group">小组阶段（可分组）</option>' +
            '<option value="playin">附加赛阶段（名次范围 → 额外门票）</option>' +
            '<option value="revive">复活赛 / 外卡池阶段（跨阶段汇总 → 外卡回插）</option>' +
            '<option value="final">最终阶段（赛事终点 · 出总排名，之后不能再加阶段）</option>' +
            '</select></div>' +
            (prevS ? '<div class="frow"><span class="flabel">参赛来源</span><span><select class="sel" id="nsSrc">' +
              modeOpts.map(function (m) {
                return '<option value="' + m[0] + '"' + (m[0] === defMode ? ' selected' : '') + '>' + m[1] + '</option>';
              }).join('') + '</select> ' +
              /* 数字框默认值随来源模式：perGroup → 每组默认 2（与落库默认一致，显示=保存）；
                 topN → 总排名默认 defN。此前恒 defN，模式是 perGroup 时框里显示 4 却落库 2。 */
              '<span id="nsNumWrap">前 <input class="inp num" id="nsN" type="number" min="2" max="64" value="' +
              (defMode === 'perGroup' ? defPG : defN) + '"> 名</span> ' +
              '<span class="src-wrap" data-for="rankRange" style="display:none">第 ' +
              '<input class="inp num" id="nsFrom" type="number" min="1" max="64" value="3"> ~ ' +
              '<input class="inp num" id="nsTo" type="number" min="1" max="64" value="4"> 名</span> ' +
              '<span class="src-wrap" data-for="topKPlusPlayin" style="display:none">小组前 ' +
              '<input class="inp num" id="nsKX" type="number" min="1" max="64" value="2"> 名 + ' +
              (isGroupedStage(prevS) ? '附加赛每组前 ' : '附加赛前 ') +
              '<input class="inp num" id="nsX" type="number" min="0" max="64" value="1"> 名</span>' +
              '</span></div>' + qFrow : '') + '</div>' +
            blkSectionHTML(t, prevS) + lcqSectionHTML(t);
          openModal('添加阶段', html, function (root) {
            var formSel = root.querySelector('#nsForm');
            if (formSel && formSel.value !== 'single') {
              try {
                var nsBlkDef = formSel.value === 'lcq' ? readLcqDef(root, t) : readBlockDef(root, t);
                var nsBlk = Stage.createBlock(t, nsBlkDef);
                save(); render();
                toast('已创建' + (nsBlk.kind === 'lcq' ? ' LCQ「' : '大阶段「') + nsBlk.name + '」，含 ' +
                  nsBlk.stageIds.length + ' 个子阶段');
              } catch (errB) { toast(errB.message, false); return false; }
              return;
            }
            var name = root.querySelector('#nsName').value.trim() || ('第' + (idx + 1) + '阶段');
            var type = root.querySelector('#nsType').value;
            var kind = root.querySelector('#nsKind').value;
            var src = { mode: 'all', n: defN, perGroup: defPG };
            if (prevS) {
              var sel = root.querySelector('#nsSrc');
              src.mode = sel.value;
              var nIn = root.querySelector('#nsN');
              if (nIn) src.n = parseInt(nIn.value, 10) || defN;
              // 「每组前 K 名」：弹窗里唯一数字框（#nsNumWrap，已改前缀）就是每组名额 → 写 perGroup
              // （此前只写 src.n，perGroup 恒为默认 2 → 重开设置回显「每组前 2 名」，前三变前二）
              if (src.mode === 'perGroup' && nIn) src.perGroup = parseInt(nIn.value, 10) || defPG;
              if (src.mode === 'rankRange') {
                src.from = parseInt(root.querySelector('#nsFrom').value, 10) || 3;
                src.to = parseInt(root.querySelector('#nsTo').value, 10) || 4;
              }
              if (src.mode === 'topKPlusPlayin') {
                src.perGroup = parseInt(root.querySelector('#nsKX').value, 10) || 2;
                src.pi = parseInt(root.querySelector('#nsX').value, 10) || 1;
              }
              if (src.mode === 'quota') src.items = readQItems(root.querySelector('#nsQItems'), t);
            }
            var ns = Stage.create(t, { name: name, type: type, kind: kind, src: src });
            save();
            nav('#/t/' + t.id + '/' + ns.id);
          });
          syncNsForm($('modalBody'));
          syncStageModal($('modalBody'));
          break;
        }

        case 'stage-insert-pi': {
          var ipSid = el.getAttribute('data-sid');
          var ipIdx = -1;
          t.stages.forEach(function (s, i) { if (s.id === ipSid) ipIdx = i; });
          if (ipIdx < 1) break;
          var ipPrevS = t.stages[ipIdx - 1];
          var ipTgt = t.stages[ipIdx];
          // 校验与引擎同源：其后阶段必须都还是草稿
          var ipBlocked = null;
          for (var ipI = ipIdx; ipI < t.stages.length; ipI++) {
            if (t.stages[ipI].status !== 'draft') { ipBlocked = t.stages[ipI]; break; }
          }
          if (ipBlocked) {
            toast('「' + ipBlocked.name + '」已开赛，无法在其前方插入附加赛（会改变其参赛队伍）', false);
            break;
          }
          if (ipPrevS.kind === 'playin') { toast('上一阶段已是附加赛，无需再插入一个', false); break; }
          if (ipTgt.kind === 'playin') { toast('「' + ipTgt.name + '」本身已是附加赛', false); break; }
          var ipDef = Stage.derivePlayinRange(ipTgt);
          var ipRewritable = ipDef.rewritable;
          var ipHtml =
            '<div class="frow"><span class="flabel">名称</span><input class="inp wide" id="ipName" value="附加赛" maxlength="30"></div>' +
            '<div class="frow"><span class="flabel">赛制</span><select class="sel" id="ipType">' +
            Object.keys(Stage.TYPES).map(function (k) {
              return '<option value="' + k + '"' + (k === 'single' ? ' selected' : '') + '>' +
                Stage.TYPES[k].icon + ' ' + Stage.TYPES[k].name + '</option>';
            }).join('') + '</select></div>' +
            '<div class="frow"><span class="flabel">参赛来源</span><span>取「' + esc(ipPrevS.name) + '」第 ' +
            '<input class="inp num" id="ipFrom" type="number" min="1" max="64" value="' + ipDef.from + '"> ~ ' +
            '<input class="inp num" id="ipTo" type="number" min="1" max="64" value="' + ipDef.to + '"> 名' +
            '<span class="hint-inline">分组时按每组名次交错取</span></span></div>' +
            '<div class="frow"><span class="flabel">出线名额</span><span>附加赛前 ' +
            '<input class="inp num" id="ipPi" type="number" min="1" max="64" value="' + ipDef.pi + '"> 名 进入「' +
            esc(ipTgt.name) + '」</span></div>' +
            '<div class="frow"><span class="flabel">下一阶段</span><span class="val" id="ipNextNote"' +
            ' data-tgt="' + esc(ipTgt.name) + '" data-rewritable="' + (ipRewritable ? '1' : '0') + '"></span></div>' +
            '<p class="hint">' + (ipRewritable
              ? '插入后「' + esc(ipTgt.name) + '」的参赛来源会自动改为「上上阶段前 K 名 + 附加赛前 X 名」（K = 起始名次-1），其现有参赛名单会清空，待附加赛结束后重新填入。'
              : '「' + esc(ipTgt.name) + '」的来源是「' + (ipTgt.src && ipTgt.src.mode === 'manual' ? '手动选择' : '全部队伍') +
                '」，不依赖上一阶段名次 —— 插入后不改动它的来源，附加赛结果需你自行并入。') +
            ' 其后阶段都必须还没开赛。</p>';
          openModal('在「' + esc(ipTgt.name) + '」之前插入附加赛', ipHtml, function (root) {
            var ipName = root.querySelector('#ipName').value.trim() || '附加赛';
            var ipType = root.querySelector('#ipType').value;
            var ipFrom = parseInt(root.querySelector('#ipFrom').value, 10) || ipDef.from;
            var ipTo = parseInt(root.querySelector('#ipTo').value, 10) || ipFrom;
            var ipPi = parseInt(root.querySelector('#ipPi').value, 10) || 1;
            try {
              var ipR = Stage.insertPlayin(t, ipIdx, {
                name: ipName, type: ipType, from: ipFrom, to: ipTo, pi: ipPi
              });
              save(); render();
              toast(ipR.rewired
                ? '已插入「' + ipR.stage.name + '」，「' + ipR.target.name + '」来源改为前 ' + ipR.k + ' 名 + 附加赛前 ' + ipR.pi + ' 名'
                : '已插入「' + ipR.stage.name + '」（未改动下一阶段来源）');
            } catch (err) { toast(err.message, false); return false; }
          }, '插入');
          syncInsertPi($('modalBody'));
          break;
        }

        case 'stage-del': {
          var sid = el.getAttribute('data-sid');
          var ds = null;
          t.stages.forEach(function (s) { if (s.id === sid) ds = s; });
          confirmModal('删除阶段', '确定删除「' + (ds ? ds.name : '') + '」？其赛程与比分一并删除。', function () {
            Stage.remove(t, ds); save(); render();
          });
          break;
        }

        /* ---- 大阶段（Block）分组行：展开 / 开赛 / 删除（V1.0.9.127） ---- */
        case 'block-toggle': {
          var btId = el.getAttribute('data-blkid');
          showBlocks[btId] = showBlocks[btId] === false ? true : false;
          render();
          break;
        }
        case 'block-start': {
          var bsdId = el.getAttribute('data-blkid');
          try {
            var bsdR = Stage.startBlock(t, bsdId);
            save(); render();
            var bsdTotal = Stage.stagesOfBlock(t, bsdId).length;
            toast('「' + bsdR.blk.name + '」已开赛：分入 ' + bsdR.teams.length + ' 队，启动 ' +
              bsdR.started.length + '/' + bsdTotal + ' 个子阶段' +
              (bsdR.started.length < bsdTotal ? '（其余子阶段来源未就绪，就绪后再单独开赛）' : ''));
          } catch (errBs) { toast(errBs.message, false); }
          break;
        }
        case 'block-del': {
          var bdlId = el.getAttribute('data-blkid');
          var bdlBlk = Stage.getBlock(t, bdlId);
          if (!bdlBlk) break;
          confirmModal('删除大阶段', '确定删除「' + bdlBlk.name + '」？其 ' +
            Stage.stagesOfBlock(t, bdlId).length + ' 个子阶段的赛程与比分一并删除。', function () {
            Stage.removeBlock(t, bdlId); save(); render();
          });
          break;
        }
        /* ---- 创建弹窗：子阶段模板行增删 / 配额条目行增删 ---- */
        case 'blk-sub-add': {
          var bsaBox = $(el.getAttribute('data-target') || 'blkSubs');
          if (!bsaBox) break;
          var bsaTmp = document.createElement('div');
          bsaTmp.innerHTML = subRowHTML('', 'rr');
          bsaBox.appendChild(bsaTmp.firstChild);
          break;
        }
        case 'blk-sub-del': {
          var bsdRow = el.closest ? el.closest('.subrow') : null;
          if (!bsdRow || !bsdRow.parentNode) break;
          if (bsdRow.parentNode.querySelectorAll('.subrow').length <= 1) {
            toast('至少保留 1 个子阶段', false); break;
          }
          bsdRow.parentNode.removeChild(bsdRow);
          break;
        }
        /* ---- 附加赛大阶段（§9）：创建弹窗插入附加赛子阶段行 ---- */
        case 'pi-sub-add': {
          var pisBox = $('blkPiSubs');
          if (!pisBox) break;
          var pisRows = pisBox.querySelectorAll('.subrow');
          var pisN = parseInt(($('piN') || {}).value, 10) || 4;
          var pisTmp = document.createElement('div');
          pisTmp.innerHTML = playinSubRowHTML(pisN + 1, 99); // 预设 = 前一子阶段出线数（N）+1 ~ 末位，可改
          var pisNew = pisTmp.firstChild;
          if (pisRows.length >= 2) pisBox.insertBefore(pisNew, pisRows[pisRows.length - 1]); // 插在末位子阶段之前
          else pisBox.appendChild(pisNew);
          break;
        }
        /* ---- 附加赛大阶段（§9 遗留1）：列表块行插入真实附加赛子阶段 ---- */
        case 'blk-pi-add': {
          var bpiId = el.getAttribute('data-blkid');
          var bpiBlk = Stage.getBlock(t, bpiId);
          if (!bpiBlk || bpiBlk.kind !== 'playin') break;
          var bpiSubs = Stage.stagesOfBlock(t, bpiBlk.id);
          if (!bpiSubs.length) { toast('大阶段还没有子阶段', false); break; }
          // 插入点：≥2 子 → 末位子阶段之前（前一子 = 倒数第二）；单子块 → 末尾追加
          var bpiTarget = bpiSubs.length >= 2 ? bpiSubs[bpiSubs.length - 1] : null;
          var bpiPrev = bpiTarget ? bpiSubs[bpiSubs.length - 2] : bpiSubs[bpiSubs.length - 1];
          // 前一子阶段出线数：末位子阶段 quota 里指名它的 topN；单子块 → 块出口 K
          var bpiOut = UT.clamp(parseInt(bpiBlk.exitN, 10) || 2, 1, 64);
          var bpiLast = bpiSubs[bpiSubs.length - 1];
          if (bpiTarget && bpiLast.src && Array.isArray(bpiLast.src.items)) {
            for (var bpiI = 0; bpiI < bpiLast.src.items.length; bpiI++) {
              var bpiIt = bpiLast.src.items[bpiI];
              if (bpiIt && bpiIt.sid === bpiPrev.id && bpiIt.mode !== 'rankRange') {
                bpiOut = UT.clamp(parseInt(bpiIt.n, 10) || bpiOut, 1, 64); break;
              }
            }
          }
          try {
            var bpiSt = Stage.create(t, {
              name: '附加赛', type: 'single', kind: 'playin',
              src: { mode: 'quota', items: [{ sid: bpiPrev.id, mode: 'rankRange',
                from: bpiOut + 1, to: 99 }] }
            }, bpiTarget ? t.stages.indexOf(bpiTarget) : t.stages.indexOf(bpiPrev) + 1, true); // noSrc：由其 quota 自取队伍
            bpiSt.blockId = bpiBlk.id;
            var bpiAt = bpiTarget ? bpiBlk.stageIds.indexOf(bpiTarget.id) : bpiBlk.stageIds.length;
            bpiBlk.stageIds.splice(bpiAt < 0 ? bpiBlk.stageIds.length : bpiAt, 0, bpiSt.id);
            save(); render();
            toast('已插入附加赛子阶段（取「' + bpiPrev.name + '」第 ' + (bpiOut + 1) +
              ' ~ 99 名，可在来源设置中修改）');
          } catch (errPiB) { toast(errPiB.message, false); }
          break;
        }
        case 'nsq-add': {
          var nsqPre = el.getAttribute('data-pre') || 'ns';
          var nsqBox = $(nsqPre + 'QItems');
          if (!nsqBox) break;
          var nsqTmp = document.createElement('div');
          nsqTmp.innerHTML = qItemRowHTML(t, {}, nsqBox.querySelectorAll('.qitem').length, false);
          nsqBox.appendChild(nsqTmp.firstChild);
          break;
        }
        case 'nsq-del': {
          var nsqRow = el.closest ? el.closest('.qitem') : null;
          if (!nsqRow || !nsqRow.parentNode) break;
          if (nsqRow.parentNode.querySelectorAll('.qitem').length <= 1) {
            toast('至少保留 1 条配额条目', false); break;
          }
          nsqRow.parentNode.removeChild(nsqRow);
          break;
        }
        /* ---- 阶段设置面板：配额条目行增删（读 DOM 现值回写 st.src.items） ---- */
        case 'qitem-add': {
          if (!st || !st.src || st.src.mode !== 'quota') break;
          var qaNBox = $('srcQItems');
          var qaItems = qaNBox ? readQItems(qaNBox, t) : (st.src.items || []).slice();
          var qaPrev = t.stages[t.stages.indexOf(st) - 1];
          qaItems.push(qaPrev ? { sid: qaPrev.id, mode: 'topN', n: 2 } : { mode: 'topN', n: 2 });
          st.src.items = qaItems;
          save(); render();
          break;
        }
        case 'qitem-del': {
          if (!st || !st.src || st.src.mode !== 'quota') break;
          var qdBox = $('srcQItems');
          if (!qdBox) break;
          var qdItems = readQItems(qdBox, t);
          var qdI = parseInt(el.getAttribute('data-i'), 10);
          if (isNaN(qdI) || qdI < 0 || qdI >= qdItems.length) break;
          if (qdItems.length <= 1) { toast('至少保留 1 条配额条目', false); break; }
          qdItems.splice(qdI, 1);
          st.src.items = qdItems;
          save(); render();
          break;
        }

        /* ---- 阶段设置面板：可选额外权利（复活牌）行增删（回写 st.rights，全删=删除字段） ---- */
        case 'rights-add': {
          if (!st) break;
          var raBox2 = $('stRights');
          var raList2 = raBox2 ? readRights(raBox2) : (Array.isArray(st.rights) ? st.rights.slice() : []);
          var raCands = rightsStageOptions(t, st);
          if (!raCands.length) { toast('本阶段之前没有可作为权利来源的阶段', false); break; }
          var lastR2 = raList2[raList2.length - 1];
          var defR2 = lastR2 && raCands.some(function (cR) { return cR.id === lastR2.fromSid; })
            ? lastR2.fromSid : raCands[raCands.length - 1].id; // 缺省 = 沿用上一条，否则最近的前一节点
          raList2.push({ fromSid: defR2, n: 2, perGroup: false });
          st.rights = raList2;
          save(); render();
          break;
        }
        case 'rights-del': {
          if (!st) break;
          var rdBox2 = $('stRights');
          var rdList2 = rdBox2 ? readRights(rdBox2) : (Array.isArray(st.rights) ? st.rights.slice() : []);
          var rdI2 = parseInt(el.getAttribute('data-i'), 10);
          if (!isNaN(rdI2) && rdI2 >= 0 && rdI2 < rdList2.length) rdList2.splice(rdI2, 1);
          if (rdList2.length) st.rights = rdList2; else delete st.rights;
          save(); render();
          break;
        }

        case 'src-mode-manual':
          st.src.mode = st.src.mode === 'manual' ? 'all' : 'manual';
          if (st.src.mode === 'all') Stage.applySrc(t, st);
          save(); render();
          break;
        case 'src-apply': {
          // 配额来源：先把面板上的条目现值回写，再应用（未就绪抛中文错误 → toast，不崩）
          if (st.src && st.src.mode === 'quota') {
            var saBox = $('srcQItems');
            if (saBox) st.src.items = readQItems(saBox, t);
          }
          try {
            Stage.applySrc(t, st);
          } catch (errSa) { toast(errSa.message, false); break; }
          st.teamIds = applySrcOrder(t, st, st.teamIds); // 需求A：按开关重排写入次序（默认=原序）
          delete st.seatOrder; // 队伍名单/顺序变化后自定义签位失效，回到标准排位
          save(); render();
          toast('已应用来源：' + st.teamIds.length + ' 支队伍');
          break;
        }

        case 'st-team-add': {
          var sel = $('stAddSel');
          if (!sel || !sel.value) break;
          st.teamIds.push(sel.value);
          st.groups = null;
          delete st.seatOrder;
          save(); render();
          break;
        }
        case 'st-team-batch': { // 按种子号区间批量加入（种子号 = t.teams 下标+1，与候选下拉同序）
          if (!st || !t) break;
          var btFrom = parseInt(($('stBatchFrom') || {}).value, 10);
          var btTo = parseInt(($('stBatchTo') || {}).value, 10);
          if (isNaN(btFrom) && isNaN(btTo)) { toast('请填写种子号区间', false); break; }
          if (isNaN(btFrom)) btFrom = btTo;
          if (isNaN(btTo)) btTo = btFrom;
          var btLo = Math.max(1, Math.min(btFrom, btTo)); // 反序自动纠正
          var btHi = Math.min(t.teams.length, Math.max(btFrom, btTo));
          if (btLo > btHi) { toast('区间内没有队伍（共 ' + t.teams.length + ' 支）', false); break; }
          var btCand = {};
          Stage.candidates(t, st).forEach(function (tmB) { btCand[tmB.id] = 1; }); // 已在本阶段/同块兄弟子阶段 → 跳过
          var btAdd = 0, btSkip = 0;
          for (var btIdx = btLo - 1; btIdx < btHi; btIdx++) {
            var btTm = t.teams[btIdx];
            if (!btTm) continue;
            if (btCand[btTm.id]) { st.teamIds.push(btTm.id); btAdd++; } else btSkip++;
          }
          if (!btAdd && !btSkip) { toast('区间内没有队伍', false); break; }
          st.groups = null;
          delete st.seatOrder;
          save(); render(); // render 重建候选下拉，即时刷新
          toast('已加入 ' + btAdd + ' 支（跳过 ' + btSkip + ' 支已在赛）');
          break;
        }
        case 'st-team-del':
          st.teamIds = st.teamIds.filter(function (x) { return x !== el.getAttribute('data-tid'); });
          st.groups = null;
          delete st.seatOrder;
          save(); render();
          break;
        case 'st-team-up': case 'st-team-down':
          moveInArray(st.teamIds, el.getAttribute('data-tid'), act === 'st-team-up' ? -1 : 1);
          delete st.seatOrder;
          save(); render();
          break;
        case 'king-move': { // 擂台赛：自定义夺冠条件判定顺序
          if (!st || st.status !== 'draft') break;
          var kk = el.getAttribute('data-kkey'), kd = parseInt(el.getAttribute('data-kdir'), 10);
          var ko = FT.kingOrder(st.config), ki = ko.indexOf(kk), tj = ki + kd;
          if (ki >= 0 && tj >= 0 && tj < ko.length) {
            ko[ki] = ko[tj]; ko[tj] = kk;
            st.config.kingOrder = ko;
            save(); render();
          }
          break;
        }
        case 'st-groups-draw': { // 额外开关：按抽签码确定性随机分组（留空时按钮不出现，默认零影响）
          if (!st || !t || st.status !== 'draft') break;
          var sd = String((st.config || {}).drawSeed || '').trim();
          if (!sd) { toast('请先填写抽签码', false); break; }
          var drG = Extras.drawGroups(st.teamIds, parseInt(st.config.groups, 10) || 1, sd);
          if (!drG || !drG.length) break;
          st.groups = drG;
          save(); render();
          toast('已按抽签码「' + sd + '」生成分组，同码可复现，可继续手动调整', true);
          break;
        }
        case 'st-groups-snake': { // 赛前抽签（点子A）：按种子分层蛇形生成分组方案，写入现有 st.groups 同构结构
          if (!st || !t || st.status !== 'draft') break;
          var snG = FT.snakeGroups(st.teamIds, parseInt(st.config.groups, 10) || 1);
          if (!snG || !snG.length) break;
          st.groups = snG; // 与 Stage.autoGroups 同构（组数组套 tid），后续手动微调走既有 data-assign 通路
          save(); render();
          toast('已按种子分层蛇形生成分组方案，可继续手动调整', true);
          break;
        }

        case 'seat-open': {
          if (!t || !st || st.status !== 'draft') break;
          seatDraft = null; seatDraftTid = null; seatPick = null;
          openSeatModal(t, st);
          break;
        }
        case 'seat-reset': { // 弹窗内：恢复标准排位（种子靠前者轮空）
          if (!t || !st) break;
          seatDraft = standardSeatOrder(st);
          seatDraftTid = st.id;
          seatPick = null;
          refreshSeatModal();
          break;
        }
        case 'seat-clear': // 草稿页：清除已保存的自定义签位
          if (!st) break;
          delete st.seatOrder;
          save(); render();
          toast('已恢复标准对阵排位');
          break;
        case 'st-start':
          if (st && st.blockId && !st.src && !(st.teamIds || []).length) {
            toast('本子阶段由大阶段统一分配队伍：请在赛事页对大阶段点「开赛」', false);
            break;
          }
          try {
            Stage.start(t, st);
            save(); render();
            toast('赛程已生成');
          } catch (err) { toast(err.message, false); }
          break;

        case 'stage-reset':
          confirmModal('重置赛程', '将清空本阶段全部比分并回到配置状态（队伍与设置保留）。继续？', function () {
            autoSnapshot('重置赛程前');
            delete st.marks; // 手动标记随赛程重置（V1.0.6.94）
            Stage.reset(t, st); save(); render();
          });
          break;

        case 'stage-next': {
          var idx2 = t.stages.indexOf(st);
          var prev2 = st;
          var isGrouped = isGroupedStage(prev2);
          var defMode2 = prev2.kind === 'playin' ? 'topKPlusPlayin' : (isGrouped ? 'perGroup' : 'topN');
          var qDef2 = [];
          var prevBlkQ2 = Stage.blockOf(t, prev2);
          if (prevBlkQ2 && prevBlkQ2.kind === 'playin') {
            // 串联块（§9）：骨架 = 块出口（末子前 K 名）
            var pSubsQ2 = Stage.stagesOfBlock(t, prevBlkQ2.id);
            var pLastQ2 = pSubsQ2[pSubsQ2.length - 1];
            if (pLastQ2) qDef2 = [{ sid: pLastQ2.id, mode: 'topN', n: UT.clamp(parseInt(prevBlkQ2.exitN, 10) || 2, 1, 64) }];
          } else if (prevBlkQ2) qDef2 = Stage.stagesOfBlock(t, prevBlkQ2.id).map(function (s2) { return { sid: s2.id, mode: 'topN', n: 2 }; });
          else qDef2 = [{ sid: prev2.id, mode: 'topN', n: 2 }];
          var qFrow2 = '<div class="frow src-wrap" data-for="quota" style="display:none"><span class="flabel">配额条目</span><span>' +
            '<div id="ns2QItems">' + qDef2.map(function (itQ, iQ) { return qItemRowHTML(t, itQ, iQ, false); }).join('') + '</div>' +
            '<button class="btn" data-act="nsq-add" data-pre="ns2">＋ 加一条</button> ' +
            '<span class="hint-inline">按条目顺序拼接去重 = 晋级名单与签位序</span></span></div>';
          var html2 =
            nsFormRowHTML(t) +
            '<div id="nsFormSingle">' +
            '<div class="frow"><span class="flabel">名称</span><input class="inp wide" id="ns2Name" value="第' + (idx2 + 2) + '阶段" maxlength="30"></div>' +
            '<div class="frow"><span class="flabel">赛制</span><select class="sel" id="ns2Type">' +
            Object.keys(Stage.TYPES).map(function (k) {
              return '<option value="' + k + '"' + (k === 'single' ? ' selected' : '') + '>' + Stage.TYPES[k].icon + ' ' + Stage.TYPES[k].name + '</option>';
            }).join('') + '</select></div>' +
            '<div class="frow"><span class="flabel">阶段类型</span><select class="sel" id="ns2Kind">' +
            '<option value="group">小组阶段（可分组）</option>' +
            '<option value="playin">附加赛阶段（名次范围 → 额外门票）</option>' +
            '<option value="revive">复活赛 / 外卡池阶段（跨阶段汇总 → 外卡回插）</option>' +
            '<option value="final">最终阶段（赛事终点 · 出总排名，之后不能再加阶段）</option>' +
            '</select></div>' +
            '<div class="frow"><span class="flabel">参赛来源</span><span><select class="sel" id="ns2Src">' +
            (isGrouped ? '<option value="perGroup"' + (defMode2 === 'perGroup' ? ' selected' : '') + '>本阶段每组前 K 名</option>' : '') +
            '<option value="topN"' + (defMode2 === 'topN' ? ' selected' : '') + '>本阶段总排名前 N 名</option>' +
            '<option value="all">全部队伍</option>' +
            (prev2.kind === 'playin' ? '<option value="topKPlusPlayin"' + (defMode2 === 'topKPlusPlayin' ? ' selected' : '') + '>小组前 K 名 + ' + (isGroupedStage(prev2) ? '附加赛每组前 X 名' : '附加赛前 X 名') + '</option>' : '') +
            '<option value="rankRange">上一阶段第 a ~ b 名（附加赛来源）</option>' +
            '<option value="quota">配额来源（逐条指定来源阶段与名次段）</option>' +
            '<option value="manual">手动选择</option>' +
            '</select> <span id="ns2NumWrap">前 <input class="inp num" id="ns2N" type="number" min="2" max="64" value="' +
            Math.min(4, Math.max(2, Math.floor(t.teams.length / 2))) + '"> 名</span> ' +
            '<span class="src-wrap" data-for="rankRange" style="display:none">第 ' +
            '<input class="inp num" id="ns2From" type="number" min="1" max="64" value="3"> ~ ' +
            '<input class="inp num" id="ns2To" type="number" min="1" max="64" value="4"> 名</span> ' +
            '<span class="src-wrap" data-for="topKPlusPlayin" style="display:none">小组前 ' +
            '<input class="inp num" id="ns2KX" type="number" min="1" max="64" value="2"> 名 + ' +
            (isGroupedStage(prev2) ? '附加赛每组前 ' : '附加赛前 ') +
            '<input class="inp num" id="ns2X" type="number" min="0" max="64" value="1"> 名</span> ' +
            '<span class="dim">每组前 <input class="inp num" id="ns2K" type="number" min="1" max="8" value="2"> 名</span></span></div>' +
            qFrow2 + '</div>' +
            blkSectionHTML(t, prev2) + lcqSectionHTML(t);
          openModal('创建下一阶段', html2, function (root) {
            var formSel2 = root.querySelector('#nsForm');
            if (formSel2 && formSel2.value !== 'single') {
              try {
                var ns2BlkDef = formSel2.value === 'lcq' ? readLcqDef(root, t) : readBlockDef(root, t);
                var ns2Blk = Stage.createBlock(t, ns2BlkDef);
                save(); render();
                toast('已创建' + (ns2Blk.kind === 'lcq' ? ' LCQ「' : '大阶段「') + ns2Blk.name + '」，含 ' +
                  ns2Blk.stageIds.length + ' 个子阶段');
              } catch (errB2) { toast(errB2.message, false); return false; }
              return;
            }
            var name = root.querySelector('#ns2Name').value.trim() || ('第' + (idx2 + 2) + '阶段');
            var type = root.querySelector('#ns2Type').value;
            var kind = root.querySelector('#ns2Kind').value;
            var mode = root.querySelector('#ns2Src').value;
            var nIn = root.querySelector('#ns2N');
            var kIn = root.querySelector('#ns2K');
            var src2 = { mode: mode, n: nIn ? (parseInt(nIn.value, 10) || 4) : 4,
              perGroup: kIn ? (parseInt(kIn.value, 10) || 2) : 2 };
            if (mode === 'rankRange') {
              src2.from = parseInt(root.querySelector('#ns2From').value, 10) || 3;
              src2.to = parseInt(root.querySelector('#ns2To').value, 10) || 4;
            }
            if (mode === 'topKPlusPlayin') {
              src2.perGroup = parseInt(root.querySelector('#ns2KX').value, 10) || 2;
              src2.pi = parseInt(root.querySelector('#ns2X').value, 10) || 1;
            }
            if (mode === 'quota') src2.items = readQItems(root.querySelector('#ns2QItems'), t);
            var ns = Stage.create(t, {
              name: name, type: type, kind: kind, src: src2
            });
            save();
            nav('#/t/' + t.id + '/' + ns.id);
          });
          syncNsForm($('modalBody'));
          syncStageModal($('modalBody'));
          break;
        }

        case 'fill-next': {
          var nsid = el.getAttribute('data-sid');
          var ns2 = null;
          t.stages.forEach(function (s) { if (s.id === nsid) ns2 = s; });
          if (!ns2) break;
          // 块分配子阶段（src=null）：队伍由大阶段开赛统一分配，这里填不进去 → 指路而不是误导「已填入 0 支」
          if (ns2.blockId && !ns2.src) {
            toast('本子阶段由大阶段统一分配队伍：请在赛事页对大阶段点「开赛」', false);
            break;
          }
          Stage.applySrc(t, ns2);
          ns2.teamIds = applySrcOrder(t, ns2, ns2.teamIds); // 与「应用来源」同一写入次序口径
          save(); render();
          toast('已填入 ' + ns2.teamIds.length + ' 支晋级队伍');
          break;
        }

        case 'score': {
          var box = e.target.closest('[data-mid]');
          if (!box || !st) break;
          // 循环/瑞士/特殊瑞士轮默认「每盘明细」，淘汰（单/双/三败/分级挑战）默认「原始比分」；
          // 交叉淘汰赛按所处段：阶段一（循环/瑞士）→ 盘明细，阶段二（淘汰）→ 原始比分
          var defTab = (st.type === 'rr' || st.type === 'swiss' || st.type === 'swissko') ? 'maps' : 'raw';
          if (st.type === 'crossover') {
            var cmD = FT.findMatch(st, box.getAttribute('data-mid'));
            defTab = cmD && FT.isP1Match(cmD) ? 'maps' : 'raw';
          }
          openScore(box.getAttribute('data-mid'), el.getAttribute('data-mode') || defTab);
          break;
        }
        case 'sc-tab':
          if (scoreDraft) {
            scoreDraft.tab = el.getAttribute('data-tab') === 'maps' ? 'maps' : 'raw';
            refreshScore();
            var firstCell = $('modalBody').querySelector('.scinp, .scnum');
            if (firstCell) firstCell.focus(); // 切页签自动聚焦首格，Tab 逐格横跳
          }
          break;
        case 'sc-col': {
          if (!scoreDraft) break;
          var dir = parseInt(el.getAttribute('data-dir'), 10) || 0;
          if (dir > 0 && scoreDraft.maps.length < 20) scoreDraft.maps.push(['', '']);
          if (dir < 0 && scoreDraft.maps.length > 1) scoreDraft.maps.pop();
          refreshScore();
          break;
        }
        case 'sc-win': {
          if (!scoreDraft || scoreDraft.tab !== 'raw') break; // 每盘模式按赢组数推导
          var w = el.getAttribute('data-w');
          var d0 = scoreDraft;
          var ra = /^\d+$/.test(String(d0.rawA).trim()) ? parseInt(d0.rawA, 10) : null;
          var rb = /^\d+$/.test(String(d0.rawB).trim()) ? parseInt(d0.rawB, 10) : null;
          if (w === '0') { // A 胜
            if (ra == null && rb == null) { d0.rawA = '1'; d0.rawB = '0'; }
            else if (!(ra > rb)) d0.rawA = String((rb || 0) + 1);
          } else if (w === '1') { // B 胜（让分场：B 需反超让分 → 原始分需 rb > ra + 让分）
            var hb = d0.handicap || 0;
            if (ra == null && rb == null) { d0.rawA = '0'; d0.rawB = String(hb + 1); }
            else if (!(rb > (ra || 0) + hb)) d0.rawB = String((ra || 0) + hb + 1);
          } else { // 平
            var base = Math.max(ra || 0, rb || 0) || 1;
            d0.rawA = String(base); d0.rawB = String(base);
          }
          refreshScore();
          break;
        }

        case 'res-clear': break;

        case 'toggle-rank':
          showRankCfg = !showRankCfg;
          render();
          break;

        case 'toggle-stage-cfg':
          showStageCfg = !showStageCfg;
          render();
          break;
        case 'regen-stage': {
          if (!st) break;
          var hasRes = st.matches.some(function (m) { return m.status === 'done'; });
          var doRegen = function () {
            try { Stage.regenerate(t, st); save(); render(); toast('赛程已按新设置重新生成'); }
            catch (e) { toast(e.message, false); }
          };
          if (hasRes) {
            confirmModal('重新生成赛程', '将按当前轮空设置重建本阶段全部赛程，现有比分全部清空。继续？', doRegen);
          } else doRegen();
          break;
        }
        case 'cross-regen2': {
          if (!st) break;
          var doC2 = function () {
            try { Stage.crossRegen2(t, st); save(); render(); toast('第二阶段已按交叉对阵重新生成'); }
            catch (e) { toast(e.message, false); }
          };
          if (FT.crossHasP2(st)) {
            confirmModal('重新生成第二阶段', '第二阶段尚未开赛：将按第一阶段当前名次重新计算交叉签位并重建（第一阶段比分不受影响）。继续？', doC2);
          } else doC2();
          break;
        }
        case 'regen-lb2': {
          if (!st) break;
          var tailRes = st.matches.some(function (m) {
            return (m.stage === 'lb2' || m.stage === 'lf' || m.stage === 'gf') && m.status === 'done';
          });
          var doLb2 = function () {
            try { Stage.rebuildLb2(t, st); save(); render(); toast('二败组及之后已按新顺序重建'); }
            catch (e) { toast(e.message, false); }
          };
          if (tailRes) {
            confirmModal('应用入组顺序', '二败组及之后已有比分，将被清空（胜者组/一败组比分保留）。继续？', doLb2);
          } else doLb2();
          break;
        }
        case 'tb-add': {
          var chain = FT.chainOf(st).slice();
          var pref = ['h2h', 'md', 'mw', 'opp', 'winrate', 'manual', 'pts', 'wins'];
          var nextR = null;
          for (var pi = 0; pi < pref.length; pi++) {
            if (chain.indexOf(pref[pi]) < 0) { nextR = pref[pi]; break; }
          }
          if (!nextR) { toast('规则已用满', false); break; }
          chain.push(nextR);
          st.config.tbChain = chain; // V1.0.13.146：规则链独立键，与同分加赛共存
          st.manualOrder = null;
          save(); render();
          break;
        }
        case 'tb-del': {
          var cidx = parseInt(el.getAttribute('data-i'), 10);
          var chainD = FT.chainOf(st).slice();
          if (cidx >= 0 && cidx < chainD.length) chainD.splice(cidx, 1);
          st.config.tbChain = chainD;
          st.manualOrder = null;
          save(); render();
          break;
        }
        case 'mrank-up': case 'mrank-down': {
          var mtid = el.getAttribute('data-tid');
          var blk = null;
          for (var bi = 0; bi < _blocks.length; bi++) {
            if (_blocks[bi].some(function (r) { return r.tid === mtid; })) { blk = _blocks[bi]; break; }
          }
          if (!blk) break;
          var ii = -1;
          blk.forEach(function (r, idx) { if (r.tid === mtid) ii = idx; });
          var jj = ii + (act === 'mrank-up' ? -1 : 1);
          if (ii < 0 || jj < 0 || jj >= blk.length) break;
          var tmpb = blk[ii]; blk[ii] = blk[jj]; blk[jj] = tmpb;
          st.manualOrder = st.manualOrder || {};
          blk.forEach(function (r, idx) { st.manualOrder[r.tid] = idx; });
          save(); render();
          toast('已手动排定名次');
          break;
        }

        case 'lb2-up': case 'lb2-down': {
          if (!st || !st.lb2Order) break;
          var lbi = parseInt(el.getAttribute('data-i'), 10);
          var lbj = lbi + (act === 'lb2-up' ? -1 : 1);
          if (lbi < 0 || lbj < 0 || lbj >= st.lb2Order.length) break;
          var tmpL = st.lb2Order[lbi]; st.lb2Order[lbi] = st.lb2Order[lbj]; st.lb2Order[lbj] = tmpL;
          save(); render();
          break;
        }
      }
    } catch (err) {
      toast(err.message || String(err), false);
    }
  }

  function moveInArray(arr, id, delta) {
    var i = arr.findIndex(function (x) { return (x.id || x) === id; });
    if (i < 0) return;
    var j = i + delta;
    if (j < 0 || j >= arr.length) return;
    var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
  }

  function onChange(e) {
    var el = e.target;
    if (Store.isViewer && Store.isViewer() && el.id !== 'fileIn' &&
      (el.hasAttribute('data-cfg') || el.hasAttribute('data-act'))) {
      toast('只读共享模式：不能修改赛事数据', false);
      return;
    }
    if (CS && CS.sealed && (el.hasAttribute('data-cfg') || el.hasAttribute('data-assign'))) {
      toast('该阶段已封存（只读），需先解封', false);
      return;
    }
    var t = CT, st = CS;
    try {
      if (el.id === 'fileIn') {
        var f = el.files && el.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          var txt = String(reader.result);
          el.value = '';
          try {
            var oChk = JSON.parse(txt);
            if (oChk && oChk.app === 'ow-tournament-pack') {
              toast('这是赛制包，请在赛事页「⋯ 更多」→「套用赛制包到本赛事」使用', false);
              return;
            }
            if (oChk && oChk.app === 'ow-tournament-bugreport') {
              importBugReport(txt);
              return;
            }
          } catch (eChk) { /* 交后续解析报错 */ }
          autoSnapshot('导入前自动留档');
          var pv = Store.previewImport(txt);
          if (pv.err) { toast('导入失败：' + pv.err, false); return; }
          if (pv.kind === 'db') {
            pendingImportText = txt;
            openModal('导入前核对 · 选择导入方式',
              '<p class="hint">整库备份可选覆盖范围；默认覆盖本机全部数据与全局界面设置，请按需选择：</p>' +
              '<label class="ck" style="display:flex;margin:6px 0"><input type="radio" name="impMode" value="replace" checked> 整库覆盖（赛事 + 全局设置）</label>' +
              '<label class="ck" style="display:flex;margin:6px 0"><input type="radio" name="impMode" value="merge"> 仅新增不覆盖同名赛事（按赛事名称去重，不动本机设置）</label>' +
              '<label class="ck" style="display:flex;margin:6px 0"><input type="radio" name="impMode" value="uiOnly"> 只导入全局界面设置（主题/背景/玻璃透度/布局等）</label>' +
              '<div id="impDiffBody" style="white-space:pre-wrap;line-height:1.7;font-size:13px;max-height:44vh;overflow:auto;margin-top:10px">' +
              esc(pv.lines.join('\n')) + '</div>',
              function (root) {
                var picked = root.querySelector('input[name="impMode"]:checked');
                var mode = picked ? picked.value : 'replace';
                try {
                  var rr = Store.importText(pendingImportText, { dbMode: mode }); pendingImportText = null;
                  loadUiPrefs(); // 备份自带全局设置时同步生效
                  render();
                  if (rr && rr.merge) toast('已新增 ' + rr.added + ' 个赛事，跳过同名 ' + rr.skipped + ' 个');
                  else if (rr && rr.uiOnly) toast('已仅导入全局界面设置');
                  else toast('已导入全部数据（覆盖，含界面设置）');
                } catch (err) { toast('导入失败：' + err.message, false); return false; }
              }, '确认导入', 'modal-wide');
            return;
          }
          try {
            var r = Store.importText(txt);
            loadUiPrefs(); // 整库备份自带全局设置，导入后同步生效
            render();
            toast(r ? '已导入赛事：' + r.name : '已导入全部数据（覆盖，含界面设置）');
          } catch (err) { toast('导入失败：' + err.message, false); }
        };
        reader.readAsText(f);
        return;
      }
      // 创建阶段弹窗的类型/来源选择 → 联动显隐（不依赖当前阶段）
      if (el.hasAttribute('data-rv-sid') || el.hasAttribute('data-rv-from') || el.hasAttribute('data-rv-to')) {
        if (st && st.kind === 'revive' && st.status === 'draft') {
          var rvi2 = parseInt(el.getAttribute('data-rv-sid') || el.getAttribute('data-rv-from') || el.getAttribute('data-rv-to'), 10);
          var slot2 = (st.config.reviveSlots || [])[rvi2];
          if (slot2) {
            if (el.hasAttribute('data-rv-sid')) slot2.sid = el.value;
            else if (el.hasAttribute('data-rv-from')) slot2.from = Math.max(1, parseInt(el.value, 10) || 1);
            else slot2.to = Math.max(1, parseInt(el.value, 10) || 1);
            save();
            if (el.hasAttribute('data-rv-sid')) render();
          }
        }
        return;
      }
      if (el.id === 'mtTpl' || el.id === 'fnN' || el.id === 'fnT' || el.id === 'fnFinal') {
        syncNewTpl($('modalBody'));
        return;
      }
      if (el.id === 'scriptScope' || el.id === 'scriptStyle') {
        scriptRefresh();
        return;
      }
      if (el.id === 'castStageSel') {
        castSid = el.value; castMid = null; render();
        return;
      }
      if (el.id === 'lgSeasonSel') {
        leagueSid = el.value; render();
        return;
      }
      if (el.id === 'lgBindLeague') {
        lgFillBindSelects($('modalBody'));
        return;
      }
      if (el.id === 'dfSort' || el.id === 'h2hA' || el.id === 'h2hB') {
        if (boardTab === 'data') render();
        return;
      }
      if (el.id === 'nsKind' || el.id === 'ns2Kind' || el.id === 'nsSrc' || el.id === 'ns2Src') {
        syncStageModal($('modalBody'));
        return;
      }
      // 创建形式（单阶段 / 大阶段 / LCQ）、块填充来源、LCQ 标准形式 → 联动显隐
      if (el.id === 'nsForm' || el.id === 'blkSrc' || el.id === 'lcqStd') {
        syncNsForm($('modalBody'));
        return;
      }
      // 配额条目行：弹窗内切换来源/名次方式只联动行内显隐；面板内回写 st.src.items
      if (el.hasAttribute('data-qsid') || el.hasAttribute('data-qmode') ||
        el.hasAttribute('data-qn') || el.hasAttribute('data-qfrom') || el.hasAttribute('data-qto')) {
        var qInModal = !!(el.closest && el.closest('#modalBody'));
        if (qInModal) {
          if (el.hasAttribute('data-qmode')) {
            var qRowM = el.closest('.qitem');
            if (qRowM) {
              Array.prototype.forEach.call(qRowM.querySelectorAll('.q-wrap'), function (wq) {
                // topN ↔ perGroupTopN、rankRange ↔ perGroupRange 共用同一输入框
                wq.style.display = (wq.getAttribute('data-for') === el.value ||
                  wq.getAttribute('data-for2') === el.value) ? '' : 'none';
              });
            }
          }
          return;
        }
        if (st && st.src && st.src.mode === 'quota') {
          var qPanelBox = $('srcQItems');
          st.src.items = qPanelBox ? readQItems(qPanelBox, t) : st.src.items;
          save();
          if (el.hasAttribute('data-qmode') || el.hasAttribute('data-qsid')) render();
        }
        return;
      }
      // 插入附加赛弹窗 → 联动「下一阶段来源」预览（在赛事页，st 可能为空）
      if (el.id === 'ipFrom' || el.id === 'ipTo' || el.id === 'ipPi') {
        syncInsertPi($('modalBody'));
        return;
      }
      // 单赛事独立配色（赛事页「🎨 配色」，随赛事 JSON 导出/导入）
      if (el.hasAttribute('data-tfld')) {
        var tk = el.getAttribute('data-tfld');
        if (CT) {
          if (tk === 'themeCustom' || tk === 'bgCustom') {
            if (/^#[0-9a-fA-F]{6}$/.test(el.value)) CT[tk] = el.value;
          } else if (el.value) CT[tk] = el.value;
          else delete CT[tk];
          save(); applyThemePref(); render();
        }
        return;
      }
      // 全局界面偏好（右上角「⚙ 设置」，任意页面可用）
      if (el.hasAttribute('data-uifld')) {
        var uk = el.getAttribute('data-uifld');
        var uv = el.type === 'checkbox' ? (el.checked ? 1 : 0) : parseInt(el.value, 10);
        if (uk === 'theme' || uk === 'bg') uiPrefs[uk] = el.value;
        else if (uk === 'themeCustom' || uk === 'bgCustom') uiPrefs[uk] = /^#[0-9a-fA-F]{6}$/.test(el.value) ? el.value : '';
        else if (uk === 'scoreLayout') uiPrefs.scoreLayout = el.value === 'vertical' ? 'vertical' : 'horizontal';
        else if (uk === 'brLayout') uiPrefs.brLayout = BR_LAYOUTS[el.value] ? el.value : 'classic';
        else if (!isNaN(uv)) uiPrefs[uk] = uv;
        saveUiPrefs();
        if (uk === 'scoreLayout' && scoreDraft) refreshScore();
        // 回显本行的数值（.uival 可能有多个：页面宽度 / 败方亮度）
        var uvp = el.parentNode && el.parentNode.querySelector ? el.parentNode.querySelector('.uival') : null;
        if (uvp) uvp.textContent = String(uiPrefs[uk]);
        render(); // 弹窗在 #app 之外，重渲染不影响设置面板
        return;
      }
      // 「应用来源」写入次序开关（需求A）：与页面宽度同通道持久化（ow-tournament-ui-v1），跨阶段/刷新保持
      if (el.hasAttribute('data-srcord')) {
        uiPrefs.srcOrd = el.value === 'rank' ? 'rank' : 'group';
        saveUiPrefs();
        render();
        return;
      }
      if (!st) return;

      if (el.hasAttribute('data-stage-no')) {
        if (Store.isViewer && Store.isViewer()) { toast('只读共享模式：不能修改赛事数据', false); render(); return; }
        if (st.sealed) { toast('该阶段已封存（只读），需先解封', false); render(); return; }
        var snv = el.value;
        var cfgNo = st.config || (st.config = {});
        if (snv === '') delete cfgNo.showNo;
        else cfgNo.showNo = snv === '1' ? 1 : 0;
        save(); render();
        return;
      }

      if (el.hasAttribute('data-prize-total')) {
        var pzTot2 = Math.round(Number(el.value) || 0);
        if (pzTot2 <= 0) delete st.prize;
        else {
          var pzSp2 = autoSplitPrize(t, st, pzTot2);
          st.prize = { total: pzTot2 };
          if (pzSp2.places.length) st.prize.places = pzSp2.places;
          if (pzSp2.gp.length) st.prize.gp = pzSp2.gp;
        }
        save(); render();
        return;
      }
      // 奖金池弹窗内修改总奖金 → 立即按新总额重算名次金额（重绘弹窗，不关闭、不动 modalCb）
      if (el.id === 'pzTotal') {
        var pzT3 = Math.round(Number(el.value) || 0);
        var pzSp3 = autoSplitPrize(t, st, pzT3);
        $('modalBody').innerHTML = prizeModalHTML(t, st, pzT3, pzSp3.places, pzSp3.gp);
        return;
      }
      // 组内档金额改动：无需联动（保存时按各档当前队伍数统一计入总奖金）
      if (el.hasAttribute('data-pzgp')) return;
      // 名次金额改动 → 总奖金实时 = Σ 各名次（V1.0.2.67 联动；仅计名次行，组内档另计）
      if (el.hasAttribute('data-pzplace')) {
        var pzSumLive = pzSumOf(pzPlacesFromDOM());
        var pzTotLive = $('modalBody').querySelector('#pzTotal');
        if (pzTotLive) pzTotLive.value = pzSumLive;
        return;
      }

      if (el.hasAttribute('data-live')) {
        var key = el.getAttribute('data-live');
        var next = el.type === 'checkbox' ? el.checked : el.value;
        // 精确排名（第5~15名战全部 6 个键一致生效）：只重建名次战，主赛程与比分不动
        if (key.indexOf('exact.') === 0) {
          var exField = key.replace('exact.', '');
          var exCur = !!(st.config.exact && st.config.exact[exField]);
          if (next === exCur) return;
          var applyExact = function (val) {
            try {
              // 交叉淘汰赛：阶段二（淘汰段）自建名次战重建（Stage.setExact 白名单不含 crossover）
              if (st.type === 'crossover') setCrossoverExact(st, exField, val);
              else Stage.setExact(t, st, exField, val);
              save();
            } catch (e) { toast(e.message, false); }
            render();
          };
          var plDone = st.matches.some(function (m) {
            return FT.EXACT_STAGES[m.stage] && m.status === 'done';
          });
          if (plDone) {
            confirmModal('调整精确排名', '名次战已有比分，调整将重建名次赛场次（其比分清空，主赛程与比分不受影响）。继续？',
              function () { applyExact(next); });
            render(); // 还原勾选视觉，取消则保持原样
            return;
          }
          applyExact(next);
          return;
        }
        /* 跨组精确排名开关（data-live=crossExact，草稿期专用：开赛后控件 disabled）：
           只记配置、不动 matches；关闭时删键 = 配置逐字节回到「从未开启」状态 */
        if (key === 'crossExact') {
          var cxValN = next === '1' || next === 'on';
          var cxCurN = !!st.config.exactCross;
          if (cxValN === cxCurN) return;
          try {
            if (cxValN) {
              st.config.exactCross = 1;
              st.config.exact = st.config.exact || {};
              st.config.exact.first = st.config.exact.second = true;
              st.config.exact.third = st.config.exact.fourth = true;
            } else {
              delete st.config.exactCross;
              if (st.config.exact) {
                ['first', 'second', 'third', 'fourth'].forEach(function (kx) { delete st.config.exact[kx]; });
                // 四键是我们新建的空壳 → 一并删掉，保证 config 快照逐字节等于未开启
                if (Object.keys(st.config.exact).length === 0) delete st.config.exact;
              }
            }
            save();
          } catch (e) { toast(e.message, false); }
          render();
          return;
        }
        var cur = key === 'thirdPlace' ? !!st.config.thirdPlace
          : key === 'grandReset' ? (st.config.grandReset !== false)
            : (st.config.gfMode || 'series');
        if (next === cur) return;
        var applyLive = function (val) {
          try {
            if (key === 'thirdPlace') Stage.setThirdPlace(t, st, val);
            else if (key === 'grandReset') Stage.setGrandReset(t, st, val);
            else if (key === 'gfMode') Stage.setGfMode(t, st, val);
            if (key === 'grandReset' || key === 'gfMode') {
              // 局内旧开关与草稿 gfRule 保持同步（gfRule 为权威）；切离让分语义时摘掉 GF 让分标记
              st.config.gfRule = key === 'grandReset' ? (val ? 'reset' : 'single')
                : (val === 'single' ? 'single' : 'reset');
              // 双轴同步（2026-12-16）：配置已用新键时同写 gfReset，保持引擎口径一致
              if (st.config.gfReset != null) st.config.gfReset =
                (key === 'grandReset' ? !!val : val !== 'single') ? 1 : 0;
              // 让分标记仅在让分轴关闭时摘除（双轴下让分与 reset 独立，不随 reset 切换丢失）
              if (FT.gfAxes(st.config).h < 1) st.matches.forEach(function (x) { if (x.handicap) delete x.handicap; });
            }
            save();
          } catch (e) { toast(e.message, false); }
          render();
        };
        var willDelete = false;
        if (key === 'thirdPlace' && !next) willDelete = st.matches.some(function (m) { return m.stage === '3rd' && m.status === 'done'; });
        if (key === 'grandReset' && !next) willDelete = st.matches.some(function (m) { return m.stage === 'gf2' && m.status === 'done'; });
        if (key === 'gfMode' && next === 'single') willDelete = st.matches.some(function (m) { return m.stage === 'gf' && m.round > 0 && m.status === 'done'; });
        if (willDelete) {
          confirmModal('修改赛制', '相关场次已有比分，修改将删除这些场次。继续？', function () { applyLive(next); });
          render(); // 先还原勾选的视觉状态，取消则保持原样
          return;
        }
        applyLive(next);
        return;
      }
      if (el.hasAttribute('data-fmt')) {
        // BO/FT 选择器：读同容器里的两个下拉合成标注
        var fmtWrap = el.closest('.fvalue');
        var typeSel = fmtWrap ? fmtWrap.querySelector('[data-fmt="type"]') : null;
        var numSel = fmtWrap ? fmtWrap.querySelector('[data-fmt="n"]') : null;
        if (typeSel && numSel) { st.bo = typeSel.value + numSel.value; save(); render(); }
        return;
      }
      if (el.hasAttribute('data-raw') && scoreDraft) {
        var rside = parseInt(el.getAttribute('data-raw'), 10);
        if (rside === 0) scoreDraft.rawA = el.value; else scoreDraft.rawB = el.value;
        updateScoreLive();
        return;
      }
      if (el.hasAttribute('data-mapi') && scoreDraft && scoreDraft.tab === 'maps') {
        var mi = parseInt(el.getAttribute('data-mapi'), 10);
        var mside = parseInt(el.getAttribute('data-mapside'), 10);
        if (scoreDraft.maps[mi]) scoreDraft.maps[mi][mside] = el.value;
        updateScoreLive();
        return;
      }
      if (el.hasAttribute('data-tbi')) {
        var tbIdx = parseInt(el.getAttribute('data-tbi'), 10);
        var tbChain = FT.chainOf(st).slice();
        if (tbIdx >= 0 && tbIdx < tbChain.length) tbChain[tbIdx] = el.value;
        st.config.tbChain = tbChain; // V1.0.13.146：规则链独立键
        st.manualOrder = null;
        save(); render();
        return;
      }
      if (el.hasAttribute('data-byemode')) {
        st.byeMode = el.getAttribute('data-byemode') === 'manual' ? 'manual' : 'auto';
        if (st.byeMode === 'auto') st.byeTeams = [];
        // 交叉淘汰赛：手动选择镜像到 _byeTargets（阶段二生成时由 buildSlots 消费）
        if (st.type === 'crossover') {
          var bkM = crossByeK(st);
          st._byeTargets = (st.byeMode === 'manual' && bkM > 0) ? padByeNull(st.byeTeams || [], bkM) : null;
        }
        save(); render();
        return;
      }
      if (el.hasAttribute('data-byetid')) {
        var btid = el.getAttribute('data-byetid');
        var bk = st.type === 'crossover' ? crossByeK(st) : Stage.byeInfo(st).k;
        st.byeTeams = st.byeTeams || [];
        if (el.checked) {
          if (st.byeTeams.length >= bk) { toast('只能指定 ' + bk + ' 支轮空队伍', false); render(); return; }
          st.byeTeams.push(btid);
        } else {
          st.byeTeams = st.byeTeams.filter(function (x) { return x !== btid; });
        }
        if (st.type === 'crossover') {
          st._byeTargets = (st.byeMode === 'manual' && bk > 0) ? padByeNull(st.byeTeams, bk) : null;
        }
        save(); render();
        return;
      }
      /* ---- 波次签位：轮空来源 / 败者组晋级来源（用户规则裁决）---- */
      if (el.hasAttribute('data-bpat') || el.hasAttribute('data-bpsid') || el.hasAttribute('data-bpk') ||
        el.hasAttribute('data-bpfrom') ||
        el.hasAttribute('data-lentp') || el.hasAttribute('data-lentsid') || el.hasAttribute('data-lentk')) {
        function readPicks(sidSel, kSel, fromSel) {
          var picks = [];
          Array.prototype.forEach.call(document.querySelectorAll(sidSel + ':checked'), function (c) {
            var sid = c.getAttribute(sidSel.indexOf('lent') >= 0 ? 'data-lentsid' : 'data-bpsid');
            var kin = document.querySelector(kSel + '[data-' + (sidSel.indexOf('lent') >= 0 ? 'lentk' : 'bpk') + '="' + sid + '"]');
            var k = kin ? Math.max(1, Math.min(9, parseInt(kin.value, 10) || 1)) : 1;
            if (fromSel && sidSel.indexOf('lent') < 0) {
              // 轮空来源 A~B 区间：落库 {from,to,k:to}（k=to 兼容旧 {k} 读取方；A>B → A 收敛到 B）
              var fin = document.querySelector(fromSel + '[data-bpfrom="' + sid + '"]');
              var from = fin ? Math.max(1, Math.min(9, parseInt(fin.value, 10) || 1)) : 1;
              if (from > k) from = k;
              picks.push({ sid: sid, from: from, to: k, k: k });
            } else {
              picks.push({ sid: sid, k: k });
            }
          });
          return picks;
        }
        if (el.hasAttribute('data-bpat') || el.hasAttribute('data-bpsid') || el.hasAttribute('data-bpk') ||
          el.hasAttribute('data-bpfrom')) {
          var bpSel = document.querySelector('[data-bpat="mode"]');
          var bpMode = bpSel ? bpSel.value : 'field';
          var bpPicks = readPicks('[data-bpsid]', '[data-bpk]', '[data-bpfrom]');
          // items 落库即使 picks 暂空（渲染会展开勾选区）；引擎键 byeTids 由渲染按校验写/删
          st.config.byePattern = (bpMode === 'items')
            ? { mode: 'items', picks: bpPicks } : { mode: 'field' };
          if (bpMode === 'items' && !bpPicks.length) toast('至少勾选一个来源子阶段', false);
        } else {
          var lpSel = document.querySelector('[data-lentp="mode"]');
          var lpMode = lpSel ? lpSel.value : 'auto';
          var lpPicks = readPicks('[data-lentsid]', '[data-lentk]');
          st.config.lbEntryPattern = (lpMode === 'items')
            ? { mode: 'items', picks: lpPicks } : { mode: 'auto' };
          if (lpMode === 'items' && !lpPicks.length) toast('至少勾选一个来源子阶段', false);
        }
        save(); render();
        return;
      }
      if (el.hasAttribute('data-srcmode')) {
        st.src.mode = el.value;
        if (el.value === 'quota' && (!Array.isArray(st.src.items) || !st.src.items.length)) {
          st.src.items = qSkeleton(t, st); // 上游是大阶段 → 其各子阶段条目骨架
        }
        save(); render();
        return;
      }
      if (el.hasAttribute('data-srcn')) { st.src.n = UT.clamp(parseInt(el.value, 10) || 4, 2, 64); save(); return; }
      if (el.hasAttribute('data-srcpg')) { st.src.perGroup = UT.clamp(parseInt(el.value, 10) || 2, 1, 16); save(); return; }
      if (el.hasAttribute('data-srcfrom')) { st.src.from = UT.clamp(parseInt(el.value, 10) || 3, 1, 64); save(); return; }
      if (el.hasAttribute('data-srcto')) { st.src.to = UT.clamp(parseInt(el.value, 10) || 4, 1, 64); save(); return; }
      if (el.hasAttribute('data-srcpi')) { st.src.pi = UT.clamp(parseInt(el.value, 10) || 1, 0, 64); save(); return; }
      if (el.hasAttribute('data-idleon') || el.hasAttribute('data-idlefrom') || el.hasAttribute('data-idleto')) {
        // 局空（显式配置）：启用 → st.config.idleRanks={from,to}；停用 → 删除字段（= 永不紫）
        var idleOnEl = document.querySelector('[data-idleon]');
        if (idleOnEl && idleOnEl.checked) {
          var iFEl = document.querySelector('[data-idlefrom]'), iTEl = document.querySelector('[data-idleto]');
          var iF = UT.clamp(parseInt(iFEl && iFEl.value, 10) || 1, 1, 64);
          var iT = UT.clamp(parseInt(iTEl && iTEl.value, 10) || iF, iF, 64);
          st.config.idleRanks = { from: iF, to: iT };
        } else {
          delete st.config.idleRanks;
        }
        save(); render();
        return;
      }
      if (el.hasAttribute('data-rights-from') || el.hasAttribute('data-rights-n') || el.hasAttribute('data-rights-pg')) {
        // 可选额外权利：读回现值写 st.rights（全删 = 删除字段），并刷新预览席位标注
        var rBoxC = $('stRights');
        if (rBoxC) {
          var rListC = readRights(rBoxC);
          if (rListC.length) st.rights = rListC; else delete st.rights;
        }
        save(); render();
        return;
      }

      if (el.id === 'labDropOrder' && labDraft) {
        labDraft.dropOrder = el.value;
        labDraft.compareHTML = '';
        labRefresh();
        return;
      }

      if (el.hasAttribute('data-lab-on')) {
        if (!t || !st || Store.isViewer()) return;
        var labMode2 = st.type === 'rr' ? 'rrExtra' : 'entries';
        if (el.checked) {
          if ((parseInt(st.config.groups, 10) || 1) > 1) {
            toast('实验室自定义入口仅支持单组阶段，请先把本阶段小组数改为 1', false);
            render(); return;
          }
          var idxLab = t.stages.indexOf(st);
          if (t.stages.slice(idxLab + 1).some(function (s2) { return s2.status !== 'draft'; })) {
            toast('后续阶段已开赛，不能启用实验室自定义入口（会改变其参赛来源）', false);
            render(); return;
          }
          var prevLab = st.lab || 0, prevMode = st.config && st.config.labMode;
          var prevSeat = st.seatOrder ? st.seatOrder.slice() : null;
          st.lab = 1;
          st.config.labMode = labMode2;
          // 优先级4：启用实验室自动打破既有自定义排位；取消配置则还原
          if (prevSeat) { delete st.seatOrder; toast('已自动清除原「自定义对阵排位」（与实验室入口互斥）'); }
          labCancelCb = function () {
            st.lab = prevLab;
            if (prevMode == null) delete st.config.labMode; else st.config.labMode = prevMode;
            if (prevSeat) st.seatOrder = prevSeat;
            render();
          };
          save(); render();
          openLabConfigModal(t, st, labMode2);
        } else {
          var applyLabOff = function () {
            st.lab = 0;
            delete st.config.labMode; delete st.config.labEntries; delete st.config.labExtraPairs;
            st.status = 'draft'; st.matches = []; st.groups = null;
            try { Stage.start(t, st); save(); render(); toast('已恢复为标准' + Stage.typeName(st.type)); }
            catch (eLab) { toast('恢复失败：' + eLab.message, false); }
          };
          if (st.matches.some(function (mL) { return mL.status === 'done'; })) {
            confirmModal('关闭实验室自定义', '将清空本阶段现有比分并重建标准赛程，继续？', applyLabOff);
          } else applyLabOff();
        }
        return;
      }

      if (el.hasAttribute('data-fld')) {
        var fld = el.getAttribute('data-fld');        if (fld === 'name') { st.name = el.value.trim() || st.name; save(); render(); return; }
        if (fld === 'type') {
          st.type = el.value;
          if (st.lab === 1 && ['single', 'double', 'triple', 'quad', 'rr'].indexOf(st.type) < 0) {
            delete st.lab; delete st.config.labMode; delete st.config.labEntries; delete st.config.labExtraPairs;
            st.matches = [];
          }
          // 复活赛（阶段类型 kind='revive'）换赛制时保留复活池/外卡配置
          var rvKeep = st.kind === 'revive' ? {
            reviveSlots: (st.config && st.config.reviveSlots) || [],
            wildcard: (st.config && st.config.wildcard) || 2,
            targetSid: (st.config && st.config.targetSid) || ''
          } : {};
          st.config = Object.assign(Stage.defaultConfig(st.type), rvKeep);
          if (st.kind === 'revive') st.config.groups = 1;
          st.groups = null; st.matches = [];
          save(); render();
          return;
        }
        if (fld === 'bo') { st.bo = el.value.trim() || 'BO3'; save(); render(); return; }
        if (fld === 'kind') {
          var wantKind = el.value === 'final' ? 'final' : el.value === 'playin' ? 'playin'
            : el.value === 'revive' ? 'revive' : 'group';
          if (wantKind === st.kind) return;
          if (st.status !== 'draft') {
            toast('阶段类型请在生成赛程前（草稿阶段）修改，可先「重置赛程」', false);
            render();
            return;
          }
          var myIdx = t.stages.indexOf(st);
          if (wantKind === 'final' && myIdx < t.stages.length - 1) {
            toast('后面还有阶段：最终阶段必须是最后一个，不能把本阶段设为最终阶段', false);
            render();
            return;
          }
          if (wantKind === 'revive' && st.type === 'crossover') {
            toast('交叉淘汰赛是两阶段合一结构，不能同时设为复活赛阶段；请先切换赛制', false);
            render();
            return;
          }
          st.kind = wantKind;
          if (wantKind !== 'group' && st.lab === 1) {
            delete st.lab; delete st.config.labMode; delete st.config.labEntries; delete st.config.labExtraPairs;
            st.matches = [];
          }
          if (wantKind === 'final' || wantKind === 'revive') st.config.groups = 1;
          if (wantKind === 'revive') {
            st.config.reviveSlots = st.config.reviveSlots || [];
            st.config.wildcard = st.config.wildcard || 2;
            if (st.config.targetSid == null) st.config.targetSid = '';
            st.groups = null;
          }
          // 附加赛：默认用「名次范围」来源（第 K+1 ~ K+2 名）；切走时还原（块统一分配子阶段 src=null 跳过）
          if (st.src) {
            if (wantKind === 'playin' && st.src.mode !== 'rankRange' && st.src.mode !== 'manual') {
              st.src.mode = 'rankRange';
              if (!st.src.from) {
                var pv = myIdx > 0 ? t.stages[myIdx - 1] : null;
                var kb = pv && pv.src ? (parseInt(pv.src.perGroup, 10) || 2) : 2;
                st.src.from = kb + 1;
                st.src.to = kb + 2;
              }
            } else if (wantKind !== 'playin' && st.src.mode === 'rankRange') {
              st.src.mode = 'topN';
            }
          }
          save(); render();
          return;
        }
      }

      if (el.hasAttribute('data-kcond') || el.hasAttribute('data-kval')) {
        if (st && st.status === 'draft') {
          var kc = el.getAttribute('data-kcond');
          if (kc) {
            var on = FT.kingConds(st.config);
            st.config.kingConds = el.checked
              ? FT.kingOrder(st.config).filter(function (x) { return x === kc || on.indexOf(x) >= 0; })
              : on.filter(function (x) { return x !== kc; });
          } else {
            var kv = el.getAttribute('data-kval'), kn = UT.clamp(parseInt(el.value, 10) || 1, 1, 999);
            st.config[kv] = kn;
          }
          save(); render();
        }
        return;
      }

      if (el.hasAttribute('data-cfg')) {
        var key = el.getAttribute('data-cfg');
        var v = el.type === 'checkbox' ? el.checked
          : (el.type === 'number' ? (parseInt(el.value, 10) || 1) : el.value);
        if (key.indexOf('cross.') === 0) {
          // 交叉淘汰赛阶段结构（与各开关同口径：仅草稿可改）
          var ckX = key.slice(6);
          st.config.cross = st.config.cross || {};
          if (ckX === 'groups') {
            var gvX = UT.clamp(parseInt(el.value, 10) || 1, 1, 16);
            st.config.cross.groups = gvX;
            st.config.groups = gvX; // 整阶段分组 = 阶段一分组
            st.groups = null;
          } else if (ckX === 'cutK') {
            st.config.cross.cutK = UT.clamp(parseInt(el.value, 10) || 2, 1, 16);
          } else if (ckX === 'rrType') {
            st.config.cross.rrType = (el.value === 'swiss' || el.value === 'swissko') ? el.value : 'rr';
            st.groups = null; // 分组结构随主循环类型重算（swissko 分组放开，不再强制单池）
          } else if (ckX === 'elimType') {
            st.config.cross.elimType =
              (el.value === 'double' || el.value === 'triple' || el.value === 'quad' ||
                el.value === 'ladder') ? el.value : 'single';
          }
          st.manualOrder = null;
          save(); render();
          return;
        }
        if (key === 'seedPoolMode' || key === 'seedPoolAvoidR') {
          // 种子分区保护：两个下拉合成 st.config.seedPool 对象（避免同池回避时顺带按来源划池）
          var spOld = st.config.seedPool || {};
          var spMode = key === 'seedPoolMode' ? v : (spOld.mode || 'none');
          var spR = key === 'seedPoolAvoidR' ? (parseInt(v, 10) || 0)
            : (spOld.avoidSamePot ? (parseInt(spOld.avoidSamePot.rounds, 10) || 0) : 0);
          var spNew = { mode: spMode };
          if (spR > 0) spNew.avoidSamePot = { rounds: spR };
          if (spR > 1) {
            var spPot = seedPoolPotOf(t, st);
            if (spPot) spNew.pot = spPot;
          }
          st.config.seedPool = spNew;
          save(); render();
          return;
        }
        // 需求B：小组排位权仅草稿期（开赛前）可改；'diff' 落 config.groupPosMode，
        // 'same' = 默认口径 → 删键（配置与旧版逐字节一致）
        if (key === 'groupPosMode') {
          if (st.status !== 'draft') {
            toast('小组排位权请在开赛前（草稿阶段）修改，可先「重置赛程」', false);
            render();
            return;
          }
          if (v === 'diff') st.config.groupPosMode = 'diff';
          else delete st.config.groupPosMode;
          save(); render();
          return;
        }
        // earlyExit（0/1）与同分加赛（对象 {on,bo}）：特殊键，不走通用赋值
        if (key === 'earlyExit') { st.config.earlyExit = v ? 1 : 0; save(); return; }
        if (key === 'tiebreakOn' || key === 'tiebreakBo') {
          // V1.0.13.146：规则链已迁 tbChain——旧键若还是数组（链）先就地迁移，再写加赛对象，二者共存
          if (Array.isArray(st.config.tiebreak)) st.config.tbChain = FT.chainOf(st).slice();
          var curTb = st.config.tiebreak;
          var objTb = !!curTb && typeof curTb === 'object' && !Array.isArray(curTb);
          var onTb = objTb && curTb.on ? 1 : 0;
          var boTb = (objTb && parseInt(curTb.bo, 10)) || 3;
          if (key === 'tiebreakOn') onTb = v ? 1 : 0;
          else { var vbTb = parseInt(v, 10); boTb = (vbTb === 1 || vbTb === 3 || vbTb === 5 || vbTb === 7) ? vbTb : 3; }
          st.config.tiebreak = { on: onTb, bo: boTb };
          save(); render();
          return;
        }
        /* ---- 双轴落库（2026-12-16 用户定稿）：任一控件变更即把三键整体钉住 + 镜像旧键 ----
         * 避免新旧键混存导致 FT.*Axes 推导漂移（例如旧 advantage 残留 gfHandicap=2 被新
         * reset 轴误读）；旧键镜像（gfRule/grandReset/gfMode、lfRule、qfNRule）供旧显示、
         * 局内开关与旧测试读取，引擎一律以新键优先（FT.gfAxes/lfAxes/qfAxes）。 */
        var axKey = null;
        if (key === 'gfReset' || key === 'gfHandicap' || key === 'gfHandicapSeries') axKey = 'gf';
        else if (key === 'lfReset' || key === 'lfHandicap' || key === 'lfHandicapSeries') axKey = 'lf';
        else if (/^qf[123](Reset|Handicap|HandicapSeries)$/.test(key)) axKey = 'qf' + key.charAt(2);
        if (axKey) {
          var oldAx = axKey === 'gf' ? FT.gfAxes(st.config)
            : axKey === 'lf' ? FT.lfAxes(st.config) : FT.qfAxes(st.config, axKey.charAt(2));
          var nR = oldAx.reset, nH = oldAx.h, nS = oldAx.hs;
          if (/Reset$/.test(key)) nR = (v === '1' || v === 1 || v === true) ? 1 : 0;
          else if (/HandicapSeries$/.test(key)) nS = v ? 1 : 0;
          else {
            var hvN = parseInt(v, 10);
            nH = (hvN === 0 || hvN === 1 || hvN === 2 || hvN === 3) ? hvN : 1; // 非法回落 1（同旧口径）
          }
          var pfx = axKey === 'gf' ? 'gf' : axKey === 'lf' ? 'lf' : axKey;
          st.config[pfx + 'Reset'] = nR;
          st.config[pfx + 'Handicap'] = nH;
          st.config[pfx + 'HandicapSeries'] = nS;
          if (axKey === 'gf') {
            st.config.gfRule = nR ? 'reset' : (nH >= 1 ? 'advantage' : 'single');
            st.config.grandReset = nR === 1;
            st.config.gfMode = nR === 1 ? 'series' : 'single';
          } else if (axKey === 'lf') {
            st.config.lfRule = nR ? 'life' : (nH >= 1 ? 'advantage' : 'single');
          } else {
            st.config[pfx + 'Rule'] = nR ? 'life' : (nH >= 1 ? 'advantage' : 'none');
          }
          save(); render();
          return;
        }
        st.config[key] = v;
        if (key === 'gfRule') {
          // 总决赛规则 → 镜像旧字段（grandReset/gfMode 供旧显示与局内开关读取，gfRule 为准）
          var gfr = (v === 'single' || v === 'advantage') ? 'single' : 'reset';
          st.config.grandReset = gfr === 'reset';
          st.config.gfMode = gfr === 'reset' ? 'series' : 'single';
        }
        if (key === 'lbSplit') st.config.lbSplit = (v === '0' || v === 0) ? 0 : 1; // 0/1 数字化
        if (key === 'ladderDouble') st.config.ladderDouble = (v === '1' || v === 1) ? 1 : 0; // 0/1 数字化
        if (key === 'gfHandicap') {
          var ghv = parseInt(v, 10);
          st.config.gfHandicap = (ghv === 2 || ghv === 3) ? ghv : 1; // 让分大分 1/2/3（默认1）
        }
        if (key === 'gfCancelReset') st.config.gfCancelReset = v ? 1 : 0; // 抵消重赛数（三败）
        if (key === 'lfRule') st.config.lfRule = (v === 'single' || v === 'advantage') ? v : 'life'; // 败决规则（仅三败）
        if (key === 'lfHandicap') {
          var lhv = parseInt(v, 10);
          st.config.lfHandicap = (lhv === 1 || lhv === 2 || lhv === 3) ? lhv : 1; // 败决让分大分 1/2/3（默认1）
        }
        if (key === 'qf1Rule' || key === 'qf2Rule' || key === 'qf3Rule') {
          st.config[key] = (v === 'life' || v === 'advantage') ? v : 'none'; // 四败三主体特权：非法回落无特权
        }
        if (key === 'qf1Handicap' || key === 'qf2Handicap' || key === 'qf3Handicap') {
          var qhv = parseInt(v, 10);
          st.config[key] = (qhv === 2 || qhv === 3) ? qhv : 1; // 让分大分 1/2/3（默认1，同 gfHandicap 口径）
        }
        if (key === 'groups') st.groups = null;
        if (key === 'kingLB') st.config.kingLB = (v === '1' || v === 1 || v === true) ? 1 : 0;
        if (key === 'kingLBMode') st.config.kingLBMode = v === 'seed' ? 'seed' : 'fifo';
        if (key === 'winPts') {
          var wp = parseInt(v, 10);
          st.config.winPts = isNaN(wp) ? 1 : wp; // 允许 0（该口径不计分）
        }
        if (key === 'drawPts') st.config.drawPts = parseFloat(v);
        if (key === 'byePts') st.config.byePts = parseFloat(v);
        if (key === 'mapWinPts') st.config.mapWinPts = parseFloat(v);
        if (key === 'mapDrawPts') st.config.mapDrawPts = parseFloat(v);
        if (key === 'rounds') st.config.rounds = parseInt(v, 10) || 1;
        if (key === 'oppMode') st.config.oppMode = FT.OPP_MODES[v] ? v : FT.OPP_MODE_DEF;
        if (key === 'needWins' || key === 'needLosses') {
          // 特殊瑞士轮：轮数自动 = 几胜 + 几败 − 1（只读展示，引擎同口径）
          st.config.rounds = (parseInt(st.config.needWins, 10) || 3) + (parseInt(st.config.needLosses, 10) || 3) - 1;
        }
        if (key === 'rankBy') st.manualOrder = null;
        save();
        if (key === 'gfRule' || key === 'lfRule' || key === 'qf1Rule' || key === 'qf2Rule' || key === 'qf3Rule' || key === 'groups' || key === 'startMode' || key === 'lbSplit' || key === 'ladderDouble' || key === 'byeFrom' || key === 'mapPtsMode' ||
          key === 'playin' || key === 'reseed' || key === 'splitHalves' || // 三赛制开关：k 输入显隐/回显随开关联动（agent-71）
          key === 'winPts' || key === 'drawPts' || key === 'mapWinPts' || key === 'mapDrawPts' || key === 'byePts' ||
          key === 'rankBy' || key === 'tiebreak' || key === 'oppMode' || key === 'needWins' || key === 'needLosses' ||
          key === 'kingLB' || key === 'kingLBMode') {
          render(); // 积分规则/入场方式/排名依据变更 → 备注与预览实时刷新（rankBy/tiebreak 影响积分列与直接对话，V1.0.0.52）
        }
        return;
      }

      if (el.hasAttribute('data-assign')) {
        var tid = el.getAttribute('data-assign');
        var gi = parseInt(el.value, 10) || 0;
        var groups = st.groups || [];
        groups.forEach(function (g) {
          var i = g.indexOf(tid);
          if (i >= 0) g.splice(i, 1);
        });
        if (!groups[gi]) groups[gi] = [];
        groups[gi].push(tid);
        save(); render();
        return;
      }
    } catch (err) {
      toast(err.message || String(err), false);
    }
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      if (!$('modalMask').hidden) { closeModal(); return; }
      if (sideOpen) { sideOpen = false; applySideState(); return; }
      if (showStageCfg) { showStageCfg = false; render(); return; }
      return;
    }
    if (e.key === 'Enter') {
      if (!$('modalMask').hidden && e.target.tagName === 'INPUT') {
        e.preventDefault();
        $('modalOk').click();
        return;
      }
      if (e.target && e.target.id === 'teamNameIn') {
        e.preventDefault();
        var btn = document.querySelector('[data-act="team-add"]');
        if (btn) btn.click();
      }
    }
    // 页面级快捷键（无弹窗、不在输入控件时生效；与快速录分同源，不冲突）
    if (!$('modalMask').hidden) return;
    var tg = e.target || {}, tag = tg.tagName || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tg.isContentEditable) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
      var ub = document.querySelector('[data-act="undo-score"]');
      if (ub) { e.preventDefault(); ub.click(); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
      e.preventDefault(); openKeysModal(); return;
    }
    if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      if (CS && (!(Store.isViewer && Store.isViewer()) || (Store.isRecorder && Store.isRecorder()))) {
        var nx = null;
        (CS.matches || []).forEach(function (m) { if (!nx && m.status === 'ready') nx = m; });
        if (nx) openScore(nx.id); else toast('当前阶段暂无待录比赛', false);
      }
    }
  }

  function safeName(n) { return String(n).replace(/[\\/:*?"<>|]/g, '_'); }

  /* ================= 赛事共享（只读快照：局域网本机服务 / 跨网络加密链接） ================= */
  var shareStatus = 'starting';
  function shareMsg(s) {
    if (s === 'online') return '已连接 · 观众实时同步中';
    if (s === 'reconnecting') return '正在重连…';
    if (s === 'offline') return '连接中断，正在重试…';
    if (s === 'tooLarge') return '赛事数据超过跨网单条上限（约 700KB），请改用局域网共享';
    return '正在启动…';
  }
  function shareModalHTML() {
    var active = LiveShare.active();
    var info = LiveShare.info();
    var url = active ? LiveShare.viewerUrl(info.mode, info.code) : '';
    var ci = (LiveShare.collabInfo && LiveShare.collabInfo()) || { on: false };
    var recN = Object.keys(ci.recorders || {}).length, lockN = Object.keys(ci.locks || {}).length;
    var collabHTML = !active ? '' : (ci.on ?
      '<div class="share-result" style="margin-top:12px">' +
      '<div><b>协作录分已开启</b> · 协作码 <b>' + esc(ci.recCode) + '</b>' +
      ' · 在线录分员 ' + recN + ' 人 · 锁定场次 ' + lockN + ' 场</div>' +
      '<div class="hint">把下方链接发给录分员即可同时录分；录分员只能改比分，场次锁防冲突，每笔操作留日志可一键回滚。重置协作码会立即踢出全部录分员。</div>' +
      '<input class="inp" id="collabUrlIn" readonly value="' + esc(ci.recorderUrl || '') + '" style="width:100%;margin-top:8px">' +
      '<div class="row wrap" style="margin-top:10px">' +
      '<button class="btn primary" data-act="live-collab-copy">复制录分员链接</button>' +
      '<button class="btn ghost" data-act="live-collab-log">' + UT.ic('clipboard') + ' 操作日志 / 回滚</button>' +
      '<button class="btn ghost" data-act="live-collab-reset">' + UT.ic('refresh') + ' 重置协作码</button>' +
      '<button class="btn ghost danger" data-act="live-collab-close">关闭协作录分</button></div></div>'
      : '<div class="row wrap" style="margin-top:10px">' +
      '<button class="btn ghost" data-act="live-collab-open">' + UT.ic('pencil') + ' 开启协作录分（多台设备同时录分）</button></div>' +
      '<p class="hint">开启后房主生成独立协作码授权录分员；局域网与跨网均支持，录入仍由房主权威写入，带场次锁与操作日志。</p>');
    return '<p class="hint">观众只能查看赛程、积分榜、对阵图与导出图片，<b>无法录分或修改任何设置</b>。' +
      '共享码即访问凭证，停止共享后链接失效。房主需保持本页打开，赛事变化会实时同步给观众。</p>' +
      (active ? '<div class="share-result">' +
        '<div>共享方式：<b>' + (info.mode === 'lan' ? '仅局域网' : '跨网络（加密）') + '</b> · 共享码 <b>' + esc(info.code) + '</b></div>' +
        '<div class="hint" id="shareResultMsg">' + esc(shareMsg(shareStatus)) + '</div>' +
        '<input class="inp" id="shareUrlIn" readonly value="' + esc(url) + '" style="width:100%;margin-top:8px">' +
        '<div class="row wrap" style="margin-top:10px">' +
        '<button class="btn primary" data-act="live-share-copy">复制只读链接</button>' +
        '<button class="btn ghost danger" data-act="live-share-stop">停止共享</button>' +
        '<button class="btn ghost" data-act="bug-open" title="生成诊断进程包，反馈 bug 给作者">' + UT.ic('flag') + ' 显示分享进程（反馈bug）</button></div></div>' + collabHTML
        : '<div class="frow"><span class="flabel">共享方式</span><div class="fvalue">' +
        '<select class="sel" id="shareMode">' +
        '<option value="lan">仅局域网（本机服务，不出公网）</option>' +
        '<option value="net">跨网络（加密链接，房主需在线）</option>' +
        '</select></div></div>' +
        '<p class="hint">局域网：<b>每个用户都能自己开</b>——先下载启动包、解压后双击「启动局域网共享.bat」，' +
        '同一网络下任意设备打开链接即可观看；数据不出本机所在网络。' +
        '跨网络：沿用斗地主同款公共加密中转，链接含共享码，拿到即可观看（房主需在线）。</p>' +
        '<div class="row wrap" style="margin-top:14px">' +
        '<button class="btn ghost" data-act="live-share-dl">' + UT.ic('arrowDown') + ' 下载局域网启动包</button>' +
        '<button class="btn primary" data-act="live-share-start">生成共享码并开始</button>' +
        '<button class="btn ghost" data-act="bug-open" title="生成诊断进程包，反馈 bug 给作者">' + UT.ic('flag') + ' 显示分享进程（反馈bug）</button></div>');
  }
  function openLiveShareModal() {
    if (!CT) return;
    openModal('' + UT.ic('broadcast') + ' 共享赛事 · ' + esc(CT.name), shareModalHTML(), null, '完成');
  }
  function startLiveShare(mode) {
    if (!CT || LiveShare.active()) return;
    var code = LiveShare.genCode();
    shareStatus = 'starting';
    LiveShare.hostStart(mode, code, CT.id, function () { return Store.raw(); }, function (s) {
      shareStatus = s;
      var el = document.getElementById('shareStatusTxt');
      if (el) el.textContent = shareMsg(s);
      var el2 = document.getElementById('shareResultMsg');
      if (el2) el2.textContent = shareMsg(s);
    }).then(function () {
      render(); openLiveShareModal();
      toast('共享已开启（' + (mode === 'lan' ? '仅局域网' : '跨网络加密') + '）');
    }).catch(function (err) {
      toast('共享开启失败：' + ((err && err.message) || err), false);
    });
  }
  function stopLiveShare() {
    LiveShare.hostStop().then(function () { render(); toast('已停止共享'); });
  }

  /* 协作录分：房主端唯一写入口（录分员仅发指令，不碰本机库） */
  function handleCollabCmd(m, actor, name) {
    var info = LiveShare.info();
    if (!info || info.role !== 'host' || info.tId !== m.tId) return { err: '赛事不匹配' };
    var db = Store.raw();
    if ((db.rev || 0) !== Number(m.baseRev)) return { err: 'stale' };
    var t = Store.get(m.tId);
    var st = t && (t.stages || []).find(function (x) { return x.id === m.stId; });
    if (!st) return { err: '阶段不存在' };
    if (st.sealed) return { err: '该阶段已封存' };
    var mm = FT.findMatch(st, m.mid);
    if (!mm || (mm.status !== 'ready' && mm.status !== 'done')) return { err: '场次不可录分' };
    var nameOfT = function (tid) {
      var x = (t.teams || []).find(function (z) { return z.id === tid; });
      return x ? x.name : '待定';
    };
    var label = nameOfT(mm.s1.tid) + ' vs ' + nameOfT(mm.s2.tid);
    var before = JSON.stringify(t);
    try {
      if (Array.isArray(m.maps) && m.maps.length) {
        if (mm.handicap) {
          var okM = m.maps.every(function (p) { return /^\d+$/.test(String(p[0])) && /^\d+$/.test(String(p[1])); });
          if (!okM) throw new Error('每盘比分必须是非负整数');
          var mwA = 0, mwB = 0;
          m.maps.forEach(function (p) {
            var a = parseInt(p[0], 10) || 0, b = parseInt(p[1], 10) || 0;
            if (a > b) mwA++; else if (b > a) mwB++;
          });
          Stage.submit(t, st, m.mid, String(mwA + mm.handicap), String(mwB));
          mm.maps = m.maps.map(function (p) { return [parseInt(p[0], 10), parseInt(p[1], 10)]; });
        } else Stage.submitMaps(t, st, m.mid, m.maps);
      } else Stage.submit(t, st, m.mid, String(m.sa), String(m.sb));
      LiveShare.oplogAdd({
        ts: Date.now(), actor: name || '录分员', actorId: actor,
        tId: t.id, stId: st.id, mid: m.mid, label: label,
        score: (mm.sa != null ? mm.sa : '?') + ':' + (mm.sb != null ? mm.sb : '?'),
        before: before
      });
      save(); render(); LiveShare.pushNow();
      return { ok: true };
    } catch (e) { return { err: (e && e.message) || String(e) }; }
  }
  function openCollabLogModal() {
    var ci = LiveShare.collabInfo(), ops = LiveShare.oplog();
    var recs = ci.recorders || {}, locks = ci.locks || {};
    var recHTML = Object.keys(recs).map(function (k) { return esc(recs[k].name); }).join('、') || '无';
    var lockHTML = Object.keys(locks).map(function (mid) {
      return '<div class="row" style="justify-content:space-between;align-items:center">' +
        '<span class="hint">场次 ' + esc(mid) + ' · ' + esc(locks[mid].name) + '</span>' +
        '<button class="btn-mini" data-act="collab-unlock" data-mid="' + esc(mid) + '">强制解锁</button></div>';
    }).join('') || '<div class="hint">当前无锁定场次</div>';
    var opsHTML = ops.slice().reverse().map(function (op, i0) {
      var idx = ops.length - 1 - i0;
      return '<div class="row" style="justify-content:space-between;align-items:center">' +
        '<span class="hint">' + esc(new Date(op.ts).toLocaleTimeString()) + ' · ' + esc(op.actor) +
        ' · ' + esc(op.label) + ' <b>' + esc(op.score || '') + '</b></span>' +
        '<button class="btn-mini" data-act="collab-rollback" data-idx="' + idx + '">回滚到此步之前</button></div>';
    }).join('') || '<div class="hint">暂无录分日志</div>';
    openModal('' + UT.ic('clipboard') + ' 协作录分日志',
      '<h4>在线录分员</h4><div class="hint">' + recHTML + '</div>' +
      '<h4 style="margin-top:12px">场次锁</h4>' + lockHTML +
      '<h4 style="margin-top:12px">操作日志（' + ops.length + ' 笔，最多留 40 笔）</h4>' + opsHTML,
      null, '关闭');
  }

  /* ================= 二级菜单扩展工具（不占主界面） ================= */
  function openBatchModal(t, st) {
    var ready = (st.matches || []).filter(function (m) { return m.status === 'ready'; });
    var nameOf = function (tid) { var x = t.teams.find(function (z) { return z.id === tid; }); return x ? x.name : ''; };
    var list = ready.slice(0, 12).map(function (m, i) {
      return '<div class="hint" style="line-height:1.7">' + (i + 1) + '. ' + esc(nameOf(m.s1.tid)) + ' vs ' + esc(nameOf(m.s2.tid)) + '</div>';
    }).join('');
    var body = '<p class="hint">每行一场，支持 <b>3:1</b>（按下方待录顺序）或 <b>队名 3:1 队名</b>，也支持 CSV / 表格粘贴。仅录大分，不允许平局。</p>' +
      '<textarea class="inp" id="batchIn" rows="7" style="width:100%;font-family:monospace" placeholder="3:1&#10;2:3&#10;或：苍穹队 3:1 星河队"></textarea>' +
      '<div id="batchPrev" class="hint" style="margin-top:8px;white-space:pre-wrap"></div>' +
      '<details style="margin-top:8px"><summary class="hint">查看当前待录顺序（' + ready.length + ' 场）</summary>' + list + '</details>';
    openModal('' + UT.ic('download') + ' 批量表格录分', body, function () {
      var pv = Extras.parseBatchScores($('batchIn').value, ready, nameOf);
      if (!pv.okCount) { toast('没有可录入的有效行', false); return false; }
      var ok = 0, err = '';
      pv.rows.forEach(function (r) {
        if (!r.ok) return;
        try { Stage.submit(t, st, r.mid, r.sa, r.sb); ok++; }
        catch (e) { err = e.message; }
      });
      if (ok) { save(); render(); }
      toast('已录入 ' + ok + ' 场' + (pv.errCount ? '，跳过 ' + pv.errCount + ' 行格式错误' : '') + (err ? '（' + err + '）' : ''), !ok);
    }, '批量录入');
    var inp = $('batchIn');
    if (inp) inp.addEventListener('input', function () {
      var pv = Extras.parseBatchScores(inp.value, ready, nameOf);
      var el = $('batchPrev');
      if (el) el.textContent = pv.rows.length ? ('解析：' + pv.okCount + ' 行可录，' + pv.errCount + ' 行有问题\n' +
        pv.rows.slice(0, 8).map(function (r) {
          return (r.ok ? '✓ ' : '✗ ') + r.line + (r.ok ? ' → ' + r.label + ' ' + r.sa + ':' + r.sb : ' · ' + r.err);
        }).join('\n')) : '';
    });
  }

  function guessChampionTid(t, st) {
    var fin = null;
    if (st && st.kind === 'final' && st.status === 'done') fin = st;
    if (!fin) (t.stages || []).forEach(function (s0) { if (s0.kind === 'final' && s0.status === 'done') fin = s0; });
    if (!fin) return null;
    try { var pl = FT.placements(fin); return pl && pl.length ? pl[0] : null; } catch (e) { return null; }
  }
  function guessStatsFor(t, st) {
    var champTid = guessChampionTid(t, st);
    return { stat: Extras.guessStats(st.matches, (typeof LiveShare !== 'undefined' ? LiveShare.guesses() : []), { championTid: champTid }), champTid: champTid };
  }
  function guessPosterNode(name, row, champName) {
    var div = document.createElement('div');
    div.className = 'guess-poster';
    div.style.cssText = 'width:520px;padding:28px;border-radius:16px;color:#dfe7f7;background:linear-gradient(135deg,#141d33,#101728);border:1px solid #2f3f63;font-family:"MiSans","PingFang SC","Microsoft YaHei",sans-serif;box-sizing:border-box';
    div.innerHTML = '<div style="font-size:12px;color:#f99e1a;letter-spacing:.18em">FAN GUESS CARD</div>' +
      '<div style="font-size:24px;font-weight:700;margin:8px 0 4px">' + esc(name) + ' 的竞猜成绩</div>' +
      '<div style="font-size:13px;color:#8b98b8">' + esc((CT && CT.name) || '') + '</div>' +
      '<div style="display:flex;gap:12px;margin-top:20px">' +
      '<div style="flex:1;background:#1b2642;border-radius:12px;padding:14px;text-align:center"><div style="font-size:28px;font-weight:800;color:#ffd479">' + row.points + '</div><div style="font-size:12px;color:#8b98b8">总积分</div></div>' +
      '<div style="flex:1;background:#1b2642;border-radius:12px;padding:14px;text-align:center"><div style="font-size:28px;font-weight:800">' + row.correct + '/' + row.total + '</div><div style="font-size:12px;color:#8b98b8">已结算命中</div></div>' +
      '<div style="flex:1;background:#1b2642;border-radius:12px;padding:14px;text-align:center"><div style="font-size:24px;font-weight:800;color:' + (row.champHit ? '#39c07c' : '#dfe7f7') + '">' + (row.champHit ? '+5' : (row.champPick ? '待定' : '—')) + '</div><div style="font-size:12px;color:#8b98b8">冠军预测</div></div></div>' +
      '<div style="margin-top:16px;font-size:13px;color:#8b98b8">冠军预测：' + esc(champName || '未预测') + ' · 命中场次积分 + 冠军命中 +5</div>' +
      '<div style="margin-top:10px;font-size:11px;color:#46597f">赛事模拟器 · 观众竞猜</div>';
    return div;
  }
  function openGuessModal(t, st) {
    var isViewer = Store.isViewer && Store.isViewer();
    var nameKey = 'ow-tournament-guess-name';
    var myName = '';
    try { myName = localStorage.getItem(nameKey) || ''; } catch (e) {}
    if (!myName) myName = '观众' + String(Math.floor(Math.random() * 9000) + 1000);
    var nameOf = function (tid) { var x = t.teams.find(function (z) { return z.id === tid; }); return x ? x.name : ''; };
    var gs = typeof LiveShare !== 'undefined' ? LiveShare.guesses() : [];
    var gst = guessStatsFor(t, st), stat = gst.stat;
    var ms = (st.matches || []).filter(function (m) { return m.s1 && m.s2 && m.s1.tid && m.s2.tid; });
    var picksHtml = ms.slice(0, 30).map(function (m, i) {
      var done = m.status === 'done';
      var op = '<option value="">不猜</option>' +
        '<option value="' + m.s1.tid + '">' + esc(nameOf(m.s1.tid)) + '</option>' +
        '<option value="' + m.s2.tid + '">' + esc(nameOf(m.s2.tid)) + '</option>';
      return '<div class="frow"><span class="flabel">' + (i + 1) + '. ' + esc(nameOf(m.s1.tid)) + ' vs ' + esc(nameOf(m.s2.tid)) + '</span>' +
        '<div class="fvalue"><select class="sel" data-guess="' + m.id + '"' + (done ? ' disabled' : '') + '>' + op + '</select>' +
        (done ? '<span class="hint-inline">已结束，胜者 ' + esc(nameOf(m.sa > m.sb ? m.s1.tid : m.s2.tid)) + '</span>' : '') + '</div></div>';
    }).join('');
    var champHtml = '<option value="">不猜</option>' + t.teams.map(function (tm) {
      return '<option value="' + tm.id + '">' + esc(tm.name) + '</option>';
    }).join('');

    // 竞猜积分榜（命中场次 + 冠军命中加分）
    var board = stat.hits.slice(0, 10).map(function (h, i) {
      return '<tr><td>' + (i + 1) + '</td><td class="l">' + esc(h.name) + '</td><td><b>' + h.points + '</b></td><td>' + h.correct + '/' + h.total + '</td><td>' +
        (h.champHit ? '✓ +5' : (h.champPick ? '待定' : '—')) + '</td></tr>';
    }).join('');
    var boardHtml = '<section class="subpanel guess-sec"><h4>观众积分榜 <span class="dim">' + stat.total + ' 份预测' +
      (gst.champTid ? ' · 冠军已决出（命中 +5）' : ' · 冠军未决出（冠军预测待结算）') + '</span></h4>' +
      (board ? '<table class="stand guess-board"><thead><tr><th>#</th><th class="l">昵称</th><th>积分</th><th>命中</th><th>冠军</th></tr></thead><tbody>' + board + '</tbody></table>'
        : '<p class="hint">还没有观众提交预测。</p>') + '</section>';

    // 冠军支持率
    var champKeys = Object.keys(stat.champ).sort(function (a, b) { return stat.champ[b] - stat.champ[a]; }).slice(0, 5);
    var champBar = champKeys.length ? '<div class="guess-bars">' + champKeys.map(function (tid) {
      var cnt = stat.champ[tid], pct = stat.total ? Math.round(100 * cnt / stat.total) : 0;
      return '<div class="guess-bar-row"><span class="guess-bar-lab">' + esc(nameOf(tid) || '未知') + '</span>' +
        '<span class="guess-bar-track"><i style="width:' + Math.max(3, pct) + '%"></i></span>' +
        '<span class="guess-bar-val">' + cnt + ' 票 · ' + pct + '%</span></div>';
    }).join('') + '</div>' : '<p class="hint">暂无冠军预测。</p>';

    // 待赛场次观众支持度（前 4 场有预测的）
    var hotRows = [];
    ms.forEach(function (m) {
      if (m.status === 'done') return;
      var cnt = stat.counts[m.id] || {};
      var c1 = cnt[m.s1.tid] || 0, c2 = cnt[m.s2.tid] || 0;
      if (hotRows.length < 4 && (c1 || c2)) {
        var tot = c1 + c2, p1 = tot ? Math.round(100 * c1 / tot) : 50;
        hotRows.push('<div class="guess-hot"><div class="guess-hot-t"><span>' + esc(nameOf(m.s1.tid)) + '</span><span class="dim">' + (m.status === 'ready' ? '待录' : '待定') + '</span><span>' + esc(nameOf(m.s2.tid)) + '</span></div>' +
          '<div class="guess-bar-track"><i style="width:' + Math.max(3, p1) + '%"></i></div>' +
          '<div class="guess-hot-v dim">' + esc(nameOf(m.s1.tid)) + ' ' + c1 + ' 票 · ' + esc(nameOf(m.s2.tid)) + ' ' + c2 + ' 票</div></div>');
      }
    });
    var hotHtml = hotRows.length ? '<section class="subpanel guess-sec"><h4>待场观众预测</h4>' + hotRows.join('') + '</section>' : '';

    var body = '<section class="subpanel guess-sec" style="margin-top:0;border-top:0;padding-top:0"><h4>冠军支持率</h4>' + champBar + '</section>' +
      hotHtml + boardHtml +
      '<section class="subpanel guess-sec"><h4>我要竞猜 <span class="dim">每场胜负 + 总冠军（冠军命中 +5 分）</span></h4>' +
      '<p class="hint" style="margin-top:0">竞猜仅走共享通道，不写入赛事数据。' + (isViewer ? '填好后提交给房主汇总；成绩随比赛结算自动更新。' : '房主端可查看汇总；把共享链接发给观众即可收集预测。') + '</p>' +
      '<div class="frow"><span class="flabel">昵称</span><div class="fvalue"><input class="inp" id="guessName" value="' + esc(myName) + '" maxlength="20"></div></div>' +
      '<div class="frow"><span class="flabel">冠军预测</span><div class="fvalue"><select class="sel" id="guessChamp">' + champHtml + '</select></div></div>' +
      picksHtml +
      '<div class="addbar" style="margin-top:8px"><button class="btn ghost" data-act="guess-poster">' + UT.ic('image') + ' 生成我的竞猜海报</button>' +
      '<span class="hint-inline">按当前填写的预测即时算分，可导出 PNG 分享</span><span id="guessPosterBox" style="display:none"></span></div>' +
      '</section>';
    openModal('' + UT.ic('sparkles') + ' 观众竞猜 · ' + esc(t.name), body, isViewer ? function (bd) {
      var picks = {};
      Array.prototype.forEach.call(bd.querySelectorAll('[data-guess]'), function (s) { if (s.value) picks[s.getAttribute('data-guess')] = s.value; });
      var cc = $('guessChamp'); if (cc && cc.value) picks.champion = cc.value;
      var nm = (($('guessName') && $('guessName').value) || myName).trim().slice(0, 20) || myName;
      try { localStorage.setItem(nameKey, nm); } catch (e) {}
      LiveShare.sendGuess({ id: UT.uid('g'), name: nm, picks: picks, ts: Date.now() }).then(function (ok) {
        toast(ok ? '预测已提交' : '提交失败，请确认共享仍在进行', ok);
      });
    } : null, isViewer ? '提交预测' : '关闭');
  }

  function openCompareModal() {
    var body = '<p class="hint">选择两份导出的 JSON（整库或单赛事均可），只读对比比分、队伍与阶段差异，不改动本机数据。</p>' +
      '<div class="frow"><span class="flabel">档案 A</span><div class="fvalue"><input type="file" id="cmpA" accept=".json"></div></div>' +
      '<div class="frow"><span class="flabel">档案 B</span><div class="fvalue"><input type="file" id="cmpB" accept=".json"></div></div>' +
      '<button class="btn primary" data-act="cmp-run">开始对比</button>' +
      '<pre id="cmpOut" class="hint" style="white-space:pre-wrap;max-height:46vh;overflow:auto;margin-top:10px"></pre>' +
      '<button class="btn ghost" data-act="cmp-copy" style="margin-top:8px">复制对比结果</button>';
    openModal('' + UT.ic('scale') + ' 双档案对比', body, null, '关闭');
  }

  function openPosterModal(t) {
    var fr = tourFinalRanks(t) || {};
    var ranks = t.teams.map(function (tm) { return { tid: tm.id, name: tm.name, rank: fr[tm.id] || 999 }; })
      .sort(function (a, b) { return a.rank - b.rank; }).slice(0, 3);
    var body = '<div id="posterWrap" style="max-width:100%;overflow:auto">' + Extras.posterHTML(t, { ranks: ranks }) + '</div>';
    openModal('' + UT.ic('image') + ' 赛事总结海报', body, function () {
      exportPNG($('posterNode'), safeName(t.name) + '-赛事海报.png');
    }, '导出 PNG', 'modal-poster');
  }

  /* ================= 分享进程（反馈 bug 诊断包） =================
   * 单赛事现场快照：赛事数据 + 所在路由/阶段 + 最近操作日志 + 全局设置 + 浏览器环境。
   * 严格剔除共享码/协作码等访问凭证；纯本地生成，可复制文本或下载 JSON。 */
  function cleanBugUrl(u) {
    try {
      var x = new URL(String(u || ''));
      x.search = ''; x.hash = '';
      return x.toString();
    } catch (e) { return String(u || '').replace(/([?&](?:share|rec)=)[^&]*/g, '$1***'); }
  }
  function buildBugReport() {
    var t = CT;
    if (!t) return null;
    var si = (typeof LiveShare !== 'undefined' && LiveShare.active) ? LiveShare.info() : {};
    var ci = (typeof LiveShare !== 'undefined' && LiveShare.collabInfo) ? LiveShare.collabInfo() : {};
    var ops = (typeof LiveShare !== 'undefined' && LiveShare.oplog) ? LiveShare.oplog() : [];
    var safeOps = ops.slice(-30).map(function (o) {
      return { ts: o.ts, actor: o.actor, label: o.label, score: o.score, mid: o.mid, stId: o.stId };
    });
    var db = Store.raw() || {};
    var tCopy = JSON.parse(JSON.stringify(t));
    var aliases = {};
    var allAliases = Store.aliases ? Store.aliases() : {};
    var tNames = (t.teams || []).map(function (x) { return x.name; });
    Object.keys(allAliases).forEach(function (k) {
      if (tNames.indexOf(k) >= 0 || tNames.indexOf(allAliases[k]) >= 0) aliases[k] = allAliases[k];
    });
    return {
      app: 'ow-tournament-bugreport', v: 1,
      createdAt: new Date().toISOString(),
      version: (typeof CHANGELOG !== 'undefined' && CHANGELOG[0] && CHANGELOG[0].v) || '',
      env: {
        ua: navigator.userAgent || '', lang: navigator.language || '',
        screen: (screen.width || 0) + 'x' + (screen.height || 0),
        viewport: (window.innerWidth || 0) + 'x' + (window.innerHeight || 0),
        dpr: window.devicePixelRatio || 1,
        url: cleanBugUrl(location.href), hash: location.hash || '',
        online: navigator.onLine !== false,
        mode: (Store.isRecorder && Store.isRecorder()) ? 'recorder' : (Store.isViewer() ? 'viewer' : 'local')
      },
      context: {
        tId: t.id, tName: t.name,
        stId: CS ? CS.id : '', stName: CS ? CS.name : '',
        stageType: CS ? CS.type : '', stageStatus: CS ? CS.status : '',
        stageCount: (t.stages || []).length,
        progress: CS ? FT.progress(CS) : null,
        modalOpen: !!(document.getElementById('modalMask') && !document.getElementById('modalMask').hidden),
        modalTitle: (document.getElementById('modalTitle') || {}).textContent || ''
      },
      share: {
        active: !!si.role, role: si.role || '', mode: si.mode || '',
        collabOn: !!ci.on, recorders: Object.keys(ci.recorders || {}).length,
        locks: Object.keys(ci.locks || {}).length
      },
      ops: safeOps,
      uiPrefs: JSON.parse(JSON.stringify(uiPrefs)),
      db: { v: 1, rev: db.rev || 0, tournaments: (function () { var o = {}; o[t.id] = tCopy; return o; })(), order: [t.id], aliases: aliases }
    };
  }
  function bugReportText() {
    var pkg = buildBugReport();
    return pkg ? JSON.stringify(pkg, null, 2) : '';
  }
  /* 新点子5：诊断包摘要显式还原实验室入口配置（便于复现自定义赛制 bug） */
  function bugLabHTML(pkg) {
    var ts = pkg && pkg.db && pkg.db.tournaments;
    if (!ts) return '';
    var ids = Object.keys(ts), tour = ts[ids[0]];
    if (!tour || !Array.isArray(tour.stages)) return '';
    var nmOf = function (tid) {
      var x = (tour.teams || []).find(function (z) { return z.id === tid; });
      return x ? x.name : '待定';
    };
    var out = [];
    tour.stages.forEach(function (s) {
      if (s.lab !== 1 || !s.config) return;
      var c = s.config;
      if (c.labMode === 'entries') {
        var ents = Object.keys(c.labEntries || {}).map(function (k) {
          return k + '=' + nmOf(c.labEntries[k]);
        }).join('、');
        out.push(s.name + '（' + Stage.typeName(s.type) + '）入口：' + ents +
          (c.labDropOrder ? ' · 掉落顺序 ' + c.labDropOrder : ''));
      } else if (c.labMode === 'rrExtra') {
        var ps = (c.labExtraPairs || []).map(function (p) {
          return nmOf(p.t1) + ' vs ' + nmOf(p.t2);
        }).join('、');
        out.push(s.name + '（相邻加轮）：' + ps);
      }
    });
    return out.length ? '<div>实验室配置：' + esc(out.join('；')) + '</div>' : '';
  }
  function openBugReportModal() {
    var pkg = buildBugReport();
    if (!pkg) { toast('请先打开一个赛事再生成诊断包', false); return; }
    var txt = JSON.stringify(pkg, null, 2);
    var kb = (txt.length / 1024).toFixed(1);
    var c = pkg.context, e = pkg.env;
    var body = '<p class="hint">生成当前赛事的「分享进程」诊断包，用于向作者反馈 bug：包含单赛事完整数据、所在页面/阶段、最近 ' +
      pkg.ops.length + ' 笔操作日志、全局界面设置与浏览器环境。<b>已自动剔除共享码/协作码等访问凭证</b>，不含本机其他赛事。' +
      '发送前请确认队名等赛事内容可对外分享。</p>' +
      '<div class="bug-sum" style="line-height:1.8;font-size:13px">' +
      '<div>版本：<b>' + esc(pkg.version || '未标注') + '</b> · 时间：' + esc(pkg.createdAt) + '</div>' +
      '<div>所在位置：' + esc(c.tName) + (c.stName ? ' / ' + esc(c.stName) : '') + ' · ' + esc(e.hash || '#/') + '</div>' +
      '<div>赛程进度：' + (c.progress ? (c.progress.done || 0) + '/' + (c.progress.total || 0) + ' 场' : '—') +
      ' · 运行模式：' + esc(e.mode) + ' · 日志：' + pkg.ops.length + ' 笔</div>' +
      '<div>环境：' + esc(e.screen) + ' / 视口 ' + esc(e.viewport) + ' · ' + esc(e.lang) +
      ' · ' + esc((e.ua || '').slice(0, 90)) + '</div>' +
      '<div>界面设置：主题 ' + esc(uiPrefs.theme) + ' · 背景 ' + esc(uiPrefs.bg) + ' · 玻璃 ' + esc(uiPrefs.glass) + '%</div>' +
      bugLabHTML(pkg) +
      '<div class="dim">包大小约 ' + kb + ' KB · 作者把文件拖入「导入」即可还原现场</div></div>' +
      '<div class="row wrap" style="margin-top:12px">' +
      '<button class="btn primary" data-act="bug-copy">' + UT.ic('clipboard') + ' 复制诊断文本</button>' +
      '<button class="btn ghost" data-act="bug-dl">' + UT.ic('download') + ' 下载 JSON</button></div>';
    openModal('' + UT.ic('flag') + ' 显示分享进程（反馈 bug）', body, null, '关闭');
    window.__bugReportText = txt;
  }
  function bugReportSummaryHTML(pkg) {
    var c = pkg.context || {}, e = pkg.env || {}, pr = c.progress || {};
    var ops = Array.isArray(pkg.ops) ? pkg.ops : [];
    var opsHTML = ops.length ? ops.slice(-12).reverse().map(function (o) {
      return '<div class="hint">' + esc(new Date(o.ts).toLocaleString()) + ' · ' + esc(o.actor || '') +
        ' · ' + esc(o.label || '') + ' <b>' + esc(o.score || '') + '</b></div>';
    }).join('') : '<div class="hint">无协作录分日志</div>';
    return '<p class="hint">已按诊断包还原赛事现场（其余本机赛事与设置未被覆盖，导入前已自动留档）。</p>' +
      '<div class="bug-sum" style="line-height:1.8;font-size:13px">' +
      '<div>诊断版本：<b>' + esc(pkg.version || '未标注') + '</b> · 生成于 ' + esc(pkg.createdAt) + '</div>' +
      '<div>现场位置：' + esc(c.tName || '') + (c.stName ? ' / ' + esc(c.stName) : '') +
      ' · ' + esc(e.hash || '#/') + ' · ' + (pr.total ? (pr.done || 0) + '/' + pr.total + ' 场' : '—') + '</div>' +
      '<div>环境：' + esc(e.screen || '') + ' / 视口 ' + esc(e.viewport || '') + ' · ' + esc(e.lang || '') +
      ' · ' + esc(e.ua || '').slice(0, 140) + '</div>' +
      '<div>模式：' + esc(e.mode || '') + ' · 共享：' + esc((pkg.share && pkg.share.active) ? pkg.share.mode : '未共享') +
      ' · 界面：主题 ' + esc((pkg.uiPrefs || {}).theme || '') + ' / 背景 ' + esc((pkg.uiPrefs || {}).bg || '') +
      '</div>' + bugLabHTML(pkg) + '</div><h4 style="margin-top:12px">最近操作日志（' + ops.length + ' 笔）</h4>' + opsHTML;
  }
  function importBugReport(txt) {
    var pkg;
    try { pkg = JSON.parse(txt); } catch (e) { toast('诊断包 JSON 解析失败：' + e.message, false); return false; }
    if (!pkg || pkg.app !== 'ow-tournament-bugreport' || !pkg.db || !pkg.db.tournaments) {
      toast('不是有效的诊断进程包', false); return false;
    }
    var ids = Object.keys(pkg.db.tournaments);
    if (ids.length !== 1) { toast('诊断包应只包含 1 个赛事', false); return false; }
    autoSnapshot('导入诊断包前自动留档');
    var d = JSON.parse(JSON.stringify(pkg.db));
    var srcT = d.tournaments[ids[0]];
    if (Store.list().some(function (x) { return x.name === srcT.name; })) srcT.name = srcT.name + ' · 诊断导入';
    var r = Store.importText(JSON.stringify({ app: 'ow-tournament', v: 1, db: d, uiPrefs: pkg.uiPrefs || null }), { dbMode: 'merge' });
    var imported = Store.list().find(function (x) { return x.name === srcT.name; });
    if (pkg.uiPrefs) loadUiPrefs();
    var id = imported ? imported.id : ids[0];
    var ctx = pkg.context || {};
    var sid = ctx.stId && imported && (imported.stages || []).some(function (s) { return s.id === ctx.stId; }) ? ctx.stId : '';
    location.hash = '#/t/' + id + (sid ? '/' + sid : '');
    render();
    openModal('' + UT.ic('flag') + ' 已导入诊断进程包', bugReportSummaryHTML(pkg), null, '关闭');
    toast('诊断包已导入并定位到现场' + (r && r.skipped ? '（同名赛事已另存副本）' : ''));
    return true;
  }

  /* ================= 赛制实验室：开放式入口槽位与小组加轮 ================= */
  var labDraft = null, labCancelCb = null;
  var LAB_TPL_KEY = 'ow-tournament-lab-tpls';
  function labTemplates() {
    try {
      var a = JSON.parse(localStorage.getItem(LAB_TPL_KEY) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function labSaveTemplate(t, st) {
    if (!labDraft) return;
    var tids = st.teamIds || [];
    var rec = {
      id: UT.uid('lt'), name: (st.name || '实验室') + ' · ' + tids.length + ' 队',
      mode: labDraft.mode, type: st.type, n: tids.length, ts: Date.now(),
      seeds: {}, dropOrder: labDraft.dropOrder || 'seq', pairs: []
    };
    Object.keys(labDraft.entries || {}).forEach(function (k) {
      var r = tids.indexOf(labDraft.entries[k]) + 1;
      if (r > 0) rec.seeds[k] = r;
    });
    (labDraft.pairs || []).forEach(function (p) {
      var a = tids.indexOf(p.t1) + 1, b = tids.indexOf(p.t2) + 1;
      if (a > 0 && b > 0) rec.pairs.push([a, b]);
    });
    var arr = labTemplates();
    if (arr.some(function (x) { return x.name === rec.name && x.mode === rec.mode && x.type === rec.type; })) {
      toast('同名同赛制的槽位模板已存在', false); return;
    }
    arr.push(rec);
    try { localStorage.setItem(LAB_TPL_KEY, JSON.stringify(arr.slice(-30))); } catch (e) {}
    toast('已保存槽位模板「' + rec.name + '」（按种子序号复用）');
  }
  function labApplyTemplate(tpl, t, st) {
    if (!labDraft || !tpl) return;
    var tids = st.teamIds || [];
    if (tpl.n !== tids.length) { toast('模板为 ' + tpl.n + ' 队，当前阶段为 ' + tids.length + ' 队，队数不一致', false); return; }
    if (tpl.mode !== labDraft.mode || tpl.type !== st.type) {
      toast('模板类型与当前阶段（' + Stage.typeName(st.type) + ' / ' + (labDraft.mode === 'entries' ? '入口' : '加轮') + '）不匹配', false);
      return;
    }
    labDraft.entries = {};
    Object.keys(tpl.seeds || {}).forEach(function (k) {
      var r = parseInt(tpl.seeds[k], 10);
      if (r >= 1 && r <= tids.length) labDraft.entries[k] = tids[r - 1];
    });
    labDraft.pairs = (tpl.pairs || []).map(function (p) {
      return { t1: tids[p[0] - 1], t2: tids[p[1] - 1] };
    }).filter(function (p) { return p.t1 && p.t2; });
    labDraft.dropOrder = tpl.dropOrder || 'seq';
    labDraft.auditHTML = ''; labDraft.compareHTML = '';
    labRefresh();
    toast('已套用槽位模板「' + tpl.name + '」');
  }
  function cloneLabTournament(t) {
    var nt = Store.importText(Store.exportOne(t)); // 复用单赛事导出/导入 → 新 id、完整队伍与阶段
    nt.name = (t.name || '未命名赛事') + ' · 实验室';
    nt.lab = 1; nt.labFrom = t.id; nt.createdAt = Date.now();
    Store.touch(nt);
    return nt;
  }
  function openLabEntryModal(t) {
    if (!t || Store.isViewer()) return;
    var body = '<p class="hint">选一种开放式自定义，系统会<b>先自动克隆一份当前赛事</b>；克隆件按普通正式赛事对待（可录分、进首页与生涯/赛季积分榜），仅带「实验室」标记，出问题可用本地快照回退。</p>' +
      labNoteHTML() +
      '<div class="lab-cards">' +
      '<button class="btn ghost lab-card" data-act="lab-clone" data-mode="entries">' +
      '<b>淘汰赛 · 拖拽入口槽位</b><span class="dim">单/双/三/四败阶段设置中也可开启；6 队 3+3 常规，或指定队伍在胜者组决赛/败者组决赛等待，拖槽自由编排</span></button>' +
      '<button class="btn ghost lab-card" data-act="lab-clone" data-mode="rrExtra">' +
      '<b>小组赛 · 相邻种子加轮</b><span class="dim">单循环基础上只允许基础名次相邻种子（1v2、2v3…）深度加赛，照常计入积分榜</span></button></div>';
    openModal('' + UT.ic('dice') + ' 赛制实验室 · ' + esc(t.name), body, null, '关闭');
  }
  function startLabClone(t, mode) {
    var nt = cloneLabTournament(t);
    var ns = (nt.stages || []).find(function (s) { return s.status === 'draft'; });
    if (!ns) {
      ns = {
        id: UT.uid('s'), name: mode === 'entries' ? '实验室双败（自定义入口）' : '实验室小组赛（指定加轮）',
        type: mode === 'entries' ? 'double' : 'rr', bo: 3,
        config: { groups: 1, labMode: mode },
        src: { mode: 'all' }, teamIds: nt.teams.map(function (x) { return x.id; }),
        groups: null, matches: [], status: 'draft', lab: 1, createdAt: Date.now()
      };
      nt.stages.push(ns);
      Store.touch(nt);
    } else {
      ns.type = mode === 'entries' ? 'double' : 'rr';
      ns.config = Object.assign(ns.config || {}, { groups: 1, labMode: mode });
    }
    location.hash = '#/t/' + nt.id + '/' + ns.id;
    render();
    openLabConfigModal(nt, ns, mode);
    toast('已克隆为实验室赛事「' + nt.name + '」（按正式赛事计分与统计）');
  }
  function labTeamName(t, tid) {
    var x = (t.teams || []).find(function (z) { return z.id === tid; });
    return x ? x.name : '待定';
  }
  /* 新点子2：等待位 / 掉落泳道图（只读，拖槽时即时更新） */
  function labLaneHTML(t, st, E, dropOrder) {
    if (st.type !== 'double') return '';
    var nm = function (tid) { return tid ? esc(labTeamName(t, tid)) : '<span class="dim">自动/轮空</span>'; };
    var ordText = dropOrder === 'rev' ? '逆序（首轮第2场败者先补）'
      : dropOrder === 'seed' ? '按种子（种子靠前者先补）' : '顺位（按首轮场次顺序）';
    return '<div class="lab-lanes">' +
      '<div class="lab-lane"><b>胜者组首轮</b><span>' + nm(E.W1a) + ' vs ' + nm(E.W1b) + '</span><span>' + nm(E.W2a) + ' vs ' + nm(E.W2b) + '</span></div>' +
      '<div class="lab-lane"><b>胜者组决赛等待</b><span>' + nm(E.WF) + '</span><span class="dim">首轮胜者 + 等待位 → WF → 总决赛</span></div>' +
      '<div class="lab-lane"><b>败者掉落</b><span class="dim">首轮两场败者 → ' + ordText + '</span></div>' +
      '<div class="lab-lane"><b>败者组链</b><span>' + nm(E.L1a) + ' vs ' + nm(E.L1b) + '</span><span>→ ' + nm(E.L2) + '</span><span>→ ' + nm(E.L3) + '</span><span>→ ' + nm(E.LF) + ' → 总决赛</span></div>' +
      '</div>';
  }
  /* 新点子6：规则体检结果（只读建议） */
  function labAuditHTML(st) {
    var tmp = Object.assign({}, st, {
      config: Object.assign({}, st.config, {
        labMode: labDraft.mode,
        labEntries: labDraft.entries,
        labExtraPairs: labDraft.pairs,
        labDropOrder: labDraft.dropOrder
      })
    });
    var rows = FT.labAudit(tmp);
    return '<div class="lab-val ' + (rows.some(function (r) { return r.level === 'err'; }) ? 'bad' : 'ok') + '">' +
      '<b>规则体检</b>' + rows.map(function (r) {
        return '<div class="hint" style="color:inherit">' + (r.level === 'err' ? '✕ ' : r.level === 'warn' ? '! ' : '✓ ') + esc(r.text) + '</div>';
      }).join('') + '</div>';
  }
  /* 新点子1：标准双败 vs 自定义入口对比模拟 */
  function labCompareHTML(t, st) {
    if (st.type !== 'double' || labDraft.mode !== 'entries') return '<div class="hint">对比模拟当前支持双败入口配置</div>';
    var res = Extras.labCompare(labDraft.entries, labDraft.dropOrder, st.teamIds, 100);
    return '<div class="subpanel"><h4>标准双败 vs 自定义入口 <span class="dim">' + res.n + ' 队 · 各模拟 ' + res.trials + ' 次</span></h4>' +
      '<table class="stand lab-table"><thead><tr><th>方案</th><th>平均场次</th><th>每队场次</th><th>热门胜率</th><th>爆冷率</th><th>头号夺冠</th><th>场次极差</th></tr></thead><tbody>' +
      res.rows.map(function (r) {
        return '<tr><td class="l">' + esc(r.name) + '</td><td>' + r.matches + '</td><td>' + r.perTeam + '</td><td>' + r.favRate +
          '%</td><td>' + r.upsetRate + '%</td><td>' + r.top1Rate + '%</td><td>' + r.loadSpread + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="hint">同随机模型（种子越靠前越强）横向对比，只反映自定义入口相对标准双败的场次与公平性变化，不代表真实实力。</p></div>';
  }
  /* 优化1：生成前对阵树预览（dry-run，不落库、不改动真实赛程） */
  function labPreviewHTML(t, st) {
    var cfg = Object.assign({}, st.config, {
      labMode: 'entries', labEntries: labDraft.entries, labDropOrder: labDraft.dropOrder
    });
    var tmp = Object.assign({}, st, { config: cfg, lab: 1 });
    var ms;
    try { ms = FT.genLab(tmp); }
    catch (e) { return '<div class="lab-val bad">✕ 预览生成失败：' + esc(e.message) + '</div>'; }
    var idxOf = {};
    ms.forEach(function (m, i) { idxOf[m.id] = i + 1; });
    var refTxt = function (ref) {
      if (!ref) return '待定';
      if (ref.tid) return labTeamName(t, ref.tid);
      if (ref.fm) return '第' + (idxOf[ref.fm] || '?') + '场' + (ref.l === 'l' ? '负者' : '胜者');
      return '待定';
    };
    var tag = { wb: '胜者组', lb: '败者组', gf: '总决赛' };
    return '<div class="subpanel"><h4>生成前对阵树预览 <span class="dim">' + ms.length + ' 场骨架（只读）</span></h4>' +
      ms.map(function (m) {
        return '<div class="lab-pair"><span>' + esc(tag[m.stage] || m.stage) + ' · 第 ' + (m.round + 1) +
          ' 轮：' + esc(refTxt(m.s1)) + ' vs ' + esc(refTxt(m.s2)) + '</span></div>';
      }).join('') + '</div>';
  }
  function labEntriesBody(t, st) {
    var d = labDraft, E = d.entries;
    var nameOf = function (tid) { return labTeamName(t, tid); };
    var opts = function (cur) {
      return '<option value="">（由上游/掉落自动填充）</option>' + (t.teams || []).map(function (tm) {
        return '<option value="' + esc(tm.id) + '"' + (tm.id === cur ? ' selected' : '') + '>' + esc(tm.name) + '</option>';
      }).join('');
    };
    var chips = (t.teams || []).map(function (tm) {
      return '<span class="lab-chip" draggable="true" data-lab-tid="' + esc(tm.id) + '"' +
        (d.sel === tm.id ? ' data-sel="1"' : '') + '>' + esc(tm.name) + '</span>';
    }).join('');
    var ports = FT.labPortsOf(st.type);
    var slots = ports.map(function (p) {
      var bound = E[p.key] || '';
      return '<div class="lab-slot" data-lab-slot="' + p.key + '">' +
        '<span class="lab-slot-l">' + esc(p.label) + '</span>' +
        '<select class="sel lab-selslot" data-lab-slot-sel="' + p.key + '">' + opts(bound) + '</select>' +
        '<span class="lab-slot-tag dim">' + (bound ? esc(nameOf(bound)) : '自动填充 / 轮空') + '</span></div>';
    }).join('');
    var typeHint = st.type === 'single' ? '单败淘汰：只开放胜者组入口与决赛等待位。'
      : (st.type === 'triple' || st.type === 'quad')
        ? '三败 / 四败淘汰：开放胜者组入口与直入败者组席位，更深层败者组由原稳定赛制自动接续（不足 2^(⌈log₂N⌉-1) 队直入时按轮空处理）。'
        : '双败淘汰：开放胜者组与败者组各轮入口及决赛等待位。';
    var preset = st.type === 'double' && (t.teams || []).length === 6 ?
      '<div class="row wrap"><button class="btn-mini" data-act="lab-preset" data-preset="3v3">预设：6 队 3+3（WB3 / LB3）</button>' +
      '<button class="btn-mini" data-act="lab-preset" data-preset="finalwait">预设：WB/LB 决赛等待位</button></div>' : '';
    var err = FT.labValidateEntries(st.teamIds, E, st.type);
    var dropRow = st.type === 'double'
      ? '<div class="frow"><span class="flabel">败者掉落顺序</span><select class="sel" id="labDropOrder">' +
        [['seq', '顺位（按首轮场次顺序）'], ['rev', '逆序（后场败者先补）'], ['seed', '按种子（靠前先补）']].map(function (o) {
          return '<option value="' + o[0] + '"' + ((d.dropOrder || 'seq') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select><span class="hint-inline">胜者组首轮败者补入败者组空席的顺序</span></div>'
      : '';
    var tools = '<div class="row wrap" style="margin-top:8px">' +
      '<button class="btn-mini" data-act="lab-preview">预览对阵树</button>' +
      '<button class="btn-mini" data-act="lab-audit">规则体检</button>' +
      (st.type === 'double' ? '<button class="btn-mini" data-act="lab-compare">标准 vs 自定义对比模拟</button>' : '') +
      '<button class="btn-mini" data-act="lab-tpl-save">保存为槽位模板</button>' +
      (labTemplates().length ? '<button class="btn-mini" data-act="lab-tpl-open">套用已存模板</button>' : '') +
      '</div>';
    return labNoteHTML() +
      '<p class="hint">' + typeHint + '拖动下方队伍到任意入口槽，或先点队伍再点槽位绑定；下拉也可选择。未绑定的槽位由上游胜/负方或败者掉落队列自动填充。每队只能入组一次。</p>' +
      preset + dropRow +
      '<div class="lab-pool" id="labPool">' + chips + '</div>' +
      '<div class="lab-slots">' + slots + '</div>' +
      '<div class="lab-val ' + (err ? 'bad' : 'ok') + '" id="labVal">' + (err ? '✕ ' + esc(err) : '✓ 入口校验通过，可生成赛程') + '</div>' +
      labLaneHTML(t, st, E, d.dropOrder) + tools +
      '<div id="labAuxOut">' + (d.previewHTML || '') + (d.auditHTML || '') + (d.compareHTML || '') + '</div>';
  }
  function labRRBody(t, st) {
    var d = labDraft;
    var order = FT.labRRBaseOrder(st);
    var rankOf = {};
    order.forEach(function (tid, i) { rankOf[tid] = i + 1; });
    var nameOf = function (tid) {
      return (rankOf[tid] ? '第' + rankOf[tid] + '名 · ' : '') + labTeamName(t, tid);
    };
    var opts = function (cur) {
      return (t.teams || []).map(function (tm) {
        return '<option value="' + esc(tm.id) + '"' + (tm.id === cur ? ' selected' : '') + '>' + esc(nameOf(tm.id)) + '</option>';
      }).join('');
    };
    var err = FT.labValidateRR(st.teamIds, d.pairs, order);
    var list = d.pairs.length ? d.pairs.map(function (p, i) {
      return '<div class="lab-pair"><span>' + (i + 1) + '. ' + esc(nameOf(p.t1)) + ' vs ' + esc(nameOf(p.t2)) + '</span>' +
        '<button class="btn-mini" data-act="lab-pair-del" data-i="' + i + '">移除</button></div>';
    }).join('') : '<div class="hint">尚未指定加赛</div>';
    return labNoteHTML() +
      '<p class="hint">按<b>基础单循环积分榜名次</b>，只允许相邻种子加赛（第1 vs 第2、第2 vs 第3…），用于深度决定相邻种子的先后，不会跨名次越级；加赛<b>照常计入积分榜、胜场、名次与晋级判定</b>。每场加赛单独占一个额外轮次。</p>' +
      '<p class="hint">基础名次序：' + order.map(function (tid, i) { return '第' + (i + 1) + ' ' + esc(labTeamName(t, tid)); }).join(' → ') + '</p>' +
      '<div class="row wrap"><select class="sel" id="labSeedSel">' +
      opts($('labSeedSel') ? $('labSeedSel').value : (order[0] || (t.teams[0] && t.teams[0].id))) + '</select>' +
      '<span class="dim">vs</span>' +
      '<select class="sel" id="labOppSel">' +
      opts($('labOppSel') ? $('labOppSel').value : (order[1] || (t.teams[1] && t.teams[1].id))) + '</select>' +
      '<button class="btn-mini" data-act="lab-pair-add">添加加赛</button></div>' +
      '<div class="row wrap" style="margin-top:8px"><span class="dim">深度预设</span>' +
      '<select class="sel" id="labDepth">' +
      '<option value="1">2v3（深度定 2/3 号，不影响 1 号）</option>' +
      '<option value="2">1v2 + 2v3（前二深度）</option>' +
      '<option value="3">1v2 + 2v3 + 3v4（前三深度）</option>' +
      '</select><button class="btn-mini" data-act="lab-adj-auto">按基础名次生成相邻加轮</button>' +
      '<button class="btn-mini" data-act="lab-audit">规则体检</button></div>' +
      '<div class="lab-pairs" id="labPairs">' + list + '</div>' +
      '<div class="lab-val ' + (err ? 'bad' : 'ok') + '" id="labVal">' + (err ? '✕ ' + esc(err) : '✓ 加轮校验通过（相邻种子 · 照常计分）') + '</div>' +
      '<div id="labAuxOut">' + (d.auditHTML || '') + '</div>';
  }
  function labRefresh(keepAux) {
    if (!labDraft) return;
    if (!keepAux) { labDraft.previewHTML = ''; labDraft.auditHTML = ''; labDraft.compareHTML = ''; }
    var t = Store.get(labDraft.tId), st = t && (t.stages || []).find(function (s) { return s.id === labDraft.stId; });
    if (!t || !st) return;
    $('modalBody').innerHTML = labDraft.mode === 'entries' ? labEntriesBody(t, st) : labRRBody(t, st);
    labBind();
  }
  function labBind() {
    var body = $('modalBody');
    if (!labDraft) return;
    Array.prototype.forEach.call(body.querySelectorAll('.lab-chip'), function (ch) {
      ch.addEventListener('click', function () {
        labDraft.sel = labDraft.sel === ch.getAttribute('data-lab-tid') ? '' : ch.getAttribute('data-lab-tid');
        labRefresh();
      });
      ch.addEventListener('dragstart', function (e) {
        if (e && e.dataTransfer) e.dataTransfer.setData('text/plain', ch.getAttribute('data-lab-tid'));
        labDraft.sel = ch.getAttribute('data-lab-tid');
      });
    });
    Array.prototype.forEach.call(body.querySelectorAll('.lab-slot'), function (sl) {
      var key = sl.getAttribute('data-lab-slot');
      sl.addEventListener('click', function (e) {
        if (e.target.tagName === 'SELECT') return;
        if (labDraft.sel) { labDraft.entries[key] = labDraft.sel; labDraft.sel = ''; labRefresh(); }
      });
      sl.addEventListener('dragover', function (e) { if (e && e.preventDefault) e.preventDefault(); });
      sl.addEventListener('drop', function (e) {
        if (e && e.preventDefault) e.preventDefault();
        var tid = (e && e.dataTransfer && e.dataTransfer.getData('text/plain')) || labDraft.sel;
        if (tid) { labDraft.entries[key] = tid; labDraft.sel = ''; labRefresh(); }
      });
    });
    Array.prototype.forEach.call(body.querySelectorAll('.lab-selslot'), function (se) {
      se.addEventListener('change', function () {
        var k = se.getAttribute('data-lab-slot-sel');
        if (se.value) labDraft.entries[k] = se.value; else delete labDraft.entries[k];
        labRefresh();
      });
    });
  }
  function openLabConfigModal(t, st, mode) {
    mode = mode || ((st.config && st.config.labMode) === 'entries' ? 'entries' : 'rrExtra');
    labDraft = {
      mode: mode, tId: t.id, stId: st.id, sel: '',
      entries: mode === 'entries'
        ? JSON.parse(JSON.stringify((st.config && st.config.labEntries) || FT.labDefaultEntries(st.teamIds, st.type)))
        : {},
      pairs: mode === 'rrExtra' ? JSON.parse(JSON.stringify((st.config && st.config.labExtraPairs) || [])) : [],
      dropOrder: (st.config && st.config.labDropOrder) || 'seq',
      previewHTML: '', auditHTML: '', compareHTML: ''
    };
    openModal('' + UT.ic('dice') + ' 实验室配置 · ' + esc(st.name),
      mode === 'entries' ? labEntriesBody(t, st) : labRRBody(t, st),
      function () {
        labCancelCb = null;
        if (!labDraft) return;
        var cfg = st.config || (st.config = {});
        cfg.labMode = labDraft.mode;
        var hasRes = st.matches.some(function (m) { return m.status === 'done'; });
        var apply = function () {
          st.lab = 1;
          // 优先级4：启用实验室入口时自动打破原有自定义排位（两套机制互斥）
          if (st.seatOrder) {
            delete st.seatOrder;
            toast('已自动清除原「自定义对阵排位」（与实验室入口互斥）');
          }
          if (labDraft.mode === 'entries') {
            var err = FT.labValidateEntries(st.teamIds, labDraft.entries, st.type);
            if (err) { toast(err, false); return false; }
            cfg.labEntries = JSON.parse(JSON.stringify(labDraft.entries));
            cfg.labDropOrder = labDraft.dropOrder || 'seq';
          } else {
            var err2 = FT.labValidateRR(st.teamIds, labDraft.pairs, FT.labRRBaseOrder(st));
            if (err2) { toast(err2, false); return false; }
            st.type = 'rr'; cfg.groups = 1;
            cfg.labExtraPairs = JSON.parse(JSON.stringify(labDraft.pairs));
          }
          st.status = 'draft'; st.matches = [];
          cfg.groups = 1; st.groups = null;
          try { Stage.start(t, st); save(); render(); toast('实验室赛程已生成（' + LAB_NOTE + '）'); }
          catch (e) { toast('生成失败：' + e.message, false); return false; }
          // 优化6：变更留痕（协作日志 + 诊断摘要可见）
          if (typeof LiveShare !== 'undefined' && LiveShare.oplogAdd) {
            var desc = labDraft.mode === 'entries'
              ? '入口槽位 ' + Object.keys(labDraft.entries || {}).map(function (k) { return k + '=' + labTeamName(t, labDraft.entries[k]); }).join('、') +
                ' · 掉落 ' + (labDraft.dropOrder || 'seq')
              : '相邻加轮 ' + (labDraft.pairs || []).map(function (p) {
                  return labTeamName(t, p.t1) + ' vs ' + labTeamName(t, p.t2);
                }).join('、');
            LiveShare.oplogAdd({
              ts: Date.now(), actor: '房主', label: st.name + ' 实验室配置变更：' + desc,
              tId: t.id, stId: st.id
            });
          }
        };
        if (hasRes) { confirmModal('重新生成实验室赛程', '将清空本阶段现有比分并按新配置重建，继续？', apply); return; }
        return apply();
      }, '生成实验室赛程', 'modal-wide');
    labBind();
  }

  /* ================= 初始化 ================= */
  function init() {
    app = $('app');
    loadUiPrefs(); // 全局界面偏好（页面宽度等）
    window.addEventListener('hashchange', render);
    window.addEventListener('click', onClick);
    window.addEventListener('change', onChange);
    window.addEventListener('keydown', onKey);
    if (typeof LiveShare !== 'undefined' && LiveShare.setCmdHandler) {
      LiveShare.setCmdHandler(handleCollabCmd);
      LiveShare.setCollabHandler(function (ev) { if (ev && ev.off) toast('房主已关闭协作录分', false); });
    }
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { syncModalHead(); if (lastBracketDraw) lastBracketDraw(); }, 150);
    });
    $('modalOk').addEventListener('click', function () {
      if (modalCb) {
        var r = modalCb($('modalBody'));
        if (r === false) return;
      }
      closeModal();
    });
    $('modalCancel').addEventListener('click', closeModal);
    // 录分键盘流（V1.0.4.79）：Enter 提交、方向键切比分框（不自动跳，兼容两位数）
    // V1.0.6.94：+/- 键快捷增减每盘明细分组
    $('modalBody').addEventListener('keydown', function (e) {
      if (!scoreDraft || e.isComposing) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        $('modalOk').click();
        return;
      }
      if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_') {
        var dirC = (e.key === '+' || e.key === '=') ? '1' : '-1';
        var colBtn = $('modalBody').querySelector('[data-act="sc-col"][data-dir="' + dirC + '"]');
        if (colBtn && !colBtn.disabled) {
          e.preventDefault();
          colBtn.click();
        }
        return;
      }
      var dirs = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
      var dir = dirs[e.key];
      if (!dir) return;
      var tgt = e.target;
      if (!tgt || tgt.tagName !== 'INPUT') return;
      e.preventDefault(); // 拦住数字输入框的默认增减
      moveScoreFocus(dir);
    });
    $('modalMask').addEventListener('click', function (e) { if (e.target === $('modalMask')) closeModal(); });
    // 侧栏触屏手势：左缘右滑打开、展开时左滑收起（阈值 48px，竖向滑动不触发）
    document.addEventListener('touchstart', function (e) {
      if (!e.touches || e.touches.length !== 1) { sideTouch = null; return; }
      sideTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });
    document.addEventListener('touchend', function (e) {
      if (!sideTouch || !e.changedTouches || !e.changedTouches.length) { sideTouch = null; return; }
      var tch = e.changedTouches[0];
      var dx = tch.clientX - sideTouch.x, dy = tch.clientY - sideTouch.y, x0 = sideTouch.x;
      sideTouch = null;
      if (Math.abs(dx) < 48 || Math.abs(dy) > 60) return;
      var rail = $('sideRail');
      if (!rail || rail.hidden) return;
      if (!sideOpen && dx > 0 && x0 <= 28) { sideOpen = true; applySideState(); }
      else if (sideOpen && dx < 0) { sideOpen = false; applySideState(); }
    }, { passive: true });
    render();
  }

  return { init: init, render: render, toast: toast, bugReport: buildBugReport, importBugReport: importBugReport, _export: { build: buildExportSVG, png: exportPNG, report: buildReport, stageReport: buildStageReport, tourReport: buildTourReport, share: buildShareNode, shareBody: shareBody, road: championRoad, upset: upsetBlock, lock: lockTint, tint: tintFor, qi: qualInfo, purple: purpleSets, wave: waveResolveByeTids, waveRanks: waveGroupRanks, waveRow: wavePatternRow, orgLabels: buildOrgLabels, prizeAdvCount: prizeAdvCount, autoSplitPrize: autoSplitPrize, shortLabel: shortLabel, sideDisp: sideDisp, colLabel: colLabel } };
})();
