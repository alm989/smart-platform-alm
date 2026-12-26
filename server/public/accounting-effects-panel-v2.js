/** Effects queue panel v2.1: single panel + correct PATCH confirm + hide legacy UI */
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
      try { return new Date(iso).toLocaleDateString('fa-IR'); } catch (e) {}
    }
    return '—';
  }

  /** Hide the old/legacy pending-effects cards so only this panel remains */
  function hideLegacyPanels() {
    try {
      var nodes = document.querySelectorAll('div, section, article');
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (!el || el.id === 'fxPanelV2' || (el.closest && el.closest('#fxPanelV2'))) continue;
        var txt = (el.textContent || '').replace(/\s+/g, ' ');
        // only target cards that look like the old queue, not the whole page
        if (txt.indexOf('آثار مالی در انتظار') < 0) continue;
        if (txt.indexOf('تأیید') < 0 && txt.indexOf('تایید') < 0 && txt.indexOf('سند موقت') < 0) continue;
        // avoid hiding very large containers
        if ((el.children && el.children.length > 12) || txt.length > 1200) continue;
        el.style.display = 'none';
        el.setAttribute('data-fx-legacy-hidden', '1');
      }
    } catch (e) {}
  }

  function ensureBox() {
    hideLegacyPanels();
    var box = document.getElementById('fxPanelV2');
    if (box) return box;
    var host = document.getElementById('p-dash') || document.querySelector('main') || document.body;
    box = document.createElement('div');
    box.id = 'fxPanelV2';
    box.style.cssText = 'margin:12px 0;padding:12px;border-radius:12px;border:1px solid #1d4ed8;background:#0f172a;color:#e2e8f0;direction:rtl;font-family:Tahoma,sans-serif';
    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
      '<div style="font-weight:800;color:#93c5fd">آثار مالی در انتظار</div>' +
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
      var id = encodeURIComponent(it.id || '');
      html +=
        '<div style="padding:10px;margin:8px 0;border-radius:10px;background:#111827;border:1px solid #334155">' +
        '<div style="font-weight:700">' + src + ' · ' + amount + ' (' + side + ')</div>' +
        '<div style="opacity:.9;margin-top:4px">' + title + '</div>' +
        '<div style="opacity:.75;margin-top:4px;font-size:12px">تاریخ: ' + dt + '</div>' +
        '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">' +
        '<button type="button" data-fx-ok="' + id + '" style="padding:6px 10px;border:none;border-radius:8px;background:#059669;color:#fff;cursor:pointer">تأیید + سند موقت</button>' +
        '<button type="button" data-fx-no="' + id + '" style="padding:6px 10px;border:none;border-radius:8px;background:#b91c1c;color:#fff;cursor:pointer">رد</button>' +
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
    if (!id) return alert('شناسه اثر نامعتبر');
    if (!token()) return alert('وارد شوید');
    var btnMsg = ok ? 'در حال تأیید…' : 'در حال رد…';
    var bodyEl = document.getElementById('fxPanelV2Body');
    if (bodyEl) bodyEl.style.opacity = '0.6';

    // Correct API: PATCH /api/effects/{id} with status posted|rejected
    var status = ok ? 'posted' : 'rejected';
    var p = api('/api/effects/' + encodeURIComponent(id), 'PATCH', { status: status });

    // Optional: on approve, also try import-effects so a temp voucher is created
    if (ok) {
      p = p.then(function (res) {
        return api('/api/accounting/import-effects', 'POST', { items: [{ id: id }] })
          .catch(function () { return res; })
          .then(function () { return res; });
      });
    }

    p.then(function () {
      if (bodyEl) bodyEl.style.opacity = '1';
      load();
    }).catch(function (e) {
      if (bodyEl) bodyEl.style.opacity = '1';
      alert((e && e.message) || String(e) || 'خطا در عملیات');
    });
  }

  function load() {
    ensureBox();
    hideLegacyPanels();
    var el = document.getElementById('fxPanelV2Body');
    if (!token()) {
      el.textContent = 'برای دیدن آثار وارد شوید';
      return;
    }
    el.textContent = '…';
    api('/api/effects/repair', 'POST', {}).catch(function () { return {}; })
      .then(function () { return api('/api/effects?status=pending&limit=100'); })
      .then(function (r) {
        var items = (r && (r.items || r.effects)) || [];
        // if status filter empty on older servers, client-filter again
        render(items);
        hideLegacyPanels();
      })
      .catch(function (e) {
        // fallback without status query
        return api('/api/effects?limit=100').then(function (r) {
          render((r && (r.items || r.effects)) || []);
          hideLegacyPanels();
        }).catch(function (e2) {
          el.textContent = e2.message || String(e2);
        });
      });
  }

  setInterval(function () { hideLegacyPanels(); ensureBox(); }, 2500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else setTimeout(load, 400);
})();
