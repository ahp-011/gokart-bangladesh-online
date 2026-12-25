import type { Kart, KartInput } from './kart';
import type { Level } from './levels';
import { LINE, speedProfile } from './line';
import { blockedSpan, type Obstacle } from './obstacles';
import { HALF_WIDTH, TRACK, at, gap, wrapIndex } from './track';

const G = 9.81;
const EDGE = HALF_WIDTH - 0.75;

/** A computer driver: follows the racing line, steering round hurdles and other karts. */
export class Driver {
  private speeds: Float32Array;
  private lat: number | null = null;
  private stuck = 0;
  private reversing = 0;

  constructor(private level: Level, public skill: number, private bias: number) {
    this.speeds = speedProfile(level.topSpeed, level.grip * G * 0.82, level.brake * 0.7);
  }

  drive(k: Kart, karts: Kart[], obstacles: Obstacle[], conesDown: Set<number>, time: number, dt: number): KartInput {
    const v = Math.max(0, k.speed);
    const look = 5 + v * 0.42;
    let target = LINE[wrapIndex(Math.round((k.s + look) / TRACK.step))] + this.bias;
    let limit = this.speeds[wrapIndex(Math.round((k.s + v * 0.12) / TRACK.step))] * this.skill;

    // Everything solid ahead becomes a span of track to keep out of.
    const spans: [number, number][] = [];
    const reach = 8 + v * 1.25;
    obstacles.forEach((o, i) => {
      const d = gap(k.s, o.s);
      if (d < -1.5 || d > reach || conesDown.has(i)) return;
      const arrive = time + Math.max(0, d) / Math.max(v, 5);
      // A moving barrier needs room for where it will be just before and after the kart gets there.
      const seen = o.kind === 'mover'
        ? [arrive - 0.2, arrive + 0.2].map((t) => blockedSpan(o, t)!)
        : [blockedSpan(o, arrive)].filter((s) => s !== null);
      if (seen.length) {
        let left = Math.min(...seen.map((s) => s[0])) - 1, right = Math.max(...seen.map((s) => s[1])) + 1;
        // Never squeeze through on the side a moving barrier is closing: go round the wide side.
        if (o.kind === 'mover') { if (left + right < 0) left = -HALF_WIDTH - 1; else right = HALF_WIDTH + 1; }
        spans.push([left, right]);
      }
      if (o.kind === 'mover' && d > 0) limit = Math.min(limit, this.level.topSpeed * 0.6);
      if (o.kind === 'block' && d > 0) limit = Math.min(limit, this.level.topSpeed * 0.8);
    });
    for (const o of karts) {
      if (o === k) continue;
      const d = gap(k.s, o.s);
      const closing = v - o.speed;
      if (d > 0.3 && d < 4 + Math.max(0, closing) * 1.6 && (closing > -0.5 || d < 3)) spans.push([o.lat - 1.6, o.lat + 1.6]);
    }
    target = freeLat(target, k.lat, spans);
    if (this.lat === null) this.lat = k.lat;
    const rate = 3 + v * 0.22;
    this.lat += Math.max(-rate * dt, Math.min(rate * dt, target - this.lat));

    const p = at(k.s + look, this.lat);
    const dx = p.x - k.x, dz = p.z - k.z;
    const cos = Math.cos(k.heading), sin = Math.sin(k.heading);
    const angle = Math.atan2(-dx * sin + dz * cos, dx * cos + dz * sin);
    const yaw = (2 * v * Math.sin(angle)) / Math.hypot(dx, dz);
    const cap = Math.min((v * 0.613) / 1.05, (this.level.grip * G) / Math.max(v, 2));
    let steer = v < 2 ? angle * 2 : yaw / Math.max(cap, 0.1);
    if (Math.abs(angle) > 1.2) limit = Math.min(limit, 5);

    // Pinned against something: back out and try again.
    this.stuck = Math.abs(k.speed) < 0.8 ? this.stuck + dt : 0;
    if (this.stuck > 1.2) { this.reversing = 1.1; this.stuck = 0; }
    if (this.reversing > 0) {
      this.reversing -= dt;
      return { steer: -Math.sign(angle || 1), throttle: 0, brake: 1, drift: false };
    }
    steer = Math.max(-1, Math.min(1, steer));
    const over = v - limit;
    return { steer, throttle: over < 0 ? Math.min(1, -over * 0.8 + 0.25) : 0, brake: over > 0.8 ? Math.min(1, over * 0.35) : 0, drift: false };
  }
}

/** Nearest free position to `want`, preferring the side the kart is already on. */
function freeLat(want: number, now: number, spans: [number, number][]) {
  const clear = (l: number) => l >= -EDGE && l <= EDGE && spans.every(([a, b]) => l <= a + 1e-6 || l >= b - 1e-6);
  if (clear(want)) return want;
  let best = want, cost = Infinity;
  for (const l of [...spans.flat(), -EDGE, EDGE, now]) {
    if (!clear(l)) continue;
    const c = Math.abs(l - want) + Math.abs(l - now) * 0.8;
    if (c < cost) { cost = c; best = l; }
  }
  return cost === Infinity ? Math.max(-EDGE, Math.min(EDGE, want)) : best;
}
