/** Bridge v3: classic UI + engine (reports + post/unpost) */
(function () {
  'use strict';
  if (window.__acctEngineBridgeV3) return;
  window.__acctEngineBridgeV3 = true;

  var KEY = 'smart_mod_accounting_v2';
  var TOKEN_KEYS = ['smart_suite_api_token', 'ss_token'];
  var selectedVoucherId = null;

  function token() {
    for (var i = 0; i < TOKEN_KEYS.length; i++) {
      try { var t = sessionStorage.getItem(TOKEN_KEYS[i]); if (t) return t; } catch (e) {}
    }
    try { if (window.SmartSuiteBridge && SmartSuiteBridge.getToken) return SmartSuiteBridge.getToken() || ''; } catch (e2) {}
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
    } catch (e) { return { version: 3, stores: { voucher: [], code: [] } }; }
  }

  function saveLocal(db) {
    try { db.updatedAt = new Date().toISOString(); localStorage.setItem(KEY, JSON.stringify(db)); return true; }
    catch (e) { return false; }
  }

  function mapEngineVoucher(v) {
    return {
      id: v.id, at: v.at || v.date || new Date().toISOString(), by: v.by || 'server', deleted: false,
      'شماره': v.number || '', 'تاریخ': v.dateFa || '', 'نوع': v.type || 'عمومی',
      'وضعیت': v.statusFa || (v.status === 'posted' ? 'قطعی' : 'موقت'),
      'شرح': v.description || '', 'بدهکار': String(v.debit || 0), 'بستانکار': String(v.credit || 0),
      'کد حساب': (v.lines || []).map(function (l) { return l.code; }).join('، '),
      'ردیه‌ها': v.lines || [], 'ردیف‌ها': v.lines || [], source: v.source || 'accounting-engine',
      status: v.status, engineSynced: true
    };
  }

  function mapEngineAccount(a) {
    return {
      id: a.id || ('code_' + a.code), deleted: false, 'کد': a.code, 'نام': a.name,
      code: a.code, name: a.name, type: a.type, 'وضعیت': a.active === false ? 'غیرفعال' : 'فعال'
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
      setBanner('موتور حسابداری: برای همگام‌سازی وارد شوید', 'warn');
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
        'موتور سرور · حساب ' + (sum.accountCount || accounts.length) +
        ' · سند ' + (sum.voucherCount || vouchers.length) +
        ' · موقت ' + (sum.tempCount || 0) + ' · قطعی ' + (sum.postedCount || 0) +
        ' · روزنامه/کل/معین/تراز از سرور',
        'ok'
      );
      return true;
    }).catch(function (e) {
      setBanner('موتور: ' + (e.message || e), 'warn');
      return false;
    });
  }

  function ensureReportOptions() {
    function addChk(panelId, id, label) {
      var tb = document.getElementById(panelId);
      if (!tb || document.getElementById(id)) return;
      var box = tb.querySelector('.filter-box') || tb.querySelector('.card');
      if (!box) return;
      var lab = document.createElement('label');
      lab.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin:8px 0;font-size:13px';
      lab.innerHTML = '<input type="checkbox" id="' + id + '"> ' + label;
      box.appendChild(lab);
    }
    addChk('p-rep-tb', 'tbIncludeTemp', 'لحاظ اسناد موقت در تراز سرور');
    addChk('p-rep-sl', 'slIncludeTemp', 'لحاظ اسناد موقت در معین سرور');
    addChk('p-rep-jnl', 'jnlIncludeTemp', 'لحاظ اسناد موقت در روزنامه سرور');
    addChk('p-rep-gl', 'glIncludeTemp', 'لحاظ اسناد موقت در دفتر کل سرور');
  }

  function renderTrialFromServer() {
    var box = document.getElementById('tbBox');
    if (!box || !token()) return Promise.resolve(false);
    var all = document.getElementById('tbIncludeTemp') && document.getElementById('tbIncludeTemp').checked;
    box.innerHTML = '<p class="empty">تراز از سرور…</p>';
    return api('/api/accounting/trial-balance' + (all ? '?all=1' : '')).then(function (r) {
      var rows = r.rows || [];
      var html = '<p class="note">منبع سرور · ' + (all ? 'همه' : 'قطعی') + ' · ' + (r.balanced ? 'متوازن' : 'نامتوازن') + '</p>';
      html += '<table><thead><tr><th>کد</th><th>نام</th><th>بدهکار</th><th>بستانکار</th><th>مانده</th></tr></thead><tbody>';
      rows.forEach(function (x) {
        html += '<tr><td>' + x.code + '</td><td>' + (x.name || '') + '</td><td>' + faNum(x.debit) +
          '</td><td>' + faNum(x.credit) + '</td><td>' + faNum(x.balance) + '</td></tr>';
      });
      html += '</tbody><tfoot><tr><td colspan="2">جمع</td><td>' + faNum(r.totalDebit) + '</td><td>' +
        faNum(r.totalCredit) + '</td><td></td></tr></tfoot></table>';
      box.innerHTML = html || '<p class="empty">خالی</p>';
      return true;
    }).catch(function () { return false; });
  }

  function renderSLFromServer() {
    var box = document.getElementById('slBox');
    var title = document.getElementById('slTitle');
    if (!box) return Promise.resolve(false);
    var code = (document.getElementById('slCode') && document.getElementById('slCode').value.trim()) || '';
    if (!code) { box.innerHTML = '<p class="empty">کد حساب را وارد کنید</p>'; return Promise.resolve(true); }
    if (!token()) return Promise.resolve(false);
    var all = document.getElementById('slIncludeTemp') && document.getElementById('slIncludeTemp').checked;
    box.innerHTML = '<p class="empty">معین از سرور…</p>';
    return api('/api/accounting/ledger?code=' + encodeURIComponent(code) + (all ? '&all=1' : '')).then(function (r) {
      if (title) title.textContent = 'معین ' + code + ' · مانده ' + faNum(r.balance) + ' · سرور';
      var entries = r.entries || [];
      var html = '<table><thead><tr><th>سند</th><th>تاریخ</th><th>شرح</th><th>بدهکار</th><th>بستانکار</th><th>مانده</th></tr></thead><tbody>';
      entries.forEach(function (e) {
        html += '<tr><td>' + (e.number || '') + '</td><td>' + (e.dateFa || '') + '</td><td>' +
          (e.description || '') + '</td><td>' + faNum(e.debit) + '</td><td>' + faNum(e.credit) +
          '</td><td>' + faNum(e.runningBalance) + '</td></tr>';
      });
      html += '</tbody></table>';
      box.innerHTML = entries.length ? html : '<p class="empty">گردشی نیست</p>';
      return true;
    }).catch(function () { return false; });
  }

  function renderJournalFromServer() {
    var box = document.getElementById('jnlBox');
    if (!box || !token()) return Promise.resolve(false);
    var all = document.getElementById('jnlIncludeTemp') && document.getElementById('jnlIncludeTemp').checked;
    box.innerHTML = '<p class="empty">روزنامه از سرور…</p>';
    return api('/api/accounting/journal' + (all ? '?all=1' : '')).then(function (r) {
      var rows = r.rows || [];
      var html = '<p class="note">منبع سرور · ' + (all ? 'همه' : 'قطعی') + '</p>';
      html += '<table><thead><tr><th>سند</th><th>تاریخ</th><th>کد</th><th>شرح</th><th>بدهکار</th><th>بستانکار</th><th>وضعیت</th></tr></thead><tbody>';
      rows.forEach(function (x) {
        html += '<tr><td>' + x.number + '</td><td>' + (x.dateFa || '') + '</td><td>' + x.code +
          '</td><td>' + (x.lineDesc || x.description || '') + '</td><td>' + faNum(x.debit) +
          '</td><td>' + faNum(x.credit) + '</td><td>' + (x.statusFa || x.status) + '</td></tr>';
      });
      html += '</tbody><tfoot><tr><td colspan="4">جمع</td><td>' + faNum(r.totalDebit) +
        '</td><td>' + faNum(r.totalCredit) + '</td><td></td></tr></tfoot></table>';
      box.innerHTML = rows.length ? html : '<p class="empty">ردیف روزنامه نیست</p>';
      return true;
    }).catch(function () { return false; });
  }

  function renderGLFromServer() {
    var box = document.getElementById('glBox');
    if (!box || !token()) return Promise.resolve(false);
    var all = document.getElementById('glIncludeTemp') && document.getElementById('glIncludeTemp').checked;
    box.innerHTML = '<p class="empty">دفتر کل از سرور…</p>';
    return api('/api/accounting/general-ledger' + (all ? '?all=1' : '')).then(function (r) {
      var sections = r.sections || [];
      var html = '<p class="note">منبع سرور · حساب‌های دارای گردش: ' + sections.length + '</p>';
      sections.forEach(function (sec) {
        html += '<div style="margin:12px 0;padding:8px;border:1px solid #cbd5e1;border-radius:8px">';
        html += '<b>' + sec.code + ' — ' + (sec.name || '') + '</b> · مانده ' + faNum(sec.balance);
        html += '<table><thead><tr><th>سند</th><th>شرح</th><th>بدهکار</th><th>بستانکار</th><th>مانده</th></tr></thead><tbody>';
        (sec.entries || []).forEach(function (e) {
          html += '<tr><td>' + (e.number || '') + '</td><td>' + (e.description || '') +
            '</td><td>' + faNum(e.debit) + '</td><td>' + faNum(e.credit) +
            '</td><td>' + faNum(e.runningBalance) + '</td></tr>';
        });
        html += '</tbody></table></div>';
      });
      box.innerHTML = sections.length ? html : '<p class="empty">گردش در دفتر کل نیست</p>';
      return true;
    }).catch(function () { return false; });
  }

  function hookReports() {
    ensureReportOptions();
    function install(name, serverFn, btnId) {
      var tries = 0;
      var t = setInterval(function () {
        tries++;
        var localFn = window[name];
        if (typeof localFn === 'function' || tries > 40) {
          clearInterval(t);
          window[name] = function () {
            serverFn().then(function (ok) {
              if (!ok && typeof localFn === 'function') localFn();
            });
          };
          var btn = document.getElementById(btnId);
          if (btn) btn.onclick = function () { window[name](); };
          ensureReportOptions();
        }
      }, 200);
    }
    install('__acctRenderTrial', renderTrialFromServer, 'btnTbRun');
    install('__acctRenderSL', renderSLFromServer, 'btnSlRun');
    install('__acctRenderJournal', renderJournalFromServer, 'btnJnlRun');
    install('__acctRenderGL', renderGLFromServer, 'btnGlRun');
  }

  function installPostButtons() {
    var list = document.getElementById('p-list-voucher');
    if (!list || document.getElementById('btnEnginePost')) return;
    var card = list.querySelector('.card') || list;
    var bar = document.createElement('div');
    bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:10px 0';
    bar.innerHTML =
      '<button type="button" class="btn btn-ok" id="btnEnginePost">قطعی‌سازی سند انتخاب‌شده (سرور)</button>' +
      '<button type="button" class="btn btn-g" id="btnEngineUnpost">برگشت به موقت (سرور)</button>' +
      '<span class="note" id="engineSelHint">یک ردیف از فهرست را انتخاب کنید</span>';
    card.appendChild(bar);

    document.addEventListener('click', function (e) {
      var tr = e.target && e.target.closest ? e.target.closest('#p-list-voucher tr[data-id]') : null;
      if (tr) {
        selectedVoucherId = tr.getAttribute('data-id');
        var hint = document.getElementById('engineSelHint');
        if (hint) hint.textContent = 'انتخاب: ' + selectedVoucherId;
      }
    });

    document.getElementById('btnEnginePost').onclick = function () {
      if (!selectedVoucherId) { alert('ابتدا یک سند را از فهرست انتخاب کنید'); return; }
      if (!token()) { alert('ابتدا وارد سیستم شوید'); return; }
      api('/api/accounting/vouchers/' + selectedVoucherId + '/post', { method: 'POST', body: {} })
        .then(function (r) {
          setBanner('سند قطعی شد: ' + ((r.voucher && r.voucher.number) || selectedVoucherId), 'ok');
          return mergeFromServer();
        })
        .then(function () { location.reload(); })
        .catch(function (e) { alert(e.message); });
    };
    document.getElementById('btnEngineUnpost').onclick = function () {
      if (!selectedVoucherId) { alert('ابتدا یک سند را انتخاب کنید'); return; }
      if (!token()) { alert('ابتدا وارد سیستم شوید'); return; }
      api('/api/accounting/vouchers/' + selectedVoucherId + '/unpost', { method: 'POST', body: {} })
        .then(function () { return mergeFromServer(); })
        .then(function () { location.reload(); })
        .catch(function (e) { alert(e.message); });
    };
  }

  function collectLinesFromUi() {
    var body = document.getElementById('vBody');
    if (!body) return [];
    var lines = [], rows = body.querySelectorAll('tr');
    if (!rows.length) rows = body.children;
    Array.prototype.forEach.call(rows, function (row) {
      var inputs = row.querySelectorAll('input, select');
      if (!inputs.length) return;
      var code = '', desc = '', debit = 0, credit = 0;
      inputs.forEach(function (inp) {
        var name = (inp.getAttribute('data-f') || inp.name || inp.className || '').toLowerCase();
        var v = (inp.value || '').trim();
        if (name.indexOf('code') >= 0 || name.indexOf('کد') >= 0) code = v;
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

  function dualWriteVoucher() {
    if (!token()) return Promise.resolve(null);
    var lines = collectLinesFromUi();
    if (!lines.length) return Promise.resolve(null);
    var statusEl = document.getElementById('vStatus');
    var status = statusEl ? statusEl.value : 'موقت';
    var body = {
      description: (document.getElementById('vDesc') && document.getElementById('vDesc').value) || '',
      lines: lines,
      post: status === 'قطعی' || status === 'دائم',
      source: 'accounting-html-bridge'
    };
    return api('/api/accounting/vouchers', { method: 'POST', body: body })
      .then(function (r) {
        setBanner('سند سرور: ' + ((r.voucher && r.voucher.number) || ''), 'ok');
        return mergeFromServer();
      })
      .catch(function (e) {
        setBanner('ثبت سرور ناموفق: ' + e.message, 'warn');
        return null;
      });
  }

  function hookSaveButtons() {
    ['btnSaveVoucher', 'btnSaveVoucherNew'].forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn || btn.__engineHooked) return;
      btn.__engineHooked = true;
      var prev = btn.onclick;
      btn.onclick = function (ev) {
        var ret = typeof prev === 'function' ? prev.call(btn, ev) : undefined;
        setTimeout(function () { dualWriteVoucher(); }, 50);
        return ret;
      };
    });
  }

  function boot() {
    setBanner('اتصال موتور v3…', 'info');
    hookSaveButtons();
    setTimeout(hookSaveButtons, 800);
    hookReports();
    setTimeout(installPostButtons, 500);
    mergeFromServer();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
