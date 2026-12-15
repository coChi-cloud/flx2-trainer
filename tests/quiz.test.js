import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { validateQuiz, scoreQuiz, shuffleOptions } from '../src/lessons/quiz.js';
import { moduleStatus } from '../src/lessons/progress.js';
import { LESSONS } from '../src/lessons/index.js';

test('toda aula pronta tem quiz válido', () => {
  for (const l of LESSONS) {
    const path = new URL(`../content/quizzes/${l.id}.json`, import.meta.url);
    assert.ok(existsSync(path), `falta o quiz de ${l.id}`);
    const q = JSON.parse(readFileSync(path, 'utf8'));
    assert.equal(q.aula, l.id);
    assert.deepEqual(validateQuiz(q), [], l.id);
  }
});

test('correção do quiz e embaralhamento das opções', () => {
  const ps = [{ certa: 0 }, { certa: 2 }, { certa: 1 }];
  const r = scoreQuiz(ps, [0, 1, 1]);
  assert.equal(r.correct, 2);
  assert.equal(r.score, 67);
  const sh = shuffleOptions([{ opcoes: ['a', 'b', 'c', 'd'], certa: 1 }], () => 0.3);
  assert.deepEqual([...sh[0].ordem].sort(), [0, 1, 2, 3]);
});

test('módulo concluído = checklist + meta; o quiz não bloqueia', () => {
  assert.equal(moduleStatus({ checklistTotal: 4, checkedCount: 4, best: 80, meta: 70 }).done, true);
  const falta = moduleStatus({ checklistTotal: 4, checkedCount: 3, best: 60, meta: 70, treinoNome: 'Beatmatch' });
  assert.equal(falta.done, false);
  assert.equal(falta.missing.length, 2);
  assert.ok(falta.missing[1].includes('Beatmatch'));
  assert.equal(moduleStatus({ checklistTotal: 2, checkedCount: 2, best: null, meta: null }).done, true);
  assert.equal(moduleStatus({ checklistTotal: 0, checkedCount: 0 }).done, false);
});
