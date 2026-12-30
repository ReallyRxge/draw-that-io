import { newBoard, applyDraw } from './board.js';
import { Painter } from './paint.js';
import { REACTIONS, REACT_MS } from './engine.js';
import { connect } from './net.js';
import { startSolo } from './solo.js';
import { setupTools } from './tools.js';
import { setupHelp } from './help.js';
import { face, savedFace, FACE_COLOURS, FACE_COUNT } from './face.js';
import { MODES } from './words.js';
import { play, setMuted, music } from './sound.js';
import { gallery } from './gallery.js';

const $ = id => document.getElementById(id);
const body = document.body;
/** Make an element. Text always goes in as text, never as markup. */
function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('wonky.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('wonky.' + k, JSON.stringify(v)); } catch { /* private browsing */ } },
};

let net = null, state = null, board = newBoard(), deadline = 0, lastTick = 0, solo = false;
const painter = new Painter($('canvas'));
const send = m => net?.send(m);
const me = () => state?.players.find(p => p.id === state.you);
const byId = id => state.players.find(p => p.id === id);
const amDrawing = () => state?.phase === 'drawing' && state.drawer === state.you;
const tools = setupTools({ board: () => board, painter, canDraw: amDrawing, send });
const helpWith = setupHelp();

// ---- home -----------------------------------------------------------------
let invited = '';
const roomInLink = () => (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const soloOnly = !!document.querySelector('meta[name=wonky-solo]');
let myFace = savedFace(store.get('face'));
if (soloOnly) body.dataset.solo = '';
/** Offer the room in the page's address, or with forget, drop it and go back to the full menu. */
function setInvite(forget) {
  if (forget) history.replaceState(null, '', location.pathname);
  invited = roomInLink();
  body.toggleAttribute('data-invited', !!invited);
  $('joinInvite').hidden = $('notThis').hidden = !invited;
  $('joinInvite').textContent = `Join room ${invited}`;
}
setInvite();
$('notThis').onclick = () => { net?.close(); net = null; store.set('seat', null); $('homeMsg').textContent = ''; setInvite(true); };
$('name').value = store.get('name') || '';
$('faceColours').innerHTML = FACE_COLOURS.map(c => `<button type="button" class="sw" data-face="${c}" style="--c:${c}" aria-label="Colour ${c}"></button>`).join('')
  + '<label class="sw own" title="Any colour you like"><input type="color" id="ownColour" aria-label="Choose any colour"></label>';
function changeFace(change) {
  myFace = { ...myFace, ...change };
  store.set('face', myFace);
  $('face').replaceChildren(face(myFace));
  for (const b of $('faceColours').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.face === myFace.c);
  const own = $('ownColour').parentElement, isOwn = !FACE_COLOURS.includes(myFace.c);
  own.setAttribute('aria-pressed', isOwn);
  if (isOwn) own.style.setProperty('--c', myFace.c);
  $('ownColour').value = myFace.c;
}
changeFace({});
$('prevFace').onclick = () => changeFace({ f: (myFace.f + FACE_COUNT - 1) % FACE_COUNT });
$('nextFace').onclick = () => changeFace({ f: (myFace.f + 1) % FACE_COUNT });
$('faceColours').addEventListener('click', e => { const b = e.target.closest('button'); if (b) changeFace({ c: b.dataset.face }); });
$('ownColour').addEventListener('input', e => changeFace({ c: e.target.value }));

function hello() {
  const name = $('name').value.trim();
  if (!name) { $('homeMsg').textContent = 'Type your name first.'; $('name').focus(); return null; }
  store.set('name', name); store.set('face', myFace);
  $('homeMsg').textContent = '';
  return { name, avatar: myFace };
}
function begin(first) {
  net?.close();
  state = null; solo = false;
  $('log').replaceChildren(); $('ticker').textContent = '';
  $('homeMsg').textContent = 'Connecting…';
  net = connect(first, { onMessage: receive, onStatus: s => (s === 'lost' ? toast('Connection lost. Getting you back in…', 0) : toast('')) });
}
$('create').onclick = () => { const h = hello(); if (h) begin({ t: 'create', ...h }); };
$('enter').onsubmit = e => {
  e.preventDefault();
  if (soloOnly) return $('solo').click();
  const h = hello(), code = invited || $('code').value.trim();
  if (!h) return;
  if (code.length !== 4) { $('homeMsg').textContent = 'Room codes are four letters.'; return $('code').focus(); }
  begin({ t: 'join', code, ...h });
};
$('solo').onclick = () => {
  const h = hello();
  if (!h) return;
  net?.close();
  state = null; solo = true;
  $('log').replaceChildren(); $('ticker').textContent = '';
  net = startSolo({ ...h, onMessage: receive });
};

// The front page is a sheet you can scribble on.
{
  const c = $('scribble'), x = c.getContext('2d'), inks = ['#2350c8', '#ffffff', '#ffd93b', '#2a1436'];
  let last = null, n = 0;
  const fit = () => {
    if (body.dataset.screen !== 'home' || (c.width === c.offsetWidth * 2 && c.height === c.offsetHeight * 2)) return;
    c.width = c.offsetWidth * 2; c.height = c.offsetHeight * 2; x.scale(2, 2); x.lineCap = 'round'; x.lineWidth = 9;
  };
  fit(); addEventListener('resize', fit);
  c.onpointerdown = e => { last = [e.offsetX, e.offsetY]; x.strokeStyle = inks[n++ % inks.length]; line(e); };
  const line = e => { if (!last) return; x.beginPath(); x.moveTo(...last); last = [e.offsetX, e.offsetY]; x.lineTo(...last); x.stroke(); };
  c.onpointermove = line;
  c.onpointerup = c.onpointerleave = c.onpointercancel = () => { last = null; };
}

// ---- messages in ----------------------------------------------------------
function receive(m) {
  switch (m.t) {
    case 'welcome':
      $('homeMsg').textContent = '';
      if (!solo) { store.set('seat', { code: m.code, token: m.token, at: Date.now() }); history.replaceState(null, '', '?room=' + m.code); }
      return;
    case 'refused': return goHome(m.msg, m.keep, !m.closed);
    case 'kicked': return goHome('The host removed you from the room.');
    case 'error': return toast(m.msg);
    case 'canvas':
      tools.stop();
      board = m.board;
      board.live = false;
      // In solo mode the engine shares this page, so keep a separate copy to draw on.
      if (solo) board = structuredClone(board);
      return painter.reset(board);
    case 'd': {
      const clean = applyDraw(board, m);
      if (clean) painter.follow(clean, board);
      return;
    }
    case 'chat': return chat(m);
    case 'react': return react(m);
    case 'state': {
      const old = state;
      state = m;
      if (m.endsIn !== undefined) deadline = performance.now() + m.endsIn;
      return render(old);
    }
  }
}

function goHome(msg = '', keepSeat = false, keepInvite = false) {
  net?.close();
  net = null; state = null;
  tools.stop();
  helpWith(null);
  if (!keepSeat) store.set('seat', null);
  setInvite(!keepInvite);
  body.classList.remove('drawing');
  music.want(false);
  gallery.clear();
  body.dataset.screen = 'home';
  toast('');
  $('homeMsg').textContent = msg;
  dispatchEvent(new Event('resize'));
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-do=leave]')) {
    // Leaving mid-game loses your score, so ask for a second tap.
    const b = e.target.closest('[data-do=leave]');
    if (state?.phase !== 'lobby' && !b.dataset.sure) {
      b.dataset.sure = 1;
      setTimeout(() => delete b.dataset.sure, 3000);
      return toast('Tap the cross again to leave the game.');
    }
    delete b.dataset.sure;
    send({ t: 'leave' });
    goHome();
  }
  const kick = e.target.closest('[data-kick]');
  if (kick) send({ t: 'kick', id: kick.dataset.kick });
});

