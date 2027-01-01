#!/usr/bin/env node
// @superinstance/starter-shell — npm wrapper for the Python starter-shell CLI
// For full functionality, see: pip install starter-shell

const { run } = require('../index.js');

process.exit(run(process.argv.slice(2)));
