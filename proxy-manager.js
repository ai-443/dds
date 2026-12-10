const {
  saveProxyToDB,
  getAllSavedProxies,
  updateSavedProxyInDB,
  deleteSavedProxyFromDB,
  clearAllSavedProxiesFromDB,
} = require('./db');

const COOLDOWN_MS = 5 * 60 * 1000;       // 5 minutes
const MAX_REQUESTS_PER_WINDOW = 2;       // 2 requests per proxy per window
const MAX_CONSECUTIVE_FAILS = 10;        // auto-remove after this many fails

class SavedProxyManager {
  constructor() {
    this.proxies = new Map(); // id -> {...}
    this.persistQueue = new Map();
    this.flushTimer = null;
    this._loaded = false;
  }

  async init() {
    if (this._loaded) return;
    this._loaded = true;
    const rows = await getAllSavedProxies();
    for (const p of rows) {
      this.proxies.set(p._id, {
        id: p._id,
        host: p.host,
        port: p.port,
        requestsInWindow: p.requestsInWindow || 0,
        cooldownUntil: p.cooldownUntil ? new Date(p.cooldownUntil).getTime() : null,
        lastUsed: p.lastUsed ? new Date(p.lastUsed).getTime() : null,
        totalRequests: p.totalRequests || 0,
        successCount: p.successCount || 0,
        failCount: p.failCount || 0,
        consecutiveFails: p.consecutiveFails || 0,
      });
    }
    console.log(`[SavedProxy] Loaded ${this.proxies.size} saved proxies from MongoDB`);
  }

  async addProxy(host, port) {
    const id = `${host}:${port}`;
    if (this.proxies.has(id)) return false;
    const p = {
      id,
      host,
      port,
      requestsInWindow: 0,
      cooldownUntil: null,
      lastUsed: null,
      totalRequests: 0,
      successCount: 0,
      failCount: 0,
      consecutiveFails: 0,
    };
    this.proxies.set(id, p);
    await saveProxyToDB(host, port);
    return true;
  }

  /**
   * Reserve a proxy atomically (single-threaded event loop → safe).
   * Returns {host, port, id} or null if none available.
   */
  getAndReserveProxy() {
    const now = Date.now();
    for (const p of this.proxies.values()) {
      if (p.cooldownUntil && p.cooldownUntil > now) continue;
      if (p.requestsInWindow >= MAX_REQUESTS_PER_WINDOW) continue;

      // Reserve
      p.requestsInWindow++;
      p.totalRequests++;
      p.lastUsed = now;
      if (p.requestsInWindow >= MAX_REQUESTS_PER_WINDOW) {
        p.cooldownUntil = now + COOLDOWN_MS;
        p.requestsInWindow = 0;
      }
      this._schedulePersist(p);
      return { host: p.host, port: p.port, id: p.id };
    }
    return null;
  }

  markSuccess(proxy) {
    const p = this.proxies.get(proxy.id);
    if (!p) return;
    p.successCount++;
    p.consecutiveFails = 0;
    this._schedulePersist(p);
  }

  markFail(proxy) {
    const p = this.proxies.get(proxy.id);
    if (!p) return;
    p.failCount++;
    p.consecutiveFails = (p.consecutiveFails || 0) + 1;
    if (p.consecutiveFails >= MAX_CONSECUTIVE_FAILS) {
      this.proxies.delete(p.id);
      deleteSavedProxyFromDB(p.id).catch(() => {});
    } else {
      this._schedulePersist(p);
    }
  }

  extendCooldown(proxy, ms) {
    const p = this.proxies.get(proxy.id);
    if (!p) return;
    p.cooldownUntil = Date.now() + ms;
    this._schedulePersist(p);
  }

  _schedulePersist(p) {
    this.persistQueue.set(p.id, p);
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => this._flush(), 1000);
    }
  }

  async _flush() {
    const queue = Array.from(this.persistQueue.values());
    this.persistQueue.clear();
    this.flushTimer = null;
    for (const p of queue) {
      await updateSavedProxyInDB(p.id, {
        requestsInWindow: p.requestsInWindow,
        cooldownUntil: p.cooldownUntil ? new Date(p.cooldownUntil) : null,
        lastUsed: p.lastUsed ? new Date(p.lastUsed) : null,
        totalRequests: p.totalRequests,
        successCount: p.successCount,
        failCount: p.failCount,
        consecutiveFails: p.consecutiveFails,
      });
    }
  }

  getStats() {
    const now = Date.now();
    let available = 0, cooling = 0, totalSuccess = 0, totalRequests = 0;
    for (const p of this.proxies.values()) {
      totalRequests += p.totalRequests;
      totalSuccess += p.successCount;
      if (p.cooldownUntil && p.cooldownUntil > now) cooling++;
      else available++;
    }
    return {
      total: this.proxies.size,
      available,
      cooling,
      totalRequests,
      totalSuccess,
    };
  }

  getProxyList(limit = 200, offset = 0) {
    const now = Date.now();
    const arr = Array.from(this.proxies.values());
    arr.sort((a, b) => {
      const aCool = a.cooldownUntil && a.cooldownUntil > now ? 1 : 0;
      const bCool = b.cooldownUntil && b.cooldownUntil > now ? 1 : 0;
      if (aCool !== bCool) return aCool - bCool; // available first
      return (b.lastUsed || 0) - (a.lastUsed || 0);
    });
    return arr.slice(offset, offset + limit).map((p) => ({
      id: p.id,
      host: p.host,
      port: p.port,
      status: p.cooldownUntil && p.cooldownUntil > now ? 'cooldown' : 'available',
      cooldownRemaining:
        p.cooldownUntil && p.cooldownUntil > now
          ? Math.ceil((p.cooldownUntil - now) / 1000)
          : 0,
      totalRequests: p.totalRequests,
      successCount: p.successCount,
      failCount: p.failCount,
      lastUsed: p.lastUsed,
    }));
  }

  getNextAvailableMs() {
    const now = Date.now();
    let min = Infinity;
    for (const p of this.proxies.values()) {
      if (p.cooldownUntil && p.cooldownUntil > now && p.cooldownUntil < min) {
        min = p.cooldownUntil;
      }
    }
    return min === Infinity ? 0 : Math.max(0, min - now);
  }

  async clear() {
    this.proxies.clear();
    this.persistQueue.clear();
    await clearAllSavedProxiesFromDB();
  }
}

const savedProxyManager = new SavedProxyManager();

module.exports = {
  savedProxyManager,
  COOLDOWN_MS,
  MAX_REQUESTS_PER_WINDOW,
};
