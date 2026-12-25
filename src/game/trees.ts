import * as THREE from 'three';
import { VENUE, clearance, foliage } from './ground';
import { seeded } from './random';

export interface TreeModel { bark: THREE.Mesh; leaves: THREE.Mesh }

/** Keeps a fraction of the leaves, enlarged to cover for the missing ones. Leaves are 4-vertex cards. */
function thin(g: THREE.BufferGeometry, keep: number, grow: number) {
  const cards = g.attributes.position.count / 4, every = Math.round(1 / keep), n = Math.floor(cards / every);
  const out = new THREE.BufferGeometry(), idx: number[] = [];
  for (const name of ['position', 'normal', 'uv']) {
    const a = g.attributes[name], k = a.itemSize, arr = new Float32Array(n * 4 * k);
    for (let i = 0; i < n; i++) for (let v = 0; v < 4; v++) for (let c = 0; c < k; c++) arr[(i * 4 + v) * k + c] = a.getComponent(i * every * 4 + v, c);
    if (name === 'position') for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
      let m = 0;
      for (let v = 0; v < 4; v++) m += arr[(i * 4 + v) * 3 + c] / 4;
      for (let v = 0; v < 4; v++) arr[(i * 4 + v) * 3 + c] = m + (arr[(i * 4 + v) * 3 + c] - m) * grow;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, k));
  }
  for (let i = 0; i < n; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  out.setIndex(idx);
  return out;
}

const trunkOnly = (g: THREE.BufferGeometry, keep: number) => {
  const c = g.clone(), ix = g.index!, n = Math.floor((ix.count * keep) / 3) * 3;
  c.setIndex(Array.from({ length: n }, (_, i) => ix.getX(i)));
  return c;
};

/** Shrinks to the attributes a batch needs, in the model's final size. */
const prepare = (m: THREE.Mesh) => {
  const g = m.geometry.clone().applyMatrix4(m.matrixWorld), out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) out.setAttribute(k, new THREE.BufferAttribute(Float32Array.from({ length: g.attributes[k].count * g.attributes[k].itemSize }, (_, i) => g.attributes[k].getComponent(Math.floor(i / g.attributes[k].itemSize), i % g.attributes[k].itemSize)), g.attributes[k].itemSize));
  out.setIndex(g.index);
  return out;
};

