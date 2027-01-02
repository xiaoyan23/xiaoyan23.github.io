/* 割草 · 界面层：开始界面 / 金币玩法主界面（存档槽）/ 经验玩法主界面（二级设置菜单）/ 升级与工具（金币·经验两套上下文）
   以及 HUD、设置、关于、暂停、三选一、结算、确认弹窗、技能树面板、统计成就面板。只通过 G 提供的回调读写数据。 */
import {
  APP, MAPS, GRASS_SIZES, KINDS, PROPS, TOOLS, ATTRS, XP_ATTRS, XP_DURATIONS, XP_DIFFS,
  COMBO_STEP, ITEMS, ITEM_BAR_SLOTS, ITEM_BAR_BASE_SLOTS, CLEAR_BONUS_RATE, CLEAR_THRESHOLD, RADAR_AT,
  COMBO_EMBRACE, COMBOS, KING, KING_AFFIXES, BOSS_RESPAWN_XP, EVOLUTIONS, XP_SPECS, ACHIEVEMENTS,
  TOOL_MAX_LV, TOOL_LV, SKILL_PATHS, SKILL_NODES_PER_PATH, SKILL_FEATURE_AT, SKILL_POINTS_MAX, TOOL_SKILLS,
  skillPointsOf, skillSpent, skillTreeOf,
  findGrass, findMap, findTool, findXpDiff, findTheme, THEMES, REBIRTH, CODEX_CATS, CODEX_TOTAL,
  seasonOf, findSeason, findWeather, rebirthOf, TOOL_ACTIONS
} from './config.js';
import { QUALITY_MODES } from './quality.js';
import { COIN_SLOTS } from './save.js';
import { GUIDE_STEPS } from './meta.js';
import {
  fmtNum, toolActionInfo, attrActionInfo, mapActionInfo, xpToolActionInfo, itemActionInfo, achievementList, skillTreeView,
  barSlotActionInfo, themeActionInfo, codexView
} from './game.js';

const $ = id => document.getElementById(id);
const hex = c => '#' + Number(c).toString(16).padStart(6, '0');
const CORE_UI_NAME = { stone: '🪨 磐石核心', regen: '💚 再生核心', bounty: '🎁 丰饶核心', swift: '👣 疾行核心' };

