import type { Snap } from '../sim/race';
import { get, set } from '../game/store';
import { Host, answer, newCode, type Ear, type Wire } from './host';
import type { Snag } from './peer';
import { cleanCode, cleanName, type Grid, type Refusal, type ToPlayer, type ToServer } from './protocol';

const SEAT = 'gokart-seat';
/**
 * Normally the room runs in the browser of whoever made it. Set this to run rooms on a server instead (`src/server`):
 * `same` for the address the game came from, or a full address such as `wss://race.example.com/friends`.
 */
const SERVER = process.env.NEXT_PUBLIC_GAME_SERVER;

const WHY: Record<Refusal | Snag, string> = {
  missing: 'No open room has that code. Check it with your friend, who has to keep the game open.',
  full: 'That room is full. Six people is the limit.',
  busy: 'All rooms are taken right now. Try again in a few minutes.',
  gone: 'That room has closed.',
  over: 'The host left, so the room has closed.',
  offline: 'The matchmaking service could not be reached. Check your internet connection and try again.',
  blocked: 'Your network and your friend’s would not connect. Let someone else make the room, or try another connection, such as a phone hotspot.',
  taken: 'A room code could not be reserved. Try again.',
};

export const canPlayTogether = () => !!SERVER || typeof RTCPeerConnection === 'function';

interface Seat { code: string; key: string; /** The room runs in this browser. */ host: boolean }
const seat = {
  read(): Seat | null { try { return JSON.parse(sessionStorage.getItem(SEAT) ?? 'null'); } catch { return null; } },
  write(v: Seat | null) { try { if (v) sessionStorage.setItem(SEAT, JSON.stringify(v)); else sessionStorage.removeItem(SEAT); } catch { /* storage may be blocked */ } },
};
const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });

/** Calls `f` 60 times a second. A worker keeps time, because browsers slow down the timers of a tab that is out of sight. */
function beat(f: () => void) {
  let stop: () => void;
  const plain = () => { const t = setInterval(f, 1000 / 60); stop = () => clearInterval(t); };
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000 / 60)'], { type: 'text/javascript' })), w = new Worker(url);
    stop = () => { w.terminate(); URL.revokeObjectURL(url); };
    w.onmessage = f;
    w.onerror = () => { stop(); plain(); };
  } catch { plain(); }
  return () => stop();
}

/** A connection to a race server. */
function socket(ear: Ear): Promise<Wire> {
  return new Promise((done, fail) => {
    const at = new URL(SERVER === 'same' ? 'friends' : SERVER!, location.origin + location.pathname);
    at.protocol = at.protocol.replace('http', 'ws');
    const ws = new WebSocket(at);
    let open = false;
    ws.onopen = () => { open = true; done({ send: (text) => { if (ws.readyState === 1) ws.send(text); }, close: () => ws.close(), waiting: () => ws.bufferedAmount }); };
    ws.onmessage = (e) => ear.hear(e.data);
    ws.onclose = () => { if (open) ear.gone(); else fail('offline' satisfies Snag); };
  });
}

/** Opens a room in this browser and takes the first seat in it. Closing the returned wire closes the room. */
async function hostRoom(first: ToServer, ear: Ear): Promise<Wire> {
  const { invite } = await import('./peer');
  const again = first.t === 'back';
  for (let tries = 0; ; tries++) {
    const host = new Host(again ? first.code : newCode(), 12_000, again);
    try {
      const { keep, stop } = await invite(host.code, (wire) => answer(wire, () => host));
      let kept = performance.now();
      const still = beat(() => {
        host.tick();
        if (performance.now() - kept > 5000) { kept = performance.now(); keep(); }
      });
      const own = answer({ send: (text) => queueMicrotask(() => ear.hear(text)), close: () => {}, waiting: () => 0, own: true }, () => host);
      return { send: (text) => own.hear(text), close: () => { still(); host.close(); setTimeout(stop, 400); }, waiting: () => 0 };
    } catch (why) {
      // After a page reload, the old sign-in can take a few seconds to clear.
      if (why !== 'taken' || tries > (again ? 15 : 4)) throw why;
      if (again) await wait(1200);
    }
  }
}

