# FLX2 Trainer

Aplicação web para aprender a discotecar na **AlphaTheta (Pioneer DJ) DDJ-FLX2**: aulas curtas, treinos com nota e um modo livre. Funciona com a controladora conectada (Chrome ou Edge no computador) ou sem ela, com a FLX2 virtual na tela (mouse, toque ou teclado).

Projeto pessoal e não oficial. DDJ-FLX2 e rekordbox são marcas da AlphaTheta.

## O que já tem

- **Controladora**: conexão Web MIDI com o mapa conferido na lista oficial da AlphaTheta, FLX2 virtual desenhada a partir do manual, LEDs pelo MIDI-OUT, monitor MIDI, assistente de mapeamento e ajuste do layout.
- **Modos**: com controladora e simulado, com troca automática ao plugar e desplugar.
- **Aulas 1 a 11**, cada uma com checklist, quiz e regra de módulo concluído (checklist + meta do treino, sem bloquear nada).
- **16 treinos**: Onde fica?, Grade certa, Conte a frase, Ache a seção, Beatmatch de ouvido, Segura a deriva, Troca de graves, Volume igual, Transição guiada, Transição por técnica, Hot cue no tempo, Loop no tempo, Combina ou briga?, Camelot rápido e Monte a ordem.
- **Modo livre**: faixas geradas ou suas, nota por transição (sincronia, graves, volume, frase, harmonia e silêncio, com pesos em JSON), relatório com linha do tempo, gravação com os erros clicáveis, pista virtual, desafios e ranking com e sem SYNC.
- **Biblioteca**: suas músicas por arrastar e soltar, BPM e grade corrigíveis, tudo só no navegador.
- **Set**: planejador com CSV e XML do rekordbox, curva de energia e sugestão de ordem.
- **Coach**: escuta a FLX2 enquanto você toca no rekordbox e avisa de riscos no mixer.
- **Hoje**: prática do dia montada pelo seu progresso. Mais glossário, novidades e backup em JSON.
- **Deploy**: GitHub Pages automático a cada push, com atualização automática do app aberto.

Detalhes, desvios do spec e limitações: [`ESTADO.md`](ESTADO.md). Especificação completa: [`SPEC.md`](SPEC.md).

## Rodar no computador

Precisa só do Python (ou de qualquer servidor estático):

```bash
python -m http.server 8000
```

Abra `http://localhost:8000` no **Chrome** ou no **Edge**. O Safari não tem Web MIDI: lá só o modo simulado funciona.

Testes automáticos (Node 18 ou mais novo, sem instalar nada):

```bash
node --test
```

Testes no navegador (scripts de desenvolvimento, fora do CI). Precisam do Playwright instalado **fora** do projeto (o projeto continua sem dependências):

```bash
npm i -g playwright && npx playwright install chromium   # uma vez
node tools/smoke.mjs        # abre todas as telas, aulas e treinos; falha com erro de JS ou tela vazia
node tools/perfect-dj.mjs   # um "DJ perfeito" roda cada treino até o fim e precisa tirar nota alta
```

Variáveis opcionais: `PLAYWRIGHT_MODULE` (caminho do módulo do Playwright) e `CHROME_PATH` (usar um Chrome já instalado).

## Publicar no GitHub Pages

1. O repositório precisa ser **público** (no plano gratuito do GitHub, o Pages só publica repositórios públicos).
2. Em **Settings → Pages → Build and deployment → Source**, escolha **GitHub Actions** (uma vez só).
3. Cada push na `main` roda os testes e publica. Se um teste falhar, nada é publicado.
4. O app fica em `https://SEU_USUARIO.github.io/flx2-trainer/`.

O workflow troca `__VERSION__` em `sw.js` e `version.json` pela data e pelo hash do commit. Com isso, cada deploy gera um service worker novo, e o app aberto mostra **"Nova versão disponível — atualizar"**.

## Primeira vez com a FLX2

1. Conecte a FLX2 na USB e abra o app no Chrome ou no Edge.
2. Clique em **Conectar a FLX2** e permita o acesso MIDI.
3. Vá em **Controladora → Assistente de mapeamento** e siga os passos (cerca de 5 minutos). Ele confere cada controle e corrige o mapa, que fica salvo no navegador.
4. Em **Ajustes**, faça a **calibração de latência**.
5. No Windows: se a porta aparecer ocupada, feche o rekordbox.

## Estrutura

```
index.html, styles/, icons/, manifest.webmanifest, sw.js, version.json
src/
  app.js            roteamento, modos, dock da FLX2 virtual, atualização
  events.js         eventos internos e estado dos controles
  input.js          junta MIDI + FLX2 virtual, decide o modo, log do monitor
  controls.js       catálogo dos controles (nome, função, posição)
  storage.js        progresso, histórico, ajustes (localStorage)
  midi/             conexão Web MIDI, mapa JSON, normalizador, MIDI Learn
  ui/               FLX2 virtual (SVG), teclado, tour, utilitários
  audio/            motor (2 decks), gerador de faixas, roteamento, timing
  scoring/          pontuação (pura, testada) e roda Camelot
  drills/           treinos (um arquivo cada) + registry.js
  lessons/          currículo e renderizador Markdown
  views/            telas (início, Hoje, aulas, treinos, modo livre, Biblioteca, Set, Coach, progresso, controladora, ajustes, glossário, novidades)
  library/          faixas próprias (IndexedDB), importação de CSV e XML do rekordbox
content/lessons/    aulas em Markdown
content/quizzes/    um quiz (JSON) por aula
content/glossario.json, content/novidades.md
tests/              testes (node --test)
tools/              smoke test e "DJ perfeito" (Playwright, só para desenvolvimento)
```

## Adicionar uma aula

1. Crie `content/lessons/NN-nome.md` com front-matter (`titulo:`) e as seções do formato padrão (objetivo, conceito, onde fica, passo a passo, exercício, erros comuns, checklist com `- [ ]`).
2. Diretivas disponíveis: `[[tour]]`, `[[treino:id-do-treino]]` e `[[calibrar]]`.
3. Em `src/lessons/index.js`, preencha `file`, `treino` e `meta` da aula.

## Adicionar um treino

1. Crie `src/drills/meu-treino.js` exportando `mount(container, ctx)`, que devolve uma função de limpeza. Escute os controles com `bus.on('control', ...)` e salve o resultado com `addResult({ drill, drillName, score, mode, details })`.
2. Acrescente uma linha em `src/drills/registry.js`.
3. Lógica de pontuação nova vai para `src/scoring/` com teste em `tests/`.
