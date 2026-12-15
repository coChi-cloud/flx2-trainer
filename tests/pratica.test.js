import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoutine } from '../src/lessons/pratica.js';
import { LESSONS } from '../src/lessons/index.js';

const lessons = (doneUpTo = 0, quiz = {}) => LESSONS.map((l) => ({ ...l, done: l.n <= doneUpTo, quizBest: quiz[l.n] ?? null }));

test('rotina de quem está começando: aquece na FLX2 e foca na aula 1', () => {
  const r = buildRoutine({ lessons: lessons(0), history: [] });
  assert.ok(r.minutos >= 15 && r.minutos <= 20, `minutos ${r.minutos}`);
  assert.equal(r.blocos[0].tipo, 'aula');
  assert.ok(r.blocos.some((b) => b.id === 'onde-fica' && b.motivo.includes('aula 1')), JSON.stringify(r.blocos));
});

test('rotina no meio do curso: foco no primeiro módulo aberto, ponto fraco e modo livre', () => {
  const now = Date.parse('2026-12-15T12:00:00Z');
  const d = (days) => new Date(now - days * 86400000).toISOString();
  const history = [
    { drill: 'onde-fica', score: 95, date: d(1), level: 3 },
    { drill: 'beatmatch', score: 50, date: d(2), level: 1 },
    { drill: 'beatmatch', score: 55, date: d(1), level: 1 },
    { drill: 'transicao-guiada', score: 90, date: d(1), level: 1 },
    { drill: 'troca-de-graves', score: 88, date: d(10), level: 2 },
  ];
  const r = buildRoutine({ lessons: lessons(6), history, now });
  assert.ok(r.minutos >= 15 && r.minutos <= 20, `minutos ${r.minutos}`);
  assert.ok(r.blocos.some((b) => b.id === 'hotcue-no-tempo'), JSON.stringify(r.blocos));
  assert.ok(r.blocos.some((b) => b.id === 'beatmatch' && b.motivo.includes('ponto fraco')));
  assert.ok(r.blocos.some((b) => b.id === 'livre'));
});
