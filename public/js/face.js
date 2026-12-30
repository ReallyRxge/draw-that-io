// Little drawn faces. A face is { c: colour, f: which face }.
const INK = '#2a1436';
export const FACE_COLOURS = ['#ffd93b', '#7fd1ff', '#ff8f6b', '#9be08a', '#c9a2ff', '#ff6f91', '#5fd6c2', '#ffffff'];
const BLOB = ['M50 8c26-2 42 16 41 42S76 93 49 92 7 74 8 48 26 9 50 8', 'M22 12c20-6 48-5 62 4 10 14 10 46 4 62-16 14-52 14-68 6C8 66 9 26 22 12'];
const EYES = {
  dots: '<path d="M35 42v8M65 42v8"/>',
  wide: '<g stroke="#2a1436"><circle cx="35" cy="45" r="8" fill="#fff"/><circle cx="65" cy="45" r="8" fill="#fff"/><path d="M37 46h.1M67 46h.1"/></g>',
  happy: '<path d="M28 48q7-10 14 0M58 48q7-10 14 0"/>',
  squeezed: '<path d="M28 42l12 6-12 5M72 42l-12 6 12 5"/>',
  wink: '<path d="M27 45h16M65 41v8"/>',
  shades: '<path d="M24 40h22v8q-11 9-22 0zM54 40h22v8q-11 9-22 0zM46 42h8" fill="#2a1436"/>',
  one: '<g stroke="#2a1436"><circle cx="50" cy="42" r="13" fill="#fff"/><path d="M52 44h.1"/></g>',
  cross: '<path d="M27 35l15 7M73 35l-15 7M36 49v3M64 49v3"/>',
  dead: '<path d="M29 40l12 11M41 40L29 51M59 40l12 11M71 40L59 51"/>',
  love: '<path stroke="#a3122a" fill="#e5322d" stroke-width="2" d="M35 54q-13-9-8-15 5-4 8 2 3-6 8-2 5 6-8 15zM65 54q-13-9-8-15 5-4 8 2 3-6 8-2 5 6-8 15z"/>',
};
const MOUTH = {
  smile: '<path d="M34 65q16 15 32 0"/>', flat: '<path d="M38 70h24"/>', sad: '<path d="M35 73q15-13 30 0"/>', wobble: '<path d="M32 68q5-6 9 0t9 0 9 0 9 0"/>',
  grin: '<path stroke="#2a1436" d="M34 63h32q-3 18-16 18t-16-18z" fill="#fff"/>', oh: '<circle cx="50" cy="69" r="7" fill="#2a1436"/>',
  tongue: '<path d="M34 66q16 12 32 0"/><path stroke="#2a1436" d="M52 72v8q5 5 9 0v-10" fill="#ff6f91"/>', teeth: '<path stroke="#2a1436" d="M34 66h32v9H34zM42 66v9M50 66v9M58 66v9" fill="#fff"/>',
};
// A short, hand-picked set, so it is quick to go through them all.
const FACES = [['dots', 'smile'], ['happy', 'grin'], ['wide', 'oh'], ['wink', 'tongue'], ['shades', 'smile'], ['shades', 'flat'], ['cross', 'teeth'], ['cross', 'sad'], ['love', 'grin'], ['one', 'smile'], ['one', 'teeth'], ['squeezed', 'tongue'], ['squeezed', 'wobble'], ['dead', 'wobble'], ['wide', 'teeth'], ['dots', 'sad']];
export const FACE_COUNT = FACES.length;

const isDark = c => { const n = parseInt(c.slice(1), 16); return (n >> 16) * 0.3 + (n >> 8 & 255) * 0.59 + (n & 255) * 0.11 < 95; };
const valid = a => a && /^#[0-9a-f]{6}$/i.test(a.c) && Number.isInteger(a.f);
export const randomFace = () => ({ c: FACE_COLOURS[Math.floor(Math.random() * FACE_COLOURS.length)], f: Math.floor(Math.random() * FACE_COUNT) });
export const savedFace = a => (valid(a) ? { c: a.c, f: a.f % FACE_COUNT } : randomFace());

export function face(a) {
  const { c, f } = valid(a) ? a : { c: FACE_COLOURS[0], f: 0 };
  const [eyes, mouth] = FACES[Math.abs(f) % FACE_COUNT];
  const d = document.createElement('div');
  d.className = 'av';
  // Only a checked colour and pieces of the fixed drawings above reach this markup.
  d.innerHTML = `<svg viewBox="0 0 100 100" style="stroke-width:4.5" aria-hidden="true"><path d="${BLOB[f % 2]}" fill="${c}" stroke="${INK}"/><g stroke="${isDark(c) ? '#fff' : INK}">${EYES[eyes]}${MOUTH[mouth]}</g></svg>`;
  return d;
}
