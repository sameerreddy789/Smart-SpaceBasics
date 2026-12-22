'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { load, save, createUser, MEALS, MEAL_TYPES } = require('./db');
const { encrypt, hashPassword, verifyPassword } = require('./crypto');
const { getAdapter } = require('./spacebasic');
const { runDailyBookings, tomorrowISO } = require('./scheduler');

const PORT = Number(process.env.PORT || 3000);
const sessions = new Map(); // sessionId -> userId (MVP; use signed cookies/store at scale)

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}
function readBody(req) {
  return new Promise(resolve => {
    let data = '';
    req.on('data', c => data += c);
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
  });
}
function sessionUser(req, db) {
  const cookie = req.headers.cookie || '';
  const sid = (cookie.match(/sid=([a-f0-9]+)/) || [])[1];
  const uid = sid && sessions.get(sid);
  return db.users.find(u => u.id === uid) || null;
}
function publicUser(u, db) {
  const mine = db.bookings.filter(b => b.userId === u.id);
  return {
    id: u.id, name: u.name, email: u.email, isAdmin: u.isAdmin,
    spacebasic: { connected: u.spacebasic.connected, email: u.spacebasic.email, status: u.spacebasic.status },
    preferences: u.preferences, pauseDates: u.pauseDates,
    lastBooking: mine[mine.length - 1] || null, nextBookingDate: tomorrowISO(),
  };
}

const server = http.createServer(async (req, res) => {
  const db = load();
  const url = req.url.split('?')[0];

  if (req.method === 'GET' && url === '/') {
    return send(res, 200, fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8'), 'text/html');
  }
  if (req.method === 'POST' && url === '/api/register') {
    const { name, email, password } = await readBody(req);
    if (!name || !email || !password || password.length < 8)
      return send(res, 400, { error: 'Name, email and password (8+ chars) required' });
    if (db.users.some(u => u.email === email.toLowerCase()))
      return send(res, 409, { error: 'Email already registered' });
    const user = createUser(db, { name, email, passwordHash: hashPassword(password),
      isAdmin: email.toLowerCase() === (process.env.ADMIN_EMAIL || '').toLowerCase() });
    save(db);
    return send(res, 201, { ok: true, user: publicUser(user, db) });
  }
  if (req.method === 'POST' && url === '/api/login') {
    const { email, password } = await readBody(req);
    const user = db.users.find(u => u.email === String(email).toLowerCase());
    if (!user || !verifyPassword(password || '', user.passwordHash))
      return send(res, 401, { error: 'Invalid email or password' });
    const sid = crypto.randomBytes(24).toString('hex');
    sessions.set(sid, user.id);
    res.setHeader('Set-Cookie', `sid=${sid}; HttpOnly; Path=/; SameSite=Lax`);
    return send(res, 200, { ok: true, user: publicUser(user, db) });
  }

  const user = sessionUser(req, db);
  if (url.startsWith('/api/') && !user) return send(res, 401, { error: 'Login required' });

  if (req.method === 'GET' && url === '/api/me') return send(res, 200, { user: publicUser(user, db) });

  if (req.method === 'POST' && url === '/api/connect-spacebasic') {
    const { email, password } = await readBody(req);
    try {
      // Password is forwarded to SpaceBasic once and never stored.
      const { jwt } = await getAdapter().login(email, password);
      user.spacebasic = { connected: true, email, jwtEncrypted: encrypt(jwt),
        status: 'connected', connectedAt: new Date().toISOString() };
      save(db);
      return send(res, 200, { ok: true, user: publicUser(user, db) });
    } catch (err) {
      return send(res, 400, { error: err.message || 'SpaceBasic login failed' });
    }
  }
  if (req.method === 'POST' && url === '/api/disconnect-spacebasic') {
    user.spacebasic = { connected: false, email: null, jwtEncrypted: null, status: 'not_connected', connectedAt: null };
    save(db);
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && url === '/api/preferences') {
    const { preferences, pauseDates } = await readBody(req);
    if (preferences) {
      for (let d = 0; d < 7; d++) for (const meal of MEALS) {
        const v = preferences[d] && preferences[d][meal];
        if (!MEAL_TYPES.includes(v)) return send(res, 400, { error: `Invalid meal type: ${v}` });
      }
      user.preferences = preferences;
    }
    if (Array.isArray(pauseDates)) user.pauseDates = pauseDates.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d));
    save(db);
    return send(res, 200, { ok: true, user: publicUser(user, db) });
  }
  if (req.method === 'POST' && url === '/api/book-now') { // manual trigger / demo
    const results = await runDailyBookings(db, getAdapter(), { delayMs: 0 });
    save(db);
    return send(res, 200, { ok: true, results });
  }
  if (req.method === 'GET' && url === '/api/admin/users') {
    if (!user.isAdmin) return send(res, 403, { error: 'Admin only' });
    return send(res, 200, { users: db.users.map(u => publicUser(u, db)),
      bookings: db.bookings.slice(-100) });
  }
  return send(res, 404, { error: 'Not found' });
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Smart-SpaceBasics on http://localhost:${PORT} (adapter: ${process.env.SPACEBASIC_ADAPTER || 'mock'})`));
}
module.exports = { server };
