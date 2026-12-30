const ALLOWED = new Set(['say', 'wait', 'jump', 'sneak', 'look', 'move']);

function parseScript(source) {
  const commands = [];
  const lines = String(source ?? '').replace(/\r/g, '').split('\n');
  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index].trim();
    if (!raw || raw.startsWith('#')) continue;
    const [name, ...rest] = raw.split(/\s+/);
    const command = name.toLowerCase();
    const args = rest;
    if (!ALLOWED.has(command)) throw new Error('Satır ' + (index + 1) + ': bilinmeyen komut "' + command + '".');
    if (command === 'wait') {
      const seconds = Number(args[0]);
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > 3600) throw new Error('Satır ' + (index + 1) + ': wait 0–3600 saniye arasında olmalı.');
      commands.push({ command, seconds });
      continue;
    }
    if (command === 'sneak' && !['on', 'off'].includes((args[0] ?? '').toLowerCase())) throw new Error('Satır ' + (index + 1) + ': sneak on veya sneak off kullan.');
    if (command === 'look' && (args.length !== 2 || !args.every(x => Number.isFinite(Number(x))))) throw new Error('Satır ' + (index + 1) + ': look <yaw> <pitch> biçiminde olmalı.');
    if (command === 'move' && !['forward', 'back', 'left', 'right', 'stop'].includes((args[0] ?? '').toLowerCase())) throw new Error('Satır ' + (index + 1) + ': geçersiz hareket.');
    if (command === 'say' && args.length === 0) throw new Error('Satır ' + (index + 1) + ': say komutundan sonra mesaj yaz.');
    commands.push({ command, args, line: index + 1 });
  }
  return commands;
}

function waitWithAbort(seconds, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Script durduruldu.'));
    const timer = setTimeout(done, seconds * 1000);
    function done() {
      signal?.removeEventListener('abort', abort);
      resolve();
    }
    function abort() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      reject(new Error('Script durduruldu.'));
    }
    signal?.addEventListener('abort', abort, { once: true });
  });
}

async function runScript(source, actions, signal, onLine = () => {}) {
  const commands = parseScript(source);
  for (const item of commands) {
    if (signal?.aborted) throw new Error('Script durduruldu.');
    switch (item.command) {
      case 'say': await actions.chat(item.args.join(' ')); break;
      case 'wait': await waitWithAbort(item.seconds, signal); break;
      case 'jump': await actions.jump(); break;
      case 'sneak': await actions.sneak(item.args[0].toLowerCase() === 'on'); break;
      case 'look': await actions.look(Number(item.args[0]), Number(item.args[1])); break;
      case 'move': await actions.move(item.args[0].toLowerCase()); break;
    }
    onLine(item);
  }
  return commands.length;
}

module.exports = { parseScript, runScript, ALLOWED };
