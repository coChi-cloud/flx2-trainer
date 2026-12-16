import { test } from 'node:test';
import assert from 'node:assert/strict';
import { infoFromPath, displayName, programFromPlaylists, buildRecord, buildProgram, guideSection } from '../src/library/pasta.js';
import { parseRekordboxXml, relativeTo, locationToPath } from '../src/library/import.js';

const XML = `<?xml version='1.0' encoding='UTF-8'?>
<DJ_PLAYLISTS Version="1.0.0"><PRODUCT Name="rekordbox" Version="7.0.0" Company="AlphaTheta" />
<COLLECTION Entries="3">
<TRACK TrackID="1" Name="Hortel (Original Mix )" Artist="Moskardi" Album="X" Genre="Tech House" Kind="MP3 File" TotalTime="491" SampleRate="44100" Comments="Primeiro pacote" Location="file://localhost/C:/Users/franc/Music/rekordbox/Treino%20FLX2/125%20-%20Moskardi%20-%20Hortel%20Original%20Mix.mp3">
 <POSITION_MARK Name="ENTRADA" Type="0" Start="11.570" Num="0" Red="40" Green="226" Blue="20" />
 <POSITION_MARK Name="SAIDA" Type="0" Start="445.490" Num="4" Red="255" Green="18" Blue="123" />
</TRACK>
<TRACK TrackID="2" Name="Shine" Artist="André Lodemann" Album="" Genre="" Kind="MP3 File" TotalTime="420" SampleRate="44100" Comments="Primeiro pacote" Location="file://localhost/C:/Users/franc/Music/rekordbox/Treino%20FLX2/125%20-%20Andre%20Lodemann%20-%20Shine.mp3" AverageBpm="125.00">
 <TEMPO Inizio="0.164" Bpm="125.00" Metro="4/4" Battito="1" />
</TRACK>
<TRACK TrackID="3" Name="Assurance" Artist="XOD" Album="" Genre="" Kind="MP3 File" TotalTime="300" SampleRate="44100" Comments="Nivel 5 | Set" Location="file://localhost/C:/Users/franc/Music/rekordbox/Treino%20FLX2/Nivel%205%20-%20Set%20completo/01%20-%20123%20-%20XOD%20-%20Assurance.mp3" />
</COLLECTION>
<PLAYLISTS><NODE Type="0" Name="ROOT" Count="1"><NODE Type="0" Name="Treino FLX2" Count="2">
<NODE Name="Nivel 1 - Mesmo BPM" Type="1" KeyType="0" Entries="2"><TRACK Key="1" /><TRACK Key="2" /></NODE>
<NODE Name="Nivel 5 - Set completo" Type="1" KeyType="0" Entries="1"><TRACK Key="3" /></NODE>
</NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>`;

test('XML do rekordbox: cues, TEMPO, caminho e playlists', () => {
  const r = parseRekordboxXml(XML);
  assert.equal(r.tracks.length, 3);
  assert.equal(r.tracks[0].cues.length, 2);
  assert.deepEqual(r.tracks[0].cues[1], { nome: 'SAIDA', tipo: 0, inicio: 445.49, fim: null, num: 4, cor: [255, 18, 123] });
  assert.equal(r.tracks[1].tempos[0].inicio, 0.164);
  assert.equal(r.tracks[1].bpm, 125);
  assert.equal(relativeTo(r.tracks[2].arquivo, 'Treino FLX2'), 'Nivel 5 - Set completo/01 - 123 - XOD - Assurance.mp3');
  assert.equal(locationToPath('file://localhost/C:/M%C3%BAsica/a.mp3'), 'C:/Música/a.mp3');
  assert.equal(r.playlists.length, 2);
});

test('programa pelas playlists: duplas A/B em ordem e set numerado', () => {
  const { playlists } = parseRekordboxXml(XML);
  const p = programFromPlaylists(playlists);
  assert.deepEqual(p.get('1'), { nivel: 1, dupla: '01', papel: 'A', ordem: 1, playlist: 'Nivel 1 - Mesmo BPM' });
  assert.equal(p.get('2').papel, 'B');
  assert.equal(p.get('3').dupla, null);
  assert.equal(p.get('3').ordem, 1);
});

test('nível, dupla e papel pelo caminho e pelo comentário', () => {
  const a = infoFromPath('Nivel 4 - Entrada sem batida/05B - 126 - Jak - Self You.mp3', 'Nivel 4 | Dupla 05 | B: entra depois | batida entra em 1:03');
  assert.equal(a.nivel, 4);
  assert.equal(a.dupla, '05');
  assert.equal(a.papel, 'B');
  assert.equal(a.batidaEntra, 63);
  const s = infoFromPath('Nivel 5 - Set completo/03 - 124 - P.T.B.S. - Borrooo.mp3');
  assert.equal(s.dupla, null);
  assert.equal(s.ordem, 3);
  assert.equal(infoFromPath('Acervo - Treino livre/123 - Bzo - Patches.mp3').grupo, 'Acervo');
  assert.equal(infoFromPath('125 - Moskardi - Hortel.mp3').grupo, 'Pasta principal');
  assert.equal(displayName('09A - 125 - Ronan Portela - Beat up.mp3', null), 'Ronan Portela - Beat up');
  assert.equal(displayName('x.mp3', { artista: 'Moskardi', titulo: 'Hortel' }), 'Moskardi - Hortel');
});

