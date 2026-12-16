// Pasta de músicas: o app lê as músicas direto de uma pasta do computador, sem copiar nada.
// - Chrome/Edge: File System Access (showDirectoryPicker). O acesso fica guardado; a cada visita
//   o navegador pode pedir um clique para liberar de novo.
// - Outros navegadores: escolher a pasta num <input webkitdirectory> a cada visita.
// Lê também, da raiz da pasta, o XML do rekordbox (hot cues, playlists, comentários) e o pacote de
// análise (flx2-trainer-analise.json, gerado por tools/analisar-pasta.mjs). Nada sai do computador.
import { db } from './db.js';
import { parseRekordboxXml, relativeTo, toCamelot } from './import.js';
import { snapCues, fromB64, bpmFromName, analisarFaixa } from './analise-faixa.js';

export const PACOTE = 'flx2-trainer-analise.json';
export const AUDIO_RE = /\.(mp3|wav|aiff?|flac|m4a|aac|ogg|opus)$/i;
const HANDLE_ID = 'pasta';

let root = null; // FileSystemDirectoryHandle
let rootName = '';
let sessionFiles = null; // Map rel -> File (sem File System Access)

export const folderApi = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

async function loadSaved() {
  if (root) return root;
  const r = await db.getHandle(HANDLE_ID).catch(() => null);
  if (r?.handle) {
    root = r.handle;
    rootName = r.handle.name || r.nome || '';
  }
  return root;
}

/** Situação da pasta: conectada? com permissão? */
export async function folderStatus() {
  if (sessionFiles) return { conectada: true, ok: true, nome: rootName, modo: 'sessao' };
  await loadSaved();
  if (!root) return { conectada: false, ok: false };
  let perm = 'granted';
  try {
    perm = (await root.queryPermission?.({ mode: 'read' })) || 'granted';
  } catch {
    perm = 'prompt';
  }
  return { conectada: true, ok: perm === 'granted', nome: root.name, modo: 'pasta', permissao: perm };
}

/** Escolhe a pasta (precisa de um clique). Devolve o nome. */
export async function chooseFolder() {
  const h = await window.showDirectoryPicker({ id: 'flx2-musicas', mode: 'read', startIn: 'music' });
  root = h;
  rootName = h.name;
  sessionFiles = null;
  try {
    await db.putHandle(HANDLE_ID, h, { nome: h.name, em: Date.now() });
  } catch {
    // sem guardar o acesso: funciona nesta visita e pede a pasta de novo na próxima
  }
  return h.name;
}

/** Pede de novo a permissão de leitura da pasta guardada (precisa de um clique). */
export async function reopenFolder() {
  await loadSaved();
  if (!root) return false;
  const p = await root.requestPermission({ mode: 'read' });
  return p === 'granted';
}

/** Navegadores sem File System Access: os arquivos vêm de um <input webkitdirectory>. */
export function useFileList(fileList) {
  sessionFiles = new Map();
  for (const f of fileList) {
    const parts = (f.webkitRelativePath || f.name).split('/');
    rootName = parts.length > 1 ? parts[0] : rootName;
    sessionFiles.set(parts.length > 1 ? parts.slice(1).join('/') : parts[0], f);
  }
  return rootName;
}

export async function forgetFolder() {
  root = null;
  sessionFiles = null;
  await db.deleteHandle(HANDLE_ID).catch(() => {});
  const all = await db.listTracks();
  await db.deleteTracks(all.filter((t) => t.source === 'pasta').map((t) => t.id));
}

async function ensureRead() {
  if (sessionFiles) return;
  await loadSaved();
  if (!root) throw new Error('A pasta de músicas não está conectada. Abra a Biblioteca e conecte a pasta.');
  let perm = 'granted';
  try {
    perm = await root.queryPermission({ mode: 'read' });
    if (perm !== 'granted') perm = await root.requestPermission({ mode: 'read' });
  } catch {
    perm = 'denied';
  }
  if (perm !== 'granted') throw new Error('O navegador precisa da sua permissão para ler a pasta de músicas: clique em "Liberar a pasta" na Biblioteca (ou aqui de novo).');
}

/** Arquivo da pasta pelo caminho relativo ("Nivel 1 - Mesmo BPM/09A - ....mp3"). */
export async function getFolderFile(rel) {
  if (sessionFiles) {
    const f = sessionFiles.get(rel);
    if (!f) throw new Error(`Não achei "${rel}" na pasta escolhida.`);
    return f;
  }
  await ensureRead();
  const parts = rel.split('/');
  let dir = root;
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
  try {
    return await (await dir.getFileHandle(parts[parts.length - 1])).getFile();
  } catch {
    throw new Error(`Não achei "${rel}" na pasta. Ela mudou? Clique em "Ler a pasta de novo" na Biblioteca.`);
  }
}

