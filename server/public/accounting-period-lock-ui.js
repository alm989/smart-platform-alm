/** UI قفل دوره */
(function () {
  'use strict';
  if (window.__acctPeriodLockUi) return;
  window.__acctPeriodLockUi = true;

  var TOKEN_KEYS = ['smart_suite_api_token', 'ss_token'];

  function token() {
    for (var i = 0; i < TOKEN_KEYS.length; i++) {
      try { var t = sessionStorage.getItem(TOKEN_KEYS[i]); if (t) return t; } catch (e) {}
    }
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
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function ensurePanel() {
    if (document.getElementById('p-period-lock')) return;
    var main = document.querySelector('main.main');
    if (!main) return;

    var panel = document.createElement('div');
    panel.className = 'panel';
    panel.id = 'p-period-lock';
    panel.innerHTML =
      '<div class="card has-exit">' +
      '<button type="button" class="btn-form-exit" data-panel="p-dash">خروج</button>' +
      '<h2>قفل دوره مالی</h2>' +
      '<p class="note">در بازه قفل‌شده ثبت سند جدید و قطعی‌سازی مجاز نیست. فقط مدیر.</p>' +
      '<div class="filter-box">' +
      '<div class="row">' +
      '<div><label>از تاریخ (میلادی)</label><input id="lockFrom" type="date"></div>' +
      '<div><label>تا تاریخ (میلادی)</label><input id="lockTo" type="date"></div>' +
      '</div>' +
      '<div><label>توضیح</label><input id="lockNote" placeholder="مثلاً بستن آذر ۱۴۰۴"></div>' +
      '<button type="button" class="btn btn-p" id="btnLockAdd">اعمال قفل</button> ' +
      '<button type="button" class="btn btn-g" id="btnLockRefresh">بروزرسانی لیست</button>' +
      '</div>' +
      '<div id="lockList"></div>' +
      '</div>';
    main.appendChild(panel);

    // menu under settings or reports
    var side = document.querySelector('.side');
    if (side && !document.getElementById('nav-period-lock')) {
      var blocks = side.querySelectorAll('.block');
      for (var i = 0; i < blocks.length; i++) {
        var hd = blocks[i].querySelector('.hd');
        if (hd && /(تنظیم|گزارش|امکان)/.test(hd.textContent || '')) {
          var sub = blocks[i].querySelector('.sub');
          if (sub) {
            var b = document.createElement('button');
            b.type = 'button';
            b.id = 'nav-period-lock';
            b.setAttribute('data-panel', 'p-period-lock');
            b.textContent = 'قفل دوره';
            sub.appendChild(b);
            break;
          }
        }
      }
    }

    document.getElementById('btnLockAdd').onclick = addLock;
    document.getElementById('btnLockRefresh').onclick = loadLocks;

    document.addEventListener('click', function (e) {
      var t = e.target;
      if (t && t.getAttribute && t.getAttribute('data-panel') === 'p-period-lock') {
        document.querySelectorAll('.panel').forEach(function (p) { p.classList.remove('on'); });
        panel.classList.add('on');
        loadLocks();
      }
      if (t && t.classList && t.classList.contains('btn-unlock')) {
        var id = t.getAttribute('data-id');
        if (!id) return;
        if (!confirm('قفل برداشته شود؟')) return;
        api('/api/accounting/period-locks/' + encodeURIComponent(id), { method: 'DELETE' })
          .then(function () { loadLocks(); })
          .catch(function (err) { alert(err.message || err); });
      }
    });
  }

  function loadLocks() {
    var box = document.getElementById('lockList');
    if (!box) return;
    if (!token()) {
      box.innerHTML = '<p class="empty">وارد شوید</p>';
      return;
    }
    api('/api/accounting/period-locks').then(function (r) {
      var items = r.items || [];
      if (!items.length) {
        box.innerHTML = '<p class="empty">هیچ قفلی فعال نیست</p>';
        return;
      }
      var html = '<table class="sheet"><thead><tr><th>از</th><th>تا</th><th>توضیح</th><th>توسط</th><th></th></tr></thead><tbody>';
      items.forEach(function (x) {
        html += '<tr><td>' + (x.from || '').slice(0, 10) + '</td><td>' + (x.to || '').slice(0, 10) +
          '</td><td>' + (x.note || '') + '</td><td>' + (x.by || '') +
          '</td><td><button type="button" class="btn btn-b btn-unlock" data-id="' + x.id + '">برداشتن</button></td></tr>';
      });
      html += '</tbody></table>';
      box.innerHTML = html;
    }).catch(function (e) {
      box.innerHTML = '<p class="empty">خطا: ' + (e.message || e) + '</p>';
    });
  }

  function addLock() {
    if (!token()) return alert('وارد شوید');
    var from = (document.getElementById('lockFrom') || {}).value;
    var to = (document.getElementById('lockTo') || {}).value;
    var note = (document.getElementById('lockNote') || {}).value;
    if (!from || !to) return alert('از تاریخ و تا تاریخ را وارد کنید');
    api('/api/accounting/period-locks', {
      method: 'POST',
      body: { from: from, to: to, note: note }
    }).then(function () {
      loadLocks();
      alert('قفل اعمال شد');
    }).catch(function (e) {
      alert(e.message || e);
    });
  }

  function boot() { ensurePanel(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 1000);
})();
