# FLX2 Trainer

- A especificação completa está em `SPEC.md`. Leia antes de qualquer tarefa e siga a seção "Como trabalhar".
- O estado atual do projeto (o que já existe, o que falta, desvios do spec e limitações) está em `ESTADO.md`. Leia também, e atualize-o ao fim de cada bloco.
- O manual e a lista MIDI da FLX2 estão em `referencias/` (fora do git). Use-os em vez de inventar valores. Se não estiverem lá, peça.
- O site roda no GitHub Pages em `/flx2-trainer/`: use sempre caminhos relativos (`./src/...`), inclusive no service worker e no manifest.
- Ao fim de cada bloco: rode `node --test`, `node tools/smoke.mjs` e `node tools/perfect-dj.mjs`, faça commit e push e atualize `TESTES-MANUAIS.md` e `ESTADO.md`.
- Treino novo também ganha um roteiro em `tools/perfect-dj-scenarios.mjs`.
- Aula nova ganha um quiz em `content/quizzes/<id>.json`. Cada atualização ganha uma seção em `content/novidades.md`.

## Convenções

- HTML, CSS e JavaScript puros (ES modules), sem framework e sem etapa de build. Zero dependências.
- Interface e conteúdo em português do Brasil. Termos de DJ em inglês são explicados na primeira vez.
- Treinos e UI escutam só os eventos internos (`src/events.js`), nunca bytes MIDI. As duas fontes de entrada (FLX2 via MIDI e FLX2 virtual/teclado) geram os mesmos eventos.
- Lógica pura (pontuação, normalizador MIDI, gerador de faixas, Markdown, Camelot) fica sem DOM e tem teste em `tests/`.
- Treino novo = arquivo em `src/drills/` + uma linha em `src/drills/registry.js`. Aula nova = arquivo em `content/lessons/` + uma linha em `src/lessons/index.js`.
- Nunca invente controle, atalho ou mensagem MIDI. O que não der para confirmar, marque no código e no conteúdo (`> ⚠ verificar no manual`).

## Como testar

- Testes automáticos: `node --test`.
- Smoke test e "DJ perfeito" no Chrome headless: `node tools/smoke.mjs` e `node tools/perfect-dj.mjs` (Playwright instalado fora do projeto; ver README).
- Rodar local: `python -m http.server 8000` e abrir `http://localhost:8000` no Chrome ou Edge (localhost conta como contexto seguro para o Web MIDI; o service worker não é registrado em localhost).
- No console do navegador, `window.__flx2` expõe `engine`, `bus`, `virtual` e `getMode` para depuração.
- Sem acesso à FLX2 real: use a FLX2 virtual (mouse/teclado) ou simule o Web MIDI sobrescrevendo `navigator.requestMIDIAccess` (veja o roteiro em `ESTADO.md`).
