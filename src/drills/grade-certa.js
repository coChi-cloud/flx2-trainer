// Treino "Grade certa" (módulo 2): o app toca uma faixa com BPM e primeiro tempo escondidos.
// Você acha o BPM no tap tempo, marca o "1" e ajusta a grade em cima da forma de onda,
// como no editor de grade do rekordbox. A nota sai do erro de BPM, da fase e do compasso.
import { h, clear, scoreClass, fmt } from '../ui/dom.js';
import { bus } from '../events.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack, MINOR_KEYS } from '../audio/generator.js';
import { heardTime } from '../audio/timing.js';
import { enableRouting } from '../audio/routing.js';
import { tapTempo } from '../audio/analysis.js';
import { gridErrors, gridScore } from '../scoring/metrics.js';
import { addResult } from '../storage.js';
import { getMode } from '../input.js';
import { Waveform } from '../ui/waveform.js';

const LEVELS = {
  1: { nome: 'Nível 1 — BPM inteiro, começa no "1", com forma de onda', half: false, pickup: false, wave: true },
  2: { nome: 'Nível 2 — BPM quebrado, começa fora do "1", com forma de onda', half: true, pickup: true, wave: true },
  3: { nome: 'Nível 3 — como o 2, sem forma de onda (só ouvido)', half: true, pickup: true, wave: false },
};

