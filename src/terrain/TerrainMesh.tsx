import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Heightfield, WORLD_SCALE } from './Heightfield';

/**
 * Chunked terrain with discrete LOD.
 * The DEM is split in CHUNKS×CHUNKS tiles; each tile owns a THREE.LOD with geometries
 * at grid steps 1, 2, 4, 8 (full → 1/64 of the triangles). Each geometry carries a
 * skirt to hide cracks between neighbouring tiles at different LODs. Lighting detail
 * comes from the full-resolution normal texture, so distant low-poly tiles still shade
 * correctly.
 */
const CHUNKS = 8;

function buildChunkGeometry(hf: Heightfield, ci: number, cj: number, step: number) {
  const N = hf.N;
  const per = N / CHUNKS;
  const cell = hf.worldSize / N;
  const half = hf.worldSize / 2;
  const i0 = ci * per, j0 = cj * per;
  const segs = per / step;
  const vertsSide = segs + 1;
  const skirtCount = vertsSide * 4;
  const total = vertsSide * vertsSide + skirtCount;
  const pos = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const nor = new Float32Array(total * 3);
  const put = (k: number, gi: number, gj: number, yOffset: number) => {
    const ci2 = Math.min(N - 1, gi), cj2 = Math.min(N - 1, gj);
    const x = -half + (gi + 0.5) * cell;
    const z = -half + (gj + 0.5) * cell;
    pos[k * 3] = x;
    pos[k * 3 + 1] = hf.at(ci2, cj2) * WORLD_SCALE + yOffset;
    pos[k * 3 + 2] = z;
    uv[k * 2] = (gi + 0.5) / N;
    uv[k * 2 + 1] = (gj + 0.5) / N;
    nor[k * 3 + 1] = 1;
  };
  let k = 0;
  for (let y = 0; y < vertsSide; y++) for (let x = 0; x < vertsSide; x++) put(k++, i0 + x * step, j0 + y * step, 0);
  const idx: number[] = [];
  const skirtIdx: number[] = [];
  for (let y = 0; y < segs; y++)
    for (let x = 0; x < segs; x++) {
      const a = y * vertsSide + x, b = a + 1, c = a + vertsSide, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  // skirts (4 edges)
  const skirtDepth = 0.25 + step * 0.12;
  const edges: [number, number][][] = [[], [], [], []];
  for (let t = 0; t < vertsSide; t++) {
    edges[0].push([t, 0]);
    edges[1].push([segs, t]);
    edges[2].push([segs - t, segs]);
    edges[3].push([0, segs - t]);
  }
  for (const e of edges) {
    const startK = k;
    for (const [x, y] of e) put(k++, i0 + x * step, j0 + y * step, -skirtDepth);
    for (let t = 0; t < e.length - 1; t++) {
      const top0 = e[t][1] * vertsSide + e[t][0];
      const top1 = e[t + 1][1] * vertsSide + e[t + 1][0];
      const b0 = startK + t, b1 = startK + t + 1;
      skirtIdx.push(top0, top1, b0, top1, b1, b0);
    }
  }
  // surface and skirt share vertices but are separate meshes: skirts must not cast shadows
  const make = (ix: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(total > 65535 ? new THREE.Uint32BufferAttribute(ix, 1) : new THREE.Uint16BufferAttribute(ix, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  };
  return { surface: make(idx), skirt: make(skirtIdx) };
}

export function TerrainMesh({
  hf,
  material,
  lowQuality,
}: {
  hf: Heightfield;
  material: THREE.Material;
  lowQuality: boolean;
}) {
  const group = useMemo(() => {
    const root = new THREE.Group();
    root.name = 'terrain';
    const chunkWorld = hf.worldSize / CHUNKS;
    const maxStep = hf.N / CHUNKS;
    const steps = (hf.N >= 1024 ? (lowQuality ? [2, 4, 8, 16] : [1, 2, 4, 8]) : [1, 2, 4]).filter((s) => s <= maxStep);
    for (let cj = 0; cj < CHUNKS; cj++)
      for (let ci = 0; ci < CHUNKS; ci++) {
        const lod = new THREE.LOD();
        steps.forEach((s, li) => {
          const { surface, skirt } = buildChunkGeometry(hf, ci, cj, s);
          const m = new THREE.Mesh(surface, material);
          m.castShadow = true;
          m.receiveShadow = true;
          m.matrixAutoUpdate = false;
          const sk = new THREE.Mesh(skirt, material);
          sk.receiveShadow = true;
          sk.matrixAutoUpdate = false;
          m.add(sk);
          lod.addLevel(m, li === 0 ? 0 : chunkWorld * (0.9 + li * 1.3) * (lowQuality ? 0.75 : 1), 0.1);
        });
        // LOD distances are measured from the chunk centre
        const box = (lod.levels[0].object as THREE.Mesh).geometry.boundingBox!;
        const c = box.getCenter(new THREE.Vector3());
        lod.position.set(c.x, c.y, c.z);
        lod.levels.forEach((l) => l.object.position.set(-c.x, -c.y, -c.z));
        lod.levels.forEach((l) => l.object.updateMatrix());
        lod.updateMatrix();
        root.add(lod);
      }
    return root;
  }, [hf, material, lowQuality]);

  useEffect(
    () => () => {
      group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
      });
    },
    [group],
  );

  return <primitive object={group} />;
}

export function createNormalTexture(hf: Heightfield) {
  const tex = new THREE.DataTexture(hf.normalTextureData(), hf.N, hf.N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
