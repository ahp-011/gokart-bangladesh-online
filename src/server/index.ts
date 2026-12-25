import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { WebSocketServer, type WebSocket } from 'ws';
import { Host, answer, newCode } from '../net/host';
import { cleanCode } from '../net/protocol';

/** Serves the game's files and runs the rooms, all on one port. */
declare const __dirname: string;
const PORT = Number(process.env.PORT) || 3000;
const SITE = path.resolve(process.env.SITE ?? path.join(__dirname, 'site'));
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 200;

// --- Files
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream',
};
const packed = new Map<string, { time: number; data: Buffer }>();

async function files(req: IncomingMessage, res: ServerResponse) {
  const end = (code: number, text: string) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }).end(text); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return end(405, 'Only GET is allowed');
  let name: string;
  try { name = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { return end(400, 'Bad address'); }
  if (name === '/health') return end(200, 'ok');
  if (name.endsWith('/')) name += 'index.html';
  const file = path.join(SITE, name);
  if (!file.startsWith(SITE + path.sep) || name.includes('\0')) return end(404, 'Not found');
  try {
    const info = await stat(file);
    if (!info.isFile()) return end(404, 'Not found');
    const ext = path.extname(file), time = info.mtimeMs, tag = `"${info.size.toString(36)}-${Math.round(time).toString(36)}"`;
    const head: Record<string, string> = {
      'content-type': TYPES[ext] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', etag: tag,
      // Names of built files change with their content, so browsers may keep them for good.
      'cache-control': name.startsWith('/_next/static/') ? 'public, max-age=31536000, immutable' : ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head).end(); return; }
    let data: Buffer;
    if (/\.(html|js|css|glb|hdr)$/.test(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding']))) {
      let entry = packed.get(file);
      if (!entry || entry.time !== time) packed.set(file, (entry = { time, data: gzipSync(await readFile(file)) }));
      data = entry.data; head['content-encoding'] = 'gzip'; head.vary = 'accept-encoding';
    } else data = await readFile(file);
    res.writeHead(200, { ...head, 'content-length': data.length }).end(req.method === 'HEAD' ? undefined : data);
  } catch { end(404, 'Not found'); }
}

// --- Rooms
const rooms = new Map<string, Host>();
const server = createServer((req, res) => { void files(req, res); });
const wss = new WebSocketServer({ server, path: '/friends', maxPayload: 1024, perMessageDeflate: false });
const alive = new WeakSet<WebSocket>();

wss.on('connection', (ws) => {
  const ear = answer({ send: (text) => { if (ws.readyState === 1) ws.send(text); }, close: () => ws.close(), waiting: () => ws.bufferedAmount }, (m) => {
    if (m.t !== 'create') return rooms.get(cleanCode(String(m.code))) ?? (m.t === 'join' ? 'missing' : 'gone');
    if (rooms.size >= MAX_ROOMS) return 'busy';
    let code: string;
    do code = newCode(); while (rooms.has(code));
    const host = new Host(code);
    rooms.set(code, host);
    return host;
  });
  alive.add(ws);
  ws.on('pong', () => alive.add(ws));
  ws.on('error', () => ws.terminate());
  ws.on('message', (raw) => ear.hear(raw.toString()));
  ws.on('close', () => ear.gone());
});

setInterval(() => {
  for (const [code, host] of rooms) {
    try { host.tick(); } catch (e) { console.error(`Room ${code} closed after an error:`, e); host.close(); rooms.delete(code); continue; }
    if (host.room.empty) rooms.delete(code);
  }
}, 1000 / 60);

// Unanswered pings reveal dead connections.
setInterval(() => wss.clients.forEach((ws) => { if (!alive.has(ws)) return ws.terminate(); alive.delete(ws); ws.ping(); }), 15_000);

wss.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use, perhaps by another copy of the game. Close that, or set PORT to another number.` : e);
  process.exit(1);
});
server.listen(PORT, () => console.log(`GoKart is running on http://localhost:${PORT}`));
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => { wss.clients.forEach((ws) => ws.close(1012)); server.close(); setTimeout(() => process.exit(0), 300); });
