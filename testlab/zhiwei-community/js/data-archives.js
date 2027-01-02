/* 知未社区 · 档案数据（规则 / 等级 / 友商库 / 芯片锚点 / 更新日志）
   说明：规则与等级体系来自《对话全量归档》的永久规则与等级行；友商库为 2024 年前后国内在售现实机型，供「对比友商」「友商动态」使用。 */
(function (root) {
  var LEVELS = ['Go', 'Lite', 'C', 'i', 'SE / E', 'FE', '标准', 'Plus', 'Prime', 'Max', 'Pro', 'Pro+', 'Pro Max', 'GT', 'RS', 'Elite', 'Master', 'Ultra'];

  // 外购芯片锚点（骁龙870 = 100%）
  var CHIPS_BUY = [
    ['天玑6300', 42], ['骁龙4Gen1', 47], ['天玑7020', 49], ['骁龙695', 51], ['骁龙6Gen1', 61], ['天玑7050', 62],
    ['骁龙7s Gen2', 69], ['骁龙778G', 71], ['骁龙7Gen1', 74], ['天玑7200', 75], ['骁龙7Gen3', 93], ['天玑8100', 108],
    ['天玑8200', 114], ['骁龙7+Gen2', 126], ['骁龙8+Gen1', 152], ['骁龙7+Gen3', 161], ['天玑8300', 157], ['骁龙8s Gen3', 167],
    ['天玑9200', 173], ['骁龙8Gen2', 179], ['骁龙8Gen3', 237], ['天玑9300', 252]
  ];
  // 知芯（自研）等级排序
  var CHIPS_SELF = [
    ['知芯O1 Go', 74], ['知芯O1 Lite', 83], ['知芯O1 C', 92.0], ['知芯O1 i', 101.3], ['知芯O1 SE', 111.4], ['知芯O1', 126.4],
    ['知芯O2 Lite', 135.7], ['知芯O1S', 139.6], ['知芯O1 Pro', 153.5], ['知芯O2 C', 169.7], ['知芯O2 SE', 175.4], ['知芯O2', 193.3],
    ['知芯O3 C', 209.8], ['知芯O2 Plus', 225.5], ['知芯O3 SE', 248.8], ['知芯O1 RS', 263.1], ['知芯O2 Pro', 282.8], ['知芯O3', 298.9],
    ['知芯O1 Elite', 311.6], ['知芯O2 RS', 322.2], ['知芯O3 Plus', 340.2], ['知芯O4 i', 358.6], ['知芯O3 Pro', 376.3],
    ['知芯O4 SE', 392.1], ['知芯O4', 415]
  ];

  // 友商库（现实机型，2024 年前后国内起售价）
  var COMPETITORS = [
    { name: 'Redmi Note 13 Pro+', price: 1999, chip: '天玑7200', pct: 75, tag: '中端走量' },
    { name: 'Redmi Turbo 3', price: 1999, chip: '骁龙8s Gen3', pct: 167, tag: '性能' },
    { name: 'Redmi K70E', price: 1999, chip: '天玑8300', pct: 157, tag: '性能' },
    { name: 'Redmi K70', price: 2499, chip: '骁龙8Gen2', pct: 179, tag: '性能' },
    { name: 'Redmi K70 Pro', price: 3299, chip: '骁龙8Gen3', pct: 237, tag: '性能' },
    { name: 'Redmi K70 至尊版', price: 2599, chip: '天玑9300+', pct: 250, tag: '性能' },
    { name: 'iQOO Z9', price: 1499, chip: '骁龙7Gen3', pct: 93, tag: '性价比' },
    { name: 'iQOO Neo9', price: 2299, chip: '骁龙8Gen2', pct: 179, tag: '性能' },
    { name: 'iQOO Neo9 Pro', price: 2999, chip: '天玑9300', pct: 252, tag: '性能' },
    { name: 'iQOO 12', price: 3999, chip: '骁龙8Gen3', pct: 237, tag: '性能' },
    { name: '一加 Ace 3V', price: 1999, chip: '骁龙7+Gen3', pct: 161, tag: '性能' },
    { name: '一加 Ace 3', price: 2599, chip: '骁龙8Gen2', pct: 179, tag: '性能' },
    { name: '一加 Ace 3 Pro', price: 3199, chip: '骁龙8Gen3', pct: 237, tag: '性能' },
    { name: '一加 12', price: 4299, chip: '骁龙8Gen3', pct: 237, tag: '旗舰' },
    { name: '真我 GT Neo6 SE', price: 1999, chip: '骁龙7+Gen3', pct: 161, tag: '性能' },
    { name: '真我 GT5', price: 2999, chip: '骁龙8Gen2', pct: 179, tag: '性能' },
    { name: '真我 GT6', price: 2799, chip: '骁龙8Gen3', pct: 237, tag: '性能' },
    { name: 'OPPO Find X7', price: 3999, chip: '天玑9300', pct: 252, tag: '影像旗舰' },
    { name: 'OPPO Find X7 Ultra', price: 5999, chip: '骁龙8Gen3', pct: 237, tag: '影像旗舰' },
    { name: 'OPPO Reno 12', price: 2699, chip: '天玑8250', pct: 115, tag: '轻薄' },
    { name: 'vivo X100', price: 3999, chip: '天玑9300', pct: 252, tag: '影像旗舰' },
    { name: 'vivo X100 Pro', price: 4999, chip: '天玑9300', pct: 252, tag: '影像旗舰' },
    { name: 'vivo S18', price: 2299, chip: '骁龙7Gen3', pct: 93, tag: '轻薄自拍' },
    { name: '荣耀 100', price: 2499, chip: '骁龙7Gen3', pct: 93, tag: '轻薄自拍' },
    { name: '荣耀 X50 GT', price: 1999, chip: '骁龙8+Gen1', pct: 152, tag: '性能' },
    { name: '荣耀 Magic6', price: 4399, chip: '骁龙8Gen3', pct: 237, tag: '旗舰' },
    { name: '荣耀 Magic6 Pro', price: 5699, chip: '骁龙8Gen3', pct: 237, tag: '旗舰' },
    { name: '荣耀 Magic6 至臻版', price: 6999, chip: '骁龙8Gen3', pct: 237, tag: '旗舰' },
    { name: '小米 14', price: 3999, chip: '骁龙8Gen3', pct: 237, tag: '小屏旗舰' },
    { name: '小米 14 Pro', price: 4999, chip: '骁龙8Gen3', pct: 237, tag: '旗舰' },
    { name: '小米 14 Ultra', price: 6499, chip: '骁龙8Gen3', pct: 237, tag: '影像旗舰' },
    { name: '小米 MIX Fold 3', price: 8999, chip: '骁龙8Gen2', pct: 179, tag: '折叠' },
    { name: '华为 Mate 60', price: 5499, chip: '麒麟9000S', pct: 150, tag: '高端' },
    { name: '华为 Mate 60 Pro+', price: 8999, chip: '麒麟9000S', pct: 150, tag: '高端' },
    { name: '华为 Pura 70', price: 5499, chip: '麒麟9000S', pct: 150, tag: '影像旗舰' },
    { name: '华为 Pura 70 Ultra', price: 9999, chip: '麒麟9010', pct: 160, tag: '影像旗舰' },
    { name: '华为 Pocket 2', price: 7499, chip: '麒麟9000S', pct: 150, tag: '小折叠' },
    { name: '三星 Galaxy S24', price: 4999, chip: '骁龙8Gen3', pct: 237, tag: '旗舰' },
    { name: '三星 Galaxy S24 Ultra', price: 9699, chip: '骁龙8Gen3', pct: 237, tag: '旗舰' },
    { name: '三星 Galaxy Z Flip5', price: 7499, chip: '骁龙8Gen2', pct: 179, tag: '小折叠' },
    { name: 'iPhone 15', price: 5999, chip: 'A16', pct: 160, tag: '高端' },
    { name: 'iPhone 15 Pro', price: 7999, chip: 'A17 Pro', pct: 205, tag: '旗舰' },
    { name: 'iPhone 15 Pro Max', price: 9999, chip: 'A17 Pro', pct: 205, tag: '旗舰' },
    { name: 'vivo X Fold3', price: 6999, chip: '骁龙8Gen3', pct: 237, tag: '大折叠' },
    { name: 'OPPO Find N3 Flip', price: 6799, chip: '天玑9200', pct: 173, tag: '小折叠' },
    { name: 'vivo X Flip', price: 5999, chip: '骁龙8+Gen1', pct: 152, tag: '小折叠' },
    { name: 'moto razr 40 Ultra', price: 5699, chip: '骁龙8+Gen1', pct: 152, tag: '小折叠' },
    { name: '努比亚 Flip', price: 2999, chip: '骁龙7Gen1', pct: 74, tag: '小折叠' },
    { name: '红魔9 Pro', price: 4399, chip: '骁龙8Gen3', pct: 237, tag: '游戏' }
  ];

  // 永久规则（来自归档附录 A，紧凑写法；29/30/31/52/53 已删）
  var RULES = [
    '配置可部分简略', '超长仅压缩评价', '数值／日期／芯片／等级／价格／销量一律保留', '排序分品牌→低→高→上代在上',
    '新品评价 ≥24 条（体验 ≤18 + 对比友商 ≤7，只取同价位现实机型）', '预热也给评论', '等级相同按起售价排', '到期／已清库机型直接移除',
    '停产标注停产周，清库周＝含停产周在内第 6 周期', '有上下代必须标注上代／新代，且每代都要写同代共同参数', '芯片统一骁龙870＝100%', '前置与镜头名称不省略',
    '每月 10 周期', '友商+供应链固定保留', '等级图与系列定位永久保留（含 G 特殊等级，写在等级行最末）', '粉丝见面会按需', '官方回复后附粉丝反响',
    '销量＝购买力×产品力×性价比×差异化×补贴', '每周期滚动（+X 万），停产封存；上市已过首销期的机型去掉「🆕首销」标签', '新机首销 +10 万～+16 万', '相同参数合并（📎）',
    '新品评价在预热区之前', '非影像项简写', '通用配置上提文首（含全系主摄标配 OIS）', '涉及回复只由官方（玩家）回复', '评价区只评论本轮新品',
    '评价结合现实与价位段，禁止跨价位吐槽', '新品评价覆盖性能向；对比友商必须体现性能（芯片／调度／散热／独显）；防摔／影像口碑／游戏调教三项不得反着写友商更强', '已删', '已删', '已删',
    '粉丝呼声不进预热区', '存储规格简写（5X+4.0）', '系列定位跟在大系列标题后', '充电取最大值写成功率值', '发布即上市', '预热区机型用大标题、评论用普通文字',
    '发布／上市日期永久保留', '文首通用参数已含项机型行不重复', '芯片百分比只用玩家给的数值', '机型间不空行、系列间只隔一行，评论紧凑列表', '无预热机型的系列不进预热区',
    '不写跨价位缺失吐槽', '（已并入规则 5）', '市场反馈只写近 6 周期内上市产品', '手机大系列排名写入全部手机文档顶部', '同系列内严格按等级低→高排列', '机型等级写入四个文档顶部',
    '会话尾部固定写当前／下轮日期与方向', '粉丝投稿每轮均新增；仅针对硬件（形态／配置／配件／产品线），不写系统 OTA／软件功能或已上线功能；预热机型与在售机型都要覆盖；不得三连催',
    '投稿须先核对已上市机型与已公布能力，违规剔除；须一并核对知联生态已发布配件清单；不得催要尚未发布的百分比', '已删（内容移入文首全系通用配置）', '已删（内容属机型／生态配件口径，不进规则）',
    '秘书评估不得臆测内部抢量', '投稿须写出核对到的机型清单', '形态类能力只属折叠屏与平板线', '已上市能力／已有覆盖配置不得作为诉求；再犯关停板块', '常用对照锚点只列外购芯片',
    '整代无在售／清库产品时该代标识整块删除', '所有评论主体发言前须核对已公布配置、价位段、定位与形态常识', '新发布芯片必须给芯片评价（以 870＝100% 为锚点，只用已给数值）；芯片评价只写对话，不进文档'
  ];

  var TIERS = ['Go', 'Lite', 'C', 'i', 'SE / E', 'FE', '标准', 'Plus', 'Prime', 'Max', 'Pro', 'Pro+', 'Pro Max', 'GT', 'RS', 'Elite', 'Master', 'Ultra'];

  // 系列定位提示（给创世与产品库用，可改）
  var SERIES_HINTS = ['数字', 'Note', 'Neo', 'Win', 'Q', 'Z', 'Find', 'Mix', 'X', 'Alpha', 'Y', 'Power', 'Play', 'Turbo', 'R', 'Ace', 'NE', 'M', 'V', 'K'];

  var CHANGELOG = [
    {
      ver: 'V0.0.1', date: '2027-01-02', cur: true,
      items: [
        '首个版本：测试合集新增《知未社区》——官方 × 粉丝社区的单机运营沙盒，空宇宙从零开局，默认沿用知未 / 知值 / 知优 / 知竞四品牌与等级体系，创世设置里都可改',
        '运营台：发布新机、预热（预热 / 超前预热 / 超超前预热）、降价（直降或 95 折）、停产清库四类官方动作；支持一次添加多个动作，按「结算并推进一周」统一生效',
        '周期与清库：每月 10 周；停产后清库到第 6 周期（含停产周）自动下架；每周销量滚动、新机三周首销标签、过期自动清理；口碑 / 热度 / 销量 / 排行榜只作读数，不设胜负',
        '本地文本引擎（保底，离线可用）：按机型真实参数生成整期战报——新品评价区（每台 24 条：18 条体验 + 6 条同价位对比友商）、官方口径与粉丝反响、预热区、近 6 周期市场反馈、友商动态 + 供应链、秘书评估、下轮粉丝投稿（附核对清单）、清库倒计时与下轮方向',
        '社区：逐期翻阅编年史，任意一期战报可导出 Markdown 原文；产品库：查看自己的产品线（在售 / 停产清库 / 已下架 / 预热中）',
        '资料库：收录《全系配置合并》中的 129 款知未系在售参考机型（四卷）、知芯 / 外购芯片锚点、友商库与知联配件；档案页收录永久规则 61 条与等级图',
        '关于页：作者、联系方式、更新日志；存档保存在浏览器本地（localStorage）'
      ]
    }
  ];

  root.ZW_ARCH = { LEVELS: LEVELS, CHIPS_BUY: CHIPS_BUY, CHIPS_SELF: CHIPS_SELF, COMPETITORS: COMPETITORS, RULES: RULES, TIERS: TIERS, SERIES_HINTS: SERIES_HINTS, CHANGELOG: CHANGELOG };
})(typeof window !== 'undefined' ? window : globalThis);
