const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');

async function main() {
  const root = path.resolve(__dirname, '..');
  const svg = path.join(root, 'assets', 'dukor-logo.svg');
  const out = path.join(root, 'assets', 'dukor-logo.ico');
  const pngs = [];
  for (const size of [16, 24, 32, 48, 64, 128, 256]) {
    pngs.push(await sharp(svg).resize(size, size).png().toBuffer());
  }
  const converterModule = await import('png-to-ico');
  const converter = converterModule.default ?? converterModule.pngToIco ?? converterModule;
  if (typeof converter !== 'function') throw new TypeError('png-to-ico converter export is unavailable.');
  await fs.writeFile(out, await converter(pngs));
  console.log('Created', out);
}
main().catch(error => { console.error('Icon generation failed:', error); process.exitCode = 1; });
