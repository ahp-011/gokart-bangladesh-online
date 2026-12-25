import * as THREE from 'three';
import type { Livery } from '@/sim/liveries';
import { COAL, YELLOW, wordmark } from './brand';
import { kit as kitFor } from './offroad';
import { bar, box, canvasTexture, merge, mirrorZ, ring, skin, tint, tube, wheelLathe, type V3 } from './shapes';

/** Built facing +x, resting on y = 0, in metres. */
const FRONT = { x: 0.55, z: 0.54, r: 0.13 }, REAR = { x: -0.5, z: 0.56, r: 0.14 };
const STEER_POS: V3 = [0.24, 0.5, 0];
const both = (g: THREE.BufferGeometry) => [g, mirrorZ(g)];

function bodywork() {
  const nose = skin([-1, -0.92, -0.7, -0.4, 0, 0.4, 0.7, 0.92, 1].map((t) => {
    const end = Math.abs(t) === 1 ? 0.45 : 1;
    return ring([0.98 - 0.24 * t * t, 0.155 + 0.02 * (1 - t * t), t * 0.55], [0.15 * end, -0.035, 0], [0.03, 0.088 * end, 0], 2.6);
  }));
  const pod = skin([-0.36, -0.33, -0.2, 0, 0.2, 0.33, 0.37].map((x, i) => {
    const e = [0.6, 0.9, 1, 1, 0.92, 0.72, 0.5][i];
    return ring([x + 0.03, 0.165, 0.585 - (1 - e) * 0.05], [0, 0, 0.115 * e], [0, 0.092 * e, 0.012], 3.2);
  }));
  const panel = skin([0, 0.08, 0.35, 0.7, 0.94, 1].map((t, i) => {
    const w = [0.09, 0.125, 0.15, 0.14, 0.12, 0.085][i];
    return ring([0.76 - 0.34 * t + 0.05 * Math.sin(t * Math.PI), 0.2 + 0.4 * t, 0], [0, 0, w], [0.024, 0.014, 0], 3.4);
  }));
  return [nose, ...both(pod), panel];
}

function trim() {
  const lip = skin([-1, -0.8, -0.4, 0, 0.4, 0.8, 1].map((t) =>
    ring([1.0 - 0.24 * t * t, 0.068, t * 0.52], [0.14, -0.01, 0], [0, 0.012, 0], 3)));
  const stripe = skin([-0.3, -0.1, 0.15, 0.32].map((x, i) =>
    ring([x + 0.03, 0.262, 0.575], [0, 0, [0.04, 0.05, 0.045, 0.02][i]], [0, 0.004, 0], 3)));
  return [lip, ...both(stripe)];
}

function plastic() {
  const rear = skin([-1, -0.94, -0.6, 0, 0.6, 0.94, 1].map((t) => {
    const e = Math.abs(t) === 1 ? 0.6 : 1;
    return ring([-0.86 + 0.05 * t * t, 0.165, t * 0.64], [0.05 * e, 0, 0], [0, 0.085 * e, 0], 3);
  }));
  return [
    tint(rear, '#131416'),
    tint(box(0.78, 0.008, 0.5, [0.42, 0.045, 0]), '#25272a'),
    tint(box(0.19, 0.15, 0.13, [-0.12, 0.27, 0.36]), '#1a1b1d'), // airbox
    ...[0, 1].map((i) => tint(bar([-0.02, 0.24 + i * 0.07, 0.36], [0.05, 0.24 + i * 0.07, 0.36], 0.022), '#0d0d0e')),
    tint(box(0.3, 0.075, 0.02, [-0.4, 0.17, 0.235]), '#1a1b1d'), // chain guard
    // Seat back pad and head-high rim
    tint(tube([[0.1, 0.16, -0.19], [-0.14, 0.27, -0.215], [-0.36, 0.5, -0.19], [-0.43, 0.62, -0.1], [-0.44, 0.64, 0], [-0.43, 0.62, 0.1], [-0.36, 0.5, 0.19], [-0.14, 0.27, 0.215], [0.1, 0.16, 0.19]], 0.012), '#0c0c0d'),
    tint(seat(), '#1b1d20'),
    ...both(tint(box(0.36, 0.004, 0.035, [-0.36, 0.36, 0.055], [0, 0, 1.9]), '#c0141b')),
    ...guard(),
  ];
}

