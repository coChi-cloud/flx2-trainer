// Barramento de eventos internos + estado atual de cada controle.
// Treinos e UI escutam só estes eventos, nunca bytes MIDI.
//
// Evento de controle:
// { control: 'deck1.play', action: 'press' | 'release' | 'change' | 'delta',
//   value?: number (0..1), delta?: number, shift?: boolean,
//   source: 'midi' | 'virtual' | 'keyboard' | 'app', t: performance.now(), mode?: string, raw?: number[] }

export class Bus {
  constructor() {
    this.handlers = new Map();
  }
  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.off(type, fn);
  }
  off(type, fn) {
    this.handlers.get(type)?.delete(fn);
  }
  emit(type, payload) {
    for (const fn of [...(this.handlers.get(type) || [])]) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[bus] erro no handler de "${type}"`, err);
      }
    }
  }
}

export const bus = new Bus();

// Estado dos controles (valor contínuo 0..1 ou botão pressionado).
export const controlState = new Map();

export function emitControl(ev) {
  const event = { t: performance.now(), ...ev };
  if (event.action === 'change') controlState.set(event.control, event.value);
  if (event.action === 'press') controlState.set(event.control, true);
  if (event.action === 'release') controlState.set(event.control, false);
  bus.emit('control', event);
}

export function isPressed(id) {
  return controlState.get(id) === true;
}
