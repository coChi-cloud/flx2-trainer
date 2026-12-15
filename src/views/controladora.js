// Tela "Controladora": conexão, FLX2 virtual grande, monitor MIDI, assistente de mapeamento e ajuste de layout.
import { h, clear, toast, copyText, downloadText } from '../ui/dom.js';
import { bus } from '../events.js';
import * as midi from '../midi/connection.js';
import { getLog, clearLog, getEntries, saveOverride, clearOverrides, exportEffectiveMap, getMode, setForcedMode } from '../input.js';
import { inferEntry, captureMessages, overrideKey } from '../midi/learn.js';
import { getControl, applyLayoutOverrides, exportLayout } from '../controls.js';
import { virtual } from '../ui/flx2-virtual.js';
import { load, save, getSettings, setSetting } from '../storage.js';
import { refreshAll as refreshLeds } from '../midi/led-sync.js';

// Ordem do assistente: um deck inteiro, o mixer, depois o outro deck
const WIZARD_ORDER = [
  ...['play', 'cue', 'sync', 'shift', 'tempo', 'jog', 'pad1'].map((p) => `deck1.${p}`),
  ...['hi', 'mid', 'low', 'cfx', 'cue', 'fader'].map((p) => `ch1.${p}`),
  'master.cue',
  'smartfader',
  'crossfader',
  ...['hi', 'mid', 'low', 'cfx', 'cue', 'fader'].map((p) => `ch2.${p}`),
  ...['play', 'cue', 'sync', 'shift', 'tempo', 'jog', 'pad1'].map((p) => `deck2.${p}`),
  'master.level',
  'phones.level',
];

function instructionFor(c) {
  if (c.id.endsWith('.tempo')) return `Empurre o TEMPO do deck ${c.deck} todo para CIMA, devagar, e solte.`;
  if (c.kind === 'knob') return `Gire o ${c.nome} de um lado ao outro.`;
  if (c.kind === 'fader') return `Mova o ${c.nome} de ponta a ponta.`;
  if (c.kind === 'jog') return `Gire o ${c.nome} pela parte de cima, uma volta para cada lado.`;
  if (c.kind === 'pad') return `Aperte o ${c.nome} (no modo Hot Cue).`;
  return `Aperte e solte o ${c.nome}.`;
}

function describeEntry(e) {
  if (!e) return '—';
  if (e.msg === 'note') return `Note ${e.d1} · canal ${e.ch}`;
  if (e.msg === 'cc14') return `CC ${e.d1}/${e.lsb} (14 bits) · canal ${e.ch}${e.invert ? ' · invertido' : ''}`;
  if (e.msg === 'rel') return `CC ${e.d1} relativo · canal ${e.ch}`;
  return `CC ${e.d1} · canal ${e.ch}`;
}

function sameEntry(a, b) {
  return a && b && a.msg === b.msg && a.ch === b.ch && a.d1 === b.d1 && (a.lsb ?? null) === (b.lsb ?? null) && !!a.invert === !!b.invert;
}

