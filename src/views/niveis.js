// Níveis: o programa de treino da pasta "Treino FLX2" (o roteiro do COMECE AQUI.txt) com as músicas
// do Francisco: duplas A/B por nível, hot cues nos pads, checklist ao vivo e nota em cada virada.
// Rotas: #/niveis · #/niveis/<n> · #/niveis/<n>/<dupla> · #/niveis/5/set
import { h, clear, fmt, toast, scoreClass, downloadText } from '../ui/dom.js';
import { engine } from '../audio/engine.js';
import { enableRouting } from '../audio/routing.js';
import { emitVirtual, getMode } from '../input.js';
import { addResult, getHistory } from '../storage.js';
import { loadIntoDeck, deckMeta } from '../library/tracks.js';
import { folderInfo, buildProgram, guideSection, folderStatus, reopenFolder } from '../library/pasta.js';
import { pastaTracks } from './biblioteca-pasta.js';
import { NIVEIS, scoreNivel, levelPassed, wrapTo } from '../scoring/niveis.js';
import { TransitionTracker, AUDIBLE } from './niveis-tracker.js';
import { drawOverview, cueColor, cueLabel } from '../ui/track-art.js';
import { mmss } from '../ui/session-report.js';
import { relation } from '../scoring/camelot.js';
import { wrapPhase } from '../scoring/metrics.js';
import { Waveform } from '../ui/waveform.js';

// ---------- dados ----------

const bestOf = (hist) => hist.reduce((m, a) => Math.max(m, a.score), 0);

function attempts(n) {
  return getHistory(`nivel-${n}`);
}

// ---------- telas ----------

export async function render(root, params, app) {
  const [nStr, dupla] = params || [];
  const tracks = await pastaTracks().catch(() => []);
  if (!nStr) return overview(root, tracks, app);
  const n = Number(nStr);
  if (!dupla) return levelPage(root, n, tracks, app);
  if (n === 5) return setSession(root, tracks, app);
  return pairSession(root, n, dupla, tracks, app);
}

function noFolder(root) {
  root.append(
    h(
      'div',
      { class: 'card' },
      h('h2', {}, 'Conecte a sua pasta de músicas'),
      h('p', {}, 'Os níveis usam as músicas da pasta "Treino FLX2" (ou outra com subpastas "Nivel 1", "Nivel 2"...). Conecte a pasta na Biblioteca; o app lê as músicas direto dela, com os hot cues do XML do rekordbox.'),
      h('a', { class: 'btn primary', href: '#/biblioteca' }, 'Abrir a Biblioteca'),
    ),
  );
}

function overview(root, tracks, app) {
  app.placeVirtual(null, { collapsed: true });
  root.append(
    h('h1', {}, 'Níveis'),
    h('p', { class: 'muted' }, 'O programa de treino da sua pasta, nível por nível, com as suas músicas: cada dupla já vem combinada por BPM e som, com os hot cues nos pads. A cada virada, o app mede e dá a nota.'),
  );
  const prog = buildProgram(tracks);
  if (!prog.size) {
    noFolder(root);
    return;
  }
  let sugerido = null;
  for (const n of [1, 2, 3, 4, 5]) {
    const lv = prog.get(n);
    if (!lv) continue;
    const hist = attempts(n);
    const pass = levelPassed(n, hist);
    if (!pass.passou && sugerido === null) sugerido = n;
    const meta = NIVEIS[n];
    root.append(
      h(
        'div',
        { class: `card nivel-card${sugerido === n ? ' sugerido' : ''}` },
        h('div', { class: 'row' }, h('h2', { style: { margin: 0, flex: 1 } }, `Nível ${n} — ${meta.titulo}`), pass.passou ? h('span', { class: 'tag ok' }, 'passou') : sugerido === n ? h('span', { class: 'tag' }, 'o próximo') : null),
        h('p', {}, `Treina: ${meta.treina}.`),
        h('p', { class: 'muted small' }, `${n === 5 ? `${lv.ordem.length} músicas em ordem` : `${lv.duplas.size} duplas`} · ${hist.length} tentativa(s)${hist.length ? ` · melhor nota ${bestOf(hist)}` : ''} · ${pass.progresso}`),
        h('a', { class: 'btn', href: `#/niveis/${n}` }, 'Abrir'),
      ),
    );
  }
  const acervo = tracks.filter((t) => !t.nivel).length;
  if (acervo) root.append(h('div', { class: 'card' }, h('h3', {}, `Acervo e soltas: ${acervo} músicas`), h('p', { class: 'muted' }, 'Sem dupla definida: monte as suas combinações no Modo livre (botão "Minhas músicas…", com o filtro "combina com o outro deck").'), h('a', { class: 'btn', href: '#/livre' }, 'Modo livre')));
}

