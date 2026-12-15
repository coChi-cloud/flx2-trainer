// Quiz das aulas: validação do JSON e correção. Sem DOM (testado em tests/quiz.test.js).

/** Lista os problemas de um quiz (vazia = ok). */
export function validateQuiz(q) {
  const errs = [];
  if (!q || !Array.isArray(q.perguntas) || q.perguntas.length < 5) errs.push('precisa de pelo menos 5 perguntas');
  (q?.perguntas || []).forEach((p, i) => {
    if (!p.p) errs.push(`pergunta ${i + 1} sem texto`);
    if (!Array.isArray(p.opcoes) || p.opcoes.length < 2) errs.push(`pergunta ${i + 1} com menos de 2 opções`);
    if (!(Number.isInteger(p.certa) && p.certa >= 0 && p.certa < (p.opcoes || []).length)) errs.push(`pergunta ${i + 1} com resposta fora das opções`);
    if (!p.explica) errs.push(`pergunta ${i + 1} sem explicação`);
    if (new Set(p.opcoes || []).size !== (p.opcoes || []).length) errs.push(`pergunta ${i + 1} com opções repetidas`);
  });
  return errs;
}

/**
 * @param {{certa:number}[]} perguntas
 * @param {(number|null)[]} respostas índice escolhido em cada pergunta (na ordem original das opções)
 */
export function scoreQuiz(perguntas, respostas) {
  const per = perguntas.map((p, i) => respostas[i] === p.certa);
  const correct = per.filter(Boolean).length;
  return { correct, total: perguntas.length, score: perguntas.length ? Math.round((100 * correct) / perguntas.length) : 0, per };
}

/** Embaralha as opções de cada pergunta, guardando o índice original. */
export function shuffleOptions(perguntas, rnd = Math.random) {
  return perguntas.map((p) => {
    const idx = p.opcoes.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    return { ...p, ordem: idx };
  });
}
