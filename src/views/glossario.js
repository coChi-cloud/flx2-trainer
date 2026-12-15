// Glossário dos termos de DJ, com busca.
import { h, clear } from '../ui/dom.js';

export async function render(root, _p, app) {
  app.placeVirtual(null, { collapsed: true });
  const list = h('dl', { class: 'glossario' });
  const search = h('input', { type: 'search', placeholder: 'Procurar um termo…', 'aria-label': 'Procurar no glossário', style: { width: '100%', maxWidth: '420px' } });
  root.append(h('h1', {}, 'Glossário'), h('p', { class: 'muted' }, 'Os termos de DJ que aparecem nas aulas, explicados em palavras simples.'), search, list);
  let items = [];
  try {
    items = await (await fetch('./content/glossario.json')).json();
  } catch {
    list.append(h('p', {}, 'Não deu para carregar o glossário.'));
    return;
  }
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const draw = () => {
    const q = norm(search.value.trim());
    const shown = items.filter((i) => !q || norm(i.termo).includes(q) || norm(i.def).includes(q));
    clear(list).append(shown.length ? shown.flatMap((i) => [h('dt', {}, i.termo), h('dd', {}, i.def)]) : h('p', { class: 'muted' }, 'Nenhum termo encontrado.'));
  };
  search.addEventListener('input', draw);
  draw();
}
