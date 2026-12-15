// Volume percebido de um trecho de áudio em LUFS (ITU-R BS.1770, mono ou estéreo): filtro K
// (realce dos agudos + corte dos subgraves), média quadrática em blocos de 400 ms (passo de 100 ms)
// e os dois "gates" da norma (absoluto em −70 e relativo 10 abaixo da média). Sem DOM.
// Conferido com a referência da norma (seno de 1 kHz em 0 dBFS = −3,01 LUFS). O ouvido ainda pode
// discordar um pouco entre músicas muito diferentes (uma cheia de grave e outra só de agudo).

// Coeficientes do filtro K para qualquer taxa (derivação usada pela libebur128). Em 48 kHz dão os
// valores da tabela da norma (testado em tests/loudness.test.js).
export function kFilter(sr) {
  // estágio 1: prateleira de agudos
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / sr);
  const Vh = 10 ** (G / 20);
  const Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q + K * K;
  const shelf = [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  // estágio 2: passa-alta (curva "RLB")
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / sr);
  a0 = 1 + K / Q + K * K;
  const hp = [1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  return { shelf, hp };
}

function run(x, [b0, b1, b2, a1, a2]) {
  const y = new Float64Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/**
 * Volume (LUFS aproximado) de um trecho.
 * @param {Float32Array[]} channels amostras de cada canal (1 ou 2)
 * @param {number} sr taxa de amostragem
 * @param {{start?:number, dur?:number}} opts trecho em segundos
 * @returns {number} em LUFS (−Infinity se for silêncio)
 */
export function loudness(channels, sr, { start = 0, dur = Infinity } = {}) {
  const len = channels[0]?.length || 0;
  const i0 = Math.max(0, Math.min(len, Math.floor(start * sr)));
  const i1 = Math.max(i0, Math.min(len, i0 + Math.floor(Math.min(dur, len / sr) * sr)));
  const { shelf, hp } = kFilter(sr);
  const block = Math.round(0.4 * sr);
  const hop = Math.round(0.1 * sr);
  const n = i1 - i0;
  if (n < block) return -Infinity;
  const blocks = Math.floor((n - block) / hop) + 1;
  const z = new Float64Array(blocks);
  for (const ch of channels) {
    const k = run(run(ch.subarray(i0, i1), shelf), hp);
    // soma acumulada dos quadrados para tirar a média de cada bloco
    const acc = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) acc[i + 1] = acc[i] + k[i] * k[i];
    for (let j = 0; j < blocks; j++) z[j] += (acc[j * hop + block] - acc[j * hop]) / block;
  }
  const lk = (v) => -0.691 + 10 * Math.log10(v);
  const abs = [...z].filter((v) => v > 0 && lk(v) > -70);
  if (!abs.length) return -Infinity;
  const relGate = lk(abs.reduce((s, v) => s + v, 0) / abs.length) - 10;
  const kept = abs.filter((v) => lk(v) > relGate);
  return lk(kept.reduce((s, v) => s + v, 0) / kept.length);
}

/** Volume do trecho de um AudioBuffer (ou de algo com getChannelData). */
export function bufferLoudness(buffer, opts) {
  const chs = [];
  for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) chs.push(buffer.getChannelData(c));
  return loudness(chs, buffer.sampleRate, opts);
}
