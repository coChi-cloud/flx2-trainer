import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, escapeHtml } from '../src/lessons/markdown.js';

test('front-matter, títulos, listas e checklist', () => {
  const md = `---\ntitulo: Teste\n---\n\n## Seção\n\nTexto com **negrito** e *itálico* e \`código\`.\n\n- item a\n- item b\n\n1. um\n2. dois\n\n- [ ] primeiro\n- [ ] segundo\n`;
  const r = renderMarkdown(md);
  assert.equal(r.meta.titulo, 'Teste');
  assert.match(r.html, /<h3>Seção<\/h3>/);
  assert.match(r.html, /<strong>negrito<\/strong>/);
  assert.match(r.html, /<em>itálico<\/em>/);
  assert.match(r.html, /<code>código<\/code>/);
  assert.match(r.html, /<ul><li>item a<\/li><li>item b<\/li><\/ul>/);
  assert.match(r.html, /<ol><li>um<\/li><li>dois<\/li><\/ol>/);
  assert.deepEqual(r.checklist, ['primeiro', 'segundo']);
  assert.match(r.html, /data-check="1"/);
});

test('diretivas e citação', () => {
  const r = renderMarkdown('[[tour]]\n\n> ⚠ verificar\n\n[[treino:onde-fica]]');
  assert.match(r.html, /data-kind="tour"/);
  assert.match(r.html, /data-kind="treino" data-arg="onde-fica"/);
  assert.match(r.html, /<blockquote>⚠ verificar<\/blockquote>/);
});

test('HTML é escapado', () => {
  const r = renderMarkdown('<script>alert(1)</script>');
  assert.ok(!r.html.includes('<script>'));
  assert.equal(escapeHtml('<a>'), '&lt;a&gt;');
});

test('links externos abrem em nova aba', () => {
  const r = renderMarkdown('[site](https://rekordbox.com)');
  assert.match(r.html, /<a href="https:\/\/rekordbox.com" target="_blank" rel="noopener">site<\/a>/);
});
