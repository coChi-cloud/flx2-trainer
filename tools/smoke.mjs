// Smoke test (script de desenvolvimento, fora do CI): abre todas as rotas, aulas e treinos
// num Chrome headless, cada um numa página recém-carregada, e falha se houver erro de JS
// ou tela vazia. Uso: node tools/smoke.mjs
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { serve, launchBrowser } from './serve.mjs';
import { CURRICULUM } from '../src/lessons/index.js';
import { DRILLS } from '../src/drills/registry.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { server, url } = await serve(root);
const browser = await launchBrowser();

const STATIC_ROUTES = ['', 'aulas', 'treinos', 'livre', 'progresso', 'controladora', 'config', 'biblioteca', 'planejador', 'coach', 'pratica', 'glossario', 'novidades', 'niveis', 'niveis/1', 'niveis/4/01', 'niveis/5/set'];
const routes = [
  ...STATIC_ROUTES.map((r) => ({ route: r, kind: 'tela' })),
  ...CURRICULUM.filter((l) => l.file).map((l) => ({ route: `aulas/${l.id}`, kind: 'aula' })),
  ...DRILLS.map((d) => ({ route: `treinos/${d.id}`, kind: 'treino' })),
];

const failures = [];
for (const r of routes) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(`erro JS: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push(`console: ${m.text()}`));
  await page.goto(url + '#/' + r.route);
  await page.waitForTimeout(r.kind === 'treino' ? 900 : 600);
  const info = await page.evaluate(() => {
    const v = document.getElementById('view');
    return {
      text: (v?.innerText || '').trim().length,
      buttons: v ? v.querySelectorAll('button, a.btn, select').length : 0,
      notFound: /Página não encontrada/.test(v?.innerText || ''),
      junk: /(^|\s)(null|undefined|NaN|\[object Object\])(\s|$)/m.test(v?.innerText || ''),
      start: [...(v?.querySelectorAll('button') || [])].some((b) => /Começar|Iniciar|Responder|Gerar|Carregar|Importar|Conectar/i.test(b.textContent)),
    };
  });
  const problems = [...errs];
  if (info.notFound) problems.push('rota não existe');
  else if (info.text < 40) problems.push(`tela quase vazia (${info.text} caracteres)`);
  if (info.junk) problems.push('texto "null/undefined/NaN" na tela');
  if (r.kind === 'treino' && !info.start) problems.push('treino sem botão para começar');
  if (r.kind !== 'tela' && info.buttons === 0) problems.push('sem nenhum controle na tela');
  // rotas opcionais que ainda não existem não são falha
  const optional = r.kind === 'tela' && info.notFound && !['', 'aulas', 'treinos', 'livre', 'progresso', 'controladora', 'config'].includes(r.route);
  if (problems.length && !optional) failures.push({ route: r.route, problems });
  console.log(`${problems.length && !optional ? '✗' : optional ? '–' : '✓'} #/${r.route}${optional ? ' (ainda não existe)' : ''}${problems.length && !optional ? ' → ' + problems.join('; ') : ''}`);
  await ctx.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error(`\n${failures.length} problema(s).`);
  process.exit(1);
}
console.log(`\nSmoke test ok: ${routes.length} rotas.`);
