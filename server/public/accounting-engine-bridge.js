/** Bridge v6: KPI + local push + effects + reports + thousand separators */
(function () {
  'use strict';
  if (window.__acctEngineBridgeV6) return;
  window.__acctEngineBridgeV6 = true;

  var KEY = 'smart_mod_accounting_v2';
  var TOKEN_KEYS = ['smart_suite_api_token', 'ss_token'];
  var selectedVoucherId = null;
  var lastSummary = null;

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
    var x = Math.round(Number(String(n).replace(/,/g, '')) || 0);
    try { return x.toLocaleString('en-US'); } catch (e) {
      return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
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
    try {
      db.updatedAt = new Date().toISOString();
      localStorage.setItem(KEY, JSON.stringify(db));
      return true;
    } catch (e) { return false; }
  }

  function mapEngineVoucher(v) {
    return {
      id: v.id, at: v.at || v.date || new Date().toISOString(), by: v.by || 'server', deleted: false,
      'شماره': v.number || '', 'تاریخ': v.dateFa || '', 'نوع': v.type || 'عمومی',
      'وضعیت': v.statusFa || (v.status === 'posted' ? 'قطعی' : 'موقت'),
      'شرح': v.description || '', 'بدهکار': String(v.debit || 0), 'بستانکار': String(v.credit || 0),
      'کد حساب': (v.lines || []).map(function (l) { return l.code; }).join('، '),
      'ردیه‌ها': v.lines || [], 'ردیف‌ها': v.lines || [], source: v.source || 'accounting-engine',
      status: v.status, engineSynced: true, localId: v.localId || null, effectId: v.effectId || null
    };
  }

  function mapEngineAccount(a) {
    return {
      id: a.id || ('code_' + a.code), deleted: false, 'کد': a.code, 'نام': a.name,
      code: a.code, name: a.name, type: a.type, 'وضعیت': a.active === false ? 'غیرفعال' : 'فعال'
    };
  }

  function localVoucherToPayload(v) {
    if (!v || v.deleted) return null;
    var lines = v.lines || v['ردیف‌ها'] || v['ردیه‌ها'] || [];
    if (!Array.isArray(lines) || !lines.length) return null;
    var mapped = lines.map(function (l) {
      return {
        code: String(l.code || l['کد'] || ''),
        desc: String(l.desc || l.name || l['شرح'] || ''),
        debit: Number(String(l.debit || l['بدهکار'] || 0).replace(/,/g, '')) || 0,
        credit: Number(String(l.credit || l['بستانکار'] || 0).replace(/,/g, '')) || 0
      };
    }).filter(function (l) { return l.code && (l.debit || l.credit); });
    if (mapped.length < 2) return null;
    return {
      id: v.id, localId: v.id, number: v['شماره'] || v.number, dateFa: v['تاریخ'] || v.dateFa,
      description: v['شرح'] || v.description || '', type: v['نوع'] || v.type || 'عمومی',
      post: (v['وضعیت'] === 'قطعی' || v['وضعیت'] === 'دائم' || v.status === 'posted'),
      source: v.source || 'local-push', lines: mapped
    };
  }

  function renderServerKpi(sum) {
    lastSummary = sum || lastSummary;
    if (!lastSummary) return;
    var s = lastSummary;
    var host = document.getElementById('kpi');
    if (host) {
      var box = document.getElementById('kpi-server-engine');
      if (!box) {
        box = document.createElement('div');
        box.id = 'kpi-server-engine';
        box.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;margin:10px 0 14px;width:100%';
        host.parentNode.insertBefore(box, host.nextSibling);
      }
      function cell(n, l, color) {
        return '<div style="min-width:110px;padding:10px 12px;border-radius:10px;background:#0f172a;color:#e2e8f0;border:1px solid #334155">' +
          '<div style="font-size:18px;font-weight:700;color:' + (color || '#38bdf8') + '">' + faNum(n) + '</div>' +
          '<div style="font-size:12px;opacity:.85">' + l + '</div></div>';
      }
      box.innerHTML =
        '<div style="width:100%;font-size:13px;color:#64748b;margin-bottom:4px">شاخص‌های موتور سرور (زنده)</div>' +
        cell(s.accountCount, 'حساب‌ها') +
        cell(s.voucherCount, 'کل اسناد') +
        cell(s.tempCount, 'موقت', '#fbbf24') +
        cell(s.postedCount, 'قطعی', '#34d399') +
        cell(s.importedEffects || 0, 'اثر واردشده', '#a78bfa') +
        cell(s.totalDebitPosted || 0, 'بدهکار قطعی') +
        cell(s.totalCreditPosted || 0, 'بستانکار قطعی') +
        '<div style="min-width:110px;padding:10px 12px;border-radius:10px;background:' +
          (s.trialBalanced ? '#064e3b' : '#7f1d1d') + ';color:#fff">' +
          '<div style="font-size:16px;font-weight:700">' + (s.trialBalanced ? 'متوازن' : 'نامتوازن') + '</div>' +
          '<div style="font-size:12px">تراز آزمایشی</div></div>';
    }
    var meta = document.getElementById('dashMeta');
    if (meta && s) {
      var base = (meta.textContent || '').split(' · موتور:')[0];
      // ensure amounts in base also grouped if present
      base = base.replace(/(بدهکار|بستانکار)\s*:\s*[\d,]+/g, function (m) {
        return m.replace(/[\d,]+/, function (num) { return faNum(num); });
      });
      meta.textContent = base +
        ' · موتور: سند ' + faNum(s.voucherCount || 0) +
        ' | قطعی ' + faNum(s.postedCount || 0) +
        ' | تراز ' + (s.trialBalanced ? 'OK' : 'NO');
    }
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
      ' <button type="button" id="acct-engine-sync" style="margin-right:6px;padding:4px 10px;cursor:pointer">همگام از سرور</button>' +
      ' <button type="button" id="acct-engine-push" style="margin-right:6px;padding:4px 10px;cursor:pointer">ارسال اسناد محلی</button>' +
      ' <button type="button" id="acct-engine-effects" style="margin-right:6px;padding:4px 10px;cursor:pointer">ورود اثرات</button>' +
      ' <a href="/accounting-pro.html" style="margin-right:8px">موتور خالص</a>';
    var b1 = document.getElementById('acct-engine-sync');
    var b2 = document.getElementById('acct-engine-push');
    var b3 = document.getElementById('acct-engine-effects');
    if (b1) b1.onclick = function () { mergeFromServer(); };
    if (b2) b2.onclick = function () { pushLocalToServer(); };
    if (b3) b3.onclick = function () { importEffectsToServer(); };
  }

  function mergeFromServer() {
    if (!token()) {
      setBanner('برای همگام‌سازی وارد شوید', 'warn');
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
      renderServerKpi(sum);
      setBanner(
        'موتور v6 · حساب ' + faNum(sum.accountCount || accounts.length) +
        ' · سند ' + faNum(sum.voucherCount || vouchers.length) +
        ' · موقت ' + faNum(sum.tempCount || 0) + ' · قطعی ' + faNum(sum.postedCount || 0) +
        ' · اثر ' + faNum(sum.importedEffects || 0),
        'ok'
      );
      return true;
    }).catch(function (e) {
      setBanner('موتور: ' + (e.message || e), 'warn');
      return false;
    });
  }

  function pushLocalToServer() {
    if (!token()) { alert('ابتدا وارد شوید'); return Promise.resolve(null); }
    var db = loadLocal();
    var items = [];
    (db.stores.voucher || []).forEach(function (v) {
      if (v.engineSynced) return;
      var payload = localVoucherToPayload(v);
      if (payload) items.push(payload);
    });
    if (!items.length) {
      setBanner('سند محلی قابل ارسال نیست', 'warn');
      return Promise.resolve(null);
    }
    setBanner('ارسال ' + items.length + ' سند…', 'info');
    return api('/api/accounting/import-local', { method: 'POST', body: { items: items } })
      .then(function (r) {
        setBanner('محلی→سرور: جدید ' + r.imported + ' · تکراری ' + r.skipped + ' · خطا ' + r.failed, 'ok');
        var db2 = loadLocal();
        (db2.stores.voucher || []).forEach(function (v) {
          if (items.some(function (it) { return it.id === v.id; })) v.engineSynced = true;
        });
        saveLocal(db2);
        return mergeFromServer();
      })
      .catch(function (e) { setBanner('ارسال ناموفق: ' + e.message, 'warn'); });
  }

  function importEffectsToServer() {
    if (!token()) { alert('ابتدا وارد شوید'); return Promise.resolve(null); }
    setBanner('ورود اثرات…', 'info');
    return api('/api/effects?limit=500').catch(function () { return { items: [] }; })
      .then(function (fx) {
        return api('/api/accounting/import-effects', { method: 'POST', body: { items: (fx && fx.items) || [] } });
      })
      .then(function (r) {
        setBanner('اثر: جدید ' + r.imported + ' · تکراری ' + r.skipped + ' · خطا ' + r.failed, 'ok');
        return mergeFromServer();
      })
      .catch(function (e) { setBanner('ورود اثر: ' + e.message, 'warn'); });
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
      box.innerHTML = html; return true;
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
    return api('/api/accounting/journal' + (all ? '?all=1' : '')).then(function (r) {
      var rows = r.rows || [];
      var html = '<p class="note">منبع سرور · ' + (all ? 'همه' : 'قطعی') + '</p><table><thead><tr><th>سند</th><th>تاریخ</th><th>کد</th><th>شرح</th><th>بدهکار</th><th>بستانکار</th><th>وضعیت</th></tr></thead><tbody>';
      rows.forEach(function (x) {
        html += '<tr><td>' + x.number + '</td><td>' + (x.dateFa || '') + '</td><td>' + x.code + '</td><td>' +
          (x.lineDesc || x.description || '') + '</td><td>' + faNum(x.debit) + '</td><td>' + faNum(x.credit) +
          '</td><td>' + (x.statusFa || x.status) + '</td></tr>';
      });
      html += '</tbody></table>';
      box.innerHTML = rows.length ? html : '<p class="empty">خالی</p>';
      return true;
    }).catch(function () { return false; });
  }

  function renderGLFromServer() {
    var box = document.getElementById('glBox');
    if (!box || !token()) return Promise.resolve(false);
    var all = document.getElementById('glIncludeTemp') && document.getElementById('glIncludeTemp').checked;
    return api('/api/accounting/general-ledger' + (all ? '?all=1' : '')).then(function (r) {
      var sections = r.sections || [];
      var html = '<p class="note">منبع سرور · ' + sections.length + ' حساب</p>';
      sections.forEach(function (sec) {
        html += '<div style="margin:12px 0;padding:8px;border:1px solid #cbd5e1;border-radius:8px"><b>' +
          sec.code + ' — ' + (sec.name || '') + '</b> · ' + faNum(sec.balance) +
          '<table><thead><tr><th>سند</th><th>شرح</th><th>بدهکار</th><th>بستانکار</th><th>مانده</th></tr></thead><tbody>';
        (sec.entries || []).forEach(function (e) {
          html += '<tr><td>' + (e.number || '') + '</td><td>' + (e.description || '') + '</td><td>' +
            faNum(e.debit) + '</td><td>' + faNum(e.credit) + '</td><td>' + faNum(e.runningBalance) + '</td></tr>';
        });
        html += '</tbody></table></div>';
      });
      box.innerHTML = sections.length ? html : '<p class="empty">خالی</p>';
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
            serverFn().then(function (ok) { if (!ok && typeof localFn === 'function') localFn(); });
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
      '<button type="button" class="btn btn-ok" id="btnEnginePost">قطعی‌سازی (سرور)</button>' +
      '<button type="button" class="btn btn-g" id="btnEngineUnpost">برگشت موقت</button>' +
      '<button type="button" class="btn btn-p" id="btnEnginePushLocal">ارسال محلی‌ها</button>' +
      '<span class="note" id="engineSelHint">یک ردیف را انتخاب کنید</span>';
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
      if (!selectedVoucherId) return alert('سند را انتخاب کنید');
      api('/api/accounting/vouchers/' + selectedVoucherId + '/post', { method: 'POST', body: {} })
        .then(function () { return mergeFromServer(); }).then(function () { location.reload(); })
        .catch(function (e) { alert(e.message); });
    };
    document.getElementById('btnEngineUnpost').onclick = function () {
      if (!selectedVoucherId) return alert('سند را انتخاب کنید');
      api('/api/accounting/vouchers/' + selectedVoucherId + '/unpost', { method: 'POST', body: {} })
        .then(function () { return mergeFromServer(); }).then(function () { location.reload(); })
        .catch(function (e) { alert(e.message); });
    };
    document.getElementById('btnEnginePushLocal').onclick = function () { pushLocalToServer(); };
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
    return api('/api/accounting/vouchers', {
      method: 'POST',
      body: {
        description: (document.getElementById('vDesc') && document.getElementById('vDesc').value) || '',
        lines: lines,
        post: status === 'قطعی' || status === 'دائم',
        source: 'accounting-html-bridge'
      }
    }).then(function (r) {
      setBanner('سند سرور: ' + ((r.voucher && r.voucher.number) || ''), 'ok');
      return mergeFromServer();
    }).catch(function (e) { setBanner('ثبت سرور ناموفق: ' + e.message, 'warn'); });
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
    setBanner('اتصال موتور v6…', 'info');
    hookSaveButtons();
    setTimeout(hookSaveButtons, 800);
    hookReports();
    setTimeout(installPostButtons, 500);
    mergeFromServer();
    setInterval(function () {
      if (!token()) return;
      var dash = document.getElementById('p-dash');
      if (dash && dash.classList.contains('on')) {
        api('/api/accounting/summary').then(renderServerKpi).catch(function () {});
      }
    }, 15000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
