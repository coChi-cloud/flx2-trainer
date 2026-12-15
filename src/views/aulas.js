// Aulas: lista do currículo e página da aula (Markdown com checklist e diretivas).
import { h, clear, toast } from '../ui/dom.js';
import { CURRICULUM, getLesson } from '../lessons/index.js';
import { renderMarkdown } from '../lessons/markdown.js';
import { getLessonState, setLessonCheck, save } from '../storage.js';
import { createTour } from '../ui/tour.js';
import { DRILLS } from '../drills/registry.js';
import { lessonStatus as computeStatus, bestScore } from '../lessons/status.js';
import { quizCard } from '../ui/quiz.js';
import { camelotWheel } from '../ui/camelot-wheel.js';

function lessonStatus(l) {
  if (!l.file) return h('span', { class: 'tag' }, 'em breve');
  const ms = computeStatus(l);
  const tags = [ms.done ? h('span', { class: 'tag ok' }, 'concluída') : h('span', { class: 'tag warn' }, ms.started ? 'em andamento' : 'não começou')];
  if (ms.quizBest !== null) tags.push(h('span', { class: 'tag' }, `quiz ${ms.quizBest}%`));
  return tags;
}

export async function render(root, [id], app) {
  if (!id) {
    root.append(
      h('h1', {}, 'Aulas'),
      h('p', { class: 'muted' }, 'Cada aula traz o conceito em palavras simples, onde fica na FLX2, passo a passo, exercício, erros comuns e um checklist. Nada fica bloqueado: a meta é uma recomendação.'),
      h(
        'div',
        { class: 'grid' },
        CURRICULUM.map((l) =>
          l.file
            ? h('a', { class: 'card link', href: `#/aulas/${l.id}` }, h('h3', {}, `${l.n}. ${l.titulo}`), lessonStatus(l))
            : h('div', { class: 'card', style: { opacity: 0.6 } }, h('h3', {}, `${l.n}. ${l.titulo}`), lessonStatus(l)),
        ),
      ),
    );
    app.placeVirtual(null);
    return;
  }

  const lesson = getLesson(id);
  if (!lesson?.file) {
    root.append(h('h1', {}, 'Aula ainda não disponível'), h('p', {}, 'Esta aula chega num dos próximos blocos.'), h('a', { href: '#/aulas' }, '← Voltar às aulas'));
    return;
  }
  app.placeVirtual(null, { collapsed: true });
  const res = await fetch(`./${lesson.file}`);
  const md = await res.text();
  const { meta, html, checklist } = renderMarkdown(md);
  const art = h('article', { class: 'lesson', html });
  root.append(h('a', { href: '#/aulas', class: 'muted small' }, '← Aulas'), h('h1', {}, meta.titulo || lesson.titulo), art);

  const cleanups = [];
  const st = getLessonState(lesson.id);

  // diretivas
  for (const d of art.querySelectorAll('.directive')) {
    const kind = d.dataset.kind;
    if (kind === 'tour') cleanups.push(createTour(d));
    if (kind === 'treino') {
      const drill = DRILLS.find((x) => x.id === d.dataset.arg);
      const best = bestScore(d.dataset.arg);
      d.append(
        h(
          'div',
          { class: 'card' },
          h('h3', {}, `Treino: ${drill?.nome || d.dataset.arg}`),
          h('p', { class: 'muted' }, drill?.descricao || ''),
          h('p', {}, best === null ? 'Você ainda não fez este treino.' : `Sua melhor nota: ${best}.`, lesson.meta ? ` Meta da aula: ${lesson.meta}.` : ''),
          h('a', { class: 'btn primary', href: `#/treinos/${d.dataset.arg}` }, 'Abrir o treino'),
        ),
      );
    }
    if (kind === 'roda') {
      const info = h('p', { class: 'muted small' }, 'Clique num código para ver com quais ele combina (em verde).');
      d.append(h('div', { class: 'card' }, camelotWheel({ selected: '8A' }).el, info));
    }
    if (kind === 'calibrar') {
      d.append(h('a', { class: 'btn', href: '#/config' }, 'Fazer a calibração de latência'));
    }
  }

  // checklist e regra de módulo concluído (checklist + meta do treino; nada fica bloqueado)
  st.checklistTotal = checklist.length;
  save();
  const statusLine = h('div', { class: 'card module-status' });
  const updateDone = () => {
    const ms = computeStatus(lesson);
    const wasDone = st.done;
    st.done = ms.done;
    save();
    if (st.done && !wasDone) toast('Módulo concluído! 🎉', 'info');
    clear(statusLine).append(
      ms.done
        ? h('p', {}, '✓ Módulo concluído: checklist marcado e meta do treino atingida.')
        : h('p', {}, 'Para concluir o módulo: ', ms.missing.join(' e '), '.'),
      h('p', { class: 'muted small' }, 'A meta é uma recomendação: você pode seguir para a próxima aula quando quiser.'),
    );
  };
  for (const cb of art.querySelectorAll('input[data-check]')) {
    const i = Number(cb.dataset.check);
    cb.checked = !!st.checklist[i];
    cb.addEventListener('change', () => {
      setLessonCheck(lesson.id, i, cb.checked);
      updateDone();
    });
  }
  updateDone();

  // quiz da aula
  const quizBox = h('div');
  try {
    const qr = await fetch(`./content/quizzes/${lesson.id}.json`);
    if (qr.ok) {
      const quiz = await qr.json();
      quizBox.append(
        quizCard(quiz, {
          best: st.quizBest ?? null,
          onScore: (sc) => {
            st.quizBest = Math.max(st.quizBest ?? 0, sc);
            save();
          },
        }),
      );
    }
  } catch {
    /* sem quiz */
  }
  root.append(quizBox);

  const idx = CURRICULUM.findIndex((l) => l.id === lesson.id);
  const prev = CURRICULUM.slice(0, idx).reverse().find((l) => l.file);
  const next = CURRICULUM.slice(idx + 1).find((l) => l.file);
  root.append(
    statusLine,
    h(
      'div',
      { class: 'lesson-nav' },
      prev ? h('a', { class: 'btn ghost', href: `#/aulas/${prev.id}` }, `← ${prev.n}. ${prev.titulo}`) : h('span'),
      next ? h('a', { class: 'btn', href: `#/aulas/${next.id}` }, `${next.n}. ${next.titulo} →`) : h('span'),
    ),
  );
  return () => cleanups.forEach((f) => f());
}

