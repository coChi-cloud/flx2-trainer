// Grade de batidas e estrutura de uma faixa de pista (4/4, BPM constante). Sem DOM.
// Usado na análise das músicas da pasta (no navegador e no script tools/analisar-pasta.mjs).
//
// 1. fitGrid: BPM fino (passo de 0,001) e fase da batida pelo "pente" sobre o envelope de ataques
//    do grave (bumbo), com resolução de ~1 ms;
// 2. structure: a partir da grade, mede cada tempo (grave, médio, agudo, força do bumbo), acha o "1"
//    do compasso e o começo das frases de 32 tempos pelas mudanças de som (a música muda no começo
//    das frases), quando o bumbo entra e onde ele some (pausas).

import { onsetEnvelope, detectBpm } from './analysis.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function combScore(env, period, bins) {
  const hist = new Float64Array(bins);
  let sum = 0;
  for (let i = 0; i < env.length; i++) {
    const v = env[i];
    if (!v) continue;
    const ph = (i % period) / period;
    hist[Math.floor(ph * bins) % bins] += v;
    sum += v;
  }
  let m = -1;
  let at = 0;
  for (let k = 0; k < bins; k++) {
    const v = hist[k] + 0.6 * (hist[(k + 1) % bins] + hist[(k + bins - 1) % bins]);
    if (v > m) {
      m = v;
      at = k;
    }
  }
  return { score: m / (sum / bins + 1e-12), bin: at, hist };
}

/**
 * BPM e fase da grade.
 * @param {Float32Array} x amostras (mono)
 * @param {number} sr taxa de amostragem
 * @param {{bpmHint?:number, range?:number}} o bpmHint = BPM aproximado (ex.: do nome do arquivo)
 * @returns {{bpm:number, firstBeatSec:number, confidence:number}} firstBeatSec = primeira batida (0 a 1 tempo)
 */
