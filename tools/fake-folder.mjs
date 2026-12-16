// Pasta de músicas de mentira para os testes no Chrome headless: troca o showDirectoryPicker por
// uma pasta em memória com faixas geradas pelo app, um XML do rekordbox com hot cues e playlists
// de nível e (opcional) o pacote de análise.
//
// spec.tracks: [{ rel, bpm, camelot?, gain?, cueShiftMs?, xml?: true, pack?: true }]
//   rel = caminho dentro da pasta ("Nivel 1 - Mesmo BPM/01A - 124 - Teste - A.wav")
// Hot cues no XML: ENTRADA no 1º tempo, CHEIA, PAUSA e SAIDA em frases, deslocados cueShiftMs.
export async function installFakeFolder(page, spec) {
  await page.evaluate(async (spec) => {
    // pasta "de verdade": arquivos servidos pelo servidor de teste (spec.real = { base, files })
    if (spec.real) {
      const files = new Map();
      for (const rel of spec.real.files) {
        const blob = await (await fetch(spec.real.base + rel.split('/').map(encodeURIComponent).join('/'))).blob();
        files.set(rel, new File([blob], rel.split('/').pop(), { lastModified: 1700000000000 }));
      }
      spec.__files = files;
    }
    const { planTrack, renderTrack } = await import('./src/audio/generator.js');
    const { analisarFaixa } = await import('./src/library/analise-faixa.js');
    const wav = (buf) => {
      const n = buf.length;
      const ch = buf.numberOfChannels;
      const sr = buf.sampleRate;
      const dv = new DataView(new ArrayBuffer(44 + n * ch * 2));
      const w = (o, str) => [...str].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF');
      dv.setUint32(4, 36 + n * ch * 2, true);
      w(8, 'WAVE');
      w(12, 'fmt ');
      dv.setUint32(16, 16, true);
      dv.setUint16(20, 1, true);
      dv.setUint16(22, ch, true);
      dv.setUint32(24, sr, true);
      dv.setUint32(28, sr * ch * 2, true);
      dv.setUint16(32, ch * 2, true);
      dv.setUint16(34, 16, true);
      w(36, 'data');
      dv.setUint32(40, n * ch * 2, true);
      const chans = [...Array(ch)].map((_, c) => buf.getChannelData(c));
      for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) dv.setInt16(44 + (i * ch + c) * 2, Math.max(-1, Math.min(1, chans[c][i])) * 32767, true);
      return new Blob([dv], { type: 'audio/wav' });
    };
    const rootName = spec.name || 'Treino FLX2';
    const files = spec.__files || new Map(); // rel -> File
    const pack = { app: 'flx2-trainer', tipo: 'analise-da-pasta', versao: 1, pasta: rootName, faixas: {} };
    const xmlTracks = [];
    const playlists = new Map();
    window.__fakePlans = {};
    let id = 0;
    for (const t of spec.real ? [] : spec.tracks) {
      const plan = planTrack({ bpm: t.bpm, structure: t.structure || 'full', camelot: t.camelot || '8A', introSemBumbo: !!t.introSemBumbo });
      const buf = await renderTrack(plan);
      if (t.gain) for (let c = 0; c < buf.numberOfChannels; c++) buf.getChannelData(c).forEach((v, i, arr) => (arr[i] = v * t.gain));
      const base = t.rel.split('/').pop();
      const file = new File([wav(buf)], base, { type: 'audio/wav', lastModified: 1700000000000 });
      files.set(t.rel, file);
      window.__fakePlans[t.rel] = { bpm: plan.bpm, firstBeatSec: plan.firstBeatSec, sections: plan.sections, duration: buf.duration };
      const beat = 60 / plan.bpm;
      const shift = (t.cueShiftMs || 0) / 1000;
      const at = (beats) => Math.max(0, plan.firstBeatSec + beats * beat + shift);
      const cues = [
        ['ENTRADA', 0, at(0), [40, 226, 20]],
        ['CHEIA', 1, at(32), [224, 100, 27]],
        ['PAUSA', 2, at(64), [48, 90, 255]],
        ['VOLTA', 3, at(96), [230, 40, 40]],
        ['SAIDA', 4, at(Math.max(32, Math.floor((buf.duration - plan.firstBeatSec) / beat / 32) * 32 - 64)), [255, 18, 123]],
      ].filter((c) => c[2] < buf.duration - 1);
      id++;
      if (t.xml !== false) {
        const loc = 'file://localhost/C:/Users/teste/Music/' + encodeURIComponent(rootName) + '/' + t.rel.split('/').map(encodeURIComponent).join('/');
        const m = /^n[ií]vel\s*(\d+)/i.exec(t.rel);
        const pl = t.playlist || (m ? t.rel.split('/')[0] : null);
        if (pl) {
          if (!playlists.has(pl)) playlists.set(pl, []);
          playlists.get(pl).push(id);
        }
        xmlTracks.push(
          `<TRACK TrackID="${id}" Name="${t.titulo || base.replace(/\.[^.]+$/, '').split(' - ').pop()}" Artist="${t.artista || 'Teste'}" Album="" Genre="House" Kind="WAV File" TotalTime="${Math.round(buf.duration)}" SampleRate="${buf.sampleRate}" Comments="${t.comentario || ''}" Location="${loc}">` +
            cues.map((c) => `<POSITION_MARK Name="${c[0]}" Type="0" Start="${c[2].toFixed(3)}" Num="${c[1]}" Red="${c[3][0]}" Green="${c[3][1]}" Blue="${c[3][2]}" />`).join('') +
            '</TRACK>',
        );
      }
      if (t.pack !== false) {
        const chs = [buf.getChannelData(0), buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0)];
        const a = analisarFaixa(chs, buf.sampleRate, { bpmHint: t.bpm, cues: cues.map((c) => ({ nome: c[0], num: c[1], inicio: c[2], cor: c[3] })) });
        pack.faixas[t.rel] = { size: file.size, mtime: 1700000000000, ...a };
      }
    }
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<DJ_PLAYLISTS Version="1.0.0"><PRODUCT Name="rekordbox" Version="7.0.0" Company="AlphaTheta"/>
<COLLECTION Entries="${xmlTracks.length}">${xmlTracks.join('\n')}</COLLECTION>
<PLAYLISTS><NODE Type="0" Name="ROOT" Count="1"><NODE Type="0" Name="${rootName}" Count="${playlists.size}">${[...playlists]
      .map(([nome, ids]) => `<NODE Name="${nome}" Type="1" KeyType="0" Entries="${ids.length}">${ids.map((i) => `<TRACK Key="${i}"/>`).join('')}</NODE>`)
      .join('')}</NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>`;
    if (!spec.real) files.set('HotCues.xml', new File([xml], 'HotCues.xml', { type: 'text/xml', lastModified: 1700000000000 }));
    if (!spec.real && spec.pack !== false) files.set('flx2-trainer-analise.json', new File([JSON.stringify(pack)], 'flx2-trainer-analise.json', { type: 'application/json' }));
    if (spec.guia) files.set('COMECE AQUI.txt', new File([spec.guia], 'COMECE AQUI.txt', { type: 'text/plain' }));
    // árvore de "handles"
    const mkDir = (name, prefix) => ({
      kind: 'directory',
      name,
      async *entries() {
        const seen = new Set();
        for (const rel of files.keys()) {
          if (prefix && !rel.startsWith(prefix + '/')) continue;
          const rest = prefix ? rel.slice(prefix.length + 1) : rel;
          const first = rest.split('/')[0];
          if (seen.has(first)) continue;
          seen.add(first);
          if (rest.includes('/')) yield [first, mkDir(first, prefix ? `${prefix}/${first}` : first)];
          else yield [first, mkFile(prefix ? `${prefix}/${first}` : first)];
        }
      },
      async getDirectoryHandle(n) {
        return mkDir(n, prefix ? `${prefix}/${n}` : n);
      },
      async getFileHandle(n) {
        const rel = prefix ? `${prefix}/${n}` : n;
        if (!files.has(rel)) throw new DOMException('não achei', 'NotFoundError');
        return mkFile(rel);
      },
      async queryPermission() {
        return 'granted';
      },
      async requestPermission() {
        return 'granted';
      },
    });
    const mkFile = (rel) => ({ kind: 'file', name: rel.split('/').pop(), getFile: async () => files.get(rel) });
    const root = mkDir(rootName, '');
    window.showDirectoryPicker = async () => root;
    window.__fakeFolder = { files, xml, pack };
  }, spec);
}
