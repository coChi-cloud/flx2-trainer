// Treino "Transição guiada": uma mixagem completa com troca de graves, seguindo um roteiro
// com o que mexer e em qual tempo. As faixas já entram sincronizadas; o foco é o mixer.
import { h, clear, scoreClass, fmt } from '../ui/dom.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack, MINOR_KEYS } from '../audio/generator.js';
import { enableRouting } from '../audio/routing.js';
import { evaluateSteps } from '../scoring/metrics.js';
import { addResult } from '../storage.js';
import { getMode } from '../input.js';
import { virtual } from '../ui/flx2-virtual.js';
import { preparePositions, beatClock, valueOf } from './common.js';

const LEAD = 32; // tempos de preparação antes da mixagem
const END = 40; // tempo da mixagem em que o treino termina
const STEPS = [
  { id: 'entra', control: 'ch2.fader', op: '>=', value: 0.7, from: 0, to: 8, label: 'Suba o fader do canal 2 (o LOW dele continua cortado)', quando: 'tempos 0 a 8' },
  { id: 'grave-entra', control: 'ch2.low', op: '>=', value: 0.4, from: 15, to: 17, label: 'Abra o LOW do canal 2', quando: 'no tempo 16' },
  { id: 'grave-sai', control: 'ch1.low', op: '<=', value: 0.15, from: 15, to: 17, label: '…e corte o LOW do canal 1 ao mesmo tempo', quando: 'no tempo 16' },
  { id: 'sai', control: 'ch1.fader', op: '<=', value: 0.1, from: 24, to: 32, label: 'Baixe o fader do canal 1 até o fim', quando: 'tempos 24 a 32' },
];
const LEVELS = {
  1: { nome: 'Nível 1 — com guia (controle destacado e contagem)', guide: true },
  2: { nome: 'Nível 2 — só o roteiro', guide: false },
};

