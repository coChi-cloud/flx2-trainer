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

// ---------- Segura a deriva ----------
/**
 * @param {{dt:number, phaseMs:number}[]} samples fase (ms) do deck 2 em relação ao deck 1, ao longo do tempo
 * @returns {{score:number, inSyncPct:number, losses:number, meanAbsMs:number}}
 */
export function driftScore(samples) {
  let total = 0;
  let inSync = 0;
  let losses = 0;
  let sumAbs = 0;
  let lost = false;
  for (const s of samples) {
    const a = Math.abs(s.phaseMs);
    total += s.dt;
    sumAbs += a * s.dt;
    if (a <= 20) inSync += s.dt;
    if (a > 60 && !lost) {
      losses++;
      lost = true;
    } else if (a <= 30) lost = false;
  }
  if (!total) return { score: 0, inSyncPct: 0, losses: 0, meanAbsMs: 0 };
  const inSyncPct = inSync / total;
  const score = Math.round(inSyncPct * 85 + Math.max(0, 15 - losses * 5));
  return { score, inSyncPct, losses, meanAbsMs: sumAbs / total };
}

// ---------- Troca de graves ----------
export const LOW_OPEN = 0.3; // knob LOW acima disto = grave aberto
export const LOW_CUT = 0.15; // abaixo disto = grave cortado

/**
 * Avalia uma troca de graves.
 * @param {{beat:number, lowOut:number, lowIn:number}[]} samples em ordem; beat relativo ao início da janela
 * @param {number} swapBeat tempo em que a troca deveria acontecer
 */
export function bassSwapScore(samples, swapBeat) {
  let overlap = 0;
  let gap = 0;
  let inMoment = null;
  let outMoment = null;
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i];
    const db = s.beat - samples[i - 1].beat;
    if (db <= 0) continue;
    if (s.lowOut > LOW_OPEN && s.lowIn > LOW_OPEN) overlap += db;
    if (s.lowOut < LOW_CUT && s.lowIn < LOW_CUT) gap += db;
    if (inMoment === null && s.lowIn > LOW_OPEN) inMoment = s.beat;
    if (outMoment === null && s.lowOut <= LOW_OPEN) outMoment = s.beat;
  }
  const last = samples[samples.length - 1] || { lowIn: 0, lowOut: 1 };
  const finalOk = last.lowIn >= 0.4 && last.lowOut <= LOW_CUT;
  const reasons = [];
  if (inMoment === null || outMoment === null) {
    reasons.push(inMoment === null ? 'o grave da faixa nova não entrou' : 'o grave da faixa antiga não saiu');
    return { score: Math.round(ramp(overlap, 0.5, 4) * 10), timingErr: null, overlap, gap, finalOk, reasons };
  }
  const moment = (inMoment + outMoment) / 2;
  const timingErr = moment - swapBeat;
  const timing = ramp(timingErr, 0.5, 3);
  const ov = ramp(overlap, 0.5, 4);
  const gp = ramp(gap, 0.5, 3);
  if (timing < 1) reasons.push(`troca ${timingErr > 0 ? 'atrasada' : 'adiantada'} ${Math.abs(timingErr).toFixed(1).replace('.', ',')} tempo(s)`);
  if (ov < 1) reasons.push(`graves somados por ${overlap.toFixed(1).replace('.', ',')} tempo(s)`);
  if (gp < 1) reasons.push(`pista sem grave por ${gap.toFixed(1).replace('.', ',')} tempo(s)`);
  if (!finalOk) reasons.push('no fim, um dos LOW não ficou na posição certa (novo aberto, antigo cortado)');
  if (!reasons.length) reasons.push('troca limpa, no tempo');
  const score = Math.round(timing * 40 + ov * 35 + gp * 15 + (finalOk ? 10 : 0));
  return { score, timingErr, overlap, gap, finalOk, reasons };
}

// ---------- Volume igual ----------
// diferença de volume percebido entre os dois decks, em dB
export function volumeDiffDb({ trimDb, fader1, fader2 }) {
  const g1 = fader1 * fader1;
  const g2 = Math.pow(10, trimDb / 20) * fader2 * fader2;
  if (g1 <= 0 || g2 <= 0) return Infinity;
  return 20 * Math.log10(g2 / g1);
}

export function volumeMatchScore(diffDb) {
  if (!Number.isFinite(diffDb)) return 0;
  return Math.round(ramp(diffDb, 0.5, 6) * 100);
}

// ---------- Transição guiada (passos com janela de tempo) ----------
/**
 * @param {{id:string, control:string, op:'>='|'<=', value:number, from:number, to:number}[]} steps
 * @param {{beat:number, values:Object<string,number>}[]} samples beat = tempo da mixagem
 * @returns {{score:number, steps:object[], overlapBeats:number}}
 */
