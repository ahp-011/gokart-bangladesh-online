import * as THREE from 'three';

/** Direction towards the sun. */
export const SUN = new THREE.Vector3(Math.cos(0.623) * 0.66, 0.752, Math.sin(0.623) * 0.66).normalize();

/**
 * Moves the point that the sun's shadows are drawn around onto a grid of whole shadow pixels, as the sun sees them.
 * Without this, the edge of every shadow crawls while the camera moves.
 */
export function steady(point: THREE.Vector3, sun: THREE.Vector3, pixel: number) {
  const right = new THREE.Vector3(0, 1, 0).cross(sun).normalize(), up = new THREE.Vector3().crossVectors(sun, right);
  const x = Math.round(point.dot(right) / pixel) * pixel, y = Math.round(point.dot(up) / pixel) * pixel, z = point.dot(sun);
  return point.set(0, 0, 0).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(sun, z);
}

/** A small, smooth shake between about -0.5 and 0.5. Unlike a random number per frame, it looks the same at any speed. */
export const shiver = (time: number, seed: number) =>
  0.25 * Math.sin(time * 61 + seed * 1.7) + 0.15 * Math.sin(time * 97 + seed * 4.1) + 0.1 * Math.sin(time * 139 + seed * 2.3);
