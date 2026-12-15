import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scratch } from '../src/audio/scratch.js';

// contexto de áudio de mentira: registra os grãos tocados
function fakeDeck({ playing = true, pos = 10 } = {}) {
  const grains = [];
  const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const ctx = {
    currentTime: 0,
    createBufferSource() {
      const src = { playbackRate: param(), connect: (g) => g, start: (t, off, dur) => grains.push({ buffer: src.buffer, rate: src.playbackRate.value, off, dur }), stop() {} };
      return src;
    },
    createGain() {
      return { gain: param(), connect: (x) => x };
    },
    createBuffer(chs, n, sr) {
      const data = Array.from({ length: chs }, () => new Float32Array(n));
      return { numberOfChannels: chs, length: n, sampleRate: sr, duration: n / sr, getChannelData: (c) => data[c] };
    },
  };
  const sr = 1000;
  const raw = new Float32Array(60 * sr).map((_, i) => i); // amostra = índice, para conferir a inversão
  const buffer = { numberOfChannels: 1, length: raw.length, sampleRate: sr, duration: 60, getChannelData: () => raw };
  const deck = {
    ctx,
    buffer,
    duration: 60,
    playing,
    anchorPos: pos,
    input: {},
    played: 0,
    engine: { onDeckChange() {} },
    position: () => deck.anchorPos,
    stopSource() {},
    play() {
      deck.playing = true;
      deck.played++;
    },
  };
  return { deck, grains };
}

test('segurar o prato para a música e soltar volta a tocar de onde ele está', () => {
  const { deck } = fakeDeck();
  const s = new Scratch(deck);
  s.start();
  clearInterval(s.timer);
  assert.equal(s.active, true);
  assert.equal(deck.playing, false);
  s.move(-0.5);
  s.move(0.2);
  s.end();
  assert.equal(s.active, false);
  assert.ok(Math.abs(deck.anchorPos - 9.7) < 1e-9);
  assert.equal(deck.played, 1);
});

test('com a música parada, o scratch só move o ponto e não dá play', () => {
  const { deck } = fakeDeck({ playing: false, pos: 5 });
  const s = new Scratch(deck);
  s.start();
  clearInterval(s.timer);
  s.move(1);
  s.end();
  assert.equal(deck.played, 0);
  assert.equal(deck.anchorPos, 6);
});

test('para a frente toca o buffer da faixa; para trás, uma janela invertida', () => {
  const { deck, grains } = fakeDeck();
  const s = new Scratch(deck);
  s.start();
  clearInterval(s.timer);
  s.move(0.05);
  s.step();
  assert.equal(grains.length, 1);
  assert.equal(grains[0].buffer, deck.buffer);
  assert.ok(Math.abs(grains[0].off - 10) < 1e-9);
  assert.ok(grains[0].rate > 1.9 && grains[0].rate < 2.1); // 50 ms de música em 25 ms = 2x
  s.move(-0.1);
  s.step();
  const g = grains[1];
  assert.notEqual(g.buffer, deck.buffer);
  // na janela invertida, a amostra no offset é a da posição atual da faixa
  const i = Math.round(g.off * 1000);
  const data = g.buffer.getChannelData(0);
  assert.ok(Math.abs(data[i] - 10050) <= 1);
  assert.ok(data[i + 10] < data[i]); // andando na janela, a faixa volta
  s.end();
});

test('o prato não passa do começo da faixa e não toca grão parado', () => {
  const { deck, grains } = fakeDeck({ pos: 0.1 });
  const s = new Scratch(deck);
  s.start();
  clearInterval(s.timer);
  s.move(-5);
  assert.equal(s.target, 0);
  for (let k = 0; k < 10; k++) s.step();
  const n = grains.length;
  s.step();
  assert.equal(grains.length, n);
  s.end();
  assert.equal(deck.anchorPos, 0);
});