// ---- drawing the page -----------------------------------------------------
function render(old) {
  const s = state, phase = s.phase, changed = old?.phase !== phase || old?.drawer !== s.drawer || old?.round !== s.round;
  body.dataset.screen = phase === 'lobby' ? 'lobby' : 'game';
  body.dataset.phase = phase;
  if (phase === 'over') $('log').scrollTop = $('log').scrollHeight; // it is shorter now on phones
  music.want(sound === 0);
  if (phase === 'lobby' || (phase === 'choosing' && s.round === 1 && old?.phase === 'lobby')) gallery.clear();
  if (phase === 'reveal' && s.word && board.ops.length) gallery.keep(`${s.round}/${s.drawer}`, painter, { word: s.word, name: byId(s.drawer)?.name ?? 'Someone', votes: s.votes });
  body.dataset.host = me().host ? 'yes' : 'no';
  const drawing = amDrawing();
  if (!drawing) tools.stop();
  body.classList.toggle('drawing', drawing);
  helpWith(drawing && !soloOnly ? s.word : null);
  if (phase === 'lobby') return renderLobby(changed);
  $('round').textContent = phase === 'over' ? '' : `Round ${s.round}/${s.settings.rounds}`;
  $('round').classList.toggle('double', !!s.double);
  $('round').title = s.double ? 'Last round: double points' : '';
  $('clock').style.visibility = phase === 'over' ? 'hidden' : '';
  renderPlayers();
  renderWord();
  renderVotes();
  renderCover();
  const g = $('guess');
  g.placeholder = phase === 'drawing' && !me().guessed && !drawing ? 'Type your guess' : 'Say something';
  if (changed) {
    lastTick = 0;
    if (phase === 'choosing' && s.choices) { play('turn'); g.blur(); }
    if (phase === 'reveal') { play('end'); note(`The word was “${s.word}”`); }
    if (phase === 'over') play('win');
    if (phase === 'drawing' && !drawing && matchMedia('(hover: hover)').matches) g.focus();
  }
}

