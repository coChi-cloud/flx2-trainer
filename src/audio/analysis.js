// Análise de áudio e de toques, sem DOM (testada em tests/analysis.test.js).

/**
 * Picos para desenhar a forma de onda: o maior valor absoluto em cada fatia.
 * @param {Float32Array} data amostras de um canal
 * @param {number} start índice inicial
 * @param {number} end índice final (exclusivo)
 * @param {number} buckets quantidade de fatias (pixels)
 * @returns {Float32Array}
 */
export function peaks(data, start, end, buckets) {
  const out = new Float32Array(buckets);
  const span = (end - start) / buckets;
  for (let i = 0; i < buckets; i++) {
    const a = Math.floor(start + i * span);
    const b = Math.floor(start + (i + 1) * span);
    let m = 0;
    for (let j = Math.max(0, a); j < Math.min(data.length, Math.max(b, a + 1)); j++) {
      const v = Math.abs(data[j]);
      if (v > m) m = v;
    }
    out[i] = m;
  }
  return out;
}

/**
 * Tap tempo: BPM pelo ajuste linear (mínimos quadrados) dos toques, que aguenta melhor
 * o tremor da mão do que a média dos intervalos. Uma pausa maior que `resetMs` recomeça a contagem.
 * @param {number[]} timesMs instantes dos toques, em ms, em ordem
 * @returns {{bpm: number|null, taps: number}}
 */
export function tapTempo(timesMs, resetMs = 2000) {
  let start = 0;
  for (let i = 1; i < timesMs.length; i++) if (timesMs[i] - timesMs[i - 1] > resetMs) start = i;
  const t = timesMs.slice(start);
  if (t.length < 4) return { bpm: null, taps: t.length };
  const n = t.length;
  const mx = (n - 1) / 2;
  const my = t.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - mx) * (t[i] - my);
    den += (i - mx) ** 2;
  }
  const msPerBeat = num / den;
  if (!(msPerBeat > 0)) return { bpm: null, taps: n };
  return { bpm: 60000 / msPerBeat, taps: n };
}

/**
 * Leva um BPM para a faixa usual de house/techno (dobra ou divide por 2).
 * @param {number} bpm
 * @param {number} lo
 * @param {number} hi
 */
export function foldBpm(bpm, lo = 90, hi = 180) {
  if (!(bpm > 0)) return bpm;
  let b = bpm;
  while (b < lo) b *= 2;
  while (b >= hi) b /= 2;
  return b;
}

/**
 * Envelope de ataques focado no grave (bumbo): energia de um passa-baixa de ~150 Hz em janelas
 * de `hopSec`, comprimida em log, e só as subidas (fluxo positivo).
 * @param {Float32Array} x amostras (mono)
 * @param {number} sr taxa de amostragem
 */
export function onsetEnvelope(x, sr, hopSec = 0.01, cutoff = 150) {
  const hop = Math.max(1, Math.round(sr * hopSec));
  const frames = Math.floor(x.length / hop);
  const a = Math.exp((-2 * Math.PI * cutoff) / sr);
  const b = 1 - a;
  let y1 = 0;
  let y2 = 0; // dois polos: corta melhor o chimbal
  const energy = new Float32Array(frames);
  const broad = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let e = 0;
    let eb = 0;
    const base = f * hop;
    for (let j = 0; j < hop; j++) {
      const v = x[base + j];
      y1 = b * v + a * y1;
      y2 = b * y1 + a * y2;
      e += y2 * y2;
      eb += (v - y2) * (v - y2); // o que sobra acima do grave: pratos, caixa, acordes
    }
    energy[f] = Math.log1p(1000 * (e / hop));
    broad[f] = Math.log1p(1000 * (eb / hop));
  }
  const low = new Float32Array(frames);
  const all = new Float32Array(frames);
  for (let f = 1; f < frames; f++) {
    low[f] = Math.max(0, energy[f] - energy[f - 1]);
    all[f] = Math.max(0, broad[f] - broad[f - 1]);
  }
  return { low, all, hopSec: hop / sr };
}

/**
 * BPM e primeiro tempo aproximados de uma faixa de pista (4/4).
 * 1) autocorrelação do envelope para achar a faixa de BPM; 2) busca fina com "pente":
 * para cada BPM candidato, junta o envelope por fase da batida e fica com a fase mais forte.
 * O "1" do compasso é um palpite (o tempo com mais ataques no som inteiro): confira de ouvido.
 * @returns {{bpm:number, firstBeatSec:number, downbeatSec:number, confidence:number}}
 */