async function levelPage(root, n, tracks, app) {
  app.placeVirtual(null, { collapsed: true });
  const meta = NIVEIS[n];
  const lv = buildProgram(tracks).get(n);
  root.append(h('a', { href: '#/niveis', class: 'small' }, '← Níveis'), h('h1', {}, `Nível ${n} — ${meta?.titulo || ''}`));
  if (!meta || !lv) {
    noFolder(root);
    return;
  }
  const hist = attempts(n);
  const pass = levelPassed(n, hist);
  const info = await folderInfo();
  const guia = guideSection(info?.guia, n);
  root.append(
    h('p', {}, `Treina: ${meta.treina}.`),
    h('ol', {}, meta.passos.map((p) => h('li', {}, p))),
    h('p', { class: 'muted' }, meta.dica),
    h('p', {}, h('strong', {}, 'Passa de nível quando: '), meta.passa, '. ', pass.passou ? h('span', { class: 'tag ok' }, 'passou') : h('span', { class: 'muted' }, `Agora: ${pass.progresso}.`)),
    guia ? h('details', { class: 'card' }, h('summary', {}, 'O que diz o seu COMECE AQUI.txt'), h('pre', { class: 'guia' }, guia)) : null,
  );
  if (n === 5) {
    root.append(
      h('h2', {}, 'O set'),
      h(
        'ol',
        { class: 'set-list' },
        lv.ordem.map((t) => h('li', {}, `${t.name} · ${fmt(t.bpm, t.bpm % 1 ? 1 : 0)} BPM · ${t.camelot || '?'} · ${t.duration ? mmss(t.duration) : '?'}`)),
      ),
      h('a', { class: 'btn primary', href: '#/niveis/5/set' }, 'Começar o set'),
    );
    return;
  }
  const rows = [...lv.duplas.values()].sort((a, b) => a.dupla.localeCompare(b.dupla));
  root.append(h('h2', {}, `${rows.length} duplas`));
  for (const d of rows) {
    const hd = hist.filter((a) => a.dupla === d.dupla);
    const A = d.A;
    const B = d.B;
    const dif = A?.bpm && B?.bpm ? B.bpm - A.bpm : null;
    const rel = A?.camelot && B?.camelot ? relation(A.camelot, B.camelot) : null;
    root.append(
      h(
        'div',
        { class: 'card dupla' },
        h('div', { class: 'row' }, h('strong', { style: { flex: 1 } }, `Dupla ${d.dupla}`), hd.length ? h('span', { class: `tag ${scoreClass(bestOf(hd))}` }, `melhor ${bestOf(hd)} · ${hd.length}x`) : h('span', { class: 'muted small' }, 'ainda não treinada'), A && B ? h('a', { class: 'btn primary', href: `#/niveis/${n}/${d.dupla}` }, 'Treinar') : h('span', { class: 'tag warn' }, 'falta música')),
        h('div', { class: 'dupla-faixas' }, faixaMini('A', A), faixaMini('B', B, n === 4)),
        h('p', { class: 'muted small' }, [dif !== null ? `B ${dif > 0 ? '+' : ''}${fmt(dif, Math.abs(dif) % 1 ? 1 : 0)} BPM` : null, rel ? `tom: ${rel}` : null].filter(Boolean).join(' · ')),
      ),
    );
  }
}

function faixaMini(papel, t, showKick = false) {
  if (!t) return h('div', { class: 'muted' }, `${papel}: —`);
  const cv = h('canvas', { width: 320, height: 26, class: 'mini-wave' });
  drawOverview(cv, t);
  const kick = showKick ? t.batidaEntra ?? t.kickInSec ?? t.firstKickSec : null;
  return h('div', { class: 'faixa-mini' }, h('span', { class: 'papel' }, papel), h('span', {}, `${t.name} · ${fmt(t.bpm, t.bpm % 1 ? 1 : 0)} BPM · ${t.camelot || '?'}${kick ? ` · batida entra em ${mmss(kick)}` : ''}`), cv);
}

// ---------- desenho dos decks ----------

function deckPanel(n, label) {
  const canvas = h('canvas', { class: 'wave', width: 900, height: 78 });
  const info = h('div', { class: 'small deck-info' });
  const panel = h('div', { class: `card deckpanel d${n}` }, h('div', { class: 'row' }, h('span', { class: 'title' }, label)), info, canvas);
  canvas.addEventListener('click', (e) => {
    const d = engine.deck(n);
    if (!d.loaded) return;
    const r = canvas.getBoundingClientRect();
    d.seek(((e.clientX - r.left) / r.width) * d.duration);
  });
  return { panel, canvas, info, bg: null };
}

