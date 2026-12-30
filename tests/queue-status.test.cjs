const test = require('node:test');
const assert = require('node:assert/strict');
const { parseQueuePosition } = require('../src/core/queue-status.cjs');

test('parses explicit English queue positions', () => {
  assert.equal(parseQueuePosition('Queue Position: #42'), 42);
  assert.equal(parseQueuePosition('You are 7th in queue'), 7);
});
test('parses Turkish queue positions', () => {
  assert.equal(parseQueuePosition('Sırada 18. kişisiniz'), 18);
  assert.equal(parseQueuePosition('Kuyruk no: 91'), 91);
});
test('converts players-ahead messages into an estimated position', () => {
  assert.equal(parseQueuePosition('There are 7 players ahead of you'), 8);
});
test('does not confuse ordinary wait-time messages with queue position', () => {
  assert.equal(parseQueuePosition('Please wait 120 seconds.'), null);
  assert.equal(parseQueuePosition(null), null);
});
