import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

await mkdir('.angular/auth-tests', { recursive: true });
await build({
  entryPoints: ['tests/auth.test.ts'],
  outfile: '.angular/auth-tests/auth.test.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external'
});
const result = spawnSync(process.execPath, ['--test', '.angular/auth-tests/auth.test.mjs'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