async function* walk(dir, prefix = '') {
  for await (const [name, h] of dir.entries()) {
    if (name.startsWith('.')) continue;
    const rel = prefix ? `${prefix}/${name}` : name;
    if (h.kind === 'directory') yield* walk(h, rel);
    else yield { rel, handle: h };
  }
}

async function listAll() {
  if (sessionFiles) return [...sessionFiles.entries()].map(([rel, f]) => ({ rel, file: f }));
  await ensureRead();
  const out = [];
  for await (const e of walk(root)) out.push(e);
  return out;
}

// ---------- montagem dos registros (sem DOM; testado em tests/pasta.test.js) ----------

/** Nível, dupla e papel a partir da pasta, do nome do arquivo e do comentário do XML. */
export function infoFromPath(rel, comentario = '') {
  const parts = rel.split('/');
  const file = parts[parts.length - 1];
  const folder = parts.length > 1 ? parts[0] : '';
  let nivel = null;
  let dupla = null;
  let papel = null;
  let ordem = null;
  const mN = /^n[ií]vel\s*(\d+)/i.exec(folder);
  if (mN) nivel = Number(mN[1]);
  const mP = /^(\d{1,2})([AB])?\s+-\s/.exec(file);
  if (mP && nivel) {
    // "09A - ..." = dupla 09, música A; "03 - ..." (sem letra) = 3ª do set
    if (mP[2]) {
      dupla = mP[1].padStart(2, '0');
      papel = mP[2];
    } else ordem = Number(mP[1]);
  }
  const mc = /n[ií]vel\s*(\d+)\s*\|\s*dupla\s*(\d+)\s*\|\s*([AB])/i.exec(comentario);
  if (mc) {
    nivel = nivel ?? Number(mc[1]);
    dupla = dupla ?? mc[2].padStart(2, '0');
    papel = papel ?? mc[3].toUpperCase();
  }
  const mb = /batida entra em (\d+):(\d{2})/i.exec(comentario);
  const batidaEntra = mb ? Number(mb[1]) * 60 + Number(mb[2]) : null;
  const grupo = nivel ? `Nível ${nivel}` : /acervo/i.test(folder) ? 'Acervo' : folder || 'Pasta principal';
  return { nivel, dupla, papel, ordem, grupo, subpasta: folder, batidaEntra, arquivo: file };
}

/** Nome para mostrar: "Artista - Música" do XML; sem XML, o nome do arquivo sem "09A - 125 - ". */
export function displayName(file, xml) {
  if (xml && (xml.artista || xml.titulo)) return [xml.artista, xml.titulo].filter(Boolean).join(' - ');
  return file
    .replace(AUDIO_RE, '')
    .replace(/^\d{1,2}[AB]?\s+-\s+(?=\d{2,3}\s+-)/, '')
    .replace(/^\d{2,3}(?:[.,]\d+)?\s+-\s+/, '');
}

/**
 * Programa de treino pelas playlists do XML: "Nivel N - ..." em ordem. Nos níveis 1 a 4, as faixas
 * vêm em duplas (1ª e 2ª = dupla 01, A e B; 3ª e 4ª = dupla 02...). No 5, a ordem do set.
 * @returns {Map<string, {nivel:number, dupla:string|null, papel:string|null, ordem:number, playlist:string}>} por TrackID
 */
export function programFromPlaylists(playlists) {
  const map = new Map();
  for (const pl of playlists) {
    const nome = pl.nome.split(' / ').pop();
    const m = /^n[ií]vel\s*(\d+)/i.exec(nome);
    if (!m) continue;
    const nivel = Number(m[1]);
    const set = /set/i.test(nome);
    pl.ids.forEach((id, i) => {
      if (map.has(id)) return;
      map.set(id, set ? { nivel, dupla: null, papel: null, ordem: i + 1, playlist: nome } : { nivel, dupla: String(Math.floor(i / 2) + 1).padStart(2, '0'), papel: i % 2 ? 'B' : 'A', ordem: i + 1, playlist: nome });
    });
  }
  return map;
}

function overviewArray(b64) {
  return b64 ? Array.from(fromB64(b64)) : [];
}

/**
 * Registro de uma música da pasta para a Biblioteca.
 * @param {{rel:string,size:number,lastModified:number}} f
 * @param {object|null} xml faixa do XML (parseRekordboxXml)
 * @param {object|null} an análise (do pacote ou feita no navegador)
 * @param {object|null} prog posição no programa (programFromPlaylists)
 * @param {object|null} prev registro anterior (para manter o que o usuário mudou)
 */
