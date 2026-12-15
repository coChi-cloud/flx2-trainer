import { test } from 'node:test';
import assert from 'node:assert/strict';
import { peaks, tapTempo, foldBpm } from '../src/audio/analysis.js';
import { gridErrors, gridScore, sectionScore } from '../src/scoring/metrics.js';
import { planTrack } from '../src/audio/generator.js';

test('peaks: maior valor absoluto por fatia', () => {
  const d = new Float32Array([0, 0.5, -0.9, 0.1, 0.2, -0.3]);
  assert.deepEqual([...peaks(d, 0, 6, 3)].map((x) => +x.toFixed(2)), [0.5, 0.9, 0.3]);
});

test('tap tempo: BPM pelo ajuste linear, aguenta tremor e recomeça após pausa', () => {
  const ms = 60000 / 124;
  const jitter = [0, 12, -9, 7, -14, 10, -5, 8, -11, 3];
  const taps = jitter.map((j, i) => 1000 + i * ms + j);
  const r = tapTempo(taps);
  assert.ok(Math.abs(r.bpm - 124) < 0.6, `bpm ${r.bpm}`);
  assert.equal(tapTempo([0, 500, 1000]).bpm, null);
  const r2 = tapTempo([0, 400, 800, 5000, 5500, 6000, 6500, 7000]);
  assert.equal(r2.taps, 5);
  assert.ok(Math.abs(r2.bpm - 120) < 1e-6);
});

test('foldBpm: dobro e metade', () => {
  assert.equal(foldBpm(64), 128);
  assert.equal(foldBpm(250), 125);
  assert.equal(foldBpm(124), 124);
});

test('grade certa: erro de fase, compasso e nota', () => {
  const real = { bpm: 120, firstBeatSec: -0.5 };
  const perfect = gridErrors(real, { bpm: 120, downbeatSec: 1.5 });
  assert.equal(perfect.barOk, true);
  assert.ok(Math.abs(perfect.phaseErrMs) < 1e-6);
  assert.equal(gridScore(perfect).score, 100);
  const offBeat = gridErrors(real, { bpm: 120, downbeatSec: 2.0 });
  assert.equal(offBeat.barOk, false);
  assert.equal(offBeat.beatOffset, 1);
  assert.equal(gridScore(offBeat).score, 85);
  const late = gridErrors(real, { bpm: 120.5, downbeatSec: 1.54 });
  assert.ok(Math.abs(late.phaseErrMs - 40) < 1e-6);
  const sc = gridScore(late).score;
  assert.ok(sc > 40 && sc < 80, `nota ${sc}`);
});

test('ache a seção: acertos, precisão, pad do tipo e toques a mais', () => {
  const bounds = [
    { name: 'groove', startBeat: 32, pad: 1 },
    { name: 'drop', startBeat: 128, pad: 4 },
  ];
  assert.equal(sectionScore([{ beat: 32, pad: 1 }, { beat: 128, pad: 4 }], bounds, 0.5, { needType: true }).score, 100);
  const wrongPad = sectionScore([{ beat: 32, pad: 2 }, { beat: 128, pad: 4 }], bounds, 0.5, { needType: true });
  assert.equal(wrongPad.score, 75);
  const missAndExtra = sectionScore([{ beat: 32 }, { beat: 60 }], bounds, 0.5);
  assert.equal(missAndExtra.hits, 1);
  assert.equal(missAndExtra.score, 45);
});

test('gerador: anacruse e arranjo com build-up', () => {
  const p = planTrack({ bpm: 120, structure: 'full', pickupBeats: 3, leadSec: 1 });
  assert.equal(p.startBeat, 1);
  assert.ok(Math.abs(p.firstBeatSec - 0.5) < 1e-9);
  assert.equal(Math.min(...p.events.kick), 1);
  const a = planTrack({ bpm: 124, structure: 'arranjo', sectionCrash: false, phraseCue: 'none' });
  assert.deepEqual(a.sections.map((s) => s.name), ['intro', 'groove', 'breakdown', 'build', 'drop', 'outro']);
  assert.equal(a.events.crash.length, 0);
  const build = a.sections.find((s) => s.name === 'build');
  assert.ok(a.events.fill.filter((b) => b >= build.startBeat && b < build.endBeat).length > 32);
});
