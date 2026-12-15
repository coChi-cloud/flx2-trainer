// Prática do dia: uma rotina de 15 a 20 minutos montada pelo seu progresso. Sem DOM (testado).
//
// Blocos: aquecimento (decorar a FLX2 ou a roda), foco (o treino principal do primeiro módulo que
// ainda não foi concluído), ponto fraco (o treino com a pior média recente ou o mais esquecido) e
// fechamento (modo livre, quando a aula 6 já foi feita, ou um quiz).

// minutos aproximados de cada treino (uma rodada)
export const MINUTOS = {
  'onde-fica': 2,
  'grade-certa': 4,
  'conte-a-frase': 2,
  'ache-a-secao': 2,
  beatmatch: 3,
  'segura-a-deriva': 2,
  'troca-de-graves': 2,
  'volume-igual': 2,
  'transicao-guiada': 1,
  'transicao-tecnica': 4,
  'hotcue-no-tempo': 2,
  'loop-no-tempo': 2,
  'combina-ou-briga': 3,
  'camelot-rapido': 2,
  'monte-a-ordem': 3,
  livre: 6,
  quiz: 3,
};

const DAY = 86400000;

/**
 * @param {object} o
 * @param {{id:string, n:number, titulo:string, treino:string|null, done:boolean, quizBest:number|null}[]} o.lessons
 * @param {{drill:string, score:number, date:string, level?:number}[]} o.history
 * @param {number} [o.now]
 * @returns {{blocos: object[], minutos: number}}
 */
export function buildRoutine({ lessons, history, now = Date.now() }) {
  const by = (id) => history.filter((r) => r.drill === id);
  const best = (id) => Math.max(-1, ...by(id).map((r) => r.score));
  const recentMean = (id) => {
    const r = by(id).slice(-5);
    return r.length ? r.reduce((a, b) => a + b.score, 0) / r.length : null;
  };
  const lastAt = (id) => {
    const r = by(id);
    return r.length ? Date.parse(r[r.length - 1].date) : 0;
  };
  const nivel = (id) => {
    const r = by(id);
    if (!r.length) return 1;
    const top = Math.max(...r.map((x) => x.level || 1));
    const atTop = r.filter((x) => (x.level || 1) === top);
    return Math.max(...atTop.map((x) => x.score)) >= 85 ? Math.min(3, top + 1) : top;
  };
  const blocos = [];
  const used = new Set();
  const add = (tipo, id, motivo, extra = {}) => {
    used.add(id);
    blocos.push({ tipo, id, minutos: MINUTOS[id] ?? 3, nivel: tipo === 'quiz' ? null : nivel(id), motivo, ...extra });
  };

  // foco: primeiro módulo não concluído que tem treino
  const foco = lessons.find((l) => !l.done && l.treino);

  // 1) aquecimento
  const daysOnde = (now - lastAt('onde-fica')) / DAY;
  if (foco?.treino === 'onde-fica') {
    blocos.push({ tipo: 'aula', id: 'tour', minutos: 3, nivel: null, motivo: 'faça (ou refaça) o tour guiado da FLX2 na aula 1', aula: foco.id });
  } else if (best('onde-fica') < 80 || daysOnde > 7) add('treino', 'onde-fica', best('onde-fica') < 80 ? 'decorar a posição dos controles' : 'faz uma semana que você não revisa a FLX2');
  else if (lessons.find((l) => l.n === 8)?.done || best('camelot-rapido') >= 0) add('treino', 'camelot-rapido', 'aquecer a cabeça com a roda Camelot');
  else add('treino', 'conte-a-frase', 'aquecer o ouvido contando frases');

  // 2) foco da semana
  if (foco && !used.has(foco.treino)) add('treino', foco.treino, `foco da semana: aula ${foco.n} (${foco.titulo})`, { aula: foco.id });

  // 3) ponto fraco: pior média recente (ou o mais esquecido) entre os treinos já feitos
  const feitos = [...new Set(history.map((r) => r.drill))].filter((id) => MINUTOS[id] && id !== 'livre' && !used.has(id));
  const fraco = feitos
    .map((id) => ({ id, m: recentMean(id), dias: (now - lastAt(id)) / DAY }))
    .sort((a, b) => a.m - b.m || b.dias - a.dias)[0];
  if (fraco && fraco.m < 75) add('treino', fraco.id, `ponto fraco: sua média recente é ${Math.round(fraco.m)}`);
  else {
    const esquecido = feitos.map((id) => ({ id, dias: (now - lastAt(id)) / DAY })).sort((a, b) => b.dias - a.dias)[0];
    if (esquecido && esquecido.dias > 3) add('treino', esquecido.id, `revisão: ${Math.floor(esquecido.dias)} dias sem praticar`);
  }

  // 4) fechamento
  const aula6 = lessons.find((l) => l.n === 6);
  if (aula6?.done || best('transicao-guiada') >= 70) add('livre', 'livre', 'juntar tudo numa sessão curta do modo livre');
  else {
    const q = lessons.filter((l) => l.file !== false).sort((a, b) => (a.quizBest ?? -1) - (b.quizBest ?? -1))[0];
    if (q) add('quiz', 'quiz', `revisar a aula ${q.n} com o quiz`, { aula: q.id });
  }

  // completa até 15 minutos: quiz da aula do foco, depois mais rodadas do foco
  let total = blocos.reduce((a, b) => a + b.minutos, 0);
  if (total < 15 && foco && (foco.quizBest ?? 0) < 80 && !blocos.some((b) => b.tipo === 'quiz' && b.aula === foco.id)) {
    blocos.push({ tipo: 'quiz', id: 'quiz', minutos: MINUTOS.quiz, nivel: null, motivo: `quiz da aula ${foco.n}`, aula: foco.id });
    total += MINUTOS.quiz;
  }
  // alterna mais uma rodada do foco (um nível acima) com o treino da próxima aula (adiantar)
  const proxima = lessons.find((l) => !l.done && l.treino && l.treino !== foco?.treino);
  const extras = [
    foco && { id: foco.treino, motivo: 'mais uma rodada do foco, um nível acima', nivel: Math.min(3, nivel(foco.treino) + 1), aula: foco.id },
    proxima && { id: proxima.treino, motivo: `adiantar a aula ${proxima.n} (${proxima.titulo})`, nivel: nivel(proxima.treino), aula: proxima.id },
  ].filter(Boolean);
  if (!extras.length) extras.push({ id: 'onde-fica', motivo: 'rodada extra para fixar a posição dos controles', nivel: nivel('onde-fica') });
  let k = 0;
  while (total < 15) {
    const e = extras[k++ % extras.length];
    blocos.splice(Math.min(blocos.length, 2 + k - 1), 0, { tipo: 'treino', id: e.id, minutos: MINUTOS[e.id] ?? 3, nivel: e.nivel, motivo: e.motivo, aula: e.aula });
    total += MINUTOS[e.id] ?? 3;
  }
  // corta se passar de 20
  while (total > 20 && blocos.length > 2) total -= blocos.splice(blocos.length - 2, 1)[0].minutos;
  return { blocos, minutos: total };
}
