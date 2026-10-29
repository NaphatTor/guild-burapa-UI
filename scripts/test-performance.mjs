import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

await mkdir('.angular/performance-tests', { recursive: true });
await build({
  entryPoints: ['tests/performance.test.ts'],
  outfile: '.angular/performance-tests/performance.test.mjs',
  bundle: true, platform: 'node', format: 'esm', packages: 'external'
});
const result = spawnSync(process.execPath, ['--test', '.angular/performance-tests/performance.test.mjs'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
