import type { TerrainMeta } from '../data/registry';

/** World scale: 1 world unit = 100 m (horizontal AND vertical: no exaggeration). */
export const WORLD_SCALE = 0.01;
const M_PER_DEG = 111320;

/**
 * A square elevation grid centred on a mountain, in a local metric frame.
 * Row 0 = north edge, column 0 = west edge.
 * World axes: +x = east, -z = north, +y = altitude (metres × WORLD_SCALE).
 */
export class Heightfield {
  readonly N: number;
  readonly sizeMeters: number;
  readonly mpp: number;
  readonly data: Float32Array; // metres
  readonly min: number;
  readonly max: number;
  readonly center: [number, number];
  readonly meta: TerrainMeta;

  constructor(meta: TerrainMeta, N: number, raw: Uint16Array) {
    this.meta = meta;
    this.N = N;
    this.sizeMeters = meta.sizeMeters;
    this.mpp = meta.sizeMeters / N;
    this.center = meta.center;
    const { min, max } = meta.levels[String(N)];
    this.min = min;
    this.max = max;
    this.data = new Float32Array(N * N);
    const k = (max - min) / 65535;
    for (let i = 0; i < raw.length; i++) this.data[i] = min + raw[i] * k;
  }

  get worldSize() {
    return this.sizeMeters * WORLD_SCALE;
  }

  /** Raw grid value (clamped). */
  at(i: number, j: number) {
    const N = this.N;
    i = i < 0 ? 0 : i >= N ? N - 1 : i;
    j = j < 0 ? 0 : j >= N ? N - 1 : j;
    return this.data[j * N + i];
  }

  /** Continuous grid coordinates for a world position. */
  gridCoord(x: number, z: number): [number, number] {
    const half = this.worldSize / 2;
    const cell = this.worldSize / this.N;
    return [(x + half) / cell - 0.5, (z + half) / cell - 0.5];
  }

  /** Elevation in metres at a world (x, z) position, bilinear. */
  elevation(x: number, z: number) {
    const [gx, gz] = this.gridCoord(x, z);
    const i = Math.floor(gx), j = Math.floor(gz);
    const fx = gx - i, fz = gz - j;
    const a = this.at(i, j), b = this.at(i + 1, j), c = this.at(i, j + 1), d = this.at(i + 1, j + 1);
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }

  /** World Y of the ground. */
  groundY(x: number, z: number) {
    return this.elevation(x, z) * WORLD_SCALE;
  }

  latLonToWorld(lat: number, lon: number): [number, number] {
    const [clat, clon] = this.center;
    const x = (lon - clon) * M_PER_DEG * Math.cos((lat * Math.PI) / 180);
    const yN = (lat - clat) * M_PER_DEG;
    return [x * WORLD_SCALE, -yN * WORLD_SCALE];
  }

  worldToLatLon(x: number, z: number): [number, number] {
    const [clat, clon] = this.center;
    const lat = clat + -z / WORLD_SCALE / M_PER_DEG;
    const lon = clon + x / WORLD_SCALE / (M_PER_DEG * Math.cos((lat * Math.PI) / 180));
    return [lat, lon];
  }

  contains(x: number, z: number, margin = 0) {
    const h = this.worldSize / 2 - margin;
    return x > -h && x < h && z > -h && z < h;
  }

  /** Slope (0 = flat … 1 = vertical, i.e. 1 - normal.y) at world position. */
  slope(x: number, z: number) {
    const e = this.mpp * WORLD_SCALE;
    const dx = (this.groundY(x + e, z) - this.groundY(x - e, z)) / (2 * e);
    const dz = (this.groundY(x, z + e) - this.groundY(x, z - e)) / (2 * e);
    return 1 - 1 / Math.sqrt(1 + dx * dx + dz * dz);
  }

  /** World-space normals packed in RGBA8 (for per-pixel lighting at full DEM resolution). */
  normalTextureData(): Uint8Array {
    const N = this.N;
    const out = new Uint8Array(N * N * 4);
    const cell = this.mpp;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const dx = (this.at(i + 1, j) - this.at(i - 1, j)) / (2 * cell);
        const dz = (this.at(i, j + 1) - this.at(i, j - 1)) / (2 * cell);
        // normal = normalize(-dx, 1, -dz)
        const l = Math.sqrt(dx * dx + 1 + dz * dz);
        const k = (j * N + i) * 4;
        out[k] = ((-dx / l) * 0.5 + 0.5) * 255;
        out[k + 1] = ((1 / l) * 0.5 + 0.5) * 255;
        out[k + 2] = ((-dz / l) * 0.5 + 0.5) * 255;
        // ambient occlusion-ish term from local curvature (concave valleys darker)
        const lap = (this.at(i + 2, j) + this.at(i - 2, j) + this.at(i, j + 2) + this.at(i, j - 2)) / 4 - this.at(i, j);
        out[k + 3] = Math.max(0, Math.min(255, 128 - lap * 0.6));
      }
    return out;
  }
}

const cache = new Map<string, Promise<Heightfield>>();

/**
 * Heights are shipped as lossless RGB PNGs: R = high byte, G = low byte of a Uint16
 * normalised between the level's min and max. Decoded without colour conversion.
 */
async function decodePackedPng(blob: Blob, N: number): Promise<Uint16Array> {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' } as CanvasRenderingContext2DSettings)!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const px = ctx.getImageData(0, 0, N, N).data;
  const out = new Uint16Array(N * N);
  for (let i = 0; i < out.length; i++) out[i] = (px[i * 4] << 8) | px[i * 4 + 1];
  return out;
}

export async function loadMeta(id: string): Promise<TerrainMeta> {
  const r = await fetch(`${import.meta.env.BASE_URL}terrain/${id}.json`);
  if (!r.ok) throw new Error(`Terrain metadata missing for ${id}`);
  return r.json();
}

export function loadHeightfield(id: string, N: 256 | 1024): Promise<Heightfield> {
  const key = `${id}-${N}`;
  if (!cache.has(key)) {
    cache.set(
      key,
      (async () => {
        const [meta, buf] = await Promise.all([
          loadMeta(id),
          fetch(`${import.meta.env.BASE_URL}terrain/${id}-${N}.png`).then((r) => {
            if (!r.ok) throw new Error(`Terrain data missing for ${id}`);
            return r.blob();
          }),
        ]);
        return new Heightfield(meta, N, await decodePackedPng(buf, N));
      })(),
    );
  }
  return cache.get(key)!;
}

/** Free cached heightfields of other mountains (GPU/CPU memory hygiene). */
export function evictHeightfields(keepId: string) {
  for (const k of [...cache.keys()]) if (!k.startsWith(keepId + '-')) cache.delete(k);
}
