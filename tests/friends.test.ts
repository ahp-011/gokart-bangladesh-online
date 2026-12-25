import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Grid, RoomInfo, ToPlayer, ToServer } from '../src/net/protocol';
import { cleanCode, cleanName } from '../src/net/protocol';
import { Sync } from '../src/net/sync';
import { Room } from '../src/net/room';
import { Driver } from '../src/sim/driver';
import { STEP } from '../src/sim/race';

/** Players in one room, joined by connections that delay everything and never deliver out of order. */
class Party {
  now = 0;
  room: Room;
  players: { id: number; info: RoomInfo; sync: Sync | null; eyes: Driver | null; key: string; owed: number; jumps: number[]; down: boolean; delay: number; jitter: number; news: ToPlayer[]; drive: boolean }[] = [];
  private mail: { at: number; run: () => void }[] = [];
  private last = new Map<string, number>();
  private seed = 5;
  random = () => { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; };

  constructor() { this.room = new Room('TESTS', (id, text) => this.post(id, 'in', () => this.hear(id, JSON.parse(text))), this.random); }

  private post(id: number, way: string, run: () => void) {
    const p = this.players.find((x) => x.id === id);
    // News sent while a player is still joining arrives at once.
    if (!p) { queue.push([id, run]); return; }
    if (p.down) return;
    const at = Math.max(this.now + p.delay + this.random() * p.jitter, this.last.get(id + way) ?? 0);
    this.last.set(id + way, at);
    this.mail.push({ at, run });
  }

  add(name: string, delay: number, jitter: number, kart = 0) {
    const p: Party['players'][number] = { id: 0, info: null!, sync: null, eyes: null, key: `${name}-key`, owed: 0, jumps: [], down: false, delay, jitter, news: [], drive: true };
    queue = [];
    p.id = this.room.join(name, kart, p.key);
    this.players.push(p);
    queue.forEach(([id, run]) => { if (id === p.id) run(); });
    return p;
  }

  say(id: number, m: ToServer) { this.post(id, 'out', () => this.room.message(id, m, this.now)); }

  private hear(id: number, m: ToPlayer) {
    const p = this.players.find((x) => x.id === id)!;
    if (m.t === 'room') p.info = m.room;
    else if (m.t === 'go') { p.sync = new Sync(m.grid, (x) => this.say(id, x)); p.eyes = m.grid.me >= 0 ? new Driver(p.sync.race.level, 0.8, 0) : null; p.owed = 0; }
    else if (m.t === 'lobby') p.sync = null;
    else if (m.t === 'snap' && p.sync) {
      const { race } = p.sync, me = Math.max(0, p.sync.grid.me), k = race.karts[me], was = { n: race.tick, x: k.x, z: k.z }, live = p.sync.live;
      p.sync.receive(m.s, m.m, () => {});
      if (live && race.tick === was.n && race.time > 0) p.jumps.push(Math.hypot(k.x - was.x, k.z - was.z));
    } else p.news.push(m);
  }

  run(ms: number, until?: () => boolean) {
    for (const end = this.now + ms; this.now < end; this.now += 1000 / 60) {
      const due = this.mail.filter((x) => x.at <= this.now).sort((a, b) => a.at - b.at);
      this.mail = this.mail.filter((x) => x.at > this.now);
      due.forEach((x) => x.run());
      this.room.advance(this.now);
      for (const { sync: s, eyes, ...p } of this.players) {
        if (!s?.free || p.down) continue;
        const me = this.players.find((x) => x.id === p.id)!;
        if (eyes && s.race.time > 0) s.control(p.drive ? eyes.drive(s.race.karts[s.grid.me], s.race.karts, s.race.obstacles, s.race.conesDown, s.race.time, 1 / 60) : { steer: 0, throttle: 0, brake: 0, drift: false });
        for (me.owed += (1 / 60) * s.rate; me.owed >= STEP; me.owed -= STEP) if (s.free) s.step();
      }
      if (until?.()) return true;
    }
    return false;
  }
}
let queue: [number, () => void][] = [];

