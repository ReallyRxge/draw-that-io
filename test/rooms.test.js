import test from 'node:test';
import assert from 'node:assert/strict';
import { Rooms } from '../rooms.js';

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const rooms = new Rooms();
  t.after(() => rooms.destroy());
  const join = first => {
    const got = [], seat = rooms.connect({ send: s => got.push(JSON.parse(s)), close() {} });
    seat.message(JSON.stringify(first));
    return { got, say: m => seat.message(JSON.stringify(m)), drop: () => seat.closed(), ...got.find(m => m.t === 'welcome') };
  };
  return { rooms, join, wait: s => t.mock.timers.tick(s * 1000) };
}

test('a room nobody is connected to closes after two minutes', t => {
  const { rooms, join, wait } = setup(t);
  const a = join({ t: 'create', name: 'A' });
  a.drop();
  wait(119); assert.equal(rooms.rooms.size, 1);
  wait(2); assert.equal(rooms.rooms.size, 0);
  const late = join({ t: 'join', code: a.code, token: a.token, resume: true });
  assert.equal(late.got[0].closed, true, 'the page is told the room has closed');
});

test('coming back within two minutes keeps the room', t => {
  const { rooms, join, wait } = setup(t);
  const a = join({ t: 'create', name: 'A' });
  a.drop(); wait(100);
  join({ t: 'join', code: a.code, token: a.token, resume: true });
  wait(600); assert.equal(rooms.rooms.size, 1);
});

test('when the last real player leaves, the room goes at once', t => {
  const { rooms, join, wait } = setup(t);
  const a = join({ t: 'create', name: 'A' });
  a.say({ t: 'leave' }); wait(0.01);
  assert.equal(rooms.rooms.size, 0, 'on their own');

  const b = join({ t: 'create', name: 'B' }), c = join({ t: 'join', code: b.code, name: 'C' });
  c.drop(); wait(30); // C is long gone
  b.say({ t: 'leave' }); wait(0.01);
  assert.equal(rooms.rooms.size, 0, 'with only a vanished player left behind');
});

test('leaving does not close the room on anyone else', t => {
  const { rooms, join, wait } = setup(t);
  const a = join({ t: 'create', name: 'A' }), b = join({ t: 'join', code: a.code, name: 'B' });
  a.say({ t: 'leave' }); wait(300);
  assert.equal(rooms.rooms.size, 1, 'B is still playing');
  const c = join({ t: 'join', code: a.code, name: 'C' });
  b.drop(); wait(5); // B's phone has only just locked
  c.say({ t: 'leave' }); wait(60);
  assert.equal(rooms.rooms.size, 1, 'B can still get back in');
});
