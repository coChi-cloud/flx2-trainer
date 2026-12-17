// Ponto de entrada: roteamento por hash, modo (com controladora x simulado), dock da FLX2 virtual,
// avisos e atualização automática (service worker).
import { bus, controlState } from './events.js';
import { load, getSettings } from './storage.js';
import { applyLayoutOverrides } from './controls.js';
import { initInput, getMode, emitVirtual } from './input.js';
import * as midi from './midi/connection.js';
import { virtual } from './ui/flx2-virtual.js';
import { initKeyboard } from './ui/keyboard.js';
import { h, clear, toast, openOverlay, closeOverlay } from './ui/dom.js';
import { engine } from './audio/engine.js';
import { disableRouting } from './audio/routing.js';
import { initLedSync } from './midi/led-sync.js';
import { initPadCues } from './ui/pad-cues.js';

import * as homeView from './views/home.js';
import * as aulasView from './views/aulas.js';
import * as treinosView from './views/treinos.js';
import * as livreView from './views/livre.js';
import * as progressoView from './views/progresso.js';
import * as controladoraView from './views/controladora.js';
import * as configView from './views/config.js';
import * as bibliotecaView from './views/biblioteca.js';
import * as planejadorView from './views/planejador.js';
import * as coachView from './views/coach.js';
import * as praticaView from './views/pratica.js';
import * as glossarioView from './views/glossario.js';
import * as novidadesView from './views/novidades.js';
import * as niveisView from './views/niveis.js';
import { latestNewsId } from './views/novidades.js';

const ROUTES = [
  { re: /^$/, view: homeView, nav: '' },
  { re: /^aulas(?:\/([\w-]+))?$/, view: aulasView, nav: 'aulas' },
  { re: /^treinos(?:\/([\w-]+))?$/, view: treinosView, nav: 'treinos' },
  { re: /^livre$/, view: livreView, nav: 'livre' },
  { re: /^niveis(?:\/(\d))?(?:\/([\w-]+))?$/, view: niveisView, nav: 'niveis' },
  { re: /^progresso$/, view: progressoView, nav: 'progresso' },
  { re: /^controladora$/, view: controladoraView, nav: 'controladora' },
  { re: /^config$/, view: configView, nav: 'config' },
  { re: /^biblioteca$/, view: bibliotecaView, nav: 'biblioteca' },
  { re: /^planejador$/, view: planejadorView, nav: 'planejador' },
  { re: /^coach$/, view: coachView, nav: 'coach' },
  { re: /^pratica$/, view: praticaView, nav: 'pratica' },
  { re: /^glossario$/, view: glossarioView, nav: 'glossario' },
  { re: /^novidades$/, view: novidadesView, nav: 'novidades' },
];

export const app = {
  practiceActive: false,
  keyboardEnabled: true,
  cleanup: null,
  placeVirtual(container, { collapsed = false } = {}) {
    const dock = document.getElementById('dock');
    if (container) {
      virtual.mount(container);
      dock.hidden = true;
    } else {
      virtual.mount(document.getElementById('dock-body'));
      dock.hidden = false;
      setDockCollapsed(collapsed);
    }
  },
  hideVirtual() {
    document.getElementById('dock').hidden = true;
  },
  resetVirtual() {
    virtual.clearHighlight();
    virtual.clearLeds();
    virtual.setBlackout(false);
    virtual.setEditMode(false);
    virtual.setLabels(document.getElementById('dock-labels').checked);
  },
};

function setDockCollapsed(collapsed) {
  const dock = document.getElementById('dock');
  dock.classList.toggle('collapsed', collapsed);
  const btn = document.getElementById('dock-toggle');
  btn.textContent = collapsed ? 'mostrar' : 'recolher';
  btn.setAttribute('aria-expanded', String(!collapsed));
}

