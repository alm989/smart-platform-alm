/** Effects queue panel: clean UTF-8 labels + readable dates */
(function () {
  'use strict';
  if (window.__acctFxPanelV2) return;
  window.__acctFxPanelV2 = true;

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

  function clean(s) {
    return String(s == null ? '' : s)
      .replace(/\u00C2\u00B7/g, ' · ')
      .replace(/Â·/g, ' · ')
      .replace(/Ã·/g, ' · ')
      .replace(/\uFFFD/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function faNum(n) {
    try { return Math.round(Number(n) || 0).toLocaleString('en-US'); }
    catch (e) { return String(n); }
  }

  function sourceFa(src) {
    var m = {
      bank: 'بانک', cashbox: 'صندوق', sales: 'فروش', purchase: 'خرید',
      payroll: 'حقوق', warehouse: 'انبار', tax: 'مالیات', budget: 'بودجه',
      pettycash: 'تنخواه', tankhah: 'تنخواه', orchestrator: 'منشی'
    };
    src = String(src || '').toLowerCase();
    return m[src] || src || 'سایر';
  }

  function sideFa(side) {
    return String(side || '').toLowerCase() === 'credit' ? 'بستانکار' : 'بدهکار';
  }

  function dateLine(it) {
    var fa = clean(it.dateFa || it.date || '');
    var iso = it.at || it.createdAt || '';
    if (fa && fa.length >= 6 && fa.indexOf('Â') < 0) return fa;
    if (iso) {
      try {
        return new Date(iso).toLocaleDateString('fa-IR');
      } catch (e) {}
    }
    return '—';
  }

  function ensureBox() {
    var box = document.getElementById('fxPanelV2');
    if (box) return box;
    // prefer replace classic queue text area if found
    var host = document.getElementById('p-dash') || document.querySelector('main') || document.body;
    box = document.createElement('div');
    box.id = 'fxPanelV2';
    box.style.cssText = 'margin:12px 0;padding:12px;border-radius:12px;border:1px solid #1d4ed8;background:#0f172a;color:#e2e8f0;direction:rtl;font-family:Tahoma,sans-serif';
    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
      '<div style="font-weight:800;color:#93c5fd">آثار مالی در انتظار (نمایش اصلاح‌شده)</div>' +
      '<button type="button" id="btnFxV2Refresh" style="padding:6px 12px;border:none;border-radius:8px;background:#1d4ed8;color:#fff;cursor:pointer">بروزرسانی</button>' +
      '</div>' +
      '<div id="fxPanelV2Body" style="margin-top:10px;font-size:13px;line-height:1.7">در حال بارگذاری…</div>';
    host.insertBefore(box, host.firstChild);
    document.getElementById('btnFxV2Refresh').onclick = load;
    return box;
  }

  function render(items) {
    var el = document.getElementById('fxPanelV2Body');
    if (!el) return;
    items = (items || []).filter(function (x) {
      var st = String(x.status || 'pending').toLowerCase();
      return st === 'pending' || st === 'open' || !x.status;
    });
    if (!items.length) {
      el.innerHTML = '<div style="opacity:.8">اثر معلقی نیست.</div>';
      return;
    }
    var html = '';
    items.slice(0, 30).forEach(function (it) {
      var title = clean(it.desc || it.description || '') || ('عملیات ' + sourceFa(it.source));
      title = title.replace(/Â·/g, ' · ');
      var amount = faNum(it.amount);
      var side = sideFa(it.side);
      var src = sourceFa(it.source);
      var dt = dateLine(it);
      html +=
        '<div style="padding:10px;margin:8px 0;border-radius:10px;background:#111827;border:1px solid #334155">' +
        '<div style="font-weight:700">' + src + ' · ' + amount + ' (' + side + ')</div>' +
        '<div style="opacity:.9;margin-top:4px">' + title + '</div>' +
        '<div style="opacity:.75;margin-top:4px;font-size:12px">تاریخ: ' + dt + '</div>' +
        '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">' +
        '<button type="button" data-fx-ok="' + encodeURIComponent(it.id) + '" style="padding:6px 10px;border:none;border-radius:8px;background:#059669;color:#fff;cursor:pointer">تأیید + سند موقت</button>' +
        '<button type="button" data-fx-no="' + encodeURIComponent(it.id) + '" style="padding:6px 10px;border:none;border-radius:8px;background:#b91c1c;color:#fff;cursor:pointer">رد</button>' +
        '</div></div>';
    });
    el.innerHTML = html;
    el.querySelectorAll('[data-fx-ok]').forEach(function (btn) {
      btn.onclick = function () { act(decodeURIComponent(btn.getAttribute('data-fx-ok')), true); };
    });
    el.querySelectorAll('[data-fx-no]').forEach(function (btn) {
      btn.onclick = function () { act(decodeURIComponent(btn.getAttribute('data-fx-no')), false); };
    });
  }

  function act(id, ok) {
    if (!token()) return alert('وارد شوید');
    var path = ok ? ('/api/effects/' + encodeURIComponent(id) + '/confirm') : ('/api/effects/' + encodeURIComponent(id) + '/reject');
    // try confirm endpoints; fallback POST body
    api(path, 'POST', { confirm: ok }).catch(function () {
      return api('/api/effects/decision', 'POST', { id: id, approved: ok });
    }).then(function () {
      load();
    }).catch(function (e) {
      alert(e.message || e);
    });
  }

  function load() {
    ensureBox();
    var el = document.getElementById('fxPanelV2Body');
    if (!token()) {
      el.textContent = 'برای دیدن آثار وارد شوید';
      return;
    }
    el.textContent = '…';
    // repair then list
    api('/api/effects/repair', 'POST', {}).catch(function () { return {}; })
      .then(function () { return api('/api/effects?limit=100'); })
      .then(function (r) {
        render((r && (r.items || r.effects)) || []);
      })
      .catch(function (e) {
        el.textContent = e.message || String(e);
      });
  }

  setInterval(ensureBox, 2000);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else setTimeout(load, 400);
})();
