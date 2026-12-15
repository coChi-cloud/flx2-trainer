// Treino "Hot cue no tempo" (módulo 7): a faixa já tem hot cues nos pads 1 a 4. O app pede um pad
// por vez, para disparar no "1" do próximo compasso. A nota sai da precisão em milissegundos.
import { h, clear, scoreClass, fmt } from '../ui/dom.js';
import { bus } from '../events.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack, MINOR_KEYS } from '../audio/generator.js';
import { heardTime } from '../audio/timing.js';
import { enableRouting } from '../audio/routing.js';
import { precisionScore } from '../scoring/metrics.js';
import { addResult } from '../storage.js';
import { getMode, padModeByDeck } from '../input.js';
import { virtual } from '../ui/flx2-virtual.js';

const ROUNDS = 8;
// hot cues pré-marcados (em tempos da faixa): começo do groove, breakdown, drop e outro
export const CUES = [
  { pad: 1, beat: 32, nome: 'Groove' },
  { pad: 2, beat: 96, nome: 'Breakdown' },
  { pad: 3, beat: 128, nome: 'Drop' },
  { pad: 4, beat: 160, nome: 'Outro' },
];
const LEVELS = {
  1: { nome: 'Nível 1 — contagem "3, 2, 1" e pad destacado', count: true, hl: true, bars: 1 },
  2: { nome: 'Nível 2 — sem contagem, no próximo compasso', count: false, hl: false, bars: 1 },
  3: { nome: 'Nível 3 — no começo do próximo bloco de 4 compassos, sem ajuda', count: false, hl: false, bars: 4 },
};

