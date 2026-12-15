// Treino "Monte a ordem" (módulo 9): uma lista embaralhada de faixas (BPM, tom e energia).
// Você define a ordem; a nota compara a sua ordem com a melhor que o app encontra.
import { h, clear, scoreClass } from '../ui/dom.js';
import { bus } from '../events.js';
import { makeSetPuzzle, setScore, passScore, suggestOrder } from '../scoring/set.js';
import { keyLabel } from '../scoring/camelot.js';
import { addResult } from '../storage.js';
import { getMode } from '../input.js';
import { energyChart } from '../views/planejador.js';

const LEVELS = {
  1: { nome: 'Nível 1 — 5 faixas, nota de cada passagem ao vivo', n: 5, live: true },
  2: { nome: 'Nível 2 — 7 faixas, só a nota geral ao vivo', n: 7, live: false, total: true },
  3: { nome: 'Nível 3 — 9 faixas, sem ajuda até o fim', n: 9, live: false, total: false },
};

/** Nota do aluno: a ordem dele em relação à melhor ordem encontrada. */
export function orderGrade(userScore, bestScore) {
  if (bestScore <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((100 * userScore) / bestScore)));
}

export function mount(root) {
  let level = 1;
  let running = false;
  let tracks = [];
  let cursor = 0;
  let grabbed = false;

  const controls = h('div', { class: 'row' });
  const status = h('div', { class: 'prompt' }, 'Escolha o nível e clique em Começar.');
  const live = h('div');
  const list = h('ol', { class: 'order-list' });
  const resultBox = h('div');
  root.append(
    h(
      'p',
      { class: 'muted' },
      'Monte a melhor ordem para um set curto: BPM subindo devagar (no máximo uns 4% por passagem), tons que combinam na roda Camelot e energia crescendo até perto do fim. Use as setas, ou, na FLX2: gire o jog do deck 1 para escolher a faixa e aperte o pad 1 para pegar e soltar.',
    ),
    controls,
    status,
    live,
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
      running ? h('button', { class: 'primary', onclick: () => finish(false) }, 'Terminei') : h('button', { class: 'primary', onclick: start }, 'Começar'),
      running ? h('button', { class: 'ghost', onclick: () => finish(true) }, 'Desistir') : null,
    );
  }

  function start() {
    const pz = makeSetPuzzle(LEVELS[level].n);
    tracks = pz.tracks;
    cursor = 0;
    grabbed = false;
    running = true;
    clear(resultBox);
    status.textContent = 'Arrume a ordem e clique em "Terminei".';
    if (window.__flx2) window.__flx2.debug = { monte: tracks };
    renderControls();
    draw();
  }

  function move(i, d) {
    const j = i + d;
    if (j < 0 || j >= tracks.length) return;
    [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
    if (cursor === i) cursor = j;
    draw();
  }

  function draw() {
    const L = LEVELS[level];
    const sc = setScore(tracks);
    clear(live).append(L.live || L.total ? h('p', {}, 'Nota da ordem agora: ', h('span', { class: `score-badge ${scoreClass(sc.score)}` }, String(sc.score))) : null);
    clear(list).append(
      tracks.map((t, i) => {
        const pass = L.live && i < tracks.length - 1 ? passScore(t, tracks[i + 1]) : null;
        return h(
          'li',
          { class: i === cursor ? 'sel' : '' },
          h('strong', {}, `${i + 1}. ${t.titulo}`),
          h('span', { class: 'meta' }, `${t.bpm.toFixed(1)} BPM · ${keyLabel(t.tom)} · energia ${t.energia}`),
          h('span', { style: { flex: 1 } }),
          pass ? h('span', { class: `score-badge ${scoreClass(pass.score)}`, title: pass.motivos.join('; ') || 'passagem boa' }, `→ ${pass.score}`) : null,
          h('button', { class: 'small', disabled: !running, 'aria-label': `Subir ${t.titulo}`, onclick: () => move(i, -1) }, '↑'),
          h('button', { class: 'small', disabled: !running, 'aria-label': `Descer ${t.titulo}`, onclick: () => move(i, 1) }, '↓'),
        );
      }),
    );
  }

  // FLX2: jog escolhe, pad 1 pega/solta
  let acc = 0;
  const off = bus.on('control', (ev) => {
    if (!running) return;
    if (ev.control === 'deck1.jog' && ev.action === 'delta') {
      acc += ev.delta;
      if (Math.abs(acc) >= 6) {
        const d = acc > 0 ? 1 : -1;
        acc = 0;
        if (grabbed) move(cursor, d);
        else {
          cursor = Math.max(0, Math.min(tracks.length - 1, cursor + d));
          draw();
        }
      }
    } else if (ev.control === 'deck1.pad1' && ev.action === 'press') {
      grabbed = !grabbed;
      status.textContent = grabbed ? `Segurando "${tracks[cursor].titulo}": gire o jog para mover e aperte o pad 1 para soltar.` : 'Arrume a ordem e clique em "Terminei".';
    }
  });

  function finish(gaveUp) {
    if (!running) return;
    running = false;
    renderControls();
    draw();
    if (gaveUp) {
      status.textContent = 'Treino encerrado.';
      return;
    }
    const mine = setScore(tracks);
    const bestOrder = suggestOrder(tracks.slice());
    const best = setScore(bestOrder);
    const score = orderGrade(mine.score, Math.max(best.score, mine.score));
    addResult({ drill: 'monte-a-ordem', drillName: 'Monte a ordem', score, mode: getMode(), level, details: { sua: mine.score, melhor: best.score } });
    status.textContent = 'Fim!';
    const probs = mine.passagens.map((p, i) => (p.motivos.length ? `${i + 1} → ${i + 2}: ${p.motivos.join('; ')}` : null)).filter(Boolean);
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: `bigstat ${scoreClass(score)}` }, `${score}`),
        h('p', {}, `A sua ordem vale ${mine.score}; a melhor que o app achou vale ${best.score}.`),
        probs.length || mine.motivos.length ? h('ul', {}, [...probs, ...mine.motivos].map((x) => h('li', {}, x))) : h('p', {}, 'Nenhuma passagem com problema.'),
        h('h4', {}, 'Ordem sugerida'),
        h('ol', {}, bestOrder.map((t) => h('li', {}, `${t.titulo} — ${t.bpm.toFixed(1)} BPM · ${t.tom} · energia ${t.energia}`))),
        energyChart(tracks),
      ),
    );
    if (window.__flx2) window.__flx2.debug = { melhor: best.score, sua: mine.score };
  }

  renderControls();
  return () => {
    running = false;
    off();
  };
}
