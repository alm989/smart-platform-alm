/**
 * کاشی وضعیت Orchestrator برای suite.html
 * <script src="suite-orch-tile.js"></script>
 */
(function () {
  'use strict';
  var TOKEN_KEY = 'orch_jwt_token';

  function token() {
    try {
      return localStorage.getItem(TOKEN_KEY) || localStorage.getItem('token') || '';
    } catch (_) {
      return '';
    }
  }

  function mount() {
    if (document.getElementById('suite-orch-tile')) return;
    var box = document.createElement('div');
    box.id = 'suite-orch-tile';
    box.style.cssText =
      'margin:12px;padding:12px 14px;border-radius:12px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-family:Tahoma,sans-serif;font-size:13px';
    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">' +
      '<strong style="color:#7dd3fc">منشی هوشمند / Orchestrator</strong>' +
      '<a href="orchestrator.html" style="color:#7dd3fc">باز کردن کنسول</a></div>' +
      '<div id="suite-orch-meta" style="margin-top:8px;color:#94a3b8">در حال بررسی…</div>';

    var host =
      document.querySelector('main') ||
      document.querySelector('.content') ||
      document.querySelector('#app') ||
      document.body;
    host.insertBefore(box, host.firstChild);

    var meta = document.getElementById('suite-orch-meta');
    var t = token();
    if (!t) {
      meta.textContent = 'برای وضعیت ایجنت‌ها ابتدا در orchestrator.html وارد شوید.';
      return;
    }
    fetch('/api/orchestrator/status', {
      headers: { Authorization: 'Bearer ' + t }
    })
      .then(function (r) {
        return r.json().then(function (j) {
          return { ok: r.ok, j: j };
        });
      })
      .then(function (x) {
        if (!x.ok) {
          meta.textContent = (x.j && x.j.error) || 'دسترسی وضعیت ممکن نیست';
          return;
        }
        var n = (x.j.agents && x.j.agents.length) || 0;
        meta.textContent =
          'ایجنت فعال: ' +
          n +
          ' | تأیید معلق: ' +
          (x.j.pendingConfirmations || 0) +
          (x.j.version ? ' | v' + x.j.version : '');
      })
      .catch(function () {
        meta.textContent = 'سرور در دسترس نیست';
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
