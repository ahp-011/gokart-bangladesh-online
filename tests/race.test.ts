import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Driver } from '../src/sim/driver';
import type { KartInput } from '../src/sim/kart';
import { LEVEL_IDS, LEVELS } from '../src/sim/levels';
import { OBSTACLES, blockedSpan } from '../src/sim/obstacles';
import { LAPS, Race, STEP, cleanLaps } from '../src/sim/race';
import { HALF_WIDTH, TRACK, WALL, at, gap, project } from '../src/sim/track';

const run = (race: Race, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / STEP; i++) { race.step(); each?.(); }
};

describe('track', () => {
  it('is a clean loop with room between neighbouring sections', () => {
    expect(TRACK.length).toBeGreaterThan(900);
    for (const p of TRACK.points) expect(1 / Math.abs(p.k)).toBeGreaterThan(WALL + 2);
    for (let i = 0; i < TRACK.n; i += 3) for (let j = 0; j < TRACK.n; j += 3) {
      if (Math.abs(gap(i, j)) < 45) continue;
      const a = TRACK.points[i], b = TRACK.points[j];
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(WALL * 2 + 1.5);
    }
  });
  it('projects positions back to where they came from', () => {
    for (const s of [3.3, 400, 900]) {
      const p = at(s, 3), q = project(p.x, p.z, -1);
      expect(q.s).toBeCloseTo(s, 0);
      expect(q.lat).toBeCloseTo(3, 1);
    }
  });
});

describe.each(LEVEL_IDS)('%s', (id) => {
  it('always leaves a gap wide enough for a kart', () => {
    for (let t = 0; t < 12; t += 0.25) for (let s = 0; s < TRACK.length; s += 2) {
      const spans = OBSTACLES[id].filter((o) => Math.abs(gap(o.s, s)) < 2.5 && o.kind !== 'oil')
        .map((o) => blockedSpan(o, t)).filter((x) => x !== null).sort((a, b) => a[0] - b[0]);
      let edge = -HALF_WIDTH, widest = 0;
      for (const [a, b] of spans) { widest = Math.max(widest, a - edge); edge = Math.max(edge, b); }
      expect(Math.max(widest, HALF_WIDTH - edge)).toBeGreaterThan(2.8);
    }
  });

  it('every computer driver finishes, inside the barriers and without getting stuck', () => {
    const race = new Race(id, []);
    // The menu shows this race with the player's kart in front.
    expect(race.order()[0]).toBe(0);
    let slow = 0;
    run(race, 330, () => {
      for (const k of race.karts) {
        expect(Math.abs(k.lat)).toBeLessThan(WALL);
        if (race.time > 5 && Math.abs(k.speed) < 1) slow += STEP;
      }
    });
    for (const t of race.timing) {
      expect(t.finish).not.toBeNull();
      expect(t.laps).toHaveLength(race.laps);
      expect(t.laps.reduce((a, b) => a + b, 0)).toBeCloseTo(t.finish!, 5);
    }
    expect(slow).toBeLessThan(12);
  }, 60000);

  it('reaches but does not exceed its top speed', () => {
    const race = new Race(id);
    // Hold the kart on the straight to measure it.
    race.inputs.set(0, { steer: 0, throttle: 1, brake: 0, drift: false });
    let top = 0;
    run(race, 20, () => {
      const k = race.karts[0];
      top = Math.max(top, k.speed);
      if (k.s > 25 && k.s < 300) {
        const p = at(1, 0), v = k.speed;
        Object.assign(k, { x: p.x, z: p.z, index: 1, s: 1, heading: Math.atan2(p.tz, p.tx), vx: v * p.tx, vz: v * p.tz });
      }
    });
    expect(top).toBeGreaterThan(LEVELS[id].topSpeed * 0.95);
    expect(top).toBeLessThan(LEVELS[id].topSpeed * 1.02);
  });
});

