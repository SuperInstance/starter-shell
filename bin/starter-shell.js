#!/usr/bin/env node
// @superinstance/starter-shell — npm wrapper for the Python starter-shell CLI
// For full functionality, see: pip install starter-shell

const { spawnSync } = require('child_process');

function run() {
  // Check if Python starter-shell is installed
  const check = spawnSync('starter-shell', ['--version'], { stdio: 'pipe', encoding: 'utf-8' });
  if (check.status === 0) {
    const args = process.argv.slice(2);
    const r = spawnSync('starter-shell', args, { stdio: 'inherit' });
    process.exit(r.status || 0);
  } else {
    console.error('@superinstance/starter-shell: Python distribution not found.');
    console.error('Install via: pip install starter-shell');
    console.error('Or run: npm install @superinstance/starter-shell (this triggers postinstall)');
    process.exit(1);
  }
}

run();
