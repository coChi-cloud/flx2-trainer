// Treino "Transição por técnica" (módulo 6): blend longo, filtro, echo out e loop e corte,
// cada uma com critérios próprios (src/scoring/tecnicas.js). As faixas já vêm sincronizadas e
// alinhadas na frase; o foco é a técnica no mixer e nos pads.
import { h, clear, scoreClass } from '../ui/dom.js';
import { bus } from '../events.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack, MINOR_KEYS } from '../audio/generator.js';
import { enableRouting } from '../audio/routing.js';
import { TECNICAS } from '../scoring/tecnicas.js';
import { addResult } from '../storage.js';
import { getMode, padModeByDeck } from '../input.js';
import { virtual } from '../ui/flx2-virtual.js';
import { preparePositions, beatClock } from './common.js';
import { PAD_FX } from '../audio/padfx.js';

const LEAD = 16; // tempos antes do "1" da mixagem
const MIX_AT = 160; // o "1" é o começo do outro da faixa que sai

// Roteiro de cada técnica: o que fazer e quando (tempos da mixagem)
const ROTEIROS = {
  blend: {
    intro: 'As duas faixas tocam juntas por 32 tempos. A nova entra sem grave, os graves são trocados no começo de um bloco e a antiga sai devagar.',
    pos: [
      { control: 'ch1.fader', value: 0.8, op: '>=', label: 'Fader do canal 1 em cima' },
      { control: 'ch2.fader', value: 0.02, op: '<=', label: 'Fader do canal 2 todo embaixo' },
      { control: 'ch1.low', value: 0.5, tol: 0.08, label: 'LOW do canal 1 no meio' },
      { control: 'ch2.low', value: 0.02, op: '<=', label: 'LOW do canal 2 cortado' },
    ],
    passos: [
      { at: 0, txt: 'Suba o fader do canal 2 (LOW dele ainda cortado)', ctl: ['ch2.fader'] },
      { at: 16, txt: 'Troque os graves: abra o LOW do 2 e corte o do 1, juntos', ctl: ['ch2.low', 'ch1.low'] },
      { at: 24, txt: 'Tire o canal 1 até o tempo 32', ctl: ['ch1.fader'] },
    ],
  },
  filtro: {
    intro: 'A nova entra no "1" e o filtro (CFX) "esconde" a antiga aos poucos. Gire o CFX do canal 1 devagar, ao longo de uns 12 tempos: para a esquerda abafa (tira os agudos), para a direita afina (tira os graves).',
    pos: [
      { control: 'ch1.fader', value: 0.8, op: '>=', label: 'Fader do canal 1 em cima' },
      { control: 'ch2.fader', value: 0.02, op: '<=', label: 'Fader do canal 2 todo embaixo' },
      { control: 'ch1.cfx', value: 0.5, tol: 0.06, label: 'CFX do canal 1 no centro' },
      { control: 'ch2.cfx', value: 0.5, tol: 0.06, label: 'CFX do canal 2 no centro' },
      { control: 'ch1.low', value: 0.5, tol: 0.08, label: 'LOW do canal 1 no meio' },
      { control: 'ch2.low', value: 0.02, op: '<=', label: 'LOW do canal 2 cortado' },
    ],
    passos: [
      { at: 0, txt: 'Suba o canal 2 e comece a girar o CFX do canal 1, devagar', ctl: ['ch2.fader', 'ch1.cfx'] },
      { at: 8, txt: 'Troque os graves (LOW do 2 abre, do 1 fecha)', ctl: ['ch2.low', 'ch1.low'] },
      { at: 12, txt: 'Tire o canal 1 até o tempo 16 (o CFX do canal 2 fica no centro)', ctl: ['ch1.fader'] },
    ],
  },
  echo: {
    intro: 'O echo faz a faixa que sai "ecoar" enquanto some. Segure um pad de Echo do deck 1 (modo Pad FX: pads 1, 2 ou 3) uns 2 tempos antes do "1", e no "1" tire o canal 1 e suba o canal 2 no mesmo movimento. O eco continua sozinho.',
    padMode: 'padfx',
    pos: [
      { control: 'ch1.fader', value: 0.8, op: '>=', label: 'Fader do canal 1 em cima' },
      { control: 'ch2.fader', value: 0.02, op: '<=', label: 'Fader do canal 2 todo embaixo' },
    ],
    passos: [
      { at: -2, txt: 'Segure o pad 2 do deck 1 (Echo 1 tempo)', ctl: ['deck1.pad2'] },
      { at: 0, txt: 'No "1": canal 1 embaixo e canal 2 em cima, juntos. Pode soltar o pad.', ctl: ['ch1.fader', 'ch2.fader'] },
    ],
  },
  loop: {
    intro: 'Prenda a faixa que sai num loop curto e, no "1" da frase, corte seco para a nova. Use o modo Beat Loop do deck 1: o pad 5 faz um loop de 4 tempos. Ligue o loop no "1" de um compasso.',
    padMode: 'beatloop',
    pos: [
      { control: 'ch1.fader', value: 0.8, op: '>=', label: 'Fader do canal 1 em cima' },
      { control: 'ch2.fader', value: 0.02, op: '<=', label: 'Fader do canal 2 todo embaixo' },
    ],
    passos: [
      { at: -8, txt: 'No "1" deste compasso, aperte o pad 5 do deck 1 (loop de 4 tempos)', ctl: ['deck1.pad5'] },
      { at: 0, txt: 'Corte seco no "1": canal 1 embaixo e canal 2 em cima, de uma vez', ctl: ['ch1.fader', 'ch2.fader'] },
    ],
  },
};
const MODO_NOME = { padfx: 'Pad FX (SHIFT + BEAT SYNC e depois o pad 2)', beatloop: 'Beat Loop (SHIFT + BEAT SYNC e depois o pad 3)' };

