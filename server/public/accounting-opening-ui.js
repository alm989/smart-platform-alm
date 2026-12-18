/** UI سند افتتاحیه */
(function () {
  'use strict';
  if (window.__acctOpeningUi) return;
  window.__acctOpeningUi = true;

  var TOKEN_KEYS = ['smart_suite_api_token', 'ss_token'];
  var rows = [];

  function token() {
    for (var i = 0; i < TOKEN_KEYS.length; i++) {
      try { var t = sessionStorage.getItem(TOKEN_KEYS[i]); if (t) return t; } catch (e) {}
    }
    return '';
  }

  function faNum(n) {
    var x = Math.round(Number(String(n).replace(/,/g, '')) || 0);
    try { return x.toLocaleString('en-US'); } catch (e) {
      return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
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

  function showPanel() {
    ensurePanel();
    document.querySelectorAll('.panel').forEach(function (p) { p.classList.remove('on'); });
    var panel = document.getElementById('p-opening');
    if (panel) {
      panel.classList.add('on');
      try { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }
  }

  function ensurePanel() {
    if (document.getElementById('p-opening')) return;
    var main = document.querySelector('main.main') || document.querySelector('main') || document.body;

    var panel = document.createElement('div');
    panel.className = 'panel';
    panel.id = 'p-opening';
    panel.innerHTML =
      '<div class="card has-exit" style="padding:14px">' +
      '<button type="button" class="btn-form-exit" id="btnOpenExit">خروج</button>' +
      '<h2>سند افتتاحیه</h2>' +
      '<p class="note">مانده اولیه حساب‌های ترازنامه‌ای را وارد کنید. اختلاف خودکار به حساب سرمایه (۳۱۰۱) می‌رود. فقط مدیر.</p>' +
      '<div class="filter-box">' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">' +
      '<div><label>تاریخ (میلادی)</label><input id="openDate" type="date" style="width:100%"></div>' +
      '<div><label>حساب تعادل</label><input id="openEquity" value="3101" style="width:100%"></div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:100px 1fr 120px 90px 80px;gap:6px;align-items:end;margin-bottom:8px">' +
      '<div><label>کد</label><input id="oCode" placeholder="1101"></div>' +
      '<div><label>شرح</label><input id="oName" placeholder="اختیاری"></div>' +
      '<div><label>مبلغ</label><input id="oAmt" placeholder="0"></div>' +
      '<div><label>طرف</label><select id="oSide"><option value="">خودکار</option><option value="debit">بدهکار</option><option value="credit">بستانکار</option></select></div>' +
      '<button type="button" class="btn btn-p" id="btnOAdd">+</button>' +
      '</div>' +
      '<div style="margin:8px 0">' +
      '<button type="button" class="btn btn-g" id="btnOSuggest">پیشنهاد از ترازنامه فعلی</button> ' +
      '<button type="button" class="btn btn-ok" id="btnOSave">ثبت افتتاحیه (قطعی)</button>' +
      '</div>' +
      '<div id="openRows"></div>' +
      '</div>';
    main.appendChild(panel);

    document.getElementById('btnOpenExit').onclick = function () {
      panel.classList.remove('on');
      var dash = document.getElementById('p-dash');
      if (dash) dash.classList.add('on');
    };
    document.getElementById('btnOAdd').onclick = addRow;
    document.getElementById('btnOSuggest').onclick = suggest;
    document.getElementById('btnOSave').onclick = saveOpening;

    try {
      document.getElementById('openDate').value = new Date().toISOString().slice(0, 10);
    } catch (e) {}
  }

  function ensureButtons() {
    var bar = document.getElementById('acct-engine-banner');
    if (bar && !document.getElementById('btnOpenOpening')) {
      var b = document.createElement('button');
      b.type = 'button';
      b.id = 'btnOpenOpening';
      b.textContent = 'افتتاحیه';
      b.style.cssText = 'margin-right:6px;padding:4px 10px;cursor:pointer;font-weight:700';
      b.onclick = showPanel;
      bar.appendChild(b);
    }
    if (!document.getElementById('btnOpenOpeningNav')) {
      var host = document.querySelector('header .nav') || document.querySelector('.nav') || document.querySelector('header');
      if (host) {
        var b2 = document.createElement('button');
        b2.type = 'button';
        b2.id = 'btnOpenOpeningNav';
        b2.textContent = 'افتتاحیه';
        b2.style.cssText = 'margin:0 4px;padding:7px 11px;border-radius:999px;border:1px solid #334155;background:#0d9488;color:#fff;font-weight:700;cursor:pointer;font-size:.72rem';
        b2.onclick = showPanel;
        host.appendChild(b2);
      }
    }
  }

  function renderRows() {
    var box = document.getElementById('openRows');
    if (!box) return;
    if (!rows.length) {
      box.innerHTML = '<p class="empty">ردیفی اضافه نشده</p>';
      return;
    }
    var html = '<table class="sheet" style="width:100%"><thead><tr><th>کد</th><th>شرح</th><th>طرف</th><th>مبلغ</th><th></th></tr></thead><tbody>';
    var td = 0, tc = 0;
    rows.forEach(function (r, idx) {
      if (r.side === 'credit') tc += r.amount; else td += r.amount;
      html += '<tr><td>' + r.code + '</td><td>' + (r.name || '') + '</td><td>' +
        (r.side === 'credit' ? 'بستانکار' : (r.side === 'debit' ? 'بدهکار' : 'خودکار')) +
        '</td><td>' + faNum(r.amount) +
        '</td><td><button type="button" data-i="' + idx + '" class="btn btn-b btn-orm">×</button></td></tr>';
    });
    html += '</tbody><tfoot><tr><td colspan="3">جمع بدهکار / بستانکار (قبل از تعدیل سرمایه)</td><td>' +
      faNum(td) + ' / ' + faNum(tc) + '</td><td></td></tr></tfoot></table>';
    box.innerHTML = html;
    box.querySelectorAll('.btn-orm').forEach(function (btn) {
      btn.onclick = function () {
        rows.splice(Number(btn.getAttribute('data-i')), 1);
        renderRows();
      };
    });
  }

  function addRow() {
    var code = (document.getElementById('oCode') || {}).value;
    var name = (document.getElementById('oName') || {}).value;
    var amt = Number(String((document.getElementById('oAmt') || {}).value || '').replace(/,/g, ''));
    var side = (document.getElementById('oSide') || {}).value;
    if (!code || !amt) return alert('کد و مبلغ لازم است');
    rows.push({ code: String(code).trim(), name: name || '', amount: Math.abs(amt), side: side || '' });
    document.getElementById('oCode').value = '';
    document.getElementById('oName').value = '';
    document.getElementById('oAmt').value = '';
    renderRows();
  }

  function suggest() {
    if (!token()) return alert('وارد شوید');
    api('/api/accounting/opening/suggest').then(function (r) {
      rows = (r.balances || []).map(function (x) {
        return { code: x.code, name: x.name || '', amount: Math.abs(x.amount), side: x.side || '' };
      });
      renderRows();
    }).catch(function (e) { alert(e.message || e); });
  }

  function saveOpening() {
    if (!token()) return alert('وارد شوید');
    if (!rows.length) return alert('حداقل یک ردیف لازم است');
    if (!confirm('سند افتتاحیه قطعی ثبت شود؟')) return;
    var date = (document.getElementById('openDate') || {}).value;
    var equity = (document.getElementById('openEquity') || {}).value || '3101';
    api('/api/accounting/opening', {
      method: 'POST',
      body: {
        confirm: true,
        date: date ? (date + 'T00:00:00.000Z') : undefined,
        equityCode: equity,
        post: true,
        description: 'سند افتتاحیه سال مالی',
        balances: rows.map(function (r) {
          return { code: r.code, amount: r.amount, side: r.side || undefined };
        })
      }
    }).then(function (r) {
      alert('ثبت شد. شماره سند: ' + ((r.voucher && r.voucher.number) || ''));
      rows = [];
      renderRows();
    }).catch(function (e) { alert(e.message || e); });
  }

  function boot() {
    ensurePanel();
    ensureButtons();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 700);
  setTimeout(boot, 1800);
})();
