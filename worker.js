// The game on Cloudflare. The files in public/ are served for us; this handles live connections.
import { DurableObject } from 'cloudflare:workers';
import { Rooms } from './rooms.js';
import { Helper, HelpError } from './help.js';

const TICK_MS = 30000;

// One long-lived object holds every room, so everyone in a room meets in the same place.
// Each update gets a new one: an open tab can keep the old one, and its old rules, running for a long time.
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

// Asks the AI, and keeps every answer for good: the free daily allowance only goes on words it has not seen.
export class HelpStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.helper = new Helper({
      run: (model, input) => env.AI.run(model, input),
      load: key => ctx.storage.get(key),
      save: (key, value) => ctx.storage.put(key, value),
    });
  }

  async fetch(request) {
    const { pathname, searchParams } = new URL(request.url), word = searchParams.get('word') || '';
    try {
      if (pathname === '/help/tips') return Response.json(await this.helper.tips(word));
      const pic = await this.helper.outline(word, Number(searchParams.get('v') || 1));
      return new Response(pic, { headers: { 'content-type': pic[0] === 0x89 ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=86400' } });
    } catch (e) {
      if (!(e instanceof HelpError)) console.error(e);
      return Response.json({ error: e instanceof HelpError ? e.message : 'something went wrong' }, { status: e.status || 500 });
    }
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/health') return new Response('ok');
    if (pathname === '/help/tips' || pathname === '/help/outline') return env.HELP.get(env.HELP.idFromName('all'), { locationHint: 'weur' }).fetch(request);
    if (pathname !== '/ws') return new Response('Not found', { status: 404 });
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket only', { status: 426 });
    return env.GAME.get(env.GAME.idFromName(env.VERSION.id), { locationHint: 'weur' }).fetch(request);
  },
};
