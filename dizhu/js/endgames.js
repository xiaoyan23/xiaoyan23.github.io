/* ============ 斗地主 · 残局挑战关卡 ============
   每关为固定手牌的 2 人残局（玩家坐 0 号位先出，电脑坐 1 号位）。
   par = 目标最少出手次数（玩家出牌的次数，不含「不要」）；通关按出手数与用时评级。
   牌面用点数表示：3~15（2=15），16=小王，17=大王；每个点数最多 4 张（大小王各 1 张）。
*/
var Endgames = (function () {
  'use strict';

  var DEFS = [
    {
      id: 'eg1', name: '双王收官', par: 2, ai: 'normal',
      desc: '你手里有王炸和一对 2，电脑拿着两对 A、K。用最少的出手次数直接走完。',
      hands: [[17, 16, 15, 15], [14, 14, 13, 13]]
    },
    {
      id: 'eg2', name: '顺子清台', par: 1, ai: 'normal',
      desc: '一手顺子就能走完？看清牌面，别把顺子拆散了。',
      hands: [[9, 8, 7, 6, 5, 4, 3], [15, 15, 14, 14, 13]]
    },
    {
      id: 'eg3', name: '三带一对', par: 2, ai: 'normal',
      desc: '三个 9 带上一对 8，剩下的单牌怎么走？',
      hands: [[9, 9, 9, 8, 8, 4], [15, 15, 14]]
    },
    {
      id: 'eg4', name: '炸弹开路', par: 2, ai: 'normal',
      desc: '四个 10 是炸弹，炸完只剩一张小牌。注意电脑手里有对子。',
      hands: [[10, 10, 10, 10, 3], [15, 15, 14, 14]]
    },
    {
      id: 'eg5', name: '飞机冲刺', par: 1, ai: 'normal',
      desc: '两组连续的三张组成飞机，再带上两对，可以十张牌一次走完。',
      hands: [[8, 8, 8, 7, 7, 7, 5, 5, 3, 3], [15, 15, 14, 14, 13]]
    },
    {
      id: 'eg6', name: '留王压阵', par: 5, ai: 'hard',
      desc: '先用小牌试探，把王留到最后收尾；小心电脑的 2 和 A。',
      hands: [[17, 16, 14, 14, 9, 8], [15, 15, 13, 13, 12]]
    }
  ];

  function rankPool() {
    var pool = {}, id = 0, r, s;
    for (r = 3; r <= 15; r++) {
      pool[r] = [];
      for (s = 0; s < 4; s++) pool[r].push({ id: id++, r: r, s: s });
    }
    pool[16] = [{ id: id++, r: 16, s: 4 }];
    pool[17] = [{ id: id++, r: 17, s: 4 }];
    return pool;
  }
  function sortHand(a) { return a.slice().sort(function (x, y) { return (x.r - y.r) || (x.s - y.s); }); }

  function build(id) {
    var def = null;
    for (var i = 0; i < DEFS.length; i++) if (DEFS[i].id === id) def = DEFS[i];
    if (!def) return null;
    var pool = rankPool();
    function take(rank) {
      var r = Number(rank);
      if (!pool[r] || !pool[r].length) throw new Error('残局牌面重复：' + def.id + ' ' + r);
      return pool[r].shift();
    }
    var hands = [sortHand(def.hands[0].map(take)), sortHand(def.hands[1].map(take))];
    return {
      id: def.id, name: def.name, desc: def.desc, par: def.par, ai: def.ai || 'normal',
      hands: hands
    };
  }
  function get(id) {
    for (var i = 0; i < DEFS.length; i++) if (DEFS[i].id === id) return DEFS[i];
    return null;
  }
  function nextOf(id) {
    for (var i = 0; i < DEFS.length; i++) if (DEFS[i].id === id) return DEFS[(i + 1) % DEFS.length].id;
    return DEFS[0].id;
  }
  function all() { return DEFS.slice(); }

  return { all: all, get: get, build: build, nextOf: nextOf };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Endgames;