export function buildRecord(f, xml, an, prog, prev = null) {
  const info = infoFromPath(f.rel, xml?.comentario || '');
  const nivel = prog?.nivel ?? info.nivel;
  const xmlCues = (xml?.cues || []).filter((c) => c.tipo === 0 && c.num >= 0 && c.num < 8);
  const ok = an && !an.erro && an.bpm;
  const cues = ok ? snapCues(xmlCues, { bpm: an.bpm, beat: an.beat }) : snapCues(xmlCues, {});
  const xmlKey = xml?.tom || '';
  const rec = {
    id: 'pasta:' + f.rel,
    source: 'pasta',
    rel: f.rel,
    file: info.arquivo,
    name: displayName(info.arquivo, xml),
    artista: xml?.artista || '',
    titulo: xml?.titulo || '',
    album: xml?.album || '',
    genero: xml?.genero || '',
    comentario: xml?.comentario || '',
    size: f.size,
    lastModified: f.lastModified,
    duration: ok ? an.dur : xml?.duracao || null,
    nivel,
    dupla: prog ? prog.dupla : info.dupla,
    papel: prog ? prog.papel : info.papel,
    ordem: prog ? prog.ordem : info.ordem,
    grupo: nivel ? `Nível ${nivel}` : info.grupo,
    subpasta: info.subpasta,
    batidaEntra: info.batidaEntra,
    bpmNome: bpmFromName(info.arquivo),
    analise: !!ok,
    analiseErro: an?.erro || null,
    bpm: ok ? an.bpm : xml?.bpm || bpmFromName(info.arquivo),
    downbeatSec: ok ? an.down : 0,
    phraseBeat: ok ? an.frase || 0 : 0,
    confidence: ok ? an.conf?.grade ?? 0 : 0,
    confUm: ok ? an.conf?.um ?? 0 : 0,
    // grade boa: os bumbos caem na linha (consistência) e não escorregam do começo ao fim
    gridChecked: ok ? (an.conf?.fit !== undefined ? an.conf.fit >= 0.7 && Math.abs(an.conf.ms ?? 0) <= 20 && Math.abs(an.conf.drift ?? 0) <= 20 : (an.conf?.grade ?? 0) >= 0.5) : false,
    gridFit: ok ? an.conf?.fit ?? null : null,
    gridDrift: ok ? an.conf?.drift ?? null : null,
    gridFrom: ok ? 'analise' : null,
    camelotDetected: ok ? an.tom || '' : '',
    keyConfidence: ok ? an.tomConf || 0 : 0,
    camelot: xmlKey || (prev?.keyChecked ? prev.camelot : '') || (ok ? an.tom || '' : ''),
    keyChecked: !!xmlKey || !!prev?.keyChecked,
    lufs: ok ? an.lufs : null,
    firstKickSec: ok ? an.bumbo : null,
    kickInSec: ok ? an.entra : null,
    breaks: ok ? an.pausas || [] : [],
    cues,
    overview: ok ? overviewArray(an.onda?.amp) : [],
    overviewLow: ok ? overviewArray(an.onda?.low) : [],
    hasFile: true,
    energia: prev?.energia ?? null,
    createdAt: prev?.createdAt || Date.now(),
  };
  // a grade que o usuário conferiu ou corrigiu na Biblioteca vale mais que a análise
  if (prev?.gridUser) {
    rec.bpm = prev.bpm;
    rec.downbeatSec = prev.downbeatSec;
    rec.gridChecked = true;
    rec.gridUser = true;
    rec.gridFrom = 'voce';
    if (prev.phraseBeat !== undefined) rec.phraseBeat = prev.phraseBeat;
  }
  return rec;
}

/**
 * Lê a pasta inteira: lista as músicas, lê o XML do rekordbox e o pacote de análise, monta e grava
 * os registros. Músicas que sumiram da pasta saem da Biblioteca.
 */
