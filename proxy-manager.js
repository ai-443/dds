const axios = require('axios');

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
const MAX_REQUESTS_PER_PROXY = 25;    // 20–30 requests per proxy
const MAX_CONCURRENT_CHECKS = 150;
const MAX_CONCURRENT_REQUESTS = 400;

// key = "host:port"
const proxies = new Map();
let checking = false;
let inFlight = 0;

async function fetchFromSource(url) {
  try {
    const res = await axios.get(url, { timeout: 15000 });
    const out = [];
    for (let line of String(res.data).split('\n')) {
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

async function fetchAllProxies() {
  console.log('[Proxy] fetching from all sources...');
  const results = await Promise.allSettled(PROXY_SOURCES.map(fetchFromSource));

  const seen = new Set();
  let added = 0;
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const p of r.value) {
      const key = `${p.host}:${p.port}`;
      if (seen.has(key) || proxies.has(key)) continue;
      seen.add(key);
      proxies.set(key, {
        host: p.host,
        port: p.port,
        failures: 0,
        successes: 0,
        requestCount: 0,
        healthy: null,
      });
      added++;
    }
  }
  console.log(`[Proxy] +${added} new. Total pool: ${proxies.size}`);
}

async function checkProxy(proxy) {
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

async function validateAllProxies() {
  if (checking) return;
  checking = true;

  const all = Array.from(proxies.values());
  console.log(`[Proxy] validating ${all.length} proxies...`);

  let i = 0;
  const runner = async () => {
    while (i < all.length) {
      const p = all[i++];
      const ok = await checkProxy(p);
      if (!ok) proxies.delete(`${p.host}:${p.port}`);   // 🧹 dead proxy hataya
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(MAX_CONCURRENT_CHECKS, all.length) }, runner)
  );

  const healthy = Array.from(proxies.values()).filter((p) => p.healthy).length;
  console.log(`[Proxy] validation done. healthy=${healthy} / ${all.length}`);
  checking = false;
}

// ✅ backward-compatible: scrape.js abhi bhi isse call karega
function getRandomProxy() {
  let best = null;
  for (const p of proxies.values()) {
    if (!p.healthy) continue;
    if (p.requestCount >= MAX_REQUESTS_PER_PROXY) continue;
    if (!best || p.requestCount < best.requestCount) best = p;
  }
  return best;
}

function markSuccess(proxy) {
  if (!proxy) return;
  const p = proxies.get(`${proxy.host}:${proxy.port}`);
  if (!p) return;
  p.successes++;
  p.requestCount++;
  p.failures = 0;
}

function markDead(proxy) {
  if (!proxy) return;
  proxies.delete(`${proxy.host}:${proxy.port}`);   // 🧹 instant removal
}

function stats() {
  let healthy = 0, exhausted = 0;
  for (const p of proxies.values()) {
    if (!p.healthy) continue;
    if (p.requestCount >= MAX_REQUESTS_PER_PROXY) exhausted++;
    else healthy++;
  }
  return { total: proxies.size, healthy, exhausted };
}

async function acquireSlot() {
  while (inFlight >= MAX_CONCURRENT_REQUESTS) {
    await new Promise((r) => setTimeout(r, 20));
  }
  inFlight++;
}
function releaseSlot() { inFlight--; }

async function initProxies() {
  await fetchAllProxies();
  await validateAllProxies();
  setInterval(() => fetchAllProxies().catch(() => {}), 10 * 60 * 1000);
  setInterval(() => validateAllProxies().catch(() => {}), 5 * 60 * 1000);
}

// main files start par ek baar chalao
initProxies().catch(() => {});

module.exports = {
  getRandomProxy,       // purana interface (scrape.js isse use karta hai)
  markSuccess,
  markDead,
  stats,
  acquireSlot,
  releaseSlot,
  MAX_REQUESTS_PER_PROXY,
  MAX_CONCURRENT_REQUESTS,
};