function prerender(ui, d, t) {
  const c = document.createElement('canvas');
  c.width = ui.canvas.width;
  c.height = ui.canvas.height;
  drawOverview(c, { ...t, duration: d.duration }, { cues: false, top: 16 });
  const g = c.getContext('2d');
  const m = d.meta;
  const beat = 60 / m.bpm;
  g.fillStyle = 'rgba(255,255,255,0.28)';
  for (let sec = m.firstBeatSec + (m.phraseBeat || 0) * beat; sec < d.duration; sec += 32 * beat) if (sec >= 0) g.fillRect((sec / d.duration) * c.width, 16, 1, c.height - 16);
  ui.bg = c;
}

function drawPanel(ui, d, { hideBpm = false, extra = '' } = {}) {
  const g = ui.canvas.getContext('2d');
  const W = ui.canvas.width;
  const H = ui.canvas.height;
  if (!d.loaded || !ui.bg) {
    g.fillStyle = '#0a0c0f';
    g.fillRect(0, 0, W, H);
    return;
  }
  g.drawImage(ui.bg, 0, 0);
  const pos = d.position();
  g.font = '11px system-ui';
  d.hotcues.forEach((hc, i) => {
    if (hc === null) return;
    const named = d.meta?.cues?.find((c) => c.num === i && Math.abs(c.t - hc) < 0.01);
    const x = (hc / d.duration) * W;
    g.fillStyle = named ? cueColor(named) : '#3ddc84';
    g.fillRect(x - 1, 0, 3, H);
    g.fillText(`${i + 1} ${named ? cueLabel(named) : ''}`, Math.min(x + 3, W - 70), 12);
  });
  g.fillStyle = '#ffffff';
  g.fillRect((pos / d.duration) * W - 1, 0, 2, H);
  const pb = d.phrasePosition();
  const where = pb >= 0 ? `frase ${Math.floor(pb / 32) + 1}, tempo ${Math.floor(((pb % 32) + 32) % 32) + 1}` : 'antes da 1ª frase';
  ui.info.textContent = `${d.meta.title} · ${hideBpm ? '••• BPM' : `${fmt(d.bpm, 1)} BPM (${d.tempoPercent >= 0 ? '+' : ''}${fmt(d.tempoPercent, 1)}%)`} · ${mmss(pos)} / ${mmss(d.duration)} · ${where}${extra}${d.syncOn ? ' · SYNC' : ''}${d.playing ? ' · ▶' : ''}`;
}

/** Ondas que rolam (agulha no meio), uma por deck, com grade, hot cues e começo das frases. */
function zoomPair() {
  const w = { 1: new Waveform({ height: 64 }), 2: new Waveform({ height: 64 }) };
  const box = h('div', { class: 'card zoom' }, h('div', { class: 'row' }, h('strong', {}, 'De perto'), h('span', { class: 'muted small' }, 'agulha no meio; linhas laranja = "1" do compasso; branca grossa = começo da frase')), w[1].canvas, w[2].canvas);
  return {
    box,
    load(n, d) {
      w[n].setBuffer(d.buffer);
    },
    draw(n, d) {
      if (!d.loaded || !w[n].summary) return;
      const pos = d.position();
      const m = d.meta;
      const beat = 60 / m.bpm;
      const markers = [];
      const p0 = m.firstBeatSec + (m.phraseBeat || 0) * beat;
      const k0 = Math.floor((pos - 4 - p0) / (32 * beat));
      for (let k = k0; k <= k0 + 2; k++) markers.push({ sec: p0 + k * 32 * beat, color: 'rgba(255,255,255,0.85)' });
      d.hotcues.forEach((hc, i) => {
        if (hc === null) return;
        const named = m.cues?.find((c) => c.num === i && Math.abs(c.t - hc) < 0.01);
        markers.push({ sec: hc, color: named ? cueColor(named) : '#3ddc84', label: `${i + 1} ${named ? cueLabel(named) : ''}` });
      });
      w[n].draw({ center: pos, windowSec: 6, grids: [{ bpm: m.bpm, downbeatSec: m.firstBeatSec }], markers });
    },
  };
}

