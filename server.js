require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const { sendPairRequest } = require('./scraper');
const { generateRandomNumber } = require('./sender');

const app = express();
const PORT = process.env.PORT || 3000;
const STATE_DIR = process.env.STATE_DIR || '/data';
const STATE_FILE = path.join(STATE_DIR, 'state.json');

try { fs.mkdirSync(STATE_DIR, { recursive: true }); } catch (e) {}

let state = { running: false, sentCount: 0, failCount: 0, lastMessage: '', lastUpdate: null, logs: [] };

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) };
    }
  } catch (e) {}
}

function saveState() {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify({ 
        running: state.running, sentCount: state.sentCount, failCount: state.failCount, 
        lastMessage: state.lastMessage, lastUpdate: state.lastUpdate 
    }, null, 2));
  } catch (e) {}
}

function addLog(msg) {
  const entry = { time: new Date().toISOString(), msg };
  state.logs.unshift(entry);
  if (state.logs.length > 200) state.logs = state.logs.slice(0, 200);
  console.log(msg);
}

let loopHandle = null;

// This function fires ONE request
async function runSingleRequest() {
  if (!state.running) return;
  
  const number = generateRandomNumber();
  const result = await sendPairRequest(number);
  
  if (result.success) {
    state.sentCount++;
    // We don't log every single success to avoid overloading the screen
    if (state.sentCount % 10 === 0) {
      state.lastMessage = `✅ Blasting... Total sent: ${state.sentCount}`;
      addLog(`[Cycle] ✅ Sent pair request for ${number}`);
    }
  } else {
    state.failCount++;
    state.lastMessage = `❌ Failed for ${number}: ${result.error}`;
    addLog(`[Cycle] ❌ Failed: ${result.error}`);
  }
  state.lastUpdate = new Date().toISOString();
}

function startLoop() {
  if (loopHandle) return;
  state.running = true;
  saveState();
  addLog('[System] ▶ HIGH-SPEED BOT STARTED (200 req / 5s)');
  
  // FAST LOOP SETTINGS
  // 200 requests every 5 seconds = 40 requests per second.
  // We will fire a batch of 10 requests every 250 milliseconds.
  const intervalMs = 250; 
  const reqPerTick = 10; 

  loopHandle = setInterval(() => {
    if (!state.running) return;
    // Fire 10 requests at the exact same time
    for (let i = 0; i < reqPerTick; i++) {
      runSingleRequest();
    }
  }, intervalMs);
}

function stopLoop() {
  if (loopHandle) { clearInterval(loopHandle); loopHandle = null; }
  state.running = false;
  saveState();
  addLog('[System] ⏹ BOT STOPPED');
}

// Save state to disk every 5 seconds (so we don't crash the server writing files 40 times a sec)
setInterval(() => { if (state.running) saveState(); }, 5000);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/start', (req, res) => { startLoop(); res.json({ ok: true }); });
app.post('/api/stop', (req, res) => { stopLoop(); res.json({ ok: true }); });
app.get('/api/status', (req, res) => {
  res.json({ 
    running: state.running, sentCount: state.sentCount, failCount: state.failCount, 
    lastMessage: state.lastMessage, lastUpdate: state.lastUpdate, logs: state.logs.slice(0, 40) 
  });
});

loadState();
if (state.running) { addLog('[System] Resuming...'); startLoop(); }

app.listen(PORT, () => console.log(`✅ Server running on port ${PORT}`));
