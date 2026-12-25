import * as THREE from 'three';
import { bar, box, merge, mirrorZ, ring, skin, tint, wheelLathe, type V3 } from './shapes';

/** What a part is made of. `paint` takes the colour the player chose. */
type Stuff = 'paint' | 'metal' | 'plastic';
export interface Part { shape: THREE.BufferGeometry; stuff: Stuff; shadow: boolean }
export interface Axle { x: number; z: number; r: number; tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry; rimStuff: Stuff }
export interface Kit {
  /** How much higher the driver sits than in the race kart. */
  lift: number;
  /** How far the body leans in corners, compared with the race kart. */
  sway: number;
  /** Parts that lean with the body, and parts that stay level with the wheels. */
  body: Part[]; under: Part[];
  front: Axle; rear: Axle;
  /** Turns with the rear wheels. */
  shaft: THREE.BufferGeometry;
  hoop: THREE.BufferGeometry; hoopStuff: Stuff;
  plate: { at: V3; tilt: number; size: number };
  /** Side panels with the wordmark. */
  sign: { at: V3; scale: number };
}

const both = (g: THREE.BufferGeometry) => [g, mirrorZ(g)];
const paint = (gs: THREE.BufferGeometry[], color: string) => gs.map((g) => tint(g, color));
const STEEL = '#a3a7ab', DARK = '#4c5055', BRIGHT = '#c9cdd1', BLACK = '#141517', RUBBER = '#0d0d0e';

/** Square tube between two points. */
function beam(a: V3, b: V3, w: number, h = w) {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), x = q.clone().sub(p), len = x.length();
  const z = x.normalize().clone().cross(new THREE.Vector3(0, 1, 0));
  if (z.lengthSq() < 1e-4) z.set(0, 0, 1);
  z.normalize();
  return new THREE.BoxGeometry(len + w * 0.8, h, w).applyMatrix4(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(p.add(q).multiplyScalar(0.5)));
}

/** Round tube through points, bent with a radius at each corner, like a real roll bar. */
function pipe(points: V3[], r: number, bend = 0.12, fine = 48) {
  const v = points.map((q) => new THREE.Vector3(...q)), path = new THREE.CurvePath<THREE.Vector3>();
  const cut = (from: THREE.Vector3, to: THREE.Vector3) => { const d = to.clone().sub(from); return from.clone().add(d.setLength(Math.min(bend, d.length() * 0.48))); };
  let from = v[0];
  for (let i = 1; i < v.length - 1; i++) {
    const a = cut(v[i], v[i - 1]), b = cut(v[i], v[i + 1]);
    path.add(new THREE.LineCurve3(from, a)); path.add(new THREE.QuadraticBezierCurve3(a, v[i], b));
    from = b;
  }
  path.add(new THREE.LineCurve3(from, v[v.length - 1]));
  return new THREE.TubeGeometry(path, Math.ceil(path.getLength() * fine), r, 8);
}

/** Shock absorber with a coil spring around it. */
function shock(a: V3, b: V3, color: string, r = 0.036, turns = 7) {
  const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), len = d.length(), from = len * 0.2, to = len * 0.8;
  const helix = Array.from({ length: turns * 9 + 1 }, (_, i) => {
    const t = i / (turns * 9), q = t * turns * Math.PI * 2;
    return new THREE.Vector3(Math.cos(q) * r, from + (to - from) * t, Math.sin(q) * r);
  });
  const coil = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), turns * 12, 0.0075, 5);
  const parts = [
    tint(coil, color),
    tint(bar([0, 0, 0], [0, len * 0.5, 0], 0.013), BRIGHT), tint(bar([0, len * 0.45, 0], [0, len, 0], 0.022), STEEL),
    ...[from, to].map((y) => tint(bar([0, y - 0.006, 0], [0, y + 0.006, 0], r + 0.008, r + 0.008, false, 14), DARK)),
    ...[0, len].map((y) => tint(bar([0, y, -0.022], [0, y, 0.022], 0.016), DARK)),
  ];
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return merge(parts).applyQuaternion(turn).translate(...a);
}

