require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const { getPairingCode } = require('./scraper');
const { connectDB, loadStateFromDB, saveStateToDB } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const STATE_DIR = process.env.STATE_DIR || '/data';
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const GAS_ENDPOINT = process.env.GAS_ENDPOINT;
const MAX_WORKERS = 500;
const DEFAULT_WORKERS = 100;

try { fs.mkdirSync(STATE_DIR, { recursive: true }); } catch (e) {}

let state = {
  running: false,
  workers: DEFAULT_WORKERS,
  sentCount: 0,
  failCount: 0,
  lastMessage: '',
  lastUpdate: null,
  logs: [],
};

let workerHandles = [];

// ---------- state persistence ----------
function loadStateFromFile() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      state = { ...state, ...raw };
    }
  } catch (e) {}
}

function saveState() {
  try {
    fs.writeFileSync(
      STATE_FILE,
      JSON.stringify(
        {
          running: state.running,
          workers: state.workers,
          sentCount: state.sentCount,
          failCount: state.failCount,
          lastMessage: state.lastMessage,
          lastUpdate: state.lastUpdate,
        },
        null,
        2
      )
    );
  } catch (e) {}
  saveStateToDB(state).catch(() => {});
}

function addLog(msg) {
  const entry = { time: new Date().toISOString(), msg };
  state.logs.unshift(entry);
  if (state.logs.length > 150) state.logs = state.logs.slice(0, 150);
  console.log(msg);
}

// ---------- external send (optional) ----------
async function sendToGAS(number, code) {
  if (!GAS_ENDPOINT || GAS_ENDPOINT === 'YOUR_GAS_URL_HERE') return;
  try {
    await axios.post(
      GAS_ENDPOINT,
      { number, message: `Your AHMED X pairing code: ${code}` },
      { timeout: 10000 }
    );
  } catch (e) {}
}

// ---------- one request ----------
async function runSingleRequest(workerId) {
  const local = '3' + Math.floor(100000000 + Math.random() * 900000000);
  const number = '92' + local;

  const result = await getPairingCode(number);

  if (result.success) {
    state.sentCount++;
    state.lastMessage = `🎉 NEW CODE: ${result.code}`;
    addLog(`✅ SUCCESS for ${number} | 🎯 CODE: ${result.code} | W${workerId}`);
    sendToGAS(number, result.code);
  } else {
    state.failCount++;
    state.lastMessage = `❌ ${result.message}`;
    if (state.failCount % 50 === 0) {
      addLog(`❌ ${state.failCount} fails so far — last: ${result.message}`);
    }
  }
  state.lastUpdate = new Date().toISOString();
}

// ---------- worker loop ----------
async function workerLoop(workerId) {
  while (state.running) {
    try {
      await runSingleRequest(workerId);
    } catch (e) {
      // keep looping
    }
  }
}

// ---------- start / stop ----------
function startLoop(workerCount) {
  if (workerHandles.length > 0) return { ok: false, error: 'Already running' };

  workerCount = Math.max(1, Math.min(MAX_WORKERS, parseInt(workerCount) || DEFAULT_WORKERS));

  state.running = true;
  state.workers = workerCount;
  saveState();
  addLog(`▶ BOT STARTED — ${workerCount} workers`);

  for (let i = 1; i <= workerCount; i++) {
    workerHandles.push(workerLoop(i));
  }
  return { ok: true, workers: workerCount };
}

function stopLoop() {
  if (!state.running && workerHandles.length === 0) return { ok: false, error: 'Not running' };
  state.running = false;
  workerHandles = [];
  saveState();
  addLog('⏹ BOT STOPPED');
  return { ok: true };
}

// autosave
setInterval(() => { if (state.running) saveState(); }, 5000);

// ---------- express ----------
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/start', (req, res) => {
  const requested =
    req.body && req.body.workers !== undefined
      ? req.body.workers
      : state.workers;
  const result = startLoop(requested);
  res.json(result);
});

app.post('/api/stop', (req, res) => {
  res.json(stopLoop());
});

app.get('/api/status', (req, res) => {
  res.json({
    running: state.running,
    workers: state.workers,
    sentCount: state.sentCount,
    failCount: state.failCount,
    lastMessage: state.lastMessage,
    lastUpdate: state.lastUpdate,
    logs: state.logs.slice(0, 40),
  });
});

// ---------- boot ----------
(async () => {
  loadStateFromFile();
  await connectDB();
  const dbState = await loadStateFromDB();
  if (dbState) {
    // DB takes priority for "running" + workers
    state.running = !!dbState.running;
    state.workers = dbState.workers || state.workers;
    state.sentCount = dbState.sentCount ?? state.sentCount;
    state.failCount = dbState.failCount ?? state.failCount;
    state.lastMessage = dbState.lastMessage || state.lastMessage;
    state.lastUpdate = dbState.lastUpdate || state.lastUpdate;
    addLog(`[System] Loaded state from MongoDB — running=${state.running} workers=${state.workers}`);
  }

  app.listen(PORT, () => console.log(`✅ Server running on port ${PORT}`));

  // auto-resume
  if (state.running) {
    addLog(`[System] Auto-resuming with ${state.workers} workers...`);
    // reset running before startLoop so startLoop's guard accepts it
    const w = state.workers;
    state.running = false;
    startLoop(w);
  }
})();