/** Points leaf normals out from the middle of the crown, which shades it as one soft mass. */
function fluff(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  const c = g.boundingBox!.getCenter(new THREE.Vector3()), p = g.attributes.position, v = new THREE.Vector3();
  c.y -= (g.boundingBox!.max.y - g.boundingBox!.min.y) * 0.25;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(c).normalize();
    v.y += 0.35; v.normalize();
    g.attributes.normal.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** Kart shelter, clubhouse and the bridge over the track. */
const blocked = (x: number, z: number) => (x > -50 && x < 47 && z > -4 && z < 27) || (x > 30 && x < 46 && z > -24 && z < 10);

export function buildTrees(models: TreeModel[], bush: TreeModel) {
  const group = new THREE.Group(), r = seeded(77);
  const spots: { x: number; z: number; size: number; kind: number }[] = [];
  for (let tries = 0; tries < 9000 && spots.length < 460; tries++) {
    const x = VENUE.x - 330 + r() * 660, z = -270 + r() * 540, c = clearance(x, z);
    // Trees stand close to the track, as they do at the real venue.
    if (c < 9.5 || blocked(x, z) || r() > (c < 16 ? 0.45 : c < 70 ? 0.8 : 0.6)) continue;
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 6.5)) continue;
    spots.push({ x, z, size: (c < 16 ? 0.7 : 0.8) + r() * 0.5, kind: Math.floor(r() * models.length) });
  }
  const bushes: typeof spots = [];
  for (let tries = 0; tries < 3000 && bushes.length < 150; tries++) {
    const x = VENUE.x - 230 + r() * 460, z = -80 + r() * 170, c = clearance(x, z);
    if (c > 8.6 && c < 24 && !blocked(x, z)) bushes.push({ x, z, size: 0.7 + r() * 0.8, kind: 0 });
  }

  interface Lod { batch: THREE.BatchedMesh; geometry: number[]; ids: number[]; level: number[]; spots: typeof spots; near: number }
  const lods: Lod[] = [];
  const o = new THREE.Object3D(), tone = new THREE.Color();
  const height = (x: number, z: number) => (Math.hypot(x - VENUE.x, z - VENUE.z) > VENUE.flat ? null : -0.05);
  const make = (mesh: THREE.Mesh, mine: typeof spots, far: (g: THREE.BufferGeometry) => THREE.BufferGeometry[], near: number, cast: boolean, vary: number) => {
    const full = vary ? fluff(prepare(mesh)) : prepare(mesh), geos = [full, ...far(full)];
    const material = (mesh.material as THREE.MeshStandardMaterial).clone();
    if (vary) { foliage(material); material.color.set('#ffffff').multiplyScalar(1.5); material.alphaTest = 0.35; }
    const batch = new THREE.BatchedMesh(mine.length, geos.reduce((n, g) => n + g.attributes.position.count, 0), geos.reduce((n, g) => n + g.index!.count, 0), material);
    // Near trees first and all of them after the ground, so that hidden leaves are not shaded.
    batch.sortObjects = true; batch.renderOrder = 3;
    batch.castShadow = cast; batch.receiveShadow = true;
    const geometry = geos.map((g) => batch.addGeometry(g)), turn = seeded(mine.length);
    const ids = mine.map((s) => {
      const id = batch.addInstance(geometry[geometry.length - 1]);
      o.position.set(s.x, height(s.x, s.z) ?? groundAt(s.x, s.z), s.z);
      o.rotation.y = turn() * 6.28; o.scale.setScalar(s.size); o.updateMatrix();
      batch.setMatrixAt(id, o.matrix);
      batch.setColorAt(id, tone.setHSL(0.2 + turn() * 0.08, vary, 0.88 - turn() * 0.2));
      return id;
    });
    group.add(batch);
    lods.push({ batch, geometry, ids, level: mine.map(() => -1), spots: mine, near });
  };
  models.forEach((m, kind) => {
    const mine = spots.filter((s) => s.kind === kind);
    make(m.bark, mine, (g) => [trunkOnly(g, 0.35), trunkOnly(g, 0.08)], 45, true, 0);
    make(m.leaves, mine, (g) => [thin(g, 1 / 3, 1.65), thin(g, 1 / 6, 2.5)], 45, true, 0.35);
  });
  make(bush.bark, bushes, (g) => [trunkOnly(g, 0.2), trunkOnly(g, 0.04)], 18, false, 0);
  make(bush.leaves, bushes, (g) => [thin(g, 1 / 4, 1.8), thin(g, 1 / 10, 2.8)], 18, true, 0.3);

  let turn = 0;
  /** Swaps trees between detail levels by distance, one batch per call. `detail` scales the distances. */
  const update = (eye: THREE.Vector3, detail: number, all = false) => {
    for (const l of all ? lods : [lods[turn++ % lods.length]]) l.spots.forEach((s, i) => {
      const d = Math.hypot(s.x - eye.x, s.z - eye.z) / detail, level = d < l.near ? 0 : d < l.near * 2.6 ? 1 : 2;
      if (l.level[i] !== level) { l.level[i] = level; l.batch.setGeometryIdAt(l.ids[i], l.geometry[level]); }
    });
  };
  return { group, update };
}

let ground: THREE.BufferGeometry | null = null;
export const setGround = (g: THREE.BufferGeometry) => { ground = g; };
/** Height of the ground, read from the nearest vertex of the ground grid (220 squares over 1100 m). */
function groundAt(x: number, z: number) {
  if (!ground) return 0;
  const i = Math.round((x - VENUE.x + 550) / 5), j = Math.round((z - VENUE.z + 550) / 5);
  return ground.attributes.position.getY(j * 221 + i) - 0.4;
}