/** The hire karts are ringed by a rubber-faced bumper, with hoops over the wheels and a tall padded seat hoop. */
function guard() {
  const path: V3[] = [
    [1.12, 0.13, 0], [1.1, 0.13, 0.34], [0.98, 0.13, 0.6], [0.74, 0.13, 0.735], [0.3, 0.12, 0.75], [-0.3, 0.12, 0.75], [-0.7, 0.13, 0.735],
    [-0.89, 0.13, 0.6], [-0.93, 0.13, 0.3], [-0.93, 0.13, 0],
  ];
  const loop = [...path, ...path.slice(1, -1).reverse().map(([x, y, z]): V3 => [x, y, -z])];
  const band = tube(loop, 0.05, true, 10);
  band.translate(0, -0.13, 0).scale(1, 1.05, 1).translate(0, 0.13, 0);
  const parts = [tint(band, '#141516'), tint(tube(loop.map(([x, y, z]): V3 => [x * 0.985, y + 0.075, z * 0.985]), 0.013, true, 6), '#0e0f10')];
  const curve = new THREE.CatmullRomCurve3(loop.map((q) => new THREE.Vector3(...q)), true, 'catmullrom', 0.35);
  for (let i = 0; i < 26; i++) {
    const q = curve.getPointAt(i / 26), t = curve.getTangentAt(i / 26), nx = -t.z, nz = t.x, out = Math.sign(nx * q.x + nz * q.z) || 1;
    parts.push(tint(bar([q.x + nx * out * 0.044, 0.13, q.z + nz * out * 0.044], [q.x + nx * out * 0.055, 0.13, q.z + nz * out * 0.055], 0.012, 0.01, false, 8), '#b9bdc2'));
  }
  for (const g of [
    tube([[0.36, 0.14, 0.7], [0.4, 0.31, 0.68], [0.56, 0.34, 0.67], [0.78, 0.31, 0.62], [0.88, 0.15, 0.62]], 0.015),
    tube([[-0.82, 0.14, 0.66], [-0.76, 0.35, 0.68], [-0.5, 0.37, 0.69], [-0.26, 0.33, 0.7], [-0.2, 0.14, 0.71]], 0.015),
    tube([[1.06, 0.14, 0.4], [1.04, 0.31, 0.37], [1.05, 0.33, 0.2], [1.09, 0.15, 0.13]], 0.014),
  ]) parts.push(...both(g).map((x) => tint(x, '#101112')));
  // Seat hoop and head pad
  parts.push(tint(tube([[-0.36, 0.2, 0.2], [-0.47, 0.62, 0.175], [-0.55, 0.96, 0.14], [-0.575, 1.06, 0.07], [-0.58, 1.08, 0], [-0.575, 1.06, -0.07], [-0.55, 0.96, -0.14], [-0.47, 0.62, -0.175], [-0.36, 0.2, -0.2]], 0.015), '#101112'));
  parts.push(tint(skin([0, 0.12, 0.5, 0.88, 1].map((t, i) => {
    const w = [0.09, 0.122, 0.132, 0.116, 0.085][i];
    return ring([-0.455 - 0.075 * t, 0.68 + 0.3 * t, 0], [0, 0, w], [0.022, 0.005, 0], 4);
  })), '#25272b'));
  return parts;
}

