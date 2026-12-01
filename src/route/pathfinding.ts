import type { Heightfield } from '../terrain/Heightfield';

/**
 * Least-cost path on the elevation grid (A*, 8-connected).
 * Cost = horizontal distance × (1 + k·slope²) with a strong penalty above ~42°,
 * so the computed line naturally follows glaciers, valleys and ridges between two
 * documented anchors: an *approximation* of where climbers actually go.
 */
export function leastCostPath(hf: Heightfield, from: [number, number], to: [number, number], margin = 70): [number, number][] {
  const N = hf.N;
  const clampI = (v: number) => Math.max(0, Math.min(N - 1, Math.round(v)));
  const a = [clampI(from[0]), clampI(from[1])];
  const b = [clampI(to[0]), clampI(to[1])];
  const x0 = Math.max(0, Math.min(a[0], b[0]) - margin), x1 = Math.min(N - 1, Math.max(a[0], b[0]) + margin);
  const y0 = Math.max(0, Math.min(a[1], b[1]) - margin), y1 = Math.min(N - 1, Math.max(a[1], b[1]) + margin);
  const W = x1 - x0 + 1, H = y1 - y0 + 1;
  const idx = (x: number, y: number) => (y - y0) * W + (x - x0);
  const g = new Float64Array(W * H).fill(Infinity);
  const came = new Int32Array(W * H).fill(-1);
  const closed = new Uint8Array(W * H);
  const mpp = hf.mpp;

  // binary heap
  const heapI: number[] = [];
  const heapF: number[] = [];
  const push = (i: number, f: number) => {
    heapI.push(i); heapF.push(f);
    let c = heapI.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heapF[p] <= heapF[c]) break;
      [heapI[p], heapI[c]] = [heapI[c], heapI[p]];
      [heapF[p], heapF[c]] = [heapF[c], heapF[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heapI[0];
    const li = heapI.pop()!, lf = heapF.pop()!;
    if (heapI.length) {
      heapI[0] = li; heapF[0] = lf;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1, r = l + 1;
        let m = c;
        if (l < heapI.length && heapF[l] < heapF[m]) m = l;
        if (r < heapI.length && heapF[r] < heapF[m]) m = r;
        if (m === c) break;
        [heapI[m], heapI[c]] = [heapI[c], heapI[m]];
        [heapF[m], heapF[c]] = [heapF[c], heapF[m]];
        c = m;
      }
    }
    return top;
  };
  const h = (x: number, y: number) => Math.hypot(x - b[0], y - b[1]) * mpp;
  const s = idx(a[0], a[1]);
  g[s] = 0;
  push(s, h(a[0], a[1]));
  const target = idx(b[0], b[1]);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (heapI.length) {
    const cur = pop();
    if (cur === target) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = (cur % W) + x0, cy = Math.floor(cur / W) + y0;
    const ch = hf.at(cx, cy);
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
      const ni = idx(nx, ny);
      if (closed[ni]) continue;
      const d = (dx && dy ? Math.SQRT2 : 1) * mpp;
      const slope = Math.abs(hf.at(nx, ny) - ch) / d;
      let cost = d * (1 + 6 * slope * slope);
      if (slope > 0.9) cost += d * 40 * (slope - 0.9);
      const ng = g[cur] + cost;
      if (ng < g[ni]) {
        g[ni] = ng;
        came[ni] = cur;
        push(ni, ng + h(nx, ny));
      }
    }
  }
  const out: [number, number][] = [];
  let c = target;
  if (came[c] === -1 && c !== s) return [a as [number, number], b as [number, number]];
  while (c !== -1) {
    out.push([(c % W) + x0, Math.floor(c / W) + y0]);
    if (c === s) break;
    c = came[c];
  }
  return out.reverse();
}
