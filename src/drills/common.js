// Utilitários compartilhados pelos treinos.
import { h, clear } from '../ui/dom.js';
import { bus, controlState } from '../events.js';
import { getControl } from '../controls.js';
import { getMode, emitVirtual } from '../input.js';
import { virtual } from '../ui/flx2-virtual.js';

export function valueOf(id) {
  const v = controlState.get(id);
  return typeof v === 'number' ? v : getControl(id)?.def ?? 0.5;
}

function isOk(t) {
  const v = valueOf(t.control);
  if (t.op === '>=') return v >= t.value;
  if (t.op === '<=') return v <= t.value;
  return Math.abs(v - t.value) <= (t.tol ?? 0.05);
}

/**
 * Garante a posição inicial de alguns controles antes de um treino.
 * - Modo simulado: ajusta a FLX2 virtual sozinho e resolve na hora.
 * - Com a FLX2 real: mostra a lista e só libera quando tudo estiver no lugar (ou o usuário pular).
 * @param {HTMLElement} box onde mostrar a lista
 * @param {{control:string, value:number, op?:'>='|'<=', tol?:number, label:string}[]} targets
 * @returns {Promise<boolean>} true = pode começar; false = cancelado
 */
export function preparePositions(box, targets) {
  if (getMode() === 'simulado') {
    for (const t of targets) if (!isOk(t)) emitVirtual({ control: t.control, action: 'change', value: t.value });
    return Promise.resolve(true);
  }
  if (targets.every(isOk)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const list = h('ul', { class: 'poslist' });
    const go = h('button', { class: 'primary', disabled: true }, 'Começar');
    const finish = (ok) => {
      off();
      virtual.clearHighlight();
      clear(box);
      resolve(ok);
    };
    go.onclick = () => finish(true);
    const render = () => {
      clear(list).append(targets.map((t) => h('li', { class: isOk(t) ? 'ok' : '' }, `${isOk(t) ? '✓' : '○'} ${t.label}`)));
      const ready = targets.every(isOk);
      go.disabled = !ready;
      virtual.highlight(targets.filter((t) => !isOk(t)).map((t) => t.control));
    };
    const off = bus.on('control', render);
    clear(box).append(
      h(
        'div',
        { class: 'card' },
        h('strong', {}, 'Antes de começar, posicione na FLX2:'),
        list,
        h('div', { class: 'row' }, go, h('button', { class: 'ghost', onclick: () => finish(true) }, 'Começar mesmo assim'), h('button', { class: 'ghost', onclick: () => finish(false) }, 'Cancelar')),
      ),
    );
    render();
  });
}

// Tempo da mixagem a partir do relógio de áudio (não depende do loop da faixa)
export function beatClock(ctx, bpm, startTime) {
  return () => ((ctx.currentTime - startTime) * bpm) / 60;
}

export function fmtBeat(b) {
  return Math.max(0, Math.floor(b));
}
