const axios = require('axios');

const PAIR_API = 'https://ahmedxmd.com/api/pair/start';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getPairingCode(phoneNumber) {
    let lastError = null;
    
    // Try up to 2 times if we hit a rate limit
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            const response = await axios.post(PAIR_API, {
                number: phoneNumber,
                mode: "code"
            }, {
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json, text/plain, */*',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'User-Agent': 'Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
                    'Origin': 'https://ahmedxmd.com',
                    'Referer': 'https://ahmedxmd.com/'
                },
                timeout: 40000
            });
            
            const data = response.data || {};
            
            // Check the exact states from your file
            if (data.state === 'code' && data.code) {
                return { success: true, code: data.code, message: 'Code generated successfully' };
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
            
            // If rate limited, wait 8 seconds and try ONE more time
            if ((status === 403 || status === 429) && attempt === 1) {
                await sleep(8000);
                continue;
            }
            return { success: false, message: `HTTP ${status || 'Error'}: ${error.message}` };
        }
    }
    return { success: false, message: lastError?.message || 'Failed after retries' };
}

module.exports = { getPairingCode };
