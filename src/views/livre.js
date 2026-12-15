// Modo livre (básico, Fase 1): dois decks com faixas geradas e nota para cada transição.
// Critérios medidos: sincronia, graves somados, volume (limitador) e silêncio.
import { h, clear, fmt, toast, scoreClass } from '../ui/dom.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack, MINOR_KEYS, trackTitle } from '../audio/generator.js';
import { enableRouting } from '../audio/routing.js';
import { transitionScore, silencePenalty, wrapPhase, mean } from '../scoring/metrics.js';
import { addResult } from '../storage.js';
import { getMode } from '../input.js';
import { listTracks, loadIntoDeck, deckMeta } from '../library/tracks.js';

const RANGES = {
  estreita: { nome: 'BPMs próximos (122–126)', min: 122, max: 126 },
  media: { nome: 'BPMs variados (118–128)', min: 118, max: 128 },
  larga: { nome: 'BPMs bem diferentes (112–132)', min: 112, max: 132 },
};
const SECTION_COLORS = { intro: '#3a434f', outro: '#3a434f', groove: '#1f6f68', breakdown: '#4b3c86', drop: '#a04c12', loop: '#1f6f68' };
const AUDIBLE = 0.12; // ganho efetivo mínimo para considerar o deck "na pista"
const LOW_OPEN = 0.3; // knob LOW acima disto = grave aberto

