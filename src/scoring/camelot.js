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
