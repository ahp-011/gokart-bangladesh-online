import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Textures } from './ground';
import type { TreeModel } from './trees';

export interface Assets { textures: Textures; env: THREE.DataTexture; sky: THREE.Texture; trees: TreeModel[]; bush: TreeModel }

/** Paths are relative so that the exported game runs from any folder. */
export async function loadAssets(progress: (fraction: number) => void): Promise<Assets> {
  let done = 0;
  const total = 12;
  const track = <T,>(p: Promise<T>) => p.then((v) => { progress(++done / total); return v; });
  const images = new THREE.TextureLoader(), gltf = new GLTFLoader();
  // Decode the textures inside the GLB files through <img>, as strict pages do not allow fetching blobs.
  gltf.register((parser) => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager) as never; return { name: 'image-textures' }; });
  const tex = (u: string) => track(images.loadAsync(`assets/${u}.jpg`));
  const surface = (n: string) => Promise.all(['diff', 'nor_gl', 'rough'].map((m) => tex(`ground/${n}_${m}`)));
  const tree = (n: string) => track(gltf.loadAsync(`assets/trees/${n}.glb`)).then(({ scene }): TreeModel => {
    scene.updateMatrixWorld(true);
    return { bark: scene.getObjectByName('bark') as THREE.Mesh, leaves: scene.getObjectByName('leaves') as THREE.Mesh };
  });
  const [asphalt, dirt, grass, env, sky, bush, ...trees] = await Promise.all([
    surface('asphalt_track'), surface('park_dirt'), tex('ground/leafy_grass_diff'), track(new HDRLoader().loadAsync('assets/sky/sky_1k.hdr')),
    tex('sky/sky_4k'), tree('bush'), tree('oak'), tree('ash'),
  ]);
  try { await Promise.all([document.fonts.load('italic 800 100px "Barlow Condensed"'), document.fonts.ready]); } catch { /* falls back to sans-serif */ }
  env.mapping = THREE.EquirectangularReflectionMapping;
  sky.colorSpace = THREE.SRGBColorSpace;
  return { textures: { asphalt, dirt, grass }, env, sky, trees, bush };
}
