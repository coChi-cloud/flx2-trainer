import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrapTo, scoreNivel, levelPassed, phaseStats, NIVEIS } from '../src/scoring/niveis.js';

const S = (n, { phaseMs = 5, bpmDiff = 0, limiterDb = 0, beatSec = 0.48 } = {}) => Array.from({ length: n }, () => ({ dt: 0.12, beatSec, bothAudible: true, phaseMs, bpmDiff, limiterDb }));

test('wrapTo: distância até o começo de frase mais próximo', () => {
  assert.equal(wrapTo(0), 0);
  assert.equal(wrapTo(31.5), -0.5);
  assert.equal(wrapTo(64.25), 0.25);
  assert.equal(wrapTo(-1), -1);
  assert.equal(wrapTo(null), null);
  assert.equal(wrapTo(20, 16), 4);
});

test('nível 1: entrada na SAÍDA + bumbos juntos + subida em 32 tempos = nota alta', () => {
  const r = scoreNivel(1, { samples: S(200), entradaSaida: 0.1, entradaFrase: 0.1, subidaTempos: 30, gravesJuntos: 2, sync: false });
  assert.ok(r.score >= 95, JSON.stringify(r));
  assert.ok(r.ok.entrada && r.ok.semSync && r.ok.bumbos);
});

test('nível 1: entrar 3 tempos atrasado e bumbos fora perde pontos e dá dica', () => {
  const r = scoreNivel(1, { samples: S(200, { phaseMs: 60 }), entradaSaida: 3, entradaFrase: 3, subidaTempos: 4 });
  assert.ok(r.score < 45, `${r.score}`);
  assert.ok(r.dicas.length >= 2);
  assert.ok(!r.ok.entrada);
});

test('nível 2: BPM igualado rápido conta; BPM diferente na entrada derruba', () => {
  const bom = scoreNivel(2, { samples: S(200), entradaFrase: 0, bpmDifEntrada: 0.05, igualarSeg: 12 });
  assert.ok(bom.score >= 90 && bom.ok.igualou30, JSON.stringify(bom.partes));
  const ruim = scoreNivel(2, { samples: S(200, { bpmDiff: 1.2, phaseMs: 80 }), entradaFrase: 0, bpmDifEntrada: 2, igualarSeg: 70 });
  assert.ok(ruim.score < 50 && !ruim.ok.igualou30);
});

test('nível 3: troca seca no "1" da frase com a B sem grave', () => {
  const r = scoreNivel(3, { samples: S(200), lowBEntrada: 0, gravesJuntos: 0.5, semGrave: 0, trocaFrase: 64.3 });
  assert.ok(r.score >= 95 && r.ok.trocaNaFrase, JSON.stringify(r.partes));
  const mal = scoreNivel(3, { samples: S(200), lowBEntrada: 0.5, gravesJuntos: 12, semGrave: 0, trocaFrase: 70 });
  assert.ok(mal.score < 60 && !mal.ok.trocaNaFrase);
});

test('nível 4: jeito 2 com o bumbo da B no começo da frase', () => {
  const r = scoreNivel(4, { samples: S(200), jeito: 2, bumboBFrase: 96.2 });
  assert.ok(r.score >= 95 && r.ok.jeito === 2 && r.ok.frase);
});

test('phaseStats ignora amostras sem as duas na pista', () => {
  const st = phaseStats([...S(10), { dt: 1, beatSec: 0.5, bothAudible: false, phaseMs: 999, bpmDiff: 9 }]);
  assert.equal(Math.round(st.inSync * 100), 100);
});

test('passar de nível segue o COMECE AQUI', () => {
  const ok = (o) => ({ score: 80, details: { ok: { semSync: true, bumbos: true, ...o } } });
  assert.equal(levelPassed(1, [ok(), ok(), ok(), ok()]).passou, false);
  assert.equal(levelPassed(1, [ok(), ok(), ok(), ok(), ok()]).passou, true);
  assert.equal(levelPassed(1, [ok(), ok(), { score: 40, details: { ok: {} } }, ok(), ok(), ok()]).passou, false);
  assert.equal(levelPassed(2, ['01', '02', '02', '03'].map((d) => ({ ...ok({ igualou30: true }), dupla: d }))).passou, true);
  assert.equal(levelPassed(4, [{ ...ok({ jeito: 1 }), dupla: '05' }, { ...ok({ jeito: 2 }), dupla: '06' }]).passou, false);
  assert.equal(levelPassed(4, [{ ...ok({ jeito: 1 }), dupla: '05' }, { ...ok({ jeito: 2 }), dupla: '05' }]).passou, true);
  assert.equal(levelPassed(5, [{ score: 70, details: { completo: true, silencioSeg: 0 } }]).passou, true);
  assert.equal(Object.keys(NIVEIS).length, 5);
});

test('sugestão do dia: primeiro nível não passado e as duplas menos treinadas', async () => {
  const { suggestToday } = await import('../src/scoring/niveis.js');
  const ok = { score: 90, details: { ok: { semSync: true, bumbos: true } } };
  const hist = { 1: Array(5).fill(ok), 2: [{ ...ok, dupla: '01' }, { ...ok, dupla: '01' }, { score: 40, dupla: '03', details: {} }] };
  const s = suggestToday([1, 2, 3], new Map([[1, ['01']], [2, ['01', '02', '03', '04']]]), (n) => hist[n] || []);
  assert.equal(s.nivel, 2);
  assert.deepEqual(s.duplas.map((d) => d.dupla), ['02', '04', '03']);
});