function renderLobby(changed) {
  const s = state, host = me().host;
  if (changed) painter.reset(newBoard());
  document.querySelector('.invite').hidden = solo;
  $('roomCode').textContent = s.code;
  $('link').value = `${location.origin}${location.pathname}?room=${s.code}`;
  $('whoTitle').textContent = s.players.length === 1 ? 'Just you so far' : `${s.players.length} players`;
  $('lobbyPlayers').replaceChildren(...s.players.map(p => el('li', { className: p.connected ? '' : 'off' },
    face(p.avatar), p.name,
    p.id === s.you ? el('small', {}, 'you') : p.host ? el('small', {}, 'host') : null,
    !p.connected && el('small', {}, 'reconnecting'),
    host && !solo && p.id !== s.you ? Object.assign(el('button', {}, 'Remove'), { ariaLabel: 'Remove ' + p.name }) : null)));
  if (host && !solo) [...$('lobbyPlayers').children].forEach((li, i) => { const b = li.querySelector('button'); if (b) b.dataset.kick = s.players[i].id; });
  for (const b of $('modes').children) {
    b.disabled = !host;
    b.setAttribute('aria-pressed', b.dataset.mode === s.settings.mode);
  }
  $('modeAbout').textContent = MODES.find(m => m.id === s.settings.mode).about + '.';
  for (const k of ['rounds', 'time', 'hints', 'choices']) {
    $(k).disabled = !host;
    if (document.activeElement !== $(k) || !host) $(k).value = s.settings[k];
  }
  if (host && document.activeElement !== $('words')) $('words').value = s.settings.words;
  labels();
  const enough = s.players.filter(p => p.connected).length > 1;
  $('start').hidden = !host;
  $('start').disabled = !enough;
  $('lobbyMsg').textContent = !host ? `Waiting for ${s.players.find(p => p.host)?.name} to start` : enough ? '' : 'You need at least one friend to start.';
}
function labels() {
  $('choicesOut').textContent = $('choices').value;
  $('roundsOut').textContent = $('rounds').value;
  $('timeOut').textContent = $('time').value + ' sec';
  $('hintsOut').textContent = +$('hints').value ? 'up to ' + $('hints').value : 'none';
  const n = state.settings.customCount;
  $('wordsOut').textContent = n ? `${n} added` : '';
}
let saving;
$('modes').append(...MODES.map(m => { const b = el('button', { type: 'button', onclick: () => saveRules(m.id) }, m.name); b.dataset.mode = m.id; return b; }));
for (const id of ['rounds', 'time', 'hints', 'choices', 'words']) $(id).addEventListener('input', () => {
  labels();
  clearTimeout(saving);
  saving = setTimeout(() => saveRules(), 250);
});
// The mode is only sent when someone picks one, so a slow connection cannot put the old one back.
function saveRules(mode) {
  clearTimeout(saving);
  if (state?.phase === 'lobby' && me().host) send({ t: 'settings', rounds: +$('rounds').value, time: +$('time').value, hints: +$('hints').value, choices: +$('choices').value, words: $('words').value, mode });
}
$('start').onclick = () => { saveRules(); send({ t: 'start' }); };
$('share').onclick = async () => {
  const url = $('link').value;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ title: 'Wonky', text: 'Come and play Wonky', url }).catch(() => {});
  try { await navigator.clipboard.writeText(url); } catch {
    $('link').select(); // plain http pages may not use the clipboard directly
    if (!document.execCommand('copy')) return toast('Copy the link from the box below.');
  }
  toast('Link copied. Paste it in your group chat.');
};
$('link').onclick = e => e.target.select();

