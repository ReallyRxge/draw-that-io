// Practice on your own: the real game rules, running in the page, with three computer players.
import { Game } from './engine.js';
import { W, H } from './board.js';

const K = '#1d1a26', R = '#e5322d', B = '#2f6fde', Y = '#ffd02e', G = '#2f9e4f', N = '#8a5a35', O = '#f58220', P = '#f583b0', S = '#9ad7f5', GR = '#9a9aa5';
const line = (c, w, ...p) => ({ c, w, p });
const oval = (c, w, x, y, rx, ry = rx, a = 0, z = Math.PI * 2) => ({ c, w, p: Array.from({ length: 41 }, (_, i) => { const t = a + (z - a) * i / 40; return [x + Math.cos(t) * rx, y + Math.sin(t) * ry]; }).flat() });
const box = (c, w, x, y, bw, bh) => line(c, w, x, y, x + bw, y, x + bw, y + bh, x, y + bh, x, y);
const fill = (c, x, y) => ({ c, x, y });

const DOODLES = {
  house: [box(K, 12, 380, 420, 440, 340), line(K, 12, 330, 430, 600, 200, 870, 430, 330, 430), fill(R, 600, 330), fill(Y, 420, 700), box(K, 10, 550, 590, 110, 170), fill(N, 600, 700), box(K, 10, 700, 500, 80, 80), fill(S, 740, 540)],
  fish: [oval(K, 12, 560, 450, 250, 150), line(K, 12, 800, 440, 980, 310, 970, 590, 800, 465), fill(O, 560, 450), fill(O, 930, 450), oval(K, 14, 430, 410, 16), oval(K, 9, 600, 460, 60, 60, -1, 1), oval(B, 9, 230, 300, 26), oval(B, 9, 270, 210, 16)],
  snowman: [oval(K, 11, 600, 640, 190, 170), oval(K, 11, 600, 370, 120, 105), oval(K, 18, 560, 345, 6), oval(K, 18, 640, 345, 6), line(O, 20, 600, 375, 690, 395), oval(K, 16, 600, 560, 5), oval(K, 16, 600, 640, 5), line(N, 12, 420, 590, 250, 470), line(N, 12, 780, 590, 950, 470), line(R, 34, 500, 460, 600, 485, 700, 460), box(K, 12, 520, 150, 160, 110), line(K, 14, 460, 265, 740, 265), fill(K, 600, 200)],
  tree: [line(K, 12, 540, 540, 530, 800, 670, 800, 660, 540), oval(K, 12, 600, 350, 260, 200), fill(G, 600, 350), fill(N, 600, 700), oval(R, 26, 500, 320, 9), oval(R, 26, 660, 270, 9), oval(R, 26, 700, 420, 9), oval(R, 26, 560, 440, 9)],
  car: [line(K, 12, 230, 620, 230, 480, 380, 470, 480, 330, 760, 330, 860, 470, 980, 490, 980, 620, 230, 620), fill(R, 600, 560), line(K, 10, 420, 470, 500, 360, 600, 360, 600, 470, 420, 470), fill(S, 550, 420), line(K, 10, 640, 470, 640, 360, 745, 360, 820, 470, 640, 470), fill(S, 700, 420), oval(K, 40, 390, 630, 52), oval(K, 40, 820, 630, 52)],
  cat: [oval(K, 12, 600, 480, 220, 190), line(K, 12, 410, 385, 400, 200, 530, 305), line(K, 12, 670, 305, 800, 200, 790, 385), fill(O, 600, 420), oval(G, 26, 520, 440, 14), oval(G, 26, 680, 440, 14), line(P, 18, 580, 515, 620, 515, 600, 535, 580, 515), oval(K, 9, 570, 545, 30, 30, 0, 3), oval(K, 9, 630, 545, 30, 30, 0, 3), line(K, 7, 440, 520, 270, 490), line(K, 7, 440, 550, 270, 570), line(K, 7, 760, 520, 930, 490), line(K, 7, 760, 550, 930, 570)],
  'ice cream': [line(K, 12, 460, 450, 600, 820, 740, 450, 460, 450), fill(Y, 600, 600), line(N, 7, 510, 470, 650, 680), line(N, 7, 690, 470, 550, 680), oval(K, 12, 600, 340, 160, 125), fill(P, 600, 340), oval(R, 34, 600, 185, 14), line(K, 7, 605, 170, 640, 110)],
  flower: [line(G, 18, 600, 450, 610, 820), oval(G, 14, 700, 680, 85, 32), fill(G, 700, 680), ...[0, 1, 2, 3, 4].map(i => oval(P, 60, 600 + Math.cos(i * 1.257) * 110, 340 + Math.sin(i * 1.257) * 110, 36)), oval(Y, 60, 600, 340, 26)],
  balloon: [oval(K, 11, 600, 330, 170, 205), fill(R, 600, 330), line(K, 10, 600, 535, 570, 570, 630, 570, 600, 535), line(K, 7, 600, 570, 640, 650, 560, 730, 610, 830), oval('#ffffff', 20, 530, 260, 34, 60, 3.3, 4.6)],
  rainbow: [...[R, O, Y, G, B].map((c, i) => oval(c, 42, 600, 680, 420 - i * 41, 420 - i * 41, Math.PI, Math.PI * 2)), oval(GR, 60, 190, 700, 60, 30), oval(GR, 60, 1010, 700, 60, 30)],
};
const DECOYS = ['potato', 'your nan', 'a boat?', 'cheese', 'is it a dog', 'wheel', 'volcano', 'hat', 'big ben', 'dinosaur', 'sausage', 'aeroplane', 'a very sad horse'];
const BOTS = [['Biscuit', { c: '#ff8f6b', f: 2 }], ['Pickle', { c: '#c9a2ff', f: 12 }], ['Gravy', { c: '#ffffff', f: 4 }]];

