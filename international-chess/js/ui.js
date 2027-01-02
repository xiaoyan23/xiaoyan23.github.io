/* ============ 国际象棋 · 界面与交互 ============
   路由：#/ 菜单 · #/game 对局 · #/multi 多人录名字 · #/multi-rank 多人排行 · #/settings 设置 · #/about 关于
   模式：本地 AI 人机对战 / 同屏双人 / 多人对战（3 人轮流或双循环、4 人单败或双败、6 人轮空淘汰；季军赛 / 5–6 名战 / 重置赛 / 决赛三局两胜均可选）
   功能：合法走法高亮、提示、悔棋、认输、和棋、SAN 记谱、可选对局计时、多人名人堂 */
var UI = (function () {
  'use strict';

  var VERSION = 'V0.4.1.1';
  var GLYPH = {
    w: { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙' },
    b: { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' }
  };
  /* 1.5px 线宽单色线性图标（内联 SVG，颜色随文字 currentColor） */
  var ICON_PATHS = {
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2z"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    puzzle: '<path d="M4 8h4V5a2 2 0 1 1 4 0v3h4v4h3a2 2 0 1 1 0 4h-3v4h-4v-3a2 2 0 1 0-4 0v3H4v-4h3a2 2 0 1 0 0-4H4V8z"/>',
    history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 15l4-5 4 3 5-7"/>',
    play: '<path d="M7 4.5v15l12-7.5z"/>',
    dice: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    bulb: '<path d="M9 18h6M10 22h4M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    restart: '<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13"/>',
    draw: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
    copy: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    first: '<path d="M19 20 9 12l10-8zM5 19V5"/>',
    prev: '<path d="M15 18l-6-6 6-6"/>',
    next: '<path d="M9 18l6-6-6-6"/>',
    last: '<path d="M5 4l10 8-10 8zM19 5v14"/>'
  };
  function ic(name, after) {
    var p = ICON_PATHS[name];
    if (!p) return '';
    return '<svg class="ic' + (after ? ' ic-r' : '') + '" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + p + '</svg>';
  }
  var START_COUNT = { P: 8, N: 2, B: 2, R: 2, Q: 1 };
  var CHANGELOG = [
    {
      v: VERSION, date: '2027-01-03', cur: true,
      items: [
        'AI 新增第四档「大师」：迭代加深至多 6 层并配合静态搜索，单步思考上限约 2.6 秒；新增人机「让子」选项（不让子 / 让一兵 / 让一马），状态栏、局面信息与存档副标题同步标注，让子不计入吃子统计',
        '残局挑战扩充至 30 关：保留原 10 关精编，新增 20 关引擎校验题库（10 关一步杀 + 10 关强制两步杀），提示中给出参考着法',
        '残局页新增「每日一题」：按日期固定抽 1 关，不占闯关进度，完成后自动记录连续打卡与累计天数，并纳入设置导出 / 导入',
        '对局回放页新增「复盘评估」：逐手给出 优 / 良 / 失误 / 漏着 评级与统计，并指出关键转折点；评估采用本地浅层搜索，仅供参考',
        '对局页走子记录支持点击回看历史局面（只读，不改当前棋局，棋盘 / 吃子栏 / 局面信息同步切换），可用「回到当前局面」、点击棋盘或 Esc 退出；吃子统计改按走子记录计算',
        '设置页新增「导入战绩 JSON」：与「导出战绩」配对，可分块覆盖设置、战绩、多人记录、存档、残局与每日一题进度'
      ]
    },
    {
      v: 'V0.3.1.9', date: '2027-01-02', cur: false,
      items: [
        '按 de-ai-ui 规范做界面收敛：字体改为 Inter / MiSans / HarmonyOS Sans / PingFang SC / Noto Sans SC 现代无衬线栈并全局启用等宽数字；间距与圆角收到 8px 栅格阶梯；取消选中态装饰性彩色描边与外发光，改靠底色明度差与主题色文字表达；成功 / 危险色降饱和；补全键盘焦点可见与「减弱动态效果」适配',
        '界面装饰 Emoji 改为 1.5px 线宽单色内联 SVG 图标（顶栏设置 / 关于、各功能按钮、提示 / 悔棋 / 和棋 / 认输 / 重开、回放控制、抽签 / 排行榜弹窗等），排行榜与名人堂名次改用「冠军 / 亚军 / 季军 / 第 N 名」文字，文案去掉感叹号（棋子字形 ♔♕♖♗♘♙♚♛♜♝♞♟ 保留）'
      ]
    },
    {
      v: 'V0.3.1.8', date: '2027-01-01', cur: false,
      items: [
        '顶栏「小游戏列表」入口只在开始菜单（首页）提供：进入对局、设置、关于、多人排行、残局、回放、多人录名字等页面后不再显示（页脚仍保留返回小游戏列表的链接）',
        '顶栏底部改为无缝过渡：去掉底边细线与外阴影，玻璃层向下多延伸约 14px 并由浓渐隐到全透明，背景模糊（blur 28px）自上而下衰减到 0，与页面背景画面自然衔接',
        '顶栏玻璃由 .topbar::before 单独承载（背景约 90% → 58% → 0 纵向渐隐），顶栏按钮与标题始终位于玻璃层之上；不支持 backdrop-filter 或开启「降低透明度」时回退为向下渐隐的实色'
      ]
    },
    {
      v: 'V0.3.1.6', date: '2027-01-01', cur: false,
      items: [
        '顶栏改为整体纵向渐变柔光玻璃：一整块玻璃越靠顶部越不透明（约 90%）、背景模糊越强（blur 24px + saturate 155%），越靠底部越通透（约 24%）、模糊越轻（中部约 58%）；模糊层由 mask-image 自上而下从实到虚平滑过渡，基底色随「琥珀 / 松石 / 暮云 / 雾蓝」主题变化',
        '顶栏按键（← 菜单 / 小游戏列表 / 设置 / 关于）与左上角图标按钮单独做更通透的玻璃：低透明度白色渐变底、白色高光描边、内高光与轻阴影，文字加深色投影保证可读；悬停时略提亮并叠加主题色边框高光',
        '不支持 backdrop-filter 或系统开启「降低透明度」时，顶栏回退为不透明深色渐变，隐藏模糊层'
      ]
    },
    {
      v: 'V0.3.1', date: '2026-12-30', cur: false,
      items: [
        '棋盘翻新为伪 3D 实体木板：统一左上光源的格子渐变与细倒角线、立体木板侧边厚度（随棋盘配色切换木质 / 石质 / 暮紫 / 雾蓝侧边）、外沿受光 / 压暗倒角',
        '棋子加入悬浮感：底部压扁柔和投影、字面渐变与描边、顶部微高光；合法落点与可吃子圆环带柔光，被将军的王改为红色径向光晕，选中框加金色外发光',
        '新增「柔光玻璃」视觉：半透明玻璃面板（详情面板 / 对局操作栏 / 棋盘托盘 / 走子记录 / 弹窗 / toast / 顶栏）配合背景柔光光斑与顶部内高光',
        '更多组件适配玻璃质感：按钮、模式卡片、输入框、统计格、排行榜行、时钟、多人预览与历届记录卡片统一为半透明浅底；不支持 backdrop-filter 或系统开启「降低透明度」时自动回退为实色',
        '顶栏左上角棋盘图标与「国际象棋」标题改为可点击：任意页面点击直接回到本项目开始菜单（多人赛进行中同样会先二次确认退出）'
      ]
    },
    {
      v: 'V0.3.0', date: '2026-12-30', cur: false,
      items: [
        '新增可选「4 人双败淘汰」（默认关闭）：胜者组半决赛 2 场 → 败者组首轮（两场负者）→ 胜者组决赛（两场胜者）→ 败者组决赛（败者组首轮胜者 vs 胜者组决赛负者）→ 总决赛（胜者组冠军 vs 败者组冠军），和棋换色加赛',
        '双败赛制新增可选「总决赛重置赛」（默认开启）：败者组冠军赢下首场总决赛时，自动追加一场「总决赛・重置赛」（双方交换黑白）；关闭时首场总决赛胜者即冠军',
        '双败下不设季军赛：败者组决赛负者为季军、败者组首轮负者为第四名；三局两胜只用于总决赛 / 重置赛，其余场次一场定胜负',
        '新增可选「3 人双循环」（默认关闭）：原有 3 场照旧，开赛随机选 1 队与另外两队各追加 1 场（交换黑白），共 5 场；相互胜负改为按多场交手胜场合计比较',
        '多人会话改为按场次类型（type）驱动推进与排名：4 人单败（半决赛 / 季军赛 / 决赛）、4 人双败（胜者组 / 败者组 / 总决赛）、6 人轮空淘汰统一处理',
        '首页多人设置、报名页与设置页同步新增「4 人双败淘汰」「总决赛重置赛」「3 人双循环」开关（按人数 / 赛制显示，报名页预览文案同步）',
        '历届记录标题标注「双败淘汰 / 双循环 / 重置赛开・关 / 总决赛三局两胜」，名人堂照旧累计每场胜负',
        '规则修订：困毙（轮到自己走棋却完全无子可动、即使未被将军）不再判和，改为立即判负、对方获胜；将死判定不变'
      ]
    },
    {
      v: 'V0.2.9', date: '2026-12-30', cur: false,
      items: [
        '多人对战新增「6 人 · 轮空淘汰」：录名字时可自定义 2 位轮空玩家（点名字旁的「出战 / 轮空」切换），其余 4 位随机抽签两两对阵',
        '6 人赛制：首轮 4 进 2 → 半决赛由首轮 2 位胜者分别对阵 2 位轮空玩家 → 决赛；和棋交换黑白加赛',
        '6 人赛可分别选择是否设「季军赛」（半决赛负者争第 3 名）与「5–6 名战」（首轮负者争第 5 名）；不设时对应名次并列',
        '4 人赛的季军赛改为可选：关闭后不再加赛，半决赛两位负者并列第 3 名（排行榜显示并列标签）',
        '4 人与 6 人淘汰赛抽签加入滚动抽签动画：随机配对过程先滚动再揭晓对阵表，确认后开始首场',
        '多人赛中途退出加入确认：对局中点击菜单 / 返回首页会提示当前场次，确认后作废本届并保留已填名字以便重开',
        '名人堂总榜新增排序方式切换：可按「夺冠优先」（夺冠 → 前二 → 胜率 → 胜场）或「胜率优先」查看',
        '首页多人设置同步支持 3 / 4 / 6 人、季军赛开关、5–6 名战开关与决赛赛制，设置页新增多人默认项'
      ]
    },
    {
      v: 'V0.2.6', date: '2026-12-30', cur: false,
      items: [
        '新增「多人对战」模式（独立于人机 / 双人）：3 人轮流对战（1 打 2 → 2 打 3 → 1 打 3，黑白轮换）；4 人随机抽签淘汰赛（半决赛 → 季军赛 → 决赛，和棋换色加赛）',
        '多人开局先录名字：每位玩家填写自己的名字，空白或重名会提示，全部填好才开始对战',
        '4 人赛新增季军赛：半决赛负者再打一场决出第 3 名，排行榜完整排出 1–4 名；决赛可选「一场定胜负 / 三局两胜」（先赢两局夺冠，每局交换黑白）',
        '多人对局页显示当前对阵与轮到谁走棋，支持认输、提议和棋、悔棋与本场重开',
        '赛后自动生成排行榜：3 人按积分（胜 2 平 1 负 0）→ 胜场 → 相互胜负排名；4 人为冠军 / 亚军 / 季军 / 第四名',
        '新增「多人排行」数据记录页：名人堂总榜（按名字累计夺冠、前二、参赛届数、胜场与胜率）与历届记录（每场结果、用时，最多 30 届）切换查看',
        '新增可选「对局计时」（设置页开启）：每方 5 / 10 / 15 分钟包干，轮到谁走棋谁倒计时，超时判负；多人赛同时记录每场用时',
        '首页新增多人对战入口与多人排行入口，多人场次计入本地战绩',
        '新增「残局挑战」：6 个经典杀法残局（3 个一步杀 + 3 个两步杀），白先按最优解破局，逐关解锁并记录进度',
        '新增「对局存档与回放」：自动保存最近 20 局（含多人赛每场），可逐手回放并一键复制 PGN 棋谱',
        '新增「AI 思考节奏」：快 / 中 / 慢三档停顿（0.15 / 0.6 / 1.2 秒），默认保持原速',
        '设置页新增「导出战绩 JSON」：一键把本地战绩、多人排行与对局存档复制为 JSON 文本'
      ]
    },
    {
      v: 'V0.1.0', date: '2026-12-29',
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
  var multi = null;          /* 多人赛会话：names / matches / cur / size / stage */
  var lobbyNames = null;     /* 多人录名字输入缓存（3–6 个） */
  var lobbyByes = null;      /* 6 人赛轮空玩家索引（最多 2 个） */
  var multiRankTab = 'hall'; /* 多人排行页签：hall 名人堂 / events 历届 */
  var multiHallSort = 'champ'; /* 名人堂排序：champ 夺冠优先 / rate 胜率优先 */
  var drawTimer = null;      /* 抽签滚动动画定时器 */
  var clock = null;          /* 对局计时：{ G, w, b, last } */
  var clockTimer = null;     /* 计时轮询句柄 */
  var replay = null;         /* 对局回放：{ rec, ply, s } */
  /* 残局挑战：白先按参考主线破局（line 为白黑交替的 UCI 着法，最终一步为将死） */
  var PUZZLES = [
    { name: '阿拉伯杀法', tag: '一步杀', hint: '车横切到黑王身旁将军：骑士守住 g8，国王封住 g7，黑王无处可逃。',
      fen: '7k/R7/5NK1/8/8/8/8/8 w - - 0 1', line: ['a7h7'] },
    { name: '底线杀', tag: '一步杀', hint: '黑王被自己的三个兵堵死在底线，把后送到第 8 横线。',
      fen: '6k1/5ppp/8/8/8/8/8/Q5K1 w - - 0 1', line: ['a1a8'] },
    { name: '闷杀', tag: '一步杀', hint: '黑王被自己的车和兵围死，骑士跳到 f7 将军。',
      fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', line: ['g5f7'] },
    { name: '底线引离', tag: '两步杀', hint: '第 1 步：战车沿底线将军，黑后只能垫在 e8；第 2 步：吃掉它杀王。',
      fen: '7k/6pp/2R5/1q6/8/8/2QP3P/4K3 w - - 0 1', line: ['c6c8', 'b5e8', 'c8e8'] },
    { name: '车后配合', tag: '两步杀', hint: '第 1 步：战车平到 h 线将军，黑王只能溜到 g8；第 2 步：后从 e 线杀入底线。',
      fen: 'N6k/2r2pp1/8/2R5/8/8/4Q3/6K1 w - - 0 1', line: ['c5h5', 'h8g8', 'e2e8'] },
    { name: '骑士挡道', tag: '两步杀', hint: '第 1 步：战车沿 g 线将军，黑方只能拿马挡住；第 2 步：后用吃马杀王。',
      fen: '4n1k1/7p/5Q2/2R5/8/8/8/7K w - - 0 1', line: ['c5g5', 'e8g7', 'f6g7'] },
    { name: '双车错', tag: '一步杀', hint: '一车在 f7 封住第 7 横线，另一车从 b3 沉到 b8 将军：黑王既下不了第 7 横线，也离不开第 8 横线。',
      fen: '3k4/5R2/2p5/5p2/8/1R6/8/3K4 w - - 0 1', line: ['b3b8'] },
    { name: '王护后', tag: '一步杀', hint: '后贴到 g7 将军，白王在 h6 保护后，黑王吃不了后，也找不到别的格子可逃。',
      fen: '6k1/8/5Q1K/2N5/p7/8/8/8 w - - 0 1', line: ['f6g7'] },
    { name: '升后封锁', tag: '两步杀', hint: '第 1 步：后从 h1 升到 h7，封死第 7 横线并看住 g8；黑王只能上 e8（或黑兵推进）；第 2 步：战车从 g1 沿 g 线沉到 g8 将杀。',
      fen: '5k2/8/8/8/4p3/8/8/2K3RQ w - - 0 1', line: ['h1h7', 'f8e8', 'g1g8'] },
    { name: '象控杀格', tag: '两步杀', hint: '第 1 步：白象平到 h6，提前守住 g7 格；黑王只能退到 h8（或黑兵推进）；第 2 步：后从 c7 走到 g7，有象保护，将杀。',
      fen: '6k1/2Q5/8/1p6/8/4B3/1K6/8 w - - 0 1', line: ['e3h6', 'g8h8', 'c7g7'] }
,
    { name: '后一步杀加练 1', tag: '一步杀', hint: '参考着法：Qc6#。白先走出这一步即可将死黑王。',
      fen: '6R1/2k5/7Q/1B3p2/8/K7/8/8 w - - 0 1', line: ['h6c6'] },
    { name: '后一步杀加练 2', tag: '一步杀', hint: '参考着法：Qc7#。白先走出这一步即可将死黑王。',
      fen: '8/1p1k1B2/8/2R1Q3/5K2/8/8/8 w - - 0 1', line: ['e5c7'] },
    { name: '车一步杀加练 1', tag: '一步杀', hint: '参考着法：Ra5#。白先走出这一步即可将死黑王。',
      fen: 'k1K3Q1/1p6/8/3R4/8/8/4B3/8 w - - 0 1', line: ['d5a5'] },
    { name: '后一步杀加练 3', tag: '一步杀', hint: '参考着法：Qf7#。白先走出这一步即可将死黑王。',
      fen: '5k2/8/8/p2Q1KN1/8/8/8/8 w - - 0 1', line: ['d5f7'] },
    { name: '车一步杀加练 2', tag: '一步杀', hint: '参考着法：Rh5#。白先走出这一步即可将死黑王。',
      fen: 'R4K1k/p7/8/1R6/8/8/3p4/8 w - - 0 1', line: ['b5h5'] },
    { name: '后一步杀加练 4', tag: '一步杀', hint: '参考着法：Qc7#。白先走出这一步即可将死黑王。',
      fen: '2k5/4p3/1K2NR2/5p2/8/8/7Q/8 w - - 0 1', line: ['h2c7'] },
    { name: '后一步杀加练 5', tag: '一步杀', hint: '参考着法：Qb8#。白先走出这一步即可将死黑王。',
      fen: 'k7/8/N7/7p/8/8/6K1/1Q6 w - - 0 1', line: ['b1b8'] },
    { name: '后一步杀加练 6', tag: '一步杀', hint: '参考着法：Qf7#。白先走出这一步即可将死黑王。',
      fen: '5k2/8/8/3Q4/1p6/8/B1K5/8 w - - 0 1', line: ['d5f7'] },
    { name: '后一步杀加练 7', tag: '一步杀', hint: '参考着法：Qg8#。白先走出这一步即可将死黑王。',
      fen: '7k/1p6/7p/7K/6R1/8/Q1N5/8 w - - 0 1', line: ['a2g8'] },
    { name: '后一步杀加练 8', tag: '一步杀', hint: '参考着法：Qg6#。白先走出这一步即可将死黑王。',
      fen: '2R5/1p4k1/8/1p4K1/8/8/8/1Q5B w - - 0 1', line: ['b1g6'] },
    { name: '车两步杀加练 1', tag: '两步杀', hint: '参考着法：Ra7+ → …Kh8 → Be5#。白先按主线走，黑方按提示应招。',
      fen: '4K3/7k/R2B4/p6p/6Q1/8/7p/8 w - - 0 1', line: ['a6a7', 'h7h8', 'd6e5'] },
    { name: '马两步杀加练 1', tag: '两步杀', hint: '参考着法：Nd6 → …Kb8 → Qb7#。白先按主线走，黑方按提示应招。',
      fen: '4N3/k7/p1Q1p3/8/8/8/3K4/8 w - - 0 1', line: ['e8d6', 'a7b8', 'c6b7'] },
    { name: '后两步杀加练 1', tag: '两步杀', hint: '参考着法：Qxg2+ → …Ka7 → Qb7#。白先按主线走，黑方按提示应招。',
      fen: 'k7/8/1R6/8/2B5/7K/6p1/7Q w - - 0 1', line: ['h1g2', 'a8a7', 'g2b7'] },
    { name: '王两步杀加练 1', tag: '两步杀', hint: '参考着法：Kf6 → …Kf8 → Rc8#。白先按主线走，黑方按提示应招。',
      fen: '1N4k1/8/2R1K3/5B2/8/8/6p1/8 w - - 0 1', line: ['e6f6', 'g8f8', 'c6c8'] },
    { name: '车两步杀加练 2', tag: '两步杀', hint: '参考着法：Rg6 → …Kh7 → Qh6#。白先按主线走，黑方按提示应招。',
      fen: '7k/p7/3R4/K7/8/8/2p4p/2Q5 w - - 0 1', line: ['d6g6', 'h8h7', 'c1h6'] },
    { name: '后两步杀加练 2', tag: '两步杀', hint: '参考着法：Qxg7 → …Kd8 → Rb8#。白先按主线走，黑方按提示应招。',
      fen: '4k3/6p1/1R6/5p2/p7/8/7K/6Q1 w - - 0 1', line: ['g1g7', 'e8d8', 'b6b8'] },
    { name: '车两步杀加练 3', tag: '两步杀', hint: '参考着法：Rb5 → …Ka8 → Ra3#。白先按主线走，黑方按提示应招。',
      fen: '8/k2Bp3/8/2R5/8/5R2/1K6/8 w - - 0 1', line: ['c5b5', 'a7a8', 'f3a3'] },
    { name: '后两步杀加练 3', tag: '两步杀', hint: '参考着法：Qb6 → …f4 → Qb8#。白先按主线走，黑方按提示应招。',
      fen: 'k7/2B5/3QK3/5p2/1p6/8/6p1/8 w - - 0 1', line: ['d6b6', 'f5f4', 'b6b8'] },
    { name: '车两步杀加练 4', tag: '两步杀', hint: '参考着法：Re2 → …c5 → Qg7#。白先按主线走，黑方按提示应招。',
      fen: '7Q/5k2/2p4K/p7/8/8/1p4R1/8 w - - 0 1', line: ['g2e2', 'c6c5', 'h8g7'] },
    { name: '马两步杀加练 2', tag: '两步杀', hint: '参考着法：Ne4 → …b6 → Rc7#。白先按主线走，黑方按提示应招。',
      fen: '2R3QK/1p2k3/8/8/8/8/5N2/8 w - - 0 1', line: ['f2e4', 'b7b6', 'c8c7'] }
  ];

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
      '<button type="button" class="brand" data-nav="menu" title="回到国际象棋首页" aria-label="回到国际象棋首页"><span class="logo">♞</span><div>' +
      '<h1>国际象棋</h1><div class="sub">小严23 · ' + VERSION + (sub ? ' · ' + sub : '') + '</div>' +
      '</div></button>' +
      '<nav class="topbar-acts">' +
      (active === 'game' ? '<button class="btn ghost" data-nav="menu">← 菜单</button>' : '') +
      (active === 'menu' ? '<a class="btn ghost topbar-games" href="../games/">小游戏列表</a>' : '') +
      '<button class="btn' + (active === 'settings' ? ' primary' : '') + '" data-nav="settings">' + ic('settings') + '设置</button>' +
      '<button class="btn' + (active === 'about' ? ' primary' : '') + '" data-nav="about">' + ic('info') + '关于</button>' +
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
    var isMulti = S.mode === 'multi';
    var resumeBtn = (G && !G.gameOver)
      ? '<button class="btn good big" data-nav="game" style="margin-right:.57rem">' + ic('play') + '继续对局' +
        (G.mode === 'multi' && multi && multi.matches[multi.cur] ? '（' + esc(multi.matches[multi.cur].short) + '）' : '') +
        '</button>'
      : '';
    var settingBody;
    if (isMulti) {
      var msz = multiSizeNow();
      var mDbl = msz === 4 && !!S.multiDouble;
      settingBody = '<div class="form-grid">' +
        '<div class="field"><label>对战人数</label>' +
        seg('multiSize', [['3 人 · 轮流', 3], ['4 人 · 淘汰', 4], ['6 人 · 轮空淘汰', 6]], msz) +
        '<div class="fhint">3 人：1 打 2 → 2 打 3 → 1 打 3（每场黑白轮换）；4 人：随机抽签，半决赛 → 决赛（或双败淘汰）；' +
        '6 人：2 位轮空直接进半决赛，其余 4 位随机两两对阵</div></div>' +
        (msz >= 4 ? '<div class="field"><label>' + (mDbl ? '总决赛赛制' : '决赛赛制') + '</label>' +
          seg('multiFinal', [['一场定胜负', 'bo1'], ['三局两胜', 'bo3']], S.multiFinal) +
          '<div class="fhint">' + (mDbl ? '仅双败的总决赛 / 重置赛生效' : '仅 4 / 6 人赛决赛生效') + '；三局两胜先赢两局者夺冠，每局交换黑白</div></div>' : '') +
        '</div>' +
        (msz === 3
          ? '<div class="mt">' + switchRow('multiLoop', '3 人双循环（可选）',
              '开启：随机 1 队与另外两队各加赛 1 场（交换黑白），共 5 场按积分排名；关闭：单循环 3 场', S.multiLoop) + '</div>'
          : '') +
        (msz === 4
          ? '<div class="mt">' + switchRow('multiDouble', '4 人双败淘汰（可选）',
              '开启：胜者组半决赛 → 败者组首轮 → 胜者组决赛 → 败者组决赛 → 总决赛（双败下不设季军赛）；关闭：单败淘汰', S.multiDouble) + '</div>'
          : '') +
        (msz >= 4 && !mDbl
          ? '<div class="mt">' + switchRow('multiThird', '季军赛（可选）',
              '开启：半决赛两位负者再打一场，决出第 3、4 名；关闭：两位负者并列第 3 名', S.multiThird) + '</div>'
          : '') +
        (msz === 4 && mDbl
          ? '<div class="mt">' + switchRow('multiReset', '总决赛重置赛（可选）',
              '开启：败者组冠军赢下首场总决赛时加赛一场（交换黑白）；关闭：首场总决赛胜者即冠军', S.multiReset) + '</div>' +
            '<div class="fhint mt">双败赛制下不设季军赛：败者组决赛负者为季军、败者组首轮负者为第四名。</div>'
          : '') +
        (msz === 6
          ? '<div class="mt">' + switchRow('multiFifth', '5–6 名战（可选）',
              '开启：首轮两位负者再打一场，决出第 5、6 名；关闭：首轮两位负者并列第 5 名', S.multiFifth) + '</div>'
          : '') +
        '<div class="fhint mt">点击开始后先填写每位玩家的名字，全部填好才开始对战（6 人赛在名字旁点「出战 / 轮空」自定义 2 位轮空玩家）；4 / 6 人赛先滚动抽签再开始首场，赛后生成排行榜并记入本地记录。</div>';
    } else {
      settingBody = '<div class="form-grid">' +
        '<div class="field"><label>AI 难度</label>' +
        seg('difficulty', [['轻松', 'easy'], ['普通', 'normal'], ['老手', 'hard'], ['大师', 'master']], S.difficulty, isPvp) +
        '<div class="fhint">轻松：浅层带随机；普通：2 层静态搜索；老手：迭代加深 3–4 层；大师：迭代加深至多 6 层（单步最多约 2.6 秒）</div></div>' +
        '<div class="field"><label>你的执子</label>' +
        seg('side', [['执白先手', 'w'], ['执黑后手', 'b'], ['随机', 'random']], S.side, isPvp) +
        '<div class="fhint">' + (isPvp ? '同屏双人由白方先走' : '人机模式生效；执黑时 AI 先走') + '</div></div>' +
        '<div class="field"><label>让子（仅人机）</label>' +
        seg('handicap', [['不让子', 'none'], ['让一兵', 'pawn'], ['让一马', 'knight']], S.handicap, isPvp) +
        '<div class="fhint">AI 开局少下一兵（b 兵）或一马（b8 / b1 马），同屏双人与多人对战不受影响</div></div>' +
        '<div class="field"><label>AI 思考节奏</label>' +
        seg('aiPace', [['快 · 0.15 秒', 'fast'], ['中 · 0.6 秒', 'normal'], ['慢 · 1.2 秒', 'slow']], S.aiPace) +
        '<div class="fhint">AI 落子前的停顿，慢档更像真人思考</div></div>' +
        '<div class="field"><label>界面主题</label>' + swatches('theme', App.THEMES, S.theme) + '</div>' +
        '<div class="field"><label>棋盘配色</label>' + swatches('board', App.BOARDS, S.board, true) + '</div>' +
        '</div><div class="mt">' + scaleField() + '</div>';
    }
    return topbar('menu', '开始菜单') +
      '<div class="wrap">' +
      '<div class="menu-hero"><div class="logo-big">♞</div>' +
      '<h1>国际象棋</h1><div class="sub">完整规则 · 本地 AI 人机对战 / 同屏双人 / 多人对战</div></div>' +

      '<section class="panel"><h2>选择模式</h2>' +
      '<div class="mode-grid">' +
      '<div class="mode-card' + (!isPvp && !isMulti ? ' on' : '') + '" data-mode="ai">' +
      '<div class="mname">♟ 本地 AI 人机对战</div>' +
      '<div class="mdesc">与本机 AI 对弈，四档难度任选（轻松 / 普通 / 老手 / 大师），可执白、执黑或随机，也可让 AI 一兵或一马。全程离线计算。</div></div>' +
      '<div class="mode-card' + (isPvp ? ' on' : '') + '" data-mode="pvp">' +
      '<div class="mname">♔♚ 同屏双人对战</div>' +
      '<div class="mdesc">白方与黑方轮流在同一块棋盘上落子，适合面对面切磋。</div></div>' +
      '<div class="mode-card' + (isMulti ? ' on' : '') + '" data-mode="multi">' +
      '<div class="mname">' + ic('users') + '多人对战</div>' +
      '<div class="mdesc">3 人轮流（或双循环 5 场）、4 人单败淘汰（或双败淘汰 + 可选重置赛）、6 人轮空淘汰（2 位轮空，其余 4 位随机对阵）；季军赛 / 5–6 名战 / 决赛赛制均可选，赛后生成排行榜。</div></div>' +
      '</div>' +
      '<div class="row mt" style="justify-content:center">' +
      resumeBtn +
      '<button class="btn primary big" data-act="start">' + (isMulti ? ic('play') + '设置名字，开始对战' : '开始对弈 →') + '</button></div>' +
      '</section>' +

      '<section class="panel"><h2>开局设置 <span class="dim">（设置页也可修改）</span></h2>' +
      settingBody + '</section>' +

      '<section class="panel"><h2>玩法速览</h2>' +
      '<p class="muted">点击己方棋子查看合法落点，再点目标格走子；兵到底线可自选升变为后、车、象、马。' +
      '支持王车易位、吃过路兵、合法走法高亮、提示、悔棋、认输与提议和棋。' +
      '人机与双人对局均可随时悔棋，战绩与选项仅保存在本机浏览器。' +
      '多人对战支持 3 人轮流 / 双循环、4 人单败 / 双败淘汰（可选重置赛）与 6 人轮空淘汰，完赛后生成排行榜并累计名人堂。' +
      '另有 ' + PUZZLES.length + ' 关残局挑战与每日一题（白先破局）、最近 20 局对局回放（可复制 PGN 与复盘评估）。</p>' +
      '<div class="row wrap"><button class="btn" data-nav="puzzle">' + ic('puzzle') + '残局挑战（' + App.puzzleSolved.length + '/' + PUZZLES.length + '）</button>' +
      '<button class="btn" data-nav="archive">' + ic('history') + '对局回放（' + App.archive.length + '）</button>' +
      '<button class="btn" data-nav="settings">' + ic('settings') + '全部设置</button>' +
      '<button class="btn" data-nav="multi-rank">' + ic('award') + '多人排行（' + App.multiRecords.length + '）</button>' +
      '<button class="btn ghost" data-nav="about">' + ic('info') + '规则与关于</button></div></section>' +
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
      seg('mode', [['本地 AI 人机', 'ai'], ['同屏双人', 'pvp'], ['多人对战', 'multi']], S.mode) + '</div>' +
      '<div class="field"><label>AI 难度</label>' +
      seg('difficulty', [['轻松', 'easy'], ['普通', 'normal'], ['老手', 'hard'], ['大师', 'master']], S.difficulty) + '</div>' +
      '<div class="field"><label>人机执子</label>' +
      seg('side', [['执白先手', 'w'], ['执黑后手', 'b'], ['随机', 'random']], S.side) + '</div>' +
      '<div class="field"><label>人机让子</label>' +
      seg('handicap', [['不让子', 'none'], ['让一兵', 'pawn'], ['让一马', 'knight']], S.handicap) +
      '<div class="fhint">AI 开局少下一兵（b 兵）或一马（b8 / b1 马），仅人机模式生效</div></div>' +
      '<div class="field"><label>AI 思考节奏</label>' +
      seg('aiPace', [['快 · 0.15 秒', 'fast'], ['中 · 0.6 秒', 'normal'], ['慢 · 1.2 秒', 'slow']], S.aiPace) +
      '<div class="fhint">AI 落子前的停顿：快 0.15 秒（默认）/ 中 0.6 秒 / 慢 1.2 秒</div></div>' +
      '</div></section>' +

      '<section class="panel"><h2>多人对战默认</h2>' +
      '<div class="field"><label>对战人数</label>' +
      seg('multiSize', [['3 人 · 轮流', 3], ['4 人 · 淘汰', 4], ['6 人 · 轮空淘汰', 6]], multiSizeNow()) +
      '<div class="fhint">6 人赛：录名字时自定义 2 位轮空玩家，其余 4 位随机两两对阵，胜者再对阵轮空玩家，胜者进决赛</div></div>' +
      '<div class="field mt"><label>决赛赛制（4 / 6 人）</label>' +
      seg('multiFinal', [['一场定胜负', 'bo1'], ['三局两胜', 'bo3']], S.multiFinal) +
      '<div class="fhint">双败赛制下仅总决赛 / 重置赛生效</div></div>' +
      '<div class="mt">' + switchRow('multiLoop', '3 人双循环（可选 · 仅 3 人赛）',
        '开启：随机 1 队与另外两队各加赛 1 场（交换黑白），共 5 场按积分排名', S.multiLoop) + '</div>' +
      '<div>' + switchRow('multiDouble', '4 人双败淘汰（可选 · 仅 4 人赛）',
        '开启：胜者组半决赛 → 败者组首轮 → 胜者组决赛 → 败者组决赛 → 总决赛；双败下不设季军赛', S.multiDouble) + '</div>' +
      '<div>' + switchRow('multiReset', '总决赛重置赛（可选 · 双败）',
        '开启：败者组冠军赢下首场总决赛时加赛一场（交换黑白）；关闭：首场总决赛胜者即冠军', S.multiReset) + '</div>' +
      '<div class="mt">' + switchRow('multiThird', '季军赛（可选 · 4 / 6 人）',
        '单败淘汰赛：半决赛两位负者再打一场决出第 3 名；关闭后两位负者并列第 3 名（双败赛制下本项强制关闭）', S.multiThird) + '</div>' +
      '<div>' + switchRow('multiFifth', '5–6 名战（可选 · 仅 6 人赛）',
        '首轮两位负者再打一场决出第 5 名；关闭后两位负者并列第 5 名', S.multiFifth) + '</div>' +
      '</section>' +

      '<section class="panel"><h2>对局辅助</h2>' +
      switchRow('showLegal', '合法走法高亮', '选中棋子后显示可走格与可吃子提示', S.showLegal) +
      switchRow('showLast', '最后一步标记', '在棋盘上标出双方最近一次起止格', S.showLast) +
      switchRow('showCoords', '棋盘坐标', '显示 a–h 与 1–8 坐标', S.showCoords) +
      switchRow('sound', '音效', '落子、吃子与终局提示音', S.sound) +
      '</section>' +

      '<section class="panel"><h2>对局计时 <span class="dim">（可选 · 包干制）</span></h2>' +
      switchRow('clockOn', '启用对局计时', '轮到谁走棋谁的时间倒计时，单方时间用完即超时判负；切出页面或弹窗时自动暂停', S.clockOn) +
      '<div class="switch-row"><div><div class="sr-t">每方时限</div>' +
      '<div class="sr-d">5 / 10 / 15 分钟包干，超时判负；多人赛会记录每场用时</div></div>' +
      '<div class="seg">' + seg('clockMin', [['5 分钟', 5], ['10 分钟', 10], ['15 分钟', 15]], Number(S.clockMin)) + '</div></div>' +
      '</section>' +

      '<section class="panel"><h2>本地战绩 <span class="dim">（仅存在本机浏览器）</span></h2>' +
      '<div class="stat-grid">' +
      '<div class="stat"><div class="v">' + st.games + '</div><div class="k">总对局</div></div>' +
      '<div class="stat"><div class="v">' + st.wins + '</div><div class="k">人机胜</div></div>' +
      '<div class="stat"><div class="v">' + st.losses + '</div><div class="k">人机负</div></div>' +
      '<div class="stat"><div class="v">' + st.draws + '</div><div class="k">人机和</div></div>' +
      '<div class="stat"><div class="v">' + st.pvp + '</div><div class="k">双人对局</div></div>' +
      '<div class="stat"><div class="v">' + (st.multi || 0) + '</div><div class="k">多人场次</div></div>' +
      '</div>' +
      '<div class="row wrap mt"><button class="btn" data-nav="multi-rank">' + ic('award') + '多人排行（' + App.multiRecords.length + '）</button>' +
      '<button class="btn" data-nav="archive">' + ic('history') + '对局回放（' + App.archive.length + '）</button>' +
      '<button class="btn" data-act="export-stats">' + ic('download') + '导出战绩 JSON</button>' +
      '<button class="btn" data-act="import-stats">' + ic('upload') + '导入战绩 JSON</button>' +
      '<button class="btn danger" data-act="clear-stats">清空战绩</button>' +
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
      '<p class="muted">一个纯本地运行的国际象棋网页：完整 FIDE 规则引擎，支持本地 AI 人机对战、同屏双人热座与 3 / 4 / 6 人多人对战。' +
      'AI 在本机完成计算，不联网、不上传任何数据，设置、战绩与多人排行只存在你的浏览器里。</p>' +
      '<div class="row wrap mt" style="gap:16px">' +
      '<span class="hint">版本 <b class="gold-t">' + VERSION + '</b></span>' +
      '<span class="hint">作者 ID：<b class="about-id">小严23</b></span>' +
      '<span class="hint">类型：单机 / AI / 双人 / 多人 · 纯本地存档</span></div></section>' +

      '<section class="panel"><h2>规则与操作</h2>' +
      '<ul class="rule-list">' +
      '<li>白方先走；点己方棋子显示合法落点，再点目标格完成走子，点其他己方棋子可改选。</li>' +
      '<li>兵首次可走两格；对方兵可沿斜线「吃过路兵」；兵到底线弹窗自选升变为后、车、象或马。</li>' +
      '<li>王与车未动、路径无子且王不经过受攻击格时可王车易位（短易位 O-O / 长易位 O-O-O）。</li>' +
      '<li>将死或困毙（轮到自己走棋时无任何合法走法，不论是否被将军）均立即判负、对方获胜；50 步规则（100 半回合）、三次重复局面、子力不足均判和。</li>' +
      '<li>对局中可用「提示」获取一步建议、「悔棋」回退、「认输」结束或「提议和棋」协商。</li>' +
      '<li>多人对战：3 人轮流（1 打 2 → 2 打 3 → 1 打 3，黑白轮换，胜 2 分 / 和 1 分 / 负 0 分，积分 → 胜场 → 相互胜负排名）；' +
      '可选「3 人双循环」：随机 1 队与另外两队各加赛 1 场（交换黑白），共 5 场，相互胜负按多场交手胜场合计比较。' +
      '4 人随机抽签（半决赛 → 决赛），淘汰赛和棋交换黑白加赛，决赛可选一场定胜负或三局两胜；' +
      '季军赛可选（关闭时半决赛负者并列第 3）。</li>' +
      '<li>4 人双败淘汰（可选）：胜者组半决赛 2 场 → 败者组首轮（两场负者）→ 胜者组决赛（两场胜者）→ 败者组决赛（败者组首轮胜者 vs 胜者组决赛负者）→ 总决赛（胜者组冠军 vs 败者组冠军）；' +
      '开启「总决赛重置赛」时，若败者组冠军赢下首场总决赛则追加一场重置赛（双方交换黑白），关闭时首场总决赛胜者即冠军。' +
      '双败下不设季军赛（败者组决赛负者季军、败者组首轮负者第四名），三局两胜仅用于总决赛 / 重置赛。</li>' +
      '<li>6 人轮空淘汰：录名字时可自定义 2 位轮空玩家直接进入半决赛，其余 4 位随机抽签两两对阵；' +
      '首轮 2 位胜者分别对阵 2 位轮空玩家，胜者进入决赛。可选「季军赛」（半决赛负者争第 3 名）与「5–6 名战」（首轮负者争第 5 名），不设时对应名次并列。</li>' +
      '<li>淘汰赛抽签带滚动动画，先随机配对再揭晓对阵表；多人赛中途退出会二次确认，确认后本届作废（已填名字保留）。</li>' +
      '<li>对局计时（可选）：每方 5 / 10 / 15 分钟包干，轮到谁走棋谁倒计时，超时判负；多人赛记录每场用时，名人堂按名字累计历届成绩，可按夺冠优先或胜率优先排序。</li>' +
      '<li>残局挑战：' + PUZZLES.length + ' 个杀法残局题库（一步杀 / 两步杀，逐关解锁），白先走出参考最优着法即破局；黑方按主线自动应招，走错会提示重试。另有「每日一题」：每天按日期固定抽 1 关，完成后记录连续打卡天数。</li>' +
      '<li>对局回放：每局结束自动存档最近 20 局（含多人赛每场），可逐手回放并复制 PGN；设置页可一键导出战绩 JSON。</li>' +
      '</ul></section>' +

      '<section class="panel"><h2>联系我</h2>' +
      '<a class="about-link" href="https://b23.tv/B35VmGK" target="_blank" rel="noopener">【小严23的个人空间-哔哩哔哩】 https://b23.tv/B35VmGK</a>' +
      '</section>' +

      '<section class="panel"><h2>更新日志 <span class="dim">当前版本 ' + VERSION + '（0.x 为公测阶段）</span></h2>' +
      '<div class="log">' + log + '</div></section>' +
      footer() + '</div>';
  }

  /* ---------- 对局计时（可选的每方包干时间） ---------- */
  function nowMs() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }
  function clockFullMs() {
    var m = Number(App.S.clockMin);
    if ([5, 10, 15].indexOf(m) < 0) m = 10;
    return m * 60000;
  }
  function fmtClock(ms) {
    ms = Math.max(0, ms || 0);
    var total = Math.ceil(ms / 1000);
    var m = Math.floor(total / 60), s = total % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function fmtDur(ms) {
    ms = Math.max(0, ms || 0);
    var total = Math.round(ms / 1000);
    var m = Math.floor(total / 60), s = total % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function clockEnsure() {
    if (!App.S.clockOn || !G || G.gameOver || G.mode === 'puzzle') { clock = null; return null; }
    if (!clock || clock.G !== G) {
      var ms = clockFullMs();
      clock = { G: G, w: ms, b: ms, last: nowMs() };
    }
    return clock;
  }
  function clockReset() { clock = null; }
  function updateClockDom() {
    if (!G || !clock) return;
    var wEl = document.getElementById('clockWVal'), bEl = document.getElementById('clockBVal');
    if (wEl) wEl.textContent = fmtClock(clock.w);
    if (bEl) bEl.textContent = fmtClock(clock.b);
    var wB = document.getElementById('clockWBox'), bB = document.getElementById('clockBBox');
    if (wB) wB.className = 'clock-item' + (G.s.turn === 'w' && !G.gameOver ? ' active' : '') + (clock.w <= 10000 ? ' low' : '');
    if (bB) bB.className = 'clock-item' + (G.s.turn === 'b' && !G.gameOver ? ' active' : '') + (clock.b <= 10000 ? ' low' : '');
  }
  /* 返回 true 表示本次触发了超时终局（已重绘） */
  function clockTick(nowArg) {
    if (!App.S.clockOn || !G || G.gameOver || G.mode === 'puzzle' || hash() !== 'game') return false;
    var c = clockEnsure();
    if (!c) return false;
    var now = (typeof nowArg === 'number') ? nowArg : nowMs();
    var mask = document.getElementById('modalMask');
    if (mask && !mask.hidden) { c.last = now; return false; }
    var dt = now - c.last;
    if (dt <= 0) return false;
    if (dt > 1000) { c.last = now; return false; }   /* 切后台 / 暂停过久不扣时 */
    c.last = now;
    var side = G.s.turn;
    if (G.mode === 'ai' && side === G.aiColor) { updateClockDom(); return false; }
    c[side] = Math.max(0, c[side] - dt);
    updateClockDom();
    if (c[side] <= 0) {
      var winner = Engine.opp(side);
      finish({ result: winner, label: sideName(winner) + '胜',
        detail: sideName(side) + '超时判负 · ' + sideName(winner) + '获胜', reason: 'timeout' });
      return true;
    }
    return false;
  }
  function startClockTimer() {
    if (clockTimer) return;
    clockTimer = setInterval(function () { clockTick(); }, 200);
  }
  function stopClockTimer() { if (clockTimer) { clearInterval(clockTimer); clockTimer = null; } }

  /* ---------- 多人对战 ---------- */
  var CHESS_REASON = {
    checkmate: '将死', stalemate: '困毙', fifty: '50 步规则', repetition: '三次重复局面',
    material: '子力不足', resign: '认输', agreement: '双方同意和棋', timeout: '超时判负'
  };
  function reasonText(r) { return CHESS_REASON[r] || r || ''; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateText(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function go(v) { window.location.hash = v ? '#/' + v : '#/'; render(); }
  /* 中途退出多人赛：作废本届，保留已填名字 */
  function abandonMulti() {
    var keepNames = multi && multi.names ? multi.names.slice() : null;
    var keepByes = multi && multi.byes ? multi.byes.slice() : null;
    stopTimers();
    stopClockTimer();
    stopDrawAnimation();
    clockReset();
    multi = null;
    G = null;
    replay = null;
    lobbyNames = keepNames;
    lobbyByes = keepByes;
    window.location.hash = '#/';
    render();
    toast('已退出本届多人赛');
  }

  function multiSizeNow() {
    var n = Number(App.S.multiSize);
    return n === 4 ? 4 : (n === 6 ? 6 : 3);
  }
  function shuffleArr(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function lobbyArr() {
    if (!lobbyNames) lobbyNames = ['', '', '', '', '', ''];
    while (lobbyNames.length < 6) lobbyNames.push('');
    return lobbyNames;
  }
  function lobbyByeArr() {
    if (!lobbyByes) lobbyByes = [0, 1];
    var out = [];
    lobbyByes.forEach(function (n) { n = Number(n); if (n >= 0 && n < 6 && out.indexOf(n) < 0) out.push(n); });
    while (out.length > 2) out.shift();
    out.sort(function (x, y) { return x - y; });
    lobbyByes = out;
    return lobbyByes;
  }
  function toggleBye(i) {
    if (!(i >= 0 && i < 6)) return;
    var b = lobbyByeArr();
    var pos = b.indexOf(i);
    if (pos >= 0) b.splice(pos, 1);
    else { b.push(i); while (b.length > 2) b.shift(); }
    b.sort(function (x, y) { return x - y; });
    render();
  }
  function lobbyPreviewHTML() {
    var size = multiSizeNow();
    var names = lobbyArr();
    function nm(i) {
      var v = (names[i] || '').trim();
      return '<b>' + (v ? esc(v) : '玩家' + (i + 1)) + '</b>';
    }
    if (size === 3) {
      var loopOn = !!App.S.multiLoop;
      return '<div class="multi-sched">' +
        '<div><span class="ms-no">第 1 场</span> ' + nm(0) + '（白） vs ' + nm(1) + '（黑）</div>' +
        '<div><span class="ms-no">第 2 场</span> ' + nm(1) + '（白） vs ' + nm(2) + '（黑）</div>' +
        '<div><span class="ms-no">第 3 场</span> ' + nm(2) + '（白） vs ' + nm(0) + '（黑）</div>' +
        (loopOn
          ? '<div><span class="ms-no">第 4–5 场</span> 双循环加赛：开赛随机选 1 队，与另外两队各加赛 1 场（交换黑白）</div>' +
            '<div class="hint mt">共 5 场；胜 2 分 / 和 1 分 / 负 0 分，按积分 → 胜场 → 相互胜负（多场交手按胜场合计）排出 1–3 名。</div>'
          : '<div class="hint mt">共 3 场，每人各下两场且黑白各一次；胜 2 分 / 和 1 分 / 负 0 分，按积分排出 1–3 名。</div>') +
        '</div>';
    }
    var isBo3 = App.S.multiFinal === 'bo3';
    var finTxt = isBo3 ? '三局两胜，先赢两局夺冠' : '一场定胜负';
    var thirdOn = !!App.S.multiThird;
    var thirdLine = thirdOn ? '半决赛两位负者对决，决出第 3、4 名' : '<span class="dim">未开启（半决赛两位负者并列第 3 名）</span>';
    if (size === 4) {
      if (App.S.multiDouble) {
        var resetOn = !!App.S.multiReset;
        return '<div class="multi-sched">' +
          '<div><span class="ms-no">胜者组半决赛</span> 随机抽签，两两对战（' + nm(0) + ' / ' + nm(1) + ' / ' + nm(2) + ' / ' + nm(3) + '）→ 2 位胜者进胜者组决赛</div>' +
          '<div><span class="ms-no">败者组首轮</span> 两场胜者组半决赛的负者对决，负者第四名</div>' +
          '<div><span class="ms-no">胜者组决赛</span> 两位胜者对决，胜者直通总决赛，负者落入败者组决赛</div>' +
          '<div><span class="ms-no">败者组决赛</span> 败者组首轮胜者 vs 胜者组决赛负者，负者季军</div>' +
          '<div><span class="ms-no">总决赛</span> 胜者组冠军 vs 败者组冠军（' + finTxt + '）</div>' +
          '<div><span class="ms-no">重置赛</span>' + (resetOn
            ? ' 开启：败者组冠军赢下首场总决赛时加赛一场（双方交换黑白）；否则首场即决胜'
            : ' <span class="dim">未开启：首场总决赛胜者即冠军</span>') + '</div>' +
          '<div class="hint mt">双败淘汰不设季军赛（败者组决赛负者季军、败者组首轮负者第四名）；' +
          '除总决赛 / 重置赛外均一场定胜负，和棋换色加赛。</div></div>';
      }
      return '<div class="multi-sched">' +
        '<div><span class="ms-no">半决赛</span> 随机抽签，两两对战（' + nm(0) + ' / ' + nm(1) + ' / ' + nm(2) + ' / ' + nm(3) + '）</div>' +
        '<div><span class="ms-no">季军赛</span> ' + thirdLine + '</div>' +
        '<div><span class="ms-no">决赛</span> 半决赛两位胜者对决（' + finTxt + '）</div>' +
        '<div class="hint mt">每场淘汰赛和棋则交换黑白加赛，直到分出胜负；' +
        (thirdOn ? '最终完整排出冠军、亚军、季军、第四名。' : '最终排出冠军、亚军，半决赛两位负者并列第 3 名。') + '</div></div>';
    }
    var byes = lobbyByeArr();
    var fifthOn = !!App.S.multiFifth;
    var byeTxt = byes.length ? byes.map(nm).join('、') : '<span class="dim">（未选）</span>';
    var restTxt = byes.length === 2 ? '<span class="dim">· 其余 4 位随机抽签</span>'
      : '<span class="dim">· 还需选择 ' + (2 - byes.length) + ' 位轮空玩家</span>';
    return '<div class="multi-sched">' +
      '<div><span class="ms-no">轮空</span> ' + byeTxt + ' 直接进入半决赛 ' + restTxt + '</div>' +
      '<div><span class="ms-no">首轮</span> 其余 4 位随机两两对阵 → 2 位胜者晋级</div>' +
      '<div><span class="ms-no">半决赛</span> 首轮 2 位胜者分别对阵 2 位轮空玩家 → 2 位胜者进决赛</div>' +
      '<div><span class="ms-no">季军赛</span> ' + thirdLine + '</div>' +
      '<div><span class="ms-no">5–6 名战</span> ' + (fifthOn ? '首轮两位负者对决，决出第 5、6 名' : '<span class="dim">未开启（首轮两位负者并列第 5 名）</span>') + '</div>' +
      '<div><span class="ms-no">决赛</span> 半决赛两位胜者对决（' + finTxt + '）</div>' +
      '<div class="hint mt">所有淘汰赛和棋都交换黑白加赛，直到分出胜负。</div></div>';
  }
  function refreshLobbyPreview() {
    var el = document.getElementById('lobbyPreview');
    if (el) el.innerHTML = lobbyPreviewHTML();
  }
  function viewMultiLobby() {
    var size = multiSizeNow();
    var names = lobbyArr();
    var byes = lobbyByeArr();
    var inputs = '';
    for (var i = 0; i < size; i++) {
      var isBye = size === 6 && byes.indexOf(i) >= 0;
      var field = '<label class="name-field"><span class="nf-no">' + (i + 1) + '</span>' +
        '<input type="text" maxlength="10" autocomplete="off" spellcheck="false" data-lobby-name="' + i + '" value="' +
        esc(names[i] || '') + '" placeholder="玩家 ' + (i + 1) + ' 的名字" aria-label="玩家 ' + (i + 1) + ' 的名字"></label>';
      inputs += size === 6
        ? '<div class="name-cell' + (isBye ? ' bye' : '') + '">' + field +
          '<button class="btn bye-btn' + (isBye ? ' on' : '') + '" data-bye="' + i + '" title="点击切换 轮空 / 出战">' +
          (isBye ? '轮空' : '出战') + '</button></div>'
        : field;
    }
    return topbar('multi', '多人对战 · 先填好每位玩家的名字') +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>选择人数</h2>' +
      '<div class="seg">' + seg('multiSize', [['3 人 · 轮流对战', 3], ['4 人 · 随机淘汰', 4], ['6 人 · 轮空淘汰', 6]], size) + '</div>' +
      (size >= 4
        ? '<div class="row wrap mt"><span class="hint">' + (size === 4 && App.S.multiDouble ? '总决赛赛制' : '决赛赛制') + '</span><div class="seg">' +
          seg('multiFinal', [['一场定胜负', 'bo1'], ['三局两胜', 'bo3']], App.S.multiFinal) + '</div>' +
          '<span class="hint">' + (size === 4 && App.S.multiDouble ? '三局两胜仅用于总决赛 / 重置赛，每局交换黑白' : '三局两胜先赢两局夺冠，每局交换黑白') + '</span></div>'
        : '') +
      '<div class="hint mt">' + (size === 3
        ? '3 人轮流：1 打 2 → 2 打 3 → 1 打 3，每场黑白轮换（白方先走）；开启双循环后随机 1 队与另外两队各加赛 1 场（共 5 场）。'
        : size === 4
          ? (App.S.multiDouble
            ? '4 人双败淘汰：胜者组半决赛 2 场 → 败者组首轮 → 胜者组决赛 → 败者组决赛 → 总决赛；败者组冠军赢下首场总决赛时可加赛重置赛（交换黑白）。'
            : '4 人随机抽签：两两半决赛 → 决赛；淘汰赛和棋交换黑白加赛。季军赛可选，关闭后四强负者并列第 3 名。')
          : '6 人轮空淘汰：点名字旁的「出战 / 轮空」自定义 2 位轮空玩家（直接进半决赛），其余 4 位随机抽签两两对阵 → 首轮 2 位胜者分别对阵 2 位轮空玩家 → 胜者进决赛。') + '</div>' +
      (size === 3
        ? '<div class="mt">' + switchRow('multiLoop', '3 人双循环（可选）',
            '开启：随机 1 队与另外两队各加赛 1 场（交换黑白），共 5 场按积分排名；关闭：单循环 3 场', App.S.multiLoop) + '</div>'
        : '') +
      (size === 4
        ? '<div class="mt">' + switchRow('multiDouble', '4 人双败淘汰（可选）',
            '开启：胜者组半决赛 → 败者组首轮 → 胜者组决赛 → 败者组决赛 → 总决赛（双败下不设季军赛）；关闭：单败淘汰', App.S.multiDouble) + '</div>'
        : '') +
      (size >= 4 && !(size === 4 && App.S.multiDouble)
        ? '<div class="mt">' + switchRow('multiThird', '季军赛（可选）',
            '半决赛两位负者再打一场，决出第 3、4 名；关闭则两位负者并列第 3 名', App.S.multiThird) + '</div>'
        : '') +
      (size === 4 && App.S.multiDouble
        ? '<div class="mt">' + switchRow('multiReset', '总决赛重置赛（可选）',
            '开启：败者组冠军赢下首场总决赛时加赛一场（双方交换黑白）；关闭：首场总决赛胜者即冠军', App.S.multiReset) + '</div>' +
          '<div class="hint mt">双败赛制下不设季军赛：败者组决赛负者为季军、败者组首轮负者为第四名。</div>'
        : '') +
      (size === 6 ? '<div class="mt">' + switchRow('multiFifth', '5–6 名战（可选）',
        '首轮两位负者再打一场，决出第 5、6 名；关闭则两位负者并列第 5 名', App.S.multiFifth) + '</div>' : '') +
      '</section>' +
      '<section class="panel"><h2>玩家名字 <span class="dim">（每人填一个，不能重名' +
      (size === 6 ? '；右侧按钮自定义 2 位轮空玩家' : '') + '）</span></h2>' +
      '<div class="name-grid' + (size === 4 ? ' four' : '') + '">' + inputs + '</div>' +
      '<div class="multi-preview" id="lobbyPreview">' + lobbyPreviewHTML() + '</div>' +
      '<div class="row wrap mt">' +
      '<button class="btn primary big" data-act="multi-start">' + (size === 3 ? ic('play') + '开始对战' : ic('dice') + '随机抽签并开始') + '</button>' +
      '<button class="btn ghost" data-nav="menu">返回首页</button>' +
      '</div>' +
      '<div class="hint mt">每场结束后提示下一场；全部结束后自动生成本届排行榜，并保存到「多人排行」记录。' +
      (size === 3 ? '' : '4 / 6 人赛点击开始后先播放滚动抽签动画，揭晓对阵后再开始首场。') + '</div>' +
      '</section>' +
      '<footer class="foot"><a class="foot-link" href="#/multi-rank">' + ic('award') + '查看多人排行记录</a> · ' +
      '<a class="foot-link" href="#/">← 回到开始菜单</a></footer>' +
      '</div>';
  }

  /* 单场比赛对象：type 为场次类型（rr / r1a / r1b / sf1 / sf2 / third / fifth / wb1 / wb2 / lb1 / wbf / lbf / gf / gf2 / final） */
  function mkMatch(type, label, short, a, b, white, black, bo) {
    return {
      type: type, kind: type, label: label, short: short, a: a, b: b, white: white, black: black,
      winner: undefined, reason: '', moves: 0, gameId: '',
      elapsed: 0, startAt: 0, bo: bo || 1, sw: {}, gameResults: []
    };
  }

  function buildMultiSession(names, byes) {
    var size = names.length;
    var isDouble = size === 4 && !!App.S.multiDouble;
    var s = {
      id: 'ms' + Date.now() + Math.floor(Math.random() * 1000),
      time: Date.now(), size: size, names: names.slice(), matches: [], cur: 0, stage: 'running',
      finalBo: App.S.multiFinal === 'bo3' ? 3 : 1,
      double: isDouble,
      reset: isDouble ? !!App.S.multiReset : false,
      loop: size === 3 ? !!App.S.multiLoop : false,
      loopIdx: null,
      thirdOn: size >= 4 && !isDouble ? !!App.S.multiThird : false,
      fifthOn: size === 6 ? !!App.S.multiFifth : false,
      byes: null
    };
    function mk(kind, label, short, a, b, white, black, bo) {
      return mkMatch(kind, label, short, a, b, white, black, bo);
    }
    if (size === 3) {
      s.matches = [
        mk('rr', '第 1 场', '1 打 2', 0, 1, 0, 1),
        mk('rr', '第 2 场', '2 打 3', 1, 2, 1, 2),
        mk('rr', '第 3 场', '1 打 3', 0, 2, 2, 0)
      ];
      if (s.loop) {
        /* 3 人双循环：随机选 1 队，与另外两队各追加 1 场（相对原交手交换黑白），共 5 场 */
        var pick = Math.floor(Math.random() * 3);
        s.loopIdx = pick;
        var others = [];
        for (var k = 0; k < 3; k++) if (k !== pick) others.push(k);
        others.forEach(function (o, n) {
          var orig = null;
          s.matches.forEach(function (mm) {
            if (!orig && ((mm.a === pick && mm.b === o) || (mm.a === o && mm.b === pick))) orig = mm;
          });
          var w = orig ? orig.black : o, bl = orig ? orig.white : pick;
          s.matches.push(mk('rr', '第 ' + (4 + n) + ' 场', '加赛 ' + (n + 1), pick, o, w, bl));
        });
      }
      return s;
    }
    if (size === 4 && isDouble) {
      /* 4 人双败：wb1 / wb2 → lb1 → wbf → lbf → gf（+ 可选 gf2 重置赛） */
      var ord = shuffleArr([0, 1, 2, 3]);
      s.matches = [
        mk('wb1', '胜者组半决赛 1', '胜者组半决赛 1', ord[0], ord[1], ord[0], ord[1]),
        mk('wb2', '胜者组半决赛 2', '胜者组半决赛 2', ord[2], ord[3], ord[2], ord[3]),
        mk('lb1', '败者组首轮', '败者组首轮', null, null, null, null),
        mk('wbf', '胜者组决赛', '胜者组决赛', null, null, null, null),
        mk('lbf', '败者组决赛', '败者组决赛', null, null, null, null),
        mk('gf', '总决赛', '总决赛', null, null, null, null, s.finalBo)
      ];
      return s;
    }
    var fm = mk('final', '决赛', '决赛', null, null, null, null, s.finalBo);
    if (size === 4) {
      var order = shuffleArr([0, 1, 2, 3]);
      var list4 = [
        mk('sf1', '半决赛 1', '半决赛 1', order[0], order[1], order[0], order[1]),
        mk('sf2', '半决赛 2', '半决赛 2', order[2], order[3], order[2], order[3])
      ];
      if (s.thirdOn) list4.push(mk('third', '季军赛', '季军赛', null, null, null, null));
      list4.push(fm);
      s.matches = list4;
      return s;
    }
    /* 6 人：2 位轮空直接进半决赛，其余 4 位随机两两对阵；两位轮空随机分配到两场半决赛 */
    var bs = [];
    (byes || [0, 1]).forEach(function (n) { n = Number(n); if (n >= 0 && n < 6 && bs.indexOf(n) < 0 && bs.length < 2) bs.push(n); });
    if (bs.length < 2) bs = [0, 1];
    var rest = [], i;
    for (i = 0; i < 6; i++) if (bs.indexOf(i) < 0) rest.push(i);
    shuffleArr(rest);
    shuffleArr(bs);
    s.byes = bs.slice();
    var list6 = [
      mk('r1a', '首轮 1', '首轮 1', rest[0], rest[1], rest[0], rest[1]),
      mk('r1b', '首轮 2', '首轮 2', rest[2], rest[3], rest[2], rest[3]),
      mk('sf1', '半决赛 1', '半决赛 1', null, null, null, null),
      mk('sf2', '半决赛 2', '半决赛 2', null, null, null, null)
    ];
    if (s.thirdOn) list6.push(mk('third', '季军赛', '季军赛', null, null, null, null));
    if (s.fifthOn) list6.push(mk('fifth', '5–6 名战', '5–6 名战', null, null, null, null));
    list6.push(fm);
    s.matches = list6;
    return s;
  }

  function startMultiFromLobby() {
    var size = multiSizeNow();
    var arr = lobbyArr();
    var names = [];
    for (var i = 0; i < size; i++) {
      var v = String(arr[i] || '').trim().replace(/\s+/g, ' ');
      if (!v) { toast('请先填写玩家 ' + (i + 1) + ' 的名字'); return; }
      if (v.length > 10) v = v.slice(0, 10);
      names.push(v);
    }
    for (var a = 0; a < names.length; a++) {
      for (var b = a + 1; b < names.length; b++) {
        if (names[a] === names[b]) { toast('玩家名字不能重复：' + names[a]); return; }
      }
    }
    var byes = null;
    if (size === 6) {
      byes = lobbyByeArr().slice();
      if (byes.length !== 2) { toast('6 人赛需自定义 2 位轮空玩家（当前 ' + byes.length + ' / 2）'); return; }
    }
    multi = buildMultiSession(names, byes);
    lobbyNames = null; lobbyByes = null;
    if (multi.size === 3) {
      if (multi.loop && multi.loopIdx !== null) {
        toast('双循环加赛：' + multi.names[multi.loopIdx] + ' 与另外两队各加赛 1 场（共 5 场）');
      }
      startCurrentMultiMatch(false);
      return;
    }
    runDrawAnimation();
  }

  /* 抽签滚动动画：先滚动随机配对，再揭晓真实对阵表 */
  var DRAW_STEP_MS = 170, DRAW_TICKS = 6;
  function stopDrawAnimation() { if (drawTimer) { clearInterval(drawTimer); drawTimer = null; } }
  function drawRollHTML(size, names) {
    var order = [], i;
    for (i = 0; i < size; i++) order.push(i);
    shuffleArr(order);
    var parts = [];
    for (i = 0; i + 1 < size; i += 2) {
      parts.push('<span class="draw-pair">' + esc(names[order[i]]) + ' <i>vs</i> ' + esc(names[order[i + 1]]) + '</span>');
    }
    return '<div class="draw-rolling">' + parts.join('') + '</div>' +
      '<div class="hint mt">正在为 ' + size + ' 位玩家随机' + (size === 6 ? '配对首轮（2 位轮空已就位）' : '抽签配对') + '…</div>';
  }
  function bracketHTML() {
    if (!multi) return '';
    var html = '<div class="multi-sched draw-list">' + multi.matches.map(function (m) {
      var t;
      if (m.a === null || m.a === undefined) t = '<span class="dim">待定（前序场次胜者）</span>';
      else t = '<b>' + esc(multi.names[m.a]) + '</b> vs <b>' + esc(multi.names[m.b]) + '</b>';
      return '<div><span class="ms-no">' + esc(m.label) + '</span> ' + t +
        (m.bo === 3 ? ' <span class="dim">（三局两胜）</span>' : '') + '</div>';
    }).join('') + '</div>';
    if (multi.size === 6 && multi.byes) {
      html += '<div class="hint mt">轮空：<b>' + esc(multi.names[multi.byes[0]]) + '</b>、<b>' + esc(multi.names[multi.byes[1]]) +
        '</b> 直接进入半决赛（分别对阵首轮 1、首轮 2 的胜者）。</div>';
    }
    if (multi.double) {
      html += '<div class="hint mt">双败淘汰：败者组决赛负者为季军、败者组首轮负者为第四名；总决赛' +
        (multi.reset ? '开启重置赛（败者组冠军赢下首场后加赛一场，交换黑白）' : '不设重置赛（首场胜者即冠军）') + '。</div>';
    }
    return html;
  }
  function runDrawAnimation() {
    var size = multi.size, names = multi.names;
    var ticks = 0;
    stopDrawAnimation();
    showModal({ title: '随机抽签中…', maskClose: false, hideBtns: true,
      body: '<div class="draw-box" id="drawBox">' + drawRollHTML(size, names) + '</div>' });
    drawTimer = setInterval(function () {
      ticks++;
      if (ticks >= DRAW_TICKS) {
        stopDrawAnimation();
        showModal({ title: '抽签结果', maskClose: false,
          body: bracketHTML() + '<div class="hint mt">淘汰赛和棋需交换黑白加赛，直到分出胜负。</div>',
          okText: '开始首场',
          onOk: function () { closeModal(); startCurrentMultiMatch(false); } });
        return;
      }
      var box = document.getElementById('drawBox');
      if (box) box.innerHTML = drawRollHTML(size, names);
    }, DRAW_STEP_MS);
  }

  function startCurrentMultiMatch(swapColors) {
    if (!multi) return;
    var m = multi.matches[multi.cur];
    if (!m || m.white === null || m.white === undefined || m.black === null || m.black === undefined) return;
    if (swapColors) { var t = m.white; m.white = m.black; m.black = t; }
    m.startAt = Date.now();
    stopTimers();
    clockReset();
    G = {
      s: Engine.newGame(), mode: 'multi', difficulty: App.S.difficulty,
      playerColor: null, aiColor: null,
      gameOver: false, result: null, counted: false,
      selected: -1, legal: [], hint: null, pendingPromo: null,
      aiTimer: null, hintTimer: null
    };
    G.startFen = Engine.fen(G.s);
    if (hash() !== 'game') window.location.hash = '#/game';
    render();
  }

  function multiLoser(m) { return m.winner === m.a ? m.b : m.a; }
  /* 依据已完成场次，把胜者 / 负者填进后续场次（全部按场次类型 type 驱动）
     4 人单败：sf1 / sf2 → third + final
     4 人双败：wb1 / wb2 → lb1 + wbf → lbf → gf →（重置赛 gf2）
     6 人轮空淘汰：r1a / r1b → sf1 / sf2 → third + fifth + final */
  function advanceMultiBracket() {
    if (!multi || multi.size === 3) return;
    var byType = {};
    multi.matches.forEach(function (m) { byType[m.type || m.kind] = m; });
    function fill(m, a, b) {
      if (!m || m.winner !== undefined || a === null || a === undefined || b === null || b === undefined) return;
      m.a = a; m.b = b; m.white = a; m.black = b;
      m.winner = undefined; m.reason = ''; m.elapsed = 0; m.moves = 0; m.sw = {}; m.gameResults = [];
    }
    function decided(m) {
      return !!(m && m.a !== null && m.a !== undefined && m.b !== null && m.b !== undefined &&
        m.winner !== undefined && m.winner !== null);
    }
    if (multi.double) {
      var wb1 = byType.wb1, wb2 = byType.wb2, lb1 = byType.lb1, wbf = byType.wbf, lbf = byType.lbf, gf = byType.gf;
      if (decided(wb1) && decided(wb2)) {
        fill(lb1, multiLoser(wb1), multiLoser(wb2));
        fill(wbf, wb1.winner, wb2.winner);
      }
      if (decided(lb1) && decided(wbf)) fill(lbf, lb1.winner, multiLoser(wbf));
      if (decided(wbf) && decided(lbf)) fill(gf, wbf.winner, lbf.winner);
      /* 重置赛：开启 multiReset 且败者组冠军赢下首场总决赛 → 末尾追加一场（双方交换黑白） */
      if (decided(gf) && decided(lbf) && gf.winner === lbf.winner && multi.reset && !byType.gf2) {
        multi.matches.push(mkMatch('gf2', '总决赛・重置赛', '重置赛', gf.b, gf.a, gf.b, gf.a, multi.finalBo));
      }
      return;
    }
    if (multi.size === 6) {
      var r1a = byType.r1a, r1b = byType.r1b;
      if (decided(r1a) && decided(r1b)) {
        fill(byType.sf1, multi.byes[0], r1a.winner);
        fill(byType.sf2, multi.byes[1], r1b.winner);
      }
    }
    var sf1 = byType.sf1, sf2 = byType.sf2;
    if (decided(sf1) && decided(sf2)) {
      fill(byType.third, multiLoser(sf1), multiLoser(sf2));
      if (multi.size === 6) fill(byType.fifth, multiLoser(byType.r1a), multiLoser(byType.r1b));
      fill(byType.final, sf1.winner, sf2.winner);
    }
  }

  function multiEndMatch(result) {
    if (!multi) return;
    var m = multi.matches[multi.cur];
    if (!m) return;
    var names = multi.names;
    var gameElapsed = Math.max(0, Date.now() - (m.startAt || Date.now()));
    var winnerIdx = result.result === 'w' ? m.white : (result.result === 'b' ? m.black : null);
    var isSeries = m.bo === 3;
    var reason = reasonText(result.reason);
    var winTxt = '';

    /* 三局两胜（4 / 6 人决赛、双败总决赛 / 重置赛）：先赢两局者胜；每局交换黑白，和棋不计小分但计入局次 */
    if (isSeries) {
      m.elapsed = (m.elapsed || 0) + gameElapsed;
      m.moves = (m.moves || 0) + G.s.san.length;
      m.reason = result.reason || '';
      m.gameResults = m.gameResults || [];
      m.sw = m.sw || {};
      m.gameResults.push({ winner: winnerIdx, moves: G.s.san.length, elapsed: gameElapsed });
      if (winnerIdx !== null) m.sw[winnerIdx] = (m.sw[winnerIdx] || 0) + 1;
      var gno = m.gameResults.length;
      var scA = m.sw[m.a] || 0, scB = m.sw[m.b] || 0;
      if (scA < 2 && scB < 2) {
        var drawTxt = winnerIdx === null
          ? '双方和棋'
          : (esc(names[winnerIdx]) + '（' + (winnerIdx === m.white ? '白方' : '黑方') + '）获胜');
        var nextWhite = m.black, nextBlack = m.white;
        if (winnerIdx !== null) soundEnd(result); else soundEnd({ result: 'draw' });
        showModal({
          title: m.label + ' · 第 ' + gno + ' 局结束', maskClose: false,
          body: '<p class="muted">' + drawTxt + (reason ? '（' + esc(reason) + '）' : '') + ' · 用时 ' + fmtDur(gameElapsed) + '</p>' +
            '<p class="muted">三局两胜大比分：<b>' + esc(names[m.a]) + ' ' + scA + ' : ' + scB + ' ' + esc(names[m.b]) + '</b></p>' +
            '<p class="muted">下一局交换黑白：<b>' + esc(names[nextWhite]) + '</b>（白） vs <b>' + esc(names[nextBlack]) + '</b>（黑）</p>',
          okText: '开始下一局',
          onOk: function () { closeModal(); startCurrentMultiMatch(true); }
        });
        return;
      }
      m.winner = scA >= 2 ? m.a : m.b;
      winTxt = esc(names[m.winner]) + ' 三局两胜 ' + Math.max(scA, scB) + ' : ' + Math.min(scA, scB) + ' 获胜';
    } else {
      /* 和棋：3 人循环直接记和；淘汰赛（含双败各轮次）必须换色加赛，直到分出胜负 */
      if (result.result === 'draw' && multi.size !== 3) {
        m.elapsed = (m.elapsed || 0) + gameElapsed;
        soundEnd({ result: 'draw' });
        showModal({
          title: '和棋 · 需要加赛', maskClose: false,
          body: '<p class="muted">' + esc(m.label) + '：' + esc(names[m.white]) + '（白） vs ' + esc(names[m.black]) +
            '（黑）和棋。淘汰赛必须分出胜负，将交换黑白再赛一场。</p>',
          okText: '交换黑白，开始加赛',
          onOk: function () { closeModal(); startCurrentMultiMatch(true); }
        });
        return;
      }
      m.elapsed = (m.elapsed || 0) + gameElapsed;
      m.moves = G.s.san.length;
      m.reason = result.reason || '';
      winTxt = winnerIdx === null
        ? '双方和棋'
        : (esc(names[winnerIdx]) + '（' + (winnerIdx === m.white ? '白方' : '黑方') + '）获胜');
      m.winner = winnerIdx;
    }
    if (winnerIdx !== null) soundEnd(result); else soundEnd({ result: 'draw' });
    advanceMultiBracket();

    var lastOne = multi.cur >= multi.matches.length - 1;
    if (lastOne) { finishMultiSession(); return; }

    var nextIdx = multi.cur + 1;
    var next = multi.matches[nextIdx];
    var nextFmt = next.bo === 3 ? '（三局两胜）' : '';
    var body = '<p class="muted">' + esc(m.label) + '：' + winTxt + (reason ? '（' + esc(reason) + '）' : '') +
      ' · 用时 ' + fmtDur(m.elapsed) + '</p>' +
      '<p class="muted">下一场 · ' + next.label + nextFmt + '：<b>' + esc(names[next.white]) + '</b>（白） vs <b>' +
      esc(names[next.black]) + '</b>（黑）</p>';
    showModal({
      title: m.label + (/[0-9]$/.test(m.label) ? ' ' : '') + '结束', body: body, maskClose: false,
      okText: '进入下一场',
      onOk: function () { closeModal(); multi.cur = nextIdx; startCurrentMultiMatch(false); }
    });
  }

  function buildMultiRanking() {
    var names = multi.names, rows = [], i;
    if (multi.size === 3) {
      for (i = 0; i < 3; i++) rows.push({ idx: i, name: names[i], played: 0, w: 0, d: 0, l: 0, pts: 0 });
      multi.matches.forEach(function (m) {
        if (m.winner === undefined || m.white === null) return;
        var r1 = rows[m.white], r2 = rows[m.black];
        r1.played++; r2.played++;
        if (m.winner === null) { r1.d++; r2.d++; r1.pts++; r2.pts++; }
        else {
          var wr = rows[m.winner];
          var lr = rows[m.winner === m.white ? m.black : m.white];
          wr.w++; wr.pts += 2; lr.l++;
        }
      });
      /* 相互胜负：两人可能多场交手（双循环），按胜场合计比较（平局不计） */
      function h2h(a2, b2) {
        var aw = 0, bw = 0;
        for (var x = 0; x < multi.matches.length; x++) {
          var mm = multi.matches[x];
          if (mm.winner === undefined || mm.white === null) continue;
          var hasA = mm.white === a2.idx || mm.black === a2.idx;
          var hasB = mm.white === b2.idx || mm.black === b2.idx;
          if (hasA && hasB) {
            if (mm.winner === a2.idx) aw++;
            else if (mm.winner === b2.idx) bw++;
          }
        }
        return aw > bw ? 1 : (bw > aw ? -1 : 0);
      }
      /* 先按 积分 → 胜场 分组；同组只有两人时看相互胜负，三人及以上同分同胜场按并列 */
      rows.sort(function (a, b) {
        if (a.pts !== b.pts) return b.pts - a.pts;
        if (a.w !== b.w) return b.w - a.w;
        return a.idx - b.idx;
      });
      var curIdx = 0;
      while (curIdx < rows.length) {
        var end = curIdx + 1;
        while (end < rows.length && rows[end].pts === rows[curIdx].pts && rows[end].w === rows[curIdx].w) end++;
        var gsz = end - curIdx;
        if (gsz === 2) {
          var h = h2h(rows[curIdx], rows[curIdx + 1]);
          if (h === 0) {
            rows[curIdx].rank = curIdx + 1;
            rows[curIdx + 1].rank = curIdx + 1;
          } else {
            if (h < 0) { var tmp = rows[curIdx]; rows[curIdx] = rows[curIdx + 1]; rows[curIdx + 1] = tmp; }
            rows[curIdx].rank = curIdx + 1;
            rows[curIdx + 1].rank = curIdx + 2;
          }
        } else {
          for (var gi = curIdx; gi < end; gi++) rows[gi].rank = curIdx + 1;
        }
        curIdx = end;
      }
    } else {
      var byType = {};
      multi.matches.forEach(function (m) { byType[m.type || m.kind] = m; });
      var wins = {}, played = {};
      multi.matches.forEach(function (m) {
        if (m.winner !== undefined && m.winner !== null) wins[m.winner] = (wins[m.winner] || 0) + 1;
        if (m.white !== null && m.white !== undefined && m.winner !== undefined) {
          played[m.white] = (played[m.white] || 0) + 1;
          played[m.black] = (played[m.black] || 0) + 1;
        }
      });
      function mkRow(idx, rank, note) {
        return { idx: idx, name: names[idx], rank: rank, note: note, w: wins[idx] || 0, played: played[idx] || 0 };
      }
      if (multi.double) {
        /* 4 人双败：以最后的决定场（有重置赛 gf2 则以 gf2 为准）定冠亚军；败者组决赛负者季军；败者组首轮负者第四名 */
        var gfM = byType.gf2 || byType.gf;
        rows = [
          mkRow(gfM.winner, 1, '冠军'), mkRow(multiLoser(gfM), 2, '亚军'),
          mkRow(multiLoser(byType.lbf), 3, '季军'), mkRow(multiLoser(byType.lb1), 4, '第四名')
        ];
      } else {
        var finalM = byType.final, thirdM = byType.third, fifthM = byType.fifth;
        var sf1 = byType.sf1, sf2 = byType.sf2;
        rows = [mkRow(finalM.winner, 1, '冠军'), mkRow(multiLoser(finalM), 2, '亚军')];
        if (thirdM && thirdM.a !== null && thirdM.a !== undefined && thirdM.winner !== undefined && thirdM.winner !== null) {
          rows.push(mkRow(thirdM.winner, 3, '季军'));
          rows.push(mkRow(multiLoser(thirdM), 4, '第四名'));
        } else {
          rows.push(mkRow(multiLoser(sf1), 3, '四强并列'));
          rows.push(mkRow(multiLoser(sf2), 3, '四强并列'));
        }
        if (multi.size === 6) {
          if (fifthM && fifthM.a !== null && fifthM.a !== undefined && fifthM.winner !== undefined && fifthM.winner !== null) {
            rows.push(mkRow(fifthM.winner, 5, '第五名'));
            rows.push(mkRow(multiLoser(fifthM), 6, '第六名'));
          } else {
            rows.push(mkRow(multiLoser(byType.r1a), 5, '并列第 5'));
            rows.push(mkRow(multiLoser(byType.r1b), 5, '并列第 5'));
          }
        }
      }
    }
    rows.forEach(function (r) {
      r.tie = rows.filter(function (o) { return o.rank === r.rank; }).length > 1;
    });
    return rows;
  }

  function rankingHTML(ranking, size) {
    return '<div class="rank-list">' + ranking.map(function (r) {
      var medal = r.rank === 1 ? '冠军' : r.rank === 2 ? '亚军' : r.rank === 3 ? '季军' :
        (r.rank === 4 ? '第四名' : (r.rank === 5 ? '第 5 名' : (r.rank === 6 ? '第 6 名' : ('第 ' + r.rank + ' 名'))));
      var detail;
      if (size === 3) {
        detail = (r.pts || 0) + ' 分 · ' + r.w + ' 胜 ' + r.d + ' 平 ' + r.l + ' 负' +
          ((r.w || r.d || r.l) ? '' : ' · 未赛');
      } else {
        var parts = [];
        if (r.rank <= 3 && r.note) parts.push(r.note);
        if (r.w) parts.push(r.w + ' 胜');
        detail = parts.join(' · ') || '—';
      }
      return '<div class="rank-row' + (r.rank === 1 ? ' top' : '') + '">' +
        '<span class="rank-no">' + (r.tie ? '<span class="tie-tag">并列</span>' : '') + '<span class="rk-medal">' + medal + '</span></span>' +
        '<span class="rank-name">' + esc(r.name) + '</span>' +
        '<span class="rank-detail">' + detail + '</span>' +
        '</div>';
    }).join('') + '</div>';
  }

  function finishMultiSession() {
    if (!multi) return;
    var ranking = buildMultiRanking();
    var rec = {
      id: 'mr' + Date.now() + Math.floor(Math.random() * 1000),
      time: Date.now(), size: multi.size, names: multi.names.slice(),
      double: !!multi.double, reset: !!multi.reset, loop: !!multi.loop,
      extra: multi.loop ? Math.max(0, multi.matches.length - 3) : 0,
      loopIdx: multi.loopIdx === null || multi.loopIdx === undefined ? null : multi.loopIdx,
      finalBo: multi.finalBo,
      thirdOn: !!multi.thirdOn, fifthOn: !!multi.fifthOn, byes: multi.byes ? multi.byes.slice() : null,
      matches: multi.matches.map(function (m) {
        var ser = null;
        if (m.bo === 3 && m.sw) {
          ser = {
            bo: 3, aName: multi.names[m.a], bName: multi.names[m.b],
            aWin: m.sw[m.a] || 0, bWin: m.sw[m.b] || 0
          };
        }
        return {
          type: m.type || m.kind, label: m.label, bo: m.bo || 1,
          whiteName: multi.names[m.white], blackName: multi.names[m.black],
          winnerName: m.winner === null ? '和棋' : multi.names[m.winner],
          draw: m.winner === null, reason: m.reason || '', moves: m.moves || 0,
          elapsed: m.elapsed || 0, series: ser
        };
      }),
      ranking: ranking.map(function (r) {
        return { rank: r.rank, name: r.name, note: r.note || '', tie: !!r.tie, pts: r.pts, w: r.w, d: r.d, l: r.l, played: r.played };
      })
    };
    App.addMultiRecord(rec);
    multi.stage = 'done';
    multi.recordId = rec.id;
    multi.ranking = ranking;
    var fmtName, ruleTxt;
    if (multi.size === 3) {
      if (multi.loop) {
        fmtName = '3 人双循环（共 ' + multi.matches.length + ' 场' +
          (multi.loopIdx !== null && multi.loopIdx !== undefined ? ' · ' + esc(multi.names[multi.loopIdx]) + ' 加赛 2 场' : '') + '）';
        ruleTxt = '排名规则：积分（胜 2 / 平 1 / 负 0）→ 胜场 → 相互胜负（多场交手按胜场合计）；仍相同则并列。';
      } else {
        fmtName = '3 人轮流对战';
        ruleTxt = '排名规则：积分（胜 2 / 平 1 / 负 0）→ 胜场 → 相互胜负；仍相同则并列。';
      }
    } else if (multi.double) {
      fmtName = '4 人双败淘汰' +
        (multi.reset ? ' · 重置赛开' : ' · 重置赛关') +
        ' · 总决赛' + (multi.finalBo === 3 ? '三局两胜' : '一场定胜负');
      ruleTxt = '排名规则：决定场（' + (multi.matches.some(function (mm) { return (mm.type || mm.kind) === 'gf2'; }) ? '重置赛' : '总决赛') +
        '）胜者冠军、负者亚军；败者组决赛负者季军；败者组首轮负者第四名；和棋换色加赛。';
    } else {
      fmtName = multi.size + ' 人' + (multi.size === 6 ? '轮空淘汰' : '随机淘汰') +
        (multi.thirdOn ? ' · 设季军赛' : ' · 无季军赛') +
        (multi.size === 6 ? (multi.fifthOn ? ' · 设 5–6 名战' : ' · 无 5–6 名战') : '') +
        ' · 决赛' + (multi.finalBo === 3 ? '三局两胜' : '一场定胜负');
      ruleTxt = '排名规则：决赛胜者冠军、负者亚军；' +
        (multi.thirdOn ? '季军赛胜者季军、负者第四名；' : '未设季军赛，半决赛两位负者并列第 3 名；') +
        (multi.size === 6 ? (multi.fifthOn ? '5–6 名战胜者第五名、负者第六名；' : '未设 5–6 名战，首轮两位负者并列第 5 名；') : '') +
        '三局两胜先赢两局者夺冠。';
    }
    showModal({
      title: '本届排行榜',
      body: '<p class="muted">' + fmtName + ' · ' + dateText(rec.time) + '</p>' + rankingHTML(ranking, multi.size) +
        '<div class="hint mt">' + ruleTxt + '</div>',
      okText: '查看多人排行记录', cancelText: '返回首页', maskClose: false,
      onOk: function () { closeModal(); go('multi-rank'); },
      onCancel: function () { closeModal(); go(''); }
    });
  }

  function multiHallList() {
    var map = {};
    function ensure(name) {
      if (!map[name]) map[name] = { name: name, events: 0, titles: 0, podiums: 0, played: 0, w: 0, d: 0, l: 0, rate: 0 };
      return map[name];
    }
    App.multiRecords.forEach(function (rec) {
      (rec.ranking || []).forEach(function (r) {
        if (!r || !r.name) return;
        var a = ensure(r.name);
        a.events++;
        if (r.rank === 1) a.titles++;
        if (r.rank <= 2) a.podiums++;
      });
      (rec.matches || []).forEach(function (m) {
        if (!m.whiteName || !m.blackName) return;
        var wn = ensure(m.whiteName), bn = ensure(m.blackName);
        wn.played++; bn.played++;
        if (m.draw) { wn.d++; bn.d++; }
        else if (m.winnerName) {
          var win = ensure(m.winnerName);
          win.w++;
          var loser = m.winnerName === m.whiteName ? bn : wn;
          loser.l++;
        }
      });
    });
    var arr = Object.keys(map).map(function (k) { return map[k]; });
    arr.forEach(function (a) {
      a.rate = a.played ? Math.round(a.w * 100 / a.played) : 0;
    });
    var byRate = multiHallSort === 'rate';
    arr.sort(function (a, b) {
      if (byRate) {
        if (b.rate !== a.rate) return b.rate - a.rate;
        if (b.w !== a.w) return b.w - a.w;
        if (b.titles !== a.titles) return b.titles - a.titles;
        if (b.played !== a.played) return b.played - a.played;
        return a.name.localeCompare(b.name, 'zh-CN');
      }
      if (b.titles !== a.titles) return b.titles - a.titles;
      if (b.podiums !== a.podiums) return b.podiums - a.podiums;
      if (b.rate !== a.rate) return b.rate - a.rate;
      if (b.w !== a.w) return b.w - a.w;
      if (b.events !== a.events) return b.events - a.events;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    return arr;
  }

  function viewMultiRank() {
    var list = App.multiRecords;
    var body;
    if (!list.length) {
      body = '<p class="muted">还没有多人对战记录。在首页选择「多人对战」，填好名字打完一届后，这里会自动保存最终排行榜。</p>' +
        '<div class="mt"><button class="btn primary" data-nav="menu">回首页开一届</button></div>';
    } else {
      var hall = multiHallList();
      var tab = multiRankTab === 'events' ? 'events' : 'hall';
      var tabs = '<div class="seg rank-tabs">' +
        '<button class="btn' + (tab === 'hall' ? ' on' : '') + '" data-mtab="hall">' + ic('award') + '名人堂总榜（' + hall.length + '）</button>' +
        '<button class="btn' + (tab === 'events' ? ' on' : '') + '" data-mtab="events">' + ic('history') + '历届记录（' + list.length + '）</button>' +
        '</div>';
      var content;
      if (tab === 'hall') {
        var byRate = multiHallSort === 'rate';
        var sortTabs = '<div class="row wrap" style="margin-bottom:.57rem"><span class="hint">排序方式</span><div class="seg">' +
          '<button class="btn' + (!byRate ? ' on' : '') + '" data-hsrt="champ">' + ic('trophy') + '夺冠优先</button>' +
          '<button class="btn' + (byRate ? ' on' : '') + '" data-hsrt="rate">' + ic('chart') + '胜率优先</button>' +
          '</div></div>';
        content = sortTabs + hall.map(function (a, i) {
          var medal = i === 0 ? '冠军' : i === 1 ? '亚军' : i === 2 ? '季军' : ('第 ' + (i + 1) + ' 名');
          return '<div class="rank-row hall-row' + (i === 0 ? ' top' : '') + '">' +
            '<span class="rank-no"><span class="rk-medal">' + medal + '</span></span>' +
            '<span class="rank-name">' + esc(a.name) + '</span>' +
            '<span class="rank-detail">冠军 ' + a.titles + ' · 前二 ' + a.podiums + ' · 参赛 ' + a.events + ' 届 · ' +
            a.w + ' 胜 ' + a.d + ' 平 ' + a.l + ' 负 · 胜率 ' + a.rate + '%</span>' +
            '</div>';
        }).join('') +
          '<div class="hint mt">' + (byRate
            ? '当前按胜率 → 胜场 → 夺冠次数 → 出场数排序；'
            : '当前按夺冠次数 → 前二次数 → 胜率 → 胜场排序；') +
          '统计自本机保存的历届多人对战记录。</div>';
      } else {
        content = list.map(function (rec, idx) {
          var matches = (rec.matches || []).map(function (m) {
            var extra = '';
            if (m.series) {
              extra += ' · 三局两胜 ' + esc(m.series.aName) + ' ' + m.series.aWin + ' : ' + m.series.bWin + ' ' + esc(m.series.bName);
            }
            if (m.elapsed) extra += ' · 用时 ' + fmtDur(m.elapsed);
            return '<div class="mr-match"><span class="mrm-tag">' + esc(m.label) + '</span>' +
              esc(m.whiteName) + '（白） vs ' + esc(m.blackName) + '（黑） → <b>' +
              (m.draw ? '和棋' : esc(m.winnerName) + ' 胜') + '</b>' + extra + '</div>';
          }).join('');
          var modeTxt, optTxt;
          if (rec.size === 3) {
            modeTxt = rec.loop ? '双循环（共 ' + ((rec.matches || []).length || 5) + ' 场' +
              (rec.loopIdx !== null && rec.loopIdx !== undefined && rec.names && rec.names[rec.loopIdx] ? ' · ' + esc(rec.names[rec.loopIdx]) + ' 加赛 2 场' : '') + '）' : '轮流对战';
            optTxt = '';
          } else if (rec.size === 4 && rec.double) {
            modeTxt = '双败淘汰';
            optTxt = ' · 重置赛' + (rec.reset === false ? '关' : '开') +
              ' · 总决赛' + (rec.finalBo === 3 ? '三局两胜' : '一场定胜负');
          } else {
            modeTxt = rec.size === 6 ? '轮空淘汰' : '随机淘汰';
            optTxt = (rec.thirdOn === false ? ' · 无季军赛' : '') +
              (rec.size === 6 && rec.fifthOn === false ? ' · 无 5–6 名战' : '') +
              (rec.finalBo === 3 ? ' · 总决赛三局两胜' : '');
          }
          return '<div class="multi-rec">' +
            '<div class="hist-top"><b>' + (idx === 0 ? '最新一届 · ' : '') +
            rec.size + ' 人' + modeTxt + optTxt + '</b>' +
            '<span class="hist-mode">' + dateText(rec.time) + '</span></div>' +
            rankingHTML(rec.ranking || [], rec.size) +
            (matches ? '<div class="mr-matches">' + matches + '</div>' : '') +
            '</div>';
        }).join('');
      }
      body = tabs + content +
        '<div class="row wrap mt"><button class="btn danger" data-act="clear-multi">清空多人排行记录</button>' +
        '<span class="hint">最多保留最近 30 届，仅存在本机浏览器；名人堂总榜按历届记录自动累计</span></div>';
    }
    return topbar('multi', '多人排行 · 名人堂总榜与历届记录') +
      '<div class="wrap narrow">' +
      '<section class="panel"><h2>排行榜记录 <span class="dim">（共 ' + list.length + ' 届）</span></h2>' + body + '</section>' +
      footer() + '</div>';
  }

  /* ---------- 对局存档与回放 ---------- */
  function copyText(text) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {}
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e2) { return false; }
  }
  function pgnOf(rec) {
    var d = new Date(rec.time);
    var res = rec.result === 'w' ? '1-0' : rec.result === 'b' ? '0-1' : '1/2-1/2';
    var head = [
      '[Event "' + (rec.title || '国际象棋') + '"]',
      '[Site "小严23 · 国际象棋 ' + VERSION + '"]',
      '[Date "' + d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + '"]',
      '[White "' + (rec.white || '白方') + '"]',
      '[Black "' + (rec.black || '黑方') + '"]',
      '[Result "' + res + '"]', ''
    ];
    var body = [];
    for (var i = 0; i < rec.sans.length; i += 2) {
      body.push((i / 2 + 1) + '. ' + rec.sans[i] + (rec.sans[i + 1] ? ' ' + rec.sans[i + 1] : ''));
    }
    body.push(res);
    return head.join('\n') + '\n' + body.join(' ');
  }
  function archiveCurrentGame(result) {
    if (!G) return null;
    var sans = G.s.san.map(function (x) { return x.san; });
    var moves = G.s.san.map(function (x) { return x.uci; });
    var reason = reasonText(result.reason);
    var isDraw = result.result === 'draw';
    var rec = {
      id: 'g' + Date.now() + Math.floor(Math.random() * 1000), time: Date.now(), mode: G.mode,
      moves: moves, sans: sans, result: isDraw ? 'draw' : result.result, reason: result.reason || '',
      startFen: G.startFen || Engine.fen(Engine.newGame()),
      white: '白方', black: '黑方', title: '同屏双人', sub: ''
    };
    if (G.mode === 'multi' && multi) {
      var mm = multi.matches[multi.cur];
      rec.title = '多人对战 · ' + mm.label;
      rec.white = multi.names[mm.white]; rec.black = multi.names[mm.black];
      var wTxt = isDraw ? '和棋' : (multi.names[result.result === 'w' ? mm.white : mm.black] + '胜');
      rec.sub = (multi.size === 3 ? (multi.loop ? '3 人双循环' : '3 人轮流') :
        (multi.size === 6 ? '6 人轮空淘汰' : (multi.double ? '4 人双败' : '4 人随机淘汰'))) + ' · ' + wTxt + (reason ? '（' + reason + '）' : '');
    } else if (G.mode === 'ai') {
      rec.title = '人机对战 · ' + App.DIFF_NAMES[G.difficulty];
      rec.white = G.playerColor === 'w' ? '玩家' : 'AI';
      rec.black = G.playerColor === 'w' ? 'AI' : '玩家';
      var oTxt = isDraw ? '和棋' : (result.result === G.playerColor ? '胜' : '负');
      rec.sub = '执' + (G.playerColor === 'w' ? '白' : '黑') + (G.handicap ? ' · ' + handicapText(G.handicap) : '') + ' · ' + oTxt + (reason ? '（' + reason + '）' : '');
    } else if (reason) {
      rec.sub = reason;
    }
    rec.sub += ' · ' + sans.length + ' 半回合';
    return App.addArchive(rec);
  }
  function startReplay(id) {
    var rec = null;
    for (var i = 0; i < App.archive.length; i++) if (App.archive[i].id === id) { rec = App.archive[i]; break; }
    if (!rec) { toast('存档不存在'); return; }
    var s0;
    try { s0 = rec.startFen ? Engine.loadFEN(rec.startFen) : Engine.newGame(); } catch (e) { s0 = Engine.newGame(); }
    replay = { rec: rec, ply: 0, s: s0 };
    if (hash() !== 'archive') window.location.hash = '#/archive';
    render();
  }
  function replayGoto(ply) {
    if (!replay) return;
    var total = replay.rec.moves.length;
    ply = Math.max(0, Math.min(total, ply));
    var s;
    try { s = replay.rec.startFen ? Engine.loadFEN(replay.rec.startFen) : Engine.newGame(); }
    catch (e) { s = Engine.newGame(); }
    for (var i = 0; i < ply; i++) {
      var m = Engine.findUCI(s, replay.rec.moves[i]);
      if (!m) break;
      Engine.play(s, m);
    }
    replay.ply = ply; replay.s = s;
    render();
  }
  /* 复盘评估：对每一步用本地浅层搜索比较「最佳着法分值」与「实际着法后的分值」，给出 优 / 良 / 失误 / 漏着 */
  function evaluateReplay() {
    if (!replay) return null;
    var rec = replay.rec, total = rec.moves.length;
    var s;
    try { s = rec.startFen ? Engine.loadFEN(rec.startFen) : Engine.newGame(); } catch (e) { s = Engine.newGame(); }
    var rows = [], key = null;
    for (var i = 0; i < total; i++) {
      var m = Engine.findUCI(s, rec.moves[i]);
      if (!m) break;
      var mover = s.turn;
      var before = AI.analyze(s, 2, 45).score;
      Engine.play(s, m);
      var st = Engine.status(s), after;
      if (st.over) after = st.result === 'draw' ? 0 : (st.result === mover ? 98000 : -98000);
      else after = -AI.analyze(s, 2, 45).score;
      var loss = 0, label = '—', cls = 'none';
      if (before >= 4000) {
        if (after >= 4000) { label = '优'; cls = 'good'; }
        else { label = '漏着'; cls = 'blunder'; loss = before - after; }
      } else if (before <= -4000) {
        label = '—'; cls = 'none'; loss = 0;
      } else if (after >= 4000) {
        label = '优'; cls = 'good'; loss = 0;
      } else {
        loss = Math.max(0, before - after);
        if (loss <= 20) { label = '优'; cls = 'good'; }
        else if (loss <= 60) { label = '良'; cls = 'ok'; }
        else if (loss <= 180) { label = '失误'; cls = 'inacc'; }
        else { label = '漏着'; cls = 'blunder'; }
      }
      rows.push({ ply: i + 1, san: rec.sans[i] || '', color: mover, loss: Math.round(loss), label: label, cls: cls });
      if ((cls === 'inacc' || cls === 'blunder') && (!key || loss > key.loss)) key = rows[rows.length - 1];
    }
    var counts = { good: 0, ok: 0, inacc: 0, blunder: 0, none: 0 };
    rows.forEach(function (r) { counts[r.cls]++; });
    replay.eval = { rows: rows, key: key, counts: counts };
    return replay.eval;
  }
  function viewArchive() {
    if (replay) {
      var rec = replay.rec, total = rec.moves.length;
      var st = Engine.status(replay.s);
      var turnTxt = st.over ? (st.detail || st.label) : ((replay.ply % 2 === 0) ? '轮到白方走棋' : '轮到黑方走棋');
      var evRows = replay.eval ? replay.eval.rows : null;
      var sansHtml = rec.sans.map(function (sn, i) {
        var er = evRows && evRows[i];
        var evBadge = er && er.cls !== 'none' ? ' <em class="ev ev-' + er.cls + '">' + er.label + '</em>' : '';
        return '<span class="mv' + (i === replay.ply - 1 ? ' cur' : '') + '">' + ((i % 2 === 0) ? (i / 2 + 1) + '. ' : '') + esc(sn) + evBadge + '</span>';
      }).join(' ');
      var evalHTML = '';
      if (replay.eval) {
        var e = replay.eval, ek = e.key;
        evalHTML = '<section class="panel" style="margin:0"><h2>复盘评估</h2>' +
          '<div class="eval-sum"><span class="ev ev-good">优 ' + e.counts.good + '</span><span class="ev ev-ok">良 ' + e.counts.ok + '</span>' +
          '<span class="ev ev-inacc">失误 ' + e.counts.inacc + '</span><span class="ev ev-blunder">漏着 ' + e.counts.blunder + '</span></div>' +
          (ek ? '<div class="side-info mt-s">关键转折点：<b>第 ' + ek.ply + ' 手 ' + esc(ek.san) + '（' + (ek.color === 'w' ? '白' : '黑') + '）</b> · ' + ek.label + '（约亏 ' + ek.loss + ' 分）</div>'
              : '<div class="side-info mt-s">本局没有明显失误。</div>') +
          '<div class="hint mt">按本地浅层搜索（2 层 + 静态搜索）逐手比较分值：优 ≤20 分、良 ≤60 分、失误 ≤180 分、漏着 &gt;180 分（1 兵约 100 分）。仅供参考。</div></section>';
      }
      return topbar('archive', '对局回放 · 第 ' + replay.ply + ' / ' + total + ' 半回合') +
        '<div class="wrap"><div class="actionbar">' +
        '<div class="status-line">' + esc(rec.title) + ' · ' + esc(rec.white) + '（白） vs ' + esc(rec.black) + '（黑） · <b>' + turnTxt + '</b>' +
        ' <span class="dim">第 ' + replay.ply + ' / ' + total + ' 半回合</span></div>' +
        '<div class="act-btns">' +
        '<button class="btn" data-act="rp-first"' + (replay.ply ? '' : ' disabled') + '>' + ic('first') + '开局</button>' +
        '<button class="btn" data-act="rp-prev"' + (replay.ply ? '' : ' disabled') + '>' + ic('prev') + '上一步</button>' +
        '<button class="btn" data-act="rp-next"' + (replay.ply < total ? '' : ' disabled') + '>下一步' + ic('next', true) + '</button>' +
        '<button class="btn" data-act="rp-last"' + (replay.ply < total ? '' : ' disabled') + '>终局' + ic('last', true) + '</button>' +
        '<button class="btn" data-act="rp-pgn">' + ic('copy') + '复制 PGN</button>' +
        '<button class="btn" data-act="rp-eval">' + ic('chart') + (replay.eval ? '重新评估' : '复盘评估') + '</button>' +
        '<button class="btn ghost" data-act="rp-exit">返回列表</button>' +
        '</div></div>' +
        '<div class="game-main"><div class="table-col">' +
        '<div class="board-wrap"><canvas id="board" aria-label="国际象棋棋盘"></canvas></div>' +
        '<div class="hint mt">' + esc(rec.sub) + ' · 结果：' +
        (rec.result === 'w' ? '白胜 1-0' : rec.result === 'b' ? '黑胜 0-1' : '和棋 1/2') + '</div>' +
        '</div><aside class="side-col">' +
        '<div class="logbox"><div class="lt">走子记录（SAN）</div><div class="llist replay-moves">' + (sansHtml || '尚未走子') + '</div></div>' +
        evalHTML +
        '<section class="panel" style="margin:0"><h2>回放操作</h2><div class="hint">用「上一步 / 下一步」逐手回放（键盘 ← → 也可以）；「复制 PGN」得到标准棋谱文本；「复盘评估」逐手标注 优 / 良 / 失误 / 漏着 并找出关键转折点。</div></section>' +
        '</aside></div></div>';
    }
    var list = App.archive;
    var body;
    if (!list.length) {
      body = '<p class="muted">还没有对局存档。人机、双人或多人对战每结束一局，都会自动保存在这里（最多保留最近 20 局），可以逐手回放、复制 PGN。</p>';
    } else {
      body = list.map(function (r) {
        var wLbl = r.result === 'w' ? '白胜' : r.result === 'b' ? '黑胜' : '和棋';
        return '<div class="multi-rec arch-item">' +
          '<div class="hist-top"><b>' + esc(r.title) + '</b><span class="hist-mode">' + dateText(r.time) + '</span></div>' +
          '<div class="mr-match mt-s"><b>' + esc(r.white) + '</b>（白） vs <b>' + esc(r.black) + '</b>（黑） → <b>' + wLbl + '</b></div>' +
          '<div class="mr-match">' + esc(r.sub) + '</div>' +
          '<div class="row wrap mt-s">' +
          '<button class="btn primary" data-arch-replay="' + r.id + '">' + ic('play') + '回放</button>' +
          '<button class="btn" data-arch-pgn="' + r.id + '">' + ic('copy') + '复制 PGN</button>' +
          '<button class="btn danger" data-arch-del="' + r.id + '">删除</button>' +
          '</div></div>';
      }).join('') +
        '<div class="row wrap mt"><button class="btn danger" data-act="clear-archive">清空全部存档</button>' +
        '<span class="hint">最多保留最近 20 局，仅存在本机浏览器</span></div>';
    }
    return topbar('archive', '对局回放 · 最近 20 局存档') +
      '<div class="wrap narrow"><section class="panel"><h2>对局存档 <span class="dim">（共 ' + list.length + ' 局）</span></h2>' + body + '</section>' + footer() + '</div>';
  }

  /* ---------- 残局挑战 ---------- */
  function dailyIndex(dateStr) {
    var h = 2166136261;
    for (var i = 0; i < dateStr.length; i++) { h ^= dateStr.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) % PUZZLES.length;
  }
  function viewPuzzle() {
    var solved = App.puzzleSolved;
    var total = PUZZLES.length;
    var today = App.todayStr(), dIdx = dailyIndex(today), dp = PUZZLES[dIdx], dDone = App.daily.last === today;
    var dailyCard = '<section class="panel daily-card"><h2>每日一题 <span class="dim">（' + today + '）</span></h2>' +
      '<div class="hist-top"><b>第 ' + (dIdx + 1) + ' 关 · ' + esc(dp.name) + '</b><span class="hist-mode">' + dp.tag + ' · 白先</span></div>' +
      '<p class="muted">每天按日期从 ' + total + ' 关题库中固定抽取 1 关，完成后自动打卡（同一天只记 1 次），不影响闯关进度。</p>' +
      '<div class="row wrap mt-s"><button class="btn primary" data-pz-daily="1">' + ic('play') + (dDone ? '再练一次今日一题' : '开始今日一题') + '</button>' +
      (dDone ? '<span class="pz-tag done">' + ic('check') + '今日已完成</span>' : '') +
      '<span class="hint">连续打卡 <b>' + App.daily.streak + '</b> 天 · 累计 <b>' + App.daily.total + '</b> 天</span></div></section>';
    var cards = PUZZLES.map(function (p, i) {
      var done = solved.indexOf(i) >= 0;
      var unlocked = i === 0 || solved.indexOf(i - 1) >= 0;
      var status, btn;
      if (done) { status = '<span class="pz-tag done">' + ic('check') + '已通过</span>'; btn = '<button class="btn" data-pz="' + i + '">再玩一次</button>'; }
      else if (unlocked) { status = '<span class="pz-tag open">可挑战</span>'; btn = '<button class="btn primary" data-pz="' + i + '">开始挑战 →</button>'; }
      else { status = '<span class="pz-tag lock">' + ic('lock') + '未解锁</span>'; btn = '<button class="btn" disabled>先通过第 ' + i + ' 关</button>'; }
      return '<div class="multi-rec pz-item' + (done ? ' done' : '') + '">' +
        '<div class="hist-top"><b>' + (i + 1) + '. ' + esc(p.name) + '</b><span class="hist-mode">' + p.tag + ' · 白先</span></div>' +
        '<div class="mr-match">' + esc(p.hint) + '</div>' +
        '<div class="row wrap mt-s">' + btn + status + '</div></div>';
    }).join('');
    return topbar('puzzle', '残局挑战 · 白先破局') +
      '<div class="wrap narrow">' + dailyCard +
      '<section class="panel"><h2>残局闯关 <span class="dim">（已通过 ' + solved.length + ' / ' + total + ' 关）</span></h2>' +
      '<p class="muted">每个残局都是白先必胜：走出参考最优着法即可破局并解锁下一关；黑方按主线自动应招，走错会提示重试，可点「提示」高亮关键着法。第 1–10 关是精编杀法，第 11–30 关是题库加练。</p>' +
      cards +
      '<div class="row wrap mt"><button class="btn" data-act="pz-reset">重置闯关进度</button>' +
      '<span class="hint">进度仅保存在本机浏览器</span></div></section>' + footer() + '</div>';
  }
  function startPuzzle(idx, isDaily) {
    if (idx === -1 || idx === undefined || idx === null) { window.location.hash = '#/puzzle'; render(); return; }
    var p = PUZZLES[idx];
    if (!p) return;
    if (!isDaily && idx > 0 && App.puzzleSolved.indexOf(idx - 1) < 0) { toast('请先通过第 ' + idx + ' 关'); return; }
    stopTimers(); clockReset();
    G = {
      s: Engine.loadFEN(p.fen), mode: 'puzzle', difficulty: App.S.difficulty,
      playerColor: 'w', aiColor: 'b', startFen: p.fen,
      gameOver: false, result: null, counted: true,
      selected: -1, legal: [], hint: null, pendingPromo: null, reviewPly: null,
      aiTimer: null, hintTimer: null, puzzleIdx: idx, puzzleP: p, puzzleStep: 0, puzzleTimer: null,
      puzzleDaily: !!isDaily
    };
    window.location.hash = '#/game';
    render();
  }
  function puzzleReply() {
    if (!G || G.mode !== 'puzzle' || G.gameOver) return;
    var line = G.puzzleP.line;
    if (G.puzzleStep % 2 === 0 || G.puzzleStep >= line.length) return;
    clearTimeout(G.puzzleTimer);
    G.puzzleTimer = setTimeout(function () {
      if (!G || G.mode !== 'puzzle' || G.gameOver || hash() !== 'game') return;
      var m = Engine.findUCI(G.s, line[G.puzzleStep]);
      if (!m) { toast('残局主线异常，请重来本关'); return; }
      Engine.play(G.s, m);
      G.puzzleStep++;
      var st = Engine.status(G.s);
      if (st.over) {
        if (st.result === 'w') { puzzleSolved(st); return; }
        G.gameOver = true; G.result = st; render(); return;
      }
      render();
    }, 420);
  }
  function puzzleSolved(st) {
    G.gameOver = true;
    var isDaily = !!G.puzzleDaily;
    G.result = { result: 'w', label: isDaily ? '今日一题完成' : '破局成功', detail: isDaily ? '今日一题完成' : '破局成功', reason: (st && st.reason) || 'checkmate' };
    G.selected = -1; G.legal = []; G.hint = null; G.pendingPromo = null;
    if (isDaily) App.markDaily(); else App.solvePuzzle(G.puzzleIdx);
    soundEnd({ result: 'w' });
    render();
    var idx = G.puzzleIdx, total = PUZZLES.length, next = idx + 1;
    if (isDaily) {
      showModal({
        title: '今日一题完成',
        body: '<p class="muted">' + App.todayStr() + ' · 第 ' + (idx + 1) + ' 关「' + esc(PUZZLES[idx].name) + '」（' + esc(PUZZLES[idx].tag) + '）已完成。</p>' +
          '<p class="muted">已连续打卡 <b>' + App.daily.streak + '</b> 天，累计完成 <b>' + App.daily.total + '</b> 天。</p>',
        maskClose: false, okText: '返回残局列表', cancelText: '再练一次',
        onOk: function () { closeModal(); window.location.hash = '#/puzzle'; render(); },
        onCancel: function () { closeModal(); startPuzzle(idx, true); }
      });
      return;
    }
    var body = '<p class="muted">第 ' + (idx + 1) + ' 关 · ' + esc(PUZZLES[idx].name) + '：' + esc(PUZZLES[idx].tag) + '，按最优着法完成破局。</p>' +
      (next < total
        ? '<p class="muted">已解锁第 ' + (next + 1) + ' 关：<b>' + esc(PUZZLES[next].name) + '</b>（' + esc(PUZZLES[next].tag) + '）</p>'
        : '<p class="muted">' + total + ' 关全部通过，已通过全部残局挑战。</p>');
    showModal({
      title: '破局成功', body: body, maskClose: false,
      okText: next < total ? '下一关' : '返回关卡列表',
      cancelText: '重玩本关',
      onOk: function () { closeModal(); if (next < total) startPuzzle(next); else { window.location.hash = '#/puzzle'; render(); } },
      onCancel: function () { closeModal(); startPuzzle(idx); }
    });
  }

  /* ---------- 导出战绩 ---------- */
  function exportStats() {
    var data = {
      app: '国际象棋', version: VERSION, exportedAt: new Date().toISOString(),
      stats: JSON.parse(JSON.stringify(App.stats)),
      multiRecords: JSON.parse(JSON.stringify(App.multiRecords)),
      archive: JSON.parse(JSON.stringify(App.archive)),
      puzzle: { solved: App.puzzleSolved.slice() },
      daily: JSON.parse(JSON.stringify(App.daily))
    };
    var json = JSON.stringify(data, null, 2);
    showModal({
      title: '导出战绩 JSON',
      body: '<p class="muted">包含本地战绩、多人排行（' + App.multiRecords.length + ' 届）、对局存档（' + App.archive.length + ' 局）、残局进度与每日一题打卡；点「复制」即可复制到剪贴板。</p>' +
        '<textarea id="exportBox" class="export-box" readonly rows="8">' + esc(json) + '</textarea>',
      okText: '复制', cancelText: '关闭',
      onOk: function () { closeModal(); copyText(json); toast('战绩 JSON 已复制到剪贴板'); },
      onCancel: function () { closeModal(); }
    });
  }
  /* ---------- 导入战绩（与导出配对，覆盖恢复） ---------- */
  function importStats(err, raw) {
    var body = (err ? '<p class="muted imp-err">' + esc(err) + '</p>' : '') +
      '<p class="muted">把「导出战绩 JSON」得到的文本粘贴到下面，点「导入并覆盖」后会覆盖本机现有的战绩、多人排行、对局存档、残局进度与每日一题打卡。</p>' +
      '<textarea id="importBox" class="export-box" rows="8" placeholder="在这里粘贴战绩 JSON">' + esc(raw || '') + '</textarea>';
    showModal({
      title: '导入战绩 JSON', maskClose: false, body: body,
      okText: '导入并覆盖', cancelText: '取消',
      onOk: function () {
        var box = document.getElementById('importBox');
        var txt = box ? box.value : raw;
        var data;
        try { data = JSON.parse(txt); } catch (e) { importStats('JSON 解析失败，请检查内容是否复制完整', txt); return; }
        var res = App.importData(data);
        if (!res.ok) { importStats(res.msg || '没有可导入的数据', txt); return; }
        render();
        toast('已导入并覆盖：' + res.parts.join('、'));
      },
      onCancel: function () { closeModal(); }
    });
  }

  /* ---------- 对局状态与走子 ---------- */
  function handicapText(h) { return h === 'pawn' ? '让一兵' : h === 'knight' ? '让一马' : ''; }
  /* 让子：AI 开局少下一兵（b 兵）或一马（b8 / b1 马）；不影响易位权与王的位置 */
  function applyHandicap(g, aiColor, kind) {
    if (kind !== 'pawn' && kind !== 'knight') return;
    var sq = kind === 'knight' ? (aiColor === 'b' ? 1 : 57) : (aiColor === 'b' ? 9 : 49);
    g.s.board[sq] = '';
    g.s.posKeys = [Engine.posKey(g.s)];
  }
  function startGame(mode) {
    var S = App.S;
    if (mode === 'multi') {
      lobbyArr();
      if (hash() !== 'multi') window.location.hash = '#/multi';
      render();
      return;
    }
    var player = 'w', aiColor = null;
    if (mode === 'ai') {
      player = S.side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : S.side;
      aiColor = Engine.opp(player);
    }
    stopTimers();
    clockReset();
    G = {
      s: Engine.newGame(), mode: mode, difficulty: S.difficulty,
      playerColor: player, aiColor: aiColor,
      gameOver: false, result: null, counted: false,
      selected: -1, legal: [], hint: null, pendingPromo: null, reviewPly: null,
      aiTimer: null, hintTimer: null
    };
    if (mode === 'ai' && S.handicap !== 'none') {
      G.handicap = S.handicap;
      applyHandicap(G, aiColor, S.handicap);
    }
    G.startFen = Engine.fen(G.s);
    window.location.hash = '#/game';
    render();
    maybeAI();
  }
  function stopTimers() {
    if (!G) return;
    clearTimeout(G.aiTimer); clearTimeout(G.hintTimer); clearTimeout(G.puzzleTimer);
    G.aiTimer = null; G.hintTimer = null; G.puzzleTimer = null;
  }
  function statusText() {
    if (!G) return '';
    var S = G.s, st = Engine.status(S);
    if (G.gameOver && G.result) return G.result.detail;
    if (G.mode === 'puzzle' && G.puzzleP) {
      var pp = G.puzzleP;
      var who = S.turn === 'b' ? '对手应着中…' : '轮到白方走棋';
      return '♟ 残局挑战 第 ' + (G.puzzleIdx + 1) + ' 关 · <b>' + esc(pp.name) + '</b>（' + pp.tag + ' · 白先） · ' + who +
        (st.check ? ' · <span class="red-t">被将军</span>' : '');
    }
    if (G.mode === 'multi' && multi) {
      var mm = multi.matches[multi.cur];
      var turnName = S.turn === 'w' ? multi.names[mm.white] : multi.names[mm.black];
      var chk = st.check ? ' · <span class="red-t">被将军</span>' : '';
      return '轮到 <b>' + esc(turnName) + '</b>（' + sideName(S.turn) + '）走棋' + chk +
        ' <span class="dim">多人对战 · ' + esc(mm.label) + ' · 第 ' + S.full + ' 回合</span>';
    }
    var modeTag = G.mode === 'ai' ? '人机 · ' + App.DIFF_NAMES[G.difficulty] + ' · 执' + (G.playerColor === 'w' ? '白' : '黑') + (G.handicap ? ' · ' + handicapText(G.handicap) : '')
      : '同屏双人';
    if (G.mode === 'ai' && S.turn === G.aiColor) return 'AI 思考中… <span class="dim">' + modeTag + '</span>';
    var check = st.check ? ' · <span class="red-t">被将军</span>' : '';
    return sideName(S.turn) + '走棋' + check + ' <span class="dim">' + modeTag + ' · 第 ' + S.full + ' 回合</span>';
  }
  function doMove(m) {
    if (!G || G.gameOver || !m) return;
    var rec = Engine.play(G.s, m);
    G.selected = -1; G.legal = []; G.hint = null; G.pendingPromo = null; G.reviewPly = null;
    soundMove(m);
    var st = Engine.status(G.s);
    if (G.mode === 'puzzle') {
      G.puzzleStep++;
      if (st.over) {
        if (st.result === 'w' && st.reason === 'checkmate') puzzleSolved(st);
        else { G.gameOver = true; G.result = st; render(); }
        return;
      }
      render();
      puzzleReply();
      return;
    }
    if (st.over) { finish({ result: st.result, label: st.label, detail: st.detail, reason: st.reason }); return; }
    render();
    maybeAI();
  }
  function finish(result) {
    if (!G) return;
    G.gameOver = true;
    G.result = result;
    G.selected = -1; G.legal = []; G.hint = null; G.pendingPromo = null; G.reviewPly = null;
    if (!G.counted) {
      G.archiveId = archiveCurrentGame(result);
      App.recordResult(G.mode, result.result, G.playerColor);
      G.counted = true;
    }
    soundEnd(result);
    render();
    if (G.mode === 'multi' && multi) { multiEndMatch(result); return; }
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
    }, App.S.aiPace === 'slow' ? 1200 : App.S.aiPace === 'normal' ? 600 : 150);
  }
  function canHumanMove() {
    if (!G || G.gameOver) return false;
    if (G.mode === 'puzzle') return G.s.turn === 'w';
    if (G.mode === 'ai' && G.s.turn !== G.playerColor) return false;
    return true;
  }
  function onSquare(sq) {
    if (!G) return;
    /* 回看历史局面时，点棋盘直接回到当前局面（不落子） */
    if (G.reviewPly != null) { G.reviewPly = null; G.selected = -1; G.legal = []; G.hint = null; render(); return; }
    if (!canHumanMove()) return;
    var S = G.s, p = S.board[sq];
    /* 已选中且目标为合法走法 */
    for (var i = 0; i < G.legal.length; i++) {
      if (G.legal[i].to === sq) {
        if (G.mode === 'puzzle' && G.puzzleP) {
          var line = G.puzzleP.line;
          var expU = line[G.puzzleStep];
          var mv = G.legal[i];
          var okMove = (Engine.uci(mv) === expU);
          if (!okMove) {
            /* 允许任何直接成杀的着法（等价最优解） */
            Engine.play(S, mv);
            var tmpSt = Engine.status(S);
            Engine.undo(S);
            if (tmpSt.over && tmpSt.result === 'w' && tmpSt.reason === 'checkmate') okMove = true;
          }
          if (!okMove) {
            toast('这一步不是最优解，再想想（本关：' + G.puzzleP.tag + '，可点「提示」）');
            return;
          }
        }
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
    if (G.mode === 'puzzle' && G.puzzleP) {
      var u = G.puzzleP.line[G.puzzleStep];
      if (u) {
        G.hint = { from: Engine.nameToSq(u.slice(0, 2)), to: Engine.nameToSq(u.slice(2, 4)) };
        drawBoard();
        clearTimeout(G.hintTimer);
        G.hintTimer = setTimeout(function () { if (G) { G.hint = null; drawBoard(); } }, 3200);
      }
      toast('提示：' + G.puzzleP.hint);
      return;
    }
    var m = AI.bestMove(G.s, 'normal');
    if (!m) return;
    G.hint = { from: m.from, to: m.to };
    drawBoard();
    toast('建议走法：' + Engine.sqName(m.from) + ' → ' + Engine.sqName(m.to));
    clearTimeout(G.hintTimer);
    G.hintTimer = setTimeout(function () { if (G) { G.hint = null; drawBoard(); } }, 2800);
  }
  function doUndo() {
    if (G && G.mode === 'puzzle') { toast('残局挑战不能悔棋，走错了可以「重来本关」'); return; }
    if (!G || !G.s.san.length) { toast('暂无可悔的走法'); return; }
    if (G.mode === 'multi' && G.gameOver) { toast('本场已结束，无法悔棋'); return; }
    stopTimers();
    var plies = 1;
    if (G.mode === 'ai' && G.s.san[G.s.san.length - 1].color === G.aiColor && G.s.san.length >= 2) plies = 2;
    for (var i = 0; i < plies; i++) Engine.undo(G.s);
    if (G.gameOver && G.counted) {
      App.undoResult(G.mode, G.result.result, G.playerColor);
      if (G.archiveId) { App.removeArchive(G.archiveId); G.archiveId = null; }
      G.counted = false; clockReset();
    }
    G.gameOver = false; G.result = null; G.selected = -1; G.legal = []; G.hint = null; G.pendingPromo = null; G.reviewPly = null;
    if (clock) clock.last = nowMs();
    render();
    maybeAI();
  }
  function doResign() {
    if (!canHumanMove()) return;
    var resigner = G.mode === 'ai' ? G.playerColor : G.s.turn;
    var winner = Engine.opp(resigner);
    var rTxt = sideName(resigner), wTxt = sideName(winner);
    if (G.mode === 'multi' && multi) {
      var mm = multi.matches[multi.cur];
      rTxt = multi.names[resigner === 'w' ? mm.white : mm.black] + '（' + sideName(resigner) + '）';
      wTxt = multi.names[winner === 'w' ? mm.white : mm.black] + '（' + sideName(winner) + '）';
    }
    showModal({
      title: '确认认输',
      body: '<p class="muted">' + esc(rTxt) + '认输，' + esc(wTxt) + '获胜。是否继续？</p>',
      okText: '确认认输', cancelText: '继续对局',
      onOk: function () {
        closeModal();
        finish({ result: winner, label: sideName(winner) + '胜',
          detail: rTxt + '认输 · ' + wTxt + '获胜', reason: 'resign' });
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
    var other = sideName(Engine.opp(G.s.turn));
    var otherPlain = other, note = '';
    if (G.mode === 'multi' && multi) {
      var mm = multi.matches[multi.cur];
      var otherIdx = Engine.opp(G.s.turn) === 'w' ? mm.white : mm.black;
      otherPlain = multi.names[otherIdx] + '（' + other + '）';
      note = '多人对战需双方同意' + (multi.size !== 3 ? '；' + multi.size + ' 人淘汰赛和棋将交换黑白加赛' : '');
    }
    showModal({
      title: '提议和棋',
      body: '<p class="muted">' + sideName(G.s.turn) + '提议和棋，' + esc(otherPlain) + '是否接受？' +
        (note ? '<br><span class="hint">' + note + '</span>' : '') + '</p>',
      okText: '接受和棋', cancelText: '拒绝',
      onOk: function () {
        closeModal();
        finish({ result: 'draw', label: '和棋', detail: '双方同意和棋', reason: 'agreement' });
      },
      onCancel: function () { closeModal(); toast(otherPlain + '拒绝了和棋提议'); }
    });
  }

  /* ---------- 吃子与子力 ---------- */
  /* 按走子记录统计双方吃掉的棋子（让子开局中 AI 少下的棋子不会被误算成被吃） */
  function capturedInfo(s) {
    var takenByW = [], takenByB = [], adv = 0;
    for (var i = 0; i < s.san.length; i++) {
      var m = s.san[i].move;
      if (!m || !m.captured) continue;
      var t = Engine.typeOf(m.captured);
      if (Engine.colorOf(m.captured) === 'b') { takenByW.push(GLYPH.w[t]); adv += AI.VAL[t]; }
      else { takenByB.push(GLYPH.b[t]); adv -= AI.VAL[t]; }
    }
    return { byW: takenByW.join(''), byB: takenByB.join(''), adv: adv };
  }

  /* ---------- 走子列表（可点击回看历史局面，只读不改棋局） ---------- */
  function reviewPosition(ply) {
    var s;
    try { s = G.startFen ? Engine.loadFEN(G.startFen) : Engine.newGame(); } catch (e) { s = Engine.newGame(); }
    for (var i = 0; i < ply && i < G.s.san.length; i++) {
      var m = Engine.findUCI(s, G.s.san[i].uci);
      if (!m) break;
      Engine.play(s, m);
    }
    return s;
  }
  function movesHTML(s, curPly) {
    if (!s.san.length) return '<div class="hint">尚未走子，白方先行。</div>';
    var rows = [], i;
    for (i = 0; i < s.san.length; i += 2) {
      var no = Math.floor(i / 2) + 1;
      var w = s.san[i] ? s.san[i].san : '';
      var b = s.san[i + 1] ? s.san[i + 1].san : '';
      var rowCur = curPly === i + 1 || curPly === i + 2;
      rows.push('<div class="mv-row' + (rowCur ? ' cur' : '') + '">' +
        '<span class="mv-no">' + no + '.</span>' +
        '<button type="button" class="mv-btn mv-w' + (curPly === i + 1 ? ' cur' : '') + '" data-mv="' + (i + 1) + '" title="回看这一步之后的局面">' + esc(w) + '</button>' +
        '<button type="button" class="mv-btn mv-b' + (curPly === i + 2 ? ' cur' : '') + '" data-mv="' + (i + 2) + '"' + (b ? ' title="回看这一步之后的局面"' : ' disabled') + '>' + esc(b) + '</button></div>');
    }
    return rows.join('');
  }

  /* ---------- 棋盘绘制（伪 3D：左上受光、右下投影、棋子悬浮阴影、棋盘倒角） ---------- */
  function hexRgb(col) {
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(col || '').trim());
    if (!m) return null;
    var h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function mixRgb(a, b, t) {
    return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' + Math.round(a[1] + (b[1] - a[1]) * t) + ',' + Math.round(a[2] + (b[2] - a[2]) * t) + ')';
  }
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
    var playReplay = (hash() === 'archive' && replay && replay.s);
    if (!canvas || (!G && !playReplay)) return;
    var size = boardSize();
    if (size < 80) size = 320;
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    var dpr = (window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr); canvas.height = Math.round(size * dpr);
    var ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;   /* jsdom 等无 canvas 环境 */
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var sq = size / 8, S = App.S;
    var RV = playReplay ? replay : null;
    var review = (!RV && G && G.reviewPly != null) ? reviewPosition(G.reviewPly) : null;
    var s = RV ? RV.s : (review || G.s);
    var cs = window.getComputedStyle ? window.getComputedStyle(document.body) : null;
    var light = (cs && cs.getPropertyValue('--sq-light').trim()) || '#e4d7bf';
    var dark = (cs && cs.getPropertyValue('--sq-dark').trim()) || '#a98e6b';
    var hi = (cs && cs.getPropertyValue('--sq-hi').trim()) || 'rgba(224,164,88,.45)';
    var gold = (cs && cs.getPropertyValue('--gold').trim()) || '#e0a458';
    var last = s.san.length ? s.san[s.san.length - 1].move : null;
    var st = Engine.status(s);
    /* 由主题色派生受光面 / 背光面色（浅色格更亮、深色格更沉，形成统一左上光源） */
    var lightRgb = hexRgb(light) || [228, 215, 191];
    var darkRgb = hexRgb(dark) || [169, 142, 107];
    var lightTop = mixRgb(lightRgb, [255, 255, 255], 0.24);
    var lightBot = mixRgb(lightRgb, [42, 30, 16], 0.11);
    var darkTop = mixRgb(darkRgb, [255, 255, 255], 0.17);
    var darkBot = mixRgb(darkRgb, [16, 10, 6], 0.24);

    var r, c, idx;
    for (r = 0; r < 8; r++) {
      for (c = 0; c < 8; c++) {
        idx = r * 8 + c;
        var x = c * sq, y = r * sq;
        var isLight = (r + c) % 2 === 0;
        var sg = ctx.createLinearGradient(x, y, x + sq, y + sq);
        sg.addColorStop(0, isLight ? lightTop : darkTop);
        sg.addColorStop(1, isLight ? lightBot : darkBot);
        ctx.fillStyle = sg;
        ctx.fillRect(x, y, sq + 0.6, sq + 0.6);
        /* 每格上下细边（倒角），让格子像有厚度的木块 */
        ctx.lineWidth = Math.max(0.6, sq * 0.012);
        ctx.strokeStyle = isLight ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.13)';
        ctx.beginPath();
        ctx.moveTo(x + 0.5, y + sq - 1); ctx.lineTo(x + 0.5, y + 0.5); ctx.lineTo(x + sq - 1, y + 0.5);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,.13)';
        ctx.beginPath();
        ctx.moveTo(x + sq - 0.5, y + 1); ctx.lineTo(x + sq - 0.5, y + sq - 0.5); ctx.lineTo(x + 1, y + sq - 0.5);
        ctx.stroke();
      }
    }
    /* 高亮层：上一步 / 提示 / 选中 / 被将军的王 */
    for (r = 0; r < 8; r++) {
      for (c = 0; c < 8; c++) {
        idx = r * 8 + c;
        var hx = c * sq, hy = r * sq;
        if (S.showLast && last && (idx === last.from || idx === last.to)) {
          ctx.fillStyle = hi;
          ctx.fillRect(hx, hy, sq + 0.5, sq + 0.5);
          ctx.strokeStyle = 'rgba(255,255,255,.22)';
          ctx.lineWidth = Math.max(1, sq * 0.03);
          ctx.strokeRect(hx + 1, hy + 1, sq - 2, sq - 2);
        }
        if (!RV && !review && G.hint && (idx === G.hint.from || idx === G.hint.to)) {
          ctx.fillStyle = 'rgba(63,185,80,.34)';
          ctx.fillRect(hx, hy, sq + 0.5, sq + 0.5);
        }
        if (!RV && !review && idx === G.selected) {
          ctx.fillStyle = 'rgba(224,164,88,.55)';
          ctx.fillRect(hx, hy, sq + 0.5, sq + 0.5);
        }
        if (st.check && idx === s.ksq[s.turn]) {
          var kg = ctx.createRadialGradient(hx + sq / 2, hy + sq / 2, sq * 0.06, hx + sq / 2, hy + sq / 2, sq * 0.82);
          kg.addColorStop(0, 'rgba(229,83,75,.85)');
          kg.addColorStop(0.75, 'rgba(229,83,75,.34)');
          kg.addColorStop(1, 'rgba(229,83,75,.06)');
          ctx.fillStyle = kg;
          ctx.fillRect(hx, hy, sq + 0.5, sq + 0.5);
        }
      }
    }
    /* 坐标（带轻投影，避免和棋盘底色糊在一起） */
    if (S.showCoords) {
      ctx.font = '600 ' + Math.max(9, Math.round(sq * 0.19)) + 'px system-ui, sans-serif';
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 2; ctx.shadowOffsetY = 0.5;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      for (c = 0; c < 8; c++) {
        ctx.fillStyle = (7 + c) % 2 === 0 ? 'rgba(22,18,14,.80)' : 'rgba(250,244,232,.86)';
        ctx.fillText('abcdefgh'[c], c * sq + 3, 7 * sq + 3);
      }
      ctx.textAlign = 'top'; ctx.textBaseline = 'middle';
      for (r = 0; r < 8; r++) {
        ctx.fillStyle = (r + 0) % 2 === 0 ? 'rgba(250,244,232,.86)' : 'rgba(22,18,14,.80)';
        ctx.fillText(String(8 - r), 3, r * sq + sq * 0.5);
      }
      ctx.restore();
    }
    /* 合法落点：圆点带柔光，可吃子用发光圆环 */
    if (!RV && !review && S.showLegal && G.selected >= 0 && G.legal.length) {
      for (var i = 0; i < G.legal.length; i++) {
        var lm = G.legal[i], lc = lm.to % 8, lr = lm.to >> 3;
        var cx = lc * sq + sq / 2, cy = lr * sq + sq / 2;
        if (lm.captured) {
          ctx.save();
          ctx.beginPath(); ctx.arc(cx, cy, sq * 0.42, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(30,32,36,.62)'; ctx.lineWidth = Math.max(2, sq * 0.075);
          ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = sq * 0.1;
          ctx.stroke();
          ctx.restore();
        } else {
          var dg = ctx.createRadialGradient(cx - sq * 0.035, cy - sq * 0.035, sq * 0.01, cx, cy, sq * 0.15);
          dg.addColorStop(0, 'rgba(62,64,68,.66)');
          dg.addColorStop(1, 'rgba(30,32,36,.36)');
          ctx.beginPath(); ctx.arc(cx, cy, sq * 0.15, 0, Math.PI * 2);
          ctx.fillStyle = dg; ctx.fill();
        }
      }
    }
    /* 棋子：底部柔和投影 + 立体渐变字形 + 描边（悬浮感） */
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = Math.round(sq * 0.78) + 'px "Segoe UI Symbol", "Apple Symbols", "DejaVu Sans", serif';
    ctx.lineJoin = 'round';
    for (idx = 0; idx < 64; idx++) {
      var p = s.board[idx];
      if (!p) continue;
      var pc = Engine.colorOf(p), pt = Engine.typeOf(p);
      var px = (idx % 8) * sq + sq / 2, py = (idx >> 3) * sq + sq * 0.53;
      /* 棋子底部阴影：压扁的径向渐变椭圆，向右下偏移 */
      ctx.save();
      ctx.translate(px + sq * 0.035, py + sq * 0.42);
      ctx.scale(1, 0.36);
      var shg = ctx.createRadialGradient(0, 0, sq * 0.05, 0, 0, sq * 0.44);
      shg.addColorStop(0, 'rgba(0,0,0,.48)');
      shg.addColorStop(0.62, 'rgba(0,0,0,.22)');
      shg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = shg;
      ctx.beginPath(); ctx.arc(0, 0, sq * 0.44, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      /* 字形：左上亮、右下暗的渐变，加柔和落影 */
      var pg = ctx.createLinearGradient(px - sq * 0.30, py - sq * 0.34, px + sq * 0.30, py + sq * 0.40);
      if (pc === 'w') {
        pg.addColorStop(0, '#ffffff');
        pg.addColorStop(0.45, '#f6efe2');
        pg.addColorStop(1, '#c9b99d');
      } else {
        pg.addColorStop(0, '#6a645b');
        pg.addColorStop(0.42, '#2f2b27');
        pg.addColorStop(1, '#0b0a09');
      }
      ctx.save();
      ctx.shadowColor = pc === 'w' ? 'rgba(0,0,0,.42)' : 'rgba(0,0,0,.55)';
      ctx.shadowBlur = sq * 0.10;
      ctx.shadowOffsetY = sq * 0.05;
      ctx.lineWidth = Math.max(1, sq * 0.042);
      ctx.strokeStyle = pc === 'w' ? '#393026' : '#e8dcc8';
      ctx.strokeText(GLYPH[pc][pt], px, py);
      ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.fillStyle = pg;
      ctx.fillText(GLYPH[pc][pt], px, py);
      /* 顶部小高光（只在白子明显，黑子极淡） */
      ctx.globalAlpha = pc === 'w' ? 0.34 : 0.16;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(GLYPH[pc][pt], px - sq * 0.012, py - sq * 0.028);
      ctx.restore();
    }
    /* 选中框：金色描边 + 外发光 */
    if (!RV && !review && G.selected >= 0) {
      var sx = (G.selected % 8) * sq, sy = (G.selected >> 3) * sq;
      ctx.save();
      ctx.strokeStyle = gold; ctx.lineWidth = Math.max(2, sq * 0.055);
      ctx.shadowColor = gold; ctx.shadowBlur = sq * 0.24;
      ctx.strokeRect(sx + 1.5, sy + 1.5, sq - 3, sq - 3);
      ctx.restore();
    }
    /* 棋盘外沿倒角：左上受光、右下压暗，配合 CSS 板厚阴影形成实体木板观感 */
    var bev = Math.max(3, Math.round(sq * 0.08));
    var gt = ctx.createLinearGradient(0, 0, 0, bev);
    gt.addColorStop(0, 'rgba(255,255,255,.28)'); gt.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gt; ctx.fillRect(0, 0, size, bev);
    var gl = ctx.createLinearGradient(0, 0, bev, 0);
    gl.addColorStop(0, 'rgba(255,255,255,.18)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, bev, size);
    var gb = ctx.createLinearGradient(0, size - bev, 0, size);
    gb.addColorStop(0, 'rgba(0,0,0,0)'); gb.addColorStop(1, 'rgba(0,0,0,.36)');
    ctx.fillStyle = gb; ctx.fillRect(0, size - bev, size, bev);
    var gr = ctx.createLinearGradient(size - bev, 0, size, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.30)');
    ctx.fillStyle = gr; ctx.fillRect(size - bev, 0, bev, size);
    ctx.strokeStyle = 'rgba(0,0,0,.38)'; ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  }

  /* ---------- 对局页 ---------- */
  function viewGame() {
    if (!G) return viewMenu();
    var liveS = G.s;
    var reviewing = G.reviewPly != null && G.reviewPly >= 1 && G.reviewPly < liveS.san.length;
    var s = reviewing ? reviewPosition(G.reviewPly) : liveS;
    var cap = capturedInfo(s), st = Engine.status(s);
    var canAct = canHumanMove() && !reviewing;
    var isMulti = G.mode === 'multi' && !!multi;
    var isPuzzle = G.mode === 'puzzle' && !!G.puzzleP;
    var mm = isMulti ? multi.matches[multi.cur] : null;
    var wName = '白方', bName = '黑方';
    if (isMulti && mm) {
      wName = esc(multi.names[mm.white]);
      bName = esc(multi.names[mm.black]);
    }
    var cr = (s.castling & 1 ? 'K' : '') + (s.castling & 2 ? 'Q' : '') +
             (s.castling & 4 ? 'k' : '') + (s.castling & 8 ? 'q' : '') || '无';
    var clockHTML = '';
    if (App.S.clockOn && !isPuzzle) {
      var ck = clockEnsure();
      var wMs = ck ? ck.w : clockFullMs(), bMs = ck ? ck.b : clockFullMs();
      clockHTML = '<div class="clock-bar" id="clockBar">' +
        '<span class="clock-item' + (s.turn === 'w' && !G.gameOver && !reviewing ? ' active' : '') + (wMs <= 10000 ? ' low' : '') +
        '" id="clockWBox">' + wName + ' <b id="clockWVal">' + fmtClock(wMs) + '</b></span>' +
        '<span class="clock-item' + (s.turn === 'b' && !G.gameOver && !reviewing ? ' active' : '') + (bMs <= 10000 ? ' low' : '') +
        '" id="clockBBox">' + bName + ' <b id="clockBVal">' + fmtClock(bMs) + '</b></span>' +
        '</div>';
    }
    var canUndo = liveS.san.length > 0 && G.mode !== 'puzzle' && !(G.mode === 'multi' && G.gameOver) && !reviewing;
    var infoHTML;
    if (isPuzzle) {
      infoHTML = '<section class="panel" style="margin:0"><h2>残局信息</h2><div class="side-info">' +
        '关卡：<b>第 ' + (G.puzzleIdx + 1) + ' 关 · ' + esc(G.puzzleP.name) + '</b><br>' +
        '目标：<b>' + G.puzzleP.tag + '（白先）</b> · 已走 <b>' + s.san.length + '</b> 半回合<br>' +
        '进度：<b>' + App.puzzleSolved.length + ' / ' + PUZZLES.length + '</b> 关已通过<br>' +
        '<div class="mt">' + esc(G.puzzleP.hint) + '</div>' +
        '<div class="hint mt">走出参考最优着法即可破局；黑方会按主线自动应招。</div>' +
        '</div></section>';
    } else if (isMulti && mm) {
      var mRule = multi.size === 3
        ? (multi.loop
          ? '3 人双循环：原 3 场 + 随机选中的 ' + esc(multi.names[multi.loopIdx]) + ' 与另外两队各加赛 1 场（交换黑白），共 ' + multi.matches.length + ' 场；按积分 → 胜场 → 相互胜负（多场交手按胜场合计）排榜。'
          : '3 人轮流对战：每场黑白轮换，胜 2 分 / 和 1 分 / 负 0 分；三场结束后按积分排榜。')
        : (multi.double
          ? '4 人双败淘汰：胜者组半决赛 → 败者组首轮 → 胜者组决赛 → 败者组决赛 → 总决赛；' +
            (multi.reset ? '败者组冠军赢下首场总决赛则加赛重置赛（交换黑白）。' : '首场总决赛胜者即冠军。') + '和棋需交换黑白加赛。'
          : (multi.size === 6
            ? '6 人轮空淘汰：首轮 4 进 2 → 半决赛由首轮 2 位胜者分别对阵 2 位轮空玩家 → 决赛；和棋需交换黑白加赛。'
            : '4 人随机淘汰：半决赛 → 决赛；和棋需交换黑白加赛，直到分出胜负。'));
      var mName = multi.size === 3
        ? (multi.loop ? '3 人双循环' : '3 人轮流对战')
        : (multi.size === 6 ? '6 人轮空淘汰' : (multi.double ? '4 人双败淘汰' : '4 人随机淘汰'));
      infoHTML = '<section class="panel" style="margin:0"><h2>多人赛程</h2><div class="side-info">' +
        '赛制：<b>多人对战 · ' + mName + '</b><br>' +
        '赛程：<b>' + esc(mm.label) + '</b> · 第 <b>' + (multi.cur + 1) + '</b> / ' + multi.matches.length + ' 场<br>' +
        '本场：<b>' + wName + '（白） vs ' + bName + '（黑）</b>' +
        (mm.bo === 3 ? ' · 三局两胜' : '') + '<br>' +
        '行棋：<b>' + (s.turn === 'w' ? wName : bName) + '（' + sideName(s.turn) + '）</b> · 已走 <b>' + s.san.length + '</b> 半回合' +
        '<div class="mt">' + mRule + '</div>' +
        '</div></section>';
    } else {
      infoHTML = '<section class="panel" style="margin:0"><h2>局面信息</h2><div class="side-info">' +
        '模式：<b>' + (G.mode === 'ai' ? '本地 AI 人机（' + App.DIFF_NAMES[G.difficulty] + ' · 执' + (G.playerColor === 'w' ? '白' : '黑') + (G.handicap ? ' · ' + handicapText(G.handicap) : '') + '）' : '同屏双人') + '</b><br>' +
        '当前回合：<b>' + sideName(s.turn) + '</b>' + (st.check ? ' <span class="red-t">（将军）</span>' : '') + '<br>' +
        '易位权：<b>' + cr + '</b> · 50 步计数：<b>' + s.half + '/100</b><br>' +
        '已走：<b>' + s.san.length + '</b> 半回合 · 第 <b>' + s.full + '</b> 回合' +
        '</div></section>';
    }
    return topbar('game', isPuzzle ? ('残局挑战 · 第 ' + (G.puzzleIdx + 1) + ' 关') :
        isMulti ? ('多人对战 · ' + esc(mm.label) + ' · ' + wName + ' vs ' + bName) : '对局中') +
      '<div class="wrap"><div class="actionbar">' +
      '<div class="status-line">' + (reviewing
        ? '正在回看第 ' + G.reviewPly + ' / ' + liveS.san.length + ' 手（只读，不改棋局） · ' + sideName(s.turn) + '走棋' + (st.check ? ' · <span class="red-t">被将军</span>' : '')
        : statusText()) + '</div>' + clockHTML +
      '<div class="act-btns">' +
      (reviewing ? '<button class="btn primary" data-act="mv-live">' + ic('restart') + '回到当前局面</button>' : '') +
      (isPuzzle
        ? '<button class="btn" data-act="hint"' + (canAct ? '' : ' disabled') + '>' + ic('bulb') + '提示</button>' +
          '<button class="btn" data-act="restart">' + ic('restart') + '重来本关</button>' +
          '<button class="btn" data-act="pz-list">' + ic('list') + '关卡列表</button>' +
          '<button class="btn ghost" data-nav="menu">← 菜单</button>'
        : '<button class="btn" data-act="hint"' + (canAct ? '' : ' disabled') + '>' + ic('bulb') + '提示</button>' +
          '<button class="btn" data-act="undo"' + (canUndo ? '' : ' disabled') + '>' + ic('undo') + '悔棋</button>' +
          '<button class="btn" data-act="draw"' + (canAct ? '' : ' disabled') + '>' + ic('draw') + '提议和棋</button>' +
          '<button class="btn danger" data-act="resign"' + (canAct ? '' : ' disabled') + '>' + ic('flag') + '认输</button>' +
          '<button class="btn" data-act="restart">' + ic('restart') + (isMulti ? '重开本场' : '重开') + '</button>') +
      '</div></div>' +
      '<div class="game-main"><div class="table-col">' +
      '<div class="board-wrap"><canvas id="board" aria-label="国际象棋棋盘"></canvas></div>' +
      '<div class="captured-bar"' + (isPuzzle ? ' style="display:none"' : '') + '>' +
      '<div class="cap-side"><span class="dim">' + (isMulti && mm ? wName + '（白）吃子' : '白方吃子') + '</span><span class="cap-glyphs">' + (cap.byW || '—') + '</span></div>' +
      '<span class="cap-adv">' + (cap.adv > 0 ? '白 +' + Math.round(cap.adv / 100) : cap.adv < 0 ? '黑 +' + Math.round(-cap.adv / 100) : '均势') + '</span>' +
      '<div class="cap-side"><span class="cap-glyphs">' + (cap.byB || '—') + '</span><span class="dim">' + (isMulti && mm ? bName + '（黑）吃子' : '黑方吃子') + '</span></div>' +
      '</div></div>' +
      '<aside class="side-col">' +
      '<div class="logbox"><div class="lt">走子记录（SAN）· 点击可回看</div><div class="llist">' + movesHTML(liveS, reviewing ? G.reviewPly : liveS.san.length) + '</div></div>' +
      infoHTML +
      '<section class="panel" style="margin:0"><h2>快捷键</h2><div class="hint">' +
      '点击棋子选子 / 落子；Esc 取消弹窗或选择；Ctrl+Z 悔棋。' +
      '</div></section>' +
      '</aside></div></div>';
  }

  /* ---------- 渲染与事件 ---------- */
  function render() {
    var v = hash() || 'menu';
    if (v !== 'game') {
      /* 离开对局页时停掉 AI 计时与对局计时，避免后台落子 / 扣时 */
      if (G) stopTimers();
      stopClockTimer();
    }
    if (drawTimer && v !== 'multi' && v !== 'game') {
      stopDrawAnimation();
      if (modalHandler && modalHandler.hideBtns) closeModal();
    }
    if (v !== 'archive') replay = null;
    var app = document.getElementById('app');
    if (!app) return;
    if (v === 'settings') app.innerHTML = viewSettings();
    else if (v === 'about') app.innerHTML = viewAbout();
    else if (v === 'multi') app.innerHTML = viewMultiLobby();
    else if (v === 'multi-rank') app.innerHTML = viewMultiRank();
    else if (v === 'archive') app.innerHTML = viewArchive();
    else if (v === 'puzzle') app.innerHTML = viewPuzzle();
    else if (v === 'game' && G) app.innerHTML = viewGame();
    else app.innerHTML = viewMenu();
    if (v === 'game' && G) {
      drawBoard();
      if (App.S.clockOn && !G.gameOver && G.mode !== 'puzzle') startClockTimer(); else stopClockTimer();
    } else if (v === 'archive' && replay) {
      drawBoard();
    }
  }

  function onSetting(key, val) {
    var S = App.S;
    if (key === 'multiSize' || key === 'clockMin') val = Number(val);
    if (['mode', 'difficulty', 'side', 'handicap', 'theme', 'board', 'multiSize', 'multiFinal', 'clockMin', 'aiPace'].indexOf(key) >= 0) S[key] = val;
    if (key === 'multiSize' && lobbyByes) {   /* 人数变化后轮空选择回到默认（1、2 号） */
      var b = lobbyByes.filter(function (n) { return n < val; });
      lobbyByes = b.length === 2 ? b : [0, 1];
    }
    if (key === 'multiSize' && val === 4 && App.S.multiDouble) App.S.multiThird = false;   /* 4 人双败下不设季军赛 */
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
      if (hash() === 'archive') return;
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
    if (t.id === 'modalMask' && modalHandler && !modalHandler.hideBtns && modalHandler.maskClose !== false) { closeModal(); return; }

    if ((el = t.closest('[data-nav]'))) {
      var nav = el.getAttribute('data-nav');
      /* 多人赛中途退出：二次确认，确认后本届作废（名字保留在录名字页） */
      if (hash() === 'game' && nav !== 'game' && G && !G.gameOver && G.mode === 'multi' && multi && multi.stage !== 'done') {
        var cm = multi.matches[multi.cur] || { label: '' };
        showModal({
          title: '中途退出多人赛？', maskClose: false,
          body: '<p class="muted">当前是 <b>' + esc(cm.label) + '</b>（第 ' + (multi.cur + 1) + ' / ' + multi.matches.length + ' 场），本届 ' +
            multi.size + ' 人赛尚未结束。</p>' +
            '<p class="muted">现在退出，本届进度将作废：已结束的场次不会进入排行榜，也不会生成名人堂记录。已填写的名字会保留下来方便重开。</p>',
          okText: '退出并放弃本届', cancelText: '继续对战',
          onOk: function () { closeModal(); abandonMulti(); },
          onCancel: function () { closeModal(); }
        });
        return;
      }
      window.location.hash = nav === 'menu' ? '#/' : '#/' + nav;
      render(); return;
    }
    if ((el = t.closest('[data-bye]'))) {
      toggleBye(Number(el.getAttribute('data-bye'))); return;
    }
    if ((el = t.closest('[data-hsrt]'))) {
      multiHallSort = el.getAttribute('data-hsrt') === 'rate' ? 'rate' : 'champ';
      render(); return;
    }
    if ((el = t.closest('[data-mtab]'))) {
      multiRankTab = el.getAttribute('data-mtab') === 'events' ? 'events' : 'hall';
      render(); return;
    }
    if ((el = t.closest('[data-mv]')) && G && !el.disabled) {
      var mvp = Number(el.getAttribute('data-mv'));
      if (!mvp || mvp >= G.s.san.length) G.reviewPly = null;
      else G.reviewPly = mvp;
      G.selected = -1; G.legal = []; G.hint = null; G.pendingPromo = null;
      render(); return;
    }
    if ((el = t.closest('[data-pz-daily]'))) {
      startPuzzle(dailyIndex(App.todayStr()), true); return;
    }
    if ((el = t.closest('[data-pz]')) && !el.disabled) {
      startPuzzle(Number(el.getAttribute('data-pz'))); return;
    }
    if ((el = t.closest('[data-arch-replay]'))) {
      startReplay(el.getAttribute('data-arch-replay')); return;
    }
    if ((el = t.closest('[data-arch-pgn]'))) {
      var pid = el.getAttribute('data-arch-pgn'), prec = null;
      for (var pi = 0; pi < App.archive.length; pi++) if (App.archive[pi].id === pid) { prec = App.archive[pi]; break; }
      if (prec) { copyText(pgnOf(prec)); toast('PGN 已复制到剪贴板'); }
      return;
    }
    if ((el = t.closest('[data-arch-del]'))) {
      var did = el.getAttribute('data-arch-del');
      showModal({ title: '删除对局存档', body: '<p class="muted">确定删除这局存档吗？删除后无法回放。</p>',
        okText: '删除', cancelText: '取消',
        onOk: function () { closeModal(); App.removeArchive(did); if (replay && replay.rec.id === did) replay = null; render(); toast('已删除该局存档'); },
        onCancel: function () { closeModal(); } });
      return;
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
      /* 4 人双败赛制下不设季军赛：强制关闭并拦截打开 */
      if (k === 'multiThird' && App.S.multiDouble && multiSizeNow() === 4) {
        App.S.multiThird = false;
        App.saveSet(); render();
        toast('双败赛制下不设季军赛（季军为败者组决赛负者、第四名为败者组首轮负者）');
        return;
      }
      App.S[k] = !App.S[k];
      if (k === 'multiDouble') {
        if (App.S.multiDouble) App.S.multiThird = false;   /* 开启双败 → 强制关闭季军赛 */
        else App.S.multiThird = true;                      /* 关闭双败 → 恢复季军赛默认开启 */
      }
      if (k === 'clockOn') { clockReset(); }
      App.applyLook(); App.saveSet(); render(); return;
    }
    if ((el = t.closest('[data-act]'))) {
      var act = el.getAttribute('data-act');
      if (act === 'start') startGame(App.S.mode);
      else if (act === 'multi-start') startMultiFromLobby();
      else if (act === 'hint') doHint();
      else if (act === 'undo') doUndo();
      else if (act === 'resign') doResign();
      else if (act === 'draw') doDrawOffer();
      else if (act === 'restart') {
        if (G && G.mode === 'puzzle') startPuzzle(G.puzzleIdx);
        else if (G && G.mode === 'multi' && multi) startCurrentMultiMatch(false);
        else if (G) startGame(G.mode);
      }
      else if (act === 'pz-list') { go('puzzle'); }
      else if (act === 'mv-live') { if (G) { G.reviewPly = null; G.selected = -1; G.legal = []; } render(); }
      else if (act === 'rp-eval') { var evr = evaluateReplay(); render(); if (evr) toast('复盘评估完成：' + evr.rows.length + ' 手已标注'); }
      else if (act === 'pz-reset') {
        showModal({ title: '重置残局进度', body: '<p class="muted">将清空 ' + PUZZLES.length + ' 关残局挑战的通关记录，确定吗？</p>',
          okText: '重置', cancelText: '取消',
          onOk: function () { closeModal(); App.resetPuzzle(); render(); toast('残局进度已重置'); },
          onCancel: function () { closeModal(); } });
      }
      else if (act === 'rp-first') { if (replay) replayGoto(0); }
      else if (act === 'rp-prev') { if (replay) replayGoto(replay.ply - 1); }
      else if (act === 'rp-next') { if (replay) replayGoto(replay.ply + 1); }
      else if (act === 'rp-last') { if (replay) replayGoto(replay.rec.moves.length); }
      else if (act === 'rp-exit') { replay = null; render(); }
      else if (act === 'rp-pgn') { if (replay) { copyText(pgnOf(replay.rec)); toast('PGN 已复制到剪贴板'); } }
      else if (act === 'export-stats') { exportStats(); }
      else if (act === 'import-stats') { importStats('', ''); }
      else if (act === 'clear-archive') {
        showModal({ title: '清空对局存档', body: '<p class="muted">确定清空全部对局存档吗？此操作不可恢复。</p>',
          okText: '清空', cancelText: '取消',
          onOk: function () { closeModal(); App.clearArchive(); replay = null; render(); toast('对局存档已清空'); },
          onCancel: function () { closeModal(); } });
      }
      else if (act === 'clear-multi') {
        showModal({ title: '清空多人排行记录', body: '<p class="muted">确定清空全部多人对战排行记录吗？名人堂总榜也会随之清空，此操作不可恢复。</p>',
          okText: '清空', cancelText: '取消',
          onOk: function () { closeModal(); App.clearMultiRecords(); toast('多人排行记录已清空'); render(); },
          onCancel: function () { closeModal(); } });
      }
      else if (act === 'clear-stats') {
        showModal({ title: '清空战绩', body: '<p class="muted">将清除本机保存的所有对局统计，确定吗？</p>',
          okText: '清空', cancelText: '取消',
          onOk: function () { closeModal(); App.clearStats(); render(); toast('战绩已清空'); },
          onCancel: function () { closeModal(); } });
      } else if (act === 'reset-settings') {
        showModal({ title: '恢复默认设置', body: '<p class="muted">主题、棋盘配色、UI 比例与全部选项将恢复默认。</p>',
          okText: '恢复默认', cancelText: '取消',
          onOk: function () { closeModal(); App.resetSettings(); clockReset(); render(); toast('已恢复默认设置'); },
          onCancel: function () { closeModal(); } });
      }
      return;
    }
  }

  function handleInput(e) {
    var t = e.target;
    var nameEl = t && t.closest ? t.closest('[data-lobby-name]') : null;
    if (nameEl) {
      var ni = Number(nameEl.getAttribute('data-lobby-name'));
      if (ni >= 0 && ni < 6) lobbyArr()[ni] = nameEl.value;
      refreshLobbyPreview();
      return;
    }
    var el = t && t.closest ? t.closest('[data-slider]') : null;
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
        if (!modalHandler || modalHandler.maskClose !== false) { closeModal(); if (cfn) cfn(); }
      } else if (G && G.pendingPromo) { G.pendingPromo = null; }
      else if (G && G.selected >= 0) { G.selected = -1; G.legal = []; drawBoard(); }
      else if (G && G.reviewPly != null) { G.reviewPly = null; render(); }
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
      if (hash() === 'game') { e.preventDefault(); doUndo(); }
    } else if (hash() === 'archive' && replay && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      replayGoto(replay.ply + (e.key === 'ArrowLeft' ? -1 : 1));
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
    multiState: function () { return multi; },
    clockState: function () { return clock ? { left: { w: clock.w, b: clock.b } } : null; },
    clockTick: function (now) { return clockTick(now); },
    replayState: function () { return replay; },
    puzzles: PUZZLES,
    getGame: function () { return G; }
  };
})();
