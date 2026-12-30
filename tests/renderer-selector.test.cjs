const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const renderer = fs.readFileSync(path.join(__dirname, '../src/renderer.js'), 'utf8');

test('renderer uses the query-all helper when iterating over matching elements', () => {
  const withoutCorrectTabCalls = renderer.replaceAll("$$('.tab').forEach", '');
  const withoutCorrectPageCalls = renderer.replaceAll("$$('.page').forEach", '');
  assert.equal(withoutCorrectTabCalls.includes("$('.tab').forEach"), false);
  assert.equal(withoutCorrectPageCalls.includes("$('.page').forEach"), false);
  assert.ok(renderer.includes("$$('.tab').forEach"));
  assert.ok(renderer.includes("$$('.page').forEach"));
});
