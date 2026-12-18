/** UI قفل دوره — دکمه همیشه可见 روی بنر و ناو */
(function () {
  'use strict';
  if (window.__acctPeriodLockUiV2) return;
  window.__acctPeriodLockUiV2 = true;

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

  function showPanel() {
    ensurePanel();
    document.querySelectorAll('.panel').forEach(function (p) { p.classList.remove('on'); });
    var panel = document.getElementById('p-period-lock');
    if (panel) {
      panel.classList.add('on');
      loadLocks();
      try { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }
  }

  function ensurePanel() {
    if (document.getElementById('p-period-lock')) return;
    var main = document.querySelector('main.main') || document.querySelector('main') || document.body;

    var panel = document.createElement('div');
    panel.className = 'panel';
    panel.id = 'p-period-lock';
    panel.innerHTML =
      '<div class="card has-exit" style="padding:14px">' +
      '<button type="button" class="btn-form-exit" id="btnLockExit">خروج</button>' +
      '<h2 style="margin-bottom:8px">قفل دوره مالی</h2>' +
      '<p class="note">در بازه قفل‌شده ثبت سند جدید و قطعی‌سازی مجاز نیست. فقط مدیر.</p>' +
      '<div class="filter-box" style="margin-top:10px">' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
      '<div><label>از تاریخ (میلادی)</label><input id="lockFrom" type="date" style="width:100%"></div>' +
      '<div><label>تا تاریخ (میلادی)</label><input id="lockTo" type="date" style="width:100%"></div>' +
      '</div>' +
      '<div style="margin-top:8px"><label>توضیح</label><input id="lockNote" placeholder="مثلاً بستن آذر ۱۴۰۴" style="width:100%"></div>' +
      '<div style="margin-top:10px">' +
      '<button type="button" class="btn btn-p" id="btnLockAdd">اعمال قفل</button> ' +
      '<button type="button" class="btn btn-g" id="btnLockRefresh">بروزرسانی لیست</button>' +
      '</div></div>' +
      '<div id="lockList" style="margin-top:12px"></div>' +
      '</div>';
    main.appendChild(panel);

    document.getElementById('btnLockExit').onclick = function () {
      panel.classList.remove('on');
      var dash = document.getElementById('p-dash');
      if (dash) dash.classList.add('on');
    };
    document.getElementById('btnLockAdd').onclick = addLock;
    document.getElementById('btnLockRefresh').onclick = loadLocks;
  }

  function ensureButtons() {
    // 1) engine banner
    var bar = document.getElementById('acct-engine-banner');
    if (bar && !document.getElementById('btnOpenPeriodLock')) {
      var b = document.createElement('button');
      b.type = 'button';
      b.id = 'btnOpenPeriodLock';
      b.textContent = 'قفل دوره';
      b.style.cssText = 'margin-right:6px;padding:4px 10px;cursor:pointer;font-weight:700';
      b.onclick = showPanel;
      bar.appendChild(b);
    }

    // 2) top nav — next to خروج if possible
    if (!document.getElementById('btnOpenPeriodLockNav')) {
      var nav = document.querySelector('header .nav') || document.querySelector('.nav');
      var host = nav || document.querySelector('header');
      if (host) {
        var b2 = document.createElement('button');
        b2.type = 'button';
        b2.id = 'btnOpenPeriodLockNav';
        b2.textContent = 'قفل دوره';
        b2.className = 'nb';
        b2.style.cssText = 'margin:0 4px;padding:7px 11px;border-radius:999px;border:1px solid #334155;background:#7c3aed;color:#fff;font-weight:700;cursor:pointer;font-size:.72rem';
        b2.onclick = showPanel;
        host.appendChild(b2);
      }
    }

    // 3) dashboard card action
    if (!document.getElementById('btnOpenPeriodLockDash')) {
      var dash = document.getElementById('p-dash');
      var actions = dash && dash.querySelector('.form-actions');
      if (actions) {
        var b3 = document.createElement('button');
        b3.type = 'button';
        b3.id = 'btnOpenPeriodLockDash';
        b3.className = 'btn btn-g';
        b3.textContent = 'قفل دوره';
        b3.onclick = showPanel;
        actions.appendChild(b3);
      }
    }

    // 4) side menu best-effort
    if (!document.getElementById('nav-period-lock')) {
      var side = document.querySelector('.side');
      if (side) {
        var sub = side.querySelector('.block .sub');
        if (sub) {
          var b4 = document.createElement('button');
          b4.type = 'button';
          b4.id = 'nav-period-lock';
          b4.textContent = 'قفل دوره';
          b4.onclick = showPanel;
          sub.appendChild(b4);
        }
      }
    }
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
      var html = '<table class="sheet" style="width:100%"><thead><tr><th>از</th><th>تا</th><th>توضیح</th><th>توسط</th><th></th></tr></thead><tbody>';
      items.forEach(function (x) {
        html += '<tr><td>' + (x.from || '').slice(0, 10) + '</td><td>' + (x.to || '').slice(0, 10) +
          '</td><td>' + (x.note || '') + '</td><td>' + (x.by || '') +
          '</td><td><button type="button" class="btn btn-b btn-unlock" data-id="' + x.id + '">برداشتن</button></td></tr>';
      });
      html += '</tbody></table>';
      box.innerHTML = html;
      box.querySelectorAll('.btn-unlock').forEach(function (btn) {
        btn.onclick = function () {
          var id = btn.getAttribute('data-id');
          if (!confirm('قفل برداشته شود؟')) return;
          api('/api/accounting/period-locks/' + encodeURIComponent(id), { method: 'DELETE' })
            .then(loadLocks)
            .catch(function (err) { alert(err.message || err); });
        };
      });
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

  function boot() {
    ensurePanel();
    ensureButtons();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 600);
  setTimeout(boot, 1500);
  setTimeout(boot, 3000);
})();
