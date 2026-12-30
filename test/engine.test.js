import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, distance, normalise, parseWords, CHOOSE_MS, REVEAL_MS, GRACE_MS } from '../public/js/engine.js';
import { applyDraw, newBoard } from '../public/js/board.js';
import { WORDS, MODES, wordsFor } from '../public/js/words.js';

function fakeClock() {
  let now = 0, id = 0;
  const q = new Map();
  return {
    now: () => now,
    setTimeout: (f, ms) => (q.set(++id, { at: now + ms, f }), id),
    clearTimeout: i => q.delete(i),
    tick(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...q].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        q.delete(due[0]); now = due[1].at; due[1].f();
      }
      now = end;
    },
  };
}

function setup(n = 3, opts = {}) {
  const clock = fakeClock(), inbox = {};
  const game = new Game({ code: 'TEST', clock, send: (id, m) => (inbox[id] ??= []).push(structuredClone(m)), picker: () => ['ice cream', 'dog', 'elephant'], ...opts });
  const ids = Array.from({ length: n }, (_, i) => game.join({ name: 'P' + i, avatar: { c: '#ff0000', f: 3 }, token: 't' + i }).player.id);
  const last = (id, t) => inbox[id].filter(m => m.t === t).at(-1);
  return { game, clock, inbox, ids, last };
}
function playing(n, opts) {
  const s = setup(n, opts);
  s.game.handle(s.ids[0], { t: 'start' });
  s.game.handle(s.ids[0], { t: 'pick', i: 0 });
  return s;
}

test('full game: everyone draws once per round, then it ends', () => {
  const { game, ids, clock } = setup(3);
  game.handle(ids[0], { t: 'settings', rounds: 2 });
  game.handle(ids[0], { t: 'start' });
  const order = [];
  while (game.phase !== 'over') {
    order.push(game.drawerId);
    clock.tick(CHOOSE_MS); assert.equal(game.phase, 'drawing');
    clock.tick(80000); assert.equal(game.phase, 'reveal');
    clock.tick(REVEAL_MS);
  }
  assert.deepEqual(order, [...ids, ...ids]);
});

test('only the host can start or change settings, and one player is not enough', () => {
  const { game, ids } = setup(2);
  game.handle(ids[1], { t: 'start' });
  game.handle(ids[1], { t: 'settings', rounds: 9 });
  assert.equal(game.phase, 'lobby'); assert.equal(game.settings.rounds, 3);
  const solo = setup(1);
  solo.game.handle(solo.ids[0], { t: 'start' });
  assert.equal(solo.game.phase, 'lobby'); assert.ok(solo.last(solo.ids[0], 'error'));
});

test('the word never reaches people who have not guessed it', () => {
  const { game, ids, inbox, last } = playing(3);
  assert.equal(last(ids[0], 'state').word, 'ice cream');
  game.handle(ids[1], { t: 'chat', text: 'Ice-Cream!' });
  game.handle(ids[1], { t: 'chat', text: 'it was ice cream lol' });
  game.handle(ids[0], { t: 'chat', text: 'ice cream well done' });
  assert.equal(last(ids[1], 'state').word, 'ice cream');
  assert.ok(!/ice.?cream/i.test(JSON.stringify(inbox[ids[2]])));
  assert.equal(last(ids[2], 'state').mask.join(''), '___ _____');
});

test('faster guesses score more and the drawer is paid', () => {
  const { game, ids, clock } = playing(3);
  clock.tick(5000); game.handle(ids[1], { t: 'chat', text: 'icecream' });
  clock.tick(40000); game.handle(ids[2], { t: 'chat', text: 'ice cream' });
  assert.equal(game.phase, 'reveal');
  const [d, a, b] = game.players.map(p => p.score);
  assert.ok(a > b && b > 100 && d > 0 && d < a);
});

test('near misses are private', () => {
  const { game, ids, inbox, last } = playing(3);
  game.handle(ids[1], { t: 'chat', text: 'ice creem' });
  assert.equal(last(ids[1], 'chat').kind, 'close');
  assert.ok(!JSON.stringify(inbox[ids[2]]).includes('creem'));
});

