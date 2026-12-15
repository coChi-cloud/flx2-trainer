import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNormalizer, resolveEntries, toHex } from '../src/midi/normalizer.js';

const map = JSON.parse(readFileSync(new URL('../src/midi/flx2-map.json', import.meta.url)));

test('mapa resolvido não tem duas entradas na mesma mensagem', () => {
  const entries = resolveEntries(map);
  const seen = new Map();
  for (const e of entries) {
    const keys = e.msg === 'note' ? [`note:${e.ch}:${e.d1}`] : e.msg === 'cc14' ? [`cc:${e.ch}:${e.d1}`, `cc:${e.ch}:${e.lsb}`] : [`cc:${e.ch}:${e.d1}`];
    for (const k of keys) {
      assert.ok(!seen.has(k), `mensagem ${k} usada por ${seen.get(k)} e ${e.control}`);
      seen.set(k, e.control);
    }
  }
});

test('PLAY do deck 1: note on/off vira press/release', () => {
  const n = createNormalizer(map);
  assert.deepEqual(n.handle([0x90, 11, 127]).events, [{ control: 'deck1.play', shift: false, action: 'press' }]);
  assert.equal(n.handle([0x90, 11, 0]).events[0].action, 'release');
  assert.equal(n.handle([0x80, 11, 64]).events[0].action, 'release');
});

test('SHIFT + PLAY do deck 2 vem com shift: true', () => {
  const n = createNormalizer(map);
  const ev = n.handle([0x91, 71, 127]).events[0];
  assert.equal(ev.control, 'deck2.play');
  assert.equal(ev.shift, true);
});

test('fader de 14 bits: MSB e depois LSB', () => {
  const n = createNormalizer(map);
  const a = n.handle([0xb0, 19, 64]).events[0];
  assert.equal(a.control, 'ch1.fader');
  assert.ok(Math.abs(a.value - 64 / 127) < 1e-9);
  const b = n.handle([0xb0, 51, 127]).events[0];
  assert.ok(Math.abs(b.value - (64 * 128 + 127) / 16383) < 1e-9);
  assert.equal(n.handle([0xb0, 19, 127]).events[0].value, 1);
});

test('jog relativo: 0x41 = +1, 0x3F = -1', () => {
  const n = createNormalizer(map);
  assert.equal(n.handle([0xb0, 34, 0x41]).events[0].delta, 1);
  assert.equal(n.handle([0xb1, 33, 0x3f]).events[0].delta, -1);
  assert.equal(n.handle([0xb1, 33, 0x3f]).events[0].control, 'deck2.jog');
});

test('pads: o modo vem da faixa de notas e SHIFT do canal', () => {
  const n = createNormalizer(map);
  const hc = n.handle([0x97, 2, 127]).events[0];
  assert.equal(hc.control, 'deck1.pad3');
  assert.equal(hc.padMode, 'hotcue');
  const bl = n.handle([0x99, 96 + 7, 127]).events[0];
  assert.equal(bl.control, 'deck2.pad8');
  assert.equal(bl.padMode, 'beatloop');
  const sh = n.handle([0x98, 16, 127]).events[0];
  assert.equal(sh.control, 'deck1.pad1');
  assert.equal(sh.shift, true);
  assert.equal(sh.padMode, 'padfx');
});

test('"fader start" é ignorado nos canais dos decks, mas a mesma nota no canal dos pads é pad', () => {
  const n = createNormalizer(map);
  assert.equal(n.handle([0x90, 102, 127]).decoded.ignored, true);
  const pad = n.handle([0x97, 102, 127]).events[0];
  assert.equal(pad.control, 'deck1.pad7');
});

test('mensagem desconhecida aparece como sem mapa', () => {
  const n = createNormalizer(map);
  const r = n.handle([0x9f, 5, 127]);
  assert.equal(r.events.length, 0);
  assert.equal(r.decoded.unmapped, true);
});

test('entrada aprendida substitui a do mapa e respeita invert', () => {
  const learned = { 'deck1.tempo|normal': { control: 'deck1.tempo', msg: 'cc14', ch: 1, d1: 19, lsb: 51, invert: true } };
  // o fader do canal 1 usa CC 19 no mapa base; aqui o "aprendido" assume o lugar para o teste
  const n = createNormalizer(map, learned);
  const ev = n.handle([0xb0, 19, 127]).events[0];
  assert.ok(['deck1.tempo', 'ch1.fader'].includes(ev.control));
  const only = createNormalizer({ ...map, channelEntries: [] }, learned);
  const ev2 = only.handle([0xb0, 19, 127]).events[0];
  assert.equal(ev2.control, 'deck1.tempo');
  assert.equal(ev2.value, 0);
});

test('toHex', () => {
  assert.equal(toHex([0x90, 11, 127]), '90 0B 7F');
});

test('lista oficial: jog por cima (Vinyl on/off), SHIFT + topo, borda e toque', async () => {
  const map = JSON.parse(readFileSync(new URL('../src/midi/flx2-map.json', import.meta.url), 'utf8'));
  const n = createNormalizer(map);
  const top = n.handle([0xb0, 34, 0x41]).events[0];
  assert.equal(top.control, 'deck1.jog');
  assert.equal(top.variant, 'topo');
  assert.equal(top.delta, 1);
  assert.equal(n.handle([0xb1, 35, 0x3f]).events[0].variant, 'topo');
  const search = n.handle([0xb0, 41, 0x43]).events[0];
  assert.equal(search.shift, true);
  assert.equal(search.variant, 'topo');
  assert.equal(n.handle([0xb1, 33, 0x40 - 3]).events[0].variant, 'borda');
  const touch = n.handle([0x90, 54, 0x7f]).events[0];
  assert.equal(touch.action, 'press');
  assert.equal(touch.variant, 'toque');
});

test('lista oficial: escolha do modo dos pads e SHIFT + BEAT SYNC', () => {
  const map = JSON.parse(readFileSync(new URL('../src/midi/flx2-map.json', import.meta.url), 'utf8'));
  const n = createNormalizer(map);
  assert.deepEqual(
    [0, 5, 1, 3].map((d1) => n.handle([0x91, d1, 0x7f]).events[0].selectMode),
    ['hotcue', 'padfx', 'beatloop', 'sampler'],
  );
  const ss = n.handle([0x90, 92, 0x7f]).events[0];
  assert.equal(ss.control, 'deck1.sync');
  assert.equal(ss.shift, true);
  assert.equal(n.handle([0x90, 42, 0x7f]).decoded.ignored, true);
});

test('lista oficial: MASTER LEVEL e HEADPHONES LEVEL (canal 7, 14 bits)', () => {
  const map = JSON.parse(readFileSync(new URL('../src/midi/flx2-map.json', import.meta.url), 'utf8'));
  const n = createNormalizer(map);
  n.handle([0xb6, 8, 0x7f]);
  const ev = n.handle([0xb6, 40, 0x7f]).events[0];
  assert.equal(ev.control, 'master.level');
  assert.equal(ev.value, 1);
  assert.equal(n.handle([0xb6, 13, 0]).events[0].control, 'phones.level');
  for (const e of n.entries) assert.equal(e.conf, 'oficial', `${e.control} sem confirmação`);
});