function renderPlayers() {
  const s = state, sorted = [...s.players].sort((a, b) => b.score - a.score);
  $('players').replaceChildren(...sorted.map(p => {
    const li = el('li', { className: [p.id === s.drawer && 'draws', p.guessed && 'got', !p.connected && 'off'].filter(Boolean).join(' ') },
      face(p.avatar), el('div', { className: 'nm' }, p.name + (p.id === s.you ? ' (you)' : '')),
      el('div', {}, p.connected ? String(p.score) : 'away', el('span', { hidden: p.id !== s.drawer }, matchMedia('(min-width:900px)').matches ? ' drawing' : '')));
    li.dataset.id = p.id;
    if (me().host && !solo && p.id !== s.you) { const b = el('button', { className: 'act' }, 'Remove'); b.dataset.kick = p.id; li.append(b); }
    return li;
  }));
}

function renderWord() {
  const s = state, w = $('word');
  if (s.phase !== 'drawing') return w.replaceChildren(s.phase === 'over' ? 'Final scores' : '');
  if (s.word) return w.replaceChildren(s.word);
  const words = [[]];
  for (const c of s.mask) c === ' ' ? words.push([]) : words.at(-1).push(c);
  const tight = s.mask.length > 12 ? ' tight' : '';
  w.replaceChildren(...words.map(cs => el('span', { className: 'w' + tight }, ...cs.map(c => (/[\p{L}\p{N}_]/u.test(c) ? el('span', { className: 'l' }, c === '_' ? '' : c) : c)), el('span', { className: 'n' }, String(cs.filter(c => /[\p{L}\p{N}_]/u.test(c)).length)))));
  w.setAttribute('aria-label', 'Word: ' + words.map(c => c.length + ' letters').join(', '));
}

function renderVotes() {
  const { votes: v, drawer, you } = state;
  $('votes').hidden = !v || drawer === you;
  if (!v) return;
  for (const b of $('votes').children) {
    const n = b.dataset.vote > 0 ? v.up : v.down;
    b.setAttribute('aria-pressed', v.mine === +b.dataset.vote);
    b.disabled = v.mine !== 0; // one vote each per drawing
    b.lastElementChild.textContent = n || '';
  }
  $('tally').textContent = v.up + v.down ? `👍 ${v.up}  👎 ${v.down}` : '';
}

