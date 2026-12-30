// The artist's AI help, in three levels: ideas, a dotted outline to trace, and a full guide. Only the artist ever sees it.
import { WORDS } from './words.js';
import { showNote } from './tips.js';
import { guideline, details } from './guide.js';

const $ = id => document.getElementById(id);
const known = new Set(Object.values(WORDS).flat());

const GW = 400, GH = 300; // fine enough for a guideline, and quick on a phone

/** Draw a dotted guideline from the AI's picture: its outer shape, or with full set, the lines inside as well. The picture itself is never shown. */
function trace(pic, full) {
  const small = Object.assign(document.createElement('canvas'), { width: GW, height: GH }), s = small.getContext('2d', { willReadFrequently: true });
  const k = Math.min(GW / pic.width, GH / pic.height), w = pic.width * k, h = pic.height * k;
  s.fillStyle = '#fff';
  s.fillRect(0, 0, GW, GH);
  s.imageSmoothingQuality = 'high';
  s.drawImage(pic, (GW - w) / 2, (GH - h) / 2, w, h);
  const d = s.getImageData(0, 0, GW, GH).data;
  const dark = Uint8Array.from({ length: GW * GH }, (_, i) => +(d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11 < 185));
  const paths = (full ? details : guideline)(dark, GW, GH), c = $('trace'), x = c.getContext('2d'), z = c.width / GW;
  x.clearRect(0, 0, c.width, c.height);
  x.lineCap = x.lineJoin = 'round';
  x.lineWidth = full ? 5 : 6;
  x.setLineDash([2, full ? 11 : 13]);
  x.strokeStyle = '#2350c8';
  for (const p of paths) {
    x.beginPath();
    for (let i = 0; i < p.length; i += 2) x.lineTo(p[i] * z, p[i + 1] * z);
    x.stroke();
  }
  return paths.length > 0;
}

export function setupHelp() {
  const button = $('help'), menu = $('levels'), another = $('another');
  // got.pics holds each version of the guideline that has been fetched. level 0 is off.
  let word = null, got = {}, level = 0, version = 1, busy = 0;
  const pic = () => got.pics?.[version];

  function draw() {
    button.setAttribute('aria-pressed', level > 0);
    button.lastElementChild.textContent = busy ? 'Thinking…' : level ? `Level ${level}` : 'AI help';
    for (const b of menu.querySelectorAll('[data-level]')) b.setAttribute('aria-checked', +b.dataset.level === level);
    another.hidden = level < 2 || !pic();
    another.disabled = busy > 0;
    $('ideas').hidden = !level || !got.tips;
    $('trace').hidden = level < 2 || !pic();
  }
  function open() {
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    const r = button.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, r.right - menu.offsetWidth)) + 'px';
    menu.style.top = Math.max(8, r.top - menu.offsetHeight - 8) + 'px';
  }
  function close() {
    if (menu.contains(document.activeElement)) button.focus();
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  }

  /** Fetch one part of the help for this word. Returns undefined, after saying why, if it did not work. */
  async function ask(what, query = '') {
    const mine = word;
    busy++;
    draw();
    let out, status = 0;
    try {
      const r = await fetch(`help/${what}?word=${encodeURIComponent(mine)}${query}`, { signal: AbortSignal.timeout(30000) });
      status = r.status;
      if (r.ok) out = what === 'tips' ? await r.json() : await createImageBitmap(await r.blob());
    } catch { /* offline, or it took too long */ }
    if (word !== mine) return;
    busy--;
    if (!out) showNote(...(status === 429 ? ['No AI help left today', 'It comes back tomorrow'] : what === 'tips' ? ['No ideas this time', 'Pick a level to try again'] : ['No guideline this time', 'Pick a level to try again']));
    draw();
    return out;
  }
  async function loadTips() {
    const tips = await ask('tips');
    if (!tips) return;
    got.tips = true;
    $('ideas').replaceChildren(...tips.map(t => Object.assign(document.createElement('li'), { textContent: t })));
  }
  async function loadPic(v) {
    const p = await ask('outline', v > 1 ? '&v=' + v : '');
    if (p) { (got.pics ??= {})[v] = p; version = v; }
    return !!p;
  }
  async function choose(next) {
    const mine = word;
    level = next;
    close();
    draw();
    if (!busy) await Promise.all([level && !got.tips && loadTips(), level > 1 && !pic() && loadPic(version)]);
    if (word !== mine) return;
    // Still nothing to trace? Drop back to what there is. (Someone may have picked a different level while waiting.)
    if (level > 1 && !pic()) level = got.tips ? 1 : 0;
    if (level === 1 && !got.tips) level = 0;
    if (level > 1) trace(pic(), level === 3);
    draw();
  }

  button.addEventListener('click', () => (menu.hidden ? open() : close()));
  menu.addEventListener('click', e => { const b = e.target.closest('[data-level]'); if (b && !busy) choose(+b.dataset.level); });
  another.addEventListener('click', async () => {
    const mine = word, next = version % 3 + 1;
    close();
    if (got.pics[next]) version = next; else if (!await loadPic(next)) return;
    if (word !== mine || level < 2) return;
    trace(pic(), level === 3);
    draw();
    showNote('Another guideline', `${version} of 3`);
  });
  document.addEventListener('pointerdown', e => { if (!menu.hidden && !e.target.closest('#levels, #help')) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) close(); });
  addEventListener('resize', () => { if (!menu.hidden) close(); });
  // The ideas sit on top of the drawing, so they step aside as soon as it starts.
  $('canvas').addEventListener('pointerdown', () => { $('ideas').hidden = true; });

  /** Call with the word being drawn, or null when it is not your turn. */
  return function setWord(next) {
    if (next === word) return;
    word = next; got = {}; level = busy = 0; version = 1;
    close();
    button.hidden = !known.has(word); // people's own words stay private
    draw();
  };
}
