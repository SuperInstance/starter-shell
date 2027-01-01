import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The publish guard.
 *
 * WHY THIS EXISTS
 * ---------------
 * @superinstance/starter-shell 0.1.1, 0.1.2 and 0.1.3 were published from a
 * package whose manifest declared
 *
 *     "main": "index.js",
 *     "bin": { "starter-shell": "bin/starter-shell.js" },
 *     "files": ["bin/", "README.md"]
 *
 * but there has never been an index.js in this repository. The published
 * tarball shipped bin/starter-shell.js, LICENSE, README.md and package.json
 * -- and the "main" pointed at a file that was not in it. A consumer who
 * did require("@superinstance/starter-shell") got a MODULE_NOT_FOUND.
 *
 * NOTE THIS IS NOT THE "THE BUILD NEVER RAN" DEFECT
 * -------------------------------------------------
 * The other packages in this fleet were broken because a build step did not
 * run before packing. This package has no build step: bin/starter-shell.js
 * and index.js are both hand-written and committed. So the "prepack" hook
 * shape does not apply here, and the guard below asserts the invariant that
 * actually holds for this package instead:
 *
 *     every file the manifest points at is COMMITTED to the repository
 *
 * It is checked with "git ls-files", not with a filesystem stat, because a
 * file that exists in the working tree but was never committed is exactly
 * how a package ends up shipping a "main" that is not in its tarball.
 *
 * WHAT THIS TEST GUARDS
 * ---------------------
 * It packs the package from a PRISTINE COPY -- no .git, no node_modules of
 * its own -- which is exactly the state a CI runner and a fresh tag checkout
 * are in. It then asserts that every file the manifest points at (the "main"
 * target and every "bin" target) is present in the tarball npm produced,
 * that the LICENSE and the README ship, and that the shipped files parse as
 * modules.
 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));

/** Normalise a manifest path the way npm does: no leading "./", posix separators. */
function normalise(p) {
  return String(p).replace(/^\.\//, '').split(path.sep).join('/');
}

/** Files that make up a pristine source checkout (what npm would pack from). */
const SOURCE_ENTRIES = [
  'package.json',
  'package-lock.json',
  'README.md',
  'LICENSE',
  'index.js',
  'bin',
];

/**
 * Copy the package sources into a temp directory, WITHOUT .git -- i.e. what
 * a fresh clone looks like. node_modules is symlinked in so that npm can
 * run, but npm never puts node_modules in a tarball, so it does not affect
 * the inventory under test.
 */
function pristineCheckout() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'starter-shell-pack-'));
  for (const entry of SOURCE_ENTRIES) {
    const from = path.join(repoRoot, entry);
    if (!fs.existsSync(from)) continue;
    fs.cpSync(from, path.join(tmp, entry), { recursive: true });
  }
  const nodeModules = path.join(repoRoot, 'node_modules');
  if (fs.existsSync(nodeModules)) {
    fs.symlinkSync(nodeModules, path.join(tmp, 'node_modules'), 'dir');
  }
  return tmp;
}

/** Run "npm pack --dry-run --json" in dir and return the file inventory. */
function packInventory(dir) {
  const stdout = execFileSync('npm', ['pack', '--dry-run', '--json'], {
    cwd: dir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const parsed = JSON.parse(stdout.slice(stdout.indexOf('[')));
  const entry = Array.isArray(parsed) ? parsed[0] : parsed;
  return {
    filename: entry.filename,
    files: entry.files.map((f) => normalise(f.path)),
  };
}

/** Every path the manifest points at: the "main" target and each "bin" target. */
function manifestTargets() {
  const targets = [];
  if (pkg.main) targets.push(normalise(pkg.main));
  for (const target of Object.values(pkg.bin ?? {})) targets.push(normalise(target));
  return targets;
}

test('every file the manifest points at is committed to the repository', () => {
  // This package has no build step, so there is no "prepack" hook to assert.
  // The equivalent invariant is that the files the manifest names are
  // COMMITTED, not merely present in a working tree. "git ls-files" is the
  // check: a file that was never committed cannot ship in a tarball.
  const tracked = new Set(
    execFileSync('git', ['ls-files'], { cwd: repoRoot, encoding: 'utf8' })
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
  );

  const targets = manifestTargets();
  assert.ok(targets.length > 0, 'package.json must declare a "main" or a "bin" entry');

  for (const target of targets) {
    assert.ok(
      tracked.has(target),
      'the manifest points at "' +
        target +
        '", but that file is not tracked by git. A file that is not committed ' +
        'cannot ship in the tarball, so the published package would be broken.'
    );
    assert.ok(
      fs.existsSync(path.join(repoRoot, target)),
      'the manifest points at "' + target + '", but that file does not exist.'
    );
  }
});

test('the bin path is already in the form npm publishes', () => {
  // npm 11 normalises bin targets on publish. A target written as
  // "./bin/starter-shell.js" is rewritten to "bin/starter-shell.js", and npm
  // reports that rewrite as an auto-corrected error -- which is exactly the
  // kind of noise that hides a real publish error.
  for (const [name, target] of Object.entries(pkg.bin ?? {})) {
    assert.equal(
      target,
      normalise(target),
      'bin["' +
        name +
        '"] is written as "' +
        target +
        '" but npm normalises it to "' +
        normalise(target) +
        '", so every publish reports the manifest as auto-corrected.'
    );
  }
});

test('the packed tarball ships every file the manifest points at', () => {
  const tmp = pristineCheckout();
  try {
    const inventory = packInventory(tmp);

    for (const target of manifestTargets()) {
      assert.ok(
        inventory.files.includes(target),
        'the packed tarball does not contain the target "' +
          target +
          '". A consumer who installs this package gets a MODULE_NOT_FOUND.'
      );
    }

    for (const required of ['package.json', 'README.md', 'LICENSE']) {
      assert.ok(
        inventory.files.includes(required),
        'the packed tarball does not contain "' + required + '"'
      );
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the shipped entry point is a parseable module', () => {
  const tmp = pristineCheckout();
  try {
    const stdout = execFileSync('npm', ['pack', '--json'], {
      cwd: tmp,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const parsed = JSON.parse(stdout.slice(stdout.indexOf('[')));
    const entry = Array.isArray(parsed) ? parsed[0] : parsed;
    const tarball = path.join(tmp, entry.filename);

    const extracted = fs.mkdtempSync(path.join(os.tmpdir(), 'starter-shell-tar-'));
    try {
      execFileSync('tar', ['-xzf', tarball, '-C', extracted], { stdio: 'ignore' });

      // node --check parses without resolving imports, so this proves the
      // shipped files are syntactically valid CommonJS -- which is what
      // "node bin/starter-shell.js" will choke on first if they are not.
      const ext = pkg.type === 'module' ? 'mjs' : 'cjs';
      for (const target of manifestTargets()) {
        const shipped = path.join(extracted, 'package', target);
        assert.ok(fs.existsSync(shipped), 'the tarball does not contain package/' + target);
        assert.ok(fs.statSync(shipped).size > 0, 'package/' + target + ' is empty');

        const asModule = path.join(extracted, 'entry-check-' + target.replace(/\//g, '_') + '.' + ext);
        fs.copyFileSync(shipped, asModule);
        execFileSync(process.execPath, ['--check', asModule], { stdio: 'pipe' });
      }
    } finally {
      fs.rmSync(extracted, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
