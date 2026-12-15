// Detecção de tom (palpite) para as faixas próprias. Sem DOM e sem Web Audio: recebe as amostras
// em mono e devolve o código Camelot mais provável.
//
// Como funciona:
// 1. reduz a taxa para ~11 kHz (filtro passa-baixa + decimação);
// 2. em até 240 janelas espalhadas pela faixa (sem o começo e o fim), calcula o espectro (FFT), acha
//    os picos (notas) entre Dó 2 (65 Hz, acima do bumbo) e 2 kHz e soma cada um na sua classe (Dó, Dó♯,
//    ..., Si): o "croma". Janelas só de bateria quase não pesam;
// 3. compara o croma da faixa com os perfis de Krumhansl-Kessler dos 24 tons (correlação) e fica
//    com o melhor.
// É o método clássico e erra às vezes: confunde principalmente o relativo maior/menor (mesmo número
// na roda, então a compatibilidade não muda) e tons vizinhos. Por isso o app mostra como palpite e
// deixa corrigir. Ex.: a progressão i–VI–III–VII (Lá m, Fá, Dó, Sol) tem as mesmas notas de Dó maior
// e mais Dó do que Lá: pelas notas, ela "é" Dó maior (8B), e o app diz 8B.

import { CAMELOT_PC } from '../scoring/camelot.js';

// Perfis de Krumhansl-Kessler (a partir da tônica)
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

const PC_TO_CAMELOT = { A: {}, B: {} };
for (const [code, pc] of Object.entries(CAMELOT_PC)) PC_TO_CAMELOT[code.endsWith('A') ? 'A' : 'B'][pc] = code;

const NOTE_NAMES = ['Dó', 'Dó♯', 'Ré', 'Ré♯', 'Mi', 'Fá', 'Fá♯', 'Sol', 'Sol♯', 'Lá', 'Lá♯', 'Si'];

/** Código Camelot do tom com tônica `pc` (0 = Dó) maior ou menor. */
export function camelotOf(pc, minor) {
  return PC_TO_CAMELOT[minor ? 'A' : 'B'][((pc % 12) + 12) % 12];
}

/** FFT radix-2 no lugar (re, im com tamanho potência de 2). */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

