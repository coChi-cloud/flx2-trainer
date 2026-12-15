// Nota do treino "Transição por técnica" (módulo 6). Sem DOM (testado em tests/tecnicas.test.js).
//
// Cada amostra: { beat, aF, bF, aLow, bLow, aCfx, bCfx, aPlay, aEcho, aLoopStartBeat, lim }
//   beat = tempo da mixagem (0 = o "1" combinado; negativo = antes)
//   aF/bF = fader dos canais 1 (sai) e 2 (entra), 0..1; aLow/bLow = EQ LOW; aCfx/bCfx = CFX (0,5 = neutro)
//   aPlay = deck 1 tocando; aEcho = echo do Pad FX ligado no deck 1
//   aLoopStartBeat = tempo da mixagem onde começou o loop do deck 1 (null = sem loop)
//   lim = redução do limitador em dB (negativo)

const AUD = 0.15; // fader acima disto = na pista
const LOW_OPEN = 0.3;
const ramp = (err, full, zero) => {
  const e = Math.abs(err);
  if (e <= full) return 1;
  if (e >= zero) return 0;
  return 1 - (e - full) / (zero - full);
};

const aAud = (s) => s.aPlay && s.aF > AUD;
const bAud = (s) => s.bF > AUD;

function firstBeat(samples, fn, from = -Infinity) {
  const s = samples.find((x) => x.beat >= from && fn(x));
  return s ? s.beat : null;
}

function beatsWhere(samples, fn) {
  let b = 0;
  for (let i = 1; i < samples.length; i++) if (fn(samples[i])) b += samples[i].beat - samples[i - 1].beat;
  return b;
}

function finish(parts, reasons) {
  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  if (!reasons.length) reasons.push('técnica limpa');
  return { score: Math.max(0, Math.round(100 + total)), parts, reasons };
}

function limiterPart(samples, parts, reasons, max = 15) {
  const lb = beatsWhere(samples, (s) => s.lim < -3);
  const p = Math.min(max, lb * 1.5);
  if (p >= 1) {
    parts.nivel = -p;
    reasons.push(`limitador acionado por ${Math.round(lb)} tempos (−${Math.round(p)})`);
  }
}

/** Blend longo com troca de graves (32 tempos). */
export function blendScore(samples, { length = 32 } = {}) {
  const parts = {};
  const reasons = [];
  const entry = firstBeat(samples, bAud, -8);
  if (entry === null) {
    parts.entrada = -40;
    reasons.push('a faixa nova não entrou (−40)');
    return finish(parts, reasons);
  }
  if (entry < -1 || entry > 4) {
    parts.entrada = -Math.round(20 * (1 - ramp(entry < 0 ? entry + 1 : entry - 4, 0, 8)));
    reasons.push(`a nova entrou no tempo ${Math.round(entry)}, longe do "1" (${parts.entrada})`);
  }
  const together = beatsWhere(samples, (s) => aAud(s) && bAud(s));
  if (together < length / 2) {
    parts.duracao = -Math.round(20 * (1 - together / (length / 2)));
    reasons.push(`blend curto: só ${Math.round(together)} tempos juntos (${parts.duracao})`);
  }
  const bass = beatsWhere(samples, (s) => aAud(s) && bAud(s) && s.aLow > LOW_OPEN && s.bLow > LOW_OPEN);
  if (bass > 1) {
    parts.graves = -Math.min(30, Math.round(bass * 2.5));
    reasons.push(`graves somados por ${Math.round(bass)} tempos (${parts.graves})`);
  }
  const swap = firstBeat(samples, (s) => s.bLow >= 0.4 && bAud(s), 0);
  if (swap === null) {
    parts.troca = -15;
    reasons.push('o grave da nova nunca foi aberto (−15)');
  } else {
    const off = swap - 8 * Math.round(swap / 8);
    if (Math.abs(off) > 1) {
      parts.troca = -15;
      reasons.push(`a troca de graves foi no tempo ${Math.round(swap)}, fora do começo de um bloco de 8 (−15)`);
    }
  }
  const out = firstBeat(samples, (s) => !aAud(s), 1);
  if (out === null || out > length + 4) {
    parts.saida = -15;
    reasons.push('a faixa antiga não saiu até o fim do blend (−15)');
  }
  const last = samples[samples.length - 1];
  if (last && last.bF < 0.6) {
    parts.final = -10;
    reasons.push('a nova terminou com o fader baixo (−10)');
  }
  limiterPart(samples, parts, reasons);
  return finish(parts, reasons);
}