export function evaluateSteps(steps, samples) {
  const out = steps.map((st) => {
    const hit = samples.find((s) => {
      const v = s.values[st.control];
      return typeof v === 'number' && (st.op === '>=' ? v >= st.value : v <= st.value) && s.beat >= st.from - 8;
    });
    if (!hit) return { ...st, done: false, beat: null, score: 0, note: 'não foi feito' };
    const early = Math.max(0, st.from - hit.beat);
    const late = Math.max(0, hit.beat - st.to);
    const off = early + late;
    const score = Math.round(ramp(off, 0, 8) * 100);
    const note = off === 0 ? 'no tempo' : early > 0 ? `${early.toFixed(1).replace('.', ',')} tempo(s) adiantado` : `${late.toFixed(1).replace('.', ',')} tempo(s) atrasado`;
    return { ...st, done: true, beat: hit.beat, score, note };
  });
  // graves somados enquanto os dois canais estão na pista
  let overlapBeats = 0;
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i];
    const db = s.beat - samples[i - 1].beat;
    if (db <= 0) continue;
    const v = s.values;
    if ((v['ch1.fader'] ?? 0) > 0.35 && (v['ch2.fader'] ?? 0) > 0.35 && (v['ch1.low'] ?? 0) > LOW_OPEN && (v['ch2.low'] ?? 0) > LOW_OPEN) overlapBeats += db;
  }
  const stepsAvg = out.length ? out.reduce((a, s) => a + s.score, 0) / out.length : 0;
  const score = Math.round(stepsAvg * 0.8 + ramp(overlapBeats, 1, 8) * 20);
  return { score, steps: out, overlapBeats };
}

// ---------------- Grade certa (módulo 2) ----------------

/**
 * Compara a grade do aluno com a real.
 * @param {object} real { bpm, firstBeatSec } (tempo 0 da grade real, em s; é um "1" de compasso)
 * @param {object} aluno { bpm, downbeatSec } (onde o aluno marcou um "1")
 * @param {number} durationSec duração da faixa (para medir quanto a grade escorrega até o fim)
 */
export function gridErrors(real, aluno, durationSec = 180) {
  const beatSec = 60 / real.bpm;
  const rel = (aluno.downbeatSec - real.firstBeatSec) / beatSec;
  const nearest = Math.round(rel);
  const phaseErrMs = (rel - nearest) * beatSec * 1000;
  const barOk = ((nearest % 4) + 4) % 4 === 0;
  const bpmErr = aluno.bpm - real.bpm;
  // quanto a grade do aluno escorrega até o fim da faixa
  const beatsToEnd = Math.max(0, (durationSec - aluno.downbeatSec) / beatSec);
  const driftEndMs = Math.abs(beatsToEnd * (60 / aluno.bpm - beatSec) * 1000);
  return { bpmErr, phaseErrMs, barOk, beatOffset: ((nearest % 4) + 4) % 4, driftEndMs };
}

/**
 * Nota da grade: BPM (50), fase do primeiro tempo (35) e compasso certo (15).
 */
export function gridScore({ bpmErr, phaseErrMs, barOk }) {
  const bpmPart = 50 * ramp(bpmErr, 0.05, 1.0);
  const phasePart = 35 * ramp(phaseErrMs, 10, 80);
  const barPart = barOk ? 15 : 0;
  return { score: Math.round(bpmPart + phasePart + barPart), bpmPart, phasePart, barPart };
}

// ---------------- Ache a seção (módulo 3) ----------------

/**
 * @param {{beat: number, pad?: number}[]} taps toques em tempos da grade (pad 1..n opcional)
 * @param {{name: string, startBeat: number, pad?: number}[]} bounds começos de seção a achar
 * @param {number} beatSec
 * @param {object} [o] { tolBeats = 2, needType = false }
 */
export function sectionScore(taps, bounds, beatSec, { tolBeats = 2, needType = false } = {}) {
  const used = new Set();
  const per = [];
  for (const b of bounds) {
    let best = -1;
    let bestErr = Infinity;
    taps.forEach((t, i) => {
      if (used.has(i)) return;
      const err = t.beat - b.startBeat;
      if (Math.abs(err) <= tolBeats && Math.abs(err) < Math.abs(bestErr)) {
        best = i;
        bestErr = err;
      }
    });
    if (best < 0) {
      per.push({ name: b.name, hit: false, errMs: null, typeOk: false, pts: 0 });
      continue;
    }
    used.add(best);
    const errMs = bestErr * beatSec * 1000;
    const typeOk = !needType || taps[best].pad === b.pad;
    // acertar a seção vale 60; a precisão no "1" vale 40; pad errado (nível 3) perde metade
    let pts = 60 + 40 * ramp(errMs, 60, 400);
    if (!typeOk) pts *= 0.5;
    per.push({ name: b.name, hit: true, errMs, typeOk, pts });
  }
  const extras = taps.length - used.size;
  const mean = per.length ? per.reduce((a, p) => a + p.pts, 0) / per.length : 0;
  const score = Math.max(0, Math.round(mean - Math.min(25, extras * 5)));
  return { score, per, extras, hits: per.filter((p) => p.hit).length, total: bounds.length };
}
