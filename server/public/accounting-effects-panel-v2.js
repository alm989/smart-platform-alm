/** Effects queue panel v2.2
 * - Only one panel (force-remove #sfFxPanel legacy)
 * - Confirm = PATCH status + local TEMP voucher + open form
 * - Reject = PATCH rejected
 */
(function () {
  'use strict';
  if (window.__acctFxPanelV2) return;
  window.__acctFxPanelV2 = true;

  var ACCT_KEY = 'smart_mod_accounting_v2';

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

  function todayJ() {
    try {
      if (window.SmartCore && SmartCore.date && SmartCore.date.todayJ) return SmartCore.date.todayJ();
    } catch (e) {}
    try {
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(new Date());
    } catch (e2) {
      var n = new Date();
      return n.getFullYear() + '/' + String(n.getMonth() + 1).padStart(2, '0') + '/' + String(n.getDate()).padStart(2, '0');
    }
  }

  function loadAcctDb() {
    try {
      var raw = localStorage.getItem(ACCT_KEY);
      if (!raw) return { version: 3, stores: { voucher: [], code: [] }, audit: [] };
      var db = JSON.parse(raw);
      if (!db.stores) db.stores = {};
      if (!Array.isArray(db.stores.voucher)) db.stores.voucher = [];
      if (!Array.isArray(db.stores.code)) db.stores.code = [];
      return db;
    } catch (e) {
      return { version: 3, stores: { voucher: [], code: [] }, audit: [] };
    }
  }

  function saveAcctDb(db) {
    db.updatedAt = new Date().toISOString();
    localStorage.setItem(ACCT_KEY, JSON.stringify(db));
    try {
      if (window.SmartCore && SmartCore.api && typeof SmartCore.api.syncState === 'function') {
        SmartCore.api.syncState();
      }
    } catch (e) {}
  }

  function nextNo(db) {
    var max = 0;
    (db.stores.voucher || []).forEach(function (v) {
      if (v && !v.deleted) {
        var n = parseInt(String(v['شماره'] || v.no || '0').replace(/\D/g, ''), 10);
        if (n > max) max = n;
      }
    });
    return max + 1;
  }

  function persistTempVoucher(fx) {
    var amt = Number(fx.amount) || 0;
    if (!amt) return null;
    var isDebit = String(fx.side || 'debit').toLowerCase() !== 'credit';
    var db = loadAcctDb();
    db.stores.voucher = (db.stores.voucher || []).filter(function (v) {
      return !(v && v.effectId === fx.id && !v.deleted);
    });
    var no = nextNo(db);
    var date = fx.date || fx.dateFa || todayJ();
    var desc = (fx.desc || fx.description || 'اثر مالی') +
      ' · منبع: ' + (fx.source || '') +
      (fx.sourceId ? ' #' + fx.sourceId : '') +
      ' [' + fx.id + ']';
    var lines = [
      {
        code: 'TEMP',
        desc: (fx.accountHint || sourceFa(fx.source) || 'حساب') + ' — ' + (fx.desc || ''),
        debit: isDebit ? amt : 0,
        credit: isDebit ? 0 : amt
      },
      {
        code: 'TEMP',
        desc: 'طرف مقابل (تکمیل کد)',
        debit: isDebit ? 0 : amt,
        credit: isDebit ? amt : 0
      }
    ];
    var typeMap = { cashbox: 'صندوق', bank: 'بانک', tankhah: 'تنخواه', pettycash: 'تنخواه' };
    var rec = {
      id: 'fxv_' + (fx.id || Date.now().toString(36)),
      at: new Date().toISOString(),
      by: 'effect-auto',
      deleted: false,
      effectId: fx.id,
      engineSynced: false,
      'شماره': String(no),
      'تاریخ': date,
      'نوع': typeMap[String(fx.source || '').toLowerCase()] || 'عمومی',
      'وضعیت': 'موقت',
      'شرح': desc,
      'بدهکار': String(amt),
      'بستانکار': String(amt),
      'کد حساب': 'TEMP، TEMP',
      'ردیف‌ها': lines,
      'ردیه‌ها': lines,
      lines: lines,
      status: 'temp'
    };
    db.stores.voucher.unshift(rec);
    saveAcctDb(db);
    console.log('[effect→temp-voucher]', rec.id, no);
    return rec;
  }

  function openVoucherPanel() {
    var b = document.querySelector('[data-panel="p-voucher"]') ||
      document.querySelector('[data-panel="voucher"]') ||
      Array.prototype.find.call(document.querySelectorAll('button,a'), function (el) {
        return /ثبت|سند/.test(el.textContent || '');
      });
    if (b) b.click();
    var p = document.getElementById('p-voucher');
    if (p) {
      document.querySelectorAll('.panel').forEach(function (x) { x.classList.remove('on'); });
      p.classList.add('on');
    }
  }

  function fillFormFromEffect(fx, rec) {
    openVoucherPanel();
    setTimeout(function () {
      try {
        var amt = Number(fx.amount) || 0;
        var isDebit = String(fx.side || 'debit').toLowerCase() !== 'credit';
        var vNo = document.getElementById('vNo');
        if (vNo && rec) vNo.value = String(rec['شماره'] || '');
        var vDate = document.getElementById('vDate');
        if (vDate) vDate.value = fx.date || fx.dateFa || todayJ();
        var vStatus = document.getElementById('vStatus');
        if (vStatus) vStatus.value = 'موقت';
        var vDesc = document.getElementById('vDesc');
        if (vDesc) vDesc.value = (rec && rec['شرح']) || fx.desc || '';
        var body = document.getElementById('vBody');
        if (body) {
          body.innerHTML = '';
          function addLine(code, desc, debit, credit) {
            var n = body.querySelectorAll('tr').length + 1;
            var tr = document.createElement('tr');
            tr.innerHTML =
              '<td style="text-align:center;color:#94a3b8;padding:6px">' + n + '</td>' +
              '<td><input class="vl-code" list="codeList" value="' + code + '"></td>' +
              '<td><input class="vl-desc" value="' + String(desc || '').replace(/"/g, '&quot;') + '"></td>' +
              '<td><input class="vl-debit" inputmode="decimal" value="' + (debit || '') + '"></td>' +
              '<td><input class="vl-credit" inputmode="decimal" value="' + (credit || '') + '"></td>' +
              '<td><button type="button" class="btn btn-b vl-del" style="padding:4px 8px">×</button></td>';
            body.appendChild(tr);
            var del = tr.querySelector('.vl-del');
            if (del) del.onclick = function () { tr.remove(); };
          }
          addLine('TEMP', (fx.accountHint || sourceFa(fx.source) || 'حساب') + ' — ' + (fx.desc || ''), isDebit ? amt : 0, isDebit ? 0 : amt);
          addLine('TEMP', 'طرف مقابل (تکمیل کد)', isDebit ? 0 : amt, isDebit ? amt : 0);
        }
        try { if (typeof calcVoucherBal === 'function') calcVoucherBal(); } catch (e2) {}
        try { if (typeof renderDash === 'function') renderDash(); } catch (e3) {}
        try { if (window.SmartCore && SmartCore.toast) SmartCore.toast('سند موقت ذخیره شد — شماره ' + (rec && rec['شماره'])); } catch (e4) {}
        alert('سند موقت شماره ' + (rec && rec['شماره'] || '?') + ' ساخته شد.\nکدهای TEMP را با حساب واقعی عوض کنید و ذخیره/قطعی کنید.');
      } catch (err) { console.warn(err); }
    }, 350);
  }

  /** Kill legacy panel completely */
  function killLegacy() {
    try {
      var leg = document.getElementById('sfFxPanel');
      if (leg) {
        leg.style.display = 'none';
        leg.setAttribute('data-fx-legacy-hidden', '1');
        if (leg.parentNode) leg.parentNode.removeChild(leg);
      }
      // prevent re-creation by old script
      var fake = document.createElement('div');
      fake.id = 'sfFxPanel';
      fake.style.display = 'none';
      fake.setAttribute('data-fx-stub', '1');
      document.body.appendChild(fake);
    } catch (e) {}
  }

  function ensureBox() {
    killLegacy();
    var box = document.getElementById('fxPanelV2');
    if (box) return box;
    var host = document.getElementById('p-dash') || document.querySelector('.main') || document.querySelector('main') || document.body;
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
      var amount = faNum(it.amount);
      var side = sideFa(it.side);
      var src = sourceFa(it.source);
      var dt = dateLine(it);
      var payload = encodeURIComponent(JSON.stringify({
        id: it.id, source: it.source, sourceId: it.sourceId, date: it.date || it.dateFa,
        amount: it.amount, side: it.side, accountHint: it.accountHint, desc: it.desc || it.description
      }));
      html +=
        '<div style="padding:10px;margin:8px 0;border-radius:10px;background:#111827;border:1px solid #334155" data-fx-json="' + payload + '">' +
        '<div style="font-weight:700">' + src + ' · ' + amount + ' (' + side + ')</div>' +
        '<div style="opacity:.9;margin-top:4px">' + title + '</div>' +
        '<div style="opacity:.75;margin-top:4px;font-size:12px">تاریخ: ' + dt + '</div>' +
        '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">' +
        '<button type="button" data-fx-ok="1" style="padding:6px 10px;border:none;border-radius:8px;background:#059669;color:#fff;cursor:pointer">تأیید + سند موقت</button>' +
        '<button type="button" data-fx-no="1" style="padding:6px 10px;border:none;border-radius:8px;background:#b91c1c;color:#fff;cursor:pointer">رد</button>' +
        '</div></div>';
    });
    el.innerHTML = html;
    el.querySelectorAll('[data-fx-ok]').forEach(function (btn) {
      btn.onclick = function () {
        var card = btn.closest('[data-fx-json]');
        var fx = null;
        try { fx = JSON.parse(decodeURIComponent(card.getAttribute('data-fx-json'))); } catch (e) {}
        act(fx, true);
      };
    });
    el.querySelectorAll('[data-fx-no]').forEach(function (btn) {
      btn.onclick = function () {
        var card = btn.closest('[data-fx-json]');
        var fx = null;
        try { fx = JSON.parse(decodeURIComponent(card.getAttribute('data-fx-json'))); } catch (e) {}
        act(fx, false);
      };
    });
  }

  function act(fx, ok) {
    if (!fx || !fx.id) return alert('شناسه اثر نامعتبر');
    if (!token()) return alert('وارد شوید');
    var bodyEl = document.getElementById('fxPanelV2Body');
    if (bodyEl) bodyEl.style.opacity = '0.6';

    var status = ok ? 'posted' : 'rejected';
    var payload = { status: status };
    var rec = null;

    if (ok) {
      rec = persistTempVoucher(fx);
      if (rec) payload.voucherRef = 'temp:' + rec.id;
    }

    api('/api/effects/' + encodeURIComponent(fx.id), 'PATCH', payload)
      .then(function () {
        if (bodyEl) bodyEl.style.opacity = '1';
        if (ok && rec) fillFormFromEffect(fx, rec);
        load();
        try { if (typeof renderDash === 'function') renderDash(); } catch (e) {}
      })
      .catch(function (e) {
        if (bodyEl) bodyEl.style.opacity = '1';
        // even if API fails, local voucher may exist
        if (ok && rec) {
          fillFormFromEffect(fx, rec);
          alert('سند محلی ساخته شد، ولی وضعیت سرور به‌روز نشد: ' + (e.message || e));
        } else {
          alert((e && e.message) || String(e) || 'خطا در عملیات');
        }
        load();
      });
  }

  function load() {
    ensureBox();
    killLegacy();
    var el = document.getElementById('fxPanelV2Body');
    if (!token()) {
      el.textContent = 'برای دیدن آثار وارد شوید';
      return;
    }
    el.textContent = '…';
    api('/api/effects/repair', 'POST', {}).catch(function () { return {}; })
      .then(function () { return api('/api/effects?status=pending&limit=100'); })
      .then(function (r) {
        render((r && (r.items || r.effects)) || []);
        killLegacy();
      })
      .catch(function () {
        return api('/api/effects?limit=100').then(function (r) {
          render((r && (r.items || r.effects)) || []);
          killLegacy();
        }).catch(function (e2) {
          el.textContent = e2.message || String(e2);
        });
      });
  }

  // keep killing legacy that tries to reappear
  setInterval(function () { killLegacy(); ensureBox(); }, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else setTimeout(load, 500);
})();
