const mongoose = require('mongoose');

let isConnected = false;

async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('[DB] No MONGODB_URI — using file-only state');
    return false;
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
    isConnected = true;
    console.log('[DB] ✅ MongoDB connected');
    return true;
  } catch (e) {
    console.error('[DB] ❌ MongoDB failed:', e.message);
    return false;
  }
}

const StateSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'global' },
    running: { type: Boolean, default: false },
    workers: { type: Number, default: 100 },
    sentCount: { type: Number, default: 0 },
    failCount: { type: Number, default: 0 },
    lastMessage: String,
    lastUpdate: String,
  },
  { timestamps: true }
);

const State = mongoose.models.State || mongoose.model('State', StateSchema);

async function loadStateFromDB() {
  if (!isConnected) return null;
  try {
    const doc = await State.findById('global').lean();
    return doc || null;
  } catch (e) {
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
      },
      { upsert: true }
    );
  } catch (e) {
    // swallow — file state still works
  }
}

module.exports = { connectDB, loadStateFromDB, saveStateToDB };