test('hints reveal letters over time but never the whole word', () => {
  const { game, clock } = playing(2);
  clock.tick(79000);
  assert.equal(game.shown.size, 2);
  const small = setup(2, { picker: () => ['dog'] });
  small.game.handle(small.ids[0], { t: 'settings', hints: 5 });
  small.game.handle(small.ids[0], { t: 'start' }); small.game.handle(small.ids[0], { t: 'pick', i: 0 });
  small.clock.tick(79000); assert.equal(small.game.shown.size, 1);
});

test('only the drawer can draw, and others receive it', () => {
  const { game, ids, last } = playing(3);
  const start = { t: 'd', k: 'start', b: 'pen', c: '#000000', w: 8, x: 10, y: 10 };
  game.handle(ids[1], start); assert.equal(game.board.ops.length, 0);
  game.handle(ids[0], start); assert.equal(game.board.ops.length, 1);
  assert.equal(last(ids[1], 'd').k, 'start'); assert.equal(last(ids[0], 'd'), undefined);
});

test('a short drop keeps score, turn and drawing', () => {
  const { game, ids, clock, last } = playing(3);
  game.handle(ids[0], { t: 'd', k: 'fill', c: '#ff0000', x: 1, y: 1 });
  game.player(ids[0]).score = 300;
  game.disconnect(ids[0]); clock.tick(GRACE_MS - 1000);
  assert.equal(game.phase, 'drawing');
  assert.equal(game.resume('t0').id, ids[0]); clock.tick(5000);
  assert.equal(game.phase, 'drawing'); assert.equal(game.player(ids[0]).score, 300);
  assert.equal(last(ids[0], 'canvas').board.ops.length, 1);
  assert.equal(game.resume('nope'), null);
});

test('a drawer who stays away ends the turn; the host role moves and comes back', () => {
  const { game, ids, clock } = playing(3);
  game.disconnect(ids[0]); clock.tick(GRACE_MS);
  assert.equal(game.phase, 'reveal'); assert.equal(game.players.find(p => p.host).id, ids[1]);
  game.resume('t0');
  assert.deepEqual(game.players.filter(p => p.host).map(p => p.id), [ids[0]]);
});

test('an absent guesser does not hold up the turn, and a lone player ends the game', () => {
  const { game, ids, clock } = playing(3);
  game.handle(ids[1], { t: 'chat', text: 'ice cream' });
  game.disconnect(ids[2]); clock.tick(GRACE_MS);
  assert.equal(game.phase, 'reveal');
  game.handle(ids[1], { t: 'leave' });
  assert.equal(game.phase, 'over');
});

test('someone joining mid-game gets a turn in that round', () => {
  const { game, clock, ids } = playing(2, {});
  const late = game.join({ name: 'late', token: 'x' }).player.id;
  const order = [game.drawerId];
  for (let i = 0; i < 2; i++) { game.endTurn('time'); clock.tick(REVEAL_MS); order.push(game.drawerId); clock.tick(CHOOSE_MS); }
  assert.deepEqual(order, [...ids, late]);
});

test('custom words are used, hidden from guests, and repeats are avoided', () => {
  const { game, ids, last } = setup(2, { picker: null });
  game.handle(ids[0], { t: 'settings', words: 'Daves van, daves van\n Nan, The Pub', mode: 'custom' });
  assert.equal(game.customWords.length, 3);
  assert.equal(last(ids[1], 'state').settings.words, undefined);
  game.handle(ids[0], { t: 'start' });
  assert.deepEqual([...game.choices].sort(), ['Daves van', 'Nan', 'The Pub']);
});

test('kick, play again, room limit, duplicate names', () => {
  const { game, ids, last } = setup(12);
  assert.ok(game.join({ name: 'x' }).error);
  game.handle(ids[0], { t: 'kick', id: ids[5] });
  assert.ok(last(ids[5], 'kicked')); assert.equal(game.players.length, 11);
  assert.equal(game.join({ name: 'p0', token: 'z' }).player.name, 'p0 2');
  game.handle(ids[0], { t: 'start' }); game.gameOver();
  game.handle(ids[0], { t: 'again' }); assert.equal(game.phase, 'lobby');
});

