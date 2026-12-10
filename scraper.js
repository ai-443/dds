const axios = require('axios');
const {
  getRandomProxy,
  markSuccess,
  markDead,
  acquireSlot,
  releaseSlot,
} = require('./proxy-manager');
const { savedProxyManager } = require('./saved-proxy-manager');

const PAIR_API = 'https://ahmedxmd.com/api/pair/start';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  Origin: 'https://ahmedxmd.com',
  Referer: 'https://ahmedxmd.com/',
};

/* ============ MAIN bot (random proxy pool) ============ */
async function getPairingCode(phoneNumber) {
  const maxAttempts = 3;
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const proxy = getRandomProxy();
    if (!proxy) {
      await sleep(3000);
      lastError = new Error('No proxy available');
      continue;
    }

    const config = {
      headers: HEADERS,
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

      // ✅ Working proxy — save it for the saved-proxy bot
      const data = response.data || {};
      if (data && typeof data === 'object') {
        savedProxyManager.addProxy(proxy.host, proxy.port).catch(() => {});
      }

      if (data.state === 'code' && data.code)
        return { success: true, code: data.code, message: 'Code generated' };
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

      if ((status === 403 || status === 429) && attempt < maxAttempts) {
        await sleep(8000);
        continue;
      }

      markSuccess(proxy);
      return {
        success: false,
        message: `HTTP ${status || 'Error'}: ${error.message}`,
      };
    }
  }
  return { success: false, message: lastError?.message || 'Failed after retries' };
}

/* ============ SAVED-PROXY bot (uses only saved proxies) ============ */
async function getPairingCodeViaSavedProxy(phoneNumber, proxy) {
  const config = {
    headers: HEADERS,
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

    const data = response.data || {};
    if (data.state === 'code' && data.code)
      return { success: true, code: data.code, message: 'Code generated' };
    if (data.state === 'already_connected')
      return { success: false, message: 'Number already connected' };
    if (data.state === 'no_host')
      return { success: false, message: 'All servers busy' };
    return { success: false, message: data.error || 'Unknown error' };
  } catch (error) {
    releaseSlot();
    const status = error.response?.status;
    return {
      success: false,
      status,
      message: `HTTP ${status || 'Error'}: ${error.message}`,
    };
  }
}

module.exports = { getPairingCode, getPairingCodeViaSavedProxy };
