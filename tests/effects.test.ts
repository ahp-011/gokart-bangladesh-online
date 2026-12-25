import type { BufferAttribute, Points } from 'three';
import { describe, expect, it } from 'vitest';
import { Effects } from '../src/game/effects';
import { Race } from '../src/sim/race';

describe('tyre smoke', () => {
  // One broken number is enough: the glow effect spreads it until the whole picture is empty for a frame.
  it.each([1 / 144, 1 / 60, 1 / 25])('never sends broken numbers to the graphics card, with frames of %f s', (dt) => {
    const effects = new Effects(), race = new Race('fast'), kart = race.karts[0];
    const smoke = effects.group.children.find((c): c is Points => (c as Points).isPoints)!;
    let puffs = 0;
    for (let t = 0; t < 5; t += dt) {
      kart.speed = 15; kart.slip = t < 3 ? 3 : 0; kart.x += 15 * dt;
      effects.update(race.karts, dt, 720, 50);
      for (const name of ['position', 'look']) {
        const { array } = smoke.geometry.attributes[name] as BufferAttribute;
        expect(array.every(Number.isFinite), `${name} at ${t.toFixed(2)} s`).toBe(true);
      }
      const look = (smoke.geometry.attributes.look as BufferAttribute).array;
      puffs = Math.max(puffs, look.filter((v, i) => i % 3 === 1 && v > 0).length);
    }
    expect(puffs).toBeGreaterThan(5);
  });
});
