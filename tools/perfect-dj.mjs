// "DJ perfeito" simulado (script de desenvolvimento, fora do CI): roda cada treino do começo ao fim
// no Chrome headless, fazendo tudo no tempo certo pela FLX2 virtual, e exige nota alta.
// Uso: node tools/perfect-dj.mjs            (todos)
//      node tools/perfect-dj.mjs beatmatch  (só alguns, pelo id)
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { serve, launchBrowser } from './serve.mjs';
import { SCENARIOS } from './perfect-dj-scenarios.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv.slice(2);
const { server, url } = await serve(root);
const browser = await launchBrowser();
const MIN = 90;
const failures = [];

for (const [id, sc] of Object.entries(SCENARIOS)) {
  if (only.length && !only.includes(id)) continue;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(process.env.STACK ? e.stack : e.message));
  page.on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push(m.text()));
  const t0 = Date.now();
  let score = null;
  let note = '';
  try {
    await page.goto(url + '#/' + (sc.route || `treinos/${id}`));
    await page.waitForTimeout(500);
    score = await sc.run(page);
  } catch (e) {
    note = e.message.split('\n')[0];
  }
  const min = sc.min ?? MIN;
  const ok = score !== null && score >= min && !errs.length;
  if (!ok) failures.push(id);
  console.log(`${ok ? '✓' : '✗'} ${id}: nota ${score ?? '—'} (mínimo ${min}) em ${Math.round((Date.now() - t0) / 1000)} s${note ? ` · ${note}` : ''}${errs.length ? ` · erros: ${errs.join(' | ')}` : ''}`);
  await ctx.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error(`\nFalharam: ${failures.join(', ')}`);
  process.exit(1);
}
console.log('\nDJ perfeito ok.');
