import test from 'node:test';
import assert from 'node:assert/strict';
import { Helper, readTips } from '../help.js';

function setup(run) {
  const kept = new Map(), asked = [];
  const helper = new Helper({
    run: async (model, input) => { asked.push(model); return run ? run(model, input) : model.includes('flux') ? { image: btoa('picture') } : { choices: [{ message: { content: '1. Draw a round body\n2. Add a stalk.\n- Add one leaf\nExtra' } }] }; },
    load: async k => kept.get(k), save: async (k, v) => { kept.set(k, v); },
  });
  return { helper, asked, kept };
}

test('ideas are tidied into three short lines', () => {
  assert.deepEqual(readTips('1. Draw a ball.\n\n* **Add 2 eyes**\n- Add a tail \nmore'), ['Draw a ball', 'Add 2 eyes', 'Add a tail']);
  assert.deepEqual(readTips(null), []);
});

test('each word is only asked about once, even by two people at the same time', async () => {
  const { helper, asked } = setup();
  const [a, b] = await Promise.all([helper.outline('apple'), helper.outline('apple')]);
  assert.equal(new TextDecoder().decode(a), 'picture'); assert.equal(a, b);
  assert.deepEqual(await helper.tips('apple'), ['Draw a round body', 'Add a stalk', 'Add one leaf']);
  assert.equal(asked.length, 2, 'one for the ideas, one for the picture');
});

test('only words from the list reach the AI', async () => {
  const { helper, asked } = setup();
  for (const w of ['', 'Dave from work', 'constructor']) {
    await assert.rejects(helper.tips(w), { status: 404 });
    await assert.rejects(helper.outline(w), { status: 404 });
  }
  assert.equal(asked.length, 0);
});

test('running out for the day and other failures are told apart, and never remembered', async () => {
  let fail = '3036: You have used up your daily free allocation of 10,000 neurons';
  const { helper, kept } = setup(() => { if (fail) throw new Error(fail); return { response: 'Draw a ball' }; });
  await assert.rejects(helper.tips('apple'), { status: 429 });
  fail = '3040: Capacity temporarily exceeded';
  await assert.rejects(helper.tips('apple'), { status: 503 });
  assert.equal(kept.size, 0);
  fail = '';
  assert.deepEqual(await helper.tips('apple'), ['Draw a ball']);
});

test('if one picture model turns a word down, the other draws it', async () => {
  const { helper, asked } = setup((model) => {
    if (model.includes('schnell')) throw new Error('3030: flagged');
    return model.includes('flux') ? { image: btoa('backup') } : { response: 'Draw claws' };
  });
  assert.equal(new TextDecoder().decode(await helper.outline('Wolverine')), 'backup');
  assert.deepEqual(asked.map(m => m.split('/').pop()), ['gemma-4-26b-a4b-it', 'flux-1-schnell', 'flux-2-klein-4b']);
});

test('a word can have three different outlines, each paid for once, and no more', async () => {
  const { helper, asked } = setup();
  for (const v of [1, 2, 3, 2]) await helper.outline('Naruto', v);
  assert.deepEqual(asked.map(m => m.split('/').pop()), ['gemma-4-26b-a4b-it', 'flux-1-schnell', 'flux-2-klein-4b', 'flux-1-schnell']);
  for (const v of [0, 4, NaN, 1.5]) await assert.rejects(helper.outline('Naruto', v), { status: 404 });
});