/** Pressed steel wheel with a deep dish. The outside faces +z. */
function dish(r: number, w: number, color: string, hub: string) {
  const h = w / 2, k = r * 0.56;
  const barrel = wheelLathe([[k, -h * 0.9], [k * 1.05, -h * 0.82], [k * 0.92, -h * 0.66], [k * 0.88, 0], [k * 0.92, h * 0.66], [k * 1.05, h * 0.82], [k, h * 0.9]], 28);
  const face = wheelLathe([[k * 0.97, h * 0.88], [k * 0.9, h * 0.52], [k * 0.72, h * 0.34], [k * 0.62, h * 0.5], [k * 0.36, h * 0.56], [k * 0.32, h * 0.44], [0.0001, h * 0.44]], 28);
  const back = wheelLathe([[0.0001, -h * 0.3], [k * 0.5, -h * 0.3], [k * 0.9, -h * 0.5]], 20);
  const bolts = Array.from({ length: 4 }, (_, i) => {
    const a = (i / 4) * Math.PI * 2 + 0.4, x = Math.cos(a) * k * 0.49, y = Math.sin(a) * k * 0.49;
    return tint(bar([x, y, h * 0.5], [x, y, h * 0.64], 0.0085, 0.0085, false, 6), DARK);
  });
  return merge([tint(barrel, color), tint(face, color), tint(back, DARK), tint(bar([0, 0, h * 0.3], [0, 0, h * 0.82], 0.024, 0.02, false, 14), hub), ...bolts]);
}

/** Road tyre with a wide, rounded wall. */
function smooth(r: number, w: number) {
  const h = w / 2;
  return wheelLathe([
    [r * 0.55, -h * 0.8], [r * 0.64, -h * 0.98], [r * 0.78, -h * 1.04], [r * 0.9, -h * 0.94], [r * 0.975, -h * 0.72], [r, -h * 0.4], [r, h * 0.4],
    [r * 0.975, h * 0.72], [r * 0.9, h * 0.94], [r * 0.78, h * 1.04], [r * 0.64, h * 0.98], [r * 0.55, h * 0.8],
  ], 40);
}

/** Off-road tyre: rows of rubber blocks that wrap over the shoulders. */
function knobbly(r: number, w: number) {
  const h = w / 2, base = r * 0.9, n = 17, pitch = (Math.PI * 2) / n, parts: THREE.BufferGeometry[] = [wheelLathe([
    [r * 0.55, -h * 0.76], [r * 0.62, -h * 0.94], [r * 0.76, -h], [r * 0.86, -h * 0.9], [base, -h * 0.66], [base, h * 0.66],
    [r * 0.86, h * 0.9], [r * 0.76, h], [r * 0.62, h * 0.94], [r * 0.55, h * 0.76],
  ], 34)];
  const block = (a: number, z: number, long: number, wide: number, at: number, tilt = 0) =>
    parts.push(new THREE.BoxGeometry(r * 0.17, long, wide).rotateY(tilt).translate(at, 0, z).rotateZ(a));
  for (let i = 0; i < n; i++) for (const s of [1, -1]) {
    const a = i * pitch + (s > 0 ? 0 : pitch / 2);
    block(a, s * h * 0.2, r * pitch * 0.52, h * 0.44, r * 0.915);
    block(a + pitch / 2, s * h * 0.62, r * pitch * 0.56, h * 0.36, r * 0.905, -s * 0.12);
    block(a + pitch / 2, s * h * 0.92, r * pitch * 0.42, h * 0.3, r * 0.83, -s * 0.85);
  }
  return merge(parts);
}

