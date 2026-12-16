// Modo livre: dois decks (faixas geradas ou suas) e nota para cada transição.
// Critérios medidos: sincronia, graves somados, volume (limitador), frase, harmonia (Camelot) e silêncio.
// Pesos em src/scoring/livre-pesos.json (e em Ajustes). Relatório da sessão com linha do tempo,
// desafios opcionais e ranking separado com e sem SYNC.
import { h, clear, fmt, toast, scoreClass } from '../ui/dom.js';
import { engine } from '../audio/engine.js';
import { planTrack, renderTrack, MINOR_KEYS, trackTitle } from '../audio/generator.js';
import { enableRouting } from '../audio/routing.js';
import { transitionScore, silencePenalty, wrapPhase, mean, mergeWeights } from '../scoring/metrics.js';
import { shiftByRate, neighbors } from '../scoring/camelot.js';
import { CHALLENGES, getChallenge } from '../scoring/challenges.js';
import { addResult, getHistory, getSettings } from '../storage.js';
import { bus } from '../events.js';
import { sessionReport, rankingCard } from '../ui/session-report.js';
import { crowdInit, crowdTick, crowdTransition, crowdSilence, crowdLabel, REGRAS } from '../scoring/pista.js';
import { getMode } from '../input.js';
import { listTracks, loadIntoDeck, deckMeta } from '../library/tracks.js';
import { openTrackPicker } from '../ui/track-picker.js';
import { drawOverview, cueColor, cueLabel } from '../ui/track-art.js';

