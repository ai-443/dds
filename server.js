require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const { getPairingCode, getPairingCodeViaSavedProxy } = require('./scraper');
const { savedProxyManager } = require('./saved-proxy-manager');
const { connectDB, loadStateFromDB, saveStateToDB } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const STATE_DIR = process.env.STATE_DIR || '/data';
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const GAS_ENDPOINT = process.env.GAS_ENDPOINT;

const MAX_WORKERS_MAIN = 500;
const MAX_WORKERS_SAVED = 500;
const DEFAULT_WORKERS_MAIN = 100;
const DEFAULT_WORKERS_SAVED = 200;

try { fs.mkdirSync(STATE_DIR, { recursive: true }); } catch {}

let state = {
  running: false,
  workers: DEFAULT_WORKERS_MAIN,
  sentCount: 0,
  failCount: 0,
  lastMessage: '',
  lastUpdate: null,
  savedRunning: false,
  savedWorkers: DEFAULT_WORKERS_SAVED,
  savedSentCount: 0,
  savedFailCount: 0,
  savedLastMessage: '',
  savedLastUpdate: null,
  logs: [],
};

let mainWorkers = [];
let savedWorkers = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- persistence ---------- */
function loadStateFromFile() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      state = { ...state, ...raw };
    }
  } catch {}
}

function saveState() {
  try {
    fs.writeFileSync(
      STATE_FILE,
      JSON.stringify(
        {
          running: state.running, workers: state.workers,
          sentCount: state.sentCount, failCount: state.failCount,
          lastMessage: state.lastMessage, lastUpdate: state.lastUpdate,
          savedRunning: state.savedRunning, savedWorkers: state.savedWorkers,
          savedSentCount: state.savedSentCount, savedFailCount: state.savedFailCount,
          savedLastMessage: state.savedLastMessage, savedLastUpdate: state.savedLastUpdate,
        }, null, 2
      )
    );
  } catch {}
  saveStateToDB(state).catch(() => {});
}

function addLog(msg) {
  const entry = { time: new Date().toISOString(), msg };
  state.logs.unshift(entry);
  if (state.logs.length > 200) state.logs = state.logs.slice(0, 200);
  console.log(msg);
}

async function sendToGAS(number, code, tag = '') {
  if (!GAS_ENDPOINT || GAS_ENDPOINT === 'YOUR_GAS_URL_HERE') return;
  try {
    await axios.post(GAS_ENDPOINT,
      { number, message: `${tag}Your AHMED X pairing code: ${code}` },
      { timeout: 10000 });
  } catch {}
}

function randomPkNumber() {
  const local = '3' + Math.floor(100000000 + Math.random() * 900000000);
  return '92' + local;
}

/* ---------- helpers ---------- */
function withTimeout(promise, ms, label = 'op') {
  return Promise.race([
    promise,
    new Promise((_, rej) =>
      setTimeout(() => rej(new Error(`${label} timed out after ${ms}ms`)), ms)
    ),
  ]);
}

/* ============================================================
   MAIN BOT
   ============================================================ */
async function mainWorkerLoop(workerId) {
  while (state.running) {
    const number = randomPkNumber();
    try {
      const result = await getPairingCode(number);
      if (result.success) {
        state.sentCount++;
        state.lastMessage = `🎉 NEW CODE: ${result.code}`;
        addLog(`✅ [MAIN] SUCCESS ${number} → ${result.code} (W${workerId})`);
        sendToGAS(number, result.code, '[MAIN] ');
      } else {
        state.failCount++;
        state.lastMessage = `❌ ${result.message}`;
        if (state.failCount % 100 === 0)
          addLog(`❌ [MAIN] ${state.failCount} fails — last: ${result.message}`);
      }
      state.lastUpdate = new Date().toISOString();
    } catch {}
  }
}

