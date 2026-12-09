const axios = require('axios');

// ⚠️ THIS IS THE MOST IMPORTANT URL. 
// If it still fails, you MUST change this to the exact URL from your browser's Network tab.
const PAIR_API_URL = process.env.PAIR_API_URL || 'https://session.ahmedxmd.com/pair';

async function sendPairRequest(fullNumber) {
  try {
    // Split 923001234567 into Country Code (92) and Local Number (3001234567)
    const cc = fullNumber.substring(0, 2);
    const local = fullNumber.substring(2);

    // We send multiple field names to guarantee the website accepts it
    const payload = {
      countryCode: cc,
      code: cc,
      number: local,
      phone: local,
      msisdn: fullNumber
    };

    const response = await axios.post(PAIR_API_URL, payload, {
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Origin': 'https://session.ahmedxmd.com',
        'Referer': 'https://session.ahmedxmd.com/'
      },
      timeout: 10000 // 10 seconds timeout
    });

    return { success: true, data: response.data };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

module.exports = { sendPairRequest };
