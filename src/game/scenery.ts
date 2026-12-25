import * as THREE from 'three';
import { LIVERIES } from '@/sim/liveries';
import { SCALE, TRACK, WALL, at } from '@/sim/track';
import { COAL, YELLOW, wordmark } from './brand';
import { VENUE, clearance, corners, foliage } from './ground';
import { buildKart } from './kartModel';
import { bar, box, canvasTexture, merge, ring, skin, tint, wheelLathe, type V3 } from './shapes';
import { seeded } from './random';

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
const shadowed = <T extends THREE.Object3D>(o: T) => { o.traverse((m) => { m.castShadow = m.receiveShadow = true; }); return o; };
const HEAD = 'italic 800 100px "Barlow Condensed", sans-serif';
const font = (px: number) => HEAD.replace('100px', `${px}px`);

/** Makes lettering read the right way round from behind as well. */
function readable<T extends THREE.Material>(m: T): T {
  m.side = THREE.DoubleSide;
  m.onBeforeCompile = (s) => {
    for (const [chunk, uv] of [['map_fragment', 'vMapUv'], ['emissivemap_fragment', 'vEmissiveMapUv']] as const) {
      s.fragmentShader = s.fragmentShader.replace(`#include <${chunk}>`, THREE.ShaderChunk[chunk].replaceAll(uv, `vec2(gl_FrontFacing ? ${uv}.x : 1.0 - ${uv}.x, ${uv}.y)`));
    }
  };
  return m;
}

/** Three tyres on top of each other, standing on y = 0. */
export function tyreStack(r = 0.3, segs = 14) {
  const p: [number, number][] = [];
  const h = 0.2;
  for (let i = 0; i < 3; i++) p.push([r * 0.62, i * h + 0.01], [r * 0.9, i * h + 0.005], [r, i * h + 0.05], [r, i * h + 0.15], [r * 0.9, i * h + 0.195]);
  p.push([r * 0.6, 3 * h - 0.005], [r * 0.5, 3 * h - 0.06], [r * 0.5, 0.3]);
  return wheelLathe(p, segs).rotateX(-Math.PI / 2);
}

/** Two tyres, painted outside and dark inside. `detail` 0 is the closest view. */
function pair(detail: number) {
  const r = 0.315, h = 0.21, segs = [18, 10, 7][detail], up = (p: [number, number][]) => wheelLathe(p, segs).rotateX(-Math.PI / 2);
  const parts: THREE.BufferGeometry[] = [];
  if (detail === 2) parts.push(tint(up([[r, 0], [r, h * 2], [r * 0.62, h * 2]]), '#ffffff'));
  else for (const y of [0, h]) {
    parts.push(tint(up(detail ? [[r * 0.9, y + 0.005], [r, y + 0.05], [r, y + 0.16], [r * 0.9, y + 0.205], [r * 0.64, y + 0.195]]
      : [[r * 0.64, y + 0.012], [r * 0.86, y], [r * 0.97, y + 0.03], [r, y + 0.07], [r, y + 0.14], [r * 0.97, y + 0.18], [r * 0.86, y + 0.21], [r * 0.64, y + 0.195]]), '#ffffff'));
    if (!detail) for (const q of [0.082, 0.128]) parts.push(tint(up([[r * 1.002, y + q - 0.006], [r * 1.002, y + q + 0.006]]), '#8d8d8d')); // tread grooves
  }
  parts.push(tint(up([[r * 0.64, h * 2 - 0.015], [r * 0.6, h * 1.5], [0.0001, h * 1.2]]), '#161616'));
  return merge(parts);
}

/** Yellow and black tyre walls down both sides of the whole lap, in stretches that simplify with distance. */
function tyreWalls() {
  const group = new THREE.Group(), r = seeded(7), lods: THREE.LOD[] = [];
  const shapes = [pair(0), pair(1), pair(2)], rubber = std({ roughness: 0.72, vertexColors: true });
  const m = new THREE.Matrix4(), c = new THREE.Color();
  for (const side of [1, -1]) {
    const tyres: { x: number; z: number; yellow: boolean }[] = [];
    for (let s = 0, i = 0; s < TRACK.length - 0.4; i++) {
      const lat = side * (WALL + 0.32), q = at(s, lat);
      tyres.push({ x: q.x, z: q.z, yellow: (i % 2 === 0) !== r() < 0.1 });
      s += 0.68 / Math.max(0.15, 1 - q.k * lat);
    }
    for (let from = 0; from < tyres.length; from += 36) {
      const part = tyres.slice(from, from + 36), mid = part[Math.floor(part.length / 2)], lod = new THREE.LOD();
      // Switched by hand in `update`: the ambient occlusion pass hides objects, and automatic switching would show them again.
      lod.autoUpdate = false;
      const look = part.map((t) => ({ turn: r() * 6, dx: (r() - 0.5) * 0.05, dz: (r() - 0.5) * 0.05, shade: 0.82 + r() * 0.2, t }));
      shapes.forEach((shape, d) => {
        const mesh = new THREE.InstancedMesh(shape, rubber, part.length);
        look.forEach(({ turn, dx, dz, shade, t }, i) => {
          mesh.setMatrixAt(i, m.makeRotationY(turn).setPosition(t.x - mid.x + dx, -0.04, t.z - mid.z + dz));
          mesh.setColorAt(i, t.yellow ? c.set('#f7bb05').multiplyScalar(shade) : c.set('#2b2c2e').multiplyScalar(shade));
        });
        mesh.computeBoundingSphere();
        mesh.castShadow = d < 2; mesh.receiveShadow = true; mesh.visible = d === 2;
        lod.addLevel(mesh, [0, 22, 60][d]);
      });
      lod.position.set(mid.x, 0, mid.z);
      group.add(lod); lods.push(lod);
    }
  }
  return { group, update: (eye: THREE.Camera) => lods.forEach((l) => l.update(eye)) };
}

