require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const { getPairingCode } = require('./scraper');

const app = express();
const PORT = process.env.PORT || 3000;
const STATE_DIR = process.env.STATE_DIR || '/data';
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const GAS_ENDPOINT = process.env.GAS_ENDPOINT; // Your Google Apps Script URL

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
  if (state.logs.length > 150) state.logs = state.logs.slice(0, 150);
  console.log(msg);
}

// Optional: Send to Google Apps Script
async function sendToGAS(number, code) {
  if (!GAS_ENDPOINT || GAS_ENDPOINT === 'YOUR_GAS_URL_HERE') return;
  try {
    await axios.post(GAS_ENDPOINT, {
      number: number,
      message: `Your AHMED X pairing code: ${code}`
    }, { timeout: 10000 });
  } catch (e) {
    // Ignore GAS errors to not spam logs
  }
}

let loopHandle = null;

async function runSingleRequest() {
  if (!state.running) return;
  
  // Generate random 92 number
  const local = '3' + Math.floor(100000000 + Math.random() * 900000000);
  const number = '92' + local;
  
  const result = await getPairingCode(number);
  
  if (result.success) {
    state.sentCount++;
    state.lastMessage = `🎉 NEW CODE: ${result.code}`;
    // 🔥 THIS IS THE LIVE LOG YOU ASKED FOR
    addLog(`✅ SUCCESS for ${number} | 🎯 CODE: ${result.code}`);
    
    // Send to GAS in background
    sendToGAS(number, result.code);
  } else {
    state.failCount++;
    state.lastMessage = `❌ ${result.message}`;
    
    // Only log failures occasionally to avoid spam
    if (state.failCount % 5 === 0) {
      addLog(`❌ Failed for ${number}: ${result.message}`);
    }
  }
  state.lastUpdate = new Date().toISOString();
}

function startLoop() {
  if (loopHandle) return;
  state.running = true;
  saveState();
  addLog('▶ HIGH-SPEED BOT STARTED (Direct API Mode)');
  
  // 40 requests per second (200 req per 5s)
  loopHandle = setInterval(() => {
    for (let i = 0; i < 10; i++) {
      runSingleRequest();
    }
  }, 250);
}

function stopLoop() {
  if (loopHandle) { clearInterval(loopHandle); loopHandle = null; }
  state.running = false;
  saveState();
  addLog('⏹ BOT STOPPED');
}

// Save state periodically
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
if (state.running) { addLog('[System] Resuming from previous state...'); startLoop(); }

app.listen(PORT, () => console.log(`✅ Server running on port ${PORT}`));
