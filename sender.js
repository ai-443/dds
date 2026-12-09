const axios = require('axios');

const GAS_ENDPOINT = process.env.GAS_ENDPOINT;

function generateRandomNumber() {
  // Random Pakistani-format number: 03XXXXXXXXX (11 digits)
  const prefix = '03';
  const rest = Math.floor(10000000 + Math.random() * 90000000);
  return prefix + rest;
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
