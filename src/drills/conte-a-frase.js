// Treino "Conte a frase": aperte um pad no primeiro tempo de cada frase.
import { h, clear, scoreClass, fmt, toast } from '../ui/dom.js';
import { bus } from '../events.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack, MINOR_KEYS } from '../audio/generator.js';
import { heardTime } from '../audio/timing.js';
import { enableRouting } from '../audio/routing.js';
import { phraseTapScore } from '../scoring/metrics.js';
import { addResult } from '../storage.js';
import { getMode } from '../input.js';

const LEVELS = {
  1: { nome: 'Nível 1 — prato no começo da frase + contador na tela', cue: 'crash', counter: true },
  2: { nome: 'Nível 2 — virada de caixa antes da frase, sem contador', cue: 'fill', counter: false },
  3: { nome: 'Nível 3 — só as mudanças do arranjo', cue: 'none', counter: false },
};
const PHRASES = { 8: 12, 16: 8, 32: 6 };

export function mount(root) {
  let level = 1;
  let phraseBeats = 16;
  let running = false;
  let plan = null;
  let taps = [];
  let raf = null;
  const deck = () => engine.deck(1);

  const controls = h('div', { class: 'row' });
  const counter = h('div', { class: 'prompt' }, 'Escolha as opções e clique em Começar.');
  const beatbar = h('div', { class: 'beatbar' });
  const feedback = h('p', { class: 'muted' });
  const tapBtn = h('button', { class: 'primary', style: { fontSize: '1.3rem', padding: '18px 28px' }, disabled: true }, 'TOQUE (pad ou espaço)');
  const resultBox = h('div');
  root.append(
    h(
      'p',
      { class: 'muted' },
      'Uma frase é um bloco de tempos (8, 16 ou 32) em que a música costuma mudar alguma coisa no começo do bloco seguinte. Conte "1, 2, 3, 4" junto com o bumbo e toque em qualquer pad no tempo 1 de cada frase nova. A primeira frase é só para você entrar na contagem.',
    ),
    controls,
    counter,
    beatbar,
    h('div', { class: 'row' }, tapBtn),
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
      h(
        'select',
        { disabled: running, onchange: (e) => (phraseBeats = Number(e.target.value)), 'aria-label': 'Tamanho da frase' },
        [8, 16, 32].map((b) => h('option', { value: b, selected: b === phraseBeats }, `Frases de ${b} tempos`)),
      ),
      running ? h('button', { class: 'ghost', onclick: () => finish(true) }, 'Parar') : h('button', { class: 'primary', onclick: start }, 'Começar'),
    );
  }

  async function start() {
    await engine.ensure();
    running = true;
    renderControls();
    clear(resultBox);
    counter.textContent = 'Gerando a faixa…';
    const bpm = Math.round((120 + Math.random() * 6) * 10) / 10;
    const key = MINOR_KEYS[Math.floor(Math.random() * MINOR_KEYS.length)];
    plan = planTrack({ bpm, structure: 'phrases', phraseBeats, phrases: PHRASES[phraseBeats], phraseCue: LEVELS[level].cue, camelot: key.camelot });
    const buffer = await renderTrack(plan);
    if (!running) return;
    // o treino controla o áudio sozinho: nada da FLX2 mexe no som aqui
    enableRouting({ block: ['deck', 'ch', 'crossfader'] });
    const d = deck();
    d.load(buffer, { bpm: plan.bpm, firstBeatSec: 0, title: 'Conte a frase' });
    d.setBaseRate(1);
    for (const b of ['hi', 'mid', 'low']) d.setEq(b, 0.5);
    d.setFilter(0.5);
    d.setFader(1);
    engine.setCrossfader(0);
    taps = [];
    buildBeatbar();
    tapBtn.disabled = false;
    feedback.textContent = '';
    counter.textContent = 'Valendo!';
    d.play();
    loop();
  }

  function buildBeatbar() {
    clear(beatbar);
    beatbar.style.gridTemplateColumns = `repeat(${Math.min(phraseBeats, 32)}, 1fr)`;
    for (let i = 0; i < phraseBeats; i++) beatbar.append(h('div', { class: `cell ${i % 4 === 0 ? 'bar' : ''} ${i === 0 ? 'phrase' : ''}` }));
    beatbar.style.display = LEVELS[level].counter ? '' : 'none';
  }

  function loop() {
    if (!running) return;
    const d = deck();
    const beat = d.beatPosition();
    const phrase = Math.floor(beat / phraseBeats);
    const inPhrase = Math.floor(beat - phrase * phraseBeats);
    if (LEVELS[level].counter) {
      counter.textContent = `Frase ${phrase + 1} · tempo ${inPhrase + 1} de ${phraseBeats}`;
      [...beatbar.children].forEach((c, i) => c.classList.toggle('on', i === inPhrase));
    } else {
      counter.textContent = `Ouvindo… (${PHRASES[phraseBeats]} frases)`;
    }
    if (!d.playing && d.position() >= plan.beats * plan.beatSec - 0.05) return finish(false);
    if (!d.playing && running) return finish(false);
    raf = requestAnimationFrame(loop);
  }

  function tap(t) {
    if (!running || !plan) return;
    const d = deck();
    const at = heardTime(engine.ctx, t);
    const beat = d.beatAt(d.positionAt(at));
    taps.push(beat);
    const nearest = Math.round(beat / phraseBeats) * phraseBeats;
    const errMs = (beat - nearest) * plan.beatSec * 1000;
    if (nearest > 0 && Math.abs(beat - nearest) <= 1) {
      feedback.textContent = `✓ ${Math.abs(Math.round(errMs))} ms ${errMs < -5 ? 'adiantado' : errMs > 5 ? 'atrasado' : 'no tempo'}`;
    } else {
      feedback.textContent = '✗ fora do começo de uma frase';
    }
  }

  const offPad = bus.on('control', (ev) => {
    if (ev.action === 'press' && /^deck\d\.pad\d$/.test(ev.control)) tap(ev.t);
  });
  const onKey = (e) => {
    if (e.code === 'Space' && running) {
      e.preventDefault();
      if (!e.repeat) tap(e.timeStamp);
    }
  };
  window.addEventListener('keydown', onKey);
  tapBtn.addEventListener('pointerdown', (e) => tap(e.timeStamp));

  function finish(stopped) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    deck().pause();
    tapBtn.disabled = true;
    renderControls();
    if (stopped) {
      counter.textContent = 'Treino interrompido.';
      return;
    }
    const starts = plan.phrases.slice(1);
    const sc = phraseTapScore(taps, starts, plan.beatSec, 1);
    const mode = getMode();
    addResult({ drill: 'conte-a-frase', drillName: 'Conte a frase', score: sc.score, mode, level, details: { phraseBeats, bpm: plan.bpm, ...sc, errorsMs: undefined } });
    counter.textContent = 'Fim!';
    const tendency = sc.meanMs === null ? '' : sc.meanMs < -15 ? 'Você tende a se adiantar.' : sc.meanMs > 15 ? 'Você tende a atrasar.' : 'Sem tendência de adiantar ou atrasar.';
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(sc.score)}` }, `${sc.score}`),
        h(
          'p',
          {},
          `${sc.hits} de ${sc.total} frases · erro médio ${sc.meanAbsMs === null ? '—' : `${Math.round(sc.meanAbsMs)} ms`} · ${sc.extras} toques fora · ${fmt(plan.bpm, 1)} BPM`,
        ),
        h('p', { class: 'muted' }, tendency, ' Se o erro médio passar de 60 ms em todos os níveis, refaça a calibração em Ajustes.'),
      ),
    );
    if (sc.score >= 80 && level < 3) toast('Mandou bem. Tente o próximo nível.', 'info');
  }

  renderControls();
  return () => {
    offPad();
    window.removeEventListener('keydown', onKey);
    running = false;
    cancelAnimationFrame(raf);
  };
}
