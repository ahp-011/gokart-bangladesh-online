import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Beat } from '../src/game/beat';
import { SUN, shiver, steady } from '../src/game/steady';

const spread = (a: number[]) => Math.max(...a) - Math.min(...a);
/** Steps for a screen of `hz`, whose times are reported with an error of up to `wobble` seconds. */
function steps(hz: number, seconds: number, wobble = 0, skip: (i: number) => boolean = () => false) {
  const b = new Beat(), out: number[] = []; let seed = 1;
  for (let i = 0; i < seconds * hz; i++) if (!skip(i)) { seed = (seed * 16807) % 2147483647; out.push(b.next(5 + i / hz + (seed / 2147483647 - 0.5) * 2 * wobble)); }
  return { b, out };
}

describe('even steps', () => {
  for (const hz of [60, 75, 100, 120, 144]) it(`gives even steps at ${hz} refreshes a second`, () => {
    const { b, out } = steps(hz, 10, 0.0005), late = out.slice(-hz * 5);
    expect(b.refresh).toBeCloseTo(1 / hz, 4);
    expect(spread(late)).toBeLessThan(0.0002);
    expect(late.reduce((a, c) => a + c)).toBeCloseTo(5, 2);
  });
  it('keeps the right time when refreshes are missed', () => {
    const { out } = steps(60, 10, 0.0005, (i) => i % 7 === 3);
    expect(out.reduce((a, c) => a + c)).toBeCloseTo(10, 1);
    expect(out.slice(100).every((d) => Math.abs(d * 60 - Math.round(d * 60)) < 0.02)).toBe(true);
  });
  it('is not fooled into a slower screen by a slow computer', () => {
    expect(steps(30, 10).b.refresh).toBeCloseTo(1 / 60, 5);
  });
  it('follows a screen that changes its pace', () => {
    const b = new Beat(); let t = 1, sum = 0; b.next(t);
    for (let i = 0; i < 500; i++) { const d = 0.012 + 0.009 * Math.abs(Math.sin(i * 0.7)); t += d; sum += b.next(t); }
    expect(sum).toBeCloseTo(t - 1, 1);
  });
  it('passes on a long gap', () => { const b = new Beat(); b.next(1); expect(b.next(9)).toBeCloseTo(8, 3); });
});

describe('steady shadows', () => {
  it('keeps every shadow pixel in place while the camera moves', () => {
    const right = new THREE.Vector3(0, 1, 0).cross(SUN).normalize(), up = new THREE.Vector3().crossVectors(SUN, right), pixel = 84 / 2048;
    const post = new THREE.Vector3(3.3, 0, -7.7), off: number[] = [];
    for (let i = 0; i < 200; i++) {
      const p = steady(new THREE.Vector3(i * 0.137, 0, i * 0.071), SUN, pixel), d = post.clone().sub(p);
      for (const axis of [right, up]) { const v = d.dot(axis) / pixel; off.push(((v % 1) + 1.5) % 1 ); }
    }
    const [x, y] = [off.filter((_, i) => i % 2 === 0), off.filter((_, i) => i % 2)];
    expect(Math.max(spread(x), spread(y))).toBeLessThan(1e-6);
  });
  it('moves the shadows by less than a pixel', () => {
    const p = new THREE.Vector3(12.34, 0, 56.78);
    expect(steady(p.clone(), SUN, 0.04).distanceTo(p)).toBeLessThan(0.03);
  });
  it('shakes smoothly and by a small amount', () => {
    const v = Array.from({ length: 6000 }, (_, i) => shiver(i / 1000, 2));
    expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(0.5);
    expect(Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i])))).toBeLessThan(0.05);
  });
});
