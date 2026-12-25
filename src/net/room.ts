import { NO_INPUT, type KartInput } from '../sim/kart';
import { LEVEL_IDS, type LevelId } from '../sim/levels';
import { LIVERIES } from '../sim/liveries';
import { cleanModel } from '../sim/models';
import { LAPS, Race, STEP, cleanLaps } from '../sim/race';
import { SEATS, SNAP_EVERY, cleanName, unpackInput, type Grid, type Player, type RoomInfo, type ToPlayer, type ToServer } from './protocol';

interface Member extends Player {
  key: string;
  /** Kart number in the current race, or -1. */
  seat: number;
  inputs: { n: number; input: KartInput; reset: boolean }[];
  margin: number | undefined;
  goneAt: number;
}

/** How long a player whose connection dropped keeps their place. */
const HOLD = 60_000;
/** A pause before the lights, for every browser to set out its grid. */
const SETTLE = 700;

/**
 * One group of friends: who is in it, what they chose, and the race they are in. The race runs here, so everyone sees
 * the same result. It knows nothing about sockets or the clock, which lets the tests run it at any speed.
 */
export class Room {
  private members: Member[] = [];
  private host = -1;
  private level: LevelId = 'easy';
  private laps = LAPS[0];
  private fill = true;
  private state: RoomInfo['state'] = 'lobby';
  private race: Race | null = null;
  private grid: Omit<Grid, 'me'> | null = null;
  private startsAt = 0;
  private ids = 0;

  constructor(readonly code: string, private send: (player: number, text: string) => void, private random = Math.random) {}

  get empty() { return this.members.length === 0; }
  get full() { return this.members.length >= SEATS; }
  get racing() { return this.race !== null; }

  /** `seated` hears the player's number before any news is sent to them. */
  join(name: unknown, kart: unknown, key: string, seated: (id: number) => void = () => {}, model: unknown = 0): number {
    const id = ++this.ids, taken = new Set(this.members.map((m) => m.name)), base = cleanName(name);
    let own = base;
    for (let i = 2; taken.has(own); i++) own = `${[...base].slice(0, 12).join('')} ${i}`;
    this.members.push({ id, name: own, kart: this.free(kart), model: cleanModel(model), here: true, key, seat: -1, inputs: [], margin: undefined, goneAt: 0 });
    if (this.host < 0) this.host = id;
    seated(id);
    this.to(id, { t: 'seat', code: this.code, key });
    this.tell();
    return id;
  }

  /** Gives a dropped player their place back. */
  back(key: unknown, seated: (id: number) => void = () => {}): number | null {
    const m = this.members.find((x) => x.key === key);
    if (!m) return null;
    m.here = true; m.inputs = []; m.margin = undefined;
    seated(m.id);
    this.to(m.id, { t: 'seat', code: this.code, key: m.key });
    this.tell();
    if (this.race && this.grid) {
      if (m.seat >= 0 && !this.race.humans.includes(m.seat)) this.race.humans.push(m.seat);
      this.to(m.id, { t: 'go', grid: { ...this.grid, me: m.seat } });
    }
    return m.id;
  }

  /** The connection went away, perhaps only for a moment. A computer driver takes the wheel. */
  drop(id: number, now: number) {
    const m = this.members.find((x) => x.id === id);
    if (!m) return;
    m.here = false; m.goneAt = now;
    this.handOver(m);
    this.newHost();
    this.tell();
  }

  leave(id: number) {
    const m = this.members.find((x) => x.id === id);
    if (!m) return;
    this.members = this.members.filter((x) => x !== m);
    this.handOver(m);
    this.newHost();
    this.tell();
  }

  message(id: number, m: ToServer, now: number) {
    const who = this.members.find((x) => x.id === id);
    if (!who) return;
    const host = id === this.host;
    if (m.t === 'in') this.input(who, m);
    else if (m.t === 'leave') this.leave(id);
    else if (m.t === 'set') {
      if (m.kart !== undefined) who.kart = this.free(m.kart, who);
      if (m.model !== undefined) who.model = cleanModel(m.model);
      if (host && m.level && LEVEL_IDS.includes(m.level)) this.level = m.level;
      if (host && m.laps !== undefined) this.laps = cleanLaps(m.laps);
      if (host && typeof m.fill === 'boolean') this.fill = m.fill;
      this.tell();
    } else if (m.t === 'start' && host && this.state !== 'racing') this.start(now);
    else if (m.t === 'lobby' && host && this.race) {
      this.race = this.grid = null; this.state = 'lobby';
      this.members.forEach((x) => { x.seat = -1; });
      this.all({ t: 'lobby' });
      this.tell();
    }
  }