export function mount(root) {
  let level = 1;
  let running = false;
  let raf = null;
  let round = 0;
  let target = null; // { pad, ctxTime }
  let errors = [];
  let waitUntil = 0;
  const deck = () => engine.deck(1);

  const controls = h('div', { class: 'row' });
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const countdown = h('div', { class: 'countdown' });
  const feedback = h('p', { class: 'muted' });
  const resultBox = h('div');
  root.append(
    h(
      'p',
      { class: 'muted' },
      'Os pads 1 a 4 do deck 1 já têm hot cues: Groove, Breakdown, Drop e Outro. O app pede um pad por vez; aperte no "1" do compasso, sem adiantar nem atrasar. Se você acertar, a música pula sem tropeçar. Os pads ficam no modo Hot Cue (SHIFT + BEAT SYNC e depois o pad 1).',
    ),
    controls,
    status,
    countdown,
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
    );
  }

  async function start() {
    await engine.ensure();
    running = true;
    renderControls();
    clear(resultBox);
    status.textContent = 'Gerando a faixa…';
    if (getMode() === 'simulado') {
      padModeByDeck[1] = 'hotcue';
      bus.emit('padmode', { deck: 1, mode: 'hotcue' });
    }
    const bpm = 122 + Math.floor(Math.random() * 6);
    const plan = planTrack({ bpm, structure: 'full', camelot: MINOR_KEYS[Math.floor(Math.random() * 12)].camelot });
    const buf = await renderTrack(plan);
    if (!running) return;
    enableRouting({ block: ['deck2', 'ch', 'crossfader', 'deck1.tempo', 'deck1.jog', 'deck1.sync', 'deck1.cue', 'deck1.play'] });
    const d = deck();
    d.load(buf, { bpm, firstBeatSec: 0, title: 'Hot cue no tempo', loopTrack: true, loopEnd: plan.beats * plan.beatSec });
    d.setBaseRate(1);
    for (const b of ['hi', 'mid', 'low']) d.setEq(b, 0.5);
    d.setFilter(0.5);
    d.setFader(1);
    engine.deck(2).setFader(0);
    engine.setCrossfader(0);
    CUES.forEach((c, i) => (d.hotcues[i] = c.beat * plan.beatSec));
    for (let i = 5; i <= 8; i++) d.hotcues[i - 1] = null;
    CUES.forEach((c) => virtual.setLed(`deck1.pad${c.pad}`, 'dim'));
    d.anchorPos = 32 * plan.beatSec;
    d.play();
    round = 0;
    errors = [];
    target = null;
    waitUntil = engine.ctx.currentTime + 2 * plan.beatSec;
    loop();
  }

  function nextTarget() {
    const d = deck();
    const L = LEVELS[level];
    const beat = d.beatPosition();
    const unit = 4 * L.bars;
    let tb = Math.ceil(beat / unit) * unit;
    if (tb - beat < 2) tb += unit;
    const choices = CUES.filter((c) => !target || c.pad !== target.pad);
    const c = choices[Math.floor(Math.random() * choices.length)];
    const ctxTime = engine.ctx.currentTime + ((tb - beat) * 60) / d.bpm;
    target = { pad: c.pad, nome: c.nome, ctxTime, done: false };
    if (window.__flx2) window.__flx2.debug = { alvo: { ...target } };
    status.textContent = `${round + 1}/${ROUNDS}: no próximo ${L.bars > 1 ? 'bloco de 4 compassos' : 'compasso'}, aperte o pad ${c.pad} (${c.nome})`;
    if (L.hl) virtual.highlight(`deck1.pad${c.pad}`);
  }

  function loop() {
    if (!running) return;
    const now = engine.ctx.currentTime;
    if (!target && now >= waitUntil) nextTarget();
    if (target && !target.done) {
      const left = target.ctxTime - now;
      const beatSec = 60 / deck().bpm;
      if (LEVELS[level].count && left > 0 && left <= 3 * beatSec + 0.02) countdown.textContent = `${Math.ceil(left / beatSec - 0.02)}…`;
      else countdown.textContent = '';
      // passou meio compasso do alvo sem apertar: conta como erro
      if (left < -2 * beatSec) register(null, 'Não apertou a tempo.');
    }
    raf = requestAnimationFrame(loop);
  }

  function register(errMs, msg) {
    target.done = true;
    errors.push(errMs);
    feedback.textContent = msg;
    virtual.clearHighlight();
    countdown.textContent = '';
    round++;
    if (round >= ROUNDS) return finish(false);
    target = null;
    waitUntil = engine.ctx.currentTime + 1.2;
  }

  const off = bus.on('control', (ev) => {
    if (!running || !target || target.done || ev.action !== 'press') return;
    const m = /^deck1\.pad(\d)$/.exec(ev.control);
    if (!m) return;
    const mode = ev.padMode || padModeByDeck[1];
    if (mode !== 'hotcue') {
      feedback.textContent = 'Os pads estão em outro modo: SHIFT + BEAT SYNC e depois o pad 1 (Hot Cue).';
      return;
    }
    const pad = Number(m[1]);
    const err = (heardTime(engine.ctx, ev.t) - target.ctxTime) * 1000;
    if (pad !== target.pad) return register(null, `Pad errado: era o ${target.pad} (${target.nome}).`);
    const dir = err < -8 ? 'adiantado' : err > 8 ? 'atrasado' : 'no tempo';
    register(err, `${Math.abs(err) < 250 ? '✓' : '✗'} ${Math.abs(Math.round(err))} ms ${dir}`);
  });

  function finish(stopped) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    virtual.clearHighlight();
    virtual.clearLeds();
    deck().pause();
    renderControls();
    if (stopped) {
      status.textContent = 'Treino interrompido.';
      return;
    }
    const sc = precisionScore(errors.map((e) => (e === null || Math.abs(e) > 500 ? null : e)));
    addResult({ drill: 'hotcue-no-tempo', drillName: 'Hot cue no tempo', score: sc.score, mode: getMode(), level, details: { meanAbsMs: sc.meanAbsMs, meanMs: sc.meanMs, misses: sc.misses } });
    status.textContent = 'Fim!';
    const tend = sc.meanMs === null ? '' : sc.meanMs < -12 ? 'Você tende a adiantar.' : sc.meanMs > 12 ? 'Você tende a atrasar.' : 'Sem tendência de adiantar ou atrasar.';
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(sc.score)}` }, `${sc.score}`),
        h('p', {}, sc.meanAbsMs === null ? 'Nenhum toque certo.' : `Erro médio: ${fmt(sc.meanAbsMs, 0)} ms. ${tend}${sc.misses ? ` ${sc.misses} toque(s) perdidos ou no pad errado.` : ''}`),
        h('p', { class: 'muted small' }, 'Até 15 ms vale nota cheia; a partir de 120 ms não vale. Se todos os toques vierem atrasados, refaça a calibração em Ajustes.'),
      ),
    );
  }

  renderControls();
  return () => {
    running = false;
    cancelAnimationFrame(raf);
    off();
    virtual.clearHighlight();
    virtual.clearLeds();
    deck()?.pause?.();
  };
}