/** Yellow and white shards on black, after the mural on the venue's containers. */
function mural(c: CanvasRenderingContext2D, w: number, h: number, words: string) {
  const shape = (color: string, points: [number, number][]) => {
    c.fillStyle = color; c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x * w, y * h) : c.moveTo(x * w, y * h)));
    c.fill();
  };
  c.fillStyle = '#17181b'; c.fillRect(0, 0, w, h);
  shape(YELLOW, [[0.33, 0.52], [0.6, 0], [1, 0], [1, 0.1], [0.72, 0.3], [0.86, 0.33], [0.62, 0.5], [0.72, 0.54], [0.2, 0.79], [0.42, 0.6]]);
  shape('#ecebe5', [[0.4, 0.72], [0.7, 0.55], [0.64, 0.6], [1, 0.3], [1, 0.42], [0.78, 0.6], [0.88, 0.6]]);
  shape(YELLOW, [[0.3, 0.8], [0.66, 0.74], [1, 0.52], [1, 0.8], [0.76, 0.78], [0.86, 0.9], [0.56, 0.88], [0.62, 0.94]]);
  shape('#ecebe5', [[0.24, 0.86], [0.5, 0.95], [0.72, 0.95], [1, 0.88], [1, 1], [0.36, 1]]);
  shape('#ecebe5', [[0.44, 0.34], [0.64, 0.05], [0.66, 0.05], [0.52, 0.28]]);
  c.fillStyle = YELLOW; c.font = font(h * 0.25); c.textAlign = 'left'; c.textBaseline = 'middle';
  c.fillText(words, w * 0.035, h * 0.19);
}

/** White container side with a chequered skirt and numbered yellow doorways. */
function numbered(c: CanvasRenderingContext2D, w: number, h: number) {
  c.fillStyle = '#dfe0dd'; c.fillRect(0, 0, w, h);
  const q = h / 11;
  for (let x = 0; x < w / q; x++) for (let y = 7; y < 11; y++) { c.fillStyle = (x + y) % 2 ? COAL : YELLOW; c.fillRect(x * q, y * q, q + 1, q + 1); }
  for (let i = 0; i < 5; i++) {
    const x = w * (0.045 + i * 0.194), d = w * 0.115;
    c.fillStyle = '#1c1f22'; c.fillRect(x, h * 0.16, d, h * 0.84);
    c.fillStyle = '#e3ae05'; c.fillRect(x + d * 0.28, h * 0.16, d * 0.72, h * 0.84);
    c.fillStyle = COAL; c.font = font(h * 0.42).replace('italic ', ''); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(i + 1), x + d * 0.64, h * 0.5);
  }
}

/** Corrugated steel sheet facing +z, with texture coordinates across the whole sheet. */
function corrugated(w: number, h: number) {
  const pitch = 0.28, n = Math.round(w / pitch), xs: [number, number][] = [];
  for (let i = 0; i < n; i++) for (const [f, d] of [[0, 0], [0.32, 0], [0.5, -0.04], [0.82, -0.04]]) xs.push([-w / 2 + ((i + f) * w) / n, d]);
  xs.push([w / 2, 0]);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  xs.forEach(([x, z], i) => {
    pos.push(x, 0, z, x, h, z); uv.push(x / w + 0.5, 0, x / w + 0.5, 1);
    if (i) { const a = i * 2 - 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  let g: THREE.BufferGeometry = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g = g.toNonIndexed(); g.computeVertexNormals();
  return g;
}

const BOX = { w: 2.44, h: 2.6 };
/** A shipping container standing on y = 0 with its long sides facing +z and -z. */
function container(len: number, side: THREE.Texture | string, frame: string) {
  const group = new THREE.Group(), hw = BOX.w / 2, sheet = corrugated(len - 0.24, BOX.h - 0.24).translate(0, 0.12, hw - 0.03);
  const skinM = typeof side === 'string' ? std({ color: side, roughness: 0.6, metalness: 0.2 }) : std({ map: side, roughness: 0.6, metalness: 0.1 });
  group.add(new THREE.Mesh(sheet, skinM), new THREE.Mesh(sheet.clone().rotateY(Math.PI), skinM));
  const parts: THREE.BufferGeometry[] = [box(len - 0.1, 0.05, BOX.w - 0.1, [0, BOX.h - 0.05, 0]), box(len - 0.1, 0.05, BOX.w - 0.1, [0, 0.03, 0])];
  for (const x of [-1, 1]) {
    const end = corrugated(BOX.w - 0.24, BOX.h - 0.24);
    parts.push(end.translate(0, 0.12, len / 2 - 0.04).rotateY((x * Math.PI) / 2));
    for (const z of [-1, 1]) parts.push(box(0.13, BOX.h, 0.13, [x * (len / 2 - 0.065), BOX.h / 2, z * (hw - 0.065)]));
    for (const y of [0.065, BOX.h - 0.065]) parts.push(box(0.13, 0.13, BOX.w, [x * (len / 2 - 0.065), y, 0]));
  }
  for (const z of [-1, 1]) for (const y of [0.065, BOX.h - 0.065]) parts.push(box(len, 0.13, 0.13, [0, y, z * (hw - 0.065)]));
  group.add(new THREE.Mesh(merge(parts), std({ color: frame, roughness: 0.55, metalness: 0.3 })));
  return group;
}

const put = (o: THREE.Object3D, x: number, y: number, z: number, turn = 0) => { o.position.set(x, y, z); o.rotation.y = turn; return o; };

/** Steel handrail through a list of points on the deck. */
const rail = (points: V3[]) => points.slice(1).flatMap((b, i) => {
  const a = points[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.5)), out: THREE.BufferGeometry[] = [];
  for (const h of [0.3, 0.55, 0.8, 1.06]) out.push(bar([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], h > 1 ? 0.03 : 0.017, undefined, false, 6));
  for (let k = 0; k <= n; k++) { const f = k / n, p = a.map((v, j) => v + (b[j] - v) * f); out.push(bar([p[0], p[1], p[2]], [p[0], p[1] + 1.06, p[2]], 0.026, undefined, false, 6)); }
  return out;
});

/** Black sign with the wordmark lit up in yellow. */
function litSign(w: number) {
  const h = w * 0.27, group = new THREE.Group();
  const draw = (back: string, ink: string) => canvasTexture(1024, 276, (c) => {
    c.fillStyle = back; c.fillRect(0, 0, 1024, 276); c.fillStyle = ink; wordmark(c, 66, 45, 880);
  });
  const face = std({ map: draw('#1b1c1f', '#ffd83a'), emissiveMap: draw('#000000', '#ffb800'), emissive: '#ffffff', emissiveIntensity: 1.5, roughness: 0.7 });
  const dark = std({ color: '#1b1c1f', roughness: 0.7 });
  group.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.22), [dark, dark, dark, dark, face, face]));
  return group;
}

