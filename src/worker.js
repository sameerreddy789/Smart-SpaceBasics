'use strict';
// Daily worker: run this as a long-lived process, or call runOnce() from cron.
// Books tomorrow's mess for every due user at BOOKING_TIME (local, HH:MM).
const { load, save } = require('./db');
const { getAdapter } = require('./spacebasic');
const { runDailyBookings } = require('./scheduler');

async function runOnce() {
  const db = load();
  const results = await runDailyBookings(db, getAdapter());
  save(db);
  console.log(new Date().toISOString(), 'booking run:', JSON.stringify(results));
  return results;
}

if (require.main === module) {
  if (process.argv.includes('--once')) {
    runOnce().then(() => process.exit(0));
  } else {
    const [h, m] = (process.env.BOOKING_TIME || '18:00').split(':').map(Number);
    console.log(`Worker waiting for daily ${process.env.BOOKING_TIME || '18:00'} run…`);
    setInterval(() => {
      const now = new Date();
      if (now.getHours() === h && now.getMinutes() === m && now.getSeconds() < 30) runOnce();
    }, 30_000);
  }
}
module.exports = { runOnce };