function currentPath() {
  return location.hash.replace(/^#\/?/, '');
}

async function route() {
  const path = currentPath();
  const match = ROUTES.map((r) => ({ r, m: r.re.exec(path) })).find((x) => x.m);
  if (app.cleanup) {
    try {
      app.cleanup();
    } catch (err) {
      console.error(err);
    }
    app.cleanup = null;
  }
  disableRouting();
  if (engine.ready) engine.stopAll();
  app.practiceActive = false;
  app.resetVirtual();
  app.hideVirtual();
  closeOverlay();

  const main = document.getElementById('view');
  if (!main._safeAppend) {
    // as telas montam listas com itens opcionais: null/undefined/false não viram texto
    const nativeAppend = main.append.bind(main);
    main.append = (...nodes) => nativeAppend(...nodes.filter((n) => n !== null && n !== undefined && n !== false));
    main._safeAppend = true;
  }
  clear(main);
  document.querySelectorAll('.mainnav a').forEach((a) => a.classList.toggle('active', match && a.getAttribute('href') === `#/${match.r.nav}`));
  if (!match) {
    main.append(h('h1', {}, 'Página não encontrada'), h('a', { href: '#/' }, 'Voltar ao início'));
    app.hideVirtual();
    return;
  }
  const res = await match.r.view.render(main, match.m.slice(1), app);
  app.cleanup = typeof res === 'function' ? res : null;
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

// ---------- modo e conexão ----------
function updatePill() {
  const pill = document.getElementById('mode-pill');
  const mode = getMode();
  const st = midi.getStatus();
  pill.className = `pill mode-${mode}`;
  pill.textContent = mode === 'controladora' ? 'Com controladora' : 'Simulado';
  pill.title = `${midi.MIDI_STATES[st.state] || st.state}${st.message ? ` — ${st.message}` : ''}`;
}

let pausedDecks = [];
bus.on('mode', (ev) => {
  updatePill();
  if (ev.reason === 'init') return;
  if (ev.mode === 'controladora') toast('FLX2 conectada: modo com controladora.');
  if (ev.disconnected && app.practiceActive) {
    pausedDecks = engine.ready ? engine.pauseAll() : [];
    bus.emit('practice-pause', {});
    openOverlay(
      h(
        'div',
        { class: 'card' },
        h('h3', {}, 'A FLX2 desconectou'),
        h('p', {}, 'O treino foi pausado. Você pode continuar usando a FLX2 virtual (modo simulado) ou reconectar o cabo e continuar.'),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'primary',
              onclick: () => {
                closeOverlay();
                pausedDecks.forEach((n) => engine.deck(n).play());
                bus.emit('practice-resume', {});
              },
            },
            'Continuar',
          ),
        ),
      ),
    );
  } else if (ev.disconnected) {
    toast('A FLX2 desconectou: modo simulado.', 'warn');
  }
});
bus.on('midi-status', updatePill);

async function autoConnect() {
  if (!midi.isSupported()) {
    showBanner('Este navegador não tem Web MIDI: só o modo simulado funciona. Para usar a FLX2, abra no Chrome ou no Edge do computador.', 'info');
    return;
  }
  try {
    const perm = await navigator.permissions?.query({ name: 'midi' });
    if (perm?.state === 'granted') {
      midi.connect();
      return;
    }
  } catch {
    /* navegador sem permissions.query para midi */
  }
  showBanner(
    h('span', {}, 'Para usar a FLX2 real, permita o acesso MIDI. Sem ela, tudo funciona no modo simulado.'),
    'info',
    h('button', { class: 'primary small', onclick: () => midi.connect().then(hideBanner) }, 'Conectar a FLX2'),
  );
}

function showBanner(content, kind = '', action = null) {
  const b = document.getElementById('banner');
  clear(b).append(typeof content === 'string' ? h('span', {}, content) : content);
  if (action) b.append(action);
  b.append(h('button', { class: 'ghost small', onclick: hideBanner, 'aria-label': 'Fechar aviso' }, '✕'));
  b.className = `banner ${kind}`;
  b.hidden = false;
}

function hideBanner() {
  document.getElementById('banner').hidden = true;
}

