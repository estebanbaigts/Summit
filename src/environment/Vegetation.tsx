/**
 * Instanced vegetation, boulders and illustrative camp tents placed on the real terrain
 * according to each mountain's environment profile.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EnvironmentProfile, VegetationKind, VegetationRule } from '../data/types';
import type { BuiltRoute } from '../route/buildRoute';
import type { Heightfield } from '../terrain/Heightfield';
import { WORLD_SCALE } from '../terrain/Heightfield';

/** Real-world height (m) of each vegetation archetype: scaled ×1.6 for legibility. */
const SIZE_M: Record<VegetationKind, number> = {
  conifer: 22, broadleaf: 18, birch: 12, shrub: 2.5, groundsel: 5, tussock: 0.9, boulder: 3,
};
const LEGIBILITY = 1.6;

function colored(g: THREE.BufferGeometry, hex: string) {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g.index ? g.toNonIndexed() : g;
}

/** Low-poly archetypes (unit height), vertex-coloured, merged into one draw call per kind. */
function archetype(kind: VegetationKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = (h: number, r: number) => colored(new THREE.CylinderGeometry(r * 0.7, r, h, 5).translate(0, h / 2, 0), '#4a3a2c');
  switch (kind) {
    case 'conifer':
      parts.push(trunk(0.25, 0.04));
      for (let i = 0; i < 3; i++) {
        const h = 0.42 - i * 0.07, r = 0.24 - i * 0.06;
        parts.push(colored(new THREE.ConeGeometry(r, h, 7).translate(0, 0.32 + i * 0.22, 0), '#ffffff'));
      }
      break;
    case 'broadleaf':
      parts.push(trunk(0.45, 0.05));
      parts.push(colored(new THREE.IcosahedronGeometry(0.34, 0).scale(1, 0.8, 1).translate(0, 0.7, 0), '#ffffff'));
      parts.push(colored(new THREE.IcosahedronGeometry(0.22, 0).translate(0.18, 0.62, 0.1), '#ffffff'));
      break;
    case 'birch':
      parts.push(colored(new THREE.CylinderGeometry(0.03, 0.04, 0.6, 5).translate(0, 0.3, 0), '#d8d2c4'));
      parts.push(colored(new THREE.IcosahedronGeometry(0.2, 0).scale(0.8, 1.3, 0.8).translate(0, 0.72, 0), '#ffffff'));
      break;
    case 'shrub':
      parts.push(colored(new THREE.IcosahedronGeometry(0.5, 0).scale(1.2, 0.6, 1).translate(0, 0.3, 0), '#ffffff'));
      break;
    case 'groundsel':
      // giant groundsel (Dendrosenecio): stout trunk + rosettes
      parts.push(colored(new THREE.CylinderGeometry(0.07, 0.09, 0.75, 6).translate(0, 0.37, 0), '#5a4a34'));
      parts.push(colored(new THREE.ConeGeometry(0.22, 0.2, 8).rotateX(Math.PI).translate(0, 0.86, 0), '#ffffff'));
      parts.push(colored(new THREE.CylinderGeometry(0.05, 0.06, 0.3, 5).rotateZ(0.6).translate(0.15, 0.62, 0), '#5a4a34'));
      parts.push(colored(new THREE.ConeGeometry(0.16, 0.16, 8).rotateX(Math.PI).translate(0.27, 0.8, 0), '#ffffff'));
      break;
    case 'tussock':
      parts.push(colored(new THREE.ConeGeometry(0.6, 1, 6, 1, true).translate(0, 0.5, 0), '#ffffff'));
      break;
    case 'boulder':
      parts.push(colored(new THREE.DodecahedronGeometry(0.55, 0).scale(1.3, 0.75, 1).translate(0, 0.25, 0), '#ffffff'));
      break;
  }
  const g = mergeGeometries(parts)!;
  g.computeVertexNormals();
  return g;
}

/**
 * Procedural vegetation placed on the real DEM: each rule (from the mountain's profile)
 * scatters instances where altitude and slope fit, with a density that fades towards the
 * edges of its altitude range (gradual tree line, no hard border). One InstancedMesh per
 * rule → one draw call each. Keeps the route corridor clear.
 */
