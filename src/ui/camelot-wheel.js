// Roda Camelot em SVG: anel de fora = tons maiores (B), anel de dentro = menores (A).
// Como num relógio, o 12 fica em cima. Clicar num código destaca os tons que combinam.
import { CAMELOT_NAMES, neighbors } from '../scoring/camelot.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, text) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
};

function sector(cx, cy, r0, r1, a0, a1) {
  const p = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x0, y0] = p(r1, a0);
  const [x1, y1] = p(r1, a1);
  const [x2, y2] = p(r0, a1);
  const [x3, y3] = p(r0, a0);
  return `M${x0} ${y0} A${r1} ${r1} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${r0} ${r0} 0 0 0 ${x3} ${y3} Z`;
}

/**
 * @param {object} [o]
 * @param {string} [o.selected] código selecionado (ex.: '8A')
 * @param {boolean} [o.interactive] clicar seleciona e destaca os compatíveis
 * @param {(code:string)=>void} [o.onSelect]
 * @param {boolean} [o.names] mostrar o nome do tom ao passar o mouse
 */
export function camelotWheel({ selected = null, interactive = true, onSelect = null } = {}) {
  const svg = el('svg', { viewBox: '0 0 300 300', class: 'camelot', role: 'img', 'aria-label': 'Roda Camelot' });
  const cells = new Map();
  for (let n = 1; n <= 12; n++) {
    const idx = n % 12; // 12 em cima
    const a0 = ((idx - 0.5) * Math.PI) / 6;
    const a1 = ((idx + 0.5) * Math.PI) / 6;
    for (const [letter, r0, r1] of [
      ['B', 98, 146],
      ['A', 50, 98],
    ]) {
      const code = `${n}${letter}`;
      const g = el('g', { class: `cw-cell cw-${letter}`, 'data-code': code, tabindex: interactive ? 0 : -1 });
      g.append(el('path', { d: sector(150, 150, r0, r1, a0, a1) }));
      const am = (a0 + a1) / 2;
      const rm = (r0 + r1) / 2;
      g.append(el('text', { x: 150 + rm * Math.sin(am), y: 150 - rm * Math.cos(am) + 4, 'text-anchor': 'middle' }, code));
      g.append(el('title', {}, `${code} · ${CAMELOT_NAMES[code]}`));
      if (interactive) {
        const choose = () => {
          set(code);
          onSelect?.(code);
        };
        g.addEventListener('click', choose);
        g.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && choose());
      }
      cells.set(code, g);
      svg.append(g);
    }
  }
  const center = el('text', { x: 150, y: 146, 'text-anchor': 'middle', class: 'cw-center' }, '');
  const center2 = el('text', { x: 150, y: 162, 'text-anchor': 'middle', class: 'cw-center2' }, '');
  svg.append(center, center2);

  function set(code) {
    const ok = code ? new Set(neighbors(code)) : new Set();
    for (const [c, g] of cells) {
      g.classList.toggle('sel', c === code);
      g.classList.toggle('ok', ok.has(c) && c !== code);
    }
    center.textContent = code || 'A = menor';
    center2.textContent = code ? (CAMELOT_NAMES[code] || '').replace(/ \(.*\)/, '') : 'B = maior';
  }
  set(selected);
  return { el: svg, set };
}
