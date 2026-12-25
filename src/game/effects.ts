import * as THREE from 'three';
import type { Kart } from '@/sim/kart';

const PUFFS = 420, MARKS = 2600;
/** Smoke fades out between these distances (m) from the camera, so that it never blows into the player's face. */
const NEAR = [2.6, 6.5];
/** Largest puff, as a fraction of the picture's height. */
const CAP = 0.2;

/** Tyre smoke, sand dust and skid marks for every kart. */
export class Effects {
  readonly group = new THREE.Group();
  private puffs: { life: number; span: number; v: THREE.Vector3; size: number; grow: number; tone: number }[] = [];
  private pos = new Float32Array(PUFFS * 3);
  private look = new Float32Array(PUFFS * 3);
  private points: THREE.Points;
  private next = 0;
  private marks: THREE.Mesh;
  private markPos = new Float32Array(MARKS * 12);
  private markCol = new Float32Array(MARKS * 16);
  private mark = 0;
  private last = new Map<string, [number, number, number, number]>();
  private owed: number[] = [];

  constructor() {
    for (let i = 0; i < PUFFS; i++) this.puffs.push({ life: 0, span: 1, v: new THREE.Vector3(), size: 0, grow: 0, tone: 1 });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('look', new THREE.BufferAttribute(this.look, 3));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { scale: { value: 500 }, cap: { value: 200 } }, userData: { near: NEAR, cap: CAP },
      vertexShader: `attribute vec3 look; varying vec3 l; uniform float scale, cap;
        void main(){ l=look; vec4 p=modelViewMatrix*vec4(position,1.); l.y*=smoothstep(${NEAR[0].toFixed(2)},${NEAR[1].toFixed(2)},-p.z); gl_Position=projectionMatrix*p; gl_PointSize=min(look.x*scale/max(.4,-p.z),cap); }`,
      fragmentShader: `varying vec3 l; void main(){ vec2 c=gl_PointCoord*2.-1.; float d=dot(c,c); if(d>1.)discard;
        vec3 col=mix(vec3(.36,.29,.18),vec3(.60,.61,.63),l.z); gl_FragColor=vec4(col,l.y*(1.-d)*(1.-d)); }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    const m = new THREE.BufferGeometry(), idx: number[] = [];
    for (let i = 0; i < MARKS; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    m.setAttribute('position', new THREE.BufferAttribute(this.markPos, 3));
    m.setAttribute('color', new THREE.BufferAttribute(this.markCol, 4));
    m.setIndex(idx);
    this.marks = new THREE.Mesh(m, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
    this.marks.frustumCulled = false;
    this.group.add(this.marks, this.points);
  }

  clear() {
    this.puffs.forEach((p) => { p.life = 0; });
    this.markCol.fill(0); this.last.clear();
    this.marks.geometry.attributes.color.needsUpdate = true;
  }

  private puff(x: number, y: number, z: number, vx: number, vz: number, tone: number, size: number) {
    const i = this.next++ % PUFFS, p = this.puffs[i];
    p.span = p.life = 0.5 + Math.random() * 0.7; p.size = size; p.grow = 1.5 + Math.random(); p.tone = tone;
    p.v.set(vx + (Math.random() - 0.5), 0.5 + Math.random() * 0.6, vz + (Math.random() - 0.5));
    this.pos.set([x, y, z], i * 3);
  }

  update(karts: Kart[], dt: number, height: number, fov: number) {
    let marked = false;
    karts.forEach((k, id) => {
      const cos = Math.cos(k.heading), sin = Math.sin(k.heading), v = Math.abs(k.speed), slide = Math.abs(k.slip);
      const grounded = k.y < 0.04, sand = k.surface === 'sand';
      const hard = grounded && !sand && (slide > 1.1 || (k.brake > 0.75 && v > 9) || (k.throttle > 0.9 && v < 4 && v > 0.4));
      const rate = !grounded ? 0 : sand && v > 4 ? 26 : hard && v > 3 ? 14 + Math.min(slide, 4) * 5 : k.surface === 'rough' && v > 5 ? 16 : 0;
      this.owed[id] = (this.owed[id] ?? 0) + rate * dt;
      for (const side of [-1, 1]) {
        const x = k.x - cos * 0.5 - sin * 0.56 * side, z = k.z - sin * 0.5 + cos * 0.56 * side;
        if (this.owed[id] >= 1) {
          this.owed[id]--;
          this.puff(x, 0.12, z, k.vx * 0.25, k.vz * 0.25, sand || k.surface === 'rough' ? 0.1 : 1, sand ? 0.35 : 0.3);
        }
        const key = `${id}${side}`, w = 0.085, now: [number, number, number, number] = [x - sin * w, z + cos * w, x + sin * w, z - cos * w];
        const was = this.last.get(key);
        if (!grounded || !(hard || (sand && slide > 0.8))) { this.last.delete(key); continue; }
        if (!was) { this.last.set(key, now); continue; }
        if (Math.hypot(now[0] - was[0], now[1] - was[1]) < 0.22) continue;
        const i = this.mark++ % MARKS, y = sand ? -0.03 : 0.012;
        this.markPos.set([was[0], y, was[1], was[2], y, was[3], now[0], y, now[1], now[2], y, now[3]], i * 12);
        const a = Math.min(0.5, 0.18 + slide * 0.08), tone = sand ? [0.16, 0.12, 0.08] : [0.012, 0.012, 0.014];
        for (let n = 0; n < 4; n++) this.markCol.set([...tone, a], i * 16 + n * 4);
        this.last.set(key, now);
        marked = true;
      }
    });
    if (marked) this.marks.geometry.attributes.position.needsUpdate = this.marks.geometry.attributes.color.needsUpdate = true;
    this.puffs.forEach((p, i) => {
      p.life = Math.max(0, p.life - dt);
      if (!p.life) { this.look[i * 3 + 1] = 0; this.look[i * 3] = 0; return; }
      const u = 1 - p.life / p.span;
      p.v.multiplyScalar(1 - 1.6 * dt);
      this.pos[i * 3] += p.v.x * dt; this.pos[i * 3 + 1] += p.v.y * dt; this.pos[i * 3 + 2] += p.v.z * dt;
      this.look.set([p.size + u * p.grow, 0.3 * (1 - u) ** 1.3, p.tone], i * 3);
    });
    this.points.geometry.attributes.position.needsUpdate = this.points.geometry.attributes.look.needsUpdate = true;
    const { uniforms } = this.points.material as THREE.ShaderMaterial;
    uniforms.cap.value = height * CAP;
    uniforms.scale.value = height / (2 * Math.tan((fov * Math.PI) / 360));
  }
}