describe('keyboard', () => {
  it.each(LEVEL_IDS)('%s can be raced with slow, all-or-nothing key presses', (id) => {
    const race = new Race(id), eyes = new Driver(race.level, 0.86, 0);
    const queue: { due: number; input: KartInput }[] = [];
    let i = 0, sand = 0;
    // Decisions every 0.1 s, acted on 0.15 s late: roughly what a relaxed player manages.
    run(race, 330, () => {
      if (race.time < 0 || race.timing[0].finish !== null) return;
      if (race.karts[0].surface === 'sand') sand += STEP;
      const want = eyes.drive(race.karts[0], race.karts, race.obstacles, race.conesDown, race.time, STEP);
      if (i++ % 12 === 0) queue.push({ due: i + 18, input: { steer: Math.abs(want.steer) > 0.35 ? Math.sign(want.steer) : 0, throttle: want.throttle > 0.3 ? 1 : 0, brake: want.brake > 0.3 ? 1 : 0, drift: false } });
      while (queue[0]?.due <= i) race.inputs.set(0, queue.shift()!.input);
    });
    const t = race.timing[0];
    if (process.env.REPORT) appendFileSync(process.env.REPORT, `${id}: finish ${t.finish?.toFixed(1)} best ${Math.min(...t.laps).toFixed(1)} place ${race.order().indexOf(0) + 1} sand ${sand.toFixed(1)}s\n`);
    expect(t.finish).not.toBeNull();
    expect(sand).toBeLessThan(15);
  }, 60000);
});

describe('rules', () => {
  it('ends after three laps or six, as chosen', () => {
    expect(new Race('easy').laps).toBe(3);
    const race = new Race('fast', [], { laps: 6 });
    const three: number[] = [];
    run(race, 480, () => { if (!three.length && race.timing[0].laps.length === 3) three.push(race.timing[0].lap, race.timing[0].finish ?? -1); });
    expect(three).toEqual([4, -1]);
    for (const t of race.timing) { expect(t.laps).toHaveLength(6); expect(t.lap).toBe(6); expect(t.finish).not.toBeNull(); }
    expect([3, 6, 0, 4, 99, '6', undefined].map(cleanLaps)).toEqual([3, 6, 3, 3, 3, 3, 3]);
  }, 60000);
  it('holds the grid until the countdown ends', () => {
    const race = new Race('easy');
    race.inputs.set(0, { steer: 0, throttle: 1, brake: 0, drift: false });
    const x = race.karts[0].x;
    run(race, 2.9);
    expect(race.karts[0].x).toBe(x);
    run(race, 2);
    expect(race.karts[0].x).toBeGreaterThan(x);
  });
  it('gives no lap for reversing over the line and back', () => {
    const race = new Race('easy');
    const drive = (throttle: number, brake: number, s: number) => {
      race.inputs.set(0, { steer: 0, throttle, brake, drift: false }); run(race, s);
    };
    drive(1, 0, 8);
    expect(race.timing[0].lap).toBe(1);
    drive(0, 1, 14);
    expect(race.wrongWay(0)).toBe(true);
    drive(1, 0, 8);
    expect(race.timing[0].lap).toBe(1);
    expect(race.timing[0].laps).toHaveLength(0);
  });
  it('punishes a crash harder on harder levels', () => {
    const kept = LEVEL_IDS.map((id) => {
      const race = new Race(id);
      run(race, 3.1);
      const k = race.karts[0], p = at(30, 4.5);
      Object.assign(k, { x: p.x, z: p.z, index: 30, s: 30, lat: 4.5, heading: Math.atan2(p.tz, p.tx) + 0.9 });
      k.vx = 12 * Math.cos(k.heading); k.vz = 12 * Math.sin(k.heading);
      run(race, 0.3);
      return Math.hypot(k.vx, k.vz);
    });
    expect(kept[0]).toBeGreaterThan(kept[1]);
    expect(kept[1]).toBeGreaterThan(kept[2]);
  });
  it('resets a kart to the middle of the track, facing forwards', () => {
    const race = new Race('fast');
    run(race, 20);
    race.reset(0);
    expect(race.karts[0].lat).toBe(0);
    expect(race.karts[0].speed).toBe(0);
    const before = race.karts[0].progress;
    run(race, 0.5);
    expect(Math.abs(race.karts[0].progress - before)).toBeLessThan(2);
  });
  it('is deterministic, as multiplayer will need', () => {
    const a = new Race('fast'), b = new Race('fast');
    run(a, 20); run(b, 20);
    expect(a.karts).toEqual(b.karts);
  });
});
