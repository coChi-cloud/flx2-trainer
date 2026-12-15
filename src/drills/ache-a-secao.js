// Treino "Ache a seção" (módulo 3): numa faixa gerada com intro, groove, breakdown, build-up,
// drop e outro, aperte um pad quando cada parte começar. No nível 3, o pad diz qual parte é.
import { h, clear, scoreClass, fmt } from '../ui/dom.js';
import { bus } from '../events.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack, MINOR_KEYS } from '../audio/generator.js';
import { heardTime } from '../audio/timing.js';
import { enableRouting } from '../audio/routing.js';
import { sectionScore } from '../scoring/metrics.js';
import { addResult } from '../storage.js';
import { getMode } from '../input.js';

const LEVELS = {
  1: { nome: 'Nível 1 — prato no começo de cada parte + contador', crash: true, counter: true, type: false },
  2: { nome: 'Nível 2 — sem prato e sem contador', crash: false, counter: false, type: false },
  3: { nome: 'Nível 3 — sem ajuda, e o pad diz qual parte começou', crash: false, counter: false, type: true },
};

// pad de cada parte no nível 3
export const SECTION_PADS = { groove: 1, breakdown: 2, build: 3, drop: 4, outro: 5 };
const SECTION_INFO = {
  groove: 'Groove: entram a palma e o baixo, a música "anda".',
  breakdown: 'Breakdown: o bumbo some, ficam acordes e chimbal.',
  build: 'Build-up: a caixa acelera, a tensão sobe.',
  drop: 'Drop: volta tudo, a parte mais forte.',
  outro: 'Outro: só bumbo e chimbal de novo, pronto para mixar.',
};