function mmss(s) {
  s = Math.max(0, s);
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

export async function render(root, _p, app) {
  app.placeVirtual(null);
  app.practiceActive = true;
  let range = 'media';
  let showPhase = true;
  const plans = { 1: null, 2: null };
  const own = { 1: null, 2: null }; // faixa própria carregada no deck (registro da biblioteca)
  let myTracks = [];
  const bg = { 1: null, 2: null }; // fundo pré-desenhado do overview
  let raf = null;
  let scoreTimer = null;

  // sessão
  let session = null; // { start, transitions: [], current: null, silent: 0, silentRun: 0, everPlayed }

  root.append(
    h('h1', {}, 'Modo livre'),
    h(
      'p',
      { class: 'muted' },
      'Carregue uma faixa em cada deck (gerada pelo app ou sua, da Biblioteca) e mixe à vontade. Com a sessão ligada, cada transição (as duas faixas juntas na pista) ganha uma nota de 0 a 100 com o motivo dos pontos perdidos. A nota mede só o que dá para medir: sincronia, graves, volume e silêncio. Gosto e escolha musical ficam de fora.',
    ),
  );

  const top = h('div', { class: 'row' });
  const decksBox = h('div', { class: 'decks' });
  const phaseBox = h('div', { class: 'card' }, h('div', { class: 'row' }, h('strong', {}, 'Fase entre os decks'), h('span', { class: 'muted small' }, 'bolinha no centro = bumbos juntos')), h('div', { class: 'phase' }, h('div', { class: 'center' }), h('div', { class: 'dot' })));
  const sessionBox = h('div', { class: 'card' });
  const listBox = h('div', { class: 'translist' });
  root.append(top, decksBox, phaseBox, sessionBox, listBox);

  const deckUI = {};
  for (const n of [1, 2]) {
    const canvas = h('canvas', { class: 'wave', width: 900, height: 70 });
    const info = h('div', { class: 'small' });
    const meter = h('div', { class: 'meter' }, h('span'));
    const ownSel = h('select', { class: 'small', 'aria-label': `Minha faixa no deck ${n}`, onchange: (e) => e.target.value && loadOwn(n, e.target.value) });
    const panel = h(
      'div',
      { class: `card deckpanel d${n}` },
      h('div', { class: 'row' }, h('span', { class: 'title' }, `Deck ${n}`), h('button', { class: 'small', onclick: () => loadTrack(n) }, 'Nova faixa gerada'), ownSel),
      info,
      canvas,
      meter,
    );
    canvas.addEventListener('click', (e) => {
      const d = engine.deck(n);
      if (!d.loaded) return;
      const r = canvas.getBoundingClientRect();
      d.seek(((e.clientX - r.left) / r.width) * d.duration);
    });
    deckUI[n] = { panel, canvas, info, meter: meter.firstChild, ownSel };
    decksBox.append(panel);
  }

  function renderTop() {
    clear(top).append(
      h(
        'select',
        { onchange: (e) => (range = e.target.value), 'aria-label': 'Faixa de BPM' },
        Object.entries(RANGES).map(([k, v]) => h('option', { value: k, selected: k === range }, v.nome)),
      ),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: showPhase, onchange: (e) => (showPhase = e.target.checked) }), 'mostrar medidor de fase'),
      h('span', { class: 'muted small' }, 'Dica: CUE + PLAY para soltar no tempo, TEMPO e JOG para encaixar, LOW para trocar os graves.'),
    );
  }

  async function loadTrack(n) {
    await engine.ensure();
    const d = engine.deck(n);
    if (d.playing && engine.audibility(n) > AUDIBLE) {
      toast('Esse deck está tocando na pista. Tire ele da pista (fader ou crossfader) antes de trocar a faixa.', 'warn');
      return;
    }
    const R = RANGES[range];
    const bpm = Math.round((R.min + Math.random() * (R.max - R.min)) * 10) / 10;
    const key = MINOR_KEYS[Math.floor(Math.random() * MINOR_KEYS.length)];
    deckUI[n].info.textContent = 'Gerando faixa…';
    const plan = planTrack({ bpm, structure: 'full', camelot: key.camelot });
    const buf = await renderTrack(plan);
    d.load(buf, { bpm: plan.bpm, firstBeatSec: 0, title: trackTitle(plan), key: plan.key.camelot, sections: plan.sections });
    plans[n] = plan;
    own[n] = null;
    deckUI[n].ownSel.value = '';
    drawBackground(n);
    enableRouting(); // reaplica tempo, EQ e faders atuais
  }

  // faixas próprias (Biblioteca)
  async function refreshOwnList() {
    try {
      myTracks = (await listTracks()).filter((t) => t.hasFile && t.bpm);
    } catch {
      myTracks = [];
    }
    for (const n of [1, 2]) {
      const sel = deckUI[n].ownSel;
      clear(sel).append(
        h('option', { value: '' }, myTracks.length ? 'Minhas faixas…' : 'Minhas faixas (vazio: use a Biblioteca)'),
        myTracks.map((t) => h('option', { value: t.id, selected: own[n]?.id === t.id }, `${t.name}${t.gridChecked ? '' : ' (grade não conferida)'}`)),
      );
    }
  }

  async function loadOwn(n, id) {
    await engine.ensure();
    const d = engine.deck(n);
    if (d.playing && engine.audibility(n) > AUDIBLE) {
      toast('Esse deck está tocando na pista. Tire ele da pista antes de trocar a faixa.', 'warn');
      deckUI[n].ownSel.value = own[n]?.id || '';
      return;
    }
    const t = myTracks.find((x) => x.id === id);
    if (!t) return;
    deckUI[n].info.textContent = 'Abrindo a faixa…';
    try {
      await loadIntoDeck(d, t);
    } catch (e) {
      toast(e.message, 'warn', 5000);
      return;
    }
    if (!t.gridChecked) toast('A grade desta faixa ainda não foi conferida: o medidor de fase e a nota podem errar. Confira na Biblioteca.', 'info', 5000);
    own[n] = t;
    plans[n] = null;
    drawBackground(n);
    enableRouting();
  }

  function drawBackground(n) {
    const plan = plans[n];
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 70;
    const g = c.getContext('2d');
    g.fillStyle = '#0a0c0f';
    g.fillRect(0, 0, c.width, c.height);
    const total = engine.deck(n).duration;
    if (!plan) {
      // faixa própria: forma de onda resumida e uma marca a cada 32 tempos a partir do "1"
      const t = own[n];
      const ov = t?.overview || [];
      g.fillStyle = '#1f6f68';
      for (let x = 0; x < c.width; x++) {
        const v = (ov[Math.floor((x / c.width) * ov.length)] || 0) / 255;
        g.fillRect(x, 35 - v * 21, 1, v * 42);
      }
      const m = deckMeta(t);
      const phrase = 32 * (60 / m.bpm);
      g.fillStyle = 'rgba(255,255,255,0.3)';
      for (let sec = m.firstBeatSec; sec < total; sec += phrase) g.fillRect((sec / total) * c.width, 14, 1, c.height - 28);
      g.fillStyle = '#c5ccd6';
      g.font = '12px system-ui';
      g.fillText('Sua faixa · marcas a cada 32 tempos', 4, 11);
      bg[n] = c;
      return;
    }
    for (const s of plan.sections) {
      const x0 = ((s.startBeat * plan.beatSec) / total) * c.width;
      const x1 = ((s.endBeat * plan.beatSec) / total) * c.width;
      g.fillStyle = SECTION_COLORS[s.name] || '#2a313b';
      g.fillRect(x0, 14, x1 - x0 - 1, c.height - 28);
      g.fillStyle = '#c5ccd6';
      g.font = '12px system-ui';
      g.fillText(s.label, x0 + 4, 11);
    }
    // marcas de frase (32 tempos)
    g.fillStyle = 'rgba(255,255,255,0.25)';
    for (const p of plan.phrases) g.fillRect(((p * plan.beatSec) / total) * c.width, 14, 1, c.height - 28);
    bg[n] = c;
  }

  function drawDeck(n) {
    const d = engine.deck(n);
    const ui = deckUI[n];
    const g = ui.canvas.getContext('2d');
    if (!d.loaded || !bg[n]) {
      g.fillStyle = '#0a0c0f';
      g.fillRect(0, 0, ui.canvas.width, ui.canvas.height);
      g.fillStyle = '#5f6a78';
      g.font = '14px system-ui';
      g.fillText('Sem faixa: clique em "Nova faixa gerada" ou escolha uma das suas', 12, 40);
      ui.info.textContent = '';
      return;
    }
    g.drawImage(bg[n], 0, 0);
    const pos = d.position();
    const W = ui.canvas.width;
    // hot cues e loop
    d.hotcues.forEach((hc) => {
      if (hc === null) return;
      g.fillStyle = '#3ddc84';
      g.fillRect((hc / d.duration) * W - 1, 0, 3, 14);
    });
    if (d.loop) {
      g.fillStyle = 'rgba(255,200,61,0.25)';
      g.fillRect((d.loop.start / d.duration) * W, 0, ((d.loop.end - d.loop.start) / d.duration) * W, ui.canvas.height);
    }
    g.fillStyle = '#ffd27a';
    g.fillRect((d.cuePoint / d.duration) * W - 1, ui.canvas.height - 12, 3, 12);
    g.fillStyle = '#ffffff';
    g.fillRect((pos / d.duration) * W - 1, 0, 2, ui.canvas.height);
    const plan = plans[n];
    const beat = d.beatAt(pos);
    const sec = plan ? plan.sections.find((s) => beat >= s.startBeat && beat < s.endBeat) : null;
    const where = plan ? (sec ? sec.label : 'fim') : beat >= 0 ? `frase ${Math.floor(beat / 32) + 1}, tempo ${Math.floor(beat % 32) + 1}` : 'antes do 1';
    ui.info.textContent = `${d.meta.title}${d.meta.key ? ` · ${d.meta.key}` : ''} · agora ${fmt(d.bpm, 1)} BPM (${d.tempoPercent >= 0 ? '+' : ''}${fmt(d.tempoPercent, 1)}%) · ${mmss(pos)} / ${mmss(plan ? d.duration - 1.5 : d.duration)} · ${where}${d.syncOn ? ' · SYNC' : ''}${d.loop ? ' · LOOP' : ''}${d.playing ? ' · ▶' : ''}`;
    const lvl = d.levelDb();
    ui.meter.style.width = `${Math.max(0, Math.min(100, ((lvl + 48) / 48) * 100))}%`;
  }

  function phaseNow() {
    const a = engine.deck(1);
    const b = engine.deck(2);
    if (!a.playing || !b.playing || !a.meta?.bpm || !b.meta?.bpm) return null;
    const now = engine.ctx.currentTime;
    return wrapPhase(b.beatPosition(now) - a.beatPosition(now));
  }

  function frame() {
    if (engine.ready) {
      drawDeck(1);
      drawDeck(2);
      const ph = phaseNow();
      phaseBox.style.display = showPhase ? '' : 'none';
      const dot = phaseBox.querySelector('.dot');
      dot.style.left = ph === null ? '50%' : `${50 + ph * 100}%`;
      dot.style.opacity = ph === null ? 0.2 : 1;
      dot.classList.toggle('good', ph !== null && Math.abs(ph) < 0.04);
    }
    raf = requestAnimationFrame(frame);
  }

  // ---------- sessão e pontuação ----------
  function renderSession() {
    clear(sessionBox);
    if (!session) {
      sessionBox.append(
        h('h3', {}, 'Sessão com nota'),
        h('p', { class: 'muted' }, 'Ligue a sessão quando quiser que as transições valham nota. Silêncio na pista também perde pontos.'),
        h('button', { class: 'primary', onclick: startSession }, 'Iniciar sessão'),
      );
      return;
    }
    const n = session.transitions.length;
    const cur = session.current;
    sessionBox.append(
      h('h3', {}, 'Sessão em andamento'),
      h(
        'div',
        { class: 'stats' },
        h('div', {}, h('div', { class: 'lbl' }, 'Transições'), h('div', { class: 'val' }, String(n))),
        h('div', {}, h('div', { class: 'lbl' }, 'Média'), h('div', { class: 'val' }, n ? String(Math.round(mean(session.transitions.map((t) => t.score)))) : '—')),
        h('div', {}, h('div', { class: 'lbl' }, 'Silêncio'), h('div', { class: 'val' }, `${fmt(session.silent, 1)} s`)),
        h('div', {}, h('div', { class: 'lbl' }, 'Agora'), h('div', { class: 'val' }, cur ? `transição: ${Math.round(cur.beats)} tempos juntos` : 'uma faixa na pista')),
      ),
      h('div', { class: 'row' }, h('button', { class: 'warn', onclick: endSession }, 'Encerrar sessão')),
    );
  }

  function startSession() {
    session = { start: performance.now(), transitions: [], current: null, silent: 0, silentRun: 0, everPlayed: false, syncUsed: false, quiet: 0 };
    clear(listBox);
    renderSession();
  }

  function sample(dt) {
    if (!session || !engine.ready) return;
    const a1 = engine.audibility(1);
    const a2 = engine.audibility(2);
    const d1 = engine.deck(1);
    const d2 = engine.deck(2);
    if (d1.playing || d2.playing) session.everPlayed = true;
    // silêncio
    const rms = engine.masterRmsDb();
    if (session.everPlayed && rms < -55) {
      session.silentRun += dt;
      if (session.silentRun > 0.5) {
        session.silent += dt;
        if (session.silentRun < 0.5 + dt * 1.5) toast('Silêncio na pista!', 'warn', 1500);
      }
    } else session.silentRun = 0;

    const both = a1 > AUDIBLE && a2 > AUDIBLE;
    if (d1.syncOn || d2.syncOn) session.syncUsed = true;
    if (both) {
      if (!session.current) session.current = { samples: [], beats: 0, from: a1 >= a2 ? 1 : 2, startedAt: performance.now(), sync: false };
      const beatSec = 60 / (d1.bpm || 120);
      const ph = phaseNow();
      const s = {
        dt,
        beatSec,
        bothAudible: true,
        bpmDiff: (d2.bpm || 0) - (d1.bpm || 0),
        phaseMs: ph === null ? 999 : ph * beatSec * 1000,
        lowsOpen: d1.eqValues.low > LOW_OPEN && d2.eqValues.low > LOW_OPEN,
        limiterDb: engine.limiterReduction(),
      };
      session.current.samples.push(s);
      session.current.beats += dt / beatSec;
      if (d1.syncOn || d2.syncOn) session.current.sync = true;
      session.quiet = 0;
    } else if (session.current) {
      session.quiet += dt;
      if (session.quiet > 0.6) closeTransition(a1 > AUDIBLE ? 1 : a2 > AUDIBLE ? 2 : null);
    }
  }

  function closeTransition(to) {
    const cur = session.current;
    session.current = null;
    session.quiet = 0;
    if (!cur || cur.beats < 1) return;
    const r = transitionScore(cur.samples);
    const t = { ...r, from: cur.from, to, sync: cur.sync };
    session.transitions.push(t);
    listBox.prepend(
      h(
        'div',
        { class: 'card' },
        h(
          'div',
          { class: 'row' },
          h('span', { class: `score-badge ${scoreClass(r.score)}` }, String(r.score)),
          h('strong', {}, `Transição ${session.transitions.length}`),
          h('span', { class: 'muted small' }, `${Math.round(r.beats)} tempos juntos${t.to ? ` · terminou no deck ${t.to}` : ''}${t.sync ? ' · com SYNC' : ''}`),
        ),
        h('ul', { class: 'reasons' }, r.reasons.map((x) => h('li', {}, x))),
      ),
    );
  }

  function endSession() {
    if (!session) return;
    if (session.current) closeTransition(null);
    const n = session.transitions.length;
    const avg = n ? mean(session.transitions.map((t) => t.score)) : 0;
    const pen = silencePenalty(session.silent);
    const score = Math.max(0, Math.round(avg - pen));
    const mode = getMode();
    const syncUsed = session.syncUsed || session.transitions.some((t) => t.sync);
    if (n) {
      addResult({ drill: 'livre', drillName: 'Modo livre', score, mode, details: { transitions: n, avg, silent: session.silent, silencePenalty: pen, syncUsed, ranking: syncUsed ? 'com SYNC' : 'de ouvido' } });
    }
    const summary = h(
      'div',
      { class: 'card result' },
      h('h3', {}, 'Sessão encerrada'),
      n
        ? h('div', { class: `bigstat ${scoreClass(score)}` }, String(score))
        : h('p', {}, 'Nenhuma transição foi feita, então a sessão não foi salva.'),
      n
        ? h(
            'p',
            {},
            `${n} transições · média ${Math.round(avg)} · silêncio ${fmt(session.silent, 1)} s (−${pen}) · ranking ${syncUsed ? '"com SYNC"' : '"de ouvido"'} · ${mode === 'controladora' ? 'com controladora' : 'simulado'}`,
          )
        : null,
    );
    session = null;
    renderSession();
    sessionBox.prepend(summary);
  }

  renderTop();
  renderSession();
  await engine.ensure().catch(() => {});
  enableRouting();
  frame();
  let last = performance.now();
  let ticks = 0;
  scoreTimer = setInterval(() => {
    const now = performance.now();
    sample((now - last) / 1000);
    last = now;
    if (session && session.current && ++ticks % 5 === 0) renderSession();
  }, 50);
  // começa com uma faixa nova em cada deck
  refreshOwnList();
  loadTrack(1);
  loadTrack(2);

  return () => {
    cancelAnimationFrame(raf);
    clearInterval(scoreTimer);
    app.practiceActive = false;
    session = null;
  };
}