/** A player's place in a room: getting in, staying in, and getting back in after a dropout. */
export class Client {
  private wire: Wire | null = null;
  private mine: Seat | null = null;
  private lostAt = 0;
  private heard = 0;
  /** Counts attempts to connect, so that the outcome of one given up is ignored. */
  private turn = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private watch: ReturnType<typeof setInterval>;

  constructor(private on: { go: (g: Grid) => void; snap: (s: Snap, margin?: number) => void; lobby: () => void; out: () => void; room: () => void }) {
    this.watch = setInterval(() => {
      if (!this.wire || !this.mine) return;
      this.send({ t: 'hi' });
      if (!this.mine.host && performance.now() - this.heard > 10_000) { this.drop(); this.lost(); }
    }, 2000);
  }

  create() { void this.enter({ t: 'create', name: cleanName(get().name), kart: get().livery, model: get().model }, !SERVER); }
  join(code: string) { void this.enter({ t: 'join', code: cleanCode(code), name: cleanName(get().name), kart: get().livery, model: get().model }); }
  /** After a page reload: take the same place again. */
  resume() {
    this.mine = seat.read();
    if (this.mine) { this.lostAt = performance.now(); this.back(); }
  }

  send = (m: ToServer) => { this.wire?.send(JSON.stringify(m)); };

  leave() { this.send({ t: 'leave' }); this.forget(); set({ link: 'off', room: null, trouble: null }); }
  close() { clearInterval(this.watch); this.drop(); }

  private forget() { this.mine = null; seat.write(null); this.drop(); }
  private drop() { this.turn++; clearTimeout(this.retry); this.wire?.close(); this.wire = null; }
  private back() {
    if (!this.mine) return;
    const { code, key, host } = this.mine;
    void this.enter({ t: 'back', code, key, name: cleanName(get().name), kart: get().livery, model: get().model }, host);
  }

  private async enter(first: ToServer, host = false) {
    this.drop();
    const { turn } = this, current = () => turn === this.turn;
    set({ link: this.mine ? 'lost' : 'joining', trouble: null, owner: host });
    const ear: Ear = {
      hear: (text) => { if (current()) { this.heard = performance.now(); this.hear(JSON.parse(text), host); } },
      gone: () => { if (current()) { this.wire = null; this.lost(); } },
    };
    try {
      const wire = await (host ? hostRoom(first, ear) : SERVER ? socket(ear) : (await import('./peer')).dial((first as { code: string }).code, ear));
      if (!current()) return wire.close();
      this.wire = wire; this.heard = performance.now();
      wire.send(JSON.stringify(first));
    } catch (why) {
      if (!current()) return;
      if (typeof why !== 'string') console.error(why);
      this.lost(typeof why === 'string' ? (why as Snag) : 'offline');
    }
  }

  private lost(why: Snag = 'offline') {
    if (!this.mine) return this.fail(WHY[why]);
    if (get().link !== 'lost') { this.lostAt = performance.now(); set({ link: 'lost' }); }
    if (performance.now() - this.lostAt > (why === 'missing' ? 25_000 : 55_000)) return this.fail(why === 'missing' ? WHY.over : 'The connection was lost.');
    this.retry = setTimeout(() => this.back(), 1000);
  }

  private fail(trouble: string) { this.forget(); set({ link: 'off', room: null, trouble }); this.on.out(); }

  private hear(m: ToPlayer, host: boolean) {
    if (m.t === 'snap') this.on.snap(m.s, m.m);
    else if (m.t === 'seat') { this.mine = { code: m.code, key: m.key, host }; seat.write(this.mine); set({ link: 'on' }); }
    else if (m.t === 'room') {
      set({ room: m.room });
      // The room was reopened while this player was still in the old race.
      if (m.room.state === 'lobby' && get().online) this.on.lobby();
      this.on.room();
    } else if (m.t === 'go') this.on.go(m.grid);
    else if (m.t === 'lobby') this.on.lobby();
    else if (m.t === 'no') this.fail(WHY[m.why]);
  }
}
