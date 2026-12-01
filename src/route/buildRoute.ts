import * as THREE from 'three';
import type { Provenance, RouteDef, Waypoint } from '../data/types';
import { Heightfield, WORLD_SCALE } from '../terrain/Heightfield';
import { leastCostPath } from './pathfinding';

export interface ResolvedWaypoint extends Waypoint {
  index: number;
  t: number;
  pos: THREE.Vector3;
  /** Altitude shown to the visitor (documented, or calibrated DEM when undocumented). */
  altitude: number;
  positionProvenance: Provenance;
  altitudeProvenance: Provenance;
}

export interface BuiltRoute {
  def: RouteDef;
  n: number;
  points: THREE.Vector3[];
  dist: Float32Array;
  total: number; // world units along the path (≈ ×100 m)
  totalMeters: number;
  /** Calibrated altitude (m): DEM + linear correction so documented anchors match. */
  alt: Float32Array;
  /** Cumulative max altitude: used to map an altitude cursor to a position. */
  envelope: Float32Array;
  waypoints: ResolvedWaypoint[];
  pointAt(t: number, target?: THREE.Vector3): THREE.Vector3;
  altitudeAt(t: number): number;
  tangentAt(t: number, target?: THREE.Vector3): THREE.Vector3;
  tForAltitude(a: number): number;
  indexAt(t: number): number;
}

const SPACING = 0.12; // world units (12 m)
function smooth(pts: [number, number][], passes: number, w: number) {
  let cur = pts;
  for (let p = 0; p < passes; p++) {
    const nxt: [number, number][] = cur.map((v, i) => {
      if (i === 0 || i === cur.length - 1) return v;
      let sx = 0, sz = 0, c = 0;
      for (let k = -w; k <= w; k++) {
        const q = cur[Math.max(0, Math.min(cur.length - 1, i + k))];
        sx += q[0]; sz += q[1]; c++;
      }
      return [sx / c, sz / c];
    });
    cur = nxt;
  }
  return cur;
}

