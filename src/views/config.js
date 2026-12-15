// Ajustes: calibração de latência, tempo, crossfader, saída de áudio, pesos do modo livre e mapa do teclado.
import { mergeWeights } from '../scoring/metrics.js';
import { h, clear, toast, fmt } from '../ui/dom.js';
import { getSettings, setSetting } from '../storage.js';
import { engine } from '../audio/engine.js';
import { eventToAudioTime } from '../audio/timing.js';
import { bus } from '../events.js';
import { DEFAULT_KEYMAP, keyLabel } from '../ui/keyboard.js';
import { getControl } from '../controls.js';
import { sendVinylMode } from '../midi/led-sync.js';

export function render(root, _p, app) {
  app.hideVirtual();
  const s = getSettings();
  root.append(h('h1', {}, 'Ajustes'));

  // ---------- calibração ----------
  const calBox = h('div', { class: 'card' });
  root.append(h('h2', {}, 'Calibração de latência'), calBox);
  let cal = null;
  const renderCal = (msg) => {
    clear(calBox).append(
      h(
        'p',
        {},
        'Entre o som sair da caixa e o seu toque chegar ao app existe um atraso (placa de som, USB, Bluetooth, e o seu próprio reflexo). A calibração mede esse atraso para os treinos de tempo não te punirem por ele. O app toca 4 cliques de contagem e depois 16 cliques: toque junto com cada um dos 16 (pad da FLX2, barra de espaço ou o botão abaixo).',
      ),
      h('p', {}, `Valor atual: ${Math.round(getSettings().calibrationMs)} ms.`, msg ? ` ${msg}` : ''),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'primary', onclick: startCal, disabled: !!cal }, cal ? 'Calibrando…' : 'Calibrar'),
        cal ? h('button', { onpointerdown: (e) => tapCal(e.timeStamp), style: { fontSize: '1.2rem', padding: '14px 26px' } }, 'TOQUE') : null,
        h(
          'button',
          {
            class: 'ghost',
            onclick: () => {
              setSetting('calibrationMs', 0);
              renderCal('Zerado.');
            },
          },
          'Zerar',
        ),
      ),
    );
  };

  async function startCal() {
    await engine.ensure();
    const ctx = engine.ctx;
    const bpm = 100;
    const beat = 60 / bpm;
    const t0 = ctx.currentTime + 0.5;
    const clicks = [];
    for (let i = 0; i < 20; i++) {
      const t = t0 + i * beat;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = i < 4 ? 880 : 1320;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.6, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.08);
      if (i >= 4) clicks.push(t);
    }
    cal = { clicks, taps: [], beat, end: t0 + 20 * beat + 0.4 };
    renderCal();
    setTimeout(finishCal, (cal.end - ctx.currentTime) * 1000);
  }

  function tapCal(ts) {
    if (!cal) return;
    cal.taps.push(eventToAudioTime(engine.ctx, ts));
  }

  function finishCal() {
    if (!cal) return;
    const offsets = [];
    for (const t of cal.taps) {
      let best = null;
      for (const c of cal.clicks) if (best === null || Math.abs(t - c) < Math.abs(t - best)) best = c;
      if (best !== null && Math.abs(t - best) < cal.beat * 0.45) offsets.push((t - best) * 1000);
    }
    cal = null;
    if (offsets.length < 8) {
      renderCal(`Só ${offsets.length} toques válidos. Tente de novo tocando junto com cada clique.`);
      return;
    }
    offsets.sort((a, b) => a - b);
    const median = offsets[Math.floor(offsets.length / 2)];
    const spread = offsets[Math.floor(offsets.length * 0.8)] - offsets[Math.floor(offsets.length * 0.2)];
    setSetting('calibrationMs', median);
    renderCal(`Novo valor: ${Math.round(median)} ms (variação entre toques: ${Math.round(spread)} ms).`);
    toast('Calibração salva.');
  }

  const offPad = bus.on('control', (ev) => {
    if (cal && ev.action === 'press' && /pad\d$/.test(ev.control)) tapCal(ev.t);
  });
  const onKey = (e) => {
    if (cal && e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) tapCal(e.timeStamp);
    }
  };
  window.addEventListener('keydown', onKey);
  renderCal();

  // ---------- pesos do modo livre ----------
  const pesosArea = h('textarea', { rows: 14, class: 'mono', style: { width: '100%' }, 'aria-label': 'Pesos do modo livre (JSON)' });
  const pesosMsg = h('p', { class: 'muted small' });
  const fillPesos = () => (pesosArea.value = JSON.stringify(mergeWeights(getSettings().livrePesos || {}), null, 2));
  fillPesos();
  root.append(
    h('h2', {}, 'Pesos do modo livre'),
    h(
      'div',
      { class: 'card' },
      h('p', { class: 'muted small' }, 'Quanto cada erro tira da nota de uma transição. "porTempo" = pontos por tempo com o erro; "max" = o máximo que o critério tira. Vale só neste navegador; o padrão fica em src/scoring/livre-pesos.json.'),
      pesosArea,
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            class: 'primary',
            onclick: () => {
              try {
                const v = JSON.parse(pesosArea.value);
                setSetting('livrePesos', v);
                fillPesos();
                pesosMsg.textContent = 'Pesos salvos.';
              } catch (e) {
                pesosMsg.textContent = `JSON inválido: ${e.message}`;
              }
            },
          },
          'Salvar pesos',
        ),
        h(
          'button',
          {
            onclick: () => {
              setSetting('livrePesos', null);
              fillPesos();
              pesosMsg.textContent = 'Pesos padrão restaurados.';
            },
          },
          'Restaurar o padrão',
        ),
      ),
      pesosMsg,
    ),
  );

  // ---------- tempo e crossfader ----------
  root.append(
    h('h2', {}, 'Tempo e crossfader'),
    h(
      'div',
      { class: 'card' },
      h(
        'div',
        { class: 'row' },
        h('span', {}, 'Faixa do tempo slider:'),
        h(
          'select',
          { onchange: (e) => setSetting('tempoRange', Number(e.target.value)) },
          [6, 8, 10, 16].map((r) => h('option', { value: r, selected: s.tempoRange === r }, `±${r}%`)),
        ),
      ),
      h(
        'p',
        {},
        h(
          'label',
          { class: 'chk' },
          h('input', { type: 'checkbox', checked: s.tempoDownIsFaster, onchange: (e) => setSetting('tempoDownIsFaster', e.target.checked) }),
          'Puxar o tempo slider para baixo acelera (padrão Pioneer/rekordbox)',
        ),
      ),
      h(
        'div',
        { class: 'row' },
        h('span', {}, 'Curva do crossfader:'),
        h(
          'select',
          { onchange: (e) => setSetting('crossfaderCurve', e.target.value) },
          h('option', { value: 'suave', selected: s.crossfaderCurve === 'suave' }, 'Suave (mixagem longa)'),
          h('option', { value: 'corte', selected: s.crossfaderCurve === 'corte' }, 'Corte (scratch/cortes rápidos)'),
        ),
      ),
    ),
  );

  // ---------- jog e scratch ----------
  const sensLabel = h('span', { class: 'muted' });
  const showSens = (v) => (sensLabel.textContent = `${Math.round(v * 1000)} ms de música por passo do jog`);
  showSens(s.scratchSens || 0.012);
  root.append(
    h('h2', {}, 'Jog e scratch'),
    h(
      'div',
      { class: 'card' },
      h(
        'p',
        {},
        h(
          'label',
          { class: 'chk' },
          h('input', {
            type: 'checkbox',
            checked: s.vinylMode !== false,
            onchange: (e) => {
              setSetting('vinylMode', e.target.checked);
              sendVinylMode();
            },
          }),
          'Modo Vinyl: o topo do jog faz scratch (desligado, o topo só acelera ou freia a música, como a borda)',
        ),
      ),
      h(
        'div',
        { class: 'row' },
        h('span', {}, 'Sensibilidade do scratch:'),
        h('input', {
          type: 'range',
          min: 4,
          max: 30,
          step: 1,
          value: Math.round((s.scratchSens || 0.012) * 1000),
          oninput: (e) => {
            const v = Number(e.target.value) / 1000;
            setSetting('scratchSens', v);
            showSens(v);
          },
        }),
        sensLabel,
      ),
      h(
        'p',
        { class: 'muted' },
        'Com a FLX2 conectada, o app avisa a controladora do modo escolhido (ela não troca o modo sozinha). ⚠ A sensibilidade padrão é um chute: ajuste até um giro de mão no jog soar natural.',
      ),
    ),
  );

  // ---------- saída de áudio ----------
  const outBox = h('div', { class: 'card' });
  root.append(h('h2', {}, 'Saída de áudio'), outBox);
  const renderOut = async () => {
    clear(outBox);
    const supported = typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
    if (!supported) {
      outBox.append(h('p', { class: 'muted' }, 'Este navegador não permite escolher a saída de áudio pelo app. O som sai pela saída padrão do sistema.'));
      return;
    }
    let devices = [];
    try {
      devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
    } catch {
      /* sem acesso */
    }
    outBox.append(
      h('p', { class: 'muted' }, 'Para o som sair pela placa da FLX2 (master/fones), escolha a saída dela. Se os nomes aparecerem em branco, o navegador está escondendo os nomes: escolha pelo sistema operacional.'),
      h(
        'select',
        {
          onchange: async (e) => {
            await engine.ensure();
            try {
              await engine.setSink(e.target.value);
              toast('Saída de áudio alterada.');
            } catch (err) {
              toast(`Não foi possível trocar a saída: ${err.message}`, 'err');
            }
          },
        },
        h('option', { value: '' }, 'Padrão do sistema'),
        devices.map((d, i) => h('option', { value: d.deviceId }, d.label || `Saída ${i + 1}`)),
      ),
      h('p', { class: 'muted small' }, 'Limitação da Fase 1: o app ainda não separa o fone (pré-escuta) do master. Tudo sai na mesma saída estéreo.'),
    );
  };
  renderOut();

  // ---------- teclado ----------
  root.append(
    h('h2', {}, 'Teclado (modo simulado)'),
    h('p', { class: 'muted' }, 'As teclas seguem a posição: lado esquerdo do teclado = deck 1, lado direito = deck 2. Funciona igual em teclado ABNT2 e americano. Ative "teclas" na barra da FLX2 virtual para ver cada tecla em cima do controle.'),
    h(
      'table',
      { class: 'simple' },
      h('tr', {}, h('th', {}, 'Tecla'), h('th', {}, 'Controle'), h('th', {}, 'Ação')),
      Object.entries(DEFAULT_KEYMAP).map(([code, a]) =>
        h(
          'tr',
          {},
          h('td', { class: 'mono' }, keyLabel(code)),
          h('td', {}, getControl(a.control)?.nome || a.control),
          h('td', {}, a.type === 'press' ? 'apertar' : a.type === 'jog' ? (a.dir > 0 ? 'girar para frente' : 'girar para trás') : a.type === 'tempo' ? (a.dir > 0 ? 'mais rápido' : 'mais lento') : a.dir > 0 ? 'aumentar' : 'diminuir'),
        ),
      ),
    ),
    h('p', { class: 'muted small' }, `Calibração atual: ${fmt(getSettings().calibrationMs, 0)} ms.`),
  );

  return () => {
    offPad();
    window.removeEventListener('keydown', onKey);
    cal = null;
  };
}
