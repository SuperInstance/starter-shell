'use strict';
/**
 * index.js -- the entry point of @superinstance/starter-shell.
 *
 * This package is a thin npm wrapper around the Python starter-shell
 * distribution. The command itself lives in bin/starter-shell.js; this
 * module is the same thing as a library, so a caller can do
 *
 *     const { run } = require('@superinstance/starter-shell');
 *     const status = run(['--version']);
 *
 * without the CLI's process.exit() side effects.
 *
 * The manifest has declared "main": "index.js" since the first commit,
 * but there was never an index.js in the package, so every published version
 * shipped a "main" that pointed at a file that was not in the tarball.
 */

const { spawnSync } = require('child_process');

/** The Python console script this package wraps. */
const PYTHON_COMMAND = 'starter-shell';

/** What to tell the user when the Python distribution is not installed. */
const NOT_INSTALLED_MESSAGE = [
  '@superinstance/starter-shell: Python distribution not found.',
  'Install via: pip install starter-shell',
  'Or run: npm install @superinstance/starter-shell (this triggers postinstall)',
];

/**
 * Is the Python distribution installed and on PATH?
 * @returns {boolean}
 */
function isInstalled() {
  const check = spawnSync(PYTHON_COMMAND, ['--version'], {
    stdio: 'pipe',
    encoding: 'utf-8',
  });
  return check.status === 0;
}

/**
 * Run the Python starter-shell CLI.
 * @param {string[]} [args] arguments to pass through to the CLI
 * @returns {number} the exit status of the CLI (1 if it is not installed)
 */
function run(args = []) {
  if (!isInstalled()) {
    for (const line of NOT_INSTALLED_MESSAGE) {
      console.error(line);
    }
    return 1;
  }
  const result = spawnSync(PYTHON_COMMAND, args, { stdio: 'inherit' });
  return result.status || 0;
}

module.exports = { run, isInstalled };
