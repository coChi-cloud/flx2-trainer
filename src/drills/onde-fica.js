// Treino "Onde fica?": decorar a posição de cada comando da FLX2.
import { h, clear, scoreClass, fmt } from '../ui/dom.js';
import { bus, controlState } from '../events.js';
import { CONTROLS, getControl } from '../controls.js';
import { virtual } from '../ui/flx2-virtual.js';
import { whereScore } from '../scoring/metrics.js';
import { addResult } from '../storage.js';
import { getMode } from '../input.js';

const LEVELS = {
  1: { nome: 'Nível 1 — rótulos visíveis e controle destacado', total: 12 },
  2: { nome: 'Nível 2 — rótulos escondidos', total: 12 },
  3: { nome: 'Nível 3 — combinações e sem olhar', total: 8 },
};

function verb(c) {
  if (c.kind === 'button' || c.kind === 'pad') return 'Aperte';
  if (c.kind === 'knob' || c.kind === 'jog') return 'Gire';
  return 'Mova';
}

function shuffle(arr, rnd = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Cada prompt é uma sequência de passos { control, shift }
function buildPrompts(level, total) {
  const singles = CONTROLS.filter((c) => !c.id.endsWith('.shift') && !(c.kind === 'pad' && c.pad > 1)).map((c) => {
    if (c.kind === 'pad') {
      const pad = 1 + Math.floor(Math.random() * 8);
      return { steps: [{ control: `deck${c.deck}.pad${pad}` }], text: `Aperte o pad ${pad} do deck ${c.deck}` };
    }
    return { steps: [{ control: c.id }], text: `${verb(c)} o ${c.nome}` };
  });
  if (level < 3) return shuffle(singles).slice(0, total);
  const combos = [];
  for (const d of [1, 2]) {
    combos.push({ steps: [{ control: `deck${d}.play`, shift: true }], text: `Segure o SHIFT do deck ${d} e aperte o PLAY/PAUSE do deck ${d}` });
    combos.push({ steps: [{ control: `deck${d}.cue`, shift: true }], text: `Segure o SHIFT do deck ${d} e aperte o CUE do deck ${d}` });
    const p = 1 + Math.floor(Math.random() * 8);
    combos.push({ steps: [{ control: `deck${d}.pad${p}`, shift: true }], text: `Segure o SHIFT do deck ${d} e aperte o pad ${p} do deck ${d}` });
    combos.push({ steps: [{ control: `deck${d}.cue` }, { control: `deck${d}.play` }], text: `Aperte o CUE e depois o PLAY/PAUSE do deck ${d}` });
    combos.push({ steps: [{ control: `ch${d}.low` }, { control: `ch${d}.fader` }], text: `Gire o LOW e depois mova o fader do canal ${d}` });
  }
  combos.push({ steps: [{ control: 'ch1.cue' }, { control: 'ch2.cue' }], text: 'Aperte o CUE de fone do canal 1 e depois o do canal 2' });
  return shuffle(combos).slice(0, total);
}

export function mount(root, ctx) {
  let level = 1;
  let prompts = [];
  let idx = 0;
  let step = 0;
  let shownAt = 0;
  let wrongThisPrompt = false;
  let results = [];
  let errors = 0;
  let running = false;
  let startVals = new Map();
  let moved = new Map();
  let wrongFlagged = new Set();

  const promptBox = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const info = h('div', { class: 'stats' });
  const controls = h('div', { class: 'row' });
  const resultBox = h('div');
  root.append(controls, promptBox, info, resultBox);

  function renderControls() {
    clear(controls).append(
      h(
        'select',
        { disabled: running, onchange: (e) => (level = Number(e.target.value)), 'aria-label': 'Nível' },
        Object.entries(LEVELS).map(([k, v]) => h('option', { value: k, selected: Number(k) === level }, v.nome)),
      ),
      running ? h('button', { onclick: skip }, 'Pular') : h('button', { class: 'primary', onclick: start }, 'Começar'),
      running ? h('button', { class: 'ghost', onclick: stop }, 'Parar') : null,
    );
  }

  function renderInfo() {
    const done = results.length;
    const hits = results.filter((r) => r.hit).length;
    clear(info).append(
      h('div', {}, h('div', { class: 'lbl' }, 'Progresso'), h('div', { class: 'val' }, `${Math.min(done + (running ? 1 : 0), prompts.length)}/${prompts.length || LEVELS[level].total}`)),
      h('div', {}, h('div', { class: 'lbl' }, 'Acertos de primeira'), h('div', { class: 'val' }, String(hits))),
      h('div', {}, h('div', { class: 'lbl' }, 'Erros'), h('div', { class: 'val' }, String(errors))),
    );
  }

  function start() {
    prompts = buildPrompts(level, LEVELS[level].total);
    idx = 0;
    results = [];
    errors = 0;
    running = true;
    clear(resultBox);
    virtual.setLabels(level === 1);
    virtual.setBlackout(level === 3 && getMode() === 'controladora');
    renderControls();
    showPrompt();
  }

  function stop() {
    running = false;
    virtual.clearHighlight();
    virtual.setBlackout(false);
    virtual.setLabels(true);
    promptBox.textContent = 'Treino interrompido.';
    promptBox.className = 'prompt';
    renderControls();
  }

  function showPrompt() {
    if (idx >= prompts.length) return finish();
    step = 0;
    wrongThisPrompt = false;
    startVals = new Map();
    moved = new Map();
    wrongFlagged = new Set();
    for (const c of CONTROLS) if (c.kind === 'knob' || c.kind === 'fader') startVals.set(c.id, typeof controlState.get(c.id) === 'number' ? controlState.get(c.id) : c.def);
    const p = prompts[idx];
    promptBox.className = 'prompt';
    promptBox.textContent = p.text;
    if (level === 1) virtual.highlight(p.steps.map((s) => s.control));
    else virtual.clearHighlight();
    shownAt = performance.now();
    renderInfo();
  }

  function skip() {
    if (!running) return;
    results.push({ hit: false, ms: null, skipped: true });
    idx++;
    showPrompt();
  }

  function stepDone(ev) {
    const p = prompts[idx];
    virtual.flash(ev.control, 'ok');
    step++;
    if (step < p.steps.length) {
      // passos seguintes: zera referências de movimento
      startVals = new Map(CONTROLS.filter((c) => c.kind === 'knob' || c.kind === 'fader').map((c) => [c.id, typeof controlState.get(c.id) === 'number' ? controlState.get(c.id) : c.def]));
      moved = new Map();
      return;
    }
    const ms = performance.now() - shownAt;
    results.push({ hit: !wrongThisPrompt, ms });
    promptBox.className = 'prompt ok';
    promptBox.textContent = `✓ ${fmt(ms / 1000, 1)} s`;
    idx++;
    setTimeout(() => running && showPrompt(), 550);
  }

  function wrong(id) {
    if (wrongFlagged.has(id)) return;
    wrongFlagged.add(id);
    wrongThisPrompt = true;
    errors++;
    virtual.flash(id, 'err');
    promptBox.className = 'prompt err';
    setTimeout(() => promptBox.classList.remove('err'), 400);
    renderInfo();
  }

  const off = bus.on('control', (ev) => {
    if (!running || idx >= prompts.length) return;
    const c = getControl(ev.control);
    if (!c || c.id.endsWith('.shift')) return; // SHIFT nunca conta como erro
    const target = prompts[idx].steps[step];
    if (!target) return;
    const isTarget = ev.control === target.control;
    if (c.kind === 'button' || c.kind === 'pad') {
      if (ev.action !== 'press') return;
      // SHIFT segurado sem precisar é aceito; faltar SHIFT quando ele é pedido conta como erro
      if (isTarget && (!target.shift || ev.shift)) stepDone(ev);
      else wrong(ev.control);
      return;
    }
    // contínuos e jog
    let amount;
    if (c.kind === 'jog') {
      amount = (moved.get(c.id) || 0) + Math.abs(ev.delta || 0);
      moved.set(c.id, amount);
    } else if (ev.action === 'change') {
      amount = Math.abs(ev.value - (startVals.get(c.id) ?? c.def));
    } else return;
    if (isTarget) {
      if ((c.kind === 'jog' && amount >= 6) || (c.kind !== 'jog' && amount >= 0.08)) stepDone(ev);
    } else if ((c.kind === 'jog' && amount >= 20) || (c.kind !== 'jog' && amount >= 0.2)) wrong(ev.control);
  });

  function finish() {
    running = false;
    virtual.clearHighlight();
    virtual.setBlackout(false);
    virtual.setLabels(true);
    const hits = results.filter((r) => r.hit).length;
    const times = results.filter((r) => r.ms !== null).map((r) => r.ms);
    const meanReactionMs = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 5000;
    const sc = whereScore({ hits, total: results.length, meanReactionMs });
    const mode = getMode();
    addResult({ drill: 'onde-fica', drillName: 'Onde fica?', score: sc.score, mode, level, details: { hits, total: results.length, meanReactionMs, errors } });
    promptBox.className = 'prompt';
    promptBox.textContent = 'Fim!';
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(sc.score)}` }, `${sc.score}`),
        h('p', {}, `${hits} de ${results.length} de primeira · tempo médio ${fmt(meanReactionMs / 1000, 1)} s · ${errors} erros · ${mode === 'controladora' ? 'com controladora' : 'simulado'}`),
        h(
          'p',
          { class: 'muted' },
          sc.score >= 80
            ? level < 3
              ? 'Muito bom. Suba de nível.'
              : 'Excelente: você já acha os comandos sem pensar.'
            : 'Repita até acertar quase tudo de primeira. A meta da aula 1 é 70.',
        ),
      ),
    );
    renderControls();
    renderInfo();
  }

  renderControls();
  renderInfo();
  return () => {
    off();
    running = false;
    virtual.setBlackout(false);
    virtual.setLabels(true);
  };
}

