// Importar listas de faixas: CSV (planilha) e XML do rekordbox. Sem DOM (testado em tests/set.test.js).
//
// ⚠ O formato do XML segue o "rekordbox xml" conhecido (DJ_PLAYLISTS > COLLECTION > TRACK e
// PLAYLISTS > NODE). Precisa ser conferido com um export real da sua versão do rekordbox.

import { parseCamelot } from '../scoring/camelot.js';

// ---------- tons ----------
const CLASSIC = {
  // menores
  'G#m': '1A', Abm: '1A', 'D#m': '2A', Ebm: '2A', 'A#m': '3A', Bbm: '3A', Fm: '4A', Cm: '5A', Gm: '6A', Dm: '7A', Am: '8A', Em: '9A', Bm: '10A', 'F#m': '11A', Gbm: '11A', 'C#m': '12A', Dbm: '12A',
  // maiores
  B: '1B', Cb: '1B', 'F#': '2B', Gb: '2B', Db: '3B', 'C#': '3B', Ab: '4B', 'G#': '4B', Eb: '5B', 'D#': '5B', Bb: '6B', 'A#': '6B', F: '7B', C: '8B', G: '9B', D: '10B', A: '11B', E: '12B',
};

/** Converte "Am", "A minor", "8A", "08A", "F#m", "Gbm"… para Camelot. Devolve '' se não reconhecer. */
export function toCamelot(raw) {
  if (!raw) return '';
  let k = String(raw).trim().replace('♯', '#').replace('♭', 'b');
  const cam = /^0?(\d{1,2})\s*([ABab])$/.exec(k);
  if (cam) {
    const code = `${Number(cam[1])}${cam[2].toUpperCase()}`;
    return parseCamelot(code) ? code : '';
  }
  k = k.replace(/\s*(minor|min|menor)$/i, 'm').replace(/\s*(major|maj|maior)$/i, '');
  k = k.charAt(0).toUpperCase() + k.slice(1);
  return CLASSIC[k] || '';
}

// ---------- CSV ----------
function splitCsvLine(line, sep) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const HEADERS = {
  titulo: /^(t[ií]tulo|title|track ?title|name|nome|faixa|m[uú]sica)$/i,
  artista: /^(artista|artist)$/i,
  bpm: /^(bpm|tempo|average ?bpm)$/i,
  tom: /^(tom|key|tonality|camelot)$/i,
  energia: /^(energia|energy|e)$/i,
  duracao: /^(dura[cç][aã]o|time|length|total ?time)$/i,
};

/**
 * Lê um CSV (separado por vírgula, ponto e vírgula ou tab). A primeira linha precisa ser o cabeçalho.
 * Colunas reconhecidas: título, artista, BPM, tom, energia, duração (nomes em português ou inglês).
 * @returns {{tracks: object[], avisos: string[]}}
 */
export function parseCsv(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { tracks: [], avisos: ['arquivo vazio'] };
  const first = lines[0];
  const sep = ['\t', ';', ','].map((s) => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const head = splitCsvLine(first, sep);
  const col = {};
  head.forEach((h, i) => {
    for (const [k, re] of Object.entries(HEADERS)) if (col[k] === undefined && re.test(h)) col[k] = i;
  });
  const avisos = [];
  if (col.titulo === undefined) avisos.push('não achei a coluna de título (use "Título" ou "Title")');
  if (col.bpm === undefined) avisos.push('não achei a coluna de BPM');
  if (col.tom === undefined) avisos.push('não achei a coluna de tom (use "Tom" ou "Key")');
  const tracks = [];
  for (const line of lines.slice(1)) {
    const c = splitCsvLine(line, sep);
    const get = (k) => (col[k] === undefined ? '' : c[col[k]] || '');
    const titulo = get('titulo');
    if (!titulo) continue;
    const bpm = Number(String(get('bpm')).replace(',', '.'));
    const energia = Number(get('energia'));
    tracks.push({
      titulo,
      artista: get('artista'),
      bpm: bpm > 0 ? bpm : null,
      tom: toCamelot(get('tom')),
      energia: energia >= 1 && energia <= 5 ? Math.round(energia) : null,
      duracao: parseDuration(get('duracao')),
    });
  }
  return { tracks, avisos };
}

function parseDuration(s) {
  if (!s) return null;
  const m = /^(\d+):(\d{2})$/.exec(s.trim());
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(s);
  return n > 0 ? n : null;
}

export function toCsv(tracks) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [['Ordem', 'Título', 'Artista', 'BPM', 'Tom', 'Energia']];
  tracks.forEach((t, i) => rows.push([i + 1, t.titulo, t.artista || '', t.bpm ?? '', t.tom || '', t.energia ?? '']));
  return rows.map((r) => r.map(esc).join(',')).join('\n');
}

// ---------- XML do rekordbox ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decode(s) {
  return s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e] ?? m;
  });
}
function attrs(s) {
  const out = {};
  for (const m of s.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = decode(m[2]);
  return out;
}
export function escapeXml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
}

