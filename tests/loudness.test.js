import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loudness } from '../src/audio/loudness.js';

const sine = (f, amp, sr, secs) => Float32Array.from({ length: sr * secs }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / sr));

test('seno de 1 kHz em 0 dBFS num canal dá cerca de −3 LUFS (referência da norma)', () => {
  for (const sr of [44100, 48000]) {
    const l = loudness([sine(1000, 1, sr, 5)], sr);
    assert.ok(Math.abs(l - -3.01) < 0.15, `${sr}: ${l}`);
  }
});

test('metade da amplitude = 6 dB a menos', () => {
  const sr = 44100;
  const a = loudness([sine(440, 0.8, sr, 4)], sr);
  const b = loudness([sine(440, 0.4, sr, 4)], sr);
  assert.ok(Math.abs(a - b - 6.02) < 0.05);
});

test('grave profundo pesa menos que médio-agudo de mesma amplitude (filtro K)', () => {
  const sr = 44100;
  const low = loudness([sine(30, 0.5, sr, 4)], sr);
  const mid = loudness([sine(2000, 0.5, sr, 4)], sr);
  assert.ok(mid - low > 3, `mid ${mid} low ${low}`);
});

test('o gate ignora o silêncio: metade em silêncio não muda o volume', () => {
  const sr = 44100;
  const s = sine(1000, 0.5, sr, 4);
  const mix = new Float32Array(sr * 8);
  mix.set(s, sr * 4);
  const a = loudness([s], sr);
  const b = loudness([mix], sr);
  assert.ok(Math.abs(a - b) < 0.3, `${a} vs ${b}`);
});

test('trecho: start e dur escolhem o pedaço medido; silêncio total = −Infinity', () => {
  const sr = 22050;
  const x = new Float32Array(sr * 10);
  x.set(sine(1000, 0.25, sr, 5), sr * 5);
  assert.equal(loudness([x], sr, { start: 0, dur: 4 }), -Infinity);
  assert.ok(Number.isFinite(loudness([x], sr, { start: 5, dur: 4 })));
});

test('filtro K em 48 kHz bate com a tabela da norma', async () => {
  const { kFilter } = await import('../src/audio/loudness.js');
  const { shelf, hp } = kFilter(48000);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);
  [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585].forEach((v, i) => near(shelf[i], v));
  [1, -2, 1, -1.99004745483398, 0.99007225036621].forEach((v, i) => near(hp[i], v));
});
