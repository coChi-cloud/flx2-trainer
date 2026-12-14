// Catálogo dos controles da DDJ-FLX2: id interno, nome, função e posição na FLX2 virtual.
//
// Fonte dos nomes: seção "Part names" do manual (deck: jog, pads, SHIFT, CUE, PLAY/PAUSE,
// BEAT SYNC, TEMPO; mixer: MASTER CUE, EQ HI/MID/LOW, CFX, CUE de fone, faders de canal,
// SMART FADER, crossfader).
//
// ⚠ POSIÇÕES APROXIMADAS: o manual lista as partes mas não as coordenadas. As posições abaixo
// precisam ser conferidas com a unidade real. Use "Controladora → Ajustar layout" para arrastar
// cada controle até o lugar certo e "Exportar layout" para trazer os valores para cá.
//
// Sistema de coordenadas: viewBox 1000 x 600 (largura x altura). Deck 2 espelha o deck 1.

export const VIEW = { w: 1000, h: 600 };

export const PAD_MODES = [
  { id: 'hotcue', nome: 'Hot Cue' },
  { id: 'padfx', nome: 'Pad FX' },
  { id: 'beatloop', nome: 'Beat Loop' },
  { id: 'sampler', nome: 'Sampler' },
];

const mirror = (x) => VIEW.w - x;

function deckControls(n) {
  const mx = (x) => (n === 1 ? x : mirror(x));
  const lado = n === 1 ? 'esquerdo' : 'direito';
  const list = [
    {
      id: `deck${n}.jog`,
      kind: 'jog',
      deck: n,
      label: 'JOG',
      nome: `Jog wheel do deck ${n}`,
      funcao:
        'Com a música tocando, girar empurra (acelera) ou segura (atrasa) por um instante: é o ajuste fino da fase. Com a música parada, procura um ponto da faixa.',
      x: mx(225),
      y: 205,
      r: 138,
    },
    {
      id: `deck${n}.tempo`,
      kind: 'fader',
      orient: 'v',
      deck: n,
      label: 'TEMPO',
      nome: `Tempo slider do deck ${n}`,
      funcao: 'Muda a velocidade (BPM) da música. É com ele que você iguala o BPM de duas faixas.',
      x: mx(42),
      y: 200,
      len: 250,
      def: 0.5,
    },
    {
      id: `deck${n}.sync`,
      kind: 'button',
      deck: n,
      label: 'BEAT SYNC',
      nome: `BEAT SYNC do deck ${n}`,
      funcao:
        'Iguala o BPM e alinha as batidas automaticamente com o outro deck. Com SHIFT segurado, entra na escolha do modo dos pads.',
      x: mx(82),
      y: 362,
      w: 70,
      hgt: 34,
    },
    {
      id: `deck${n}.shift`,
      kind: 'button',
      deck: n,
      label: 'SHIFT',
      nome: `SHIFT do deck ${n}`,
      funcao: 'Segure para dar uma segunda função aos outros botões e pads.',
      x: mx(82),
      y: 412,
      w: 70,
      hgt: 34,
    },
    {
      id: `deck${n}.cue`,
      kind: 'button',
      deck: n,
      label: 'CUE',
      nome: `CUE do deck ${n}`,
      funcao:
        'Com a música tocando: volta ao ponto de cue e pausa. Parada: marca o ponto de cue ou, segurando, toca a partir dele enquanto você segura.',
      x: mx(82),
      y: 470,
      w: 70,
      hgt: 44,
      round: true,
    },
    {
      id: `deck${n}.play`,
      kind: 'button',
      deck: n,
      label: '▶❚❚',
      nome: `PLAY/PAUSE do deck ${n}`,
      funcao: 'Toca e pausa a música do deck.',
      x: mx(82),
      y: 532,
      w: 70,
      hgt: 44,
      round: true,
    },
  ];
  const padW = 52;
  const gap = 8;
  for (let i = 0; i < 8; i++) {
    const row = i < 4 ? 0 : 1;
    const col = i % 4;
    const xLeft = 140 + col * (padW + gap) + padW / 2;
    list.push({
      id: `deck${n}.pad${i + 1}`,
      kind: 'pad',
      deck: n,
      pad: i + 1,
      label: String(i + 1),
      nome: `Pad ${i + 1} do deck ${n}`,
      funcao:
        'Performance pad: dispara hot cues, efeitos, loops ou samples, conforme o modo escolhido (SHIFT + BEAT SYNC e depois um dos pads 1 a 4).',
      x: mx(xLeft),
      y: 448 + row * (padW + gap) + padW / 2 - 18,
      w: padW,
      hgt: padW,
    });
  }
  for (const c of list) c.lado = lado;
  return list;
}

