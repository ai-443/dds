const axios = require('axios');
const { getRandomProxy } = require('./proxy-manager');

const PAIR_API = 'https://ahmedxmd.com/api/pair/start';

async function getPairingCode(phoneNumber) {
    // Try up to 5 different proxies for ONE request
    const maxAttempts = 5;
    
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const proxy = getRandomProxy();
        
        try {
            const config = {
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json, text/plain, */*',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'User-Agent': 'Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
                    'Origin': 'https://ahmedxmd.com',
                    'Referer': 'https://ahmedxmd.com/'
                },
                timeout: 10000 // 10 seconds timeout per proxy
            };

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
            const status = error.response?.status;
            const errorCode = error.code;

            // If it's a proxy error or Cloudflare block (403/429), DON'T STOP.
            // Just log it quietly and loop to the next attempt with a new proxy.
            if (errorCode === 'ECONNREFUSED' || errorCode === 'ETIMEDOUT' || status === 403 || status === 429) {
                // We don't log every single proxy failure to avoid spam
                continue; 
            }

            // If it's a real error from the site (like 500), return it
            return { success: false, message: `HTTP ${status || 'Error'}: ${error.message}` };
        }
    }

    // If we tried 5 proxies and ALL of them failed
    return { success: false, message: '5 Proxies Failed' };
}

module.exports = { getPairingCode };
