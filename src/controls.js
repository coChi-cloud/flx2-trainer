// Catálogo dos controles da DDJ-FLX2: id interno, nome, função e posição na FLX2 virtual.
//
// Fonte dos nomes: seção "Part names and functions" do manual (DRI1917A): deck = jog, pads, SHIFT,
// CUE, PLAY/PAUSE, BEAT SYNC, TEMPO; mixer = MASTER CUE, EQ HI/MID/LOW, CFX, CUE de fone,
// faders de canal, SMART FADER, crossfader; lateral esquerda = MASTER LEVEL e HEADPHONES LEVEL.
//
// Fonte das posições: desenho "Top panel" do manual (página 12), medido sobre uma grade.
// A proporção do desenho (1595 x 875) bate com as medidas oficiais (383,2 x 208 mm).
// Sistema de coordenadas: x de 0 a 1000 no corpo (de -20 a 0 ficam os knobs da lateral), y de 0 a 549.
// O deck 2 é igual ao deck 1 deslocado 625 para a direita (não é espelhado: o TEMPO fica sempre
// à direita do deck, como no desenho).
// ⚠ Cores e acabamento NÃO estão no manual: corpo preto e LEDs laranja vêm de reviews. Conferir.

export const VIEW = { x: -20, y: 0, w: 1020, h: 549, bodyW: 1000 };
export const LAYOUT_VERSION = 2;

export const PAD_MODES = [
  { id: 'hotcue', nome: 'Hot Cue', rotulo: 'HOT CUE' },
  { id: 'padfx', nome: 'Pad FX', rotulo: 'PAD FX' },
  { id: 'beatloop', nome: 'Beat Loop', rotulo: 'LOOP' },
  { id: 'sampler', nome: 'Sampler', rotulo: 'SAMPLER' },
];

export const DECK_DX = 625;
export const PAD_X = [108.5, 160.8, 213.1, 265.5];
export const PAD_Y = [423, 489.5];
export const PAD_SIZE = 41.5;

function deckControls(n) {
  const dx = n === 1 ? 0 : DECK_DX;
  const lado = n === 1 ? 'esquerdo' : 'direito';
  const list = [
    {
      id: `deck${n}.jog`,
      kind: 'jog',
      deck: n,
      label: 'JOG',
      nome: `Jog wheel do deck ${n}`,
      funcao:
        'Pela borda: com a música tocando, empurra (acelera) ou segura (atrasa) por um instante: é o ajuste fino da fase. Por cima: com a música parada, procura um ponto da faixa; tocando, no rekordbox com o modo Vinyl ligado, faz scratch. SHIFT + girar por cima avança ou volta rápido (search).',
      x: 186 + dx,
      y: 173,
      r: 150,
      platterR: 118,
      ringR: 140,
    },
    {
      id: `deck${n}.tempo`,
      kind: 'fader',
      orient: 'v',
      deck: n,
      label: 'TEMPO',
      nome: `Tempo slider do deck ${n}`,
      funcao: 'Muda a velocidade (BPM) da música. Para cima (−) fica mais lento, para baixo (+) mais rápido. É com ele que você iguala o BPM de duas faixas.',
      x: 333.5 + dx,
      y: 406,
      len: 158,
      def: 0.5,
    },
    {
      id: `deck${n}.sync`,
      kind: 'button',
      deck: n,
      label: 'BEAT SYNC',
      nome: `BEAT SYNC do deck ${n}`,
      funcao:
        'Iguala o BPM e alinha as batidas automaticamente com o outro deck. Com SHIFT segurado, entra na escolha do modo dos pads (PAD MODE).',
      x: 265.5 + dx,
      y: 342,
      w: 33,
      hgt: 33,
      round: true,
    },
    {
      id: `deck${n}.shift`,
      kind: 'button',
      deck: n,
      label: 'SHIFT',
      nome: `SHIFT do deck ${n}`,
      funcao: 'Segure para dar uma segunda função aos outros botões e pads.',
      x: 47 + dx,
      y: 342,
      w: 37,
      hgt: 15,
    },
    {
      id: `deck${n}.cue`,
      kind: 'button',
      deck: n,
      label: 'CUE',
      nome: `CUE do deck ${n}`,
      funcao:
        'Com a música tocando: volta ao ponto de cue e pausa. Parada: marca o ponto de cue ou, segurando, toca a partir dele enquanto você segura.',
      x: 47.5 + dx,
      y: 417,
      w: 50,
      hgt: 50,
      round: true,
    },
    {
      id: `deck${n}.play`,
      kind: 'button',
      deck: n,
      label: '►/❚❚',
      nome: `PLAY/PAUSE do deck ${n}`,
      funcao: 'Toca e pausa a música do deck.',
      x: 47.5 + dx,
      y: 488,
      w: 50,
      hgt: 50,
      round: true,
    },
  ];
  for (let i = 0; i < 8; i++) {
    list.push({
      id: `deck${n}.pad${i + 1}`,
      kind: 'pad',
      deck: n,
      pad: i + 1,
      label: String(i + 1),
      nome: `Pad ${i + 1} do deck ${n}`,
      funcao:
        'Performance pad: dispara hot cues, efeitos, loops ou samples, conforme o modo escolhido (SHIFT + BEAT SYNC e depois um dos pads 1 a 4).',
      x: PAD_X[i % 4] + dx,
      y: PAD_Y[i < 4 ? 0 : 1],
      w: PAD_SIZE,
      hgt: PAD_SIZE,
    });
  }
  for (const c of list) c.lado = lado;
  return list;
}

