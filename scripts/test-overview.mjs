import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

await mkdir('.angular/overview-tests', { recursive: true });
await build({
  entryPoints: ['tests/guild-flower-inventory.test.ts'],
  outfile: '.angular/overview-tests/guild-flower-inventory.test.mjs',
  bundle: true, platform: 'node', format: 'esm', packages: 'external'
});
const result = spawnSync(process.execPath, ['--test', '.angular/overview-tests/guild-flower-inventory.test.mjs'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
