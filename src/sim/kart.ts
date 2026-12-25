import type { Level } from './levels';
import { BLOCK, BUMP_HALF, CONE_R, MOVER, moverLat, place, type Obstacle } from './obstacles';
import { HALF_WIDTH, TRACK, WALL, gap, project } from './track';

const G = 9.81;
export const WHEELBASE = 1.05;
/** Each kart collides as two circles, one near each axle. */
const HIT = { offset: 0.42, r: 0.68 };

export interface KartInput {
  /** -1 (left) .. 1 (right) */
  steer: number;
  throttle: number;
  brake: number;
  drift: boolean;
}

export const NO_INPUT: KartInput = { steer: 0, throttle: 0, brake: 0, drift: false };

export type Surface = 'asphalt' | 'verge' | 'sand' | 'oil' | 'rough';

/** Plain data only, so a kart can be sent over a network as it is. */
export interface Kart {
  id: number;
  x: number; z: number; y: number;
  /** Radians; 0 faces +x, positive turns right (towards +z). */
  heading: number;
  vx: number; vz: number; vy: number;
  yaw: number;
  steer: number; throttle: number; brake: number; drifting: boolean;
  /** Speed along the kart, m/s; negative in reverse. */
  speed: number;
  /** Sideways sliding speed, m/s. */
  slip: number;
  surface: Surface;
  index: number; s: number; lat: number;
  /** Metres raced since the start line; negative on the grid. */
  progress: number;
  /** Seconds of spin left. */
  spin: number;
  /** Seconds of oil on the tyres left. */
  oily: number;
  /** Strength (m/s) of the hardest hit in the last step, for sound and camera shake. */
  hit: number;
}

const SURFACES: Surface[] = ['asphalt', 'verge', 'sand', 'oil', 'rough'];
const NUMBERS = ['x', 'z', 'y', 'heading', 'vx', 'vz', 'vy', 'yaw', 'steer', 'throttle', 'brake', 'speed', 'slip', 'index', 's', 'lat', 'progress', 'spin', 'oily'] as const;

/** A kart as a short list of numbers, to a tenth of a millimetre. */
export const packKart = (k: Kart): number[] => [k.drifting ? 1 : 0, SURFACES.indexOf(k.surface), ...NUMBERS.map((n) => Math.round(k[n] * 1e4) / 1e4)];

export function unpackKart(k: Kart, a: number[]) {
  k.drifting = a[0] === 1;
  k.surface = SURFACES[a[1]];
  NUMBERS.forEach((n, i) => { k[n] = a[i + 2]; });
  k.hit = 0;
}

