/* 知未社区 · AI 增强（可选，自带免费 Key；纯浏览器直连 OpenAI 兼容接口，失败自动回退本地文本）
   配置单独存 localStorage（zw_community_ai_v1），不进存档；Key 只保存在本机浏览器里。 */
(function (root) {
  var KEY = 'zw_community_ai_v1';
  var PRESETS = [
    { id: 'zhipu', name: '智谱 BigModel', base: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', model: 'glm-4-flash', note: '有免费 Flash 档；如遇跨域被拦，换 SiliconFlow / OpenRouter / Gemini' },
    { id: 'siliconflow', name: '硅基流动 SiliconFlow', base: 'https://api.siliconflow.cn/v1/chat/completions', model: 'Qwen/Qwen2.5-7B-Instruct', note: '注册送额度、部分小模型免费；模型名可手改成带 free 的型号' },
    { id: 'gemini', name: 'Google Gemini（OpenAI 兼容）', base: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: 'gemini-2.0-flash-lite', note: '在 Google AI Studio 领 Key；浏览器直连一般可用' },
    { id: 'openrouter', name: 'OpenRouter', base: 'https://openrouter.ai/api/v1/chat/completions', model: 'deepseek/deepseek-chat-v3-0324:free', note: '带 :free 后缀的模型免费，有速率限制' },
    { id: 'groq', name: 'Groq', base: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.1-8b-instant', note: '免费额度，出字快' },
    { id: 'custom', name: '自定义（OpenAI 兼容）', base: '', model: '', note: '填任意兼容 /chat/completions 的地址与模型名' }
  ];

  function defaults() { return { enabled: false, preset: 'zhipu', base: PRESETS[0].base, model: PRESETS[0].model, key: '', timeoutMs: 25000, sub: { names: true, submissions: true, replies: true } }; }
  function presetOf(id) { for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i]; return PRESETS[0]; }
  function presetName(id) { return presetOf(id).name; }
  function normSub(s) { return { names: !(s && s.names === false), submissions: !(s && s.submissions === false), replies: !(s && s.replies === false) }; }
  function load() {
    try {
      var s = JSON.parse(root.localStorage.getItem(KEY) || 'null');
      if (s && typeof s === 'object') {
        var d = defaults();
        return { enabled: !!s.enabled, preset: s.preset || d.preset, base: String(s.base || d.base), model: String(s.model || d.model), key: String(s.key || ''), timeoutMs: Number(s.timeoutMs) || d.timeoutMs, sub: normSub(s.sub) };
      }
    } catch (e) { }
    return defaults();
  }
  function subOn(cfg, k) { return !(cfg && cfg.sub && cfg.sub[k] === false); }
  function save(cfg) { try { root.localStorage.setItem(KEY, JSON.stringify(cfg)); return true; } catch (e) { return false; } }
  function isReady(cfg) { return !!(cfg && cfg.enabled && cfg.base && cfg.model && cfg.key); }
  function maskKey(k) { k = String(k || ''); if (k.length <= 8) return k ? '••••' : ''; return k.slice(0, 4) + '••••' + k.slice(-4); }

  // ---------- 事实与提示词 ----------
  function factsOf(state, rep) {
    var E = root.ZW_ENGINE;
    var models = (state && state.models) || [];
    function findM(name) { for (var i = 0; i < models.length; i++) if (models[i].name === name) return models[i]; return null; }
    var launched = (rep.reviews || []).map(function (rv) {
      var m = findM(rv.name) || {};
      return {
        名称: rv.name, 等级: m.level || rv.level || '', 品牌: m.brand || '', 系列: m.series || '', 起售价: m.price || 0,
        芯片: (E ? E.chipShort(m.chip) : (m.chip || '')) + (m.chipPct != null ? '（' + m.chipPct + '%）' : ''),
        电池mAh: m.battery, 快充W: m.chargeW, 无线W: m.wirelessW || 0,
        屏幕: (m.screenSize || '') + '寸 ' + (m.screenMat || '') + ' ' + (m.resolution || '') + ' ' + (m.refresh || '') + 'Hz 峰值' + (m.peakNit || '') + 'nit',
        主摄: (m.mainMP || '') + 'MP', 长焦: m.tele || '无', 重量g: m.weight, 防护: m.ip, 起步存储GB: m.storageStart, 备注: m.note || ''
      };
    });
    var onSale = models.filter(function (m) { return m.status === 'on_sale'; }).slice(0, 14).map(function (m) {
      return { 名称: m.name, 起售价: m.price, 芯片: (E ? E.chipShort(m.chip) : m.chip) + (m.chipPct != null ? ' ' + m.chipPct + '%' : ''), 周销万台: m.weekSales || 0, 累计万台: m.cumulative || 0 };
    });
    var w = (state && state.world) || {};
    return {
      公司: w.company || '',
      品牌: (w.brands || []).map(function (b) { return b.name; }),
      本期: rep.label,
      官方动作: (rep.actions || []).map(function (a) { return a.title + '：' + a.official; }),
      本周新发布: launched,
      在售机型: onSale,
      友商反制动作: (rep.rivalMoves || []).map(function (m) { return m.text; }),
      行业事件: rep.event ? { 标题: rep.event.title, 标签: rep.event.tag, 内容: rep.event.body, 官方回应: rep.event.chosen ? rep.event.chosen.label + '：' + rep.event.chosen.result : '未回应' } : null,
      促销活动: (rep.promos || []).map(function (p) { return p.modelName + ' · ' + p.name + '档（周销 ×' + p.mult + '）'; }),
      大促档期: rep.season ? rep.season.name : '',
      粉丝活跃度: rep.fansActivity != null ? rep.fansActivity : null,
      清库中: (rep.clearance || []).map(function (c) { return c.name + '（' + c.dueLabel + ' 到期，还剩 ' + c.left + ' 周）'; }),
      读数: rep.stats ? { 在售: rep.stats.onSale, 累计销量万台: rep.stats.totalWan, 口碑: rep.stats.rep, 热度: rep.stats.heat, 性价比排名: rep.stats.rank ? rep.stats.rank + '/' + rep.stats.rankTotal : '' } : null,
      已超出友商参考终点: !!rep.isHorizon
    };
  }

  var SYSTEM = [
    '你是《知未社区》的社区写作助手。知未社区是一个「品牌官方 × 粉丝社区」的运营沙盒：玩家扮演官方，每周发布新机、预热、调价、停产清库，结算后生成一期社区战报。',
    '你的任务：根据给定期刊事实，写出比本地模板更鲜活的社区文字。规则：',
    '1. 只依据给定事实，不编造未出现的机型、参数、价格或销量数字；不要跨价位吐槽；不要替官方做决定。',
    '2. 口吻像真实中文数码社区（酷安 / 贴吧 / 微博数码圈）：具体、有细节、允许不同立场和轻微吐槽，但不夸张、不用 Emoji、不写营销套话、不写“作为 AI”。',
    '3. 只输出一个 JSON 对象，不要 Markdown 代码块，不要任何解释文字。结构如下：',
    '{"secretary":["3~5条给官方运营的短建议，每条30~60字，具体到机型/价位/节奏"],"rivals":["2~3条友商动态或行业消息，每条30~60字，基于给定友商或在售价位泛化"],"reviews":{"<新发布机型名>":[{"handle":"社区昵称","text":"35~70字短评，结合该机真实参数与价位"}]},"reactions":[{"title":"粉丝反响小标题","items":[{"handle":"昵称","text":"一句话反应"}]}]}',
    'reviews：每台新发布机型 4 条，handle 不重复，其中可含 1 条对比同价位友商的评价；本周没有新发布机型就给空对象 {}。reactions：2 组，每组 2~3 条。'
  ].join('\n');

  function buildMessages(state, rep) {
    return [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: '本期事实（JSON）：\n' + JSON.stringify(factsOf(state, rep), null, 1) }
    ];
  }

  // ---------- 解析与清洗 ----------
  function cleanStr(s, max) {
    return String(s == null ? '' : s)
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu, '')
      .replace(/^[#>*\-\s]+/, '')
      .replace(/^@/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max || 160);
  }
  function parseResult(raw) {
    var text = String(raw == null ? '' : raw).trim();
    if (/^```/.test(text)) text = text.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
    var s = text.indexOf('{'), e = text.lastIndexOf('}');
    if (s < 0 || e <= s) throw new Error('AI 返回内容不是 JSON');
    var obj;
    try { obj = JSON.parse(text.slice(s, e + 1)); } catch (err) { throw new Error('AI 返回的 JSON 解析失败'); }
    if (!obj || typeof obj !== 'object') throw new Error('AI 返回格式不对');
    var out = { secretary: [], rivals: [], reviews: {}, reactions: [] };
    if (Array.isArray(obj.secretary)) {
      obj.secretary.forEach(function (x) { var t = cleanStr(x, 160); if (t && out.secretary.indexOf(t) < 0 && out.secretary.length < 6) out.secretary.push(t); });
    }
    if (Array.isArray(obj.rivals)) {
      obj.rivals.forEach(function (x) { var t = cleanStr(x, 160); if (t && out.rivals.indexOf(t) < 0 && out.rivals.length < 4) out.rivals.push(t); });
    }
    if (obj.reviews && typeof obj.reviews === 'object' && !Array.isArray(obj.reviews)) {
      Object.keys(obj.reviews).slice(0, 8).forEach(function (name) {
        var arr = obj.reviews[name];
        if (!Array.isArray(arr)) return;
        var seen = {}, items = [];
        arr.forEach(function (it) {
          if (!it) return;
          var h = cleanStr(it.handle != null ? it.handle : it.user, 18) || '社区网友';
          var t = cleanStr(it.text != null ? it.text : it, 180);
          if (!t) return;
          if (seen[h]) h = h + '_' + (items.length + 1);
          seen[h] = 1;
          if (items.length < 6) items.push({ handle: h, text: t });
        });
        if (items.length) out.reviews[String(name).trim()] = items;
      });
    }
    if (Array.isArray(obj.reactions)) {
      obj.reactions.slice(0, 3).forEach(function (g) {
        if (!g || !Array.isArray(g.items)) return;
        var items = [];
        g.items.slice(0, 4).forEach(function (it) {
          if (!it) return;
          var t = cleanStr(it.text, 120); if (!t) return;
          items.push({ handle: cleanStr(it.handle, 18) || '社区网友', text: t });
        });
        if (items.length) out.reactions.push({ title: cleanStr(g.title, 30) || '粉丝反响', items: items });
      });
    }
    if (!out.secretary.length && !out.rivals.length && !Object.keys(out.reviews).length && !out.reactions.length) throw new Error('AI 返回字段为空');
    return out;
  }

  // ---------- 请求 ----------
  function parseMaybeJson(t) { try { return JSON.parse(t); } catch (e) { return null; } }
  function request(cfg, messages, maxTokens) {
    var f = root.fetch || (typeof fetch === 'function' ? fetch : null);
    if (!f) return Promise.reject(new Error('当前环境不支持 fetch'));
    if (!cfg || !cfg.base || !cfg.model || !cfg.key) return Promise.reject(new Error('AI 配置不完整（需要接口地址、模型名与 Key）'));
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var to = Math.max(5000, Number(cfg.timeoutMs) || 25000);
    var timer = setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) { } } }, to);
    return Promise.resolve()
      .then(function () {
        return f(cfg.base, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
          body: JSON.stringify({ model: cfg.model, messages: messages, temperature: 0.7, max_tokens: Number(maxTokens) || 1500, stream: false }),
          signal: ctl ? ctl.signal : undefined
        });
      })
      .then(function (res) {
        clearTimeout(timer);
        return res.text().then(function (t) {
          var j = parseMaybeJson(t);
          if (!res.ok) {
            var msg = (j && j.error && (j.error.message || j.error)) || (j && j.message) || t.slice(0, 120) || ('HTTP ' + res.status);
            throw new Error('接口报错 HTTP ' + res.status + '：' + String(msg).slice(0, 140));
          }
          if (!j) throw new Error('接口返回的不是 JSON');
          var c = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
          if (Array.isArray(c)) c = c.map(function (p) { return p && p.text ? p.text : ''; }).join('');
          if (typeof c !== 'string' || !c.trim()) throw new Error('接口返回内容为空');
          return c;
        });
      })
      .catch(function (err) {
        clearTimeout(timer);
        if (err && err.name === 'AbortError') throw new Error('AI 请求超时，已回退本地文本');
        if (err && /Failed to fetch|NetworkError|Load failed/i.test(String(err.message || err))) throw new Error('网络或跨域被拦截，已回退本地文本');
        throw err;
      });
  }

  function enhance(state, rep, cfg) {
    if (!isReady(cfg)) return Promise.reject(new Error('AI 未开启或缺少 Key'));
    return request(cfg, buildMessages(state, rep)).then(function (content) {
      var r = parseResult(content);
      r.model = cfg.model;
      r.provider = presetName(cfg.preset);
      r.at = Date.now();
      return r;
    });
  }

  // ---------- 扩展子功能：起名 / 官方回复代写 / 粉丝投稿代写（未开启或失败时回退本地生成器） ----------
  function parseNames(raw) {
    var text = String(raw == null ? '' : raw).trim().replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
    var arr = null, s = text.indexOf('{'), e = text.lastIndexOf('}');
    if (s >= 0 && e > s) { var o = parseMaybeJson(text.slice(s, e + 1)); if (o && Array.isArray(o.names)) arr = o.names; }
    if (!arr) { var i = text.indexOf('['), j = text.lastIndexOf(']'); if (i >= 0 && j > i) { var a = parseMaybeJson(text.slice(i, j + 1)); if (Array.isArray(a)) arr = a; } }
    if (!arr) arr = text.split(/\r?\n/);
    var out = [];
    arr.forEach(function (x) {
      var t = cleanStr(typeof x === 'string' ? x : (x && (x.name || x.text)) || '', 24);
      if (t && out.indexOf(t) < 0 && out.length < 6) out.push(t);
    });
    return out;
  }
  function parseReply(raw) {
    var t = String(raw == null ? '' : raw).trim().replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
    var s = t.indexOf('{'), e = t.lastIndexOf('}');
    if (s >= 0 && e > s) { var o = parseMaybeJson(t.slice(s, e + 1)); if (o && o.reply) t = String(o.reply); }
    return cleanStr(t.replace(/^["“”「」]+|["“”「」]+$/g, ''), 220);
  }
  function parseSubmissions(raw) {
    var text = String(raw == null ? '' : raw).trim().replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
    var s = text.indexOf('{'), e = text.lastIndexOf('}');
    if (s < 0 || e <= s) throw new Error('AI 返回的投稿不是 JSON');
    var o; try { o = JSON.parse(text.slice(s, e + 1)); } catch (err) { throw new Error('AI 返回的投稿 JSON 解析失败'); }
    var arr = Array.isArray(o) ? o : (o.submissions || o.items || []);
    if (!Array.isArray(arr) || !arr.length) throw new Error('AI 返回的投稿为空');
    var out = [];
    arr.slice(0, 5).forEach(function (it) {
      if (!it) return;
      var h = cleanStr(it.handle != null ? it.handle : it.user, 18) || '社区网友';
      var t = cleanStr(it.text, 180);
      if (!t) return;
      var ck = [];
      if (Array.isArray(it.checklist)) it.checklist.slice(0, 3).forEach(function (c) { var x = cleanStr(c, 90); if (x) ck.push(x); });
      if (!ck.length) ck.push('由 AI 依据本期事实生成，已过滤敏感与 Emoji');
      out.push({ handle: h, text: t, checklist: ck });
    });
    if (!out.length) throw new Error('AI 返回的投稿为空');
    return out;
  }

  function suggestNames(cfg, opts) {
    opts = opts || {};
    var T = root.ZW_TEXT;
    function local() { return { local: true, items: T.suggestNames(opts) }; }
    if (!subOn(cfg, 'names') || !isReady(cfg)) return Promise.resolve(local());
    var sys = '你是手机品牌起名助手。只输出 JSON：{"names":["机型名1","机型名2",...]}，给 5 个候选机型名。要求：符合中文数码圈命名习惯，简洁有力、不重复、不玩谐音梗，每个 20 字以内，不要品牌之外的解释。';
    var user = '品牌：' + (opts.brand || '知未') + '；系列：' + (opts.series || '（未填，可自拟）') + '；等级：' + (opts.level || '未定') + '；形态：' + (opts.kind === 'tablet' ? '平板' : '手机') + '；预计起售价：' + (opts.price || 1999) + ' 元。';
    return request(cfg, [{ role: 'system', content: sys }, { role: 'user', content: user }], 600).then(function (content) {
      var items = parseNames(content);
      if (!items.length) throw new Error('AI 没有返回可用名字');
      return { local: false, items: items };
    }).catch(function (err) { var r = local(); r.err = String((err && err.message) || err); return r; });
  }

  function genReply(cfg, info) {
    info = info || {};
    var T = root.ZW_TEXT;
    function local() { return { local: true, text: T.localReply(info.comment, info.handle, info.modelName) }; }
    if (!subOn(cfg, 'replies') || !isReady(cfg)) return Promise.resolve(local());
    var sys = '你是手机品牌官方社区运营。根据粉丝评论写一条官方回复：25~70 字，真诚克制、不油腻、不夸大，不编造未公布的新功能或价格，不用 Emoji，不写“作为 AI”。只输出 JSON：{"reply":"回复正文"}。';
    var user = '机型：' + (info.modelName || '未指定') + '\n粉丝 @' + (info.handle || '社区网友') + ' 评论：' + (info.comment || '') + (info.price ? ('\n当前起售价：' + info.price + ' 元') : '');
    return request(cfg, [{ role: 'system', content: sys }, { role: 'user', content: user }], 500).then(function (content) {
      var t = parseReply(content);
      if (!t) throw new Error('AI 没有返回可用回复');
      return { local: false, text: t };
    }).catch(function (err) { var r = local(); r.err = String((err && err.message) || err); return r; });
  }

  function genSubmissions(cfg, state, rep, variant) {
    var T = root.ZW_TEXT;
    function local() { return { local: true, items: T.localSubmissions(state, rep, variant || 0) }; }
    if (!subOn(cfg, 'submissions') || !isReady(cfg)) return Promise.resolve(local());
    var sys = '你是《知未社区》的粉丝投稿生成器。根据本期事实写 3 条下期粉丝投稿：每条含 handle（社区昵称）与 text（40~80 字，针对预热机型、在售机型或近期事件提一个合理问题，不能催未公布项、不能编造参数），不用 Emoji。只输出 JSON：{"submissions":[{"handle":"昵称","text":"投稿内容"},{"handle":"...","text":"..."},{"handle":"...","text":"..."}]}';
    return request(cfg, [{ role: 'system', content: sys }, { role: 'user', content: '本期事实（JSON）：\n' + JSON.stringify(factsOf(state, rep)) }], 900).then(function (content) {
      var items = parseSubmissions(content);
      return { local: false, items: items };
    }).catch(function (err) { var r = local(); r.err = String((err && err.message) || err); return r; });
  }

  root.ZW_AI = {
    PRESETS: PRESETS, defaults: defaults, load: load, save: save, presetOf: presetOf, presetName: presetName,
    isReady: isReady, maskKey: maskKey, normSub: normSub, subOn: subOn, factsOf: factsOf, buildMessages: buildMessages, parseResult: parseResult, request: request, enhance: enhance,
    parseNames: parseNames, parseReply: parseReply, parseSubmissions: parseSubmissions,
    suggestNames: suggestNames, genReply: genReply, genSubmissions: genSubmissions
  };
})(typeof window !== 'undefined' ? window : globalThis);
