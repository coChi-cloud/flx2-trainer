// Lista de treinos e página de execução de um treino.
import { h } from '../ui/dom.js';
import { DRILLS, getDrill } from '../drills/registry.js';
import { getHistory } from '../storage.js';

// Treinos que ainda não existem: some da lista quando o id aparece no registro
const PLANNED = [
  ['Transição por técnica', 6],
  ['Hot cue no tempo', 7],
  ['Loop no tempo', 7],
  ['Combina ou briga?', 8],
  ['Camelot rápido', 8],
  ['Monte a ordem', 9],
];

function best(id, mode) {
  const hs = getHistory(id).filter((r) => !mode || r.mode === mode);
  return hs.length ? Math.max(...hs.map((r) => r.score)) : null;
}

export async function render(root, [id], app) {
  app.placeVirtual(null);
  if (!id) {
    root.append(
      h('h1', {}, 'Treinos'),
      h('p', { class: 'muted' }, 'Todos funcionam com a FLX2 conectada ou no modo simulado. As notas de cada modo ficam separadas.'),
      h('a', { class: 'card link', href: '#/niveis' }, h('h3', {}, 'Com as suas músicas: Níveis'), h('p', { class: 'muted' }, 'As duplas da sua pasta, nível por nível (mesmo BPM, acertar o BPM, trocar o grave, entrada sem batida, set completo). Beatmatch de ouvido, Segura a deriva e Volume igual também aceitam as suas músicas.')),
      h(
        'div',
        { class: 'grid' },
        DRILLS.map((d) => {
          const bc = best(d.id, 'controladora');
          const bs = best(d.id, 'simulado');
          return h(
            'a',
            { class: 'card link', href: `#/treinos/${d.id}` },
            h('h3', {}, d.nome),
            h('p', { class: 'muted' }, d.descricao),
            h('span', { class: 'tag' }, `Módulo ${d.modulo}`),
            h('span', { class: 'tag ok' }, `Controladora: ${bc ?? '—'}`),
            h('span', { class: 'tag' }, `Simulado: ${bs ?? '—'}`),
          );
        }),
      ),
      ...(() => {
        const left = PLANNED.filter(([n]) => !DRILLS.some((d) => d.nome === n));
        return left.length ? [h('h2', {}, 'Chegando nos próximos blocos'), h('p', { class: 'muted' }, left.map(([n, m]) => `${n} (módulo ${m})`).join(' · '))] : [];
      })(),
    );
    return;
  }
  const meta = getDrill(id);
  if (!meta) {
    root.append(h('h1', {}, 'Treino não encontrado'), h('a', { href: '#/treinos' }, '← Treinos'));
    return;
  }
  root.append(h('a', { href: '#/treinos', class: 'muted small' }, '← Treinos'), h('div', { class: 'drill-head' }, h('h1', {}, meta.nome), h('span', { class: 'tag' }, `Módulo ${meta.modulo}`)));
  const box = h('div');
  root.append(box);
  app.practiceActive = true;
  const mod = await meta.load();
  const cleanup = mod.mount(box, { app });
  return () => {
    app.practiceActive = false;
    cleanup?.();
  };
}
