import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inferEntry, overrideKey } from '../src/midi/learn.js';

test('botão: primeira nota com velocidade > 0', () => {
  const e = inferEntry([[0x90, 11, 127], [0x90, 11, 0]], 'deck1.play', 'button');
  assert.deepEqual(e, { control: 'deck1.play', msg: 'note', ch: 1, d1: 11 });
});

test('fader de 14 bits detectado pelo par MSB/LSB', () => {
  const msgs = [];
  for (let v = 0; v < 127; v += 9) msgs.push([0xb0, 19, v], [0xb0, 51, (v * 3) % 128]);
  assert.deepEqual(inferEntry(msgs, 'ch1.fader', 'fader'), { control: 'ch1.fader', msg: 'cc14', ch: 1, d1: 19, lsb: 51 });
});

test('jog vira relativo', () => {
  const e = inferEntry([[0xb1, 34, 0x41], [0xb1, 34, 0x42], [0xb1, 34, 0x3f]], 'deck2.jog', 'jog');
  assert.equal(e.msg, 'rel');
  assert.equal(e.ch, 2);
});

test('CC de 7 bits sem par', () => {
  const e = inferEntry([[0xb6, 5, 10], [0xb6, 5, 90], [0xb6, 5, 127]], 'ch1.cfx', 'knob');
  assert.deepEqual(e, { control: 'ch1.cfx', msg: 'cc', ch: 7, d1: 5 });
});

test('sem mensagens úteis = null', () => {
  assert.equal(inferEntry([], 'deck1.play', 'button'), null);
  assert.equal(inferEntry([[0xf8]], 'deck1.play', 'button'), null);
});

test('chave do override separa SHIFT', () => {
  assert.equal(overrideKey({ control: 'deck1.play' }), 'deck1.play|normal');
  assert.equal(overrideKey({ control: 'deck1.play', shift: true }), 'deck1.play|shift');
});
