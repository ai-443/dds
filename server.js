require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const { scrapePairingCode } = require('./scraper');
const { generateRandomNumber, sendRequest } = require('./sender');

const app = express();
const PORT = process.env.PORT || 3000;
const STATE_DIR = process.env.STATE_DIR || '/data';
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const LOOP_INTERVAL_MS = parseInt(process.env.LOOP_INTERVAL_MS || '15000', 10);

try { fs.mkdirSync(STATE_DIR, { recursive: true }); } catch (e) {}

// ---------- State ----------
let state = {
  running: false,
  sentCount: 0,
  failCount: 0,
  lastMessage: '',
  lastUpdate: null,
  logs: []
};

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      state = { ...state, ...data };
      console.log('[State] Loaded:', state.running ? 'RUNNING' : 'STOPPED');
    } else {
      console.log('[State] No state file, starting fresh.');
    }
  } catch (e) { console.error('[State] Load error:', e.message); }
}

function saveState() {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify({
      running: state.running,
      sentCount: state.sentCount,
      failCount: state.failCount,
      lastMessage: state.lastMessage,
      lastUpdate: state.lastUpdate
    }, null, 2));
  } catch (e) { console.error('[State] Save error:', e.message); }
}

function addLog(msg) {
  const entry = { time: new Date().toISOString(), msg };
  state.logs.unshift(entry);
  if (state.logs.length > 200) state.logs = state.logs.slice(0, 200);
  console.log(msg);
}

// ---------- Loop ----------
let loopHandle = null;
let isProcessing = false;

async function runOneCycle() {
  if (isProcessing) return;
  isProcessing = true;
  try {
    const number = generateRandomNumber();
    addLog(`[Cycle] Number: ${number}`);

    const code = await scrapePairingCode(number);
    if (!code) {
      state.failCount++;
      state.lastMessage = `No code for ${number}`;
      addLog(`[Cycle] ❌ No code returned for ${number}`);
    } else {
      addLog(`[Cycle] Code received: ${code}`);
      const ok = await sendRequest(number, code);
      if (ok) {
        state.sentCount++;
        state.lastMessage = `✅ Sent to ${number} · code ${code}`;
        addLog(`[Cycle] ✅ SMS request sent`);
      } else {
        state.failCount++;
        state.lastMessage = `Send failed: ${number}`;
        addLog(`[Cycle] ❌ SMS request failed`);
      }
    }
    state.lastUpdate = new Date().toISOString();
    saveState();
  } catch (e) {
    addLog(`[Cycle] Error: ${e.message}`);
    state.failCount++;
    saveState();
  } finally {
    isProcessing = false;
  }
}

function startLoop() {
  if (loopHandle) return;
  state.running = true;
  saveState();
  addLog('[System] ▶ BOT STARTED');
  runOneCycle();
  loopHandle = setInterval(runOneCycle, LOOP_INTERVAL_MS);
}

function stopLoop() {
  if (loopHandle) {
    clearInterval(loopHandle);
    loopHandle = null;
  }
  state.running = false;
  saveState();
  addLog('[System] ⏹ BOT STOPPED');
}

// ---------- HTTP API ----------
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/start', (req, res) => {
  startLoop();
  res.json({ ok: true, running: true });
});

app.post('/api/stop', (req, res) => {
  stopLoop();
  res.json({ ok: true, running: false });
});

app.get('/api/status', (req, res) => {
  res.json({
    running: state.running,
    sentCount: state.sentCount,
    failCount: state.failCount,
    lastMessage: state.lastMessage,
    lastUpdate: state.lastUpdate,
    logs: state.logs.slice(0, 40)
  });
});

// ---------- Auto-resume on boot ----------
loadState();
if (state.running) {
  addLog('[System] Resuming from previous running state...');
  startLoop();
}

app.listen(PORT, () => {
  console.log(`✅ Server running on port ${PORT}`);
  console.log(`📁 State file: ${STATE_FILE}`);
  console.log(`⏱  Loop interval: ${LOOP_INTERVAL_MS}ms`);
});