export function createKart(id: number, x: number, z: number, heading: number, progress: number): Kart {
  const p = project(x, z, -1);
  return {
    id, x, z, y: 0, heading, vx: 0, vz: 0, vy: 0, yaw: 0, steer: 0, throttle: 0, brake: 0,
    drifting: false, speed: 0, slip: 0, surface: 'asphalt', index: p.index, s: p.s, lat: p.lat,
    progress, spin: 0, oily: 0, hit: 0,
  };
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const approach = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

function surfaceAt(k: Kart, obstacles: Obstacle[]): Surface {
  for (const o of obstacles) {
    if (o.kind === 'oil') {
      const d = gap(o.s, k.s);
      if (d * d + (k.lat - o.lat) ** 2 < (o.r + 0.2) ** 2) return 'oil';
    } else if (o.kind === 'rough' && k.s > o.s && k.s < o.end && Math.abs(k.lat) < HALF_WIDTH) return 'rough';
  }
  const a = Math.abs(k.lat);
  if (a > HALF_WIDTH + 0.2) return 'sand';
  if (a > HALF_WIDTH - 0.45) return 'verge';
  return 'asphalt';
}

/** Moves one kart by `dt` seconds. */
export function stepKart(k: Kart, input: KartInput, level: Level, obstacles: Obstacle[], dt: number, pace = 1) {
  k.hit = 0;
  const spinning = k.spin > 0;
  k.spin = Math.max(0, k.spin - dt);
  k.oily = Math.max(0, k.oily - dt);
  const throttle = spinning ? 0 : clamp(input.throttle, 0, 1);
  const brake = spinning ? 0.35 : clamp(input.brake, 0, 1);
  k.steer = approach(k.steer, clamp(input.steer, -1, 1), dt * (Math.abs(input.steer) < Math.abs(k.steer) ? 9 : 5.5));
  k.throttle = throttle;
  k.brake = brake;

  k.surface = surfaceAt(k, obstacles);
  const grounded = k.y < 0.03;
  if (k.surface === 'oil' && grounded) k.oily = 0.55;

  let grip = level.grip;
  if (k.oily > 0) grip *= 0.32;
  else if (k.surface === 'sand') grip *= 0.55;
  else if (k.surface === 'rough') grip *= 0.72;
  if (!grounded) grip *= 0.15;

  let cos = Math.cos(k.heading), sin = Math.sin(k.heading);
  let vf = k.vx * cos + k.vz * sin;
  const v = Math.abs(vf);

  // --- Steering
  k.drifting = input.drift && v > 6 && Math.abs(k.steer) > 0.2 && !spinning;
  const limit = (grip * G) / Math.max(v, 2);
  const geometric = (v * Math.tan(0.55)) / WHEELBASE;
  let want = k.steer * Math.min(geometric, limit * (k.drifting ? 1.5 : 1)) * (vf < -0.3 ? -1 : 1);
  const track = TRACK.points[k.index];
  if (level.assist > 0 && !k.drifting && vf > 3) {
    const off = Math.atan2(track.tx * -sin + track.tz * cos, track.tx * cos + track.tz * sin);
    const free = 1 - Math.abs(k.steer);
    want += clamp(off * 2.2 + track.k * v * 0.9, -1.2, 1.2) * level.assist * free * 0.6;
  }
  if (spinning) want = 7 * Math.sign(k.yaw || 1) * Math.min(1, k.spin * 2);
  if (k.oily > 0) want *= 1.25;
  k.yaw += (want - k.yaw) * Math.min(1, dt * (grounded ? 11 : 2));
  k.heading += k.yaw * dt;
  cos = Math.cos(k.heading); sin = Math.sin(k.heading);
  vf = k.vx * cos + k.vz * sin;
  let vl = -k.vx * sin + k.vz * cos;

  // --- Tyres pushing sideways
  const side = grip * G * (k.drifting ? 0.62 : spinning ? 0.5 : 1.15) * dt;
  const before = vl;
  vl = approach(vl, 0, side);
  k.slip = before;
  // Part of the speed scrubbed off sideways carries on forwards, so a drift keeps its momentum.
  if (k.drifting) vf += Math.sign(vf) * Math.abs(before - vl) * 0.35 * Math.min(1, Math.abs(before) / (v + 1));

  // --- Engine, brakes and drag
  let top = level.topSpeed * pace;
  if (k.surface === 'sand') top *= 0.45;
  else if (k.surface === 'rough') top *= 0.8;
  if (grounded) {
    if (throttle > 0 && vf > -0.5) {
      const r = Math.max(0, vf) / top;
      if (r < 1) vf += throttle * level.accel * Math.min(1, 1.35 * (1 - r ** 2.4)) * dt;
    } else if (throttle > 0) vf = approach(vf, 0, level.brake * throttle * dt);
    if (brake > 0) {
      if (vf > 0.3) vf = Math.max(0, vf - level.brake * brake * Math.min(1, grip) * dt);
      else if (!spinning) vf = approach(vf, -4, 4 * brake * dt);
    }
    if (vf > top) vf = approach(vf, top, (k.surface === 'sand' ? 9 : 5) * dt);
    if (throttle < 0.05 && brake === 0) vf = approach(vf, 0, (1.2 + 0.05 * v) * dt);
    vf = approach(vf, 0, Math.abs(k.yaw * vf) * 0.05 * dt);
  }
  k.vx = vf * cos - vl * sin;
  k.vz = vf * sin + vl * cos;

  k.x += k.vx * dt;
  k.z += k.vz * dt;

  // --- Speed bumps throw the kart into the air
  const was = k.s;
  const p = project(k.x, k.z, k.index);
  k.progress += gap(was, p.s);
  k.index = p.index; k.s = p.s; k.lat = p.lat;
  if (grounded) for (const o of obstacles) {
    if (o.kind !== 'bump') continue;
    const a = gap(o.s, was), b = gap(o.s, k.s);
    if (Math.abs(k.lat) < HALF_WIDTH + 0.4 && Math.abs(a) < 5 && (a + BUMP_HALF) * (b + BUMP_HALF) <= 0 && a !== b) {
      k.vy = Math.min(2.6, 0.5 + v * 0.085);
      k.vx *= 0.94; k.vz *= 0.94;
    }
  }
  k.vy -= 13 * dt;
  k.y += k.vy * dt;
  if (k.y <= 0) { k.y = 0; k.vy = 0; }
  k.speed = vf;
}

/** Pushes the kart out of something solid along (nx, nz), which points towards the kart. */
function bounce(k: Kart, nx: number, nz: number, depth: number, level: Level, arm: number, wallV = 0) {
  k.x += nx * depth; k.z += nz * depth;
  const vn = k.vx * nx + k.vz * nz - wallV;
  if (vn >= 0) return;
  const impact = -vn;
  k.vx -= nx * vn * 1.3; k.vz -= nz * vn * 1.3;
  if (impact > 1.5) {
    const loss = 1 - level.crashLoss * clamp((impact - 1.5) / 9, 0, 1);
    k.vx *= loss; k.vz *= loss;
    // The end of the kart that was hit is knocked away from the wall.
    const turn = (-Math.sin(k.heading) * nx + Math.cos(k.heading) * nz) * arm;
    k.yaw += clamp(turn * impact * 1.1, -4, 4);
    if (impact > level.spinAt && k.spin <= 0) k.spin = 0.9;
  } else {
    k.vx *= 0.998; k.vz *= 0.998;
  }
  k.hit = Math.max(k.hit, impact);
}

const circles = (k: Kart) => [1, -1].map((arm) => ({
  arm, x: k.x + Math.cos(k.heading) * HIT.offset * arm, z: k.z + Math.sin(k.heading) * HIT.offset * arm,
}));

function hitBox(k: Kart, bx: number, bz: number, ax: number, az: number, hl: number, hw: number, level: Level, vel = 0) {
  if ((k.x - bx) ** 2 + (k.z - bz) ** 2 > (hl + 2) ** 2) return;
  for (const c of circles(k)) {
    const dx = c.x - bx, dz = c.z - bz;
    const u = dx * ax + dz * az, w = -dx * az + dz * ax;
    let nu = u - clamp(u, -hl, hl), nw = w - clamp(w, -hw, hw);
    let d = Math.hypot(nu, nw), depth = HIT.r - d;
    if (d < 1e-6) { nu = 0; nw = w < 0 ? -1 : 1; d = 1; depth = HIT.r + hw - Math.abs(w); }
    if (depth <= 0) continue;
    nu /= d; nw /= d;
    bounce(k, nu * ax - nw * az, nu * az + nw * ax, depth, level, c.arm, vel * nu);
  }
}

/** Hits against the barriers and hurdles. `conesDown` records which cones have been knocked over. */
export function collideWorld(k: Kart, level: Level, obstacles: Obstacle[], conesDown: Set<number>, time: number) {
  for (const c of circles(k)) {
    const p = project(c.x, c.z, k.index);
    const over = Math.abs(p.lat) - (WALL - HIT.r);
    if (over > 0) {
      const t = TRACK.points[p.index], sign = -Math.sign(p.lat);
      bounce(k, -t.tz * sign, t.tx * sign, over, level, c.arm);
    }
  }
  obstacles.forEach((o, i) => {
    if (Math.abs(gap(o.s, k.s)) > 6) return;
    if (o.kind === 'cone') {
      if (conesDown.has(i)) return;
      const p = place(o);
      if (circles(k).some((c) => (c.x - p.x) ** 2 + (c.z - p.z) ** 2 < (HIT.r + CONE_R) ** 2)) {
        conesDown.add(i);
        k.vx *= 0.95; k.vz *= 0.95;
        k.hit = Math.max(k.hit, 1.5);
      }
    } else if (o.kind === 'tyres') {
      const p = place(o);
      for (const c of circles(k)) {
        const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz) || 1e-6;
        if (d < HIT.r + o.r) bounce(k, dx / d, dz / d, HIT.r + o.r - d, level, c.arm);
      }
    } else if (o.kind === 'block') {
      const p = place(o);
      hitBox(k, p.x, p.z, p.tx, p.tz, BLOCK.hl, BLOCK.hw, level);
    } else if (o.kind === 'mover') {
      const p = place(o, time);
      const vel = (moverLat(o, time + 0.01) - moverLat(o, time - 0.01)) / 0.02;
      hitBox(k, p.x, p.z, -p.tz, p.tx, MOVER.hl, MOVER.hw, level, vel);
    }
  });
}

/** Kart against kart: equal weights, slightly springy. */
export function collideKarts(a: Kart, b: Kart) {
  if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 9) return;
  for (const p of circles(a)) for (const q of circles(b)) {
    const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1e-6;
    const depth = HIT.r * 1.9 - d;
    if (depth <= 0) continue;
    const nx = dx / d, nz = dz / d;
    a.x += nx * depth / 2; a.z += nz * depth / 2;
    b.x -= nx * depth / 2; b.z -= nz * depth / 2;
    const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    if (vn >= 0) continue;
    const j = -vn * 0.62;
    a.vx += nx * j; a.vz += nz * j;
    b.vx -= nx * j; b.vz -= nz * j;
    a.hit = Math.max(a.hit, -vn); b.hit = Math.max(b.hit, -vn);
  }
}
