import { createMusic } from './music.js';

let ctx, muted = false;
const TUNES = { correct: [[660, 0], [990, .09]], other: [[520, 0]], turn: [[440, 0], [554, .1], [660, .2]], end: [[392, 0], [330, .12]], tick: [[880, 0]], win: [[523, 0], [659, .12], [784, .24], [1047, .36]] };
// Browsers only allow sound after a tap, so wake it on the first one.
addEventListener('pointerdown', () => { try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); } catch { /* no sound here */ } });
export const music = createMusic(() => ctx);
export const setMuted = m => { muted = m; };
export function play(name) {
  if (muted || ctx?.state !== 'running') return;
  for (const [f, at] of TUNES[name]) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(name === 'tick' ? .05 : .12, t); g.gain.exponentialRampToValueAtTime(.001, t + .22);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .24);
  }
}
