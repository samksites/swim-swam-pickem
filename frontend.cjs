#!/usr/bin/env node
const path = require('node:path');
const { root, start, stop } = require('./scripts/process-manager.cjs');

async function main() {
  const action = process.argv[2];
  if (process.argv.length !== 3 || !['start', 'stop'].includes(action)) {
    throw new Error('Usage: ./frontend.cjs start|stop');
  }
  if (action === 'stop') {
    await stop('frontend');
    return;
  }
  const cwd = path.join(root, 'swim-swam-front-end');
  await start('frontend', cwd, [path.join(cwd, 'node_modules/vite/bin/vite.js'), '--strictPort'],
    /Local:\s+https?:\/\//);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