/** Quantos tempos faltam para um ponto da faixa (null se já passou ou sem BPM). */
function beatsUntil(d, sec) {
  if (sec === null || sec === undefined || !d.meta?.bpm) return null;
  const b = (sec - d.position()) / (60 / d.meta.bpm);
  return b >= 0 ? b : null;
}

function phaseBar() {
  const box = h('div', { class: 'card' }, h('div', { class: 'row' }, h('strong', {}, 'Fase entre os decks'), h('span', { class: 'muted small' }, 'bolinha no centro = bumbos juntos')), h('div', { class: 'phase' }, h('div', { class: 'center' }), h('div', { class: 'dot' })));
  return {
    box,
    set(ph) {
      const dot = box.querySelector('.dot');
      dot.style.left = ph === null ? '50%' : `${50 + ph * 100}%`;
      dot.style.opacity = ph === null ? 0.2 : 1;
      dot.classList.toggle('good', ph !== null && Math.abs(ph) < 0.04);
    },
  };
}

function phaseBetween(a, b) {
  if (!a.playing || !b.playing || !a.meta?.bpm || !b.meta?.bpm) return null;
  const now = engine.ctx.currentTime;
  return wrapPhase(b.beatPosition(now) - a.beatPosition(now));
}

function resultCard(n, r, t) {
  return h(
    'div',
    { class: 'card result' },
    h('div', { class: 'row' }, h('div', { class: `bigstat ${scoreClass(r.score)}` }, String(r.score)), h('div', {}, h('strong', {}, `Nível ${n}${t.sync ? ' · com SYNC' : ''}`), n === 4 ? h('div', { class: 'muted small' }, `Jeito ${t.jeito}: ${t.jeito === 2 ? 'soltou a B do começo' : 'soltou no PAD 1 (bumbo)'}`) : null)),
    h(
      'table',
      { class: 'partes' },
      h('tbody', {}, r.partes.map((p) => h('tr', {}, h('td', {}, p.nome), h('td', { class: 'num' }, `${p.pontos}/${p.max}`), h('td', { class: 'muted small' }, p.obs)))),
    ),
    r.dicas.length ? h('ul', { class: 'dicas' }, r.dicas.map((d) => h('li', {}, d))) : h('p', { class: 'muted' }, 'Boa! Repita mais vezes até sair sem pensar.'),
  );
}

/** Se a pasta precisa de um clique para liberar a leitura (nova visita), pede antes de abrir as músicas. */
async function ensureFolderAccess(box) {
  const st = await folderStatus();
  if (!st.conectada || st.ok) return true;
  return new Promise((resolve) => {
    box.append(
      h(
        'div',
        { class: 'card' },
        h('p', {}, `A pasta "${st.nome}" está conectada, mas o navegador pede um clique para liberar a leitura nesta visita.`),
        h(
          'button',
          {
            class: 'primary',
            onclick: async (e) => {
              let ok = false;
              try {
                ok = await reopenFolder();
              } catch {
                ok = false;
              }
              if (ok) {
                e.target.closest('.card').remove();
                resolve(true);
              } else toast('Sem a permissão, o app não consegue ler as músicas.', 'warn');
            },
          },
          'Liberar a pasta',
        ),
      ),
    );
  });
}

function setFaders(v1, v2) {
  if (getMode() !== 'simulado') return;
  emitVirtual({ control: 'ch1.fader', action: 'change', value: v1 });
  emitVirtual({ control: 'ch2.fader', action: 'change', value: v2 });
  emitVirtual({ control: 'crossfader', action: 'change', value: 0.5 });
}

// ---------- treino de uma dupla (níveis 1 a 4) ----------