export async function scanFolder({ onProgress = () => {} } = {}) {
  onProgress('Lendo a lista de arquivos…');
  const entries = await listAll();
  const audio = [];
  const xmls = [];
  let pacote = null;
  let guia = null;
  for (const e of entries) {
    const base = e.rel.split('/').pop();
    if (AUDIO_RE.test(base)) audio.push(e);
    else if (!e.rel.includes('/') && /\.xml$/i.test(base)) xmls.push(e);
    else if (!e.rel.includes('/') && base === PACOTE) pacote = e;
    else if (!e.rel.includes('/') && /^comece aqui/i.test(base)) guia = e;
  }
  const fileOf = async (e) => e.file || (await e.handle.getFile());
  // XML: o mais recente que for do rekordbox
  let xmlInfo = null;
  const xmlFiles = await Promise.all(xmls.map(async (e) => ({ e, f: await fileOf(e) })));
  xmlFiles.sort((a, b) => b.f.lastModified - a.f.lastModified);
  for (const { e, f } of xmlFiles) {
    const txt = await f.text();
    if (!/<DJ_PLAYLISTS/i.test(txt)) continue;
    xmlInfo = { nome: e.rel, ...parseRekordboxXml(txt) };
    break;
  }
  let pack = null;
  if (pacote) {
    try {
      pack = JSON.parse(await (await fileOf(pacote)).text());
    } catch {
      pack = null;
    }
  }
  const guiaTexto = guia ? await (await fileOf(guia)).text() : null;
  const nome = rootName;
  const xmlPorRel = new Map();
  const xmlPorNome = new Map();
  if (xmlInfo) {
    for (const t of xmlInfo.tracks) {
      const rel = relativeTo(t.arquivo, nome);
      xmlPorRel.set(rel, t);
      xmlPorNome.set(rel.split('/').pop(), t);
    }
  }
  const prog = xmlInfo ? programFromPlaylists(xmlInfo.playlists) : new Map();
  const prevAll = new Map((await db.listTracks()).filter((t) => t.source === 'pasta').map((t) => [t.id, t]));
  const recs = [];
  let i = 0;
  for (const e of audio) {
    i++;
    if (i % 20 === 0) onProgress(`Lendo ${i} de ${audio.length} músicas…`);
    const f = await fileOf(e);
    const xml = xmlPorRel.get(e.rel) || xmlPorNome.get(e.rel.split('/').pop()) || null;
    let an = pack?.faixas?.[e.rel] || null;
    if (an && an.size !== f.size) an = null; // arquivo mudou: analisar de novo
    const prev = prevAll.get('pasta:' + e.rel) || null;
    // análise feita antes no navegador continua valendo se o arquivo é o mesmo
    if (!an && prev?.analiseLocal && prev.size === f.size) an = prev.analiseLocal;
    const rec = buildRecord({ rel: e.rel, size: f.size, lastModified: f.lastModified }, xml, an, xml ? prog.get(xml.id) : null, prev);
    if (prev?.analiseLocal && an === prev.analiseLocal) rec.analiseLocal = prev.analiseLocal;
    recs.push(rec);
  }
  await db.putTracks(recs);
  const ids = new Set(recs.map((r) => r.id));
  await db.deleteTracks([...prevAll.keys()].filter((id) => !ids.has(id)));
  await db.putHandle('pasta-info', null, {
    nome,
    lida: Date.now(),
    xml: xmlInfo?.nome || null,
    pacote: !!pack,
    guia: guiaTexto,
    total: recs.length,
  });
  onProgress('');
  return {
    nome,
    total: recs.length,
    semAnalise: recs.filter((r) => !r.analise).length,
    comCues: recs.filter((r) => r.cues.length).length,
    xml: xmlInfo?.nome || null,
    pacote: !!pack,
  };
}

/** O que foi lido da pasta na última vez (nome, XML, guia COMECE AQUI). */
export async function folderInfo() {
  return (await db.getHandle('pasta-info').catch(() => null)) || null;
}

/**
 * Analisa no navegador as músicas da pasta que não estão no pacote (ex.: músicas novas).
 * @param {(msg:string)=>void} onProgress
 * @param {() => boolean} [cancelled]
 */
