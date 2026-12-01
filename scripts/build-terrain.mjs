// SUMMIT, terrain pipeline
// Downloads real elevation data (AWS Open Data "Terrain Tiles", Terrarium encoding -
// SRTM / GMTED2010 / ETOPO1 / USGS NED / etc.), stitches the tiles, resamples them on a
// local metric grid centred on each mountain, and writes compact Uint16 height grids.
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'public/terrain');
const CACHE = path.join(ROOT, '.cache/tiles');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });
const regions = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/regions.json'), 'utf8'));
const only = process.argv.slice(2);

const M_PER_DEG = 111320;
const lon2x = (lon, z) => ((lon + 180) / 360) * 2 ** z * 256;
const lat2y = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z * 256;
};

async function tile(z, x, y) {
  const f = path.join(CACHE, `${z}-${x}-${y}.png`);
  if (!fs.existsSync(f)) {
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch(url);
        if (!r.ok) throw new Error(r.status + ' ' + url);
        fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
        break;
      } catch (e) { if (i === 3) throw e; await new Promise((s) => setTimeout(s, 1000 * (i + 1))); }
    }
  }
  const png = PNG.sync.read(fs.readFileSync(f));
  const h = new Float32Array(256 * 256);
  for (let i = 0; i < h.length; i++) {
    const d = png.data;
    h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
  }
  return h;
}

async function build(id, r, N) {
  const [clat, clon] = r.center;
  const size = r.sizeKm * 1000;
  const mpp = size / N;
  const z = Math.min(14, Math.ceil(Math.log2((156543.034 * Math.cos((clat * Math.PI) / 180)) / mpp)));
  const half = size / 2;
  const latN = clat + half / M_PER_DEG, latS = clat - half / M_PER_DEG;
  const dLon = half / (M_PER_DEG * Math.cos((clat * Math.PI) / 180));
  const x0 = Math.floor(lon2x(clon - dLon, z) / 256) - 1, x1 = Math.floor(lon2x(clon + dLon, z) / 256) + 1;
  const y0 = Math.floor(lat2y(latN, z) / 256) - 1, y1 = Math.floor(lat2y(latS, z) / 256) + 1;
  const W = (x1 - x0 + 1) * 256, H = (y1 - y0 + 1) * 256;
  const mosaic = new Float32Array(W * H);
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++) {
      const t = await tile(z, tx, ty);
      for (let j = 0; j < 256; j++)
        mosaic.set(t.subarray(j * 256, j * 256 + 256), ((ty - y0) * 256 + j) * W + (tx - x0) * 256);
    }
  const sample = (lat, lon) => {
    const px = lon2x(lon, z) - x0 * 256 - 0.5, py = lat2y(lat, z) - y0 * 256 - 0.5;
    const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
    const g = (a, b) => mosaic[Math.min(H - 1, Math.max(0, b)) * W + Math.min(W - 1, Math.max(0, a))];
    return (g(ix, iy) * (1 - fx) + g(ix + 1, iy) * fx) * (1 - fy) + (g(ix, iy + 1) * (1 - fx) + g(ix + 1, iy + 1) * fx) * fy;
  };
  // Row 0 = north edge, column 0 = west edge.
  const grid = new Float32Array(N * N);
  let min = Infinity, max = -Infinity;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const xm = -half + (i + 0.5) * mpp, ym = half - (j + 0.5) * mpp;
      const lat = clat + ym / M_PER_DEG;
      const lon = clon + xm / (M_PER_DEG * Math.cos((lat * Math.PI) / 180));
      const v = sample(lat, lon);
      grid[j * N + i] = v; if (v < min) min = v; if (v > max) max = v;
    }
  const u16 = new Uint16Array(N * N);
  for (let k = 0; k < grid.length; k++) u16[k] = Math.round(((grid[k] - min) / (max - min)) * 65535);
  fs.writeFileSync(path.join(OUT, `${id}-${N}.bin`), Buffer.from(u16.buffer)); // packed to PNG by bin-to-png.mjs
  return { grid, min, max, z, mpp };
}

function relief(id, grid, N, min, max, mpp) {
  // Small hillshade preview used for thumbnails (NOT a photo, labelled as a relief render).
  const S = 320, png = new PNG({ width: S, height: S });
  const at = (i, j) => grid[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = Math.floor((x / S) * N), j = Math.floor((y / S) * N);
      const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * mpp), dy = (at(i, j + 1) - at(i, j - 1)) / (2 * mpp);
      const nx = -dx, ny = dy, nz = 1, l = Math.hypot(nx, ny, nz);
      const sh = Math.max(0, (nx * -0.6 + ny * 0.6 + nz * 0.55) / l / 1.0);
      const h = (at(i, j) - min) / (max - min);
      const k = (y * S + x) * 4;
      const base = 18 + h * 60;
      png.data[k] = Math.min(255, base + sh * 150 * (0.75 + h * 0.3));
      png.data[k + 1] = Math.min(255, base + sh * 160 * (0.78 + h * 0.3));
      png.data[k + 2] = Math.min(255, base + 12 + sh * 175 * (0.8 + h * 0.3));
      png.data[k + 3] = 255;
    }
  fs.writeFileSync(path.join(OUT, `${id}-relief.png`), PNG.sync.write(png));
}

for (const [id, r] of Object.entries(regions)) {
  if (only.length && !only.includes(id)) continue;
  const hi = await build(id, r, 1024);
  relief(id, hi.grid, 1024, hi.min, hi.max, hi.mpp);
  const lo = await build(id, r, 256);
  const meta = {
    id, center: r.center, sizeMeters: r.sizeKm * 1000,
    levels: { 256: { min: lo.min, max: lo.max }, 1024: { min: hi.min, max: hi.max } },
    sourceZoom: hi.z, metersPerPixel: hi.mpp,
    source: 'AWS Open Data Terrain Tiles (Terrarium), SRTM, GMTED2010, ETOPO1, USGS NED and others',
    generated: new Date().toISOString().slice(0, 10),
  };
  fs.writeFileSync(path.join(OUT, `${id}.json`), JSON.stringify(meta, null, 1));
  console.log(id.padEnd(12), `z${hi.z}`, `${hi.mpp.toFixed(1)} m/px`, `min ${hi.min.toFixed(0)} max ${hi.max.toFixed(0)}`);
}
