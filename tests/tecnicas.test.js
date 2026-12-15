import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blendScore, filterScore, echoOutScore, loopCutScore } from '../src/scoring/tecnicas.js';

// gera amostras a cada 1/8 de tempo entre a e b, com o estado dado por uma função do tempo
function run(a, b, state) {
  const out = [];
  for (let beat = a; beat <= b; beat += 0.125) out.push({ beat, aF: 0.8, bF: 0, aLow: 0.5, bLow: 0, aCfx: 0.5, bCfx: 0.5, aPlay: true, aEcho: false, aLoopStartBeat: null, lim: 0, ...state(beat) });
  return out;
}

test('blend perfeito = 100; graves somados e troca fora do bloco perdem', () => {
  const perfect = run(-16, 40, (b) => ({ bF: b >= 0 ? 0.8 : 0, bLow: b >= 16 ? 0.5 : 0, aLow: b >= 16 ? 0 : 0.5, aF: b >= 28 ? 0 : 0.8 }));
  assert.equal(blendScore(perfect).score, 100);
  const bad = run(-16, 40, (b) => ({ bF: b >= 0 ? 0.8 : 0, bLow: b >= 13 ? 0.5 : 0, aLow: b >= 19 ? 0 : 0.5, aF: b >= 28 ? 0 : 0.8 }));
  const r = blendScore(bad);
  assert.ok(r.score < 80, `nota ${r.score}`);
  assert.ok(r.parts.graves < 0 && r.parts.troca === -15);
});

test('filtro: girado aos poucos e saída = 100; sem filtro perde 30', () => {
  const perfect = run(-16, 24, (b) => ({ bF: b >= 0 ? 0.8 : 0, aCfx: b < 0 ? 0.5 : Math.max(0.05, 0.5 - (b / 12) * 0.45), aLow: b >= 8 ? 0 : 0.5, bLow: b >= 8 ? 0.5 : 0, aF: b >= 16 ? 0 : 0.8 }));
  assert.equal(filterScore(perfect).score, 100);
  const none = run(-16, 24, (b) => ({ bF: b >= 0 ? 0.8 : 0, aF: b >= 16 ? 0 : 0.8, aLow: b >= 8 ? 0 : 0.5, bLow: b >= 8 ? 0.5 : 0 }));
  assert.equal(filterScore(none).parts.filtro, -30);
});

test('echo out: echo antes, corte e entrada no 1 = 100', () => {
  const perfect = run(-16, 8, (b) => ({ aEcho: b >= -2 && b < 0.5, aF: b >= 0 ? 0 : 0.8, bF: b >= 0 ? 0.8 : 0 }));
  assert.equal(echoOutScore(perfect).score, 100);
  const late = run(-16, 8, (b) => ({ aF: b >= 2 ? 0 : 0.8, bF: b >= 0 ? 0.8 : 0 }));
  const r = echoOutScore(late);
  assert.ok(r.parts.echo === -40 && r.parts.corte < 0, JSON.stringify(r.parts));
});

test('loop e corte: loop no compasso e corte seco no 1 = 100', () => {
  const perfect = run(-16, 8, (b) => ({ aLoopStartBeat: b >= -8 ? -8 : null, aF: b >= 0 ? 0 : 0.8, bF: b >= 0 ? 0.8 : 0 }));
  assert.equal(loopCutScore(perfect).score, 100);
  const off = run(-16, 8, (b) => ({ aLoopStartBeat: b >= -7 ? -7 : null, aF: b >= 0 ? 0 : 0.8, bF: b >= 1.5 ? 0.8 : 0 }));
  const r = loopCutScore(off);
  assert.ok(r.parts.alinhamento === -10 && r.parts.entrada < 0, JSON.stringify(r.parts));
});
