import * as THREE from 'three';

/** A friend's name floating over their kart. `userData.wide` is its width for a height of 1. */
export function nameTag(name: string) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, font = "600 54px 'Barlow Condensed', 'Arial Narrow', sans-serif";
  g.font = font;
  // Resizing a canvas forgets its font, so measure first.
  const width = Math.ceil(g.measureText(name).width) + 44;
  c.width = width; c.height = 76;
  g.fillStyle = '#141414'; g.beginPath(); g.roundRect(0, 0, c.width, c.height, 12); g.fill();
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffc80b';
  g.fillText(name, c.width / 2, c.height / 2 + 3);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false, depthWrite: false }));
  sprite.position.y = 1.72; sprite.renderOrder = 6; sprite.userData.wide = c.width / c.height;
  return sprite;
}
