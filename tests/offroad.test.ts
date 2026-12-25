import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { kit } from '../src/game/offroad';
import { MODELS, cleanModel } from '../src/sim/models';

describe('kinds of kart', () => {
  for (const model of [1, 2]) it(`builds the ${MODELS[model]} soundly and to the size of the race kart`, () => {
    const k = kit(model), box = new THREE.Box3();
    const wheels = [k.front, k.rear].flatMap((a) => [a.tyre, a.rim]), shapes = [...k.body, ...k.under].map((p) => p.shape);
    let triangles = 0;
    for (const g of [...shapes, ...wheels, k.shaft, k.hoop]) {
      for (const name of ['position', 'normal']) expect([...g.attributes[name].array].every(Number.isFinite)).toBe(true);
      triangles += (g.index?.count ?? g.attributes.position.count) / 3 * (wheels.includes(g) ? 2 : 1);
    }
    for (const g of shapes) box.expandByObject(new THREE.Mesh(g));
    for (const a of [k.front, k.rear]) {
      a.tyre.computeBoundingBox();
      // Tyres touch the ground and stay inside the width that the race treats as the kart.
      expect(a.tyre.boundingBox!.max.y).toBeGreaterThan(a.r * 0.97); expect(a.tyre.boundingBox!.max.y).toBeLessThan(a.r * 1.03);
      expect(a.z + a.tyre.boundingBox!.max.z).toBeLessThan(0.76);
    }
    expect(box.min.y).toBeGreaterThan(0.05);
    expect(box.max.x - box.min.x).toBeLessThan(2.4);
    expect(triangles).toBeLessThan(32000);
  });
  it('falls back to the race kart for anything unknown', () => {
    expect([0, 1, 2, 3, -1, 1.5, '1', null, undefined].map(cleanModel)).toEqual([0, 1, 2, 0, 0, 0, 0, 0, 0]);
  });
});
