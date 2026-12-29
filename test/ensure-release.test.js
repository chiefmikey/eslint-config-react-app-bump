'use strict';

// scripts/ensure-release.js against fake `npm` and `gh` programs: no network, no real release.

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const script = path.join(root, 'scripts', 'ensure-release.js');

// `released` lists the tags GitHub has. `create` is how `gh release create` behaves:
// 'ok', 'error' (nothing created) or 'created-but-error'.
const run = ({ released = [], latest = '1.0.5', create = 'ok', view = 'ok', args = [] }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ensure-release-'));
  const state = path.join(dir, 'released');
  const log = path.join(dir, 'log');
  fs.writeFileSync(state, released.map((tag) => `${tag}\n`).join(''));
  fs.writeFileSync(log, '');
  const fake = (name, body) => fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  fake('npm', `case "$3" in gitHead) echo abc123 ;; *) echo ${latest} ;; esac`);
  fake('gh', `
if [ "$2" = view ]; then
  [ ${view} = ok ] || { echo "HTTP 500" >&2; exit 1; }
  grep -qxF "$3" "${state}" || { echo "release not found" >&2; exit 1; }
else
  echo "$*" >> "${log}"
  [ ${create} = error ] || echo "$3" >> "${state}"
  [ ${create} = ok ] || { echo "HTTP 500" >&2; exit 1; }
fi`);
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
    encoding: 'utf8',
  });
  const created = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: result.status, created };
};

test('a released version is left alone', () => {
  assert.deepEqual(run({ released: ['v1.0.5'] }), { status: 0, created: [] });
});

test('a version on npm with no release is released at the commit npm recorded', () => {
  const { status, created } = run({});
  assert.equal(status, 0);
  assert.equal(created.length, 1);
  assert.match(created[0], /^release create v1\.0\.5 --target abc123 .*--latest=true$/);
});

test('the version and commit just published are used as given', () => {
  const { created } = run({ latest: '1.0.4', args: ['1.0.5', 'def456'] });
  assert.match(created[0], /^release create v1\.0\.5 --target def456 .*--latest=true$/);
});

test('an older version does not become the latest release', () => {
  const { created } = run({ latest: '1.0.10', args: ['1.0.9', 'def456'] });
  assert.match(created[0], /--latest=false$/);
});

test('an error answer for a release that was created counts as released', () => {
  assert.equal(run({ create: 'created-but-error' }).status, 0);
});

test('a release that could not be created fails the run', () => {
  assert.notEqual(run({ create: 'error' }).status, 0);
});

test('an unreadable release list creates nothing and fails the run', () => {
  const { status, created } = run({ view: 'error' });
  assert.notEqual(status, 0);
  assert.deepEqual(created, []);
});
