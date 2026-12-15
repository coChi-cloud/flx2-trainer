import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crowdInit, crowdTick, crowdTransition, crowdSilence, crowdLabel, REGRAS } from '../src/scoring/pista.js';

test('pista virtual: transições, BPM, silêncio e cansaço', () => {
  const st = crowdInit();
  crowdTransition(st, { score: 100, bpmFrom: 124, bpmTo: 125 });
  assert.equal(st.v, 62);
  crowdSilence(st);
  assert.equal(st.v, 54);
  crowdTransition(st, { score: 40, bpmFrom: 125, bpmTo: 120 });
  assert.equal(st.v, 46);
  for (let i = 0; i < 100; i++) crowdTick(st, { dt: 1, playing: true });
  assert.ok(st.v > 46 && st.v <= 65);
  for (let i = 0; i < 400; i++) crowdTick(st, { dt: 1, playing: true });
  assert.ok(st.v < 50, `cansou: ${st.v}`);
  assert.equal(crowdLabel(85), 'pegando fogo');
  assert.ok(REGRAS.length >= 5);
});
