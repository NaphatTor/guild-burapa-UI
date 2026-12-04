import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

await mkdir('.angular/admin-tests', { recursive: true });
await build({
  entryPoints: ['tests/admin-member-and-account-management.test.ts'], outfile: '.angular/admin-tests/admin-member-and-account-management.test.mjs',
  bundle: true, platform: 'node', format: 'esm', packages: 'external'
});
const result = spawnSync(process.execPath, ['--import', '@angular/compiler', '--test', '.angular/admin-tests/admin-member-and-account-management.test.mjs'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