const DECK = 3.72;

/** Black containers below, a railed deck with yellow and white units above, and a bridge across the track. */
function clubhouse() {
  const group = new THREE.Group(), steel: THREE.BufferGeometry[] = [], bricks: THREE.BufferGeometry[] = [], misc: THREE.BufferGeometry[] = [];
  const art = (words: string) => canvasTexture(2048, 420, (c) => mural(c, 2048, 420, words));
  const throttle = art('FULL THROTTLE'), gear = art('GEAR UP');
  for (const [x, z, t] of [[9.2, 2.05, gear], [21.8, 2.05, throttle], [9.2, 5.2, throttle], [21.8, 5.2, gear]] as const) {
    group.add(put(container(12.19, t, '#1c1d20'), x, 1, z, Math.PI));
    bricks.push(box(12.1, 1.05, 2.4, [x, 0.5, z]));
  }
  // Deck, its beams and columns, and the way down
  misc.push(tint(box(39.6, 0.12, 8.4, [21.6, DECK - 0.06, 4.4]), '#8f9395'));
  misc.push(tint(box(4.8, 0.12, 20.4, [38.9, DECK - 0.06, -9.9]), '#8f9395'));
  for (const x of [36.6, 41.2]) steel.push(box(0.16, 0.3, 28.6, [x, DECK - 0.27, -5.8]));
  for (const x of [36.6, 41.2]) for (const z of [-19.6, -17.6, -0.9, 8.2]) steel.push(box(0.2, DECK - 0.3, 0.2, [x, (DECK - 0.3) / 2, z]));
  for (const z of [0.4, 8.2]) { steel.push(box(39.6, 0.24, 0.14, [21.6, DECK - 0.24, z])); steel.push(box(0.2, DECK - 0.3, 0.2, [31.6, (DECK - 0.3) / 2, z])); }
  const y = DECK;
  steel.push(...rail([[1.9, y, 0.3], [36.5, y, 0.3]]), ...rail([[36.5, y, 0.3], [36.5, y, -20]]), ...rail([[36.5, y, -20], [41.3, y, -20], [41.3, y, 8.5], [1.9, y, 8.5], [1.9, y, 3.2]]));
  const steps = 18, run = 5.6;
  for (let i = 0; i < steps; i++) misc.push(tint(box(run / steps, 0.05, 1.5, [1.8 - ((i + 0.5) * run) / steps, DECK - ((i + 1) * DECK) / (steps + 1), 1.15]), '#7d8184'));
  for (const z of [0.35, 1.95]) { steel.push(...rail([[1.8, DECK, z], [1.8 - run, 0.1, z]]), bar([1.8, DECK - 0.15, z], [1.8 - run, 0, z], 0.09, 0.09, false, 6)); }

  // Upstairs: two yellow units side by side under a red gable, and the long white one with numbers
  for (const x of [6.2, 8.68]) {
    const unit = container(6.06, '#eab308', '#eab308');
    group.add(put(unit, x, DECK, 5.2, Math.PI / 2));
    misc.push(tint(box(1.9, 1.75, 0.05, [x, DECK + 1.35, 2.15]), '#20282e'), tint(box(1.9, 0.06, 0.09, [x, DECK + 0.95, 2.12]), '#c8ccce'));
  }
  const gable = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-2.5, 0), new THREE.Vector2(2.5, 0), new THREE.Vector2(0, 1.9)]), { depth: 6, bevelEnabled: false });
  misc.push(tint(gable.translate(7.44, DECK + BOX.h, 2.2), '#a5161d'));
  for (const s of [-1, 1]) misc.push(tint(box(4.15, 0.05, 7.4, [7.44 + s * 1.62, DECK + BOX.h + 0.86, 5.1], [0, 0, -s * 0.65]), '#c5c9cb'));
  const doors = canvasTexture(2048, 440, (c) => numbered(c, 2048, 440));
  group.add(put(container(12.19, doors, '#d7d8d5'), 21, DECK, 6.4, Math.PI));
  group.add(put(container(12.19, doors, '#d7d8d5'), 39.75, DECK, -9.6, -Math.PI / 2));
  // The lit sign stands on the bridge and faces the grid; the other side faces karts coming back
  for (const z of [-13.8, -9.6, -5.4]) steel.push(bar([39.75, DECK + BOX.h, z], [39.75, DECK + BOX.h + 0.5, z], 0.05, undefined, false, 6));
  group.add(put(litSign(10), 39.75, DECK + BOX.h + 1.75, -9.6, -Math.PI / 2));
  // Floodlights
  for (const [x, z] of [[6.9, 2.05], [7.9, 2.05]]) misc.push(tint(box(0.42, 0.34, 0.12, [x, DECK + BOX.h + 0.75, z], [0.3, 0, 0]), '#e9ecee'));

  const brick = canvasTexture(512, 128, (c) => {
    const r = seeded(3);
    c.fillStyle = '#a39a8c'; c.fillRect(0, 0, 512, 128);
    for (let j = 0; j < 8; j++) for (let i = -1; i < 16; i++) { c.fillStyle = `hsl(${12 + r() * 12} ${30 + r() * 18}% ${30 + r() * 16}%)`; c.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 1, 29, 13); }
  });
  brick.wrapS = brick.wrapT = THREE.RepeatWrapping;
  for (const b of bricks) { const uv = b.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 6); group.add(new THREE.Mesh(b, std({ map: brick, roughness: 0.95 }))); }
  group.add(new THREE.Mesh(merge(steel), std({ color: '#8d9397', roughness: 0.45, metalness: 0.55 })), new THREE.Mesh(merge(misc), std({ vertexColors: true, roughness: 0.75 })));
  // Red store containers behind
  group.add(put(container(12.19, '#8f151b', '#7c1217'), -36, 0, 27, 0.12), put(container(12.19, '#8f151b', '#7c1217'), -23, 0, 26.2, 0.02));
  return shadowed(group);
}

