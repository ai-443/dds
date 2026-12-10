/* ================= Tab switching ================= */
let activeTab = 'main';
const tabButtons = document.querySelectorAll('.tab-btn');
const tabPanels = {
  main: document.getElementById('tab-main'),
  saved: document.getElementById('tab-saved'),
};

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    if (tab === activeTab) return;
    activeTab = tab;
    tabButtons.forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    Object.entries(tabPanels).forEach(([k, el]) =>
      el.classList.toggle('active', k === tab)
    );
    if (tab === 'saved') refreshSavedTable();
    refreshStatus(); // immediately re-poll the visible one
  });
});

/* ================= Helpers ================= */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}
function fmtTime(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString();
}
function fmtAgo(ts) {
  if (!ts) return 'never';
  const d = Math.floor((Date.now() - ts) / 1000);
  if (d < 5) return 'just now';
  if (d < 60) return `${d}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  return `${Math.floor(d / 3600)}h ago`;
}

/* ================= MAIN bot ================= */
async function refreshMainStatus() {
  try {
    const res = await fetch('/api/status');
    renderMain(await res.json());
  } catch {
    document.getElementById('mainStatusText').textContent = '⚠️ Connection error';
  }
}

function renderMain(data) {
  const card = document.getElementById('mainStatusCard');
  const text = document.getElementById('mainStatusText');
  const sub = document.getElementById('mainStatusSub');
  const startBtn = document.getElementById('mainStartBtn');
  const stopBtn = document.getElementById('mainStopBtn');
  const range = document.getElementById('mainWorkerRange');
  const input = document.getElementById('mainWorkerInput');
  const badge = document.getElementById('headerBadge');

  card.classList.toggle('running', data.running);
  card.classList.toggle('stopped', !data.running);
  text.textContent = data.running ? '🟢 MAIN BOT RUNNING' : '🔴 MAIN BOT STOPPED';
  sub.textContent = data.running
    ? `${data.workers} workers active · random proxies`
    : 'Worker pool · random proxies';

  startBtn.disabled = data.running;
  stopBtn.disabled = !data.running;
  range.disabled = data.running;
  input.disabled = data.running;
  if (data.running) {
    range.value = data.workers;
    input.value = data.workers;
  }

  document.getElementById('sentCount').textContent = data.sentCount;
  document.getElementById('failCount').textContent = data.failCount;
  document.getElementById('workersCount').textContent = data.workers ?? '—';
  document.getElementById('lastUpdate').textContent = fmtTime(data.lastUpdate);
  document.getElementById('mainLastMessage').textContent = data.lastMessage || '—';

  if (data.running || document.getElementById('savedStatusCard').classList.contains('running'))
    badge.classList.add('on');
  else badge.classList.remove('on');

  renderLogs(data.logs);
}

function renderLogs(logs) {
  const el = document.getElementById('mainLogs');
  document.getElementById('logCount').textContent = (logs || []).length;
  if (!logs || !logs.length) {
    el.innerHTML = '<div class="log-empty">Waiting for data…</div>';
    return;
  }
  el.innerHTML = logs
    .map((l) => {
      const time = new Date(l.time).toLocaleTimeString();
      let cls = '';
      if (l.msg.includes('✅') || l.msg.includes('success')) cls = 'success';
      else if (l.msg.includes('❌') || l.msg.includes('Error') || l.msg.includes('failed'))
        cls = 'error';
      return `<div class="log-entry ${cls}"><span class="time">${time}</span>${escapeHtml(l.msg)}</div>`;
    })
    .join('');
}

async function startMain() {
  const workers = parseInt(document.getElementById('mainWorkerInput').value, 10) || 100;
  try {
    const res = await fetch('/api/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workers }),
    });
    const out = await res.json();
    if (!out.ok) alert('Start failed: ' + (out.error || 'unknown'));
    refreshMainStatus();
  } catch (e) {
    alert('Failed: ' + e.message);
  }
}

async function stopMain() {
  try {
    await fetch('/api/stop', { method: 'POST' });
    refreshMainStatus();
  } catch (e) {
    alert('Failed: ' + e.message);
  }
}

/* ================= SAVED bot ================= */
async function refreshSavedStatus() {
  try {
    const res = await fetch('/api/saved/status');
    renderSaved(await res.json());
  } catch {}
}

function renderSaved(data) {
  const card = document.getElementById('savedStatusCard');
  const text = document.getElementById('savedStatusText');
  const sub = document.getElementById('savedStatusSub');
  const startBtn = document.getElementById('savedStartBtn');
  const stopBtn = document.getElementById('savedStopBtn');
  const range = document.getElementById('savedWorkerRange');
  const input = document.getElementById('savedWorkerInput');
  const badge = document.getElementById('headerBadge');

  card.classList.toggle('running', data.running);
  card.classList.toggle('stopped', !data.running);
  text.textContent = data.running
    ? '🟣 SAVED BOT RUNNING'
    : '⚪ SAVED BOT STOPPED';
  sub.textContent = data.running
    ? `${data.workers} workers active · saved-only proxies`
    : 'Saved proxies · 2 req / 5 min per proxy';

  startBtn.disabled = data.running;
  stopBtn.disabled = !data.running;
  range.disabled = data.running;
  input.disabled = data.running;
  if (data.running) {
    range.value = data.workers;
    input.value = data.workers;
  }

  const s = data.stats || {};
  document.getElementById('savedTotal').textContent = s.total ?? 0;
  document.getElementById('savedAvailable').textContent = s.available ?? 0;
  document.getElementById('savedCooling').textContent = s.cooling ?? 0;
  document.getElementById('savedSent').textContent = data.sentCount ?? 0;
  document.getElementById('savedLastMessage').textContent = data.lastMessage || '—';

  if (data.running || document.getElementById('mainStatusCard').classList.contains('running'))
    badge.classList.add('on');
  else badge.classList.remove('on');
}

async function refreshSavedTable() {
  try {
    const res = await fetch('/api/saved/list?limit=200');
    const data = await res.json();
    renderTable(data.rows, data.total);
  } catch {}
}

function renderTable(rows, total) {
  const tbody = document.getElementById('savedTableBody');
  document.getElementById('tableCount').textContent = total ?? 0;

  if (!rows || rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="table-empty">No saved proxies yet. Start the Main Bot to collect working proxies.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map((r) => {
      const statusClass = r.status === 'available' ? 'available' : 'cooldown';
      const statusLabel =
        r.status === 'available'
          ? 'Available'
          : `Cooling ${r.cooldownRemaining}s`;
      const last = r.lastUsed ? fmtAgo(r.lastUsed) : 'never';
      return `<tr>
        <td><span class="pill ${statusClass}">${statusLabel}</span></td>
        <td class="proxy-host">${escapeHtml(r.host)}:${r.port}</td>
        <td>${r.totalRequests}</td>
        <td style="color:#6ee7b7">${r.successCount}</td>
        <td style="color:#fca5a5">${r.failCount}</td>
        <td>${last}</td>
      </tr>`;
    })
    .join('');
}

async function startSaved() {
  const workers = parseInt(document.getElementById('savedWorkerInput').value, 10) || 200;
  try {
    const res = await fetch('/api/saved/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workers }),
    });
    const out = await res.json();
    if (!out.ok) alert('Start failed: ' + (out.error || 'unknown'));
    refreshSavedStatus();
    refreshSavedTable();
  } catch (e) {
    alert('Failed: ' + e.message);
  }
}

async function stopSaved() {
  try {
    await fetch('/api/saved/stop', { method: 'POST' });
    refreshSavedStatus();
  } catch (e) {
    alert('Failed: ' + e.message);
  }
}

async function clearSaved() {
  if (!confirm('Delete all saved proxies? This cannot be undone.')) return;
  try {
    const res = await fetch('/api/saved/clear', { method: 'POST' });
    const out = await res.json();
    if (!out.ok) alert('Clear failed: ' + (out.error || 'unknown'));
    refreshSavedTable();
    refreshSavedStatus();
  } catch (e) {
    alert('Failed: ' + e.message);
  }
}

/* ================= Slider ↔ Number sync ================= */
function bindSlider(rangeId, inputId) {
  const range = document.getElementById(rangeId);
  const input = document.getElementById(inputId);
  range.addEventListener('input', () => (input.value = range.value));
  input.addEventListener('input', () => {
    let v = parseInt(input.value, 10);
    if (isNaN(v)) return;
    v = Math.max(1, Math.min(500, v));
    range.value = v;
  });
}
bindSlider('mainWorkerRange', 'mainWorkerInput');
bindSlider('savedWorkerRange', 'savedWorkerInput');

/* ================= Polling ================= */
async function refreshStatus() {
  if (activeTab === 'main') await refreshMainStatus();
  else await refreshSavedStatus();
}

refreshStatus();
setInterval(refreshStatus, 2000);
setInterval(() => {
  if (activeTab === 'saved') refreshSavedTable();
}, 3000);
