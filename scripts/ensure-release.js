'use strict';

// Makes sure a version that is on npm has its GitHub release and tag. npm is the record of what
// shipped: when creating the release fails after a publish (GitHub answered HTTP 500 for v1.0.29
// on 2026-12-28), the next run creates it instead of publishing past it.
// Usage: node scripts/ensure-release.js [version commit]
// With no arguments: the latest version on npm, at the commit npm recorded when publishing it.

const { execFileSync } = require('node:child_process');

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const { name } = require(`${process.cwd()}/package.json`);

// Only "not found" means missing; any other failure (an outage) must not lead to a create.
const released = (tag) => {
  try {
    run('gh', ['release', 'view', tag]);
    return true;
  } catch (error) {
    if (String(error.stderr).includes('release not found')) return false;
    throw error;
  }
};

const latest = run('npm', ['view', name, 'version']);
const version = process.argv[2] || latest;
const tag = `v${version}`;

if (released(tag)) {
  console.log(`${tag} is already released.`);
} else {
  const commit = process.argv[3] || run('npm', ['view', `${name}@${version}`, 'gitHead']);
  if (!commit) throw new Error(`npm has no commit for ${name}@${version}; create ${tag} by hand`);
  // The registry can still answer with the previous version just after a publish, so only a
  // version that is behind the registry's is kept from becoming "Latest".
  const behind = latest.localeCompare(version, 'en', { numeric: true }) > 0;
  try {
    run('gh', ['release', 'create', tag, '--target', commit, '--title', tag, '--generate-notes', `--latest=${!behind}`]);
  } catch (error) {
    // GitHub can create the release and still answer with an error.
    if (!released(tag)) throw error;
  }
  console.log(`Released ${tag} at ${commit}.`);
}
