import * as THREE from 'three';
import { LINE } from '@/sim/line';
import { HALF_WIDTH, TRACK, WALL, at, project, wrapIndex } from '@/sim/track';
import { COAL, YELLOW } from './brand';
import { canvasTexture, merge, tint, box } from './shapes';
import { seeded } from './random';

export const HAZE = new THREE.Color('#b9cbdc');

/** Middle of the venue. Everything beyond `flat` metres of it is open country. */
export const VENUE = { x: 18, z: 0, flat: 270 };

export interface Textures { asphalt: THREE.Texture[]; dirt: THREE.Texture[]; grass: THREE.Texture }

type Paint = (i: number, j: number) => [number, number, number];

/** A strip of ground that follows the track. `profile` lists [offset from centre, height] across it. */
export function ribbon(profile: [number, number][], from: number, count: number, paint?: Paint, uv = 0.22) {
  const w = profile.length, pos: number[] = [], uvs: number[] = [], col: number[] = [], idx: number[] = [];
  for (let i = 0; i <= count; i++) {
    const p = TRACK.points[wrapIndex(from + i)];
    profile.forEach(([o, y], j) => {
      pos.push(p.x - p.tz * o, y, p.z + p.tx * o);
      uvs.push(o * uv, i * TRACK.step * uv);
      if (paint) col.push(...paint(from + i, j));
      if (i < count && j < w - 1) { const a = i * w + j; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (paint) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // The profile runs left to right, so flip the winding to make the strip face up.
  for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Stretches of track where |curvature| exceeds `k`, as [first index, count, side of the inside]. */
export function corners(k: number, pad: number, minimum = 8): [number, number, 1 | -1][] {
  const out: [number, number, 1 | -1][] = [];
  const side = (i: number) => { const c = TRACK.points[wrapIndex(i)].k; return Math.abs(c) > k ? Math.sign(c) : 0; };
  let i = 0;
  while (side(i) !== 0) i++;
  for (const end = i + TRACK.n; i < end;) {
    const s = side(i);
    if (!s) { i++; continue; }
    let n = 0;
    while (side(i + n) === s) n++;
    if (n >= minimum) out.push([i - pad, n + pad * 2, s as 1 | -1]);
    i += n;
  }
  return out;
}

const noise2 = (() => {
  const r = seeded(9), g = Float32Array.from({ length: 4096 }, () => r());
  const v = (x: number, y: number) => g[(x & 63) * 64 + (y & 63)];
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, w = y - j;
    const a = u * u * (3 - 2 * u), b = w * w * (3 - 2 * w);
    return (v(i, j) * (1 - a) + v(i + 1, j) * a) * (1 - b) + (v(i, j + 1) * (1 - a) + v(i + 1, j + 1) * a) * b;
  };
})();

const mapped = ([map, normalMap, roughnessMap]: THREE.Texture[], extra: THREE.MeshStandardMaterialParameters) =>
  new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, vertexColors: true, ...extra });

function road(t: Textures) {
  const across = Array.from({ length: 25 }, (_, j): [number, number] => [-HALF_WIDTH + (j / 24) * HALF_WIDTH * 2, 0]);
  const g = ribbon(across, 0, TRACK.n, (i, j) => {
    const o = across[j][0], line = LINE[wrapIndex(i)];
    // Rubber laid down along the racing line, dust towards the edges.
    const rubber = Math.exp(-(((o - line) / 1.05) ** 2)) * 0.42;
    const edge = Math.max(0, Math.abs(o) - 3.4) * 0.09;
    const v = 0.98 - rubber + edge + (noise2(i * 0.09, o * 0.35) - 0.5) * 0.22;
    return [v * 3.0, v * 3.3, v * 3.65];
  });
  const m = mapped(t.asphalt, { roughness: 1, normalScale: new THREE.Vector2(0.8, 0.8) });
  return new THREE.Mesh(g, m);
}

/** Worn yellow edge lines, and the white and yellow dashes down the middle. */
function lines() {
  const line = (o: number, w: number, from: number, count: number, color: string) => tint(ribbon([[o - w, 0.006], [o + w, 0.006]], from, count), color);
  const parts = [-1, 1].map((s) => line(s * 4.72, 0.05, 0, TRACK.n, '#c9a23a'));
  for (let i = 8, n = 0; i < TRACK.n - 4; i += 6, n++) parts.push(line(0, 0.055, i, 2, n % 3 === 2 ? YELLOW : '#dedcd4'));
  return new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
}

/** Pale, dusty soil with patches of grass that take over away from the track. */
function soil(t: Textures) {
  const size = 1100, seg = 220;
  const g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2).translate(VENUE.x, -0.05, VENUE.z);
  const p = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(p.count * 3), lawn = new Float32Array(p.count);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    uv.setXY(i, x * 0.24, z * 0.24);
    const n = noise2(x * 0.02 + 40, z * 0.02 + 40), f = noise2(x * 0.09 + 9, z * 0.09 + 9);
    const far = Math.hypot(x - VENUE.x, z - VENUE.z), d = Math.max(0, far - VENUE.flat), off = far > 260 ? 60 : clearance(x, z);
    lawn[i] = Math.min(1, Math.max(0, (off - 12) / 45)) * 0.75 + (f - 0.5) * 0.9 + (n - 0.5) * 0.5 + 0.24;
    c.setScalar(0.86 + n * 0.2 + f * 0.1).multiplyScalar(1 - Math.min(0.45, d / 220)).toArray(col, i * 3);
    p.setY(i, -0.05 + Math.min(1, d / 160) ** 2 * (1 + 6 * noise2(x * 0.008 + 5, z * 0.008 + 5)));
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('lawn', new THREE.BufferAttribute(lawn, 1));
  g.computeVertexNormals();
  const m = mapped(t.dirt, { roughness: 1, envMapIntensity: 0.6, normalScale: new THREE.Vector2(0.9, 0.9) });
  m.onBeforeCompile = (s) => {
    s.uniforms.turfMap = { value: t.grass };
    s.vertexShader = `attribute float lawn; varying float vLawn;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLawn = lawn;')}`;
    s.fragmentShader = `uniform sampler2D turfMap; varying float vLawn;\n${s.fragmentShader.replace('#include <map_fragment>', `
      vec3 dust = texture2D(map, vMapUv).rgb, turf = texture2D(turfMap, vMapUv * 0.9).rgb;
      float blades = smoothstep(0.42, 0.62, vLawn + (turf.g - 0.25) * 0.55);
      diffuseColor.rgb *= mix(dust * vec3(2.75, 2.55, 2.45), turf * vec3(0.55, 0.98, 0.42), blades);`)}`;
  };
  return new THREE.Mesh(g, m);
}

/** Concrete under the kart shelter and the clubhouse. */
function apron(t: Textures) {
  const area = (x0: number, x1: number, z0: number, z1: number) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, -0.02, (z0 + z1) / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) g.attributes.uv.setXY(i, p.getX(i) * 0.2, p.getZ(i) * 0.2);
    return tint(g, '#ffffff');
  };
  const m = mapped(t.asphalt, { roughness: 1 });
  m.color.setRGB(6.2, 6.6, 6.9);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(area(-31, -3, 9.5, 21), m), new THREE.Mesh(area(1, 42, 0.4, 13), m));
  return group;
}