const RANGES = {
  estreita: { nome: 'BPMs próximos (122–126)', min: 122, max: 126 },
  media: { nome: 'BPMs variados (118–128)', min: 118, max: 128 },
  larga: { nome: 'BPMs bem diferentes (112–132)', min: 112, max: 132 },
  desafio: { nome: 'Desafio 120 → 128 (120–130)', min: 120, max: 130 },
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
  let matchKey = true; // faixa gerada nova num tom compatível com o outro deck
  let challengeId = '';
  let recordOn = true;
  let crowdOn = true;
  let W = mergeWeights(getSettings().livrePesos || {});
  fetch('./src/scoring/livre-pesos.json')
    .then((r) => r.json())
    .then((j) => (W = mergeWeights({ ...j, ...(getSettings().livrePesos || {}) })))
    .catch(() => {});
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
  const rankBox = h('div');
  root.append(top, decksBox, phaseBox, sessionBox, listBox, rankBox);
  const refreshRanking = () => clear(rankBox).append(rankingCard(getHistory('livre')));
  refreshRanking();

  const deckUI = {};
  for (const n of [1, 2]) {
    const canvas = h('canvas', { class: 'wave', width: 900, height: 70 });
    const info = h('div', { class: 'small' });
    const meter = h('div', { class: 'meter' }, h('span'));
    const ownSel = h('button', { class: 'small', 'aria-label': `Escolher uma música minha para o deck ${n}`, onclick: () => pickOwn(n) }, 'Minhas músicas…');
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
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: matchKey, onchange: (e) => (matchKey = e.target.checked) }), 'faixa gerada em tom compatível'),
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
    let key = MINOR_KEYS[Math.floor(Math.random() * MINOR_KEYS.length)];
    const otherKey = engine.deck(n === 1 ? 2 : 1)?.meta?.key;
    if (matchKey && otherKey) {
      const ok = neighbors(otherKey).filter((c) => MINOR_KEYS.some((k) => k.camelot === c));
      const pick = ok[Math.floor(Math.random() * ok.length)];
      if (pick) key = MINOR_KEYS.find((k) => k.camelot === pick) || key;
    }
    deckUI[n].info.textContent = 'Gerando faixa…';
    const plan = planTrack({ bpm, structure: 'full', camelot: key.camelot });
    const buf = await renderTrack(plan);
    d.load(buf, { bpm: plan.bpm, firstBeatSec: 0, title: trackTitle(plan), key: plan.key.camelot, sections: plan.sections });
    plans[n] = plan;
    own[n] = null;
    drawBackground(n);
    enableRouting(); // reaplica tempo, EQ e faders atuais
  }

  // faixas próprias (pasta e Biblioteca)
  async function refreshOwnList() {
    try {
      myTracks = (await listTracks()).filter((t) => t.hasFile && t.bpm);
    } catch {
      myTracks = [];
    }
  }

  async function pickOwn(n) {
    await refreshOwnList();
    const o = engine.deck(n === 1 ? 2 : 1);
    openTrackPicker({
      title: `Música para o deck ${n}`,
      tracks: myTracks,
      other: o?.loaded && o.meta?.bpm ? { bpm: o.bpm, key: o.meta.key } : null,
      onPick: (t) => loadOwn(n, t.id),
    });
  }

  async function loadOwn(n, id) {
    await engine.ensure();
    const d = engine.deck(n);
    if (d.playing && engine.audibility(n) > AUDIBLE) {
      toast('Esse deck está tocando na pista. Tire ele da pista antes de trocar a faixa.', 'warn');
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
      // faixa própria: forma de onda resumida (colorida pelo grave), pausas, hot cues e uma marca a cada frase
      const t = own[n];
      drawOverview(c, { ...t, duration: total }, { cues: false, top: 15 });
      const m = deckMeta(t);
      const beat = 60 / m.bpm;
      const phrase = 32 * beat;
      g.fillStyle = 'rgba(255,255,255,0.3)';
      for (let sec = m.firstBeatSec + (m.phraseBeat || 0) * beat; sec < total; sec += phrase) if (sec >= 0) g.fillRect((sec / total) * c.width, 14, 1, c.height - 28);
      g.fillStyle = '#c5ccd6';
      g.font = '12px system-ui';
      g.fillText(t.source === 'pasta' ? `${t.grupo}${t.dupla ? ` · dupla ${t.dupla}${t.papel || ''}` : ''} · marcas a cada frase (32 tempos)` : 'Sua faixa · marcas a cada 32 tempos', 4, 11);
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
    g.font = '10px system-ui';
    d.hotcues.forEach((hc, i) => {
      if (hc === null) return;
      const named = d.meta?.cues?.find((c) => c.num === i && Math.abs(c.t - hc) < 0.01);
      const x = (hc / d.duration) * W;
      g.fillStyle = named ? cueColor(named) : '#3ddc84';
      g.fillRect(x - 1, 0, 3, named ? ui.canvas.height : 14);
      g.fillText(named ? `${i + 1} ${cueLabel(named)}` : String(i + 1), Math.min(x + 3, W - 60), 22);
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
    const pb = beat - (d.meta?.phraseBeat || 0);
    const where = plan ? (sec ? sec.label : 'fim') : pb >= 0 ? `frase ${Math.floor(pb / 32) + 1}, tempo ${Math.floor(pb % 32) + 1}` : beat >= 0 ? `antes da 1ª frase (tempo ${Math.floor(beat) + 1})` : 'antes do 1';
    ui.info.textContent = `${d.meta.title}${d.meta.key ? ` · ${d.meta.key}${d.meta.keyGuess ? ' (palpite)' : ''}` : ''} · agora ${fmt(d.bpm, 1)} BPM (${d.tempoPercent >= 0 ? '+' : ''}${fmt(d.tempoPercent, 1)}%) · ${mmss(pos)} / ${mmss(plan ? d.duration - 1.5 : d.duration)} · ${where}${d.syncOn ? ' · SYNC' : ''}${d.loop ? ' · LOOP' : ''}${d.playing ? ' · ▶' : ''}`;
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
    const box = clear(sessionBox);
    if (!session) {
      box.append(
        h('h3', {}, 'Sessão com nota'),
        h('p', { class: 'muted' }, 'Ligue a sessão quando quiser que as transições valham nota. Silêncio na pista também perde pontos. Usar o SYNC não tira ponto: a sessão só vai para o ranking "com SYNC".'),
        h(
          'div',
          { class: 'row' },
          h(
            'select',
            { 'aria-label': 'Desafio', onchange: (e) => (challengeId = e.target.value) },
            h('option', { value: '' }, 'Sem desafio'),
            CHALLENGES.map((c) => h('option', { value: c.id, selected: c.id === challengeId }, `Desafio: ${c.nome}`)),
          ),
          h('button', { class: 'primary', onclick: startSession }, 'Iniciar sessão'),
        ),
        h(
          'div',
          { class: 'row' },
          h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: recordOn, onchange: (e) => (recordOn = e.target.checked) }), 'gravar a sessão (fica só neste computador)'),
          h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: crowdOn, onchange: (e) => (crowdOn = e.target.checked) }), 'pista virtual'),
        ),
        challengeId ? h('p', { class: 'small' }, getChallenge(challengeId).descricao) : null,
      );
      return;
    }
    const ch = session.challenge;
    const n = session.transitions.length;
    const cur = session.current;
    box.append(
      h('h3', {}, 'Sessão em andamento'),
      h(
        'div',
        { class: 'stats' },
        h('div', {}, h('div', { class: 'lbl' }, 'Transições'), h('div', { class: 'val' }, String(n))),
        h('div', {}, h('div', { class: 'lbl' }, 'Média'), h('div', { class: 'val' }, n ? String(Math.round(mean(session.transitions.map((t) => t.score)))) : '—')),
        h('div', {}, h('div', { class: 'lbl' }, 'Silêncio'), h('div', { class: 'val' }, `${fmt(session.silent, 1)} s`)),
        h('div', {}, h('div', { class: 'lbl' }, 'Agora'), h('div', { class: 'val' }, cur ? `transição: ${Math.round(cur.beats)} tempos juntos` : 'uma faixa na pista')),
        h('div', {}, h('div', { class: 'lbl' }, 'Sessão'), h('div', { class: 'val' }, mmss((performance.now() - session.start) / 1000))),
      ),
      ch ? h('p', { class: 'small' }, `Desafio: ${ch.nome}. ${ch.check(summary()).falta || 'Cumprido até aqui ✓'}`) : null,
      session.crowd ? crowdMeter(session.crowd) : null,
      session.recording ? h('p', { class: 'small' }, '● gravando') : null,
      h('div', { class: 'row' }, h('button', { class: 'warn', onclick: endSession }, 'Encerrar sessão')),
    );
  }

  function startSession() {
    session = {
      start: performance.now(),
      transitions: [],
      current: null,
      silent: 0,
      silentRun: 0,
      everPlayed: false,
      syncUsed: false,
      quiet: 0,
      events: [], // erros na linha do tempo: { t, tipo, texto, trans }
      eqMoves: 0,
      bpmPath: [],
      lastPath: -1,
      runs: {},
      challenge: challengeId ? getChallenge(challengeId) : null,
      crowd: crowdOn ? crowdInit() : null,
      crowdPath: [],
      recording: false,
      lastBpm: null,
    };
    if (recordOn) session.recording = engine.startRecording();
    if (challengeId === 'subir-120-128' && range !== 'desafio') {
      range = 'desafio';
      renderTop();
      toast('Desafio 120 → 128: as faixas geradas agora vêm entre 120 e 130 BPM. Comece numa de 120.', 'info', 5000);
    }
    clear(listBox);
    renderSession();
  }

  const nowSec = () => (performance.now() - session.start) / 1000;
  function mark(tipo, texto) {
    session.events.push({ t: nowSec(), tipo, texto, trans: session.current ? session.transitions.length : null });
  }
  // começa de uma "corrida" de erro (para marcar só o começo na linha do tempo)
  function run(key, on, texto) {
    if (on && !session.runs[key]) mark(key, texto);
    session.runs[key] = on;
  }
  function summary() {
    return {
      transitions: session.transitions,
      eqMoves: session.eqMoves,
      syncUsed: session.syncUsed || session.transitions.some((t) => t.sync),
      bpmPath: session.bpmPath,
      durationSec: nowSec(),
    };
  }
  const offEq = bus.on('control', (ev) => {
    if (session && ev.action === 'change' && /^ch\d\.(hi|mid|low)$/.test(ev.control)) session.eqMoves++;
  });

  function effKey(d) {
    // tom que é só palpite do app não entra na nota (pode estar errado)
    if (!d?.meta?.key || d.meta.keyGuess) return null;
    return shiftByRate(d.meta.key, d.bpm / d.meta.bpm);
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
        if (session.silentRun < 0.5 + dt * 1.5) {
          toast('Silêncio na pista!', 'warn', 1500);
          mark('silencio', 'silêncio na pista');
          if (session.crowd) crowdSilence(session.crowd, nowSec());
        }
      }
    } else session.silentRun = 0;
    // caminho de BPM da pista (para o desafio 120 → 128)
    const t = nowSec();
    if (t - session.lastPath >= 0.5) {
      session.lastPath = t;
      const main = a1 >= a2 ? 1 : 2;
      const dm = engine.deck(main);
      if (dm.playing && Math.max(a1, a2) > AUDIBLE) session.bpmPath.push({ t, bpm: dm.bpm, alone: !(a1 > AUDIBLE && a2 > AUDIBLE), deck: main });
      if (session.crowd) session.crowdPath.push({ t, v: session.crowd.v });
    }
    if (session.crowd) {
      crowdTick(session.crowd, {
        dt,
        playing: (d1.playing && a1 > AUDIBLE) || (d2.playing && a2 > AUDIBLE),
        silent: session.silentRun > 0.5,
        limiter: engine.limiterReduction() < W.nivel.limitadorDb,
        both: a1 > AUDIBLE && a2 > AUDIBLE,
      });
    }

    const both = a1 > AUDIBLE && a2 > AUDIBLE;
    if (d1.syncOn || d2.syncOn) session.syncUsed = true;
    if (both) {
      if (!session.current) {
        const from = a1 >= a2 ? 1 : 2;
        const dOut = engine.deck(from);
        const dIn = engine.deck(from === 1 ? 2 : 1);
        session.current = {
          samples: [],
          beats: 0,
          from,
          startedAt: performance.now(),
          startSec: nowSec(),
          sync: false,
          entryBeat: dOut.phrasePosition(),
          offsets: [],
          keys: { from: effKey(dOut), to: effKey(dIn) },
        };
        mark('entrada', `entrou o deck ${from === 1 ? 2 : 1}`);
      }
      const beatSec = 60 / (d1.bpm || 120);
      const ph = phaseNow();
      const cur = session.current;
      const dOut = engine.deck(cur.from);
      const dIn = engine.deck(cur.from === 1 ? 2 : 1);
      if (dOut.playing && dIn.playing) cur.offsets.push(dIn.phrasePosition() - dOut.phrasePosition());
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
      run('sincronia', Math.abs(s.phaseMs) > W.sincronia.faseMs || Math.abs(s.bpmDiff) > W.sincronia.bpmDif, 'fora de sincronia');
      run('graves', s.lowsOpen, 'graves somados');
      run('nivel', s.limiterDb < W.nivel.limitadorDb, 'limitador acionado');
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
    for (const k of ['sincronia', 'graves', 'nivel']) session.runs[k] = false;
    if (!cur || cur.beats < 1) return;
    const offs = cur.offsets.slice().sort((a, b) => a - b);
    const offsetBeats = offs.length ? offs[Math.floor(offs.length / 2)] : null;
    const r = transitionScore(cur.samples, { weights: W, phrase: { offsetBeats, entryBeat: cur.entryBeat }, harmony: cur.keys });
    const t = { ...r, from: cur.from, to, sync: cur.sync, startSec: cur.startSec, endSec: nowSec(), keys: cur.keys };
    session.transitions.push(t);
    if (session.crowd) {
      const dFrom = engine.deck(cur.from);
      const dTo = engine.deck(cur.from === 1 ? 2 : 1);
      crowdTransition(session.crowd, { t: nowSec(), score: r.score, bpmFrom: dFrom.bpm, bpmTo: dTo.bpm });
    }
    if (r.parts.frase) mark('frase', 'frase fora do lugar');
    if (r.parts.harmonia) mark('harmonia', `tons que brigam (${cur.keys.from} × ${cur.keys.to})`);
    listBox.prepend(
      h(
        'div',
        { class: 'card' },
        h(
          'div',
          { class: 'row' },
          h('span', { class: `score-badge ${scoreClass(r.score)}` }, String(r.score)),
          h('strong', {}, `Transição ${session.transitions.length}`),
          h('span', { class: 'muted small' }, `${Math.round(r.beats)} tempos juntos${t.to ? ` · terminou no deck ${t.to}` : ''}${t.sync ? ' · com SYNC' : ''}${cur.keys.from && cur.keys.to ? ` · tons ${cur.keys.from} → ${cur.keys.to}` : ''}`),
        ),
        h('ul', { class: 'reasons' }, r.reasons.map((x) => h('li', {}, x))),
      ),
    );
  }

  async function endSession() {
    if (!session) return;
    if (session.current) closeTransition(null);
    const n = session.transitions.length;
    const avg = n ? mean(session.transitions.map((t) => t.score)) : 0;
    const pen = silencePenalty(session.silent, W);
    const score = Math.max(0, Math.round(avg - pen));
    const mode = getMode();
    const sum = summary();
    const syncUsed = sum.syncUsed;
    const ch = session.challenge ? { id: session.challenge.id, nome: session.challenge.nome, ...session.challenge.check(sum) } : null;
    if (n) {
      addResult({
        drill: 'livre',
        drillName: 'Modo livre',
        score,
        mode,
        details: {
          transitions: n,
          avg,
          silent: session.silent,
          silencePenalty: pen,
          syncUsed,
          ranking: syncUsed ? 'com SYNC' : 'de ouvido',
          durationSec: Math.round(sum.durationSec),
          challenge: ch ? { id: ch.id, ok: ch.ok } : null,
          notas: session.transitions.map((t) => t.score),
        },
      });
    }
    const summaryCard = h(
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
    const rec = session.recording ? await engine.stopRecording() : null;
    let player = null;
    let onSeek = null;
    if (rec && rec.size) {
      const recUrl = URL.createObjectURL(rec);
      const audio = h('audio', { controls: true, src: recUrl, style: { width: '100%' } });
      const offset = (engine.recStartedAt - session.start) / 1000;
      onSeek = (sec) => {
        audio.currentTime = Math.max(0, sec - offset);
        audio.play();
      };
      player = h(
        'div',
        { class: 'card' },
        h('h3', {}, 'Gravação da sessão'),
        audio,
        h('p', { class: 'small' }, h('a', { href: recUrl, download: `sessao-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.webm` }, 'Baixar a gravação'), ' · Clique num erro ou numa transição da linha do tempo para ouvir o trecho. A gravação não sai deste computador.'),
      );
    }
    const report = n || session.events.length ? sessionReport({ durationSec: sum.durationSec, transitions: session.transitions, events: session.events, challenge: ch, onSeek, crowd: session.crowd ? { path: session.crowdPath, final: session.crowd.v, log: session.crowd.log } : null }) : null;
    session = null;
    renderSession();
    sessionBox.prepend(...[summaryCard, player, report].filter(Boolean));
    refreshRanking();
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
    offEq();
    app.practiceActive = false;
    session = null;
  };
}

function crowdMeter(crowd) {
  const v = Math.round(crowd.v);
  const last = crowd.log[crowd.log.length - 1];
  return h(
    'div',
    { class: 'crowd' },
    h('div', { class: 'row', style: { alignItems: 'center' } }, h('strong', {}, `Pista virtual: ${v} (${crowdLabel(v)})`), last ? h('span', { class: 'muted small' }, `último: ${last.delta > 0 ? '+' : ''}${last.delta} ${last.motivo}`) : null),
    h('div', { class: 'meter crowd-meter' }, h('span', { style: { width: `${v}%` } })),
    h('details', { class: 'small' }, h('summary', {}, 'Como a pista virtual funciona'), h('p', { class: 'muted' }, 'É uma mecânica de jogo com regras explícitas, não uma leitura de público de verdade.'), h('ul', {}, REGRAS.map((r) => h('li', {}, r)))),
  );
}
