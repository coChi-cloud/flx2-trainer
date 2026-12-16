// Análise completa de uma música da pasta: grade, "1", frases, bumbo, pausas, tom, volume, forma de
// onda resumida e os hot cues encaixados na grade. Sem DOM: roda no navegador e no Node
// (tools/analisar-pasta.mjs, que gera o pacote de análise da pasta).

import { fitGrid, structure, gridQuality } from '../audio/grid.js';
import { detectKey } from '../audio/key.js';
import { loudness } from '../audio/loudness.js';

export const ANALISE_VERSAO = 4; // 2: qualidade da grade; 3: medida no começo do ataque; 4: pausas a partir de 4 compassos

/** BPM escrito no nome do arquivo ("09A - 125 - Artista - Música.mp3" ou "125 - Artista - ..."). */
export function bpmFromName(name) {
  for (const m of name.replace(/\.[^.]+$/, '').matchAll(/(?<=^|\s)(\d{2,3}(?:[.,]\d+)?)\s+-\s/g)) {
    const v = Number(m[1].replace(',', '.'));
    if (v >= 70 && v <= 200) return v;
  }
  return null;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Uint8Array -> base64 (sem Buffer nem btoa, para rodar igual nos dois lados). */
export function toB64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
}

export function fromB64(s) {
  const clean = s.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2]) & 63) << 6) | (B64.indexOf(clean[i + 3]) & 63);
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

/**
 * Forma de onda resumida: em cada fatia, o pico (0-255, raiz para realçar o fraco) e quanto dele é
 * grave (0-255), para desenhar a onda colorida sem abrir o arquivo.
 */
export function overview(x, sr, buckets = 400) {
  const amp = new Uint8Array(buckets);
  const low = new Uint8Array(buckets);
  const a = Math.exp((-2 * Math.PI * 150) / sr);
  let y1 = 0;
  let y2 = 0;
  const span = x.length / buckets;
  let peakAll = 1e-9;
  const raw = new Float32Array(buckets);
  const rawLow = new Float32Array(buckets);
  for (let i = 0; i < buckets; i++) {
    const s0 = Math.floor(i * span);
    const s1 = Math.floor((i + 1) * span);
    let m = 0;
    let el = 0;
    let et = 0;
    for (let j = s0; j < s1; j++) {
      const v = x[j];
      y1 = (1 - a) * v + a * y1;
      y2 = (1 - a) * y1 + a * y2;
      const av = Math.abs(v);
      if (av > m) m = av;
      el += y2 * y2;
      et += v * v;
    }
    raw[i] = m;
    rawLow[i] = et > 0 ? Math.min(1, el / et) : 0;
    if (m > peakAll) peakAll = m;
  }
  for (let i = 0; i < buckets; i++) {
    amp[i] = Math.round(255 * Math.sqrt(raw[i] / peakAll));
    low[i] = Math.round(255 * rawLow[i]);
  }
  return { amp: toB64(amp), low: toB64(low) };
}

/**
 * Encaixa hot cues na batida mais próxima da grade. Se todos os cues da música estão deslocados
 * do mesmo jeito (a grade de quem marcou era outra), encaixa todos, mesmo longe (até meio tempo);
 * se não, só os que estão a até 120 ms de uma batida.
 * @param {{nome:string,num:number,inicio:number,cor?:number[]}[]} cues
 * @param {{bpm?:number, beat?:number}} grid beat = primeira batida (s)
 * @returns {{nome:string,num:number,t:number,orig:number,ms:number,cor:number[]|null}[]}
 */
export function snapCues(cues, { bpm, beat = 0 } = {}) {
  if (!bpm) return cues.map((c) => ({ nome: c.nome, num: c.num, t: r3(c.inicio), orig: r3(c.inicio), ms: 0, cor: c.cor || null }));
  const B = 60 / bpm;
  const offs = cues.map((c) => c.inicio - (beat + Math.round((c.inicio - beat) / B) * B));
  const sorted = [...offs].sort((a, b) => a - b);
  const med = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  const systematic = cues.length >= 2 && offs.every((o) => Math.abs(o - med) < 0.03);
  return cues.map((c, i) => {
    const off = offs[i];
    let t = c.inicio - off;
    if (t < 0) t = t > -0.03 ? 0 : t + B;
    const ok = systematic || Math.abs(off) <= 0.12;
    return { nome: c.nome, num: c.num, t: r3(ok ? t : c.inicio), orig: r3(c.inicio), ms: Math.round(off * 1000), cor: c.cor || null };
  });
}

const r3 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000);

/**
 * Analisa uma faixa.
 * @param {Float32Array[]} channels canais (1 ou 2)
 * @param {number} sr taxa de amostragem
 * @param {{bpmHint?:number|null, cues?:{nome:string,num:number,inicio:number,cor?:number[]}[]}} o
 */
export function analisarFaixa(channels, sr, { bpmHint = null, cues = [] } = {}) {
  const n = channels[0].length;
  const mono = channels.length === 1 ? channels[0] : new Float32Array(n);
  if (channels.length > 1) for (let i = 0; i < n; i++) mono[i] = (channels[0][i] + channels[1][i]) / 2;
  const dur = n / sr;
  const g = fitGrid(mono, sr, { bpmHint });
  const out = { v: ANALISE_VERSAO, dur: r3(dur) };
  if (g.bpm) {
    const st = structure(mono, sr, g, { hints: cues.map((c) => c.inicio).filter(Number.isFinite) });
    const q = gridQuality(mono, sr, g);
    const beat = 60 / g.bpm;
    Object.assign(out, {
      bpm: g.bpm,
      beat: r3(g.firstBeatSec),
      down: r3(st.downbeatSec),
      frase: st.phraseBeat,
      conf: { grade: Math.round(g.confidence * 100) / 100, um: Math.round(st.barConfidence * 100) / 100, ms: q.ms, fit: q.fit, drift: q.drift },
      bumbo: r3(st.firstKickSec),
      entra: r3(st.kickInSec),
      pausas: st.breaks.map((b) => [r3(b.start), r3(b.end)]),
    });
    out.cues = snapCues(cues, { bpm: g.bpm, beat: g.firstBeatSec });
  } else {
    out.cues = snapCues(cues, {});
  }
  const k = detectKey(mono, sr);
  out.tom = k.camelot || null;
  out.tomConf = Math.round((k.confidence || 0) * 100) / 100;
  const l = loudness(channels, sr);
  out.lufs = Number.isFinite(l) ? Math.round(l * 10) / 10 : null;
  out.onda = overview(mono, sr);
  return out;
}
