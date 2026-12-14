import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ramp, wrapPhase, phraseTapScore, beatmatchScore, transitionScore, whereScore, silencePenalty } from '../src/scoring/metrics.js';

test('ramp', () => {
  assert.equal(ramp(0, 10, 20), 1);
  assert.equal(ramp(15, 10, 20), 0.5);
  assert.equal(ramp(-30, 10, 20), 0);
});

test('wrapPhase fica entre -0,5 e 0,5', () => {
  assert.ok(Math.abs(wrapPhase(3.1) - 0.1) < 1e-9);
  assert.ok(Math.abs(wrapPhase(-0.9) - 0.1) < 1e-9);
  assert.ok(Math.abs(wrapPhase(0.75) + 0.25) < 1e-9);
  assert.ok(Math.abs(wrapPhase(64) - 0) < 1e-9);
});

test('Conte a frase: toques perfeitos = 100', () => {
  const starts = [16, 32, 48, 64];
  const r = phraseTapScore([16, 32, 48, 64], starts, 0.5);
  assert.equal(r.hits, 4);
  assert.equal(r.score, 100);
  assert.equal(r.meanAbsMs, 0);
});

test('Conte a frase: perder uma frase e tocar fora reduz a nota', () => {
  const starts = [16, 32, 48, 64];
  const r = phraseTapScore([16.1, 32, 40, 64.05], starts, 0.5);
  assert.equal(r.hits, 3);
  assert.equal(r.extras, 1);
  assert.ok(r.score < 80 && r.score > 30, `nota ${r.score}`);
});

test('Conte a frase: atraso médio é positivo', () => {
  const r = phraseTapScore([16.2, 32.2], [16, 32], 0.5);
  assert.ok(r.meanMs > 0);
  assert.ok(Math.abs(r.meanAbsMs - 100) < 1e-6);
});

test('Beatmatch perfeito e rápido = 100', () => {
  const r = beatmatchScore({ bpmA: 124, bpmB: 124, phaseBeats: 0, beatSec: 60 / 124, seconds: 20 });
  assert.equal(r.score, 100);
});

test('Beatmatch com BPM muito diferente fica baixo', () => {
  const r = beatmatchScore({ bpmA: 124, bpmB: 126, phaseBeats: 0.3, beatSec: 60 / 124, seconds: 200 });
  assert.ok(r.score < 20, `nota ${r.score}`);
});

test('Transição limpa = 100 e motivo "transição limpa"', () => {
  const samples = Array.from({ length: 200 }, () => ({ dt: 0.05, beatSec: 0.5, bothAudible: true, bpmDiff: 0, phaseMs: 5, lowsOpen: false, limiterDb: 0 }));
  const r = transitionScore(samples);
  assert.equal(r.score, 100);
  assert.deepEqual(r.reasons, ['transição limpa']);
  assert.ok(Math.abs(r.beats - 20) < 1e-6);
});

test('Transição com graves somados perde pontos e explica', () => {
  const samples = Array.from({ length: 200 }, (_, i) => ({ dt: 0.05, beatSec: 0.5, bothAudible: true, bpmDiff: 0, phaseMs: 5, lowsOpen: i < 60, limiterDb: 0 }));
  const r = transitionScore(samples);
  assert.ok(r.score < 100);
  assert.ok(r.reasons.some((x) => x.startsWith('graves somados por 6 tempos')), r.reasons.join(' | '));
});

test('Transição curta tem teto de 60', () => {
  const samples = Array.from({ length: 20 }, () => ({ dt: 0.05, beatSec: 0.5, bothAudible: true, bpmDiff: 0, phaseMs: 0, lowsOpen: false, limiterDb: 0 }));
  assert.equal(transitionScore(samples).score, 60);
});

test('Onde fica?: tudo certo e rápido = 100', () => {
  assert.equal(whereScore({ hits: 12, total: 12, meanReactionMs: 1000 }).score, 100);
  assert.equal(whereScore({ hits: 6, total: 12, meanReactionMs: 6000 }).score, 35);
});

test('silêncio penaliza até 30', () => {
  assert.equal(silencePenalty(1), 5);
  assert.equal(silencePenalty(100), 30);
});
