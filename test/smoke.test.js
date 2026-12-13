'use strict';

// Smoke test: every shareable config in this package must load under ESLint 8 (the declared
// peer), resolve all of its plugins and parsers, and lint real JSX, TypeScript and Jest files
// without a fatal parse or config error.

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { ESLint } = require('eslint');

const root = path.resolve(__dirname, '..');
const fixtures = path.join(__dirname, 'fixtures');

const index = path.join(root, 'index.js');
const jest = path.join(root, 'jest.js');

// jest.js is an add-on (`extends: ['react-app', 'react-app/jest']`), so it is tested on top of index.js.
const configs = {
  'index.js': { extends: [index] },
  'index.js + jest.js': { extends: [index, jest] },
};

for (const [name, config] of Object.entries(configs)) {
  test(`${name} loads and lints the fixtures`, async () => {
    const eslint = new ESLint({ cwd: fixtures, useEslintrc: false, baseConfig: config });
    const results = await eslint.lintFiles(['sample.js', 'sample.ts', 'sample.test.js']);
    assert.equal(results.length, 3);
    for (const result of results) {
      const fatal = result.messages.filter((message) => message.fatal);
      assert.deepEqual(fatal, [], `${name}: fatal messages for ${result.filePath}`);
    }
  });
}

test('TypeScript and Jest rules apply to the right files', async () => {
  const eslint = new ESLint({
    cwd: fixtures,
    useEslintrc: false,
    baseConfig: configs['index.js + jest.js'],
  });
  const ts = await eslint.calculateConfigForFile(path.join(fixtures, 'sample.ts'));
  assert.match(ts.parser, /typescript-eslint/);
  const testFile = await eslint.calculateConfigForFile(path.join(fixtures, 'sample.test.js'));
  assert.ok(testFile.plugins.includes('jest'));
  assert.ok(Object.keys(testFile.rules).some((rule) => rule.startsWith('jest/')));
});
