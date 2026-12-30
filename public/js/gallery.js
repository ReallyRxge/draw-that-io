// Keeps a picture of every drawing in this game, on this device only, to look back on at the end.
const $ = id => document.getElementById(id), MOST = 60;
const kept = new Map();
const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const score = d => d.votes.up - d.votes.down;

function view(d) {
  const v = $('viewer'), a = v.querySelector('a');
  v.querySelector('img').src = v.querySelector('a').href = d.url;
  v.querySelector('img').alt = `${d.word}, drawn by ${d.name}`;
  v.querySelector('p').textContent = `${d.word}, drawn by ${d.name}`;
  a.download = d.word.replace(/[^\p{L}\p{N}]+/gu, '-') + '.png';
  v.showModal();
}
$('viewer').addEventListener('click', e => { if (e.target === e.currentTarget || e.target.closest('button')) e.currentTarget.close(); });

export const gallery = {
  /** Remember the drawing now on the page. Votes can still arrive after the first call. */
  keep(key, painter, about) {
    const old = kept.get(key);
    if (old) return void Object.assign(old, about);
    const d = { ...about, url: '' };
    kept.set(key, d);
    const c = make('canvas', { width: 800, height: 600 });
    c.getContext('2d').drawImage(painter.base, 0, 0, 800, 600);
    c.toBlob(b => { if (b && kept.get(key) === d) d.url = URL.createObjectURL(b); });
    if (kept.size > MOST) this.drop(kept.keys().next().value);
  },
  drop(key) { URL.revokeObjectURL(kept.get(key).url); kept.delete(key); },
  clear() { for (const key of [...kept.keys()]) this.drop(key); if ($('viewer').open) $('viewer').close(); },
  /** The drawings, best liked first, ready to go on the final page. */
  show() {
    const all = [...kept.values()].filter(d => d.url).sort((a, b) => score(b) - score(a));
    if (!all.length) return '';
    return make('div', { id: 'gallery' }, make('h3', { textContent: 'Your drawings' }), make('ul', {}, ...all.map((d, i) => {
      const best = i === 0 && score(d) > 0;
      return make('li', { className: best ? 'best' : '' }, make('button', { type: 'button', onclick: () => view(d) },
        make('img', { src: d.url, alt: '' }), make('b', { textContent: d.word }), `by ${d.name}`, best ? make('small', { textContent: '⭐ Favourite' }) : ''));
    })));
  },
};