export function fitGrid(x, sr, { bpmHint = null, range = 2.5 } = {}) {
  const { low, hopSec } = onsetEnvelope(x, sr, 0.005);
  if (low.length < 400) return { bpm: null, firstBeatSec: 0, confidence: 0 };
  // só os ataques fortes contam (tira o "chiado" do envelope)
  const sorted = Float32Array.from(low).sort();
  const floor = sorted[Math.floor(sorted.length * 0.9)];
  const env = low.map((v) => (v > floor ? v - floor : 0));
  let hint = bpmHint;
  if (!hint) hint = detectBpm(x, sr).bpm;
  if (!hint) return { bpm: null, firstBeatSec: 0, confidence: 0 };
  const BINS = 120;
  const at = (bpm) => combScore(env, 60 / bpm / hopSec, BINS);
  let best = { bpm: hint, score: -1 };
  for (let bpm = hint - range; bpm <= hint + range + 1e-9; bpm += 0.01) {
    const c = at(bpm);
    if (c.score > best.score) best = { bpm, score: c.score };
  }
  for (let bpm = best.bpm - 0.015; bpm <= best.bpm + 0.015 + 1e-9; bpm += 0.001) {
    const c = at(bpm);
    if (c.score > best.score) best = { bpm, score: c.score };
  }
  const bpm = Math.round(best.bpm * 1000) / 1000;
  const c = at(bpm);
  // fase: centro de massa do pico (±3 caixas), no círculo
  let sx = 0;
  let sy = 0;
  for (let d = -3; d <= 3; d++) {
    const k = (c.bin + d + BINS) % BINS;
    const ang = ((k + 0.5) / BINS) * 2 * Math.PI;
    sx += c.hist[k] * Math.cos(ang);
    sy += c.hist[k] * Math.sin(ang);
  }
  let ph = Math.atan2(sy, sx) / (2 * Math.PI);
  if (ph < 0) ph += 1;
  let beatSec = 60 / bpm;
  // o fluxo do quadro f mede a subida entre f-1 e f: o ataque fica, em média, meio quadro antes
  let first = ph * beatSec - 0.5 * hopSec;
  // Refinamento: acha o ataque do bumbo perto de cada batida e ajusta uma reta (tempo = a + b·k),
  // tirando os pontos fora da curva. Isso prende a grade nos bumbos de verdade, e não em outro
  // ataque que por acaso some mais no "pente".
  let fitted = { a: first, b: beatSec, n: 0 };
  for (let pass = 0; pass < 3; pass++) {
    const win = pass === 0 ? 0.06 : 0.03;
    const pts = [];
    const total = Math.floor((env.length * hopSec - fitted.a) / fitted.b);
    const peaksAll = [];
    for (let k = 0; k < total; k++) {
      const t = fitted.a + k * fitted.b;
      const f0 = Math.max(1, Math.round((t - win) / hopSec));
      const f1 = Math.min(env.length - 2, Math.round((t + win) / hopSec));
      let m = 0;
      let at = -1;
      for (let f = f0; f <= f1; f++) {
        if (env[f] > m) {
          m = env[f];
          at = f;
        }
      }
      if (at < 0) continue;
      // posição fina do pico (parábola nos vizinhos)
      const y0 = env[at - 1];
      const y1 = env[at];
      const y2 = env[at + 1];
      const den = y0 - 2 * y1 + y2;
      const d = den ? clamp((0.5 * (y0 - y2)) / den, -0.5, 0.5) : 0;
      peaksAll.push({ k, t: (at + d) * hopSec - 0.5 * hopSec, m });
    }
    if (peaksAll.length < 16) break;
    const ms = peaksAll.map((p) => p.m).sort((x, y) => x - y);
    const strong = ms[Math.floor(ms.length * 0.5)];
    for (const p of peaksAll) if (p.m >= strong) pts.push(p);
    // mínimos quadrados com corte dos resíduos grandes
    let use = pts;
    let a = fitted.a;
    let b = fitted.b;
    for (let it = 0; it < 3 && use.length >= 8; it++) {
      const n = use.length;
      let sk = 0;
      let st = 0;
      for (const p of use) {
        sk += p.k;
        st += p.t;
      }
      const mk = sk / n;
      const mt = st / n;
      let num = 0;
      let den = 0;
      for (const p of use) {
        num += (p.k - mk) * (p.t - mt);
        den += (p.k - mk) ** 2;
      }
      if (!den) break;
      b = num / den;
      a = mt - b * mk;
      const res = use.map((p) => Math.abs(p.t - (a + b * p.k))).sort((x, y) => x - y);
      const lim = Math.max(0.008, 2.5 * res[Math.floor(res.length / 2)]);
      use = use.filter((p) => Math.abs(p.t - (a + b * p.k)) <= lim);
    }
    if (use.length >= 8 && Math.abs(b / fitted.b - 1) < 0.01) fitted = { a, b, n: use.length };
  }
  beatSec = fitted.b;
  const bpmOut = Math.round((60 / beatSec) * 1000) / 1000;
  // primeira batida entre −30 ms e (1 tempo − 30 ms): um bumbo bem no começo do arquivo fica no tempo 0
  let firstBeatSec = ((fitted.a % beatSec) + beatSec) % beatSec;
  if (firstBeatSec > beatSec - 0.03) firstBeatSec -= beatSec;
  return { bpm: bpmOut, firstBeatSec, confidence: clamp((c.score - 1.5) / 6, 0, 1) };
}

