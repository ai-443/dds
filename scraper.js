const axios = require('axios');
const cheerio = require('cheerio');

const SITE_URL = 'https://session.ahmedxmd.com';

async function scrapePairingCode(phoneData) {
  try {
    // 1. SCRAPE THE HTML FIRST
    console.log(`[Scraper] Fetching HTML from ${SITE_URL} to find form fields...`);
    const htmlResponse = await axios.get(SITE_URL, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      timeout: 15000
    });

    const $ = cheerio.load(htmlResponse.data);
    
    // Try to find the form action and input names from the HTML
    let apiUrl = SITE_URL + '/pair'; // Default fallback
    let ccField = 'countryCode';     // Default fallback
    let numField = 'number';         // Default fallback

    // Look for the form in the HTML
    const form = $('form');
    if (form.length > 0) {
      const action = form.attr('action');
      if (action && action !== '#') apiUrl = action.startsWith('http') ? action : SITE_URL + action;
      
      // Look for input fields
      form.find('input').each((i, el) => {
        const name = $(el).attr('name');
        const type = $(el).attr('type');
        // If it's a phone/number input, or has 'code' in the name
        if (name && (name.toLowerCase().includes('code') || name.toLowerCase().includes('cc'))) {
          ccField = name;
        } else if (name && (name.toLowerCase().includes('number') || name.toLowerCase().includes('phone') || type === 'tel')) {
          numField = name;
        }
      });
    }

    console.log(`[Scraper] Found API URL: ${apiUrl}`);
    console.log(`[Scraper] Found Country Code Field: ${ccField}`);
    console.log(`[Scraper] Found Phone Number Field: ${numField}`);

    // 2. SEND THE REQUEST WITH SEPARATED DATA
    const payload = {
      [ccField]: phoneData.countryCode,
      [numField]: phoneData.localNumber
    };

    console.log(`[Scraper] Sending POST to ${apiUrl} with payload:`, JSON.stringify(payload));

    const response = await axios.post(apiUrl, payload, {
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Origin': SITE_URL,
        'Referer': SITE_URL + '/'
      },
      timeout: 20000
    });

    const data = response.data;
    console.log(`[Scraper] 🟢 Server Response:`, JSON.stringify(data));

    // 3. EXTRACT THE CODE FROM THE RESPONSE
    let code = data.code || data.pairingCode || (data.data && data.data.code);
    
    if (!code) {
      // Fallback regex if we don't know the exact JSON structure
      const text = typeof data === 'string' ? data : JSON.stringify(data);
      const match = text.match(/\b[A-Z0-9]{8}\b/);
      if (match) code = match[0];
    }

    if (code) {
      console.log(`[Scraper] ✅ Found Code: ${code}`);
      return String(code);
    }
    
    return null;
  } catch (error) {
    console.error(`[Scraper] ❌ Error: ${error.message}`);
    if (error.response) {
      console.error(`[Scraper] Status ${error.response.status}:`, JSON.stringify(error.response.data));
    }
    return null;
  }
}

module.exports = { scrapePairingCode };
