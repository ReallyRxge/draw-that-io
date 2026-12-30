// The game on Cloudflare. The files in public/ are served for us; this handles live connections.
import { DurableObject } from 'cloudflare:workers';
import { Rooms } from './rooms.js';

const TICK_MS = 30000;

// One long-lived object holds every room, so everyone in a room meets in the same place.
export class GameHost extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rooms = new Rooms();
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    const seat = this.rooms.connect(server);
    server.addEventListener('message', e => seat.message(e.data));
    server.addEventListener('close', () => { seat.closed(); try { server.close(); } catch { /* already closed */ } });
    server.addEventListener('error', () => seat.closed());
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  // Cloudflare clears idle objects from memory after a minute or so. Ticking while a room is open
  // keeps it alive when everyone's phone is asleep, such as while the host is sending the link.
  async alarm() {
    this.rooms.sweep();
    if (this.rooms.busy) await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/health') return new Response('ok');
    if (pathname !== '/ws') return new Response('Not found', { status: 404 });
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket only', { status: 426 });
    return env.GAME.get(env.GAME.idFromName('all'), { locationHint: 'weur' }).fetch(request);
  },
};
