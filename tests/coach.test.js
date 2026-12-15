import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coachInit, coachCheck, coachFaderMoved } from '../src/scoring/coach.js';

const base = () => ({ ch1: { fader: 0.8, hi: 0.5, mid: 0.5, low: 0.5 }, ch2: { fader: 0, hi: 0.5, mid: 0.5, low: 0 }, crossfader: 0.5 });

test('coach: graves somados só depois de 1,5 s e sem repetir logo', () => {
  const st = coachInit();
  const v = base();
  v.ch2.fader = 0.8;
  v.ch2.low = 0.5;
  assert.equal(coachCheck(st, v, 0).length, 0);
  assert.equal(coachCheck(st, v, 1).length, 0);
  assert.equal(coachCheck(st, v, 1.6)[0].id, 'graves');
  assert.equal(coachCheck(st, v, 5).length, 0);
  assert.equal(coachCheck(st, v, 12).length, 1);
  assert.equal(st.counts.graves, 2);
});

test('coach: EQ no máximo e crossfader brigando com o fader', () => {
  const st = coachInit();
  const v = base();
  v.ch1.fader = 1;
  v.ch1.hi = 0.95;
  coachCheck(st, v, 0);
  assert.equal(coachCheck(st, v, 2)[0].id, 'eqmax1');
  const s2 = coachInit();
  const w = base();
  w.crossfader = 0;
  w.ch2.fader = 0.7;
  coachFaderMoved(s2, 2, 10);
  assert.equal(coachCheck(s2, w, 10.5)[0].id, 'xf2');
});
