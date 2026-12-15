// Situação de cada aula a partir do que está salvo (checklist, histórico dos treinos e quiz).
import { getLessonState, getHistory } from '../storage.js';
import { getDrill } from '../drills/registry.js';
import { moduleStatus } from './progress.js';

export function bestScore(drillId) {
  const hs = getHistory(drillId);
  return hs.length ? Math.max(...hs.map((r) => r.score)) : null;
}

export function lessonStatus(lesson) {
  const st = getLessonState(lesson.id);
  const checkedCount = Object.values(st.checklist || {}).filter(Boolean).length;
  return moduleStatus({
    checklistTotal: st.checklistTotal || 0,
    checkedCount,
    best: lesson.treino ? bestScore(lesson.treino) : null,
    meta: lesson.meta,
    treinoNome: lesson.treino ? getDrill(lesson.treino)?.nome || lesson.treino : 'o treino',
    quizBest: st.quizBest ?? null,
  });
}