function seat() {
  const path = [[0.13, 0.11], [0.0, 0.075], [-0.14, 0.075], [-0.25, 0.15], [-0.33, 0.33], [-0.42, 0.6]];
  const curve = new THREE.CatmullRomCurve3(path.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const nu = 16, nv = 22, pos: number[] = [], idx: number[] = [];
  for (const back of [0, 1]) for (let j = 0; j <= nv; j++) {
    const p = curve.getPoint(j / nv), t = curve.getTangent(j / nv);
    const nx = t.y, ny = -t.x; // towards the driver
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1, wing = 0.13 * u ** 4 - back * 0.012;
      pos.push(p.x + nx * wing, p.y + ny * wing, u * (0.19 + 0.02 * Math.sin((j / nv) * Math.PI)));
    }
  }
  const w = nu + 1, half = w * (nv + 1);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * w + i;
    idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    idx.push(half + a, half + a + w, half + a + 1, half + a + 1, half + a + w, half + a + w + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function metal() {
  const steel = '#b9bdc2', dark = '#54585e', frame = '#8e9399', gold = '#b98d3a';
  const rail = tube([[0.74, 0.085, 0.2], [0.55, 0.075, 0.3], [0.2, 0.07, 0.3], [-0.3, 0.085, 0.29], [-0.72, 0.1, 0.27]], 0.016);
  const fins = Array.from({ length: 7 }, (_, i) => tint(box(0.13, 0.007, 0.13, [-0.3, 0.27 + i * 0.016, 0.36]), steel));
  return [
    ...both(rail).map((g) => tint(g, frame)),
    ...[0.66, 0.16, -0.24, -0.62].map((x) => tint(bar([x, 0.078, -0.29], [x, 0.078, 0.29], 0.015), frame)),
    tint(tube([[0.7, 0.09, -0.24], [0.94, 0.12, -0.17], [0.96, 0.12, 0.17], [0.7, 0.09, 0.24]], 0.011), steel),
    ...both(tube([[0.42, 0.08, 0.3], [0.38, 0.13, 0.5], [-0.2, 0.13, 0.52], [-0.26, 0.08, 0.3]], 0.011)).map((g) => tint(g, steel)),
    ...both(tube([[-0.68, 0.1, 0.27], [-0.8, 0.14, 0.32], [-0.83, 0.17, 0.4]], 0.012)).map((g) => tint(g, steel)),
    ...both(bar([FRONT.x, FRONT.r, 0.3], [FRONT.x, FRONT.r, 0.48], 0.012)).map((g) => tint(g, dark)),
    ...both(bar([0.47, 0.13, 0.04], [0.47, 0.13, 0.42], 0.007)).map((g) => tint(g, steel)),
    // Engine: crankcase, barrel, head, exhaust and silencer
    tint(bar([-0.3, 0.17, 0.27], [-0.3, 0.17, 0.44], 0.07, 0.07, false, 20), dark),
    tint(box(0.15, 0.1, 0.13, [-0.3, 0.2, 0.36]), '#8a8e93'),
    tint(bar([-0.3, 0.215, 0.44], [-0.3, 0.215, 0.5], 0.105, 0.095, false, 24), '#c0141b'),
    tint(bar([-0.3, 0.215, 0.5], [-0.3, 0.215, 0.506], 0.06, 0.055, false, 20), '#1a1b1d'),
    ...fins,
    tint(bar([-0.3, 0.375, 0.36], [-0.3, 0.41, 0.36], 0.05, 0.04, false, 16), gold),
    tint(bar([-0.3, 0.41, 0.36], [-0.3, 0.45, 0.36], 0.011), '#e8e6df'),
    tint(tube([[-0.37, 0.3, 0.36], [-0.48, 0.32, 0.38], [-0.6, 0.27, 0.36], [-0.66, 0.24, 0.2]], 0.024), '#8f7a68'),
    tint(bar([-0.68, 0.24, 0.22], [-0.68, 0.24, -0.12], 0.05, 0.05, true, 16), '#a7a39c'),
    tint(bar([-0.68, 0.24, -0.16], [-0.72, 0.24, -0.25], 0.017), dark),
    // Radiator
    tint(box(0.24, 0.24, 0.035, [-0.22, 0.27, -0.36], [0, 0, 0.35]), '#9ea3a8'),
    ...Array.from({ length: 9 }, (_, i) => tint(box(0.225, 0.006, 0.04, [-0.22 - Math.sin(0.35) * (i - 4) * 0.024, 0.27 + Math.cos(0.35) * (i - 4) * 0.024, -0.36], [0, 0, 0.35]), '#3b3f44')),
    // Steering column and pedals
    tint(bar([0.55, 0.12, 0], STEER_POS, 0.011), steel),
    ...both(bar([0.68, 0.09, 0.13], [0.72, 0.25, 0.13], 0.008)).map((g) => tint(g, steel)),
    ...both(box(0.012, 0.06, 0.06, [0.72, 0.25, 0.13], [0, 0, -0.25])).map((g) => tint(g, dark)),
    tint(bar([-0.14, 0.09, -0.27], [-0.32, 0.3, -0.21], 0.008), steel),
    tint(bar([-0.14, 0.09, 0.27], [-0.32, 0.3, 0.21], 0.008), steel),
  ];
}

/** Turns with the rear wheels. Centred on its own axis. */
function axle() {
  const disc = new THREE.CylinderGeometry(0.075, 0.075, 0.008, 28).rotateX(Math.PI / 2).translate(0, 0, -0.18);
  const sprocket = new THREE.CylinderGeometry(0.085, 0.085, 0.006, 26).rotateX(Math.PI / 2).translate(0, 0, 0.235);
  return merge([tint(bar([0, 0, -0.5], [0, 0, 0.5], 0.02, 0.02, false, 16), '#c4c8cc'), tint(disc, '#d4d6d8'), tint(sprocket, '#c49a45')]);
}

function tyre(r: number, w: number) {
  const h = w / 2;
  return wheelLathe([
    [r * 0.52, -h * 0.86], [r * 0.66, -h * 0.98], [r * 0.84, -h], [r * 0.95, -h * 0.93], [r * 0.99, -h * 0.8], [r, -h * 0.55],
    [r, h * 0.55], [r * 0.99, h * 0.8], [r * 0.95, h * 0.93], [r * 0.84, h], [r * 0.66, h * 0.98], [r * 0.52, h * 0.86],
  ], 36);
}

function rim(r: number, w: number) {
  const h = w / 2, k = r * 0.54;
  const barrel = wheelLathe([[k, -h * 0.9], [k * 1.03, -h * 0.84], [k * 0.9, -h * 0.7], [k * 0.86, 0], [k * 0.9, h * 0.7], [k * 1.03, h * 0.84], [k, h * 0.9]], 28);
  const inside = wheelLathe([[k * 0.95, h * 0.88], [k * 0.82, h * 0.6], [k * 0.4, h * 0.42], [k * 0.36, h * 0.62], [0.0001, h * 0.62]], 28);
  const bolts = Array.from({ length: 3 }, (_, i) => {
    const a = (i / 3) * Math.PI * 2, x = Math.cos(a) * k * 0.6, y = Math.sin(a) * k * 0.6;
    return tint(bar([x, y, h * 0.45], [x, y, h * 0.62], 0.007, 0.007, false, 6), '#303236');
  });
  const face = tint(inside, '#cdd0d3');
  return merge([tint(barrel, '#cdd0d3'), face, ...both(face.clone()).slice(1), ...bolts]);
}

function steeringWheel() {
  const hoop = new THREE.TorusGeometry(0.135, 0.014, 10, 36);
  const parts = [tint(hoop, '#17181a'), tint(box(0.1, 0.075, 0.014, [0, 0, 0]), '#0f1011'), tint(box(0.055, 0.032, 0.004, [0, 0.008, 0.009]), '#7fae9b')];
  for (const a of [0, Math.PI, -Math.PI / 2]) parts.push(tint(bar([0, 0, 0], [Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0], 0.009), '#6d7278'));
  return merge(parts);
}

/** Suit parts that never move: body, legs and upper arms. Everyone wears the track's red jacket and dark trousers. */
const SHOULDER: V3 = [-0.24, 0.6, 0.19], ELBOW: V3 = [-0.05, 0.42, 0.29];
function suit() {
  const torso = skin([
    ring([-0.13, 0.16, 0], [0.13, 0, 0], [0, 0, 0.155], 2.6), ring([-0.15, 0.26, 0], [0.125, 0.02, 0], [0, 0, 0.15], 2.6),
    ring([-0.2, 0.4, 0], [0.115, 0.04, 0], [0, 0, 0.16], 2.6), ring([-0.25, 0.54, 0], [0.115, 0.05, 0], [0, 0, 0.185], 2.6),
    ring([-0.27, 0.63, 0], [0.09, 0.04, 0], [0, 0, 0.16], 2.4), ring([-0.28, 0.685, 0], [0.06, 0.02, 0], [0, 0, 0.07], 2),
  ]);
  const thigh = bar([-0.08, 0.17, 0.09], [0.3, 0.33, 0.17], 0.078, 0.058, true, 16);
  const shin = bar([0.3, 0.33, 0.17], [0.62, 0.16, 0.13], 0.056, 0.042, true, 16);
  const upper = bar(SHOULDER, ELBOW, 0.06, 0.045, true, 14);
  return [torso, ...both(thigh), ...both(shin), ...both(upper)];
}

/** White side panels and cuffs of the race suit. */
function piping() {
  const side = skin([
    ring([-0.16, 0.24, 0.135], [0.06, 0.01, 0], [0, 0, 0.024], 2.4, 12), ring([-0.21, 0.4, 0.146], [0.055, 0.02, 0], [0, 0, 0.024], 2.4, 12),
    ring([-0.26, 0.55, 0.168], [0.045, 0.02, 0], [0, 0, 0.026], 2.4, 12),
  ]);
  return [...both(side), ...both(bar([-0.2, 0.585, 0.236], [-0.075, 0.46, 0.312], 0.024, 0.02, true, 10))];
}

function boots() {
  return both(merge([bar([0.6, 0.16, 0.13], [0.65, 0.12, 0.13], 0.046, 0.045, true), bar([0.65, 0.115, 0.13], [0.7, 0.23, 0.13], 0.04, 0.034, true)]))
    .map((g) => tint(g, '#1b1c1f'));
}

const HEAD: V3 = [-0.255, 0.83, 0];
function helmet() {
  const shell = new THREE.SphereGeometry(0.142, 36, 26);
  const p = shell.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i);
    if (y < 0 && x > 0) x *= 1 + 0.55 * Math.min(1, -y / 0.1) * (x / 0.142) * 0.4; // chin bar
    if (y < -0.105) y = -0.105 - (y + 0.105) * -0.15;
    p.setXYZ(i, x * 1.1, y * 1.02, p.getZ(i) * 0.94);
  }
  shell.computeVertexNormals();
  return shell.translate(...HEAD);
}
const visor = () => new THREE.SphereGeometry(0.1455, 30, 10, Math.PI - 1.12, 2.24, 1.13, 0.56).scale(1.1, 1.02, 0.95).translate(...HEAD);
const spoiler = () => skin([-1, 0, 1].map((t) =>
  ring([-0.375 + 0.02 * t * t, 0.9, t * 0.07], [0.035, 0.012, 0], [0, 0.008, 0], 2.4)));

