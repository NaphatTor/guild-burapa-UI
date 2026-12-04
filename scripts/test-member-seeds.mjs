import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

await mkdir('.angular/member-seeds-tests', { recursive: true });
await build({
  entryPoints: ['tests/member-flower-inventory.test.ts'],
  outfile: '.angular/member-seeds-tests/member-flower-inventory.test.mjs',
  bundle: true, platform: 'node', format: 'esm', packages: 'external'
});
const result = spawnSync(process.execPath, ['--test', '.angular/member-seeds-tests/member-flower-inventory.test.mjs'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
