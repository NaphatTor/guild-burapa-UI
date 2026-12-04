import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

await mkdir('.angular/auth-tests', { recursive: true });
await build({
  entryPoints: ['tests/firebase-auth-and-route-guards.test.ts'],
  outfile: '.angular/auth-tests/firebase-auth-and-route-guards.test.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external'
});
const result = spawnSync(process.execPath, ['--test', '.angular/auth-tests/firebase-auth-and-route-guards.test.mjs'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
