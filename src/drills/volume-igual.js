// Treino "Volume igual": a mesma faixa toca nos dois decks, mas o deck 2 vem mais alto ou mais baixo.
// Compare com o crossfader e iguale usando só o fader do canal 2.
import { h, clear, scoreClass, fmt } from '../ui/dom.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack } from '../audio/generator.js';
import { enableRouting } from '../audio/routing.js';
import { volumeDiffDb, volumeMatchScore } from '../scoring/metrics.js';
import { addResult } from '../storage.js';
import { getMode, emitVirtual } from '../input.js';
import { virtual } from '../ui/flx2-virtual.js';
import { sourceSelect, pickOwnPair, ownStart } from './common.js';
import { loadIntoDeck, deckMeta } from '../library/tracks.js';
import { bufferLoudness } from '../audio/loudness.js';

const LEVELS = {
  1: { nome: 'Nível 1 — diferença grande (8 a 12 dB)', min: 8, max: 12 },
  2: { nome: 'Nível 2 — diferença média (4 a 8 dB)', min: 4, max: 8 },
  3: { nome: 'Nível 3 — diferença pequena (2 a 4 dB)', min: 2, max: 4 },
};
// Fader do canal 1 fixo em 60%: com o canal 2 no máximo dá para compensar até ~8,9 dB
const FADER1 = 0.6;
const MAX_QUIETER = 7; // o deck 2 nunca vem mais de 7 dB mais baixo (senão nem o fader no máximo resolve)

