// FLX2 virtual em SVG.
// - Modo com controladora: espelha cada movimento da FLX2 real.
// - Modo simulado: é a própria controladora (mouse, toque com multitoque, roda do mouse).
// - Também serve para destacar controles (tour, treino "Onde fica?") e para ajustar o layout.
import { CONTROLS, VIEW, getControl, PAD_MODES, exportLayout } from '../controls.js';
import { bus, controlState } from '../events.js';
import { emitVirtual, padModeByDeck } from '../input.js';
import { load, save } from '../storage.js';
import { keyHintFor } from './keyboard.js';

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
      viewBox: `0 0 ${VIEW.w} ${VIEW.h}`,
      class: 'flx2',
      role: 'img',
      'aria-label': 'DDJ-FLX2 virtual',
    });
    const defs = s('defs');
    defs.innerHTML = `
      <radialGradient id="jogGrad" cx="50%" cy="45%" r="60%">
        <stop offset="0%" stop-color="#3a414b"/><stop offset="70%" stop-color="#1d2228"/><stop offset="100%" stop-color="#111418"/>
      </radialGradient>
      <linearGradient id="bodyGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#22272e"/><stop offset="100%" stop-color="#161a1f"/>
      </linearGradient>
      <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>`;
    svg.append(defs);
    svg.append(s('rect', { x: 4, y: 4, width: VIEW.w - 8, height: VIEW.h - 8, rx: 28, class: 'body' }));
    svg.append(s('rect', { x: 380, y: 24, width: 240, height: VIEW.h - 48, rx: 16, class: 'mixer-bg' }));
    svg.append(text(500, 34, 'DDJ-FLX2', 'brand'));
    svg.append(s('circle', { cx: 500, cy: 92, r: 4, class: 'bt-led' }));
    svg.append(text(150, 30, 'DECK 1', 'deck-tag'));
    svg.append(text(850, 30, 'DECK 2', 'deck-tag'));
    this.modeBadge = { 1: text(300, 30, '', 'padmode-tag'), 2: text(700, 30, '', 'padmode-tag') };
    svg.append(this.modeBadge[1], this.modeBadge[2]);
    this.layer = s('g', { class: 'controls' });
    svg.append(this.layer);
    for (const c of CONTROLS) {
      const g = this.buildControl(c);
      this.groups.set(c.id, g);
      this.layer.append(g);
    }
    this.blackout = s('g', { class: 'blackout', style: 'display:none' });
    this.blackout.append(s('rect', { x: 0, y: 0, width: VIEW.w, height: VIEW.h, rx: 28 }));
    this.blackout.append(text(500, 300, 'Olhe só para a FLX2 real 👀', 'blackout-txt'));
    svg.append(this.blackout);
    this.svg = svg;
    this.attachPointer();
    this.refreshAll();
    this.updatePadModeBadges();
  }

  buildControl(c) {
    const g = s('g', { class: `ctl kind-${c.kind}`, 'data-id': c.id, transform: `translate(${c.x},${c.y})`, tabindex: -1 });
    const title = s('title');
    title.textContent = c.nome;
    g.append(title);
    if (c.kind === 'jog') {
      g.append(s('circle', { r: c.r, class: 'jog-outer' }));
      g.append(s('circle', { r: c.r * 0.66, class: 'jog-platter' }));
      const rot = s('g', { class: 'jog-rot' });
      rot.append(s('line', { x1: 0, y1: -c.r * 0.64, x2: 0, y2: -c.r * 0.92, class: 'jog-marker' }));
      rot.append(s('circle', { cx: 0, cy: -c.r * 0.5, r: 6, class: 'jog-dot' }));
      g.append(rot);
      g.append(s('circle', { r: 16, class: 'jog-hub' }));
      g.append(text(0, c.r * 0.35, 'JOG', 'lbl lbl-jog'));
    } else if (c.kind === 'button' || c.kind === 'pad') {
      const rx = c.round ? c.hgt / 2 : c.kind === 'pad' ? 7 : 6;
      g.append(s('rect', { x: -c.w / 2, y: -c.hgt / 2, width: c.w, height: c.hgt, rx, class: 'btn-face' }));
      const label = c.icon === 'fone' ? '🎧 CUE' : c.label;
      g.append(text(0, 1, label, c.kind === 'pad' ? 'lbl lbl-pad' : 'lbl lbl-btn'));
    } else if (c.kind === 'knob') {
      g.append(s('circle', { r: c.r + 6, class: 'knob-ring' }));
      g.append(s('circle', { r: c.r, class: `knob-face ${c.color ? 'knob-color' : ''}` }));
      const ind = s('g', { class: 'knob-ind' });
      ind.append(s('line', { x1: 0, y1: -c.r * 0.15, x2: 0, y2: -c.r * 0.92, class: 'knob-line' }));
      g.append(ind);
      g.append(text(-c.r - 20, 0, c.label, 'lbl lbl-knob'));
    } else if (c.kind === 'fader') {
      const v = c.orient === 'v';
      const len = c.len;
      if (v) g.append(s('rect', { x: -3, y: -len / 2, width: 6, height: len, rx: 3, class: 'fader-track' }));
      else g.append(s('rect', { x: -len / 2, y: -3, width: len, height: 6, rx: 3, class: 'fader-track' }));
      // marcas
      const ticks = s('g', { class: 'fader-ticks' });
      for (let i = 0; i <= 10; i++) {
        const p = -len / 2 + (len * i) / 10;
        if (v) ticks.append(s('line', { x1: -14, x2: -9, y1: p, y2: p }));
        else ticks.append(s('line', { y1: -14, y2: -9, x1: p, x2: p }));
      }
      if (c.id.endsWith('.tempo')) {
        // marca do centro (0%)
        ticks.append(s('line', { x1: -16, x2: 16, y1: 0, y2: 0, class: 'tempo-zero' }));
      }
      g.append(ticks);
      const cap = s('g', { class: 'fader-cap' });
      if (v) cap.append(s('rect', { x: -17, y: -9, width: 34, height: 18, rx: 3 }));
      else cap.append(s('rect', { x: -9, y: -17, width: 18, height: 34, rx: 3 }));
      cap.append(s('line', v ? { x1: -14, x2: 14, y1: 0, y2: 0 } : { x1: 0, x2: 0, y1: -14, y2: 14 }));
      g.append(cap);
      const ly = v ? len / 2 + 16 : 30;
      g.append(text(0, v && c.id.endsWith('.tempo') ? -len / 2 - 14 : ly, c.label, 'lbl lbl-fader'));
      // área de toque maior
      if (v) g.append(s('rect', { x: -24, y: -len / 2 - 10, width: 48, height: len + 20, class: 'hit' }));
      else g.append(s('rect', { x: -len / 2 - 10, y: -24, width: len + 20, height: 48, class: 'hit' }));
    }
    const hint = text(0, 0, '', 'key-hint');
    g.append(hint);
    g._hint = hint;
    return g;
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
    if (c.kind === 'knob') {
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
    const g = this.groups.get(id);
    if (!g) return;
    this.leds.set(id, { state, color });
    g.classList.remove('led-on', 'led-blink', 'led-dim');
    if (state !== 'off') g.classList.add(`led-${state}`);
    if (color) g.style.setProperty('--led', color);
    else g.style.removeProperty('--led');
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
    for (const id of this.highlighted) this.groups.get(id)?.classList.remove('hl', 'hl-target', 'hl-tour');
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
      const off = c.kind === 'jog' ? c.r * 0.62 : c.kind === 'knob' ? c.r + 14 : c.kind === 'fader' ? 0 : (c.hgt || 20) / 2 + 10;
      if (c.kind === 'fader') {
        g._hint.setAttribute('x', c.orient === 'v' ? 28 : 0);
        g._hint.setAttribute('y', c.orient === 'v' ? 0 : -26);
      } else {
        g._hint.setAttribute('x', 0);
        g._hint.setAttribute('y', off);
      }
    }
  }

  updatePadModeBadges() {
    for (const d of [1, 2]) {
      const m = PAD_MODES.find((p) => p.id === padModeByDeck[d]);
      this.modeBadge[d].textContent = this.padSelect[d] ? 'Escolha o modo: pads 1–4' : `Pads: ${m ? m.nome : ''}`;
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
    if (c.kind === 'jog') st.lastAngle = Math.atan2(p.y - c.y, p.x - c.x);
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
      if (Math.abs(deg) > 0.01) emitVirtual({ control: c.id, action: 'delta', delta: deg / 2.4, shift: this.shiftFor(c), t: e.timeStamp });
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
    } else if (c.kind === 'jog') emitVirtual({ control: c.id, action: 'delta', delta: dir * 2, shift: this.shiftFor(c), t: e.timeStamp });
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

bus.on('padmode', () => virtual.updatePadModeBadges());
bus.on('control', (ev) => {
  if (ev.source === 'midi' && ev.padMode) virtual.updatePadModeBadges();
});
