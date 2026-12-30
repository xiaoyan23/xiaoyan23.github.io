/* ============================================================
 * 赛事模拟器 · app.js —— 启动引导
 * ============================================================ */
(function () {
  function boot() {
    var m = location.search.match(/[?&]share=([0-9]{6})(?:&|$)/);
    if (m && typeof LiveShare !== 'undefined') {
      /* 只读共享观众：纯内存快照，不加载也不写入本机赛事库 */
      Store.setViewerSnapshot({ v: 1, rev: 0, tournaments: {}, order: [] });
      UI.init();
      LiveShare.viewerStart(m[1], function (snap) {
        Store.setViewerSnapshot(snap.db);
        if (!location.hash || location.hash === '#/') location.hash = '#/t/' + snap.tId;
        UI.render();
      }, function (st) {
        var el = document.getElementById('shareStatusTxt');
        if (el) el.textContent = st === 'offline' ? '房主已离线' : (st === 'reconnecting' ? '正在重连…' : '实时同步中');
      }).catch(function (err) {
        var a = document.getElementById('app');
        if (a) a.innerHTML = '<div class="wrap"><section class="panel"><h2>无法打开共享赛事</h2>' +
          '<p class="hint">' + String((err && err.message) || err) + '</p></section></div>';
      });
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