// passa-baixa de 2 polos (biquad, Q = 0,707), aplicado duas vezes antes de decimar
function lowpass(x, sr, fc) {
  const w = (2 * Math.PI * fc) / sr;
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  const b0 = (1 - cos) / 2 / a0;
  const b1 = (1 - cos) / a0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

function downsample(x, sr) {
  const factor = Math.max(1, Math.floor(sr / 11025));
  if (factor === 1) return { y: x, sr };
  const f = lowpass(lowpass(x, sr, 4500), sr, 4500);
  const y = new Float32Array(Math.floor(f.length / factor));
  for (let i = 0; i < y.length; i++) y[i] = f[i * factor];
  return { y, sr: sr / factor };
}

function pearson(a, b) {
  const n = a.length;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

/**
 * Croma médio da faixa: energia de cada classe de nota (0 = Dó), normalizado para somar 1.
 * Só entram picos do espectro bem acima da vizinhança (notas); ruído de bateria fica de fora.
 * Cada janela pesa pelo quanto dela é nota (trechos só de bateria quase não contam).
 * @param {Float32Array} x amostras em mono
 * @param {number} sr taxa de amostragem
 */
export function chroma(x, sr, { frames = 240, size = 8192, fmin = 65, fmax = 2000, peakRatio = 2, around = 20 } = {}) {
  const { y, sr: r } = downsample(x, sr);
  const out = new Float64Array(12);
  if (y.length < size) return Array.from(out);
  const win = new Float32Array(size);
  for (let i = 0; i < size; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
  const kmin = Math.max(2, Math.ceil((fmin * size) / r));
  const kmax = Math.min(size / 2 - 2, Math.floor((fmax * size) / r));
  // sem os 10% iniciais e finais (intro e fim costumam ser só bateria)
  const a = Math.floor(y.length * 0.1);
  const b = Math.max(a + size, Math.floor(y.length * 0.9));
  const span = Math.max(0, Math.min(b, y.length) - size - a);
  const n = Math.max(1, Math.min(frames, Math.floor(span / (size / 2)) + 1));
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const mag = new Float64Array(size / 2);
  const frame = new Float64Array(12);
  for (let j = 0; j < n; j++) {
    const start = a + Math.floor((span * j) / Math.max(1, n - 1));
    for (let i = 0; i < size; i++) {
      re[i] = (y[start + i] || 0) * win[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < size / 2; k++) mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    // média móvel da vizinhança (±around bins) para achar os picos de nota
    let win0 = 0;
    let cnt = 0;
    for (let q = kmin - around; q <= kmin + around; q++) {
      if (q > 0 && q < size / 2) {
        win0 += mag[q];
        cnt++;
      }
    }
    frame.fill(0);
    let total = 0;
    let tonal = 0;
    for (let k = kmin; k <= kmax; k++) {
      if (k > kmin) {
        const add = k + around;
        const drop = k - around - 1;
        if (add < size / 2) {
          win0 += mag[add];
          cnt++;
        }
        if (drop > 0) {
          win0 -= mag[drop];
          cnt--;
        }
      }
      const m = mag[k];
      total += m;
      if (!(m > mag[k - 1] && m >= mag[k + 1])) continue;
      if (m < (peakRatio * win0) / cnt) continue;
      // posição exata do pico (interpolação parabólica)
      const den = mag[k - 1] - 2 * m + mag[k + 1];
      const kk = k + (den ? (0.5 * (mag[k - 1] - mag[k + 1])) / den : 0);
      const midi = 69 + 12 * Math.log2((kk * r) / size / 440);
      frame[((Math.round(midi) % 12) + 12) % 12] += m;
      tonal += m;
    }
    if (tonal > 1e-9) {
      const w = tonal / total; // quanto da janela é nota
      for (let c = 0; c < 12; c++) out[c] += (w * frame[c]) / tonal;
    }
  }
  const sum = out.reduce((s, v) => s + v, 0);
  if (!sum) return Array.from(out);
  return Array.from(out, (v) => v / sum);
}

/**
 * Melhor tom para um croma (12 valores, 0 = Dó).
 * @returns {{camelot:string, tonic:number, minor:boolean, nome:string, score:number, confidence:number, ranking:{camelot:string,score:number}[]}}
 */
export function keyFromChroma(c) {
  const ranking = [];
  for (let pc = 0; pc < 12; pc++) {
    for (const minor of [false, true]) {
      const prof = minor ? MINOR : MAJOR;
      const rot = Array.from({ length: 12 }, (_, i) => prof[(i - pc + 12) % 12]);
      ranking.push({ camelot: camelotOf(pc, minor), tonic: pc, minor, score: pearson(c, rot) });
    }
  }
  ranking.sort((p, q) => q.score - p.score);
  const best = ranking[0];
  // confiança: distância para o segundo colocado que não seja vizinho nem relativo
  const close = new Set([best.camelot, ...neighborsOf(best.camelot)]);
  const rival = ranking.find((r) => !close.has(r.camelot)) || ranking[1];
  const confidence = Math.max(0, Math.min(1, (best.score - rival.score) / 0.3));
  return {
    camelot: best.camelot,
    tonic: best.tonic,
    minor: best.minor,
    nome: `${NOTE_NAMES[best.tonic]} ${best.minor ? 'menor' : 'maior'}`,
    score: best.score,
    confidence,
    ranking: ranking.slice(0, 5).map((r) => ({ camelot: r.camelot, score: Math.round(r.score * 1000) / 1000 })),
  };
}

function neighborsOf(code) {
  const num = parseInt(code, 10);
  const letter = code.slice(-1);
  const up = (num % 12) + 1;
  const down = ((num + 10) % 12) + 1;
  return [`${up}${letter}`, `${down}${letter}`, `${num}${letter === 'A' ? 'B' : 'A'}`];
}

/**
 * Palpite de tom de uma faixa.
 * @param {Float32Array} x amostras em mono
 * @param {number} sr taxa de amostragem
 */
export function detectKey(x, sr, opts) {
  const c = chroma(x, sr, opts);
  if (c.every((v) => !v)) return { camelot: '', confidence: 0, nome: '', score: 0, ranking: [] };
  return keyFromChroma(c);
}
