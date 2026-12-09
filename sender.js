// This file just generates a clean string for the number now.

function generateRandomNumber() {
  // Generates a random Pakistani number: 92 + 3XXXXXXXXX
  const local = '3' + Math.floor(100000000 + Math.random() * 900000000);
  return '92' + local;
}

module.exports = { generateRandomNumber };
