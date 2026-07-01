const { fetchWithCookies } = require('./src/utils/http.js');

async function main() {
  const url = 'https://zonatmo.to/wp-content/themes/mangafire/assets/build/static/assets/app.js?v=1778373838';
  try {
    console.log('Fetching app.js...');
    const js = await fetchWithCookies(url, 'GET');
    console.log('Fetched app.js of length:', js.length);
    
    const target = 'endpoint:"/listing/manga"';
    const idx = js.indexOf(target);
    if (idx !== -1) {
      console.log('Found listing/manga reference. Context before:');
      console.log(js.substring(idx - 1500, idx));
    } else {
      console.log('listing/manga target not found');
    }
  } catch (err) {
    console.error('Error:', err);
  }
}

main();