const LEVELS = {
  1: { nome: 'Nível 1 — roteiro na tela, contagem e controles destacados', guide: true },
  2: { nome: 'Nível 2 — só a contagem até o "1"', guide: false },
};

export function mount(root) {
  let tecnica = 'blend';
  let level = 1;
  let running = false;
  let raf = null;
  let clock = null;
  let samples = [];
  let bpm = 124;
  let wrongModeWarned = false;

  const controls = h('div', { class: 'row' });
  const intro = h('p', { class: 'muted' });
  const gate = h('div');
  const status = h('div', { class: 'prompt' }, 'Escolha a técnica e clique em Começar.');
  const countdown = h('div', { class: 'countdown' });
  const stepsBox = h('ol', { class: 'steps' });
  const resultBox = h('div');
  const fxInfo = h(
    'details',
    { class: 'small' },
    h('summary', {}, 'Pad FX do app (modo Pad FX)'),
    h('ul', {}, PAD_FX.map((f) => h('li', {}, `Pad ${f.pad}: ${f.nome}`))),
    h('p', { class: 'muted' }, '⚠ No rekordbox, o efeito de cada pad depende da versão e do banco de Pad FX escolhido. Confira na tela do rekordbox.'),
  );
  root.append(
    h('p', { class: 'muted' }, 'Quatro técnicas de transição, cada uma com os seus critérios. As duas faixas já tocam no mesmo BPM e com as frases alinhadas: o foco aqui é o que você faz no mixer e nos pads, no tempo certo.'),
    controls,
    intro,
    fxInfo,
    gate,
    status,
    countdown,
    stepsBox,
    resultBox,
  );

  function renderControls() {
    clear(controls).append(
      h(
        'select',
        {
          disabled: running,
          'aria-label': 'Técnica',
          onchange: (e) => {
            tecnica = e.target.value;
            renderControls();
          },
        },
        Object.entries(TECNICAS).map(([k, v]) => h('option', { value: k, selected: k === tecnica }, v.nome)),
      ),
      h(
        'select',
        { disabled: running, onchange: (e) => (level = Number(e.target.value)), 'aria-label': 'Nível' },
        Object.entries(LEVELS).map(([k, v]) => h('option', { value: k, selected: Number(k) === level }, v.nome)),
      ),
      running ? h('button', { class: 'ghost', onclick: () => finish(true) }, 'Parar') : h('button', { class: 'primary', onclick: start }, 'Começar'),
    );
    const R = ROTEIROS[tecnica];
    intro.textContent = R.intro + (R.padMode ? ` Na FLX2, deixe os pads do deck 1 no modo ${MODO_NOME[R.padMode]}.` : '');
    clear(stepsBox).append(R.passos.map((p) => h('li', {}, `${p.at < 0 ? `${-p.at} tempos antes do "1"` : p.at === 0 ? 'No "1"' : `Tempo ${p.at}`}: ${p.txt}`)));
  }

  async function start() {
    const R = ROTEIROS[tecnica];
    const ok = await preparePositions(gate, R.pos);
    if (!ok) return;
    if (R.padMode) {
      if (getMode() === 'simulado') {
        padModeByDeck[1] = R.padMode;
        bus.emit('padmode', { deck: 1, mode: R.padMode });
      } else if (padModeByDeck[1] !== R.padMode) {
        status.textContent = `Lembre: pads do deck 1 no modo ${MODO_NOME[R.padMode]}.`;
      }
    }
    await engine.ensure();
    running = true;
    wrongModeWarned = false;
    renderControls();
    clear(resultBox);
    status.textContent = 'Gerando as faixas…';
    bpm = Math.round((121 + Math.random() * 6) * 10) / 10;
    const ki = Math.floor(Math.random() * MINOR_KEYS.length);
    const planA = planTrack({ bpm, structure: 'full', camelot: MINOR_KEYS[ki].camelot });
    // a faixa B começa com LEAD tempos de silêncio: as duas saem juntas e o "1" da B cai no "1" da mixagem
    const planB = planTrack({ bpm, structure: 'full', camelot: MINOR_KEYS[(ki + 1) % MINOR_KEYS.length].camelot, leadSec: LEAD * (60 / bpm) });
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
    }
    engine.setCrossfader(0.5, 'suave');
    enableRouting({ block: ['deck2', 'deck1.tempo', 'deck1.jog', 'deck1.sync', 'deck1.cue', 'master', 'smartfader', 'ch1.cue', 'ch2.cue'] });
    a.anchorPos = (MIX_AT - LEAD) * planA.beatSec;
    b.anchorPos = 0; // toca o silêncio inicial: o tempo 0 da faixa B cai no "1" da mixagem
    a.play();
    b.play();
    clock = beatClock(engine.ctx, bpm, engine.ctx.currentTime);
    samples = [];
    loop();
  }

  const offPad = bus.on('control', (ev) => {
    if (!running || ev.action !== 'press' || !/^deck1\.pad\d$/.test(ev.control)) return;
    const need = ROTEIROS[tecnica].padMode;
    const got = ev.padMode || padModeByDeck[1];
    if (need && got !== need && !wrongModeWarned) {
      wrongModeWarned = true;
      status.textContent = `Os pads do deck 1 estão em outro modo. Troque para ${MODO_NOME[need]}.`;
    }
  });

  function sample(beat) {
    const a = engine.deck(1);
    const b = engine.deck(2);
    const loopStart = a.loop && !a.loop.roll ? a.loop.start / (60 / bpm) - MIX_AT : null;
    samples.push({
      beat,
      aF: Math.sqrt(engine.audibility(1)),
      bF: Math.sqrt(engine.audibility(2)),
      aLow: a.eqValues.low,
      bLow: b.eqValues.low,
      aCfx: a.filterValue,
      bCfx: b.filterValue,
      aPlay: a.playing,
      aEcho: a.padFx.echoOn,
      aLoopStartBeat: loopStart,
      lim: engine.limiterReduction(),
    });
  }

  function loop() {
    if (!running) return;
    const beat = clock() - LEAD;
    sample(beat);
    const R = ROTEIROS[tecnica];
    const L = LEVELS[level];
    const win = TECNICAS[tecnica].janela;
    const next = R.passos.find((p) => beat < p.at + 1) || null;
    if (beat < 0) status.textContent = `O "1" da mixagem chega em ${Math.ceil(-beat)} tempos.`;
    else status.textContent = `Tempo ${Math.floor(beat)} da mixagem`;
    if (L.guide && next && next.at - beat <= 4 && next.at - beat > -1) {
      countdown.textContent = next.at - beat > 0.25 ? `${Math.ceil(next.at - beat)}… ${next.txt}` : `AGORA! ${next.txt}`;
      virtual.highlight(next.ctl);
    } else if (!L.guide && beat < 0 && beat > -4) countdown.textContent = `${Math.ceil(-beat)}…`;
    else {
      countdown.textContent = '';
      virtual.clearHighlight();
    }
    if (beat >= win[1]) return finish(false);
    raf = requestAnimationFrame(loop);
  }

  function finish(stopped) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    virtual.clearHighlight();
    countdown.textContent = '';
    engine.stopAll();
    renderControls();
    if (stopped) {
      status.textContent = 'Treino interrompido.';
      return;
    }
    const T = TECNICAS[tecnica];
    const r = T.fn(samples);
    addResult({ drill: 'transicao-tecnica', drillName: `Transição por técnica (${T.nome})`, score: r.score, mode: getMode(), level, details: { tecnica, parts: r.parts } });
    status.textContent = 'Fim!';
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(r.score)}` }, `${r.score}`),
        h('p', {}, T.nome),
        h('ul', { class: 'reasons' }, r.reasons.map((x) => h('li', {}, x))),
      ),
    );
  }

  renderControls();
  return () => {
    running = false;
    cancelAnimationFrame(raf);
    offPad();
    virtual.clearHighlight();
    engine.ready && engine.stopAll();
  };
}