/** Energia (log) por quadro em três faixas: grave (<150 Hz), médio e agudo (>4 kHz). */
export function bandEnergies(x, sr, hopSec = 0.01) {
  const hop = Math.max(1, Math.round(sr * hopSec));
  const frames = Math.floor(x.length / hop);
  const aL = Math.exp((-2 * Math.PI * 150) / sr);
  const aH = Math.exp((-2 * Math.PI * 4000) / sr);
  let l1 = 0;
  let l2 = 0;
  let h1 = 0;
  const low = new Float32Array(frames);
  const mid = new Float32Array(frames);
  const high = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let el = 0;
    let em = 0;
    let eh = 0;
    const base = f * hop;
    for (let j = 0; j < hop; j++) {
      const v = x[base + j];
      l1 = (1 - aL) * v + aL * l1;
      l2 = (1 - aL) * l1 + aL * l2;
      h1 = (1 - aH) * v + aH * h1;
      const hi = v - h1;
      const md = h1 - l2;
      el += l2 * l2;
      em += md * md;
      eh += hi * hi;
    }
    low[f] = Math.log10(1e-9 + el / hop);
    mid[f] = Math.log10(1e-9 + em / hop);
    high[f] = Math.log10(1e-9 + eh / hop);
  }
  return { low, mid, high, hopSec: hop / sr };
}

