// Renderizador Markdown mínimo para as aulas (sem dependências). Módulo puro, testado.
// Suporta: front-matter simples, #/##/###, parágrafos, listas (- e 1.), checklist (- [ ]),
// citações (>), **negrito**, *itálico*, `código`, [links](url) e diretivas [[tour]] e [[treino:id]].

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function parseFrontMatter(src) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(src);
  if (!m) return { meta: {}, body: src };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: src.slice(m[0].length) };
}

function inline(s) {
  let out = escapeHtml(s);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|#[^)\s]*)\)/g, (_, t, u) => {
    const ext = u.startsWith('http');
    return `<a href="${u}"${ext ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`;
  });
  return out;
}

export function renderMarkdown(src) {
  const { meta, body } = parseFrontMatter(src);
  const lines = body.split(/\r?\n/);
  const html = [];
  const checklist = [];
  let para = [];
  let list = null; // { type: 'ul'|'ol', items: [] }
  let quote = [];

  const flushPara = () => {
    if (para.length) html.push(`<p>${inline(para.join(' '))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) html.push(`<${list.type}${list.check ? ' class="checklist"' : ''}>${list.items.join('')}</${list.type}>`);
    list = null;
  };
  const flushQuote = () => {
    if (quote.length) html.push(`<blockquote>${inline(quote.join(' '))}</blockquote>`);
    quote = [];
  };
  const flushAll = () => {
    flushPara();
    flushList();
    flushQuote();
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushAll();
      continue;
    }
    let m;
    if ((m = /^\[\[(tour|treino:[\w-]+|calibrar|roda)\]\]$/.exec(line.trim()))) {
      flushAll();
      const [kind, arg] = m[1].split(':');
      html.push(`<div class="directive" data-kind="${kind}"${arg ? ` data-arg="${escapeHtml(arg)}"` : ''}></div>`);
      continue;
    }
    if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) {
      flushAll();
      const level = m[1].length;
      html.push(`<h${level + 1}>${inline(m[2])}</h${level + 1}>`);
      continue;
    }
    if ((m = /^>\s?(.*)$/.exec(line))) {
      flushPara();
      flushList();
      quote.push(m[1]);
      continue;
    }
    if ((m = /^\s*-\s+\[( |x)\]\s+(.*)$/i.exec(line))) {
      flushPara();
      flushQuote();
      if (!list || list.type !== 'ul' || !list.check) {
        flushList();
        list = { type: 'ul', items: [], check: true };
      }
      const idx = checklist.length;
      checklist.push(m[2]);
      list.items.push(`<li><label><input type="checkbox" data-check="${idx}"> <span>${inline(m[2])}</span></label></li>`);
      continue;
    }
    if ((m = /^\s*-\s+(.*)$/.exec(line))) {
      flushPara();
      flushQuote();
      if (!list || list.type !== 'ul' || list.check) {
        flushList();
        list = { type: 'ul', items: [] };
      }
      list.items.push(`<li>${inline(m[1])}</li>`);
      continue;
    }
    if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
      flushPara();
      flushQuote();
      if (!list || list.type !== 'ol') {
        flushList();
        list = { type: 'ol', items: [] };
      }
      list.items.push(`<li>${inline(m[1])}</li>`);
      continue;
    }
    if (list && /^\s{2,}\S/.test(raw)) {
      // continuação do item anterior
      const last = list.items.pop();
      list.items.push(last.replace(/<\/li>$/, ` ${inline(line.trim())}</li>`));
      continue;
    }
    flushList();
    flushQuote();
    para.push(line.trim());
  }
  flushAll();
  return { meta, html: html.join('\n'), checklist };
}
