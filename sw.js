// Service worker: funciona offline e se atualiza sozinho.
// O workflow de deploy troca __VERSION__ pela versão do commit, então cada deploy gera um SW novo.
//
// Estratégia: REDE PRIMEIRO para tudo (com o cache da versão só como reserva quando estiver offline).
// Antes era "cache primeiro" para os módulos, e isso podia misturar arquivos de duas versões
// (index.html novo + módulos velhos do cache), quebrando o app inteiro (tela vazia) após um deploy.
const VERSION = '__VERSION__';
const CACHE = `flx2-trainer-${VERSION}`;

self.addEventListener('install', (event) => {
  // assume na hora (não fica "esperando" um clique numa página que pode estar quebrada)
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE)
      // cache: 'reload' = busca no servidor, nunca a cópia guardada pelo navegador (que pode ser da versão anterior)
      .then((c) =>
        c.addAll(
          ['./', './index.html', './styles/main.css', './src/app.js', './manifest.webmanifest', './icons/icon.svg'].map(
            (u) => new Request(u, { cache: 'reload' }),
          ),
        ),
      )
      .catch(() => {}),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('flx2-trainer-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'GET_VERSION') event.ports[0]?.postMessage({ version: VERSION });
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches
          .open(CACHE)
          .then((c) => c.match(req))
          .then((r) => r || (req.mode === 'navigate' ? caches.open(CACHE).then((c) => c.match('./index.html')) : Response.error())),
      ),
  );
});