let shared: ReturnType<typeof buildShared> | null = null;
function buildShared() {
  const forearm = new THREE.CylinderGeometry(0.033, 0.044, 1, 14).translate(0, 0.5, 0);
  return {
    body: merge(bodywork()), trim: merge([...trim(), spoiler()]), plastic: merge(plastic()), metal: merge(metal()),
    suit: merge([...suit().map((g, i) => tint(g, i > 0 && i < 5 ? '#1c1f24' : '#c9141b')), ...piping().map((g) => tint(g, '#efede6')), ...boots()]), helmet: helmet(), visor: visor(), axle: axle(), wheel: steeringWheel(), forearm,
    pods: new THREE.PlaneGeometry(0.66, 0.144), glove: merge([new THREE.SphereGeometry(0.037, 14, 10).scale(1, 1.25, 1)]),
    tyreF: tyre(FRONT.r, 0.13), tyreR: tyre(REAR.r, 0.21), rimF: rim(FRONT.r, 0.13), rimR: rim(REAR.r, 0.21),
    mCloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    mSleeve: new THREE.MeshStandardMaterial({ color: '#c9141b', roughness: 0.85 }),
    mPods: new THREE.MeshStandardMaterial({ map: podTexture(), roughness: 0.45 }),
    mPlastic: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }),
    mMetal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.9 }),
    mTyre: new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.82 }),
    mVisor: new THREE.MeshPhysicalMaterial({ color: '#0a0d14', roughness: 0.06, metalness: 0.5, clearcoat: 1 }),
    mGlove: new THREE.MeshStandardMaterial({ color: '#18191b', roughness: 0.85 }),
  };
}

