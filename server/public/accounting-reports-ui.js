/** گزارش دوره v6 — شرکت از meta + اتصال دکمه تراز داشبورد */
(function () {
  'use strict';
  if (window.__acctReportsUiV6) return;
  window.__acctReportsUiV6 = true;

  var TOKEN_KEYS = ['smart_suite_api_token', 'ss_token', 'suite_token', 'auth_token', 'jwt', 'token'];
  var lastReport = null;
  var companyMeta = { name: 'سامانه حسابداری کامل', subtitle: 'گزارش مالی' };

  function token() {
    var stores = [];
    try { stores.push(sessionStorage); } catch (e) {}
    try { stores.push(localStorage); } catch (e) {}
    for (var s = 0; s < stores.length; s++) {
      for (var i = 0; i < TOKEN_KEYS.length; i++) {
        try {
          var t = stores[s].getItem(TOKEN_KEYS[i]);
          if (t && String(t).length > 10) return String(t).replace(/^Bearer\s+/i, '');
        } catch (e2) {}
      }
    }
    return '';
  }

  function faNum(n) {
    var x = Math.round(Number(String(n).replace(/,/g, '')) || 0);
    try { return x.toLocaleString('en-US'); } catch (e) {
      return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json; charset=utf-8' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch(path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function dateQs() {
    var from = (document.getElementById('repFrom') || {}).value;
    var to = (document.getElementById('repTo') || {}).value;
    var all = document.getElementById('repAll') && document.getElementById('repAll').checked;
    var q = [];
    if (from) q.push('from=' + encodeURIComponent(from));
    if (to) q.push('to=' + encodeURIComponent(to));
    if (all) q.push('all=1');
    return q.length ? ('?' + q.join('&')) : '';
  }

  function showPanel(optKind) {
    ensurePanel();
    document.querySelectorAll('.panel').forEach(function (p) { p.classList.remove('on'); });
    var panel = document.getElementById('p-reports-unified');
    if (panel) {
      panel.classList.add('on');
      try { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
      if (optKind === 'reconcile') loadReconcile();
      else if (optKind) loadReport(optKind === 'trial' ? 'trial-balance' : optKind);
    }
  }
  window.__openUnifiedReports = showPanel;

  function ensurePanel() {
    if (document.getElementById('p-reports-unified')) return;
    var main = document.querySelector('main.main') || document.querySelector('main') || document.body;
    var panel = document.createElement('div');
    panel.className = 'panel';
    panel.id = 'p-reports-unified';
    panel.innerHTML =
      '<div class="card has-exit" style="padding:14px">' +
      '<button type="button" class="btn-form-exit" id="btnRepExit">خروج</button>' +
      '<h2>گزارش‌های دوره‌ای</h2>' +
      '<p class="note" id="repCompanyNote">گزارش مالی</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin-bottom:10px;padding:8px;border:1px solid #334155;border-radius:8px">' +
      '<div style="flex:1;min-width:180px"><label>نام شرکت / واحد</label>' +
      '<input type="text" id="repCompanyName" placeholder="نام شرکت" style="width:100%"></div>' +
      '<button type="button" class="btn btn-ok" id="btnSaveCompany">ذخیره نام</button></div>' +
      '<div class="filter-box" style="display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin-bottom:10px">' +
      '<div><label>از</label><input type="date" id="repFrom"></div>' +
      '<div><label>تا</label><input type="date" id="repTo"></div>' +
      '<label style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="repAll"> اسناد موقت</label>' +
      '<div><label>کد حساب</label><input type="text" id="repCode" placeholder="1101" style="width:90px"></div>' +
      '<button type="button" class="btn btn-p" id="btnRepTb">تراز آزمایشی</button>' +
      '<button type="button" class="btn btn-p" id="btnRepPl">سود و زیان</button>' +
      '<button type="button" class="btn btn-p" id="btnRepBs">ترازنامه</button>' +
      '<button type="button" class="btn btn-p" id="btnRepJn">دفتر روزنامه</button>' +
      '<button type="button" class="btn btn-p" id="btnRepGl">دفتر کل</button>' +
      '<button type="button" class="btn btn-p" id="btnRepLd">معین حساب</button>' +
      '<button type="button" class="btn btn-ok" id="btnRepRec">تطبیق بانک</button>' +
      '<button type="button" class="btn" id="btnRepPrint" style="background:#1d4ed8;color:#fff">چاپ / PDF</button>' +
      '<button type="button" class="btn" id="btnRepCsv" style="background:#0f766e;color:#fff">CSV</button>' +
      '</div>' +
      '<div id="repBox" style="color:#e2e8f0;min-height:120px"><p class="empty">گزارش را انتخاب کنید</p></div>' +
      '</div>';
    main.appendChild(panel);
    document.getElementById('btnRepExit').onclick = function () {
      panel.classList.remove('on');
      var d = document.getElementById('p-dash');
      if (d) d.classList.add('on');
    };
    document.getElementById('btnSaveCompany').onclick = saveCompanyName;
    document.getElementById('btnRepTb').onclick = function () { loadReport('trial-balance'); };
    document.getElementById('btnRepPl').onclick = function () { loadReport('profit-loss'); };
    document.getElementById('btnRepBs').onclick = function () { loadReport('balance-sheet'); };
    document.getElementById('btnRepJn').onclick = function () { loadReport('journal'); };
    document.getElementById('btnRepGl').onclick = function () { loadReport('general-ledger'); };
    document.getElementById('btnRepLd').onclick = function () { loadReport('ledger'); };
    document.getElementById('btnRepRec').onclick = loadReconcile;
    document.getElementById('btnRepPrint').onclick = printReport;
    document.getElementById('btnRepCsv').onclick = exportCsv;
  }

  function wireSidebar() {
    var nodes = document.querySelectorAll('button, a, .nav-item, [data-panel], li, div, span');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.__repWired) continue;
      var t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t === 'گزارش و دفاتر' || t.indexOf('گزارش و دفاتر') === 0) {
        el.__repWired = true;
        el.addEventListener('click', function () { setTimeout(function () { showPanel(); }, 40); }, true);
      }
      // دکمه سبز تراز آزمایشی در داشبورد
      if (t === 'تراز آزمایشی' || t.indexOf('تراز آزمایشی') >= 0) {
        if (t.length <= 20 || /تراز\s*آزمایشی/.test(t)) {
          el.__repWired = true;
          el.addEventListener('click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            showPanel('trial-balance');
          }, true);
        }
      }
    }
  }

  function ensureBtn() {
    if (!document.getElementById('btnOpenReportsUnified')) {
      var host = document.querySelector('header .nav') || document.querySelector('.nav') || document.querySelector('header');
      if (host) {
        var b = document.createElement('button');
        b.type = 'button'; b.id = 'btnOpenReportsUnified'; b.textContent = 'گزارش دوره';
        b.style.cssText = 'margin:0 4px;padding:7px 11px;border-radius:999px;border:1px solid #065f46;background:#059669;color:#fff;font-weight:700;cursor:pointer;font-size:.72rem';
        b.onclick = function () { showPanel(); };
        host.appendChild(b);
      }
    }
    if (!document.getElementById('acctRepFab')) {
      var fab = document.createElement('button');
      fab.id = 'acctRepFab'; fab.type = 'button'; fab.textContent = 'گزارش دوره';
      fab.style.cssText = 'position:fixed;bottom:70px;right:18px;z-index:99998;padding:10px 14px;border-radius:999px;border:none;background:#059669;color:#fff;font-weight:800;cursor:pointer;box-shadow:0 8px 20px rgba(0,0,0,.35)';
      fab.onclick = function () { showPanel(); };
      document.body.appendChild(fab);
    }
  }

  function updateCompanyNote() {
    var el = document.getElementById('repCompanyNote');
    if (el) el.textContent = companyMeta.name + ' — گزارش‌های مالی دوره‌ای';
    var inp = document.getElementById('repCompanyName');
    if (inp && !inp.value) inp.value = companyMeta.name;
  }

  function loadCompanyMeta() {
    try {
      var ls = localStorage.getItem('smart_company_name');
      if (ls) companyMeta.name = ls;
    } catch (e) {}
    try {
      var h = document.querySelector('header b, .brand b');
      if (h && h.textContent && !localStorage.getItem('smart_company_name')) {
        companyMeta.name = h.textContent.trim().slice(0, 80);
      }
    } catch (e2) {}
    updateCompanyNote();
    if (!token()) return;
    api('/api/accounting/company').then(function (c) {
      if (c && c.companyName) {
        companyMeta.name = c.companyName;
        try { localStorage.setItem('smart_company_name', c.companyName); } catch (e3) {}
      }
      if (c && c.subtitle) companyMeta.subtitle = c.subtitle;
      updateCompanyNote();
    }).catch(function () {
      api('/api/accounting/summary').then(function (s) {
        if (s && s.companyName) companyMeta.name = s.companyName;
        updateCompanyNote();
      }).catch(function () {});
    });
  }

  function saveCompanyName() {
    var name = ((document.getElementById('repCompanyName') || {}).value || '').trim();
    if (!name) { alert('نام شرکت را وارد کنید'); return; }
    if (!token()) { alert('وارد شوید'); return; }
    api('/api/accounting/company', {
      method: 'POST',
      body: { companyName: name }
    }).then(function (r) {
      companyMeta.name = r.companyName || name;
      try { localStorage.setItem('smart_company_name', companyMeta.name); } catch (e) {}
      updateCompanyNote();
      alert('نام شرکت ذخیره شد: ' + companyMeta.name);
    }).catch(function (e) {
      // fallback local only
      companyMeta.name = name;
      try { localStorage.setItem('smart_company_name', name); } catch (e2) {}
      updateCompanyNote();
      alert('ذخیره محلی انجام شد (سرور: ' + (e.message || e) + ')');
    });
  }

  function loadReport(kind) {
    var box = document.getElementById('repBox');
    if (!token()) { box.innerHTML = '<p class="empty">وارد شوید</p>'; return; }
    box.innerHTML = '<p class="empty">در حال بارگذاری…</p>';
    var path = '/api/accounting/' + kind + dateQs();
    if (kind === 'ledger') {
      var code = ((document.getElementById('repCode') || {}).value || '').trim();
      if (!code) { box.innerHTML = '<p class="empty">کد حساب را وارد کنید</p>'; return; }
      var qs = dateQs();
      path = '/api/accounting/ledger?code=' + encodeURIComponent(code) + (qs ? qs.replace('?', '&') : '');
    }
    api(path).then(function (r) {
      lastReport = { kind: kind, data: r };
      if (kind === 'trial-balance') box.innerHTML = buildTbHtml(r);
      else if (kind === 'profit-loss') box.innerHTML = buildPlHtml(r);
      else if (kind === 'balance-sheet') box.innerHTML = buildBsHtml(r);
      else if (kind === 'journal') box.innerHTML = buildJournalHtml(r);
      else if (kind === 'general-ledger') box.innerHTML = buildGlHtml(r);
      else if (kind === 'ledger') box.innerHTML = buildLedgerHtml(r);
    }).catch(function (e) {
      lastReport = null;
      box.innerHTML = '<p class="empty">خطا: ' + esc(e.message || e) + '</p>';
    });
  }

  function td(s) { return '<td style="border:1px solid #cbd5e1;padding:6px">' + s + '</td>'; }
  function th(s) { return '<th style="border:1px solid #94a3b8;padding:6px;background:#e2e8f0">' + s + '</th>'; }

  function buildTbHtml(r) {
    r = r || {};
    var rows = r.rows || [];
    var html = '<h3 style="color:#0f172a">تراز آزمایشی</h3><p style="color:#334155">بازه: ' +
      esc(r.from || '—') + ' تا ' + esc(r.to || '—') + ' | متوازن: ' + (r.balanced ? 'بله' : 'خیر') + '</p>';
    html += '<table style="width:100%;border-collapse:collapse"><thead><tr>' +
      th('کد') + th('نام') + th('بدهکار') + th('بستانکار') + th('مانده') + '</tr></thead><tbody>';
    rows.forEach(function (row) {
      html += '<tr>' + td(esc(row.code)) + td(esc(row.name || '')) + td(faNum(row.debit)) +
        td(faNum(row.credit)) + td(faNum(row.balance)) + '</tr>';
    });
    if (!rows.length) html += '<tr>' + td('—') + td('ردیفی نیست') + td('0') + td('0') + td('0') + '</tr>';
    html += '</tbody><tfoot><tr>' + td('') + td('<b>جمع</b>') + td('<b>' + faNum(r.totalDebit) + '</b>') +
      td('<b>' + faNum(r.totalCredit) + '</b>') + td('') + '</tr></tfoot></table>';
    return html;
  }

  function buildPlHtml(r) {
    r = r || {};
    var html = '<h3 style="color:#0f172a">سود و زیان</h3><p>درآمد ' + faNum(r.totalIncome) +
      ' | هزینه ' + faNum(r.totalExpense) + ' | نتیجه ' + faNum(r.netProfit) + '</p>';
    html += '<h4>درآمدها</h4><table style="width:100%;border-collapse:collapse"><thead><tr>' +
      th('کد') + th('نام') + th('مبلغ') + '</tr></thead><tbody>';
    (r.income || []).forEach(function (row) {
      html += '<tr>' + td(esc(row.code)) + td(esc(row.name)) + td(faNum(row.amount)) + '</tr>';
    });
    html += '</tbody></table><h4>هزینه‌ها</h4><table style="width:100%;border-collapse:collapse"><thead><tr>' +
      th('کد') + th('نام') + th('مبلغ') + '</tr></thead><tbody>';
    (r.expense || []).forEach(function (row) {
      html += '<tr>' + td(esc(row.code)) + td(esc(row.name)) + td(faNum(row.amount)) + '</tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  function buildBsHtml(r) {
    r = r || {};
    function sec(title, list, total) {
      var h = '<h4>' + esc(title) + ' — ' + faNum(total) + '</h4>';
      h += '<table style="width:100%;border-collapse:collapse"><thead><tr>' + th('کد') + th('نام') + th('مانده') + '</tr></thead><tbody>';
      (list || []).forEach(function (row) {
        h += '<tr>' + td(esc(row.code)) + td(esc(row.name || '')) +
          td(faNum(row.balance != null ? row.balance : row.amount)) + '</tr>';
      });
      return h + '</tbody></table>';
    }
    return '<h3 style="color:#0f172a">ترازنامه</h3>' +
      sec('دارایی‌ها', r.assets || r.asset, r.totalAssets) +
      sec('بدهی‌ها', r.liabilities || r.liability, r.totalLiabilities) +
      sec('حقوق صاحبان سهام', r.equity, r.totalEquity);
  }

  function buildJournalHtml(r) {
    r = r || {};
    var rows = r.rows || [];
    var html = '<h3 style="color:#0f172a">دفتر روزنامه</h3><p>ردیف: ' + rows.length +
      ' | بدهکار ' + faNum(r.totalDebit) + ' | بستانکار ' + faNum(r.totalCredit) + '</p>';
    html += '<table style="width:100%;border-collapse:collapse"><thead><tr>' +
      th('شماره') + th('تاریخ') + th('شرح') + th('کد') + th('بدهکار') + th('بستانکار') + '</tr></thead><tbody>';
    rows.forEach(function (row) {
      html += '<tr>' + td(esc(row.number)) + td(esc(row.dateFa || '')) +
        td(esc(row.description || row.lineDesc || '')) + td(esc(row.code)) +
        td(faNum(row.debit)) + td(faNum(row.credit)) + '</tr>';
    });
    if (!rows.length) html += '<tr><td colspan="6" style="border:1px solid #cbd5e1;padding:8px;text-align:center">موردی نیست</td></tr>';
    return html + '</tbody></table>';
  }

  function buildGlHtml(r) {
    r = r || {};
    var sections = r.sections || [];
    var html = '<h3 style="color:#0f172a">دفتر کل</h3><p>حساب‌ها: ' + (r.accountCount || sections.length) + '</p>';
    sections.forEach(function (sec) {
      html += '<h4>' + esc(sec.code) + ' — ' + esc(sec.name) + ' (مانده ' + faNum(sec.balance) + ')</h4>';
      html += '<table style="width:100%;border-collapse:collapse"><thead><tr>' +
        th('شماره') + th('تاریخ') + th('شرح') + th('بدهکار') + th('بستانکار') + th('مانده') + '</tr></thead><tbody>';
      (sec.entries || []).forEach(function (e) {
        html += '<tr>' + td(esc(e.number)) + td(esc(e.dateFa || '')) +
          td(esc(e.description || e.lineDesc || '')) + td(faNum(e.debit)) +
          td(faNum(e.credit)) + td(faNum(e.runningBalance)) + '</tr>';
      });
      if (!(sec.entries || []).length) html += '<tr><td colspan="6" style="border:1px solid #cbd5e1;padding:6px">بدون گردش</td></tr>';
      html += '</tbody></table>';
    });
    if (!sections.length) html += '<p>حسابی با گردش یافت نشد.</p>';
    return html;
  }

  function buildLedgerHtml(r) {
    r = r || {};
    var html = '<h3 style="color:#0f172a">معین ' + esc(r.code) + '</h3><p>مانده: ' + faNum(r.balance) + '</p>';
    html += '<table style="width:100%;border-collapse:collapse"><thead><tr>' +
      th('شماره') + th('تاریخ') + th('شرح') + th('بدهکار') + th('بستانکار') + th('مانده') + '</tr></thead><tbody>';
    (r.entries || []).forEach(function (e) {
      html += '<tr>' + td(esc(e.number)) + td(esc(e.dateFa || '')) +
        td(esc(e.description || e.lineDesc || '')) + td(faNum(e.debit)) +
        td(faNum(e.credit)) + td(faNum(e.runningBalance)) + '</tr>';
    });
    if (!(r.entries || []).length) html += '<tr><td colspan="6" style="border:1px solid #cbd5e1;padding:8px">گردشی نیست</td></tr>';
    return html + '</tbody></table>';
  }

  function buildReconcileHtml(r) {
    r = r || {};
    var L = r.ledger || {}, M = r.modules || {}, D = r.diffs || {};
    return '<h3 style="color:#0f172a">تطبیق بانک / صندوق</h3><table style="width:100%;border-collapse:collapse">' +
      '<tr>' + td('بانک دفتر') + td(faNum(L.bank1102)) + '</tr>' +
      '<tr>' + td('بانک ماژول') + td(faNum(M.bank)) + '</tr>' +
      '<tr>' + td('اختلاف بانک') + td(faNum(D.bank)) + '</tr>' +
      '<tr>' + td('صندوق دفتر') + td(faNum(L.cash1101)) + '</tr>' +
      '<tr>' + td('صندوق ماژول') + td(faNum(M.cashbox)) + '</tr>' +
      '<tr>' + td('اختلاف صندوق') + td(faNum(D.cash)) + '</tr></table>';
  }

  function loadReconcile() {
    var box = document.getElementById('repBox');
    if (!token()) { box.innerHTML = '<p class="empty">وارد شوید</p>'; return; }
    box.innerHTML = '<p class="empty">…</p>';
    api('/api/accounting/bank-reconcile/suggest').then(function (r) {
      lastReport = { kind: 'reconcile', data: r };
      var html = buildReconcileHtml(r);
      if (!r.balanced) {
        (r.suggestions || []).forEach(function (s) {
          html += '<div style="margin:12px 0;padding:10px;border:1px solid #64748b">' +
            esc(s.message) + ' — ' + faNum(s.amount) +
            ' <button type="button" data-kind="' + esc(s.kind) + '">ثبت تعدیل</button></div>';
        });
      } else html += '<p>هم‌خوان است.</p>';
      box.innerHTML = html;
      box.querySelectorAll('button[data-kind]').forEach(function (btn) {
        btn.onclick = function () {
          if (!confirm('ثبت سند تعدیل؟')) return;
          api('/api/accounting/bank-reconcile/apply', {
            method: 'POST', body: { kind: btn.getAttribute('data-kind'), confirm: true, post: true }
          }).then(function () { loadReconcile(); }).catch(function (e) { alert(e.message || e); });
        };
      });
    }).catch(function (e) {
      lastReport = null;
      box.innerHTML = '<p class="empty">خطا: ' + esc(e.message || e) + '</p>';
    });
  }

  function printReport() {
    if (!lastReport || !lastReport.data) { alert('ابتدا گزارش را بارگذاری کنید'); return; }
    var kind = lastReport.kind, r = lastReport.data, bodyHtml = '';
    if (kind === 'trial-balance') bodyHtml = buildTbHtml(r);
    else if (kind === 'profit-loss') bodyHtml = buildPlHtml(r);
    else if (kind === 'balance-sheet') bodyHtml = buildBsHtml(r);
    else if (kind === 'journal') bodyHtml = buildJournalHtml(r);
    else if (kind === 'general-ledger') bodyHtml = buildGlHtml(r);
    else if (kind === 'ledger') bodyHtml = buildLedgerHtml(r);
    else if (kind === 'reconcile') bodyHtml = buildReconcileHtml(r);
    else { alert('چاپ پشتیبانی نمی‌شود'); return; }

    var titleMap = {
      'trial-balance': 'تراز آزمایشی', 'profit-loss': 'سود و زیان', 'balance-sheet': 'ترازنامه',
      'journal': 'دفتر روزنامه', 'general-ledger': 'دفتر کل', 'ledger': 'دفتر معین', 'reconcile': 'تطبیق بانک'
    };
    var titleFa = titleMap[kind] || 'گزارش';
    var from = (document.getElementById('repFrom') || {}).value || (r.from || '—');
    var to = (document.getElementById('repTo') || {}).value || (r.to || '—');
    var printedAt = new Date().toLocaleString('fa-IR');

    var html = '<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>' +
      esc(titleFa) + '</title><style>' +
      'html,body{background:#fff!important;color:#111!important;font-family:Tahoma,Arial,sans-serif;padding:20px;margin:0}' +
      'table{width:100%;border-collapse:collapse}th,td{border:1px solid #94a3b8;padding:6px;text-align:right;color:#111}' +
      'th{background:#e2e8f0}h3,h4{color:#0f172a}' +
      '.head{border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:14px;display:flex;justify-content:space-between}' +
      '.foot{margin-top:24px;border-top:1px dashed #94a3b8;padding-top:8px;font-size:11px;color:#475569}' +
      '</style></head><body>' +
      '<div class="head"><div><strong style="font-size:18px">' + esc(companyMeta.name) +
      '</strong><div>' + esc(titleFa) + '</div></div>' +
      '<div style="text-align:left;font-size:12px">بازه: ' + esc(from) + ' تا ' + esc(to) +
      '<br>چاپ: ' + esc(printedAt) + '</div></div>' +
      bodyHtml +
      '<div class="foot">سامانه یکپارچه هوشمند مالی و اداری</div>' +
      '<script>window.onload=function(){setTimeout(function(){window.focus();window.print();},400);};<\/script>' +
      '</body></html>';

    var w = window.open('', '_blank');
    if (!w) { alert('پاپ‌آپ مسدود است'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }

  function exportCsv() {
    if (!lastReport || !lastReport.data) { alert('ابتدا گزارش را بارگذاری کنید'); return; }
    var kind = lastReport.kind, r = lastReport.data, rows = [];
    if (kind === 'trial-balance') {
      rows.push(['code', 'name', 'debit', 'credit', 'balance']);
      (r.rows || []).forEach(function (x) { rows.push([x.code, x.name || '', x.debit, x.credit, x.balance]); });
    } else if (kind === 'journal') {
      rows.push(['number', 'date', 'description', 'code', 'debit', 'credit']);
      (r.rows || []).forEach(function (x) {
        rows.push([x.number, x.dateFa || '', x.description || '', x.code, x.debit, x.credit]);
      });
    } else if (kind === 'general-ledger') {
      rows.push(['account', 'name', 'number', 'date', 'description', 'debit', 'credit', 'running']);
      (r.sections || []).forEach(function (sec) {
        (sec.entries || []).forEach(function (e) {
          rows.push([sec.code, sec.name, e.number, e.dateFa || '', e.description || '', e.debit, e.credit, e.runningBalance]);
        });
      });
    } else if (kind === 'ledger') {
      rows.push(['number', 'date', 'description', 'debit', 'credit', 'running']);
      (r.entries || []).forEach(function (e) {
        rows.push([e.number, e.dateFa || '', e.description || '', e.debit, e.credit, e.runningBalance]);
      });
    } else if (kind === 'profit-loss') {
      rows.push(['section', 'code', 'name', 'amount']);
      (r.income || []).forEach(function (x) { rows.push(['income', x.code, x.name, x.amount]); });
      (r.expense || []).forEach(function (x) { rows.push(['expense', x.code, x.name, x.amount]); });
    } else if (kind === 'balance-sheet') {
      rows.push(['section', 'code', 'name', 'balance']);
      function add(sec, list) {
        (list || []).forEach(function (x) {
          rows.push([sec, x.code, x.name || '', x.balance != null ? x.balance : x.amount]);
        });
      }
      add('asset', r.assets || r.asset);
      add('liability', r.liabilities || r.liability);
      add('equity', r.equity);
    } else { alert('CSV نیست'); return; }
    var csv = rows.map(function (line) {
      return line.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'accounting-' + kind + '.csv';
    a.click();
  }

  function boot() {
    ensurePanel();
    ensureBtn();
    wireSidebar();
    loadCompanyMeta();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 400);
  setTimeout(boot, 1500);
  setTimeout(boot, 3500);
})();
