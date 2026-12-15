// Editor de grade de uma faixa própria (parecido com o do rekordbox): toca a faixa no deck 1,
// mostra a forma de onda com a grade e deixa corrigir BPM e o "1".
import { h, clear, fmt } from './dom.js';
import { bus } from '../events.js';
import { engine } from '../audio/engine.js';
import { heardTime } from '../audio/timing.js';
import { enableRouting } from '../audio/routing.js';
import { tapTempo, firstBarSec } from '../audio/analysis.js';
import { Waveform } from './waveform.js';
import { loadIntoDeck } from '../library/tracks.js';

/**
 * @param {object} track registro da biblioteca
 * @param {{onSave:(patch:object)=>void, onClose:()=>void}} cb
 * @returns {{el: HTMLElement, destroy: () => void}}
 */
export function gridEditor(track, { onSave, onClose }) {
  let bpm = track.bpm || 120;
  let downbeat = track.downbeatSec || 0;
  let taps = [];
  let raf = null;
  let alive = true;
  let clickOn = false;
  let lastClick = null;
  const wave = new Waveform({ height: 140 });
  const deck = () => engine.deck(1);

  const el = h('div', { class: 'card grid-editor' });
  const info = h('p', { class: 'muted small' });
  const bpmInput = h('input', { type: 'number', step: '0.01', min: '60', max: '200', 'aria-label': 'BPM da faixa', style: { width: '110px' } });
  const tapInfo = h('span', { class: 'muted small' });

  const setBpm = (v) => {
    if (!(v >= 60 && v <= 200)) return;
    bpm = Math.round(v * 100) / 100;
    bpmInput.value = bpm.toFixed(2);
  };
  bpmInput.addEventListener('change', () => setBpm(Number(bpmInput.value)));

  const pos = (t) => (deck().playing ? deck().positionAt(heardTime(engine.ctx, t)) : deck().position());
  function tap(t = performance.now()) {
    if (!deck().playing) return;
    taps.push(pos(t) * 1000);
    const r = tapTempo(taps);
    tapInfo.textContent = r.bpm ? `${r.taps} toques: ${fmt(r.bpm, 2)} BPM` : `${r.taps} toque(s)`;
    if (r.bpm) setBpm(r.bpm);
  }
  function mark(t = performance.now()) {
    downbeat = pos(t);
  }

  const b = (label, fn, cls = '') => h('button', { class: cls, onclick: fn }, label);
  el.append(
    h('h3', {}, `Grade: ${track.name}`),
    h(
      'p',
      { class: 'muted small' },
      'As linhas laranja são os "1" e as brancas, os outros tempos. Toque a faixa e confira se elas caem em cima dos bumbos do começo ao fim. Corrija o BPM (tap tempo no pad 1 ou espaço, ou os botões) e o "1" (pad 2 ou "Marcar o 1", depois ±5 ms). Dica: confira também perto do fim da faixa; se a grade escorregar lá, o BPM está errado.',
    ),
    h(
      'div',
      { class: 'row', style: { alignItems: 'center' } },
      b('▶/❚❚', () => deck().togglePlay(), 'primary'),
      b('⏮ Início', () => deck().seek(0)),
      b('Meio', () => deck().seek(deck().duration / 2)),
      b('Perto do fim', () => deck().seek(Math.max(0, deck().duration - 30))),
      h('label', { class: 'small' }, h('input', { type: 'checkbox', onchange: (e) => (clickOn = e.target.checked) }), ' clique na grade'),
    ),
    wave.canvas,
    info,
    h(
      'div',
      { class: 'row', style: { alignItems: 'center' } },
      h('strong', {}, 'BPM'),
      b('−1', () => setBpm(bpm - 1)),
      b('−0,1', () => setBpm(bpm - 0.1)),
      b('−0,01', () => setBpm(bpm - 0.01)),
      bpmInput,
      b('+0,01', () => setBpm(bpm + 0.01)),
      b('+0,1', () => setBpm(bpm + 0.1)),
      b('+1', () => setBpm(bpm + 1)),
      b('÷2', () => setBpm(bpm / 2)),
      b('×2', () => setBpm(bpm * 2)),
      b('TAP', () => tap()),
      tapInfo,
    ),
    h(
      'div',
      { class: 'row', style: { alignItems: 'center' } },
      h('strong', {}, 'O "1"'),
      b('Marcar o 1 aqui', () => mark()),
      b('◄ 1 tempo', () => (downbeat -= 60 / bpm)),
      b('◄ 5 ms', () => (downbeat -= 0.005)),
      b('5 ms ►', () => (downbeat += 0.005)),
      b('1 tempo ►', () => (downbeat += 60 / bpm)),
    ),
    h(
      'div',
      { class: 'row' },
      b(
        'Salvar grade conferida',
        () => {
          onSave({ bpm, downbeatSec: firstBarSec(downbeat, bpm), gridChecked: true });
          destroy();
          onClose();
        },
        'primary',
      ),
      b('Cancelar', () => {
        destroy();
        onClose();
      }),
    ),
  );
  setBpm(bpm);

  const off = bus.on('control', (ev) => {
    if (ev.action !== 'press') return;
    const m = /^deck1\.pad(\d)$/.exec(ev.control);
    if (m?.[1] === '1') tap(ev.t);
    if (m?.[1] === '2') mark(ev.t);
  });
  const onKey = (e) => {
    if (e.code === 'Space' && e.target.tagName !== 'INPUT' && !e.repeat) {
      e.preventDefault();
      tap(e.timeStamp);
    }
  };
  window.addEventListener('keydown', onKey);

  function click() {
    if (!clickOn || !deck().playing) return;
    const p = deck().position();
    const beat = 60 / bpm;
    const n = Math.ceil((p - downbeat) / beat);
    if (n === lastClick) return;
    const at = downbeat + n * beat;
    if (at - p > 0.1) return;
    lastClick = n;
    const ctx = engine.ctx;
    const t = ctx.currentTime + (at - p);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = ((n % 4) + 4) % 4 === 0 ? 1760 : 1180;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.06);
  }

  function frame() {
    if (!alive) return;
    if (deck()?.loaded) {
      const p = deck().position();
      wave.draw({ center: p, windowSec: 4, grids: [{ bpm, downbeatSec: downbeat }] });
      const beatN = Math.floor((p - downbeat) / (60 / bpm));
      info.textContent = beatN < 0 ? `${fmt(p, 1)} s · antes do primeiro "1" da sua grade` : `${fmt(p, 1)} s · compasso ${Math.floor(beatN / 4) + 1}, tempo ${(beatN % 4) + 1} na sua grade`;
      click();
    }
    raf = requestAnimationFrame(frame);
  }

  (async () => {
    await engine.ensure();
    enableRouting({ block: ['deck2', 'ch', 'crossfader', 'deck1.tempo', 'deck1.sync', 'deck1.pad'] });
    const d = deck();
    const buf = await loadIntoDeck(d, track);
    // no editor a grade do deck não importa; a faixa toca na velocidade original
    d.setBaseRate(1);
    for (const band of ['hi', 'mid', 'low']) d.setEq(band, 0.5);
    d.setFilter(0.5);
    d.setFader(1);
    engine.deck(2).setFader(0);
    engine.setCrossfader(0);
    d.seek(0);
    wave.setBuffer(buf);
    frame();
  })().catch((e) => {
    clear(el).append(h('p', {}, `Não deu para abrir a faixa: ${e.message}`), b('Fechar', onClose));
  });

  function destroy() {
    if (!alive) return;
    alive = false;
    cancelAnimationFrame(raf);
    off();
    window.removeEventListener('keydown', onKey);
    deck()?.pause?.();
  }
  return { el, destroy };
}