/** Chequered side pods with the wordmark. */
function podTexture() {
  return canvasTexture(1024, 224, (c) => {
    c.fillStyle = '#efede6'; c.fillRect(0, 0, 1024, 224); c.fillStyle = COAL;
    for (let x = 0; x < 19; x++) for (let y = 0; y < 4; y++) if ((x + y) % 2) c.fillRect(x * 56, y * 56, 56, 56);
    c.beginPath(); c.moveTo(196, 0); c.lineTo(892, 0); c.lineTo(836, 224); c.lineTo(140, 224); c.fill();
    c.fillStyle = YELLOW; wordmark(c, 200, 46, 610);
  });
}

function numberTexture(n: number) {
  return canvasTexture(256, 256, (c) => {
    // Yellow shield with a black edge
    const shield = (i: number) => { c.beginPath(); c.roundRect(10 + i, 10 + i, 236 - i * 2, 150, 40); c.fill(); c.beginPath(); c.moveTo(10 + i, 110); c.quadraticCurveTo(14 + i, 226 - i, 128, 246 - i); c.quadraticCurveTo(242 - i, 226 - i, 246 - i, 110); c.fill(); };
    c.fillStyle = COAL; shield(0); c.fillStyle = YELLOW; shield(12);
    c.fillStyle = COAL; c.font = 'italic 800 190px "Barlow Condensed", sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), 122, 130);
  });
}

