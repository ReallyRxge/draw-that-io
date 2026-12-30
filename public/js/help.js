// The artist's AI help: a dotted guideline to trace and three ideas. Only the artist ever sees it.
import { WORDS } from './words.js';
import { showNote } from './tips.js';
import { guideline } from './guide.js';

const $ = id => document.getElementById(id);
const known = new Set(Object.values(WORDS).flat());

const GW = 400, GH = 300; // fine enough for a guideline, and quick on a phone

/** Draw a dotted guideline around the main shapes in the AI's picture. The picture itself is never shown. */
function trace(pic) {
  const small = Object.assign(document.createElement('canvas'), { width: GW, height: GH }), s = small.getContext('2d', { willReadFrequently: true });
  const k = Math.min(GW / pic.width, GH / pic.height), w = pic.width * k, h = pic.height * k;
  s.fillStyle = '#fff';
  s.fillRect(0, 0, GW, GH);
  s.imageSmoothingQuality = 'high';
  s.drawImage(pic, (GW - w) / 2, (GH - h) / 2, w, h);
  const d = s.getImageData(0, 0, GW, GH).data;
  const dark = Uint8Array.from({ length: GW * GH }, (_, i) => +(d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11 < 185));
  const paths = guideline(dark, GW, GH), c = $('trace'), x = c.getContext('2d'), z = c.width / GW;
  x.clearRect(0, 0, c.width, c.height);
  x.lineCap = x.lineJoin = 'round';
  x.lineWidth = 6;
  x.setLineDash([2, 13]);
  x.strokeStyle = '#2350c8';
  for (const p of paths) {
    x.beginPath();
    for (let i = 0; i < p.length; i += 2) x.lineTo(p[i] * z, p[i + 1] * z);
    x.stroke();
  }
  return paths.length > 0;
}

export function setupHelp() {
  const button = $('help');
  let word = null, got = null, shown = false, waiting = false;

  function draw() {
    button.disabled = waiting;
    button.setAttribute('aria-pressed', shown);
    button.lastElementChild.textContent = waiting ? 'Thinking…' : shown ? 'Hide help' : got ? 'Show help' : 'AI help';
    $('trace').hidden = !shown || !got?.pic;
    $('ideas').hidden = !shown || !got?.tips;
  }

  async function ask(what, mine) {
    const r = await fetch(`help/${what}?word=${encodeURIComponent(mine)}`, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw Object.assign(new Error(what), { status: r.status });
    return r;
  }

  async function fetchHelp() {
    const mine = word, fresh = () => word === mine;
    waiting = true;
    draw();
    const show = part => { if (!fresh()) return; got = { ...got, ...part }; shown = true; draw(); };
    const results = await Promise.allSettled([
      ask('tips', mine).then(r => r.json()).then(tips => {
        if (fresh()) $('ideas').replaceChildren(...tips.map(t => Object.assign(document.createElement('li'), { textContent: t })));
        show({ tips: true });
      }),
      ask('outline', mine).then(r => r.blob()).then(createImageBitmap).then(pic => { if (fresh() && trace(pic)) show({ pic: true }); }),
    ]);
    if (!fresh()) return;
    waiting = false;
    draw();
    const failed = results.find(r => r.status === 'rejected')?.reason;
    if (failed?.status === 429) showNote('No AI help left today', 'It comes back tomorrow');
    else if (!got) showNote('No help this time', 'Tap AI help to try again');
    else if (!got.pic) showNote('No guideline for this one', 'Just the ideas');
  }

  button.addEventListener('click', () => {
    if (!got) return fetchHelp();
    shown = !shown;
    draw();
  });
  // The ideas sit on top of the drawing, so they step aside as soon as it starts.
  $('canvas').addEventListener('pointerdown', () => { $('ideas').hidden = true; });

  /** Call with the word being drawn, or null when it is not your turn. */
  return function setWord(next) {
    if (next === word) return;
    word = next; got = null; shown = waiting = false;
    button.hidden = !known.has(word); // people's own words stay private
    draw();
  };
}
