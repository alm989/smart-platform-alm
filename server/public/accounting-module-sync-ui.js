/** UI: full module sync -> accounting */
(function () {
  'use strict';
  if (window.__acctModSyncUiV2) return;
  window.__acctModSyncUiV2 = true;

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

  function formatStats(st) {
    st = st || {};
    var order = [
      'sales', 'customers', 'purchase', 'payroll', 'bank', 'cashbox', 'pettycash',
      'warehouse', 'fixedassets', 'production', 'tax', 'budget',
      'contracts', 'projects', 'fleet', 'audit'
    ];
    var labels = {
      sales: 'فروش', customers: 'مشتریان', purchase: 'خرید', payroll: 'حقوق',
      bank: 'بانک', cashbox: 'صندوق', pettycash: 'تنخواه', warehouse: 'انبار',
      fixedassets: 'دارایی‌ثابت', production: 'تولید', tax: 'مالیات', budget: 'بودجه',
      contracts: 'قرارداد', projects: 'پروژه', fleet: 'ناوگان', audit: 'حسابرسی'
    };
    return order.map(function (k) {
      return labels[k] + ':' + (st[k] || 0);
    }).join(' | ');
  }

  function ensure() {
    var box = document.getElementById('modSyncBox');
    if (box && box.getAttribute('data-v') === '2') return;
    if (box) box.parentNode.removeChild(box);

    var host = document.querySelector('#p-dash .card') || document.querySelector('#p-dash') || document.querySelector('main');
    if (!host) return;

    box = document.createElement('div');
    box.id = 'modSyncBox';
    box.setAttribute('data-v', '2');
    box.style.cssText = 'margin:12px 0;padding:12px;border-radius:12px;border:1px solid #334155;background:#111827;color:#e5e7eb';
    box.innerHTML =
      '<div style="font-weight:800;margin-bottom:6px;color:#93c5fd">اتصال کامل ماژول‌ها به حسابداری</div>' +
      '<div style="font-size:12px;color:#94a3b8;margin-bottom:8px">فروش، خرید، حقوق، بانک، صندوق، تنخواه، انبار، دارایی‌ثابت، تولید، مالیات، بودجه، قرارداد، پروژه، ناوگان</div>' +
      '<div id="modSyncPreview" style="font-size:11px;line-height:1.6;margin-bottom:8px;color:#cbd5e1">—</div>' +
      '<button type="button" id="btnModSyncPreview" style="margin:2px;padding:8px 12px;border:none;border-radius:8px;background:#334155;color:#fff;cursor:pointer">پیش‌نمایش</button>' +
      '<button type="button" id="btnModSyncAcct" style="margin:2px;padding:8px 12px;border:none;border-radius:8px;background:#059669;color:#fff;font-weight:800;cursor:pointer">همگام‌سازی و صدور سند</button>';

    host.insertBefore(box, host.firstChild);

    document.getElementById('btnModSyncPreview').onclick = function () {
      if (!token()) return alert('وارد شوید');
      api('/api/accounting/sync-modules/preview', 'GET')
        .then(function (r) {
          document.getElementById('modSyncPreview').textContent =
            'کل اثرها: ' + (r.effectCount || 0) + '\n' + formatStats(r.stats);
        })
        .catch(function (e) { alert(e.message || e); });
    };

    document.getElementById('btnModSyncAcct').onclick = function () {
      if (!token()) return alert('وارد شوید');
      if (!confirm('صدور اسناد از همه ماژول‌های متصل؟ (تکراری رد می‌شود)')) return;
      var btn = document.getElementById('btnModSyncAcct');
      btn.disabled = true;
      api('/api/accounting/sync-modules', 'POST', { confirm: true })
        .then(function (r) {
          alert((r.message || 'OK') + '\nimported=' + r.imported + ' skipped=' + r.skipped + ' failed=' + r.failed);
          try { location.reload(); } catch (e) {}
        })
        .catch(function (e) { alert(e.message || e); })
        .then(function () { btn.disabled = false; });
    };
  }

  setInterval(ensure, 1200);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensure);
  else ensure();
})();
