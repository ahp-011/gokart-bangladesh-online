import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type V3 = [number, number, number];

/** A closed ring of points: a rounded rectangle whose half sizes are the vectors `u` and `v`. */
export function ring(c: V3, u: V3, v: V3, power = 3, segs = 20): THREE.Vector3[] {
  return Array.from({ length: segs }, (_, i) => {
    const a = (i / segs) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
    const p = Math.sign(cs) * Math.abs(cs) ** (2 / power), q = Math.sign(sn) * Math.abs(sn) ** (2 / power);
    return new THREE.Vector3(c[0] + u[0] * p + v[0] * q, c[1] + u[1] * p + v[1] * q, c[2] + u[2] * p + v[2] * q);
  });
}

/** Stretches a smooth skin over a series of rings and closes both ends. */
export function skin(rings: THREE.Vector3[][]): THREE.BufferGeometry {
  const n = rings[0].length, pos: number[] = [], idx: number[] = [];
  for (const r of rings) for (const p of r) pos.push(p.x, p.y, p.z);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) {
    const a = i * n + j, b = i * n + ((j + 1) % n);
    idx.push(a, a + n, b, b, a + n, b + n);
  }
  for (const [r, flip] of [[0, false], [rings.length - 1, true]] as const) {
    const c = rings[r].reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(n);
    const k = pos.length / 3;
    pos.push(c.x, c.y, c.z);
    for (let j = 0; j < n; j++) {
      const a = r * n + j, b = r * n + ((j + 1) % n);
      if (flip) idx.push(k, b, a); else idx.push(k, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // Rings may run either way round; make sure the skin faces outwards.
  if (volume(g) < 0) { idx.reverse(); g.setIndex(idx); }
  g.computeVertexNormals();
  return g;
}

function volume(g: THREE.BufferGeometry) {
  const p = g.attributes.position, ix = g.index!;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < ix.count; i += 3) {
    a.fromBufferAttribute(p, ix.getX(i)); b.fromBufferAttribute(p, ix.getX(i + 1)); c.fromBufferAttribute(p, ix.getX(i + 2));
    v += a.dot(b.cross(c));
  }
  return v;
}

export function box(w: number, h: number, d: number, at: V3, rot: V3 = [0, 0, 0]) {
  return new THREE.BoxGeometry(w, h, d).applyMatrix4(
    new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at));
}

/** A round bar between two points, optionally tapered, with rounded ends if `round`. */
export function bar(a: V3, b: V3, ra: number, rb = ra, round = false, segs = 12) {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b);
  const dir = q.clone().sub(p), len = dir.length();
  const geos: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(rb, ra, len, segs, 1, round)];
  if (round) {
    geos.push(new THREE.SphereGeometry(ra, segs, 8).translate(0, -len / 2, 0));
    geos.push(new THREE.SphereGeometry(rb, segs, 8).translate(0, len / 2, 0));
  }
  const g = merge(geos);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  return g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
}

export function tube(points: V3[], r: number, closed = false, segs = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', 0.35);
  return new THREE.TubeGeometry(curve, points.length * 7, r, segs, closed);
}

/** Lathe around the z axis (an axle) from [radius, z] pairs. */
export function wheelLathe(profile: [number, number][], segs = 32) {
  return new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), segs).rotateX(Math.PI / 2);
}

export function mirrorZ(g: THREE.BufferGeometry) {
  const m = (g.index ? g.toNonIndexed() : g.clone()).scale(1, 1, -1);
  for (const a of Object.values(m.attributes)) {
    const arr = a.array, k = a.itemSize;
    for (let i = 0; i < a.count; i += 3) for (let j = 0; j < k; j++) {
      const t = arr[(i + 1) * k + j]; arr[(i + 1) * k + j] = arr[(i + 2) * k + j]; arr[(i + 2) * k + j] = t;
    }
  }
  return m;
}

/** Gives every vertex one colour, so differently coloured parts can share a material. */
export function tint(g: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

export function merge(geos: THREE.BufferGeometry[]) {
  const tinted = geos.some((g) => g.attributes.color);
  const flat = geos.map((g) => {
    if (tinted && !g.attributes.color) tint(g, '#ffffff');
    const f = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(f.attributes)) if (!['position', 'normal', 'color'].includes(k)) f.deleteAttribute(k);
    return f;
  });
  return mergeGeometries(flat)!;
}

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
