// Teclado por posição: lado esquerdo = deck 1, lado direito = deck 2.
// Usa event.code (posição física da tecla), então funciona igual em teclado ABNT2 e US.
import { controlState } from '../events.js';
import { getControl } from '../controls.js';
import { emitVirtual } from '../input.js';

// tipo: 'press' (botão/pad), 'cont' (contínuo: dir = +1/-1 por segundo * rate), 'jog' (delta contínuo)
export const DEFAULT_KEYMAP = {
  // Deck 1 — pads (duas fileiras de 4)
  Digit1: { control: 'deck1.pad1', type: 'press' },
  Digit2: { control: 'deck1.pad2', type: 'press' },
  Digit3: { control: 'deck1.pad3', type: 'press' },
  Digit4: { control: 'deck1.pad4', type: 'press' },
  KeyQ: { control: 'deck1.pad5', type: 'press' },
  KeyW: { control: 'deck1.pad6', type: 'press' },
  KeyE: { control: 'deck1.pad7', type: 'press' },
  KeyR: { control: 'deck1.pad8', type: 'press' },
  ShiftLeft: { control: 'deck1.shift', type: 'press' },
  KeyZ: { control: 'deck1.cue', type: 'press' },
  KeyX: { control: 'deck1.play', type: 'press' },
  KeyC: { control: 'deck1.sync', type: 'press' },
  KeyA: { control: 'deck1.jog', type: 'jog', dir: -1 },
  KeyS: { control: 'deck1.jog', type: 'jog', dir: 1 },
  KeyD: { control: 'deck1.tempo', type: 'tempo', dir: -1 }, // mais lento
  KeyF: { control: 'deck1.tempo', type: 'tempo', dir: 1 }, // mais rápido
  KeyG: { control: 'ch1.fader', type: 'cont', dir: 1, rate: 1.2 },
  KeyB: { control: 'ch1.fader', type: 'cont', dir: -1, rate: 1.2 },
  Digit6: { control: 'ch1.low', type: 'cont', dir: 1, rate: 0.9 },
  Digit5: { control: 'ch1.low', type: 'cont', dir: -1, rate: 0.9 },
  // Mixer
  ArrowLeft: { control: 'crossfader', type: 'cont', dir: -1, rate: 1.2 },
  ArrowRight: { control: 'crossfader', type: 'cont', dir: 1, rate: 1.2 },
  // Deck 2 — pads
  Digit7: { control: 'deck2.pad1', type: 'press' },
  Digit8: { control: 'deck2.pad2', type: 'press' },
  Digit9: { control: 'deck2.pad3', type: 'press' },
  Digit0: { control: 'deck2.pad4', type: 'press' },
  KeyU: { control: 'deck2.pad5', type: 'press' },
  KeyI: { control: 'deck2.pad6', type: 'press' },
  KeyO: { control: 'deck2.pad7', type: 'press' },
  KeyP: { control: 'deck2.pad8', type: 'press' },
  ShiftRight: { control: 'deck2.shift', type: 'press' },
  KeyM: { control: 'deck2.cue', type: 'press' },
  Comma: { control: 'deck2.play', type: 'press' },
  Period: { control: 'deck2.sync', type: 'press' },
  KeyJ: { control: 'deck2.jog', type: 'jog', dir: -1 },
  KeyK: { control: 'deck2.jog', type: 'jog', dir: 1 },
  KeyL: { control: 'deck2.tempo', type: 'tempo', dir: -1 },
  Semicolon: { control: 'deck2.tempo', type: 'tempo', dir: 1 },
  KeyH: { control: 'ch2.fader', type: 'cont', dir: 1, rate: 1.2 },
  KeyN: { control: 'ch2.fader', type: 'cont', dir: -1, rate: 1.2 },
  Equal: { control: 'ch2.low', type: 'cont', dir: 1, rate: 0.9 },
  Minus: { control: 'ch2.low', type: 'cont', dir: -1, rate: 0.9 },
};

const LABELS = {
  Comma: ',',
  Period: '.',
  Semicolon: 'Ç',
  Minus: '-',
  Equal: '=',
  ShiftLeft: '⇧E',
  ShiftRight: '⇧D',
  ArrowLeft: '←',
  ArrowRight: '→',
};

export function keyLabel(code) {
  if (LABELS[code]) return LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export function keyHintFor(controlId) {
  const codes = Object.entries(DEFAULT_KEYMAP)
    .filter(([, a]) => a.control === controlId)
    .map(([code]) => keyLabel(code));
  return codes.join('/');
}

const held = new Map(); // code -> action
let rafId = null;
let lastT = 0;

function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}

/**
 * @param {import('./flx2-virtual.js').Flx2Virtual} virtual
 * @param {{ tempoDownIsFaster: () => boolean, enabled: () => boolean }} opts
 */
export function initKeyboard(virtual, opts) {
  window.addEventListener('keydown', (e) => {
    if (isTyping(e) || !opts.enabled() || e.ctrlKey || e.metaKey || e.altKey) return;
    const action = DEFAULT_KEYMAP[e.code];
    if (!action) return;
    e.preventDefault();
    if (e.repeat || held.has(e.code)) return;
    held.set(e.code, action);
    const c = getControl(action.control);
    if (action.type === 'press') virtual.press(c, e.timeStamp);
    loop();
  });
  window.addEventListener('keyup', (e) => {
    const action = held.get(e.code);
    if (!action) return;
    held.delete(e.code);
    const c = getControl(action.control);
    if (action.type === 'press') virtual.release(c, e.timeStamp);
  });
  window.addEventListener('blur', () => {
    for (const [code, action] of held) {
      if (action.type === 'press') virtual.release(getControl(action.control), performance.now());
      held.delete(code);
    }
  });

  function loop() {
    if (rafId) return;
    lastT = performance.now();
    const step = (now) => {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      let active = false;
      for (const action of held.values()) {
        const c = getControl(action.control);
        if (action.type === 'jog') {
          active = true;
          emitVirtual({ control: c.id, action: 'delta', delta: action.dir * 60 * dt, source: 'keyboard', t: now });
        } else if (action.type === 'cont' || action.type === 'tempo') {
          active = true;
          const cur = typeof controlState.get(c.id) === 'number' ? controlState.get(c.id) : c.def ?? 0.5;
          let dir = action.dir;
          // tempo: "mais rápido" = descer o slider no padrão Pioneer (valor maior = mais embaixo)
          if (action.type === 'tempo') dir = opts.tempoDownIsFaster() ? action.dir : -action.dir;
          const rate = action.type === 'tempo' ? 0.12 : action.rate;
          const v = Math.min(1, Math.max(0, cur + dir * rate * dt));
          if (v !== cur) virtual.change(c, v, now);
        }
      }
      if (active) rafId = requestAnimationFrame(step);
      else rafId = null;
    };
    rafId = requestAnimationFrame(step);
  }
}