async function pairSession(root, n, duplaId, tracks, app) {
  app.placeVirtual(null);
  app.practiceActive = true;
  const meta = NIVEIS[n];
  const lv = buildProgram(tracks).get(n);
  const dupla = lv?.duplas.get(duplaId);
  root.append(h('a', { href: `#/niveis/${n}`, class: 'small' }, `← Nível ${n}`), h('h1', {}, `Nível ${n} · Dupla ${duplaId}`));
  if (!meta || !dupla?.A || !dupla?.B) {
    noFolder(root);
    return;
  }
  const { A, B } = dupla;
  const all = [...lv.duplas.keys()].sort();
  const next = all[all.indexOf(duplaId) + 1];
  let hideBpm = false;
  const status = h('p', { class: 'status-line' }, 'Abrindo as músicas…');
  const controls = h('div', { class: 'row' });
  const ui1 = deckPanel(1, 'Deck 1 · A (toca primeiro)');
  const ui2 = deckPanel(2, 'Deck 2 · B (entra depois)');
  const phase = phaseBar();
  const zoom = zoomPair();
  const steps = h('ol', { class: 'live-steps' });
  const resultBox = h('div');
  const histBox = h('p', { class: 'muted small' });
  root.append(
    h('p', { class: 'muted' }, `Treina: ${meta.treina}. ${meta.dica}`),
    controls,
    status,
    h('div', { class: 'decks' }, ui1.panel, ui2.panel),
    zoom.box,
    phase.box,
    h('div', { class: 'card' }, h('h3', {}, 'Passo a passo'), steps),
    resultBox,
    histBox,
  );
  const refreshHist = () => {
    const hd = attempts(n).filter((a) => a.dupla === duplaId);
    histBox.textContent = hd.length ? `Nesta dupla: ${hd.length} tentativa(s), melhor ${bestOf(hd)}, última ${hd[hd.length - 1].score}.` : '';
  };
  refreshHist();

  await ensureFolderAccess(resultBox);
  await engine.ensure();
  const d1 = engine.deck(1);
  const d2 = engine.deck(2);
  try {
    await loadIntoDeck(d1, A);
    await loadIntoDeck(d2, B);
  } catch (e) {
    status.textContent = e.message;
    return;
  }
  prerender(ui1, d1, A);
  prerender(ui2, d2, B);
  zoom.load(1, d1);
  zoom.load(2, d2);
  enableRouting();
  let tracker = null;
  let done = false;
  let volta = null; // nível 2: a volta do TEMPO da B ao original, depois da virada

  function positions({ perto = false } = {}) {
    engine.stopAll();
    const entA = d1.hotcues[0] ?? Math.max(0, d1.meta.firstBeatSec);
    const saida = d1.meta.cues?.find((c) => c.num === 4)?.t ?? null;
    const startA = perto && saida !== null ? Math.max(0, saida - 32 * (60 / d1.meta.bpm)) : entA;
    d1.seek(startA);
    d1.cuePoint = startA;
    const startB = n === 4 ? 0 : (d2.hotcues[0] ?? Math.max(0, d2.meta.firstBeatSec));
    d2.seek(startB);
    d2.cuePoint = startB;
    setFaders(0.8, 0);
    tracker = new TransitionTracker({
      engine,
      from: 1,
      to: 2,
      onClose: (t) => finish(t),
    });
    done = false;
    clear(resultBox);
    status.textContent = n === 4 ? 'Toque a A. Escolha o jeito: PAD 1 da B no começo de uma frase da A, ou solte a B do começo calculando o bumbo.' : 'Toque a A (PLAY do deck 1). Quando a A chegar na SAÍDA, aperte o PAD 1 da B.';
  }

  function finish(t) {
    done = true;
    volta = n === 2 && Math.abs(d2.tempoPercent) > 0.15 ? { pct0: d2.tempoPercent, from: null, beats: 0 } : null;
    const r = scoreNivel(n, t);
    addResult({ drill: `nivel-${n}`, drillName: `Nível ${n} — ${meta.titulo}`, score: r.score, dupla: duplaId, mode: getMode(), details: { ok: r.ok, partes: r.partes.map((p) => ({ nome: p.nome, pontos: p.pontos, max: p.max })), sync: t.sync, jeito: t.jeito } });
    clear(resultBox).append(resultCard(n, r, t), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => positions({ perto: true }) }, 'Tentar de novo'), next ? h('a', { class: 'btn', href: `#/niveis/${n}/${next}` }, `Próxima dupla (${next})`) : h('a', { class: 'btn', href: `#/niveis/${n}` }, 'Voltar às duplas')));
    status.textContent = `Nota ${r.score}.`;
    refreshHist();
    resultBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  clear(controls).append(
    h('button', { onclick: () => positions() }, 'Recomeçar'),
    h('button', { onclick: () => positions({ perto: true }), title: 'A fica 32 tempos antes da SAÍDA: dá para repetir a virada sem esperar a música toda' }, 'A uma frase antes da SAÍDA'),
    h('button', { class: 'ghost', onclick: () => tracker?.close(), title: 'Fecha a tentativa agora e dá a nota' }, 'Terminei'),
    n === 2 ? h('label', { class: 'chk' }, h('input', { type: 'checkbox', onchange: (e) => (hideBpm = e.target.checked) }), 'esconder o BPM (desafio)') : null,
  );
  positions();

  const item = (ok, text) => h('li', { class: ok === true ? 'ok' : ok === false ? 'bad' : '' }, `${ok === true ? '✓' : ok === false ? '✗' : '○'} ${text}`);
  let last = performance.now();
  let raf = null;
  let stepsTick = 0;
  const frame = () => {
    const now = performance.now();
    const dt = Math.min(0.2, (now - last) / 1000);
    last = now;
    if (engine.ready) {
      if (tracker && !done) tracker.tick(dt);
      const saida = d1.meta.cues?.find((c) => c.num === 4)?.t ?? null;
      const tA = beatsUntil(d1, saida);
      const kick = d2.meta?.firstKickSec ?? d2.meta?.kickInSec ?? null;
      const tK = n === 4 ? beatsUntil(d2, kick) : null;
      drawPanel(ui1, d1, { hideBpm, extra: tA !== null && tA < 64 ? ` · SAÍDA em ${Math.ceil(tA)} tempos` : '' });
      drawPanel(ui2, d2, { hideBpm, extra: tK !== null ? ` · bumbo em ${Math.ceil(tK)} tempos` : '' });
      zoom.draw(1, d1);
      zoom.draw(2, d2);
      phase.set(phaseBetween(d1, d2));
      if (volta && d2.playing) {
        // passo 4 do nível 2: voltar o TEMPO devagar (só informa, não entra na nota)
        const pct = d2.tempoPercent;
        if (volta.from === null && Math.abs(pct - volta.pct0) > 0.05) volta.from = performance.now();
        if (volta.from !== null) volta.beats = ((performance.now() - volta.from) / 1000) * (d2.bpm / 60);
        if (Math.abs(pct) <= 0.15 && volta.from !== null) {
          status.textContent = `TEMPO da B de volta ao original em ${Math.round(volta.beats)} tempos ${volta.beats >= 16 ? '(devagar, ótimo: ninguém percebe)' : '(rápido: na pista dá para ouvir a música acelerando; faça em 16 tempos ou mais)'}.`;
          volta = null;
        } else status.textContent = `Passo 4: com a A fora, volte o TEMPO da B devagar até o BPM original (agora ${pct >= 0 ? '+' : ''}${fmt(pct, 1)}%).`;
      }
      if (++stepsTick % 6 === 0 && tracker) {
        const st = tracker.start;
        const ent = st ? wrapTo(st.entradaSaida ?? st.entradaFrase, 32) : null;
        const ph = phaseBetween(d1, d2);
        const list = [item(d1.playing ? true : null, 'A tocando no deck 1')];
        if (n === 2) list.push(item(Math.abs(d2.bpm - d1.bpm) <= 0.1 ? true : null, `BPM igual (${hideBpm ? 'escondido' : `${fmt(d1.bpm, 1)} × ${fmt(d2.bpm, 1)}`})`));
        if (n === 3) list.push(item(tracker.inPista ? (tracker.lowBEntrada <= 0.15 ? true : false) : d2.eqValues.low <= 0.15 ? true : null, 'LOW da B fechado antes de ela entrar'));
        list.push(item(st ? (n === 4 && st.jeito === 2 ? null : Math.abs(ent ?? 99) <= 1) : null, st ? (n === 4 && st.jeito === 2 ? 'B solta do começo (jeito 2): o bumbo vai entrar…' : `B solta ${st.cue === 0 ? 'no PAD 1' : ''} ${ent === null ? '' : Math.abs(ent) <= 0.25 ? 'na hora certa' : `${fmt(Math.abs(ent), 1)} tempos ${ent > 0 ? 'atrasada' : 'adiantada'}`}`) : n === 4 ? 'Solte a B (PAD 1 ou do começo)' : 'Solte a B com o PAD 1 na SAÍDA da A'));
        if (n === 4 && st?.jeito === 2) {
          const bf = wrapTo(tracker.bumboBFrase, 32);
          list.push(item(bf === null ? null : Math.abs(bf) <= 1, bf === null ? 'Bumbo da B no começo de uma frase da A' : `Bumbo da B entrou ${Math.abs(bf) <= 0.5 ? 'no começo da frase' : `${fmt(Math.abs(bf), 1)} tempos ${bf > 0 ? 'depois' : 'antes'} do começo da frase`}`));
        }
        list.push(item(ph === null ? null : Math.abs(ph) < 0.06, 'Bumbos juntos (fone)'));
        list.push(item(tracker.inPista ? true : null, 'B entrando na pista (fader 2 subindo)'));
        if (n === 3) {
          const tf = wrapTo(tracker.trocaFrase, 32);
          list.push(item(tf === null ? null : Math.abs(tf) <= 1, tf === null ? 'Troca do grave no "1" da frase' : `Troca do grave ${Math.abs(tf) <= 1 ? 'no "1" da frase' : `${fmt(Math.abs(tf), 1)} tempos fora do "1"`}`));
        }
        list.push(item(done ? true : null, 'A fora da pista (nota)'));
        clear(steps).append(list);
      }
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    app.practiceActive = false;
  };
}

