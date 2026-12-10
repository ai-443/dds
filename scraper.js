const axios = require('axios');

// ==========================================
// 1. PROXY MANAGER LOGIC (Merged inside)
// ==========================================
let proxyList = [];

async function fetchProxies() {
    try {
        console.log('[Proxy] Fetching fresh proxy lists...');
        const urls = [
            'https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt',
            'https://api.proxyscrape.com/v2/?request=displayproxies&protocol=http&timeout=10000&country=all&ssl=all&anonymity=all'
        ];

        let newProxies = [];
        for (const url of urls) {
            try {
                const res = await axios.get(url, { timeout: 10000 });
                const lines = res.data.split('\n');
                for (let line of lines) {
                    line = line.trim();
                    if (line && line.includes(':')) {
                        const [host, port] = line.split(':');
                        newProxies.push({ host, port: parseInt(port) });
                    }
                }
            } catch (e) {}
        }

        // Remove duplicates
        const uniqueProxies = [];
        const seen = new Set();
        for (const p of newProxies) {
            const key = `${p.host}:${p.port}`;
            if (!seen.has(key)) {
                seen.add(key);
                uniqueProxies.push(p);
            }
        }

        proxyList = uniqueProxies;
        console.log(`[Proxy] ✅ Loaded ${proxyList.length} unique proxies successfully.`);
    } catch (e) {
        console.error(`[Proxy] ❌ Failed to fetch proxies: ${e.message}`);
    }
}

// Fetch immediately on startup, then every 5 minutes
fetchProxies();
setInterval(fetchProxies, 5 * 60 * 1000);

function getRandomProxy() {
    if (proxyList.length === 0) return null;
    const randomIndex = Math.floor(Math.random() * proxyList.length);
    return proxyList[randomIndex];
}

// ==========================================
// 2. PAIRING LOGIC
// ==========================================
const PAIR_API = 'https://ahmedxmd.com/api/pair/start';

async function getPairingCode(phoneNumber) {
    const maxAttempts = 5; // Try up to 5 different proxies
    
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
                timeout: 10000 // 10 seconds timeout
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

            // If the proxy is dead or blocked by Cloudflare, try the next one
            if (errorCode === 'ECONNREFUSED' || errorCode === 'ETIMEDOUT' || status === 403 || status === 429) {
                continue; 
            }

            return { success: false, message: `HTTP ${status || 'Error'}: ${error.message}` };
        }
    }
    return { success: false, message: '5 Proxies Failed' };
}

module.exports = { getPairingCode };
