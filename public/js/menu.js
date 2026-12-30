// A small menu that opens from a tool button: hold the button, or press it again once it is chosen.
const $ = id => document.getElementById(id);
const HOLD_MS = 320;

/**
 * bar: the element holding the buttons marked data-group. items(group) gives the menu's HTML, current(group) the chosen
 * tool, option(name) switches a setting marked data-opt without closing the menu, tap(group) handles a short press and returns true if the menu should open, and choose(tool) takes the pick.
 */
export function setupMenu({ bar, items, current, option, tap, choose }) {
  const menu = $('menu');
  let timer, from = null, handled = false;
  const itemAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('#menu button');
  const all = () => [...menu.querySelectorAll('button')];
  function pick(b, focus) {
    if (b.dataset.tool) return choose(b.dataset.tool);
    const { opt } = b.dataset;
    option(opt);
    open(from);
    if (focus) menu.querySelector(`[data-opt=${opt}]`).focus();
  }

  function open(button, focus) {
    const group = button.dataset.group;
    from = button;
    menu.innerHTML = items(group);
    menu.dataset.for = group;
    menu.setAttribute('aria-label', button.dataset.name);
    for (const b of menu.querySelectorAll('[data-tool]')) b.setAttribute('aria-checked', b.dataset.tool === current(group));
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    const r = button.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    menu.style.top = Math.max(8, r.top - h - 8) + 'px';
    if (focus) menu.querySelector('[data-tool][aria-checked=true]').focus();
  }
  function close() {
    clearTimeout(timer);
    if (menu.hidden) return;
    if (menu.contains(document.activeElement)) from.focus();
    menu.hidden = true;
    from.setAttribute('aria-expanded', 'false');
  }

  bar.addEventListener('pointerdown', e => {
    const b = e.target.closest('[data-group]');
    handled = false;
    if (!b || e.button) return;
    if (!menu.hidden && from === b) { handled = true; return close(); }
    clearTimeout(timer);
    timer = setTimeout(() => { handled = true; open(b); }, HOLD_MS);
  });
  // Still holding? Slide on to a choice and let go to take it.
  document.addEventListener('pointermove', e => {
    if (menu.hidden || !e.buttons) return;
    const over = itemAt(e);
    for (const b of all()) b.classList.toggle('over', b === over);
  });
  document.addEventListener('pointerup', e => {
    clearTimeout(timer);
    const b = !menu.hidden && handled && itemAt(e);
    if (b) pick(b);
  });
  document.addEventListener('pointercancel', () => clearTimeout(timer));
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#menu, [data-group]')) close(); });
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-group]');
    if (!b) return;
    if (handled) { handled = false; return; }
    if (!menu.hidden) return close();
    if (tap(b.dataset.group)) open(b, !e.detail); // no detail means the keyboard pressed it
  });
  bar.addEventListener('contextmenu', e => {
    const b = e.target.closest('[data-group]');
    e.preventDefault(); // a long press on Android, or a right click
    if (b && menu.hidden) { clearTimeout(timer); handled = false; open(b); }
  });
  menu.addEventListener('contextmenu', e => e.preventDefault());
  menu.addEventListener('click', e => { const b = e.target.closest('button'); if (b) pick(b, !e.detail); });
  menu.addEventListener('keydown', e => {
    const list = all(), i = list.indexOf(document.activeElement);
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); list[(i + step + list.length) % list.length].focus(); }
    if (e.key === 'Tab') close();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  addEventListener('resize', close);
  return { close };
}
