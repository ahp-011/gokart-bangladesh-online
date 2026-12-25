import * as THREE from 'three';
import { BLOCK, MOVER, OBSTACLES, place, type Obstacle } from '@/sim/obstacles';
import type { Race } from '@/sim/race';
import { LEVEL_IDS, type LevelId } from '@/sim/levels';
import { HALF_WIDTH } from '@/sim/track';
import { COAL, YELLOW } from './brand';
import { ribbon } from './ground';
import { bar, box, canvasTexture, merge, tint, wheelLathe } from './shapes';
import { seeded } from './random';
import { tyreStack } from './scenery';

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

function coneGeometry() {
  const up = (p: [number, number][]) => wheelLathe(p, 20).rotateX(-Math.PI / 2);
  return merge([
    tint(box(0.36, 0.035, 0.36, [0, 0.018, 0]), '#d9480c'),
    tint(up([[0.14, 0.035], [0.105, 0.17]]), '#ee5a12'), tint(up([[0.105, 0.17], [0.078, 0.28]]), '#f3f1ea'),
    tint(up([[0.078, 0.28], [0.058, 0.36]]), '#ee5a12'), tint(up([[0.058, 0.36], [0.04, 0.43]]), '#f3f1ea'),
    tint(up([[0.04, 0.43], [0.025, 0.49], [0.0001, 0.495]]), '#ee5a12'),
  ]);
}

function blockGeometry(alt: boolean) {
  const s = new THREE.Shape([[-0.3, 0], [0.3, 0], [0.3, 0.08], [0.16, 0.28], [0.1, 0.8], [-0.1, 0.8], [-0.16, 0.28], [-0.3, 0.08]].map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: BLOCK.hl * 2 - 0.04, bevelEnabled: false }).translate(0, 0, -BLOCK.hl + 0.02).rotateY(Math.PI / 2);
  return tint(g, alt ? COAL : YELLOW);
}

function moverModel() {
  const stripes = canvasTexture(512, 128, (c) => {
    c.fillStyle = YELLOW; c.fillRect(0, 0, 512, 128); c.fillStyle = COAL;
    for (let x = -128; x < 640; x += 102.4) { c.beginPath(); c.moveTo(x, 128); c.lineTo(x + 51, 128); c.lineTo(x + 115, 0); c.lineTo(x + 64, 0); c.fill(); }
  });
  const g = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.BoxGeometry(MOVER.hl * 2, 0.62, 0.3), std({ map: stripes, roughness: 0.5 }));
  panel.position.y = 0.56;
  const foot = new THREE.Mesh(merge([box(2.8, 0.12, 0.56, [0, 0.2, 0]), ...[-1.2, 1.2].flatMap((x) => [-0.22, 0.22].map((z) => bar([x - 0.03, 0.1, z], [x + 0.03, 0.1, z], 0.1, 0.1, false, 14)))]), std({ color: '#2a2d31', roughness: 0.6, metalness: 0.4 }));
  const lamp = std({ color: '#ff8a00', emissive: '#ff7a00', emissiveIntensity: 1 });
  for (const x of [-1.3, 1.3]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.14, 14), lamp);
    l.position.set(x, 0.94, 0); g.add(l);
  }
  g.add(panel, foot);
  return { g, lamp };
}

function slick() {
  const r = seeded(31);
  return canvasTexture(256, 256, (c) => {
    const blob = (x: number, y: number, s: number, a: number) => {
      const g = c.createRadialGradient(x, y, 0, x, y, s);
      g.addColorStop(0, `rgba(8,8,11,${a})`); g.addColorStop(0.72, `rgba(8,8,11,${a})`); g.addColorStop(1, 'rgba(8,8,11,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, s, 0, 7); c.fill();
    };
    blob(128, 128, 84, 0.97);
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = 45 + r() * 55; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 10 + r() * 24, 0.95); }
  });
}

/** Broken asphalt: a patchwork with loose gravel. */
function roughPatch(o: Extract<Obstacle, { kind: 'rough' }>) {
  const r = seeded(o.s), group = new THREE.Group();
  const across = Array.from({ length: 21 }, (_, j): [number, number] => [-4.8 + j * 0.48, 0.012]);
  const g = ribbon(across, Math.round(o.s), Math.round(o.end - o.s), () => { const v = 0.05 + r() * 0.085; return [v * 1.08, v, v * 0.86]; });
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, 0.012 + r() * 0.035);
  g.computeVertexNormals();
  group.add(new THREE.Mesh(g, std({ vertexColors: true, roughness: 1 })));
  const n = 1100, stones = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.035, 0), std({ roughness: 1, flatShading: true }), n);
  const d = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const q = place({ kind: 'cone', s: o.s + r() * (o.end - o.s), lat: (r() - 0.5) * 9.6 });
    d.position.set(q.x, 0.035, q.z); d.rotation.set(r() * 6, r() * 6, 0); d.scale.set(0.5 + r(), 0.4 + r() * 0.6, 0.5 + r()); d.updateMatrix();
    stones.setMatrixAt(i, d.matrix); stones.setColorAt(i, c.setHSL(0.09, 0.08 + r() * 0.08, 0.16 + r() * 0.22));
  }
  group.add(stones);
  return group;
}

function bump(o: Extract<Obstacle, { kind: 'bump' }>) {
  const g = merge(Array.from({ length: 20 }, (_, i) => {
    const w = (HALF_WIDTH * 2 - 0.3) / 20, s = new THREE.Shape();
    s.moveTo(-0.45, 0); s.quadraticCurveTo(-0.2, 0.09, 0, 0.09); s.quadraticCurveTo(0.2, 0.09, 0.45, 0);
    return tint(new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -HALF_WIDTH + 0.15 + i * w), i % 2 ? COAL : YELLOW);
  }));
  const m = new THREE.Mesh(g, std({ vertexColors: true, roughness: 0.7 })), p = place(o);
  m.position.set(p.x, 0, p.z); m.rotation.y = -Math.atan2(p.tz, p.tx);
  return m;
}

