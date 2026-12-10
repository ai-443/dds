const axios = require('axios');
const { getRandomProxy } = require('./proxy-manager');

const PAIR_API = 'https://ahmedxmd.com/api/pair/start';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getPairingCode(phoneNumber) {
    let lastError = null;
    
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            // Get a random proxy for this specific request
            const proxy = getRandomProxy();

            const config = {
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json, text/plain, */*',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'User-Agent': 'Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
                    'Origin': 'https://ahmedxmd.com',
                    'Referer': 'https://ahmedxmd.com/'
                },
                timeout: 15000 // 15 seconds timeout (proxies can be slow)
            };

            // If we have a proxy, use it
            if (proxy) {
                config.proxy = proxy;
            }

            const response = await axios.post(PAIR_API, {
                number: phoneNumber,
                mode: "code"
            }, config);
            
            const data = response.data || {};
            
            if (data.state === 'code' && data.code) {
                return { success: true, code: data.code, message: 'Code generated' };
            } else if (data.state === 'already_connected') {
                return { success: false, message: 'Number already connected' };
            } else if (data.state === 'no_host') {
                return { success: false, message: 'All servers busy' };
            } else {
                return { success: false, message: data.error || 'Unknown error' };
            }

        } catch (error) {
            lastError = error;
            const status = error.response?.status;
            const errorCode = error.code; // e.g., ECONNREFUSED, ETIMEDOUT

            // If rate-limited by the real site, wait 8 seconds and try with a new proxy
            if ((status === 403 || status === 429) && attempt === 1) {
                await sleep(8000);
                continue;
            }
            
            // If the proxy itself is dead (Connection refused / Timeout)
            if (errorCode === 'ECONNREFUSED' || errorCode === 'ETIMEDOUT') {
                return { success: false, message: `Proxy Dead (${errorCode})` };
            }

            return { success: false, message: `HTTP ${status || 'Error'}: ${error.message}` };
        }
    }
    return { success: false, message: lastError?.message || 'Failed after retries' };
}

module.exports = { getPairingCode };
