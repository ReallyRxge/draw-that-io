// The rules of the game. No network or browser code here: it is given a way to send
// messages and a clock, so the server, the solo mode and the tests all run the same rules.
import { applyDraw, newBoard } from './board.js';
import { MODES, wordsFor } from './words.js';

export const MAX_PLAYERS = 12;
export const REACTIONS = ['😂', '🔥', '👏', '😍', '🤔', '💀'];
export const REACT_MS = 2500; // one emoji each this often, so nobody can flood the screen
export const CHOOSE_MS = 15000, REVEAL_MS = 6000, GRACE_MS = 20000, LOBBY_KEEP_MS = 300000;
export const DEFAULTS = { rounds: 3, time: 80, hints: 2, choices: 3, mode: 'everything' };

const realClock = { now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: id => clearTimeout(id) };

export const normalise = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '');

export function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}

const isClose = (guess, word) => word.length > 2 && distance(guess, word) <= (word.length >= 8 ? 2 : 1);
const isLetter = c => /[\p{L}\p{N}]/u.test(c);
const cleanText = (s, max) => (typeof s === 'string' ? s : '').replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
const cleanFace = a => ({ c: typeof a?.c === 'string' && /^#[0-9a-f]{6}$/i.test(a.c) ? a.c : '#ffd93b', f: int(a?.f, 0, 99, 0) });
const int = (v, min, max, fallback) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback);

export function parseWords(text) {
  const seen = new Set();
  return (typeof text === 'string' ? text : '').slice(0, 10000).split(/[,\n]/).map(w => cleanText(w, 40)).filter(w => {
    const key = normalise(w);
    return key && !seen.has(key) && seen.add(key);
  }).slice(0, 500);
}

export class Game {
  constructor({ code, send, clock = realClock, rng = Math.random, picker = null }) {
    Object.assign(this, { code, send, clock, rng, picker });
    this.players = [];
    this.settings = { ...DEFAULTS };
    this.customWords = [];
    this.phase = 'lobby';
    this.round = 0;
    this.drawn = new Set();
    this.used = new Set();
    this.drawerId = null;
    this.word = null;
    this.choices = [];
    this.shown = new Set();
    this.board = newBoard();
    this.timers = new Set();
    this.nextId = 1;
  }

  // ---- timers -------------------------------------------------------------
  phaseIn(ms, fn) {
    this.endsAt = this.clock.now() + ms;
    this.total = ms;
    this.later(ms, fn);
  }
  later(ms, fn) {
    const id = this.clock.setTimeout(() => { this.timers.delete(id); fn(); }, ms);
    this.timers.add(id);
  }
  clearTimers() {
    for (const id of this.timers) this.clock.clearTimeout(id);
    this.timers.clear();
  }
  destroy() {
    this.dead = true;
    this.clearTimers();
    for (const p of this.players) this.clock.clearTimeout(p.grace);
  }

  // ---- players ------------------------------------------------------------
  get online() { return this.players.filter(p => p.connected); }
  get inGame() { return ['choosing', 'drawing', 'reveal'].includes(this.phase); }
  player(id) { return this.players.find(p => p.id === id); }

  join({ name, avatar, token }) {
    if (this.players.length >= MAX_PLAYERS) return { error: `This room is full (${MAX_PLAYERS} players).` };
    const base = cleanText(name, 16) || 'Player';
    let unique = base;
    for (let n = 2; this.players.some(p => p.name.toLowerCase() === unique.toLowerCase()); n++) unique = `${base} ${n}`;
    const p = {
      id: 'p' + this.nextId++, token, name: unique, avatar: cleanFace(avatar),
      score: 0, gain: 0, vote: 0, guessed: false, connected: true, away: false, host: !this.players.length, grace: null, talk: [], reacted: -Infinity,
    };
    this.players.push(p);
    this.system(`${p.name} joined`, p.id);
    this.welcome(p);
    return { player: p };
  }

  resume(token) {
    const p = token && this.players.find(q => q.token === token);
    if (!p) return null;
    this.clock.clearTimeout(p.grace);
    p.connected = true;
    p.away = false;
    if (p.lostHost) {
      this.setHost(p);
      p.lostHost = false;
    }
    this.welcome(p);
    return p;
  }

  welcome(p) {
    this.send(p.id, { t: 'canvas', board: this.board });
    this.broadcastState();
  }

  setHost(p) { for (const q of this.players) q.host = q === p; }

  disconnect(id) {
    const p = this.player(id);
    if (this.dead || !p || !p.connected) return;
    p.connected = false;
    this.clock.clearTimeout(p.grace);
    p.grace = this.clock.setTimeout(() => this.graceOver(p), GRACE_MS);
    this.broadcastState();
  }

  // Phones drop connections whenever they lock or switch app, so nothing is taken away until this runs.
  graceOver(p) {
    if (p.connected || !this.players.includes(p)) return;
    p.away = true;
    if (p.host) {
      const heir = this.online[0];
      if (heir) { this.setHost(heir); p.lostHost = true; }
    }
    if (!this.inGame) p.grace = this.clock.setTimeout(() => { if (!p.connected && !this.inGame) this.remove(p); }, LOBBY_KEEP_MS);
    this.settle(p.id);
  }

  leave(id) {
    const p = this.player(id);
    if (p) { this.system(`${p.name} left`); this.remove(p); }
  }

  remove(p) {
    this.clock.clearTimeout(p.grace);
    this.players = this.players.filter(q => q !== p);
    if (p.host) {
      const heir = this.online[0] || this.players[0];
      if (heir) this.setHost(heir);
    }
    this.settle(p.id);
  }

  // After someone goes, work out whether the turn or game can carry on.
  settle(goneId) {
    if (this.inGame && this.players.filter(p => !p.away).length < 2) return this.gameOver();
    if (goneId === this.drawerId && (this.phase === 'choosing' || this.phase === 'drawing')) return this.endTurn('gone');
    if (this.phase === 'drawing' && this.everyoneGuessed()) return this.endTurn('all');
    this.broadcastState();
  }

  // ---- turns --------------------------------------------------------------
  start() {
    if (this.online.length < 2) return 'You need at least two players.';
    const { mode, choices } = this.settings;
    if (mode === 'custom' && this.customWords.length < choices) return `Add at least ${choices} of your own words, or pick another mode.`;
    for (const p of this.players) p.score = p.gain = 0;
    this.used.clear();
    this.drawn.clear();
    this.round = 1;
    this.nextTurn();
  }

  nextTurn() {
    this.clearTimers();
    let next = this.online.find(p => !this.drawn.has(p.id));
    if (!next) {
      if (this.round >= this.settings.rounds || !this.online.length) return this.gameOver();
      this.round++;
      this.drawn.clear();
      next = this.online[0];
    }
    this.drawn.add(next.id);
    this.drawerId = next.id;
    this.phase = 'choosing';
    this.word = null;
    this.shown = new Set();
    this.reason = null;
    for (const p of this.players) { p.guessed = false; p.gain = p.vote = 0; }
    this.board = newBoard();
    this.choices = this.pickWords(next);
    this.phaseIn(CHOOSE_MS, () => this.choose(0));
    this.toAll({ t: 'canvas', board: this.board });
    this.broadcastState();
  }

  pickWords(p) {
    const own = this.picker?.(p);
    if (own) return own;
    const take = list => {
      let pool = list.filter(w => !this.used.has(w) && !picks.includes(w));
      if (!pool.length) pool = list.filter(w => !picks.includes(w));
      return pool[Math.floor(this.rng() * pool.length)];
    };
    const picks = [];
    const { mode, choices } = this.settings, pack = mode === 'custom' ? this.customWords : wordsFor(mode);
    // In other modes one choice comes from the host's own words, so in-jokes keep turning up.
    if (mode !== 'custom' && this.customWords.length) picks.push(take(this.customWords));
    while (picks.length < choices) picks.push(take(pack));
    return picks;
  }

  choose(i) {
    if (this.phase !== 'choosing' || !this.choices[i]) return;
    this.clearTimers();
    this.word = this.choices[i];
    this.used.add(this.word);
    this.choices = [];
    this.phase = 'drawing';
    const ms = this.settings.time * 1000;
    this.phaseIn(ms, () => this.endTurn('time'));
    const letters = [...this.word].map((c, n) => (isLetter(c) ? n : -1)).filter(n => n >= 0);
    const hints = Math.min(this.settings.hints, Math.floor(letters.length / 3));
    for (let h = 1; h <= hints; h++) this.later(ms * (0.35 + 0.5 * h / (hints + 0.5)), () => this.hint());
    this.broadcastState();
  }

  hint() {
    const hidden = [...this.word].map((c, n) => n).filter(n => isLetter([...this.word][n]) && !this.shown.has(n));
    if (hidden.length < 2) return;
    this.shown.add(hidden[Math.floor(this.rng() * hidden.length)]);
    this.broadcastState();
  }

  /** Everything counts double in the last round, so nobody is out of it early. */
  get double() { return this.settings.rounds > 1 && this.round === this.settings.rounds; }

  mask() { return [...this.word].map((c, n) => (!isLetter(c) || this.shown.has(n) ? c : '_')); }

  everyoneGuessed() {
    const guessers = this.players.filter(p => p.id !== this.drawerId && !p.away);
    return guessers.length > 0 && guessers.every(p => p.guessed);
  }

  correct(p) {
    const left = Math.max(0, this.endsAt - this.clock.now()) / this.total;
    const first = !this.players.some(q => q.guessed);
    p.guessed = true;
    p.gain = (Math.round((100 + 400 * left) / 10) * 10 + (first ? 50 : 0)) * (this.double ? 2 : 1);
    this.toAll({ t: 'chat', kind: 'correct', from: p.id, name: p.name, text: 'guessed it' });
    if (this.everyoneGuessed()) this.endTurn('all');
    else this.broadcastState();
  }

  endTurn(reason) {
    if (this.phase !== 'drawing' && this.phase !== 'choosing') return;
    this.clearTimers();
    const guessers = this.players.filter(p => p.id !== this.drawerId && (p.guessed || !p.away));
    const drawer = this.player(this.drawerId);
    // The drawer earns half of the average guesser's points, so a clear drawing pays.
    if (drawer && guessers.length) drawer.gain = Math.round(guessers.reduce((n, p) => n + p.gain, 0) / guessers.length / 2 / 10) * 10;
    for (const p of this.players) p.score += p.gain;
    this.phase = 'reveal';
    this.reason = reason;
    this.phaseIn(REVEAL_MS, () => this.nextTurn());
    this.broadcastState();
  }

  gameOver() {
    this.clearTimers();
    this.phase = 'over';
    this.drawerId = null;
    this.endsAt = null;
    this.broadcastState();
  }

  // ---- messages in --------------------------------------------------------
  handle(id, m) {
    const p = this.player(id);
    if (!p || !m || typeof m !== 'object') return;
    const drawing = this.phase === 'drawing' && id === this.drawerId;
    switch (m.t) {
      case 'd': {
        if (!drawing) return;
        const clean = applyDraw(this.board, m);
        if (clean) this.toAll({ t: 'd', ...clean }, id);
        return;
      }
      case 'pick':
        if (id === this.drawerId && Number.isInteger(m.i)) this.choose(m.i);
        return;
      case 'chat': return this.chat(p, cleanText(m.text, 100));
      case 'react':
        // A little slack, as messages can bunch up on the way here.
        if (!REACTIONS.includes(m.e) || this.clock.now() - p.reacted < REACT_MS - 400) return;
        p.reacted = this.clock.now();
        return this.toAll({ t: 'react', e: m.e, name: p.name, from: p.id });
      case 'vote': return this.vote(p, m.v);
      case 'leave': return this.leave(id);
    }
    if (!p.host) return;
    switch (m.t) {
      case 'settings': {
        if (this.phase !== 'lobby') return;
        const s = this.settings;
        s.rounds = int(m.rounds, 1, 10, s.rounds);
        s.time = int(m.time, 30, 180, s.time);
        s.hints = int(m.hints, 0, 5, s.hints);
        s.choices = int(m.choices, 3, 5, s.choices);
        if (MODES.some(o => o.id === m.mode)) s.mode = m.mode;
        if (typeof m.words === 'string') this.customWords = parseWords(m.words);
        return this.broadcastState();
      }
      case 'start': {
        if (this.phase !== 'lobby') return;
        const problem = this.start();
        if (problem) this.send(id, { t: 'error', msg: problem });
        return;
      }
      case 'again':
        if (this.phase !== 'over') return;
        this.phase = 'lobby';
        for (const q of this.players.filter(q => q.away)) this.remove(q);
        return this.broadcastState();
      case 'kick': {
        const q = this.player(m.id);
        if (!q || q === p) return;
        this.send(q.id, { t: 'kicked' });
        this.leave(q.id);
      }
    }
  }

  /** Like (1) or dislike (-1) the drawing, once per turn. Just for fun: it earns no points. */
  vote(p, v) {
    if (!['drawing', 'reveal'].includes(this.phase) || p.id === this.drawerId) return;
    if (p.vote || (v !== 1 && v !== -1)) return;
    p.vote = v;
    this.toAll({ t: 'react', e: v > 0 ? '👍' : '👎', name: p.name, from: p.id });
    this.broadcastState();
  }

  mayTalk(p) {
    const now = this.clock.now();
    p.talk = p.talk.filter(t => now - t < 4000);
    if (p.talk.length >= 10) return false;
    p.talk.push(now);
    return true;
  }

  chat(p, text) {
    if (!text || !this.mayTalk(p)) return;
    const msg = { t: 'chat', kind: 'chat', from: p.id, name: p.name, text };
    if (this.phase !== 'drawing') return this.toAll(msg);
    // People who know the word can only talk to each other until the turn ends.
    const knows = q => q.guessed || q.id === this.drawerId;
    if (knows(p)) {
      msg.kind = 'secret';
      for (const q of this.players) if (knows(q)) this.send(q.id, msg);
      return;
    }
    const guess = normalise(text), word = normalise(this.word);
    if (guess === word) return this.correct(p);
    if (isClose(guess, word)) {
      // Only the guesser sees a near miss, or it would give the word away.
      this.send(p.id, msg);
      this.send(p.id, { t: 'chat', kind: 'close', text: `“${text}” is so close!` });
      return;
    }
    this.toAll(msg);
  }

  // ---- messages out -------------------------------------------------------
  toAll(m, except) { for (const p of this.players) if (p.id !== except) this.send(p.id, m); }
  system(text, except) { this.toAll({ t: 'chat', kind: 'system', text }, except); }
  broadcastState() { for (const p of this.players) this.send(p.id, this.stateFor(p)); }

  stateFor(p) {
    const drawer = p.id === this.drawerId;
    const s = {
      t: 'state', you: p.id, code: this.code, phase: this.phase, round: this.round, double: this.inGame && this.double,
      settings: { ...this.settings, customCount: this.customWords.length },
      drawer: this.drawerId,
      players: this.players.map(({ id, name, avatar, score, gain, guessed, connected, host }) => ({ id, name, avatar, score, gain, guessed, connected, host })),
    };
    if (p.host) s.settings.words = this.customWords.join(', ');
    if (this.inGame) { s.endsIn = Math.max(0, this.endsAt - this.clock.now()); s.total = this.total; }
    if (this.phase === 'choosing' && drawer) s.choices = this.choices;
    if (this.phase === 'drawing') {
      s.mask = this.mask();
      if (drawer || p.guessed) s.word = this.word;
    }
    if (this.phase === 'drawing' || this.phase === 'reveal') {
      const count = v => this.players.filter(q => q.vote === v).length;
      s.votes = { up: count(1), down: count(-1), mine: p.vote };
    }
    if (this.phase === 'reveal') { s.word = this.word; s.reason = this.reason; }
    return s;
  }
}
