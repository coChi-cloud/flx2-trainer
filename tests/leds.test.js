import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ledMessage, trackLoadMessage, createLedMirror, PAD_BASE } from '../src/midi/leds.js';

const map = JSON.parse(readFileSync(new URL('../src/midi/flx2-map.json', import.meta.url), 'utf8'));

test('LEDs: mensagens iguais às da lista oficial (as mesmas notas da entrada)', () => {
  assert.deepEqual(ledMessage('deck1.play', true), [0x90, 11, 0x7f]);
  assert.deepEqual(ledMessage('deck2.cue', false), [0x91, 12, 0]);
  assert.deepEqual(ledMessage('deck1.sync', true), [0x90, 88, 0x7f]);
  assert.deepEqual(ledMessage('ch2.cue', true), [0x91, 84, 0x7f]);
  assert.deepEqual(ledMessage('master.cue', true), [0x96, 99, 0x7f]);
  assert.deepEqual(ledMessage('smartfader', true), [0x96, 1, 0x7f]);
  assert.deepEqual(ledMessage('deck1.pad1', true), [0x97, 0, 0x7f]);
  assert.deepEqual(ledMessage('deck2.pad8', true, { padMode: 'beatloop' }), [0x99, 103, 0x7f]);
  assert.deepEqual(trackLoadMessage(2), [0x9f, 1, 0x7f]);
  assert.equal(ledMessage('ch1.low', true), null);
  // confere com o mapa
  assert.equal(map.midiOut.deckNotes.play, 11);
  assert.equal(map.midiOut.global['master.cue'], 99);
  for (const m of map.padModes) assert.equal(PAD_BASE[m.id], m.base);
});

test('espelho de LEDs só manda o que mudou', () => {
  const out = [];
  const mirror = createLedMirror((b) => (out.push(b), true));
  mirror.set('deck1.play', true);
  mirror.set('deck1.play', true);
  mirror.set('deck1.play', false);
  assert.equal(out.length, 2);
  mirror.setEnabled(false);
  mirror.set('deck1.cue', true);
  assert.equal(out.length, 2);
});
