// Treino "Segura a deriva": as faixas começam juntas, o deck 2 vai saindo do tempo aos poucos
// e você mantém o encaixe com o TEMPO e o JOG do deck 2, de ouvido.
import { h, clear, scoreClass, fmt, toast } from '../ui/dom.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack } from '../audio/generator.js';
import { enableRouting } from '../audio/routing.js';
import { driftScore, wrapPhase } from '../scoring/metrics.js';
import { addResult, getSettings } from '../storage.js';
import { getMode } from '../input.js';
import { preparePositions, valueOf, sourceSelect, pickOwnPair, ownStart } from './common.js';
import { loadIntoDeck, deckMeta } from '../library/tracks.js';

const LEVELS = {
  1: { nome: 'Nível 1 — deriva pequena (até 0,3%), 60 s, medidor de fase', max: 0.003, secs: 60, meter: true },
  2: { nome: 'Nível 2 — deriva média (até 0,6%), 75 s, sem ajuda visual', max: 0.006, secs: 75, meter: false },
  3: { nome: 'Nível 3 — deriva grande (até 1%), 90 s, sem ajuda visual', max: 0.01, secs: 90, meter: false },
};

export function mount(root) {
  let level = 1;
  let running = false;
  let raf = null;
  let samples = [];
  let t0 = 0;
  let lastT = 0;
  let nextDriftAt = 0;
  let plan = null;
  let source = 'geradas';
  let ratio = 1; // BPM do deck 1 ÷ BPM do deck 2 (suas faixas): a deriva é medida a partir daí
  let drifting = false;

  const controls = h('div', { class: 'row' });
  const gate = h('div');
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const phase = h('div', { class: 'phase', style: { display: 'none' } }, h('div', { class: 'center' }), h('div', { class: 'dot' }));
  const stats = h('div', { class: 'stats' });
  const resultBox = h('div');
  root.append(
    h(
      'p',
      { class: 'muted' },
      'As duas faixas começam encaixadas. Depois de alguns segundos, o deck 2 começa a "escorregar": fica um pouco mais rápido ou mais lento, e a velocidade muda de tempos em tempos. Ouça quando os bumbos começarem a se separar e corrija: um toque no JOG do deck 2 para voltar a fase e um ajuste fino no TEMPO do deck 2 para parar a deriva. Na pista, é isso que acontece quando o BPM está quase igual, mas não exatamente.',
    ),
    controls,
    gate,
    status,
    phase,
    stats,
    resultBox,
  );

  function renderControls() {
    clear(controls).append(
      h(
        'select',
        { disabled: running, onchange: (e) => (level = Number(e.target.value)), 'aria-label': 'Nível' },
        Object.entries(LEVELS).map(([k, v]) => h('option', { value: k, selected: Number(k) === level }, v.nome)),
      ),
      sourceSelect(source, (v) => (source = v), { disabled: running }),
      running ? h('button', { class: 'ghost', onclick: () => finish(true) }, 'Parar') : h('button', { class: 'primary', onclick: start }, 'Começar'),
    );
  }

  async function start() {
    const ok = await preparePositions(gate, [{ control: 'deck2.tempo', value: 0.5, tol: 0.03, label: 'TEMPO do deck 2 no centro (0%)' }]);
    if (!ok) return;
    await engine.ensure();
    running = true;
    renderControls();
    clear(resultBox);
    const a = engine.deck(1);
    const b = engine.deck(2);
    const L0 = LEVELS[level];
    ratio = 1;
    if (source === 'minhas') {
      status.textContent = 'Abrindo as suas faixas…';
      const pair = await pickOwnPair({ needGrid: true });
      if (pair.error) {
        running = false;
        renderControls();
        status.textContent = pair.error;
        return;
      }
      const { tA, tB } = pair;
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
      // as duas começam num "1", no mesmo BPM (o do deck 1)
      const sA = ownStart(deckMeta(tA), a.duration, L0.secs + 15);
      const sB = ownStart(deckMeta(tB), b.duration, L0.secs + 15, sA.bar);
      a.anchorPos = sA.pos;
      b.anchorPos = sB.pos;
      ratio = tA.bpm / tB.bpm;
      plan = { bpm: tA.bpm, beatSec: 60 / tA.bpm, own: tA.id === tB.id ? 'a mesma faixa sua nos dois decks' : 'duas faixas suas' };
    } else {
      status.textContent = 'Gerando as faixas…';
      const bpm = Math.round((120 + Math.random() * 8) * 10) / 10;
      plan = planTrack({ bpm, structure: 'loop', bars: 16, camelot: '8A', phraseCue: 'none' });
      const buf = await renderTrack(plan);
      if (!running) return;
      const loopEnd = plan.beats * plan.beatSec;
      a.load(buf, { bpm, loopTrack: true, loopEnd, title: 'Referência' });
      b.load(buf, { bpm, loopTrack: true, loopEnd, title: 'Deck 2' });
    }
    enableRouting({
      block: ['deck1', 'ch', 'crossfader', 'deck2.pad', 'deck2.play', 'deck2.cue'],
      onSync: () => toast('O SYNC fica desligado neste treino: é de ouvido!', 'warn'),
    });
    for (const d of [a, b]) {
      for (const band of ['hi', 'mid', 'low']) d.setEq(band, 0.5);
      d.setFilter(0.5);
      d.setFader(0.85);
    }
    // o deck 2 soa um pouco mais "fino" para dar para distinguir os bumbos
    b.setEq('low', 0.42);
    b.setEq('hi', 0.62);
    engine.setCrossfader(0.5, 'suave');
    const s = getSettings();
    a.setBaseRate(1);
    b.setTempoValue(valueOf('deck2.tempo'), { range: s.tempoRange, downIsFaster: s.tempoDownIsFaster });
    // compensa um tempo que não esteja exatamente no centro: a deriva parte de BPM igual
    b.setBaseRate(1);
    b.setDrift(ratio - 1);
    drifting = false;
    a.play();
    b.play();
    samples = [];
    t0 = performance.now();
    lastT = t0;
    nextDriftAt = t0 + 5000;
    phase.style.display = LEVELS[level].meter ? '' : 'none';
    status.textContent = 'Segure o encaixe! A deriva começa em alguns segundos.';
    loop();
  }

  function phaseMs() {
    const a = engine.deck(1);
    const b = engine.deck(2);
    const now = engine.ctx.currentTime;
    return wrapPhase(b.beatPosition(now) - a.beatPosition(now)) * plan.beatSec * 1000;
  }

  function loop() {
    if (!running) return;
    const now = performance.now();
    const dt = (now - lastT) / 1000;
    lastT = now;
    const L = LEVELS[level];
    if (now >= nextDriftAt) {
      if (!drifting) status.textContent = 'O deck 2 está escorregando. Mantenha o encaixe!';
      drifting = true;
      const mag = (0.3 + Math.random() * 0.7) * L.max;
      engine.deck(2).setDrift(ratio * (1 + mag * (Math.random() < 0.5 ? -1 : 1)) - 1);
      nextDriftAt = now + 6000 + Math.random() * 6000;
    }
    const ph = phaseMs();
    if (now - t0 > 5000) samples.push({ dt, phaseMs: ph });
    if (L.meter) {
      const dot = phase.querySelector('.dot');
      dot.style.left = `${50 + (ph / (plan.beatSec * 1000)) * 100}%`;
      dot.classList.toggle('good', Math.abs(ph) <= 20);
    }
    const left = Math.max(0, L.secs - (now - t0) / 1000);
    clear(stats).append(h('div', {}, h('div', { class: 'lbl' }, 'Tempo restante'), h('div', { class: 'val' }, `${Math.ceil(left)} s`)));
    if (left <= 0) return finish(false);
    raf = requestAnimationFrame(loop);
  }

  function finish(stopped) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    engine.stopAll();
    renderControls();
    if (stopped) {
      status.textContent = 'Treino interrompido.';
      return;
    }
    const sc = driftScore(samples);
    const mode = getMode();
    addResult({ drill: 'segura-a-deriva', drillName: 'Segura a deriva', score: sc.score, mode, level, details: { ...sc, bpm: plan.bpm, faixas: source } });
    status.textContent = 'Fim!';
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(sc.score)}` }, String(sc.score)),
        h('p', {}, `Em fase ${Math.round(sc.inSyncPct * 100)}% do tempo · perdeu o encaixe ${sc.losses} vez(es) · erro médio ${Math.round(sc.meanAbsMs)} ms · ${fmt(plan.bpm, 1)} BPM${plan.own ? ` · ${plan.own}` : ''}`),
        h(
          'p',
          { class: 'muted' },
          sc.losses > 2
            ? 'Você percebeu a deriva tarde. Preste atenção no bumbo "dobrado" (flam): ele é o primeiro sinal de que as faixas estão se separando.'
            : sc.inSyncPct < 0.7
              ? 'Corrigiu, mas a fase ficou um pouco solta. Depois de voltar a fase com o jog, mexa um pouquinho no TEMPO para a deriva parar.'
              : 'Ótimo controle. Suba de nível.',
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
