const axios = require('axios');

let proxyList = [];

async function fetchProxies() {
    try {
        console.log('[Proxy] Fetching fresh proxy list...');
        // Fetching from a public GitHub list of HTTP proxies
        const res = await axios.get('https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt', { timeout: 10000 });
        
        const lines = res.data.split('\n');
        proxyList = [];
        
        for (let line of lines) {
            line = line.trim();
            if (line && line.includes(':')) {
                const [host, port] = line.split(':');
                proxyList.push({ host, port: parseInt(port) });
            }
        }
        console.log(`[Proxy] ✅ Loaded ${proxyList.length} proxies successfully.`);
    } catch (e) {
        console.error(`[Proxy] ❌ Failed to fetch proxies: ${e.message}`);
    }
}

// Fetch proxies immediately, then refresh every 5 minutes
fetchProxies();
setInterval(fetchProxies, 5 * 60 * 1000);

function getRandomProxy() {
    if (proxyList.length === 0) return null;
    const randomIndex = Math.floor(Math.random() * proxyList.length);
    return proxyList[randomIndex];
}

module.exports = { getRandomProxy };