/** Open steel shelter where the hire karts wait. */
function shelter() {
  const group = new THREE.Group(), steel: THREE.BufferGeometry[] = [], z0 = 10.5, z1 = 20, x0 = -30, x1 = -4;
  for (let x = x0; x <= x1 + 0.1; x += 6.5) {
    for (const z of [z0, z1]) steel.push(box(0.16, z === z0 ? 3.6 : 3, 0.16, [x, z === z0 ? 1.8 : 1.5, z]));
    steel.push(bar([x, 3.6, z0 - 0.8], [x, 2.95, z1 + 0.6], 0.07, undefined, false, 6));
  }
  for (const [z, y] of [[z0, 3.55], [z1, 3]]) steel.push(box(x1 - x0 + 0.6, 0.18, 0.12, [(x0 + x1) / 2, y, z]));
  group.add(new THREE.Mesh(merge(steel), std({ color: '#5c6b62', roughness: 0.5, metalness: 0.4 })));
  const roof = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 1.4, 0.07, z1 - z0 + 1.8), std({ color: '#b9bfc0', roughness: 0.5, metalness: 0.4 }));
  roof.position.set((x0 + x1) / 2, 3.38, (z0 + z1) / 2); roof.rotation.x = 0.0684;
  group.add(roof);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(9, 0.8, 0.06), std({ roughness: 0.6, map: canvasTexture(1024, 91, (c) => {
    c.fillStyle = YELLOW; c.fillRect(0, 0, 1024, 91); c.fillStyle = COAL; wordmark(c, 30, 12, 316);
    c.font = font(74); c.textBaseline = 'middle'; c.textAlign = 'right'; c.fillText('GEAR UP HERE', 990, 50);
  }) }));
  sign.position.set((x0 + x1) / 2, 3.25, z0 - 0.75); sign.rotation.y = Math.PI;
  group.add(sign);
  shadowed(group);
  [[-27, 1], [-22.4, 4], [-17.6, 2], [-12.8, 3], [-8, 5]].forEach(([x, l], i) => {
    const k = buildKart(LIVERIES[l], true);
    k.animate(i % 2 ? 0.4 : -0.2, 0);
    k.root.traverse((m) => { m.castShadow = false; }); // the roof shades them
    group.add(put(k.root, x, 0, 14 + (i % 2) * 0.7, Math.PI / 2 + 0.25));
  });
  return group;
}