export function render(root, _params, app) {
  const cleanups = [];
  root.append(h('h1', {}, 'Controladora'));

  // ---------- conexão ----------
  const statusBox = h('div', { class: 'card' });
  const renderStatus = () => {
    const st = midi.getStatus();
    const ports = midi.listInputs();
    const forced = getSettings().forcedMode;
    clear(statusBox).append(
      h('h3', {}, 'Conexão'),
      h('p', {}, h('strong', {}, midi.MIDI_STATES[st.state] || st.state), st.message ? ` — ${st.message}` : ''),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'primary', onclick: () => midi.connect() }, st.state === 'connected' ? 'Reconectar' : 'Conectar a FLX2'),
        ports.length
          ? h(
              'select',
              { onchange: (e) => midi.selectPort(e.target.value), 'aria-label': 'Porta MIDI' },
              ports.map((p) => h('option', { value: p.id, selected: st.portId === p.id }, `${p.name} (${p.state})`)),
            )
          : null,
        h('span', { class: 'muted small' }, 'Modo:'),
        h(
          'select',
          { onchange: (e) => setForcedMode(e.target.value || null), 'aria-label': 'Modo' },
          h('option', { value: '', selected: !forced }, `Automático (agora: ${getMode() === 'controladora' ? 'com controladora' : 'simulado'})`),
          h('option', { value: 'controladora', selected: forced === 'controladora' }, 'Forçar: com controladora'),
          h('option', { value: 'simulado', selected: forced === 'simulado' }, 'Forçar: simulado'),
        ),
      ),
      h(
        'p',
        { class: 'muted small' },
        'Use o Chrome ou o Edge. No Windows, se a porta aparecer ocupada, feche o rekordbox: em versões do Windows sem o Windows MIDI Services, só um programa por vez consegue abrir a FLX2.',
      ),
    );
  };
  renderStatus();
  cleanups.push(bus.on('midi-status', renderStatus), bus.on('mode', renderStatus));
  root.append(statusBox);

  // ---------- LEDs ----------
  root.append(
    h(
      'div',
      { class: 'card' },
      h(
        'label',
        { class: 'chk' },
        h('input', {
          type: 'checkbox',
          checked: getSettings().ledsOn !== false,
          onchange: (e) => {
            setSetting('ledsOn', e.target.checked);
            refreshLeds();
          },
        }),
        'Acender os LEDs da FLX2 real (PLAY, CUE, BEAT SYNC e pads) conforme o app',
      ),
      h('p', { class: 'muted small' }, 'Mensagens da lista oficial de MIDI (coluna MIDI-OUT). O jeito de acender é do app: não é igual ao rekordbox. No Modo Coach os LEDs ficam com o rekordbox.'),
    ),
  );

  // ---------- FLX2 virtual ----------
  const flxBox = h('div', { class: 'inline-flx2' });
  root.append(
    h('h2', {}, 'FLX2 virtual'),
    h(
      'p',
      { class: 'muted' },
      'Mexa em qualquer controle da FLX2 real e veja ele se mexer aqui. Sem a controladora, use mouse, toque ou teclado (ative "teclas" para ver o mapa).',
    ),
    h(
      'div',
      { class: 'row' },
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => virtual.setLabels(e.target.checked) }), 'rótulos'),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', onchange: (e) => virtual.setKeyHints(e.target.checked) }), 'teclas'),
    ),
    flxBox,
  );
  app.placeVirtual(flxBox);

  // ---------- monitor ----------
  const logBox = h('div', { class: 'log', 'aria-live': 'off' });
  const renderLog = () => {
    const lines = getLog()
      .slice(-60)
      .map((l) => {
        const d = l.decoded || {};
        const tag = d.ignored ? 'ignorado' : d.unmapped ? 'SEM MAPA' : d.control || '';
        return `${l.hex.padEnd(9)}  ${tag}`;
      });
    logBox.textContent = lines.length ? lines.join('\n') : 'Nenhuma mensagem ainda. Mexa na FLX2.';
    logBox.scrollTop = logBox.scrollHeight;
  };
  renderLog();
  let logPending = false;
  cleanups.push(
    bus.on('midi-raw', () => {
      if (logPending) return;
      logPending = true;
      requestAnimationFrame(() => {
        logPending = false;
        renderLog();
      });
    }),
  );
  root.append(
    h('h2', {}, 'Monitor MIDI'),
    h('p', { class: 'muted' }, 'Mostra os bytes que chegam da FLX2 e o controle reconhecido. Se algo não funcionar, copie o log e cole no Claude Code junto com a descrição do problema.'),
    h(
      'div',
      { class: 'row' },
      h('button', { onclick: () => copyText(getLog().map((l) => `${l.hex}  ${l.decoded?.control || (l.decoded?.unmapped ? 'SEM MAPA' : '')}`).join('\n')) }, 'Copiar log'),
      h(
        'button',
        {
          class: 'ghost',
          onclick: () => {
            clearLog();
            renderLog();
          },
        },
        'Limpar',
      ),
    ),
    logBox,
  );

  // ---------- assistente de mapeamento ----------
  const wizBox = h('div', { class: 'card' });
  root.append(h('h2', {}, 'Assistente de mapeamento'), wizBox);
  let wizardActive = false;
  let unsubCapture = null;

  const renderWizardIntro = () => {
    clear(wizBox).append(
      h(
        'p',
        {},
        'O mapa MIDI veio da lista oficial da AlphaTheta, mas parte dela não pôde ser confirmada. O assistente pede para você mexer em cada controle e confere a mensagem que chega. O que estiver diferente é corrigido e salvo neste navegador. Leva uns 5 minutos.',
      ),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'primary', disabled: midi.getStatus().state !== 'connected', onclick: () => runWizard(0) }, 'Começar'),
        h('button', { onclick: () => downloadText('flx2-mapa-efetivo.json', exportEffectiveMap()) }, 'Exportar mapa'),
        h(
          'button',
          {
            class: 'ghost',
            onclick: () => {
              clearOverrides();
              toast('Mapeamentos aprendidos apagados.');
            },
          },
          'Apagar aprendidos',
        ),
      ),
      midi.getStatus().state !== 'connected' ? h('p', { class: 'muted small' }, 'Conecte a FLX2 para usar o assistente.') : null,
    );
  };

  const results = [];
  async function runWizard(i) {
    wizardActive = true;
    if (i >= WIZARD_ORDER.length) {
      wizardActive = false;
      virtual.clearHighlight();
      const changed = results.filter((r) => r.status === 'corrigido').length;
      clear(wizBox).append(
        h('h3', {}, 'Pronto'),
        h('p', {}, `${results.filter((r) => r.status === 'ok').length} controles conferem com o mapa, ${changed} foram corrigidos, ${results.filter((r) => r.status === 'pulado').length} pulados.`),
        h(
          'table',
          { class: 'simple' },
          h('tr', {}, h('th', {}, 'Controle'), h('th', {}, 'Recebido'), h('th', {}, 'Situação')),
          results.map((r) => h('tr', {}, h('td', {}, r.nome), h('td', { class: 'mono' }, describeEntry(r.entry)), h('td', {}, r.status))),
        ),
        h(
          'div',
          { class: 'row' },
          h('button', { onclick: () => downloadText('flx2-mapa-efetivo.json', exportEffectiveMap()) }, 'Exportar mapa'),
          h('button', { class: 'ghost', onclick: renderWizardIntro }, 'Fechar'),
        ),
        h('p', { class: 'muted small' }, 'Para deixar as correções permanentes no projeto, exporte o mapa e peça ao Claude Code para atualizar src/midi/flx2-map.json com ele.'),
      );
      return;
    }
    const c = getControl(WIZARD_ORDER[i]);
    virtual.highlight(c.id);
    const current = getEntries().find((e) => e.control === c.id && !e.shift && (!e.padMode || e.padMode === 'hotcue'));
    clear(wizBox).append(
      h('p', { class: 'muted small' }, `Passo ${i + 1} de ${WIZARD_ORDER.length}`),
      h('div', { class: 'prompt' }, instructionFor(c)),
      h('p', { class: 'muted' }, 'Esperado no mapa: ', h('span', { class: 'mono' }, describeEntry(current))),
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            onclick: () => {
              unsubCapture?.();
              results.push({ nome: c.nome, status: 'pulado' });
              runWizard(i + 1);
            },
          },
          'Pular',
        ),
        h(
          'button',
          {
            class: 'ghost',
            onclick: () => {
              unsubCapture?.();
              wizardActive = false;
              virtual.clearHighlight();
              renderWizardIntro();
            },
          },
          'Parar',
        ),
      ),
    );
    let cancel = false;
    unsubCapture = () => (cancel = true);
    const msgs = await captureMessages((fn) => midi.onRawMessage(fn), { quietMs: c.kind === 'button' || c.kind === 'pad' ? 350 : 800 });
    if (cancel || !wizardActive) return;
    const entry = inferEntry(msgs, c.id, c.kind);
    if (!entry) {
      toast('Não recebi nenhuma mensagem reconhecível. Tente de novo.', 'warn');
      runWizard(i);
      return;
    }
    if (c.id.endsWith('.tempo') && entry.msg !== 'note') {
      // tempo: internamente 0 = em cima. Se o valor no topo veio alto, inverte.
      const last = [...msgs].reverse().find((m) => (m[0] & 0xf0) === 0xb0 && m[1] === entry.d1);
      entry.invert = last ? last[2] > 64 : false;
    }
    if (sameEntry(entry, current)) {
      results.push({ nome: c.nome, entry, status: 'ok' });
      virtual.flash(c.id, 'ok');
    } else {
      saveOverride(overrideKey(entry), entry);
      results.push({ nome: c.nome, entry, status: 'corrigido' });
      virtual.flash(c.id, 'err');
    }
    setTimeout(() => runWizard(i + 1), 450);
  }
  renderWizardIntro();
  cleanups.push(bus.on('midi-status', () => !wizardActive && renderWizardIntro()));

  // ---------- layout ----------
  let editing = false;
  const editBtn = h(
    'button',
    {
      onclick: () => {
        editing = !editing;
        virtual.setEditMode(editing);
        editBtn.textContent = editing ? 'Terminar ajuste' : 'Ajustar layout';
        editBtn.classList.toggle('warn', editing);
      },
    },
    'Ajustar layout',
  );
  root.append(
    h('h2', {}, 'Layout da FLX2 virtual'),
    h(
      'p',
      { class: 'muted' },
      'As posições dos controles são aproximadas. Com a FLX2 real na sua frente, clique em "Ajustar layout" e arraste cada controle até o lugar certo. Os ajustes ficam salvos neste navegador; exporte para incluir no projeto.',
    ),
    h(
      'div',
      { class: 'row' },
      editBtn,
      h('button', { onclick: () => copyText(JSON.stringify(exportLayout(), null, 2)) }, 'Copiar layout (JSON)'),
      h(
        'button',
        {
          class: 'ghost',
          onclick: () => {
            load().layoutOverrides = {};
            save();
            applyLayoutOverrides({});
            virtual.applyPositions();
            toast('Layout padrão restaurado.');
          },
        },
        'Restaurar padrão',
      ),
    ),
  );

  return () => {
    cleanups.forEach((f) => f());
    unsubCapture?.();
    wizardActive = false;
    virtual.setEditMode(false);
  };
}