function median(arr) {
  const s = Float64Array.from(arr).sort();
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

/**
 * Estrutura da faixa a partir da grade.
 * @returns {{downbeatSec:number, phraseBeat:number, beats:number, kick:Float32Array, kickBars:boolean[],
 *   kickInSec:number|null, breaks:{start:number,end:number}[], barConfidence:number}}
 * phraseBeat: em que tempo (contado do primeiro "1", 0 a 28, de 4 em 4) começa a primeira frase
 */
export function structure(x, sr, { bpm, firstBeatSec }, { hints = [] } = {}) {
  const beatSec = 60 / bpm;
  const { low: flux, hopSec: fh } = onsetEnvelope(x, sr, 0.005);
  const be = bandEnergies(x, sr, 0.01);
  const dur = x.length / sr;
  const nBeats = Math.max(0, Math.floor((dur - firstBeatSec) / beatSec));
  const kick = new Float32Array(nBeats);
  const feat = [];
  for (let k = 0; k < nBeats; k++) {
    const t = firstBeatSec + k * beatSec;
    const f0 = Math.max(0, Math.round((t - 0.015) / fh));
    const f1 = Math.min(flux.length - 1, Math.round((t + 0.035) / fh));
    let m = 0;
    for (let f = f0; f <= f1; f++) if (flux[f] > m) m = flux[f];
    kick[k] = m;
    const a = Math.max(0, Math.floor(t / be.hopSec));
    const b = Math.min(be.low.length, Math.floor((t + beatSec) / be.hopSec));
    let sl = 0;
    let sm = 0;
    let sh = 0;
    for (let f = a; f < b; f++) {
      sl += be.low[f];
      sm += be.mid[f];
      sh += be.high[f];
    }
    const n = Math.max(1, b - a);
    feat.push([sl / n, sm / n, sh / n]);
  }
  // bumbo presente: ataque grave forte perto da batida
  const strong = Float32Array.from(kick).sort();
  const ref = strong[Math.floor(strong.length * 0.75)] || 1e-9;
  const kickOn = Array.from(kick, (v) => v > 0.35 * ref);
  // novidade: diferença entre a média das janelas antes e depois de cada tempo
  const novelty = (w) => {
    const out = new Float32Array(nBeats);
    for (let b = w; b + w <= nBeats; b++) {
      let d = 0;
      for (let c = 0; c < 3; c++) {
        let p = 0;
        let q = 0;
        for (let i = 0; i < w; i++) {
          p += feat[b - w + i][c];
          q += feat[b + i][c];
        }
        d += Math.abs(q - p) / w;
      }
      // bumbo que entra ou sai conta muito
      let kp = 0;
      let kq = 0;
      for (let i = 0; i < w; i++) {
        kp += kickOn[b - w + i] ? 1 : 0;
        kq += kickOn[b + i] ? 1 : 0;
      }
      out[b] = d + (1.5 * Math.abs(kq - kp)) / w;
    }
    return out;
  };
  const n4 = novelty(4);
  const n8 = novelty(8);
  const n16 = novelty(16);
  // Entradas e saídas do bumbo: na música de pista, o bumbo entra (ou some) quase sempre no "1"
  // de um compasso, e muitas vezes no começo de uma frase. São os votos mais fortes.
  const events = [];
  for (let k = 0; k < nBeats; k++) {
    const before = (n) => {
      let c = 0;
      for (let i = 1; i <= n; i++) c += k - i >= 0 && kickOn[k - i] ? 1 : 0;
      return c;
    };
    const after = (n) => {
      let c = 0;
      for (let i = 0; i < n; i++) c += k + i < nBeats && kickOn[k + i] ? 1 : 0;
      return c;
    };
    const prev = k > 0 && kickOn[k - 1];
    if (kickOn[k] && !prev && (k === 0 || before(4) <= 1) && after(8) >= 6) events.push({ k, w: events.length ? 2 : 3 });
    else if (!kickOn[k] && prev && k >= 8 && before(8) >= 7 && after(4) === 0) events.push({ k, w: 1.5 });
  }
  // marcas externas (ex.: hot cues postos no "1") também votam, com peso menor
  for (const t of hints) {
    const k = Math.round((t - firstBeatSec) / beatSec);
    if (k >= 0 && k < nBeats && Math.abs(t - (firstBeatSec + k * beatSec)) < 0.12) events.push({ k, w: 1, hint: true });
  }
  const norm = (arr) => {
    const m = Math.max(...arr);
    return m > 0 ? arr.map((v) => v / m) : arr;
  };
  // "1" do compasso: votos das entradas/saídas + onde as mudanças de som se concentram
  const nov4 = [0, 0, 0, 0];
  for (let b = 0; b < nBeats; b++) nov4[b % 4] += n4[b] + n8[b] + n16[b];
  const vote4 = [0, 0, 0, 0];
  for (const e of events) vote4[e.k % 4] += e.w;
  const evTotal = events.reduce((s, e) => s + e.w, 0);
  const barScore = norm(nov4).map((v, i) => v + (evTotal ? (2 * vote4[i]) / evTotal : 0));
  const q = barScore.indexOf(Math.max(...barScore));
  const sortedBar = [...barScore].sort((a, b) => b - a);
  const barConfidence = sortedBar[0] > 0 ? clamp((sortedBar[0] - sortedBar[1]) / sortedBar[0] / 0.4, 0, 1) : 0;
  // começo da frase (32 tempos): entre os 8 "1"s possíveis, o que concentra entradas e mudanças grandes
  const phraseNov = new Array(8).fill(0);
  for (let b = q; b < nBeats; b += 4) phraseNov[Math.floor((b - q) / 4) % 8] += n16[b] + 0.5 * n8[b];
  const phraseVote = new Array(8).fill(0);
  for (const e of events) if ((e.k - q) % 4 === 0) phraseVote[Math.floor((e.k - q) / 4) % 8] += e.w;
  // frases de 16 tempos também são comuns: soma o par (slot e slot+4)
  const base = norm(phraseNov).map((v, i) => v + (evTotal ? (2 * phraseVote[i]) / evTotal : 0));
  const pair = base.map((v, i) => v + 0.6 * base[(i + 4) % 8]);
  const slot = pair.indexOf(Math.max(...pair));
  const phraseBeat = slot * 4; // a partir do primeiro "1"
  const downbeatSec = firstBeatSec + q * beatSec;
  // bumbo por compasso (a partir do primeiro "1")
  const kickBars = [];
  for (let b = q; b + 4 <= nBeats; b += 4) {
    let c = 0;
    for (let i = 0; i < 4; i++) c += kickOn[b + i] ? 1 : 0;
    kickBars.push(c >= 3);
  }
  const barSec = 4 * beatSec;
  let kickInSec = null;
  for (let i = 0; i + 4 <= kickBars.length; i++) {
    if (kickBars[i] && kickBars[i + 1] && kickBars[i + 2] && kickBars[i + 3]) {
      kickInSec = downbeatSec + i * barSec;
      break;
    }
  }
  // pausas: 4 compassos ou mais sem bumbo, depois que ele entrou e antes de sair de vez
  const breaks = [];
  const lastKick = kickBars.lastIndexOf(true);
  const firstKick = kickInSec === null ? kickBars.length : Math.round((kickInSec - downbeatSec) / barSec);
  let i = firstKick;
  while (i < lastKick) {
    if (!kickBars[i]) {
      let j = i;
      while (j < lastKick && !kickBars[j]) j++;
      if (j - i >= 4) breaks.push({ start: downbeatSec + i * barSec, end: downbeatSec + j * barSec });
      i = j;
    } else i++;
  }
  // primeira batida com bumbo (para "a batida entra em ...")
  const kickEvents = events.filter((e) => !e.hint);
  const firstKickBeat = kickEvents.length ? kickEvents[0].k : kickOn.indexOf(true);
  const firstKickSec = firstKickBeat >= 0 ? firstBeatSec + firstKickBeat * beatSec : null;
  return { downbeatSec, phraseBeat, beats: nBeats, kick, kickBars, kickInSec, firstKickSec, breaks, barConfidence, events: kickEvents.map((e) => firstBeatSec + e.k * beatSec), medianKick: median(kick) };
}

/**
 * Onde cada marca de tempo cai na grade: quantos ms fora da batida mais próxima e em que tempo do
 * compasso (0 = no "1").
 */
export function gridCheck(times, { bpm, firstBeatSec, downbeatSec }) {
  const beatSec = 60 / bpm;
  return times.map((t) => {
    const k = Math.round((t - firstBeatSec) / beatSec);
    const offMs = (t - (firstBeatSec + k * beatSec)) * 1000;
    const fromDown = Math.round((t - downbeatSec) / beatSec);
    return { t, offMs, beatInBar: ((fromDown % 4) + 4) % 4 };
  });
}

/**
 * Quão bem a grade cai nos bumbos: para cada batida com ataque grave forte, a distância (ms) do
 * ataque até a linha da grade. Devolve a mediana, a fração de batidas a até 15 ms da mediana
 * (consistência) e a diferença entre o começo e o fim da música (BPM errado ou música que acelera).
 * @returns {{ms:number, fit:number, drift:number, n:number}}
 */
export function gridQuality(x, sr, { bpm, firstBeatSec }) {
  const { low, hopSec } = onsetEnvelope(x, sr, 0.003);
  const beat = 60 / bpm;
  const pts = [];
  for (let k = 0; firstBeatSec + k * beat < low.length * hopSec - 0.05; k++) {
    const t = firstBeatSec + k * beat;
    const f0 = Math.max(1, Math.round((t - 0.015) / hopSec));
    const f1 = Math.min(low.length - 2, Math.round((t + 0.045) / hopSec));
    let m = 0;
    for (let f = f0; f <= f1; f++) if (low[f] > m) m = low[f];
    if (!(m > 0)) continue;
    // começo do ataque: primeiro quadro com pelo menos metade do maior fluxo (bumbo com "clique"
    // e "corpo" tem dois picos; o que conta é onde ele começa)
    let at = -1;
    for (let f = f0; f <= f1; f++) {
      if (low[f] >= 0.5 * m) {
        at = f;
        break;
      }
    }
    if (at > 0) pts.push({ k, off: (at * hopSec - t) * 1000, m });
  }
  if (pts.length < 16) return { ms: 0, fit: 0, drift: 0, n: pts.length };
  const ms = pts.map((p) => p.m).sort((a, b) => a - b);
  const strong = pts.filter((p) => p.m >= ms[Math.floor(ms.length * 0.5)]);
  const med = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
  };
  const offs = strong.map((p) => p.off);
  const m0 = med(offs);
  const fit = offs.filter((o) => Math.abs(o - m0) <= 15).length / offs.length;
  const third = Math.floor(strong.length / 3);
  const drift = third >= 8 ? med(strong.slice(-third).map((p) => p.off)) - med(strong.slice(0, third).map((p) => p.off)) : 0;
  return { ms: Math.round(m0), fit: Math.round(fit * 100) / 100, drift: Math.round(drift), n: strong.length };
}
