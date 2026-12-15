// Quiz da aula na tela: todas as perguntas de uma vez, correção com explicação.
import { h, clear, scoreClass } from './dom.js';
import { scoreQuiz, shuffleOptions } from '../lessons/quiz.js';

export function quizCard(quiz, { best = null, onScore } = {}) {
  const box = h('div', { class: 'card quiz' });
  let perguntas;
  let respostas;
  let corrigido = false;

  function render() {
    perguntas = shuffleOptions(quiz.perguntas);
    respostas = perguntas.map(() => null);
    corrigido = false;
    draw();
  }

  function draw() {
    const result = corrigido ? scoreQuiz(perguntas, respostas) : null;
    clear(box).append(
      h('h2', {}, 'Quiz da aula'),
      h('p', { class: 'muted' }, `${perguntas.length} perguntas. ${best !== null ? `Sua melhor nota: ${best}%.` : 'Responda tudo e clique em Corrigir.'}`),
      perguntas.map((p, i) =>
        h(
          'fieldset',
          { class: `q ${corrigido ? (result.per[i] ? 'q-ok' : 'q-err') : ''}` },
          h('legend', {}, `${i + 1}. ${p.p}`),
          p.ordem.map((orig) =>
            h(
              'label',
              { class: `opt ${corrigido && orig === p.certa ? 'opt-certa' : ''}` },
              h('input', {
                type: 'radio',
                name: `q${i}`,
                value: orig,
                checked: respostas[i] === orig,
                disabled: corrigido,
                onchange: () => {
                  respostas[i] = orig;
                  draw();
                },
              }),
              ` ${p.opcoes[orig]}`,
            ),
          ),
          corrigido ? h('p', { class: 'small' }, result.per[i] ? '✓ ' : '✗ ', p.explica) : null,
        ),
      ),
      corrigido
        ? h(
            'div',
            { class: 'row', style: { alignItems: 'center' } },
            h('div', { class: `bigstat ${scoreClass(result.score)}` }, `${result.score}%`),
            h('span', {}, `${result.correct} de ${result.total} certas.`),
            h('button', { onclick: render }, 'Refazer'),
          )
        : h('button', { class: 'primary', disabled: respostas.some((r) => r === null), onclick: corrigir }, 'Corrigir'),
    );
  }

  function corrigir() {
    corrigido = true;
    const r = scoreQuiz(perguntas, respostas);
    best = best === null ? r.score : Math.max(best, r.score);
    onScore?.(r.score);
    draw();
  }

  render();
  return box;
}
