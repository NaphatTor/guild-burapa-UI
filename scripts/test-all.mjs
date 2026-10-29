import { spawnSync } from 'node:child_process';

for (const suite of ['auth', 'api', 'member-seeds', 'overview', 'performance', 'admin', 'dom', 'migration', 'hosting']) {
  const result = spawnSync(process.execPath, [`scripts/test-${suite}.mjs`], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
