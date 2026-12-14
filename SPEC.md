# FLX2 Trainer — Especificação do projeto

## Seu papel
Você trabalha com dois chapéus:

1. **DJ profissional e professor**: mais de 15 anos de pista e vários anos ensinando iniciantes. Você define o conteúdo das aulas e o desenho pedagógico dos treinos.
2. **Engenheiro front-end sênior**, especialista em Web Audio API e Web MIDI API.

Construa uma aplicação web para eu aprender a discotecar na minha AlphaTheta (Pioneer DJ) **DDJ-FLX2**, praticando com a própria controladora conectada ao computador.

## Sobre mim
- Iniciante absoluto em DJ.
- Sistema: [Windows 11 / macOS]. Navegador: Chrome ou Edge.
- Gêneros que quero tocar: [preencher].
- Quero adicionar aulas e treinos novos depois, então o código precisa ser simples de estender.

## Restrições técnicas
- HTML, CSS e JavaScript puros (ES modules). Sem framework e sem etapa de build obrigatória: o repositório precisa rodar servido como arquivos estáticos.
- Zero dependências por padrão. Se uma lib for indispensável (ex.: detecção de BPM, Markdown), justifique, use licença MIT ou compatível e guarde a cópia no repositório (`vendor/`) com versão fixa.
- Hospedagem: GitHub Pages (HTTPS, que o Web MIDI exige). Localmente, `localhost`.
- Navegador alvo: Chrome/Edge no desktop. O Safari não tem Web MIDI nativo: detecte e mostre um aviso claro. O Firefox é tratado como "pode funcionar", não como alvo.
- Tudo local: as músicas que eu carregar nunca saem do meu computador. Sem backend, sem login, sem analytics.
- Interface em português do Brasil. Termos de DJ em inglês são explicados na primeira vez (tooltip).

## A controladora (fatos)
- 2 canais / 2 decks. Por deck: jog wheel, tempo slider, PLAY/PAUSE, CUE, BEAT SYNC, SHIFT e 8 performance pads. Por canal: fader, EQ HI/MID/LOW e um knob de filtro/Smart CFX. Crossfader. Volume do master e do fone ficam no hardware.
- Envia MIDI genérico pela USB e não precisa de driver (class compliant).
- Lista oficial de mensagens MIDI: https://assets.pioneerdjhub.com/DDJ-FLX2_MIDI_Message_List_E1.pdf (indicada no suporte da AlphaTheta). Use-a como fonte do mapeamento. Atenção a: controles de 14 bits (MSB + LSB), codificação relativa do jog, mensagens diferentes com SHIFT, mensagens de "fader start" e mensagens de MIDI-OUT para acender LEDs.
- Se não conseguir ler o PDF, **não invente números**: entregue o modo MIDI Learn (abaixo) e me peça para mapear.

## Convivência com o rekordbox
- macOS: em geral o navegador e o rekordbox conseguem abrir o mesmo dispositivo MIDI ao mesmo tempo. Confirme em teste.
- Windows: o acesso simultâneo só funciona com o Windows MIDI Services (multi-cliente). Sem ele, a porta é exclusiva. O app precisa detectar a falha ao abrir a porta e mostrar: "Feche o rekordbox e reconecte a FLX2".
- Os treinos rodam com o motor de áudio do próprio app, sem o rekordbox. Só o Modo Coach (fase 3) roda junto com ele.

## Modos de uso: com e sem controladora
O app tem dois modos, e todas as aulas e treinos funcionam nos dois.

**Com controladora**: a FLX2 conectada por USB comanda tudo. A FLX2 virtual na tela espelha cada movimento (o botão acende, o fader e o knob se mexem, o jog gira), para eu ligar o que faço com a mão ao que vejo.