/** "file://localhost/C:/Pasta/M%C3%BAsica.mp3" -> "C:/Pasta/Música.mp3" */
export function locationToPath(loc) {
  if (!loc) return '';
  let p = loc.replace(/^file:\/\/localhost\//i, '').replace(/^file:\/\/\/?/i, '');
  try {
    p = decodeURIComponent(p);
  } catch {
    /* mantém como veio */
  }
  // no Mac o caminho começa com "/"; no Windows, com a letra do disco
  if (!/^[A-Za-z]:\//.test(p) && !p.startsWith('/')) p = '/' + p;
  return p;
}

/**
 * Caminho relativo à pasta conectada: tudo depois de ".../<nome da pasta>/".
 * Sem o nome da pasta no caminho, devolve só o nome do arquivo.
 */
export function relativeTo(path, folderName) {
  const parts = path.split(/[\\/]/);
  const i = parts.lastIndexOf(folderName);
  return i >= 0 ? parts.slice(i + 1).join('/') : parts[parts.length - 1];
}

/**
 * Lê o XML exportado pelo rekordbox ("Exportar coleção em formato xml").
 * @returns {{tracks: object[], playlists: {nome:string, ids:string[]}[], avisos: string[]}}
 */
export function parseRekordboxXml(text) {
  const avisos = [];
  if (!/<DJ_PLAYLISTS/i.test(text)) avisos.push('não parece um XML do rekordbox (falta DJ_PLAYLISTS)');
  const tracks = [];
  const col = /<COLLECTION\b[^>]*>([\s\S]*?)<\/COLLECTION>/i.exec(text);
  const colText = col ? col[1] : '';
  for (const m of colText.matchAll(/<TRACK\b([^>]*?)(?:\/>|>([\s\S]*?)<\/TRACK>)/gi)) {
    const a = attrs(m[1]);
    if (!a.TrackID) continue;
    const inner = m[2] || '';
    const tempos = [...inner.matchAll(/<TEMPO\b([^>]*?)\/?>/gi)].map((x) => {
      const t = attrs(x[1]);
      return { inicio: Number(t.Inizio), bpm: Number(t.Bpm), metro: t.Metro || '4/4', batida: Number(t.Battito) || 1 };
    });
    const cues = [...inner.matchAll(/<POSITION_MARK\b([^>]*?)\/?>/gi)].map((x) => {
      const c = attrs(x[1]);
      const cor = c.Red !== undefined ? [Number(c.Red), Number(c.Green), Number(c.Blue)] : null;
      return { nome: c.Name || '', tipo: Number(c.Type) || 0, inicio: Number(c.Start), fim: c.End !== undefined ? Number(c.End) : null, num: c.Num !== undefined ? Number(c.Num) : -1, cor };
    });
    const avg = Number(a.AverageBpm) > 0 ? Number(a.AverageBpm) : tempos[0]?.bpm || null;
    tracks.push({
      id: a.TrackID,
      titulo: a.Name || '(sem nome)',
      artista: a.Artist || '',
      album: a.Album || '',
      genero: a.Genre || '',
      comentario: a.Comments || '',
      bpm: avg ? Math.round(avg * 100) / 100 : null,
      tom: toCamelot(a.Tonality),
      tomOriginal: a.Tonality || '',
      energia: null,
      duracao: Number(a.TotalTime) || null,
      location: a.Location || '',
      arquivo: locationToPath(a.Location || ''),
      tempos,
      cues,
      raw: m[0],
    });
  }
  // playlists: percorre as tags NODE e TRACK Key em ordem, com uma pilha de pastas
  const playlists = [];
  const pl = /<PLAYLISTS\b[^>]*>([\s\S]*)<\/PLAYLISTS>/i.exec(text);
  if (pl) {
    const stack = [];
    for (const m of pl[1].matchAll(/<(\/?)(NODE|TRACK)\b([^>]*?)(\/?)>/gi)) {
      const closing = m[1] === '/';
      const tag = m[2].toUpperCase();
      const selfClosing = m[4] === '/';
      if (tag === 'NODE') {
        if (closing) {
          const n = stack.pop();
          if (n && n.type === '1') playlists.push({ nome: n.path.join(' / '), ids: n.ids, keyType: n.keyType });
        } else {
          const a = attrs(m[3]);
          const parent = stack[stack.length - 1];
          const node = { type: a.Type, ids: [], keyType: a.KeyType || '0', path: [...(parent ? parent.path : []), a.Name].filter((x) => x && x !== 'ROOT') };
          if (selfClosing) {
            if (node.type === '1') playlists.push({ nome: node.path.join(' / '), ids: [], keyType: node.keyType });
          } else stack.push(node);
        }
      } else if (!closing) {
        const a = attrs(m[3]);
        const n = stack[stack.length - 1];
        if (n && a.Key) n.ids.push(a.Key);
      }
    }
  }
  if (tracks.some((t) => t.tomOriginal && !t.tom)) avisos.push('alguns tons não foram reconhecidos; confira a coluna de tom');
  return { tracks, playlists, avisos };
}

/**
 * Gera um XML com uma playlist nova na ordem dada, para importar no rekordbox.
 * Reaproveita as entradas da coleção lidas do XML original (com o caminho do arquivo).
 * ⚠ Experimental: conferir num rekordbox real antes de confiar.
 */
export function buildRekordboxXml(nome, tracks) {
  const ok = tracks.filter((t) => t.raw && t.id);
  const coll = ok.map((t) => (t.raw.endsWith('/>') || /<\/TRACK>/i.test(t.raw) ? t.raw : `${t.raw}</TRACK>`)).join('\n    ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<DJ_PLAYLISTS Version="1.0.0">
  <PRODUCT Name="FLX2 Trainer" Version="1" Company=""/>
  <COLLECTION Entries="${ok.length}">
    ${coll}
  </COLLECTION>
  <PLAYLISTS>
    <NODE Type="0" Name="ROOT" Count="1">
      <NODE Name="${escapeXml(nome)}" Type="1" KeyType="0" Entries="${ok.length}">
${ok.map((t) => `        <TRACK Key="${escapeXml(t.id)}"/>`).join('\n')}
      </NODE>
    </NODE>
  </PLAYLISTS>
</DJ_PLAYLISTS>
`;
}
