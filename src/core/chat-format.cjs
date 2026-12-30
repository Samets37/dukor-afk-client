function stripMinecraftFormatting(input) {
  if (input == null) return '';
  let value = typeof input === 'string' ? input : String(input);
  value = value.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '');
  value = value.replace(/§[0-9a-fk-or]/gi, '');
  value = value.replace(/&[0-9a-fk-or]/gi, '');
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

function simplifyChatMessage(message) {
  if (message == null) return '';
  if (typeof message === 'string') return stripMinecraftFormatting(message);
  if (typeof message.toString === 'function') {
    try { return stripMinecraftFormatting(message.toString()); } catch { /* fall through */ }
  }
  return stripMinecraftFormatting(JSON.stringify(message));
}

module.exports = { stripMinecraftFormatting, simplifyChatMessage };
