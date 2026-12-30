const test = require('node:test');
const assert = require('node:assert/strict');
const { stripMinecraftFormatting, simplifyChatMessage } = require('../src/core/chat-format.cjs');

test('removes Minecraft section formatting codes', () => {
  assert.equal(stripMinecraftFormatting('§aGreen §lBold§r text'), 'Green Bold text');
});
test('removes ANSI escapes and legacy ampersand codes', () => {
  assert.equal(stripMinecraftFormatting('\u001b[31mRed\u001b[0m &cOrange'), 'Red Orange');
});
test('simplifies non-string chat payloads safely', () => {
  assert.equal(simplifyChatMessage({ toString: () => '§bHello' }), 'Hello');
});
