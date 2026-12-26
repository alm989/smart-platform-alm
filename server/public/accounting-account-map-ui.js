/** Stage1: editable account map + autoSync toggle + audit list */
(function () {
  'use strict';
  if (window.__acctMapUi) return;
  window.__acctMapUi = true;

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
    return fetch(path, { method: method || 'GET', headers: headers, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
          return j;
        });
      });
  }

  function ensure() {
    if (document.getElementById('acctMapBox')) return;
    var host = document.querySelector('#p-dash') || document.querySelector('main');
    if (!host) return;
    var box = document.createElement('div');
    box.id = 'acctMapBox';
    box.style.cssText = 'margin:12px 0;padding:12px;border-radius:12px;border:1px solid #1e3a5f;background:#0b1220;color:#e2e8f0';
    box.innerHTML =
      '<div style="font-weight:800;color:#7dd3fc;margin-bottom:8px">۱) نقشه حساب ماژول‌ها + ۲) همگام خودکار + ۳) ممیزی</div>' +
      '<label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:13px">' +
      '<input type="checkbox" id="chkAutoSync"> همگام خودکار پس از ذخیره ماژول (فروش/بانک/...)</label>' +
      '<div id="acctMapFields" style="max-height:220px;overflow:auto;font-size:12px;display:grid;grid-template-columns:1fr 90px;gap:4px 8px"></div>' +
      '<div style="margin-top:8px">' +
      '<button type="button" id="btnMapLoad" style="margin:2px;padding:8px 12px;border:none;border-radius:8px;background:#334155;color:#fff;cursor:pointer">بارگذاری نقشه</button>' +
      '<button type="button" id="btnMapSave" style="margin:2px;padding:8px 12px;border:none;border-radius:8px;background:#0369a1;color:#fff;font-weight:700;cursor:pointer">ذخیره نقشه/تنظیمات</button>' +
      '<button type="button" id="btnSyncAudit" style="margin:2px;padding:8px 12px;border:none;border-radius:8px;background:#7c3aed;color:#fff;cursor:pointer">گزارش ممیزی همگام</button>' +
      '</div>' +
      '<pre id="acctMapAudit" style="margin-top:8px;font-size:11px;white-space:pre-wrap;color:#cbd5e1"></pre>';
    host.insertBefore(box, host.firstChild);

    document.getElementById('btnMapLoad').onclick = load;
    document.getElementById('btnMapSave').onclick = save;
    document.getElementById('btnSyncAudit').onclick = loadAudit;
  }

  function load() {
    ensure();
    if (!token()) return alert('وارد شوید');
    api('/api/accounting/account-map').then(function (r) {
      var map = r.map || {};
      var labels = r.labels || {};
      var settings = r.settings || {};
      document.getElementById('chkAutoSync').checked = !!settings.autoSync;
      var wrap = document.getElementById('acctMapFields');
      wrap.innerHTML = '';
      Object.keys(map).sort().forEach(function (k) {
        var lab = document.createElement('div');
        lab.textContent = (labels[k] || k);
        lab.style.color = '#94a3b8';
        var inp = document.createElement('input');
        inp.dataset.key = k;
        inp.value = map[k];
        inp.style.cssText = 'padding:4px 6px;border-radius:6px;border:1px solid #334155;background:#111827;color:#fff;width:80px';
        wrap.appendChild(lab);
        wrap.appendChild(inp);
      });
    }).catch(function (e) { alert(e.message || e); });
  }

  function save() {
    if (!token()) return alert('وارد شوید');
    var map = {};
    document.querySelectorAll('#acctMapFields input[data-key]').forEach(function (inp) {
      map[inp.dataset.key] = inp.value.trim();
    });
    var autoSync = document.getElementById('chkAutoSync').checked;
    Promise.all([
      api('/api/accounting/account-map', 'POST', { map: map }),
      api('/api/accounting/sync-settings', 'POST', {
        autoSync: autoSync,
        autoSyncModules: ['sales', 'bank', 'cashbox', 'purchase', 'payroll', 'warehouse']
      })
    ]).then(function () {
      alert('نقشه حساب و تنظیمات ذخیره شد');
    }).catch(function (e) { alert(e.message || e); });
  }

  function loadAudit() {
    if (!token()) return alert('وارد شوید');
    api('/api/accounting/sync-audit').then(function (r) {
      var lines = (r.items || []).slice(0, 15).map(function (a) {
        return (a.at || '').slice(0, 19) + ' | ' + (a.mode || '') + ' | by ' + (a.by || '') +
          ' | new ' + a.imported + ' skip ' + a.skipped + ' fail ' + a.failed;
      });
      document.getElementById('acctMapAudit').textContent = lines.join('\n') || 'خالی';
    }).catch(function (e) { alert(e.message || e); });
  }

  setInterval(ensure, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { ensure(); setTimeout(load, 400); });
  else { ensure(); setTimeout(load, 400); }
})();
