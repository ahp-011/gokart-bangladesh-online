/** The GoKart Courtside circuit in Dhaka: one closed centreline, resampled to evenly spaced points. */

export const HALF_WIDTH = 5;
/** Sandy verge between the asphalt edge and the tyre wall. */
export const RUNOFF = 1.2;
export const WALL = HALF_WIDTH + RUNOFF;

/**
 * The real track, in metres east and south of its middle. Traced from OpenStreetMap way 1122534097,
 * © OpenStreetMap contributors (ODbL).
 */
const SURVEY: [number, number][] = [
  [-9.8, -1.9], [0.3, -3.8], [11.1, -4.9], [24.8, -3.2], [36, 0.7], [52.7, 2.7], [63.1, 1.5], [79.9, -5.1],
  [84.6, -5.3], [88.4, -4.3], [93.6, -1.8], [98.5, -0.5], [102.8, -1.1], [106.2, -4.2], [108, -8.2], [108.2, -14.9],
  [107.5, -19.7], [106.2, -21.5], [104.1, -23], [99.9, -23.9], [96.8, -22.7], [94.4, -20.9], [92.4, -17.3], [90.6, -14.9],
  [88.1, -13], [83.8, -12.5], [79.1, -13.9], [73, -16.8], [67.3, -18.3], [61.6, -18.9], [50.8, -19], [37.1, -15.7],
  [27.1, -13.4], [16.1, -13.1], [2.5, -12.5], [-9.6, -10.1], [-20.7, -6], [-33, -1.9], [-41.6, 0.9], [-50, 1.1],
  [-53.7, 0.5], [-57.7, -1.4], [-62.5, -2], [-66.3, 0.1], [-67.9, 2.7], [-68.5, 5.7], [-69, 13.8], [-70.7, 16.9],
  [-73.8, 18.1], [-76.9, 17.7], [-79.6, 16.4], [-80.4, 12.6], [-80.4, 6.7], [-80.5, 3.9], [-82.1, 1.2], [-85.3, 0.1],
  [-89, 1.3], [-90.7, 3.9], [-91.1, 9], [-89.6, 16.4], [-88.2, 20.5], [-85.8, 24.7], [-83, 27.1], [-79.5, 28.3],
  [-69.5, 28.8], [-59.7, 27.7], [-52.7, 25.2], [-50, 22.6], [-44.2, 16.6], [-34.9, 9.4], [-23, 2],
];

/** The real lap is about 480 m. It is enlarged so that there is room for six karts at up to 110 km/h. */
export const SCALE = 2.1;
const CONTROL = SURVEY.map(([x, z]): [number, number] => [x * SCALE, z * SCALE]);


export interface TrackPoint {
  x: number; z: number;
  /** Unit tangent, in the direction of racing. */
  tx: number; tz: number;
  /** Signed curvature (1/m); positive bends right. */
  k: number;
}

export interface Track {
  points: TrackPoint[];
  n: number;
  /** Distance between neighbouring points, in metres. */
  step: number;
  length: number;
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
    + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
}

function build(): Track {
  const dense: [number, number][] = [];
  const m = CONTROL.length;
  for (let i = 0; i < m; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((o) => CONTROL[(i + o + m) % m]);
    for (let j = 0; j < 60; j++) {
      const t = j / 60;
      dense.push([catmull(a[0], b[0], c[0], d[0], t), catmull(a[1], b[1], c[1], d[1], t)]);
    }
  }
  const cum = [0];
  for (let i = 0; i < dense.length; i++) {
    const a = dense[i], b = dense[(i + 1) % dense.length];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[dense.length];
  const n = Math.round(length);
  const step = length / n;
  let raw: [number, number][] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = i * step;
    while (cum[j + 1] < s) j++;
    const f = (s - cum[j]) / (cum[j + 1] - cum[j]);
    const a = dense[j], b = dense[(j + 1) % dense.length];
    raw.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  // Smoothing removes the curvature jumps a Catmull-Rom spline has at its knots.
  for (let pass = 0; pass < 40; pass++) {
    raw = raw.map((p, i) => {
      const a = raw[(i + n - 1) % n], b = raw[(i + 1) % n];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
    });
  }
  const points = raw.map(([x, z], i): TrackPoint => {
    const a = raw[(i + n - 1) % n], b = raw[(i + 1) % n];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    const ax = x - a[0], az = z - a[1], bx = b[0] - x, bz = b[1] - z;
    const k = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / (l / 2);
    return { x, z, tx: dx / l, tz: dz / l, k };
  });
  return { points, n, step, length };
}

export const TRACK = build();

export const wrapIndex = (i: number) => ((i % TRACK.n) + TRACK.n) % TRACK.n;

/** World position of a point `s` metres round the lap, `lat` metres right of centre. */
export function at(s: number, lat = 0) {
  const f = s / TRACK.step, i = Math.floor(f), u = f - i;
  const a = TRACK.points[wrapIndex(i)], b = TRACK.points[wrapIndex(i + 1)];
  let tx = a.tx + (b.tx - a.tx) * u, tz = a.tz + (b.tz - a.tz) * u;
  const l = Math.hypot(tx, tz);
  tx /= l; tz /= l;
  return { x: a.x + (b.x - a.x) * u - tz * lat, z: a.z + (b.z - a.z) * u + tx * lat, tx, tz, k: a.k };
}

/** Projects a position on the centreline, searching near `hint` (or everywhere if it is negative). */
export function project(x: number, z: number, hint: number) {
  let best = 0, bd = Infinity;
  const from = hint < 0 ? 0 : hint - 12, to = hint < 0 ? TRACK.n - 1 : hint + 12;
  for (let i = from; i <= to; i++) {
    const p = TRACK.points[wrapIndex(i)];
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bd) { bd = d; best = wrapIndex(i); }
  }
  const p = TRACK.points[best];
  const dx = x - p.x, dz = z - p.z;
  return { index: best, s: best * TRACK.step + dx * p.tx + dz * p.tz, lat: -dx * p.tz + dz * p.tx };
}

/** Signed shortest distance along the lap from a to b. */
export function gap(a: number, b: number) {
  const d = (((b - a) % TRACK.length) + TRACK.length) % TRACK.length;
  return d > TRACK.length / 2 ? d - TRACK.length : d;
}
