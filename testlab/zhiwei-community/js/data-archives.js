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

  // 行业事件卡（每周结算 15% 概率抽 1 张；每张 2~3 个应对选项，效果：sales=下周销量倍率，rep=口碑偏移，heat=热度偏移）
  var EVENTS = [
    { id: 'chip_up', title: '上游芯片涨价', tag: '供应链', body: '代工报价上涨约 8%，外购芯片成本压力上升，渠道开始在观望备货节奏。', options: [
      { id: 'a', label: '提前囤货锁价', effects: { sales: 1.0, rep: 0, heat: 3 }, result: '官方宣布提前锁定备货，本周供货稳定，社区评价稳妥。' },
      { id: 'b', label: '维持售价自行消化', effects: { sales: 1.0, rep: 2, heat: 1 }, result: '官方表示自行消化成本、暂不调价，口碑小幅加分。' },
      { id: 'c', label: '跟随涨价', effects: { sales: 0.94, rep: -3, heat: 4 }, result: '部分机型上调售价，讨论量上去了，口碑却受了伤。' }
    ] },
    { id: 'stock_short', title: '关键物料缺货', tag: '供应链', body: '上游关键物料交期拉长，热门机型出现缺货风险，渠道开始催货。', options: [
      { id: 'a', label: '优先保供高价位机型', effects: { sales: 0.96, rep: 0, heat: 2 }, result: '官方优先保供高价位机型，走量款短期承压。' },
      { id: 'b', label: '全系改为限量预约', effects: { sales: 0.92, rep: -1, heat: 5 }, result: '全系限量预约，抢购氛围拉满但部分用户抱怨买不到。' },
      { id: 'c', label: '加价寻找替代供应', effects: { sales: 1.02, rep: -1, heat: 0 }, result: '官方加价切换替代供应，供货保住，成本压力自己扛。' }
    ] },
    { id: 'teardown', title: '拆机博主质疑散热用料', tag: '舆论', body: '有拆机博主质疑新机散热用料缩水，视频播放量快速上升，评论区吵成一片。', options: [
      { id: 'a', label: '公开详细拆解回应', effects: { sales: 1.0, rep: 3, heat: 6 }, result: '官方公开详细拆解与热成像实测，回应被赞坦诚。' },
      { id: 'b', label: '低调不回应', effects: { sales: 0.97, rep: -3, heat: 2 }, result: '官方选择不回应，质疑视频持续发酵。' },
      { id: 'c', label: '请第三方机构复测', effects: { sales: 1.0, rep: 1, heat: 4 }, result: '第三方复测报告出炉，争议降温但仍有争论。' }
    ] },
    { id: 'subsidy', title: '平台百亿补贴', tag: '平台', body: '头部电商平台上线百亿补贴专区，多款手机降价参战，流量向补贴频道集中。', options: [
      { id: 'a', label: '主力机型报名参战', effects: { sales: 1.06, rep: -2, heat: 5 }, result: '主力机型上线补贴专区，销量冲高，但老用户对刚买就降颇有微词。' },
      { id: 'b', label: '观察一周再说', effects: { sales: 0.97, rep: 0, heat: 0 }, result: '官方选择观望，本周流量被补贴专区分走一部分。' },
      { id: 'c', label: '自建直播间补贴', effects: { sales: 1.03, rep: 1, heat: 3 }, result: '官方自建直播间发券，把流量留在自家阵地。' }
    ] },
    { id: 'rival_launch', title: '同价位友商开发布会', tag: '行业', body: '同价位友商召开新品发布会，舆论关注度很高，社区里都在对比参数。', options: [
      { id: 'a', label: '正面发参数对比', effects: { sales: 1.0, rep: 1, heat: 4 }, result: '官方发出一图流参数对比，讨论度被拉回自家阵地。' },
      { id: 'b', label: '发预热海报截流', effects: { sales: 1.02, rep: 0, heat: 3 }, result: '官方在同档期放出预热海报，分走了一部分关注。' },
      { id: 'c', label: '保持沉默', effects: { sales: 0.96, rep: 0, heat: -2 }, result: '官方没有跟声，本周声量被友商发布会压了一头。' }
    ] },
    { id: 'batch_defect', title: '批次屏幕瑕疵反馈', tag: '舆论', body: '有用户反馈某批次屏幕边缘出现轻微绿边，社区里陆续有人跟帖。', options: [
      { id: 'a', label: '主动召回并补偿', effects: { sales: 0.95, rep: 4, heat: 3 }, result: '官方主动召回涉事批次并赠送补偿，处理态度获认可。' },
      { id: 'b', label: '推送 OTA 优化', effects: { sales: 0.99, rep: 1, heat: 0 }, result: '官方推送 OTA 优化显示调校，反馈有所缓解。' },
      { id: 'c', label: '否认存在问题', effects: { sales: 0.93, rep: -5, heat: 4 }, result: '官方否认问题，争议升级，口碑明显受损。' }
    ] },
    { id: 'promo_heat', title: '电商节预热启动', tag: '平台', body: '平台开始预热年中大促，流量向品牌旗舰店集中，各家都在备货。', options: [
      { id: 'a', label: '加大站内投放', effects: { sales: 1.05, rep: 0, heat: 4 }, result: '官方追加站内投放，店铺访客明显上涨。' },
      { id: 'b', label: '发放店铺优惠券', effects: { sales: 1.04, rep: -1, heat: 3 }, result: '店铺券带动一波下单，也让部分用户选择继续等大促。' },
      { id: 'c', label: '不参与预热', effects: { sales: 0.98, rep: 0, heat: -1 }, result: '官方按兵不动，热度被同行抢走了一些。' }
    ] },
    { id: 'kol_ranking', title: '数码博主年度横评', tag: '舆论', body: '头部测评博主发布同档位横评预告，最终排名即将公布，各家粉丝都在拉票。', options: [
      { id: 'a', label: '主动送测并沟通', effects: { sales: 1.02, rep: 1, heat: 3 }, result: '官方主动送测，评测内容客观，排名表现不俗。' },
      { id: 'b', label: '不理会保持距离', effects: { sales: 0.98, rep: 0, heat: 0 }, result: '官方没有参与，横评里存在感偏低。' },
      { id: 'c', label: '组织粉丝投票打榜', effects: { sales: 1.04, rep: -1, heat: 5 }, result: '粉丝打榜冲上热搜，热度很高但被质疑刷票。' }
    ] },
    { id: 'chip_new', title: '上游发布新一代旗舰芯片', tag: '行业', body: '上游发布新一代旗舰芯片，性能提升明显，各家开始争抢首批产能。', options: [
      { id: 'a', label: '抢先宣布首批搭载', effects: { sales: 1.02, rep: 1, heat: 6 }, result: '官方抢先官宣首批搭载新芯片，社区一片期待。' },
      { id: 'b', label: '稳步评估后再定', effects: { sales: 1.0, rep: 0, heat: 1 }, result: '官方表示在评估新平台，节奏不急。' }
    ] },
    { id: 'memory_up', title: '存储颗粒涨价', tag: '供应链', body: '存储颗粒价格继续上涨，大内存版本毛利承压，渠道开始提前备货。', options: [
      { id: 'a', label: '大内存版小幅调价', effects: { sales: 0.96, rep: -2, heat: 1 }, result: '大内存版本价格小幅上调，部分用户表示再等等。' },
      { id: 'b', label: '提前备货稳住价格', effects: { sales: 1.0, rep: 1, heat: 1 }, result: '官方提前备货，主力版本价格保持稳定。' }
    ] },
    { id: 'fan_meetup', title: '粉丝自发组织见面会', tag: '社区', body: '社区里有人自发组织线下粉丝见面会，报名人数远超预期。', options: [
      { id: 'a', label: '官方赞助并派产品经理到场', effects: { sales: 1.0, rep: 3, heat: 5 }, result: '产品经理到场听取意见，粉丝直呼有诚意。' },
      { id: 'b', label: '提供周边抽奖', effects: { sales: 1.0, rep: 2, heat: 3 }, result: '官方送来一批周边做抽奖，现场气氛不错。' },
      { id: 'c', label: '不参与', effects: { sales: 0.99, rep: -2, heat: -1 }, result: '官方未参与，有粉丝觉得被冷落。' }
    ] },
    { id: 'price_war', title: '同价位集体降价潮', tag: '行业', body: '同价位友商集体开启降价潮，均价一周内下探约 5%，消费者开始持币观望。', options: [
      { id: 'a', label: '主力机型跟进让利', effects: { sales: 1.03, rep: -1, heat: 2 }, result: '官方以限时优惠跟进，销量稳住，但拉低了心理价位。' },
      { id: 'b', label: '稳住价格强调体验', effects: { sales: 0.96, rep: 2, heat: 0 }, result: '官方强调不做价格战，守住品牌调性，短期销量承压。' },
      { id: 'c', label: '只对老款清库存', effects: { sales: 1.0, rep: 0, heat: 1 }, result: '官方只对清库机型让利，主力价格保持不变。' }
    ] },
    { id: 'ota_bug', title: '更新后耗电变快', tag: '舆论', body: '系统更新后部分用户反馈续航变差，社区里开始出现吐槽帖。', options: [
      { id: 'a', label: '48 小时内推送修复包', effects: { sales: 1.0, rep: 2, heat: 2 }, result: '修复包快速推送，用户反馈耗电恢复正常。' },
      { id: 'b', label: '收集日志慢慢修', effects: { sales: 0.97, rep: -2, heat: 0 }, result: '官方在收集日志，吐槽帖还在增加。' }
    ] },
    { id: 'media_interview', title: '财经媒体约访', tag: '舆论', body: '有财经媒体想就“性价比路线还能走多远”做一期专访。', options: [
      { id: 'a', label: '接受专访聊研发投入', effects: { sales: 1.0, rep: 2, heat: 4 }, result: '专访上线后反响不错，品牌形象更立体了。' },
      { id: 'b', label: '婉拒采访', effects: { sales: 1.0, rep: 0, heat: 0 }, result: '官方婉拒了采访，没有激起水花。' }
    ] },
    { id: 'campus', title: '高校社团联合活动', tag: '社区', body: '多所高校社团希望联合举办校园体验活动，想邀请官方提供样机。', options: [
      { id: 'a', label: '赞助十城校园行', effects: { sales: 1.03, rep: 2, heat: 4 }, result: '校园行在十城落地，年轻用户讨论度提升。' },
      { id: 'b', label: '只寄样机给社团', effects: { sales: 1.0, rep: 1, heat: 1 }, result: '社团收到了样机，活动规模不大但反馈正面。' },
      { id: 'c', label: '不参与', effects: { sales: 1.0, rep: 0, heat: 0 }, result: '官方没有参与校园活动。' }
    ] },
    { id: 'holiday', title: '节假日线下客流回升', tag: '平台', body: '假期临近，线下渠道客流明显上升，门店开始要求追加陈列资源。', options: [
      { id: 'a', label: '加大线下门店陈列', effects: { sales: 1.05, rep: 1, heat: 2 }, result: '门店陈列升级，线下体验带动了一波转化。' },
      { id: 'b', label: '线上同价送赠品', effects: { sales: 1.04, rep: 0, heat: 2 }, result: '线上同价加赠品，下单转化不错。' },
      { id: 'c', label: '按兵不动', effects: { sales: 0.99, rep: 0, heat: 0 }, result: '官方没有跟进假期活动。' }
    ] }
  ];

  // 内置示例数据包（设置页一键导入；格式同 zhiwei-community-pack/1）
  var PACKS = [
    {
      id: 'p2027h2', label: '2027 下半年扩展包',
      pack: {
        schema: 'zhiwei-community-pack/1', name: '2027 下半年扩展包', version: '1.0', horizon: '27年7月第1周',
        competitors: [
          { name: '星驰 Note 15 Pro', price: 1799, chip: '天玑7400', pct: 96, tag: '中端走量' },
          { name: '岚图 K90', price: 2499, chip: '骁龙8s Gen4', pct: 196, tag: '性能' },
          { name: '青禾 Neo9', price: 2799, chip: '天玑9400e', pct: 221, tag: '性能' },
          { name: '北辰 15', price: 3799, chip: '骁龙8 Gen4', pct: 268, tag: '旗舰' },
          { name: '云栖 Find X9', price: 4999, chip: '天玑9500', pct: 294, tag: '影像旗舰' },
          { name: '远山 Magic8 Pro', price: 5999, chip: '骁龙8 Gen4', pct: 268, tag: '旗舰' }
        ],
        chipsBuy: [['骁龙8 Gen4', 268], ['天玑9500', 294], ['天玑9400e', 221]],
        chipsSelf: [['知芯O5', 446]],
        rules: ['2027 下半年起，同价位对比默认参考扩展包里的新友商', '每年下半年至少更新一代数字系列']
      }
    },
    {
      id: 'p2028', label: '2028 年度扩展包',
      pack: {
        schema: 'zhiwei-community-pack/1', name: '2028 年度扩展包', version: '1.0', horizon: '28年1月第1周',
        competitors: [
          { name: '长夜 Z8', price: 1399, chip: '骁龙7 Gen5', pct: 118, tag: '性价比' },
          { name: '星驰 Turbo 6', price: 1999, chip: '天玑8500', pct: 212, tag: '性能' },
          { name: '岚图 Ace 6', price: 2699, chip: '骁龙8s Gen5', pct: 232, tag: '性能' },
          { name: '青禾 GT8', price: 3199, chip: '天玑9500e', pct: 276, tag: '性能' },
          { name: '北辰 16', price: 4199, chip: '骁龙8 Gen5', pct: 312, tag: '旗舰' },
          { name: '云栖 Find X10', price: 5299, chip: '天玑9600', pct: 328, tag: '影像旗舰' },
          { name: '远山 Magic9', price: 6499, chip: '骁龙8 Gen5', pct: 312, tag: '旗舰' },
          { name: '极昼 Fold 4', price: 8999, chip: '骁龙8 Gen5', pct: 312, tag: '大折叠' }
        ],
        chipsBuy: [['骁龙8 Gen5', 312], ['骁龙8s Gen5', 232], ['天玑9600', 328]],
        chipsSelf: [['知芯O6', 498], ['知芯O5 Pro', 472]],
        rules: ['2028 年度，友商参考以年度扩展包为准', '折叠屏与平板线每年至少各更新一款']
      }
    }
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
      ver: 'V0.0.3', date: '2027-01-03', cur: true,
      items: [
        '行业事件卡：每周结算有 15% 概率抽 1 张事件卡（16 张事件池：芯片涨价 / 缺货 / 拆机质疑 / 平台补贴 / 降价潮 / 粉丝见面会等），每张带 2~3 个应对选项；选项会改变后续销量倍率、口碑与热度并写入战报，运营台与社区战报里都能直接回应，设置页可开关（默认开）',
        '营销与大促：发布新机可选发布会规模（线上 / 直播 / 线下），分别影响首销与热度；新增「促销活动」官方动作（全系或指定机型，轻 / 中 / 重三档力度，影响周销量、热度与口碑）；每年自动出现 618 大促周（6 月第 6 周）与双 11 大促周（11 月第 1 周），全系销量 ×1.15 并写入战报，运营台显示倒计时',
        '竞品对标助手：产品线每款机型可一键「竞品对标」，自动拉同价位 3~5 款友商做参数对比表，计算性价比分位与建议价位区间（偏低 / 合理 / 偏高）',
        '读数曲线与年度榜单：档案页新增累计销量 / 口碑 / 热度 / 排名的 SVG 折线；自动生成季度销量榜与年度奖项（年度畅销机、年度跳水王、年度性价比王、年度机海品牌），可导出 Markdown',
        '示例数据包与导出：设置页内置「2027 下半年扩展包」「2028 年度扩展包」两个示例数据包可一键导入；支持把当前自定义体系（品牌 / 等级 / 芯片 / 规则 / 数据包）导出成可分享的数据包',
        '粉丝社区互动：官方可对本期评价逐条「已阅 / 置顶 / 回复」；粉丝活跃度随互动增长并随周期自然回落，活跃度会改变粉丝反响的语气、并被写进秘书评估与读数',
        '友商三档难度：设置页可选温和 / 标准 / 残酷（竞争压力 0.5x / 1x / 1.5x，友商动作频率同步变化）；友商新机卡展示芯片、卖点与卡位',
        'AI 增强扩展：新增 AI 起名（发布弹窗一键起名）、官方回复代写（回复弹窗）、粉丝投稿代写（战报投稿区）；三个子功能可在设置里单独开关，未开启 / 未填 Key / 失败时回退本地生成',
        '本地引擎扩展：补齐发布会规模、促销、大促、事件、粉丝活跃度语气、投稿与回复等新场景文本，并加强对平板 / 折叠 / 高价旗舰 / 128GB / 低亮度 / 低刷等参数情况与空产品的兜底'
      ]
    },
    {
      ver: 'V0.0.2', date: '2027-01-02', cur: false,
      items: [
        'AI 增强（可选、自带免费 Key）：智谱 / 硅基流动 / Gemini / OpenRouter / Groq 或自定义 OpenAI 兼容接口；Key 只存本机浏览器，开启后结算完自动润色秘书评估、友商动态、粉丝反响并追加 AI 补评；支持测试连接与 AI 重新增强；关闭、超时、报错、跨域被拦或未填 Key 时自动回退本地文本；AI 结果写入存档并进入战报导出',
        '友商反制与竞争压力（带开关，默认开）：每周结算时友商按价位随机降价 / 促销 / 发新机；同价位性价比更强的友商压低对应机型周销量（每个约 -9%，最多 -45%；弱于你的对手 +4%，最多 +12%）；运营台「友商反制 · 待回应」可一键跟降或忽略；战报新增友商反制区块；关闭后不模拟任何友商动作与压力，可重置友商阵容',
        '数据包与 2027 后推进：导入 JSON 数据包（文件或粘贴）追加友商、外购 / 知芯芯片锚点与规则，并把友商参考终点从 2027年1月第1周 往后推到指定日期；带格式校验、按名称去重合并、导出模板与一键清空',
        '多存档：本地多槽位管理（新建、切换、重命名、导出 JSON、导入文件或粘贴、删除），旧版单存档自动迁移为第一个槽位；重置只清空当前槽位',
        '自定义体系面板：公司名、品牌（可增删改）、等级体系、芯片锚点、自定义知芯 / 外购芯片、自定义规则（追加到档案并作为 AI 口径参考）',
        '顶栏与底部导航新增「设置」入口，新增开关、存档行、友商反制卡片与规则来源标签等样式'
      ]
    },
    {
      ver: 'V0.0.1', date: '2027-01-02', cur: false,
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

  root.ZW_ARCH = { LEVELS: LEVELS, CHIPS_BUY: CHIPS_BUY, CHIPS_SELF: CHIPS_SELF, COMPETITORS: COMPETITORS, RULES: RULES, TIERS: TIERS, SERIES_HINTS: SERIES_HINTS, EVENTS: EVENTS, PACKS: PACKS, CHANGELOG: CHANGELOG };
})(typeof window !== 'undefined' ? window : globalThis);
