// Faixas próprias: importar (arrastar e soltar), analisar, guardar e carregar nos decks.
import { db } from './db.js';
import { detectBpm, mixToMono, peaks, firstBarSec } from '../audio/analysis.js';
import { detectKey } from '../audio/key.js';
import { engine } from '../audio/engine.js';

const cache = new Map(); // id -> AudioBuffer (as últimas abertas)
const CACHE_MAX = 4;

export function trackId(file) {
  return `${file.name}|${file.size}|${file.lastModified}`;
}

/** Metadados no formato que o deck usa. */
export function deckMeta(t) {
  const meta = { bpm: t.bpm, firstBeatSec: firstBarSec(t.downbeatSec, t.bpm), title: t.name.replace(/\.[^.]+$/, ''), key: t.camelot || null, keyGuess: isKeyGuess(t), own: t.id };
  if (t.source === 'pasta') {
    // o primeiro "1" pode cair um pouquinho antes do zero (bumbo bem no começo do arquivo)
    const bar = (4 * 60) / t.bpm;
    const d = t.downbeatSec || 0;
    meta.firstBeatSec = d - Math.floor((d + 0.03) / bar) * bar;
    meta.title = t.name;
    // frases: a primeira começa phraseBeat tempos depois do "1" que está no começo da grade
    const shiftBars = Math.round((d - meta.firstBeatSec) / bar);
    meta.phraseBeat = (((t.phraseBeat || 0) + shiftBars * 4) % 32 + 32) % 32;
    meta.cues = (t.cues || []).map((c) => ({ num: c.num, nome: c.nome, t: c.t, cor: c.cor }));
    meta.breaks = t.breaks || [];
    meta.kickInSec = t.kickInSec ?? null;
    meta.firstKickSec = t.firstKickSec ?? null;
    meta.nivel = t.nivel;
    meta.dupla = t.dupla;
    meta.papel = t.papel;
  }
  return meta;
}

/** O tom guardado ainda é o palpite do app (ninguém conferiu nem trocou)? */
export function isKeyGuess(t) {
  return !!t.camelot && !t.keyChecked && t.camelot === t.camelotDetected;
}

export async function listTracks() {
  const all = await db.listTracks();
  return all.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export async function griddedTracks() {
  return (await listTracks()).filter((t) => t.gridChecked && t.bpm);
}

async function decode(arrayBuffer) {
  await engine.ensure();
  return engine.ctx.decodeAudioData(arrayBuffer);
}

/**
 * Importa arquivos de áudio. Devolve a lista de resultados ({ok, name, motivo}).
 * @param {FileList|File[]} files
 * @param {(msg:string)=>void} onProgress
 */
export async function importFiles(files, { keepFile = true, onProgress = () => {} } = {}) {
  const out = [];
  let i = 0;
  for (const file of files) {
    i++;
    onProgress(`Analisando ${i} de ${files.length}: ${file.name}`);
    if (!/^audio\//.test(file.type) && !/\.(mp3|wav|aiff?|flac|m4a|aac|ogg|opus)$/i.test(file.name)) {
      out.push({ ok: false, name: file.name, motivo: 'não parece um arquivo de áudio' });
      continue;
    }
    try {
      const buf = await decode(await file.arrayBuffer());
      const mono = mixToMono(buf);
      const det = detectBpm(mono, buf.sampleRate);
      const key = detectKey(mono, buf.sampleRate);
      const id = trackId(file);
      const prev = await db.getTrack(id);
      const meta = {
        id,
        name: file.name,
        size: file.size,
        lastModified: file.lastModified,
        duration: buf.duration,
        bpmDetected: det.bpm,
        confidence: det.confidence,
        bpm: prev?.gridChecked ? prev.bpm : det.bpm,
        downbeatSec: prev?.gridChecked ? prev.downbeatSec : det.downbeatSec,
        gridChecked: prev?.gridChecked || false,
        camelot: prev?.camelot || key.camelot || '',
        camelotDetected: key.camelot || '',
        keyConfidence: key.confidence || 0,
        // um tom escolhido antes (copiado do rekordbox) vale como conferido
        keyChecked: prev?.keyChecked || (!!prev?.camelot && prev.camelot !== prev.camelotDetected),
        energia: prev?.energia || null,
        overview: Array.from(peaks(mono, 0, mono.length, 600), (v) => Math.round(v * 255)),
        hasFile: keepFile,
        createdAt: prev?.createdAt || Date.now(),
      };
      await db.putTrack(meta);
      if (keepFile) await db.putFile(id, file);
      remember(id, buf);
      out.push({ ok: true, name: file.name, meta });
    } catch (e) {
      out.push({ ok: false, name: file.name, motivo: `o navegador não conseguiu abrir (${e?.message || e})` });
    }
  }
  onProgress('');
  return out;
}

function remember(id, buf) {
  cache.delete(id);
  cache.set(id, buf);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

/** AudioBuffer de uma faixa guardada (precisa do arquivo no navegador ou da pasta conectada). */
export async function loadBuffer(id) {
  if (cache.has(id)) return cache.get(id);
  if (id.startsWith('pasta:')) {
    const { getFolderFile } = await import('./pasta.js');
    const file = await getFolderFile(id.slice(6));
    const buf = await decode(await file.arrayBuffer());
    remember(id, buf);
    return buf;
  }
  const rec = await db.getFile(id);
  if (!rec?.blob) throw new Error('O arquivo desta faixa não está guardado no navegador. Arraste a música de novo na Biblioteca.');
  const buf = await decode(await rec.blob.arrayBuffer());
  remember(id, buf);
  return buf;
}

export async function updateTrack(id, patch) {
  const t = await db.getTrack(id);
  if (!t) return null;
  Object.assign(t, patch);
  await db.putTrack(t);
  return t;
}

/** Roda a detecção de tom numa faixa já guardada (precisa do arquivo no navegador). */
export async function detectTrackKey(id) {
  const t = await db.getTrack(id);
  if (!t) return null;
  const buf = await loadBuffer(id);
  const key = detectKey(mixToMono(buf), buf.sampleRate);
  const patch = { camelotDetected: key.camelot || '', keyConfidence: key.confidence || 0 };
  if (!t.camelot || isKeyGuess(t)) patch.camelot = key.camelot || '';
  return updateTrack(id, patch);
}

export async function removeTrack(id) {
  cache.delete(id);
  await db.deleteTrack(id);
}

/** Carrega uma faixa própria num deck do motor (com os hot cues dela nos pads). */
export async function loadIntoDeck(deck, t) {
  const buf = await loadBuffer(t.id);
  const meta = deckMeta(t);
  deck.load(buf, meta);
  for (const c of meta.cues || []) if (c.num >= 0 && c.num < 8 && c.t <= buf.duration) deck.hotcues[c.num] = Math.max(0, c.t);
  if (meta.cues?.length) deck.engine.onDeckChange?.(deck);
  return buf;
}

/** Decodifica áudio com o contexto do motor (para a análise da pasta no navegador). */
export async function decodeAudio(arrayBuffer) {
  return decode(arrayBuffer);
}