/** Transição com filtro: o CFX "esconde" a faixa que sai enquanto a nova entra (16 tempos). */
export function filterScore(samples, { length = 16 } = {}) {
  const parts = {};
  const reasons = [];
  const entry = firstBeat(samples, bAud, -8);
  if (entry === null) {
    parts.entrada = -40;
    reasons.push('a faixa nova não entrou (−40)');
    return finish(parts, reasons);
  }
  if (entry < -1 || entry > 4) {
    parts.entrada = -15;
    reasons.push(`a nova entrou no tempo ${Math.round(entry)}, longe do "1" (−15)`);
  }
  const mix = samples.filter((s) => s.beat >= -1 && s.beat <= length + 4 && aAud(s));
  const maxOff = mix.reduce((m, s) => Math.max(m, Math.abs(s.aCfx - 0.5)), 0);
  if (maxOff < 0.3) {
    parts.filtro = -30;
    reasons.push('o filtro (CFX) do canal 1 quase não foi usado (−30)');
  } else {
    const startF = firstBeat(samples, (s) => Math.abs(s.aCfx - 0.5) > 0.08, -4);
    const fullF = firstBeat(samples, (s) => Math.abs(s.aCfx - 0.5) >= maxOff - 0.02, -4);
    if (startF !== null && fullF !== null && fullF - startF < 4) {
      parts.gradual = -10;
      reasons.push('o filtro foi girado de uma vez: gire aos poucos, ao longo de alguns compassos (−10)');
    }
  }
  const bass = beatsWhere(samples, (s) => aAud(s) && bAud(s) && s.aLow > LOW_OPEN && s.bLow > LOW_OPEN && s.aCfx < 0.7);
  if (bass > 2) {
    parts.graves = -Math.min(25, Math.round(bass * 2));
    reasons.push(`graves somados por ${Math.round(bass)} tempos (${parts.graves})`);
  }
  const out = firstBeat(samples, (s) => !aAud(s), 1);
  if (out === null || out > length + 4) {
    parts.saida = -15;
    reasons.push('a faixa antiga não saiu (−15)');
  }
  const last = samples[samples.length - 1];
  if (last && Math.abs(last.bCfx - 0.5) > 0.1) {
    parts.neutro = -10;
    reasons.push('o filtro da faixa nova ficou ligado no fim (−10)');
  }
  limiterPart(samples, parts, reasons);
  return finish(parts, reasons);
}

/** Echo out: liga o echo na que sai e corta no "1"; a nova entra no "1". */
export function echoOutScore(samples) {
  const parts = {};
  const reasons = [];
  const echo = samples.some((s) => s.aEcho && s.beat >= -4 && s.beat <= 0.5);
  if (!echo) {
    parts.echo = -40;
    reasons.push('o echo do deck 1 não estava ligado antes do corte (−40)');
  }
  const cut = firstBeat(samples, (s) => !aAud(s), -4);
  if (cut === null) {
    parts.corte = -30;
    reasons.push('a faixa antiga não foi cortada (−30)');
  } else if (Math.abs(cut) > 0.5) {
    parts.corte = -Math.round(25 * (1 - ramp(Math.abs(cut) - 0.5, 0, 2)));
    reasons.push(`o corte foi ${Math.abs(cut).toFixed(1)} tempo(s) ${cut < 0 ? 'antes' : 'depois'} do "1" (${parts.corte})`);
  }
  const entry = firstBeat(samples, bAud, -4);
  if (entry === null) {
    parts.entrada = -30;
    reasons.push('a faixa nova não entrou (−30)');
  } else if (Math.abs(entry) > 1) {
    parts.entrada = -20;
    reasons.push(`a nova entrou no tempo ${entry.toFixed(1)}, não no "1" (−20)`);
  }
  const overlap = beatsWhere(samples, (s) => aAud(s) && bAud(s));
  if (overlap > 2) {
    parts.sobreposicao = -10;
    reasons.push(`as duas tocaram juntas por ${Math.round(overlap)} tempos: no echo out a antiga some no "1" (−10)`);
  }
  limiterPart(samples, parts, reasons);
  return finish(parts, reasons);
}

/** Loop e corte: prende a que sai num loop e corta seco para a nova no "1". */
export function loopCutScore(samples) {
  const parts = {};
  const reasons = [];
  const withLoop = samples.find((s) => s.aLoopStartBeat !== null && s.aLoopStartBeat !== undefined && s.beat >= -16 && s.beat <= 0.5);
  if (!withLoop) {
    parts.loop = -35;
    reasons.push('o deck 1 não entrou em loop antes do corte (−35)');
  } else {
    const off = withLoop.aLoopStartBeat - 4 * Math.round(withLoop.aLoopStartBeat / 4);
    if (Math.abs(off) > 0.25) {
      parts.alinhamento = -10;
      reasons.push('o loop começou fora do "1" de um compasso (−10)');
    }
  }
  const cut = firstBeat(samples, (s) => !aAud(s), -2);
  const entry = firstBeat(samples, bAud, -4);
  if (cut === null || entry === null) {
    parts.corte = -40;
    reasons.push(cut === null ? 'a faixa antiga não foi cortada (−40)' : 'a faixa nova não entrou (−40)');
    return finish(parts, reasons);
  }
  if (Math.abs(cut) > 0.5) {
    parts.corte = -Math.round(25 * (1 - ramp(Math.abs(cut) - 0.5, 0, 2)));
    reasons.push(`o corte foi ${Math.abs(cut).toFixed(1)} tempo(s) ${cut < 0 ? 'antes' : 'depois'} do "1" (${parts.corte})`);
  }
  if (Math.abs(entry) > 0.5) {
    parts.entrada = -Math.round(25 * (1 - ramp(Math.abs(entry) - 0.5, 0, 2)));
    reasons.push(`a nova entrou ${Math.abs(entry).toFixed(1)} tempo(s) ${entry < 0 ? 'antes' : 'depois'} do "1" (${parts.entrada})`);
  }
  if (Math.abs(cut - entry) > 1) {
    parts.seco = -10;
    reasons.push(`o corte não foi seco: ${Math.abs(cut - entry).toFixed(1)} tempo(s) entre uma sair e a outra entrar (−10)`);
  }
  limiterPart(samples, parts, reasons);
  return finish(parts, reasons);
}

export const TECNICAS = {
  blend: { nome: 'Blend longo com troca de graves', fn: blendScore, janela: [-16, 40] },
  filtro: { nome: 'Filtro (CFX)', fn: filterScore, janela: [-16, 24] },
  echo: { nome: 'Echo out', fn: echoOutScore, janela: [-16, 8] },
  loop: { nome: 'Loop e corte', fn: loopCutScore, janela: [-16, 8] },
};
