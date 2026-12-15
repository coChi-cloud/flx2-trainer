// Treino "Combina ou briga?" (módulo 8): o app toca dois trechos tonais (acordes e baixo
// sintetizados), um depois do outro e depois juntos. Você diz se os tons combinam.
import { h, clear, scoreClass } from '../ui/dom.js';
import { bus } from '../events.js';
import { engine } from '../audio/engine.js';
import { planHarmony, mergePlans, renderTrack } from '../audio/generator.js';
import { enableRouting } from '../audio/routing.js';
import { CAMELOT_PC, CAMELOT_NAMES, makePair, relation } from '../scoring/camelot.js';
import { addResult } from '../storage.js';
import { getMode } from '../input.js';

const ROUNDS = 10;
const LEVELS = {
  1: { nome: 'Nível 1 — mostra os códigos Camelot', show: true },
  2: { nome: 'Nível 2 — só ouvido', show: false },
  3: { nome: 'Nível 3 — só ouvido, com casos difíceis (±2, semitom, letra trocada)', show: false },
};

export function mount(root) {
  let level = 1;
  let running = false;
  let round = 0;
  let pair = null;
  let answered = false;
  let hits = 0;
  let log = [];
  let rendering = false;

  const controls = h('div', { class: 'row' });
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const codes = h('p', { class: 'muted' });
  const answers = h('div', { class: 'answers' });
  const feedback = h('p', {});
  const resultBox = h('div');
  root.append(
    h(
      'p',
      { class: 'muted' },
      'Cada rodada toca o trecho A (2 compassos), o trecho B (2 compassos) e os dois juntos (2 compassos). Se os tons combinam, o "juntos" soa como uma música só; se brigam, aparecem notas que se esfregam, um som desafinado. Responda com os botões, com o pad 1 (combinam) e o pad 2 (brigam) da FLX2, ou com as teclas 1 e 2.',
    ),
    controls,
    status,
    codes,
    answers,
    feedback,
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
      running ? h('button', { onclick: play, disabled: rendering }, '🔁 Ouvir de novo') : null,
    );
  }

  function renderAnswers() {
    clear(answers).append(
      h('button', { class: 'primary', disabled: !running || answered, onclick: () => answer(true) }, 'Combinam (pad 1)'),
      h('button', { class: 'primary', disabled: !running || answered, onclick: () => answer(false) }, 'Brigam (pad 2)'),
      answered && round < ROUNDS ? h('button', { onclick: next }, 'Próxima →') : null,
    );
  }

  let buffer = null;
  async function prepare() {
    rendering = true;
    renderControls();
    const bpm = 120;
    const pa = planHarmony({ pc: CAMELOT_PC[pair.a], minor: pair.a.endsWith('A'), bars: 2, bpm, startBeat: 0 });
    const pb = planHarmony({ pc: CAMELOT_PC[pair.b], minor: pair.b.endsWith('A'), bars: 2, bpm, startBeat: 8 });
    const pa2 = planHarmony({ pc: CAMELOT_PC[pair.a], minor: pair.a.endsWith('A'), bars: 2, bpm, startBeat: 16, hats: false });
    const pb2 = planHarmony({ pc: CAMELOT_PC[pair.b], minor: pair.b.endsWith('A'), bars: 2, bpm, startBeat: 16, hats: true });
    buffer = await renderTrack(mergePlans(pa, pb, pa2, pb2));
    rendering = false;
    renderControls();
  }

  function play() {
    if (!buffer) return;
    const d = engine.deck(1);
    d.load(buffer, { bpm: 120, firstBeatSec: 0, title: 'Combina ou briga?' });
    d.setBaseRate(1);
    d.setFader(1);
    d.play();
  }

  async function start() {
    await engine.ensure();
    running = true;
    round = 0;
    hits = 0;
    log = [];
    clear(resultBox);
    enableRouting({ block: ['deck', 'ch', 'crossfader'] });
    const d = engine.deck(1);
    for (const b of ['hi', 'mid', 'low']) d.setEq(b, 0.5);
    d.setFilter(0.5);
    engine.deck(2).setFader(0);
    engine.setCrossfader(0);
    renderControls();
    next();
  }

  async function next() {
    if (!running) return;
    pair = makePair(level);
    answered = false;
    feedback.textContent = '';
    status.textContent = `Rodada ${round + 1} de ${ROUNDS}: A, depois B, depois os dois juntos.`;
    codes.textContent = LEVELS[level].show ? `A = ${pair.a} (${CAMELOT_NAMES[pair.a]}) · B = ${pair.b} (${CAMELOT_NAMES[pair.b]})` : '';
    renderAnswers();
    if (window.__flx2) window.__flx2.debug = { par: { ...pair } };
    await prepare();
    if (!running) return;
    play();
  }

  function answer(combina) {
    if (!running || answered || !pair) return;
    answered = true;
    const ok = combina === pair.combina;
    if (ok) hits++;
    log.push({ ...pair, resposta: combina, ok });
    feedback.textContent = `${ok ? '✓ Certo' : '✗ Errado'}: ${pair.a} com ${pair.b} — ${relation(pair.a, pair.b)}.`;
    round++;
    renderAnswers();
    if (round >= ROUNDS) setTimeout(() => finish(false), 600);
  }

  const off = bus.on('control', (ev) => {
    if (!running || ev.action !== 'press') return;
    const m = /^deck\d\.pad([12])$/.exec(ev.control);
    if (m) answer(m[1] === '1');
  });
  // as teclas 1 e 2 já viram os pads 1 e 2 do deck 1 (teclado da FLX2 virtual)
  const onKey = () => {};

  function finish(stopped) {
    if (!running) return;
    running = false;
    engine.deck(1)?.pause();
    renderControls();
    renderAnswers();
    if (stopped) {
      status.textContent = 'Treino interrompido.';
      return;
    }
    const score = Math.round((100 * hits) / ROUNDS);
    addResult({ drill: 'combina-ou-briga', drillName: 'Combina ou briga?', score, mode: getMode(), level, details: { hits, total: ROUNDS } });
    status.textContent = 'Fim!';
    const erros = log.filter((l) => !l.ok);
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(score)}` }, `${score}`),
        h('p', {}, `${hits} de ${ROUNDS} certas.`),
        erros.length ? h('ul', {}, erros.map((l) => h('li', {}, `${l.a} com ${l.b}: ${l.combina ? 'combinavam' : 'brigavam'} (${relation(l.a, l.b)})`))) : null,
      ),
    );
  }

  renderControls();
  renderAnswers();
  return () => {
    running = false;
    off();
    engine.deck(1)?.pause?.();
  };
}