function startMainLoop(workers) {
  if (mainWorkers.length > 0) return { ok: false, error: 'Main bot already running' };
  workers = Math.max(1, Math.min(MAX_WORKERS_MAIN, parseInt(workers) || DEFAULT_WORKERS_MAIN));
  state.running = true;
  state.workers = workers;
  saveState();
  addLog(`▶ MAIN BOT STARTED — ${workers} workers`);
  for (let i = 1; i <= workers; i++) mainWorkers.push(mainWorkerLoop(i));
  return { ok: true, workers };
}

function stopMainLoop() {
  if (!state.running && mainWorkers.length === 0)
    return { ok: false, error: 'Main bot not running' };
  state.running = false;
  mainWorkers = [];
  saveState();
  addLog('⏹ MAIN BOT STOPPED');
  return { ok: true };
}

/* ============================================================
   SAVED-PROXY BOT
   ============================================================ */
async function savedWorkerLoop(workerId) {
  while (state.savedRunning) {
    const proxy = savedProxyManager.getAndReserveProxy();
    if (!proxy) {
      const nextMs = savedProxyManager.getNextAvailableMs();
      const wait = Math.min(3000, Math.max(500, nextMs || 800));
      await sleep(wait + Math.random() * 400);
      continue;
    }
    const number = randomPkNumber();
    try {
      const result = await getPairingCodeViaSavedProxy(number, proxy);
      if (result.success) {
        state.savedSentCount++;
        state.savedLastMessage = `🎉 SAVED CODE: ${result.code}`;
        savedProxyManager.markSuccess(proxy);
        addLog(`✅ [SAVED] SUCCESS ${number} → ${result.code} via ${proxy.host}`);
        sendToGAS(number, result.code, '[SAVED] ');
      } else {
        state.savedFailCount++;
        state.savedLastMessage = `❌ ${result.message}`;
        if (result.status === 429) {
          savedProxyManager.markFail(proxy);
          savedProxyManager.extendCooldown(proxy, 30 * 60 * 1000);
        } else {
          savedProxyManager.markFail(proxy);
        }
        if (state.savedFailCount % 100 === 0)
          addLog(`❌ [SAVED] ${state.savedFailCount} fails — last: ${result.message}`);
      }
      state.savedLastUpdate = new Date().toISOString();
    } catch {}
  }
}

function startSavedLoop(workers) {
  if (savedWorkers.length > 0) return { ok: false, error: 'Saved bot already running' };
  workers = Math.max(1, Math.min(MAX_WORKERS_SAVED, parseInt(workers) || DEFAULT_WORKERS_SAVED));
  state.savedRunning = true;
  state.savedWorkers = workers;
  saveState();
  addLog(`▶ SAVED BOT STARTED — ${workers} workers`);
  for (let i = 1; i <= workers; i++) savedWorkers.push(savedWorkerLoop(i));
  return { ok: true, workers };
}

function stopSavedLoop() {
  if (!state.savedRunning && savedWorkers.length === 0)
    return { ok: false, error: 'Saved bot not running' };
  state.savedRunning = false;
  savedWorkers = [];
  saveState();
  addLog('⏹ SAVED BOT STOPPED');
  return { ok: true };
}

/* ---------- autosave ---------- */
setInterval(() => { if (state.running || state.savedRunning) saveState(); }, 5000);

/* ---------- express ---------- */
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (req, res) => res.json({ ok: true, ts: Date.now() }));

app.post('/api/start', (req, res) => {
  const requested = req.body?.workers ?? state.workers;
  res.json(startMainLoop(requested));
});
app.post('/api/stop', (req, res) => res.json(stopMainLoop()));
app.post('/api/saved/start', (req, res) => {
  const requested = req.body?.workers ?? state.savedWorkers;
  res.json(startSavedLoop(requested));
});
app.post('/api/saved/stop', (req, res) => res.json(stopSavedLoop()));

app.get('/api/saved/status', (req, res) => {
  const s = savedProxyManager.getStats();
  res.json({
    running: state.savedRunning, workers: state.savedWorkers,
    sentCount: state.savedSentCount, failCount: state.savedFailCount,
    lastMessage: state.savedLastMessage, lastUpdate: state.savedLastUpdate,
    stats: s,
  });
});

