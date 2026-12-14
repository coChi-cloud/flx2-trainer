import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planTrack, rng, MINOR_KEYS } from '../src/audio/generator.js';

test('estrutura completa: 48 compassos e seções em ordem', () => {
  const p = planTrack({ bpm: 124, structure: 'full', camelot: '8A' });
  assert.equal(p.bars, 48);
  assert.equal(p.beats, 192);
  assert.deepEqual(p.sections.map((s) => s.name), ['intro', 'groove', 'breakdown', 'drop', 'outro']);
  assert.equal(p.sections[2].startBeat, 96);
  // breakdown sem bumbo
  assert.ok(!p.events.kick.some((b) => b >= 96 && b < 128));
  assert.equal(p.key.camelot, '8A');
  assert.ok(Math.abs(p.beatSec - 60 / 124) < 1e-12);
});

test('frases: começos a cada N tempos', () => {
  const p = planTrack({ bpm: 120, structure: 'phrases', phraseBeats: 16, phrases: 8, phraseCue: 'crash' });
  assert.equal(p.beats, 128);
  assert.deepEqual(p.phrases, [0, 16, 32, 48, 64, 80, 96, 112]);
  assert.deepEqual(p.events.crash, p.phrases);
});

test('nível sem marcação não tem prato nem virada', () => {
  const p = planTrack({ bpm: 120, structure: 'phrases', phraseBeats: 8, phrases: 12, phraseCue: 'none' });
  assert.equal(p.events.crash.length, 0);
  assert.equal(p.events.fill.length, 0);
});

test('virada acontece no último tempo antes de cada frase (menos a primeira)', () => {
  const p = planTrack({ bpm: 120, structure: 'phrases', phraseBeats: 32, phrases: 6, phraseCue: 'fill' });
  assert.equal(p.events.fill.length, 5 * 4);
  assert.ok(p.events.fill.every((b) => (b + 1) % 32 < 1 && b > 0));
});

test('loop: todos os compassos com bumbo', () => {
  const p = planTrack({ bpm: 126, structure: 'loop', bars: 16, phraseCue: 'none' });
  assert.equal(p.events.kick.length, 64);
});

test('notas do baixo ficam numa região grave', () => {
  for (const k of MINOR_KEYS) {
    const p = planTrack({ bpm: 124, structure: 'full', camelot: k.camelot });
    for (const n of p.events.bass) assert.ok(n.midi >= 28 && n.midi <= 60, `${k.camelot}: ${n.midi}`);
  }
});

test('rng é reprodutível', () => {
  const a = rng(42);
  const b = rng(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
});
