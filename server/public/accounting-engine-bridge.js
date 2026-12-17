/**
 * Bridge v2: classic accounting.html + engine API
 * - dual-write vouchers
 * - merge accounts/vouchers
 * - trial balance + subsidiary ledger from server
 */
(function () {
  'use strict';
  if (window.__acctEngineBridgeV2) return;
  window.__acctEngineBridgeV2 = true;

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

  function faNum(n) {
    try { return (Number(n) || 0).toLocaleString('fa-IR'); } catch (e) { return String(n || 0); }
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
    } catch (e) { return false; }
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
        if (byCode[a.code]) Object.assign(byCode[a.code], m);
        else { db.stores.code.push(m); byCode[a.code] = m; }
      });
      var byId = {};
      (db.stores.voucher || []).forEach(function (v) { if (v && v.id) byId[v.id] = v; });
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
        ' · قطعی ' + (sum.postedCount || 0) +
        ' · گزارش‌ها: تراز/معین از سرور',
        'ok'
      );
      return true;
    }).catch(function (e) {
      setBanner('موتور سرور: ' + (e.message || e) + ' — گزارش محلی فعال است', 'warn');
      return false;
    });
  }

  function ensureReportOptions() {
    var tb = document.getElementById('p-rep-tb');
    if (tb && !document.getElementById('tbIncludeTemp')) {
      var box = tb.querySelector('.filter-box') || tb.querySelector('.card');
      if (box) {
        var lab = document.createElement('label');
        lab.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin:8px 0;font-size:13px';
        lab.innerHTML = '<input type="checkbox" id="tbIncludeTemp"> لحاظ اسناد موقت در تراز سرور';
        box.appendChild(lab);
      }
    }
    var sl = document.getElementById('p-rep-sl');
    if (sl && !document.getElementById('slIncludeTemp')) {
      var box2 = sl.querySelector('.filter-box') || sl.querySelector('.card');
      if (box2) {
        var lab2 = document.createElement('label');
        lab2.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin:8px 0;font-size:13px';
        lab2.innerHTML = '<input type="checkbox" id="slIncludeTemp"> لحاظ اسناد موقت در معین سرور';
        box2.appendChild(lab2);
      }
    }
  }

  function renderTrialFromServer() {
    var box = document.getElementById('tbBox');
    if (!box) return Promise.resolve(false);
    if (!token()) {
      box.innerHTML = '<p class="note">برای تراز سرور وارد شوید. در حال استفاده از محاسبه محلی…</p>';
      return Promise.resolve(false);
    }
    var includeTemp = document.getElementById('tbIncludeTemp') && document.getElementById('tbIncludeTemp').checked;
    var q = includeTemp ? '?all=1' : '';
    box.innerHTML = '<p class="empty">در حال دریافت تراز از سرور…</p>';
    return api('/api/accounting/trial-balance' + q).then(function (r) {
      var rows = r.rows || [];
      if (!rows.length) {
        box.innerHTML = '<p class="empty">ردیف تراز خالی است (هنوز سند قطعی روی سرور نیست)</p>';
        return true;
      }
      var html = '<p class="note">منبع: موتور سرور · ' + (includeTemp ? 'همه اسناد' : 'فقط قطعی') +
        ' · ' + (r.balanced ? 'متوازن ✓' : 'نامتوازن') + '</p>';
      html += '<table><thead><tr><th>کد</th><th>نام</th><th>بدهکار</th><th>بستانکار</th><th>مانده</th></tr></thead><tbody>';
      rows.forEach(function (x) {
        html += '<tr><td>' + x.code + '</td><td>' + (x.name || '') + '</td><td>' + faNum(x.debit) +
          '</td><td>' + faNum(x.credit) + '</td><td>' + faNum(x.balance) + '</td></tr>';
      });
      html += '</tbody><tfoot><tr><td colspan="2">جمع</td><td>' + faNum(r.totalDebit) +
        '</td><td>' + faNum(r.totalCredit) + '</td><td></td></tr></tfoot></table>';
      box.innerHTML = html;
      return true;
    }).catch(function (e) {
      box.innerHTML = '<p class="note">خطا سرور: ' + e.message + ' — محاسبه محلی</p>';
      return false;
    });
  }

  function renderSLFromServer() {
    var box = document.getElementById('slBox');
    var title = document.getElementById('slTitle');
    if (!box) return Promise.resolve(false);
    var code = (document.getElementById('slCode') && document.getElementById('slCode').value.trim()) || '';
    if (!code) {
      if (title) title.textContent = 'کد حساب معین را وارد کنید';
      box.innerHTML = '<p class="empty">برای دفتر معین، کد حساب را وارد و بروزرسانی کنید</p>';
      return Promise.resolve(true);
    }
    if (!token()) {
      box.innerHTML = '<p class="note">برای معین سرور وارد شوید. محاسبه محلی…</p>';
      return Promise.resolve(false);
    }
    var includeTemp = document.getElementById('slIncludeTemp') && document.getElementById('slIncludeTemp').checked;
    var q = '?code=' + encodeURIComponent(code) + (includeTemp ? '&all=1' : '');
    box.innerHTML = '<p class="empty">در حال دریافت معین از سرور…</p>';
    return api('/api/accounting/ledger' + q).then(function (r) {
      var entries = r.entries || [];
      if (title) title.textContent = 'معین ' + code + ' · مانده ' + faNum(r.balance) + ' · منبع سرور';
      if (!entries.length) {
        box.innerHTML = '<p class="empty">گردشی برای این حساب روی سرور نیست</p>';
        return true;
      }
      var html = '<table><thead><tr><th>سند</th><th>تاریخ</th><th>شرح</th><th>بدهکار</th><th>بستانکار</th><th>مانده</th></tr></thead><tbody>';
      entries.forEach(function (e) {
        html += '<tr><td>' + (e.number || '') + '</td><td>' + (e.dateFa || '') + '</td><td>' +
          (e.description || e.lineDesc || '') + '</td><td>' + faNum(e.debit) + '</td><td>' +
          faNum(e.credit) + '</td><td>' + faNum(e.runningBalance) + '</td></tr>';
      });
      html += '</tbody></table>';
      box.innerHTML = html;
      return true;
    }).catch(function (e) {
      box.innerHTML = '<p class="note">خطا سرور: ' + e.message + '</p>';
      return false;
    });
  }

  function hookReports() {
    ensureReportOptions();

    function wrapGlobal(name, serverFn) {
      var localFn = window[name];
      window[name] = function () {
        serverFn().then(function (ok) {
          if (!ok && typeof localFn === 'function') localFn();
        });
      };
      var map = {
        __acctRenderTrial: 'btnTbRun',
        __acctRenderSL: 'btnSlRun'
      };
      var btnId = map[name];
      if (btnId) {
        var btn = document.getElementById(btnId);
        if (btn) {
          btn.onclick = function () { window[name](); };
        }
      }
    }

    // Wait until classic script defines report functions
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (typeof window.__acctRenderTrial === 'function' || tries > 40) {
        clearInterval(timer);
        if (typeof window.__acctRenderTrial === 'function') {
          wrapGlobal('__acctRenderTrial', renderTrialFromServer);
        } else {
          window.__acctRenderTrial = function () { renderTrialFromServer(); };
          var b1 = document.getElementById('btnTbRun');
          if (b1) b1.onclick = function () { window.__acctRenderTrial(); };
        }
        if (typeof window.__acctRenderSL === 'function') {
          wrapGlobal('__acctRenderSL', renderSLFromServer);
        } else {
          window.__acctRenderSL = function () { renderSLFromServer(); };
          var b2 = document.getElementById('btnSlRun');
          if (b2) b2.onclick = function () { window.__acctRenderSL(); };
        }
        ensureReportOptions();
      }
    }, 200);
  }

  function collectLinesFromUi() {
    var body = document.getElementById('vBody');
    if (!body) return [];
    var lines = [];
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
    function wrap(id) {
      var btn = document.getElementById(id);
      if (!btn || btn.__engineHooked) return;
      btn.__engineHooked = true;
      var prev = btn.onclick;
      btn.onclick = function (ev) {
        var ret;
        if (typeof prev === 'function') ret = prev.call(btn, ev);
        setTimeout(function () { dualWriteVoucher(false); }, 50);
        return ret;
      };
    }
    wrap('btnSaveVoucher');
    wrap('btnSaveVoucherNew');
  }

  function boot() {
    setBanner('در حال اتصال موتور حسابداری سرور (گزارش‌ها)…', 'info');
    hookSaveButtons();
    setTimeout(hookSaveButtons, 800);
    hookReports();
    mergeFromServer();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