test('registro da música: análise + cues encaixados + o que o usuário conferiu', () => {
  const { tracks, playlists } = parseRekordboxXml(XML);
  const prog = programFromPlaylists(playlists);
  const an = { v: 1, dur: 491, bpm: 125, beat: 0.1, down: 0.1, frase: 0, conf: { grade: 0.9, um: 0.8 }, tom: '8A', tomConf: 0.3, lufs: -9, bumbo: 0.1, entra: 0.1, pausas: [[200, 230]], onda: { amp: 'AAAA', low: 'AAAA' } };
  const rec = buildRecord({ rel: '125 - Moskardi - Hortel Original Mix.mp3', size: 10, lastModified: 1 }, tracks[0], an, prog.get('1'));
  assert.equal(rec.id, 'pasta:125 - Moskardi - Hortel Original Mix.mp3');
  assert.equal(rec.name, 'Moskardi - Hortel (Original Mix )');
  assert.equal(rec.nivel, 1);
  assert.equal(rec.dupla, '01');
  assert.equal(rec.papel, 'A');
  assert.equal(rec.gridChecked, true);
  assert.equal(rec.camelot, '8A');
  assert.equal(rec.keyChecked, false);
  // 11,570 s: batida mais próxima = 0,1 + 24 × 0,48 = 11,62 (50 ms depois)
  assert.ok(Math.abs(rec.cues[0].t - 11.62) < 0.001, JSON.stringify(rec.cues[0]));
  assert.equal(rec.overview.length, 3);
  const conferida = buildRecord({ rel: 'x.mp3', size: 1, lastModified: 1 }, null, an, null, { gridUser: true, bpm: 124.5, downbeatSec: 0.3, keyChecked: true, camelot: '5A' });
  assert.equal(conferida.bpm, 124.5);
  assert.equal(conferida.gridFrom, 'voce');
  assert.equal(conferida.camelot, '5A');
  const semAnalise = buildRecord({ rel: 'Nivel 2 - x/01A - 124 - A - B.mp3', size: 1, lastModified: 1 }, null, null, null);
  assert.equal(semAnalise.analise, false);
  assert.equal(semAnalise.bpm, 124);
  assert.equal(semAnalise.gridChecked, false);
});

test('programa de níveis e trecho do COMECE AQUI', () => {
  const t = (rel, nivel, dupla, papel, ordem) => ({ rel, name: rel, nivel, dupla, papel, ordem });
  const p = buildProgram([t('a', 1, '01', 'A'), t('b', 1, '01', 'B'), t('c', 5, null, null, 2), t('d', 5, null, null, 1), t('e', null)]);
  assert.equal(p.get(1).duplas.get('01').B.rel, 'b');
  assert.deepEqual(p.get(5).ordem.map((x) => x.rel), ['d', 'c']);
  const guia = 'NÍVEL 1 - MESMO BPM\nTreina: x\n  01A ...\n\n----------\nNÍVEL 2 - ACERTAR\nTreina: y\n----------\nACERVO - TREINO LIVRE\nz';
  assert.match(guideSection(guia, 1), /Treina: x/);
  assert.doesNotMatch(guideSection(guia, 1), /ACERTAR/);
  assert.match(guideSection(guia, 2), /Treina: y/);
  assert.doesNotMatch(guideSection(guia, 2), /ACERVO/);
  assert.equal(guideSection(guia, 4), null);
});

test('cueChecks: ENTRADA no 1º bumbo, PAUSA/VOLTA nas pausas, posição no compasso', async () => {
  const { cueChecks } = await import('../src/library/pasta.js');
  const t = { bpm: 120, downbeatSec: 0, phraseBeat: 0, firstKickSec: 16, breaks: [[64, 80]], cues: [
    { num: 0, nome: 'ENTRADA', t: 16 },
    { num: 2, nome: 'PAUSA', t: 64 },
    { num: 3, nome: 'VOLTA', t: 90 },
    { num: 4, nome: 'SAIDA', t: 100.5 },
  ] };
  const r = cueChecks(t);
  assert.equal(r[0].ok, true);
  assert.match(r[0].texto, /começo de frase/);
  assert.equal(r[1].ok, true);
  assert.equal(r[2].ok, false);
  assert.equal(r[3].ok, null);
  assert.match(r[3].texto, /tempo 2 do compasso/);
});
