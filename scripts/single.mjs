/** Packs the whole game into gokart-bangladesh.html, which opens with a double-click. Run with: npm run build:single */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'vite';

const root = path.resolve(import.meta.dirname, '..'), pub = path.join(root, 'public');
const shim = `import { createElement, lazy, Suspense } from 'react';
export default (load) => { const Part = lazy(() => load().then((m) => ({ default: m.default ?? m }))); return (p) => createElement(Suspense, { fallback: null }, createElement(Part, p)); };`;

const { output } = await build({
  root, configFile: false, publicDir: false, logLevel: 'error',
  // The browser has no `process`, so every setting is written in here.
  define: {
    'process.env.NODE_ENV': '"production"',
    ...Object.fromEntries(['NEXT_PUBLIC_GAME_SERVER', 'NEXT_PUBLIC_MATCHMAKER', 'NEXT_PUBLIC_ICE'].map((k) => [`process.env.${k}`, JSON.stringify(process.env[k] ?? '')])),
  },
  resolve: { alias: { '@': path.join(root, 'src') } },
  plugins: [{ name: 'next-dynamic', enforce: 'pre', resolveId: (id) => (id === 'next/dynamic' ? '\0dynamic' : null), load: (id) => (id === '\0dynamic' ? shim : null) }],
  build: {
    write: false, modulePreload: false, assetsInlineLimit: () => true, cssCodeSplit: false,
    rollupOptions: { input: path.join(root, 'scripts/single-entry.tsx'), output: { format: 'iife', inlineDynamicImports: true } },
  },
}).then((r) => (Array.isArray(r) ? r[0] : r));

const js = output.filter((o) => o.type === 'chunk').map((o) => o.code).join('\n');
// The older .woff copies of the fonts are not needed.
const css = output.filter((o) => o.fileName.endsWith('.css')).map((o) => String(o.source)).join('\n').replace(/,\s*url\(["']?data:font\/woff;[^)]*\)\s*format\(["']?woff["']?\)/g, '');
const packed = {};
for (const f of await readdir(pub, { recursive: true })) if (/\.(jpg|hdr|glb)$/.test(f)) packed[f.split(path.sep).join('/')] = (await readFile(path.join(pub, f))).toString('base64');

const layout = await readFile(path.join(root, 'src/app/layout.tsx'), 'utf8'), title = layout.match(/title: '([^']+)'/)[1];
const icon = (await readFile(path.join(root, 'src/app/tabIcon.ts'), 'utf8')).match(/data:image[^']+/)[0];
const safe = (s) => s.replaceAll('</script', '<\\/script');
const file = path.join(root, 'gokart-bangladesh.html');
await writeFile(file, `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<link rel="icon" href="${icon}"><style>${css}</style></head>
<body><div id="root"></div><script>window.PACKED=${JSON.stringify(packed)}</script><script>${safe(js)}</script></body></html>
`);
console.log(`${path.basename(file)}: ${Object.keys(packed).length} assets, js ${(js.length / 1e6).toFixed(1)} MB, css ${(css.length / 1e3).toFixed(0)} KB`);