/** Yellow gantry with the wordmark, START and FINISH in lit letters, and five start lights. */
function gantry() {
  const group = new THREE.Group(), p = at(1.5);
  group.position.set(p.x, 0, p.z);
  group.rotation.y = -Math.atan2(p.tz, p.tx);
  const half = WALL + 1.1, h = 5.3, parts: THREE.BufferGeometry[] = [];
  const truss = (a: V3, b: V3) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B), n = Math.round(len / 0.6);
    const vertical = Math.abs(a[1] - b[1]) > 1, w = 0.17;
    const corner = (t: number, u: number, v: number): V3 => {
      const q = A.clone().lerp(B, t);
      return vertical ? [q.x + u * w, q.y, q.z + v * w] : [q.x + u * w, q.y + v * w, q.z];
    };
    for (const u of [-1, 1]) for (const v of [-1, 1]) parts.push(bar(corner(0, u, v), corner(1, u, v), 0.028, 0.028, false, 6));
    for (let i = 0; i < n; i++) for (const u of [-1, 1]) {
      const s = i % 2 ? 1 : -1;
      parts.push(bar(corner(i / n, u, -s), corner((i + 1) / n, u, s), 0.014, 0.014, false, 5), bar(corner(i / n, -s, u), corner((i + 1) / n, s, u), 0.014, 0.014, false, 5));
    }
  };
  truss([0, 0, -half], [0, h + 0.17, -half]); truss([0, 0, half], [0, h + 0.17, half]); truss([0, h, -half], [0, h, half]);
  for (const s of [-1, 1]) parts.push(box(1, 0.12, 1, [0, 0.03, s * half]));
  group.add(new THREE.Mesh(merge(parts), std({ color: '#26282b', metalness: 0.5, roughness: 0.45 })));
  const W = half * 2 - 0.6;
  const print = canvasTexture(2048, 190, (c) => {
    c.fillStyle = YELLOW; c.fillRect(0, 0, 2048, 190); c.fillStyle = COAL;
    for (let x = 0; x < 46; x++) for (let y = 0; y < 4; y++) if ((x + y) % 2 && (x < 12 || x > 33)) c.fillRect(x * 44.5, y * 47.5, 44.5, 47.5);
    wordmark(c, 648, 15, 752);
  });
  // The banner faces away from the sun, so it is lit from inside.
  const lit = std({ map: print, emissiveMap: print, emissive: '#ffffff', emissiveIntensity: 0.5, roughness: 0.6 }), dark = std({ color: COAL });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.3, W), [lit, lit, dark, dark, dark, dark]);
  banner.position.set(-0.24, h + 0.1, 0);
  group.add(banner);
  const letters = (words: string, z: number) => {
    const map = canvasTexture(1024, 200, (c) => {
      c.font = font(190).replace('italic ', ''); c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillStyle = '#ffffff';
      [...words].forEach((l, i) => c.fillText(l, ((i + 0.5) / words.length) * 1024, 108));
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.35), readable(std({ color: '#ffe9b0', map, emissiveMap: map, emissive: '#ffa42e', emissiveIntensity: 1.7, alphaTest: 0.4 })));
    m.position.set(-0.2, h + 1.5, z); m.rotation.y = -Math.PI / 2;
    return m;
  };
  group.add(letters('START', -3.4), letters('FINISH', 3.4));
  const lamps: THREE.MeshStandardMaterial[] = [];
  const casing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 2.9), std({ color: '#101113', roughness: 0.6 }));
  casing.position.set(-0.24, h - 0.85, 0);
  group.add(casing);
  for (let i = 0; i < 5; i++) {
    const m = std({ color: '#1c0b0b', emissive: '#ff1a10', emissiveIntensity: 0, roughness: 0.4 });
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 24).rotateZ(Math.PI / 2), m);
    l.position.set(-0.33, h - 0.85, (i - 2) * 0.54);
    lamps.push(m); group.add(l);
  }
  return { group: shadowed(group), lamps };
}

/** Banners behind the tyre walls, chevrons on the outside of corners. */
function signs() {
  const group = new THREE.Group(), posts: THREE.BufferGeometry[] = [], rows = 3;
  const map = canvasTexture(1024, 256 * rows, (c) => {
    c.fillStyle = YELLOW; c.fillRect(0, 0, 1024, 256); c.fillStyle = COAL; wordmark(c, 92, 36, 840);
    c.fillStyle = COAL; c.fillRect(0, 256, 1024, 256); c.fillStyle = YELLOW; wordmark(c, 92, 292, 840);
    c.save(); c.translate(0, 512); c.beginPath(); c.rect(0, 0, 1024, 256); c.clip(); mural(c, 1024, 256, 'FULL THROTTLE'); c.restore();
  });
  const panel = (g: THREE.PlaneGeometry, s: number, lat: number, y: number, turn: number) => {
    const p = at(s, lat);
    g.rotateY(turn).translate(p.x, y, p.z);
    for (const d of [-1, 1]) { const a = turn, w = g.parameters.width * 0.42 * d; posts.push(bar([p.x + Math.cos(a) * w, 0, p.z - Math.sin(a) * w], [p.x + Math.cos(a) * w, y, p.z - Math.sin(a) * w], 0.03, undefined, false, 6)); }
    return g.toNonIndexed();
  };
  const boards: THREE.BufferGeometry[] = [];
  const row = (from: number, to: number, side: number) => {
    for (let s = from, i = 0; s < to; s += 4.4, i++) {
      const p = at(s, side * (WALL + 1.05)), g = new THREE.PlaneGeometry(4, 1), k = i % rows;
      if (clearance(p.x, p.z) < WALL + 0.9) continue;
      for (let v = 0; v < 4; v++) g.attributes.uv.setY(v, 1 - (k + (v < 2 ? 0 : 1)) / rows);
      boards.push(panel(g, s, side * (WALL + 1.05), 1.12, Math.atan2(p.tx, p.tz) + (side > 0 ? Math.PI / 2 : -Math.PI / 2)));
    }
  };
  row(975, 1012, -1); row(6, 50, -1); row(425, 560, 1); row(90, 150, 1); row(860, 905, 1);
  group.add(new THREE.Mesh(joined(boards), readable(std({ map, roughness: 0.55 }))));

  const arrow = canvasTexture(512, 192, (c) => {
    c.fillStyle = YELLOW; c.beginPath(); c.moveTo(4, 4); c.lineTo(400, 4); c.lineTo(508, 96); c.lineTo(400, 188); c.lineTo(4, 188); c.lineTo(112, 96); c.fill();
    c.strokeStyle = '#1b1c1f'; c.lineWidth = 20;
    for (const x of [90, 190, 290]) { c.beginPath(); c.moveTo(x, 4); c.lineTo(x + 108, 96); c.lineTo(x, 188); c.stroke(); }
  });
  const chevrons: THREE.BufferGeometry[] = [];
  for (const [from, count, inside] of corners(1 / 45, 2)) for (const f of [0.25, 0.5, 0.75]) {
    const s = (from + count * f) * TRACK.step, lat = -inside * (WALL + 1.25), p = at(s, lat);
    if (clearance(p.x, p.z) < WALL + 1) continue;
    // Turned towards the karts arriving at the corner
    const nx = p.tz * lat * 0.1 - p.tx * 0.75, nz = -p.tx * lat * 0.1 - p.tz * 0.75;
    const g = new THREE.PlaneGeometry(2.1, 0.79);
    if (inside < 0) for (let v = 0; v < 4; v++) g.attributes.uv.setX(v, 1 - g.attributes.uv.getX(v));
    chevrons.push(panel(g, s, lat, 1.35, Math.atan2(nx, nz)));
  }
  group.add(new THREE.Mesh(joined(chevrons), std({ map: arrow, roughness: 0.55, side: THREE.DoubleSide, alphaTest: 0.5 })));
  group.add(new THREE.Mesh(merge(posts), std({ color: '#7f8689', roughness: 0.5, metalness: 0.5 })));
  return shadowed(group);
}

