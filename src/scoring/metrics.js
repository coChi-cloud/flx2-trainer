// Cálculos de pontuação. Módulo puro (sem DOM, sem áudio): testado em tests/metrics.test.js.

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Interpola linearmente: dentro de `full` vale 1, a partir de `zero` vale 0
export function ramp(err, full, zero) {
  const e = Math.abs(err);
  if (e <= full) return 1;
  if (e >= zero) return 0;
  return 1 - (e - full) / (zero - full);
}

// Diferença de fase circular em batidas, no intervalo [-0.5, 0.5)
export function wrapPhase(beats) {
  return ((((beats + 0.5) % 1) + 1) % 1) - 0.5;
}

// ---------- Onde fica? ----------
export function whereScore({ hits, total, meanReactionMs }) {
  if (!total) return { score: 0, accuracy: 0, speed: 0 };
  const accuracy = hits / total;
  const speed = ramp(Math.max(0, (meanReactionMs || 0) - 1500), 0, 3500); // até 1,5 s = máximo; 5 s = zero
  const score = Math.round(accuracy * 70 + accuracy * speed * 30);
  return { score, accuracy, speed };
}

// ---------- Conte a frase ----------
/**
 * @param {number[]} tapBeats posições (em batidas) dos toques
 * @param {number[]} phraseStarts começos de frase que valem pontos (em batidas)
 * @param {number} beatSec duração de 1 batida em segundos
 * @param {number} windowBeats janela para aceitar o toque (± batidas)
 */
export function phraseTapScore(tapBeats, phraseStarts, beatSec, windowBeats = 1) {
  const used = new Set();
  const errorsMs = [];
  let hits = 0;
  for (const p of phraseStarts) {
    let best = -1;
    let bestErr = Infinity;
    tapBeats.forEach((t, i) => {
      if (used.has(i)) return;
      const err = t - p;
      if (Math.abs(err) <= windowBeats && Math.abs(err) < Math.abs(bestErr)) {
        best = i;
        bestErr = err;
      }
    });
    if (best >= 0) {
      used.add(best);
      hits++;
      errorsMs.push(bestErr * beatSec * 1000);
    }
  }
  const extras = tapBeats.length - used.size;
  const total = phraseStarts.length;
  const meanAbsMs = errorsMs.length ? errorsMs.reduce((a, b) => a + Math.abs(b), 0) / errorsMs.length : null;
  const meanMs = errorsMs.length ? errorsMs.reduce((a, b) => a + b, 0) / errorsMs.length : null;
  const precision = meanAbsMs === null ? 0 : ramp(meanAbsMs, 30, 250);
  const hitRate = total ? hits / total : 0;
  const extraPenalty = Math.min(20, extras * 5);
  const score = Math.max(0, Math.round(hitRate * 60 + hitRate * precision * 40 - extraPenalty));
  return { score, hits, total, extras, meanAbsMs, meanMs, errorsMs };
}

// ---------- Beatmatch ----------
/**
 * @param {object} o
 * @param {number} o.bpmA BPM efetivo do deck de referência
 * @param {number} o.bpmB BPM efetivo do deck ajustado
 * @param {number} o.phaseBeats diferença de fase em batidas (B - A), já circular
 * @param {number} o.beatSec duração da batida (s)
 * @param {number} o.seconds tempo gasto
 */
export function beatmatchScore({ bpmA, bpmB, phaseBeats, beatSec, seconds }) {
  const bpmErr = bpmB - bpmA;
  const phaseMs = wrapPhase(phaseBeats) * beatSec * 1000;
  const bpmPart = ramp(bpmErr, 0.05, 1.5);
  const phasePart = ramp(phaseMs, 12, 120);
  const timePart = ramp(Math.max(0, seconds - 30), 0, 150); // até 30 s = bônus cheio; 3 min = zero
  const score = Math.round(bpmPart * 55 + phasePart * 35 + bpmPart * phasePart * timePart * 10);
  return { score, bpmErr, phaseMs, bpmPart, phasePart, timePart };
}

// ---------- Modo livre: transições ----------
/**
 * Avalia uma transição a partir de amostras coletadas enquanto as duas faixas soavam juntas.
 * Cada amostra: { dt, beatSec, bothAudible, bpmDiff, phaseMs, lowsOpen, limiterDb }
 * @returns {{score:number, reasons:string[], beats:number, details:object}}
 */
export function transitionScore(samples) {
  let beatsTogether = 0;
  let offSyncBeats = 0;
  let bassBeats = 0;
  let limiterBeats = 0;
  let maxBpmDiff = 0;
  for (const s of samples) {
    if (!s.bothAudible) continue;
    const b = s.dt / s.beatSec;
    beatsTogether += b;
    maxBpmDiff = Math.max(maxBpmDiff, Math.abs(s.bpmDiff));
    if (Math.abs(s.phaseMs) > 30 || Math.abs(s.bpmDiff) > 0.15) offSyncBeats += b;
    if (s.lowsOpen) bassBeats += b;
    if (s.limiterDb < -3) limiterBeats += b;
  }
  const reasons = [];
  let score = 100;
  const sync = Math.min(45, offSyncBeats * 3);
  if (sync >= 1) reasons.push(`fora de sincronia por ${Math.round(offSyncBeats)} tempos (−${Math.round(sync)})`);
  score -= sync;
  const bass = Math.min(35, bassBeats * 2.5);
  if (bass >= 1) reasons.push(`graves somados por ${Math.round(bassBeats)} tempos (−${Math.round(bass)})`);
  score -= bass;
  const lim = Math.min(20, limiterBeats * 1.5);
  if (lim >= 1) reasons.push(`volume estourando o limitador por ${Math.round(limiterBeats)} tempos (−${Math.round(lim)})`);
  score -= lim;
  if (beatsTogether < 4) {
    reasons.push('transição muito curta (menos de 4 tempos juntos)');
    score = Math.min(score, 60);
  }
  if (!reasons.length) reasons.push('transição limpa');
  return { score: Math.max(0, Math.round(score)), reasons, beats: beatsTogether, details: { offSyncBeats, bassBeats, limiterBeats, maxBpmDiff } };
}

// Penalidade de silêncio no master (buracos sem som)
export function silencePenalty(silentSeconds) {
  return Math.min(30, Math.round(silentSeconds * 5));
}

export function mean(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}
