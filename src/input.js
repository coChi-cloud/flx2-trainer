// Gerente de entrada: junta as duas fontes (FLX2 via MIDI e FLX2 virtual/teclado),
// decide o modo (com controladora x simulado) e mantém o log do monitor MIDI.
import { bus, emitControl } from './events.js';
import { createNormalizer, toHex } from './midi/normalizer.js';
import * as midi from './midi/connection.js';
import { load, save, getSettings, setSetting } from './storage.js';

let baseMap = null;
let normalizer = null;
const log = [];
const LOG_MAX = 300;
let currentMode = 'simulado';
export const padModeByDeck = { 1: 'hotcue', 2: 'hotcue' };

export async function initInput() {
  const res = await fetch('./src/midi/flx2-map.json');
  baseMap = await res.json();
  rebuildNormalizer();

  midi.onRawMessage((data, timeStamp) => {
    const { events, decoded } = normalizer.handle(data);
    log.push({ t: timeStamp, hex: toHex(data), decoded });
    if (log.length > LOG_MAX) log.shift();
    bus.emit('midi-raw', { data, timeStamp, decoded });
    for (const ev of events) {
      const deckN = ev.control.startsWith('deck1') ? 1 : 2;
      // escolha do modo dos pads (SHIFT + BEAT SYNC, depois pads 1–4): a FLX2 manda uma nota no canal do deck
      if (ev.selectMode) {
        if (ev.action === 'press') {
          padModeByDeck[deckN] = ev.selectMode;
          bus.emit('padmode', { deck: deckN, mode: ev.selectMode, source: 'midi' });
        }
        continue;
      }
      if (ev.padMode && ev.action === 'press' && padModeByDeck[deckN] !== ev.padMode) {
        padModeByDeck[deckN] = ev.padMode;
        bus.emit('padmode', { deck: deckN, mode: ev.padMode, source: 'midi' });
      }
      emitControl({ ...ev, source: 'midi', t: timeStamp || performance.now() });
    }
  });

  bus.on('midi-status', () => updateMode('midi'));
  updateMode('init');
}

export function getBaseMap() {
  return baseMap;
}

export function rebuildNormalizer() {
  normalizer = createNormalizer(baseMap, load().midiMapOverrides);
  bus.emit('map-changed', normalizer.entries);
}

export function getEntries() {
  return normalizer?.entries || [];
}

export function saveOverride(key, entry) {
  load().midiMapOverrides[key] = entry;
  save();
  rebuildNormalizer();
}

export function clearOverrides() {
  load().midiMapOverrides = {};
  save();
  rebuildNormalizer();
}

export function exportEffectiveMap() {
  return JSON.stringify({ base: baseMap, aprendidos: load().midiMapOverrides }, null, 2);
}

export function getLog() {
  return log;
}

export function clearLog() {
  log.length = 0;
}

export function getMode() {
  return currentMode;
}

export function setForcedMode(mode) {
  setSetting('forcedMode', mode);
  updateMode('manual');
}

function updateMode(reason) {
  const forced = getSettings().forcedMode;
  const connected = midi.getStatus().state === 'connected';
  const next = forced || (connected ? 'controladora' : 'simulado');
  if (next !== currentMode) {
    const prev = currentMode;
    currentMode = next;
    bus.emit('mode', { mode: next, prev, reason, disconnected: prev === 'controladora' && !connected && !forced });
  } else if (reason === 'init') {
    bus.emit('mode', { mode: next, prev: null, reason });
  }
}

// Emite um evento vindo da FLX2 virtual ou do teclado.
export function emitVirtual(ev) {
  emitControl({ ...ev, source: ev.source || 'virtual' });
}
