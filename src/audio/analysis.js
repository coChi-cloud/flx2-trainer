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
