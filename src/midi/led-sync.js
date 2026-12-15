// Liga o estado do app aos LEDs da FLX2 real (quando conectada e com a opção ligada em Ajustes).
import { bus } from '../events.js';
import * as midi from './connection.js';
import { createLedMirror, trackLoadMessage, vinylModeMessages } from './leds.js';
import { padModeByDeck } from '../input.js';
import { engine } from '../audio/engine.js';
import { getSettings } from '../storage.js';
import { LOOP_SIZES_ALL } from './pad-sizes.js';

const mirror = createLedMirror((b) => midi.send(b));
const override = new Map(); // id -> bool (destaques dos treinos e LEDs pedidos pela FLX2 virtual)
let suspended = false;

function enabled() {
  return !suspended && getSettings().ledsOn !== false && midi.getStatus().state === 'connected';
}

function baseState(id) {
  const m = /^deck([12])\.(\w+)$/.exec(id);
  if (!m || !engine.ready) return false;
  const d = engine.deck(Number(m[1]));
  if (!d) return false;
  const part = m[2];
  if (part === 'play') return d.playing;
  if (part === 'cue') return !!d.buffer && !d.playing;
  if (part === 'sync') return !!d.syncOn;
  const p = /^pad([1-8])$/.exec(part);
  if (p) {
    const i = Number(p[1]) - 1;
    const mode = padModeByDeck[Number(m[1])];
    if (mode === 'hotcue') return d.hotcues?.[i] !== null && d.hotcues?.[i] !== undefined;
    if (mode === 'beatloop') return !!d.loop && !d.loop.roll && d.loop.beats === LOOP_SIZES_ALL[i];
    if (mode === 'padfx') return d.padFx?.active.has(i + 1) || false;
    if (mode === 'sampler') return engine.sampler?.isPlaying((Number(m[1]) - 1) * 8 + i + 1) || false;
  }
  return false;
}

function apply(id) {
  if (!enabled()) return;
  const deck = /^deck([12])/.exec(id)?.[1];
  const on = override.has(id) ? override.get(id) : baseState(id);
  mirror.set(id, on, { padMode: deck ? padModeByDeck[Number(deck)] : undefined });
}

const DECK_IDS = (n) => ['play', 'cue', 'sync', ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `pad${i}`)].map((p) => `deck${n}.${p}`);
const ALL_IDS = [...DECK_IDS(1), ...DECK_IDS(2), 'ch1.cue', 'ch2.cue', 'master.cue', 'smartfader'];

export function refreshAll() {
  for (const id of ALL_IDS) apply(id);
}

/** Pedidos de LED vindos da FLX2 virtual (treinos e destaques). */
export function setOverride(id, on) {
  if (on === null) override.delete(id);
  else override.set(id, on);
  apply(id);
}

/** O Modo Coach desliga os LEDs: quem cuida deles é o rekordbox. */
export function suspendLeds(v) {
  suspended = v;
}

/** Manda à FLX2 o modo Vinyl escolhido em Ajustes (não é LED: vale mesmo com os LEDs desligados). */
export function sendVinylMode() {
  if (suspended || midi.getStatus().state !== 'connected') return;
  for (const m of vinylModeMessages(getSettings().vinylMode !== false)) midi.send(m);
}

export function initLedSync() {
  bus.on('midi-status', (st) => {
    if (st.state === 'connected') {
      mirror.reset();
      setTimeout(() => {
        sendVinylMode();
        refreshAll();
      }, 300);
    }
  });
  bus.on('padmode', () => {
    mirror.reset();
    refreshAll();
  });
  engine.subscribe?.((d) => {
    for (const id of DECK_IDS(d.n)) apply(id);
  });
  bus.on('deck-loaded', (n) => enabled() && midi.send(trackLoadMessage(n)));
  bus.on('sampler', ({ slot }) => apply(`deck${slot <= 8 ? 1 : 2}.pad${((slot - 1) % 8) + 1}`));
}
