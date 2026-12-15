// Pista virtual (módulo 11): um medidor de "energia da pista" com regras explícitas.
// É uma mecânica de jogo, não uma leitura de público de verdade. Sem DOM (testado em tests/pista.test.js).

export const REGRAS = [
  'Começa em 50.',
  'Transição: soma (nota − 60) ÷ 4. Nota 100 dá +10; nota 40 dá −5.',
  'BPM subindo aos poucos na troca (até 3%): +2. Caindo mais de 3% ou pulando mais de 6%: −3.',
  'Silêncio: −8 na hora e −2 por segundo enquanto durar.',
  'Limitador estourando: −0,5 por segundo.',
  'Uma faixa sozinha: a pista sobe devagar até 65; depois de 4 minutos sem transição, cansa (−0,3 por segundo).',
];

export function crowdInit() {
  return { v: 50, aloneSec: 0, log: [] };
}

const clamp = (v) => Math.max(0, Math.min(100, v));

function note(st, t, delta, motivo) {
  st.v = clamp(st.v + delta);
  st.log.push({ t, delta: Math.round(delta * 10) / 10, motivo, v: Math.round(st.v) });
}

/** Avança o tempo. */
export function crowdTick(st, { dt, playing, silent, limiter, both }) {
  if (silent) st.v = clamp(st.v - 2 * dt);
  else if (playing && !both) {
    st.aloneSec += dt;
    if (st.aloneSec > 240) st.v = clamp(st.v - 0.3 * dt);
    else if (st.v < 65) st.v = clamp(st.v + 0.15 * dt);
  }
  if (limiter) st.v = clamp(st.v - 0.5 * dt);
  return st.v;
}

/** Uma transição terminou. */
export function crowdTransition(st, { t = 0, score, bpmFrom = null, bpmTo = null }) {
  st.aloneSec = 0;
  note(st, t, (score - 60) / 4, `transição nota ${score}`);
  if (bpmFrom && bpmTo) {
    const rel = bpmTo / bpmFrom - 1;
    if (rel > 0.005 && rel <= 0.03) note(st, t, 2, 'BPM subiu aos poucos');
    else if (rel < -0.03) note(st, t, -3, 'o BPM caiu muito');
    else if (rel > 0.06) note(st, t, -3, 'pulo de BPM');
  }
  return st.v;
}

export function crowdSilence(st, t = 0) {
  note(st, t, -8, 'silêncio na pista');
  return st.v;
}

export function crowdLabel(v) {
  if (v < 20) return 'pista vazia';
  if (v < 40) return 'esfriando';
  if (v < 60) return 'na média';
  if (v < 80) return 'animada';
  return 'pegando fogo';
}
