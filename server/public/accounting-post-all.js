/** Post all temp vouchers on server + refresh dashboard counts */
(function () {
  'use strict';
  if (window.__acctPostAllV1) return;
  window.__acctPostAllV1 = true;

  function token() {
    var keys = ['smart_suite_api_token', 'ss_token', 'suite_token', 'auth_token', 'jwt', 'token'];
    var stores = [];
    try { stores.push(sessionStorage); } catch (e) {}
    try { stores.push(localStorage); } catch (e) {}
    for (var s = 0; s < stores.length; s++) {
      for (var i = 0; i < keys.length; i++) {
        try {
          var t = stores[s].getItem(keys[i]);
          if (t && String(t).length > 10) return String(t).replace(/^Bearer\s+/i, '');
        } catch (e2) {}
      }
    }
    return '';
  }

  function api(path, method, body) {
    var headers = { 'Content-Type': 'application/json; charset=utf-8' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch(path, {
      method: method || 'GET',
      headers: headers,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function ensureBtn() {
    if (document.getElementById('btnPostAllServer')) return;
    var host = document.querySelector('#p-dash .card') || document.querySelector('.kpi') || document.querySelector('main');
    if (!host) return;
    var b = document.createElement('button');
    b.id = 'btnPostAllServer';
    b.type = 'button';
    b.textContent = 'قطعی‌سازی همه اسناد روی سرور';
    b.style.cssText = 'margin:8px 0;padding:10px 14px;border:none;border-radius:10px;background:#b45309;color:#fff;font-weight:800;cursor:pointer';
    b.onclick = function () {
      if (!token()) { alert('ابتدا وارد شوید'); return; }
      if (!confirm('همه اسناد موقتِ تراز روی سرور قطعی شوند؟')) return;
      b.disabled = true;
      b.textContent = 'در حال قطعی‌سازی...';
      api('/api/accounting/vouchers/post-all', 'POST', { confirm: true })
        .then(function (r) {
          alert('قطعی شد: ' + (r.posted || 0) + ' | رد شده: ' + (r.failed || 0) + ' | از قبل قطعی: ' + (r.skipped || 0));
          try { location.reload(); } catch (e) {}
        })
        .catch(function (e) {
          alert('خطا: ' + (e.message || e));
        })
        .then(function () {
          b.disabled = false;
          b.textContent = 'قطعی‌سازی همه اسناد روی سرور';
        });
    };
    if (host.classList && host.classList.contains('kpi')) host.parentNode.insertBefore(b, host.nextSibling);
    else host.insertBefore(b, host.firstChild);
  }

  setInterval(ensureBtn, 1200);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureBtn);
  else ensureBtn();
})();
