/** Builds online/: the game with rooms on a server instead of in a player's browser. Run it with `npm start` in that folder. */
import { spawnSync } from 'node:child_process';
import { cp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'vite';

const root = path.resolve(import.meta.dirname, '..'), dir = path.join(root, 'online');
const site = spawnSync(process.execPath, ['node_modules/next/dist/bin/next', 'build'], { cwd: root, stdio: 'inherit', env: { ...process.env, NEXT_PUBLIC_GAME_SERVER: 'same' } });
if (site.status !== 0) process.exit(site.status ?? 1);
await rm(dir, { recursive: true, force: true });
await build({
  root, configFile: false, publicDir: false, logLevel: 'error',
  ssr: { noExternal: true },
  build: { ssr: path.join(root, 'src/server/index.ts'), outDir: dir, target: 'node20', rollupOptions: { output: { format: 'cjs', entryFileNames: 'server.cjs' }, external: ['bufferutil', 'utf-8-validate'] } },
});
await writeFile(path.join(dir, 'package.json'), `${JSON.stringify({ name: 'gokart-bangladesh-online', version: '1.0.0', private: true, engines: { node: '>=20' }, scripts: { start: 'node server.cjs' } }, null, 2)}\n`);
await cp(path.join(root, 'out'), path.join(dir, 'site'), { recursive: true });
