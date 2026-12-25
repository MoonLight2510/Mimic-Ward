import { CELL, H, W, cellAt, isSolid, portalOf, toCell } from './map';

export type Blocked = (cx: number, cz: number) => boolean;

/** 4 yönlü BFS; başlangıç hariç hücre listesi döner */
export function bfs(sx: number, sz: number, tx: number, tz: number, blocked: Blocked): { cx: number; cz: number }[] | null {
  if (blocked(tx, tz)) return null;
  const prev = new Int32Array(W * H).fill(-2);
  const q = new Int32Array(W * H);
  let qh = 0, qt = 0;
  const s = sz * W + sx, t = tz * W + tx;
  prev[s] = -1; q[qt++] = s;
  while (qh < qt) {
    const cur = q[qh++];
    if (cur === t) break;
    const cx = cur % W, cz = (cur / W) | 0;
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const pt = portalOf(cx, cz);
    if (pt) nb.push([pt.cx - cx, pt.cz - cz]);
    for (const [dx, dz] of nb) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const ni = nz * W + nx;
      if (prev[ni] !== -2 || blocked(nx, nz)) continue;
      prev[ni] = cur; q[qt++] = ni;
    }
  }
  if (prev[t] === -2) return null;
  const path: { cx: number; cz: number }[] = [];
  for (let c = t; c !== s && c !== -1; c = prev[c]) path.push({ cx: c % W, cz: (c / W) | 0 });
  return path.reverse();
}

/** Mesafe alanı (hedef hücreye BFS adımı) */
export function distanceField(tx: number, tz: number, blocked: Blocked): Int32Array {
  const d = new Int32Array(W * H).fill(-1);
  const q: number[] = [tz * W + tx];
  d[q[0]] = 0;
  for (let i = 0; i < q.length; i++) {
    const cur = q[i]; const cx = cur % W, cz = (cur / W) | 0;
    const pt = portalOf(cx, cz);
    for (const [dx, dz] of pt ? [[1, 0], [-1, 0], [0, 1], [0, -1], [pt.cx - cx, pt.cz - cz]] : [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const ni = nz * W + nx;
      if (d[ni] !== -1 || blocked(nx, nz)) continue;
      d[ni] = d[cur] + 1; q.push(ni);
    }
  }
  return d;
}

/** Izgara üzerinde görüş hattı */
export function lineOfSight(x0: number, z0: number, x1: number, z1: number, doors: Record<string, boolean>): boolean {
  const dx = x1 - x0, dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  const steps = Math.ceil(dist / 0.5);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const { cx, cz } = toCell(x0 + dx * t, z0 + dz * t);
    if (isSolid(cx, cz, doors)) return false;
  }
  return true;
}

export function randomFloorCell(r: () => number, blocked: Blocked): { cx: number; cz: number } {
  for (let i = 0; i < 500; i++) {
    const cx = Math.floor(r() * W), cz = Math.floor(r() * H);
    if (!blocked(cx, cz)) return { cx, cz };
  }
  return { cx: 3, cz: 9 };
}

export { CELL, cellAt };
