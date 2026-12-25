import { describe, expect, it } from 'vitest';
import { Pacer } from '../src/game/pacer';

/** Plays on a computer that needs `work(pacer)` seconds a frame. As in a browser, a frame waits for a refresh of the screen. */
function play(p: Pacer, seconds: number, work: (p: Pacer) => number, hz = 60) {
  const seen = [p.scale]; let owed = 0, shown = 0, frames = 0;
  for (let t = 0; t < seconds;) {
    owed += Math.max(work(p), 1 / hz);
    const next = Math.ceil(owed * hz - 1e-6) / hz, dt = next - shown;
    p.frame(dt, 1 / hz); shown = next; t += dt;
    if (t > seconds - 2) frames++;
    if (seen.at(-1) !== p.scale) seen.push(p.scale);
  }
  return { seen, fps: frames / 2 };
}
/** `fixed` seconds, `pixels` seconds at full sharpness and `soft` seconds for the contact shadows. */
const needs = (fixed: number, pixels: number, soft = 0) => (p: Pacer) => fixed + (pixels + (p.soft ? soft : 0)) * p.scale ** 2;

describe('graphics that adapt', () => {
  it('leaves a fast computer alone, even with the odd hiccup', () => {
    const p = new Pacer();
    for (let i = 0; i < 20; i++) { play(p, 3, needs(0.004, 0.006)); p.frame(0.3); p.frame(5); }
    expect([p.scale, p.soft, p.heavy]).toEqual([1, true, false]);
  });
  it('does not accept 50 pictures a second on a screen that shows 60', () => {
    const p = new Pacer(), { fps } = play(p, 20, needs(0.004, 0.012, 0.004));
    expect(fps).toBeGreaterThan(58);
    expect([p.scale, p.soft, p.heavy]).toEqual([0.9, true, false]);
  });
  it('drops the contact shadows before the picture gets really soft', () => {
    const p = new Pacer(), { fps } = play(p, 20, needs(0.004, 0.0145, 0.005));
    expect(fps).toBeGreaterThan(58);
    expect([p.scale, p.soft]).toEqual([0.9, false]);
  });
  it('finds the smooth step within a few seconds', () => {
    const p = new Pacer();
    expect(play(p, 6, needs(0.003, 0.026, 0.004)).fps).toBeGreaterThan(58);
  });
  it('keeps a sharp picture on a fast screen once past 60', () => {
    const p = new Pacer(), { fps } = play(p, 20, needs(0.004, 0.0085, 0.002), 144);
    expect(fps).toBeGreaterThan(75);
    expect(p.scale).toBeGreaterThanOrEqual(0.8);
    expect(p.heavy).toBe(false);
  });
  it('still reaches 60 on a fast screen', () => {
    const p = new Pacer();
    expect(play(p, 20, needs(0.004, 0.024, 0.004), 100).fps).toBeGreaterThan(58);
  });
  it('asks for fewer effects when softening is not enough', () => {
    const p = new Pacer();
    play(p, 30, needs(0.02, 0.06));
    expect([p.scale, p.heavy]).toEqual([0.6, true]);
  });
  it('gives the picture back when less work does not help', () => {
    const p = new Pacer();
    play(p, 30, needs(0.06, 0.0005));
    expect([p.scale, p.soft, p.heavy]).toEqual([1, true, true]);
  });
  it('accepts a computer that is limited to 30 frames a second', () => {
    const p = new Pacer();
    play(p, 30, () => 1 / 30);
    expect([p.scale, p.soft, p.heavy]).toEqual([1, true, false]);
  });
});
