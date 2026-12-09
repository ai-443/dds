const axios = require('axios');

const GAS_ENDPOINT = process.env.GAS_ENDPOINT;

function generateRandomNumber() {
  // Generates a random Pakistani number in international format (e.g., 923001234567)
  // 92 + 10 random digits starting with 3 (e.g., 300, 312, 345)
  const prefix = '92';
  const randomPart = Math.floor(3000000000 + Math.random() * 500000000); 
  return prefix + randomPart;
}

async function sendRequest(number, code) {
  if (!GAS_ENDPOINT) {
    console.error('[Sender] ❌ GAS_ENDPOINT not set');
    return false;
  }
  try {
    const res = await axios.post(GAS_ENDPOINT, {
      number,
      message: `Your AHMED X pairing code: ${code}`
    }, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 20000
    });
    console.log('[Sender] Response:', res.data);
    return true;
  } catch (error) {
    console.error(`[Sender] ❌ Error for ${number}:`, error.message);
    return false;
  }
}

module.exports = { generateRandomNumber, sendRequest };
