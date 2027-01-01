/* 割草 · 界面层：开始界面 / 金币玩法主界面（存档槽）/ 经验玩法主界面（二级设置菜单）/ 升级与工具（金币·经验两套上下文）
   以及 HUD、设置、关于、暂停、三选一、结算、确认弹窗。只通过 G 提供的回调读写数据。 */
import {
  APP, MAPS, GRASS_SIZES, KINDS, PROPS, TOOLS, ATTRS, XP_ATTRS, XP_DURATIONS, XP_DIFFS,
  COMBO_STEP, ITEMS, ITEM_BAR_SLOTS, CLEAR_BONUS_RATE, CLEAR_THRESHOLD, RADAR_AT,
  findGrass, findMap, findTool, findXpDiff
} from './config.js';
import { COIN_SLOTS } from './save.js';
import { fmtNum, toolActionInfo, attrActionInfo, mapActionInfo, xpToolActionInfo, itemActionInfo } from './game.js';

const $ = id => document.getElementById(id);

export function createUi(G) {
  const el = {};
  ['screenStart', 'screenCoin', 'screenXp', 'screenShop', 'hud', 'linkBack', 'topLinks',
    'btnSettings', 'btnAbout', 'btnCoin', 'btnXp', 'btnSettings2',
    'startRecords', 'startMeta', 'coinPillNum', 'slotList', 'coinHubSummary', 'btnCoinStart', 'btnCoinShop', 'btnCoinBack',
    'dustPillNum', 'xpOpts', 'btnXpStart', 'btnXpShop', 'btnXpBack',
    'shopTitle', 'shopSub', 'shopWallet', 'shopTabs', 'shopList', 'shopNote', 'btnShopBack',
    'hudMode', 'hudMain', 'hudSub', 'xpBarWrap', 'hudLevel', 'xpBarFill', 'hudTimer', 'timerText',
    'comboPill', 'comboNum', 'comboMul', 'toolPill', 'hudBuffs', 'runHint', 'btnPause', 'btnEnd',
    'itemBar', 'radar', 'radarCanvas', 'radarText',
    'sheetMask', 'sheet', 'toast', 'fallback', 'floats'].forEach(k => { el[k] = $(k); });

  let sheetType = null;
  let confirmInfo = null;
  let shopTab = 'tools';
  let choices = [];
  let toastTimer = 0;
  let lastCombo = 0;
  let lastSheetHtml = '';

  /* ================= 小工具 ================= */
  function toast(msg) {
    if (!msg) return;
    el.toast.textContent = msg;
    el.toast.hidden = false;
    el.toast.style.animation = 'none';
    void el.toast.offsetWidth;
    el.toast.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.hidden = true; }, 1700);
  }

  function setScreen(name) {
    el.screenStart.hidden = name !== 'start';
    el.screenCoin.hidden = name !== 'coin';
    el.screenXp.hidden = name !== 'xp';
    el.screenShop.hidden = name !== 'shop';
    el.linkBack.hidden = name !== 'start';   /* 返回合集只在开始界面出现，进入玩法后右上角只有设置 / 关于 */
    el.hud.hidden = name !== 'hud';
    if (name === 'hud') el.floats.innerHTML = '';
  }

  /* ================= 开始界面 ================= */
  function refreshStart() {
    const cs = G.coinSave(), xs = G.xpSave();
    const slot = COIN_SLOTS.find(s => s.id === G.activeSlot());
    el.startRecords.innerHTML =
      `<span>🪙 金币玩法 · <b>${fmtNum(cs.coins)}</b> 草币</span>` +
      `<span>✦ 经验玩法 · <b>${fmtNum(xs.dust)}</b> 星屑</span>` +
      `<span>最高分 <b>${fmtNum(xs.bestScore)}</b></span>` +
      `<span>最高等级 <b>Lv${xs.bestLevel}</b></span>`;
    const m = findMap(cs.mapId);
    el.startMeta.textContent = `${APP.version} · 金币玩法当前：${m.name} / ${cs.tool ? findTool(cs.tool).name : '小镰刀'}（${slot ? slot.name : '自动存档'}）`;
  }

  /* ================= 金币玩法主界面（第二层菜单：存档 + 升级与工具 + 进田） ================= */
  function refreshCoinHub() {
    const cs = G.coinSave();
    const slotInfo = G.slotInfo();
    const active = G.activeSlot();
    el.coinPillNum.textContent = fmtNum(cs.coins);
    el.slotList.innerHTML = slotInfo.map(s => {
      const sv = s.save;
      const on = s.id === active ? ' on' : '';
      const sum = s.exists
        ? `<div class="slot-stats"><span>🪙 ${fmtNum(sv.coins)}</span><span>🛠 ${findTool(sv.tool).name}</span><span>🌾 ${fmtMap(sv.mapId)}</span><span>收割 ${sv.harvests} 次</span></div>`
        : `<div class="slot-stats dim">空槽位 · 选择后从零开始（小镰刀 / 迷你田）</div>`;
      return `<div class="slot-card${on}" data-slot="${s.id}">
        <div class="slot-head"><b>${s.name}</b>${s.auto ? '<span class="tag">自动保存</span>' : ''}${s.id === active ? '<span class="tag eq">当前使用</span>' : ''}</div>
        <div class="slot-desc">${s.desc}</div>
        ${sum}
        <div class="slot-btns">
          <button class="btn sm${s.id === active ? ' on' : ''}" data-act="pick-slot" data-id="${s.id}" type="button">${s.id === active ? '✓ 使用中' : '选择此存档'}</button>
          ${s.exists && !s.auto ? `<button class="btn sm danger" data-act="clear-slot" data-id="${s.id}" type="button">清空</button>` : ''}
        </div>
      </div>`;
    }).join('');
    const m = findMap(cs.mapId), t = findTool(cs.tool);
    const st = G.coinStats();
    el.coinHubSummary.innerHTML =
      `<div class="hub-line"><span class="hub-k">当前存档</span><b>${slotInfo.find(s => s.id === active).name}</b></div>` +
      `<div class="hub-line"><span class="hub-k">当前田地</span><b>${m.name}</b> <span class="dim">${m.desc}${cs.maps[m.id] ? '' : ' · 未解锁'}</span></div>` +
      `<div class="hub-line"><span class="hub-k">当前工具</span><b>${t.icon} ${t.name}${cs.tools[t.id] > 1 ? ' Lv' + cs.tools[t.id] : ''}</b> <span class="dim">割力 ${st.power.toFixed(1)} · 攻速 ${st.rate.toFixed(2)}/秒 · 割幅 ${st.range.toFixed(2)}</span></div>` +
      `<div class="hub-line"><span class="hub-k">已解锁</span><span class="dim">${TOOLS.filter(x => cs.unlocked[x.id]).map(x => x.name).join('、')} ｜ 田地：${MAPS.filter(x => cs.maps[x.id]).map(x => x.name).join('、')}</span></div>` +
      `<div class="hub-line"><span class="hub-k">道具栏</span><span class="dim">${barSummary(cs)}</span></div>`;
  }
  function barSummary(save) {
    const bar = Array.isArray(save.itemBar) ? save.itemBar : [];
    const parts = [];
    for (let i = 0; i < ITEM_BAR_SLOTS; i++) {
      const it = ITEMS.find(x => x.id === bar[i]);
      parts.push(it ? `${i + 1}格 ${it.icon}${it.name}×${(save.items && save.items[it.id]) || 0}` : `${i + 1}格 空`);
    }
    return parts.join(' ｜ ');
  }
  function fmtMap(id) { return findMap(id).name; }

  /* ================= 经验玩法主界面（二级设置菜单） ================= */
  function refreshXpHub() {
    const xs = G.xpSave();
    el.dustPillNum.textContent = fmtNum(xs.dust);
    const seg = (key, items, cur) => `<div class="seg">${items.map(it =>
      `<button class="btn sm${cur === it.id ? ' on' : ''}" data-act="xp-opt" data-key="${key}" data-id="${it.id}" type="button">${it.name}${it.lock ? ' 🔒' : ''}</button>`).join('')}</div>`;
    const dur = XP_DURATIONS.map(d => ({ id: String(d.sec), name: d.name }));
    const diffs = XP_DIFFS.map(d => ({ id: d.id, name: d.name }));
    const maps = MAPS.map(m => ({ id: m.id, name: m.name }));
    const tools = TOOLS.map(t => ({ id: t.id, name: `${t.icon} ${t.name}`, lock: !xs.unlocked[t.id] }));
    const curDiff = findXpDiff(xs.diff);
    el.xpOpts.innerHTML =
      `<div class="set-group"><div class="set-label">限时 <span class="dim">倒计时归零即结算，没割完的草不额外扣分</span></div>${seg('duration', dur, String(xs.duration))}</div>` +
      `<div class="set-group"><div class="set-label">难度 <span class="dim">${curDiff.desc}</span></div>${seg('diff', diffs, xs.diff)}</div>` +
      `<div class="set-group"><div class="set-label">场地大小 <span class="dim">经验玩法自选田块（无需解锁）</span></div>${seg('mapId', maps, xs.mapId)}</div>` +
      `<div class="set-group"><div class="set-label">初始工具 <span class="dim">🔒 需先在经验商店用星屑解锁；局内升级三选一可进化到下一把</span></div>${seg('tool', tools, xs.tool)}</div>` +
      `<div class="hub-summary"><div class="hub-line"><span class="hub-k">最高纪录</span><b>${fmtNum(xs.bestScore)} 分</b> <span class="dim">最高等级 Lv${xs.bestLevel} · 最高连斩 ${xs.bestCombo} · 已试炼 ${xs.runs} 次</span></div>` +
      `<div class="hub-line"><span class="hub-k">道具栏</span><span class="dim">${barSummary(xs)}</span></div></div>`;
  }

  /* ================= 升级与工具（金币 / 经验两套独立上下文） ================= */
  function refreshShop() {
    const ctx = G.shopCtx();
    const cs = G.coinSave(), xs = G.xpSave();
    const isXp = ctx === 'xp';
    const save = isXp ? xs : cs;
    el.shopTitle.textContent = isXp ? '经验商店 · 升级与工具' : '升级与工具 · 金币玩法';
    el.shopSub.textContent = isXp
      ? '用星屑永久强化经验玩法的开局属性、解锁初始工具；与金币玩法互不相通'
      : '用草币买工具 / 强化属性 / 解锁更大的田；都只作用于当前存档';
    el.shopWallet.className = 'coin-pill' + (isXp ? ' blue' : '');
    el.shopWallet.innerHTML = isXp ? `✦ <b>${fmtNum(xs.dust)}</b> 星屑` : `🪙 <b>${fmtNum(cs.coins)}</b>`;
    const tabs = isXp ? [['tools', '初始工具'], ['attrs', '属性'], ['items', '道具']] : [['tools', '工具'], ['attrs', '属性'], ['maps', '田地'], ['items', '道具']];
    if (!tabs.some(t => t[0] === shopTab)) shopTab = tabs[0][0];
    el.shopTabs.innerHTML = tabs.map(t => `<button class="btn sm${shopTab === t[0] ? ' on' : ''}" data-tab="${t[0]}" data-act="shop-tab" type="button">${t[1]}</button>`).join('');

    let html = '';
    if (shopTab === 'tools') {
      if (isXp) {
        html = TOOLS.map(t => {
          const info = xpToolActionInfo(xs, t.id);
          const btn = info.unlocked
            ? `<button class="btn sm${info.can ? '' : ' on'}" data-act="xp-tool" data-id="${t.id}" type="button" ${info.can ? '' : 'disabled'}>${info.label}</button>`
            : `<button class="btn sm${info.can ? ' primary' : ''}" data-act="xp-tool" data-id="${t.id}" type="button" ${info.can ? '' : 'disabled'}>${info.can ? '解锁' : '✦ ' + fmtNum(info.cost)}</button>`;
          return `<div class="shop-item${info.start ? ' on' : ''}">
            <div class="si-ico">${t.icon}</div>
            <div class="si-main">
              <div class="si-name">${t.name}<span class="lv${info.unlocked ? '' : ' locked'}">${info.unlocked ? (info.start ? '初始工具' : '已解锁') : '未解锁'}</span></div>
              <div class="si-desc">${t.desc}</div>
              <div class="si-stats">割力 ${t.power} · 攻速 ${t.rate}/秒 · 割幅 ${t.range} · 移速 ×${t.speedMul}</div>
            </div>
            <div class="si-btns">${btn}</div></div>`;
        }).join('');
        el.shopNote.textContent = '经验玩法开局用「初始工具」，局内升级三选一可进化到下一把工具；金币玩法的工具与这里无关。';
      } else {
        html = TOOLS.map(t => {
          const info = toolActionInfo(cs, t.id);
          const mainBtn = !info.unlocked
            ? `<button class="btn sm${info.can ? ' primary' : ''}" data-act="buy-tool" data-id="${t.id}" type="button" ${info.can ? '' : 'disabled'}>${info.can ? '解锁 🪙 ' + fmtNum(info.cost) : '🪙 ' + fmtNum(info.cost)}</button>`
            : (info.maxed
              ? `<span class="maxed">已满级</span>`
              : `<button class="btn sm${info.can ? '' : ''}" data-act="buy-tool" data-id="${t.id}" type="button" ${info.can ? '' : 'disabled'}>${info.label} 🪙 ${fmtNum(info.cost)}</button>`);
          const eqBtn = info.unlocked && !info.equipped
            ? `<button class="btn sm ghost" data-act="equip-tool" data-id="${t.id}" type="button">装备</button>` : '';
          const lvTxt = info.unlocked ? `Lv${info.lv}${info.equipped ? ' · 已装备' : ''}` : '未解锁';
          let stats;
          if (info.unlocked) {
            const tmp = { tool: t.id, tools: Object.assign({}, cs.tools, { [t.id]: info.lv }), attrs: {} };
            const cur = calcPreview(tmp), nxt = info.maxed ? null : calcPreview({ tool: t.id, tools: Object.assign({}, cs.tools, { [t.id]: info.lv + 1 }), attrs: {} });
            stats = `割力 ${cur.p.toFixed(1)}${nxt ? ' <span class="up">→ ' + nxt.p.toFixed(1) + '</span>' : ''} · 攻速 ${cur.r.toFixed(2)}${nxt ? ' <span class="up">→ ' + nxt.r.toFixed(2) + '</span>' : ''}/秒 · 割幅 ${cur.rg.toFixed(2)}${nxt ? ' <span class="up">→ ' + nxt.rg.toFixed(2) + '</span>' : ''}`;
          } else {
            stats = `割力 ${t.power} · 攻速 ${t.rate}/秒 · 割幅 ${t.range} · 移速 ×${t.speedMul}`;
          }
          return `<div class="shop-item${info.equipped ? ' on' : ''}${info.unlocked ? '' : ' locked'}">
            <div class="si-ico">${t.icon}</div>
            <div class="si-main">
              <div class="si-name">${t.name}<span class="lv${info.unlocked ? '' : ' locked'}">${lvTxt}</span></div>
              <div class="si-desc">${t.desc}</div>
              <div class="si-stats">${stats}</div>
            </div>
            <div class="si-btns">${mainBtn}${eqBtn}</div></div>`;
        }).join('');
        el.shopNote.textContent = '提示：高级工具解锁价很贵，前期先把草币花在手上这把工具和属性上，割得更快再攒钱换工具。';
      }
    } else if (shopTab === 'attrs') {
      const list = isXp ? XP_ATTRS : ATTRS;
      html = list.map(a => {
        const info = attrActionInfo(save, a.id, isXp ? 'xp' : 'coin');
        const unit = isXp ? '✦' : '🪙';
        const btn = info.maxed ? `<span class="maxed">已满级</span>`
          : `<button class="btn sm" data-act="buy-attr" data-id="${a.id}" type="button" ${info.can ? '' : 'disabled'}>升级 ${unit} ${fmtNum(info.cost)}</button>`;
        const cur = a.effect(info.lv), nxt = info.maxed ? '' : ` <span class="up">→ ${a.effect(info.lv + 1)}</span>`;
        const extra = a.id === 'drop' ? `<div class="si-desc">${isXp ? '经验玩法' : '金币玩法'}里道具草（疾风草 / 轻羽草 / 赤焰椒草 / 巨镰草 / 扩幅草 / 招财草）出现数量 +${info.lv * 10}%${info.maxed ? '' : ` → +${(info.lv + 1) * 10}%`}</div>` : '';
        return `<div class="shop-item">
          <div class="si-ico">${a.icon}</div>
          <div class="si-main">
            <div class="si-name">${a.name}<span class="lv">Lv${info.lv}${info.maxed ? ' · 满' : ''}</span></div>
            <div class="si-stats">${cur}${nxt}</div>${extra}
          </div>
          <div class="si-btns">${btn}</div></div>`;
      }).join('');
      el.shopNote.textContent = isXp ? '星屑来自经验玩法每次试炼结算（得分 ÷ 25000，向下取整；有得分至少 1 枚）；放弃不计。' : '属性永久生效并保存在当前存档里；「道具草」等级越高，田里出现的道具草越多。';
    } else if (shopTab === 'items') {
      const unit = isXp ? '✦' : '🪙';
      const bar = Array.isArray(save.itemBar) ? save.itemBar : [];
      html = ITEMS.map(it => {
        const info = itemActionInfo(save, it.id, isXp ? 'xp' : 'coin');
        const buyBtn = `<button class="btn sm${info.can ? ' primary' : ''}" data-act="buy-item" data-id="${it.id}" type="button" ${info.can ? '' : 'disabled'}>购买 ${unit} ${fmtNum(info.price)}</button>`;
        const slotBtns = [0, 1, 2].map(i => {
          const on = bar[i] === it.id;
          return `<button class="btn sm slot-assign${on ? ' on' : ''}" data-act="assign-item" data-id="${it.id}" data-slot="${i}" type="button" title="把该道具放入 / 取下道具栏第 ${i + 1} 格">${on ? '✓ ' : ''}栏${i + 1}</button>`;
        }).join('');
        const where = info.barSlot >= 0 ? `道具栏第 ${info.barSlot + 1} 格` : (info.owned > 0 ? '未放入道具栏' : '尚未购买');
        return `<div class="shop-item${info.barSlot >= 0 ? ' on' : ''}">
          <div class="si-ico">${it.icon}</div>
          <div class="si-main">
            <div class="si-name">${it.name}<span class="lv">持有 ×${info.owned}</span></div>
            <div class="si-desc">${it.desc}</div>
            <div class="si-stats">一次性 · 局内按 1/2/3 或点 HUD 道具栏使用 · ${where}</div>
          </div>
          <div class="si-btns">${buyBtn}<div class="assign-row">${slotBtns}</div></div></div>`;
      }).join('');
      el.shopNote.textContent = isXp
        ? '经验玩法的一次性道具用星屑购买，只存进经验存档的道具栏（3 格），与金币玩法互不相通；进田后按 1/2/3 或点 HUD 道具栏使用，用一次少一个。'
        : '金币玩法的一次性道具用草币购买，只存进当前金币存档的道具栏（3 格）；进田后按 1/2/3 或点 HUD 道具栏使用，用一次少一个。点「栏1/栏2/栏3」可把道具放进或取下对应格。';
    } else {
      html = MAPS.map(m => {
        const info = mapActionInfo(cs, m.id);
        const btn = info.current
          ? `<button class="btn sm on" type="button" disabled>✓ 当前田地</button>`
          : info.unlocked
            ? `<button class="btn sm" data-act="buy-map" data-id="${m.id}" type="button">设为当前田</button>`
            : `<button class="btn sm${info.can ? ' primary' : ''}" data-act="buy-map" data-id="${m.id}" type="button" ${info.can ? '' : 'disabled'}>${info.can ? '解锁 🪙 ' + fmtNum(info.cost) : '🪙 ' + fmtNum(info.cost)} 解锁</button>`;
        const est = Math.floor(m.w / 0.5);
        return `<div class="shop-item${info.current ? ' on' : ''}${info.unlocked ? '' : ' locked'}">
          <div class="si-ico">${m.id === 'xs' ? '🌱' : m.id === 's' ? '🟩' : m.id === 'm' ? '🌾' : m.id === 'l' ? '🌿' : '🏞️'}</div>
          <div class="si-main">
            <div class="si-name">${m.name}<span class="lv${info.unlocked ? '' : ' locked'}">${info.unlocked ? (info.current ? '当前' : '已解锁') : '未解锁'}</span></div>
            <div class="si-desc">${m.desc} · 约 ${est}×${est} 丛（草越大株数越少），田越大硬草与稀有草越多、草币总量越高。</div>
          </div>
          <div class="si-btns">${btn}</div></div>`;
      }).join('');
      el.shopNote.textContent = '田地越大越难割完，但草币总量也越高；解锁与选择都作用于当前金币存档。草的大小在右上角「设置」里调整。';
    }
    el.shopList.innerHTML = html;
  }
  function calcPreview(save) {
    const tool = findTool(save.tool);
    const lv = Math.max(1, save.tools[tool.id] || 1) - 1;
    return { p: tool.power * (1 + 0.12 * lv), r: tool.rate * (1 + 0.05 * lv), rg: tool.range * (1 + 0.03 * lv) };
  }

  /* ================= 弹窗 ================= */
  function setSheet(html, type) {
    sheetType = type || null;
    lastSheetHtml = html || '';
    if (!html) { el.sheetMask.hidden = true; el.sheet.innerHTML = ''; return; }
    el.sheetMask.hidden = false;
    el.sheet.innerHTML = html;
    el.sheet.scrollTop = 0;
  }
  function closeSheet() { confirmInfo = null; setSheet(null, null); }

  function openSettings() {
    const s = G.settings();
    setSheet(
      `<div class="sheet-head"><h2>设置</h2><button class="btn ghost" data-act="close-sheet" type="button">✕</button></div>
      <div class="set-group">
        <div class="set-row"><span class="set-label">音效</span><button class="switch${s.sfx ? ' on' : ''}" data-act="toggle-sfx" type="button" aria-label="音效开关"></button></div>
        <div class="set-row"><span class="set-label">音量</span><input type="range" min="0" max="100" value="${Math.round(s.volume * 100)}" data-act="volume"></div>
      </div>
      <div class="set-group">
        <div class="set-label">草的大小 <span class="dim">影响草株高度与单株收益（金币 / 经验玩法通用）</span></div>
        <div class="seg">${GRASS_SIZES.map(g => `<button class="btn sm${s.grassId === g.id ? ' on' : ''}" data-act="set-grass" data-id="${g.id}" type="button">${g.name}</button>`).join('')}</div>
        <div class="hint">${findGrass(s.grassId).desc}${s.grassId !== 'm' ? '' : ''}。田地大小：金币玩法在「升级与工具 → 田地」里解锁；经验玩法在自己的主界面选场地。</div>
      </div>
      <div class="set-group">
        <div class="set-row"><span class="set-label">镜头震动 <span class="dim">暴击 / 割草时的轻微镜头反馈</span></span><button class="switch${s.shake ? ' on' : ''}" data-act="toggle-shake" type="button" aria-label="镜头震动开关"></button></div>
      </div>
      <div class="sheet-btns">
        <button class="btn danger sm" data-act="ask-clear-saves" type="button">清空全部存档</button>
      </div>`, 'settings');
  }

  function openAbout() {
    const kinds = KINDS.map(k => `<li><b style="color:#${k.color.toString(16).padStart(6, '0')}">${k.name}</b>：硬度 ${k.toughMin}–${k.toughMax}，收益 ×${k.yieldMul} · ${k.desc}</li>`).join('');
    const props = PROPS.map(p => `<li><b>${p.icon} ${p.name}</b>：${p.desc}</li>`).join('');
    const items = ITEMS.map(it => `<li><b>${it.icon} ${it.name}</b>（🪙 ${fmtNum(it.price)} / ✦ ${fmtNum(it.dust)}）：${it.desc}</li>`).join('');
    const bonusPct = Math.round(CLEAR_BONUS_RATE * 100), clearPct = Math.round(CLEAR_THRESHOLD * 100), radarPct = Math.round(RADAR_AT * 100);
    setSheet(
      `<div class="sheet-head"><h2>关于</h2><button class="btn ghost" data-act="close-sheet" type="button">✕</button></div>
      <div class="about-block">
        <h3>${APP.name} <span class="dim">3D 割草模拟</span></h3>
        <p>走进草田就会按攻速自动挥动工具割草，草越硬需要越高的割力（同一丛草可以多刀累计）。两种玩法完全独立，进度互相不共用：</p>
        <ul>
          <li><b>金币玩法</b>：经营一块草田。割草累计草币，已割比例达到 ${clearPct}% 即自动清空剩余草并按清场结算，额外 +${bonusPct}% 清场奖励；已割 ${radarPct}% 后右下角出现缩略图雷达高亮剩余草丛。在「升级与工具」里解锁 / 强化工具、升级 7 项永久属性、解锁更大的田、购买一次性道具；带自动存档 + 3 个独立存档槽。</li>
          <li><b>经验玩法</b>：限时试炼。割草得经验，升级三选一（7 种属性强化 + 4 档工具进化）；草丛几秒后复生；结算按得分发「星屑」，在独立经验商店解锁初始工具、强化开局属性、购买一次性道具。限时 / 难度 / 场地 / 初始工具都可自选。</li>
          <li><b>一次性道具</b>：商店买到后存进对应存档的 3 格道具栏，局内按数字键 1 / 2 / 3 或点 HUD 道具栏使用，用一次消耗一个。</li>
        </ul>
        <div class="meta"><span>版本 <b>${APP.version}</b></span><span>作者 <b>${APP.author}</b></span></div>
        <a class="about-link" href="${APP.bilibili}" target="_blank" rel="noopener">联系我（B 站）：${APP.bilibili}</a>
      </div>
      <div class="about-block"><h3>道具草 <span class="dim">割到即触发短时增益，会在一段时间后重新长出来</span></h3><ul>${props}</ul></div>
      <div class="about-block"><h3>一次性道具 <span class="dim">共 ${ITEMS.length} 种 · 金币 / 经验各自独立商店与 3 格道具栏</span></h3><ul>${items}</ul></div>
      <div class="about-block"><h3>草的种类 <span class="dim">共 ${KINDS.length} 种普通草 + ${PROPS.length} 种道具草</span></h3><ul>${kinds}</ul></div>
      <div class="about-block">
        <h3>更新日志 <span class="dim">${APP.version}</span></h3>
        <div class="logentry cur">
          <div class="logver"><span class="ver">${APP.version}</span><span class="badge">当前</span><span class="dim">${APP.buildDate}</span></div>
          <ul>
            <li>金币商店价格整体上调：7 项永久属性首级价格 ×3（成长曲线不变），工具解锁价与强化价 ×2，让前期更耐玩。</li>
            <li>道具草新增「扩幅草」：割到后 10 秒内割草范围 ×1.5，带独立 3D 建模。</li>
            <li>新增一次性道具商店（金币用草币、经验用星屑，各自独立）与 3 格快捷道具栏：强力镰光 / 旋风清场 / 双倍收益卷轴 / 小型割草机 / 自动无人机；局内按 1 / 2 / 3 或点 HUD 道具栏使用，用完消耗。</li>
            <li>新增比小田更小的「迷你田」（16×16，开局即可用）作为早期过渡；清场奖励由 +20% 提高到 +${bonusPct}%。</li>
            <li>清空机制调整：已割达到 ${clearPct}% 即自动清掉场上剩余草并按清场结算发奖励；已割达到 ${radarPct}% 后右下角显示缩略图雷达，高亮剩余草丛与玩家位置。</li>
          </ul>
        </div>
        <div class="logentry">
          <div class="logver"><span class="ver">V0.0.7</span><span class="dim">2027-01-01</span></div>
          <ul>
            <li>金币玩法新增二级主界面：进入后先选存档（自动存档 + 3 个独立槽位）、再进农田；「升级与工具」放进了二级界面。</li>
            <li>田地大小移入「升级与工具 → 田地」，越大的田需要越多草币解锁。</li>
            <li>进入玩法后右上角只保留「设置」「关于」，「返回合集」只在开始界面提供。</li>
            <li>金币玩法与经验玩法彻底分开：各自独立存档、独立工具与属性、独立商店；经验玩法新增二级设置菜单（限时 / 难度 / 场地 / 初始工具）与星屑商店。</li>
            <li>工具解锁价与强化价大幅提高，前期以强化手上工具和属性为主。</li>
            <li>草丛种类从 4 种扩到 8 种：新增紫云英、露珠草、荆棘草、星辉草。</li>
            <li>新增 5 种道具草（疾风草 / 轻羽草 / 赤焰椒草 / 巨镰草 / 招财草），各有独立 3D 建模与短时增益。</li>
            <li>属性页新增「道具草」掉落概率升级（金币 / 经验各一套）。</li>
            <li>修复主界面背景草田镜头疯转的问题。</li>
          </ul>
        </div>
        <div class="logentry">
          <div class="logver"><span class="ver">V0.0.5</span><span class="dim">2027-01-01</span></div>
          <ul><li>首个版本：3D 草田、5 把工具、6 项属性、金币玩法与经验玩法、柔光玻璃界面、设置与关于。</li></ul>
        </div>
      </div>`, 'about');
  }

  function showLevelUp(list, level) {
    choices = list || [];
    const cards = choices.map((c, i) =>
      `<button class="lvup-card${c.kind === 'tool' ? ' tool' : ''}" data-act="choose" data-idx="${i}" type="button">
        <span class="lv-key">${i + 1}</span><span class="lv-ico">${c.icon}</span><b>${c.name}${c.kind === 'tool' ? ' · 进化' : ''}</b><em>${c.desc}</em></button>`).join('');
    setSheet(`<div class="lvup-head"><h2>升级！Lv${level}</h2><div class="sub">三选一 · 点击卡片或按 1 / 2 / 3</div></div><div class="lvup-cards">${cards}</div>`, 'levelup');
  }

  function showResult(r) {
    if (!r) return;
    if (r.mode === 'coin') {
      const slot = COIN_SLOTS.find(s => s.id === G.activeSlot());
      const pct = Math.round((r.bonusRate !== undefined ? r.bonusRate : CLEAR_BONUS_RATE) * 100);
      const reason = r.reason === 'clear'
        ? (r.autoCleared > 0 ? `已割达 ${Math.round(CLEAR_THRESHOLD * 100)}%，自动清掉剩余 ${fmtNum(r.autoCleared)} 丛！额外获得 +${pct}% 清场奖励` : `整块田清场！额外获得 +${pct}% 清场奖励`)
        : '提前收工 · 没有清场奖励';
      const sub = r.bonus > 0 ? `${reason}（+${fmtNum(r.bonus)}）` : reason;
      setSheet(
        `<div class="res-head"><h2>${r.reason === 'clear' ? '丰收结算' : '收工结算'}</h2><div class="sub">${sub}</div></div>
        <div class="res-grid">
          <div class="res-cell gold"><span>草币收入</span><b>+${fmtNum(r.total)}</b></div>
          <div class="res-cell"><span>割断草丛</span><b>${fmtNum(r.cuts)}</b></div>
          <div class="res-cell"><span>最高连斩</span><b>${fmtNum(r.maxCombo)}</b></div>
          <div class="res-cell"><span>挥割次数</span><b>${fmtNum(r.swings)}</b></div>
          <div class="res-cell"><span>道具草 / 道具</span><b>${r.props || 0} / ${r.itemsUsed || 0}</b></div>
          <div class="res-cell"><span>用时</span><b>${r.time.toFixed(1)}s</b></div>
        </div>
        <div class="hub-line"><span class="hub-k">🪙 草币余额</span><b>${fmtNum(r.coins)}</b> <span class="dim">已保存到「${slot ? slot.name : '自动存档'}」</span></div>
        <div class="sheet-btns">
          <button class="btn primary" data-act="result-retry" type="button">再开一局</button>
          <button class="btn" data-act="result-shop" type="button">去升级</button>
          <button class="btn ghost" data-act="result-hub" type="button">回金币主界面</button>
        </div>`, 'result');
    } else {
      if (r.abandon) {
        setSheet(
          `<div class="res-head"><h2>已放弃本局</h2><div class="sub">不计入纪录，也不获得星屑</div></div>
          <div class="sheet-btns">
            <button class="btn primary" data-act="result-retry" type="button">再来一局</button>
            <button class="btn ghost" data-act="result-hub" type="button">回经验主界面</button>
          </div>`, 'result');
        return;
      }
      const tag = (k) => r.rec && r.rec[k] ? '<span class="record-tag">新纪录</span>' : '';
      const diff = findXpDiff(r.diff);
      setSheet(
        `<div class="res-head"><h2>试炼结算</h2><div class="sub">${diff.name}难度 · 限时 ${r.duration} 秒 · ${r.reason === 'timeup' ? '时间到' : ''}</div></div>
        <div class="res-grid">
          <div class="res-cell blue"><span>得分</span><b>${fmtNum(r.score)}${tag('bestScore')}</b></div>
          <div class="res-cell"><span>等级</span><b>Lv${r.level}${tag('bestLevel')}</b></div>
          <div class="res-cell"><span>最高连斩</span><b>${fmtNum(r.maxCombo)}${tag('bestCombo')}</b></div>
          <div class="res-cell gold"><span>获得星屑</span><b>+${fmtNum(r.dust)}</b></div>
          <div class="res-cell"><span>割断草丛</span><b>${fmtNum(r.cuts)}</b></div>
          <div class="res-cell"><span>道具草</span><b>${r.props || 0}</b></div>
        </div>
        <div class="hub-line"><span class="hub-k">✦ 星屑余额</span><b>${fmtNum(r.dustTotal)}</b> <span class="dim">可在「经验商店」解锁初始工具、强化开局属性（与金币玩法无关）</span></div>
        <div class="sheet-btns">
          <button class="btn primary" data-act="result-retry" type="button">再来一局</button>
          <button class="btn" data-act="result-shop" type="button">去经验商店</button>
          <button class="btn ghost" data-act="result-hub" type="button">回经验主界面</button>
        </div>`, 'xp-result');
    }
  }

  function askConfirm(info) {
    confirmInfo = info;
    setSheet(
      `<div class="sheet-head"><h2>${info.title}</h2></div>
      <div class="about-block"><p>${info.text}</p></div>
      <div class="sheet-btns">
        <button class="btn ${info.danger ? 'danger' : 'primary'}" data-act="confirm-ok" type="button">${info.ok || '确定'}</button>
        <button class="btn ghost" data-act="confirm-cancel" type="button">取消</button>
      </div>`, 'confirm');
  }
  function confirmOk() {
    const fn = confirmInfo && confirmInfo.onOk;
    confirmInfo = null;
    setSheet(null, null);
    if (fn) fn();
  }
  function confirmCancel() {
    const fn = confirmInfo && confirmInfo.onCancel;
    confirmInfo = null;
    setSheet(null, null);
    if (fn) fn();
  }

  function openPause() {
    const S = G.game.state;
    const isXp = S.mode === 'xp';
    setSheet(
      `<div class="sheet-head"><h2>已暂停</h2><button class="btn ghost" data-act="close-sheet" type="button">✕</button></div>
      <div class="hint">游戏时间与移动都已冻结。${isXp ? '经验玩法倒计时已停住。' : '金币玩法没有倒计时，慢慢来。'}</div>
      <div class="sheet-btns">
        <button class="btn primary" data-act="resume" type="button">继续游戏</button>
        <button class="btn ghost" data-act="pause-end" type="button">${isXp ? '放弃本局' : '收工结算'}</button>
      </div>`, 'pause');
  }

  /* ================= HUD ================= */
  function showHud() {
    el.hud.hidden = false;
    lastCombo = 0;
    el.runHint.textContent = G.game.state.mode === 'xp' ? '走进草丛自动挥割 · 升级三选一 · 道具栏按 1 / 2 / 3 或点击使用' : '走进草丛自动挥割 · 割到发光的道具草触发增益 · 道具栏按 1 / 2 / 3 或点击使用';
    el.runHint.hidden = false;
    el.runHint.style.animation = 'none'; void el.runHint.offsetWidth; el.runHint.style.animation = '';
    el.btnEnd.textContent = G.game.state.mode === 'xp' ? '✓ 放弃' : '✓ 收工';
  }

  function updateHud() {
    const S = G.game.state;
    if (!S || !S.active || !S.run) return;
    const r = S.run, st = S.stats, f = S.field;
    const isXp = S.mode === 'xp';
    const fmap = MAPS.find(m => m.w === f.W) || MAPS[0];
    el.hudMode.textContent = isXp
      ? `经验玩法 · ${findXpDiff(S.diff.id).name} · ${fmap.name}`
      : `金币玩法 · ${fmap.name}`;
    el.hudMain.className = 'hud-main' + (isXp ? ' xp' : '');
    if (isXp) {
      el.hudMain.textContent = `✦ ${fmtNum(r.totalYield)}`;
      el.hudSub.textContent = `已割 ${fmtNum(r.cuts)} 丛 · 道具草 ${r.props} · 最高连斩 ${fmtNum(r.maxCombo)}`;
      el.xpBarWrap.hidden = false;
      el.hudLevel.textContent = `Lv${r.level} · 经验 ${Math.floor(r.xp)}/${r.need}`;
      el.xpBarFill.style.width = Math.min(100, r.xp / r.need * 100).toFixed(1) + '%';
      el.hudTimer.hidden = false;
      const tl = Math.max(0, S.timeLeft), m = Math.floor(tl / 60), s = Math.floor(tl % 60);
      el.timerText.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      el.hudTimer.classList.toggle('low', tl <= 20);
    } else {
      el.hudMain.textContent = `🪙 ${fmtNum(Math.floor(r.coins))}`;
      el.hudSub.textContent = `已割 ${fmtNum(r.cuts)} / ${fmtNum(f.total)} · 道具草 ${r.props} · 最高连斩 ${fmtNum(r.maxCombo)}`;
      el.xpBarWrap.hidden = true;
      el.hudTimer.hidden = true;
    }
    el.comboNum.textContent = fmtNum(r.combo);
    const mul = 1 + r.combo * (COMBO_STEP + (st.comboBonus || 0));
    el.comboMul.textContent = '×' + mul.toFixed(2);
    el.comboPill.classList.toggle('hot', r.combo >= 100);
    el.comboPill.hidden = r.combo <= 1;
    if (r.combo !== lastCombo) {
      lastCombo = r.combo;
      el.comboPill.classList.remove('pop'); void el.comboPill.offsetWidth; el.comboPill.classList.add('pop');
    }
    const tool = findTool(st.toolId);
    el.toolPill.innerHTML = st.toolLv > 1
      ? `${tool.icon} <b>${tool.name}</b> <span>Lv${st.toolLv}</span>`
      : `${tool.icon} <b>${tool.name}</b>${isXp ? ' <span>进化</span>' : ''}`;
    const buffs = G.game.activeBuffs();
    if (buffs.length) {
      el.hudBuffs.hidden = false;
      el.hudBuffs.innerHTML = buffs.map(b => `<span class="buff-chip" style="--c:#${b.color.toString(16).padStart(6, '0')}"><i>${b.icon}</i>${b.name}<b>${b.left.toFixed(1)}s</b></span>`).join('');
    } else {
      el.hudBuffs.hidden = true;
    }
    updateItemBar(S);
    updateRadar(S, f);
  }

  /* HUD 道具栏：3 格，显示按键号 / 图标 / 剩余数量，选方向时高亮提示 */
  function updateItemBar(S) {
    if (!el.itemBar) return;
    const kind = S.mode;
    const save = kind === 'xp' ? G.xpSave() : G.coinSave();
    const bar = Array.isArray(save.itemBar) ? save.itemBar : [];
    const items = save.items || {};
    const aim = G.aimingState ? G.aimingState() : null;
    const lastKey = el.itemBar.dataset.sig || '';
    const sig = JSON.stringify([kind, bar, ITEMS.map(it => items[it.id] || 0), aim && aim.slot]);
    if (sig === lastKey) return;
    el.itemBar.dataset.sig = sig;
    let html = '';
    for (let i = 0; i < ITEM_BAR_SLOTS; i++) {
      const it = ITEMS.find(x => x.id === bar[i]);
      const cnt = it ? (items[it.id] || 0) : 0;
      const aiming = aim && aim.slot === i && it;
      const cls = 'item-slot' + (it && cnt > 0 ? '' : ' empty') + (aiming ? ' aiming' : '');
      html += `<button class="${cls}" data-act="use-item" data-slot="${i}" type="button" title="${it ? it.name : '空道具栏'}">` +
        `<span class="is-key">${i + 1}</span>` +
        (it ? `<span class="is-ico">${it.icon}</span><span class="is-name">${aiming ? '选方向' : it.name}</span><span class="is-cnt">×${cnt}</span>` : `<span class="is-ico dim">＋</span><span class="is-name dim">空</span>`) +
        `</button>`;
    }
    el.itemBar.innerHTML = html;
  }

  /* 右下角缩略图雷达：金币玩法已割 ≥ RADAR_AT 时出现，高亮剩余草丛与玩家位置 */
  function updateRadar(S, f) {
    if (!el.radar || !el.radarCanvas) return;
    const show = S.mode === 'coin' && S.active && f && (f.total - f.remaining) / f.total >= RADAR_AT && f.remaining > 0;
    if (!show) { if (!el.radar.hidden) el.radar.hidden = true; return; }
    el.radar.hidden = false;
    const cv = el.radarCanvas, ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height, half = f.half, span = f.W;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(8, 20, 15, 0.62)';
    ctx.fillRect(0, 0, W, H);
    /* 剩余站立草丛：亮黄绿点 */
    ctx.fillStyle = '#ffe066';
    for (let i = 0; i < f.count; i++) {
      if (f.state[i] !== 0) continue;
      const x = (f.px[i] + half) / span * W;
      const y = (f.pz[i] + half) / span * H;
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    /* 玩家：白色圆点 + 外圈 */
    const pxw = (typeof G.playerPos === 'function') ? G.playerPos() : null;
    if (pxw) {
      const ux = (pxw.x + half) / span * W, uy = (pxw.z + half) / span * H;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(ux, uy, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(ux, uy, 6, 0, Math.PI * 2); ctx.stroke();
    }
    const pct = ((f.total - f.remaining) / f.total * 100).toFixed(0);
    el.radarText.textContent = `剩余 ${f.remaining} 丛 · 已割 ${pct}%`;
  }

  /* ================= 事件 ================= */
  function onAct(act, t, e) {
    switch (act) {
      case 'close-sheet':
        if (sheetType === 'pause') G.resume(); else if (sheetType !== 'levelup' && sheetType !== 'confirm') closeSheet();
        break;
      case 'toggle-sfx': G.setSetting('sfx', !G.settings().sfx); openSettings(); break;
      case 'toggle-shake': G.setSetting('shake', !G.settings().shake); openSettings(); break;
      case 'set-grass': G.setSetting('grassId', t.dataset.id); openSettings(); break;
      case 'ask-clear-saves':
        askConfirm({ title: '清空全部存档？', text: '金币玩法的 4 个存档（自动存档 + 3 个槽位）、经验玩法的星屑 / 商店 / 纪录，以及设置都会恢复默认，无法撤销。', ok: '确认清空', danger: true, onOk: () => G.clearAllSaves() });
        break;
      case 'pick-slot': G.selectSlot(t.dataset.id); break;
      case 'clear-slot': G.askClearSlot(t.dataset.id); break;
      case 'shop-tab': shopTab = t.dataset.tab; refreshShop(); break;
      case 'buy-tool': G.buyTool(t.dataset.id); break;
      case 'equip-tool': G.equipTool(t.dataset.id); break;
      case 'buy-attr': G.buyAttr(t.dataset.id); break;
      case 'buy-map': G.buyMap(t.dataset.id); break;
      case 'xp-tool': G.xpTool(t.dataset.id); break;
      case 'buy-item': G.buyItem(t.dataset.id); break;
      case 'assign-item': G.assignItem(t.dataset.id, Number(t.dataset.slot)); break;
      case 'use-item': G.useItemSlot(Number(t.dataset.slot)); break;
      case 'xp-opt':
        if (t.dataset.key === 'tool' && t.textContent.includes('🔒')) {
          toast('这把工具还没在经验商店解锁，先用星屑解锁它');
          return;
        }
        G.setXpOpt(t.dataset.key, t.dataset.id);
        break;
      case 'choose': G.choose(Number(t.dataset.idx)); break;
      case 'confirm-ok': confirmOk(); break;
      case 'confirm-cancel': confirmCancel(); break;
      case 'resume': G.resume(); break;
      case 'pause-end': G.requestEnd(); break;
      case 'result-retry': G.retry(); break;
      case 'result-shop': G.openShop(G.shopCtx()); break;
      case 'result-hub': G.backToHub(); break;
      default: break;
    }
  }
  el.sheet.addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    G.audioClick();
    onAct(t.dataset.act, t, e);
  });
  el.sheet.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.act === 'volume') G.setSetting('volume', Number(t.value) / 100);
  });

  $('topLinks').addEventListener('click', e => { if (e.target.closest('.glass-btn')) G.audioClick(); });
  el.btnSettings.addEventListener('click', () => openSettings());
  el.btnAbout.addEventListener('click', () => openAbout());
  el.btnCoin.addEventListener('click', () => G.showCoinHub());
  el.btnXp.addEventListener('click', () => G.showXpHub());
  el.btnCoinStart.addEventListener('click', () => G.startCoin());
  el.btnCoinShop.addEventListener('click', () => G.openShop('coin'));
  el.btnCoinBack.addEventListener('click', () => G.showStart());
  el.btnXpStart.addEventListener('click', () => G.startXp());
  el.btnXpShop.addEventListener('click', () => G.openShop('xp'));
  el.btnXpBack.addEventListener('click', () => G.showStart());
  el.btnShopBack.addEventListener('click', () => G.closeShop());
  const shopClick = e => {
    const t = e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    G.audioClick();
    onAct(t.dataset.act, t, e);
  };
  el.shopTabs.addEventListener('click', shopClick);
  el.shopList.addEventListener('click', shopClick);
  el.slotList.addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    G.audioClick();
    onAct(t.dataset.act, t, e);
  });
  el.xpOpts.addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    G.audioClick();
    onAct(t.dataset.act, t, e);
  });
  el.btnPause.addEventListener('click', () => G.openPause());
  el.btnEnd.addEventListener('click', () => G.requestEnd());
  el.itemBar.addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    G.audioClick();
    onAct(t.dataset.act, t, e);
  });

  window.addEventListener('keydown', e => {
    if (sheetType === 'levelup') {
      if (e.code === 'Digit1') G.choose(0);
      else if (e.code === 'Digit2') G.choose(1);
      else if (e.code === 'Digit3') G.choose(2);
      return;
    }
    if (sheetType === null && !el.hud.hidden && (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3')) {
      G.useItemSlot(Number(e.code.slice(-1)) - 1);
      return;
    }
    if (e.code === 'Escape') {
      if (sheetType === 'settings' || sheetType === 'about') closeSheet();
      else if (sheetType === null && !el.hud.hidden) G.openPause();
      else if (sheetType === 'pause') G.resume();
    } else if (e.code === 'KeyP' && sheetType === null && !el.hud.hidden) G.openPause();
  });

  return {
    setScreen, refreshStart, refreshCoinHub, refreshXpHub, refreshShop,
    openSettings, openAbout, openPause, closeSheet, askConfirm,
    showLevelUp, showResult, showHud, updateHud, toast,
    getSheetType() { return sheetType; },
    getShopTab() { return shopTab; },
    setShopTab(t) { shopTab = t; }
  };
}
