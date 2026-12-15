// Treino "Troca de graves": duas faixas tocando juntas; no começo da frase, abra o LOW de uma
// e corte o da outra ao mesmo tempo. Três rodadas, alternando a direção.
import { h, clear, scoreClass, fmt } from '../ui/dom.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack, MINOR_KEYS } from '../audio/generator.js';
import { enableRouting } from '../audio/routing.js';
import { bassSwapScore, mean } from '../scoring/metrics.js';
import { addResult } from '../storage.js';
import { getMode } from '../input.js';
import { virtual } from '../ui/flx2-virtual.js';
import { preparePositions, beatClock } from './common.js';

const LEVELS = {
  1: { nome: 'Nível 1 — contagem regressiva e knobs destacados', cue: 'crash', countdown: true, highlight: true },
  2: { nome: 'Nível 2 — prato marca a frase, sem contagem', cue: 'crash', countdown: false, highlight: false },
  3: { nome: 'Nível 3 — só a virada antes da frase, conte você', cue: 'fill', countdown: false, highlight: false },
};
const SWAPS = [16, 48, 80]; // tempos da troca (começo de frase de 16 tempos)
const ROLES = [
  { out: 1, in: 2 },
  { out: 2, in: 1 },
  { out: 1, in: 2 },
];
const ALLOW = ['ch1.low', 'ch2.low'];

