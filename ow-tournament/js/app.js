/* ============================================================
 * OW 赛事模拟器 · app.js —— 启动引导
 * ============================================================ */
(function () {
  function boot() {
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
