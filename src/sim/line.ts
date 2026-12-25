import { HALF_WIDTH, TRACK, at, wrapIndex } from './track';

/** Smoothest path inside the asphalt, as an offset from the centreline at each track point. */
function racingLine(): Float32Array {
  const m = Math.round(TRACK.n / 5), ds = TRACK.length / m, max = HALF_WIDTH - 1.3;
  const c = Array.from({ length: m }, (_, i) => at(i * ds));
  const o = new Float64Array(m);
  const x = c.map((p) => p.x), z = c.map((p) => p.z);
  for (let pass = 0; pass < 6000; pass++) {
    for (let i = 0; i < m; i++) {
      const a = (i + m - 2) % m, b = (i + m - 1) % m, d = (i + 1) % m, e = (i + 2) % m;
      const rx = x[a] - 4 * x[b] + 6 * x[i] - 4 * x[d] + x[e];
      const rz = z[a] - 4 * z[b] + 6 * z[i] - 4 * z[d] + z[e];
      const p = c[i];
      o[i] = Math.max(-max, Math.min(max, o[i] - (-rx * p.tz + rz * p.tx) / 8));
      x[i] = p.x - p.tz * o[i];
      z[i] = p.z + p.tx * o[i];
    }
  }
  return Float32Array.from({ length: TRACK.n }, (_, i) => {
    const f = (i * TRACK.step) / ds, j = Math.floor(f), u = f - j;
    return o[j % m] * (1 - u) + o[(j + 1) % m] * u;
  });
}

export const LINE = racingLine();

/** Curvature of the racing line at each track point. */
const LINE_K = Float32Array.from({ length: TRACK.n }, (_, i) => {
  const d = 4;
  const [a, b, c] = [i - d, i, i + d].map((j) => {
    const p = TRACK.points[wrapIndex(j)], o = LINE[wrapIndex(j)];
    return [p.x - p.tz * o, p.z + p.tx * o];
  });
  const ax = b[0] - a[0], az = b[1] - a[1], bx = c[0] - b[0], bz = c[1] - b[1];
  return Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / ((Math.hypot(ax, az) + Math.hypot(bx, bz)) / 2);
});

/** Fastest safe speed at each track point, allowing for braking distance. */
export function speedProfile(top: number, lateral: number, brake: number) {
  const v = Float32Array.from(LINE_K, (k) => Math.min(top, Math.sqrt(lateral / Math.max(1e-4, Math.abs(k)))));
  for (let i = TRACK.n * 2 - 1; i >= 0; i--) {
    const a = i % TRACK.n, b = (i + 1) % TRACK.n;
    v[a] = Math.min(v[a], Math.sqrt(v[b] ** 2 + 2 * brake * TRACK.step));
  }
  return v;
}