/** Joins textured geometries; `merge` drops texture coordinates. */
function joined(geos: THREE.BufferGeometry[]) {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) {
    const size = geos[0].attributes[k].itemSize, arr = new Float32Array(geos.reduce((n, x) => n + x.attributes[k].count, 0) * size);
    let o = 0;
    for (const x of geos) { arr.set(x.attributes[k].array, o); o += x.attributes[k].array.length; }
    g.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  return g;
}

/** Green wire fence along the venue's boundary, with round yellow signs. Corners from OpenStreetMap way 1122534098. */
function fence() {
  const group = new THREE.Group(), posts: THREE.BufferGeometry[] = [], wire: THREE.BufferGeometry[] = [], discs: THREE.BufferGeometry[] = [], H = 3;
  const edge = [[-107.6, -4.8], [-98, 39.7], [120.8, 4.8], [116.6, -33.9]].map(([x, z]) => [x * SCALE, z * SCALE]);
  edge.forEach(([x, z], i) => {
    const [x2, z2] = edge[(i + 1) % 4], len = Math.hypot(x2 - x, z2 - z), turn = -Math.atan2(z2 - z, x2 - x), n = Math.round(len / 3.2);
    const on = (f: number, y: number): V3 => [x + (x2 - x) * f, y, z + (z2 - z) * f];
    for (let k = 0; k < n; k++) posts.push(bar(on(k / n, 0), on(k / n, H), 0.045, undefined, false, 6));
    for (const y of [0.1, 1.5, H]) posts.push(bar(on(0, y), on(1, y), 0.028, undefined, false, 5));
    const g = new THREE.PlaneGeometry(len, H);
    for (let v = 0; v < 4; v++) g.attributes.uv.setXY(v, g.attributes.uv.getX(v) * len * 1.4, g.attributes.uv.getY(v) * H * 1.4);
    const [mx, , mz] = on(0.5, 0);
    wire.push(g.rotateY(turn).translate(mx, H / 2, mz).toNonIndexed());
    for (let k = 4; k < n - 2; k += 8) {
      const [a, , b] = on((k + 0.5) / n, 0), nx = VENUE.x - a, nz = VENUE.z - b;
      const face = turn + (Math.sin(turn) * nx + Math.cos(turn) * nz > 0 ? 0 : Math.PI);
      discs.push(new THREE.CircleGeometry(0.62, 28).rotateY(face).translate(a + Math.sin(face) * 0.06, 2.1, b + Math.cos(face) * 0.06).toNonIndexed());
    }
  });
  const mesh = canvasTexture(128, 128, (c) => { c.strokeStyle = '#2f6b4c'; c.lineWidth = 5; for (const o of [-64, 0, 64, 128]) { c.beginPath(); c.moveTo(o - 64, 0); c.lineTo(o + 64, 128); c.moveTo(o + 64, 0); c.lineTo(o - 64, 128); c.stroke(); } });
  mesh.wrapS = mesh.wrapT = THREE.RepeatWrapping;
  group.add(new THREE.Mesh(merge(posts), std({ color: '#1f6b47', roughness: 0.55, metalness: 0.2 })));
  group.add(new THREE.Mesh(joined(discs), std({ roughness: 0.6, map: canvasTexture(256, 256, (c) => { c.fillStyle = YELLOW; c.fillRect(0, 0, 256, 256); c.fillStyle = COAL; wordmark(c, 26, 106, 200); }) })));
  group.traverse((m) => { m.castShadow = m.receiveShadow = true; });
  group.add(new THREE.Mesh(joined(wire), std({ map: mesh, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.8 })));
  return group;
}


/** Lamp posts stand on alternate sides, wherever there is room behind the tyres. */
const lampFeet = () => Array.from({ length: Math.floor((TRACK.length - 22) / 27) }, (_, i) => {
  const s = 14 + i * 27, side = i % 2 ? 1 : -1, foot = at(s, side * (WALL + 1.6));
  return { x: foot.x, z: foot.z, tip: at(s, side * (WALL - 0.6)) };
}).filter((f) => clearance(f.x, f.z) >= WALL + 1.2 && !(f.x > 0 && f.x < 44 && f.z > -22 && f.z < 10));

/** Tall grey lamp posts leaning over the track. */
function lampPosts() {
  const steel: THREE.BufferGeometry[] = [], heads: THREE.BufferGeometry[] = [];
  for (const { tip, ...foot } of lampFeet()) {
    steel.push(bar([foot.x, 0, foot.z], [foot.x, 6.6, foot.z], 0.085, 0.055, false, 8), bar([foot.x, 6.55, foot.z], [tip.x, 7.1, tip.z], 0.04, undefined, false, 6));
    heads.push(box(0.85, 0.09, 0.32, [tip.x, 7.1, tip.z], [0, -Math.atan2(tip.z - foot.z, tip.x - foot.x), 0]));
  }
  const group = new THREE.Group();
  group.add(new THREE.Mesh(merge(steel), std({ color: '#9aa0a2', roughness: 0.5, metalness: 0.5 })), new THREE.Mesh(merge(heads), std({ color: '#e8eaea', roughness: 0.4 })));
  return shadowed(group);
}

