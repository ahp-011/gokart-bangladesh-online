import { Driver } from './driver';
import { NO_INPUT, collideKarts, collideWorld, createKart, packKart, stepKart, unpackKart, type Kart, type KartInput } from './kart';
import { LEVELS, type Level, type LevelId } from './levels';
import { OBSTACLES, type Obstacle } from './obstacles';
import { TRACK, at } from './track';

export const STEP = 1 / 120;
/** Laps in a race: the two rides that visitors report at the real track. */
export const LAPS = [3, 6];
export const cleanLaps = (v: unknown) => (LAPS.includes(v as number) ? (v as number) : LAPS[0]);
export const COUNTDOWN = 3;
export const GRID = 6;

/** Lap timing for one kart. */
export interface Timing {
  /** 0 before the start line, then 1 to the number of laps in the race. */
  lap: number;
  lapStart: number;
  laps: number[];
  /** Race time at the flag, or null while racing. */
  finish: number | null;
}

/** Everything that changes during a race, small enough to send 20 times a second. */
export interface Snap {
  /** Steps since the race was set up. */
  n: number;
  k: number[][];
  /** Per kart: lap, lap start, finish (or null), seconds going the wrong way, then the lap times. */
  t: (number | null)[][];
  cones: number[];
}

export interface RaceOptions {
  /** Karts on the grid. Computer drivers take the ones without a human. */
  count?: number;
  /** Every kart follows `inputs`, for a player's copy of a race that is run elsewhere. */
  puppet?: boolean;
  laps?: number;
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;

/**
 * One race. It never touches the screen or the clock: feed it one input per human kart and call `step()`.
 * The single-player game and the multiplayer server run the same class.
 */
export class Race {
  readonly level: Level;
  readonly laps: number;
  readonly obstacles: Obstacle[];
  readonly karts: Kart[];
  readonly timing: Timing[];
  readonly conesDown = new Set<number>();
  readonly inputs = new Map<number, KartInput>();
  /** Seconds since the lights went out; negative during the countdown. */
  time = -COUNTDOWN;
  /** Steps taken so far. */
  tick = 0;
  /** Karts driven by people right now. Take one out and a computer driver carries on in its place. */
  humans: number[];
  private readonly puppet: boolean;
  private drivers: Driver[];
  private wrong: number[];

  constructor(levelId: LevelId, humans: number[] = [0], { count = GRID, puppet = false, laps = LAPS[0] }: RaceOptions = {}) {
    this.laps = laps;
    this.humans = [...humans];
    this.puppet = puppet;
    this.level = LEVELS[levelId];
    this.obstacles = OBSTACLES[levelId];
    const [slow, quick] = this.level.ai;
    // Humans start at the back; quicker computer drivers start further forward. With no humans, kart 0 starts in front.
    const people = humans.length;
    this.karts = Array.from({ length: count }, (_, id) => {
      const slot = id < people ? count - 1 - id : id - people;
      const back = 5 + slot * 4.5;
      const p = at(TRACK.length - back, slot % 2 ? 2 : -2);
      return createKart(id, p.x, p.z, Math.atan2(p.tz, p.tx), -back);
    });
    this.drivers = this.karts.map((_, id) => new Driver(
      this.level,
      id < people ? quick : quick - ((quick - slow) * (id - people)) / (GRID - 2),
      id === 0 ? 0 : ((id * 37) % 7 - 3) * 0.18,
    ));
    this.wrong = this.karts.map(() => 0);
    this.timing = this.karts.map(() => ({ lap: 0, lapStart: 0, laps: [], finish: null }));
  }

  step() {
    this.time += STEP;
    this.tick++;
    if (this.time < 0) return;
    const front = Math.max(...(this.humans.length ? this.humans : [0]).map((id) => this.karts[id].progress));
    this.karts.forEach((k, id) => {
      const racing = this.puppet || (this.humans.includes(id) && this.timing[id].finish === null);
      const input = racing
        ? this.inputs.get(id) ?? NO_INPUT
        : this.drivers[id].drive(k, this.karts, this.obstacles, this.conesDown, this.time, STEP);
      // Computer karts ease off slightly when far ahead of the leading human and push when far behind, to keep the race close.
      const lead = Math.max(-1, Math.min(1, (k.progress - front) / 120));
      const pace = this.humans.includes(id) || !this.humans.length ? 1 : 1 - lead * 0.04;
      stepKart(k, input, this.level, this.obstacles, STEP, pace);
    });
    const n = this.karts.length;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) collideKarts(this.karts[i], this.karts[j]);
    this.karts.forEach((k, id) => {
      collideWorld(k, this.level, this.obstacles, this.conesDown, this.time);
      const t = TRACK.points[k.index];
      const along = k.vx * t.tx + k.vz * t.tz;
      this.wrong[id] = along < -2 && k.spin <= 0 ? this.wrong[id] + STEP : 0;
      this.updateTiming(k, this.timing[id]);
    });
  }

  private updateTiming(k: Kart, t: Timing) {
    if (t.finish !== null) return;
    const lap = Math.floor(k.progress / TRACK.length) + 1;
    if (lap <= t.lap) return;
    if (t.lap > 0) t.laps.push(this.time - t.lapStart);
    // The clock for lap 1 runs from the lights, so lap times add up to the race time.
    t.lapStart = t.lap === 0 ? 0 : this.time;
    t.lap = lap;
    if (lap > this.laps) { t.lap = this.laps; t.finish = this.time; }
  }

  /** Puts a kart back in the middle of the track, stationary and facing the right way. */
  reset(id: number) {
    const k = this.karts[id];
    let s = k.s;
    // Do not drop it into a solid hurdle.
    for (let i = 0; i < 20 && this.obstacles.some((o) => ['tyres', 'block', 'mover'].includes(o.kind) && Math.abs(o.s - s) < 4); i++) s -= 2;
    const p = at(s);
    k.progress += s - k.s;
    Object.assign(k, { x: p.x, z: p.z, y: 0, heading: Math.atan2(p.tz, p.tx), vx: 0, vz: 0, vy: 0, yaw: 0, spin: 0, oily: 0, speed: 0, slip: 0, lat: 0 });
    k.s = ((s % TRACK.length) + TRACK.length) % TRACK.length;
    k.index = Math.floor(k.s / TRACK.step) % TRACK.n;
  }

  save(): Snap {
    return {
      n: this.tick,
      k: this.karts.map(packKart),
      t: this.timing.map((t, id) => [t.lap, round(t.lapStart), t.finish === null ? null : round(t.finish), round(this.wrong[id]), ...t.laps.map(round)]),
      cones: [...this.conesDown],
    };
  }

  load(s: Snap) {
    this.tick = s.n;
    this.time = -COUNTDOWN + s.n * STEP;
    s.k.forEach((k, id) => unpackKart(this.karts[id], k));
    s.t.forEach(([lap, lapStart, finish, wrong, ...laps], id) => {
      Object.assign(this.timing[id], { lap, lapStart, finish, laps });
      this.wrong[id] = wrong!;
    });
    this.conesDown.clear();
    s.cones.forEach((i) => this.conesDown.add(i));
  }

  wrongWay(id: number) { return this.wrong[id] > 0.8; }

  /** Kart ids from first to last. */
  order(): number[] {
    return this.karts.map((k) => k.id).sort((a, b) => {
      const fa = this.timing[a].finish, fb = this.timing[b].finish;
      if (fa !== null && fb !== null) return fa - fb;
      if (fa !== null) return -1;
      if (fb !== null) return 1;
      return this.karts[b].progress - this.karts[a].progress;
    });
  }
}
