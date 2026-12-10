const axios = require('axios');
const {
  getRandomProxy,
  markSuccess,
  markDead,
  acquireSlot,
  releaseSlot,
} = require('./proxy-manager');

const PAIR_API = 'https://ahmedxmd.com/api/pair/start';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getPairingCode(phoneNumber) {
  const maxAttempts = 3;
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const proxy = getRandomProxy();
    if (!proxy) {
      await sleep(3000);   // koi healthy proxy free nahi, thora wait
      lastError = new Error('No proxy available');
      continue;
    }

    const config = {
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        Origin: 'https://ahmedxmd.com',
        Referer: 'https://ahmedxmd.com/',
      },
      timeout: 15000,
      proxy: { host: proxy.host, port: proxy.port, protocol: 'http' },
    };

    try {
      await acquireSlot();
      const response = await axios.post(
        PAIR_API,
        { number: phoneNumber, mode: 'code' },
        config
      );
      releaseSlot();
      markSuccess(proxy);

      const data = response.data || {};
      if (data.state === 'code' && data.code) {
        return { success: true, code: data.code, message: 'Code generated' };
      }
      if (data.state === 'already_connected')
        return { success: false, message: 'Number already connected' };
      if (data.state === 'no_host')
        return { success: false, message: 'All servers busy' };
      return { success: false, message: data.error || 'Unknown error' };
    } catch (error) {
      releaseSlot();
      lastError = error;
      const status = error.response?.status;
      const code = error.code;

      // 🧹 Dead proxy → foran hatao, agla try
      const deadProxy =
        code === 'ECONNREFUSED' ||
        code === 'ETIMEDOUT' ||
        code === 'ECONNRESET' ||
        code === 'ENOTFOUND' ||
        code === 'EAI_AGAIN' ||
        code === 'ECONNABORTED' ||
        status === 407 ||
        status === 502 ||
        status === 503;

      if (deadProxy) {
        markDead(proxy);
        continue;
      }

      // ⏳ Rate limit → backoff + new proxy
      if ((status === 403 || status === 429) && attempt < maxAttempts) {
        await sleep(8000);
        continue;
      }

      markSuccess(proxy);
      return { success: false, message: `HTTP ${status || 'Error'}: ${error.message}` };
    }
  }
  return { success: false, message: lastError?.message || 'Failed after retries' };
}

// ✅ worker pool — 1 million numbers parallel
async function runWorkers(numbers, concurrency, onResult) {
  let index = 0;
  let done = 0;
  const total = numbers.length;
  const started = Date.now();

  const worker = async () => {
    while (index < total) {
      const phoneNumber = numbers[index++];
      const result = await getPairingCode(phoneNumber);
      done++;
      if (onResult) onResult(phoneNumber, result, done, total);

      if (done % 200 === 0) {
        const secs = (Date.now() - started) / 1000;
        const rate = done / secs;
        const s = require('./proxy-manager').stats();
        console.log(
          `[Progress] ${done}/${total} | ${rate.toFixed(2)}/s | ` +
          `healthy=${s.healthy} exhausted=${s.exhausted} pool=${s.total}`
        );
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, worker));
}

module.exports = { getPairingCode, runWorkers };