interface Tumble { v: THREE.Vector3; spin: THREE.Vector3; rest: boolean }

function buildSet(id: LevelId) {
  const group = new THREE.Group(), list = OBSTACLES[id];
  const cones = new Map<number, { mesh: THREE.Mesh; tumble: Tumble | null }>();
  const movers: { mesh: THREE.Group; lamp: THREE.MeshStandardMaterial; o: Obstacle }[] = [];
  const cone = coneGeometry(), coneM = std({ vertexColors: true, roughness: 0.6 });
  const stack = tyreStack(0.33, 20), blocks = [blockGeometry(false), blockGeometry(true)], blockM = std({ vertexColors: true, roughness: 0.8 });
  const oil = new THREE.MeshPhysicalMaterial({ map: slick(), transparent: true, roughness: 0.08, metalness: 0.1, iridescence: 1, iridescenceIOR: 1.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  list.forEach((o, i) => {
    const p = place(o), angle = -Math.atan2(p.tz, p.tx);
    if (o.kind === 'cone') {
      const mesh = new THREE.Mesh(cone, coneM);
      mesh.position.set(p.x, 0, p.z); mesh.rotation.y = angle;
      cones.set(i, { mesh, tumble: null }); group.add(mesh);
    } else if (o.kind === 'tyres') {
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z); g.rotation.y = angle;
      for (let k = 0; k < 4; k++) {
        const m = new THREE.Mesh(stack, std({ color: k === 3 || k === 0 ? YELLOW : '#26282b', roughness: 0.8 }));
        if (k < 3) m.position.set(Math.cos(k * 2.094) * 0.38, 0, Math.sin(k * 2.094) * 0.38); else { m.position.y = 0.6; m.scale.y = 0.34; }
        g.add(m);
      }
      group.add(g);
    } else if (o.kind === 'oil') {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(o.r * 2.5, o.r * 2.5).rotateX(-Math.PI / 2), oil);
      m.position.set(p.x, 0.014, p.z); m.rotation.y = o.s; group.add(m);
    } else if (o.kind === 'block') {
      const m = new THREE.Mesh(blocks[Math.round(o.s / 2.46) % 2], blockM);
      m.position.set(p.x, 0, p.z); m.rotation.y = angle; group.add(m);
    } else if (o.kind === 'mover') {
      const { g, lamp } = moverModel();
      g.rotation.y = angle + Math.PI / 2;
      movers.push({ mesh: g, lamp, o }); group.add(g);
    } else if (o.kind === 'rough') group.add(roughPatch(o));
    else group.add(bump(o));
  });
  group.traverse((m) => { m.castShadow = m.receiveShadow = true; });
  return { group, cones, movers };
}

export function buildHurdles() {
  const sets = Object.fromEntries(LEVEL_IDS.map((id) => [id, buildSet(id)])) as Record<LevelId, ReturnType<typeof buildSet>>;
  const group = new THREE.Group();
  group.add(...LEVEL_IDS.map((id) => sets[id].group));
  return {
    group,
    show(id: LevelId) {
      for (const k of LEVEL_IDS) sets[k].group.visible = k === id;
      for (const [i, c] of sets[id].cones) {
        const p = place(OBSTACLES[id][i]);
        c.tumble = null; c.mesh.position.set(p.x, 0, p.z); c.mesh.rotation.set(0, -Math.atan2(p.tz, p.tx), 0);
      }
    },
    update(race: Race, dt: number) {
      const set = sets[race.level.id], t = Math.max(0, race.time);
      for (const m of set.movers) {
        const p = place(m.o, t);
        m.mesh.position.set(p.x, 0, p.z);
        m.lamp.emissiveIntensity = Math.sin(t * 9) > 0 ? 5 : 0.3;
      }
      for (const [i, c] of set.cones) {
        if (!c.tumble && race.conesDown.has(i)) {
          const k = race.karts.reduce((a, b) => (Math.hypot(b.x - c.mesh.position.x, b.z - c.mesh.position.z) < Math.hypot(a.x - c.mesh.position.x, a.z - c.mesh.position.z) ? b : a));
          const away = new THREE.Vector3(c.mesh.position.x - k.x, 0, c.mesh.position.z - k.z).normalize();
          c.tumble = { v: new THREE.Vector3(k.vx * 0.75, 2.2 + Math.abs(k.speed) * 0.11, k.vz * 0.75).addScaledVector(away, 2.5), spin: new THREE.Vector3(away.z * 9, 3, -away.x * 9), rest: false };
        }
        const w = c.tumble;
        if (!w || w.rest) continue;
        w.v.y -= 9.8 * dt;
        c.mesh.position.addScaledVector(w.v, dt);
        c.mesh.rotation.x += w.spin.x * dt; c.mesh.rotation.y += w.spin.y * dt; c.mesh.rotation.z += w.spin.z * dt;
        if (c.mesh.position.y < 0.12 && w.v.y < 0) {
          c.mesh.position.y = 0.12;
          w.v.y *= -0.35; w.v.x *= 0.55; w.v.z *= 0.55; w.spin.multiplyScalar(0.55);
          if (w.v.length() < 0.8) { w.rest = true; c.mesh.rotation.set(Math.PI / 2, c.mesh.rotation.y, 0, 'YXZ'); }
        }
      }
    },
  };
}
