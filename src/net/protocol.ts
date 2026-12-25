import type { KartInput } from '../sim/kart';
import type { LevelId } from '../sim/levels';
import type { Snap } from '../sim/race';

export const SEATS = 6;
/** No letters or digits that are easily mistaken for each other. */
export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;
export const NAME_LENGTH = 14;
/** Steps between two snapshots of the race: 20 a second. */
export const SNAP_EVERY = 6;

export const cleanCode = (s: string) => s.toUpperCase().split('').filter((c) => CODE_LETTERS.includes(c)).join('').slice(0, CODE_LENGTH);
/** Printable text on one line, short enough for the race board. */
export const cleanName = (s: unknown) => [...String(s ?? '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim()].slice(0, NAME_LENGTH).join('').trim() || 'Racer';

export interface Player {
  id: number; name: string;
  /** Index into LIVERIES; no two players share one. */
  kart: number;
  /** Index into MODELS. */
  model: number;
  /** False while their connection is down. */
  here: boolean;
}

export interface RoomInfo {
  code: string; you: number; host: number;
  level: LevelId;
  laps: number;
  /** Computer drivers take the free karts. */
  fill: boolean;
  players: Player[];
  /** `done` once every player has finished; the host can then start the next race. */
  state: 'lobby' | 'racing' | 'done';
}

export interface Grid {
  level: LevelId;
  /** Missing from a host with an older copy of the game, like `models`. */
  laps?: number;
  /** Your kart in this race, or -1 if you joined after the start. */
  me: number;
  /** How many karts, counted from the first, are driven by people. */
  humans: number;
  names: string[]; karts: number[];
  models?: number[];
}

export type ToServer =
  | { t: 'create'; name: string; kart: number; model?: number }
  | { t: 'join'; code: string; name: string; kart: number; model?: number }
  /** Take your seat again after the connection dropped. The name and kart help if the room had to be reopened. */
  | { t: 'back'; code: string; key: string; name: string; kart: number; model?: number }
  /** Still here. */
  | { t: 'hi' }
  | { t: 'set'; kart?: number; model?: number; level?: LevelId; laps?: number; fill?: boolean }
  | { t: 'start' } | { t: 'lobby' } | { t: 'leave' }
  /** Controls held from step `n` on. `r` puts the kart back on the track. */
  | { t: 'in'; n: number; i: [number, number, number, number]; r?: 1 };

export type ToPlayer =
  | { t: 'seat'; code: string; key: string }
  | { t: 'room'; room: RoomInfo }
  | { t: 'go'; grid: Grid }
  | { t: 'lobby' }
  /** `m`: how many steps early your latest controls arrived; negative means late. */
  | { t: 'snap'; s: Snap; m?: number }
  | { t: 'no'; why: Refusal };

/** `gone`: your seat no longer exists. `over`: whoever made the room closed it. */
export type Refusal = 'missing' | 'full' | 'busy' | 'gone' | 'over';

const unit = (v: unknown, low: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(low, Math.min(1, v)) : 0);
export const packInput = (i: KartInput): [number, number, number, number] => [Math.round(i.steer * 50) / 50, Math.round(i.throttle * 20) / 20, Math.round(i.brake * 20) / 20, i.drift ? 1 : 0];
export const unpackInput = (a: unknown): KartInput => {
  const v = Array.isArray(a) ? a : [];
  return { steer: unit(v[0], -1), throttle: unit(v[1], 0), brake: unit(v[2], 0), drift: v[3] === 1 };
};
