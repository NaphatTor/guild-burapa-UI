import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ADMIN, API, AUTH, EMAIL_DOMAIN } from './fixtures/env';

async function reachable(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(5000) });
    return true;
  } catch (error) {
    console.debug('E2E service readiness check failed', error instanceof Error ? error.name : typeof error);
    return false;
  }
}

export default async function globalSetup(): Promise<void> {
  const ui = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4201';
  for (const [name, url] of [['Auth emulator', AUTH], ['API', API], ['UI (ng serve)', ui]] as const)
    if (!(await reachable(url))) throw new Error(`${name} is not reachable at ${url}. Start the local stack first (see e2e/README.md).`);

  // Seed once: an empty emulator has no admin account yet.
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${ADMIN.user}@${EMAIL_DOMAIN}`, password: ADMIN.pass, returnSecureToken: true }),
  });
  if (r.ok) return;
  const seed = fileURLToPath(new URL('./fixtures/seed.mjs', import.meta.url));
  console.log('[e2e] emulator is empty, seeding fictional data...');
  console.log(execFileSync(process.execPath, [seed], { encoding: 'utf8' }));
}