/** Bucket seat: a thick shell that follows `path` from the front edge to the top, with raised sides. */
function bucket(path: [number, number][], widths: number[], wing: number, thick: number) {
  const curve = new THREE.CatmullRomCurve3(path.map(([x, y]) => new THREE.Vector3(x, y, 0))), nu = 14, nv = 26;
  return skin(Array.from({ length: nv + 1 }, (_, j) => {
    const t = j / nv, p = curve.getPoint(t), d = curve.getTangent(t), at = t * (widths.length - 1), k = Math.min(widths.length - 2, Math.floor(at)), wide = widths[k] + (widths[k + 1] - widths[k]) * (at - k);
    // The sides sink into the seat at both ends.
    const high = wing * THREE.MathUtils.smoothstep(t, 0, 0.2) * (1 - 0.85 * THREE.MathUtils.smoothstep(t, 0.7, 1)), end = j === 0 || j === nv ? 0.35 : 1;
    const side = (back: number) => Array.from({ length: nu + 1 }, (_, i) => {
      const u = (i / nu) * 2 - 1, lift = high * Math.abs(u) ** 2.6 - (back ? 0.5 + end / 2 : 0.5 - end / 2) * thick;
      return new THREE.Vector3(p.x + d.y * lift, p.y - d.x * lift, u * (wide + back * thick * 0.5));
    });
    return [...side(0), ...side(1).reverse()];
  }));
}

/** Small petrol engine. Its base is centred on the origin, with the fan on the -z side. `tank` is painted separately. */
function motor() {
  const fins = Array.from({ length: 7 }, (_, i) => tint(box(0.15, 0.007, 0.15, [0.012 * i - 0.02, 0.175 + i * 0.017, 0.01], [0, 0, -0.35]), BRIGHT));
  const cage: THREE.BufferGeometry[] = [], X = [-0.02, 0.15], Y = [0.27, 0.4], Z = [0.05, 0.19], wire = 0.0035;
  for (let i = 0; i <= 5; i++) {
    const x = X[0] + ((X[1] - X[0]) * i) / 5, y = Y[0] + ((Y[1] - Y[0]) * i) / 5, z = Z[0] + ((Z[1] - Z[0]) * i) / 5;
    cage.push(beam([x, Y[1], Z[0]], [x, Y[1], Z[1]], wire), beam([X[0], Y[1], z], [X[1], Y[1], z], wire));
    cage.push(beam([x, Y[0], Z[1]], [x, Y[1], Z[1]], wire), beam([X[0], y, Z[1]], [X[1], y, Z[1]], wire));
    for (const end of X) cage.push(beam([end, Y[0], z], [end, Y[1], z], wire), beam([end, y, Z[0]], [end, y, Z[1]], wire));
  }
  const metal = [
    tint(box(0.22, 0.15, 0.2, [0, 0.085, 0]), '#8d9095'), tint(bar([0, 0.1, 0.1], [0, 0.1, 0.13], 0.075, 0.068, false, 20), '#a5a8ac'),
    tint(bar([0, 0.1, 0.12], [0, 0.1, 0.2], 0.014), BRIGHT), ...fins, tint(box(0.11, 0.05, 0.13, [0.1, 0.3, 0.0], [0, 0, -0.35]), '#8d9095'),
    tint(bar([0.0, 0.335, 0.12], [0.13, 0.335, 0.12], 0.045, 0.045, true, 14), '#8f7a68'), ...paint(cage, BRIGHT),
    tint(bar([0.15, 0.335, 0.12], [0.2, 0.31, 0.14], 0.014), '#8f7a68'),
  ];
  const plastic = [
    tint(bar([0, 0.15, -0.1], [0, 0.15, -0.17], 0.128, 0.118, false, 26), BLACK), tint(bar([0, 0.15, -0.17], [0, 0.15, -0.2], 0.08, 0.066, false, 22), '#25272b'),
    tint(box(0.12, 0.11, 0.1, [-0.13, 0.27, 0.12]), BLACK), tint(box(0.2, 0.03, 0.24, [0, 0.012, 0]), DARK),
    tint(bar([0.12, 0.33, -0.02], [0.16, 0.36, -0.02], 0.013), RUBBER),
    tint(bar([-0.05, 0.395, -0.06], [-0.05, 0.42, -0.06], 0.026, 0.024, false, 14), RUBBER),
  ];
  const tank = skin([-1, -0.85, 0, 0.85, 1].map((t) => ring([-0.05, 0.345, -0.06 + t * 0.1], [0.115 * (Math.abs(t) === 1 ? 0.8 : 1), 0, 0], [0, 0.052 * (Math.abs(t) === 1 ? 0.7 : 1), 0], 4)));
  return { metal, plastic, tank };
}

