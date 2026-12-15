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

// Nota fundamental (0 = Dó … 11 = Si) de cada código
export const CAMELOT_PC = {
  '1A': 8, '2A': 3, '3A': 10, '4A': 5, '5A': 0, '6A': 7, '7A': 2, '8A': 9, '9A': 4, '10A': 11, '11A': 6, '12A': 1,
  '1B': 11, '2B': 6, '3B': 1, '4B': 8, '5B': 3, '6B': 10, '7B': 5, '8B': 0, '9B': 7, '10B': 2, '11B': 9, '12B': 4,
};

/** Relação entre dois tons, em palavras (para explicar a resposta). */
export function relation(a, b) {
  const x = parseCamelot(a);
  const y = parseCamelot(b);
  if (!x || !y) return 'tom desconhecido';
  if (x.num === y.num && x.letter === y.letter) return 'o mesmo tom';
  if (x.num === y.num) return 'relativos (mesmo número, maior e menor): combinam';
  const d = (((y.num - x.num) % 12) + 12) % 12;
  if (x.letter === y.letter && (d === 1 || d === 11)) return 'vizinhos na roda (±1, mesma letra): combinam';
  if (x.letter === y.letter && (d === 2 || d === 10)) return 'dois passos na roda: costuma brigar (alguns DJs usam como "subida de energia", com cuidado)';
  if (x.letter === y.letter && (d === 7 || d === 5)) return 'um semitom de distância (±7 na roda): briga';
  return `${Math.min(d, 12 - d)} passo(s) na roda${x.letter !== y.letter ? ' e letra diferente' : ''}: briga`;
}

const step = (code, n) => {
  const x = parseCamelot(code);
  return `${((((x.num - 1 + n) % 12) + 12) % 12) + 1}${x.letter}`;
};
const flip = (code) => {
  const x = parseCamelot(code);
  return `${x.num}${x.letter === 'A' ? 'B' : 'A'}`;
};

/** Pares para o treino "Combina ou briga?". Nível 3 inclui casos difíceis (±2, ±7, letra trocada). */
export function makePair(level, rnd = Math.random) {
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const a = pick(CAMELOT_CODES);
  const combine = rnd() < 0.5;
  let b;
  if (combine) b = pick([a, step(a, 1), step(a, -1), flip(a)]);
  else if (level >= 3) b = pick([step(a, 2), step(a, -2), step(a, 7), step(a, -7), flip(step(a, 1))]);
  else b = pick([step(a, 3), step(a, -3), step(a, 4), step(a, 5), step(a, 6), flip(step(a, 3))]);
  return { a, b, combina: isCompatible(a, b) };
}

/**
 * Perguntas do "Camelot rápido". Cada uma: { pergunta, opcoes, certa, explica }.
 * Tipos: 'combina' (qual combina com X), 'relativo', 'sobe' (um passo), 'letra' (maior/menor),
 * 'tempo' (tom depois de acelerar ~6% sem master tempo).
 */
export function makeQuestion(type, rnd = Math.random) {
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const shuffle = (arr) => arr.map((v) => [rnd(), v]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  const a = pick(CAMELOT_CODES);
  const nome = (c) => CAMELOT_NAMES[c];
  let pergunta;
  let certa;
  let erradas;
  let explica;
  if (type === 'combina') {
    certa = pick([step(a, 1), step(a, -1), flip(a)]);
    erradas = [step(a, 3), step(a, -4), step(a, 6), flip(step(a, 2)), step(a, 7)];
    pergunta = `Qual destes combina com ${a}?`;
    explica = `${a} combina com ${neighbors(a).join(', ')} (mesmo código, ±1 com a mesma letra, ou a outra letra no mesmo número).`;
  } else if (type === 'relativo') {
    certa = flip(a);
    erradas = [step(a, 1), flip(step(a, 1)), step(a, -1), flip(step(a, -1))];
    pergunta = `Qual é o relativo ${a.endsWith('A') ? 'maior' : 'menor'} de ${a}?`;
    explica = `Relativos têm o mesmo número e a outra letra: ${a} (${nome(a)}) e ${certa} (${nome(certa)}).`;
  } else if (type === 'sobe') {
    certa = step(a, 1);
    erradas = [step(a, -1), step(a, 2), flip(a), step(a, 7)];
    pergunta = `Andando um passo no sentido do relógio a partir de ${a}, você chega em…`;
    explica = `A roda dá a volta: depois do 12 vem o 1. ${a} + 1 = ${certa}.`;
  } else if (type === 'letra') {
    const menor = a.endsWith('A');
    pergunta = `${a} é um tom maior ou menor?`;
    certa = menor ? 'Menor' : 'Maior';
    erradas = [menor ? 'Maior' : 'Menor', 'Depende do BPM', 'Nenhum dos dois'];
    explica = `Na roda Camelot, A = menor e B = maior. ${a} = ${nome(a)}.`;
  } else {
    // tempo: +6% ≈ +1 semitom = +7 na roda
    certa = step(a, 7);
    erradas = [step(a, 1), a, step(a, -7), flip(a)];
    pergunta = `Sem master tempo, uma faixa em ${a} tocada uns 6% mais rápida soa em qual tom?`;
    explica = `+6% de velocidade ≈ +1 semitom, e cada semitom anda 7 casas na roda: ${a} vira ${certa}. Por isso o master tempo (keylock) existe.`;
  }
  const opts = shuffle([certa, ...shuffle(erradas.filter((e) => e !== certa)).slice(0, 3)]);
  return { type, pergunta, opcoes: opts, certa: opts.indexOf(certa), explica };
}
