import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitGrid, structure, gridCheck } from '../src/audio/grid.js';
import { analisarFaixa, bpmFromName, toB64, fromB64 } from '../src/library/analise-faixa.js';

// faixa sintética: bumbo (seno que cai de 120 para 50 Hz) nas batidas, chimbal no contratempo,
// intro sem bumbo, pausa no meio; um "acorde" muda a cada 32 tempos a partir do primeiro bumbo
function synth({ bpm = 124.5, first = 0.137, beats = 320, kickFrom = 16, breakAt = [144, 176], sr = 22050 } = {}) {
  const beat = 60 / bpm;
  const x = new Float32Array(Math.ceil((first + beats * beat + 1) * sr));
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let k = 0; k < beats; k++) {
    const t0 = first + k * beat;
    const i0 = Math.round(t0 * sr);
    const kick = k >= kickFrom && !(k >= breakAt[0] && k < breakAt[1]);
    if (kick) {
      let ph = 0;
      for (let i = 0; i < 0.2 * sr; i++) {
        const t = i / sr;
        const f = 50 + 70 * Math.exp(-t * 30);
        ph += (2 * Math.PI * f) / sr;
        x[i0 + i] += 0.8 * Math.sin(ph) * Math.exp(-t * 12);
      }
    }
    const ih = Math.round((t0 + beat / 2) * sr);
    for (let i = 0; i < 0.03 * sr; i++) x[ih + i] += 0.15 * rnd() * Math.exp(-i / (0.008 * sr));
  }
  // acorde que muda a cada frase (a partir do tempo kickFrom)
  const chords = [220, 261.6, 196, 246.9];
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    const k = Math.floor((t - first) / beat);
    const ph = Math.floor((k - kickFrom) / 32);
    const f = chords[((ph % 4) + 4) % 4];
    x[i] += 0.05 * Math.sin(2 * Math.PI * f * t) + 0.03 * Math.sin(2 * Math.PI * f * 1.5 * t);
  }
  return { x, sr, beat };
}

test('grade: BPM e fase da batida certos (erro < 0,01 BPM e < 4 ms)', () => {
  for (const [bpm, first] of [[124.5, 0.137], [128, 0.4], [122.25, 0.05]]) {
    const { x, sr } = synth({ bpm, first });
    const g = fitGrid(x, sr, { bpmHint: Math.round(bpm) });
    assert.ok(Math.abs(g.bpm - bpm) < 0.01, `bpm ${g.bpm} vs ${bpm}`);
    const beat = 60 / bpm;
    const d = (((g.firstBeatSec - first) % beat) + beat * 1.5) % beat - beat / 2;
    assert.ok(Math.abs(d) < 0.004, `fase ${g.firstBeatSec} vs ${first} (${(d * 1000).toFixed(1)} ms)`);
  }
});

test('grade sem dica de BPM também acha', () => {
  const { x, sr } = synth({ bpm: 126, first: 0.2 });
  const g = fitGrid(x, sr);
  assert.ok(Math.abs(g.bpm - 126) < 0.02, `${g.bpm}`);
});

test('estrutura: "1" na entrada do bumbo, bumbo entra e pausa no lugar certo', () => {
  const { x, sr, beat } = synth({ bpm: 124.5, first: 0.137, kickFrom: 18, breakAt: [146, 178] });
  const g = fitGrid(x, sr, { bpmHint: 124 });
  const st = structure(x, sr, g);
  const downIdx = Math.round((st.downbeatSec - g.firstBeatSec) / beat);
  assert.equal(((downIdx % 4) + 4) % 4, 18 % 4, `"1" no tempo ${downIdx}`);
  assert.ok(Math.abs(st.firstKickSec - (0.137 + 18 * beat)) < 0.01, `1º bumbo ${st.firstKickSec}`);
  assert.ok(st.breaks.some((b) => Math.abs(b.start - (0.137 + 146 * beat)) < 2 * beat && Math.abs(b.end - (0.137 + 178 * beat)) < 2 * beat), JSON.stringify(st.breaks));
  // frase: começa no primeiro bumbo (18) -> a partir do primeiro "1"
  const phraseStartIdx = downIdx + st.phraseBeat;
  assert.equal((((phraseStartIdx - 18) % 32) + 32) % 32 % 16, 0, `frase em ${phraseStartIdx}`);
});

test('gridCheck: diz quantos ms a marca está fora da batida e em que tempo do compasso', () => {
  const r = gridCheck([1.05, 2.5], { bpm: 120, firstBeatSec: 0, downbeatSec: 0 });
  assert.equal(Math.round(r[0].offMs), 50);
  assert.equal(r[0].beatInBar, 2);
  assert.equal(r[1].beatInBar, 1);
});

test('análise completa: hot cues encaixam na batida (até 120 ms) e o resto vem junto', () => {
  const { x, sr, beat } = synth({ bpm: 125, first: 0.1, kickFrom: 8 });
  const cues = [
    { nome: 'ENTRADA', num: 0, inicio: 0.1 + 8 * beat + 0.052 },
    { nome: 'LONGE', num: 1, inicio: 0.1 + 40 * beat + 0.24 },
  ];
  const a = analisarFaixa([x], sr, { bpmHint: 125, cues });
  assert.ok(Math.abs(a.bpm - 125) < 0.01);
  assert.ok(Math.abs(a.cues[0].t - (0.1 + 8 * beat)) < 0.005, JSON.stringify(a.cues[0]));
  assert.ok(Math.abs(a.cues[0].ms - 52) < 5);
  assert.equal(a.cues[1].t, a.cues[1].orig); // longe demais da batida: não mexe
  assert.ok(a.onda.amp.length > 100 && a.onda.low.length > 100);
  assert.ok(Number.isFinite(a.lufs));
});

test('BPM no nome do arquivo', () => {
  assert.equal(bpmFromName('09A - 125 - Ronan Portela - Beat up.mp3'), 125);
  assert.equal(bpmFromName('126 - Ben Crea - Keep It Down.mp3'), 126);
  assert.equal(bpmFromName('01 - 123 - XOD - Assurance.mp3'), 123);
  assert.equal(bpmFromName('Artista - Música.mp3'), null);
});

test('base64 vai e volta', () => {
  const b = Uint8Array.from({ length: 401 }, (_, i) => (i * 37) % 256);
  assert.deepEqual(Array.from(fromB64(toB64(b))), Array.from(b));
});

test('snapCues: deslocamento igual em todos encaixa mesmo longe; cue solto longe fica', async () => {
  const { snapCues } = await import('../src/library/analise-faixa.js');
  const beat = 60 / 120; // 0,5 s
  const sist = snapCues([{ nome: 'A', num: 0, inicio: 10.3 }, { nome: 'B', num: 1, inicio: 20.31 }], { bpm: 120, beat: 0 });
  assert.equal(sist[0].t, 10.5); // 200 ms antes da batida, igual nos dois -> encaixa
  assert.equal(sist[1].t, 20.5);
  const solto = snapCues([{ nome: 'A', num: 0, inicio: 10.05 }, { nome: 'B', num: 1, inicio: 20.3 }], { bpm: 120, beat: 0 });
  assert.equal(solto[0].t, 10); // 50 ms: encaixa
  assert.equal(solto[1].t, 20.3); // 200 ms e diferente do outro: fica
  const comeco = snapCues([{ nome: 'A', num: 0, inicio: 0.02 }], { bpm: 120, beat: -0.001 });
  assert.equal(comeco[0].t, 0);
  void beat;
});
