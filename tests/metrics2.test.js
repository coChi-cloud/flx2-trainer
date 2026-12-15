import { test } from 'node:test';
import assert from 'node:assert/strict';
import { driftScore, bassSwapScore, volumeDiffDb, volumeMatchScore, evaluateSteps } from '../src/scoring/metrics.js';

const series = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test('Segura a deriva: sempre em fase = 100', () => {
  const r = driftScore(series(600, () => ({ dt: 0.1, phaseMs: 5 })));
  assert.equal(r.score, 100);
  assert.equal(r.losses, 0);
});

test('Segura a deriva: perder a fase duas vezes custa pontos', () => {
  const r = driftScore(series(600, (i) => ({ dt: 0.1, phaseMs: (i > 100 && i < 150) || (i > 300 && i < 360) ? 90 : 10 })));
  assert.equal(r.losses, 2);
  assert.ok(r.score < 85 && r.score > 60, `nota ${r.score}`);
});

test('Troca de graves perfeita no tempo 8 = 100', () => {
  // antes do 8: só o grave antigo; a partir do 8: só o novo
  const s = series(121, (i) => {
    const beat = i * 0.1;
    return beat < 8 ? { beat, lowOut: 0.5, lowIn: 0 } : { beat, lowOut: 0, lowIn: 0.5 };
  });
  const r = bassSwapScore(s, 8);
  assert.equal(r.score, 100);
  assert.deepEqual(r.reasons, ['troca limpa, no tempo']);
});

test('Troca de graves com graves somados e atrasada', () => {
  const s = series(141, (i) => {
    const beat = i * 0.1;
    if (beat < 9) return { beat, lowOut: 0.5, lowIn: 0 };
    if (beat < 12) return { beat, lowOut: 0.5, lowIn: 0.5 }; // 3 tempos somados
    return { beat, lowOut: 0, lowIn: 0.5 };
  });
  const r = bassSwapScore(s, 8);
  assert.ok(r.score < 70, `nota ${r.score}`);
  assert.ok(r.reasons.some((x) => x.startsWith('graves somados')));
  assert.ok(r.reasons.some((x) => x.startsWith('troca atrasada')));
});

test('Troca de graves que não aconteceu', () => {
  const s = series(50, (i) => ({ beat: i * 0.2, lowOut: 0.5, lowIn: 0 }));
  const r = bassSwapScore(s, 4);
  assert.equal(r.timingErr, null);
  assert.ok(r.score <= 10);
});

test('Volume igual: diferença em dB e nota', () => {
  assert.ok(Math.abs(volumeDiffDb({ trimDb: 0, fader1: 0.8, fader2: 0.8 })) < 1e-9);
  // +6 dB de trim compensados baixando o fader 2 em fator 10^(-6/40)
  const f2 = 0.8 * Math.pow(10, -6 / 40);
  assert.ok(Math.abs(volumeDiffDb({ trimDb: 6, fader1: 0.8, fader2: f2 })) < 1e-9);
  assert.equal(volumeMatchScore(0.3), 100);
  assert.equal(volumeMatchScore(6.5), 0);
  assert.equal(volumeMatchScore(Infinity), 0);
});

test('Transição guiada: passos no tempo e sem graves somados = 100', () => {
  const steps = [
    { id: 'a', control: 'ch2.fader', op: '>=', value: 0.7, from: 0, to: 8 },
    { id: 'b', control: 'ch2.low', op: '>=', value: 0.4, from: 14, to: 18 },
    { id: 'c', control: 'ch1.low', op: '<=', value: 0.15, from: 14, to: 18 },
    { id: 'd', control: 'ch1.fader', op: '<=', value: 0.1, from: 24, to: 32 },
  ];
  const samples = series(400, (i) => {
    const beat = -4 + i * 0.1;
    return {
      beat,
      values: {
        'ch2.fader': beat >= 2 ? 0.8 : 0,
        'ch2.low': beat >= 16 ? 0.5 : 0,
        'ch1.low': beat >= 16 ? 0 : 0.5,
        'ch1.fader': beat >= 28 ? 0 : 0.8,
      },
    };
  });
  const r = evaluateSteps(steps, samples);
  assert.equal(r.score, 100);
  assert.ok(r.steps.every((s) => s.done && s.score === 100));
});

test('Transição guiada: passo esquecido zera aquele passo', () => {
  const steps = [{ id: 'd', control: 'ch1.fader', op: '<=', value: 0.1, from: 24, to: 32 }];
  const samples = series(100, (i) => ({ beat: i * 0.4, values: { 'ch1.fader': 0.8 } }));
  const r = evaluateSteps(steps, samples);
  assert.equal(r.steps[0].done, false);
  assert.equal(r.steps[0].score, 0);
});

test('precisão em ms (módulo 7)', async () => {
  const { precisionScore } = await import('../src/scoring/metrics.js');
  assert.equal(precisionScore([0, 10, -14]).score, 100);
  const r = precisionScore([0, null, 120]);
  assert.equal(r.score, 33);
  assert.equal(r.misses, 1);
  assert.equal(r.meanMs, 60);
});