/** People on the deck and the bridge and behind the tyre walls, and marshals in green. */
function people() {
  const body = merge([
    tint(bar([0, 0, 0.08], [0, 0.82, 0.075], 0.06, 0.085, false, 7), '#3a4048'), tint(bar([0, 0, -0.08], [0, 0.82, -0.075], 0.06, 0.085, false, 7), '#3a4048'),
    ...[1, -1].map((s) => bar([0, 1.36, s * 0.19], [0.07, 0.86, s * 0.24], 0.05, 0.035, false, 6)),
    skin([ring([0, 0.78, 0], [0.11, 0, 0], [0, 0, 0.16], 2.5, 8), ring([0, 1.1, 0], [0.115, 0, 0], [0, 0, 0.18], 2.5, 8), ring([0, 1.36, 0], [0.1, 0, 0], [0, 0, 0.21], 2.4, 8), ring([0, 1.46, 0], [0.055, 0, 0], [0, 0, 0.07], 2, 8)]),
  ]);
  const head = new THREE.SphereGeometry(0.108, 10, 8).scale(1, 1.18, 0.92).translate(0.01, 1.61, 0);
  const cap = new THREE.SphereGeometry(0.116, 10, 5, 0, Math.PI * 2, 0, 1.5).scale(1, 1.15, 0.96).translate(-0.012, 1.63, 0);
  const r = seeded(21), spots: [number, number, number, number, string?][] = [];
  for (let x = 3; x < 35.5; x += 0.75 + r() * 1.5) spots.push([x, DECK, 0.75 + r() * 0.3, Math.PI / 2 + (r() - 0.5)]);
  for (let z = -18.5; z < -1; z += 0.9 + r() * 1.7) spots.push([37, DECK, z, Math.PI + (r() - 0.5)]);
  for (const [a, b, side] of [[985, 1010, 1], [150, 190, 1], [455, 520, 1], [700, 730, 1], [820, 850, 1], [285, 330, 1]]) for (let s = a; s < b; s += 1.2 + r() * 4) {
    const p = at(s, side * (WALL + 1.5 + r() * 0.9));
    if (clearance(p.x, p.z) > WALL + 1.2) spots.push([p.x, -0.05, p.z, Math.atan2(-p.tx * side, p.tz * -side) + (r() - 0.5) * 0.8]);
  }
  for (const [s, side] of [[4, -1], [225, 1], [350, -1], [620, 1], [745, 1], [930, 1]]) {
    const p = at(s, side * (WALL + 1.2));
    spots.push([p.x, -0.05, p.z, Math.atan2(-p.tx * side, p.tz * -side), '#1c7a43']);
  }
  const shirts = ['#f3f1ea', '#1450b4', YELLOW, '#24272b', '#b3191e', '#7c8a96', '#7a2f5c', '#d9d3c4', '#40557a', '#0f8b8d'];
  const skins = ['#8a5a3c', '#b07a54', '#9c6a48', '#6e452d', '#c08a62'], hair = ['#17120f', '#1c1714', '#241a14', '#101010', '#8a1f3d'];
  const mesh = (g: THREE.BufferGeometry, tinted = false) => new THREE.InstancedMesh(g, std({ roughness: 0.9, vertexColors: tinted }), spots.length);
  const bodies = mesh(body, true), heads = mesh(head), caps = mesh(cap), o = new THREE.Object3D(), c = new THREE.Color();
  const pick = (list: string[]) => list[Math.floor(r() * list.length)];
  spots.forEach(([x, y, z, turn, shirt], i) => {
    o.position.set(x, y, z); o.rotation.y = turn; o.scale.setScalar(0.9 + r() * 0.13); o.updateMatrix();
    for (const [m, color] of [[bodies, shirt ?? pick(shirts)], [heads, pick(skins)], [caps, pick(hair)]] as const) { m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(color)); }
  });
  const group = new THREE.Group();
  group.add(bodies, heads, caps);
  return shadowed(group);
}

