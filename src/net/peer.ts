import { Peer, type DataConnection } from 'peerjs';
import type { Ear, Wire } from './host';

/**
 * Connects browsers straight to each other, wherever they are. A public matchmaking service introduces them by room
 * code; after that the race itself no longer passes through it.
 */

/** `offline`: no matchmaking service. `missing`: nobody has that room open. `blocked`: the two networks refuse a direct connection. `taken`: the code is in use. */
export type Snag = 'offline' | 'missing' | 'blocked' | 'taken';

/** Another matchmaking service, as `https://host:port/path` of a PeerServer. */
const MATCHMAKER = process.env.NEXT_PUBLIC_MATCHMAKER;
/** Extra STUN or TURN servers, as a JSON list of RTCIceServer. A TURN server lets the strictest networks take part. */
const ICE = process.env.NEXT_PUBLIC_ICE;

const name = (code: string) => `gokart-bangladesh-${code.toLowerCase()}`;
const quiet = () => {};

function options() {
  // PeerJS's own list ends with a TURN relay that no longer exists, so there is none unless NEXT_PUBLIC_ICE names one.
  const ice: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, ...(ICE ? JSON.parse(ICE) : [])];
  const at = MATCHMAKER ? new URL(MATCHMAKER) : null;
  return { debug: 0, config: { iceServers: ice }, ...(at ? { host: at.hostname, port: Number(at.port) || (at.protocol === 'https:' ? 443 : 80), path: at.pathname, secure: at.protocol === 'https:' } : {}) };
}

/** Signs in to the matchmaking service. */
function signIn(id: string): Promise<Peer> {
  return new Promise((done, fail) => {
    const peer = new Peer(id, options());
    const stop = (why: Snag) => { clearTimeout(late); peer.destroy(); fail(why); };
    const late = setTimeout(() => stop('offline'), 12_000);
    peer.once('error', (e) => stop(e.type === 'unavailable-id' ? 'taken' : 'offline'));
    peer.once('open', () => { clearTimeout(late); peer.removeAllListeners('error'); peer.on('error', quiet); done(peer); });
  });
}

const wrap = (c: DataConnection, close: () => void): Wire => ({
  send: (text) => { if (c.open) void c.send(text); },
  close,
  waiting: () => c.dataChannel?.bufferedAmount ?? 0,
});

/**
 * Makes a room findable by its code. `greet` meets everyone who connects. Call `keep` about every five seconds, from
 * something that keeps time in a hidden tab: the host is often in another tab, sending the code to friends.
 */
export async function invite(code: string, greet: (wire: Wire) => Ear): Promise<{ keep: () => void; stop: () => void }> {
  const peer = await signIn(name(code));
  peer.on('connection', (c) => {
    const ear = greet(wrap(c, () => c.close()));
    c.on('error', quiet);
    c.on('data', (text) => ear.hear(text as string));
    c.on('close', () => ear.gone());
  });
  return {
    keep() {
      if (peer.destroyed) return;
      // Races go on without the matchmaking service, but new friends need it, so sign in again whenever it drops us.
      if (peer.disconnected) peer.reconnect();
      // PeerJS sends this itself, but on a timer that browsers slow down until the service gives up on us.
      else if (peer.open) peer.socket.send({ type: 'HEARTBEAT' });
    },
    stop: () => peer.destroy(),
  };
}

/** Connects to the room with this code. */
export async function dial(code: string, ear: Ear): Promise<Wire> {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  const peer = await signIn(`gokart-guest-${id}`);
  return new Promise((done, fail) => {
    const c = peer.connect(name(code), { serialization: 'raw', reliable: true });
    let open = false;
    const stop = (why: Snag) => { if (open) return; clearTimeout(late); peer.destroy(); fail(why); };
    const late = setTimeout(() => stop('blocked'), 20_000);
    peer.on('error', (e) => { if (e.type === 'peer-unavailable') stop('missing'); });
    c.on('error', () => stop('blocked'));
    c.on('data', (text) => ear.hear(text as string));
    c.on('close', () => { if (open) { peer.destroy(); ear.gone(); } else stop('blocked'); });
    c.on('open', () => {
      open = true; clearTimeout(late);
      // A moment's grace lets the last message out, such as saying goodbye.
      done(wrap(c, () => { setTimeout(() => peer.destroy(), 300); }));
    });
  });
}
