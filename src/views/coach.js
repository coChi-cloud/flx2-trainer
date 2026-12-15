// Modo Coach: o app só escuta a FLX2 enquanto você toca no rekordbox, e avisa na hora quando
// algo arriscado acontece no mixer. Não toca som e não mexe nos LEDs.
import { h, clear, toast, downloadText } from '../ui/dom.js';
import { bus, controlState } from '../events.js';
import * as midi from '../midi/connection.js';
import { getMode } from '../input.js';
import { getControl } from '../controls.js';
import { coachInit, coachCheck, coachFaderMoved, COACH_RULES } from '../scoring/coach.js';
import { suspendLeds } from '../midi/led-sync.js';
import { mmss } from '../ui/session-report.js';

const val = (id) => {
  const v = controlState.get(id);
  return typeof v === 'number' ? v : getControl(id)?.def ?? 0.5;
};

export function render(root, _p, app) {
  app.placeVirtual(null, { collapsed: true });
  let st = null;
  let t0 = 0;
  let timer = null;
  let syncs = 0;

  const statusBox = h('div', { class: 'card' });
  const live = h('div', { class: 'coach-live' });
  const logBox = h('div');
  root.append(
    h('h1', {}, 'Modo Coach'),
    h(
      'p',
      { class: 'muted' },
      'Toque no rekordbox normalmente. O app só escuta a FLX2 (não toca som) e avisa na hora quando aparece um risco no mixer: graves somados, fader e EQ no máximo juntos, crossfader brigando com o fader. No fim, você recebe um relatório da sessão.',
    ),
    h(
      'div',
      { class: 'card' },
      h('strong', {}, 'Antes de começar'),
      h(
        'ul',
        { class: 'small' },
        h('li', {}, 'macOS: o rekordbox e o navegador costumam conseguir abrir a FLX2 ao mesmo tempo.'),
        h('li', {}, 'Windows: só funciona com o Windows MIDI Services (vários programas na mesma porta). Sem ele, quem abrir primeiro fica com a FLX2: o app mostra "porta ocupada".'),
        h('li', {}, 'Como o app não sabe o que o rekordbox está tocando, os avisos são palpites pela posição dos controles. Um aviso só aparece quando a situação dura um pouco.'),
      ),
    ),
    statusBox,
    live,
    logBox,
  );

  function renderStatus() {
    const s = midi.getStatus();
    const ok = s.state === 'connected';
    clear(statusBox).append(
      h('p', {}, ok ? `✓ ${s.message}` : `FLX2: ${s.message || 'não conectada'}`),
      !ok ? h('button', { onclick: () => midi.connect() }, 'Conectar a FLX2') : null,
      st
        ? h('button', { class: 'warn', onclick: stop }, 'Encerrar e ver o relatório')
        : h('button', { class: 'primary', disabled: !ok && getMode() !== 'simulado', onclick: start }, 'Começar a escutar'),
      !ok ? h('p', { class: 'muted small' }, 'Sem a FLX2, dá para testar o Coach com a FLX2 virtual (modo simulado).') : null,
    );
  }

  const offStatus = bus.on('midi-status', renderStatus);

  const offCtl = bus.on('control', (ev) => {
    if (!st) return;
    const t = (performance.now() - t0) / 1000;
    const m = /^ch([12])\.fader$/.exec(ev.control);
    if (m && ev.action === 'change') coachFaderMoved(st, Number(m[1]), t);
    if (/^deck[12]\.sync$/.test(ev.control) && ev.action === 'press' && !ev.shift) syncs++;
  });

  function values() {
    return {
      ch1: { fader: val('ch1.fader'), hi: val('ch1.hi'), mid: val('ch1.mid'), low: val('ch1.low') },
      ch2: { fader: val('ch2.fader'), hi: val('ch2.hi'), mid: val('ch2.mid'), low: val('ch2.low') },
      crossfader: val('crossfader'),
    };
  }

  function start() {
    st = coachInit();
    t0 = performance.now();
    syncs = 0;
    suspendLeds(true);
    clear(logBox);
    timer = setInterval(tick, 200);
    renderStatus();
    tick();
  }

  function tick() {
    if (!st) return;
    const t = (performance.now() - t0) / 1000;
    for (const w of coachCheck(st, values(), t)) {
      toast(w.texto, 'warn', 4500);
      logBox.prepend(h('div', { class: 'card small' }, h('strong', {}, mmss(w.t)), ` ${w.texto}`));
    }
    const total = Object.values(st.counts).reduce((a, b) => a + b, 0);
    clear(live).append(h('p', {}, `Escutando há ${mmss(t)} · ${total} aviso(s) · BEAT SYNC apertado ${syncs} vez(es)`));
  }

  function stop() {
    if (!st) return;
    clearInterval(timer);
    suspendLeds(false);
    const dur = (performance.now() - t0) / 1000;
    const rows = COACH_RULES.map((r) => ({ r, n: st.counts[r.id] || 0 }));
    const total = rows.reduce((a, x) => a + x.n, 0);
    const lines = [
      `Modo Coach — ${new Date().toLocaleString('pt-BR')}`,
      `Duração: ${mmss(dur)} · avisos: ${total} · BEAT SYNC: ${syncs}`,
      ...rows.map((x) => `- ${x.r.texto.split(':')[0]}: ${x.n}`),
      '',
      ...st.log.map((e) => `${mmss(e.t)} ${e.texto}`),
    ];
    clear(live).append(
      h(
        'div',
        { class: 'card result' },
        h('h3', {}, 'Relatório da sessão'),
        h('p', {}, `${mmss(dur)} escutando · ${total} aviso(s) · BEAT SYNC apertado ${syncs} vez(es).`),
        h('ul', {}, rows.map((x) => h('li', {}, `${x.r.texto.split(':')[0]}: ${x.n}`))),
        h('p', { class: 'muted small' }, total ? 'Ouça a gravação do rekordbox nos momentos marcados abaixo.' : 'Nenhum risco detectado. Bom set!'),
        h('button', { onclick: () => downloadText(`coach-${Date.now()}.txt`, lines.join('\n'), 'text/plain') }, 'Baixar o relatório'),
      ),
    );
    st = null;
    renderStatus();
  }

  renderStatus();
  return () => {
    clearInterval(timer);
    suspendLeds(false);
    offStatus();
    offCtl();
  };
}
