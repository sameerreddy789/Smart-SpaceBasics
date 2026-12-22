'use strict';
process.env.ENCRYPTION_KEY = require('crypto').randomBytes(32).toString('base64');
const test = require('node:test');
const assert = require('node:assert');
const { encrypt, decrypt, hashPassword, verifyPassword } = require('../src/crypto');
const { createUser, defaultPreferences } = require('../src/db');
const { MockAdapter } = require('../src/spacebasic');
const { selectDueUsers, mealsForDate, runDailyBookings, tomorrowISO } = require('../src/scheduler');

test('encryption roundtrip, ciphertext hides plaintext', () => {
  const ct = encrypt('secret-jwt-value');
  assert.ok(!ct.includes('secret-jwt'));
  assert.strictEqual(decrypt(ct), 'secret-jwt-value');
});

test('password hashing verifies and rejects', () => {
  const h = hashPassword('hunter2-hunter2');
  assert.ok(verifyPassword('hunter2-hunter2', h));
  assert.ok(!verifyPassword('wrong', h));
});

function makeUser(db, email, { connected = true, status = 'connected', pauseDates = [] } = {}) {
  const u = createUser(db, { name: email, email, passwordHash: 'x' });
  u.spacebasic = { connected, email, jwtEncrypted: encrypt('mock-jwt'), status, connectedAt: null };
  u.pauseDates = pauseDates;
  return u;
}

test('scheduler selects only connected, unpaused users', () => {
  const db = { users: [], bookings: [] };
  makeUser(db, 'a@x.com');
  makeUser(db, 'b@x.com', { pauseDates: ['2026-12-23'] });
  makeUser(db, 'c@x.com', { status: 'token_expired' });
  makeUser(db, 'd@x.com', { connected: false, status: 'not_connected' });
  const due = selectDueUsers(db.users, '2026-12-23');
  assert.deepStrictEqual(due.map(u => u.email), ['a@x.com']);
});

test('mealsForDate uses weekday preferences', () => {
  const db = { users: [], bookings: [] };
  const u = makeUser(db, 'a@x.com');
  u.preferences = defaultPreferences();
  u.preferences[3] = { breakfast: 'egg', lunch: 'non-veg', dinner: 'skip' }; // Wednesday
  assert.deepStrictEqual(mealsForDate(u, '2026-12-23'), u.preferences[3]); // 23 Dec 2026 = Wed
});

test('mock booking run records success for due users', async () => {
  const db = { users: [], bookings: [] };
  makeUser(db, 'a@x.com'); makeUser(db, 'b@x.com');
  const results = await runDailyBookings(db, new MockAdapter(), { date: '2026-12-23', delayMs: 0 });
  assert.strictEqual(results.filter(r => r.status === 'booked').length, 2);
  assert.strictEqual(db.bookings.length, 2);
});

test('expired token marks user for re-login, no retry loop', async () => {
  const db = { users: [], bookings: [] };
  const u = makeUser(db, 'a@x.com');
  u.spacebasic.jwtEncrypted = encrypt('expired-jwt');
  const results = await runDailyBookings(db, new MockAdapter(), { date: '2026-12-23', delayMs: 0 });
  assert.strictEqual(results[0].status, 'token_expired');
  assert.strictEqual(u.spacebasic.status, 'token_expired');
});

test('tomorrowISO advances one day', () => {
  assert.strictEqual(tomorrowISO(new Date('2026-12-22T10:00:00')), '2026-12-23');
});
