import { at, HALF_WIDTH, TRACK } from './track';
import type { LevelId } from './levels';

/** Positions are given round the lap (`s`, metres) and across it (`lat`, metres right of centre). */
export type Obstacle =
  | { kind: 'cone'; s: number; lat: number }
  | { kind: 'tyres'; s: number; lat: number; r: number }
  | { kind: 'oil'; s: number; lat: number; r: number }
  | { kind: 'bump'; s: number }
  | { kind: 'rough'; s: number; end: number }
  | { kind: 'block'; s: number; lat: number }
  | { kind: 'mover'; s: number; sweep: number; period: number; phase: number };

export const CONE_R = 0.22;
/** Half length and half thickness of a concrete block. */
export const BLOCK = { hl: 1.2, hw: 0.3 };
/** Half length (across the track) and half thickness of a moving barrier. */
export const MOVER = { hl: 1.5, hw: 0.3 };
export const BUMP_HALF = 0.45;

const cones = (s: number, lat: number, count = 3, gap = 4): Obstacle[] =>
  Array.from({ length: count }, (_, i) => ({ kind: 'cone', s: s + i * gap, lat }));

/** A run of concrete blocks along one side, announced by cones, that squeezes the track. */
const narrow = (s: number, side: 1 | -1, inset: number, count = 5): Obstacle[] => [
  { kind: 'cone', s: s - 9, lat: side * (HALF_WIDTH - 0.6) },
  { kind: 'cone', s: s - 5, lat: side * (HALF_WIDTH - inset * 0.6) },
  ...Array.from({ length: count }, (_, i): Obstacle => ({
    kind: 'block', s: s + i * BLOCK.hl * 2.05, lat: side * (HALF_WIDTH - inset),
  })),
];

export const OBSTACLES: Record<LevelId, Obstacle[]> = {
  easy: [
    ...cones(55, 3.9), ...cones(140, -3.9), ...cones(425, 3.9), ...cones(545, -3.9), ...cones(900, 3.9),
  ],
  medium: [
    ...cones(50, -3.8), ...cones(925, 3.8),
    { kind: 'tyres', s: 128, lat: 3.6, r: 0.7 },
    { kind: 'tyres', s: 415, lat: -3.6, r: 0.7 },
    { kind: 'tyres', s: 585, lat: 3.4, r: 0.7 },
    { kind: 'tyres', s: 885, lat: -3.6, r: 0.7 },
    { kind: 'bump', s: 168 }, { kind: 'bump', s: 500 }, { kind: 'bump', s: 640 },
    { kind: 'oil', s: 455, lat: 1.6, r: 1.5 }, { kind: 'oil', s: 950, lat: -1.6, r: 1.5 },
  ],
  fast: [
    { kind: 'tyres', s: 58, lat: -2.8, r: 0.7 }, { kind: 'tyres', s: 82, lat: 3, r: 0.7 },
    { kind: 'oil', s: 125, lat: -1.2, r: 1.8 }, { kind: 'oil', s: 395, lat: 1.6, r: 1.8 },
    { kind: 'oil', s: 625, lat: -1.6, r: 1.8 }, { kind: 'oil', s: 885, lat: 1.8, r: 1.8 },
    { kind: 'mover', s: 160, sweep: 2.6, period: 5.5, phase: 0 },
    { kind: 'mover', s: 480, sweep: 2.8, period: 4.8, phase: 2 },
    { kind: 'mover', s: 948, sweep: 2.6, period: 5.6, phase: 1 },
    { kind: 'rough', s: 510, end: 550 }, { kind: 'rough', s: 900, end: 925 },
    ...narrow(430, 1, 2.4), ...narrow(585, -1, 2.6),
    { kind: 'bump', s: 108 }, { kind: 'bump', s: 640 }, { kind: 'bump', s: 648 }, { kind: 'bump', s: 865 },
  ],
};

export const moverLat = (o: { sweep: number; period: number; phase: number }, t: number) =>
  o.sweep * Math.sin((t / o.period) * Math.PI * 2 + o.phase);

/** Sideways span (min, max) an obstacle blocks at time `t`, or null if it can be driven over. */
export function blockedSpan(o: Obstacle, t: number): [number, number] | null {
  switch (o.kind) {
    case 'cone': return [o.lat - CONE_R, o.lat + CONE_R];
    case 'tyres': case 'oil': return [o.lat - o.r, o.lat + o.r];
    case 'block': return [o.lat - BLOCK.hw, o.lat + BLOCK.hw];
    case 'mover': { const l = moverLat(o, t); return [l - MOVER.hl, l + MOVER.hl]; }
    default: return null;
  }
}

export const place = (o: Obstacle, t = 0) =>
  at(o.s % TRACK.length, o.kind === 'mover' ? moverLat(o, t) : 'lat' in o ? o.lat : 0);