export function buildRoute(hf: Heightfield, def: RouteDef): BuiltRoute {
  // 1, anchors: waypoints with documented coordinates (+ optional "via" points)
  type Anchor = { wp?: Waypoint; x: number; z: number };
  const anchors: Anchor[] = [];
  def.waypoints.forEach((wp) => {
    if (wp.position.kind === 'documented') {
      if (anchors.length) {
        const prevId = anchors[anchors.length - 1].wp?.id;
        const via = prevId ? def.via?.[`${prevId}>${wp.id}`] : undefined;
        via?.forEach((v) => {
          const [x, z] = hf.latLonToWorld(v.lat, v.lon);
          anchors.push({ x, z });
        });
      }
      const [x, z] = hf.latLonToWorld(wp.position.lat, wp.position.lon);
      anchors.push({ wp, x, z });
    }
  });

  // 2, least-cost path between consecutive anchors on the DEM grid
  const cell = hf.worldSize / hf.N;
  const half = hf.worldSize / 2;
  let grid: [number, number][] = [];
  for (let k = 0; k < anchors.length - 1; k++) {
    const A = hf.gridCoord(anchors[k].x, anchors[k].z);
    const B = hf.gridCoord(anchors[k + 1].x, anchors[k + 1].z);
    const seg = leastCostPath(hf, A, B);
    grid = grid.concat(k === 0 ? seg : seg.slice(1));
  }
  let xz: [number, number][] = grid.map(([i, j]) => [-half + (i + 0.5) * cell, -half + (j + 0.5) * cell]);
  // force exact anchor endpoints
  xz[0] = [anchors[0].x, anchors[0].z];
  xz[xz.length - 1] = [anchors[anchors.length - 1].x, anchors[anchors.length - 1].z];
  xz = smooth(xz, 4, 3);

  // 3, resample at uniform horizontal spacing
  const res: [number, number][] = [xz[0]];
  let carry = 0;
  for (let i = 1; i < xz.length; i++) {
    const [ax, az] = xz[i - 1], [bx, bz] = xz[i];
    const L = Math.hypot(bx - ax, bz - az);
    let d = SPACING - carry;
    while (d <= L) {
      const f = d / L;
      res.push([ax + (bx - ax) * f, az + (bz - az) * f]);
      d += SPACING;
    }
    carry = L - (d - SPACING);
  }
  res.push(xz[xz.length - 1]);

  const n = res.length;
  const points = res.map(([x, z]) => new THREE.Vector3(x, hf.groundY(x, z) + 0.035, z));
  const dist = new Float32Array(n);
  for (let i = 1; i < n; i++) dist[i] = dist[i - 1] + points[i].distanceTo(points[i - 1]);
  const total = dist[n - 1];
  const dem = new Float32Array(n);
  for (let i = 0; i < n; i++) dem[i] = hf.elevation(points[i].x, points[i].z);

  const nearestIndex = (x: number, z: number) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < n; i++) {
      const d = (points[i].x - x) ** 2 + (points[i].z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };

  // 4, altitude calibration on documented anchors
  const cal: { i: number; c: number }[] = [];
  anchors.forEach((a) => {
    if (a.wp && a.wp.elevation != null) {
      const i = nearestIndex(a.x, a.z);
      cal.push({ i, c: a.wp.elevation - dem[i] });
    }
  });
  cal.sort((p, q) => p.i - q.i);
  const alt = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let c = cal.length ? cal[0].c : 0;
    if (cal.length && i >= cal[cal.length - 1].i) c = cal[cal.length - 1].c;
    else
      for (let k = 0; k < cal.length - 1; k++)
        if (i >= cal[k].i && i <= cal[k + 1].i) {
          const f = (dist[i] - dist[cal[k].i]) / Math.max(1e-6, dist[cal[k + 1].i] - dist[cal[k].i]);
          c = cal[k].c + (cal[k + 1].c - cal[k].c) * f;
          break;
        }
    alt[i] = dem[i] + c;
  }
  const envelope = new Float32Array(n);
  for (let i = 0; i < n; i++) envelope[i] = Math.max(alt[i], i ? envelope[i - 1] : -Infinity);

  // 5, resolve waypoints
  const byId = new Map<string, ResolvedWaypoint>();
  const resolved: ResolvedWaypoint[] = [];
  const make = (wp: Waypoint, index: number, posProv: Provenance): ResolvedWaypoint => ({
    ...wp,
    index,
    t: dist[index] / total,
    pos: points[index].clone(),
    altitude: wp.elevation ?? Math.round(alt[index]),
    positionProvenance: posProv,
    altitudeProvenance: wp.elevation != null ? 'documented' : 'computed',
  });
  for (const wp of def.waypoints)
    if (wp.position.kind === 'documented') {
      const [x, z] = hf.latLonToWorld(wp.position.lat, wp.position.lon);
      byId.set(wp.id, make(wp, nearestIndex(x, z), 'documented'));
    }
  for (const wp of def.waypoints) {
    if (wp.position.kind !== 'altitude-match') continue;
    const [aId, bId] = wp.position.between;
    const ia = byId.get(aId)?.index ?? 0;
    const ib = byId.get(bId)?.index ?? n - 1;
    const target = wp.elevation ?? 0;
    let found = -1;
    for (let i = ia; i <= ib; i++) if (alt[i] >= target) { found = i; break; }
    if (found < 0) {
      let bd = Infinity;
      for (let i = ia; i <= ib; i++) if (Math.abs(alt[i] - target) < bd) { bd = Math.abs(alt[i] - target); found = i; }
    }
    byId.set(wp.id, make(wp, found, 'approximate'));
  }
  def.waypoints.forEach((wp) => resolved.push(byId.get(wp.id)!));
  resolved.sort((p, q) => p.index - q.index);

  const indexAt = (t: number) => {
    const d = THREE.MathUtils.clamp(t, 0, 1) * total;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (dist[m] <= d) lo = m; else hi = m;
    }
    return lo;
  };
  const frac = (t: number) => {
    const i = indexAt(t);
    const j = Math.min(n - 1, i + 1);
    const d = THREE.MathUtils.clamp(t, 0, 1) * total;
    const f = j === i ? 0 : (d - dist[i]) / Math.max(1e-6, dist[j] - dist[i]);
    return { i, j, f };
  };

  return {
    def,
    n,
    points,
    dist,
    total,
    totalMeters: total / WORLD_SCALE,
    alt,
    envelope,
    waypoints: resolved,
    indexAt,
    pointAt(t, target = new THREE.Vector3()) {
      const { i, j, f } = frac(t);
      return target.copy(points[i]).lerp(points[j], f);
    },
    altitudeAt(t) {
      const { i, j, f } = frac(t);
      return alt[i] + (alt[j] - alt[i]) * f;
    },
    tangentAt(t, target = new THREE.Vector3()) {
      const i = indexAt(t);
      const a = points[Math.max(0, i - 4)], b = points[Math.min(n - 1, i + 4)];
      return target.subVectors(b, a).normalize();
    },
    tForAltitude(a) {
      for (let i = 0; i < n; i++) if (envelope[i] >= a) return dist[i] / total;
      return 1;
    },
  };
}