export async function analyzePending({ onProgress = () => {}, cancelled = () => false, decode }) {
  const all = (await db.listTracks()).filter((t) => t.source === 'pasta' && !t.analise);
  let i = 0;
  for (const t of all) {
    if (cancelled()) break;
    i++;
    onProgress(`Analisando ${i} de ${all.length}: ${t.name}`);
    try {
      const file = await getFolderFile(t.rel);
      const buf = await decode(await file.arrayBuffer());
      const chs = [];
      for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) chs.push(buf.getChannelData(c));
      const xmlCues = t.cues.map((c) => ({ nome: c.nome, num: c.num, inicio: c.orig ?? c.t, cor: c.cor, tipo: 0 }));
      const an = analisarFaixa(chs, buf.sampleRate, { bpmHint: t.bpmNome || t.bpm, cues: xmlCues });
      an.size = t.size;
      const xmlLike = { artista: t.artista, titulo: t.titulo, album: t.album, genero: t.genero, comentario: t.comentario, cues: xmlCues, tom: t.keyChecked ? t.camelot : '' };
      const rec = buildRecord({ rel: t.rel, size: t.size, lastModified: t.lastModified }, xmlLike, an, t.nivel ? { nivel: t.nivel, dupla: t.dupla, papel: t.papel, ordem: t.ordem } : null, t);
      rec.analiseLocal = an;
      await db.putTrack(rec);
    } catch (e) {
      await db.putTrack({ ...t, analiseErro: String(e.message || e) });
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  onProgress('');
  return all.length;
}

/**
 * Confere os hot cues contra a análise: ENTRADA no 1º bumbo, PAUSA onde o bumbo some, VOLTA onde
 * ele volta, e se cada cue cai no "1" do compasso / começo da frase.
 * @returns {{num:number, ok:boolean|null, texto:string}[]}
 */
export function cueChecks(t) {
  if (!t?.bpm || !t.cues?.length) return [];
  const beat = 60 / t.bpm;
  const bar = 4 * beat;
  const down = t.downbeatSec || 0;
  const phrase0 = down + (t.phraseBeat || 0) * beat;
  const near = (a, b, tol) => a !== null && a !== undefined && b !== null && b !== undefined && Math.abs(a - b) <= tol;
  return t.cues.map((c) => {
    const nome = (c.nome || '').toUpperCase();
    const notes = [];
    let ok = null;
    const inBar = ((Math.round((c.t - down) / beat) % 4) + 4) % 4;
    const inPhrase = ((Math.round((c.t - phrase0) / beat) % 32) + 32) % 32;
    if (nome === 'ENTRADA' && t.firstKickSec !== null && t.firstKickSec !== undefined) {
      ok = near(c.t, t.firstKickSec, beat * 1.1) || c.t < 0.6;
      const quando = `${Math.floor(t.firstKickSec / 60)}:${String(Math.floor(t.firstKickSec % 60)).padStart(2, '0')}`;
      notes.push(ok ? 'no 1º bumbo' : `${c.t < t.firstKickSec ? 'antes' : 'depois'} do 1º bumbo que a análise achou (${quando}); confira de ouvido`);
    } else if (nome === 'PAUSA' && t.breaks) {
      ok = t.breaks.some(([a]) => near(c.t, a, 2 * bar));
      notes.push(ok ? 'o bumbo some aqui' : 'a análise não viu o bumbo sumir aqui; confira de ouvido');
    } else if (nome === 'VOLTA' && t.breaks) {
      ok = t.breaks.some(([, b]) => near(c.t, b, 2 * bar));
      notes.push(ok ? 'o bumbo volta aqui' : 'a análise não viu o bumbo voltar aqui; confira de ouvido');
    }
    notes.push(inPhrase === 0 ? 'começo de frase' : inBar === 0 ? 'no "1" do compasso' : `tempo ${inBar + 1} do compasso`);
    return { num: c.num, ok, texto: notes.join(' · ') };
  });
}

// ---------- programa de níveis ----------

/** Níveis e duplas a partir das músicas da pasta. */
export function buildProgram(tracks) {
  const niveis = new Map();
  for (const t of tracks) {
    if (!t.nivel) continue;
    if (!niveis.has(t.nivel)) niveis.set(t.nivel, { nivel: t.nivel, duplas: new Map(), ordem: [] });
    const n = niveis.get(t.nivel);
    if (t.dupla) {
      if (!n.duplas.has(t.dupla)) n.duplas.set(t.dupla, { dupla: t.dupla, A: null, B: null });
      const d = n.duplas.get(t.dupla);
      if (t.papel === 'B') d.B = t;
      else if (!d.A) d.A = t;
      else d.B = d.B || t;
    } else n.ordem.push(t);
  }
  for (const n of niveis.values()) n.ordem.sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999) || a.name.localeCompare(b.name));
  return niveis;
}

/** Trecho do COMECE AQUI.txt de um nível (entre "NÍVEL n" e o próximo bloco). */
export function guideSection(text, n) {
  if (!text) return null;
  const lines = text.split(/\r?\n/);
  const i = lines.findIndex((l) => new RegExp(`^\\s*N[ÍI]VEL\\s+${n}\\b`, 'i').test(l));
  if (i < 0) return null;
  let j = i + 1;
  while (j < lines.length && !/^\s*(N[ÍI]VEL\s+\d|ACERVO)\b/i.test(lines[j])) j++;
  return lines
    .slice(i, j)
    .filter((l) => !/^-{10,}\s*$/.test(l))
    .join('\n')
    .trim();
}

export { toCamelot };