// ---------- nível 5: o set completo ----------

async function setSession(root, tracks, app) {
  app.placeVirtual(null);
  app.practiceActive = true;
  const lv = buildProgram(tracks).get(5);
  root.append(h('a', { href: '#/niveis/5', class: 'small' }, '← Nível 5'), h('h1', {}, 'Nível 5 · Set completo'));
  if (!lv?.ordem.length) {
    noFolder(root);
    return;
  }
  const order = lv.ordem;
  const status = h('p', { class: 'status-line' });
  const controls = h('div', { class: 'row' });
  const ui = { 1: deckPanel(1, 'Deck 1'), 2: deckPanel(2, 'Deck 2') };
  const phase = phaseBar();
  const zoom = zoomPair();
  const listBox = h('ol', { class: 'set-list' });
  const resultBox = h('div');
  let gravar = true;
  let autoLoad = true;
  root.append(
    h('p', { class: 'muted' }, `${NIVEIS[5].treina}: ${order.length} músicas em ordem. ${NIVEIS[5].dica}`),
    controls,
    status,
    h('div', { class: 'decks' }, ui[1].panel, ui[2].panel),
    zoom.box,
    phase.box,
    h('div', { class: 'card' }, h('h3', {}, 'Viradas'), listBox),
    resultBox,
  );
  await ensureFolderAccess(resultBox);
  await engine.ensure();
  const loaded = { 1: null, 2: null }; // índice na ordem
  let nextIdx = 0;
  let from = 1;
  let tracker = null;
  const trans = [];
  let silence = 0;
  let silentRun = 0;
  let everPlayed = false;
  let recording = false;
  let ended = false;

  async function loadInto(n) {
    if (nextIdx >= order.length) return false;
    const i = nextIdx++;
    const d = engine.deck(n);
    await loadIntoDeck(d, order[i]);
    const ent = d.hotcues[0] ?? Math.max(0, d.meta.firstBeatSec);
    d.seek(ent);
    d.cuePoint = ent;
    loaded[n] = i;
    prerender(ui[n], d, order[i]);
    zoom.load(n, d);
    enableRouting();
    drawList();
    return true;
  }

  function newTracker() {
    const to = from === 1 ? 2 : 1;
    tracker = new TransitionTracker({ engine, from, to, onClose: (t) => closeTransition(t) });
  }

  function closeTransition(t) {
    const r = scoreNivel(5, t);
    const to = from === 1 ? 2 : 1;
    trans.push({ score: r.score, partes: r.partes, dicas: r.dicas, de: order[loaded[from]]?.name, para: order[loaded[to]]?.name, idx: loaded[to] });
    from = to;
    drawList();
    status.textContent = `Virada ${trans.length}: nota ${r.score}.`;
    if (loaded[to] === order.length - 1) {
      status.textContent += ' Última música no ar: quando quiser, clique em "Terminei o set".';
    } else if (autoLoad) {
      // carrega a próxima no deck que saiu, quando ele estiver fora da pista
      const free = to === 1 ? 2 : 1;
      const wait = () => {
        if (ended) return;
        if (engine.audibility(free) <= AUDIBLE || !engine.deck(free).playing) {
          engine.deck(free).pause();
          loadInto(free).then(() => newTracker());
        } else setTimeout(wait, 500);
      };
      setTimeout(wait, 800);
      return;
    }
    newTracker();
  }

  function drawList() {
    clear(listBox).append(
      order.map((t, i) => {
        const tr = trans.find((x) => x.idx === i);
        const onDeck = loaded[1] === i ? ' · deck 1' : loaded[2] === i ? ' · deck 2' : '';
        return h('li', { class: tr ? scoreClass(tr.score) : '' }, `${t.name} (${fmt(t.bpm, t.bpm % 1 ? 1 : 0)} BPM)${onDeck}${tr ? ` · virada ${tr.score}` : ''}`);
      }),
    );
  }

  async function finishSet() {
    if (ended) return;
    ended = true;
    // fecha a virada em andamento só se ela começou de verdade (a B entrou na pista)
    if (tracker?.inPista && !tracker.closed) {
      const t = tracker.result();
      tracker.closed = true;
      const r = scoreNivel(5, t);
      trans.push({ score: r.score, partes: r.partes, dicas: r.dicas, de: order[loaded[from]]?.name, para: order[loaded[from === 1 ? 2 : 1]]?.name, idx: loaded[from === 1 ? 2 : 1] });
    }
    let blob = null;
    if (recording) blob = await engine.stopRecording();
    const avg = trans.length ? Math.round(trans.reduce((s, t) => s + t.score, 0) / trans.length) : 0;
    const completo = trans.length >= order.length - 1;
    const worst = [...trans].filter((t) => t.score < 90).sort((a, b) => a.score - b.score).slice(0, 3);
    addResult({ drill: 'nivel-5', drillName: 'Nível 5 — Set completo', score: avg, mode: getMode(), details: { completo, silencioSeg: Math.round(silence * 10) / 10, viradas: trans.length } });
    clear(resultBox).append(
      h(
        'div',
        { class: 'card result' },
        h('div', { class: 'row' }, h('div', { class: `bigstat ${scoreClass(avg)}` }, String(avg)), h('div', {}, h('strong', {}, completo ? 'Set completo!' : `Set até a música ${Math.max(...Object.values(loaded).filter((x) => x !== null)) + 1} de ${order.length}`), h('div', { class: 'muted small' }, `${trans.length} viradas · ${fmt(silence, 1)} s de silêncio na pista`))),
        worst.length ? h('h3', {}, worst.length === 1 ? 'A virada para treinar' : `As ${worst.length} piores viradas (treine só elas)`) : h('p', {}, 'Nenhuma virada abaixo de 90. Grave e escute amanhã com calma: o ouvido acha coisas que a nota não mede.'),
        worst.map((w) => h('div', { class: 'pior' }, h('strong', {}, `${w.score} · ${w.de} → ${w.para}`), h('ul', {}, (w.dicas.length ? w.dicas : w.partes.filter((p) => p.pontos < p.max).map((p) => `${p.nome}: ${p.obs}`)).map((d) => h('li', {}, d))))),
        blob ? h('p', {}, h('a', { href: URL.createObjectURL(blob), download: `set-nivel-5-${new Date().toISOString().slice(0, 10)}.webm`, class: 'btn' }, 'Baixar a gravação')) : null,
        h('button', { class: 'ghost', onclick: () => downloadText(`set-nivel-5-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ media: avg, completo, silencioSeg: silence, viradas: trans.map((t) => ({ de: t.de, para: t.para, nota: t.score })) }, null, 2)) }, 'Baixar o relatório (JSON)'),
      ),
    );
    resultBox.scrollIntoView({ behavior: 'smooth' });
  }

  clear(controls).append(
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: gravar, onchange: (e) => (gravar = e.target.checked) }), 'gravar o set'),
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: autoLoad, onchange: (e) => (autoLoad = e.target.checked) }), 'carregar a próxima sozinho'),
    h(
      'button',
      {
        onclick: async () => {
          const free = from === 1 ? 2 : 1;
          if (engine.deck(free).playing && engine.audibility(free) > AUDIBLE) return toast('O outro deck está na pista.', 'warn');
          engine.deck(free).pause();
          if (await loadInto(free)) newTracker();
          else toast('Acabaram as músicas do set.', 'info');
        },
      },
      'Carregar a próxima no deck livre',
    ),
    h('button', { class: 'primary', onclick: finishSet }, 'Terminei o set'),
  );
  await loadInto(1);
  await loadInto(2);
  setFaders(0.8, 0);
  newTracker();
  status.textContent = 'Toque a primeira (deck 1) e vá virando para a próxima. O app carrega a seguinte no deck que saiu.';

  let last = performance.now();
  let raf = null;
  const frame = () => {
    const now = performance.now();
    const dt = Math.min(0.2, (now - last) / 1000);
    last = now;
    if (engine.ready && !ended) {
      tracker?.tick(dt);
      const d1 = engine.deck(1);
      const d2 = engine.deck(2);
      if (d1.playing || d2.playing) {
        if (!everPlayed && gravar) recording = engine.startRecording() !== false;
        everPlayed = true;
      }
      if (everPlayed && engine.masterRmsDb() < -55) {
        silentRun += dt;
        if (silentRun > 0.5) silence += dt;
      } else silentRun = 0;
      drawPanel(ui[1], d1);
      drawPanel(ui[2], d2);
      zoom.draw(1, d1);
      zoom.draw(2, d2);
      phase.set(phaseBetween(d1, d2));
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    ended = true;
    if (recording) engine.stopRecording();
    app.practiceActive = false;
  };
}

export { deckMeta, buildProgram, guideSection };
