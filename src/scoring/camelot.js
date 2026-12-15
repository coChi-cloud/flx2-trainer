// Roda Camelot: compatibilidade harmônica entre tons (usada no modo livre e no planejador de set).
// Compatíveis: mesmo código, mesmo número ±1 (mesma letra) e troca A/B no mesmo número.

export function parseCamelot(code) {
  const m = /^(\d{1,2})([AB])$/i.exec(String(code).trim());
  if (!m) return null;
  const num = Number(m[1]);
  if (num < 1 || num > 12) return null;
  return { num, letter: m[2].toUpperCase() };
}

export function isCompatible(a, b) {
  const x = parseCamelot(a);
  const y = parseCamelot(b);
  if (!x || !y) return false;
  if (x.num === y.num) return true; // mesmo tom ou relativo maior/menor
  if (x.letter !== y.letter) return false;
  const diff = Math.abs(x.num - y.num);
  return diff === 1 || diff === 11;
}

export function neighbors(code) {
  const x = parseCamelot(code);
  if (!x) return [];
  const up = (x.num % 12) + 1;
  const down = ((x.num + 10) % 12) + 1;
  return [`${x.num}${x.letter}`, `${up}${x.letter}`, `${down}${x.letter}`, `${x.num}${x.letter === 'A' ? 'B' : 'A'}`];
}

// Nome de cada código da roda (A = menor, B = maior)
export const CAMELOT_NAMES = {
  '1A': 'Lá♭ menor (A♭m)', '1B': 'Si maior (B)',
  '2A': 'Mi♭ menor (E♭m)', '2B': 'Fá♯ maior (F♯)',
  '3A': 'Si♭ menor (B♭m)', '3B': 'Ré♭ maior (D♭)',
  '4A': 'Fá menor (Fm)', '4B': 'Lá♭ maior (A♭)',
  '5A': 'Dó menor (Cm)', '5B': 'Mi♭ maior (E♭)',
  '6A': 'Sol menor (Gm)', '6B': 'Si♭ maior (B♭)',
  '7A': 'Ré menor (Dm)', '7B': 'Fá maior (F)',
  '8A': 'Lá menor (Am)', '8B': 'Dó maior (C)',
  '9A': 'Mi menor (Em)', '9B': 'Sol maior (G)',
  '10A': 'Si menor (Bm)', '10B': 'Ré maior (D)',
  '11A': 'Fá♯ menor (F♯m)', '11B': 'Lá maior (A)',
  '12A': 'Dó♯ menor (C♯m)', '12B': 'Mi maior (E)',
};

export const CAMELOT_CODES = Object.keys(CAMELOT_NAMES).sort((a, b) => parseInt(a) - parseInt(b) || a.localeCompare(b));

export function keyLabel(code) {
  return CAMELOT_NAMES[code] ? `${code} · ${CAMELOT_NAMES[code]}` : code;
}

/**
 * Tom efetivo quando a música toca mais rápida ou mais lenta sem master tempo (keylock):
 * cada semitom anda 7 casas na roda. Desvios de menos de 3/4 de semitom (uns 4,5% de velocidade)
 * ficam no tom original: a diferença ainda soa "desafinada", mas não vira outro tom.
 * @param {string} code ex.: '8A'
 * @param {number} rate velocidade (1 = original)
 */
export function shiftByRate(code, rate) {
  const x = parseCamelot(code);
  if (!x || !(rate > 0)) return code;
  const raw = 12 * Math.log2(rate);
  const semis = Math.abs(raw) < 0.75 ? 0 : Math.round(raw);
  if (!semis) return `${x.num}${x.letter}`;
  const num = ((((x.num - 1 + 7 * semis) % 12) + 12) % 12) + 1;
  return `${num}${x.letter}`;
}
