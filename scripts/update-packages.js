'use strict';

// Bumps each dependency's range to its latest published version, one package at a time. A bump
// is kept only if `npm test` still passes with it; otherwise it is reverted and reported, so a
// breaking major (for example a parser that drops ESLint 8) never reaches a pull request.
// Writes update-summary.md and prints `updated=<n>` for the workflow.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const files = ['package.json', 'package-lock.json'];
const read = () => files.map((file) => fs.readFileSync(file, 'utf8'));
const restore = (saved) => files.forEach((file, i) => fs.writeFileSync(file, saved[i]));

run('npm', ['install', '--no-audit', '--no-fund']);

const dependencies = JSON.parse(fs.readFileSync('package.json', 'utf8')).dependencies;
const kept = [];
const skipped = [];

for (const [name, spec] of Object.entries(dependencies)) {
  const latest = run('npm', ['view', name, 'version']).trim();
  const next = `^${latest}`;
  if (next === spec || latest.includes('-')) continue;

  const saved = read();
  try {
    run('npm', ['pkg', 'set', `dependencies.${name}=${next}`]);
    run('npm', ['install', '--no-audit', '--no-fund']);
    run('npm', ['test']);
    kept.push(`${name} ${spec} -> ${next}`);
  } catch (error) {
    restore(saved);
    run('npm', ['install', '--no-audit', '--no-fund']);
    const reason = String(error.stderr || error.message).trim().split('\n').find(Boolean) || 'tests failed';
    skipped.push(`${name} ${spec} -> ${next} (${reason.slice(0, 160)})`);
  }
}

const lines = [
  '## Updated',
  ...(kept.length ? kept.map((line) => `- ${line}`) : ['- nothing']),
  '',
  '## Held back (tests failed with the new version)',
  ...(skipped.length ? skipped.map((line) => `- ${line}`) : ['- nothing']),
  '',
];
fs.writeFileSync('update-summary.md', lines.join('\n'));
console.log(lines.join('\n'));
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `updated=${kept.length}\n`);
