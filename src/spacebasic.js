'use strict';
/**
 * SpaceBasic adapter layer — the ONLY place that talks to portal.spacebasic.com.
 *
 * STATUS: real endpoints are NOT verified yet. Nobody has logged in during
 * development. The real adapter below is a skeleton with TODOs; it throws
 * until discovery (see README "Discovery steps") fills in the endpoints.
 * The mock adapter simulates login + booking so the whole tool can be
 * demoed and tested end-to-end without touching the real portal.
 *
 * Adapter interface:
 *   login(email, password)            -> { jwt }        (password used once, never stored)
 *   bookTomorrow(jwt, date, meals)    -> { status: 'booked'|'already_booked', detail }
 *   Errors: throw { code: 'TOKEN_EXPIRED' } when the JWT is rejected,
 *           throw { code: 'TRANSIENT', message } for retryable failures.
 */

class MockAdapter {
  async login(email, password) {
    if (!email || !password) throw { code: 'INVALID', message: 'Email and password required' };
    if (password === 'wrong') throw { code: 'INVALID', message: 'Mock: invalid credentials' };
    // Fake JWT-shaped token for demo only.
    return { jwt: `mock.${Buffer.from(email).toString('base64url')}.${Date.now()}` };
  }
  async bookTomorrow(jwt, date, meals) {
    if (!jwt || jwt.includes('expired')) throw { code: 'TOKEN_EXPIRED', message: 'Mock: token expired' };
    return { status: 'booked', detail: `Mock booking for ${date}: ${JSON.stringify(meals)}` };
  }
}

class RealAdapter {
  constructor() { this.base = 'https://portal.spacebasic.com'; }
  async login(email, password) {
    // TODO(discovery): capture the real login request from a supervised
    // browser session (URL, payload shape, consent-checkbox field, where the
    // JWT comes back — body vs cookie vs localStorage). Then implement:
    //   POST <login endpoint> { email, password, consent: true }
    // Do not guess endpoints or scrape blindly.
    throw { code: 'NOT_IMPLEMENTED', message: 'Real SpaceBasic login not verified yet — run discovery first (README).' };
  }
  async bookTomorrow(jwt, date, meals) {
    // TODO(discovery): mess-booking endpoint, "tomorrow" date format, meal-type
    // enum values, idempotency (already-booked response), cutoff behaviour,
    // and how an expired JWT is signalled (401 vs redirect to /login).
    throw { code: 'NOT_IMPLEMENTED', message: 'Real SpaceBasic booking not verified yet — run discovery first (README).' };
  }
}

function getAdapter() {
  return process.env.SPACEBASIC_ADAPTER === 'real' ? new RealAdapter() : new MockAdapter();
}

module.exports = { MockAdapter, RealAdapter, getAdapter };
