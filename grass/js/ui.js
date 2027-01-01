/* 割草 · DOM 界面：开始界面、升级与工具页、HUD、设置/关于/暂停/升级三选一/结算/确认 弹窗 */
import {
  APP, MAPS, GRASS_SIZES, TOOLS, TOOL_MAX_LV, TOOL_LV, ATTRS, TOOL_EVOLVE, findMap, findGrass, findTool
} from './config.js';
import { fmtNum, toolActionInfo, attrActionInfo } from './game.js';

const $ = id => document.getElementById(id);

export function createUi(G) {
  const el = {
    start: $('screenStart'), shop: $('screenShop'), hud: $('hud'),
    topLinks: $('topLinks'), floats: $('floats'),
    btnCoin: $('btnCoin'), btnXp: $('btnXp'), btnShop: $('btnShop'), btnShopBack: $('btnShopBack'),
    startToolLine: $('startToolLine'), startRecords: $('startRecords'), startMeta: $('startMeta'),
    shopCoins: $('shopCoins'), shopList: $('shopList'), shopHint: $('shopHint'), shopTabs: $('shopTabs'),
    hudMode: $('hudMode'), hudMain: $('hudMain'), hudSub: $('hudSub'),
    xpBarWrap: $('xpBarWrap'), xpBar: $('xpBar'),
    hudTimer: $('hudTimer'), timerText: $('timerText'),
    hudCombo: $('hudCombo'), comboN: $('comboN'), comboMul: $('comboMul'),
    toolIcon: $('toolIcon'), toolName: $('toolName'), toolLv: $('toolLv'),
    btnPause: $('btnPause'), btnFinish: $('btnFinish'), runHint: $('runHint'),
    sheetMask: $('sheetMask'), sheet: $('sheet'), toast: $('toast'),
    btnSettings: $('btnSettings'), btnAbout: $('btnAbout'), linkBack: $('linkBack')
  };

  let sheetType = null;       /* null | settings | about | pause | levelup | result | confirm */
  let shopTab = 'tools';
  let lastChoices = [];
  let confirmAct = null;
  let toastTimer = 0;

  /* ---------- 开始界面 ---------- */
  function refreshStart() {
    const cs = G.coinSave(), xs = G.xpSave(), st = G.settings();
    const tool = findTool(cs.tool);
    const lv = (cs.tools && cs.tools[tool.id]) || 1;
    el.startToolLine.textContent = `${tool.icon} ${tool.name} Lv${lv} · 草币 ${fmtNum(cs.coins)}`;
    el.startRecords.textContent = `💰 草币 ${fmtNum(cs.coins)} · ⭐ 经验最高分 ${fmtNum(xs.bestScore || 0)} · 经验最高等级 Lv${xs.bestLevel || 1}`;
    const map = findMap(st.mapId), grass = findGrass(st.grassId);
    el.startMeta.textContent = `当前地图：${map.name}（${map.desc}） · 草：${grass.name}（单株收益 ×${grass.yieldMul}）`;
  }
  function showStart() { refreshStart(); el.start.hidden = false; el.shop.hidden = true; }
  function hideStart() { el.start.hidden = true; }

  /* ---------- 升级与工具 ---------- */
  function toolStatsAt(tool, lv) {
    const n = Math.max(1, lv) - 1;
    return {
      power: tool.power * (1 + TOOL_LV.power * n),
      rate: tool.rate * (1 + TOOL_LV.rate * n),
      range: tool.range * (1 + TOOL_LV.range * n)
    };
  }
  function renderShop() {
    const cs = G.coinSave();
    el.shopCoins.textContent = fmtNum(cs.coins);
    for (const b of el.shopTabs.querySelectorAll('button')) b.classList.toggle('on', b.dataset.tab === shopTab);
    const tool = findTool(cs.tool);
    const lv = (cs.tools && cs.tools[tool.id]) || 1;
    el.shopHint.textContent = `当前装备：${tool.icon} ${tool.name} Lv${lv} · 割力 ${(tool.power * (1 + TOOL_LV.power * (lv - 1))).toFixed(1)} · 攻速 ${(tool.rate * (1 + TOOL_LV.rate * (lv - 1))).toFixed(1)}/秒 · 割幅 ${(tool.range * (1 + TOOL_LV.range * (lv - 1))).toFixed(1)}`;
    let html = '';
    if (shopTab === 'tools') {
      for (const t of TOOLS) {
        const info = toolActionInfo(cs, t.id);
        const cur = toolStatsAt(t, info.unlocked ? info.lv : 1);
        const next = toolStatsAt(t, info.unlocked ? Math.min(TOOL_MAX_LV, info.lv + 1) : 1);
        const canNext = info.unlocked && !info.maxed;
        html += `<div class="shop-item ${info.equipped ? 'on' : ''} ${info.unlocked ? '' : 'locked'}" data-tool="${t.id}">
          <div class="si-ico">${t.icon}</div>
          <div class="si-main">
            <div class="si-name">${t.name}
              ${info.unlocked ? `<span class="lv">Lv${info.lv}/${TOOL_MAX_LV}</span>` : `<span class="lv locked">未解锁</span>`}
              ${info.equipped ? '<span class="eq">已装备</span>' : ''}
            </div>
            <div class="si-desc">${t.desc}</div>
            <div class="si-stats">割力 ${cur.power.toFixed(1)} · 攻速 ${cur.rate.toFixed(1)}/秒 · 割幅 ${cur.range.toFixed(1)}${canNext ? ` <span class="up">→ 割力 ${next.power.toFixed(1)} · 攻速 ${next.rate.toFixed(1)}/秒 · 割幅 ${next.range.toFixed(1)}</span>` : ''}</div>
          </div>
          <div class="si-btns">
            ${info.unlocked && !info.equipped ? `<button class="btn sm" data-act="equip-tool" data-id="${t.id}" type="button">装备</button>` : ''}
            ${info.maxed ? '<span class="maxed">已满级</span>' : `<button class="btn sm ${info.can ? 'primary' : ''}" data-act="buy-tool" data-id="${t.id}" type="button" ${info.can ? '' : 'disabled'}>${info.unlocked ? '强化' : '解锁'} 💰${fmtNum(info.cost)}</button>`}
          </div>
        </div>`;
      }
    } else {
      for (const a of ATTRS) {
        const info = attrActionInfo(cs, a.id);
        html += `<div class="shop-item attr" data-attr="${a.id}">
          <div class="si-ico">${a.icon}</div>
          <div class="si-main">
            <div class="si-name">${a.name} <span class="lv">Lv${info.lv}/${a.max}</span></div>
            <div class="si-desc">${info.now}${info.maxed ? '' : ` → <span class="up">${info.next}</span>`}</div>
          </div>
          <div class="si-btns">
            ${info.maxed ? '<span class="maxed">已满级</span>' : `<button class="btn sm ${info.can ? 'primary' : ''}" data-act="buy-attr" data-id="${a.id}" type="button" ${info.can ? '' : 'disabled'}>升级 💰${fmtNum(info.cost)}</button>`}
          </div>
        </div>`;
      }
    }
    el.shopList.innerHTML = html;
  }
  function openShopTab(tab) { shopTab = tab || shopTab; renderShop(); }
  function showShop() { el.shop.hidden = false; el.start.hidden = true; renderShop(); }
  function hideShop() { el.shop.hidden = true; }

  /* ---------- HUD ---------- */
  const cache = {};
  let lastCombo = 0;
  function setText(node, key, v) { if (cache[key] !== v) { cache[key] = v; node.textContent = v; } }
  function showHud(mode) {
    el.hud.hidden = false;
    el.hudMode.textContent = mode === 'coin' ? '金币玩法 · 草币' : '经验玩法 · 限时试炼';
    el.hudMain.classList.toggle('xp', mode === 'xp');
    el.xpBarWrap.hidden = mode !== 'xp';
    el.hudTimer.hidden = mode !== 'xp';
    el.btnFinish.hidden = mode !== 'coin';
    for (const k in cache) delete cache[k];
    lastCombo = 0;
    el.hudCombo.hidden = true;
    el.runHint.hidden = false;
    el.runHint.style.animation = 'none';
    void el.runHint.offsetWidth;
    el.runHint.style.animation = '';
    clearTimeout(el.runHint._t);
    el.runHint._t = setTimeout(() => { el.runHint.hidden = true; }, 3000);
  }
  function hideHud() { el.hud.hidden = true; el.runHint.hidden = true; el.floats.innerHTML = ''; }
  function updateHud(s) {
    setText(el.hudMain, 'main', s.main);
    setText(el.hudSub, 'sub', s.sub);
    if (s.xpRatio !== null && s.xpRatio !== undefined) {
      const w = (Math.max(0, Math.min(1, s.xpRatio)) * 100).toFixed(1) + '%';
      if (cache.xpW !== w) { cache.xpW = w; el.xpBar.style.width = w; }
    }
    if (s.timeStr) {
      setText(el.timerText, 'time', s.timeStr);
      const low = !!s.lowTime;
      if (cache.low !== low) { cache.low = low; el.hudTimer.classList.toggle('low', low); }
    }
    if (s.combo >= 3) {
      el.hudCombo.hidden = false;
      setText(el.comboN, 'combo', String(s.combo));
      setText(el.comboMul, 'cmul', s.comboMult.toFixed(1));
      if (s.combo !== lastCombo) {
        el.hudCombo.classList.remove('pop');
        void el.hudCombo.offsetWidth;
        el.hudCombo.classList.add('pop');
      }
      el.hudCombo.classList.toggle('hot', s.combo >= 60);
    } else if (!el.hudCombo.hidden) {
      el.hudCombo.hidden = true;
    }
    lastCombo = s.combo;
    setText(el.toolIcon, 'ti', s.toolIcon || '🌾');
    setText(el.toolName, 'tn', s.toolName);
    setText(el.toolLv, 'tl', s.toolLv);
  }

  /* ---------- 弹窗 ---------- */
  function settingsHtml() {
    const st = G.settings();
    const map = findMap(st.mapId), grass = findGrass(st.grassId);
    return `<div class="sheet-head"><h2>⚙ 设置</h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">✕</button></div>
    <div class="set-group">
      <div class="set-row"><span>音效</span><button class="switch ${st.sfx ? 'on' : ''}" data-act="toggle-sfx" type="button" role="switch" aria-checked="${st.sfx}"></button></div>
      <div class="set-row"><span>音量</span><input type="range" min="0" max="100" step="1" value="${Math.round(st.volume * 100)}" data-act="volume" aria-label="音量"><b id="volLabel" style="min-width:34px;text-align:right">${Math.round(st.volume * 100)}</b></div>
    </div>
    <div class="set-group">
      <div class="set-label">地图大小 <span class="dim">下一块田生效</span></div>
      <div class="seg">${MAPS.map(m => `<button class="btn ${m.id === st.mapId ? 'on' : ''}" data-act="set-map" data-id="${m.id}" type="button">${m.name}<span class="dim" style="font-size:11px"> ${m.desc.split(' ')[0]}</span></button>`).join('')}</div>
      <div class="set-label">草的大小 <span class="dim">影响草株高矮与单株收益，下一块田生效</span></div>
      <div class="seg">${GRASS_SIZES.map(g => `<button class="btn ${g.id === st.grassId ? 'on' : ''}" data-act="set-grass" data-id="${g.id}" type="button">${g.name}</button>`).join('')}</div>
      <div class="hint" id="setPreview">当前：${map.name} ${map.w}×${map.w} · ${grass.name}（草高 ×${grass.mul} · 单株收益 ×${grass.yieldMul}）</div>
    </div>
    <div class="set-group">
      <div class="set-row"><span>暴击 / 收割镜头震动</span><button class="switch ${st.shake ? 'on' : ''}" data-act="toggle-shake" type="button" role="switch" aria-checked="${st.shake}"></button></div>
    </div>
    <div class="sheet-btns">
      <button class="btn" data-act="reset-settings" type="button">恢复默认设置</button>
      <button class="btn danger" data-act="ask-clear-saves" type="button">清空全部存档</button>
    </div>`;
  }

  function aboutHtml() {
    return `<div class="sheet-head"><h2>ⓘ 关于</h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">✕</button></div>
    <div class="about-block">
      <p>一个 3D 低模割草模拟：走进草田就会自动挥动手里的工具割草，草丛成片倒伏、连斩加成越滚越高。割下来的草换成草币，升级工具与属性，再把整块田割得干干净净。</p>
      <div class="meta">
        <span>版本 <b>${APP.version}</b></span>
        <span>作者 ID：<b class="gold-t">小严23</b></span>
        <span>类型：小游戏合集 · 3D 割草模拟</span>
      </div>
    </div>
    <div class="about-block">
      <h3>玩法说明</h3>
      <ul>
        <li><b>金币玩法</b>：割草获得草币，整块田割完额外 +20% 清场奖励；收工后到「升级与工具」里永久解锁 / 强化工具（5 把，每把可单独强化到 Lv${TOOL_MAX_LV}）与 6 项属性（割力 / 攻速 / 割幅 / 脚步 / 暴击 / 财运），自动存档。</li>
        <li><b>经验玩法</b>：限时 3 分钟，割草得经验，每次升级三选一强化（含工具进化），草丛会陆续重新长出来；结算记录最高分、最高等级与最高连斩，独立存档。</li>
        <li><b>草丛</b>：翠草、长草、铁线草、金草，越硬的草需要越高的割力或更多刀才能割断，单株收益也越高。</li>
        <li><b>操作</b>：电脑用 WASD / 方向键移动，手机用左下角摇杆；角色会按攻速自动朝四周挥割。Esc 可暂停。</li>
        <li><b>地图与草</b>：右上角「设置」里可调 4 档地图大小与 4 档草的大小，下一块田生效。</li>
      </ul>
    </div>
    <div class="about-block">
      <h3>联系我</h3>
      <a class="about-link" href="${APP.bilibili}" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 ${APP.bilibili}</a>
    </div>
    <div class="about-block">
      <h3>更新日志 <span class="dim">${APP.version}</span></h3>
      <div class="logentry cur">
        <div class="logver"><span class="ver">${APP.version}</span><span class="badge">当前</span><span class="dim">${APP.buildDate}</span></div>
        <ul>
          <li>3D 割草模拟上线：three.js 本地单文件渲染的低模草田（风摆、割倒贴地、草茬与金草发光），四种草丛与连斩收益加成</li>
          <li>金币玩法：割草得草币，永久解锁 / 强化 5 把工具（小镰刀 / 镰刀 / 长柄大镰 / 双刃回旋镰 / 割草机，每把可单独升到 Lv10）与 6 项属性（割力 / 攻速 / 割幅 / 脚步 / 暴击 / 财运），整块田割完 +20% 清场奖励，自动存档</li>
          <li>经验玩法：限时 3 分钟试炼，割草得经验，升级三选一（攻速 / 割幅 / 割力 / 移速 / 暴击 / 经验 / 连斩 / 工具进化），草丛持续复生，最高分 / 最高等级 / 最高连斩独立存档</li>
          <li>地图 4 档（24×24 ～ 62×62）与草的大小 4 档（矮草 ～ 巨型草）可调，在设置面板里更改下一块田生效</li>
          <li>开始界面、升级与工具页、右上角柔光玻璃「设置」「关于」面板、暂停、升级三选一卡片、结算面板与提示</li>
          <li>操作：WASD / 方向键 + 手机左下虚拟摇杆，移动即自动挥割；刀光扩散环、草屑粒子、收益飘字与 WebAudio 合成音效</li>
          <li>WebGL 不可用时显示降级提示</li>
        </ul>
      </div>
    </div>`;
  }

  function pauseHtml() {
    const st = G.gameState();
    return `<div class="sheet-head"><h2>⏸ 已暂停</h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">✕</button></div>
    <div class="hint">${st.mode === 'coin' ? '金币玩法 · 本轮已割 ' + st.cuts + ' 丛，草币会按提前收工结算（无清场奖励）' : '经验玩法 · 剩余 ' + st.timeStr}</div>
    <div class="sheet-btns" style="flex-direction:column;align-items:stretch">
      <button class="btn primary" data-act="pause-resume" type="button">▶ 继续割草</button>
      <div style="display:flex;gap:10px">
        <button class="btn" data-act="pause-settings" type="button" style="flex:1">⚙ 设置</button>
        <button class="btn" data-act="pause-about" type="button" style="flex:1">ⓘ 关于</button>
      </div>
      <button class="btn danger" data-act="pause-end" type="button">${st.mode === 'coin' ? '✋ 收工结算' : '🏳 放弃本局'}</button>
    </div>`;
  }

  function levelupHtml(run, choices) {
    return `<div class="lvup-head"><h2>⬆ 升级！Lv ${run.level}</h2><div class="sub">三选一强化 · 也可以按 1 / 2 / 3 选择</div></div>
    <div class="lvup-cards">${choices.map((c, i) => `<button class="lvup-card ${c.kind === 'tool' ? 'tool' : ''}" data-act="choose" data-idx="${i}" type="button">
      <span class="lv-key">${i + 1}</span><span class="lv-ico">${c.icon}</span><b>${c.name}</b><em>${c.desc}</em></button>`).join('')}</div>`;
  }

  function resultHtml(r) {
    if (r.mode === 'coin') {
      return `<div class="res-head"><h2>${r.reason === 'clear' ? '🌾 丰收结算' : '✋ 提前收工'}</h2>
        <div class="sub">${r.reason === 'clear' ? '整块田割完了，清场奖励 +20% 已入账' : '本轮收成已存入金币玩法存档'}</div></div>
      <div class="res-grid">
        <div class="res-cell gold"><span>本轮草币</span><b>+${fmtNum(r.total)}</b></div>
        <div class="res-cell"><span>收成草币</span><b>${fmtNum(r.base)}</b></div>
        <div class="res-cell"><span>清场奖励</span><b>${r.bonus ? '+' + fmtNum(r.bonus) : '—'}</b></div>
        <div class="res-cell"><span>已割草丛</span><b>${fmtNum(r.cuts)}</b></div>
        <div class="res-cell"><span>最高连斩</span><b>${fmtNum(r.maxCombo)}</b></div>
        <div class="res-cell"><span>总草币</span><b>${fmtNum(r.coins)}</b></div>
      </div>
      <div class="sheet-btns">
        <button class="btn primary" data-act="retry" type="button">再开一块田</button>
        <button class="btn" data-act="result-shop" type="button">🔧 去升级</button>
        <button class="btn" data-act="to-menu" type="button">回主界面</button>
      </div>`;
    }
    const title = r.reason === 'abandon' ? '🏳 已放弃本局' : '⭐ 试炼结算';
    const sub = r.reason === 'abandon' ? '本局不计入纪录' : (r.isBest ? '🏆 新纪录！' : '限时 3 分钟结束');
    return `<div class="res-head"><h2>${title}</h2><div class="sub">${sub}</div></div>
      <div class="res-grid">
        <div class="res-cell blue"><span>得分</span><b>${fmtNum(r.score)}${r.isBest ? '<span class="record-tag">新纪录</span>' : ''}</b></div>
        <div class="res-cell"><span>等级</span><b>Lv${r.level}${r.newBestLevel ? '<span class="record-tag">新高</span>' : ''}</b></div>
        <div class="res-cell"><span>最高连斩</span><b>${fmtNum(r.maxCombo)}${r.newBestCombo ? '<span class="record-tag">新高</span>' : ''}</b></div>
        <div class="res-cell"><span>已割草丛</span><b>${fmtNum(r.cuts)}</b></div>
        <div class="res-cell"><span>金草</span><b>${fmtNum(r.golds)}</b></div>
        <div class="res-cell"><span>历史最高</span><b>${fmtNum(r.bestScore)}</b></div>
      </div>
      <div class="sheet-btns">
        <button class="btn primary" data-act="retry" type="button">再来一局</button>
        <button class="btn" data-act="to-menu" type="button">回主界面</button>
      </div>`;
  }

  function confirmHtml(o) {
    return `<div class="sheet-head"><h2>${o.title || '确认'}</h2></div>
    <div class="hint" style="font-size:13px">${o.body || ''}</div>
    <div class="sheet-btns">
      <button class="btn ${o.danger ? 'danger' : 'primary'}" data-act="confirm-ok" type="button">${o.ok || '确定'}</button>
      <button class="btn" data-act="confirm-cancel" type="button">${o.cancel || '取消'}</button>
    </div>`;
  }

  function renderSheet() {
    if (!sheetType) return;
    el.sheet.classList.toggle('small', sheetType === 'confirm');
    if (sheetType === 'settings') el.sheet.innerHTML = settingsHtml();
    else if (sheetType === 'about') el.sheet.innerHTML = aboutHtml();
    else if (sheetType === 'pause') el.sheet.innerHTML = pauseHtml();
    else if (sheetType === 'levelup') el.sheet.innerHTML = levelupHtml(G.xpRun() || { level: 1 }, lastChoices);
    else if (sheetType === 'result') el.sheet.innerHTML = resultHtml(G.lastResult());
    else if (sheetType === 'confirm') el.sheet.innerHTML = confirmHtml(G.confirmInfo() || {});
  }
  function openSheet(type) {
    sheetType = type;
    el.sheetMask.hidden = false;
    renderSheet();
  }
  function closeSheet() {
    sheetType = null;
    el.sheetMask.hidden = true;
    el.sheet.innerHTML = '';
  }
  function getSheetType() { return sheetType; }
  function showLevelUp(run, choices) { lastChoices = choices; openSheet('levelup'); }
  function showResult(r) { openSheet('result'); }
  function showConfirm() { openSheet('confirm'); }

  /* ---------- 轻提示 ---------- */
  function toast(msg, ms) {
    if (!msg) return;
    el.toast.textContent = msg;
    el.toast.hidden = false;
    el.toast.style.animation = 'none';
    void el.toast.offsetWidth;
    el.toast.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.hidden = true; }, ms || 1700);
  }

  /* ---------- 事件 ---------- */
  function bind() {
    el.btnCoin.addEventListener('click', () => G.startCoin());
    el.btnXp.addEventListener('click', () => G.startXp());
    el.btnShop.addEventListener('click', () => G.openShop());
    el.btnShopBack.addEventListener('click', () => G.closeShop());
    el.btnSettings.addEventListener('click', () => G.openSheet('settings'));
    el.btnAbout.addEventListener('click', () => G.openSheet('about'));
    el.btnPause.addEventListener('click', () => G.openPause());
    el.btnFinish.addEventListener('click', () => G.requestEnd());
    el.shopTabs.addEventListener('click', e => {
      const b = e.target.closest('button[data-tab]');
      if (!b) return;
      shopTab = b.dataset.tab;
      renderShop();
    });
    el.sheet.addEventListener('input', e => {
      const t = e.target;
      if (t && t.dataset && t.dataset.act === 'volume') {
        const v = Number(t.value);
        G.setSetting('volume', v / 100);
        const lab = $('volLabel'); if (lab) lab.textContent = String(v);
      }
    });
    document.addEventListener('click', e => {
      const t = e.target.closest('[data-act]');
      if (!t) return;
      if (t.tagName === 'INPUT') return;
      const act = t.dataset.act, id = t.dataset.id;
      switch (act) {
        case 'close-sheet': G.closeSheet(); break;
        case 'toggle-sfx': G.setSetting('sfx', !G.settings().sfx); renderSheet(); break;
        case 'toggle-shake': G.setSetting('shake', !G.settings().shake); renderSheet(); break;
        case 'set-map': G.setSetting('mapId', id); renderSheet(); break;
        case 'set-grass': G.setSetting('grassId', id); renderSheet(); break;
        case 'reset-settings': G.resetSettings(); renderSheet(); toast('已恢复默认设置'); break;
        case 'ask-clear-saves':
          G.askConfirm({ title: '清空全部存档', body: '金币玩法存档（草币、工具、属性）、经验玩法存档（最高纪录）与设置都会恢复到初始状态，且无法找回。', ok: '清空', danger: true, action: 'clear-saves' });
          break;
        case 'confirm-ok': G.confirmOk(); break;
        case 'confirm-cancel': G.confirmCancel(); break;
        case 'buy-tool': G.buyTool(id); renderShop(); break;
        case 'buy-attr': G.buyAttr(id); renderShop(); break;
        case 'equip-tool': G.equipTool(id); renderShop(); break;
        case 'choose': G.choose(Number(t.dataset.idx)); break;
        case 'pause-resume': G.resume(); break;
        case 'pause-settings': G.openSheet('settings'); break;
        case 'pause-about': G.openSheet('about'); break;
        case 'pause-end': G.requestEnd(); break;
        case 'retry': G.retry(); break;
        case 'result-shop': G.goShopFromResult(); break;
        case 'to-menu': G.toMenu(); break;
      }
    });
    /* 点击遮罩关闭：只对可关闭的面板生效 */
    el.sheetMask.addEventListener('click', e => {
      if (e.target !== el.sheetMask) return;
      if (sheetType === 'settings' || sheetType === 'about' || sheetType === 'pause') G.closeSheet();
    });
  }
  bind();

  return {
    el, refreshStart, showStart, hideStart, showShop, hideShop, renderShop, openShopTab,
    showHud, hideHud, updateHud,
    openSheet, closeSheet, getSheetType, showLevelUp, showResult, showConfirm, renderSheet,
    toast, setShopTab: t => { shopTab = t; }
  };
}
