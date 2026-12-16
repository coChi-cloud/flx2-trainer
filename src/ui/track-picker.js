// Seletor de músicas (pasta e Biblioteca): busca, filtro por grupo e "combina com o outro deck".
import { h, clear, fmt, openOverlay, closeOverlay } from './dom.js';
import { drawOverview } from './track-art.js';
import { mmss } from './session-report.js';
import { neighbors } from '../scoring/camelot.js';

const ORDER = ['Nível 1', 'Nível 2', 'Nível 3', 'Nível 4', 'Nível 5', 'Pasta principal', 'Acervo', 'Arrastadas'];

/**
 * Quanto uma faixa combina com a do outro deck (0 = nada, maior = melhor): BPM perto e tom vizinho.
 * @param {{bpm:number, camelot?:string}} t
 * @param {{bpm:number, key?:string}|null} other
 */
export function matchScore(t, other) {
  if (!other?.bpm || !t.bpm) return 0;
  const pct = Math.abs(t.bpm / other.bpm - 1) * 100;
  let s = pct <= 1 ? 3 : pct <= 2.5 ? 2 : pct <= 4 ? 1 : 0;
  if (other.key && t.camelot) s += neighbors(other.key).includes(t.camelot) ? 2 : 0;
  return s;
}

/**
 * Abre o seletor.
 * @param {{title:string, tracks:object[], other?:{bpm:number,key?:string}|null, onPick:(t:object)=>void}} o
 */
export function openTrackPicker({ title, tracks, other = null, onPick, multi = false }) {
  const added = new Set();
  let q = '';
  let grupo = '';
  let combina = false;
  const groupOf = (t) => (t.source === 'pasta' ? t.grupo : 'Arrastadas');
  const groups = [...new Set(tracks.map(groupOf))].sort((a, b) => (ORDER.indexOf(a) + 99) % 99 - (ORDER.indexOf(b) + 99) % 99);
  const list = h('div', { class: 'picker-list', role: 'list' });
  const count = h('span', { class: 'muted small' });
  const search = h('input', {
    type: 'search',
    placeholder: 'Buscar…',
    'aria-label': 'Buscar música',
    oninput: (e) => {
      q = e.target.value.toLowerCase();
      draw();
    },
  });
  const close = () => {
    document.removeEventListener('keydown', onKey);
    closeOverlay();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);

  function draw() {
    let shown = tracks.filter((t) => (!grupo || groupOf(t) === grupo) && (!q || `${t.name} ${t.rel || ''} ${t.bpm} ${t.camelot || ''}`.toLowerCase().includes(q)));
    if (combina && other) shown = shown.filter((t) => matchScore(t, other) >= 2).sort((a, b) => matchScore(b, other) - matchScore(a, other) || Math.abs(a.bpm - other.bpm) - Math.abs(b.bpm - other.bpm));
    count.textContent = `${shown.length} música(s)`;
    clear(list).append(
      shown.slice(0, 300).map((t) => {
        const cv = h('canvas', { width: 160, height: 22, class: 'mini-wave' });
        drawOverview(cv, t);
        const m = matchScore(t, other);
        return h(
          'button',
          {
            class: 'picker-row',
            role: 'listitem',
            onclick: (e) => {
              if (!multi) close();
              onPick(t);
              if (multi) {
                added.add(t.id);
                e.currentTarget.classList.add('added');
              }
            },
          },
          h('span', { class: 'pasta-name' }, t.name),
          h('span', { class: 'pasta-meta' }, `${t.bpm ? fmt(t.bpm, t.bpm % 1 ? 1 : 0) : '?'} BPM · ${t.camelot || '?'} · ${t.duration ? mmss(t.duration) : '?'}`),
          h('span', { class: 'muted small' }, `${groupOf(t)}${t.dupla ? ` · dupla ${t.dupla}${t.papel || ''}` : ''}${t.ordem && !t.dupla && t.nivel ? ` · #${t.ordem}` : ''}`),
          cv,
          other && m >= 3 ? h('span', { class: 'tag ok' }, 'combina') : null,
          multi && added.has(t.id) ? h('span', { class: 'tag ok' }, 'no set') : null,
        );
      }),
      shown.length > 300 ? h('p', { class: 'muted small' }, 'Mostrando 300. Use a busca para achar as outras.') : null,
      shown.length ? null : h('p', { class: 'muted' }, tracks.length ? 'Nada com esse filtro.' : 'Nenhuma música ainda: conecte a sua pasta na Biblioteca.'),
    );
  }

  const card = h(
    'div',
    { class: 'card picker', role: 'dialog', 'aria-label': title },
    h('div', { class: 'row' }, h('h2', { style: { margin: 0, flex: 1 } }, title), multi ? h('span', { class: 'muted small' }, 'Clique para adicionar; feche quando terminar.') : null, h('button', { class: multi ? 'primary' : 'ghost', onclick: close, 'aria-label': 'Fechar' }, multi ? 'Pronto' : '✕')),
    h(
      'div',
      { class: 'row' },
      search,
      h(
        'select',
        { 'aria-label': 'Grupo', onchange: (e) => ((grupo = e.target.value), draw()) },
        h('option', { value: '' }, 'Todas'),
        groups.map((g) => h('option', { value: g }, g)),
      ),
      other ? h('label', { class: 'chk' }, h('input', { type: 'checkbox', onchange: (e) => ((combina = e.target.checked), draw()) }), `combina com o outro deck (${fmt(other.bpm, 1)} BPM${other.key ? `, ${other.key}` : ''})`) : null,
      count,
    ),
    list,
  );
  openOverlay(card);
  draw();
  setTimeout(() => search.focus(), 30);
  return { close };
}
