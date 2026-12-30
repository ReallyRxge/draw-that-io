import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { createServer } from '../server.js';

// Set WONKY_URL to run these against a server that is already up, such as `npx wrangler dev`.
async function boot(t) {
  let base = process.env.WONKY_URL;
  const open = [];
  t.after(() => open.forEach(ws => ws.terminate()));
  if (!base) {
    const s = createServer();
    await new Promise(r => s.server.listen(0, r));
    base = `http://localhost:${s.server.address().port}`;
    t.after(() => { for (const c of s.wss.clients) c.terminate(); s.server.close(); });
  }
  const client = async first => {
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws'), got = [];
    open.push(ws);
    ws.on('message', d => got.push(JSON.parse(d)));
    await new Promise(r => ws.on('open', r));
    const send = m => ws.send(JSON.stringify(m));
    const until = async f => { for (let i = 0; i < 200; i++) { const m = got.findLast(f); if (m) return m; await new Promise(r => setTimeout(r, 10)); } throw new Error('timed out; got ' + JSON.stringify(got)); };
    send(first);
    return { ws, got, send, until };
  };
  return { base, client };
}

test('create, join, draw, guess, drop and resume over real sockets', async t => {
  const { client } = await boot(t);
  const a = await client({ t: 'create', name: 'Ann' });
  const { code } = await a.until(m => m.t === 'welcome');
  const b = await client({ t: 'join', code: code.toLowerCase(), name: 'Bo' });
  const { token } = await b.until(m => m.t === 'welcome');
  await a.until(m => m.players?.length === 2);
  a.send({ t: 'start' }); await a.until(m => m.choices);
  a.send({ t: 'pick', i: 0 });
  const { word } = await a.until(m => m.phase === 'drawing');
  a.send({ t: 'd', k: 'start', b: 'pen', c: '#ff0000', w: 9, x: 1, y: 2 });
  await b.until(m => m.t === 'd');
  b.ws.close(); await a.until(m => m.players?.some(p => !p.connected));
  const c = await client({ t: 'join', code, token, resume: true });
  assert.equal((await c.until(m => m.t === 'canvas')).board.ops.length, 1);
  c.send({ t: 'chat', text: word });
  assert.ok((await c.until(m => m.phase === 'reveal')).players[1].score > 0);
});

test('bad codes, junk and path tricks are refused', async t => {
  const { client, base } = await boot(t);
  const a = await client({ t: 'join', code: 'NOPE', name: 'x' });
  assert.match((await a.until(m => m.t === 'refused')).msg, /No room/);
  a.ws.send('not json'); a.ws.send('null'); a.send({ t: 'create', name: { a: 1 } });
  await a.until(m => m.t === 'welcome');
  const get = path => new Promise(r => http.get({ hostname: new URL(base).hostname, port: new URL(base).port, path }, res => { res.resume(); r(res.statusCode); }));
  assert.equal(await get('/'), 200); assert.equal(await get('/health'), 200);
  for (const p of ['/../server.js', '/%2e%2e/server.js', '/..%2fpackage.json', '/%']) assert.equal(await get(p), 404);
});

test('a kicked player loses their seat', async t => {
  const { client } = await boot(t);
  const a = await client({ t: 'create', name: 'A' });
  const { code } = await a.until(m => m.t === 'welcome');
  const b = await client({ t: 'join', code, name: 'B' });
  const s = await b.until(m => m.t === 'state' && m.players.length === 2);
  a.send({ t: 'kick', id: s.you });
  await b.until(m => m.t === 'kicked');
  await a.until(m => m.t === 'state' && m.players.length === 1);
});

test('opening the game twice moves the seat to the newer tab', async t => {
  const { client } = await boot(t);
  const a = await client({ t: 'create', name: 'A' });
  const { code, token } = await a.until(m => m.t === 'welcome');
  const closed = new Promise(r => a.ws.on('close', r));
  const b = await client({ t: 'join', code, token, resume: true });
  assert.equal(await closed, 4001);
  b.send({ t: 'settings', rounds: 7 });
  const s = await b.until(m => m.settings?.rounds === 7);
  assert.deepEqual([s.players.length, s.players[0].connected], [1, true]);
});