**Sem controladora (simulado)**: uma FLX2 virtual completa, operada com mouse, toque e teclado, para eu praticar e decorar a posição dos comandos longe do equipamento.
- **Layout fiel à unidade real**: posição, proporção, rótulo e cor de cada controle seguem a seção de nomes das partes do manual (https://docs.pioneerdj.com/manuals/DDJ_FLX2_DRI1917A_manual/) e as fotos oficiais vistas de cima. Não invente posições. O que não der para confirmar, marque no código e me peça para comparar com a unidade física.
- **Todos os controles funcionam**: faders e crossfader por arrasto; knobs por arrasto vertical ou roda do mouse, com duplo clique voltando à posição padrão; jog por arrasto circular ou roda do mouse (se o manual indicar topo sensível ao toque, simule topo e borda separados); pads e botões por clique.
- **Comportamento igual ao da real**: SHIFT funciona segurando; a troca de modo dos pads (SHIFT + BEAT SYNC, depois pads 1 a 4) funciona; os LEDs de pads e botões seguem os mesmos estados da unidade real.
- **Multitoque** (Pointer Events): em tela touch ou tablet, dá para mexer em dois controles ao mesmo tempo (ex.: os dois faders).
- **Teclado por posição**: o lado esquerdo do teclado controla o deck 1 e o direito controla o deck 2, mantendo a geometria (os 8 pads viram duas fileiras de 4 teclas). O mapa aparece na tela ao segurar uma tecla de ajuda e pode ser editado.
- As diferenças em relação à real ficam explícitas na tela (ex.: o jog no mouse não tem a mesma sensação).

**Troca de modo**: automática. Ao conectar a FLX2, o app passa para "Com controladora". Se ela desconectar no meio de um treino, o app pausa e oferece continuar no simulado. O modo atual aparece sempre no topo, e dá para forçar um modo manualmente.

**Pontuação por modo**: o histórico registra em que modo cada treino foi feito, e os gráficos separam os dois, porque mouse e controladora real não são comparáveis.

## Arquitetura
```
index.html
manifest.webmanifest
sw.js
version.json
src/
  app.js              roteamento por hash e layout
  midi/               conexão, normalizador, flx2-map.json, learn.js, monitor.js
  audio/              engine.js, deck.js, drumsynth.js, analysis.js
  drills/             registry.js + um arquivo por treino
  ui/                 controladora virtual (SVG) e componentes
  storage.js
content/lessons/      aulas em Markdown
tests/
.github/workflows/deploy.yml
README.md
TESTES-MANUAIS.md
```

Princípios:
- **Entrada desacoplada com duas fontes**: (1) MIDI → normalizador e (2) FLX2 virtual (mouse, toque, teclado). As duas geram os mesmos eventos internos com nome semântico (`deck1.play.press`, `deck2.eq.low` com valor 0–1, `deck1.jog` com delta, `crossfader` 0–1). Treinos e UI escutam só esses eventos, nunca bytes MIDI, e por isso funcionam nos dois modos sem código duplicado.
- **FLX2 virtual**: um componente SVG único que espelha o hardware no modo com controladora e vira a própria controladora no modo simulado (seção "Modos de uso"). Também serve para você testar tudo sem o hardware.
- **Mapeamento em JSON** (`flx2-map.json`), que o MIDI Learn pode sobrescrever (salvo localmente e exportável).
- **Treinos como plugins**: cada treino é um arquivo em `src/drills/`, registrado em `registry.js` com `{id, titulo, aulaRelacionada, nivel, controlesUsados, start(), stop(), pontuar()}`. Treino novo = um arquivo + uma linha no registro.
- **Aulas como conteúdo**: Markdown com front-matter simples em `content/lessons/`. Aula nova = um arquivo novo.
- **Persistência**: localStorage para progresso e configurações, IndexedDB para análise de faixas. Exportar e importar backup em JSON (o navegador pode apagar esses dados).

## Áudio e timing
- Motor Web Audio com 2 decks: play/cue; tempo com faixa configurável (±6/±10/±16%); jog (nudge tocando, scrub pausado); EQ de 3 bandas; filtro LP/HP num knob só, neutro no centro; fader de canal; crossfader com curva configurável; medidor de nível e limitador no master.
- **Gerador de faixas de treino** no próprio app: bateria sintetizada (kick, hi-hat, clap), baixo e um acorde simples, com BPM, tom e padrão configuráveis. Além de loops, gera faixas completas com estrutura (intro, build-up, drop, breakdown, outro). Como o app sabe o BPM, o tom, a grade e onde começa cada seção, essas faixas servem de gabarito para pontuar os treinos e o modo livre. Tudo funciona sem música nenhuma e sem problema de direito autoral.
- Faixas próprias por arrastar e soltar. BPM detectado de forma aproximada e corrigível: tap tempo, ajuste fino e marcação do primeiro tempo (downbeat) para montar a grade.
- **Precisão**: treinos que medem acerto em milissegundos convertem o timestamp do evento MIDI (`performance.now`) para o tempo do AudioContext (`getOutputTimestamp`) e compensam `outputLatency`/`baseLatency`. Tela de calibração: o app toca cliques, eu aperto um pad no tempo e ele mede minha latência total.
- Saída de áudio: a padrão do sistema, com opção de escolher a placa da FLX2 via `setSinkId` quando houver suporte. Pré-escuta no fone separada do master só se o dispositivo expuser 4 canais ou mais. Se não expuser, documente a limitação.

## Práticas por módulo
Cada módulo do currículo tem pelo menos uma prática no app. Todas funcionam com e sem controladora.

| Módulo | Práticas no app | Fase |
|---|---|---|
| 1. Setup e tour | Tour guiado; **Onde fica?** | 1 |
| 2. Biblioteca e preparação | **Grade certa**: o app toca uma faixa gerada com BPM e primeiro tempo escondidos; eu acho o BPM no tap tempo e marco o primeiro tempo; a nota sai do erro. Checklist dos passos feitos no rekordbox (autodeclarado). | 2 |
| 3. Ouvido musical | **Conte a frase** (fase 1); **Ache a seção**: numa faixa gerada, aperto um pad quando começa cada parte (build-up, drop, breakdown) (fase 2) | 1 e 2 |
| 4. Beatmatching | **Beatmatch de ouvido** (fase 1); **Segura a deriva**: as faixas começam alinhadas, o deck B desliza aos poucos e eu corrijo com o jog antes de a diferença ficar audível (fase 2) | 1 e 2 |
| 5. Volume e EQ | **Troca de graves**: transição em 16 ou 32 tempos trocando o LOW no limite da frase; erro quando os dois graves passam do limite ao mesmo tempo ou quando a troca sai da frase. **Volume igual**: deixar as duas faixas no mesmo volume percebido sem acionar o limitador. | 2 |
| 6. Transições | **Transição guiada**: linha do tempo mostrando o que mexer e quando, com nota no fim. **Transição por técnica**: blend longo, filtro, echo out, loop e corte, cada uma com critérios próprios. | 2 |
| 7. Performance pads | **Hot cue no tempo** e **Loop no tempo**: disparar no tempo certo; nota pela precisão em ms. | 2 |
| 8. Mixagem harmônica | **Combina ou briga?**: o app toca dois trechos tonais sintetizados e eu digo se combinam. **Camelot rápido**: perguntas cronometradas sobre a roda. | 2 |
| 9. Montagem de set | Planejador de set. **Monte a ordem**: com uma lista de faixas, eu defino a ordem e a nota sai da compatibilidade de BPM, tom e curva de energia. | 2 |
| 10. Gravar e avaliar | Gravação do modo livre com os erros detectados marcados na linha do tempo, para eu ouvir cada trecho. | 3 |
| 11. Tocar para pessoas | **Pista virtual**: no modo livre, um medidor de energia da pista sobe com transições limpas e progressão coerente de BPM e energia, e cai com erros, silêncio e choques de tom. É uma mecânica de jogo com regras explícitas, não uma leitura real de público, e a tela deve deixar isso claro. | 3 |

- Todo módulo tem um quiz (fase 2).
- Um módulo fica "concluído" quando o checklist está marcado e a meta mínima do treino principal foi atingida. A meta é uma recomendação: nenhum módulo fica bloqueado.

## Modo livre com pontuação
Dois decks para mixar à vontade, nos dois modos (com e sem controladora), com faixas geradas ou faixas minhas com a grade definida.

- **Critérios medidos** (só o que dá para medir de forma objetiva):
  - Sincronia: diferença de BPM e de fase enquanto as duas faixas soam juntas.
  - Graves: tempo com os dois LOW abertos e os dois canais audíveis.
  - Nível: limitador acionado ou clipping e diferença de volume entre as faixas.
  - Frase: se a entrada e a saída caíram no começo de uma frase.
  - Silêncio: buracos de áudio no master.
  - Harmonia: compatibilidade pela roda Camelot quando os tons forem conhecidos.
- **Nota por transição** (0–100), com a explicação dos pontos perdidos (ex.: "graves somados por 6 tempos"). Pesos configuráveis num JSON.
- **SYNC**: o uso é registrado e o ranking é separado entre "com SYNC" e "de ouvido". Usar SYNC não é penalizado.
- **Relatório da sessão**: linha do tempo com as transições, as notas e os erros clicáveis. Com a gravação (fase 3), clicar no erro toca o trecho.
- **Desafios opcionais** com metas e restrições, por exemplo: "5 transições em 10 min", "só filtro e fader", "sem SYNC", "subir de 120 para 128 BPM sem salto audível".
- A tela deixa claro que a nota não avalia gosto nem escolha musical.

## Fase 1 — MVP
1. Estrutura do repo, roteamento, layout escuro de "cabine de DJ".
2. Conexão MIDI: pedir permissão, listar portas, conectar sozinho à DDJ-FLX2, reconectar ao plugar/desplugar e mostrar erros em português (sem suporte, permissão negada, porta ocupada).
3. FLX2 virtual completa: modo simulado (mouse, toque e teclado), espelhamento no modo com controladora e troca automática de modo.
4. Monitor MIDI com log bruto copiável para depuração + MIDI Learn (escolho um controle no SVG, mexo no físico e o app salva).
5. Motor de áudio com 2 decks + gerador de faixas de treino.
6. Treino **Onde fica?**: o app pede um comando por vez ("aperte o CUE do deck 2", "gire o LOW do canal 1 até o fim", "SHIFT + BEAT SYNC no deck 1") e eu executo na real ou na virtual. Mede acertos e tempo de reação. Níveis: (1) rótulos visíveis e controle destacado; (2) rótulos escondidos na virtual; (3) comandos combinados em sequência e, com a real conectada, sem olhar para a controladora.
7. Treino **Conte a frase**: toca um loop com frases de 8/16/32 tempos e eu aperto um pad no primeiro tempo de cada frase. Pontuação por acertos e precisão.
8. Treino **Beatmatch de ouvido**: deck A num BPM fixo, deck B com BPM aleatório (±3–6%) e fase deslocada. Eu igualo usando só tempo slider e jog. O BPM do deck B fica escondido até eu finalizar. Resultado: erro de BPM, erro de fase e tempo gasto. Três níveis de dificuldade.
9. Aulas 1 a 3 do currículo, com checklist e link para o treino correspondente. A aula 1 inclui um tour guiado que destaca cada controle na FLX2 virtual e explica a função dele, nos dois modos.
10. Histórico de pontuação por treino, separado por modo, com gráfico simples.
11. **Modo livre básico**: dois decks com faixas geradas, pontuando sincronia, graves, nível e silêncio, com nota por transição.
12. Deploy e atualização automáticos (seção própria abaixo).

## Fase 2
- Todas as práticas marcadas como fase 2 na tabela "Práticas por módulo".
- Modo livre completo: critérios de frase e harmonia, relatório da sessão, desafios e ranking com e sem SYNC.
- Faixas próprias dentro dos treinos e do modo livre.
- **Planejador de set**: faixas inseridas à mão ou por CSV; compatibilidade harmônica pela roda Camelot (mesmo número, ±1, troca A/B no mesmo número); diferença de BPM; curva de energia; sugestão de ordem. Se eu enviar um export de playlist do rekordbox, adapte ao formato real do arquivo.
- Aulas 4 a 11 e um quiz por aula.

## Fase 3
- **Modo Coach**: com o rekordbox aberto (se o sistema permitir), o app só escuta a controladora e avisa na hora: graves somados, EQ e fader no máximo juntos, crossfader brigando com o fader. Gera um relatório da sessão.
- LEDs via MIDI-OUT (pads acendem conforme o treino).
- Gravação do modo livre (MediaRecorder) com os erros marcados na linha do tempo (prática do módulo 10).
- Pista virtual (prática do módulo 11).

## Deploy e atualização automática
- `.github/workflows/deploy.yml`: a cada push na `main`, roda os testes (`node --test`), injeta a versão (hash curto do commit + data) em `version.json` e no service worker e publica no GitHub Pages com `actions/upload-pages-artifact` e `actions/deploy-pages`. Se um teste falhar, nada é publicado.
- PWA: `manifest.webmanifest` + service worker. HTML e `version.json` vêm da rede primeiro; o resto fica em cache por versão. Ao abrir e a cada 30 min, o app verifica se existe versão nova. Se existir, mostra "Nova versão disponível — atualizar" e recarrega sem perder progresso. A versão atual aparece no rodapé.
- README com: como ativar o Pages (Settings → Pages → Source: GitHub Actions), como rodar localmente (`python -m http.server` ou `npx serve`) e como adicionar uma aula e um treino.

## Conteúdo das aulas
Currículo, nesta ordem:
1. Setup e tour da FLX2
2. Biblioteca e preparação no rekordbox
3. Ouvido musical: tempo, compasso, frases e estrutura da faixa
4. Beatmatching
5. Volume e EQ
6. Transições essenciais
7. Performance pads
8. Mixagem harmônica
9. Montagem de set
10. Gravar e avaliar
11. Tocar para pessoas

Formato de cada aula:
1. Objetivo em uma frase.
2. O conceito em palavras simples, antes de qualquer termo técnico.
3. Onde fica na FLX2 ou no rekordbox.
4. Passo a passo numerado.
5. Exercício com critério que dê para medir, com link para o treino do app quando houver.
6. Erros comuns de iniciante.
7. Checklist "dominei quando…".

Regras do conteúdo: separe sempre hardware (FLX2) de software (rekordbox). Nunca invente controle ou atalho. O que não der para confirmar, marque com `> ⚠ verificar no manual`. Ensine a ouvir: o SYNC é uma ferramenta legítima, mas os treinos de ouvido existem para eu não depender dele.

## Como trabalhar
- Antes de codar: leia este arquivo, proponha a estrutura e liste as dúvidas que bloqueiam o trabalho. Depois siga fase por fase, com um commit por funcionalidade.
- Você não tem acesso à minha FLX2. Para tudo que depender dela, teste com a controladora virtual e escreva em `TESTES-MANUAIS.md` o roteiro curto que eu devo seguir com o hardware. Quando eu colar o log MIDI de um problema, use-o para corrigir.
- Testes automatizados para a lógica pura: parser MIDI e 14 bits, pontuação dos treinos, Camelot, cálculo de BPM.
- No fim de cada fase, informe o que foi feito, como testar e as limitações conhecidas.
