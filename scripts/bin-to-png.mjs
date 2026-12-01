// Packs Uint16 height grids into lossless RGB PNGs (R = high byte, G = low byte).
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/terrain');
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.bin'))) {
  const buf = fs.readFileSync(path.join(DIR, f));
  const u16 = new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2);
  const N = Math.sqrt(u16.length);
  const png = new PNG({ width: N, height: N, colorType: 2 });
  for (let i = 0; i < u16.length; i++) {
    png.data[i * 4] = u16[i] >> 8; png.data[i * 4 + 1] = u16[i] & 255; png.data[i * 4 + 2] = 0; png.data[i * 4 + 3] = 255;
  }
  fs.writeFileSync(path.join(DIR, f.replace('.bin', '.png')), PNG.sync.write(png, { colorType: 2 }));
  fs.unlinkSync(path.join(DIR, f));
}