function hoop(color: string, grip: number) {
  const parts = [tint(new THREE.TorusGeometry(0.135, grip, 10, 36), color), tint(bar([0, 0, -0.012], [0, 0, 0.012], 0.03, 0.03, false, 18), DARK)];
  for (const a of [Math.PI / 2, Math.PI * 1.17, -Math.PI * 0.17]) parts.push(tint(bar([0, 0, 0], [Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0], 0.0095), color));
  return merge(parts);
}

const make = (list: [Stuff, THREE.BufferGeometry[], boolean?][]): Part[] => list.map(([stuff, shapes, shadow = true]) => ({ stuff, shape: merge(shapes), shadow }));
const placed = (gs: THREE.BufferGeometry[], at: V3, turn = 0) => gs.map((g) => g.rotateY(turn).translate(...at));

/** Tube-framed buggy with a full roll cage, wishbones and coil springs. */
function buggy(): Kit {
  const front = { x: 0.8, z: 0.62, r: 0.215 }, rear = { x: -0.8, z: 0.62, r: 0.24 }, sq = 0.03, tube = 0.0165;
  const frame = [
    // Square rails: the wedge along the sides, the floor and the side steps
    ...both(beam([1.12, 0.24, 0.085], [0.5, 0.385, 0.3], sq)), ...both(beam([0.5, 0.385, 0.3], [-0.5, 0.64, 0.37], sq)), ...both(beam([-0.5, 0.64, 0.37], [-0.98, 0.66, 0.25], sq)),
    ...both(beam([1.1, 0.17, 0.085], [0.48, 0.15, 0.28], sq)), ...both(beam([0.48, 0.15, 0.28], [-0.5, 0.15, 0.34], sq)), ...both(beam([-0.5, 0.15, 0.34], [-0.96, 0.2, 0.25], sq)),
    ...both(beam([0.48, 0.15, 0.28], [0.16, 0.15, 0.52], sq)), ...both(beam([0.16, 0.15, 0.52], [-0.46, 0.15, 0.52], sq)), ...both(beam([-0.46, 0.15, 0.52], [-0.5, 0.15, 0.34], sq)),
    ...both(beam([0.49, 0.15, 0.28], [0.5, 0.385, 0.3], sq)), ...both(beam([-0.96, 0.2, 0.25], [-0.98, 0.66, 0.25], sq)),
    beam([1.11, 0.24, -0.09], [1.11, 0.24, 0.09], sq), beam([1.1, 0.17, -0.09], [1.1, 0.17, 0.09], sq), beam([0.48, 0.15, -0.28], [0.48, 0.15, 0.28], sq),
    beam([-0.5, 0.15, -0.34], [-0.5, 0.15, 0.34], sq), beam([-0.96, 0.2, -0.25], [-0.96, 0.2, 0.25], sq), beam([-0.98, 0.66, -0.25], [-0.98, 0.66, 0.25], sq),
  ];
  const cage = [
    pipe([[-0.5, 0.15, 0.36], [-0.5, 0.66, 0.37], [-0.54, 1.29, 0.24], [-0.54, 1.29, -0.24], [-0.5, 0.66, -0.37], [-0.5, 0.15, -0.36]], 0.019, 0.13),
    pipe([[0.5, 0.385, 0.3], [0.1, 1.17, 0.205], [0.1, 1.17, -0.205], [0.5, 0.385, -0.3]], 0.0165, 0.13),
    ...both(bar([0.115, 1.15, 0.2], [-0.535, 1.265, 0.235], tube)),
    // Nose: from the front hoop down to the tip
    ...both(bar([0.44, 0.5, 0.285], [1.1, 0.255, 0.07], 0.013)), bar([0.4, 0.58, -0.275], [0.4, 0.58, 0.275], 0.012), ...both(bar([0.4, 0.58, 0.1], [0.84, 0.47, 0.1], 0.012)),
    ...both(bar([0.84, 0.47, 0.13], [0.84, 0.3, 0.17], 0.013)), bar([0.84, 0.47, -0.17], [0.84, 0.47, 0.17], 0.014), ...both(bar([0.84, 0.47, 0.1], [1.1, 0.25, 0.06], 0.012)),
    // Rear: stays from the main hoop to the back, braced
    pipe([[-0.54, 1.25, 0.235], [-1.0, 0.86, 0.25], [-0.98, 0.66, 0.25]], tube, 0.08), pipe([[-0.54, 1.25, -0.235], [-1.0, 0.86, -0.25], [-0.98, 0.66, -0.25]], tube, 0.08),
    bar([-1.0, 0.86, -0.25], [-1.0, 0.86, 0.25], tube), ...both(bar([-0.51, 0.66, 0.36], [-0.99, 0.84, 0.25], 0.013)), ...both(bar([-0.5, 0.17, 0.35], [-0.97, 0.64, 0.25], 0.013)),
    ...both(bar([0.44, 0.17, 0.29], [-0.48, 0.6, 0.37], 0.012)),
  ];
  const floor = [tint(box(0.98, 0.006, 0.56, [-0.01, 0.142, 0]), '#25272a'), tint(box(0.55, 0.006, 0.3, [0.76, 0.158, 0]), '#25272a')];
  const engine = motor();
  const joints = [[1.11, 0.2, 0.09], [0.5, 0.385, 0.3], [-0.5, 0.64, 0.37]].map((q) => box(0.05, 0.05, 0.036, q as V3));
  const reservoir = both(merge([bar([-1.03, 0.62, 0.34], [-1.03, 0.79, 0.34], 0.024, 0.024, true), bar([-0.97, 0.8, 0.35], [-1.03, 0.77, 0.34], 0.009)]));
  // Wishbones, uprights, brakes and shocks stay with the wheels.
  const arms = (x: number, y: number, inner: [number, number][], low: V3, high: V3) => [
    ...inner.map(([dx, z]) => bar([x + dx, y - 0.03, z], low, 0.012)), ...inner.map(([dx, z]) => bar([x + dx * 0.8, y + 0.1, z + 0.02], high, 0.01)), bar(low, high, 0.02),
  ];
  const f = arms(front.x, 0.205, [[0.14, 0.12], [-0.13, 0.2]], [0.8, 0.165, 0.5], [0.8, 0.275, 0.49]);
  const b = arms(rear.x, 0.24, [[0.24, 0.32], [-0.15, 0.25]], [-0.8, 0.185, 0.47], [-0.8, 0.31, 0.46]);
  const disc = (x: number, y: number, r: number) => bar([x, y, 0.475], [x, y, 0.483], r, r, false, 26);
  const under = [
    ...both(merge([...paint([...f, ...b], STEEL), tint(bar([0.72, 0.24, 0.08], [0.72, 0.23, 0.5], 0.008), BRIGHT), tint(disc(front.x, front.r, 0.095), BRIGHT),
      tint(box(0.06, 0.075, 0.045, [0.72, 0.25, 0.478]), '#c0141b'), tint(bar([0.8, front.r, 0.47], [0.8, front.r, 0.6], 0.022), DARK), tint(bar([-0.8, rear.r, 0.1], [-0.8, rear.r, 0.36], 0.026, 0.026, true), RUBBER),
      shock([0.81, 0.185, 0.4], [0.84, 0.47, 0.165], '#f2c40c'), shock([-0.82, 0.215, 0.42], [-0.965, 0.83, 0.29], '#6a35c9', 0.042, 9)])),
  ];
  return {
    lift: 0.075, sway: 1.5, front: { ...front, tyre: smooth(front.r, 0.15), rim: dish(front.r, 0.15, '#c3c6c9', '#d8b11c'), rimStuff: 'metal' }, rear: { ...rear, tyre: smooth(rear.r, 0.2), rim: dish(rear.r, 0.2, '#c3c6c9', '#d8b11c'), rimStuff: 'metal' },
    body: make([
      ['metal', [...paint(frame, STEEL), ...paint(cage, '#b4b8bc'), ...paint(joints, DARK).flatMap(both), ...paint(reservoir, BRIGHT), ...placed(engine.metal, [-0.74, 0.2, 0]), tint(bar([0.66, 0.2, 0], [0.24, 0.575, 0], 0.012), STEEL),
        ...both(tint(bar([0.68, 0.16, 0.13], [0.74, 0.33, 0.13], 0.008), BRIGHT)), tint(pipe([[-0.6, 0.52, 0.12], [-0.8, 0.6, 0.16], [-1.06, 0.5, 0.12]], 0.02, 0.06), '#8f7a68'), tint(bar([-1.02, 0.5, 0.12], [-1.17, 0.47, 0.12], 0.042, 0.042, true, 14), '#a7a39c')]],
      ['plastic', [...floor, ...placed(engine.plastic, [-0.74, 0.2, 0]), ...both(tint(box(0.012, 0.06, 0.06, [0.745, 0.335, 0.13], [0, 0, -0.25]), DARK)), ...[0.075, -0.075].map((z) => tint(box(0.012, 0.035, 0.06, [-0.462, 0.94, z], [0, 0, 0.22]), RUBBER))]],
      ['paint', [bucket([[0.2, 0.25], [0.02, 0.205], [-0.14, 0.2], [-0.26, 0.245], [-0.35, 0.4], [-0.43, 0.7], [-0.475, 0.93], [-0.49, 1.07]], [0.2, 0.21, 0.215, 0.22, 0.23, 0.235, 0.215, 0.165, 0.115], 0.18, 0.04), placed([engine.tank], [-0.74, 0.2, 0])[0]]],
    ]),
    under: make([['metal', under]]),
    shaft: merge([tint(bar([0, 0, -0.5], [0, 0, 0.5], 0.017, 0.017, false, 14), BRIGHT), tint(bar([0, 0, 0.17], [0, 0, 0.178], 0.095, 0.095, false, 26), BRIGHT), tint(bar([0, 0, -0.2], [0, 0, -0.194], 0.09, 0.09, false, 24), '#c49a45')]),
    hoop: hoop('#1b1c1f', 0.0145), hoopStuff: 'plastic', plate: { at: [0.99, 0.375, 0], tilt: -0.95, size: 0.82 }, sign: { at: [-0.15, 0.225, 0.537], scale: 0.78 },
  };
}

