const axios = require('axios');

// ✅ Multiple free proxy sources (HTTP)
const PROXY_SOURCES = [
  'https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt',
  'https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/http.txt',
  'https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/protocols/http/data.txt',
  'https://raw.githubusercontent.com/clarketm/proxy-list/master/proxy-list-raw.txt',
  'https://raw.githubusercontent.com/ShiftyTR/Proxy-List/master/http.txt',
  'https://raw.githubusercontent.com/mmpx12/proxy-list/master/http.txt',
  'https://raw.githubusercontent.com/roosterkid/openproxylist/main/HTTPS_RAW.txt',
  'https://raw.githubusercontent.com/zloi-user/hideip.me/main/http.txt',
];

const HEALTH_CHECK_URL = 'https://httpbin.org/ip';
const HEALTH_CHECK_TIMEOUT = 7000;
const MAX_REQUESTS_PER_PROXY = 25;    // ~20–30 as you asked
const MAX_CONCURRENT_CHECKS = 150;    // how many proxies validated in parallel
const MAX_CONCURRENT_REQUESTS = 400;  // global in-flight cap

class ProxyManager {
  constructor() {
    // key = "host:port"
    this.proxies = new Map();
    this.checking = false;
    this.inFlight = 0;
  }

  async _fetchFromSource(url) {
    try {
      const res = await axios.get(url, { timeout: 15000 });
      const lines = String(res.data).split('\n');
      const out = [];
      for (let line of lines) {
        line = line.trim();
        if (!line || line.startsWith('#')) continue;
        const parts = line.split(':');
        if (parts.length < 2) continue;
        const host = parts[0];
        const port = parseInt(parts[1], 10);
        if (host && port > 0 && port < 65536) out.push({ host, port });
      }
      return out;
    } catch (e) {
      console.error(`[Proxy] source failed ${url}: ${e.message}`);
      return [];
    }
  }

  async fetchAllProxies() {
    console.log('[Proxy] fetching from all sources...');
    const results = await Promise.allSettled(
      PROXY_SOURCES.map((u) => this._fetchFromSource(u))
    );

    const seen = new Set();
    let added = 0;
    for (const r of results) {
      if (r.status !== 'fulfilled') continue;
      for (const p of r.value) {
        const key = `${p.host}:${p.port}`;
        if (seen.has(key) || this.proxies.has(key)) continue;
        seen.add(key);
        this.proxies.set(key, {
          host: p.host,
          port: p.port,
          failures: 0,
          successes: 0,
          requestCount: 0,
          lastUsed: 0,
          healthy: null, // unknown
        });
        added++;
      }
    }
    console.log(`[Proxy] +${added} new. Total pool: ${this.proxies.size}`);
  }

  async _checkProxy(proxy) {
    try {
      await axios.get(HEALTH_CHECK_URL, {
        proxy: { host: proxy.host, port: proxy.port, protocol: 'http' },
        timeout: HEALTH_CHECK_TIMEOUT,
      });
      proxy.healthy = true;
      proxy.failures = 0;
      return true;
    } catch {
      proxy.healthy = false;
      proxy.failures++;
      return false;
    }
  }

  async validateAllProxies() {
    if (this.checking) return;
    this.checking = true;

    const all = Array.from(this.proxies.values());
    console.log(`[Proxy] validating ${all.length} proxies...`);

    let i = 0;
    const runner = async () => {
      while (i < all.length) {
        const p = all[i++];
        const ok = await this._checkProxy(p);
        if (!ok) this.proxies.delete(`${p.host}:${p.port}`); // 🧹 remove dead
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(MAX_CONCURRENT_CHECKS, all.length) }, runner)
    );

    const healthy = Array.from(this.proxies.values()).filter((p) => p.healthy).length;
    console.log(`[Proxy] validation done. healthy=${healthy} / ${all.length}`);
    this.checking = false;
  }

  // Get the least-used, healthy proxy that hasn't hit its request quota
  getProxy() {
    let best = null;
    for (const p of this.proxies.values()) {
      if (!p.healthy) continue;
      if (p.requestCount >= MAX_REQUESTS_PER_PROXY) continue;
      if (!best || p.requestCount < best.requestCount) best = p;
    }
    return best;
  }

  markSuccess(proxy) {
    const p = this.proxies.get(`${proxy.host}:${proxy.port}`);
    if (!p) return;
    p.successes++;
    p.requestCount++;
    p.lastUsed = Date.now();
    p.failures = 0;
  }

  markDead(proxy) {
    // Hard failure → remove immediately so it stops being picked
    this.proxies.delete(`${proxy.host}:${proxy.port}`);
  }

  stats() {
    let healthy = 0, exhausted = 0;
    for (const p of this.proxies.values()) {
      if (!p.healthy) continue;
      if (p.requestCount >= MAX_REQUESTS_PER_PROXY) exhausted++;
      else healthy++;
    }
    return { total: this.proxies.size, healthy, exhausted };
  }

  async start() {
    await this.fetchAllProxies();
    await this.validateAllProxies();

    // Refresh proxies every 10 min, re-validate every 5 min (removes dead ones)
    setInterval(() => this.fetchAllProxies().catch(() => {}), 10 * 60 * 1000);
    setInterval(() => this.validateAllProxies().catch(() => {}), 5 * 60 * 1000);
  }

  async acquireSlot() {
    while (this.inFlight >= MAX_CONCURRENT_REQUESTS) {
      await new Promise((r) => setTimeout(r, 20));
    }
    this.inFlight++;
  }
  releaseSlot() {
    this.inFlight--;
  }
}

module.exports = { ProxyManager, MAX_REQUESTS_PER_PROXY, MAX_CONCURRENT_REQUESTS };