function markings() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, map: canvasTexture(256, 64, (c) => {
    c.fillStyle = YELLOW; c.fillRect(0, 0, 256, 64); c.fillStyle = COAL;
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) if ((x + y) % 2) c.fillRect(x * 16, y * 16, 16, 16);
  }) });
  const group = new THREE.Group();
  const p = at(0), angle = Math.atan2(p.tz, p.tx);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(HALF_WIDTH * 2, 1.4).rotateX(-Math.PI / 2), m);
  line.position.set(p.x, 0.012, p.z);
  line.rotation.y = -angle + Math.PI / 2;
  group.add(line);
  const white = new THREE.MeshStandardMaterial({ color: '#e6e5df', roughness: 0.75 });
  const slot = merge([box(0.09, 0.004, 1.7, [1.3, 0, 0]), box(0.7, 0.004, 0.09, [0.95, 0, 0.85]), box(0.7, 0.004, 0.09, [0.95, 0, -0.85])]);
  for (let i = 0; i < 6; i++) {
    const q = at(TRACK.length - 5 - i * 4.5, i % 2 ? 2 : -2);
    const s = new THREE.Mesh(slot, white);
    s.position.set(q.x, 0.01, q.z);
    s.rotation.y = -Math.atan2(q.tz, q.tx);
    group.add(s);
  }
  return group;
}

/** Lights both faces of a leaf or blade alike, instead of leaving the back black. */
export function foliage<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  return m;
}

/** Tufts of grass behind the tyre walls, in chunks so that those out of sight are skipped. */
function tufts() {
  const r = seeded(4), group = new THREE.Group();
  group.name = 'tufts';
  const pos: number[] = [], col: number[] = [];
  for (let b = 0; b < 7; b++) {
    const a = r() * 6.28, d = r() * 0.13, h = 0.07 + r() * 0.1, w = 0.012, lean = (r() - 0.5) * 0.12;
    const x = Math.cos(a) * d, z = Math.sin(a) * d, dx = Math.cos(a * 3) * w, dz = Math.sin(a * 3) * w;
    pos.push(x - dx, -0.05, z - dz, x + dx, -0.05, z + dz, x + lean, h, z + lean * 0.6);
    col.push(0.35, 0.42, 0.2, 0.35, 0.42, 0.2, 0.95, 1, 0.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const m = foliage(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.5 }));
  const chunks = 24, each = 420, o = new THREE.Object3D(), c = new THREE.Color();
  for (let k = 0; k < chunks; k++) {
    const mesh = new THREE.InstancedMesh(g, m, each);
    for (let i = 0; i < each; i++) {
      const s = ((k + r()) / chunks) * TRACK.length, side = r() < 0.5 ? -1 : 1;
      const q = at(s, side * (WALL + 0.8 + r() ** 1.6 * 3.4));
      o.position.set(q.x, 0, q.z);
      o.rotation.y = r() * 6.28;
      o.scale.setScalar(clearance(q.x, q.z) < WALL + 0.7 ? 0 : 0.8 + r() * 1.2);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.setHSL(0.22 + r() * 0.05, 0.55, 0.2 + r() * 0.12));
    }
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

export function buildGround(t: Textures) {
  for (const x of [...t.asphalt, ...t.dirt, t.grass]) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 4; }
  // The colour needs the sharpest far view; the bumps and the shine do not.
  t.asphalt[0].anisotropy = t.dirt[0].anisotropy = 8;
  t.asphalt[0].colorSpace = t.dirt[0].colorSpace = t.grass.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group();
  const earth = soil(t), slabs = apron(t), tar = road(t);
  // The ground fills half the picture and lies behind everything else, so draw it late: only what stays in view is shaded.
  earth.renderOrder = 2; tar.renderOrder = 1; slabs.children.forEach((o) => { o.renderOrder = 1; });
  group.add(earth, slabs, tar, lines(), markings(), tufts());
  group.traverse((o) => { o.receiveShadow = true; });
  return group;
}

/** Distance from the centreline to any point, for keeping scenery off the track. */
export const clearance = (x: number, z: number) => {
  const p = TRACK.points[project(x, z, -1).index];
  return Math.hypot(p.x - x, p.z - z);
};
