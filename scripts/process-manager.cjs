const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const stateDir = path.join(root, '.local-processes');

function statePath(name) {
  return path.join(stateDir, `${name}.json`);
}

function processIdentity(pid) {
  const result = spawnSync('ps', ['-p', String(pid), '-o', 'lstart=', '-o', 'command='], {
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  if (result.status === 1 && !result.stdout.trim()) return null;
  if (result.status !== 0) throw new Error(`Could not inspect process ${pid}: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

function groupExists(pid) {
  const result = spawnSync('ps', ['-axo', 'pgid=,stat='], { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Could not inspect process groups: ${result.stderr.trim()}`);
  return result.stdout.split('\n').some((line) => {
    const [group, status] = line.trim().split(/\s+/);
    return Number(group) === pid && status && !status.startsWith('Z');
  });
}

function managedProcess(name) {
  let state;
  try {
    state = JSON.parse(fs.readFileSync(statePath(name), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (!Number.isSafeInteger(state.pid) || state.pid <= 1 || typeof state.identity !== 'string') {
    throw new Error(`Invalid process record: ${statePath(name)}`);
  }
  if (processIdentity(state.pid) !== state.identity) {
    if (groupExists(state.pid)) {
      throw new Error(`Cannot safely identify ${name} process group ${state.pid}; inspect it manually.`);
    }
    fs.unlinkSync(statePath(name));
    return null;
  }
  return state;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function stop(name) {
  const state = managedProcess(name);
  if (!state) {
    console.log(`${name} is not running under these scripts.`);
    return;
  }
  try {
    process.kill(-state.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  for (let i = 0; i < 100; i++) {
    if (!groupExists(state.pid)) {
      fs.unlinkSync(statePath(name));
      console.log(`${name} stopped.`);
      return;
    }
    await sleep(100);
  }
  throw new Error(`${name} did not stop within 10 seconds; check PID ${state.pid}.`);
}

async function start(name, cwd, args, readyPattern) {
  if (managedProcess(name)) {
    console.log(`${name} is already running.`);
    return;
  }
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const logPath = path.join(stateDir, `${name}.log`);
  const log = fs.openSync(logPath, 'w', 0o600);
  let child;
  try {
    child = spawn(process.execPath, args, {
      cwd,
      detached: true,
      stdio: ['ignore', log, log],
    });
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
  } finally {
    fs.closeSync(log);
  }
  try {
    const identity = processIdentity(child.pid);
    if (!identity) throw new Error(`${name} exited on startup; see ${logPath}`);
    fs.writeFileSync(statePath(name), JSON.stringify({ pid: child.pid, identity }), { mode: 0o600 });
  } catch (error) {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch (killError) {
      if (killError.code !== 'ESRCH') throw killError;
    }
    throw error;
  } finally {
    child.unref();
  }

  for (let i = 0; i < 200; i++) {
    await sleep(100);
    if (!managedProcess(name)) throw new Error(`${name} exited on startup; see ${logPath}`);
    if (readyPattern.test(fs.readFileSync(logPath, 'utf8'))) {
      console.log(`${name} started (PID ${child.pid}); log: ${logPath}`);
      return;
    }
  }
  await stop(name);
  throw new Error(`${name} did not become ready; see ${logPath}`);
}

module.exports = { root, start, stop };
