(function () {
  'use strict';

  var TOKEN_KEY = 'orch_jwt_token';
  var pendingToken = null;

  function $(id) {
    return document.getElementById(id);
  }

  function toast(msg, err) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast show' + (err ? ' err' : '');
    setTimeout(function () {
      el.className = 'toast';
    }, 2800);
  }

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function setToken(t) {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch (_) {}
    var v = $('tokenView');
    if (v) v.value = t ? t.slice(0, 28) + '…' : '';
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
      var err = new Error((data && (data.error || data.message)) || res.statusText || 'error');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function showOut(obj) {
    var el = $('out');
    if (!el) return;
    el.textContent = typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2);
  }

  function showPending(data) {
    var box = $('pendingBox');
    if (!box) return;
    if (data && data.type === 'confirmation_required' && data.token) {
      pendingToken = data.token;
      box.classList.add('show');
      $('pendingMsg').textContent = data.message || 'نیاز به تأیید';
      $('pendingMeta').textContent =
        'intent: ' +
        (data.intent || '—') +
        ' | correlation: ' +
        (data.correlationId || '—') +
        ' | انقضا: ' +
        (data.expiresInSeconds || 300) +
        'ث';
    } else {
      pendingToken = null;
      box.classList.remove('show');
    }
  }

  async function loadStatus() {
    try {
      var st = await api('/api/orchestrator/status', 'GET');
      $('kAgents').textContent = (st.agents && st.agents.length) || 0;
      $('kPending').textContent = st.pendingConfirmations != null ? st.pendingConfirmations : '—';
      var tb = $('agentRows');
      if (tb) {
        tb.innerHTML = (st.agents || [])
          .map(function (a) {
            var caps = Array.isArray(a.capabilities)
              ? a.capabilities.join(', ')
              : String(a.capabilities || '');
            return (
              '<tr><td>' +
              (a.name || a.agentId) +
              '</td><td style="font-size:.65rem;color:#94a3b8">' +
              caps +
              '</td></tr>'
            );
          })
          .join('');
      }
      return st;
    } catch (e) {
      toast(e.message || 'خطای وضعیت', true);
      showOut({ error: e.message, data: e.data });
    }
  }

  async function loadExpenses() {
    try {
      var data = await api('/api/orchestrator/expenses', 'GET');
      $('kExp').textContent = data.total != null ? data.total : (data.items || []).length;
      showOut(data);
      toast('لیست هزینه‌ها بارگذاری شد');
    } catch (e) {
      toast(e.message, true);
      showOut({ error: e.message });
    }
  }

  async function loadAudit() {
    try {
      var data = await api('/api/orchestrator/audit', 'GET');
      showOut(data);
      toast('ممیزی بارگذاری شد');
    } catch (e) {
      toast(e.message, true);
    }
  }

  async function sendRequest() {
    var text = ($('reqText').value || '').trim();
    if (!text) {
      toast('متن درخواست خالی است', true);
      return;
    }
    try {
      var data = await api('/api/orchestrator/request', 'POST', { text: text });
      showOut(data);
      showPending(data);
      if (data.type === 'completed') toast(data.message || 'انجام شد');
      else if (data.type === 'confirmation_required') toast('منتظر تأیید شما');
      else toast(data.message || data.type || 'پاسخ دریافت شد');
      loadStatus();
    } catch (e) {
      toast(e.message, true);
      showOut({ error: e.message, data: e.data });
    }
  }

  async function confirm(approved) {
    if (!pendingToken) {
      toast('توکن تأیید موجود نیست', true);
      return;
    }
    try {
      var data = await api('/api/orchestrator/confirm', 'POST', {
        token: pendingToken,
        approved: !!approved,
        userId: 'admin'
      });
      showOut(data);
      showPending(null);
      toast(data.message || (approved ? 'تأیید شد' : 'رد شد'), data.type === 'error');
      loadStatus();
      if (approved) loadExpenses();
    } catch (e) {
      toast(e.message, true);
      showOut({ error: e.message, data: e.data });
    }
  }

  async function doLogin() {
    try {
      var body = {
        user: ($('user').value || '').trim(),
        pass: $('pass').value || '',
        pin: ($('pin').value || '').trim()
      };
      var res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      var data = await res.json();
      if (!res.ok || !data.token) {
        throw new Error((data && data.error) || 'ورود ناموفق');
      }
      setToken(data.token);
      toast('ورود موفق');
      $('authNote').textContent =
        'توکن ذخیره شد. نقش: ' + ((data.user && data.user.role) || '—');
      loadStatus();
    } catch (e) {
      toast(e.message, true);
    }
  }

  function bind() {
    setToken(getToken());
    if ($('btnLogin')) $('btnLogin').onclick = doLogin;
    if ($('btnClearTok'))
      $('btnClearTok').onclick = function () {
        setToken('');
        toast('توکن پاک شد');
      };
    if ($('btnStatus')) $('btnStatus').onclick = loadStatus;
    if ($('btnSend')) $('btnSend').onclick = sendRequest;
    if ($('btnExp')) $('btnExp').onclick = loadExpenses;
    if ($('btnAudit')) $('btnAudit').onclick = loadAudit;
    if ($('btnApprove'))
      $('btnApprove').onclick = function () {
        confirm(true);
      };
    if ($('btnReject'))
      $('btnReject').onclick = function () {
        confirm(false);
      };
    loadStatus();
    loadExpenses().catch(function () {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
