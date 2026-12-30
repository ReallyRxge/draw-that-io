// Little drawn faces: a blob, some eyes and a mouth, picked by three numbers from 0 to 7.
const SKIN = ['#ffd93b', '#7fd1ff', '#ff8f6b', '#9be08a', '#c9a2ff', '#ff6f91', '#ffffff', '#5fd6c2'];
const BLOB = ['M50 8c26-2 42 16 41 42S76 93 49 92 7 74 8 48 26 9 50 8', 'M22 12c20-6 48-5 62 4 10 14 10 46 4 62-16 14-52 14-68 6C8 66 9 26 22 12'];
const EYES = [
  '<path d="M35 42v8M65 42v8"/>', '<circle cx="35" cy="45" r="8" fill="#fff"/><circle cx="65" cy="45" r="8" fill="#fff"/><path d="M37 46h.1M67 46h.1"/>',
  '<path d="M28 48q7-10 14 0M58 48q7-10 14 0"/>', '<path d="M28 42l12 6-12 5M72 42l-12 6 12 5"/>', '<path d="M27 45h16M65 41v8"/>',
  '<path d="M24 40h22v8q-11 9-22 0zM54 40h22v8q-11 9-22 0zM46 42h8" fill="#2a1436"/>', '<circle cx="50" cy="42" r="13" fill="#fff"/><path d="M52 44h.1"/>', '<path d="M28 36l14 5M72 36l-14 5M36 49v3M64 49v3"/>',
];
const MOUTH = [
  '<path d="M34 65q16 15 32 0"/>', '<path d="M38 70h24"/>', '<path d="M34 63h32q-3 18-16 18t-16-18z" fill="#fff"/>', '<circle cx="50" cy="69" r="7" fill="#2a1436"/>',
  '<path d="M35 73q15-13 30 0"/>', '<path d="M34 66q16 12 32 0M52 72v8q5 5 9 0v-10" fill="#ff6f91"/>', '<path d="M32 68q5-6 9 0t9 0 9 0 9 0"/>', '<path d="M34 66h32v9H34zM42 66v9M50 66v9M58 66v9" fill="#fff"/>',
];
export const randomFace = () => [0, 0, 0].map(() => Math.floor(Math.random() * 8));
export function face([c, e, m]) {
  const d = document.createElement('div');
  d.className = 'av';
  // Only indexes into the fixed lists above reach this markup.
  d.innerHTML = `<svg viewBox="0 0 100 100" style="stroke:#2a1436;stroke-width:4.5" aria-hidden="true"><path d="${BLOB[(c + e) % 2]}" fill="${SKIN[c & 7]}"/>${EYES[e & 7]}${MOUTH[m & 7]}</svg>`;
  return d;
}