function mixerControls() {
  const list = [
    {
      id: 'master.cue',
      kind: 'button',
      label: 'MASTER CUE',
      nome: 'MASTER CUE',
      funcao: 'Manda para o fone o som que está saindo para a pista (master).',
      x: 500,
      y: 62,
      w: 92,
      hgt: 28,
    },
    {
      id: 'smartfader',
      kind: 'button',
      label: 'SMART FADER',
      nome: 'SMART FADER',
      funcao:
        'Liga a transição assistida: ao mover o crossfader, o software ajusta sozinho volume, BPM e graves. Bom para começar, mas não substitui aprender a mixar.',
      x: 500,
      y: 470,
      w: 60,
      hgt: 34,
    },
    {
      id: 'crossfader',
      kind: 'fader',
      orient: 'h',
      label: 'CROSSFADER',
      nome: 'Crossfader',
      funcao: 'Passa o som de um deck para o outro: todo à esquerda só o deck 1, todo à direita só o deck 2.',
      x: 500,
      y: 556,
      len: 150,
      def: 0.5,
    },
  ];
  for (const n of [1, 2]) {
    const x = n === 1 ? 448 : 552;
    const lado = n === 1 ? 'esquerda' : 'direita';
    list.push(
      {
        id: `ch${n}.hi`,
        kind: 'knob',
        ch: n,
        label: 'HI',
        nome: `EQ HI do canal ${n}`,
        funcao: 'Aumenta ou corta os agudos (pratos, chimbal, brilho) do canal. No centro fica neutro.',
        x,
        y: 118,
        r: 21,
        def: 0.5,
      },
      {
        id: `ch${n}.mid`,
        kind: 'knob',
        ch: n,
        label: 'MID',
        nome: `EQ MID do canal ${n}`,
        funcao: 'Aumenta ou corta os médios (voz, melodia) do canal. No centro fica neutro.',
        x,
        y: 176,
        r: 21,
        def: 0.5,
      },
      {
        id: `ch${n}.low`,
        kind: 'knob',
        ch: n,
        label: 'LOW',
        nome: `EQ LOW do canal ${n}`,
        funcao:
          'Aumenta ou corta os graves (bumbo e baixo) do canal. É o controle da troca de graves: nunca deixe dois graves cheios juntos.',
        x,
        y: 234,
        r: 21,
        def: 0.5,
      },
      {
        id: `ch${n}.cfx`,
        kind: 'knob',
        ch: n,
        label: 'CFX',
        nome: `CFX do canal ${n}`,
        funcao:
          'Filtro do canal (ou efeito de cor do Smart CFX, conforme o software). No centro não faz nada; para um lado abafa, para o outro afina o som.',
        x,
        y: 300,
        r: 24,
        def: 0.5,
        color: true,
      },
      {
        id: `ch${n}.cue`,
        kind: 'button',
        ch: n,
        label: 'CUE',
        icon: 'fone',
        nome: `CUE de fone do canal ${n}`,
        funcao: 'Manda o canal para o fone, para você ouvir e preparar a música antes de soltar na pista.',
        x,
        y: 352,
        w: 52,
        hgt: 26,
      },
      {
        id: `ch${n}.fader`,
        kind: 'fader',
        orient: 'v',
        ch: n,
        label: `CH ${n}`,
        nome: `Fader do canal ${n}`,
        funcao: 'Volume do canal que vai para a pista. Embaixo é mudo, em cima é o máximo.',
        x,
        y: 455,
        len: 118,
        def: 0.8,
      },
    );
    for (const c of list.slice(-6)) c.lado = lado;
  }
  return list;
}

const BASE = [...deckControls(1), ...deckControls(2), ...mixerControls()];

export const CONTROLS = BASE.map((c) => ({ ...c, baseX: c.x, baseY: c.y }));

const byId = new Map(CONTROLS.map((c) => [c.id, c]));

export function getControl(id) {
  return byId.get(id);
}

export function applyLayoutOverrides(overrides = {}) {
  for (const c of CONTROLS) {
    const o = overrides[c.id];
    c.x = o ? o.x : c.baseX;
    c.y = o ? o.y : c.baseY;
  }
}

export function exportLayout() {
  const out = {};
  for (const c of CONTROLS) out[c.id] = { x: Math.round(c.x), y: Math.round(c.y) };
  return out;
}

export function isContinuous(c) {
  return c.kind === 'knob' || c.kind === 'fader';
}
