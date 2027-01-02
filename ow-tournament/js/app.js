/* ============================================================
 * 赛事模拟器 · app.js —— 启动引导
 * ============================================================ */
(function () {
  function boot() {
    var m = location.search.match(/[?&]share=([0-9]{6})(?:&|$)/);
    if (m && typeof LiveShare !== 'undefined') {
      /* 只读共享 / 协作录分：纯内存快照，不加载也不写入本机赛事库 */
      var recM = location.search.match(/[?&]rec=([0-9]{6})(?:&|$)/);
      var isRec = !!(recM && LiveShare.recorderStart);
      Store.setViewerSnapshot({ v: 1, rev: 0, tournaments: {}, order: [] }, { recorder: isRec });
      UI.init();
      var onSnap = function (snap) {
        Store.setViewerSnapshot(snap.db, { recorder: isRec });
        if (!location.hash || location.hash === '#/') location.hash = '#/t/' + snap.tId;
        UI.render();
      };
      var onStatus = function (st) {
        var el = document.getElementById('shareStatusTxt');
        if (el) el.textContent = st === 'offline' ? '房主已离线' : (st === 'reconnecting' ? '正在重连…' : '实时同步中');
      };
      var onFail = function (err) {
        var a = document.getElementById('app');
        if (a) a.innerHTML = '<div class="wrap"><section class="panel"><h2>无法打开共享赛事</h2>' +
          '<p class="hint">' + String((err && err.message) || err) + '</p></section></div>';
      };
      if (isRec) {
        LiveShare.recorderStart(m[1], recM[1], '', onSnap, onStatus, function (ev) {
          if (ev && ev.off) UI.toast && UI.toast('房主已关闭协作录分', false);
        }).catch(onFail);
      } else {
        LiveShare.viewerStart(m[1], onSnap, onStatus).catch(onFail);
      }
      return;
    }
    Store.load();
    UI.init();
    // 多开同步：其他窗口写入后自动刷新
    Store.initSync(function () { UI.render(); });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
