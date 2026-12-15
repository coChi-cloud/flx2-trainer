// Treino "Beatmatch de ouvido": igualar o deck 2 ao deck 1 só com tempo slider e jog.
import { h, clear, scoreClass, fmt, toast } from '../ui/dom.js';
import { controlState } from '../events.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack } from '../audio/generator.js';
import { enableRouting } from '../audio/routing.js';
import { beatmatchScore, wrapPhase } from '../scoring/metrics.js';
import { addResult, getSettings } from '../storage.js';
import { getMode, emitVirtual } from '../input.js';
import { griddedTracks, loadIntoDeck, deckMeta } from '../library/tracks.js';

const LEVELS = {
  1: { nome: 'Nível 1 — diferença de 2 a 3% e medidor de fase na tela', min: 2, max: 3, meter: true },
  2: { nome: 'Nível 2 — diferença de 3 a 5%, sem ajuda visual', min: 3, max: 5, meter: false },
  3: { nome: 'Nível 3 — diferença de 4 a 6%, sem ajuda visual', min: 4, max: 6, meter: false },
};

export function mount(root) {
  let level = 1;
  let running = false;
  let ready = false; // faixas prontas e tocando
  let startedAt = 0;
  let planA = null;
  let planB = null;
  let raf = null;
  let source = 'geradas';

  const controls = h('div', { class: 'row' });
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const timer = h('div', { class: 'stats' });
  const phase = h('div', { class: 'phase', style: { display: 'none' } }, h('div', { class: 'center' }), h('div', { class: 'dot' }));
  const resultBox = h('div');
  root.append(
    h(
      'p',
      { class: 'muted' },
      'O deck 1 é a referência e não muda. O deck 2 começa mais rápido ou mais lento e fora de fase. Use o TEMPO do deck 2 para igualar a velocidade e o JOG do deck 2 para encaixar os bumbos. Quando os dois bumbos soarem como um só por vários compassos, clique em "Terminei". O SYNC fica desligado neste treino.',
    ),
    h(
      'p',
      { class: 'muted small' },
      'Dica: primeiro descubra se o deck 2 está correndo na frente (acelera) ou ficando para trás (atrasa). Mexa o tempo aos poucos; use o jog só para corrigir a fase depois que a velocidade estiver quase igual.',
    ),
    controls,
    status,
    phase,
    timer,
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
        { disabled: running, onchange: (e) => (source = e.target.value), 'aria-label': 'Faixas' },
        h('option', { value: 'geradas', selected: source === 'geradas' }, 'Faixas geradas pelo app'),
        h('option', { value: 'minhas', selected: source === 'minhas' }, 'Minhas faixas (grade conferida)'),
      ),
      running ? h('button', { class: 'primary', disabled: !ready, onclick: () => finish(false) }, 'Terminei') : h('button', { class: 'primary', onclick: start }, 'Começar'),
      running ? h('button', { class: 'ghost', onclick: () => finish(true) }, 'Desistir') : null,
    );
  }

  async function start() {
    // o treino começa com o TEMPO do deck 2 no centro (0%)
    const cur = typeof controlState.get('deck2.tempo') === 'number' ? controlState.get('deck2.tempo') : 0.5;
    if (Math.abs(cur - 0.5) > 0.03) {
      if (getMode() === 'simulado') emitVirtual({ control: 'deck2.tempo', action: 'change', value: 0.5 });
      else {
        status.textContent = 'Antes de começar, coloque o TEMPO do deck 2 no centro (0%). Depois clique em Começar de novo.';
        return;
      }
    }
    await engine.ensure();
    running = true;
    ready = false;
    renderControls();
    clear(resultBox);
    status.textContent = source === 'minhas' ? 'Abrindo as suas faixas…' : 'Gerando as faixas…';
    const L = LEVELS[level];
    const pct = (L.min + Math.random() * (L.max - L.min)) * (Math.random() < 0.5 ? -1 : 1);
    const s = getSettings();
    const a = engine.deck(1);
    const b = engine.deck(2);
    if (source === 'minhas') {
      // suas faixas: o deck 2 ganha um desvio extra (deriva fixa) para chegar ao desafio do nível
      const all = await griddedTracks().catch(() => []);
      if (!all.length) {
        running = false;
        renderControls();
        status.textContent = 'Nenhuma faixa sua com a grade conferida. Abra a Biblioteca, arraste músicas e confira a grade de pelo menos uma.';
        return;
      }
      const tA = all[Math.floor(Math.random() * all.length)];
      const near = all.filter((t) => t.id !== tA.id && Math.abs(t.bpm / tA.bpm - 1) < 0.05);
      const tB = near.length ? near[Math.floor(Math.random() * near.length)] : tA;
      try {
        await loadIntoDeck(a, tA);
        await loadIntoDeck(b, tB);
      } catch (e) {
        running = false;
        renderControls();
        status.textContent = e.message;
        return;
      }
      if (!running) return;
      const bpmA = tA.bpm;
      const startB = bpmA * (1 + pct / 100);
      b.setDrift(startB / tB.bpm - 1);
      planA = { bpm: bpmA };
      planB = { bpm: Math.round(startB * 10) / 10 };
      // começa as duas uns 32 tempos depois do primeiro "1", para pular a intro curta
      const mA = deckMeta(tA);
      const mB = deckMeta(tB);
      a.anchorPos = Math.min(mA.firstBeatSec + 32 * (60 / tA.bpm), a.duration / 3);
      b.anchorPos = Math.min(mB.firstBeatSec + 32 * (60 / tB.bpm), b.duration / 3) + (0.25 + Math.random() * 0.25) * (60 / tB.bpm);
    } else {
      const bpmA = Math.round((120 + Math.random() * 8) * 10) / 10;
      const bpmB = Math.round(bpmA * (1 + pct / 100) * 10) / 10;
      planA = planTrack({ bpm: bpmA, structure: 'loop', bars: 16, camelot: '8A', phraseCue: 'none' });
      planB = planTrack({ bpm: bpmB, structure: 'loop', bars: 16, camelot: '8A', phraseCue: 'none' });
      const [bufA, bufB] = await Promise.all([renderTrack(planA), renderTrack(planB)]);
      if (!running) return;
      // faixas em loop: corta a cauda de 1,5 s para o loop ficar contínuo
      a.load(bufA, { bpm: bpmA, loopTrack: true, loopEnd: planA.beats * planA.beatSec, title: 'Referência' });
      b.load(bufB, { bpm: bpmB, loopTrack: true, loopEnd: planB.beats * planB.beatSec, title: 'Deck 2' });
      // deck 2 entra deslocado entre 1/4 e 1/2 tempo
      b.anchorPos = (0.25 + Math.random() * 0.25) * (60 / bpmB);
    }
    // o deck 1 e o mixer ficam fixos; só tempo, jog e transporte do deck 2 respondem
    enableRouting({
      block: ['deck1', 'ch', 'crossfader', 'deck2.pad'],
      onSync: () => toast('O SYNC fica desligado neste treino: é de ouvido!', 'warn'),
    });
    for (const d of [a, b]) {
      for (const band of ['hi', 'mid', 'low']) d.setEq(band, 0.5);
      d.setFilter(0.5);
      d.setFader(0.85);
    }
    engine.setCrossfader(0.5, 'suave');
    a.setBaseRate(1);
    const tempoV = typeof controlState.get('deck2.tempo') === 'number' ? controlState.get('deck2.tempo') : 0.5;
    b.setTempoValue(tempoV, { range: s.tempoRange, downIsFaster: s.tempoDownIsFaster });
    a.play();
    b.play();
    ready = true;
    renderControls();
    phase.style.display = L.meter ? '' : 'none';
    status.textContent = 'Iguale o deck 2 ao deck 1. Clique em "Terminei" quando os bumbos estiverem juntos.';
    startedAt = performance.now();
    loop();
  }

  function phaseBeats() {
    const a = engine.deck(1);
    const b = engine.deck(2);
    const now = engine.ctx.currentTime;
    return wrapPhase(b.beatPosition(now) - a.beatPosition(now));
  }

  function loop() {
    if (!running) return;
    const secs = (performance.now() - startedAt) / 1000;
    clear(timer).append(h('div', {}, h('div', { class: 'lbl' }, 'Tempo'), h('div', { class: 'val' }, `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`)));
    if (LEVELS[level].meter) {
      const ph = phaseBeats();
      const dot = phase.querySelector('.dot');
      dot.style.left = `${50 + ph * 100}%`;
      dot.classList.toggle('good', Math.abs(ph) < 0.04);
    }
    raf = requestAnimationFrame(loop);
  }

  function finish(gaveUp) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    const a = engine.deck(1);
    const b = engine.deck(2);
    const ph = a.playing && b.playing ? phaseBeats() : 0.5;
    const seconds = (performance.now() - startedAt) / 1000;
    const bpmAeff = a.bpm;
    const bpmBeff = b.bpm;
    engine.stopAll();
    renderControls();
    if (gaveUp) {
      status.textContent = `Treino encerrado. O deck 2 estava em ${fmt(planB.bpm, 1)} BPM e o deck 1 em ${fmt(planA.bpm, 1)} BPM.`;
      return;
    }
    const sc = beatmatchScore({ bpmA: bpmAeff, bpmB: bpmBeff, phaseBeats: ph, beatSec: 60 / bpmAeff, seconds });
    const mode = getMode();
    addResult({
      drill: 'beatmatch',
      drillName: 'Beatmatch de ouvido',
      score: sc.score,
      mode,
      level,
      details: { bpmA: bpmAeff, bpmBOriginal: planB.bpm, bpmBFinal: bpmBeff, bpmErr: sc.bpmErr, phaseMs: sc.phaseMs, seconds },
    });
    status.textContent = 'Resultado';
    const dir = sc.phaseMs > 3 ? 'adiantado' : sc.phaseMs < -3 ? 'atrasado' : 'no ponto';
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(sc.score)}` }, `${sc.score}`),
        h(
          'dl',
          { class: 'kv' },
          h('dt', {}, 'Deck 1 (referência)'),
          h('dd', {}, `${fmt(bpmAeff, 2)} BPM`),
          h('dt', {}, 'Deck 2 no começo'),
          h('dd', {}, `${fmt(planB.bpm, 1)} BPM (${planB.bpm > planA.bpm ? '+' : ''}${fmt(((planB.bpm - planA.bpm) / planA.bpm) * 100, 1)}%)`),
          h('dt', {}, 'Deck 2 no final'),
          h('dd', {}, `${fmt(bpmBeff, 2)} BPM (erro de ${sc.bpmErr > 0 ? '+' : ''}${fmt(sc.bpmErr, 2)} BPM)`),
          h('dt', {}, 'Fase'),
          h('dd', {}, `${Math.abs(Math.round(sc.phaseMs))} ms ${dir}`),
          h('dt', {}, 'Tempo gasto'),
          h('dd', {}, `${Math.round(seconds)} s`),
        ),
        h(
          'p',
          { class: 'muted' },
          Math.abs(sc.bpmErr) > 0.3
            ? 'A velocidade ainda estava diferente: com o tempo, os bumbos iriam se separar de novo. Ajuste o tempo até a fase parar de "andar".'
            : Math.abs(sc.phaseMs) > 40
              ? 'A velocidade ficou boa, mas a fase não: dê toques curtos no jog até os bumbos virarem um só.'
              : 'Ótimo encaixe.',
        ),
      ),
    );
  }

  renderControls();
  return () => {
    running = false;
    cancelAnimationFrame(raf);
  };
}