// ---------- atualização automática ----------
function initServiceWorker() {
  const local = ['localhost', '127.0.0.1', ''].includes(location.hostname);
  if (!('serviceWorker' in navigator) || local) return;
  // primeira instalação (ninguém controlava a página): o SW novo assume sem ser "versão nova"
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      const offer = () => {
        if (!reg.waiting) return;
        showBanner(
          'Nova versão disponível.',
          'info',
          h(
            'button',
            {
              class: 'primary small',
              onclick: () => {
                sessionStorage.setItem('flx2-reloading', '1');
                reg.waiting.postMessage({ type: 'SKIP_WAITING' });
              },
            },
            'Atualizar',
          ),
        );
      };
      offer();
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) offer();
        });
      });
      setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
    })
    .catch((err) => console.warn('[sw] registro falhou', err));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (sessionStorage.getItem('flx2-reloading')) {
      sessionStorage.removeItem('flx2-reloading');
      location.reload();
      return;
    }
    if (!hadController) return;
    // versão nova assumiu sozinha: não recarrega no meio de um treino, só avisa
    showBanner('Versão nova instalada.', 'info', h('button', { class: 'primary small', onclick: () => location.reload() }, 'Recarregar agora'));
  });
  // versão em execução
  navigator.serviceWorker.ready.then((reg) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => {
      if (e.data?.version) document.getElementById('app-version').textContent = e.data.version;
    };
    (navigator.serviceWorker.controller || reg.active)?.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
  });
}

// ---------- início ----------
async function main() {
  // os módulos carregaram (sem arquivo faltando ou de outra versão): o "vigia" do index.html não age
  window.__flx2Booted = true;
  try {
    sessionStorage.removeItem('flx2-autofix');
  } catch {
    /* sem sessionStorage */
  }
  load();
  applyLayoutOverrides(load().layoutOverrides);
  await initInput();
  initLedSync();
  initPadCues();
  virtual.mount(document.getElementById('dock-body'));
  virtual.setKeyHints(false);
  initKeyboard(virtual, {
    tempoDownIsFaster: () => getSettings().tempoDownIsFaster,
    enabled: () => app.keyboardEnabled,
  });

  document.getElementById('dock-labels').addEventListener('change', (e) => virtual.setLabels(e.target.checked));
  document.getElementById('dock-keys').addEventListener('change', (e) => virtual.setKeyHints(e.target.checked));
  document.getElementById('dock-toggle').addEventListener('click', () => {
    setDockCollapsed(!document.getElementById('dock').classList.contains('collapsed'));
  });
  bus.on('dock', (ev) => setDockCollapsed(!!ev.collapsed));
  // bolinha em "Novidades" quando há uma atualização que você ainda não viu
  latestNewsId().then((id) => {
    if (id && load().lastNews !== id && !document.querySelector('.news-dot')) {
      document.getElementById('news-link')?.after(Object.assign(document.createElement('span'), { className: 'news-dot', title: 'Novidade' }));
    }
  });
  // atalho para depuração no console do navegador (útil no Claude Code)
  window.__flx2 = { engine, bus, virtual, getMode, emitVirtual, controlValue: (id) => controlState.get(id) };
  document.getElementById('mode-pill').addEventListener('click', () => (location.hash = '#/controladora'));

  // Política de autoplay: o áudio só começa depois de um clique/tecla. MIDI não conta como gesto.
  const unlock = () => engine.ctx?.state === 'suspended' && engine.ctx.resume();
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  let warnedAudio = 0;
  bus.on('control', (ev) => {
    if (ev.source === 'midi' && engine.ctx?.state === 'suspended' && performance.now() - warnedAudio > 8000) {
      warnedAudio = performance.now();
      toast('Clique uma vez na página para liberar o som (regra do navegador).', 'warn', 5000);
    }
  });

  updatePill();
  window.addEventListener('hashchange', route);
  await route();
  autoConnect();
  initServiceWorker();
}

main().catch((err) => {
  console.error(err);
  const v = document.getElementById('view');
  window.__flx2Booted = true; // o erro já está na tela; o "vigia" do index.html não precisa agir
  clear(v).append(
    h('h1', {}, 'Algo deu errado ao iniciar'),
    h('p', {}, 'Tente limpar a cópia do app guardada no navegador (suas notas e a biblioteca continuam).'),
    h('button', { class: 'primary', onclick: () => window.__flx2Fix?.() }, 'Consertar e recarregar'),
    h('pre', { class: 'log' }, String(err?.stack || err)),
  );
});