export function createUi(G) {
  const el = {};
  ['screenStart', 'screenCoin', 'screenXp', 'screenShop', 'hud', 'linkBack', 'topLinks',
    'btnSettings', 'btnAbout', 'btnGuide', 'btnCoin', 'btnXp', 'btnSettings2',
    'startRecords', 'startMeta', 'coinPillNum', 'slotList', 'coinHubSummary', 'btnCoinStart', 'btnCoinShop', 'btnCoinBack',
    'btnCoinSkill', 'btnCoinStats', 'btnXpSkill', 'btnXpStats',
    'btnCoinCodex', 'btnCoinTheme', 'btnCoinReborn', 'btnXpCodex', 'btnXpTheme',
    'btnCoinSpirits', 'btnCoinFacilities', 'btnCoinOrders', 'btnCoinWorkshop', 'btnXpSpirits', 'btnXpOrders',
    'dustPillNum', 'xpOpts', 'btnXpStart', 'btnXpShop', 'btnXpBack',
    'shopTitle', 'shopSub', 'shopWallet', 'shopTabs', 'shopList', 'shopNote', 'btnShopBack',
    'hudMode', 'hudMain', 'hudSub', 'xpBarWrap', 'hudLevel', 'xpBarFill', 'hudTimer', 'timerText',
    'comboPill', 'comboNum', 'comboMul', 'comboEmbrace', 'toolPill', 'hudBuffs', 'runHint', 'btnPause', 'btnEnd',
    'itemBar', 'radar', 'radarCanvas', 'radarText', 'skillBtn', 'skillIco', 'skillName', 'skillCd',
    'toolActBtn', 'toolActIco', 'toolActName', 'toolActCd', 'startGuide',
    'sheetMask', 'sheet', 'toast', 'fallback', 'floats'].forEach(k => { el[k] = $(k); });

  let sheetType = null;
  let confirmInfo = null;
  let shopTab = 'tools';
  let choices = [];
  let secretChoices = [];
  let toastTimer = 0;
  let lastCombo = 0;
  let lastSheetHtml = '';
  let wsEdit = null;      /* 工坊编辑器状态：{ id, name, w, grid, palette } */
  let wsShare = null;     /* 正在展开分享码的地图 id */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

  const ic = (name, cls) => `<svg class="ico${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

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
    el.linkBack.hidden = name !== 'start';   /* 返回合集只在开始界面出现，进入玩法后右上角保留说明 / 设置 / 关于 */
    el.hud.hidden = name !== 'hud';
    if (name === 'hud') el.floats.innerHTML = '';
  }

  /* ================= 开始界面 ================= */
  function refreshStart() {
    const cs = G.coinSave(), xs = G.xpSave();
    const slot = COIN_SLOTS.find(s => s.id === G.activeSlot());
    const achCount = Math.max((cs.ach || []).length, 0), achXp = (xs.ach || []).length;
    const se = seasonOf(new Date());
  el.startRecords.innerHTML =
      `<span>${ic('coin')} 金币玩法 · <b>${fmtNum(cs.coins)}</b> 草币</span>` +
      `<span>${ic('spark')} 经验玩法 · <b>${fmtNum(xs.dust)}</b> 星屑</span>` +
      `<span>${se.icon} ${se.name}季 · ${se.desc}</span>` +
      `<span>最高分 <b>${fmtNum(xs.bestScore)}</b></span>` +
      `<span>${ic('crown')} 成就 <b>${achCount}+${achXp}</b>/${ACHIEVEMENTS.length * 2}</span>`;
    const m = findMap(cs.mapId);
    const ti = G.titleInfo ? G.titleInfo() : null;
    const tTxt = ti && ti.current ? ` · 称号：${ti.current.icon} ${ti.current.name}` : '';
    el.startMeta.textContent = `${APP.version} · 金币玩法当前：${m.name} / ${cs.tool ? findTool(cs.tool).name : '小镰刀'}（${slot ? slot.name : '自动存档'}）${tTxt}`;
    renderStartGuide();
  }
  /* 开始界面 · 新手 6 步引导卡（当前步骤高亮，完成领小奖励；说明里可关闭） */
  function renderStartGuide() {
    if (!el.startGuide) return;
    const gi = G.guideInfo ? G.guideInfo() : null;
    if (!gi || (!gi.active && !gi.claimable)) { el.startGuide.hidden = true; el.startGuide.innerHTML = ''; return; }
    el.startGuide.hidden = false;
    el.startGuide.dataset.step = String(gi.step);
    const cur = gi.steps[gi.step];
    const dots = gi.steps.map(s => `<span class="gd-dot${s.done ? ' done' : ''}${s.current ? ' cur' : ''}" title="${esc(s.name)}">${s.done ? '✓' : s.idx + 1}</span>`).join('');
    const claimBtn = gi.claimable ? `<button class="btn sm primary" data-act="guide-claim" type="button">领取引导奖励 +${fmtNum(gi.pending)} 草币</button>` : '';
    el.startGuide.innerHTML = `<div class="gd-head"><b>🌱 新手引导 ${gi.done ? '已完成' : (gi.step + 1) + '/' + gi.total}</b><span class="dim">完成每步领草币，共 6200</span></div>
      <div class="gd-dots">${dots}</div>
      <div class="gd-cur">${gi.active && cur ? `当前：<b>${esc(cur.name)}</b><span class="dim">（奖励 ${cur.reward} 草币）</span><div class="gd-hint">${esc(cur.hint)}</div>` : (gi.claimable ? '<b>🎉 引导全部完成，奖励可领取</b>' : '')}</div>
      ${claimBtn}
      ${gi.active ? '<button class="btn sm ghost" data-act="guide-off" type="button">跳过引导</button>' : ''}`;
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
        ? `<div class="slot-stats"><span>${ic('coin')} ${fmtNum(sv.coins)}</span><span>${ic('tool')} ${findTool(sv.tool).name}</span><span>${ic('sprout')} ${fmtMap(sv.mapId)}</span><span>收割 ${sv.harvests} 次</span></div>`
        : `<div class="slot-stats dim">空槽位 · 选择后从零开始（小镰刀 / 迷你田）</div>`;
      return `<div class="slot-card${on}" data-slot="${s.id}">
        <div class="slot-head"><b>${s.name}</b>${s.auto ? '<span class="tag">自动保存</span>' : ''}${s.id === active ? '<span class="tag eq">当前使用</span>' : ''}</div>
        <div class="slot-desc">${s.desc}</div>
        ${sum}
        <div class="slot-btns">
          <button class="btn sm${s.id === active ? ' on' : ''}" data-act="pick-slot" data-id="${s.id}" type="button">${s.id === active ? ic('check') + ' 使用中' : '选择此存档'}</button>
          ${s.exists && !s.auto ? `<button class="btn sm danger" data-act="clear-slot" data-id="${s.id}" type="button">清空</button>` : ''}
        </div>
      </div>`;
    }).join('');
    const m = findMap(cs.mapId), t = findTool(cs.tool);
    const st = G.coinStats();
    const sk = skillTreeOf(cs, t.id), pts = skillPointsOf(cs, t.id), spent = skillSpent(sk);
    const rb = rebirthOf(cs);
    const se = seasonOf(new Date());
    el.coinHubSummary.innerHTML =
      `<div class="hub-line"><span class="hub-k">当前存档</span><b>${slotInfo.find(s => s.id === active).name}</b></div>` +
      `<div class="hub-line"><span class="hub-k">当前田地</span><b>${m.name}</b> <span class="dim">${m.desc}${cs.maps[m.id] ? '' : ' · 未解锁'} · 田皮：${findTheme(cs.theme).icon}${findTheme(cs.theme).name}</span></div>` +
      `<div class="hub-line"><span class="hub-k">当前工具</span><b>${t.icon} ${t.name} Lv${cs.tools[t.id] || 1}</b> <span class="dim">技能点 ${spent}/${pts}${sk.ult ? ' · 终极已点亮' : ''} · 割力 ${st.power.toFixed(1)} · 攻速 ${st.rate.toFixed(2)}/秒 · 割幅 ${st.range.toFixed(2)}</span></div>` +
      `<div class="hub-line"><span class="hub-k">已解锁</span><span class="dim">${TOOLS.filter(x => cs.unlocked[x.id]).map(x => x.name).join('、')} ｜ 田地：${MAPS.filter(x => cs.maps[x.id]).map(x => x.name).join('、')}</span></div>` +
      `<div class="hub-line"><span class="hub-k">田契 / 季节</span><span class="dim">${ic('sprout')} 田契 ×${rb.tickets}/${rb.max}（收益 ×${rb.coinMul.toFixed(1)} · 割力 ×${rb.powerMul.toFixed(1)} · 攻速 ×${rb.rateMul.toFixed(2)}${rb.can ? ' · 可转生' : ''}）｜ ${se.icon}${se.name}季：${se.desc}</span></div>` +
      `<div class="hub-line"><span class="hub-k">道具栏</span><span class="dim">${barSummary(cs)}</span></div>` +
      metaSummaryLine();
  }
  function metaSummaryLine() {
    if (!G.spiritList || !G.facilityList || !G.ordersInfo) return '';
    const sp = G.spiritList().map(x => `${x.icon}${x.name}Lv${x.lv}`).join(' ');
    const fac = G.facilityList();
    const facLv = fac.reduce((s, f) => s + f.lv, 0), facMax = fac.length * 12;
    const oi = G.ordersInfo();
    const ready = oi.orders.filter(o => o.done && !o.claimed).length;
    const wi = G.workshopInfo ? G.workshopInfo() : { maps: [], max: 5 };
    const rep = oi.npcs.map(n => `${n.icon}Lv${n.rep.lv}`).join(' ');
    const ti = G.titleInfo ? G.titleInfo() : null;
    const coreN = G.coresInfo ? G.coresInfo().sockets.length : 0;
    return `<div class="hub-line"><span class="hub-k">田庄养成</span><span class="dim">${sp} ｜ 设施 ${facLv}/${facMax} 级 ｜ 村庄声望 ${rep} ｜ 待领订单 ${ready} ｜ 工坊地图 ${wi.maps.length}/${wi.max} ｜ 词缀核心 ${coreN}/3${ti && ti.current ? ' ｜ 称号 ' + ti.current.icon + ti.current.name : ''}</span></div>`;
  }
  function barSummary(save) {
    const bar = Array.isArray(save.itemBar) ? save.itemBar : [];
    const slots = Math.max(ITEM_BAR_BASE_SLOTS, Math.min(ITEM_BAR_SLOTS, save.barSlots || ITEM_BAR_BASE_SLOTS));
    const parts = [];
    for (let i = 0; i < ITEM_BAR_SLOTS; i++) {
      if (i >= slots) { parts.push(`${i + 1}格 ${ic('lock')}未解锁`); continue; }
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
      `<button class="btn sm${cur === it.id ? ' on' : ''}" data-act="xp-opt" data-key="${key}" data-id="${it.id}" type="button"${it.lock ? ' data-lock="1"' : ''}>${it.name}${it.lock ? ' ' + ic('lock') : ''}</button>`).join('')}</div>`;
    const dur = XP_DURATIONS.map(d => ({ id: String(d.sec), name: d.name }));
    const diffs = XP_DIFFS.map(d => ({ id: d.id, name: d.name }));
    const maps = MAPS.map(m => ({ id: m.id, name: m.name }));
    const tools = TOOLS.map(t => ({ id: t.id, name: `${t.icon} ${t.name}`, lock: !xs.unlocked[t.id] }));
    const curDiff = findXpDiff(xs.diff);
    const tid = xs.tool || 'sickle';
    const pts = skillPointsOf(xs, tid), spent = skillSpent(skillTreeOf(xs, tid));
    el.xpOpts.innerHTML =
      `<div class="set-group"><div class="set-label">限时 <span class="dim">倒计时归零即结算，没割完的草不额外扣分</span></div>${seg('duration', dur, String(xs.duration))}</div>` +
      `<div class="set-group"><div class="set-label">难度 <span class="dim">${curDiff.desc}</span></div>${seg('diff', diffs, xs.diff)}</div>` +
      `<div class="set-group"><div class="set-label">场地大小 <span class="dim">经验玩法自选田块（无需解锁）</span></div>${seg('mapId', maps, xs.mapId)}</div>` +
      `<div class="set-group"><div class="set-label">初始工具 <span class="dim">${ic('lock')} 需先在经验商店用星屑解锁；局内升级三选一到进化等级会出现该工具的两张专属进化分支卡（二选一本局锁定），每次升级本存档里该工具等级 +1（技能点 +1）</span></div>${seg('tool', tools, xs.tool)}</div>` +
      `<div class="hub-summary"><div class="hub-line"><span class="hub-k">最高纪录</span><b>${fmtNum(xs.bestScore)} 分</b> <span class="dim">最高等级 Lv${xs.bestLevel} · 最高连斩 ${xs.bestCombo} · 已试炼 ${xs.runs} 次</span></div>` +
      `<div class="hub-line"><span class="hub-k">工具技能树</span><b>${findTool(tid).name} Lv${xs.tools[tid] || 1}</b> <span class="dim">技能点 ${spent}/${pts}（经验存档独立记工具等级与加点）</span></div>` +
      `<div class="hub-line"><span class="hub-k">道具栏</span><span class="dim">${barSummary(xs)}</span></div>` +
      metaSummaryLine() + `</div>`;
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
    el.shopWallet.innerHTML = isXp ? ic('spark') + ` <b>${fmtNum(xs.dust)}</b> 星屑` : ic('coin') + ` <b>${fmtNum(cs.coins)}</b>`;
    const tabs = isXp ? [['tools', '初始工具'], ['attrs', '属性'], ['items', '道具']] : [['tools', '工具'], ['attrs', '属性'], ['maps', '田地'], ['items', '道具']];
    if (!tabs.some(t => t[0] === shopTab)) shopTab = tabs[0][0];
    el.shopTabs.innerHTML = tabs.map(t => `<button class="btn sm${shopTab === t[0] ? ' on' : ''}" data-tab="${t[0]}" data-act="shop-tab" type="button">${t[1]}</button>`).join('');

    let html = '';
    if (shopTab === 'tools') {
      if (isXp) {
        html = TOOLS.map(t => {
          const info = xpToolActionInfo(xs, t.id);
          const lv = (xs.tools && xs.tools[t.id]) || 1;
          const spent = skillSpent(skillTreeOf(xs, t.id)), pts = skillPointsOf(xs, t.id);
          const btn = info.unlocked
            ? `<button class="btn sm${info.can ? '' : ' on'}" data-act="xp-tool" data-id="${t.id}" type="button" ${info.can ? '' : 'disabled'}>${info.label}</button>`
            : `<button class="btn sm${info.can ? ' primary' : ''}" data-act="xp-tool" data-id="${t.id}" type="button" ${info.can ? '' : 'disabled'}>${info.can ? '解锁' : ic('spark') + ' ' + fmtNum(info.cost)}</button>`;
          const skBtn = info.unlocked
            ? `<button class="btn sm ghost" data-act="open-skill" data-kind="xp" data-id="${t.id}" type="button">${ic('tree')} 技能树 ${spent}/${pts}</button>` : '';
          return `<div class="shop-item${info.start ? ' on' : ''}">
            <div class="si-ico">${t.icon}</div>
            <div class="si-main">
              <div class="si-name">${t.name}<span class="lv${info.unlocked ? '' : ' locked'}">${info.unlocked ? `Lv${lv}（技能点 ${pts}）` : '未解锁'}</span></div>
              <div class="si-desc">${t.desc}</div>
              <div class="si-stats">割力 ${t.power} · 攻速 ${t.rate}/秒 · 割幅 ${t.range} · 移速 ×${t.speedMul}</div>
            </div>
            <div class="si-btns">${btn}${skBtn}</div></div>`;
        }).join('');
        el.shopNote.textContent = '经验玩法开局用「初始工具」，局内升级三选一：到进化等级会出现该工具的两张专属进化分支卡（二选一本局锁定），另有流派专精卡；每次升级本存档里该工具等级 +1（技能点 +1，可在「技能树」里点亮，最高 Lv52 + 终极节点）。';
      } else {
        html = TOOLS.map(t => {
          const info = toolActionInfo(cs, t.id);
          const mainBtn = !info.unlocked
            ? `<button class="btn sm${info.can ? ' primary' : ''}" data-act="buy-tool" data-id="${t.id}" type="button" ${info.can ? '' : 'disabled'}>${info.can ? '解锁 ' + ic('coin') + ' ' + fmtNum(info.cost) : ic('coin') + ' ' + fmtNum(info.cost)}</button>`
            : (info.maxed
              ? `<span class="maxed">已满级</span>`
              : `<button class="btn sm${info.can ? '' : ''}" data-act="buy-tool" data-id="${t.id}" type="button" ${info.can ? '' : 'disabled'}>${info.label} ${ic('coin')} ${fmtNum(info.cost)}</button>`);
          const eqBtn = info.unlocked && !info.equipped
            ? `<button class="btn sm ghost" data-act="equip-tool" data-id="${t.id}" type="button">装备</button>` : '';
          const skBtn = info.unlocked
            ? `<button class="btn sm ghost" data-act="open-skill" data-kind="coin" data-id="${t.id}" type="button">${ic('tree')} 技能树 ${skillSpent(skillTreeOf(cs, t.id))}/${skillPointsOf(cs, t.id)}</button>` : '';
          const lvTxt = info.unlocked ? `Lv${info.lv}/${TOOL_MAX_LV}${info.equipped ? ' · 已装备' : ''}` : '未解锁';
          let stats;
          if (info.unlocked) {
            const tmp = { tool: t.id, tools: Object.assign({}, cs.tools, { [t.id]: info.lv }), attrs: {} };
            const cur = calcPreview(tmp), nxt = info.maxed ? null : calcPreview({ tool: t.id, tools: Object.assign({}, cs.tools, { [t.id]: info.lv + 1 }), attrs: {} });
            stats = `割力 ${cur.p.toFixed(1)}${nxt ? ' <span class="up">→ ' + nxt.p.toFixed(1) + '</span>' : ''} · 攻速 ${cur.r.toFixed(2)}${nxt ? ' <span class="up">→ ' + nxt.r.toFixed(2) + '</span>' : ''}/秒 · 割幅 ${cur.rg.toFixed(2)}${nxt ? ' <span class="up">→ ' + nxt.rg.toFixed(2) + '</span>' : ''}`;
            stats += `<div class="si-desc">技能点 ${skillSpent(skillTreeOf(cs, t.id))}/${skillPointsOf(cs, t.id)} · 下一级费用 = 基础价 × 1.18^(Lv-1)</div>`;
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
            <div class="si-btns">${mainBtn}${eqBtn}${skBtn}</div></div>`;
        }).join('');
        el.shopNote.textContent = '提示：工具最高 Lv52，强化费用每级 ×1.18（Lv1→52 累计约 25,740×基础价）；每升 1 级得 1 个技能点（Lv1 给 1 点），点「技能树」分配三条路径与特性，三路 51 点满 + Lv52 可用第 52 点点亮终极节点。';
      }
    } else if (shopTab === 'attrs') {
      const list = isXp ? XP_ATTRS : ATTRS;
      html = list.map(a => {
        const info = attrActionInfo(save, a.id, isXp ? 'xp' : 'coin');
        const unit = isXp ? ic('spark') : ic('coin');
        const btn = info.maxed ? `<span class="maxed">已满级</span>`
          : `<button class="btn sm" data-act="buy-attr" data-id="${a.id}" type="button" ${info.can ? '' : 'disabled'}>升级 ${unit} ${fmtNum(info.cost)}</button>`;
        const cur = a.effect(info.lv), nxt = info.maxed ? '' : ` <span class="up">→ ${a.effect(info.lv + 1)}</span>`;
        const extra = a.id === 'drop' ? `<div class="si-desc">${isXp ? '经验玩法' : '金币玩法'}里道具草（疾风草 / 轻羽草 / 赤焰椒草 / 巨镰草 / 扩幅草 / 招财草）出现数量 +${info.lv * 10}%${info.maxed ? '' : ` → +${(info.lv + 1) * 10}%`}；同时生效两种会触发道具草组合</div>` : '';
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
      const unit = isXp ? ic('spark') : ic('coin');
      const kind = isXp ? 'xp' : 'coin';
      const bar = Array.isArray(save.itemBar) ? save.itemBar : [];
      const slots = Math.max(ITEM_BAR_BASE_SLOTS, Math.min(ITEM_BAR_SLOTS, save.barSlots || ITEM_BAR_BASE_SLOTS));
      const slotButtons = [
        [0, '1'], [1, '2'], [2, '3'], [3, '4'], [4, '5']
      ].map(([i, n]) => `<button class="btn sm slot-assign" data-act="assign-slot" data-slot="${i}" type="button">${i < slots ? '栏' + n : ic('lock') + '栏' + n}</button>`).join('');
      const barInfo = barSlotActionInfo(save, kind);
      const barBox = `<div class="shop-item bar-upgrade">
        <div class="si-ico">${ic('grid')}</div><div class="si-main"><div class="si-name">道具栏扩容 <span class="lv">${slots}/${ITEM_BAR_SLOTS} 格</span></div>
        <div class="si-desc">默认 3 格；可扩容到 4 / 5 格（第 4 格 20 万 ${ic('coin')} 或 800 ${ic('spark')}；第 5 格 200 万 ${ic('coin')} 或 6,000 ${ic('spark')}）。</div>
        <div class="si-stats">${barInfo.max ? '已扩到 5 格' : `下一格：第 ${barInfo.next} 格 · ${fmtNum(barInfo.cost)} ${unit}`}</div></div>
        <div class="si-btns">${barInfo.max ? '<span class="maxed">已满</span>' : `<button class="btn sm${barInfo.can ? ' primary' : ''}" data-act="buy-bar-slot" type="button" ${barInfo.can ? '' : 'disabled'}>扩容 ${unit} ${fmtNum(barInfo.cost)}</button>`}</div></div>
        <div class="shop-item"><div class="si-ico">${ic('orders')}</div><div class="si-main"><div class="si-name">双倍收益卷轴自动使用 <span class="lv">${save.autoDouble ? '已开启' : '未开启'}</span></div>
        <div class="si-desc">开启后，草王现身时若「双倍收益卷轴」在已解锁道具栏内且当前没有双倍收益，会自动消耗 1 张（每局最多触发对应次数）。</div></div>
        <div class="si-btns"><button class="btn sm${save.autoDouble ? ' on' : ''}" data-act="toggle-autodouble" type="button">${save.autoDouble ? ic('check') + ' 已开启' : '开启'}</button></div></div>`;
      html = ITEMS.map(it => {
        const info = itemActionInfo(save, it.id, kind);
        const buyBtn = `<button class="btn sm${info.can ? ' primary' : ''}" data-act="buy-item" data-id="${it.id}" type="button" ${info.can ? '' : 'disabled'}>购买 ${unit} ${fmtNum(info.price)}</button>`;
        const slotBtns = [0, 1, 2, 3, 4].map(i => {
          const on = bar[i] === it.id;
          const locked = i >= slots;
          return `<button class="btn sm slot-assign${on ? ' on' : ''}" data-act="assign-item" data-id="${it.id}" data-slot="${i}" type="button" ${locked ? 'disabled' : ''} title="${locked ? '先在下方扩容道具栏' : '把该道具放入 / 取下道具栏第 ' + (i + 1) + ' 格'}">${on ? ic('check') + ' ' : ''}${locked ? ic('lock') : '栏'}${i + 1}</button>`;
        }).join('');
        const where = info.barSlot >= 0 ? `道具栏第 ${info.barSlot + 1} 格` : (info.owned > 0 ? '未放入道具栏' : '尚未购买');
        return `<div class="shop-item${info.barSlot >= 0 ? ' on' : ''}">
          <div class="si-ico">${it.icon}</div>
          <div class="si-main">
            <div class="si-name">${it.name}<span class="lv">持有 ×${info.owned}</span></div>
            <div class="si-desc">${it.desc}</div>
            <div class="si-stats">一次性 · 局内按 ${slots >= 5 ? '1/2/3/4/5' : '1/2/3'} 或点 HUD 道具栏使用 · ${where}</div>
          </div>
          <div class="si-btns">${buyBtn}<div class="assign-row">${slotBtns}</div></div></div>`;
      }).join('');
      html = barBox + html;
      el.shopNote.textContent = isXp
        ? '经验玩法的一次性道具用星屑购买，只存进经验存档的道具栏（默认 3 格，可扩到 5 格）；进田后按数字键或点 HUD 道具栏使用，用一次少一个。'
        : '金币玩法的一次性道具用草币购买，只存进当前金币存档的道具栏（默认 3 格，可扩到 5 格）；进田后按数字键或点 HUD 道具栏使用，用一次少一个。点「栏1~栏5」可把道具放进或取下对应格（未解锁的格先扩容）。';
    } else {
      html = MAPS.map(m => {
        const info = mapActionInfo(cs, m.id);
        const btn = info.current
          ? `<button class="btn sm on" type="button" disabled>${ic('check')} 当前田地</button>`
          : info.unlocked
            ? `<button class="btn sm" data-act="buy-map" data-id="${m.id}" type="button">设为当前田</button>`
            : `<button class="btn sm${info.can ? ' primary' : ''}" data-act="buy-map" data-id="${m.id}" type="button" ${info.can ? '' : 'disabled'}>${info.can ? '解锁 ' + ic('coin') + ' ' + fmtNum(info.cost) : ic('coin') + ' ' + fmtNum(info.cost)} 解锁</button>`;
        const est = Math.floor(m.w / 0.5);
        const mb = (cs.bestByMap && cs.bestByMap[m.id]) || null;
        const best = mb ? `<div class="si-desc">最佳：${mb.time > 0 ? '最快 ' + mb.time + 's' : '未清场'} · 最高连斩 ${mb.combo || 0} · 最高草币 ${fmtNum(mb.coins || 0)}</div>` : '';
        return `<div class="shop-item${info.current ? ' on' : ''}${info.unlocked ? '' : ' locked'}">
          <div class="si-ico">${m.id === 'xs' ? '🌱' : m.id === 's' ? '🟩' : m.id === 'm' ? '🌾' : m.id === 'l' ? '🌿' : '🏞️'}</div>
          <div class="si-main">
            <div class="si-name">${m.name}<span class="lv${info.unlocked ? '' : ' locked'}">${info.unlocked ? (info.current ? '当前' : '已解锁') : '未解锁'}</span></div>
            <div class="si-desc">${m.desc} · 约 ${est}×${est} 丛（草越大株数越少），田越大硬草与稀有草越多、草币总量越高。</div>
            ${best}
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
    return { p: tool.power * (1 + TOOL_LV.power * lv), r: tool.rate * (1 + TOOL_LV.rate * lv), rg: tool.range * (1 + TOOL_LV.range * lv) };
  }

  /* ================= 弹窗 ================= */
  function setSheet(html, type) {
    /* 同一面板内重渲染（技能树选点 / 重置、草灵 / 设施升级、商店页内切换等）保留当前滚动位置；
       关闭弹窗或打开另一个面板时才回到顶部。 */
    const prevType = sheetType;
    const keepTop = !!type && type === prevType && !el.sheetMask.hidden ? el.sheet.scrollTop : 0;
    if (html && type && type !== prevType && type !== 'levelup' && type !== 'result' && type !== 'secret' && type !== 'confirm' && type !== 'pause') {
      if (G.audioSfx) G.audioSfx('panelOpen');
    } else if (!html && prevType && prevType !== 'levelup' && prevType !== 'result' && prevType !== 'secret' && prevType !== 'confirm' && prevType !== 'pause') {
      if (G.audioSfx) G.audioSfx('panelClose');
    }
    sheetType = type || null;
    lastSheetHtml = html || '';
    if (!html) { el.sheetMask.hidden = true; el.sheet.innerHTML = ''; return; }
    el.sheetMask.hidden = false;
    el.sheet.innerHTML = html;
    el.sheet.scrollTop = keepTop;
  }
  function closeSheet() { confirmInfo = null; setSheet(null, null); }

  /* ================= V0.1.3 田庄养成面板 ================= */
  function openSpirits() { renderSpirits(); }
  function renderSpirits() {
    const list = G.spiritList(), cs = G.coinSave(), xs = G.xpSave();
    const cards = list.map(s => {
      const badge = s.lv > 0 ? `<span class="lv">${s.stageName} · Lv${s.lv}/${s.max}</span>` : `<span class="lv">未孵化 · 0/${s.max}</span>`;
      let btns = '';
      if (s.maxed) btns = '<span class="maxed">已满级</span>';
      else {
        const canCoin = cs.coins >= s.coin, canDust = xs.dust >= s.dust;
        btns += `<button class="btn sm${canCoin ? ' primary' : ''}" data-act="spirit-up-coin" data-id="${s.id}" type="button" ${canCoin ? '' : 'disabled'}>花草币 ${ic('coin')} ${fmtNum(s.coin)}</button>`;
        if (s.dustUnlocked) btns += `<button class="btn sm${canDust ? ' primary' : ''}" data-act="spirit-up-dust" data-id="${s.id}" type="button" ${canDust ? '' : 'disabled'}>花星屑 ${ic('spark')} ${fmtNum(s.dust)}</button>`;
        else btns += `<span class="dim">Lv11 起可用星屑喂养</span>`;
      }
      return `<div class="shop-item meta-card"><div class="si-ico">${s.icon}</div><div class="si-main">
        <div class="si-name">${s.name}${badge}</div>
        <div class="si-desc">${s.desc}</div>
        <div class="si-desc dim">当前：${s.effect} · 阶段：1~6 幼生 / 7~13 成长（额外能力）/ 14~20 觉醒（再次强化）</div>
      </div><div class="si-btns">${btns}</div></div>`;
    }).join('');
    setSheet(`<div class="sheet-head"><h2>${ic('paw')} 草灵伙伴</h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
      <div class="hint">金币与经验玩法通用；每系最高 Lv20。Lv1~10 只用草币喂养，Lv11 起可改用星屑（二选一）。当前：${ic('coin')} ${fmtNum(cs.coins)} 草币 · ${ic('spark')} ${fmtNum(xs.dust)} 星屑</div>
      <div class="shop-list">${cards}</div>`, 'spirits');
  }
  function refreshSpirits() { if (sheetType === 'spirits') renderSpirits(); }

  function openFacilities() { renderFacilities(); }
  function renderFacilities() {
    const list = G.facilityList(), cs = G.coinSave();
    const total = list.reduce((s, f) => s + f.lv, 0), maxTotal = list.length * 12;
    const cards = list.map(f => {
      const can = cs.coins >= f.cost;
      const btn = f.maxed ? '<span class="maxed">已满级</span>'
        : `<button class="btn sm${can ? ' primary' : ''}" data-act="buy-facility" data-id="${f.id}" type="button" ${can ? '' : 'disabled'}>升级 ${ic('coin')} ${fmtNum(f.cost)}</button>`;
      return `<div class="shop-item meta-card"><div class="si-ico">${f.icon}</div><div class="si-main">
        <div class="si-name">${f.name}<span class="lv">Lv${f.lv}/${f.max}</span></div>
        <div class="si-desc">${f.desc}</div>
        <div class="si-desc dim">当前加成：${f.lv > 0 ? facilityEffectText(f.id, f.lv) : '尚未建造'}</div>
      </div><div class="si-btns">${btn}</div></div>`;
    }).join('');
    const ci = G.coresInfo ? G.coresInfo() : { cores: [], sockets: [], max: 3 };
    const sockHtml = `<div class="meta-sec core-box"><div class="set-label">💎 草王词缀核心镶嵌 <span class="dim">击败草王掉落核心；最多镶嵌 ${ci.max} 个，小幅常驻加成（三个同词缀也可叠）</span></div>
      <div class="core-sockets">${Array.from({ length: ci.max }).map((_, i) => {
        const s = ci.sockets[i];
        return s ? `<button class="core-slot on" data-act="unsocket-core" data-idx="${i}" type="button" title="点击卸下">${s.icon || '💎'} <b>${s.name}</b><small>${s.desc} · 点击卸下</small></button>`
          : `<div class="core-slot empty">＋ 空镶嵌孔 ${i + 1}</div>`;
      }).join('')}</div>
      <div class="core-list">${ci.cores.map(c => `<button class="core-chip${c.count > 0 ? '' : ' zero'}" data-act="socket-core" data-id="${c.id}" type="button" ${c.count > 0 ? '' : 'disabled'}>${c.icon} ${c.name} <b>×${c.count}</b><small>${c.desc}</small></button>`).join('')}</div>
      <div class="hint">核心来自草王击杀：磐石/再生/丰饶/疾行对应 4 种词缀；雾隐草王随机掉 1 个。镶嵌与卸下都不消耗核心。</div></div>`;
    setSheet(`<div class="sheet-head"><h2>${ic('home')} 田埂设施</h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
      <div class="hint">金币玩法专属，10 种设施 × 最高 Lv12（已建 ${total}/${maxTotal} 级）；全部用草币升级，匠人声望每级减价 1%（最高 -10%）。当前：${ic('coin')} ${fmtNum(cs.coins)} 草币</div>
      ${sockHtml}
      <div class="shop-list">${cards}</div>`, 'facilities');
  }
  function facilityEffectText(id, lv) {
    const map = {
      whetstone: `割力 +${(lv * 1.5).toFixed(1)}%`, compost: `草币收益 +${lv * 2}%`,
      irrigation: `道具草复生 -${lv * 3}%`, barn: `连斩保持 +${(lv * 0.2).toFixed(1)} 秒`,
      lantern: `割幅 +${(lv * 1.2).toFixed(1)}%`, cart: `道具草时长 +${lv * 2}%`,
      windmill: `每 ${(42 - 1.5 * lv).toFixed(1)} 秒吹割一次`, beehive: `道具草数量 +${lv * 3}%`,
      scaretape: `草王赏金 +${lv * 3}%`, threshing: `清场奖励 +${(lv * 0.5).toFixed(1)}%`
    };
    return map[id] || '';
  }
  function refreshFacilities() { if (sheetType === 'facilities') renderFacilities(); }

  function openOrders() { renderOrders(); }
  function renderOrders() {
    const info = G.ordersInfo(), cs = G.coinSave(), xs = G.xpSave();
    const npcsHtml = info.npcs.map(n => {
      const ri = n.rep, pct = ri.lv >= ri.max ? 100 : Math.round(ri.cur / ri.need * 100);
      return `<div class="meta-rep"><div class="mr-head"><b>${n.icon} ${n.name}</b><span class="tag">Lv${ri.lv}/${ri.max}</span></div>
        <div class="rep-bar"><i style="width:${pct}%"></i></div>
        <div class="si-desc dim">${n.perk} · 声望 ${ri.rep}${ri.lv >= ri.max ? '（已满级）' : `（本级 ${ri.cur}/${ri.need}）`}</div></div>`;
    }).join('');
    const ordersHtml = info.orders.map(o => {
      const npc = o.npcInfo, pct = Math.min(100, Math.round(o.progress / Math.max(1, o.target) * 100));
      const btn = o.claimed ? '<span class="maxed">已领取</span>'
        : o.done ? `<button class="btn sm primary" data-act="claim-order" data-idx="${o.idx}" type="button">领取奖励</button>`
          : `<span class="dim">${o.progress}/${o.target}</span>`;
      return `<div class="shop-item meta-card"><div class="si-ico">${npc ? npc.icon : ic('orders')}</div><div class="si-main">
        <div class="si-name">${npc ? npc.name : '村民'} · ${esc(o.label)}${o.done && !o.claimed ? '<span class="tag eq">可领取</span>' : ''}</div>
        <div class="si-desc">进度 ${o.progress}/${o.target} · 奖励 ${ic('coin')} ${fmtNum(o.rewardCoin)} + ${ic('spark')} ${fmtNum(o.rewardDust)} + ${o.rep} 声望</div>
        <div class="rep-bar"><i style="width:${pct}%"></i></div>
      </div><div class="si-btns">${btn}</div></div>`;
    }).join('');
    setSheet(`<div class="sheet-head"><h2>${ic('orders')} 村庄订单与声望</h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
      <div class="hint">每周 3 位村民各 1 个订单，按单局最高成绩结算；完成后手动领取。声望每 80 点升 1 级（最高 Lv10），被动加成自动生效。<br>本周 ${info.week} · 当前：${ic('coin')} ${fmtNum(cs.coins)} 草币 · ${ic('spark')} ${fmtNum(xs.dust)} 星屑</div>
      <div class="meta-sec">${npcsHtml}</div>
      <div class="sheet-head sub-head"><h3>本周订单</h3><button class="btn sm${info.canRefresh ? '' : ' on'}" data-act="refresh-orders" type="button" ${info.canRefresh ? '' : 'disabled'}>${info.canRefresh ? ic('refresh') + ' 刷新订单（每日 1 次）' : '今日已刷新'}</button></div>
      <div class="shop-list">${ordersHtml}</div>`, 'orders');
  }
  function refreshOrders() { if (sheetType === 'orders') renderOrders(); }

  function openWorkshop() { wsEdit = null; wsShare = null; renderWorkshop(); }
  function renderWorkshop(keepScroll) {
    const info = G.workshopInfo();
    const scroll = keepScroll ? el.sheet.scrollTop : 0;
    if (!wsEdit) {
      const cards = info.maps.map(m => {
        const shareBox = wsShare === m.id
          ? `<textarea id="wsShareOut" class="ws-code" readonly>${esc(G.encodeWorkshop(m.id) || '')}</textarea><div class="si-desc dim">复制上面分享码发给别人，对方在下方粘贴后点「导入分享码」即可</div>` : '';
        return `<div class="shop-item meta-card"><div class="si-ico">${ic('grid')}</div><div class="si-main">
          <div class="si-name">${esc(m.name)}<span class="lv">${m.w} 格田 · 草 ${m.grass} 格${m.props ? ' · 道具 ' + m.props : ''}${m.mech ? ' · 机关 ' + m.mech : ''}</span></div>
          <div class="si-desc">${m.bestClear ? `最佳清场 ${m.bestClear}s` : '尚未清场'} · 12×12 网格${m.firstReward ? ' · <span class="tag eq">首通奖励已领</span>' : ' · 首通 +500 草币 +15 星屑'}${m.challenge && (m.challenge.time || m.challenge.weather !== 'auto' || m.challenge.noItems) ? ` · 挑战：${m.challenge.time ? '限时 ' + m.challenge.time + 's' : ''}${m.challenge.weather !== 'auto' ? ' 固定' + (findWeather(m.challenge.weather).name) + '天' : ''}${m.challenge.noItems ? ' 禁道具' : ''}` : ''}</div>${shareBox}
        </div><div class="si-btns">
          <button class="btn sm primary" data-act="ws-play" data-id="${m.id}" type="button">${ic('play')} 开一局</button>
          <button class="btn sm" data-act="ws-edit" data-id="${m.id}" type="button">${ic('edit')} 编辑</button>
          <button class="btn sm ghost" data-act="ws-share" data-id="${m.id}" type="button">${ic('link')} 分享码</button>
          <button class="btn sm danger" data-act="ws-delete" data-id="${m.id}" type="button">删除</button>
        </div></div>`;
      }).join('');
      setSheet(`<div class="sheet-head"><h2>${ic('grid')} 草田工坊</h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
        <div class="hint">在 12×12 网格上自选 21 种格子（空地 / 8 种草 / 6 种道具草 / 5 种机关：石墙·风道·宝箱·泉眼·毒草，机关最多 ${info.mechMax} 格），可选 24 / 36 / 48 / 62 格田；地图可设挑战规则（限时 60/120/180 秒、固定天气、禁用道具），首通奖励 +500 草币 +15 星屑（每图一次）。最多保存 ${info.max} 张图（当前 ${info.maps.length}/${info.max}），分享码 GR2.（带挑战规则）/ GR1.（普通图）互通导入；开一局沿用金币玩法规则与养成加成。</div>
        <div class="sheet-btns"><button class="btn primary" data-act="ws-new" type="button" ${info.maps.length >= info.max ? 'disabled' : ''}>${ic('plus')} 新建地图</button></div>
        <div class="ws-import"><textarea id="wsImportInput" class="ws-code" placeholder="粘贴分享码（GR1. 或 GR2. 开头）"></textarea><button class="btn sm" data-act="ws-import" type="button">导入分享码</button></div>
        <div class="shop-list">${cards || '<div class="hint">还没有工坊地图，点「新建地图」开始画。</div>'}</div>`, 'workshop');
    } else {
      const e = wsEdit;
      const pal = info.chars.split('').map(ch => {
        const nm = info.charName(ch), cls = ch === '.' ? 'empty' : (info.mechChars && info.mechChars.indexOf(ch) >= 0 ? 'mech' : (ch >= 'a' ? 'prop' : 'grass'));
        return `<button class="ws-pal ${cls}${e.palette === ch ? ' on' : ''}" data-act="ws-palette" data-code="${ch}" type="button" title="${nm}">${ch === '.' ? '空' : (ch >= 'a' ? ch.toUpperCase() : ch)}<small>${nm}</small></button>`;
      }).join('');
      const cells = e.grid.split('').map((ch, i) => {
        const cls = ch === '.' ? 'empty' : (info.mechChars && info.mechChars.indexOf(ch) >= 0 ? 'mech' : (ch >= 'a' ? 'prop' : 'grass'));
        const label = ch === '.' ? '' : (info.mechChars && info.mechChars.indexOf(ch) >= 0 ? (info.mechNames[ch] || ch).slice(0, 1) : (ch >= 'a' ? ch.toUpperCase() : ch));
        return `<button class="ws-cell ${cls}" data-act="ws-cell" data-i="${i}" type="button" title="${i}：${info.charName(ch)}">${label}</button>`;
      }).join('');
      const grass = e.grid.split('').filter(c => c >= '0' && c <= '7').length;
      const props = e.grid.split('').filter(c => c >= 'a' && c <= 'f').length;
      const mech = e.grid.split('').filter(c => info.mechChars && info.mechChars.indexOf(c) >= 0).length;
      if (!e.challenge) e.challenge = info.defaultChallenge;
      const c = e.challenge;
      const wLabel = { auto: '自动随机', clear: '晴（无额外）', rain: '雨（随机落雷）', wind: '风（风车 ×1.5）', dusk: '雾（雾隐草王）' };
      const chalHtml = `<div class="meta-sec ws-challenge"><div class="set-label">工坊挑战规则 <span class="dim">可选；首通该图奖励 +500 草币 +15 星屑（每图一次）</span></div>
        <div class="set-row"><span class="set-label">限时</span><div class="seg">${[0, 60, 120, 180].map(s => `<button class="btn sm${(c.time || 0) === s ? ' on' : ''}" data-act="ws-time" data-v="${s}" type="button">${s ? s + ' 秒' : '不限时'}</button>`).join('')}</div></div>
        <div class="set-row"><span class="set-label">固定天气</span><div class="seg">${['auto', 'clear', 'rain', 'wind', 'dusk'].map(id => `<button class="btn sm${c.weather === id ? ' on' : ''}" data-act="ws-weather" data-v="${id}" type="button">${wLabel[id]}</button>`).join('')}</div></div>
        <div class="set-row"><span class="set-label">禁用一次性道具 <span class="dim">${c.noItems ? '已禁用（只靠工具与技能）' : '允许使用道具栏'}</span></span><button class="switch${c.noItems ? ' on' : ''}" data-act="ws-noitems" type="button" aria-label="禁用一次性道具"></button></div>
      </div>`;
      setSheet(`<div class="sheet-head"><h2>${ic('grid')} 草田工坊 · 编辑</h2><button class="btn ghost" data-act="ws-back" type="button" aria-label="关闭">${ic('close')}</button></div>
        <div class="set-group"><div class="set-label">地图名称</div><input id="wsNameInput" class="ws-name" maxlength="12" value="${esc(e.name)}" placeholder="地图名称（12 字内）"></div>
        <div class="set-group"><div class="set-label">田地尺寸</div><div class="seg">${info.sizes.map(s => `<button class="btn sm${e.w === s.w ? ' on' : ''}" data-act="ws-size" data-w="${s.w}" type="button">${s.name}</button>`).join('')}</div></div>
        <div class="set-group"><div class="set-label">画笔 <span class="dim">先选格子类型，再点下方网格；当前：${info.charName(e.palette)}</span></div><div class="ws-palette">${pal}</div></div>
        <div class="ws-grid">${cells}</div>
        <div class="hint">草地 ${grass} 格 · 道具草 ${props} 格 · 机关格 ${mech}/${info.mechMax}（石墙挡路 / 风道加速 / 宝箱给奖励 / 泉眼周期割草 / 毒草减速掉连斩）· 至少 8 格草才能保存 · 剩余空地 ${144 - grass - props - mech} 格</div>
        ${chalHtml}
        <div class="sheet-btns">
          <button class="btn primary" data-act="ws-save" type="button">${ic('save')} 保存</button>
          <button class="btn" data-act="ws-save-play" type="button">${ic('save')} 保存并开一局</button>
          <button class="btn ghost" data-act="ws-fill" type="button">全填嫩草</button>
          <button class="btn ghost" data-act="ws-back" type="button">${ic('back')} 返回列表</button>
        </div>`, 'workshop');
    }
    if (keepScroll) el.sheet.scrollTop = scroll;
  }

  function openSettings() {
    const s = G.settings();
    setSheet(
      `<div class="sheet-head"><h2>设置</h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
      <div class="set-group">
        <div class="set-row"><span class="set-label">音效</span><button class="switch${s.sfx ? ' on' : ''}" data-act="toggle-sfx" type="button" aria-label="音效开关"></button></div>
        <div class="set-row"><span class="set-label">音量</span><input type="range" min="0" max="100" value="${Math.round(s.volume * 100)}" data-act="volume"></div>
      </div>
      <div class="set-group">
        <div class="set-label">画质 <span class="dim">自动：检测到软件渲染或触屏设备自动切低画质；点击后立即生效，下一局生效</span></div>
        <div class="seg" id="qualitySeg">${QUALITY_MODES.map(q => `<button class="btn sm${s.quality === q.id ? ' on' : ''}" data-act="set-quality" data-id="${q.id}" type="button">${q.name}</button>`).join('')}</div>
        <div class="hint">当前生效：${G.qualityInfo ? (G.qualityInfo().effective === 'low' ? '低画质' : '高画质') + (s.quality === 'auto' ? '（自动）' : '（手动）') : ''}。低画质：关闭阴影、草叶渲染密度 ×0.6、像素比上限 1（逻辑株数与收益不变）；触屏设备摇杆 / 道具栏布局自动适配，不会和技能键重叠。</div>
      </div>
      <div class="set-group">
        <div class="set-label">草的大小 <span class="dim">影响草株高度与单株收益（金币 / 经验玩法通用）</span></div>
        <div class="seg">${GRASS_SIZES.map(g => `<button class="btn sm${s.grassId === g.id ? ' on' : ''}" data-act="set-grass" data-id="${g.id}" type="button">${g.name}</button>`).join('')}</div>
        <div class="hint">${findGrass(s.grassId).desc}。田地大小：金币玩法在「升级与工具 → 田地」里解锁；经验玩法在自己的主界面选场地。</div>
      </div>
      <div class="set-group">
        <div class="set-row"><span class="set-label">镜头震动 <span class="dim">暴击 / 割草时的轻微镜头反馈</span></span><button class="switch${s.shake ? ' on' : ''}" data-act="toggle-shake" type="button" aria-label="镜头震动开关"></button></div>
        <div class="set-row"><span class="set-label">震动强度 <span class="dim">${s.vibration ?? 100}%</span></span><input type="range" min="0" max="150" value="${s.vibration ?? 100}" data-act="vibration"></div>
      </div>
      <div class="set-group">
        <div class="set-label">操作与无障碍 <span class="dim">左手模式、UI 缩放、高对比度、手柄（左摇杆移动 / A 技能 / B-X-Y 道具 / Start 暂停）</span></div>
        <div class="set-row"><span class="set-label">左手模式 <span class="dim">摇杆与主要按钮左右互换</span></span><button class="switch${s.lefty ? ' on' : ''}" data-act="toggle-lefty" type="button" aria-label="左手模式"></button></div>
        <div class="set-row"><span class="set-label">高对比度 <span class="dim">强化文字与按钮边框对比</span></span><button class="switch${s.highContrast ? ' on' : ''}" data-act="toggle-contrast" type="button" aria-label="高对比度"></button></div>
        <div class="set-label">UI 缩放</div>
        <div class="seg">${[80, 100, 125].map(v => `<button class="btn sm${(s.uiScale || 100) === v ? ' on' : ''}" data-act="set-uiscale" data-id="${v}" type="button">${v}%</button>`).join('')}</div>
        <div class="hint">手柄通过浏览器 Gamepad API 原生支持，插上即可用。高对比度同时会加深文字与按钮边框，方便色弱辨识。</div>
      </div>
      <div class="hint">操作说明：键盘 WASD / 方向键移动、E 主动技能、空格或鼠标右键 工具基础动作、1–5 使用道具栏、Esc 暂停；手柄左摇杆移动、A 技能、B/X/Y 道具栏 1/2/3、Start 暂停。</div>
      <div class="sheet-btns">
        <button class="btn danger sm" data-act="ask-clear-saves" type="button">清空全部存档</button>
      </div>`, 'settings');
  }

  /* ---- 说明页（玩法、操作、数值与系统说明） ---- */
  function openGuide() {
    const kinds = KINDS.map(k => `<li><b style="color:${hex(k.color)}">${k.name}</b>：硬度 ${k.toughMin}–${k.toughMax}，收益 ×${k.yieldMul} · ${k.desc}</li>`).join('');
    const props = PROPS.map(p => `<li><b>${p.icon} ${p.name}</b>：${p.desc}</li>`).join('');
    const items = ITEMS.map(it => `<li><b>${it.icon} ${it.name}</b>（草币 ${fmtNum(it.price)} / 星屑 ${fmtNum(it.dust)}）：${it.desc}</li>`).join('');
    const bonusPct = Math.round(CLEAR_BONUS_RATE * 100), clearPct = Math.round(CLEAR_THRESHOLD * 100), radarPct = Math.round((RADAR_AT || 0) * 100);
    const emb = COMBO_EMBRACE.map(e =>
      `<li><b>连斩 ${e.at} → ${e.icon} ${e.name}</b>：持续 ${e.dur} 秒，移速 ×${e.mods.speedMul}、攻速 ×${e.mods.rateMul}${e.mods.rangeMul ? '、割幅 ×' + e.mods.rangeMul : ''}；断连（连斩清零）立刻结束并归零。</li>`).join('');
    const combos = COMBOS.map(c => {
      const pd = c.pair.map(b => { const d = PROPS.find(p => p.buff === b); return d ? d.name : (b === 'double' ? '双倍收益' : b); });
      return `<li><b>${c.icon} ${c.name}</b>（${pd.join(' + ')}）：${c.desc}</li>`;
    }).join('');
    const evoHtml = TOOLS.map(t => {
      const ev = EVOLUTIONS[t.id];
      if (!ev) return '';
      return `<li><b>${t.icon} ${t.name}</b>（局内 Lv${ev.lv} 起三选一出现两张专属分支卡，二选一本局锁定）：${ev.branches.map(b => `<b>${b.icon} ${b.name}</b>（${b.desc}）`).join(' ／ ')}</li>`;
    }).join('');
    const specs = XP_SPECS.map(s => `<li><b>${s.icon} ${s.name}</b>：${s.desc}</li>`).join('');
    const featHtml = TOOLS.map(t => {
      const sk = TOOL_SKILLS[t.id];
      const cells = SKILL_PATHS.map(p => SKILL_FEATURE_AT.map(idx => {
        const f = sk[p.id][idx];
        const opts = f.choices.map(c => `${c.icon}${c.name}${c.active ? '（主动）' : ''}`).join(' / ');
        return `<span class="about-feat"><b>${p.name}·${idx}</b> ${opts}</span>`;
      }).join('')).join('');
      return `<li><b>${t.icon} ${t.name}</b>：${cells} <span class="about-feat"><b>终极</b> ${sk.ult.icon}${sk.ult.name}</span></li>`;
    }).join('');
    const achs = ACHIEVEMENTS.map(a => `<li><b>${a.icon} ${a.name}</b>：${a.desc} —— 奖励草币 ${a.coin} / 星屑 ${a.dust}（按所在玩法发放对应货币）</li>`).join('');
    const featIdx = SKILL_FEATURE_AT.join(' / ');
    setSheet(
      `<div class="sheet-head"><h2>${ic('guide')} 说明</h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
      <div class="about-block">
        <h3>玩法与操作 <span class="dim">两种玩法进度互相独立</span></h3>
        <p>走进草田就会按攻速自动挥动工具割草，草越硬需要越高的割力（同一丛草可以多刀累计）。项目介绍、版本与更新日志见右上角「关于」。</p>
        <ul>
          <li><b>金币玩法</b>：经营一块草田。从 16×16 迷你田起步，割草累计草币，已割比例达到 ${clearPct}% 即自动清空剩余草并按清场结算，额外 +${bonusPct}% 清场奖励；已割 ${radarPct}% 后右下角出现缩略图雷达高亮剩余草丛（草王用红点标出）。在「升级与工具」里解锁 / 强化工具（最高 Lv${TOOL_MAX_LV}）、升级永久属性、解锁更大的田（小田 / 中田 / 大田 / 超级田）、购买一次性道具、进「技能树」；带自动存档 + 3 个独立存档槽。</li>
          <li><b>经验玩法</b>：限时试炼。割草得经验，升级三选一：普通强化 + 流派专精卡 + 到进化等级时该工具的两张专属进化分支卡（二选一本局锁定）；草丛几秒后复生；结算按得分发「星屑」，在独立经验商店解锁初始工具、强化开局属性、购买一次性道具。经验玩法也接同一套工具技能树，但经验存档记自己的工具等级：初始 Lv1 给 1 点，局内每升 1 级该工具等级 +1（技能点 +1）。</li>
          <li><b>一次性道具</b>：商店买到后存进对应存档的道具栏（默认 3 格，可扩容到 5 格），局内按数字键 1–5 或点 HUD 道具栏使用，用一次消耗一个。</li>
          <li><b>操作方式</b>：键盘 WASD / 方向键移动、E 主动技能、1–5 使用道具栏、Esc 暂停；触屏左下摇杆移动、右下主动技能键与道具栏；手柄左摇杆移动、A 技能、B/X/Y 道具栏 1/2/3、Start 暂停。</li>
        </ul>
      </div>
      <div class="about-block"><h3>连斩奖励 · 割意 <span class="dim">同一波连续割草不断，连斩越高倍率越高</span></h3><ul>${emb}</ul></div>
      <div class="about-block"><h3>草王 <span class="dim">每块田 1 株 · 大额赏金</span></h3>
        <ul><li>已割比例达到 <b>${Math.round(KING.spawnAt * 100)}%</b> 时必刷 1 株「草王」：从剩余站立草中随机挑一株变异，体积 ×${KING.scale}、硬度 <b>${KING.hp}</b>，可被多刀、道具与主动技能累计伤害。</li>
        <li>割倒后立刻获得赏金 = max(${KING.rewardMin}, 本局已得收益 × ${Math.round(KING.rewardRate * 100)}%)，并<b>必掉 ${KING.dropProps} 个道具草</b>（随机种类，掉在草王周围）。</li>
        <li>清场前先把草王割倒拿赏金更划算（它算 1 株站立草）；若已割到 ${clearPct}% 触发自动清场时草王还在场，会把它一并割倒并照常发赏金（掉出的道具草随清场一并消失）。经验玩法里草王被割倒后 ${BOSS_RESPAWN_XP} 秒可再刷；金币玩法雷达上以<b>红点</b>标出草王位置。</li></ul>
      </div>
      <div class="about-block"><h3>工具技能树 <span class="dim">Lv${TOOL_MAX_LV} · ${SKILL_PATHS.length} 路 × ${SKILL_NODES_PER_PATH} 节点 + 终极节点 · 每把工具 12 组二选一特性（共 60 组 / 120 个特性）</span></h3>
        <ul>
          <li><b>点数</b>：工具最高 Lv${TOOL_MAX_LV}（含 Lv1）。Lv1 给 1 点，每升 1 级再 +1 点，满级共 ${SKILL_POINTS_MAX} 点（点数 = 等级）。重置技能免费返还全部已用点，已选特性可重选。</li>
          <li><b>三路与普通节点</b>：${SKILL_PATHS.map(p => `${p.icon} ${p.name}（${p.normal}）`).join('、')}，各 ${SKILL_NODES_PER_PATH} 个节点、同路线性前置（第 N 点需先点第 N-1 点），三路互不排斥，共 51 点；普通节点逐点效果不同，三路多元化（含小范围移速 / 暴击 / 割幅 / 连斩 / 道具草等）。</li>
          <li><b>特性节点</b>：每条路第 ${featIdx} 个节点为特性节点，二选一（选定后该位置锁定，重置可重选）；每路 4 个、每把工具 12 个特性选择（5 把工具 60 组 / 120 个特性），每把工具特性池独立，含主动与被动。</li>
          <li><b>主动技能</b>：选到主动特性后，HUD 右下出现技能按钮，键盘 <b>E</b> 或触屏点击释放，有冷却；每把工具至少 1 组「双主动二选一」。被动特性提供常驻割力 / 攻速 / 割幅 / 移速 / 收益 / 暴击 / 道具草时长等加成。</li>
          <li><b>终极节点</b>：三路 51 点全部点满且工具 Lv${TOOL_MAX_LV} 后，才能用第 ${SKILL_POINTS_MAX} 个点（不占前面路径点）点亮三路合并的终极节点，是该工具提升最大的最终升级（割力 / 攻速 / 割幅 / 暴击 / 收益全面提升）。</li>
          <li><b>强化费用</b>：Lv→Lv+1 费用 = 基础价 × 1.18^(Lv-1)（Lv1→2 = 1×基础价 4800，Lv2→3 ≈ 1.18× ≈ 5664，…，Lv51→52 = 基础价 × 1.18^50）；Lv1→52 累计约 <b>25,740×基础价</b>（小镰刀约 1.24 亿、镰刀约 4.94 亿、长柄约 18.5 亿、双刃约 53.6 亿、割草机约 134 亿草币）。每级成长：割力 +5%、攻速 +2%、割幅 +0.8%（相比旧版明显放缓）。</li>
          <li><b>经验玩法</b>：同一技能树；经验存档记自己的工具等级，初始 Lv1 有 1 点，局内每升 1 级该工具等级 +1（技能点 +1）。</li>
        </ul>
        <div class="about-sub">各工具特性池（${featIdx} 级位置二选一）：</div>
        <ul class="about-feats">${featHtml}</ul>
      </div>
      <div class="about-block"><h3>经验玩法 · 双分支进化与流派专精卡 <span class="dim">每把工具 2 条专属进化分支 + ${XP_SPECS.length} 张流派专精卡</span></h3>
        <ul>${evoHtml}</ul>
        <div class="about-sub">流派专精卡（升级三选一卡池，与强化混抽）：</div>
        <ul>${specs}</ul>
      </div>
      <div class="about-block"><h3>道具草组合 <span class="dim">同时生效两种道具草即触发，HUD 显示组合名</span></h3><ul>${combos}</ul></div>
      <div class="about-block"><h3>统计与成就 <span class="dim">金币 / 经验各自独立统计 · ${ACHIEVEMENTS.length} 条成就（各自一套）</span></h3><ul>${achs}</ul></div>
      <div class="about-block"><h3>画质与移动端 <span class="dim">设置 → 画质：自动 / 高 / 低（默认自动）</span></h3>
        <ul>
          <li><b>自动</b>：检测到软件渲染（SwiftShader / llvmpipe 等）或触屏设备 → 低画质；否则高画质。可手动强制高 / 低。</li>
          <li><b>低画质</b>：关闭阴影、草叶渲染密度 ×0.6（只筛渲染实例，逻辑株数与收益不变）、像素比上限 1；大田与超级田分块实例化渲染 + 视锥剔除。</li>
          <li><b>触屏</b>：左下摇杆、道具栏上移避开摇杆与暂停键，主动技能键放在右下角可点。</li>
        </ul>
      </div>
      <div class="about-block"><h3>道具草 <span class="dim">割到即触发短时增益，会在一段时间后重新长出来</span></h3><ul>${props}</ul></div>
      <div class="about-block"><h3>一次性道具 <span class="dim">共 ${ITEMS.length} 种 · 金币 / 经验各自独立商店与 3 → 5 格道具栏</span></h3><ul>${items}</ul></div>
      <div class="about-block"><h3>草的种类 <span class="dim">共 ${KINDS.length} 种普通草 + ${PROPS.length} 种道具草 + 草王</span></h3><ul>${kinds}</ul></div>
      <div class="about-block"><h3>V0.1.4.10 新玩法说明 <span class="dim">天气专属玩法 · 工具基础动作 · 工坊机关与挑战 · 草王多阶段与核心 · 称号名片 · 新手引导</span></h3>
        <ul>
          <li><b>天气专属玩法</b>：<b>晴</b>无额外机制；<b>雨</b>每 8–12 秒随机落雷劈倒一丛草（2.5×割力，可伤草王），道具草复生间隔 ×0.7；<b>风</b>风车吹割效率 ×1.5（伤害 ×1.5、范围略宽）；<b>雾</b>视野更近，雷达只在自身附近显示，草王变为「🌫️雾隐草王」（多掉 1 个道具草、赏金 ×1.1）。</li>
          <li><b>5 把工具自带基础动作</b>（不占技能树，独立冷却，右键 / 空格 / 触屏 HUD 按钮触发）：${TOOLS.map(t => { const a = TOOL_ACTIONS[t.id]; return a ? `<b>${t.icon}${t.name}·${a.name}</b>（${a.desc}）` : ''; }).join('；')}。只强化手感与工具差异，不额外增加乘区。</li>
          <li><b>工坊机关格与挑战图</b>：工坊新增 5 种机关格（最多 8 格）：<b>石墙</b>挡路不可穿过、<b>风道</b>圈内移速 +25%、<b>宝箱</b>靠近开启一次 +300 收益并掉 1 道具草、<b>泉眼</b>站圈内每 3 秒释放 2.2×割幅 / 0.8×割力脉冲、<b>毒草</b>圈内移速 -38% 且持续掉连斩。地图可选挑战规则：限时 60/120/180 秒（到点结算无清场奖励）、固定天气、禁用一次性道具；首通每张图一次性奖励 +500 草币 +15 星屑。分享码 GR2. 带挑战规则，兼容旧 GR1.。</li>
          <li><b>草王多阶段与词缀核心</b>：草王血量 ≤66% 进入二阶段（每 4.5 秒震地冲击，近身 3.8 范围内减速 1.2 秒并打断 15% 连斩，离远可躲）；≤33% 进入三阶段（狂暴：移速提升、每秒再生 0.8 血、击败赏金 +20%，每 3 秒震地一次），不额外堆血量。割倒草王掉落对应词缀核心（磐石 +5% 割力 / 再生 +0.15 秒连斩保持 / 丰饶 +3% 道具草数量 / 疾行 +3% 移速），在田埂设施里最多镶嵌 3 个，可随时卸下。</li>
          <li><b>称号与庄园名片</b>：12 个称号（新手上路 / 千丛割手 / 连斩达人 / 千连霸主 / 草王猎手 / 屠王宗师 / 工坊大师 / 秘境旅人 / 图鉴收藏家 / 草币富翁 / 田契传人 / 名望庄园）按统计自动解锁，仅展示不影响数值；在「统计成就」里佩戴，开始界面与存档显示当前称号。每局结算会用 Canvas 生成「庄园名片」（草币或得分、最高连斩、草王击杀、工具、田皮），可保存 PNG 分享。</li>
          <li><b>新手 6 步引导链</b>：${GUIDE_STEPS.map((s, i) => `${i + 1}.${s.name}（+${s.reward} 草币）`).join(' → ')}；新账号在开始界面显示引导卡，完成一步自动发一步奖励（合计 6200 草币，低于小镰刀 Lv1→Lv3 成本），可跳过，也可在下方随时重新开启。</li>
        </ul>
        <div class="sheet-btns"><button class="btn sm primary" data-act="guide-claim" type="button">领取待领引导奖励${G.guideInfo && G.guideInfo().pending ? '（' + fmtNum(G.guideInfo().pending) + ' 草币）' : ''}</button><button class="btn sm ghost" data-act="guide-off" type="button">关闭新手引导</button><button class="btn sm ghost" data-act="guide-on" type="button">开启新手引导</button></div>
      </div>
      <div class="about-block"><h3>V0.1.3.2 新玩法说明</h3>
        <ul>
          <li><b>草灵伙伴</b>：青团 / 火团 / 风团 / 雷团 4 系，每系 3 阶（Lv1–6 幼生、7–13 成长、14–20 觉醒）、最高 Lv20；金币与经验玩法通用。Lv1–10 花草币喂养，Lv11 起可改用星屑；基础喂养价 1600 草币、每级 ×1.38，每级加成与阶段额外加成已调低。</li>
          <li><b>田埂设施</b>：磨刀石 / 堆肥坑 / 灌溉渠 / 草料仓 / 石灯 / 运输车 / 风车 / 蜂箱 / 驱鸟幡 / 晒谷场共 10 种，最高 Lv12，用草币升级（基础价 ×4、统一每级 ×1.50），仅金币玩法生效；风车按周期自动吹割前方草带（0.65×割力），匠人声望可降低设施升级花费。</li>
          <li><b>村庄订单与声望</b>：粮商·老周 / 药师·阿青 / 匠人·老石 3 位村民每周围绕割草、连斩、道具草、草王、清场、技能各发 1 个订单；按单局最高成绩记录进度，完成后手动领取草币、星屑与声望；每日可免费刷新 1 次，声望每 80 点升 1 级（最高 Lv10）。</li>
          <li><b>草田工坊</b>：12×12 网格自由摆放空地、8 种草与 6 种道具草，可选 24 / 36 / 48 / 62 格田，至少 8 格草，最多保存 5 张图；支持 GR1. 分享码导入导出，按工坊图开局沿用金币规则并记录最佳清场。</li>
          <li><b>草丛秘境奇遇</b>：金币与经验玩法中每局最多出现 1 次传送门（持续 12 秒），进入后开启 30 秒小关（金草狂潮 / 限时清场 / 连斩试炼）；成功后三选一：丰收祝福（本局后续收益 +30%）、一笔草币 / 分数、40 星屑；失败或超时无惩罚。</li>
        </ul>
      </div>
      <div class="about-block"><h3>V0.1.2.1 新玩法说明</h3>
        <ul>
          <li><b>转生田契</b>：任意工具 Lv52 可转生，重置草币进度；每张田契收益 +20%、割力 +10%、攻速 +5%（上限 20 张），首次赠送 10 万草币与「田契金穗」田皮，保留统计 / 成就 / 图鉴 / 外观。</li>
          <li><b>图鉴收集册</b>：共 ${CODEX_TOTAL} 项（草丛 / 道具草 / 草王词缀 / 一次性道具 / 道具草组合 / 进化分支），金币与经验各自收录，首次收录奖励少量草币或星屑。</li>
          <li><b>草王词缀</b>：${KING_AFFIXES.map(a => `${a.icon}${a.name}（${a.desc}）`).join('；')}。</li>
          <li><b>季节与天气</b>：季节每 7 天轮换（春 / 夏 / 秋 / 冬，当前 ${seasonOf(new Date()).icon}${seasonOf(new Date()).name}季：${seasonOf(new Date()).desc}）；局内随机晴 / 雨 / 风 / 雾天气，并显示在 HUD 顶部。</li>
          <li><b>道具栏扩容与新道具</b>：道具栏 3 格可扩到 5 格（第 4 / 5 格用草币或星屑解锁）；新增「引力草球」「稻草人」；可开启双倍收益卷轴自动使用（草王现身自动触发）。</li>
          <li><b>外观田皮</b>：金币 / 经验各自用草币或星屑购买并切换田皮（黄昏田 / 星空田 / 雪地田 / 首次转生专属田契金穗），改变草田着色与天空底色。</li>
          <li><b>结算回放与曲线</b>：每局每秒采样草币 / 得分、连斩与割草数，结算绘制折线图与峰值高光并支持重播；统计页展示最近 10 局趋势。</li>
          <li><b>操作与无障碍</b>：左手模式、高对比度、UI 缩放 80% / 100% / 125%、震动强度 0–150%；支持手柄（左摇杆移动、A 技能、B/X/Y 道具栏 1/2/3、Start 暂停）。</li>
        </ul>
      </div>`, 'guide');
  }

  /* ---- 关于页：项目介绍、版本、联系我与更新日志 ---- */
  function openAbout() {
    const bonusPct = Math.round(CLEAR_BONUS_RATE * 100), clearPct = Math.round(CLEAR_THRESHOLD * 100), radarPct = Math.round((RADAR_AT || 0) * 100);
    setSheet(
      `<div class="sheet-head"><h2>${ic('info')} 关于</h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
      <div class="about-block">
        <h3>${APP.name} <span class="dim">3D 割草模拟 · 越割越快</span></h3>
        <p>走进草田就会按攻速自动挥动工具割草，草越硬需要越高的割力。金币玩法经营草田，经验玩法限时试炼，两套存档与商店互相独立。</p>
        <p class="dim">玩法规则、操作方式、道具草、技能树、进化、成就、画质与各版本玩法说明统一收录在右上角「说明」。</p>
        <div class="meta"><span>版本 <b>${APP.version}</b></span><span>作者 <b>${APP.author}</b></span></div>
        <a class="about-link" href="${APP.bilibili}" target="_blank" rel="noopener">联系我（B 站）：${APP.bilibili}</a>
      </div>
      <div class="about-block">
        <h3>更新日志 <span class="dim">${APP.version}</span></h3>
        <div class="logentry cur">
          <div class="logver"><span class="ver">${APP.version}</span><span class="badge">当前</span><span class="dim">${APP.buildDate}</span></div>
          <ul>
            <li>天气专属玩法：晴无额外机制；雨每 8–12 秒随机落雷劈倒一丛草（2.5×割力、可伤草王），道具草复生间隔 ×0.7；风天风车吹割效率 ×1.5；雾天视野更近、雷达只在自身附近显示，草王变为「雾隐」形态（多掉 1 个道具草、赏金 ×1.1）。</li>
            <li>5 把工具自带基础动作（不占技能树，右键 / 空格 / 触屏 HUD 按钮触发，独立冷却 7–10 秒）：小镰刀回旋斩、镰刀钩割成排、长柄直线横扫、双刃交替、割草机 3 秒引擎冲刺；只强化手感与工具差异，不额外增加乘区。</li>
            <li>草田工坊新增 5 种机关格（最多 8 格）：石墙挡路、风道加速、宝箱开启给收益并掉道具草、泉眼周期脉冲割草、毒草减速并持续掉连斩；地图可设限时 60/120/180 秒、固定天气、禁用道具三类挑战规则；每张图首通一次性奖励 500 草币 +15 星屑；分享码升级 GR2.（带规则）并兼容 GR1.。</li>
            <li>草王多阶段与词缀核心：草王血量 ≤66% 进入二阶段（震地冲击，近身减速并打断 15% 连斩，离远可躲），≤33% 进入三阶段（狂暴：加速、每秒再生、赏金 +20%），不额外堆血量；击败掉落对应词缀核心（磐石 / 再生 / 丰饶 / 疾行），可在田埂设施镶嵌最多 3 个提供小幅常驻加成，可随时卸下。</li>
            <li>称号与庄园名片：12 个称号按统计自动解锁，仅展示不影响数值，可在统计成就里佩戴并显示在开始界面与存档；每局结算用 Canvas 生成庄园名片（草币或得分、最高连斩、草王击杀、工具与田皮），可保存 PNG。</li>
            <li>新手 6 步引导链：新存档在开始界面显示引导卡（完成第一次收割 → 工具强化到 Lv2 → 首次清场 → 技能树点 1 个节点 → 解锁草灵 → 完成草丛秘境），完成一步累计一笔小奖励（合计 6200 草币）由按钮手动领取，可跳过，说明页可重新开启。</li>
          </ul>
        </div>
        <div class="logentry">
          <div class="logver"><span class="ver">V0.1.3.9</span><span class="dim">2027-01-02</span></div>
          <ul>
            <li>关于与说明拆分：关于面板仅保留项目介绍、版本、作者、联系我与更新日志；右上角新增「说明」入口与独立面板，集中收录玩法规则与操作、连斩 / 割意、草王、工具技能树、双分支进化与流派专精卡、道具草组合、统计与成就、画质与移动端、道具草、一次性道具、草种以及各版本新玩法说明。</li>
            <li>音效库扩展：保留原有音效并新增 32 个合成音效接口，覆盖界面开关 / 面板 / 装备 / 开局、踩草、割意升阶、技能分型与冷却就绪、道具草分型、7 种一次性道具、草王刷新 / 受击 / 倒地、风车、连携、秘境，以及强化 / 解锁 / 草灵喂养 / 设施建造 / 订单 / 工坊 / 田皮 / 转生 / 图鉴 / 成就 / 纪录结算等事件反馈。</li>
          </ul>
        </div>
        <div class="logentry">
          <div class="logver"><span class="ver">V0.1.3.6</span><span class="dim">2027-01-02</span></div>
          <ul>
            <li>界面按 de-ai-ui 规范收敛：统一无衬线字体栈与数字等宽显示，按 8px 栅格整理间距与圆角，保留柔光玻璃与金币 / 经验主题色。</li>
            <li>移除装饰性彩色描边与发光，选中 / 已完成 / 高亮状态改用浅色底与明度差区分；开始页、设置、商店、技能树、统计成就、草灵伙伴、田埂设施、村庄订单、草田工坊与结算面板同步适配。</li>
            <li>导航、按钮与面板标题的装饰性 Emoji 改为 1.5px 单色线性图标，游戏内容图标与 HUD 资源符号保留；清理界面文案中的感叹号；结算回放曲线改为平滑曲线与淡渐变填充，仅标注峰值点；增加键盘焦点可见样式。</li>
            <li>修复工具技能树选择节点 / 特性或重置技能后弹窗滚回顶部的问题：同一面板内操作保持当前滚动位置，关闭或切换面板后才回到顶部。</li>
            <li>成长曲线与价格调整：工具强化基础价调整为 4800 / 19200 / 72000 / 208000 / 520000（仍为每级 ×1.18、最高 Lv52），每级成长降为割力 +5%、攻速 +2%、割幅 +0.8%；永久属性首级 2250~5625、成长 1.50（脚步 1.48）；草灵伙伴基础价 1600、成长 1.38 且每级与阶段效果约减半；田埂设施基础价 ×4、统一成长 1.50 且效果约减半，风车吹割 0.65×割力；地图解锁价调整为 4.5 万 / 70 万 / 400 万；成就与图鉴草币奖励降为约 1/4。</li>
            <li>修复连斩特性加成公式：连斩特性「连斩加成」由每斩固定叠加改为相对倍率，避免高连斩时收益与割草效率被放大到超模。</li>
          </ul>
        </div>
        <div class="logentry">
          <div class="logver"><span class="ver">V0.1.3.2</span><span class="dim">2027-01-02</span></div>
          <ul>
            <li>新增草灵伙伴：青团 / 火团 / 风团 / 雷团 4 系，每系 3 阶（Lv1–6 幼生 / 7–13 成长 / 14–20 觉醒）、最高 Lv20；金币与经验玩法通用；Lv1–10 花草币喂养，Lv11 起可改用星屑，四系分别偏向收益、割力暴击、攻速移速与连斩/技能冷却。</li>
            <li>新增田埂设施：10 种设施 × 最高 Lv12，用草币升级，仅金币玩法生效；覆盖割力、草币收益、道具草复生与时长、连斩保持、割幅、草王赏金、清场奖励、道具草数量，风车按周期自动吹割前方草带；匠人声望可降低设施升级花费。</li>
            <li>新增村庄订单与声望：3 位村民每周各发 1 个订单，按单局最高成绩记录进度，完成后手动领取草币、星屑与声望；每日可免费刷新 1 次；声望每 80 点升 1 级（最高 Lv10），提供草币收益、道具草复生、设施折扣与订单奖励加成。</li>
            <li>新增草田工坊：12×12 网格自由摆放空地 / 8 种草 / 6 种道具草，田可选 24 / 36 / 48 / 62，至少 8 格草，最多保存 5 张图；支持 GR1. 分享码导入导出；按工坊图开局沿用金币规则并记录最佳清场。</li>
            <li>新增草丛秘境奇遇：每局最多出现 1 次传送门（12 秒），进入 30 秒小关（金草狂潮 / 限时清场 / 连斩试炼），成功后可三选一：丰收祝福（本局后续收益 +30%）、草币或分数、40 星屑；失败或超时无惩罚。</li>
            <li>金币 / 经验主界面新增草灵伙伴、田埂设施、村庄订单、草田工坊入口与田庄养成摘要；修正工坊调色盘按钮样式，工坊地图草格与道具草格分开统计。</li>
          </ul>
        </div>
        <div class="logentry">
          <div class="logver"><span class="ver">V0.1.2.1</span><span class="dim">2027-01-01</span></div>
          <ul>
            <li>新增转生田契：任意工具满 Lv52 可转生，重置草币进度但保留统计 / 成就 / 图鉴 / 外观；每张田契永久提供收益 +20%、割力 +10%、攻速 +5%（上限 20 张），首次转生赠送 10 万草币与「田契金穗」田皮，并保留迷你田 / 小田解锁。</li>
            <li>新增图鉴收集册：草丛 / 道具草 / 草王词缀 / 一次性道具 / 道具草组合 / 进化分支共 ${CODEX_TOTAL} 项，金币与经验各自收录，首次收录奖励少量草币或星屑。</li>
            <li>草王新增随机词缀：磐石（血量 ×1.5、赏金 ×2）、再生（每秒回 0.5 硬度）、丰饶（必掉 3 个道具草）、疾行（缓慢追踪玩家、赏金 ×1.2）；HUD 显示词缀与剩余血量。</li>
            <li>新增季节与天气轮换：季节每 7 天在春（收益 +10%）/ 夏（复生更快）/ 秋（草王赏金 +25%）/ 冬（移速 -5%、草硬度 +15%）间轮换；每局随机晴 / 雨 / 风 / 雾天气并影响道具草复生、风势与雾距。</li>
            <li>道具栏由 3 格扩到最多 5 格（第 4 / 5 格用草币或星屑解锁）；新增一次性道具「引力草球」「稻草人」；商店可开启双倍收益卷轴自动使用（草王现身自动触发）。</li>
            <li>新增结算回放曲线：每秒采样草币 / 得分、连斩、割草数，结算展示折线图、峰值高光与重播按钮；统计页展示最近 10 局趋势。</li>
            <li>新增外观田皮商店：黄昏田 / 星空田 / 雪地田 / 首次转生专属田契金穗，用草币或星屑购买并切换，改变草田着色与天空底色。</li>
            <li>操作与无障碍：新增左手模式、高对比度、UI 缩放 80% / 100% / 125%、震动强度滑杆，并支持手柄操作（左摇杆移动 / A 技能 / B·X·Y 道具 / Start 暂停）。</li>
            <li>工具技能树改造：每路特性节点增至 4 个（第 4 / 8 / 12 / 17 个），每把工具 12 组特性、5 把工具共 60 组 / 120 个特性；普通节点逐点效果不同并三路多元化（加入小范围移速、暴击、割幅、连斩保持、道具草掉落等）。</li>
          </ul>
        </div>
        <div class="logentry">
          <div class="logver"><span class="ver">V0.1.1.2</span><span class="dim">2027-01-01</span></div>
          <ul>
            <li>连斩奖励：连斩 50 触发 5 秒「${COMBO_EMBRACE[0].icon} 割意」（移速 ×${COMBO_EMBRACE[0].mods.speedMul}、攻速 ×${COMBO_EMBRACE[0].mods.rateMul}）；连斩 100 触发 5 秒「${COMBO_EMBRACE[1].icon} 割意·狂」（移速 ×${COMBO_EMBRACE[1].mods.speedMul}、攻速 ×${COMBO_EMBRACE[1].mods.rateMul}、割幅 ×${COMBO_EMBRACE[1].mods.rangeMul}）；断连归零；HUD 连斩条显示倒计时。</li>
            <li>草王：每块田已割 ≥${Math.round(KING.spawnAt * 100)}% 必刷 1 株草王（体积 ×${KING.scale}、硬度 ${KING.hp}），割倒获本局收益 ${Math.round(KING.rewardRate * 100)}% 赏金并必掉 ${KING.dropProps} 个道具草；金币雷达红点标记；经验玩法可重复刷新（${BOSS_RESPAWN_XP} 秒间隔）。</li>
            <li>工具技能树：工具上限由 Lv10 提到 Lv${TOOL_MAX_LV}，强化费用改为每级 ×1.18；Lv1 给 1 点、每级 +1 点共 ${SKILL_POINTS_MAX} 点；锋利 / 疾风 / 丰收三路各 ${SKILL_NODES_PER_PATH} 节点；特性节点二选一，含主动技能与被动；主动特性用 HUD 技能按钮 / 键盘 E / 触屏点按释放，有冷却；三路 51 点全满且 Lv${TOOL_MAX_LV} 才可用第 ${SKILL_POINTS_MAX} 点点亮终极节点；重置技能免费；金币 / 经验存档各自记工具等级与加点。</li>
            <li>经验玩法流派化：到进化等级时三选一出现该工具的两张专属进化分支卡（二选一本局锁定）并带专属周期连携 / 挥割连携；卡池新增 6 张流派专精卡。</li>
            <li>道具草组合：同时生效两种道具草触发「连环斩 / 推草机 / 三倍收益 / 疾风连斩 / 巨镰烈焰」，HUD 显示组合名。</li>
            <li>统计与成就：金币 / 经验各自独立统计，${ACHIEVEMENTS.length} 条成就给少量草币 / 星屑；结算显示「新纪录 / 比上次快」。</li>
            <li>音效与手感：连斩升调叠层、暴击 / 清场 / 道具 / 草王 / 主动技能 / 成就 / 组合专属音效；草屑粒子随割幅与攻速增强。</li>
            <li>性能与移动端：新增画质「自动 / 高 / 低」（默认自动，软件渲染 / 触屏自动切低：关阴影、草叶渲染密度 ×0.6、像素比上限 1）；大田与超级田分块实例化渲染 + 视锥剔除；触屏布局适配。</li>
          </ul>
        </div>
        <div class="logentry">
          <div class="logver"><span class="ver">V0.0.9</span><span class="dim">2027-01-01</span></div>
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

  /* ================= 技能树面板（三路 × 17 节点 + 特性二选一 + 终极节点 + 免费重置） ================= */
  function openSkillTree() {
    const t = G.skillTarget();
    const v = skillTreeView(t.save, t.toolId);
    const pathHtml = v.paths.map(p => {
      const cnt = p.nodes.filter(n => n.lit).length;
      const nodes = p.nodes.map(n => {
        if (!n.feature) {
          const cls = 'sk-node' + (n.lit ? ' lit' : n.can ? ' next' : ' locked');
          return `<button class="${cls}" data-act="skill-light" data-path="${p.id}" data-idx="${n.index}" type="button" ${n.can ? '' : 'disabled'} title="${p.name}第 ${n.index} 个节点：${n.label || p.normal}">` +
            `<span class="sk-no">${n.index}</span><span class="sk-txt">${n.lit ? ic('check') + ' ' : ''}${n.label || p.normal}</span></button>`;
        }
        if (n.lit) {
          const ch = n.choices[n.choice - 1];
          return `<div class="sk-feat lit"><div class="sk-feat-head"><span class="sk-no">${n.index}</span>特性 · ${ch.icon} ${ch.name}${ch.active ? ' <em class="sk-act">主动</em>' : ''}</div>` +
            `<div class="sk-feat-desc">${ch.desc}</div><div class="sk-feat-lock">已锁定 · 重置技能可重选</div></div>`;
        }
        const opts = n.choices.map(c => `<button class="btn sm sk-pick" data-act="skill-pick" data-path="${p.id}" data-idx="${n.index}" data-choice="${c.slot}" type="button" ${c.canPick ? '' : 'disabled'}>` +
          `<b>${c.icon} ${c.name}${c.active ? ' · 主动' : ' · 被动'}</b><em>${c.desc}</em></button>`).join('');
        return `<div class="sk-feat${n.can ? '' : ' locked'}"><div class="sk-feat-head"><span class="sk-no">${n.index}</span>特性节点 · 二选一（锁定）</div>${opts}</div>`;
      }).join('');
      return `<div class="sk-path ${p.id}"><div class="sk-path-head"><b>${p.icon} ${p.name}</b><span>${cnt}/${SKILL_NODES_PER_PATH}</span><em>${p.normal}/点</em></div><div class="sk-path-nodes">${nodes}</div></div>`;
    }).join('');
    const ult = v.ult;
    const ultHtml = `<div class="sk-ult${ult.lit ? ' lit' : ult.can ? ' next' : ' locked'}">` +
      `<div class="sk-ult-head">${ic('crown')} 终极节点 · ${ult.name}${ult.lit ? ' <em class="sk-act">已点亮</em>' : ''}</div>` +
      `<div class="sk-ult-desc">${ult.desc}</div>` +
      `<button class="btn sm ${ult.can ? 'primary' : ''}" data-act="skill-ult" data-path="ult" data-idx="0" type="button" ${ult.can ? '' : 'disabled'}>${ult.lit ? '已点亮' : (ult.can ? '用第 52 点点亮（终极升级）' : (ult.why || '需三路 51 点全满且工具 Lv52'))}</button></div>`;
    const nameTxt = t.ctx === 'xp' ? '经验玩法技能树' : '金币玩法技能树';
    const tool = v.tool;
    setSheet(
      `<div class="sheet-head"><h2>${ic('tree')} ${tool.icon} ${tool.name} 技能树 <span class="dim">${nameTxt}</span></h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
      <div class="sk-top">
        <div class="sk-info"><b>Lv${v.earned}/${v.maxLv}</b><span>技能点 <b>${v.left}</b> 可用 / 已用 ${v.spent} / 共 ${v.earned}</span></div>
        <div class="sk-info dim">Lv1 给 1 点，每升 1 级 +1 点；三路各 ${SKILL_NODES_PER_PATH} 节点（同路线性前置），第 ${SKILL_FEATURE_AT.join('/')} 个为特性节点二选一；三路 51 点全满且 Lv${v.maxLv} 才可用第 ${SKILL_POINTS_MAX} 点点亮终极节点。</div>
        <button class="btn sm danger" data-act="skill-reset" type="button">${ic('refresh')} 重置技能（免费）</button>
      </div>
      <div class="sk-paths">${pathHtml}</div>
      ${ultHtml}
      <div class="hint">金币与经验玩法各自记录自己的工具等级与技能点；重置免费返还全部已用点，已选特性可重选。主动特性释放：HUD 右下技能按钮 / 键盘 E / 触屏点按。</div>`, 'skill');
  }

  /* ================= 图鉴 / 外观 ================= */
  function openCodex() {
    const ctx = G.codexCtx ? G.codexCtx() : 'coin';
    const save = ctx === 'xp' ? G.xpSave() : G.coinSave();
    const v = codexView(save);
    const unit = ctx === 'xp' ? ic('spark') : ic('coin');
    const catsHtml = v.cats.map(c => `<div class="codex-cat"><div class="about-sub">${c.icon} ${c.name} <span class="dim">${c.list.filter(x => x.done).length}/${c.list.length} · 首次收录 ${unit} ${ctx === 'xp' ? c.dust : fmtNum(c.coin)}</span></div><div class="codex-grid">` +
      c.list.map(x => `<div class="codex-item${x.done ? ' done' : ''}"><span class="ci-ico">${x.done ? x.icon : ic('lock')}</span><b>${x.done ? x.name : '未收录'}</b><em>${x.done ? x.desc : '在田里遇到并完成收录'}</em></div>`).join('') + '</div></div>').join('');
    setSheet(`<div class="sheet-head"><h2>${ic('book')} 图鉴收集册 <span class="dim">${ctx === 'xp' ? '经验玩法' : '金币玩法'} · ${v.have}/${v.total}</span></h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
      <div class="hint">金币与经验玩法各自记录图鉴；首次收录草丛 / 道具草 / 草王词缀 / 道具 / 组合 / 进化分支会立即奖励少量草币或星屑。</div>
      ${catsHtml}`, 'codex');
  }
  function openThemes() {
    const ctx = G.themeCtx ? G.themeCtx() : 'coin';
    const kind = ctx === 'xp' ? 'xp' : 'coin';
    const save = ctx === 'xp' ? G.xpSave() : G.coinSave();
    const unit = ctx === 'xp' ? ic('spark') : ic('coin');
    const html = THEMES.map(th => {
      const info = themeActionInfo(save, th.id, kind);
      let btn;
      if (info.selected) btn = `<button class="btn sm on" type="button" disabled>${ic('check')} 使用中</button>`;
      else if (info.owned) btn = `<button class="btn sm" data-act="select-theme" data-id="${th.id}" type="button">换上</button>`;
      else if (th.rebirthOnly) btn = '<button class="btn sm" type="button" disabled>首次转生解锁</button>';
      else btn = `<button class="btn sm${info.can ? ' primary' : ''}" data-act="buy-theme" data-id="${th.id}" type="button" ${info.can ? '' : 'disabled'}>购买 ${unit} ${fmtNum(info.price)}</button>`;
      return `<div class="shop-item${info.selected ? ' on' : ''}"><div class="si-ico">${th.icon}</div><div class="si-main"><div class="si-name">${th.name}<span class="lv">${info.owned ? '已拥有' : '未拥有'}</span></div><div class="si-desc">${th.desc}</div><div class="si-stats">${ctx === 'xp' ? '经验玩法' : '金币玩法'}专属生效 · 草田着色与天空底色</div></div><div class="si-btns">${btn}</div></div>`;
    }).join('');
    setSheet(`<div class="sheet-head"><h2>${ic('palette')} 外观田皮 <span class="dim">${ctx === 'xp' ? '经验玩法' : '金币玩法'}</span></h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
      <div class="hint">当前：${findTheme(save.theme).icon} ${findTheme(save.theme).name}。购买并换上后菜单预览与下一局立即生效。</div>${html}
      <div class="sheet-btns"><button class="btn ghost" data-act="close-sheet" type="button">返回</button></div>`, 'themes');
  }

  /* ================= 统计与成就面板 ================= */
  function fmtTime(s) {
    s = Math.round(s || 0);
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
    return h > 0 ? `${h} 时 ${m} 分` : (m > 0 ? `${m} 分 ${ss} 秒` : `${ss} 秒`);
  }
  function openStats() {
    const ctx = G.statsCtx ? G.statsCtx() : 'coin';
    const isXp = ctx === 'xp';
    const save = isXp ? G.xpSave() : G.coinSave();
    const ach = achievementList(save);
    const doneN = ach.filter(a => a.done).length;
    const bestCombo = isXp ? (save.bestCombo || 0) : (save.maxCombo || 0);
    const rows = [
      ['累计割断草丛', fmtNum(save.totalCut || 0)],
      ['累计时长', fmtTime(save.totalTime || 0)],
      [isXp ? '试炼次数' : '收割次数', fmtNum(isXp ? (save.runs || 0) : (save.harvests || 0))],
      ['草王击杀', fmtNum(save.totalKings || 0)],
      ['最高连斩', fmtNum(bestCombo)],
      ['道具草组合触发', fmtNum(save.combos || 0)],
      ['道具草拾取', fmtNum(save.totalProps || 0)],
      ['一次性道具使用', fmtNum(save.totalItems || 0)],
      ['成就达成', `${doneN} / ${ACHIEVEMENTS.length}`]
    ];
    const mapRows = MAPS.map(m => {
      const mb = (save.bestByMap && save.bestByMap[m.id]) || null;
      if (isXp) return `<tr><td>${m.name}</td><td>${mb ? (mb.score > 0 ? fmtNum(mb.score) + ' 分' : '—') : '—'}</td><td>${mb ? (mb.combo || 0) : '—'}</td></tr>`;
      return `<tr><td>${m.name}</td><td>${mb && mb.time > 0 ? mb.time + ' 秒' : '—'}</td><td>${mb ? fmtNum(mb.coins || 0) : '—'}</td><td>${mb ? (mb.combo || 0) : '—'}</td></tr>`;
    }).join('');
    const achHtml = ach.map(a => `<div class="ach-item${a.done ? ' done' : ''}"><span class="ach-ico">${a.icon}</span><div class="ach-main"><b>${a.name}</b>${a.done ? '<span class="record-tag">已达成</span>' : ''}<em>${a.desc}</em></div><span class="ach-reward">${isXp ? ic('spark') + ' ' + a.dust : ic('coin') + ' ' + fmtNum(a.coin)}</span></div>`).join('');
    const hist = Array.isArray(save.history) ? save.history.slice(-10).reverse() : [];
    const maxV = Math.max(1, ...hist.map(h => h.v || 0));
    const histHtml = hist.length ? hist.map((h, i) => `<div class="hist-row"><span class="hist-idx">${hist.length - i}</span><span class="hist-bar"><i style="width:${Math.max(3, Math.round((h.v || 0) / maxV * 100))}%"></i></span><b>${fmtNum(h.v || 0)}</b><span class="dim">连斩 ${h.combo || 0} · ${Math.round(h.time || 0)}s · ${h.kind === 'clear' ? '清场' : h.kind === 'timeup' ? '时间到' : '收工'}</span></div>`).join('') : '<div class="dim">还没有对局记录</div>';
    const ti = G.titleInfo ? G.titleInfo() : null;
    const titleHtml = ti ? `<div class="about-sub">称号（已解锁 ${ti.list.filter(t => t.done).length}/${ti.list.length} · 仅展示，不影响数值；佩戴后显示在开始界面 / 存档与庄园名片）</div>
      <div class="title-list">${ti.list.map(t => `<button class="title-chip${t.done ? ' done' : ''}${t.on ? ' on' : ''}" data-act="pick-title" data-id="${t.done && t.on ? '' : t.id}" type="button" ${t.done ? '' : 'disabled'} title="${esc(t.desc)}">${t.icon} <b>${t.name}</b><small>${t.done ? (t.on ? '佩戴中 · 点击卸下' : '点击佩戴') : esc(t.desc)}</small></button>`).join('')}</div>
      <div class="sheet-btns"><button class="btn sm ghost" data-act="pick-title" data-id="" type="button" ${ti.current ? '' : 'disabled'}>卸下当前称号</button></div>` : '';
    setSheet(
      `<div class="sheet-head"><h2>${ic('chart')} 统计与成就 <span class="dim">${isXp ? '经验玩法（独立统计）' : '金币玩法（独立统计）'}</span></h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
      <div class="stat-grid">${rows.map(r => `<div class="stat-cell"><span>${r[0]}</span><b>${r[1]}</b></div>`).join('')}</div>
      <div class="about-sub">最近 10 局回放曲线（${isXp ? '得分' : '草币'}）</div>
      <div class="hist-list">${histHtml}</div>
      <div class="about-sub">各田最佳${isXp ? '（单局最高分 / 最高连斩）' : '（最快清场 / 最高单局草币 / 最高连斩）'}</div>
      <table class="stat-table"><thead><tr><th>田地</th>${isXp ? '<th>最高分</th><th>最高连斩</th>' : '<th>最佳用时</th><th>最高草币</th><th>最高连斩</th>'}</tr></thead><tbody>${mapRows}</tbody></table>
      <div class="about-sub">成就（${doneN}/${ACHIEVEMENTS.length} · 金币玩法奖励草币、经验玩法奖励星屑）</div>
      <div class="ach-list">${achHtml}</div>
      ${titleHtml}`, 'stats');
  }

  /* 结算图：本局草币 / 得分与连斩曲线；平滑曲线 + 轻渐变填充 + 仅标注峰值，可重播动画 */
  let chartRaf = 0, chartData = null, chartMode = 'coin';
  function drawResultChart(data, mode, animate) {
    const cv = $('resultChart');
    if (!cv || !Array.isArray(data) || data.length < 2) return;
    if (chartRaf) cancelAnimationFrame(chartRaf);
    chartData = data; chartMode = mode;
    const ctx = cv.getContext && cv.getContext('2d');
    if (!ctx) return;
    const W = cv.width, H = cv.height, L = 44, R = 20, T = 18, B = 28;
    const maxV = Math.max(1, ...data.map(p => p.v || 0));
    const maxC = Math.max(1, ...data.map(p => p.combo || 0));
    const maxT = Math.max(1, ...data.map(p => p.t || 0));
    const start = performance.now(), dur = animate ? 650 : 0;
    const mainColor = mode === 'xp' ? '#8dd8f0' : '#f2c65c';
    const comboColor = '#e69a86';
    const plotH = H - T - B;
    const smooth = (points) => {
      if (points.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length - 1; i++) {
        const mx = (points[i].x + points[i + 1].x) / 2;
        const my = (points[i].y + points[i + 1].y) / 2;
        ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
      }
      const last = points[points.length - 1];
      ctx.lineTo(last.x, last.y);
    };
    function frame(now) {
      const prog = dur ? Math.max(0, Math.min(1, (now - start) / dur)) : 1;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#0b1411';
      ctx.fillRect(0, 0, W, H);
      /* 仅保留极淡水平虚线参考线，去掉厚重网格框 */
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 5]);
      for (let i = 0; i <= 3; i++) {
        const y = Math.round(T + plotH * i / 3) + 0.5;
        ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(W - R, y); ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = 'rgba(205,222,210,0.62)';
      ctx.font = '11px "Inter","MiSans","PingFang SC","Noto Sans SC",sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(fmtNum(maxV), 4, T + 8);
      ctx.textAlign = 'right';
      ctx.fillText(fmtNum(maxC), W - 4, T + 8);
      ctx.textAlign = 'left';
      ctx.fillText('0', 4, H - B);
      ctx.fillText('0s', L, H - 8);
      ctx.textAlign = 'right';
      ctx.fillText('秒', W - 4, H - 8);
      const n = Math.max(1, Math.floor((data.length - 1) * prog));
      const pts = i => ({
        x: L + (W - L - R) * ((data[i].t || 0) / maxT),
        y: T + plotH * (1 - (data[i].v || 0) / maxV)
      });
      const cpts = i => ({
        x: L + (W - L - R) * ((data[i].t || 0) / maxT),
        y: T + plotH * (1 - (data[i].combo || 0) / maxC)
      });
      if (prog > 0) {
        const vseq = [], cseq = [];
        for (let i = 0; i <= n; i++) { vseq.push(pts(i)); cseq.push(cpts(i)); }
        /* 主曲线：平滑贝塞尔 + 向下渐淡填充 */
        const fill = ctx.createLinearGradient(0, T, 0, H - B);
        fill.addColorStop(0, mode === 'xp' ? 'rgba(141,216,240,0.20)' : 'rgba(242,198,92,0.20)');
        fill.addColorStop(1, 'rgba(0,0,0,0)');
        smooth(vseq);
        ctx.lineTo(vseq[vseq.length - 1].x, H - B);
        ctx.lineTo(vseq[0].x, H - B);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        smooth(vseq);
        ctx.strokeStyle = mainColor;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        /* 连斩细线 */
        smooth(cseq);
        ctx.strokeStyle = comboColor;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        /* 仅标出峰值点，普通点不画大圆点 */
        let pi = 0, ci = 0;
        for (let i = 0; i <= n; i++) {
          if ((data[i].v || 0) > (data[pi].v || 0)) pi = i;
          if ((data[i].combo || 0) > (data[ci].combo || 0)) ci = i;
        }
        const pv = pts(pi), pc = cpts(ci);
        ctx.beginPath(); ctx.arc(pv.x, pv.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#101c16'; ctx.fill();
        ctx.strokeStyle = mainColor; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.beginPath(); ctx.arc(pc.x, pc.y, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#101c16'; ctx.fill();
        ctx.strokeStyle = comboColor; ctx.lineWidth = 1.25; ctx.stroke();
        ctx.fillStyle = 'rgba(236,243,237,0.88)';
        ctx.font = '11px "Inter","MiSans","PingFang SC","Noto Sans SC",sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('峰值 ' + fmtNum(data[pi].v), Math.min(W - 96, pv.x + 8), Math.max(14, pv.y - 7));
      }
      if (prog < 1) chartRaf = requestAnimationFrame(frame); else chartRaf = 0;
    }
    frame(performance.now());
  }
  function resultChartHtml(r) {
    if (!r.timeline || r.timeline.length < 2) return '';
    let pi = 0, ci = 0;
    for (let i = 0; i < r.timeline.length; i++) {
      if ((r.timeline[i].v || 0) > (r.timeline[pi].v || 0)) pi = i;
      if ((r.timeline[i].combo || 0) > (r.timeline[ci].combo || 0)) ci = i;
    }
    return `<div class="res-chart"><div class="res-chart-head"><b>${ic('chart')} 本局回放曲线</b><span class="dim">主曲线：草币 / 得分 · 细线：连斩</span></div>
      <canvas id="resultChart" width="640" height="170"></canvas>
      <div class="res-chart-hi"><span>峰值 ${fmtNum(r.timeline[pi].v)} @ ${r.timeline[pi].t}s</span><span>最高连斩 ${r.timeline[ci].combo} @ ${r.timeline[ci].t}s</span><span>${ic('crown')} 草王 ${r.kings || 0} 只</span><span>割草 ${fmtNum(r.cuts)} 丛</span></div>
      <button class="btn sm ghost" data-act="replay-chart" type="button">${ic('play')} 重播本局曲线</button></div>`;
  }

  function showLevelUp(list, level) {
    choices = list || [];
    const cards = choices.map((c, i) => {
      const cls = c.kind === 'tool' ? ' tool evo' : (c.kind === 'spec' ? ' spec' : '');
      const badge = c.evo ? ' · 进化分支' : (c.kind === 'tool' ? ' · 进化' : (c.kind === 'spec' ? ' · 流派专精' : ''));
      return `<button class="lvup-card${cls}" data-act="choose" data-idx="${i}" type="button">
        <span class="lv-key">${i + 1}</span><span class="lv-ico">${c.icon}</span><b>${c.name}${badge}</b><em>${c.desc}</em></button>`;
    }).join('');
    setSheet(`<div class="lvup-head"><h2>升级 · Lv${level}</h2><div class="sub">三选一 · 点击卡片或按 1 / 2 / 3${choices.some(c => c.evo) ? ' · 本局出现两张专属进化分支卡（二选一后本局锁定）' : ''}</div></div><div class="lvup-cards">${cards}</div>`, 'levelup');
  }

  /* V0.1.3 草丛秘境：30 秒小关成功后的三选一奖励 */
  function showSecretReward(list, info) {
    secretChoices = list || [];
    const cards = secretChoices.map((c, i) =>
      `<button class="lvup-card spec" data-act="choose-secret" data-idx="${i}" type="button">
        <span class="lv-key">${i + 1}</span><span class="lv-ico">${c.icon}</span><b>${c.name}</b><em>${c.desc}</em></button>`).join('');
    setSheet(`<div class="lvup-head"><h2>${ic('portal')} 秘境奖励 · 三选一</h2><div class="sub">${info ? `${info.icon || ic('portal')} ${info.name} 完成` : '挑战成功'}，选择 1 项奖励，点击卡片或按 1 / 2 / 3</div></div><div class="lvup-cards">${cards}</div>`, 'secret');
  }

  function achBlock(newAch, isXp) {
    if (!newAch || !newAch.length) return '';
    const unit = isXp ? ic('spark') : ic('coin');
    const sum = newAch.reduce((s, a) => s + a.reward, 0);
    return `<div class="new-ach"><div class="na-head">${ic('crown')} 达成新成就 ×${newAch.length} <span class="dim">额外奖励 ${unit} ${fmtNum(sum)}</span></div>` +
      newAch.map(a => `<div class="na-item"><span>${a.icon}</span><b>${a.name}</b><em>${a.desc}</em><i>+${unit} ${fmtNum(a.reward)}</i></div>`).join('') + '</div>';
  }

  /* ================= 庄园名片（结算 Canvas 生成，仅本地展示/保存 PNG，无需后端） ================= */
  let lastCardUrl = '';
  function makeManorCard(r) {
    try {
      const cv = document.createElement('canvas');
      cv.width = 720; cv.height = 420;
      const x = cv.getContext('2d');
      if (!x) return '';
      const isXp = r.mode === 'xp';
      const save = isXp ? G.xpSave() : G.coinSave();
      const th = findTheme(save.theme);
      const bg = '#1c2a22';
      const g = x.createLinearGradient(0, 0, 720, 420);
      g.addColorStop(0, '#1f3327'); g.addColorStop(1, '#101a15');
      x.fillStyle = g; x.fillRect(0, 0, 720, 420);
      x.fillStyle = 'rgba(255,255,255,0.05)'; x.fillRect(18, 18, 684, 384);
      x.strokeStyle = 'rgba(242,198,92,0.55)'; x.lineWidth = 2; x.strokeRect(18, 18, 684, 384);
      /* 草叶装饰 */
      for (let i = 0; i < 26; i++) {
        const gx = 40 + (i * 137) % 640, gh = 16 + (i * 29) % 34;
        x.strokeStyle = i % 3 === 0 ? 'rgba(255,224,102,0.35)' : 'rgba(134,239,172,0.32)';
        x.lineWidth = 3; x.beginPath(); x.moveTo(gx, 390); x.quadraticCurveTo(gx + 6, 390 - gh * 0.6, gx + (i % 2 ? 12 : -10), 390 - gh); x.stroke();
      }
      const title = G.titleInfo ? G.titleInfo().current : null;
      x.fillStyle = '#f2e8c9'; x.font = 'bold 34px "Microsoft YaHei", sans-serif';
      x.fillText('割草 · 庄园名片', 44, 74);
      x.fillStyle = '#9fd8b4'; x.font = '18px "Microsoft YaHei", sans-serif';
      x.fillText(`${isXp ? '经验玩法' : '金币玩法'} · ${th.icon} ${th.name} · ${r.reason === 'clear' ? '清场丰收' : (r.reason === 'timeup' ? '时间到' : '提前收工')}`, 46, 106);
      if (title) {
        x.fillStyle = '#ffd75e'; x.font = 'bold 20px "Microsoft YaHei", sans-serif';
        x.fillText(`${title.icon} ${title.name}`, 46, 138);
      }
      const tool = findTool(r.toolId || save.tool || 'sickle');
      const rows = [
        [isXp ? '本局得分' : '草币收入', fmtNum(isXp ? (r.score || 0) : (r.total || 0))],
        ['最高连斩', fmtNum(r.maxCombo || 0)],
        ['草王击杀', fmtNum(r.kings || 0)],
        ['割断草丛', fmtNum(r.cuts || 0)],
        ['使用工具', `${tool.icon} ${tool.name}`]
      ];
      x.font = 'bold 26px "Microsoft YaHei", sans-serif';
      rows.forEach((row, i) => {
        const yy = 190 + i * 42;
        x.fillStyle = '#cfe6d6'; x.font = '19px "Microsoft YaHei", sans-serif'; x.fillText(row[0], 48, yy);
        x.fillStyle = i === 0 ? '#ffd75e' : '#ffffff'; x.font = 'bold 25px "Microsoft YaHei", sans-serif'; x.fillText(row[1], 220, yy);
      });
      if (r.coresGained && r.coresGained.length) {
        x.fillStyle = '#c4b5fd'; x.font = '16px "Microsoft YaHei", sans-serif';
        x.fillText(`掉落词缀核心 ×${r.coresGained.length}：${r.coresGained.map(id => (G.coresInfo ? (G.coresInfo().cores.find(c => c.id === id) || {}).name || id : id)).join('、')}`, 48, 388);
      }
      x.fillStyle = '#7f9c8a'; x.font = '14px "Microsoft YaHei", sans-serif';
      x.fillText('割草 · 本地生成  ' + new Date().toLocaleDateString('zh-CN'), 530, 392);
      return cv.toDataURL('image/png');
    } catch (e) { return ''; }
  }
  function manorCardHtml(r) {
    lastCardUrl = makeManorCard(r);
    if (!lastCardUrl) return '';
    return `<div class="manor-card"><div class="about-sub">🪪 庄园名片（本局成绩生成，可保存 PNG 分享）</div><img src="${lastCardUrl}" alt="庄园名片" class="manor-img"><div class="sheet-btns"><button class="btn sm" data-act="download-card" type="button">保存名片 PNG</button></div></div>`;
  }

  function showResult(r) {
    if (!r) return;
    if (r.mode === 'coin') {
      const slot = COIN_SLOTS.find(s => s.id === G.activeSlot());
      const pct = Math.round((r.bonusRate !== undefined ? r.bonusRate : CLEAR_BONUS_RATE) * 100);
      const reason = r.reason === 'clear'
        ? (r.autoCleared > 0 ? `已割达 ${Math.round(CLEAR_THRESHOLD * 100)}%，自动清掉剩余 ${fmtNum(r.autoCleared)} 丛，额外获得 +${pct}% 清场奖励` : `整块田清场，额外获得 +${pct}% 清场奖励`)
        : '提前收工 · 没有清场奖励';
      const sub = r.bonus > 0 ? `${reason}（+${fmtNum(r.bonus)}）` : reason;
      const rec = r.rec || {};
      const tag = k => rec[k] ? '<span class="record-tag">新纪录</span>' : '';
      let fastTxt = '';
      if (r.reason === 'clear') {
        if (rec.fastestClear) fastTxt = r.prevClearTime > 0 ? `<span class="record-tag">比上次快 ${(Math.max(0, r.prevClearTime - r.time)).toFixed(1)}s</span>` : '<span class="record-tag">首次清场</span>';
        else if (r.prevClearTime > 0) fastTxt = `<span class="dim">比最快慢 ${Math.max(0, r.time - r.prevClearTime).toFixed(1)}s</span>`;
      }
      setSheet(
        `<div class="res-head"><h2>${r.reason === 'clear' ? '丰收结算' : (r.reason === 'timeup' ? '工坊挑战 · 时间到' : '收工结算')}</h2><div class="sub">${sub}${r.firstReward ? ' · 🎁 ' + esc(r.firstReward) : ''}</div></div>
        <div class="res-grid">
          <div class="res-cell gold"><span>草币收入</span><b>+${fmtNum(r.total)}${tag('bestHarvest')}</b></div>
          <div class="res-cell"><span>割断草丛</span><b>${fmtNum(r.cuts)}</b></div>
          <div class="res-cell"><span>最高连斩</span><b>${fmtNum(r.maxCombo)}${tag('combo')}</b></div>
          <div class="res-cell"><span>挥割次数</span><b>${fmtNum(r.swings)}</b></div>
          <div class="res-cell"><span>道具草 / 道具</span><b>${r.props || 0} / ${r.itemsUsed || 0}</b></div>
          <div class="res-cell"><span>用时</span><b>${r.time.toFixed(1)}s ${fastTxt}</b></div>
          <div class="res-cell"><span>${ic('crown')} 草王击杀</span><b>${r.kings || 0}${r.bossReward ? ' <span class="dim">+' + fmtNum(r.bossReward) + '</span>' : ''}</b></div>
          <div class="res-cell"><span>${ic('bolt')} 组合 / 主动技能</span><b>${r.combos || 0} / ${r.skillsUsed || 0}</b></div>
        </div>
        ${r.coresGained && r.coresGained.length ? `<div class="hub-line"><span class="hub-k">💎 词缀核心</span><span class="dim">${r.coresGained.map(id => (CORE_UI_NAME[id] || id)).join('、')}（已入背包，可在田埂设施镶嵌）</span></div>` : ''}
        ${resultChartHtml(r)}
        ${achBlock(r.newAch, false)}
        ${manorCardHtml(r)}
        <div class="hub-line"><span class="hub-k">${ic('coin')} 草币余额</span><b>${fmtNum(r.coins)}</b> <span class="dim">已保存到「${slot ? slot.name : '自动存档'}」${r.newAch && r.newAch.length ? '（含成就奖励）' : ''}</span></div>
        <div class="sheet-btns">
          <button class="btn primary" data-act="result-retry" type="button">再开一局</button>
          <button class="btn" data-act="result-shop" type="button">去升级</button>
          <button class="btn ghost" data-act="result-hub" type="button">回金币主界面</button>
        </div>`, 'result');
      drawResultChart(r.timeline, 'coin', true);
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
      const evoName = r.evo ? (() => { try { const br = EVOLUTIONS[r.toolId].branches.find(b => b.id === r.evo); return br ? `${br.icon} ${br.name}` : r.evo; } catch (e) { return r.evo; } })() : '';
      const scoreDiff = r.rec && r.rec.bestScore && r.prevBestScore > 0 ? `<span class="record-tag">比上次最高 +${fmtNum(r.score - r.prevBestScore)}</span>` : '';
      setSheet(
        `<div class="res-head"><h2>试炼结算</h2><div class="sub">${diff.name}难度 · 限时 ${r.duration} 秒 · ${r.reason === 'timeup' ? '时间到' : ''}${evoName ? ' · 进化分支：' + evoName : ''}</div></div>
        <div class="res-grid">
          <div class="res-cell blue"><span>得分</span><b>${fmtNum(r.score)}${tag('bestScore')}${scoreDiff}</b></div>
          <div class="res-cell"><span>等级</span><b>Lv${r.level}${tag('bestLevel')}</b></div>
          <div class="res-cell"><span>最高连斩</span><b>${fmtNum(r.maxCombo)}${tag('bestCombo')}</b></div>
          <div class="res-cell gold"><span>获得星屑</span><b>+${fmtNum(r.dust)}</b></div>
          <div class="res-cell"><span>割断草丛</span><b>${fmtNum(r.cuts)}</b></div>
          <div class="res-cell"><span>道具草 / 组合</span><b>${r.props || 0} / ${r.combos || 0}</b></div>
          <div class="res-cell"><span>${ic('crown')} 草王击杀</span><b>${r.kings || 0}</b></div>
          <div class="res-cell"><span>${ic('bolt')} 主动技能释放</span><b>${r.skillsUsed || 0}</b></div>
        </div>
        ${resultChartHtml(r)}
        ${achBlock(r.newAch, true)}
        ${manorCardHtml(r)}
        <div class="hub-line"><span class="hub-k">${ic('spark')} 星屑余额</span><b>${fmtNum(r.dustTotal)}</b> <span class="dim">可在「经验商店」解锁初始工具、强化开局属性（与金币玩法无关）${r.newAch && r.newAch.length ? '；含成就奖励星屑' : ''}</span></div>
        <div class="sheet-btns">
          <button class="btn primary" data-act="result-retry" type="button">再来一局</button>
          <button class="btn" data-act="result-shop" type="button">去经验商店</button>
          <button class="btn ghost" data-act="result-hub" type="button">回经验主界面</button>
        </div>`, 'xp-result');
      drawResultChart(r.timeline, 'xp', true);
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
      `<div class="sheet-head"><h2>已暂停</h2><button class="btn ghost" data-act="close-sheet" type="button" aria-label="关闭">${ic('close')}</button></div>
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
    const isXp = G.game.state.mode === 'xp';
    el.runHint.textContent = isXp
      ? '走进草丛自动挥割 · 右键/空格 工具动作 · 升级三选一（含分支进化 / 专精卡）· 道具栏 1~5 · 主动技能按 E 或点右下技能键'
      : '走进草丛自动挥割 · 右键/空格 工具动作 · 道具栏 1~5 · 主动技能按 E · 已割 80% 刷草王（半血进二阶段）';
    el.runHint.hidden = false;
    el.runHint.style.animation = 'none'; void el.runHint.offsetWidth; el.runHint.style.animation = '';
    el.btnEnd.innerHTML = ic('check') + (isXp ? ' 放弃' : ' 收工');
  }

  function updateHud() {
    const S = G.game.state;
    if (!S || !S.active || !S.run) return;
    const r = S.run, st = S.stats, f = S.field;
    const isXp = S.mode === 'xp';
    const fmap = MAPS.find(m => m.w === f.W) || MAPS[0];
    const se = S.season || seasonOf(new Date());
    const we = S.weather || findWeather('clear');
    const fmapName = r.customMapName ? `工坊·${r.customMapName}` : fmap.name;
    const chal = r.challenge && r.challenge.time > 0 ? ` · ⏱限时${r.challenge.time}s${r.challenge.noItems ? '·禁道具' : ''}` : '';
    el.hudMode.textContent = isXp
      ? `经验玩法 · ${findXpDiff(S.diff.id).name} · ${fmap.name} · ${se.icon}${se.name}季 · ${we.icon}${we.name}`
      : `金币玩法 · ${fmapName} · ${se.icon}${se.name}季 · ${we.icon}${we.name}${chal}`;
    el.hudMain.className = 'hud-main' + (isXp ? ' xp' : '');
    if (isXp) {
      el.hudMain.textContent = `✦ ${fmtNum(r.totalYield)}`;
      el.hudSub.textContent = `已割 ${fmtNum(r.cuts)} 丛 · 道具草 ${r.props} · 最高连斩 ${fmtNum(r.maxCombo)}${r.evo ? ' · 分支已选' : ''}`;
      el.xpBarWrap.hidden = false;
      el.hudLevel.textContent = `Lv${r.level} · 经验 ${Math.floor(r.xp)}/${r.need} · 工具 Lv${(G.xpSave().tools && G.xpSave().tools[r.toolId]) || 1}`;
      el.xpBarFill.style.width = Math.min(100, r.xp / r.need * 100).toFixed(1) + '%';
      el.hudTimer.hidden = false;
      const tl = Math.max(0, S.timeLeft), m = Math.floor(tl / 60), s = Math.floor(tl % 60);
      el.timerText.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      el.hudTimer.classList.toggle('low', tl <= 20);
    } else {
      el.hudMain.textContent = `🪙 ${fmtNum(Math.floor(r.coins))}`;
      el.hudSub.textContent = `已割 ${fmtNum(r.cuts)} / ${fmtNum(f.total)} · 道具草 ${r.props} · 最高连斩 ${fmtNum(r.maxCombo)}${f.boss && f.boss.alive && f.boss.affix ? ` · 👑 ${f.boss.affix.icon}${f.boss.affix.mist ? '雾隐' : ''}${f.boss.affix.name}草王 ${Math.max(1, Math.ceil(f.boss.hp / f.boss.maxHp * 100))}%` : (f.boss && f.boss.alive ? ' · 👑 草王在场' : '')}`;
      el.xpBarWrap.hidden = true;
      if (r.challenge && r.challenge.time > 0) {
        el.hudTimer.hidden = false;
        const tl = Math.max(0, S.timeLeft), mm = Math.floor(tl / 60), ss = Math.floor(tl % 60);
        el.timerText.textContent = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
        el.hudTimer.classList.toggle('low', tl <= 15);
      } else el.hudTimer.hidden = true;
      el.hudSub.textContent += ` · ${we.icon}${we.rule || ''}`;
      if (r.toolDash) el.hudSub.textContent += ` · 🛻 冲刺 ${Math.max(0, r.toolDash.left).toFixed(1)}s`;
    }
    updateToolActBtn();
    /* V0.1.3 草丛秘境提示：传送门倒计时 / 小关目标与剩余秒数 */
    const sec = r.secret;
    if (sec) {
      if (sec.phase === 'portal') el.hudSub.textContent += ` · 🌀 秘境传送门 ${Math.max(0, sec.left).toFixed(1)}s（靠近进入）`;
      else if (sec.phase === 'active') {
        const hv = sec.type === 'combo' ? Math.max(sec.have || 0, r.combo) : (sec.have || 0);
        el.hudSub.textContent += ` · 🌀 秘境·${sec.name} ${hv}/${sec.need}（${Math.max(0, sec.left).toFixed(1)}s）`;
      }
    }
    el.comboNum.textContent = fmtNum(r.combo);
    const mul = 1 + r.combo * COMBO_STEP * (1 + (st.comboBonus || 0));
    el.comboMul.textContent = '×' + mul.toFixed(2);
    el.comboPill.classList.toggle('hot', r.combo >= 100);
    const emb = r.embrace && r.embrace.left > 0 ? r.embrace : null;
    if (el.comboEmbrace) {
      if (emb) {
        el.comboEmbrace.hidden = false;
        el.comboEmbrace.textContent = `${emb.icon} ${emb.name} ${emb.left.toFixed(1)}s`;
        el.comboEmbrace.className = 'embrace-tag' + (emb.tier >= 2 ? ' kuang' : '');
      } else el.comboEmbrace.hidden = true;
    }
    el.comboPill.hidden = r.combo <= 1 && !emb;
    if (r.combo !== lastCombo) {
      lastCombo = r.combo;
      el.comboPill.classList.remove('pop'); void el.comboPill.offsetWidth; el.comboPill.classList.add('pop');
    }
    const tool = findTool(st.toolId);
    el.toolPill.innerHTML = st.toolLv > 1 || isXp
      ? `${tool.icon} <b>${tool.name}</b> <span>Lv${st.toolLv || 1}</span>`
      : `${tool.icon} <b>${tool.name}</b>`;
    const buffs = G.game.activeBuffs();
    if (buffs.length) {
      el.hudBuffs.hidden = false;
      el.hudBuffs.innerHTML = buffs.map(b => `<span class="buff-chip${b.combo ? ' combo-chip' : ''}${b.buff === 'embrace' ? ' embrace-chip' : ''}" style="--c:${hex(b.color)}"><i>${b.icon}</i>${b.name}<b>${b.left == null ? '生效中' : b.left.toFixed(1) + 's'}</b></span>`).join('');
    } else {
      el.hudBuffs.hidden = true;
    }
    updateSkillBtn();
    updateItemBar(S);
    updateRadar(S, f);
  }

  /* HUD 工具基础动作按钮：每把工具自带，不占技能树；独立冷却（右键 / 空格 / 触屏点按） */
  function updateToolActBtn() {
    if (!el.toolActBtn) return;
    const a = G.toolActionInfo ? G.toolActionInfo() : null;
    if (!a) { el.toolActBtn.hidden = true; return; }
    el.toolActBtn.hidden = false;
    el.toolActIco.textContent = a.icon;
    el.toolActName.textContent = a.name;
    const cooling = a.cdLeft > 0.001;
    el.toolActBtn.classList.toggle('cooling', cooling);
    el.toolActBtn.disabled = cooling;
    el.toolActCd.textContent = cooling ? `冷却 ${a.cdLeft.toFixed(1)}s` : `就绪 · 冷却 ${a.cd}s`;
    el.toolActBtn.title = a.desc;
    el.toolActBtn.style.display = '';
  }
  /* HUD 主动技能按钮：有主动特性才显示；冷却中显示剩余秒数并置灰 */
  function updateSkillBtn() {
    if (!el.skillBtn) return;
    const sk = G.game.activeSkill ? G.game.activeSkill() : null;
    if (!sk) { if (!el.skillBtn.hidden) el.skillBtn.hidden = true; return; }
    el.skillBtn.hidden = false;
    el.skillIco.textContent = sk.icon;
    el.skillName.textContent = sk.name;
    const cooling = sk.cdLeft > 0.001;
    el.skillBtn.classList.toggle('cooling', cooling);
    el.skillBtn.disabled = cooling;
    el.skillCd.textContent = cooling ? `冷却 ${sk.cdLeft.toFixed(1)}s` : '就绪';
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
    const slots = Math.max(ITEM_BAR_BASE_SLOTS, Math.min(ITEM_BAR_SLOTS, save.barSlots || ITEM_BAR_BASE_SLOTS));
    const sig = JSON.stringify([kind, slots, bar, ITEMS.map(it => items[it.id] || 0), aim && aim.slot]);
    if (sig === lastKey) return;
    el.itemBar.dataset.sig = sig;
    let html = '';
    for (let i = 0; i < slots; i++) {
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

  /* 右下角缩略图雷达：金币玩法已割 ≥ RADAR_AT 时出现，高亮剩余草丛、玩家与草王（红点） */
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
    const pxw = (typeof G.playerPos === 'function') ? G.playerPos() : null;
    const dusk = S.weather && S.weather.id === 'dusk';
    const nearP = (wx, wz) => !dusk || !pxw || Math.hypot(wx - pxw.x, wz - pxw.z) <= 7.5;
    /* 剩余站立草丛：亮黄绿点（雾天雷达只在自身附近显示） */
    ctx.fillStyle = '#ffe066';
    for (let i = 0; i < f.count; i++) {
      if (f.state[i] !== 0) continue;
      if (!nearP(f.px[i], f.pz[i])) continue;
      const x = (f.px[i] + half) / span * W;
      const y = (f.pz[i] + half) / span * H;
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    /* 草王：红点 + 外圈 */
    const bs = f.boss;
    if (bs && bs.alive && nearP(bs.x, bs.z)) {
      const bx = (bs.x + half) / span * W, by = (bs.z + half) / span * H;
      ctx.fillStyle = '#ff3b5c';
      ctx.beginPath(); ctx.arc(bx, by, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,215,94,0.95)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(bx, by, 7, 0, Math.PI * 2); ctx.stroke();
    }
    /* 玩家：白色圆点 + 外圈 */
    if (pxw) {
      const ux = (pxw.x + half) / span * W, uy = (pxw.z + half) / span * H;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(ux, uy, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(ux, uy, 6, 0, Math.PI * 2); ctx.stroke();
    }
    const pct = ((f.total - f.remaining) / f.total * 100).toFixed(0);
    el.radarText.textContent = `剩余 ${f.remaining} 丛 · 已割 ${pct}%` + (bs && bs.alive ? ' · 👑 草王' : '');
  }

  /* ================= 事件 ================= */
  function onAct(act, t, e) {
    switch (act) {
      case 'close-sheet':
        if (sheetType === 'pause') G.resume();
        else if (sheetType === 'skill') G.closeSkillTree();
        else if (sheetType === 'stats') G.closeStats();
        else if (sheetType === 'codex') G.closeCodex();
        else if (sheetType === 'themes') G.closeThemes();
        else if (sheetType !== 'levelup' && sheetType !== 'confirm') closeSheet();
        break;
      case 'toggle-sfx': G.setSetting('sfx', !G.settings().sfx); openSettings(); break;
      case 'toggle-shake': G.setSetting('shake', !G.settings().shake); openSettings(); break;
      case 'toggle-lefty': G.setSetting('lefty', !G.settings().lefty); openSettings(); break;
      case 'toggle-contrast': G.setSetting('highContrast', !G.settings().highContrast); openSettings(); break;
      case 'set-uiscale': G.setSetting('uiScale', Number(t.dataset.id)); openSettings(); break;
      case 'set-grass': G.setSetting('grassId', t.dataset.id); openSettings(); break;
      case 'set-quality': G.setSetting('quality', t.dataset.id); openSettings(); break;
      case 'buy-bar-slot': G.buyBarSlot(); break;
      case 'toggle-autodouble': G.toggleAutoDouble(); break;
      case 'buy-theme': G.buyTheme(t.dataset.id); break;
      case 'select-theme': G.chooseTheme(t.dataset.id); break;
      case 'replay-chart': drawResultChart(chartData, chartMode, true); break;
      case 'ask-clear-saves':
        askConfirm({ title: '清空全部存档？', text: '金币玩法的 4 个存档（自动存档 + 3 个槽位）、经验玩法的星屑 / 商店 / 纪录 / 技能树、统计与成就，以及设置都会恢复默认，无法撤销。', ok: '确认清空', danger: true, onOk: () => G.clearAllSaves() });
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
      case 'use-skill': G.useSkill(); break;
      case 'open-skill': G.openSkillTree(t.dataset.kind, t.dataset.id); break;
      case 'open-stats': G.openStats(t.dataset.kind || 'coin'); break;
      case 'skill-reset': G.resetSkill(); break;
      case 'skill-light': G.lightSkill(t.dataset.path, Number(t.dataset.idx)); break;
      case 'skill-pick': G.lightSkill(t.dataset.path, Number(t.dataset.idx), Number(t.dataset.choice)); break;
      case 'skill-ult': G.lightSkill('ult', 0); break;
      case 'xp-opt':
        if (t.dataset.key === 'tool' && t.dataset.lock === '1') {
          toast('这把工具还没在经验商店解锁，先用星屑解锁它');
          return;
        }
        G.setXpOpt(t.dataset.key, t.dataset.id);
        break;
      case 'choose': G.choose(Number(t.dataset.idx)); break;
      case 'choose-secret': {
        const idx = Number(t.dataset.idx);
        setSheet(null, null);
        const r = G.chooseSecret(idx);
        if (r && r.ok) toast(r.msg);
        break;
      }
      /* V0.1.3 田庄养成 */
      case 'spirit-up-coin': G.upgradeSpirit(t.dataset.id, 'coin'); break;
      case 'spirit-up-dust': G.upgradeSpirit(t.dataset.id, 'dust'); break;
      case 'buy-facility': G.buyFacility(t.dataset.id); break;
      case 'claim-order': G.claimOrder(Number(t.dataset.idx)); break;
      case 'refresh-orders': G.refreshOrders(); break;
      case 'ws-new': {
        const info = G.workshopInfo();
        if (info.maps.length >= info.max) { toast(`工坊最多保存 ${info.max} 张图，请先删除一张`); return; }
        wsEdit = { id: null, name: '工坊草图' + (info.maps.length + 1), w: 36, grid: info.blankGrid, palette: '0', challenge: { ...info.defaultChallenge } };
        wsShare = null; renderWorkshop(); break;
      }
      case 'ws-edit': {
        const info = G.workshopInfo();
        const m = info.maps.find(x => x.id === t.dataset.id);
        if (!m) return;
        wsEdit = { id: m.id, name: m.name, w: m.w, grid: m.grid, palette: '0', challenge: m.challenge ? { ...m.challenge } : { ...info.defaultChallenge } };
        wsShare = null; renderWorkshop(); break;
      }
      case 'ws-time': if (wsEdit && wsEdit.challenge) { wsEdit.challenge.time = Number(t.dataset.v) || 0; renderWorkshop(true); } break;
      case 'ws-weather': if (wsEdit && wsEdit.challenge) { wsEdit.challenge.weather = t.dataset.v || 'auto'; renderWorkshop(true); } break;
      case 'ws-noitems': if (wsEdit && wsEdit.challenge) { wsEdit.challenge.noItems = !wsEdit.challenge.noItems; renderWorkshop(true); } break;
      case 'ws-palette': if (wsEdit) { wsEdit.palette = t.dataset.code; renderWorkshop(true); } break;
      case 'ws-cell': if (wsEdit) {
        const i = Number(t.dataset.i), g = wsEdit.grid.split('');
        g[i] = wsEdit.palette || '0'; wsEdit.grid = g.join(''); renderWorkshop(true);
      } break;
      case 'ws-size': if (wsEdit) { wsEdit.w = Number(t.dataset.w); renderWorkshop(true); } break;
      case 'ws-fill': if (wsEdit) { wsEdit.grid = '0'.repeat(144); renderWorkshop(true); } break;
      case 'ws-back': wsEdit = null; wsShare = null; renderWorkshop(); break;
      case 'ws-share': wsShare = wsShare === t.dataset.id ? null : t.dataset.id; renderWorkshop(); break;
      case 'ws-delete': {
        G.deleteWorkshopMap(t.dataset.id);
        if (wsShare === t.dataset.id) wsShare = null;
        if (wsEdit && wsEdit.id === t.dataset.id) wsEdit = null;
        renderWorkshop(); break;
      }
      case 'ws-save':
      case 'ws-save-play': {
        if (!wsEdit) return;
        const raw = { id: wsEdit.id || ('w' + Date.now().toString(36) + Math.floor(Math.random() * 999)), name: (wsEdit.name || '未命名草田').trim().slice(0, 12), w: wsEdit.w, grid: wsEdit.grid, challenge: wsEdit.challenge || { time: 0, weather: 'auto', noItems: false } };
        const r = G.saveWorkshop(raw);
        if (r.ok) {
          wsEdit = null;
          if (act === 'ws-save-play') G.startWorkshop(r.map.id);
          else renderWorkshop();
        }
        break;
      }
      case 'ws-import': {
        const inp = document.getElementById('wsImportInput');
        const r = G.importWorkshopCode(inp ? inp.value : '');
        if (r.ok) { wsShare = null; renderWorkshop(); }
        break;
      }
      case 'guide-off': if (G.setGuideOff) G.setGuideOff(true); break;
      case 'guide-on': if (G.setGuideOff) G.setGuideOff(false); break;
      case 'guide-claim': if (G.claimGuideReward) G.claimGuideReward(); break;
      case 'socket-core': if (G.socketCore) G.socketCore(t.dataset.id); break;
      case 'unsocket-core': if (G.unsocketCore) G.unsocketCore(Number(t.dataset.idx)); break;
      case 'pick-title': if (G.setTitle) G.setTitle(t.dataset.id || ''); break;
      case 'download-card': {
        if (lastCardUrl) {
          const a = document.createElement('a');
          a.href = lastCardUrl; a.download = 'grass-manor-card.png';
          document.body.appendChild(a); a.click(); a.remove();
          toast('庄园名片已保存为 PNG');
        }
        break;
      }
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
    if (t.id === 'wsNameInput' && wsEdit) { wsEdit.name = t.value; return; }
    if (t.dataset.act === 'volume') G.setSetting('volume', Number(t.value) / 100);
    else if (t.dataset.act === 'vibration') { G.setSetting('vibration', Number(t.value)); const lb = t.parentElement && t.parentElement.querySelector('.set-label .dim'); if (lb) lb.textContent = t.value + '%'; }
  });

  $('topLinks').addEventListener('click', e => { if (e.target.closest('.glass-btn')) G.audioClick(); });
  el.btnSettings.addEventListener('click', () => openSettings());
  el.btnAbout.addEventListener('click', () => openAbout());
  if (el.btnGuide) el.btnGuide.addEventListener('click', () => openGuide());
  el.btnCoin.addEventListener('click', () => G.showCoinHub());
  el.btnXp.addEventListener('click', () => G.showXpHub());
  el.btnCoinStart.addEventListener('click', () => G.startCoin());
  el.btnCoinShop.addEventListener('click', () => G.openShop('coin'));
  el.btnCoinSkill.addEventListener('click', () => G.openSkillTree('coin'));
  el.btnCoinStats.addEventListener('click', () => G.openStats('coin'));
  el.btnCoinBack.addEventListener('click', () => G.showStart());
  el.btnXpStart.addEventListener('click', () => G.startXp());
  el.btnXpShop.addEventListener('click', () => G.openShop('xp'));
  el.btnXpSkill.addEventListener('click', () => G.openSkillTree('xp'));
  el.btnXpStats.addEventListener('click', () => G.openStats('xp'));
  el.btnXpBack.addEventListener('click', () => G.showStart());
  if (el.btnCoinCodex) el.btnCoinCodex.addEventListener('click', () => G.openCodex('coin'));
  if (el.btnCoinTheme) el.btnCoinTheme.addEventListener('click', () => G.openThemeShop('coin'));
  if (el.btnCoinReborn) el.btnCoinReborn.addEventListener('click', () => G.askRebirth());
  if (el.btnXpCodex) el.btnXpCodex.addEventListener('click', () => G.openCodex('xp'));
  if (el.btnXpTheme) el.btnXpTheme.addEventListener('click', () => G.openThemeShop('xp'));
  if (el.btnCoinSpirits) el.btnCoinSpirits.addEventListener('click', () => G.openSpirits());
  if (el.btnCoinFacilities) el.btnCoinFacilities.addEventListener('click', () => G.openFacilities());
  if (el.btnCoinOrders) el.btnCoinOrders.addEventListener('click', () => G.openOrders());
  if (el.btnCoinWorkshop) el.btnCoinWorkshop.addEventListener('click', () => G.openWorkshop());
  if (el.btnXpSpirits) el.btnXpSpirits.addEventListener('click', () => G.openSpirits());
  if (el.btnXpOrders) el.btnXpOrders.addEventListener('click', () => G.openOrders());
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
  if (el.skillBtn) el.skillBtn.addEventListener('click', () => { G.useSkill(); });
  if (el.toolActBtn) el.toolActBtn.addEventListener('click', () => { if (G.useToolAction) G.useToolAction(); });
  if (el.startGuide) el.startGuide.addEventListener('click', e => {
    const off = e.target.closest('[data-act="guide-off"]');
    const claim = e.target.closest('[data-act="guide-claim"]');
    if (off && G.setGuideOff) { G.audioClick(); G.setGuideOff(true); }
    else if (claim && G.claimGuideReward) { G.audioClick(); G.claimGuideReward(); }
  });
  /* 右键工具基础动作（对局中、无弹窗时）；屏蔽浏览器右键菜单 */
  const gameCanvas = $('scene');
  if (gameCanvas) {
    gameCanvas.addEventListener('contextmenu', e => { e.preventDefault(); });
    gameCanvas.addEventListener('pointerdown', e => {
      if (e.button === 2 && sheetType === null && !el.hud.hidden && G.useToolAction) { e.preventDefault(); G.useToolAction(); }
    });
  }

  window.addEventListener('keydown', e => {
    if (sheetType === 'levelup') {
      if (e.code === 'Digit1') G.choose(0);
      else if (e.code === 'Digit2') G.choose(1);
      else if (e.code === 'Digit3') G.choose(2);
      return;
    }
    if (sheetType === 'secret') {
      if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
        const idx = Number(e.code.slice(-1)) - 1;
        setSheet(null, null);
        const r = G.chooseSecret(idx);
        if (r && r.ok) toast(r.msg);
      }
      return;
    }
    if (sheetType === null && !el.hud.hidden) {
      if (e.code === 'KeyE') { G.useSkill(); return; }
      if (e.code === 'Space') { e.preventDefault(); if (G.useToolAction) G.useToolAction(); return; }
      if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4' || e.code === 'Digit5') {
        G.useItemSlot(Number(e.code.slice(-1)) - 1);
        return;
      }
    }
    if (e.code === 'Escape') {
      if (sheetType === 'settings' || sheetType === 'about' || sheetType === 'guide') closeSheet();
      else if (sheetType === 'skill') G.closeSkillTree();
      else if (sheetType === 'stats') G.closeStats();
      else if (sheetType === 'codex') G.closeCodex();
      else if (sheetType === 'themes') G.closeThemes();
      else if (['spirits', 'facilities', 'orders', 'workshop'].includes(sheetType)) closeSheet();
      else if (sheetType === null && !el.hud.hidden) G.openPause();
      else if (sheetType === 'pause') G.resume();
    } else if (e.code === 'KeyP' && sheetType === null && !el.hud.hidden) G.openPause();
  });

  return {
    setScreen, refreshStart, refreshCoinHub, refreshXpHub, refreshShop,
    openSettings, openAbout, openGuide, openPause, closeSheet, askConfirm,
    openSkillTree, openStats, openCodex, openThemes,
    openSpirits, openFacilities, openOrders, openWorkshop,
    refreshSpirits, refreshFacilities, refreshOrders,
    showLevelUp, showSecretReward, showResult, showHud, updateHud, toast,
    getSheetType() { return sheetType; },
    getShopTab() { return shopTab; },
    setShopTab(t) { shopTab = t; }
  };
}