function renderCover() {
  const s = state, c = $('cover'), drawer = s.drawer && byId(s.drawer);
  c.className = s.phase;
  c.hidden = s.phase === 'drawing';
  if (s.phase === 'choosing') {
    const extra = s.double ? el('p', { className: 'bonus' }, 'Last round: double points') : '';
    if (s.choices) c.replaceChildren(extra, el('h2', {}, 'Your turn. What will you draw?'), el('div', { className: s.choices.length > 3 ? 'pick many' : 'pick' }, ...s.choices.map((w, i) => el('button', { className: 'big', onclick: () => send({ t: 'pick', i }) }, w))));
    else c.replaceChildren(extra, drawer ? face(drawer.avatar) : '', el('h2', {}, `${drawer?.name ?? 'Someone'} is choosing a word`));
  } else if (s.phase === 'reveal') {
    const why = { time: 'Time’s up', all: 'Everyone got it', gone: 'The artist wandered off' }[s.reason];
    c.replaceChildren(el('p', {}, why), el('h2', {}, s.word ? `It was “${s.word}”` : 'On to the next one'),
      el('div', { className: 'gains' }, ...[...s.players].sort((a, b) => b.gain - a.gain).map(p => el('span', { className: p.gain ? '' : 'zero' }, p.name + ' ', el('b', {}, '+' + p.gain)))),
      s.votes.up + s.votes.down ? el('p', { className: 'rated' }, `👍 ${s.votes.up}  👎 ${s.votes.down}`) : '');
  } else if (s.phase === 'over') {
    const top = [...s.players].sort((a, b) => b.score - a.score), place = p => 1 + top.filter(q => q.score > p.score).length;
    const order = [top[1], top[0], top[2]].filter(Boolean);
    const winners = top.filter(p => p.score === top[0].score);
    c.replaceChildren(el('h2', {}, winners.length > 1 ? 'It’s a draw' : `${top[0].name} wins`),
      el('div', { className: 'podium' }, ...order.map(p => el('div', { className: ['', 'first', 'second', ''][place(p)] ?? '' }, face(p.avatar), p.name, el('br'), String(p.score), el('i', {}, String(place(p)))))),
      me().host ? el('button', { className: 'big', style: 'width:auto', onclick: () => send({ t: 'again' }) }, 'Play again') : el('p', {}, 'The host can start another game'), gallery.show());
  }
}

function tick() {
  if (!state || state.phase === 'lobby' || state.phase === 'over') return;
  const left = Math.max(0, deadline - performance.now()), sec = Math.ceil(left / 1000), hurry = state.phase === 'drawing' && sec <= 10;
  $('clock').lastElementChild.textContent = sec;
  $('sweep').style.strokeDashoffset = 100 - 100 * left / state.total;
  $('clock').classList.toggle('hurry', hurry);
  music.hurry(hurry);
  if (hurry && sec && sec !== lastTick) play('tick');
  lastTick = sec;
}
setInterval(tick, 200);

