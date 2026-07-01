const { updateKeys } = require('./update-keys');

console.log("Manga key updater scheduler started...");

// Run immediately on start
updateKeys();

// Schedule to run every 24 hours (in milliseconds: 24h * 60m * 60s * 1000ms)
const INTERVAL_MS = 24 * 60 * 60 * 1000;

setInterval(updateKeys, INTERVAL_MS);
