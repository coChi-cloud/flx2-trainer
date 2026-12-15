// Modo Coach: regras que olham só a posição dos controles da FLX2 (o som está no rekordbox).
// Como o app não sabe o que o rekordbox está tocando, as regras são palpites: um aviso só sai
// quando a situação dura um tempo. Sem DOM (testado em tests/coach.test.js).

export const COACH_RULES = [
  { id: 'graves', texto: 'Graves somados: os dois canais estão na pista com o LOW aberto. Corte o LOW de um deles.' },
  { id: 'eqmax1', texto: 'Canal 1 com fader e EQ no máximo: risco de estourar. Baixe o EQ (ou o fader).' },
  { id: 'eqmax2', texto: 'Canal 2 com fader e EQ no máximo: risco de estourar. Baixe o EQ (ou o fader).' },
  { id: 'xf1', texto: 'O crossfader está todo para o lado do deck 2: subir o fader do canal 1 não faz efeito na pista.' },
  { id: 'xf2', texto: 'O crossfader está todo para o lado do deck 1: subir o fader do canal 2 não faz efeito na pista.' },
];

const HOLD = 1.5; // segundos que a situação precisa durar
const REPEAT = 10; // não repete o mesmo aviso antes disso

export function coachInit() {
  return { since: {}, lastFired: {}, counts: {}, log: [], faderMovedAt: { 1: -Infinity, 2: -Infinity } };
}

/** Avisa que um fader mexeu (para a regra do crossfader). */
export function coachFaderMoved(st, ch, t) {
  st.faderMovedAt[ch] = t;
}

/**
 * @param {object} st estado (coachInit)
 * @param {object} v valores dos controles: { ch1:{fader,hi,mid,low}, ch2:{...}, crossfader }
 * @param {number} t segundos desde o início
 * @returns {object[]} avisos novos
 */
export function coachCheck(st, v, t) {
  const cond = {
    graves: v.ch1.fader > 0.3 && v.ch2.fader > 0.3 && v.ch1.low > 0.35 && v.ch2.low > 0.35 && v.crossfader > 0.15 && v.crossfader < 0.85,
    eqmax1: v.ch1.fader >= 0.95 && Math.max(v.ch1.hi, v.ch1.mid, v.ch1.low) >= 0.85,
    eqmax2: v.ch2.fader >= 0.95 && Math.max(v.ch2.hi, v.ch2.mid, v.ch2.low) >= 0.85,
    xf1: v.crossfader >= 0.95 && v.ch1.fader > 0.3 && t - st.faderMovedAt[1] < 2,
    xf2: v.crossfader <= 0.05 && v.ch2.fader > 0.3 && t - st.faderMovedAt[2] < 2,
  };
  const out = [];
  for (const r of COACH_RULES) {
    if (!cond[r.id]) {
      delete st.since[r.id];
      continue;
    }
    if (st.since[r.id] === undefined) st.since[r.id] = t;
    const held = r.id.startsWith('xf') ? true : t - st.since[r.id] >= HOLD;
    if (held && t - (st.lastFired[r.id] ?? -Infinity) >= REPEAT) {
      st.lastFired[r.id] = t;
      st.counts[r.id] = (st.counts[r.id] || 0) + 1;
      const e = { t, id: r.id, texto: r.texto };
      st.log.push(e);
      out.push(e);
    }
  }
  return out;
}
