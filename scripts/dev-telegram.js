const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');
const processes = [
  {
    name: 'next',
    args: [require.resolve('next/dist/bin/next'), 'dev']
  },
  {
    name: 'telegram-bot',
    args: [path.join(__dirname, 'telegram-bot.js')]
  }
];

let stopping = false;
let exitCode = 0;
const children = [];

function stopAll(code) {
  if (code && exitCode === 0) exitCode = code;
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill();
  }
}

for (const processInfo of processes) {
  const child = spawn(process.execPath, processInfo.args, {
    cwd: root,
    env: process.env,
    stdio: 'inherit'
  });
  children.push(child);
  child.on('error', error => {
    console.error(`[dev:${processInfo.name}] failed to start`, error.message);
    stopAll(1);
  });
  child.on('exit', (code, signal) => {
    if (!stopping) {
      if (code !== 0) {
        console.error(`[dev:${processInfo.name}] exited`, signal || code);
        stopAll(code || 1);
      } else {
        stopAll(0);
      }
    }
    if (children.every(process => process.exitCode !== null)) {
      process.exitCode = exitCode;
    }
  });
}

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
