'use strict';
const { decrypt } = require('./crypto');

function tomorrowISO(now = new Date()) {
  const d = new Date(now); d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Users due for booking: connected, token believed valid, not paused tomorrow.
function selectDueUsers(users, dateISO) {
  return users.filter(u =>
    u.spacebasic.connected &&
    u.spacebasic.status === 'connected' &&
    !u.pauseDates.includes(dateISO));
}

function mealsForDate(user, dateISO) {
  const day = new Date(dateISO + 'T12:00:00').getDay(); // noon avoids TZ edges
  return user.preferences[day];
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Book tomorrow for every due user, one at a time with spacing.
 * Records each attempt in db.bookings. Retries transient failures with
 * backoff; TOKEN_EXPIRED marks the user for re-login and stops retrying.
 */
async function runDailyBookings(db, adapter, opts = {}) {
  const date = opts.date || tomorrowISO(opts.now);
  const delayMs = opts.delayMs ?? Number(process.env.QUEUE_DELAY_MS || 2000);
  const maxRetries = opts.maxRetries ?? 3;
  const results = [];

  for (const user of selectDueUsers(db.users, date)) {
    const meals = mealsForDate(user, date);
    let attempt = 0, done = false;
    while (!done && attempt <= maxRetries) {
      attempt++;
      try {
        const jwt = decrypt(user.spacebasic.jwtEncrypted);
        const res = await adapter.bookTomorrow(jwt, date, meals);
        db.bookings.push({ userId: user.id, date, meals, status: res.status, detail: res.detail, at: new Date().toISOString() });
        results.push({ userId: user.id, status: res.status });
        done = true;
      } catch (err) {
        if (err.code === 'TOKEN_EXPIRED') {
          user.spacebasic.status = 'token_expired'; // dashboard prompts re-login
          db.bookings.push({ userId: user.id, date, meals, status: 'token_expired', detail: err.message, at: new Date().toISOString() });
          results.push({ userId: user.id, status: 'token_expired' });
          done = true;
        } else if (attempt > maxRetries) {
          db.bookings.push({ userId: user.id, date, meals, status: 'failed', detail: err.message || String(err), at: new Date().toISOString() });
          results.push({ userId: user.id, status: 'failed' });
          done = true;
        } else {
          await sleep(Math.min(1000 * 2 ** attempt, 8000)); // backoff
        }
      }
    }
    if (delayMs) await sleep(delayMs); // spacing so the portal is not hammered
  }
  return results;
}

module.exports = { tomorrowISO, selectDueUsers, mealsForDate, runDailyBookings };
