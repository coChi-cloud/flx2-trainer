// Liga os controles (FLX2 real ou virtual) ao motor de áudio.
// Cada tela de prática ativa o roteamento e pode bloquear controles que ela mesma usa.
import { bus, controlState } from '../events.js';
import { getControl } from '../controls.js';
import { engine } from './engine.js';
import { slotFor } from './sampler.js';
import { getSettings } from '../storage.js';
import { padModeByDeck } from '../input.js';
import { toast } from '../ui/dom.js';

let enabled = false;
let blocked = []; // prefixos bloqueados, ex.: ['deck1.pad', 'deck2.sync']
let onSyncPress = null;

export function enableRouting({ block = [], onSync = null } = {}) {
  enabled = true;
  blocked = block;
  onSyncPress = onSync;
  applyCurrentState();
}

export function disableRouting() {
  enabled = false;
  blocked = [];
  onSyncPress = null;
}

// Na FLX2 real, girar o jog por cima com a música tocando faz scratch (modo Vinyl, padrão do
// rekordbox). O app não simula o scratch: trata como empurrão, mas avisa uma vez por sessão.
let topHinted = false;
function topHint() {
  if (topHinted) return;
  topHinted = true;
  toast('Dica: na FLX2 real, girar o jog por cima com a música tocando faz scratch. Para acertar a fase, gire pela borda.', 'info');
}

// MASTER LEVEL (lateral) vale sempre, mesmo nos treinos que bloqueiam o mixer.
bus.on('control', (ev) => {
  if (ev.control === 'master.level' && ev.action === 'change' && engine.ready) engine.setMasterLevel(ev.value);
});

function isBlocked(id) {
  return blocked.some((p) => id.startsWith(p));
}

function valueOf(id) {
  const v = controlState.get(id);
  if (typeof v === 'number') return v;
  return getControl(id)?.def ?? 0.5;
}

// Aplica a posição atual dos controles (útil ao entrar numa tela com a FLX2 já mexida)
export function applyCurrentState() {
  if (!engine.ready) return;
  const s = getSettings();
  for (const n of [1, 2]) {
    const d = engine.deck(n);
    for (const band of ['hi', 'mid', 'low']) if (!isBlocked(`ch${n}.${band}`)) d.setEq(band, valueOf(`ch${n}.${band}`));
    if (!isBlocked(`ch${n}.cfx`)) d.setFilter(valueOf(`ch${n}.cfx`));
    if (!isBlocked(`ch${n}.fader`)) d.setFader(valueOf(`ch${n}.fader`));
    if (!isBlocked(`deck${n}.tempo`) && d.loaded)
      d.setTempoValue(valueOf(`deck${n}.tempo`), { range: s.tempoRange, downIsFaster: s.tempoDownIsFaster });
  }
  if (!isBlocked('crossfader')) engine.setCrossfader(valueOf('crossfader'), s.crossfaderCurve);
  engine.setMasterLevel(valueOf('master.level'));
}

bus.on('control', (ev) => {
  if (!enabled || !engine.ready || isBlocked(ev.control)) return;
  const s = getSettings();
  const m = ev.control.match(/^(deck|ch)(\d)\.(.+)$/);
  if (ev.control === 'crossfader' && ev.action === 'change') {
    engine.setCrossfader(ev.value, s.crossfaderCurve);
    return;
  }
  if (!m) return;
  const [, kind, nStr, part] = m;
  const n = Number(nStr);
  const d = engine.deck(n);
  if (kind === 'ch') {
    if (ev.action !== 'change') return;
    if (part === 'hi' || part === 'mid' || part === 'low') d.setEq(part, ev.value);
    else if (part === 'cfx') d.setFilter(ev.value);
    else if (part === 'fader') d.setFader(ev.value);
    return;
  }
  // deck
  if (part === 'play' && ev.action === 'press' && !ev.shift) d.togglePlay();
  else if (part === 'cue' && ev.action === 'press' && !ev.shift) d.cuePress();
  else if (part === 'cue' && ev.action === 'release') d.cueRelease();
  else if (part === 'tempo' && ev.action === 'change') d.setTempoValue(ev.value, { range: s.tempoRange, downIsFaster: s.tempoDownIsFaster });
  else if (part === 'jog' && ev.action === 'delta') {
    if (ev.variant === 'topo' && ev.shift) d.search(ev.delta);
    else {
      if (ev.variant === 'topo' && d.playing) topHint();
      d.jog(ev.delta);
    }
  }
  else if (part === 'sync' && ev.action === 'press' && !ev.shift) {
    if (onSyncPress) onSyncPress(n);
    else if (d.syncOn) {
      d.syncOn = false;
      engine.onDeckChange(d);
    } else d.syncTo(engine.deck(n === 1 ? 2 : 1));
  } else if (part.startsWith('pad') && (ev.action === 'press' || ev.action === 'release')) {
    const i = Number(part.slice(3)) - 1;
    const mode = ev.padMode || padModeByDeck[n];
    if (mode === 'padfx') {
      if (ev.action === 'press') d.padFx.press(i);
      else d.padFx.release(i);
      return;
    }
    if (ev.action !== 'press') return;
    if (mode === 'hotcue') d.hotcue(i, { shift: ev.shift });
    else if (mode === 'beatloop') d.beatLoop(i);
    else if (mode === 'sampler') {
      // deck 1 = slots 1–8, deck 2 = slots 9–16 (manual); SHIFT + pad para o som
      const slot = slotFor(n, i + 1);
      if (ev.shift) engine.sampler?.stop(slot);
      else engine.sampler?.play(slot);
    }
  }
});
