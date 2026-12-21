// Emulator-only simulation seed (fictional data). Hosts are hardcoded loopback; never point this at production.
const AUTH = 'http://127.0.0.1:9098', FS = 'http://127.0.0.1:8083', API = 'http://127.0.0.1:8082/api/v1';
const PROJECT = 'burapa-ed6dd', DOMAIN = 'burapa-ed6dd.firebaseapp.com';
const ADMIN = { user: 'simadmin', pass: 'Sim-Admin-1' };
const MEMBERS = 34, INACTIVE = 2, FLOWERS = 300;
const j = async (r) => {
  const t = await r.text();
  try {
    return JSON.parse(t);
  } catch (error) {
    console.debug('Seed response is not JSON', error instanceof Error ? error.name : typeof error);
    return t;
  }
};
async function authCall(path, body) {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/${path}?key=emulator`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const out = await j(r); if (!r.ok) throw new Error(`${path} ${r.status} ${JSON.stringify(out)}`); return out;
}
const fsDoc = (path, fields) => fetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, {
  method: 'PATCH', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ fields }) });
const s = (v) => ({ stringValue: v }), b = (v) => ({ booleanValue: v }), nul = { nullValue: null }, ts = { timestampValue: new Date().toISOString() };
async function api(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const out = await j(r); if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(out)}`); return out;
}
const signIn = async (user, pass) => (await authCall('accounts:signInWithPassword', { email: `${user}@${DOMAIN}`, password: pass, returnSecureToken: true })).idToken;
let seed = 20261029; const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

const created = await authCall('accounts:signUp', { email: `${ADMIN.user}@${DOMAIN}`, password: ADMIN.pass, returnSecureToken: true });
const meta = { uid: s(created.localId), username: s(ADMIN.user), role: s('ADMIN'), memberId: nul };
if (!(await fsDoc(`users/${created.localId}`, { ...meta, active: b(true), provisioning: b(false), createdAt: ts, updatedAt: ts })).ok) throw new Error('users doc');
if (!(await fsDoc(`usernames/${ADMIN.user}`, { ...meta, state: s('ACTIVE'), createdAt: ts, updatedAt: ts })).ok) throw new Error('usernames doc');
const token = await signIn(ADMIN.user, ADMIN.pass);

const members = [];
for (let i = 1; i <= MEMBERS + INACTIVE; i++)
  members.push(await api('POST', '/admin/members', token, { gameName: `สมาชิกจำลอง ${String(i).padStart(2, '0')}`, nickname: i % 3 ? `เล่น${i}` : null }));
const active = members.slice(0, MEMBERS);

const flowers = [];
for (let i = 1; i <= FLOWERS; i++) flowers.push(await api('POST', '/flowers', token, { name: `ดอกจำลอง ${String(i).padStart(3, '0')}` }));

let links = 0;
for (const m of members) {
  const count = 60 + Math.floor(rand() * 61);
  const pick = new Set(); while (pick.size < count) pick.add(flowers[Math.floor(rand() * FLOWERS)].flowerId);
  await api('PUT', `/members/${m.memberId}/seeds`, token, { expectedVersion: 0, flowerIds: [...pick] });
  links += count;
}

for (const m of members.slice(MEMBERS)) await api('PATCH', `/admin/members/${m.memberId}`, token, { active: false });

await api('POST', '/admin/accounts', token, { username: 'sim.member1', temporaryPassword: 'Sim-Member-1', role: 'MEMBER', memberId: active[0].memberId });
await api('POST', '/admin/accounts', token, { username: 'sim.member2', temporaryPassword: 'Sim-Member-2', role: 'MEMBER', memberId: active[1].memberId });

const dates = ['2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18', '2026-10-25'];
await api('PUT', '/admin/performance/settings', token, { passThreshold: 230 });
for (const [i, date] of dates.entries()) {
  await api('POST', '/admin/performance/rounds', token, { roundNo: i + 1, date });
  const entries = active.map((m) => {
    const r = rand();
    if (r < 0.06) return { memberId: m.memberId, kind: 'ABSENT' };
    if (r < 0.12) return { memberId: m.memberId, kind: 'NO_SCORE' };
    return { memberId: m.memberId, kind: 'SCORE', score: 150 + Math.floor(rand() * 650) };
  });
  await api('PUT', `/admin/performance/rounds/${i + 1}/scores`, token, { entries });
}
for (const m of active) {
  let total = 200 + Math.floor(rand() * 800);
  for (const date of ['2026-10-11', '2026-10-25']) { await api('POST', `/admin/performance/members/${m.memberId}/donations`, token, { total, recordedOn: date }); total += Math.floor(rand() * 600); }
}
console.log(JSON.stringify({ members: members.length, active: active.length, flowers: flowers.length, seedLinks: links, rounds: dates.length,
  accounts: { admin: `${ADMIN.user} / ${ADMIN.pass}`, member: 'sim.member1 / Sim-Member-1' } }));
