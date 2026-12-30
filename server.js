// Serves the game's files and runs the rooms. Everything lives in memory: no database, no accounts.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomInt, randomUUID } from 'node:crypto';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Game } from './public/js/engine.js';

const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const MAX_ROOMS = 200, EMPTY_ROOM_MS = 10 * 60000, PING_MS = 25000;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O: they are easy to misread

export function createServer() {
  const rooms = new Map(); // code -> { game, sockets: Map(playerId -> ws), emptyTimer }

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
  const say = (ws, m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };

  function newRoom() {
    let code;
    do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
    const room = { sockets: new Map(), emptyTimer: null };
    room.game = new Game({ code, send: (id, m) => say(room.sockets.get(id), m) });
    rooms.set(code, room);
    return room;
  }

  function closeIfEmpty(room) {
    clearTimeout(room.emptyTimer);
    if (room.sockets.size) return;
    room.emptyTimer = setTimeout(() => { room.game.destroy(); rooms.delete(room.game.code); }, room.game.players.length ? EMPTY_ROOM_MS : 0);
    room.emptyTimer.unref();
  }

  function enter(ws, m) {
    const fail = msg => say(ws, { t: 'refused', msg });
    let room;
    if (m.t === 'create') {
      if (rooms.size >= MAX_ROOMS) return fail('The server is full right now. Try again in a few minutes.');
      room = newRoom();
    } else {
      room = rooms.get(String(m.code || '').toUpperCase());
      if (!room) return fail('No room with that code. Check it, or create a new room.');
    }
    const { game, sockets } = room;
    const attach = (p, token) => {
      const old = sockets.get(p.id);
      sockets.set(p.id, ws);
      if (old && old !== ws) old.close(4001, 'opened elsewhere');
      ws.room = room;
      ws.playerId = p.id;
      clearTimeout(room.emptyTimer);
      say(ws, { t: 'welcome', code: game.code, token });
    };
    const known = typeof m.token === 'string' && game.players.find(p => p.token === m.token);
    if (known) {
      attach(known, m.token);
      game.resume(m.token);
      return;
    }
    if (m.resume) return fail('');
    const token = randomUUID();
    const { player, error } = game.join({ name: m.name, avatar: m.avatar, token });
    if (error) return fail(error);
    attach(player, token);
    game.welcome(player); // the first welcome went out before this socket was attached
  }

  wss.on('connection', ws => {
    ws.alive = true;
    ws.tokens = 200;
    ws.last = Date.now();
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', data => {
      const now = Date.now();
      ws.tokens = Math.min(200, ws.tokens + (now - ws.last) * 0.1) - 1;
      ws.last = now;
      if (ws.tokens < 0) return ws.close(4008, 'too many messages');
      let m;
      try { m = JSON.parse(data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (!ws.room) { if (m.t === 'create' || m.t === 'join') enter(ws, m); return; }
      const { room, playerId } = ws;
      room.game.handle(playerId, m);
      // Anyone who left or was kicked no longer owns a seat.
      for (const [id, s] of room.sockets) if (!room.game.player(id)) { room.sockets.delete(id); s.room = null; }
      closeIfEmpty(room);
    });
    ws.on('close', () => {
      const { room, playerId } = ws;
      if (!room || room.sockets.get(playerId) !== ws) return;
      room.sockets.delete(playerId);
      room.game.disconnect(playerId);
      closeIfEmpty(room);
    });
  });

  const pings = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, PING_MS);
  server.on('close', () => { clearInterval(pings); for (const r of rooms.values()) { clearTimeout(r.emptyTimer); r.game.destroy(); } });
  return { server, wss, rooms };
}

export function start() {
  const port = process.env.PORT || process.env.SERVER_PORT || 3000;
  createServer().server.listen(port, '0.0.0.0', () => console.log(`Wonky is running on port ${port}`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) start();
