import { h } from '../ui/dom.js';
import { getHistory } from '../storage.js';
import { lessonStatus } from '../lessons/status.js';
import { LESSONS } from '../lessons/index.js';
import { getMode } from '../input.js';
import { DRILLS } from '../drills/registry.js';

export function render(root, _p, app) {
  const done = LESSONS.filter((l) => lessonStatus(l).done).length;
  const last = getHistory().slice(-1)[0];
  root.append(
    h('h1', {}, 'Aprenda a mixar na sua DDJ-FLX2'),
    h(
      'p',
      { class: 'muted' },
      'Aulas curtas, treinos com nota e um modo livre para praticar. Funciona com a FLX2 conectada (Chrome ou Edge) ou sem ela, com a FLX2 virtual.',
    ),
    h(
      'a',
      { class: 'card link today', href: '#/pratica' },
      h('h3', {}, 'Prática do dia'),
      h('p', { class: 'muted' }, 'Uma rotina de 15 a 20 minutos montada pelo seu progresso.'),
    ),
    h(
      'div',
      { class: 'grid' },
      h(
        'a',
        { class: 'card link', href: '#/aulas' },
        h('h3', {}, '1. Aulas'),
        h('p', { class: 'muted' }, `${done} de ${LESSONS.length} aulas concluídas. Comece pelo tour da controladora.`),
      ),
      h('a', { class: 'card link', href: '#/treinos' }, h('h3', {}, '2. Treinos'), h('p', { class: 'muted' }, `${DRILLS.length} treinos: da posição dos controles até a transição completa.`)),
      h('a', { class: 'card link', href: '#/livre' }, h('h3', {}, '3. Modo livre'), h('p', { class: 'muted' }, 'Dois decks, faixas geradas ou suas, nota para cada transição, desafios e ranking.')),
      h('a', { class: 'card link', href: '#/niveis' }, h('h3', {}, '4. Níveis com as suas músicas'), h('p', { class: 'muted' }, 'O programa da sua pasta (Treino FLX2): duplas por nível, hot cues nos pads e nota em cada virada.')),
      h(
        'a',
        { class: 'card link', href: '#/controladora' },
        h('h3', {}, 'Controladora'),
        h(
          'p',
          { class: 'muted' },
          getMode() === 'controladora'
            ? 'FLX2 conectada. Rode o assistente de mapeamento na primeira vez.'
            : 'Conecte a FLX2 e rode o assistente de mapeamento na primeira vez.',
        ),
      ),
    ),
    last
      ? h('p', { class: 'muted small' }, `Último treino: ${last.drillName || last.drill} — nota ${last.score} (${last.mode === 'controladora' ? 'com controladora' : 'simulado'}).`)
      : null,
    h('h2', {}, 'Primeiros passos'),
    h(
      'ol',
      {},
      h('li', {}, 'Abra a ', h('a', { href: '#/aulas/01-setup-e-tour' }, 'Aula 1'), ' e faça o tour da FLX2.'),
      h('li', {}, 'Faça a ', h('a', { href: '#/config' }, 'calibração de latência'), ' (1 minuto) para os treinos medirem certo o seu tempo.'),
      h('li', {}, 'Com a FLX2 conectada, rode o ', h('a', { href: '#/controladora' }, 'assistente de mapeamento'), '.'),
      h('li', {}, 'Treine "Onde fica?" até acertar tudo sem olhar.'),
    ),
  );
  app.placeVirtual(null);
}
