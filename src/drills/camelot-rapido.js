// Treino "Camelot rápido" (módulo 8): perguntas cronometradas sobre a roda Camelot.
// Responda com os botões, com os pads 1 a 4 da FLX2 ou com as teclas 1 a 4.
import { h, clear, scoreClass, fmt } from '../ui/dom.js';
import { bus } from '../events.js';
import { makeQuestion } from '../scoring/camelot.js';
import { addResult } from '../storage.js';
import { getMode } from '../input.js';
import { camelotWheel } from '../ui/camelot-wheel.js';

const TOTAL = 12;
const LEVELS = {
  1: { nome: 'Nível 1 — 12 s por pergunta, roda visível', secs: 12, wheel: true, types: ['letra', 'relativo', 'sobe', 'combina'] },
  2: { nome: 'Nível 2 — 8 s, sem a roda', secs: 8, wheel: false, types: ['letra', 'relativo', 'sobe', 'combina'] },
  3: { nome: 'Nível 3 — 5 s, sem a roda, com tempo e tom', secs: 5, wheel: false, types: ['relativo', 'sobe', 'combina', 'tempo'] },
};

/** Pontos de uma resposta: certa vale 70 + até 30 pela rapidez. */
export function answerPoints(ok, secs, limit) {
  if (!ok) return 0;
  return Math.round(70 + 30 * Math.max(0, 1 - secs / limit));
}

export function mount(root) {
  let level = 1;
  let running = false;
  let i = 0;
  let q = null;
  let shownAt = 0;
  let timer = null;
  let points = [];
  let locked = false;
  const wheel = camelotWheel({ interactive: false });

  const controls = h('div', { class: 'row' });
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const clock = h('div', { class: 'countdown' });
  const answers = h('div', { class: 'answers' });
  const feedback = h('p', {});
  const wheelBox = h('div', {}, wheel.el);
  const resultBox = h('div');
  root.append(
    h('p', { class: 'muted' }, 'Perguntas rápidas sobre a roda Camelot: maior ou menor, relativo, vizinho e o que combina. Quanto mais rápido, mais pontos. Use os botões, os pads 1 a 4 de qualquer deck ou as teclas 1 a 4.'),
    controls,
    status,
    clock,
    answers,
    feedback,
    wheelBox,
    resultBox,
  );

  function renderControls() {
    clear(controls).append(
      h(
        'select',
        { disabled: running, onchange: (e) => (level = Number(e.target.value)), 'aria-label': 'Nível' },
        Object.entries(LEVELS).map(([k, v]) => h('option', { value: k, selected: Number(k) === level }, v.nome)),
      ),
      running ? h('button', { class: 'ghost', onclick: () => finish(true) }, 'Parar') : h('button', { class: 'primary', onclick: start }, 'Começar'),
    );
    wheelBox.hidden = running && !LEVELS[level].wheel;
  }

  function start() {
    running = true;
    i = 0;
    points = [];
    clear(resultBox);
    renderControls();
    ask();
  }

  function ask() {
    const L = LEVELS[level];
    q = makeQuestion(L.types[Math.floor(Math.random() * L.types.length)]);
    locked = false;
    if (window.__flx2) window.__flx2.debug = { pergunta: { certa: q.certa } };
    status.textContent = `${i + 1}/${TOTAL}: ${q.pergunta}`;
    feedback.textContent = '';
    wheel.set(null);
    clear(answers).append(q.opcoes.map((o, k) => h('button', { class: 'primary', onclick: () => answer(k) }, `${k + 1}. ${o}`)));
    shownAt = performance.now();
    clearInterval(timer);
    timer = setInterval(tick, 100);
    tick();
  }

  function tick() {
    const left = LEVELS[level].secs - (performance.now() - shownAt) / 1000;
    clock.textContent = `${fmt(Math.max(0, left), 1)} s`;
    if (left <= 0 && !locked) answer(-1);
  }

  function answer(k) {
    if (!running || locked) return;
    locked = true;
    clearInterval(timer);
    const secs = (performance.now() - shownAt) / 1000;
    const ok = k === q.certa;
    points.push(answerPoints(ok, secs, LEVELS[level].secs));
    [...answers.children].forEach((b, idx) => {
      b.disabled = true;
      if (idx === q.certa) b.classList.add('right');
      else if (idx === k) b.classList.add('wrong');
    });
    feedback.textContent = `${k === -1 ? '⏱ Tempo esgotado. ' : ok ? '✓ ' : '✗ '}${q.explica}`;
    const code = /(\d{1,2}[AB])/.exec(q.pergunta)?.[1];
    if (code) wheel.set(code);
    i++;
    setTimeout(() => (i >= TOTAL ? finish(false) : running && ask()), ok ? 900 : 2600);
  }

  const off = bus.on('control', (ev) => {
    if (!running || ev.action !== 'press') return;
    const m = /^deck\d\.pad([1-4])$/.exec(ev.control);
    if (m) answer(Number(m[1]) - 1);
  });
  const onKey = (e) => {
    if (!running || e.repeat) return;
    const m = /^Digit([1-4])$/.exec(e.code);
    if (m) answer(Number(m[1]) - 1);
  };
  window.addEventListener('keydown', onKey);

  function finish(stopped) {
    if (!running) return;
    running = false;
    clearInterval(timer);
    clock.textContent = '';
    renderControls();
    if (stopped) {
      status.textContent = 'Treino interrompido.';
      return;
    }
    const score = Math.round(points.reduce((a, b) => a + b, 0) / TOTAL);
    const certas = points.filter((p) => p > 0).length;
    addResult({ drill: 'camelot-rapido', drillName: 'Camelot rápido', score, mode: getMode(), level, details: { certas, total: TOTAL } });
    status.textContent = 'Fim!';
    clear(answers);
    clear(resultBox).append(h('div', { class: 'card result' }, h('div', { class: `bigstat ${scoreClass(score)}` }, `${score}`), h('p', {}, `${certas} de ${TOTAL} certas. Certa vale 70 pontos mais até 30 pela rapidez.`)));
  }

  renderControls();
  return () => {
    running = false;
    clearInterval(timer);
    off();
    window.removeEventListener('keydown', onKey);
  };
}
