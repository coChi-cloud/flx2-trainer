// Aulas: lista do currículo e página da aula (Markdown com checklist e diretivas).
import { h, clear, toast } from '../ui/dom.js';
import { CURRICULUM, getLesson } from '../lessons/index.js';
import { renderMarkdown } from '../lessons/markdown.js';
import { getLessonState, setLessonCheck, getHistory, save } from '../storage.js';
import { createTour } from '../ui/tour.js';
import { DRILLS } from '../drills/registry.js';

function bestScore(drillId) {
  const hs = getHistory(drillId);
  return hs.length ? Math.max(...hs.map((r) => r.score)) : null;
}

function lessonStatus(l) {
  const st = getLessonState(l.id);
  if (st.done) return h('span', { class: 'tag ok' }, 'concluída');
  if (!l.file) return h('span', { class: 'tag' }, 'em breve');
  return h('span', { class: 'tag warn' }, 'em andamento');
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
    if (kind === 'calibrar') {
      d.append(h('a', { class: 'btn', href: '#/config' }, 'Fazer a calibração de latência'));
    }
  }

  // checklist
  const statusLine = h('p', { class: 'muted' });
  const updateDone = () => {
    const allChecked = checklist.length > 0 && checklist.every((_, i) => st.checklist[i]);
    const best = lesson.treino ? bestScore(lesson.treino) : null;
    const metaOk = !lesson.meta || (best !== null && best >= lesson.meta);
    const wasDone = st.done;
    st.done = allChecked && metaOk;
    save();
    if (st.done && !wasDone) toast('Aula concluída! 🎉', 'info');
    statusLine.textContent = st.done
      ? '✓ Aula concluída.'
      : `Para concluir: marque todo o checklist${lesson.meta ? ` e tire pelo menos ${lesson.meta} no treino` : ''}.${best !== null && lesson.meta ? ` Sua melhor nota: ${best}.` : ''}`;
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

