/**
 * Grows the trees with ez-tree and saves them as small GLB files, so the game does not have to
 * ship the generator and its textures. Run with: node scripts/bake-trees.mjs
 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'public/assets/trees');

const page = `<!DOCTYPE html><script type="importmap">{"imports":{
"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/",
"@dgreenheck/ez-tree":"/node_modules/@dgreenheck/ez-tree/build/ez-tree.es.js"}}</script>
<script type="module">
import * as THREE from 'three';
import { Tree } from '@dgreenheck/ez-tree';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
const shrink = async (map, size, type) => {
  if (!map.image?.complete) await new Promise((r) => { const t = setInterval(() => { if (map.image?.complete && map.image.width) { clearInterval(t); r(); } }, 50); });
  const c = document.createElement('canvas'); c.width = c.height = size;
  c.getContext('2d').drawImage(map.image, 0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.copy(map.repeat); t.userData.mimeType = type; return t;
};
window.bake = async (preset, height, tweak) => {
  const tree = new Tree(); tree.loadPreset(preset);
  const o = tree.options; new Function('o', tweak)(o); tree.generate();
  const scene = new THREE.Group();
  for (const [name, src] of [['bark', tree.branchesMesh], ['leaves', tree.leavesMesh]]) {
    const map = await shrink(src.material.map, name === 'bark' ? 256 : 512, name === 'bark' ? 'image/jpeg' : 'image/png');
    const m = new THREE.Mesh(src.geometry, new THREE.MeshStandardMaterial({ map, roughness: 0.9, color: src.material.color,
      ...(name === 'leaves' ? { alphaTest: 0.5, side: THREE.DoubleSide } : {}) }));
    m.name = name; scene.add(m);
  }
  const size = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3());
  scene.scale.setScalar(height / size.y);
  const buf = await new GLTFExporter().parseAsync(scene, { binary: true });
  const tris = scene.children.reduce((n, m) => n + m.geometry.index.count / 3, 0);
  let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return { tris, b64: btoa(s) };
};
window.ready = true;
</script>`;

const server = createServer(async (req, res) => {
  try {
    if (req.url === '/') return res.setHeader('content-type', 'text/html').end(page);
    const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(path.join(root, 'node_modules'))) return res.writeHead(404).end();
    const body = await readFile(file);
    res.setHeader('content-type', 'text/javascript').end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);

const TREES = [
  ['oak', 'Oak Medium', 11, 'o.seed=11; o.branch.sections={0:6,1:4,2:3,3:2}; o.branch.segments={0:7,1:4,2:3,3:3}; o.leaves.count=9; o.leaves.size*=1.7;'],
  ['ash', 'Ash Medium', 13, 'o.seed=5; o.branch.sections={0:6,1:4,2:3,3:2}; o.branch.segments={0:7,1:4,2:3,3:3}; o.leaves.count=8; o.leaves.size*=1.7;'],
  ['bush', 'Bush 1', 1.6, 'o.seed=2; o.branch.sections={0:3,1:3,2:2,3:2}; o.branch.segments={0:4,1:3,2:3,3:3};'],
];
const browser = await chromium.launch();
const tab = await browser.newPage();
tab.on('pageerror', (e) => console.error(e));
await tab.goto(`http://localhost:${server.address().port}/`);
await tab.waitForFunction('window.ready');
await mkdir(out, { recursive: true });
for (const [name, ...args] of TREES) {
  const { tris, b64 } = await tab.evaluate((a) => window.bake(...a), args);
  const buf = Buffer.from(b64, 'base64');
  await writeFile(path.join(out, `${name}.glb`), buf);
  console.log(name, tris, 'triangles', Math.round(buf.length / 1024), 'KB');
}
await browser.close();
server.close();
