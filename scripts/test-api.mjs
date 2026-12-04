import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

await mkdir('.angular/api-tests', { recursive: true });
await build({
  entryPoints: ['tests/api-client-and-http-policy.test.ts'],
  outfile: '.angular/api-tests/api-client-and-http-policy.test.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external'
});
const result = spawnSync(process.execPath, ['--test', '.angular/api-tests/api-client-and-http-policy.test.mjs'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