/** Coconut palms: a curved trunk and a crown of drooping fronds. */
function palms() {
  const group = new THREE.Group(), r = seeded(40), H = 7, bend = (t: number) => 0.9 * t * t;
  const trunk = merge(Array.from({ length: 9 }, (_, i) => tint(bar([bend(i / 9), (i / 9) * H, 0], [bend((i + 1) / 9), ((i + 1) / 9) * H, 0], 0.17 - i * 0.008, 0.15 - i * 0.008, false, 9), i % 2 ? '#8b7f6d' : '#7b705f')));
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], segs = 7;
  for (let f = 0; f < 17; f++) {
    const a = f * 2.4, lift = 0.95 - (f / 17) * 1.15, len = 2.7 + r() * 0.7, base = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, out = Math.cos(lift) * len * t, y = H + 0.05 + Math.sin(lift) * len * t - 1.55 * t * t * (1 + 0.25 * Math.cos(f)), w = 0.62 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.12));
      for (const s of [-1, 0, 1]) { pos.push(bend(1) + Math.cos(a) * out - Math.sin(a) * w * s, y - Math.abs(s) * w * 0.4, Math.sin(a) * out + Math.cos(a) * w * s); uv.push((s + 1) / 2, t); }
      if (i) for (const k of [0, 1]) { const q = base + (i - 1) * 3 + k; idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
    }
  }
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); leaf.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); leaf.setIndex(idx);
  leaf.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, i) => { const q = Math.floor(i / 3) * 3, d = [pos[q] - bend(1), pos[q + 1] - H + 2.2, pos[q + 2]]; return d[i % 3] / Math.hypot(...d); }), 3));
  const map = canvasTexture(128, 512, (c) => {
    c.lineCap = 'round';
    for (let y = -20; y < 540; y += 9) for (const s of [-1, 1]) { c.strokeStyle = `hsl(${82 + r() * 22} ${42 + r() * 14}% ${25 + r() * 15}%)`; c.lineWidth = 6.5; c.beginPath(); c.moveTo(64, y + 14); c.lineTo(64 + s * 62, y - 26); c.stroke(); }
    c.strokeStyle = '#9aa24e'; c.lineWidth = 6; c.beginPath(); c.moveTo(64, 0); c.lineTo(64, 512); c.stroke();
  });
  const spots: { x: number; z: number }[] = [];
  for (let i = 0; i < 1500 && spots.length < 46; i++) {
    const s = r() * TRACK.length, p = at(s, (r() < 0.5 ? -1 : 1) * (WALL + 2.4 + r() * 13)), c = clearance(p.x, p.z);
    if (c < WALL + 2.2 || (p.x > -40 && p.x < 46 && p.z > -24 && p.z < 24) || spots.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 7)
      || lampFeet().some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 3)) continue;
    spots.push(p);
  }
  const m = foliage(std({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.75 }));
  const a = new THREE.InstancedMesh(trunk, std({ vertexColors: true, roughness: 0.95 }), spots.length), b = new THREE.InstancedMesh(leaf, m, spots.length), o = new THREE.Object3D();
  spots.forEach((s, i) => { o.position.set(s.x, -0.1, s.z); o.rotation.y = r() * 6.28; o.scale.setScalar(0.72 + r() * 0.55); o.updateMatrix(); a.setMatrixAt(i, o.matrix); b.setMatrixAt(i, o.matrix); });
  b.renderOrder = 3; // after the ground, like the other leaves
  group.add(a, b);
  return shadowed(group);
}

/** Apartment blocks on the skyline, beyond the trees. */
function city() {
  const group = new THREE.Group(), r = seeded(88);
  const map = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) {
      c.fillStyle = '#4d5a63'; c.fillRect(x * 64 + 12, y * 64 + 14, 24, 30); c.fillStyle = '#6d7980'; c.fillRect(x * 64 + 42, y * 64 + 14, 12, 30);
      c.fillStyle = '#c9c5bb'; c.fillRect(x * 64 + 6, y * 64 + 48, 52, 7);
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const tones = ['#e2dccd', '#d9cdb8', '#cfd3d2', '#c98f74', '#e8e4da', '#b9c2bd'], parts: THREE.BufferGeometry[] = [];
  const colours: number[] = [];
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + r() * 0.15, d = 330 + r() * 120, x = VENUE.x + Math.cos(a) * d, z = Math.sin(a) * d, w = 16 + r() * 16, l = 14 + r() * 12;
    // Taller blocks to the north, where the city is; low ones elsewhere
    const h = (z < 0 ? 26 + r() * 34 : 14 + r() * 16), g = new THREE.BoxGeometry(w, h, l), uv = g.attributes.uv;
    for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) * Math.round(w / 12), v >= 8 && v < 16 ? 0.05 : uv.getY(v) * Math.round(h / 12.8));
    parts.push(g.rotateY(-a + (r() - 0.5)).translate(x, h / 2 - 1, z).toNonIndexed());
    const c = new THREE.Color(tones[Math.floor(r() * tones.length)]);
    for (let v = 0; v < 36; v++) colours.push(c.r, c.g, c.b);
  }
  const g = joined(parts);
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  group.add(new THREE.Mesh(g, std({ map, vertexColors: true, roughness: 0.9 })));
  return group;
}

/** Yellow and black flags by the shelter. They wave in `update`. */
function flags() {
  const group = new THREE.Group(), poles: THREE.BufferGeometry[] = [], cloth: THREE.Mesh[] = [];
  const looks = [[YELLOW, COAL], [COAL, YELLOW]].map(([back, ink]) => readable(std({ roughness: 0.8, map: canvasTexture(256, 160, (c) => { c.fillStyle = back; c.fillRect(0, 0, 256, 160); c.fillStyle = ink; wordmark(c, 18, 56, 220); }) })));
  for (let i = 0; i < 6; i++) {
    const x = -34 + i * 6.4, z = 9.3;
    poles.push(bar([x, 0, z], [x, 6.8, z], 0.045, 0.03, false, 8));
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.15, 12, 1).translate(0.95, 0, 0), looks[i % 2]);
    f.position.set(x, 6.15, z); f.rotation.y = 0.4;
    cloth.push(f); group.add(f);
  }
  group.add(new THREE.Mesh(merge(poles), std({ color: '#c9cdd0', metalness: 0.4, roughness: 0.4 })));
  const update = (t: number) => cloth.forEach((f, k) => {
    const p = f.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(x * 3.4 - t * 7 + k) * 0.13 * x); }
    p.needsUpdate = true; f.geometry.computeVertexNormals();
  });
  return { group: shadowed(group), update };
}

export function buildScenery() {
  const group = new THREE.Group(), g = gantry(), f = flags(), t = tyreWalls();
  group.add(t.group, signs(), fence(), g.group, clubhouse(), shelter(), lampPosts(), people(), palms(), city(), f.group);
  return { group, lamps: g.lamps, update: (time: number, eye: THREE.Camera) => { f.update(time); t.update(eye); } };
}