export function mount(root) {
  let level = 1;
  let running = false;
  let plan = null;
  let taps = [];
  let raf = null;
  const deck = () => engine.deck(1);

  const controls = h('div', { class: 'row' });
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const counter = h('p', { class: 'muted' });
  const feedback = h('p', { class: 'muted' });
  const padHelp = h(
    'div',
    { class: 'card', hidden: true },
    h('h3', {}, 'Nível 3: um pad para cada parte'),
    h('ul', {}, Object.entries(SECTION_PADS).map(([name, pad]) => h('li', {}, `Pad ${pad} = ${SECTION_INFO[name]}`))),
  );
  const tapBtn = h('button', { class: 'primary', style: { fontSize: '1.2rem', padding: '16px 24px' }, disabled: true }, 'COMEÇOU UMA PARTE (pad ou espaço)');
  const resultBox = h('div');
  root.append(
    h(
      'p',
      { class: 'muted' },
      'Saber onde começa cada parte da música é o que diz quando mixar: a próxima faixa entra no começo de uma parte, nunca no meio. Ouça a faixa inteira e aperte um pad no "1" de cada parte nova (a intro não conta, porque é o começo). Dica: as partes mudam a cada 32 tempos (8 compassos); o build-up é a subida antes do drop.',
    ),
    controls,
    status,
    counter,
    padHelp,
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
      running ? h('button', { class: 'ghost', onclick: () => finish(true) }, 'Parar') : h('button', { class: 'primary', onclick: start }, 'Começar'),
    );
    padHelp.hidden = level !== 3;
  }

  async function start() {
    await engine.ensure();
    running = true;
    renderControls();
    clear(resultBox);
    feedback.textContent = '';
    status.textContent = 'Gerando a faixa…';
    const L = LEVELS[level];
    const bpm = 122 + Math.floor(Math.random() * 7);
    const key = MINOR_KEYS[Math.floor(Math.random() * MINOR_KEYS.length)];
    plan = planTrack({ bpm, structure: 'arranjo', camelot: key.camelot, sectionCrash: L.crash, phraseCue: 'none' });
    const buf = await renderTrack(plan);
    if (!running) return;
    enableRouting({ block: ['deck', 'ch', 'crossfader'] });
    const d = deck();
    d.load(buf, { bpm: plan.bpm, firstBeatSec: 0, title: 'Ache a seção' });
    d.setBaseRate(1);
    for (const b of ['hi', 'mid', 'low']) d.setEq(b, 0.5);
    d.setFilter(0.5);
    d.setFader(1);
    engine.deck(2).setFader(0);
    engine.setCrossfader(0);
    taps = [];
    tapBtn.disabled = false;
    status.textContent = 'Valendo! Ouça e aperte no começo de cada parte.';
    d.play();
    loop();
  }

  function bounds() {
    return plan.sections.filter((s) => s.name !== 'intro').map((s) => ({ name: s.name, label: s.label, startBeat: s.startBeat, pad: SECTION_PADS[s.name] }));
  }

  function loop() {
    if (!running) return;
    const d = deck();
    const beat = d.beatPosition();
    if (LEVELS[level].counter) {
      const bar = Math.floor(beat / 4);
      counter.textContent = `Compasso ${bar + 1} · tempo ${Math.floor(beat - bar * 4) + 1} · bloco de 8 compassos nº ${Math.floor(bar / 8) + 1}`;
    } else counter.textContent = '';
    if (!d.playing) return finish(false);
    raf = requestAnimationFrame(loop);
  }

  function tap(t, pad) {
    if (!running || !plan) return;
    const d = deck();
    const beat = d.beatAt(d.positionAt(heardTime(engine.ctx, t)));
    taps.push({ beat, pad });
    if (level === 1) {
      const near = bounds().find((b) => Math.abs(beat - b.startBeat) <= 2);
      feedback.textContent = near ? `✓ ${near.label}!` : '✗ Nenhuma parte começou aqui.';
    } else feedback.textContent = `${taps.length} toque(s).`;
  }

  const off = bus.on('control', (ev) => {
    const m = /^deck\d\.pad(\d)$/.exec(ev.control);
    if (m && ev.action === 'press') tap(ev.t, Number(m[1]));
  });
  const onKey = (e) => {
    if (e.code === 'Space' && running && level !== 3) {
      e.preventDefault();
      if (!e.repeat) tap(e.timeStamp, 0);
    }
  };
  window.addEventListener('keydown', onKey);
  tapBtn.addEventListener('pointerdown', (e) => level !== 3 && tap(e.timeStamp, 0));

  function finish(stopped) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    deck().pause();
    tapBtn.disabled = true;
    renderControls();
    if (stopped) {
      status.textContent = 'Treino interrompido.';
      return;
    }
    const sc = sectionScore(taps, bounds(), plan.beatSec, { needType: LEVELS[level].type });
    addResult({ drill: 'ache-a-secao', drillName: 'Ache a seção', score: sc.score, mode: getMode(), level, details: { hits: sc.hits, total: sc.total, extras: sc.extras } });
    status.textContent = 'Fim!';
    const labels = Object.fromEntries(plan.sections.map((s) => [s.name, s.label]));
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(sc.score)}` }, `${sc.score}`),
        h('p', {}, `Achou ${sc.hits} de ${sc.total} partes${sc.extras ? ` e tocou ${sc.extras} vez(es) fora de hora` : ''}.`),
        h(
          'ul',
          {},
          sc.per.map((p) =>
            h(
              'li',
              {},
              `${labels[p.name]} (tempo ${plan.sections.find((s) => s.name === p.name).startBeat + 1}): `,
              p.hit ? `✓ ${Math.abs(Math.round(p.errMs))} ms ${p.errMs < -5 ? 'adiantado' : p.errMs > 5 ? 'atrasado' : 'no tempo'}${p.typeOk ? '' : ' · pad errado'}` : '✗ não achou',
              h('span', { class: 'muted small' }, ` — ${SECTION_INFO[p.name]}`),
            ),
          ),
        ),
      ),
    );
  }

  renderControls();
  return () => {
    running = false;
    cancelAnimationFrame(raf);
    off();
    window.removeEventListener('keydown', onKey);
    deck()?.pause?.();
  };
}