export function mount(root) {
  let level = 1;
  let running = false;
  let raf = null;
  let clock = null;
  let plan = null;
  let round = 0;
  let samples = [];
  let results = [];

  const controls = h('div', { class: 'row' });
  const gate = h('div');
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const countdown = h('div', { class: 'countdown' });
  const bars = h('div', { class: 'lowbars' });
  const list = h('div', { class: 'translist' });
  const resultBox = h('div');
  root.append(
    h(
      'p',
      { class: 'muted' },
      'Dois bumbos e dois baixos juntos embolam o som e podem estourar a caixa. A troca de graves resolve isso: no começo de uma frase, você abre o LOW da faixa que entra e corta o LOW da que sai, ao mesmo tempo, como se as duas mãos fossem uma só. Aqui as faixas já estão sincronizadas e com volume no lugar; só os dois knobs LOW respondem.',
    ),
    controls,
    gate,
    status,
    countdown,
    bars,
    list,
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

  function renderBars() {
    const l1 = engine.deck(1).eqValues.low;
    const l2 = engine.deck(2).eqValues.low;
    const bar = (cls, v) => h('div', { class: `bar2 ${cls}` }, h('span', { style: { width: `${v * 100}%` } }), h('div', { class: 'mark', style: { left: '50%' } }));
    clear(bars).append(
      h('div', {}, h('div', { class: 'lbl' }, 'LOW canal 1'), bar('d1', l1)),
      h('div', {}, h('div', { class: 'lbl' }, 'LOW canal 2'), bar('d2', l2)),
    );
  }

  async function start() {
    const ok = await preparePositions(gate, [
      { control: 'ch1.low', value: 0.5, tol: 0.08, label: 'LOW do canal 1 no meio (grave normal)' },
      { control: 'ch2.low', value: 0, op: '<=', label: 'LOW do canal 2 todo para a esquerda (grave cortado)' },
    ]);
    if (!ok) return;
    await engine.ensure();
    running = true;
    renderControls();
    clear(resultBox);
    clear(list);
    status.textContent = 'Gerando as faixas…';
    const bpm = Math.round((120 + Math.random() * 6) * 10) / 10;
    const ki = Math.floor(Math.random() * MINOR_KEYS.length);
    const keyA = MINOR_KEYS[ki].camelot;
    const keyB = MINOR_KEYS[(ki + 1) % MINOR_KEYS.length].camelot;
    plan = planTrack({ bpm, structure: 'loop', bars: 16, camelot: keyA, phraseBeats: 16, phraseCue: LEVELS[level].cue });
    const planB = planTrack({ bpm, structure: 'loop', bars: 16, camelot: keyB, phraseBeats: 16, phraseCue: 'none' });
    const [bufA, bufB] = await Promise.all([renderTrack(plan), renderTrack(planB)]);
    if (!running) return;
    const loopEnd = plan.beats * plan.beatSec;
    const a = engine.deck(1);
    const b = engine.deck(2);
    a.load(bufA, { bpm, loopTrack: true, loopEnd, title: 'Faixa A' });
    b.load(bufB, { bpm, loopTrack: true, loopEnd, title: 'Faixa B' });
    for (const d of [a, b]) {
      d.setBaseRate(1);
      d.setEq('hi', 0.5);
      d.setEq('mid', 0.5);
      d.setFilter(0.5);
      d.setFader(0.8);
    }
    engine.setCrossfader(0.5, 'suave');
    enableRouting({ block: ['deck', 'crossfader', 'master', 'smartfader', ...['hi', 'mid', 'cfx', 'fader', 'cue'].flatMap((p) => [`ch1.${p}`, `ch2.${p}`])] });
    a.play();
    b.play();
    clock = beatClock(engine.ctx, bpm, engine.ctx.currentTime);
    round = 0;
    results = [];
    samples = [];
    status.textContent = 'Rodada 1: traga o grave do canal 2 e tire o do canal 1.';
    loop();
  }

  function loop() {
    if (!running) return;
    const beat = clock();
    const S = SWAPS[round];
    const role = ROLES[round];
    const L = LEVELS[level];
    const lowOut = engine.deck(role.out).eqValues.low;
    const lowIn = engine.deck(role.in).eqValues.low;
    if (beat >= S - 8) samples.push({ beat: beat - (S - 8), lowOut, lowIn });
    // contagem e destaque
    const left = S - beat;
    if (L.countdown) {
      countdown.className = `countdown ${left <= 0 ? 'go' : ''}`;
      countdown.textContent = left > 8 ? '' : left > 0 ? `Troca em ${Math.ceil(left)}` : left > -1.5 ? 'AGORA!' : '';
    } else {
      countdown.className = 'countdown';
      countdown.textContent = '';
    }
    if (L.highlight && left <= 8 && left > -2) virtual.highlight(ALLOW);
    else virtual.clearHighlight();
    renderBars();
    if (beat >= S + 6) {
      const r = bassSwapScore(samples, 8);
      results.push(r);
      list.append(
        h(
          'div',
          { class: 'card' },
          h('div', { class: 'row' }, h('span', { class: `score-badge ${scoreClass(r.score)}` }, String(r.score)), h('strong', {}, `Rodada ${round + 1}: canal ${role.out} → canal ${role.in}`)),
          h('ul', { class: 'reasons' }, r.reasons.map((x) => h('li', {}, x))),
        ),
      );
      samples = [];
      round++;
      if (round >= SWAPS.length) return finish(false);
      const nr = ROLES[round];
      status.textContent = `Rodada ${round + 1}: traga o grave do canal ${nr.in} e tire o do canal ${nr.out}.`;
    }
    raf = requestAnimationFrame(loop);
  }

  function finish(stopped) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    engine.stopAll();
    virtual.clearHighlight();
    countdown.textContent = '';
    renderControls();
    if (stopped || !results.length) {
      status.textContent = 'Treino interrompido.';
      return;
    }
    const score = Math.round(mean(results.map((r) => r.score)));
    const mode = getMode();
    addResult({
      drill: 'troca-de-graves',
      drillName: 'Troca de graves',
      score,
      mode,
      level,
      details: { rounds: results.map((r) => ({ score: r.score, timingErr: r.timingErr, overlap: r.overlap, gap: r.gap })), bpm: plan.bpm },
    });
    status.textContent = 'Fim!';
    const avgOverlap = mean(results.map((r) => r.overlap));
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(score)}` }, String(score)),
        h('p', {}, `Média das ${results.length} rodadas · graves somados em média ${fmt(avgOverlap, 1)} tempo(s) por troca · ${fmt(plan.bpm, 1)} BPM`),
        h(
          'p',
          { class: 'muted' },
          avgOverlap > 1.5
            ? 'Os dois graves ficaram juntos tempo demais. Gire os dois knobs ao mesmo tempo, em sentidos opostos, num movimento só.'
            : score >= 80
              ? 'Trocas limpas. Suba de nível.'
              : 'Quase lá. Conte a frase e faça a troca exatamente no "1".',
        ),
      ),
    );
  }

  renderControls();
  return () => {
    running = false;
    cancelAnimationFrame(raf);
    virtual.clearHighlight();
  };
}
