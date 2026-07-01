const { fetchWithCookies } = require('./src/utils/http.js');

async function main() {
  const getBaseUrl = () => 'https://olympusxyz.com';
  try {
    console.log('Fetching Olympus series list...');
    const resRaw = await fetchWithCookies(`${getBaseUrl()}/api/series/list`, 'GET', '', {
      'Referer': `${getBaseUrl()}/`
    });
    const res = JSON.parse(resRaw);
    if (res && res.data && res.data.length > 0) {
      const firstItem = res.data[0];
      console.log('Olympus Series Item keys:', Object.keys(firstItem));
      console.log('Olympus Series Item sample:', JSON.stringify(firstItem, null, 2));
    } else {
      console.log('Empty series list returned');
    }
  } catch (err) {
    console.error('Error fetching Olympus list:', err.message);
  }
}

main();
