import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Host, answer, type Wire } from '../src/net/host';
import type { ToPlayer, ToServer } from '../src/net/protocol';

/** Someone connected to the host, who remembers all they are told. */
function guest(host: Host, own = false) {
  const news: ToPlayer[] = [];
  let closed = false;
  const wire: Wire = { send: (text) => news.push(JSON.parse(text)), close: () => { closed = true; }, waiting: () => 0, own };
  const ear = answer(wire, () => host);
  return { news, ear, say: (m: ToServer) => ear.hear(JSON.stringify(m)), get closed() { return closed; }, last: <T extends ToPlayer['t']>(t: T) => news.filter((m): m is Extract<ToPlayer, { t: T }> => m.t === t).at(-1) };
}
const pass = (host: Host, seconds: number, each = () => {}) => { for (let i = 0; i < seconds; i++) { vi.advanceTimersByTime(1000); each(); host.tick(); } };

describe('a room in a player’s browser', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('keeps its host while their hidden tab says nothing', () => {
    const host = new Host('TESTS', 12_000), me = guest(host, true);
    me.say({ t: 'create', name: 'Rahim', kart: 0 });
    pass(host, 600);
    const friend = guest(host);
    friend.say({ t: 'join', code: 'TESTS', name: 'Karim', kart: 1 });
    const room = friend.last('room')!.room;
    expect(room.players.map((p) => p.name)).toEqual(['Rahim', 'Karim']);
    expect(room.host).toBe(me.last('room')!.room.you);
  });

  it('lets go of a friend who falls silent, and keeps one who does not', () => {
    const host = new Host('TESTS', 12_000), me = guest(host, true), quiet = guest(host), here = guest(host);
    me.say({ t: 'create', name: 'Rahim', kart: 0 });
    quiet.say({ t: 'join', code: 'TESTS', name: 'Karim', kart: 1 });
    here.say({ t: 'join', code: 'TESTS', name: 'Selim', kart: 2 });
    pass(host, 14, () => here.say({ t: 'hi' }));
    expect([quiet.closed, here.closed]).toEqual([true, false]);
  });

  it('takes friends back after the host reloads the page, but only then', () => {
    const before = new Host('TESTS', 12_000), friend = guest(before);
    friend.say({ t: 'join', code: 'TESTS', name: 'Karim', kart: 1 });
    const back: ToServer = { t: 'back', code: 'TESTS', key: friend.last('seat')!.key, name: 'Karim', kart: 1 };
    const stranger = guest(new Host('TESTS', 12_000)), returning = guest(new Host('TESTS', 12_000, true));
    stranger.say(back); returning.say(back);
    expect(stranger.last('no')?.why).toBe('gone');
    expect(returning.last('room')?.room.players[0].name).toBe('Karim');
  });

  it('ignores nonsense, and turns away a seventh player', () => {
    const host = new Host('TESTS', 12_000), all = Array.from({ length: 7 }, () => guest(host));
    for (const text of ['', '{', 'null', '[]', '{"t":"start"}', 'x'.repeat(5000)]) all[0].ear.hear(text);
    expect(all[0].news).toEqual([]);
    all.forEach((g, i) => g.say({ t: 'join', code: 'TESTS', name: `P${i}`, kart: i }));
    expect(all.map((g) => g.last('no')?.why)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, 'full']);
  });
});
