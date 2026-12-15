// Servidor estático mínimo para os scripts de teste (sem dependências).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.csv': 'text/csv; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

export function serve(root, port = 0) {
  const server = http.createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = normalize(join(root, p));
    if (!file.startsWith(normalize(root))) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404).end('404');
    }
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ server, url: `http://localhost:${server.address().port}/` })));
}

// Carrega o Playwright sem colocá-lo como dependência do projeto.
// Use PLAYWRIGHT_MODULE para apontar o módulo e CHROME_PATH para usar um Chrome já instalado.
export async function launchBrowser() {
  const mod = await import(process.env.PLAYWRIGHT_MODULE || 'playwright').catch(() => null);
  if (!mod) {
    console.error('Playwright não encontrado. Instale fora do projeto (ex.: npm i -g playwright && npx playwright install chromium) ou defina PLAYWRIGHT_MODULE.');
    process.exit(2);
  }
  const chromium = mod.chromium || mod.default?.chromium;
  return chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
}
