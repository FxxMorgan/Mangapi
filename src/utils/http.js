const https = require('https');

// Keep-Alive HTTPS Agent to reuse connections and reduce latency
const httpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 25,
  keepAliveMsecs: 30000
});

let cookieJars = {};

function clearCookies() {
  cookieJars = {};
}

function getCookieString(hostname) {
  const jar = cookieJars[hostname];
  if (!jar) return '';
  return Object.keys(jar).map(name => `${name}=${jar[name]}`).join('; ');
}

function parseSetCookie(hostname, setCookieHeaders) {
  if (!setCookieHeaders) return;
  if (!cookieJars[hostname]) {
    cookieJars[hostname] = {};
  }
  setCookieHeaders.forEach(cStr => {
    const parts = cStr.split(';')[0].split('=');
    if (parts.length >= 2) {
      cookieJars[hostname][parts[0].trim()] = parts[1].trim();
    }
  });
}

function request(url, method = 'GET', postData = '', customHeaders = {}, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const hostname = parsedUrl.hostname;
    
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      ...customHeaders
    };
    
    const cookieStr = getCookieString(hostname);
    if (cookieStr) {
      headers['Cookie'] = cookieStr;
    }
    
    if (method === 'POST') {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      headers['Content-Length'] = Buffer.byteLength(postData);
    }
    
    const options = {
      hostname: hostname,
      path: parsedUrl.pathname + parsedUrl.search,
      method: method,
      headers: headers,
      timeout: timeoutMs,
      agent: httpsAgent // Reuse connections
    };
    
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: data
        });
      });
    });
    
    req.on('timeout', () => {
      req.destroy(new Error('ETIMEDOUT'));
    });
    
    req.on('error', reject);
    if (method === 'POST') {
      req.write(postData);
    }
    req.end();
  });
}

async function fetchWithCookies(url, method = 'GET', postData = '', customHeaders = {}, timeoutMs = 8000) {
  let currentUrl = url;
  let attempts = 0;
  let currentMethod = method;
  
  while (attempts < 5) {
    attempts++;
    const res = await request(currentUrl, currentMethod, postData, customHeaders, timeoutMs);
    
    const parsedUrl = new URL(currentUrl);
    if (res.headers['set-cookie']) {
      parseSetCookie(parsedUrl.hostname, res.headers['set-cookie']);
    }
    
    if (res.statusCode === 301 || res.statusCode === 302 || res.statusCode === 303 || res.statusCode === 307 || res.statusCode === 308) {
      const redirectUrl = res.headers.location;
      if (redirectUrl && redirectUrl.trim() !== '') {
        currentUrl = new URL(redirectUrl, currentUrl).toString();
        
        if (res.statusCode === 301 || res.statusCode === 302 || res.statusCode === 303) {
          currentMethod = 'GET';
        }
        continue;
      }
    }
    
    return res.body;
  }
  
  throw new Error("Too many redirects");
}

module.exports = {
  fetchWithCookies,
  clearCookies,
  request
};