export function mount(root) {
  let level = 1;
  let running = false;
  let raf = null;
  let clock = null;
  let samples = [];
  let bpm = 124;

  const controls = h('div', { class: 'row' });
  const gate = h('div');
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const stepsBox = h('div', { class: 'steps' });
  const resultBox = h('div');
  root.append(
    h(
      'p',
      { class: 'muted' },
      'Esta é a transição mais usada em house e techno: o "blend" longo com troca de graves. O deck 1 está no final da música (outro) e o deck 2 começa a intro, já sincronizado e com o fader embaixo. Siga o roteiro: suba o canal 2 sem o grave, troque os graves no começo da frase e tire o canal 1 até o fim da frase seguinte.',
    ),
    controls,
    gate,
    status,
    stepsBox,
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

  function values() {
    const a = engine.deck(1);
    const b = engine.deck(2);
    // antes do primeiro engine.ensure() os decks ainda não existem: usa a posição dos controles
    if (!a || !b) return Object.fromEntries(STEPS.map((st) => [st.control, valueOf(st.control)]));
    return { 'ch1.fader': a.faderValue, 'ch2.fader': b.faderValue, 'ch1.low': a.eqValues.low, 'ch2.low': b.eqValues.low };
  }

  function renderSteps(beat, live) {
    const v = values();
    clear(stepsBox).append(
      STEPS.map((st) => {
        const met = st.op === '>=' ? v[st.control] >= st.value : v[st.control] <= st.value;
        const now = beat >= st.from - 4 && beat <= st.to;
        const late = beat > st.to;
        const cls = live ? (met ? 'done' : now ? 'now' : late ? 'miss' : '') : '';
        return h('div', { class: `step ${cls}` }, h('div', {}, `${met && live ? '✓ ' : ''}${st.label}`), h('div', { class: 'when' }, st.quando));
      }),
    );
  }

  async function start() {
    const ok = await preparePositions(gate, [
      { control: 'ch1.fader', value: 0.8, op: '>=', label: 'Fader do canal 1 em cima' },
      { control: 'ch2.fader', value: 0.02, op: '<=', label: 'Fader do canal 2 todo embaixo' },
      { control: 'ch1.low', value: 0.5, tol: 0.08, label: 'LOW do canal 1 no meio' },
      { control: 'ch2.low', value: 0.02, op: '<=', label: 'LOW do canal 2 todo para a esquerda (cortado)' },
    ]);
    if (!ok) return;
    await engine.ensure();
    running = true;
    renderControls();
    clear(resultBox);
    status.textContent = 'Gerando as faixas…';
    bpm = Math.round((121 + Math.random() * 6) * 10) / 10;
    const ki = Math.floor(Math.random() * MINOR_KEYS.length);
    const planA = planTrack({ bpm, structure: 'full', camelot: MINOR_KEYS[ki].camelot });
    const planB = planTrack({ bpm, structure: 'full', camelot: MINOR_KEYS[(ki + 1) % MINOR_KEYS.length].camelot });
    // a faixa B ganha 32 tempos de silêncio no começo: assim as duas começam juntas e já em fase
    planB.firstBeatSec = LEAD * planB.beatSec;
    planB.durationSec += LEAD * planB.beatSec;
    const [bufA, bufB] = await Promise.all([renderTrack(planA), renderTrack(planB)]);
    if (!running) return;
    const a = engine.deck(1);
    const b = engine.deck(2);
    a.load(bufA, { bpm, title: 'Faixa que sai' });
    b.load(bufB, { bpm, firstBeatSec: planB.firstBeatSec, title: 'Faixa que entra' });
    for (const d of [a, b]) {
      d.setBaseRate(1);
      d.setEq('hi', 0.5);
      d.setEq('mid', 0.5);
      d.setFilter(0.5);
    }
    engine.setCrossfader(0.5, 'suave');
    enableRouting({ block: ['deck', 'crossfader', 'master', 'smartfader', 'ch1.cue', 'ch2.cue'] });
    // deck A entra no drop (tempo 128); a mixagem começa no outro (tempo 160)
    a.anchorPos = (192 - 32 - LEAD) * planA.beatSec;
    a.play();
    b.play();
    clock = beatClock(engine.ctx, bpm, engine.ctx.currentTime);
    samples = [];
    loop();
  }

  function loop() {
    if (!running) return;
    const beat = clock() - LEAD;
    samples.push({ beat, values: values() });
    const L = LEVELS[level];
    if (beat < 0) status.textContent = `A mixagem começa em ${Math.ceil(-beat)} tempos. Prepare a mão no fader do canal 2.`;
    else status.textContent = `Tempo ${Math.floor(beat)} da mixagem`;
    renderSteps(beat, true);
    if (L.guide) {
      const v = values();
      const next = STEPS.filter((st) => !(st.op === '>=' ? v[st.control] >= st.value : v[st.control] <= st.value) && beat >= st.from - 4 && beat <= st.to + 4);
      if (next.length) virtual.highlight(next.map((s) => s.control));
      else virtual.clearHighlight();
    }
    if (beat >= END) return finish(false);
    raf = requestAnimationFrame(loop);
  }

  function finish(stopped) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    engine.stopAll();
    virtual.clearHighlight();
    renderControls();
    if (stopped) {
      status.textContent = 'Treino interrompido.';
      return;
    }
    const r = evaluateSteps(STEPS, samples.filter((s) => s.beat >= -8));
    const mode = getMode();
    addResult({
      drill: 'transicao-guiada',
      drillName: 'Transição guiada',
      score: r.score,
      mode,
      level,
      details: { steps: r.steps.map((s) => ({ id: s.id, beat: s.beat, score: s.score })), overlapBeats: r.overlapBeats, bpm },
    });
    status.textContent = 'Fim da mixagem';
    clear(stepsBox);
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(r.score)}` }, String(r.score)),
        h('ul', { class: 'reasons' }, r.steps.map((s) => h('li', {}, `${s.label}: ${s.note}${s.beat !== null ? ` (tempo ${fmt(s.beat, 1)})` : ''}`))),
        h('p', {}, `Graves somados: ${fmt(r.overlapBeats, 1)} tempo(s).`),
        h('p', { class: 'muted' }, r.score >= 80 ? 'Mixagem limpa. Tente o nível 2, só com o roteiro.' : 'Repita até os passos saírem no tempo sem você precisar olhar para a tela.'),
      ),
    );
  }

  renderSteps(-LEAD, false);
  renderControls();
  return () => {
    running = false;
    cancelAnimationFrame(raf);
    virtual.clearHighlight();
  };
}