export interface KartModel {
  root: THREE.Group;
  /** Everything above the wheels: leans and shakes. */
  chassis: THREE.Group;
  driver: THREE.Object3D[];
  /** Where the driver's eyes are, on the chassis. */
  eyes: THREE.Vector3;
  /** How far the body leans in corners, compared with the race kart. */
  sway: number;
  animate(steer: number, roll: number): void;
}

/** A `parked` kart has nobody in it. `model` is an index into MODELS. */
export function buildKart(l: Livery, parked = false, model = 0): KartModel {
  const s = (shared ??= buildShared()), kit = model ? kitFor(model) : null;
  const root = new THREE.Group(), chassis = new THREE.Group();
  // The driver and the steering, which sit higher in the off-road karts.
  const cab = new THREE.Group();
  cab.position.y = kit?.lift ?? 0;
  chassis.add(cab); root.add(chassis);
  const paint = new THREE.MeshPhysicalMaterial({ color: l.body, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.07 });
  const accent = new THREE.MeshPhysicalMaterial({ color: l.accent, roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.1 });
  const shell = new THREE.MeshPhysicalMaterial({ color: l.helmet, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = chassis, shadow = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const stuff = { paint, metal: s.mMetal, plastic: s.mPlastic };
  if (kit) for (const [parts, parent] of [[kit.body, chassis], [kit.under, root]] as const) parts.forEach((p) => add(p.shape, stuff[p.stuff], parent, p.shadow));
  else { add(s.body, paint); add(s.trim, accent); add(s.plastic, s.mPlastic); add(s.metal, s.mMetal, chassis, false); }
  const driver = parked ? [] : [add(s.suit, s.mCloth, cab), add(s.helmet, shell, cab), add(s.visor, s.mVisor, cab, false)];

  const plate = new THREE.MeshStandardMaterial({ map: numberTexture(l.number), roughness: 0.5, transparent: true });
  const quad = new THREE.PlaneGeometry(0.2, 0.2);
  const front = add(quad, plate, chassis, false);
  front.position.set(...(kit?.plate.at ?? [0.668, 0.418, 0] as V3));
  front.rotation.set(0, Math.PI / 2, 0); front.rotateX(kit?.plate.tilt ?? -0.72);
  front.scale.setScalar(kit?.plate.size ?? 1);
  for (const side of [1, -1]) {
    const q = add(s.pods, s.mPods, chassis, false);
    const [px, py, pz] = kit?.sign.at ?? [0.045, 0.235, 0.703];
    q.position.set(px, py, side * pz); q.scale.setScalar(kit?.sign.scale ?? 1);
    if (side < 0) q.rotation.y = Math.PI;
  }

  // The steering wheel's own z axis points along the column, at the driver.
  const steering = new THREE.Group();
  steering.position.set(...STEER_POS);
  steering.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-0.63, 0.775, 0).normalize());
  // Undo the sideways twist so that the wheel's x axis lies across the kart.
  const x = new THREE.Vector3(1, 0, 0).applyQuaternion(steering.quaternion);
  const n = new THREE.Vector3(-0.63, 0.775, 0).normalize();
  const want = new THREE.Vector3(0, 0, -1);
  steering.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(n, Math.atan2(n.dot(x.clone().cross(want)), x.dot(want))));
  const rest = steering.quaternion.clone();
  cab.add(steering);
  add(kit?.hoop ?? s.wheel, kit ? stuff[kit.hoopStuff] : s.mPlastic, steering, false);
  const arms = (parked ? [] : [1, -1]).map((side) => {
    const glove = add(s.glove, s.mGlove, steering, false);
    glove.position.set(-side * 0.135, 0.012, 0.006);
    const fore = add(s.forearm, s.mSleeve, cab);
    fore.position.set(ELBOW[0], ELBOW[1], ELBOW[2] * side);
    return { glove, fore };
  });

  const F = kit?.front ?? { ...FRONT, tyre: s.tyreF, rim: s.rimF, rimStuff: 'metal' as const }, R = kit?.rear ?? { ...REAR, tyre: s.tyreR, rim: s.rimR, rimStuff: 'metal' as const };
  const wheel = ({ x: px, z, r: py, tyre: tg, rim: rg, rimStuff }: typeof F, side: number) => {
    const pz = z * side;
    const hub = new THREE.Group(), spin = new THREE.Group();
    hub.position.set(px, py, pz);
    if (pz < 0) spin.scale.z = -1;
    add(tg, s.mTyre, spin); add(rg, stuff[rimStuff], spin, false);
    hub.add(spin); root.add(hub);
    return { hub, spin };
  };
  const fr = [1, -1].map((d) => wheel(F, d)), rr = [1, -1].map((d) => wheel(R, d));
  const shaft = add(kit?.shaft ?? s.axle, s.mMetal, root, false);
  shaft.position.set(R.x, R.r, 0);

  const hand = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion();
  return {
    root, chassis, driver, eyes: new THREE.Vector3(-0.17, 0.86 + cab.position.y, 0), sway: kit?.sway ?? 1,
    animate(steer, roll) {
      steering.quaternion.copy(rest).multiply(turn.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -steer * 0.75));
      for (const w of fr) { w.hub.rotation.y = -steer * 0.36; w.spin.rotation.z = -roll / F.r; }
      for (const w of rr) w.spin.rotation.z = -roll / R.r;
      shaft.rotation.z = -roll / R.r;
      for (const a of arms) {
        hand.copy(a.glove.position).applyQuaternion(steering.quaternion).add(steering.position).sub(a.fore.position);
        const len = hand.length();
        a.fore.quaternion.setFromUnitVectors(up, hand.normalize());
        a.fore.scale.set(1, len, 1);
      }
    },
  };
}
