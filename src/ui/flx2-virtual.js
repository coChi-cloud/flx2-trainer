// FLX2 virtual em SVG.
// - Modo com controladora: espelha cada movimento da FLX2 real.
// - Modo simulado: é a própria controladora (mouse, toque com multitoque, roda do mouse).
// - Também serve para destacar controles (tour, treino "Onde fica?") e para ajustar o layout.
import { CONTROLS, VIEW, getControl, PAD_MODES, exportLayout, DECK_DX, PAD_X, MIXER_X } from '../controls.js';
import { bus, controlState } from '../events.js';
import { emitVirtual, padModeByDeck } from '../input.js';
import { load, save } from '../storage.js';
import { keyHintFor } from './keyboard.js';
import { setOverride } from '../midi/led-sync.js';

const SVGNS = 'http://www.w3.org/2000/svg';

function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) el.setAttribute(k, v);
  for (const c of children) if (c) el.append(c);
  return el;
}

function text(x, y, str, cls = 'lbl', extra = {}) {
  const t = s('text', { x, y, class: cls, 'text-anchor': 'middle', 'dominant-baseline': 'middle', ...extra });
  t.textContent = str;
  return t;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// arco de círculo com centro na origem; ângulos em graus a partir do topo, sentido horário
function arcPath(r, a0, a1) {
  const pt = (a) => [r * Math.sin((a * Math.PI) / 180), -r * Math.cos((a * Math.PI) / 180)];
  const [x0, y0] = pt(a0);
  const [x1, y1] = pt(a1);
  const large = (a1 - a0 + 360) % 360 > 180 ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

// borda serrilhada dos knobs
function gearPath(r, teeth) {
  const pts = [];
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i * Math.PI) / teeth;
    const rr = i % 2 ? r - 1.6 : r;
    pts.push(`${(rr * Math.sin(a)).toFixed(2)},${(-rr * Math.cos(a)).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}

function boxedText(x, y, str, w) {
  const g = s('g', { class: 'lbl' });
  g.append(s('rect', { x: x - w / 2, y: y - 6, width: w, height: 12, rx: 2.5, class: 'print-box' }));
  g.append(text(x, y + 0.5, str, 'print print-xs'));
  return g;
}

function speakerIcon(x, y) {
  return s('path', { d: `M${x - 6} ${y - 3} h3 l4 -4 v14 l-4 -4 h-3 z M${x + 3} ${y - 3} q3 3 0 6`, class: 'side-icon' });
}

function phonesIcon(x, y) {
  return s('path', { d: `M${x - 6} ${y + 5} v-4 a6 6 0 0 1 12 0 v4 M${x - 7} ${y + 1} h3 v6 h-3 z M${x + 4} ${y + 1} h3 v6 h-3 z`, class: 'side-icon' });
}

function deckOf(c) {
  if (c.deck) return c.deck;
  if (c.ch) return c.ch;
  return null;
}

export class Flx2Virtual {
  constructor() {
    this.svg = null;
    this.groups = new Map(); // id -> <g>
    this.jogAngle = { 1: 0, 2: 0 };
    this.virtualShift = { 1: false, 2: false };
    this.padSelect = { 1: false, 2: false };
    this.leds = new Map();
    this.editMode = false;
    this.drags = new Map(); // pointerId -> estado
    this.highlighted = new Set();
    bus.on('control', (ev) => this.reflect(ev));
  }

  mount(container) {
    if (!this.svg) this.build();
    container.append(this.svg);
    return this;
  }

  build() {
    const svg = s('svg', {
      viewBox: `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`,
      class: 'flx2',
      role: 'img',
      'aria-label': 'DDJ-FLX2 virtual',
    });
    const defs = s('defs');
    defs.innerHTML = `
      <radialGradient id="platterGrad" cx="45%" cy="40%" r="65%">
        <stop offset="0%" stop-color="#2b2d32"/><stop offset="75%" stop-color="#18191c"/><stop offset="100%" stop-color="#111214"/>
      </radialGradient>
      <linearGradient id="bodyGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1b1c1f"/><stop offset="100%" stop-color="#121315"/>
      </linearGradient>
      <linearGradient id="capGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#3a3c42"/><stop offset="100%" stop-color="#1f2024"/>
      </linearGradient>
      <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>`;
    svg.append(defs);
    this.buildBody(svg);
    this.layer = s('g', { class: 'controls' });
    svg.append(this.layer);
    for (const c of CONTROLS) {
      const g = this.buildControl(c);
      this.groups.set(c.id, g);
      this.layer.append(g);
    }
    this.blackout = s('g', { class: 'blackout', style: 'display:none' });
    this.blackout.append(s('rect', { x: VIEW.x, y: VIEW.y, width: VIEW.w, height: VIEW.h, rx: 18 }));
    this.blackout.append(text(500, 275, 'Olhe só para a FLX2 real 👀', 'blackout-txt'));
    svg.append(this.blackout);
    this.svg = svg;
    this.attachPointer();
    this.refreshAll();
    this.updatePadModeBadges();
  }

  // Corpo e tudo o que é só impresso (não é controle). Posições do desenho "Top panel" do manual.
  buildBody(svg) {
    const W = VIEW.bodyW;
    const H = VIEW.h;
    const body = s('g', { class: 'print-layer' });
    // conectores da lateral esquerda (saída MASTER e saída de fone)
    body.append(s('rect', { x: -5, y: 42, width: 6, height: 18, rx: 1.5, class: 'jack' }));
    body.append(s('rect', { x: -5, y: 169, width: 6, height: 19, rx: 1.5, class: 'jack' }));
    body.append(s('rect', { x: 0, y: 0, width: W, height: H, rx: 18, class: 'body' }));
    // painéis dos decks e do mixer (as linhas do desenho)
    body.append(s('rect', { x: 5, y: 5, width: 368, height: H - 10, rx: 12, class: 'panel' }));
    body.append(s('rect', { x: 380, y: 5, width: 239, height: H - 10, rx: 10, class: 'panel panel-mixer' }));
    body.append(s('rect', { x: 627, y: 5, width: 368, height: H - 10, rx: 12, class: 'panel' }));
    // ícones da lateral (alto-falante = MASTER, fone = HEADPHONES)
    body.append(speakerIcon(14, 74), phonesIcon(14, 204));
    this.modeLabels = { 1: [], 2: [] };
    for (const n of [1, 2]) {
      const dx = n === 1 ? 0 : DECK_DX;
      body.append(text(n === 1 ? 332 : 660, 55, String(n), 'deck-num'));
      // "+ SEARCH −" impresso junto do jog (deck 1 embaixo à esquerda, deck 2 embaixo à direita)
      const sx = n === 1 ? 50 : 942.5;
      const sy = n === 1 ? 272 : 280;
      const rot = n === 1 ? 52 : -52;
      const sg = s('g', { transform: `translate(${sx},${sy}) rotate(${rot})`, class: 'lbl' });
      sg.append(s('rect', { x: -26, y: -6.5, width: 52, height: 13, rx: 6.5, class: 'print-box' }));
      sg.append(text(0, 0.5, '+ SEARCH −', 'print print-xs'));
      body.append(sg);
      body.append(boxedText(265.5 + dx, 370, 'PAD MODE', 40));
      PAD_MODES.forEach((m, i) => {
        const t = text(PAD_X[i] + dx, 394, m.rotulo, 'print print-sm lbl modelbl');
        this.modeLabels[n].push(t);
        body.append(t);
      });
      body.append(text(187 + dx, 456, 'PERFORMANCE PADS', 'print print-sm lbl'));
    }
    // mixer
    const bt = s('g', { class: 'bt' });
    bt.append(s('rect', { x: 468.5, y: 4, width: 60, height: 57, rx: 6, class: 'bt-window' }));
    bt.append(s('path', { d: 'M494 16 l7 6 -3.5 3 v-12 l3.5 3 -7 6', class: 'bt-icon' }));
    this.btLed = s('rect', { x: 490.5, y: 41, width: 14, height: 5, rx: 2.5, class: 'bt-led' });
    bt.append(this.btLed);
    body.append(bt);
    body.append(text(395, 111, 'EQ', 'print print-sm lbl'), text(602.5, 111, 'EQ', 'print print-sm lbl'));
    body.append(text(MIXER_X, 112.5, 'DDJ-FLX2', 'brand'));
    body.append(boxedText(MIXER_X, 174, 'SMART CFX', 42));
    body.append(text(MIXER_X, 192, 'HEADPHONES', 'print print-sm lbl'));
    body.append(boxedText(MIXER_X, 233.5, '◄ FX SELECT ►', 52));
    const logo = s('g', { class: 'logo' });
    logo.append(s('path', { d: 'M492 270 a8 8 0 1 0 14 4 M506 270 a8 8 0 1 1 -14 4', class: 'logo-mark' }));
    logo.append(text(MIXER_X, 297, 'AlphaTheta', 'print print-xs'));
    body.append(logo);
    svg.append(body);
  }

  buildControl(c) {
    const g = s('g', { class: `ctl kind-${c.kind}${c.side ? ' side' : ''}`, 'data-id': c.id, transform: `translate(${c.x},${c.y})`, tabindex: -1 });
    const title = s('title');
    title.textContent = c.nome;
    g.append(title);
    if (c.kind === 'jog') {
      g.append(s('circle', { r: c.r + 4, class: 'halo' }));
      g.append(s('circle', { r: c.r, class: 'jog-outer' }));
      const rot = s('g', { class: 'jog-rot' });
      rot.append(s('circle', { r: c.ringR, class: 'jog-ring' }));
      // borda texturizada: ovais e pontos (como no desenho do manual)
      const N = 18;
      for (let i = 0; i < N; i++) {
        const a = (i * 360) / N;
        const mid = (c.ringR + c.platterR) / 2;
        rot.append(s('ellipse', { cx: 0, cy: -mid, rx: 12, ry: 6.5, transform: `rotate(${a})`, class: 'jog-oval' }));
        for (const k of [-1, 1]) rot.append(s('circle', { cx: 0, cy: -mid + k * 4, r: 1.3, transform: `rotate(${a + 10})`, class: 'jog-dotp' }));
      }
      rot.append(s('circle', { r: c.platterR, class: 'jog-platter' }));
      rot.append(s('path', { d: arcPath(60, 100, 350), class: 'jog-arc' }));
      rot.append(s('circle', { r: 54, class: 'jog-center' }));
      const ticks = s('g', { class: 'jog-ticks' });
      for (let i = 0; i < 72; i++) ticks.append(s('line', { x1: 0, y1: -38, x2: 0, y2: -50, transform: `rotate(${i * 5})` }));
      rot.append(ticks);
      rot.append(s('circle', { r: 35, class: 'jog-cap' }));
      g.append(rot);
    } else if (c.kind === 'pad') {
      g.append(s('rect', { x: -c.w / 2 - 4, y: -c.hgt / 2 - 4, width: c.w + 8, height: c.hgt + 8, rx: 6, class: 'halo' }));
      g.append(s('rect', { x: -c.w / 2, y: -c.hgt / 2, width: c.w, height: c.hgt, rx: 4.5, class: 'pad-frame' }));
      g.append(s('rect', { x: -c.w / 2 + 3.5, y: -c.hgt / 2 + 3.5, width: c.w - 7, height: c.hgt - 7, rx: 2.5, class: 'btn-face pad-face' }));
    } else if (c.kind === 'button') {
      if (c.round) {
        const r = c.w / 2;
        g.append(s('circle', { r: r + 4, class: 'halo' }));
        g.append(s('circle', { r, class: 'btn-ring' }));
        g.append(s('circle', { r: r - 3.5, class: 'btn-face' }));
        const lines = c.label.includes(' ') && r < 20 ? c.label.split(' ') : [c.label];
        lines.forEach((ln, i) => g.append(text(0, (i - (lines.length - 1) / 2) * 7.5 + 0.5, ln, r < 20 ? 'lbl lbl-btn lbl-tiny' : 'lbl lbl-btn lbl-big')));
      } else {
        g.append(s('rect', { x: -c.w / 2 - 4, y: -c.hgt / 2 - 4, width: c.w + 8, height: c.hgt + 8, rx: 4, class: 'halo' }));
        g.append(s('rect', { x: -c.w / 2, y: -c.hgt / 2, width: c.w, height: c.hgt, rx: 2.5, class: 'btn-face btn-rect' }));
        g.append(text(0, 0.5, c.label, c.icon === 'fone' ? 'lbl lbl-btn lbl-num' : 'lbl lbl-btn lbl-tiny'));
      }
    } else if (c.kind === 'knob' && c.side) {
      // knob da lateral: visto de cima, só a borda aparece para fora do corpo
      g.append(s('rect', { x: -12, y: -12, width: 22, height: 24, rx: 4, class: 'halo' }));
      g.append(s('rect', { x: -8, y: -c.r, width: 9, height: c.r * 2, rx: 2, class: 'knob-face side-knob' }));
      const ind = s('g', { class: 'side-ind' });
      for (let i = -3; i <= 3; i++) ind.append(s('line', { x1: -7, x2: 0, y1: i * 2.4, y2: i * 2.4 }));
      g.append(ind);
      g.append(s('rect', { x: -16, y: -c.r - 2, width: 18, height: c.r * 2 + 4, class: 'hit' }));
    } else if (c.kind === 'knob') {
      const r = c.r;
      g.append(s('circle', { r: r + 7, class: 'halo' }));
      // marcas impressas de mínimo e máximo
      const feet = s('g', { class: 'knob-feet lbl' });
      for (const a of [-135, 135]) feet.append(s('line', { x1: 0, y1: -(r + 3), x2: 0, y2: -(r + 8), transform: `rotate(${a})` }));
      feet.append(s('line', { x1: 0, y1: -(r + 3), x2: 0, y2: -(r + 7), transform: 'rotate(0)' }));
      g.append(feet);
      if (c.color) {
        // ⚠ arcos impressos em volta do CFX: posição aproximada a partir do desenho
        g.append(s('path', { d: arcPath(r + 6, 200, 250), class: 'cfx-arc' }));
        g.append(s('path', { d: arcPath(r + 6, 110, 160), class: 'cfx-arc' }));
      }
      g.append(s('path', { d: gearPath(r, 22), class: 'knob-ring' }));
      g.append(s('circle', { r: r - 4, class: 'knob-face' }));
      const ind = s('g', { class: 'knob-ind' });
      ind.append(s('line', { x1: 0, y1: -r * 0.2, x2: 0, y2: -(r - 2), class: 'knob-line' }));
      g.append(ind);
      g.append(text(0, -(r + (c.color ? 17 : 14)), c.label, 'print print-sm lbl lbl-knob'));
    } else if (c.kind === 'fader') {
      this.buildFader(g, c);
    }
    const hint = text(0, 0, '', 'key-hint');
    g.append(hint);
    g._hint = hint;
    return g;
  }

  buildFader(g, c) {
    const len = c.len;
    if (c.id.endsWith('.tempo')) {
      g.append(s('rect', { x: -30, y: -len / 2 - 14, width: 60, height: len + 28, rx: 6, class: 'halo' }));
      // escala impressa: − em cima, 0 no meio, + embaixo
      const pr = s('g', { class: 'fader-ticks lbl' });
      pr.append(s('line', { x1: -24, x2: 26, y1: -len / 2, y2: -len / 2 }), s('line', { x1: -24, x2: 26, y1: len / 2, y2: len / 2 }));
      pr.append(text(-34.5, -len / 2, '−', 'print'), text(-34.5, 0, '0', 'print print-sm'), text(-34.5, len / 2, '+', 'print'));
      pr.append(s('line', { x1: 23, x2: 27, y1: 0, y2: 0 }));
      g.append(pr);
      g.append(s('rect', { x: -4.5, y: -len / 2 - 10, width: 9, height: len + 20, rx: 4, class: 'fader-track' }));
      const cap = s('g', { class: 'fader-cap' });
      cap.append(s('rect', { x: -22.5, y: -25.5, width: 45, height: 51, rx: 5 }));
      cap.append(s('line', { x1: -22.5, x2: 22.5, y1: -9, y2: -9, class: 'cap-groove' }), s('line', { x1: -22.5, x2: 22.5, y1: 9, y2: 9, class: 'cap-groove' }));
      cap.append(s('line', { x1: -20, x2: 20, y1: 0, y2: 0, class: 'cap-line' }));
      g.append(cap);
      g.append(text(0.5, len / 2 + 21.5, 'TEMPO', 'print print-sm lbl'));
      g.append(s('rect', { x: -30, y: -len / 2 - 14, width: 60, height: len + 28, class: 'hit' }));
    } else if (c.orient === 'v') {
      g.append(s('rect', { x: -32, y: -len / 2 - 16, width: 64, height: len + 32, rx: 6, class: 'halo' }));
      const pr = s('g', { class: 'fader-ticks lbl' });
      for (let i = 0; i <= 8; i++) {
        const y = -len / 2 + 12 + ((len - 12) * i) / 8;
        const w = i === 0 ? 30 : 20;
        pr.append(s('line', { x1: -w, x2: -10, y1: y, y2: y }), s('line', { x1: 10, x2: w, y1: y, y2: y }));
      }
      g.append(pr);
      g.append(s('rect', { x: -3.5, y: -len / 2 - 2, width: 7, height: len + 4, rx: 3.5, class: 'fader-track' }));
      const cap = s('g', { class: 'fader-cap' });
      cap.append(s('rect', { x: -27.5, y: -12.5, width: 55, height: 25, rx: 3.5 }));
      cap.append(s('line', { x1: -27.5, x2: 27.5, y1: -6, y2: -6, class: 'cap-groove' }), s('line', { x1: -27.5, x2: 27.5, y1: 6, y2: 6, class: 'cap-groove' }));
      cap.append(s('line', { x1: -24, x2: 24, y1: 0, y2: 0, class: 'cap-line' }));
      g.append(cap);
      g.append(s('rect', { x: -32, y: -len / 2 - 16, width: 64, height: len + 32, class: 'hit' }));
    } else {
      g.append(s('rect', { x: -len / 2 - 22, y: -32, width: len + 44, height: 64, rx: 6, class: 'halo' }));
      const pr = s('g', { class: 'fader-ticks lbl' });
      pr.append(s('line', { x1: -54, x2: -54, y1: -29, y2: 29 }), s('line', { x1: 53.5, x2: 53.5, y1: -29, y2: 29 }));
      g.append(pr);
      g.append(s('rect', { x: -65, y: -3, width: 130, height: 6, rx: 3, class: 'fader-track' }));
      const cap = s('g', { class: 'fader-cap' });
      cap.append(s('rect', { x: -12.5, y: -27.5, width: 25, height: 55, rx: 3.5 }));
      cap.append(s('line', { x1: -6, x2: -6, y1: -27.5, y2: 27.5, class: 'cap-groove' }), s('line', { x1: 6, x2: 6, y1: -27.5, y2: 27.5, class: 'cap-groove' }));
      cap.append(s('line', { x1: 0, x2: 0, y1: -24, y2: 24, class: 'cap-line' }));
      g.append(cap);
      g.append(s('rect', { x: -len / 2 - 22, y: -32, width: len + 44, height: 64, class: 'hit' }));
    }
  }

  // ---------- estado visual ----------
  valueOf(c) {
    const v = controlState.get(c.id);
    return typeof v === 'number' ? v : c.def ?? 0;
  }

  refreshAll() {
    for (const c of CONTROLS) this.refreshControl(c);
    this.refreshKeyHints();
  }

  refreshControl(c) {
    const g = this.groups.get(c.id);
    if (!g) return;
    if (c.kind === 'knob' && c.side) {
      g.querySelector('.side-ind').setAttribute('transform', `translate(0,${((this.valueOf(c) * 7) % 2.4).toFixed(2)})`);
      g.querySelector('title').textContent = `${c.nome}: ${Math.round(this.valueOf(c) * 100)}%`;
    } else if (c.kind === 'knob') {
      const angle = -135 + this.valueOf(c) * 270;
      g.querySelector('.knob-ind').setAttribute('transform', `rotate(${angle})`);
    } else if (c.kind === 'fader') {
      const v = this.valueOf(c);
      const cap = g.querySelector('.fader-cap');
      if (c.orient === 'v') {
        // tempo: 0 = em cima. faders de canal: 1 = em cima.
        const pos = c.id.endsWith('.tempo') ? -c.len / 2 + v * c.len : c.len / 2 - v * c.len;
        cap.setAttribute('transform', `translate(0,${pos})`);
      } else {
        cap.setAttribute('transform', `translate(${-c.len / 2 + v * c.len},0)`);
      }
    } else if (c.kind === 'jog') {
      g.querySelector('.jog-rot').setAttribute('transform', `rotate(${this.jogAngle[c.deck]})`);
    }
    if (c.kind === 'button' || c.kind === 'pad') {
      g.classList.toggle('pressed', controlState.get(c.id) === true);
    }
  }

  reflect(ev) {
    const c = getControl(ev.control);
    if (!c) return;
    if (c.kind === 'jog' && ev.action === 'delta') {
      this.jogAngle[c.deck] = (this.jogAngle[c.deck] + ev.delta * 2.4) % 360;
    }
    this.refreshControl(c);
    const g = this.groups.get(c.id);
    if (g && ev.source === 'midi') {
      g.classList.remove('touched');
      void g.getBBox();
      g.classList.add('touched');
    }
  }

  // LEDs: estado 'on' | 'blink' | 'dim' | 'off', cor opcional
  setLed(id, state = 'on', color) {
    setOverride(id, state === 'off' ? null : true);
    const g = this.groups.get(id);
    if (!g) return;
    this.leds.set(id, { state, color });
    g.classList.remove('led-on', 'led-blink', 'led-dim');
    if (state !== 'off') g.classList.add(`led-${state}`);
    if (color) g.style.setProperty('--led', color);
    else g.style.removeProperty('--led');
  }

  /** Texto pequeno dentro de um pad (ex.: nome do hot cue) e uma faixa de cor embaixo. */
  setPadText(id, str, color) {
    const g = this.groups.get(id);
    if (!g) return;
    let t = g.querySelector('text.pad-cue');
    let bar = g.querySelector('rect.pad-cue-bar');
    if (!str) {
      t?.remove();
      bar?.remove();
      return;
    }
    const face = g.querySelector('rect.pad-face');
    const w = Number(face?.getAttribute('width')) || 30;
    const hh = Number(face?.getAttribute('height')) || 30;
    const x0 = Number(face?.getAttribute('x')) || -w / 2;
    const y0 = Number(face?.getAttribute('y')) || -hh / 2;
    if (!bar) {
      bar = s('rect', { class: 'pad-cue-bar', x: x0 + 2, y: y0 + hh - 5, width: w - 4, height: 3, rx: 1 });
      g.append(bar);
    }
    bar.setAttribute('fill', color || '#3ddc84');
    if (!t) {
      t = text(0, 0, '', 'pad-cue');
      g.append(t);
    }
    t.textContent = str;
  }

  clearLeds() {
    for (const id of this.leds.keys()) this.setLed(id, 'off');
    this.leds.clear();
  }

  highlight(ids, { kind = 'target' } = {}) {
    this.clearHighlight();
    for (const id of [].concat(ids)) {
      const g = this.groups.get(id);
      if (g) {
        g.classList.add('hl', `hl-${kind}`);
        this.highlighted.add(id);
        setOverride(id, true);
      }
    }
  }

  flash(id, kind = 'ok') {
    const g = this.groups.get(id);
    if (!g) return;
    g.classList.remove('flash-ok', 'flash-err');
    void g.getBBox();
    g.classList.add(`flash-${kind}`);
    setTimeout(() => g.classList.remove(`flash-${kind}`), 600);
  }

  clearHighlight() {
    for (const id of this.highlighted) {
      this.groups.get(id)?.classList.remove('hl', 'hl-target', 'hl-tour');
      setOverride(id, this.leds.has(id) && this.leds.get(id).state !== 'off' ? true : null);
    }
    this.highlighted.clear();
  }

  setLabels(show) {
    this.svg?.classList.toggle('no-labels', !show);
  }

  setBlackout(on) {
    if (this.blackout) this.blackout.style.display = on ? '' : 'none';
  }

  setKeyHints(show) {
    this.svg?.classList.toggle('show-keys', !!show);
  }

  refreshKeyHints() {
    for (const c of CONTROLS) {
      const g = this.groups.get(c.id);
      if (!g) continue;
      const hint = keyHintFor(c.id);
      g._hint.textContent = hint || '';
      let x = 0;
      let y = 0;
      if (c.kind === 'jog') y = c.platterR * 0.62;
      else if (c.kind === 'pad') y = 0.5;
      else if (c.kind === 'knob') x = c.ch === 2 ? c.r + 12 : -(c.r + 12);
      else if (c.kind === 'fader') {
        if (c.id.endsWith('.tempo')) y = -c.len / 2 - 20;
        else if (c.orient === 'v') x = c.ch === 2 ? -40 : 40;
        else y = -38;
      } else if (c.id.endsWith('.sync')) x = -30;
      else y = (c.hgt || 20) / 2 + 9;
      g._hint.setAttribute('x', x);
      g._hint.setAttribute('y', y);
    }
  }

  // O modo atual dos pads aparece no rótulo impresso acima do pad que o escolhe.
  // ⚠ Na FLX2 real, conferir como o modo aparece (cor/LED dos pads).
  updatePadModeBadges() {
    if (!this.modeLabels) return;
    for (const d of [1, 2]) {
      PAD_MODES.forEach((m, i) => this.modeLabels[d][i].classList.toggle('on', m.id === padModeByDeck[d]));
      for (let p = 1; p <= 4; p++) this.groups.get(`deck${d}.pad${p}`)?.classList.toggle('selecting', this.padSelect[d]);
    }
  }

  setEditMode(on) {
    this.editMode = on;
    this.svg?.classList.toggle('editing', on);
  }

  applyPositions() {
    for (const c of CONTROLS) this.groups.get(c.id)?.setAttribute('transform', `translate(${c.x},${c.y})`);
  }

  // ---------- interação ----------
  svgPoint(evt) {
    const pt = this.svg.createSVGPoint();
    pt.x = evt.clientX;
    pt.y = evt.clientY;
    return pt.matrixTransform(this.svg.getScreenCTM().inverse());
  }

  attachPointer() {
    const svg = this.svg;
    svg.addEventListener('pointerdown', (e) => this.onDown(e));
    svg.addEventListener('pointermove', (e) => this.onMove(e));
    svg.addEventListener('pointerup', (e) => this.onUp(e));
    svg.addEventListener('pointercancel', (e) => this.onUp(e));
    svg.addEventListener('lostpointercapture', (e) => this.onUp(e));
    svg.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    svg.addEventListener('dblclick', (e) => this.onDbl(e));
    svg.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  ctlFromEvent(e) {
    const g = e.target.closest?.('g.ctl');
    return g ? getControl(g.dataset.id) : null;
  }

  shiftFor(c) {
    const d = deckOf(c);
    if (c.deck) return this.virtualShift[d];
    return this.virtualShift[1] || this.virtualShift[2];
  }

  onDown(e) {
    const c = this.ctlFromEvent(e);
    if (!c) return;
    e.preventDefault();
    try {
      this.svg.setPointerCapture(e.pointerId);
    } catch {
      /* ignora */
    }
    const p = this.svgPoint(e);
    this.lastDown = { c, t: performance.now() };
    if (this.editMode) {
      this.drags.set(e.pointerId, { c, edit: true, dx: p.x - c.x, dy: p.y - c.y });
      return;
    }
    const st = { c, startY: p.y, startX: p.x, startVal: this.valueOf(c) };
    if (c.kind === 'jog') {
      st.lastAngle = Math.atan2(p.y - c.y, p.x - c.x);
      // por cima (topo sensível ao toque) ou pela borda, como na FLX2 real
      st.variant = Math.hypot(p.x - c.x, p.y - c.y) <= c.platterR ? 'topo' : 'borda';
      if (st.variant === 'topo') emitVirtual({ control: c.id, action: 'press', shift: this.shiftFor(c), t: e.timeStamp });
    }
    this.drags.set(e.pointerId, st);
    if (c.kind === 'button' || c.kind === 'pad') this.press(c, e.timeStamp);
    else if (c.kind === 'fader') this.setFromPoint(c, p, e.timeStamp);
  }

  onMove(e) {
    const st = this.drags.get(e.pointerId);
    if (!st) return;
    const p = this.svgPoint(e);
    const c = st.c;
    if (st.edit) {
      c.x = Math.round(p.x - st.dx);
      c.y = Math.round(p.y - st.dy);
      this.groups.get(c.id).setAttribute('transform', `translate(${c.x},${c.y})`);
      return;
    }
    if (c.kind === 'knob') {
      const v = clamp01(st.startVal - (p.y - st.startY) / 180);
      this.change(c, v, e.timeStamp);
    } else if (c.kind === 'fader') {
      this.setFromPoint(c, p, e.timeStamp);
    } else if (c.kind === 'jog') {
      const a = Math.atan2(p.y - c.y, p.x - c.x);
      let d = a - st.lastAngle;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      st.lastAngle = a;
      const deg = (d * 180) / Math.PI;
      if (Math.abs(deg) > 0.01) emitVirtual({ control: c.id, action: 'delta', delta: deg / 2.4, variant: st.variant, shift: this.shiftFor(c), t: e.timeStamp });
    }
  }

  onUp(e) {
    const st = this.drags.get(e.pointerId);
    if (!st) return;
    this.drags.delete(e.pointerId);
    if (st.edit) {
      load().layoutOverrides = exportLayout();
      save();
      return;
    }
    if (st.c.kind === 'button' || st.c.kind === 'pad') this.release(st.c, e.timeStamp);
    else if (st.c.kind === 'jog' && st.variant === 'topo') emitVirtual({ control: st.c.id, action: 'release', t: e.timeStamp });
  }

  onWheel(e) {
    const c = this.ctlFromEvent(e);
    if (!c || this.editMode) return;
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    if (c.kind === 'knob') this.change(c, clamp01(this.valueOf(c) + dir * 0.03), e.timeStamp);
    else if (c.kind === 'fader') {
      const sign = c.id.endsWith('.tempo') ? -1 : 1;
      this.change(c, clamp01(this.valueOf(c) + sign * dir * 0.02), e.timeStamp);
    } else if (c.kind === 'jog') emitVirtual({ control: c.id, action: 'delta', delta: dir * 2, variant: 'borda', shift: this.shiftFor(c), t: e.timeStamp });
  }

  onDbl(e) {
    // com pointer capture o alvo do dblclick vira o próprio <svg>: usa o último controle tocado
    const c = this.ctlFromEvent(e) || (this.lastDown && performance.now() - this.lastDown.t < 800 ? this.lastDown.c : null);
    if (!c || this.editMode) return;
    if (c.kind === 'knob' || c.kind === 'fader') this.change(c, c.def ?? 0.5, e.timeStamp);
  }

  setFromPoint(c, p, t) {
    let v;
    if (c.orient === 'v') {
      const rel = (p.y - (c.y - c.len / 2)) / c.len; // 0 em cima
      v = c.id.endsWith('.tempo') ? rel : 1 - rel;
    } else {
      v = (p.x - (c.x - c.len / 2)) / c.len;
    }
    this.change(c, clamp01(v), t);
  }

  change(c, v, t) {
    emitVirtual({ control: c.id, action: 'change', value: v, t });
  }

  press(c, t) {
    const d = deckOf(c);
    if (c.id.endsWith('.shift')) {
      this.virtualShift[d] = true;
    }
    // Seleção do modo dos pads (emula o hardware): SHIFT + BEAT SYNC, depois pads 1–4
    if (c.id.endsWith('.sync') && this.virtualShift[d]) {
      this.padSelect[d] = !this.padSelect[d];
      this.updatePadModeBadges();
      emitVirtual({ control: c.id, action: 'press', shift: true, t });
      return;
    }
    if (c.kind === 'pad' && this.padSelect[d]) {
      if (c.pad <= 4) {
        padModeByDeck[d] = PAD_MODES[c.pad - 1].id;
        bus.emit('padmode', { deck: d, mode: padModeByDeck[d] });
      }
      this.padSelect[d] = false;
      this.updatePadModeBadges();
      return;
    }
    const ev = { control: c.id, action: 'press', shift: this.shiftFor(c), t };
    if (c.kind === 'pad') ev.padMode = padModeByDeck[d];
    emitVirtual(ev);
  }

  release(c, t) {
    const d = deckOf(c);
    if (c.id.endsWith('.shift')) this.virtualShift[d] = false;
    emitVirtual({ control: c.id, action: 'release', shift: this.shiftFor(c), t });
  }
}

export const virtual = new Flx2Virtual();

bus.on('padmode', (e) => {
  if (e?.deck) virtual.padSelect[e.deck] = false;
  virtual.updatePadModeBadges();
});
bus.on('control', (ev) => {
  // SHIFT + BEAT SYNC na FLX2 real liga/desliga a escolha do modo (os pads 1–4 piscam na virtual)
  const m = /^deck([12])\.sync$/.exec(ev.control);
  if (ev.source === 'midi' && m && ev.action === 'press' && ev.shift) {
    virtual.padSelect[m[1]] = !virtual.padSelect[m[1]];
    virtual.updatePadModeBadges();
  }
});
