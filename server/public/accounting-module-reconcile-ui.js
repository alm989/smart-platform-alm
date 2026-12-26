/** UI: module vs GL reconcile */
(function () {
  'use strict';
  if (window.__acctModReconUi) return;
  window.__acctModReconUi = true;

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

  function api(path) {
    var headers = { 'Content-Type': 'application/json; charset=utf-8' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch(path, { headers: headers }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function fa(n) {
    try { return Number(n || 0).toLocaleString('en-US'); } catch (e) { return String(n); }
  }

  function ensure() {
    if (document.getElementById('modReconBox')) return;
    var host = document.getElementById('modSyncBox') || document.querySelector('#p-dash') || document.querySelector('main');
    if (!host) return;
    var box = document.createElement('div');
    box.id = 'modReconBox';
    box.style.cssText = 'margin:12px 0;padding:12px;border-radius:12px;border:1px solid #3f3f46;background:#18181b;color:#e4e4e7';
    box.innerHTML =
      '<div style="font-weight:800;color:#fde68a;margin-bottom:6px">تطبیق ماژول ↔ دفتر کل</div>' +
      '<div id="modReconBody" style="font-size:12px;line-height:1.7">—</div>' +
      '<button type="button" id="btnModRecon" style="margin-top:8px;padding:8px 12px;border:none;border-radius:8px;background:#a16207;color:#fff;font-weight:700;cursor:pointer">بروزرسانی تطبیق</button>';
    if (host.id === 'modSyncBox') host.parentNode.insertBefore(box, host.nextSibling);
    else host.insertBefore(box, host.firstChild);

    document.getElementById('btnModRecon').onclick = load;
  }

  function load() {
    ensure();
    var el = document.getElementById('modReconBody');
    if (!token()) { el.textContent = 'وارد شوید'; return; }
    el.textContent = '…';
    api('/api/accounting/module-reconcile').then(function (r) {
      var lines = [];
      (r.rows || []).forEach(function (row) {
        if (row.diff == null) {
          lines.push(row.title + ': ' + fa(row.module) + ' (' + (row.note || '') + ')');
        } else {
          var mark = row.status === 'ok' ? 'OK' : 'DIFF';
          lines.push(mark + ' | ' + row.title + ' | ماژول ' + fa(row.module) + ' | دفتر ' + fa(row.gl) + ' | اختلاف ' + fa(row.diff));
        }
      });
      var g = r.gl || {};
      lines.push('--- GL ---');
      lines.push('1101 صندوق ' + fa(g.cash1101) + ' | 1102 بانک ' + fa(g.bank1102) + ' | 1103 تنخواه ' + fa(g.petty1103));
      lines.push('1201 دریافتنی ' + fa(g.ar1201) + ' | 1301 موجودی ' + fa(g.inv1301) + ' | 1501 دارایی ' + fa(g.fa1501));
      lines.push('4101 درآمد ' + fa(g.revenue4101) + ' | 5101 بهای‌تمام‌شده ' + fa(g.cogs5101) + ' | 5102 حقوق ' + fa(g.salary5102));
      el.textContent = lines.join('\n');
    }).catch(function (e) {
      el.textContent = e.message || String(e);
    });
  }

  setInterval(ensure, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else setTimeout(load, 600);
})();
