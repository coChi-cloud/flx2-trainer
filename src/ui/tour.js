// Tour guiado: destaca cada controle na FLX2 virtual e explica a função dele.
// Funciona nos dois modos: se você mexer no controle destacado (real ou virtual), ele confirma.
import { h, clear } from './dom.js';
import { CONTROLS } from '../controls.js';
import { virtual } from './flx2-virtual.js';
import { bus } from '../events.js';

const ORDER = [
  'deck1.jog',
  'deck1.tempo',
  'deck1.play',
  'deck1.cue',
  'deck1.sync',
  'deck1.shift',
  'deck1.pad1',
  'master.cue',
  'ch1.hi',
  'ch1.mid',
  'ch1.low',
  'ch1.cfx',
  'ch1.cue',
  'ch1.fader',
  'smartfader',
  'crossfader',
  'master.level',
  'phones.level',
];

export function createTour(container, { onFinish } = {}) {
  let i = -1;
  let touched = false;
  const steps = ORDER.map((id) => CONTROLS.find((c) => c.id === id));
  const box = h('div', { class: 'card' });
  container.append(box);
  const off = bus.on('control', (ev) => {
    if (i < 0 || i >= steps.length) return;
    const c = steps[i];
    const same = ev.control === c.id || (c.kind === 'pad' && /deck1\.pad\d/.test(ev.control));
    if (same && !touched) {
      touched = true;
      virtual.flash(ev.control, 'ok');
      renderStep();
    }
  });

  function renderStep() {
    clear(box);
    if (i < 0) {
      box.append(
        h('h3', {}, 'Tour da FLX2'),
        h('p', {}, 'Vamos passar por cada controle do deck 1 e do mixer. O deck 2 é o espelho do deck 1. Em cada passo, encontre o controle destacado e mexa nele.'),
        h('button', { class: 'primary', onclick: () => go(0) }, 'Começar o tour'),
      );
      return;
    }
    if (i >= steps.length) {
      virtual.clearHighlight();
      box.append(
        h('h3', {}, 'Tour concluído'),
        h('p', {}, 'Agora treine em "Onde fica?" até achar cada controle sem pensar.'),
        h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/treinos/onde-fica' }, 'Ir para "Onde fica?"'), h('button', { class: 'ghost', onclick: () => go(0) }, 'Refazer')),
      );
      onFinish?.();
      return;
    }
    const c = steps[i];
    virtual.highlight(c.id, { kind: 'tour' });
    box.append(
      h('p', { class: 'muted small' }, `Controle ${i + 1} de ${steps.length}`),
      h('h3', {}, c.kind === 'pad' ? 'Performance pads (8 por deck)' : c.nome),
      h('p', {}, c.funcao),
      h('p', { class: touched ? '' : 'muted' }, touched ? '✓ Achou! ' : 'Mexa nele na FLX2 (real ou virtual) para confirmar.'),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'ghost', disabled: i === 0, onclick: () => go(i - 1) }, '← Anterior'),
        h('button', { class: touched ? 'primary' : '', onclick: () => go(i + 1) }, i === steps.length - 1 ? 'Concluir' : 'Próximo →'),
      ),
    );
  }

  function go(n) {
    i = n;
    touched = false;
    if (n === 0) bus.emit('dock', { collapsed: false });
    renderStep();
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  renderStep();
  return () => {
    off();
    virtual.clearHighlight();
  };
}
