'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Tiny JSON-file store for the MVP. Swap for Postgres/SQLite before public scale.
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json');

function load() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch { return { users: [], bookings: [] }; }
}

function save(db) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE); // atomic-ish replace
}

function createUser(db, { name, email, passwordHash, isAdmin }) {
  const user = {
    id: crypto.randomUUID(), name, email: email.toLowerCase(), passwordHash,
    isAdmin: !!isAdmin, createdAt: new Date().toISOString(),
    spacebasic: { connected: false, email: null, jwtEncrypted: null, status: 'not_connected', connectedAt: null },
    preferences: defaultPreferences(), pauseDates: [],
  };
  db.users.push(user);
  return user;
}

const MEALS = ['breakfast', 'lunch', 'dinner'];
const MEAL_TYPES = ['veg', 'non-veg', 'egg', 'skip']; // TODO: verify real options during discovery

function defaultPreferences() {
  // keys 0=Sunday .. 6=Saturday
  const prefs = {};
  for (let d = 0; d < 7; d++) prefs[d] = { breakfast: 'veg', lunch: 'veg', dinner: 'veg' };
  return prefs;
}

module.exports = { load, save, createUser, defaultPreferences, MEALS, MEAL_TYPES, DATA_FILE };
