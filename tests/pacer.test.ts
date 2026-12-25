import { describe, expect, it } from 'vitest';
import { Pacer } from '../src/game/pacer';

/** Runs a computer that needs `fixed` seconds a frame plus `pixels` seconds at full sharpness, on a 60 Hz screen. */
function play(p: Pacer, seconds: number, fixed: number, pixels: number, floor = 1 / 60) {
  const seen: number[] = [];
  for (let t = 0; t < seconds;) { const dt = Math.max(floor, fixed + pixels * p.scale ** 2); p.frame(dt); t += dt; if (seen.at(-1) !== p.scale) seen.push(p.scale); }
  return seen;
}

describe('graphics that adapt', () => {
  it('leaves a fast computer alone, even with the odd hiccup', () => {
    const p = new Pacer();
    for (let i = 0; i < 20; i++) { play(p, 3, 0.004, 0.006); p.frame(0.3); p.frame(5); }
    expect([p.scale, p.heavy]).toEqual([1, false]);
  });
  it('softens the picture just enough on a slower one', () => {
    const p = new Pacer(), seen = play(p, 30, 0.006, 0.02);
    expect(seen).toEqual([1, 0.85]);
    expect(p.heavy).toBe(false);
  });
  it('asks for fewer effects when softening is not enough', () => {
    const p = new Pacer();
    play(p, 30, 0.02, 0.06);
    expect([p.scale, p.heavy]).toEqual([0.6, true]);
  });
  it('gives sharpness back when it does not help', () => {
    const p = new Pacer();
    play(p, 30, 0.06, 0.0005);
    expect([p.scale, p.heavy]).toEqual([1, true]);
  });
  it('accepts a computer that is limited to 30 frames a second', () => {
    const p = new Pacer();
    play(p, 30, 0.004, 0.004, 1 / 30);
    expect([p.scale, p.heavy]).toEqual([1, false]);
  });
});
