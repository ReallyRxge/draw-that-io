// The game as an ordinary Node.js server. Everything lives in memory: no database, no accounts.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Rooms } from './rooms.js';

const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const PING_MS = 25000;

export function createServer() {
  const rooms = new Rooms();

  const server = http.createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path === '/health') return res.end('ok');
      const file = normalize(join(PUBLIC, path === '/' ? 'index.html' : path));
      if (!file.startsWith(PUBLIC.endsWith(sep) ? PUBLIC : PUBLIC + sep)) throw new Error('outside');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
    }
  });

  const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });
  wss.on('connection', ws => {
    const seat = rooms.connect(ws);
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', seat.message);
    ws.on('close', seat.closed);
  });

  const pings = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
    rooms.sweep();
  }, PING_MS);
  server.on('close', () => { clearInterval(pings); rooms.destroy(); });
  return { server, wss, rooms: rooms.rooms };
}

export function start() {
  const port = process.env.PORT || process.env.SERVER_PORT || 3000;
  createServer().server.listen(port, '0.0.0.0', () => console.log(`Wonky is running on port ${port}`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) start();
