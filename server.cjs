#!/usr/bin/env node
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { root, start, stop } = require('./scripts/process-manager.cjs');

async function main() {
  if (process.argv.length !== 2) throw new Error('Usage: ./server.cjs');
  const cwd = path.join(root, 'swim-swam-server');
  const build = spawnSync('npm', ['run', 'build:worker'], { cwd, stdio: 'inherit' });
  if (build.error) throw build.error;
  if (build.status !== 0) throw new Error('Worker build failed; existing processes were not restarted.');

  await stop('worker');
  await stop('server');
  await start('server', cwd, [path.join(cwd, 'node_modules/nodemon/bin/nodemon.js'), 'src/index.ts'],
    /Server running at http:\/\//);
  await start('worker', cwd, [
    '-e',
    "require(process.argv[1]); console.log('Worker initialized');",
    path.join(cwd, 'dist/cron-worker/cron-process/src/worker.js'),
  ], /Worker initialized/);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
