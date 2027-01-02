/* ============ 斗地主 · 复盘评分与导出（Review） ============
   逐手对比 AI 推荐，给出「优 / 可改进 / 失误」与综合评分，并支持文字导出与精简分享码。 */
var Review = (function () {
  'use strict';

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function idsKey(ids) { return (ids || []).slice().map(Number).sort(function (a, b) { return a - b; }).join(','); }
  function aiRef() { return (typeof AI !== 'undefined' && AI) ? AI : null; }
  function round100(x) { return Math.max(0, Math.min(100, Math.round(x))); }

  function evaluate(replay) {
    if (!replay || !replay.initial) return { score: 0, playScore: 0, bidScore: 0, bombScore: 100, steps: [], summary: '没有可分析的复盘记录' };
    var steps = replay.steps || [];
    var before = replay.initial;
    var out = [], playScores = [], bidScores = [], bombPenalty = 0;
    var good = 0, ok = 0, bad = 0;
    for (var i = 0; i < steps.length; i++) {
      var step = steps[i];
      var g = before;
      var seat = Number(step.seat);
      var grade = 'ok', comment = '', advice = '';
      var kind = step.kind;
      var ai = aiRef();
      try {
        if (kind === 'bid' && ai && ai.chooseBid) {
          var bestBid = String(ai.chooseBid(g, seat));
          var act = String(step.act);
          if (bestBid === act) { grade = 'good'; comment = '叫分判断与推荐一致'; }
          else if (act === 'pass' && (bestBid === 'pass' || Number(bestBid) <= Number(g.bid && g.bid.highest || 0))) { grade = 'good'; comment = '不叫 / 不抢合理'; }
          else { grade = 'ok'; comment = '叫分偏激进或偏保守'; advice = '推荐：' + bidText(bestBid); }
          bidScores.push(grade === 'good' ? 100 : (grade === 'ok' ? 75 : 55));
        } else if (kind === 'play' && ai && ai.genMoves) {
          var moves = ai.hintList ? ai.hintList(g, seat) : [];
          var chosen = idsKey(step.ids);
          var pos = -1;
          for (var k = 0; k < moves.length; k++) {
            if (idsKey(moves[k].cards.map(function (c) { return c.id; })) === chosen) { pos = k; break; }
          }
          var finishes = step.snap && step.snap.phase === 'over' && step.snap.winner === seat;
          var best = moves[0];
          if (finishes) { grade = 'good'; comment = '一手走完，直接获胜'; }
          else if (pos === 0) { grade = 'good'; comment = '与推荐出牌一致'; }
          else if (pos > 0 && pos <= 2) { grade = 'ok'; comment = '可行，但还有更优选择'; advice = best ? ('推荐：' + (best.interp ? (typeof Engine !== 'undefined' ? Engine.playDesc(best.interp) : '') : '') + '（' + cardsText(best.cards) + '）') : ''; }
          else if (pos > 2) { grade = 'ok'; comment = '能走，但拆牌 / 消耗偏大'; advice = best ? ('更优：' + cardsText(best.cards)) : ''; }
          else { grade = 'ok'; comment = '不在常见推荐范围内'; if (best) advice = '推荐：' + cardsText(best.cards); }
          if (step.multAfter > step.multBefore && step.multAfter >= step.multBefore * 2) {
            var bombUsed = /炸弹|王炸|重炸/.test(step.desc || step.text || '');
            if (bombUsed && pos > 0) bombPenalty += 12;
          }
          playScores.push(grade === 'good' ? 100 : (grade === 'ok' ? 78 : 55));
        } else if (kind === 'pass' && ai && ai.choosePlay) {
          var want = ai.choosePlay(g, seat);
          if (!want) { grade = 'good'; comment = '没有能压过的牌，选择不要正确'; }
          else { grade = 'ok'; comment = '手里有能压的牌，可以选择不要等待更好时机'; advice = '可出：' + cardsText(want.cards); }
          playScores.push(grade === 'good' ? 100 : 80);
        } else {
          grade = 'ok'; comment = '记录已保留';
        }
      } catch (e) { grade = 'ok'; comment = '该手暂无法评估'; }
      if (grade === 'good') good++; else if (grade === 'ok') ok++; else bad++;
      out.push({
        index: i + 1, kind: kind, seat: seat, text: step.text || '', grade: grade,
        gradeText: grade === 'good' ? '优' : (grade === 'ok' ? '可改进' : '失误'),
        comment: comment, advice: advice
      });
      if (step.snap) before = step.snap;
    }
    var playAvg = playScores.length ? playScores.reduce(function (a, b) { return a + b; }, 0) / playScores.length : 82;
    var bidAvg = bidScores.length ? bidScores.reduce(function (a, b) { return a + b; }, 0) / bidScores.length : 85;
    var playScore = round100(playAvg);
    var bidScore = round100(bidAvg);
    var bombScore = round100(100 - bombPenalty);
    var total = round100(playScore * 0.62 + bidScore * 0.16 + bombScore * 0.22 - bad * 8);
    var summary = '共 ' + steps.length + ' 手：优 ' + good + ' · 可改进 ' + ok + ' · 失误 ' + bad;
    return { score: total, playScore: playScore, bidScore: bidScore, bombScore: bombScore, steps: out, good: good, ok: ok, bad: bad, summary: summary };
  }
  function bidText(a) {
    if (a === 'pass') return '不叫 / 不抢';
    if (a === 'call') return '叫地主';
    if (a === 'rob') return '抢地主';
    if (a === '1' || a === '2' || a === '3') return '叫 ' + a + ' 分';
    return a;
  }
  function cardsText(cards) {
    var E = (typeof Engine !== 'undefined') ? Engine : null;
    return (cards || []).map(function (c) { return E ? E.cardLabel(c) : String(c.r); }).join(' ');
  }

  function exportText(replay, analysis) {
    if (!replay || !replay.initial) return '';
    analysis = analysis || evaluate(replay);
    var init = replay.initial || {};
    var names = init.names || [];
    var lines = [];
    lines.push('斗地主对局复盘记录');
    lines.push('时间：' + (init.ts ? new Date(init.ts).toLocaleString('zh-CN') : '未知'));
    lines.push('模式：' + (init.endgame ? ('残局 · ' + (init.endgame.name || '')) : (init.mode === 'hotseat' ? '同屏作战' : (init.mode === 'online' ? '联机对战' : '人机对战'))) + ' · ' + (init.rule === 'ting' ? '听用模式' : '标准模式') + (init.count ? (' · ' + init.count + ' 人') : ''));
    lines.push('玩家：' + names.join(' / '));
    lines.push('结果：' + resultLine(replay));
    lines.push('复盘评分：' + analysis.score + '（出牌 ' + analysis.playScore + ' · 叫分 ' + analysis.bidScore + ' · 炸弹 ' + analysis.bombScore + '）');
    lines.push(analysis.summary);
    lines.push('');
    lines.push('逐手记录：');
    lines.push('0. 开局发牌');
    for (var i = 0; i < analysis.steps.length; i++) {
      var s = analysis.steps[i];
      lines.push((i + 1) + '. [' + s.gradeText + '] ' + (s.text || '') + (s.comment ? ('  —— ' + s.comment) : '') + (s.advice ? ('；' + s.advice) : ''));
    }
    return lines.join('\n');
  }
  function resultLine(replay) {
    var steps = replay.steps || [];
    var last = steps.length ? steps[steps.length - 1].snap : replay.initial;
    if (!last) return '';
    if (last.phase !== 'over') return '未结束';
    var E = (typeof Engine !== 'undefined') ? Engine : null;
    if (last.endgame) return last.winner === 0 ? '你通关了' : '电脑先出完';
    if (last.match && last.match.format === '2v2') return (E ? E.teamLabel(last, last.winTeam) : '队伍') + ' 胜';
    return last.winSide === 'landlord' ? '地主胜' : '农民胜';
  }

  /* 精简复盘分享码：只包含摘要与逐手文字，不含完整手牌，体积小适合聊天发送 */
  function shareCode(replay, analysis) {
    analysis = analysis || evaluate(replay);
    var init = (replay && replay.initial) || {};
    var pack = {
      v: 1, t: init.ts || 0, n: init.names || [], r: resultLine(replay),
      sc: analysis.score, sm: analysis.summary,
      st: (replay.steps || []).map(function (s, i) {
        var a = analysis.steps[i] || {};
        return [a.gradeText || '', s.text || '', a.comment || '', a.advice || ''];
      })
    };
    try {
      var bs = unescape(encodeURIComponent(JSON.stringify(pack)));
      return 'DZRP1.' + btoa(bs).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) { return ''; }
  }

  return { evaluate: evaluate, exportText: exportText, shareCode: shareCode, resultLine: resultLine };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Review;
