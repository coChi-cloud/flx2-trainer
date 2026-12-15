// Regra de "módulo concluído" (SPEC): checklist todo marcado + meta do treino principal atingida.
// É só uma recomendação: nada fica bloqueado. Sem DOM (testado em tests/quiz.test.js).

export function moduleStatus({ checklistTotal = 0, checkedCount = 0, best = null, meta = null, treinoNome = 'o treino', quizBest = null }) {
  const checklistOk = checklistTotal > 0 && checkedCount >= checklistTotal;
  const metaOk = !meta || (best !== null && best >= meta);
  const missing = [];
  if (!checklistOk) missing.push(checklistTotal ? `marcar ${checklistTotal - checkedCount} item(ns) do checklist` : 'abrir a aula e marcar o checklist');
  if (!metaOk) missing.push(`tirar pelo menos ${meta} em ${treinoNome}${best !== null ? ` (sua melhor: ${best})` : ''}`);
  return { done: checklistOk && metaOk, checklistOk, metaOk, missing, quizBest, started: checkedCount > 0 || best !== null || quizBest !== null };
}
