const test = require('node:test');
const assert = require('node:assert/strict');
const { COMMON_VERSIONS, normalizeVersion, engineForVersion } = require('../src/core/version-catalog.cjs');

test('automatic detection maps to Mineflayer automatic version negotiation', () => {
  assert.equal(normalizeVersion('auto'), false);
  assert.equal(normalizeVersion(''), false);
});
test('accepts pinned legacy and modern Minecraft versions', () => {
  assert.equal(normalizeVersion('1.20.4'), '1.20.4');
  assert.equal(normalizeVersion('26.1'), '26.1');
  assert.equal(normalizeVersion('26.4.1'), '26.4.1');
});
test('rejects malformed version input', () => {
  assert.throws(() => normalizeVersion('latest-26'), /Sürüm biçimi/);
});
test('catalog includes requested versions', () => {
  for (const version of ['1.8.9','1.12.2','1.16.5','1.18.2','1.20.1','1.21.6','1.21.11','26.1','26.4.1']) {
    assert.ok(COMMON_VERSIONS.includes(version));
  }
});
test('selects upstream Mineflayer through 26.1 and experimental engine for 26.2+', () => {
  assert.equal(engineForVersion('1.20.4'), 'upstream');
  assert.equal(engineForVersion('26.1'), 'upstream');
  assert.equal(engineForVersion('26.4.1'), 'experimental-26x');
});