app.get('/api/saved/list', (req, res) => {
  const limit = Math.min(500, parseInt(req.query.limit) || 200);
  const offset = Math.max(0, parseInt(req.query.offset) || 0);
  const rows = savedProxyManager.getProxyList(limit, offset);
  const s = savedProxyManager.getStats();
  res.json({ rows, total: s.total, limit, offset });
});

app.post('/api/saved/clear', async (req, res) => {
  if (state.savedRunning) return res.json({ ok: false, error: 'Stop saved bot first' });
  try { await withTimeout(savedProxyManager.clear(), 8000, 'clear'); }
  catch {}
  addLog('🧹 Saved proxies cleared');
  res.json({ ok: true });
});

app.get('/api/status', (req, res) => {
  res.json({
    running: state.running, workers: state.workers,
    sentCount: state.sentCount, failCount: state.failCount,
    lastMessage: state.lastMessage, lastUpdate: state.lastUpdate,
    logs: state.logs.slice(0, 60),
  });
});

/* ============================================================
   🚀 LISTEN FIRST — guarantees the port is open
   ============================================================ */
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Server listening on 0.0.0.0:${PORT}`);
});
server.on('error', (err) => {
  console.error('❌ Server listen error:', err);
});
process.on('uncaughtException', (e) => console.error('[Fatal]', e));
process.on('unhandledRejection', (e) => console.error('[Unhandled]', e));

/* ============================================================
   Async init — NOT blocking listen
   ============================================================ */
(async () => {
  console.log('[Init] starting...');
  loadStateFromFile();
  console.log('[Init] file state loaded');

  let connected = false;
  try {
    connected = await withTimeout(connectDB(), 15000, 'connectDB');
    console.log(`[Init] mongo connected: ${connected}`);
  } catch (e) {
    console.error('[Init] DB connect:', e.message);
  }

  try {
    await withTimeout(savedProxyManager.init(), 10000, 'savedProxyManager.init');
    console.log('[Init] saved proxy manager ready');
  } catch (e) {
    console.error('[Init] saved proxy init:', e.message);
  }

  let dbState = null;
  try {
    dbState = await withTimeout(loadStateFromDB(), 8000, 'loadStateFromDB');
  } catch (e) {
    console.error('[Init] loadState:', e.message);
  }

  if (dbState) {
    state.running = !!dbState.running;
    state.workers = dbState.workers || state.workers;
    state.sentCount = dbState.sentCount ?? state.sentCount;
    state.failCount = dbState.failCount ?? state.failCount;
    state.lastMessage = dbState.lastMessage || state.lastMessage;
    state.lastUpdate = dbState.lastUpdate || state.lastUpdate;
    state.savedRunning = !!dbState.savedRunning;
    state.savedWorkers = dbState.savedWorkers || state.savedWorkers;
    state.savedSentCount = dbState.savedSentCount ?? state.savedSentCount;
    state.savedFailCount = dbState.savedFailCount ?? state.savedFailCount;
    state.savedLastMessage = dbState.savedLastMessage || state.savedLastMessage;
    state.savedLastUpdate = dbState.savedLastUpdate || state.savedLastUpdate;
    addLog(
      `[System] Loaded from MongoDB — main=${state.running}/${state.workers}w saved=${state.savedRunning}/${state.savedWorkers}w`
    );
  }

  if (state.running) {
    const w = state.workers;
    state.running = false;
    addLog(`[System] Auto-resuming MAIN bot (${w} workers)...`);
    startMainLoop(w);
  }
  if (state.savedRunning) {
    const w = state.savedWorkers;
    state.savedRunning = false;
    addLog(`[System] Auto-resuming SAVED bot (${w} workers)...`);
    startSavedLoop(w);
  }

  console.log('[Init] ✅ boot complete');
})().catch((e) => console.error('[Init] fatal:', e));
