import { CODE_LENGTH, CODE_LETTERS, type Refusal, type ToPlayer, type ToServer } from './protocol';
import { Room } from './room';

/** One end of a connection, whatever it runs over. */
export interface Wire {
  send(text: string): void;
  close(): void;
  /** Bytes still waiting to go out. */
  waiting(): number;
  /** The other end is in this same browser, so it cannot drop out. */
  own?: boolean;
}
/** Hears what comes in over a wire, and that it has ended. */
export interface Ear { hear(text: string): void; gone(): void }

type Entry = Extract<ToServer, { t: 'create' | 'join' | 'back' }>;
const now = () => performance.now();
const pick = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
export const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[pick(CODE_LETTERS.length)]).join('');
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

/** A room together with the connections of the people in it. It runs in the browser of whoever made the room, or on a server. */
export class Host {
  readonly room: Room;
  private wires = new Map<number, { wire: Wire; heard: number }>();
  private told = 0;

  /**
   * `silence`: milliseconds without a word after which a connection counts as dead.
   * `reopened`: the room is a new one under an old code, so people from the old one are let in.
   */
  constructor(readonly code: string, private silence = Infinity, private reopened = false) {
    this.room = new Room(code, (player, text) => {
      const wire = this.wires.get(player)?.wire;
      // A connection that cannot keep up skips old news instead of falling further behind.
      if (!wire || (wire.waiting() > 32_000 && text.startsWith('{"t":"snap"'))) return;
      wire.send(text);
    });
  }

  /** Lets someone in, or says why not. `seated` hears their number first. */
  admit(wire: Wire, m: Entry, seated: (player: number) => void): Refusal | null {
    const { room } = this;
    const sit = (player: number) => {
      const old = this.wires.get(player)?.wire;
      this.wires.set(player, { wire, heard: now() });
      seated(player);
      if (old && old !== wire) old.close();
    };
    if (m.t === 'back') {
      if (room.back(m.key, sit) !== null) return null;
      if (!this.reopened || typeof m.key !== 'string' || m.key.length !== 24) return 'gone';
    }
    if (room.full) return 'full';
    room.join(m.name, m.kart, m.t === 'back' ? m.key : newKey(), sit, m.model);
    return null;
  }

  hear(player: number, wire: Wire, m: ToServer) {
    const place = this.wires.get(player);
    if (place?.wire !== wire) return;
    place.heard = now();
    if (m.t === 'leave') this.wires.delete(player);
    this.room.message(player, m, now());
  }

  gone(player: number, wire: Wire) {
    if (this.wires.get(player)?.wire !== wire) return;
    this.wires.delete(player);
    this.room.drop(player, now());
  }

  /** Call this about 60 times a second. */
  tick() {
    const t = now();
    this.room.advance(t);
    // Regular news tells everyone that their connection still works.
    if (t - this.told > 2500) { this.told = t; this.room.tell(); }
    for (const [player, { wire, heard }] of this.wires) if (!wire.own && t - heard > this.silence) { this.gone(player, wire); wire.close(); }
  }

  /** Sends everyone home. */
  close() {
    const wires = [...this.wires.values()];
    this.wires.clear();
    wires.forEach(({ wire }) => wire.send(JSON.stringify({ t: 'no', why: 'over' } satisfies ToPlayer)));
  }
}

/** Handles a new connection: `find` names the room it asks for, or the reason to refuse. */
export function answer(wire: Wire, find: (m: Entry) => Host | Refusal): Ear {
  let place: { host: Host; player: number } | null = null, wrong = 0, count = 0, since = 0;
  return {
    hear(text) {
      if (typeof text !== 'string' || text.length > 1024) return;
      const t = now();
      if (t - since > 1000) { since = t; count = 0; }
      if (++count > 200) return wire.close();
      let m: ToServer;
      try { m = JSON.parse(text); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (place) {
        place.host.hear(place.player, wire, m);
        if (m.t === 'leave') place = null;
        return;
      }
      if (m.t !== 'create' && m.t !== 'join' && m.t !== 'back') return;
      const host = find(m), why = typeof host === 'string' ? host : host.admit(wire, m, (player) => { place = { host, player }; });
      // Nobody mistypes this often: it is someone trying out codes.
      if (why === 'missing' && ++wrong > 12) return wire.close();
      if (why) wire.send(JSON.stringify({ t: 'no', why } satisfies ToPlayer));
    },
    gone() { place?.host.gone(place.player, wire); place = null; },
  };
}