describe('room', () => {
  it('gives each player a different name and kart, and lets only the host decide', () => {
    const p = new Party(), a = p.add('Rahim', 0, 0, 2), b = p.add(' Rahim\n', 0, 0, 2);
    p.run(100);
    expect(b.info.players.map((x) => x.name)).toEqual(['Rahim', 'Rahim 2']);
    expect(b.info.players[1].kart).not.toBe(2);
    p.say(b.id, { t: 'set', level: 'fast', kart: 2 }); p.say(b.id, { t: 'start' });
    p.run(100);
    expect(a.info).toMatchObject({ level: 'easy', state: 'lobby', host: a.id });
    expect(a.info.players[1].kart).not.toBe(2);
    p.say(a.id, { t: 'set', level: 'fast' }); p.say(a.id, { t: 'start' });
    p.run(100);
    expect(b.info).toMatchObject({ level: 'fast', state: 'racing' });
    expect(b.sync!.grid.karts).toHaveLength(6);
    expect(new Set(b.sync!.grid.karts).size).toBe(6);
  });
  it('races the number of laps that the host picked', () => {
    const p = new Party(), a = p.add('A', 0, 0), b = p.add('B', 0, 0);
    p.run(100);
    expect(b.info.laps).toBe(3);
    p.say(b.id, { t: 'set', laps: 6 }); p.run(100);
    expect(a.info.laps).toBe(3);
    p.say(a.id, { t: 'set', laps: 6 }); p.run(100);
    expect(b.info.laps).toBe(6);
    p.say(a.id, { t: 'set', laps: 1000 }); p.run(100);
    expect(b.info.laps).toBe(3);
    p.say(a.id, { t: 'set', laps: 6 }); p.say(a.id, { t: 'start' }); p.run(200);
    expect([a, b].map((x) => x.sync!.race.laps)).toEqual([6, 6]);
  });
  it('shows everyone which kind of kart each friend drives', () => {
    const p = new Party(), a = p.add('A', 0, 0), b = p.add('B', 0, 0);
    p.say(a.id, { t: 'set', model: 1 }); p.say(b.id, { t: 'set', model: 2 }); p.say(b.id, { t: 'set', model: 99 }); p.say(b.id, { t: 'set', model: 2 });
    p.say(a.id, { t: 'start' }); p.run(200);
    for (const x of [a, b]) {
      const { karts, models, names } = x.sync!.grid;
      expect(models).toHaveLength(karts.length);
      expect([models![names.indexOf('A')], models![names.indexOf('B')], ...models!.slice(2)]).toEqual([1, 2, 0, 0, 0, 0]);
    }
  });
  it('can race without computer drivers, and passes the room on when the host leaves', () => {
    const p = new Party(), a = p.add('A', 0, 0), b = p.add('B', 0, 0);
    p.say(a.id, { t: 'set', fill: false }); p.say(a.id, { t: 'start' }); p.run(200);
    expect(b.sync!.race.karts).toHaveLength(2);
    p.say(a.id, { t: 'leave' }); p.run(200);
    expect(b.info.host).toBe(b.id);
    p.room.leave(b.id);
    expect(p.room.empty).toBe(true);
  });
  it('seats a late friend in the next race', () => {
    const p = new Party(), a = p.add('A', 0, 0);
    p.say(a.id, { t: 'start' }); p.run(5000);
    const b = p.add('B', 0, 0); p.run(100);
    expect(b.info.state).toBe('racing');
    expect(b.sync).toBeNull();
    p.say(a.id, { t: 'lobby' }); p.say(a.id, { t: 'start' }); p.run(200);
    expect(b.sync!.grid.me).toBeGreaterThanOrEqual(0);
  });
  it('drives for a player who drops out, and gives the kart back when they return', () => {
    const p = new Party(), a = p.add('A', 20, 0), b = p.add('B', 20, 0);
    p.say(a.id, { t: 'start' }); p.run(12000);
    const seat = b.sync!.grid.me, before = a.sync!.race.karts[seat].progress;
    b.down = true; p.room.drop(b.id, p.now); p.run(6000);
    expect(a.info.players[1].here).toBe(false);
    expect(a.sync!.race.karts[seat].progress).toBeGreaterThan(before + 40);
    b.down = false; expect(p.room.back('wrong key')).toBeNull(); expect(p.room.back(b.key)).toBe(b.id); b.drive = false;
    p.run(16000); // time to roll to a stop
    expect(b.sync!.grid.me).toBe(seat);
    expect(Math.abs(b.sync!.race.karts[seat].speed)).toBeLessThan(1);
    a.down = true; p.room.drop(a.id, p.now); p.run(61000);
    expect(b.info.players).toHaveLength(1);
  });
  it('survives nonsense from a player', () => {
    const p = new Party(), a = p.add('A', 0, 0); p.say(a.id, { t: 'start' }); p.run(4500);
    for (const m of [{ t: 'in' }, { t: 'in', n: 1e9, i: [] }, { t: 'in', n: a.sync!.race.tick, i: [NaN, 'x', 99, {}] }, { t: 'set', kart: 'x', level: 'nope' }, { t: '??' }]) p.room.message(a.id, m as never, p.now);
    p.run(1000);
    const k = a.sync!.race.karts[a.sync!.grid.me];
    expect(Number.isFinite(k.x + k.z)).toBe(true);
    expect(a.info.level).toBe('easy');
  });
  it('tidies codes and names', () => {
    expect(cleanCode(' ab-c2 9x')).toBe('ABC29');
    expect(cleanName('  \u0000রহিম\n ')).toBe('রহিম');
    expect(cleanName('')).toBe('Racer');
    expect(cleanName('a'.repeat(50))).toHaveLength(14);
  });
});

