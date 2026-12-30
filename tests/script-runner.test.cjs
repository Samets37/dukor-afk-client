const test = require('node:test');
const assert = require('node:assert/strict');
const { parseScript } = require('../src/core/script-runner.cjs');

test('parses safe commands and ignores comments', () => {
  const parsed = parseScript('# comment\nsay hello\nwait 1\njump\nmove stop');
  assert.deepEqual(parsed.map(x => x.command), ['say','wait','jump','move']);
});
test('rejects arbitrary commands', () => {
  assert.throws(() => parseScript('exec whoami'), /bilinmeyen komut/);
});
test('validates wait range and movement values', () => {
  assert.throws(() => parseScript('wait 99999'), /wait 0/);
  assert.throws(() => parseScript('move teleport'), /geçersiz hareket/);
});
