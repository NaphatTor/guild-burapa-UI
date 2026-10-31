// Every host here must stay on loopback: the suite writes data and must never reach production.
export const AUTH = 'http://127.0.0.1:9098';
export const FIRESTORE = 'http://127.0.0.1:8083';
export const API = 'http://127.0.0.1:8082/api/v1';
export const PROJECT = 'burapa-ed6dd';
export const EMAIL_DOMAIN = `${PROJECT}.firebaseapp.com`;

/** Accounts created by fixtures/seed.mjs (fictional, emulator only). */
export const ADMIN = { user: 'simadmin', pass: 'Sim-Admin-1' };
export const MEMBER = { user: 'sim.member1', pass: 'Sim-Member-1' };
export const MEMBER2 = { user: 'sim.member2', pass: 'Sim-Member-2' };

for (const url of [AUTH, FIRESTORE, API, process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4201']) {
  const host = new URL(url).hostname;
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) throw new Error(`E2E refuses non-loopback host: ${url}`);
}