describe.each([['good', 25, 5], ['average', 60, 25], ['poor', 130, 70]] as const)('a %s connection', (name, delay, jitter) => {
  it('keeps your own kart smooth and everyone in agreement', () => {
    const p = new Party(), a = p.add('A', delay, jitter), b = p.add('B', delay / 2, jitter / 2);
    p.say(a.id, { t: 'set', level: 'medium' }); p.say(a.id, { t: 'start' });
    p.run(45000);
    const all = a.jumps.concat(b.jumps).sort((x, y) => x - y), mid = all[Math.floor(all.length * 0.5)], high = all[Math.floor(all.length * 0.95)];
    if (process.env.REPORT) appendFileSync(process.env.REPORT, `${name} connection: own kart corrected by ${mid.toFixed(4)} m usually, ${high.toFixed(3)} m at the 95th percentile, ${all.at(-1)!.toFixed(2)} m at worst\n`);
    expect(mid).toBeLessThan(0.03);
    expect(high).toBeLessThan(0.6);
    // Both copies and the server tell the same story.
    p.players.forEach((x) => { x.drive = false; }); p.run(9000);
    const at = (x: typeof a) => x.sync!.race.karts.slice(0, 2).map((k) => [k.x, k.z]);
    at(a).flat().forEach((v, i) => expect(Math.abs(v - at(b).flat()[i])).toBeLessThan(0.1));
  }, 60000);
});

it('two friends finish a whole race with the same result', () => {
  const p = new Party(), a = p.add('A', 45, 20), b = p.add('B', 70, 30);
  p.say(a.id, { t: 'start' });
  expect(p.run(330000, () => a.info?.state === 'done' && b.info?.state === 'done')).toBe(true);
  p.run(500);
  expect(a.sync!.finish).not.toBeNull();
  expect(b.sync!.finish).not.toBeNull();
  const seats = [a.sync!.grid.me, b.sync!.grid.me];
  expect(seats.map((s) => a.sync!.race.timing[s].finish)).toEqual(seats.map((s) => b.sync!.race.timing[s].finish));
  expect(a.sync!.race.order()).toEqual(b.sync!.race.order());
  p.say(a.id, { t: 'start' }); p.run(1000);
  expect(b.info.state).toBe('racing');
}, 60000);
