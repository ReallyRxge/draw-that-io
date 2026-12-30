// Background music, played note by note on the page's own synthesiser, so there is nothing to download.
// Four sections of eight bars: the tune, a calmer middle, the band on its own, and the middle again.
const CHORDS = {
  a: [[48, 64, 67, 71], [45, 60, 64, 67], [50, 60, 65, 69], [43, 59, 62, 65], [48, 64, 67, 71], [45, 60, 64, 67], [41, 60, 64, 69], [48, 64, 67, 69]],
  b: [[41, 60, 64, 69], [40, 59, 62, 67], [50, 60, 65, 69], [48, 60, 64, 67], [41, 60, 64, 69], [40, 59, 62, 67], [50, 60, 65, 69], [43, 59, 62, 65]],
};
// Each bar: [eighth-note step, note, length in steps].
const TUNE = {
  a: [
    [[0, 76, 2], [2, 79, 2], [4, 81, 1], [5, 79, 2], [7, 76, 1]], [[0, 72, 2], [2, 74, 1], [3, 76, 4]],
    [[0, 77, 2], [2, 81, 2], [4, 79, 1], [5, 77, 2], [7, 74, 1]], [[0, 71, 2], [2, 74, 1], [3, 79, 4]],
    [[0, 76, 2], [2, 79, 2], [4, 81, 1], [5, 79, 2], [7, 76, 1]], [[0, 72, 1], [1, 74, 1], [2, 76, 2], [4, 81, 3]],
    [[0, 81, 2], [2, 79, 1], [3, 77, 2], [5, 74, 2], [7, 71, 1]], [[0, 72, 5]],
  ],
  b: [
    [[0, 84, 3], [3, 81, 4]], [[0, 83, 3], [3, 79, 4]], [[0, 81, 3], [3, 77, 2], [6, 76, 1], [7, 77, 1]], [[0, 79, 6]],
    [[0, 84, 3], [3, 81, 4]], [[0, 83, 3], [3, 79, 4]], [[0, 77, 2], [2, 76, 2], [4, 74, 3]], [[0, 79, 2], [2, 77, 2], [4, 74, 2], [6, 71, 2]],
  ],
};
const SECTIONS = [['a', true], ['b', true], ['a', false], ['b', true]];
export const BARS = SECTIONS.length * 8;
const hz = n => 440 * 2 ** ((n - 69) / 12);

function pluck(ctx, out, type, note, t, length, loud) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.value = hz(note);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(loud, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0008, t + length);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + length + 0.02);
}
function shake(ctx, out, t, loud) {
  if (!ctx.shaker) {
    const b = ctx.shaker = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = ctx.shaker;
  f.type = 'highpass'; f.frequency.value = 6000;
  g.gain.value = loud;
  s.connect(f).connect(g).connect(out);
  s.start(t);
}

/** Put one bar in the diary, starting at time t. beat is the length of a beat in seconds. */
export function playBar(ctx, out, n, t, beat) {
  const [part, tune] = SECTIONS[Math.floor(n / 8) % SECTIONS.length], bar = n % 8, chord = CHORDS[part][bar];
  const at = step => t + (Math.floor(step / 2) + (step % 2 ? 0.6 : 0)) * beat; // a gentle swing
  pluck(ctx, out, 'triangle', chord[0], at(0), beat * 1.6, 0.3);
  pluck(ctx, out, 'triangle', chord[0] + (bar % 2 ? 12 : 7), at(4), beat * 1.2, 0.22);
  for (const step of [2, 6]) for (const [i, note] of chord.slice(1).entries()) pluck(ctx, out, 'triangle', note, at(step) + i * 0.014, beat * 0.7, 0.07);
  pluck(ctx, out, 'triangle', chord[2], at(5), beat * 0.4, 0.05);
  for (let s = 0; s < 8; s++) shake(ctx, out, at(s), s % 4 === 2 ? 0.1 : 0.04);
  if (tune) for (const [step, note, length] of TUNE[part][bar]) {
    pluck(ctx, out, 'sine', note, at(step), beat * (0.35 + length * 0.4), 0.16);
    pluck(ctx, out, 'sine', note + 24, at(step), 0.09, 0.03); // the knock of the beater
  }
}

const BEAT = 60 / 104, FAST = 60 / 132;
export function createMusic(getContext) {
  let out, bar = 0, next = 0, wanted = false, hurry = false, playing = false;
  function pump() {
    const ctx = getContext(), on = wanted && ctx?.state === 'running' && !document.hidden;
    if (on && !playing) {
      out = ctx.createGain();
      out.gain.setValueAtTime(0.0001, ctx.currentTime);
      out.gain.linearRampToValueAtTime(0.45, ctx.currentTime + 1.2);
      out.connect(ctx.destination);
      next = ctx.currentTime + 0.1;
      bar -= bar % 8;
    }
    if (!on && playing) { const old = out; old.gain.cancelScheduledValues(0); old.gain.setTargetAtTime(0, ctx.currentTime, 0.08); setTimeout(() => old.disconnect(), 600); }
    playing = on;
    if (!on) return;
    while (next < ctx.currentTime + 0.6) {
      const beat = hurry ? FAST : BEAT;
      playBar(ctx, out, bar, next, beat);
      next += beat * 4;
      bar = (bar + 1) % BARS;
    }
  }
  setInterval(pump, 200);
  document.addEventListener('visibilitychange', pump);
  return {
    want(yes) { if (wanted !== yes) { wanted = yes; pump(); } },
    /** The last few seconds of a turn play faster. */
    hurry(yes) { hurry = yes; },
    get playing() { return playing; },
  };
}
