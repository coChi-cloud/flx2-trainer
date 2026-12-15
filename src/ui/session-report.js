// Relatório da sessão do modo livre: linha do tempo com as transições (cor pela nota) e os erros
// marcados. Clicar numa transição ou num erro mostra os detalhes. Com a gravação (Fase 3),
// o clique também toca o trecho (ver `onSeek`).
import { h, clear, scoreClass, fmt } from './dom.js';

const ERR_COLORS = { sincronia: '#ff5470', graves: '#ff9f1a', nivel: '#ffc83d', silencio: '#9aa4b2', frase: '#8f7bff', harmonia: '#2fd3c6', entrada: '#5f6a78' };
const ERR_NAMES = { sincronia: 'Sincronia', graves: 'Graves', nivel: 'Volume', silencio: 'Silêncio', frase: 'Frase', harmonia: 'Harmonia', entrada: 'Entrada' };

export function mmss(s) {
  s = Math.max(0, s);
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

/**
 * @param {object} o
 * @param {number} o.durationSec
 * @param {object[]} o.transitions { score, reasons, startSec, endSec, sync, keys }
 * @param {object[]} o.events { t, tipo, texto, trans }
 * @param {object|null} o.challenge { nome, ok, falta }
 * @param {(sec:number)=>void} [o.onSeek] tocar o trecho (gravação)
 */
export function sessionReport({ durationSec, transitions, events, challenge = null, onSeek = null, crowd = null }) {
  const total = Math.max(durationSec, 1);
  const pct = (t) => `${Math.min(100, Math.max(0, (t / total) * 100))}%`;
  const detail = h('div', { class: 'report-detail' }, h('span', { class: 'muted' }, 'Clique numa transição ou num erro da linha do tempo para ver o que aconteceu.'));
  const showTransition = (i) => {
    const t = transitions[i];
    clear(detail).append(
      h('strong', {}, `Transição ${i + 1}: nota ${t.score}`),
      h('span', { class: 'muted small' }, ` · de ${mmss(t.startSec)} a ${mmss(t.endSec)}${t.sync ? ' · com SYNC' : ''}${t.keys?.from && t.keys?.to ? ` · tons ${t.keys.from} → ${t.keys.to}` : ''}`),
      h('ul', { class: 'reasons' }, t.reasons.map((r) => h('li', {}, r))),
      onSeek ? h('button', { class: 'small', onclick: () => onSeek(t.startSec) }, '▶ Ouvir este trecho') : null,
    );
  };
  const showEvent = (e) => {
    clear(detail).append(
      h('strong', {}, `${ERR_NAMES[e.tipo] || e.tipo} aos ${mmss(e.t)}`),
      h('p', {}, e.texto, e.trans !== null && e.trans !== undefined ? ` (durante a transição ${e.trans + 1})` : ''),
      onSeek ? h('button', { class: 'small', onclick: () => onSeek(Math.max(0, e.t - 2)) }, '▶ Ouvir o trecho') : null,
    );
  };
  const bar = h('div', { class: 'timeline', role: 'list' });
  transitions.forEach((t, i) =>
    bar.append(
      h('button', {
        class: `tl-trans ${scoreClass(t.score)}`,
        style: { left: pct(t.startSec), width: `max(6px, ${pct(t.endSec - t.startSec)})` },
        title: `Transição ${i + 1}: ${t.score}`,
        'aria-label': `Transição ${i + 1}, nota ${t.score}`,
        onclick: () => showTransition(i),
      }),
    ),
  );
  for (const e of events) {
    if (e.tipo === 'entrada') continue;
    bar.append(
      h('button', {
        class: 'tl-err',
        style: { left: pct(e.t), background: ERR_COLORS[e.tipo] || '#fff' },
        title: `${ERR_NAMES[e.tipo] || e.tipo} aos ${mmss(e.t)}: ${e.texto}`,
        'aria-label': `${ERR_NAMES[e.tipo] || e.tipo} aos ${mmss(e.t)}`,
        onclick: () => showEvent(e),
      }),
    );
  }
  const legend = h(
    'div',
    { class: 'tl-legend small' },
    Object.entries(ERR_NAMES)
      .filter(([k]) => k !== 'entrada')
      .map(([k, v]) => h('span', {}, h('i', { style: { background: ERR_COLORS[k] } }), v)),
  );
  return h(
    'div',
    { class: 'card report' },
    h('h3', {}, 'Relatório da sessão'),
    challenge ? h('p', {}, challenge.ok ? `✓ Desafio cumprido: ${challenge.nome}` : `✗ Desafio não cumprido: ${challenge.nome} (${challenge.falta})`) : null,
    h('div', { class: 'tl-scale small muted' }, h('span', {}, '0:00'), h('span', {}, mmss(total))),
    bar,
    legend,
    detail,
    crowd ? crowdChart(crowd, total) : null,
    h('p', { class: 'muted small' }, 'A nota mede só o que dá para medir (sincronia, graves, volume, frase, harmonia e silêncio). Gosto e escolha musical ficam de fora.'),
  );
}

/** Ranking do modo livre, separado entre sessões "de ouvido" e "com SYNC" (e por modo). */
export function rankingCard(history) {
  const col = (titulo, list) =>
    h(
      'div',
      {},
      h('h4', {}, titulo),
      list.length
        ? h(
            'ol',
            { class: 'ranking' },
            list.slice(0, 5).map((r) =>
              h(
                'li',
                {},
                h('span', { class: `score-badge ${scoreClass(r.score)}` }, String(r.score)),
                ` ${new Date(r.at || r.date || Date.now()).toLocaleDateString('pt-BR')} · ${r.details?.transitions ?? '?'} transições · ${r.mode === 'controladora' ? 'controladora' : 'simulado'}${r.details?.challenge?.ok ? ' · desafio ✓' : ''}`,
              ),
            ),
          )
        : h('p', { class: 'muted small' }, 'Nenhuma sessão ainda.'),
    );
  const sorted = [...history].sort((a, b) => b.score - a.score);
  const ouvido = sorted.filter((r) => !r.details?.syncUsed);
  const sync = sorted.filter((r) => r.details?.syncUsed);
  return h(
    'div',
    { class: 'card' },
    h('h3', {}, 'Ranking do modo livre'),
    h('p', { class: 'muted small' }, 'Usar o SYNC não tira ponto, mas a sessão entra num ranking separado. Controladora e simulado aparecem marcados, porque não são comparáveis.'),
    h('div', { class: 'grid2' }, col('De ouvido', ouvido), col('Com SYNC', sync)),
  );
}

export { fmt };

function crowdChart(crowd, total) {
  const W = 600;
  const H = 90;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'crowdchart');
  const pts = crowd.path.map((p) => `${((p.t / total) * W).toFixed(1)},${(H - (p.v / 100) * H).toFixed(1)}`);
  const line = document.createElementNS(NS, 'polyline');
  line.setAttribute('points', pts.join(' '));
  svg.append(line);
  return h('div', {}, h('h4', {}, `Pista virtual: terminou em ${Math.round(crowd.final)}`), svg, h('p', { class: 'muted small' }, 'Mecânica de jogo com regras explícitas, não é uma leitura de público de verdade.'));
}
