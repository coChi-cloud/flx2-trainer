// Treino "Loop no tempo" (módulo 7): ligar um beat loop no "1" do compasso e sair dele no "1"
// depois de algumas voltas. A nota sai da precisão em milissegundos da entrada e da saída.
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

// pad do modo Beat Loop -> tamanho (manual: 1/4, 1/2, 1, 2, 4, 8, 16, 32 tempos)
export const LOOP_SIZES = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
export const ROUNDS_PLAN = [
  { pad: 5, voltas: 2 },
  { pad: 4, voltas: 4 },
  { pad: 6, voltas: 1 },
  { pad: 3, voltas: 4 },
  { pad: 5, voltas: 3 },
];
const LEVELS = {
  1: { nome: 'Nível 1 — contagem para entrar e para sair', countIn: true, countOut: true },
  2: { nome: 'Nível 2 — contagem só para entrar', countIn: true, countOut: false },
  3: { nome: 'Nível 3 — sem contagem: conte as voltas de ouvido', countIn: false, countOut: false },
};

export function mount(root) {
  let level = 1;
  let running = false;
  let raf = null;
  let r = 0; // rodada
  let phase = 'idle'; // 'in' (esperando entrar) | 'out' (esperando sair) | 'pause'
  let target = null; // ctxTime do alvo
  let errors = [];
  let waitUntil = 0;
  const deck = () => engine.deck(1);
  const beatSec = () => 60 / deck().bpm;

  const controls = h('div', { class: 'row' });
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const countdown = h('div', { class: 'countdown' });
  const feedback = h('p', { class: 'muted' });
  const resultBox = h('div');
  root.append(
    h(
      'p',
      { class: 'muted' },
      'No modo Beat Loop, cada pad prende a música num loop: pad 1 = 1/4 de tempo, 2 = 1/2, 3 = 1, 4 = 2, 5 = 4, 6 = 8, 7 = 16 e 8 = 32 tempos. Apertar o mesmo pad de novo solta o loop. Ligue o loop no "1" de um compasso e solte no "1" depois das voltas pedidas. Os pads ficam no modo Beat Loop (SHIFT + BEAT SYNC e depois o pad 3).',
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
      padModeByDeck[1] = 'beatloop';
      bus.emit('padmode', { deck: 1, mode: 'beatloop' });
    }
    const bpm = 122 + Math.floor(Math.random() * 6);
    const plan = planTrack({ bpm, structure: 'full', camelot: MINOR_KEYS[Math.floor(Math.random() * 12)].camelot });
    const buf = await renderTrack(plan);
    if (!running) return;
    enableRouting({ block: ['deck2', 'ch', 'crossfader', 'deck1.tempo', 'deck1.jog', 'deck1.sync', 'deck1.cue', 'deck1.play'] });
    const d = deck();
    d.load(buf, { bpm, firstBeatSec: 0, title: 'Loop no tempo', loopTrack: true, loopEnd: plan.beats * plan.beatSec });
    d.setBaseRate(1);
    for (const b of ['hi', 'mid', 'low']) d.setEq(b, 0.5);
    d.setFilter(0.5);
    d.setFader(1);
    engine.deck(2).setFader(0);
    engine.setCrossfader(0);
    d.anchorPos = 32 * plan.beatSec;
    d.play();
    r = 0;
    errors = [];
    phase = 'pause';
    waitUntil = engine.ctx.currentTime + 2 * plan.beatSec;
    loop();
  }

  function setInTarget() {
    const d = deck();
    const beat = d.beatPosition();
    let tb = Math.ceil(beat / 4) * 4;
    if (tb - beat < 2) tb += 4;
    target = engine.ctx.currentTime + (tb - beat) * beatSec();
    phase = 'in';
    const R = ROUNDS_PLAN[r];
    status.textContent = `${r + 1}/${ROUNDS_PLAN.length}: no próximo "1", ligue o loop de ${fmtBeats(LOOP_SIZES[R.pad - 1])} (pad ${R.pad}) e solte depois de ${R.voltas} volta(s)`;
    virtual.highlight(`deck1.pad${R.pad}`);
    if (window.__flx2) window.__flx2.debug = { alvo: { ctxTime: target, pad: R.pad, fase: 'in' } };
  }

  function loop() {
    if (!running) return;
    const now = engine.ctx.currentTime;
    if (phase === 'pause' && now >= waitUntil) setInTarget();
    if (phase === 'in' || phase === 'out') {
      const left = target - now;
      const show = phase === 'in' ? LEVELS[level].countIn : LEVELS[level].countOut;
      if (show && left > 0 && left <= 3 * beatSec() + 0.02) countdown.textContent = `${Math.ceil(left / beatSec() - 0.02)}…${phase === 'out' ? ' solte!' : ''}`;
      else countdown.textContent = '';
      if (left < -2 * beatSec()) {
        // perdeu o alvo
        errors.push(null);
        feedback.textContent = phase === 'in' ? 'Não ligou o loop a tempo.' : 'Não soltou o loop a tempo.';
        if (deck().loop) deck().exitLoop();
        nextRound();
      }
    }
    raf = requestAnimationFrame(loop);
  }

  function nextRound() {
    virtual.clearHighlight();
    countdown.textContent = '';
    r++;
    if (r >= ROUNDS_PLAN.length) return finish(false);
    phase = 'pause';
    waitUntil = engine.ctx.currentTime + 4 * beatSec();
  }

  const off = bus.on('control', (ev) => {
    if (!running || ev.action !== 'press' || (phase !== 'in' && phase !== 'out')) return;
    const m = /^deck1\.pad(\d)$/.exec(ev.control);
    if (!m) return;
    const mode = ev.padMode || padModeByDeck[1];
    if (mode !== 'beatloop') {
      feedback.textContent = 'Os pads estão em outro modo: SHIFT + BEAT SYNC e depois o pad 3 (Beat Loop).';
      return;
    }
    const R = ROUNDS_PLAN[r];
    const pad = Number(m[1]);
    const err = (heardTime(engine.ctx, ev.t) - target) * 1000;
    if (pad !== R.pad) {
      errors.push(null);
      feedback.textContent = `Pad errado: era o ${R.pad}.`;
      // o pad errado também mexe no loop do deck: limpa para a próxima rodada
      setTimeout(() => deck().loop && deck().exitLoop(), 0);
      return nextRound();
    }
    errors.push(err);
    const dir = err < -8 ? 'adiantado' : err > 8 ? 'atrasado' : 'no tempo';
    if (phase === 'in') {
      feedback.textContent = `Entrada: ${Math.abs(Math.round(err))} ms ${dir}. Agora conte ${R.voltas} volta(s).`;
      // alvo da saída: voltas × tamanho do loop depois do "1" combinado
      target += R.voltas * LOOP_SIZES[R.pad - 1] * beatSec();
      phase = 'out';
      if (window.__flx2) window.__flx2.debug = { alvo: { ctxTime: target, pad: R.pad, fase: 'out' } };
    } else {
      feedback.textContent = `Saída: ${Math.abs(Math.round(err))} ms ${dir}.`;
      nextRound();
    }
  });

  function finish(stopped) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    virtual.clearHighlight();
    if (deck()?.loop) deck().exitLoop();
    deck().pause();
    renderControls();
    if (stopped) {
      status.textContent = 'Treino interrompido.';
      return;
    }
    const sc = precisionScore(errors.map((e) => (e === null || Math.abs(e) > 500 ? null : e)));
    addResult({ drill: 'loop-no-tempo', drillName: 'Loop no tempo', score: sc.score, mode: getMode(), level, details: { meanAbsMs: sc.meanAbsMs, meanMs: sc.meanMs, misses: sc.misses } });
    status.textContent = 'Fim!';
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(sc.score)}` }, `${sc.score}`),
        h('p', {}, sc.meanAbsMs === null ? 'Nenhum toque certo.' : `Erro médio (entradas e saídas): ${fmt(sc.meanAbsMs, 0)} ms${sc.misses ? `; ${sc.misses} toque(s) perdidos ou no pad errado` : ''}.`),
        h('p', { class: 'muted small' }, 'Dica: para sair no tempo, conte as voltas junto com a música ("1, 2, 3, 4 / 2, 2, 3, 4…") e aperte no "1" seguinte.'),
      ),
    );
  }

  renderControls();
  return () => {
    running = false;
    cancelAnimationFrame(raf);
    off();
    virtual.clearHighlight();
    if (deck()?.loop) deck().exitLoop();
    deck()?.pause?.();
  };
}

function fmtBeats(b) {
  return b < 1 ? `${b === 0.25 ? '1/4' : '1/2'} de tempo` : `${b} tempo${b > 1 ? 's' : ''}`;
}
