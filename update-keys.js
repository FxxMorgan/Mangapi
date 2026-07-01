const fs = require('fs');
const path = require('path');
const https = require('https');

const URL = 'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.min.json';
const OUTPUT_FILE = path.join(__dirname, 'key.json');
const HEADER = `"LINK MAIN UPDATED :https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.min.json"\n\n\n`;

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`Failed to fetch: Status Code ${res.statusCode}`));
        return;
      }

      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error('Failed to parse JSON response: ' + e.message));
        }
      });
    }).on('error', (err) => {
      reject(err);
    });
  });
}

async function updateKeys() {
  console.log(`[${new Date().toISOString()}] Starting Keiyoushi extensions update...`);
  
  try {
    const extensions = await fetchJson(URL);
    console.log(`Successfully fetched ${extensions.length} extensions.`);

    const filtered = [];
    for (const ext of extensions) {
      const isTopLevelEs = ext.lang === 'es';
      const esSources = (ext.sources || []).filter(src => src.lang === 'es');
      
      if (isTopLevelEs || esSources.length > 0) {
        const newExt = { ...ext };
        newExt.sources = esSources;
        filtered.push(newExt);
      }
    }

    const jsonContent = JSON.stringify(filtered, null, 4);
    fs.writeFileSync(OUTPUT_FILE, HEADER + jsonContent, 'utf8');
    
    console.log(`[${new Date().toISOString()}] Successfully updated key.json!`);
    console.log(`Filtered and saved ${filtered.length} extensions in Spanish.`);
  } catch (error) {
    console.error(`[${new Date().toISOString()}] Error updating key.json:`, error.message);
  }
}

// If run directly from terminal:
if (require.main === module) {
  updateKeys();
}

module.exports = { updateKeys };