export function mount(root) {
  let level = 1;
  let running = false;
  let ready = false; // faixas prontas e tocando
  let trimDb = 0;
  let maxReduction = 0;
  let raf = null;
  let source = 'geradas';
  let contentDb = 0; // suas faixas: quanto o deck 2 já é mais alto que o deck 1 (LUFS do trecho)
  let ownInfo = '';

  const controls = h('div', { class: 'row' });
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const resultBox = h('div');
  root.append(
    h(
      'p',
      { class: 'muted' },
      'Músicas diferentes chegam com volumes diferentes. Se a próxima entrar mais alta, a pista leva um susto; se entrar mais baixa, a energia cai. A FLX2 não tem knob de ganho (trim), então o ajuste aqui é com o fader do canal. Com as faixas do app, os dois decks tocam a mesma faixa, mas o deck 2 vem com outro volume. Com as suas, são duas músicas suas, e o app mede o volume de cada uma (LUFS) para dar a nota. Use o crossfader para comparar (todo à esquerda = só o deck 1, todo à direita = só o deck 2) e mexa só no fader do canal 2 até os dois soarem iguais.',
    ),
    controls,
    status,
    resultBox,
  );

  function renderControls() {
    clear(controls).append(
      h(
        'select',
        { disabled: running, onchange: (e) => (level = Number(e.target.value)), 'aria-label': 'Nível' },
        Object.entries(LEVELS).map(([k, v]) => h('option', { value: k, selected: Number(k) === level }, v.nome)),
      ),
      sourceSelect(source, (v) => (source = v), { disabled: running, label: 'Minhas faixas' }),
      running ? h('button', { class: 'primary', disabled: !ready, onclick: () => finish(false) }, 'Terminei') : h('button', { class: 'primary', onclick: start }, 'Começar'),
      running ? h('button', { class: 'ghost', onclick: () => finish(true) }, 'Desistir') : null,
    );
  }

  async function start() {
    await engine.ensure();
    running = true;
    ready = false;
    renderControls();
    clear(resultBox);
    const L = LEVELS[level];
    const r = L.min + Math.random() * (L.max - L.min);
    // diferença que o aluno vai ouvir no começo (deck 2 em relação ao deck 1)
    const target = Math.random() < 0.5 ? r : -Math.min(r, MAX_QUIETER);
    const a = engine.deck(1);
    const b = engine.deck(2);
    contentDb = 0;
    ownInfo = '';
    if (source === 'minhas') {
      status.textContent = 'Abrindo e medindo as suas faixas…';
      const pair = await pickOwnPair({ needGrid: false });
      if (pair.error) {
        running = false;
        renderControls();
        status.textContent = pair.error;
        return;
      }
      const { tA, tB } = pair;
      let bufA;
      let bufB;
      try {
        bufA = await loadIntoDeck(a, tA);
        bufB = await loadIntoDeck(b, tB);
      } catch (e) {
        running = false;
        renderControls();
        status.textContent = e.message;
        return;
      }
      if (!running) return;
      // começa num trecho cheio (uns 32 tempos depois do primeiro "1"; sem BPM, em 1/4 da faixa)
      const startOf = (t, d) => (t.bpm ? ownStart(deckMeta(t), d.duration, 90).pos : Math.min(d.duration / 4, Math.max(0, d.duration - 90)));
      a.anchorPos = startOf(tA, a);
      b.anchorPos = startOf(tB, b);
      const lA = bufferLoudness(bufA, { start: a.anchorPos, dur: 60 });
      const lB = bufferLoudness(bufB, { start: b.anchorPos, dur: 60 });
      contentDb = Number.isFinite(lA) && Number.isFinite(lB) ? lB - lA : 0;
      ownInfo = tA.id === tB.id ? 'a mesma faixa sua nos dois decks' : `deck 1: ${fmt(lA, 1)} LUFS · deck 2: ${fmt(lB, 1)} LUFS (sem mexer em nada)`;
    } else {
      status.textContent = 'Gerando a faixa…';
      const bpm = Math.round((120 + Math.random() * 6) * 10) / 10;
      const plan = planTrack({ bpm, structure: 'loop', bars: 16, camelot: '8A', phraseCue: 'none' });
      const buf = await renderTrack(plan);
      if (!running) return;
      const loopEnd = plan.beats * plan.beatSec;
      a.load(buf, { bpm, loopTrack: true, loopEnd, title: 'Deck 1' });
      b.load(buf, { bpm, loopTrack: true, loopEnd, title: 'Deck 2' });
    }
    // ganho extra no deck 2 para chegar à diferença sorteada (nas suas faixas, descontando a diferença que já existe)
    trimDb = target - contentDb;
    if (window.__flx2) window.__flx2.debug = { volumeIgual: { startDb: target, contentDb } };
    for (const d of [a, b]) {
      d.setBaseRate(1);
      for (const band of ['hi', 'mid', 'low']) d.setEq(band, 0.5);
      d.setFilter(0.5);
    }
    a.setFader(FADER1);
    b.input.gain.value = Math.pow(10, trimDb / 20) * 0.6; // 0,6 = folga para não estourar o master
    a.input.gain.value = 0.6;
    // no simulado, o fader 2 começa numa posição aleatória para não dar a resposta
    if (getMode() === 'simulado') emitVirtual({ control: 'ch2.fader', action: 'change', value: 0.45 + Math.random() * 0.5 });
    enableRouting({ block: ['deck', 'ch1', 'master', 'smartfader', 'ch2.hi', 'ch2.mid', 'ch2.low', 'ch2.cfx', 'ch2.cue'] });
    a.play();
    b.play();
    ready = true;
    renderControls();
    virtual.highlight(['ch2.fader', 'crossfader']);
    maxReduction = 0;
    status.textContent = 'Compare com o crossfader e iguale com o fader do canal 2. Clique em "Terminei" quando soarem iguais.';
    const watch = () => {
      if (!running) return;
      maxReduction = Math.min(maxReduction, engine.limiterReduction());
      raf = requestAnimationFrame(watch);
    };
    watch();
  }

  function finish(gaveUp) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    const fader2 = engine.deck(2).faderValue;
    engine.stopAll();
    engine.deck(1).input.gain.value = 1;
    engine.deck(2).input.gain.value = 1;
    virtual.clearHighlight();
    renderControls();
    const startDb = trimDb + contentDb;
    if (gaveUp) {
      status.textContent = `O deck 2 estava ${fmt(Math.abs(startDb), 1)} dB ${startDb > 0 ? 'mais alto' : 'mais baixo'}.`;
      return;
    }
    const diff = volumeDiffDb({ trimDb: startDb, fader1: FADER1, fader2 });
    const score = volumeMatchScore(diff);
    const mode = getMode();
    addResult({ drill: 'volume-igual', drillName: 'Volume igual', score, mode, level, details: { trimDb, contentDb, faixas: source, fader2, diffDb: diff, limiterDb: maxReduction } });
    status.textContent = 'Resultado';
    const dir = diff > 0.25 ? 'mais alto' : diff < -0.25 ? 'mais baixo' : 'igual';
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(score)}` }, String(score)),
        h(
          'dl',
          { class: 'kv' },
          h('dt', {}, 'No começo'),
          h('dd', {}, `deck 2 ${fmt(Math.abs(startDb), 1)} dB ${startDb > 0 ? 'mais alto' : 'mais baixo'}`),
          h('dt', {}, 'No final'),
          h('dd', {}, Number.isFinite(diff) ? (dir === 'igual' ? 'praticamente igual' : `deck 2 ${fmt(Math.abs(diff), 1)} dB ${dir}`) : 'deck 2 sem som (fader embaixo)'),
          h('dt', {}, 'Fader do canal 2'),
          h('dd', {}, `${Math.round(fader2 * 100)}%`),
          ownInfo ? h('dt', {}, 'Suas faixas') : null,
          ownInfo ? h('dd', {}, ownInfo) : null,
        ),
        h(
          'p',
          { class: 'muted' },
          score >= 80
            ? 'Bom ouvido. Na pista, faça essa comparação no fone antes de soltar a faixa.'
            : 'Uma diferença de 3 dB já é perceptível. Compare várias vezes indo e voltando com o crossfader e faça ajustes pequenos.',
          maxReduction < -3 ? ' Atenção: em algum momento o volume total estourou o limitador do master.' : '',
        ),
      ),
    );
  }

  renderControls();
  return () => {
    running = false;
    cancelAnimationFrame(raf);
    if (engine.ready) {
      engine.deck(1).input.gain.value = 1;
      engine.deck(2).input.gain.value = 1;
    }
    virtual.clearHighlight();
  };
}