test('board: undo, redo, undoable clear, and rejects rubbish', () => {
  const b = newBoard(), start = { k: 'start', b: 'pen', c: '#112233', w: 5, x: 5, y: 5 };
  applyDraw(b, start); applyDraw(b, { k: 'pts', p: [9, 9, 99999, -4] }); applyDraw(b, { k: 'end' });
  assert.deepEqual(b.ops[0].p, [5, 5, 9, 9, 1200, 0]);
  applyDraw(b, { k: 'clear' }); applyDraw(b, { k: 'undo' }); assert.equal(b.ops.length, 1);
  applyDraw(b, { k: 'redo' }); assert.equal(b.ops[1].t, 'clear');
  for (const bad of [null, {}, { ...start, c: 'red;x' }, { ...start, x: NaN }, { ...start, b: 'nope' }, { k: 'pts', p: [1, 1] }, { k: 'fill', c: '#fff', x: 1, y: 1 }]) assert.equal(applyDraw(b, bad), null);
});

test('helpers and word list are sound', () => {
  assert.equal(distance('kitten', 'sitting'), 3); assert.equal(normalise(' Café-Crème '), 'cafecreme');
  assert.deepEqual(parseWords('a,,A, b'), ['a', 'b']);
  for (const [pack, words] of Object.entries(WORDS)) {
    const keys = words.map(normalise), twice = words.filter((w, i) => keys.indexOf(keys[i]) !== i);
    assert.deepEqual(twice, [], pack);
    assert.ok(words.length > 80 && words.every(w => w.length <= 40 && normalise(w)), pack);
  }
  assert.ok(wordsFor('everything').length > 1000);
});

test('the host picks the mode and how many words to choose from', () => {
  const { game, ids } = setup(2, { picker: null });
  for (const { id } of MODES.filter(m => m.id !== 'custom')) for (const choices of [3, 4, 5]) {
    game.handle(ids[0], { t: 'settings', mode: id, choices });
    game.handle(ids[0], { t: 'start' });
    assert.equal(new Set(game.choices).size, choices);
    assert.ok(game.choices.every(w => wordsFor(id).includes(w)), id);
    game.gameOver(); game.handle(ids[0], { t: 'again' });
  }
  game.handle(ids[0], { t: 'settings', mode: 'nonsense', choices: 50 });
  assert.equal(game.settings.mode, 'actions'); assert.equal(game.settings.choices, 5);
});

test('your own words mix into other modes, and "my words" needs enough of them', () => {
  const { game, ids, last } = setup(2, { picker: null });
  game.handle(ids[0], { t: 'settings', mode: 'food', words: 'Daves van', choices: 4 });
  game.handle(ids[0], { t: 'start' });
  assert.equal(game.choices.length, 4); assert.ok(game.choices.includes('Daves van'));
  game.gameOver(); game.handle(ids[0], { t: 'again' });
  game.handle(ids[0], { t: 'settings', mode: 'custom' }); game.handle(ids[0], { t: 'start' });
  assert.equal(game.phase, 'lobby'); assert.match(last(ids[0], 'error').msg, /at least 4/);
});

test('faces keep a valid colour and reject anything else', () => {
  const { game } = setup(1);
  const look = avatar => game.join({ name: 'x', avatar }).player.avatar;
  assert.deepEqual(look({ c: '#12abEF', f: 5 }), { c: '#12abEF', f: 5 });
  for (const bad of [null, [1, 2, 3], { c: '"><script>', f: 'x' }]) assert.deepEqual(look(bad), { c: '#ffd93b', f: 0 });
});

