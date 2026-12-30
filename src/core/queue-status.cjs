const { simplifyChatMessage } = require('./chat-format.cjs');

function parseQueuePosition(input) {
  if (input == null) return null;
  let raw;
  if (typeof input === 'string') raw = input;
  else {
    try { raw = JSON.stringify(input); }
    catch { raw = String(input); }
  }
  const text = simplifyChatMessage(raw).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const patterns = [
    { regex: /\b(?:queue|line)\s*(?:position|place|pos)\s*[:#=\-]?\s*#?(\d{1,7})\b/i, ahead: false },
    { regex: /\bposition\s*(?:in\s+(?:the\s+)?queue)?\s*[:#=\-]?\s*#?(\d{1,7})\b/i, ahead: false },
    { regex: /\b(?:you are|you're|youre)\s+(?:currently\s+)?(?:in\s+(?:the\s+)?queue\s+at\s+)?(?:position|number|no\.?)\s*[:#=\-]?\s*#?(\d{1,7})\b/i, ahead: false },
    { regex: /\b(?:you are|you're|youre)\s+#?(\d{1,7})(?:st|nd|rd|th)?\s+(?:in|of)\s+(?:the\s+)?(?:queue|line)\b/i, ahead: false },
    { regex: /(?:sırada|sirada|kuyrukta)\s*(?:#|no\.?|numara(?:sı|si)?|:)?\s*(\d{1,7})/i, ahead: false },
    { regex: /(?:sıra|sira|kuyruk)\s*(?:no\.?\s*[:#=\-]?|numarası\s*[:#=\-]?|numarasi\s*[:#=\-]?|[:#=])\s*(\d{1,7})/i, ahead: false },
    { regex: /\b(\d{1,7})\s+(?:players|player|oyuncu)\s+(?:are\s+)?(?:ahead(?:\s+of\s+you)?|önünüzde|onunuzde)\b/i, ahead: true }
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern.regex);
    if (!match) continue;
    const value = Number(match[1]) + (pattern.ahead ? 1 : 0);
    if (Number.isSafeInteger(value) && value > 0 && value <= 10000000) return value;
  }
  return null;
}
module.exports = { parseQueuePosition };
