const axios = require('axios');

const GAS_ENDPOINT = process.env.GAS_ENDPOINT;

function generateRandomNumber() {
  // Generates local part starting with 3 (e.g., 3001234567)
  const localNumber = '3' + Math.floor(100000000 + Math.random() * 900000000);
  return {
    countryCode: '92',
    localNumber: localNumber,
    fullNumber: '92' + localNumber
  };
}

async function sendRequest(fullNumber, code) {
  if (!GAS_ENDPOINT) {
    console.error('[Sender] ❌ GAS_ENDPOINT not set');
    return false;
  }
  try {
    const res = await axios.post(GAS_ENDPOINT, {
      number: fullNumber,
      message: `Your AHMED X pairing code: ${code}`
    }, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 20000
    });
    console.log('[Sender] Response:', res.data);
    return true;
  } catch (error) {
    console.error(`[Sender] ❌ Error for ${fullNumber}:`, error.message);
    return false;
  }
}

module.exports = { generateRandomNumber, sendRequest };
