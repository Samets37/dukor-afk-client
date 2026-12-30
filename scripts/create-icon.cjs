const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const pngToIco = require('png-to-ico');

async function main() {
  const root = path.resolve(__dirname, '..');
  const svg = path.join(root, 'assets', 'dukor-logo.svg');
  const out = path.join(root, 'assets', 'dukor-logo.ico');
  const pngs = [];
  for (const size of [16, 24, 32, 48, 64, 128, 256]) {
    pngs.push(await sharp(svg).resize(size, size).png().toBuffer());
  }
  await fs.writeFile(out, await pngToIco(pngs));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
