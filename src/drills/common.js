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

// ---------- suas faixas nos treinos ----------

/** Seletor "Faixas geradas pelo app" / "Minhas faixas". */
export function sourceSelect(value, onChange, { disabled = false, label = 'Minhas faixas (grade conferida)' } = {}) {
  return h(
    'select',
    { disabled, onchange: (e) => onChange(e.target.value), 'aria-label': 'Faixas' },
    h('option', { value: 'geradas', selected: value === 'geradas' }, 'Faixas geradas pelo app'),
    h('option', { value: 'minhas', selected: value === 'minhas' }, label),
  );
}

/**
 * Escolhe duas faixas suas (de preferência diferentes e com BPM parecido).
 * @param {{needGrid?:boolean, maxBpmDiff?:number}} o needGrid = só faixas com a grade conferida
 * @returns {Promise<{tA:object, tB:object}|{error:string}>}
 */
export async function pickOwnPair({ needGrid = true, maxBpmDiff = 0.05 } = {}) {
  const { listTracks } = await import('../library/tracks.js');
  const all = (await listTracks().catch(() => [])).filter((t) => t.hasFile && (!needGrid || (t.gridChecked && t.bpm)));
  if (!all.length) {
    return {
      error: needGrid
        ? 'Nenhuma faixa sua com a grade conferida. Abra a Biblioteca, arraste músicas e confira a grade de pelo menos uma.'
        : 'Nenhuma faixa sua na Biblioteca (com o arquivo guardado). Abra a Biblioteca e arraste algumas músicas.',
    };
  }
  const tA = all[Math.floor(Math.random() * all.length)];
  const others = all.filter((t) => t.id !== tA.id);
  const near = needGrid ? others.filter((t) => Math.abs(t.bpm / tA.bpm - 1) < maxBpmDiff) : others;
  const pool = near.length ? near : others.length && !needGrid ? others : [];
  const tB = pool.length ? pool[Math.floor(Math.random() * pool.length)] : tA;
  return { tA, tB };
}

/**
 * Posição (s) de um "1" da faixa a uns 32 tempos do começo da grade, deixando `needSec` segundos
 * de música depois dela (se a faixa for curta, começa mais cedo). Volta o número do compasso também.
 */
export function ownStart(meta, duration, needSec, bar = null) {
  const beat = 60 / meta.bpm;
  const first = meta.firstBeatSec || 0;
  const lastBar = Math.floor((duration - needSec - first) / (4 * beat));
  const b = Math.max(0, Math.min(bar ?? 8, lastBar));
  return { bar: b, pos: first + b * 4 * beat };
}
