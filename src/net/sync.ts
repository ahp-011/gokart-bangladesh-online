import { NO_INPUT, type KartInput } from '../sim/kart';
import { Race, cleanLaps, type Snap } from '../sim/race';
import { packInput, unpackInput, type Grid, type ToServer } from './protocol';

/** Steps by which controls should reach the server early, to absorb an uneven connection. */
const SPARE = 6;
/** A first guess at how far to run ahead of the server's news, corrected within moments. */
const AHEAD = 14;
/** The furthest a player's copy of the race may run ahead: one second. */
const LIMIT = 120;
const LOG = 512;

/**
 * A player's own copy of a race that the server runs. Your kart answers the controls at once: this copy runs slightly
 * ahead of the server, and each piece of news from it is replayed up to the present with the controls you have used since.
 */
export class Sync {
  readonly race: Race;
  /** Your finish time once the server confirms it. */
  finish: number | null = null;
  /** How fast to run this copy, to stay the right amount ahead. */
  rate = 1;
  /** True once the server's race has been heard from. */
  live = false;
  private log: { n: number; input: KartInput; reset: boolean }[] = [];
  private input = NO_INPUT;
  private sent = { n: -1000, text: '' };
  private wantReset = false;
  private pushed = 0;

  constructor(readonly grid: Grid, private send: (m: ToServer) => void) {
    this.race = new Race(grid.level, Array.from({ length: grid.humans }, (_, i) => i), { count: grid.karts.length, puppet: true, laps: cleanLaps(grid.laps) });
  }

  /** The controls to use from the next step on. They are rounded as the server will see them. */
  control(input: KartInput) { this.input = unpackInput(packInput(input)); }
  /** Puts the kart back on the track at the next step. */
  reset() { this.wantReset = true; }

  /** Whether the copy may move on: not before the first news, nor far beyond the latest. */
  get free() { return this.live && this.pushed < LIMIT; }

  step() {
    const { race } = this, { me } = this.grid, reset = this.wantReset;
    this.wantReset = false;
    this.pushed++;
    if (me >= 0) {
      this.log[race.tick % LOG] = { n: race.tick, input: this.input, reset };
      const i = packInput(this.input), text = i.join();
      // Send every change, and otherwise ten times a second so that the server can judge the connection.
      if (reset || text !== this.sent.text || race.tick - this.sent.n >= 12) {
        this.send({ t: 'in', n: race.tick, i, ...(reset ? { r: 1 as const } : {}) });
        this.sent = { n: race.tick, text };
      }
    }
    this.play();
  }

  /** Takes news from the server. `before` runs ahead of every replayed step. */
  receive(s: Snap, margin: number | undefined, before: () => void) {
    const { race } = this, { me } = this.grid;
    let to = race.tick;
    race.load(s);
    s.k.forEach((_, id) => {
      const k = race.karts[id];
      // The best guess for everyone else is that they keep doing what they are doing.
      race.inputs.set(id, { steer: k.steer, throttle: k.throttle, brake: k.brake, drift: k.drifting });
    });
    if (me >= 0) this.finish = race.timing[me].finish;
    if (!this.live || to < s.n || to - s.n > LIMIT) { to = s.n + AHEAD; this.live = true; }
    if (margin !== undefined) {
      const off = SPARE - margin;
      if (Math.abs(off) > 40) to = Math.max(s.n, Math.min(s.n + LIMIT, to + off)); else this.rate = 1 + Math.max(-0.05, Math.min(0.05, off * 0.004));
    }
    this.pushed = to - s.n;
    before();
    while (race.tick < to) { before(); this.play(); }
  }

  private play() {
    const { race } = this, { me } = this.grid;
    if (me >= 0 && race.timing[me].finish === null) {
      const was = this.log[race.tick % LOG], used = was?.n === race.tick ? was : null;
      race.inputs.set(me, used?.input ?? this.input);
      if (used?.reset && race.time > 0) race.reset(me);
    }
    race.step();
  }
}
