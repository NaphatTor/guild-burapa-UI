import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

await mkdir('.angular/dom-tests', { recursive: true });
const compile = spawnSync(process.execPath, ['node_modules/@angular/compiler-cli/bundles/src/bin/ngc.js', '-p', 'tests/dom/tsconfig.json'], { stdio: 'inherit' });
if (compile.status !== 0) process.exit(compile.status ?? 1);
await build({
  entryPoints: ['.angular/dom-tests/compiled/tests/dom/dom.test.js'],
  outfile: '.angular/dom-tests/dom.test.mjs', bundle: true, platform: 'node', format: 'esm', packages: 'external'
});
const result = spawnSync(process.execPath, ['--import', './tests/dom/setup.mjs', '--test', '.angular/dom-tests/dom.test.mjs'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