export function mount(root) {
  let level = 1;
  let running = false;
  let ready = false;
  let plan = null;
  let real = null;
  let taps = [];
  let userBpm = null;
  let downbeat = null;
  let raf = null;
  const deck = () => engine.deck(1);
  const wave = new Waveform({ height: 130 });

  const controls = h('div', { class: 'row' });
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const bpmShow = h('div', { class: 'bigstat' }, '—');
  const bpmInput = h('input', { type: 'number', step: '0.01', min: '60', max: '200', 'aria-label': 'BPM', style: { width: '110px' } });
  const tapInfo = h('p', { class: 'muted small' }, 'Toque no tempo (pad 1, espaço ou o botão) com a música tocando. Quanto mais toques, mais preciso.');
  const dbInfo = h('p', { class: 'muted small' }, 'Depois, com a música tocando, aperte "Marcar o 1" (ou o pad 2) no primeiro tempo de um compasso.');
  const work = h('div', { class: 'card', hidden: true });
  const resultBox = h('div');

  root.append(
    h(
      'p',
      { class: 'muted' },
      'A grade (beatgrid) é a régua que o rekordbox desenha em cima da música, uma linha por batida e uma linha mais forte em cada "1". Se ela estiver errada, o SYNC, os loops e os hot cues ficam fora do tempo. Aqui você monta a grade de uma faixa sozinho: descubra o BPM batendo junto (tap tempo), marque onde cai o "1" e ajuste até as linhas caírem em cima dos bumbos. O BPM e o começo verdadeiros só aparecem no fim.',
    ),
    controls,
    status,
    work,
    resultBox,
  );

  const btn = (label, fn, cls = '') => h('button', { class: cls, onclick: fn, disabled: !running }, label);

  function renderControls() {
    clear(controls).append(
      h(
        'select',
        { disabled: running, onchange: (e) => (level = Number(e.target.value)), 'aria-label': 'Nível' },
        Object.entries(LEVELS).map(([k, v]) => h('option', { value: k, selected: Number(k) === level }, v.nome)),
      ),
      running
        ? h('button', { class: 'primary', disabled: !ready || !userBpm || downbeat === null, onclick: () => finish(false) }, 'Terminei')
        : h('button', { class: 'primary', onclick: start }, 'Começar'),
      running ? h('button', { class: 'ghost', onclick: () => finish(true) }, 'Desistir') : null,
    );
  }

  function renderWork() {
    clear(work).append(
      h(
        'div',
        { class: 'row', style: { alignItems: 'center' } },
        btn('▶/❚❚ Tocar/pausar', () => deck().togglePlay()),
        btn('⏮ Voltar ao começo', () => deck().seek(0)),
        h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: clickOn, onchange: (e) => (clickOn = e.target.checked) }), ' Clique na minha grade (o "1" mais agudo)'),
      ),
      LEVELS[level].wave ? wave.canvas : h('p', { class: 'muted' }, 'Nível 3: sem forma de onda. Confira a grade de ouvido ligando o clique acima.'),
      h('h3', {}, '1. BPM'),
      h('div', { class: 'row', style: { alignItems: 'center' } }, bpmShow, btn('TAP', tapNow, 'primary'), btn('Zerar toques', () => ((taps = []), updateBpm(null)))),
      tapInfo,
      h(
        'div',
        { class: 'row' },
        btn('−1', () => nudgeBpm(-1)),
        btn('−0,1', () => nudgeBpm(-0.1)),
        bpmInput,
        btn('+0,1', () => nudgeBpm(0.1)),
        btn('+1', () => nudgeBpm(1)),
        btn('÷2', () => userBpm && updateBpm(userBpm / 2)),
        btn('×2', () => userBpm && updateBpm(userBpm * 2)),
      ),
      h('h3', {}, '2. Onde cai o "1"'),
      h('div', { class: 'row' }, btn('Marcar o 1 (pad 2)', markNow, 'primary')),
      dbInfo,
      h(
        'div',
        { class: 'row' },
        btn('◄ 1 tempo', () => shiftDownbeat(-1, 'beat')),
        btn('◄ 5 ms', () => shiftDownbeat(-0.005)),
        btn('5 ms ►', () => shiftDownbeat(0.005)),
        btn('1 tempo ►', () => shiftDownbeat(1, 'beat')),
      ),
    );
    bpmInput.disabled = !running;
  }

  bpmInput.addEventListener('change', () => {
    const v = Number(bpmInput.value);
    if (v >= 60 && v <= 200) updateBpm(v);
  });

  function updateBpm(v) {
    userBpm = v === null ? null : Math.round(v * 100) / 100;
    bpmShow.textContent = userBpm ? fmt(userBpm, 2) : '—';
    bpmInput.value = userBpm ? userBpm.toFixed(2) : '';
    renderControls();
  }

  function nudgeBpm(d) {
    updateBpm((userBpm || 120) + d);
  }

  // posição (em s da faixa) que você estava ouvindo no momento do toque
  function posOfEvent(t) {
    return deck().positionAt(heardTime(engine.ctx, t));
  }

  function tapNow(t = performance.now()) {
    if (!running || !ready || !deck().playing) return;
    taps.push(posOfEvent(typeof t === 'number' ? t : performance.now()) * 1000);
    const r = tapTempo(taps);
    tapInfo.textContent = r.bpm ? `${r.taps} toques. Continue tocando para refinar.` : `${r.taps} toque(s): precisa de pelo menos 4.`;
    if (r.bpm) updateBpm(r.bpm);
  }

  function markNow(t = performance.now()) {
    if (!running || !ready) return;
    downbeat = deck().playing ? posOfEvent(typeof t === 'number' ? t : performance.now()) : deck().position();
    dbInfo.textContent = `"1" marcado em ${fmt(downbeat, 3)} s. Ajuste com os botões até a linha laranja cair em cima de um bumbo.`;
    renderControls();
  }

  function shiftDownbeat(d, unit = 's') {
    if (downbeat === null) return;
    downbeat += unit === 'beat' ? (d * 60) / (userBpm || 120) : d;
    dbInfo.textContent = `"1" marcado em ${fmt(downbeat, 3)} s.`;
  }

  const off = bus.on('control', (ev) => {
    if (!running || ev.action !== 'press') return;
    const m = /^deck\d\.pad(\d)$/.exec(ev.control);
    if (!m) return;
    if (m[1] === '1') tapNow(ev.t);
    if (m[1] === '2') markNow(ev.t);
  });
  const onKey = (e) => {
    if (!running || e.repeat || e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      tapNow(e.timeStamp);
    }
  };
  window.addEventListener('keydown', onKey);

  // clique opcional na grade do aluno (nível 3 usa muito)
  let clickOn = false;
  let lastClickBeat = null;
  function scheduleClick() {
    if (!clickOn || !userBpm || downbeat === null || !deck().playing) return;
    const pos = deck().position();
    const beatSec = 60 / userBpm;
    const n = Math.ceil((pos - downbeat) / beatSec);
    if (n === lastClickBeat) return;
    const at = downbeat + n * beatSec;
    if (at - pos > 0.1) return;
    lastClickBeat = n;
    const ctx = engine.ctx;
    const t = ctx.currentTime + (at - pos) / (deck().rate || 1);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = ((n % 4) + 4) % 4 === 0 ? 1760 : 1180;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.06);
  }

  function loop() {
    if (!running) return;
    const d = deck();
    if (LEVELS[level].wave && ready) {
      wave.draw({ center: d.position(), windowSec: 4, grids: userBpm && downbeat !== null ? [{ bpm: userBpm, downbeatSec: downbeat }] : [] });
    }
    scheduleClick();
    raf = requestAnimationFrame(loop);
  }

  async function start() {
    await engine.ensure();
    running = true;
    ready = false;
    taps = [];
    downbeat = null;
    updateBpm(null);
    clear(resultBox);
    status.textContent = 'Gerando a faixa…';
    const L = LEVELS[level];
    const bpm = L.half ? 120 + Math.round(Math.random() * 20) / 2 : 120 + Math.floor(Math.random() * 9);
    const key = MINOR_KEYS[Math.floor(Math.random() * MINOR_KEYS.length)];
    const pickupBeats = L.pickup ? 1 + Math.floor(Math.random() * 3) : 0;
    const leadSec = 0.2 + Math.random() * 0.8;
    plan = planTrack({ bpm, structure: 'full', camelot: key.camelot, phraseCue: 'none', pickupBeats, leadSec });
    const buf = await renderTrack(plan);
    if (!running) return;
    real = { bpm, firstBeatSec: plan.firstBeatSec };
    window.__flx2 && (window.__flx2.debug = { gradeCerta: real });
    enableRouting({ block: ['deck2', 'ch1', 'ch2', 'crossfader', 'deck1.tempo', 'deck1.sync', 'deck1.pad'] });
    const d = deck();
    // a grade carregada no deck não é a real: o treino guarda a verdadeira só para a nota
    d.load(buf, { bpm: 120, firstBeatSec: 0, title: 'Grade certa' });
    d.setBaseRate(1);
    for (const b of ['hi', 'mid', 'low']) d.setEq(b, 0.5);
    d.setFilter(0.5);
    d.setFader(1);
    engine.deck(2).setFader(0);
    engine.setCrossfader(0);
    wave.setBuffer(buf);
    ready = true;
    work.hidden = false;
    renderWork();
    renderControls();
    status.textContent = 'Tocando. Ache o BPM e o "1".';
    d.play();
    loop();
  }

  function finish(gaveUp) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    deck().pause();
    work.hidden = true;
    renderControls();
    if (gaveUp) {
      status.textContent = `Treino interrompido. O BPM era ${fmt(real?.bpm ?? 0, 1)}.`;
      return;
    }
    const err = gridErrors(real, { bpm: userBpm, downbeatSec: downbeat }, plan.durationSec);
    const sc = gridScore(err);
    addResult({
      drill: 'grade-certa',
      drillName: 'Grade certa',
      score: sc.score,
      mode: getMode(),
      level,
      details: { bpmReal: real.bpm, bpmAluno: userBpm, phaseErrMs: Math.round(err.phaseErrMs), barOk: err.barOk, taps: taps.length },
    });
    status.textContent = 'Fim!';
    const final = new Waveform({ height: 110 });
    final.setBuffer(deck().buffer);
    const tips = [];
    if (Math.abs(err.bpmErr) > 0.05) tips.push(`O BPM ficou ${err.bpmErr > 0 ? 'acima' : 'abaixo'} em ${fmt(Math.abs(err.bpmErr), 2)}. No fim da faixa a sua grade estaria ${Math.round(err.driftEndMs)} ms fora.`);
    if (Math.abs(err.phaseErrMs) > 10) tips.push(`O seu "1" ficou ${Math.abs(Math.round(err.phaseErrMs))} ms ${err.phaseErrMs > 0 ? 'atrasado' : 'adiantado'} em relação ao bumbo.`);
    if (!err.barOk) tips.push(`Você marcou o tempo ${err.beatOffset + 1} do compasso, não o "1". Dica: o prato e a troca de acorde caem no "1"; a palma cai no 2 e no 4.`);
    if (!tips.length) tips.push('Grade perfeita: BPM certo e o "1" em cima do bumbo.');
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(sc.score)}` }, `${sc.score}`),
        h('p', {}, `BPM real: ${fmt(real.bpm, 2)} · o seu: ${fmt(userBpm, 2)}. A faixa começava ${plan.pickupBeats ? `${plan.pickupBeats} tempo(s) antes do primeiro "1"` : 'no "1"'}.`),
        h('ul', {}, tips.map((t) => h('li', {}, t))),
        final.canvas,
        h('p', { class: 'muted small' }, 'Na forma de onda: laranja/branco = a sua grade; verde = a grade certa.'),
      ),
    );
    requestAnimationFrame(() =>
      final.draw({ center: downbeat, windowSec: 4, grids: [{ bpm: userBpm, downbeatSec: downbeat }, { bpm: real.bpm, downbeatSec: real.firstBeatSec, color: '#3ddc84' }] }),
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
