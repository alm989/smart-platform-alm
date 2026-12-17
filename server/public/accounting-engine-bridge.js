/**
 * Bridge: keep classic accounting.html menus/UI,
 * dual-write vouchers to /api/accounting and pull server truth into local DB.
 * Include AFTER core.js + server-bridge.js
 */
(function () {
  'use strict';
  if (window.__acctEngineBridge) return;
  window.__acctEngineBridge = true;

  var KEY = 'smart_mod_accounting_v2';
  var TOKEN_KEYS = ['smart_suite_api_token', 'ss_token'];

  function token() {
    for (var i = 0; i < TOKEN_KEYS.length; i++) {
      try {
        var t = sessionStorage.getItem(TOKEN_KEYS[i]);
        if (t) return t;
      } catch (e) {}
    }
    try {
      if (window.SmartSuiteBridge && SmartSuiteBridge.getToken) return SmartSuiteBridge.getToken() || '';
    } catch (e2) {}
    return '';
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json; charset=utf-8' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch(path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)) : undefined
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function loadLocal() {
    try {
      var db = JSON.parse(localStorage.getItem(KEY) || '{}');
      if (!db.stores) db.stores = {};
      if (!Array.isArray(db.stores.voucher)) db.stores.voucher = [];
      if (!Array.isArray(db.stores.code)) db.stores.code = [];
      return db;
    } catch (e) {
      return { version: 3, stores: { voucher: [], code: [] } };
    }
  }

  function saveLocal(db) {
    try {
      db.updatedAt = new Date().toISOString();
      localStorage.setItem(KEY, JSON.stringify(db));
      return true;
    } catch (e) {
      return false;
    }
  }

  function mapEngineVoucher(v) {
    return {
      id: v.id,
      at: v.at || v.date || new Date().toISOString(),
      by: v.by || 'server',
      deleted: false,
      'شماره': v.number || '',
      'تاریخ': v.dateFa || '',
      'نوع': v.type || 'عمومی',
      'وضعیت': v.statusFa || (v.status === 'posted' ? 'قطعی' : 'موقت'),
      'شرح': v.description || '',
      'بدهکار': String(v.debit || 0),
      'بستانکار': String(v.credit || 0),
      'کد حساب': (v.lines || []).map(function (l) { return l.code; }).join('، '),
      'ردیه‌ها': v.lines || [],
      'ردیف‌ها': v.lines || [],
      source: v.source || 'accounting-engine',
      status: v.status,
      engineSynced: true
    };
  }

  function mapEngineAccount(a) {
    return {
      id: a.id || ('code_' + a.code),
      deleted: false,
      'کد': a.code,
      'نام': a.name,
      code: a.code,
      name: a.name,
      type: a.type,
      'وضعیت': a.active === false ? 'غیرفعال' : 'فعال'
    };
  }

  function mergeFromServer() {
    if (!token()) {
      setBanner('موتور حسابداری: برای همگام‌سازی با سرور وارد شوید (همان لاگین سوئیت)', 'warn');
      return Promise.resolve(false);
    }
    return Promise.all([
      api('/api/accounting/accounts'),
      api('/api/accounting/vouchers'),
      api('/api/accounting/summary')
    ]).then(function (arr) {
      var accounts = (arr[0] && arr[0].items) || [];
      var vouchers = (arr[1] && arr[1].items) || [];
      var sum = arr[2] || {};
      var db = loadLocal();

      var byCode = {};
      (db.stores.code || []).forEach(function (c) {
        var code = String(c['کد'] || c.code || '');
        if (code) byCode[code] = c;
      });
      accounts.forEach(function (a) {
        var m = mapEngineAccount(a);
        if (byCode[a.code]) {
          Object.assign(byCode[a.code], m);
        } else {
          db.stores.code.push(m);
          byCode[a.code] = m;
        }
      });

      var byId = {};
      (db.stores.voucher || []).forEach(function (v) {
        if (v && v.id) byId[v.id] = v;
      });
      vouchers.forEach(function (v) {
        var m = mapEngineVoucher(v);
        if (byId[v.id]) Object.assign(byId[v.id], m);
        else db.stores.voucher.unshift(m);
      });

      saveLocal(db);
      setBanner(
        'موتور سرور فعال · حساب ' + (sum.accountCount || accounts.length) +
        ' · سند ' + (sum.voucherCount || vouchers.length) +
        ' · موقت ' + (sum.tempCount || 0) +
        ' · قطعی ' + (sum.postedCount || 0),
        'ok'
      );

      try {
        document.querySelectorAll('.data-list').forEach(function (box) {
          if (box.dispatchEvent) box.dispatchEvent(new Event('bridge-refresh'));
        });
      } catch (e) {}
      return true;
    }).catch(function (e) {
      setBanner('موتور سرور: ' + (e.message || e) + ' — UI کلاسیک محلی کار می‌کند', 'warn');
      return false;
    });
  }

  function setBanner(text, kind) {
    var el = document.getElementById('acct-engine-banner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'acct-engine-banner';
      el.style.cssText = 'margin:8px 12px;padding:10px 12px;border-radius:8px;font-family:Tahoma,sans-serif;font-size:13px;direction:rtl';
      var host = document.querySelector('header') || document.body.firstElementChild || document.body;
      if (host && host.parentNode) host.parentNode.insertBefore(el, host.nextSibling);
      else document.body.insertBefore(el, document.body.firstChild);
    }
    el.style.background = kind === 'ok' ? '#ecfdf5' : (kind === 'warn' ? '#fffbeb' : '#eff6ff');
    el.style.border = '1px solid ' + (kind === 'ok' ? '#6ee7b7' : (kind === 'warn' ? '#fcd34d' : '#93c5fd'));
    el.style.color = '#0f172a';
    el.innerHTML = text +
      ' <button type="button" id="acct-engine-sync" style="margin-right:8px;padding:4px 10px;cursor:pointer">همگام‌سازی</button>' +
      ' <a href="/accounting-pro.html" style="margin-right:8px">نسخه موتور خالص</a>';
    var b = document.getElementById('acct-engine-sync');
    if (b) b.onclick = function () { mergeFromServer(); };
  }

  function collectLinesFromUi() {
    var body = document.getElementById('vBody');
    if (!body) return [];
    var lines = [];
    body.querySelectorAll('tr, .v-line, [data-line]').forEach(function () {});
    // Classic form: inputs inside #vBody rows
    var rows = body.querySelectorAll('tr');
    if (!rows.length) rows = body.children;
    Array.prototype.forEach.call(rows, function (row) {
      var inputs = row.querySelectorAll('input, select');
      if (!inputs.length) return;
      var code = '', desc = '', debit = 0, credit = 0;
      inputs.forEach(function (inp) {
        var name = (inp.getAttribute('data-f') || inp.name || inp.className || '').toLowerCase();
        var ph = (inp.placeholder || '').toLowerCase();
        var v = (inp.value || '').trim();
        if (name.indexOf('code') >= 0 || name.indexOf('کد') >= 0 || ph.indexOf('کد') >= 0) code = v;
        else if (name.indexOf('desc') >= 0 || name.indexOf('شرح') >= 0) desc = v;
        else if (name.indexOf('deb') >= 0 || name.indexOf('بدهکار') >= 0) debit = Number(String(v).replace(/,/g, '')) || 0;
        else if (name.indexOf('cre') >= 0 || name.indexOf('بستانکار') >= 0) credit = Number(String(v).replace(/,/g, '')) || 0;
      });
      // fallback by order: code, desc, debit, credit
      if (!code && inputs[0]) code = (inputs[0].value || '').trim();
      if (!debit && !credit && inputs.length >= 4) {
        debit = Number(String(inputs[inputs.length - 2].value || '').replace(/,/g, '')) || 0;
        credit = Number(String(inputs[inputs.length - 1].value || '').replace(/,/g, '')) || 0;
      }
      if (code && (debit || credit)) lines.push({ code: code, desc: desc, debit: debit, credit: credit });
    });
    return lines;
  }

  function dualWriteVoucher(post) {
    if (!token()) return Promise.resolve(null);
    var descEl = document.getElementById('vDesc');
    var statusEl = document.getElementById('vStatus');
    var lines = collectLinesFromUi();
    if (!lines.length) return Promise.resolve(null);
    var status = statusEl ? statusEl.value : 'موقت';
    var body = {
      description: descEl ? descEl.value : '',
      lines: lines,
      post: !!post || status === 'قطعی' || status === 'دائم',
      source: 'accounting-html-bridge'
    };
    return api('/api/accounting/vouchers', { method: 'POST', body: body })
      .then(function (r) {
        setBanner('سند روی سرور ثبت شد: ' + ((r.voucher && r.voucher.number) || ''), 'ok');
        return mergeFromServer();
      })
      .catch(function (e) {
        setBanner('ثبت سرور ناموفق (محلی ذخیره شد): ' + e.message, 'warn');
        return null;
      });
  }

  function hookSaveButtons() {
    function wrap(id, forcePost) {
      var btn = document.getElementById(id);
      if (!btn || btn.__engineHooked) return;
      btn.__engineHooked = true;
      var prev = btn.onclick;
      btn.onclick = function (ev) {
        var ret;
        if (typeof prev === 'function') ret = prev.call(btn, ev);
        // fire-and-forget dual write after classic save
        setTimeout(function () { dualWriteVoucher(forcePost); }, 50);
        return ret;
      };
    }
    wrap('btnSaveVoucher', false);
    wrap('btnSaveVoucherNew', false);
  }

  function boot() {
    setBanner('در حال اتصال موتور حسابداری سرور…', 'info');
    hookSaveButtons();
    setTimeout(hookSaveButtons, 800);
    mergeFromServer();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
