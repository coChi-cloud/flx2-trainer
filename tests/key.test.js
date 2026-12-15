import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fft, camelotOf, detectKey, keyFromChroma } from '../src/audio/key.js';

test('camelotOf segue a roda: Lá menor = 8A, Dó maior = 8B, Fá♯ menor = 11A', () => {
  assert.equal(camelotOf(9, true), '8A');
  assert.equal(camelotOf(0, false), '8B');
  assert.equal(camelotOf(6, true), '11A');
  assert.equal(camelotOf(-3, true), '8A');
});

test('FFT confere com a DFT direta', () => {
  const n = 16;
  const x = Array.from({ length: n }, (_, i) => Math.sin(i * 0.7) + 0.3 * Math.cos(i * 2.1) + (i % 3) * 0.1);
  const re = Float64Array.from(x);
  const im = new Float64Array(n);
  fft(re, im);
  for (let k = 0; k < n; k++) {
    let r = 0;
    let s = 0;
    for (let t = 0; t < n; t++) {
      r += x[t] * Math.cos((-2 * Math.PI * k * t) / n);
      s += x[t] * Math.sin((-2 * Math.PI * k * t) / n);
    }
    assert.ok(Math.abs(re[k] - r) < 1e-9 && Math.abs(im[k] - s) < 1e-9);
  }
});

// faixa sintética: baixo + acorde com harmônicos e um chimbal de ruído, 2 s por acorde
function synth(tonic, minor, sr = 22050, seed = 1) {
  // menor natural: i iv i v ; maior: I IV I V
  const chords = minor
    ? [[0, 3, 7], [5, 8, 12], [0, 3, 7], [7, 10, 14]]
    : [[0, 4, 7], [5, 9, 12], [0, 4, 7], [7, 11, 14]];
  const per = 2;
  const reps = 2;
  const x = new Float32Array(sr * per * chords.length * reps);
  let rnd = seed;
  const noise = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
  for (let r = 0; r < reps; r++) {
    chords.forEach((ch, ci) => {
      const off = (r * chords.length + ci) * per * sr;
      const root = 48 + tonic + ch[0]; // oitava 3
      const notes = [{ m: root - 12, a: 0.8 }, ...ch.map((iv) => ({ m: 60 + tonic + iv - (tonic + iv >= 7 ? 12 : 0), a: 0.35 }))];
      for (let i = 0; i < per * sr; i++) {
        const t = i / sr;
        let v = 0;
        for (const n of notes) for (let h = 1; h <= 4; h++) v += (n.a / h) * Math.sin(2 * Math.PI * hz(n.m) * h * t);
        // chimbal: ruído curto a cada meio tempo de 125 BPM
        const ph = (t % 0.24) / 0.24;
        v += ph < 0.05 ? noise() * 0.3 : 0;
        x[off + i] = v * 0.2;
      }
    });
  }
  return x;
}

for (const [tonic, minor] of [[9, true], [0, false], [2, true], [7, false], [5, true], [10, false], [1, true]]) {
  const expected = camelotOf(tonic, minor);
  test(`acha o tom de uma faixa sintética em ${expected}`, () => {
    const r = detectKey(synth(tonic, minor), 22050);
    assert.equal(r.camelot, expected, `esperado ${expected}, veio ${r.camelot} (${JSON.stringify(r.ranking)})`);
  });
}

test('funciona em 44,1 kHz (decimação)', () => {
  const r = detectKey(synth(9, true, 44100), 44100);
  assert.equal(r.camelot, '8A');
});

test('sem notas (silêncio) não inventa tom', () => {
  const r = detectKey(new Float32Array(22050 * 10), 22050);
  assert.equal(r.camelot, '');
});

test('croma de um acorde maior puro aponta para o tom maior com confiança', () => {
  const c = new Array(12).fill(0.02);
  c[7] = 0.3; // Sol
  c[11] = 0.2; // Si
  c[2] = 0.25; // Ré
  const r = keyFromChroma(c);
  assert.equal(r.camelot, '9B');
  assert.ok(r.confidence > 0);
});

test('progressão i–VI–III–VII (a das faixas do app): acerta o número da roda; a letra pode ser a do relativo', () => {
  // Lá menor: Lá m, Fá, Dó, Sol — mesmas notas de Dó maior
  const sr = 22050;
  const chords = [[9, 12, 16], [5, 9, 12], [0, 4, 7], [7, 11, 14]];
  const x = new Float32Array(sr * 16);
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    const ch = chords[Math.floor(t / 2) % 4];
    let v = 0;
    for (const iv of ch) for (let h = 1; h <= 3; h++) v += Math.sin(2 * Math.PI * hz(48 + iv) * h * t) / h;
    v += 0.8 * Math.sin(2 * Math.PI * hz(36 + ch[0]) * t);
    x[i] = v * 0.1;
  }
  const r = detectKey(x, sr);
  assert.equal(parseInt(r.camelot, 10), 8, `veio ${r.camelot}`);
});
