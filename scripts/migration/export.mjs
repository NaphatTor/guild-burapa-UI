import { build } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname, sep } from 'node:path';
import { prepareExport } from './prepare-export.mjs';

try {
  const args = process.argv.slice(2), browserFiles = [];
  let output;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--browser' && args[i + 1]) browserFiles.push(args[++i]);
    else if (args[i] === '--output' && args[i + 1]) output = args[++i];
    else throw new Error('Usage: npm run migration:export -- --output migration-private/export.json [--browser snapshot.json ...]');
  }
  if (!output || !resolve(output).split(sep).includes('migration-private')) throw new Error('Output must be in a migration-private directory');
  const built = await build({ stdin: { contents: "export { MEMBERS } from './src/app/modules/flower-inventory/data/starter-guild-members'; export { STARTER_FLOWERS } from './src/app/modules/flower-inventory/data/starter-flower-names';", resolveDir: process.cwd() },
    bundle: true, write: false, platform: 'node', format: 'esm' });
  const starter = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`);
  const snapshots = [];
  for (const file of browserFiles) {
    let value;
    try {
      value = JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      console.error('Browser snapshot could not be read or parsed', error instanceof Error ? error.name : typeof error);
      throw new Error('Cannot parse a browser snapshot; source is unchanged');
    }
    snapshots.push(value);
  }
  const data = prepareExport(starter.MEMBERS, starter.STARTER_FLOWERS, snapshots);
  await mkdir(dirname(resolve(output)), { recursive: true });
  await writeFile(output, JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ source: browserFiles.length ? 'starter+provided-browser-snapshots' : 'starter-only (no real localStorage read)',
    memberRecords: data.members.length, flowerRecords: data.flowers.length, seedRecords: data.memberSeeds.length,
    warnings: data.warnings.length, next: 'Review this private export, then run the API migration dry-run. No data was uploaded.' }));
} catch (error) { console.error(error.code === 'EEXIST' ? 'Refusing to overwrite an export' : error.message); process.exitCode = 2; }