/** Flat-framed dirt kart with knobbly tyres, one tall hoop and the engine behind the seat. */
function dirt(): Kit {
  const front = { x: 0.74, z: 0.6, r: 0.22 }, rear = { x: -0.66, z: 0.6, r: 0.24 }, sq = 0.034, y = 0.2;
  const frame = [
    ...both(beam([0.9, y, 0.2], [0.5, y, 0.27], sq)), ...both(beam([0.5, y, 0.27], [-0.98, y, 0.27], sq)), beam([0.9, y, -0.2], [0.9, y, 0.2], sq), beam([-0.98, y, -0.27], [-0.98, y, 0.27], sq),
    ...[0.5, 0.1, -0.3, -0.52].map((x) => beam([x, y, -0.27], [x, y, 0.27], sq * 0.8)),
    ...both(beam([0.28, y, 0.09], [0.29, 0.5, 0.02], 0.022)),
  ];
  const hoopBar = pipe([[-0.5, y, 0.25], [-0.57, 1.31, 0.2], [-0.57, 1.31, -0.2], [-0.5, y, -0.25]], 0.021, 0.15);
  const struts = both(beam([-0.53, 0.7, 0.24], [0.04, y + 0.03, 0.265], 0.016, 0.026));
  const engine = motor(), spot: V3 = [-0.8, y + 0.015, 0.02];
  // Belt cover on the left, from the engine to the axle
  const cover = skin([0, 0.15, 0.85, 1].map((t) => { const e = t === 0 || t === 1 ? 0.9 : 1; return ring([-0.72, 0.335, -0.215 - t * 0.07], [0.175 * e, 0.045 * e, 0], [-0.024 * e, 0.092 * e, 0], 2.5, 26); }));
  const axleBeam = [
    beam([front.x, 0.215, -0.44], [front.x, 0.215, 0.44], 0.03), ...both(bar([front.x, 0.16, 0.45], [front.x, 0.285, 0.45], 0.016)), ...both(bar([front.x, front.r, 0.45], [front.x, front.r, 0.6], 0.018)),
    ...both(bar([0.62, 0.265, 0.03], [0.63, 0.265, 0.45], 0.0085)), ...both(beam([0.63, 0.265, 0.45], [front.x, 0.265, 0.45], 0.014)),
  ];
  return {
    lift: 0.14, sway: 1.15, front: { ...front, tyre: knobbly(front.r, 0.19), rim: dish(front.r, 0.19, '#e9e9e6', '#3a3d41'), rimStuff: 'plastic' }, rear: { ...rear, tyre: knobbly(rear.r, 0.25), rim: dish(rear.r, 0.25, '#e9e9e6', '#3a3d41'), rimStuff: 'plastic' },
    body: make([
      ['metal', [...paint(frame, '#8f8b85'), tint(hoopBar, '#a39b92'), ...paint(struts, DARK), tint(box(0.78, 0.008, 0.5, [0.28, y + 0.02, 0]), '#c6cace'), tint(box(0.4, 0.008, 0.38, [0.7, y + 0.018, 0]), '#c6cace'),
        tint(bar([0.62, 0.27, 0], [0.24, 0.64, 0], 0.012), BRIGHT), ...both(tint(bar([0.72, y + 0.02, 0.13], [0.75, 0.38, 0.13], 0.009), BRIGHT)), ...placed(engine.metal, spot),
        // Brake fluid bottle by the pedals
        tint(bar([0.82, y + 0.03, -0.15], [0.82, 0.3, -0.15], 0.021, 0.021, false, 14), BRIGHT)]],
      ['plastic', [tint(bucket([[0.12, 0.27], [0.0, 0.215], [-0.14, 0.21], [-0.26, 0.275], [-0.36, 0.47], [-0.47, 0.76]], [0.2, 0.215, 0.225, 0.23, 0.235, 0.21], 0.12, 0.014), '#1d1f22'), ...placed(engine.plastic, spot),
        tint(bar([0.82, 0.3, -0.15], [0.82, 0.335, -0.15], 0.024, 0.02, true, 14), '#c8141b'), ...both(tint(box(0.012, 0.06, 0.06, [0.755, 0.385, 0.13], [0, 0, -0.25]), DARK))]],
      ['paint', [cover, placed([engine.tank], spot)[0]]],
    ]),
    under: make([['metal', paint(axleBeam, '#8f8b85')]]),
    shaft: merge([tint(bar([0, 0, -0.52], [0, 0, 0.52], 0.02, 0.02, false, 14), BRIGHT), tint(bar([0, 0, 0.2], [0, 0, 0.207], 0.1, 0.1, false, 28), BRIGHT), tint(bar([0, 0, -0.18], [0, 0, -0.173], 0.115, 0.115, false, 30), '#8d9095')]),
    hoop: hoop('#ffffff', 0.0155), hoopStuff: 'paint', plate: { at: [0.935, 0.33, 0], tilt: -0.5, size: 0.85 }, sign: { at: [0.02, y, 0.292], scale: 0.62 },
  };
}

const kits: (Kit | undefined)[] = [];
/** The parts of the buggy (1) or the dirt kart (2), built once and shared by all karts of that kind. */
export const kit = (model: number): Kit => (kits[model] ??= model === 1 ? buggy() : dirt());