test('each guesser gets one like or dislike per drawing, and a fresh one next turn', () => {
  const { game, ids, last, inbox, clock } = playing(3);
  const [artist, a, b] = ids, votes = id => last(id, 'state').votes;
  for (const v of [5, 0, '1', null, undefined]) game.handle(a, { t: 'vote', v });
  game.handle(artist, { t: 'vote', v: 1 });
  assert.deepEqual(votes(artist), { up: 0, down: 0, mine: 0 }, 'no junk, and no voting for yourself');
  game.handle(a, { t: 'vote', v: 1 }); game.handle(b, { t: 'vote', v: -1 });
  assert.deepEqual(votes(artist), { up: 1, down: 1, mine: 0 });
  assert.deepEqual(votes(a), { up: 1, down: 1, mine: 1 });
  for (const v of [1, -1, 0]) { game.handle(a, { t: 'vote', v }); game.handle(b, { t: 'vote', v }); }
  assert.deepEqual(votes(b), { up: 1, down: 1, mine: -1 }, 'the first vote is final');
  assert.deepEqual(inbox[artist].filter(m => m.t === 'react').map(m => m.e), ['👍', '👎']);
  clock.tick(80000); assert.equal(game.phase, 'reveal');
  game.handle(a, { t: 'vote', v: -1 }); assert.deepEqual(votes(a), { up: 1, down: 1, mine: 1 }, 'still final while the word is shown');
  assert.equal(game.player(artist).score, 0, 'votes are worth no points');
  clock.tick(REVEAL_MS); assert.equal(last(b, 'state').votes, undefined);
  game.handle(game.drawerId, { t: 'pick', i: 0 }); assert.deepEqual(votes(artist), { up: 0, down: 0, mine: 0 });
  game.handle(b, { t: 'vote', v: 1 }); assert.equal(votes(artist).up, 1, 'a new drawer, a new vote');
});

test('leaving and coming back does not add a second vote', () => {
  const { game, ids, last } = playing(3);
  game.handle(ids[1], { t: 'vote', v: 1 });
  game.handle(ids[1], { t: 'leave' });
  const back = game.join({ name: 'P1', avatar: {}, token: 'new' }).player;
  game.handle(back.id, { t: 'vote', v: 1 });
  assert.equal(last(ids[0], 'state').votes.up, 1);
});

test('the artist cannot skip their turn', () => {
  const { game, ids } = playing(2);
  game.handle(ids[0], { t: 'skip' });
  assert.equal(game.phase, 'drawing');
});

test('emojis are limited for each person, and say who sent them', () => {
  const { game, clock, inbox, ids } = playing(3), seen = () => inbox[ids[0]].filter(m => m.t === 'react');
  for (let i = 0; i < 20; i++) game.handle(ids[1], { t: 'react', e: '🔥' });
  game.handle(ids[2], { t: 'react', e: '😂' }); game.handle(ids[2], { t: 'react', e: 'rude' });
  assert.deepEqual(seen().map(m => [m.e, m.from]), [['🔥', ids[1]], ['😂', ids[2]]]);
  clock.tick(1000); game.handle(ids[1], { t: 'react', e: '🔥' }); assert.equal(seen().length, 2);
  clock.tick(1500); game.handle(ids[1], { t: 'react', e: '🔥' }); assert.equal(seen().length, 3);
  for (let i = 0; i < 5; i++) game.handle(ids[1], { t: 'chat', text: 'guess ' + i });
  assert.equal(inbox[ids[0]].filter(m => m.kind === 'chat').length, 5, 'emojis do not use up guesses');
});

test('the last round is worth double, unless it is the only one', () => {
  const gains = rounds => {
    const { game, clock, ids } = setup(2), out = [];
    game.handle(ids[0], { t: 'settings', rounds }); game.handle(ids[0], { t: 'start' });
    for (let turn = 0; turn < rounds * 2; turn++) {
      const artist = game.drawerId, other = ids.find(i => i !== artist);
      game.handle(artist, { t: 'pick', i: 0 }); game.handle(other, { t: 'chat', text: 'ice cream' });
      out.push([game.player(other).gain, game.player(artist).gain, game.stateFor(game.player(other)).double]);
      clock.tick(REVEAL_MS);
    }
    return out;
  };
  assert.deepEqual(gains(1), [[550, 280, false], [550, 280, false]]);
  assert.deepEqual(gains(2), [[550, 280, false], [550, 280, false], [1100, 550, true], [1100, 550, true]]);
});

test('changing a rule without naming a mode leaves the mode alone', () => {
  const { game, ids } = setup(2);
  game.handle(ids[0], { t: 'settings', mode: 'anime' }); game.handle(ids[0], { t: 'settings', rounds: 2 });
  assert.deepEqual([game.settings.mode, game.settings.rounds], ['anime', 2]);
});
