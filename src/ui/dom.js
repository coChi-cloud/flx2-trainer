// Pequenos utilitários de DOM, sem framework.

// As telas montam listas com itens opcionais (cond ? el : null). Para nenhum "null" virar texto
// na tela, append/prepend ignoram null, undefined e false em todo o app (não há bibliotecas externas).
if (typeof Element !== 'undefined' && !Element.prototype.__flx2Safe) {
  for (const m of ['append', 'prepend']) {
    const orig = Element.prototype[m];
    Element.prototype[m] = function (...nodes) {
      return orig.apply(this, nodes.filter((n) => n !== null && n !== undefined && n !== false));
    };
  }
  Element.prototype.__flx2Safe = true;
}

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// Esvazia o elemento. Devolve { el, append } — o append ignora null/false (útil em condicionais).
export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return {
    el,
    append(...children) {
      el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
      return el;
    },
  };
}

let toastTimer = null;
export function toast(msg, kind = 'info', ms = 3500) {
  const box = document.getElementById('toast');
  if (!box) return;
  box.textContent = msg;
  box.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.className = 'toast'), ms);
}

export function openOverlay(content) {
  const ov = document.getElementById('overlay');
  clear(ov).append(content);
  ov.hidden = false;
}

export function closeOverlay() {
  const ov = document.getElementById('overlay');
  if (!ov) return;
  ov.hidden = true;
  clear(ov);
}

export function scoreClass(score) {
  return score >= 80 ? 'score-hi' : score >= 55 ? 'score-mid' : 'score-lo';
}

export function fmt(n, digits = 1) {
  return Number(n).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function downloadText(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.append(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 0);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copiado.');
  } catch {
    toast('Não foi possível copiar. Selecione o texto e copie manualmente.', 'warn');
  }
}