  /** Moves the race on to `now` (milliseconds) and sends everyone the news. */
  advance(now: number) {
    const gone = this.members.filter((m) => !m.here && now - m.goneAt > HOLD);
    gone.forEach((m) => this.leave(m.id));
    const { race } = this;
    if (!race) return;
    let due = Math.floor((now - this.startsAt) / 1000 / STEP) - race.tick;
    // After a long stall, carry on from here rather than race to catch up.
    if (due > 60) { this.startsAt += (due - 60) * STEP * 1000; due = 60; }
    const from = race.tick;
    for (; due > 0; due--) {
      for (const m of this.members) while (m.inputs.length && m.inputs[0].n <= race.tick) {
        const { input, reset } = m.inputs.shift()!;
        race.inputs.set(m.seat, input);
        if (reset && race.time > 0 && race.timing[m.seat].finish === null) race.reset(m.seat);
      }
      race.step();
    }
    if (Math.floor(from / SNAP_EVERY) !== Math.floor(race.tick / SNAP_EVERY)) this.report(race);
    if (this.state === 'racing' && race.humans.every((id) => race.timing[id].finish !== null)) { this.state = 'done'; this.tell(); }
  }

  private start(now: number) {
    const people = this.members.filter((m) => m.here);
    for (let i = people.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [people[i], people[j]] = [people[j], people[i]]; }
    this.members.forEach((m) => { m.seat = people.indexOf(m); m.inputs = []; m.margin = undefined; });
    const mine = people.map((m) => m.kart);
    const rest = this.fill ? LIVERIES.map((_, i) => i).filter((i) => !mine.includes(i)) : [];
    const karts = [...mine, ...rest];
    this.grid = { level: this.level, laps: this.laps, humans: people.length, karts, models: karts.map((_, i) => people[i]?.model ?? 0), names: karts.map((k, i) => people[i]?.name ?? LIVERIES[k].driver) };
    this.race = new Race(this.level, people.map((_, i) => i), { count: karts.length, laps: this.laps });
    this.startsAt = now + SETTLE;
    this.state = 'racing';
    this.members.forEach((m) => this.to(m.id, { t: 'go', grid: { ...this.grid!, me: m.seat } }));
    this.tell();
  }

  private input(m: Member, { n, i, r }: Extract<ToServer, { t: 'in' }>) {
    const { race } = this;
    if (!race || m.seat < 0 || !Number.isInteger(n) || Math.abs(n - race.tick) > 600 || m.inputs.length > 240) return;
    const early = n - race.tick;
    m.margin = Math.min(m.margin ?? Infinity, early);
    // Connections deliver in order, so only an odd client would go back in time.
    m.inputs.push({ n: Math.max(n, m.inputs.at(-1)?.n ?? 0), input: unpackInput(i), reset: r === 1 });
  }

  private report(race: Race) {
    const text = JSON.stringify({ t: 'snap', s: race.save() } satisfies ToPlayer);
    for (const m of this.members) {
      if (!m.here) continue;
      this.send(m.id, m.margin === undefined ? text : `${text.slice(0, -1)},"m":${m.margin}}`);
      m.margin = undefined;
    }
  }

  private handOver(m: Member) {
    if (!this.race || m.seat < 0) return;
    this.race.humans = this.race.humans.filter((id) => id !== m.seat);
    this.race.inputs.set(m.seat, NO_INPUT);
  }

  private newHost() {
    if (this.members.some((m) => m.id === this.host && m.here)) return;
    this.host = (this.members.find((m) => m.here) ?? this.members[0])?.id ?? -1;
  }

  /** The kart asked for, or the first one nobody has. */
  private free(want: unknown, who?: Member) {
    const taken = this.members.filter((m) => m !== who).map((m) => m.kart), all = LIVERIES.map((_, i) => i);
    const ok = all.filter((i) => !taken.includes(i));
    return ok.includes(want as number) ? (want as number) : who?.kart ?? ok[0];
  }

  /** Tells everyone who is here and what is chosen. */
  tell() {
    const players = this.members.map(({ id, name, kart, model, here }) => ({ id, name, kart, model, here }));
    for (const m of this.members) this.to(m.id, { t: 'room', room: { code: this.code, you: m.id, host: this.host, level: this.level, laps: this.laps, fill: this.fill, players, state: this.state } });
  }

  private all(m: ToPlayer) { this.members.forEach((x) => this.to(x.id, m)); }
  private to(id: number, m: ToPlayer) { this.send(id, JSON.stringify(m)); }
}