export const CH_X = { 1: 430, 2: 567 };
export const MIXER_X = 499;

function mixerControls() {
  const list = [
    {
      id: 'master.cue',
      kind: 'button',
      label: 'MASTER',
      nome: 'MASTER CUE',
      funcao: 'Manda para o fone o som que está saindo para a pista (master).',
      x: 498,
      y: 155.5,
      w: 37,
      hgt: 15,
    },
    {
      id: 'smartfader',
      kind: 'button',
      label: 'SMART FADER',
      nome: 'SMART FADER',
      funcao:
        'Liga a transição assistida: ao mover o crossfader, o software ajusta sozinho volume, BPM e graves. Bom para começar, mas não substitui aprender a mixar.',
      x: 500,
      y: 415,
      w: 33,
      hgt: 33,
      round: true,
    },
    {
      id: 'crossfader',
      kind: 'fader',
      orient: 'h',
      label: 'CROSSFADER',
      nome: 'Crossfader',
      funcao: 'Passa o som de um deck para o outro: todo à esquerda só o deck 1, todo à direita só o deck 2.',
      x: 499,
      y: 499,
      len: 108,
      def: 0.5,
    },
    {
      id: 'master.level',
      kind: 'knob',
      side: true,
      label: 'MASTER LEVEL',
      nome: 'MASTER LEVEL (lateral esquerda)',
      funcao: 'Volume geral que sai para as caixas, na lateral esquerda da FLX2, ao lado da saída MASTER.',
      x: -8,
      y: 91,
      r: 9,
      def: 1,
    },
    {
      id: 'phones.level',
      kind: 'knob',
      side: true,
      label: 'HEADPHONES LEVEL',
      nome: 'HEADPHONES LEVEL (lateral esquerda)',
      funcao: 'Volume do fone, na lateral esquerda da FLX2, ao lado da saída de fone.',
      x: -8,
      y: 218,
      r: 9,
      def: 0.7,
    },
  ];
  for (const n of [1, 2]) {
    const x = CH_X[n];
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
        y: 42.5,
        r: 18,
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
        y: 107.5,
        r: 18,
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
        y: 175,
        r: 18,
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
        y: 242.5,
        r: 22,
        def: 0.5,
        color: true,
      },
      {
        id: `ch${n}.cue`,
        kind: 'button',
        ch: n,
        label: String(n),
        icon: 'fone',
        nome: `CUE de fone do canal ${n}`,
        funcao: 'Manda o canal para o fone, para você ouvir e preparar a música antes de soltar na pista.',
        x: n === 1 ? 478.5 : 518.5,
        y: 215,
        w: 16.5,
        hgt: 16.5,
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
        y: 373,
        len: 121,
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
  // ajustes salvos com o layout antigo (antes do desenho oficial) são ignorados
  if (!overrides || overrides._v !== LAYOUT_VERSION) overrides = {};
  for (const c of CONTROLS) {
    const o = overrides[c.id];
    c.x = o ? o.x : c.baseX;
    c.y = o ? o.y : c.baseY;
  }
}

export function exportLayout() {
  const out = { _v: LAYOUT_VERSION };
  for (const c of CONTROLS) out[c.id] = { x: Math.round(c.x), y: Math.round(c.y) };
  return out;
}

export function isContinuous(c) {
  return c.kind === 'knob' || c.kind === 'fader';
}
