/**
 * Mini panel for accounting.html — link + quick request/confirm to Orchestrator
 * Include: <script src="accounting-orch-panel.js"></script>
 */
(function () {
  'use strict';

  var TOKEN_KEY = 'orch_jwt_token';
  var pendingToken = null;

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function headers() {
    var h = { 'Content-Type': 'application/json; charset=utf-8' };
    var t = getToken();
    if (t) h['Authorization'] = 'Bearer ' + t;
    return h;
  }

  async function api(path, method, body) {
    var opt = { method: method || 'GET', headers: headers() };
    if (body != null) opt.body = JSON.stringify(body);
    var res = await fetch(path, opt);
    var data = await res.json().catch(function () {
      return { ok: false, error: 'invalid json' };
    });
    if (!res.ok) {
      var err = new Error((data && (data.error || data.message)) || String(res.status));
      err.data = data;
      throw err;
    }
    return data;
  }

  function el(tag, attrs, html) {
    var n = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'style' && typeof attrs[k] === 'object') {
          Object.assign(n.style, attrs[k]);
        } else if (k === 'className') n.className = attrs[k];
        else n.setAttribute(k, attrs[k]);
      });
    }
    if (html != null) n.innerHTML = html;
    return n;
  }

  function mount() {
    if (document.getElementById('orch-mini-panel')) return;

    var box = el('div', {
      id: 'orch-mini-panel',
      style: {
        margin: '16px',
        padding: '14px',
        border: '1px solid #334155',
        borderRadius: '12px',
        background: '#0f172a',
        color: '#e2e8f0',
        fontFamily: 'Tahoma, sans-serif'
      }
    });

    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">' +
      '<strong style="color:#7dd3fc">🤖 Orchestrator</strong>' +
      '<a href="orchestrator.html" style="color:#7dd3fc;font-size:12px">کنسول کامل</a>' +
      '</div>' +
      '<textarea id="orch-mini-text" rows="2" placeholder="مثال: یک هزینه ۱ میلیون تومانی برای خرید کاغذ ثبت کن" ' +
      'style="width:100%;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#e2e8f0;font-family:inherit;font-size:12px"></textarea>' +
      '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">' +
      '<button type="button" id="orch-mini-send" style="padding:6px 12px;border:none;border-radius:8px;background:#2563eb;color:#fff;font-weight:700;cursor:pointer;font-family:inherit">ارسال</button>' +
      '<button type="button" id="orch-mini-ok" style="padding:6px 12px;border:none;border-radius:8px;background:#166534;color:#bbf7d0;font-weight:700;cursor:pointer;font-family:inherit;display:none">تأیید</button>' +
      '<button type="button" id="orch-mini-no" style="padding:6px 12px;border:none;border-radius:8px;background:#7f1d1d;color:#fecaca;font-weight:700;cursor:pointer;font-family:inherit;display:none">رد</button>' +
      '<button type="button" id="orch-mini-exp" style="padding:6px 12px;border:none;border-radius:8px;background:#334155;color:#e2e8f0;font-weight:700;cursor:pointer;font-family:inherit">هزینه‌ها</button>' +
      '</div>' +
      '<div id="orch-mini-msg" style="margin-top:8px;font-size:12px;color:#94a3b8;line-height:1.5">برای درخواست‌های حساس باید در کنسول کامل وارد شوید (JWT).</div>';

    var host =
      document.getElementById('orch-expenses-box') ||
      document.querySelector('.main') ||
      document.body;
    if (host.id === 'orch-expenses-box') host.parentNode.insertBefore(box, host);
    else host.appendChild(box);

    var msg = document.getElementById('orch-mini-msg');
    var btnOk = document.getElementById('orch-mini-ok');
    var btnNo = document.getElementById('orch-mini-no');

    function showConfirm(show) {
      btnOk.style.display = show ? 'inline-block' : 'none';
      btnNo.style.display = show ? 'inline-block' : 'none';
    }

    document.getElementById('orch-mini-send').onclick = async function () {
      var text = (document.getElementById('orch-mini-text').value || '').trim();
      if (!text) {
        msg.textContent = 'متن خالی است';
        return;
      }
      try {
        var data = await api('/api/orchestrator/request', 'POST', { text: text });
        msg.textContent = data.message || data.type || JSON.stringify(data);
        if (data.type === 'confirmation_required' && data.token) {
          pendingToken = data.token;
          showConfirm(true);
        } else {
          pendingToken = null;
          showConfirm(false);
        }
      } catch (e) {
        msg.textContent = e.message || 'خطا';
        if (String(e.message).indexOf('وارد') >= 0) {
          msg.textContent += ' — ابتدا از orchestrator.html وارد شوید.';
        }
      }
    };

    async function confirm(approved) {
      if (!pendingToken) return;
      try {
        var data = await api('/api/orchestrator/confirm', 'POST', {
          token: pendingToken,
          approved: !!approved
        });
        msg.textContent = data.message || data.type;
        pendingToken = null;
        showConfirm(false);
        if (typeof window.loadOrchExpenses === 'function') window.loadOrchExpenses();
      } catch (e) {
        msg.textContent = e.message || 'خطا در تأیید';
      }
    }

    btnOk.onclick = function () {
      confirm(true);
    };
    btnNo.onclick = function () {
      confirm(false);
    };

    document.getElementById('orch-mini-exp').onclick = async function () {
      try {
        if (typeof window.loadOrchExpenses === 'function') {
          window.loadOrchExpenses();
          msg.textContent = 'جدول هزینه‌ها به‌روز شد';
          return;
        }
        var data = await api('/api/orchestrator/expenses', 'GET');
        msg.textContent = 'تعداد هزینه: ' + (data.total != null ? data.total : (data.items || []).length);
      } catch (e) {
        msg.textContent = e.message || 'خطا';
      }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
