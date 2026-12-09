async function fetchStatus() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    render(data);
  } catch (e) {
    document.getElementById('statusText').textContent = '⚠️ Connection error';
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function render(data) {
  const card = document.getElementById('statusCard');
  const indicator = document.getElementById('statusIndicator');
  const text = document.getElementById('statusText');
  const startBtn = document.getElementById('startBtn');
  const stopBtn  = document.getElementById('stopBtn');

  if (data.running) {
    card.className = 'status-card running';
    indicator.className = 'status-indicator running';
    text.textContent = '🟢 BOT IS RUNNING';
    startBtn.disabled = true;
    stopBtn.disabled  = false;
  } else {
    card.className = 'status-card stopped';
    indicator.className = 'status-indicator';
    text.textContent = '🔴 BOT IS STOPPED';
    startBtn.disabled = false;
    stopBtn.disabled  = true;
  }

  document.getElementById('sentCount').textContent = data.sentCount;
  document.getElementById('failCount').textContent = data.failCount;

  const upd = document.getElementById('lastUpdate');
  upd.textContent = data.lastUpdate ? new Date(data.lastUpdate).toLocaleTimeString() : '—';

  document.getElementById('lastMessage').textContent = data.lastMessage || '—';

  const logsEl = document.getElementById('logs');
  if (data.logs && data.logs.length) {
    logsEl.innerHTML = data.logs.map(l => {
      const time = new Date(l.time).toLocaleTimeString();
      let cls = '';
      if (l.msg.includes('✅') || l.msg.includes('success')) cls = 'success';
      else if (l.msg.includes('❌') || l.msg.includes('Error') || l.msg.includes('failed')) cls = 'error';
      return `<div class="log-entry ${cls}"><span class="time">${time}</span>${escapeHtml(l.msg)}</div>`;
    }).join('');
  }
}

async function startBot() {
  try { await fetch('/api/start', { method: 'POST' }); fetchStatus(); }
  catch (e) { alert('Failed to start: ' + e.message); }
}

async function stopBot() {
  try { await fetch('/api/stop', { method: 'POST' }); fetchStatus(); }
  catch (e) { alert('Failed to stop: ' + e.message); }
}

fetchStatus();
setInterval(fetchStatus, 2000);
