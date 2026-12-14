import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { partialUpdateStatus, root } from './shared.mjs';

const args = process.argv.slice(2);
function run(script, parameters = []) {
  const result = spawnSync(process.execPath, [join(root, 'pipeline', script), ...parameters], { stdio:'inherit' });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

const fetchStatus = run('fetch.mjs', args);
if (args.includes('--help') || ![0, partialUpdateStatus].includes(fetchStatus)) {
  process.exitCode = fetchStatus;
} else {
  process.exitCode = run('build.mjs') || fetchStatus;
}
