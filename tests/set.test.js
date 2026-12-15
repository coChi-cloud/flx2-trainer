import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCamelot, parseCsv, toCsv, parseRekordboxXml, buildRekordboxXml } from '../src/library/import.js';
import { passScore, setScore, suggestOrder, makeSetPuzzle } from '../src/scoring/set.js';

test('tons: nomes clássicos e Camelot viram código', () => {
  assert.equal(toCamelot('Am'), '8A');
  assert.equal(toCamelot('F#m'), '11A');
  assert.equal(toCamelot('Gbm'), '11A');
  assert.equal(toCamelot('Db'), '3B');
  assert.equal(toCamelot('08A'), '8A');
  assert.equal(toCamelot('A minor'), '8A');
  assert.equal(toCamelot('C'), '8B');
  assert.equal(toCamelot('xyz'), '');
});

test('CSV: separador detectado, aspas e colunas em português ou inglês', () => {
  const r = parseCsv('Título;Artista;BPM;Tom;Energia\n"Um, dois";Fulano;124,5;Am;3\nOutra;;126;9A;4\n');
  assert.equal(r.tracks.length, 2);
  assert.deepEqual(r.tracks[0], { titulo: 'Um, dois', artista: 'Fulano', bpm: 124.5, tom: '8A', energia: 3, duracao: null });
  const e = parseCsv('Title,Artist,BPM,Key\nA,B,128,Fm\n');
  assert.equal(e.tracks[0].tom, '4A');
  const back = parseCsv(toCsv(r.tracks).replace(/^Ordem,/, 'Ordem,'));
  assert.equal(back.tracks[0].titulo, 'Um, dois');
});

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<DJ_PLAYLISTS Version="1.0.0">
  <PRODUCT Name="rekordbox" Version="6.0.0" Company="AlphaTheta"/>
  <COLLECTION Entries="3">
    <TRACK TrackID="11" Name="Primeira &amp; Única" Artist="DJ A" TotalTime="300" AverageBpm="124.00" Tonality="Am" Location="file://localhost/C:/m/1.mp3">
      <TEMPO Inizio="0.050" Bpm="124.00" Metro="4/4" Battito="1"/>
    </TRACK>
    <TRACK TrackID="12" Name="Segunda" Artist="DJ B" TotalTime="280" AverageBpm="125.50" Tonality="Em" Location="file://localhost/C:/m/2.mp3"/>
    <TRACK TrackID="13" Name="Terceira" Artist="DJ C" TotalTime="310" AverageBpm="126.00" Tonality="9A" Location="file://localhost/C:/m/3.mp3"/>
  </COLLECTION>
  <PLAYLISTS>
    <NODE Type="0" Name="ROOT" Count="1">
      <NODE Type="0" Name="Pasta" Count="1">
        <NODE Name="Sexta" Type="1" KeyType="0" Entries="2">
          <TRACK Key="12"/>
          <TRACK Key="11"/>
        </NODE>
      </NODE>
      <NODE Name="Vazia" Type="1" KeyType="0" Entries="0"/>
    </NODE>
  </PLAYLISTS>
</DJ_PLAYLISTS>`;

test('XML do rekordbox: coleção, playlists em pastas e tons', () => {
  const r = parseRekordboxXml(XML);
  assert.equal(r.tracks.length, 3);
  assert.equal(r.tracks[0].titulo, 'Primeira & Única');
  assert.equal(r.tracks[0].tom, '8A');
  assert.equal(r.tracks[1].bpm, 125.5);
  assert.deepEqual(r.playlists.map((p) => [p.nome, p.ids]), [
    ['Pasta / Sexta', ['12', '11']],
    ['Vazia', []],
  ]);
  const out = buildRekordboxXml('Meu set', [r.tracks[1], r.tracks[0]]);
  const again = parseRekordboxXml(out);
  assert.equal(again.tracks.length, 2);
  assert.deepEqual(again.playlists[0].ids, ['12', '11']);
  assert.equal(again.playlists[0].nome, 'Meu set');
});

test('set: nota da passagem, da ordem e sugestão', () => {
  const a = { bpm: 124, tom: '8A', energia: 2 };
  assert.equal(passScore(a, { bpm: 125, tom: '9A', energia: 3 }).score, 100);
  const bad = passScore(a, { bpm: 133, tom: '3A', energia: 5 });
  assert.equal(bad.score, 0);
  assert.equal(bad.motivos.length, 3);
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const n of [6, 8]) {
    const pz = makeSetPuzzle(n, rnd);
    const ref = setScore(pz.reference).score;
    const sug = setScore(suggestOrder(pz.tracks)).score;
    assert.ok(ref >= 90, `referência ${ref}`);
    assert.ok(sug >= ref - 2, `sugestão ${sug} vs referência ${ref}`);
  }
});