// ---- chat -----------------------------------------------------------------
function note(text) { chat({ kind: 'system', text }); }
function chat(m) {
  const log = $('log'), low = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  const named = m.kind === 'chat' || m.kind === 'secret';
  const parts = () => (named ? [el('b', {}, m.name + ' '), m.text] : [m.name ? `${m.name} ${m.text}` : m.text]);
  log.append(el('li', { className: m.kind }, ...parts()));
  while (log.children.length > 150) log.firstChild.remove();
  if (low || m.from === state?.you) log.scrollTop = log.scrollHeight;
  $('ticker').replaceChildren(...parts());
  if (m.kind === 'correct') play(m.from === state?.you ? 'correct' : 'other');
  if (m.kind === 'correct' && m.from === state?.you) confetti();
}
$('say').onsubmit = e => {
  e.preventDefault();
  const g = $('guess'), text = g.value.trim();
  if (text) send({ t: 'chat', text });
  g.value = '';
  g.focus();
};
// Keep the phone keyboard up when the send button is tapped.
document.querySelector('#say button').addEventListener('pointerdown', e => e.preventDefault());
$('reacts').append(...REACTIONS.map(e => el('button', { type: 'button', ariaLabel: 'React ' + e, onclick: () => sendReaction(e) }, e)));
function sendReaction(e) {
  send({ t: 'react', e });
  for (const b of $('reacts').children) b.disabled = true;
  setTimeout(() => { for (const b of $('reacts').children) b.disabled = false; }, REACT_MS);
}
function react(m) {
  // Nothing may float over the artist's page: they see it by the player's name, or by the chat line on a phone.
  if (amDrawing()) {
    const card = document.querySelector(`#players [data-id="${m.from}"]`), wide = card?.offsetParent && matchMedia('(min-width: 900px) and (min-height: 521px)').matches;
    const pop = el('span', { className: 'pop' }, m.e, wide ? '' : el('small', {}, m.name)), home = wide ? card : $('ticker');
    home.querySelector('.pop')?.remove();
    home.append(pop);
    return void setTimeout(() => pop.remove(), 1800);
  }
  while ($('floaters').querySelectorAll('.float').length >= 5) $('floaters').querySelector('.float').remove();
  const s = el('span', { className: 'float', style: `left:${8 + Math.random() * 74}%` }, m.e, el('small', {}, m.name));
  $('floaters').append(s);
  setTimeout(() => s.remove(), 2400);
}
function confetti() {
  const bits = Array.from({ length: 36 }, (_, i) => el('i', { style: `left:${50 + (Math.random() - .5) * 30}%;--x:${(Math.random() - .5) * 90}cqw;--y:${-20 - Math.random() * 60}cqh;--turn:${Math.random() * 900}deg;background:${['#2350c8', '#ffd93b', '#e5322d', '#3fae49', '#c05ad8'][i % 5]}` }));
  $('floaters').append(...bits);
  setTimeout(() => bits.forEach(b => b.remove()), 1700);
}
$('votes').addEventListener('click', e => {
  const v = +e.target.closest('button')?.dataset.vote;
  if (v) send({ t: 'vote', v });
});

// ---- bits and pieces ------------------------------------------------------
let toastTimer;
function toast(text, ms = 3200) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').hidden = !text;
  if (text && ms) toastTimer = setTimeout(() => { $('toast').hidden = true; }, ms);
}
// One button steps through: music and sounds, sounds only, silence.
const SOUNDS = ['Music and sounds on', 'Music off, sounds on', 'All sound off'];
let sound = store.get('sound') ?? (store.get('quiet') ? 2 : 0);
function showSound() {
  setMuted(sound === 2);
  music.want(sound === 0 && !!state);
  const icon = sound === 0 ? '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>'
    : `<path d="M4 9v6h4l5 4V5L8 9z"/>${sound === 2 ? '<path d="M17 9l5 6M22 9l-5 6"/>' : '<path d="M17 9q2 3 0 6M20 6q4 6 0 12"/>'}`;
  for (const b of document.querySelectorAll('.sound')) {
    b.innerHTML = `<svg viewBox="0 0 24 24">${icon}</svg>`;
    b.setAttribute('aria-label', 'Sound: ' + SOUNDS[sound]);
    b.dataset.tip = SOUNDS[sound];
  }
}
showSound();
for (const b of document.querySelectorAll('.sound')) b.onclick = () => { sound = (sound + 1) % 3; store.set('sound', sound); showSound(); toast(SOUNDS[sound], 1500); };

// iPhones slide the page under the keyboard instead of shrinking it, so measure what is really visible.
const vv = window.visualViewport;
let full = innerHeight, wide = innerWidth;
function measure() {
  if (innerWidth !== wide) { wide = innerWidth; full = innerHeight; }
  full = Math.max(full, innerHeight);
  document.documentElement.style.setProperty('--vh', vv.height + 'px');
  body.classList.toggle('kb', document.activeElement === $('guess') && vv.height < full * 0.78);
  if (body.dataset.screen === 'game') scrollTo(0, 0);
}
if (vv) { vv.addEventListener('resize', measure); vv.addEventListener('scroll', measure); $('guess').addEventListener('blur', () => setTimeout(measure, 50)); measure(); }

// Refreshed or reopened the page: take the same seat back.
const seat = store.get('seat');
if (!soloOnly && seat && (!invited || invited === seat.code) && Date.now() - seat.at < 3 * 3600000) begin({ t: 'join', code: seat.code, token: seat.token, resume: true });
