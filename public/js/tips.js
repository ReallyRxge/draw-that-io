// Names for things: a label when a mouse rests on something, and a short note when a tool is chosen.
const $ = id => document.getElementById(id);
let noteTimer;

/** Fill a label with a name in bold, then an optional shortcut key and a few words on what it does. */
function fill(box, name, about, key) {
  const b = Object.assign(document.createElement('b'), { textContent: name });
  box.replaceChildren(b);
  if (key) box.append(Object.assign(document.createElement('kbd'), { textContent: key }));
  if (about) box.append(Object.assign(document.createElement('span'), { textContent: about }));
}

export function hideTip() { $('tip').hidden = true; }

/** Say which tool is now in hand, at the foot of the drawing. */
export function showNote(name, about) {
  const note = $('note');
  fill(note, name, about);
  note.hidden = false;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(hideNote, 1800);
}
export function hideNote() { clearTimeout(noteTimer); $('note').hidden = true; }

function showTip(target) {
  const tip = $('tip'), { tip: name, about, key } = target.dataset;
  fill(tip, name, about, key);
  tip.hidden = false;
  const r = target.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  tip.style.top = (r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8) + 'px';
}

document.addEventListener('pointerover', e => {
  // A finger has no hover, so touch screens get the note instead.
  const t = e.pointerType !== 'touch' && !e.buttons && e.target.closest?.('[data-tip]');
  if (t) showTip(t); else hideTip();
});
document.documentElement.addEventListener('pointerleave', hideTip);
document.addEventListener('pointerdown', hideTip);
document.addEventListener('keydown', hideTip);
document.addEventListener('focusin', e => { if (e.target.matches('[data-tip]:focus-visible')) showTip(e.target); });
document.addEventListener('focusout', hideTip);
addEventListener('scroll', hideTip, true);
