// AI help for the artist: three ideas for what to draw, and an outline to trace.
// Only words from the game's own list are allowed, so nobody can send the AI anything else.
import { WORDS } from './public/js/words.js';

const TEXT_MODEL = '@cf/google/gemma-4-26b-a4b-it';
const KINDS = {
  characters: 'a well-known character', anime: 'from Japanese anime or manga', screen: 'the title of a film, TV show or video game', animals: 'an animal or creature',
  food: 'a food or drink', places: 'a place or landmark', things: 'an object or a type of person', actions: 'an action or a saying',
};
const KIND_OF = new Map(Object.entries(WORDS).flatMap(([pack, words]) => words.map(w => [w, KINDS[pack]])));

const RULES = `You help someone draw in a quick picture-guessing game. You get a word or phrase from the game. First think what a person would instantly recognise it by: its most famous features, or for a saying, one simple funny scene that shows it literally. Reply with exactly 3 short lines and nothing else. Each line is one drawing step, in order, 3 to 8 words, starting with a verb, naming a real part of the subject rather than vague shapes. British English, family friendly, no numbering, no letters or writing in the picture.`;

export class HelpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Tidy what the model wrote into at most three short lines. */
export function readTips(text) {
  return String(text ?? '').split('\n').map(l => l.replace(/^[\s\d.)*•-]+/, '').replace(/[\s.*]+$/, '')).filter(l => l && l.length <= 80).slice(0, 3);
}

const PICTURES = {
  klein: prompt => {
    const form = new FormData();
    for (const [k, v] of Object.entries({ prompt, width: '1024', height: '768' })) form.append(k, v);
    const r = new Response(form);
    return ['@cf/black-forest-labs/flux-2-klein-4b', { multipart: { body: r.body, contentType: r.headers.get('content-type') } }];
  },
  schnell: prompt => ['@cf/black-forest-labs/flux-1-schnell', { prompt, steps: 4 }],
};

export class Helper {
  /** run(model, input) asks the AI. load(key) and save(key, value) remember answers, so each word is only paid for once. */
  constructor({ run, load, save }) {
    Object.assign(this, { run, load, save });
    this.busy = new Map();
  }

  // Two people asking for the same thing at once share one answer.
  once(key, make) {
    if (!this.busy.has(key)) {
      this.busy.set(key, (async () => {
        const kept = await this.load(key);
        if (kept) return kept;
        const made = await make();
        await this.save(key, made);
        return made;
      })().finally(() => this.busy.delete(key)));
    }
    return this.busy.get(key);
  }

  async ask(model, input) {
    try { return await this.run(model, input); } catch (e) {
      if (/3036|daily free allocation|neurons/i.test(e?.message)) throw new HelpError(429, 'used up for today');
      throw new HelpError(503, 'the AI did not answer');
    }
  }

  kind(word) {
    const kind = KIND_OF.get(word);
    if (!kind) throw new HelpError(404, 'not a word from the list');
    return kind;
  }

  async tips(word) {
    const kind = this.kind(word);
    return this.once('tips:' + word, async () => {
      const r = await this.ask(TEXT_MODEL, {
        messages: [{ role: 'system', content: RULES }, { role: 'user', content: `${word} (${kind})` }],
        max_tokens: 200, chat_template_kwargs: { enable_thinking: false },
      });
      const tips = readTips(r?.response ?? r?.choices?.[0]?.message?.content);
      if (!tips.length) throw new HelpError(503, 'the AI did not answer');
      return tips;
    });
  }

  /** An outline, as the bytes of a picture. Each word can have up to three, in case the first is no good. */
  async outline(word, version = 1) {
    const kind = this.kind(word);
    if (![1, 2, 3].includes(version)) throw new HelpError(404, 'no such version');
    return this.once('outline:' + word + (version > 1 ? ':' + version : ''), async () => {
      const tips = await this.tips(word);
      const prompt = `Very simple black outline drawing of ${word}, ${kind}. ${tips.join('. ')}. Colouring book page for young children, few bold clean black lines, one subject centred and fully in view, plain white background, no shading, no grey, no colour, no words or letters.`;
      // One knows characters better, the other draws bolder lines. Either may turn a word down, so the other is the backup.
      const order = kind === KINDS.characters || kind === KINDS.anime ? ['schnell', 'klein'] : ['klein', 'schnell'];
      if (version === 2) order.reverse();
      for (const name of order) {
        try {
          const r = await this.ask(...PICTURES[name](prompt));
          if (typeof r?.image === 'string' && r.image) return Uint8Array.from(atob(r.image), c => c.charCodeAt(0));
        } catch (e) { if (e.status !== 503) throw e; }
      }
      throw new HelpError(503, 'the AI did not answer');
    });
  }
}
