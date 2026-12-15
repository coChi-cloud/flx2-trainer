// Novidades: o que mudou em cada atualização (content/novidades.md).
import { h } from '../ui/dom.js';
import { renderMarkdown } from '../lessons/markdown.js';
import { load, save } from '../storage.js';

export async function latestNewsId() {
  try {
    const md = await (await fetch('./content/novidades.md', { cache: 'no-store' })).text();
    return /^##\s+(.+)$/m.exec(md)?.[1] || '';
  } catch {
    return '';
  }
}

export async function render(root, _p, app) {
  app.placeVirtual(null, { collapsed: true });
  const md = await (await fetch('./content/novidades.md', { cache: 'no-store' })).text();
  const { html } = renderMarkdown(md);
  root.append(h('h1', {}, 'Novidades'), h('article', { class: 'lesson', html }));
  load().lastNews = /^##\s+(.+)$/m.exec(md)?.[1] || '';
  save();
  document.querySelector('.news-dot')?.remove();
}
