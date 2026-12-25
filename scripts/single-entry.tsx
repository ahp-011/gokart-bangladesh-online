/** Entry of the one-file build: the same game, started without Next.js and with every asset already in the page. */
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import '../src/app/layout';
import { App } from '../src/ui/App';

const packed = (window as unknown as { PACKED: Record<string, string> }).PACKED;
THREE.Cache.enabled = true;
for (const [name, data] of Object.entries(packed)) {
  // Models and the sky light go straight into the loaders' cache; pictures are swapped for data addresses below.
  if (!name.endsWith('.jpg')) THREE.Cache.add(`file:${name}`, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
}
THREE.DefaultLoadingManager.setURLModifier((url) => (url.endsWith('.jpg') && packed[url] ? `data:image/jpeg;base64,${packed[url]}` : url));

createRoot(document.getElementById('root')!).render(<App />);
