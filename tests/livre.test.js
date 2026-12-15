import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transitionScore, DEFAULT_WEIGHTS, mergeWeights, wrapPhrase } from '../src/scoring/metrics.js';
import { shiftByRate, isCompatible } from '../src/scoring/camelot.js';
import { CHALLENGES, countJumps, getChallenge } from '../src/scoring/challenges.js';

const clean = (beats, beatSec = 0.5) => Array.from({ length: beats * 2 }, () => ({ dt: beatSec / 2, beatSec, bothAudible: true, bpmDiff: 0, phaseMs: 2, lowsOpen: false, limiterDb: 0 }));

test('pesos: o JSON do repositório é igual aos padrões do código', () => {
  const json = JSON.parse(readFileSync(new URL('../src/scoring/livre-pesos.json', import.meta.url), 'utf8'));
  delete json._sobre;
  assert.deepEqual(json, DEFAULT_WEIGHTS);
  const m = mergeWeights({ graves: { porTempo: 5 }, lixo: 3 });
  assert.equal(m.graves.porTempo, 5);
  assert.equal(m.graves.max, 35);
});

test('frase: alinhada e no começo não perde; desalinhada perde', () => {
  assert.equal(transitionScore(clean(32), { phrase: { offsetBeats: 64.4, entryBeat: 32.3 } }).score, 100);
  const r = transitionScore(clean(32), { phrase: { offsetBeats: 4, entryBeat: 4 } });
  assert.equal(r.score, 85);
  assert.equal(r.reasons.length, 2);
  assert.equal(wrapPhrase(30), -2);
});

test('harmonia: choque perde, compatível não, desconhecido não conta', () => {
  assert.equal(transitionScore(clean(32), { harmony: { from: '8A', to: '9A' } }).score, 100);
  assert.equal(transitionScore(clean(32), { harmony: { from: '8A', to: '3A' } }).score, 85);
  assert.equal(transitionScore(clean(32), { harmony: { from: null, to: '3A' } }).score, 100);
});

test('tom muda com a velocidade (sem keylock): 1 semitom = 7 casas', () => {
  assert.equal(shiftByRate('8A', 1.03), '8A');
  assert.equal(shiftByRate('8A', 1.05), '3A');
  assert.equal(shiftByRate('8A', Math.pow(2, 1 / 12)), '3A');
  assert.equal(shiftByRate('8A', Math.pow(2, -1 / 12)), '1A');
  assert.equal(isCompatible('8A', shiftByRate('9A', 1.0)), true);
});

test('desafios: cinco em dez, só filtro, sem SYNC', () => {
  const t = (score, endSec) => ({ score, endSec });
  const base = { transitions: [], eqMoves: 0, syncUsed: false, bpmPath: [], durationSec: 300 };
  const five = getChallenge('cinco-em-dez');
  assert.equal(five.check({ ...base, transitions: [1, 2, 3, 4, 5].map((i) => t(80, i * 100)) }).ok, true);
  assert.equal(five.check({ ...base, transitions: [1, 2, 3, 4, 7].map((i) => t(80, i * 100)) }).ok, false);
  assert.equal(getChallenge('so-filtro-e-fader').check({ ...base, eqMoves: 1, transitions: [t(90, 1), t(90, 2)] }).ok, false);
  assert.equal(getChallenge('sem-sync').check({ ...base, transitions: [t(70, 1), t(80, 2), t(90, 3)] }).ok, true);
  assert.equal(getChallenge('sem-sync').check({ ...base, syncUsed: true, transitions: [t(70, 1), t(80, 2), t(90, 3)] }).ok, false);
  assert.equal(CHALLENGES.length >= 4, true);
});

test('desafio 120 → 128: rampa lenta passa, salto não', () => {
  const slow = Array.from({ length: 200 }, (_, i) => ({ t: i, bpm: 120 + (8 * i) / 199, alone: true, deck: 1 }));
  assert.equal(countJumps(slow), 0);
  assert.equal(getChallenge('subir-120-128').check({ transitions: [], eqMoves: 0, syncUsed: false, bpmPath: slow }).ok, true);
  const jump = [...slow.slice(0, 50), { t: 50.5, bpm: 126, alone: true, deck: 1 }];
  assert.equal(countJumps(jump), 1);
});
