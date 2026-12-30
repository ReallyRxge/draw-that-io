// The rooms and who is sitting in them. Works with any kind of WebSocket, so the same code
// runs on an ordinary Node.js server (server.js) and on Cloudflare (worker.js).
import { Game } from './public/js/engine.js';

const MAX_ROOMS = 200, EMPTY_ROOM_MS = 2 * 60000, MAX_MESSAGE = 64 * 1024;
// Browsers say hello every 20 seconds, but only once a minute from a background tab.
const SILENT_MS = 130000;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O: they are easy to misread

export class Rooms {
  constructor() {
    this.rooms = new Map(); // code -> { game, seats: Map(playerId -> connection), emptyTimer }
    this.connections = new Set();
  }

  newRoom() {
    let code;
    do code = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => LETTERS[n % LETTERS.length]).join(''); while (this.rooms.has(code));
    const room = { seats: new Map(), emptyTimer: null };
    room.game = new Game({ code, send: (id, m) => room.seats.get(id)?.say(m) });
    this.rooms.set(code, room);
    return room;
  }

  closeIfEmpty(room) {
    clearTimeout(room.emptyTimer);
    if (room.seats.size) return;
    // Hold the room for anyone whose phone has only just dropped off. If nobody is coming back, close it now.
    const waiting = room.game.players.some(p => !p.away);
    room.emptyTimer = setTimeout(() => { room.game.destroy(); this.rooms.delete(room.game.code); }, waiting ? EMPTY_ROOM_MS : 0);
    room.emptyTimer.unref?.();
  }

  /** Take on a new socket: anything with send(text) and close(code, reason). */
  connect(socket) {
    const c = { room: null, playerId: null, tokens: 200, last: Date.now(), gone: false };
    c.say = m => { try { socket.send(JSON.stringify(m)); } catch { /* already closed */ } };
    // Take someone off straight away rather than waiting for a dead line to finish closing.
    c.drop = (code, reason) => { this.closed(c); try { socket.close(code, reason); } catch { /* already closed */ } };
    this.connections.add(c);
    return { message: data => this.message(c, data), closed: () => this.closed(c) };
  }

  message(c, data) {
    if (c.gone) return;
    const now = Date.now();
    c.tokens = Math.min(200, c.tokens + (now - c.last) * 0.1) - 1;
    c.last = now;
    if (c.tokens < 0) return c.drop(4008, 'too many messages');
    const text = typeof data === 'string' ? data : String(data);
    if (text.length > MAX_MESSAGE) return c.drop(4009, 'message too big');
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m !== 'object' || m.t === 'ping') return;
    if (!c.room) { if (m.t === 'create' || m.t === 'join') this.enter(c, m); return; }
    const { room } = c;
    room.game.handle(c.playerId, m);
    // Anyone who left or was kicked no longer owns a seat.
    for (const [id, s] of room.seats) if (!room.game.player(id)) { room.seats.delete(id); s.room = null; }
    this.closeIfEmpty(room);
  }

  enter(c, m) {
    const fail = (msg, closed) => c.say({ t: 'refused', msg, closed });
    let room;
    if (m.t === 'create') {
      if (this.rooms.size >= MAX_ROOMS) return fail('The server is full right now. Try again in a few minutes.');
      room = this.newRoom();
    } else {
      room = this.rooms.get(String(m.code || '').toUpperCase());
      if (!room) return fail(m.resume ? 'That room has closed.' : 'No room with that code. It may have closed.', true);
    }
    const { game, seats } = room;
    const sit = (p, token) => {
      const old = seats.get(p.id);
      seats.set(p.id, c);
      c.room = room;
      c.playerId = p.id;
      if (old && old !== c) old.drop(4001, 'opened elsewhere');
      clearTimeout(room.emptyTimer);
      c.say({ t: 'welcome', code: game.code, token });
    };
    const known = typeof m.token === 'string' && game.players.find(p => p.token === m.token);
    if (known) { sit(known, m.token); game.resume(m.token); return; }
    if (m.resume) return fail('');
    const token = crypto.randomUUID();
    const { player, error } = game.join({ name: m.name, avatar: m.avatar, token });
    if (error) return fail(error);
    sit(player, token);
    game.welcome(player); // the first welcome went out before this player had a seat
  }

  closed(c) {
    if (c.gone) return;
    c.gone = true;
    this.connections.delete(c);
    const { room, playerId } = c;
    if (!room || room.seats.get(playerId) !== c) return;
    room.seats.delete(playerId);
    room.game.disconnect(playerId);
    this.closeIfEmpty(room);
  }

  /** Call every so often: lets go of phones that vanished without saying goodbye. */
  sweep() {
    const now = Date.now();
    for (const c of this.connections) if (now - c.last > SILENT_MS) c.drop(4002, 'silent');
  }

  get busy() { return this.rooms.size > 0 || this.connections.size > 0; }

  destroy() { for (const r of this.rooms.values()) { clearTimeout(r.emptyTimer); r.game.destroy(); } }
}
