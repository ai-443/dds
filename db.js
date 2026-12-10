const mongoose = require('mongoose');

let isConnected = false;

async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('[DB] No MONGODB_URI — file-only state');
    return false;
  }
  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 12000,
      socketTimeoutMS: 15000,
      connectTimeoutMS: 12000,
    });
    isConnected = true;
    console.log('[DB] ✅ MongoDB connected');
    return true;
  } catch (e) {
    console.error('[DB] ❌ MongoDB failed:', e.message);
    return false;
  }
}

/* ---------- Bot state ---------- */
const StateSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'global' },
    running: { type: Boolean, default: false },
    workers: { type: Number, default: 100 },
    sentCount: { type: Number, default: 0 },
    failCount: { type: Number, default: 0 },
    lastMessage: String,
    lastUpdate: String,
    // Saved-proxy bot state
    savedRunning: { type: Boolean, default: false },
    savedWorkers: { type: Number, default: 200 },
    savedSentCount: { type: Number, default: 0 },
    savedFailCount: { type: Number, default: 0 },
    savedLastMessage: String,
    savedLastUpdate: String,
  },
  { timestamps: true }
);

const State = mongoose.models.State || mongoose.model('State', StateSchema);

async function loadStateFromDB() {
  if (!isConnected) return null;
  try {
    return await State.findById('global').maxTimeMS(5000).lean();
  } catch (e) {
    console.error('[DB] loadStateFromDB error:', e.message);
    return null;
  }
}

async function saveStateToDB(state) {
  if (!isConnected) return;
  try {
    await State.findByIdAndUpdate(
      'global',
      {
        running: state.running,
        workers: state.workers,
        sentCount: state.sentCount,
        failCount: state.failCount,
        lastMessage: state.lastMessage,
        lastUpdate: state.lastUpdate,
        savedRunning: state.savedRunning,
        savedWorkers: state.savedWorkers,
        savedSentCount: state.savedSentCount,
        savedFailCount: state.savedFailCount,
        savedLastMessage: state.savedLastMessage,
        savedLastUpdate: state.savedLastUpdate,
      },
      { upsert: true }
    );
  } catch (e) {
    // swallow — file state still works
  }
}

/* ---------- Saved proxies ---------- */
const SavedProxySchema = new mongoose.Schema(
  {
    _id: { type: String }, // "host:port"
    host: { type: String, required: true },
    port: { type: Number, required: true },
    requestsInWindow: { type: Number, default: 0 },
    cooldownUntil: { type: Date, default: null },
    lastUsed: { type: Date, default: null },
    totalRequests: { type: Number, default: 0 },
    successCount: { type: Number, default: 0 },
    failCount: { type: Number, default: 0 },
    consecutiveFails: { type: Number, default: 0 },
    savedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const SavedProxy =
  mongoose.models.SavedProxy || mongoose.model('SavedProxy', SavedProxySchema);

async function saveProxyToDB(host, port) {
  if (!isConnected) return;
  const id = `${host}:${port}`;
  try {
    await SavedProxy.updateOne(
      { _id: id },
      { $setOnInsert: { host, port, savedAt: new Date() } },
      { upsert: true }
    );
  } catch (e) {
    // silent
  }
}

async function getAllSavedProxies() {
  if (!isConnected) return [];
  try {
    return await SavedProxy.find({}).maxTimeMS(5000).lean();
  } catch (e) {
    console.error('[DB] getAllSavedProxies error:', e.message);
    return [];
  }
}

async function updateSavedProxyInDB(id, updates) {
  if (!isConnected) return;
  try {
    await SavedProxy.updateOne({ _id: id }, { $set: updates });
  } catch (e) {
    // silent
  }
}

async function deleteSavedProxyFromDB(id) {
  if (!isConnected) return;
  try {
    await SavedProxy.deleteOne({ _id: id });
  } catch (e) {
    // silent
  }
}

async function clearAllSavedProxiesFromDB() {
  if (!isConnected) return;
  try {
    await SavedProxy.deleteMany({});
  } catch (e) {
    // silent
  }
}

module.exports = {
  connectDB,
  loadStateFromDB,
  saveStateToDB,
  saveProxyToDB,
  getAllSavedProxies,
  updateSavedProxyInDB,
  deleteSavedProxyFromDB,
  clearAllSavedProxiesFromDB,
};