export function Vegetation({
  hf,
  profile,
  route,
  budget,
}: {
  hf: Heightfield;
  profile: EnvironmentProfile;
  route: BuiltRoute | null;
  budget: number;
}) {
  const meshes = useMemo(() => {
    const out: THREE.InstancedMesh[] = [];
    const areaKm2 = (hf.sizeMeters / 1000) ** 2;
    const half = hf.worldSize / 2;
    let seed = 1234;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const routePts = route ? route.points.filter((_, i) => i % 6 === 0) : [];
    const nearRoute = (x: number, z: number) => routePts.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 0.0016);
    const totalDensity = profile.vegetation.reduce((s, r) => s + r.density, 0) || 1;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const col = new THREE.Color();

    profile.vegetation.forEach((rule: VegetationRule) => {
      const share = budget * (rule.density / totalDensity);
      const candidates = Math.min(Math.round(rule.density * areaKm2), Math.round(share * 6));
      const geo = archetype(rule.kind);
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: rule.kind === 'boulder' ? 0.95 : 0.85,
        flatShading: true,
        side: rule.kind === 'tussock' ? THREE.DoubleSide : THREE.FrontSide,
      });
      const cap = Math.max(1, Math.round(share));
      const mesh = new THREE.InstancedMesh(geo, mat, cap);
      const base = new THREE.Color(rule.color);
      let n = 0;
      const slopeMax = 1 - Math.cos((rule.maxSlopeDeg * Math.PI) / 180);
      const span = rule.max - rule.min;
      for (let c = 0; c < candidates && n < cap; c++) {
        const x = (rnd() * 2 - 1) * half * 0.84, z = (rnd() * 2 - 1) * half * 0.84;
        const alt = hf.elevation(x, z);
        if (alt < rule.min || alt > rule.max) continue;
        const edge = Math.min((alt - rule.min) / (span * 0.25), (rule.max - alt) / (span * 0.25), 1);
        if (rnd() > edge) continue;
        const sl = hf.slope(x, z);
        if (sl > slopeMax) continue;
        if (rule.kind !== 'boulder' && rule.kind !== 'tussock' && nearRoute(x, z)) continue;
        const s = (SIZE_M[rule.kind] * WORLD_SCALE * LEGIBILITY) * (rule.scale[0] + rnd() * (rule.scale[1] - rule.scale[0])) * (0.55 + 0.45 * edge);
        v.set(x, hf.groundY(x, z) - s * 0.04, z);
        e.set((rnd() - 0.5) * 0.12, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.12);
        q.setFromEuler(e);
        sc.set(s, s * (rule.kind === 'boulder' ? 0.6 + rnd() * 0.6 : 1), s);
        m4.compose(v, q, sc);
        mesh.setMatrixAt(n, m4);
        col.copy(base).offsetHSL((rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.12);
        mesh.setColorAt(n, col);
        n++;
      }
      mesh.count = n;
      mesh.castShadow = rule.kind !== 'tussock';
      mesh.receiveShadow = true;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      if (n > 0) out.push(mesh);
      else {
        geo.dispose();
        mat.dispose();
      }
    });
    return out;
  }, [hf, profile, route, budget]);

  useEffect(
    () => () =>
      meshes.forEach((m) => {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
        m.dispose();
      }),
    [meshes],
  );

  return (
    <>
      {meshes.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
    </>
  );
}

/**
 * Illustrative tents at camps (count per waypoint from the route data). They are not a
 * record of real tent positions: the About page says so.
 */
export function Tents({ hf, route }: { hf: Heightfield; route: BuiltRoute }) {
  const mesh = useMemo(() => {
    const camps = route.waypoints.filter((w) => w.tents);
    const total = camps.reduce((s, w) => s + (w.tents ?? 0), 0);
    const g = new THREE.ConeGeometry(0.6, 0.7, 4, 1).rotateY(Math.PI / 4).translate(0, 0.35, 0).scale(1.4, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.6, flatShading: true });
    const m = new THREE.InstancedMesh(g, mat, Math.max(1, total));
    const palette = ['#f2a23a', '#e4572e', '#f6d13a', '#2f7dd1', '#e8e2d0'];
    let seed = 99, n = 0;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
    for (const w of camps) {
      const spread = w.kind === 'basecamp' ? 0.55 : 0.18;
      for (let i = 0; i < (w.tents ?? 0); i++) {
        let x = 0, z = 0;
        for (let tries = 0; tries < 8; tries++) {
          x = w.pos.x + (rnd() - 0.5) * spread * 2;
          z = w.pos.z + (rnd() - 0.5) * spread * 2;
          if (hf.slope(x, z) < 0.25) break;
        }
        const k = 0.045 * (0.8 + rnd() * 0.5);
        v.set(x, hf.groundY(x, z), z);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
        s.set(k, k, k);
        m.setMatrixAt(n, m4.compose(v, q, s));
        m.setColorAt(n, new THREE.Color(palette[Math.floor(rnd() * palette.length)]));
        n++;
      }
    }
    m.count = n;
    m.castShadow = true;
    m.computeBoundingSphere();
    return m;
  }, [hf, route]);
  useEffect(() => () => {
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }, [mesh]);
  return <primitive object={mesh} />;
}
