import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMELOT_PC, CAMELOT_CODES, isCompatible, makePair, makeQuestion, relation } from '../src/scoring/camelot.js';
import { planHarmony, mergePlans, MINOR_KEYS } from '../src/audio/generator.js';

test('nota fundamental de cada código: menor = maior relativo − 3 semitons', () => {
  assert.equal(CAMELOT_CODES.length, 24);
  for (const k of MINOR_KEYS) assert.equal(CAMELOT_PC[k.camelot], k.pc);
  for (let n = 1; n <= 12; n++) assert.equal((CAMELOT_PC[`${n}B`] + 9) % 12, CAMELOT_PC[`${n}A`]);
  // vizinhos na roda ficam a uma quinta (7 semitons)
  for (let n = 1; n <= 12; n++) assert.equal((CAMELOT_PC[`${n}B`] + 7) % 12, CAMELOT_PC[`${(n % 12) + 1}B`]);
});

test('pares do Combina ou briga: a resposta bate com a roda', () => {
  let s = 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 300; i++) {
    const p = makePair(1 + (i % 3), rnd);
    assert.equal(p.combina, isCompatible(p.a, p.b));
  }
  assert.ok(relation('8A', '9A').includes('combinam'));
  assert.ok(relation('8A', '8B').includes('combinam'));
  assert.ok(relation('8A', '3A').includes('briga'));
});

test('Camelot rápido: a opção certa está entre as opções e é única', () => {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const t of ['combina', 'relativo', 'sobe', 'letra', 'tempo']) {
    for (let i = 0; i < 50; i++) {
      const q = makeQuestion(t, rnd);
      assert.equal(new Set(q.opcoes).size, q.opcoes.length, `${t}: opções repetidas`);
      assert.ok(q.certa >= 0 && q.certa < q.opcoes.length);
      if (t === 'combina') {
        const a = /com (\d+[AB])/.exec(q.pergunta)[1];
        assert.equal(q.opcoes.filter((o) => isCompatible(a, o)).length, 1, q.pergunta + q.opcoes);
      }
    }
  }
});

test('trecho tonal: acordes no tom pedido e junção de dois tons', () => {
  const a = planHarmony({ pc: 9, minor: true, bars: 2 });
  assert.deepEqual(a.events.chord[0].notes, [57, 60, 64]); // Lá menor
  const b = planHarmony({ pc: 0, minor: false, bars: 2, startBeat: 8 });
  assert.deepEqual(b.events.chord[0].notes, [48, 52, 55]); // Dó maior
  const m = mergePlans(a, b);
  assert.equal(m.events.chord.length, 4);
  assert.equal(m.beats, 16);
});
