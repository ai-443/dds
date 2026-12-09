const axios = require('axios');

// ⚠️ These values come from inspecting the site's Network tab (see step at top of answer)
const PAIR_API_URL       = process.env.PAIR_API_URL       || 'https://session.ahmedxmd.com/pair';
const PAIR_NUMBER_FIELD  = process.env.PAIR_NUMBER_FIELD  || 'number';
const PAIR_CODE_PATH     = process.env.PAIR_CODE_PATH     || 'code';

function getByPath(obj, path) {
  return path.split('.').reduce((o, p) => (o && typeof o === 'object' && p in o) ? o[p] : undefined, obj);
}

async function scrapePairingCode(number) {
  try {
    console.log(`[Scraper] POST ${PAIR_API_URL} for ${number}`);
    const payload = { [PAIR_NUMBER_FIELD]: number };

    const response = await axios.post(PAIR_API_URL, payload, {
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Origin': 'https://session.ahmedxmd.com',
        'Referer': 'https://session.ahmedxmd.com/'
      },
      timeout: 20000
    });

    const data = response.data;

    // 1. Try configured JSON path
    let code = getByPath(data, PAIR_CODE_PATH);

    // 2. Fallback: search raw response for an 8-char alphanumeric code
    if (!code) {
      const text = typeof data === 'string' ? data : JSON.stringify(data);
      const match = text.match(/\b[A-Z0-9]{8}\b/);
      if (match) code = match[0];
    }

    if (code) {
      console.log(`[Scraper] ✅ Code: ${code}`);
      return String(code);
    }
    console.log(`[Scraper] ⚠️ No code in response:`, data);
    return null;
  } catch (error) {
    console.error(`[Scraper] ❌ Error: ${error.message}`);
    if (error.response) {
      console.error(`[Scraper] Status ${error.response.status}:`, error.response.data);
    }
    return null;
  }
}

module.exports = { scrapePairingCode };
