const test = require('node:test');
const assert = require('node:assert/strict');
const { safeProfile } = require('../electron/profile-store.cjs');

test('profile serialization never persists proxy and AuthMe secrets', () => {
  const clean = safeProfile({
    id: 'abc', username: 'Bot', host: 'localhost', port: 25565, authType: 'offline',
    proxy: { enabled: true, host: '127.0.0.1', port: 1080, type: 5, username: 'u', password: 'secret' },
    authme: { enabled: true, mode: 'login', delayMs: 2000, password: 'secret2' }
  });
  assert.equal(Object.hasOwn(clean.proxy, 'password'), false);
  assert.equal(Object.hasOwn(clean.authme, 'password'), false);
});
