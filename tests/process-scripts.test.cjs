const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

test('scripts manage their own processes and preserve them when the worker build fails', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pickem-process-test-'));
  const source = path.resolve(__dirname, '..');
  const write = (file, contents, mode = 0o644) => {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents, { mode });
  };
  for (const file of ['server.cjs', 'frontend.cjs', 'scripts/process-manager.cjs']) {
    write(file, fs.readFileSync(path.join(source, file)));
  }
  write('bin/npm', '#!/bin/sh\n[ ! -f "$TEST_ROOT/fail-build" ]\n', 0o755);
  write('swim-swam-server/node_modules/nodemon/bin/nodemon.js',
    "console.log('Server running at http://localhost:3000'); setInterval(() => {}, 1000);\n");
  write('swim-swam-server/dist/cron-worker/cron-process/src/worker.js',
    'setInterval(() => {}, 1000);\n');
  write('swim-swam-front-end/node_modules/vite/bin/vite.js',
    "console.log('Local: http://localhost:5173/'); setInterval(() => {}, 1000);\n");
  const env = { ...process.env, PATH: `${path.join(root, 'bin')}:${process.env.PATH}`, TEST_ROOT: root };
  const run = (script, ...args) => spawnSync(process.execPath, [path.join(root, script), ...args], {
    encoding: 'utf8', env, timeout: 30000,
  });

  const record = (name) => JSON.parse(fs.readFileSync(path.join(root, '.local-processes', `${name}.json`), 'utf8'));

  try {
    let result = run('server.cjs');
    assert.equal(result.status, 0, result.stderr);
    const firstServer = record('server').pid;
    const firstWorker = record('worker').pid;

    fs.writeFileSync(path.join(root, 'fail-build'), '');
    result = run('server.cjs');
    assert.notEqual(result.status, 0);
    assert.equal(record('server').pid, firstServer);
    assert.equal(record('worker').pid, firstWorker);
    fs.unlinkSync(path.join(root, 'fail-build'));

    result = run('server.cjs');
    assert.equal(result.status, 0, result.stderr);
    assert.notEqual(record('server').pid, firstServer);
    assert.notEqual(record('worker').pid, firstWorker);

    result = run('frontend.cjs', 'start');
    assert.equal(result.status, 0, result.stderr);
    const frontend = record('frontend').pid;
    result = run('frontend.cjs', 'start');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(record('frontend').pid, frontend);
    result = run('frontend.cjs', 'stop');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.existsSync(path.join(root, '.local-processes/frontend.json')), false);
    assert.notEqual(run('frontend.cjs', 'invalid').status, 0);
  } finally {
    const cleanup = spawnSync(process.execPath, ['-e',
      "const p = require('./scripts/process-manager.cjs'); (async () => { for (const n of ['frontend', 'worker', 'server']) await p.stop(n); })().catch(e => { console.error(e); process.exitCode = 1; });",
    ], { cwd: root, encoding: 'utf8', timeout: 35000 });
    assert.equal(cleanup.status, 0, cleanup.stderr);
    fs.rmSync(root, { recursive: true });
  }
});

test('frontend serves requests and stops', {
  skip: !fs.existsSync(path.resolve(__dirname, '../swim-swam-front-end/node_modules/vite/bin/vite.js')),
}, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pickem-vite-test-'));
  const source = path.resolve(__dirname, '..');
  const frontend = path.join(root, 'swim-swam-front-end');
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.mkdirSync(frontend);
  fs.copyFileSync(path.join(source, 'frontend.cjs'), path.join(root, 'frontend.cjs'));
  fs.copyFileSync(path.join(source, 'scripts/process-manager.cjs'), path.join(root, 'scripts/process-manager.cjs'));
  fs.symlinkSync(path.join(source, 'swim-swam-front-end/node_modules'), path.join(frontend, 'node_modules'));
  fs.writeFileSync(path.join(frontend, 'index.html'), '<h1>Vite test</h1>');

  const socket = net.createServer();
  await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  await new Promise((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));
  fs.writeFileSync(path.join(frontend, 'vite.config.js'),
    `module.exports = { server: { port: ${port}, host: '127.0.0.1' } };\n`);

  const run = (action) => spawnSync(process.execPath, [path.join(root, 'frontend.cjs'), action], {
    encoding: 'utf8', timeout: 30000,
  });
  try {
    const result = run('start');
    assert.equal(result.status, 0, result.stderr);
    const body = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}/`, (response) => {
        let data = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => { data += chunk; });
        response.on('end', () => resolve(data));
      }).on('error', reject);
    });
    assert.match(body, /Vite test/);
  } finally {
    const result = run('stop');
    assert.equal(result.status, 0, result.stderr);
    fs.rmSync(root, { recursive: true });
  }
});