export function startSolo({ name, avatar, onMessage }) {
  let me, stopped = false, turn = 0;
  const bots = new Set(), timers = new Set();
  const wait = (ms, f) => { const id = setTimeout(() => { timers.delete(id); if (!stopped) f(); }, ms); timers.add(id); };
  const rand = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  let doodles = Object.keys(DOODLES);

  const game = new Game({
    code: 'SOLO',
    send: (id, m) => { if (id === me) onMessage(m); },
    picker: p => {
      if (!bots.has(p.id)) return null;
      if (!doodles.length) doodles = Object.keys(DOODLES);
      return doodles.splice(Math.floor(Math.random() * doodles.length), 1);
    },
  });

  function draw(id, ops, mine) {
    const play = i => {
      if (turn !== mine || i >= ops.length) return;
      const op = ops[i], d = m => game.handle(id, { t: 'd', ...m });
      if (!op.p) { d({ k: 'fill', ...op }); return wait(500, () => play(i + 1)); }
      // Fill in extra points along straight lines, with a slight wobble, so it looks drawn by hand.
      const pts = [];
      for (let k = 2; k < op.p.length; k += 2) {
        const [x0, y0, x1, y1] = op.p.slice(k - 2, k + 2), n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 24));
        for (let s = 1; s <= n; s++) { const end = s === n ? 0 : 2.5; pts.push(x0 + (x1 - x0) * s / n + rand(-end, end), y0 + (y1 - y0) * s / n + rand(-end, end)); }
        if (n > 3) pts.push(x1, y1);
      }
      d({ k: 'start', b: 'pen', c: op.c, w: op.w, x: op.p[0], y: op.p[1] });
      const feed = () => {
        if (turn !== mine) return;
        if (!pts.length) { d({ k: 'end' }); return wait(rand(250, 700), () => play(i + 1)); }
        d({ k: 'pts', p: pts.splice(0, 6) });
        wait(45, feed);
      };
      feed();
    };
    wait(700, () => play(0));
  }

  function guesses(id, mine) {
    const right = Date.now() + rand(0.2, 0.85) * game.settings.time * 1000;
    const again = () => {
      if (turn !== mine || game.phase !== 'drawing') return;
      const something = game.board.ops.length > 1;
      if (something && Date.now() > right) return game.handle(id, { t: 'chat', text: game.word });
      if (something) game.handle(id, { t: 'chat', text: pick(DECOYS) });
      wait(rand(5000, 13000), again);
    };
    wait(rand(4000, 10000), again);
  }

  // Watch for new turns and set the bots going.
  let seen = '';
  const watch = setInterval(() => {
    const key = `${game.phase}/${game.round}/${game.drawerId}`;
    if (key === seen) return;
    seen = key;
    const mine = ++turn, d = game.drawerId;
    if (game.phase === 'choosing' && bots.has(d)) wait(1500, () => turn === mine && game.handle(d, { t: 'pick', i: 0 }));
    if (game.phase === 'drawing') {
      if (bots.has(d)) draw(d, DOODLES[game.word] || [], mine);
      for (const id of bots) if (id !== d) guesses(id, mine);
    }
  }, 100);

  // The page is told about the game after this function has returned.
  wait(0, () => {
    // The first id is known before join() sends anything, so no message is missed.
    me = 'p1';
    onMessage({ t: 'welcome', code: 'SOLO', token: null });
    game.join({ name, avatar });
    for (const [n, a] of BOTS) bots.add(game.join({ name: n, avatar: a }).player.id);
    game.handle(me, { t: 'settings', rounds: 2 });
  });
  return {
    send: m => game.handle(me, m),
    close: () => { stopped = true; clearInterval(watch); for (const t of timers) clearTimeout(t); game.destroy(); },
  };
}
