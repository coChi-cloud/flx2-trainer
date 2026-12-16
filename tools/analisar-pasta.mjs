// Gera o pacote de análise de uma pasta de músicas (grade, "1", frases, bumbo, tom, volume, forma de
// onda resumida, hot cues encaixados), para o app abrir a pasta sem analisar tudo no navegador.
// Precisa do ffmpeg no PATH. Retoma de onde parou: faixas já analisadas (mesmo tamanho e data) são puladas.
//
// Uso: node tools/analisar-pasta.mjs "<pasta>" [--jobs 3] [--saida "<pasta>/flx2-trainer-analise.json"]
//
// O XML do rekordbox que estiver na raiz da pasta (ex.: HotCues.xml) é lido para os hot cues.
import { readdirSync, statSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const AUDIO = /\.(mp3|wav|aiff?|flac|m4a|aac|ogg|opus)$/i;
export const PACOTE = 'flx2-trainer-analise.json';
const SR = 22050;

function decode(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const all = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  const n = all.length / 2;
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    L[i] = all[2 * i];
    R[i] = all[2 * i + 1];
  }
  return [L, R];
}

if (!isMainThread) {
  const { analisarFaixa, bpmFromName } = await import('../src/library/analise-faixa.js');
  parentPort.on('message', ({ file, rel, cues, bpmXml }) => {
    try {
      const t0 = Date.now();
      const ch = decode(file);
      const name = rel.split('/').pop();
      const a = analisarFaixa(ch, SR, { bpmHint: bpmXml || bpmFromName(name), cues });
      parentPort.postMessage({ rel, ok: true, a, ms: Date.now() - t0 });
    } catch (e) {
      parentPort.postMessage({ rel, ok: false, erro: String(e.message || e).slice(0, 300) });
    }
  });
} else {
  const args = process.argv.slice(2);
  const pasta = args.find((a) => !a.startsWith('--'));
  if (!pasta) {
    console.error('Uso: node tools/analisar-pasta.mjs "<pasta>" [--jobs 3] [--saida arquivo.json]');
    process.exit(1);
  }
  const opt = (k, d) => {
    const i = args.indexOf(k);
    return i >= 0 ? args[i + 1] : d;
  };
  const jobs = Number(opt('--jobs', 3));
  const saida = opt('--saida', join(pasta, PACOTE));
  const limite = Number(opt('--limite', 0));
  const { parseRekordboxXml, relativeTo } = await import('../src/library/import.js');
  const nomePasta = pasta.replace(/[\\/]+$/, '').split(/[\\/]/).pop();

  const files = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (AUDIO.test(e.name)) files.push(p);
    }
  };
  walk(pasta);
  files.sort();

  // hot cues do XML do rekordbox na raiz
  const cuesPorArquivo = new Map();
  const bpmPorArquivo = new Map();
  for (const e of readdirSync(pasta)) {
    if (!/\.xml$/i.test(e)) continue;
    const txt = readFileSync(join(pasta, e), 'utf8');
    if (!/<DJ_PLAYLISTS/i.test(txt)) continue;
    const { tracks } = parseRekordboxXml(txt);
    for (const t of tracks) {
      const rel = relativeTo(t.arquivo, nomePasta);
      const base = rel.split('/').pop();
      const cues = t.cues.filter((c) => c.tipo === 0 && c.num >= 0);
      for (const k of [rel, 'nome:' + base]) {
        if (!cuesPorArquivo.has(k)) cuesPorArquivo.set(k, cues);
        if (t.tempos.length && !bpmPorArquivo.has(k)) bpmPorArquivo.set(k, t.tempos[0].bpm);
      }
    }
    console.log(`XML ${e}: ${tracks.length} faixas`);
  }

  let pacote = { app: 'flx2-trainer', tipo: 'analise-da-pasta', versao: 1, pasta: nomePasta, faixas: {} };
  if (existsSync(saida)) {
    try {
      pacote = JSON.parse(readFileSync(saida, 'utf8'));
    } catch {
      console.log('Pacote anterior ilegível: começando de novo.');
    }
  }
  const { ANALISE_VERSAO } = await import('../src/library/analise-faixa.js');
  const todo = [];
  for (const f of files) {
    const rel = relative(pasta, f).split(sep).join('/');
    const st = statSync(f);
    const prev = pacote.faixas[rel];
    if (prev && prev.size === st.size && prev.v === ANALISE_VERSAO && !process.argv.includes('--refazer')) continue;
    todo.push({ file: f, rel, size: st.size, mtime: Math.round(st.mtimeMs) });
  }
  const fila = limite ? todo.slice(0, limite) : todo;
  console.log(`${files.length} músicas, ${files.length - todo.length} já analisadas, ${fila.length} agora (${jobs} de cada vez).`);
  const salvar = () => {
    pacote.gerado = new Date().toISOString();
    const tmp = saida + '.tmp';
    writeFileSync(tmp, JSON.stringify(pacote));
    renameSync(tmp, saida);
  };
  let feitos = 0;
  let next = 0;
  const t0 = Date.now();
  await new Promise((resolve) => {
    if (!fila.length) return resolve();
    let ativos = 0;
    const me = fileURLToPath(import.meta.url);
    for (let w = 0; w < Math.min(jobs, fila.length); w++) {
      const worker = new Worker(me);
      ativos++;
      const give = () => {
        if (next >= fila.length) {
          worker.terminate();
          if (--ativos === 0) resolve();
          return;
        }
        const it = fila[next++];
        const base = 'nome:' + it.rel.split('/').pop();
        worker.postMessage({ file: it.file, rel: it.rel, cues: cuesPorArquivo.get(it.rel) || cuesPorArquivo.get(base) || [], bpmXml: bpmPorArquivo.get(it.rel) || bpmPorArquivo.get(base) || null });
        worker.cur = it;
      };
      worker.on('message', (m) => {
        const it = worker.cur;
        feitos++;
        if (m.ok) pacote.faixas[m.rel] = { size: it.size, mtime: it.mtime, ...m.a };
        else pacote.faixas[m.rel] = { size: it.size, mtime: it.mtime, v: ANALISE_VERSAO, erro: m.erro };
        console.log(`[${feitos}/${fila.length}] ${m.ok ? `${m.a.bpm} BPM ${m.a.tom || '?'} ${m.ms} ms` : 'ERRO ' + m.erro} · ${m.rel}`);
        if (feitos % 5 === 0) salvar();
        give();
      });
      worker.on('error', (e) => console.error('worker:', e.message));
      give();
    }
  });
  salvar();
  console.log(`Pronto: ${Object.keys(pacote.faixas).length} músicas no pacote (${saida}) em ${Math.round((Date.now() - t0) / 1000)} s.`);

  // XML com os hot cues encaixados na batida (cópia; o original fica como está)
  if (args.includes('--xml-corrigido')) {
    for (const e of readdirSync(pasta)) {
      if (!/\.xml$/i.test(e) || /grade conferida/i.test(e)) continue;
      const txt = readFileSync(join(pasta, e), 'utf8');
      if (!/<DJ_PLAYLISTS/i.test(txt)) continue;
      const { tracks } = parseRekordboxXml(txt);
      const { snapCues } = await import('../src/library/analise-faixa.js');
      const porNome = new Map(Object.keys(pacote.faixas).map((k) => [k.split('/').pop(), k]));
      const relPorId = new Map(
        tracks.map((t) => {
          const rel = relativeTo(t.arquivo, nomePasta);
          return [t.id, pacote.faixas[rel] ? rel : porNome.get(rel.split('/').pop())];
        }),
      );
      let mexidos = 0;
      let faixasMexidas = 0;
      const novo = txt.replace(/<TRACK\b([^>]*?)>([\s\S]*?)<\/TRACK>/g, (whole, at, inner) => {
        const id = /TrackID="([^"]*)"/.exec(at)?.[1];
        const rel = relPorId.get(id);
        const a = rel && (pacote.faixas[rel] || null);
        const tr = tracks.find((t) => t.id === id);
        if (!a?.bpm || !tr?.cues?.length) return whole;
        const novos = snapCues(tr.cues.filter((c) => c.tipo === 0 && c.num >= 0), { bpm: a.bpm, beat: a.beat });
        const porNum = new Map(novos.map((c) => [c.num, c]));
        let mexeu = false;
        const dentro = inner.replace(/<POSITION_MARK\b([^>]*?)\/>/g, (pm, pat) => {
          const num = Number(/Num="(-?\d+)"/.exec(pat)?.[1]);
          const c = porNum.get(num);
          if (!c || c.t === c.orig || Math.abs(c.ms) < 3) return pm;
          mexidos++;
          mexeu = true;
          return pm.replace(/Start="[\d.]+"/, `Start="${c.t.toFixed(3)}"`);
        });
        if (mexeu) faixasMexidas++;
        return `<TRACK${at}>${dentro}</TRACK>`;
      });
      const destino = join(pasta, e.replace(/\.xml$/i, ' - grade conferida.xml'));
      writeFileSync(opt('--xml-saida', destino), novo);
      console.log(`XML corrigido: ${mexidos} hot cues em ${faixasMexidas} músicas -> ${opt('--xml-saida', destino)}`);
    }
  }
}