export function detectBpm(x, sr, { min = 90, max = 180, center = 125 } = {}) {
  const { low, all, hopSec } = onsetEnvelope(x, sr);
  const n = low.length;
  if (n < 200) return { bpm: null, firstBeatSec: 0, downbeatSec: 0, confidence: 0 };
  // 1) autocorrelação com preferência suave por BPMs perto de `center`
  const lagMin = Math.floor(60 / max / hopSec);
  const lagMax = Math.ceil(60 / min / hopSec);
  let best = { lag: 0, v: -Infinity };
  for (let L = lagMin; L <= lagMax; L++) {
    let s = 0;
    for (let i = 0; i + L < n; i++) s += low[i] * low[i + L];
    s /= n - L;
    const bpm = 60 / (L * hopSec);
    const prior = Math.exp(-0.5 * (Math.log2(bpm / center) / 0.35) ** 2);
    const v = s * (0.6 + 0.4 * prior);
    if (v > best.v) best = { lag: L, v };
  }
  const coarse = 60 / (best.lag * hopSec);
  // 2) pente: BPM fino e fase
  const BINS = 48;
  const comb = (bpm) => {
    const period = 60 / bpm / hopSec; // em quadros
    const hist = new Float64Array(BINS);
    for (let i = 0; i < n; i++) {
      const ph = (i % period) / period;
      hist[Math.floor(ph * BINS) % BINS] += low[i];
    }
    let m = 0;
    let at = 0;
    let sum = 0;
    for (let k = 0; k < BINS; k++) {
      sum += hist[k];
      const v = hist[k] + 0.5 * (hist[(k + 1) % BINS] + hist[(k + BINS - 1) % BINS]);
      if (v > m) {
        m = v;
        at = k;
      }
    }
    return { score: m / (sum / BINS + 1e-9), bin: at, hist };
  };
  let fine = { bpm: coarse, score: -1, bin: 0 };
  const span = Math.max(1.5, coarse * 0.03);
  for (let bpm = coarse - span; bpm <= coarse + span; bpm += 0.01) {
    const c = comb(bpm);
    if (c.score > fine.score) fine = { bpm, ...c };
  }
  // arredonda para 2 casas e refaz a fase nesse BPM
  const bpm = Math.round(fine.bpm * 100) / 100;
  const c = comb(bpm);
  const k = c.bin;
  const h0 = c.hist[(k + BINS - 1) % BINS];
  const h1 = c.hist[k];
  const h2 = c.hist[(k + 1) % BINS];
  const off = h0 - 2 * h1 + h2 !== 0 ? (0.5 * (h0 - h2)) / (h0 - 2 * h1 + h2) : 0;
  const beatSec = 60 / bpm;
  // o fluxo sobe no quadro em que o ataque acontece: compensa meio quadro
  let firstBeatSec = (((k + 0.5 + off) / BINS) * beatSec - 0.5 * hopSec + beatSec) % beatSec;
  // palpite do "1": o tempo do compasso com mais ataques fora do grave (pratos e acordes mudam no 1)
  const acc = [0, 0, 0, 0];
  const totalBeats = Math.floor((n * hopSec - firstBeatSec) / beatSec);
  for (let b = 0; b < totalBeats; b++) {
    const f = Math.round((firstBeatSec + b * beatSec) / hopSec);
    for (let j = -1; j <= 2; j++) if (f + j > 0 && f + j < n) acc[b % 4] += all[f + j];
  }
  const which = acc.indexOf(Math.max(...acc));
  const downbeatSec = firstBeatSec + which * beatSec;
  return { bpm, firstBeatSec, downbeatSec, confidence: Math.min(1, (c.score - 1) / 3) };
}

/** Mistura os canais de um AudioBuffer (ou objeto parecido) em mono. */
export function mixToMono(buffer) {
  const n = buffer.numberOfChannels;
  const out = new Float32Array(buffer.length);
  for (let ch = 0; ch < n; ch++) {
    const d = buffer.getChannelData(ch);
    for (let i = 0; i < d.length; i++) out[i] += d[i] / n;
  }
  return out;
}

/** Leva o "1" marcado para o primeiro "1" da faixa (entre 0 e um compasso), sem mudar a grade. */
export function firstBarSec(downbeatSec, bpm) {
  const bar = (4 * 60) / bpm;
  let t = downbeatSec % bar;
  if (t < 0) t += bar;
  return t;
}
